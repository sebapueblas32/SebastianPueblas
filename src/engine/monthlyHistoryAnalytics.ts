import {
  AbcClass,
  MonthlyDispatchSnapshot,
  MonthlySkuRecord,
  SkuItem,
} from '../types/logistics';

export const CALENDAR_MONTHS_ES = [
  { num: 1, code: '01', short: 'Ene', name: 'Enero' },
  { num: 2, code: '02', short: 'Feb', name: 'Febrero' },
  { num: 3, code: '03', short: 'Mar', name: 'Marzo' },
  { num: 4, code: '04', short: 'Abr', name: 'Abril' },
  { num: 5, code: '05', short: 'May', name: 'Mayo' },
  { num: 6, code: '06', short: 'Jun', name: 'Junio' },
  { num: 7, code: '07', short: 'Jul', name: 'Julio' },
  { num: 8, code: '08', short: 'Ago', name: 'Agosto' },
  { num: 9, code: '09', short: 'Sep', name: 'Septiembre' },
  { num: 10, code: '10', short: 'Oct', name: 'Octubre' },
  { num: 11, code: '11', short: 'Nov', name: 'Noviembre' },
  { num: 12, code: '12', short: 'Dic', name: 'Diciembre' },
] as const;

const MONTH_NAME_MAP: Record<string, number> = {
  ene: 1,
  enero: 1,
  jan: 1,
  feb: 2,
  febrero: 2,
  mar: 3,
  marzo: 3,
  abr: 4,
  abril: 4,
  apr: 4,
  may: 5,
  mayo: 5,
  jun: 6,
  junio: 6,
  jul: 7,
  julio: 7,
  ago: 8,
  agosto: 8,
  aug: 8,
  sep: 9,
  sept: 9,
  septiembre: 9,
  set: 9,
  oct: 10,
  octubre: 10,
  nov: 11,
  noviembre: 11,
  dic: 12,
  diciembre: 12,
  dec: 12,
};

export function formatMonthToMmaa(monthIso: string): string {
  const m = monthIso.match(/^(\d{4})-(\d{2})$/);
  if (!m) return monthIso;
  return `${m[2]}${m[1].slice(-2)}`;
}

export function formatMonthHuman(monthIso: string): string {
  const m = monthIso.match(/^(\d{4})-(\d{2})$/);
  if (!m) return monthIso;
  const monthIdx = Number(m[2]) - 1;
  const short = CALENDAR_MONTHS_ES[monthIdx]?.short || m[2];
  return `${short} ${m[1]}`;
}

export function formatMonthWithMmaa(monthIso: string): string {
  return `${formatMonthToMmaa(monthIso)} · ${formatMonthHuman(monthIso)}`;
}

/**
 * Parses flexible period strings into canonical YYYY-MM:
 * - YYYY-MM / YYYY/MM (e.g. 2025-11)
 * - YYYYMM (e.g. 202511)
 * - DD/MM/YYYY / DD-MM-YYYY (e.g. 18/11/2025)
 * - MM/YYYY / MM-YYYY (e.g. 11/2025)
 * - MMAA / MM/AA / MM-AA (e.g. 1125, 11/25, 08-26)
 * - Spanish month names + year (e.g. nov25, octubre 2025, ene-2026)
 */
export function parseFlexibleMonthPeriod(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;

  // YYYY-MM or YYYY/MM (optionally followed by -DD)
  const ym = s.match(/(?:^|[^\d])((?:19|20)\d{2})[-/_](\d{1,2})(?:[-/_]\d{1,2})?(?:[^\d]|$)/);
  if (ym) {
    const year = Number(ym[1]);
    const month = Number(ym[2]);
    if (month >= 1 && month <= 12) {
      return `${year}-${String(month).padStart(2, '0')}`;
    }
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = s.match(/(?:^|[^\d])(\d{1,2})[-/](\d{1,2})[-/]((?:19|20)\d{2})(?:[^\d]|$)/);
  if (dmy) {
    const month = Number(dmy[2]);
    const year = Number(dmy[3]);
    if (month >= 1 && month <= 12) {
      return `${year}-${String(month).padStart(2, '0')}`;
    }
  }

  // MM/YYYY or MM-YYYY
  const my = s.match(/(?:^|[^\d])(\d{1,2})[-/]((?:19|20)\d{2})(?:[^\d]|$)/);
  if (my) {
    const month = Number(my[1]);
    const year = Number(my[2]);
    if (month >= 1 && month <= 12) {
      return `${year}-${String(month).padStart(2, '0')}`;
    }
  }

  // YYYYMM (6 digits)
  const ymCompact = s.match(/(?:^|[^\d])((?:19|20)\d{2})(0[1-9]|1[0-2])(?:[^\d]|$)/);
  if (ymCompact) {
    return `${ymCompact[1]}-${ymCompact[2]}`;
  }

  // MM/AA or MM-AA
  const maSep = s.match(/(?:^|[^\d])(0?[1-9]|1[0-2])[-/](\d{2})(?:[^\d]|$)/);
  if (maSep) {
    const month = Number(maSep[1]);
    const yr2 = Number(maSep[2]);
    const year = yr2 >= 80 ? 1900 + yr2 : 2000 + yr2;
    return `${year}-${String(month).padStart(2, '0')}`;
  }

  // MMAA (4 digits exact token, e.g. 1125 -> 2025-11)
  const mmaa = s.match(/(?:^|[^\d])(0[1-9]|1[0-2])([1-3]\d)(?:[^\d]|$)/);
  if (mmaa) {
    const month = Number(mmaa[1]);
    const yr2 = Number(mmaa[2]);
    const year = 2000 + yr2;
    return `${year}-${String(month).padStart(2, '0')}`;
  }

  // Spanish month name + year (e.g. "nov 25", "octubre_2025", "ene26")
  const normalized = s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  const wordMatch = normalized.match(
    /\b(enero|ene|febrero|feb|marzo|mar|abril|abr|mayo|may|junio|jun|julio|jul|agosto|ago|septiembre|sept|sep|set|octubre|oct|noviembre|nov|diciembre|dic)[\s._-]*((?:19|20)?\d{2})\b/
  );
  if (wordMatch) {
    const month = MONTH_NAME_MAP[wordMatch[1]];
    const rawYr = wordMatch[2];
    const year = rawYr.length === 4 ? Number(rawYr) : 2000 + Number(rawYr);
    if (month >= 1 && month <= 12) {
      return `${year}-${String(month).padStart(2, '0')}`;
    }
  }

  return null;
}

export function inferMonthFromFileName(fileName: string): string | null {
  const base = fileName.replace(/\.[^.]+$/, '');
  return parseFlexibleMonthPeriod(base);
}

/**
 * Sorts snapshots chronologically, recomputes true month-over-month trendPct
 * and trendDirection across the entire timeline, and returns newest-first.
 */
export function recalculateSnapshotChainTrends(
  snapshots: MonthlyDispatchSnapshot[],
  existingSkus: SkuItem[]
): MonthlyDispatchSnapshot[] {
  const skuCatalogMap = new Map(existingSkus.map((s) => [s.id.toUpperCase(), s]));
  const ascending = [...snapshots].sort((a, b) => a.month.localeCompare(b.month));

  const recomputedAsc: MonthlyDispatchSnapshot[] = [];

  for (let i = 0; i < ascending.length; i++) {
    const snap = ascending[i];
    const prevSnap = i > 0 ? recomputedAsc[i - 1] : null;
    const prevSkuMap = new Map<string, MonthlySkuRecord>(
      (prevSnap?.skuRecords || []).map((r) => [r.skuId.toUpperCase(), r])
    );

    const updatedSkuRecords: MonthlySkuRecord[] = snap.skuRecords.map((rec) => {
      const key = rec.skuId.toUpperCase();
      const prevRec = prevSkuMap.get(key);
      const existing = skuCatalogMap.get(key);

      let trendPct: number | null = null;
      let trendDirection: MonthlySkuRecord['trendDirection'] = 'new';

      if (prevSnap) {
        if (prevRec && prevRec.dispatchedBoxes > 0) {
          trendPct = Number(
            (
              ((rec.dispatchedBoxes - prevRec.dispatchedBoxes) /
                prevRec.dispatchedBoxes) *
              100
            ).toFixed(1)
          );
          if (trendPct >= 10) trendDirection = 'up';
          else if (trendPct <= -10) trendDirection = 'down';
          else trendDirection = 'stable';
        } else {
          trendPct = null;
          trendDirection = 'new';
        }
      } else if (existing && existing.monthlyAvgBoxes > 0) {
        trendPct = Number(
          (
            ((rec.dispatchedBoxes - existing.monthlyAvgBoxes) /
              existing.monthlyAvgBoxes) *
            100
          ).toFixed(1)
        );
        if (trendPct >= 10) trendDirection = 'up';
        else if (trendPct <= -10) trendDirection = 'down';
        else trendDirection = 'stable';
      }

      return {
        ...rec,
        trendPct,
        trendDirection,
      };
    });

    recomputedAsc.push({
      ...snap,
      skuRecords: updatedSkuRecords,
    });
  }

  return recomputedAsc.reverse();
}

export type SkuHistoryPattern =
  | 'rising'
  | 'falling'
  | 'seasonal'
  | 'stable'
  | 'intermittent';

export interface SkuMonthlyPoint {
  month: string; // YYYY-MM
  mmaa: string; // MMAA
  year: number;
  monthNum: number; // 1..12
  dispatchedBoxes: number;
  requestedBoxes: number;
  stockoutCount: number;
  abc: AbcClass | null;
  sharePct: number;
  present: boolean;
}

export interface SkuYoyComparison {
  currentMonth: string;
  currentMmaa: string;
  currentBoxes: number;
  priorYearMonth: string;
  priorYearMmaa: string;
  priorYearBoxes: number;
  deltaBoxes: number;
  deltaPct: number | null;
}

export interface SkuHistoricalProfile {
  skuId: string;
  name: string;
  monthsPresent: number;
  totalMonthsLoaded: number;
  series: SkuMonthlyPoint[];
  totalDispatchedBoxes: number;
  avgMonthlyBoxes: number;
  latestBoxes: number;
  latestMonth: string;
  latestMmaa: string;
  latestAbc: AbcClass;
  firstAbc: AbcClass;
  abcTrajectory: string;
  abcChangedOverTime: boolean;
  peakPoint: { month: string; mmaa: string; boxes: number };
  troughPoint: { month: string; mmaa: string; boxes: number };
  momDeltaPct: number | null;
  slopePctPerMonth: number | null;
  cvPct: number;
  pattern: SkuHistoryPattern;
  patternLabel: string;
  yoyComparison: SkuYoyComparison | null;
  strongestCalendarMonth: number | null;
  totalStockouts: number;
}

export function buildSkuHistoricalProfiles(
  snapshots: MonthlyDispatchSnapshot[]
): {
  orderedSnapshotsAsc: MonthlyDispatchSnapshot[];
  profiles: SkuHistoricalProfile[];
} {
  const orderedSnapshotsAsc = [...snapshots].sort((a, b) =>
    a.month.localeCompare(b.month)
  );
  if (orderedSnapshotsAsc.length === 0) {
    return { orderedSnapshotsAsc: [], profiles: [] };
  }

  // Collect all unique SKU keys across all loaded months
  const skuMeta = new Map<string, { skuId: string; name: string }>();
  const lookupByMonth = orderedSnapshotsAsc.map((snap) => {
    const map = new Map<string, MonthlySkuRecord>();
    for (const r of snap.skuRecords) {
      const k = r.skuId.toUpperCase();
      map.set(k, r);
      const prev = skuMeta.get(k);
      if (!prev || (!prev.name && r.name) || prev.name.startsWith('Artículo ')) {
        skuMeta.set(k, { skuId: r.skuId, name: r.name });
      }
    }
    return { snap, map };
  });

  const profiles: SkuHistoricalProfile[] = [];
  const totalMonthsLoaded = orderedSnapshotsAsc.length;

  for (const [key, meta] of skuMeta.entries()) {
    const series: SkuMonthlyPoint[] = lookupByMonth.map(({ snap, map }) => {
      const rec = map.get(key);
      const parts = snap.month.split('-');
      const year = Number(parts[0]) || 2026;
      const monthNum = Number(parts[1]) || 1;
      return {
        month: snap.month,
        mmaa: formatMonthToMmaa(snap.month),
        year,
        monthNum,
        dispatchedBoxes: rec ? rec.dispatchedBoxes : 0,
        requestedBoxes: rec ? rec.requestedBoxes : 0,
        stockoutCount: rec ? rec.stockoutCount : 0,
        abc: rec ? rec.suggestedAbc : null,
        sharePct: rec ? rec.sharePct : 0,
        present: Boolean(rec),
      };
    });

    const activePoints = series.filter((p) => p.present);
    const monthsPresent = activePoints.length;
    if (monthsPresent === 0) continue;

    const totalDispatchedBoxes = activePoints.reduce(
      (s, p) => s + p.dispatchedBoxes,
      0
    );
    const totalStockouts = activePoints.reduce((s, p) => s + p.stockoutCount, 0);
    const avgMonthlyBoxes = Math.round(totalDispatchedBoxes / monthsPresent);

    const latestActive = activePoints[activePoints.length - 1];
    const latestOverall = series[series.length - 1];
    const prevOverall = series.length >= 2 ? series[series.length - 2] : null;

    let momDeltaPct: number | null = null;
    if (prevOverall && prevOverall.dispatchedBoxes > 0) {
      momDeltaPct = Number(
        (
          ((latestOverall.dispatchedBoxes - prevOverall.dispatchedBoxes) /
            prevOverall.dispatchedBoxes) *
          100
        ).toFixed(1)
      );
    }

    // Peak & trough among active months
    let peak = activePoints[0];
    let trough = activePoints[0];
    for (const p of activePoints) {
      if (p.dispatchedBoxes > peak.dispatchedBoxes) peak = p;
      if (p.dispatchedBoxes < trough.dispatchedBoxes) trough = p;
    }

    // ABC trajectory (collapsed consecutive duplicates)
    const abcSeq: AbcClass[] = [];
    for (const p of activePoints) {
      if (p.abc && abcSeq[abcSeq.length - 1] !== p.abc) {
        abcSeq.push(p.abc);
      }
    }
    const firstAbc = abcSeq[0] || 'C';
    const latestAbc = latestActive.abc || 'C';
    const abcTrajectory = abcSeq.join(' → ');
    const abcChangedOverTime = abcSeq.length > 1;

    // Linear regression slope across all loaded timeline positions (if >= 2 months)
    let slopePctPerMonth: number | null = null;
    let cvPct = 0;
    const meanAll =
      series.reduce((s, p) => s + p.dispatchedBoxes, 0) / series.length;

    if (series.length >= 2 && meanAll > 0) {
      const n = series.length;
      const meanX = (n - 1) / 2;
      let num = 0;
      let den = 0;
      let sqDiff = 0;
      for (let i = 0; i < n; i++) {
        const y = series[i].dispatchedBoxes;
        num += (i - meanX) * (y - meanAll);
        den += (i - meanX) * (i - meanX);
        sqDiff += (y - meanAll) * (y - meanAll);
      }
      const slope = den > 0 ? num / den : 0;
      slopePctPerMonth = Number(((slope / meanAll) * 100).toFixed(1));
      const stdDev = Math.sqrt(sqDiff / n);
      cvPct = Math.round((stdDev / meanAll) * 100);
    }

    // YoY same calendar month comparison (MMAA vs same MM previous year)
    let yoyComparison: SkuYoyComparison | null = null;
    for (let i = series.length - 1; i >= 0; i--) {
      const curr = series[i];
      if (!curr.present) continue;
      const priorMatch = series.find(
        (p) => p.monthNum === curr.monthNum && p.year === curr.year - 1 && p.present
      );
      if (priorMatch) {
        const deltaBoxes = curr.dispatchedBoxes - priorMatch.dispatchedBoxes;
        const deltaPct =
          priorMatch.dispatchedBoxes > 0
            ? Number(((deltaBoxes / priorMatch.dispatchedBoxes) * 100).toFixed(1))
            : null;
        yoyComparison = {
          currentMonth: curr.month,
          currentMmaa: curr.mmaa,
          currentBoxes: curr.dispatchedBoxes,
          priorYearMonth: priorMatch.month,
          priorYearMmaa: priorMatch.mmaa,
          priorYearBoxes: priorMatch.dispatchedBoxes,
          deltaBoxes,
          deltaPct,
        };
        break;
      }
    }

    // Strongest calendar month (average across years)
    const calMap = new Map<number, { sum: number; count: number }>();
    for (const p of activePoints) {
      const curr = calMap.get(p.monthNum) || { sum: 0, count: 0 };
      curr.sum += p.dispatchedBoxes;
      curr.count += 1;
      calMap.set(p.monthNum, curr);
    }
    let strongestCalendarMonth: number | null = null;
    let bestCalAvg = -1;
    for (const [mNum, acc] of calMap.entries()) {
      const avg = acc.sum / acc.count;
      if (avg > bestCalAvg) {
        bestCalAvg = avg;
        strongestCalendarMonth = mNum;
      }
    }

    // Classify longitudinal pattern
    let pattern: SkuHistoryPattern = 'stable';
    let patternLabel = 'Estable';

    if (totalMonthsLoaded === 1) {
      pattern = 'intermittent';
      patternLabel = 'Base (1 mes)';
    } else if (monthsPresent / totalMonthsLoaded < 0.5) {
      pattern = 'intermittent';
      patternLabel = 'Intermitente / Nuevo';
    } else if (slopePctPerMonth !== null && slopePctPerMonth >= 8) {
      pattern = 'rising';
      patternLabel = 'Alza sostenida';
    } else if (slopePctPerMonth !== null && slopePctPerMonth <= -8) {
      pattern = 'falling';
      patternLabel = 'Caída sostenida';
    } else if (cvPct >= 30) {
      pattern = 'seasonal';
      patternLabel = 'Estacional / Volátil';
    } else {
      pattern = 'stable';
      patternLabel = 'Estable';
    }

    profiles.push({
      skuId: meta.skuId,
      name: meta.name,
      monthsPresent,
      totalMonthsLoaded,
      series,
      totalDispatchedBoxes,
      avgMonthlyBoxes,
      latestBoxes: latestOverall.dispatchedBoxes,
      latestMonth: latestOverall.month,
      latestMmaa: latestOverall.mmaa,
      latestAbc,
      firstAbc,
      abcTrajectory,
      abcChangedOverTime,
      peakPoint: {
        month: peak.month,
        mmaa: peak.mmaa,
        boxes: peak.dispatchedBoxes,
      },
      troughPoint: {
        month: trough.month,
        mmaa: trough.mmaa,
        boxes: trough.dispatchedBoxes,
      },
      momDeltaPct,
      slopePctPerMonth,
      cvPct,
      pattern,
      patternLabel,
      yoyComparison,
      strongestCalendarMonth,
      totalStockouts,
    });
  }

  profiles.sort((a, b) => b.totalDispatchedBoxes - a.totalDispatchedBoxes);

  return { orderedSnapshotsAsc, profiles };
}

export interface MmaaSkuDiffRow {
  skuId: string;
  name: string;
  baseBoxes: number;
  compareBoxes: number;
  deltaBoxes: number;
  deltaPct: number | null;
  baseAbc: AbcClass | null;
  compareAbc: AbcClass | null;
  baseStockouts: number;
  compareStockouts: number;
  status: 'common' | 'only-compare' | 'only-base';
}

export interface MmaaComparisonResult {
  baseSnapshot: MonthlyDispatchSnapshot;
  compareSnapshot: MonthlyDispatchSnapshot;
  baseMmaa: string;
  compareMmaa: string;
  isSameCalendarMonthYoy: boolean;
  totalBaseBoxes: number;
  totalCompareBoxes: number;
  deltaBoxes: number;
  deltaPct: number | null;
  fillRateDeltaPp: number;
  stockoutsDelta: number;
  commonSkuIds: string[];
  onlyInCompareSkuIds: string[];
  onlyInBaseSkuIds: string[];
  growingSkuIds: string[];
  decliningSkuIds: string[];
  abcChangedSkuIds: string[];
  zoneDiffs: Array<{
    zoneId: string;
    label: string;
    baseBoxes: number;
    compareBoxes: number;
    deltaBoxes: number;
    deltaPct: number | null;
  }>;
  skuDiffs: MmaaSkuDiffRow[];
}

export function compareTwoMmaaPeriods(
  baseSnapshot: MonthlyDispatchSnapshot,
  compareSnapshot: MonthlyDispatchSnapshot
): MmaaComparisonResult {
  const baseMap = new Map(
    baseSnapshot.skuRecords.map((r) => [r.skuId.toUpperCase(), r])
  );
  const compMap = new Map(
    compareSnapshot.skuRecords.map((r) => [r.skuId.toUpperCase(), r])
  );

  const allKeys = new Set<string>([...baseMap.keys(), ...compMap.keys()]);
  const commonSkuIds: string[] = [];
  const onlyInCompareSkuIds: string[] = [];
  const onlyInBaseSkuIds: string[] = [];
  const growingSkuIds: string[] = [];
  const decliningSkuIds: string[] = [];
  const abcChangedSkuIds: string[] = [];
  const skuDiffs: MmaaSkuDiffRow[] = [];

  for (const key of allKeys) {
    const b = baseMap.get(key);
    const c = compMap.get(key);
    const skuId = c?.skuId || b?.skuId || key;
    const name = c?.name || b?.name || `Artículo ${skuId}`;
    const baseBoxes = b?.dispatchedBoxes ?? 0;
    const compareBoxes = c?.dispatchedBoxes ?? 0;
    const deltaBoxes = compareBoxes - baseBoxes;
    const deltaPct =
      baseBoxes > 0
        ? Number(((deltaBoxes / baseBoxes) * 100).toFixed(1))
        : null;

    let status: MmaaSkuDiffRow['status'] = 'common';
    if (b && c) {
      commonSkuIds.push(skuId);
      if (deltaPct !== null && deltaPct >= 10) growingSkuIds.push(skuId);
      else if (deltaPct !== null && deltaPct <= -10) decliningSkuIds.push(skuId);
      if (b.suggestedAbc !== c.suggestedAbc) abcChangedSkuIds.push(skuId);
    } else if (c && !b) {
      status = 'only-compare';
      onlyInCompareSkuIds.push(skuId);
    } else {
      status = 'only-base';
      onlyInBaseSkuIds.push(skuId);
    }

    skuDiffs.push({
      skuId,
      name,
      baseBoxes,
      compareBoxes,
      deltaBoxes,
      deltaPct,
      baseAbc: b?.suggestedAbc ?? null,
      compareAbc: c?.suggestedAbc ?? null,
      baseStockouts: b?.stockoutCount ?? 0,
      compareStockouts: c?.stockoutCount ?? 0,
      status,
    });
  }

  skuDiffs.sort((a, b) => Math.abs(b.deltaBoxes) - Math.abs(a.deltaBoxes));

  const deltaBoxes =
    compareSnapshot.totalDispatchedBoxes - baseSnapshot.totalDispatchedBoxes;
  const deltaPct =
    baseSnapshot.totalDispatchedBoxes > 0
      ? Number(
          ((deltaBoxes / baseSnapshot.totalDispatchedBoxes) * 100).toFixed(1)
        )
      : null;

  const ZONES = [
    { id: 'G1', label: 'Bahía' },
    { id: 'G2', label: 'Comodoro' },
    { id: 'G3', label: 'Valle' },
    { id: 'G4', label: 'Zona' },
  ];

  const zoneDiffs = ZONES.map((z) => {
    const bVal = baseSnapshot.zoneTotals[z.id]?.dispatched ?? 0;
    const cVal = compareSnapshot.zoneTotals[z.id]?.dispatched ?? 0;
    const d = cVal - bVal;
    const pct = bVal > 0 ? Number(((d / bVal) * 100).toFixed(1)) : null;
    return {
      zoneId: z.id,
      label: z.label,
      baseBoxes: bVal,
      compareBoxes: cVal,
      deltaBoxes: d,
      deltaPct: pct,
    };
  });

  const baseMonthNum = baseSnapshot.month.slice(5, 7);
  const compMonthNum = compareSnapshot.month.slice(5, 7);

  return {
    baseSnapshot,
    compareSnapshot,
    baseMmaa: formatMonthToMmaa(baseSnapshot.month),
    compareMmaa: formatMonthToMmaa(compareSnapshot.month),
    isSameCalendarMonthYoy:
      baseMonthNum === compMonthNum && baseSnapshot.month !== compareSnapshot.month,
    totalBaseBoxes: baseSnapshot.totalDispatchedBoxes,
    totalCompareBoxes: compareSnapshot.totalDispatchedBoxes,
    deltaBoxes,
    deltaPct,
    fillRateDeltaPp: Number(
      (compareSnapshot.overallFillRatePct - baseSnapshot.overallFillRatePct).toFixed(1)
    ),
    stockoutsDelta: compareSnapshot.totalStockouts - baseSnapshot.totalStockouts,
    commonSkuIds,
    onlyInCompareSkuIds,
    onlyInBaseSkuIds,
    growingSkuIds,
    decliningSkuIds,
    abcChangedSkuIds,
    zoneDiffs,
    skuDiffs,
  };
}

export interface CalendarMmaaMatrixRow {
  monthNum: number;
  monthCode: string;
  monthShort: string;
  monthName: string;
  cellsByYear: Record<
    number,
    {
      monthIso: string;
      mmaa: string;
      boxes: number;
      fillRatePct: number;
      abc?: AbcClass;
    } | null
  >;
  avgBoxes: number | null;
  seasonalIndex: number | null; // 100 = average month across dataset
  latestYoyPct: number | null;
}

export function buildCalendarMmaaMatrix(
  snapshots: MonthlyDispatchSnapshot[],
  filter?: { skuId?: string; zoneId?: string }
): {
  years: number[];
  rows: CalendarMmaaMatrixRow[];
  overallMonthlyAvg: number;
} {
  if (snapshots.length === 0) {
    return { years: [], rows: [], overallMonthlyAvg: 0 };
  }

  const yearsSet = new Set<number>();
  const snapByYm = new Map<string, MonthlyDispatchSnapshot>();
  for (const s of snapshots) {
    const yr = Number(s.month.slice(0, 4));
    if (Number.isFinite(yr)) yearsSet.add(yr);
    snapByYm.set(s.month, s);
  }
  const years = Array.from(yearsSet).sort((a, b) => a - b);

  const skuKey = filter?.skuId?.trim().toUpperCase() || '';
  const zoneKey = filter?.zoneId && filter.zoneId !== 'ALL' ? filter.zoneId : '';

  const monthValuesAll: number[] = [];

  const preliminary = CALENDAR_MONTHS_ES.map((mInfo) => {
    const cellsByYear: CalendarMmaaMatrixRow['cellsByYear'] = {};
    const presentVals: Array<{ year: number; boxes: number }> = [];

    for (const yr of years) {
      const monthIso = `${yr}-${mInfo.code}`;
      const snap = snapByYm.get(monthIso);
      if (!snap) {
        cellsByYear[yr] = null;
        continue;
      }

      let boxes = 0;
      let fillRatePct = snap.overallFillRatePct;
      let abc: AbcClass | undefined;

      if (skuKey) {
        const rec = snap.skuRecords.find((r) => r.skuId.toUpperCase() === skuKey);
        if (rec) {
          boxes = zoneKey
            ? rec.demandByZone[zoneKey] || 0
            : rec.dispatchedBoxes;
          fillRatePct =
            rec.requestedBoxes > 0
              ? Number(((rec.dispatchedBoxes / rec.requestedBoxes) * 100).toFixed(1))
              : 100;
          abc = rec.suggestedAbc;
        }
      } else if (zoneKey) {
        const z = snap.zoneTotals[zoneKey];
        boxes = z?.dispatched ?? 0;
        fillRatePct =
          z && z.requested > 0
            ? Number(((z.dispatched / z.requested) * 100).toFixed(1))
            : 100;
      } else {
        boxes = snap.totalDispatchedBoxes;
      }

      cellsByYear[yr] = {
        monthIso,
        mmaa: formatMonthToMmaa(monthIso),
        boxes,
        fillRatePct,
        abc,
      };
      presentVals.push({ year: yr, boxes });
      monthValuesAll.push(boxes);
    }

    const avgBoxes =
      presentVals.length > 0
        ? Math.round(
            presentVals.reduce((s, v) => s + v.boxes, 0) / presentVals.length
          )
        : null;

    let latestYoyPct: number | null = null;
    if (presentVals.length >= 2) {
      const last = presentVals[presentVals.length - 1];
      const prev = presentVals[presentVals.length - 2];
      if (prev.boxes > 0) {
        latestYoyPct = Number((((last.boxes - prev.boxes) / prev.boxes) * 100).toFixed(1));
      }
    }

    return {
      monthNum: mInfo.num,
      monthCode: mInfo.code,
      monthShort: mInfo.short,
      monthName: mInfo.name,
      cellsByYear,
      avgBoxes,
      latestYoyPct,
    };
  });

  const overallMonthlyAvg =
    monthValuesAll.length > 0
      ? Math.round(
          monthValuesAll.reduce((s, v) => s + v, 0) / monthValuesAll.length
        )
      : 0;

  const rows: CalendarMmaaMatrixRow[] = preliminary.map((row) => ({
    ...row,
    seasonalIndex:
      row.avgBoxes !== null && overallMonthlyAvg > 0
        ? Math.round((row.avgBoxes / overallMonthlyAvg) * 100)
        : null,
  }));

  return { years, rows, overallMonthlyAvg };
}

function escapeCsvCell(val: string | number): string {
  const s = String(val ?? '');
  if (s.includes(';') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportSkuHistoryMatrixCsv(
  profiles: SkuHistoricalProfile[],
  orderedSnapshotsAsc: MonthlyDispatchSnapshot[]
) {
  const headers = [
    'SKU',
    'Descripcion',
    'Patron_Tendencia',
    'Evolucion_ABC',
    'Meses_Presente',
    'Promedio_Mensual_Bultos',
    'Pendiente_Mensual_%',
    'Variacion_MoM_%',
    'Variacion_Interanual_MMAA_%',
    'Volatilidad_CV_%',
    'Pico_MMAA',
    ...orderedSnapshotsAsc.map((s) => `Bultos_${formatMonthToMmaa(s.month)}`),
  ];

  const rows = profiles.map((p) => [
    p.skuId,
    p.name,
    p.patternLabel,
    p.abcTrajectory,
    `${p.monthsPresent}/${p.totalMonthsLoaded}`,
    p.avgMonthlyBoxes,
    p.slopePctPerMonth !== null ? `${p.slopePctPerMonth}%` : '',
    p.momDeltaPct !== null ? `${p.momDeltaPct}%` : '',
    p.yoyComparison?.deltaPct !== null && p.yoyComparison?.deltaPct !== undefined
      ? `${p.yoyComparison.deltaPct}% (${p.yoyComparison.currentMmaa} vs ${p.yoyComparison.priorYearMmaa})`
      : '',
    `${p.cvPct}%`,
    `${p.peakPoint.mmaa} (${p.peakPoint.boxes})`,
    ...p.series.map((pt) => pt.dispatchedBoxes),
  ]);

  const csv =
    '\uFEFF' + [headers, ...rows].map((r) => r.map(escapeCsvCell).join(';')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `CDR_Historico_Tendencias_SKU_${orderedSnapshotsAsc.length}m.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportMmaaComparisonCsv(comparison: MmaaComparisonResult) {
  const headers = [
    'SKU',
    'Descripcion',
    `Bultos_${comparison.baseMmaa}`,
    `Bultos_${comparison.compareMmaa}`,
    'Delta_Bultos',
    'Delta_%',
    `ABC_${comparison.baseMmaa}`,
    `ABC_${comparison.compareMmaa}`,
    `Quiebres_${comparison.baseMmaa}`,
    `Quiebres_${comparison.compareMmaa}`,
    'Estado',
  ];

  const rows = comparison.skuDiffs.map((r) => [
    r.skuId,
    r.name,
    r.baseBoxes,
    r.compareBoxes,
    r.deltaBoxes,
    r.deltaPct !== null ? `${r.deltaPct}%` : 'Nuevo',
    r.baseAbc || '-',
    r.compareAbc || '-',
    r.baseStockouts,
    r.compareStockouts,
    r.status === 'common'
      ? 'Común'
      : r.status === 'only-compare'
        ? `Nuevo en ${comparison.compareMmaa}`
        : `Sin salida en ${comparison.compareMmaa}`,
  ]);

  const csv =
    '\uFEFF' + [headers, ...rows].map((r) => r.map(escapeCsvCell).join(';')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `CDR_Comparativa_MMAA_${comparison.baseMmaa}_vs_${comparison.compareMmaa}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
