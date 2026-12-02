import {
  BranchGroup,
  EngineWeights,
  PrioritizedTask,
  ReplenishmentDropMode,
  SkuItem,
  UrgencyLevel,
} from '../types/logistics';
import { ORDER_EXPIRATION_DAYS } from '../data/warehouseSeed';

export function parseTimeToMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr) || 0;
  const m = Number(mStr) || 0;
  return h * 60 + m;
}

export function formatMinutesToTime(totalMinutes: number): string {
  const clamped = ((totalMinutes % 1440) + 1440) % 1440;
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatDurationMinutes(minutes: number): string {
  if (minutes <= 0) return 'Vencido / En corte';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

export function computePrioritizedTasks(
  skus: SkuItem[],
  branchGroups: BranchGroup[],
  currentTimeMinutes: number,
  weights: EngineWeights
): PrioritizedTask[] {
  // Sort all branch groups chronologically by cutoffTime so ALL ordered demand is counted
  // regardless of order date or whether an individual wave cutoff already passed.
  const allOrderedGroups = [...branchGroups].sort(
    (a, b) => parseTimeToMinutes(a.cutoffTime) - parseTimeToMinutes(b.cutoffTime)
  );
  const activeGroups = allOrderedGroups.filter((g) => g.active);
  const upcomingGroupIds = new Set(
    activeGroups
      .filter((g) => parseTimeToMinutes(g.cutoffTime) >= currentTimeMinutes - 15)
      .map((g) => g.id)
  );
  const knownGroupIds = new Set(allOrderedGroups.map((g) => g.id));

  const orderAgeWeight = weights.orderAgeWeight ?? 20;
  const totalWeightSum =
    weights.stockoutWeight +
    weights.windowWeight +
    orderAgeWeight +
    weights.abcWeight +
    weights.promoWeight +
    weights.fefoWeight;
  const normFactor = totalWeightSum > 0 ? 100 / totalWeightSum : 1;

  const activeSkus = skus.filter((s) => s.activeToday);

  const tasks: PrioritizedTask[] = activeSkus.map((sku) => {
    let totalBaseDemand = 0;
    let totalAdjustedDemand = 0;
    let cumulativeDemand = 0;
    let firstUncoveredUpcoming: BranchGroup | null = null;
    let firstUncoveredActive: BranchGroup | null = null;
    let firstUncoveredAny: BranchGroup | null = null;

    const waveDemands = allOrderedGroups.map((group) => {
      const base = sku.demandByGroup[group.id] || 0;
      const adj = Math.round(base * sku.promoMultiplier);
      totalBaseDemand += base;
      totalAdjustedDemand += adj;
      cumulativeDemand += adj;
      const covered = sku.stockPicking >= cumulativeDemand;
      if (!covered && adj > 0) {
        if (!firstUncoveredUpcoming && upcomingGroupIds.has(group.id)) {
          firstUncoveredUpcoming = group;
        }
        if (!firstUncoveredActive && group.active) {
          firstUncoveredActive = group;
        }
        if (!firstUncoveredAny) {
          firstUncoveredAny = group;
        }
      }
      return {
        group,
        demand: adj,
        cumulativeDemand,
        coveredByCurrentStock: covered,
      };
    });

    // Include any residual demand keys not mapped to branchGroups so no ordered boxes are ever lost
    for (const [gId, val] of Object.entries(sku.demandByGroup || {})) {
      if (!knownGroupIds.has(gId) && val > 0) {
        totalBaseDemand += val;
        totalAdjustedDemand += Math.round(val * sku.promoMultiplier);
      }
    }

    const criticalGroup: BranchGroup | null =
      firstUncoveredUpcoming || firstUncoveredActive || firstUncoveredAny;

    const bufferFactor =
      1 + (weights.safetyBufferPct / 100) * (sku.abc === 'A' || sku.promo !== 'Ninguna' ? 1 : 0.6);
    const totalDemandWithBuffer = Math.ceil(totalAdjustedDemand * bufferFactor);
    const netDeficit = Math.max(0, totalDemandWithBuffer - sku.stockPicking);

    // Replenishment policy using palletization data (Coef. de Pal. = boxesPerPallet):
    // - Class A: if needed qty < 1 full pallet, lower the FULL pallet (palletBoxes).
    // - Class B / C: replenish only the exact needed quantity (never bump to full pallet).
    const palletBoxes = Math.max(1, sku.boxesPerPallet || 48);
    const layerBoxes = Math.max(1, sku.boxesPerLayer || 8);
    const freePickingSpace = Math.max(0, sku.pickingCapacity - sku.stockPicking);

    let rawTargetDrop = 0;

    if (netDeficit > 0) {
      if (sku.abc === 'A') {
        if (netDeficit < palletBoxes) {
          // Class A with orders/deficit below 1 full pallet -> lower full pallet
          rawTargetDrop = palletBoxes;
        } else {
          const effectivePickingSpace = Math.max(freePickingSpace, palletBoxes);
          rawTargetDrop = Math.min(effectivePickingSpace, netDeficit);
          if (weights.roundToLayer && layerBoxes > 0) {
            const roundedLayerQty = Math.ceil(rawTargetDrop / layerBoxes) * layerBoxes;
            if (roundedLayerQty <= effectivePickingSpace) {
              rawTargetDrop = roundedLayerQty;
            }
          }
          rawTargetDrop = Math.max(palletBoxes, rawTargetDrop);
        }
      } else {
        // Class B or C -> replenish ONLY the exact needed quantity (never bump to full pallet/camada)
        rawTargetDrop =
          freePickingSpace > 0 ? Math.min(freePickingSpace, netDeficit) : netDeficit;
      }
    }

    const recommendedQty = Math.min(rawTargetDrop, sku.stockReserve);
    const reserveShortage = rawTargetDrop > sku.stockReserve;
    const multiWaveSplit =
      sku.abc === 'A'
        ? netDeficit > Math.max(freePickingSpace, palletBoxes)
        : netDeficit > freePickingSpace && freePickingSpace > 0;

    // Classify actual drop mode strictly according to logistics palletization coefficient (boxesPerPallet)
    const fullPalletsCount =
      recommendedQty > 0 ? Math.floor(recommendedQty / palletBoxes) : 0;
    const remainderBoxes =
      recommendedQty > 0 ? recommendedQty % palletBoxes : 0;
    const palletFillPct =
      recommendedQty > 0 ? Math.round((recommendedQty / palletBoxes) * 100) : 0;

    let dropMode: ReplenishmentDropMode = 'none';
    if (recommendedQty > 0) {
      if (fullPalletsCount >= 1 && remainderBoxes === 0) {
        dropMode = 'full_pallet';
      } else if (fullPalletsCount >= 1 && remainderBoxes > 0) {
        dropMode = 'full_plus_partial';
      } else {
        dropMode = 'partial';
      }
    }

    const fullPalletDrop = fullPalletsCount >= 1;
    let replenishmentPolicyLabel = 'Sin bajada';
    if (dropMode === 'full_pallet') {
      replenishmentPolicyLabel =
        sku.abc === 'A' && netDeficit < palletBoxes
          ? `Pallet completo (Regla A · ${palletBoxes} b.)`
          : fullPalletsCount === 1
            ? `Pallet completo (1 plt · ${palletBoxes} b.)`
            : `Pallets completos (${fullPalletsCount} plt · ${recommendedQty} b.)`;
    } else if (dropMode === 'full_plus_partial') {
      replenishmentPolicyLabel = `${fullPalletsCount} plt completo + ${remainderBoxes} b. parcial`;
    } else if (dropMode === 'partial') {
      replenishmentPolicyLabel =
        reserveShortage && sku.abc === 'A'
          ? `Parcial (pulmón disp. ${recommendedQty}/${palletBoxes} b.)`
          : `Parcial (${recommendedQty}/${palletBoxes} b. · Clase ${sku.abc})`;
    }

    const recommendedPallets =
      palletBoxes > 0
        ? Number((recommendedQty / palletBoxes).toFixed(2))
        : 0;
    const recommendedLayers =
      layerBoxes > 0
        ? Math.ceil(recommendedQty / layerBoxes)
        : 0;

    // Timing & Critical Window calculation
    const targetGroup = criticalGroup as BranchGroup | null;
    const minutesToCriticalCutoff = targetGroup
      ? parseTimeToMinutes(targetGroup.cutoffTime) - currentTimeMinutes
      : null;
    const effectiveSlackMinutes =
      targetGroup && minutesToCriticalCutoff !== null
        ? minutesToCriticalCutoff - targetGroup.leadTimeMinutes
        : null;

    // Congestion check: is the critical group currently inside active picking window?
    const congestionAlert =
      weights.congestionWindowAvoidance &&
      targetGroup !== null &&
      currentTimeMinutes >= parseTimeToMinutes(targetGroup.pickingStartTime) &&
      currentTimeMinutes <= parseTimeToMinutes(targetGroup.cutoffTime);

    const fefoAlert = sku.daysToExpiry <= 5;

    // Order aging vs 10-day WMS expiration window
    const oldestAge = Math.max(0, sku.oldestOrderAgeDays ?? 0);
    const daysToOrderExpiration = ORDER_EXPIRATION_DAYS - oldestAge;
    const orderExpirationAlert = oldestAge >= 8 && totalAdjustedDemand > 0;

    // Scoring components (before 0-100 normalization)
    let stockoutScore = 0;
    if (netDeficit > 0) {
      if (sku.stockPicking === 0 && totalAdjustedDemand > 0) {
        stockoutScore = weights.stockoutWeight;
      } else if (targetGroup) {
        const criticalWaveObj = waveDemands.find(
          (w) => w.group.id === targetGroup.id
        );
        const critCum = criticalWaveObj ? criticalWaveObj.cumulativeDemand : totalAdjustedDemand;
        const ratioShort = Math.min(1, (critCum - sku.stockPicking) / Math.max(1, critCum));
        stockoutScore = weights.stockoutWeight * (0.62 + 0.38 * Math.max(0, ratioShort));
      } else {
        // Covered for waves, short only on safety buffer
        const bufRatio = Math.min(1, netDeficit / Math.max(1, totalDemandWithBuffer));
        stockoutScore = weights.stockoutWeight * (0.2 + 0.3 * bufRatio);
      }
    }

    let windowScore = 0;
    if (netDeficit > 0 && targetGroup && effectiveSlackMinutes !== null) {
      const critMult = targetGroup.criticalityFactor || 1;
      if (effectiveSlackMinutes <= 0) {
        windowScore = weights.windowWeight;
      } else if (effectiveSlackMinutes <= 45) {
        windowScore = weights.windowWeight * 0.9;
      } else if (effectiveSlackMinutes <= 120) {
        windowScore = weights.windowWeight * 0.68;
      } else if (effectiveSlackMinutes <= 240) {
        windowScore = weights.windowWeight * 0.42;
      } else {
        windowScore = weights.windowWeight * 0.2;
      }
      windowScore = Math.min(weights.windowWeight, windowScore * Math.min(1.15, critMult * 0.9));
    } else if (netDeficit > 0) {
      windowScore = weights.windowWeight * 0.15;
    }

    let orderAgeScore = 0;
    if (netDeficit > 0 || orderExpirationAlert) {
      if (oldestAge >= ORDER_EXPIRATION_DAYS) {
        orderAgeScore = orderAgeWeight;
      } else if (oldestAge >= 8) {
        orderAgeScore = orderAgeWeight * 0.92;
      } else if (oldestAge >= 6) {
        orderAgeScore = orderAgeWeight * 0.68;
      } else if (oldestAge >= 4) {
        orderAgeScore = orderAgeWeight * 0.38;
      } else if (oldestAge >= 1) {
        orderAgeScore = orderAgeWeight * 0.15;
      }
    }

    let abcScore = 0;
    if (netDeficit > 0) {
      abcScore =
        sku.abc === 'A'
          ? weights.abcWeight
          : sku.abc === 'B'
          ? weights.abcWeight * 0.6
          : weights.abcWeight * 0.25;
    }

    let promoScore = 0;
    if (netDeficit > 0 && sku.promo !== 'Ninguna') {
      promoScore =
        sku.promo === 'Oferta 2x1'
          ? weights.promoWeight
          : sku.promo === 'Folleto Semanal'
          ? weights.promoWeight * 0.85
          : weights.promoWeight * 0.75;
    }

    let fefoScore = 0;
    if (netDeficit > 0 || fefoAlert) {
      fefoScore =
        sku.daysToExpiry <= 4
          ? weights.fefoWeight
          : sku.daysToExpiry <= 7
          ? weights.fefoWeight * 0.6
          : 0;
    }

    const rawScore =
      (stockoutScore +
        windowScore +
        orderAgeScore +
        abcScore +
        promoScore +
        fefoScore) *
      normFactor;
    const score = netDeficit === 0 ? 0 : Math.min(100, Math.max(1, Math.round(rawScore)));

    let urgency: UrgencyLevel = 'Cubierto';
    if (netDeficit > 0) {
      if (
        sku.stockPicking === 0 ||
        oldestAge >= 8 ||
        (effectiveSlackMinutes !== null && effectiveSlackMinutes <= 20) ||
        score >= 76
      ) {
        urgency = 'Crítico';
      } else if (
        score >= 54 ||
        oldestAge >= 6 ||
        (effectiveSlackMinutes !== null && effectiveSlackMinutes <= 90)
      ) {
        urgency = 'Alto';
      } else {
        urgency = 'Medio';
      }
    }

    // Operational advice
    let operationalAdvice = 'Stock en posición suficiente para las olas activas.';
    if (netDeficit > 0) {
      const classAPalletNote =
        sku.abc === 'A' && fullPalletDrop && netDeficit < palletBoxes
          ? ` (Clase A: bajar pallet completo de ${palletBoxes} bultos).`
          : '';
      if (reserveShortage) {
        operationalAdvice = `Stock pulmón insuficiente (${sku.stockReserve} bultos disp. vs ${rawTargetDrop} req.). Escalar a Compras/Recepción.`;
      } else if (oldestAge >= ORDER_EXPIRATION_DAYS) {
        operationalAdvice = `Pedido con ${oldestAge} días (alcanzó tope 10d WMS) — Despacho urgente para evitar vencimiento${classAPalletNote}`;
      } else if (oldestAge >= 8) {
        operationalAdvice = `Pedido antiguo (${oldestAge}d · vence en ${daysToOrderExpiration}d) — Priorizar bajada antes del corte WMS${classAPalletNote}`;
      } else if (sku.stockPicking === 0 && targetGroup) {
        operationalAdvice = `Posición vacía — Bajar inmediato para ${targetGroup.code} (${targetGroup.cutoffTime})${classAPalletNote}`;
      } else if (
        effectiveSlackMinutes !== null &&
        effectiveSlackMinutes <= 0 &&
        targetGroup
      ) {
        operationalAdvice = `Ventana ${targetGroup.code} en tiempo límite (Corte ${targetGroup.cutoffTime}) · Prioridad de autoelevador${classAPalletNote}`;
      } else if (congestionAlert && targetGroup) {
        operationalAdvice = `Pasillo ${sku.aisle} en picking activo (${targetGroup.code}) · Coordinar ingreso con líder de ola${classAPalletNote}`;
      } else if (sku.abc === 'A' && fullPalletDrop && netDeficit < palletBoxes) {
        operationalAdvice = `Clase A con déficit (${netDeficit} bultos) menor a 1 pallet — Bajar pallet completo (${palletBoxes} bultos · ${layerBoxes}×${sku.layersPerPallet ?? Math.max(1, Math.round(palletBoxes / layerBoxes))}).`;
      } else if (sku.promo !== 'Ninguna') {
        operationalAdvice = `Acelerado por ${sku.promo} (×${sku.promoMultiplier}) · Asegurar reposición pre-ola.`;
      } else if (multiWaveSplit) {
        operationalAdvice = `Demanda supera capacidad de picking (${sku.pickingCapacity} bultos) · Planificar 2ª bajada inter-ola.`;
      } else if (fefoAlert) {
        operationalAdvice = `Control FEFO: ${sku.daysToExpiry} días al vencimiento · Verificar lote más antiguo.`;
      } else if (targetGroup) {
        operationalAdvice = `Reponer ${recommendedQty} bultos antes de ${formatMinutesToTime(
          parseTimeToMinutes(targetGroup.cutoffTime) - targetGroup.leadTimeMinutes
        )} para cubrir ${targetGroup.code} (${replenishmentPolicyLabel}).`;
      }
    }

    return {
      sku,
      totalBaseDemand,
      totalAdjustedDemand,
      totalDemandWithBuffer,
      netDeficit,
      recommendedQty,
      recommendedPallets,
      recommendedLayers,
      fullPalletDrop,
      dropMode,
      palletBoxes,
      fullPalletsCount,
      remainderBoxes,
      palletFillPct,
      replenishmentPolicyLabel,
      score,
      scoreBreakdown: {
        stockout: Math.round(stockoutScore * normFactor),
        window: Math.round(windowScore * normFactor),
        orderAge: Math.round(orderAgeScore * normFactor),
        abc: Math.round(abcScore * normFactor),
        promo: Math.round(promoScore * normFactor),
        fefo: Math.round(fefoScore * normFactor),
      },
      urgency,
      criticalGroup: targetGroup,
      minutesToCriticalCutoff,
      effectiveSlackMinutes,
      operationalAdvice,
      congestionAlert,
      multiWaveSplit,
      fefoAlert,
      orderExpirationAlert,
      daysToOrderExpiration,
      reserveShortage,
      waveDemands,
    };
  });

  // Sort by:
  // 1) Status (Pendiente & En Proceso before Completado)
  // 2) Score descending
  // 3) Oldest order age descending
  // 4) Earliest cutoff ascending
  const statusOrder: Record<string, number> = {
    'En Proceso': 0,
    Pendiente: 1,
    Completado: 2,
  };

  return tasks.sort((a, b) => {
    const sDiff = statusOrder[a.sku.status] - statusOrder[b.sku.status];
    if (sDiff !== 0) return sDiff;
    if (b.score !== a.score) return b.score - a.score;
    const ageDiff = (b.sku.oldestOrderAgeDays ?? 0) - (a.sku.oldestOrderAgeDays ?? 0);
    if (ageDiff !== 0) return ageDiff;
    const aMin = a.minutesToCriticalCutoff ?? 9999;
    const bMin = b.minutesToCriticalCutoff ?? 9999;
    return aMin - bMin;
  });
}
