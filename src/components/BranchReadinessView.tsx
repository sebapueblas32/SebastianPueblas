import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  Search,
  Download,
  Calendar,
  ShoppingBag,
  PackageCheck,
  ChevronDown,
  ChevronRight,
  Layers,
  Info,
  ClipboardCheck,
  RotateCcw,
  Trash2,
  Sparkles,
  ArrowUpDown,
} from 'lucide-react';
import {
  BranchGroup,
  BranchRecord,
  DeletedOrderRecord,
  DeleteOrderReason,
  PreparedBranchRecord,
  SkuItem,
  WeekDay,
} from '../types/logistics';
import { WEEK_DAYS } from '../data/warehouseSeed';
import {
  BranchOrderSkuLine,
  BranchReadinessDayGroup,
  BranchReadinessItem,
  BranchReadinessSummary,
} from '../engine/branchReadiness';
import { DeleteSkuOrderParams } from '../engine/branchPreparation';
import { SkuDrilldownPayload } from './SkuDrilldownModal';

interface BranchReadinessViewProps {
  readiness: BranchReadinessSummary;
  preparedBranches: PreparedBranchRecord[];
  deletedOrders: DeletedOrderRecord[];
  skus: SkuItem[];
  branches: BranchRecord[];
  branchGroups: BranchGroup[];
  operatingDay: WeekDay | 'ALL';
  onChangeOperatingDay: (day: WeekDay | 'ALL') => void;
  onOpenPrepareBranchModal: (initialBranchKey?: string) => void;
  onUndoPreparedBranch: (recordId: string) => void;
  onDeleteSkuOrder: (params: DeleteSkuOrderParams) => DeletedOrderRecord | null;
  onUndoDeletedOrder: (recordId: string) => void;
  onOpenOrdersImport: () => void;
  onOpenStockImport: () => void;
  onOpenZonesDays: () => void;
  onOpenSkuList: (payload: SkuDrilldownPayload) => void;
  onSelectSku: (skuId: string) => void;
}

type StatusFilter = 'all' | 'ready' | 'incomplete';
type ViewMode = 'jornada' | 'cleanup-ranking';
type CleanupSortKey =
  | 'score'
  | 'picking_skus'
  | 'picking_boxes'
  | 'cleared_slots'
  | 'swept_skus';

function formatBoxes(val: number): string {
  return Number.isInteger(val)
    ? val.toLocaleString('es-AR')
    : val.toLocaleString('es-AR', { maximumFractionDigits: 2 });
}

function escapeCsvCell(val: string | number): string {
  const s = String(val ?? '');
  if (s.includes(';') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function formatPreparedTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('es-AR', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

export const BranchReadinessView: React.FC<BranchReadinessViewProps> = ({
  readiness,
  preparedBranches,
  deletedOrders,
  skus,
  branchGroups,
  operatingDay,
  onChangeOperatingDay,
  onOpenPrepareBranchModal,
  onUndoPreparedBranch,
  onDeleteSkuOrder,
  onUndoDeletedOrder,
  onOpenOrdersImport,
  onOpenStockImport,
  onOpenZonesDays,
  onOpenSkuList,
  onSelectSku,
}) => {
  const [viewMode, setViewMode] = useState<ViewMode>('jornada');
  const [cleanupSortBy, setCleanupSortBy] = useState<CleanupSortKey>('score');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [zoneFilter, setZoneFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [expandedBranches, setExpandedBranches] = useState<Record<string, boolean>>({});
  const [inlineDeleteTarget, setInlineDeleteTarget] = useState<{
    branch: BranchReadinessItem;
    line: BranchOrderSkuLine;
  } | null>(null);
  const [inlineDeleteReason, setInlineDeleteReason] =
    useState<DeleteOrderReason>('Sin stock / Faltante');
  const [inlineDeleteScope, setInlineDeleteScope] = useState<'branch' | 'all'>('branch');

  const toggleExpand = (branchKey: string) => {
    setExpandedBranches((prev) => ({ ...prev, [branchKey]: !prev[branchKey] }));
  };

  const skuMap = useMemo(
    () => new Map(skus.map((s) => [s.id.trim().toUpperCase(), s])),
    [skus]
  );

  const openBranchSkusDrilldown = (
    branch: BranchReadinessItem,
    onlyMissing: boolean
  ) => {
    const lines = onlyMissing ? branch.missingSkuLines : branch.skuLines;
    onOpenSkuList({
      title: onlyMissing
        ? `Faltantes en Picking · Suc. ${branch.branchCode} ${branch.branchName}`
        : `Pedido Completo · Suc. ${branch.branchCode} ${branch.branchName}`,
      subtitle: `${branch.dayGroupLabel} · ${branch.zoneName} · ${lines.length} SKUs (${formatBoxes(
        onlyMissing ? branch.missingBoxes : branch.totalBoxes
      )} bultos ${onlyMissing ? 'faltantes' : 'pedidos'})`,
      skuIds: lines.map((l) => l.skuId),
      highlightMetric: onlyMissing ? 'stockout' : 'picking',
      goToTab: onlyMissing ? { tab: 'queue', label: 'Ir a Cola de Reposición' } : undefined,
      branchContext: {
        branchKey: branch.branchKey,
        branchCode: branch.branchCode,
        branchName: branch.branchName,
        zoneId: branch.zoneId,
      },
      extraItems: lines.map((l) => {
        const cat = skuMap.get(l.skuId.trim().toUpperCase());
        return {
          id: l.skuId,
          name: l.skuName,
          abc: cat?.abc,
          category: cat?.category,
          demandBoxes: l.requestedBoxes,
          note: l.isCovered
            ? `Pedido suc.: ${formatBoxes(l.requestedBoxes)} b. · Picking actual: ${formatBoxes(
                l.pickingStock
              )} b. (Cubierto)`
            : `Pedido suc.: ${formatBoxes(l.requestedBoxes)} b. · Picking: ${formatBoxes(
                l.pickingStock
              )} b. · Faltan ${formatBoxes(l.missingBoxes)} b.${
                l.reserveStock > 0
                  ? ` (Pulmón: ${formatBoxes(l.reserveStock)} b.)`
                  : ' (Sin pulmón)'
              }`,
        };
      }),
    });
  };

  const openConflictSkusDrilldown = (branch: BranchReadinessItem) => {
    const conflictSet = new Set(
      branch.sequentialConflictSkus.map((id) => id.trim().toUpperCase())
    );
    const lines = branch.skuLines.filter((l) =>
      conflictSet.has(l.skuId.trim().toUpperCase())
    );
    onOpenSkuList({
      title: `SKUs con Stock Compartido · Suc. ${branch.branchCode} ${branch.branchName}`,
      subtitle:
        'Individualmente hay picking suficiente, pero estos SKUs se consumen si se arman antes otras sucursales prioritarias.',
      skuIds: lines.map((l) => l.skuId),
      highlightMetric: 'picking',
      branchContext: {
        branchKey: branch.branchKey,
        branchCode: branch.branchCode,
        branchName: branch.branchName,
        zoneId: branch.zoneId,
      },
      extraItems: lines.map((l) => ({
        id: l.skuId,
        name: l.skuName,
        demandBoxes: l.requestedBoxes,
        note: `Pedido suc.: ${formatBoxes(l.requestedBoxes)} b. · Picking total actual: ${formatBoxes(
          l.pickingStock
        )} b.`,
      })),
    });
  };

  const openBranchCleanupSkusDrilldown = (
    branch: BranchReadinessItem,
    kind: 'covered' | 'cleared' | 'swept'
  ) => {
    const idSet =
      kind === 'cleared'
        ? new Set(branch.pickingClearedSkuIds.map((id) => id.trim().toUpperCase()))
        : kind === 'swept'
          ? new Set(branch.sweptPendingSkuIds.map((id) => id.trim().toUpperCase()))
          : null;
    const lines =
      kind === 'covered'
        ? branch.skuLines.filter((l) => l.coveredBoxes > 0)
        : branch.skuLines.filter((l) => idSet?.has(l.skuId.trim().toUpperCase()));

    const title =
      kind === 'cleared'
        ? `Posiciones de Picking que Limpia · Suc. #${branch.branchCode} ${branch.branchName}`
        : kind === 'swept'
          ? `SKUs Barridos de Pendientes · Suc. #${branch.branchCode} ${branch.branchName}`
          : `SKUs con Stock Disponible en Picking · Suc. #${branch.branchCode} ${branch.branchName}`;
    const subtitle =
      kind === 'cleared'
        ? `Al preparar esta sucursal, estos ${lines.length} SKUs quedan en 0 en picking (${branch.pickingClearedSlotsCount} posiciones · ${branch.permanentSlotReleaseSkuIds.length} sin pulmón)`
        : kind === 'swept'
          ? `Esta sucursal concentra el 100% del pedido pendiente de estos ${lines.length} SKUs; armarla los barre completamente de pendientes`
          : `${lines.length} SKUs con stock disponible en picking (${formatBoxes(branch.coveredBoxes)} bultos)`;

    onOpenSkuList({
      title,
      subtitle,
      skuIds: lines.map((l) => l.skuId),
      highlightMetric: 'picking',
      branchContext: {
        branchKey: branch.branchKey,
        branchCode: branch.branchCode,
        branchName: branch.branchName,
        zoneId: branch.zoneId,
      },
      extraItems: lines.map((l) => ({
        id: l.skuId,
        name: l.skuName,
        demandBoxes: l.requestedBoxes,
        note: `Slot ${l.pickingSlot} · Pedido ${formatBoxes(l.requestedBoxes)} b. · Picking ${formatBoxes(
          l.pickingStock
        )} b. · Pulmón ${formatBoxes(l.reserveStock)} b.`,
      })),
    });
  };

  const openGroupSkusDrilldown = (
    title: string,
    subtitle: string,
    skuIds: string[],
    highlightMetric: 'stockout' | 'picking' | 'demand'
  ) => {
    onOpenSkuList({
      title,
      subtitle,
      skuIds,
      highlightMetric,
      goToTab:
        highlightMetric === 'stockout'
          ? { tab: 'queue', label: 'Ir a Cola de Reposición' }
          : undefined,
    });
  };

  const matchesFilters = (b: BranchReadinessItem): boolean => {
    if (statusFilter === 'ready' && !b.canAssembleComplete) return false;
    if (statusFilter === 'incomplete' && b.canAssembleComplete) return false;
    if (zoneFilter !== 'ALL' && b.zoneId !== zoneFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const hay = `${b.branchCode} ${b.branchName} ${b.locality} ${b.zoneName} ${b.dayGroupLabel}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  };

  const filteredTodayBranches = useMemo(
    () => readiness.todayAllBranches.filter(matchesFilters),
    [readiness.todayAllBranches, statusFilter, zoneFilter, search]
  );

  const filteredNextGroups = useMemo(() => {
    return readiness.nextDaysGroups
      .map((g) => ({
        ...g,
        branches: g.branches.filter(matchesFilters),
      }))
      .filter((g) => g.branches.length > 0);
  }, [readiness.nextDaysGroups, statusFilter, zoneFilter, search]);

  const rankedCleanupBranches = useMemo(() => {
    const list = readiness.allBranches.filter(matchesFilters);
    return [...list].sort((a, b) => {
      if (cleanupSortBy === 'picking_skus') {
        if (b.coveredSkuCount !== a.coveredSkuCount) return b.coveredSkuCount - a.coveredSkuCount;
        return b.coveredBoxes - a.coveredBoxes;
      }
      if (cleanupSortBy === 'picking_boxes') {
        if (b.coveredBoxes !== a.coveredBoxes) return b.coveredBoxes - a.coveredBoxes;
        return b.coveredSkuCount - a.coveredSkuCount;
      }
      if (cleanupSortBy === 'cleared_slots') {
        if (b.pickingClearedSlotsCount !== a.pickingClearedSlotsCount) {
          return b.pickingClearedSlotsCount - a.pickingClearedSlotsCount;
        }
        return b.permanentSlotReleaseSkuIds.length - a.permanentSlotReleaseSkuIds.length;
      }
      if (cleanupSortBy === 'swept_skus') {
        if (b.sweptPendingSkuIds.length !== a.sweptPendingSkuIds.length) {
          return b.sweptPendingSkuIds.length - a.sweptPendingSkuIds.length;
        }
        return b.coveredBoxes - a.coveredBoxes;
      }
      // Default: score desc -> cleared slots -> swept SKUs -> covered boxes
      if (b.cleanupScore !== a.cleanupScore) return b.cleanupScore - a.cleanupScore;
      if (b.pickingClearedSlotsCount !== a.pickingClearedSlotsCount) {
        return b.pickingClearedSlotsCount - a.pickingClearedSlotsCount;
      }
      if (b.sweptPendingSkuIds.length !== a.sweptPendingSkuIds.length) {
        return b.sweptPendingSkuIds.length - a.sweptPendingSkuIds.length;
      }
      return b.coveredBoxes - a.coveredBoxes;
    });
  }, [readiness.allBranches, statusFilter, zoneFilter, search, cleanupSortBy]);

  const todayReadyUniqueSkuIds = useMemo(() => {
    const s = new Set<string>();
    for (const b of readiness.todayReadyBranches) {
      for (const l of b.skuLines) s.add(l.skuId);
    }
    return Array.from(s);
  }, [readiness.todayReadyBranches]);

  const nextDaysReadyUniqueSkuIds = useMemo(() => {
    const s = new Set<string>();
    for (const b of readiness.nextDaysReadyBranches) {
      for (const l of b.skuLines) s.add(l.skuId);
    }
    return Array.from(s);
  }, [readiness.nextDaysReadyBranches]);

  const allOrdersUniqueSkuIds = useMemo(() => {
    const s = new Set<string>();
    for (const b of readiness.allBranches) {
      for (const l of b.skuLines) s.add(l.skuId);
    }
    return Array.from(s);
  }, [readiness.allBranches]);

  const todayReadyBoxes = useMemo(
    () => readiness.todayReadyBranches.reduce((s, b) => s + b.totalBoxes, 0),
    [readiness.todayReadyBranches]
  );

  const nextDaysReadyBoxes = useMemo(
    () => readiness.nextDaysReadyBranches.reduce((s, b) => s + b.totalBoxes, 0),
    [readiness.nextDaysReadyBranches]
  );

  const totalOrderedBoxes = useMemo(
    () => readiness.allBranches.reduce((s, b) => s + b.totalBoxes, 0),
    [readiness.allBranches]
  );

  const handleExportCsv = () => {
    const headers = [
      'Prioridad Dia',
      'Dia Despacho',
      'Codigo Sucursal',
      'Sucursal',
      'Localidad',
      'Zona',
      'SKUs en Pedido',
      'Bultos Pedido',
      'SKUs Cubiertos Picking',
      'SKUs Faltantes Picking',
      'Bultos Faltantes',
      'Cobertura SKUs %',
      'Armable Completa',
      'Armable Secuencial',
    ];
    const ordered = [
      ...filteredTodayBranches,
      ...filteredNextGroups.flatMap((g) => g.branches),
    ];
    const rows = ordered.map((b) => [
      b.isTodayJornada ? 'Jornada Actual' : `Siguiente (+${b.dayOffset === 99 ? '?' : b.dayOffset}d)`,
      b.nextDispatchDay || 'Sin asignar',
      b.branchCode,
      b.branchName,
      b.locality,
      b.zoneName,
      b.skuCount,
      b.totalBoxes,
      b.coveredSkuCount,
      b.missingSkuCount,
      b.missingBoxes,
      `${b.skuCoveragePct}%`,
      b.canAssembleComplete ? 'SI' : 'NO',
      b.canAssembleComplete
        ? b.canAssembleSequentially
          ? 'SI'
          : 'Stock compartido'
        : 'NO',
    ]);
    const csv =
      '\uFEFF' +
      [headers, ...rows]
        .map((r) => r.map(escapeCsvCell).join(';'))
        .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Sucursales_Armables_Picking_${readiness.referenceDay}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const renderBranchTable = (
    items: BranchReadinessItem[],
    emptyMessage: string
  ) => {
    if (items.length === 0) {
      return (
        <div className="px-4 py-6 text-xs text-slate-500 text-center bg-slate-50/40">
          {emptyMessage}
        </div>
      );
    }

    return (
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              <th className="py-2.5 pl-4 pr-2 w-8" aria-label="Detalle" />
              <th className="py-2.5 px-3">Sucursal</th>
              <th className="py-2.5 px-3">Zona / Días</th>
              <th className="py-2.5 px-3 text-right">SKUs Pedido</th>
              <th className="py-2.5 px-3 text-right">Bultos</th>
              <th className="py-2.5 px-3">Estado con Picking Actual</th>
              <th className="py-2.5 px-3 text-right">Cobertura</th>
              <th className="py-2.5 pl-3 pr-4 text-right">Preparar</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs">
            {items.map((b) => {
              const isExpanded = Boolean(expandedBranches[b.branchKey]);
              return (
                <React.Fragment key={b.branchKey}>
                  <tr
                    className={`transition-colors ${
                      b.canAssembleComplete
                        ? 'bg-emerald-50/40 hover:bg-emerald-50/70'
                        : 'bg-white hover:bg-slate-50/80'
                    }`}
                  >
                    <td className="py-3 pl-4 pr-2 align-middle">
                      <button
                        type="button"
                        onClick={() => toggleExpand(b.branchKey)}
                        aria-expanded={isExpanded}
                        aria-label={`Ver detalle de SKUs de sucursal ${b.branchCode}`}
                        className="p-1 text-slate-400 hover:text-slate-700 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700"
                      >
                        {isExpanded ? (
                          <ChevronDown className="w-4 h-4" />
                        ) : (
                          <ChevronRight className="w-4 h-4" />
                        )}
                      </button>
                    </td>

                    <td className="py-3 px-3 align-middle">
                      <div className="flex items-center gap-2">
                        <span className="font-mono tabular-nums font-semibold text-slate-900 text-xs">
                          #{b.branchCode}
                        </span>
                        <span className="font-semibold text-slate-900">
                          {b.branchName}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2">
                        {b.locality && <span>{b.locality}</span>}
                        {b.maxOrderAgeDays >= 8 && (
                          <span className="text-red-700 font-medium">
                            Pedido con {b.maxOrderAgeDays}d antigüedad
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="py-3 px-3 align-middle">
                      <div className="font-medium text-slate-800">{b.zoneName}</div>
                      <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                        {b.days.length > 0 ? b.days.join(' · ') : 'Sin días configurados'}
                      </div>
                    </td>

                    {/* Cantidad de SKUs (clickeable) */}
                    <td className="py-3 px-3 align-middle text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openBranchSkusDrilldown(b, false)}
                        title={`Ver los ${b.skuCount} SKUs pedidos por Suc. ${b.branchCode}`}
                        className="font-mono tabular-nums font-semibold text-sky-800 hover:text-sky-950 hover:underline underline-offset-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 rounded-xs"
                      >
                        {b.skuCount.toLocaleString('es-AR')} SKUs
                      </button>
                    </td>

                    {/* Cantidad de Bultos */}
                    <td className="py-3 px-3 align-middle text-right whitespace-nowrap">
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        {formatBoxes(b.totalBoxes)}
                      </span>
                      <span className="text-slate-500 ml-1">b.</span>
                    </td>

                    {/* Estado con Picking Actual */}
                    <td className="py-3 px-3 align-middle">
                      {b.canAssembleComplete ? (
                        <div className="space-y-0.5">
                          <div className="inline-flex items-center gap-1.5 font-semibold text-emerald-800">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span>Armable completa</span>
                          </div>
                          {!b.canAssembleSequentially &&
                            b.sequentialConflictSkus.length > 0 && (
                              <div className="text-[11px] text-amber-800">
                                Comparte stock en{' '}
                                <button
                                  type="button"
                                  onClick={() => openConflictSkusDrilldown(b)}
                                  className="font-mono tabular-nums font-semibold underline hover:text-amber-950 cursor-pointer"
                                >
                                  {b.sequentialConflictSkus.length} SKUs
                                </button>{' '}
                                con suc. prioritarias
                              </div>
                            )}
                          {b.canAssembleSequentially && (
                            <div className="text-[11px] text-emerald-700/90">
                              Stock asegurado en secuencia
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="space-y-0.5">
                          <div className="flex flex-wrap items-center gap-x-1.5 text-slate-800">
                            <span>Faltan</span>
                            <button
                              type="button"
                              onClick={() => openBranchSkusDrilldown(b, true)}
                              title={`Ver los ${b.missingSkuCount} SKUs faltantes en picking para Suc. ${b.branchCode}`}
                              className="font-mono tabular-nums font-semibold text-red-700 hover:text-red-900 hover:underline underline-offset-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 rounded-xs"
                            >
                              {b.missingSkuCount.toLocaleString('es-AR')} SKUs
                            </button>
                            <span className="text-slate-500 font-mono tabular-nums">
                              ({formatBoxes(b.missingBoxes)} b.)
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {b.canCompleteWithReserve
                              ? 'Stock disponible en pulmón para reponer'
                              : 'Requiere reposición / faltante parcial en pulmón'}
                          </div>
                        </div>
                      )}
                    </td>

                    {/* Cobertura */}
                    <td className="py-3 px-3 align-middle text-right whitespace-nowrap">
                      <div className="inline-flex flex-col items-end gap-1 min-w-[96px]">
                        <span
                          className={`font-mono tabular-nums font-semibold ${
                            b.canAssembleComplete
                              ? 'text-emerald-700'
                              : b.skuCoveragePct >= 80
                                ? 'text-amber-700'
                                : 'text-slate-700'
                          }`}
                        >
                          {b.skuCoveragePct}% SKUs
                        </span>
                        <div className="w-24 h-1.5 bg-slate-200 rounded-sm overflow-hidden">
                          <div
                            className={`h-full ${
                              b.canAssembleComplete
                                ? 'bg-emerald-600'
                                : b.skuCoveragePct >= 80
                                  ? 'bg-amber-500'
                                  : 'bg-sky-700'
                            }`}
                            style={{ width: `${b.skuCoveragePct}%` }}
                          />
                        </div>
                      </div>
                    </td>

                    {/* Acción: Preparar Sucursal */}
                    <td className="py-3 pl-3 pr-4 align-middle text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onOpenPrepareBranchModal(b.branchKey)}
                        title={`Indicar Suc. #${b.branchCode} preparada y descontar pedido de picking`}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 ${
                          b.canAssembleComplete
                            ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                            : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <ClipboardCheck className="w-3.5 h-3.5 shrink-0" />
                        <span>Preparar</span>
                      </button>
                    </td>
                  </tr>

                  {/* Expandable inline SKU detail */}
                  {isExpanded && (
                    <tr className="bg-slate-50/70">
                      <td colSpan={8} className="px-6 py-3 border-t border-slate-200/80">
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                          <div className="text-xs font-semibold text-slate-800">
                            Detalle del pedido · Suc. #{b.branchCode} {b.branchName} (
                            <span className="font-mono tabular-nums">{b.skuCount} SKUs</span> ·{' '}
                            <span className="font-mono tabular-nums">
                              {formatBoxes(b.totalBoxes)} bultos
                            </span>
                            )
                          </div>
                          <div className="flex items-center gap-3 text-xs">
                            {b.missingSkuCount > 0 && (
                              <button
                                type="button"
                                onClick={() => openBranchSkusDrilldown(b, true)}
                                className="text-red-700 font-medium hover:underline cursor-pointer"
                              >
                                Abrir {b.missingSkuCount} faltantes en modal
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openBranchSkusDrilldown(b, false)}
                              className="text-sky-800 font-medium hover:underline cursor-pointer"
                            >
                              Ver listado completo / exportar
                            </button>
                          </div>
                        </div>

                        {inlineDeleteTarget &&
                          inlineDeleteTarget.branch.branchKey === b.branchKey && (
                            <div className="mb-2.5 p-2.5 bg-rose-50 border border-rose-200 rounded-md text-xs space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-semibold text-rose-950">
                                  Eliminar pedido de{' '}
                                  <span className="font-mono">{inlineDeleteTarget.line.skuId}</span> ·{' '}
                                  {inlineDeleteTarget.line.skuName} (
                                  <span className="font-mono tabular-nums">
                                    {formatBoxes(inlineDeleteTarget.line.requestedBoxes)} b.
                                  </span>
                                  )
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setInlineDeleteTarget(null)}
                                  className="text-rose-800 hover:underline font-medium"
                                >
                                  Cancelar
                                </button>
                              </div>
                              <div className="flex flex-wrap items-center gap-2">
                                <select
                                  value={inlineDeleteReason}
                                  onChange={(e) =>
                                    setInlineDeleteReason(e.target.value as DeleteOrderReason)
                                  }
                                  className="px-2 py-1 bg-white border border-rose-300 rounded text-xs text-slate-900"
                                >
                                  <option value="Sin stock / Faltante">Sin stock / Faltante</option>
                                  <option value="Cancelado por sucursal">Cancelado por sucursal</option>
                                  <option value="Error de pedido / Duplicado">
                                    Error de pedido / Duplicado
                                  </option>
                                  <option value="Otro motivo">Otro motivo</option>
                                </select>
                                <div className="inline-flex border border-rose-300 rounded overflow-hidden bg-white text-[11px]">
                                  <button
                                    type="button"
                                    onClick={() => setInlineDeleteScope('branch')}
                                    className={`px-2 py-1 font-medium ${
                                      inlineDeleteScope === 'branch'
                                        ? 'bg-rose-800 text-white'
                                        : 'text-slate-700'
                                    }`}
                                  >
                                    Solo Suc. #{b.branchCode}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setInlineDeleteScope('all')}
                                    className={`px-2 py-1 font-medium ${
                                      inlineDeleteScope === 'all'
                                        ? 'bg-rose-800 text-white'
                                        : 'text-slate-700'
                                    }`}
                                  >
                                    Todas las sucursales
                                  </button>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    onDeleteSkuOrder({
                                      skuId: inlineDeleteTarget.line.skuId,
                                      skuName: inlineDeleteTarget.line.skuName,
                                      scope: inlineDeleteScope,
                                      branchKey: b.branchKey,
                                      branchCode: b.branchCode,
                                      branchName: b.branchName,
                                      branchZoneId: b.zoneId,
                                      reason: inlineDeleteReason,
                                    });
                                    setInlineDeleteTarget(null);
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 font-medium text-white bg-rose-700 hover:bg-rose-800 rounded"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>Confirmar eliminación</span>
                                </button>
                              </div>
                            </div>
                          )}

                        <div className="overflow-x-auto bg-white border border-slate-200 rounded-md">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead>
                              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-500 uppercase">
                                <th className="py-2 px-3">SKU</th>
                                <th className="py-2 px-3">Artículo</th>
                                <th className="py-2 px-3">Slot Picking</th>
                                <th className="py-2 px-3 text-right">Pedido</th>
                                <th className="py-2 px-3 text-right">Stock Picking</th>
                                <th className="py-2 px-3 text-right">Pulmón</th>
                                <th className="py-2 px-3 text-right">Faltante</th>
                                <th className="py-2 px-3 text-right">Pedido</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {b.skuLines.slice(0, 15).map((line) => (
                                <tr
                                  key={line.skuId}
                                  onClick={() => line.inCatalog && onSelectSku(line.skuId)}
                                  className={
                                    line.inCatalog
                                      ? 'hover:bg-sky-50/50 cursor-pointer'
                                      : 'bg-slate-50/40'
                                  }
                                >
                                  <td className="py-2 px-3 font-mono tabular-nums font-medium text-sky-900">
                                    {line.skuId}
                                  </td>
                                  <td className="py-2 px-3 text-slate-800 max-w-[280px] truncate">
                                    {line.skuName}
                                  </td>
                                  <td className="py-2 px-3 font-mono text-slate-600">
                                    {line.pickingSlot}
                                  </td>
                                  <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                                    {formatBoxes(line.requestedBoxes)} b.
                                  </td>
                                  <td
                                    className={`py-2 px-3 text-right font-mono tabular-nums font-semibold ${
                                      line.isCovered ? 'text-emerald-700' : 'text-red-700'
                                    }`}
                                  >
                                    {formatBoxes(line.pickingStock)} b.
                                  </td>
                                  <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600">
                                    {formatBoxes(line.reserveStock)} b.
                                  </td>
                                  <td className="py-2 px-3 text-right font-mono tabular-nums">
                                    {line.isCovered ? (
                                      <span className="text-emerald-700 font-medium">Cubierto</span>
                                    ) : (
                                      <span className="text-red-700 font-semibold">
                                        -{formatBoxes(line.missingBoxes)} b.
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-2 px-3 text-right whitespace-nowrap">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setInlineDeleteTarget({ branch: b, line });
                                        setInlineDeleteReason('Sin stock / Faltante');
                                        setInlineDeleteScope('branch');
                                      }}
                                      title={`Eliminar pedido de ${line.skuId} para Suc. #${b.branchCode}`}
                                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-50 rounded"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                      <span>Eliminar</span>
                                    </button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                          {b.skuLines.length > 15 && (
                            <div className="px-3 py-2 border-t border-slate-100 bg-slate-50 text-xs text-slate-600 flex items-center justify-between">
                              <span>
                                Mostrando 15 de {b.skuLines.length} SKUs del pedido (faltantes primero).
                              </span>
                              <button
                                type="button"
                                onClick={() => openBranchSkusDrilldown(b, false)}
                                className="text-sky-800 font-medium hover:underline cursor-pointer"
                              >
                                Ver los {b.skuLines.length} SKUs
                              </button>
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  };

  const renderPreparedBranchesPanel = () => {
    if (preparedBranches.length === 0) return null;
    const totalDeducted = preparedBranches.reduce(
      (sum, r) => sum + r.totalDeductedPickingBoxes,
      0
    );
    return (
      <section className="bg-white border border-emerald-200 rounded-md overflow-hidden">
        <div className="px-4 py-2.5 border-b border-emerald-200 bg-emerald-50/70 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs">
            <ClipboardCheck className="w-4 h-4 text-emerald-700 shrink-0" />
            <span className="font-semibold text-emerald-950">
              Sucursales preparadas en este turno ({preparedBranches.length})
            </span>
            <span className="text-emerald-800 font-mono tabular-nums">
              · -{formatBoxes(totalDeducted)} bultos descontados de picking
            </span>
          </div>
          <span className="text-[11px] text-emerald-900">
            El stock de picking ya refleja estos descuentos. Podés revertir cualquier sucursal con Deshacer.
          </span>
        </div>
        <div className="divide-y divide-slate-100">
          {preparedBranches.map((rec) => (
            <div
              key={rec.id}
              className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs hover:bg-slate-50/70"
            >
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 min-w-0">
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  #{rec.branchCode}
                </span>
                <span className="font-medium text-slate-900">{rec.branchName}</span>
                <span className="text-slate-300">·</span>
                <span className="text-slate-600">{rec.zoneName}</span>
                <span className="text-slate-300">·</span>
                <span className="font-mono tabular-nums font-semibold text-emerald-800">
                  -{formatBoxes(rec.totalDeductedPickingBoxes)} b. de picking
                </span>
                {rec.totalShortfallBoxes > 0 && (
                  <span className="font-mono tabular-nums text-amber-800">
                    (parcial: {formatBoxes(rec.totalShortfallBoxes)} b. faltantes)
                  </span>
                )}
                <span className="text-slate-300">·</span>
                <button
                  type="button"
                  onClick={() =>
                    onOpenSkuList({
                      title: `SKUs descontados de Picking · Suc. #${rec.branchCode} ${rec.branchName}`,
                      subtitle: `Preparada ${formatPreparedTime(rec.preparedAtIso)} · -${formatBoxes(
                        rec.totalDeductedPickingBoxes
                      )} bultos descontados de picking`,
                      skuIds: rec.deductions.map((d) => d.skuId),
                      highlightMetric: 'picking',
                      extraItems: rec.deductions.map((d) => ({
                        id: d.skuId,
                        name: d.skuName,
                        demandBoxes: d.requestedBoxes,
                        note: `Descontado de picking: -${formatBoxes(
                          d.deductedPickingBoxes
                        )} b. (${formatBoxes(d.previousStockPicking)} → ${formatBoxes(
                          d.newStockPicking
                        )} b.)`,
                      })),
                    })
                  }
                  className="font-mono tabular-nums font-medium text-sky-800 hover:underline cursor-pointer"
                >
                  {rec.skuCount} SKUs
                </button>
                <span className="text-[11px] font-mono tabular-nums text-slate-400">
                  {formatPreparedTime(rec.preparedAtIso)}
                </span>
              </div>

              <button
                type="button"
                onClick={() => onUndoPreparedBranch(rec.id)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors shrink-0"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Deshacer</span>
              </button>
            </div>
          ))}
        </div>
      </section>
    );
  };

  const renderDeletedOrdersPanel = () => {
    if (deletedOrders.length === 0) return null;
    return (
      <section className="bg-white border border-amber-200 rounded-md overflow-hidden">
        <div className="px-4 py-2 border-b border-amber-200 bg-amber-50/70 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <Trash2 className="w-3.5 h-3.5 text-amber-800 shrink-0" />
            <span className="font-semibold text-amber-950">
              Pedidos eliminados manualmente ({deletedOrders.length})
            </span>
          </div>
          <span className="text-[11px] text-amber-900">
            Removidos de pendientes sin alterar el stock de picking. Podés restaurarlos con Deshacer.
          </span>
        </div>
        <div className="divide-y divide-slate-100 max-h-40 overflow-y-auto">
          {deletedOrders.map((rec) => (
            <div
              key={rec.id}
              className="px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs hover:bg-slate-50/70"
            >
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {rec.skuId}
                </span>
                <span className="text-slate-800 truncate max-w-[260px]">{rec.skuName}</span>
                <span className="text-slate-300">·</span>
                <span className="font-mono tabular-nums text-rose-800 font-medium">
                  -{formatBoxes(rec.removedBoxes)} b.
                </span>
                <span className="text-slate-300">·</span>
                <span className="text-slate-600">
                  {rec.scope === 'branch' && rec.branchCode
                    ? `Suc. #${rec.branchCode}`
                    : 'Todas las sucursales'}
                </span>
                <span className="text-slate-300">·</span>
                <span className="text-amber-900 font-medium">
                  {rec.reason}
                  {rec.customNote ? ` (${rec.customNote})` : ''}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onUndoDeletedOrder(rec.id)}
                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded shrink-0"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Deshacer</span>
              </button>
            </div>
          ))}
        </div>
      </section>
    );
  };

  return (
    <div className="space-y-5">
      {renderPreparedBranchesPanel()}
      {renderDeletedOrdersPanel()}

      {/* Empty state when no orders with branch codes are loaded */}
      {!readiness.hasBranchOrderData ? (
        <div className="bg-white border border-slate-200 rounded-md p-6 lg:p-8">
          <div className="max-w-2xl space-y-3">
            <div className="flex items-center gap-2 text-slate-900 font-semibold text-base">
              <ShoppingBag className="w-5 h-5 text-sky-800 shrink-0" />
              <h2>
                {preparedBranches.length > 0
                  ? 'Todas las sucursales con pedido cargado ya fueron preparadas'
                  : 'Cargá los Pedidos por Sucursal para evaluar el armado completo en Picking'}
              </h2>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              Esta vista cruza el <strong>stock actual en posiciones de picking</strong> contra las
              líneas de pedido abiertas de cada sucursal de Cooperativa Obrera, indicando primero las
              sucursales de la <strong>jornada actual ({readiness.referenceDay})</strong> y luego
              las de los <strong>siguientes días</strong>, con su cantidad de SKUs y bultos.
            </p>
            {readiness.linesWithoutBranch > 0 && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-md text-xs text-amber-900 flex items-start gap-2">
                <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                <span>
                  El último archivo de pedidos cargado ({readiness.linesWithoutBranch} líneas) no
                  incluía columna de sucursal/local. Cargá el reporte de pedidos ERP o CSV con la
                  columna <span className="font-mono">Local / Sucursal</span>.
                </span>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={onOpenOrdersImport}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-sky-800 hover:bg-sky-900 rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>Cargar Archivo de Pedidos</span>
              </button>
              <button
                type="button"
                onClick={onOpenStockImport}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700"
              >
                <PackageCheck className="w-4 h-4" />
                <span>Actualizar Stock de Picking</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Direct Operational Verdict Banner */}
          <div
            className={`p-4 rounded-md border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
              readiness.totalReadyBranches > 0
                ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                : 'bg-amber-50/70 border-amber-200 text-amber-950'
            }`}
          >
            <div className="flex items-start gap-3">
              {readiness.totalReadyBranches > 0 ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              )}
              <div className="space-y-0.5">
                <div className="text-sm font-semibold">
                  {readiness.totalReadyBranches > 0
                    ? `Sí: ${readiness.totalReadyBranches} ${
                        readiness.totalReadyBranches === 1
                          ? 'sucursal puede armarse completa'
                          : 'sucursales pueden armarse completas'
                      } con el stock actual de picking`
                    : `Ninguna sucursal puede armarse completa todavía con el stock actual de picking`}
                </div>
                <div className="text-xs opacity-90">
                  {readiness.totalReadyBranches > 0 ? (
                    <>
                      <span className="font-semibold">
                        {readiness.todayReadyBranches.length} de la jornada ({readiness.referenceDay})
                      </span>{' '}
                      y{' '}
                      <span className="font-semibold">
                        {readiness.nextDaysReadyBranches.length} de los siguientes días
                      </span>
                      . En armado secuencial sin conflicto de stock compartido:{' '}
                      <span className="font-mono tabular-nums font-semibold">
                        {readiness.totalSequentialReadyBranches} sucursales
                      </span>
                      .
                    </>
                  ) : (
                    <>
                      Evaluadas{' '}
                      <span className="font-mono tabular-nums font-semibold">
                        {readiness.allBranches.length} sucursales
                      </span>{' '}
                      con pedidos abiertos ({readiness.todayAllBranches.length} de la jornada{' '}
                      {readiness.referenceDay}). Revisá los faltantes de picking para destrabar los
                      armados.
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onOpenPrepareBranchModal()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-emerald-700 hover:bg-emerald-800 text-white rounded-md whitespace-nowrap"
              >
                <ClipboardCheck className="w-3.5 h-3.5" />
                <span>Indicar Sucursal Preparada</span>
              </button>
              <button
                type="button"
                onClick={onOpenStockImport}
                className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 rounded-md whitespace-nowrap"
              >
                Actualizar Stock
              </button>
              <button
                type="button"
                onClick={onOpenOrdersImport}
                className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 rounded-md whitespace-nowrap"
              >
                Recargar Pedidos
              </button>
            </div>
          </div>

          {/* 4-Card KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {/* KPI 1: Armables Hoy */}
            <div className="bg-white border border-slate-200 rounded-md p-4">
              <div className="text-xs font-medium text-slate-500">
                Armables Completas · Jornada ({readiness.referenceDay})
              </div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span
                  className={`text-2xl font-bold font-mono tabular-nums ${
                    readiness.todayReadyBranches.length > 0
                      ? 'text-emerald-700'
                      : 'text-slate-900'
                  }`}
                >
                  {readiness.todayReadyBranches.length}
                </span>
                <span className="text-xs text-slate-500 font-mono tabular-nums">
                  / {readiness.todayAllBranches.length} suc. hoy
                </span>
              </div>
              <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
                <span className="font-mono tabular-nums">
                  {formatBoxes(todayReadyBoxes)} bultos
                </span>
                {todayReadyUniqueSkuIds.length > 0 ? (
                  <button
                    type="button"
                    onClick={() =>
                      openGroupSkusDrilldown(
                        `SKUs en Sucursales Armables de Hoy (${readiness.referenceDay})`,
                        `${readiness.todayReadyBranches.length} sucursales listas para armar completas`,
                        todayReadyUniqueSkuIds,
                        'picking'
                      )
                    }
                    className="font-mono tabular-nums font-medium text-sky-800 hover:underline cursor-pointer"
                  >
                    {todayReadyUniqueSkuIds.length} SKUs
                  </button>
                ) : (
                  <span className="font-mono tabular-nums text-slate-400">0 SKUs</span>
                )}
              </div>
            </div>

            {/* KPI 2: Armables Siguientes Días */}
            <div className="bg-white border border-slate-200 rounded-md p-4">
              <div className="text-xs font-medium text-slate-500">
                Armables Completas · Siguientes Días
              </div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span
                  className={`text-2xl font-bold font-mono tabular-nums ${
                    readiness.nextDaysReadyBranches.length > 0
                      ? 'text-sky-800'
                      : 'text-slate-900'
                  }`}
                >
                  {readiness.nextDaysReadyBranches.length}
                </span>
                <span className="text-xs text-slate-500 font-mono tabular-nums">
                  / {readiness.nextDaysAllBranches.length} suc. próximas
                </span>
              </div>
              <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
                <span className="font-mono tabular-nums">
                  {formatBoxes(nextDaysReadyBoxes)} bultos
                </span>
                {nextDaysReadyUniqueSkuIds.length > 0 ? (
                  <button
                    type="button"
                    onClick={() =>
                      openGroupSkusDrilldown(
                        'SKUs en Sucursales Armables de Siguientes Días',
                        `${readiness.nextDaysReadyBranches.length} sucursales de próximos días listas en picking`,
                        nextDaysReadyUniqueSkuIds,
                        'picking'
                      )
                    }
                    className="font-mono tabular-nums font-medium text-sky-800 hover:underline cursor-pointer"
                  >
                    {nextDaysReadyUniqueSkuIds.length} SKUs
                  </button>
                ) : (
                  <span className="font-mono tabular-nums text-slate-400">0 SKUs</span>
                )}
              </div>
            </div>

            {/* KPI 3: Total Sucursales con Pedidos */}
            <div className="bg-white border border-slate-200 rounded-md p-4">
              <div className="text-xs font-medium text-slate-500">
                Total Sucursales con Pedido Activo
              </div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                  {readiness.allBranches.length}
                </span>
                <span className="text-xs text-slate-500">
                  ({readiness.totalReadyBranches} completas)
                </span>
              </div>
              <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
                <span className="font-mono tabular-nums">
                  {formatBoxes(totalOrderedBoxes)} bultos
                </span>
                <button
                  type="button"
                  onClick={() =>
                    openGroupSkusDrilldown(
                      'Todos los SKUs con Pedidos de Sucursales',
                      `${readiness.allBranches.length} sucursales activas · ${formatBoxes(
                        totalOrderedBoxes
                      )} bultos totales`,
                      allOrdersUniqueSkuIds,
                      'demand'
                    )
                  }
                  className="font-mono tabular-nums font-medium text-sky-800 hover:underline cursor-pointer"
                >
                  {allOrdersUniqueSkuIds.length} SKUs
                </button>
              </div>
            </div>

            {/* KPI 4: SKUs Faltantes en Picking para completar jornada */}
            <div className="bg-white border border-slate-200 rounded-md p-4">
              <div className="text-xs font-medium text-slate-500">
                SKUs Faltantes en Picking (Jornada {readiness.referenceDay})
              </div>
              <div className="mt-1.5 flex items-baseline gap-2">
                {readiness.todayBottleneckSkuIds.length > 0 ? (
                  <button
                    type="button"
                    onClick={() =>
                      openGroupSkusDrilldown(
                        `SKUs Faltantes en Picking · Jornada ${readiness.referenceDay}`,
                        'Artículos con stock de picking insuficiente para completar las sucursales de la jornada actual',
                        readiness.todayBottleneckSkuIds,
                        'stockout'
                      )
                    }
                    className="text-2xl font-bold font-mono tabular-nums text-red-700 hover:text-red-900 hover:underline underline-offset-4 cursor-pointer"
                  >
                    {readiness.todayBottleneckSkuIds.length}
                  </button>
                ) : (
                  <span className="text-2xl font-bold font-mono tabular-nums text-emerald-700">
                    0
                  </span>
                )}
                <span className="text-xs text-slate-500">SKUs bloqueantes hoy</span>
              </div>
              <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
                <span>Faltantes totales (todos los días)</span>
                {readiness.allBottleneckSkuIds.length > 0 ? (
                  <button
                    type="button"
                    onClick={() =>
                      openGroupSkusDrilldown(
                        'Todos los SKUs Faltantes en Picking',
                        'Artículos con stock insuficiente en picking considerando todas las sucursales con pedido abierto',
                        readiness.allBottleneckSkuIds,
                        'stockout'
                      )
                    }
                    className="font-mono tabular-nums font-semibold text-red-700 hover:underline cursor-pointer"
                  >
                    {readiness.allBottleneckSkuIds.length} SKUs
                  </button>
                ) : (
                  <span className="font-mono tabular-nums text-emerald-700">0 SKUs</span>
                )}
              </div>
            </div>
          </div>

          {/* View Mode Switcher: Por Jornada vs Ranking Mayor Picking / Limpieza y Barrido */}
          <div className="bg-white border border-slate-200 rounded-md p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-2.5 border-b border-slate-100">
              <div className="inline-flex items-center border border-slate-200 rounded-md overflow-hidden bg-slate-50 text-xs">
                <button
                  type="button"
                  onClick={() => setViewMode('jornada')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 font-medium transition-colors whitespace-nowrap ${
                    viewMode === 'jornada'
                      ? 'bg-sky-800 text-white'
                      : 'text-slate-700 hover:bg-white hover:text-slate-900'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>Por Jornada y Día ({readiness.allBranches.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('cleanup-ranking')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 font-medium transition-colors whitespace-nowrap ${
                    viewMode === 'cleanup-ranking'
                      ? 'bg-emerald-800 text-white'
                      : 'text-slate-700 hover:bg-white hover:text-slate-900'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    Mayor Picking · Limpiar Posiciones y Barrer Pendientes (
                    {readiness.recommendedCleanupBranchesCount} recomend.)
                  </span>
                </button>
              </div>

              {viewMode === 'cleanup-ranking' && (
                <div className="inline-flex items-center gap-1.5 text-xs">
                  <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <select
                    value={cleanupSortBy}
                    onChange={(e) => setCleanupSortBy(e.target.value as CleanupSortKey)}
                    aria-label="Ordenar ranking de limpieza"
                    className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-800 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700"
                  >
                    <option value="score">Orden: Mejor evaluación (Limpieza + Barrido)</option>
                    <option value="picking_skus">Orden: Más SKUs disponibles en picking</option>
                    <option value="picking_boxes">Orden: Más bultos disponibles en picking</option>
                    <option value="cleared_slots">Orden: Más posiciones de picking que limpia</option>
                    <option value="swept_skus">Orden: Más SKUs que barre de pendientes</option>
                  </select>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              {/* Jornada day selector */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
                  <Calendar className="w-3.5 h-3.5 text-slate-400" />
                  <span>Jornada:</span>
                </span>
                <div className="inline-flex items-center border border-slate-200 rounded-md overflow-hidden bg-slate-50">
                  {WEEK_DAYS.map((d) => {
                    const isSelected = readiness.referenceDay === d.key;
                    return (
                      <button
                        key={d.key}
                        type="button"
                        onClick={() => onChangeOperatingDay(d.key)}
                        className={`px-2.5 py-1.5 text-xs font-medium transition-colors ${
                          isSelected
                            ? 'bg-sky-800 text-white'
                            : 'text-slate-600 hover:bg-white hover:text-slate-900'
                        }`}
                      >
                        {d.key}
                      </button>
                    );
                  })}
                </div>
                {operatingDay === 'ALL' && (
                  <span className="text-[11px] text-slate-500">
                    (Ref. hoy: {readiness.referenceDay})
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onOpenZonesDays}
                  className="text-xs font-medium text-slate-600 hover:text-sky-800 hover:underline"
                >
                  Editar días por sucursal
                </button>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Exportar CSV</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-100">
              {/* Status filter */}
              <div className="inline-flex items-center border border-slate-200 rounded-md overflow-hidden bg-slate-50 text-xs">
                {(
                  [
                    { id: 'all', label: `Todas (${readiness.allBranches.length})` },
                    {
                      id: 'ready',
                      label: `Armables completas (${readiness.totalReadyBranches})`,
                    },
                    {
                      id: 'incomplete',
                      label: `Con faltantes (${
                        readiness.allBranches.length - readiness.totalReadyBranches
                      })`,
                    },
                  ] as Array<{ id: StatusFilter; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setStatusFilter(opt.id)}
                    className={`px-3 py-1.5 font-medium transition-colors ${
                      statusFilter === opt.id
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:bg-white hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {/* Zone filter */}
              <select
                value={zoneFilter}
                onChange={(e) => setZoneFilter(e.target.value)}
                aria-label="Filtrar por zona"
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700"
              >
                <option value="ALL">Todas las zonas</option>
                {branchGroups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
                <option value="UNASSIGNED">Sin zona</option>
              </select>

              {/* Search */}
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar por nro. de sucursal, nombre o localidad..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700"
                />
              </div>
            </div>
          </div>

          {viewMode === 'cleanup-ranking' ? (
            <section className="space-y-4">
              {/* 3-card Cleanup & Sweep Opportunity Summary */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="bg-white border border-slate-200 rounded-md p-4">
                  <div className="text-xs font-medium text-slate-500">
                    Sucursales Convenientes para Armar
                  </div>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="text-2xl font-bold font-mono tabular-nums text-emerald-700">
                      {readiness.recommendedCleanupBranchesCount}
                    </span>
                    <span className="text-xs text-slate-500">
                      / {readiness.allBranches.length} sucursales evaluadas
                    </span>
                  </div>
                  <div className="mt-1.5 text-[11px] text-slate-500">
                    Combinan cobertura completa en picking con limpieza de slots y barrido de pendientes.
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-md p-4">
                  <div className="text-xs font-medium text-slate-500">
                    SKUs con Posición de Picking Limpiable (→ 0)
                  </div>
                  <div className="mt-1 flex items-baseline gap-2">
                    {readiness.allClearablePickingSkuIds.length > 0 ? (
                      <button
                        type="button"
                        onClick={() =>
                          openGroupSkusDrilldown(
                            'SKUs cuyas Posiciones de Picking Quedan en 0',
                            'Artículos cuyo stock actual en picking se consume completo al armar alguna sucursal abierta',
                            readiness.allClearablePickingSkuIds,
                            'picking'
                          )
                        }
                        className="text-2xl font-bold font-mono tabular-nums text-sky-800 hover:underline underline-offset-4 cursor-pointer"
                      >
                        {readiness.allClearablePickingSkuIds.length}
                      </button>
                    ) : (
                      <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                        0
                      </span>
                    )}
                    <span className="text-xs text-slate-500">SKUs limpiables en picking</span>
                  </div>
                  <div className="mt-1.5 text-[11px] text-slate-500">
                    Al armar la sucursal se vacía su posición de picking y se libera espacio en cámara.
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-md p-4">
                  <div className="text-xs font-medium text-slate-500">
                    SKUs Barribles de Pedidos Pendientes
                  </div>
                  <div className="mt-1 flex items-baseline gap-2">
                    {readiness.allSweepablePendingSkuIds.length > 0 ? (
                      <button
                        type="button"
                        onClick={() =>
                          openGroupSkusDrilldown(
                            'SKUs Barribles Completamente de Pendientes',
                            'Artículos cuyo 100% de demanda pendiente se concentra en una sola sucursal cubierta en picking',
                            readiness.allSweepablePendingSkuIds,
                            'demand'
                          )
                        }
                        className="text-2xl font-bold font-mono tabular-nums text-emerald-700 hover:underline underline-offset-4 cursor-pointer"
                      >
                        {readiness.allSweepablePendingSkuIds.length}
                      </button>
                    ) : (
                      <span className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                        0
                      </span>
                    )}
                    <span className="text-xs text-slate-500">SKUs salen 100% de pendientes</span>
                  </div>
                  <div className="mt-1.5 text-[11px] text-slate-500">
                    Se eliminan de la cola de pendientes al preparar su sucursal.
                  </div>
                </div>
              </div>

              {/* Ranked Table */}
              <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 bg-emerald-50/60 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      Ranking de Sucursales por Volumen en Picking, Limpieza de Posiciones y Barrido de Pendientes
                    </h2>
                    <p className="text-xs text-slate-600">
                      Identificá qué sucursales concentran más SKUs/bultos en picking y evaluá si conviene armarlas para vaciar slots o barrer SKUs pendientes.
                    </p>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-slate-600">
                    {rankedCleanupBranches.length} sucursales
                  </span>
                </div>

                {rankedCleanupBranches.length === 0 ? (
                  <div className="px-4 py-6 text-xs text-slate-500 text-center">
                    Ninguna sucursal coincide con los filtros actuales.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                          <th className="py-2.5 pl-4 pr-2 w-10">#</th>
                          <th className="py-2.5 px-3">Sucursal / Jornada</th>
                          <th className="py-2.5 px-3 text-right">Disponibles en Picking</th>
                          <th className="py-2.5 px-3 text-right">Limpia Posiciones</th>
                          <th className="py-2.5 px-3 text-right">Barre Pendientes</th>
                          <th className="py-2.5 px-3">Evaluación ¿Conviene armar?</th>
                          <th className="py-2.5 pl-3 pr-4 text-right">Acción</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-xs">
                        {rankedCleanupBranches.map((b, idx) => (
                          <tr
                            key={b.branchKey}
                            className={
                              b.cleanupVerdict === 'muy_conveniente'
                                ? 'bg-emerald-50/35 hover:bg-emerald-50/65'
                                : 'bg-white hover:bg-slate-50/80'
                            }
                          >
                            <td className="py-3 pl-4 pr-2 font-mono tabular-nums text-slate-400 font-semibold align-middle">
                              {idx + 1}
                            </td>
                            <td className="py-3 px-3 align-middle">
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono tabular-nums font-semibold text-slate-900">
                                  #{b.branchCode}
                                </span>
                                <span className="font-semibold text-slate-900">
                                  {b.branchName}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-500 mt-0.5">
                                {b.zoneName} · {b.dayGroupLabel}
                              </div>
                            </td>

                            {/* Disponibles en Picking */}
                            <td className="py-3 px-3 text-right align-middle whitespace-nowrap">
                              <div className="font-mono tabular-nums font-semibold text-slate-900">
                                {formatBoxes(b.coveredBoxes)} b.{' '}
                                <span className="text-slate-400 font-normal">
                                  / {formatBoxes(b.totalBoxes)}
                                </span>
                              </div>
                              <div className="text-[11px] mt-0.5">
                                <button
                                  type="button"
                                  onClick={() => openBranchCleanupSkusDrilldown(b, 'covered')}
                                  className="font-mono tabular-nums font-medium text-sky-800 hover:underline cursor-pointer"
                                >
                                  {b.coveredSkuCount} SKUs
                                </button>
                                <span className="text-slate-400 font-mono tabular-nums">
                                  {' '}
                                  / {b.skuCount} ({b.skuCoveragePct}%)
                                </span>
                              </div>
                            </td>

                            {/* Limpia Posiciones */}
                            <td className="py-3 px-3 text-right align-middle whitespace-nowrap">
                              {b.pickingClearedSkuIds.length > 0 ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => openBranchCleanupSkusDrilldown(b, 'cleared')}
                                    className="font-mono tabular-nums font-semibold text-sky-900 hover:underline cursor-pointer"
                                  >
                                    {b.pickingClearedSlotsCount}{' '}
                                    {b.pickingClearedSlotsCount === 1 ? 'pos.' : 'pos.'} (
                                    {b.pickingClearedSkuIds.length} SKUs)
                                  </button>
                                  {b.permanentSlotReleaseSkuIds.length > 0 && (
                                    <div className="text-[11px] text-emerald-700 font-medium mt-0.5">
                                      {b.permanentSlotReleaseSkuIds.length} sin pulmón (libera slot)
                                    </div>
                                  )}
                                </>
                              ) : (
                                <span className="text-slate-400 font-mono tabular-nums">0 pos.</span>
                              )}
                            </td>

                            {/* Barre Pendientes */}
                            <td className="py-3 px-3 text-right align-middle whitespace-nowrap">
                              {b.sweptPendingSkuIds.length > 0 ? (
                                <button
                                  type="button"
                                  onClick={() => openBranchCleanupSkusDrilldown(b, 'swept')}
                                  className="font-mono tabular-nums font-semibold text-emerald-800 hover:underline cursor-pointer"
                                >
                                  {b.sweptPendingSkuIds.length} SKUs
                                </button>
                              ) : (
                                <span className="text-slate-400 font-mono tabular-nums">0 SKUs</span>
                              )}
                              <div className="text-[10px] text-slate-400 font-mono tabular-nums mt-0.5">
                                Score {b.cleanupScore}/100
                              </div>
                            </td>

                            {/* Evaluación */}
                            <td className="py-3 px-3 align-middle max-w-[300px]">
                              <div
                                className={`font-semibold ${
                                  b.cleanupVerdict === 'muy_conveniente'
                                    ? 'text-emerald-800'
                                    : b.cleanupVerdict === 'conveniente'
                                      ? 'text-sky-900'
                                      : b.cleanupVerdict === 'evaluar_parcial'
                                        ? 'text-amber-800'
                                        : 'text-slate-600'
                                }`}
                              >
                                {b.cleanupVerdictLabel}
                              </div>
                              <div className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                                {b.cleanupReason}
                              </div>
                            </td>

                            {/* Acción */}
                            <td className="py-3 pl-3 pr-4 text-right align-middle whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => onOpenPrepareBranchModal(b.branchKey)}
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                                  b.canAssembleComplete
                                    ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                                    : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-50'
                                }`}
                              >
                                <ClipboardCheck className="w-3.5 h-3.5 shrink-0" />
                                <span>Preparar</span>
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </section>
          ) : (
            <>
              {/* SECTION 1: JORNADA DE HOY (ALWAYS FIRST) */}
              <section className="bg-white border border-slate-200 rounded-md overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-sky-50/70 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Layers className="w-4 h-4 text-sky-800 shrink-0" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    1. Jornada de Hoy ({readiness.referenceDay})
                  </h2>
                  <p className="text-xs text-slate-600">
                    Sucursales con despacho asignado para {readiness.referenceDay}, priorizando las
                    que pueden armarse 100% completas ahora mismo.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs">
                <div className="font-mono tabular-nums">
                  <span
                    className={`font-semibold ${
                      readiness.todayGroup.readyCount > 0
                        ? 'text-emerald-700'
                        : 'text-slate-700'
                    }`}
                  >
                    {readiness.todayGroup.readyCount} armables
                  </span>
                  <span className="text-slate-400">
                    {' '}
                    / {readiness.todayGroup.totalBranchesCount} suc.
                  </span>
                </div>
                <div className="font-mono tabular-nums text-slate-700">
                  {formatBoxes(readiness.todayGroup.totalBoxes)} bultos
                </div>
                {readiness.todayGroup.uniqueSkuIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      openGroupSkusDrilldown(
                        `SKUs en Pedidos de la Jornada (${readiness.referenceDay})`,
                        `${readiness.todayGroup.totalBranchesCount} sucursales · ${formatBoxes(
                          readiness.todayGroup.totalBoxes
                        )} bultos`,
                        readiness.todayGroup.uniqueSkuIds,
                        'demand'
                      )
                    }
                    className="font-mono tabular-nums font-medium text-sky-800 hover:underline cursor-pointer"
                  >
                    {readiness.todayGroup.uniqueSkuIds.length} SKUs
                  </button>
                )}
                {readiness.todayGroup.missingSkuIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      openGroupSkusDrilldown(
                        `Faltantes en Picking · Jornada ${readiness.referenceDay}`,
                        'SKUs que impiden completar sucursales de hoy',
                        readiness.todayGroup.missingSkuIds,
                        'stockout'
                      )
                    }
                    className="font-mono tabular-nums font-semibold text-red-700 hover:underline cursor-pointer"
                  >
                    {readiness.todayGroup.missingSkuIds.length} SKUs faltantes
                  </button>
                )}
              </div>
            </div>

            {renderBranchTable(
              filteredTodayBranches,
              readiness.todayAllBranches.length === 0
                ? `No hay sucursales con pedidos abiertos asignadas a la jornada de ${readiness.referenceDay}.`
                : 'Ninguna sucursal de la jornada actual coincide con los filtros seleccionados.'
            )}
          </section>

          {/* SECTION 2: SIGUIENTES DÍAS (ORDERED CHRONOLOGICALLY) */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  2. Siguientes Días de Despacho
                </h2>
                <p className="text-xs text-slate-500">
                  Sucursales con pedidos abiertos correspondientes a jornadas posteriores a{' '}
                  {readiness.referenceDay}, ordenadas cronológicamente por próximo día de salida.
                </p>
              </div>
              <div className="text-xs text-slate-600 font-mono tabular-nums">
                {readiness.nextDaysReadyBranches.length} armables /{' '}
                {readiness.nextDaysAllBranches.length} suc. siguientes
              </div>
            </div>

            {filteredNextGroups.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-md px-4 py-6 text-xs text-slate-500 text-center">
                {readiness.nextDaysAllBranches.length === 0
                  ? 'No hay pedidos abiertos de sucursales correspondientes a días posteriores.'
                  : 'Ninguna sucursal de días siguientes coincide con los filtros seleccionados.'}
              </div>
            ) : (
              filteredNextGroups.map((group: BranchReadinessDayGroup) => (
                <section
                  key={`${group.dayOffset}-${group.dispatchDay || 'none'}`}
                  className="bg-white border border-slate-200 rounded-md overflow-hidden"
                >
                  <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Calendar className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wide">
                        {group.label}
                      </h3>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-xs">
                      <span className="font-mono tabular-nums">
                        <span
                          className={`font-semibold ${
                            group.readyCount > 0 ? 'text-emerald-700' : 'text-slate-700'
                          }`}
                        >
                          {group.readyCount} armables
                        </span>
                        <span className="text-slate-400">
                          {' '}
                          / {group.branches.length} suc.
                        </span>
                      </span>
                      <span className="font-mono tabular-nums text-slate-700">
                        {formatBoxes(
                          group.branches.reduce((sum, b) => sum + b.totalBoxes, 0)
                        )}{' '}
                        bultos
                      </span>
                      {group.uniqueSkuIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            openGroupSkusDrilldown(
                              `SKUs en Pedidos · ${group.label}`,
                              `${group.totalBranchesCount} sucursales · ${formatBoxes(
                                group.totalBoxes
                              )} bultos`,
                              group.uniqueSkuIds,
                              'demand'
                            )
                          }
                          className="font-mono tabular-nums font-medium text-sky-800 hover:underline cursor-pointer"
                        >
                          {group.uniqueSkuIds.length} SKUs
                        </button>
                      )}
                      {group.missingSkuIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            openGroupSkusDrilldown(
                              `Faltantes en Picking · ${group.label}`,
                              'SKUs que bloquean sucursales de esta jornada',
                              group.missingSkuIds,
                              'stockout'
                            )
                          }
                          className="font-mono tabular-nums font-semibold text-red-700 hover:underline cursor-pointer"
                        >
                          {group.missingSkuIds.length} faltantes
                        </button>
                      )}
                    </div>
                  </div>

                  {renderBranchTable(
                    group.branches,
                    `Sin sucursales para ${group.label}.`
                  )}
                </section>
              ))
            )}
          </div>
            </>
          )}
        </>
      )}
    </div>
  );
};
