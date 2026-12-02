import React, { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowLeftRight,
  ArrowUpRight,
  BarChart3,
  CalendarRange,
  Download,
  ExternalLink,
  Minus,
  Search,
  TrendingUp,
  Upload,
  X,
} from 'lucide-react';
import {
  AbcClass,
  MonthlyDispatchSnapshot,
  SkuItem,
} from '../types/logistics';
import {
  buildCalendarMmaaMatrix,
  buildSkuHistoricalProfiles,
  CALENDAR_MONTHS_ES,
  compareTwoMmaaPeriods,
  exportMmaaComparisonCsv,
  exportSkuHistoryMatrixCsv,
  formatMonthHuman,
  formatMonthToMmaa,
  formatMonthWithMmaa,
  SkuHistoricalProfile,
  SkuHistoryPattern,
} from '../engine/monthlyHistoryAnalytics';
import { SkuDrilldownPayload } from './SkuDrilldownModal';

interface SkuHistoryTrendsPanelProps {
  snapshots: MonthlyDispatchSnapshot[];
  skus: SkuItem[];
  onSelectSku: (skuId: string) => void;
  onOpenSkuList: (payload: SkuDrilldownPayload) => void;
  onOpenHistoricalUpload: () => void;
}

type HistoryFilter =
  | 'all'
  | 'rising'
  | 'falling'
  | 'seasonal'
  | 'abc-changed'
  | 'has-yoy';

const PATTERN_TEXT_STYLE: Record<SkuHistoryPattern, string> = {
  rising: 'text-emerald-700 font-semibold',
  falling: 'text-red-700 font-semibold',
  seasonal: 'text-amber-700 font-semibold',
  stable: 'text-slate-700 font-medium',
  intermittent: 'text-sky-800 font-medium',
};

const ABC_TEXT_STYLE: Record<AbcClass, string> = {
  A: 'text-sky-900 font-semibold',
  B: 'text-slate-700 font-medium',
  C: 'text-amber-800 font-medium',
};

const MiniSparkline: React.FC<{ profile: SkuHistoricalProfile }> = ({ profile }) => {
  const maxVal = Math.max(1, ...profile.series.map((p) => p.dispatchedBoxes));
  const barW = Math.max(5, Math.min(14, Math.floor(110 / Math.max(1, profile.series.length)) - 2));
  const gap = 2;
  const width = Math.max(40, profile.series.length * (barW + gap));
  const height = 24;

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="inline-block align-middle overflow-visible"
      aria-label={`Serie histórica ${profile.skuId}`}
    >
      {profile.series.map((pt, idx) => {
        const h = pt.dispatchedBoxes > 0
          ? Math.max(3, Math.round((pt.dispatchedBoxes / maxVal) * (height - 2)))
          : 1;
        const x = idx * (barW + gap);
        const y = height - h;
        const isLast = idx === profile.series.length - 1;
        const fill = !pt.present
          ? '#e2e8f0'
          : isLast
            ? profile.pattern === 'rising'
              ? '#047857'
              : profile.pattern === 'falling'
                ? '#b91c1c'
                : '#075985'
            : '#94a3b8';
        return (
          <rect key={pt.month} x={x} y={y} width={barW} height={h} rx={1} fill={fill}>
            <title>
              {`${pt.mmaa} (${formatMonthHuman(pt.month)}): ${pt.dispatchedBoxes.toLocaleString(
                'es-AR'
              )} b.${pt.abc ? ` · ABC ${pt.abc}` : ''}`}
            </title>
          </rect>
        );
      })}
    </svg>
  );
};

export const SkuHistoryTrendsPanel: React.FC<SkuHistoryTrendsPanelProps> = ({
  snapshots,
  skus,
  onSelectSku,
  onOpenSkuList,
  onOpenHistoricalUpload,
}) => {
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const [search, setSearch] = useState('');
  const [selectedHistorySkuId, setSelectedHistorySkuId] = useState<string | null>(null);

  const skuCatalogSet = useMemo(
    () => new Set(skus.map((s) => s.id.toUpperCase())),
    [skus]
  );

  const { orderedSnapshotsAsc, profiles } = useMemo(
    () => buildSkuHistoricalProfiles(snapshots),
    [snapshots]
  );

  const kpis = useMemo(() => {
    const rising = profiles.filter((p) => p.pattern === 'rising');
    const falling = profiles.filter((p) => p.pattern === 'falling');
    const seasonal = profiles.filter((p) => p.pattern === 'seasonal');
    const yoy = profiles.filter((p) => p.yoyComparison !== null);
    const abcChanged = profiles.filter((p) => p.abcChangedOverTime);
    return { rising, falling, seasonal, yoy, abcChanged };
  }, [profiles]);

  const filteredProfiles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return profiles.filter((p) => {
      if (filter === 'rising' && p.pattern !== 'rising') return false;
      if (filter === 'falling' && p.pattern !== 'falling') return false;
      if (filter === 'seasonal' && p.pattern !== 'seasonal') return false;
      if (filter === 'abc-changed' && !p.abcChangedOverTime) return false;
      if (filter === 'has-yoy' && !p.yoyComparison) return false;
      if (q) {
        const hay = `${p.skuId} ${p.name} ${p.patternLabel} ${p.abcTrajectory}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [profiles, filter, search]);

  const selectedProfile = useMemo(() => {
    if (!selectedHistorySkuId) return null;
    return (
      profiles.find(
        (p) => p.skuId.toUpperCase() === selectedHistorySkuId.toUpperCase()
      ) || null
    );
  }, [profiles, selectedHistorySkuId]);

  const openProfileBucketModal = (
    title: string,
    subtitle: string,
    list: SkuHistoricalProfile[]
  ) => {
    onOpenSkuList({
      title,
      subtitle,
      skuIds: list.map((p) => p.skuId),
      highlightMetric: 'demand',
      extraItems: list.map((p) => ({
        id: p.skuId,
        name: p.name,
        abc: p.latestAbc,
        demandBoxes: p.avgMonthlyBoxes,
        note: `${p.patternLabel} · Prom: ${p.avgMonthlyBoxes.toLocaleString('es-AR')} b./mes · ABC ${p.abcTrajectory}${
          p.yoyComparison?.deltaPct !== null && p.yoyComparison?.deltaPct !== undefined
            ? ` · YoY ${p.yoyComparison.currentMmaa}/${p.yoyComparison.priorYearMmaa}: ${
                p.yoyComparison.deltaPct > 0 ? '+' : ''
              }${p.yoyComparison.deltaPct}%`
            : ''
        }`,
      })),
    });
  };

  const rangeLabel =
    orderedSnapshotsAsc.length > 0
      ? `${formatMonthToMmaa(orderedSnapshotsAsc[0].month)} → ${formatMonthToMmaa(
          orderedSnapshotsAsc[orderedSnapshotsAsc.length - 1].month
        )}`
      : '-';

  return (
    <div className="space-y-4">
      {orderedSnapshotsAsc.length < 2 && (
        <div className="p-3.5 bg-sky-50 border border-sky-200 rounded-md flex flex-wrap items-center justify-between gap-3 text-xs text-sky-950">
          <div>
            <div className="font-semibold">
              Cargá consolidados de meses anteriores para activar tendencias multi-mes y patrones MMAA
            </div>
            <div className="text-sky-900/90 mt-0.5">
              Actualmente tenés {orderedSnapshotsAsc.length} mes cargado. Con 2 o más meses el sistema calcula pendiente de tendencia, volatilidad estacional, evolución ABC y comparativa interanual MMAA.
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenHistoricalUpload}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-sky-800 rounded hover:bg-sky-900 whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Cargar Meses Anteriores</span>
          </button>
        </div>
      )}

      {/* Historical KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-md p-3.5">
          <div className="text-xs text-slate-500">Archivo Histórico (MMAA)</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl font-bold font-mono tabular-nums text-slate-900">
              {orderedSnapshotsAsc.length} {orderedSnapshotsAsc.length === 1 ? 'mes' : 'meses'}
            </span>
            <span className="text-xs font-mono text-slate-500">{rangeLabel}</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-600">
            <button
              type="button"
              onClick={() =>
                openProfileBucketModal(
                  `Catálogo Histórico Completo (${rangeLabel})`,
                  `${profiles.length} SKUs registrados en ${orderedSnapshotsAsc.length} meses consolidados`,
                  profiles
                )
              }
              className="font-mono tabular-nums font-semibold text-sky-800 hover:underline cursor-pointer"
            >
              {profiles.length} SKUs
            </button>{' '}
            con serie registrada
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-md p-3.5">
          <div className="text-xs text-slate-500">Tendencia: Alza Sostenida</div>
          <button
            type="button"
            onClick={() => {
              setFilter('rising');
              if (kpis.rising.length > 0) {
                openProfileBucketModal(
                  'SKUs con Alza Sostenida (Histórico Mensual)',
                  'Pendiente mensual promedio ≥ +8%/mes a lo largo de los períodos cargados',
                  kpis.rising
                );
              }
            }}
            className="mt-1 text-xl font-bold font-mono tabular-nums text-emerald-700 hover:text-emerald-900 hover:underline underline-offset-4 cursor-pointer block"
          >
            {kpis.rising.length} SKUs
          </button>
          <div className="mt-1 text-[11px] text-slate-500">
            Crecimiento continuo ≥ +8%/mes
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-md p-3.5">
          <div className="text-xs text-slate-500">Tendencia: Caída Sostenida</div>
          <button
            type="button"
            onClick={() => {
              setFilter('falling');
              if (kpis.falling.length > 0) {
                openProfileBucketModal(
                  'SKUs con Caída Sostenida (Histórico Mensual)',
                  'Pendiente mensual promedio ≤ -8%/mes — evaluar reducción de picking o reclasificación',
                  kpis.falling
                );
              }
            }}
            className="mt-1 text-xl font-bold font-mono tabular-nums text-red-700 hover:text-red-900 hover:underline underline-offset-4 cursor-pointer block"
          >
            {kpis.falling.length} SKUs
          </button>
          <div className="mt-1 text-[11px] text-slate-500">
            Contracción continua ≤ -8%/mes
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-md p-3.5">
          <div className="text-xs text-slate-500">Estacionales / Cambio ABC</div>
          <div className="mt-1 flex items-baseline gap-3">
            <button
              type="button"
              onClick={() => {
                setFilter('seasonal');
                if (kpis.seasonal.length > 0) {
                  openProfileBucketModal(
                    'SKUs con Patrón Estacional o Volátil (CV ≥ 30%)',
                    'Artículos con picos y valles pronunciados entre meses',
                    kpis.seasonal
                  );
                }
              }}
              className="text-xl font-bold font-mono tabular-nums text-amber-700 hover:underline underline-offset-4 cursor-pointer"
            >
              {kpis.seasonal.length}
            </button>
            <span className="text-xs text-slate-400">estac.</span>
            <button
              type="button"
              onClick={() => {
                setFilter('abc-changed');
                if (kpis.abcChanged.length > 0) {
                  openProfileBucketModal(
                    'SKUs que Cambiaron de Clase ABC en el Histórico',
                    'Artículos cuya rotación histórica modificó su clasificación Pareto',
                    kpis.abcChanged
                  );
                }
              }}
              className="text-xs font-mono tabular-nums font-semibold text-sky-800 hover:underline cursor-pointer"
            >
              {kpis.abcChanged.length} cambian ABC
            </button>
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {kpis.yoy.length > 0 ? (
              <button
                type="button"
                onClick={() => setFilter('has-yoy')}
                className="font-mono tabular-nums text-sky-800 hover:underline cursor-pointer"
              >
                {kpis.yoy.length} SKUs con interanual MMAA
              </button>
            ) : (
              'Cargá el mismo mes de 2 años para ver interanual'
            )}
          </div>
        </div>
      </div>

      {/* Interactive Selected SKU Longitudinal Detail Panel */}
      {selectedProfile && (
        <div className="bg-white border border-sky-200 rounded-md p-4 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-mono font-semibold text-sky-900">
                  {selectedProfile.skuId}
                </span>
                <span className="text-sm font-semibold text-slate-900">
                  {selectedProfile.name}
                </span>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span className={PATTERN_TEXT_STYLE[selectedProfile.pattern]}>
                  {selectedProfile.patternLabel}
                </span>
              </div>
              <div className="text-xs text-slate-600 mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums">
                <span>
                  Prom: <strong>{selectedProfile.avgMonthlyBoxes.toLocaleString('es-AR')} b./mes</strong>
                </span>
                <span>
                  Pico: <strong>{selectedProfile.peakPoint.mmaa}</strong> (
                  {selectedProfile.peakPoint.boxes.toLocaleString('es-AR')} b.)
                </span>
                <span>
                  Mínimo: <strong>{selectedProfile.troughPoint.mmaa}</strong> (
                  {selectedProfile.troughPoint.boxes.toLocaleString('es-AR')} b.)
                </span>
                <span>
                  ABC: <strong>{selectedProfile.abcTrajectory}</strong>
                </span>
                {selectedProfile.strongestCalendarMonth && (
                  <span>
                    Mes más fuerte:{' '}
                    <strong>
                      {CALENDAR_MONTHS_ES[selectedProfile.strongestCalendarMonth - 1]?.name}
                    </strong>
                  </span>
                )}
                {selectedProfile.yoyComparison && (
                  <span
                    className={
                      selectedProfile.yoyComparison.deltaBoxes >= 0
                        ? 'text-emerald-700 font-semibold'
                        : 'text-red-700 font-semibold'
                    }
                  >
                    YoY {selectedProfile.yoyComparison.currentMmaa} vs{' '}
                    {selectedProfile.yoyComparison.priorYearMmaa}:{' '}
                    {selectedProfile.yoyComparison.deltaPct !== null
                      ? `${selectedProfile.yoyComparison.deltaPct > 0 ? '+' : ''}${
                          selectedProfile.yoyComparison.deltaPct
                        }%`
                      : 'N/A'}
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {skuCatalogSet.has(selectedProfile.skuId.toUpperCase()) && (
                <button
                  type="button"
                  onClick={() => onSelectSku(selectedProfile.skuId)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-sky-900 bg-sky-50 border border-sky-200 rounded hover:bg-sky-100"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Abrir Ficha SKU</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedHistorySkuId(null)}
                aria-label="Cerrar detalle histórico del artículo"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Column Bar Chart across all loaded MMAA periods */}
          <div className="overflow-x-auto pb-1">
            <div className="flex items-end gap-2 min-w-max h-40 pt-5 px-2 bg-slate-50/70 border border-slate-100 rounded">
              {(() => {
                const maxBoxes = Math.max(
                  1,
                  ...selectedProfile.series.map((p) => p.dispatchedBoxes)
                );
                return selectedProfile.series.map((pt) => {
                  const pctHeight = Math.round((pt.dispatchedBoxes / maxBoxes) * 100);
                  return (
                    <div
                      key={pt.month}
                      className="flex flex-col items-center justify-end w-14 h-full gap-1"
                    >
                      <span className="text-[10px] font-mono tabular-nums text-slate-700 font-semibold">
                        {pt.dispatchedBoxes > 0
                          ? pt.dispatchedBoxes.toLocaleString('es-AR')
                          : '0'}
                      </span>
                      <div className="w-8 flex-1 flex items-end">
                        <div
                          className={`w-full rounded-t-xs transition-all ${
                            !pt.present
                              ? 'bg-slate-200'
                              : pt.month === selectedProfile.peakPoint.month
                                ? 'bg-sky-800'
                                : 'bg-sky-600/80'
                          }`}
                          style={{ height: `${Math.max(pt.dispatchedBoxes > 0 ? 8 : 2, pctHeight)}%` }}
                          title={`${formatMonthWithMmaa(pt.month)} · ${pt.dispatchedBoxes.toLocaleString(
                            'es-AR'
                          )} b. despachados${pt.abc ? ` · Clase ${pt.abc}` : ''}`}
                        />
                      </div>
                      <div className="text-center leading-tight pb-1">
                        <div className="text-[11px] font-mono font-semibold text-slate-800">
                          {pt.mmaa}
                        </div>
                        <div className="text-[10px] text-slate-500 font-mono">
                          {pt.abc ? `ABC ${pt.abc}` : '—'}
                        </div>
                      </div>
                    </div>
                  );
                });
              })()}
            </div>
          </div>
        </div>
      )}

      {/* Main Historical SKU Table */}
      <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: `Todos (${profiles.length})` },
                { id: 'rising', label: `Alza sostenida (${kpis.rising.length})` },
                { id: 'falling', label: `Caída sostenida (${kpis.falling.length})` },
                { id: 'seasonal', label: `Estacional (${kpis.seasonal.length})` },
                { id: 'abc-changed', label: `Cambian ABC (${kpis.abcChanged.length})` },
                { id: 'has-yoy', label: `Interanual MMAA (${kpis.yoy.length})` },
              ] as Array<{ id: HistoryFilter; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilter(opt.id)}
                className={`px-2.5 py-1 text-xs rounded border whitespace-nowrap ${
                  filter === opt.id
                    ? 'bg-sky-50 border-sky-300 text-sky-900 font-semibold'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar SKU o descripción..."
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded text-slate-900 placeholder:text-slate-400"
              />
            </div>
            <button
              type="button"
              onClick={() => exportSkuHistoryMatrixCsv(filteredProfiles, orderedSnapshotsAsc)}
              disabled={filteredProfiles.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exportar Histórico (.csv)</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                <th className="py-2.5 px-3">Artículo</th>
                <th className="py-2.5 px-3">Serie MMAA</th>
                <th className="py-2.5 px-3 text-right">Prom./Mes</th>
                <th className="py-2.5 px-3 text-right">
                  Último ({orderedSnapshotsAsc[orderedSnapshotsAsc.length - 1]
                    ? formatMonthToMmaa(
                        orderedSnapshotsAsc[orderedSnapshotsAsc.length - 1].month
                      )
                    : '-'})
                </th>
                <th className="py-2.5 px-3">Tendencia Multi-Mes</th>
                <th className="py-2.5 px-3 text-right">Interanual MMAA</th>
                <th className="py-2.5 px-3 text-center">Evolución ABC</th>
                <th className="py-2.5 px-3 text-right">Mes Pico</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredProfiles.slice(0, 150).map((p) => {
                const isSelected =
                  selectedHistorySkuId?.toUpperCase() === p.skuId.toUpperCase();
                return (
                  <tr
                    key={p.skuId}
                    onClick={() => setSelectedHistorySkuId(p.skuId)}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-sky-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-slate-500">{p.skuId}</span>
                        <span className="font-medium text-slate-900 max-w-[260px] truncate">
                          {p.name}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                        Presente {p.monthsPresent}/{p.totalMonthsLoaded} meses · CV {p.cvPct}%
                      </div>
                    </td>

                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <MiniSparkline profile={p} />
                    </td>

                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {p.avgMonthlyBoxes.toLocaleString('es-AR')} b.
                    </td>

                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      <div className="font-semibold text-slate-900">
                        {p.latestBoxes.toLocaleString('es-AR')} b.
                      </div>
                      {p.momDeltaPct !== null && (
                        <div
                          className={`text-[11px] ${
                            p.momDeltaPct >= 10
                              ? 'text-emerald-700'
                              : p.momDeltaPct <= -10
                                ? 'text-red-700'
                                : 'text-slate-500'
                          }`}
                        >
                          {p.momDeltaPct > 0 ? `+${p.momDeltaPct}%` : `${p.momDeltaPct}%`} MoM
                        </div>
                      )}
                    </td>

                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <div className={PATTERN_TEXT_STYLE[p.pattern]}>{p.patternLabel}</div>
                      {p.slopePctPerMonth !== null && (
                        <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                          {p.slopePctPerMonth > 0 ? '+' : ''}
                          {p.slopePctPerMonth}% / mes
                        </div>
                      )}
                    </td>

                    <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {p.yoyComparison ? (
                        <div>
                          <div
                            className={`font-semibold ${
                              p.yoyComparison.deltaBoxes >= 0
                                ? 'text-emerald-700'
                                : 'text-red-700'
                            }`}
                          >
                            {p.yoyComparison.deltaPct !== null
                              ? `${p.yoyComparison.deltaPct > 0 ? '+' : ''}${
                                  p.yoyComparison.deltaPct
                                }%`
                              : 'Nuevo'}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            {p.yoyComparison.currentMmaa} vs {p.yoyComparison.priorYearMmaa}
                          </div>
                        </div>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>

                    <td className="py-2.5 px-3 text-center font-mono whitespace-nowrap">
                      <span className={ABC_TEXT_STYLE[p.latestAbc]}>
                        {p.abcTrajectory}
                      </span>
                    </td>

                    <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      <div className="font-semibold text-slate-800">{p.peakPoint.mmaa}</div>
                      <div className="text-[11px] text-slate-500">
                        {p.peakPoint.boxes.toLocaleString('es-AR')} b.
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredProfiles.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-500">
                    No hay artículos que coincidan con el filtro histórico seleccionado.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          {filteredProfiles.length > 150 && (
            <div className="px-4 py-2.5 border-t border-slate-100 bg-slate-50 text-xs text-slate-600 flex items-center justify-between">
              <span>
                Mostrando los primeros 150 de {filteredProfiles.length} artículos ordenados por volumen histórico total.
              </span>
              <button
                type="button"
                onClick={() => exportSkuHistoryMatrixCsv(filteredProfiles, orderedSnapshotsAsc)}
                className="text-sky-800 font-medium hover:underline cursor-pointer"
              >
                Exportar los {filteredProfiles.length} SKUs a CSV
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// MMAA PATTERNS & PERIOD-TO-PERIOD COMPARATOR PANEL
// ============================================================================

interface MmaaPatternsPanelProps {
  snapshots: MonthlyDispatchSnapshot[];
  skus: SkuItem[];
  onSelectSku: (skuId: string) => void;
  onOpenSkuList: (payload: SkuDrilldownPayload) => void;
  onOpenHistoricalUpload: () => void;
}

type DiffFilter =
  | 'all'
  | 'growing'
  | 'declining'
  | 'only-compare'
  | 'only-base'
  | 'abc-changed';

export const MmaaPatternsPanel: React.FC<MmaaPatternsPanelProps> = ({
  snapshots,
  skus,
  onSelectSku,
  onOpenSkuList,
  onOpenHistoricalUpload,
}) => {
  const orderedDesc = useMemo(
    () => [...snapshots].sort((a, b) => b.month.localeCompare(a.month)),
    [snapshots]
  );

  // Pick smart defaults: compare latest month against same month prior year if available, else second latest
  const defaultCompareId = orderedDesc[0]?.id || '';
  const defaultBaseId = useMemo(() => {
    if (orderedDesc.length < 2) return orderedDesc[0]?.id || '';
    const latest = orderedDesc[0];
    const latestYear = Number(latest.month.slice(0, 4));
    const latestMm = latest.month.slice(5, 7);
    const sameMonthLastYear = orderedDesc.find(
      (s) => s.month === `${latestYear - 1}-${latestMm}`
    );
    return sameMonthLastYear?.id || orderedDesc[1].id;
  }, [orderedDesc]);

  const [baseId, setBaseId] = useState<string>(defaultBaseId);
  const [compareId, setCompareId] = useState<string>(defaultCompareId);
  const [diffFilter, setDiffFilter] = useState<DiffFilter>('all');
  const [diffSearch, setDiffSearch] = useState('');

  // Seasonal MM x AA matrix filters
  const [matrixZone, setMatrixZone] = useState<string>('ALL');
  const [matrixSkuId, setMatrixSkuId] = useState<string>('');

  const skuCatalogSet = useMemo(
    () => new Set(skus.map((s) => s.id.toUpperCase())),
    [skus]
  );

  const resolvedCompare =
    orderedDesc.find((s) => s.id === compareId) || orderedDesc[0] || null;
  const resolvedBase =
    orderedDesc.find((s) => s.id === baseId) ||
    orderedDesc.find((s) => s.id !== resolvedCompare?.id) ||
    orderedDesc[0] ||
    null;

  const comparison = useMemo(() => {
    if (!resolvedBase || !resolvedCompare || orderedDesc.length < 2) return null;
    return compareTwoMmaaPeriods(resolvedBase, resolvedCompare);
  }, [resolvedBase, resolvedCompare, orderedDesc.length]);

  const filteredDiffs = useMemo(() => {
    if (!comparison) return [];
    const q = diffSearch.trim().toLowerCase();
    return comparison.skuDiffs.filter((row) => {
      if (diffFilter === 'growing' && !(row.deltaPct !== null && row.deltaPct >= 10)) {
        return false;
      }
      if (diffFilter === 'declining' && !(row.deltaPct !== null && row.deltaPct <= -10)) {
        return false;
      }
      if (diffFilter === 'only-compare' && row.status !== 'only-compare') return false;
      if (diffFilter === 'only-base' && row.status !== 'only-base') return false;
      if (
        diffFilter === 'abc-changed' &&
        !(row.baseAbc && row.compareAbc && row.baseAbc !== row.compareAbc)
      ) {
        return false;
      }
      if (q && !row.skuId.toLowerCase().includes(q) && !row.name.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [comparison, diffFilter, diffSearch]);

  const allHistoricalSkuOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const snap of orderedDesc) {
      for (const r of snap.skuRecords) {
        if (!map.has(r.skuId.toUpperCase())) {
          map.set(r.skuId.toUpperCase(), `${r.skuId} — ${r.name}`);
        }
      }
    }
    return Array.from(map.entries())
      .map(([key, label]) => ({ id: key, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [orderedDesc]);

  const calendarMatrix = useMemo(
    () =>
      buildCalendarMmaaMatrix(orderedDesc, {
        zoneId: matrixZone,
        skuId: matrixSkuId || undefined,
      }),
    [orderedDesc, matrixZone, matrixSkuId]
  );

  // Detect available YoY MMAA pairs (same calendar month across 2 years)
  const yoyPairs = useMemo(() => {
    const pairs: Array<{ base: MonthlyDispatchSnapshot; compare: MonthlyDispatchSnapshot }> =
      [];
    for (const s of orderedDesc) {
      const yr = Number(s.month.slice(0, 4));
      const mm = s.month.slice(5, 7);
      const prev = orderedDesc.find((p) => p.month === `${yr - 1}-${mm}`);
      if (prev) pairs.push({ base: prev, compare: s });
    }
    return pairs;
  }, [orderedDesc]);

  return (
    <div className="space-y-5">
      {/* 1. Calendar Seasonal Matrix MM x AA */}
      <section className="bg-white border border-slate-200 rounded-md overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <CalendarRange className="w-4 h-4 text-sky-800" />
              <span>Matriz Estacional de Patrones MMAA (Mes × Año)</span>
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              Compara el comportamiento de cada mes calendario entre distintos años (Índice 100 = promedio mensual; ≥115 temporada alta, ≤85 baja).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={matrixZone}
              onChange={(e) => setMatrixZone(e.target.value)}
              aria-label="Filtrar matriz MMAA por zona"
              className="px-2.5 py-1.5 border border-slate-300 rounded bg-white text-slate-800"
            >
              <option value="ALL">Todas las zonas</option>
              <option value="G1">Bahía</option>
              <option value="G2">Comodoro</option>
              <option value="G3">Valle</option>
              <option value="G4">Zona</option>
            </select>

            <select
              value={matrixSkuId}
              onChange={(e) => setMatrixSkuId(e.target.value)}
              aria-label="Filtrar matriz MMAA por SKU"
              className="px-2.5 py-1.5 border border-slate-300 rounded bg-white text-slate-800 max-w-[260px]"
            >
              <option value="">Depósito completo (todos los SKUs)</option>
              {allHistoricalSkuOptions.slice(0, 400).map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                <th className="py-2.5 px-3">Mes (MM)</th>
                {calendarMatrix.years.map((yr) => (
                  <th key={yr} className="py-2.5 px-3 text-right font-mono">
                    {yr} (MM{String(yr).slice(-2)})
                  </th>
                ))}
                <th className="py-2.5 px-3 text-right">Prom. Mes</th>
                <th className="py-2.5 px-3 text-right">Índice Estacional</th>
                <th className="py-2.5 px-3 text-right">Var. Interanual</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {calendarMatrix.rows.map((row) => {
                const hasAnyData = row.avgBoxes !== null;
                return (
                  <tr
                    key={row.monthCode}
                    className={hasAnyData ? 'hover:bg-slate-50' : 'text-slate-400 bg-slate-50/30'}
                  >
                    <td className="py-2 px-3 font-medium whitespace-nowrap">
                      <span className="font-mono text-slate-500 mr-2">{row.monthCode}</span>
                      <span className={hasAnyData ? 'text-slate-900' : 'text-slate-400'}>
                        {row.monthName}
                      </span>
                    </td>
                    {calendarMatrix.years.map((yr) => {
                      const cell = row.cellsByYear[yr];
                      return (
                        <td
                          key={yr}
                          className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap"
                        >
                          {cell ? (
                            <div>
                              <span className="font-semibold text-slate-900">
                                {cell.boxes.toLocaleString('es-AR')} b.
                              </span>
                              <span className="text-[10px] text-slate-400 ml-1.5">
                                ({cell.mmaa})
                              </span>
                            </div>
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </td>
                      );
                    })}
                    <td className="py-2 px-3 text-right font-mono tabular-nums">
                      {row.avgBoxes !== null
                        ? `${row.avgBoxes.toLocaleString('es-AR')} b.`
                        : '—'}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">
                      {row.seasonalIndex !== null ? (
                        <span
                          className={`font-semibold ${
                            row.seasonalIndex >= 115
                              ? 'text-emerald-700'
                              : row.seasonalIndex <= 85
                                ? 'text-amber-700'
                                : 'text-slate-700'
                          }`}
                        >
                          {row.seasonalIndex}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">
                      {row.latestYoyPct !== null ? (
                        <span
                          className={`font-semibold ${
                            row.latestYoyPct >= 0 ? 'text-emerald-700' : 'text-red-700'
                          }`}
                        >
                          {row.latestYoyPct > 0 ? `+${row.latestYoyPct}%` : `${row.latestYoyPct}%`}
                        </span>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* 2. Direct MMAA A vs MMAA B Comparator */}
      {orderedDesc.length < 2 || !comparison ? (
        <div className="bg-white border border-slate-200 rounded-md p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-slate-900">
              Comparador Directo entre Períodos MMAA
            </h3>
            <p className="text-xs text-slate-600">
              Necesitás al menos 2 consolidados mensuales cargados (por ejemplo,{' '}
              <span className="font-mono">1026</span> vs <span className="font-mono">1126</span> o{' '}
              <span className="font-mono">1125</span> vs <span className="font-mono">1126</span>) para comparar variaciones por SKU, zona y ABC.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenHistoricalUpload}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-sky-800 rounded hover:bg-sky-900 whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Cargar Meses Anteriores</span>
          </button>
        </div>
      ) : (
        <section className="space-y-4">
          {/* Period Selector Bar */}
          <div className="bg-white border border-slate-200 rounded-md p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-slate-900">Comparar MMAA:</span>
                <select
                  value={resolvedBase?.id || ''}
                  onChange={(e) => setBaseId(e.target.value)}
                  aria-label="Período base MMAA"
                  className="px-2.5 py-1.5 border border-slate-300 rounded font-mono bg-white text-slate-900"
                >
                  {orderedDesc.map((s) => (
                    <option key={s.id} value={s.id}>
                      {formatMonthWithMmaa(s.month)} ({s.totalDispatchedBoxes.toLocaleString('es-AR')} b.)
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => {
                    const prevB = resolvedBase?.id || '';
                    const prevC = resolvedCompare?.id || '';
                    setBaseId(prevC);
                    setCompareId(prevB);
                  }}
                  title="Invertir períodos comparados"
                  className="p-1.5 border border-slate-200 rounded text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                </button>

                <select
                  value={resolvedCompare?.id || ''}
                  onChange={(e) => setCompareId(e.target.value)}
                  aria-label="Período comparado MMAA"
                  className="px-2.5 py-1.5 border border-slate-300 rounded font-mono bg-white text-slate-900"
                >
                  {orderedDesc.map((s) => (
                    <option key={s.id} value={s.id}>
                      {formatMonthWithMmaa(s.month)} ({s.totalDispatchedBoxes.toLocaleString('es-AR')} b.)
                    </option>
                  ))}
                </select>

                {comparison.isSameCalendarMonthYoy && (
                  <span className="text-xs font-medium text-emerald-700">
                    Comparativa Interanual (mismo mes)
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => exportMmaaComparisonCsv(comparison)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Exportar Comparativa ({comparison.baseMmaa} vs {comparison.compareMmaa})</span>
              </button>
            </div>

            {/* Quick YoY MMAA buttons if pairs exist */}
            {yoyPairs.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 text-xs">
                <span className="text-slate-500">Atajos interanuales detectados:</span>
                {yoyPairs.map(({ base, compare }) => (
                  <button
                    key={`${base.id}-${compare.id}`}
                    type="button"
                    onClick={() => {
                      setBaseId(base.id);
                      setCompareId(compare.id);
                    }}
                    className="px-2 py-1 font-mono text-[11px] border border-slate-200 rounded bg-slate-50 hover:bg-sky-50 hover:border-sky-300 text-slate-700 hover:text-sky-900"
                  >
                    {formatMonthToMmaa(base.month)} vs {formatMonthToMmaa(compare.month)}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* 4 Comparison KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200 rounded-md p-3.5">
              <div className="text-xs text-slate-500">
                Volumen {comparison.baseMmaa} → {comparison.compareMmaa}
              </div>
              <div className="mt-1 flex items-baseline gap-2 font-mono tabular-nums">
                <span
                  className={`text-xl font-bold ${
                    comparison.deltaBoxes >= 0 ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {comparison.deltaPct !== null
                    ? `${comparison.deltaPct > 0 ? '+' : ''}${comparison.deltaPct}%`
                    : 'N/A'}
                </span>
                <span className="text-xs text-slate-600">
                  ({comparison.deltaBoxes > 0 ? '+' : ''}
                  {comparison.deltaBoxes.toLocaleString('es-AR')} b.)
                </span>
              </div>
              <div className="mt-1 text-[11px] font-mono tabular-nums text-slate-500">
                {comparison.totalBaseBoxes.toLocaleString('es-AR')} →{' '}
                {comparison.totalCompareBoxes.toLocaleString('es-AR')} b.
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-md p-3.5">
              <div className="text-xs text-slate-500">Fill Rate y Quiebres</div>
              <div className="mt-1 flex items-baseline gap-2 font-mono tabular-nums">
                <span
                  className={`text-xl font-bold ${
                    comparison.fillRateDeltaPp >= 0 ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {comparison.fillRateDeltaPp > 0 ? '+' : ''}
                  {comparison.fillRateDeltaPp} pp
                </span>
                <span className="text-xs text-slate-600">
                  ({comparison.baseSnapshot.overallFillRatePct}% →{' '}
                  {comparison.compareSnapshot.overallFillRatePct}%)
                </span>
              </div>
              <div className="mt-1 text-[11px] font-mono tabular-nums text-slate-500">
                Quiebres: {comparison.baseSnapshot.totalStockouts} →{' '}
                {comparison.compareSnapshot.totalStockouts} (
                {comparison.stockoutsDelta > 0 ? '+' : ''}
                {comparison.stockoutsDelta})
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-md p-3.5">
              <div className="text-xs text-slate-500">SKUs en Alza / Baja (≥10%)</div>
              <div className="mt-1 flex items-baseline gap-3 font-mono tabular-nums">
                <button
                  type="button"
                  onClick={() => {
                    setDiffFilter('growing');
                    onOpenSkuList({
                      title: `SKUs en Alza (${comparison.baseMmaa} → ${comparison.compareMmaa})`,
                      subtitle: `${comparison.growingSkuIds.length} SKUs con crecimiento ≥ +10%`,
                      skuIds: comparison.growingSkuIds,
                      highlightMetric: 'demand',
                    });
                  }}
                  className="text-xl font-bold text-emerald-700 hover:underline cursor-pointer"
                >
                  +{comparison.growingSkuIds.length}
                </button>
                <span className="text-slate-300">/</span>
                <button
                  type="button"
                  onClick={() => {
                    setDiffFilter('declining');
                    onOpenSkuList({
                      title: `SKUs en Caída (${comparison.baseMmaa} → ${comparison.compareMmaa})`,
                      subtitle: `${comparison.decliningSkuIds.length} SKUs con caída ≤ -10%`,
                      skuIds: comparison.decliningSkuIds,
                      highlightMetric: 'demand',
                    });
                  }}
                  className="text-xl font-bold text-red-700 hover:underline cursor-pointer"
                >
                  -{comparison.decliningSkuIds.length}
                </button>
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                <button
                  type="button"
                  onClick={() => {
                    setDiffFilter('abc-changed');
                    onOpenSkuList({
                      title: `SKUs que Cambiaron de ABC (${comparison.baseMmaa} → ${comparison.compareMmaa})`,
                      subtitle: `${comparison.abcChangedSkuIds.length} artículos con distinta clase Pareto entre ambos meses`,
                      skuIds: comparison.abcChangedSkuIds,
                      highlightMetric: 'demand',
                    });
                  }}
                  className="font-mono tabular-nums text-sky-800 hover:underline cursor-pointer"
                >
                  {comparison.abcChangedSkuIds.length} SKUs cambian ABC
                </button>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-md p-3.5">
              <div className="text-xs text-slate-500">Altas y Bajas de Surtido</div>
              <div className="mt-1 flex items-baseline gap-2 text-xs font-mono tabular-nums">
                <button
                  type="button"
                  onClick={() => {
                    setDiffFilter('only-compare');
                    onOpenSkuList({
                      title: `SKUs Nuevos en ${comparison.compareMmaa} (sin salida en ${comparison.baseMmaa})`,
                      subtitle: `${comparison.onlyInCompareSkuIds.length} artículos con despachos solo en ${comparison.compareMmaa}`,
                      skuIds: comparison.onlyInCompareSkuIds,
                      highlightMetric: 'demand',
                    });
                  }}
                  className="text-base font-bold text-sky-800 hover:underline cursor-pointer"
                >
                  {comparison.onlyInCompareSkuIds.length} nuevos
                </button>
                <span className="text-slate-300">·</span>
                <button
                  type="button"
                  onClick={() => {
                    setDiffFilter('only-base');
                    onOpenSkuList({
                      title: `SKUs sin salida en ${comparison.compareMmaa} (activos en ${comparison.baseMmaa})`,
                      subtitle: `${comparison.onlyInBaseSkuIds.length} artículos que dejaron de registrar despacho`,
                      skuIds: comparison.onlyInBaseSkuIds,
                      highlightMetric: 'demand',
                    });
                  }}
                  className="text-base font-bold text-amber-700 hover:underline cursor-pointer"
                >
                  {comparison.onlyInBaseSkuIds.length} sin salida
                </button>
              </div>
              <div className="mt-1 text-[11px] font-mono tabular-nums text-slate-500">
                <button
                  type="button"
                  onClick={() => {
                    setDiffFilter('all');
                    onOpenSkuList({
                      title: `SKUs Comunes (${comparison.baseMmaa} y ${comparison.compareMmaa})`,
                      subtitle: `${comparison.commonSkuIds.length} artículos con despachos en ambos meses`,
                      skuIds: comparison.commonSkuIds,
                      highlightMetric: 'demand',
                    });
                  }}
                  className="hover:text-sky-800 hover:underline cursor-pointer"
                >
                  {comparison.commonSkuIds.length} SKUs en común
                </button>
              </div>
            </div>
          </div>

          {/* Zone Variance Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {comparison.zoneDiffs.map((z) => (
              <div
                key={z.zoneId}
                className="bg-white border border-slate-200 rounded-md px-3.5 py-3 flex items-center justify-between gap-2 text-xs"
              >
                <div>
                  <div className="font-semibold text-slate-900">{z.label}</div>
                  <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
                    {z.baseBoxes.toLocaleString('es-AR')} → {z.compareBoxes.toLocaleString('es-AR')} b.
                  </div>
                </div>
                <div
                  className={`font-mono tabular-nums font-semibold text-right ${
                    z.deltaBoxes >= 0 ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {z.deltaPct !== null
                    ? `${z.deltaPct > 0 ? '+' : ''}${z.deltaPct}%`
                    : '—'}
                </div>
              </div>
            ))}
          </div>

          {/* SKU Diff Table */}
          <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: `Todos (${comparison.skuDiffs.length})` },
                    { id: 'growing', label: `Alza ≥10% (${comparison.growingSkuIds.length})` },
                    { id: 'declining', label: `Caída ≤-10% (${comparison.decliningSkuIds.length})` },
                    {
                      id: 'only-compare',
                      label: `Nuevos ${comparison.compareMmaa} (${comparison.onlyInCompareSkuIds.length})`,
                    },
                    {
                      id: 'only-base',
                      label: `Sin salida (${comparison.onlyInBaseSkuIds.length})`,
                    },
                    {
                      id: 'abc-changed',
                      label: `Cambian ABC (${comparison.abcChangedSkuIds.length})`,
                    },
                  ] as Array<{ id: DiffFilter; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setDiffFilter(opt.id)}
                    className={`px-2.5 py-1 text-xs rounded border whitespace-nowrap ${
                      diffFilter === opt.id
                        ? 'bg-sky-50 border-sky-300 text-sky-900 font-semibold'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="relative w-56">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={diffSearch}
                  onChange={(e) => setDiffSearch(e.target.value)}
                  placeholder="Buscar SKU o artículo..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded text-slate-900 placeholder:text-slate-400"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                    <th className="py-2.5 px-3">Artículo</th>
                    <th className="py-2.5 px-3 text-right font-mono">
                      {comparison.baseMmaa}
                    </th>
                    <th className="py-2.5 px-3 text-right font-mono">
                      {comparison.compareMmaa}
                    </th>
                    <th className="py-2.5 px-3 text-right">Dif. Bultos</th>
                    <th className="py-2.5 px-3 text-right">Variación %</th>
                    <th className="py-2.5 px-3 text-center">ABC ({comparison.baseMmaa} → {comparison.compareMmaa})</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredDiffs.slice(0, 120).map((row) => {
                    const inCatalog = skuCatalogSet.has(row.skuId.toUpperCase());
                    return (
                      <tr
                        key={row.skuId}
                        onClick={() => inCatalog && onSelectSku(row.skuId)}
                        className={inCatalog ? 'hover:bg-slate-50 cursor-pointer' : 'hover:bg-slate-50'}
                      >
                        <td className="py-2.5 px-3">
                          <span className="font-mono text-slate-500 mr-2">{row.skuId}</span>
                          <span className="font-medium text-slate-900">{row.name}</span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                          {row.baseBoxes.toLocaleString('es-AR')} b.
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {row.compareBoxes.toLocaleString('es-AR')} b.
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold ${
                            row.deltaBoxes > 0
                              ? 'text-emerald-700'
                              : row.deltaBoxes < 0
                                ? 'text-red-700'
                                : 'text-slate-500'
                          }`}
                        >
                          {row.deltaBoxes > 0
                            ? `+${row.deltaBoxes.toLocaleString('es-AR')}`
                            : row.deltaBoxes.toLocaleString('es-AR')}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {row.deltaPct === null ? (
                            <span className="text-sky-700 font-medium">Nuevo</span>
                          ) : (
                            <span
                              className={`inline-flex items-center justify-end gap-0.5 font-semibold ${
                                row.deltaPct >= 10
                                  ? 'text-emerald-700'
                                  : row.deltaPct <= -10
                                    ? 'text-red-700'
                                    : 'text-slate-600'
                              }`}
                            >
                              {row.deltaPct >= 10 ? (
                                <ArrowUpRight className="w-3.5 h-3.5" />
                              ) : row.deltaPct <= -10 ? (
                                <ArrowDownRight className="w-3.5 h-3.5" />
                              ) : (
                                <Minus className="w-3 h-3" />
                              )}
                              {row.deltaPct > 0 ? `+${row.deltaPct}%` : `${row.deltaPct}%`}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-center font-mono">
                          <span className="text-slate-600">{row.baseAbc || '—'}</span>
                          <span className="mx-1.5 text-slate-400">→</span>
                          <span
                            className={
                              row.compareAbc ? ABC_TEXT_STYLE[row.compareAbc] : 'text-slate-400'
                            }
                          >
                            {row.compareAbc || '—'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredDiffs.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-500">
                        Sin artículos que coincidan con los filtros de comparación.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}
    </div>
  );
};
