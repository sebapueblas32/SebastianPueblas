import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Box, CheckCircle2, X } from 'lucide-react';
import {
  ActiveTab,
  AggregatedOrderRow,
  BranchGroup,
  BranchRecord,
  DeletedOrderRecord,
  EngineWeights,
  FileLoadHistoryEntry,
  LogisticsDataRecord,
  LogisticsImportStats,
  MissingLogisticsPromptItem,
  MonthlyDispatchSnapshot,
  OrderLineSnapshot,
  OrdersParseStats,
  PreparedBranchRecord,
  PreparedDispatchSlot,
  ReplenishmentStatus,
  SkuItem,
  StackabilityOverrideMap,
  StackabilityTier,
  StockSnapshotMemoryItem,
  StockSnapshotParseStats,
  StockSnapshotRow,
  StorageBufferUc,
  WeekDay,
} from './types/logistics';
import {
  DEFAULT_BRANCH_GROUPS,
  DEFAULT_ENGINE_WEIGHTS,
  FORKLIFT_UNITS,
  generateInitialBranches,
  generateMonthlyCatalog,
  getTodayWeekDay,
  syncBranchGroupsWithBranches,
} from './data/warehouseSeed';
import {
  computePrioritizedTasks,
  formatMinutesToTime,
} from './engine/prioritizationEngine';
import {
  analyzeCatalogDiagnostic,
  analyzeMonthlyDispatchDiagnostic,
  analyzeOrdersDiagnostic,
  analyzeStockSnapshotDiagnostic,
  computeOrdersDiff,
  computeStockDiff,
} from './engine/fileDiagnostics';
import {
  exportLogisticsDataCsv,
  exportPrioritizedPlanCsv,
  isBufferEnvasesLocation,
  summarizeStorageBufferUcs,
} from './utils/csvHelper';
import { downloadStandaloneHtmlFile } from './utils/htmlExporter';
import { Sidebar } from './components/Sidebar';
import { HeaderBar } from './components/HeaderBar';
import { KpiStrip } from './components/KpiStrip';
import { ReplenishmentQueue } from './components/ReplenishmentQueue';
import { SkuInspectorDrawer } from './components/SkuInspectorDrawer';
import { BranchGroupsView } from './components/BranchGroupsView';
import { AbcPromoView } from './components/AbcPromoView';
import { CatalogView } from './components/CatalogView';
import { EngineCalibrationView } from './components/EngineCalibrationView';
import { CsvImportModal, ImportModalTab } from './components/CsvImportModal';
import { ZonesAndDaysView } from './components/ZonesAndDaysView';
import { Warehouse3DView } from './components/Warehouse3DView';
import { LoadHistoryView } from './components/LoadHistoryView';
import { MonthlyConsolidationView } from './components/MonthlyConsolidationView';
import { PickingLowDemandView } from './components/PickingLowDemandView';
import { PickingOrderView } from './components/PickingOrderView';
import { BranchReadinessView } from './components/BranchReadinessView';
import { computePickingOrderAudit } from './engine/pickingStackability';
import {
  SkuDrilldownModal,
  SkuDrilldownPayload,
} from './components/SkuDrilldownModal';
import {
  isAisle1OddPickingLevel1Or2,
  parseWarehousePosition,
} from './engine/warehouseLayout';
import { computeBranchReadiness } from './engine/branchReadiness';
import {
  deleteSkuOrder,
  DeleteSkuOrderParams,
  prepareBranchFromPicking,
  undoDeletedSkuOrder,
  undoPreparedBranch,
} from './engine/branchPreparation';
import {
  formatMonthToMmaa,
  recalculateSnapshotChainTrends,
} from './engine/monthlyHistoryAnalytics';
import {
  EditPalletizationModal,
  LogisticsCsvImportModal,
  MissingPalletizationModal,
} from './components/PalletizationModals';
import { PrepareBranchModal } from './components/PrepareBranchModal';

const STORAGE_KEYS = {
  skus: 'frioflow_wms_skus_v1',
  groups: 'frioflow_wms_groups_v1',
  branches: 'frioflow_wms_branches_v4',
  legacyBranchesV3: 'frioflow_wms_branches_v3',
  legacyBranchesV1: 'frioflow_wms_branches_v1',
  operatingDay: 'frioflow_wms_operating_day_v1',
  weights: 'frioflow_wms_weights_v1',
  loadHistory: 'frioflow_wms_load_history_v1',
  lastOrdersSnapshot: 'frioflow_wms_last_orders_v1',
  lastStockSnapshot: 'frioflow_wms_last_stock_v1',
  monthlySnapshots: 'frioflow_wms_monthly_snapshots_v1',
  monthlyPromptDismissedFor: 'frioflow_wms_monthly_prompt_dismissed_v1',
  blockedSlots: 'frioflow_wms_blocked_slots_v1',
  preparedDispatchSlots: 'frioflow_wms_prepared_dispatch_slots_v1',
  storageBufferUcs: 'frioflow_wms_storage_buffer_ucs_v1',
  preparedBranches: 'frioflow_wms_prepared_branches_v1',
  deletedOrders: 'frioflow_wms_deleted_orders_v1',
  logisticsDb: 'frioflow_wms_logistics_db_v1',
  stackabilityOverrides: 'frioflow_wms_stackability_overrides_v1',
};

function isDemoSeedSku(skuId: string): boolean {
  return /^SKU-\d{4}$/i.test(skuId.trim());
}

function sanitizeSkusExcludingBufferEnvases(list: SkuItem[]): SkuItem[] {
  const result: SkuItem[] = [];
  for (const sku of list) {
    if (!sku?.id) continue;

    // If the SKU has detailed stockPositions, drop any Buffer Envases positions
    if (Array.isArray(sku.stockPositions)) {
      const hadPositions = sku.stockPositions.length > 0;
      const cleanedPositions = sku.stockPositions.filter(
        (sp) => !isBufferEnvasesLocation(sp.slot)
      );
      if (hadPositions && cleanedPositions.length === 0) {
        const openDemand = Object.values(sku.demandByGroup || {}).reduce(
          (sum, v) => sum + (v || 0),
          0
        );
        // SKU existed exclusively in Buffer Envases with no active orders -> exclude from catalog
        if (openDemand <= 0) continue;
        result.push({
          ...sku,
          aisle: 'Sin pasillo',
          pickingSlot: 'Sin asignar',
          reserveSlot: 'Sin asignar',
          stockPicking: 0,
          stockReserve: 0,
          stockPositions: [],
        });
        continue;
      }

      if (cleanedPositions.length !== sku.stockPositions.length) {
        let nextPick = 0;
        let nextRes = 0;
        let nextPickSlot = isBufferEnvasesLocation(sku.pickingSlot) ? '' : sku.pickingSlot;
        let nextResSlot = isBufferEnvasesLocation(sku.reserveSlot) ? '' : sku.reserveSlot;
        for (const sp of cleanedPositions) {
          if (sp.role === 'picking') {
            nextPick += sp.qty;
            if (!nextPickSlot || nextPickSlot === 'Sin asignar') nextPickSlot = sp.slot;
          } else {
            nextRes += sp.qty;
            if (!nextResSlot || nextResSlot === 'Sin asignar') nextResSlot = sp.slot;
          }
        }
        result.push({
          ...sku,
          aisle: isBufferEnvasesLocation(sku.aisle) ? 'Sin pasillo' : sku.aisle,
          pickingSlot: nextPickSlot || 'Sin asignar',
          reserveSlot: nextResSlot || 'Sin asignar',
          stockPicking: nextPick,
          stockReserve: nextRes,
          stockPositions: cleanedPositions,
        });
        continue;
      }
    }

    const pickIsBuf = isBufferEnvasesLocation(sku.pickingSlot);
    const resIsBuf = isBufferEnvasesLocation(sku.reserveSlot);
    const aisleIsBuf = isBufferEnvasesLocation(sku.aisle);
    if (pickIsBuf || resIsBuf || aisleIsBuf) {
      const hasOtherSlot =
        (!pickIsBuf && Boolean(sku.pickingSlot) && sku.pickingSlot !== 'Sin asignar') ||
        (!resIsBuf && Boolean(sku.reserveSlot) && sku.reserveSlot !== 'Sin asignar');
      const openDemand = Object.values(sku.demandByGroup || {}).reduce(
        (sum, v) => sum + (v || 0),
        0
      );
      if (!hasOtherSlot && openDemand <= 0) continue;
      result.push({
        ...sku,
        aisle: aisleIsBuf ? 'Sin pasillo' : sku.aisle,
        pickingSlot: pickIsBuf ? 'Sin asignar' : sku.pickingSlot,
        reserveSlot: resIsBuf ? 'Sin asignar' : sku.reserveSlot,
        stockPicking: pickIsBuf ? 0 : sku.stockPicking,
        stockReserve: resIsBuf ? 0 : sku.stockReserve,
      });
      continue;
    }

    result.push(sku);
  }
  return result;
}

function loadInitialSkus(): SkuItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.skus);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const hasRealSkus = parsed.some((s: SkuItem) => s?.id && !isDemoSeedSku(s.id));
        const base = hasRealSkus
          ? parsed.filter((s: SkuItem) => s?.id && !isDemoSeedSku(s.id))
          : parsed;
        return sanitizeSkusExcludingBufferEnvases(base);
      }
    }
  } catch {
    // Fallback to generated seed
  }
  return generateMonthlyCatalog();
}

function loadInitialGroups(): BranchGroup[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.groups);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const isLegacySeed = parsed.some(
          (g: BranchGroup) =>
            g.id === 'G1' &&
            (g.name === 'Interior & Larga Distancia' || g.code === 'OLA-1')
        );
        if (isLegacySeed) {
          return DEFAULT_BRANCH_GROUPS;
        }
        return parsed.map((g: BranchGroup) => ({ ...g, dockGate: '' }));
      }
    }
  } catch {
    // Fallback to default groups
  }
  return DEFAULT_BRANCH_GROUPS;
}

function loadInitialBranches(): BranchRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.branches);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
    const initialOfficial = generateInitialBranches();
    const legacyRaw = localStorage.getItem(STORAGE_KEYS.legacyBranchesV3);
    if (legacyRaw) {
      const legacyParsed = JSON.parse(legacyRaw);
      if (Array.isArray(legacyParsed) && legacyParsed.length > 0) {
        const officialById = new Map(initialOfficial.map((b) => [b.id, b]));
        const extras: BranchRecord[] = [];
        for (const oldBranch of legacyParsed as BranchRecord[]) {
          const official = officialById.get(oldBranch.id);
          if (official) {
            officialById.set(oldBranch.id, {
              ...official,
              active: oldBranch.active,
            });
          } else {
            extras.push(oldBranch);
          }
        }
        return [...officialById.values(), ...extras];
      }
    }
    return initialOfficial;
  } catch {
    // Fallback to official branch-zone table
  }
  return generateInitialBranches();
}

function loadInitialOperatingDay(): WeekDay | 'ALL' {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.operatingDay);
    if (raw) {
      if (raw === 'ALL' || ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].includes(raw)) {
        return raw as WeekDay | 'ALL';
      }
    }
  } catch {
    // Fallback
  }
  return getTodayWeekDay();
}

function loadInitialWeights(): EngineWeights {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.weights);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.stockoutWeight === 'number') {
        return { ...DEFAULT_ENGINE_WEIGHTS, ...parsed };
      }
    }
  } catch {
    // Fallback to default weights
  }
  return DEFAULT_ENGINE_WEIGHTS;
}

function loadJsonArray<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // Fallback
  }
  return [];
}

function loadInitialLogisticsDb(): Record<string, LogisticsDataRecord> {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.logisticsDb);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, LogisticsDataRecord>;
      }
    }
  } catch {
    // Fallback
  }
  return {};
}

function applyLogisticsToSku(sku: SkuItem, rec: LogisticsDataRecord): SkuItem {
  return {
    ...sku,
    unitsPerBox: rec.unitsPerBox,
    boxesPerLayer: rec.boxesPerLayer,
    layersPerPallet: rec.layersPerPallet,
    boxesPerPallet: rec.boxesPerPallet,
    pickingCapacity: Math.max(sku.pickingCapacity, rec.boxesPerPallet),
    boxHeightCm: rec.boxHeightCm,
    boxWidthCm: rec.boxWidthCm,
    boxLengthCm: rec.boxLengthCm,
    boxWeightGrams: rec.boxWeightGrams,
    hasLogisticsData: true,
  };
}

function getCurrentMonthIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export default function App() {
  const isStandalone3DUrl =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('solo3d') === '1';

  const [skus, setSkus] = useState<SkuItem[]>(loadInitialSkus);
  const [branchGroups, setBranchGroups] = useState<BranchGroup[]>(loadInitialGroups);
  const [branches, setBranches] = useState<BranchRecord[]>(loadInitialBranches);
  const [operatingDay, setOperatingDay] = useState<WeekDay | 'ALL'>(loadInitialOperatingDay);
  const [weights, setWeights] = useState<EngineWeights>(loadInitialWeights);
  const [loadHistory, setLoadHistory] = useState<FileLoadHistoryEntry[]>(() =>
    loadJsonArray<FileLoadHistoryEntry>(STORAGE_KEYS.loadHistory)
  );
  const [lastOrdersSnapshot, setLastOrdersSnapshot] = useState<OrderLineSnapshot[]>(() =>
    loadJsonArray<OrderLineSnapshot>(STORAGE_KEYS.lastOrdersSnapshot)
  );
  const [lastStockSnapshot, setLastStockSnapshot] = useState<StockSnapshotMemoryItem[]>(() =>
    loadJsonArray<StockSnapshotMemoryItem>(STORAGE_KEYS.lastStockSnapshot)
  );
  const [monthlySnapshots, setMonthlySnapshots] = useState<MonthlyDispatchSnapshot[]>(() =>
    loadJsonArray<MonthlyDispatchSnapshot>(STORAGE_KEYS.monthlySnapshots)
  );
  const [monthlyPromptDismissedFor, setMonthlyPromptDismissedFor] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.monthlyPromptDismissedFor) || '';
    } catch {
      return '';
    }
  });
  const [blockedSlotIds, setBlockedSlotIds] = useState<string[]>(() =>
    loadJsonArray<string>(STORAGE_KEYS.blockedSlots)
  );
  const [preparedDispatchSlots, setPreparedDispatchSlots] = useState<PreparedDispatchSlot[]>(() =>
    loadJsonArray<PreparedDispatchSlot>(STORAGE_KEYS.preparedDispatchSlots)
  );
  const [storageBufferUcs, setStorageBufferUcs] = useState<StorageBufferUc[]>(() =>
    loadJsonArray<StorageBufferUc>(STORAGE_KEYS.storageBufferUcs)
  );
  const [bufferAlarmDismissed, setBufferAlarmDismissed] = useState<boolean>(false);
  const [focusDockBufferNonce, setFocusDockBufferNonce] = useState<number>(0);
  const [preparedBranches, setPreparedBranches] = useState<PreparedBranchRecord[]>(() =>
    loadJsonArray<PreparedBranchRecord>(STORAGE_KEYS.preparedBranches)
  );
  const [deletedOrders, setDeletedOrders] = useState<DeletedOrderRecord[]>(() =>
    loadJsonArray<DeletedOrderRecord>(STORAGE_KEYS.deletedOrders)
  );
  const [prepareBranchModal, setPrepareBranchModal] = useState<{
    open: boolean;
    initialBranchKey?: string;
  }>({ open: false });
  const [logisticsDb, setLogisticsDb] =
    useState<Record<string, LogisticsDataRecord>>(loadInitialLogisticsDb);
  const [isLogisticsImportOpen, setIsLogisticsImportOpen] = useState(false);
  const [editingPalletizationSku, setEditingPalletizationSku] = useState<SkuItem | null>(null);
  const [missingLogisticsPrompt, setMissingLogisticsPrompt] = useState<{
    items: MissingLogisticsPromptItem[];
    sourceLabel: string;
  } | null>(null);
  const [latestDiagnostic, setLatestDiagnostic] = useState<FileLoadHistoryEntry | null>(null);
  const [currentTimeMinutes, setCurrentTimeMinutes] = useState<number>(3 * 60 + 45);
  const [activeTab, setActiveTab] = useState<ActiveTab>('queue');
  const [selectedSkuId, setSelectedSkuId] = useState<string | null>(null);
  const [skuDrilldown, setSkuDrilldown] = useState<SkuDrilldownPayload | null>(null);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [importModalTab, setImportModalTab] = useState<ImportModalTab>('stock');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [excludeAisle1OddN1N2, setExcludeAisle1OddN1N2] = useState<boolean>(true);
  const [stackabilityOverrides, setStackabilityOverrides] =
    useState<StackabilityOverrideMap>(() => {
      try {
        const raw = localStorage.getItem(STORAGE_KEYS.stackabilityOverrides);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object') return parsed;
        }
      } catch {
        // Ignore storage errors
      }
      return {};
    });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.skus, JSON.stringify(skus));
    } catch {
      // Ignore storage quota errors
    }
  }, [skus]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.groups, JSON.stringify(branchGroups));
    } catch {
      // Ignore
    }
  }, [branchGroups]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.branches, JSON.stringify(branches));
    } catch {
      // Ignore
    }
  }, [branches]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.operatingDay, operatingDay);
    } catch {
      // Ignore
    }
  }, [operatingDay]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.weights, JSON.stringify(weights));
    } catch {
      // Ignore
    }
  }, [weights]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.loadHistory, JSON.stringify(loadHistory.slice(0, 40)));
    } catch {
      // Ignore
    }
  }, [loadHistory]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.lastOrdersSnapshot, JSON.stringify(lastOrdersSnapshot));
    } catch {
      // Ignore
    }
  }, [lastOrdersSnapshot]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.lastStockSnapshot, JSON.stringify(lastStockSnapshot));
    } catch {
      // Ignore
    }
  }, [lastStockSnapshot]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEYS.monthlySnapshots,
        JSON.stringify(monthlySnapshots.slice(0, 36))
      );
    } catch {
      // Ignore
    }
  }, [monthlySnapshots]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEYS.monthlyPromptDismissedFor,
        monthlyPromptDismissedFor
      );
    } catch {
      // Ignore
    }
  }, [monthlyPromptDismissedFor]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.blockedSlots, JSON.stringify(blockedSlotIds));
    } catch {
      // Ignore
    }
  }, [blockedSlotIds]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEYS.preparedDispatchSlots,
        JSON.stringify(preparedDispatchSlots)
      );
    } catch {
      // Ignore
    }
  }, [preparedDispatchSlots]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEYS.storageBufferUcs,
        JSON.stringify(storageBufferUcs)
      );
    } catch {
      // Ignore
    }
  }, [storageBufferUcs]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEYS.preparedBranches,
        JSON.stringify(preparedBranches.slice(0, 60))
      );
    } catch {
      // Ignore
    }
  }, [preparedBranches]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEYS.deletedOrders,
        JSON.stringify(deletedOrders.slice(0, 100))
      );
    } catch {
      // Ignore
    }
  }, [deletedOrders]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEYS.stackabilityOverrides,
        JSON.stringify(stackabilityOverrides)
      );
    } catch {
      // Ignore
    }
  }, [stackabilityOverrides]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.logisticsDb, JSON.stringify(logisticsDb));
    } catch {
      // Ignore
    }
  }, [logisticsDb]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 4500);
    return () => clearTimeout(timer);
  }, [notice]);

  const syncedBranchGroups = useMemo(
    () => syncBranchGroupsWithBranches(branchGroups, branches, operatingDay),
    [branchGroups, branches, operatingDay]
  );

  const prioritizedTasks = useMemo(
    () => computePrioritizedTasks(skus, syncedBranchGroups, currentTimeMinutes, weights),
    [skus, syncedBranchGroups, currentTimeMinutes, weights]
  );

  const selectedTask = useMemo(() => {
    if (!selectedSkuId) return null;
    const found = prioritizedTasks.find((t) => t.sku.id === selectedSkuId);
    if (found) return found;
    const catalogSku = skus.find(
      (s) => s.id.toUpperCase() === selectedSkuId.toUpperCase()
    );
    if (!catalogSku) return null;
    const computed = computePrioritizedTasks(
      [{ ...catalogSku, activeToday: true }],
      syncedBranchGroups,
      currentTimeMinutes,
      weights
    )[0];
    return computed ? { ...computed, sku: catalogSku } : null;
  }, [prioritizedTasks, skus, selectedSkuId, syncedBranchGroups, currentTimeMinutes, weights]);

  const activeTodayCount = useMemo(
    () => skus.filter((s) => s.activeToday).length,
    [skus]
  );

  const criticalCount = useMemo(
    () =>
      prioritizedTasks.filter(
        (t) => t.urgency === 'Crítico' && t.sku.status !== 'Completado'
      ).length,
    [prioritizedTasks]
  );

  const pendingCount = useMemo(
    () =>
      prioritizedTasks.filter(
        (t) => t.netDeficit > 0 && t.sku.status !== 'Completado'
      ).length,
    [prioritizedTasks]
  );

  const pickingIdleCount = useMemo(() => {
    let count = 0;
    for (const sku of skus) {
      let hasPickingStock = false;
      if (sku.stockPositions !== undefined) {
        hasPickingStock = sku.stockPositions.some((sp) => {
          if (sp.qty <= 0) return false;
          const parsed = parseWarehousePosition(sp.slot);
          const isPicking = sp.role === 'picking' || parsed?.role === 'picking';
          if (!isPicking) return false;
          const code = parsed ? parsed.canonicalCode : sp.slot.trim().toUpperCase();
          if (excludeAisle1OddN1N2 && isAisle1OddPickingLevel1Or2(code)) {
            return false;
          }
          return true;
        });
      } else {
        const parsed = parseWarehousePosition(sku.pickingSlot || '');
        const code = parsed
          ? parsed.canonicalCode
          : (sku.pickingSlot || '').trim().toUpperCase();
        const excluded =
          excludeAisle1OddN1N2 && isAisle1OddPickingLevel1Or2(code);
        hasPickingStock =
          !excluded &&
          sku.stockPicking > 0 &&
          (Boolean(parsed && parsed.role === 'picking') ||
            (Boolean(sku.pickingSlot) &&
              sku.pickingSlot.toLowerCase() !== 'sin asignar'));
      }
      if (!hasPickingStock) continue;

      const orderedBoxes = Object.values(sku.demandByGroup || {}).reduce(
        (sum, qty) => sum + (Number(qty) || 0),
        0
      );
      if (orderedBoxes <= 10) count += 1;
    }
    return count;
  }, [skus, excludeAisle1OddN1N2]);

  const pickingOrderAudit = useMemo(
    () =>
      computePickingOrderAudit({
        skus,
        blockedSlotIds,
        overrides: stackabilityOverrides,
        excludeAisle1OddN1N2,
      }),
    [skus, blockedSlotIds, stackabilityOverrides, excludeAisle1OddN1N2]
  );

  const branchReadiness = useMemo(
    () =>
      computeBranchReadiness(
        lastOrdersSnapshot,
        skus,
        branches,
        syncedBranchGroups,
        operatingDay
      ),
    [lastOrdersSnapshot, skus, branches, syncedBranchGroups, operatingDay]
  );

  const storageBufferSummary = useMemo(
    () => summarizeStorageBufferUcs(storageBufferUcs),
    [storageBufferUcs]
  );

  const currentMonthIso = useMemo(() => getCurrentMonthIso(), []);

  const handleToggleBlockedSlot = (slotId: string) => {
    setBlockedSlotIds((prev) =>
      prev.includes(slotId)
        ? prev.filter((id) => id !== slotId)
        : [...prev, slotId]
    );
  };

  if (isStandalone3DUrl) {
    return (
      <main className="w-screen h-dvh overflow-hidden bg-slate-200">
        <Warehouse3DView
          standalone
          skus={skus}
          tasks={prioritizedTasks}
          blockedSlotIds={blockedSlotIds}
          preparedDispatchSlots={preparedDispatchSlots}
          storageBufferUcs={storageBufferUcs}
          onToggleBlockedSlot={handleToggleBlockedSlot}
        />
      </main>
    );
  }

  const handleUpdateSku = (skuId: string, patch: Partial<SkuItem>) => {
    setSkus((prev) =>
      prev.map((item) => (item.id === skuId ? { ...item, ...patch } : item))
    );
  };

  const handleUpdateSkuStatus = (skuId: string, status: ReplenishmentStatus) => {
    const task = prioritizedTasks.find((t) => t.sku.id === skuId);
    if (!task) return;

    if (status === 'Completado') {
      handleCompleteReplenishment(skuId, task.recommendedQty);
      return;
    }

    handleUpdateSku(skuId, {
      status,
      assignedForklift:
        status === 'En Proceso'
          ? task.sku.assignedForklift || FORKLIFT_UNITS[0]
          : task.sku.assignedForklift,
    });
  };

  const handleCompleteReplenishment = (skuId: string, addedBoxes: number) => {
    setSkus((prev) =>
      prev.map((item) => {
        if (item.id !== skuId) return item;
        const actualAdded = Math.min(addedBoxes, item.stockReserve);
        return {
          ...item,
          stockPicking: item.stockPicking + actualAdded,
          stockReserve: Math.max(0, item.stockReserve - actualAdded),
          status: 'Completado',
        };
      })
    );
    setNotice(`Reposición confirmada para ${skuId} (+${addedBoxes} bultos en picking).`);
  };

  const handleConfirmPrepareBranch = (branchKey: string) => {
    const branchItem = branchReadiness.allBranches.find(
      (b) => b.branchKey === branchKey
    );
    if (!branchItem) return;

    const { nextSkus, nextOrderLines, record } = prepareBranchFromPicking(
      branchItem,
      lastOrdersSnapshot,
      skus
    );
    setSkus(nextSkus);
    setLastOrdersSnapshot(nextOrderLines);
    setPreparedBranches((prev) => [record, ...prev]);

    const partialSuffix =
      record.totalShortfallBoxes > 0
        ? ` (${record.totalShortfallBoxes.toLocaleString('es-AR')} b. sin cubrir en picking)`
        : '';
    setNotice(
      `Sucursal #${record.branchCode} (${record.branchName}) preparada: -${record.totalDeductedPickingBoxes.toLocaleString(
        'es-AR'
      )} bultos descontados del sector de picking (${record.skuCount} SKUs)${partialSuffix}.`
    );
  };

  const handleUndoPreparedBranch = (recordId: string) => {
    const target = preparedBranches.find((r) => r.id === recordId);
    if (!target) return;

    const { nextSkus, nextOrderLines } = undoPreparedBranch(
      target,
      lastOrdersSnapshot,
      skus
    );
    setSkus(nextSkus);
    setLastOrdersSnapshot(nextOrderLines);
    setPreparedBranches((prev) => prev.filter((r) => r.id !== recordId));
    setNotice(
      `Preparación de Sucursal #${target.branchCode} (${target.branchName}) deshecha: +${target.totalDeductedPickingBoxes.toLocaleString(
        'es-AR'
      )} bultos restaurados en picking y pedido reabierto.`
    );
  };

  const handleDeleteSkuOrder = (
    params: DeleteSkuOrderParams
  ): DeletedOrderRecord | null => {
    const { nextSkus, nextOrderLines, record } = deleteSkuOrder(
      params,
      lastOrdersSnapshot,
      skus
    );
    setSkus(nextSkus);
    setLastOrdersSnapshot(nextOrderLines);
    setDeletedOrders((prev) => [record, ...prev]);

    const scopeLabel =
      record.scope === 'branch' && record.branchCode
        ? `Suc. #${record.branchCode}`
        : 'todas las sucursales';
    setNotice(
      `Pedido de ${record.skuId} eliminado (${scopeLabel} · -${record.removedBoxes.toLocaleString(
        'es-AR'
      )} b. · ${record.reason}).`
    );
    return record;
  };

  const handleUndoDeletedOrder = (recordId: string) => {
    const target = deletedOrders.find((r) => r.id === recordId);
    if (!target) return;

    const { nextSkus, nextOrderLines } = undoDeletedSkuOrder(
      target,
      lastOrdersSnapshot,
      skus
    );
    setSkus(nextSkus);
    setLastOrdersSnapshot(nextOrderLines);
    setDeletedOrders((prev) => prev.filter((r) => r.id !== recordId));
    setNotice(
      `Pedido de ${target.skuId} restaurado (+${target.removedBoxes.toLocaleString('es-AR')} b.).`
    );
  };

  const handleToggleActiveToday = (skuId: string) => {
    setSkus((prev) =>
      prev.map((item) =>
        item.id === skuId ? { ...item, activeToday: !item.activeToday } : item
      )
    );
  };

  const handleSaveLogisticsRecords = (
    records: LogisticsDataRecord[],
    customNotice?: string
  ) => {
    if (records.length === 0) return;

    const recordMap = new Map<string, LogisticsDataRecord>();
    for (const rec of records) {
      recordMap.set(rec.skuId.toUpperCase(), rec);
    }

    setLogisticsDb((prev) => {
      const next = { ...prev };
      for (const [key, rec] of recordMap.entries()) {
        next[key] = rec;
      }
      return next;
    });

    setSkus((prev) =>
      prev.map((sku) => {
        const rec = recordMap.get(sku.id.toUpperCase());
        return rec ? applyLogisticsToSku(sku, rec) : sku;
      })
    );

    setNotice(
      customNotice ||
        `Paletización actualizada para ${records.length} ${
          records.length === 1 ? 'artículo' : 'artículos'
        } y guardada en la base logística.`
    );
  };

  const recordHistoryEntry = (entry: FileLoadHistoryEntry) => {
    setLoadHistory((prev) => [entry, ...prev].slice(0, 40));
    setLatestDiagnostic(entry);
  };

  const handleImportLogisticsData = (
    records: LogisticsDataRecord[],
    stats: LogisticsImportStats,
    fileName: string
  ) => {
    const recordMap = new Map<string, LogisticsDataRecord>();
    for (const rec of records) {
      recordMap.set(rec.skuId.toUpperCase(), rec);
    }

    const catalogMatchCount = skus.filter((s) =>
      recordMap.has(s.id.toUpperCase())
    ).length;

    const res = stats.resolution;
    const noticeMsg =
      res && res.totalConflictsResolved > 0
        ? `Datos logísticos aplicados: ${res.addedCount} nuevos, ${res.updatedCount} actualizados${
            res.mixedCount > 0 ? ` (${res.mixedCount} combinados)` : ''
          }, ${res.keptCurrentCount} mantenidos con dato actual y ${res.unchangedCount} sin cambios.`
        : res && res.addedCount === 0 && res.unchangedCount > 0
          ? `Sin diferencias: los ${res.unchangedCount} artículos del archivo ya coinciden con los datos logísticos cargados actualmente.`
          : res && res.unchangedCount > 0
            ? `Datos logísticos cargados: ${res.addedCount} artículos nuevos guardados (${res.unchangedCount} sin cambios · ${catalogMatchCount} aplicados al catálogo actual).`
            : `Datos logísticos cargados: ${records.length} artículos guardados en la base (${catalogMatchCount} aplicados al catálogo actual).`;

    if (records.length > 0) {
      handleSaveLogisticsRecords(records, noticeMsg);
    } else {
      setNotice(noticeMsg);
    }

    setMissingLogisticsPrompt(null);

    const resolutionSummaryPart =
      res && res.totalConflictsResolved > 0
        ? ` · ${res.addedCount} nuevos, ${res.updatedCount} actualizados, ${res.keptCurrentCount} mantenidos`
        : '';

    recordHistoryEntry({
      id: `LOAD-${Date.now()}`,
      timestampIso: new Date().toISOString(),
      fileType: 'logistica',
      fileName,
      recordSummary: `${stats.uniqueSkus} artículos (${stats.totalRows} filas${resolutionSummaryPart} · ${catalogMatchCount} aplicados al catálogo)`,
      diagnostic: {
        severity: 'ok',
        headline:
          res && res.totalConflictsResolved > 0
            ? `Base de Datos Logísticos conciliada (${res.totalConflictsResolved} diferencias resueltas)`
            : `Base de Datos Logísticos actualizada (${stats.uniqueSkus} SKUs)`,
        criticalPoints: [
          ...(res && res.totalConflictsResolved > 0
            ? [
                `Conciliación: ${res.addedCount} artículos nuevos, ${res.updatedCount} actualizados${res.mixedCount > 0 ? ` (${res.mixedCount} combinados campo a campo)` : ''}, ${res.keptCurrentCount} conservando datos actuales y ${res.unchangedCount} idénticos.`,
              ]
            : []),
          `${catalogMatchCount} artículos del catálogo actual recibieron actualizaciones de paletización en esta carga.`,
          stats.duplicatesMerged > 0
            ? `${stats.duplicatesMerged} códigos duplicados en el CSV fueron unificados priorizando la presentación completa.`
            : 'Sin códigos duplicados en el archivo importado.',
        ],
        advice:
          'Clase A bajará pallet completo cuando el pedido no llegue al coeficiente; Clases B y C repondrán la cantidad exacta solicitada.',
      },
    });
  };

  const handleAddSku = (newSku: SkuItem, logisticsRecord?: LogisticsDataRecord) => {
    const skuKey = newSku.id.toUpperCase();
    const effectiveRec = logisticsRecord || logisticsDb[skuKey];
    const finalSku = effectiveRec ? applyLogisticsToSku(newSku, effectiveRec) : newSku;

    if (logisticsRecord) {
      setLogisticsDb((prev) => ({
        ...prev,
        [skuKey]: logisticsRecord,
      }));
    }

    setSkus((prev) => [finalSku, ...prev]);
    setNotice(
      `SKU ${finalSku.id} agregado al catálogo${
        effectiveRec ? ` (pallet ${effectiveRec.boxesPerPallet} bultos)` : ''
      }.`
    );
  };

  const handleUpdateGroup = (groupId: string, patch: Partial<BranchGroup>) => {
    setBranchGroups((prev) =>
      prev.map((g) => (g.id === groupId ? { ...g, ...patch } : g))
    );
  };

  const handleUpdateBranch = (branchId: string, patch: Partial<BranchRecord>) => {
    setBranches((prev) =>
      prev.map((b) => (b.id === branchId ? { ...b, ...patch } : b))
    );
  };

  const handleBulkUpdateBranches = (
    branchIds: string[],
    updater: (branch: BranchRecord) => BranchRecord
  ) => {
    const idSet = new Set(branchIds);
    setBranches((prev) => prev.map((b) => (idSet.has(b.id) ? updater(b) : b)));
    setNotice(`Se actualizaron ${branchIds.length} sucursales.`);
  };

  const handleAddBranch = (newBranch: BranchRecord) => {
    setBranches((prev) => {
      const exists = prev.some((b) => b.id.toUpperCase() === newBranch.id.toUpperCase());
      if (exists) {
        return prev.map((b) =>
          b.id.toUpperCase() === newBranch.id.toUpperCase() ? newBranch : b
        );
      }
      return [newBranch, ...prev];
    });
    setNotice(`Sucursal ${newBranch.id} (${newBranch.name}) incorporada a la red.`);
  };

  const handleImportBranches = (
    imported: BranchRecord[],
    mode: 'merge' | 'replace'
  ) => {
    if (mode === 'replace') {
      setBranches(imported);
      setNotice(`Padrón reemplazado con ${imported.length} sucursales.`);
    } else {
      setBranches((prev) => {
        const map = new Map(prev.map((b) => [b.id.toUpperCase(), b]));
        imported.forEach((item) => map.set(item.id.toUpperCase(), item));
        return Array.from(map.values());
      });
      setNotice(`Se integraron/actualizaron ${imported.length} sucursales desde CSV.`);
    }
  };

  const handleChangeWeights = (patch: Partial<EngineWeights>) => {
    setWeights((prev) => ({ ...prev, ...patch }));
  };

  const handleImportSkus = (
    imported: SkuItem[],
    mode: 'merge' | 'replace',
    fileName: string
  ) => {
    const missingMap = new Map<string, MissingLogisticsPromptItem>();
    const enrichedImported = imported.map((item) => {
      const key = item.id.toUpperCase();
      const rec = logisticsDb[key];
      if (rec) {
        return applyLogisticsToSku(item, rec);
      }
      if (!missingMap.has(key)) {
        missingMap.set(key, {
          skuId: item.id,
          name: item.name,
          unitsPerBox: item.unitsPerBox,
        });
      }
      return item;
    });

    if (mode === 'replace') {
      setSkus(enrichedImported);
      setNotice(`Se cargaron ${enrichedImported.length} SKUs desde CSV como lista operativa activa.`);
    } else {
      setSkus((prev) => {
        const map = new Map(prev.map((s) => [s.id, s]));
        enrichedImported.forEach((item) => map.set(item.id, item));
        return Array.from(map.values());
      });
      setNotice(`Se integraron ${enrichedImported.length} SKUs desde CSV al catálogo.`);
    }

    const diagnostic = analyzeCatalogDiagnostic(enrichedImported);
    recordHistoryEntry({
      id: `LOAD-${Date.now()}`,
      timestampIso: new Date().toISOString(),
      fileType: 'catalogo',
      fileName,
      recordSummary: `${enrichedImported.length} SKUs procesados (${mode === 'replace' ? 'reemplazo' : 'actualización'})`,
      diagnostic,
    });

    const missingItems = Array.from(missingMap.values());
    if (missingItems.length > 0) {
      setMissingLogisticsPrompt({
        items: missingItems,
        sourceLabel: `Catálogo · ${fileName}`,
      });
    }
    setActiveTab('queue');
  };

  const handleImportStockSnapshot = (
    rows: StockSnapshotRow[],
    stats: StockSnapshotParseStats,
    fileName: string,
    nextPreparedDispatchSlots: PreparedDispatchSlot[] = [],
    nextStorageBufferUcs: StorageBufferUc[] = []
  ) => {
    setPreparedDispatchSlots(nextPreparedDispatchSlots);
    setStorageBufferUcs(nextStorageBufferUcs);
    setBufferAlarmDismissed(false);
    setPreparedBranches([]);
    const nonDemoSkus = skus.filter((s) => !isDemoSeedSku(s.id));
    const stockDiff = computeStockDiff(lastStockSnapshot, rows, nonDemoSkus);
    const diagnostic = analyzeStockSnapshotDiagnostic(
      rows,
      stats,
      nonDemoSkus,
      stockDiff,
      nextStorageBufferUcs
    );

    let createdCount = 0;
    const missingMap = new Map<string, MissingLogisticsPromptItem>();
    for (const r of rows) {
      const key = r.skuId.toUpperCase();
      if (!logisticsDb[key] && !missingMap.has(key)) {
        missingMap.set(key, {
          skuId: r.skuId,
          name: r.name || `Producto ${r.skuId}`,
          unitsPerBox: r.unitsPerBox,
        });
      }
    }

    setSkus((prev) => {
      const rowMap = new Map(rows.map((r) => [r.skuId.toUpperCase(), r]));
      const seenKeys = new Set<string>();
      const next: SkuItem[] = [];

      for (const sku of sanitizeSkusExcludingBufferEnvases(prev)) {
        const key = sku.id.toUpperCase();
        const match = rowMap.get(key);

        if (match) {
          seenKeys.add(key);
          const updated: SkuItem = {
            ...sku,
            name: match.name || sku.name,
            aisle: match.aisle || 'Sin pasillo',
            stockPicking: match.stockPicking,
            stockReserve: match.stockReserve,
            pickingSlot: match.pickingSlot || 'Sin asignar',
            reserveSlot: match.reserveSlot || 'Sin asignar',
            pickingCapacity: match.pickingCapacity ?? sku.pickingCapacity,
            unitsPerBox: match.unitsPerBox ?? sku.unitsPerBox,
            daysToExpiry: match.daysToExpiry ?? sku.daysToExpiry,
            activeToday:
              match.activeToday !== undefined ? match.activeToday : true,
            stockPositions: match.stockPositions || [],
            status: 'Pendiente' as ReplenishmentStatus,
          };
          const rec = logisticsDb[key];
          next.push(rec ? applyLogisticsToSku(updated, rec) : updated);
          continue;
        }

        if (isDemoSeedSku(sku.id)) {
          continue;
        }

        const openDemand = Object.values(sku.demandByGroup || {}).reduce(
          (sum, v) => sum + (v || 0),
          0
        );
        next.push({
          ...sku,
          aisle: 'Sin pasillo',
          pickingSlot: 'Sin asignar',
          reserveSlot: 'Sin asignar',
          stockPicking: 0,
          stockReserve: 0,
          stockPositions: [],
          activeToday: openDemand > 0,
          status: 'Pendiente' as ReplenishmentStatus,
        });
      }

      const newItems: SkuItem[] = [];
      for (const r of rows) {
        const key = r.skuId.toUpperCase();
        if (seenKeys.has(key)) continue;
        createdCount += 1;
        const baseItem: SkuItem = {
          id: r.skuId,
          name: r.name || `Producto ${r.skuId}`,
          category: r.category || 'Refrigerados',
          abc: 'B',
          zone: r.zone || 'Cámara 2-4°C (Lácteos/Fiambres)',
          aisle: r.aisle || 'Sin pasillo',
          pickingSlot: r.pickingSlot || 'Sin asignar',
          reserveSlot: r.reserveSlot || 'Sin asignar',
          stockPicking: r.stockPicking,
          pickingCapacity: r.pickingCapacity ?? 48,
          stockReserve: r.stockReserve,
          boxesPerPallet: 48,
          boxesPerLayer: 8,
          unitsPerBox: r.unitsPerBox,
          promo: 'Ninguna',
          promoMultiplier: 1.0,
          daysToExpiry: r.daysToExpiry ?? 15,
          activeToday: r.activeToday ?? true,
          demandByGroup: { G1: 0, G2: 0, G3: 0, G4: 0 },
          status: 'Pendiente',
          assignedForklift: null,
          monthlyAvgBoxes: 0,
          oldestOrderAgeDays: 0,
          openOrdersCount: 0,
          stockPositions: r.stockPositions || [],
          hasLogisticsData: false,
        };
        const rec = logisticsDb[key];
        newItems.push(rec ? applyLogisticsToSku(baseItem, rec) : baseItem);
      }

      return [...newItems, ...next];
    });

    setLastStockSnapshot(
      rows.map((r) => ({
        skuId: r.skuId,
        name: r.name,
        stockPicking: r.stockPicking,
        stockReserve: r.stockReserve,
      }))
    );

    const nextBufferSummary = summarizeStorageBufferUcs(nextStorageBufferUcs);

    recordHistoryEntry({
      id: `LOAD-${Date.now()}`,
      timestampIso: new Date().toISOString(),
      fileType: 'stock',
      fileName,
      recordSummary: `${rows.length} SKUs válidos (${stats.includedRows} filas incluidas · ${stats.discardedRows} descartadas · ${stats.unifiedPositionsCount} unificadas${
        nextBufferSummary.totalUcs > 0
          ? ` · Buffer Dock: ${nextBufferSummary.totalUcs} UCs (máx. ${
              nextBufferSummary.oldestUc?.ageDays ?? 0
            }d${nextBufferSummary.hasAlarm ? ' · ALARMA >4d' : ''})`
          : ''
      } · stock previo limpiado)`,
      diagnostic,
      stockDiff,
    });

    const extras: string[] = [];
    if (createdCount > 0) extras.push(`${createdCount} SKUs nuevos`);
    if (stats.unifiedPositionsCount > 0) {
      extras.push(`${stats.unifiedPositionsCount} pos. unificadas (Disp. + Res. Compras)`);
    }
    if (nextPreparedDispatchSlots.length > 0) {
      extras.push(`${nextPreparedDispatchSlots.length} pos. preparadas en 3D (Res. Despacho)`);
    }
    if (nextBufferSummary.totalUcs > 0) {
      extras.push(
        nextBufferSummary.hasAlarm && nextBufferSummary.oldestUc
          ? `ALARMA Buffer: UC ${nextBufferSummary.oldestUc.uc} (${nextBufferSummary.oldestUc.ageDays}d > 4d · ${nextBufferSummary.totalUcs} UCs en Dock 3D)`
          : `${nextBufferSummary.totalUcs} UCs en Buffer simuladas en Dock 3D`
      );
    }
    if (stats.discardedRows > 0) {
      extras.push(
        `${stats.discardedRows} filas descartadas (Rebalse/CCA/Tránsito/Res. Despacho/Buffer Envases)`
      );
    }

    setNotice(
      `Stock previo limpiado y reemplazado (${rows.length} SKUs reales cargados${
        extras.length > 0 ? ` · ${extras.join(' · ')}` : ''
      }). Cola recalculada.`
    );

    const missingItems = Array.from(missingMap.values());
    if (missingItems.length > 0) {
      setMissingLogisticsPrompt({
        items: missingItems,
        sourceLabel: `Ingreso de Stock · ${fileName}`,
      });
    }
    setActiveTab('queue');
  };

  const distributeQuantityAcrossGroups = (
    total: number,
    groups: BranchGroup[]
  ): Record<string, number> => {
    const result: Record<string, number> = { G1: 0, G2: 0, G3: 0, G4: 0 };
    if (total <= 0) return result;
    const active = groups.filter((g) => g.active);
    const target = active.length > 0 ? active : groups;
    if (target.length === 0) return { ...result, G1: total };

    const defaultShares: Record<string, number> = {
      G1: 0.25,
      G2: 0.35,
      G3: 0.25,
      G4: 0.15,
    };
    const weightsSum = target.reduce(
      (sum, g) => sum + (defaultShares[g.id] ?? 1 / target.length),
      0
    );

    let assigned = 0;
    target.forEach((g, idx) => {
      if (idx === target.length - 1) return;
      const share = (defaultShares[g.id] ?? 1 / target.length) / (weightsSum || 1);
      const qty = Math.floor(total * share);
      result[g.id] = qty;
      assigned += qty;
    });
    const firstId = target[0].id;
    result[firstId] = (result[firstId] || 0) + Math.max(0, total - assigned);
    return result;
  };

  const handleImportOrdersSnapshot = (
    rows: AggregatedOrderRow[],
    mode: 'replace_demand' | 'add_demand',
    stats: OrdersParseStats,
    orderLines: OrderLineSnapshot[],
    fileName: string
  ) => {
    const ordersDiff = computeOrdersDiff(lastOrdersSnapshot, orderLines);
    const diagnostic = analyzeOrdersDiagnostic(rows, stats, skus, ordersDiff);

    const missingMap = new Map<string, MissingLogisticsPromptItem>();
    for (const r of rows) {
      const key = r.skuId.toUpperCase();
      if (!logisticsDb[key] && !missingMap.has(key)) {
        missingMap.set(key, {
          skuId: r.skuId,
          name: r.name || `Producto ${r.skuId}`,
          unitsPerBox: r.unitsPerBox,
        });
      }
    }

    setSkus((prev) => {
      const rowMap = new Map(rows.map((r) => [r.skuId.toUpperCase(), r]));
      const seenKeys = new Set<string>();
      const cleanedPrev = prev.filter(
        (sku) => !isDemoSeedSku(sku.id) || rowMap.has(sku.id.toUpperCase())
      );

      const next = cleanedPrev.map((sku) => {
        const key = sku.id.toUpperCase();
        const match = rowMap.get(key);
        if (match) {
          seenKeys.add(key);
          const incomingDemand = match.hasExplicitGroups
            ? match.demandByGroup
            : distributeQuantityAcrossGroups(match.totalQuantity, branchGroups);
          const rec = logisticsDb[key];

          if (mode === 'add_demand') {
            const mergedDemand: Record<string, number> = { ...sku.demandByGroup };
            for (const gId of ['G1', 'G2', 'G3', 'G4']) {
              mergedDemand[gId] = (mergedDemand[gId] || 0) + (incomingDemand[gId] || 0);
            }
            const nextAge = Math.max(sku.oldestOrderAgeDays ?? 0, match.oldestOrderAgeDays);
            let nextOldestDate = sku.oldestOrderDate;
            if (match.oldestOrderDate) {
              if (!nextOldestDate || match.oldestOrderDate < nextOldestDate) {
                nextOldestDate = match.oldestOrderDate;
              }
            }
            const updated: SkuItem = {
              ...sku,
              name: match.name || sku.name,
              unitsPerBox: match.unitsPerBox ?? sku.unitsPerBox,
              activeToday: true,
              demandByGroup: mergedDemand,
              oldestOrderAgeDays: nextAge,
              oldestOrderDate: nextOldestDate,
              openOrdersCount: (sku.openOrdersCount ?? 0) + match.orderCount,
              status: 'Pendiente',
            };
            return rec ? applyLogisticsToSku(updated, rec) : updated;
          }

          const updated: SkuItem = {
            ...sku,
            name: match.name || sku.name,
            unitsPerBox: match.unitsPerBox ?? sku.unitsPerBox,
            activeToday: true,
            demandByGroup: incomingDemand,
            oldestOrderAgeDays: match.oldestOrderAgeDays,
            oldestOrderDate: match.oldestOrderDate,
            openOrdersCount: match.orderCount,
            status: 'Pendiente',
          };
          return rec ? applyLogisticsToSku(updated, rec) : updated;
        }

        if (mode === 'replace_demand') {
          return {
            ...sku,
            demandByGroup: { G1: 0, G2: 0, G3: 0, G4: 0 },
            oldestOrderAgeDays: 0,
            oldestOrderDate: undefined,
            openOrdersCount: 0,
            activeToday: false,
          };
        }
        return sku;
      });

      const newItems: SkuItem[] = [];
      for (const r of rows) {
        const key = r.skuId.toUpperCase();
        if (seenKeys.has(key)) continue;
        const incomingDemand = r.hasExplicitGroups
          ? r.demandByGroup
          : distributeQuantityAcrossGroups(r.totalQuantity, branchGroups);
        const baseItem: SkuItem = {
          id: r.skuId,
          name: r.name || `Producto ${r.skuId}`,
          category: 'Refrigerados',
          abc: 'B',
          zone: 'Cámara 2-4°C (Lácteos/Fiambres)',
          aisle: 'Sin pasillo',
          pickingSlot: 'Sin asignar',
          reserveSlot: 'Sin asignar',
          stockPicking: 0,
          pickingCapacity: 48,
          stockReserve: 0,
          boxesPerPallet: 48,
          boxesPerLayer: 8,
          unitsPerBox: r.unitsPerBox,
          promo: 'Ninguna',
          promoMultiplier: 1.0,
          daysToExpiry: 15,
          activeToday: true,
          demandByGroup: incomingDemand,
          status: 'Pendiente',
          assignedForklift: null,
          monthlyAvgBoxes: 0,
          oldestOrderAgeDays: r.oldestOrderAgeDays,
          oldestOrderDate: r.oldestOrderDate,
          openOrdersCount: r.orderCount,
          stockPositions: [],
          hasLogisticsData: false,
        };
        const rec = logisticsDb[key];
        newItems.push(rec ? applyLogisticsToSku(baseItem, rec) : baseItem);
      }

      return [...newItems, ...next];
    });

    if (mode === 'replace_demand') {
      setLastOrdersSnapshot(orderLines);
      setPreparedBranches([]);
    } else {
      setLastOrdersSnapshot((prev) => [...prev, ...orderLines]);
    }

    recordHistoryEntry({
      id: `LOAD-${Date.now()}`,
      timestampIso: new Date().toISOString(),
      fileType: 'pedidos',
      fileName,
      recordSummary: `${rows.length} SKUs con pedidos · ${stats.totalBoxes.toLocaleString('es-AR')} bultos (${stats.rawRows} líneas)`,
      diagnostic,
      ordersDiff,
    });

    setNotice(
      `Pedidos cargados (${rows.length} SKUs · ${stats.totalBoxes.toLocaleString('es-AR')} bultos). Prioridades recalculadas.`
    );

    const missingItems = Array.from(missingMap.values());
    if (missingItems.length > 0) {
      setMissingLogisticsPrompt({
        items: missingItems,
        sourceLabel: `Pedidos · ${fileName}`,
      });
    }
    setActiveTab('queue');
  };

  const handleImportMonthlySnapshots = (incoming: MonthlyDispatchSnapshot[]) => {
    if (incoming.length === 0) return;

    setMonthlySnapshots((prev) => {
      const byMonth = new Map(prev.map((s) => [s.month, s]));
      for (const snap of incoming) {
        byMonth.set(snap.month, snap);
      }
      return recalculateSnapshotChainTrends(Array.from(byMonth.values()), skus);
    });

    const latest = [...incoming].sort((a, b) => b.month.localeCompare(a.month))[0];
    if (latest) {
      const diagnostic = analyzeMonthlyDispatchDiagnostic(latest, skus);
      recordHistoryEntry({
        id: `LOAD-${Date.now()}`,
        timestampIso: new Date().toISOString(),
        fileType: 'mensual',
        fileName: incoming.map((s) => s.fileName).join(', '),
        recordSummary: `${incoming.length} ${incoming.length === 1 ? 'período' : 'períodos'} (${incoming
          .map((s) => formatMonthToMmaa(s.month))
          .join(', ')}) · ${latest.uniqueSkusCount} SKUs`,
        diagnostic,
      });
    }

    setMonthlyPromptDismissedFor(currentMonthIso);
    setNotice(
      `Consolidado mensual cargado (${incoming.length} ${
        incoming.length === 1 ? 'período' : 'períodos'
      }).`
    );
  };

  const handleDeleteMonthlySnapshot = (snapshotId: string) => {
    setMonthlySnapshots((prev) =>
      recalculateSnapshotChainTrends(
        prev.filter((s) => s.id !== snapshotId),
        skus
      )
    );
    setNotice('Período mensual eliminado del histórico.');
  };

  const handleApplyAbcReconfiguration = (
    snapshotId: string,
    options: {
      updateDemandProfile: boolean;
      demoteUnmatchedToC: boolean;
    }
  ) => {
    const snap = monthlySnapshots.find((s) => s.id === snapshotId);
    if (!snap) return;

    const recMap = new Map(
      snap.skuRecords.map((r) => [r.skuId.toUpperCase(), r])
    );

    let updatedCount = 0;
    setSkus((prev) =>
      prev.map((sku) => {
        const rec = recMap.get(sku.id.toUpperCase());
        if (rec) {
          updatedCount += 1;
          return {
            ...sku,
            abc: rec.suggestedAbc,
            monthlyAvgBoxes: options.updateDemandProfile
              ? rec.dispatchedBoxes
              : sku.monthlyAvgBoxes,
          };
        }
        if (options.demoteUnmatchedToC && sku.abc !== 'C') {
          return { ...sku, abc: 'C' };
        }
        return sku;
      })
    );

    setNotice(
      `Reconfiguración ABC aplicada desde ${formatMonthToMmaa(snap.month)} (${updatedCount} SKUs actualizados).`
    );
  };

  const handleUpdateStackabilityOverride = (
    skuId: string,
    tier: StackabilityTier | null
  ) => {
    const key = skuId.toUpperCase();
    setStackabilityOverrides((prev) => {
      const next = { ...prev };
      if (tier === null) {
        delete next[key];
      } else {
        next[key] = tier;
      }
      return next;
    });
  };

  const handleResetDemo = () => {
    const freshSkus = generateMonthlyCatalog();
    const freshBranches = generateInitialBranches();
    setSkus(freshSkus);
    setBranchGroups(DEFAULT_BRANCH_GROUPS);
    setBranches(freshBranches);
    setOperatingDay(getTodayWeekDay());
    setWeights(DEFAULT_ENGINE_WEIGHTS);
    setLoadHistory([]);
    setLastOrdersSnapshot([]);
    setLastStockSnapshot([]);
    setBlockedSlotIds([]);
    setPreparedDispatchSlots([]);
    setStorageBufferUcs([]);
    setPreparedBranches([]);
    setDeletedOrders([]);
    setStackabilityOverrides({});
    setLatestDiagnostic(null);
    setSelectedSkuId(null);
    setActiveTab('queue');
    setNotice('Datos de demostración restablecidos.');
  };

  const handleExportCsv = () => {
    exportPrioritizedPlanCsv(prioritizedTasks, formatMinutesToTime(currentTimeMinutes));
    setNotice('Plan de reposición exportado en CSV.');
  };

  const handleExportHtml = async () => {
    await downloadStandaloneHtmlFile({
      skus,
      branchGroups: syncedBranchGroups,
      weights,
      currentTimeMinutes,
    });
    setNotice('Aplicación HTML standalone descargada.');
  };

  const handleExportLogisticsDb = () => {
    const records = Object.values(logisticsDb);
    if (records.length === 0) {
      setNotice('No hay registros cargados en la base logística para exportar.');
      return;
    }
    exportLogisticsDataCsv(records);
    setNotice(`Base logística exportada (${records.length} artículos).`);
  };

  const handleInspectSkuBucket = (bucket: 'active' | 'catalog' | 'critical') => {
    if (bucket === 'critical') {
      const ids = prioritizedTasks
        .filter((t) => t.urgency === 'Crítico' && t.sku.status !== 'Completado')
        .map((t) => t.sku.id);
      setSkuDrilldown({
        title: 'SKUs en Estado Crítico',
        subtitle: `${ids.length} artículos con riesgo inmediato de quiebre en picking`,
        skuIds: ids,
      });
    } else if (bucket === 'active') {
      const ids = skus.filter((s) => s.activeToday).map((s) => s.id);
      setSkuDrilldown({
        title: 'SKUs Activos Hoy',
        subtitle: `${ids.length} artículos con demanda o movimiento activo en el turno`,
        skuIds: ids,
      });
    } else {
      setSkuDrilldown({
        title: 'Catálogo Completo de SKUs',
        subtitle: `${skus.length} artículos registrados en el sistema`,
        skuIds: skus.map((s) => s.id),
      });
    }
  };

  const openImportTab = (tab: ImportModalTab) => {
    setImportModalTab(tab);
    setIsImportOpen(true);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar */}
      <div className="hidden lg:flex shrink-0">
        <Sidebar
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          activeTodayCount={activeTodayCount}
          totalCatalogCount={skus.length}
          branchesCount={branches.filter((b) => b.active).length}
          criticalCount={criticalCount}
          pendingCount={pendingCount}
          pickingOrderDeviationsCount={
            pickingOrderAudit.criticalCount + pickingOrderAudit.moderateCount
          }
          pickingIdleCount={pickingIdleCount}
          readyBranchesCount={branchReadiness.totalReadyBranches}
          orderBranchesCount={branchReadiness.allBranches.length}
          loadHistoryCount={loadHistory.length}
          monthlySnapshotsCount={monthlySnapshots.length}
          onInspectSkuBucket={handleInspectSkuBucket}
          onResetDemo={handleResetDemo}
        />
      </div>

      {/* Mobile Sidebar Overlay */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 flex">
            <Sidebar
              activeTab={activeTab}
              onSelectTab={(tab) => {
                setActiveTab(tab);
                setMobileMenuOpen(false);
              }}
              activeTodayCount={activeTodayCount}
              totalCatalogCount={skus.length}
              branchesCount={branches.filter((b) => b.active).length}
              criticalCount={criticalCount}
              pendingCount={pendingCount}
              pickingOrderDeviationsCount={
                pickingOrderAudit.criticalCount + pickingOrderAudit.moderateCount
              }
              pickingIdleCount={pickingIdleCount}
              readyBranchesCount={branchReadiness.totalReadyBranches}
              orderBranchesCount={branchReadiness.allBranches.length}
              loadHistoryCount={loadHistory.length}
              monthlySnapshotsCount={monthlySnapshots.length}
              onInspectSkuBucket={(bucket) => {
                handleInspectSkuBucket(bucket);
                setMobileMenuOpen(false);
              }}
              onResetDemo={() => {
                handleResetDemo();
                setMobileMenuOpen(false);
              }}
            />
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col min-h-screen">
        <HeaderBar
          activeTab={activeTab}
          onExportCsv={handleExportCsv}
          onExportHtml={handleExportHtml}
          onOpenStockImport={() => openImportTab('stock')}
          onOpenOrdersImport={() => openImportTab('orders')}
          onOpenPrepareBranch={() => setPrepareBranchModal({ open: true })}
          preparedBranchesCount={preparedBranches.length}
          onOpenImportModal={() => openImportTab('catalog')}
          onToggleMobileMenu={() => setMobileMenuOpen((v) => !v)}
        />

        <main className="flex-1 p-4 lg:p-6 space-y-4 max-w-[1600px] w-full mx-auto">
          {/* Buffer Overdue >4d Alarm Banner */}
          {storageBufferSummary.hasAlarm && !bufferAlarmDismissed && (
            <div className="bg-red-50 border border-red-200 rounded-md px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-red-900">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                <span>
                  <strong>Alarma Buffer Almacenamiento (&gt;4 días):</strong>{' '}
                  {storageBufferSummary.overdueCount} UCs superan los 4 días de estadía
                  {storageBufferSummary.oldestUc
                    ? ` (más antigua: UC ${storageBufferSummary.oldestUc.uc} · ${storageBufferSummary.oldestUc.ageDays} días)`
                    : ''}
                  .
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('warehouse-3d');
                    setFocusDockBufferNonce((n) => n + 1);
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-red-600 text-white hover:bg-red-700 font-medium"
                >
                  <Box className="w-3.5 h-3.5" />
                  <span>Ver en 3D</span>
                </button>
                <button
                  type="button"
                  onClick={() => setBufferAlarmDismissed(true)}
                  className="p-1 text-red-500 hover:text-red-800"
                  aria-label="Ocultar alerta"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Transient Operational Notice */}
          {notice && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-md px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-emerald-950">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{notice}</span>
              </div>
              <button
                type="button"
                onClick={() => setNotice(null)}
                className="p-0.5 text-emerald-600 hover:text-emerald-900"
                aria-label="Cerrar aviso"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Latest File Load Diagnostic Quick Banner */}
          {latestDiagnostic && activeTab === 'queue' && (
            <div
              className={`border rounded-md px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
                latestDiagnostic.diagnostic.severity === 'critical'
                  ? 'bg-red-50 border-red-200 text-red-950'
                  : latestDiagnostic.diagnostic.severity === 'warning'
                    ? 'bg-amber-50 border-amber-200 text-amber-950'
                    : 'bg-sky-50 border-sky-200 text-sky-950'
              }`}
            >
              <div className="min-w-0">
                <strong>{latestDiagnostic.diagnostic.headline}</strong>
                <span className="mx-1.5 opacity-50">·</span>
                <span>{latestDiagnostic.diagnostic.advice}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setActiveTab('load-history')}
                  className="underline underline-offset-2 font-medium"
                >
                  Ver historial
                </button>
                <button
                  type="button"
                  onClick={() => setLatestDiagnostic(null)}
                  className="p-0.5 opacity-60 hover:opacity-100"
                  aria-label="Cerrar diagnóstico"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Active View Router */}
          {activeTab === 'queue' && (
            <>
              <KpiStrip
                tasks={prioritizedTasks}
                allSkus={skus}
                totalCatalogCount={skus.length}
                branchGroups={syncedBranchGroups}
                currentTimeMinutes={currentTimeMinutes}
                onOpenSkuList={setSkuDrilldown}
              />
              <ReplenishmentQueue
                tasks={prioritizedTasks}
                branchGroups={syncedBranchGroups}
                currentTimeMinutes={currentTimeMinutes}
                onChangeTimeMinutes={setCurrentTimeMinutes}
                onUpdateSkuStatus={handleUpdateSkuStatus}
                onSelectTask={setSelectedSkuId}
                selectedSkuId={selectedSkuId}
                onOpenSkuList={setSkuDrilldown}
                onOpenLogisticsImport={() => setIsLogisticsImportOpen(true)}
              />
            </>
          )}

          {activeTab === 'branch-readiness' && (
            <BranchReadinessView
              readiness={branchReadiness}
              preparedBranches={preparedBranches}
              deletedOrders={deletedOrders}
              skus={skus}
              branches={branches}
              branchGroups={syncedBranchGroups}
              operatingDay={operatingDay}
              onChangeOperatingDay={setOperatingDay}
              onOpenPrepareBranchModal={(initialBranchKey) =>
                setPrepareBranchModal({ open: true, initialBranchKey })
              }
              onUndoPreparedBranch={handleUndoPreparedBranch}
              onDeleteSkuOrder={handleDeleteSkuOrder}
              onUndoDeletedOrder={handleUndoDeletedOrder}
              onOpenOrdersImport={() => openImportTab('orders')}
              onOpenStockImport={() => openImportTab('stock')}
              onOpenZonesDays={() => setActiveTab('zones-days')}
              onOpenSkuList={setSkuDrilldown}
              onSelectSku={setSelectedSkuId}
            />
          )}

          {activeTab === 'picking-order' && (
            <PickingOrderView
              audit={pickingOrderAudit}
              excludeAisle1OddN1N2={excludeAisle1OddN1N2}
              onToggleExcludeAisle1OddN1N2={setExcludeAisle1OddN1N2}
              overrides={stackabilityOverrides}
              onUpdateStackabilityOverride={handleUpdateStackabilityOverride}
              onResetStackabilityOverrides={() => setStackabilityOverrides({})}
              onSelectSku={setSelectedSkuId}
              onEditPalletization={setEditingPalletizationSku}
              onOpenLogisticsImport={() => setIsLogisticsImportOpen(true)}
              onOpenStockImport={() => openImportTab('stock')}
              onOpenSkuList={setSkuDrilldown}
            />
          )}

          {activeTab === 'picking-idle' && (
            <PickingLowDemandView
              skus={skus}
              monthlySnapshots={monthlySnapshots}
              blockedSlotIds={blockedSlotIds}
              excludeAisle1OddN1N2={excludeAisle1OddN1N2}
              onToggleExcludeAisle1OddN1N2={setExcludeAisle1OddN1N2}
              onSelectSku={setSelectedSkuId}
              onOpenStockImport={() => openImportTab('stock')}
              onOpenOrdersImport={() => openImportTab('orders')}
              onOpenSkuList={setSkuDrilldown}
            />
          )}

          {activeTab === 'warehouse-3d' && (
            <Warehouse3DView
              skus={skus}
              tasks={prioritizedTasks}
              blockedSlotIds={blockedSlotIds}
              preparedDispatchSlots={preparedDispatchSlots}
              storageBufferUcs={storageBufferUcs}
              focusDockBufferNonce={focusDockBufferNonce}
              onToggleBlockedSlot={handleToggleBlockedSlot}
              onSelectSku={setSelectedSkuId}
              onOpenSkuList={setSkuDrilldown}
            />
          )}

          {activeTab === 'load-history' && (
            <LoadHistoryView
              history={loadHistory}
              onClearHistory={() => {
                setLoadHistory([]);
                setLatestDiagnostic(null);
              }}
              onOpenStockImport={() => openImportTab('stock')}
              onOpenOrdersImport={() => openImportTab('orders')}
              onOpenSkuList={setSkuDrilldown}
              onSelectSku={setSelectedSkuId}
            />
          )}

          {activeTab === 'monthly-abc' && (
            <MonthlyConsolidationView
              skus={skus}
              branches={branches}
              snapshots={monthlySnapshots}
              currentMonthIso={currentMonthIso}
              onImportMonthlySnapshots={handleImportMonthlySnapshots}
              onDeleteMonthlySnapshot={handleDeleteMonthlySnapshot}
              onApplyAbcReconfiguration={handleApplyAbcReconfiguration}
              onSelectSku={setSelectedSkuId}
              onOpenSkuList={setSkuDrilldown}
            />
          )}

          {activeTab === 'waves' && (
            <BranchGroupsView
              branchGroups={syncedBranchGroups}
              branches={branches}
              operatingDay={operatingDay}
              onChangeOperatingDay={setOperatingDay}
              onOpenZonesDays={() => setActiveTab('zones-days')}
              tasks={prioritizedTasks}
              currentTimeMinutes={currentTimeMinutes}
              onUpdateGroup={handleUpdateGroup}
              onOpenSkuList={setSkuDrilldown}
            />
          )}

          {activeTab === 'zones-days' && (
            <ZonesAndDaysView
              branchGroups={syncedBranchGroups}
              branches={branches}
              operatingDay={operatingDay}
              onChangeOperatingDay={setOperatingDay}
              onUpdateGroup={handleUpdateGroup}
              onUpdateBranch={handleUpdateBranch}
              onBulkUpdateBranches={handleBulkUpdateBranches}
              onAddBranch={handleAddBranch}
              onImportBranches={handleImportBranches}
            />
          )}

          {activeTab === 'abc-promo' && (
            <AbcPromoView
              tasks={prioritizedTasks}
              onUpdateSku={handleUpdateSku}
              onSelectTask={setSelectedSkuId}
              onOpenMonthlyAbc={() => setActiveTab('monthly-abc')}
              onOpenSkuList={setSkuDrilldown}
            />
          )}

          {activeTab === 'catalog' && (
            <CatalogView
              skus={skus}
              logisticsDb={logisticsDb}
              onToggleActiveToday={handleToggleActiveToday}
              onAddSku={handleAddSku}
              onOpenStockImport={() => openImportTab('stock')}
              onOpenLogisticsImport={() => setIsLogisticsImportOpen(true)}
              onExportLogisticsDb={handleExportLogisticsDb}
              onEditPalletization={setEditingPalletizationSku}
              onOpenSkuList={setSkuDrilldown}
            />
          )}

          {activeTab === 'calibration' && (
            <EngineCalibrationView
              weights={weights}
              onChangeWeights={handleChangeWeights}
              onResetWeights={() => setWeights(DEFAULT_ENGINE_WEIGHTS)}
              topTasks={prioritizedTasks}
              onSelectSku={setSelectedSkuId}
              onOpenSkuList={setSkuDrilldown}
            />
          )}
        </main>
      </div>

      {/* Drawers & Modals */}
      <SkuInspectorDrawer
        task={selectedTask}
        onClose={() => setSelectedSkuId(null)}
        onUpdateSku={handleUpdateSku}
        onCompleteReplenishment={handleCompleteReplenishment}
        onEditPalletization={setEditingPalletizationSku}
      />

      <CsvImportModal
        isOpen={isImportOpen}
        initialTab={importModalTab}
        existingSkus={skus}
        branches={branches}
        onClose={() => setIsImportOpen(false)}
        onImportSkus={handleImportSkus}
        onImportStockSnapshot={handleImportStockSnapshot}
        onImportOrdersSnapshot={handleImportOrdersSnapshot}
      />

      <LogisticsCsvImportModal
        isOpen={isLogisticsImportOpen}
        existingSkus={skus}
        existingLogisticsDb={logisticsDb}
        existingDbCount={Object.keys(logisticsDb).length}
        onClose={() => setIsLogisticsImportOpen(false)}
        onImportLogistics={handleImportLogisticsData}
      />

      <EditPalletizationModal
        sku={editingPalletizationSku}
        existingRecord={
          editingPalletizationSku
            ? logisticsDb[editingPalletizationSku.id.toUpperCase()]
            : undefined
        }
        onClose={() => setEditingPalletizationSku(null)}
        onSave={(record) => {
          handleSaveLogisticsRecords([record]);
          setEditingPalletizationSku(null);
        }}
      />

      {missingLogisticsPrompt && (
        <MissingPalletizationModal
          items={missingLogisticsPrompt.items}
          sourceLabel={missingLogisticsPrompt.sourceLabel}
          onClose={() => setMissingLogisticsPrompt(null)}
          onSaveRecords={(records) => {
            handleSaveLogisticsRecords(records);
            setMissingLogisticsPrompt(null);
          }}
          onOpenBulkImport={() => {
            setMissingLogisticsPrompt(null);
            setIsLogisticsImportOpen(true);
          }}
        />
      )}

      <PrepareBranchModal
        isOpen={prepareBranchModal.open}
        initialBranchKey={prepareBranchModal.initialBranchKey ?? null}
        readiness={branchReadiness}
        preparedBranches={preparedBranches}
        onClose={() => setPrepareBranchModal({ open: false })}
        onConfirmPrepareBranch={handleConfirmPrepareBranch}
        onUndoPreparedBranch={handleUndoPreparedBranch}
        onDeleteSkuOrder={handleDeleteSkuOrder}
        onOpenOrdersImport={() => {
          setPrepareBranchModal({ open: false });
          openImportTab('orders');
        }}
        onSelectSku={(skuId) => {
          setPrepareBranchModal({ open: false });
          setSelectedSkuId(skuId);
        }}
        onOpenSkuList={(payload) => {
          setPrepareBranchModal({ open: false });
          setSkuDrilldown(payload);
        }}
      />

      <SkuDrilldownModal
        payload={skuDrilldown}
        skus={skus}
        tasks={prioritizedTasks}
        onClose={() => setSkuDrilldown(null)}
        onSelectSku={(skuId) => {
          setSkuDrilldown(null);
          setSelectedSkuId(skuId);
        }}
        onNavigateTab={(tab) => {
          setSkuDrilldown(null);
          setActiveTab(tab);
        }}
        onDeleteSkuOrder={handleDeleteSkuOrder}
        onUndoDeletedOrder={handleUndoDeletedOrder}
      />
    </div>
  );
}
