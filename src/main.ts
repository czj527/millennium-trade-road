import {
  BarChart3,
  BookOpen,
  createIcons,
  EyeOff,
  Factory,
  Home,
  LineChart,
  Map as MapIcon,
  Maximize2,
  Minus,
  MinusSquare,
  MousePointerClick,
  PanelBottom,
  Plus,
  Radio,
  Rocket,
  Settings,
  Table2,
  TrendingUp,
  X,
} from 'lucide';
import {
  CITIES,
  GOODS,
  PHASE_A,
  ROCKET_STAGES,
  ROOM_SLOTS,
  formatMoney as money,
  getRoadLink,
} from './core/balance';
import { dispatchCommand } from './core/commands';
import {
  marketEpoch,
  vehicleSpec,
  vehicleUpgradeForecast,
} from './core/economy';
import { getRocketStatus, getRoomItem } from './core/phaseB';
import {
  BACKUP_SAVE_KEY,
  backupAndClearSave,
  loadGame,
  saveGame,
  type ImportSaveResult,
  type StorageLike,
} from './core/save';
import { advanceGame, applyOfflineCatchUp, currentVehicleProgress } from './core/simulation';
import type { Command, VehicleTier } from './core/types';
import {
  createDesktopBridge,
  type DesktopSnapshot,
  type DesktopWindowMode,
} from './desktop/tauriBridge';
import { createAssetPackRegistry } from './render/assetPack';
import {
  CorridorRenderer,
  type CorridorHitTarget,
  type CorridorRenderState,
  type CorridorRocketStage,
} from './render/corridorRenderer';
import { illustrate } from './render/emblems';
import { AMBIENCES, AMBIENCE_CYCLE, type AmbienceId } from './render/lighting';
import { roadRenderer, type RoadMilestoneKind } from './render/scene';
import { createMapController } from './ui/map';
import type { CameraMode, DrawerTab, PanelCtx } from './ui/panelTypes';
import { createRocketPanel } from './ui/rocketPanel';
import { createRoomPanel } from './ui/roomPanel';
import { createSavePanel } from './ui/savePanel';
import { createSheetWorkbook, type SheetWorkbookApi } from './ui/sheetWorkbook';
import { createStocksPanel } from './ui/stocksPanel';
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
import './styles/phaseB.css';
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
const desktopStartSkinKey = 'millennium-trade-road.desktopStartSkin';
const schemeKey = 'color-scheme';

function readDesktopStartSkin(): UiSkin {
  try {
    return localStorage.getItem(desktopStartSkinKey) === 'sheet' ? 'sheet' : 'pixel-hud';
  } catch {
    return 'pixel-hud';
  }
}

let desktopStartSkin: UiSkin = readDesktopStartSkin();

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
    // On Windows desktop, honor explicit `desktopStartSkin` (default `pixel-hud` 168px dock to avoid
    // cold-start focus steal, matching `index.html` boot script with zero FOUC).
    const savedSkin: UiSkin = desktop.isDesktop
      ? desktopStartSkin
      : rawSkin === 'sheet'
        ? 'sheet'
        : 'pixel-hud';
    return {
      mini: desktop.isDesktop ? (savedSkin === 'sheet' ? false : raw.mini !== false) : raw.mini === true,
      quiet: raw.quiet === true,
      camera: (raw.camera === 'corridor' ? 'corridor' : 'follow') as CameraMode,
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
      quiet: false,
      camera: 'follow' as CameraMode,
      moving: !reduceMotionMq.matches,
      ambience: 'sunlit' as AmbienceId,
      autoCycle: false,
      shaderEnabled: true,
      lowPower: false,
      skin: 'pixel-hud' as UiSkin,
    };
  }
}

let { mini, quiet, camera, moving, ambience, autoCycle, shaderEnabled, lowPower, skin } = loadPrefs();
let schemePref: SchemePref = readStoredScheme();
let lastCycleSwitchMono = performance.now();
let lastMarketEpoch = marketEpoch(s.simTimeMs);
let lastVehicleTier: VehicleTier = s.vehicle.tier;
let lastRocketPhase = s.rocket.phase;
let miniMapOpen = false;
let preSheetMini: boolean | null = null;
let tempCameraPrev: CameraMode | null = null;
let desktopBootReady = !desktop.isDesktop;
let desktopHidden = false;
let suppressPrefSave = false;
let lastDesktopModeSent: DesktopWindowMode | null = null;
let muted = true;
let lastSave = 0;
let saveOk = true;
let isResetting = false;
let displayedCash = s.cash;
let toastTimer = 0;
let miniMapAutoCloseTimer = 0;
let hotkeyWarned = false;
let audio: AudioContext | undefined;

const isCompact = () => mini || (!desktop.isDesktop && narrowBarMq.matches);

// Live WebGL2 Option A v2 Road Strip Renderer + Lazy 2D Corridor Renderer
const road = roadRenderer(el<HTMLCanvasElement>('panorama'), () => {
  if (camera === 'follow') drawOnce();
});
road.setShaderEnabled(shaderEnabled);

let corridor: CorridorRenderer | null = null;
const corridorCanvasEl = el<HTMLCanvasElement>('corridorCanvas');
const panoramaCanvasEl = el<HTMLCanvasElement>('panorama');
const corridorTooltipEl = el('corridorTooltip');
const corridorWatchChipEl = el('corridorWatchChip');

const CORRIDOR_TOOLTIPS: Record<CorridorHitTarget, string> = {
  vehicle: '车队 · 点击跟车',
  factory: '工坊 · 打开工坊',
  rocket: '发射塔 · 打开火箭',
  room: '小屋 · 打开小屋',
};

function ensureCorridor(): CorridorRenderer {
  if (!corridor) {
    corridor = new CorridorRenderer(corridorCanvasEl);
  }
  return corridor;
}

function buildCorridorState(): CorridorRenderState {
  const rStatus = getRocketStatus(s);
  const builtCount = ROCKET_STAGES.reduce((acc, st) => acc + (s.rocket.stages[st] ? 1 : 0), 0);
  const maxRoomTier = ROOM_SLOTS.reduce((max, slot) => {
    const item = getRoomItem(s.room.equipped[slot]);
    return item ? Math.max(max, item.tier) : max;
  }, 0);
  return {
    simTimeMs: s.simTimeMs,
    ambience,
    lighting: AMBIENCES[ambience],
    vehicle: {
      tier: s.vehicle.tier,
      status: s.vehicle.status,
      fromCity: s.vehicle.route.from,
      toCity: s.vehicle.route.to,
      currentCity: s.vehicle.currentCity,
      progress: currentVehicleProgress(s),
      cargoGoodId: s.vehicle.cargoGoodId,
      autopilotActive: Boolean(s.vehicle.autopilot),
    },
    factoryBuilt: s.factory.built,
    factoryProgress: s.factory.built ? Math.min(1, s.factory.progressMs / PHASE_A.factoryCycleMs) : 0,
    roomUpgradeLevel: Math.min(3, Math.max(0, maxRoomTier)),
    rocket: {
      stage: Math.min(3, builtCount) as CorridorRocketStage,
      phase: rStatus.phase,
      phaseProgress: rStatus.phaseProgress,
      launches: rStatus.launches,
    },
    reducedMotion: !moving || reduceMotionMq.matches,
    lowPower,
  };
}

createIcons({
  icons: {
    BarChart3,
    Factory,
    Rocket,
    LineChart,
    Home,
    BookOpen,
    Table2,
    PanelBottom,
    Settings,
    TrendingUp,
    Radio,
    Map: MapIcon,
    Maximize2,
    MinusSquare,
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
      JSON.stringify({ mini, quiet, camera, moving, ambience, autoCycle, shaderEnabled, lowPower }),
    );
    localStorage.setItem(skinKey, skin);
  } catch {
    // ignore storage quota errors
  }
}

function desiredDesktopMode(): DesktopWindowMode {
  if (skin === 'sheet') return 'full';
  if (!mini) return 'full';
  if (miniMapOpen || drawerCtrl?.isOpen()) return 'dock-map';
  if (quiet) return 'dock-quiet';
  return 'dock';
}

function syncDesktopWindow(force = false, focus = false) {
  if (!desktop.isDesktop || !desktopBootReady) return;
  const target = desiredDesktopMode();
  const transparent = target !== 'full';
  document.documentElement.classList.toggle('tauri-transparent', transparent);
  if (!force && target === lastDesktopModeSent) return;
  lastDesktopModeSent = target;
  // Never steal focus when transitioning into any dock surface
  const effFocus = target === 'full' ? focus : false;
  void desktop.setWindowMode(target, effFocus);
}

function syncDesktopButtons(snap: DesktopSnapshot | null) {
  const active = Boolean(snap?.ignoreCursorEvents);
  document.body.classList.toggle('pass-through', active);
  const roadPass = el('roadPassPill');
  if (roadPass) roadPass.hidden = !active;
  const quietPass = el('quietPassPill');
  if (quietPass) quietPass.hidden = !active;
  const passBtn = el('compactPassBtn');
  if (passBtn) {
    passBtn.setAttribute('aria-pressed', String(active));
    passBtn.title = active
      ? '鼠标穿透已开启（按 Ctrl+Alt+T 或点击系统托盘图标恢复）'
      : '开启鼠标穿透（Ctrl+Alt+T 或点击系统托盘恢复）';
  }
  if (snap && snap.setupWarnings.length > 0 && !hotkeyWarned) {
    hotkeyWarned = true;
    notify(`部分全局热键被占用，请使用系统托盘控制（详见设置）`);
  }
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

function applySkin(next: UiSkin, focusDesktop = next === 'sheet') {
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
  syncDesktopWindow(false, focusDesktop);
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
  if (document.hidden || desktopHidden || quiet || skin === 'sheet') return;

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
  if (document.hidden || desktopHidden || quiet || net <= 0 || skin === 'sheet') return;

  const compact = isCompact();
  const bedPos = camera === 'follow' ? road.getBedViewportPos() : null;
  const walletRect = walletPill.getBoundingClientRect();
  const targetRect = compact ? el('compactCash').getBoundingClientRect() : walletRect;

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

  const rStatus = getRocketStatus(s);
  el('rocketReadyChip').hidden = !rStatus.canLaunch;

  updateQuietStrip(rStatus);

  if (skin === 'sheet') {
    sheetWb?.sync(false);
  }
}

function updateQuietStrip(rStatus = getRocketStatus(s)) {
  const v = s.vehicle;
  text('quietCash', money(s.cash));
  if (v.status === 'traveling') {
    text(
      'quietTrip',
      `${vehicleSpec(s).name} ${CITIES[v.route.from].name}→${CITIES[v.route.to].name} · ${timer(v.durationMs - v.progressMs)}`,
    );
    text('quietRate', v.lockedProfit > 0 ? `≈${money((v.lockedProfit * 60_000) / v.durationMs)}/分` : '调拨中');
  } else if (v.status === 'arriving') {
    text('quietTrip', `抵达 ${CITIES[v.currentCity].name}`);
    text('quietRate', '结算中');
  } else {
    text('quietTrip', `停靠 · ${CITIES[v.currentCity].name}`);
    text('quietRate', v.autopilot ? '自动巡航' : '待命');
  }

  const factoryEl = el('quietFactory');
  if (s.factory.built) {
    const leftSec = Math.max(0, Math.ceil((PHASE_A.factoryCycleMs - s.factory.progressMs) / 1000));
    factoryEl.textContent = `工坊 ${leftSec}s`;
    factoryEl.hidden = false;
  } else {
    factoryEl.hidden = true;
  }

  const rocketEl = el('quietRocket');
  if (rStatus.allStagesBuilt) {
    rocketEl.hidden = false;
    if (rStatus.phase !== 'idle') {
      rocketEl.textContent =
        rStatus.phase === 'countdown'
          ? '火箭 倒计时'
          : rStatus.phase === 'launching'
            ? '火箭 上升中'
            : '火箭 回收中';
    } else if (rStatus.cooldownRemainingMs > 0) {
      rocketEl.textContent = `火箭 整备 ${timer(rStatus.cooldownRemainingMs)}`;
    } else {
      rocketEl.textContent = rStatus.canLaunch ? '火箭 就绪' : '火箭 待整备';
    }
  } else {
    rocketEl.hidden = true;
  }
}

function syncCameraUi() {
  const pill = el('camPill');
  pill.querySelectorAll<HTMLButtonElement>('[data-cam]').forEach((btn) => {
    btn.setAttribute('aria-checked', String(btn.dataset.cam === camera));
  });
  const isCorridor = camera === 'corridor';
  panoramaCanvasEl.hidden = isCorridor;
  corridorCanvasEl.hidden = !isCorridor;
  corridorTooltipEl.hidden = true;
  corridorWatchChipEl.hidden = tempCameraPrev === null || !isCorridor;
  if (!isCorridor) corridorCanvasEl.style.cursor = 'default';
}

function setCamera(next: CameraMode, temp = false) {
  if (temp) {
    if (tempCameraPrev === null && camera !== next) {
      tempCameraPrev = camera;
    }
  } else {
    tempCameraPrev = null;
  }
  const changed = camera !== next;
  camera = next;
  if (!temp && changed) savePrefs();
  if (next === 'corridor') ensureCorridor();
  syncCameraUi();
  if (!isRenderPaused()) {
    drawOnce();
  }
  syncRenderLoop();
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
      系统会在清档前自动保存一份本地备份快照（<code>${BACKUP_SAVE_KEY}</code>）以防误操作。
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

function openImportSaveModal(result: ImportSaveResult) {
  if (!result.ok || !result.state) {
    notify(result.error ?? '存档无效，无法导入');
    return;
  }
  const incoming = result.state;
  const fromLabel = result.migratedFrom ? `自 v${result.migratedFrom} 迁移至 v3` : 'Schema v3';
  const offlineLine =
    result.receipt && result.receipt.netEarned > 0
      ? `<dt>离线补算收益</dt><dd class="is-good">+${money(result.receipt.netEarned)}</dd>`
      : '';

  actionModalTitle.textContent = '确认导入并覆盖当前进度？';
  actionModalBody.innerHTML = `
    <dl class="forecast-grid">
      <dt>存档版本</dt><dd>${fromLabel}</dd>
      <dt>现金余额</dt><dd>${money(incoming.cash)}</dd>
      <dt>累计送达</dt><dd>${incoming.deliveries} 单</dd>
      <dt>火箭发射</dt><dd>${incoming.rocket.launches} 次</dd>
      ${offlineLine}
    </dl>
    <div class="forecast-callout is-warn">
      导入前将自动向 <code>${BACKUP_SAVE_KEY}</code> 写入当前进度备份（现金 ${money(s.cash)}、${s.deliveries} 单），再覆盖为导入存档。
    </div>
  `;
  actionModalForm.innerHTML = `
    <button type="submit" value="cancel" class="btn-secondary" autofocus>取消保留当前进度</button>
    <button type="submit" value="confirm" class="btn-danger">确认覆盖导入</button>
  `;
  pendingModalAction = () => {
    try {
      store.setItem(BACKUP_SAVE_KEY, JSON.stringify({ backedUpAt: Date.now(), state: s }));
    } catch {
      // ignore backup quota errors
    }
    // Mutate `s` in place so all controllers sharing the reference stay in sync
    for (const k of Object.keys(s)) {
      delete (s as unknown as Record<string, unknown>)[k];
    }
    Object.assign(s, incoming);
    lastVehicleTier = s.vehicle.tier;
    lastMarketEpoch = marketEpoch(s.simTimeMs);
    lastRocketPhase = s.rocket.phase;
    displayedCash = s.cash;
    tempCameraPrev = null;
    persist();
    drawerCtrl.close();
    updateHud();
    syncCameraUi();
    mapCtrl.syncUi(true);
    sheetWb?.sync(true);
    drawOnce();
    notify(`已导入存档（${fromLabel}）`);
  };
  if (!actionModal.open) actionModal.showModal();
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
    lastRocketPhase = s.rocket.phase;
    persist();
    updateHud();
    if (cmd.type === 'dispatch') {
      if (camera === 'follow') road.triggerLoadBounce();
      playChime('depart');
      if (mini && miniMapOpen) {
        clearTimeout(miniMapAutoCloseTimer);
        miniMapAutoCloseTimer = window.setTimeout(() => {
          miniMapAutoCloseTimer = 0;
          setMiniMapOpen(false);
        }, 700);
      }
    } else if (cmd.type === 'purchase-automation' && cmd.tier === 'shuttle') {
      triggerMilestoneCelebration(
        'co-driver',
        '第一位副驾入职上岗',
        '副驾已接过货单，自动往返巡航与调度亭同步启用',
      );
      milestoneShown = skin !== 'sheet' && !quiet;
    } else if (cmd.type === 'purchase-automation') {
      triggerMilestoneCelebration(
        'co-driver',
        cmd.tier === 'smart' ? 'L3 智能调度中心建成' : 'L2 多城环线指挥站升级',
        cmd.tier === 'smart'
          ? '海湾调度塔已升级雷达中枢，开启全网低热均衡巡航'
          : '调度站已扩容，可编排多城与自营工坊联运环线',
      );
      milestoneShown = skin !== 'sheet' && !quiet;
    } else if (cmd.type === 'buy-vehicle' && s.vehicle.tier !== prevTier) {
      const spec = vehicleSpec(s);
      triggerMilestoneCelebration(
        'vehicle',
        `${spec.name} 正式交付`,
        `单趟运力跃升至 ${spec.capacity} 件 · 巷口自有车库同步扩建`,
        spec.id,
      );
      milestoneShown = skin !== 'sheet' && !quiet;
    } else if (cmd.type === 'build-factory') {
      triggerMilestoneCelebration(
        'factory',
        '便携电源工坊破土投产',
        '巷口西谷工业地块施工落成 · 同步解锁时代二火箭与实业盘口',
      );
      milestoneShown = skin !== 'sheet' && !quiet;
    } else if (cmd.type === 'launch-rocket') {
      // User-initiated launch: temporarily switch bottom strip to Corridor Cam for the ~17s show
      if (skin !== 'sheet' && !quiet) {
        setCamera('corridor', true);
      }
      playChime('milestone');
    } else {
      playChime('earn');
    }
    drawOnce();
  }
  if (!milestoneShown) {
    notify(result.message);
  }
  if (drawerCtrl?.isOpen() && !result.ok) {
    drawerCtrl.notify(result.message);
  }
  mapCtrl?.syncUi(true);
  sheetWb?.sync(true);
  drawerCtrl?.refresh();
  return result.ok;
}

const panelCtx: PanelCtx = {
  state: s,
  act,
  compact: isCompact,
  reducedMotion: () => !moving || reduceMotionMq.matches || isRenderPaused(),
  ambience: () => ambience,
  notify,
  setCamera: (c, temp) => setCamera(c, temp),
  requestImport: openImportSaveModal,
};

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
      applySkin(next, next === 'sheet');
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
    isCompact,
    getPanelCtx: () => panelCtx,
    modules: {
      rocket: createRocketPanel(),
      stocks: createStocksPanel(),
      room: createRoomPanel(),
    },
    saveModule: createSavePanel(),
    onDrawerStateChange: (openTab) => {
      if (openTab && isCompact()) {
        if (quiet) {
          quiet = false;
          syncQuietUi();
        }
        if (miniMapOpen) {
          miniMapOpen = false;
          document.body.classList.remove('mini-map-open');
          el('closeMiniMap').hidden = true;
        }
      }
      syncDesktopWindow(false, false);
      syncRenderLoop();
    },
    onRequestResetSave: () => {
      drawerCtrl.close();
      openResetModal();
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
          getStartSkin: () => desktopStartSkin,
          setStartSkin: (next: UiSkin) => {
            desktopStartSkin = next;
            try {
              localStorage.setItem(desktopStartSkinKey, next);
            } catch {
              // ignore storage errors
            }
            notify(
              next === 'sheet'
                ? '下次桌面启动将直接打开商业工作台（全窗）'
                : '下次桌面启动将保持 168px 底栏（不抢焦点）',
            );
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
  onRequestImportSave: openImportSaveModal,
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
    if (skin === 'sheet' || quiet) {
      notify(`新车交接完成：${spec.name} 已在${CITIES[s.vehicle.currentCity].name}投入运营（运力 ${spec.capacity} 件）`);
    }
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

  // Restore camera after temporary rocket launch watch completes
  if (lastRocketPhase !== 'idle' && s.rocket.phase === 'idle' && tempCameraPrev !== null) {
    const restoreTo = tempCameraPrev;
    tempCameraPrev = null;
    setCamera(restoreTo, false);
  }
  lastRocketPhase = s.rocket.phase;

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
    if (!quiet) mapCtrl.syncUi(false);
    if (drawerCtrl.getActiveTab() === 'rocket' || s.rocket.phase !== 'idle') {
      drawerCtrl.refresh();
    }
  }
}

// =========================================================================
// Efficient Background-Aware rAF Render Loop (`efficient-background-processing`)
// Performance tiers:
// - Hidden / Boss-hidden / Quiet Strip / Workbench (`sheet`): 0 FPS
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
  return document.hidden || desktopHidden || quiet || skin === 'sheet';
}

function drawOnce(now = performance.now()) {
  if (isRenderPaused()) return;
  const compact = isCompact();

  const dt = Math.min(now - lastFrameMono, 100);
  lastFrameMono = now;
  if (moving && !reduceMotionMq.matches) animMs += dt;

  const reduced = !moving || reduceMotionMq.matches;

  // Draw ONLY the active strip renderer (never both `road` and `corridor` in parallel)
  if (!roadSkipped) {
    if (camera === 'corridor') {
      ensureCorridor().render(buildCorridorState());
    } else {
      road.draw(s, animMs, compact, ambience, reduced);
    }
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
  const compact = isCompact();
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
  const compact = isCompact();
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
roadWrap.addEventListener('pointerenter', () => {
  if (camera === 'follow') road.setHover(true);
});
roadWrap.addEventListener('pointerleave', () => {
  road.setHover(false);
  corridorTooltipEl.hidden = true;
  corridorCanvasEl.style.cursor = 'default';
});

// rAF-throttled corridor hover hit-test & click interaction
let corridorHoverRaf = 0;
let lastCorridorPointer: { x: number; y: number } | null = null;
corridorCanvasEl.addEventListener('pointermove', (e) => {
  if (camera !== 'corridor' || !corridor) return;
  const rect = corridorCanvasEl.getBoundingClientRect();
  lastCorridorPointer = { x: e.clientX - rect.left, y: e.clientY - rect.top };
  if (corridorHoverRaf) return;
  corridorHoverRaf = requestAnimationFrame(() => {
    corridorHoverRaf = 0;
    if (!lastCorridorPointer || !corridor || camera !== 'corridor') return;
    const hit = corridor.hitTest(lastCorridorPointer.x, lastCorridorPointer.y);
    if (hit.target) {
      corridorCanvasEl.style.cursor = 'pointer';
      corridorTooltipEl.textContent = CORRIDOR_TOOLTIPS[hit.target];
      corridorTooltipEl.style.left = `${lastCorridorPointer.x}px`;
      corridorTooltipEl.style.top = `${Math.max(24, lastCorridorPointer.y - 10)}px`;
      corridorTooltipEl.hidden = false;
    } else {
      corridorCanvasEl.style.cursor = 'default';
      corridorTooltipEl.hidden = true;
    }
  });
});
corridorCanvasEl.addEventListener('pointerleave', () => {
  lastCorridorPointer = null;
  corridorTooltipEl.hidden = true;
  corridorCanvasEl.style.cursor = 'default';
});
corridorCanvasEl.addEventListener('click', (e) => {
  if (camera !== 'corridor' || !corridor) return;
  const rect = corridorCanvasEl.getBoundingClientRect();
  const hit = corridor.hitTest(e.clientX - rect.left, e.clientY - rect.top);
  if (hit.target === 'vehicle') {
    setCamera('follow', false);
  } else if (hit.target === 'factory') {
    drawerCtrl.open('factory');
  } else if (hit.target === 'rocket') {
    drawerCtrl.open('rocket');
  } else if (hit.target === 'room') {
    drawerCtrl.open('room');
  }
});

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

function syncQuietUi() {
  const showQuiet = isCompact() && quiet;
  document.body.classList.toggle('quiet', showQuiet);
  el('quietStrip').hidden = !showQuiet;
}

function setQuiet(next: boolean) {
  if (next && !isCompact()) {
    mini = true;
  }
  quiet = next && isCompact();
  if (quiet) {
    miniMapOpen = false;
    drawerCtrl.close();
    document.body.classList.remove('mini-map-open');
    el('closeMiniMap').hidden = true;
  }
  syncQuietUi();
  savePrefs();
  updateQuietStrip();
  syncDesktopWindow(false, false);
  if (!quiet) drawOnce();
  syncRenderLoop();
}

function setMiniMapOpen(open: boolean) {
  if (miniMapAutoCloseTimer) {
    clearTimeout(miniMapAutoCloseTimer);
    miniMapAutoCloseTimer = 0;
  }
  if (open && isCompact()) {
    if (quiet) {
      quiet = false;
      syncQuietUi();
    }
    if (drawerCtrl.isOpen()) {
      drawerCtrl.close();
    }
  }
  miniMapOpen = open;
  const compact = isCompact();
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
  const compact = isCompact();
  document.body.classList.toggle('mini', compact);
  if (!compact) {
    miniMapOpen = false;
    quiet = false;
    document.body.classList.remove('mini-map-open');
  }
  syncQuietUi();
  if (compact && quiet) updateQuietStrip();
  el('compactCash').hidden = !compact;
  el('compactMapBtn').hidden = !compact;
  el('compactIndustryBtn').hidden = !compact;
  el('compactStocksBtn').hidden = !compact;
  el('compactRoomBtn').hidden = !compact;
  el('compactSheetBtn').hidden = !compact;
  el('compactSysSep').hidden = !compact;
  el('compactQuietBtn').hidden = !compact;
  el('compactPassBtn').hidden = !(compact && desktop.isDesktop);
  el('compactHideBtn').hidden = !(compact && desktop.isDesktop);
  el('compactExpandBtn').hidden = !compact;
  el('closeMiniMap').hidden = !(compact && miniMapOpen);
  el('compactBtn').setAttribute('aria-pressed', String(compact));
  drawerCtrl.reSyncPresentation();
  syncCameraUi();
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

// --- Bind Top Bar & Dock Controls ---
el('workbenchBtn').onclick = () => {
  applySkin('sheet', true);
  sheetWb?.setStatusMessage('已切换至商业数据工作台（H 切纯表 / B 返回图形视图）');
};

el('compactBtn').onclick = () => {
  mini = !mini;
  savePrefs();
  syncDisplayMode(!mini);
};

el('compactExpandBtn').onclick = () => {
  mini = false;
  quiet = false;
  savePrefs();
  syncDisplayMode(true);
};

el('compactQuietBtn').onclick = () => setQuiet(true);
el('quietRestoreBtn').onclick = () => setQuiet(false);
el('quietStrip').addEventListener('dblclick', () => setQuiet(false));

el('compactIndustryBtn').onclick = () => {
  drawerCtrl.open(s.factory.built ? 'rocket' : 'factory');
};
el('compactStocksBtn').onclick = () => drawerCtrl.open('stocks');
el('compactRoomBtn').onclick = () => drawerCtrl.open('room');
el('compactSheetBtn').onclick = () => {
  preSheetMini = mini;
  mini = false;
  quiet = false;
  miniMapOpen = false;
  applySkin('sheet', true);
  syncDisplayMode(true);
  sheetWb?.setStatusMessage('已切换至商业数据工作台（H 切纯表 / B 返回图形视图）');
};
el('rocketReadyChip').onclick = () => drawerCtrl.open('rocket');

el('camPill').querySelectorAll<HTMLButtonElement>('[data-cam]').forEach((btn) => {
  btn.onclick = () => setCamera(btn.dataset.cam as CameraMode, false);
});
corridorWatchChipEl.onclick = () => {
  tempCameraPrev = null;
  savePrefs();
  syncCameraUi();
  notify('已保持走廊全景视角');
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
    drawerCtrl.open(btn.dataset.open as DrawerTab);
  };
});

// Cross-tab color-scheme sync
window.addEventListener('storage', (e) => {
  if (e.key === schemeKey) {
    applyColorScheme(readStoredScheme(), false);
    drawerCtrl.refresh();
  }
});

// Keyboard shortcuts: 1-3 pick destination, Enter launch, B workbench toggle, H pure-table toggle, M mini-map, V camera, Q quiet strip, Esc close
window.addEventListener('keydown', (e) => {
  const drawer = el<HTMLDialogElement>('drawer');
  if (drawer.open || actionModal.open) return;
  const tag = (e.target as HTMLElement)?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;

  const k = e.key.toLowerCase();
  const noMod = !e.ctrlKey && !e.metaKey && !e.altKey;
  const activeEl = document.activeElement as HTMLElement | null;
  if ((e.key === '1' || e.key === '2' || e.key === '3') && noMod) {
    mapCtrl.selectCityByRank(Number(e.key) - 1);
    sheetWb?.sync(true);
  } else if (
    e.key === 'Enter' &&
    noMod &&
    (activeEl === document.body ||
      activeEl === el('wbGridHost') ||
      Boolean(activeEl?.matches('[data-pick-dest], [data-pick-good], [data-map-city]')))
  ) {
    e.preventDefault();
    mapCtrl.launchSelected();
  } else if (k === 'b' && noMod) {
    const targetSkin: UiSkin = skin === 'sheet' ? 'pixel-hud' : 'sheet';
    applySkin(targetSkin, targetSkin === 'sheet');
    if (targetSkin !== 'sheet') {
      notify('已恢复海湾像素视图');
    } else {
      sheetWb?.setStatusMessage('已切换至商业数据工作台（H 切纯表 / B 返回图形视图）');
    }
  } else if (k === 'h' && skin === 'sheet' && noMod) {
    sheetWb?.toggleCharts();
  } else if (k === 'v' && skin !== 'sheet' && !quiet && noMod) {
    setCamera(camera === 'follow' ? 'corridor' : 'follow', false);
  } else if (k === 'q' && skin !== 'sheet' && isCompact() && noMod) {
    setQuiet(!quiet);
  } else if (k === 'm' && skin !== 'sheet' && isCompact() && noMod) {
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
  drawerCtrl.refresh();
});

// Desktop shell event sync (tray menu & global hotkeys Ctrl+Alt+H / T / D)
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
        drawerCtrl.refresh();
      } else if (ev.action === 'boss-restored') {
        desktopHidden = false;
        tick();
        drawOnce();
        syncRenderLoop();
        drawerCtrl.refresh();
      } else if (ev.action === 'mode-quiet') {
        if (skin === 'sheet') applySkin('pixel-hud', false);
        mini = true;
        quiet = true;
        miniMapOpen = false;
        drawerCtrl.close();
        savePrefs();
        syncDisplayMode(false);
      } else if (ev.action === 'mode-dock') {
        if (skin === 'sheet') applySkin('pixel-hud', false);
        mini = true;
        quiet = false;
        miniMapOpen = false;
        drawerCtrl.close();
        savePrefs();
        syncDisplayMode(false);
      } else if (ev.action === 'mode-full') {
        mini = false;
        quiet = false;
        miniMapOpen = false;
        savePrefs();
        syncDisplayMode(true);
      } else if (ev.action === 'toggle-workbench') {
        const nextSkin: UiSkin = skin === 'sheet' ? 'pixel-hud' : 'sheet';
        if (nextSkin === 'sheet') {
          preSheetMini = mini;
          mini = false;
          quiet = false;
        } else if (preSheetMini !== null) {
          mini = preSheetMini;
          preSheetMini = null;
        }
        applySkin(nextSkin, nextSkin === 'sheet');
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

  // Apply CLI startup overrides BEFORE first desktop IPC mode sync (prevents boot race & focus steal)
  void desktop.getStartupConfig().then((cfg) => {
    desktopBootReady = true;
    if (!cfg) {
      syncDisplayMode(false);
      void desktop.refreshSnapshot().then(syncDesktopButtons);
      return;
    }
    const hasCliOverride =
      cfg.mode !== null ||
      cfg.skin !== null ||
      cfg.camera !== null ||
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
    if (cfg.camera === 'follow' || cfg.camera === 'corridor') {
      camera = cfg.camera;
      if (camera === 'corridor') ensureCorridor();
    }
    if (cfg.skin) {
      applySkin(cfg.skin, false);
    } else if (
      (cfg.bossHidden || cfg.mode === 'dock' || cfg.mode === 'dock-quiet' || cfg.mode === 'dock-map') &&
      skin === 'sheet'
    ) {
      applySkin('pixel-hud', false);
    }
    if (cfg.bossHidden) {
      desktopHidden = true;
      syncRenderLoop();
    }
    if (cfg.mode === 'dock-quiet') {
      mini = true;
      quiet = true;
      miniMapOpen = false;
    } else if (cfg.mode === 'dock') {
      mini = true;
      quiet = false;
      miniMapOpen = false;
    } else if (cfg.mode === 'dock-map') {
      mini = true;
      quiet = false;
      miniMapOpen = true;
    } else if (cfg.mode === 'full') {
      mini = false;
      quiet = false;
      miniMapOpen = false;
    }
    syncDisplayMode(false);
    if (miniMapOpen) setMiniMapOpen(true);
    void desktop.refreshSnapshot().then(syncDesktopButtons);
  });
}

// Boot
applySkin(skin, false);
applyColorScheme(schemePref, false);
applyAmbience(ambience);
document.body.classList.toggle('still', !moving);
if (camera === 'corridor') ensureCorridor();
syncCameraUi();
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
