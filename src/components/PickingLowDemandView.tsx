import React, { useMemo, useState } from 'react';
import {
  Download,
  ExternalLink,
  Search,
  PackageMinus,
  RotateCcw,
  PackageCheck,
  ShoppingBag,
  ArrowUpDown,
} from 'lucide-react';
import { MonthlyDispatchSnapshot, SkuItem } from '../types/logistics';
import {
  PICKING_ROUTE_INDEX_MAP,
  getPickingLayoutSortKey,
  isAisle1OddPickingLevel1Or2,
  parseWarehousePosition,
} from '../engine/warehouseLayout';
import { SkuDrilldownPayload } from './SkuDrilldownModal';

interface PickingLowDemandViewProps {
  skus: SkuItem[];
  monthlySnapshots: MonthlyDispatchSnapshot[];
  blockedSlotIds: string[];
  excludeAisle1OddN1N2: boolean;
  onToggleExcludeAisle1OddN1N2: (exclude: boolean) => void;
  onSelectSku: (skuId: string) => void;
  onOpenStockImport: () => void;
  onOpenOrdersImport: () => void;
  onOpenSkuList: (payload: SkuDrilldownPayload) => void;
}

type DemandBucketFilter = 'all' | 'zero' | 'low';
type SortMode = 'route' | 'demand_asc' | 'picking_desc' | 'fefo_asc' | 'monthly_asc';

interface PickingAuditRow {
  sku: SkuItem;
  pickingSlots: string[];
  primarySlot: string;
  aisleKey: string;
  aisleLabel: string;
  routeIndex: number | null;
  sortKey: number;
  pickingQty: number;
  reserveQty: number;
  orderedBoxes: number;
  openOrdersCount: number;
  monthlyDispatched: number | null;
  monthlySharePct: number | null;
  bucket: 'zero' | 'low';
  suggestion: string;
  suggestionTone: 'critical' | 'warning' | 'neutral' | 'keep';
  isBlocked: boolean;
}

function getAisleLabel(aisleKey: string): string {
  if (aisleKey === 'PAN') return 'Calle PAN';
  if (aisleKey === '0') return 'Calle 0';
  if (['1', '2', '3', '4', '5'].includes(aisleKey)) return `Calle ${aisleKey}`;
  return aisleKey || 'Sin calle';
}

function resolveSkuPickingPositions(
  sku: SkuItem,
  excludeAisle1OddN1N2: boolean
): {
  pickingSlots: string[];
  pickingQty: number;
  aisleKey: string;
  aisle1OddSlots: string[];
  aisle1OddQty: number;
} {
  if (sku.stockPositions !== undefined) {
    const slots: string[] = [];
    const aisle1OddSlots: string[] = [];
    let qtySum = 0;
    let aisle1OddQty = 0;
    for (const sp of sku.stockPositions) {
      if (sp.qty <= 0) continue;
      const parsed = parseWarehousePosition(sp.slot);
      const isPicking = sp.role === 'picking' || parsed?.role === 'picking';
      if (!isPicking) continue;
      const code = parsed ? parsed.canonicalCode : sp.slot.trim().toUpperCase();
      const isC1OddN1N2 = isAisle1OddPickingLevel1Or2(code);
      if (isC1OddN1N2) {
        if (code && !aisle1OddSlots.includes(code)) aisle1OddSlots.push(code);
        aisle1OddQty += sp.qty;
        if (excludeAisle1OddN1N2) continue;
      }
      if (code && !slots.includes(code)) {
        slots.push(code);
      }
      qtySum += sp.qty;
    }
    slots.sort((a, b) => getPickingLayoutSortKey(a) - getPickingLayoutSortKey(b));
    aisle1OddSlots.sort((a, b) => getPickingLayoutSortKey(a) - getPickingLayoutSortKey(b));
    const firstParsed = slots[0] ? parseWarehousePosition(slots[0]) : null;
    return {
      pickingSlots: slots,
      pickingQty: qtySum,
      aisleKey: firstParsed?.aisleKey || '',
      aisle1OddSlots,
      aisle1OddQty,
    };
  }

  const parsed = parseWarehousePosition(sku.pickingSlot || '');
  const hasAssignedPicking =
    Boolean(parsed && parsed.role === 'picking') ||
    (sku.stockPicking > 0 &&
      Boolean(sku.pickingSlot) &&
      sku.pickingSlot.toLowerCase() !== 'sin asignar');

  if (!hasAssignedPicking) {
    return {
      pickingSlots: [],
      pickingQty: 0,
      aisleKey: '',
      aisle1OddSlots: [],
      aisle1OddQty: 0,
    };
  }

  const primaryCode = parsed
    ? parsed.canonicalCode
    : sku.pickingSlot.trim().toUpperCase();
  const stockQty = Math.max(0, sku.stockPicking);
  const isC1OddN1N2 = isAisle1OddPickingLevel1Or2(primaryCode);

  if (isC1OddN1N2 && excludeAisle1OddN1N2) {
    return {
      pickingSlots: [],
      pickingQty: 0,
      aisleKey: '',
      aisle1OddSlots: primaryCode ? [primaryCode] : [],
      aisle1OddQty: stockQty,
    };
  }

  const fallbackAisle =
    parsed?.aisleKey ||
    (sku.aisle && sku.aisle.toLowerCase() !== 'sin pasillo'
      ? sku.aisle.replace(/^calle\s*/i, '').trim().toUpperCase()
      : '');

  return {
    pickingSlots: primaryCode ? [primaryCode] : [],
    pickingQty: stockQty,
    aisleKey: fallbackAisle,
    aisle1OddSlots: isC1OddN1N2 && primaryCode ? [primaryCode] : [],
    aisle1OddQty: isC1OddN1N2 ? stockQty : 0,
  };
}

function escapeCsvCell(val: string | number): string {
  const s = String(val ?? '');
  if (s.includes(';') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export const PickingLowDemandView: React.FC<PickingLowDemandViewProps> = ({
  skus,
  monthlySnapshots,
  blockedSlotIds,
  excludeAisle1OddN1N2,
  onToggleExcludeAisle1OddN1N2,
  onSelectSku,
  onOpenStockImport,
  onOpenOrdersImport,
  onOpenSkuList,
}) => {
  const [bucketFilter, setBucketFilter] = useState<DemandBucketFilter>('all');
  const [maxLowBoxes, setMaxLowBoxes] = useState<number>(10);
  const [maxOrdersFilter, setMaxOrdersFilter] = useState<number | 'ANY'>('ANY');
  const [aisleFilter, setAisleFilter] = useState<string>('ALL');
  const [abcFilter, setAbcFilter] = useState<'ALL' | 'A' | 'B' | 'C'>('ALL');
  const [onlyWithStock, setOnlyWithStock] = useState<boolean>(true);
  const [search, setSearch] = useState<string>('');
  const [sortMode, setSortMode] = useState<SortMode>('route');

  const blockedSet = useMemo(() => new Set(blockedSlotIds), [blockedSlotIds]);

  const latestMonthlySnapshot = useMemo(() => {
    if (monthlySnapshots.length === 0) return null;
    return [...monthlySnapshots].sort((a, b) => b.month.localeCompare(a.month))[0];
  }, [monthlySnapshots]);

  const monthlyBySkuMap = useMemo(() => {
    const map = new Map<string, { dispatched: number; sharePct: number }>();
    if (!latestMonthlySnapshot) return map;
    for (const rec of latestMonthlySnapshot.skuRecords) {
      map.set(rec.skuId.toUpperCase(), {
        dispatched: rec.dispatchedBoxes,
        sharePct: rec.sharePct,
      });
    }
    return map;
  }, [latestMonthlySnapshot]);

  const {
    allPickingCount,
    allPickingSkuIds,
    rows,
    aisleBreakdown,
    excludedAisle1OddItems,
  } = useMemo(() => {
    let pickingTotal = 0;
    const pickingSkuIds: string[] = [];
    const audited: PickingAuditRow[] = [];
    const aisleCounts: Record<string, { zero: number; low: number }> = {};
    const excludedC1Odd: Array<{
      sku: SkuItem;
      slots: string[];
      qty: number;
      orderedBoxes: number;
    }> = [];

    for (const sku of skus) {
      const {
        pickingSlots,
        pickingQty,
        aisleKey,
        aisle1OddSlots,
        aisle1OddQty,
      } = resolveSkuPickingPositions(sku, excludeAisle1OddN1N2);

      const orderedBoxes = Object.values(sku.demandByGroup || {}).reduce(
        (sum, qty) => sum + (Number(qty) || 0),
        0
      );
      const openOrdersCount = sku.openOrdersCount ?? 0;
      const isZero = orderedBoxes === 0 && openOrdersCount === 0;
      const meetsBoxesLow = orderedBoxes > 0 && orderedBoxes <= maxLowBoxes;
      const meetsOrdersLow =
        maxOrdersFilter === 'ANY' || openOrdersCount <= maxOrdersFilter;
      const isLow = !isZero && meetsBoxesLow && meetsOrdersLow;

      if (
        aisle1OddSlots.length > 0 &&
        (!onlyWithStock || aisle1OddQty > 0) &&
        (isZero || isLow)
      ) {
        excludedC1Odd.push({
          sku,
          slots: aisle1OddSlots,
          qty: aisle1OddQty,
          orderedBoxes,
        });
      }

      if (pickingSlots.length === 0) continue;
      if (onlyWithStock && pickingQty <= 0) continue;

      pickingTotal += 1;
      pickingSkuIds.push(sku.id);

      if (!isZero && !isLow) continue;

      const primarySlot = pickingSlots[0];
      const routeIndex = PICKING_ROUTE_INDEX_MAP.get(primarySlot) ?? null;
      const sortKey = getPickingLayoutSortKey(primarySlot);
      const monthly = monthlyBySkuMap.get(sku.id.toUpperCase());
      const monthlyDispatched = monthly ? monthly.dispatched : null;
      const monthlySharePct = monthly ? monthly.sharePct : null;
      const isBlocked = pickingSlots.some((slotId) => blockedSet.has(slotId));

      let suggestion = 'Evaluar liberación de posición de picking';
      let suggestionTone: PickingAuditRow['suggestionTone'] = 'neutral';

      if (sku.daysToExpiry <= 10 && pickingQty > 0) {
        suggestion = 'Priorizar liquidación FEFO (riesgo de merma sin salida)';
        suggestionTone = 'critical';
      } else if (sku.abc === 'A' && (monthlyDispatched ?? sku.monthlyAvgBoxes) >= 120) {
        suggestion = 'Mantener en picking (Clase A con alta rotación histórica)';
        suggestionTone = 'keep';
      } else if (isZero && sku.abc === 'C') {
        suggestion = 'Candidato directo a retirar de picking y subir a pulmón';
        suggestionTone = 'warning';
      } else if (isZero) {
        suggestion = 'Sin pedidos hoy · verificar si liberar boca de picking';
        suggestionTone = 'warning';
      } else if (pickingQty >= Math.max(24, orderedBoxes * 4)) {
        suggestion = 'Sobrestock en picking para demanda mínima · reducir o reubicar';
        suggestionTone = 'warning';
      } else {
        suggestion = 'Baja demanda actual · monitorear rotación semanal';
        suggestionTone = 'neutral';
      }

      const key = aisleKey || 'OTRA';
      if (!aisleCounts[key]) aisleCounts[key] = { zero: 0, low: 0 };
      if (isZero) aisleCounts[key].zero += 1;
      else aisleCounts[key].low += 1;

      audited.push({
        sku,
        pickingSlots,
        primarySlot,
        aisleKey: key,
        aisleLabel: getAisleLabel(key),
        routeIndex,
        sortKey,
        pickingQty,
        reserveQty: sku.stockReserve,
        orderedBoxes,
        openOrdersCount,
        monthlyDispatched,
        monthlySharePct,
        bucket: isZero ? 'zero' : 'low',
        suggestion,
        suggestionTone,
        isBlocked,
      });
    }

    return {
      allPickingCount: pickingTotal,
      allPickingSkuIds: pickingSkuIds,
      rows: audited,
      aisleBreakdown: aisleCounts,
      excludedAisle1OddItems: excludedC1Odd,
    };
  }, [
    skus,
    maxLowBoxes,
    maxOrdersFilter,
    onlyWithStock,
    excludeAisle1OddN1N2,
    monthlyBySkuMap,
    blockedSet,
  ]);

  const summary = useMemo(() => {
    let zeroCount = 0;
    let zeroBoxes = 0;
    let lowCount = 0;
    let lowOrderedBoxes = 0;
    let lowPickingBoxes = 0;
    let fefoRiskCount = 0;
    const uniqueSlots = new Set<string>();

    for (const r of rows) {
      r.pickingSlots.forEach((s) => uniqueSlots.add(s));
      if (r.bucket === 'zero') {
        zeroCount += 1;
        zeroBoxes += r.pickingQty;
      } else {
        lowCount += 1;
        lowOrderedBoxes += r.orderedBoxes;
        lowPickingBoxes += r.pickingQty;
      }
      if (r.sku.daysToExpiry <= 10 && r.pickingQty > 0) {
        fefoRiskCount += 1;
      }
    }

    return {
      zeroCount,
      zeroBoxes,
      lowCount,
      lowOrderedBoxes,
      lowPickingBoxes,
      uniqueSlotsCount: uniqueSlots.size,
      fefoRiskCount,
    };
  }, [rows]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = rows.filter((r) => {
      if (bucketFilter !== 'all' && r.bucket !== bucketFilter) return false;
      if (aisleFilter !== 'ALL' && r.aisleKey !== aisleFilter) return false;
      if (abcFilter !== 'ALL' && r.sku.abc !== abcFilter) return false;
      if (q) {
        const matchId = r.sku.id.toLowerCase().includes(q);
        const matchName = r.sku.name.toLowerCase().includes(q);
        const matchSlot = r.pickingSlots.some((s) => s.toLowerCase().includes(q));
        const matchAisle = r.aisleLabel.toLowerCase().includes(q);
        if (!matchId && !matchName && !matchSlot && !matchAisle) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortMode === 'route') {
        if (a.sortKey !== b.sortKey) return a.sortKey - b.sortKey;
        return a.orderedBoxes - b.orderedBoxes;
      }
      if (sortMode === 'demand_asc') {
        if (a.orderedBoxes !== b.orderedBoxes) return a.orderedBoxes - b.orderedBoxes;
        return b.pickingQty - a.pickingQty;
      }
      if (sortMode === 'picking_desc') {
        if (b.pickingQty !== a.pickingQty) return b.pickingQty - a.pickingQty;
        return a.orderedBoxes - b.orderedBoxes;
      }
      if (sortMode === 'fefo_asc') {
        if (a.sku.daysToExpiry !== b.sku.daysToExpiry) {
          return a.sku.daysToExpiry - b.sku.daysToExpiry;
        }
        return a.orderedBoxes - b.orderedBoxes;
      }
      const ma = a.monthlyDispatched ?? a.sku.monthlyAvgBoxes ?? 0;
      const mb = b.monthlyDispatched ?? b.sku.monthlyAvgBoxes ?? 0;
      if (ma !== mb) return ma - mb;
      return a.orderedBoxes - b.orderedBoxes;
    });

    return list;
  }, [rows, bucketFilter, aisleFilter, abcFilter, search, sortMode]);

  const hasActiveFilters =
    bucketFilter !== 'all' ||
    aisleFilter !== 'ALL' ||
    abcFilter !== 'ALL' ||
    search.trim() !== '' ||
    maxLowBoxes !== 10 ||
    maxOrdersFilter !== 'ANY' ||
    !onlyWithStock ||
    !excludeAisle1OddN1N2;

  const resetFilters = () => {
    setBucketFilter('all');
    setMaxLowBoxes(10);
    setMaxOrdersFilter('ANY');
    setAisleFilter('ALL');
    setAbcFilter('ALL');
    setOnlyWithStock(true);
    onToggleExcludeAisle1OddN1N2(true);
    setSearch('');
    setSortMode('route');
  };

  const handleExportCsv = () => {
    const headers = [
      'Posicion_Picking',
      'Calle',
      'Orden_Recorrido',
      'SKU',
      'Descripcion',
      'Clase_ABC',
      'Estado_Demanda',
      'Stock_Picking_Bultos',
      'Stock_Pulmon_Bultos',
      'Bultos_Pedidos',
      'Cant_Pedidos',
      'Despacho_Mensual',
      'Vencimiento_FEFO_Dias',
      'Sugerencia_Operativa',
    ];

    const lines = [
      headers.join(';'),
      ...filteredRows.map((r) =>
        [
          r.pickingSlots.join(' / '),
          r.aisleLabel,
          r.routeIndex ?? '',
          r.sku.id,
          r.sku.name,
          r.sku.abc,
          r.bucket === 'zero' ? 'Sin pedidos' : 'Muy pocos pedidos',
          r.pickingQty,
          r.reserveQty,
          r.orderedBoxes,
          r.openOrdersCount,
          r.monthlyDispatched ?? r.sku.monthlyAvgBoxes ?? 0,
          r.sku.daysToExpiry,
          r.suggestion,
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
    const dateStamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `CDR_Picking_Sin_o_Pocos_Pedidos_${dateStamp}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const orderedAisleKeys = ['3', '2', '1', '0', 'PAN'].filter(
    (k) => aisleBreakdown[k] && aisleBreakdown[k].zero + aisleBreakdown[k].low > 0
  );

  return (
    <div className="space-y-5">
      {/* KPI Summary Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-md p-4">
          <div className="text-xs font-medium text-slate-500">
            En picking sin pedidos
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setBucketFilter('zero');
                onOpenSkuList({
                  title: 'SKUs en Picking Sin Pedidos',
                  subtitle: `${summary.zeroBoxes.toLocaleString('es-AR')} bultos sin demanda activa en el sector de picking`,
                  skuIds: rows.filter((r) => r.bucket === 'zero').map((r) => r.sku.id),
                  highlightMetric: 'picking',
                });
              }}
              title="Ver listado de SKUs en picking sin pedidos"
              className="text-2xl font-bold font-mono tabular-nums text-red-700 hover:text-red-800 hover:underline underline-offset-4 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 rounded-xs"
            >
              {summary.zeroCount.toLocaleString('es-AR')}
            </button>
            <span className="text-xs font-mono tabular-nums text-slate-600">
              {summary.zeroBoxes.toLocaleString('es-AR')} bultos
            </span>
          </div>
          <div className="mt-1.5 text-xs text-slate-500">
            0 bultos pedidos en la carga activa
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-md p-4">
          <div className="text-xs font-medium text-slate-500">
            Con muy pocos pedidos (≤ {maxLowBoxes} b.)
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setBucketFilter('low');
                onOpenSkuList({
                  title: `SKUs en Picking con Muy Pocos Pedidos (≤ ${maxLowBoxes} b.)`,
                  subtitle: `${summary.lowOrderedBoxes.toLocaleString('es-AR')} bultos pedidos vs ${summary.lowPickingBoxes.toLocaleString('es-AR')} bultos en picking`,
                  skuIds: rows.filter((r) => r.bucket === 'low').map((r) => r.sku.id),
                  highlightMetric: 'picking',
                });
              }}
              title="Ver listado de SKUs con muy pocos pedidos"
              className="text-2xl font-bold font-mono tabular-nums text-amber-700 hover:text-amber-800 hover:underline underline-offset-4 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 rounded-xs"
            >
              {summary.lowCount.toLocaleString('es-AR')}
            </button>
            <span className="text-xs font-mono tabular-nums text-slate-600">
              {summary.lowOrderedBoxes.toLocaleString('es-AR')} ped. ·{' '}
              {summary.lowPickingBoxes.toLocaleString('es-AR')} stock
            </span>
          </div>
          <div className="mt-1.5 text-xs text-slate-500">
            Baja salida respecto al espacio ocupado
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-md p-4">
          <div className="text-xs font-medium text-slate-500">
            Posiciones de picking ocupadas
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setBucketFilter('all');
                setAisleFilter('ALL');
                onOpenSkuList({
                  title: 'SKUs en Posiciones de Picking (Sin / Muy Pocos Pedidos)',
                  subtitle: `${summary.uniqueSlotsCount.toLocaleString('es-AR')} posiciones ocupadas por artículos de baja o nula demanda`,
                  skuIds: rows.map((r) => r.sku.id),
                  highlightMetric: 'picking',
                });
              }}
              title="Ver SKUs que ocupan estas posiciones de picking"
              className="text-2xl font-bold font-mono tabular-nums text-slate-900 hover:text-sky-800 hover:underline underline-offset-4 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 rounded-xs"
            >
              {summary.uniqueSlotsCount.toLocaleString('es-AR')}
            </button>
            <button
              type="button"
              onClick={() =>
                onOpenSkuList({
                  title: 'Todos los SKUs con Posición en Picking',
                  subtitle: onlyWithStock
                    ? 'Artículos con stock positivo en posiciones de picking (C3, C2, C1, C0 y PAN)'
                    : 'Todos los artículos asignados a posiciones de picking',
                  skuIds: allPickingSkuIds,
                  highlightMetric: 'picking',
                })
              }
              title="Ver todos los SKUs ubicados en el sector de picking"
              className="text-xs font-mono tabular-nums text-slate-600 hover:text-sky-800 hover:underline underline-offset-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 rounded-xs"
            >
              de {allPickingCount} SKUs en pick
            </button>
          </div>
          <div className="mt-1.5 text-xs text-slate-500 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
            {orderedAisleKeys.length > 0 ? (
              orderedAisleKeys.map((k, idx) => {
                const count = aisleBreakdown[k].zero + aisleBreakdown[k].low;
                const label =
                  k === 'PAN'
                    ? 'PAN'
                    : k === '1' && excludeAisle1OddN1N2
                      ? 'C1 Par'
                      : `C${k}`;
                return (
                  <React.Fragment key={k}>
                    {idx > 0 && <span aria-hidden="true">·</span>}
                    <button
                      type="button"
                      onClick={() => {
                        setAisleFilter(k);
                        onOpenSkuList({
                          title: `Picking Sin / Bajos Pedidos — ${getAisleLabel(k)}`,
                          subtitle: `${count} SKUs en ${getAisleLabel(k)} con 0 o ≤ ${maxLowBoxes} bultos pedidos`,
                          skuIds: rows.filter((r) => r.aisleKey === k).map((r) => r.sku.id),
                          highlightMetric: 'picking',
                        });
                      }}
                      title={`Ver SKUs en ${getAisleLabel(k)}`}
                      className="font-mono tabular-nums hover:text-sky-800 hover:underline underline-offset-2 cursor-pointer"
                    >
                      {label}: {count}
                    </button>
                  </React.Fragment>
                );
              })
            ) : (
              <span>Sin posiciones detectadas</span>
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-md p-4">
          <div className="text-xs font-medium text-slate-500">
            Alerta FEFO sin rotación (≤ 10 días)
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setSortMode('fefo_asc');
                onOpenSkuList({
                  title: 'Alerta FEFO en Picking Sin / Baja Rotación (≤ 10 días)',
                  subtitle: 'Artículos con stock en picking, baja o nula salida y vencimiento cercano',
                  skuIds: rows
                    .filter((r) => r.sku.daysToExpiry <= 10 && r.pickingQty > 0)
                    .map((r) => r.sku.id),
                  highlightMetric: 'fefo',
                });
              }}
              title="Ver listado de SKUs con alerta FEFO sin rotación"
              className={`text-2xl font-bold font-mono tabular-nums hover:underline underline-offset-4 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 rounded-xs ${
                summary.fefoRiskCount > 0
                  ? 'text-red-700 hover:text-red-800'
                  : 'text-emerald-700 hover:text-emerald-800'
              }`}
            >
              {summary.fefoRiskCount.toLocaleString('es-AR')}
            </button>
            <span className="text-xs text-slate-500">
              {latestMonthlySnapshot
                ? `Ref. mensual ${latestMonthlySnapshot.month}`
                : 'Sin cierre mensual'}
            </span>
          </div>
          <div className="mt-1.5 text-xs text-slate-500">
            Artículos en picking próximos a vencer
          </div>
        </div>
      </section>

      {/* Main Audit Panel */}
      <section className="bg-white border border-slate-200 rounded-md overflow-hidden">
        {/* Header & Primary Action */}
        <div className="px-4 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <PackageMinus className="w-4 h-4 text-sky-800 shrink-0" />
              <span>Auditoría de Picking — Sin Pedidos y Muy Baja Demanda</span>
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Detecta artículos ubicados en posiciones de picking (Calles 3, 2, 1, 0 y PAN) sin pedidos activos o por debajo del umbral definido para optimizar el layout y liberar bocas
              {excludeAisle1OddN1N2
                ? ' (descartando Calle 1 lado impar niveles 1 y 2).'
                : '.'}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredRows.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-sky-800 rounded-md hover:bg-sky-900 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>Exportar lista ({filteredRows.length})</span>
            </button>
          </div>
        </div>

        {/* Filter & Threshold Controls */}
        <div className="px-4 py-3 bg-slate-50/70 border-b border-slate-200 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Segmented Mode Control */}
            <div className="inline-flex p-0.5 bg-slate-200/70 rounded-md">
              <button
                type="button"
                onClick={() => setBucketFilter('all')}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  bucketFilter === 'all'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Todos ({rows.length})
              </button>
              <button
                type="button"
                onClick={() => setBucketFilter('zero')}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  bucketFilter === 'zero'
                    ? 'bg-white text-red-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sin pedidos ({summary.zeroCount})
              </button>
              <button
                type="button"
                onClick={() => setBucketFilter('low')}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  bucketFilter === 'low'
                    ? 'bg-white text-amber-800 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Muy pocos pedidos ({summary.lowCount})
              </button>
            </div>

            {/* Configurable Low-Demand Thresholds */}
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <label className="inline-flex items-center gap-2 text-slate-700">
                <span className="whitespace-nowrap font-medium">
                  Umbral pocos pedidos: ≤
                </span>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={maxLowBoxes}
                  onChange={(e) => {
                    const parsed = Number(e.target.value);
                    setMaxLowBoxes(Number.isFinite(parsed) && parsed >= 1 ? parsed : 1);
                  }}
                  className="w-16 px-2 py-1 border border-slate-300 rounded bg-white font-mono tabular-nums text-right text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-700"
                />
                <span className="text-slate-500">bultos</span>
              </label>

              <label className="inline-flex items-center gap-1.5 text-slate-700">
                <span className="whitespace-nowrap">Líneas:</span>
                <select
                  value={String(maxOrdersFilter)}
                  onChange={(e) =>
                    setMaxOrdersFilter(
                      e.target.value === 'ANY' ? 'ANY' : Number(e.target.value)
                    )
                  }
                  className="px-2 py-1 border border-slate-300 rounded bg-white text-xs text-slate-800"
                >
                  <option value="ANY">Cualquier cant.</option>
                  <option value="1">≤ 1 pedido</option>
                  <option value="2">≤ 2 pedidos</option>
                  <option value="3">≤ 3 pedidos</option>
                  <option value="5">≤ 5 pedidos</option>
                </select>
              </label>

              <label className="inline-flex items-center gap-1.5 text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={onlyWithStock}
                  onChange={(e) => setOnlyWithStock(e.target.checked)}
                  className="rounded border-slate-300 text-sky-800 focus:ring-sky-700"
                />
                <span className="whitespace-nowrap">Solo con stock en picking</span>
              </label>

              <div className="inline-flex items-center gap-1.5">
                <label className="inline-flex items-center gap-1.5 text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={excludeAisle1OddN1N2}
                    onChange={(e) => onToggleExcludeAisle1OddN1N2(e.target.checked)}
                    className="rounded border-slate-300 text-sky-800 focus:ring-sky-700"
                  />
                  <span className="whitespace-nowrap font-medium">
                    Descartar Calle 1 impar (N1–N2)
                  </span>
                </label>
                {excludedAisle1OddItems.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenSkuList({
                        title: 'SKUs en Calle 1 Lado Impar (Niveles 1 y 2) — Sin / Bajos Pedidos',
                        subtitle: excludeAisle1OddN1N2
                          ? `${excludedAisle1OddItems.length} SKUs descartados del análisis actual por ubicarse en Calle 1 lado impar N1–N2`
                          : `${excludedAisle1OddItems.length} SKUs ubicados en Calle 1 lado impar N1–N2 (actualmente incluidos)`,
                        skuIds: excludedAisle1OddItems.map((it) => it.sku.id),
                        highlightMetric: 'picking',
                        extraItems: excludedAisle1OddItems.map((it) => ({
                          id: it.sku.id,
                          name: it.sku.name,
                          abc: it.sku.abc,
                          category: it.sku.category,
                          demandBoxes: it.orderedBoxes,
                          note: `Posición C1 impar: ${it.slots.join(', ')} · Stock: ${it.qty.toLocaleString(
                            'es-AR'
                          )} b.`,
                        })),
                      })
                    }
                    title="Ver listado de SKUs en Calle 1 lado impar (N1–N2)"
                    className="text-xs font-mono tabular-nums font-medium text-sky-800 hover:text-sky-950 hover:underline underline-offset-2 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 rounded-xs"
                  >
                    ({excludedAisle1OddItems.length}{' '}
                    {excludeAisle1OddN1N2 ? 'descartados' : 'en C1 impar'})
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Search & Secondary Filters */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por código SKU, descripción o posición (ej. 1-05-N1, PAN)..."
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-700"
              />
            </div>

            <select
              value={aisleFilter}
              onChange={(e) => setAisleFilter(e.target.value)}
              aria-label="Filtrar por calle de picking"
              className="px-2.5 py-1.5 border border-slate-300 rounded-md text-xs text-slate-800 bg-white"
            >
              <option value="ALL">Todas las calles de picking</option>
              <option value="3">Calle 3 (Impar N1)</option>
              <option value="2">Calle 2 (N1)</option>
              <option value="1">
                {excludeAisle1OddN1N2 ? 'Calle 1 (solo Par N1)' : 'Calle 1 (N1–N2)'}
              </option>
              <option value="0">Calle 0</option>
              <option value="PAN">Calle PAN</option>
            </select>

            <select
              value={abcFilter}
              onChange={(e) => setAbcFilter(e.target.value as 'ALL' | 'A' | 'B' | 'C')}
              aria-label="Filtrar por clase ABC"
              className="px-2.5 py-1.5 border border-slate-300 rounded-md text-xs text-slate-800 bg-white"
            >
              <option value="ALL">Todas las clases ABC</option>
              <option value="A">Clase A</option>
              <option value="B">Clase B</option>
              <option value="C">Clase C</option>
            </select>

            <div className="inline-flex items-center gap-1.5">
              <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <select
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as SortMode)}
                aria-label="Ordenar resultados"
                className="px-2.5 py-1.5 border border-slate-300 rounded-md text-xs text-slate-800 bg-white"
              >
                <option value="route">Orden: Recorrido Picking (C3 → PAN)</option>
                <option value="demand_asc">Orden: Menor demanda primero</option>
                <option value="picking_desc">Orden: Mayor stock en picking</option>
                <option value="fefo_asc">Orden: Vencimiento FEFO más cercano</option>
                <option value="monthly_asc">Orden: Menor salida mensual</option>
              </select>
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 rounded-md transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Limpiar</span>
              </button>
            )}
          </div>
        </div>

        {/* Results Table or Empty State */}
        {filteredRows.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <div className="text-sm font-semibold text-slate-900">
              {allPickingCount === 0
                ? 'No hay artículos con stock detectados en el sector de picking'
                : 'Ningún artículo coincide con los filtros y umbrales actuales'}
            </div>
            <p className="text-xs text-slate-600 max-w-md mx-auto">
              {allPickingCount === 0
                ? 'Cargá tu archivo de Stock y tu archivo de Pedidos para auditar qué posiciones de picking quedaron sin demanda o con baja rotación.'
                : 'Probá subir el umbral de bultos para "muy pocos pedidos" o limpiar los filtros de calle y clase ABC.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {allPickingCount === 0 ? (
                <>
                  <button
                    type="button"
                    onClick={onOpenStockImport}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-sky-800 rounded-md hover:bg-sky-900"
                  >
                    <PackageCheck className="w-3.5 h-3.5" />
                    <span>Cargar Stock</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenOrdersImport}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                  >
                    <ShoppingBag className="w-3.5 h-3.5" />
                    <span>Cargar Pedidos</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Restablecer filtros</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-medium">
                  <th className="py-2.5 px-3 whitespace-nowrap">Posición Picking</th>
                  <th className="py-2.5 px-3">Artículo</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Stock Picking</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Pulmón</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Pedidos Actuales</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">
                    {latestMonthlySnapshot
                      ? `Mensual (${latestMonthlySnapshot.month})`
                      : 'Prom. Mensual'}
                  </th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">FEFO</th>
                  <th className="py-2.5 px-3">Diagnóstico / Acción</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Ver</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRows.map((row) => {
                  const monthlyVal =
                    row.monthlyDispatched !== null
                      ? row.monthlyDispatched
                      : row.sku.monthlyAvgBoxes;
                  const palletsInPick =
                    row.sku.boxesPerPallet > 0
                      ? (row.pickingQty / row.sku.boxesPerPallet).toFixed(1)
                      : '—';

                  return (
                    <tr
                      key={row.sku.id}
                      className="hover:bg-slate-50/90 transition-colors"
                    >
                      <td className="py-2.5 px-3 align-top whitespace-nowrap">
                        <div className="font-mono font-semibold text-slate-900">
                          {row.primarySlot}
                          {row.pickingSlots.length > 1 && (
                            <span className="ml-1 text-[11px] font-normal text-slate-500">
                              +{row.pickingSlots.length - 1}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {row.aisleLabel}
                          {row.routeIndex !== null && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span className="font-mono tabular-nums">
                                #{row.routeIndex}
                              </span>
                            </>
                          )}
                          {row.isBlocked && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span className="text-red-700 font-medium">Bloqueada</span>
                            </>
                          )}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 align-top max-w-[300px]">
                        <div className="font-medium text-slate-900 truncate" title={row.sku.name}>
                          {row.sku.name}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          <span className="font-mono text-slate-700">{row.sku.id}</span>
                          <span aria-hidden="true"> · </span>
                          <span
                            className={`font-semibold ${
                              row.sku.abc === 'A'
                                ? 'text-sky-800'
                                : row.sku.abc === 'B'
                                  ? 'text-slate-700'
                                  : 'text-slate-500'
                            }`}
                          >
                            Clase {row.sku.abc}
                          </span>
                          {row.sku.category && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span>{row.sku.category}</span>
                            </>
                          )}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 align-top text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="font-semibold text-slate-900">
                          {row.pickingQty.toLocaleString('es-AR')} b.
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {palletsInPick} pal
                        </div>
                      </td>

                      <td className="py-2.5 px-3 align-top text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {row.reserveQty.toLocaleString('es-AR')} b.
                      </td>

                      <td className="py-2.5 px-3 align-top text-right font-mono tabular-nums whitespace-nowrap">
                        <div
                          className={`font-semibold ${
                            row.bucket === 'zero' ? 'text-red-700' : 'text-amber-700'
                          }`}
                        >
                          {row.bucket === 'zero'
                            ? 'Sin pedidos (0)'
                            : `${row.orderedBoxes.toLocaleString('es-AR')} b.`}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {row.openOrdersCount > 0
                            ? `${row.openOrdersCount} ${
                                row.openOrdersCount === 1 ? 'pedido' : 'pedidos'
                              }`
                            : '0 líneas'}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 align-top text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="text-slate-800">
                          {monthlyVal.toLocaleString('es-AR')} b.
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {row.monthlySharePct !== null
                            ? `${row.monthlySharePct.toFixed(2)}% vol.`
                            : row.monthlyDispatched === null && latestMonthlySnapshot
                              ? 'Sin salidas'
                              : 'Estimado'}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 align-top text-right font-mono tabular-nums whitespace-nowrap">
                        <span
                          className={
                            row.sku.daysToExpiry <= 5
                              ? 'font-semibold text-red-700'
                              : row.sku.daysToExpiry <= 10
                                ? 'font-semibold text-amber-700'
                                : 'text-slate-700'
                          }
                        >
                          {row.sku.daysToExpiry} d
                        </span>
                      </td>

                      <td className="py-2.5 px-3 align-top max-w-[260px]">
                        <span
                          className={
                            row.suggestionTone === 'critical'
                              ? 'font-medium text-red-700'
                              : row.suggestionTone === 'warning'
                                ? 'font-medium text-amber-800'
                                : row.suggestionTone === 'keep'
                                  ? 'text-sky-900'
                                  : 'text-slate-600'
                          }
                        >
                          {row.suggestion}
                        </span>
                      </td>

                      <td className="py-2.5 px-3 align-top text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onSelectSku(row.sku.id)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-sky-800 hover:bg-sky-50 rounded transition-colors"
                          title={`Inspeccionar ${row.sku.id}`}
                        >
                          <span>Detalle</span>
                          <ExternalLink className="w-3 h-3" />
                        </button>
                      </td>
                    </tr>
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
