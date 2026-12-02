import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Download,
  ExternalLink,
  Layers,
  Package,
  Play,
  Search,
  Upload,
} from 'lucide-react';
import {
  AbcClass,
  PrioritizedTask,
  ReplenishmentStatus,
  UrgencyLevel,
} from '../types/logistics';
import {
  ReaproItem,
  ReponerItem,
  buildReaproReponerPlan,
  exportReaproReponerCsv,
} from '../engine/reaproReponer';
import { SkuDrilldownPayload } from './SkuDrilldownModal';

interface ReaproReponerViewProps {
  tasks: PrioritizedTask[];
  onUpdateSkuStatus: (skuId: string, status: ReplenishmentStatus) => void;
  onSelectSku: (skuId: string) => void;
  onOpenLogisticsImport: () => void;
  onOpenStockImport: () => void;
  onOpenOrdersImport: () => void;
  onOpenSkuList: (payload: SkuDrilldownPayload) => void;
}

type SplitViewMode = 'split' | 'reapro' | 'reponer';
type SortMode = 'priority' | 'layout';

export const ReaproReponerView: React.FC<ReaproReponerViewProps> = ({
  tasks,
  onUpdateSkuStatus,
  onSelectSku,
  onOpenLogisticsImport,
  onOpenStockImport,
  onOpenOrdersImport,
  onOpenSkuList,
}) => {
  const [viewMode, setViewMode] = useState<SplitViewMode>('split');
  const [sortBy, setSortBy] = useState<SortMode>('priority');
  const [includeCompleted, setIncludeCompleted] = useState(false);
  const [urgencyFilter, setUrgencyFilter] = useState<'ALL' | UrgencyLevel>('ALL');
  const [abcFilter, setAbcFilter] = useState<'ALL' | AbcClass>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const plan = useMemo(
    () => buildReaproReponerPlan(tasks, includeCompleted),
    [tasks, includeCompleted]
  );

  const matchesFilters = (task: PrioritizedTask, pickingSlot: string, reserveSlot: string) => {
    if (urgencyFilter !== 'ALL' && task.urgency !== urgencyFilter) return false;
    if (abcFilter !== 'ALL' && task.sku.abc !== abcFilter) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      task.sku.id.toLowerCase().includes(q) ||
      task.sku.name.toLowerCase().includes(q) ||
      pickingSlot.toLowerCase().includes(q) ||
      reserveSlot.toLowerCase().includes(q) ||
      task.sku.category.toLowerCase().includes(q)
    );
  };

  const filteredReapros = useMemo(() => {
    const list = plan.reapros.filter((r) =>
      matchesFilters(r.task, r.pickingSlot, r.reserveSlot)
    );
    if (sortBy === 'layout') {
      return [...list].sort((a, b) => {
        if (a.layoutSortKey !== b.layoutSortKey) {
          return a.layoutSortKey - b.layoutSortKey;
        }
        return b.task.score - a.task.score;
      });
    }
    return list;
  }, [plan.reapros, urgencyFilter, abcFilter, searchQuery, sortBy]);

  const filteredReponers = useMemo(() => {
    const list = plan.reponers.filter((r) =>
      matchesFilters(r.task, r.pickingSlot, r.reserveSlot)
    );
    if (sortBy === 'layout') {
      return [...list].sort((a, b) => {
        if (a.layoutSortKey !== b.layoutSortKey) {
          return a.layoutSortKey - b.layoutSortKey;
        }
        return b.task.score - a.task.score;
      });
    }
    return list;
  }, [plan.reponers, urgencyFilter, abcFilter, searchQuery, sortBy]);

  const filteredReaproPallets = useMemo(
    () => filteredReapros.reduce((sum, r) => sum + r.palletsCount, 0),
    [filteredReapros]
  );
  const filteredReaproBoxes = useMemo(
    () => filteredReapros.reduce((sum, r) => sum + r.boxesQty, 0),
    [filteredReapros]
  );
  const filteredReponerBoxes = useMemo(
    () => filteredReponers.reduce((sum, r) => sum + r.partialBoxes, 0),
    [filteredReponers]
  );
  const filteredReponerLayers = useMemo(
    () => filteredReponers.reduce((sum, r) => sum + r.estimatedLayers, 0),
    [filteredReponers]
  );

  const hasActiveFilters =
    urgencyFilter !== 'ALL' || abcFilter !== 'ALL' || searchQuery.trim() !== '';

  const resetFilters = () => {
    setUrgencyFilter('ALL');
    setAbcFilter('ALL');
    setSearchQuery('');
  };

  const urgencyTextClass = (urgency: UrgencyLevel) => {
    if (urgency === 'Crítico') return 'text-red-700 font-semibold';
    if (urgency === 'Alto') return 'text-amber-800 font-semibold';
    if (urgency === 'Medio') return 'text-sky-800 font-medium';
    return 'text-emerald-700 font-medium';
  };

  const renderStatusAction = (task: PrioritizedTask) => {
    if (task.sku.status === 'Completado') {
      return (
        <button
          type="button"
          onClick={() => onUpdateSkuStatus(task.sku.id, 'Pendiente')}
          className="text-[11px] font-medium text-emerald-700 hover:underline whitespace-nowrap"
          title="Marcar nuevamente como pendiente"
        >
          Completado
        </button>
      );
    }
    if (task.sku.status === 'En Proceso') {
      return (
        <button
          type="button"
          onClick={() => onUpdateSkuStatus(task.sku.id, 'Completado')}
          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded whitespace-nowrap"
          title="Confirmar bajada finalizada"
        >
          <Check className="w-3 h-3" />
          <span>Listo</span>
        </button>
      );
    }
    return (
      <div className="inline-flex items-center gap-1">
        <button
          type="button"
          onClick={() => onUpdateSkuStatus(task.sku.id, 'En Proceso')}
          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-sky-900 bg-sky-50 border border-sky-200 hover:bg-sky-100 rounded whitespace-nowrap"
          title="Tomar tarea en curso"
        >
          <Play className="w-3 h-3" />
          <span>Iniciar</span>
        </button>
        <button
          type="button"
          onClick={() => onUpdateSkuStatus(task.sku.id, 'Completado')}
          className="p-1 text-slate-400 hover:text-emerald-700 rounded"
          title="Marcar directamente como completado"
          aria-label={`Completar ${task.sku.id}`}
        >
          <Check className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  };

  const renderReaproTable = (items: ReaproItem[]) => (
    <section className="bg-white border border-slate-200 rounded-md overflow-hidden flex flex-col">
      <div className="px-4 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-indigo-50/40">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <Package className="w-4 h-4 text-indigo-700 shrink-0" />
            <span>Lista de REAPROS — Pallet Completo a Picking</span>
          </h3>
          <div className="mt-0.5 text-xs text-slate-600 font-mono tabular-nums">
            {items.length} SKUs ·{' '}
            <strong className="text-indigo-900">{filteredReaproPallets} pallets completos</strong> ·{' '}
            {filteredReaproBoxes.toLocaleString('es-AR')} bultos
          </div>
        </div>
        <button
          type="button"
          onClick={() => exportReaproReponerCsv('reapro', items, [])}
          disabled={items.length === 0}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-indigo-900 bg-white border border-indigo-200 hover:bg-indigo-50 disabled:opacity-50 rounded whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Exportar REAPROS</span>
        </button>
      </div>

      {items.length === 0 ? (
        <div className="p-8 text-center text-xs text-slate-500">
          No hay REAPROS (pallets completos) pendientes con los filtros actuales.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                <th className="py-2 pl-4 pr-2 whitespace-nowrap">Prior.</th>
                <th className="py-2 px-2.5 whitespace-nowrap">Pulmón → Picking</th>
                <th className="py-2 px-2.5 min-w-[180px]">Artículo</th>
                <th className="py-2 px-2.5 text-right whitespace-nowrap">REAPRO</th>
                <th className="py-2 px-2.5 text-right whitespace-nowrap">Pick / Ped.</th>
                <th className="py-2 pl-2 pr-4 text-right whitespace-nowrap">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {items.map((item) => {
                const { task } = item;
                return (
                  <tr
                    key={`reapro-${task.sku.id}`}
                    className={`transition-colors hover:bg-slate-50 ${
                      task.sku.status === 'Completado' ? 'opacity-60' : ''
                    }`}
                  >
                    <td className="py-2.5 pl-4 pr-2 align-top font-mono tabular-nums whitespace-nowrap">
                      <div className={urgencyTextClass(task.urgency)}>{task.urgency}</div>
                      <div className="text-[11px] text-slate-500">Pts {task.score}</div>
                    </td>

                    <td className="py-2.5 px-2.5 align-top font-mono tabular-nums whitespace-nowrap">
                      <div className="flex items-center gap-1 text-slate-900 font-semibold">
                        <span className="text-slate-600 font-normal">{item.reserveSlot}</span>
                        <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
                        <span>{item.pickingSlot}</span>
                      </div>
                      <div className="text-[11px] font-sans text-slate-500">
                        {item.aisleLabel}
                      </div>
                    </td>

                    <td className="py-2.5 px-2.5 align-top">
                      <div className="flex items-start justify-between gap-1.5">
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => onSelectSku(task.sku.id)}
                            className="font-medium text-slate-900 hover:text-sky-800 hover:underline text-left leading-snug"
                          >
                            <span className="font-mono font-semibold text-sky-900 mr-1.5">
                              {task.sku.id}
                            </span>
                            <span>{task.sku.name}</span>
                          </button>
                          <div className="mt-0.5 text-[11px] text-slate-500 flex flex-wrap items-center gap-x-1.5">
                            <span className="font-mono">ABC {task.sku.abc}</span>
                            {item.hasPartialComplement && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-amber-800 font-medium">
                                  + {item.complementBoxes} b. en REPONER
                                </span>
                              </>
                            )}
                            {task.orderExpirationAlert && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-red-700 font-medium">
                                  Ped. {task.sku.oldestOrderAgeDays}d
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onSelectSku(task.sku.id)}
                          className="p-0.5 text-slate-400 hover:text-sky-800 shrink-0"
                          title="Abrir detalle del SKU"
                          aria-label={`Detalle de ${task.sku.id}`}
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>

                    <td className="py-2.5 px-2.5 align-top text-right font-mono tabular-nums whitespace-nowrap">
                      <div className="font-semibold text-indigo-900">
                        {item.palletsCount}{' '}
                        {item.palletsCount === 1 ? 'pallet' : 'pallets'}
                      </div>
                      <div className="text-[11px] text-slate-600">
                        {item.boxesQty.toLocaleString('es-AR')} b. ({item.palletBoxes}/plt)
                      </div>
                    </td>

                    <td className="py-2.5 px-2.5 align-top text-right font-mono tabular-nums whitespace-nowrap">
                      <div
                        className={
                          task.sku.stockPicking === 0
                            ? 'font-semibold text-red-700'
                            : 'text-slate-900'
                        }
                      >
                        {task.sku.stockPicking.toLocaleString('es-AR')} b.
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Ped. {task.totalAdjustedDemand.toLocaleString('es-AR')}
                      </div>
                    </td>

                    <td className="py-2.5 pl-2 pr-4 align-top text-right">
                      {renderStatusAction(task)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );

  const renderReponerTable = (items: ReponerItem[]) => (
    <section className="bg-white border border-slate-200 rounded-md overflow-hidden flex flex-col">
      <div className="px-4 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-amber-50/45">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <Layers className="w-4 h-4 text-amber-700 shrink-0" />
            <span>Lista de REPONER — Parcial de un Pallet de Posición</span>
          </h3>
          <div className="mt-0.5 text-xs text-slate-600 font-mono tabular-nums">
            {items.length} SKUs ·{' '}
            <strong className="text-amber-900">
              {filteredReponerBoxes.toLocaleString('es-AR')} bultos parciales
            </strong>{' '}
            · {filteredReponerLayers} camadas est.
          </div>
        </div>
        <button
          type="button"
          onClick={() => exportReaproReponerCsv('reponer', [], items)}
          disabled={items.length === 0}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-amber-900 bg-white border border-amber-300 hover:bg-amber-50 disabled:opacity-50 rounded whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Exportar REPONER</span>
        </button>
      </div>

      {items.length === 0 ? (
        <div className="p-8 text-center text-xs text-slate-500">
          No hay tareas de REPONER (bajada parcial) pendientes con los filtros actuales.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                <th className="py-2 pl-4 pr-2 whitespace-nowrap">Prior.</th>
                <th className="py-2 px-2.5 whitespace-nowrap">Pulmón → Picking</th>
                <th className="py-2 px-2.5 min-w-[180px]">Artículo</th>
                <th className="py-2 px-2.5 text-right whitespace-nowrap">REPONER</th>
                <th className="py-2 px-2.5 text-right whitespace-nowrap">Pick / Ped.</th>
                <th className="py-2 pl-2 pr-4 text-right whitespace-nowrap">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {items.map((item) => {
                const { task } = item;
                return (
                  <tr
                    key={`reponer-${task.sku.id}`}
                    className={`transition-colors hover:bg-slate-50 ${
                      task.sku.status === 'Completado' ? 'opacity-60' : ''
                    }`}
                  >
                    <td className="py-2.5 pl-4 pr-2 align-top font-mono tabular-nums whitespace-nowrap">
                      <div className={urgencyTextClass(task.urgency)}>{task.urgency}</div>
                      <div className="text-[11px] text-slate-500">Pts {task.score}</div>
                    </td>

                    <td className="py-2.5 px-2.5 align-top font-mono tabular-nums whitespace-nowrap">
                      <div className="flex items-center gap-1 text-slate-900 font-semibold">
                        <span className="text-slate-600 font-normal">{item.reserveSlot}</span>
                        <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
                        <span>{item.pickingSlot}</span>
                      </div>
                      <div className="text-[11px] font-sans text-slate-500">
                        {item.aisleLabel}
                      </div>
                    </td>

                    <td className="py-2.5 px-2.5 align-top">
                      <div className="flex items-start justify-between gap-1.5">
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => onSelectSku(task.sku.id)}
                            className="font-medium text-slate-900 hover:text-sky-800 hover:underline text-left leading-snug"
                          >
                            <span className="font-mono font-semibold text-sky-900 mr-1.5">
                              {task.sku.id}
                            </span>
                            <span>{task.sku.name}</span>
                          </button>
                          <div className="mt-0.5 text-[11px] text-slate-500 flex flex-wrap items-center gap-x-1.5">
                            <span className="font-mono">ABC {task.sku.abc}</span>
                            {item.isComplementOfReapro && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-indigo-800 font-medium">
                                  Complemento de {item.reaproPalletsCount} REAPRO
                                </span>
                              </>
                            )}
                            {task.orderExpirationAlert && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-red-700 font-medium">
                                  Ped. {task.sku.oldestOrderAgeDays}d
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onSelectSku(task.sku.id)}
                          className="p-0.5 text-slate-400 hover:text-sky-800 shrink-0"
                          title="Abrir detalle del SKU"
                          aria-label={`Detalle de ${task.sku.id}`}
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>

                    <td className="py-2.5 px-2.5 align-top text-right font-mono tabular-nums whitespace-nowrap">
                      <div className="font-semibold text-amber-900">
                        {item.partialBoxes.toLocaleString('es-AR')} bultos
                      </div>
                      <div className="text-[11px] text-slate-600">
                        {item.palletPct}% plt · {item.estimatedLayers} cam.
                      </div>
                    </td>

                    <td className="py-2.5 px-2.5 align-top text-right font-mono tabular-nums whitespace-nowrap">
                      <div
                        className={
                          task.sku.stockPicking === 0
                            ? 'font-semibold text-red-700'
                            : 'text-slate-900'
                        }
                      >
                        {task.sku.stockPicking.toLocaleString('es-AR')} b.
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Ped. {task.totalAdjustedDemand.toLocaleString('es-AR')}
                      </div>
                    </td>

                    <td className="py-2.5 pl-2 pr-4 align-top text-right">
                      {renderStatusAction(task)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );

  const hasAnyNeeds =
    plan.reapros.length > 0 ||
    plan.reponers.length > 0 ||
    plan.withoutReserve.length > 0;

  return (
    <div className="space-y-5">
      {/* Header & Summary Strip */}
      <section className="bg-white border border-slate-200 rounded-md overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900">
              Plan Diario de REAPROS y REPONER
            </h2>
            <p className="text-xs text-slate-600">
              <strong className="text-indigo-900">REAPRO:</strong> pallet bajado completo a picking ·{' '}
              <strong className="text-amber-900">REPONER:</strong> bajar parte de un pallet desde una posición de pulmón, calculado según necesidad del día y Coef. de Pal.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenLogisticsImport}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5 text-slate-500" />
              <span>Datos Logísticos</span>
            </button>
            <button
              type="button"
              onClick={() =>
                exportReaproReponerCsv('both', filteredReapros, filteredReponers)
              }
              disabled={filteredReapros.length === 0 && filteredReponers.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-sky-800 rounded-md hover:bg-sky-900 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exportar Plan Completo (.csv)</span>
            </button>
          </div>
        </div>

        {/* 4-column flat KPI strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
          <button
            type="button"
            onClick={() => setViewMode((m) => (m === 'reapro' ? 'split' : 'reapro'))}
            className={`px-5 py-3.5 text-left transition-colors ${
              viewMode === 'reapro' ? 'bg-indigo-50/70' : 'hover:bg-slate-50'
            }`}
          >
            <div className="text-xs text-slate-500">REAPROS (Pallets Completos)</div>
            <div className="mt-1 flex items-baseline gap-2 font-mono tabular-nums">
              <span className="text-2xl font-semibold text-indigo-900">
                {plan.totalReaproPallets.toLocaleString('es-AR')}
              </span>
              <span className="text-xs text-slate-500">
                pallets · {plan.reapros.length} SKUs
              </span>
            </div>
            <div className="mt-1 text-[11px] text-slate-500 font-mono tabular-nums">
              {plan.totalReaproBoxes.toLocaleString('es-AR')} bultos totales
              {plan.completedReaproCount > 0
                ? ` · ${plan.completedReaproCount} complet.`
                : ''}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setViewMode((m) => (m === 'reponer' ? 'split' : 'reponer'))}
            className={`px-5 py-3.5 text-left transition-colors ${
              viewMode === 'reponer' ? 'bg-amber-50/70' : 'hover:bg-slate-50'
            }`}
          >
            <div className="text-xs text-slate-500">REPONER (Parciales de Posición)</div>
            <div className="mt-1 flex items-baseline gap-2 font-mono tabular-nums">
              <span className="text-2xl font-semibold text-amber-900">
                {plan.reponers.length.toLocaleString('es-AR')}
              </span>
              <span className="text-xs text-slate-500">
                SKUs · {plan.totalReponerBoxes.toLocaleString('es-AR')} bultos
              </span>
            </div>
            <div className="mt-1 text-[11px] text-slate-500 font-mono tabular-nums">
              ~{plan.totalReponerLayers.toLocaleString('es-AR')} camadas parciales
              {plan.completedReponerCount > 0
                ? ` · ${plan.completedReponerCount} complet.`
                : ''}
            </div>
          </button>

          <div className="px-5 py-3.5">
            <div className="text-xs text-slate-500">SKUs Mixtos (REAPRO + REPONER)</div>
            <div className="mt-1 flex items-baseline gap-2 font-mono tabular-nums">
              <span className="text-2xl font-semibold text-slate-900">
                {plan.mixedSkuCount}
              </span>
              <span className="text-xs text-slate-500">artículos</span>
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Bajan pallet(s) entero(s) más remanente parcial
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              if (plan.withoutReserve.length === 0) return;
              onOpenSkuList({
                title: 'SKUs con Déficit del Día sin Stock en Pulmón',
                subtitle:
                  'Necesitan mercadería para los pedidos de hoy pero no tienen stock disponible en pulmón para bajar.',
                skuIds: plan.withoutReserve.map((t) => t.sku.id),
                highlightMetric: 'stockout',
              });
            }}
            disabled={plan.withoutReserve.length === 0}
            className="px-5 py-3.5 text-left hover:bg-slate-50 disabled:hover:bg-white transition-colors"
          >
            <div className="text-xs text-slate-500">Déficit sin Stock en Pulmón</div>
            <div className="mt-1 flex items-baseline gap-2 font-mono tabular-nums">
              <span
                className={`text-2xl font-semibold ${
                  plan.withoutReserve.length > 0 ? 'text-red-700' : 'text-emerald-700'
                }`}
              >
                {plan.withoutReserve.length}
              </span>
              <span className="text-xs text-slate-500">SKUs</span>
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              {plan.withoutReserve.length > 0
                ? 'Clic para ver faltantes a escalar'
                : 'Todo déficit tiene respaldo en pulmón'}
            </div>
          </button>
        </div>
      </section>

      {/* Filter & View Controls */}
      <div className="bg-white border border-slate-200 rounded-md p-4 space-y-3">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          {/* Segmented View Switch */}
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md self-start">
            {(
              [
                {
                  id: 'split',
                  label: `Vista Dividida (${filteredReapros.length} | ${filteredReponers.length})`,
                },
                { id: 'reapro', label: `Solo REAPROS (${filteredReapros.length})` },
                { id: 'reponer', label: `Solo REPONER (${filteredReponers.length})` },
              ] as Array<{ id: SplitViewMode; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setViewMode(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  viewMode === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Search */}
          <div className="relative w-full xl:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar SKU, producto, posición..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-700"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 text-xs">
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortMode)}
              aria-label="Ordenar listas"
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-800"
            >
              <option value="priority">Orden: Prioridad operativa</option>
              <option value="layout">Orden: Recorrido de picking (C3 → PAN)</option>
            </select>

            <select
              value={urgencyFilter}
              onChange={(e) => setUrgencyFilter(e.target.value as 'ALL' | UrgencyLevel)}
              aria-label="Filtrar urgencia"
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-800"
            >
              <option value="ALL">Urgencia: Todas</option>
              <option value="Crítico">Crítico</option>
              <option value="Alto">Alto</option>
              <option value="Medio">Medio</option>
            </select>

            <select
              value={abcFilter}
              onChange={(e) => setAbcFilter(e.target.value as 'ALL' | AbcClass)}
              aria-label="Filtrar clase ABC"
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-800"
            >
              <option value="ALL">ABC: Todos</option>
              <option value="A">Clase A</option>
              <option value="B">Clase B</option>
              <option value="C">Clase C</option>
            </select>

            <label className="inline-flex items-center gap-1.5 text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeCompleted}
                onChange={(e) => setIncludeCompleted(e.target.checked)}
                className="rounded border-slate-300 text-sky-800 focus:ring-sky-700"
              />
              <span>Incluir completadas</span>
            </label>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="text-sky-800 hover:underline font-medium whitespace-nowrap"
            >
              Limpiar filtros
            </button>
          )}
        </div>
      </div>

      {/* Empty State when no daily deficit exists */}
      {!hasAnyNeeds ? (
        <div className="bg-white border border-slate-200 rounded-md p-10 text-center space-y-3">
          <Package className="w-8 h-8 text-slate-400 mx-auto" />
          <div className="text-sm font-semibold text-slate-900">
            No hay necesidades de REAPRO ni REPONER pendientes para hoy
          </div>
          <p className="text-xs text-slate-600 max-w-md mx-auto">
            El stock actual en picking cubre la demanda cargada. Podés actualizar la foto de stock o importar los pedidos del día para recalcular el plan.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={onOpenStockImport}
              className="px-3.5 py-2 text-xs font-medium text-sky-900 bg-sky-50 border border-sky-200 rounded-md hover:bg-sky-100"
            >
              Cargar Stock
            </button>
            <button
              type="button"
              onClick={onOpenOrdersImport}
              className="px-3.5 py-2 text-xs font-medium text-white bg-sky-800 rounded-md hover:bg-sky-900"
            >
              Cargar Pedidos
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Split or Focused REAPRO / REPONER Lists */}
          {viewMode === 'split' && (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
              {renderReaproTable(filteredReapros)}
              {renderReponerTable(filteredReponers)}
            </div>
          )}
          {viewMode === 'reapro' && renderReaproTable(filteredReapros)}
          {viewMode === 'reponer' && renderReponerTable(filteredReponers)}

          {/* Missing reserve advisory bar */}
          {plan.withoutReserve.length > 0 && (
            <div className="bg-white border border-red-200 rounded-md px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="flex items-start gap-2 text-red-900">
                <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                <span>
                  <strong>{plan.withoutReserve.length} SKUs</strong> tienen necesidad para los pedidos del día pero no cuentan con stock en pulmón para generar REAPRO ni REPONER.
                </span>
              </div>
              <button
                type="button"
                onClick={() =>
                  onOpenSkuList({
                    title: 'SKUs con Necesidad del Día sin Stock en Pulmón',
                    subtitle: 'Requieren reposición externa / recepción o revisión de inventario.',
                    skuIds: plan.withoutReserve.map((t) => t.sku.id),
                    highlightMetric: 'stockout',
                  })
                }
                className="text-red-800 font-semibold hover:underline whitespace-nowrap shrink-0"
              >
                Ver listado ({plan.withoutReserve.length})
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
};
