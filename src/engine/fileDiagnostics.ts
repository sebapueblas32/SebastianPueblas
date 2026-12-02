import {
  DailyKpiTargets,
  DailyLogEntry,
  LoadDiagnosticAdvice,
  OrderLineSnapshot,
  OrdersLoadDiff,
  SkuItem,
  StockLoadDiff,
  StockSnapshotMemoryItem,
  StockSnapshotParseStats,
  StockSnapshotRow,
  StorageBufferUc,
  AggregatedOrderRow,
  OrdersParseStats,
  MonthlyDispatchSnapshot,
} from '../types/logistics';
import { ORDER_EXPIRATION_DAYS } from '../data/warehouseSeed';
import { computeDailyMetrics } from '../data/dailyKpiSeed';

export function computeOrdersDiff(
  prevLines: OrderLineSnapshot[],
  nextLines: OrderLineSnapshot[]
): OrdersLoadDiff {
  if (prevLines.length === 0) {
    const uniqueNewSkus = Array.from(new Set(nextLines.map((o) => o.skuId)));
    return {
      hasPrevious: false,
      fulfilledOrdersCount: 0,
      fulfilledBoxes: 0,
      fulfilledOrderRefs: [],
      newOrdersCount: nextLines.length,
      newBoxes: nextLines.reduce((s, o) => s + o.qty, 0),
      persistingOrdersCount: 0,
      fulfillmentRatePct: null,
      fulfilledSkuIds: [],
      newOrderSkuIds: uniqueNewSkus,
      persistingSkuIds: [],
    };
  }

  const prevMap = new Map<string, OrderLineSnapshot>();
  for (const line of prevLines) {
    const existing = prevMap.get(line.orderKey);
    if (existing) {
      existing.qty += line.qty;
    } else {
      prevMap.set(line.orderKey, { ...line });
    }
  }

  const nextMap = new Map<string, OrderLineSnapshot>();
  for (const line of nextLines) {
    const existing = nextMap.get(line.orderKey);
    if (existing) {
      existing.qty += line.qty;
    } else {
      nextMap.set(line.orderKey, { ...line });
    }
  }

  let fulfilledOrdersCount = 0;
  let fulfilledBoxes = 0;
  const fulfilledOrderRefs: string[] = [];
  let persistingOrdersCount = 0;
  const fulfilledSkuSet = new Set<string>();
  const persistingSkuSet = new Set<string>();

  prevMap.forEach((prevOrder, key) => {
    if (!nextMap.has(key)) {
      fulfilledOrdersCount += 1;
      fulfilledBoxes += prevOrder.qty;
      fulfilledSkuSet.add(prevOrder.skuId);
      if (fulfilledOrderRefs.length < 15) {
        fulfilledOrderRefs.push(`${prevOrder.orderRef} (${prevOrder.skuId} · ${prevOrder.qty}b)`);
      }
    } else {
      persistingOrdersCount += 1;
      persistingSkuSet.add(prevOrder.skuId);
    }
  });

  let newOrdersCount = 0;
  let newBoxes = 0;
  const newOrderSkuSet = new Set<string>();
  nextMap.forEach((nextOrder, key) => {
    if (!prevMap.has(key)) {
      newOrdersCount += 1;
      newBoxes += nextOrder.qty;
      newOrderSkuSet.add(nextOrder.skuId);
    }
  });

  const fulfillmentRatePct =
    prevMap.size > 0
      ? Number(((fulfilledOrdersCount / prevMap.size) * 100).toFixed(1))
      : null;

  return {
    hasPrevious: true,
    fulfilledOrdersCount,
    fulfilledBoxes,
    fulfilledOrderRefs,
    newOrdersCount,
    newBoxes,
    persistingOrdersCount,
    fulfillmentRatePct,
    fulfilledSkuIds: Array.from(fulfilledSkuSet),
    newOrderSkuIds: Array.from(newOrderSkuSet),
    persistingSkuIds: Array.from(persistingSkuSet),
  };
}

export function computeStockDiff(
  prevSnapshot: StockSnapshotMemoryItem[],
  nextRows: StockSnapshotRow[],
  fallbackCatalog: SkuItem[]
): StockLoadDiff {
  const prevMap = new Map<string, StockSnapshotMemoryItem>();

  if (prevSnapshot.length > 0) {
    for (const item of prevSnapshot) {
      prevMap.set(item.skuId.toUpperCase(), item);
    }
  } else {
    for (const sku of fallbackCatalog) {
      prevMap.set(sku.id.toUpperCase(), {
        skuId: sku.id,
        name: sku.name,
        stockPicking: sku.stockPicking,
        stockReserve: sku.stockReserve,
      });
    }
  }

  let skusCompared = 0;
  let totalPickingDelta = 0;
  let totalReserveDelta = 0;
  let newStockoutsCount = 0;
  let recoveredStockoutsCount = 0;
  const newStockoutSkuIds: string[] = [];
  const recoveredStockoutSkuIds: string[] = [];
  const comparedSkuIds: string[] = [];
  const changes: Array<{
    skuId: string;
    name: string;
    pickingDelta: number;
    reserveDelta: number;
  }> = [];

  for (const row of nextRows) {
    const prev = prevMap.get(row.skuId.toUpperCase());
    if (!prev) continue;
    skusCompared += 1;
    comparedSkuIds.push(row.skuId);
    const pDelta = row.stockPicking - prev.stockPicking;
    const rDelta = row.stockReserve - prev.stockReserve;
    totalPickingDelta += pDelta;
    totalReserveDelta += rDelta;

    if (prev.stockPicking > 0 && row.stockPicking === 0) {
      newStockoutsCount += 1;
      newStockoutSkuIds.push(row.skuId);
    } else if (prev.stockPicking === 0 && row.stockPicking > 0) {
      recoveredStockoutsCount += 1;
      recoveredStockoutSkuIds.push(row.skuId);
    }

    if (pDelta !== 0 || rDelta !== 0) {
      changes.push({
        skuId: row.skuId,
        name: row.name || prev.name || row.skuId,
        pickingDelta: pDelta,
        reserveDelta: rDelta,
      });
    }
  }

  changes.sort(
    (a, b) =>
      Math.abs(b.pickingDelta) +
      Math.abs(b.reserveDelta) -
      (Math.abs(a.pickingDelta) + Math.abs(a.reserveDelta))
  );

  return {
    hasPrevious: prevSnapshot.length > 0,
    skusCompared,
    totalPickingDelta,
    totalReserveDelta,
    newStockoutsCount,
    recoveredStockoutsCount,
    newStockoutSkuIds,
    recoveredStockoutSkuIds,
    comparedSkuIds,
    topChanges: changes.slice(0, 6),
  };
}

export function analyzeStockSnapshotDiagnostic(
  rows: StockSnapshotRow[],
  stats: StockSnapshotParseStats,
  skus: SkuItem[],
  diff: StockLoadDiff,
  storageBufferUcs: StorageBufferUc[] = []
): LoadDiagnosticAdvice {
  const skuMap = new Map(skus.map((s) => [s.id.toUpperCase(), s]));
  let zeroPickingWithDemand = 0;
  let emptyReserveWithDemand = 0;
  let fefoUrgent = 0;

  for (const r of rows) {
    const existing = skuMap.get(r.skuId.toUpperCase());
    const demand = existing
      ? Object.values(existing.demandByGroup).reduce((a, b) => a + b, 0)
      : 1;
    if (r.stockPicking === 0 && demand > 0) zeroPickingWithDemand += 1;
    if (r.stockReserve === 0 && demand > 0) emptyReserveWithDemand += 1;
    if ((r.daysToExpiry ?? existing?.daysToExpiry ?? 15) <= 4) fefoUrgent += 1;
  }

  const overdueBufferUcs = storageBufferUcs.filter((u) => u.ageDays > 4);
  const oldestBufferUc =
    storageBufferUcs.length > 0
      ? [...storageBufferUcs].sort((a, b) => b.ageDays - a.ageDays)[0]
      : null;
  const hasBufferAlarm = Boolean(oldestBufferUc && oldestBufferUc.ageDays > 4);

  const criticalPoints: string[] = [];
  if (hasBufferAlarm && oldestBufferUc) {
    criticalPoints.push(
      `ALARMA BUFFER DE ALMACENAMIENTO: UC más vieja ${oldestBufferUc.uc} (${oldestBufferUc.skuId} · ${oldestBufferUc.skuName}) tiene ${oldestBufferUc.ageDays} días${
        oldestBufferUc.createdDateIso ? ` (F. Creación ${oldestBufferUc.createdDateIso})` : ''
      }, superando el máximo de 4 días (${overdueBufferUcs.length} de ${storageBufferUcs.length} UCs en buffer excedidas).`
    );
  } else if (oldestBufferUc) {
    criticalPoints.push(
      `Buffer de Almacenamiento en parámetro: ${storageBufferUcs.length} UCs en Dock (la más vieja: UC ${oldestBufferUc.uc} con ${oldestBufferUc.ageDays} ${
        oldestBufferUc.ageDays === 1 ? 'día' : 'días'
      }, ≤ 4 días).`
    );
  }
  if (zeroPickingWithDemand > 0) {
    criticalPoints.push(
      `${zeroPickingWithDemand} SKUs quedaron con 0 bultos en Picking teniendo pedidos pendientes.`
    );
  }
  if (emptyReserveWithDemand > 0) {
    criticalPoints.push(
      `${emptyReserveWithDemand} SKUs no tienen respaldo en Almacenamiento (pulmón en 0): riesgo de faltante total.`
    );
  }
  if (diff.newStockoutsCount > 0) {
    criticalPoints.push(
      `${diff.newStockoutsCount} nuevos quiebres en picking detectados respecto a la carga anterior.`
    );
  }
  if (fefoUrgent > 0) {
    criticalPoints.push(
      `${fefoUrgent} SKUs presentan vida útil ≤ 4 días (prioridad FEFO).`
    );
  }
  if (stats.discardedRows > 0) {
    criticalPoints.push(
      `Se depuraron ${stats.discardedRows} líneas no disponibles (Rebalse/CCA/Tránsito/Reservado Despacho) y se unificaron ${stats.unifiedPositionsCount} posiciones con Reservado Compras.`
    );
  }

  const severity: LoadDiagnosticAdvice['severity'] =
    hasBufferAlarm ||
    zeroPickingWithDemand >= 5 ||
    emptyReserveWithDemand >= 3 ||
    diff.newStockoutsCount >= 3
      ? 'critical'
      : zeroPickingWithDemand > 0 || emptyReserveWithDemand > 0 || fefoUrgent > 0
      ? 'warning'
      : 'ok';

  const bufferAdviceSuffix =
    hasBufferAlarm && oldestBufferUc
      ? ` Prioridad inmediata en Dock: ingresar a rack las ${overdueBufferUcs.length} UCs vencidas del Buffer de Almacenamiento empezando por UC ${oldestBufferUc.uc} (${oldestBufferUc.ageDays}d).`
      : '';

  const advice =
    zeroPickingWithDemand > 0
      ? `Consejo operativo: Asigná autoelevadores de inmediato a los ${zeroPickingWithDemand} SKUs en cero en Calle 1 (N1–N2 impar y N1 par), Calle 2 (N1) y Calle 3 (N1 impar)${
          emptyReserveWithDemand > 0
            ? `, y escalá a Compras/Recepción los ${emptyReserveWithDemand} SKUs sin pulmón`
            : ''
        }.${bufferAdviceSuffix}`
      : hasBufferAlarm && oldestBufferUc
      ? `Consejo operativo: Se detectaron ${overdueBufferUcs.length} UCs en Buffer de Almacenamiento con más de 4 días (máx. UC ${oldestBufferUc.uc} con ${oldestBufferUc.ageDays}d). Visualizalas en el sector Dock del Modelo 3D y priorizá su guardado en racks.`
      : emptyReserveWithDemand > 0
      ? `Consejo operativo: Picking cubierto por ahora, pero ${emptyReserveWithDemand} SKUs están sin stock de reserva en Almacenamiento; verificá ingresos pendientes.`
      : 'Consejo operativo: Stock equilibrado entre Picking y Almacenamiento. Seguí la cola priorizada por ventana de despacho y antigüedad de pedidos.';

  return {
    severity,
    headline:
      hasBufferAlarm && oldestBufferUc
        ? `Alarma Buffer de Almacenamiento (UC ${oldestBufferUc.uc} · ${oldestBufferUc.ageDays}d > 4d)`
        : severity === 'critical'
        ? 'Alerta Crítica de Quiebres tras Carga de Stock'
        : severity === 'warning'
        ? 'Puntos de Atención Detectados en el Stock'
        : 'Stock Cargado sin Quiebres Críticos',
    criticalPoints,
    advice,
  };
}

export function analyzeOrdersDiagnostic(
  rows: AggregatedOrderRow[],
  stats: OrdersParseStats,
  skus: SkuItem[],
  diff: OrdersLoadDiff
): LoadDiagnosticAdvice {
  const skuMap = new Map(skus.map((s) => [s.id.toUpperCase(), s]));
  let unbackedByStock = 0;
  let needsDropFromReserve = 0;
  let oldestMax = 0;

  for (const r of rows) {
    if (r.oldestOrderAgeDays > oldestMax) oldestMax = r.oldestOrderAgeDays;
    const sku = skuMap.get(r.skuId.toUpperCase());
    if (!sku) {
      unbackedByStock += 1;
      continue;
    }
    const totalAvailable = sku.stockPicking + sku.stockReserve;
    if (totalAvailable < r.totalQuantity) {
      unbackedByStock += 1;
    } else if (sku.stockPicking < r.totalQuantity) {
      needsDropFromReserve += 1;
    }
  }

  const criticalPoints: string[] = [];
  if (stats.expiredSkus > 0) {
    criticalPoints.push(
      `${stats.expiredSkus} códigos internos tienen pedidos con ≥ ${ORDER_EXPIRATION_DAYS} días (alcanzaron el vencimiento WMS).`
    );
  }
  if (stats.nearExpirationSkus > stats.expiredSkus) {
    criticalPoints.push(
      `${stats.nearExpirationSkus - stats.expiredSkus} SKUs tienen pedidos de 8–9 días (a 1–2 días de vencer en WMS).`
    );
  }
  if (unbackedByStock > 0) {
    criticalPoints.push(
      `${unbackedByStock} SKUs pedidos superan el stock total disponible (Picking + Almacenamiento).`
    );
  }
  if (needsDropFromReserve > 0) {
    criticalPoints.push(
      `${needsDropFromReserve} SKUs requieren bajada urgente desde Almacenamiento hacia Picking.`
    );
  }
  if (diff.hasPrevious) {
    criticalPoints.push(
      `Cumplimiento detectado vs archivo anterior: ${diff.fulfilledOrdersCount} pedidos cumplidos (${diff.fulfilledBoxes.toLocaleString('es-AR')} bultos salieron de pendientes).`
    );
  }

  const severity: LoadDiagnosticAdvice['severity'] =
    stats.expiredSkus > 0 || stats.nearExpirationSkus >= 3 || unbackedByStock >= 5
      ? 'critical'
      : stats.nearExpirationSkus > 0 || needsDropFromReserve > 0 || unbackedByStock > 0
      ? 'warning'
      : 'ok';

  const advice =
    stats.nearExpirationSkus > 0
      ? `Consejo operativo: Priorizá primero los ${stats.nearExpirationSkus} SKUs con pedidos ≥8 días (antigüedad máx. ${oldestMax}d/10d) usando el filtro "Pedidos ≥ 7d" para evitar que caduquen en el WMS${
          needsDropFromReserve > 0 ? ` y programá ${needsDropFromReserve} bajadas de pulmón.` : '.'
        }`
      : unbackedByStock > 0
      ? `Consejo operativo: Tenés ${unbackedByStock} SKUs con demanda superior al stock físico. Verificá ingresos o transferencias antes de liberar las olas.`
      : `Consejo operativo: ${stats.uniqueSkus} códigos internos consolidados (${stats.totalBoxes.toLocaleString(
          'es-AR'
        )} bultos) sin pedidos próximos a vencer. Ejecutá reposiciones según orden de corte.`;

  return {
    severity,
    headline:
      severity === 'critical'
        ? 'Riesgo de Vencimiento de Pedidos (10d WMS) o Faltante de Stock'
        : severity === 'warning'
        ? 'Pedidos Consolidados con Reposiciones Requeridas'
        : 'Pedidos Consolidados Bajo Control Operativo',
    criticalPoints,
    advice,
  };
}

export function analyzeCatalogDiagnostic(items: SkuItem[]): LoadDiagnosticAdvice {
  const activeCount = items.filter((s) => s.activeToday).length;
  const zeroPick = items.filter((s) => s.activeToday && s.stockPicking === 0).length;
  const criticalPoints: string[] = [];

  if (zeroPick > 0) {
    criticalPoints.push(`${zeroPick} SKUs activos figuran con stock 0 en picking.`);
  }

  const severity: LoadDiagnosticAdvice['severity'] = zeroPick >= 10 ? 'warning' : 'ok';

  return {
    severity,
    headline: 'Diagnóstico de Carga de Catálogo CSV',
    criticalPoints,
    advice: `Consejo operativo: Catálogo validado (${items.length} SKUs · ${activeCount} activos hoy).`,
  };
}

export function analyzeDailyLogsDiagnostic(
  entries: DailyLogEntry[],
  targets: DailyKpiTargets
): LoadDiagnosticAdvice {
  const belowOtif = entries.filter(
    (e) => computeDailyMetrics(e, targets).otifPct < targets.otifTargetPct
  ).length;
  const highStockouts = entries.filter(
    (e) => computeDailyMetrics(e, targets).pickingStockoutRatePct > targets.maxPickingStockoutPct
  ).length;

  const criticalPoints: string[] = [];
  if (belowOtif > 0) {
    criticalPoints.push(`${belowOtif} de ${entries.length} jornadas importadas quedaron bajo la meta OTIF (${targets.otifTargetPct}%).`);
  }
  if (highStockouts > 0) {
    criticalPoints.push(`${highStockouts} días superaron el máximo tolerado de quiebres en picking (${targets.maxPickingStockoutPct}%).`);
  }

  const severity: LoadDiagnosticAdvice['severity'] =
    belowOtif > entries.length / 2 ? 'critical' : belowOtif > 0 || highStockouts > 0 ? 'warning' : 'ok';

  return {
    severity,
    headline: 'Diagnóstico de Registros Backoffice',
    criticalPoints,
    advice:
      highStockouts > 0
        ? 'Consejo operativo: Revisá el Pareto de causas raíz en Bitácora Diaria y reforzá las bajadas inter-ola en las cámaras con mayor quiebre.'
        : 'Consejo operativo: Métricas históricas consolidadas dentro de parámetros esperados.',
  };
}

export function analyzeMonthlyDispatchDiagnostic(
  snapshot: MonthlyDispatchSnapshot,
  skus: SkuItem[]
): LoadDiagnosticAdvice {
  const upgradesToA = snapshot.skuRecords.filter(
    (r) => r.suggestedAbc === 'A' && r.previousAbc !== 'A'
  ).length;
  const downgradesFromA = snapshot.skuRecords.filter(
    (r) => r.previousAbc === 'A' && r.suggestedAbc !== 'A'
  ).length;
  const totalAbcChanges = snapshot.skuRecords.filter(
    (r) => r.previousAbc !== r.suggestedAbc
  ).length;
  const risingSkus = snapshot.skuRecords.filter((r) => r.trendDirection === 'up').length;
  const criticalBranches = snapshot.branchRecords.filter(
    (b) => b.fillRatePct < 94 || b.stockoutCount >= 5
  );

  const skuMap = new Map(skus.map((s) => [s.id.toUpperCase(), s]));
  const risingToANotInPicking = snapshot.skuRecords.filter((r) => {
    if (r.suggestedAbc !== 'A' || r.previousAbc === 'A') return false;
    const sku = skuMap.get(r.skuId.toUpperCase());
    return sku && sku.pickingCapacity < 48;
  }).length;

  const criticalPoints: string[] = [];
  if (snapshot.excludedRowsCount && snapshot.excludedRowsCount > 0) {
    const excludedLabel = (snapshot.excludedBranchCodes || ['6252']).join(', ');
    criticalPoints.push(
      `Local ${excludedLabel} conservado solo para estadísticas del depósito (${snapshot.excludedRowsCount.toLocaleString(
        'es-AR'
      )} filas · ${(snapshot.excludedDispatchedBoxes || 0).toLocaleString(
        'es-AR'
      )} bultos) y excluido del cálculo ABC.`
    );
  }
  if (totalAbcChanges > 0) {
    criticalPoints.push(
      `Reclasificación ABC sugerida en ${totalAbcChanges} artículos: ${upgradesToA} suben a Clase A y ${downgradesFromA} salen de Clase A.`
    );
  }
  if (criticalBranches.length > 0) {
    const topBranch = criticalBranches[0];
    criticalPoints.push(
      `${criticalBranches.length} sucursales críticas detectadas (mayor impacto: ${topBranch.branchName} · Fill Rate ${topBranch.fillRatePct}% · ${topBranch.stockoutCount} quiebres).`
    );
  }
  if (risingSkus > 0) {
    criticalPoints.push(
      `${risingSkus} SKUs muestran tendencia creciente ≥ 10% en demanda mensual.`
    );
  }
  if (risingToANotInPicking > 0) {
    criticalPoints.push(
      `${risingToANotInPicking} SKUs que suben a Clase A tienen capacidad reducida en picking (< 48 bultos): evaluar re-slotting en Calle 1 impar N1–N2 o Calle 2 N1.`
    );
  }

  const severity: LoadDiagnosticAdvice['severity'] =
    snapshot.overallFillRatePct < 93 || criticalBranches.length >= 5
      ? 'critical'
      : totalAbcChanges > 0 || criticalBranches.length > 0
      ? 'warning'
      : 'ok';

  const advice =
    upgradesToA > 0
      ? `Consejo operativo: Aplicá la reconfiguración ABC desde "Consolidado Mensual y ABC" para promover ${upgradesToA} SKUs a Clase A, ajustar sus buffers de seguridad y reforzar despacho en ${
          criticalBranches.length > 0
            ? `${criticalBranches[0].branchName} (${criticalBranches[0].zoneName})`
            : 'las sucursales críticas'
        }.`
      : criticalBranches.length > 0
      ? `Consejo operativo: El ABC se mantiene estable, pero ${criticalBranches.length} sucursales sufrieron quiebres recurrentes. Revisá sus días asignados en "Configurar Zonas y Días".`
      : `Consejo operativo: Consolidado mensual ${snapshot.month} procesado (${snapshot.totalDispatchedBoxes.toLocaleString(
          'es-AR'
        )} bultos · Fill Rate ${snapshot.overallFillRatePct}%). Tendencias actualizadas.`;

  return {
    severity,
    headline: `Consolidado Mensual ${snapshot.month} Analizado`,
    criticalPoints,
    advice,
  };
}

