import {
  BarChart3,
  BookOpen,
  createIcons,
  EyeOff,
  Factory,
  Map as MapIcon,
  Maximize2,
  Minus,
  MousePointerClick,
  PanelBottom,
  Plus,
  Radio,
  Settings,
  Table2,
  TrendingUp,
  X,
} from 'lucide';
import { CITIES, GOODS, formatMoney as money, getRoadLink } from './core/balance';
import { dispatchCommand } from './core/commands';
import {
  marketEpoch,
  vehicleSpec,
  vehicleUpgradeForecast,
} from './core/economy';
import { backupAndClearSave, importSaveJson, loadGame, saveGame, type StorageLike } from './core/save';
import { advanceGame, applyOfflineCatchUp, currentVehicleProgress } from './core/simulation';
import type { Command, VehicleTier } from './core/types';
import {
  createDesktopBridge,
  type DesktopSnapshot,
  type DesktopWindowMode,
} from './desktop/tauriBridge';
import { createAssetPackRegistry } from './render/assetPack';
import { illustrate } from './render/emblems';
import { AMBIENCES, AMBIENCE_CYCLE, type AmbienceId } from './render/lighting';
import { roadRenderer, type RoadMilestoneKind } from './render/scene';
import { createMapController } from './ui/map';
import { createSheetWorkbook, type SheetWorkbookApi } from './ui/sheetWorkbook';
import {
  createDrawerController,
  el,
  text,
  timer,
  type SchemePref,
  type UiSkin,
} from './ui/panels';
import './styles/game.css';
import './styles/map.css';
import './styles/compact.css';
import './styles/sheet.css';

const store: StorageLike = {
  getItem: (k) => localStorage.getItem(k),
  setItem: (k, v) => localStorage.setItem(k, v),
  removeItem: (k) => localStorage.removeItem(k),
};

// Unified AI-resampled 2.5D bay-map sprite pack (`/assets/pack-ai`)
const assetPack = createAssetPackRegistry();

const { state: s, receipt, recovered } = loadGame(store);
const roadProgressEl = document.querySelector<HTMLElement>('.road-progress')!;
const fxLayer = el('fxLayer');
const walletPill = el('walletPill');
const cashEl = el('cash');

const reduceMotionMq = matchMedia('(prefers-reduced-motion: reduce)');
const narrowBarMq = matchMedia('(max-height: 210px)');
const darkSchemeMq = matchMedia('(prefers-color-scheme: dark)');
const prefKey = 'millennium-trade-road.display.v4';
const skinKey = 'millennium-trade-road.skin';
const schemeKey = 'color-scheme';

const desktop = createDesktopBridge();
if (desktop.isDesktop) {
  document.documentElement.classList.add('is-tauri');
}

function readStoredScheme(): SchemePref {
  try {
    const val = localStorage.getItem(schemeKey);
    if (val === 'light' || val === 'dark') return val;
  } catch {
    // ignore storage blocked
  }
  return 'system';
}

function loadPrefs() {
  try {
    const raw = JSON.parse(store.getItem(prefKey) ?? '{}');
    const savedAmb: AmbienceId = AMBIENCE_CYCLE.includes(raw.ambience) ? raw.ambience : 'sunlit';
    const rawSkin = localStorage.getItem(skinKey);
    const savedSkin: UiSkin = rawSkin === 'sheet' ? 'sheet' : 'pixel-hud';
    return {
      mini: desktop.isDesktop ? raw.mini !== false : raw.mini === true,
      moving: !reduceMotionMq.matches && raw.moving !== false,
      ambience: savedAmb,
      autoCycle: raw.autoCycle === true,
      shaderEnabled: raw.shaderEnabled !== false,
      lowPower: raw.lowPower === true,
      skin: savedSkin,
    };
  } catch {
    return {
      mini: desktop.isDesktop,
      moving: !reduceMotionMq.matches,
      ambience: 'sunlit' as AmbienceId,
      autoCycle: false,
      shaderEnabled: true,
      lowPower: false,
      skin: 'pixel-hud' as UiSkin,
    };
  }
}

let { mini, moving, ambience, autoCycle, shaderEnabled, lowPower, skin } = loadPrefs();
let schemePref: SchemePref = readStoredScheme();
let lastCycleSwitchMono = performance.now();
let lastMarketEpoch = marketEpoch(s.simTimeMs);
let lastVehicleTier: VehicleTier = s.vehicle.tier;
let miniMapOpen = false;
let desktopHidden = false;
let suppressPrefSave = false;
let lastDesktopModeSent: DesktopWindowMode | null = null;
let muted = true;
let lastSave = 0;
let saveOk = true;
let isResetting = false;
let displayedCash = s.cash;
let toastTimer = 0;
let audio: AudioContext | undefined;

// Live WebGL2 Option A v2 Road Strip Renderer
const road = roadRenderer(el<HTMLCanvasElement>('panorama'), () => {
  drawOnce();
});
road.setShaderEnabled(shaderEnabled);

createIcons({
  icons: {
    BarChart3,
    Factory,
    BookOpen,
    Table2,
    PanelBottom,
    Settings,
    TrendingUp,
    Radio,
    Map: MapIcon,
    Maximize2,
    EyeOff,
    MousePointerClick,
    Plus,
    Minus,
    X,
  },
});
illustrate();

function savePrefs() {
  if (suppressPrefSave) return;
  try {
    store.setItem(
      prefKey,
      JSON.stringify({ mini, moving, ambience, autoCycle, shaderEnabled, lowPower }),
    );
    localStorage.setItem(skinKey, skin);
  } catch {
    // ignore storage quota errors
  }
}

function desiredDesktopMode(): DesktopWindowMode {
  if (skin === 'sheet') return 'full';
  if (!mini) return 'full';
  return miniMapOpen ? 'dock-map' : 'dock';
}

function syncDesktopWindow(force = false, focus = false) {
  if (!desktop.isDesktop) return;
  const target = desiredDesktopMode();
  const transparent = target !== 'full';
  document.documentElement.classList.toggle('tauri-transparent', transparent);
  if (!force && target === lastDesktopModeSent) return;
  lastDesktopModeSent = target;
  void desktop.setWindowMode(target, focus);
}

function syncDesktopButtons(snap: DesktopSnapshot | null) {
  const passBtn = el('compactPassBtn');
  if (!passBtn) return;
  const active = Boolean(snap?.ignoreCursorEvents);
  passBtn.setAttribute('aria-pressed', String(active));
  passBtn.title = active
    ? '鼠标穿透已开启（按 Ctrl+Alt+T 或点击系统托盘图标恢复）'
    : '开启鼠标穿透（Ctrl+Alt+T 或点击系统托盘恢复）';
}

function applyColorScheme(next: SchemePref, persistStorage = true) {
  schemePref = next;
  const metaContent = next === 'system' ? 'light dark' : next;
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (meta) meta.content = metaContent;

  if (persistStorage) {
    try {
      if (next === 'system') localStorage.removeItem(schemeKey);
      else localStorage.setItem(schemeKey, next);
    } catch {
      // ignore storage failure while still applying visually
    }
  }

  const effectiveDark = next === 'dark' || (next === 'system' && darkSchemeMq.matches);
  const themeMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (themeMeta) {
    themeMeta.content = effectiveDark
      ? skin === 'sheet'
        ? '#181B20'
        : '#0F1722'
      : skin === 'sheet'
        ? '#1F6E43'
        : '#CEDCE6';
  }
}

function toggleQuickScheme() {
  const renderedDark = schemePref === 'dark' || (schemePref === 'system' && darkSchemeMq.matches);
  const target: 'light' | 'dark' = renderedDark ? 'light' : 'dark';
  const sys: 'light' | 'dark' = darkSchemeMq.matches ? 'dark' : 'light';
  applyColorScheme(target === sys ? 'system' : target, true);
  notify(target === 'dark' ? '已切换为深色界面' : '已切换为浅色界面');
}

function toggleMuted() {
  muted = !muted;
  if (!muted) {
    audio ??= new AudioContext();
    void audio.resume();
    playChime('earn');
  }
  notify(muted ? '已关闭提示音效' : '已开启提示音效');
}

let sheetWb: SheetWorkbookApi | undefined;

function applySkin(next: UiSkin) {
  skin = next;
  document.documentElement.dataset.skin = next;

  const titleEl = el('brandTitle');
  if (next === 'sheet') {
    drawerCtrl?.close();
    document.title = '区域仓配调拨与毛利核算工作台 · 2026Q4';
  } else {
    titleEl.innerHTML = '千禧<span>淘金路</span>';
    document.title = `千禧淘金路 · ${AMBIENCES[ambience].label}`;
  }

  applyColorScheme(schemePref, false);
  savePrefs();
  syncDesktopWindow(false, next === 'sheet');
  requestAnimationFrame(() => {
    if (next === 'sheet') {
      sheetWb?.sync(true);
    } else {
      mapCtrl?.fitViewport();
      mapCtrl?.syncUi(true);
      drawOnce();
    }
    syncRenderLoop();
  });
}

function applyAmbience(next: AmbienceId) {
  ambience = next;
  lastCycleSwitchMono = performance.now();
  document.documentElement.dataset.ambience = next;
  if (skin !== 'sheet') {
    document.title = `千禧淘金路 · ${AMBIENCES[next].label}`;
  }
  savePrefs();
}

/**
 * Progressive-enhancement light-dismiss fallback when `<dialog closedby="any">` is unsupported.
 * Follows modern-web-guidance `dialog` guide (tests pointerdown & pointerup outside dialog rect).
 */
function installDialogLightDismissFallback() {
  if ('closedBy' in HTMLDialogElement.prototype) return;
  const outside = (e: PointerEvent, dialog: HTMLDialogElement) => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  for (const dialog of document.querySelectorAll<HTMLDialogElement>('dialog[closedby="any"]')) {
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (e) => {
      pressedOutside = outside(e, dialog);
    });
    dialog.addEventListener('pointerup', (e) => {
      if (pressedOutside && outside(e, dialog)) dialog.close();
    });
  }
}

/**
 * Roving-tabindex fallback for toolbars ONLY when native `focusgroup` is unsupported.
 * Follows modern-web-guidance `toolbar` guide verbatim.
 */
function installToolbarFallback(bar: HTMLElement | null) {
  if (!bar || 'focusGroup' in HTMLElement.prototype) return;
  const items = [...bar.querySelectorAll<HTMLButtonElement>('button')];
  if (!items.length) return;
  items.forEach((b, i) => (b.tabIndex = i ? -1 : 0));

  bar.addEventListener('focusin', (e) => {
    const target = (e.target as HTMLElement)?.closest<HTMLButtonElement>('button');
    if (target && items.includes(target)) {
      items.forEach((b) => (b.tabIndex = b === target ? 0 : -1));
    }
  });

  bar.addEventListener('keydown', (e) => {
    const cur = (document.activeElement as HTMLElement)?.closest<HTMLButtonElement>('button');
    if (!cur || !items.includes(cur)) return;
    const vertical = bar.getAttribute('aria-orientation') === 'vertical';
    const rtl = getComputedStyle(bar).direction === 'rtl';
    const steps: Record<string, number> = vertical
      ? { ArrowDown: 1, ArrowUp: -1 }
      : { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 };

    let nextIdx = -1;
    if (e.key in steps) {
      nextIdx = (items.indexOf(cur) + steps[e.key] + items.length) % items.length;
    } else if (e.key === 'Home') {
      nextIdx = 0;
    } else if (e.key === 'End') {
      nextIdx = items.length - 1;
    }
    if (nextIdx >= 0) {
      e.preventDefault();
      items[nextIdx].focus();
    }
  });
}

installDialogLightDismissFallback();
installToolbarFallback(el('topToolbar'));
installToolbarFallback(el('mapZoomToolbar'));
installToolbarFallback(el('wbRibbonTools'));
installToolbarFallback(el('wbTablist'));

function playChime(kind: 'earn' | 'depart' | 'milestone' = 'earn') {
  if (!audio || muted || document.hidden) return;
  const notes =
    kind === 'depart'
      ? [[0, 523], [0.07, 659]]
      : kind === 'milestone'
        ? [[0, 523], [0.08, 659], [0.16, 784], [0.24, 1046]]
        : [[0, 784], [0.08, 1046], [0.16, 1318]];
  for (const [delay, freq] of notes) {
    const at = audio.currentTime + delay;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = 'triangle';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.032, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.22);
    osc.connect(gain).connect(audio.destination);
    osc.start(at);
    osc.stop(at + 0.23);
  }
}

function notify(message: string) {
  if (skin === 'sheet') {
    sheetWb?.setStatusMessage(message);
    return;
  }
  clearTimeout(toastTimer);
  const toast = el('toast');
  toast.textContent = message;
  toast.hidden = false;
  toastTimer = window.setTimeout(() => {
    toast.hidden = true;
  }, 3200);
}

function persist() {
  if (isResetting) return;
  lastSave = Date.now();
  if (recovered) {
    saveOk = false;
    text('wbSaveBadge', '只读恢复态');
    return;
  }
  saveOk = saveGame(store, s);
  text('wbSaveBadge', saveOk ? '本地自动保存' : '只读模式');
}

function triggerMilestoneCelebration(
  kind: RoadMilestoneKind,
  title: string,
  subtitle: string,
  tier?: VehicleTier,
) {
  road.triggerMilestone(kind, title, tier);
  mapCtrl?.triggerMilestone(kind);
  if (document.hidden || skin === 'sheet') return;

  playChime('milestone');

  // Remove any stale milestone ribbon before mounting a new one so they never stack
  fxLayer.querySelectorAll('.fx-milestone').forEach((n) => n.remove());

  const badgeText =
    kind === 'co-driver' ? '团队扩编' : kind === 'vehicle' ? '新车交付' : '实业落成';
  const variant =
    kind === 'co-driver' ? 'is-codriver' : kind === 'factory' ? 'is-factory' : 'is-vehicle';
  const card = document.createElement('div');
  card.className = `fx-milestone ${variant}`;
  card.setAttribute('role', 'status');
  card.setAttribute('aria-live', 'polite');
  card.innerHTML = `
    <span class="fx-milestone-badge">${badgeText}</span>
    <div class="fx-milestone-copy">
      <strong>${title}</strong>
      <span>${subtitle}</span>
    </div>
  `;
  fxLayer.appendChild(card);
  window.setTimeout(() => card.classList.add('is-leaving'), 4000);
  window.setTimeout(() => card.remove(), 4400);
}

function triggerArrivalJuice(net: number, cityName: string) {
  if (document.hidden || net <= 0 || skin === 'sheet') return;

  const bedPos = road.getBedViewportPos();
  const walletRect = walletPill.getBoundingClientRect();
  const isMini = document.body.classList.contains('mini');
  const targetRect = isMini ? el('compactCash').getBoundingClientRect() : walletRect;

  if (bedPos) {
    const pop = document.createElement('div');
    pop.className = 'fx-receipt';
    pop.style.left = `${bedPos.x}px`;
    pop.style.top = `${Math.max(54, bedPos.y - 26)}px`;
    pop.innerHTML = `+${money(net)}<small>${cityName} 到站结算</small>`;
    fxLayer.appendChild(pop);
    window.setTimeout(() => pop.classList.add('is-leaving'), 1150);
    window.setTimeout(() => pop.remove(), 1550);
  }

  if (!moving || reduceMotionMq.matches || !bedPos || !targetRect.width) {
    cashEl.classList.add('is-earning');
    window.setTimeout(() => cashEl.classList.remove('is-earning'), 450);
    return;
  }

  const coinCount = Math.min(10, Math.max(4, Math.ceil(net / 120)));
  const endX = targetRect.left + 16;
  const endY = targetRect.top + targetRect.height / 2;

  for (let i = 0; i < coinCount; i++) {
    const coin = document.createElement('div');
    coin.className = 'fx-coin';
    coin.setAttribute('aria-hidden', 'true');
    fxLayer.appendChild(coin);

    const startX = bedPos.x + (Math.random() - 0.5) * 26;
    const startY = bedPos.y + (Math.random() - 0.5) * 10;
    const ctrlX = (startX + endX) / 2 + (Math.random() - 0.5) * 60;
    const ctrlY = Math.min(startY, endY) - 65 - Math.random() * 40;
    const delay = i * 45;
    const duration = 520;
    const startAt = performance.now() + delay;

    const stepCoin = (now: number) => {
      const t = (now - startAt) / duration;
      if (t < 0) {
        coin.style.opacity = '0';
        requestAnimationFrame(stepCoin);
        return;
      }
      if (t >= 1) {
        coin.remove();
        if (i === coinCount - 1) {
          walletPill.classList.add('is-bumping');
          cashEl.classList.add('is-earning');
          window.setTimeout(() => {
            walletPill.classList.remove('is-bumping');
            cashEl.classList.remove('is-earning');
          }, 360);
        }
        return;
      }
      const ease = t * t;
      const inv = 1 - ease;
      const x = inv * inv * startX + 2 * inv * ease * ctrlX + ease * ease * endX;
      const y = inv * inv * startY + 2 * inv * ease * ctrlY + ease * ease * endY;
      const spin = Math.cos(t * Math.PI * 5);
      coin.style.opacity = '1';
      coin.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scaleX(${(0.35 + Math.abs(spin) * 0.65).toFixed(2)})`;
      requestAnimationFrame(stepCoin);
    };
    requestAnimationFrame(stepCoin);
  }
}

function updateHud() {
  const v = s.vehicle;
  if (!moving || reduceMotionMq.matches || Math.abs(displayedCash - s.cash) < 4) {
    displayedCash = s.cash;
  } else {
    displayedCash += (s.cash - displayedCash) * 0.25;
  }
  text('cash', money(displayedCash));
  text('compactCash', money(s.cash));
  text('deliveryCount', `${s.deliveries} 单`);

  if (v.status === 'traveling' && v.lockedProfit > 0) {
    text('rate', `+${money((v.lockedProfit * 60_000) / v.durationMs)}/分`);
  } else if (v.autopilot) {
    text('rate', '自动巡航中');
  } else {
    text('rate', '停靠待命');
  }

  const pill = el('roadStatePill');
  const statusGroup = el('roadStatusGroup');
  if (v.status === 'traveling') {
    const link = getRoadLink(v.route.from, v.route.to);
    pill.textContent = v.autopilot ? '巡航在途' : '跑商在途';
    pill.classList.add('is-moving');
    text('roadRouteTitle', `${CITIES[v.route.from].name} → ${CITIES[v.route.to].name}`);
    text('roadCorridorTag', link.label);
    statusGroup.title = `路线：${link.label} · 预计 ${timer(v.durationMs - v.progressMs)} 抵达`;
    text('roadEta', timer(v.durationMs - v.progressMs));
    const badgeText =
      v.cargoKind === 'factory-raw'
        ? `工坊原料 · 回收电芯 ×${v.cargoQuantity} (入库)`
        : v.cargoKind === 'factory-finished'
          ? `工坊直发 · 便携电源 ×${v.cargoQuantity} +${money(v.lockedProfit)}`
          : v.cargoGoodId
            ? `${v.cargoCommissionBonus > 0 ? '急单 · ' : ''}${GOODS[v.cargoGoodId].name} ×${v.cargoQuantity} +${money(v.lockedProfit)}`
            : '空车调拨';
    text('roadCargoBadge', badgeText);
  } else if (v.status === 'arriving') {
    pill.textContent = '进站结算';
    pill.classList.remove('is-moving');
    text('roadRouteTitle', `抵达 ${CITIES[v.currentCity].name}`);
    text('roadCorridorTag', '自动卸货入账');
    statusGroup.title = `正在${CITIES[v.currentCity].name}结算货款`;
    text('roadEta', '已到站');
    text('roadCargoBadge', v.lastDeliveryNet > 0 ? `刚赚 +${money(v.lastDeliveryNet)}` : '已入库/到站');
  } else {
    pill.textContent = '停靠待命';
    pill.classList.remove('is-moving');
    text('roadRouteTitle', `停靠 · ${CITIES[v.currentCity].name}`);
    text('roadCorridorTag', CITIES[v.currentCity].district);
    statusGroup.title = `当前停靠在 ${CITIES[v.currentCity].name}（${CITIES[v.currentCity].district}）`;
    text('roadEta', '等发车');
    text('roadCargoBadge', '点击地图选线装货');
  }

  const pct = Math.round(currentVehicleProgress(s) * 100);
  roadProgressEl.style.setProperty('--progress', `${pct}%`);
  roadProgressEl.setAttribute('aria-valuenow', String(pct));

  const tipBtn = el('eventBtn');
  tipBtn.hidden = !s.marketTip;
  if (s.marketTip) {
    const remSec = Math.max(1, Math.ceil((s.marketTip.expiresAtMs - s.simTimeMs) / 1000));
    const readyHere = s.vehicle.currentCity === s.marketTip.from && s.vehicle.status !== 'traveling';
    tipBtn.classList.toggle('is-accepted', s.marketTip.accepted);
    text(
      'eventHeadline',
      s.marketTip.accepted
        ? readyHere
          ? `急单就绪：装${GOODS[s.marketTip.goodId].name}→${CITIES[s.marketTip.to].name} (${remSec}s)`
          : `已锁急单：前往${CITIES[s.marketTip.from].name}装${GOODS[s.marketTip.goodId].name} (${remSec}s)`
        : `${s.marketTip.title} · ${remSec}s`,
    );
    tipBtn.title = `${s.marketTip.detail}（${s.marketTip.accepted ? '已锁定，点击发车履约' : '点击锁定或立即执行'}）`;
  }

  if (skin === 'sheet') {
    sheetWb?.sync(false);
  }
}

// --- Unified Consequential Action Modal (`#actionModal`, follows `dialog` guide) ---
const actionModal = el<HTMLDialogElement>('actionModal');
const actionModalTitle = el('actionModalTitle');
const actionModalBody = el('actionModalBody');
const actionModalForm = el<HTMLFormElement>('actionModalForm');
let pendingModalAction: (() => void) | null = null;

el('actionModalClose').onclick = () => {
  actionModal.close('cancel');
};

actionModal.addEventListener('close', () => {
  const result = actionModal.returnValue;
  // Reset returnValue immediately so Esc dismiss never leaks a previous choice (`dialog` guide)
  actionModal.returnValue = '';
  const fn = pendingModalAction;
  pendingModalAction = null;
  if (result === 'confirm' && fn) {
    fn();
  }
});

function openUpgradeModal() {
  const fc = vehicleUpgradeForecast(s);
  if (!fc) {
    notify(s.vehicle.pendingTier ? '已预订新车，本趟到站后完成交车' : '当前已是最高级车辆');
    return;
  }
  const isSheet = skin === 'sheet';
  const fleetCorp: Record<VehicleTier, string> = {
    trike: '轻型电运-T1',
    microvan: '城配厢车-T2',
    'box-truck': '干线冷链-T3',
  };
  const hubCorp: Record<string, string> = {
    alley: '华南A仓',
    night: '新桥分拨',
    tidal: '港区保税',
    glass: '科技湾园',
  };
  const unitLabel = isSheet ? '托' : '件';
  const nextTitle = isSheet ? fleetCorp[fc.nextTier] : fc.nextName;
  const fromLabel = isSheet ? hubCorp[fc.nextDepartureCity] : CITIES[fc.nextDepartureCity].name;
  const toLabel = isSheet ? hubCorp[fc.nextTargetCity] : CITIES[fc.nextTargetCity].name;
  const goodLabel = isSheet ? '高毛利SKU' : GOODS[fc.sampleGoodId].name;
  const fullLoad = fc.expectedLoadQty >= fc.nextCapacity;
  const canBuy = fc.shortage === 0;

  actionModalTitle.textContent = isSheet
    ? `运力扩容与周转金评估 · ${nextTitle}`
    : `换购${nextTitle} · ${money(fc.price)}`;

  const calloutHtml = !canBuy
    ? `<div class="forecast-callout is-warn">当前还差 <strong>${money(fc.shortage)}</strong>（已预留 ${money(400)} 底仓周转金），建议继续跑几趟再升级。</div>`
    : fullLoad
      ? `<div class="forecast-callout is-ok">周转金充裕：换购后下趟从${fromLabel}发往${toLabel}即可满载 <strong>${fc.nextCapacity} ${unitLabel}</strong>。${fc.deliversOnArrival ? '当前在途订单照常完成，抵达后自动完成交车换装。' : ''}</div>`
      : `<div class="forecast-callout is-warn">周转金提示：换购后现金较紧，下趟预计只能装 <strong>${fc.expectedLoadQty} / ${fc.nextCapacity} ${unitLabel}</strong>（按${goodLabel}估算），再跑一两趟可满载发挥新运力。${fc.deliversOnArrival ? '此外，当前在途订单完成后才会交车换装。' : ''}</div>`;

  actionModalBody.innerHTML = `
    <dl class="forecast-grid">
      <dt>${isSheet ? '单趟运力' : '车辆运力'}</dt>
      <dd class="is-good">${fc.currentCapacity} → ${fc.nextCapacity} ${unitLabel}</dd>
      <dt>基础耗时</dt>
      <dd>${Math.round(fc.currentCycleMs / 1000)}s → ${Math.round(fc.nextCycleMs / 1000)}s</dd>
      <dt>${isSheet ? '扩容预算' : '换购价格'}</dt>
      <dd>${money(fc.price)}</dd>
      <dt>换购后可用现金</dt>
      <dd class="${fc.cashAfter < 800 ? 'is-warn' : ''}">${fc.cashAfter >= 0 ? money(fc.cashAfter) : `差 ${money(-fc.cashAfter)}`}</dd>
      ${
        fc.inTransitCost > 0
          ? `<dt>在途货款与预计净利</dt><dd>+${money(fc.inTransitCost + fc.inTransitProfit)}</dd>`
          : ''
      }
      <dt>下趟预计装载（${fromLabel}→${toLabel}）</dt>
      <dd class="${fullLoad ? 'is-good' : 'is-warn'}">${fc.expectedLoadQty} / ${fc.nextCapacity} ${unitLabel}</dd>
      <dt>建议满载周转金</dt>
      <dd>${money(fc.recommendedWorkingCapital)}</dd>
    </dl>
    ${calloutHtml}
  `;

  actionModalForm.innerHTML = `
    <button type="submit" value="cancel" class="btn-secondary" autofocus>${canBuy ? '再跑两趟' : '知道了'}</button>
    ${
      canBuy
        ? `<button type="submit" value="confirm" class="btn-primary pixel-cut">${fc.deliversOnArrival ? '预订并到站交车' : isSheet ? '批准扩容' : `立即换购${nextTitle}`}</button>`
        : ''
    }
  `;

  pendingModalAction = canBuy
    ? () => {
        act({ type: 'buy-vehicle', tier: fc.nextTier });
      }
    : null;

  if (!actionModal.open) actionModal.showModal();
}

function openResetModal() {
  const isSheet = skin === 'sheet';
  actionModalTitle.textContent = isSheet ? '确认初始化本地账套？' : '确认重置全新开局？';
  actionModalBody.innerHTML = `
    <p>${
      isSheet
        ? `此操作将清空当前账套（余额 ${money(s.cash)}、累计 ${s.deliveries} 批、累计净利 +${money(s.lifetimeNet)}）并重新初始化。`
        : `此操作将清空当前进度（现金 ${money(s.cash)}、已完成 ${s.deliveries} 单、累计净利 +${money(s.lifetimeNet)}），重新从巷口批发城电三轮开局。`
    }</p>
    <div class="forecast-callout is-warn">
      系统会在清档前自动保存一份本地备份快照（<code>millennium-trade-road.phase-a.v2.backup</code>）以防误操作。
    </div>
  `;
  // Safe action gets `autofocus` in destructive confirmation (`dialog` guide)
  actionModalForm.innerHTML = `
    <button type="submit" value="cancel" class="btn-secondary" autofocus>取消保留存档</button>
    <button type="submit" value="confirm" class="btn-danger">${isSheet ? '确认初始化' : '确认重置开局'}</button>
  `;
  pendingModalAction = () => {
    isResetting = true;
    backupAndClearSave(store, s, Date.now());
    location.reload();
  };
  if (!actionModal.open) actionModal.showModal();
}

function openImportModal() {
  actionModalTitle.textContent = '导入本地存档 JSON（Schema v2）';
  actionModalBody.innerHTML = `
    <p>粘贴此前通过「复制存档 JSON」导出的完整文本。导入前会校验字段合法性并自动备份当前进度。</p>
    <textarea id="importSaveInput" class="import-json-input" rows="5" spellcheck="false" placeholder='{"schemaVersion":2,...}' aria-label="存档 JSON 内容"></textarea>
    <div id="importSaveError" class="forecast-callout is-warn" hidden></div>
  `;
  actionModalForm.innerHTML = `
    <button type="submit" value="cancel" class="btn-secondary">取消</button>
    <button type="button" id="confirmImportBtn" class="btn-primary pixel-cut">校验并导入存档</button>
  `;
  pendingModalAction = null;
  if (!actionModal.open) actionModal.showModal();

  const confirmBtn = actionModalForm.querySelector<HTMLButtonElement>('#confirmImportBtn');
  const textarea = actionModalBody.querySelector<HTMLTextAreaElement>('#importSaveInput');
  const errBox = actionModalBody.querySelector<HTMLElement>('#importSaveError');
  if (confirmBtn && textarea && errBox) {
    confirmBtn.onclick = () => {
      const res = importSaveJson(store, s, textarea.value, Date.now());
      if (!res.ok) {
        errBox.textContent = res.message;
        errBox.hidden = false;
        return;
      }
      isResetting = true;
      actionModal.close('cancel');
      location.reload();
    };
  }
}

let mapCtrl!: ReturnType<typeof createMapController>;
let drawerCtrl!: ReturnType<typeof createDrawerController>;

function act(cmd: Command): boolean {
  tick();
  const prevTier = s.vehicle.tier;
  const result = dispatchCommand(s, cmd);
  let milestoneShown = false;
  if (result.ok) {
    lastVehicleTier = s.vehicle.tier;
    persist();
    updateHud();
    if (cmd.type === 'dispatch') {
      road.triggerLoadBounce();
      playChime('depart');
      if (mini && miniMapOpen) {
        window.setTimeout(() => setMiniMapOpen(false), 700);
      }
    } else if (cmd.type === 'purchase-automation' && cmd.tier === 'shuttle') {
      triggerMilestoneCelebration(
        'co-driver',
        '第一位副驾入职上岗',
        '副驾已接过货单，自动往返巡航与调度亭同步启用',
      );
      milestoneShown = skin !== 'sheet';
    } else if (cmd.type === 'purchase-automation') {
      triggerMilestoneCelebration(
        'co-driver',
        cmd.tier === 'smart' ? 'L3 智能调度中心建成' : 'L2 多城环线指挥站升级',
        cmd.tier === 'smart'
          ? '海湾调度塔已升级雷达中枢，开启全网低热均衡巡航'
          : '调度站已扩容，可编排多城与自营工坊联运环线',
      );
      milestoneShown = skin !== 'sheet';
    } else if (cmd.type === 'buy-vehicle' && s.vehicle.tier !== prevTier) {
      const spec = vehicleSpec(s);
      triggerMilestoneCelebration(
        'vehicle',
        `${spec.name} 正式交付`,
        `单趟运力跃升至 ${spec.capacity} 件 · 巷口自有车库同步扩建`,
        spec.id,
      );
      milestoneShown = skin !== 'sheet';
    } else if (cmd.type === 'build-factory') {
      triggerMilestoneCelebration(
        'factory',
        '便携电源工坊破土投产',
        '巷口西谷工业地块施工落成 · 默认托管盈利，可切自营供应链',
      );
      milestoneShown = skin !== 'sheet';
    } else {
      playChime('earn');
    }
    drawOnce();
  }
  if (!milestoneShown) {
    notify(result.message);
  }
  mapCtrl?.syncUi(true);
  sheetWb?.sync(true);
  drawerCtrl?.refresh();
  return result.ok;
}

drawerCtrl = createDrawerController(
  s,
  act,
  () => moving,
  () => {
    moving = !moving;
    document.body.classList.toggle('still', !moving);
    savePrefs();
    syncRenderLoop();
    drawOnce();
  },
  () => saveOk,
  {
    getSkin: () => skin,
    setSkin: (next) => {
      applySkin(next);
      if (next === 'sheet') {
        sheetWb?.setStatusMessage('已切换至商业数据工作台（H 切纯表 / B 返回图形视图）');
      } else {
        notify('已切换为「海湾像素游戏视图」');
      }
    },
    getScheme: () => schemePref,
    setScheme: (next) => {
      applyColorScheme(next, true);
      notify(next === 'dark' ? '已切换为深色界面' : next === 'light' ? '已切换为浅色界面' : '界面明暗已恢复跟随系统');
    },
    getSystemIsDark: () => darkSchemeMq.matches,
    getAmbience: () => ambience,
    setAmbience: (next) => {
      autoCycle = false;
      applyAmbience(next);
      drawOnce();
    },
    getAutoCycle: () => autoCycle,
    toggleAutoCycle: () => {
      autoCycle = !autoCycle;
      lastCycleSwitchMono = performance.now();
      savePrefs();
      notify(autoCycle ? '已开启自动昼夜流转（每 90 秒切换时段）' : '已锁定当前光影时段');
    },
    getShaderEnabled: () => shaderEnabled,
    toggleShader: () => {
      shaderEnabled = !shaderEnabled;
      road.setShaderEnabled(shaderEnabled);
      savePrefs();
      drawOnce();
      notify(shaderEnabled ? '已开启像素氛围光影着色器' : '已切换为轻省电无光影模式');
    },
    getLowPower: () => lowPower,
    toggleLowPower: () => {
      lowPower = !lowPower;
      savePrefs();
      syncRenderLoop();
      notify(lowPower ? '已开启低功耗底栏（15 FPS 节能）' : '已恢复标准底栏帧率（24–30 FPS）');
    },
    getMuted: () => muted,
    toggleMuted,
    onRequestResetSave: () => {
      drawerCtrl.close();
      openResetModal();
    },
    onRequestImportSave: () => {
      drawerCtrl.close();
      openImportModal();
    },
    desktop: desktop.isDesktop
      ? {
          getSnapshot: () => desktop.getSnapshot(),
          toggleClickThrough: () => {
            const cur = Boolean(desktop.getSnapshot()?.ignoreCursorEvents);
            void desktop.setIgnoreCursorEvents(!cur).then((snap) => {
              syncDesktopButtons(snap);
              if (snap) {
                notify(
                  snap.ignoreCursorEvents
                    ? '已开启鼠标穿透：按 Ctrl+Alt+T 或点击系统托盘恢复交互'
                    : '已解除鼠标穿透',
                );
              }
            });
          },
          hideToTray: () => {
            void desktop.setBossHidden(true);
          },
          realignDock: () => {
            void desktop.realignDock().then(() => notify('已按当前显示器工作区重新贴底对齐'));
          },
        }
      : undefined,
  },
);

mapCtrl = createMapController(
  s,
  act,
  () => {},
  () => drawerCtrl.open('factory'),
  openUpgradeModal,
  notify,
  assetPack,
);

sheetWb = createSheetWorkbook(el('sheetWorkbook'), s, {
  act,
  getSelectedDest: () => mapCtrl.getSelectedDest(),
  setSelectedDest: (id) => mapCtrl.setSelectedDest(id),
  getSelectedGood: () => mapCtrl.getSelectedGood(),
  setSelectedGood: (id) => mapCtrl.setSelectedGood(id),
  launchSelected: () => mapCtrl.launchSelected(),
  onExitSheet: () => applySkin('pixel-hud'),
  onToggleScheme: toggleQuickScheme,
  getSaveOk: () => saveOk,
  onRequestUpgrade: openUpgradeModal,
  onRequestResetSave: openResetModal,
});

let prevMono = performance.now();
function tick() {
  const now = Date.now();
  const mono = performance.now();
  const dt = Math.max(0, now - s.lastTickAt);
  const prevDeliveries = s.deliveries;
  const asleep = dt - (mono - prevMono) > 60_000;
  prevMono = mono;

  if (asleep) {
    const r = applyOfflineCatchUp(s, now);
    if (r.netEarned > 0) notify(`休眠补算收益 +${money(r.netEarned)}`);
  } else {
    advanceGame(s, dt);
    s.lastTickAt = Math.max(now, s.lastTickAt);
  }

  if (autoCycle && !asleep && mono - lastCycleSwitchMono >= 90_000) {
    const next = AMBIENCE_CYCLE[(AMBIENCE_CYCLE.indexOf(ambience) + 1) % AMBIENCE_CYCLE.length];
    applyAmbience(next);
  }

  // Detect booked vehicle handover completion on arrival
  if (s.vehicle.tier !== lastVehicleTier) {
    lastVehicleTier = s.vehicle.tier;
    const spec = vehicleSpec(s);
    notify(`新车交接完成：${spec.name} 已在${CITIES[s.vehicle.currentCity].name}投入运营（运力 ${spec.capacity} 件）`);
    triggerMilestoneCelebration(
      'vehicle',
      `${spec.name} 到站交接完成`,
      `已在${CITIES[s.vehicle.currentCity].name}换装投入运营（运力 ${spec.capacity} 件）`,
      spec.id,
    );
  }

  if (s.deliveries > prevDeliveries && !asleep) {
    const city = s.vehicle.lastDeliveryCity ? CITIES[s.vehicle.lastDeliveryCity].name : '';
    triggerArrivalJuice(s.vehicle.lastDeliveryNet, city);
    if (skin === 'sheet') {
      sheetWb?.setStatusMessage(`已入账 +${money(s.vehicle.lastDeliveryNet)}`);
      sheetWb?.sync(true);
    } else {
      playChime('earn');
    }
    mapCtrl.syncUi(true);
    drawerCtrl.refresh();
  }

  // Synchronize ALL views in lockstep whenever the 12s discrete market epoch ticks
  const curEpoch = marketEpoch(s.simTimeMs);
  if (curEpoch !== lastMarketEpoch) {
    lastMarketEpoch = curEpoch;
    mapCtrl.syncUi(true);
    drawerCtrl.refresh();
    if (skin === 'sheet') sheetWb?.sync(true);
  }

  if (now - lastSave > 5_000 || s.deliveries !== prevDeliveries) {
    persist();
  }

  if (!document.hidden && !desktopHidden) {
    updateHud();
    mapCtrl.syncUi(false);
  }
}

// =========================================================================
// Efficient Background-Aware rAF Render Loop (`efficient-background-processing`)
// Performance tiers:
// - Hidden / Boss-hidden / Workbench (`sheet`): 0 FPS
// - Low-power dock: ~15 FPS (66ms)
// - Dock unfocused / full unfocused: ~24 FPS (40ms)
// - Dock focused: ~30 FPS (32ms)
// - Main full window focused: ~60 FPS (15ms)
// =========================================================================
let animMs = 0;
let lastFrameMono = performance.now();
let lastDrawMono = 0;
let rafId = 0;
let roadSkipped = false;

function isRenderPaused(): boolean {
  return document.hidden || desktopHidden || skin === 'sheet';
}

function drawOnce(now = performance.now()) {
  if (isRenderPaused()) return;
  const compact = mini || narrowBarMq.matches;

  const dt = Math.min(now - lastFrameMono, 100);
  lastFrameMono = now;
  if (moving && !reduceMotionMq.matches) animMs += dt;

  const reduced = !moving || reduceMotionMq.matches;

  if (!roadSkipped) {
    road.draw(s, animMs, compact, ambience, reduced);
  }
  if (!compact || miniMapOpen) {
    mapCtrl.drawFrame(animMs, ambience, reduced);
  }
  lastDrawMono = now;
}

function targetFrameIntervalMs(compact: boolean): number {
  if (lowPower && compact) return 66; // ~15 FPS low-power dock
  if (compact) return document.hasFocus() ? 32 : 40; // ~30 FPS active dock, ~24 FPS ambient dock
  return document.hasFocus() ? 15 : 40; // ~60 FPS active main window, ~24 FPS unfocused
}

function rafLoop(now: number) {
  rafId = 0;
  const compact = mini || narrowBarMq.matches;
  if (isRenderPaused() || !moving || reduceMotionMq.matches) return;

  const minInterval = targetFrameIntervalMs(compact);
  if (now - lastDrawMono >= minInterval) {
    drawOnce(now);
  }

  const mapVisible = !compact || miniMapOpen;
  if (!roadSkipped || mapVisible) {
    rafId = requestAnimationFrame(rafLoop);
  }
}

function syncRenderLoop() {
  const compact = mini || narrowBarMq.matches;
  const mapVisible = !compact || miniMapOpen;
  const shouldRun =
    !isRenderPaused() &&
    moving &&
    !reduceMotionMq.matches &&
    (!roadSkipped || mapVisible);
  if (shouldRun && !rafId) {
    lastFrameMono = performance.now();
    rafId = requestAnimationFrame(rafLoop);
  } else if (!shouldRun && rafId) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
}

const roadWrap = el('roadCanvasWrap');
roadWrap.addEventListener('pointerenter', () => road.setHover(true));
roadWrap.addEventListener('pointerleave', () => road.setHover(false));

if ('contentVisibility' in document.documentElement.style) {
  roadWrap.addEventListener('contentvisibilityautostatechange', (e: Event) => {
    const skipped = (e as Event & { skipped?: boolean }).skipped === true;
    roadSkipped = skipped;
    if (!skipped) drawOnce();
    syncRenderLoop();
  });
} else {
  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        roadSkipped = !entry.isIntersecting;
        if (entry.isIntersecting) drawOnce();
        syncRenderLoop();
      }
    },
    { rootMargin: '200px' },
  );
  io.observe(roadWrap);
}

function setMiniMapOpen(open: boolean) {
  miniMapOpen = open;
  const compact = mini || narrowBarMq.matches;
  const shown = compact && miniMapOpen;
  document.body.classList.toggle('mini-map-open', shown);
  el('closeMiniMap').hidden = !shown;
  syncDesktopWindow(false, false);
  if (shown) {
    mapCtrl.fitViewport();
    mapCtrl.syncUi(true);
    drawOnce();
  }
  syncRenderLoop();
}

function syncDisplayMode(focusDesktop = false) {
  const compact = mini || (!desktop.isDesktop && narrowBarMq.matches);
  document.body.classList.toggle('mini', compact);
  if (!compact) {
    miniMapOpen = false;
    document.body.classList.remove('mini-map-open');
  }
  el('compactCash').hidden = !compact;
  el('compactMapBtn').hidden = !compact;
  el('compactPassBtn').hidden = !(compact && desktop.isDesktop);
  el('compactHideBtn').hidden = !(compact && desktop.isDesktop);
  el('compactExpandBtn').hidden = !compact;
  el('closeMiniMap').hidden = !(compact && miniMapOpen);
  el('compactBtn').setAttribute('aria-pressed', String(compact));
  syncDesktopWindow(false, focusDesktop);
  if (!compact) {
    requestAnimationFrame(() => {
      mapCtrl.fitViewport();
      drawOnce();
    });
  }
  drawOnce();
  syncRenderLoop();
}

// --- Bind Top Bar Controls ---
el('workbenchBtn').onclick = () => {
  applySkin('sheet');
  sheetWb?.setStatusMessage('已切换至商业数据工作台（H 切纯表 / B 返回图形视图）');
};

el('compactBtn').onclick = () => {
  mini = !mini;
  savePrefs();
  syncDisplayMode(!mini);
};

el('compactExpandBtn').onclick = () => {
  mini = false;
  savePrefs();
  syncDisplayMode(true);
};

el('compactPassBtn').onclick = () => {
  if (!desktop.isDesktop) return;
  const cur = Boolean(desktop.getSnapshot()?.ignoreCursorEvents);
  void desktop.setIgnoreCursorEvents(!cur).then((snap) => {
    syncDesktopButtons(snap);
    if (snap) {
      notify(
        snap.ignoreCursorEvents
          ? '鼠标穿透已开：按 Ctrl+Alt+T 或点击系统托盘恢复'
          : '已解除鼠标穿透',
      );
    }
  });
};

el('compactHideBtn').onclick = () => {
  if (!desktop.isDesktop) return;
  void desktop.setBossHidden(true);
};

el('compactMapBtn').onclick = () => setMiniMapOpen(!miniMapOpen);
el('closeMiniMap').onclick = () => setMiniMapOpen(false);
el('eventBtn').onclick = () => act({ type: 'follow-event' });

// Bind drawer open buttons (`data-open`)
document.querySelectorAll<HTMLButtonElement>('[data-open]').forEach((btn) => {
  btn.onclick = () => {
    drawerCtrl.open(btn.dataset.open as 'market' | 'factory' | 'book' | 'options');
  };
});

// Cross-tab color-scheme sync
window.addEventListener('storage', (e) => {
  if (e.key === schemeKey) {
    applyColorScheme(readStoredScheme(), false);
    drawerCtrl.refresh();
  }
});

// Keyboard shortcuts: 1-3 pick destination, Enter launch, B workbench toggle, H pure-table toggle, M mini-map, Esc close
window.addEventListener('keydown', (e) => {
  const drawer = el<HTMLDialogElement>('drawer');
  if (drawer.open || actionModal.open) return;
  const tag = (e.target as HTMLElement)?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;

  const k = e.key.toLowerCase();
  if (e.key === '1' || e.key === '2' || e.key === '3') {
    mapCtrl.selectCityByRank(Number(e.key) - 1);
    sheetWb?.sync(true);
  } else if (e.key === 'Enter' && (document.activeElement === document.body || document.activeElement === el('wbGridHost'))) {
    mapCtrl.launchSelected();
  } else if (k === 'b' && !e.ctrlKey && !e.metaKey && !e.altKey) {
    const targetSkin: UiSkin = skin === 'sheet' ? 'pixel-hud' : 'sheet';
    applySkin(targetSkin);
    if (targetSkin !== 'sheet') {
      notify('已恢复海湾像素视图');
    } else {
      sheetWb?.setStatusMessage('已切换至商业数据工作台（H 切纯表 / B 返回图形视图）');
    }
  } else if (k === 'h' && skin === 'sheet' && !e.ctrlKey && !e.metaKey && !e.altKey) {
    sheetWb?.toggleCharts();
  } else if (k === 'm' && skin !== 'sheet' && (mini || narrowBarMq.matches)) {
    setMiniMapOpen(!miniMapOpen);
  } else if (e.key === 'Escape') {
    if (mapCtrl.isEditingLoop()) mapCtrl.cancelLoopEdit();
    else if (miniMapOpen) setMiniMapOpen(false);
  }
});

narrowBarMq.onchange = () => syncDisplayMode(false);
reduceMotionMq.onchange = () => {
  moving = !reduceMotionMq.matches;
  document.body.classList.toggle('still', !moving);
  drawOnce();
  syncRenderLoop();
};
window.addEventListener('resize', () => {
  mapCtrl.fitViewport();
  drawOnce();
});
window.addEventListener('pagehide', () => {
  if (isResetting) return;
  tick();
  persist();
});
document.addEventListener('visibilitychange', () => {
  tick();
  persist();
  if (!document.hidden) drawOnce();
  syncRenderLoop();
});

// Desktop shell event sync (tray menu & global hotkeys Ctrl+Alt+H / T / M)
if (desktop.isDesktop) {
  desktop.subscribe({
    onSnapshot(snap) {
      const wasHidden = desktopHidden;
      desktopHidden = snap.bossHidden || !snap.visible;
      syncDesktopButtons(snap);
      if (wasHidden !== desktopHidden) {
        if (!desktopHidden) {
          tick();
          drawOnce();
        }
        syncRenderLoop();
      }
      drawerCtrl.refresh();
    },
    onAction(ev) {
      if (ev.action === 'boss-hidden') {
        desktopHidden = true;
        persist();
        syncRenderLoop();
      } else if (ev.action === 'boss-restored') {
        desktopHidden = false;
        tick();
        drawOnce();
        syncRenderLoop();
      } else if (ev.action === 'mode-dock') {
        if (skin === 'sheet') applySkin('pixel-hud');
        mini = true;
        miniMapOpen = false;
        savePrefs();
        syncDisplayMode(false);
      } else if (ev.action === 'mode-full') {
        mini = false;
        miniMapOpen = false;
        savePrefs();
        syncDisplayMode(true);
      } else if (ev.action === 'toggle-workbench') {
        const nextSkin: UiSkin = skin === 'sheet' ? 'pixel-hud' : 'sheet';
        if (nextSkin === 'sheet') mini = false;
        applySkin(nextSkin);
        syncDisplayMode(nextSkin === 'sheet');
      } else if (ev.action === 'toggle-click-through') {
        const snap = ev.snapshot ?? desktop.getSnapshot();
        syncDesktopButtons(snap);
        if (snap) {
          notify(
            snap.ignoreCursorEvents
              ? '鼠标穿透已开（Ctrl+Alt+T 或点击托盘恢复）'
              : '已恢复窗口鼠标交互',
          );
        }
      } else if (ev.action === 'realigned') {
        notify('已按当前屏幕工作区重新贴底对齐');
      }
    },
  });

  // Apply CLI startup overrides (for reproducible benchmark / hardware probe modes)
  void desktop.getStartupConfig().then((cfg) => {
    if (!cfg) {
      void desktop.refreshSnapshot().then(syncDesktopButtons);
      return;
    }
    const hasCliOverride =
      cfg.mode !== null ||
      cfg.skin !== null ||
      cfg.lowPower !== null ||
      cfg.shaderEnabled !== null ||
      cfg.bossHidden;
    if (hasCliOverride) suppressPrefSave = true;

    if (cfg.shaderEnabled !== null) {
      shaderEnabled = cfg.shaderEnabled;
      road.setShaderEnabled(shaderEnabled);
    }
    if (cfg.lowPower !== null) {
      lowPower = cfg.lowPower;
    }
    if (cfg.skin) {
      applySkin(cfg.skin);
    } else if (cfg.bossHidden && skin === 'sheet') {
      applySkin('pixel-hud');
    }
    if (cfg.bossHidden) {
      desktopHidden = true;
      syncRenderLoop();
    }
    if (cfg.mode === 'dock') {
      mini = true;
      miniMapOpen = false;
      syncDisplayMode(false);
    } else if (cfg.mode === 'dock-map') {
      mini = true;
      miniMapOpen = true;
      syncDisplayMode(false);
      setMiniMapOpen(true);
    } else if (cfg.mode === 'full') {
      mini = false;
      miniMapOpen = false;
      syncDisplayMode(false);
    }
    void desktop.refreshSnapshot().then(syncDesktopButtons);
  });
}

// Boot
applySkin(skin);
applyColorScheme(schemePref, false);
applyAmbience(ambience);
document.body.classList.toggle('still', !moving);
void assetPack.load('/assets/pack-ai').then(() => drawOnce());
syncDisplayMode(false);
tick();
mapCtrl.syncUi(true);
drawOnce();
syncRenderLoop();

if (recovered) {
  notify('旧存档损坏，已开启全新海湾存档');
} else if (receipt?.netEarned) {
  notify(`离线实业结算 +${money(receipt.netEarned)}${receipt.capped ? '（已达 12h 上限）' : ''}`);
}

let hiddenTickDiv = 0;
setInterval(() => {
  if (desktopHidden || document.hidden) {
    hiddenTickDiv = (hiddenTickDiv + 1) % 4;
    if (hiddenTickDiv !== 0) return; // 1Hz simulation tick while hidden to minimize CPU
  }
  tick();
}, 250);
setInterval(() => {
  if (!document.hidden && !desktopHidden) {
    drawerCtrl.refresh();
    if (!moving) drawOnce();
  }
}, 1000);
