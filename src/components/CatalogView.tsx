import React, { useMemo, useState } from 'react';
import {
  Search,
  Plus,
  ChevronLeft,
  ChevronRight,
  PackageCheck,
  Boxes,
  Pencil,
  Download,
} from 'lucide-react';
import {
  AbcClass,
  LogisticsDataRecord,
  SkuItem,
} from '../types/logistics';
import { SkuDrilldownPayload } from './SkuDrilldownModal';

interface CatalogViewProps {
  skus: SkuItem[];
  logisticsDb: Record<string, LogisticsDataRecord>;
  onToggleActiveToday: (skuId: string) => void;
  onAddSku: (newSku: SkuItem, logisticsRecord?: LogisticsDataRecord) => void;
  onOpenStockImport: () => void;
  onOpenLogisticsImport: () => void;
  onExportLogisticsDb: () => void;
  onEditPalletization: (sku: SkuItem) => void;
  onOpenSkuList: (payload: SkuDrilldownPayload) => void;
}

export const CatalogView: React.FC<CatalogViewProps> = ({
  skus,
  logisticsDb,
  onToggleActiveToday,
  onAddSku,
  onOpenStockImport,
  onOpenLogisticsImport,
  onExportLogisticsDb,
  onEditPalletization,
  onOpenSkuList,
}) => {
  const [filterMode, setFilterMode] = useState<'all' | 'active' | 'inactive' | 'missing_pal'>('all');
  const [abcFilter, setAbcFilter] = useState<'ALL' | AbcClass>('ALL');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [showAddForm, setShowAddForm] = useState(false);

  // Add SKU form state
  const [newCode, setNewCode] = useState('');
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState('Lácteos');
  const [newAbc, setNewAbc] = useState<AbcClass>('A');
  const [newStockPick, setNewStockPick] = useState(6);
  const [newCapPick, setNewCapPick] = useState(48);
  const [newStockRes, setNewStockRes] = useState(144);
  const [newUxc, setNewUxc] = useState(12);
  const [newBoxesPerLayer, setNewBoxesPerLayer] = useState(10);
  const [newLayersPerPallet, setNewLayersPerPallet] = useState(8);
  const [newG1, setNewG1] = useState(14);
  const [newG2, setNewG2] = useState(18);
  const [newG3, setNewG3] = useState(10);
  const [newG4, setNewG4] = useState(6);

  const pageSize = 50;
  const activeCount = useMemo(() => skus.filter((s) => s.activeToday).length, [skus]);
  const logisticsDbCount = useMemo(() => Object.keys(logisticsDb).length, [logisticsDb]);

  const hasPalletData = (sku: SkuItem) =>
    Boolean(sku.hasLogisticsData || logisticsDb[sku.id.toUpperCase()]);

  const missingPalCount = useMemo(
    () => skus.filter((s) => !Boolean(s.hasLogisticsData || logisticsDb[s.id.toUpperCase()])).length,
    [skus, logisticsDb]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return skus.filter((s) => {
      if (filterMode === 'active' && !s.activeToday) return false;
      if (filterMode === 'inactive' && s.activeToday) return false;
      if (filterMode === 'missing_pal' && Boolean(s.hasLogisticsData || logisticsDb[s.id.toUpperCase()])) {
        return false;
      }
      if (abcFilter !== 'ALL' && s.abc !== abcFilter) return false;
      if (q) {
        const hay = `${s.id} ${s.name} ${s.category} ${s.pickingSlot}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [skus, logisticsDb, filterMode, abcFilter, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const handleCreateSku = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const nextNum = skus.length + 1;
    const id = newCode.trim() || `SKU-${String(nextNum).padStart(4, '0')}`;
    const aisle = '1';
    const bpc = Math.max(1, Math.round(newBoxesPerLayer || 1));
    const cpp = Math.max(1, Math.round(newLayersPerPallet || 1));
    const coef = bpc * cpp;
    const uxc = Math.max(1, Math.round(newUxc || 1));

    const logisticsRecord: LogisticsDataRecord = {
      skuId: id,
      name: newName.trim(),
      unitsPerBox: uxc,
      boxesPerLayer: bpc,
      layersPerPallet: cpp,
      boxesPerPallet: coef,
      updatedAtIso: new Date().toISOString(),
    };

    onAddSku(
      {
        id,
        name: newName.trim(),
        category: newCategory,
        abc: newAbc,
        zone: 'Cámara 2-4°C (Lácteos/Fiambres)',
        aisle,
        pickingSlot: `1-09-N1`,
        reserveSlot: `1-12-N3`,
        stockPicking: newStockPick,
        pickingCapacity: Math.max(1, newCapPick, coef),
        stockReserve: newStockRes,
        boxesPerPallet: coef,
        boxesPerLayer: bpc,
        layersPerPallet: cpp,
        unitsPerBox: uxc,
        hasLogisticsData: true,
        promo: 'Ninguna',
        promoMultiplier: 1.0,
        daysToExpiry: 16,
        activeToday: true,
        demandByGroup: { G1: newG1, G2: newG2, G3: newG3, G4: newG4 },
        status: 'Pendiente',
        assignedForklift: null,
        monthlyAvgBoxes: (newG1 + newG2 + newG3 + newG4) * 20,
      },
      logisticsRecord
    );
    setNewCode('');
    setNewName('');
    setShowAddForm(false);
  };

  return (
    <div className="space-y-4">
      {/* Header & Logistics DB Banner */}
      <div className="bg-white border border-slate-200 rounded-md p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Catálogo de SKUs (
            <button
              type="button"
              onClick={() => {
                setFilterMode('all');
                setPage(1);
                onOpenSkuList({
                  title: 'Catálogo Completo de SKUs',
                  subtitle: `${skus.length.toLocaleString('es-AR')} referencias en catálogo`,
                  skuIds: skus.map((s) => s.id),
                });
              }}
              title="Ver todos los SKUs del catálogo"
              className="font-mono tabular-nums text-sky-800 hover:text-sky-950 hover:underline underline-offset-2 cursor-pointer"
            >
              {skus.length.toLocaleString('es-AR')}
            </button>
            ) y Datos Logísticos
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Activá o desactivá referencias libremente (sin tope diario ni mensual) y mantené actualizada la base de paletización (
            <button
              type="button"
              onClick={() =>
                onOpenSkuList({
                  title: 'SKUs con Datos de Paletización Cargados',
                  subtitle: `${logisticsDbCount.toLocaleString('es-AR')} artículos registrados en la base logística`,
                  skuIds: skus.filter(hasPalletData).map((s) => s.id),
                })
              }
              title="Ver SKUs del catálogo con paletización cargada"
              className="font-mono tabular-nums text-sky-800 hover:underline underline-offset-2 cursor-pointer font-medium"
            >
              {logisticsDbCount.toLocaleString('es-AR')} artículos cargados
            </button>
            ).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="text-right font-mono tabular-nums mr-1">
            <div className="text-[11px] text-slate-500">Activos Hoy</div>
            <div className="text-xs font-semibold text-slate-900">
              <button
                type="button"
                onClick={() => {
                  setFilterMode('active');
                  setPage(1);
                  onOpenSkuList({
                    title: 'SKUs Activos Hoy en Catálogo',
                    subtitle: 'Referencias habilitadas para la jornada actual',
                    skuIds: skus.filter((s) => s.activeToday).map((s) => s.id),
                  });
                }}
                title="Filtrar y ver SKUs activos hoy"
                className="text-sky-800 hover:text-sky-950 hover:underline underline-offset-2 cursor-pointer"
              >
                {activeCount.toLocaleString('es-AR')}
              </button>{' '}
              /{' '}
              <button
                type="button"
                onClick={() => {
                  setFilterMode('all');
                  setPage(1);
                  onOpenSkuList({
                    title: 'Catálogo Completo de SKUs',
                    subtitle: 'Todas las referencias registradas',
                    skuIds: skus.map((s) => s.id),
                  });
                }}
                title="Ver todos los SKUs del catálogo"
                className="hover:text-sky-800 hover:underline underline-offset-2 cursor-pointer"
              >
                {skus.length.toLocaleString('es-AR')}
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenLogisticsImport}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-indigo-950 bg-indigo-50 border border-indigo-200 rounded-md hover:bg-indigo-100 whitespace-nowrap"
          >
            <Boxes className="w-3.5 h-3.5" />
            <span>Cargar Datos Logísticos</span>
          </button>

          {logisticsDbCount > 0 && (
            <button
              type="button"
              onClick={onExportLogisticsDb}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
              title="Descargar base logística actualizada en formato Datos_logisticos (.csv)"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exportar Logística</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenStockImport}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-sky-900 bg-sky-50 border border-sky-200 rounded-md hover:bg-sky-100 whitespace-nowrap"
          >
            <PackageCheck className="w-3.5 h-3.5" />
            <span>Cargar Stock</span>
          </button>

          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-sky-800 rounded-md hover:bg-sky-900 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Alta de SKU</span>
          </button>
        </div>
      </div>

      {/* Add SKU Inline Form */}
      {showAddForm && (
        <form
          onSubmit={handleCreateSku}
          className="bg-white border border-slate-200 rounded-md p-5 space-y-4"
        >
          <div className="text-sm font-semibold text-slate-900">
            Registrar Nuevo SKU y Datos de Paletización
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <label>
              <span className="text-slate-600 font-medium block mb-1">
                Código Interno (opcional)
              </span>
              <input
                type="text"
                value={newCode}
                onChange={(e) => setNewCode(e.target.value)}
                placeholder="Ej. 100641"
                className="w-full px-3 py-2 font-mono border border-slate-300 rounded-md text-slate-900"
              />
            </label>
            <label className="sm:col-span-2">
              <span className="text-slate-600 font-medium block mb-1">
                Descripción del Producto
              </span>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Ej. Queso Port Salut Light 3.8kg · La Paulina"
                className="w-full px-3 py-2 border border-slate-300 rounded-md text-slate-900"
              />
            </label>
            <label>
              <span className="text-slate-600 font-medium block mb-1">Clase ABC</span>
              <select
                value={newAbc}
                onChange={(e) => setNewAbc(e.target.value as AbcClass)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md text-slate-900"
              >
                <option value="A">Clase A (Baja pallet completo)</option>
                <option value="B">Clase B (Repone cant. exacta)</option>
                <option value="C">Clase C (Repone cant. exacta)</option>
              </select>
            </label>
            <label>
              <span className="text-slate-600 font-medium block mb-1">Categoría</span>
              <input
                type="text"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md text-slate-900"
              />
            </label>
            <label>
              <span className="text-slate-600 font-medium block mb-1">UXC (unid./bulto)</span>
              <input
                type="number"
                min={1}
                value={newUxc}
                onChange={(e) => setNewUxc(Math.max(1, Number(e.target.value) || 1))}
                className="w-full px-3 py-2 font-mono border border-slate-300 rounded-md"
              />
            </label>
            <label>
              <span className="text-slate-600 font-medium block mb-1">Bultos por Camada</span>
              <input
                type="number"
                min={1}
                value={newBoxesPerLayer}
                onChange={(e) => setNewBoxesPerLayer(Math.max(1, Number(e.target.value) || 1))}
                className="w-full px-3 py-2 font-mono border border-slate-300 rounded-md"
              />
            </label>
            <label>
              <span className="text-slate-600 font-medium block mb-1">Camadas por Pallet</span>
              <input
                type="number"
                min={1}
                value={newLayersPerPallet}
                onChange={(e) => setNewLayersPerPallet(Math.max(1, Number(e.target.value) || 1))}
                className="w-full px-3 py-2 font-mono border border-slate-300 rounded-md"
              />
            </label>
            <div className="flex flex-col justify-end">
              <div className="px-3 py-2 bg-sky-50 border border-sky-200 rounded-md font-mono text-sky-900 font-semibold">
                Coef. Pal.: {(newBoxesPerLayer * newLayersPerPallet).toLocaleString('es-AR')} bultos/plt
              </div>
            </div>
            <label>
              <span className="text-slate-600 font-medium block mb-1">Stock Picking</span>
              <input
                type="number"
                min={0}
                value={newStockPick}
                onChange={(e) => setNewStockPick(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 font-mono border border-slate-300 rounded-md"
              />
            </label>
            <label>
              <span className="text-slate-600 font-medium block mb-1">Capacidad Picking</span>
              <input
                type="number"
                min={1}
                value={newCapPick}
                onChange={(e) => setNewCapPick(Number(e.target.value) || 48)}
                className="w-full px-3 py-2 font-mono border border-slate-300 rounded-md"
              />
            </label>
            <label>
              <span className="text-slate-600 font-medium block mb-1">Stock Pulmón</span>
              <input
                type="number"
                min={0}
                value={newStockRes}
                onChange={(e) => setNewStockRes(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 font-mono border border-slate-300 rounded-md"
              />
            </label>
            <label>
              <span className="text-slate-600 font-medium block mb-1">Demanda OLA-1 / OLA-2</span>
              <div className="flex gap-2">
                <input
                  type="number"
                  min={0}
                  value={newG1}
                  onChange={(e) => setNewG1(Number(e.target.value) || 0)}
                  className="w-1/2 px-2.5 py-2 font-mono border border-slate-300 rounded-md"
                />
                <input
                  type="number"
                  min={0}
                  value={newG2}
                  onChange={(e) => setNewG2(Number(e.target.value) || 0)}
                  className="w-1/2 px-2.5 py-2 font-mono border border-slate-300 rounded-md"
                />
              </div>
            </label>
            <label>
              <span className="text-slate-600 font-medium block mb-1">Demanda OLA-3 / OLA-4</span>
              <div className="flex gap-2">
                <input
                  type="number"
                  min={0}
                  value={newG3}
                  onChange={(e) => setNewG3(Number(e.target.value) || 0)}
                  className="w-1/2 px-2.5 py-2 font-mono border border-slate-300 rounded-md"
                />
                <input
                  type="number"
                  min={0}
                  value={newG4}
                  onChange={(e) => setNewG4(Number(e.target.value) || 0)}
                  className="w-1/2 px-2.5 py-2 font-mono border border-slate-300 rounded-md"
                />
              </div>
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="px-4 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-sky-800 rounded-md hover:bg-sky-900"
            >
              Guardar en Catálogo
            </button>
          </div>
        </form>
      )}

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-md p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap p-1 bg-slate-100 rounded-md gap-0.5">
            {(
              [
                { id: 'all', label: `Todos (${skus.length})` },
                { id: 'active', label: `Activos Hoy (${activeCount})` },
                { id: 'inactive', label: `Inactivos (${skus.length - activeCount})` },
                { id: 'missing_pal', label: `Sin paletización (${missingPalCount})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setFilterMode(opt.id);
                  setPage(1);
                }}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  filterMode === opt.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : opt.id === 'missing_pal' && missingPalCount > 0
                      ? 'text-amber-800 hover:text-amber-950'
                      : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <select
            value={abcFilter}
            onChange={(e) => {
              setAbcFilter(e.target.value as 'ALL' | AbcClass);
              setPage(1);
            }}
            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-700"
          >
            <option value="ALL">ABC: Todos</option>
            <option value="A">Clase A</option>
            <option value="B">Clase B</option>
            <option value="C">Clase C</option>
          </select>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Filtrar por SKU, producto o posición..."
            className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-300 rounded-md"
          />
        </div>
      </div>

      {/* Catalog Table */}
      <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-medium">
                <th className="py-2.5 px-3 w-24">Estado Hoy</th>
                <th className="py-2.5 px-3 w-24">SKU</th>
                <th className="py-2.5 px-3">Producto y Categoría</th>
                <th className="py-2.5 px-3 w-16 text-center">ABC</th>
                <th className="py-2.5 px-3">Paletización (Cam × Alt = Coef)</th>
                <th className="py-2.5 px-3">Posiciones</th>
                <th className="py-2.5 px-3 text-right">Stock Pick / Pulmón</th>
                <th className="py-2.5 px-3 w-28 text-right">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {pageItems.map((s) => {
                const rec = logisticsDb[s.id.toUpperCase()];
                const hasData = hasPalletData(s);
                const bpc = rec?.boxesPerLayer ?? s.boxesPerLayer;
                const coef = rec?.boxesPerPallet ?? s.boxesPerPallet;
                const cpp =
                  rec?.layersPerPallet ??
                  s.layersPerPallet ??
                  Math.max(1, Math.round(coef / Math.max(1, bpc)));
                const uxc = rec?.unitsPerBox ?? s.unitsPerBox;
                const wGrams = rec?.boxWeightGrams ?? s.boxWeightGrams;
                const hCm = rec?.boxHeightCm ?? s.boxHeightCm;
                const wCm = rec?.boxWidthCm ?? s.boxWidthCm;
                const lCm = rec?.boxLengthCm ?? s.boxLengthCm;

                return (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="py-2 px-3">
                      <button
                        type="button"
                        onClick={() => onToggleActiveToday(s.id)}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded border transition-colors whitespace-nowrap ${
                          s.activeToday
                            ? 'bg-sky-50 text-sky-900 border-sky-200 hover:bg-sky-100'
                            : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {s.activeToday ? 'Activo hoy' : 'Inactivo'}
                      </button>
                    </td>
                    <td className="py-2 px-3 font-mono text-slate-700">{s.id}</td>
                    <td className="py-2 px-3">
                      <div className="font-medium text-slate-900">{s.name}</div>
                      <div className="text-[11px] text-slate-500">{s.category}</div>
                    </td>
                    <td className="py-2 px-3 text-center font-mono font-semibold text-slate-900">
                      {s.abc}
                    </td>
                    <td className="py-2 px-3 font-mono tabular-nums">
                      {hasData ? (
                        <div>
                          <div className="text-slate-900 font-semibold">
                            {coef} bultos/plt{' '}
                            <span className="font-normal text-slate-500">
                              ({bpc}×{cpp}
                              {uxc ? ` · UxC ${uxc}` : ''})
                            </span>
                          </div>
                          {(hCm || wCm || lCm || wGrams) && (
                            <div className="text-[11px] text-slate-500">
                              {hCm && wCm && lCm ? `${hCm}×${wCm}×${lCm} cm` : ''}
                              {hCm && wCm && lCm && wGrams ? ' · ' : ''}
                              {wGrams ? `${(wGrams / 1000).toFixed(2)} kg` : ''}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-[11px] font-sans font-medium text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                          Sin datos logísticos
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-3">
                      <div className="text-[11px] font-mono text-slate-700">
                        {s.pickingSlot}
                      </div>
                      <div className="text-[11px] font-mono text-slate-400">
                        {s.reserveSlot}
                      </div>
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-800">
                      {s.stockPicking}/{s.pickingCapacity} · Pulm. {s.stockReserve}
                    </td>
                    <td className="py-2 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => onEditPalletization(s)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border transition-colors whitespace-nowrap ${
                          hasData
                            ? 'text-slate-700 bg-white border-slate-300 hover:bg-slate-50'
                            : 'text-amber-900 bg-amber-50 border-amber-300 hover:bg-amber-100'
                        }`}
                      >
                        <Pencil className="w-3 h-3" />
                        <span>{hasData ? 'Editar' : 'Cargar'}</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-xs text-slate-600">
          <span className="font-mono tabular-nums">
            Mostrando {filtered.length === 0 ? 0 : (safePage - 1) * pageSize + 1}–
            {Math.min(safePage * pageSize, filtered.length)} de {filtered.length} SKUs
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-300 rounded bg-white disabled:opacity-40"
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
              className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-300 rounded bg-white disabled:opacity-40"
            >
              <span>Siguiente</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
