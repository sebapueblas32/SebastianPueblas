import { BranchGroup, EngineWeights, SkuItem } from '../types/logistics';

interface StandaloneHtmlParams {
  skus: SkuItem[];
  branchGroups: BranchGroup[];
  weights: EngineWeights;
  currentTimeMinutes: number;
  logoDataUrl?: string;
}

export async function fetchLogoAsDataUrl(url: string): Promise<string | undefined> {
  try {
    const res = await fetch(url);
    if (!res.ok) return undefined;
    const blob = await res.blob();
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('No se pudo leer el logo'));
      reader.readAsDataURL(blob);
    });
  } catch {
    return undefined;
  }
}

export function buildStandaloneHtml({
  skus,
  branchGroups,
  weights,
  currentTimeMinutes,
  logoDataUrl,
}: StandaloneHtmlParams): string {
  const safeJson = (data: unknown) =>
    JSON.stringify(data).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');

  const logoBlock = logoDataUrl
    ? `<img src="${logoDataUrl}" alt="Logo Logística Colmaco" class="brand-logo" />`
    : `<div class="brand-logo-svg" aria-hidden="true">
        <svg viewBox="0 0 32 32" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M16 3v26M3 16h26M6.8 6.8l18.4 18.4M25.2 6.8L6.8 25.2"/>
          <path d="M13 6l3 3 3-3M13 26l3-3 3 3M6 13l3 3-3 3M26 13l-3 3 3 3"/>
        </svg>
      </div>`;

  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>FríoFlow WMS — Priorización de Reaprovisionamiento (HTML Autocontenido)</title>
  <style>
    :root {
      --bg: #f8fafc;
      --surface: #ffffff;
      --surface-alt: #f1f5f9;
      --border: #e2e8f0;
      --border-strong: #cbd5e1;
      --text: #0f172a;
      --text-muted: #64748b;
      --accent: #075985;
      --accent-hover: #0c4a6e;
      --accent-soft: #f0f9ff;
      --danger: #b91c1c;
      --warn: #b45309;
      --ok: #047857;
      --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      --sans: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: var(--sans);
      background: var(--bg);
      color: var(--text);
      font-size: 13px;
      line-height: 1.45;
    }
    .app-shell { display: flex; min-height: 100vh; }
    .sidebar {
      width: 256px;
      flex-shrink: 0;
      background: var(--surface);
      border-right: 1px solid var(--border);
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }
    .brand-bar {
      height: 56px;
      padding: 0 20px;
      display: flex;
      align-items: center;
      gap: 10px;
      border-bottom: 1px solid var(--border);
    }
    .brand-logo {
      height: 30px;
      width: auto;
      max-width: 150px;
      object-fit: contain;
      flex-shrink: 0;
    }
    .brand-logo-svg {
      width: 32px;
      height: 32px;
      border-radius: 6px;
      background: #0f172a;
      color: #ffffff;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .brand-title { font-weight: 700; font-size: 15px; letter-spacing: -0.01em; }
    .nav { padding: 12px; display: flex; flex-direction: column; gap: 4px; }
    .nav-btn {
      width: 100%;
      border: 0;
      background: transparent;
      color: #475569;
      padding: 9px 12px;
      border-radius: 6px;
      font-size: 13px;
      font-weight: 500;
      text-align: left;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .nav-btn:hover { background: var(--bg); color: var(--text); }
    .nav-btn.active { background: var(--accent-soft); color: #0c4a6e; font-weight: 600; }
    .nav-meta { font-family: var(--mono); font-size: 11px; color: var(--text-muted); }
    .envelope-box {
      margin: 12px;
      padding: 14px;
      border: 1px solid var(--border);
      border-radius: 6px;
      background: var(--bg);
      font-size: 12px;
    }
    .progress-track {
      height: 6px;
      background: var(--border);
      border-radius: 3px;
      overflow: hidden;
      margin: 8px 0 10px;
    }
    .progress-fill { height: 100%; background: var(--accent); }
    .sidebar-foot { padding: 12px; border-top: 1px solid var(--border); }
    .main-col { flex: 1; min-width: 0; display: flex; flex-direction: column; }
    .topbar {
      height: 56px;
      background: var(--surface);
      border-bottom: 1px solid var(--border);
      padding: 0 24px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
    }
    .breadcrumb { display: flex; align-items: center; gap: 8px; font-size: 14px; }
    .breadcrumb-muted { color: var(--text-muted); }
    .breadcrumb-title { font-weight: 600; }
    .topbar-right { display: flex; align-items: center; gap: 16px; flex-shrink: 0; }
    .live-clock {
      font-family: var(--mono);
      font-variant-numeric: tabular-nums;
      font-size: 12px;
      color: #475569;
      white-space: nowrap;
    }
    .live-clock strong { color: var(--text); }
    .btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 7px 14px;
      font-size: 12px;
      font-weight: 500;
      border-radius: 6px;
      border: 1px solid var(--border-strong);
      background: var(--surface);
      color: var(--text);
      cursor: pointer;
      white-space: nowrap;
    }
    .btn:hover { background: var(--bg); }
    .btn-primary { background: var(--accent); border-color: var(--accent); color: #ffffff; }
    .btn-primary:hover { background: var(--accent-hover); }
    .btn-ok { background: var(--ok); border-color: var(--ok); color: #ffffff; padding: 4px 10px; }
    .btn-start { background: var(--accent-soft); border-color: #bae6fd; color: var(--accent); padding: 4px 10px; }
    .workspace { padding: 20px 24px; max-width: 1560px; width: 100%; margin: 0 auto; display: flex; flex-direction: column; gap: 16px; }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 6px;
    }
    .kpi-cell { padding: 16px; border-right: 1px solid var(--border); }
    .kpi-cell:last-child { border-right: 0; }
    .kpi-label { font-size: 12px; color: var(--text-muted); font-weight: 500; }
    .kpi-value { font-family: var(--mono); font-variant-numeric: tabular-nums; font-size: 24px; font-weight: 600; margin-top: 4px; }
    .kpi-sub { font-size: 12px; color: var(--text-muted); margin-top: 4px; }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 16px;
    }
    .row-between { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
    .presets { display: flex; gap: 6px; flex-wrap: wrap; }
    .preset-btn {
      padding: 5px 10px;
      font-size: 12px;
      border-radius: 5px;
      border: 1px solid var(--border);
      background: var(--surface);
      color: #475569;
      cursor: pointer;
    }
    .preset-btn.active { background: var(--accent); border-color: var(--accent); color: #ffffff; }
    .segmented {
      display: inline-flex;
      background: var(--surface-alt);
      padding: 4px;
      border-radius: 6px;
      gap: 4px;
      flex-wrap: wrap;
    }
    .seg-btn {
      border: 0;
      background: transparent;
      padding: 5px 12px;
      border-radius: 4px;
      font-size: 12px;
      font-weight: 500;
      color: #475569;
      cursor: pointer;
    }
    .seg-btn.active { background: var(--surface); color: var(--text); box-shadow: 0 1px 2px rgba(0,0,0,0.06); }
    .filters-row { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--surface-alt); }
    select, input[type="text"], input[type="number"], input[type="time"] {
      padding: 6px 10px;
      font-size: 12px;
      border: 1px solid var(--border-strong);
      border-radius: 6px;
      background: var(--surface);
      color: var(--text);
      font-family: inherit;
    }
    input[type="range"] { accent-color: var(--accent); cursor: pointer; }
    .table-wrap {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 6px;
      overflow-x: auto;
    }
    table { width: 100%; border-collapse: collapse; text-align: left; font-size: 12px; }
    thead tr { background: var(--bg); border-bottom: 1px solid var(--border); color: var(--text-muted); }
    th, td { padding: 10px 12px; vertical-align: middle; }
    tbody tr { border-bottom: 1px solid var(--border); cursor: pointer; }
    tbody tr:last-child { border-bottom: 0; }
    tbody tr:hover { background: var(--bg); }
    .mono { font-family: var(--mono); font-variant-numeric: tabular-nums; }
    .num { text-align: right; font-family: var(--mono); font-variant-numeric: tabular-nums; }
    .txt-crit { color: var(--danger); font-weight: 600; }
    .txt-high { color: var(--warn); font-weight: 600; }
    .txt-med { color: var(--accent); font-weight: 500; }
    .txt-ok { color: var(--ok); font-weight: 500; }
    .txt-muted { color: var(--text-muted); }
    .grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
    .drawer-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(15, 23, 42, 0.3);
      display: none;
      justify-content: flex-end;
      z-index: 50;
    }
    .drawer-backdrop.open { display: flex; }
    .drawer {
      width: 100%;
      max-width: 500px;
      background: var(--surface);
      height: 100%;
      overflow-y: auto;
      border-left: 1px solid var(--border);
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }
    .drawer-head { padding: 16px 20px; border-bottom: 1px solid var(--border); display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
    .drawer-body { padding: 20px; display: flex; flex-direction: column; gap: 18px; }
    .drawer-foot { padding: 14px 20px; border-top: 1px solid var(--border); background: var(--bg); display: flex; justify-content: space-between; align-items: center; gap: 10px; }
    .bar-track { height: 6px; background: var(--surface-alt); border-radius: 3px; overflow: hidden; margin-top: 4px; }
    .bar-fill { height: 100%; background: var(--accent); }
    .pager { padding: 12px 16px; background: var(--bg); border-top: 1px solid var(--border); display: flex; justify-content: space-between; align-items: center; font-size: 12px; }
    @media (max-width: 1024px) {
      .sidebar { display: none; }
      .kpi-grid, .grid-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
    @media (max-width: 640px) {
      .kpi-grid, .grid-2 { grid-template-columns: 1fr; }
      .kpi-cell { border-right: 0; border-bottom: 1px solid var(--border); }
    }
  </style>
</head>
<body>
  <div class="app-shell">
    <aside class="sidebar">
      <div>
        <div class="brand-bar">
          ${logoBlock}
          <span class="brand-title"><strong>CDR</strong></span>
        </div>
        <nav class="nav" id="nav-tabs">
          <button class="nav-btn active" data-tab="queue"><span>Cola de Reaprovisionamiento</span><span class="nav-meta" id="nav-pending-count">0</span></button>
          <button class="nav-btn" data-tab="waves"><span>Ventanas y Sucursales</span></button>
          <button class="nav-btn" data-tab="abc-promo"><span>Matriz ABC y Ofertas</span></button>
          <button class="nav-btn" data-tab="catalog"><span>Catálogo de SKUs</span><span class="nav-meta" id="nav-catalog-count">0/0</span></button>
          <button class="nav-btn" data-tab="calibration"><span>Calibración del Motor</span></button>
        </nav>
        <div class="envelope-box">
          <div style="font-weight:600;color:#334155;margin-bottom:6px;">Operación Diaria Refrigerados</div>
          <div class="row-between">
            <span class="txt-muted">SKUs activos hoy</span>
            <strong class="mono" id="side-active-ratio">0 SKUs</strong>
          </div>
          <div class="progress-track"><div class="progress-fill" id="side-progress" style="width:0%"></div></div>
          <div class="row-between" style="padding-top:8px;border-top:1px solid var(--border);">
            <span class="txt-muted">Quiebres críticos</span>
            <strong class="mono txt-crit" id="side-critical-count">0 SKUs</strong>
          </div>
        </div>
      </div>
      <div class="sidebar-foot">
        <button class="btn" style="width:100%;justify-content:center;" id="btn-reset">Restablecer Turno Base</button>
      </div>
    </aside>

    <div class="main-col">
      <header class="topbar">
        <div class="breadcrumb">
          <strong style="color:#0f172a;font-weight:700;">CDR</strong>
          <span class="breadcrumb-muted">/</span>
          <span class="breadcrumb-title" id="topbar-title">Cola de Reaprovisionamiento</span>
        </div>
        <div class="topbar-right">
          <div class="live-clock" id="live-clock">--</div>
          <button class="btn btn-primary" id="btn-export-csv">Exportar Plan CSV</button>
        </div>
      </header>

      <main class="workspace">
        <section class="kpi-grid" id="kpi-strip"></section>
        <section id="view-container"></section>
      </main>
    </div>
  </div>

  <div class="drawer-backdrop" id="drawer-backdrop">
    <aside class="drawer" id="drawer-panel"></aside>
  </div>

  <script>
    (function() {
      const INITIAL_STATE = {
        skus: ${safeJson(skus)},
        branchGroups: ${safeJson(branchGroups)},
        weights: ${safeJson(weights)},
        currentTimeMinutes: ${Number(currentTimeMinutes) || 225}
      };

      const STORAGE_KEY = 'frioflow_standalone_html_v1';
      let state;
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        state = saved ? JSON.parse(saved) : structuredClone(INITIAL_STATE);
      } catch (e) {
        state = structuredClone(INITIAL_STATE);
      }

      let activeTab = 'queue';
      let viewFilter = 'actionable';
      let urgencyFilter = 'ALL';
      let groupFilter = 'ALL';
      let abcFilter = 'ALL';
      let onlyPromos = false;
      let searchQuery = '';
      let page = 1;
      const pageSize = 40;
      let selectedSkuId = null;

      function saveState() {
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
      }

      function esc(str) {
        return String(str ?? '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;');
      }

      function parseTime(hhmm) {
        const p = String(hhmm || '00:00').split(':');
        return (Number(p[0]) || 0) * 60 + (Number(p[1]) || 0);
      }

      function fmtTime(mins) {
        const c = ((mins % 1440) + 1440) % 1440;
        return String(Math.floor(c / 60)).padStart(2, '0') + ':' + String(c % 60).padStart(2, '0');
      }

      function fmtDur(mins) {
        if (mins <= 0) return 'Vencido / En corte';
        const h = Math.floor(mins / 60);
        const m = mins % 60;
        return h === 0 ? m + ' min' : h + 'h ' + String(m).padStart(2, '0') + 'm';
      }

      function getPromoMult(promo) {
        if (promo === 'Oferta 2x1') return 2.6;
        if (promo === 'Folleto Semanal') return 2.1;
        if (promo === 'Liquidación FEFO') return 1.75;
        return 1.0;
      }

      function computeTasks() {
        const w = state.weights;
        const activeGroups = state.branchGroups
          .filter(g => g.active)
          .sort((a, b) => parseTime(a.cutoffTime) - parseTime(b.cutoffTime));
        const upcoming = activeGroups.filter(g => parseTime(g.cutoffTime) >= state.currentTimeMinutes - 15);
        const effGroups = upcoming.length ? upcoming : activeGroups;
        const orderAgeW = w.orderAgeWeight ?? 20;
        const wSum = w.stockoutWeight + w.windowWeight + orderAgeW + w.abcWeight + w.promoWeight + w.fefoWeight;
        const norm = wSum > 0 ? 100 / wSum : 1;

        const tasks = state.skus.filter(s => s.activeToday).map(sku => {
          let totalBaseDemand = 0, totalAdjustedDemand = 0, cumulative = 0, criticalGroup = null;
          const waveDemands = effGroups.map(g => {
            const base = (sku.demandByGroup && sku.demandByGroup[g.id]) || 0;
            const adj = Math.round(base * sku.promoMultiplier);
            totalBaseDemand += base;
            totalAdjustedDemand += adj;
            cumulative += adj;
            const covered = sku.stockPicking >= cumulative;
            if (!covered && !criticalGroup && adj > 0) criticalGroup = g;
            return { group: g, demand: adj, cumulativeDemand: cumulative, covered };
          });

          const bufFactor = 1 + (w.safetyBufferPct / 100) * (sku.abc === 'A' || sku.promo !== 'Ninguna' ? 1 : 0.6);
          const totalDemandWithBuffer = Math.ceil(totalAdjustedDemand * bufFactor);
          const netDeficit = Math.max(0, totalDemandWithBuffer - sku.stockPicking);
          const freeSpace = Math.max(0, sku.pickingCapacity - sku.stockPicking);
          let recommendedQty = Math.min(freeSpace, netDeficit);
          if (w.roundToLayer && recommendedQty > 0 && sku.boxesPerLayer > 0) {
            const rounded = Math.ceil(recommendedQty / sku.boxesPerLayer) * sku.boxesPerLayer;
            if (rounded <= freeSpace) recommendedQty = rounded;
          }
          recommendedQty = Math.min(recommendedQty, sku.stockReserve);

          const minsToCutoff = criticalGroup ? parseTime(criticalGroup.cutoffTime) - state.currentTimeMinutes : null;
          const slack = criticalGroup && minsToCutoff !== null ? minsToCutoff - criticalGroup.leadTimeMinutes : null;

          let sStock = 0;
          if (netDeficit > 0) {
            if (sku.stockPicking === 0 && totalAdjustedDemand > 0) sStock = w.stockoutWeight;
            else if (criticalGroup) {
              const cw = waveDemands.find(x => x.group.id === criticalGroup.id);
              const critCum = cw ? cw.cumulativeDemand : totalAdjustedDemand;
              const ratio = Math.min(1, (critCum - sku.stockPicking) / Math.max(1, critCum));
              sStock = w.stockoutWeight * (0.62 + 0.38 * Math.max(0, ratio));
            } else {
              sStock = w.stockoutWeight * (0.2 + 0.3 * Math.min(1, netDeficit / Math.max(1, totalDemandWithBuffer)));
            }
          }

          let sWin = 0;
          if (netDeficit > 0 && criticalGroup && slack !== null) {
            const cf = criticalGroup.criticalityFactor || 1;
            if (slack <= 0) sWin = w.windowWeight;
            else if (slack <= 45) sWin = w.windowWeight * 0.9;
            else if (slack <= 120) sWin = w.windowWeight * 0.68;
            else if (slack <= 240) sWin = w.windowWeight * 0.42;
            else sWin = w.windowWeight * 0.2;
            sWin = Math.min(w.windowWeight, sWin * Math.min(1.15, cf * 0.9));
          } else if (netDeficit > 0) {
            sWin = w.windowWeight * 0.15;
          }

          const oldestAge = Math.max(0, sku.oldestOrderAgeDays ?? 0);
          let sOrderAge = 0;
          if (netDeficit > 0 || (oldestAge >= 8 && totalAdjustedDemand > 0)) {
            if (oldestAge >= 10) sOrderAge = orderAgeW;
            else if (oldestAge >= 8) sOrderAge = orderAgeW * 0.92;
            else if (oldestAge >= 6) sOrderAge = orderAgeW * 0.68;
            else if (oldestAge >= 4) sOrderAge = orderAgeW * 0.38;
            else if (oldestAge >= 1) sOrderAge = orderAgeW * 0.15;
          }

          const sAbc = netDeficit > 0 ? (sku.abc === 'A' ? w.abcWeight : sku.abc === 'B' ? w.abcWeight * 0.6 : w.abcWeight * 0.25) : 0;
          const sPromo = netDeficit > 0 && sku.promo !== 'Ninguna'
            ? (sku.promo === 'Oferta 2x1' ? w.promoWeight : sku.promo === 'Folleto Semanal' ? w.promoWeight * 0.85 : w.promoWeight * 0.75)
            : 0;
          const sFefo = (netDeficit > 0 || sku.daysToExpiry <= 5)
            ? (sku.daysToExpiry <= 4 ? w.fefoWeight : sku.daysToExpiry <= 7 ? w.fefoWeight * 0.6 : 0)
            : 0;

          const score = netDeficit === 0 ? 0 : Math.min(100, Math.max(1, Math.round((sStock + sWin + sOrderAge + sAbc + sPromo + sFefo) * norm)));
          let urgency = 'Cubierto';
          if (netDeficit > 0) {
            if (sku.stockPicking === 0 || oldestAge >= 8 || (slack !== null && slack <= 20) || score >= 76) urgency = 'Crítico';
            else if (score >= 54 || oldestAge >= 6 || (slack !== null && slack <= 90)) urgency = 'Alto';
            else urgency = 'Medio';
          }

          return {
            sku,
            totalBaseDemand,
            totalAdjustedDemand,
            totalDemandWithBuffer,
            netDeficit,
            recommendedQty,
            recommendedLayers: sku.boxesPerLayer > 0 ? Math.ceil(recommendedQty / sku.boxesPerLayer) : 0,
            recommendedPallets: sku.boxesPerPallet > 0 ? Number((recommendedQty / sku.boxesPerPallet).toFixed(2)) : 0,
            score,
            breakdown: {
              stockout: Math.round(sStock * norm),
              window: Math.round(sWin * norm),
              orderAge: Math.round(sOrderAge * norm),
              abc: Math.round(sAbc * norm),
              promo: Math.round(sPromo * norm),
              fefo: Math.round(sFefo * norm)
            },
            urgency,
            criticalGroup,
            minsToCutoff,
            slack,
            waveDemands
          };
        });

        const stOrder = { 'En Proceso': 0, 'Pendiente': 1, 'Completado': 2 };
        return tasks.sort((a, b) => {
          const d = stOrder[a.sku.status] - stOrder[b.sku.status];
          if (d !== 0) return d;
          if (b.score !== a.score) return b.score - a.score;
          const ageDiff = (b.sku.oldestOrderAgeDays ?? 0) - (a.sku.oldestOrderAgeDays ?? 0);
          if (ageDiff !== 0) return ageDiff;
          return (a.minsToCutoff ?? 9999) - (b.minsToCutoff ?? 9999);
        });
      }

      function updateClock() {
        const now = new Date();
        const dStr = new Intl.DateTimeFormat('es-AR', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }).format(now);
        const tStr = new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(now);
        document.getElementById('live-clock').innerHTML = esc(dStr) + ' · <strong>' + esc(tStr) + '</strong>';
      }

      function render() {
        const tasks = computeTasks();
        const pending = tasks.filter(t => t.netDeficit > 0 && t.sku.status !== 'Completado');
        const critical = pending.filter(t => t.urgency === 'Crítico');
        const activeCount = tasks.length;
        const totalBoxes = pending.reduce((s, t) => s + t.recommendedQty, 0);
        const totalPallets = pending.reduce((s, t) => s + t.recommendedPallets, 0);

        document.getElementById('nav-pending-count').textContent = pending.length || '';
        document.getElementById('nav-catalog-count').textContent = activeCount + '/' + state.skus.length;
        document.getElementById('side-active-ratio').textContent = activeCount + ' SKUs';
        document.getElementById('side-progress').style.width = (state.skus.length ? Math.min(100, Math.round(activeCount / state.skus.length * 100)) : 0) + '%';
        document.getElementById('side-critical-count').textContent = critical.length + ' SKUs';

        const upcomingGroup = [...state.branchGroups]
          .filter(g => g.active && parseTime(g.cutoffTime) > state.currentTimeMinutes)
          .sort((a, b) => parseTime(a.cutoffTime) - parseTime(b.cutoffTime))[0];
        const remMin = upcomingGroup ? parseTime(upcomingGroup.cutoffTime) - state.currentTimeMinutes : null;

        document.getElementById('kpi-strip').innerHTML =
          '<div class="kpi-cell"><div class="kpi-label">SKUs Activos en el Día</div><div class="kpi-value">' + activeCount + '</div><div class="kpi-sub">Catálogo: ' + state.skus.length + ' · ' + pending.length + ' requieren baja</div></div>' +
          '<div class="kpi-cell"><div class="kpi-label">Prioridad Crítica</div><div class="kpi-value ' + (critical.length ? 'txt-crit' : 'txt-ok') + '">' + critical.length + '</div><div class="kpi-sub">' + pending.filter(t => t.sku.promo !== 'Ninguna').length + ' en oferta · ' + pending.filter(t => t.sku.stockPicking === 0).length + ' en cero</div></div>' +
          '<div class="kpi-cell"><div class="kpi-label">Volumen a Reponer</div><div class="kpi-value">' + totalBoxes.toLocaleString('es-AR') + ' <span style="font-size:12px;color:var(--text-muted);font-weight:400;">bultos</span></div><div class="kpi-sub">~' + totalPallets.toFixed(1) + ' pallets eq.</div></div>' +
          '<div class="kpi-cell"><div class="kpi-label">Próximo Corte Crítico</div><div class="kpi-value">' + (upcomingGroup ? esc(upcomingGroup.cutoffTime) : 'Cierre') + '</div><div class="kpi-sub">' + (upcomingGroup ? esc(upcomingGroup.code + ' · falta ' + fmtDur(remMin)) : 'Sin cortes pendientes') + '</div></div>';

        const titles = {
          'queue': 'Cola de Reaprovisionamiento',
          'waves': 'Ventanas Críticas y Grupos de Sucursales',
          'abc-promo': 'Matriz ABC y Ofertas Activas',
          'catalog': 'Catálogo de SKUs (' + state.skus.length + ')',
          'calibration': 'Calibración del Motor'
        };
        document.getElementById('topbar-title').textContent = titles[activeTab];

        const container = document.getElementById('view-container');
        if (activeTab === 'queue') renderQueue(container, tasks);
        else if (activeTab === 'waves') renderWaves(container, tasks);
        else if (activeTab === 'abc-promo') renderAbcPromo(container, tasks);
        else if (activeTab === 'catalog') renderCatalog(container);
        else if (activeTab === 'calibration') renderCalibration(container, tasks);

        if (selectedSkuId) renderDrawer(tasks);
      }

      function renderQueue(container, tasks) {
        const q = searchQuery.trim().toLowerCase();
        const filtered = tasks.filter(t => {
          if (viewFilter === 'actionable' && (t.netDeficit <= 0 || t.sku.status === 'Completado')) return false;
          if (viewFilter === 'in_progress' && t.sku.status !== 'En Proceso') return false;
          if (viewFilter === 'completed' && t.sku.status !== 'Completado') return false;
          if (urgencyFilter !== 'ALL' && t.urgency !== urgencyFilter) return false;
          if (abcFilter !== 'ALL' && t.sku.abc !== abcFilter) return false;
          if (onlyPromos && t.sku.promo === 'Ninguna') return false;
          if (groupFilter !== 'ALL' && !((t.sku.demandByGroup[groupFilter] || 0) > 0 || (t.criticalGroup && t.criticalGroup.id === groupFilter))) return false;
          if (q && !(t.sku.id + ' ' + t.sku.name + ' ' + t.sku.pickingSlot + ' ' + t.sku.category).toLowerCase().includes(q)) return false;
          return true;
        });

        const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
        if (page > totalPages) page = totalPages;
        const rows = filtered.slice((page - 1) * pageSize, page * pageSize);

        const presets = [
          { label: '03:45 · Pre-Ola 1', m: 225 },
          { label: '05:00 · Cierre Ola 1', m: 300 },
          { label: '07:15 · Pre-Ola 2', m: 435 },
          { label: '09:45 · Pico Ola 3', m: 585 },
          { label: '12:30 · Pre-Ola 4', m: 750 }
        ];

        container.innerHTML =
          '<div class="card" style="margin-bottom:14px;">' +
            '<div class="row-between">' +
              '<div><div class="txt-muted" style="font-size:12px;">Reloj Operativo de Cámara</div><div class="mono" style="font-size:16px;font-weight:600;">' + fmtTime(state.currentTimeMinutes) + ' hs</div></div>' +
              '<div class="presets">' + presets.map(p => '<button class="preset-btn ' + (state.currentTimeMinutes === p.m ? 'active' : '') + '" data-preset="' + p.m + '">' + p.label + '</button>').join('') + '</div>' +
            '</div>' +
            '<div style="display:flex;align-items:center;gap:12px;margin-top:10px;">' +
              '<span class="mono txt-muted">02:30</span>' +
              '<input type="range" id="clock-slider" min="150" max="900" step="15" value="' + state.currentTimeMinutes + '" style="flex:1;" />' +
              '<span class="mono txt-muted">15:00</span>' +
            '</div>' +
          '</div>' +
          '<div class="card" style="margin-bottom:14px;">' +
            '<div class="row-between">' +
              '<div class="segmented">' +
                '<button class="seg-btn ' + (viewFilter === 'actionable' ? 'active' : '') + '" data-vf="actionable">A Reponer</button>' +
                '<button class="seg-btn ' + (viewFilter === 'in_progress' ? 'active' : '') + '" data-vf="in_progress">En Curso</button>' +
                '<button class="seg-btn ' + (viewFilter === 'completed' ? 'active' : '') + '" data-vf="completed">Completadas</button>' +
                '<button class="seg-btn ' + (viewFilter === 'all' ? 'active' : '') + '" data-vf="all">Todas (' + tasks.length + ')</button>' +
              '</div>' +
              '<input type="text" id="q-search" value="' + esc(searchQuery) + '" placeholder="Buscar SKU, producto, posición..." style="width:260px;" />' +
            '</div>' +
            '<div class="filters-row">' +
              '<select id="f-urgency"><option value="ALL">Urgencia: Todas</option><option value="Crítico" ' + (urgencyFilter==='Crítico'?'selected':'') + '>Crítico</option><option value="Alto" ' + (urgencyFilter==='Alto'?'selected':'') + '>Alto</option><option value="Medio" ' + (urgencyFilter==='Medio'?'selected':'') + '>Medio</option></select>' +
              '<select id="f-group"><option value="ALL">Grupo: Todos</option>' + state.branchGroups.map(g => '<option value="' + g.id + '" ' + (groupFilter===g.id?'selected':'') + '>' + esc(g.code + ' · ' + g.name) + '</option>').join('') + '</select>' +
              '<select id="f-abc"><option value="ALL">ABC: Todos</option><option value="A" ' + (abcFilter==='A'?'selected':'') + '>Clase A</option><option value="B" ' + (abcFilter==='B'?'selected':'') + '>Clase B</option><option value="C" ' + (abcFilter==='C'?'selected':'') + '>Clase C</option></select>' +
              '<button class="btn ' + (onlyPromos ? 'btn-primary' : '') + '" id="btn-only-promos">Solo Ofertas Activas</button>' +
              '<span class="mono txt-muted" style="margin-left:auto;">' + filtered.length + ' registros</span>' +
            '</div>' +
          '</div>' +
          '<div class="table-wrap">' +
            '<table><thead><tr><th class="num">Score</th><th>Urgencia</th><th>SKU y Producto</th><th>ABC / Oferta</th><th>Ventana Crítica</th><th>Pulmón → Picking</th><th class="num">Stock Pick</th><th class="num">Demanda</th><th class="num">A Reponer</th><th class="num">Acción</th></tr></thead><tbody>' +
            rows.map(t => {
              const uCls = t.urgency === 'Crítico' ? 'txt-crit' : t.urgency === 'Alto' ? 'txt-high' : t.urgency === 'Medio' ? 'txt-med' : 'txt-ok';
              let actionHtml = '<span class="txt-muted">Sin acción</span>';
              if (t.sku.status === 'Pendiente' && t.netDeficit > 0) actionHtml = '<button class="btn btn-start" data-act="start" data-id="' + esc(t.sku.id) + '">Iniciar</button>';
              else if (t.sku.status === 'En Proceso') actionHtml = '<button class="btn btn-ok" data-act="done" data-id="' + esc(t.sku.id) + '">Repuesto</button>';
              else if (t.sku.status === 'Completado') actionHtml = '<button class="btn" data-act="reopen" data-id="' + esc(t.sku.id) + '">Reabrir</button>';

              return '<tr data-sku-row="' + esc(t.sku.id) + '">' +
                '<td class="num"><strong class="' + uCls + '">' + t.score + '</strong></td>' +
                '<td><div class="' + uCls + '">' + esc(t.urgency) + '</div><div class="txt-muted" style="font-size:11px;">' + esc(t.sku.status) + '</div></td>' +
                '<td><div class="mono txt-muted" style="font-size:11px;">' + esc(t.sku.id + ' · ' + t.sku.category) + '</div><div style="font-weight:500;">' + esc(t.sku.name) + '</div></td>' +
                '<td><strong>Clase ' + esc(t.sku.abc) + '</strong><div style="font-size:11px;color:' + (t.sku.promo!=='Ninguna'?'#075985':'#94a3b8') + ';">' + esc(t.sku.promo === 'Ninguna' ? 'Regular' : t.sku.promo) + '</div></td>' +
                '<td>' + (t.criticalGroup ? '<strong>' + esc(t.criticalGroup.code + ' · ' + t.criticalGroup.cutoffTime) + '</strong><div class="mono txt-muted" style="font-size:11px;">Faltan ' + fmtDur(t.minsToCutoff) + '</div>' : '<span class="txt-muted">Cubierto</span>') + '</td>' +
                '<td class="mono"><div>' + esc(t.sku.reserveSlot) + '</div><div class="txt-muted" style="font-size:11px;">→ ' + esc(t.sku.pickingSlot) + '</div></td>' +
                '<td class="num">' + t.sku.stockPicking + '<span class="txt-muted">/' + t.sku.pickingCapacity + '</span></td>' +
                '<td class="num">' + t.totalAdjustedDemand + '</td>' +
                '<td class="num"><strong>' + (t.recommendedQty > 0 ? '+' + t.recommendedQty : '0') + '</strong><div class="txt-muted" style="font-size:11px;">' + t.recommendedPallets + ' plt</div></td>' +
                '<td class="num" onclick="event.stopPropagation()">' + actionHtml + '</td>' +
              '</tr>';
            }).join('') +
            '</tbody></table>' +
            (filtered.length > pageSize ? '<div class="pager"><span class="mono">Página ' + page + ' / ' + totalPages + '</span><div style="display:flex;gap:8px;"><button class="btn" id="pg-prev">Anterior</button><button class="btn" id="pg-next">Siguiente</button></div></div>' : '') +
          '</div>';

        container.querySelectorAll('[data-preset]').forEach(b => b.onclick = () => { state.currentTimeMinutes = Number(b.dataset.preset); render(); });
        const slider = document.getElementById('clock-slider');
        if (slider) slider.oninput = (e) => { state.currentTimeMinutes = Number(e.target.value); render(); };
        container.querySelectorAll('[data-vf]').forEach(b => b.onclick = () => { viewFilter = b.dataset.vf; page = 1; render(); });
        document.getElementById('q-search').oninput = (e) => { searchQuery = e.target.value; page = 1; render(); };
        document.getElementById('f-urgency').onchange = (e) => { urgencyFilter = e.target.value; page = 1; render(); };
        document.getElementById('f-group').onchange = (e) => { groupFilter = e.target.value; page = 1; render(); };
        document.getElementById('f-abc').onchange = (e) => { abcFilter = e.target.value; page = 1; render(); };
        document.getElementById('btn-only-promos').onclick = () => { onlyPromos = !onlyPromos; page = 1; render(); };
        container.querySelectorAll('[data-sku-row]').forEach(r => r.onclick = () => { selectedSkuId = r.dataset.skuRow; renderDrawer(tasks); });
        container.querySelectorAll('[data-act]').forEach(b => b.onclick = () => {
          const id = b.dataset.id, act = b.dataset.act;
          const task = tasks.find(x => x.sku.id === id);
          if (!task) return;
          if (act === 'start') task.sku.status = 'En Proceso';
          else if (act === 'done') {
            const add = Math.min(task.recommendedQty, task.sku.stockReserve);
            task.sku.stockPicking += add;
            task.sku.stockReserve = Math.max(0, task.sku.stockReserve - add);
            task.sku.status = 'Completado';
          } else if (act === 'reopen') task.sku.status = 'Pendiente';
          saveState();
          render();
        });
        const prev = document.getElementById('pg-prev'), next = document.getElementById('pg-next');
        if (prev) prev.onclick = () => { if (page > 1) { page--; render(); } };
        if (next) next.onclick = () => { if (page < totalPages) { page++; render(); } };
      }

      function renderWaves(container, tasks) {
        container.innerHTML = '<div class="grid-2">' + state.branchGroups.map(g => {
          const gSkus = tasks.filter(t => (t.sku.demandByGroup[g.id] || 0) > 0);
          const gBoxes = gSkus.reduce((s, t) => s + Math.round((t.sku.demandByGroup[g.id] || 0) * t.sku.promoMultiplier), 0);
          const crit = tasks.filter(t => t.netDeficit > 0 && t.sku.status !== 'Completado' && t.criticalGroup && t.criticalGroup.id === g.id).length;
          return '<div class="card">' +
            '<div class="row-between"><div><div class="mono" style="color:var(--accent);font-weight:600;">' + esc(g.code) + '</div><h3 style="margin:2px 0;">' + esc(g.name) + '</h3><div class="txt-muted">' + esc(g.regionLabel) + '</div></div>' +
            '<label><input type="checkbox" data-gact="' + g.id + '" ' + (g.active?'checked':'') + '/> Activa</label></div>' +
            '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:14px 0;padding:10px 0;border-top:1px solid var(--border);border-bottom:1px solid var(--border);">' +
              '<div><div class="txt-muted">Demanda</div><strong class="mono">' + gBoxes + ' bultos</strong></div>' +
              '<div><div class="txt-muted">Quiebres</div><strong class="mono ' + (crit?'txt-crit':'txt-ok') + '">' + crit + ' SKUs</strong></div>' +
              '<div><div class="txt-muted">Tiempo al corte</div><strong class="mono">' + fmtDur(parseTime(g.cutoffTime) - state.currentTimeMinutes) + '</strong></div>' +
            '</div>' +
            '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;">' +
              '<label>Inicio Picking<br/><input type="time" data-gstart="' + g.id + '" value="' + esc(g.pickingStartTime) + '" style="width:100%;margin-top:4px;"/></label>' +
              '<label>Hora Corte<br/><input type="time" data-gcut="' + g.id + '" value="' + esc(g.cutoffTime) + '" style="width:100%;margin-top:4px;"/></label>' +
              '<label>Lead Time (min)<br/><input type="number" data-glead="' + g.id + '" value="' + g.leadTimeMinutes + '" style="width:100%;margin-top:4px;"/></label>' +
            '</div></div>';
        }).join('') + '</div>';

        container.querySelectorAll('[data-gact]').forEach(el => el.onchange = () => { const g = state.branchGroups.find(x => x.id === el.dataset.gact); if (g) { g.active = el.checked; saveState(); render(); } });
        container.querySelectorAll('[data-gstart]').forEach(el => el.onchange = () => { const g = state.branchGroups.find(x => x.id === el.dataset.gstart); if (g) { g.pickingStartTime = el.value; saveState(); render(); } });
        container.querySelectorAll('[data-gcut]').forEach(el => el.onchange = () => { const g = state.branchGroups.find(x => x.id === el.dataset.gcut); if (g) { g.cutoffTime = el.value; saveState(); render(); } });
        container.querySelectorAll('[data-glead]').forEach(el => el.onchange = () => { const g = state.branchGroups.find(x => x.id === el.dataset.glead); if (g) { g.leadTimeMinutes = Math.max(15, Number(el.value) || 45); saveState(); render(); } });
      }

      function renderAbcPromo(container, tasks) {
        const rows = tasks.slice(0, 50);
        container.innerHTML = '<div class="table-wrap"><table><thead><tr><th class="num">Score</th><th>SKU y Producto</th><th>ABC</th><th>Oferta Activa</th><th class="num">Base</th><th class="num">Ajustada</th><th class="num">A Bajar</th></tr></thead><tbody>' +
          rows.map(t => '<tr><td class="num"><strong>' + t.score + '</strong></td><td><span class="mono txt-muted">' + esc(t.sku.id) + '</span> ' + esc(t.sku.name) + '</td>' +
            '<td><select data-abc="' + esc(t.sku.id) + '"><option value="A" ' + (t.sku.abc==='A'?'selected':'') + '>Clase A</option><option value="B" ' + (t.sku.abc==='B'?'selected':'') + '>Clase B</option><option value="C" ' + (t.sku.abc==='C'?'selected':'') + '>Clase C</option></select></td>' +
            '<td><select data-promo="' + esc(t.sku.id) + '"><option value="Ninguna" ' + (t.sku.promo==='Ninguna'?'selected':'') + '>Regular (×1.0)</option><option value="Folleto Semanal" ' + (t.sku.promo==='Folleto Semanal'?'selected':'') + '>Folleto (×2.1)</option><option value="Oferta 2x1" ' + (t.sku.promo==='Oferta 2x1'?'selected':'') + '>Oferta 2x1 (×2.6)</option><option value="Liquidación FEFO" ' + (t.sku.promo==='Liquidación FEFO'?'selected':'') + '>FEFO (×1.75)</option></select></td>' +
            '<td class="num txt-muted">' + t.totalBaseDemand + '</td><td class="num">' + t.totalAdjustedDemand + '</td><td class="num"><strong>+' + t.recommendedQty + '</strong></td></tr>').join('') +
          '</tbody></table></div>';

        container.querySelectorAll('[data-abc]').forEach(el => el.onchange = () => { const s = state.skus.find(x => x.id === el.dataset.abc); if (s) { s.abc = el.value; saveState(); render(); } });
        container.querySelectorAll('[data-promo]').forEach(el => el.onchange = () => { const s = state.skus.find(x => x.id === el.dataset.promo); if (s) { s.promo = el.value; s.promoMultiplier = getPromoMult(el.value); saveState(); render(); } });
      }

      function renderCatalog(container) {
        const activeCount = state.skus.filter(s => s.activeToday).length;
        const rows = state.skus;
        container.innerHTML = '<div class="card" style="margin-bottom:14px;"><div class="row-between"><div><strong>Catálogo de SKUs (' + state.skus.length + ')</strong><div class="txt-muted">Activación libre sin tope diario ni mensual</div></div><strong class="mono">' + activeCount + ' activos hoy</strong></div></div>' +
          '<div class="table-wrap"><table><thead><tr><th>Estado Hoy</th><th>SKU</th><th>Producto</th><th>ABC</th><th>Posición Picking</th><th class="num">Picking / Pulmón</th></tr></thead><tbody>' +
          rows.map(s => '<tr><td><button class="btn ' + (s.activeToday ? 'btn-start' : '') + '" data-tog="' + esc(s.id) + '">' + (s.activeToday ? 'Activo hoy' : 'Inactivo') + '</button></td><td class="mono">' + esc(s.id) + '</td><td>' + esc(s.name) + '</td><td class="mono"><strong>' + esc(s.abc) + '</strong></td><td class="mono">' + esc(s.pickingSlot) + '</td><td class="num">' + s.stockPicking + '/' + s.pickingCapacity + ' · ' + s.stockReserve + '</td></tr>').join('') +
          '</tbody></table></div>';

        container.querySelectorAll('[data-tog]').forEach(b => b.onclick = () => {
          const s = state.skus.find(x => x.id === b.dataset.tog);
          if (!s) return;
          s.activeToday = !s.activeToday;
          saveState();
          render();
        });
      }

      function renderCalibration(container, tasks) {
        const w = state.weights;
        const sliders = [
          ['stockoutWeight', 'Riesgo de Quiebre en Picking'],
          ['windowWeight', 'Urgencia de Ventana Horaria'],
          ['orderAgeWeight', 'Antigüedad de Pedidos (Vence 10d)'],
          ['abcWeight', 'Impacto Clasificación ABC'],
          ['promoWeight', 'Aceleración por Oferta'],
          ['fefoWeight', 'Control FEFO / Vencimiento']
        ];
        container.innerHTML = '<div class="grid-2">' +
          '<div class="card">' +
            '<h3 style="margin-top:0;">Ponderación del Motor</h3>' +
            sliders.map(([k, lbl]) => '<div style="margin-bottom:14px;"><div class="row-between"><span>' + lbl + '</span><strong class="mono">' + (w[k] ?? 20) + ' pts</strong></div><input type="range" min="0" max="60" step="5" data-wk="' + k + '" value="' + (w[k] ?? 20) + '" style="width:100%;margin-top:4px;"/></div>').join('') +
            '<div><div class="row-between"><span>Buffer de Seguridad</span><strong class="mono">+' + w.safetyBufferPct + '%</strong></div><input type="range" min="0" max="35" step="5" id="w-buf" value="' + w.safetyBufferPct + '" style="width:100%;margin-top:4px;"/></div>' +
          '</div>' +
          '<div class="card"><h3 style="margin-top:0;">Top 8 Prioridades Resultantes</h3>' +
            tasks.filter(t => t.netDeficit > 0 && t.sku.status !== 'Completado').slice(0, 8).map((t, i) => '<div class="row-between" style="padding:8px 0;border-bottom:1px solid var(--border);"><div><span class="mono txt-muted">#' + (i+1) + ' ' + esc(t.sku.id) + '</span><div style="font-weight:500;">' + esc(t.sku.name) + '</div></div><strong class="mono txt-crit">' + t.score + ' pts</strong></div>').join('') +
          '</div></div>';

        container.querySelectorAll('[data-wk]').forEach(el => el.oninput = () => { state.weights[el.dataset.wk] = Number(el.value); saveState(); render(); });
        document.getElementById('w-buf').oninput = (e) => { state.weights.safetyBufferPct = Number(e.target.value); saveState(); render(); };
      }

      function renderDrawer(tasks) {
        const backdrop = document.getElementById('drawer-backdrop');
        const panel = document.getElementById('drawer-panel');
        const task = tasks.find(t => t.sku.id === selectedSkuId);
        if (!task) { backdrop.classList.remove('open'); return; }
        backdrop.classList.add('open');

        const bars = [
          ['Riesgo de Quiebre', task.breakdown.stockout],
          ['Ventana Horaria', task.breakdown.window],
          ['Antigüedad Pedido (10d)', task.breakdown.orderAge],
          ['Clasificación ABC', task.breakdown.abc],
          ['Oferta Activa', task.breakdown.promo],
          ['Control FEFO', task.breakdown.fefo]
        ];

        panel.innerHTML =
          '<div>' +
            '<div class="drawer-head"><div><div class="mono txt-muted">' + esc(task.sku.id + ' · ' + task.sku.pickingSlot) + '</div><h3 style="margin:4px 0 0;">' + esc(task.sku.name) + '</h3></div><button class="btn" id="dr-close">Cerrar</button></div>' +
            '<div class="drawer-body">' +
              '<div class="card" style="background:var(--bg);"><div class="row-between"><span class="txt-muted">Score Total</span><strong class="mono" style="font-size:16px;">' + task.score + '/100 · ' + esc(task.urgency) + '</strong></div></div>' +
              '<div><h4 style="margin:0 0 8px;">Desglose de Prioridad</h4>' + bars.map(([l, v]) => '<div style="margin-bottom:8px;"><div class="row-between"><span>' + l + '</span><span class="mono">+' + v + ' pts</span></div><div class="bar-track"><div class="bar-fill" style="width:' + Math.min(100, v * 2) + '%"></div></div></div>').join('') + '</div>' +
              '<div><h4 style="margin:0 0 8px;">Olas de Despacho</h4>' + task.waveDemands.map(w => '<div class="row-between" style="padding:6px 0;border-bottom:1px solid var(--border);"><div><strong>' + esc(w.group.code + ' · ' + w.group.cutoffTime) + '</strong></div><div class="mono ' + (w.covered ? 'txt-ok' : 'txt-crit') + '">' + w.demand + ' bultos (' + (w.covered ? 'Cubierto' : 'Quiebre') + ')</div></div>').join('') + '</div>' +
              '<label>Stock Picking Actual<br/><input type="number" id="dr-stock" value="' + task.sku.stockPicking + '" style="width:100%;margin-top:4px;" /></label>' +
            '</div>' +
          '</div>' +
          '<div class="drawer-foot"><span class="mono">Sugerido: <strong>+' + task.recommendedQty + ' bultos</strong></span><button class="btn btn-ok" id="dr-confirm">Confirmar Bajada</button></div>';

        document.getElementById('dr-close').onclick = () => { selectedSkuId = null; backdrop.classList.remove('open'); };
        document.getElementById('dr-stock').onchange = (e) => { task.sku.stockPicking = Math.max(0, Number(e.target.value) || 0); saveState(); render(); };
        document.getElementById('dr-confirm').onclick = () => {
          const add = Math.min(task.recommendedQty, task.sku.stockReserve);
          task.sku.stockPicking += add;
          task.sku.stockReserve = Math.max(0, task.sku.stockReserve - add);
          task.sku.status = 'Completado';
          saveState();
          selectedSkuId = null;
          backdrop.classList.remove('open');
          render();
        };
      }

      document.getElementById('drawer-backdrop').onclick = (e) => {
        if (e.target.id === 'drawer-backdrop') { selectedSkuId = null; e.target.classList.remove('open'); }
      };

      document.querySelectorAll('#nav-tabs .nav-btn').forEach(btn => {
        btn.onclick = () => {
          document.querySelectorAll('#nav-tabs .nav-btn').forEach(b => b.classList.remove('active'));
          btn.classList.add('active');
          activeTab = btn.dataset.tab;
          render();
        };
      });

      document.getElementById('btn-reset').onclick = () => {
        state = structuredClone(INITIAL_STATE);
        saveState();
        render();
      };

      document.getElementById('btn-export-csv').onclick = () => {
        const tasks = computeTasks().filter(t => t.netDeficit > 0 || t.sku.status !== 'Pendiente');
        const headers = ['Orden', 'Score', 'Urgencia', 'SKU', 'Producto', 'ABC', 'Oferta', 'Pulmon', 'Picking', 'Stock_Picking', 'Demanda', 'Bultos_Reponer', 'Grupo_Critico', 'Corte'];
        const rows = tasks.map((t, i) => [i + 1, t.score, t.urgency, t.sku.id, '"' + String(t.sku.name).replace(/"/g, '""') + '"', t.sku.abc, t.sku.promo, t.sku.reserveSlot, t.sku.pickingSlot, t.sku.stockPicking, t.totalAdjustedDemand, t.recommendedQty, t.criticalGroup ? t.criticalGroup.code : 'Cubierto', t.criticalGroup ? t.criticalGroup.cutoffTime : '-']);
        const csv = '\\uFEFF' + [headers, ...rows].map(r => r.join(',')).join('\\n');
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
        a.download = 'plan_reaprovisionamiento_' + fmtTime(state.currentTimeMinutes).replace(':', '') + '.csv';
        a.click();
      };

      updateClock();
      setInterval(updateClock, 1000);
      render();
    })();
  </script>
</body>
</html>`;
}

export async function downloadStandaloneHtmlFile(params: Omit<StandaloneHtmlParams, 'logoDataUrl'>) {
  const logoDataUrl = await fetchLogoAsDataUrl(
    '/assets/aistudio/logo_colmaco_08de3190.png'
  );
  const html = buildStandaloneHtml({ ...params, logoDataUrl });
  const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', 'FrioFlow_WMS_Standalone.html');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
