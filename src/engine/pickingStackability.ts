import {
  SkuItem,
  StackabilityOverrideMap,
  StackabilityTier,
} from '../types/logistics';
import {
  PICKING_ROUTE_INDEX_MAP,
  getPickingLayoutSortKey,
  isAisle1OddPickingLevel1Or2,
  parseWarehousePosition,
} from './warehouseLayout';

export type DeviationSeverity = 'critical' | 'moderate' | 'ok';

export type PickingAisleCode = '3' | '2' | '1' | '0' | 'PAN' | 'OTHER';

export interface StackabilityTierMeta {
  tier: StackabilityTier;
  shortLabel: string;
  label: string;
  description: string;
  expectedAislesLabel: string;
  barColor: string;
}

export const STACKABILITY_TIER_ORDER: StackabilityTier[] = [0, 1, 2, 3, 4];

export const STACKABILITY_TIER_META: Record<StackabilityTier, StackabilityTierMeta> = {
  0: {
    tier: 0,
    shortLabel: 'En bandeja',
    label: 'En bandeja — Bandeja Plástica',
    description: 'Artículos en bandejas de plástico rígido con muy buena apilabilidad.',
    expectedAislesLabel: 'Calle 3 / Calle 2 / Calle 1',
    barColor: '#2563eb',
  },
  1: {
    tier: 1,
    shortLabel: 'N1 · Base',
    label: 'Nivel 1 — Base / Pesado',
    description: 'Cajas rígidas o pesadas (>= 9 kg) aptas para iniciar el pallet.',
    expectedAislesLabel: 'Calle 3 / Calle 2',
    barColor: '#0369a1',
  },
  2: {
    tier: 2,
    shortLabel: 'N2 · Media',
    label: 'Nivel 2 — Apilable Medio',
    description: 'Bultos medianos (4,5–9 kg) con buena resistencia estructural.',
    expectedAislesLabel: 'Calle 2 / Calle 1',
    barColor: '#0d9488',
  },
  3: {
    tier: 3,
    shortLabel: 'N3 · Liviana',
    label: 'Nivel 3 — Liviano / Semi-frágil',
    description: 'Bultos livianos (2–4,5 kg) o envases de resistencia moderada.',
    expectedAislesLabel: 'Calle 1 / Calle 0',
    barColor: '#d97706',
  },
  4: {
    tier: 4,
    shortLabel: 'N4 · Frágil',
    label: 'Nivel 4 — Frágil / Tope de Pallet',
    description: 'Panificados, pastas frescas, potes blandos o < 2 kg (deben ir arriba).',
    expectedAislesLabel: 'Calle 0 final / Calle PAN',
    barColor: '#dc2626',
  },
};

export interface PickingAisleBand {
  code: PickingAisleCode;
  label: string;
  shortLabel: string;
  routeHint: string;
  idealTierRange: [StackabilityTier, StackabilityTier];
  idealLabel: string;
}

export const PICKING_AISLE_BANDS: PickingAisleBand[] = [
  {
    code: '3',
    label: 'Calle 3',
    shortLabel: 'C3',
    routeHint: '47 → 1 (Inicio)',
    idealTierRange: [1, 2],
    idealLabel: 'Base / Media (N1–N2)',
  },
  {
    code: '2',
    label: 'Calle 2',
    shortLabel: 'C2',
    routeHint: '48 → 1',
    idealTierRange: [1, 2],
    idealLabel: 'Base / Media (N1–N2)',
  },
  {
    code: '1',
    label: 'Calle 1',
    shortLabel: 'C1',
    routeHint: '48 → 1 (N1/N2)',
    idealTierRange: [2, 3],
    idealLabel: 'Media / Liviana (N2–N3)',
  },
  {
    code: '0',
    label: 'Calle 0',
    shortLabel: 'C0',
    routeHint: '76 → 0',
    idealTierRange: [3, 4],
    idealLabel: 'Liviana / Frágil (N3–N4)',
  },
  {
    code: 'PAN',
    label: 'Calle PAN',
    shortLabel: 'PAN',
    routeHint: '1 → 31 (Cierre)',
    idealTierRange: [4, 4],
    idealLabel: 'Frágil / Tope (N4)',
  },
];

export interface PickingSequenceRow {
  rowKey: string;
  sequenceNumber: number;
  layoutRouteIndex: number | null;
  sortKey: number;
  slotCode: string;
  aisleCode: PickingAisleCode;
  aisleLabel: string;
  positionNum: number | null;
  levelNum: number | null;
  isAisle1OddN1N2: boolean;
  isBlocked: boolean;
  sku: SkuItem;
  slotQty: number;
  orderedBoxes: number;
  boxWeightKg: number | null;
  boxVolumeDm3: number | null;
  layersPerPallet: number | null;
  tier: StackabilityTier;
  autoTier: StackabilityTier;
  isManualOverride: boolean;
  tierSource: 'manual' | 'peso' | 'categoria';
  tierBasisLabel: string;
  severity: DeviationSeverity;
  deviationType:
    | 'none'
    | 'heavy_after_fragile'
    | 'fragile_at_start'
    | 'weight_spike'
    | 'zone_mismatch'
    | 'local_inversion';
  deviationTitle: string;
  deviationDetail: string;
  suggestedTarget: string;
  precedingFragileCount: number;
  weightJumpKg: number | null;
}

export interface PickingAisleAuditSummary {
  band: PickingAisleBand;
  totalRows: number;
  uniqueSkus: number;
  criticalCount: number;
  moderateCount: number;
  okCount: number;
  tierCounts: Record<StackabilityTier, number>;
  avgWeightKg: number | null;
  withWeightCount: number;
  totalPickingBoxes: number;
}

export interface PickingOrderAuditResult {
  rows: PickingSequenceRow[];
  aisleSummaries: PickingAisleAuditSummary[];
  totalPositions: number;
  uniqueSkus: number;
  criticalCount: number;
  moderateCount: number;
  okCount: number;
  withWeightCount: number;
  missingWeightCount: number;
  manualOverrideCount: number;
  compliancePct: number;
  criticalSkuIds: string[];
  allDeviationSkuIds: string[];
}

const PLASTIC_TRAY_KEYWORDS =
  /\b(bandeja\s*plast|cajon\s*plast|cajón\s*plast|en\s*bandeja|gaveta|canasto\s*plast)\b/i;

const FRAGILE_KEYWORDS =
  /\b(pan\b|panif|lactal|bimbo|fargo|factura|medialuna|budin|magdalena|muffin|pionono|prepizz|tapa|tapas|empanada|pascualina|tarta|pasta\s*fresca|pastas|raviol|sorrentin|noqui|ñoqui|fideo\s*fresco|tallarin|capellet|cappelletti|lasagna|canelon|ensalada|huevo|huevos|flan|postre|postrecito|gelatina|mousse|ricota\s*pote|yogur.*pote|yogur.*vaso|sachet|crema.*sachet|chantilly|torta|bizcochuelo|grisines|tostada|galletita\s*agua)\b/i;

const LIGHT_KEYWORDS =
  /\b(yogur|yogurt|untable|casancrem|finlandia|mendicrim|crema|queso\s*crema|queso\s*rallado|rallado|feta|feteado|fetas|salchicha|salchichas|vienissima|paty|hamburguesa|medallon|nugget|milanesa|rebozado|levadura|margarina\s*pote|manteca\s*100|manteca\s*200|dulce\s*de\s*leche\s*pote|jugo\s*individual|mini|snack)\b/i;

const HEAVY_BASE_KEYWORDS =
  /\b(horma|barra|media\s*res|cuarto|cajon|cajón|bidon|bidón|balde|pack\s*x?\s*12|pack\s*x?\s*24|leche\s*uht|leche\s*larga|leche\s*x\s*12|caja\s*cerrada|carne|vacio|vacío|asado|nalga|cuadril|bola\s*de\s*lomo|peceto|bondiola\s*entera|jamon\s*cocido\s*pieza|paleta\s*pieza|mortadela\s*pieza|queso\s*cremoso\s*horma|queso\s*barra|tybo\s*barra|dambo|sardo\s*horma|reggianito|provolone|manteca\s*5\s*kg|dulce\s*10\s*kg|cerveza|gaseosa|agua\s*pack)\b/i;

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function inferAutoStackability(sku: SkuItem): {
  tier: StackabilityTier;
  source: 'peso' | 'categoria';
  basisLabel: string;
} {
  const weightKg =
    sku.boxWeightGrams && sku.boxWeightGrams > 0
      ? sku.boxWeightGrams / 1000
      : null;
  const layers =
    sku.layersPerPallet && sku.layersPerPallet > 0
      ? sku.layersPerPallet
      : sku.boxesPerPallet > 0 && sku.boxesPerLayer > 0
        ? Math.max(1, Math.round(sku.boxesPerPallet / sku.boxesPerLayer))
        : null;

  const text = normalizeText(`${sku.name} ${sku.category}`);
  const isPlasticTray = PLASTIC_TRAY_KEYWORDS.test(text);
  const isFragileName = FRAGILE_KEYWORDS.test(text);
  const isLightName = LIGHT_KEYWORDS.test(text);
  const isHeavyName = HEAVY_BASE_KEYWORDS.test(text);

  // Explicit rigid plastic tray / crate packaging has very good stackability
  if (isPlasticTray) {
    const basis =
      weightKg !== null
        ? `Bandeja plástica (${weightKg.toFixed(1).replace('.', ',')} kg)`
        : 'Bandeja plástica';
    return { tier: 0, source: weightKg !== null ? 'peso' : 'categoria', basisLabel: basis };
  }

  // Explicit fragile product families (bread, fresh pasta, soft cups) cannot be used as heavy base
  if (isFragileName && (weightKg === null || weightKg < 7.5)) {
    const basis =
      weightKg !== null
        ? `Frágil (${weightKg.toFixed(1).replace('.', ',')} kg)`
        : 'Rubro frágil / tope';
    return { tier: 4, source: weightKg !== null ? 'peso' : 'categoria', basisLabel: basis };
  }

  // Real logistical box weight is the primary physical signal when loaded
  if (weightKg !== null) {
    const kgText = `${weightKg.toFixed(1).replace('.', ',')} kg`;
    const layerSuffix = layers ? ` · ${layers} cam.` : '';

    if (weightKg >= 9.0) {
      // Heavy box with very low layers (<=2) might be bulky/fragile; otherwise Base N1
      if (layers !== null && layers <= 2 && isFragileName) {
        return { tier: 3, source: 'peso', basisLabel: `${kgText}${layerSuffix}` };
      }
      return { tier: 1, source: 'peso', basisLabel: `${kgText}${layerSuffix}` };
    }
    if (weightKg >= 4.5) {
      if (layers !== null && layers >= 7 && weightKg >= 7.5 && !isLightName) {
        return { tier: 1, source: 'peso', basisLabel: `${kgText}${layerSuffix}` };
      }
      return { tier: 2, source: 'peso', basisLabel: `${kgText}${layerSuffix}` };
    }
    if (weightKg >= 2.0) {
      return { tier: 3, source: 'peso', basisLabel: `${kgText}${layerSuffix}` };
    }
    return { tier: 4, source: 'peso', basisLabel: `${kgText}${layerSuffix}` };
  }

  // Fallback inference using product name, category, and pallet layer resistance
  if (isHeavyName) {
    return { tier: 1, source: 'categoria', basisLabel: 'Rubro pesado / base' };
  }
  if (isLightName) {
    return { tier: 3, source: 'categoria', basisLabel: 'Rubro liviano' };
  }

  const cat = normalizeText(sku.category || '');
  const zone = normalizeText(sku.zone || '');

  if (cat.includes('panif') || cat.includes('pasta') || cat.includes('postre')) {
    return { tier: 4, source: 'categoria', basisLabel: `Cat. ${sku.category || 'Frágil'}` };
  }
  if (cat.includes('carn') || zone.includes('carnico')) {
    return { tier: 1, source: 'categoria', basisLabel: 'Cárnicos (estimado)' };
  }
  if (cat.includes('bebida') || cat.includes('leche')) {
    return { tier: 1, source: 'categoria', basisLabel: 'Bebidas/Leches (est.)' };
  }
  if (cat.includes('fiambre') || cat.includes('queso') || cat.includes('embutid')) {
    if (layers !== null && layers >= 6) {
      return { tier: 1, source: 'categoria', basisLabel: `${sku.category} · ${layers} cam.` };
    }
    return { tier: 2, source: 'categoria', basisLabel: `${sku.category || 'Lácteos/Fiambres'} (est.)` };
  }
  if (cat.includes('lact') || cat.includes('yogur')) {
    return { tier: 3, source: 'categoria', basisLabel: `${sku.category || 'Lácteos'} (est.)` };
  }

  if (layers !== null) {
    if (layers >= 6) return { tier: 1, source: 'categoria', basisLabel: `${layers} camadas/pallet` };
    if (layers >= 4) return { tier: 2, source: 'categoria', basisLabel: `${layers} camadas/pallet` };
    if (layers === 3) return { tier: 3, source: 'categoria', basisLabel: `${layers} camadas/pallet` };
    return { tier: 4, source: 'categoria', basisLabel: `${layers} cam. (baja apil.)` };
  }

  return { tier: 2, source: 'categoria', basisLabel: 'Estándar (sin peso)' };
}

function getAisleCode(aisleKey: string): PickingAisleCode {
  if (aisleKey === '3') return '3';
  if (aisleKey === '2') return '2';
  if (aisleKey === '1') return '1';
  if (aisleKey === '0') return '0';
  if (aisleKey === 'PAN') return 'PAN';
  return 'OTHER';
}

function getAisleDisplayLabel(code: PickingAisleCode): string {
  if (code === 'PAN') return 'Calle PAN';
  if (code === 'OTHER') return 'Otra ubicación';
  return `Calle ${code}`;
}

export function computePickingOrderAudit(params: {
  skus: SkuItem[];
  blockedSlotIds: string[];
  overrides: StackabilityOverrideMap;
  excludeAisle1OddN1N2?: boolean;
}): PickingOrderAuditResult {
  const { skus, blockedSlotIds, overrides, excludeAisle1OddN1N2 = false } = params;
  const blockedSet = new Set(blockedSlotIds.map((s) => s.trim().toUpperCase()));

  interface RawSlotItem {
    slotCode: string;
    aisleCode: PickingAisleCode;
    positionNum: number | null;
    levelNum: number | null;
    sortKey: number;
    layoutRouteIndex: number | null;
    sku: SkuItem;
    slotQty: number;
  }

  const rawItems: RawSlotItem[] = [];

  for (const sku of skus) {
    if (sku.stockPositions !== undefined) {
      const seenSlots = new Map<string, number>();
      for (const sp of sku.stockPositions) {
        if (sp.qty <= 0) continue;
        const parsed = parseWarehousePosition(sp.slot);
        const isPicking = sp.role === 'picking' || parsed?.role === 'picking';
        if (!isPicking) continue;
        const canonical = parsed
          ? parsed.canonicalCode
          : sp.slot.trim().toUpperCase();
        if (!canonical || canonical === 'SIN ASIGNAR') continue;
        if (excludeAisle1OddN1N2 && isAisle1OddPickingLevel1Or2(canonical)) {
          continue;
        }
        seenSlots.set(canonical, (seenSlots.get(canonical) || 0) + sp.qty);
      }

      for (const [slotCode, qty] of seenSlots.entries()) {
        const parsed = parseWarehousePosition(slotCode);
        const aisleCode = getAisleCode(parsed?.aisleKey || '');
        const layoutRouteIndex = PICKING_ROUTE_INDEX_MAP.get(slotCode) ?? null;
        rawItems.push({
          slotCode,
          aisleCode,
          positionNum: parsed?.position ?? null,
          levelNum: parsed?.level ?? null,
          sortKey: getPickingLayoutSortKey(slotCode),
          layoutRouteIndex,
          sku,
          slotQty: qty,
        });
      }
      continue;
    }

    // Fallback when using catalog/seed SKUs without stockPositions array
    const rawSlot = (sku.pickingSlot || '').trim();
    if (!rawSlot || rawSlot.toLowerCase() === 'sin asignar') continue;
    const parsed = parseWarehousePosition(rawSlot);
    const isPicking = Boolean(parsed && parsed.role === 'picking') || sku.stockPicking > 0;
    if (!isPicking) continue;
    const canonical = parsed ? parsed.canonicalCode : rawSlot.toUpperCase();
    if (excludeAisle1OddN1N2 && isAisle1OddPickingLevel1Or2(canonical)) {
      continue;
    }
    const aisleCode = getAisleCode(parsed?.aisleKey || '');
    const layoutRouteIndex = PICKING_ROUTE_INDEX_MAP.get(canonical) ?? null;

    rawItems.push({
      slotCode: canonical,
      aisleCode,
      positionNum: parsed?.position ?? null,
      levelNum: parsed?.level ?? null,
      sortKey: getPickingLayoutSortKey(canonical),
      layoutRouteIndex,
      sku,
      slotQty: sku.stockPicking,
    });
  }

  // Sort strictly by exact picking layout sequence: C3 (47↓) → C2 (48↓) → C1 (48↓) → C0 (76↓) → PAN (1↑)
  rawItems.sort((a, b) => {
    if (a.sortKey !== b.sortKey) return a.sortKey - b.sortKey;
    return a.sku.id.localeCompare(b.sku.id);
  });

  const rows: PickingSequenceRow[] = [];
  let seenFragileCount = 0;
  let seenLightOrFragileCount = 0;
  const recentWeights: Array<{ weightKg: number; tier: StackabilityTier; slotCode: string }> = [];

  for (let i = 0; i < rawItems.length; i++) {
    const item = rawItems[i];
    const sku = item.sku;
    const skuKey = sku.id.toUpperCase();
    const auto = inferAutoStackability(sku);
    const overrideTier = overrides[skuKey];
    const tier: StackabilityTier = overrideTier ?? auto.tier;
    const isManualOverride = overrideTier !== undefined;

    const boxWeightKg =
      sku.boxWeightGrams && sku.boxWeightGrams > 0
        ? Math.round((sku.boxWeightGrams / 1000) * 100) / 100
        : null;
    const boxVolumeDm3 =
      sku.boxHeightCm && sku.boxWidthCm && sku.boxLengthCm
        ? Math.round(
            ((sku.boxHeightCm * sku.boxWidthCm * sku.boxLengthCm) / 1000) * 10
          ) / 10
        : null;
    const layersPerPallet =
      sku.layersPerPallet && sku.layersPerPallet > 0
        ? sku.layersPerPallet
        : sku.boxesPerPallet > 0 && sku.boxesPerLayer > 0
          ? Math.max(1, Math.round(sku.boxesPerPallet / sku.boxesPerLayer))
          : null;

    const orderedBoxes = Object.values(sku.demandByGroup || {}).reduce(
      (sum, v) => sum + (v || 0),
      0
    );

    // Check recent lighter/fragile weight in preceding window (last 10 positions with weight)
    let minRecentFragileWeightKg: number | null = null;
    let recentRefSlot = '';
    const lookbackStart = Math.max(0, recentWeights.length - 12);
    for (let j = lookbackStart; j < recentWeights.length; j++) {
      const rw = recentWeights[j];
      if (rw.tier >= 3) {
        if (minRecentFragileWeightKg === null || rw.weightKg < minRecentFragileWeightKg) {
          minRecentFragileWeightKg = rw.weightKg;
          recentRefSlot = rw.slotCode;
        }
      }
    }
    const weightJumpKg =
      boxWeightKg !== null && minRecentFragileWeightKg !== null
        ? Math.round((boxWeightKg - minRecentFragileWeightKg) * 10) / 10
        : null;

    // Evaluate deviation based on physical aisle band + preceding sequence
    let severity: DeviationSeverity = 'ok';
    let deviationType: PickingSequenceRow['deviationType'] = 'none';
    let deviationTitle = 'En secuencia';
    let deviationDetail = 'Ubicación coherente con el orden de apilabilidad del recorrido.';
    let suggestedTarget = 'Mantener posición';

    const aisle = item.aisleCode;

    if (tier === 0) {
      // "En bandeja" (bandejas de plástico con muy buena apilabilidad):
      // Excelente comportamiento en C3, C2 y C1; solo alerta si una bandeja pesada queda al final sobre frágiles.
      if (
        (aisle === '0' || aisle === 'PAN') &&
        boxWeightKg !== null &&
        boxWeightKg >= 8.0
      ) {
        severity = 'critical';
        deviationType = 'heavy_after_fragile';
        deviationTitle = 'Bandeja pesada al final del recorrido';
        deviationDetail = `Bandeja de ${boxWeightKg
          .toFixed(1)
          .replace('.', ',')} kg ubicada en ${getAisleDisplayLabel(aisle)}${
          seenFragileCount > 0 ? ` luego de ${seenFragileCount} frágil(es)` : ''
        }.`;
        suggestedTarget = 'Mover a Calle 3 o Calle 2';
      } else if (
        aisle === 'PAN' &&
        boxWeightKg !== null &&
        boxWeightKg >= 4.5
      ) {
        severity = 'moderate';
        deviationType = 'zone_mismatch';
        deviationTitle = 'Bandeja con peso en tramo Calle PAN';
        deviationDetail = `Bandeja plástica de ${boxWeightKg
          .toFixed(1)
          .replace('.', ',')} kg en cierre de recorrido.`;
        suggestedTarget = 'Adelantar hacia Calle 1 o Calle 0';
      } else {
        deviationDetail =
          'Bandeja plástica rígida con muy buena apilabilidad en ubicación apta.';
      }
    } else if (tier === 1 && (aisle === '0' || aisle === 'PAN')) {
      severity = 'critical';
      deviationType = 'heavy_after_fragile';
      deviationTitle = 'Base pesada al final del recorrido';
      deviationDetail =
        seenFragileCount > 0
          ? `Se carga encima de ${seenFragileCount} ${
              seenFragileCount === 1 ? 'posición frágil previa' : 'posiciones frágiles previas'
            } (${getAisleDisplayLabel(aisle)}). Riesgo directo de aplastamiento.`
          : `Artículo pesado/base ubicado en tramo final (${getAisleDisplayLabel(aisle)}).`;
      suggestedTarget = 'Mover a Calle 3 o Calle 2';
    } else if (tier === 4 && (aisle === '3' || aisle === '2')) {
      severity = 'critical';
      deviationType = 'fragile_at_start';
      deviationTitle = 'Frágil al inicio del pallet';
      deviationDetail = `Ubicado en ${getAisleDisplayLabel(
        aisle
      )}: quedará en la base recibiendo carga pesada de calles posteriores.`;
      suggestedTarget = 'Mover a Calle 0 final o Calle PAN';
    } else if (tier === 2 && aisle === 'PAN') {
      severity = 'critical';
      deviationType = 'heavy_after_fragile';
      deviationTitle = 'Carga media en Calle PAN (cierre)';
      deviationDetail = `Artículo de carga media al final del recorrido${
        seenFragileCount > 0 ? `, tras ${seenFragileCount} posiciones frágiles` : ''
      }.`;
      suggestedTarget = 'Mover a Calle 2 o Calle 1';
    } else if (
      boxWeightKg !== null &&
      minRecentFragileWeightKg !== null &&
      boxWeightKg >= 8.0 &&
      weightJumpKg !== null &&
      weightJumpKg >= 4.5 &&
      boxWeightKg >= minRecentFragileWeightKg * 2.0 &&
      aisle !== '3' &&
      aisle !== '2'
    ) {
      severity = 'critical';
      deviationType = 'weight_spike';
      deviationTitle = `Salto de peso (+${weightJumpKg.toFixed(1).replace('.', ',')} kg)`;
      deviationDetail = `Bulto de ${boxWeightKg
        .toFixed(1)
        .replace('.', ',')} kg luego de liviano/frágil (${minRecentFragileWeightKg
        .toFixed(1)
        .replace('.', ',')} kg en ${recentRefSlot}).`;
      suggestedTarget = 'Adelantar hacia Calle 3 o Calle 2';
    } else if (tier === 1 && aisle === '1') {
      severity = 'moderate';
      deviationType = seenFragileCount > 0 ? 'local_inversion' : 'zone_mismatch';
      deviationTitle =
        seenFragileCount > 0
          ? 'Base pesada tras artículos frágiles'
          : 'Base pesada desplazada a Calle 1';
      deviationDetail =
        seenFragileCount > 0
          ? `Aparece en Calle 1 después de ${seenFragileCount} posición(es) frágil(es).`
          : 'Conviene ubicar cargas base en Calle 3 o Calle 2 para armar base firme.';
      suggestedTarget = 'Reubicar en Calle 3 o Calle 2';
    } else if (tier === 4 && aisle === '1') {
      severity = 'moderate';
      deviationType = 'zone_mismatch';
      deviationTitle = 'Frágil adelantado en Calle 1';
      deviationDetail =
        'Queda expuesto a mercadería de Calle 0 y resto de Calle 1 encima.';
      suggestedTarget = 'Desplazar a Calle 0 final o Calle PAN';
    } else if (tier === 3 && aisle === '3') {
      severity = 'moderate';
      deviationType = 'zone_mismatch';
      deviationTitle = 'Liviano en cabecera de Calle 3';
      deviationDetail =
        'Bulto liviano al inicio del recorrido; conviene reservar Calle 3 para base pesada.';
      suggestedTarget = 'Reubicar en Calle 1 o Calle 0';
    } else if (tier === 2 && aisle === '0') {
      severity = 'moderate';
      deviationType =
        seenLightOrFragileCount > 5 ? 'local_inversion' : 'zone_mismatch';
      deviationTitle = 'Carga media en tramo de Calle 0';
      deviationDetail =
        'Artículo de apilabilidad media en sector destinado a livianos y cierre.';
      suggestedTarget = 'Adelantar a Calle 2 o Calle 1';
    } else if (tier === 3 && aisle === 'PAN') {
      // Slightly firmer item in PAN is only moderate if heavy enough (>3.5kg)
      if (boxWeightKg !== null && boxWeightKg >= 3.5) {
        severity = 'moderate';
        deviationType = 'zone_mismatch';
        deviationTitle = 'Liviano de mayor peso en Calle PAN';
        deviationDetail = `Bulto de ${boxWeightKg
          .toFixed(1)
          .replace('.', ',')} kg en tramo final de panificados/frágiles.`;
        suggestedTarget = 'Mover a Calle 0 o Calle 1';
      }
    } else if (
      tier === 1 &&
      aisle === '2' &&
      seenFragileCount > 0
    ) {
      severity = 'moderate';
      deviationType = 'local_inversion';
      deviationTitle = 'Inversión tras frágil en tramo inicial';
      deviationDetail = `Se pickea carga base luego de ${seenFragileCount} artículo(s) frágil(es) mal ubicado(s) antes.`;
      suggestedTarget = 'Corregir frágiles previos hacia C0/PAN';
    }

    rows.push({
      rowKey: `${item.slotCode}__${sku.id}`,
      sequenceNumber: i + 1,
      layoutRouteIndex: item.layoutRouteIndex,
      sortKey: item.sortKey,
      slotCode: item.slotCode,
      aisleCode: aisle,
      aisleLabel: getAisleDisplayLabel(aisle),
      positionNum: item.positionNum,
      levelNum: item.levelNum,
      isAisle1OddN1N2: isAisle1OddPickingLevel1Or2(item.slotCode),
      isBlocked: blockedSet.has(item.slotCode),
      sku,
      slotQty: item.slotQty,
      orderedBoxes,
      boxWeightKg,
      boxVolumeDm3,
      layersPerPallet,
      tier,
      autoTier: auto.tier,
      isManualOverride,
      tierSource: isManualOverride ? 'manual' : auto.source,
      tierBasisLabel: isManualOverride ? 'Ajuste manual' : auto.basisLabel,
      severity,
      deviationType,
      deviationTitle,
      deviationDetail,
      suggestedTarget,
      precedingFragileCount: seenFragileCount,
      weightJumpKg,
    });

    if (tier === 4) seenFragileCount++;
    if (tier >= 3) seenLightOrFragileCount++;
    if (boxWeightKg !== null) {
      recentWeights.push({ weightKg: boxWeightKg, tier, slotCode: item.slotCode });
    }
  }

  // Per-aisle summary in exact layout walkthrough order
  const aisleSummaries: PickingAisleAuditSummary[] = PICKING_AISLE_BANDS.map(
    (band) => {
      const aisleRows = rows.filter((r) => r.aisleCode === band.code);
      const tierCounts: Record<StackabilityTier, number> = {
        0: 0,
        1: 0,
        2: 0,
        3: 0,
        4: 0,
      };
      let criticalCount = 0;
      let moderateCount = 0;
      let okCount = 0;
      let weightSum = 0;
      let withWeightCount = 0;
      let totalPickingBoxes = 0;
      const skuSet = new Set<string>();

      for (const r of aisleRows) {
        tierCounts[r.tier]++;
        skuSet.add(r.sku.id);
        totalPickingBoxes += r.slotQty;
        if (r.severity === 'critical') criticalCount++;
        else if (r.severity === 'moderate') moderateCount++;
        else okCount++;
        if (r.boxWeightKg !== null) {
          weightSum += r.boxWeightKg;
          withWeightCount++;
        }
      }

      return {
        band,
        totalRows: aisleRows.length,
        uniqueSkus: skuSet.size,
        criticalCount,
        moderateCount,
        okCount,
        tierCounts,
        avgWeightKg:
          withWeightCount > 0
            ? Math.round((weightSum / withWeightCount) * 10) / 10
            : null,
        withWeightCount,
        totalPickingBoxes,
      };
    }
  );

  const uniqueSkuSet = new Set<string>();
  const criticalSkuSet = new Set<string>();
  const allDevSkuSet = new Set<string>();
  let criticalCount = 0;
  let moderateCount = 0;
  let okCount = 0;
  let withWeightCount = 0;
  let manualOverrideCount = 0;

  for (const r of rows) {
    uniqueSkuSet.add(r.sku.id);
    if (r.boxWeightKg !== null) withWeightCount++;
    if (r.isManualOverride) manualOverrideCount++;
    if (r.severity === 'critical') {
      criticalCount++;
      criticalSkuSet.add(r.sku.id);
      allDevSkuSet.add(r.sku.id);
    } else if (r.severity === 'moderate') {
      moderateCount++;
      allDevSkuSet.add(r.sku.id);
    } else {
      okCount++;
    }
  }

  const totalPositions = rows.length;
  const compliancePct =
    totalPositions > 0 ? Math.round((okCount / totalPositions) * 100) : 100;

  return {
    rows,
    aisleSummaries,
    totalPositions,
    uniqueSkus: uniqueSkuSet.size,
    criticalCount,
    moderateCount,
    okCount,
    withWeightCount,
    missingWeightCount: totalPositions - withWeightCount,
    manualOverrideCount,
    compliancePct,
    criticalSkuIds: Array.from(criticalSkuSet),
    allDeviationSkuIds: Array.from(allDevSkuSet),
  };
}

export function exportPickingOrderAuditCsv(rows: PickingSequenceRow[]): void {
  const headers = [
    'Orden_Secuencia',
    'Indice_Layout',
    'Posicion',
    'Calle',
    'SKU',
    'Descripcion',
    'Categoria',
    'ABC',
    'Stock_Picking',
    'Pedido_Hoy',
    'Peso_Bulto_Kg',
    'Camadas_Pallet',
    'Nivel_Apilabilidad',
    'Origen_Clasificacion',
    'Estado_Desvio',
    'Diagnostico',
    'Detalle',
    'Sugerencia_Ubicacion',
  ];

  const escape = (val: string | number | null | undefined) => {
    const str = val === null || val === undefined ? '' : String(val);
    if (str.includes(';') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const lines = [
    headers.join(';'),
    ...rows.map((r) =>
      [
        r.sequenceNumber,
        r.layoutRouteIndex ?? '',
        r.slotCode,
        r.aisleLabel,
        r.sku.id,
        r.sku.name,
        r.sku.category,
        r.sku.abc,
        r.slotQty,
        r.orderedBoxes,
        r.boxWeightKg !== null ? r.boxWeightKg.toFixed(2).replace('.', ',') : '',
        r.layersPerPallet ?? '',
        STACKABILITY_TIER_META[r.tier].label,
        r.tierBasisLabel,
        r.severity === 'critical'
          ? 'Critico'
          : r.severity === 'moderate'
            ? 'Moderado'
            : 'Correcto',
        r.deviationTitle,
        r.deviationDetail,
        r.suggestedTarget,
      ]
        .map(escape)
        .join(';')
    ),
  ];

  const blob = new Blob(['\uFEFF' + lines.join('\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `orden_picking_apilabilidad_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
