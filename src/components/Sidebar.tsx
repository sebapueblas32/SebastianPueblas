import React, { useState } from 'react';
import {
  ListOrdered,
  Clock,
  Layers,
  Database,
  SlidersHorizontal,
  RotateCcw,
  Snowflake,
  CalendarCog,
  Box,
  History,
  CalendarRange,
  PackageMinus,
  Store,
  Route,
} from 'lucide-react';
import { ActiveTab } from '../types/logistics';

const COMPANY_LOGO_SRC = '/assets/aistudio/logo_colmaco_08de3190.png';

interface SidebarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  activeTodayCount: number;
  totalCatalogCount: number;
  branchesCount: number;
  criticalCount: number;
  pendingCount: number;
  pickingOrderDeviationsCount: number;
  pickingIdleCount: number;
  readyBranchesCount: number;
  orderBranchesCount: number;
  loadHistoryCount: number;
  monthlySnapshotsCount: number;
  onInspectSkuBucket: (bucket: 'active' | 'catalog' | 'critical') => void;
  onResetDemo: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  activeTodayCount,
  totalCatalogCount,
  branchesCount,
  criticalCount,
  pendingCount,
  pickingOrderDeviationsCount,
  pickingIdleCount,
  readyBranchesCount,
  orderBranchesCount,
  loadHistoryCount,
  monthlySnapshotsCount,
  onInspectSkuBucket,
  onResetDemo,
}) => {
  const [logoError, setLogoError] = useState(false);

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    icon: React.ReactNode;
    meta?: string;
  }> = [
    {
      id: 'queue',
      label: 'Cola de Reaprovisionamiento',
      icon: <ListOrdered className="w-4 h-4 shrink-0" />,
      meta: pendingCount > 0 ? `${pendingCount}` : undefined,
    },
    {
      id: 'branch-readiness',
      label: 'Sucursales Armables',
      icon: <Store className="w-4 h-4 shrink-0" />,
      meta:
        orderBranchesCount > 0
          ? `${readyBranchesCount}/${orderBranchesCount}`
          : undefined,
    },
    {
      id: 'picking-order',
      label: 'Orden de Picking',
      icon: <Route className="w-4 h-4 shrink-0" />,
      meta:
        pickingOrderDeviationsCount > 0
          ? `${pickingOrderDeviationsCount} desv.`
          : 'OK',
    },
    {
      id: 'picking-idle',
      label: 'Picking sin / bajos pedidos',
      icon: <PackageMinus className="w-4 h-4 shrink-0" />,
      meta: pickingIdleCount > 0 ? `${pickingIdleCount}` : undefined,
    },
    {
      id: 'warehouse-3d',
      label: 'Depósito 3D',
      icon: <Box className="w-4 h-4 shrink-0" />,
      meta: 'C5–0·PAN',
    },
    {
      id: 'monthly-abc',
      label: 'Consolidado Mensual y ABC',
      icon: <CalendarRange className="w-4 h-4 shrink-0" />,
      meta:
        monthlySnapshotsCount > 0
          ? `${monthlySnapshotsCount} ${monthlySnapshotsCount === 1 ? 'mes' : 'meses'}`
          : 'Nuevo',
    },
    {
      id: 'load-history',
      label: 'Historial de Cargas',
      icon: <History className="w-4 h-4 shrink-0" />,
      meta: loadHistoryCount > 0 ? `${loadHistoryCount}` : undefined,
    },
    {
      id: 'waves',
      label: 'Ventanas y Sucursales',
      icon: <Clock className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'zones-days',
      label: 'Configurar Zonas y Días',
      icon: <CalendarCog className="w-4 h-4 shrink-0" />,
      meta: `${branchesCount} suc.`,
    },
    {
      id: 'abc-promo',
      label: 'Matriz ABC y Ofertas',
      icon: <Layers className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'catalog',
      label: 'Catálogo de SKUs',
      icon: <Database className="w-4 h-4 shrink-0" />,
      meta: `${activeTodayCount}/${totalCatalogCount}`,
    },
    {
      id: 'calibration',
      label: 'Calibración del Motor',
      icon: <SlidersHorizontal className="w-4 h-4 shrink-0" />,
    },
  ];

  const activePct =
    totalCatalogCount > 0
      ? Math.min(100, Math.round((activeTodayCount / totalCatalogCount) * 100))
      : 0;

  return (
    <aside className="w-64 shrink-0 bg-white border-r border-slate-200 flex flex-col justify-between min-h-screen">
      <div>
        {/* Brand Header */}
        <div className="h-14 px-4 flex items-center justify-between gap-2.5 border-b border-slate-200">
          {logoError ? (
            <div className="w-8 h-8 rounded-md bg-slate-900 text-white flex items-center justify-center shrink-0">
              <Snowflake className="w-4 h-4" />
            </div>
          ) : (
            <img
              src={COMPANY_LOGO_SRC}
              alt="Logo Logística Colmaco"
              referrerPolicy="no-referrer"
              onError={() => setLogoError(true)}
              className="h-8 w-auto max-w-[152px] object-contain shrink-0"
            />
          )}
          <div className="flex items-center gap-2 shrink-0">
            <span className="h-5 w-px bg-slate-200" aria-hidden="true" />
            <span className="font-bold text-base tracking-tight text-slate-900 whitespace-nowrap">
              CDR
            </span>
          </div>
        </div>

        {/* Navigation */}
        <nav className="p-3 space-y-1" aria-label="Navegación principal">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onSelectTab(item.id)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-md text-sm font-medium transition-colors text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 ${
                  isActive
                    ? 'bg-sky-50 text-sky-900'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span className={isActive ? 'text-sky-800' : 'text-slate-400'}>
                    {item.icon}
                  </span>
                  <span className="truncate">{item.label}</span>
                </span>
                {item.meta && (
                  <span className="text-xs font-mono tabular-nums text-slate-500 shrink-0">
                    {item.meta}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Daily Operational Envelope Summary */}
        <div className="mx-3 mt-4 p-3.5 border border-slate-200 rounded-md bg-slate-50/70">
          <div className="text-xs font-medium text-slate-700 mb-2">
            Operación Diaria Refrigerados
          </div>
          <div className="flex items-baseline justify-between text-xs text-slate-600 mb-1.5">
            <span>SKUs activos hoy</span>
            <button
              type="button"
              onClick={() => onInspectSkuBucket('active')}
              title="Ver listado de SKUs activos hoy"
              className="font-mono tabular-nums font-semibold text-slate-900 hover:text-sky-800 hover:underline underline-offset-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 rounded-xs"
            >
              {activeTodayCount.toLocaleString('es-AR')} SKUs
            </button>
          </div>
          <div className="w-full h-1.5 bg-slate-200 rounded-sm overflow-hidden mb-3">
            <div
              className="h-full transition-all bg-sky-700"
              style={{ width: `${activePct}%` }}
            />
          </div>
          <div className="space-y-1 text-xs text-slate-500 border-t border-slate-200 pt-2.5">
            <div className="flex justify-between">
              <span>Catálogo total</span>
              <button
                type="button"
                onClick={() => onInspectSkuBucket('catalog')}
                title="Ver listado completo del catálogo de SKUs"
                className="font-mono tabular-nums text-slate-700 hover:text-sky-800 hover:underline underline-offset-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 rounded-xs"
              >
                {totalCatalogCount.toLocaleString('es-AR')} SKUs
              </button>
            </div>
            <div className="flex justify-between">
              <span>Quiebres críticos</span>
              <button
                type="button"
                onClick={() => onInspectSkuBucket('critical')}
                title="Ver listado de SKUs con quiebre crítico"
                className={`font-mono tabular-nums font-medium hover:underline underline-offset-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 rounded-xs ${
                  criticalCount > 0
                    ? 'text-red-700 hover:text-red-800'
                    : 'text-emerald-700 hover:text-emerald-800'
                }`}
              >
                {criticalCount} SKUs
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Facility Action */}
      <div className="p-3 border-t border-slate-200">
        <button
          onClick={onResetDemo}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700 whitespace-nowrap"
        >
          <RotateCcw className="w-3.5 h-3.5 shrink-0" />
          <span>Restablecer Turno Base</span>
        </button>
      </div>
    </aside>
  );
};
