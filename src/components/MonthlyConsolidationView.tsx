import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Building2,
  CalendarRange,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Files,
  History,
  Minus,
  Search,
  Sparkles,
  Trash2,
  TrendingUp,
  Upload,
} from 'lucide-react';
import {
  AbcClass,
  BranchRecord,
  MonthlyDispatchSnapshot,
  SkuItem,
} from '../types/logistics';
import {
  downloadMonthlyDispatchTemplateCsv,
  exportMonthlyAbcReconfigCsv,
  inferMonthFromMonthlyCsvText,
  parseMonthlyDispatchCsvBatch,
} from '../utils/csvHelper';
import {
  formatMonthHuman,
  formatMonthToMmaa,
  formatMonthWithMmaa,
  inferMonthFromFileName,
  parseFlexibleMonthPeriod,
} from '../engine/monthlyHistoryAnalytics';
import { SkuDrilldownPayload } from './SkuDrilldownModal';
import {
  MmaaPatternsPanel,
  SkuHistoryTrendsPanel,
} from './MonthlyHistoryAndPatternsPanels';

interface MonthlyConsolidationViewProps {
  skus: SkuItem[];
  branches: BranchRecord[];
  snapshots: MonthlyDispatchSnapshot[];
  currentMonthIso: string;
  onImportMonthlySnapshots: (snapshots: MonthlyDispatchSnapshot[]) => void;
  onDeleteMonthlySnapshot: (snapshotId: string) => void;
  onApplyAbcReconfiguration: (
    snapshotId: string,
    options: {
      updateDemandProfile: boolean;
      demoteUnmatchedToC: boolean;
    }
  ) => void;
  onSelectSku: (skuId: string) => void;
  onOpenSkuList: (payload: SkuDrilldownPayload) => void;
}

type MonthlySubTab =
  | 'abc-trends'
  | 'sku-history'
  | 'mmaa-patterns'
  | 'critical-branches'
  | 'zones-demand'
  | 'multi-month';
type SkuFilterMode = 'all' | 'changed' | 'up-to-a' | 'downgraded' | 'rising' | 'falling';
type UploadMode = 'single' | 'batch-history';

interface QueuedHistoricalFile {
  id: string;
  fileName: string;
  csvText: string;
  monthIso: string;
  lineCount: number;
}

const ABC_BADGE: Record<AbcClass, string> = {
  A: 'bg-sky-100 text-sky-900 border-sky-300',
  B: 'bg-slate-100 text-slate-800 border-slate-300',
  C: 'bg-amber-50 text-amber-900 border-amber-200',
};

function getPreviousMonthIso(baseMonthIso: string, offsetMonths: number): string {
  const m = baseMonthIso.match(/^(\d{4})-(\d{2})$/);
  const baseDate = m
    ? new Date(Number(m[1]), Number(m[2]) - 1, 1)
    : new Date();
  baseDate.setMonth(baseDate.getMonth() - offsetMonths);
  return `${baseDate.getFullYear()}-${String(baseDate.getMonth() + 1).padStart(2, '0')}`;
}

export const MonthlyConsolidationView: React.FC<MonthlyConsolidationViewProps> = ({
  skus,
  branches,
  snapshots,
  currentMonthIso,
  onImportMonthlySnapshots,
  onDeleteMonthlySnapshot,
  onApplyAbcReconfiguration,
  onSelectSku,
  onOpenSkuList,
}) => {
  const orderedSnapshotsDesc = useMemo(
    () => [...snapshots].sort((a, b) => b.month.localeCompare(a.month)),
    [snapshots]
  );

  const [selectedSnapshotId, setSelectedSnapshotId] = useState<string | null>(
    orderedSnapshotsDesc[0]?.id || null
  );
  const [subTab, setSubTab] = useState<MonthlySubTab>('abc-trends');
  const [skuFilter, setSkuFilter] = useState<SkuFilterMode>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showUploadPanel, setShowUploadPanel] = useState(snapshots.length === 0);
  const [uploadMode, setUploadMode] = useState<UploadMode>('single');

  // Single-file / multi-month CSV import form state
  const [monthInput, setMonthInput] = useState(currentMonthIso);
  const [mmaaQuickInput, setMmaaQuickInput] = useState(formatMonthToMmaa(currentMonthIso));
  const [aThresholdPct, setAThresholdPct] = useState(80);
  const [bThresholdPct, setBThresholdPct] = useState(95);
  const [csvText, setCsvText] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [queuedFiles, setQueuedFiles] = useState<QueuedHistoricalFile[]>([]);
  const [excludeEnvasesFromAbc, setExcludeEnvasesFromAbc] = useState(true);
  const [errors, setErrors] = useState<string[]>([]);

  // Apply options
  const [updateDemandProfile, setUpdateDemandProfile] = useState(true);
  const [demoteUnmatchedToC, setDemoteUnmatchedToC] = useState(false);

  const activeSnapshot = useMemo(() => {
    if (orderedSnapshotsDesc.length === 0) return null;
    return (
      orderedSnapshotsDesc.find((s) => s.id === selectedSnapshotId) ||
      orderedSnapshotsDesc[0]
    );
  }, [orderedSnapshotsDesc, selectedSnapshotId]);

  const skuMap = useMemo(
    () => new Map(skus.map((s) => [s.id.toUpperCase(), s])),
    [skus]
  );

  const stats = useMemo(() => {
    if (!activeSnapshot) return null;
    const changed = activeSnapshot.skuRecords.filter(
      (r) => r.previousAbc !== r.suggestedAbc
    ).length;
    const upToA = activeSnapshot.skuRecords.filter(
      (r) => r.suggestedAbc === 'A' && r.previousAbc !== 'A'
    ).length;
    const rising = activeSnapshot.skuRecords.filter(
      (r) => r.trendDirection === 'up'
    ).length;
    const criticalBranches = activeSnapshot.branchRecords.filter(
      (b) => b.fillRatePct < 94 || b.stockoutCount >= 5
    ).length;
    return { changed, upToA, rising, criticalBranches };
  }, [activeSnapshot]);

  const filteredSkus = useMemo(() => {
    if (!activeSnapshot) return [];
    const q = searchQuery.trim().toLowerCase();
    return activeSnapshot.skuRecords.filter((r) => {
      if (q && !r.skuId.toLowerCase().includes(q) && !r.name.toLowerCase().includes(q)) {
        return false;
      }
      if (skuFilter === 'changed' && r.previousAbc === r.suggestedAbc) return false;
      if (skuFilter === 'up-to-a' && !(r.suggestedAbc === 'A' && r.previousAbc !== 'A')) {
        return false;
      }
      if (skuFilter === 'downgraded') {
        const rank: Record<AbcClass, number> = { A: 3, B: 2, C: 1 };
        if (rank[r.suggestedAbc] >= rank[r.previousAbc]) return false;
      }
      if (skuFilter === 'rising' && r.trendDirection !== 'up') return false;
      if (skuFilter === 'falling' && r.trendDirection !== 'down') return false;
      return true;
    });
  }, [activeSnapshot, searchQuery, skuFilter]);

  const syncMonthPeriod = (nextMonthIso: string) => {
    setMonthInput(nextMonthIso);
    setMmaaQuickInput(formatMonthToMmaa(nextMonthIso));
  };

  const handleMmaaQuickChange = (val: string) => {
    const cleaned = val.replace(/[^\d/-]/g, '').slice(0, 7);
    setMmaaQuickInput(cleaned);
    const parsed = parseFlexibleMonthPeriod(cleaned);
    if (parsed) {
      setMonthInput(parsed);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const inferredFromName = inferMonthFromFileName(file.name);
    if (inferredFromName) {
      syncMonthPeriod(inferredFromName);
    }
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      setCsvText(text);
      if (!inferredFromName) {
        const inferredFromCsv = inferMonthFromMonthlyCsvText(text);
        if (inferredFromCsv) {
          syncMonthPeriod(inferredFromCsv);
        }
      }
      setErrors([]);
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleBatchFilesChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files || []);
    if (fileList.length === 0) return;
    setErrors([]);

    const readText = (f: File) =>
      new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => resolve('');
        reader.readAsText(f, 'utf-8');
      });

    const newQueued: QueuedHistoricalFile[] = [];
    for (let i = 0; i < fileList.length; i++) {
      const f = fileList[i];
      const text = await readText(f);
      const lineCount = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean).length;
      const inferred =
        inferMonthFromMonthlyCsvText(text) ||
        inferMonthFromFileName(f.name) ||
        getPreviousMonthIso(currentMonthIso, i + 1);
      newQueued.push({
        id: `QF-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
        fileName: f.name,
        csvText: text,
        monthIso: inferred,
        lineCount: Math.max(0, lineCount - 1),
      });
    }

    setQueuedFiles((prev) => [...prev, ...newQueued]);
    e.target.value = '';
  };

  const handleUpdateQueuedMonth = (id: string, nextMonthIso: string) => {
    setQueuedFiles((prev) =>
      prev.map((q) => (q.id === id ? { ...q, monthIso: nextMonthIso } : q))
    );
  };

  const handleRemoveQueuedFile = (id: string) => {
    setQueuedFiles((prev) => prev.filter((q) => q.id !== id));
  };

  const handleProcessMonthlyCsv = (e: React.FormEvent) => {
    e.preventDefault();

    if (uploadMode === 'batch-history') {
      if (queuedFiles.length === 0) {
        setErrors(['Seleccioná al menos 1 archivo CSV de meses anteriores para procesar.']);
        return;
      }

      const collectedSnapshots: MonthlyDispatchSnapshot[] = [];
      const allErrors: string[] = [];

      const sortedQueue = [...queuedFiles].sort((a, b) =>
        a.monthIso.localeCompare(b.monthIso)
      );

      for (const item of sortedQueue) {
        const { snapshots: parsedSnaps, errors: parseErrors } =
          parseMonthlyDispatchCsvBatch(item.csvText, skus, branches, {
            fallbackMonth: item.monthIso,
            aThresholdPct,
            bThresholdPct,
            fileName: item.fileName,
            existingSnapshots: [...snapshots, ...collectedSnapshots],
            excludeEnvasesFromAbc,
          });

        if (parsedSnaps.length === 0) {
          allErrors.push(
            `${item.fileName}: ${parseErrors[0] || 'no se pudo procesar el archivo.'}`
          );
        } else {
          collectedSnapshots.push(...parsedSnaps);
        }
      }

      if (collectedSnapshots.length === 0) {
        setErrors(
          allErrors.length > 0
            ? allErrors
            : ['No se pudo procesar ninguno de los archivos seleccionados.']
        );
        return;
      }

      onImportMonthlySnapshots(collectedSnapshots);
      const newest = [...collectedSnapshots].sort((a, b) =>
        b.month.localeCompare(a.month)
      )[0];
      setSelectedSnapshotId(newest.id);
      setQueuedFiles([]);
      setErrors(allErrors);
      setShowUploadPanel(false);
      setSubTab(collectedSnapshots.length > 1 ? 'sku-history' : 'abc-trends');
      return;
    }

    // Single file (also auto-splits if the CSV contains multiple distinct months)
    const { snapshots: parsedSnaps, errors: parseErrors } =
      parseMonthlyDispatchCsvBatch(csvText, skus, branches, {
        fallbackMonth: monthInput,
        aThresholdPct,
        bThresholdPct,
        fileName: fileName || `consolidado_mensual_${formatMonthToMmaa(monthInput)}.csv`,
        existingSnapshots: snapshots,
        excludeEnvasesFromAbc,
      });

    if (parsedSnaps.length === 0) {
      setErrors(
        parseErrors.length > 0
          ? parseErrors
          : ['No se pudo procesar el archivo de consolidado mensual.']
      );
      return;
    }

    onImportMonthlySnapshots(parsedSnaps);
    const newest = [...parsedSnaps].sort((a, b) => b.month.localeCompare(a.month))[0];
    setSelectedSnapshotId(newest.id);
    setCsvText('');
    setFileName(null);
    setErrors([]);
    setShowUploadPanel(false);
    if (parsedSnaps.length > 1) {
      setSubTab('sku-history');
    }
  };

  const openHistoricalUpload = () => {
    setUploadMode('batch-history');
    setShowUploadPanel(true);
  };

  return (
    <div className="space-y-5">
      {/* Header Bar */}
      <div className="bg-white border border-slate-200 rounded-md p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <CalendarRange className="w-4 h-4 text-sky-800" />
            <span>Consolidado Mensual de Despachos, Histórico por SKU y Patrones MMAA</span>
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Cargá el cierre mensual actual y consolidados de meses anteriores para armar el histórico de cada artículo, detectar tendencias multi-mes, comparar patrones MMAA y recalibrar los ABC.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => downloadMonthlyDispatchTemplateCsv(skus, branches, monthInput)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-sky-900 bg-white border border-slate-300 rounded hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Plantilla (.csv)</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (showUploadPanel && uploadMode === 'batch-history') {
                setShowUploadPanel(false);
              } else {
                setUploadMode('batch-history');
                setShowUploadPanel(true);
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-sky-900 bg-sky-50 border border-sky-200 rounded hover:bg-sky-100 whitespace-nowrap"
          >
            <Files className="w-3.5 h-3.5" />
            <span>Cargar Meses Anteriores</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (showUploadPanel && uploadMode === 'single') {
                setShowUploadPanel(false);
              } else {
                setUploadMode('single');
                setShowUploadPanel(true);
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-sky-800 rounded hover:bg-sky-900 whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{showUploadPanel && uploadMode === 'single' ? 'Ocultar Carga' : 'Cargar Consolidado Mensual'}</span>
          </button>
        </div>
      </div>

      {/* Monthly CSV Import Panel */}
      {showUploadPanel && (
        <form
          onSubmit={handleProcessMonthlyCsv}
          className="bg-white border border-sky-200 rounded-md p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-xs font-semibold text-slate-900 uppercase tracking-wide">
                {uploadMode === 'batch-history'
                  ? 'Cargar Consolidados de Meses Anteriores (Histórico MMAA)'
                  : 'Importar Consolidado Mensual de Despachos (.csv)'}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Compatible con <span className="font-medium text-slate-700">Despacho Detallado</span> (
                <code className="font-mono">local_destino</code>, <code className="font-mono">fecha_despacho</code>,{' '}
                <code className="font-mono">cod_interno</code>, <code className="font-mono">cant_uc</code>,{' '}
                <code className="font-mono">cant_desde_stock</code>, <code className="font-mono">cant_vent_recepcion</code>,{' '}
                <code className="font-mono">desc_subuvn</code>, <code className="font-mono">coef_pallet</code>,{' '}
                <code className="font-mono">costo</code>) y consolidados resumidos. Omite automáticamente columnas no operativas (emisor, COT, IDs de despacho/arribo, estado y RD). Local{' '}
                <span className="font-mono font-medium text-slate-700">6252</span> se excluye del ABC y se conserva en totales.
              </p>
            </div>

            <div className="inline-flex p-0.5 bg-slate-100 rounded-md text-xs shrink-0">
              <button
                type="button"
                onClick={() => {
                  setUploadMode('single');
                  setErrors([]);
                }}
                className={`px-3 py-1.5 font-medium rounded transition-colors whitespace-nowrap ${
                  uploadMode === 'single'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                1 archivo (o multi-mes)
              </button>
              <button
                type="button"
                onClick={() => {
                  setUploadMode('batch-history');
                  setErrors([]);
                }}
                className={`px-3 py-1.5 font-medium rounded transition-colors whitespace-nowrap ${
                  uploadMode === 'batch-history'
                    ? 'bg-white text-sky-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Varios meses anteriores ({queuedFiles.length})
              </button>
            </div>
          </div>

          {uploadMode === 'batch-history' ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <label className="block md:col-span-1">
                  <span className="text-slate-700 font-medium block mb-1">
                    Seleccionar múltiples archivos CSV históricos
                  </span>
                  <input
                    type="file"
                    multiple
                    accept=".csv,.txt,text/csv,text/plain"
                    onChange={handleBatchFilesChange}
                    className="block w-full text-xs text-slate-600 file:mr-2.5 file:py-1.5 file:px-3 file:rounded file:border file:border-sky-300 file:text-xs file:font-medium file:bg-sky-50 file:text-sky-900 hover:file:bg-sky-100"
                  />
                  <span className="text-[11px] text-slate-500 mt-1 block">
                    Podés elegir varios archivos juntos (ej. consolidado_0825.csv, 0925.csv, 1025.csv).
                  </span>
                </label>

                <label className="block">
                  <span className="text-slate-700 font-medium block mb-1">
                    Corte Pareto Clase A (% acum.)
                  </span>
                  <input
                    type="number"
                    min={50}
                    max={90}
                    value={aThresholdPct}
                    onChange={(e) => setAThresholdPct(Number(e.target.value) || 80)}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded font-mono tabular-nums text-slate-900 bg-white"
                  />
                </label>

                <label className="block">
                  <span className="text-slate-700 font-medium block mb-1">
                    Corte Pareto Clase B (% acum.)
                  </span>
                  <input
                    type="number"
                    min={82}
                    max={99}
                    value={bThresholdPct}
                    onChange={(e) => setBThresholdPct(Number(e.target.value) || 95)}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded font-mono tabular-nums text-slate-900 bg-white"
                  />
                </label>
              </div>

              {queuedFiles.length > 0 ? (
                <div className="border border-slate-200 rounded-md overflow-hidden">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                        <th className="py-2 px-3">Archivo seleccionado</th>
                        <th className="py-2 px-3">Período asignado (AAAA-MM)</th>
                        <th className="py-2 px-3 font-mono">MMAA</th>
                        <th className="py-2 px-3 text-right">Filas</th>
                        <th className="py-2 px-3 text-right">Quitar</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {queuedFiles.map((qf) => (
                        <tr key={qf.id} className="hover:bg-slate-50/70">
                          <td className="py-2 px-3 font-mono text-slate-800 truncate max-w-[260px]">
                            {qf.fileName}
                          </td>
                          <td className="py-2 px-3">
                            <input
                              type="month"
                              value={qf.monthIso}
                              onChange={(e) =>
                                handleUpdateQueuedMonth(qf.id, e.target.value)
                              }
                              className="px-2 py-1 border border-slate-300 rounded font-mono text-xs bg-white text-slate-900"
                            />
                          </td>
                          <td className="py-2 px-3 font-mono font-semibold text-sky-900">
                            {formatMonthToMmaa(qf.monthIso)} · {formatMonthHuman(qf.monthIso)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600">
                            {qf.lineCount.toLocaleString('es-AR')}
                          </td>
                          <td className="py-2 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => handleRemoveQueuedFile(qf.id)}
                              className="p-1 text-slate-400 hover:text-red-700 rounded"
                              aria-label={`Quitar ${qf.fileName}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="p-5 border border-dashed border-slate-300 rounded-md text-center text-xs text-slate-500">
                  Seleccioná 1 o más archivos CSV de meses anteriores (podés agregar de a tandas antes de procesar). El período MMAA se detecta automáticamente del nombre del archivo o de su columna de fecha, y podés ajustarlo por fila.
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
                <label className="block lg:col-span-2">
                  <span className="text-slate-700 font-medium block mb-1">
                    Archivo CSV de despacho mensual (1 mes o histórico multi-mes)
                  </span>
                  <input
                    type="file"
                    accept=".csv,.txt,text/csv,text/plain"
                    onChange={handleFileChange}
                    className="block w-full text-xs text-slate-600 file:mr-2.5 file:py-1.5 file:px-3 file:rounded file:border file:border-slate-300 file:text-xs file:font-medium file:bg-white file:text-slate-700 hover:file:bg-slate-50"
                  />
                  {fileName && (
                    <span className="text-[11px] text-sky-800 font-mono mt-1 block truncate">
                      {fileName}
                    </span>
                  )}
                </label>

                <label className="block">
                  <span className="text-slate-700 font-medium block mb-1">
                    Período por defecto (AAAA-MM / MMAA)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="month"
                      value={monthInput}
                      onChange={(e) => syncMonthPeriod(e.target.value)}
                      className="flex-1 min-w-0 px-2 py-1.5 border border-slate-300 rounded font-mono text-slate-900 bg-white"
                    />
                    <input
                      type="text"
                      value={mmaaQuickInput}
                      onChange={(e) => handleMmaaQuickChange(e.target.value)}
                      placeholder="MMAA"
                      title="Ingreso rápido en formato MMAA (ej. 1025)"
                      className="w-16 px-2 py-1.5 border border-slate-300 rounded font-mono text-center text-sky-900 font-semibold bg-white"
                    />
                  </div>
                </label>

                <label className="block">
                  <span className="text-slate-700 font-medium block mb-1">
                    Corte Pareto Clase A (%)
                  </span>
                  <input
                    type="number"
                    min={50}
                    max={90}
                    value={aThresholdPct}
                    onChange={(e) => setAThresholdPct(Number(e.target.value) || 80)}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded font-mono tabular-nums text-slate-900 bg-white"
                  />
                </label>

                <label className="block">
                  <span className="text-slate-700 font-medium block mb-1">
                    Corte Pareto Clase B (%)
                  </span>
                  <input
                    type="number"
                    min={82}
                    max={99}
                    value={bThresholdPct}
                    onChange={(e) => setBThresholdPct(Number(e.target.value) || 95)}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded font-mono tabular-nums text-slate-900 bg-white"
                  />
                </label>
              </div>

              <label className="block text-xs">
                <span className="text-slate-700 font-medium block mb-1">
                  O pegá las filas del despacho detallado / consolidado mensual aquí (detecta fecha_despacho o mes/mmaa)
                </span>
                <textarea
                  rows={4}
                  value={csvText}
                  onChange={(e) => setCsvText(e.target.value)}
                  placeholder="local_destino,fecha_despacho,cod_interno,descripcion,uxc,cant_uc,cant_vent_recepcion,cant_desde_stock,descripcion_familia,desc_subuvn,coef_pallet,costo&#10;66,01/11/2026,179001,HOLANDA TIO PUJIO TRZ 1Kgs,1,2,0,2,QUESO PATEGRAS GONDOLA,Fiambres,45,&quot;15193,9&quot;"
                  className="w-full p-2.5 font-mono text-[11px] border border-slate-300 rounded text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-700"
                />
              </label>
            </>
          )}

          <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none pt-1">
            <input
              type="checkbox"
              checked={excludeEnvasesFromAbc}
              onChange={(e) => setExcludeEnvasesFromAbc(e.target.checked)}
              className="rounded border-slate-300 text-sky-800 focus:ring-sky-700"
            />
            <span>
              Excluir <span className="font-medium text-slate-900">Envases / Insumos</span> (ej. ENVASE IFCO) del cálculo Pareto ABC (se conservan en los totales del depósito)
            </span>
          </label>

          {errors.length > 0 && (
            <div className="p-3 bg-red-50 border border-red-200 rounded text-xs text-red-800 space-y-1">
              <div className="flex items-center gap-1.5 font-semibold">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>Revisá los archivos mensuales</span>
              </div>
              {errors.map((err, i) => (
                <div key={i}>{err}</div>
              ))}
            </div>
          )}

          <div className="flex justify-end gap-2">
            {snapshots.length > 0 && (
              <button
                type="button"
                onClick={() => setShowUploadPanel(false)}
                className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50"
              >
                Cancelar
              </button>
            )}
            <button
              type="submit"
              disabled={
                uploadMode === 'batch-history'
                  ? queuedFiles.length === 0
                  : !csvText.trim()
              }
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium text-white bg-sky-800 rounded hover:bg-sky-900 disabled:opacity-40"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>
                {uploadMode === 'batch-history'
                  ? `Incorporar ${queuedFiles.length} ${
                      queuedFiles.length === 1 ? 'Mes' : 'Meses'
                    } al Histórico`
                  : 'Procesar Consolidado y Calcular ABC'}
              </span>
            </button>
          </div>
        </form>
      )}

      {/* Empty state if no snapshot loaded yet */}
      {!activeSnapshot ? (
        <div className="bg-white border border-slate-200 rounded-md p-8 text-center space-y-2">
          <FileSpreadsheet className="w-8 h-8 text-slate-400 mx-auto" />
          <div className="text-sm font-medium text-slate-800">
            Sin consolidado mensual cargado todavía
          </div>
          <p className="text-xs text-slate-500 max-w-lg mx-auto">
            Descargá la plantilla mensual o subí el reporte de despachos del mes cerrado para obtener el ranking ABC Pareto real, la tendencia de cada SKU y las sucursales más críticas.
          </p>
        </div>
      ) : (
        <>
          {/* Snapshot Selector + Apply ABC Bar */}
          <div className="bg-white border border-slate-200 rounded-md p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-slate-500 font-medium">Período analizado:</span>
                <select
                  value={activeSnapshot.id}
                  onChange={(e) => setSelectedSnapshotId(e.target.value)}
                  className="px-2.5 py-1.5 border border-slate-300 rounded font-mono text-slate-900 bg-white"
                >
                  {orderedSnapshotsDesc.map((s) => (
                    <option key={s.id} value={s.id}>
                      {formatMonthWithMmaa(s.month)} · {s.fileName} ({s.totalDispatchedBoxes.toLocaleString('es-AR')} b.)
                    </option>
                  ))}
                </select>
                <span className="font-mono text-[11px] text-slate-500">
                  Pareto A ≤ {activeSnapshot.abcThresholds.aPct}% · B ≤ {activeSnapshot.abcThresholds.bPct}%
                </span>
                {activeSnapshot.sourceFormat === 'despacho_detallado' && (
                  <span className="font-mono tabular-nums text-[11px] text-slate-600">
                    Despacho detallado
                    {activeSnapshot.uniqueRoutesCount
                      ? ` · ${activeSnapshot.uniqueRoutesCount.toLocaleString('es-AR')} HR`
                      : ''}
                    {' · '}Desde stock {(activeSnapshot.totalFromStockBoxes || 0).toLocaleString('es-AR')} b.
                    {(activeSnapshot.totalFromReceptionBoxes || 0) > 0
                      ? ` / Vent. recepción ${(activeSnapshot.totalFromReceptionBoxes || 0).toLocaleString('es-AR')} b.`
                      : ''}
                    {(activeSnapshot.excludedEnvasesBoxes || 0) > 0
                      ? ` · Envases/Insumos fuera ABC: ${(activeSnapshot.excludedEnvasesBoxes || 0).toLocaleString('es-AR')} b.`
                      : ''}
                  </span>
                )}
                {activeSnapshot.excludedRowsCount !== undefined &&
                  activeSnapshot.excludedRowsCount > 0 && (
                    <span className="font-mono tabular-nums text-[11px] text-slate-600">
                      · Local {(activeSnapshot.excludedBranchCodes || ['6252']).join(', ')} fuera ABC:{' '}
                      {activeSnapshot.excludedRowsCount.toLocaleString('es-AR')} filas (
                      {(activeSnapshot.excludedDispatchedBoxes || 0).toLocaleString('es-AR')} b.)
                    </span>
                  )}
                {activeSnapshot.abcApplied && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 font-medium text-[11px]">
                    <CheckCircle2 className="w-3 h-3" />
                    ABC aplicado al stock
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => exportMonthlyAbcReconfigCsv(activeSnapshot)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Exportar Matriz ABC (.csv)</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onApplyAbcReconfiguration(activeSnapshot.id, {
                      updateDemandProfile,
                      demoteUnmatchedToC,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded hover:bg-emerald-800 whitespace-nowrap"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>
                    {activeSnapshot.abcApplied
                      ? 'Reaplicar ABC y Demanda al Stock'
                      : 'Aplicar Reconfiguración ABC al Stock'}
                  </span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-5 pt-2 border-t border-slate-100 text-xs text-slate-700">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={updateDemandProfile}
                  onChange={(e) => setUpdateDemandProfile(e.target.checked)}
                  className="rounded border-slate-300 text-sky-800"
                />
                <span>
                  Actualizar promedio mensual y peso por zona (Bahía/Comodoro/Valle/Zona) en el stock
                </span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={demoteUnmatchedToC}
                  onChange={(e) => setDemoteUnmatchedToC(e.target.checked)}
                  className="rounded border-slate-300 text-sky-800"
                />
                <span>Pasar a Clase C los SKUs del catálogo sin despachos en este archivo</span>
              </label>
            </div>
          </div>

          {/* Summary KPI Strip */}
          {stats && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-white border border-slate-200 rounded-md p-3.5">
                <div className="text-xs text-slate-500">Despacho Mensual Total (Depósito)</div>
                <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                  {activeSnapshot.totalDispatchedBoxes.toLocaleString('es-AR')} b.
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setSubTab('abc-trends');
                      setSkuFilter('all');
                      onOpenSkuList({
                        title: `SKUs en Consolidado Mensual (${activeSnapshot.month})`,
                        subtitle: `${activeSnapshot.uniqueSkusCount} SKUs con despachos en el período ${activeSnapshot.month}`,
                        skuIds: activeSnapshot.skuRecords.map((r) => r.skuId),
                        highlightMetric: 'demand',
                        extraItems: activeSnapshot.skuRecords.map((r) => ({
                          id: r.skuId,
                          name: r.name,
                          abc: r.suggestedAbc,
                          demandBoxes: r.dispatchedBoxes,
                          note: `Despachado ${activeSnapshot.month}: ${r.dispatchedBoxes.toLocaleString('es-AR')} b. · ABC ${r.previousAbc}→${r.suggestedAbc}`,
                        })),
                      });
                    }}
                    title="Ver listado de SKUs incluidos en el análisis ABC mensual"
                    className="text-sky-800 hover:text-sky-950 font-semibold hover:underline underline-offset-2 cursor-pointer"
                  >
                    {activeSnapshot.uniqueSkusCount} SKUs ABC
                  </button>
                  <span aria-hidden="true">·</span>
                  <span>Fill Rate {activeSnapshot.overallFillRatePct}%</span>
                </div>
                {activeSnapshot.excludedDispatchedBoxes !== undefined &&
                  activeSnapshot.excludedDispatchedBoxes > 0 && (
                    <div className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                      Base ABC: {(activeSnapshot.abcTotalDispatchedBoxes ?? 0).toLocaleString('es-AR')} b. · Local 6252:{' '}
                      {activeSnapshot.excludedDispatchedBoxes.toLocaleString('es-AR')} b.
                    </div>
                  )}
              </div>

              <div className="bg-white border border-slate-200 rounded-md p-3.5">
                <div className="text-xs text-slate-500">Reconfiguración ABC</div>
                <button
                  type="button"
                  onClick={() => {
                    setSubTab('abc-trends');
                    setSkuFilter('changed');
                    const changedRecs = activeSnapshot.skuRecords.filter(
                      (r) => r.previousAbc !== r.suggestedAbc
                    );
                    onOpenSkuList({
                      title: `SKUs que Cambian de Clase ABC (${activeSnapshot.month})`,
                      subtitle: 'Referencias cuya clasificación Pareto mensual difiere de su clase ABC actual',
                      skuIds: changedRecs.map((r) => r.skuId),
                      highlightMetric: 'demand',
                      extraItems: changedRecs.map((r) => ({
                        id: r.skuId,
                        name: r.name,
                        abc: r.suggestedAbc,
                        demandBoxes: r.dispatchedBoxes,
                        note: `Reclasificación sugerida: Clase ${r.previousAbc} → Clase ${r.suggestedAbc}`,
                      })),
                    });
                  }}
                  title="Ver listado de SKUs que cambian de clase ABC"
                  className="text-xl font-bold font-mono tabular-nums text-sky-900 hover:text-sky-700 hover:underline underline-offset-4 mt-1 cursor-pointer block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 rounded-xs"
                >
                  {stats.changed} cambios
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSubTab('abc-trends');
                    setSkuFilter('up-to-a');
                    const upToARecs = activeSnapshot.skuRecords.filter(
                      (r) => r.suggestedAbc === 'A' && r.previousAbc !== 'A'
                    );
                    onOpenSkuList({
                      title: `SKUs que Suben a Clase A (${activeSnapshot.month})`,
                      subtitle: 'Artículos promovidos a alta rotación por Pareto mensual',
                      skuIds: upToARecs.map((r) => r.skuId),
                      highlightMetric: 'demand',
                      extraItems: upToARecs.map((r) => ({
                        id: r.skuId,
                        name: r.name,
                        abc: r.suggestedAbc,
                        demandBoxes: r.dispatchedBoxes,
                        note: `Sube de Clase ${r.previousAbc} → Clase A (${r.sharePct}% del volumen)`,
                      })),
                    });
                  }}
                  title="Ver listado de artículos que suben a Clase A"
                  className="text-[11px] text-slate-600 hover:text-sky-800 hover:underline underline-offset-2 mt-0.5 font-mono tabular-nums cursor-pointer block"
                >
                  {stats.upToA} artículos suben a Clase A
                </button>
              </div>

              <div className="bg-white border border-slate-200 rounded-md p-3.5">
                <div className="text-xs text-slate-500">Artículos en Alza (≥ +10%)</div>
                <button
                  type="button"
                  onClick={() => {
                    setSubTab('abc-trends');
                    setSkuFilter('rising');
                    const risingRecs = activeSnapshot.skuRecords.filter(
                      (r) => r.trendDirection === 'up'
                    );
                    onOpenSkuList({
                      title: `SKUs en Alza ≥ +10% (${activeSnapshot.month})`,
                      subtitle: 'Artículos con crecimiento significativo de salida mensual',
                      skuIds: risingRecs.map((r) => r.skuId),
                      highlightMetric: 'demand',
                      extraItems: risingRecs.map((r) => ({
                        id: r.skuId,
                        name: r.name,
                        abc: r.suggestedAbc,
                        demandBoxes: r.dispatchedBoxes,
                        note: `Tendencia +${r.trendPct ?? 0}% (${r.dispatchedBoxes.toLocaleString('es-AR')} b. despachados)`,
                      })),
                    });
                  }}
                  title="Ver listado de SKUs en alza"
                  className="text-xl font-bold font-mono tabular-nums text-emerald-700 hover:text-emerald-800 hover:underline underline-offset-4 mt-1 cursor-pointer block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 rounded-xs"
                >
                  {stats.rising} SKUs
                </button>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Crecimiento de demanda mensual
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-md p-3.5">
                <div className="text-xs text-slate-500">Sucursales Más Críticas</div>
                <div
                  className={`text-xl font-bold font-mono tabular-nums mt-1 ${
                    stats.criticalBranches > 0 ? 'text-red-700' : 'text-emerald-700'
                  }`}
                >
                  {stats.criticalBranches} / {activeSnapshot.uniqueBranchesCount}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Fill Rate &lt; 94% o ≥ 5 quiebres
                </div>
              </div>
            </div>
          )}

          {/* Sub-Tabs */}
          <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2">
            {[
              {
                id: 'abc-trends' as MonthlySubTab,
                label: 'Reconfiguración ABC y Tendencias',
                icon: <TrendingUp className="w-3.5 h-3.5" />,
              },
              {
                id: 'sku-history' as MonthlySubTab,
                label: 'Histórico por SKU',
                icon: <History className="w-3.5 h-3.5" />,
              },
              {
                id: 'mmaa-patterns' as MonthlySubTab,
                label: 'Patrones MMAA',
                icon: <CalendarRange className="w-3.5 h-3.5" />,
              },
              {
                id: 'critical-branches' as MonthlySubTab,
                label: `Sucursales Más Críticas (${activeSnapshot.branchRecords.length})`,
                icon: <Building2 className="w-3.5 h-3.5" />,
              },
              {
                id: 'zones-demand' as MonthlySubTab,
                label: 'Demanda por Zona',
                icon: <BarChart3 className="w-3.5 h-3.5" />,
              },
              {
                id: 'multi-month' as MonthlySubTab,
                label: `Meses Cargados (${orderedSnapshotsDesc.length})`,
                icon: <Files className="w-3.5 h-3.5" />,
              },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  subTab === t.id
                    ? 'bg-sky-800 text-white'
                    : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            ))}
          </div>

          {/* TAB: SKU Longitudinal History & Multi-Month Trends */}
          {subTab === 'sku-history' && (
            <SkuHistoryTrendsPanel
              snapshots={orderedSnapshotsDesc}
              skus={skus}
              onSelectSku={onSelectSku}
              onOpenSkuList={onOpenSkuList}
              onOpenHistoricalUpload={openHistoricalUpload}
            />
          )}

          {/* TAB: MMAA Patterns & Direct Period Comparator */}
          {subTab === 'mmaa-patterns' && (
            <MmaaPatternsPanel
              snapshots={orderedSnapshotsDesc}
              skus={skus}
              onSelectSku={onSelectSku}
              onOpenSkuList={onOpenSkuList}
              onOpenHistoricalUpload={openHistoricalUpload}
            />
          )}

          {/* TAB 1: ABC & Trends */}
          {subTab === 'abc-trends' && (
            <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
              <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    { key: 'all' as SkuFilterMode, label: 'Todos' },
                    { key: 'changed' as SkuFilterMode, label: 'Cambian ABC' },
                    { key: 'up-to-a' as SkuFilterMode, label: 'Suben a Clase A' },
                    { key: 'downgraded' as SkuFilterMode, label: 'Bajan de ABC' },
                    { key: 'rising' as SkuFilterMode, label: 'En Alza ≥10%' },
                    { key: 'falling' as SkuFilterMode, label: 'En Baja ≤-10%' },
                  ].map((f) => (
                    <button
                      key={f.key}
                      type="button"
                      onClick={() => setSkuFilter(f.key)}
                      className={`px-2.5 py-1 text-xs rounded border whitespace-nowrap ${
                        skuFilter === f.key
                          ? 'bg-sky-50 border-sky-300 text-sky-900 font-semibold'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <div className="relative w-full sm:w-64">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar SKU o producto..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded text-slate-900 placeholder:text-slate-400"
                  />
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                      <th className="py-2.5 px-3">Artículo</th>
                      <th className="py-2.5 px-3 text-right">Despachado</th>
                      <th className="py-2.5 px-3 text-right">Pareto Acum.</th>
                      <th className="py-2.5 px-3 text-right">Tendencia</th>
                      <th className="py-2.5 px-3 text-center">ABC Actual → Nuevo</th>
                      <th className="py-2.5 px-3 text-right">Quiebres</th>
                      <th className="py-2.5 px-3">Recomendación Slotting</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredSkus.slice(0, 120).map((r) => {
                      const catalogItem = skuMap.get(r.skuId.toUpperCase());
                      const changed = r.previousAbc !== r.suggestedAbc;
                      const needsSlottingReview =
                        r.suggestedAbc === 'A' &&
                        catalogItem &&
                        catalogItem.pickingCapacity < 48;

                      return (
                        <tr
                          key={r.skuId}
                          onClick={() => catalogItem && onSelectSku(catalogItem.id)}
                          className={
                            catalogItem
                              ? 'hover:bg-slate-50 cursor-pointer'
                              : 'hover:bg-slate-50'
                          }
                        >
                          <td className="py-2.5 px-3">
                            <div>
                              <span className="font-mono text-slate-500 mr-2">{r.skuId}</span>
                              <span className="font-medium text-slate-900">{r.name}</span>
                            </div>
                            {(r.subUvn || r.family) && (
                              <div className="text-[11px] text-slate-500 mt-0.5">
                                {[r.subUvn, r.family].filter(Boolean).join(' · ')}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                            <div className="font-semibold text-slate-900">
                              {r.dispatchedBoxes.toLocaleString('es-AR')}
                            </div>
                            {r.fromReceptionBoxes !== undefined && r.fromReceptionBoxes > 0 && (
                              <div className="text-[10px] text-slate-500 font-normal">
                                Stock {(r.fromStockBoxes || 0).toLocaleString('es-AR')} / Recep.{' '}
                                {r.fromReceptionBoxes.toLocaleString('es-AR')}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                            {r.cumulativePct}% ({r.sharePct}%)
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                            {r.trendPct === null ? (
                              <span className="text-sky-700">Nuevo</span>
                            ) : (
                              <span
                                className={`inline-flex items-center justify-end gap-0.5 font-medium ${
                                  r.trendDirection === 'up'
                                    ? 'text-emerald-700'
                                    : r.trendDirection === 'down'
                                      ? 'text-amber-700'
                                      : 'text-slate-600'
                                }`}
                              >
                                {r.trendDirection === 'up' ? (
                                  <ArrowUpRight className="w-3.5 h-3.5" />
                                ) : r.trendDirection === 'down' ? (
                                  <ArrowDownRight className="w-3.5 h-3.5" />
                                ) : (
                                  <Minus className="w-3 h-3" />
                                )}
                                {r.trendPct > 0 ? `+${r.trendPct}%` : `${r.trendPct}%`}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <div className="inline-flex items-center gap-1.5 font-mono">
                              <span
                                className={`px-1.5 py-0.5 rounded border text-[11px] font-semibold ${ABC_BADGE[r.previousAbc]}`}
                              >
                                {r.previousAbc}
                              </span>
                              <ArrowRight className="w-3 h-3 text-slate-400" />
                              <span
                                className={`px-1.5 py-0.5 rounded border text-[11px] font-semibold ${
                                  ABC_BADGE[r.suggestedAbc]
                                } ${changed ? 'ring-2 ring-sky-500/40' : ''}`}
                              >
                                {r.suggestedAbc}
                              </span>
                            </div>
                          </td>
                          <td
                            className={`py-2.5 px-3 text-right font-mono tabular-nums ${
                              r.stockoutCount > 0 ? 'text-red-700 font-semibold' : 'text-slate-500'
                            }`}
                          >
                            {r.stockoutCount}
                          </td>
                          <td className="py-2.5 px-3 text-[11px] text-slate-600">
                            {needsSlottingReview
                              ? 'Subió a Clase A con slot chico: reubicar a Calle 1 impar N1–N2 o Calle 2 N1'
                              : changed && r.suggestedAbc === 'A'
                                ? 'Promover a picking frontal / ampliar buffer'
                                : r.stockoutCount >= 3
                                  ? 'Revisar stock mínimo por quiebres reiterados'
                                  : 'Sin observación'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 2: Critical Branches */}
          {subTab === 'critical-branches' && (
            <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
              <div className="p-4 border-b border-slate-200">
                <h3 className="text-xs font-semibold text-slate-900">
                  Ranking de Sucursales Más Críticas (por Fill Rate, Bultos Faltantes y Quiebres)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Identifica dónde ajustar días de entrega, reforzar armado de olas o priorizar reposición antes del corte.
                </p>
              </div>
              {activeSnapshot.branchRecords.length === 0 ? (
                <div className="p-6 text-xs text-slate-500 text-center">
                  El archivo importado no incluyó columna <code className="font-mono">sucursal</code>. Incluí el código de sucursal en el CSV para rankear sucursales críticas.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                        <th className="py-2.5 px-3">Sucursal</th>
                        <th className="py-2.5 px-3">Zona</th>
                        <th className="py-2.5 px-3 text-right">Pedidos</th>
                        <th className="py-2.5 px-3 text-right">Despachados</th>
                        <th className="py-2.5 px-3 text-right">Faltante</th>
                        <th className="py-2.5 px-3 text-right">Fill Rate</th>
                        <th className="py-2.5 px-3 text-right">Quiebres</th>
                        <th className="py-2.5 px-3">Estado</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {activeSnapshot.branchRecords.map((b) => {
                        const unmet = Math.max(0, b.requestedBoxes - b.dispatchedBoxes);
                        const isCritical = b.fillRatePct < 94 || b.stockoutCount >= 5;
                        const isWarn = !isCritical && (b.fillRatePct < 97 || b.stockoutCount >= 2);
                        return (
                          <tr key={b.branchCode} className="hover:bg-slate-50">
                            <td className="py-2.5 px-3 font-medium text-slate-900">
                              <span className="font-mono text-slate-500 mr-2">{b.branchCode}</span>
                              {b.branchName}
                              {b.excludedFromAbc && (
                                <span className="ml-2 px-1.5 py-0.5 text-[10px] font-medium rounded bg-slate-100 border border-slate-200 text-slate-600">
                                  Solo estadísticas (sin ABC)
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-slate-700">{b.zoneName}</td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                              {b.requestedBoxes.toLocaleString('es-AR')}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                              {b.dispatchedBoxes.toLocaleString('es-AR')}
                            </td>
                            <td
                              className={`py-2.5 px-3 text-right font-mono tabular-nums ${
                                unmet > 0 ? 'text-red-700 font-semibold' : 'text-slate-400'
                              }`}
                            >
                              {unmet > 0 ? `-${unmet.toLocaleString('es-AR')}` : '0'}
                            </td>
                            <td
                              className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold ${
                                isCritical
                                  ? 'text-red-700'
                                  : isWarn
                                    ? 'text-amber-700'
                                    : 'text-emerald-700'
                              }`}
                            >
                              {b.fillRatePct}%
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800">
                              {b.stockoutCount}
                            </td>
                            <td className="py-2.5 px-3">
                              {isCritical ? (
                                <span className="inline-flex items-center gap-1 text-red-700 font-medium">
                                  <AlertTriangle className="w-3.5 h-3.5" />
                                  Crítica · Reforzar ola / días
                                </span>
                              ) : isWarn ? (
                                <span className="text-amber-700 font-medium">En seguimiento</span>
                              ) : (
                                <span className="text-emerald-700 font-medium">Estable</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: Demand by Zone */}
          {subTab === 'zones-demand' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {[
                { id: 'G1', label: 'Bahía' },
                { id: 'G2', label: 'Comodoro' },
                { id: 'G3', label: 'Valle' },
                { id: 'G4', label: 'Zona' },
              ].map((z) => {
                const zData = activeSnapshot.zoneTotals[z.id] || {
                  dispatched: 0,
                  requested: 0,
                  stockouts: 0,
                };
                const share =
                  activeSnapshot.totalDispatchedBoxes > 0
                    ? Number(
                        ((zData.dispatched / activeSnapshot.totalDispatchedBoxes) * 100).toFixed(1)
                      )
                    : 0;
                const fill =
                  zData.requested > 0
                    ? Number(((zData.dispatched / zData.requested) * 100).toFixed(1))
                    : 100;
                return (
                  <div
                    key={z.id}
                    className="bg-white border border-slate-200 rounded-md p-4 space-y-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-slate-900">{z.label}</span>
                      <span className="text-xs font-mono tabular-nums text-sky-800 font-semibold">
                        {share}% del total
                      </span>
                    </div>
                    <div className="w-full h-2 bg-slate-100 rounded overflow-hidden">
                      <div
                        className="h-full bg-sky-700"
                        style={{ width: `${Math.min(100, share)}%` }}
                      />
                    </div>
                    <div className="space-y-1 text-xs font-mono tabular-nums text-slate-600 pt-1">
                      <div className="flex justify-between">
                        <span>Despachado:</span>
                        <strong className="text-slate-900">
                          {zData.dispatched.toLocaleString('es-AR')} b.
                        </strong>
                      </div>
                      <div className="flex justify-between">
                        <span>Fill Rate:</span>
                        <strong className={fill < 95 ? 'text-amber-700' : 'text-emerald-700'}>
                          {fill}%
                        </strong>
                      </div>
                      <div className="flex justify-between">
                        <span>Quiebres:</span>
                        <strong className={zData.stockouts > 0 ? 'text-red-700' : 'text-slate-800'}>
                          {zData.stockouts}
                        </strong>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* TAB 6: Loaded Months Archive */}
          {subTab === 'multi-month' && (
            <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
              <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-xs font-semibold text-slate-900">
                    Archivo de Consolidados Mensuales Cargados (hasta 36 meses)
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Hacé clic en un mes para activarlo en el tablero ABC o agregá consolidados de meses anteriores para enriquecer el histórico por SKU y los patrones MMAA.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openHistoricalUpload}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-sky-900 bg-sky-50 border border-sky-200 rounded hover:bg-sky-100 whitespace-nowrap"
                >
                  <Files className="w-3.5 h-3.5" />
                  <span>Sumar Meses Anteriores</span>
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                      <th className="py-2.5 px-3">MMAA</th>
                      <th className="py-2.5 px-3">Período</th>
                      <th className="py-2.5 px-3">Archivo</th>
                      <th className="py-2.5 px-3 text-right">Bultos Despachados</th>
                      <th className="py-2.5 px-3 text-right">Var. vs Mes Ant.</th>
                      <th className="py-2.5 px-3 text-right">Fill Rate</th>
                      <th className="py-2.5 px-3 text-right">Quiebres</th>
                      <th className="py-2.5 px-3 text-right">SKUs</th>
                      <th className="py-2.5 px-3">ABC</th>
                      <th className="py-2.5 px-3 text-right">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {orderedSnapshotsDesc.map((s, idx) => {
                      const prevSnap = orderedSnapshotsDesc[idx + 1] || null;
                      const momPct =
                        prevSnap && prevSnap.totalDispatchedBoxes > 0
                          ? Number(
                              (
                                ((s.totalDispatchedBoxes - prevSnap.totalDispatchedBoxes) /
                                  prevSnap.totalDispatchedBoxes) *
                                100
                              ).toFixed(1)
                            )
                          : null;
                      return (
                        <tr
                          key={s.id}
                          onClick={() => setSelectedSnapshotId(s.id)}
                          className={`cursor-pointer hover:bg-slate-50 ${
                            s.id === activeSnapshot.id ? 'bg-sky-50/50' : ''
                          }`}
                        >
                          <td className="py-2.5 px-3 font-mono font-bold text-sky-900">
                            {formatMonthToMmaa(s.month)}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-slate-800 whitespace-nowrap">
                            {s.month} · {formatMonthHuman(s.month)}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-slate-600 max-w-[200px] truncate">
                            {s.fileName}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                            {s.totalDispatchedBoxes.toLocaleString('es-AR')}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                            {momPct === null ? (
                              <span className="text-slate-400">—</span>
                            ) : (
                              <span
                                className={
                                  momPct >= 0
                                    ? 'text-emerald-700 font-semibold'
                                    : 'text-red-700 font-semibold'
                                }
                              >
                                {momPct > 0 ? `+${momPct}%` : `${momPct}%`}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                            {s.overallFillRatePct}%
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-red-700">
                            {s.totalStockouts}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedSnapshotId(s.id);
                                onOpenSkuList({
                                  title: `SKUs del Período ${formatMonthWithMmaa(s.month)}`,
                                  subtitle: `${s.uniqueSkusCount} SKUs en ${s.fileName} (${s.totalDispatchedBoxes.toLocaleString('es-AR')} bultos)`,
                                  skuIds: s.skuRecords.map((r) => r.skuId),
                                  highlightMetric: 'demand',
                                  extraItems: s.skuRecords.map((r) => ({
                                    id: r.skuId,
                                    name: r.name,
                                    abc: r.suggestedAbc,
                                    demandBoxes: r.dispatchedBoxes,
                                    note: `Despachado ${formatMonthToMmaa(s.month)}: ${r.dispatchedBoxes.toLocaleString('es-AR')} b. · ABC ${r.suggestedAbc}`,
                                  })),
                                });
                              }}
                              title={`Ver listado de SKUs de ${s.month}`}
                              className="font-semibold text-sky-800 hover:text-sky-950 hover:underline underline-offset-2 cursor-pointer"
                            >
                              {s.uniqueSkusCount}
                            </button>
                          </td>
                          <td className="py-2.5 px-3">
                            {s.abcApplied ? (
                              <span className="text-emerald-700 font-medium">Aplicado</span>
                            ) : (
                              <span className="text-slate-500">Pendiente</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteMonthlySnapshot(s.id);
                              }}
                              title={`Eliminar período ${s.month} del histórico`}
                              className="p-1 text-slate-400 hover:text-red-700 rounded"
                              aria-label={`Eliminar período ${s.month}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
