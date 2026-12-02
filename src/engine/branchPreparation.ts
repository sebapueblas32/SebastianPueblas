import {
  DeletedOrderRecord,
  DeleteOrderReason,
  OrderLineSnapshot,
  PreparedBranchRecord,
  PreparedBranchSkuDeduction,
  PreparedBranchSlotDelta,
  SkuItem,
  SlotStockEntry,
} from '../types/logistics';
import {
  BranchReadinessItem,
  extractBranchCodeFromOrderLine,
  normalizeBranchCodeKey,
} from './branchReadiness';
import { parseWarehousePosition } from './warehouseLayout';

function roundQty(val: number): number {
  return Math.round(val * 100) / 100;
}

function isPickingSlotEntry(entry: SlotStockEntry): boolean {
  if (entry.role === 'picking') return true;
  if (entry.role === 'reserve') return false;
  const parsed = parseWarehousePosition(entry.slot);
  return parsed?.role === 'picking';
}

/**
 * Marks a branch as prepared:
 * - Removes that branch's open order lines from the active orders snapshot.
 * - Deducts each ordered SKU's boxes strictly from the picking sector
 *   (`stockPicking` and picking `stockPositions` entries; reserve/pulmón is never touched).
 * - Deducts the fulfilled branch order quantity from `demandByGroup` so replenishment
 *   deficits remain accurate without double-counting the prepared branch.
 * - Returns an exact reversible `PreparedBranchRecord` so the operator can undo cleanly.
 */
export function prepareBranchFromPicking(
  branchItem: BranchReadinessItem,
  orderLines: OrderLineSnapshot[],
  skus: SkuItem[]
): {
  nextSkus: SkuItem[];
  nextOrderLines: OrderLineSnapshot[];
  record: PreparedBranchRecord;
} {
  const targetKey = branchItem.branchKey;

  const removedOrderLines: OrderLineSnapshot[] = [];
  const nextOrderLines: OrderLineSnapshot[] = [];

  for (const line of orderLines) {
    const rawCode = extractBranchCodeFromOrderLine(line);
    const key = rawCode ? normalizeBranchCodeKey(rawCode) : '';
    if (key && key === targetKey) {
      removedOrderLines.push(line);
    } else {
      nextOrderLines.push(line);
    }
  }

  // Aggregate requested quantities and order-line count per SKU for this branch
  const reqBySku = new Map<
    string,
    { skuId: string; skuName: string; requestedBoxes: number; lineCount: number }
  >();

  for (const line of removedOrderLines) {
    const qty = Number(line.qty) || 0;
    if (qty <= 0) continue;
    const skuKey = line.skuId.trim().toUpperCase();
    const existing = reqBySku.get(skuKey);
    if (existing) {
      existing.requestedBoxes = roundQty(existing.requestedBoxes + qty);
      existing.lineCount += 1;
      if (!existing.skuName && line.skuName) existing.skuName = line.skuName;
    } else {
      reqBySku.set(skuKey, {
        skuId: line.skuId.trim(),
        skuName: line.skuName || `Producto ${line.skuId.trim()}`,
        requestedBoxes: roundQty(qty),
        lineCount: 1,
      });
    }
  }

  const deductions: PreparedBranchSkuDeduction[] = [];
  const matchedSkuKeys = new Set<string>();

  const nextSkus = skus.map((sku) => {
    const skuKey = sku.id.trim().toUpperCase();
    const req = reqBySku.get(skuKey);
    if (!req) return sku;

    matchedSkuKeys.add(skuKey);
    const prevPicking = Math.max(0, Number(sku.stockPicking) || 0);
    const deductedPicking = roundQty(Math.min(prevPicking, req.requestedBoxes));
    const shortfall = roundQty(Math.max(0, req.requestedBoxes - deductedPicking));
    const newStockPicking = Math.max(0, roundQty(prevPicking - deductedPicking));

    // Deduct strictly from picking slots in stockPositions (never touch reserve)
    let nextStockPositions = sku.stockPositions;
    const slotDeltas: PreparedBranchSlotDelta[] = [];

    if (Array.isArray(sku.stockPositions) && deductedPicking > 0) {
      let remainingToDeduct = deductedPicking;
      nextStockPositions = sku.stockPositions.map((entry) => {
        if (remainingToDeduct <= 0.0001 || !isPickingSlotEntry(entry)) {
          return entry;
        }
        const slotQty = Math.max(0, Number(entry.qty) || 0);
        if (slotQty <= 0) return entry;

        const take = roundQty(Math.min(slotQty, remainingToDeduct));
        const slotAvail = Math.max(0, Number(entry.availableQty) || 0);
        const takeAvail = roundQty(Math.min(slotAvail, take));

        remainingToDeduct = Math.max(0, roundQty(remainingToDeduct - take));
        slotDeltas.push({
          slot: entry.slot,
          deductedQty: take,
          deductedAvailableQty: takeAvail,
        });

        return {
          ...entry,
          qty: Math.max(0, roundQty(slotQty - take)),
          availableQty: Math.max(0, roundQty(slotAvail - takeAvail)),
        };
      });
    }

    // Deduct branch's fulfilled order from demandByGroup (prioritizing branch's zone)
    const nextDemandByGroup: Record<string, number> = { ...(sku.demandByGroup || {}) };
    const demandDeltasByGroup: Record<string, number> = {};
    let remainingDemandToDeduct = req.requestedBoxes;

    const groupPriority: string[] = [];
    if (branchItem.zoneId && ['G1', 'G2', 'G3', 'G4'].includes(branchItem.zoneId)) {
      groupPriority.push(branchItem.zoneId);
    }
    for (const gId of ['G1', 'G2', 'G3', 'G4']) {
      if (!groupPriority.includes(gId)) groupPriority.push(gId);
    }
    for (const gId of Object.keys(nextDemandByGroup)) {
      if (!groupPriority.includes(gId)) groupPriority.push(gId);
    }

    for (const gId of groupPriority) {
      if (remainingDemandToDeduct <= 0.0001) break;
      const currentVal = Math.max(0, Number(nextDemandByGroup[gId]) || 0);
      if (currentVal <= 0) continue;
      const take = roundQty(Math.min(currentVal, remainingDemandToDeduct));
      nextDemandByGroup[gId] = Math.max(0, roundQty(currentVal - take));
      demandDeltasByGroup[gId] = take;
      remainingDemandToDeduct = Math.max(0, roundQty(remainingDemandToDeduct - take));
    }

    const remainingTotalDemand = Object.values(nextDemandByGroup).reduce(
      (sum, v) => sum + Math.max(0, Number(v) || 0),
      0
    );

    const nextOpenOrdersCount = Math.max(
      0,
      (sku.openOrdersCount ?? 0) - req.lineCount
    );

    // If SKU had been marked Completado and now falls below remaining demand, reopen as Pendiente
    const nextStatus =
      sku.status === 'Completado' && remainingTotalDemand > newStockPicking
        ? 'Pendiente'
        : sku.status;

    deductions.push({
      skuId: sku.id,
      skuName: sku.name,
      requestedBoxes: req.requestedBoxes,
      deductedPickingBoxes: deductedPicking,
      shortfallBoxes: shortfall,
      previousStockPicking: prevPicking,
      newStockPicking,
      slotDeltas,
      demandDeltasByGroup,
      removedOrderLinesCount: req.lineCount,
      previousStatus: sku.status,
    });

    return {
      ...sku,
      stockPicking: newStockPicking,
      stockPositions: nextStockPositions,
      demandByGroup: nextDemandByGroup,
      openOrdersCount: nextOpenOrdersCount,
      status: nextStatus,
    };
  });

  // Track SKUs ordered by the branch that were not in the stock catalog
  for (const [skuKey, req] of reqBySku.entries()) {
    if (matchedSkuKeys.has(skuKey)) continue;
    deductions.push({
      skuId: req.skuId,
      skuName: req.skuName,
      requestedBoxes: req.requestedBoxes,
      deductedPickingBoxes: 0,
      shortfallBoxes: req.requestedBoxes,
      previousStockPicking: 0,
      newStockPicking: 0,
      slotDeltas: [],
      demandDeltasByGroup: {},
      removedOrderLinesCount: req.lineCount,
      previousStatus: 'Pendiente',
    });
  }

  deductions.sort((a, b) => b.deductedPickingBoxes - a.deductedPickingBoxes);

  const totalRequestedBoxes = roundQty(
    deductions.reduce((sum, d) => sum + d.requestedBoxes, 0)
  );
  const totalDeductedPickingBoxes = roundQty(
    deductions.reduce((sum, d) => sum + d.deductedPickingBoxes, 0)
  );
  const totalShortfallBoxes = roundQty(
    deductions.reduce((sum, d) => sum + d.shortfallBoxes, 0)
  );

  const record: PreparedBranchRecord = {
    id: `PREP-${targetKey}-${Date.now()}`,
    branchKey: targetKey,
    branchCode: branchItem.branchCode,
    branchName: branchItem.branchName,
    locality: branchItem.locality,
    zoneId: branchItem.zoneId,
    zoneName: branchItem.zoneName,
    preparedAtIso: new Date().toISOString(),
    wasCompleteInPicking: totalShortfallBoxes <= 0.0001,
    totalRequestedBoxes,
    totalDeductedPickingBoxes,
    totalShortfallBoxes,
    skuCount: deductions.length,
    deductions,
    removedOrderLines,
  };

  return { nextSkus, nextOrderLines, record };
}

/**
 * Reverses a previously prepared branch record:
 * - Restores the exact picking stock (`stockPicking` and picking `stockPositions` entries).
 * - Restores `demandByGroup`, `openOrdersCount`, and `previousStatus`.
 * - Re-inserts the branch's original order lines back into `orderLines`.
 */
export function undoPreparedBranch(
  record: PreparedBranchRecord,
  orderLines: OrderLineSnapshot[],
  skus: SkuItem[]
): {
  nextSkus: SkuItem[];
  nextOrderLines: OrderLineSnapshot[];
} {
  const deductionBySku = new Map<string, PreparedBranchSkuDeduction>();
  for (const d of record.deductions) {
    deductionBySku.set(d.skuId.trim().toUpperCase(), d);
  }

  const nextSkus = skus.map((sku) => {
    const ded = deductionBySku.get(sku.id.trim().toUpperCase());
    if (!ded) return sku;

    const restoredStockPicking = roundQty(
      Math.max(0, Number(sku.stockPicking) || 0) + ded.deductedPickingBoxes
    );

    let nextStockPositions = sku.stockPositions;
    if (Array.isArray(sku.stockPositions) && ded.slotDeltas.length > 0) {
      const deltaMap = new Map<string, PreparedBranchSlotDelta>();
      for (const sd of ded.slotDeltas) {
        deltaMap.set(sd.slot.trim().toUpperCase(), sd);
      }
      nextStockPositions = sku.stockPositions.map((entry) => {
        if (!isPickingSlotEntry(entry)) return entry;
        const delta = deltaMap.get(entry.slot.trim().toUpperCase());
        if (!delta) return entry;
        return {
          ...entry,
          qty: roundQty((Number(entry.qty) || 0) + delta.deductedQty),
          availableQty: roundQty(
            (Number(entry.availableQty) || 0) + delta.deductedAvailableQty
          ),
        };
      });
    }

    const nextDemandByGroup: Record<string, number> = { ...(sku.demandByGroup || {}) };
    for (const [gId, deltaQty] of Object.entries(ded.demandDeltasByGroup || {})) {
      nextDemandByGroup[gId] = roundQty((Number(nextDemandByGroup[gId]) || 0) + deltaQty);
    }

    return {
      ...sku,
      stockPicking: restoredStockPicking,
      stockPositions: nextStockPositions,
      demandByGroup: nextDemandByGroup,
      openOrdersCount: (sku.openOrdersCount ?? 0) + ded.removedOrderLinesCount,
      status: ded.previousStatus,
    };
  });

  const nextOrderLines = [...orderLines, ...record.removedOrderLines];
  return { nextSkus, nextOrderLines };
}

export interface DeleteSkuOrderParams {
  skuId: string;
  skuName?: string;
  scope: 'branch' | 'all';
  branchKey?: string;
  branchCode?: string;
  branchName?: string;
  branchZoneId?: string;
  reason: DeleteOrderReason;
  customNote?: string;
}

/**
 * Deletes an open SKU order (either for a specific branch or across all branches)
 * without altering picking or reserve stock, returning a reversible DeletedOrderRecord.
 */
export function deleteSkuOrder(
  params: DeleteSkuOrderParams,
  orderLines: OrderLineSnapshot[],
  skus: SkuItem[]
): {
  nextSkus: SkuItem[];
  nextOrderLines: OrderLineSnapshot[];
  record: DeletedOrderRecord;
} {
  const targetSkuKey = params.skuId.trim().toUpperCase();
  const targetBranchKey = params.branchKey
    ? normalizeBranchCodeKey(params.branchKey)
    : '';

  const removedOrderLines: OrderLineSnapshot[] = [];
  const nextOrderLines: OrderLineSnapshot[] = [];

  for (const line of orderLines) {
    const lineSkuKey = line.skuId.trim().toUpperCase();
    if (lineSkuKey !== targetSkuKey) {
      nextOrderLines.push(line);
      continue;
    }
    if (params.scope === 'all') {
      removedOrderLines.push(line);
      continue;
    }
    const lineBranchRaw = extractBranchCodeFromOrderLine(line);
    const lineBranchKey = lineBranchRaw ? normalizeBranchCodeKey(lineBranchRaw) : '';
    if (targetBranchKey && lineBranchKey === targetBranchKey) {
      removedOrderLines.push(line);
    } else {
      nextOrderLines.push(line);
    }
  }

  const removedBoxesFromLines = roundQty(
    removedOrderLines.reduce((sum, l) => sum + Math.max(0, Number(l.qty) || 0), 0)
  );

  // Remaining lines for this SKU (to recompute oldestOrderAgeDays / oldestOrderDate)
  const remainingSkuLines = nextOrderLines.filter(
    (l) => l.skuId.trim().toUpperCase() === targetSkuKey
  );
  let remainingMaxAge = 0;
  let remainingOldestDate: string | undefined;
  for (const l of remainingSkuLines) {
    const age = Number(l.ageDays) || 0;
    if (age > remainingMaxAge) remainingMaxAge = age;
    if (l.orderDateIso && (!remainingOldestDate || l.orderDateIso < remainingOldestDate)) {
      remainingOldestDate = l.orderDateIso;
    }
  }

  let resolvedSkuName = params.skuName || `Producto ${params.skuId}`;
  let demandDeltasByGroup: Record<string, number> = {};
  let removedBoxes = removedBoxesFromLines;
  let previousOpenOrdersCount = 0;
  let previousOldestOrderAgeDays: number | undefined;
  let previousOldestOrderDate: string | undefined;

  const nextSkus = skus.map((sku) => {
    if (sku.id.trim().toUpperCase() !== targetSkuKey) return sku;

    resolvedSkuName = sku.name || resolvedSkuName;
    previousOpenOrdersCount = sku.openOrdersCount ?? 0;
    previousOldestOrderAgeDays = sku.oldestOrderAgeDays;
    previousOldestOrderDate = sku.oldestOrderDate;

    const currentDemandByGroup: Record<string, number> = { ...(sku.demandByGroup || {}) };

    if (params.scope === 'all') {
      let totalDemandSum = 0;
      for (const [gId, val] of Object.entries(currentDemandByGroup)) {
        const clean = Math.max(0, Number(val) || 0);
        if (clean > 0) {
          demandDeltasByGroup[gId] = clean;
          totalDemandSum = roundQty(totalDemandSum + clean);
        }
      }
      removedBoxes = Math.max(removedBoxesFromLines, totalDemandSum);
      return {
        ...sku,
        demandByGroup: { G1: 0, G2: 0, G3: 0, G4: 0 },
        openOrdersCount: 0,
        oldestOrderAgeDays: 0,
        oldestOrderDate: undefined,
      };
    }

    // Scope = branch: deduct only this branch's quantity from demandByGroup
    const nextDemandByGroup: Record<string, number> = { ...currentDemandByGroup };
    let remainingToDeduct = removedBoxesFromLines;
    const groupPriority: string[] = [];
    if (params.branchZoneId && ['G1', 'G2', 'G3', 'G4'].includes(params.branchZoneId)) {
      groupPriority.push(params.branchZoneId);
    }
    for (const gId of ['G1', 'G2', 'G3', 'G4']) {
      if (!groupPriority.includes(gId)) groupPriority.push(gId);
    }
    for (const gId of Object.keys(nextDemandByGroup)) {
      if (!groupPriority.includes(gId)) groupPriority.push(gId);
    }

    for (const gId of groupPriority) {
      if (remainingToDeduct <= 0.0001) break;
      const curr = Math.max(0, Number(nextDemandByGroup[gId]) || 0);
      if (curr <= 0) continue;
      const take = roundQty(Math.min(curr, remainingToDeduct));
      nextDemandByGroup[gId] = Math.max(0, roundQty(curr - take));
      demandDeltasByGroup[gId] = take;
      remainingToDeduct = Math.max(0, roundQty(remainingToDeduct - take));
    }

    const nextOpenCount = Math.max(0, previousOpenOrdersCount - removedOrderLines.length);
    const hasRemainingDemand = Object.values(nextDemandByGroup).some((v) => v > 0.0001);

    return {
      ...sku,
      demandByGroup: nextDemandByGroup,
      openOrdersCount: nextOpenCount,
      oldestOrderAgeDays: hasRemainingDemand
        ? remainingSkuLines.length > 0
          ? remainingMaxAge
          : previousOldestOrderAgeDays
        : 0,
      oldestOrderDate: hasRemainingDemand
        ? remainingSkuLines.length > 0
          ? remainingOldestDate
          : previousOldestOrderDate
        : undefined,
    };
  });

  const record: DeletedOrderRecord = {
    id: `DELORD-${targetSkuKey}-${Date.now()}`,
    deletedAtIso: new Date().toISOString(),
    skuId: params.skuId.trim(),
    skuName: resolvedSkuName,
    scope: params.scope,
    branchKey: targetBranchKey || undefined,
    branchCode: params.branchCode,
    branchName: params.branchName,
    reason: params.reason,
    customNote: params.customNote?.trim() || undefined,
    removedBoxes,
    removedOrderLines,
    demandDeltasByGroup,
    previousOpenOrdersCount,
    previousOldestOrderAgeDays,
    previousOldestOrderDate,
  };

  return { nextSkus, nextOrderLines, record };
}

/**
 * Restores a previously deleted SKU order back into orderLines and sku.demandByGroup.
 */
export function undoDeletedSkuOrder(
  record: DeletedOrderRecord,
  orderLines: OrderLineSnapshot[],
  skus: SkuItem[]
): {
  nextSkus: SkuItem[];
  nextOrderLines: OrderLineSnapshot[];
} {
  const targetSkuKey = record.skuId.trim().toUpperCase();

  const nextSkus = skus.map((sku) => {
    if (sku.id.trim().toUpperCase() !== targetSkuKey) return sku;
    const nextDemandByGroup: Record<string, number> = { ...(sku.demandByGroup || {}) };
    for (const [gId, delta] of Object.entries(record.demandDeltasByGroup || {})) {
      nextDemandByGroup[gId] = roundQty((Number(nextDemandByGroup[gId]) || 0) + delta);
    }
    return {
      ...sku,
      demandByGroup: nextDemandByGroup,
      openOrdersCount: Math.max(
        record.previousOpenOrdersCount,
        (sku.openOrdersCount ?? 0) + record.removedOrderLines.length
      ),
      oldestOrderAgeDays: record.previousOldestOrderAgeDays ?? sku.oldestOrderAgeDays,
      oldestOrderDate: record.previousOldestOrderDate ?? sku.oldestOrderDate,
    };
  });

  const nextOrderLines = [...orderLines, ...record.removedOrderLines];
  return { nextSkus, nextOrderLines };
}
