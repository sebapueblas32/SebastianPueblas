import { PrioritizedTask } from '../types/logistics';
import {
  PICKING_ROUTE_INDEX_MAP,
  getPickingLayoutSortKey,
  parseWarehousePosition,
} from './warehouseLayout';

export interface ReaproItem {
  task: PrioritizedTask;
  palletsCount: number;
  boxesQty: number;
  palletBoxes: number;
  hasPartialComplement: boolean;
  complementBoxes: number;
  pickingSlot: string;
  reserveSlot: string;
  aisleLabel: string;
  layoutSortKey: number;
  layoutRouteIndex: number | null;
}

export interface ReponerItem {
  task: PrioritizedTask;
  partialBoxes: number;
  palletBoxes: number;
  palletPct: number;
  estimatedLayers: number;
  isComplementOfReapro: boolean;
  reaproPalletsCount: number;
  pickingSlot: string;
  reserveSlot: string;
  aisleLabel: string;
  layoutSortKey: number;
  layoutRouteIndex: number | null;
}

export interface ReaproReponerPlan {
  reapros: ReaproItem[];
  reponers: ReponerItem[];
  withoutReserve: PrioritizedTask[];
  mixedSkuCount: number;
  totalReaproPallets: number;
  totalReaproBoxes: number;
  totalReponerBoxes: number;
  totalReponerLayers: number;
  pendingReaproCount: number;
  pendingReponerCount: number;
  completedReaproCount: number;
  completedReponerCount: number;
}

function getSlotMeta(rawSlot: string, fallbackAisle: string) {
  const parsed = parseWarehousePosition(rawSlot || '');
  const canonical = parsed ? parsed.canonicalCode : (rawSlot || 'Sin asignar').trim();
  const layoutSortKey = getPickingLayoutSortKey(canonical);
  const layoutRouteIndex = PICKING_ROUTE_INDEX_MAP.get(canonical) ?? null;
  let aisleLabel = fallbackAisle || 'Sin calle';
  if (parsed) {
    aisleLabel =
      parsed.aisleKey === 'PAN'
        ? 'Calle PAN'
        : `Calle ${parsed.aisleKey}`;
  }
  return { canonical, aisleLabel, layoutSortKey, layoutRouteIndex };
}

/**
 * Separa la necesidad diaria priorizada en dos listas operativas exactas:
 * - REAPRO: pallets completos bajados a picking (fullPalletsCount >= 1)
 * - REPONER: bajada parcial de bultos desde una posición de pulmón (remainderBoxes > 0)
 * Si un SKU requiere pallets completos + un remanente parcial (full_plus_partial),
 * aparece en REAPRO por los pallets enteros y en REPONER por la fracción restante.
 */
export function buildReaproReponerPlan(
  tasks: PrioritizedTask[],
  includeCompleted = false
): ReaproReponerPlan {
  const reapros: ReaproItem[] = [];
  const reponers: ReponerItem[] = [];
  const withoutReserve: PrioritizedTask[] = [];
  let mixedSkuCount = 0;

  let pendingReaproCount = 0;
  let pendingReponerCount = 0;
  let completedReaproCount = 0;
  let completedReponerCount = 0;

  for (const task of tasks) {
    if (task.netDeficit <= 0) continue;

    const isCompleted = task.sku.status === 'Completado';
    const hasReapro = task.fullPalletsCount >= 1 && task.recommendedQty > 0;
    const hasReponer = task.remainderBoxes > 0 && task.recommendedQty > 0;

    if (hasReapro) {
      if (isCompleted) completedReaproCount++;
      else pendingReaproCount++;
    }
    if (hasReponer) {
      if (isCompleted) completedReponerCount++;
      else pendingReponerCount++;
    }

    if (!includeCompleted && isCompleted) continue;

    if (task.recommendedQty <= 0) {
      if (task.reserveShortage || task.sku.stockReserve <= 0) {
        withoutReserve.push(task);
      }
      continue;
    }

    const slotMeta = getSlotMeta(task.sku.pickingSlot, task.sku.aisle);
    const reserveSlot = (task.sku.reserveSlot || 'Pulmón').trim();
    const palletBoxes = Math.max(1, task.palletBoxes || task.sku.boxesPerPallet || 48);
    const layerBoxes = Math.max(1, task.sku.boxesPerLayer || 8);

    if (hasReapro && hasReponer) {
      mixedSkuCount++;
    }

    if (hasReapro) {
      reapros.push({
        task,
        palletsCount: task.fullPalletsCount,
        boxesQty: task.fullPalletsCount * palletBoxes,
        palletBoxes,
        hasPartialComplement: hasReponer,
        complementBoxes: task.remainderBoxes,
        pickingSlot: slotMeta.canonical,
        reserveSlot,
        aisleLabel: slotMeta.aisleLabel,
        layoutSortKey: slotMeta.layoutSortKey,
        layoutRouteIndex: slotMeta.layoutRouteIndex,
      });
    }

    if (hasReponer) {
      const partialBoxes = task.remainderBoxes;
      reponers.push({
        task,
        partialBoxes,
        palletBoxes,
        palletPct: Math.min(99, Math.max(1, Math.round((partialBoxes / palletBoxes) * 100))),
        estimatedLayers: Math.max(1, Math.ceil(partialBoxes / layerBoxes)),
        isComplementOfReapro: hasReapro,
        reaproPalletsCount: task.fullPalletsCount,
        pickingSlot: slotMeta.canonical,
        reserveSlot,
        aisleLabel: slotMeta.aisleLabel,
        layoutSortKey: slotMeta.layoutSortKey,
        layoutRouteIndex: slotMeta.layoutRouteIndex,
      });
    }
  }

  return {
    reapros,
    reponers,
    withoutReserve,
    mixedSkuCount,
    totalReaproPallets: reapros.reduce((sum, r) => sum + r.palletsCount, 0),
    totalReaproBoxes: reapros.reduce((sum, r) => sum + r.boxesQty, 0),
    totalReponerBoxes: reponers.reduce((sum, r) => sum + r.partialBoxes, 0),
    totalReponerLayers: reponers.reduce((sum, r) => sum + r.estimatedLayers, 0),
    pendingReaproCount,
    pendingReponerCount,
    completedReaproCount,
    completedReponerCount,
  };
}

function escapeCsvCell(val: string | number | null | undefined): string {
  const str = val === null || val === undefined ? '' : String(val);
  if (str.includes(';') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportReaproReponerCsv(
  mode: 'reapro' | 'reponer' | 'both',
  reapros: ReaproItem[],
  reponers: ReponerItem[]
): void {
  const headers = [
    'Tipo_Operacion',
    'Prioridad_Score',
    'Urgencia',
    'Estado',
    'SKU',
    'Descripcion',
    'ABC',
    'Origen_Pulmon',
    'Destino_Picking',
    'Calle',
    'Pallets_Completos',
    'Bultos_Bajar',
    'Coef_Pallet',
    'Porcentaje_Pallet',
    'Camadas_Est',
    'Stock_Picking',
    'Stock_Pulmon',
    'Pedido_Dia',
    'Deficit_Neto',
    'Observacion',
  ];

  const rows: Array<Array<string | number>> = [];

  if (mode === 'reapro' || mode === 'both') {
    for (const r of reapros) {
      rows.push([
        'REAPRO (Pallet Completo)',
        r.task.score,
        r.task.urgency,
        r.task.sku.status,
        r.task.sku.id,
        r.task.sku.name,
        r.task.sku.abc,
        r.reserveSlot,
        r.pickingSlot,
        r.aisleLabel,
        r.palletsCount,
        r.boxesQty,
        r.palletBoxes,
        '100%',
        Math.ceil(r.boxesQty / Math.max(1, r.task.sku.boxesPerLayer || 8)),
        r.task.sku.stockPicking,
        r.task.sku.stockReserve,
        r.task.totalAdjustedDemand,
        r.task.netDeficit,
        r.hasPartialComplement
          ? `Además tiene ${r.complementBoxes} b. en REPONER`
          : r.task.replenishmentPolicyLabel,
      ]);
    }
  }

  if (mode === 'reponer' || mode === 'both') {
    for (const r of reponers) {
      rows.push([
        'REPONER (Parcial de Posicion)',
        r.task.score,
        r.task.urgency,
        r.task.sku.status,
        r.task.sku.id,
        r.task.sku.name,
        r.task.sku.abc,
        r.reserveSlot,
        r.pickingSlot,
        r.aisleLabel,
        0,
        r.partialBoxes,
        r.palletBoxes,
        `${r.palletPct}%`,
        r.estimatedLayers,
        r.task.sku.stockPicking,
        r.task.sku.stockReserve,
        r.task.totalAdjustedDemand,
        r.task.netDeficit,
        r.isComplementOfReapro
          ? `Complemento parcial tras ${r.reaproPalletsCount} REAPRO`
          : `Bajar ${r.partialBoxes} de ${r.palletBoxes} b. de posición`,
      ]);
    }
  }

  const csvContent =
    '\uFEFF' +
    [headers.join(';'), ...rows.map((row) => row.map(escapeCsvCell).join(';'))].join(
      '\n'
    );

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const today = new Date().toISOString().slice(0, 10);
  const prefix =
    mode === 'reapro'
      ? 'lista_REAPROS'
      : mode === 'reponer'
        ? 'lista_REPONER'
        : 'plan_REAPRO_y_REPONER';
  a.href = url;
  a.download = `${prefix}_${today}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
