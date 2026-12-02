import React from 'react';
import { X, Truck, AlertTriangle, Check, Play, Pencil } from 'lucide-react';
import {
  AbcClass,
  PrioritizedTask,
  PromoType,
  ReplenishmentStatus,
  SkuItem,
} from '../types/logistics';
import { FORKLIFT_UNITS, getPromoMultiplier } from '../data/warehouseSeed';
import { formatDurationMinutes } from '../engine/prioritizationEngine';

interface SkuInspectorDrawerProps {
  task: PrioritizedTask | null;
  onClose: () => void;
  onUpdateSku: (skuId: string, patch: Partial<SkuItem>) => void;
  onCompleteReplenishment: (skuId: string, addedBoxes: number) => void;
  onEditPalletization?: (sku: SkuItem) => void;
}

export const SkuInspectorDrawer: React.FC<SkuInspectorDrawerProps> = ({
  task,
  onClose,
  onUpdateSku,
  onCompleteReplenishment,
  onEditPalletization,
}) => {
  if (!task) return null;

  const { sku, scoreBreakdown } = task;

  const breakdownItems = [
    { label: 'Riesgo de Quiebre', value: scoreBreakdown.stockout, color: 'bg-red-600' },
    { label: 'Ventana Horaria Crítica', value: scoreBreakdown.window, color: 'bg-amber-600' },
    { label: 'Antigüedad Pedido (Vence 10d)', value: scoreBreakdown.orderAge, color: 'bg-rose-600' },
    { label: 'Clasificación ABC', value: scoreBreakdown.abc, color: 'bg-sky-700' },
    { label: 'Impulso por Oferta', value: scoreBreakdown.promo, color: 'bg-indigo-600' },
    { label: 'Riesgo FEFO / Vencimiento', value: scoreBreakdown.fefo, color: 'bg-emerald-600' },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/25"
      onClick={onClose}
    >
      <aside
        className="w-full max-w-lg bg-white h-full border-l border-slate-200 flex flex-col justify-between overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
        aria-label="Detalle operativo de SKU"
      >
        <div>
          {/* Top Header */}
          <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="text-xs font-mono text-slate-500 flex items-center gap-2">
                <span>{sku.id}</span>
                {sku.category && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{sku.category}</span>
                  </>
                )}
              </div>
              <h2 className="text-base font-semibold text-slate-900 mt-1">
                {sku.name}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md"
              aria-label="Cerrar panel"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="p-6 space-y-6">
            {/* Operational Instruction */}
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs font-medium text-slate-500">
                  Instrucción Operativa Recomendada
                </span>
                <span className="text-sm font-mono font-semibold tabular-nums text-slate-900">
                  Score {task.score}/100 · {task.urgency}
                </span>
              </div>
              <p className="text-xs text-slate-800 leading-relaxed">
                {task.operationalAdvice}
              </p>
              {(task.orderExpirationAlert ||
                task.congestionAlert ||
                task.multiWaveSplit ||
                task.fefoAlert) && (
                <div
                  className={`mt-2.5 pt-2 border-t border-slate-200 flex items-start gap-2 text-xs ${
                    task.orderExpirationAlert ? 'text-rose-800' : 'text-amber-800'
                  }`}
                >
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>
                    {task.orderExpirationAlert
                      ? task.daysToOrderExpiration <= 0
                        ? `Pedido con ${sku.oldestOrderAgeDays ?? 0} días de antigüedad (alcanzó el vencimiento de 10 días del WMS).`
                        : `Pedido más viejo con ${sku.oldestOrderAgeDays ?? 0} días: vence en ${task.daysToOrderExpiration}d (regla 10 días WMS).`
                      : task.multiWaveSplit
                      ? `La demanda total (${task.totalDemandWithBuffer} bultos) supera la capacidad de la posición (${sku.pickingCapacity}). Bajar ${task.recommendedQty} ahora y programar reposición inter-ola.`
                      : task.congestionAlert
                      ? `Pasillo ${sku.aisle} en horario de picking activo. Coordinar ingreso con autoelevador.`
                      : `Lote próximo a vencer (${sku.daysToExpiry} días). Priorizar rotación FEFO.`}
                  </span>
                </div>
              )}
            </div>

            {/* Score Breakdown */}
            <div>
              <h3 className="text-xs font-semibold text-slate-900 mb-3">
                Desglose del Puntaje de Prioridad
              </h3>
              <div className="space-y-2.5">
                {breakdownItems.map((item) => (
                  <div key={item.label}>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-slate-600">{item.label}</span>
                      <span className="font-mono tabular-nums font-medium text-slate-900">
                        +{item.value} pts
                      </span>
                    </div>
                    <div className="w-full h-1.5 bg-slate-100 rounded-sm overflow-hidden">
                      <div
                        className={`h-full ${item.color}`}
                        style={{ width: `${Math.min(100, item.value * 2)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Wave by Wave Coverage */}
            <div className="border-t border-slate-200 pt-5">
              <h3 className="text-xs font-semibold text-slate-900 mb-3">
                Cobertura por Ventana de Despacho (Grupos de Sucursales)
              </h3>
              <div className="border border-slate-200 rounded-md divide-y divide-slate-200">
                {task.waveDemands.map((w) => (
                  <div
                    key={w.group.id}
                    className="px-3.5 py-2.5 flex items-center justify-between text-xs"
                  >
                    <div>
                      <div className="font-medium text-slate-900">
                        {w.group.code} · {w.group.name}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                        Picking {w.group.pickingStartTime} · Corte {w.group.cutoffTime} ({w.group.branchCount} suc.)
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      <div className="text-slate-900 font-medium">
                        {w.demand} bultos (acum. {w.cumulativeDemand})
                      </div>
                      <div
                        className={`text-[11px] font-medium ${
                          w.coveredByCurrentStock ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {w.coveredByCurrentStock
                          ? 'Cubierto con stock actual'
                          : 'Quiebre antes del corte'}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              {task.minutesToCriticalCutoff !== null && (
                <div className="mt-2 text-xs text-slate-500 font-mono tabular-nums">
                  Tiempo restante al primer corte en riesgo:{' '}
                  {formatDurationMinutes(task.minutesToCriticalCutoff)}
                </div>
              )}
            </div>

            {/* Physical Locations & Live Editable Parameters */}
            <div className="border-t border-slate-200 pt-5 space-y-4">
              <h3 className="text-xs font-semibold text-slate-900">
                Parámetros Físicos y Ajustes en Turno
              </h3>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 border border-slate-200 rounded-md">
                  <div className="text-slate-500">Ubicación Pulmón (Reserva)</div>
                  <div className="font-mono font-semibold text-slate-900 mt-0.5">
                    {sku.reserveSlot}
                  </div>
                  <div className="text-slate-500 font-mono tabular-nums mt-0.5">
                    {sku.stockReserve} bultos disp.
                  </div>
                </div>
                <div className="p-3 border border-slate-200 rounded-md">
                  <div className="text-slate-500">Posición Picking (Nivel 0)</div>
                  <div className="font-mono font-semibold text-slate-900 mt-0.5">
                    {sku.pickingSlot}
                  </div>
                  <div className="text-slate-500 font-mono tabular-nums mt-0.5">
                    Capacidad {sku.pickingCapacity} · Camada {sku.boxesPerLayer}
                  </div>
                </div>
              </div>

              <div className="p-3 border border-slate-200 rounded-md flex items-center justify-between gap-3 text-xs bg-slate-50/70">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-slate-500">
                    <span>Modalidad de Bajada:</span>
                    <span
                      className={`font-semibold ${
                        task.dropMode === 'full_pallet'
                          ? 'text-indigo-800'
                          : task.dropMode === 'full_plus_partial'
                            ? 'text-sky-800'
                            : task.dropMode === 'partial'
                              ? 'text-amber-800'
                              : 'text-slate-600'
                      }`}
                    >
                      {task.dropMode === 'full_pallet'
                        ? 'Pallet completo'
                        : task.dropMode === 'full_plus_partial'
                          ? `${task.fullPalletsCount} pallet${task.fullPalletsCount === 1 ? '' : 's'} + ${task.remainderBoxes} b. parcial`
                          : task.dropMode === 'partial'
                            ? `Parcial (${task.recommendedQty}/${task.palletBoxes} b. · ${task.palletFillPct}%)`
                            : 'Sin bajada requerida'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        sku.hasLogisticsData ? 'text-emerald-700 font-medium' : 'text-amber-700'
                      }
                    >
                      {sku.hasLogisticsData ? 'Datos logísticos cargados' : 'Coef. estimado'}
                    </span>
                  </div>
                  <div className="font-mono tabular-nums font-medium text-slate-900">
                    Coef. {sku.boxesPerPallet} bultos/plt · {sku.boxesPerLayer}×
                    {sku.layersPerPallet ??
                      Math.max(1, Math.round(sku.boxesPerPallet / Math.max(1, sku.boxesPerLayer)))}
                    {sku.unitsPerBox ? ` · UxC ${sku.unitsPerBox}` : ''}
                  </div>
                  {(sku.boxHeightCm || sku.boxWeightGrams) && (
                    <div className="text-[11px] text-slate-500 font-mono">
                      {sku.boxHeightCm && sku.boxWidthCm && sku.boxLengthCm
                        ? `${sku.boxHeightCm}×${sku.boxWidthCm}×${sku.boxLengthCm} cm`
                        : ''}
                      {sku.boxHeightCm && sku.boxWeightGrams ? ' · ' : ''}
                      {sku.boxWeightGrams ? `${(sku.boxWeightGrams / 1000).toFixed(2)} kg` : ''}
                    </div>
                  )}
                </div>
                {onEditPalletization && (
                  <button
                    type="button"
                    onClick={() => onEditPalletization(sku)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-sky-900 bg-white border border-slate-300 rounded hover:bg-slate-50 shrink-0"
                  >
                    <Pencil className="w-3 h-3" />
                    <span>Editar</span>
                  </button>
                )}
              </div>

              <div className="p-3 border border-slate-200 rounded-md flex items-center justify-between gap-3 text-xs">
                <div>
                  <div className="text-slate-500">Antigüedad del Pedido (Tope WMS 10 días)</div>
                  <div className="font-mono tabular-nums font-medium text-slate-900 mt-0.5">
                    Pedido más viejo: {sku.oldestOrderAgeDays ?? 0}d
                    {sku.oldestOrderDate ? ` (${sku.oldestOrderDate})` : ''}
                    {sku.openOrdersCount ? ` · ${sku.openOrdersCount} pedidos` : ''}
                  </div>
                </div>
                <div
                  className={`font-mono tabular-nums font-semibold ${
                    task.daysToOrderExpiration <= 2
                      ? 'text-rose-700'
                      : task.daysToOrderExpiration <= 4
                      ? 'text-amber-700'
                      : 'text-slate-700'
                  }`}
                >
                  {task.daysToOrderExpiration <= 0
                    ? 'Vencido (≥10d)'
                    : `Vence en ${task.daysToOrderExpiration}d`}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block text-xs">
                  <span className="text-slate-600 font-medium block mb-1">
                    Stock Actual en Picking (bultos)
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={sku.pickingCapacity * 2}
                    value={sku.stockPicking}
                    onChange={(e) =>
                      onUpdateSku(sku.id, {
                        stockPicking: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-700"
                  />
                </label>

                <label className="block text-xs">
                  <span className="text-slate-600 font-medium block mb-1">
                    Clasificación ABC
                  </span>
                  <select
                    value={sku.abc}
                    onChange={(e) =>
                      onUpdateSku(sku.id, { abc: e.target.value as AbcClass })
                    }
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-700"
                  >
                    <option value="A">Clase A (Alta rotación)</option>
                    <option value="B">Clase B (Media rotación)</option>
                    <option value="C">Clase C (Baja rotación)</option>
                  </select>
                </label>

                <label className="block text-xs">
                  <span className="text-slate-600 font-medium block mb-1">
                    Oferta / Promoción Activa
                  </span>
                  <select
                    value={sku.promo}
                    onChange={(e) => {
                      const promo = e.target.value as PromoType;
                      onUpdateSku(sku.id, {
                        promo,
                        promoMultiplier: getPromoMultiplier(promo),
                      });
                    }}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-700"
                  >
                    <option value="Ninguna">Sin Oferta (×1.0)</option>
                    <option value="Folleto Semanal">Folleto Semanal (×2.1)</option>
                    <option value="Oferta 2x1">Oferta 2x1 (×2.6)</option>
                    <option value="Liquidación FEFO">Liquidación FEFO (×1.75)</option>
                  </select>
                </label>

                <label className="block text-xs">
                  <span className="text-slate-600 font-medium block mb-1">
                    Equipo Asignado
                  </span>
                  <select
                    value={sku.assignedForklift || ''}
                    onChange={(e) =>
                      onUpdateSku(sku.id, {
                        assignedForklift: e.target.value || null,
                      })
                    }
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-700"
                  >
                    <option value="">Sin asignar</option>
                    {FORKLIFT_UNITS.map((unit) => (
                      <option key={unit} value={unit}>
                        {unit}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block text-xs sm:col-span-2">
                  <span className="text-slate-600 font-medium block mb-1">
                    Antigüedad Pedido Más Viejo (días · Vencimiento WMS a los 10 días)
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={15}
                    value={sku.oldestOrderAgeDays ?? 0}
                    onChange={(e) =>
                      onUpdateSku(sku.id, {
                        oldestOrderAgeDays: Math.max(0, Math.min(15, Number(e.target.value) || 0)),
                      })
                    }
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-700"
                  />
                </label>
              </div>
            </div>
          </div>
        </div>

        {/* Footer Execution Actions */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3 shrink-0">
          <div className="text-xs font-mono tabular-nums text-slate-600">
            Bajada sugerida:{' '}
            <strong className="text-slate-900">
              +{task.recommendedQty} bultos
            </strong>{' '}
            ({task.recommendedPallets} plt)
          </div>
          <div className="flex items-center gap-2">
            {sku.status !== 'En Proceso' && sku.status !== 'Completado' && (
              <button
                type="button"
                onClick={() =>
                  onUpdateSku(sku.id, {
                    status: 'En Proceso' as ReplenishmentStatus,
                    assignedForklift: sku.assignedForklift || FORKLIFT_UNITS[0],
                  })
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-sky-800 bg-white border border-sky-300 rounded-md hover:bg-sky-50"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Enviar Autoelevador</span>
              </button>
            )}
            {sku.status !== 'Completado' ? (
              <button
                type="button"
                onClick={() => onCompleteReplenishment(sku.id, task.recommendedQty)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Confirmar Bajada (+{task.recommendedQty})</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onUpdateSku(sku.id, { status: 'Pendiente' })}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100"
              >
                <Truck className="w-3.5 h-3.5" />
                <span>Reabrir Orden</span>
              </button>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
};
