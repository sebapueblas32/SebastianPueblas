import {
  BranchGroup,
  BranchRecord,
  OrderLineSnapshot,
  SkuItem,
  WeekDay,
} from '../types/logistics';
import { getTodayWeekDay, WEEK_DAYS } from '../data/warehouseSeed';

export interface BranchOrderSkuLine {
  skuId: string;
  skuName: string;
  requestedBoxes: number;
  pickingStock: number;
  reserveStock: number;
  coveredBoxes: number;
  missingBoxes: number;
  isCovered: boolean;
  canCoverFromReserve: boolean;
  inCatalog: boolean;
  pickingSlot: string;
  maxOrderAgeDays: number;
}

export interface BranchReadinessItem {
  branchKey: string;
  branchCode: string;
  branchName: string;
  locality: string;
  zoneId: string;
  zoneName: string;
  days: WeekDay[];
  isTodayJornada: boolean;
  dayOffset: number; // 0 = jornada de hoy, 1..6 = siguientes días, 99 = sin día asignado
  nextDispatchDay: WeekDay | null;
  dayGroupLabel: string;
  skuCount: number;
  totalBoxes: number;
  coveredSkuCount: number;
  missingSkuCount: number;
  coveredBoxes: number;
  missingBoxes: number;
  skuCoveragePct: number;
  boxCoveragePct: number;
  canAssembleComplete: boolean;
  canAssembleSequentially: boolean;
  sequentialConflictSkus: string[];
  canCompleteWithReserve: boolean;
  maxOrderAgeDays: number;
  orderLinesCount: number;
  skuLines: BranchOrderSkuLine[];
  missingSkuLines: BranchOrderSkuLine[];
  // Cleanup & pending-sweep evaluation metrics
  pickingClearedSkuIds: string[];
  pickingClearedSlotsCount: number;
  permanentSlotReleaseSkuIds: string[];
  sweptPendingSkuIds: string[];
  cleanupScore: number;
  cleanupVerdict: 'muy_conveniente' | 'conveniente' | 'evaluar_parcial' | 'no_conviene';
  cleanupVerdictLabel: string;
  cleanupReason: string;
}

export interface BranchReadinessDayGroup {
  dayOffset: number;
  dispatchDay: WeekDay | null;
  label: string;
  isTodayJornada: boolean;
  branches: BranchReadinessItem[];
  readyCount: number;
  totalBranchesCount: number;
  totalBoxes: number;
  readyBoxes: number;
  uniqueSkuIds: string[];
  missingSkuIds: string[];
}

export interface BranchReadinessSummary {
  referenceDay: WeekDay;
  hasBranchOrderData: boolean;
  totalOrderLines: number;
  linesWithBranch: number;
  linesWithoutBranch: number;
  allBranches: BranchReadinessItem[];
  dayGroups: BranchReadinessDayGroup[];
  todayGroup: BranchReadinessDayGroup;
  nextDaysGroups: BranchReadinessDayGroup[];
  todayReadyBranches: BranchReadinessItem[];
  todayAllBranches: BranchReadinessItem[];
  nextDaysReadyBranches: BranchReadinessItem[];
  nextDaysAllBranches: BranchReadinessItem[];
  totalReadyBranches: number;
  totalSequentialReadyBranches: number;
  todayBottleneckSkuIds: string[];
  allBottleneckSkuIds: string[];
  recommendedCleanupBranchesCount: number;
  allClearablePickingSkuIds: string[];
  allSweepablePendingSkuIds: string[];
}

function roundQty(val: number): number {
  return Math.round(val * 100) / 100;
}

export function normalizeBranchCodeKey(raw: string): string {
  const cleaned = raw.replace(/^SUC-/i, '').trim().toUpperCase();
  if (!cleaned) return '';
  if (/^\d+$/.test(cleaned)) {
    return String(Number(cleaned));
  }
  return cleaned;
}

/**
 * Extracts branch code from OrderLineSnapshot, including backward compatibility
 * for snapshots saved in localStorage prior to adding explicit `branchCode`.
 */
export function extractBranchCodeFromOrderLine(line: OrderLineSnapshot): string {
  if (line.branchCode && line.branchCode.trim()) {
    return line.branchCode.replace(/^SUC-/i, '').trim().toUpperCase();
  }
  if (line.orderRef) {
    const match = line.orderRef.match(/^SUC-([^\s@#]+)/i);
    if (match && match[1]) {
      return match[1].trim().toUpperCase();
    }
  }
  if (line.orderKey && line.orderKey.includes('__')) {
    const first = line.orderKey.split('__')[0]?.trim().toUpperCase();
    if (first && first !== 'NA') {
      return first.replace(/^SUC-/i, '');
    }
  }
  return '';
}

const WEEKDAY_ORDER: WeekDay[] = WEEK_DAYS.map((d) => d.key);

function getDayLabel(dayOffset: number, dispatchDay: WeekDay | null): string {
  if (dayOffset === 0 && dispatchDay) {
    return `Jornada de hoy (${dispatchDay})`;
  }
  if (dayOffset === 1 && dispatchDay) {
    return `Mañana · ${dispatchDay} (+1 día)`;
  }
  if (dayOffset >= 2 && dayOffset <= 6 && dispatchDay) {
    return `${dispatchDay} (+${dayOffset} días)`;
  }
  return 'Sin día de despacho asignado';
}

function computeNextDispatchOffset(
  branchDays: WeekDay[],
  baseDay: WeekDay
): { dayOffset: number; nextDispatchDay: WeekDay | null } {
  if (!branchDays || branchDays.length === 0) {
    return { dayOffset: 99, nextDispatchDay: null };
  }
  if (branchDays.includes(baseDay)) {
    return { dayOffset: 0, nextDispatchDay: baseDay };
  }
  const baseIdx = WEEKDAY_ORDER.indexOf(baseDay);
  if (baseIdx === -1) {
    return { dayOffset: 99, nextDispatchDay: null };
  }
  for (let offset = 1; offset <= 6; offset++) {
    const candidate = WEEKDAY_ORDER[(baseIdx + offset) % 7];
    if (branchDays.includes(candidate)) {
      return { dayOffset: offset, nextDispatchDay: candidate };
    }
  }
  return { dayOffset: 99, nextDispatchDay: null };
}

export function computeBranchReadiness(
  orderLines: OrderLineSnapshot[],
  skus: SkuItem[],
  branches: BranchRecord[],
  branchGroups: BranchGroup[],
  operatingDay: WeekDay | 'ALL'
): BranchReadinessSummary {
  const referenceDay: WeekDay =
    operatingDay === 'ALL' ? getTodayWeekDay() : operatingDay;

  // Build SKU lookup by normalized uppercase ID
  const skuByKey = new Map<string, SkuItem>();
  for (const sku of skus) {
    skuByKey.set(sku.id.trim().toUpperCase(), sku);
  }

  // Build Zone name lookup
  const zoneNameById = new Map<string, string>();
  for (const g of branchGroups) {
    zoneNameById.set(g.id, g.name);
  }

  // Build Branch lookup by normalized code
  const branchByKey = new Map<string, BranchRecord>();
  for (const b of branches) {
    const k = normalizeBranchCodeKey(b.code);
    if (k) branchByKey.set(k, b);
    const idKey = normalizeBranchCodeKey(b.id);
    if (idKey && !branchByKey.has(idKey)) branchByKey.set(idKey, b);
  }

  // Group order lines by branch -> sku
  interface AccSku {
    skuId: string;
    skuName?: string;
    requestedBoxes: number;
    maxOrderAgeDays: number;
  }
  interface AccBranch {
    rawCode: string;
    orderLinesCount: number;
    maxOrderAgeDays: number;
    skuMap: Map<string, AccSku>;
  }

  const branchAccMap = new Map<string, AccBranch>();
  const globalOpenDemandBySku = new Map<string, number>();
  let linesWithBranch = 0;
  let linesWithoutBranch = 0;

  for (const line of orderLines) {
    const qty = Number(line.qty) || 0;
    if (qty <= 0) continue;
    const skuKeyGlobal = line.skuId.trim().toUpperCase();
    globalOpenDemandBySku.set(
      skuKeyGlobal,
      roundQty((globalOpenDemandBySku.get(skuKeyGlobal) || 0) + qty)
    );

    const rawCode = extractBranchCodeFromOrderLine(line);
    if (!rawCode) {
      linesWithoutBranch += 1;
      continue;
    }
    linesWithBranch += 1;

    const branchKey = normalizeBranchCodeKey(rawCode);
    let acc = branchAccMap.get(branchKey);
    if (!acc) {
      acc = {
        rawCode,
        orderLinesCount: 0,
        maxOrderAgeDays: 0,
        skuMap: new Map(),
      };
      branchAccMap.set(branchKey, acc);
    }

    acc.orderLinesCount += 1;
    const age = Number(line.ageDays) || 0;
    if (age > acc.maxOrderAgeDays) acc.maxOrderAgeDays = age;

    const skuKey = line.skuId.trim().toUpperCase();
    let skuAcc = acc.skuMap.get(skuKey);
    if (!skuAcc) {
      skuAcc = {
        skuId: line.skuId.trim(),
        skuName: line.skuName,
        requestedBoxes: 0,
        maxOrderAgeDays: age,
      };
      acc.skuMap.set(skuKey, skuAcc);
    }
    skuAcc.requestedBoxes = roundQty(skuAcc.requestedBoxes + qty);
    if (age > skuAcc.maxOrderAgeDays) skuAcc.maxOrderAgeDays = age;
    if (!skuAcc.skuName && line.skuName) skuAcc.skuName = line.skuName;
  }

  // Evaluate every branch against current picking stock
  const evaluatedBranches: BranchReadinessItem[] = [];

  for (const [branchKey, acc] of branchAccMap.entries()) {
    const matchedBranch = branchByKey.get(branchKey);
    const branchCode = matchedBranch?.code || acc.rawCode;
    const branchName = matchedBranch?.name || `Sucursal ${branchCode}`;
    const locality = matchedBranch?.locality || '';
    const zoneId = matchedBranch?.zoneId || 'UNASSIGNED';
    const zoneName =
      zoneNameById.get(zoneId) || (zoneId === 'UNASSIGNED' ? 'Sin zona' : zoneId);
    const days = matchedBranch?.days || [];

    const { dayOffset, nextDispatchDay } = computeNextDispatchOffset(
      days,
      referenceDay
    );
    const isTodayJornada = dayOffset === 0;
    const dayGroupLabel = getDayLabel(dayOffset, nextDispatchDay);

    const skuLines: BranchOrderSkuLine[] = [];
    const missingSkuLines: BranchOrderSkuLine[] = [];
    const pickingClearedSkuIds: string[] = [];
    const clearedSlotSet = new Set<string>();
    const permanentSlotReleaseSkuIds: string[] = [];
    const sweptPendingSkuIds: string[] = [];
    let totalBoxes = 0;
    let coveredBoxes = 0;
    let missingBoxes = 0;
    let coveredSkuCount = 0;
    let canCompleteWithReserve = true;

    for (const [skuKey, skuAcc] of acc.skuMap.entries()) {
      const catalogSku = skuByKey.get(skuKey);
      const pickingStock = catalogSku
        ? Math.max(0, Number(catalogSku.stockPicking) || 0)
        : 0;
      const reserveStock = catalogSku
        ? Math.max(0, Number(catalogSku.stockReserve) || 0)
        : 0;
      const req = skuAcc.requestedBoxes;
      const cov = roundQty(Math.min(req, pickingStock));
      const miss = roundQty(Math.max(0, req - pickingStock));
      const isCovered = miss <= 0.0001;
      const canCoverFromReserve = isCovered || reserveStock >= miss - 0.0001;

      if (!isCovered && !canCoverFromReserve) {
        canCompleteWithReserve = false;
      }

      totalBoxes = roundQty(totalBoxes + req);
      coveredBoxes = roundQty(coveredBoxes + cov);
      missingBoxes = roundQty(missingBoxes + miss);
      if (isCovered) coveredSkuCount += 1;

      const resolvedSkuId = catalogSku?.id || skuAcc.skuId;
      const resolvedSlot = catalogSku?.pickingSlot || 'Sin asignar';

      // Does preparing this branch empty the SKU's picking stock to 0?
      if (pickingStock > 0 && cov >= pickingStock - 0.0001) {
        pickingClearedSkuIds.push(resolvedSkuId);
        if (catalogSku?.stockPositions && catalogSku.stockPositions.length > 0) {
          let addedPos = false;
          for (const sp of catalogSku.stockPositions) {
            if (sp.role === 'picking' && sp.qty > 0) {
              clearedSlotSet.add(sp.slot.trim().toUpperCase());
              addedPos = true;
            }
          }
          if (!addedPos && resolvedSlot && resolvedSlot.toLowerCase() !== 'sin asignar') {
            clearedSlotSet.add(resolvedSlot.trim().toUpperCase());
          }
        } else if (resolvedSlot && resolvedSlot.toLowerCase() !== 'sin asignar') {
          clearedSlotSet.add(resolvedSlot.trim().toUpperCase());
        } else {
          clearedSlotSet.add(`SKU:${resolvedSkuId}`);
        }
        if (reserveStock <= 0.0001) {
          permanentSlotReleaseSkuIds.push(resolvedSkuId);
        }
      }

      // Does preparing this branch sweep 100% of this SKU's open pending demand across all branches?
      const globalDemand = globalOpenDemandBySku.get(skuKey) ?? req;
      if (isCovered && req >= globalDemand - 0.0001) {
        sweptPendingSkuIds.push(resolvedSkuId);
      }

      const lineItem: BranchOrderSkuLine = {
        skuId: resolvedSkuId,
        skuName: catalogSku?.name || skuAcc.skuName || `Producto ${skuAcc.skuId}`,
        requestedBoxes: req,
        pickingStock,
        reserveStock,
        coveredBoxes: cov,
        missingBoxes: miss,
        isCovered,
        canCoverFromReserve,
        inCatalog: Boolean(catalogSku),
        pickingSlot: resolvedSlot,
        maxOrderAgeDays: skuAcc.maxOrderAgeDays,
      };

      skuLines.push(lineItem);
      if (!isCovered) {
        missingSkuLines.push(lineItem);
      }
    }

    skuLines.sort((a, b) => {
      if (a.isCovered !== b.isCovered) return a.isCovered ? 1 : -1;
      return b.missingBoxes - a.missingBoxes || b.requestedBoxes - a.requestedBoxes;
    });
    missingSkuLines.sort((a, b) => b.missingBoxes - a.missingBoxes);

    const skuCount = skuLines.length;
    const missingSkuCount = missingSkuLines.length;
    const skuCoveragePct =
      skuCount > 0 ? Math.round((coveredSkuCount / skuCount) * 100) : 0;
    const boxCoveragePct =
      totalBoxes > 0 ? Math.round((coveredBoxes / totalBoxes) * 100) : 0;
    const canAssembleComplete = skuCount > 0 && missingSkuCount === 0;
    const pickingClearedSlotsCount = clearedSlotSet.size;

    // Evaluate cleanup & pending-sweep convenience (0..100 score + operational verdict)
    const rawScore =
      Math.min(30, pickingClearedSlotsCount * 7 + permanentSlotReleaseSkuIds.length * 4) +
      Math.min(30, sweptPendingSkuIds.length * 5) +
      Math.min(20, coveredSkuCount * 0.6 + coveredBoxes * 0.12) +
      (canAssembleComplete ? 15 : skuCoveragePct >= 85 ? 7 : skuCoveragePct >= 65 ? 2 : -10) +
      (isTodayJornada ? 10 : dayOffset === 1 ? 4 : 0);
    const cleanupScore = Math.max(0, Math.min(100, Math.round(rawScore)));

    let cleanupVerdict: BranchReadinessItem['cleanupVerdict'] = 'no_conviene';
    let cleanupVerdictLabel = 'Postergar / Baja ganancia';
    let cleanupReason = '';

    const hasStrongImpact =
      pickingClearedSlotsCount >= 2 ||
      sweptPendingSkuIds.length >= 3 ||
      permanentSlotReleaseSkuIds.length >= 1;
    const hasModerateImpact =
      pickingClearedSlotsCount >= 1 ||
      sweptPendingSkuIds.length >= 1 ||
      coveredBoxes >= 40 ||
      coveredSkuCount >= 15;

    if (canAssembleComplete && (hasStrongImpact || isTodayJornada)) {
      if (hasStrongImpact && (isTodayJornada || cleanupScore >= 60)) {
        cleanupVerdict = 'muy_conveniente';
        cleanupVerdictLabel = 'Muy conveniente armar';
      } else {
        cleanupVerdict = 'conveniente';
        cleanupVerdictLabel = 'Conviene armar';
      }
      const impacts: string[] = [];
      if (pickingClearedSlotsCount > 0) {
        impacts.push(
          `limpia ${pickingClearedSlotsCount} pos. de picking${
            permanentSlotReleaseSkuIds.length > 0
              ? ` (${permanentSlotReleaseSkuIds.length} sin pulmón)`
              : ''
          }`
        );
      }
      if (sweptPendingSkuIds.length > 0) {
        impacts.push(`barre ${sweptPendingSkuIds.length} SKUs de pendientes`);
      }
      cleanupReason =
        impacts.length > 0
          ? `Armable 100%${isTodayJornada ? ' hoy' : ` (${dayGroupLabel})`}: ${impacts.join(' y ')}.`
          : `Armable 100%${isTodayJornada ? ' hoy' : ` (${dayGroupLabel})`} con ${coveredSkuCount} SKUs / ${coveredBoxes} b. ya en picking.`;
    } else if (!canAssembleComplete && skuCoveragePct >= 80 && hasStrongImpact) {
      cleanupVerdict = 'evaluar_parcial';
      cleanupVerdictLabel = 'Evaluar (faltan pocos SKUs)';
      cleanupReason = `Cubre ${skuCoveragePct}% en picking (${coveredBoxes} b.): limpia ${pickingClearedSlotsCount} pos. y barre ${sweptPendingSkuIds.length} SKUs; solo faltan ${missingSkuCount} SKUs para cerrarla completa.`;
    } else if (hasModerateImpact && coveredBoxes > 0 && skuCoveragePct >= 60) {
      cleanupVerdict = 'evaluar_parcial';
      cleanupVerdictLabel = 'Evaluar según reposición';
      cleanupReason = `Tiene ${coveredSkuCount} SKUs (${coveredBoxes} b.) en picking${
        pickingClearedSlotsCount > 0 ? ` y vaciaría ${pickingClearedSlotsCount} pos.` : ''
      }, pero aún faltan ${missingSkuCount} SKUs en picking.`;
    } else {
      cleanupVerdict = 'no_conviene';
      cleanupVerdictLabel = 'No conviene todavía';
      cleanupReason =
        coveredBoxes <= 0
          ? 'Sin stock disponible en picking para los SKUs pedidos.'
          : `Cobertura baja (${skuCoveragePct}% SKUs) y poco impacto en limpieza (${pickingClearedSlotsCount} pos.) o barrido (${sweptPendingSkuIds.length} SKUs).`;
    }

    evaluatedBranches.push({
      branchKey,
      branchCode,
      branchName,
      locality,
      zoneId,
      zoneName,
      days,
      isTodayJornada,
      dayOffset,
      nextDispatchDay,
      dayGroupLabel,
      skuCount,
      totalBoxes,
      coveredSkuCount,
      missingSkuCount,
      coveredBoxes,
      missingBoxes,
      skuCoveragePct,
      boxCoveragePct,
      canAssembleComplete,
      canAssembleSequentially: false,
      sequentialConflictSkus: [],
      canCompleteWithReserve,
      maxOrderAgeDays: acc.maxOrderAgeDays,
      orderLinesCount: acc.orderLinesCount,
      skuLines,
      missingSkuLines,
      pickingClearedSkuIds,
      pickingClearedSlotsCount,
      permanentSlotReleaseSkuIds,
      sweptPendingSkuIds,
      cleanupScore,
      cleanupVerdict,
      cleanupVerdictLabel,
      cleanupReason,
    });
  }

  // Sort globally:
  // 1) dayOffset ascending (Jornada de hoy = 0 first, then +1d, +2d, ..., 99)
  // 2) canAssembleComplete true first
  // 3) fewest missing SKUs / highest coverage %
  // 4) totalBoxes descending
  // 5) branchCode numeric ascending
  evaluatedBranches.sort((a, b) => {
    if (a.dayOffset !== b.dayOffset) return a.dayOffset - b.dayOffset;
    if (a.canAssembleComplete !== b.canAssembleComplete) {
      return a.canAssembleComplete ? -1 : 1;
    }
    if (a.missingSkuCount !== b.missingSkuCount) {
      return a.missingSkuCount - b.missingSkuCount;
    }
    if (a.skuCoveragePct !== b.skuCoveragePct) {
      return b.skuCoveragePct - a.skuCoveragePct;
    }
    if (a.totalBoxes !== b.totalBoxes) return b.totalBoxes - a.totalBoxes;
    const numA = Number(a.branchCode);
    const numB = Number(b.branchCode);
    if (Number.isFinite(numA) && Number.isFinite(numB)) return numA - numB;
    return a.branchCode.localeCompare(b.branchCode);
  });

  // Simulate sequential picking consumption across ready branches in priority order
  const remainingPickingBySku = new Map<string, number>();
  for (const sku of skus) {
    remainingPickingBySku.set(
      sku.id.trim().toUpperCase(),
      Math.max(0, Number(sku.stockPicking) || 0)
    );
  }

  let totalSequentialReadyBranches = 0;
  for (const b of evaluatedBranches) {
    if (!b.canAssembleComplete) continue;
    const conflictSkus: string[] = [];
    for (const line of b.skuLines) {
      const key = line.skuId.trim().toUpperCase();
      const rem = remainingPickingBySku.get(key) ?? 0;
      if (rem + 0.0001 < line.requestedBoxes) {
        conflictSkus.push(line.skuId);
      }
    }
    if (conflictSkus.length === 0) {
      b.canAssembleSequentially = true;
      totalSequentialReadyBranches += 1;
      for (const line of b.skuLines) {
        const key = line.skuId.trim().toUpperCase();
        const rem = remainingPickingBySku.get(key) ?? 0;
        remainingPickingBySku.set(key, Math.max(0, roundQty(rem - line.requestedBoxes)));
      }
    } else {
      b.canAssembleSequentially = false;
      b.sequentialConflictSkus = conflictSkus;
    }
  }

  // Group by dayOffset (always include Jornada de hoy as first group)
  const groupMap = new Map<number, BranchReadinessItem[]>();
  groupMap.set(0, []);
  for (const b of evaluatedBranches) {
    const list = groupMap.get(b.dayOffset) || [];
    list.push(b);
    groupMap.set(b.dayOffset, list);
  }

  const orderedOffsets = Array.from(groupMap.keys()).sort((a, b) => a - b);
  const dayGroups: BranchReadinessDayGroup[] = orderedOffsets.map((offset) => {
    const list = groupMap.get(offset) || [];
    const dispatchDay: WeekDay | null =
      offset === 0
        ? referenceDay
        : offset >= 1 && offset <= 6
          ? WEEKDAY_ORDER[(WEEKDAY_ORDER.indexOf(referenceDay) + offset) % 7]
          : null;
    const uniqueSkuSet = new Set<string>();
    const missingSkuSet = new Set<string>();
    let readyCount = 0;
    let totalBoxes = 0;
    let readyBoxes = 0;

    for (const b of list) {
      totalBoxes = roundQty(totalBoxes + b.totalBoxes);
      if (b.canAssembleComplete) {
        readyCount += 1;
        readyBoxes = roundQty(readyBoxes + b.totalBoxes);
      }
      for (const s of b.skuLines) {
        uniqueSkuSet.add(s.skuId);
        if (!s.isCovered) missingSkuSet.add(s.skuId);
      }
    }

    return {
      dayOffset: offset,
      dispatchDay,
      label: getDayLabel(offset, dispatchDay),
      isTodayJornada: offset === 0,
      branches: list,
      readyCount,
      totalBranchesCount: list.length,
      totalBoxes,
      readyBoxes,
      uniqueSkuIds: Array.from(uniqueSkuSet),
      missingSkuIds: Array.from(missingSkuSet),
    };
  });

  const todayGroup = dayGroups[0];
  const nextDaysGroups = dayGroups.slice(1).filter((g) => g.branches.length > 0);
  const todayAllBranches = todayGroup.branches;
  const todayReadyBranches = todayAllBranches.filter((b) => b.canAssembleComplete);
  const nextDaysAllBranches = evaluatedBranches.filter((b) => !b.isTodayJornada);
  const nextDaysReadyBranches = nextDaysAllBranches.filter((b) => b.canAssembleComplete);

  const allBottleneckSet = new Set<string>();
  const allClearablePickingSet = new Set<string>();
  const allSweepablePendingSet = new Set<string>();
  let recommendedCleanupBranchesCount = 0;

  for (const b of evaluatedBranches) {
    if (b.cleanupVerdict === 'muy_conveniente' || b.cleanupVerdict === 'conveniente') {
      recommendedCleanupBranchesCount += 1;
    }
    for (const m of b.missingSkuLines) {
      allBottleneckSet.add(m.skuId);
    }
    for (const id of b.pickingClearedSkuIds) {
      allClearablePickingSet.add(id);
    }
    for (const id of b.sweptPendingSkuIds) {
      allSweepablePendingSet.add(id);
    }
  }

  return {
    referenceDay,
    hasBranchOrderData: linesWithBranch > 0,
    totalOrderLines: orderLines.length,
    linesWithBranch,
    linesWithoutBranch,
    allBranches: evaluatedBranches,
    dayGroups,
    todayGroup,
    nextDaysGroups,
    todayReadyBranches,
    todayAllBranches,
    nextDaysReadyBranches,
    nextDaysAllBranches,
    totalReadyBranches: todayReadyBranches.length + nextDaysReadyBranches.length,
    totalSequentialReadyBranches,
    todayBottleneckSkuIds: todayGroup.missingSkuIds,
    allBottleneckSkuIds: Array.from(allBottleneckSet),
    recommendedCleanupBranchesCount,
    allClearablePickingSkuIds: Array.from(allClearablePickingSet),
    allSweepablePendingSkuIds: Array.from(allSweepablePendingSet),
  };
}
