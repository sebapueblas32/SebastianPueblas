import React, { useMemo, useRef, useState } from 'react';
import {
  Search,
  Plus,
  Download,
  Upload,
  ChevronLeft,
  ChevronRight,
  CheckSquare,
  Calendar,
  MapPin,
  AlertCircle,
  Pencil,
  Check,
  X,
} from 'lucide-react';
import { BranchGroup, BranchRecord, WeekDay } from '../types/logistics';
import { WEEK_DAYS } from '../data/warehouseSeed';
import {
  downloadBranchesTemplateCsv,
  exportBranchesCsv,
  parseBranchesCsv,
} from '../utils/csvHelper';

interface ZonesAndDaysViewProps {
  branchGroups: BranchGroup[];
  branches: BranchRecord[];
  operatingDay: WeekDay | 'ALL';
  onChangeOperatingDay: (day: WeekDay | 'ALL') => void;
  onUpdateGroup: (groupId: string, patch: Partial<BranchGroup>) => void;
  onUpdateBranch: (branchId: string, patch: Partial<BranchRecord>) => void;
  onBulkUpdateBranches: (
    branchIds: string[],
    updater: (branch: BranchRecord) => BranchRecord
  ) => void;
  onAddBranch: (branch: BranchRecord) => void;
  onImportBranches: (imported: BranchRecord[], mode: 'merge' | 'replace') => void;
}

const DAY_PRESETS: Array<{ label: string; days: WeekDay[] }> = [
  { label: 'Lun · Mié · Vie', days: ['Lun', 'Mié', 'Vie'] },
  { label: 'Mar · Jue · Sáb', days: ['Mar', 'Jue', 'Sáb'] },
  { label: 'Lun · Jue', days: ['Lun', 'Jue'] },
  { label: 'Mar · Vie', days: ['Mar', 'Vie'] },
  { label: 'Lun a Vie', days: ['Lun', 'Mar', 'Mié', 'Jue', 'Vie'] },
  { label: 'Lun a Sáb', days: ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'] },
  { label: 'Todos (L–D)', days: ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'] },
];

export const ZonesAndDaysView: React.FC<ZonesAndDaysViewProps> = ({
  branchGroups,
  branches,
  operatingDay,
  onChangeOperatingDay,
  onUpdateGroup,
  onUpdateBranch,
  onBulkUpdateBranches,
  onAddBranch,
  onImportBranches,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [zoneFilter, setZoneFilter] = useState<string>('ALL');
  const [dayFilter, setDayFilter] = useState<WeekDay | 'ALL'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [page, setPage] = useState(1);
  const pageSize = 30;

  // Bulk action controls
  const [bulkZone, setBulkZone] = useState<string>('');
  const [bulkPresetIdx, setBulkPresetIdx] = useState<string>('');
  const [bulkToggleDay, setBulkToggleDay] = useState<WeekDay>('Lun');

  // Growth: Add new branch panel
  const [showNewForm, setShowNewForm] = useState(false);
  const nextSeqNumber = useMemo(() => {
    let maxNum = 0;
    for (const b of branches) {
      const n = parseInt(b.code.replace(/\D/g, ''), 10);
      if (Number.isFinite(n) && n < 1000 && n > maxNum) maxNum = n;
    }
    return String(maxNum + 1).padStart(3, '0');
  }, [branches]);

  const [newCode, setNewCode] = useState('');
  const [newName, setNewName] = useState('');
  const [newLocality, setNewLocality] = useState('');
  const [newZoneId, setNewZoneId] = useState('G1');
  const [newDays, setNewDays] = useState<WeekDay[]>(['Lun', 'Mié', 'Vie']);

  // Inline branch name/locality editing
  const [editingBranchId, setEditingBranchId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editLocality, setEditLocality] = useState('');

  // CSV Import panel
  const [showImportPanel, setShowImportPanel] = useState(false);
  const [importCsvText, setImportCsvText] = useState('');
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const orderedGroups = useMemo(() => {
    const order = ['G1', 'G2', 'G3', 'G4'];
    return [...branchGroups].sort(
      (a, b) => order.indexOf(a.id) - order.indexOf(b.id)
    );
  }, [branchGroups]);

  const activeBranchesCount = useMemo(
    () => branches.filter((b) => b.active).length,
    [branches]
  );

  // Weekly matrix counts: Day -> ZoneId -> count
  const weeklyMatrix = useMemo(() => {
    const matrix: Record<WeekDay, Record<string, number>> = {
      Lun: { G1: 0, G2: 0, G3: 0, G4: 0 },
      Mar: { G1: 0, G2: 0, G3: 0, G4: 0 },
      Mié: { G1: 0, G2: 0, G3: 0, G4: 0 },
      Jue: { G1: 0, G2: 0, G3: 0, G4: 0 },
      Vie: { G1: 0, G2: 0, G3: 0, G4: 0 },
      Sáb: { G1: 0, G2: 0, G3: 0, G4: 0 },
      Dom: { G1: 0, G2: 0, G3: 0, G4: 0 },
    };
    for (const b of branches) {
      if (!b.active) continue;
      for (const d of b.days) {
        if (matrix[d] && matrix[d][b.zoneId] !== undefined) {
          matrix[d][b.zoneId] += 1;
        }
      }
    }
    return matrix;
  }, [branches]);

  const filteredBranches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return branches.filter((b) => {
      if (zoneFilter !== 'ALL' && b.zoneId !== zoneFilter) return false;
      if (dayFilter !== 'ALL' && !b.days.includes(dayFilter)) return false;
      if (statusFilter === 'ACTIVE' && !b.active) return false;
      if (statusFilter === 'INACTIVE' && b.active) return false;
      if (q) {
        const hay = `${b.id} ${b.code} ${b.name} ${b.locality}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [branches, zoneFilter, dayFilter, statusFilter, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredBranches.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageItems = filteredBranches.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize
  );

  const toggleDayOnBranch = (branch: BranchRecord, day: WeekDay) => {
    const has = branch.days.includes(day);
    const orderedKeys = WEEK_DAYS.map((w) => w.key);
    const nextDays = has
      ? branch.days.filter((d) => d !== day)
      : orderedKeys.filter((k) => k === day || branch.days.includes(k));
    onUpdateBranch(branch.id, { days: nextDays });
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allPageSelected =
    pageItems.length > 0 && pageItems.every((b) => selectedIds.has(b.id));

  const toggleSelectPage = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allPageSelected) {
        pageItems.forEach((b) => next.delete(b.id));
      } else {
        pageItems.forEach((b) => next.add(b.id));
      }
      return next;
    });
  };

  const selectAllFiltered = () => {
    setSelectedIds(new Set(filteredBranches.map((b) => b.id)));
  };

  const clearSelection = () => setSelectedIds(new Set());

  const targetIds = useMemo(() => Array.from(selectedIds), [selectedIds]);

  const handleApplyBulkZone = () => {
    if (!bulkZone || targetIds.length === 0) return;
    onBulkUpdateBranches(targetIds, (b) => ({ ...b, zoneId: bulkZone }));
    setBulkZone('');
  };

  const handleApplyBulkPreset = () => {
    if (bulkPresetIdx === '' || targetIds.length === 0) return;
    const preset = DAY_PRESETS[Number(bulkPresetIdx)];
    if (!preset) return;
    onBulkUpdateBranches(targetIds, (b) => ({ ...b, days: [...preset.days] }));
    setBulkPresetIdx('');
  };

  const handleBulkDayOperation = (mode: 'add' | 'remove') => {
    if (targetIds.length === 0) return;
    const orderedKeys = WEEK_DAYS.map((w) => w.key);
    onBulkUpdateBranches(targetIds, (b) => {
      const nextDays =
        mode === 'add'
          ? orderedKeys.filter((k) => k === bulkToggleDay || b.days.includes(k))
          : b.days.filter((d) => d !== bulkToggleDay);
      return { ...b, days: nextDays };
    });
  };

  const handleCreateBranch = (e: React.FormEvent) => {
    e.preventDefault();
    const code = (newCode.trim() || nextSeqNumber).replace(/^SUC-/i, '').padStart(3, '0');
    const locality = newLocality.trim() || 'Nueva Zona';
    const name = newName.trim() || `Sucursal ${code} · ${locality}`;
    onAddBranch({
      id: `SUC-${code}`,
      code,
      name,
      locality,
      zoneId: newZoneId,
      days: [...newDays],
      active: true,
    });
    setNewCode('');
    setNewName('');
    setNewLocality('');
    setShowNewForm(false);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setImportCsvText(String(reader.result || ''));
      setImportErrors([]);
    };
    reader.readAsText(file, 'UTF-8');
  };

  const handleRunBranchImport = () => {
    const parsed = parseBranchesCsv(importCsvText, branches);
    if (parsed.branches.length === 0) {
      setImportErrors(parsed.errors);
      return;
    }
    onImportBranches(parsed.branches, importMode);
    setImportCsvText('');
    setImportErrors([]);
    setShowImportPanel(false);
  };

  return (
    <div className="space-y-5">
      {/* Top Bar: Scale Summary + Operating Day + Growth Actions */}
      <div className="bg-white border border-slate-200 rounded-md p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-sm font-semibold text-slate-900">
              Configuración de Zonas (Bahía · Comodoro · Valle · Zona) y Días por Sucursal
            </h2>
            <span className="text-xs font-mono tabular-nums text-sky-900 font-semibold">
              {activeBranchesCount} activas / {branches.length} sucursales
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Estructura diaria unificada en 4 zonas operativas. Cambiá los días o zona de una sucursal con un clic, o seleccioná múltiples sucursales para reasignar en bloque.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <label className="inline-flex items-center gap-2 text-xs text-slate-600">
            <span className="whitespace-nowrap">Día operativo turno:</span>
            <select
              value={operatingDay}
              onChange={(e) => onChangeOperatingDay(e.target.value as WeekDay | 'ALL')}
              aria-label="Día operativo del turno"
              className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-700"
            >
              {WEEK_DAYS.map((d) => (
                <option key={d.key} value={d.key}>
                  {d.label} ({d.key})
                </option>
              ))}
              <option value="ALL">Toda la semana (Total)</option>
            </select>
          </label>

          <button
            type="button"
            onClick={() => {
              setNewCode(nextSeqNumber);
              setShowNewForm((v) => !v);
              setShowImportPanel(false);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-sky-800 rounded-md hover:bg-sky-900 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nueva Sucursal (#{nextSeqNumber})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setShowImportPanel((v) => !v);
              setShowNewForm(false);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Importar CSV</span>
          </button>

          <button
            type="button"
            onClick={() => exportBranchesCsv(branches, orderedGroups)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exportar ({branches.length})</span>
          </button>
        </div>
      </div>

      {/* Add New Branch Panel (Growth) */}
      {showNewForm && (
        <form
          onSubmit={handleCreateBranch}
          className="bg-white border border-sky-200 rounded-md p-4 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-slate-900">
              Alta de Nueva Sucursal (Expansión de Red · #{nextSeqNumber})
            </h3>
            <button
              type="button"
              onClick={() => setShowNewForm(false)}
              className="text-xs text-slate-500 hover:text-slate-900"
            >
              Cancelar
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
            <label className="block">
              <span className="text-slate-600 block mb-1">Código / N°</span>
              <input
                type="text"
                value={newCode}
                onChange={(e) => setNewCode(e.target.value)}
                placeholder={nextSeqNumber}
                className="w-full px-2.5 py-1.5 font-mono border border-slate-300 rounded-md"
              />
            </label>
            <label className="block lg:col-span-2">
              <span className="text-slate-600 block mb-1">Nombre de Sucursal</span>
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder={`Sucursal ${nextSeqNumber} · Nombre`}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
              />
            </label>
            <label className="block">
              <span className="text-slate-600 block mb-1">Localidad</span>
              <input
                type="text"
                value={newLocality}
                onChange={(e) => setNewLocality(e.target.value)}
                placeholder="Ej. Puerto Madryn"
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
              />
            </label>
            <label className="block">
              <span className="text-slate-600 block mb-1">Zona</span>
              <select
                value={newZoneId}
                onChange={(e) => setNewZoneId(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
              >
                {orderedGroups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} ({g.cutoffTime})
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-slate-600 mr-1">Días de despacho:</span>
              {WEEK_DAYS.map((d) => {
                const active = newDays.includes(d.key);
                return (
                  <button
                    key={d.key}
                    type="button"
                    onClick={() =>
                      setNewDays((prev) =>
                        prev.includes(d.key)
                          ? prev.filter((x) => x !== d.key)
                          : WEEK_DAYS.map((w) => w.key).filter(
                              (k) => k === d.key || prev.includes(k)
                            )
                      )
                    }
                    className={`px-2.5 py-1 rounded border font-mono text-xs transition-colors ${
                      active
                        ? 'bg-sky-800 text-white border-sky-800'
                        : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {d.key}
                  </button>
                );
              })}
            </div>
            <button
              type="submit"
              className="px-4 py-1.5 text-xs font-medium text-white bg-emerald-700 rounded-md hover:bg-emerald-800"
            >
              Guardar Sucursal
            </button>
          </div>
        </form>
      )}

      {/* CSV Import Panel for Growing Network */}
      {showImportPanel && (
        <div className="bg-white border border-slate-200 rounded-md p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold text-slate-900">
                Carga Masiva de Sucursales, Zonas (Bahía / Comodoro / Valle / Zona) y Días
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Compatible con tabla estándar (<span className="font-mono">codigo, nombre, localidad, zona, dias_despacho, activa</span>) o matriz <strong>Agenda de Carga semanal</strong> (Lunes a Domingo).
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={downloadBranchesTemplateCsv}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-sky-900 bg-sky-50 border border-sky-200 rounded-md hover:bg-sky-100"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Plantilla CSV</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Seleccionar Archivo</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.txt"
                onChange={handleFileUpload}
                className="hidden"
              />
            </div>
          </div>

          <textarea
            value={importCsvText}
            onChange={(e) => setImportCsvText(e.target.value)}
            rows={4}
            placeholder="codigo,nombre,localidad,zona,dias_despacho,activa&#10;162,Sucursal 162 · Nueva Apertura,Bahía Blanca Norte,Bahia,Lun;Mie;Vie,SI"
            className="w-full p-2.5 text-xs font-mono bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-sky-700"
          />

          {importErrors.length > 0 && (
            <div className="p-2.5 bg-red-50 border border-red-200 rounded text-xs text-red-800 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>{importErrors[0]}</div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-4">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  name="branchImportMode"
                  checked={importMode === 'merge'}
                  onChange={() => setImportMode('merge')}
                />
                <span>Actualizar existentes y sumar nuevas</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  name="branchImportMode"
                  checked={importMode === 'replace'}
                  onChange={() => setImportMode('replace')}
                />
                <span>Reemplazar padrón completo</span>
              </label>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowImportPanel(false)}
                className="px-3 py-1.5 text-slate-600 hover:text-slate-900"
              >
                Cerrar
              </button>
              <button
                type="button"
                disabled={!importCsvText.trim()}
                onClick={handleRunBranchImport}
                className="px-4 py-1.5 font-medium text-white bg-sky-800 rounded-md hover:bg-sky-900 disabled:opacity-40"
              >
                Aplicar CSV de Sucursales
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Day x Zone Matrix: Estructura Bahía, Comodoro, Valle, Zona */}
      <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-sky-800 shrink-0" />
            <h3 className="text-xs font-semibold text-slate-900">
              Estructura de Días por Zona (Bahía · Comodoro · Valle · Zona)
            </h3>
          </div>
          <span className="text-[11px] text-slate-500">
            Hacé clic en cualquier celda (Día × Zona) para filtrar las sucursales de esa salida
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium">
                <th className="py-2.5 px-4 w-44">Día de Despacho</th>
                {orderedGroups.map((g) => (
                  <th key={g.id} className="py-2.5 px-4 text-right min-w-[140px]">
                    <div className="text-slate-900 font-semibold">{g.name}</div>
                    <div className="text-[11px] font-mono tabular-nums text-slate-500">
                      Corte {g.cutoffTime}
                    </div>
                  </th>
                ))}
                <th className="py-2.5 px-4 text-right w-32">Total Día</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {WEEK_DAYS.map((dayObj) => {
                const rowCounts = weeklyMatrix[dayObj.key];
                const rowTotal = orderedGroups.reduce(
                  (sum, g) => sum + (rowCounts[g.id] || 0),
                  0
                );
                const isOpDay = operatingDay === dayObj.key;

                return (
                  <tr
                    key={dayObj.key}
                    className={isOpDay ? 'bg-sky-50/40' : 'hover:bg-slate-50'}
                  >
                    <td className="py-2.5 px-4">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setDayFilter((prev) =>
                              prev === dayObj.key ? 'ALL' : dayObj.key
                            );
                            setZoneFilter('ALL');
                            setPage(1);
                          }}
                          className={`font-medium text-left hover:underline ${
                            dayFilter === dayObj.key && zoneFilter === 'ALL'
                              ? 'text-sky-800 font-semibold'
                              : 'text-slate-900'
                          }`}
                        >
                          {dayObj.label}
                        </button>
                        <button
                          type="button"
                          onClick={() => onChangeOperatingDay(dayObj.key)}
                          title="Usar como día operativo del turno"
                          className={`px-1.5 py-0.5 text-[10px] font-mono rounded border ${
                            isOpDay
                              ? 'bg-sky-800 text-white border-sky-800'
                              : 'bg-white text-slate-500 border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          {isOpDay ? 'TURNO' : 'Fijar'}
                        </button>
                      </div>
                    </td>

                    {orderedGroups.map((g) => {
                      const count = rowCounts[g.id] || 0;
                      const isCellSelected =
                        dayFilter === dayObj.key && zoneFilter === g.id;
                      return (
                        <td key={g.id} className="py-2 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              if (isCellSelected) {
                                setDayFilter('ALL');
                                setZoneFilter('ALL');
                              } else {
                                setDayFilter(dayObj.key);
                                setZoneFilter(g.id);
                              }
                              setPage(1);
                            }}
                            className={`inline-flex items-baseline justify-end gap-1.5 px-2.5 py-1 rounded font-mono tabular-nums transition-colors ${
                              isCellSelected
                                ? 'bg-sky-800 text-white font-semibold'
                                : count > 0
                                ? 'text-slate-900 hover:bg-slate-100'
                                : 'text-slate-400 hover:bg-slate-100'
                            }`}
                          >
                            <span className="font-semibold">{count}</span>
                            <span
                              className={`text-[11px] ${
                                isCellSelected ? 'text-sky-100' : 'text-slate-400'
                              }`}
                            >
                              suc.
                            </span>
                          </button>
                        </td>
                      );
                    })}

                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {rowTotal} suc.
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 4 Zone Window Quick Config Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {orderedGroups.map((g) => {
          const totalZoneBranches = branches.filter((b) => b.zoneId === g.id).length;
          const activeZoneBranches = branches.filter(
            (b) => b.zoneId === g.id && b.active
          ).length;

          return (
            <div
              key={g.id}
              className="bg-white border border-slate-200 rounded-md p-3.5 space-y-2.5 text-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                    <MapPin className="w-3.5 h-3.5 text-sky-800 shrink-0" />
                    <span className="truncate">{g.name}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                    {activeZoneBranches}/{totalZoneBranches} suc. · {g.branchCount} en turno
                  </div>
                </div>
                <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={g.active}
                    onChange={(e) => onUpdateGroup(g.id, { active: e.target.checked })}
                    className="rounded border-slate-300 text-sky-800"
                  />
                  <span>Activa</span>
                </label>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <label className="block">
                  <span className="text-[11px] text-slate-500 block mb-0.5">Inicio Pick</span>
                  <input
                    type="time"
                    value={g.pickingStartTime}
                    onChange={(e) =>
                      onUpdateGroup(g.id, { pickingStartTime: e.target.value })
                    }
                    className="w-full px-2 py-1 font-mono text-xs border border-slate-300 rounded"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] text-slate-500 block mb-0.5">Corte</span>
                  <input
                    type="time"
                    value={g.cutoffTime}
                    onChange={(e) => onUpdateGroup(g.id, { cutoffTime: e.target.value })}
                    className="w-full px-2 py-1 font-mono text-xs border border-slate-300 rounded"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] text-slate-500 block mb-0.5">Lead (min)</span>
                  <input
                    type="number"
                    min={15}
                    max={180}
                    step={5}
                    value={g.leadTimeMinutes}
                    onChange={(e) =>
                      onUpdateGroup(g.id, {
                        leadTimeMinutes: Math.max(15, Number(e.target.value) || 45),
                      })
                    }
                    className="w-full px-2 py-1 font-mono tabular-nums text-xs border border-slate-300 rounded"
                  />
                </label>
              </div>
            </div>
          );
        })}
      </div>

      {/* 161+ Branch Directory & Fast Bulk / Inline Day Editor */}
      <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
        <div className="p-4 border-b border-slate-200 space-y-3">
          {/* Search & Filters */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="relative w-full lg:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Buscar N° sucursal, nombre o localidad..."
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-sky-700"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={zoneFilter}
                onChange={(e) => {
                  setZoneFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Filtrar sucursales por zona"
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
              >
                <option value="ALL">Zona: Todas ({branches.length})</option>
                {orderedGroups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} ({branches.filter((b) => b.zoneId === g.id).length})
                  </option>
                ))}
              </select>

              <select
                value={dayFilter}
                onChange={(e) => {
                  setDayFilter(e.target.value as WeekDay | 'ALL');
                  setPage(1);
                }}
                aria-label="Filtrar sucursales por día"
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
              >
                <option value="ALL">Día: Todos</option>
                {WEEK_DAYS.map((d) => (
                  <option key={d.key} value={d.key}>
                    {d.label} ({d.key})
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'INACTIVE');
                  setPage(1);
                }}
                aria-label="Filtrar sucursales por estado"
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
              >
                <option value="ALL">Estado: Todas</option>
                <option value="ACTIVE">Solo Activas</option>
                <option value="INACTIVE">Solo Inactivas</option>
              </select>

              {(zoneFilter !== 'ALL' ||
                dayFilter !== 'ALL' ||
                statusFilter !== 'ALL' ||
                searchQuery) && (
                <button
                  type="button"
                  onClick={() => {
                    setZoneFilter('ALL');
                    setDayFilter('ALL');
                    setStatusFilter('ALL');
                    setSearchQuery('');
                    setPage(1);
                  }}
                  className="px-2 py-1.5 text-xs text-slate-500 hover:text-slate-900 underline"
                >
                  Limpiar
                </button>
              )}

              <span className="text-xs font-mono tabular-nums text-slate-500 ml-1">
                {filteredBranches.length} sucursales
              </span>
            </div>
          </div>

          {/* Bulk Operations Bar */}
          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={selectAllFiltered}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded hover:bg-slate-100 whitespace-nowrap"
            >
              <CheckSquare className="w-3.5 h-3.5 text-sky-800" />
              <span>Seleccionar filtradas ({filteredBranches.length})</span>
            </button>

            {selectedIds.size > 0 && (
              <>
                <span className="font-mono tabular-nums font-semibold text-sky-900 px-1">
                  {selectedIds.size} sel.
                </span>

                <div className="flex items-center gap-1">
                  <select
                    value={bulkZone}
                    onChange={(e) => setBulkZone(e.target.value)}
                    className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                  >
                    <option value="">Cambiar zona a...</option>
                    {orderedGroups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!bulkZone}
                    onClick={handleApplyBulkZone}
                    className="px-2.5 py-1 font-medium text-white bg-sky-800 rounded disabled:opacity-40 hover:bg-sky-900"
                  >
                    Aplicar
                  </button>
                </div>

                <div className="flex items-center gap-1">
                  <select
                    value={bulkPresetIdx}
                    onChange={(e) => setBulkPresetIdx(e.target.value)}
                    className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                  >
                    <option value="">Fijar esquema de días...</option>
                    {DAY_PRESETS.map((p, i) => (
                      <option key={p.label} value={i}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={bulkPresetIdx === ''}
                    onClick={handleApplyBulkPreset}
                    className="px-2.5 py-1 font-medium text-white bg-sky-800 rounded disabled:opacity-40 hover:bg-sky-900"
                  >
                    Aplicar
                  </button>
                </div>

                <div className="flex items-center gap-1">
                  <select
                    value={bulkToggleDay}
                    onChange={(e) => setBulkToggleDay(e.target.value as WeekDay)}
                    className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                  >
                    {WEEK_DAYS.map((d) => (
                      <option key={d.key} value={d.key}>
                        {d.key}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => handleBulkDayOperation('add')}
                    className="px-2 py-1 font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded hover:bg-emerald-100"
                  >
                    + Día
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBulkDayOperation('remove')}
                    className="px-2 py-1 font-medium text-rose-800 bg-rose-50 border border-rose-200 rounded hover:bg-rose-100"
                  >
                    - Día
                  </button>
                </div>

                <button
                  type="button"
                  onClick={clearSelection}
                  className="ml-auto text-slate-500 hover:text-slate-900 underline"
                >
                  Deseleccionar
                </button>
              </>
            )}
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium">
                <th className="py-2.5 px-3 w-10 text-center">
                  <input
                    type="checkbox"
                    checked={allPageSelected}
                    onChange={toggleSelectPage}
                    aria-label="Seleccionar página actual"
                    className="rounded border-slate-300 text-sky-800"
                  />
                </th>
                <th className="py-2.5 px-3 w-24">Código</th>
                <th className="py-2.5 px-3 min-w-[220px]">Sucursal y Localidad</th>
                <th className="py-2.5 px-3 w-40">Zona</th>
                <th className="py-2.5 px-3 min-w-[270px]">
                  Días de Despacho (L · M · X · J · V · S · D)
                </th>
                <th className="py-2.5 px-3 w-24 text-center">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {pageItems.map((branch) => {
                const isSelected = selectedIds.has(branch.id);
                return (
                  <tr
                    key={branch.id}
                    className={`${
                      isSelected
                        ? 'bg-sky-50/70'
                        : !branch.active
                        ? 'bg-slate-50/60 text-slate-400'
                        : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="py-2 px-3 text-center">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelectOne(branch.id)}
                        aria-label={`Seleccionar ${branch.name}`}
                        className="rounded border-slate-300 text-sky-800"
                      />
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums font-semibold text-slate-800">
                      {branch.id}
                    </td>
                    <td className="py-2 px-3">
                      {editingBranchId === branch.id ? (
                        <div className="space-y-1 max-w-[300px]">
                          <input
                            type="text"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            placeholder="Nombre del local"
                            aria-label="Nombre del local"
                            className="w-full px-2 py-1 text-xs border border-sky-400 rounded bg-white text-slate-900 focus:outline-none focus:ring-1 focus:ring-sky-700"
                          />
                          <div className="flex items-center gap-1">
                            <input
                              type="text"
                              value={editLocality}
                              onChange={(e) => setEditLocality(e.target.value)}
                              placeholder="Localidad / dirección"
                              aria-label="Localidad o dirección"
                              className="flex-1 px-2 py-1 text-[11px] border border-slate-300 rounded bg-white text-slate-700 focus:outline-none focus:ring-1 focus:ring-sky-700"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const trimmedName = editName.trim();
                                const trimmedLoc = editLocality.trim();
                                if (trimmedName) {
                                  onUpdateBranch(branch.id, {
                                    name: trimmedName,
                                    locality: trimmedLoc || branch.locality,
                                  });
                                }
                                setEditingBranchId(null);
                              }}
                              title="Guardar nombre"
                              aria-label="Guardar nombre"
                              className="p-1 rounded bg-sky-800 text-white hover:bg-sky-900"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingBranchId(null)}
                              title="Cancelar edición"
                              aria-label="Cancelar edición"
                              className="p-1 rounded border border-slate-300 text-slate-600 hover:bg-slate-100"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-start justify-between gap-2 group">
                          <div className="min-w-0">
                            <div className="font-medium text-slate-900 truncate max-w-[270px]">
                              {branch.name}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate max-w-[270px]">
                              {branch.locality}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingBranchId(branch.id);
                              setEditName(branch.name);
                              setEditLocality(branch.locality);
                            }}
                            title={`Editar nombre de ${branch.name}`}
                            aria-label={`Editar nombre de ${branch.name}`}
                            className="p-1 text-slate-400 hover:text-sky-800 hover:bg-sky-50 rounded shrink-0"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </td>
                    <td className="py-2 px-3">
                      <select
                        value={branch.zoneId}
                        onChange={(e) =>
                          onUpdateBranch(branch.id, { zoneId: e.target.value })
                        }
                        aria-label={`Zona de ${branch.name}`}
                        className="w-full px-2 py-1 text-xs bg-white border border-slate-300 rounded text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-700"
                      >
                        {orderedGroups.map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2 px-3">
                      <div className="flex items-center gap-1">
                        {WEEK_DAYS.map((d) => {
                          const enabled = branch.days.includes(d.key);
                          return (
                            <button
                              key={d.key}
                              type="button"
                              title={`${d.label}: clic para ${
                                enabled ? 'quitar' : 'agregar'
                              }`}
                              onClick={() => toggleDayOnBranch(branch, d.key)}
                              className={`w-7 h-7 text-[11px] font-mono font-medium rounded border transition-colors ${
                                enabled
                                  ? 'bg-sky-800 text-white border-sky-800 hover:bg-sky-900'
                                  : 'bg-white text-slate-400 border-slate-200 hover:border-slate-300 hover:text-slate-700'
                              }`}
                            >
                              {d.short}
                            </button>
                          );
                        })}
                        <span className="ml-2 text-[11px] font-mono tabular-nums text-slate-500">
                          ({branch.days.length}d)
                        </span>
                      </div>
                    </td>
                    <td className="py-2 px-3 text-center">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateBranch(branch.id, { active: !branch.active })
                        }
                        className={`px-2.5 py-1 text-[11px] font-medium rounded border ${
                          branch.active
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                            : 'bg-slate-100 text-slate-500 border-slate-200 hover:bg-slate-200'
                        }`}
                      >
                        {branch.active ? 'Activa' : 'Inactiva'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {filteredBranches.length > pageSize && (
          <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-xs text-slate-600">
            <span className="font-mono tabular-nums">
              Mostrando {(safePage - 1) * pageSize + 1}–
              {Math.min(safePage * pageSize, filteredBranches.length)} de{' '}
              {filteredBranches.length} sucursales
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-300 rounded bg-white text-slate-700 disabled:opacity-40 hover:bg-slate-50"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Anterior</span>
              </button>
              <span className="font-mono tabular-nums px-2">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-300 rounded bg-white text-slate-700 disabled:opacity-40 hover:bg-slate-50"
              >
                <span>Siguiente</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
