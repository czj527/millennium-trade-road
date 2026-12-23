import {
  CITIES,
  CITY_IDS,
  FACTORY_CITY,
  FACTORY_RAW_GOOD,
  GOODS,
  GOOD_IDS,
  PHASE_A,
  ROAD_LINKS,
  ROCKET_STAGES,
  ROOM_SLOTS,
  ROOM_SLOT_LABELS,
  STOCK_IDS,
  formatMoney as money,
  getRoadLink,
  type CityId,
  type GoodId,
  type StockId,
} from '../core/balance';
import { shortfall } from '../core/commands';
import {
  getIndustrialValuation,
  getMaxOfflineMs,
  getRocketStatus,
  getRoomItem,
  getRoomItemLockReason,
  getRoomItemsBySlot,
  getRoomOfflineBonusHours,
  getRoomPaidItemCount,
  getStockQuotes,
  isRoomItemOwned,
  isStocksUnlocked,
  stockTradeFee,
} from '../core/phaseB';
import { exportSaveJson, importSaveJson, type ImportSaveResult } from '../core/save';
import {
  batchQuote,
  cityGoodsProfile,
  commissionMatches,
  factoryFinishedCap,
  factoryFinishedUnitPrice,
  factoryRawCap,
  factorySelfBatchUnits,
  getRouteQuote,
  heatExplain,
  nextVehicle,
  quoteFactoryFinished,
  quoteFactoryRawSupply,
  quoteSnapshotKey,
  quoteTrip,
  recommendedDestinations,
  routeBestSummary,
  routeKey,
  vehicleSpec,
} from '../core/economy';
import { currentVehicleProgress } from '../core/simulation';
import type { Command, GameState, VehicleTier } from '../core/types';
import { timer } from './panels';
import { renderTextTrend } from './sparkline';

export type SheetTabId = 'dispatch' | 'market' | 'factory' | 'book' | 'invest' | 'capex';

export interface SheetWorkbookCallbacks {
  act: (cmd: Command) => boolean;
  getSelectedDest: () => CityId;
  setSelectedDest: (id: CityId) => void;
  getSelectedGood: () => GoodId | null;
  setSelectedGood: (id: GoodId) => void;
  launchSelected: () => boolean;
  onExitSheet: () => void;
  onToggleScheme: () => void;
  getSaveOk: () => boolean;
  onRequestUpgrade: () => void;
  onRequestResetSave: () => void;
  onRequestImportSave: (result: ImportSaveResult) => void;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const MAX_WB_IMPORT_BYTES = 1024 * 1024;

export interface SheetWorkbookApi {
  sync: (force?: boolean) => void;
  setStatusMessage: (msg: string) => void;
  setActiveTab: (tab: SheetTabId) => void;
  toggleCharts: () => boolean;
}

const HUB_META: Record<
  CityId,
  { code: string; name: string; short: string; labelPos: 'top' | 'bottom' }
> = {
  alley: { code: 'WH-A1', name: '华南A仓 (东街)', short: '华南A仓', labelPos: 'bottom' },
  night: { code: 'WH-B2', name: '新桥分拨 (B2)', short: '新桥分拨', labelPos: 'top' },
  tidal: { code: 'WH-C3', name: '港区保税 (南港)', short: '港区保税', labelPos: 'bottom' },
  glass: { code: 'WH-D4', name: '科技湾园 (D4)', short: '科技湾园', labelPos: 'top' },
};

const FLEET_LABEL: Record<VehicleTier, string> = {
  trike: '轻型电运-T1',
  microvan: '城配厢车-T2',
  'box-truck': '干线冷链-T3',
};

const FLEET_TAG: Record<VehicleTier, string> = {
  trike: 'T1',
  microvan: 'T2',
  'box-truck': 'T3',
};

const SKU_META: Record<GoodId, { code: string; name: string; cat: string }> = {
  'tea-base': { code: 'SKU-101', name: '饮品基料', cat: '食品原料' },
  'blind-boxes': { code: 'SKU-102', name: '文创礼盒', cat: '日用消费' },
  'used-gpu': { code: 'SKU-103', name: '工业加速卡', cat: '精密硬件' },
  'reclaimed-cells': { code: 'SKU-104', name: '储能电芯', cat: '能源组件' },
  'data-cables': { code: 'SKU-105', name: '短距数据线', cat: '通用耗材' },
  'night-snacks': { code: 'SKU-106', name: '商超快消包', cat: '即时零售' },
  'portable-power': { code: 'SKU-107', name: '便携储能电源', cat: '成品整机' },
  'compute-chips': { code: 'SKU-108', name: '算力模组', cat: '精密电子' },
};

function sanitizeCorpText(raw: string): string {
  return raw
    .replace(/巷口批发城/g, '华南A仓')
    .replace(/新桥夜市/g, '新桥分拨')
    .replace(/潮汐港/g, '港区保税')
    .replace(/玻璃湾/g, '科技湾园')
    .replace(/巷口工坊|巷口工业地块|巷口/g, '华南A仓产线')
    .replace(/货郎捎了张订单/g, '区域调度中心加急通知')
    .replace(/电三轮/g, '轻型电运-T1')
    .replace(/微面|小面包/g, '城配厢车-T2')
    .replace(/厢式货车/g, '干线冷链-T3')
    .replace(/潮玩盲盒/g, '文创礼盒')
    .replace(/二手显卡/g, '工业加速卡')
    .replace(/夜班补给包/g, '商超快消包')
    .replace(/茶饮原料/g, '饮品基料')
    .replace(/回收电芯/g, '储能电芯')
    .replace(/便携电源/g, '便携储能电源')
    .replace(/工坊/g, '自研产线')
    .replace(/急单委托|急单/g, '加急调拨单')
    .replace(/副驾往返巡航|副驾/g, '定班巡航')
    .replace(/跑商/g, '调拨')
    .replace(/发车/g, '调拨执行')
    .replace(/游戏/g, '图形视图')
    .replace(/伪装/g, '工作簿')
    .replace(/股票|盘口/g, '投资配置')
    .replace(/火箭/g, '航天工程')
    .replace(/小屋/g, '办公环境');
}

const ROAD_KIND_CORP: Record<'highway' | 'bridge' | 'coastal', string> = {
  highway: '城市干线',
  coastal: '港区专线',
  bridge: '跨海通道',
};

const fmtSec = (ms: number) => `${Math.max(1, Math.round(ms / 1000))}s`;
const COLS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'] as const;
const CHART_COLS = ['K', 'L', 'M', 'N', 'O', 'P'] as const;

// --- Chart 1: XY Scatter Network Topology Geometry (viewBox 400 x 244) ---
const MAP_VB_W = 400;
const MAP_VB_H = 244;
const PLOT_L = 40;
const PLOT_R = 384;
const PLOT_T = 18;
const PLOT_B = 212;
const PLOT_W = PLOT_R - PLOT_L;
const PLOT_H = PLOT_B - PLOT_T;

interface Pt {
  x: number;
  y: number;
}

const PAIR_CURVE_OFFSET: Record<string, number> = {
  'alley:night': -10,
  'alley:tidal': 13,
  'night:tidal': -7,
  'glass:night': -13,
  'glass:tidal': 12,
  'alley:glass': 6,
};

function cityPlotPoint(id: CityId): Pt {
  const c = CITIES[id].coords;
  return {
    x: PLOT_L + (c.x / 100) * PLOT_W,
    y: PLOT_T + (c.y / 100) * PLOT_H,
  };
}

function pairKey(a: CityId, b: CityId): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

function corridorCurve(from: CityId, to: CityId): { p0: Pt; ctrl: Pt; p1: Pt } {
  const p0 = cityPlotPoint(from);
  const p1 = cityPlotPoint(to);
  const key = pairKey(from, to);
  const sign = from < to ? 1 : -1;
  const offset = (PAIR_CURVE_OFFSET[key] ?? 0) * sign;
  const mx = (p0.x + p1.x) / 2;
  const my = (p0.y + p1.y) / 2;
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const len = Math.hypot(dx, dy) || 1;
  return {
    p0,
    ctrl: { x: mx - (dy / len) * offset, y: my + (dx / len) * offset },
    p1,
  };
}

function evalQuad(p0: Pt, ctrl: Pt, p1: Pt, t: number): Pt {
  const u = 1 - t;
  return {
    x: u * u * p0.x + 2 * u * t * ctrl.x + t * t * p1.x,
    y: u * u * p0.y + 2 * u * t * ctrl.y + t * t * p1.y,
  };
}

function quadPathD(from: CityId, to: CityId): string {
  const { p0, ctrl, p1 } = corridorCurve(from, to);
  return `M ${p0.x.toFixed(1)} ${p0.y.toFixed(1)} Q ${ctrl.x.toFixed(1)} ${ctrl.y.toFixed(1)} ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
}

function emptyRowsHtml(startRow: number, endRow: number): string {
  let out = '';
  for (let r = startRow; r <= endRow; r++) {
    out += `<tr class="wb-filler-row"><th scope="row">${r}</th>${COLS.map(() => '<td></td>').join('')}</tr>`;
  }
  return out;
}

function nowClock(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
}

function niceAxisMax(raw: number, fallback: number): number {
  const v = Math.max(raw, fallback);
  const mag = 10 ** Math.floor(Math.log10(v));
  const norm = v / mag;
  const step = norm <= 1.2 ? 1.2 : norm <= 1.5 ? 1.5 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 3 ? 3 : norm <= 5 ? 5 : norm <= 7.5 ? 7.5 : 10;
  return Math.ceil(step * mag);
}

export function createSheetWorkbook(
  root: HTMLElement,
  state: GameState,
  cb: SheetWorkbookCallbacks,
): SheetWorkbookApi {
  let activeTab: SheetTabId = 'dispatch';
  let highlightMargins = true;
  let showCharts = true;
  let hoveredNode: CityId | null = null;
  let loopDraft: CityId[] | null = null;
  let marketOriginCity: CityId | null = null;
  let selectedStockId: StockId = STOCK_IDS[0];
  let activeCellRef = 'C5';
  let activeFormula = '=ROUND(SUM(F5:F7), 0)';
  let statusNote = '就绪';
  let lastRenderSig = '';

  const cellRefEl = root.querySelector<HTMLElement>('#wbCellRef')!;
  const formulaEl = root.querySelector<HTMLElement>('#wbFormulaInput')!;
  const gridHost = root.querySelector<HTMLElement>('#wbGridHost')!;
  const statusNoteEl = root.querySelector<HTMLElement>('#wbStatusNote')!;
  const statusAvgEl = root.querySelector<HTMLElement>('#wbStatusAvg')!;
  const statusCountEl = root.querySelector<HTMLElement>('#wbStatusCount')!;
  const statusSumEl = root.querySelector<HTMLElement>('#wbStatusSum')!;
  const tablistEl = root.querySelector<HTMLElement>('#wbTablist');
  const ribbonEl = root.querySelector<HTMLElement>('#wbRibbonTools');
  const statusBarEl = root.querySelector<HTMLElement>('.wb-status-bar');

  // Inject Phase B workbook tabs dynamically (zero index.html edit, zero canvas)
  if (tablistEl && !tablistEl.querySelector('[data-wb-tab="invest"]')) {
    const investBtn = document.createElement('button');
    investBtn.type = 'button';
    investBtn.setAttribute('role', 'tab');
    investBtn.className = 'wb-tab';
    investBtn.dataset.wbTab = 'invest';
    investBtn.setAttribute('aria-selected', 'false');
    investBtn.textContent = '投资台账';
    tablistEl.appendChild(investBtn);
  }
  if (tablistEl && !tablistEl.querySelector('[data-wb-tab="capex"]')) {
    const capexBtn = document.createElement('button');
    capexBtn.type = 'button';
    capexBtn.setAttribute('role', 'tab');
    capexBtn.className = 'wb-tab';
    capexBtn.dataset.wbTab = 'capex';
    capexBtn.setAttribute('aria-selected', 'false');
    capexBtn.textContent = '资本项目';
    tablistEl.appendChild(capexBtn);
  }

  // Inject contextual ribbon group for 投资台账 / 资本项目
  let ctxRibbonEl = root.querySelector<HTMLElement>('#wbCtxRibbon');
  if (!ctxRibbonEl && ribbonEl) {
    ctxRibbonEl = document.createElement('div');
    ctxRibbonEl.id = 'wbCtxRibbon';
    ctxRibbonEl.className = 'wb-rib-ctx';
    ctxRibbonEl.setAttribute('role', 'group');
    ctxRibbonEl.setAttribute('aria-label', '资本与投资操作');
    ribbonEl.appendChild(ctxRibbonEl);
  }

  // Inject status-bar metric: 投资占用 xx%
  let statusInvestEl = root.querySelector<HTMLElement>('#wbStatusInvest');
  if (!statusInvestEl && statusBarEl) {
    statusInvestEl = document.createElement('span');
    statusInvestEl.id = 'wbStatusInvest';
    statusInvestEl.className = 'wb-status-metric wb-status-phaseb';
    const viewIcons = statusBarEl.querySelector('.wb-view-icons');
    statusBarEl.insertBefore(statusInvestEl, viewIcons);
  }

  const tabBtns = [...root.querySelectorAll<HTMLButtonElement>('[data-wb-tab]')];
  const highlightBtn = root.querySelector<HTMLButtonElement>('#wbHighlightBtn')!;
  const chartsBtn = root.querySelector<HTMLButtonElement>('#wbChartsBtn');

  function setActiveTab(tab: SheetTabId) {
    activeTab = tab;
    tabBtns.forEach((btn) => {
      const sel = btn.dataset.wbTab === tab;
      btn.setAttribute('aria-selected', String(sel));
      btn.toggleAttribute('focusgroupstart', sel);
    });
    if (tab === 'dispatch') {
      activeCellRef = 'C5';
    } else if (tab === 'market') {
      activeCellRef = 'D3';
      activeFormula = '=MIN(D3:G3)&" / "&MAX(D3:G3)';
    } else if (tab === 'factory') {
      activeCellRef = 'E4';
      activeFormula = `=IF(F2="运转中", TEXT(E4,"0%"), "待立项")`;
    } else if (tab === 'invest') {
      activeCellRef = 'F5';
      activeFormula = '=SUM(F5:F6)/MAX(1,D2)';
    } else if (tab === 'capex') {
      activeCellRef = 'E5';
      activeFormula = '=COUNTIF(E5:E7,"已验收")&"/3"';
    } else {
      activeCellRef = 'C5';
      activeFormula = `=SUM(C5:C24)`;
    }
    sync(true);
  }

  function setStatusMessage(msg: string) {
    statusNote = `${sanitizeCorpText(msg)} · ${nowClock()}`;
    statusNoteEl.textContent = statusNote;
  }

  function updateFormulaBar() {
    const v = state.vehicle;
    const pct = Math.round(currentVehicleProgress(state) * 100);
    if (activeTab === 'dispatch') {
      if (v.status === 'traveling') {
        const sku = v.cargoGoodId ? SKU_META[v.cargoGoodId].code : 'EMPTY';
        activeCellRef = 'J5';
        activeFormula = `=IF(I5<1, "执行中 "&TEXT(${(pct / 100).toFixed(2)},"0%")&" ("&"${timer(v.durationMs - v.progressMs)}"&")", "已入账") // ${HUB_META[v.route.from].code}→${HUB_META[v.route.to].code} ${sku}×${v.cargoQuantity}`;
      } else {
        const dest = cb.getSelectedDest();
        const trip = quoteTrip(state, dest);
        const goodId = cb.getSelectedGood() ?? trip.best.goodId;
        const chosen = trip.goods.find((g) => g.goodId === goodId) ?? trip.best;
        const rowIdx = 10 + Math.max(0, trip.goods.findIndex((g) => g.goodId === chosen.goodId));
        activeCellRef = `G${rowIdx}`;
        activeFormula = `=ROUND((E${rowIdx}-D${rowIdx})*F${rowIdx}*(1-${PHASE_A.operatingCostRate}), 0)  // ${HUB_META[v.currentCity].code}→${HUB_META[dest].code} ${SKU_META[chosen.goodId].code} 预计净利 ${chosen.net}`;
      }
    }
    cellRefEl.textContent = activeCellRef;
    formulaEl.textContent = activeFormula;
  }

  function buildNodeTipHtml(nodeId: CityId | null): string {
    if (loopDraft !== null) {
      const chain = loopDraft.length
        ? loopDraft.map((id) => HUB_META[id].code).join(' → ')
        : '尚未选点';
      return `
        <span class="wb-tip-text">
          <strong>环线编排</strong>（已选 ${loopDraft.length} 节点）：${chain} · 点击节点增删，回点起点自动闭合
        </span>
        <span class="wb-tip-actions">
          <button type="button" class="wb-cell-confirm" data-wb-chart-act="confirm-loop" ${loopDraft.length < 2 ? 'disabled' : ''}>启用环线</button>
          <button type="button" class="wb-cell-act" data-wb-chart-act="cancel-loop">取消</button>
        </span>
      `;
    }

    const v = state.vehicle;
    const focusId: CityId =
      nodeId ?? (v.status === 'traveling' ? v.route.to : cb.getSelectedDest());
    const meta = HUB_META[focusId];
    const c = CITIES[focusId].coords;
    const coordText = `(${c.x}, ${100 - c.y})`;
    const profile = cityGoodsProfile(focusId);
    const origins = profile.origins.map((g) => SKU_META[g].name).join('/');
    const demands = profile.demands.map((g) => SKU_META[g].name).join('/');

    if (focusId === v.currentCity && v.status !== 'traveling') {
      return `
        <span class="wb-tip-text">
          <strong>${meta.code} ${meta.short}</strong> ${coordText} · 当前驻留仓 · 源产：${origins} · 点其他节点选定路径
        </span>
      `;
    }

    const fromCity = v.status === 'traveling' ? v.route.from : v.currentCity;
    if (fromCity === focusId) {
      return `
        <span class="wb-tip-text">
          <strong>${meta.code} ${meta.short}</strong> ${coordText} · 本趟起运仓 · 源产：${origins}
        </span>
      `;
    }

    const q = quoteTrip(state, focusId, false, fromCity);
    const link = getRoadLink(fromCity, focusId);
    const heatPct = Math.round(q.best.heat * 100);
    const heatText = heatPct > 0 ? ` 热度${heatPct}%` : '';
    const hint =
      v.status === 'traveling'
        ? ''
        : focusId === cb.getSelectedDest()
          ? ' · 再点调拨'
          : ' · 点击选定';
    return `
      <span class="wb-tip-text">
        <strong>${meta.code} ${meta.short}</strong> ${coordText} · ${ROAD_KIND_CORP[link.kind]} ${fmtSec(q.durationMs)} · ${SKU_META[q.best.goodId].name} +${money(q.best.net)}${heatText} · 紧缺:${demands}${hint}
      </span>
    `;
  }

  function updateNodeTipInPlace() {
    const tipEl = root.querySelector<HTMLElement>('#wbChartTip');
    if (tipEl) {
      tipEl.innerHTML = buildNodeTipHtml(hoveredNode);
    }
  }

  function updateLiveBarsOnly() {
    const v = state.vehicle;
    const progress = currentVehicleProgress(state);
    const pct = Math.round(progress * 100);
    const eta = v.status === 'traveling' ? timer(v.durationMs - v.progressMs) : '0:00';

    root.querySelectorAll<HTMLElement>('[data-wb-transit-fill]').forEach((el) => {
      el.style.width = `${pct}%`;
    });
    root.querySelectorAll<HTMLElement>('[data-wb-transit-label]').forEach((el) => {
      el.textContent = `${pct}% · 剩 ${eta}`;
    });

    // Update Chart 1 live SVG progress line & moving scatter diamond marker in-place
    if (v.status === 'traveling') {
      const progPath = root.querySelector<SVGPathElement>('[data-wb-svg-transit-prog]');
      if (progPath) {
        progPath.setAttribute('stroke-dashoffset', String(Math.max(0, 100 - pct)));
      }
      const fleetG = root.querySelector<SVGGElement>('[data-wb-svg-fleet]');
      if (fleetG) {
        const { p0, ctrl, p1 } = corridorCurve(v.route.from, v.route.to);
        const pos = evalQuad(p0, ctrl, p1, progress);
        fleetG.setAttribute('transform', `translate(${pos.x.toFixed(1)}, ${pos.y.toFixed(1)})`);
      }
      const fleetTxt = root.querySelector<SVGTextElement>('[data-wb-svg-fleet-txt]');
      if (fleetTxt) {
        fleetTxt.textContent = `${FLEET_TAG[v.tier]} ${pct}%`;
      }
      if (!v.autopilot) {
        const modeBadge = root.querySelector<HTMLElement>('[data-wb-chart-mode-badge]');
        if (modeBadge) modeBadge.textContent = `在途 ${pct}%`;
      }
    }

    if (state.factory.built) {
      const fPct = Math.round((state.factory.progressMs / PHASE_A.factoryCycleMs) * 100);
      const fEta = timer(PHASE_A.factoryCycleMs - state.factory.progressMs);
      root.querySelectorAll<HTMLElement>('[data-wb-factory-fill]').forEach((el) => {
        el.style.width = `${fPct}%`;
      });
      root.querySelectorAll<HTMLElement>('[data-wb-factory-label]').forEach((el) => {
        el.textContent = `${fPct}% (${fEta})`;
      });
      root.querySelectorAll<HTMLElement>('[data-wb-node-factory]').forEach((el) => {
        el.textContent =
          state.factory.mode === 'self-operated'
            ? `自营 料${state.factory.rawStock}/成${state.factory.finishedStock}`
            : `产线 ${fPct}%`;
      });
    }

    const avg = state.deliveries > 0 ? Math.round(state.lifetimeNet / state.deliveries) : 0;
    statusAvgEl.textContent = `平均值: ${money(avg)}`;
    statusCountEl.textContent = `计数: ${state.deliveries}`;
    statusSumEl.textContent = `求和: ${money(state.cash)}`;
    if (statusInvestEl) {
      if (isStocksUnlocked(state)) {
        const val = getIndustrialValuation(state);
        const pctCap = val.stockCap > 0 ? Math.round((val.stockInvested / val.stockCap) * 100) : 0;
        statusInvestEl.textContent = `投资占用 ${pctCap}%`;
      } else {
        statusInvestEl.textContent = '投资未开通';
      }
    }
    if (ctxRibbonEl) {
      const parts: string[] = [];
      const rk = getRocketStatus(state);
      if (activeTab === 'invest' && isStocksUnlocked(state)) {
        const quotes = getStockQuotes(state);
        const q = quotes.find((item) => item.stockId === selectedStockId) ?? quotes[0];
        parts.push(`<span class="wb-rib-sep" role="separator" aria-orientation="vertical"></span>`);
        parts.push(
          `<button type="button" class="wb-rib-btn" data-wb-ctx="invest-buy-5" ${q.maxBuyableShares >= 5 ? '' : 'disabled'} title="申购 1 手 = 5 股">申购 ${q.ticker} (5股)</button>`,
        );
        parts.push(
          `<button type="button" class="wb-rib-btn" data-wb-ctx="invest-sell-5" ${q.sharesOwned >= 5 ? '' : 'disabled'} title="赎回 1 手 = 5 股">赎回 ${q.ticker} (5股)</button>`,
        );
      }
      if (rk.canLaunch) {
        parts.push(`<span class="wb-rib-sep" role="separator" aria-orientation="vertical"></span>`);
        parts.push(
          `<button type="button" class="wb-rib-btn wb-rib-primary" data-wb-ctx="capex-launch" title="执行资本项目复用任务">执行任务</button>`,
        );
      }
      const nextHtml = parts.join('');
      if (ctxRibbonEl.innerHTML !== nextHtml) {
        ctxRibbonEl.innerHTML = nextHtml;
      }
    }
    updateFormulaBar();
  }

  // --- Chart 1: Interactive Excel XY Scatter Network Topology Chart ---
  function renderNetworkScatterChart(): string {
    const v = state.vehicle;
    const isMoving = v.status === 'traveling';
    const dest = cb.getSelectedDest();
    const progress = currentVehicleProgress(state);
    const pct = Math.round(progress * 100);
    const fPct = state.factory.built
      ? Math.round((state.factory.progressMs / PHASE_A.factoryCycleMs) * 100)
      : 0;

    // Event hotspot city (commission destination / origin)
    const tipTargetCity: CityId | null = state.marketTip ? state.marketTip.to : null;
    const tipOriginCity: CityId | null = state.marketTip ? state.marketTip.from : null;

    // Gridlines (0, 20, 40, 60, 80, 100)
    const ticks = [0, 20, 40, 60, 80, 100];
    const gridHtml = ticks
      .map((t) => {
        const gx = PLOT_L + (t / 100) * PLOT_W;
        const gy = PLOT_B - (t / 100) * PLOT_H;
        return `
          <line class="wb-gridline" x1="${PLOT_L}" y1="${gy.toFixed(1)}" x2="${PLOT_R}" y2="${gy.toFixed(1)}" />
          <line class="wb-gridline" x1="${gx.toFixed(1)}" y1="${PLOT_T}" x2="${gx.toFixed(1)}" y2="${PLOT_B}" />
          <text class="wb-axis-tick" x="${PLOT_L - 6}" y="${(gy + 3).toFixed(1)}" text-anchor="end">${t}</text>
          <text class="wb-axis-tick" x="${gx.toFixed(1)}" y="${PLOT_B + 13}" text-anchor="middle">${t}</text>
        `;
      })
      .join('');

    // Base 6 corridors
    const activePair = isMoving
      ? pairKey(v.route.from, v.route.to)
      : pairKey(v.currentCity, dest);
    const tipPair = tipOriginCity && tipTargetCity ? pairKey(tipOriginCity, tipTargetCity) : '';

    const corridorPaths = ROAD_LINKS.map((link) => {
      const k = pairKey(link.from, link.to);
      const summaryA = routeBestSummary(state, link.from, link.to);
      const summaryB = routeBestSummary(state, link.to, link.from);
      const maxHeat = Math.max(summaryA.heat, summaryB.heat);
      const isSelectedOrActive = k === activePair;
      const isTipCorridor = k === tipPair;
      const kindCls = `is-${link.kind}`;
      const heatCls = maxHeat >= 0.65 ? 'is-hot' : maxHeat >= 0.3 ? 'is-warm' : '';
      const d = quadPathD(link.from, link.to);
      return `<path class="wb-corridor ${kindCls} ${heatCls} ${isSelectedOrActive ? 'is-focus' : ''} ${isTipCorridor ? 'is-tip-link' : ''}" d="${d}" />`;
    }).join('');

    // Autopilot shuttle / loop or draft polygon overlay
    let planOverlaySvg = '';
    const planCities: CityId[] | null =
      loopDraft && loopDraft.length >= 2
        ? loopDraft
        : v.autopilot?.mode === 'loop'
          ? v.autopilot.cities
          : v.autopilot?.mode === 'shuttle'
            ? [v.autopilot.a, v.autopilot.b]
            : null;
    if (planCities && planCities.length >= 2) {
      const segs: string[] = [];
      const closeLoop = loopDraft === null;
      const count = closeLoop ? planCities.length : planCities.length - 1;
      for (let i = 0; i < count; i++) {
        const a = planCities[i];
        const b = planCities[(i + 1) % planCities.length];
        if (a !== b) {
          segs.push(`<path class="wb-plan-path" d="${quadPathD(a, b)}" />`);
        }
      }
      planOverlaySvg = segs.join('');
    }

    // Selected route (when docked) OR live transit route + moving marker (when traveling)
    let focusOverlaySvg = '';
    if (isMoving) {
      const d = quadPathD(v.route.from, v.route.to);
      const { p0, ctrl, p1 } = corridorCurve(v.route.from, v.route.to);
      const pos = evalQuad(p0, ctrl, p1, progress);
      focusOverlaySvg = `
        <path class="wb-transit-track" d="${d}" />
        <path class="wb-transit-prog" data-wb-svg-transit-prog d="${d}" pathLength="100" stroke-dasharray="100" stroke-dashoffset="${Math.max(0, 100 - pct)}" />
        <g class="wb-fleet-marker" data-wb-svg-fleet transform="translate(${pos.x.toFixed(1)}, ${pos.y.toFixed(1)})">
          <polygon points="0,-6.5 6.5,0 0,6.5 -6.5,0" />
          <rect class="wb-fleet-pill" x="9" y="-9" width="46" height="16" rx="2" />
          <text class="wb-fleet-txt" data-wb-svg-fleet-txt x="32" y="2.5" text-anchor="middle">${FLEET_TAG[v.tier]} ${pct}%</text>
        </g>
      `;
    } else if (v.currentCity !== dest && loopDraft === null) {
      const d = quadPathD(v.currentCity, dest);
      const { p0, ctrl, p1 } = corridorCurve(v.currentCity, dest);
      const mid = evalQuad(p0, ctrl, p1, 0.52);
      const trip = quoteTrip(state, dest);
      const chosenGood = cb.getSelectedGood() ?? trip.best.goodId;
      const picked = trip.goods.find((g) => g.goodId === chosenGood) ?? trip.best;
      const callout = `+${money(picked.net)} · ${fmtSec(trip.durationMs)}`;
      const pillW = Math.max(72, callout.length * 6.4 + 12);
      focusOverlaySvg = `
        <path class="wb-selected-path" d="${d}" />
        <g class="wb-route-callout" transform="translate(${mid.x.toFixed(1)}, ${mid.y.toFixed(1)})">
          <rect x="${(-pillW / 2).toFixed(1)}" y="-9" width="${pillW.toFixed(1)}" height="17" rx="2" />
          <text x="0" y="3" text-anchor="middle">${callout}</text>
        </g>
      `;
    }

    // Native HTML <button> overlays positioned at exact SVG coordinates for full keyboard & click UX
    const loopSequence =
      loopDraft ?? (v.autopilot?.mode === 'loop' ? v.autopilot.cities : null);

    const nodeButtons = CITY_IDS.map((cid) => {
      const pt = cityPlotPoint(cid);
      const leftPct = (pt.x / MAP_VB_W) * 100;
      const topPct = (pt.y / MAP_VB_H) * 100;
      const meta = HUB_META[cid];
      const isCurrent = !isMoving && cid === v.currentCity;
      const isOriginMoving = isMoving && cid === v.route.from;
      const isTarget = isMoving ? cid === v.route.to : cid === dest;
      const isTip = cid === tipTargetCity;
      const loopIdx = loopSequence ? loopSequence.indexOf(cid) : -1;

      let metricTag = '';
      if (isCurrent) {
        metricTag = '<span class="wb-node-sub is-here">当前驻留</span>';
      } else if (isOriginMoving) {
        metricTag = '<span class="wb-node-sub">起运仓</span>';
      } else if (isMoving && isTarget) {
        metricTag = '<span class="wb-node-sub is-target">在途目标</span>';
      } else {
        const q = quoteTrip(state, cid, false, isMoving ? v.route.to : v.currentCity);
        metricTag = `<span class="wb-node-sub ${isTarget ? 'is-target' : ''}">+${money(q.best.net)}</span>`;
      }

      const badges: string[] = [];
      if (cid === FACTORY_CITY && state.factory.built) {
        const facBadgeText =
          state.factory.mode === 'self-operated'
            ? `自营 料${state.factory.rawStock}/成${state.factory.finishedStock}`
            : `产线 ${fPct}%`;
        badges.push(`<span class="wb-node-badge is-fac" data-wb-node-factory>${facBadgeText}</span>`);
      }
      if (isTip) {
        badges.push('<span class="wb-node-badge is-tip">▲ 加急</span>');
      }
      if (loopIdx >= 0) {
        badges.push(`<span class="wb-node-badge is-seq">#${loopIdx + 1}</span>`);
      }

      const cls = [
        'wb-scatter-node',
        isCurrent || isOriginMoving ? 'is-current' : '',
        isTarget ? 'is-target' : '',
        isTip ? 'is-tip' : '',
        loopIdx >= 0 ? 'is-in-loop' : '',
      ]
        .filter(Boolean)
        .join(' ');

      const ariaDesc = isCurrent
        ? `${meta.code} ${meta.short}，当前驻留仓`
        : `${meta.code} ${meta.short}${isTarget ? '，已选为目标仓，再次激活立即调拨' : '，选定为目标仓'}`;

      return `
        <button
          type="button"
          class="${cls}"
          data-wb-node="${cid}"
          data-label-pos="${meta.labelPos}"
          style="left:${leftPct.toFixed(2)}%;top:${topPct.toFixed(2)}%"
          aria-label="${ariaDesc}"
          aria-pressed="${String(isTarget)}"
        >
          <span class="wb-node-dot" aria-hidden="true"></span>
          <span class="wb-node-label">
            <span class="wb-node-head"><b>${meta.code}</b> ${meta.short}</span>
            <span class="wb-node-meta">${metricTag}${badges.join('')}</span>
          </span>
        </button>
      `;
    }).join('');

    const canEditLoop = state.progression.loopPurchased;
    const modeChip = v.autopilot
      ? v.autopilot.mode === 'shuttle'
        ? '往返定班'
        : v.autopilot.mode === 'loop'
          ? `多仓环线(${v.autopilot.cities.length})`
          : '智能巡航'
      : isMoving
        ? `在途 ${pct}%`
        : '人工选路';

    return `
      <figure class="wb-chart-card wb-chart-map" aria-labelledby="wbMapChartCap">
        <div class="wb-chart-head">
          <figcaption id="wbMapChartCap" class="wb-chart-title">图1：区域仓网拓扑与在途路线分布 (XY散点矩阵)</figcaption>
          <div class="wb-chart-tools">
            <span class="wb-chart-badge" data-wb-chart-mode-badge>${modeChip}</span>
            ${
              canEditLoop
                ? `<button type="button" class="wb-chart-mini-btn ${loopDraft ? 'is-on' : ''}" data-wb-chart-act="toggle-loop" aria-pressed="${String(loopDraft !== null)}">${loopDraft ? '退出编排' : '编排环线'}</button>`
                : ''
            }
            ${
              !isMoving && loopDraft === null
                ? `<button type="button" class="wb-chart-mini-btn is-primary" data-wb-chart-act="launch">调拨执行</button>`
                : ''
            }
          </div>
        </div>

        <div class="wb-plot-wrap" data-wb-plot-wrap>
          <svg class="wb-map-svg" viewBox="0 0 ${MAP_VB_W} ${MAP_VB_H}" aria-hidden="true">
            <rect class="wb-plot-bg" x="${PLOT_L}" y="${PLOT_T}" width="${PLOT_W}" height="${PLOT_H}" />
            ${gridHtml}
            <line class="wb-axis-line" x1="${PLOT_L}" y1="${PLOT_B}" x2="${PLOT_R}" y2="${PLOT_B}" />
            <line class="wb-axis-line" x1="${PLOT_L}" y1="${PLOT_T}" x2="${PLOT_L}" y2="${PLOT_B}" />
            <text class="wb-axis-title" x="${(PLOT_L + PLOT_R) / 2}" y="${MAP_VB_H - 4}" text-anchor="middle">东向区位指数 (X)</text>
            <text class="wb-axis-title" x="12" y="${(PLOT_T + PLOT_B) / 2}" text-anchor="middle" transform="rotate(-90 12 ${(PLOT_T + PLOT_B) / 2})">北向指数 (Y)</text>
            ${corridorPaths}
            ${planOverlaySvg}
            ${focusOverlaySvg}
          </svg>
          <div class="wb-node-layer">${nodeButtons}</div>
        </div>

        <div class="wb-chart-tip" id="wbChartTip">${buildNodeTipHtml(hoveredNode)}</div>

        <div class="wb-chart-legend" aria-hidden="true">
          <span><i class="wb-leg-dot is-here"></i>当前驻留</span>
          <span><i class="wb-leg-dot is-sel"></i>目标节点</span>
          <span><i class="wb-leg-dia"></i>在途运力</span>
          <span><i class="wb-leg-line is-solid"></i>干线</span>
          <span><i class="wb-leg-line is-dash"></i>专线/跨海</span>
          <span><i class="wb-leg-tri"></i>异动溢价</span>
        </div>
      </figure>
    `;
  }

  // --- Chart 2: Context-Aware Companion Excel BI Chart ---
  function renderCompanionChart(): string {
    if (activeTab === 'market') return renderMarketSpreadChart();
    if (activeTab === 'factory') return renderFactoryMixChart();
    if (activeTab === 'book') return renderLedgerTrendChart();
    if (activeTab === 'invest') return renderInvestAllocChart();
    if (activeTab === 'capex') return renderCapexSummaryChart();
    return renderDispatchComboChart();
  }

  function renderInvestAllocChart(): string {
    const val = getIndustrialValuation(state);
    const quotes = getStockQuotes(state);
    const rows = [
      ...quotes.map((q) => ({ label: `${q.ticker} 持仓`, val: q.costBasis, hi: q.stockId === selectedStockId })),
      { label: '剩余额度', val: val.stockRemainingCap, hi: false },
    ];
    const maxV = niceAxisMax(Math.max(...rows.map((r) => r.val), val.stockCap), 1000);
    const W = 400;
    const H = 148;
    const L = 96;
    const R = 330;
    const bars = rows
      .map((row, i) => {
        const y = 24 + i * 38;
        const bw = Math.max(4, (row.val / maxV) * (R - L));
        return `
          <text class="wb-hbar-lbl" x="${L - 8}" y="${y + 13}" text-anchor="end">${row.label}</text>
          <rect class="wb-bar ${row.hi ? 'is-sel' : ''}" x="${L}" y="${y + 2}" width="${bw.toFixed(1)}" height="16" rx="1" />
          <text class="wb-bar-val" x="${(L + bw + 6).toFixed(1)}" y="${y + 13}" text-anchor="start">${money(row.val)}</text>
        `;
      })
      .join('');
    return `
      <figure class="wb-chart-card wb-chart-sub" aria-labelledby="wbSubChartCap">
        <div class="wb-chart-head">
          <figcaption id="wbSubChartCap" class="wb-chart-title">图2：投资额度分配与持仓占用 (CNY)</figcaption>
          <span class="wb-chart-note">上限 ${money(val.stockCap)}</span>
        </div>
        <div class="wb-sub-plot">
          <svg class="wb-sub-svg" viewBox="0 0 ${W} ${H}" aria-hidden="true">
            <line class="wb-axis-line" x1="${L}" y1="14" x2="${L}" y2="132" />
            ${bars}
          </svg>
        </div>
      </figure>
    `;
  }

  function renderCapexSummaryChart(): string {
    const rk = getRocketStatus(state);
    const builtBudget = rk.stages.filter((s) => s.built).reduce((sum, s) => sum + s.cost, 0);
    const rows = [
      { label: '航天工程投入', val: builtBudget, hi: true },
      { label: '任务累计回款', val: rk.lifetimeRewards, hi: rk.lifetimeRewards > 0 },
      { label: '办公改造投入', val: state.room.lifetimeSpent, hi: false },
    ];
    const maxV = niceAxisMax(Math.max(...rows.map((r) => r.val)), 10000);
    const W = 400;
    const H = 148;
    const L = 104;
    const R = 330;
    const bars = rows
      .map((row, i) => {
        const y = 24 + i * 38;
        const bw = Math.max(4, (row.val / maxV) * (R - L));
        return `
          <text class="wb-hbar-lbl" x="${L - 8}" y="${y + 13}" text-anchor="end">${row.label}</text>
          <rect class="wb-bar ${row.hi ? 'is-sel' : ''}" x="${L}" y="${y + 2}" width="${bw.toFixed(1)}" height="16" rx="1" />
          <text class="wb-bar-val" x="${(L + bw + 6).toFixed(1)}" y="${y + 13}" text-anchor="start">${money(row.val)}</text>
        `;
      })
      .join('');
    return `
      <figure class="wb-chart-card wb-chart-sub" aria-labelledby="wbSubChartCap">
        <div class="wb-chart-head">
          <figcaption id="wbSubChartCap" class="wb-chart-title">图2：资本项目累计投入与回款对比 (CNY)</figcaption>
          <span class="wb-chart-note">已验收 ${rk.stages.filter((s) => s.built).length}/3</span>
        </div>
        <div class="wb-sub-plot">
          <svg class="wb-sub-svg" viewBox="0 0 ${W} ${H}" aria-hidden="true">
            <line class="wb-axis-line" x1="${L}" y1="14" x2="${L}" y2="132" />
            ${bars}
          </svg>
        </div>
      </figure>
    `;
  }

  function renderDispatchComboChart(): string {
    const v = state.vehicle;
    const isMoving = v.status === 'traveling';
    const dest = cb.getSelectedDest();
    const recs = recommendedDestinations(state);
    const maxRate = niceAxisMax(Math.max(...recs.map((r) => r.best.netPerMin)), 200);

    const W = 400;
    const H = 176;
    const L = 46;
    const R = 360;
    const T = 20;
    const B = 142;
    const pw = R - L;
    const ph = B - T;

    const yGrid = [0, 0.25, 0.5, 0.75, 1]
      .map((f) => {
        const y = B - f * ph;
        const val = Math.round(maxRate * f);
        const hPct = Math.round(f * 100);
        return `
          <line class="wb-gridline" x1="${L}" y1="${y.toFixed(1)}" x2="${R}" y2="${y.toFixed(1)}" />
          <text class="wb-axis-tick" x="${L - 5}" y="${(y + 3).toFixed(1)}" text-anchor="end">${val}</text>
          <text class="wb-axis-tick" x="${R + 5}" y="${(y + 3).toFixed(1)}" text-anchor="start">${hPct}%</text>
        `;
      })
      .join('');

    const slotW = pw / recs.length;
    const barW = Math.min(46, slotW * 0.44);
    const heatPts: string[] = [];

    const barsSvg = recs
      .map((r, i) => {
        const cx = L + slotW * (i + 0.5);
        const barH = Math.max(3, (r.best.netPerMin / maxRate) * ph);
        const by = B - barH;
        const isSel = isMoving ? r.to === v.route.to : r.to === dest;
        const heatPct = Math.round(r.best.heat * 100);
        const hy = B - (Math.min(100, heatPct) / 100) * ph;
        heatPts.push(`${cx.toFixed(1)},${hy.toFixed(1)}`);
        return `
          <rect class="wb-bar ${isSel ? 'is-sel' : ''}" x="${(cx - barW / 2).toFixed(1)}" y="${by.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}" rx="1" />
          <text class="wb-bar-val" x="${cx.toFixed(1)}" y="${Math.max(T - 4, by - 4).toFixed(1)}" text-anchor="middle">${money(r.best.netPerMin)}</text>
          <text class="wb-bar-cat" x="${cx.toFixed(1)}" y="${B + 14}" text-anchor="middle">${HUB_META[r.to].code} ${HUB_META[r.to].short}</text>
          <text class="wb-bar-sub" x="${cx.toFixed(1)}" y="${B + 26}" text-anchor="middle">${fmtSec(r.durationMs)} · 热度${heatPct}%</text>
        `;
      })
      .join('');

    const heatLineSvg = `
      <polyline class="wb-heat-line" points="${heatPts.join(' ')}" />
      ${heatPts
        .map((p) => {
          const [x, y] = p.split(',');
          return `<circle class="wb-heat-dot" cx="${x}" cy="${y}" r="3.4" />`;
        })
        .join('')}
    `;

    // Interactive native HTML buttons overlaid per column for 1-click destination pick
    const barBtns = recs
      .map((r, i) => {
        const leftPct = ((L + slotW * i) / W) * 100;
        const widthPct = (slotW / W) * 100;
        const isSel = isMoving ? r.to === v.route.to : r.to === dest;
        return `
          <button
            type="button"
            class="wb-bar-hit ${isSel ? 'is-sel' : ''}"
            data-wb-pick-dest="${r.to}"
            style="left:${leftPct.toFixed(2)}%;width:${widthPct.toFixed(2)}%"
            aria-label="选定 ${HUB_META[r.to].short}，分钟产出 ${money(r.best.netPerMin)}，热度 ${Math.round(r.best.heat * 100)}%"
            ${isMoving ? 'disabled' : ''}
          ></button>
        `;
      })
      .join('');

    return `
      <figure class="wb-chart-card wb-chart-sub" aria-labelledby="wbSubChartCap">
        <div class="wb-chart-head">
          <figcaption id="wbSubChartCap" class="wb-chart-title">图2：候选路线分钟产出 (¥/分) 与渠道饱和度组合图</figcaption>
          <span class="wb-chart-note">左轴 ¥/分 · 右轴 饱和%</span>
        </div>
        <div class="wb-sub-plot">
          <svg class="wb-sub-svg" viewBox="0 0 ${W} ${H}" aria-hidden="true">
            ${yGrid}
            <line class="wb-axis-line" x1="${L}" y1="${B}" x2="${R}" y2="${B}" />
            ${barsSvg}
            ${heatLineSvg}
          </svg>
          <div class="wb-bar-hit-layer">${barBtns}</div>
        </div>
        <div class="wb-chart-legend" aria-hidden="true">
          <span><i class="wb-leg-box is-sel"></i>选定路径产出</span>
          <span><i class="wb-leg-box"></i>备选路径产出</span>
          <span><i class="wb-leg-line is-heat"></i>渠道饱和度 (%)</span>
        </div>
      </figure>
    `;
  }

  function renderMarketSpreadChart(): string {
    const items = GOOD_IDS.map((gid) => {
      const prices = CITY_IDS.map((cid) =>
        getRouteQuote(cid, cid === 'alley' ? 'tidal' : 'alley', gid, state.simTimeMs).buy,
      );
      const minP = Math.min(...prices);
      const maxP = Math.max(...prices);
      const pct = Math.round(((maxP - minP) / Math.max(1, minP)) * 100);
      return { gid, name: SKU_META[gid].name, pct };
    }).sort((a, b) => b.pct - a.pct);

    const maxPct = niceAxisMax(Math.max(...items.map((x) => x.pct)), 40);
    const W = 400;
    const H = 188;
    const L = 88;
    const R = 358;
    const T = 10;
    const rowH = 20;

    const bars = items
      .map((item, i) => {
        const y = T + i * rowH;
        const bw = Math.max(4, (item.pct / maxPct) * (R - L));
        return `
          <text class="wb-hbar-lbl" x="${L - 6}" y="${y + 12}" text-anchor="end">${item.name}</text>
          <rect class="wb-bar ${item.pct >= 35 ? 'is-sel' : ''}" x="${L}" y="${y + 3}" width="${bw.toFixed(1)}" height="12" rx="1" />
          <text class="wb-bar-val" x="${(L + bw + 5).toFixed(1)}" y="${y + 12}" text-anchor="start">+${item.pct}%</text>
        `;
      })
      .join('');

    return `
      <figure class="wb-chart-card wb-chart-sub" aria-labelledby="wbSubChartCap">
        <div class="wb-chart-head">
          <figcaption id="wbSubChartCap" class="wb-chart-title">图2：全区 8 类 SKU 跨仓最高溢价率排名 (%)</figcaption>
          <span class="wb-chart-note">绿色 ≥ 35% 高溢价</span>
        </div>
        <div class="wb-sub-plot">
          <svg class="wb-sub-svg" viewBox="0 0 ${W} ${H}" aria-hidden="true">
            <line class="wb-axis-line" x1="${L}" y1="${T}" x2="${L}" y2="${T + items.length * rowH}" />
            ${bars}
          </svg>
        </div>
      </figure>
    `;
  }

  function renderFactoryMixChart(): string {
    const b = batchQuote(state.simTimeMs, true);
    const tradeNet = Math.max(0, state.lifetimeNet - state.factory.lifetimeNet);
    const facNet = state.factory.lifetimeNet;
    // 12h offline steady industrial baseline estimate (75% efficiency)
    const offline12h = state.factory.built
      ? Math.round((12 * 60) * b.net * PHASE_A.offlineEfficiency)
      : Math.round((12 * 60) * b.net * PHASE_A.offlineEfficiency);

    const rows = [
      { label: '调拨累计净利', val: tradeNet, hi: false },
      { label: '产线累计净利', val: facNet, hi: true },
      { label: '12h离线产线基线', val: offline12h, hi: true },
    ];
    const maxVal = niceAxisMax(Math.max(...rows.map((r) => r.val)), 2000);
    const W = 400;
    const H = 148;
    const L = 104;
    const R = 330;

    const bars = rows
      .map((row, i) => {
        const y = 24 + i * 38;
        const bw = Math.max(4, (row.val / maxVal) * (R - L));
        return `
          <text class="wb-hbar-lbl" x="${L - 8}" y="${y + 13}" text-anchor="end">${row.label}</text>
          <rect class="wb-bar ${row.hi ? 'is-sel' : ''}" x="${L}" y="${y + 2}" width="${bw.toFixed(1)}" height="16" rx="1" />
          <text class="wb-bar-val" x="${(L + bw + 6).toFixed(1)}" y="${y + 13}" text-anchor="start">${money(row.val)}</text>
        `;
      })
      .join('');

    return `
      <figure class="wb-chart-card wb-chart-sub" aria-labelledby="wbSubChartCap">
        <div class="wb-chart-head">
          <figcaption id="wbSubChartCap" class="wb-chart-title">图2：累计收益构成与 12h 离线稳健基线测算 (¥)</figcaption>
          <span class="wb-chart-note">${state.factory.built ? '产线运转中' : '投产前预估'}</span>
        </div>
        <div class="wb-sub-plot">
          <svg class="wb-sub-svg" viewBox="0 0 ${W} ${H}" aria-hidden="true">
            <line class="wb-axis-line" x1="${L}" y1="14" x2="${L}" y2="132" />
            ${bars}
          </svg>
        </div>
      </figure>
    `;
  }

  function renderLedgerTrendChart(): string {
    const raw = state.feed
      .filter((e) => typeof e.amount === 'number')
      .slice(0, 12)
      .reverse();
    const W = 400;
    const H = 166;
    const L = 52;
    const R = 382;
    const T = 18;
    const B = 136;

    if (raw.length === 0) {
      return `
        <figure class="wb-chart-card wb-chart-sub" aria-labelledby="wbSubChartCap">
          <div class="wb-chart-head">
            <figcaption id="wbSubChartCap" class="wb-chart-title">图2：近期单据现金流净额走势 (¥)</figcaption>
          </div>
          <div class="wb-chart-empty">暂无已结算单据，完成首次调拨后自动绘制走势折线。</div>
        </figure>
      `;
    }

    const vals = raw.map((e) => e.amount ?? 0);
    const minV = Math.min(0, ...vals);
    const maxV = Math.max(100, ...vals);
    const span = Math.max(1, maxV - minV);
    const zeroY = B - ((0 - minV) / span) * (B - T);

    const pts = raw.map((e, i) => {
      const x = raw.length === 1 ? (L + R) / 2 : L + (i / (raw.length - 1)) * (R - L);
      const y = B - (((e.amount ?? 0) - minV) / span) * (B - T);
      return { x, y, amt: e.amount ?? 0, id: e.id };
    });

    const polyline = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const dots = pts
      .map(
        (p) => `
          <circle class="wb-trend-dot ${p.amt < 0 ? 'is-neg' : 'is-pos'}" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.5" />
        `,
      )
      .join('');

    return `
      <figure class="wb-chart-card wb-chart-sub" aria-labelledby="wbSubChartCap">
        <div class="wb-chart-head">
          <figcaption id="wbSubChartCap" class="wb-chart-title">图2：近期 ${raw.length} 笔单据现金流净额走势 (¥)</figcaption>
          <span class="wb-chart-note">绿点 净流入 · 红点 CAPEX</span>
        </div>
        <div class="wb-sub-plot">
          <svg class="wb-sub-svg" viewBox="0 0 ${W} ${H}" aria-hidden="true">
            <line class="wb-gridline" x1="${L}" y1="${T}" x2="${R}" y2="${T}" />
            <line class="wb-gridline" x1="${L}" y1="${zeroY.toFixed(1)}" x2="${R}" y2="${zeroY.toFixed(1)}" />
            <line class="wb-axis-line" x1="${L}" y1="${T}" x2="${L}" y2="${B}" />
            <line class="wb-axis-line" x1="${L}" y1="${B}" x2="${R}" y2="${B}" />
            <text class="wb-axis-tick" x="${L - 6}" y="${T + 4}" text-anchor="end">${money(maxV)}</text>
            <text class="wb-axis-tick" x="${L - 6}" y="${zeroY.toFixed(1)}" text-anchor="end">¥0</text>
            <polyline class="wb-trend-line" points="${polyline}" />
            ${dots}
          </svg>
        </div>
      </figure>
    `;
  }

  function renderChartPane(): string {
    return `
      <aside class="wb-chart-pane" aria-label="嵌入式数据图表区">
        <div class="wb-chart-colbar" aria-hidden="true">
          ${CHART_COLS.map((c) => `<span>${c}</span>`).join('')}
        </div>
        <div class="wb-chart-canvas">
          ${renderNetworkScatterChart()}
          ${renderCompanionChart()}
        </div>
      </aside>
    `;
  }

  function renderDispatchSheet(): string {
    const v = state.vehicle;
    const p = state.progression;
    const spec = vehicleSpec(state);
    const nextCar = nextVehicle(state);
    const nextCarGap = nextCar ? shortfall(state, nextCar.price) : 0;
    const recs = recommendedDestinations(state);
    const dest = cb.getSelectedDest();
    const trip = quoteTrip(state, dest);
    const pickedGood = cb.getSelectedGood() ?? trip.best.goodId;
    const pct = Math.round(currentVehicleProgress(state) * 100);
    const isMoving = v.status === 'traveling';
    const fPct = state.factory.built
      ? Math.round((state.factory.progressMs / PHASE_A.factoryCycleMs) * 100)
      : 0;

    const autoLabel = v.autopilot
      ? v.autopilot.mode === 'shuttle'
        ? `往返定班 (${HUB_META[v.autopilot.a].short}⇄${HUB_META[v.autopilot.b].short})`
        : v.autopilot.mode === 'smart'
          ? '全网智能巡航'
          : `多仓环线 (${v.autopilot.cities.length}节点)`
      : '人工核准';

    const routeRows = recs
      .map((r, i) => {
        const rowNum = 5 + i;
        const link = getRoadLink(v.currentCity, r.to);
        const isTransitTarget = isMoving && v.route.to === r.to;
        const isSelected = !isMoving ? r.to === dest : isTransitTarget;
        const heatPct = Math.round(r.best.heat * 100);
        const hex = heatExplain(r.best.heat);
        const coolLabel = hex.cooldownSec > 0 ? ` · 约${Math.ceil(hex.cooldownSec / 60)}分回冷` : '';
        const statusCell = isTransitTarget
          ? `<div class="wb-databar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}">
               <span class="wb-databar-fill" data-wb-transit-fill style="width:${pct}%"></span>
               <b class="wb-databar-txt" data-wb-transit-label>${pct}% · 剩 ${timer(v.durationMs - v.progressMs)}</b>
             </div>`
          : isMoving
            ? '<span class="wb-muted">队列等待</span>'
            : `<button type="button" class="wb-cell-act" data-wb-pick-dest="${r.to}">${isSelected ? '● 已选定' : '选定'}</button>`;

        return `
          <tr class="${isSelected ? 'is-selected-row' : ''}" data-wb-row-dest="${r.to}" title="返程衔接→${HUB_META[r.returnBest.to].short} (+${money(r.returnBest.net)}) · 两程 ${money(r.twoLegNetPerMin)}/分 · 保留${hex.retentionPct}%价差${coolLabel}">
            <th scope="row">${rowNum}</th>
            <td class="mono">TR-260${i + 1}</td>
            <td>${HUB_META[v.currentCity].short}</td>
            <td class="${isSelected ? 'is-active-cell' : ''}">
              <button type="button" class="wb-cell-link" data-wb-pick-dest="${r.to}">${HUB_META[r.to].name}${r.hasCommission ? ' ★' : ''}</button>
            </td>
            <td>${ROAD_KIND_CORP[link.kind]}</td>
            <td>${SKU_META[r.best.goodId].name}${r.best.cargoKind === 'factory-finished' ? '(自产)' : ''}</td>
            <td class="num ${highlightMargins && i === 0 ? 'wb-hi-pos' : ''}">+${money(r.best.net)}</td>
            <td class="num">${fmtSec(r.durationMs)}</td>
            <td class="num" title="本程 ${money(r.best.netPerMin)}/分 · 返→${HUB_META[r.returnBest.to].short} 两程 ${money(r.twoLegNetPerMin)}/分">${money(r.twoLegNetPerMin)}/分</td>
            <td class="num ${heatPct >= 65 ? 'wb-hi-neg' : heatPct >= 30 ? 'wb-hi-warn' : ''}" title="保留 ${hex.retentionPct}% 价差${coolLabel}">${heatPct}%</td>
            <td>${statusCell}</td>
          </tr>
        `;
      })
      .join('');

    const skuRows = trip.goods
      .map((g, idx) => {
        const rowNum = 10 + idx;
        const def = GOODS[g.goodId];
        const isPicked = g.goodId === pickedGood;
        const isOrigin = def.origin === v.currentCity;
        const isDemand = def.destinations.includes(dest);
        const isFactoryFin = g.cargoKind === 'factory-finished';
        const attr = isFactoryFin
          ? '产线直发/0垫资'
          : g.hasCommission
            ? `加急补贴+${money(g.commissionBonus)}`
            : isOrigin && isDemand
              ? '源产/高需'
              : isOrigin
                ? '本仓源产'
                : isDemand
                  ? '目标紧缺'
                  : '常规流通';
        const heatPct = Math.round(g.heat * 100);
        const hex = heatExplain(g.heat);
        const canSend = !isMoving && g.quantity > 0;
        const actHtml = isMoving
          ? v.cargoGoodId === g.goodId
            ? '<span class="wb-tag-run">在途装运</span>'
            : '<span class="wb-muted">—</span>'
          : isPicked
            ? `<button type="button" class="wb-cell-confirm" data-wb-act="launch" ${canSend ? '' : 'disabled'}>${canSend ? (isFactoryFin ? '产线直发 ↵' : '确认调拨 ↵') : '资金不足'}</button>`
            : `<button type="button" class="wb-cell-act" data-wb-pick-good="${g.goodId}">切换配载</button>`;

        return `
          <tr class="${isPicked ? 'is-selected-row' : ''}">
            <th scope="row">${rowNum}</th>
            <td class="mono">${SKU_META[g.goodId].code}</td>
            <td class="${isPicked ? 'is-active-cell' : ''}">
              <button type="button" class="wb-cell-link" data-wb-pick-good="${g.goodId}">${SKU_META[g.goodId].name}</button>
            </td>
            <td class="${g.hasCommission || isFactoryFin ? 'wb-hi-pos' : ''}">${attr}</td>
            <td class="num">${isFactoryFin ? '¥0(自产)' : money(g.buy)}</td>
            <td class="num">${money(g.sell)}</td>
            <td class="num">${g.quantity} 托</td>
            <td class="num ${highlightMargins && g.net >= trip.best.net * 0.9 ? 'wb-hi-pos' : ''}">+${money(g.net)}</td>
            <td class="num ${heatPct >= 65 ? 'wb-hi-neg' : heatPct >= 30 ? 'wb-hi-warn' : ''}" title="保留 ${hex.retentionPct}% 价差">${heatPct}%</td>
            <td class="num">${money(g.netPerMin)}/分</td>
            <td>${actHtml}</td>
          </tr>
        `;
      })
      .join('');

    const rawSupply = !isMoving && dest === FACTORY_CITY ? quoteFactoryRawSupply(state) : null;
    const row18Html = isMoving
      ? `<tr>
           <th scope="row">18</th>
           <td class="mono">TRANSIT</td>
           <td colspan="2">当前单据：${HUB_META[v.route.from].short} → ${HUB_META[v.route.to].short}</td>
           <td colspan="2">${
             v.cargoKind === 'factory-raw'
               ? `产线原料·${SKU_META[FACTORY_RAW_GOOD].name} ×${v.cargoQuantity}托`
               : v.cargoKind === 'factory-finished'
                 ? `产线直发·便携储能电源 ×${v.cargoQuantity}托`
                 : v.cargoGoodId
                   ? `${SKU_META[v.cargoGoodId].name} ×${v.cargoQuantity}托`
                   : '空车调配'
           }</td>
           <td class="num wb-hi-pos">${v.cargoKind === 'factory-raw' ? '入原料仓' : `+${money(v.lockedProfit)}`}</td>
           <td colspan="3">
             <div class="wb-databar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}">
               <span class="wb-databar-fill" data-wb-transit-fill style="width:${pct}%"></span>
               <b class="wb-databar-txt" data-wb-transit-label>${pct}% · 剩 ${timer(v.durationMs - v.progressMs)}</b>
             </div>
           </td>
           <td><span class="wb-tag-run">核销在途</span></td>
         </tr>`
      : rawSupply && rawSupply.quantity > 0
        ? `<tr class="wb-alert-row">
             <th scope="row">18</th>
             <td class="mono">MAT-IN</td>
             <td colspan="2">自营产线供料：${SKU_META[FACTORY_RAW_GOOD].name} ×${rawSupply.quantity}托 → ${HUB_META[FACTORY_CITY].short}</td>
             <td colspan="2">原料仓 ${state.factory.rawStock}/${factoryRawCap(state)} · 链条预估 +${money(rawSupply.projectedChainNet)}</td>
             <td class="num">${money(rawSupply.cost)}</td>
             <td colspan="2">入库加工后直发 WH-D4</td>
             <td><button type="button" class="wb-cell-act" data-wb-act="launch-empty">空调</button></td>
             <td><button type="button" class="wb-cell-confirm" data-wb-act="supply-factory-raw">供料入库</button></td>
           </tr>`
        : `<tr>
             <th scope="row">18</th>
             <td class="mono">RELOC</td>
             <td colspan="2">空车调配至 ${HUB_META[dest].short}</td>
             <td colspan="2">零货款占用 · ${fmtSec(trip.durationMs)}</td>
             <td class="num">¥0</td>
             <td class="num">0%</td>
             <td class="num">—</td>
             <td>调仓备选</td>
             <td><button type="button" class="wb-cell-act" data-wb-act="launch-empty">执行空调</button></td>
           </tr>`;

    const fleetRow = v.pendingTier
      ? `<tr>
           <th scope="row">20</th>
           <td class="mono">CAPEX-1</td>
           <td colspan="7">已预订运力扩容：${FLEET_LABEL[v.pendingTier]}（本趟抵仓后自动完成交接换装）</td>
           <td colspan="2"><span class="wb-tag-run">待交接</span></td>
         </tr>`
      : nextCar
        ? `<tr>
             <th scope="row">20</th>
             <td class="mono">CAPEX-1</td>
             <td colspan="2">运力扩容：${FLEET_LABEL[nextCar.id]}（${nextCar.capacity}托）</td>
             <td colspan="2">预算：${money(nextCar.price)}</td>
             <td class="num">${nextCarGap > 0 ? `缺 ${money(nextCarGap)}` : '就绪'}</td>
             <td colspan="3">单趟吞吐提升 ${Math.round(((nextCar.capacity - spec.capacity) / spec.capacity) * 100)}%</td>
             <td>
               <button type="button" class="wb-cell-act" data-wb-act="upgrade-car">
                 ${nextCarGap > 0 ? '测算周转' : '审批扩容'}
               </button>
             </td>
           </tr>`
        : `<tr>
             <th scope="row">20</th>
             <td class="mono">CAPEX-1</td>
             <td colspan="8">当前车队已配置最高等级干线运力（${FLEET_LABEL[spec.id]} · ${spec.capacity} 托/趟）</td>
             <td><span class="wb-muted">已满配</span></td>
           </tr>`;

    let autoCellActions = '';
    let autoDesc = '';
    if (v.autopilot) {
      autoDesc = `策略：${autoLabel}（按稳健口径自动核准调拨）`;
      autoCellActions = `<button type="button" class="wb-cell-act" data-wb-act="take-over">切回人工</button>`;
    } else if (!p.shuttlePurchased) {
      const gap = shortfall(state, PHASE_A.shuttleCost);
      autoDesc = p.shuttleUnlocked
        ? `L1 往返定班模块已达标，开通费 ${money(PHASE_A.shuttleCost)}`
        : `L1 解锁条件：完成 ${state.deliveries}/${PHASE_A.shuttleUnlockDeliveries} 批 或 累计净利 ${money(state.lifetimeNet)}/${money(PHASE_A.shuttleUnlockNet)}`;
      autoCellActions = p.shuttleUnlocked
        ? `<button type="button" class="wb-cell-act" data-wb-act="buy-shuttle" ${gap > 0 ? 'disabled' : ''}>${gap > 0 ? `差 ${money(gap)}` : '开通并启L1'}</button>`
        : '<span class="wb-muted">未达标</span>';
    } else if (!p.loopPurchased) {
      const gap = shortfall(state, PHASE_A.loopCost);
      autoDesc = p.loopUnlocked
        ? `L1 可用；L2 多仓环线排班已达标（开通费 ${money(PHASE_A.loopCost)}，支持产线联运）`
        : `L1 往返就绪；L2 需城配厢车完成 ${PHASE_A.loopUnlockDeliveriesWithVan} 批或累计净利达 ${money(PHASE_A.loopUnlockNet)}`;
      autoCellActions = p.loopUnlocked
        ? `<button type="button" class="wb-cell-act" data-wb-act="start-shuttle">启L1</button> <button type="button" class="wb-cell-act" data-wb-act="buy-loop" ${gap > 0 ? 'disabled' : ''}>${gap > 0 ? '资金不足' : '开L2'}</button>`
        : `<button type="button" class="wb-cell-act" data-wb-act="start-shuttle">启往返</button>`;
    } else if (!p.smartPurchased) {
      const gap = shortfall(state, PHASE_A.smartCost);
      autoDesc = p.smartUnlocked
        ? `L1/L2 可用；L3 全网均衡调度中心已达标（开通费 ${money(PHASE_A.smartCost)}）`
        : `L1 往返 & L2 环线已授权（右侧散点图可编排）；L3 需投产产线且净利达 ${money(PHASE_A.smartUnlockNetWithFactory)}`;
      autoCellActions = p.smartUnlocked
        ? `<button type="button" class="wb-cell-act" data-wb-chart-act="toggle-loop">环线</button> <button type="button" class="wb-cell-act" data-wb-act="buy-smart" ${gap > 0 ? 'disabled' : ''}>${gap > 0 ? '资金不足' : '开L3'}</button>`
        : `<button type="button" class="wb-cell-act" data-wb-chart-act="toggle-loop">环线</button> <button type="button" class="wb-cell-act" data-wb-act="start-shuttle">往返</button>`;
    } else {
      autoDesc = `L1 往返 / L2 环线（支持自营产线联运） / L3 全网低热均衡排班已全授权`;
      autoCellActions = `<button type="button" class="wb-cell-act" data-wb-act="start-smart">智能</button> <button type="button" class="wb-cell-act" data-wb-chart-act="toggle-loop">环线</button> <button type="button" class="wb-cell-act" data-wb-act="start-shuttle">往返</button>`;
    }

    const autoRow = `
      <tr>
        <th scope="row">21</th>
        <td class="mono">AUTO-01</td>
        <td colspan="2">自动排班策略</td>
        <td colspan="6">${autoDesc}</td>
        <td class="wb-multi-act">${autoCellActions}</td>
      </tr>
    `;

    const tipRow = state.marketTip
      ? `<tr class="wb-alert-row">
           <th scope="row">22</th>
           <td class="mono">${state.marketTip.accepted ? 'LOCKED' : 'URGENT'}</td>
           <td colspan="2"><strong>${sanitizeCorpText(state.marketTip.title)}</strong></td>
           <td colspan="6">${sanitizeCorpText(state.marketTip.detail)}（剩 ${Math.max(1, Math.ceil((state.marketTip.expiresAtMs - state.simTimeMs) / 1000))}s）</td>
           <td><button type="button" class="wb-cell-confirm" data-wb-act="follow-event">${state.marketTip.accepted ? '执行履约' : isMoving ? '锁定单据' : '接单调拨'}</button></td>
         </tr>`
      : `<tr>
           <th scope="row">22</th>
           <td class="mono">NOTICE</td>
           <td colspan="2">区域市场简报</td>
           <td colspan="6" class="wb-muted">挂牌价平稳运行；自研产线状态：${state.factory.built ? `${state.factory.mode === 'self-operated' ? `自营联运 (料${state.factory.rawStock}/成${state.factory.finishedStock})` : `托管运转 (${fPct}%)`}` : '未立项（见工作表3）'}</td>
           <td><button type="button" class="wb-cell-act" data-wb-jump="factory">查看产线</button></td>
         </tr>`;

    const builtCount = ROCKET_STAGES.filter((st) => state.rocket.stages[st]).length;
    const investQuotes = getStockQuotes(state);
    const totalUnrealized = investQuotes.reduce((s, q) => s + q.unrealizedPnl, 0);
    const unrealText =
      totalUnrealized === 0
        ? '¥0'
        : `${totalUnrealized > 0 ? '+' : '−'}${money(Math.abs(totalUnrealized))}`;
    const unrealCls =
      totalUnrealized > 0 ? 'wb-hi-pos' : totalUnrealized < 0 ? 'wb-hi-neg' : 'wb-muted';

    return `
      <table class="wb-table">
        <caption id="wbTableCap">2026 Q4 区域仓配调拨与毛利核算工作表</caption>
        <thead>
          <tr>
            <th class="wb-corner" scope="col"></th>
            ${COLS.map((c) => `<th scope="col">${c}</th>`).join('')}
          </tr>
        </thead>
        <tbody>
          <tr class="wb-title-row">
            <th scope="row">1</th>
            <td colspan="7"><strong>2026 Q4 区域仓配调拨与单车毛利核算表（CNY / 实时口径）</strong></td>
            <td colspan="3" class="num wb-muted">v3.5 · 自动保存${cb.getSaveOk() ? '正常' : '只读'}</td>
          </tr>
          <tr class="wb-kpi-row">
            <th scope="row">2</th>
            <td class="wb-kpi-k">流动资金</td>
            <td class="num wb-kpi-v">${money(state.cash)}</td>
            <td class="wb-kpi-k">累计净利</td>
            <td class="num wb-kpi-v wb-hi-pos">+${money(state.lifetimeNet)}</td>
            <td class="wb-kpi-k">批次/运力</td>
            <td class="num wb-kpi-v">${state.deliveries} · ${FLEET_TAG[spec.id]}</td>
            <td class="wb-kpi-k">资本项目</td>
            <td class="num wb-kpi-v">${builtCount}/3</td>
            <td class="wb-kpi-k">投资浮动</td>
            <td class="num wb-kpi-v ${unrealCls}">${isStocksUnlocked(state) ? unrealText : '—'}</td>
          </tr>
          <tr class="wb-sec-row">
            <th scope="row">3</th>
            <td colspan="7">一、备选路径测算（点击行或右侧散点图节点切换目标仓）</td>
            <td colspan="3" class="num">排班：${autoLabel}</td>
          </tr>
          <tr class="wb-subhead-row">
            <th scope="row">4</th>
            <td>单号</td>
            <td>起运仓</td>
            <td>目标节点</td>
            <td>干道</td>
            <td>推荐物料</td>
            <td class="num">满载净利</td>
            <td class="num">时效</td>
            <td class="num">两程时薪</td>
            <td class="num">饱和度</td>
            <td>执行状态</td>
          </tr>
          ${routeRows}
          <tr class="wb-sec-row">
            <th scope="row">8</th>
            <td colspan="7">二、目标仓「${HUB_META[dest].name}」SKU 配载核算（点“确认调拨”或 Enter 执行）</td>
            <td colspan="3" class="num">含 ${Math.round(PHASE_A.operatingCostRate * 100)}% 综合运杂费</td>
          </tr>
          <tr class="wb-subhead-row">
            <th scope="row">9</th>
            <td>SKU</td>
            <td>品名规格</td>
            <td>供需属性</td>
            <td class="num">采购价</td>
            <td class="num">目标价</td>
            <td class="num">可配量</td>
            <td class="num">预计净利</td>
            <td class="num">热度</td>
            <td class="num">单位时薪</td>
            <td>操作</td>
          </tr>
          ${skuRows}
          ${row18Html}
          <tr class="wb-sec-row">
            <th scope="row">19</th>
            <td colspan="10">三、运力资本开支（CAPEX）、自动排班与行情通报</td>
          </tr>
          ${fleetRow}
          ${autoRow}
          ${tipRow}
          ${emptyRowsHtml(23, 26)}
        </tbody>
      </table>
    `;
  }

  function renderMarketSheet(): string {
    const fromCity = marketOriginCity ?? state.vehicle.currentCity;
    const isFleetHub = fromCity === state.vehicle.currentCity;
    const destCities = CITY_IDS.filter((cid) => cid !== fromCity);
    const originPickerHtml = CITY_IDS.map(
      (cid) =>
        `<button type="button" class="wb-cell-act${cid === fromCity ? ' is-on' : ''}" data-wb-mkt-origin="${cid}" aria-pressed="${String(cid === fromCity)}">${HUB_META[cid].short}${cid === state.vehicle.currentCity ? '·驻' : ''}</button>`,
    ).join(' ');
    const rows = GOOD_IDS.map((gid, idx) => {
      const g = GOODS[gid];
      const quotes = destCities.map((to) => {
        const heat = state.saturation[routeKey(fromCity, to, gid)] ?? 0;
        return { to, heat, q: getRouteQuote(fromCity, to, gid, state.simTimeMs, heat, false) };
      });
      const buyPrice = quotes[0].q.buy;
      const bestQ = quotes.reduce((top, cur) => (cur.q.margin > top.q.margin ? cur : top));
      const pctSpread = Math.round((bestQ.q.margin / Math.max(1, buyPrice)) * 100);
      const isOriginHere = g.origin === fromCity;

      const destCells = quotes
        .map(({ to, heat, q }) => {
          const isBest = q.margin === bestQ.q.margin;
          const isDemand = g.destinations.includes(to);
          const isComm = commissionMatches(state.marketTip, fromCity, to, gid, state.simTimeMs);
          const hex = heatExplain(heat);
          const cls = highlightMargins
            ? isBest
              ? 'num wb-hi-pos'
              : isDemand
                ? 'num wb-hi-warn'
                : 'num'
            : 'num';
          return `<td class="${cls}" title="热度 ${hex.heatPct}% · 保留 ${hex.retentionPct}% 价差">${money(q.sell)} (+${q.margin})${isComm ? ' ★' : ''}</td>`;
        })
        .join('');

      return `
        <tr>
          <th scope="row">${3 + idx}</th>
          <td class="mono">${SKU_META[gid].code}</td>
          <td>${SKU_META[gid].name}</td>
          <td>${SKU_META[gid].cat}</td>
          <td class="num ${highlightMargins && isOriginHere ? 'wb-hi-pos' : ''}">${money(buyPrice)}${isOriginHere ? '(产)' : ''}</td>
          ${destCells}
          <td class="num">${HUB_META[bestQ.to].short}</td>
          <td class="num ${pctSpread >= 35 ? 'wb-hi-pos' : ''}">+${pctSpread}%</td>
          <td class="num">${money(bestQ.q.margin)}/托</td>
        </tr>
      `;
    }).join('');

    return `
      <table class="wb-table">
        <caption id="wbTableCap">当前驻留仓采购价与目标仓实际收购价对照表</caption>
        <thead>
          <tr>
            <th class="wb-corner" scope="col"></th>
            ${COLS.map((c) => `<th scope="col">${c}</th>`).join('')}
          </tr>
        </thead>
        <tbody>
          <tr class="wb-title-row">
            <th scope="row">1</th>
            <td colspan="6"><strong>起运仓「${HUB_META[fromCity].short}」${isFleetHub ? '（车队驻留）' : '（异地试算）'} 8 类 SKU 采销矩阵（12s 快照）</strong></td>
            <td colspan="4">${originPickerHtml}</td>
          </tr>
          <tr class="wb-subhead-row">
            <th scope="row">2</th>
            <td>SKU</td>
            <td>品名规格</td>
            <td>类目</td>
            <td class="num">${HUB_META[fromCity].short}采购</td>
            ${destCities.map((cid) => `<td class="num">${HUB_META[cid].short}收购</td>`).join('')}
            <td class="num">最优去向</td>
            <td class="num">毛利率</td>
            <td class="num">最优单利</td>
          </tr>
          ${rows}
          ${emptyRowsHtml(11, 26)}
        </tbody>
      </table>
    `;
  }

  function renderFactorySheet(): string {
    const f = state.factory;
    const b = batchQuote(state.simTimeMs);
    const gap = shortfall(state, PHASE_A.factoryCost);
    const pct = Math.round((f.progressMs / PHASE_A.factoryCycleMs) * 100);
    const rawCap = factoryRawCap(state);
    const finCap = factoryFinishedCap(state);
    const selfUnits = factorySelfBatchUnits(state);
    const rawPct = Math.round((f.rawStock / rawCap) * 100);
    const finPct = Math.round((f.finishedStock / finCap) * 100);
    const d4UnitSell = factoryFinishedUnitPrice('glass', state.simTimeMs, 0, false);
    const finPreview = quoteFactoryFinished(state, 'glass', false, false);

    return `
      <table class="wb-table">
        <caption id="wbTableCap">自研便携储能产线双模式排产与供应链核算表</caption>
        <thead>
          <tr>
            <th class="wb-corner" scope="col"></th>
            ${COLS.map((c) => `<th scope="col">${c}</th>`).join('')}
          </tr>
        </thead>
        <tbody>
          <tr class="wb-title-row">
            <th scope="row">1</th>
            <td colspan="10"><strong>自研便携储能组装产线（PCBA-01 · 驻留 ${HUB_META[FACTORY_CITY].name}）资本开支与双模式核算表</strong></td>
          </tr>
          <tr class="wb-kpi-row">
            <th scope="row">2</th>
            <td class="wb-kpi-k">立项投资</td>
            <td class="num wb-kpi-v">${money(PHASE_A.factoryCost)}</td>
            <td class="wb-kpi-k">托管单批</td>
            <td class="num wb-kpi-v wb-hi-pos">+${money(b.net)}</td>
            <td class="wb-kpi-k">当前模式</td>
            <td>${f.built ? (f.mode === 'self-operated' ? '自营供应链' : '托管采购') : '未立项'}</td>
            <td class="wb-kpi-k">累计产出</td>
            <td class="num wb-kpi-v">${f.batches}批/${money(f.lifetimeNet)}</td>
            <td class="wb-kpi-k">WH-D4直发价</td>
            <td class="num wb-kpi-v">${money(d4UnitSell)}/托</td>
          </tr>
          <tr class="wb-subhead-row">
            <th scope="row">3</th>
            <td>产线号</td>
            <td>项目名称</td>
            <td class="num">产值/库存</td>
            <td>操作/模式</td>
            <td colspan="3">排产进度与库存水位</td>
            <td colspan="3">供应链流转口径</td>
          </tr>
          <tr>
            <th scope="row">4</th>
            <td class="mono">LINE-01</td>
            <td>便携储能组装线</td>
            <td class="num wb-hi-pos">${f.mode === 'self-operated' ? `${selfUnits}托/分(自营)` : `+${money(b.net)}`}</td>
            <td class="wb-multi-act">
              ${
                f.built
                  ? `<button type="button" class="${f.mode === 'managed' ? 'wb-cell-confirm' : 'wb-cell-act'}" data-wb-act="factory-managed">托管</button> <button type="button" class="${f.mode === 'self-operated' ? 'wb-cell-confirm' : 'wb-cell-act'}" data-wb-act="factory-self">自营</button>`
                  : `<button type="button" class="wb-cell-confirm" data-wb-act="build-factory" ${gap > 0 ? 'disabled' : ''}>${gap > 0 ? `差 ${money(gap)}` : '立项投产'}</button>`
              }
            </td>
            <td colspan="3">
              ${
                f.built
                  ? `<div class="wb-databar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}">
                       <span class="wb-databar-fill" data-wb-factory-fill style="width:${pct}%"></span>
                       <b class="wb-databar-txt" data-wb-factory-label>${pct}% (${timer(PHASE_A.factoryCycleMs - f.progressMs)})</b>
                     </div>`
                  : '<span class="wb-muted">尚未立项投产</span>'
              }
            </td>
            <td colspan="3">${f.built ? (f.mode === 'self-operated' ? '自营联运（缺料自动保底）' : '托管采购（6托/分自动入账）') : '待立项审批'}</td>
          </tr>
          <tr>
            <th scope="row">5</th>
            <td class="mono">INV-RAW</td>
            <td>原料仓 · 储能电芯</td>
            <td class="num">${f.rawStock} / ${rawCap} 托</td>
            <td class="num">${money(f.rawCostBasis)}</td>
            <td colspan="3">
              <div class="wb-databar"><span class="wb-databar-fill" style="width:${rawPct}%"></span><b class="wb-databar-txt">原料水位 ${rawPct}%</b></div>
            </td>
            <td colspan="3">WH-C3 采运至 WH-A1 入库</td>
          </tr>
          <tr>
            <th scope="row">6</th>
            <td class="mono">INV-FIN</td>
            <td>成品仓 · 便携储能电源</td>
            <td class="num">${f.finishedStock} / ${finCap} 托</td>
            <td class="num wb-hi-pos">${finPreview ? `+${money(finPreview.net)}` : '—'}</td>
            <td colspan="3">
              <div class="wb-databar"><span class="wb-databar-fill" style="width:${finPct}%"></span><b class="wb-databar-txt">成品水位 ${finPct}%</b></div>
            </td>
            <td colspan="3">WH-A1 零垫资直发 WH-D4</td>
          </tr>
          <tr>
            <th scope="row">7</th>
            <td class="mono">CHAIN-SOP</td>
            <td colspan="9" class="wb-muted">供应链口径：托管模式 6托/分 自动稳健结算；自营模式 ${selfUnits}托/分（T3 运力自动扩容至 14托/分），L2 环线与 L3 智能排班均自动联运（缺料回退 75% 托管保底；离线按 75% 基线补算，当前上限 ${Math.round(getMaxOfflineMs(state) / 3_600_000)}h）。</td>
          </tr>
          ${emptyRowsHtml(8, 26)}
        </tbody>
      </table>
    `;
  }

  function renderInvestSheet(): string {
    const unlocked = isStocksUnlocked(state);
    const val = getIndustrialValuation(state);
    const quotes = getStockQuotes(state);
    const capPct = val.stockCap > 0 ? Math.min(100, Math.round((val.stockInvested / val.stockCap) * 100)) : 0;
    const totalUnrealized = quotes.reduce((s, q) => s + q.unrealizedPnl, 0);
    const fmtSigned = (n: number) =>
      n === 0 ? '¥0' : `${n > 0 ? '+' : '−'}${money(Math.abs(n))}`;

    const rowsHtml = quotes
      .map((q, idx) => {
        const isSel = q.stockId === selectedStockId;
        const rowNum = 5 + idx;
        const occPct = val.stockCap > 0 ? Math.min(100, Math.round((q.costBasis / val.stockCap) * 100)) : 0;
        const pnlCls =
          highlightMargins && q.unrealizedPnl > 0
            ? 'wb-hi-pos'
            : highlightMargins && q.unrealizedPnl < 0
              ? 'wb-hi-neg'
              : '';
        const trend = renderTextTrend(q.history, 6);
        const corpName = q.stockId === 'bay-logistics' ? '海湾航运' : '星穹制造';
        const corpFull = q.stockId === 'bay-logistics' ? '海湾航运联营' : '星穹制造联营';
        const oneFee = q.price + stockTradeFee(q.price);
        const actCell = !unlocked
          ? '<span class="wb-tag-lock">待开通</span>'
          : `<div class="wb-multi-act is-compact">
               <button type="button" class="wb-cell-act" data-wb-invest-buy="${q.stockId}" data-wb-qty="5" ${q.maxBuyableShares >= 5 ? '' : `disabled title="可配上限 ${q.maxBuyableShares} 股"`}>申购5</button>
               <button type="button" class="wb-cell-act" data-wb-invest-sell="${q.stockId}" data-wb-qty="5" ${q.sharesOwned >= 5 ? '' : 'disabled title="持仓不足 5 股"'}>赎回5</button>
               <button type="button" class="wb-cell-act" data-wb-invest-buy="${q.stockId}" data-wb-qty="1" ${q.maxBuyableShares >= 1 ? `title="约 ${money(oneFee)}"` : 'disabled'}>+1</button>
             </div>`;
        return `
          <tr class="${isSel ? 'is-selected-row' : ''}" data-wb-invest-row="${q.stockId}">
            <th scope="row">${rowNum}</th>
            <td class="mono ${isSel ? 'is-active-cell' : ''}">${q.ticker}</td>
            <td><button type="button" class="wb-cell-link" data-wb-select-stock="${q.stockId}" title="${corpFull}">${corpName}</button></td>
            <td class="wb-text-trend" title="近期走势">${trend}</td>
            <td class="num">${money(q.price)}</td>
            <td class="num">${q.sharesOwned}</td>
            <td class="num">${q.sharesOwned > 0 ? money(q.costBasis) : '—'}</td>
            <td class="num">${q.sharesOwned > 0 ? money(q.marketValue) : '—'}</td>
            <td class="num ${pnlCls}">${fmtSigned(q.unrealizedPnl)}</td>
            <td>
              <div class="wb-databar is-cap" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${occPct}">
                <span class="wb-databar-fill" style="width:${occPct}%"></span>
                <b class="wb-databar-txt">${occPct}%</b>
              </div>
            </td>
            <td>${actCell}</td>
          </tr>
        `;
      })
      .join('');

    const signalRows = quotes
      .map((q, idx) => {
        const corpName = q.stockId === 'bay-logistics' ? '海湾航运' : '星穹制造';
        const terms = q.signalBreakdown
          .filter((t) => Math.abs(t.value) >= 0.0005)
          .map((t) => `${sanitizeCorpText(t.label)} ${t.value > 0 ? '+' : ''}${(t.value * 100).toFixed(1)}%`)
          .join(' · ');
        const newsNote = q.activeNews
          ? `${sanitizeCorpText(q.activeNews.title)}（${q.newsRampProgress >= 1 ? '已反映' : `反映 ${q.newsRampSteps}/${q.newsRampTotalSteps}`} · 剩 ${timer(q.newsRemainingMs)}）`
          : '暂无新增公告';
        return `
          <tr>
            <th scope="row">${9 + idx}</th>
            <td class="mono">${q.ticker}</td>
            <td>${corpName}</td>
            <td colspan="3" class="wb-muted wb-wrap-cell">${terms || '平稳运行'}</td>
            <td colspan="5" class="wb-wrap-cell">${newsNote}</td>
          </tr>
        `;
      })
      .join('');

    return `
      <table class="wb-table wb-table-invest">
        <caption id="wbTableCap">区域联营投资台账与额度核算表</caption>
        <thead>
          <tr>
            <th class="wb-corner" scope="col"></th>
            ${COLS.map((c) => `<th scope="col">${c}</th>`).join('')}
          </tr>
        </thead>
        <tbody>
          <tr class="wb-title-row">
            <th scope="row">1</th>
            <td colspan="10"><strong>区域联营投资台账（独立核算口径 · 实业规模 ${Math.round(val.capRatio * 100)}% 上限）</strong></td>
          </tr>
          <tr class="wb-kpi-row">
            <th scope="row">2</th>
            <td class="wb-kpi-k">额度上限</td>
            <td class="num wb-kpi-v">${money(val.stockCap)}</td>
            <td class="wb-kpi-k">已占用</td>
            <td class="num wb-kpi-v">${money(val.stockInvested)} (${capPct}%)</td>
            <td class="wb-kpi-k">已实现</td>
            <td class="num wb-kpi-v ${state.stocks.realizedPnl > 0 ? 'wb-hi-pos' : state.stocks.realizedPnl < 0 ? 'wb-hi-neg' : ''}">${fmtSigned(state.stocks.realizedPnl)}</td>
            <td class="wb-kpi-k">浮动盈亏</td>
            <td class="num wb-kpi-v ${totalUnrealized > 0 ? 'wb-hi-pos' : totalUnrealized < 0 ? 'wb-hi-neg' : ''}">${fmtSigned(totalUnrealized)}</td>
            <td class="wb-kpi-k">手续费</td>
            <td class="num wb-kpi-v">${money(state.stocks.lifetimeFees)}</td>
          </tr>
          <tr class="wb-sec-row">
            <th scope="row">3</th>
            <td colspan="10">${unlocked ? '一、投资持仓明细（点击代码行切换工具栏快捷申购/赎回，1 手 = 5 股）' : '一、投资权限待开通（请先在「产线排期」完成便携储能产线立项）'}</td>
          </tr>
          <tr class="wb-subhead-row">
            <th scope="row">4</th>
            <td>代码</td>
            <td>名称</td>
            <td>趋势</td>
            <td class="num">现价</td>
            <td class="num">持仓</td>
            <td class="num">成本</td>
            <td class="num">市值</td>
            <td class="num">浮动盈亏</td>
            <td>额度占用</td>
            <td>操作</td>
          </tr>
          ${rowsHtml}
          <tr class="wb-sec-row">
            <th scope="row">7</th>
            <td colspan="10">二、基本面因子拆解与公告摘要</td>
          </tr>
          <tr class="wb-subhead-row">
            <th scope="row">8</th>
            <td>代码</td>
            <td>标的</td>
            <td colspan="3">实业联动因子</td>
            <td colspan="5">当前有效公告</td>
          </tr>
          ${signalRows}
          <tr>
            <th scope="row">11</th>
            <td class="mono">NOTE</td>
            <td colspan="9" class="wb-muted">独立账户原则：投资已实现/浮动盈亏不计入主业累计净利；离线时段仅保持持仓不变，不触发自动交易或强平。</td>
          </tr>
          ${emptyRowsHtml(12, 26)}
        </tbody>
      </table>
    `;
  }

  function renderCapexSheet(): string {
    const rk = getRocketStatus(state);
    const deliveries = state.deliveries;
    const batches = state.factory.batches;

    const stageRows = rk.stages
      .map((req, idx) => {
        const isCurrent = rk.nextStage === req.stage;
        const statusCell = req.built
          ? '<span class="wb-tag-done">已验收</span>'
          : isCurrent && req.prerequisitesMet && req.affordable
            ? '<span class="wb-tag-run">可立项</span>'
            : isCurrent
              ? '<span class="wb-tag-lock">待达标</span>'
              : '<span class="wb-tag-lock">排队中</span>';
        const actCell = req.built
          ? '<span class="wb-muted">—</span>'
          : isCurrent
            ? `<button type="button" class="wb-cell-confirm" data-wb-capex-build="${req.stage}" ${req.prerequisitesMet && req.affordable ? '' : 'disabled'}>立项建造</button>`
            : '<span class="wb-muted">待前置</span>';
        const cond = `批次 ${deliveries}/${req.minDeliveries} · 产线 ${batches}/${req.minFactoryBatches}`;
        const label = idx === 0 ? '阶段一：发射坪与塔架' : idx === 1 ? '阶段二：箭体与复用引擎' : '阶段三：燃料加注与测控';
        return `
          <tr>
            <th scope="row">${5 + idx}</th>
            <td class="mono">CAP-0${idx + 1}</td>
            <td colspan="2">${label}</td>
            <td class="num">${money(req.cost)}</td>
            <td colspan="3" class="wb-muted">${cond}${!req.built && !req.affordable ? ` · 缺 ${money(req.shortfall)}` : ''}</td>
            <td>${statusCell}</td>
            <td colspan="2">${actCell}</td>
          </tr>
        `;
      })
      .join('');

    const taskStatus = !rk.unlocked
      ? '待产线立项后开放'
      : !rk.allStagesBuilt
        ? '待完成全部三阶段验收'
        : rk.phase !== 'idle'
          ? '任务执行中'
          : rk.cooldownRemainingMs > 0
            ? `整备冷却 ${timer(rk.cooldownRemainingMs)}`
            : '塔架就绪';
    const taskAct = rk.canLaunch
      ? `<button type="button" class="wb-cell-confirm" data-wb-ctx="capex-launch">执行任务</button>`
      : rk.cooldownRemainingMs > 0
        ? '<span class="wb-muted">冷却中</span>'
        : '<span class="wb-muted">—</span>';

    const officeRows = ROOM_SLOTS.map((slot, idx) => {
      const eqId = state.room.equipped[slot];
      const item = getRoomItem(eqId);
      const slotItems = getRoomItemsBySlot(slot);
      const tierText = item ? `T${item.tier + 1} · ${sanitizeCorpText(item.name)}` : eqId;
      const ownedItems = slotItems.filter((it) => isRoomItemOwned(state, it.id));
      const ownedCount = ownedItems.length;
      const spentInSlot = ownedItems.reduce((sum, it) => sum + it.price, 0);
      const nextUnowned = slotItems.find((it) => !isRoomItemOwned(state, it.id)) ?? null;
      const highestOwned = ownedItems[ownedItems.length - 1] ?? null;
      let envAct = '<span class="wb-muted">已满配</span>';
      if (highestOwned && highestOwned.id !== eqId) {
        envAct = `<button type="button" class="wb-cell-act" data-wb-room-equip="${highestOwned.id}" data-wb-room-slot="${slot}">启用 T${highestOwned.tier + 1}</button>`;
      } else if (nextUnowned) {
        const lockReason = getRoomItemLockReason(state, nextUnowned);
        const gap = shortfall(state, nextUnowned.price);
        if (lockReason) {
          envAct = `<span class="wb-muted">${escapeHtml(sanitizeCorpText(lockReason))}</span>`;
        } else {
          envAct = `<button type="button" class="${gap === 0 ? 'wb-cell-confirm' : 'wb-cell-act'}" data-wb-room-buy="${nextUnowned.id}" ${gap > 0 ? `disabled title="资金缺口 ${money(gap)}"` : ''}>升级 T${nextUnowned.tier + 1} (${money(nextUnowned.price)})</button>`;
        }
      }
      return `
        <tr>
          <th scope="row">${13 + idx}</th>
          <td class="mono">ENV-0${idx + 1}</td>
          <td colspan="2">${ROOM_SLOT_LABELS[slot]}</td>
          <td colspan="3">${escapeHtml(tierText)}</td>
          <td class="num">${ownedCount}/4 档</td>
          <td class="num">${money(spentInSlot)}</td>
          <td colspan="2">${envAct}</td>
        </tr>
      `;
    }).join('');

    return `
      <table class="wb-table">
        <caption id="wbTableCap">资本项目进度与办公环境改造台账</caption>
        <thead>
          <tr>
            <th class="wb-corner" scope="col"></th>
            ${COLS.map((c) => `<th scope="col">${c}</th>`).join('')}
          </tr>
        </thead>
        <tbody>
          <tr class="wb-title-row">
            <th scope="row">1</th>
            <td colspan="10"><strong>资本项目（航天工程 CapEx）与办公环境改造汇总表</strong></td>
          </tr>
          <tr class="wb-kpi-row">
            <th scope="row">2</th>
            <td class="wb-kpi-k">工程验收</td>
            <td class="num wb-kpi-v">${rk.stages.filter((s) => s.built).length}/3</td>
            <td class="wb-kpi-k">复用任务</td>
            <td class="num wb-kpi-v">${rk.launches} 次</td>
            <td class="wb-kpi-k">任务回款</td>
            <td class="num wb-kpi-v wb-hi-pos">${money(rk.lifetimeRewards)}</td>
            <td class="wb-kpi-k">工程支出</td>
            <td class="num wb-kpi-v">${money(rk.lifetimeSpent)}</td>
            <td class="wb-kpi-k">改造投入</td>
            <td class="num wb-kpi-v">${money(state.room.lifetimeSpent)}</td>
          </tr>
          <tr class="wb-sec-row">
            <th scope="row">3</th>
            <td colspan="10">一、航天工程 CapEx 分阶段验收（存量车队与产线资产独立核算、持续运营）</td>
          </tr>
          <tr class="wb-subhead-row">
            <th scope="row">4</th>
            <td>编号</td>
            <td colspan="2">阶段名称</td>
            <td class="num">预算</td>
            <td colspan="3">验收条件</td>
            <td>状态</td>
            <td colspan="2">审批操作</td>
          </tr>
          ${stageRows}
          <tr class="wb-sec-row">
            <th scope="row">8</th>
            <td colspan="10">二、复用任务台账</td>
          </tr>
          <tr class="wb-subhead-row">
            <th scope="row">9</th>
            <td>项目号</td>
            <td colspan="2">任务说明</td>
            <td class="num">整备费用</td>
            <td class="num">预计回款</td>
            <td class="num">净收益</td>
            <td>当前状态</td>
            <td colspan="3">执行</td>
          </tr>
          <tr>
            <th scope="row">10</th>
            <td class="mono">MSN-${String(rk.launches + 1).padStart(2, '0')}</td>
            <td colspan="2">${rk.launches === 0 ? '首次验证飞行' : '常规复用飞行任务'}</td>
            <td class="num">${money(rk.relaunchCost)}</td>
            <td class="num">${money(rk.nextLaunchReward)}</td>
            <td class="num wb-hi-pos">+${money(rk.nextLaunchReward - rk.relaunchCost)}</td>
            <td>${taskStatus}</td>
            <td colspan="3">${taskAct}</td>
          </tr>
          <tr class="wb-sec-row">
            <th scope="row">11</th>
            <td colspan="10">三、办公环境改造台账（${ROOM_SLOTS.length} 个槽位 · 已购 ${getRoomPaidItemCount(state)}/15 项 · 离线补算上限 ${Math.round(getMaxOfflineMs(state) / 3_600_000)}h${getRoomOfflineBonusHours(state) > 0 ? ` [含 +${getRoomOfflineBonusHours(state)}h]` : ''}）</td>
          </tr>
          <tr class="wb-subhead-row">
            <th scope="row">12</th>
            <td>编号</td>
            <td colspan="2">槽位</td>
            <td colspan="3">当前档位</td>
            <td class="num">已解锁</td>
            <td class="num">已投入</td>
            <td colspan="2">备注</td>
          </tr>
          ${officeRows}
          ${emptyRowsHtml(18, 26)}
        </tbody>
      </table>
    `;
  }

  function renderBookSheet(): string {
    const entries = state.feed.slice(0, 20);
    const ledgerRows = entries
      .map((entry, i) => {
        const cleanText = sanitizeCorpText(entry.text);
        const amt = entry.amount;
        const amtCell =
          amt !== undefined
            ? `<td class="num ${amt >= 0 ? 'wb-hi-pos' : 'wb-hi-neg'}">${amt >= 0 ? '+' : '−'}${money(Math.abs(amt))}</td>`
            : '<td class="num wb-muted">—</td>';
        return `
          <tr>
            <th scope="row">${5 + i}</th>
            <td class="mono">JV-${String(entry.id).padStart(4, '0')}</td>
            <td colspan="5">${escapeHtml(cleanText)}</td>
            ${amtCell}
            <td>${
              entry.kind === 'delivery'
                ? '调拨结算'
                : entry.kind === 'factory'
                  ? '产线入账'
                  : entry.kind === 'event'
                    ? '行情响应'
                    : entry.kind === 'stock'
                      ? '投资变动'
                      : entry.kind === 'room'
                        ? '环境改造'
                        : entry.kind === 'rocket'
                          ? '资本项目'
                          : '系统记账'
            }</td>
            <td>已复核</td>
            <td class="mono wb-muted">OK</td>
          </tr>
        `;
      })
      .join('');

    const fillStart = 5 + entries.length;
    return `
      <table class="wb-table">
        <caption id="wbTableCap">区域现金流明细与账套维护记录表</caption>
        <thead>
          <tr>
            <th class="wb-corner" scope="col"></th>
            ${COLS.map((c) => `<th scope="col">${c}</th>`).join('')}
          </tr>
        </thead>
        <tbody>
          <tr class="wb-title-row">
            <th scope="row">1</th>
            <td colspan="10"><strong>现金流凭证流水明细与本地账套管理（Schema v3）</strong></td>
          </tr>
          <tr class="wb-kpi-row">
            <th scope="row">2</th>
            <td class="wb-kpi-k">账户余额</td>
            <td class="num wb-kpi-v">${money(state.cash)}</td>
            <td class="wb-kpi-k">累计净利</td>
            <td class="num wb-kpi-v wb-hi-pos">+${money(state.lifetimeNet)}</td>
            <td class="wb-kpi-k">完成批次</td>
            <td class="num wb-kpi-v">${state.deliveries}</td>
            <td><button type="button" class="wb-cell-act" data-wb-act="export-json">复制JSON</button></td>
            <td><button type="button" class="wb-cell-act" data-wb-act="download-json">导出.json</button></td>
            <td><button type="button" class="wb-cell-act" data-wb-act="import-json">导入.json</button></td>
            <td><button type="button" class="wb-cell-act" data-wb-act="reset-save">重置账套</button></td>
          </tr>
          <tr class="wb-sec-row">
            <th scope="row">3</th>
            <td colspan="10">最近 20 笔业务记账凭证（按时间倒序）</td>
          </tr>
          <tr class="wb-subhead-row">
            <th scope="row">4</th>
            <td>凭证号</td>
            <td colspan="5">业务摘要</td>
            <td class="num">发生金额</td>
            <td>科目类型</td>
            <td>核销状态</td>
            <td>校验</td>
          </tr>
          ${ledgerRows}
          ${emptyRowsHtml(fillStart, 26)}
        </tbody>
      </table>
    `;
  }

  function handleChartNodePick(cid: CityId) {
    if (loopDraft !== null) {
      const last = loopDraft[loopDraft.length - 1];
      if (last === cid) {
        setStatusMessage('不能连续选择同一仓储节点');
        return;
      }
      if (loopDraft.length >= 2 && loopDraft[0] === cid) {
        confirmLoopDraft();
        return;
      }
      if (loopDraft.includes(cid)) {
        loopDraft = loopDraft.filter((c) => c !== cid);
      } else {
        loopDraft = [...loopDraft, cid];
      }
      sync(true);
      return;
    }

    if (state.vehicle.status === 'traveling') {
      hoveredNode = cid;
      updateNodeTipInPlace();
      setStatusMessage(`在途查看：${HUB_META[cid].name}`);
      return;
    }

    if (cid === state.vehicle.currentCity) {
      setStatusMessage(`当前运力驻留于 ${HUB_META[cid].short}，请点选其他目标仓`);
      return;
    }

    if (cid === cb.getSelectedDest()) {
      cb.launchSelected();
      return;
    }

    cb.setSelectedDest(cid);
    hoveredNode = cid;
    sync(true);
  }

  function confirmLoopDraft() {
    if (!loopDraft || loopDraft.length < 2) {
      setStatusMessage('多仓环线至少需选定 2 个不同节点');
      return;
    }
    const cities = [...loopDraft];
    loopDraft = null;
    cb.act({ type: 'set-autopilot', autopilot: { mode: 'loop', cities, index: 0 } });
    sync(true);
  }

  function toggleLoopDraft() {
    if (!state.progression.loopPurchased) {
      setStatusMessage('需先开通 L2 排班授权方可编排多仓环线');
      return;
    }
    if (loopDraft !== null) {
      loopDraft = null;
      setStatusMessage('已取消环线编排');
    } else {
      if (!showCharts) {
        showCharts = true;
        chartsBtn?.setAttribute('aria-pressed', 'true');
      }
      loopDraft = [state.vehicle.currentCity];
      setStatusMessage('请在右侧散点图依次点选仓储节点编排环线');
    }
    sync(true);
  }

  function sync(force = false) {
    if (document.documentElement.dataset.skin !== 'sheet') return;

    const v = state.vehicle;
    const dest = cb.getSelectedDest();
    const good = cb.getSelectedGood() ?? '';
    const autoSig = !v.autopilot
      ? 'manual'
      : v.autopilot.mode === 'loop'
        ? `loop:${v.autopilot.cities.join(',')}`
        : v.autopilot.mode === 'shuttle'
          ? `shuttle:${v.autopilot.a}-${v.autopilot.b}`
          : 'smart';

    const sig = [
      activeTab,
      highlightMargins ? 1 : 0,
      showCharts ? 1 : 0,
      loopDraft ? loopDraft.join(',') : 'no-draft',
      quoteSnapshotKey(state),
      v.route.from,
      v.route.to,
      autoSig,
      dest,
      good,
      state.deliveries,
      state.progression.smartUnlocked ? 1 : 0,
      state.progression.smartPurchased ? 1 : 0,
      state.factory.built
        ? `${state.factory.mode}:${state.factory.batches}:${state.factory.rawStock}:${state.factory.finishedStock}`
        : -1,
      state.marketTip ? `${state.marketTip.id}:${state.marketTip.accepted ? 1 : 0}` : 0,
      state.stocks.lastUpdateEpoch,
      state.stocks.totalBuys + state.stocks.totalSells,
      selectedStockId,
      state.rocket.phase,
      state.rocket.launches,
      Object.values(state.rocket.stages)
        .map((b) => (b ? 1 : 0))
        .join(''),
      state.room.owned.length,
      Object.values(state.room.equipped).join(','),
      marketOriginCity ?? 'auto',
      Math.floor(state.cash / 50),
    ].join(':');

    if (force || sig !== lastRenderSig) {
      lastRenderSig = sig;
      const scrollTop = gridHost.scrollTop;
      const scrollLeft = gridHost.scrollLeft;
      const tableHtml =
        activeTab === 'dispatch'
          ? renderDispatchSheet()
          : activeTab === 'market'
            ? renderMarketSheet()
            : activeTab === 'factory'
              ? renderFactorySheet()
              : activeTab === 'invest'
                ? renderInvestSheet()
                : activeTab === 'capex'
                  ? renderCapexSheet()
                  : renderBookSheet();

      gridHost.innerHTML = `
        <div class="wb-workspace" data-show-charts="${showCharts ? 'true' : 'false'}">
          <div class="wb-table-pane">${tableHtml}</div>
          ${showCharts ? renderChartPane() : ''}
        </div>
      `;
      gridHost.scrollTop = scrollTop;
      gridHost.scrollLeft = scrollLeft;
    }

    updateLiveBarsOnly();
  }

  // Hover & keyboard focus updates for Chart 1 series inspector (zero full-DOM re-render)
  gridHost.addEventListener('mouseover', (e) => {
    const nodeBtn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-wb-node]');
    if (!nodeBtn) return;
    const cid = nodeBtn.dataset.wbNode as CityId;
    if (hoveredNode !== cid) {
      hoveredNode = cid;
      updateNodeTipInPlace();
    }
  });

  gridHost.addEventListener('focusin', (e) => {
    const nodeBtn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-wb-node]');
    if (!nodeBtn) return;
    const cid = nodeBtn.dataset.wbNode as CityId;
    if (hoveredNode !== cid) {
      hoveredNode = cid;
      updateNodeTipInPlace();
    }
  });

  gridHost.addEventListener('mouseout', (e) => {
    const wrap = (e.target as HTMLElement).closest('[data-wb-plot-wrap]');
    if (!wrap) return;
    const rel = e.relatedTarget as HTMLElement | null;
    if (rel && wrap.contains(rel)) return;
    if (hoveredNode !== null) {
      hoveredNode = null;
      updateNodeTipInPlace();
    }
  });

  // Event delegation inside spreadsheet grid + embedded charts
  gridHost.addEventListener('click', async (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (btn && !btn.disabled) {
      if (btn.dataset.wbNode) {
        handleChartNodePick(btn.dataset.wbNode as CityId);
        return;
      }
      if (btn.dataset.wbChartAct) {
        switch (btn.dataset.wbChartAct) {
          case 'launch':
            cb.launchSelected();
            return;
          case 'toggle-loop':
            toggleLoopDraft();
            return;
          case 'confirm-loop':
            confirmLoopDraft();
            return;
          case 'cancel-loop':
            loopDraft = null;
            sync(true);
            return;
        }
      }
      if (btn.dataset.wbPickDest) {
        cb.setSelectedDest(btn.dataset.wbPickDest as CityId);
        sync(true);
        return;
      }
      if (btn.dataset.wbPickGood) {
        cb.setSelectedGood(btn.dataset.wbPickGood as GoodId);
        sync(true);
        return;
      }
      if (btn.dataset.wbSelectStock) {
        selectedStockId = btn.dataset.wbSelectStock as StockId;
        sync(true);
        return;
      }
      if (btn.dataset.wbInvestBuy && !btn.disabled) {
        const stockId = btn.dataset.wbInvestBuy as StockId;
        const shares = Number(btn.dataset.wbQty ?? '0');
        selectedStockId = stockId;
        if (shares > 0) cb.act({ type: 'buy-stock', stockId, shares });
        sync(true);
        return;
      }
      if (btn.dataset.wbInvestSell && !btn.disabled) {
        const stockId = btn.dataset.wbInvestSell as StockId;
        const shares = Number(btn.dataset.wbQty ?? '0');
        selectedStockId = stockId;
        if (shares > 0) cb.act({ type: 'sell-stock', stockId, shares });
        sync(true);
        return;
      }
      if (btn.dataset.wbCapexBuild && !btn.disabled) {
        const stage = btn.dataset.wbCapexBuild as 'pad' | 'vehicle' | 'fueling';
        cb.act({ type: 'advance-rocket-stage', stage });
        sync(true);
        return;
      }
      if (btn.dataset.wbCtx === 'capex-launch') {
        cb.act({ type: 'launch-rocket' });
        sync(true);
        return;
      }
      if (btn.dataset.wbMktOrigin) {
        const picked = btn.dataset.wbMktOrigin as CityId;
        marketOriginCity = picked === state.vehicle.currentCity ? null : picked;
        sync(true);
        return;
      }
      if (btn.dataset.wbRoomBuy && !btn.disabled) {
        cb.act({ type: 'buy-room-item', itemId: btn.dataset.wbRoomBuy });
        sync(true);
        return;
      }
      if (btn.dataset.wbRoomEquip && !btn.disabled) {
        cb.act({
          type: 'equip-room-item',
          slot: btn.dataset.wbRoomSlot as (typeof ROOM_SLOTS)[number],
          itemId: btn.dataset.wbRoomEquip,
        });
        sync(true);
        return;
      }
      if (btn.dataset.wbJump) {
        setActiveTab(btn.dataset.wbJump as SheetTabId);
        return;
      }
      switch (btn.dataset.wbAct) {
        case 'launch':
          cb.launchSelected();
          return;
        case 'launch-empty':
          cb.act({ type: 'dispatch', to: cb.getSelectedDest(), goodId: null });
          return;
        case 'supply-factory-raw':
          cb.act({
            type: 'dispatch',
            to: FACTORY_CITY,
            goodId: FACTORY_RAW_GOOD,
            cargoKind: 'factory-raw',
          });
          return;
        case 'upgrade-car': {
          cb.onRequestUpgrade();
          return;
        }
        case 'buy-shuttle': {
          const a = state.vehicle.status === 'traveling' ? state.vehicle.route.from : state.vehicle.currentCity;
          const b = state.vehicle.status === 'traveling' ? state.vehicle.route.to : cb.getSelectedDest();
          cb.act({
            type: 'purchase-automation',
            tier: 'shuttle',
            autoStart: { mode: 'shuttle', a, b },
          });
          return;
        }
        case 'buy-loop':
          cb.act({ type: 'purchase-automation', tier: 'loop' });
          return;
        case 'buy-smart':
          cb.act({
            type: 'purchase-automation',
            tier: 'smart',
            autoStart: { mode: 'smart' },
          });
          return;
        case 'factory-managed':
          cb.act({ type: 'set-factory-mode', mode: 'managed' });
          return;
        case 'factory-self':
          cb.act({ type: 'set-factory-mode', mode: 'self-operated' });
          return;
        case 'start-shuttle': {
          const a = state.vehicle.status === 'traveling' ? state.vehicle.route.from : state.vehicle.currentCity;
          const b = state.vehicle.status === 'traveling' ? state.vehicle.route.to : cb.getSelectedDest();
          cb.act({
            type: 'set-autopilot',
            autopilot: { mode: 'shuttle', a, b },
          });
          return;
        }
        case 'start-smart':
          cb.act({ type: 'set-autopilot', autopilot: { mode: 'smart' } });
          return;
        case 'take-over':
          cb.act({ type: 'take-over' });
          return;
        case 'follow-event':
          cb.act({ type: 'follow-event' });
          return;
        case 'build-factory':
          cb.act({ type: 'build-factory' });
          return;
        case 'export-json':
          try {
            await navigator.clipboard.writeText(exportSaveJson(state));
            setStatusMessage('已复制账套 JSON 到剪贴板');
          } catch {
            setStatusMessage('剪贴板受限，请改用「导出.json」');
          }
          return;
        case 'download-json': {
          const json = exportSaveJson(state);
          const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          const d = new Date();
          a.href = url;
          a.download = `workbench-v3-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.json`;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          setStatusMessage(`已导出本地账套 ${a.download}`);
          return;
        }
        case 'import-json': {
          const input = document.createElement('input');
          input.type = 'file';
          input.accept = '.json,application/json';
          input.onchange = () => {
            const file = input.files?.[0];
            if (!file) return;
            if (file.size > MAX_WB_IMPORT_BYTES) {
              setStatusMessage('导入失败：账套文件超过 1 MB 上限');
              return;
            }
            const reader = new FileReader();
            reader.onload = () => {
              const raw = typeof reader.result === 'string' ? reader.result.trim() : '';
              const res = importSaveJson(raw, Date.now());
              if (!res.ok) {
                setStatusMessage(`校验未通过：${res.error ?? 'JSON 格式无效'}`);
                return;
              }
              cb.onRequestImportSave(res);
            };
            reader.onerror = () => setStatusMessage('读取账套文件失败');
            reader.readAsText(file, 'utf-8');
          };
          input.click();
          return;
        }
        case 'reset-save':
          cb.onRequestResetSave();
          return;
        case 'exit-sheet':
          cb.onExitSheet();
          return;
      }
    }

    const investRow = (e.target as HTMLElement).closest<HTMLTableRowElement>('tr[data-wb-invest-row]');
    if (investRow) {
      selectedStockId = investRow.dataset.wbInvestRow as StockId;
      sync(true);
      return;
    }

    const row = (e.target as HTMLElement).closest<HTMLTableRowElement>('tr[data-wb-row-dest]');
    if (row && state.vehicle.status !== 'traveling') {
      cb.setSelectedDest(row.dataset.wbRowDest as CityId);
      sync(true);
    }
  });

  ctxRibbonEl?.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-wb-ctx]');
    if (!btn || btn.disabled) return;
    const action = btn.dataset.wbCtx;
    if (action === 'invest-buy-5') {
      cb.act({ type: 'buy-stock', stockId: selectedStockId, shares: 5 });
      sync(true);
    } else if (action === 'invest-sell-5') {
      cb.act({ type: 'sell-stock', stockId: selectedStockId, shares: 5 });
      sync(true);
    } else if (action === 'capex-launch') {
      cb.act({ type: 'launch-rocket' });
      sync(true);
    }
  });

  function toggleCharts(): boolean {
    showCharts = !showCharts;
    chartsBtn?.setAttribute('aria-pressed', String(showCharts));
    viewNormalBtn?.classList.toggle('is-on', showCharts);
    sync(true);
    setStatusMessage(showCharts ? '已显示嵌入式分析图表' : '已切换纯表格视图（按 H 恢复图表）');
    return showCharts;
  }

  const viewNormalBtn = root.querySelector<HTMLButtonElement>('#wbViewNormalBtn');

  root.querySelector<HTMLButtonElement>('#wbDispatchBtn')?.addEventListener('click', () => {
    cb.launchSelected();
  });

  highlightBtn.addEventListener('click', () => {
    highlightMargins = !highlightMargins;
    highlightBtn.setAttribute('aria-pressed', String(highlightMargins));
    sync(true);
  });

  chartsBtn?.addEventListener('click', () => {
    toggleCharts();
  });

  root.querySelector<HTMLButtonElement>('#wbRefreshBtn')?.addEventListener('click', () => {
    sync(true);
    setStatusMessage('全表与图表数据已重新核算');
  });

  root.querySelector<HTMLButtonElement>('#wbSchemeBtn')?.addEventListener('click', () => {
    cb.onToggleScheme();
  });

  root.querySelector<HTMLButtonElement>('#wbExitBtn')?.addEventListener('click', () => {
    cb.onExitSheet();
  });

  viewNormalBtn?.addEventListener('click', () => {
    toggleCharts();
  });

  root.querySelector<HTMLButtonElement>('#wbViewVisualBtn')?.addEventListener('click', () => {
    cb.onExitSheet();
  });

  tabBtns.forEach((btn) => {
    btn.onclick = () => setActiveTab((btn.dataset.wbTab ?? 'dispatch') as SheetTabId);
  });

  return {
    sync,
    setStatusMessage,
    setActiveTab,
    toggleCharts,
  };
}
