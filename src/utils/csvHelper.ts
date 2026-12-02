import {
  AbcClass,
  AggregatedOrderRow,
  BranchGroup,
  BranchRecord,
  ColdZone,
  DailyKpiTargets,
  DailyLogEntry,
  DailyRootCause,
  DailyShiftType,
  LogisticsDataRecord,
  LogisticsImportStats,
  MonthlyBranchRecord,
  MonthlyDispatchSnapshot,
  MonthlySkuRecord,
  OrderLineSnapshot,
  OrdersParseStats,
  PreparedDispatchSlot,
  PrioritizedTask,
  PromoType,
  SkuItem,
  SlotStockEntry,
  StockSnapshotParseStats,
  StockSnapshotRow,
  StorageBufferSummary,
  StorageBufferUc,
  WeekDay,
} from '../types/logistics';
import { getPromoMultiplier } from '../data/warehouseSeed';
import { computeDailyMetrics, DAILY_ROOT_CAUSES } from '../data/dailyKpiSeed';
import {
  parseWarehousePosition,
  parseWarehousePositionFromParts,
} from '../engine/warehouseLayout';
import { parseFlexibleMonthPeriod } from '../engine/monthlyHistoryAnalytics';

export function exportPrioritizedPlanCsv(tasks: PrioritizedTask[], currentTimeLabel: string) {
  const headers = [
    'Orden',
    'Score_Prioridad',
    'Nivel_Urgencia',
    'Estado',
    'SKU',
    'Producto',
    'Categoria',
    'ABC',
    'Oferta_Activa',
    'Multiplicador_Oferta',
    'Camara',
    'Pasillo',
    'Posicion_Picking',
    'Posicion_Pulmon',
    'Stock_Picking_Bultos',
    'Capacidad_Picking',
    'Stock_Pulmon_Bultos',
    'Demanda_Olas_Ajustada',
    'Deficit_Neto_Bultos',
    'Bultos_a_Reponer',
    'Tipo_Bajada',
    'Coef_Pal_Bultos',
    'Pallets_Completos',
    'Bultos_Parciales',
    'Fuente_Datos_Logisticos',
    'Camadas',
    'Pallets_Eq',
    'Grupo_Critico',
    'Hora_Corte_Critico',
    'Antiguedad_Pedido_Dias',
    'Dias_Para_Vencer_10d',
    'Dias_Vencimiento_FEFO',
    'Autoelevador_Asignado',
    'Instruccion_Operativa',
  ];

  const escapeCsv = (val: string | number | null | undefined): string => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes(';')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = tasks
    .filter((t) => t.netDeficit > 0 || t.sku.status !== 'Pendiente')
    .map((task, idx) => [
      idx + 1,
      task.score,
      task.urgency,
      task.sku.status,
      task.sku.id,
      task.sku.name,
      task.sku.category,
      task.sku.abc,
      task.sku.promo,
      task.sku.promoMultiplier,
      task.sku.zone,
      task.sku.aisle,
      task.sku.pickingSlot,
      task.sku.reserveSlot,
      task.sku.stockPicking,
      task.sku.pickingCapacity,
      task.sku.stockReserve,
      task.totalAdjustedDemand,
      task.netDeficit,
      task.recommendedQty,
      task.dropMode === 'full_pallet'
        ? 'Pallet Completo'
        : task.dropMode === 'full_plus_partial'
          ? 'Pallet + Parcial'
          : task.dropMode === 'partial'
            ? 'Parcial'
            : 'Sin bajada',
      task.palletBoxes,
      task.fullPalletsCount,
      task.remainderBoxes,
      task.sku.hasLogisticsData ? 'Datos logisticos' : 'Coef. estimado',
      task.recommendedLayers,
      task.recommendedPallets,
      task.criticalGroup ? `${task.criticalGroup.code} (${task.criticalGroup.name})` : 'Cubierto',
      task.criticalGroup ? task.criticalGroup.cutoffTime : '-',
      task.sku.oldestOrderAgeDays ?? 0,
      task.daysToOrderExpiration,
      task.sku.daysToExpiry,
      task.sku.assignedForklift || 'Sin asignar',
      task.operationalAdvice,
    ]);

  const csvContent =
    '\uFEFF' +
    [headers, ...rows].map((row) => row.map(escapeCsv).join(',')).join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const safeTime = currentTimeLabel.replace(':', '');
  link.href = url;
  link.setAttribute('download', `plan_reaprovisionamiento_refrigerados_${safeTime}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function downloadImportTemplateCsv() {
  const headers = [
    'sku',
    'nombre',
    'categoria',
    'abc',
    'zona',
    'pasillo',
    'picking_slot',
    'pulmon_slot',
    'stock_picking',
    'capacidad_picking',
    'stock_pulmon',
    'bultos_pallet',
    'bultos_camada',
    'oferta',
    'dias_vencimiento',
    'demanda_G1',
    'demanda_G2',
    'demanda_G3',
    'demanda_G4',
  ];

  const sampleRows = [
    [
      'SKU-9001',
      'Queso Cremoso Horma 4kg · Tregar Clásico',
      'Lácteos',
      'A',
      'Cámara 2-4°C (Lácteos/Fiambres)',
      'B2',
      'P-B2-01-01',
      'R-B2-14-N03',
      '4',
      '48',
      '192',
      '48',
      '8',
      'Folleto Semanal',
      '14',
      '14',
      '22',
      '10',
      '6',
    ],
    [
      'SKU-9002',
      'Pechuga de Pollo Fresca Bandeja 1kg · Granja Tres Arroyos',
      'Cárnicos y Aves',
      'A',
      'Cámara 0-2°C (Cárnicos)',
      'A1',
      'P-A1-03-01',
      'R-A1-08-N02',
      '0',
      '48',
      '144',
      '48',
      '8',
      'Ninguna',
      '4',
      '18',
      '16',
      '8',
      '4',
    ],
    [
      'SKU-9003',
      'Tapas de Empanadas Hojaldre x12 · La Salteña',
      'Pastas Frescas',
      'C',
      'Antecámara 4-6°C (Pastas/Bebidas)',
      'D1',
      'P-D1-05-02',
      'R-D1-19-N04',
      '10',
      '64',
      '240',
      '80',
      '16',
      'Oferta 2x1',
      '18',
      '6',
      '12',
      '8',
      '4',
    ],
  ];

  const csvContent =
    '\uFEFF' + [headers, ...sampleRows].map((r) => r.join(',')).join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', 'plantilla_importacion_sku_refrigerados.csv');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export function parseCsvToSkus(rawText: string): {
  items: SkuItem[];
  errors: string[];
} {
  const lines = rawText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    return {
      items: [],
      errors: ['El archivo CSV debe incluir fila de encabezados y al menos 1 fila de datos.'],
    };
  }

  const delimiter = lines[0].includes(';') && !lines[0].includes(',') ? ';' : ',';
  const headers = splitCsvLine(lines[0], delimiter).map((h) => h.toLowerCase());
  const idx = (name: string) => headers.indexOf(name);

  if (idx('sku') === -1 || idx('nombre') === -1) {
    return {
      items: [],
      errors: ['Faltan columnas obligatorias: "sku" y "nombre". Descargue la plantilla para ver el formato.'],
    };
  }

  const items: SkuItem[] = [];
  const errors: string[] = [];

  for (let r = 1; r < lines.length; r++) {
    const cols = splitCsvLine(lines[r], delimiter);
    const skuId = cols[idx('sku')];
    const name = cols[idx('nombre')];
    if (!skuId || !name) {
      errors.push(`Fila ${r + 1}: SKU o nombre vacío, fila omitida.`);
      continue;
    }

    const rawAbc = (cols[idx('abc')] || 'B').toUpperCase();
    const abc: AbcClass = rawAbc === 'A' || rawAbc === 'B' || rawAbc === 'C' ? rawAbc : 'B';

    const rawZone = cols[idx('zona')] || '';
    const rawAisleCol = cols[idx('pasillo')] || '';
    const rawPickSlotCol = cols[idx('picking_slot')] || '';
    const rawResSlotCol = cols[idx('pulmon_slot')] || '';
    if (
      isBufferEnvasesLocation(rawZone) ||
      isBufferEnvasesLocation(rawAisleCol) ||
      isBufferEnvasesLocation(rawPickSlotCol) ||
      isBufferEnvasesLocation(rawResSlotCol)
    ) {
      continue;
    }
    let zone: ColdZone = 'Cámara 2-4°C (Lácteos/Fiambres)';
    if (rawZone.includes('0-2') || rawZone.toLowerCase().includes('cárn')) {
      zone = 'Cámara 0-2°C (Cárnicos)';
    } else if (rawZone.includes('4-6') || rawZone.toLowerCase().includes('ante')) {
      zone = 'Antecámara 4-6°C (Pastas/Bebidas)';
    }

    const rawPromo = cols[idx('oferta')] || 'Ninguna';
    let promo: PromoType = 'Ninguna';
    if (rawPromo.toLowerCase().includes('2x1')) promo = 'Oferta 2x1';
    else if (rawPromo.toLowerCase().includes('folleto')) promo = 'Folleto Semanal';
    else if (rawPromo.toLowerCase().includes('fefo') || rawPromo.toLowerCase().includes('liq'))
      promo = 'Liquidación FEFO';

    const num = (col: string, fallback: number) => {
      const i = idx(col);
      if (i === -1) return fallback;
      const v = Number(cols[i]);
      return Number.isFinite(v) && v >= 0 ? v : fallback;
    };

    const g1 = num('demanda_g1', 0);
    const g2 = num('demanda_g2', 0);
    const g3 = num('demanda_g3', 0);
    const g4 = num('demanda_g4', 0);

    items.push({
      id: skuId,
      name,
      category: cols[idx('categoria')] || 'Refrigerados',
      abc,
      zone,
      aisle: cols[idx('pasillo')] || 'B1',
      pickingSlot: cols[idx('picking_slot')] || 'P-B1-01-01',
      reserveSlot: cols[idx('pulmon_slot')] || 'R-B1-01-N02',
      stockPicking: num('stock_picking', 0),
      pickingCapacity: Math.max(1, num('capacidad_picking', 48)),
      stockReserve: num('stock_pulmon', 120),
      boxesPerPallet: Math.max(1, num('bultos_pallet', 48)),
      boxesPerLayer: Math.max(1, num('bultos_camada', 8)),
      promo,
      promoMultiplier: getPromoMultiplier(promo),
      daysToExpiry: Math.max(1, num('dias_vencimiento', 15)),
      activeToday: true,
      demandByGroup: { G1: g1, G2: g2, G3: g3, G4: g4 },
      status: 'Pendiente',
      assignedForklift: null,
      monthlyAvgBoxes: (g1 + g2 + g3 + g4) * 22 || 200,
    });
  }

  return { items, errors };
}

export function downloadStockTemplateCsv() {
  const headers = [
    'sku',
    'nombre',
    'posicion',
    'zona_posicion',
    'tipo_stock',
    'cantidad',
    'capacidad_picking',
    'dias_vencimiento',
    'activo_hoy',
    'uc',
    'f_creacion',
  ];

  const today = new Date();
  const formatLatamMinusDays = (daysAgo: number) => {
    const d = new Date(today);
    d.setDate(d.getDate() - daysAgo);
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(
      2,
      '0'
    )}/${d.getFullYear()}`;
  };

  const sampleRows = [
    [
      'SKU-0001',
      'Leche Entera Sachet 1L · La Serenísima',
      '1-05-N1',
      'Picking',
      'Disponible',
      '6',
      '72',
      '9',
      'SI',
      '1019001',
      formatLatamMinusDays(1),
    ],
    [
      'SKU-0001',
      'Leche Entera Sachet 1L · La Serenísima',
      '1-05-N1',
      'Picking',
      'Reservado Compras',
      '8',
      '72',
      '9',
      'SI',
      '1019002',
      formatLatamMinusDays(1),
    ],
    [
      'SKU-0001',
      'Leche Entera Sachet 1L · La Serenísima',
      '1-05-N6',
      'Pulmon',
      'Disponible',
      '144',
      '72',
      '9',
      'SI',
      '1019003',
      formatLatamMinusDays(2),
    ],
    [
      'SKU-0001',
      'Leche Entera Sachet 1L · La Serenísima',
      'BUFFER ALMACENAMIENTO',
      'Buffer de almacenamiento',
      'Disponible',
      '48',
      '72',
      '9',
      'SI',
      '1018412',
      formatLatamMinusDays(6),
    ],
    [
      'SKU-0002',
      'Queso Cremoso Horma 4kg · Tregar',
      '3-07-N1',
      'Picking',
      'Disponible',
      '18',
      '48',
      '15',
      'SI',
      '1019010',
      formatLatamMinusDays(1),
    ],
    [
      'SKU-0002',
      'Queso Cremoso Horma 4kg · Tregar',
      'BUFFER ALMACENAMIENTO',
      'Buffer de almacenamiento',
      'Disponible',
      '48',
      '48',
      '15',
      'SI',
      '1019255',
      formatLatamMinusDays(2),
    ],
    [
      'SKU-0002',
      'Queso Cremoso Horma 4kg · Tregar',
      '4-22-N3',
      'Pulmon',
      'Disponible',
      '96',
      '48',
      '15',
      'SI',
      '1019012',
      formatLatamMinusDays(3),
    ],
    [
      'SKU-0003',
      'Pechuga de Pollo Fresca Bandeja 1kg · Granja Tres Arroyos',
      'PAN-02-N1',
      'Picking',
      'Disponible',
      '24',
      '48',
      '4',
      'SI',
      '1019020',
      formatLatamMinusDays(0),
    ],
    [
      'SKU-0003',
      'Pechuga de Pollo Fresca Bandeja 1kg · Granja Tres Arroyos',
      '5-17-N2',
      'Pulmon',
      'Transito',
      '60',
      '48',
      '4',
      'SI',
      '1019021',
      formatLatamMinusDays(1),
    ],
  ];

  const csvContent =
    '\uFEFF' + [headers, ...sampleRows].map((r) => r.join(',')).join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', 'plantilla_stock_deposito.csv');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function normalizeTextToken(raw: string): string {
  return raw
    .replace(/\u00A0/g, ' ')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ');
}

function normalizeHeaderKey(raw: string): string {
  return raw
    .replace(/\u00A0/g, ' ')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function parseDaysUntilDate(rawDate: string | undefined): number | null {
  const s = (rawDate || '').replace(/\u00A0/g, ' ').trim();
  if (!s) return null;

  let targetMs: number | null = null;
  const isoMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(s);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    targetMs = new Date(Number(y), Number(m) - 1, Number(d)).getTime();
  } else {
    const latamMatch = /^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/.exec(s);
    if (latamMatch) {
      const [, d, m, yRaw] = latamMatch;
      const y = yRaw.length === 2 ? 2000 + Number(yRaw) : Number(yRaw);
      targetMs = new Date(y, Number(m) - 1, Number(d)).getTime();
    }
  }

  if (targetMs === null || !Number.isFinite(targetMs)) return null;
  const now = new Date();
  const todayMs = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const diffDays = Math.ceil((targetMs - todayMs) / (1000 * 60 * 60 * 24));
  return Math.max(1, diffDays);
}

function formatAisleLabel(aisleKey: string): string {
  if (aisleKey === 'PAN') return 'PAN';
  return `Calle ${aisleKey}`;
}

function classifyStockType(rawType: string): {
  action: 'include' | 'discard';
  label: string;
  isReservedPurchase: boolean;
} {
  const token = normalizeTextToken(rawType);
  if (!token || token === 'disponible' || token === 'libre' || token === 'ok') {
    return { action: 'include', label: 'Disponible', isReservedPurchase: false };
  }
  if (
    token === 'reservado compras' ||
    token === 'reservado compra' ||
    token === 'res compras' ||
    token === 'res. compras' ||
    token === 'reserva compras'
  ) {
    return { action: 'include', label: 'Reservado Compras', isReservedPurchase: true };
  }
  if (token.includes('rebalse')) {
    return { action: 'discard', label: 'Rebalse', isReservedPurchase: false };
  }
  if (token === 'cca' || token.includes('cca')) {
    return { action: 'discard', label: 'CCA', isReservedPurchase: false };
  }
  if (token.includes('transito')) {
    return { action: 'discard', label: 'Tránsito', isReservedPurchase: false };
  }
  if (token.includes('despacho')) {
    return { action: 'discard', label: 'Reservado Despacho', isReservedPurchase: false };
  }
  if (token === 'reservado' || token.includes('reservado')) {
    return { action: 'discard', label: 'Reservado', isReservedPurchase: false };
  }
  return { action: 'include', label: rawType.trim() || 'Disponible', isReservedPurchase: false };
}

export function isBufferEnvasesLocation(raw: string): boolean {
  const token = normalizeTextToken(raw);
  if (!token) return false;
  return (
    (token.includes('buffer') && token.includes('envas')) ||
    (token.includes('buf') && token.includes('envas')) ||
    /^buffer[\s_-]*envas/.test(token) ||
    token === 'envases' ||
    token === 'envase' ||
    /^envases[\s_-]/.test(token)
  );
}

export const STORAGE_BUFFER_ALARM_DAYS = 4;

export function isBufferAlmacenamientoLocation(raw: string): boolean {
  if (!raw || isBufferEnvasesLocation(raw)) return false;
  const token = normalizeTextToken(raw);
  if (!token) return false;
  if (
    token.includes('envas') ||
    token.includes('despach') ||
    token.includes('expedic') ||
    token.includes('salida') ||
    token.includes('picking') ||
    token.includes('merma') ||
    token.includes('devoluc')
  ) {
    return false;
  }
  return (
    (token.includes('buffer') &&
      (token.includes('almacen') ||
        token.includes('alm') ||
        token.includes('storage') ||
        token.includes('pulmon') ||
        token.includes('recep'))) ||
    (token.includes('buf') && (token.includes('almacen') || token.includes('alm'))) ||
    /^buffer(\s+[a-z0-9]+)?$/.test(token)
  );
}

export function summarizeStorageBufferUcs(
  ucs: StorageBufferUc[],
  alarmThresholdDays = STORAGE_BUFFER_ALARM_DAYS
): StorageBufferSummary {
  const sorted = [...ucs].sort((a, b) => {
    if (b.ageDays !== a.ageDays) return b.ageDays - a.ageDays;
    return b.totalQty - a.totalQty;
  });
  const overdueUcs = sorted.filter((u) => u.ageDays > alarmThresholdDays);
  const oldestUc = sorted.length > 0 ? sorted[0] : null;
  const skuSet = new Set<string>();
  const overdueSkuSet = new Set<string>();
  let totalBoxes = 0;

  for (const uc of sorted) {
    totalBoxes += uc.totalQty;
    for (const item of uc.items) {
      skuSet.add(item.skuId);
      if (uc.ageDays > alarmThresholdDays) overdueSkuSet.add(item.skuId);
    }
    if (uc.items.length === 0 && uc.skuId) {
      skuSet.add(uc.skuId);
      if (uc.ageDays > alarmThresholdDays) overdueSkuSet.add(uc.skuId);
    }
  }

  return {
    totalUcs: sorted.length,
    totalBoxes: Math.round(totalBoxes * 100) / 100,
    overdueUcs,
    overdueCount: overdueUcs.length,
    oldestUc,
    hasAlarm: Boolean(oldestUc && oldestUc.ageDays > alarmThresholdDays),
    alarmThresholdDays,
    skuIds: Array.from(skuSet),
    overdueSkuIds: Array.from(overdueSkuSet),
  };
}

export function parseStockSnapshotCsv(rawText: string): {
  rows: StockSnapshotRow[];
  errors: string[];
  stats: StockSnapshotParseStats;
  preparedDispatchSlots: PreparedDispatchSlot[];
  storageBufferUcs: StorageBufferUc[];
} {
  const emptyStats: StockSnapshotParseStats = {
    totalDataRows: 0,
    includedRows: 0,
    discardedRows: 0,
    discardedByType: {},
    unifiedPositionsCount: 0,
    preparedDispatchSlotsCount: 0,
    storageBufferUcsCount: 0,
    storageBufferOverdueCount: 0,
    storageBufferOldestAgeDays: 0,
  };

  const lines = rawText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    return {
      rows: [],
      errors: [
        'El archivo de stock debe incluir fila de encabezados y al menos 1 fila de datos.',
      ],
      stats: emptyStats,
      preparedDispatchSlots: [],
      storageBufferUcs: [],
    };
  }

  const skuAliases = ['sku', 'art', 'articulo', 'codigo', 'codigo_interno', 'codigo_sku', 'id_sku'];
  const qtyAliases = ['cantidad', 'qty', 'stock', 'bultos'];
  const pickAliases = ['stock_picking', 'picking', 'bultos_picking', 'qty_picking'];
  const resAliases = ['stock_pulmon', 'pulmon', 'stock_reserva', 'reserva', 'bultos_pulmon'];

  const findColIn = (cols: string[], aliases: string[]) => {
    for (const a of aliases) {
      const i = cols.indexOf(a);
      if (i !== -1) return i;
    }
    return -1;
  };

  // Auto-detect header row (handles WMS export banners like "Reporte_uc_contenido,,,,,,,,,,,,,,,,")
  let headerRowIdx = 0;
  let delimiter = lines[0].includes(';') && !lines[0].includes(',') ? ';' : ',';
  let headers = splitCsvLine(lines[0], delimiter).map(normalizeHeaderKey);

  const scanLimit = Math.min(lines.length - 1, 15);
  for (let i = 0; i < scanLimit; i++) {
    const candidateDelim = lines[i].includes(';') && !lines[i].includes(',') ? ';' : ',';
    const candidateHeaders = splitCsvLine(lines[i], candidateDelim).map(normalizeHeaderKey);
    const hasSku = findColIn(candidateHeaders, skuAliases) !== -1;
    const hasQty =
      findColIn(candidateHeaders, qtyAliases) !== -1 ||
      findColIn(candidateHeaders, pickAliases) !== -1 ||
      findColIn(candidateHeaders, resAliases) !== -1;
    if (hasSku && hasQty) {
      headerRowIdx = i;
      delimiter = candidateDelim;
      headers = candidateHeaders;
      break;
    }
  }

  const findCol = (aliases: string[]) => findColIn(headers, aliases);

  const skuIdx = findCol(skuAliases);
  const typeIdx = findCol(['tipo_stock', 'estado_stock', 'tipo', 'estado', 'status_stock']);
  const calleIdx = findCol(['calle', 'aisle', 'pasillo']);
  const posIdx = findCol(['posicion', 'ubicacion', 'slot', 'location', 'pos']);
  const levelIdx = findCol(['nivel', 'level', 'niv']);
  const zoneTypeIdx = findCol(['zona_posicion', 'tipo_ubicacion', 'area', 'sector']);
  const qtyIdx = findCol(qtyAliases);
  const pickIdx = findCol(pickAliases);
  const resIdx = findCol(resAliases);
  const branchIdx = findCol(['destino', 'sucursal', 'suc', 'branch', 'destino_sucursal']);
  const ucIdx = findCol(['uc', 'unidad_carga', 'lpn', 'pallet_id', 'nro_uc', 'codigo_uc']);
  const createdDateIdx = findCol([
    'f_creacion',
    'fecha_creacion',
    'fecha_de_creacion',
    'fec_creacion',
    'creacion',
    'fecha_alta',
    'f_alta',
    'fecha_ingreso',
    'f_ingreso',
    'fecha_recepcion',
    'f_recepcion',
    'fecha',
    'created_at',
    'creation_date',
  ]);
  const explicitAgeIdx = findCol([
    'antiguedad',
    'antiguedad_dias',
    'dias_buffer',
    'edad_uc',
    'age_days',
  ]);

  const isSplitPositionFormat =
    calleIdx !== -1 && (posIdx !== -1 || levelIdx !== -1) && qtyIdx !== -1;
  const isPositionFormat = isSplitPositionFormat || (posIdx !== -1 && qtyIdx !== -1);

  if (skuIdx === -1 || (!isPositionFormat && pickIdx === -1 && resIdx === -1)) {
    return {
      rows: [],
      errors: [
        'Faltan columnas mínimas: "Art."/"sku" y ("Calle"+"Posición"+"Nivel" o "posicion") + "Cantidad", o ("stock_picking"/"stock_pulmon").',
      ],
      stats: emptyStats,
      preparedDispatchSlots: [],
      storageBufferUcs: [],
    };
  }

  const nameIdx = findCol(['nombre', 'producto', 'descripcion']);
  const uxcIdx = findCol(['uxc', 'unidades_caja', 'unidades_por_caja']);
  const pickSlotIdx = findCol(['picking_slot', 'ubicacion_picking', 'posicion_picking']);
  const resSlotIdx = findCol(['pulmon_slot', 'ubicacion_pulmon', 'posicion_pulmon']);
  const capIdx = findCol(['capacidad_picking', 'cap_picking']);
  const expIdx = findCol(['dias_vencimiento', 'fefo', 'dias_vida']);
  const vtoDateIdx = findCol(['vto', 'vencimiento', 'fecha_vto', 'fecha_vencimiento']);
  const activeIdx = findCol(['activo_hoy', 'activo']);

  const errors: string[] = [];
  const stats: StockSnapshotParseStats = {
    totalDataRows: Math.max(0, lines.length - (headerRowIdx + 1)),
    includedRows: 0,
    discardedRows: 0,
    discardedByType: {},
    unifiedPositionsCount: 0,
    preparedDispatchSlotsCount: 0,
    storageBufferUcsCount: 0,
    storageBufferOverdueCount: 0,
    storageBufferOldestAgeDays: 0,
  };

  const parseNonNegFloat = (rawVal: string | undefined, fallback: number): number => {
    const raw = (rawVal || '').replace(/\u00A0/g, ' ').replace(',', '.').trim();
    if (!raw) return fallback;
    const val = Number(raw);
    return Number.isFinite(val) && val >= 0 ? val : fallback;
  };

  const roundStockQty = (val: number): number => {
    if (!Number.isFinite(val) || val <= 0) return 0;
    return Math.abs(val - Math.round(val)) < 1e-6
      ? Math.round(val)
      : Number(val.toFixed(3));
  };

  interface PosBucket {
    skuId: string;
    pos: string;
    zoneKind: 'picking' | 'reserve';
    isPhysicalRack: boolean;
    aisleLabel?: string;
    availableQty: number;
    reservedPurchaseQty: number;
  }

  interface SkuAccum {
    skuId: string;
    name?: string;
    aisle?: string;
    pickingSlot?: string;
    pickingSlotIsPhysical: boolean;
    reserveSlot?: string;
    reserveSlotIsPhysical: boolean;
    stockPicking: number;
    stockReserve: number;
    pickingCapacity?: number;
    unitsPerBox?: number;
    daysToExpiry?: number;
    activeToday?: boolean;
    stockPositions: SlotStockEntry[];
  }

  const posBuckets = new Map<string, PosBucket>();
  const skuMap = new Map<string, SkuAccum>();
  const preparedDispatchMap = new Map<string, PreparedDispatchSlot>();
  const storageBufferUcMap = new Map<
    string,
    {
      uc: string;
      itemsMap: Map<string, { skuId: string; skuName: string; qty: number }>;
      totalQty: number;
      locationLabel: string;
      sectorLabel?: string;
      calleLabel?: string;
      positionLabel?: string;
      stockType: string;
      createdDateIso?: string;
      createdDateRaw?: string;
      hasCreationDate: boolean;
      ageDays: number;
      daysToExpiry?: number;
    }
  >();

  const ensureSku = (skuId: string): SkuAccum => {
    const key = skuId.toUpperCase();
    let existing = skuMap.get(key);
    if (!existing) {
      existing = {
        skuId,
        pickingSlotIsPhysical: false,
        reserveSlotIsPhysical: false,
        stockPicking: 0,
        stockReserve: 0,
        stockPositions: [],
      };
      skuMap.set(key, existing);
    }
    return existing;
  };

  for (let r = headerRowIdx + 1; r < lines.length; r++) {
    const cols = splitCsvLine(lines[r], delimiter);
    const skuId = (cols[skuIdx] || '').replace(/\u00A0/g, ' ').trim();
    if (!skuId) {
      errors.push(`Fila ${r + 1}: código de SKU vacío, fila omitida.`);
      continue;
    }

    const rowCalleRaw =
      calleIdx !== -1 ? (cols[calleIdx] || '').replace(/\u00A0/g, ' ').trim() : '';
    const rowPosRaw =
      posIdx !== -1 ? (cols[posIdx] || '').replace(/\u00A0/g, ' ').trim() : '';
    const rowZoneRaw =
      zoneTypeIdx !== -1 ? (cols[zoneTypeIdx] || '').replace(/\u00A0/g, ' ').trim() : '';
    const rowPickSlotRaw =
      pickSlotIdx !== -1 ? (cols[pickSlotIdx] || '').replace(/\u00A0/g, ' ').trim() : '';
    const rowResSlotRaw =
      resSlotIdx !== -1 ? (cols[resSlotIdx] || '').replace(/\u00A0/g, ' ').trim() : '';
    const rowTypeRaw =
      typeIdx !== -1 ? (cols[typeIdx] || '').replace(/\u00A0/g, ' ').trim() : '';
    const rowNameRaw =
      nameIdx !== -1
        ? (cols[nameIdx] || '').replace(/\u00A0/g, ' ').replace(/\s+/g, ' ').trim()
        : '';

    const isEnvasesRow =
      isBufferEnvasesLocation(rowCalleRaw) ||
      isBufferEnvasesLocation(rowPosRaw) ||
      isBufferEnvasesLocation(rowZoneRaw) ||
      isBufferEnvasesLocation(rowPickSlotRaw) ||
      isBufferEnvasesLocation(rowResSlotRaw) ||
      isBufferEnvasesLocation(rowTypeRaw);

    const stockTypeInfo = classifyStockType(rowTypeRaw);

    // Detectar UCs en Buffer de Almacenamiento (excluyendo Buffer Envases) para alarma >4d y simulación 3D en Docks
    const combinedBufferLoc = [rowZoneRaw, rowCalleRaw, rowPosRaw, rowResSlotRaw]
      .filter(Boolean)
      .join(' ');
    const isStorageBufferRow =
      !isEnvasesRow &&
      (isBufferAlmacenamientoLocation(rowZoneRaw) ||
        isBufferAlmacenamientoLocation(rowCalleRaw) ||
        isBufferAlmacenamientoLocation(rowPosRaw) ||
        isBufferAlmacenamientoLocation(rowResSlotRaw) ||
        isBufferAlmacenamientoLocation(combinedBufferLoc));

    if (isStorageBufferRow && stockTypeInfo.label !== 'Reservado Despacho') {
      const rawUc =
        ucIdx !== -1 ? (cols[ucIdx] || '').replace(/\u00A0/g, ' ').trim() : '';
      const ucCode = rawUc || `BUF-${r}`;
      const ucKey = ucCode.toUpperCase();
      const rowQty =
        qtyIdx !== -1
          ? parseNonNegFloat(cols[qtyIdx], 0)
          : (resIdx !== -1 ? parseNonNegFloat(cols[resIdx], 0) : 0) +
            (pickIdx !== -1 ? parseNonNegFloat(cols[pickIdx], 0) : 0);

      const rawCreated =
        createdDateIdx !== -1
          ? (cols[createdDateIdx] || '').replace(/\u00A0/g, ' ').trim()
          : '';
      const parsedCreated = rawCreated ? parseOrderDateIso(rawCreated) : {};
      let rowAgeDays = parsedCreated.ageDays ?? 0;
      let hasDate = parsedCreated.ageDays !== undefined;

      if (!hasDate && explicitAgeIdx !== -1 && cols[explicitAgeIdx]) {
        const expAge = Math.round(parseNonNegFloat(cols[explicitAgeIdx], -1));
        if (expAge >= 0) {
          rowAgeDays = expAge;
          hasDate = true;
        }
      }

      let rowExpiry: number | undefined;
      if (expIdx !== -1 && cols[expIdx]) {
        rowExpiry = Math.max(1, Math.round(parseNonNegFloat(cols[expIdx], 15)));
      } else if (vtoDateIdx !== -1 && cols[vtoDateIdx]) {
        const expDays = parseDaysUntilDate(cols[vtoDateIdx]);
        if (expDays !== null) rowExpiry = expDays;
      }

      const locParts = [rowZoneRaw, rowCalleRaw, rowPosRaw].filter(Boolean);
      const locationLabel =
        Array.from(new Set(locParts)).join(' · ') || 'Buffer de Almacenamiento';

      let ucAcc = storageBufferUcMap.get(ucKey);
      if (!ucAcc) {
        ucAcc = {
          uc: ucCode,
          itemsMap: new Map(),
          totalQty: 0,
          locationLabel,
          sectorLabel: rowZoneRaw || undefined,
          calleLabel: rowCalleRaw || undefined,
          positionLabel: rowPosRaw || undefined,
          stockType: stockTypeInfo.label,
          createdDateIso: parsedCreated.iso,
          createdDateRaw: rawCreated || undefined,
          hasCreationDate: hasDate,
          ageDays: rowAgeDays,
          daysToExpiry: rowExpiry,
        };
        storageBufferUcMap.set(ucKey, ucAcc);
      } else {
        if (hasDate) {
          if (!ucAcc.hasCreationDate || rowAgeDays > ucAcc.ageDays) {
            ucAcc.ageDays = rowAgeDays;
            ucAcc.hasCreationDate = true;
            if (parsedCreated.iso) ucAcc.createdDateIso = parsedCreated.iso;
            if (rawCreated) ucAcc.createdDateRaw = rawCreated;
          }
        }
        if (rowExpiry !== undefined) {
          ucAcc.daysToExpiry =
            ucAcc.daysToExpiry !== undefined
              ? Math.min(ucAcc.daysToExpiry, rowExpiry)
              : rowExpiry;
        }
      }

      ucAcc.totalQty += rowQty;
      const itemKey = skuId.toUpperCase();
      const prevItem = ucAcc.itemsMap.get(itemKey);
      if (prevItem) {
        prevItem.qty += rowQty;
        if (!prevItem.skuName && rowNameRaw) prevItem.skuName = rowNameRaw;
      } else {
        ucAcc.itemsMap.set(itemKey, {
          skuId,
          skuName: rowNameRaw || `Producto ${skuId}`,
          qty: rowQty,
        });
      }
    }

    if (stockTypeInfo.action === 'discard') {
      stats.discardedRows += 1;
      stats.discardedByType[stockTypeInfo.label] =
        (stats.discardedByType[stockTypeInfo.label] || 0) + 1;

      if (stockTypeInfo.label === 'Reservado Despacho' && isPositionFormat) {
        const rawCalle = rowCalleRaw;
        const rawPosPart = rowPosRaw;
        const rawLevelPart =
          levelIdx !== -1 ? (cols[levelIdx] || '').replace(/\u00A0/g, ' ').trim() : '';

        const parsedPos = isSplitPositionFormat
          ? parseWarehousePositionFromParts(rawCalle, rawPosPart, rawLevelPart)
          : parseWarehousePosition(rawPosPart);

        if (parsedPos && parsedPos.aisleNum && parsedPos.aisleNum >= 1 && parsedPos.aisleNum <= 5) {
          const uc =
            ucIdx !== -1 && cols[ucIdx]
              ? cols[ucIdx].replace(/\u00A0/g, ' ').trim()
              : 'Sin UC';
          const branchCode =
            branchIdx !== -1 && cols[branchIdx]
              ? cols[branchIdx].replace(/\u00A0/g, ' ').trim()
              : 'Sin sucursal';
          const prepKey = `${parsedPos.canonicalCode}__${uc}__${branchCode}`;
          if (!preparedDispatchMap.has(prepKey)) {
            preparedDispatchMap.set(prepKey, {
              slotId: parsedPos.canonicalCode,
              uc: uc || 'Sin UC',
              branchCode: branchCode || 'Sin sucursal',
            });
          }
        }
      }
      continue;
    }

    // Desestimar filas ubicadas en Buffer Envases (no forman parte del stock operativo del catálogo)
    if (isEnvasesRow) {
      stats.discardedRows += 1;
      stats.discardedByType['Buffer Envases'] =
        (stats.discardedByType['Buffer Envases'] || 0) + 1;
      continue;
    }

    stats.includedRows += 1;
    const acc = ensureSku(skuId);
    if (!acc.name && rowNameRaw) {
      acc.name = rowNameRaw;
    }
    if (uxcIdx !== -1 && cols[uxcIdx] && acc.unitsPerBox === undefined) {
      const uxc = Math.round(parseNonNegFloat(cols[uxcIdx], 0));
      if (uxc >= 1) acc.unitsPerBox = uxc;
    }
    if (capIdx !== -1 && cols[capIdx]) {
      acc.pickingCapacity = Math.max(1, Math.round(parseNonNegFloat(cols[capIdx], 48)));
    }
    if (expIdx !== -1 && cols[expIdx]) {
      const exp = Math.max(1, Math.round(parseNonNegFloat(cols[expIdx], 15)));
      acc.daysToExpiry =
        acc.daysToExpiry !== undefined ? Math.min(acc.daysToExpiry, exp) : exp;
    } else if (vtoDateIdx !== -1 && cols[vtoDateIdx]) {
      const exp = parseDaysUntilDate(cols[vtoDateIdx]);
      if (exp !== null) {
        acc.daysToExpiry =
          acc.daysToExpiry !== undefined ? Math.min(acc.daysToExpiry, exp) : exp;
      }
    }
    if (activeIdx !== -1 && cols[activeIdx]) {
      const v = cols[activeIdx].trim().toLowerCase();
      if (['si', 'sí', '1', 'true', 'activo', 's', 'y'].includes(v)) acc.activeToday = true;
      else if (['no', '0', 'false', 'inactivo', 'n'].includes(v)) acc.activeToday = false;
    }

    if (isPositionFormat) {
      const rawCalle = calleIdx !== -1 ? (cols[calleIdx] || '').replace(/\u00A0/g, ' ').trim() : '';
      const rawPosPart = posIdx !== -1 ? (cols[posIdx] || '').replace(/\u00A0/g, ' ').trim() : '';
      const rawLevelPart = levelIdx !== -1 ? (cols[levelIdx] || '').replace(/\u00A0/g, ' ').trim() : '';

      const parsedPos = isSplitPositionFormat
        ? parseWarehousePositionFromParts(rawCalle, rawPosPart, rawLevelPart)
        : parseWarehousePosition(rawPosPart);

      let pos = 'SIN-POS';
      if (parsedPos) {
        pos = parsedPos.canonicalCode;
      } else if (isSplitPositionFormat) {
        const areaName = rawCalle || 'SIN-CALLE';
        const pStr = rawPosPart ? rawPosPart.padStart(2, '0') : '01';
        const lStr = rawLevelPart || '1';
        pos = `${areaName}-${pStr}-N${lStr}`;
      } else if (rawPosPart) {
        pos = rawPosPart;
      }

      const isPhysicalRack = parsedPos !== null;
      const aisleLabel = parsedPos ? formatAisleLabel(parsedPos.aisleKey) : undefined;
      if (aisleLabel && !acc.aisle) {
        acc.aisle = aisleLabel;
      }

      const qty = parseNonNegFloat(cols[qtyIdx], 0);
      const rawZone = zoneTypeIdx !== -1 ? normalizeTextToken(cols[zoneTypeIdx] || '') : '';
      const isPickingPos = parsedPos
        ? parsedPos.role === 'picking'
        : rawZone.includes('pick') ||
          (!rawZone.includes('pulm') &&
            !rawZone.includes('res') &&
            !rawZone.includes('almacen') &&
            !rawZone.includes('envase') &&
            !rawZone.includes('ventil') &&
            pos.toUpperCase().startsWith('P-'));

      const zoneKind: 'picking' | 'reserve' = isPickingPos ? 'picking' : 'reserve';

      if (zoneKind === 'picking' && pos !== 'SIN-POS') {
        if (!acc.pickingSlot || (!acc.pickingSlotIsPhysical && isPhysicalRack)) {
          acc.pickingSlot = pos;
          acc.pickingSlotIsPhysical = isPhysicalRack;
        }
      }
      if (zoneKind === 'reserve' && pos !== 'SIN-POS') {
        if (!acc.reserveSlot || (!acc.reserveSlotIsPhysical && isPhysicalRack)) {
          acc.reserveSlot = pos;
          acc.reserveSlotIsPhysical = isPhysicalRack;
        }
      }

      const bucketKey = `${skuId.toUpperCase()}__${pos.toUpperCase()}`;
      let bucket = posBuckets.get(bucketKey);
      if (!bucket) {
        bucket = {
          skuId,
          pos,
          zoneKind,
          isPhysicalRack,
          aisleLabel,
          availableQty: 0,
          reservedPurchaseQty: 0,
        };
        posBuckets.set(bucketKey, bucket);
      }
      if (stockTypeInfo.isReservedPurchase) {
        bucket.reservedPurchaseQty += qty;
      } else {
        bucket.availableQty += qty;
      }
    } else {
      const pickSlot =
        pickSlotIdx !== -1 && cols[pickSlotIdx] ? cols[pickSlotIdx].trim() : undefined;
      const resSlot =
        resSlotIdx !== -1 && cols[resSlotIdx] ? cols[resSlotIdx].trim() : undefined;
      if (pickSlot && !acc.pickingSlot) acc.pickingSlot = pickSlot;
      if (resSlot && !acc.reserveSlot) acc.reserveSlot = resSlot;

      const pickQty = pickIdx !== -1 ? parseNonNegFloat(cols[pickIdx], 0) : 0;
      const resQty = resIdx !== -1 ? parseNonNegFloat(cols[resIdx], 0) : 0;

      if (pickQty > 0 || pickIdx !== -1) {
        const pPos = pickSlot || 'PICK-DEFAULT';
        const bKey = `${skuId.toUpperCase()}__${pPos.toUpperCase()}__P`;
        let b = posBuckets.get(bKey);
        if (!b) {
          b = {
            skuId,
            pos: pPos,
            zoneKind: 'picking',
            isPhysicalRack: Boolean(pickSlot && parseWarehousePosition(pickSlot)),
            availableQty: 0,
            reservedPurchaseQty: 0,
          };
          posBuckets.set(bKey, b);
        }
        if (stockTypeInfo.isReservedPurchase) b.reservedPurchaseQty += pickQty;
        else b.availableQty += pickQty;
      }

      if (resQty > 0 || resIdx !== -1) {
        const rPos = resSlot || 'RES-DEFAULT';
        const bKey = `${skuId.toUpperCase()}__${rPos.toUpperCase()}__R`;
        let b = posBuckets.get(bKey);
        if (!b) {
          b = {
            skuId,
            pos: rPos,
            zoneKind: 'reserve',
            isPhysicalRack: Boolean(resSlot && parseWarehousePosition(resSlot)),
            availableQty: 0,
            reservedPurchaseQty: 0,
          };
          posBuckets.set(bKey, b);
        }
        if (stockTypeInfo.isReservedPurchase) b.reservedPurchaseQty += resQty;
        else b.availableQty += resQty;
      }
    }
  }

  // Unify Disponible + Reservado Compras per same (SKU, position)
  for (const bucket of posBuckets.values()) {
    if (bucket.availableQty > 0 && bucket.reservedPurchaseQty > 0) {
      stats.unifiedPositionsCount += 1;
    }
    const unifiedQty = bucket.availableQty + bucket.reservedPurchaseQty;
    const acc = skuMap.get(bucket.skuId.toUpperCase());
    if (!acc) continue;
    if (bucket.zoneKind === 'picking') {
      acc.stockPicking += unifiedQty;
    } else {
      acc.stockReserve += unifiedQty;
    }
    if (
      bucket.pos !== 'SIN-POS' &&
      bucket.pos !== 'PICK-DEFAULT' &&
      bucket.pos !== 'RES-DEFAULT' &&
      unifiedQty > 0
    ) {
      acc.stockPositions.push({
        slot: bucket.pos,
        role: bucket.zoneKind,
        qty: roundStockQty(unifiedQty),
        availableQty: roundStockQty(bucket.availableQty),
        reservedPurchaseQty: roundStockQty(bucket.reservedPurchaseQty),
      });
    }
  }

  const preparedDispatchSlots = Array.from(preparedDispatchMap.values());
  stats.preparedDispatchSlotsCount = preparedDispatchSlots.length;

  const storageBufferUcs: StorageBufferUc[] = Array.from(storageBufferUcMap.values())
    .map((u) => {
      const items = Array.from(u.itemsMap.values())
        .map((it) => ({
          skuId: it.skuId,
          skuName: it.skuName,
          qty: roundStockQty(it.qty),
        }))
        .sort((a, b) => b.qty - a.qty);
      const primary = items[0];
      return {
        id: `BUF-UC-${u.uc}`,
        uc: u.uc,
        skuId: primary?.skuId || 'SIN-SKU',
        skuName: primary?.skuName || 'Sin descripción',
        totalQty: roundStockQty(u.totalQty),
        items,
        locationLabel: u.locationLabel,
        sectorLabel: u.sectorLabel,
        calleLabel: u.calleLabel,
        positionLabel: u.positionLabel,
        stockType: u.stockType,
        createdDateIso: u.createdDateIso,
        createdDateRaw: u.createdDateRaw,
        hasCreationDate: u.hasCreationDate,
        ageDays: u.ageDays,
        isOverdue: u.ageDays > STORAGE_BUFFER_ALARM_DAYS,
        daysToExpiry: u.daysToExpiry,
      };
    })
    .sort((a, b) => {
      if (b.ageDays !== a.ageDays) return b.ageDays - a.ageDays;
      return b.totalQty - a.totalQty;
    });

  stats.storageBufferUcsCount = storageBufferUcs.length;
  stats.storageBufferOverdueCount = storageBufferUcs.filter((u) => u.isOverdue).length;
  stats.storageBufferOldestAgeDays =
    storageBufferUcs.length > 0 ? storageBufferUcs[0].ageDays : 0;

  const rows: StockSnapshotRow[] = Array.from(skuMap.values()).map((acc) => ({
    skuId: acc.skuId,
    name: acc.name,
    aisle: acc.aisle,
    pickingSlot: acc.pickingSlot,
    reserveSlot: acc.reserveSlot,
    stockPicking: roundStockQty(acc.stockPicking),
    stockReserve: roundStockQty(acc.stockReserve),
    pickingCapacity: acc.pickingCapacity,
    unitsPerBox: acc.unitsPerBox,
    daysToExpiry: acc.daysToExpiry,
    activeToday: acc.activeToday,
    stockPositions: acc.stockPositions.length > 0 ? acc.stockPositions : undefined,
  }));

  return { rows, errors, stats, preparedDispatchSlots, storageBufferUcs };
}

export function downloadOrdersTemplateCsv() {
  const headers = [
    'nro_pedido',
    'codigo_interno',
    'nombre',
    'fecha_pedido',
    'cantidad',
    'grupo',
  ];

  const today = new Date();
  const isoMinusDays = (daysAgo: number) => {
    const d = new Date(today);
    d.setDate(d.getDate() - daysAgo);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  const sampleRows = [
    ['PED-8801', 'SKU-0001', 'Leche Entera Sachet 1L', isoMinusDays(9), '18', 'G1'],
    ['PED-8844', 'SKU-0001', 'Leche Entera Sachet 1L', isoMinusDays(2), '24', 'G2'],
    ['PED-8812', 'SKU-0002', 'Queso Cremoso Horma 4kg', isoMinusDays(8), '14', 'G2'],
    ['PED-8850', 'SKU-0002', 'Queso Cremoso Horma 4kg', isoMinusDays(1), '10', 'G3'],
    ['PED-8891', 'SKU-0003', 'Pechuga de Pollo Fresca 1kg', isoMinusDays(4), '22', 'G1'],
  ];

  const csvContent =
    '\uFEFF' + [headers, ...sampleRows].map((r) => r.join(',')).join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', 'plantilla_pedidos_deposito.csv');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function parseOrderDateIso(rawDate: string): { iso?: string; ageDays?: number } {
  const clean = rawDate.replace(/\u00A0/g, ' ').trim();
  if (!clean) return {};
  let year = 0;
  let month = 0;
  let day = 0;

  const isoMatch = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(clean);
  const dmyMatch = /^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})/.exec(clean);

  if (isoMatch) {
    year = Number(isoMatch[1]);
    month = Number(isoMatch[2]);
    day = Number(isoMatch[3]);
  } else if (dmyMatch) {
    day = Number(dmyMatch[1]);
    month = Number(dmyMatch[2]);
    const yRaw = dmyMatch[3];
    year = yRaw.length === 2 ? 2000 + Number(yRaw) : Number(yRaw);
  } else {
    return {};
  }

  if (!year || month < 1 || month > 12 || day < 1 || day > 31) return {};
  const parsed = new Date(year, month - 1, day, 12, 0, 0);
  if (Number.isNaN(parsed.getTime())) return {};

  const now = new Date();
  const todayMid = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0);
  const diffDays = Math.max(
    0,
    Math.round((todayMid.getTime() - parsed.getTime()) / (1000 * 60 * 60 * 24))
  );
  const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return { iso, ageDays: diffDays };
}

function roundOrderQty(val: number): number {
  const rounded = Math.round(val * 100) / 100;
  return Math.abs(rounded - Math.round(rounded)) < 1e-6 ? Math.round(rounded) : rounded;
}

function isHeaderlessErpOrdersRow(cols: string[]): boolean {
  if (cols.length < 6) return false;
  const headerKeywords = new Set([
    'codigo_interno',
    'cod_interno',
    'sku',
    'codigo',
    'id_sku',
    'codigo_sku',
    'art',
    'articulo',
    'cantidad',
    'bultos',
    'qty',
    'fecha_pedido',
    'fecha',
    'sucursal',
    'nro_pedido',
  ]);
  const normalized = cols.map(normalizeHeaderKey);
  if (normalized.some((h) => headerKeywords.has(h))) {
    return false;
  }

  const branchCol = (cols[0] || '').trim();
  const skuCol = (cols[1] || '').trim();
  const qtyCol = (cols[4] || '').replace(',', '.').trim();
  const dateCol = (cols[5] || '').trim();

  const looksLikeBranch = /^\d{1,5}$/.test(branchCol);
  const looksLikeSku = /^[A-Za-z0-9._-]+$/.test(skuCol) && /\d/.test(skuCol);
  const qtyNum = Number(qtyCol);
  const looksLikeQty = Number.isFinite(qtyNum) && qtyNum > 0;
  const looksLikeDate =
    /^\d{1,2}[/-]\d{1,2}[/-]\d{2,4}/.test(dateCol) ||
    /^\d{4}[/-]\d{1,2}[/-]\d{1,2}/.test(dateCol);

  return looksLikeBranch && looksLikeSku && looksLikeQty && looksLikeDate;
}

export function parseOrdersCsv(
  rawText: string,
  branches: BranchRecord[] = []
): {
  rows: AggregatedOrderRow[];
  errors: string[];
  stats: OrdersParseStats;
  orderLines: OrderLineSnapshot[];
} {
  const emptyStats: OrdersParseStats = {
    rawRows: 0,
    uniqueSkus: 0,
    totalBoxes: 0,
    nearExpirationSkus: 0,
    expiredSkus: 0,
  };

  const lines = rawText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return {
      rows: [],
      errors: ['El archivo de pedidos está vacío.'],
      stats: emptyStats,
      orderLines: [],
    };
  }

  const detectDelimiter = (line: string) =>
    line.includes(';') && !line.includes(',')
      ? ';'
      : line.includes('\t') && !line.includes(',')
        ? '\t'
        : ',';

  let delimiter = detectDelimiter(lines[0]);
  const firstCols = splitCsvLine(lines[0], delimiter);
  const headerlessErp = isHeaderlessErpOrdersRow(firstCols);

  if (!headerlessErp && lines.length < 2) {
    return {
      rows: [],
      errors: [
        'El archivo de pedidos debe incluir encabezados y al menos 1 fila (o usar el formato ERP de 7 columnas sin encabezado).',
      ],
      stats: emptyStats,
      orderLines: [],
    };
  }

  let skuIdx = -1;
  let qtyIdx = -1;
  let deliveredIdx = -1;
  let dateIdx = -1;
  let ageIdx = -1;
  let orderNumIdx = -1;
  let nameIdx = -1;
  let groupIdx = -1;
  let branchIdx = -1;
  let uxcIdx = -1;
  let originIdx = -1;
  let startRow = 1;

  const SKU_ALIASES = [
    'codigo_interno',
    'cod_interno',
    'sku',
    'codigo',
    'id_sku',
    'codigo_sku',
    'art',
    'articulo',
    'cod_art',
  ];
  const QTY_ALIASES = [
    'cant_pedida',
    'cantidad_pedida',
    'pedida',
    'cantidad',
    'bultos',
    'qty',
    'unidades',
    'cant',
  ];
  const DELIVERED_ALIASES = [
    'cant_entregada',
    'cantidad_entregada',
    'entregada',
    'entregado',
  ];
  const DATE_ALIASES = [
    'fecha_emision',
    'fecha_pedido',
    'fecha',
    'fecha_creacion',
    'f_creacion',
  ];
  const AGE_ALIASES = ['dias_antiguedad', 'antiguedad_dias', 'antiguedad', 'dias'];
  const BRANCH_ALIASES = [
    'local',
    'nro_local',
    'cod_local',
    'sucursal',
    'suc',
    'cod_sucursal',
    'id_sucursal',
    'codigo_sucursal',
    'tienda',
    'destino',
  ];
  const UXC_ALIASES = ['uxc', 'unidades_caja', 'unidades_por_caja'];
  const ORIGIN_ALIASES = ['tipo', 'origen', 'canal', 'tipo_pedido'];
  const ORDER_NUM_ALIASES = [
    'nro_pedido_lote',
    'pedido_lote',
    'nro_pedido',
    'pedido',
    'id_pedido',
    'numero_pedido',
    'lote',
    'orden',
    'nro_orden',
  ];
  const NAME_ALIASES = ['descripcion', 'nombre', 'producto'];
  const GROUP_ALIASES = ['grupo', 'ola', 'grupo_sucursal', 'zona'];

  if (headerlessErp) {
    startRow = 0;
    branchIdx = 0;
    skuIdx = 1;
    uxcIdx = 2;
    nameIdx = 3;
    qtyIdx = 4;
    dateIdx = 5;
    originIdx = 6;
  } else {
    // Scan up to 15 lines to skip banner rows like "Reporte_pedidos,,,,,,,,,"
    let headerRowIdx = -1;
    let headers: string[] = [];
    const scanLimit = Math.min(lines.length - 1, 15);
    for (let i = 0; i < scanLimit; i++) {
      const candidateDelim = detectDelimiter(lines[i]);
      const candidateHeaders = splitCsvLine(lines[i], candidateDelim).map(normalizeHeaderKey);
      const hasSku = SKU_ALIASES.some((a) => candidateHeaders.includes(a));
      const hasQty = QTY_ALIASES.some((a) => candidateHeaders.includes(a));
      if (hasSku && hasQty) {
        headerRowIdx = i;
        delimiter = candidateDelim;
        headers = candidateHeaders;
        break;
      }
    }

    if (headerRowIdx === -1) {
      headers = firstCols.map(normalizeHeaderKey);
      headerRowIdx = 0;
    }

    startRow = headerRowIdx + 1;

    const findCol = (aliases: string[]) => {
      for (const a of aliases) {
        const i = headers.indexOf(a);
        if (i !== -1) return i;
      }
      return -1;
    };

    skuIdx = findCol(SKU_ALIASES);
    qtyIdx = findCol(QTY_ALIASES);
    deliveredIdx = findCol(DELIVERED_ALIASES);
    dateIdx = findCol(DATE_ALIASES);
    ageIdx = findCol(AGE_ALIASES);
    branchIdx = findCol(BRANCH_ALIASES);
    uxcIdx = findCol(UXC_ALIASES);
    originIdx = findCol(ORIGIN_ALIASES);
    orderNumIdx = findCol(ORDER_NUM_ALIASES);
    nameIdx = findCol(NAME_ALIASES);
    groupIdx = findCol(GROUP_ALIASES);

    if (skuIdx === -1 || qtyIdx === -1 || (dateIdx === -1 && ageIdx === -1 && branchIdx === -1)) {
      return {
        rows: [],
        errors: [
          'Faltan columnas obligatorias: "Cod. Interno"/"codigo_interno", "Cant. Pedida"/"cantidad" y "Fecha emision"/"fecha_pedido".',
        ],
        stats: emptyStats,
        orderLines: [],
      };
    }
  }

  const branchZoneMap = new Map<string, string>();
  for (const b of branches) {
    branchZoneMap.set(b.code.toUpperCase(), b.zoneId);
    branchZoneMap.set(b.id.toUpperCase(), b.zoneId);
    const numBranch = Number(b.code);
    if (Number.isFinite(numBranch)) {
      branchZoneMap.set(String(numBranch), b.zoneId);
    }
  }

  const isReportePedidos = !headerlessErp && deliveredIdx !== -1 && branchIdx !== -1;
  const isErpFormat =
    headerlessErp || (!isReportePedidos && branchIdx !== -1 && uxcIdx !== -1 && originIdx !== -1);

  interface ParsedRawOrderRow {
    rowNum: number;
    skuId: string;
    rawQtyNum: number;
    ageDays: number;
    orderDateIso?: string;
    branchCode: string;
    uxc?: number;
    name?: string;
    groupRaw?: string;
    orderNumRaw?: string;
    originRaw?: string;
  }

  const errors: string[] = [];
  const parsedRows: ParsedRawOrderRow[] = [];
  let fullyDeliveredRows = 0;

  for (let r = startRow; r < lines.length; r++) {
    const cols = splitCsvLine(lines[r], delimiter);
    const skuId = (cols[skuIdx] || '').trim();
    if (!skuId) {
      errors.push(`Fila ${r + 1}: código interno vacío, fila omitida.`);
      continue;
    }

    const rawQty = (cols[qtyIdx] || '').replace(',', '.').trim();
    const qtyNum = Number(rawQty);
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      errors.push(`Fila ${r + 1} (${skuId}): cantidad "${rawQty}" inválida, omitida.`);
      continue;
    }

    let deliveredNum = 0;
    if (deliveredIdx !== -1 && cols[deliveredIdx]) {
      const parsedDelivered = Number(cols[deliveredIdx].replace(',', '.').trim());
      if (Number.isFinite(parsedDelivered) && parsedDelivered > 0) {
        deliveredNum = parsedDelivered;
      }
    }

    const pendingRawQty = qtyNum - deliveredNum;
    if (pendingRawQty <= 0) {
      fullyDeliveredRows += 1;
      continue;
    }

    let ageDays = 0;
    let orderDateIso: string | undefined;
    if (dateIdx !== -1 && cols[dateIdx]) {
      const parsedDate = parseOrderDateIso(cols[dateIdx]);
      if (parsedDate.ageDays !== undefined) {
        ageDays = parsedDate.ageDays;
        orderDateIso = parsedDate.iso;
      } else if (ageIdx === -1) {
        errors.push(
          `Fila ${r + 1} (${skuId}): fecha "${cols[dateIdx]}" no reconocida (usar DD/MM/YYYY o YYYY-MM-DD).`
        );
      }
    }
    if (ageIdx !== -1 && cols[ageIdx]) {
      const rawAge = Number((cols[ageIdx] || '').replace(',', '.').trim());
      if (Number.isFinite(rawAge) && rawAge >= 0) {
        ageDays = Math.max(ageDays, Math.round(rawAge));
      }
    }

    const branchCode =
      branchIdx !== -1 && cols[branchIdx]
        ? cols[branchIdx].replace(/^SUC-/i, '').trim().toUpperCase()
        : '';

    let uxc: number | undefined;
    if (uxcIdx !== -1 && cols[uxcIdx]) {
      const parsedUxc = Math.round(Number(cols[uxcIdx].replace(',', '.').trim()));
      if (Number.isFinite(parsedUxc) && parsedUxc >= 1) {
        uxc = parsedUxc;
      }
    }

    parsedRows.push({
      rowNum: r + 1,
      skuId,
      rawQtyNum: pendingRawQty,
      ageDays,
      orderDateIso,
      branchCode,
      uxc,
      name:
        nameIdx !== -1 && cols[nameIdx]
          ? cols[nameIdx].replace(/\u00A0/g, ' ').replace(/\s+/g, ' ').trim()
          : undefined,
      groupRaw: groupIdx !== -1 ? cols[groupIdx] : undefined,
      orderNumRaw: orderNumIdx !== -1 ? cols[orderNumIdx]?.trim().toUpperCase() : undefined,
      originRaw: originIdx !== -1 ? cols[originIdx]?.trim().toUpperCase() : undefined,
    });
  }

  // Detect fixed-point *1000 scaling used by legacy headerless ERP orders export (e.g. 1000 = 1 bulto)
  let qtyScaleFactor: 1 | 1000 = 1;
  if (isErpFormat && parsedRows.length > 0) {
    const exact1000Count = parsedRows.filter(
      (p) => p.rawQtyNum >= 1000 && Math.abs(p.rawQtyNum % 1000) < 1e-6
    ).length;
    const minQty = Math.min(...parsedRows.map((p) => p.rawQtyNum));
    if (exact1000Count / parsedRows.length >= 0.85 && minQty >= 500) {
      qtyScaleFactor = 1000;
    }
  }

  const map = new Map<string, AggregatedOrderRow>();
  const orderLines: OrderLineSnapshot[] = [];
  let oldestOrderDate: string | undefined;
  let newestOrderDate: string | undefined;

  for (const item of parsedRows) {
    // IMPORTANT: All order lines are summed regardless of order date
    const qty = roundOrderQty(item.rawQtyNum / qtyScaleFactor);
    if (qty <= 0) continue;

    if (item.orderDateIso) {
      if (!oldestOrderDate || item.orderDateIso < oldestOrderDate) {
        oldestOrderDate = item.orderDateIso;
      }
      if (!newestOrderDate || item.orderDateIso > newestOrderDate) {
        newestOrderDate = item.orderDateIso;
      }
    }

    const hasRealOrderNum = Boolean(item.orderNumRaw && item.orderNumRaw !== '0');
    const orderRef = hasRealOrderNum
      ? item.branchCode
        ? `SUC-${item.branchCode} #${item.orderNumRaw}`
        : item.orderNumRaw!
      : item.branchCode
        ? `SUC-${item.branchCode}@${item.orderDateIso || `${item.ageDays}d`}`
        : `${item.skuId.toUpperCase()}@${item.orderDateIso || `${item.ageDays}d`}`;
    const orderKey = hasRealOrderNum
      ? `${item.branchCode || 'NA'}__${item.orderNumRaw}__${item.skuId.toUpperCase()}__${
          item.orderDateIso || ''
        }`
      : `${item.branchCode || 'NA'}__${item.skuId.toUpperCase()}__${
          item.orderDateIso || `${item.ageDays}d`
        }__${item.originRaw || ''}`;

    orderLines.push({
      orderKey,
      orderRef,
      skuId: item.skuId,
      qty,
      ageDays: item.ageDays,
      branchCode: item.branchCode || undefined,
      skuName: item.name || undefined,
      orderDateIso: item.orderDateIso || undefined,
    });

    const key = item.skuId.toUpperCase();
    let acc = map.get(key);
    if (!acc) {
      acc = {
        skuId: item.skuId,
        name: item.name,
        unitsPerBox: item.uxc,
        totalQuantity: 0,
        demandByGroup: { G1: 0, G2: 0, G3: 0, G4: 0 },
        hasExplicitGroups: false,
        oldestOrderAgeDays: item.ageDays,
        oldestOrderDate: item.orderDateIso,
        orderCount: 0,
      };
      map.set(key, acc);
    }

    acc.totalQuantity = roundOrderQty(acc.totalQuantity + qty);
    acc.orderCount += 1;
    if (!acc.name && item.name) {
      acc.name = item.name;
    }
    if (acc.unitsPerBox === undefined && item.uxc !== undefined) {
      acc.unitsPerBox = item.uxc;
    }

    if (item.ageDays > acc.oldestOrderAgeDays) {
      acc.oldestOrderAgeDays = item.ageDays;
    }
    if (item.orderDateIso && (!acc.oldestOrderDate || item.orderDateIso < acc.oldestOrderDate)) {
      acc.oldestOrderDate = item.orderDateIso;
    }

    if (item.groupRaw) {
      const gTok = normalizeTextToken(item.groupRaw).toUpperCase();
      let gId: string | null = null;
      if (gTok.includes('G1') || gTok.includes('OLA 1') || gTok.includes('BAHIA') || gTok === '1') gId = 'G1';
      else if (gTok.includes('G2') || gTok.includes('OLA 2') || gTok.includes('COMODORO') || gTok === '2') gId = 'G2';
      else if (gTok.includes('G3') || gTok.includes('OLA 3') || gTok.includes('VALLE') || gTok === '3') gId = 'G3';
      else if (gTok.includes('G4') || gTok.includes('OLA 4') || gTok.includes('ZONA') || gTok === '4') gId = 'G4';

      const targetGroup = gId || (acc.hasExplicitGroups ? 'G4' : null);
      if (targetGroup) {
        acc.demandByGroup[targetGroup] = roundOrderQty(
          (acc.demandByGroup[targetGroup] || 0) + qty
        );
        acc.hasExplicitGroups = true;
      }
    } else if (item.branchCode) {
      const numCode = Number(item.branchCode);
      const paddedCode = item.branchCode.padStart(3, '0');
      const mappedZone =
        branchZoneMap.get(item.branchCode) ||
        branchZoneMap.get(paddedCode) ||
        (Number.isFinite(numCode) ? branchZoneMap.get(String(numCode)) : undefined) ||
        'G4';
      acc.demandByGroup[mappedZone] = roundOrderQty(
        (acc.demandByGroup[mappedZone] || 0) + qty
      );
      acc.hasExplicitGroups = true;
    }
  }

  const rows = Array.from(map.values()).sort(
    (a, b) => b.totalQuantity - a.totalQuantity || b.oldestOrderAgeDays - a.oldestOrderAgeDays
  );

  const totalBoxes = roundOrderQty(rows.reduce((s, r) => s + r.totalQuantity, 0));

  const stats: OrdersParseStats = {
    rawRows: orderLines.length,
    uniqueSkus: rows.length,
    totalBoxes,
    nearExpirationSkus: rows.filter((r) => r.oldestOrderAgeDays >= 8).length,
    expiredSkus: rows.filter((r) => r.oldestOrderAgeDays >= 10).length,
    detectedFormat: isReportePedidos
      ? 'reporte_pedidos'
      : isErpFormat
        ? 'erp_orders'
        : 'standard',
    qtyScaleFactor,
    oldestOrderDate,
    newestOrderDate,
    fullyDeliveredRows,
  };

  return { rows, errors, stats, orderLines };
}

export function downloadDailyLogTemplateCsv() {
  const headers = [
    'fecha',
    'turno',
    'pedidos_solicitados',
    'pedidos_otif',
    'bultos_pedidos',
    'bultos_despachados',
    'lineas_pickeadas',
    'quiebres_picking',
    'reposiciones_realizadas',
    'reposiciones_fuera_ventana',
    'olas_totales',
    'olas_en_hora',
    'merma_fefo_bultos',
    'desvios_temperatura',
    'causa_raiz',
    'observaciones',
  ];

  const today = new Date();
  const iso = (offset: number) => {
    const d = new Date(today);
    d.setDate(d.getDate() - offset);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  const sampleRows = [
    [
      iso(0),
      'Completo',
      '52',
      '51',
      '5420',
      '5378',
      '1490',
      '14',
      '195',
      '2',
      '4',
      '4',
      '4',
      '0',
      'Sin novedad',
      'Cierre normal de las 4 olas refrigeradas.',
    ],
    [
      iso(1),
      'Completo',
      '58',
      '55',
      '6180',
      '6065',
      '1710',
      '32',
      '218',
      '9',
      '4',
      '3',
      '6',
      '0',
      'Reposición tardía pulmón → picking',
      'Demora de autoelevador en pasillo B2 previo a OLA-2.',
    ],
  ];

  const csvContent =
    '\uFEFF' + [headers, ...sampleRows].map((r) => r.join(',')).join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', 'plantilla_cierre_diario_backoffice.csv');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function parseDailyLogCsv(rawText: string): {
  entries: DailyLogEntry[];
  errors: string[];
} {
  const lines = rawText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    return {
      entries: [],
      errors: ['El archivo CSV debe contener encabezados y al menos 1 día de cierre.'],
    };
  }

  const delimiter = lines[0].includes(';') && !lines[0].includes(',') ? ';' : ',';
  const headers = splitCsvLine(lines[0], delimiter).map((h) =>
    h
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, '_')
  );

  const idx = (name: string) => headers.indexOf(name);
  if (idx('fecha') === -1 || idx('pedidos_solicitados') === -1 || idx('pedidos_otif') === -1) {
    return {
      entries: [],
      errors: [
        'Faltan columnas obligatorias ("fecha", "pedidos_solicitados", "pedidos_otif"). Descargá la plantilla de backoffice.',
      ],
    };
  }

  const entries: DailyLogEntry[] = [];
  const errors: string[] = [];

  for (let r = 1; r < lines.length; r++) {
    const cols = splitCsvLine(lines[r], delimiter);
    const rawDate = (cols[idx('fecha')] || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
      errors.push(`Fila ${r + 1}: fecha "${rawDate}" inválida (usar YYYY-MM-DD).`);
      continue;
    }

    const num = (col: string, fallback = 0) => {
      const i = idx(col);
      if (i === -1) return fallback;
      const v = Number((cols[i] || '').replace(',', '.'));
      return Number.isFinite(v) && v >= 0 ? Math.round(v) : fallback;
    };

    const rawShift = (cols[idx('turno')] || 'Completo').trim();
    const shift: DailyShiftType =
      rawShift === 'Madrugada' || rawShift === 'Mañana' ? rawShift : 'Completo';

    const ordersRequested = Math.max(1, num('pedidos_solicitados', 45));
    const ordersOtif = Math.min(ordersRequested, num('pedidos_otif', ordersRequested));
    const boxesRequested = Math.max(1, num('bultos_pedidos', ordersRequested * 95));
    const boxesDispatched = Math.min(boxesRequested, num('bultos_despachados', boxesRequested));
    const pickLinesTotal = Math.max(1, num('lineas_pickeadas', Math.round(boxesRequested * 0.28)));
    const pickingStockouts = Math.min(pickLinesTotal, num('quiebres_picking', 0));
    const replenishmentsDone = Math.max(0, num('reposiciones_realizadas', 150));
    const replenishmentsLate = Math.min(
      replenishmentsDone,
      num('reposiciones_fuera_ventana', 0)
    );
    const wavesTotal = Math.max(1, num('olas_totales', 4));
    const wavesOnTime = Math.min(wavesTotal, num('olas_en_hora', wavesTotal));

    const rawCause = (cols[idx('causa_raiz')] || '').trim().toLowerCase();
    let rootCause: DailyRootCause = 'Sin novedad';
    for (const c of DAILY_ROOT_CAUSES) {
      if (rawCause && c.toLowerCase().includes(rawCause.slice(0, 10))) {
        rootCause = c;
        break;
      }
    }
    if (rawCause.includes('repo')) rootCause = 'Reposición tardía pulmón → picking';
    else if (rawCause.includes('prov') || rawCause.includes('falt'))
      rootCause = 'Faltante de stock / proveedor';
    else if (rawCause.includes('inv') || rawCause.includes('slot'))
      rootCause = 'Error de inventario / slot';
    else if (rawCause.includes('cong') || rawCause.includes('pas'))
      rootCause = 'Congestión en pasillo';
    else if (rawCause.includes('trans') || rawCause.includes('muelle'))
      rootCause = 'Demora de transporte / muelle';

    entries.push({
      date: rawDate,
      shift,
      ordersRequested,
      ordersOtif,
      boxesRequested,
      boxesDispatched,
      pickLinesTotal,
      pickingStockouts,
      replenishmentsDone,
      replenishmentsLate,
      wavesTotal,
      wavesOnTime,
      fefoShrinkBoxes: num('merma_fefo_bultos', 0),
      tempExcursions: num('desvios_temperatura', 0),
      rootCause,
      notes: idx('observaciones') !== -1 ? cols[idx('observaciones')] || '' : '',
      source: 'csv',
    });
  }

  return { entries, errors };
}

export function exportDailyLogCsv(entries: DailyLogEntry[], targets: DailyKpiTargets) {
  const headers = [
    'Fecha',
    'Turno',
    'Origen_Dato',
    'OTIF_%',
    'Fill_Rate_%',
    'Quiebres_Picking_%',
    'Cumplimiento_CutOff_%',
    'Cumple_Todas_Metas',
    'Pedidos_Solicitados',
    'Pedidos_OTIF',
    'Bultos_Pedidos',
    'Bultos_Despachados',
    'Lineas_Pickeadas',
    'Quiebres_Picking',
    'Reposiciones_Realizadas',
    'Reposiciones_Fuera_Ventana',
    'Olas_Totales',
    'Olas_En_Hora',
    'Merma_FEFO_Bultos',
    'Desvios_Temperatura',
    'Causa_Raiz',
    'Observaciones',
  ];

  const escapeCsv = (val: string | number): string => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes(';')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const sorted = [...entries].sort((a, b) => b.date.localeCompare(a.date));
  const rows = sorted.map((e) => {
    const c = computeDailyMetrics(e, targets);
    return [
      e.date,
      e.shift,
      e.source,
      c.otifPct,
      c.fillRatePct,
      c.pickingStockoutRatePct,
      c.waveOnTimePct,
      c.meetsAllCoreTargets ? 'SI' : 'NO',
      e.ordersRequested,
      e.ordersOtif,
      e.boxesRequested,
      e.boxesDispatched,
      e.pickLinesTotal,
      e.pickingStockouts,
      e.replenishmentsDone,
      e.replenishmentsLate,
      e.wavesTotal,
      e.wavesOnTime,
      e.fefoShrinkBoxes,
      e.tempExcursions,
      e.rootCause,
      e.notes,
    ];
  });

  const csvContent =
    '\uFEFF' + [headers, ...rows].map((r) => r.map(escapeCsv).join(',')).join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', 'historico_kpis_deposito_30d.csv');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

const DAY_TOKEN_MAP: Record<string, WeekDay> = {
  lun: 'Lun',
  lunes: 'Lun',
  l: 'Lun',
  mar: 'Mar',
  martes: 'Mar',
  m: 'Mar',
  mie: 'Mié',
  miercoles: 'Mié',
  x: 'Mié',
  jue: 'Jue',
  jueves: 'Jue',
  j: 'Jue',
  vie: 'Vie',
  viernes: 'Vie',
  v: 'Vie',
  sab: 'Sáb',
  sabado: 'Sáb',
  s: 'Sáb',
  dom: 'Dom',
  domingo: 'Dom',
  d: 'Dom',
};

function parseBranchDaysList(raw: string): WeekDay[] {
  const ordered: WeekDay[] = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
  const tokens = raw
    .split(/[,;|/\s-]+/)
    .map((t) => normalizeTextToken(t))
    .filter(Boolean);
  const found = new Set<WeekDay>();
  for (const tok of tokens) {
    if (tok === 'todos' || tok === 'diario') {
      return [...ordered];
    }
    const mapped = DAY_TOKEN_MAP[tok];
    if (mapped) found.add(mapped);
  }
  return ordered.filter((d) => found.has(d));
}

function resolveZoneIdFromText(raw: string): string | null {
  const t = normalizeTextToken(raw);
  if (!t) return null;
  if (t.includes('bahia') || t === 'g1' || t === 'ola-1' || t === 'ola1') return 'G1';
  if (t.includes('comodoro') || t === 'g2' || t === 'ola-2' || t === 'ola2') return 'G2';
  if (t.includes('valle') || t === 'g3' || t === 'ola-3' || t === 'ola3') return 'G3';
  if (t.includes('zona') || t === 'g4' || t === 'ola-4' || t === 'ola4') return 'G4';
  return null;
}

export function downloadBranchesTemplateCsv() {
  const headers = ['codigo', 'nombre', 'localidad', 'zona', 'dias_despacho', 'activa'];
  const sample = [
    ['001', 'Sucursal 001 · Bahía Blanca Centro', 'Bahía Blanca Centro', 'Bahia', 'Lun;Mie;Vie', 'SI'],
    ['045', 'Sucursal 045 · Comodoro Centro', 'Comodoro Centro', 'Comodoro', 'Lun;Jue', 'SI'],
    ['083', 'Sucursal 083 · Trelew Centro', 'Trelew Centro', 'Valle', 'Mar;Jue;Sab', 'SI'],
    ['124', 'Sucursal 124 · Zona Urbana Norte', 'Zona Urbana Norte', 'Zona', 'Lun;Mar;Mie;Jue;Vie;Sab', 'SI'],
    ['162', 'Sucursal 162 · Nueva Apertura', 'Bahía Blanca Norte', 'Bahia', 'Lun;Mie;Vie', 'SI'],
  ];
  const csvContent = '\uFEFF' + [headers, ...sample].map((r) => r.join(',')).join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', 'plantilla_sucursales_zonas_dias.csv');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportBranchesCsv(branches: BranchRecord[], groups: BranchGroup[]) {
  const groupNameMap = new Map(groups.map((g) => [g.id, g.name]));
  const headers = [
    'ID',
    'Codigo',
    'Sucursal',
    'Localidad',
    'Zona',
    'Dias_Despacho',
    'Bahia',
    'Comodoro',
    'Valle',
    'Zona_Local',
    'Activa',
  ];

  const escapeCsv = (val: string | number): string => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes(';')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = branches.map((b) => [
    b.id,
    b.code,
    b.name,
    b.locality,
    groupNameMap.get(b.zoneId) || b.zoneId,
    b.days.join(';'),
    b.zoneId === 'G1' ? 'SI' : 'NO',
    b.zoneId === 'G2' ? 'SI' : 'NO',
    b.zoneId === 'G3' ? 'SI' : 'NO',
    b.zoneId === 'G4' ? 'SI' : 'NO',
    b.active ? 'SI' : 'NO',
  ]);

  const csvContent =
    '\uFEFF' + [headers, ...rows].map((r) => r.map(escapeCsv).join(',')).join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', `sucursales_zonas_dias_${branches.length}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function parseMultilineCsvMatrix(rawText: string, delimiter: string): string[][] {
  const text = rawText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch !== '\r') {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function detectDayFromAgendaHeader(rawHeader: string): WeekDay | null {
  const token = normalizeTextToken(rawHeader);
  if (!token) return null;
  if (token.startsWith('lun')) return 'Lun';
  if (token.startsWith('mar')) return 'Mar';
  if (token.startsWith('mie')) return 'Mié';
  if (token.startsWith('jue')) return 'Jue';
  if (token.startsWith('vie')) return 'Vie';
  if (token.startsWith('sab')) return 'Sáb';
  if (token.startsWith('dom')) return 'Dom';
  return null;
}

const WEEK_DAY_ORDER: WeekDay[] = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const COMODORO_RIVADAVIA_CODES = [138, 139, 140, 141, 142, 143, 144, 145];

export function parseBranchesCsv(
  csvText: string,
  existingBranches: BranchRecord[] = []
): {
  branches: BranchRecord[];
  errors: string[];
} {
  const cleanedRaw = csvText.replace(/^\uFEFF/, '').trim();
  if (!cleanedRaw) {
    return {
      branches: [],
      errors: ['El CSV debe tener fila de encabezados y al menos una sucursal.'],
    };
  }

  const firstLine = cleanedRaw.split(/\r?\n/)[0] || '';
  const delimiter = firstLine.includes(';') && !firstLine.includes(',') ? ';' : ',';
  const matrixRows = parseMultilineCsvMatrix(cleanedRaw, delimiter);

  if (matrixRows.length < 2) {
    return {
      branches: [],
      errors: ['El CSV debe tener fila de encabezados y al menos una sucursal.'],
    };
  }

  // Detect weekly "Agenda de carga" matrix format (columns named Lunes, Martes, Miércoles, Jueves, Viernes, Sábado...)
  const headerRow = matrixRows[0];
  const headerDays: Array<WeekDay | null> = headerRow.map(detectDayFromAgendaHeader);
  const distinctHeaderDays = new Set(headerDays.filter((d): d is WeekDay => d !== null));

  if (distinctHeaderDays.size >= 3) {
    // Map blank continuation columns (e.g. col after Martes / Jueves) to their left day
    const colDayMap: Array<WeekDay | null> = [];
    let lastDay: WeekDay | null = null;
    for (let c = 0; c < headerRow.length; c++) {
      const detected = headerDays[c];
      if (detected) {
        lastDay = detected;
        colDayMap.push(detected);
      } else {
        colDayMap.push(lastDay);
      }
    }

    const colMode: Array<WeekDay | 'SKIP' | null> = [...colDayMap];
    const daysByBranchNum = new Map<number, Set<WeekDay>>();
    const addDayForNum = (num: number, day: WeekDay) => {
      if (!daysByBranchNum.has(num)) daysByBranchNum.set(num, new Set());
      daysByBranchNum.get(num)!.add(day);
    };

    for (let r = 1; r < matrixRows.length; r++) {
      const row = matrixRows[r];
      for (let c = 0; c < row.length; c++) {
        const val = (row[c] || '').trim();
        if (!val) continue;

        const inlineDay = detectDayFromAgendaHeader(val);
        if (inlineDay && !/\d/.test(val)) {
          colMode[c] = inlineDay;
          continue;
        }
        if (/frecuencia/i.test(val)) {
          colMode[c] = 'SKIP';
          continue;
        }

        const activeDay = colMode[c];
        if (!activeDay || activeDay === 'SKIP') continue;

        if (/comodoro/i.test(val)) {
          for (const num of COMODORO_RIVADAVIA_CODES) {
            addDayForNum(num, activeDay);
          }
          continue;
        }

        const normalizedRange = val.replace(/[–—]/g, '-');
        if (/^\d+(\s*-+\s*\d+)*$/.test(normalizedRange)) {
          const matches = normalizedRange.match(/\d+/g) || [];
          for (const m of matches) {
            const num = parseInt(m, 10);
            if (Number.isFinite(num) && num > 0) {
              addDayForNum(num, activeDay);
            }
          }
        }
      }
    }

    if (daysByBranchNum.size === 0) {
      return {
        branches: [],
        errors: ['No se encontraron números de sucursal válidos en la Agenda de Carga.'],
      };
    }

    const existingByNum = new Map<number, BranchRecord>();
    for (const b of existingBranches) {
      const n = parseInt(b.code.replace(/\D/g, ''), 10);
      if (Number.isFinite(n)) existingByNum.set(n, b);
    }

    const imported: BranchRecord[] = Array.from(daysByBranchNum.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([num, daySet]) => {
        const orderedDays = Array.from(daySet).sort(
          (a, b) => WEEK_DAY_ORDER.indexOf(a) - WEEK_DAY_ORDER.indexOf(b)
        );
        const existing = existingByNum.get(num);
        if (existing) {
          return {
            ...existing,
            days: orderedDays,
          };
        }
        const code = num >= 1000 ? String(num) : String(num).padStart(3, '0');
        return {
          id: `SUC-${code}`,
          code,
          name: `Sucursal ${num} · Cooperativa Obrera`,
          locality: 'Agenda de Carga',
          zoneId: 'G3',
          days: orderedDays,
          active: true,
        };
      });

    return { branches: imported, errors: [] };
  }

  // Standard tabular branch CSV format
  const lines = cleanedRaw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const headers = splitCsvLine(lines[0], delimiter).map((h) =>
    normalizeTextToken(h).replace(/\s+/g, '_')
  );

  const findCol = (aliases: string[]) => {
    for (const a of aliases) {
      const i = headers.indexOf(a);
      if (i !== -1) return i;
    }
    return -1;
  };

  const idIdx = findCol(['id', 'id_sucursal']);
  const codeIdx = findCol(['codigo', 'cod', 'nro', 'numero', 'sucursal_nro']);
  const nameIdx = findCol(['nombre', 'sucursal', 'descripcion']);
  const locIdx = findCol(['localidad', 'ciudad', 'ubicacion']);
  const zoneIdx = findCol(['zona', 'region', 'grupo', 'ventana']);
  const daysIdx = findCol(['dias_despacho', 'dias', 'frecuencia']);
  const activeIdx = findCol(['activa', 'activo', 'habilitada']);

  if (codeIdx === -1 && nameIdx === -1 && idIdx === -1) {
    return {
      branches: [],
      errors: [
        'Faltan columnas identificadoras ("codigo", "id", "nombre") o encabezados semanales de Agenda de Carga (Lunes, Martes, Miércoles...).',
      ],
    };
  }

  const branches: BranchRecord[] = [];
  const errors: string[] = [];

  for (let r = 1; r < lines.length; r++) {
    const cols = splitCsvLine(lines[r], delimiter);
    const rawCode =
      (codeIdx !== -1 ? cols[codeIdx] : idIdx !== -1 ? cols[idIdx] : '')?.trim() ||
      String(r).padStart(3, '0');
    const cleanNum = rawCode.replace(/^SUC-/i, '');
    const code = cleanNum.padStart(3, '0');
    const id = idIdx !== -1 && cols[idIdx]?.trim() ? cols[idIdx].trim().toUpperCase() : `SUC-${code}`;
    const locality = (locIdx !== -1 ? cols[locIdx] : '')?.trim() || 'Sin localidad';
    const name =
      (nameIdx !== -1 ? cols[nameIdx] : '')?.trim() || `Sucursal ${code} · ${locality}`;

    const zoneRaw = zoneIdx !== -1 ? cols[zoneIdx] || '' : '';
    const zoneId = resolveZoneIdFromText(zoneRaw) || 'G4';
    const days = daysIdx !== -1 ? parseBranchDaysList(cols[daysIdx] || '') : (['Lun', 'Mié', 'Vie'] as WeekDay[]);
    const rawAct = activeIdx !== -1 ? normalizeTextToken(cols[activeIdx] || '') : 'si';
    const active = !['no', '0', 'false', 'inactiva', 'inactivo', 'n'].includes(rawAct);

    if (days.length === 0) {
      errors.push(`Fila ${r + 1} (${id}): sin días reconocidos, se dejó sin días asignados.`);
    }

    branches.push({
      id,
      code,
      name,
      locality,
      zoneId,
      days,
      active,
    });
  }

  return { branches, errors };
}

const ZONE_NAMES_BY_ID: Record<string, string> = {
  G1: 'Bahía',
  G2: 'Comodoro',
  G3: 'Valle',
  G4: 'Zona',
};

export function downloadMonthlyDispatchTemplateCsv(
  skus: SkuItem[],
  branches: BranchRecord[],
  monthLabel: string
) {
  const headers = [
    'mes',
    'codigo_interno',
    'nombre',
    'sucursal',
    'zona',
    'bultos_pedidos',
    'bultos_despachados',
    'quiebres',
  ];

  const sampleSkus = skus.slice(0, 12);
  const sampleBranches =
    branches.length >= 6
      ? [branches[0], branches[35], branches[60], branches[90], branches[125], branches[155]].filter(
          Boolean
        )
      : [
          { code: '001', zoneId: 'G1' },
          { code: '045', zoneId: 'G2' },
          { code: '083', zoneId: 'G3' },
          { code: '124', zoneId: 'G4' },
        ];

  const rows: string[][] = [];
  sampleSkus.forEach((sku, idx) => {
    sampleBranches.forEach((br, bIdx) => {
      const zoneName = ZONE_NAMES_BY_ID[br.zoneId] || 'Zona';
      const baseVol = Math.max(20, Math.round((sku.monthlyAvgBoxes || 240) / sampleBranches.length));
      // Create realistic variation: some Class B/C surge, some branches have stockouts
      const boost = idx >= 7 && idx <= 9 ? 2.4 : idx < 2 ? 0.85 : 1.1;
      const requested = Math.round(baseVol * boost);
      const hasCriticalDrop = bIdx === 1 || bIdx === 3;
      const stockouts = hasCriticalDrop && idx % 2 === 0 ? 3 : idx % 5 === 0 ? 1 : 0;
      const dispatched = hasCriticalDrop
        ? Math.max(0, Math.round(requested * 0.84))
        : Math.max(0, requested - stockouts * 2);

      rows.push([
        monthLabel,
        sku.id,
        `"${sku.name.replace(/"/g, '""')}"`,
        br.code,
        zoneName,
        String(requested),
        String(dispatched),
        String(stockouts),
      ]);
    });
  });

  const csvContent = '\uFEFF' + [headers, ...rows].map((r) => r.join(',')).join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', `plantilla_consolidado_despacho_${monthLabel}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

const DEFAULT_EXCLUDED_MONTHLY_BRANCHES = ['6252'];

function matchesExcludedBranchCode(rawBranch: string, excludedCodes: string[]): boolean {
  const trimmed = rawBranch.trim();
  if (!trimmed || excludedCodes.length === 0) return false;
  for (const code of excludedCodes) {
    const cleanCode = code.trim().replace(/^0+/, '');
    if (!cleanCode) continue;
    const escaped = cleanCode.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(?:^|[^\\d])0*${escaped}(?:[^\\d]|$)`);
    if (regex.test(trimmed)) return true;
  }
  return false;
}

const MONTHLY_SKU_ALIASES = [
  'codigo_interno',
  'cod_interno',
  'cod_articulo',
  'codigo_articulo',
  'sku',
  'codigo',
  'id_sku',
  'articulo',
  'item',
];

const MONTHLY_DISP_ALIASES = [
  'cant_uc',
  'bultos_despachados',
  'despachado',
  'despachados',
  'cant_despachada',
  'cantidad_despachada',
  'cantidad_entregada',
  'entregado',
  'cantidad',
  'bultos',
  'cant_bultos',
  'salida',
  'cant_desde_stock',
];

const MONTHLY_MONTH_ALIASES = [
  'fecha_despacho',
  'mes',
  'periodo',
  'mmaa',
  'mm_aa',
  'mes_ano',
  'mes_anio',
  'fecha',
  'fecha_uc',
];

function parseArgentineDecimal(raw: string | undefined): number {
  if (!raw) return 0;
  let cleaned = raw.replace(/\u00A0/g, '').replace(/\$/g, '').trim();
  if (!cleaned) return 0;
  // If both '.' and ',' exist: whichever comes last is decimal separator
  const lastComma = cleaned.lastIndexOf(',');
  const lastDot = cleaned.lastIndexOf('.');
  if (lastComma > lastDot) {
    cleaned = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (lastDot > lastComma) {
    cleaned = cleaned.replace(/,/g, '');
  } else if (lastComma !== -1) {
    cleaned = cleaned.replace(',', '.');
  }
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

function isEnvaseOrInsumoDispatchRow(
  subUvn: string,
  family: string,
  description: string
): boolean {
  const s = normalizeTextToken(subUvn);
  const f = normalizeTextToken(family);
  const d = normalizeTextToken(description);
  if (s === 'insumos' || s === 'envases') return true;
  if (f.includes('envase') || f.includes('ifco') || f.includes('pallet')) return true;
  if (d.startsWith('envase ') || d.includes('envase ifco') || d.includes('pallet chep')) {
    return true;
  }
  return false;
}

/**
 * Inspects the first rows of a monthly or detailed dispatch CSV and infers
 * the period (YYYY-MM) from fecha_despacho / mes / periodo / mmaa columns.
 */
export function inferMonthFromMonthlyCsvText(rawText: string): string | null {
  const lines = rawText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return null;

  let headerLineIdx = -1;
  let delimiter = ',';
  let monthIdx = -1;

  const scanLimit = Math.min(lines.length - 1, 10);
  for (let i = 0; i < scanLimit; i++) {
    const candDelim = lines[i].includes(';') && !lines[i].includes(',') ? ';' : ',';
    const candHeaders = splitCsvLine(lines[i], candDelim).map((h) =>
      normalizeTextToken(h).replace(/\s+/g, '_')
    );
    const hasSku = MONTHLY_SKU_ALIASES.some((a) => candHeaders.includes(a));
    const hasDisp = MONTHLY_DISP_ALIASES.some((a) => candHeaders.includes(a));
    if (hasSku && hasDisp) {
      headerLineIdx = i;
      delimiter = candDelim;
      for (const a of MONTHLY_MONTH_ALIASES) {
        const idx = candHeaders.indexOf(a);
        if (idx !== -1) {
          monthIdx = idx;
          break;
        }
      }
      break;
    }
  }

  if (headerLineIdx === -1 || monthIdx === -1) return null;

  const sampleLimit = Math.min(lines.length, headerLineIdx + 25);
  for (let r = headerLineIdx + 1; r < sampleLimit; r++) {
    const cols = splitCsvLine(lines[r], delimiter);
    const parsed = cols[monthIdx] ? parseFlexibleMonthPeriod(cols[monthIdx]) : null;
    if (parsed) return parsed;
  }
  return null;
}

export function parseMonthlyDispatchCsv(
  rawText: string,
  existingSkus: SkuItem[],
  branches: BranchRecord[],
  options: {
    fallbackMonth: string;
    aThresholdPct: number;
    bThresholdPct: number;
    fileName: string;
    previousSnapshot?: MonthlyDispatchSnapshot | null;
    excludedBranchCodes?: string[];
    excludeEnvasesFromAbc?: boolean;
  }
): {
  snapshot: MonthlyDispatchSnapshot | null;
  errors: string[];
} {
  const lines = rawText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    return {
      snapshot: null,
      errors: ['El archivo de consolidado mensual debe tener encabezados y al menos 1 fila.'],
    };
  }

  // Scan first few lines to skip optional ERP banner rows (e.g. "Despacho detallado,,,,")
  let headerLineIdx = 0;
  let delimiter = lines[0].includes(';') && !lines[0].includes(',') ? ';' : ',';
  let headers: string[] = [];
  let skuIdx = -1;
  let dispIdx = -1;

  const scanLimit = Math.min(lines.length - 1, 10);
  for (let i = 0; i < scanLimit; i++) {
    const candDelim = lines[i].includes(';') && !lines[i].includes(',') ? ';' : ',';
    const candHeaders = splitCsvLine(lines[i], candDelim).map((h) =>
      normalizeTextToken(h).replace(/\s+/g, '_')
    );
    const findIn = (aliases: string[]) => {
      for (const a of aliases) {
        const idx = candHeaders.indexOf(a);
        if (idx !== -1) return idx;
      }
      return -1;
    };
    const sIdx = findIn(MONTHLY_SKU_ALIASES);
    const dIdx = findIn(MONTHLY_DISP_ALIASES);
    if (sIdx !== -1 && dIdx !== -1) {
      headerLineIdx = i;
      delimiter = candDelim;
      headers = candHeaders;
      skuIdx = sIdx;
      dispIdx = dIdx;
      break;
    }
  }

  if (skuIdx === -1 || dispIdx === -1) {
    return {
      snapshot: null,
      errors: [
        'Faltan columnas obligatorias: "cod_interno" (o codigo_interno/sku) y "cant_uc" (o bultos_despachados/cantidad/bultos).',
      ],
    };
  }

  const findCol = (aliases: string[]) => {
    for (const a of aliases) {
      const i = headers.indexOf(a);
      if (i !== -1) return i;
    }
    return -1;
  };

  const nameIdx = findCol(['nombre', 'producto', 'descripcion', 'desc_articulo', 'detalle']);
  const reqIdx = findCol([
    'bultos_pedidos',
    'solicitado',
    'pedidos',
    'cantidad_pedida',
    'cant_pedida',
    'demanda',
  ]);
  const branchIdx = findCol([
    'local_destino',
    'local',
    'cod_local',
    'codigo_local',
    'nro_local',
    'numero_local',
    'id_local',
    'sucursal',
    'cod_sucursal',
    'id_sucursal',
    'codigo_sucursal',
    'sucursal_destino',
    'suc',
    'destino',
    'destinatario',
    'cliente',
    'tienda',
  ]);
  const zoneIdx = findCol(['zona', 'grupo', 'region', 'ola']);
  const stockoutIdx = findCol(['quiebres', 'faltantes', 'quiebre', 'lineas_quiebre']);
  const monthIdx = findCol(MONTHLY_MONTH_ALIASES);

  // Detailed ERP dispatch columns kept (explicitly omits local_emisor, id_despacho,
  // id_arribo, estado_despacho, lote_cot, cod_cot, estado_cot, cant_rd_recepcion, cant_rd_stock)
  const hrIdx = findCol(['id_hr', 'hoja_ruta', 'nro_hr']);
  const uxcIdx = findCol(['uxc', 'unidades_por_caja']);
  const ventRecIdx = findCol(['cant_vent_recepcion']);
  const desdeStockIdx = findCol(['cant_desde_stock']);
  const supplierIdx = findCol(['proveedor', 'nombre_proveedor']);
  const familyIdx = findCol(['descripcion_familia', 'familia']);
  const subUvnIdx = findCol(['desc_subuvn', 'subuvn', 'rubro', 'sector']);
  const coefPalletIdx = findCol(['coef_pallet', 'coef_de_pal', 'bultos_por_pallet']);
  const costIdx = findCol(['costo', 'costo_unitario']);

  const isDetailedDispatch =
    headers.includes('cant_uc') ||
    headers.includes('cant_desde_stock') ||
    headers.includes('cant_vent_recepcion') ||
    headers.includes('local_destino');

  const excludedBranchCodes = options.excludedBranchCodes ?? DEFAULT_EXCLUDED_MONTHLY_BRANCHES;
  const excludeEnvasesFromAbc = options.excludeEnvasesFromAbc ?? true;

  let excludedRowsCount = 0;
  let excludedDispatchedBoxes = 0;
  let excludedRequestedBoxes = 0;
  let excludedStockouts = 0;
  let excludedEnvasesRowsCount = 0;
  let excludedEnvasesBoxes = 0;
  let depositTotalDispatched = 0;
  let depositTotalRequested = 0;
  let depositTotalStockouts = 0;
  let totalFromStockBoxes = 0;
  let totalFromReceptionBoxes = 0;
  let totalEstimatedCost = 0;
  const hrIdSet = new Set<string>();

  const skuCatalogMap = new Map(existingSkus.map((s) => [s.id.toUpperCase(), s]));
  const branchMap = new Map<string, BranchRecord>();
  for (const b of branches) {
    branchMap.set(b.code.toUpperCase(), b);
    branchMap.set(b.id.toUpperCase(), b);
    branchMap.set(String(Number(b.code)), b);
  }
  const prevSkuMap = new Map<string, MonthlySkuRecord>(
    (options.previousSnapshot?.skuRecords || []).map((r) => [r.skuId.toUpperCase(), r])
  );

  const errors: string[] = [];
  let detectedMonth = options.fallbackMonth;

  interface SkuAcc {
    skuId: string;
    name: string;
    dispatchedBoxes: number;
    requestedBoxes: number;
    stockoutCount: number;
    demandByZone: Record<string, number>;
    fromStockBoxes: number;
    fromReceptionBoxes: number;
    family?: string;
    subUvn?: string;
    supplier?: string;
    uxc?: number;
    coefPallet?: number;
    estimatedCost: number;
  }
  interface BranchAcc {
    branchCode: string;
    branchName: string;
    zoneId: string;
    zoneName: string;
    dispatchedBoxes: number;
    requestedBoxes: number;
    stockoutCount: number;
    excludedFromAbc: boolean;
  }

  const skuAccMap = new Map<string, SkuAcc>();
  const branchAccMap = new Map<string, BranchAcc>();
  const zoneTotals: Record<string, { dispatched: number; requested: number; stockouts: number }> = {
    G1: { dispatched: 0, requested: 0, stockouts: 0 },
    G2: { dispatched: 0, requested: 0, stockouts: 0 },
    G3: { dispatched: 0, requested: 0, stockouts: 0 },
    G4: { dispatched: 0, requested: 0, stockouts: 0 },
  };

  for (let r = headerLineIdx + 1; r < lines.length; r++) {
    const cols = splitCsvLine(lines[r], delimiter);

    const rawSkuCell = (cols[skuIdx] || '').trim();
    if (!rawSkuCell) {
      errors.push(`Fila ${r + 1}: código de artículo vacío, omitida.`);
      continue;
    }

    // Support ERP format "100641 - SARDINAS..." in Articulo column
    let skuId = rawSkuCell;
    let inlineName = '';
    const dashMatch = rawSkuCell.match(/^([A-Za-z0-9._-]+)\s*-\s*(.+)$/);
    if (dashMatch && /^\d+$/.test(dashMatch[1])) {
      skuId = dashMatch[1].trim();
      inlineName = dashMatch[2].replace(/\s+/g, ' ').trim();
    }

    // Channel breakdown strictly from cant_desde_stock and cant_vent_recepcion
    const ventRec = ventRecIdx !== -1 ? Math.max(0, Math.round(parseArgentineDecimal(cols[ventRecIdx]))) : 0;
    const desdeStock = desdeStockIdx !== -1 ? Math.max(0, Math.round(parseArgentineDecimal(cols[desdeStockIdx]))) : 0;
    const hasChannelCols = ventRecIdx !== -1 || desdeStockIdx !== -1;
    const channelSum = ventRec + desdeStock;

    const rawDispStr = (cols[dispIdx] || '').trim();
    let dispRaw = rawDispStr ? parseArgentineDecimal(rawDispStr) : NaN;
    if ((!Number.isFinite(dispRaw) || dispRaw === 0) && hasChannelCols && channelSum > 0) {
      dispRaw = channelSum;
    }
    if (!Number.isFinite(dispRaw) || dispRaw < 0) {
      errors.push(`Fila ${r + 1} (${skuId}): cantidad despachada inválida, omitida.`);
      continue;
    }
    const dispatched = Math.round(dispRaw);

    const fromStock = hasChannelCols ? desdeStock : dispatched;
    const fromReception = hasChannelCols ? ventRec : 0;

    if (hrIdx !== -1 && cols[hrIdx]?.trim()) {
      hrIdSet.add(cols[hrIdx].trim());
    }

    const rawBranch = branchIdx !== -1 ? (cols[branchIdx] || '').trim() : '';
    const isExcludedBranch = Boolean(
      rawBranch && matchesExcludedBranchCode(rawBranch, excludedBranchCodes)
    );

    const rawName = (nameIdx !== -1 && cols[nameIdx]?.replace(/\s+/g, ' ').trim()) || inlineName;
    const rawFamily = familyIdx !== -1 ? (cols[familyIdx] || '').replace(/\s+/g, ' ').trim() : '';
    const rawSubUvn = subUvnIdx !== -1 ? (cols[subUvnIdx] || '').replace(/\s+/g, ' ').trim() : '';
    const rawSupplier =
      supplierIdx !== -1 ? (cols[supplierIdx] || '').replace(/\s+/g, ' ').trim() : '';
    const rowUxc = uxcIdx !== -1 ? Math.round(parseArgentineDecimal(cols[uxcIdx])) : 0;
    const rowCoefPallet =
      coefPalletIdx !== -1 ? Math.round(parseArgentineDecimal(cols[coefPalletIdx])) : 0;
    const unitCost = costIdx !== -1 ? Math.max(0, parseArgentineDecimal(cols[costIdx])) : 0;
    const rowEstimatedCost = unitCost > 0 ? unitCost * dispatched : 0;

    const isEnvaseRow =
      excludeEnvasesFromAbc && isEnvaseOrInsumoDispatchRow(rawSubUvn, rawFamily, rawName);

    const reqRaw =
      reqIdx !== -1 && cols[reqIdx] ? parseArgentineDecimal(cols[reqIdx]) : dispatched;
    const requested =
      Number.isFinite(reqRaw) && reqRaw >= 0 ? Math.max(dispatched, Math.round(reqRaw)) : dispatched;
    const stockouts =
      stockoutIdx !== -1 && cols[stockoutIdx]
        ? Math.max(0, Math.round(parseArgentineDecimal(cols[stockoutIdx])))
        : requested > dispatched
          ? 1
          : 0;

    if (monthIdx !== -1 && cols[monthIdx]) {
      const parsedPeriod = parseFlexibleMonthPeriod(cols[monthIdx]);
      if (parsedPeriod) {
        detectedMonth = parsedPeriod;
      }
    }

    const branchKeyUpper = rawBranch
      .toUpperCase()
      .replace(/^(?:SUCURSAL|SUC|LOCAL|LOC)[\s._#-]+/, '')
      .split(/\s*-\s*/)[0]
      .trim();
    const matchedBranch =
      branchMap.get(rawBranch.toUpperCase()) ||
      branchMap.get(branchKeyUpper) ||
      branchMap.get(branchKeyUpper.padStart(3, '0'));

    const explicitZoneId =
      zoneIdx !== -1 && cols[zoneIdx] ? resolveZoneIdFromText(cols[zoneIdx]) : null;
    const zoneId = explicitZoneId || matchedBranch?.zoneId || 'G4';
    const zoneName = ZONE_NAMES_BY_ID[zoneId] || 'Zona';

    // Always include all dispatches (including local 6252 and envases) in overall deposit statistics
    depositTotalDispatched += dispatched;
    depositTotalRequested += requested;
    depositTotalStockouts += stockouts;
    totalFromStockBoxes += fromStock;
    totalFromReceptionBoxes += fromReception;
    totalEstimatedCost += rowEstimatedCost;
    zoneTotals[zoneId].dispatched += dispatched;
    zoneTotals[zoneId].requested += requested;
    zoneTotals[zoneId].stockouts += stockouts;

    if (rawBranch) {
      const normalizedExcludedCode = isExcludedBranch
        ? branchKeyUpper.replace(/^0+/, '') || '6252'
        : null;
      const bCode =
        normalizedExcludedCode || matchedBranch?.code || branchKeyUpper.padStart(3, '0');
      let bAcc = branchAccMap.get(bCode);
      if (!bAcc) {
        bAcc = {
          branchCode: bCode,
          branchName:
            matchedBranch?.name ||
            (isExcludedBranch ? `Local ${bCode}` : `Sucursal ${bCode}`),
          zoneId,
          zoneName,
          dispatchedBoxes: 0,
          requestedBoxes: 0,
          stockoutCount: 0,
          excludedFromAbc: isExcludedBranch,
        };
        branchAccMap.set(bCode, bAcc);
      }
      bAcc.dispatchedBoxes += dispatched;
      bAcc.requestedBoxes += requested;
      bAcc.stockoutCount += stockouts;
      if (isExcludedBranch) bAcc.excludedFromAbc = true;
    }

    // Local 6252 is kept for deposit statistics ONLY, excluded from deposit ABC calculation
    if (isExcludedBranch) {
      excludedRowsCount += 1;
      excludedDispatchedBoxes += dispatched;
      excludedRequestedBoxes += requested;
      excludedStockouts += stockouts;
      continue;
    }

    // Envases / Insumos (e.g. ENVASE IFCO) excluded from ABC Pareto when enabled
    if (isEnvaseRow) {
      excludedEnvasesRowsCount += 1;
      excludedEnvasesBoxes += dispatched;
      continue;
    }

    const existing = skuCatalogMap.get(skuId.toUpperCase());
    const skuKey = skuId.toUpperCase();
    let sAcc = skuAccMap.get(skuKey);
    if (!sAcc) {
      sAcc = {
        skuId: existing?.id || skuId,
        name: rawName || existing?.name || `Artículo ${skuId}`,
        dispatchedBoxes: 0,
        requestedBoxes: 0,
        stockoutCount: 0,
        demandByZone: { G1: 0, G2: 0, G3: 0, G4: 0 },
        fromStockBoxes: 0,
        fromReceptionBoxes: 0,
        family: rawFamily || undefined,
        subUvn: rawSubUvn || undefined,
        supplier: rawSupplier || undefined,
        uxc: rowUxc > 0 ? rowUxc : undefined,
        coefPallet: rowCoefPallet > 0 ? rowCoefPallet : undefined,
        estimatedCost: 0,
      };
      skuAccMap.set(skuKey, sAcc);
    } else {
      if (!sAcc.family && rawFamily) sAcc.family = rawFamily;
      if (!sAcc.subUvn && rawSubUvn) sAcc.subUvn = rawSubUvn;
      if (!sAcc.supplier && rawSupplier) sAcc.supplier = rawSupplier;
      if (!sAcc.uxc && rowUxc > 0) sAcc.uxc = rowUxc;
      if (!sAcc.coefPallet && rowCoefPallet > 0) sAcc.coefPallet = rowCoefPallet;
    }
    sAcc.dispatchedBoxes += dispatched;
    sAcc.requestedBoxes += requested;
    sAcc.stockoutCount += stockouts;
    sAcc.fromStockBoxes += fromStock;
    sAcc.fromReceptionBoxes += fromReception;
    sAcc.estimatedCost += rowEstimatedCost;
    sAcc.demandByZone[zoneId] = (sAcc.demandByZone[zoneId] || 0) + requested;
  }

  if (skuAccMap.size === 0 && excludedRowsCount === 0 && excludedEnvasesRowsCount === 0) {
    return {
      snapshot: null,
      errors:
        errors.length > 0
          ? errors
          : ['No se encontraron registros válidos en el archivo mensual.'],
    };
  }

  // Deposit-wide totals include local 6252 & envases; ABC Pareto uses abcTotalDispatchedBoxes
  const totalDispatchedBoxes = depositTotalDispatched;
  const totalRequestedBoxes = depositTotalRequested;
  const totalStockouts = depositTotalStockouts;
  const abcTotalDispatchedBoxes = Array.from(skuAccMap.values()).reduce(
    (sum, s) => sum + s.dispatchedBoxes,
    0
  );

  // Pareto ABC sorting by dispatched volume descending
  const sortedSkus = Array.from(skuAccMap.values()).sort(
    (a, b) => b.dispatchedBoxes - a.dispatchedBoxes
  );
  const aCut = Math.max(40, Math.min(95, options.aThresholdPct));
  const bCut = Math.max(aCut + 2, Math.min(99, options.bThresholdPct));

  let runningBoxes = 0;
  const skuRecords: MonthlySkuRecord[] = sortedSkus.map((item) => {
    const prevCumPct =
      abcTotalDispatchedBoxes > 0 ? (runningBoxes / abcTotalDispatchedBoxes) * 100 : 0;
    runningBoxes += item.dispatchedBoxes;
    const sharePct =
      abcTotalDispatchedBoxes > 0
        ? Number(((item.dispatchedBoxes / abcTotalDispatchedBoxes) * 100).toFixed(2))
        : 0;
    const cumulativePct =
      abcTotalDispatchedBoxes > 0
        ? Number(((runningBoxes / abcTotalDispatchedBoxes) * 100).toFixed(2))
        : 100;

    let suggestedAbc: AbcClass = 'C';
    if (prevCumPct < aCut) suggestedAbc = 'A';
    else if (prevCumPct < bCut) suggestedAbc = 'B';

    const existing = skuCatalogMap.get(item.skuId.toUpperCase());
    const previousAbc: AbcClass = existing?.abc || 'C';

    const prevMonthRec = prevSkuMap.get(item.skuId.toUpperCase());
    const baselineBoxes = prevMonthRec
      ? prevMonthRec.dispatchedBoxes
      : existing?.monthlyAvgBoxes || 0;

    let trendPct: number | null = null;
    let trendDirection: MonthlySkuRecord['trendDirection'] = 'new';
    if (baselineBoxes > 0) {
      trendPct = Number((((item.dispatchedBoxes - baselineBoxes) / baselineBoxes) * 100).toFixed(1));
      if (trendPct >= 10) trendDirection = 'up';
      else if (trendPct <= -10) trendDirection = 'down';
      else trendDirection = 'stable';
    }

    return {
      skuId: item.skuId,
      name: item.name,
      dispatchedBoxes: item.dispatchedBoxes,
      requestedBoxes: item.requestedBoxes,
      stockoutCount: item.stockoutCount,
      sharePct,
      cumulativePct,
      suggestedAbc,
      previousAbc,
      trendPct,
      trendDirection,
      demandByZone: item.demandByZone,
      ...(isDetailedDispatch
        ? {
            fromStockBoxes: item.fromStockBoxes,
            fromReceptionBoxes: item.fromReceptionBoxes,
            family: item.family,
            subUvn: item.subUvn,
            supplier: item.supplier,
            uxc: item.uxc,
            coefPallet: item.coefPallet,
            estimatedCost:
              item.estimatedCost > 0 ? Math.round(item.estimatedCost * 100) / 100 : undefined,
          }
        : {}),
    };
  });

  // Rank critical branches (includes local 6252 for deposit statistics)
  const branchRecords: MonthlyBranchRecord[] = Array.from(branchAccMap.values())
    .map((b) => {
      const fillRatePct =
        b.requestedBoxes > 0
          ? Number(((b.dispatchedBoxes / b.requestedBoxes) * 100).toFixed(1))
          : 100;
      const unmetBoxes = Math.max(0, b.requestedBoxes - b.dispatchedBoxes);
      const criticalityScore = Math.round(
        (100 - fillRatePct) * 6 + b.stockoutCount * 4 + unmetBoxes * 0.15
      );
      return {
        ...b,
        fillRatePct,
        criticalityScore,
      };
    })
    .sort((a, b) => b.criticalityScore - a.criticalityScore || a.fillRatePct - b.fillRatePct);

  const overallFillRatePct =
    totalRequestedBoxes > 0
      ? Number(((totalDispatchedBoxes / totalRequestedBoxes) * 100).toFixed(1))
      : 100;

  return {
    snapshot: {
      id: `MES-${detectedMonth}-${Date.now()}`,
      month: detectedMonth,
      fileName: options.fileName,
      importedAtIso: new Date().toISOString(),
      totalDispatchedBoxes,
      totalRequestedBoxes,
      overallFillRatePct,
      totalStockouts,
      uniqueSkusCount: skuRecords.length,
      uniqueBranchesCount: branchRecords.length,
      abcThresholds: { aPct: aCut, bPct: bCut },
      abcApplied: false,
      skuRecords,
      branchRecords,
      zoneTotals,
      excludedBranchCodes,
      excludedRowsCount,
      excludedDispatchedBoxes,
      excludedRequestedBoxes,
      excludedStockouts,
      abcTotalDispatchedBoxes,
      sourceFormat: isDetailedDispatch ? 'despacho_detallado' : 'standard',
      ...(isDetailedDispatch
        ? {
            uniqueRoutesCount: hrIdSet.size || undefined,
            totalFromStockBoxes,
            totalFromReceptionBoxes,
            totalEstimatedCost:
              totalEstimatedCost > 0 ? Math.round(totalEstimatedCost) : undefined,
            excludedEnvasesRowsCount,
            excludedEnvasesBoxes,
          }
        : {}),
    },
    errors,
  };
}

/**
 * Parses a monthly dispatch CSV that may contain either a single month OR
 * multiple distinct months (e.g. an historical export with column fecha_despacho/mes/periodo/mmaa).
 * Automatically splits rows by detected YYYY-MM period into one snapshot per month.
 */
export function parseMonthlyDispatchCsvBatch(
  rawText: string,
  existingSkus: SkuItem[],
  branches: BranchRecord[],
  options: {
    fallbackMonth: string;
    aThresholdPct: number;
    bThresholdPct: number;
    fileName: string;
    existingSnapshots?: MonthlyDispatchSnapshot[];
    excludedBranchCodes?: string[];
    excludeEnvasesFromAbc?: boolean;
  }
): {
  snapshots: MonthlyDispatchSnapshot[];
  errors: string[];
} {
  const lines = rawText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    return {
      snapshots: [],
      errors: ['El archivo de consolidado mensual debe tener encabezados y al menos 1 fila.'],
    };
  }

  let headerLineIdx = 0;
  let delimiter = lines[0].includes(';') && !lines[0].includes(',') ? ';' : ',';
  let monthIdx = -1;

  const scanLimit = Math.min(lines.length - 1, 10);
  for (let i = 0; i < scanLimit; i++) {
    const candDelim = lines[i].includes(';') && !lines[i].includes(',') ? ';' : ',';
    const candHeaders = splitCsvLine(lines[i], candDelim).map((h) =>
      normalizeTextToken(h).replace(/\s+/g, '_')
    );
    const hasSku = MONTHLY_SKU_ALIASES.some((a) => candHeaders.includes(a));
    const hasDisp = MONTHLY_DISP_ALIASES.some((a) => candHeaders.includes(a));
    if (hasSku && hasDisp) {
      headerLineIdx = i;
      delimiter = candDelim;
      for (const a of MONTHLY_MONTH_ALIASES) {
        const idx = candHeaders.indexOf(a);
        if (idx !== -1) {
          monthIdx = idx;
          break;
        }
      }
      break;
    }
  }

  // Group raw data lines by detected period when monthIdx is present
  const groupsByMonth = new Map<string, string[]>();
  const headerLine = lines[headerLineIdx];

  if (monthIdx !== -1) {
    for (let r = headerLineIdx + 1; r < lines.length; r++) {
      const cols = splitCsvLine(lines[r], delimiter);
      const parsed = cols[monthIdx] ? parseFlexibleMonthPeriod(cols[monthIdx]) : null;
      const key = parsed || options.fallbackMonth;
      const bucket = groupsByMonth.get(key) || [];
      bucket.push(lines[r]);
      groupsByMonth.set(key, bucket);
    }
  }

  // Single-month fast path
  if (groupsByMonth.size <= 1) {
    const detectedSingleMonth =
      groupsByMonth.size === 1
        ? Array.from(groupsByMonth.keys())[0]
        : options.fallbackMonth;
    const prevSnap =
      (options.existingSnapshots || [])
        .filter((s) => s.month < detectedSingleMonth)
        .sort((a, b) => b.month.localeCompare(a.month))[0] || null;
    const { snapshot, errors } = parseMonthlyDispatchCsv(
      rawText,
      existingSkus,
      branches,
      {
        fallbackMonth: detectedSingleMonth,
        aThresholdPct: options.aThresholdPct,
        bThresholdPct: options.bThresholdPct,
        fileName: options.fileName,
        previousSnapshot: prevSnap,
        excludedBranchCodes: options.excludedBranchCodes,
        excludeEnvasesFromAbc: options.excludeEnvasesFromAbc,
      }
    );
    return {
      snapshots: snapshot ? [snapshot] : [],
      errors,
    };
  }

  // Multi-month CSV split path (chronological order)
  const sortedMonths = Array.from(groupsByMonth.keys()).sort((a, b) =>
    a.localeCompare(b)
  );
  const snapshots: MonthlyDispatchSnapshot[] = [];
  const allErrors: string[] = [];

  for (const monthIso of sortedMonths) {
    const chunkLines = groupsByMonth.get(monthIso) || [];
    const chunkText = [headerLine, ...chunkLines].join('\n');
    const prevPool = [...(options.existingSnapshots || []), ...snapshots];
    const prevSnap =
      prevPool
        .filter((s) => s.month < monthIso)
        .sort((a, b) => b.month.localeCompare(a.month))[0] || null;

    const { snapshot, errors } = parseMonthlyDispatchCsv(
      chunkText,
      existingSkus,
      branches,
      {
        fallbackMonth: monthIso,
        aThresholdPct: options.aThresholdPct,
        bThresholdPct: options.bThresholdPct,
        fileName: options.fileName,
        previousSnapshot: prevSnap,
        excludedBranchCodes: options.excludedBranchCodes,
        excludeEnvasesFromAbc: options.excludeEnvasesFromAbc,
      }
    );

    if (snapshot) {
      snapshots.push({
        ...snapshot,
        id: `MES-${monthIso}-${Date.now()}-${snapshots.length}`,
      });
    }
    if (errors.length > 0) {
      allErrors.push(...errors.slice(0, 5).map((e) => `[${monthIso}] ${e}`));
    }
  }

  return { snapshots, errors: allErrors };
}

export function exportMonthlyAbcReconfigCsv(snapshot: MonthlyDispatchSnapshot) {
  const headers = [
    'Mes',
    'Codigo_Interno',
    'Producto',
    'Bultos_Despachados',
    'Bultos_Pedidos',
    'Participacion_%',
    'Acumulado_Pareto_%',
    'ABC_Anterior',
    'ABC_Nuevo_Sugerido',
    'Cambio_ABC',
    'Tendencia_%',
    'Quiebres',
  ];

  const escapeCsv = (val: string | number): string => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes(';')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = snapshot.skuRecords.map((r) => [
    snapshot.month,
    r.skuId,
    r.name,
    r.dispatchedBoxes,
    r.requestedBoxes,
    r.sharePct,
    r.cumulativePct,
    r.previousAbc,
    r.suggestedAbc,
    r.previousAbc === r.suggestedAbc ? 'Igual' : `${r.previousAbc}->${r.suggestedAbc}`,
    r.trendPct !== null ? `${r.trendPct}%` : 'Nuevo',
    r.stockoutCount,
  ]);

  const csvContent =
    '\uFEFF' + [headers, ...rows].map((r) => r.map(escapeCsv).join(',')).join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', `reconfiguracion_abc_${snapshot.month}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function parseDimensionCm(raw?: string): number | undefined {
  if (!raw) return undefined;
  const clean = raw.replace(/\u00A0/g, ' ').trim().toLowerCase();
  if (!clean) return undefined;
  const match = /(-?\d+(?:[.,]\d+)?)/.exec(clean);
  if (!match) return undefined;
  let val = Number(match[1].replace(',', '.'));
  if (!Number.isFinite(val) || val <= 0) return undefined;
  if (clean.includes('mm')) val = val / 10;
  else if (clean.includes(' m') && !clean.includes('cm') && !clean.includes('mm')) val = val * 100;
  return Math.round(val * 10) / 10;
}

function parseWeightGrams(raw?: string): number | undefined {
  if (!raw) return undefined;
  const clean = raw.replace(/\u00A0/g, ' ').trim().toLowerCase();
  if (!clean) return undefined;
  const match = /(-?\d+(?:[.,]\d+)?)/.exec(clean);
  if (!match) return undefined;
  let val = Number(match[1].replace(',', '.'));
  if (!Number.isFinite(val) || val <= 0) return undefined;
  if (clean.includes('kg')) val = val * 1000;
  return Math.round(val);
}

export function parseLogisticsDataCsv(rawText: string): {
  rows: LogisticsDataRecord[];
  errors: string[];
  stats: LogisticsImportStats;
} {
  const emptyStats: LogisticsImportStats = {
    totalRows: 0,
    uniqueSkus: 0,
    duplicatesMerged: 0,
    withDimensions: 0,
  };

  const lines = rawText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    return {
      rows: [],
      errors: ['El archivo de datos logísticos debe contener encabezados y al menos 1 artículo.'],
      stats: emptyStats,
    };
  }

  const detectDelim = (line: string) =>
    line.includes(';') && !line.includes(',')
      ? ';'
      : line.includes('\t') && !line.includes(',')
        ? '\t'
        : ',';

  const ART_ALIASES = ['articulo', 'art', 'codigo_interno', 'cod_interno', 'sku', 'codigo', 'id_sku'];
  const NAME_ALIASES = ['descripcion', 'nombre', 'producto'];
  const UXC_ALIASES = ['uxc', 'unidades_por_caja', 'unidades_caja'];
  const LAYER_ALIASES = ['bulto_por_camada', 'bultos_por_camada', 'bultos_camada', 'camada', 'base'];
  const LAYERS_PER_PALLET_ALIASES = ['camada_por_pallet', 'camadas_por_pallet', 'camadas_pallet', 'altura_camadas'];
  const COEF_ALIASES = ['coef_de_pal', 'coef_pal', 'coeficiente_paletizacion', 'bultos_por_pallet', 'bultos_pallet', 'pallet'];
  const HEIGHT_ALIASES = ['altura_bulto', 'alto_bulto', 'altura', 'alto'];
  const WIDTH_ALIASES = ['ancho_bulto', 'ancho'];
  const LENGTH_ALIASES = ['largo_bulto', 'largo', 'profundidad'];
  const WEIGHT_ALIASES = ['peso_bulto', 'peso'];

  let delimiter = detectDelim(lines[0]);
  let headerRowIdx = -1;
  let headers: string[] = [];
  const scanLimit = Math.min(lines.length - 1, 15);

  for (let i = 0; i < scanLimit; i++) {
    const candidateDelim = detectDelim(lines[i]);
    const candidateHeaders = splitCsvLine(lines[i], candidateDelim).map(normalizeHeaderKey);
    const hasArt = ART_ALIASES.some((a) => candidateHeaders.includes(a));
    const hasPalletCol =
      LAYER_ALIASES.some((a) => candidateHeaders.includes(a)) ||
      COEF_ALIASES.some((a) => candidateHeaders.includes(a));
    if (hasArt && hasPalletCol) {
      headerRowIdx = i;
      delimiter = candidateDelim;
      headers = candidateHeaders;
      break;
    }
  }

  if (headerRowIdx === -1) {
    return {
      rows: [],
      errors: [
        'No se reconocieron encabezados de Datos Logísticos (se esperan "Articulo", "UXC", "Bulto por Camada", "Camada por Pallet", "Coef. de Pal.").',
      ],
      stats: emptyStats,
    };
  }

  const findCol = (aliases: string[]) => {
    for (const a of aliases) {
      const idx = headers.indexOf(a);
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const artIdx = findCol(ART_ALIASES);
  const nameIdx = findCol(NAME_ALIASES);
  const uxcIdx = findCol(UXC_ALIASES);
  const layerIdx = findCol(LAYER_ALIASES);
  const layersPerPalletIdx = findCol(LAYERS_PER_PALLET_ALIASES);
  const coefIdx = findCol(COEF_ALIASES);
  const heightIdx = findCol(HEIGHT_ALIASES);
  const widthIdx = findCol(WIDTH_ALIASES);
  const lengthIdx = findCol(LENGTH_ALIASES);
  const weightIdx = findCol(WEIGHT_ALIASES);

  const errors: string[] = [];
  const map = new Map<string, LogisticsDataRecord>();
  let totalRows = 0;
  let duplicatesMerged = 0;
  const nowIso = new Date().toISOString();

  const scoreCompleteness = (rec: LogisticsDataRecord) => {
    let score = 0;
    if (rec.unitsPerBox > 1) score += 2;
    if (rec.boxHeightCm) score += 1;
    if (rec.boxWidthCm) score += 1;
    if (rec.boxLengthCm) score += 1;
    if (rec.boxWeightGrams) score += 1;
    return score;
  };

  for (let r = headerRowIdx + 1; r < lines.length; r++) {
    const cols = splitCsvLine(lines[r], delimiter);
    const rawArt = (cols[artIdx] || '').replace(/\u00A0/g, ' ').trim();
    if (!rawArt) {
      continue;
    }

    let skuId = rawArt;
    let parsedName: string | undefined;
    const splitMatch = /^([A-Za-z0-9._-]+)\s*-\s*(.+)$/.exec(rawArt);
    if (splitMatch) {
      skuId = splitMatch[1].trim();
      parsedName = splitMatch[2].replace(/\s+/g, ' ').trim();
    }
    if (!parsedName && nameIdx !== -1 && cols[nameIdx]) {
      parsedName = cols[nameIdx].replace(/\u00A0/g, ' ').replace(/\s+/g, ' ').trim();
    }

    const parsePosInt = (idx: number): number => {
      if (idx === -1 || !cols[idx]) return 0;
      const n = Number(cols[idx].replace(',', '.').trim());
      return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
    };

    const uxc = Math.max(1, parsePosInt(uxcIdx));
    let boxesPerLayer = parsePosInt(layerIdx);
    let layersPerPallet = parsePosInt(layersPerPalletIdx);
    let boxesPerPallet = parsePosInt(coefIdx);

    if (boxesPerPallet === 0 && boxesPerLayer > 0 && layersPerPallet > 0) {
      boxesPerPallet = boxesPerLayer * layersPerPallet;
    }
    if (boxesPerLayer === 0 && boxesPerPallet > 0 && layersPerPallet > 0) {
      boxesPerLayer = Math.max(1, Math.round(boxesPerPallet / layersPerPallet));
    }
    if (layersPerPallet === 0 && boxesPerPallet > 0 && boxesPerLayer > 0) {
      layersPerPallet = Math.max(1, Math.round(boxesPerPallet / boxesPerLayer));
    }

    if (boxesPerPallet <= 0 || boxesPerLayer <= 0 || layersPerPallet <= 0) {
      errors.push(`Fila ${r + 1} (${skuId}): sin datos válidos de paletización, omitida.`);
      continue;
    }

    totalRows += 1;

    const record: LogisticsDataRecord = {
      skuId,
      name: parsedName,
      unitsPerBox: uxc,
      boxesPerLayer,
      layersPerPallet,
      boxesPerPallet,
      boxHeightCm: heightIdx !== -1 ? parseDimensionCm(cols[heightIdx]) : undefined,
      boxWidthCm: widthIdx !== -1 ? parseDimensionCm(cols[widthIdx]) : undefined,
      boxLengthCm: lengthIdx !== -1 ? parseDimensionCm(cols[lengthIdx]) : undefined,
      boxWeightGrams: weightIdx !== -1 ? parseWeightGrams(cols[weightIdx]) : undefined,
      updatedAtIso: nowIso,
    };

    const key = skuId.toUpperCase();
    const existing = map.get(key);
    if (!existing) {
      map.set(key, record);
    } else {
      duplicatesMerged += 1;
      if (scoreCompleteness(record) > scoreCompleteness(existing)) {
        map.set(key, {
          ...record,
          boxHeightCm: record.boxHeightCm ?? existing.boxHeightCm,
          boxWidthCm: record.boxWidthCm ?? existing.boxWidthCm,
          boxLengthCm: record.boxLengthCm ?? existing.boxLengthCm,
          boxWeightGrams: record.boxWeightGrams ?? existing.boxWeightGrams,
        });
      }
    }
  }

  const rows = Array.from(map.values()).sort((a, b) => a.skuId.localeCompare(b.skuId));
  const withDimensions = rows.filter(
    (r) =>
      r.boxHeightCm !== undefined ||
      r.boxWidthCm !== undefined ||
      r.boxLengthCm !== undefined ||
      r.boxWeightGrams !== undefined
  ).length;

  return {
    rows,
    errors,
    stats: {
      totalRows,
      uniqueSkus: rows.length,
      duplicatesMerged,
      withDimensions,
    },
  };
}

export function exportLogisticsDataCsv(records: LogisticsDataRecord[]) {
  const banner = ['Datos_logisticos', '', '', '', '', '', '', '', ''];
  const headers = [
    'Articulo',
    'UXC',
    'Bulto por Camada',
    'Camada por Pallet',
    'Coef. de Pal.',
    'Altura Bulto',
    'Ancho Bulto',
    'Largo Bulto',
    'Peso Bulto',
  ];

  const escapeCsv = (val: string | number): string => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes(';')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const sorted = [...records].sort((a, b) => a.skuId.localeCompare(b.skuId));
  const rows = sorted.map((r) => [
    r.name ? `${r.skuId} - ${r.name}` : r.skuId,
    r.unitsPerBox,
    r.boxesPerLayer,
    r.layersPerPallet,
    r.boxesPerPallet,
    r.boxHeightCm !== undefined ? `${r.boxHeightCm.toFixed(1)} cm` : '',
    r.boxWidthCm !== undefined ? `${r.boxWidthCm.toFixed(1)} cm` : '',
    r.boxLengthCm !== undefined ? `${r.boxLengthCm.toFixed(1)} cm` : '',
    r.boxWeightGrams !== undefined ? `${Math.round(r.boxWeightGrams)} g` : '',
  ]);

  const csvContent =
    '\uFEFF' + [banner, headers, ...rows].map((r) => r.map(escapeCsv).join(',')).join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', `Datos_logisticos_${sorted.length}_articulos.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function downloadLogisticsTemplateCsv() {
  exportLogisticsDataCsv([
    {
      skuId: '100641',
      name: 'SARDINAS PUGLISI ACEIT 170Grs',
      unitsPerBox: 24,
      boxesPerLayer: 10,
      layersPerPallet: 8,
      boxesPerPallet: 80,
      boxHeightCm: 16,
      boxWidthCm: 16,
      boxLengthCm: 26,
      boxWeightGrams: 4750,
    },
    {
      skuId: '120846',
      name: 'ATUN PUGLISI S/S NATUR 170Grs',
      unitsPerBox: 24,
      boxesPerLayer: 11,
      layersPerPallet: 5,
      boxesPerPallet: 55,
      boxHeightCm: 17,
      boxWidthCm: 26,
      boxLengthCm: 35,
      boxWeightGrams: 10300,
    },
  ]);
}
