import React from 'react';
import { RotateCcw } from 'lucide-react';
import { EngineWeights, PrioritizedTask } from '../types/logistics';
import { DEFAULT_ENGINE_WEIGHTS } from '../data/warehouseSeed';
import { SkuDrilldownPayload } from './SkuDrilldownModal';

interface EngineCalibrationViewProps {
  weights: EngineWeights;
  onChangeWeights: (patch: Partial<EngineWeights>) => void;
  onResetWeights: () => void;
  topTasks: PrioritizedTask[];
  onSelectSku: (skuId: string) => void;
  onOpenSkuList: (payload: SkuDrilldownPayload) => void;
}

export const EngineCalibrationView: React.FC<EngineCalibrationViewProps> = ({
  weights,
  onChangeWeights,
  onResetWeights,
  topTasks,
  onSelectSku,
  onOpenSkuList,
}) => {
  const orderAgeWeight = weights.orderAgeWeight ?? 20;
  const totalWeight =
    weights.stockoutWeight +
    weights.windowWeight +
    orderAgeWeight +
    weights.abcWeight +
    weights.promoWeight +
    weights.fefoWeight;

  const sliders: Array<{
    key: keyof Pick<
      EngineWeights,
      | 'stockoutWeight'
      | 'windowWeight'
      | 'orderAgeWeight'
      | 'abcWeight'
      | 'promoWeight'
      | 'fefoWeight'
    >;
    label: string;
    description: string;
    value: number;
  }> = [
    {
      key: 'stockoutWeight',
      label: 'Riesgo de Quiebre en Picking',
      description:
        'Penaliza posiciones en cero o con cobertura menor a la demanda acumulada de la ola crítica.',
      value: weights.stockoutWeight,
    },
    {
      key: 'windowWeight',
      label: 'Urgencia de Ventana Horaria (Cut-off)',
      description:
        'Prioriza SKUs cuya primera ola sin stock cierra pronto (descontando lead time de preparación).',
      value: weights.windowWeight,
    },
    {
      key: 'orderAgeWeight',
      label: 'Antigüedad de Pedidos (Vence a los 10 días)',
      description:
        'Ponderación para evitar que los pedidos pendientes superen los 10 días de vida en el WMS (escala fuerte desde día 6 y crítica desde día 8).',
      value: orderAgeWeight,
    },
    {
      key: 'abcWeight',
      label: 'Impacto Clasificación ABC',
      description:
        'Pondera rotación histórica (Clase A evita detener múltiples preparadores simultáneamente).',
      value: weights.abcWeight,
    },
    {
      key: 'promoWeight',
      label: 'Aceleración por Oferta / Folleto',
      description:
        'Eleva la prioridad de SKUs en Folleto, 2x1 o Liquidación cuyo pico de salida exige reabastecimiento continuo.',
      value: weights.promoWeight,
    },
    {
      key: 'fefoWeight',
      label: 'Control FEFO / Vencimiento Cercano',
      description:
        'Prioriza rotación de mercadería refrigerada con vida útil menor o igual a 4–7 días.',
      value: weights.fefoWeight,
    },
  ];

  const pendingAll = topTasks.filter(
    (t) => t.netDeficit > 0 && t.sku.status !== 'Completado'
  );
  const previewTop = pendingAll.slice(0, 8);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Calibration Controls */}
      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-md p-5 space-y-6">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Ponderación del Algoritmo de Reaprovisionamiento
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Ajustá los pesos relativos (el motor normaliza automáticamente la escala final de 0 a 100).
            </p>
          </div>
          <button
            type="button"
            onClick={onResetWeights}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Valores Estándar</span>
          </button>
        </div>

        <div className="space-y-5">
          {sliders.map((s) => {
            const normalizedPct =
              totalWeight > 0 ? Math.round((s.value / totalWeight) * 100) : 0;
            return (
              <div key={s.key}>
                <div className="flex items-baseline justify-between gap-2 mb-1">
                  <span className="text-xs font-medium text-slate-900">
                    {s.label}
                  </span>
                  <span className="text-xs font-mono tabular-nums text-sky-900 font-semibold">
                    {s.value} pts ({normalizedPct}% del peso)
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={60}
                  step={5}
                  value={s.value}
                  onChange={(e) =>
                    onChangeWeights({ [s.key]: Number(e.target.value) })
                  }
                  className="w-full accent-sky-800 cursor-pointer"
                />
                <p className="text-[11px] text-slate-500 mt-1">{s.description}</p>
              </div>
            );
          })}
        </div>

        {/* Operational Rules */}
        <div className="border-t border-slate-200 pt-5 space-y-4">
          <h3 className="text-xs font-semibold text-slate-900">
            Reglas Físicas de Cámara y Autoelevadores
          </h3>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-slate-700 font-medium">
                Buffer de Seguridad sobre Demanda (%)
              </span>
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                +{weights.safetyBufferPct}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={35}
              step={5}
              value={weights.safetyBufferPct}
              onChange={(e) =>
                onChangeWeights({ safetyBufferPct: Number(e.target.value) })
              }
              className="w-full accent-sky-800 cursor-pointer"
            />
            <p className="text-[11px] text-slate-500 mt-0.5">
              Recomendado 15% para amortiguar diferencias de pesaje o pedidos de última hora en sucursales.
            </p>
          </div>

          <label className="flex items-start gap-2.5 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={weights.roundToLayer}
              onChange={(e) =>
                onChangeWeights({ roundToLayer: e.target.checked })
              }
              className="mt-0.5 rounded border-slate-300 text-sky-800 focus:ring-sky-700"
            />
            <span>
              <strong className="text-slate-900 block">
                Redondear bajada a camada completa (Layer Picking)
              </strong>
              <span className="text-slate-500">
                Evita manipular bultos sueltos en altura siempre que la camada quepa en la posición de picking.
              </span>
            </span>
          </label>

          <label className="flex items-start gap-2.5 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={weights.congestionWindowAvoidance}
              onChange={(e) =>
                onChangeWeights({ congestionWindowAvoidance: e.target.checked })
              }
              className="mt-0.5 rounded border-slate-300 text-sky-800 focus:ring-sky-700"
            />
            <span>
              <strong className="text-slate-900 block">
                Alertar congestión en pasillos durante picking activo
              </strong>
              <span className="text-slate-500">
                Señaliza cuando un pasillo está ocupado por preparadores de la ola en curso para coordinar el ingreso del reach.
              </span>
            </span>
          </label>
        </div>
      </div>

      {/* Live Top-8 Ranking Impact Preview */}
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-md overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Vista Previa en Tiempo Real (Top 8 Prioridades)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Base recomendada: {DEFAULT_ENGINE_WEIGHTS.stockoutWeight}/
              {DEFAULT_ENGINE_WEIGHTS.windowWeight}/
              {DEFAULT_ENGINE_WEIGHTS.orderAgeWeight}/
              {DEFAULT_ENGINE_WEIGHTS.abcWeight}/
              {DEFAULT_ENGINE_WEIGHTS.promoWeight}/
              {DEFAULT_ENGINE_WEIGHTS.fefoWeight}
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              onOpenSkuList({
                title: 'Ranking Completo de Prioridades (Motor Calibrado)',
                subtitle: `${pendingAll.length} SKUs ordenados con la ponderación actual`,
                skuIds: pendingAll.map((t) => t.sku.id),
                goToTab: { tab: 'queue', label: 'Ver Cola' },
              })
            }
            title="Ver ranking completo de SKUs pendientes"
            className="text-xs font-mono tabular-nums font-medium text-sky-800 hover:text-sky-950 hover:underline underline-offset-2 cursor-pointer whitespace-nowrap"
          >
            {pendingAll.length} SKUs
          </button>
        </div>

        <div className="divide-y divide-slate-200">
          {previewTop.map((t, index) => (
            <button
              key={t.sku.id}
              type="button"
              onClick={() => onSelectSku(t.sku.id)}
              className="w-full text-left px-5 py-3 flex items-start justify-between gap-3 text-xs hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-slate-500 font-mono tabular-nums">
                  <span className="font-semibold text-slate-900">#{index + 1}</span>
                  <span>{t.sku.id}</span>
                  <span aria-hidden="true">·</span>
                  <span>Clase {t.sku.abc}</span>
                  {(t.sku.oldestOrderAgeDays ?? 0) > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          (t.sku.oldestOrderAgeDays ?? 0) >= 8
                            ? 'text-red-700 font-semibold'
                            : 'text-slate-600'
                        }
                      >
                        Ped. {t.sku.oldestOrderAgeDays}d/10d
                      </span>
                    </>
                  )}
                  {t.sku.promo !== 'Ninguna' && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-sky-800 font-medium">{t.sku.promo}</span>
                    </>
                  )}
                </div>
                <div className="font-medium text-slate-900 truncate mt-0.5">
                  {t.sku.name}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {t.criticalGroup
                    ? `Corte ${t.criticalGroup.code} (${t.criticalGroup.cutoffTime})`
                    : 'Cobertura de buffer'}{' '}
                  · Bajar +{t.recommendedQty} bultos
                </div>
              </div>
              <div className="text-right font-mono tabular-nums shrink-0">
                <div className="text-sm font-semibold text-red-700">{t.score}</div>
                <div className="text-[11px] text-slate-500">{t.urgency}</div>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
