import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Upload,
  Download,
  AlertCircle,
  Check,
  Boxes,
  Search,
  ArrowLeft,
  ArrowRight,
  AlertTriangle,
} from 'lucide-react';
import {
  LogisticsDataRecord,
  LogisticsImportStats,
  MissingLogisticsPromptItem,
  SkuItem,
} from '../types/logistics';
import {
  downloadLogisticsTemplateCsv,
  parseLogisticsDataCsv,
} from '../utils/csvHelper';
import {
  analyzeLogisticsImportDiff,
  buildResolvedConflictRecord,
  ConflictResolutionMap,
  FieldChoice,
  formatLogisticsFieldDelta,
  formatLogisticsFieldValue,
  LOGISTICS_FIELD_MAP,
  LogisticsFieldKey,
  LogisticsSkuConflict,
  resolveLogisticsImport,
} from '../engine/logisticsDiff';

/* =========================================================================
 * 1. Modal: Importar archivo de Datos Logísticos (.csv) con Resolución de Diferencias
 * ========================================================================= */

type ConflictFilterStatus = 'all' | 'pending' | 'current' | 'incoming' | 'mixed';

interface LogisticsCsvImportModalProps {
  isOpen: boolean;
  existingSkus: SkuItem[];
  existingLogisticsDb: Record<string, LogisticsDataRecord>;
  existingDbCount: number;
  onClose: () => void;
  onImportLogistics: (
    records: LogisticsDataRecord[],
    stats: LogisticsImportStats,
    fileName: string
  ) => void;
}

function getConflictDecisionStatus(
  conflict: LogisticsSkuConflict,
  skuChoices: Partial<Record<LogisticsFieldKey, FieldChoice>> | undefined
): 'pending' | 'current' | 'incoming' | 'mixed' {
  let chosenCurrent = 0;
  let chosenIncoming = 0;
  for (const diff of conflict.diffs) {
    const c = skuChoices?.[diff.field];
    if (c === 'current') chosenCurrent += 1;
    else if (c === 'incoming') chosenIncoming += 1;
    else return 'pending';
  }
  if (chosenCurrent === conflict.diffs.length) return 'current';
  if (chosenIncoming === conflict.diffs.length) return 'incoming';
  return 'mixed';
}

export const LogisticsCsvImportModal: React.FC<LogisticsCsvImportModalProps> = ({
  isOpen,
  existingSkus,
  existingLogisticsDb,
  existingDbCount,
  onClose,
  onImportLogistics,
}) => {
  const [csvText, setCsvText] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [step, setStep] = useState<'upload' | 'resolve'>('upload');
  const [choices, setChoices] = useState<ConflictResolutionMap>({});
  const [conflictSearch, setConflictSearch] = useState('');
  const [conflictFilter, setConflictFilter] = useState<ConflictFilterStatus>('all');
  const [showAllConflicts, setShowAllConflicts] = useState(false);

  const preview = useMemo(() => {
    if (!csvText.trim()) return null;
    const parsed = parseLogisticsDataCsv(csvText);
    const catalogSet = new Set(existingSkus.map((s) => s.id.toUpperCase()));
    let matchedInCatalog = 0;
    for (const r of parsed.rows) {
      if (catalogSet.has(r.skuId.toUpperCase())) matchedInCatalog += 1;
    }
    const diffAnalysis = analyzeLogisticsImportDiff(
      parsed.rows,
      existingLogisticsDb,
      existingSkus
    );
    return { ...parsed, matchedInCatalog, diffAnalysis };
  }, [csvText, existingSkus, existingLogisticsDb]);

  // Reset resolution state if file text changes while back in upload step
  useEffect(() => {
    setChoices({});
    setConflictSearch('');
    setConflictFilter('all');
    setShowAllConflicts(false);
    if (!csvText.trim()) {
      setStep('upload');
    }
  }, [csvText]);

  const conflictMetrics = useMemo(() => {
    const conflicts = preview?.diffAnalysis.conflicts ?? [];
    let decidedFields = 0;
    let totalFields = 0;
    let pendingSkus = 0;
    let currentSkus = 0;
    let incomingSkus = 0;
    let mixedSkus = 0;

    for (const conflict of conflicts) {
      const skuChoices = choices[conflict.skuKey];
      for (const diff of conflict.diffs) {
        totalFields += 1;
        if (skuChoices?.[diff.field]) {
          decidedFields += 1;
        }
      }
      const status = getConflictDecisionStatus(conflict, skuChoices);
      if (status === 'pending') pendingSkus += 1;
      else if (status === 'current') currentSkus += 1;
      else if (status === 'incoming') incomingSkus += 1;
      else mixedSkus += 1;
    }

    return {
      decidedFields,
      totalFields,
      pendingFields: totalFields - decidedFields,
      pendingSkus,
      currentSkus,
      incomingSkus,
      mixedSkus,
    };
  }, [preview, choices]);

  const filteredConflicts = useMemo(() => {
    const conflicts = preview?.diffAnalysis.conflicts ?? [];
    const q = conflictSearch.trim().toLowerCase();
    return conflicts.filter((conflict) => {
      if (q) {
        const matchesQuery =
          conflict.skuId.toLowerCase().includes(q) ||
          conflict.displayName.toLowerCase().includes(q);
        if (!matchesQuery) return false;
      }
      if (conflictFilter === 'all') return true;
      const status = getConflictDecisionStatus(conflict, choices[conflict.skuKey]);
      return status === conflictFilter;
    });
  }, [preview, conflictSearch, conflictFilter, choices]);

  if (!isOpen) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      setCsvText(String(reader.result || ''));
      setErrors([]);
      setStep('upload');
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleResetAndClose = () => {
    setCsvText('');
    setFileName(null);
    setErrors([]);
    setStep('upload');
    setChoices({});
    setConflictSearch('');
    setConflictFilter('all');
    setShowAllConflicts(false);
    onClose();
  };

  const handleSelectFieldChoice = (
    skuKey: string,
    field: LogisticsFieldKey,
    choice: FieldChoice
  ) => {
    setChoices((prev) => ({
      ...prev,
      [skuKey]: {
        ...(prev[skuKey] || {}),
        [field]: choice,
      },
    }));
  };

  const handleSelectSkuChoice = (
    conflict: LogisticsSkuConflict,
    choice: FieldChoice
  ) => {
    const nextSkuChoices: Partial<Record<LogisticsFieldKey, FieldChoice>> = {};
    for (const diff of conflict.diffs) {
      nextSkuChoices[diff.field] = choice;
    }
    setChoices((prev) => ({
      ...prev,
      [conflict.skuKey]: nextSkuChoices,
    }));
  };

  const handleBulkChoiceAll = (choice: FieldChoice) => {
    const conflicts = preview?.diffAnalysis.conflicts ?? [];
    const next: ConflictResolutionMap = {};
    for (const conflict of conflicts) {
      const skuMap: Partial<Record<LogisticsFieldKey, FieldChoice>> = {};
      for (const diff of conflict.diffs) {
        skuMap[diff.field] = choice;
      }
      next[conflict.skuKey] = skuMap;
    }
    setChoices(next);
  };

  const handlePreserveCurrentWhenIncomingEmpty = () => {
    const conflicts = preview?.diffAnalysis.conflicts ?? [];
    setChoices((prev) => {
      const next: ConflictResolutionMap = { ...prev };
      for (const conflict of conflicts) {
        const currentSkuMap = { ...(next[conflict.skuKey] || {}) };
        let changed = false;
        for (const diff of conflict.diffs) {
          if (diff.currentValue !== undefined && diff.incomingValue === undefined) {
            currentSkuMap[diff.field] = 'current';
            changed = true;
          }
        }
        if (changed) {
          next[conflict.skuKey] = currentSkuMap;
        }
      }
      return next;
    });
  };

  const handleUploadStepSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!preview || preview.rows.length === 0) {
      const parsed = parseLogisticsDataCsv(csvText);
      setErrors(
        parsed.errors.length > 0
          ? parsed.errors
          : ['No se encontraron registros válidos de paletización.']
      );
      return;
    }

    if (preview.diffAnalysis.conflicts.length > 0) {
      setStep('resolve');
      return;
    }

    // No conflicts: import directly
    const { recordsToSave, resolutionSummary } = resolveLogisticsImport(
      preview.diffAnalysis,
      {}
    );
    onImportLogistics(
      recordsToSave,
      {
        ...preview.stats,
        resolution: resolutionSummary,
      },
      fileName || 'Pegado manual (Datos Logísticos)'
    );
    handleResetAndClose();
  };

  const handleConfirmResolution = () => {
    if (!preview || conflictMetrics.pendingFields > 0) return;
    const { recordsToSave, resolutionSummary } = resolveLogisticsImport(
      preview.diffAnalysis,
      choices
    );
    onImportLogistics(
      recordsToSave,
      {
        ...preview.stats,
        resolution: resolutionSummary,
      },
      fileName || 'Pegado manual (Datos Logísticos)'
    );
    handleResetAndClose();
  };

  const visibleConflicts = showAllConflicts
    ? filteredConflicts
    : filteredConflicts.slice(0, 60);
  const conflictsCount = preview?.diffAnalysis.conflicts.length ?? 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40"
      onClick={handleResetAndClose}
    >
      <div
        className={`w-full ${
          step === 'resolve' ? 'max-w-5xl' : 'max-w-2xl'
        } bg-white border border-slate-200 rounded-md overflow-hidden max-h-[92vh] flex flex-col`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900">
              {step === 'upload'
                ? 'Cargar Datos Logísticos y Paletización (.csv)'
                : 'Resolver Diferencias en Datos Logísticos'}
            </h2>
            {step === 'upload' ? (
              <p className="text-xs text-slate-500 mt-0.5">
                Actualiza la base logística ({existingDbCount.toLocaleString('es-AR')} artículos guardados) usada para decidir pallet completo en Clase A vs cantidad exacta en Clase B y C.
              </p>
            ) : (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                <span>
                  <strong className="text-amber-800">{conflictsCount}</strong> artículos con diferencias
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  <strong className="text-slate-800">{conflictMetrics.totalFields}</strong> campos a decidir
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  <strong className="text-emerald-700">
                    {preview?.diffAnalysis.newRecords.length ?? 0}
                  </strong>{' '}
                  nuevos se agregarán
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {preview?.diffAnalysis.unchangedRecords.length ?? 0} sin cambios
                </span>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={handleResetAndClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700"
            aria-label="Cerrar modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* STEP 1: Upload CSV */}
        {step === 'upload' && (
          <form onSubmit={handleUploadStepSubmit} className="p-6 space-y-4 overflow-y-auto">
            <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 bg-slate-50 border border-slate-200 rounded-md text-xs">
              <div className="text-slate-700 max-w-md">
                Compatible con el archivo <strong>Datos_logisticos</strong> (Articulo, UXC, Bulto por Camada, Camada por Pallet, Coef. de Pal., Altura, Ancho, Largo, Peso).
              </div>
              <button
                type="button"
                onClick={downloadLogisticsTemplateCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium text-sky-800 bg-white border border-slate-300 rounded hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Descargar Ejemplo</span>
              </button>
            </div>

            <label className="block text-xs">
              <span className="text-slate-700 font-medium block mb-1">
                Seleccionar archivo de Datos Logísticos (.csv / .txt)
              </span>
              <input
                type="file"
                accept=".csv,.txt,text/csv,text/plain"
                onChange={handleFileChange}
                className="block w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded file:border file:border-slate-300 file:text-xs file:font-medium file:bg-white file:text-slate-700 hover:file:bg-slate-50"
              />
              {fileName && (
                <span className="text-[11px] text-sky-800 font-mono mt-1 block truncate">
                  Archivo cargado: {fileName}
                </span>
              )}
            </label>

            <label className="block text-xs">
              <span className="text-slate-700 font-medium block mb-1">
                O pegá el contenido del archivo CSV directamente
              </span>
              <textarea
                rows={5}
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                placeholder={
                  'Datos_logisticos,,,,,,,,\nArticulo,UXC,Bulto por Camada,Camada por Pallet,Coef. de Pal.,Altura Bulto,Ancho Bulto,Largo Bulto,Peso Bulto\n100641 - SARDINAS PUGLISI ACEIT 170Grs,24,10,8,80,16.0 cm,16.0 cm,26.0 cm,4750 g'
                }
                className="w-full p-3 font-mono text-[11px] border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-700"
              />
            </label>

            {preview && preview.rows.length > 0 && (
              <div className="p-3.5 bg-sky-50 border border-sky-200 rounded-md text-xs text-sky-950 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 font-mono tabular-nums">
                  <div>
                    <strong>{preview.stats.uniqueSkus}</strong> artículos con paletización detectados
                    {preview.stats.duplicatesMerged > 0 && (
                      <span> · {preview.stats.duplicatesMerged} duplicados consolidados</span>
                    )}
                  </div>
                  <div className="text-sky-900">
                    Coinciden en catálogo actual: <strong>{preview.matchedInCatalog}</strong>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-sky-900 border-t border-sky-200/80 pt-2 font-mono tabular-nums">
                  <span>
                    Nuevos: <strong className="text-emerald-800">{preview.diffAnalysis.newRecords.length}</strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Sin cambios: <strong>{preview.diffAnalysis.unchangedRecords.length}</strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Con diferencias:{' '}
                    <strong className={conflictsCount > 0 ? 'text-amber-800' : 'text-slate-700'}>
                      {conflictsCount}
                    </strong>
                    {conflictsCount > 0 && (
                      <span> ({preview.diffAnalysis.totalDifferingFields} campos)</span>
                    )}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Con dimensiones/peso: <strong>{preview.stats.withDimensions}</strong>
                  </span>
                </div>
              </div>
            )}

            {preview && conflictsCount > 0 && (
              <div className="p-3.5 bg-amber-50 border border-amber-300 rounded-md text-xs text-amber-950 flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <div className="font-semibold text-amber-950">
                    Se detectaron {conflictsCount}{' '}
                    {conflictsCount === 1 ? 'artículo' : 'artículos'} con diferencias respecto a los datos cargados actualmente
                  </div>
                  <p className="text-amber-900 leading-relaxed">
                    Antes de guardar, te vamos a mostrar cada diferencia lado a lado para que elijas con qué dato quedarte (actual o del archivo nuevo), ya sea campo por campo, por artículo o en bloque.
                  </p>
                </div>
              </div>
            )}

            {errors.length > 0 && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-800 space-y-1">
                <div className="flex items-center gap-1.5 font-semibold">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>Avisos al procesar el archivo</span>
                </div>
                {errors.slice(0, 8).map((err, i) => (
                  <div key={i}>{err}</div>
                ))}
              </div>
            )}

            <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={handleResetAndClose}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={!csvText.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-sky-800 rounded-md hover:bg-sky-900 disabled:opacity-40 whitespace-nowrap"
              >
                {conflictsCount > 0 ? (
                  <>
                    <span>Revisar {conflictsCount} diferencias y elegir</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </>
                ) : (
                  <>
                    <Upload className="w-3.5 h-3.5" />
                    <span>Guardar Datos Logísticos</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}

        {/* STEP 2: Resolve Conflicts */}
        {step === 'resolve' && preview && (
          <div className="flex flex-col flex-1 min-h-0">
            {/* Toolbar: Search, Filter & Bulk Decision Controls */}
            <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 space-y-2.5 shrink-0">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative w-60">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={conflictSearch}
                      onChange={(e) => setConflictSearch(e.target.value)}
                      placeholder="Buscar código o artículo..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-sky-700"
                    />
                  </div>

                  <div className="inline-flex items-center gap-0.5 p-0.5 bg-slate-200/75 rounded-md text-[11px]">
                    {(
                      [
                        { id: 'all', label: `Todos (${conflictsCount})` },
                        { id: 'pending', label: `Pendientes (${conflictMetrics.pendingSkus})` },
                        { id: 'current', label: `Actual (${conflictMetrics.currentSkus})` },
                        { id: 'incoming', label: `Nuevo (${conflictMetrics.incomingSkus})` },
                        { id: 'mixed', label: `Mixto (${conflictMetrics.mixedSkus})` },
                      ] as Array<{ id: ConflictFilterStatus; label: string }>
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setConflictFilter(tab.id)}
                        className={`px-2.5 py-1 font-medium rounded transition-colors whitespace-nowrap font-mono tabular-nums ${
                          conflictFilter === tab.id
                            ? 'bg-white text-slate-900'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => handleBulkChoiceAll('current')}
                    className="px-3 py-1.5 font-medium text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-100 whitespace-nowrap"
                  >
                    Mantener todos actuales
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBulkChoiceAll('incoming')}
                    className="px-3 py-1.5 font-medium text-sky-900 bg-sky-50 border border-sky-300 rounded-md hover:bg-sky-100 whitespace-nowrap"
                  >
                    Usar todos los nuevos
                  </button>
                  {preview.diffAnalysis.hasEmptyIncomingOverExisting && (
                    <button
                      type="button"
                      onClick={handlePreserveCurrentWhenIncomingEmpty}
                      className="px-3 py-1.5 font-medium text-amber-900 bg-amber-50 border border-amber-300 rounded-md hover:bg-amber-100 whitespace-nowrap"
                      title="Mantiene el valor actual en todos los campos donde el archivo nuevo viene vacío"
                    >
                      Conservar actual si nuevo viene vacío
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Conflicts Scroll Area */}
            <div className="flex-1 overflow-y-auto divide-y divide-slate-200">
              {visibleConflicts.length === 0 ? (
                <div className="px-6 py-12 text-center text-xs text-slate-500">
                  No hay artículos que coincidan con el filtro seleccionado.
                </div>
              ) : (
                visibleConflicts.map((conflict) => {
                  const skuChoices = choices[conflict.skuKey];
                  const status = getConflictDecisionStatus(conflict, skuChoices);
                  const previewResolved =
                    status !== 'pending'
                      ? buildResolvedConflictRecord(
                          conflict,
                          skuChoices,
                          new Date().toISOString()
                        ).record
                      : null;
                  const coefMismatch =
                    previewResolved !== null &&
                    previewResolved.boxesPerLayer * previewResolved.layersPerPallet !==
                      previewResolved.boxesPerPallet;

                  return (
                    <div key={conflict.skuKey} className="px-6 py-4 space-y-3">
                      {/* SKU Conflict Header */}
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                            <span className="font-mono font-semibold text-slate-900">
                              {conflict.skuId}
                            </span>
                            <span className="font-medium text-slate-800 truncate max-w-md">
                              {conflict.displayName}
                            </span>
                            {conflict.inCurrentCatalog && (
                              <>
                                <span aria-hidden="true" className="text-slate-300">·</span>
                                <span className="text-[11px] font-medium text-sky-800">
                                  En catálogo actual
                                </span>
                              </>
                            )}
                            <span aria-hidden="true" className="text-slate-300">·</span>
                            <span
                              className={`text-[11px] font-medium ${
                                status === 'pending'
                                  ? 'text-amber-700'
                                  : status === 'incoming'
                                    ? 'text-sky-800'
                                    : status === 'mixed'
                                      ? 'text-emerald-700'
                                      : 'text-slate-600'
                              }`}
                            >
                              {status === 'pending'
                                ? 'Pendiente de elegir'
                                : status === 'incoming'
                                  ? 'Elegido: Archivo nuevo'
                                  : status === 'mixed'
                                    ? 'Elegido: Combinado'
                                    : 'Elegido: Dato actual'}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0 text-[11px]">
                          <button
                            type="button"
                            onClick={() => handleSelectSkuChoice(conflict, 'current')}
                            className={`px-2.5 py-1 rounded border font-medium transition-colors whitespace-nowrap ${
                              status === 'current'
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                            }`}
                          >
                            Todo actual
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSelectSkuChoice(conflict, 'incoming')}
                            className={`px-2.5 py-1 rounded border font-medium transition-colors whitespace-nowrap ${
                              status === 'incoming'
                                ? 'bg-sky-800 text-white border-sky-800'
                                : 'bg-white text-sky-900 border-sky-300 hover:bg-sky-50'
                            }`}
                          >
                            Todo nuevo
                          </button>
                        </div>
                      </div>

                      {/* Differing Fields Comparison Table */}
                      <div className="border border-slate-200 rounded-md overflow-hidden">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500 font-medium">
                            <tr>
                              <th className="py-2 px-3 w-52">Campo con diferencia</th>
                              <th className="py-2 px-3">Dato actual cargado</th>
                              <th className="py-2 px-3">Dato del archivo nuevo</th>
                              <th className="py-2 px-3 w-32 text-right">Selección</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {conflict.diffs.map((diff) => {
                              const meta = LOGISTICS_FIELD_MAP[diff.field];
                              const selected = skuChoices?.[diff.field];
                              const deltaLabel = formatLogisticsFieldDelta(
                                diff.field,
                                diff.currentValue,
                                diff.incomingValue
                              );

                              return (
                                <tr key={diff.field} className="bg-white">
                                  <td className="py-2 px-3 font-medium text-slate-700">
                                    {meta.label}
                                  </td>
                                  <td className="py-1.5 px-3">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleSelectFieldChoice(
                                          conflict.skuKey,
                                          diff.field,
                                          'current'
                                        )
                                      }
                                      className={`w-full flex items-center justify-between gap-2 px-3 py-1.5 rounded border text-left font-mono tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 ${
                                        selected === 'current'
                                          ? 'bg-slate-900 text-white border-slate-900 font-semibold'
                                          : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50 hover:border-slate-400'
                                      }`}
                                    >
                                      <span
                                        className={
                                          diff.currentValue === undefined &&
                                          selected !== 'current'
                                            ? 'text-slate-400 font-sans italic'
                                            : ''
                                        }
                                      >
                                        {formatLogisticsFieldValue(
                                          diff.field,
                                          diff.currentValue
                                        )}
                                      </span>
                                      {selected === 'current' ? (
                                        <Check className="w-3.5 h-3.5 shrink-0" />
                                      ) : (
                                        <span className="text-[10px] font-sans text-slate-400">
                                          Elegir
                                        </span>
                                      )}
                                    </button>
                                  </td>
                                  <td className="py-1.5 px-3">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleSelectFieldChoice(
                                          conflict.skuKey,
                                          diff.field,
                                          'incoming'
                                        )
                                      }
                                      className={`w-full flex items-center justify-between gap-2 px-3 py-1.5 rounded border text-left font-mono tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 ${
                                        selected === 'incoming'
                                          ? 'bg-sky-800 text-white border-sky-800 font-semibold'
                                          : 'bg-white text-slate-900 border-slate-300 hover:bg-sky-50 hover:border-sky-400'
                                      }`}
                                    >
                                      <span className="flex items-center gap-2 min-w-0">
                                        <span
                                          className={
                                            diff.incomingValue === undefined &&
                                            selected !== 'incoming'
                                              ? 'text-slate-400 font-sans italic'
                                              : ''
                                          }
                                        >
                                          {formatLogisticsFieldValue(
                                            diff.field,
                                            diff.incomingValue
                                          )}
                                        </span>
                                        {deltaLabel && (
                                          <span
                                            className={`text-[11px] ${
                                              selected === 'incoming'
                                                ? 'text-sky-100'
                                                : deltaLabel.startsWith('+')
                                                  ? 'text-emerald-700'
                                                  : 'text-amber-700'
                                            }`}
                                          >
                                            ({deltaLabel})
                                          </span>
                                        )}
                                      </span>
                                      {selected === 'incoming' ? (
                                        <Check className="w-3.5 h-3.5 shrink-0" />
                                      ) : (
                                        <span className="text-[10px] font-sans text-slate-400">
                                          Elegir
                                        </span>
                                      )}
                                    </button>
                                  </td>
                                  <td className="py-2 px-3 text-right text-[11px] font-medium whitespace-nowrap">
                                    {selected === 'current' ? (
                                      <span className="text-slate-800">Queda actual</span>
                                    ) : selected === 'incoming' ? (
                                      <span className="text-sky-800">Queda nuevo</span>
                                    ) : (
                                      <span className="text-amber-700">Sin elegir</span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      {/* Resulting Palletization Coherence Check */}
                      {previewResolved && (
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-600">
                          <div>
                            Resultado final: UXC{' '}
                            <strong className="text-slate-900">
                              {previewResolved.unitsPerBox}
                            </strong>{' '}
                            · Camada{' '}
                            <strong className="text-slate-900">
                              {previewResolved.boxesPerLayer}
                            </strong>{' '}
                            ×{' '}
                            <strong className="text-slate-900">
                              {previewResolved.layersPerPallet}
                            </strong>{' '}
                            = Coef.{' '}
                            <strong className="text-sky-900">
                              {previewResolved.boxesPerPallet} bultos/pallet
                            </strong>
                          </div>
                          {coefMismatch && (
                            <div className="text-amber-800 font-sans">
                              Aviso: {previewResolved.boxesPerLayer} ×{' '}
                              {previewResolved.layersPerPallet} ={' '}
                              {previewResolved.boxesPerLayer *
                                previewResolved.layersPerPallet}{' '}
                              difiere del Coef. elegido ({previewResolved.boxesPerPallet}).
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}

              {!showAllConflicts && filteredConflicts.length > 60 && (
                <div className="px-6 py-3 bg-slate-50 flex items-center justify-between gap-3 text-xs text-slate-600">
                  <span>
                    Mostrando 60 de {filteredConflicts.length} artículos con diferencias. Los botones masivos de arriba aplican a todos los artículos.
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowAllConflicts(true)}
                    className="px-3 py-1.5 font-medium text-sky-900 bg-white border border-slate-300 rounded hover:bg-slate-100 whitespace-nowrap"
                  >
                    Mostrar los {filteredConflicts.length} artículos
                  </button>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <button
                  type="button"
                  onClick={() => setStep('upload')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100 whitespace-nowrap"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Volver al archivo</span>
                </button>
                <div className="font-mono tabular-nums text-slate-600">
                  Decididos:{' '}
                  <strong
                    className={
                      conflictMetrics.pendingFields === 0
                        ? 'text-emerald-700'
                        : 'text-amber-800'
                    }
                  >
                    {conflictMetrics.decidedFields} / {conflictMetrics.totalFields}
                  </strong>{' '}
                  campos
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleResetAndClose}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100 whitespace-nowrap"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={conflictMetrics.pendingFields > 0}
                  onClick={handleConfirmResolution}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-sky-800 rounded-md hover:bg-sky-900 disabled:opacity-40 whitespace-nowrap"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>
                    {conflictMetrics.pendingFields > 0
                      ? `Faltan elegir ${conflictMetrics.pendingFields} ${
                          conflictMetrics.pendingFields === 1 ? 'campo' : 'campos'
                        }`
                      : 'Confirmar y Guardar Datos'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

/* =========================================================================
 * 2. Modal: Editar Datos de Paletización de un SKU
 * ========================================================================= */

interface EditPalletizationModalProps {
  sku: SkuItem | null;
  existingRecord?: LogisticsDataRecord;
  onClose: () => void;
  onSave: (record: LogisticsDataRecord) => void;
}

export const EditPalletizationModal: React.FC<EditPalletizationModalProps> = ({
  sku,
  existingRecord,
  onClose,
  onSave,
}) => {
  const [unitsPerBox, setUnitsPerBox] = useState(1);
  const [boxesPerLayer, setBoxesPerLayer] = useState(10);
  const [layersPerPallet, setLayersPerPallet] = useState(5);
  const [boxesPerPallet, setBoxesPerPallet] = useState(50);
  const [autoCoef, setAutoCoef] = useState(true);
  const [heightCm, setHeightCm] = useState('');
  const [widthCm, setWidthCm] = useState('');
  const [lengthCm, setLengthCm] = useState('');
  const [weightGrams, setWeightGrams] = useState('');

  useEffect(() => {
    if (!sku) return;
    const uxc = existingRecord?.unitsPerBox ?? sku.unitsPerBox ?? 1;
    const bpc = existingRecord?.boxesPerLayer ?? (sku.hasLogisticsData ? sku.boxesPerLayer : 10);
    const cpp =
      existingRecord?.layersPerPallet ??
      sku.layersPerPallet ??
      Math.max(1, Math.round((sku.boxesPerPallet || 50) / Math.max(1, bpc)));
    const coef = existingRecord?.boxesPerPallet ?? (sku.hasLogisticsData ? sku.boxesPerPallet : bpc * cpp);

    setUnitsPerBox(Math.max(1, uxc));
    setBoxesPerLayer(Math.max(1, bpc));
    setLayersPerPallet(Math.max(1, cpp));
    setBoxesPerPallet(Math.max(1, coef));
    setAutoCoef(bpc * cpp === coef);
    setHeightCm(
      existingRecord?.boxHeightCm !== undefined
        ? String(existingRecord.boxHeightCm)
        : sku.boxHeightCm !== undefined
          ? String(sku.boxHeightCm)
          : ''
    );
    setWidthCm(
      existingRecord?.boxWidthCm !== undefined
        ? String(existingRecord.boxWidthCm)
        : sku.boxWidthCm !== undefined
          ? String(sku.boxWidthCm)
          : ''
    );
    setLengthCm(
      existingRecord?.boxLengthCm !== undefined
        ? String(existingRecord.boxLengthCm)
        : sku.boxLengthCm !== undefined
          ? String(sku.boxLengthCm)
          : ''
    );
    setWeightGrams(
      existingRecord?.boxWeightGrams !== undefined
        ? String(existingRecord.boxWeightGrams)
        : sku.boxWeightGrams !== undefined
          ? String(sku.boxWeightGrams)
          : ''
    );
  }, [sku, existingRecord]);

  if (!sku) return null;

  const handleBoxesPerLayerChange = (val: number) => {
    const clean = Math.max(1, val || 1);
    setBoxesPerLayer(clean);
    if (autoCoef) {
      setBoxesPerPallet(clean * layersPerPallet);
    }
  };

  const handleLayersPerPalletChange = (val: number) => {
    const clean = Math.max(1, val || 1);
    setLayersPerPallet(clean);
    if (autoCoef) {
      setBoxesPerPallet(boxesPerLayer * clean);
    }
  };

  const handleCoefChange = (val: number) => {
    const clean = Math.max(1, val || 1);
    setBoxesPerPallet(clean);
    setAutoCoef(false);
  };

  const parseOptNum = (s: string) => {
    if (!s.trim()) return undefined;
    const n = Number(s.replace(',', '.').trim());
    return Number.isFinite(n) && n > 0 ? n : undefined;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      skuId: sku.id,
      name: sku.name,
      unitsPerBox: Math.max(1, Math.round(unitsPerBox)),
      boxesPerLayer: Math.max(1, Math.round(boxesPerLayer)),
      layersPerPallet: Math.max(1, Math.round(layersPerPallet)),
      boxesPerPallet: Math.max(1, Math.round(boxesPerPallet)),
      boxHeightCm: parseOptNum(heightCm),
      boxWidthCm: parseOptNum(widthCm),
      boxLengthCm: parseOptNum(lengthCm),
      boxWeightGrams: parseOptNum(weightGrams) ? Math.round(parseOptNum(weightGrams)!) : undefined,
      updatedAtIso: new Date().toISOString(),
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/35"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white border border-slate-200 rounded-md overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="text-xs font-mono text-slate-500">
              {sku.id} · Clase {sku.abc}
            </div>
            <h2 className="text-sm font-semibold text-slate-900 truncate mt-0.5">
              Editar Paletización — {sku.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 rounded"
            aria-label="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <label>
              <span className="text-slate-600 font-medium block mb-1">UXC (unid./bulto)</span>
              <input
                type="number"
                min={1}
                required
                value={unitsPerBox}
                onChange={(e) => setUnitsPerBox(Math.max(1, Number(e.target.value) || 1))}
                className="w-full px-3 py-2 font-mono tabular-nums border border-slate-300 rounded-md"
              />
            </label>
            <label>
              <span className="text-slate-600 font-medium block mb-1">Bulto por Camada</span>
              <input
                type="number"
                min={1}
                required
                value={boxesPerLayer}
                onChange={(e) => handleBoxesPerLayerChange(Number(e.target.value))}
                className="w-full px-3 py-2 font-mono tabular-nums border border-slate-300 rounded-md"
              />
            </label>
            <label>
              <span className="text-slate-600 font-medium block mb-1">Camada por Pallet</span>
              <input
                type="number"
                min={1}
                required
                value={layersPerPallet}
                onChange={(e) => handleLayersPerPalletChange(Number(e.target.value))}
                className="w-full px-3 py-2 font-mono tabular-nums border border-slate-300 rounded-md"
              />
            </label>
            <label>
              <span className="text-slate-600 font-medium block mb-1">
                Coef. de Pal. (bultos/pallet)
              </span>
              <input
                type="number"
                min={1}
                required
                value={boxesPerPallet}
                onChange={(e) => handleCoefChange(Number(e.target.value))}
                className="w-full px-3 py-2 font-mono tabular-nums font-semibold text-sky-900 bg-sky-50/60 border border-sky-300 rounded-md"
              />
            </label>
          </div>

          <div className="border-t border-slate-200 pt-3">
            <div className="text-slate-600 font-medium mb-2">
              Dimensiones y Peso del Bulto (opcional)
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <label>
                <span className="text-[11px] text-slate-500 block mb-1">Altura (cm)</span>
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  value={heightCm}
                  onChange={(e) => setHeightCm(e.target.value)}
                  placeholder="16.0"
                  className="w-full px-2.5 py-1.5 font-mono tabular-nums border border-slate-300 rounded-md"
                />
              </label>
              <label>
                <span className="text-[11px] text-slate-500 block mb-1">Ancho (cm)</span>
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  value={widthCm}
                  onChange={(e) => setWidthCm(e.target.value)}
                  placeholder="26.0"
                  className="w-full px-2.5 py-1.5 font-mono tabular-nums border border-slate-300 rounded-md"
                />
              </label>
              <label>
                <span className="text-[11px] text-slate-500 block mb-1">Largo (cm)</span>
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  value={lengthCm}
                  onChange={(e) => setLengthCm(e.target.value)}
                  placeholder="35.0"
                  className="w-full px-2.5 py-1.5 font-mono tabular-nums border border-slate-300 rounded-md"
                />
              </label>
              <label>
                <span className="text-[11px] text-slate-500 block mb-1">Peso (g)</span>
                <input
                  type="number"
                  min={0}
                  value={weightGrams}
                  onChange={(e) => setWeightGrams(e.target.value)}
                  placeholder="4750"
                  className="w-full px-2.5 py-1.5 font-mono tabular-nums border border-slate-300 rounded-md"
                />
              </label>
            </div>
          </div>

          <div className="p-3 bg-slate-50 border border-slate-200 rounded-md text-[11px] text-slate-700 leading-relaxed">
            <strong>Regla de reposición aplicada:</strong>{' '}
            {sku.abc === 'A'
              ? `Artículo Clase A — Si el pedido es menor a ${boxesPerPallet} bultos, el motor ordenará bajar el pallet completo (${boxesPerPallet} bultos).`
              : `Artículo Clase ${sku.abc} — El motor repondrá únicamente la cantidad exacta pedida (sin completar el pallet de ${boxesPerPallet} bultos).`}
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-sky-800 rounded-md hover:bg-sky-900"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Guardar en Base Logística</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* =========================================================================
 * 3. Modal: Solicitar Datos de Paletización Faltantes tras un Ingreso
 * ========================================================================= */

interface DraftRow {
  skuId: string;
  name: string;
  unitsPerBox: string;
  boxesPerLayer: string;
  layersPerPallet: string;
  boxWeightGrams: string;
}

interface MissingPalletizationModalProps {
  items: MissingLogisticsPromptItem[];
  sourceLabel: string;
  onClose: () => void;
  onSaveRecords: (records: LogisticsDataRecord[]) => void;
  onOpenBulkImport: () => void;
}

export const MissingPalletizationModal: React.FC<MissingPalletizationModalProps> = ({
  items,
  sourceLabel,
  onClose,
  onSaveRecords,
  onOpenBulkImport,
}) => {
  const [drafts, setDrafts] = useState<Record<string, DraftRow>>({});
  const [search, setSearch] = useState('');

  useEffect(() => {
    const initial: Record<string, DraftRow> = {};
    for (const item of items) {
      initial[item.skuId.toUpperCase()] = {
        skuId: item.skuId,
        name: item.name,
        unitsPerBox: item.unitsPerBox ? String(item.unitsPerBox) : '1',
        boxesPerLayer: '',
        layersPerPallet: '',
        boxWeightGrams: '',
      };
    }
    setDrafts(initial);
    setSearch('');
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) => i.skuId.toLowerCase().includes(q) || i.name.toLowerCase().includes(q)
    );
  }, [items, search]);

  const completedRecords = useMemo(() => {
    const nowIso = new Date().toISOString();
    const valid: LogisticsDataRecord[] = [];
    for (const key of Object.keys(drafts)) {
      const d = drafts[key];
      const bpc = Math.round(Number(d.boxesPerLayer));
      const cpp = Math.round(Number(d.layersPerPallet));
      if (Number.isFinite(bpc) && bpc > 0 && Number.isFinite(cpp) && cpp > 0) {
        const uxc = Math.max(1, Math.round(Number(d.unitsPerBox) || 1));
        const weight = Number(d.boxWeightGrams);
        valid.push({
          skuId: d.skuId,
          name: d.name,
          unitsPerBox: uxc,
          boxesPerLayer: bpc,
          layersPerPallet: cpp,
          boxesPerPallet: bpc * cpp,
          boxWeightGrams: Number.isFinite(weight) && weight > 0 ? Math.round(weight) : undefined,
          updatedAtIso: nowIso,
        });
      }
    }
    return valid;
  }, [drafts]);

  if (items.length === 0) return null;

  const updateDraft = (skuId: string, field: keyof DraftRow, value: string) => {
    const key = skuId.toUpperCase();
    setDrafts((prev) => ({
      ...prev,
      [key]: {
        ...prev[key],
        [field]: value,
      },
    }));
  };

  const handleSaveAll = (e: React.FormEvent) => {
    e.preventDefault();
    if (completedRecords.length > 0) {
      onSaveRecords(completedRecords);
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl bg-white border border-slate-200 rounded-md overflow-hidden max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4 shrink-0">
          <div className="flex items-start gap-2.5">
            <Boxes className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Artículos sin Datos de Paletización ({items.length})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Detectados en el ingreso ({sourceLabel}). Completá los datos de paletización para actualizar la base logística y calcular correctamente pallets completos (Clase A) vs reposición exacta (Clase B/C).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded"
            aria-label="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar artículo faltante..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenBulkImport();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-sky-900 bg-white border border-sky-300 rounded-md hover:bg-sky-50 whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Cargar Archivo Datos Logísticos (.csv)</span>
          </button>
        </div>

        <form onSubmit={handleSaveAll} className="flex flex-col flex-1 min-h-0">
          <div className="overflow-y-auto flex-1">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600 font-medium z-10">
                <tr>
                  <th className="py-2.5 px-4 w-24">Código</th>
                  <th className="py-2.5 px-3">Artículo</th>
                  <th className="py-2.5 px-2 w-20 text-right">UXC</th>
                  <th className="py-2.5 px-2 w-28 text-right">Bulto / Camada</th>
                  <th className="py-2.5 px-2 w-28 text-right">Camada / Pallet</th>
                  <th className="py-2.5 px-3 w-24 text-right">Coef. Pal.</th>
                  <th className="py-2.5 px-3 w-24 text-right">Peso (g)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredItems.slice(0, 120).map((item) => {
                  const key = item.skuId.toUpperCase();
                  const d = drafts[key];
                  if (!d) return null;
                  const bpc = Number(d.boxesPerLayer) || 0;
                  const cpp = Number(d.layersPerPallet) || 0;
                  const coef = bpc > 0 && cpp > 0 ? Math.round(bpc * cpp) : 0;

                  return (
                    <tr key={item.skuId} className="hover:bg-slate-50/70">
                      <td className="py-2 px-4 font-mono text-slate-700">{item.skuId}</td>
                      <td className="py-2 px-3">
                        <div className="font-medium text-slate-900 truncate max-w-xs">
                          {item.name}
                        </div>
                      </td>
                      <td className="py-1.5 px-2">
                        <input
                          type="number"
                          min={1}
                          value={d.unitsPerBox}
                          onChange={(e) => updateDraft(item.skuId, 'unitsPerBox', e.target.value)}
                          className="w-full px-2 py-1 text-right font-mono tabular-nums border border-slate-300 rounded"
                        />
                      </td>
                      <td className="py-1.5 px-2">
                        <input
                          type="number"
                          min={1}
                          placeholder="Ej. 10"
                          value={d.boxesPerLayer}
                          onChange={(e) => updateDraft(item.skuId, 'boxesPerLayer', e.target.value)}
                          className="w-full px-2 py-1 text-right font-mono tabular-nums border border-slate-300 rounded focus:ring-1 focus:ring-sky-700"
                        />
                      </td>
                      <td className="py-1.5 px-2">
                        <input
                          type="number"
                          min={1}
                          placeholder="Ej. 8"
                          value={d.layersPerPallet}
                          onChange={(e) => updateDraft(item.skuId, 'layersPerPallet', e.target.value)}
                          className="w-full px-2 py-1 text-right font-mono tabular-nums border border-slate-300 rounded focus:ring-1 focus:ring-sky-700"
                        />
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold">
                        {coef > 0 ? (
                          <span className="text-sky-900">{coef}</span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-1.5 px-3">
                        <input
                          type="number"
                          min={0}
                          placeholder="Opcional"
                          value={d.boxWeightGrams}
                          onChange={(e) => updateDraft(item.skuId, 'boxWeightGrams', e.target.value)}
                          className="w-full px-2 py-1 text-right font-mono tabular-nums border border-slate-300 rounded"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {filteredItems.length > 120 && (
              <div className="px-4 py-2.5 text-[11px] text-slate-500 bg-slate-50 border-t border-slate-200">
                Mostrando los primeros 120 artículos faltantes de {filteredItems.length}. Para carga masiva usá el botón &ldquo;Cargar Archivo Datos Logísticos (.csv)&rdquo; o filtrá arriba.
              </div>
            )}
          </div>

          <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="text-xs font-mono tabular-nums text-slate-600">
              Completados en este paso:{' '}
              <strong className="text-slate-900">
                {completedRecords.length} / {items.length}
              </strong>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100"
              >
                Completar después
              </button>
              <button
                type="submit"
                disabled={completedRecords.length === 0}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-sky-800 rounded-md hover:bg-sky-900 disabled:opacity-40"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Guardar ({completedRecords.length}) en Base Logística</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
