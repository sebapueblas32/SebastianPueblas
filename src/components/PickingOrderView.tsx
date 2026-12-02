import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  PackageCheck,
  RotateCcw,
  Route,
  Scale,
  Search,
  Upload,
} from 'lucide-react';
import {
  SkuItem,
  StackabilityOverrideMap,
  StackabilityTier,
} from '../types/logistics';
import {
  DeviationSeverity,
  PICKING_AISLE_BANDS,
  PickingAisleCode,
  PickingOrderAuditResult,
  PickingSequenceRow,
  STACKABILITY_TIER_META,
  STACKABILITY_TIER_ORDER,
  exportPickingOrderAuditCsv,
} from '../engine/pickingStackability';
import { SkuDrilldownPayload } from './SkuDrilldownModal';

interface PickingOrderViewProps {
  audit: PickingOrderAuditResult;
  excludeAisle1OddN1N2: boolean;
  onToggleExcludeAisle1OddN1N2: (exclude: boolean) => void;
  overrides: StackabilityOverrideMap;
  onUpdateStackabilityOverride: (skuId: string, tier: StackabilityTier | null) => void;
  onResetStackabilityOverrides: () => void;
  onSelectSku: (skuId: string) => void;
  onEditPalletization: (sku: SkuItem) => void;
  onOpenLogisticsImport: () => void;
  onOpenStockImport: () => void;
  onOpenSkuList: (payload: SkuDrilldownPayload) => void;
}

type StatusFilter =
  | 'all'
  | 'deviations'
  | 'critical'
  | 'moderate'
  | 'ok'
  | 'missing_weight';

function formatKg(kg: number | null): string {
  if (kg === null) return '—';
  return `${kg.toFixed(1).replace('.', ',')} kg`;
}

export const PickingOrderView: React.FC<PickingOrderViewProps> = ({
  audit,
  excludeAisle1OddN1N2,
  onToggleExcludeAisle1OddN1N2,
  overrides,
  onUpdateStackabilityOverride,
  onResetStackabilityOverrides,
  onSelectSku,
  onEditPalletization,
  onOpenLogisticsImport,
  onOpenStockImport,
  onOpenSkuList,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [aisleFilter, setAisleFilter] = useState<PickingAisleCode | 'ALL'>('ALL');
  const [tierFilter, setTierFilter] = useState<StackabilityTier | 'ALL'>('ALL');
  const [onlyWithDemand, setOnlyWithDemand] = useState(false);

  const filteredRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return audit.rows.filter((row) => {
      if (aisleFilter !== 'ALL' && row.aisleCode !== aisleFilter) return false;
      if (tierFilter !== 'ALL' && row.tier !== tierFilter) return false;
      if (onlyWithDemand && row.orderedBoxes <= 0) return false;

      if (statusFilter === 'deviations' && row.severity === 'ok') return false;
      if (statusFilter === 'critical' && row.severity !== 'critical') return false;
      if (statusFilter === 'moderate' && row.severity !== 'moderate') return false;
      if (statusFilter === 'ok' && row.severity !== 'ok') return false;
      if (statusFilter === 'missing_weight' && row.boxWeightKg !== null) return false;

      if (!q) return true;
      return (
        row.sku.id.toLowerCase().includes(q) ||
        row.sku.name.toLowerCase().includes(q) ||
        row.slotCode.toLowerCase().includes(q) ||
        row.aisleLabel.toLowerCase().includes(q) ||
        row.sku.category.toLowerCase().includes(q) ||
        row.deviationTitle.toLowerCase().includes(q)
      );
    });
  }, [audit.rows, aisleFilter, tierFilter, onlyWithDemand, statusFilter, searchTerm]);

  const overrideCount = Object.keys(overrides).length;
  const totalDeviations = audit.criticalCount + audit.moderateCount;
  const weightCoveragePct =
    audit.totalPositions > 0
      ? Math.round((audit.withWeightCount / audit.totalPositions) * 100)
      : 0;

  const hasActiveFilters =
    searchTerm.trim() !== '' ||
    statusFilter !== 'all' ||
    aisleFilter !== 'ALL' ||
    tierFilter !== 'ALL' ||
    onlyWithDemand;

  const resetFilters = () => {
    setSearchTerm('');
    setStatusFilter('all');
    setAisleFilter('ALL');
    setTierFilter('ALL');
    setOnlyWithDemand(false);
  };

  const renderSeverityCell = (row: PickingSequenceRow) => {
    if (row.severity === 'critical') {
      return (
        <div className="space-y-0.5">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>Crítico · {row.deviationTitle}</span>
          </div>
          <p className="text-[11px] text-slate-600 leading-snug">{row.deviationDetail}</p>
          <div className="text-[11px] font-medium text-sky-800">{row.suggestedTarget}</div>
        </div>
      );
    }
    if (row.severity === 'moderate') {
      return (
        <div className="space-y-0.5">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>Moderado · {row.deviationTitle}</span>
          </div>
          <p className="text-[11px] text-slate-600 leading-snug">{row.deviationDetail}</p>
          <div className="text-[11px] font-medium text-sky-800">{row.suggestedTarget}</div>
        </div>
      );
    }
    return (
      <div className="inline-flex items-center gap-1.5 text-xs text-emerald-700">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>Correcto en tramo</span>
      </div>
    );
  };

  const getTierTextClass = (tier: StackabilityTier): string => {
    if (tier === 0) return 'text-blue-800';
    if (tier === 1) return 'text-sky-900';
    if (tier === 2) return 'text-teal-800';
    if (tier === 3) return 'text-amber-800';
    return 'text-red-700';
  };

  const getRowSurfaceClass = (severity: DeviationSeverity): string => {
    if (severity === 'critical') return 'bg-red-50/45 hover:bg-red-50/80';
    if (severity === 'moderate') return 'bg-amber-50/35 hover:bg-amber-50/70';
    return 'bg-white hover:bg-slate-50/80';
  };

  return (
    <div className="space-y-5">
      {/* Header & Summary KPI Strip */}
      <section className="bg-white border border-slate-200 rounded-md overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <Route className="w-4 h-4 text-sky-800 shrink-0" />
              <span>Auditoría de Orden de Picking y Apilabilidad</span>
            </h2>
            <p className="text-xs text-slate-600">
              Secuencia física de recorrido (Calle 3 · 47→1 → Calle 2 → Calle 1 → Calle 0 → Calle PAN · 1→31) evaluada de base pesada a producto frágil para detectar riesgo de aplastamiento.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenLogisticsImport}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5 text-slate-500" />
              <span>Cargar Pesos / Logística</span>
            </button>
            <button
              type="button"
              onClick={() => exportPickingOrderAuditCsv(filteredRows)}
              disabled={filteredRows.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-sky-800 rounded-md hover:bg-sky-900 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exportar Secuencia ({filteredRows.length})</span>
            </button>
          </div>
        </div>

        {/* Flat 4-column KPI strip separated by hairline borders */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
          <div className="px-5 py-3.5">
            <div className="text-xs text-slate-500">Posiciones en Picking</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-2xl font-semibold font-mono tabular-nums text-slate-900">
                {audit.totalPositions.toLocaleString('es-AR')}
              </span>
              <span className="text-xs text-slate-500 font-mono tabular-nums">
                · {audit.uniqueSkus} SKUs
              </span>
            </div>
            <div className="mt-1 text-[11px] text-slate-500 font-mono tabular-nums">
              {audit.withWeightCount} con peso ({weightCoveragePct}%) · {audit.missingWeightCount} estimados
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              setStatusFilter((prev) => (prev === 'critical' ? 'all' : 'critical'))
            }
            className={`px-5 py-3.5 text-left transition-colors ${
              statusFilter === 'critical' ? 'bg-red-50/70' : 'hover:bg-slate-50'
            }`}
          >
            <div className="text-xs text-slate-500">Desvíos Críticos (Aplastamiento)</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span
                className={`text-2xl font-semibold font-mono tabular-nums ${
                  audit.criticalCount > 0 ? 'text-red-700' : 'text-emerald-700'
                }`}
              >
                {audit.criticalCount.toLocaleString('es-AR')}
              </span>
              <span className="text-xs text-slate-500">
                {audit.criticalCount > 0 ? 'Clic para filtrar' : 'Sin riesgo crítico'}
              </span>
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Pesados al final o frágiles en C3/C2
            </div>
          </button>

          <button
            type="button"
            onClick={() =>
              setStatusFilter((prev) => (prev === 'moderate' ? 'all' : 'moderate'))
            }
            className={`px-5 py-3.5 text-left transition-colors ${
              statusFilter === 'moderate' ? 'bg-amber-50/70' : 'hover:bg-slate-50'
            }`}
          >
            <div className="text-xs text-slate-500">Desvíos Moderados</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span
                className={`text-2xl font-semibold font-mono tabular-nums ${
                  audit.moderateCount > 0 ? 'text-amber-700' : 'text-slate-900'
                }`}
              >
                {audit.moderateCount.toLocaleString('es-AR')}
              </span>
              <span className="text-xs text-slate-500">
                {audit.moderateCount > 0 ? 'Fuera de calle ideal' : 'Alineados'}
              </span>
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Total con desvío: {totalDeviations} posiciones
            </div>
          </button>

          <div className="px-5 py-3.5">
            <div className="text-xs text-slate-500">Conformidad de Layout</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span
                className={`text-2xl font-semibold font-mono tabular-nums ${
                  audit.compliancePct >= 85
                    ? 'text-emerald-700'
                    : audit.compliancePct >= 65
                      ? 'text-amber-700'
                      : 'text-red-700'
                }`}
              >
                {audit.compliancePct}%
              </span>
              <span className="text-xs text-slate-500 font-mono tabular-nums">
                ({audit.okCount}/{audit.totalPositions})
              </span>
            </div>
            <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
              <span>
                {overrideCount > 0
                  ? `${overrideCount} ajuste(s) manual(es)`
                  : 'Clasificación automática'}
              </span>
              {audit.allDeviationSkuIds.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    onOpenSkuList({
                      title: 'SKUs con Desvío de Apilabilidad en Picking',
                      subtitle: `${audit.criticalCount} críticos · ${audit.moderateCount} moderados en recorrido C3 → PAN`,
                      skuIds: audit.allDeviationSkuIds,
                      highlightMetric: 'picking',
                    })
                  }
                  className="text-sky-800 hover:underline font-medium"
                >
                  Ver listado
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Weight Missing Advisory (only shown if >30% lack real weight) */}
      {audit.totalPositions > 0 && audit.missingWeightCount > 0 && weightCoveragePct < 70 && (
        <div className="px-4 py-3 bg-slate-50 border border-slate-200 rounded-md flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-700">
          <div className="flex items-start gap-2">
            <Scale className="w-4 h-4 text-sky-800 shrink-0 mt-0.5" />
            <div>
              <span className="font-medium text-slate-900">
                {audit.missingWeightCount} de {audit.totalPositions} posiciones no tienen peso por bulto cargado.
              </span>{' '}
              Se clasifican usando rubro y camadas/pallet. Cargá el archivo de Datos Logísticos o ajustá el nivel manualmente en la tabla para mayor precisión.
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenLogisticsImport}
            className="text-sky-800 font-medium hover:underline whitespace-nowrap shrink-0"
          >
            Importar Datos Logísticos
          </button>
        </div>
      )}

      {/* Aisle-by-Aisle Walkthrough Profile (C3 → C2 → C1 → C0 → PAN) */}
      <section className="bg-white border border-slate-200 rounded-md overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-semibold text-slate-800">
            Perfil de Apilabilidad por Tramo del Recorrido (Inicio Base → Cierre Frágil)
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600">
            {STACKABILITY_TIER_ORDER.map((t) => (
              <span key={t} className="inline-flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-xs inline-block shrink-0"
                  style={{ backgroundColor: STACKABILITY_TIER_META[t].barColor }}
                />
                <span>{STACKABILITY_TIER_META[t].shortLabel}</span>
              </span>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
          {audit.aisleSummaries.map((summary) => {
            const isSelected = aisleFilter === summary.band.code;
            const total = summary.totalRows;
            const devTotal = summary.criticalCount + summary.moderateCount;
            return (
              <button
                key={summary.band.code}
                type="button"
                onClick={() =>
                  setAisleFilter((prev) =>
                    prev === summary.band.code ? 'ALL' : summary.band.code
                  )
                }
                className={`p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-700 ${
                  isSelected ? 'bg-sky-50/80' : 'hover:bg-slate-50'
                }`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900">
                    {summary.band.label}
                  </span>
                  <span className="text-[11px] font-mono tabular-nums text-slate-500">
                    {summary.band.routeHint}
                  </span>
                </div>
                <div className="mt-0.5 text-[11px] text-slate-500">
                  Ideal: {summary.band.idealLabel}
                </div>

                {/* Stacked composition bar */}
                <div className="mt-2.5 h-2.5 w-full bg-slate-100 rounded-xs overflow-hidden flex">
                  {total > 0 &&
                    STACKABILITY_TIER_ORDER.map((t) => {
                      const count = summary.tierCounts[t];
                      if (count === 0) return null;
                      const pct = (count / total) * 100;
                      return (
                        <div
                          key={t}
                          style={{
                            width: `${pct}%`,
                            backgroundColor: STACKABILITY_TIER_META[t].barColor,
                          }}
                          title={`${STACKABILITY_TIER_META[t].label}: ${count}`}
                        />
                      );
                    })}
                </div>

                <div className="mt-2.5 flex items-center justify-between text-xs font-mono tabular-nums">
                  <span className="text-slate-800 font-medium">{total} pos.</span>
                  <span className="text-slate-600">
                    Prom: {formatKg(summary.avgWeightKg)}
                  </span>
                </div>

                <div className="mt-1 text-[11px] font-mono tabular-nums">
                  {summary.criticalCount > 0 ? (
                    <span className="font-semibold text-red-700">
                      {summary.criticalCount} crít.
                      {summary.moderateCount > 0
                        ? ` · ${summary.moderateCount} mod.`
                        : ''}
                    </span>
                  ) : devTotal > 0 ? (
                    <span className="font-medium text-amber-800">
                      {summary.moderateCount} moderado(s)
                    </span>
                  ) : total > 0 ? (
                    <span className="text-emerald-700">Sin desvíos</span>
                  ) : (
                    <span className="text-slate-400">Sin posiciones</span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Main Sequence Table Section */}
      <section className="bg-white border border-slate-200 rounded-md overflow-hidden">
        {/* Filter Toolbar */}
        <div className="p-4 border-b border-slate-200 space-y-3">
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar SKU, descripción, posición (ej. 1-15-N1) o categoría..."
                className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-700"
              />
            </div>

            {/* Segmented Status Filter */}
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md">
              {(
                [
                  { id: 'all', label: `Todos (${audit.totalPositions})` },
                  { id: 'deviations', label: `Desvíos (${totalDeviations})` },
                  { id: 'critical', label: `Críticos (${audit.criticalCount})` },
                  { id: 'moderate', label: `Moderados (${audit.moderateCount})` },
                  { id: 'ok', label: `Correctos (${audit.okCount})` },
                  {
                    id: 'missing_weight',
                    label: `Sin peso (${audit.missingWeightCount})`,
                  },
                ] as Array<{ id: StatusFilter; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    statusFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <select
                value={aisleFilter}
                onChange={(e) =>
                  setAisleFilter(e.target.value as PickingAisleCode | 'ALL')
                }
                aria-label="Filtrar por calle"
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-800"
              >
                <option value="ALL">Todas las calles (C3 → PAN)</option>
                {PICKING_AISLE_BANDS.map((b) => (
                  <option key={b.code} value={b.code}>
                    {b.label} ({b.routeHint})
                  </option>
                ))}
              </select>

              <select
                value={String(tierFilter)}
                onChange={(e) => {
                  const val = e.target.value;
                  setTierFilter(
                    val === 'ALL' ? 'ALL' : (Number(val) as StackabilityTier)
                  );
                }}
                aria-label="Filtrar por nivel de apilabilidad"
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-800"
              >
                <option value="ALL">Todos los niveles de apilabilidad</option>
                <option value="0">En bandeja · Bandeja plástica</option>
                <option value="1">N1 · Base / Pesado</option>
                <option value="2">N2 · Apilable Medio</option>
                <option value="3">N3 · Liviano / Semi-frágil</option>
                <option value="4">N4 · Frágil / Tope de Pallet</option>
              </select>

              <label className="inline-flex items-center gap-1.5 text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={onlyWithDemand}
                  onChange={(e) => setOnlyWithDemand(e.target.checked)}
                  className="rounded border-slate-300 text-sky-800 focus:ring-sky-700"
                />
                <span>Solo con pedido hoy</span>
              </label>

              <label className="inline-flex items-center gap-1.5 text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={excludeAisle1OddN1N2}
                  onChange={(e) => onToggleExcludeAisle1OddN1N2(e.target.checked)}
                  className="rounded border-slate-300 text-sky-800 focus:ring-sky-700"
                />
                <span>Excluir C1 impar N1/N2</span>
              </label>
            </div>

            <div className="flex items-center gap-3 text-xs">
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="text-sky-800 hover:underline font-medium whitespace-nowrap"
                >
                  Limpiar filtros
                </button>
              )}
              {overrideCount > 0 && (
                <button
                  type="button"
                  onClick={onResetStackabilityOverrides}
                  className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 font-medium whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Restablecer {overrideCount} ajuste(s)</span>
                </button>
              )}
              <span className="font-mono tabular-nums text-slate-500">
                Mostrando {filteredRows.length} de {audit.totalPositions}
              </span>
            </div>
          </div>
        </div>

        {/* Empty State */}
        {audit.totalPositions === 0 ? (
          <div className="p-10 text-center space-y-3">
            <PackageCheck className="w-8 h-8 text-slate-400 mx-auto" />
            <div className="text-sm font-semibold text-slate-900">
              No hay posiciones de picking cargadas para auditar
            </div>
            <p className="text-xs text-slate-600 max-w-md mx-auto">
              Importá la foto de stock diario para listar cada artículo en picking en el orden exacto de recorrido (Calle 3 → Calle 2 → Calle 1 → Calle 0 → Calle PAN) y evaluar su apilabilidad.
            </p>
            <button
              type="button"
              onClick={onOpenStockImport}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-sky-800 rounded-md hover:bg-sky-900"
            >
              <PackageCheck className="w-3.5 h-3.5" />
              <span>Cargar Stock de Picking</span>
            </button>
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <div className="text-sm font-medium text-slate-800">
              Ninguna posición coincide con los filtros activos
            </div>
            <button
              type="button"
              onClick={resetFilters}
              className="text-xs text-sky-800 font-medium hover:underline"
            >
              Mostrar toda la secuencia de picking
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                  <th className="py-2.5 pl-4 pr-2 w-16 whitespace-nowrap">Orden</th>
                  <th className="py-2.5 px-3 w-36 whitespace-nowrap">Posición</th>
                  <th className="py-2.5 px-3 min-w-[240px]">Artículo en Picking</th>
                  <th className="py-2.5 px-3 w-36 whitespace-nowrap">Peso / Logística</th>
                  <th className="py-2.5 px-3 w-48 whitespace-nowrap">Apilabilidad</th>
                  <th className="py-2.5 px-3 w-28 text-right whitespace-nowrap">
                    Stock / Ped.
                  </th>
                  <th className="py-2.5 pl-3 pr-4 min-w-[270px]">
                    Diagnóstico y Sugerencia
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {filteredRows.map((row, index) => {
                  const prevRow = index > 0 ? filteredRows[index - 1] : null;
                  const showAisleSeparator =
                    aisleFilter === 'ALL' &&
                    (!prevRow || prevRow.aisleCode !== row.aisleCode);
                  const bandMeta = PICKING_AISLE_BANDS.find(
                    (b) => b.code === row.aisleCode
                  );

                  return (
                    <React.Fragment key={row.rowKey}>
                      {showAisleSeparator && (
                        <tr className="bg-slate-100/90 border-y border-slate-200">
                          <td
                            colSpan={7}
                            className="py-2 px-4 text-xs font-semibold text-slate-800"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span>
                                {row.aisleLabel}
                                {bandMeta ? ` · Recorrido ${bandMeta.routeHint}` : ''}
                              </span>
                              {bandMeta && (
                                <span className="text-[11px] font-normal text-slate-600">
                                  Tramo sugerido: {bandMeta.idealLabel}
                                </span>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}

                      <tr className={`transition-colors ${getRowSurfaceClass(row.severity)}`}>
                        {/* Sequence index */}
                        <td className="py-2.5 pl-4 pr-2 align-top font-mono tabular-nums">
                          <div className="font-semibold text-slate-900">
                            #{row.sequenceNumber}
                          </div>
                          {row.layoutRouteIndex !== null && (
                            <div className="text-[10px] text-slate-400">
                              L{String(row.layoutRouteIndex).padStart(3, '0')}
                            </div>
                          )}
                        </td>

                        {/* Slot Position */}
                        <td className="py-2.5 px-3 align-top">
                          <div className="font-mono font-semibold text-slate-900 whitespace-nowrap">
                            {row.slotCode}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {row.aisleLabel}
                            {row.isBlocked ? ' · Bloqueada' : ''}
                          </div>
                        </td>

                        {/* SKU details */}
                        <td className="py-2.5 px-3 align-top">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => onSelectSku(row.sku.id)}
                                className="font-medium text-slate-900 hover:text-sky-800 hover:underline text-left leading-snug"
                              >
                                <span className="font-mono font-semibold text-sky-900 mr-1.5">
                                  {row.sku.id}
                                </span>
                                <span>{row.sku.name}</span>
                              </button>
                              <div className="mt-0.5 text-[11px] text-slate-500 flex flex-wrap items-center gap-x-1.5">
                                <span>{row.sku.category}</span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono">ABC {row.sku.abc}</span>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => onSelectSku(row.sku.id)}
                              className="p-1 text-slate-400 hover:text-sky-800 shrink-0"
                              title="Abrir detalle del SKU"
                              aria-label={`Abrir detalle de ${row.sku.id}`}
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>

                        {/* Weight / Logistics */}
                        <td className="py-2.5 px-3 align-top font-mono tabular-nums">
                          {row.boxWeightKg !== null ? (
                            <div>
                              <div className="font-semibold text-slate-900">
                                {formatKg(row.boxWeightKg)}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                {row.layersPerPallet
                                  ? `${row.layersPerPallet} cam.`
                                  : `${row.sku.boxesPerPallet} b/pal`}
                                {row.boxVolumeDm3 ? ` · ${row.boxVolumeDm3} dm³` : ''}
                              </div>
                            </div>
                          ) : (
                            <div className="space-y-0.5">
                              <div className="text-slate-400">Sin peso</div>
                              <button
                                type="button"
                                onClick={() => onEditPalletization(row.sku)}
                                className="text-[11px] font-sans font-medium text-sky-800 hover:underline"
                              >
                                Cargar peso
                              </button>
                            </div>
                          )}
                        </td>

                        {/* Stackability Tier with inline override */}
                        <td className="py-2.5 px-3 align-top">
                          <select
                            value={row.isManualOverride ? String(row.tier) : 'auto'}
                            onChange={(e) => {
                              const val = e.target.value;
                              if (val === 'auto') {
                                onUpdateStackabilityOverride(row.sku.id, null);
                              } else {
                                onUpdateStackabilityOverride(
                                  row.sku.id,
                                  Number(val) as StackabilityTier
                                );
                              }
                            }}
                            aria-label={`Nivel de apilabilidad para ${row.sku.id}`}
                            className={`w-full max-w-[172px] px-2 py-1 text-xs font-medium bg-white border border-slate-300 rounded focus:outline-none focus:ring-2 focus:ring-sky-700 ${getTierTextClass(
                              row.tier
                            )}`}
                          >
                            <option value="auto">
                              Auto ({STACKABILITY_TIER_META[row.autoTier].shortLabel})
                            </option>
                            <option value="0">En bandeja · Muy buena apil.</option>
                            <option value="1">N1 · Base / Pesado</option>
                            <option value="2">N2 · Media</option>
                            <option value="3">N3 · Liviana</option>
                            <option value="4">N4 · Frágil / Tope</option>
                          </select>
                          <div className="mt-0.5 text-[11px] text-slate-500">
                            {row.tierBasisLabel}
                          </div>
                        </td>

                        {/* Picking stock & today's demand */}
                        <td className="py-2.5 px-3 align-top text-right font-mono tabular-nums whitespace-nowrap">
                          <div className="font-semibold text-slate-900">
                            {row.slotQty.toLocaleString('es-AR')} b.
                          </div>
                          <div
                            className={`text-[11px] ${
                              row.orderedBoxes > 0 ? 'text-sky-800 font-medium' : 'text-slate-400'
                            }`}
                          >
                            {row.orderedBoxes > 0
                              ? `${row.orderedBoxes.toLocaleString('es-AR')} ped.`
                              : '0 ped.'}
                          </div>
                        </td>

                        {/* Deviation diagnostic */}
                        <td className="py-2.5 pl-3 pr-4 align-top">
                          {renderSeverityCell(row)}
                        </td>
                      </tr>
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
