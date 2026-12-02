import React, { useMemo, useState } from 'react';
import {
  Search,
  Clock,
  Play,
  Check,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  Sliders,
  Layers,
  Package,
  Upload,
} from 'lucide-react';
import {
  AbcClass,
  BranchGroup,
  PrioritizedTask,
  ReplenishmentStatus,
  UrgencyLevel,
} from '../types/logistics';
import { SkuDrilldownPayload } from './SkuDrilldownModal';
import {
  formatDurationMinutes,
  formatMinutesToTime,
} from '../engine/prioritizationEngine';
import {
  PICKING_ROUTE_INDEX_MAP,
  getPickingLayoutSortKey,
  parseWarehousePosition,
} from '../engine/warehouseLayout';

interface ReplenishmentQueueProps {
  tasks: PrioritizedTask[];
  branchGroups: BranchGroup[];
  currentTimeMinutes: number;
  onChangeTimeMinutes: (mins: number) => void;
  onUpdateSkuStatus: (skuId: string, status: ReplenishmentStatus) => void;
  onSelectTask: (skuId: string) => void;
  selectedSkuId: string | null;
  onOpenSkuList?: (req: SkuDrilldownPayload) => void;
  onOpenLogisticsImport?: () => void;
  onOpenReaproReponer?: () => void;
}

type QueueViewFilter = 'actionable' | 'in_progress' | 'completed' | 'all';
type DropModeFilter =
  | 'ALL'
  | 'full_pallet'
  | 'full_plus_partial'
  | 'partial'
  | 'full_any';

const TIME_PRESETS = [
  { label: '03:45 · Pre-Ola 1', minutes: 3 * 60 + 45 },
  { label: '05:00 · Cierre Ola 1', minutes: 5 * 60 },
  { label: '07:15 · Pre-Ola 2', minutes: 7 * 60 + 15 },
  { label: '09:45 · Pico Ola 3', minutes: 9 * 60 + 45 },
  { label: '12:30 · Pre-Ola 4', minutes: 12 * 60 + 30 },
];

export const ReplenishmentQueue: React.FC<ReplenishmentQueueProps> = ({
  tasks,
  branchGroups,
  currentTimeMinutes,
  onChangeTimeMinutes,
  onUpdateSkuStatus,
  onSelectTask,
  selectedSkuId,
  onOpenSkuList,
  onOpenLogisticsImport,
  onOpenReaproReponer,
}) => {
  const [viewFilter, setViewFilter] = useState<QueueViewFilter>('actionable');
  const [urgencyFilter, setUrgencyFilter] = useState<'ALL' | UrgencyLevel>('ALL');
  const [groupFilter, setGroupFilter] = useState<string>('ALL');
  const [abcFilter, setAbcFilter] = useState<'ALL' | AbcClass>('ALL');
  const [dropModeFilter, setDropModeFilter] = useState<DropModeFilter>('ALL');
  const [onlyPromos, setOnlyPromos] = useState(false);
  const [onlyNearOrderExp, setOnlyNearOrderExp] = useState(false);
  const [sortBy, setSortBy] = useState<'priority' | 'layout'>('priority');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 40;

  // Base tasks matching the active tab (A Reponer / En Curso / Completadas / Todos)
  const tabScopedTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (viewFilter === 'actionable') {
        return t.netDeficit > 0 && t.sku.status !== 'Completado';
      }
      if (viewFilter === 'in_progress') {
        return t.sku.status === 'En Proceso';
      }
      if (viewFilter === 'completed') {
        return t.sku.status === 'Completado';
      }
      return true;
    });
  }, [tasks, viewFilter]);

  const dropBreakdown = useMemo(() => {
    const fullPalletTasks = tabScopedTasks.filter((t) => t.dropMode === 'full_pallet');
    const fullPlusPartialTasks = tabScopedTasks.filter(
      (t) => t.dropMode === 'full_plus_partial'
    );
    const partialTasks = tabScopedTasks.filter((t) => t.dropMode === 'partial');
    const actionableWithDrop = tabScopedTasks.filter((t) => t.recommendedQty > 0);
    const withLogisticsData = actionableWithDrop.filter((t) => t.sku.hasLogisticsData);
    const missingLogisticsData = actionableWithDrop.filter((t) => !t.sku.hasLogisticsData);

    return {
      fullPalletTasks,
      fullPalletCount: fullPalletTasks.reduce((acc, t) => acc + t.fullPalletsCount, 0),
      fullPalletBoxes: fullPalletTasks.reduce((acc, t) => acc + t.recommendedQty, 0),
      fullPlusPartialTasks,
      fullPlusPartialPallets: fullPlusPartialTasks.reduce(
        (acc, t) => acc + t.fullPalletsCount,
        0
      ),
      fullPlusPartialRemainderBoxes: fullPlusPartialTasks.reduce(
        (acc, t) => acc + t.remainderBoxes,
        0
      ),
      partialTasks,
      partialBoxes: partialTasks.reduce((acc, t) => acc + t.recommendedQty, 0),
      partialLayers: partialTasks.reduce((acc, t) => acc + t.recommendedLayers, 0),
      totalWithDrop: actionableWithDrop.length,
      withLogisticsData,
      missingLogisticsData,
    };
  }, [tabScopedTasks]);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = tabScopedTasks.filter((t) => {
      if (urgencyFilter !== 'ALL' && t.urgency !== urgencyFilter) return false;
      if (abcFilter !== 'ALL' && t.sku.abc !== abcFilter) return false;

      if (dropModeFilter === 'full_pallet' && t.dropMode !== 'full_pallet') return false;
      if (dropModeFilter === 'full_plus_partial' && t.dropMode !== 'full_plus_partial') {
        return false;
      }
      if (dropModeFilter === 'partial' && t.dropMode !== 'partial') return false;
      if (
        dropModeFilter === 'full_any' &&
        t.dropMode !== 'full_pallet' &&
        t.dropMode !== 'full_plus_partial'
      ) {
        return false;
      }

      if (onlyPromos && t.sku.promo === 'Ninguna') return false;
      if (onlyNearOrderExp && (t.sku.oldestOrderAgeDays ?? 0) < 7) return false;

      if (groupFilter !== 'ALL') {
        const hasGroupDemand = (t.sku.demandByGroup[groupFilter] || 0) > 0;
        const isCriticalForGroup = t.criticalGroup?.id === groupFilter;
        if (!hasGroupDemand && !isCriticalForGroup) return false;
      }

      if (q) {
        const haystack = `${t.sku.id} ${t.sku.name} ${t.sku.pickingSlot} ${t.sku.reserveSlot} ${t.sku.category}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });

    if (sortBy === 'layout') {
      return [...list].sort((a, b) => {
        const kDiff =
          getPickingLayoutSortKey(a.sku.pickingSlot) -
          getPickingLayoutSortKey(b.sku.pickingSlot);
        if (kDiff !== 0) return kDiff;
        return b.score - a.score;
      });
    }

    return list;
  }, [
    tabScopedTasks,
    urgencyFilter,
    groupFilter,
    abcFilter,
    dropModeFilter,
    onlyPromos,
    onlyNearOrderExp,
    sortBy,
    searchQuery,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredTasks.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageItems = filteredTasks.slice((safePage - 1) * pageSize, safePage * pageSize);

  const counts = useMemo(() => {
    return {
      actionable: tasks.filter((t) => t.netDeficit > 0 && t.sku.status !== 'Completado').length,
      inProgress: tasks.filter((t) => t.sku.status === 'En Proceso').length,
      completed: tasks.filter((t) => t.sku.status === 'Completado').length,
      all: tasks.length,
    };
  }, [tasks]);

  const resetFilters = () => {
    setViewFilter('actionable');
    setUrgencyFilter('ALL');
    setGroupFilter('ALL');
    setAbcFilter('ALL');
    setDropModeFilter('ALL');
    setOnlyPromos(false);
    setOnlyNearOrderExp(false);
    setSearchQuery('');
    setPage(1);
  };

  const openTaskDrilldown = (
    title: string,
    subtitle: string,
    subset: PrioritizedTask[]
  ) => {
    if (!onOpenSkuList) return;
    onOpenSkuList({
      title,
      subtitle,
      skuIds: subset.map((t) => t.sku.id),
    });
  };

  const urgencyTextClass = (urgency: UrgencyLevel) => {
    switch (urgency) {
      case 'Crítico':
        return 'text-red-700 font-semibold';
      case 'Alto':
        return 'text-amber-700 font-semibold';
      case 'Medio':
        return 'text-sky-800 font-medium';
      default:
        return 'text-emerald-700 font-medium';
    }
  };

  return (
    <div className="space-y-4">
      {/* Operational Clock & Wave Timeline Strip */}
      <div className="bg-white border border-slate-200 rounded-md p-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Clock className="w-4 h-4 text-sky-800 shrink-0" />
            <div>
              <div className="text-xs font-medium text-slate-500">
                Reloj Operativo de Cámara (Simulación de Prioridad Dinámica)
              </div>
              <div className="flex items-baseline gap-2.5 mt-0.5">
                <span className="text-lg font-semibold font-mono tabular-nums text-slate-900">
                  {formatMinutesToTime(currentTimeMinutes)} hs
                </span>
                <span className="text-xs text-slate-500">
                  Deslizá la hora para ver cómo rotan las prioridades según cada ventana de despacho
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {TIME_PRESETS.map((preset) => {
              const active = currentTimeMinutes === preset.minutes;
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => onChangeTimeMinutes(preset.minutes)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded border transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-sky-800 text-white border-sky-800'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-3 flex items-center gap-4">
          <span className="text-xs font-mono tabular-nums text-slate-500 shrink-0">02:30</span>
          <input
            type="range"
            min={2 * 60 + 30}
            max={15 * 60}
            step={15}
            value={currentTimeMinutes}
            onChange={(e) => onChangeTimeMinutes(Number(e.target.value))}
            aria-label="Hora operativa actual"
            className="w-full accent-sky-800 cursor-pointer"
          />
          <span className="text-xs font-mono tabular-nums text-slate-500 shrink-0">15:00</span>
        </div>
      </div>

      {/* Drop Mode Summary Strip (Pallet Completo vs Parcial según Datos Logísticos) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {/* Full Pallet */}
        <div
          className={`bg-white border rounded-md p-3.5 flex flex-col justify-between gap-2 transition-colors ${
            dropModeFilter === 'full_pallet'
              ? 'border-indigo-700 bg-indigo-50/40'
              : 'border-slate-200'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="text-xs font-medium text-slate-600 flex items-center gap-1.5">
              <Package className="w-3.5 h-3.5 text-indigo-700 shrink-0" />
              <span>REAPRO (Pallet Completo)</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setDropModeFilter((cur) =>
                  cur === 'full_pallet' ? 'ALL' : 'full_pallet'
                );
                setPage(1);
              }}
              className={`text-[11px] font-medium whitespace-nowrap ${
                dropModeFilter === 'full_pallet'
                  ? 'text-indigo-800 underline'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              {dropModeFilter === 'full_pallet' ? 'Quitar filtro' : 'Filtrar cola'}
            </button>
          </div>
          <div className="flex items-baseline justify-between gap-2 font-mono tabular-nums">
            <button
              type="button"
              onClick={() =>
                openTaskDrilldown(
                  'SKUs a Bajar por Pallet Completo',
                  'Artículos cuya reposición corresponde a pallets enteros según el Coef. de Pal. en Datos Logísticos.',
                  dropBreakdown.fullPalletTasks
                )
              }
              disabled={!onOpenSkuList || dropBreakdown.fullPalletTasks.length === 0}
              className="text-xl font-semibold text-indigo-900 hover:underline underline-offset-2 disabled:no-underline disabled:opacity-60 text-left"
              title="Ver listado completo de SKUs a bajar por pallet completo"
            >
              {dropBreakdown.fullPalletTasks.length}{' '}
              <span className="text-xs font-sans font-normal text-slate-500">SKUs</span>
            </button>
            <div className="text-right text-[11px] text-slate-600">
              <strong className="text-slate-900">{dropBreakdown.fullPalletCount}</strong> plts ·{' '}
              {dropBreakdown.fullPalletBoxes.toLocaleString('es-AR')} b.
            </div>
          </div>
        </div>

        {/* Full Pallet + Partial */}
        <div
          className={`bg-white border rounded-md p-3.5 flex flex-col justify-between gap-2 transition-colors ${
            dropModeFilter === 'full_plus_partial'
              ? 'border-sky-700 bg-sky-50/40'
              : 'border-slate-200'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="text-xs font-medium text-slate-600 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-sky-800 shrink-0" />
              <span>REAPRO + REPONER</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setDropModeFilter((cur) =>
                  cur === 'full_plus_partial' ? 'ALL' : 'full_plus_partial'
                );
                setPage(1);
              }}
              className={`text-[11px] font-medium whitespace-nowrap ${
                dropModeFilter === 'full_plus_partial'
                  ? 'text-sky-900 underline'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              {dropModeFilter === 'full_plus_partial' ? 'Quitar filtro' : 'Filtrar cola'}
            </button>
          </div>
          <div className="flex items-baseline justify-between gap-2 font-mono tabular-nums">
            <button
              type="button"
              onClick={() =>
                openTaskDrilldown(
                  'SKUs con Bajada Pallet Completo + Parcial',
                  'Artículos que requieren bajar al menos 1 pallet entero más bultos parciales adicionales según Coef. de Pal.',
                  dropBreakdown.fullPlusPartialTasks
                )
              }
              disabled={!onOpenSkuList || dropBreakdown.fullPlusPartialTasks.length === 0}
              className="text-xl font-semibold text-sky-900 hover:underline underline-offset-2 disabled:no-underline disabled:opacity-60 text-left"
              title="Ver listado de SKUs con bajada de pallet completo más bultos parciales"
            >
              {dropBreakdown.fullPlusPartialTasks.length}{' '}
              <span className="text-xs font-sans font-normal text-slate-500">SKUs</span>
            </button>
            <div className="text-right text-[11px] text-slate-600">
              <strong className="text-slate-900">
                {dropBreakdown.fullPlusPartialPallets}
              </strong>{' '}
              plts +{' '}
              <strong className="text-slate-900">
                {dropBreakdown.fullPlusPartialRemainderBoxes.toLocaleString('es-AR')}
              </strong>{' '}
              b.
            </div>
          </div>
        </div>

        {/* Partial Only */}
        <div
          className={`bg-white border rounded-md p-3.5 flex flex-col justify-between gap-2 transition-colors ${
            dropModeFilter === 'partial'
              ? 'border-amber-700 bg-amber-50/40'
              : 'border-slate-200'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="text-xs font-medium text-slate-600 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-amber-700 shrink-0" />
              <span>REPONER (Parcial de Posición)</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setDropModeFilter((cur) => (cur === 'partial' ? 'ALL' : 'partial'));
                setPage(1);
              }}
              className={`text-[11px] font-medium whitespace-nowrap ${
                dropModeFilter === 'partial'
                  ? 'text-amber-800 underline'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              {dropModeFilter === 'partial' ? 'Quitar filtro' : 'Filtrar cola'}
            </button>
          </div>
          <div className="flex items-baseline justify-between gap-2 font-mono tabular-nums">
            <button
              type="button"
              onClick={() =>
                openTaskDrilldown(
                  'SKUs a Bajar Parcialmente',
                  'Artículos cuya cantidad a reponer es menor al Coef. de Pal. (bajada parcial por bultos/camadas desde pulmón).',
                  dropBreakdown.partialTasks
                )
              }
              disabled={!onOpenSkuList || dropBreakdown.partialTasks.length === 0}
              className="text-xl font-semibold text-amber-800 hover:underline underline-offset-2 disabled:no-underline disabled:opacity-60 text-left"
              title="Ver listado de SKUs con bajada parcial"
            >
              {dropBreakdown.partialTasks.length}{' '}
              <span className="text-xs font-sans font-normal text-slate-500">SKUs</span>
            </button>
            <div className="text-right text-[11px] text-slate-600">
              <strong className="text-slate-900">
                {dropBreakdown.partialBoxes.toLocaleString('es-AR')}
              </strong>{' '}
              b. · {dropBreakdown.partialLayers} cam.
            </div>
          </div>
        </div>

        {/* Logistics Data Coverage */}
        <div className="bg-white border border-slate-200 rounded-md p-3.5 flex flex-col justify-between gap-2">
          <div className="flex items-start justify-between gap-2">
            <div className="text-xs font-medium text-slate-600">
              Respaldo Datos Logísticos
            </div>
            {onOpenLogisticsImport && dropBreakdown.missingLogisticsData.length > 0 && (
              <button
                type="button"
                onClick={onOpenLogisticsImport}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-800 hover:underline whitespace-nowrap"
              >
                <Upload className="w-3 h-3" />
                <span>Cargar CSV</span>
              </button>
            )}
          </div>
          <div className="flex items-baseline justify-between gap-2 font-mono tabular-nums">
            <div className="flex items-baseline gap-1.5">
              <button
                type="button"
                onClick={() =>
                  openTaskDrilldown(
                    'SKUs en Cola con Datos Logísticos Cargados',
                    'Artículos en la cola que usan su Coef. de Pal. exacto desde Datos Logísticos.',
                    dropBreakdown.withLogisticsData
                  )
                }
                disabled={!onOpenSkuList || dropBreakdown.withLogisticsData.length === 0}
                className="text-xl font-semibold text-emerald-800 hover:underline underline-offset-2 disabled:no-underline disabled:opacity-60"
                title="Ver SKUs con datos logísticos cargados"
              >
                {dropBreakdown.withLogisticsData.length}
              </button>
              <span className="text-xs text-slate-400">
                / {dropBreakdown.totalWithDrop}
              </span>
            </div>
            {dropBreakdown.missingLogisticsData.length > 0 ? (
              <button
                type="button"
                onClick={() =>
                  openTaskDrilldown(
                    'SKUs en Cola sin Datos Logísticos (Coef. Estimado)',
                    'Artículos de la cola que todavía no figuran en la base de Datos Logísticos y usan coeficiente estimado.',
                    dropBreakdown.missingLogisticsData
                  )
                }
                className="text-[11px] text-amber-800 hover:underline underline-offset-2 text-right"
                title="Ver SKUs con coeficiente estimado"
              >
                {dropBreakdown.missingLogisticsData.length} coef. est.
              </button>
            ) : (
              <span className="text-[11px] font-sans text-emerald-700 font-medium">
                100% verificado
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Filters & Search Bar */}
      <div className="bg-white border border-slate-200 rounded-md p-4 space-y-3">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          {/* Segmented View Tabs */}
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md self-start">
            {(
              [
                { id: 'actionable', label: `A Reponer (${counts.actionable})` },
                { id: 'in_progress', label: `En Curso (${counts.inProgress})` },
                { id: 'completed', label: `Completadas (${counts.completed})` },
                { id: 'all', label: `Todos Activos (${counts.all})` },
              ] as Array<{ id: QueueViewFilter; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setViewFilter(tab.id);
                  setPage(1);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  viewFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full xl:w-auto justify-end">
            {onOpenReaproReponer && (
              <button
                type="button"
                onClick={onOpenReaproReponer}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-indigo-900 bg-indigo-50 border border-indigo-200 rounded-md hover:bg-indigo-100 transition-colors whitespace-nowrap shrink-0"
              >
                <Package className="w-3.5 h-3.5" />
                <span>Ver Listas REAPRO / REPONER</span>
              </button>
            )}
            {/* Search */}
            <div className="relative flex-1 xl:flex-none xl:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Buscar SKU, producto, posición..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-700 focus:border-sky-700"
            />
            </div>
          </div>
        </div>

        {/* Secondary Filter Controls */}
        <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-100">
          <select
            value={urgencyFilter}
            onChange={(e) => {
              setUrgencyFilter(e.target.value as 'ALL' | UrgencyLevel);
              setPage(1);
            }}
            aria-label="Filtrar por nivel de urgencia"
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-700 focus:outline-none focus:ring-2 focus:ring-sky-700"
          >
            <option value="ALL">Urgencia: Todas</option>
            <option value="Crítico">Crítico (Inmediato)</option>
            <option value="Alto">Alto (Pre-Ola)</option>
            <option value="Medio">Medio (Programado)</option>
            <option value="Cubierto">Cubierto</option>
          </select>

          <select
            value={groupFilter}
            onChange={(e) => {
              setGroupFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filtrar por grupo de sucursales"
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-700 focus:outline-none focus:ring-2 focus:ring-sky-700"
          >
            <option value="ALL">Grupo Sucursales: Todos</option>
            {branchGroups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.code} · {g.name} (Corte {g.cutoffTime})
              </option>
            ))}
          </select>

          <select
            value={abcFilter}
            onChange={(e) => {
              setAbcFilter(e.target.value as 'ALL' | AbcClass);
              setPage(1);
            }}
            aria-label="Filtrar por clasificación ABC"
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-700 focus:outline-none focus:ring-2 focus:ring-sky-700"
          >
            <option value="ALL">ABC: Todos</option>
            <option value="A">Clase A (Alta rotación)</option>
            <option value="B">Clase B (Media rotación)</option>
            <option value="C">Clase C (Baja rotación)</option>
          </select>

          <select
            value={dropModeFilter}
            onChange={(e) => {
              setDropModeFilter(e.target.value as DropModeFilter);
              setPage(1);
            }}
            aria-label="Filtrar por tipo de bajada (pallet completo o parcial)"
            className={`px-2.5 py-1.5 text-xs bg-white border rounded-md font-medium focus:outline-none focus:ring-2 focus:ring-sky-700 ${
              dropModeFilter !== 'ALL'
                ? 'border-indigo-700 text-indigo-900 bg-indigo-50/40'
                : 'border-slate-300 text-slate-700'
            }`}
          >
            <option value="ALL">Bajada: Todas</option>
            <option value="full_pallet">Solo Pallet Completo</option>
            <option value="full_plus_partial">Pallet Completo + Parcial</option>
            <option value="full_any">Con Pallet Completo (≥ 1 plt)</option>
            <option value="partial">Solo Parcial (&lt; 1 pallet)</option>
          </select>

          <button
            type="button"
            onClick={() => {
              setOnlyPromos((v) => !v);
              setPage(1);
            }}
            className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
              onlyPromos
                ? 'bg-sky-800 text-white border-sky-800'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            Solo Ofertas Activas
          </button>

          <select
            value={sortBy}
            onChange={(e) => {
              setSortBy(e.target.value as 'priority' | 'layout');
              setPage(1);
            }}
            aria-label="Ordenar cola de reposición"
            className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-sky-700"
          >
            <option value="priority">Orden: Prioridad (Score)</option>
            <option value="layout">Orden: Layout Picking (C3 47↓ → PAN 31)</option>
          </select>

          <button
            type="button"
            onClick={() => {
              setOnlyNearOrderExp((v) => !v);
              setPage(1);
            }}
            className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
              onlyNearOrderExp
                ? 'bg-rose-700 text-white border-rose-700'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            Pedidos ≥ 7d (Venc. 10d)
          </button>

          {(urgencyFilter !== 'ALL' ||
            groupFilter !== 'ALL' ||
            abcFilter !== 'ALL' ||
            dropModeFilter !== 'ALL' ||
            onlyPromos ||
            onlyNearOrderExp ||
            searchQuery) && (
            <button
              type="button"
              onClick={resetFilters}
              className="px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 underline-offset-2 hover:underline"
            >
              Limpiar filtros
            </button>
          )}

          <div className="ml-auto text-xs text-slate-500 font-mono tabular-nums">
            {filteredTasks.length} registros
          </div>
        </div>
      </div>

      {/* Main Prioritized Data Table */}
      <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
        {pageItems.length === 0 ? (
          <div className="p-12 text-center">
            <Sliders className="w-8 h-8 text-slate-300 mx-auto mb-3" />
            <div className="text-sm font-medium text-slate-900">
              No hay órdenes de reaprovisionamiento para los filtros seleccionados
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Probá cambiar el filtro de estado, ventana horaria o limpiar la búsqueda.
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="mt-4 px-4 py-2 text-xs font-medium text-white bg-sky-800 rounded-md hover:bg-sky-900 transition-colors"
            >
              Mostrar Cola Completa
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-3 w-16 text-right">Score</th>
                  <th className="py-2.5 px-3 w-24">Urgencia</th>
                  <th className="py-2.5 px-3 min-w-[260px]">SKU y Producto</th>
                  <th className="py-2.5 px-3 w-20 text-center">ABC / Oferta</th>
                  <th className="py-2.5 px-3 min-w-[165px]">Ventana Crítica</th>
                  <th className="py-2.5 px-3 min-w-[155px]">Pulmón → Picking</th>
                  <th className="py-2.5 px-3 text-right w-24">Stock Pick</th>
                  <th className="py-2.5 px-3 text-right w-24">Demanda</th>
                  <th className="py-2.5 px-3 min-w-[165px]">Tipo de Bajada</th>
                  <th className="py-2.5 px-3 text-right w-28">A Reponer</th>
                  <th className="py-2.5 px-3 text-right w-32">Ejecución</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {pageItems.map((task) => {
                  const isSelected = selectedSkuId === task.sku.id;
                  const isCompleted = task.sku.status === 'Completado';
                  return (
                    <tr
                      key={task.sku.id}
                      onClick={() => onSelectTask(task.sku.id)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-sky-50/80'
                          : isCompleted
                          ? 'bg-slate-50/50 text-slate-500 hover:bg-slate-100/70'
                          : 'hover:bg-slate-50'
                      }`}
                    >
                      {/* Score */}
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        <span
                          className={`font-semibold text-sm ${
                            task.score >= 76
                              ? 'text-red-700'
                              : task.score >= 54
                              ? 'text-amber-700'
                              : task.score > 0
                              ? 'text-slate-900'
                              : 'text-slate-400'
                          }`}
                        >
                          {task.score}
                        </span>
                      </td>

                      {/* Urgency */}
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className={urgencyTextClass(task.urgency)}>
                          {task.urgency}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {task.sku.status}
                        </div>
                      </td>

                      {/* SKU & Product */}
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono tabular-nums font-medium text-slate-700">
                            {task.sku.id}
                          </span>
                          <span className="text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-slate-500 truncate">
                            {task.sku.category}
                          </span>
                        </div>
                        <div className="font-medium text-slate-900 truncate max-w-[300px] mt-0.5">
                          {task.sku.name}
                        </div>
                        {(task.orderExpirationAlert ||
                          task.congestionAlert ||
                          task.fefoAlert ||
                          task.reserveShortage) && (
                          <div
                            className={`flex items-center gap-1.5 mt-0.5 text-[11px] ${
                              task.orderExpirationAlert ? 'text-rose-700 font-medium' : 'text-amber-700'
                            }`}
                          >
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                            <span>
                              {task.orderExpirationAlert
                                ? task.daysToOrderExpiration <= 0
                                  ? `Pedido ${task.sku.oldestOrderAgeDays}d (Vencido tope 10d WMS)`
                                  : `Vence en ${task.daysToOrderExpiration}d (Ped. ${task.sku.oldestOrderAgeDays}d/10d WMS)`
                                : task.reserveShortage
                                ? 'Pulmón insuficiente'
                                : task.congestionAlert
                                ? `Pasillo ${task.sku.aisle} en picking activo`
                                : `FEFO ${task.sku.daysToExpiry}d`}
                            </span>
                          </div>
                        )}
                      </td>

                      {/* ABC / Oferta */}
                      <td className="py-2.5 px-3 text-center">
                        <div className="font-mono font-semibold text-slate-900">
                          Clase {task.sku.abc}
                        </div>
                        <div
                          className={`text-[11px] truncate max-w-[110px] mx-auto ${
                            task.sku.promo !== 'Ninguna'
                              ? 'text-sky-800 font-medium'
                              : 'text-slate-400'
                          }`}
                        >
                          {task.sku.promo === 'Ninguna'
                            ? 'Regular'
                            : `${task.sku.promo} ×${task.sku.promoMultiplier}`}
                        </div>
                        {(task.sku.oldestOrderAgeDays ?? 0) > 0 && (
                          <div
                            className={`text-[11px] font-mono tabular-nums mt-0.5 ${
                              (task.sku.oldestOrderAgeDays ?? 0) >= 8
                                ? 'text-rose-700 font-semibold'
                                : (task.sku.oldestOrderAgeDays ?? 0) >= 6
                                ? 'text-amber-700 font-medium'
                                : 'text-slate-500'
                            }`}
                          >
                            Ped. {task.sku.oldestOrderAgeDays}d/10d
                          </div>
                        )}
                      </td>

                      {/* Critical Dispatch Window */}
                      <td className="py-2.5 px-3">
                        {task.criticalGroup ? (
                          <div>
                            <div className="font-medium text-slate-900">
                              {task.criticalGroup.code} · {task.criticalGroup.cutoffTime}
                            </div>
                            <div
                              className={`text-[11px] font-mono tabular-nums ${
                                task.effectiveSlackMinutes !== null &&
                                task.effectiveSlackMinutes <= 20
                                  ? 'text-red-700 font-medium'
                                  : 'text-slate-500'
                              }`}
                            >
                              {task.minutesToCriticalCutoff !== null
                                ? `Faltan ${formatDurationMinutes(
                                    task.minutesToCriticalCutoff
                                  )}`
                                : '-'}
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-400">Olas cubiertas</span>
                        )}
                      </td>

                      {/* Slots */}
                      <td className="py-2.5 px-3 font-mono tabular-nums">
                        <div className="text-slate-900">{task.sku.reserveSlot}</div>
                        <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                          <span>→ {task.sku.pickingSlot}</span>
                          {(() => {
                            const parsedPick = parseWarehousePosition(task.sku.pickingSlot);
                            const stepIdx = parsedPick
                              ? PICKING_ROUTE_INDEX_MAP.get(parsedPick.canonicalCode)
                              : undefined;
                            return stepIdx ? (
                              <span className="text-[10px] font-semibold text-emerald-700">
                                #{stepIdx}
                              </span>
                            ) : null;
                          })()}
                        </div>
                      </td>

                      {/* Stock Picking */}
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        <span
                          className={
                            task.sku.stockPicking === 0
                              ? 'text-red-700 font-semibold'
                              : 'text-slate-900'
                          }
                        >
                          {task.sku.stockPicking}
                        </span>
                        <span className="text-slate-400">/{task.sku.pickingCapacity}</span>
                      </td>

                      {/* Adjusted Demand */}
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        <div className="text-slate-900 font-medium">
                          {task.totalAdjustedDemand}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          c/buf {task.totalDemandWithBuffer}
                        </div>
                      </td>

                      {/* Drop Mode (Pallet Completo vs Parcial según Datos Logísticos) */}
                      <td className="py-2.5 px-3">
                        {task.dropMode === 'full_pallet' ? (
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-1.5 font-semibold text-indigo-800 whitespace-nowrap">
                              <Package className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                {task.fullPalletsCount === 1
                                  ? 'Pallet completo'
                                  : `${task.fullPalletsCount} pallets completos`}
                              </span>
                            </div>
                            <div className="text-[11px] font-mono tabular-nums text-slate-600 whitespace-nowrap">
                              Coef. {task.palletBoxes} b./plt ·{' '}
                              <span
                                className={
                                  task.sku.hasLogisticsData
                                    ? 'text-emerald-700 font-sans font-medium'
                                    : 'text-amber-700 font-sans'
                                }
                              >
                                {task.sku.hasLogisticsData ? 'Datos log.' : 'Est.'}
                              </span>
                            </div>
                          </div>
                        ) : task.dropMode === 'full_plus_partial' ? (
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-1.5 font-semibold text-sky-900 whitespace-nowrap">
                              <Layers className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                {task.fullPalletsCount} plt + {task.remainderBoxes} b. parcial
                              </span>
                            </div>
                            <div className="text-[11px] font-mono tabular-nums text-slate-600 whitespace-nowrap">
                              Coef. {task.palletBoxes} b./plt ·{' '}
                              <span
                                className={
                                  task.sku.hasLogisticsData
                                    ? 'text-emerald-700 font-sans font-medium'
                                    : 'text-amber-700 font-sans'
                                }
                              >
                                {task.sku.hasLogisticsData ? 'Datos log.' : 'Est.'}
                              </span>
                            </div>
                          </div>
                        ) : task.dropMode === 'partial' ? (
                          <div className="space-y-1">
                            <div className="flex items-center gap-1.5 font-semibold text-amber-800 whitespace-nowrap">
                              <Layers className="w-3.5 h-3.5 shrink-0" />
                              <span>Parcial ({task.palletFillPct}%)</span>
                            </div>
                            <div className="w-28 h-1 bg-slate-200 rounded-sm overflow-hidden">
                              <div
                                className="h-full bg-amber-600"
                                style={{
                                  width: `${Math.min(100, Math.max(6, task.palletFillPct))}%`,
                                }}
                              />
                            </div>
                            <div className="text-[11px] font-mono tabular-nums text-slate-600 whitespace-nowrap">
                              {task.recommendedQty}/{task.palletBoxes} b. ·{' '}
                              <span
                                className={
                                  task.sku.hasLogisticsData
                                    ? 'text-emerald-700 font-sans font-medium'
                                    : 'text-amber-700 font-sans'
                                }
                              >
                                {task.sku.hasLogisticsData ? 'Datos log.' : 'Est.'}
                              </span>
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-400 text-[11px]">Sin bajada</span>
                        )}
                      </td>

                      {/* Recommended Qty */}
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {task.recommendedQty > 0 ? (
                          <div>
                            <div className="font-semibold text-sky-900">
                              +{task.recommendedQty} bultos
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {task.recommendedLayers} cam · {task.recommendedPallets} plt
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-400">0</span>
                        )}
                      </td>

                      {/* Actions */}
                      <td
                        className="py-2.5 px-3 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {task.netDeficit === 0 && task.sku.status === 'Pendiente' ? (
                          <span className="text-slate-400 text-[11px]">Sin acción</span>
                        ) : task.sku.status === 'Pendiente' ? (
                          <button
                            type="button"
                            onClick={() => onUpdateSkuStatus(task.sku.id, 'En Proceso')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-sky-800 bg-sky-50 border border-sky-200 rounded hover:bg-sky-100 transition-colors"
                          >
                            <Play className="w-3 h-3" />
                            <span>Iniciar</span>
                          </button>
                        ) : task.sku.status === 'En Proceso' ? (
                          <button
                            type="button"
                            onClick={() => onUpdateSkuStatus(task.sku.id, 'Completado')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-emerald-700 rounded hover:bg-emerald-800 transition-colors"
                          >
                            <Check className="w-3 h-3" />
                            <span>Repuesto</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onUpdateSkuStatus(task.sku.id, 'Pendiente')}
                            className="text-xs font-medium text-slate-500 hover:text-slate-900 underline-offset-2 hover:underline"
                          >
                            Reabrir
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Footer */}
        {filteredTasks.length > pageSize && (
          <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-xs text-slate-600">
            <span className="font-mono tabular-nums">
              Mostrando {(safePage - 1) * pageSize + 1}–
              {Math.min(safePage * pageSize, filteredTasks.length)} de{' '}
              {filteredTasks.length} SKUs
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-300 rounded bg-white text-slate-700 disabled:opacity-40 hover:bg-slate-50"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Anterior</span>
              </button>
              <span className="font-mono tabular-nums px-2">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-300 rounded bg-white text-slate-700 disabled:opacity-40 hover:bg-slate-50"
              >
                <span>Siguiente</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
