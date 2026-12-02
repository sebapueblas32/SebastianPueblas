import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  History,
  Info,
  PackageCheck,
  ShoppingBag,
  Trash2,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { FileLoadHistoryEntry } from '../types/logistics';
import { SkuDrilldownPayload } from './SkuDrilldownModal';

interface LoadHistoryViewProps {
  history: FileLoadHistoryEntry[];
  onClearHistory: () => void;
  onOpenStockImport: () => void;
  onOpenOrdersImport: () => void;
  onOpenSkuList: (payload: SkuDrilldownPayload) => void;
  onSelectSku: (skuId: string) => void;
}

const FILE_TYPE_LABELS: Record<FileLoadHistoryEntry['fileType'], string> = {
  stock: 'Archivo de Stock',
  pedidos: 'Archivo de Pedidos',
  catalogo: 'Catálogo CSV',
  logistica: 'Datos Logísticos',
  backoffice: 'Backoffice KPI',
  mensual: 'Consolidado Mensual',
};

function formatDateTimeEs(iso: string): string {
  try {
    return new Intl.DateTimeFormat('es-AR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export const LoadHistoryView: React.FC<LoadHistoryViewProps> = ({
  history,
  onClearHistory,
  onOpenStockImport,
  onOpenOrdersImport,
  onOpenSkuList,
  onSelectSku,
}) => {
  const totalOrdersFulfilled = history.reduce(
    (sum, item) => sum + (item.ordersDiff?.fulfilledOrdersCount || 0),
    0
  );
  const totalFulfilledBoxes = history.reduce(
    (sum, item) => sum + (item.ordersDiff?.fulfilledBoxes || 0),
    0
  );
  const stockLoadsCount = history.filter((h) => h.fileType === 'stock').length;
  const orderLoadsCount = history.filter((h) => h.fileType === 'pedidos').length;

  return (
    <div className="space-y-4">
      {/* Header & Summary */}
      <div className="bg-white border border-slate-200 rounded-md p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <History className="w-4 h-4 text-sky-800" />
            <span>Historial de Cargas, Diagnósticos y Cumplimiento de Pedidos</span>
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Compara automáticamente archivos consecutivos: los pedidos que desaparecen entre la carga anterior y la nueva se registran como <strong>pedidos cumplidos</strong>, junto con la variación neta de stock.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenStockImport}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-sky-900 bg-sky-50 border border-sky-200 rounded hover:bg-sky-100 whitespace-nowrap"
          >
            <PackageCheck className="w-3.5 h-3.5" />
            <span>Cargar Stock</span>
          </button>
          <button
            type="button"
            onClick={onOpenOrdersImport}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-900 bg-amber-50 border border-amber-200 rounded hover:bg-amber-100 whitespace-nowrap"
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>Cargar Pedidos</span>
          </button>
          {history.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Limpiar historial</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Strip for Load Tracking */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-md p-3.5">
          <div className="text-xs text-slate-500">Cargas registradas</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {history.length}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
            {stockLoadsCount} stock · {orderLoadsCount} pedidos
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-md p-3.5">
          <div className="text-xs text-slate-500">Pedidos cumplidos acumulados</div>
          <div className="text-xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
            {totalOrdersFulfilled.toLocaleString('es-AR')}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Salieron de pendientes entre cargas
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-md p-3.5">
          <div className="text-xs text-slate-500">Bultos cumplidos detectados</div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {totalFulfilledBoxes.toLocaleString('es-AR')}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Total despachado entre snapshots
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-md p-3.5">
          <div className="text-xs text-slate-500">Último diagnóstico</div>
          <div className="text-sm font-semibold text-slate-900 mt-1.5 truncate">
            {history[0] ? history[0].diagnostic.headline : 'Sin cargas aún'}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 truncate">
            {history[0] ? history[0].fileName : 'Cargá un CSV de Stock o Pedidos'}
          </div>
        </div>
      </div>

      {/* Empty State */}
      {history.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-md p-8 text-center space-y-2">
          <FileSpreadsheet className="w-8 h-8 text-slate-400 mx-auto" />
          <div className="text-sm font-medium text-slate-800">
            Todavía no hay cargas de archivos registradas en esta sesión
          </div>
          <p className="text-xs text-slate-500 max-w-lg mx-auto">
            Cada vez que subas un archivo de Stock o Pedidos, se generará un consejo operativo automático y se compararán los cambios respecto a la carga previa.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {history.map((item) => {
            const sev = item.diagnostic.severity;
            const sevStyles =
              sev === 'critical'
                ? 'border-l-4 border-l-red-600'
                : sev === 'warning'
                  ? 'border-l-4 border-l-amber-500'
                  : 'border-l-4 border-l-emerald-600';

            return (
              <article
                key={item.id}
                className={`bg-white border border-slate-200 rounded-md p-4 space-y-3 ${sevStyles}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-slate-900">
                        {FILE_TYPE_LABELS[item.fileType]}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="font-mono text-slate-700">{item.fileName}</span>
                      <span className="text-slate-300">·</span>
                      <span className="font-mono tabular-nums text-slate-500">
                        {formatDateTimeEs(item.timestampIso)}
                      </span>
                    </div>
                    <div className="text-xs text-slate-600 mt-1">{item.recordSummary}</div>
                  </div>

                  <div className="inline-flex items-center gap-1.5 text-xs font-medium">
                    {sev === 'critical' ? (
                      <AlertTriangle className="w-4 h-4 text-red-600" />
                    ) : sev === 'warning' ? (
                      <Info className="w-4 h-4 text-amber-600" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    )}
                    <span
                      className={
                        sev === 'critical'
                          ? 'text-red-800'
                          : sev === 'warning'
                            ? 'text-amber-800'
                            : 'text-emerald-800'
                      }
                    >
                      {item.diagnostic.headline}
                    </span>
                  </div>
                </div>

                {/* Diagnostic Critical Points & Advice */}
                <div className="bg-slate-50 border border-slate-200 rounded p-3 space-y-1.5 text-xs">
                  {item.diagnostic.criticalPoints.length > 0 && (
                    <ul className="list-disc list-inside space-y-0.5 text-slate-700">
                      {item.diagnostic.criticalPoints.map((pt, i) => (
                        <li key={i}>{pt}</li>
                      ))}
                    </ul>
                  )}
                  <div className="text-slate-900 font-medium pt-0.5">
                    {item.diagnostic.advice}
                  </div>
                </div>

                {/* Orders Diff */}
                {item.ordersDiff && (
                  <div className="border border-emerald-200 bg-emerald-50/50 rounded p-3 text-xs space-y-2">
                    <div className="font-semibold text-emerald-950">
                      Comparativa de Cumplimiento de Pedidos
                    </div>
                    {!item.ordersDiff.hasPrevious ? (
                      <div className="text-slate-600">
                        Primera carga de pedidos registrada ({item.ordersDiff.newOrdersCount} líneas ·{' '}
                        {item.ordersDiff.newBoxes.toLocaleString('es-AR')} bultos). En la próxima carga se calcularán automáticamente los pedidos cumplidos que desaparezcan del listado.
                      </div>
                    ) : (
                      <>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono tabular-nums">
                          <div className="bg-white border border-emerald-200 rounded p-2">
                            <div className="text-[11px] text-slate-500">Pedidos cumplidos</div>
                            {item.ordersDiff.fulfilledSkuIds &&
                            item.ordersDiff.fulfilledSkuIds.length > 0 ? (
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenSkuList({
                                    title: `SKUs de Pedidos Cumplidos · ${item.fileName}`,
                                    subtitle: `${item.ordersDiff!.fulfilledOrdersCount} pedidos cumplidos (${item.ordersDiff!.fulfilledBoxes.toLocaleString('es-AR')} bultos)`,
                                    skuIds: item.ordersDiff!.fulfilledSkuIds!,
                                  })
                                }
                                title="Ver SKUs asociados a pedidos cumplidos"
                                className="text-sm font-bold text-emerald-700 hover:text-emerald-900 hover:underline underline-offset-2 cursor-pointer"
                              >
                                {item.ordersDiff.fulfilledOrdersCount} (
                                {item.ordersDiff.fulfillmentRatePct ?? 0}%)
                              </button>
                            ) : (
                              <div className="text-sm font-bold text-emerald-700">
                                {item.ordersDiff.fulfilledOrdersCount} (
                                {item.ordersDiff.fulfillmentRatePct ?? 0}%)
                              </div>
                            )}
                          </div>
                          <div className="bg-white border border-emerald-200 rounded p-2">
                            <div className="text-[11px] text-slate-500">Bultos cumplidos</div>
                            <div className="text-sm font-bold text-emerald-700">
                              {item.ordersDiff.fulfilledBoxes.toLocaleString('es-AR')}
                            </div>
                          </div>
                          <div className="bg-white border border-slate-200 rounded p-2">
                            <div className="text-[11px] text-slate-500">Pedidos nuevos</div>
                            {item.ordersDiff.newOrderSkuIds &&
                            item.ordersDiff.newOrderSkuIds.length > 0 ? (
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenSkuList({
                                    title: `SKUs en Pedidos Nuevos · ${item.fileName}`,
                                    subtitle: `+${item.ordersDiff!.newOrdersCount} pedidos nuevos (${item.ordersDiff!.newBoxes} bultos)`,
                                    skuIds: item.ordersDiff!.newOrderSkuIds!,
                                    highlightMetric: 'demand',
                                  })
                                }
                                title="Ver SKUs de pedidos nuevos"
                                className="text-sm font-bold text-sky-800 hover:text-sky-950 hover:underline underline-offset-2 cursor-pointer"
                              >
                                +{item.ordersDiff.newOrdersCount} ({item.ordersDiff.newBoxes} b.)
                              </button>
                            ) : (
                              <div className="text-sm font-bold text-sky-800">
                                +{item.ordersDiff.newOrdersCount} ({item.ordersDiff.newBoxes} b.)
                              </div>
                            )}
                          </div>
                          <div className="bg-white border border-slate-200 rounded p-2">
                            <div className="text-[11px] text-slate-500">Siguen pendientes</div>
                            {item.ordersDiff.persistingSkuIds &&
                            item.ordersDiff.persistingSkuIds.length > 0 ? (
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenSkuList({
                                    title: `SKUs que Siguen Pendientes · ${item.fileName}`,
                                    subtitle: `${item.ordersDiff!.persistingOrdersCount} pedidos que persisten de la carga anterior`,
                                    skuIds: item.ordersDiff!.persistingSkuIds!,
                                    highlightMetric: 'orderAge',
                                  })
                                }
                                title="Ver SKUs que siguen pendientes"
                                className="text-sm font-bold text-slate-800 hover:text-sky-800 hover:underline underline-offset-2 cursor-pointer"
                              >
                                {item.ordersDiff.persistingOrdersCount}
                              </button>
                            ) : (
                              <div className="text-sm font-bold text-slate-800">
                                {item.ordersDiff.persistingOrdersCount}
                              </div>
                            )}
                          </div>
                        </div>
                        {item.ordersDiff.fulfilledOrderRefs.length > 0 && (
                          <div className="text-[11px] text-emerald-900 font-mono">
                            Muestra cumplidos: {item.ordersDiff.fulfilledOrderRefs.join(' · ')}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}

                {/* Stock Diff */}
                {item.stockDiff && (
                  <div className="border border-sky-200 bg-sky-50/40 rounded p-3 text-xs space-y-2">
                    <div className="font-semibold text-sky-950">
                      Variación de Stock ({item.stockDiff.hasPrevious ? 'vs carga de stock anterior' : 'vs stock en catálogo'})
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono tabular-nums">
                      <div className="bg-white border border-slate-200 rounded p-2">
                        <div className="text-[11px] text-slate-500">Delta Picking</div>
                        <div
                          className={`text-sm font-bold flex items-center gap-1 ${
                            item.stockDiff.totalPickingDelta >= 0
                              ? 'text-emerald-700'
                              : 'text-red-700'
                          }`}
                        >
                          {item.stockDiff.totalPickingDelta >= 0 ? (
                            <TrendingUp className="w-3.5 h-3.5" />
                          ) : (
                            <TrendingDown className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {item.stockDiff.totalPickingDelta >= 0 ? '+' : ''}
                            {item.stockDiff.totalPickingDelta.toLocaleString('es-AR')} b.
                          </span>
                        </div>
                      </div>
                      <div className="bg-white border border-slate-200 rounded p-2">
                        <div className="text-[11px] text-slate-500">Delta Almacenamiento</div>
                        <div
                          className={`text-sm font-bold ${
                            item.stockDiff.totalReserveDelta >= 0
                              ? 'text-emerald-700'
                              : 'text-amber-700'
                          }`}
                        >
                          {item.stockDiff.totalReserveDelta >= 0 ? '+' : ''}
                          {item.stockDiff.totalReserveDelta.toLocaleString('es-AR')} b.
                        </div>
                      </div>
                      <div className="bg-white border border-slate-200 rounded p-2">
                        <div className="text-[11px] text-slate-500">Nuevos quiebres</div>
                        {item.stockDiff.newStockoutSkuIds &&
                        item.stockDiff.newStockoutSkuIds.length > 0 ? (
                          <button
                            type="button"
                            onClick={() =>
                              onOpenSkuList({
                                title: `SKUs con Nuevos Quiebres · ${item.fileName}`,
                                subtitle: 'Pasaron a 0 bultos en picking respecto a la carga anterior',
                                skuIds: item.stockDiff!.newStockoutSkuIds!,
                                highlightMetric: 'stockout',
                              })
                            }
                            title="Ver SKUs que entraron en quiebre"
                            className="text-sm font-bold text-red-700 hover:text-red-900 hover:underline underline-offset-2 cursor-pointer"
                          >
                            {item.stockDiff.newStockoutsCount}
                          </button>
                        ) : (
                          <div
                            className={`text-sm font-bold ${
                              item.stockDiff.newStockoutsCount > 0 ? 'text-red-700' : 'text-slate-700'
                            }`}
                          >
                            {item.stockDiff.newStockoutsCount}
                          </div>
                        )}
                      </div>
                      <div className="bg-white border border-slate-200 rounded p-2">
                        <div className="text-[11px] text-slate-500">Quiebres recuperados</div>
                        {item.stockDiff.recoveredStockoutSkuIds &&
                        item.stockDiff.recoveredStockoutSkuIds.length > 0 ? (
                          <button
                            type="button"
                            onClick={() =>
                              onOpenSkuList({
                                title: `SKUs Recuperados de Quiebre · ${item.fileName}`,
                                subtitle: 'Volvieron a tener stock positivo en picking',
                                skuIds: item.stockDiff!.recoveredStockoutSkuIds!,
                              })
                            }
                            title="Ver SKUs recuperados de quiebre"
                            className="text-sm font-bold text-emerald-700 hover:text-emerald-900 hover:underline underline-offset-2 cursor-pointer"
                          >
                            {item.stockDiff.recoveredStockoutsCount}
                          </button>
                        ) : (
                          <div className="text-sm font-bold text-emerald-700">
                            {item.stockDiff.recoveredStockoutsCount}
                          </div>
                        )}
                      </div>
                    </div>

                    {item.stockDiff.topChanges.length > 0 && (
                      <div className="text-[11px] text-slate-700 font-mono flex flex-wrap gap-x-4 gap-y-1">
                        {item.stockDiff.topChanges.map((ch) => (
                          <button
                            key={ch.skuId}
                            type="button"
                            onClick={() => onSelectSku(ch.skuId)}
                            title={`Inspeccionar SKU ${ch.skuId}`}
                            className="hover:text-sky-800 hover:underline underline-offset-2 cursor-pointer"
                          >
                            <strong>{ch.skuId}</strong> (Pick {ch.pickingDelta >= 0 ? '+' : ''}
                            {ch.pickingDelta}, Pulmón {ch.reserveDelta >= 0 ? '+' : ''}
                            {ch.reserveDelta})
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
