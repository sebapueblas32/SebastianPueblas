import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  Upload,
  Menu,
  Snowflake,
  ChevronDown,
  FileCode,
  FileSpreadsheet,
  PackageCheck,
  ShoppingBag,
  ClipboardCheck,
} from 'lucide-react';
import { ActiveTab } from '../types/logistics';

const COMPANY_LOGO_SRC = '/assets/aistudio/logo_colmaco_08de3190.png';

interface HeaderBarProps {
  activeTab: ActiveTab;
  onExportCsv: () => void;
  onExportHtml: () => void;
  onOpenStockImport: () => void;
  onOpenOrdersImport: () => void;
  onOpenPrepareBranch: () => void;
  preparedBranchesCount: number;
  onOpenImportModal: () => void;
  onToggleMobileMenu: () => void;
}

const TAB_TITLES: Record<ActiveTab, string> = {
  queue: 'Cola de Reaprovisionamiento',
  'branch-readiness': 'Sucursales Armables con Stock Actual de Picking',
  'picking-order': 'Orden de Picking y Apilabilidad (C3 → PAN)',
  'picking-idle': 'Picking sin Pedidos o Baja Demanda',
  'warehouse-3d': 'Gemelo 3D del Depósito (Calles 5–0 y PAN)',
  'monthly-abc': 'Consolidado Mensual de Despachos y Reconfiguración ABC',
  'load-history': 'Historial de Cargas, Diagnósticos y Cumplimiento',
  waves: 'Ventanas y Sucursales (Bahía · Comodoro · Valle · Zona)',
  'zones-days': 'Configurar Zonas, Días y Sucursales',
  'abc-promo': 'Matriz ABC y Ofertas Activas',
  catalog: 'Catálogo de SKUs',
  calibration: 'Calibración del Motor de Prioridad',
};

function formatCurrentDate(date: Date): string {
  return new Intl.DateTimeFormat('es-AR', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

function formatCurrentTime(date: Date): string {
  return new Intl.DateTimeFormat('es-AR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date);
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
  activeTab,
  onExportCsv,
  onExportHtml,
  onOpenStockImport,
  onOpenOrdersImport,
  onOpenPrepareBranch,
  preparedBranchesCount,
  onOpenImportModal,
  onToggleMobileMenu,
}) => {
  const [now, setNow] = useState<Date>(() => new Date());
  const [logoError, setLogoError] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const intervalId = setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => clearInterval(intervalId);
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <header className="h-14 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-4 shrink-0">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onToggleMobileMenu}
          className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-md"
          aria-label="Abrir menú"
        >
          <Menu className="w-5 h-5" />
        </button>

        {logoError ? (
          <div className="lg:hidden w-7 h-7 rounded bg-slate-900 text-white flex items-center justify-center shrink-0">
            <Snowflake className="w-4 h-4" />
          </div>
        ) : (
          <img
            src={COMPANY_LOGO_SRC}
            alt="Logo Logística Colmaco"
            referrerPolicy="no-referrer"
            onError={() => setLogoError(true)}
            className="lg:hidden h-7 w-auto max-w-[125px] object-contain shrink-0"
          />
        )}

        <div className="flex items-center gap-2 text-sm min-w-0">
          <span className="font-bold text-slate-900 hidden sm:inline whitespace-nowrap">
            CDR
          </span>
          <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
            /
          </span>
          <h1 className="font-semibold text-slate-900 truncate">
            {TAB_TITLES[activeTab]}
          </h1>
        </div>
      </div>

      <div className="flex items-center gap-4 shrink-0">
        <div
          className="hidden sm:flex items-center gap-2 text-xs text-slate-600 font-mono tabular-nums whitespace-nowrap shrink-0"
          aria-label="Fecha y hora actual"
        >
          <span className="capitalize hidden md:inline">{formatCurrentDate(now)}</span>
          <span className="text-slate-300 hidden md:inline" aria-hidden="true">
            ·
          </span>
          <span className="font-semibold text-slate-900">{formatCurrentTime(now)}</span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenStockImport}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-sky-900 bg-sky-50 border border-sky-200 rounded-md hover:bg-sky-100 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700"
          >
            <PackageCheck className="w-3.5 h-3.5 shrink-0" />
            <span>Cargar Stock</span>
          </button>

          <button
            type="button"
            onClick={onOpenOrdersImport}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-amber-900 bg-amber-50 border border-amber-200 rounded-md hover:bg-amber-100 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700"
          >
            <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
            <span>Cargar Pedidos</span>
          </button>

          <button
            type="button"
            onClick={onOpenPrepareBranch}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700"
          >
            <ClipboardCheck className="w-3.5 h-3.5 shrink-0" />
            <span>
              Preparar Sucursal
              {preparedBranchesCount > 0 ? ` (${preparedBranchesCount})` : ''}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenImportModal}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700"
          >
            <Upload className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden xl:inline">Catálogo CSV</span>
          </button>

          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setExportMenuOpen((v) => !v)}
              aria-expanded={exportMenuOpen}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-sky-800 rounded-md hover:bg-sky-900 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>Exportar</span>
              <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-80" />
            </button>

            {exportMenuOpen && (
              <div className="absolute right-0 mt-1.5 w-60 bg-white border border-slate-200 rounded-md shadow-lg py-1 z-40">
                <button
                  type="button"
                  onClick={() => {
                    setExportMenuOpen(false);
                    onExportCsv();
                  }}
                  className="w-full px-3.5 py-2 text-left text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2.5"
                >
                  <FileSpreadsheet className="w-4 h-4 text-slate-400 shrink-0" />
                  <div>
                    <div className="font-medium text-slate-900">Plan de Reposición (.csv)</div>
                    <div className="text-[11px] text-slate-500">Planilla para Excel y autoelevadores</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExportMenuOpen(false);
                    onExportHtml();
                  }}
                  className="w-full px-3.5 py-2 text-left text-xs text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 border-t border-slate-100"
                >
                  <FileCode className="w-4 h-4 text-sky-700 shrink-0" />
                  <div>
                    <div className="font-medium text-slate-900">Aplicación HTML (.html)</div>
                    <div className="text-[11px] text-slate-500">Archivo único offline con tus datos</div>
                  </div>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
