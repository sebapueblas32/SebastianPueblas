import {
  DailyKpiTargets,
  DailyLogComputed,
  DailyLogEntry,
  DailyRootCause,
} from '../types/logistics';

export const DEFAULT_KPI_TARGETS: DailyKpiTargets = {
  otifTargetPct: 97.0,
  fillRateTargetPct: 98.5,
  maxPickingStockoutPct: 1.5,
  waveOnTimeTargetPct: 96.0,
  maxTempExcursions: 0,
};

export const DAILY_ROOT_CAUSES: DailyRootCause[] = [
  'Sin novedad',
  'Reposición tardía pulmón → picking',
  'Faltante de stock / proveedor',
  'Error de inventario / slot',
  'Congestión en pasillo',
  'Demora de transporte / muelle',
];

function seededUnit(seed: number): number {
  const x = Math.sin(seed * 9301 + 49297) * 233280;
  return x - Math.floor(x);
}

export function formatLocalIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function generate30DayLogSeed(referenceDate: Date = new Date()): DailyLogEntry[] {
  const entries: DailyLogEntry[] = [];

  for (let offset = 29; offset >= 0; offset--) {
    const d = new Date(referenceDate);
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - offset);
    const dateStr = formatLocalIsoDate(d);
    const dayOfWeek = d.getDay(); // 0=Sun, 5=Fri, 6=Sat
    const isPeakDay = dayOfWeek === 5 || dayOfWeek === 6 || dayOfWeek === 1;

    const r1 = seededUnit(offset + 11);
    const r2 = seededUnit(offset + 37);
    const r3 = seededUnit(offset + 73);

    const ordersRequested = isPeakDay
      ? 54 + Math.round(r1 * 12)
      : 42 + Math.round(r1 * 10);
    const boxesRequested = isPeakDay
      ? 5800 + Math.round(r2 * 1100)
      : 4300 + Math.round(r2 * 900);
    const pickLinesTotal = Math.round(boxesRequested * 0.28);

    // Simulate realistic operational profile with occasional dips on peak days
    let otifMisses = 0;
    let pickingStockouts = Math.round(pickLinesTotal * (0.005 + r3 * 0.009));
    let replenishmentsLate = 1 + Math.round(r1 * 3);
    let wavesOnTime = 4;
    let fefoShrinkBoxes = Math.round(r2 * 8);
    let tempExcursions = 0;
    let rootCause: DailyRootCause = 'Sin novedad';
    let notes = 'Operación dentro de parámetros normales en las 4 olas.';

    if (offset === 24 || offset === 14 || offset === 5) {
      otifMisses = 3 + Math.round(r1 * 2);
      pickingStockouts = Math.round(pickLinesTotal * (0.022 + r2 * 0.01));
      replenishmentsLate = 7 + Math.round(r3 * 4);
      wavesOnTime = 3;
      rootCause = 'Reposición tardía pulmón → picking';
      notes = 'Quiebre en OLA-2 por demora en bajada de lácteos en pasillo B2.';
    } else if (offset === 19 || offset === 9) {
      otifMisses = 2 + Math.round(r2 * 2);
      pickingStockouts = Math.round(pickLinesTotal * 0.02);
      replenishmentsLate = 3;
      rootCause = 'Faltante de stock / proveedor';
      notes = 'Ingreso parcial de proveedor cárnico afectó stock pulmón de OLA-1.';
    } else if (offset === 11) {
      otifMisses = 2;
      pickingStockouts = Math.round(pickLinesTotal * 0.017);
      replenishmentsLate = 5;
      rootCause = 'Congestión en pasillo';
      notes = 'Cruce de autoelevadores con preparadores en pico 07:30 hs.';
    } else if (offset === 3) {
      otifMisses = 2;
      pickingStockouts = Math.round(pickLinesTotal * 0.016);
      fefoShrinkBoxes = 16;
      rootCause = 'Error de inventario / slot';
      notes = 'Diferencia de inventario detectada en posición P-B1-04-02.';
    } else if (offset === 16) {
      otifMisses = 2;
      wavesOnTime = 3;
      tempExcursions = 1;
      rootCause = 'Demora de transporte / muelle';
      notes = 'Demora de 18 min en carga de despacho por congestión en puerta.';
    } else if (r3 > 0.65) {
      otifMisses = 1;
    }

    const ordersOtif = Math.max(0, ordersRequested - otifMisses);
    const fillMissBoxes = Math.round(
      pickingStockouts * (2.6 + r1 * 1.4) + otifMisses * 6
    );
    const boxesDispatched = Math.max(0, boxesRequested - fillMissBoxes);
    const replenishmentsDone = Math.round(boxesRequested * 0.032) + 28;

    entries.push({
      date: dateStr,
      shift: 'Completo',
      ordersRequested,
      ordersOtif,
      boxesRequested,
      boxesDispatched,
      pickLinesTotal,
      pickingStockouts,
      replenishmentsDone,
      replenishmentsLate: Math.min(replenishmentsDone, replenishmentsLate),
      wavesTotal: 4,
      wavesOnTime,
      fefoShrinkBoxes,
      tempExcursions,
      rootCause,
      notes,
      source: 'seed',
    });
  }

  return entries;
}

export function computeDailyMetrics(
  entry: DailyLogEntry,
  targets: DailyKpiTargets
): DailyLogComputed {
  const otifPct =
    entry.ordersRequested > 0
      ? Number(((entry.ordersOtif / entry.ordersRequested) * 100).toFixed(1))
      : 100;
  const fillRatePct =
    entry.boxesRequested > 0
      ? Number(((entry.boxesDispatched / entry.boxesRequested) * 100).toFixed(1))
      : 100;
  const pickingStockoutRatePct =
    entry.pickLinesTotal > 0
      ? Number(((entry.pickingStockouts / entry.pickLinesTotal) * 100).toFixed(2))
      : 0;
  const waveOnTimePct =
    entry.wavesTotal > 0
      ? Number(((entry.wavesOnTime / entry.wavesTotal) * 100).toFixed(1))
      : 100;
  const lateReplenishmentPct =
    entry.replenishmentsDone > 0
      ? Number(((entry.replenishmentsLate / entry.replenishmentsDone) * 100).toFixed(1))
      : 0;
  const shrinkRatePct =
    entry.boxesRequested > 0
      ? Number(((entry.fefoShrinkBoxes / entry.boxesRequested) * 100).toFixed(2))
      : 0;

  const meetsAllCoreTargets =
    otifPct >= targets.otifTargetPct &&
    fillRatePct >= targets.fillRateTargetPct &&
    pickingStockoutRatePct <= targets.maxPickingStockoutPct &&
    waveOnTimePct >= targets.waveOnTimeTargetPct &&
    entry.tempExcursions <= targets.maxTempExcursions;

  return {
    entry,
    otifPct,
    fillRatePct,
    pickingStockoutRatePct,
    waveOnTimePct,
    lateReplenishmentPct,
    shrinkRatePct,
    meetsAllCoreTargets,
  };
}

export interface WindowSummary {
  count: number;
  latest: DailyLogComputed | null;
  previous: DailyLogComputed | null;
  avgOtifPct: number;
  avgFillRatePct: number;
  avgPickingStockoutRatePct: number;
  avgWaveOnTimePct: number;
  totalShrinkBoxes: number;
  totalTempExcursions: number;
  daysOnTarget: number;
}

export function summarize30DayWindow(
  entries: DailyLogEntry[],
  targets: DailyKpiTargets
): { items: DailyLogComputed[]; summary: WindowSummary } {
  const sorted = [...entries]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-30);

  const items = sorted.map((e) => computeDailyMetrics(e, targets));
  const count = items.length;
  const latest = count > 0 ? items[count - 1] : null;
  const previous = count > 1 ? items[count - 2] : null;

  if (count === 0) {
    return {
      items,
      summary: {
        count: 0,
        latest: null,
        previous: null,
        avgOtifPct: 0,
        avgFillRatePct: 0,
        avgPickingStockoutRatePct: 0,
        avgWaveOnTimePct: 0,
        totalShrinkBoxes: 0,
        totalTempExcursions: 0,
        daysOnTarget: 0,
      },
    };
  }

  const sum = items.reduce(
    (acc, item) => {
      acc.otif += item.otifPct;
      acc.fill += item.fillRatePct;
      acc.stockout += item.pickingStockoutRatePct;
      acc.wave += item.waveOnTimePct;
      acc.shrink += item.entry.fefoShrinkBoxes;
      acc.temp += item.entry.tempExcursions;
      acc.onTarget += item.meetsAllCoreTargets ? 1 : 0;
      return acc;
    },
    { otif: 0, fill: 0, stockout: 0, wave: 0, shrink: 0, temp: 0, onTarget: 0 }
  );

  return {
    items,
    summary: {
      count,
      latest,
      previous,
      avgOtifPct: Number((sum.otif / count).toFixed(1)),
      avgFillRatePct: Number((sum.fill / count).toFixed(1)),
      avgPickingStockoutRatePct: Number((sum.stockout / count).toFixed(2)),
      avgWaveOnTimePct: Number((sum.wave / count).toFixed(1)),
      totalShrinkBoxes: sum.shrink,
      totalTempExcursions: sum.temp,
      daysOnTarget: sum.onTarget,
    },
  };
}

export interface ParetoCauseItem {
  cause: DailyRootCause;
  incidents: number;
  stockoutImpact: number;
  sharePct: number;
}

export function computeRootCausePareto(items: DailyLogComputed[]): ParetoCauseItem[] {
  const map = new Map<DailyRootCause, { incidents: number; stockoutImpact: number }>();

  for (const item of items) {
    const cause = item.entry.rootCause;
    if (cause === 'Sin novedad' && item.meetsAllCoreTargets) continue;
    const prev = map.get(cause) || { incidents: 0, stockoutImpact: 0 };
    prev.incidents += 1;
    prev.stockoutImpact += item.entry.pickingStockouts;
    map.set(cause, prev);
  }

  const totalIncidents = Array.from(map.values()).reduce((s, v) => s + v.incidents, 0);
  if (totalIncidents === 0) return [];

  return Array.from(map.entries())
    .map(([cause, val]) => ({
      cause,
      incidents: val.incidents,
      stockoutImpact: val.stockoutImpact,
      sharePct: Math.round((val.incidents / totalIncidents) * 100),
    }))
    .sort((a, b) => b.incidents - a.incidents || b.stockoutImpact - a.stockoutImpact);
}
