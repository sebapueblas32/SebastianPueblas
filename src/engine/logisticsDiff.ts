import {
  LogisticsConflictResolutionSummary,
  LogisticsDataRecord,
  SkuItem,
} from '../types/logistics';

export type LogisticsFieldKey =
  | 'unitsPerBox'
  | 'boxesPerLayer'
  | 'layersPerPallet'
  | 'boxesPerPallet'
  | 'boxHeightCm'
  | 'boxWidthCm'
  | 'boxLengthCm'
  | 'boxWeightGrams';

export type FieldChoice = 'current' | 'incoming';

export type ConflictResolutionMap = Record<
  string,
  Partial<Record<LogisticsFieldKey, FieldChoice>>
>;

export interface LogisticsFieldMeta {
  key: LogisticsFieldKey;
  label: string;
  shortLabel: string;
  unit: string;
  group: 'pallet' | 'dimensions';
  decimals: number;
}

export const LOGISTICS_FIELDS: LogisticsFieldMeta[] = [
  {
    key: 'unitsPerBox',
    label: 'UXC (Unid. / Bulto)',
    shortLabel: 'UXC',
    unit: 'unid.',
    group: 'pallet',
    decimals: 0,
  },
  {
    key: 'boxesPerLayer',
    label: 'Bulto por Camada',
    shortLabel: 'Bulto/Cam.',
    unit: 'bultos',
    group: 'pallet',
    decimals: 0,
  },
  {
    key: 'layersPerPallet',
    label: 'Camada por Pallet',
    shortLabel: 'Cam./Pallet',
    unit: 'camadas',
    group: 'pallet',
    decimals: 0,
  },
  {
    key: 'boxesPerPallet',
    label: 'Coef. de Pal. (Bultos/Pallet)',
    shortLabel: 'Coef. Pal.',
    unit: 'bultos',
    group: 'pallet',
    decimals: 0,
  },
  {
    key: 'boxHeightCm',
    label: 'Altura Bulto',
    shortLabel: 'Alto',
    unit: 'cm',
    group: 'dimensions',
    decimals: 1,
  },
  {
    key: 'boxWidthCm',
    label: 'Ancho Bulto',
    shortLabel: 'Ancho',
    unit: 'cm',
    group: 'dimensions',
    decimals: 1,
  },
  {
    key: 'boxLengthCm',
    label: 'Largo Bulto',
    shortLabel: 'Largo',
    unit: 'cm',
    group: 'dimensions',
    decimals: 1,
  },
  {
    key: 'boxWeightGrams',
    label: 'Peso Bulto',
    shortLabel: 'Peso',
    unit: 'g',
    group: 'dimensions',
    decimals: 0,
  },
];

export const LOGISTICS_FIELD_MAP: Record<LogisticsFieldKey, LogisticsFieldMeta> =
  LOGISTICS_FIELDS.reduce(
    (acc, meta) => {
      acc[meta.key] = meta;
      return acc;
    },
    {} as Record<LogisticsFieldKey, LogisticsFieldMeta>
  );

export interface LogisticsFieldDiff {
  field: LogisticsFieldKey;
  currentValue: number | undefined;
  incomingValue: number | undefined;
}

export interface LogisticsSkuConflict {
  skuKey: string;
  skuId: string;
  displayName: string;
  inCurrentCatalog: boolean;
  current: LogisticsDataRecord;
  incoming: LogisticsDataRecord;
  diffs: LogisticsFieldDiff[];
}

export interface LogisticsDiffAnalysis {
  newRecords: LogisticsDataRecord[];
  unchangedRecords: LogisticsDataRecord[];
  conflicts: LogisticsSkuConflict[];
  totalDifferingFields: number;
  hasEmptyIncomingOverExisting: boolean;
}

function normalizeComparable(
  val: number | undefined,
  decimals: number
): number | undefined {
  if (val === undefined || val === null || !Number.isFinite(val) || val <= 0) {
    return undefined;
  }
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

export function formatLogisticsFieldValue(
  field: LogisticsFieldKey,
  value: number | undefined
): string {
  const meta = LOGISTICS_FIELD_MAP[field];
  const clean = normalizeComparable(value, meta.decimals);
  if (clean === undefined) return 'Sin dato';
  const formatted =
    meta.decimals > 0
      ? clean.toLocaleString('es-AR', {
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        })
      : clean.toLocaleString('es-AR');
  return `${formatted} ${meta.unit}`;
}

export function formatLogisticsFieldDelta(
  field: LogisticsFieldKey,
  currentValue: number | undefined,
  incomingValue: number | undefined
): string | null {
  const meta = LOGISTICS_FIELD_MAP[field];
  const cur = normalizeComparable(currentValue, meta.decimals);
  const inc = normalizeComparable(incomingValue, meta.decimals);
  if (cur === undefined || inc === undefined) return null;
  const diff = inc - cur;
  if (diff === 0) return null;
  const sign = diff > 0 ? '+' : '';
  const formatted =
    meta.decimals > 0
      ? diff.toLocaleString('es-AR', {
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        })
      : diff.toLocaleString('es-AR');
  return `${sign}${formatted}`;
}

function buildFallbackRecordFromSku(sku: SkuItem): LogisticsDataRecord {
  const boxesPerLayer = Math.max(1, Math.round(sku.boxesPerLayer || 1));
  const boxesPerPallet = Math.max(1, Math.round(sku.boxesPerPallet || boxesPerLayer));
  const layersPerPallet = Math.max(
    1,
    Math.round(sku.layersPerPallet || Math.round(boxesPerPallet / boxesPerLayer) || 1)
  );
  return {
    skuId: sku.id,
    name: sku.name,
    unitsPerBox: Math.max(1, Math.round(sku.unitsPerBox || 1)),
    boxesPerLayer,
    layersPerPallet,
    boxesPerPallet,
    boxHeightCm: sku.boxHeightCm,
    boxWidthCm: sku.boxWidthCm,
    boxLengthCm: sku.boxLengthCm,
    boxWeightGrams: sku.boxWeightGrams,
  };
}

export function analyzeLogisticsImportDiff(
  incomingRows: LogisticsDataRecord[],
  existingDb: Record<string, LogisticsDataRecord>,
  existingSkus: SkuItem[]
): LogisticsDiffAnalysis {
  const catalogByKey = new Map<string, SkuItem>();
  for (const sku of existingSkus) {
    catalogByKey.set(sku.id.toUpperCase(), sku);
  }

  const newRecords: LogisticsDataRecord[] = [];
  const unchangedRecords: LogisticsDataRecord[] = [];
  const conflicts: LogisticsSkuConflict[] = [];
  let totalDifferingFields = 0;
  let hasEmptyIncomingOverExisting = false;

  for (const incoming of incomingRows) {
    const key = incoming.skuId.toUpperCase();
    const catalogSku = catalogByKey.get(key);
    const dbRec = existingDb[key];
    const current: LogisticsDataRecord | undefined =
      dbRec || (catalogSku?.hasLogisticsData ? buildFallbackRecordFromSku(catalogSku) : undefined);

    if (!current) {
      newRecords.push(incoming);
      continue;
    }

    const diffs: LogisticsFieldDiff[] = [];
    for (const meta of LOGISTICS_FIELDS) {
      const curVal = normalizeComparable(current[meta.key], meta.decimals);
      const incVal = normalizeComparable(incoming[meta.key], meta.decimals);
      if (curVal !== incVal) {
        diffs.push({
          field: meta.key,
          currentValue: curVal,
          incomingValue: incVal,
        });
        if (curVal !== undefined && incVal === undefined) {
          hasEmptyIncomingOverExisting = true;
        }
      }
    }

    if (diffs.length === 0) {
      unchangedRecords.push({
        ...current,
        name: current.name || incoming.name || catalogSku?.name,
      });
    } else {
      totalDifferingFields += diffs.length;
      conflicts.push({
        skuKey: key,
        skuId: incoming.skuId,
        displayName:
          catalogSku?.name || current.name || incoming.name || `SKU ${incoming.skuId}`,
        inCurrentCatalog: Boolean(catalogSku),
        current,
        incoming,
        diffs,
      });
    }
  }

  // Sort conflicts: items in current catalog first, then by number of diffs desc, then SKU id
  conflicts.sort((a, b) => {
    if (a.inCurrentCatalog !== b.inCurrentCatalog) {
      return a.inCurrentCatalog ? -1 : 1;
    }
    if (a.diffs.length !== b.diffs.length) {
      return b.diffs.length - a.diffs.length;
    }
    return a.skuId.localeCompare(b.skuId);
  });

  return {
    newRecords,
    unchangedRecords,
    conflicts,
    totalDifferingFields,
    hasEmptyIncomingOverExisting,
  };
}

export function buildResolvedConflictRecord(
  conflict: LogisticsSkuConflict,
  skuChoices: Partial<Record<LogisticsFieldKey, FieldChoice>> | undefined,
  nowIso: string
): {
  record: LogisticsDataRecord;
  usedIncomingCount: number;
  usedCurrentCount: number;
} {
  let usedIncomingCount = 0;
  let usedCurrentCount = 0;

  const merged: LogisticsDataRecord = {
    ...conflict.current,
    skuId: conflict.current.skuId || conflict.incoming.skuId,
    name: conflict.current.name || conflict.incoming.name,
  };

  for (const diff of conflict.diffs) {
    const choice = skuChoices?.[diff.field] ?? 'current';
    if (choice === 'incoming') {
      usedIncomingCount += 1;
      if (diff.field === 'unitsPerBox') {
        merged.unitsPerBox = conflict.incoming.unitsPerBox;
      } else if (diff.field === 'boxesPerLayer') {
        merged.boxesPerLayer = conflict.incoming.boxesPerLayer;
      } else if (diff.field === 'layersPerPallet') {
        merged.layersPerPallet = conflict.incoming.layersPerPallet;
      } else if (diff.field === 'boxesPerPallet') {
        merged.boxesPerPallet = conflict.incoming.boxesPerPallet;
      } else if (diff.field === 'boxHeightCm') {
        merged.boxHeightCm = conflict.incoming.boxHeightCm;
      } else if (diff.field === 'boxWidthCm') {
        merged.boxWidthCm = conflict.incoming.boxWidthCm;
      } else if (diff.field === 'boxLengthCm') {
        merged.boxLengthCm = conflict.incoming.boxLengthCm;
      } else if (diff.field === 'boxWeightGrams') {
        merged.boxWeightGrams = conflict.incoming.boxWeightGrams;
      }
    } else {
      usedCurrentCount += 1;
    }
  }

  if (usedIncomingCount > 0) {
    merged.updatedAtIso = nowIso;
  }

  return {
    record: merged,
    usedIncomingCount,
    usedCurrentCount,
  };
}

export function resolveLogisticsImport(
  analysis: LogisticsDiffAnalysis,
  choices: ConflictResolutionMap
): {
  recordsToSave: LogisticsDataRecord[];
  resolutionSummary: LogisticsConflictResolutionSummary;
} {
  const nowIso = new Date().toISOString();
  const recordsToSave: LogisticsDataRecord[] = [...analysis.newRecords];

  let updatedCount = 0;
  let mixedCount = 0;
  let keptCurrentCount = 0;

  for (const conflict of analysis.conflicts) {
    const { record, usedIncomingCount, usedCurrentCount } =
      buildResolvedConflictRecord(conflict, choices[conflict.skuKey], nowIso);

    if (usedIncomingCount === 0) {
      keptCurrentCount += 1;
    } else {
      updatedCount += 1;
      if (usedCurrentCount > 0) {
        mixedCount += 1;
      }
      recordsToSave.push(record);
    }
  }

  return {
    recordsToSave,
    resolutionSummary: {
      addedCount: analysis.newRecords.length,
      updatedCount,
      mixedCount,
      keptCurrentCount,
      unchangedCount: analysis.unchangedRecords.length,
      totalConflictsResolved: analysis.conflicts.length,
    },
  };
}
