import React from 'react';
import { Calendar, Settings2 } from 'lucide-react';
import {
  BranchGroup,
  BranchRecord,
  PrioritizedTask,
  WeekDay,
} from '../types/logistics';
import { WEEK_DAYS } from '../data/warehouseSeed';
import {
  formatDurationMinutes,
  parseTimeToMinutes,
} from '../engine/prioritizationEngine';
import { SkuDrilldownPayload } from './SkuDrilldownModal';

interface BranchGroupsViewProps {
  branchGroups: BranchGroup[];
  branches: BranchRecord[];
  operatingDay: WeekDay | 'ALL';
  onChangeOperatingDay: (day: WeekDay | 'ALL') => void;
  onOpenZonesDays: () => void;
  tasks: PrioritizedTask[];
  currentTimeMinutes: number;
  onUpdateGroup: (groupId: string, patch: Partial<BranchGroup>) => void;
  onOpenSkuList: (payload: SkuDrilldownPayload) => void;
}

export const BranchGroupsView: React.FC<BranchGroupsViewProps> = ({
  branchGroups,
  branches,
  operatingDay,
  onChangeOperatingDay,
  onOpenZonesDays,
  tasks,
  currentTimeMinutes,
  onUpdateGroup,
  onOpenSkuList,
}) => {
  const timelineStart = 2 * 60 + 30; // 02:30
  const timelineEnd = 15 * 60; // 15:00
  const timelineSpan = timelineEnd - timelineStart;

  const toPct = (mins: number) =>
    Math.max(0, Math.min(100, ((mins - timelineStart) / timelineSpan) * 100));

  const sortedGroups = [...branchGroups].sort(
    (a, b) => parseTimeToMinutes(a.cutoffTime) - parseTimeToMinutes(b.cutoffTime)
  );

  return (
    <div className="space-y-6">
      {/* Day & Zone Structure Bar (Bahía, Comodoro, Valle, Zona) */}
      <div className="bg-white border border-slate-200 rounded-md p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Calendar className="w-4 h-4 text-sky-800 shrink-0" />
          <span className="font-medium text-slate-700">
            Día operativo ({branches.filter((b) => b.active).length} sucursales activas en red):
          </span>
          <div className="inline-flex flex-wrap items-center gap-1">
            {WEEK_DAYS.map((d) => (
              <button
                key={d.key}
                type="button"
                onClick={() => onChangeOperatingDay(d.key)}
                className={`px-2.5 py-1 rounded border font-mono text-xs transition-colors ${
                  operatingDay === d.key
                    ? 'bg-sky-800 text-white border-sky-800 font-semibold'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {d.key}
              </button>
            ))}
            <button
              type="button"
              onClick={() => onChangeOperatingDay('ALL')}
              className={`px-2.5 py-1 rounded border text-xs transition-colors ${
                operatingDay === 'ALL'
                  ? 'bg-sky-800 text-white border-sky-800 font-semibold'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              Todas
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenZonesDays}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-sky-900 bg-sky-50 border border-sky-200 rounded-md hover:bg-sky-100 whitespace-nowrap self-start lg:self-auto"
        >
          <Settings2 className="w-3.5 h-3.5 shrink-0" />
          <span>Configurar Zonas y Días ({branches.length} suc.)</span>
        </button>
      </div>

      {/* Visual Dispatch Timeline */}
      <div className="bg-white border border-slate-200 rounded-md p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Línea de Tiempo de Ventanas de Picking y Cortes (Bahía · Comodoro · Valle · Zona)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              La franja azul indica la ventana de preparación; la marca roja señala el cierre de despacho (cut-off).
            </p>
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-700">
            Hora actual simulada:{' '}
            <strong>
              {String(Math.floor(currentTimeMinutes / 60)).padStart(2, '0')}:
              {String(currentTimeMinutes % 60).padStart(2, '0')} hs
            </strong>
          </div>
        </div>

        {/* Hour Grid Header */}
        <div className="relative h-6 border-b border-slate-200 text-[11px] font-mono tabular-nums text-slate-400 mb-3">
          {['03:00', '05:00', '07:00', '09:00', '11:00', '13:00', '15:00'].map((h) => {
            const left = toPct(parseTimeToMinutes(h));
            return (
              <span
                key={h}
                style={{ left: `${left}%` }}
                className="absolute -translate-x-1/2 top-0"
              >
                {h}
              </span>
            );
          })}
        </div>

        {/* Bars */}
        <div className="relative space-y-3 py-1">
          {/* Current time vertical marker */}
          <div
            style={{ left: `${toPct(currentTimeMinutes)}%` }}
            className="absolute top-0 bottom-0 w-px bg-red-600 z-10 pointer-events-none"
          />

          {sortedGroups.map((g) => {
            const startM = parseTimeToMinutes(g.pickingStartTime);
            const cutoffM = parseTimeToMinutes(g.cutoffTime);
            const leadStartM = Math.max(timelineStart, cutoffM - g.leadTimeMinutes);
            const leftPct = toPct(startM);
            const widthPct = Math.max(2, toPct(cutoffM) - leftPct);
            const leadPct = toPct(leadStartM);

            return (
              <div key={g.id} className="grid grid-cols-12 items-center gap-3">
                <div className="col-span-12 md:col-span-3 text-xs">
                  <div className="font-medium text-slate-900">
                    {g.code} · {g.name}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {g.branchCount} sucursales
                  </div>
                </div>
                <div className="col-span-12 md:col-span-9 relative h-7 bg-slate-100 rounded border border-slate-200 overflow-hidden">
                  {g.active && (
                    <>
                      <div
                        style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                        className="absolute top-1 bottom-1 bg-sky-200/80 border border-sky-400 rounded-xs"
                        title={`Picking ${g.pickingStartTime} a ${g.cutoffTime}`}
                      />
                      <div
                        style={{
                          left: `${leadPct}%`,
                          width: `${Math.max(1, toPct(cutoffM) - leadPct)}%`,
                        }}
                        className="absolute top-1 bottom-1 bg-amber-300/60 border-r-2 border-red-600"
                        title={`Margen crítico (${g.leadTimeMinutes} min antes del corte)`}
                      />
                    </>
                  )}
                  <span className="relative z-10 px-2 leading-7 text-[11px] font-mono tabular-nums text-slate-800">
                    {g.active
                      ? `${g.pickingStartTime} → Corte ${g.cutoffTime}`
                      : 'Grupo desactivado hoy'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Editable Branch Group Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {sortedGroups.map((group) => {
          const cutoffMins = parseTimeToMinutes(group.cutoffTime);
          const remaining = cutoffMins - currentTimeMinutes;

          const groupSkus = tasks.filter((t) => (t.sku.demandByGroup[group.id] || 0) > 0);
          const groupTotalBoxes = groupSkus.reduce(
            (sum, t) =>
              sum + Math.round((t.sku.demandByGroup[group.id] || 0) * t.sku.promoMultiplier),
            0
          );
          const criticalForThisWave = tasks.filter(
            (t) =>
              t.netDeficit > 0 &&
              t.sku.status !== 'Completado' &&
              t.criticalGroup?.id === group.id
          );

          return (
            <div
              key={group.id}
              className={`bg-white border border-slate-200 rounded-md p-5 space-y-4 ${
                !group.active ? 'opacity-65' : ''
              }`}
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="text-xs font-mono text-sky-800 font-semibold">
                    {group.code}
                  </div>
                  <h3 className="text-base font-semibold text-slate-900 mt-0.5">
                    {group.name}
                  </h3>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {group.regionLabel}
                  </div>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={group.active}
                    onChange={(e) =>
                      onUpdateGroup(group.id, { active: e.target.checked })
                    }
                    className="rounded border-slate-300 text-sky-800 focus:ring-sky-700"
                  />
                  <span>Activa hoy</span>
                </label>
              </div>

              {/* Wave Metrics */}
              <div className="grid grid-cols-3 gap-3 py-3 border-y border-slate-100 text-xs">
                <div>
                  <div className="text-slate-500">Demanda de la Ola</div>
                  <div className="font-mono tabular-nums font-semibold text-slate-900 text-sm mt-0.5">
                    {groupTotalBoxes.toLocaleString('es-AR')} bultos
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onOpenSkuList({
                        title: `SKUs en Ola ${group.code} · ${group.name}`,
                        subtitle: `${groupTotalBoxes.toLocaleString('es-AR')} bultos pedidos · Corte ${group.cutoffTime}`,
                        skuIds: groupSkus.map((t) => t.sku.id),
                        highlightMetric: 'demand',
                      })
                    }
                    title={`Ver listado de SKUs pedidos en ${group.name}`}
                    className="text-[11px] text-sky-800 hover:text-sky-950 hover:underline underline-offset-2 font-mono tabular-nums font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 rounded-xs"
                  >
                    {groupSkus.length} SKUs distintos
                  </button>
                </div>
                <div>
                  <div className="text-slate-500">SKUs con Quiebre</div>
                  <button
                    type="button"
                    onClick={() =>
                      onOpenSkuList({
                        title: `SKUs con Quiebre — ${group.code} (${group.name})`,
                        subtitle: `Referencias sin cobertura en picking para el corte de las ${group.cutoffTime}`,
                        skuIds: criticalForThisWave.map((t) => t.sku.id),
                        highlightMetric: 'stockout',
                        goToTab: { tab: 'queue', label: 'Ver en Cola' },
                      })
                    }
                    title={`Ver SKUs sin cobertura en ${group.name}`}
                    className={`font-mono tabular-nums font-semibold text-sm mt-0.5 hover:underline underline-offset-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 rounded-xs ${
                      criticalForThisWave.length > 0
                        ? 'text-red-700 hover:text-red-800'
                        : 'text-emerald-700 hover:text-emerald-800'
                    }`}
                  >
                    {criticalForThisWave.length} órdenes
                  </button>
                  <div className="text-[11px] text-slate-500">sin cobertura</div>
                </div>
                <div>
                  <div className="text-slate-500">Tiempo al Corte</div>
                  <div
                    className={`font-mono tabular-nums font-semibold text-sm mt-0.5 ${
                      remaining <= group.leadTimeMinutes
                        ? 'text-red-700'
                        : 'text-slate-900'
                    }`}
                  >
                    {formatDurationMinutes(remaining)}
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                    Lead {group.leadTimeMinutes} min
                  </div>
                </div>
              </div>

              {/* Editable Schedule Parameters */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <label className="block">
                  <span className="text-slate-500 block mb-1">Inicio Picking</span>
                  <input
                    type="time"
                    value={group.pickingStartTime}
                    onChange={(e) =>
                      onUpdateGroup(group.id, { pickingStartTime: e.target.value })
                    }
                    className="w-full px-2.5 py-1.5 font-mono border border-slate-300 rounded text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-700"
                  />
                </label>
                <label className="block">
                  <span className="text-slate-500 block mb-1">Hora Corte</span>
                  <input
                    type="time"
                    value={group.cutoffTime}
                    onChange={(e) =>
                      onUpdateGroup(group.id, { cutoffTime: e.target.value })
                    }
                    className="w-full px-2.5 py-1.5 font-mono border border-slate-300 rounded text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-700"
                  />
                </label>
                <label className="block">
                  <span className="text-slate-500 block mb-1">Lead Time (min)</span>
                  <input
                    type="number"
                    min={15}
                    max={180}
                    step={5}
                    value={group.leadTimeMinutes}
                    onChange={(e) =>
                      onUpdateGroup(group.id, {
                        leadTimeMinutes: Math.max(15, Number(e.target.value) || 45),
                      })
                    }
                    className="w-full px-2.5 py-1.5 font-mono tabular-nums border border-slate-300 rounded text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-700"
                  />
                </label>
                <div className="block">
                  <span className="text-slate-500 block mb-1">
                    Sucursales ({operatingDay === 'ALL' ? 'Total' : operatingDay})
                  </span>
                  <div className="px-2.5 py-1.5 font-mono tabular-nums border border-slate-200 bg-slate-50 rounded text-slate-900 font-semibold">
                    {group.branchCount}{' '}
                    <span className="text-[11px] font-normal text-slate-500">
                      / {branches.filter((b) => b.zoneId === group.id).length}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
