import React from 'react';
import { BranchGroup, PrioritizedTask, SkuItem } from '../types/logistics';
import {
  formatDurationMinutes,
  parseTimeToMinutes,
} from '../engine/prioritizationEngine';
import { KpiInfoButton } from './KpiInfoButton';
import { SkuDrilldownPayload } from './SkuDrilldownModal';

interface KpiStripProps {
  tasks: PrioritizedTask[];
  allSkus: SkuItem[];
  totalCatalogCount: number;
  branchGroups: BranchGroup[];
  currentTimeMinutes: number;
  onOpenSkuList: (payload: SkuDrilldownPayload) => void;
}

export const KpiStrip: React.FC<KpiStripProps> = ({
  tasks,
  allSkus,
  totalCatalogCount,
  branchGroups,
  currentTimeMinutes,
  onOpenSkuList,
}) => {
  const activeCount = tasks.length;
  const pendingReplenish = tasks.filter(
    (t) => t.netDeficit > 0 && t.sku.status !== 'Completado'
  );
  const criticalTasks = pendingReplenish.filter((t) => t.urgency === 'Crítico');
  const promoAffectedPending = pendingReplenish.filter(
    (t) => t.sku.promo !== 'Ninguna'
  );
  const zeroPickingPending = pendingReplenish.filter(
    (t) => t.sku.stockPicking === 0
  );
  const orderExpPending = pendingReplenish.filter((t) => t.orderExpirationAlert);
  const multiWavePending = pendingReplenish.filter((t) => t.multiWaveSplit);

  const totalBoxesToReplenish = pendingReplenish.reduce(
    (acc, t) => acc + t.recommendedQty,
    0
  );
  const totalPalletsEq = pendingReplenish.reduce(
    (acc, t) => acc + t.recommendedPallets,
    0
  );

  // Find next upcoming active branch group cutoff
  const upcomingGroup = [...branchGroups]
    .filter((g) => g.active && parseTimeToMinutes(g.cutoffTime) > currentTimeMinutes)
    .sort((a, b) => parseTimeToMinutes(a.cutoffTime) - parseTimeToMinutes(b.cutoffTime))[0];

  const minutesRemaining = upcomingGroup
    ? parseTimeToMinutes(upcomingGroup.cutoffTime) - currentTimeMinutes
    : null;

  const nextWaveShortageTasks = upcomingGroup
    ? pendingReplenish.filter((t) => t.criticalGroup?.id === upcomingGroup.id)
    : [];

  return (
    <section
      aria-label="Indicadores operativos del turno"
      className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 bg-white border border-slate-200 rounded-md divide-y sm:divide-y-0 sm:divide-x divide-slate-200"
    >
      {/* KPI 1 */}
      <div className="p-4">
        <div className="flex items-center justify-between gap-1.5 mb-1">
          <span className="text-xs font-medium text-slate-500">
            SKUs Activos en el Día
          </span>
          <KpiInfoButton
            title="SKUs Activos en el Día"
            description="Cantidad de referencias habilitadas hoy en las posiciones de picking del depósito (sin tope diario ni mensual)."
            formula="Activos hoy / Total de SKUs en catálogo"
            actionTip="Hacé clic en cualquier número para visualizar el listado exacto de esos SKUs."
          />
        </div>
        <div className="flex items-baseline gap-2">
          <button
            type="button"
            onClick={() =>
              onOpenSkuList({
                title: 'SKUs Activos en el Día',
                subtitle: 'Referencias habilitadas hoy en la operación de cámara',
                skuIds: tasks.map((t) => t.sku.id),
                goToTab: { tab: 'queue', label: 'Ver en Cola' },
              })
            }
            title="Ver listado de SKUs activos hoy"
            className="text-2xl font-semibold text-slate-900 font-mono tabular-nums hover:text-sky-800 hover:underline underline-offset-4 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 rounded-xs"
          >
            {activeCount.toLocaleString('es-AR')}
          </button>
          <span className="text-xs text-slate-500">SKUs activos</span>
        </div>
        <div className="mt-1.5 text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() =>
              onOpenSkuList({
                title: 'Catálogo Completo de SKUs',
                subtitle: 'Todas las referencias registradas actualmente en stock/catálogo',
                skuIds: allSkus.map((s) => s.id),
                goToTab: { tab: 'catalog', label: 'Ir al Catálogo' },
              })
            }
            title="Ver todos los SKUs del catálogo"
            className="hover:text-sky-800 hover:underline underline-offset-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 rounded-xs"
          >
            Catálogo: <span className="font-mono tabular-nums font-medium">{totalCatalogCount.toLocaleString('es-AR')}</span> SKUs
          </button>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() =>
              onOpenSkuList({
                title: 'SKUs que Requieren Bajada a Picking',
                subtitle: 'Referencias con déficit neto pendiente de reaprovisionamiento',
                skuIds: pendingReplenish.map((t) => t.sku.id),
                highlightMetric: 'demand',
                goToTab: { tab: 'queue', label: 'Ver Cola' },
              })
            }
            title="Ver listado de SKUs que requieren baja"
            className="hover:text-sky-800 hover:underline underline-offset-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 rounded-xs"
          >
            <span className="font-mono tabular-nums font-medium">{pendingReplenish.length}</span> requieren baja
          </button>
        </div>
      </div>

      {/* KPI 2 */}
      <div className="p-4">
        <div className="flex items-center justify-between gap-1.5 mb-1">
          <span className="text-xs font-medium text-slate-500">
            Prioridad Crítica (Quiebre Inminente)
          </span>
          <KpiInfoButton
            title="Prioridad Crítica (Quiebre Inminente)"
            description="SKUs cuyo stock en picking está en cero, tienen pedidos con 8 o más días próximos al vencimiento WMS (10 días), margen ≤ 20 min antes del corte o puntaje crítico."
            formula="Score ≥ 76 · Stock Picking = 0 · Pedido ≥ 8d (tope 10d) · Holgura ≤ 20 min"
            actionTip="Hacé clic en el contador o en los sub-indicadores para abrir el listado exacto de SKUs."
          />
        </div>
        <div className="flex items-baseline gap-2">
          <button
            type="button"
            onClick={() =>
              onOpenSkuList({
                title: 'SKUs en Prioridad Crítica (Quiebre Inminente)',
                subtitle: 'Urgencia Crítica pendiente de reposición inmediata',
                skuIds: criticalTasks.map((t) => t.sku.id),
                highlightMetric: 'stockout',
                goToTab: { tab: 'queue', label: 'Ver en Cola' },
              })
            }
            title="Ver listado de SKUs en prioridad crítica"
            className={`text-2xl font-semibold font-mono tabular-nums hover:underline underline-offset-4 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 rounded-xs ${
              criticalTasks.length > 0
                ? 'text-red-700 hover:text-red-800'
                : 'text-emerald-700 hover:text-emerald-800'
            }`}
          >
            {criticalTasks.length}
          </button>
          <span className="text-xs text-slate-500">SKUs urgentes</span>
        </div>
        <div className="mt-1.5 text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() =>
              onOpenSkuList({
                title: 'SKUs en Oferta Pendientes de Reposición',
                subtitle: 'Artículos con promoción activa (Folleto / 2x1 / FEFO) y déficit en picking',
                skuIds: promoAffectedPending.map((t) => t.sku.id),
                highlightMetric: 'promo',
                goToTab: { tab: 'abc-promo', label: 'Ver Matriz Ofertas' },
              })
            }
            title="Ver SKUs en oferta que requieren reposición"
            className="hover:text-sky-800 hover:underline underline-offset-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 rounded-xs"
          >
            <span className="font-mono tabular-nums font-medium">{promoAffectedPending.length}</span> en oferta
          </button>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() =>
              onOpenSkuList({
                title: 'SKUs con Stock en Cero en Picking',
                subtitle: 'Referencias con demanda pendiente y 0 bultos en posición de picking',
                skuIds: zeroPickingPending.map((t) => t.sku.id),
                highlightMetric: 'stockout',
              })
            }
            title="Ver SKUs en cero en picking"
            className="hover:text-red-700 hover:underline underline-offset-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 rounded-xs"
          >
            <span className="font-mono tabular-nums font-medium">{zeroPickingPending.length}</span> en cero
          </button>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() =>
              onOpenSkuList({
                title: 'SKUs con Pedidos ≥ 8 Días (Próximos a Vencimiento WMS)',
                subtitle: 'Artículos con pedidos abiertos cerca del tope de 10 días del WMS',
                skuIds: orderExpPending.map((t) => t.sku.id),
                highlightMetric: 'orderAge',
              })
            }
            title="Ver SKUs con pedidos de 8 o más días"
            className="text-rose-700 font-medium hover:text-rose-900 hover:underline underline-offset-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 rounded-xs"
          >
            <span className="font-mono tabular-nums">{orderExpPending.length}</span> ped. ≥8d
          </button>
        </div>
      </div>

      {/* KPI 3 */}
      <div className="p-4">
        <div className="flex items-center justify-between gap-1.5 mb-1">
          <span className="text-xs font-medium text-slate-500">
            Volumen Pendiente a Reponer
          </span>
          <KpiInfoButton
            title="Volumen Pendiente a Reponer"
            description="Suma total de bultos y su equivalente en pallets que deben bajarse desde pulmón a picking para cubrir la demanda de las olas más el buffer de seguridad."
            formula="Σ min(Espacio Picking, Demanda con Buffer − Stock Picking)"
            actionTip="Compará los pallets equivalentes contra la capacidad de movimientos por hora de tus autoelevadores."
          />
        </div>
        <div className="flex items-baseline gap-2">
          <button
            type="button"
            onClick={() =>
              onOpenSkuList({
                title: 'SKUs con Volumen Pendiente a Reponer',
                subtitle: `${totalBoxesToReplenish.toLocaleString('es-AR')} bultos (~${totalPalletsEq.toFixed(1)} pallets eq.) distribuidos en ${pendingReplenish.length} SKUs`,
                skuIds: pendingReplenish.map((t) => t.sku.id),
                highlightMetric: 'demand',
              })
            }
            title="Ver SKUs que componen el volumen pendiente a reponer"
            className="text-2xl font-semibold text-slate-900 font-mono tabular-nums hover:text-sky-800 hover:underline underline-offset-4 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 rounded-xs"
          >
            {totalBoxesToReplenish.toLocaleString('es-AR')}
          </button>
          <span className="text-xs text-slate-500">bultos</span>
        </div>
        <div className="mt-1.5 text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
          <span className="font-mono tabular-nums">
            ~{totalPalletsEq.toFixed(1)} pallets eq.
          </span>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() =>
              onOpenSkuList({
                title: 'SKUs con Doble Bajada (Multi-Ola)',
                subtitle: 'La demanda supera la capacidad de la posición de picking y requiere más de una bajada',
                skuIds: multiWavePending.map((t) => t.sku.id),
                highlightMetric: 'demand',
              })
            }
            title="Ver SKUs que requieren doble bajada"
            className="hover:text-sky-800 hover:underline underline-offset-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 rounded-xs"
          >
            <span className="font-mono tabular-nums font-medium">{multiWavePending.length}</span> doble bajada
          </button>
        </div>
      </div>

      {/* KPI 4 */}
      <div className="p-4">
        <div className="flex items-center justify-between gap-1.5 mb-1">
          <span className="text-xs font-medium text-slate-500">
            Próximo Corte Crítico
          </span>
          <KpiInfoButton
            align="right"
            title="Próximo Corte Crítico"
            description="Hora límite (cut-off) de la siguiente ola de sucursales activa según el reloj operativo de cámara, junto a los SKUs en riesgo para ese despacho."
            formula="Cut-Off Ola − Reloj Operativo Actual"
            actionTip="Hacé clic en los SKUs en riesgo para inspeccionar cuáles cortan en la próxima ola."
          />
        </div>
        {upcomingGroup ? (
          <>
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
                {upcomingGroup.cutoffTime}
              </span>
              <span
                className={`text-xs font-medium font-mono tabular-nums ${
                  minutesRemaining !== null && minutesRemaining <= upcomingGroup.leadTimeMinutes
                    ? 'text-red-700'
                    : 'text-amber-700'
                }`}
              >
                en {minutesRemaining !== null ? formatDurationMinutes(minutesRemaining) : '-'}
              </span>
            </div>
            <div className="mt-1.5 text-xs text-slate-500 truncate">
              {upcomingGroup.code} · {upcomingGroup.name} (
              <button
                type="button"
                onClick={() =>
                  onOpenSkuList({
                    title: `SKUs en Riesgo — ${upcomingGroup.code} (${upcomingGroup.name})`,
                    subtitle: `Corte ${upcomingGroup.cutoffTime} · SKUs cuya ola crítica es ${upcomingGroup.name}`,
                    skuIds: nextWaveShortageTasks.map((t) => t.sku.id),
                    highlightMetric: 'stockout',
                    goToTab: { tab: 'waves', label: 'Ver Ventanas' },
                  })
                }
                title={`Ver listado de SKUs en riesgo para ${upcomingGroup.name}`}
                className={`font-mono tabular-nums font-medium hover:underline underline-offset-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 rounded-xs ${
                  nextWaveShortageTasks.length > 0
                    ? 'text-red-700 hover:text-red-800'
                    : 'text-slate-700 hover:text-sky-800'
                }`}
              >
                {nextWaveShortageTasks.length} SKUs en riesgo
              </button>
              )
            </div>
          </>
        ) : (
          <>
            <div className="text-2xl font-semibold text-slate-900 font-mono">
              Cierre Turno
            </div>
            <div className="mt-1.5 text-xs text-slate-500">
              Todas las ventanas del día fueron superadas
            </div>
          </>
        )}
      </div>
    </section>
  );
};

