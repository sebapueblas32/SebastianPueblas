import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Search,
  Download,
  ExternalLink,
  AlertTriangle,
  ArrowUpDown,
  ArrowRight,
  Package,
  Trash2,
  RotateCcw,
} from 'lucide-react';
import {
  AbcClass,
  ActiveTab,
  DeletedOrderRecord,
  DeleteOrderReason,
  PrioritizedTask,
  SkuItem,
} from '../types/logistics';
import { DeleteSkuOrderParams } from '../engine/branchPreparation';
import { getPickingLayoutSortKey } from '../engine/warehouseLayout';

export interface SkuDrilldownExtraItem {
  id: string;
  name: string;
  abc?: AbcClass;
  category?: string;
  demandBoxes?: number;
  note?: string;
}

export interface SkuDrilldownBranchContext {
  branchKey: string;
  branchCode: string;
  branchName: string;
  zoneId?: string;
}

export interface SkuDrilldownPayload {
  title: string;
  subtitle?: string;
  skuIds: string[];
  highlightMetric?: 'stockout' | 'fefo' | 'orderAge' | 'promo' | 'demand' | 'picking';
  goToTab?: { tab: ActiveTab; label: string };
  extraItems?: SkuDrilldownExtraItem[];
  branchContext?: SkuDrilldownBranchContext;
}

interface SkuDrilldownModalProps {
  payload: SkuDrilldownPayload | null;
  skus: SkuItem[];
  tasks: PrioritizedTask[];
  onClose: () => void;
  onSelectSku: (skuId: string) => void;
  onNavigateTab?: (tab: ActiveTab) => void;
  onDeleteSkuOrder?: (params: DeleteSkuOrderParams) => DeletedOrderRecord | null;
  onUndoDeletedOrder?: (recordId: string) => void;
}

const DELETE_REASONS: DeleteOrderReason[] = [
  'Sin stock / Faltante',
  'Cancelado por sucursal',
  'Error de pedido / Duplicado',
  'Otro motivo',
];

type DrilldownSort =
  | 'priority'
  | 'demand_desc'
  | 'picking_asc'
  | 'fefo_asc'
  | 'order_age_desc'
  | 'route';

interface ResolvedDrilldownRow {
  id: string;
  name: string;
  category: string;
  abc: AbcClass;
  promo: string;
  pickingSlot: string;
  reserveSlot: string;
  stockPicking: number;
  pickingCapacity: number;
  stockReserve: number;
  demand: number;
  recommendedQty: number;
  daysToExpiry: number | null;
  oldestOrderAgeDays: number;
  score: number;
  urgency: string;
  status: string;
  inCatalog: boolean;
  note?: string;
  task: PrioritizedTask | null;
}

function escapeCsvCell(val: string | number): string {
  const s = String(val ?? '');
  if (s.includes(';') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export const SkuDrilldownModal: React.FC<SkuDrilldownModalProps> = ({
  payload,
  skus,
  tasks,
  onClose,
  onSelectSku,
  onNavigateTab,
  onDeleteSkuOrder,
  onUndoDeletedOrder,
}) => {
  const [search, setSearch] = useState('');
  const [abcFilter, setAbcFilter] = useState<'ALL' | AbcClass>('ALL');
  const [sortBy, setSortBy] = useState<DrilldownSort>('priority');
  const [confirmDeleteRow, setConfirmDeleteRow] = useState<ResolvedDrilldownRow | null>(null);
  const [deleteReason, setDeleteReason] = useState<DeleteOrderReason>('Sin stock / Faltante');
  const [deleteNote, setDeleteNote] = useState('');
  const [deleteScope, setDeleteScope] = useState<'branch' | 'all'>('all');
  const [deletedInModal, setDeletedInModal] = useState<DeletedOrderRecord[]>([]);

  useEffect(() => {
    if (!payload) return;
    setSearch('');
    setAbcFilter('ALL');
    setConfirmDeleteRow(null);
    setDeleteReason('Sin stock / Faltante');
    setDeleteNote('');
    setDeleteScope(payload.branchContext ? 'branch' : 'all');
    setDeletedInModal([]);
    if (payload.highlightMetric === 'fefo') {
      setSortBy('fefo_asc');
    } else if (payload.highlightMetric === 'orderAge') {
      setSortBy('order_age_desc');
    } else if (payload.highlightMetric === 'picking') {
      setSortBy('route');
    } else if (payload.highlightMetric === 'demand') {
      setSortBy('demand_desc');
    } else {
      setSortBy('priority');
    }
  }, [payload]);

  useEffect(() => {
    if (!payload) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [payload, onClose]);

  const resolvedRows = useMemo<ResolvedDrilldownRow[]>(() => {
    if (!payload) return [];
    const skuMap = new Map<string, SkuItem>();
    for (const s of skus) {
      skuMap.set(s.id.toUpperCase(), s);
    }
    const taskMap = new Map<string, PrioritizedTask>();
    for (const t of tasks) {
      taskMap.set(t.sku.id.toUpperCase(), t);
    }
    const extraMap = new Map<string, SkuDrilldownExtraItem>();
    if (payload.extraItems) {
      for (const ex of payload.extraItems) {
        extraMap.set(ex.id.toUpperCase(), ex);
      }
    }

    const deletedSkuKeys = new Set(
      deletedInModal.map((d) => d.skuId.trim().toUpperCase())
    );
    const seen = new Set<string>();
    const list: ResolvedDrilldownRow[] = [];

    for (const rawId of payload.skuIds) {
      const key = rawId.trim().toUpperCase();
      if (!key || seen.has(key) || deletedSkuKeys.has(key)) continue;
      seen.add(key);

      const sku = skuMap.get(key);
      const task = taskMap.get(key) || null;
      const extra = extraMap.get(key);

      if (sku) {
        const demand = task
          ? task.totalAdjustedDemand
          : Object.values(sku.demandByGroup || {}).reduce(
              (sum, qty) => sum + (Number(qty) || 0),
              0
            );
        list.push({
          id: sku.id,
          name: sku.name,
          category: sku.category || 'Refrigerados',
          abc: sku.abc,
          promo: sku.promo,
          pickingSlot: sku.pickingSlot || 'Sin asignar',
          reserveSlot: sku.reserveSlot || 'Sin asignar',
          stockPicking: sku.stockPicking,
          pickingCapacity: sku.pickingCapacity,
          stockReserve: sku.stockReserve,
          demand: extra?.demandBoxes ?? demand,
          recommendedQty: task ? task.recommendedQty : 0,
          daysToExpiry: sku.daysToExpiry,
          oldestOrderAgeDays: sku.oldestOrderAgeDays ?? 0,
          score: task ? task.score : 0,
          urgency: task ? task.urgency : sku.activeToday ? 'Cubierto' : 'Inactivo',
          status: sku.status,
          inCatalog: true,
          note: extra?.note,
          task,
        });
      } else if (extra) {
        list.push({
          id: extra.id,
          name: extra.name,
          category: extra.category || 'Histórico / Consolidado',
          abc: extra.abc || 'C',
          promo: 'Ninguna',
          pickingSlot: 'Sin asignar',
          reserveSlot: 'Sin asignar',
          stockPicking: 0,
          pickingCapacity: 0,
          stockReserve: 0,
          demand: extra.demandBoxes ?? 0,
          recommendedQty: 0,
          daysToExpiry: null,
          oldestOrderAgeDays: 0,
          score: 0,
          urgency: 'Sin stock activo',
          status: '—',
          inCatalog: false,
          note: extra.note,
          task: null,
        });
      } else {
        list.push({
          id: rawId,
          name: `Artículo ${rawId}`,
          category: 'Sin ficha en catálogo',
          abc: 'C',
          promo: 'Ninguna',
          pickingSlot: 'Sin asignar',
          reserveSlot: 'Sin asignar',
          stockPicking: 0,
          pickingCapacity: 0,
          stockReserve: 0,
          demand: 0,
          recommendedQty: 0,
          daysToExpiry: null,
          oldestOrderAgeDays: 0,
          score: 0,
          urgency: '—',
          status: '—',
          inCatalog: false,
          task: null,
        });
      }
    }

    return list;
  }, [payload, skus, tasks, deletedInModal]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = resolvedRows.filter((r) => {
      if (abcFilter !== 'ALL' && r.abc !== abcFilter) return false;
      if (q) {
        const hay = `${r.id} ${r.name} ${r.category} ${r.pickingSlot} ${r.reserveSlot} ${r.note || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'priority') {
        if (b.score !== a.score) return b.score - a.score;
        return b.demand - a.demand;
      }
      if (sortBy === 'demand_desc') {
        if (b.demand !== a.demand) return b.demand - a.demand;
        return b.score - a.score;
      }
      if (sortBy === 'picking_asc') {
        if (a.stockPicking !== b.stockPicking) return a.stockPicking - b.stockPicking;
        return b.demand - a.demand;
      }
      if (sortBy === 'fefo_asc') {
        const fa = a.daysToExpiry ?? 9999;
        const fb = b.daysToExpiry ?? 9999;
        if (fa !== fb) return fa - fb;
        return b.stockPicking - a.stockPicking;
      }
      if (sortBy === 'order_age_desc') {
        if (b.oldestOrderAgeDays !== a.oldestOrderAgeDays) {
          return b.oldestOrderAgeDays - a.oldestOrderAgeDays;
        }
        return b.score - a.score;
      }
      const ka = getPickingLayoutSortKey(a.pickingSlot);
      const kb = getPickingLayoutSortKey(b.pickingSlot);
      if (ka !== kb) return ka - kb;
      return b.score - a.score;
    });
  }, [resolvedRows, search, abcFilter, sortBy]);

  const totals = useMemo(() => {
    let pickBoxes = 0;
    let resBoxes = 0;
    let demandBoxes = 0;
    let dropBoxes = 0;
    for (const r of filteredRows) {
      pickBoxes += r.stockPicking;
      resBoxes += r.stockReserve;
      demandBoxes += r.demand;
      dropBoxes += r.recommendedQty;
    }
    return { pickBoxes, resBoxes, demandBoxes, dropBoxes };
  }, [filteredRows]);

  if (!payload) return null;

  const openConfirmDelete = (row: ResolvedDrilldownRow) => {
    setConfirmDeleteRow(row);
    setDeleteReason('Sin stock / Faltante');
    setDeleteNote('');
    setDeleteScope(payload.branchContext ? 'branch' : 'all');
  };

  const handleConfirmDeleteOrder = () => {
    if (!confirmDeleteRow || !onDeleteSkuOrder) return;
    const rec = onDeleteSkuOrder({
      skuId: confirmDeleteRow.id,
      skuName: confirmDeleteRow.name,
      scope: payload.branchContext ? deleteScope : 'all',
      branchKey: payload.branchContext?.branchKey,
      branchCode: payload.branchContext?.branchCode,
      branchName: payload.branchContext?.branchName,
      branchZoneId: payload.branchContext?.zoneId,
      reason: deleteReason,
      customNote: deleteNote.trim() || undefined,
    });
    if (rec) {
      setDeletedInModal((prev) => [rec, ...prev]);
    }
    setConfirmDeleteRow(null);
    setDeleteNote('');
  };

  const handleUndoInModal = (recordId: string) => {
    if (!onUndoDeletedOrder) return;
    onUndoDeletedOrder(recordId);
    setDeletedInModal((prev) => prev.filter((d) => d.id !== recordId));
  };

  const handleExportCsv = () => {
    const headers = [
      'SKU',
      'Producto',
      'Categoria',
      'ABC',
      'Oferta',
      'Posicion_Picking',
      'Posicion_Pulmon',
      'Stock_Picking',
      'Stock_Pulmon',
      'Demanda',
      'A_Reponer',
      'FEFO_Dias',
      'Antiguedad_Pedido_Dias',
      'Urgencia',
      'Score',
      'Detalle',
    ];
    const lines = [
      headers.join(';'),
      ...filteredRows.map((r) =>
        [
          r.id,
          r.name,
          r.category,
          r.abc,
          r.promo,
          r.pickingSlot,
          r.reserveSlot,
          r.stockPicking,
          r.stockReserve,
          r.demand,
          r.recommendedQty,
          r.daysToExpiry ?? '',
          r.oldestOrderAgeDays,
          r.urgency,
          r.score,
          r.note || '',
        ]
          .map(escapeCsvCell)
          .join(';')
      ),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const slug = payload.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/gi, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 40);
    a.href = url;
    a.download = `CDR_SKUs_${slug || 'listado'}_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/40 p-3 sm:p-5"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={payload.title}
    >
      <div
        className="w-full max-w-6xl max-h-[88vh] bg-white border border-slate-200 rounded-md flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-2.5">
              <h2 className="text-base font-semibold text-slate-900 truncate">
                {payload.title}
              </h2>
              <span className="text-xs font-mono tabular-nums font-semibold text-sky-800">
                {resolvedRows.length.toLocaleString('es-AR')}{' '}
                {resolvedRows.length === 1 ? 'SKU' : 'SKUs'}
              </span>
            </div>
            {payload.subtitle && (
              <p className="text-xs text-slate-500 mt-0.5">{payload.subtitle}</p>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {payload.goToTab && onNavigateTab && (
              <button
                type="button"
                onClick={() => {
                  onNavigateTab(payload.goToTab!.tab);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-sky-900 bg-sky-50 border border-sky-200 rounded hover:bg-sky-100 whitespace-nowrap"
              >
                <span>{payload.goToTab.label}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredRows.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-sky-800 rounded hover:bg-sky-900 disabled:opacity-40 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exportar CSV ({filteredRows.length})</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded hover:bg-slate-100"
              aria-label="Cerrar listado de SKUs"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Filter & Summary Bar */}
        <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filtrar por código, producto o posición..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-700"
              />
            </div>

            <select
              value={abcFilter}
              onChange={(e) => setAbcFilter(e.target.value as 'ALL' | AbcClass)}
              aria-label="Filtrar por ABC"
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded text-slate-700"
            >
              <option value="ALL">ABC: Todos</option>
              <option value="A">Clase A</option>
              <option value="B">Clase B</option>
              <option value="C">Clase C</option>
            </select>

            <div className="inline-flex items-center gap-1.5">
              <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as DrilldownSort)}
                aria-label="Ordenar listado"
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded text-slate-700"
              >
                <option value="priority">Orden: Prioridad (Score)</option>
                <option value="demand_desc">Orden: Mayor demanda</option>
                <option value="picking_asc">Orden: Menor stock picking</option>
                <option value="fefo_asc">Orden: Vencimiento FEFO</option>
                <option value="order_age_desc">Orden: Mayor antigüedad pedido</option>
                <option value="route">Orden: Recorrido Picking</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs font-mono tabular-nums text-slate-600">
            <span>
              Pick: <strong className="text-slate-900">{totals.pickBoxes.toLocaleString('es-AR')} b.</strong>
            </span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span>
              Pulmón: <strong className="text-slate-900">{totals.resBoxes.toLocaleString('es-AR')} b.</strong>
            </span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span>
              Demanda: <strong className="text-slate-900">{totals.demandBoxes.toLocaleString('es-AR')} b.</strong>
            </span>
            {totals.dropBoxes > 0 && (
              <>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span>
                  A reponer:{' '}
                  <strong className="text-sky-900">+{totals.dropBoxes.toLocaleString('es-AR')} b.</strong>
                </span>
              </>
            )}
          </div>
        </div>

        {/* Inline Order Deletion Confirmation Panel */}
        {confirmDeleteRow && onDeleteSkuOrder && (
          <div className="px-5 py-3 bg-rose-50/90 border-b border-rose-200 text-xs space-y-2.5 shrink-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold text-rose-950">
                Eliminar pedido del artículo{' '}
                <span className="font-mono">{confirmDeleteRow.id}</span> · {confirmDeleteRow.name} (
                <span className="font-mono tabular-nums">
                  {confirmDeleteRow.demand.toLocaleString('es-AR')} b.
                </span>
                )
              </div>
              <button
                type="button"
                onClick={() => setConfirmDeleteRow(null)}
                className="text-rose-800 hover:underline font-medium"
              >
                Cancelar
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <label className="inline-flex items-center gap-1.5 text-rose-950">
                <span className="font-medium">Motivo:</span>
                <select
                  value={deleteReason}
                  onChange={(e) => setDeleteReason(e.target.value as DeleteOrderReason)}
                  className="px-2 py-1 bg-white border border-rose-300 rounded text-xs text-slate-900"
                >
                  {DELETE_REASONS.map((reason) => (
                    <option key={reason} value={reason}>
                      {reason}
                    </option>
                  ))}
                </select>
              </label>

              {payload.branchContext && (
                <div className="inline-flex items-center border border-rose-300 rounded overflow-hidden bg-white">
                  <button
                    type="button"
                    onClick={() => setDeleteScope('branch')}
                    className={`px-2.5 py-1 font-medium transition-colors ${
                      deleteScope === 'branch'
                        ? 'bg-rose-800 text-white'
                        : 'text-slate-700 hover:bg-rose-50'
                    }`}
                  >
                    Solo Suc. #{payload.branchContext.branchCode}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteScope('all')}
                    className={`px-2.5 py-1 font-medium transition-colors ${
                      deleteScope === 'all'
                        ? 'bg-rose-800 text-white'
                        : 'text-slate-700 hover:bg-rose-50'
                    }`}
                  >
                    Todas las sucursales
                  </button>
                </div>
              )}

              <input
                type="text"
                value={deleteNote}
                onChange={(e) => setDeleteNote(e.target.value)}
                placeholder="Observación opcional..."
                className="flex-1 min-w-[160px] px-2.5 py-1 bg-white border border-rose-300 rounded text-xs text-slate-900 placeholder:text-slate-400"
              />

              <button
                type="button"
                onClick={handleConfirmDeleteOrder}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-rose-700 hover:bg-rose-800 rounded transition-colors whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Confirmar eliminación</span>
              </button>
            </div>
          </div>
        )}

        {/* Recently Deleted Orders Banner with Undo */}
        {deletedInModal.length > 0 && (
          <div className="px-5 py-2 bg-amber-50 border-b border-amber-200 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="font-semibold">
                {deletedInModal.length === 1
                  ? `Pedido eliminado: ${deletedInModal[0].skuId}`
                  : `${deletedInModal.length} pedidos eliminados en este listado`}
              </span>
              <span className="text-amber-800">
                ({deletedInModal[0].reason}
                {deletedInModal[0].scope === 'branch' && deletedInModal[0].branchCode
                  ? ` · Suc. #${deletedInModal[0].branchCode}`
                  : ' · Todas las sucursales'}
                )
              </span>
            </div>
            {onUndoDeletedOrder && (
              <button
                type="button"
                onClick={() => handleUndoInModal(deletedInModal[0].id)}
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium bg-white border border-amber-300 text-amber-900 hover:bg-amber-100 rounded"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Deshacer último</span>
              </button>
            )}
          </div>
        )}

        {/* Table Body */}
        <div className="flex-1 overflow-auto">
          {filteredRows.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <Package className="w-8 h-8 text-slate-300 mx-auto" />
              <div className="text-sm font-medium text-slate-800">
                {resolvedRows.length === 0
                  ? 'No hay SKUs en este grupo actualmente'
                  : 'Ningún SKU coincide con el filtro ingresado'}
              </div>
              {search || abcFilter !== 'ALL' ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setAbcFilter('ALL');
                  }}
                  className="mt-2 px-3 py-1.5 text-xs font-medium text-sky-800 hover:underline"
                >
                  Limpiar filtros
                </button>
              ) : null}
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-slate-500 font-medium">
                <tr>
                  <th className="py-2.5 px-3 min-w-[240px]">SKU y Producto</th>
                  <th className="py-2.5 px-3 w-24 text-center">ABC / Oferta</th>
                  <th className="py-2.5 px-3 min-w-[130px]">Picking / Pulmón</th>
                  <th className="py-2.5 px-3 text-right w-24">Stock Pick</th>
                  <th className="py-2.5 px-3 text-right w-20">Pulmón</th>
                  <th className="py-2.5 px-3 text-right w-20">Demanda</th>
                  <th className="py-2.5 px-3 text-right w-24">A Reponer</th>
                  <th className="py-2.5 px-3 text-right w-24">FEFO / Ped.</th>
                  <th className="py-2.5 px-3 text-right w-24">Urgencia</th>
                  <th className="py-2.5 px-3 text-right w-32">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredRows.map((row) => (
                  <tr
                    key={row.id}
                    onClick={() => row.inCatalog && onSelectSku(row.id)}
                    className={
                      row.inCatalog
                        ? 'hover:bg-sky-50/50 cursor-pointer transition-colors'
                        : 'hover:bg-slate-50'
                    }
                  >
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono tabular-nums font-semibold text-slate-800">
                          {row.id}
                        </span>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span className="text-slate-500 truncate max-w-[160px]">
                          {row.category}
                        </span>
                      </div>
                      <div className="font-medium text-slate-900 truncate max-w-[300px] mt-0.5">
                        {row.name}
                      </div>
                      {row.note && (
                        <div className="text-[11px] text-sky-800 mt-0.5">{row.note}</div>
                      )}
                      {row.task?.orderExpirationAlert && (
                        <div className="inline-flex items-center gap-1 text-[11px] text-rose-700 font-medium mt-0.5">
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                          <span>Pedido {row.oldestOrderAgeDays}d / tope 10d WMS</span>
                        </div>
                      )}
                    </td>

                    <td className="py-2.5 px-3 text-center">
                      <div className="font-mono font-semibold text-slate-900">
                        Clase {row.abc}
                      </div>
                      <div
                        className={`text-[11px] truncate max-w-[100px] mx-auto ${
                          row.promo !== 'Ninguna'
                            ? 'text-sky-800 font-medium'
                            : 'text-slate-400'
                        }`}
                      >
                        {row.promo === 'Ninguna' ? 'Regular' : row.promo}
                      </div>
                    </td>

                    <td className="py-2.5 px-3 font-mono tabular-nums">
                      <div className="text-slate-900">{row.pickingSlot}</div>
                      <div className="text-[11px] text-slate-500">
                        Pulm: {row.reserveSlot}
                      </div>
                    </td>

                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      <span
                        className={
                          row.stockPicking === 0
                            ? 'text-red-700 font-semibold'
                            : 'text-slate-900 font-medium'
                        }
                      >
                        {row.stockPicking.toLocaleString('es-AR')}
                      </span>
                      {row.pickingCapacity > 0 && (
                        <span className="text-slate-400">/{row.pickingCapacity}</span>
                      )}
                    </td>

                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                      {row.stockReserve.toLocaleString('es-AR')}
                    </td>

                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium text-slate-900">
                      {row.demand.toLocaleString('es-AR')}
                    </td>

                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {row.recommendedQty > 0 ? (
                        <span className="font-semibold text-sky-900">
                          +{row.recommendedQty.toLocaleString('es-AR')}
                        </span>
                      ) : (
                        <span className="text-slate-400">0</span>
                      )}
                    </td>

                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      <div
                        className={
                          row.daysToExpiry !== null && row.daysToExpiry <= 5
                            ? 'text-red-700 font-semibold'
                            : row.daysToExpiry !== null && row.daysToExpiry <= 10
                              ? 'text-amber-700 font-semibold'
                              : 'text-slate-700'
                        }
                      >
                        {row.daysToExpiry !== null ? `${row.daysToExpiry}d FEFO` : '—'}
                      </div>
                      {row.oldestOrderAgeDays > 0 && (
                        <div
                          className={`text-[11px] ${
                            row.oldestOrderAgeDays >= 8
                              ? 'text-rose-700 font-semibold'
                              : row.oldestOrderAgeDays >= 6
                                ? 'text-amber-700'
                                : 'text-slate-500'
                          }`}
                        >
                          Ped. {row.oldestOrderAgeDays}d
                        </div>
                      )}
                    </td>

                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      <div
                        className={`font-semibold ${
                          row.urgency === 'Crítico'
                            ? 'text-red-700'
                            : row.urgency === 'Alto'
                              ? 'text-amber-700'
                              : row.urgency === 'Medio'
                                ? 'text-sky-800'
                                : 'text-slate-600'
                        }`}
                      >
                        {row.urgency}
                      </div>
                      {row.score > 0 && (
                        <div className="text-[11px] text-slate-500">Pts {row.score}</div>
                      )}
                    </td>

                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1">
                        {onDeleteSkuOrder && row.demand > 0 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openConfirmDelete(row);
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50 rounded transition-colors"
                            title={`Eliminar pedido de ${row.id}`}
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Eliminar</span>
                          </button>
                        )}
                        {row.inCatalog ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectSku(row.id);
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-sky-800 hover:bg-sky-100 rounded transition-colors"
                            title={`Inspeccionar ${row.id}`}
                          >
                            <span>Ver</span>
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        ) : (
                          !onDeleteSkuOrder && <span className="text-[11px] text-slate-400">—</span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-500">
          <span>
            Hacé clic en cualquier SKU del listado para abrir su ficha completa de inspección y reposición.
          </span>
          <span className="font-mono tabular-nums">
            Mostrando {filteredRows.length} de {resolvedRows.length} SKUs
          </span>
        </div>
      </div>
    </div>
  );
};
