import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  RotateCcw,
  Search,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import {
  DeletedOrderRecord,
  DeleteOrderReason,
  PreparedBranchRecord,
} from '../types/logistics';
import {
  BranchOrderSkuLine,
  BranchReadinessItem,
  BranchReadinessSummary,
} from '../engine/branchReadiness';
import { DeleteSkuOrderParams } from '../engine/branchPreparation';
import { SkuDrilldownPayload } from './SkuDrilldownModal';

interface PrepareBranchModalProps {
  isOpen: boolean;
  initialBranchKey?: string | null;
  readiness: BranchReadinessSummary;
  preparedBranches: PreparedBranchRecord[];
  onClose: () => void;
  onConfirmPrepareBranch: (branchKey: string) => void;
  onUndoPreparedBranch: (recordId: string) => void;
  onDeleteSkuOrder?: (params: DeleteSkuOrderParams) => DeletedOrderRecord | null;
  onOpenOrdersImport: () => void;
  onSelectSku: (skuId: string) => void;
  onOpenSkuList: (payload: SkuDrilldownPayload) => void;
}

type ModalListFilter = 'all' | 'today' | 'ready';

function formatBoxes(val: number): string {
  return Number.isInteger(val)
    ? val.toLocaleString('es-AR')
    : val.toLocaleString('es-AR', { maximumFractionDigits: 2 });
}

function formatTimeShort(iso: string): string {
  try {
    return new Intl.DateTimeFormat('es-AR', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

export const PrepareBranchModal: React.FC<PrepareBranchModalProps> = ({
  isOpen,
  initialBranchKey,
  readiness,
  preparedBranches,
  onClose,
  onConfirmPrepareBranch,
  onUndoPreparedBranch,
  onDeleteSkuOrder,
  onOpenOrdersImport,
  onSelectSku,
  onOpenSkuList,
}) => {
  const [search, setSearch] = useState('');
  const [listFilter, setListFilter] = useState<ModalListFilter>('all');
  const [selectedBranchKey, setSelectedBranchKey] = useState<string | null>(null);
  const [lastConfirmedMsg, setLastConfirmedMsg] = useState<string | null>(null);
  const [deletingLine, setDeletingLine] = useState<BranchOrderSkuLine | null>(null);
  const [deleteReason, setDeleteReason] = useState<DeleteOrderReason>('Sin stock / Faltante');
  const [deleteScope, setDeleteScope] = useState<'branch' | 'all'>('branch');

  useEffect(() => {
    if (!isOpen) return;
    setLastConfirmedMsg(null);
    setSearch('');
    if (
      initialBranchKey &&
      readiness.allBranches.some((b) => b.branchKey === initialBranchKey)
    ) {
      setSelectedBranchKey(initialBranchKey);
      setListFilter('all');
    } else {
      setSelectedBranchKey(readiness.allBranches[0]?.branchKey || null);
    }
  }, [isOpen, initialBranchKey]);

  // Keep selectedBranchKey valid after confirming a branch (auto-select next open branch)
  useEffect(() => {
    if (!isOpen) return;
    if (
      selectedBranchKey &&
      !readiness.allBranches.some((b) => b.branchKey === selectedBranchKey)
    ) {
      setSelectedBranchKey(readiness.allBranches[0]?.branchKey || null);
    }
  }, [isOpen, readiness.allBranches, selectedBranchKey]);

  const filteredBranches = useMemo(() => {
    const q = search.trim().toLowerCase();
    return readiness.allBranches.filter((b) => {
      if (listFilter === 'today' && !b.isTodayJornada) return false;
      if (listFilter === 'ready' && !b.canAssembleComplete) return false;
      if (q) {
        const hay = `${b.branchCode} ${b.branchName} ${b.locality} ${b.zoneName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [readiness.allBranches, listFilter, search]);

  const selectedBranch: BranchReadinessItem | null = useMemo(() => {
    if (!selectedBranchKey) return filteredBranches[0] || null;
    return (
      readiness.allBranches.find((b) => b.branchKey === selectedBranchKey) ||
      filteredBranches[0] ||
      null
    );
  }, [readiness.allBranches, filteredBranches, selectedBranchKey]);

  const previewStats = useMemo(() => {
    if (!selectedBranch) return null;
    const totalToDeduct = selectedBranch.coveredBoxes;
    const totalShortfall = selectedBranch.missingBoxes;
    const depletedToZeroCount = selectedBranch.skuLines.filter(
      (l) => l.pickingStock > 0 && l.pickingStock <= l.requestedBoxes + 0.0001
    ).length;
    return { totalToDeduct, totalShortfall, depletedToZeroCount };
  }, [selectedBranch]);

  if (!isOpen) return null;

  const handleConfirm = () => {
    if (!selectedBranch) return;
    const code = selectedBranch.branchCode;
    const name = selectedBranch.branchName;
    const deducted = selectedBranch.coveredBoxes;
    onConfirmPrepareBranch(selectedBranch.branchKey);
    setLastConfirmedMsg(
      `Suc. #${code} (${name}) preparada: -${formatBoxes(
        deducted
      )} bultos descontados del sector de picking.`
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="prepare-branch-title"
        onClick={(e) => e.stopPropagation()}
        className="bg-white border border-slate-200 rounded-md w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4 bg-white shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <ClipboardCheck className="w-5 h-5 text-emerald-700 shrink-0" />
            <div className="min-w-0">
              <h2
                id="prepare-branch-title"
                className="text-sm font-semibold text-slate-900 truncate"
              >
                Indicar Sucursal Preparada (Descuento en Sector de Picking)
              </h2>
              <p className="text-xs text-slate-500">
                Seleccioná la sucursal que se preparó para descontar su pedido directamente del stock de picking y actualizar el saldo disponible.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Inline confirmation banner */}
        {lastConfirmedMsg && (
          <div className="px-5 py-2.5 bg-emerald-50 border-b border-emerald-200 text-xs text-emerald-900 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2 font-medium">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>{lastConfirmedMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => setLastConfirmedMsg(null)}
              className="text-emerald-800 hover:underline font-medium shrink-0"
            >
              Ocultar
            </button>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto">
          {!readiness.hasBranchOrderData && preparedBranches.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <ShoppingBag className="w-8 h-8 text-slate-400 mx-auto" />
              <div className="text-sm font-semibold text-slate-900">
                No hay pedidos por sucursal cargados actualmente
              </div>
              <p className="text-xs text-slate-600 max-w-md mx-auto">
                Para descontar el pedido de una sucursal del sector de picking, primero cargá el archivo de pedidos con la columna de sucursal/local.
              </p>
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenOrdersImport();
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-sky-800 hover:bg-sky-900 rounded-md"
                >
                  <ShoppingBag className="w-4 h-4" />
                  <span>Cargar Archivo de Pedidos</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 min-h-[420px]">
              {/* Left Column: Branch selector */}
              <div className="lg:col-span-5 flex flex-col min-h-0 max-h-[540px]">
                <div className="p-3.5 border-b border-slate-200 space-y-2.5 bg-slate-50/70 shrink-0">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Buscar sucursal por nro., nombre o zona..."
                      className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700"
                    />
                  </div>

                  <div className="inline-flex w-full border border-slate-200 rounded-md overflow-hidden bg-white text-[11px]">
                    {(
                      [
                        { id: 'all', label: `Todas (${readiness.allBranches.length})` },
                        {
                          id: 'today',
                          label: `Hoy ${readiness.referenceDay} (${readiness.todayAllBranches.length})`,
                        },
                        {
                          id: 'ready',
                          label: `Completas (${readiness.totalReadyBranches})`,
                        },
                      ] as Array<{ id: ModalListFilter; label: string }>
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setListFilter(tab.id)}
                        className={`flex-1 px-2 py-1.5 font-medium transition-colors whitespace-nowrap ${
                          listFilter === tab.id
                            ? 'bg-slate-900 text-white'
                            : 'text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
                  {filteredBranches.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500">
                      {readiness.allBranches.length === 0
                        ? 'Todas las sucursales con pedido cargado ya fueron preparadas.'
                        : 'Ninguna sucursal coincide con el filtro.'}
                    </div>
                  ) : (
                    filteredBranches.map((b) => {
                      const isSelected = selectedBranch?.branchKey === b.branchKey;
                      return (
                        <button
                          key={b.branchKey}
                          type="button"
                          onClick={() => setSelectedBranchKey(b.branchKey)}
                          className={`w-full text-left px-4 py-2.5 transition-colors flex items-start justify-between gap-2 ${
                            isSelected
                              ? 'bg-sky-50 border-l-2 border-l-sky-800'
                              : 'hover:bg-slate-50 border-l-2 border-l-transparent'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 text-xs">
                              <span className="font-mono tabular-nums font-semibold text-slate-900">
                                #{b.branchCode}
                              </span>
                              <span className="font-medium text-slate-900 truncate">
                                {b.branchName}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                              {b.zoneName} · {b.dayGroupLabel}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="font-mono tabular-nums text-xs font-semibold text-slate-900">
                              {formatBoxes(b.totalBoxes)} b.
                            </div>
                            <div
                              className={`text-[11px] font-mono tabular-nums ${
                                b.canAssembleComplete
                                  ? 'text-emerald-700 font-medium'
                                  : 'text-amber-700'
                              }`}
                            >
                              {b.canAssembleComplete
                                ? `${b.skuCount} SKUs · Completa`
                                : `Faltan ${b.missingSkuCount}/${b.skuCount} SKUs`}
                            </div>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Right Column: Deduction preview & Confirm */}
              <div className="lg:col-span-7 flex flex-col min-h-0 max-h-[540px]">
                {!selectedBranch || !previewStats ? (
                  <div className="flex-1 flex items-center justify-center p-8 text-xs text-slate-500">
                    Seleccioná una sucursal de la lista para revisar el impacto en picking.
                  </div>
                ) : (
                  <>
                    <div className="p-4 border-b border-slate-200 space-y-3 shrink-0 bg-white">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="text-sm font-semibold text-slate-900">
                            Sucursal #{selectedBranch.branchCode} · {selectedBranch.branchName}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            {selectedBranch.zoneName}
                            {selectedBranch.locality ? ` · ${selectedBranch.locality}` : ''} ·{' '}
                            {selectedBranch.dayGroupLabel}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            onOpenSkuList({
                              title: `Pedido a Descontar · Suc. #${selectedBranch.branchCode} ${selectedBranch.branchName}`,
                              subtitle: `${selectedBranch.skuCount} SKUs · ${formatBoxes(
                                selectedBranch.totalBoxes
                              )} bultos pedidos`,
                              skuIds: selectedBranch.skuLines.map((l) => l.skuId),
                              highlightMetric: 'picking',
                              branchContext: {
                                branchKey: selectedBranch.branchKey,
                                branchCode: selectedBranch.branchCode,
                                branchName: selectedBranch.branchName,
                                zoneId: selectedBranch.zoneId,
                              },
                            })
                          }
                          className="text-xs font-mono tabular-nums font-medium text-sky-800 hover:underline shrink-0"
                        >
                          Ver {selectedBranch.skuCount} SKUs en modal
                        </button>
                      </div>

                      {/* Deduction KPI strip */}
                      <div className="grid grid-cols-3 gap-2.5 text-xs">
                        <div className="p-2.5 border border-slate-200 rounded bg-slate-50/70">
                          <div className="text-[11px] text-slate-500">Pedido Sucursal</div>
                          <div className="font-mono tabular-nums font-semibold text-slate-900 text-sm mt-0.5">
                            {formatBoxes(selectedBranch.totalBoxes)} b.
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                            {selectedBranch.skuCount} SKUs
                          </div>
                        </div>
                        <div className="p-2.5 border border-emerald-200 rounded bg-emerald-50/60">
                          <div className="text-[11px] text-emerald-800">Descuenta de Picking</div>
                          <div className="font-mono tabular-nums font-semibold text-emerald-900 text-sm mt-0.5">
                            -{formatBoxes(previewStats.totalToDeduct)} b.
                          </div>
                          <div className="text-[11px] text-emerald-800 font-mono tabular-nums">
                            {previewStats.depletedToZeroCount} SKUs quedan en 0
                          </div>
                        </div>
                        <div
                          className={`p-2.5 border rounded ${
                            previewStats.totalShortfall > 0
                              ? 'border-amber-200 bg-amber-50/70'
                              : 'border-slate-200 bg-slate-50/70'
                          }`}
                        >
                          <div
                            className={`text-[11px] ${
                              previewStats.totalShortfall > 0
                                ? 'text-amber-800'
                                : 'text-slate-500'
                            }`}
                          >
                            Faltante en Picking
                          </div>
                          <div
                            className={`font-mono tabular-nums font-semibold text-sm mt-0.5 ${
                              previewStats.totalShortfall > 0
                                ? 'text-amber-900'
                                : 'text-emerald-700'
                            }`}
                          >
                            {formatBoxes(previewStats.totalShortfall)} b.
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                            {selectedBranch.missingSkuCount} SKUs sin cubrir
                          </div>
                        </div>
                      </div>

                      {previewStats.totalShortfall > 0 && (
                        <div className="p-2.5 bg-amber-50 border border-amber-200 rounded text-xs text-amber-900 flex items-start gap-2">
                          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                          <span>
                            Esta sucursal tiene{' '}
                            <strong className="font-mono tabular-nums">
                              {selectedBranch.missingSkuCount} SKUs
                            </strong>{' '}
                            con stock de picking menor al pedido. Al confirmar, se descontará el
                            picking disponible hasta <span className="font-mono">0</span> (sin tocar
                            el pulmón) y el pedido se marcará como preparado.
                          </span>
                        </div>
                      )}
                      {deletingLine && onDeleteSkuOrder && (
                        <div className="p-2.5 bg-rose-50 border border-rose-200 rounded text-xs space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-rose-950">
                              Eliminar pedido de <span className="font-mono">{deletingLine.skuId}</span> ({formatBoxes(deletingLine.requestedBoxes)} b.)
                            </span>
                            <button
                              type="button"
                              onClick={() => setDeletingLine(null)}
                              className="text-rose-800 hover:underline font-medium"
                            >
                              Cancelar
                            </button>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <select
                              value={deleteReason}
                              onChange={(e) => setDeleteReason(e.target.value as DeleteOrderReason)}
                              className="px-2 py-1 bg-white border border-rose-300 rounded text-xs text-slate-900"
                            >
                              <option value="Sin stock / Faltante">Sin stock / Faltante</option>
                              <option value="Cancelado por sucursal">Cancelado por sucursal</option>
                              <option value="Error de pedido / Duplicado">Error de pedido / Duplicado</option>
                              <option value="Otro motivo">Otro motivo</option>
                            </select>
                            <div className="inline-flex border border-rose-300 rounded overflow-hidden bg-white text-[11px]">
                              <button
                                type="button"
                                onClick={() => setDeleteScope('branch')}
                                className={`px-2 py-1 font-medium ${
                                  deleteScope === 'branch' ? 'bg-rose-800 text-white' : 'text-slate-700'
                                }`}
                              >
                                Solo Suc. #{selectedBranch.branchCode}
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteScope('all')}
                                className={`px-2 py-1 font-medium ${
                                  deleteScope === 'all' ? 'bg-rose-800 text-white' : 'text-slate-700'
                                }`}
                              >
                                Todas las suc.
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteSkuOrder({
                                  skuId: deletingLine.skuId,
                                  skuName: deletingLine.skuName,
                                  scope: deleteScope,
                                  branchKey: selectedBranch.branchKey,
                                  branchCode: selectedBranch.branchCode,
                                  branchName: selectedBranch.branchName,
                                  branchZoneId: selectedBranch.zoneId,
                                  reason: deleteReason,
                                });
                                setDeletingLine(null);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 font-medium text-white bg-rose-700 hover:bg-rose-800 rounded"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Eliminar pedido</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Preview table */}
                    <div className="flex-1 overflow-y-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                          <tr>
                            <th className="py-2 px-3">SKU / Artículo</th>
                            <th className="py-2 px-2">Slot</th>
                            <th className="py-2 px-2 text-right">Picking Hoy</th>
                            <th className="py-2 px-2 text-right">Descuenta</th>
                            <th className="py-2 px-2 text-right">Queda</th>
                            {onDeleteSkuOrder && (
                              <th className="py-2 px-2 text-right" aria-label="Eliminar pedido" />
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {selectedBranch.skuLines.map((line) => {
                            const deduct = line.coveredBoxes;
                            const remaining = Math.max(
                              0,
                              Math.round((line.pickingStock - deduct) * 100) / 100
                            );
                            return (
                              <tr
                                key={line.skuId}
                                onClick={() => line.inCatalog && onSelectSku(line.skuId)}
                                className={
                                  line.inCatalog
                                    ? 'hover:bg-sky-50/50 cursor-pointer'
                                    : 'bg-slate-50/40'
                                }
                              >
                                <td className="py-2 px-3 min-w-0">
                                  <span className="font-mono tabular-nums font-medium text-sky-900 mr-1.5">
                                    {line.skuId}
                                  </span>
                                  <span className="text-slate-800 truncate">
                                    {line.skuName}
                                  </span>
                                </td>
                                <td className="py-2 px-2 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                                  {line.pickingSlot}
                                </td>
                                <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                                  {formatBoxes(line.pickingStock)}
                                </td>
                                <td className="py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                                  <span className="font-semibold text-emerald-800">
                                    -{formatBoxes(deduct)}
                                  </span>
                                  {line.missingBoxes > 0 && (
                                    <span className="text-[10px] text-amber-700 ml-1">
                                      (falta {formatBoxes(line.missingBoxes)})
                                    </span>
                                  )}
                                </td>
                                <td
                                  className={`py-2 px-2 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                                    remaining === 0 ? 'text-red-700' : 'text-slate-900'
                                  }`}
                                >
                                  {formatBoxes(remaining)}
                                </td>
                                {onDeleteSkuOrder && (
                                  <td className="py-2 px-2 text-right whitespace-nowrap">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setDeletingLine(line);
                                        setDeleteReason('Sin stock / Faltante');
                                        setDeleteScope('branch');
                                      }}
                                      title={`Eliminar pedido de ${line.skuId}`}
                                      className="p-1 text-slate-400 hover:text-rose-700 rounded"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </td>
                                )}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Confirm footer */}
                    <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 shrink-0">
                      <span className="text-[11px] text-slate-600">
                        Solo se descuenta del sector de picking (pulmón intacto). Reversible con{' '}
                        <span className="font-medium text-slate-800">Deshacer</span>.
                      </span>
                      <button
                        type="button"
                        onClick={handleConfirm}
                        className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white rounded-md transition-colors whitespace-nowrap ${
                          selectedBranch.canAssembleComplete
                            ? 'bg-emerald-700 hover:bg-emerald-800'
                            : 'bg-amber-700 hover:bg-amber-800'
                        }`}
                      >
                        <ClipboardCheck className="w-4 h-4" />
                        <span>
                          {selectedBranch.canAssembleComplete
                            ? `Confirmar Suc. #${selectedBranch.branchCode} y Descontar de Picking`
                            : `Confirmar Parcial Suc. #${selectedBranch.branchCode} (-${formatBoxes(
                                previewStats.totalToDeduct
                              )} b.)`}
                        </span>
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Prepared branches log with Undo */}
          {preparedBranches.length > 0 && (
            <div className="border-t border-slate-200 bg-slate-50/70 px-5 py-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="font-semibold text-slate-900">
                  Sucursales preparadas en este turno ({preparedBranches.length})
                </div>
                <div className="font-mono tabular-nums text-slate-600">
                  Total descontado de picking:{' '}
                  <span className="font-semibold text-emerald-800">
                    -
                    {formatBoxes(
                      preparedBranches.reduce(
                        (s, r) => s + r.totalDeductedPickingBoxes,
                        0
                      )
                    )}{' '}
                    bultos
                  </span>
                </div>
              </div>

              <div className="divide-y divide-slate-200 border border-slate-200 rounded-md bg-white max-h-44 overflow-y-auto">
                {preparedBranches.map((rec) => (
                  <div
                    key={rec.id}
                    className="px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        #{rec.branchCode}
                      </span>
                      <span className="font-medium text-slate-800">{rec.branchName}</span>
                      <span className="text-slate-400">·</span>
                      <span className="text-slate-500">{rec.zoneName}</span>
                      <span className="text-slate-400">·</span>
                      <span className="font-mono tabular-nums text-emerald-800 font-medium">
                        -{formatBoxes(rec.totalDeductedPickingBoxes)} b. picking
                      </span>
                      <span className="text-slate-400">·</span>
                      <button
                        type="button"
                        onClick={() =>
                          onOpenSkuList({
                            title: `SKUs descontados · Suc. #${rec.branchCode} ${rec.branchName}`,
                            subtitle: `Preparada a las ${formatTimeShort(
                              rec.preparedAtIso
                            )} · -${formatBoxes(rec.totalDeductedPickingBoxes)} bultos de picking`,
                            skuIds: rec.deductions.map((d) => d.skuId),
                            highlightMetric: 'picking',
                          })
                        }
                        className="font-mono tabular-nums text-sky-800 hover:underline cursor-pointer"
                      >
                        {rec.skuCount} SKUs
                      </button>
                      <span className="font-mono tabular-nums text-[11px] text-slate-400">
                        {formatTimeShort(rec.preparedAtIso)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onUndoPreparedBranch(rec.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded transition-colors shrink-0"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Deshacer</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
