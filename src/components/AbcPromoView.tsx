import React, { useState } from 'react';
import { AbcClass, PrioritizedTask, PromoType, SkuItem } from '../types/logistics';
import { getPromoMultiplier } from '../data/warehouseSeed';
import { SkuDrilldownPayload } from './SkuDrilldownModal';

interface AbcPromoViewProps {
  tasks: PrioritizedTask[];
  onUpdateSku: (skuId: string, patch: Partial<SkuItem>) => void;
  onSelectTask: (skuId: string) => void;
  onOpenMonthlyAbc?: () => void;
  onOpenSkuList: (payload: SkuDrilldownPayload) => void;
}

export const AbcPromoView: React.FC<AbcPromoViewProps> = ({
  tasks,
  onUpdateSku,
  onSelectTask,
  onOpenMonthlyAbc,
  onOpenSkuList,
}) => {
  const [selectedCell, setSelectedCell] = useState<{
    abc: AbcClass | 'ALL';
    promoState: 'ALL' | 'PROMO' | 'REGULAR';
  }>({ abc: 'ALL', promoState: 'ALL' });

  const classes: AbcClass[] = ['A', 'B', 'C'];

  const getCellStats = (abc: AbcClass, isPromo: boolean) => {
    const subset = tasks.filter(
      (t) =>
        t.sku.abc === abc &&
        (isPromo ? t.sku.promo !== 'Ninguna' : t.sku.promo === 'Ninguna')
    );
    const criticalSubset = subset.filter(
      (t) => t.urgency === 'Crítico' && t.sku.status !== 'Completado'
    );
    const totalBoxes = subset.reduce((s, t) => s + t.totalAdjustedDemand, 0);
    const deficitBoxes = subset
      .filter((t) => t.sku.status !== 'Completado')
      .reduce((s, t) => s + t.recommendedQty, 0);
    return {
      count: subset.length,
      subset,
      criticalCount: criticalSubset.length,
      criticalSubset,
      totalBoxes,
      deficitBoxes,
    };
  };

  const fullFilteredList = tasks.filter((t) => {
    if (selectedCell.abc !== 'ALL' && t.sku.abc !== selectedCell.abc) return false;
    if (selectedCell.promoState === 'PROMO' && t.sku.promo === 'Ninguna') return false;
    if (selectedCell.promoState === 'REGULAR' && t.sku.promo !== 'Ninguna') return false;
    return true;
  });

  const filteredList = fullFilteredList.slice(0, 60);

  return (
    <div className="space-y-6">
      {/* Matrix Grid */}
      <div className="bg-white border border-slate-200 rounded-md p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Matriz de Impacto Operativo: Clasificación ABC × Ofertas Activas
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Un producto Clase B o C en oferta multiplica su salida por ×1.75 a ×2.60 y escala automáticamente en la cola de autoelevadores.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {onOpenMonthlyAbc && (
              <button
                type="button"
                onClick={onOpenMonthlyAbc}
                className="px-3 py-1.5 text-xs font-medium text-sky-900 bg-sky-50 border border-sky-200 rounded hover:bg-sky-100 whitespace-nowrap"
              >
                Reconfigurar ABC con Consolidado Mensual
              </button>
            )}
            {(selectedCell.abc !== 'ALL' || selectedCell.promoState !== 'ALL') && (
              <button
                type="button"
                onClick={() => setSelectedCell({ abc: 'ALL', promoState: 'ALL' })}
                className="text-xs font-medium text-sky-800 hover:underline self-start sm:self-auto"
              >
                Ver toda la matriz
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse border border-slate-200 text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <th className="py-2.5 px-4 font-medium w-44">Rotación ABC</th>
                <th className="py-2.5 px-4 font-medium">
                  Con Oferta Activa (Folleto / 2x1 / FEFO)
                </th>
                <th className="py-2.5 px-4 font-medium">
                  Demanda Regular (Sin Oferta)
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {classes.map((abc) => {
                const promoStats = getCellStats(abc, true);
                const regStats = getCellStats(abc, false);
                const desc =
                  abc === 'A'
                    ? 'Alta rotación (~80% del volumen)'
                    : abc === 'B'
                    ? 'Rotación media (~15% del volumen)'
                    : 'Baja rotación (~5% del volumen)';

                const isPromoSelected =
                  selectedCell.abc === abc && selectedCell.promoState === 'PROMO';
                const isRegSelected =
                  selectedCell.abc === abc && selectedCell.promoState === 'REGULAR';

                return (
                  <tr key={abc}>
                    <td className="py-4 px-4 bg-slate-50/60 align-top">
                      <div className="font-semibold text-slate-900 text-sm">
                        Clase {abc}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{desc}</div>
                    </td>

                    <td
                      onClick={() =>
                        setSelectedCell({ abc, promoState: 'PROMO' })
                      }
                      className={`py-4 px-4 cursor-pointer transition-colors border-l border-slate-200 ${
                        isPromoSelected ? 'bg-sky-50' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedCell({ abc, promoState: 'PROMO' });
                            onOpenSkuList({
                              title: `Clase ${abc} — SKUs con Oferta Activa`,
                              subtitle: `Demanda ${promoStats.totalBoxes.toLocaleString('es-AR')} bultos · A bajar +${promoStats.deficitBoxes.toLocaleString('es-AR')}`,
                              skuIds: promoStats.subset.map((t) => t.sku.id),
                              highlightMetric: 'promo',
                            });
                          }}
                          title={`Ver listado de SKUs Clase ${abc} en oferta`}
                          className="font-semibold text-sky-900 font-mono tabular-nums text-sm hover:text-sky-700 hover:underline underline-offset-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 rounded-xs"
                        >
                          {promoStats.count} SKUs en oferta
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenSkuList({
                              title: `Clase ${abc} en Oferta — SKUs Críticos`,
                              subtitle: 'Referencias en oferta con urgencia crítica pendiente',
                              skuIds: promoStats.criticalSubset.map((t) => t.sku.id),
                              highlightMetric: 'stockout',
                            });
                          }}
                          title={`Ver SKUs críticos Clase ${abc} en oferta`}
                          className="text-[11px] font-mono tabular-nums text-red-700 hover:text-red-900 font-medium hover:underline underline-offset-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 rounded-xs"
                        >
                          {promoStats.criticalCount} críticos
                        </button>
                      </div>
                      <div className="mt-1.5 text-slate-600 font-mono tabular-nums flex items-center gap-2">
                        <span>Demanda: {promoStats.totalBoxes.toLocaleString('es-AR')} bultos</span>
                        <span aria-hidden="true">·</span>
                        <span>A bajar: +{promoStats.deficitBoxes.toLocaleString('es-AR')}</span>
                      </div>
                    </td>

                    <td
                      onClick={() =>
                        setSelectedCell({ abc, promoState: 'REGULAR' })
                      }
                      className={`py-4 px-4 cursor-pointer transition-colors border-l border-slate-200 ${
                        isRegSelected ? 'bg-sky-50' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedCell({ abc, promoState: 'REGULAR' });
                            onOpenSkuList({
                              title: `Clase ${abc} — SKUs con Demanda Regular`,
                              subtitle: `Demanda ${regStats.totalBoxes.toLocaleString('es-AR')} bultos · A bajar +${regStats.deficitBoxes.toLocaleString('es-AR')}`,
                              skuIds: regStats.subset.map((t) => t.sku.id),
                              highlightMetric: 'demand',
                            });
                          }}
                          title={`Ver listado de SKUs regulares Clase ${abc}`}
                          className="font-semibold text-slate-900 font-mono tabular-nums text-sm hover:text-sky-800 hover:underline underline-offset-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 rounded-xs"
                        >
                          {regStats.count} SKUs regulares
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenSkuList({
                              title: `Clase ${abc} Regular — SKUs Críticos`,
                              subtitle: 'Referencias regulares con urgencia crítica pendiente',
                              skuIds: regStats.criticalSubset.map((t) => t.sku.id),
                              highlightMetric: 'stockout',
                            });
                          }}
                          title={`Ver SKUs críticos regulares Clase ${abc}`}
                          className="text-[11px] font-mono tabular-nums text-red-700 hover:text-red-900 font-medium hover:underline underline-offset-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 rounded-xs"
                        >
                          {regStats.criticalCount} críticos
                        </button>
                      </div>
                      <div className="mt-1.5 text-slate-600 font-mono tabular-nums flex items-center gap-2">
                        <span>Demanda: {regStats.totalBoxes.toLocaleString('es-AR')} bultos</span>
                        <span aria-hidden="true">·</span>
                        <span>A bajar: +{regStats.deficitBoxes.toLocaleString('es-AR')}</span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Interactive Simulator List */}
      <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Simulador Rápido de Ofertas y Cambios de ABC
            </h3>
            <p className="text-xs text-slate-500">
              Activá o desactivá una promoción en cualquier SKU para recalcular al instante su demanda por ola y puntaje de prioridad.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              onOpenSkuList({
                title: `Listado Completo — Matriz ABC (${
                  selectedCell.abc === 'ALL' ? 'Todas las clases' : `Clase ${selectedCell.abc}`
                })`,
                subtitle:
                  selectedCell.promoState === 'PROMO'
                    ? 'Solo ofertas activas'
                    : selectedCell.promoState === 'REGULAR'
                      ? 'Solo demanda regular'
                      : 'Ofertas + demanda regular',
                skuIds: fullFilteredList.map((t) => t.sku.id),
              })
            }
            title="Ver el listado completo en ventana de inspección"
            className="text-xs font-mono tabular-nums text-sky-800 hover:text-sky-950 hover:underline underline-offset-2 cursor-pointer whitespace-nowrap"
          >
            Top {filteredList.length} de {fullFilteredList.length} SKUs
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium">
                <th className="py-2.5 px-3 text-right w-16">Score</th>
                <th className="py-2.5 px-3">SKU y Producto</th>
                <th className="py-2.5 px-3 w-32">Clase ABC</th>
                <th className="py-2.5 px-3 w-48">Oferta / Promoción</th>
                <th className="py-2.5 px-3 text-right w-28">Demanda Base</th>
                <th className="py-2.5 px-3 text-right w-28">Demanda Ajust.</th>
                <th className="py-2.5 px-3 text-right w-28">Bajar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredList.map((t) => (
                <tr
                  key={t.sku.id}
                  onClick={() => onSelectTask(t.sku.id)}
                  className="hover:bg-slate-50 cursor-pointer"
                >
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                    {t.score}
                  </td>
                  <td className="py-2.5 px-3">
                    <span className="font-mono text-slate-500 mr-2">{t.sku.id}</span>
                    <span className="font-medium text-slate-900">{t.sku.name}</span>
                  </td>
                  <td
                    className="py-2 px-3"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <select
                      value={t.sku.abc}
                      onChange={(e) =>
                        onUpdateSku(t.sku.id, { abc: e.target.value as AbcClass })
                      }
                      className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white text-slate-900"
                    >
                      <option value="A">Clase A</option>
                      <option value="B">Clase B</option>
                      <option value="C">Clase C</option>
                    </select>
                  </td>
                  <td
                    className="py-2 px-3"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <select
                      value={t.sku.promo}
                      onChange={(e) => {
                        const promo = e.target.value as PromoType;
                        onUpdateSku(t.sku.id, {
                          promo,
                          promoMultiplier: getPromoMultiplier(promo),
                        });
                      }}
                      className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white text-slate-900"
                    >
                      <option value="Ninguna">Regular (×1.0)</option>
                      <option value="Folleto Semanal">Folleto (×2.1)</option>
                      <option value="Oferta 2x1">Oferta 2x1 (×2.6)</option>
                      <option value="Liquidación FEFO">FEFO (×1.75)</option>
                    </select>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500">
                    {t.totalBaseDemand}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium text-slate-900">
                    {t.totalAdjustedDemand}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-sky-900">
                    {t.recommendedQty > 0 ? `+${t.recommendedQty}` : '0'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
