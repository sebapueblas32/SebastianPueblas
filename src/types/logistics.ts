export type AbcClass = 'A' | 'B' | 'C';

export type ColdZone =
  | 'Cámara 0-2°C (Cárnicos)'
  | 'Cámara 2-4°C (Lácteos/Fiambres)'
  | 'Antecámara 4-6°C (Pastas/Bebidas)';

export type PromoType =
  | 'Ninguna'
  | 'Folleto Semanal'
  | 'Oferta 2x1'
  | 'Liquidación FEFO';

export type ReplenishmentStatus = 'Pendiente' | 'En Proceso' | 'Completado';

export type UrgencyLevel = 'Crítico' | 'Alto' | 'Medio' | 'Cubierto';

export type WeekDay = 'Lun' | 'Mar' | 'Mié' | 'Jue' | 'Vie' | 'Sáb' | 'Dom';

export type ZoneKey = 'bahia' | 'comodoro' | 'valle' | 'zona';

export interface BranchGroup {
  id: string;
  zoneKey?: ZoneKey;
  code: string;
  name: string;
  regionLabel: string;
  branchCount: number;
  pickingStartTime: string; // HH:MM
  cutoffTime: string; // HH:MM
  leadTimeMinutes: number;
  dockGate: string;
  criticalityFactor: number;
  active: boolean;
}

export interface BranchRecord {
  id: string;
  code: string;
  name: string;
  locality: string;
  zoneId: string; // 'G1' (bahia) | 'G2' (comodoro) | 'G3' (valle) | 'G4' (zona)
  days: WeekDay[];
  active: boolean;
}

export interface SlotStockEntry {
  slot: string;
  role: 'picking' | 'reserve';
  qty: number;
  availableQty: number;
  reservedPurchaseQty: number;
}

export interface SkuItem {
  id: string;
  name: string;
  category: string;
  abc: AbcClass;
  zone: ColdZone;
  aisle: string;
  pickingSlot: string;
  reserveSlot: string;
  stockPicking: number;
  pickingCapacity: number;
  stockReserve: number;
  boxesPerPallet: number;
  boxesPerLayer: number;
  layersPerPallet?: number;
  unitsPerBox?: number;
  boxHeightCm?: number;
  boxWidthCm?: number;
  boxLengthCm?: number;
  boxWeightGrams?: number;
  hasLogisticsData?: boolean;
  promo: PromoType;
  promoMultiplier: number;
  daysToExpiry: number;
  activeToday: boolean;
  demandByGroup: Record<string, number>;
  status: ReplenishmentStatus;
  assignedForklift: string | null;
  monthlyAvgBoxes: number;
  oldestOrderAgeDays?: number;
  oldestOrderDate?: string;
  openOrdersCount?: number;
  stockPositions?: SlotStockEntry[];
}

export interface EngineWeights {
  stockoutWeight: number;
  windowWeight: number;
  orderAgeWeight: number;
  abcWeight: number;
  promoWeight: number;
  fefoWeight: number;
  safetyBufferPct: number;
  roundToLayer: boolean;
  congestionWindowAvoidance: boolean;
}

export interface ScoreBreakdown {
  stockout: number;
  window: number;
  orderAge: number;
  abc: number;
  promo: number;
  fefo: number;
}

export type ReplenishmentDropMode =
  | 'full_pallet'
  | 'full_plus_partial'
  | 'partial'
  | 'none';

export interface PrioritizedTask {
  sku: SkuItem;
  totalBaseDemand: number;
  totalAdjustedDemand: number;
  totalDemandWithBuffer: number;
  netDeficit: number;
  recommendedQty: number;
  recommendedPallets: number;
  recommendedLayers: number;
  fullPalletDrop: boolean;
  dropMode: ReplenishmentDropMode;
  palletBoxes: number;
  fullPalletsCount: number;
  remainderBoxes: number;
  palletFillPct: number;
  replenishmentPolicyLabel: string;
  score: number;
  scoreBreakdown: ScoreBreakdown;
  urgency: UrgencyLevel;
  criticalGroup: BranchGroup | null;
  minutesToCriticalCutoff: number | null;
  effectiveSlackMinutes: number | null;
  operationalAdvice: string;
  congestionAlert: boolean;
  multiWaveSplit: boolean;
  fefoAlert: boolean;
  orderExpirationAlert: boolean;
  daysToOrderExpiration: number;
  reserveShortage: boolean;
  waveDemands: Array<{
    group: BranchGroup;
    demand: number;
    cumulativeDemand: number;
    coveredByCurrentStock: boolean;
  }>;
}

export type ActiveTab =
  | 'queue'
  | 'branch-readiness'
  | 'picking-order'
  | 'picking-idle'
  | 'warehouse-3d'
  | 'load-history'
  | 'monthly-abc'
  | 'waves'
  | 'zones-days'
  | 'abc-promo'
  | 'catalog'
  | 'calibration';

export type StackabilityTier = 0 | 1 | 2 | 3 | 4;

export type StackabilityOverrideMap = Record<string, StackabilityTier>;

export type DailyShiftType = 'Completo' | 'Madrugada' | 'Mañana';

export type DailyRootCause =
  | 'Sin novedad'
  | 'Reposición tardía pulmón → picking'
  | 'Faltante de stock / proveedor'
  | 'Error de inventario / slot'
  | 'Congestión en pasillo'
  | 'Demora de transporte / muelle';

export interface DailyLogEntry {
  date: string; // YYYY-MM-DD
  shift: DailyShiftType;
  ordersRequested: number;
  ordersOtif: number;
  boxesRequested: number;
  boxesDispatched: number;
  pickLinesTotal: number;
  pickingStockouts: number;
  replenishmentsDone: number;
  replenishmentsLate: number;
  wavesTotal: number;
  wavesOnTime: number;
  fefoShrinkBoxes: number;
  tempExcursions: number;
  rootCause: DailyRootCause;
  notes: string;
  source: 'manual' | 'csv' | 'seed';
}

export interface DailyLogComputed {
  entry: DailyLogEntry;
  otifPct: number;
  fillRatePct: number;
  pickingStockoutRatePct: number;
  waveOnTimePct: number;
  lateReplenishmentPct: number;
  shrinkRatePct: number;
  meetsAllCoreTargets: boolean;
}

export interface DailyKpiTargets {
  otifTargetPct: number;
  fillRateTargetPct: number;
  maxPickingStockoutPct: number;
  waveOnTimeTargetPct: number;
  maxTempExcursions: number;
}

export interface StockSnapshotRow {
  skuId: string;
  name?: string;
  category?: string;
  zone?: ColdZone;
  aisle?: string;
  pickingSlot?: string;
  reserveSlot?: string;
  stockPicking: number;
  stockReserve: number;
  pickingCapacity?: number;
  unitsPerBox?: number;
  daysToExpiry?: number;
  activeToday?: boolean;
  stockPositions?: SlotStockEntry[];
}

export interface PreparedDispatchSlot {
  slotId: string;
  uc: string;
  branchCode: string;
}

export interface StorageBufferUcItem {
  skuId: string;
  skuName: string;
  qty: number;
}

export interface StorageBufferUc {
  id: string;
  uc: string;
  skuId: string;
  skuName: string;
  totalQty: number;
  items: StorageBufferUcItem[];
  locationLabel: string;
  sectorLabel?: string;
  calleLabel?: string;
  positionLabel?: string;
  stockType: string;
  createdDateIso?: string;
  createdDateRaw?: string;
  hasCreationDate: boolean;
  ageDays: number;
  isOverdue: boolean; // ageDays > 4
  daysToExpiry?: number;
}

export interface StorageBufferSummary {
  totalUcs: number;
  totalBoxes: number;
  overdueUcs: StorageBufferUc[];
  overdueCount: number;
  oldestUc: StorageBufferUc | null;
  hasAlarm: boolean;
  alarmThresholdDays: number;
  skuIds: string[];
  overdueSkuIds: string[];
}

export interface StockSnapshotParseStats {
  totalDataRows: number;
  includedRows: number;
  discardedRows: number;
  discardedByType: Record<string, number>;
  unifiedPositionsCount: number;
  preparedDispatchSlotsCount?: number;
  storageBufferUcsCount?: number;
  storageBufferOverdueCount?: number;
  storageBufferOldestAgeDays?: number;
}

export interface AggregatedOrderRow {
  skuId: string;
  name?: string;
  unitsPerBox?: number;
  totalQuantity: number;
  demandByGroup: Record<string, number>;
  hasExplicitGroups: boolean;
  oldestOrderAgeDays: number;
  oldestOrderDate?: string;
  orderCount: number;
}

export interface OrdersParseStats {
  rawRows: number;
  uniqueSkus: number;
  totalBoxes: number;
  nearExpirationSkus: number; // >= 8 days (of 10)
  expiredSkus: number; // >= 10 days
  detectedFormat?: 'reporte_pedidos' | 'erp_orders' | 'standard';
  qtyScaleFactor?: 1 | 1000;
  oldestOrderDate?: string;
  newestOrderDate?: string;
  fullyDeliveredRows?: number;
}

export interface LogisticsDataRecord {
  skuId: string;
  name?: string;
  unitsPerBox: number; // UXC
  boxesPerLayer: number; // Bulto por Camada
  layersPerPallet: number; // Camada por Pallet
  boxesPerPallet: number; // Coef. de Pal.
  boxHeightCm?: number; // Altura Bulto (cm)
  boxWidthCm?: number; // Ancho Bulto (cm)
  boxLengthCm?: number; // Largo Bulto (cm)
  boxWeightGrams?: number; // Peso Bulto (g)
  updatedAtIso?: string;
}

export interface LogisticsConflictResolutionSummary {
  addedCount: number;
  updatedCount: number;
  mixedCount: number;
  keptCurrentCount: number;
  unchangedCount: number;
  totalConflictsResolved: number;
}

export interface LogisticsImportStats {
  totalRows: number;
  uniqueSkus: number;
  duplicatesMerged: number;
  withDimensions: number;
  resolution?: LogisticsConflictResolutionSummary;
}

export interface MissingLogisticsPromptItem {
  skuId: string;
  name: string;
  unitsPerBox?: number;
  abc?: AbcClass;
  sourceLabel?: string;
}

export type WarehouseZoneRole = 'picking' | 'storage';

export interface WarehouseSlotSpec {
  id: string; // e.g. '1-05-N2', '0-27-N1', 'PAN-01-N1'
  aisle: number | 'PAN'; // 0..5 or 'PAN'
  position: number; // 1..48 (C1-5), 0..76 (C0), 1..31 (PAN)
  side: 'impar' | 'par';
  level: number; // 1..5 (6 on aisle 1 odd; 1 on C0 & PAN)
  role: WarehouseZoneRole;
  isExceptionLevel6?: boolean;
}

export interface OrderLineSnapshot {
  orderKey: string; // nro_pedido if present, else synthetic SKU+date key
  orderRef: string;
  skuId: string;
  qty: number;
  ageDays: number;
  branchCode?: string;
  skuName?: string;
  orderDateIso?: string;
}

export interface StockSnapshotMemoryItem {
  skuId: string;
  name?: string;
  stockPicking: number;
  stockReserve: number;
}

export interface LoadDiagnosticAdvice {
  severity: 'critical' | 'warning' | 'ok';
  headline: string;
  criticalPoints: string[];
  advice: string;
}

export interface OrdersLoadDiff {
  hasPrevious: boolean;
  fulfilledOrdersCount: number;
  fulfilledBoxes: number;
  fulfilledOrderRefs: string[];
  newOrdersCount: number;
  newBoxes: number;
  persistingOrdersCount: number;
  fulfillmentRatePct: number | null;
  fulfilledSkuIds?: string[];
  newOrderSkuIds?: string[];
  persistingSkuIds?: string[];
}

export interface StockLoadDiff {
  hasPrevious: boolean;
  skusCompared: number;
  totalPickingDelta: number;
  totalReserveDelta: number;
  newStockoutsCount: number;
  recoveredStockoutsCount: number;
  newStockoutSkuIds?: string[];
  recoveredStockoutSkuIds?: string[];
  comparedSkuIds?: string[];
  topChanges: Array<{
    skuId: string;
    name: string;
    pickingDelta: number;
    reserveDelta: number;
  }>;
}

export interface FileLoadHistoryEntry {
  id: string;
  timestampIso: string;
  fileType: 'stock' | 'pedidos' | 'catalogo' | 'backoffice' | 'mensual' | 'logistica';
  fileName: string;
  recordSummary: string;
  diagnostic: LoadDiagnosticAdvice;
  ordersDiff?: OrdersLoadDiff;
  stockDiff?: StockLoadDiff;
}

export interface MonthlySkuRecord {
  skuId: string;
  name: string;
  dispatchedBoxes: number;
  requestedBoxes: number;
  stockoutCount: number;
  sharePct: number;
  cumulativePct: number;
  suggestedAbc: AbcClass;
  previousAbc: AbcClass;
  trendPct: number | null;
  trendDirection: 'up' | 'stable' | 'down' | 'new';
  demandByZone: Record<string, number>;
  fromStockBoxes?: number;
  fromReceptionBoxes?: number;
  family?: string;
  subUvn?: string;
  supplier?: string;
  uxc?: number;
  coefPallet?: number;
  estimatedCost?: number;
}

export interface MonthlyBranchRecord {
  branchCode: string;
  branchName: string;
  zoneId: string;
  zoneName: string;
  dispatchedBoxes: number;
  requestedBoxes: number;
  fillRatePct: number;
  stockoutCount: number;
  criticalityScore: number;
  excludedFromAbc?: boolean;
}

export interface MonthlyDispatchSnapshot {
  id: string;
  month: string; // YYYY-MM
  fileName: string;
  importedAtIso: string;
  totalDispatchedBoxes: number;
  totalRequestedBoxes: number;
  overallFillRatePct: number;
  totalStockouts: number;
  uniqueSkusCount: number;
  uniqueBranchesCount: number;
  abcThresholds: { aPct: number; bPct: number };
  abcApplied: boolean;
  skuRecords: MonthlySkuRecord[];
  branchRecords: MonthlyBranchRecord[];
  zoneTotals: Record<
    string,
    { dispatched: number; requested: number; stockouts: number }
  >;
  excludedBranchCodes?: string[];
  excludedRowsCount?: number;
  excludedDispatchedBoxes?: number;
  excludedRequestedBoxes?: number;
  excludedStockouts?: number;
  abcTotalDispatchedBoxes?: number;
  sourceFormat?: 'despacho_detallado' | 'standard';
  uniqueRoutesCount?: number;
  totalFromStockBoxes?: number;
  totalFromReceptionBoxes?: number;
  totalEstimatedCost?: number;
  excludedEnvasesRowsCount?: number;
  excludedEnvasesBoxes?: number;
}

export interface PreparedBranchSlotDelta {
  slot: string;
  deductedQty: number;
  deductedAvailableQty: number;
}

export interface PreparedBranchSkuDeduction {
  skuId: string;
  skuName: string;
  requestedBoxes: number;
  deductedPickingBoxes: number;
  shortfallBoxes: number;
  previousStockPicking: number;
  newStockPicking: number;
  slotDeltas: PreparedBranchSlotDelta[];
  demandDeltasByGroup: Record<string, number>;
  removedOrderLinesCount: number;
  previousStatus: ReplenishmentStatus;
}

export interface PreparedBranchRecord {
  id: string;
  branchKey: string;
  branchCode: string;
  branchName: string;
  locality: string;
  zoneId: string;
  zoneName: string;
  preparedAtIso: string;
  wasCompleteInPicking: boolean;
  totalRequestedBoxes: number;
  totalDeductedPickingBoxes: number;
  totalShortfallBoxes: number;
  skuCount: number;
  deductions: PreparedBranchSkuDeduction[];
  removedOrderLines: OrderLineSnapshot[];
}

export type DeleteOrderReason =
  | 'Sin stock / Faltante'
  | 'Cancelado por sucursal'
  | 'Error de pedido / Duplicado'
  | 'Otro motivo';

export interface DeletedOrderRecord {
  id: string;
  deletedAtIso: string;
  skuId: string;
  skuName: string;
  scope: 'branch' | 'all';
  branchKey?: string;
  branchCode?: string;
  branchName?: string;
  reason: DeleteOrderReason;
  customNote?: string;
  removedBoxes: number;
  removedOrderLines: OrderLineSnapshot[];
  demandDeltasByGroup: Record<string, number>;
  previousOpenOrdersCount: number;
  previousOldestOrderAgeDays?: number;
  previousOldestOrderDate?: string;
}
