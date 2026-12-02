import React, { useMemo, useState } from 'react';
import {
  X,
  Download,
  Upload,
  AlertCircle,
  PackageCheck,
  FileSpreadsheet,
  ShoppingBag,
} from 'lucide-react';
import {
  AggregatedOrderRow,
  BranchRecord,
  OrderLineSnapshot,
  OrdersParseStats,
  PreparedDispatchSlot,
  SkuItem,
  StockSnapshotParseStats,
  StockSnapshotRow,
  StorageBufferUc,
} from '../types/logistics';
import {
  downloadImportTemplateCsv,
  downloadOrdersTemplateCsv,
  downloadStockTemplateCsv,
  parseCsvToSkus,
  parseOrdersCsv,
  parseStockSnapshotCsv,
  summarizeStorageBufferUcs,
} from '../utils/csvHelper';

export type ImportModalTab = 'stock' | 'orders' | 'catalog';

interface CsvImportModalProps {
  isOpen: boolean;
  initialTab?: ImportModalTab;
  existingSkus: SkuItem[];
  branches?: BranchRecord[];
  onClose: () => void;
  onImportSkus: (items: SkuItem[], mode: 'merge' | 'replace', fileName: string) => void;
  onImportStockSnapshot: (
    rows: StockSnapshotRow[],
    stats: StockSnapshotParseStats,
    fileName: string,
    preparedDispatchSlots: PreparedDispatchSlot[],
    storageBufferUcs: StorageBufferUc[]
  ) => void;
  onImportOrdersSnapshot: (
    rows: AggregatedOrderRow[],
    mode: 'replace_demand' | 'add_demand',
    stats: OrdersParseStats,
    orderLines: OrderLineSnapshot[],
    fileName: string
  ) => void;
}

export const CsvImportModal: React.FC<CsvImportModalProps> = ({
  isOpen,
  initialTab = 'stock',
  existingSkus,
  branches = [],
  onClose,
  onImportSkus,
  onImportStockSnapshot,
  onImportOrdersSnapshot,
}) => {
  const [activeTab, setActiveTab] = useState<ImportModalTab>(initialTab);
  const [csvText, setCsvText] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [catalogMode, setCatalogMode] = useState<'merge' | 'replace'>('merge');
  const [ordersMode, setOrdersMode] = useState<'replace_demand' | 'add_demand'>('replace_demand');
  const [errors, setErrors] = useState<string[]>([]);

  React.useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      setErrors([]);
    }
  }, [isOpen, initialTab]);

  const stockPreview = useMemo(() => {
    if (activeTab !== 'stock' || !csvText.trim()) return null;
    const parsed = parseStockSnapshotCsv(csvText);
    const existingSet = new Set(existingSkus.map((s) => s.id.toUpperCase()));
    let matchedCount = 0;
    let newCount = 0;
    let totalPicking = 0;
    let totalReserve = 0;
    let zeroPickingCount = 0;

    for (const row of parsed.rows) {
      if (existingSet.has(row.skuId.toUpperCase())) matchedCount += 1;
      else newCount += 1;
      totalPicking += row.stockPicking;
      totalReserve += row.stockReserve;
      if (row.stockPicking === 0) zeroPickingCount += 1;
    }

    const bufferSummary = summarizeStorageBufferUcs(parsed.storageBufferUcs);

    return {
      ...parsed,
      bufferSummary,
      matchedCount,
      newCount,
      totalPicking,
      totalReserve,
      zeroPickingCount,
    };
  }, [activeTab, csvText, existingSkus]);

  const ordersPreview = useMemo(() => {
    if (activeTab !== 'orders' || !csvText.trim()) return null;
    return parseOrdersCsv(csvText, branches);
  }, [activeTab, csvText, branches]);

  if (!isOpen) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      setCsvText(String(reader.result || ''));
      setErrors([]);
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleResetAndClose = () => {
    setCsvText('');
    setFileName(null);
    setErrors([]);
    onClose();
  };

  const handleSwitchTab = (nextTab: ImportModalTab) => {
    setActiveTab(nextTab);
    setCsvText('');
    setFileName(null);
    setErrors([]);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedFileName =
      fileName ||
      (activeTab === 'stock'
        ? 'Pegado manual (Stock)'
        : activeTab === 'orders'
          ? 'Pegado manual (Pedidos)'
          : 'Pegado manual (Catálogo)');

    if (activeTab === 'stock') {
      const {
        rows,
        errors: parseErrors,
        stats,
        preparedDispatchSlots,
        storageBufferUcs,
      } = parseStockSnapshotCsv(csvText);
      if (
        rows.length === 0 &&
        preparedDispatchSlots.length === 0 &&
        storageBufferUcs.length === 0
      ) {
        setErrors(
          parseErrors.length > 0
            ? parseErrors
            : ['No se encontraron filas de stock válidas luego de aplicar los filtros WMS.']
        );
        return;
      }
      onImportStockSnapshot(
        rows,
        stats,
        resolvedFileName,
        preparedDispatchSlots,
        storageBufferUcs
      );
      handleResetAndClose();
      return;
    }

    if (activeTab === 'orders') {
      const { rows, errors: parseErrors, stats, orderLines } = parseOrdersCsv(
        csvText,
        branches
      );
      if (rows.length === 0) {
        setErrors(
          parseErrors.length > 0
            ? parseErrors
            : ['No se encontraron pedidos válidos para procesar.']
        );
        return;
      }
      onImportOrdersSnapshot(rows, ordersMode, stats, orderLines, resolvedFileName);
      handleResetAndClose();
      return;
    }

    const { items, errors: parseErrors } = parseCsvToSkus(csvText);
    if (items.length === 0) {
      setErrors(
        parseErrors.length > 0
          ? parseErrors
          : ['No se encontraron registros válidos para importar.']
      );
      return;
    }
    onImportSkus(items, catalogMode, resolvedFileName);
    handleResetAndClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/35"
      onClick={handleResetAndClose}
    >
      <div
        className="w-full max-w-2xl bg-white border border-slate-200 rounded-md overflow-hidden max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              {activeTab === 'stock'
                ? 'Cargar Archivo de Stock del Depósito (.csv)'
                : activeTab === 'orders'
                  ? 'Cargar Pedidos de Sucursales / Clientes (.csv)'
                  : 'Importar Demanda Diaria y Catálogo Completo (.csv)'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {activeTab === 'stock'
                ? 'Descarta Rebalse, CCA, Tránsito, Reservado y Reservado Despacho. Unifica Disponible + Reservado Compras en la misma posición.'
                : activeTab === 'orders'
                  ? 'Suma el total de bultos pedidos por artículo sin importar la fecha del pedido, y pondera la urgencia por antigüedad (tope 10 días WMS).'
                  : 'Cargá el archivo completo de tu ERP/WMS con demanda por grupo de sucursales (G1..G4) y maestros de SKU.'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleResetAndClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded"
            aria-label="Cerrar modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="px-6 pt-4 shrink-0">
          <div className="inline-flex flex-wrap p-1 bg-slate-100 rounded-md w-full sm:w-auto gap-1">
            <button
              type="button"
              onClick={() => handleSwitchTab('stock')}
              className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                activeTab === 'stock'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <PackageCheck className="w-3.5 h-3.5" />
              <span>Stock del Depósito</span>
            </button>
            <button
              type="button"
              onClick={() => handleSwitchTab('orders')}
              className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                activeTab === 'orders'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>Cargar Pedidos</span>
            </button>
            <button
              type="button"
              onClick={() => handleSwitchTab('catalog')}
              className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                activeTab === 'catalog'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Demanda y Catálogo</span>
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto">
          <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 bg-slate-50 border border-slate-200 rounded-md text-xs">
            <div className="text-slate-700 max-w-md">
              {activeTab === 'stock'
                ? 'Compatible con el reporte WMS (Reporte_uc_contenido: Art., Descripción, UxC, Tipo stock, Cantidad, Calle, Posición, Nivel, Vto) o plantilla simple. Descarta Rebalse, CCA, Tránsito, Reservado, Reservado Despacho y Buffer Envases; unifica Disponible + Reservado Compras.'
                : activeTab === 'orders'
                  ? 'Compatible con Reporte_pedidos (Local, Nro. Pedido / Lote, Tipo, Fecha emision, Cod. Interno, Descripción, UxC, Cant. Pedida, Cant. Entregada), exporte ERP anterior o plantilla simple. Suma el 100% de bultos pendientes sin filtrar por fecha.'
                  : '¿Necesitás el esquema exacto de columnas de catálogo y demanda?'}
            </div>
            <button
              type="button"
              onClick={
                activeTab === 'stock'
                  ? downloadStockTemplateCsv
                  : activeTab === 'orders'
                    ? downloadOrdersTemplateCsv
                    : downloadImportTemplateCsv
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium text-sky-800 bg-white border border-slate-300 rounded hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>
                {activeTab === 'stock'
                  ? 'Descargar Plantilla de Stock'
                  : activeTab === 'orders'
                    ? 'Descargar Plantilla de Pedidos'
                    : 'Descargar Plantilla Catálogo'}
              </span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <label className="block">
              <span className="text-slate-700 font-medium block mb-1">
                {activeTab === 'stock'
                  ? 'Seleccionar archivo de stock (.csv / .txt)'
                  : activeTab === 'orders'
                    ? 'Seleccionar archivo de pedidos (.csv / .txt)'
                    : 'Seleccionar archivo .csv'}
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

            {activeTab === 'stock' ? (
              <div className="p-3 bg-sky-50/70 border border-sky-200 rounded text-sky-900 flex flex-col justify-center">
                <div className="font-semibold text-[11px]">
                  Limpieza previa de stock activada
                </div>
                <div className="text-[11px] text-sky-800 mt-0.5 leading-snug">
                  Al cargar este archivo se borra previamente todo el stock anterior (y cualquier dato ficticio) para mostrar únicamente el stock real del depósito.
                </div>
              </div>
            ) : activeTab === 'orders' ? (
              <label className="block">
                <span className="text-slate-700 font-medium block mb-1">
                  Cómo aplicar la demanda de pedidos
                </span>
                <select
                  value={ordersMode}
                  onChange={(e) =>
                    setOrdersMode(e.target.value as 'replace_demand' | 'add_demand')
                  }
                  className="w-full px-3 py-1.5 border border-slate-300 rounded text-slate-900 bg-white"
                >
                  <option value="replace_demand">
                    Reemplazar demanda del turno con estos pedidos
                  </option>
                  <option value="add_demand">
                    Sumar a la demanda ya cargada hoy
                  </option>
                </select>
              </label>
            ) : (
              <label className="block">
                <span className="text-slate-700 font-medium block mb-1">
                  Modo de carga
                </span>
                <select
                  value={catalogMode}
                  onChange={(e) =>
                    setCatalogMode(e.target.value as 'merge' | 'replace')
                  }
                  className="w-full px-3 py-1.5 border border-slate-300 rounded text-slate-900 bg-white"
                >
                  <option value="merge">
                    Actualizar / Agregar al catálogo actual
                  </option>
                  <option value="replace">
                    Reemplazar lista activa con este CSV
                  </option>
                </select>
              </label>
            )}
          </div>

          <label className="block text-xs">
            <span className="text-slate-700 font-medium block mb-1">
              O pegá el contenido del archivo CSV directamente
            </span>
            <textarea
              rows={5}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder={
                activeTab === 'stock'
                  ? 'Reporte_uc_contenido,,,,,,,,,,,,,,,,\nArt.,Descripción,UxC,Destino,Tipo stock,Cantidad,Kgs.,Layout,Nave,Sector,Calle,Posición,Nivel,UC,F. Creación,Controlada,Vto\n100641,SARDINAS PUGLISI ACEIT 170Grs,24,625300,Disponible,239,,210,Nave CDR,Zona de almacenamiento,Calle 1,34,1,1019698,30/11/2026,Si,03/08/2030'
                  : activeTab === 'orders'
                    ? 'Reporte_pedidos,,,,,,,,,\nLocal,Nro. Pedido / Lote,Tipo,Fecha emision,Legajo,Cod. Interno,Descripción,UxC,Cant. Pedida,Cant. Entregada\n1,286536,RECEPCION PROV,30/11/2026 07:32:32,570,120846,ATUN PUGLISI S/S NATUR 170Grs,24,2,0'
                    : 'sku,nombre,categoria,abc,zona,pasillo,picking_slot,pulmon_slot,stock_picking,capacidad_picking,stock_pulmon,bultos_pallet,bultos_camada,oferta,dias_vencimiento,demanda_G1,demanda_G2,demanda_G3,demanda_G4'
              }
              className="w-full p-3 font-mono text-[11px] border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-700"
            />
          </label>

          {/* Live Stock Preview with Filtering & Unification Summary */}
          {activeTab === 'stock' && stockPreview && stockPreview.stats.totalDataRows > 0 && (
            <div className="p-3.5 bg-sky-50 border border-sky-200 rounded-md text-xs text-sky-950 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono tabular-nums">
                <div>
                  <strong>{stockPreview.rows.length}</strong> SKUs válidos ·{' '}
                  <span>{stockPreview.matchedCount} actualizan catálogo</span>
                  {stockPreview.newCount > 0 && (
                    <span> · {stockPreview.newCount} nuevos SKUs</span>
                  )}
                </div>
                <div className="text-sky-900">
                  Picking: <strong>{stockPreview.totalPicking.toLocaleString('es-AR')}</strong> · Pulmón:{' '}
                  <strong>{stockPreview.totalReserve.toLocaleString('es-AR')}</strong>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-sky-900 border-t border-sky-200/80 pt-1.5 font-mono tabular-nums">
                <span>
                  Posiciones unificadas (Disponible + Res. Compras):{' '}
                  <strong>{stockPreview.stats.unifiedPositionsCount}</strong>
                </span>
                {stockPreview.preparedDispatchSlots.length > 0 && (
                  <>
                    <span>·</span>
                    <span className="text-teal-800 font-semibold">
                      Sucursales preparadas 3D (Res. Despacho):{' '}
                      {stockPreview.preparedDispatchSlots.length} pos.
                    </span>
                  </>
                )}
                <span>·</span>
                <span>
                  Filas descartadas:{' '}
                  <strong>{stockPreview.stats.discardedRows}</strong>
                  {stockPreview.stats.discardedRows > 0 &&
                    ` (${Object.entries(stockPreview.stats.discardedByType)
                      .map(([k, v]) => `${k}: ${v}`)
                      .join(', ')})`}
                </span>
              </div>

              {stockPreview.bufferSummary.totalUcs > 0 && (
                <div
                  className={`mt-2 p-2.5 rounded border text-[11px] font-mono tabular-nums ${
                    stockPreview.bufferSummary.hasAlarm
                      ? 'bg-red-50 border-red-300 text-red-950'
                      : 'bg-white border-sky-200 text-slate-800'
                  }`}
                >
                  {stockPreview.bufferSummary.hasAlarm &&
                  stockPreview.bufferSummary.oldestUc ? (
                    <div className="space-y-0.5">
                      <div className="font-semibold text-red-800 flex items-center gap-1.5">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          ALARMA BUFFER DE ALMACENAMIENTO (&gt; 4 días):{' '}
                          {stockPreview.bufferSummary.overdueCount} de{' '}
                          {stockPreview.bufferSummary.totalUcs} UCs superan el límite
                        </span>
                      </div>
                      <div className="text-red-900">
                        UC más vieja:{' '}
                        <strong>{stockPreview.bufferSummary.oldestUc.uc}</strong> ·{' '}
                        <strong>{stockPreview.bufferSummary.oldestUc.ageDays} días</strong>
                        {stockPreview.bufferSummary.oldestUc.createdDateIso
                          ? ` (F. Creación ${stockPreview.bufferSummary.oldestUc.createdDateIso})`
                          : ''}{' '}
                        · {stockPreview.bufferSummary.oldestUc.skuId} (
                        {stockPreview.bufferSummary.oldestUc.totalQty} b.) · Se simularán en
                        sector Docks 3D.
                      </div>
                    </div>
                  ) : (
                    <div>
                      Buffer de Almacenamiento:{' '}
                      <strong>{stockPreview.bufferSummary.totalUcs} UCs</strong> (
                      {stockPreview.bufferSummary.totalBoxes.toLocaleString('es-AR')} b.) · UC
                      más vieja:{' '}
                      <strong>{stockPreview.bufferSummary.oldestUc?.uc}</strong> (
                      {stockPreview.bufferSummary.oldestUc?.ageDays ?? 0}d ≤ 4d) · Se simularán
                      en sector Docks 3D.
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Live Orders Aggregation Preview */}
          {activeTab === 'orders' && ordersPreview && ordersPreview.rows.length > 0 && (
            <div className="p-3.5 bg-sky-50 border border-sky-200 rounded-md text-xs text-sky-950 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono tabular-nums">
                <div>
                  <strong>{ordersPreview.stats.rawRows}</strong> líneas de pedido agrupadas en{' '}
                  <strong>{ordersPreview.stats.uniqueSkus}</strong> artículos
                </div>
                <div>
                  Total pedido (todas las fechas):{' '}
                  <strong>{ordersPreview.stats.totalBoxes.toLocaleString('es-AR')} bultos</strong>
                  {ordersPreview.stats.qtyScaleFactor === 1000 && (
                    <span className="ml-1.5 text-[11px] text-sky-800">(escala ERP ÷1000)</span>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] border-t border-sky-200/80 pt-1.5 font-mono tabular-nums">
                <span className={ordersPreview.stats.nearExpirationSkus > 0 ? 'text-red-700 font-semibold' : ''}>
                  Urgentes por vencer (≥ 8 días de 10): {ordersPreview.stats.nearExpirationSkus} SKUs
                </span>
                <span>·</span>
                <span className={ordersPreview.stats.expiredSkus > 0 ? 'text-red-700 font-semibold' : ''}>
                  Vencidos hoy (≥ 10 días): {ordersPreview.stats.expiredSkus} SKUs
                </span>
                {ordersPreview.stats.oldestOrderDate && ordersPreview.stats.newestOrderDate && (
                  <>
                    <span>·</span>
                    <span className="text-sky-900">
                      Rango fechas sumadas: {ordersPreview.stats.oldestOrderDate} →{' '}
                      {ordersPreview.stats.newestOrderDate}
                    </span>
                  </>
                )}
                {(ordersPreview.stats.fullyDeliveredRows ?? 0) > 0 && (
                  <>
                    <span>·</span>
                    <span className="text-emerald-800">
                      Ya entregadas omitidas: {ordersPreview.stats.fullyDeliveredRows}
                    </span>
                  </>
                )}
              </div>
            </div>
          )}

          {errors.length > 0 && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-800 space-y-1">
              <div className="flex items-center gap-1.5 font-semibold">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>Avisos al procesar el archivo</span>
              </div>
              {errors.map((err, i) => (
                <div key={i}>{err}</div>
              ))}
            </div>
          )}

          <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={handleResetAndClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={!csvText.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-sky-800 rounded-md hover:bg-sky-900 disabled:opacity-40"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>
                {activeTab === 'stock'
                  ? 'Aplicar Stock Filtrado'
                  : activeTab === 'orders'
                    ? 'Sumar y Priorizar Pedidos'
                    : 'Procesar y Priorizar'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
