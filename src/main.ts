import {
  BarChart3,
  BookOpen,
  Contrast,
  createElement,
  createIcons,
  Factory,
  Map as MapIcon,
  Maximize2,
  Minus,
  Moon,
  PanelBottom,
  Plus,
  Radio,
  Settings,
  Sun,
  Sunset,
  TrendingUp,
  Volume2,
  VolumeX,
  X,
} from 'lucide';
import { CITIES, GOODS, formatMoney as money, getRoadLink } from './core/balance';
import { dispatchCommand } from './core/commands';
import { loadGame, saveGame, type StorageLike } from './core/save';
import { advanceGame, applyOfflineCatchUp, currentVehicleProgress } from './core/simulation';
import type { Command } from './core/types';
import { createAssetPackRegistry } from './render/assetPack';
import { illustrate } from './render/emblems';
import { AMBIENCES, AMBIENCE_CYCLE, type AmbienceId } from './render/lighting';
import { roadRenderer } from './render/scene';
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
    const savedSkin: UiSkin =
      rawSkin === 'modern' || rawSkin === 'pixel-hud' || rawSkin === 'sheet'
        ? rawSkin
        : 'pixel-hud';
    return {
      mini: raw.mini === true,
      moving: !reduceMotionMq.matches && raw.moving !== false,
      ambience: savedAmb,
      autoCycle: raw.autoCycle === true,
      shaderEnabled: raw.shaderEnabled !== false,
      skin: savedSkin,
    };
  } catch {
    return {
      mini: false,
      moving: !reduceMotionMq.matches,
      ambience: 'sunlit' as AmbienceId,
      autoCycle: false,
      shaderEnabled: true,
      skin: 'pixel-hud' as UiSkin,
    };
  }
}

let { mini, moving, ambience, autoCycle, shaderEnabled, skin } = loadPrefs();
let lastGameSkin: Exclude<UiSkin, 'sheet'> = skin === 'modern' ? 'modern' : 'pixel-hud';
let schemePref: SchemePref = readStoredScheme();
let lastCycleSwitchMono = performance.now();
let miniMapOpen = false;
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
    Sun,
    Sunset,
    Moon,
    Contrast,
    BarChart3,
    Factory,
    BookOpen,
    VolumeX,
    PanelBottom,
    Settings,
    TrendingUp,
    Radio,
    Map: MapIcon,
    Maximize2,
    Plus,
    Minus,
    X,
  },
});
illustrate();

function savePrefs() {
  try {
    store.setItem(
      prefKey,
      JSON.stringify({ mini, moving, ambience, autoCycle, shaderEnabled }),
    );
    localStorage.setItem(skinKey, skin);
  } catch {
    // ignore storage quota errors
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
        : skin === 'pixel-hud'
          ? '#0F1722'
          : '#101319'
      : skin === 'sheet'
        ? '#1F6E43'
        : skin === 'pixel-hud'
          ? '#CEDCE6'
          : '#F3F5F8';
  }
  const btn = el('schemeBtn');
  btn.title = effectiveDark ? '当前深色界面（点击切浅色）' : '当前浅色界面（点击切深色）';
}

function toggleQuickScheme() {
  const renderedDark = schemePref === 'dark' || (schemePref === 'system' && darkSchemeMq.matches);
  const target: 'light' | 'dark' = renderedDark ? 'light' : 'dark';
  const sys: 'light' | 'dark' = darkSchemeMq.matches ? 'dark' : 'light';
  applyColorScheme(target === sys ? 'system' : target, true);
  notify(target === 'dark' ? '已切换为深色界面' : '已切换为浅色界面');
}

let sheetWb: SheetWorkbookApi | undefined;

function applySkin(next: UiSkin) {
  skin = next;
  if (next !== 'sheet') lastGameSkin = next;
  document.documentElement.dataset.skin = next;
  document.querySelectorAll<HTMLButtonElement>('[data-skin-pick]').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.skinPick === next));
  });

  const titleEl = el('brandTitle');
  if (next === 'sheet') {
    drawerCtrl?.close();
    document.title = '2026Q4_区域仓配调拨与毛利核算_v3.xlsx';
  } else {
    titleEl.innerHTML = '千禧<span>淘金路</span>';
    document.title = `千禧淘金路 · ${AMBIENCES[ambience].label}`;
  }

  applyColorScheme(schemePref, false);
  savePrefs();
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
  text('ambienceLabel', AMBIENCES[next].label);
  if (skin !== 'sheet') {
    document.title = `千禧淘金路 · ${AMBIENCES[next].label}`;
  }
  const btn = el('ambienceBtn');
  const icon = next === 'night' ? Moon : next === 'golden' || next === 'dusk' ? Sunset : Sun;
  const oldSvg = btn.querySelector('svg');
  const nextSvg = createElement(icon);
  nextSvg.setAttribute('aria-hidden', 'true');
  if (oldSvg) oldSvg.replaceWith(nextSvg);
  savePrefs();
}

/**
 * Roving-tabindex fallback for toolbars ONLY when native `focusgroup` is unsupported.
 * Follows modern-web-guidance `toolbar` guide verbatim.
 */
function installToolbarFallback(bar: HTMLElement) {
  if ('focusGroup' in HTMLElement.prototype) return;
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

installToolbarFallback(el('topToolbar'));
installToolbarFallback(el('mapZoomToolbar'));

function playChime(kind: 'earn' | 'depart' = 'earn') {
  if (!audio || muted || document.hidden) return;
  const notes = kind === 'depart' ? [[0, 523], [0.07, 659]] : [[0, 784], [0.08, 1046], [0.16, 1318]];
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
  }, 3000);
}

function persist() {
  if (isResetting) return;
  lastSave = Date.now();
  if (recovered) {
    saveOk = false;
    return;
  }
  saveOk = saveGame(store, s);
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
  if (v.status === 'traveling') {
    const link = getRoadLink(v.route.from, v.route.to);
    pill.textContent = v.autopilot ? '巡航在途' : '跑商在途';
    pill.classList.add('is-moving');
    text('roadRouteTitle', `${CITIES[v.route.from].name} → ${CITIES[v.route.to].name}`);
    text('roadCorridorTag', link.label);
    text('roadEta', timer(v.durationMs - v.progressMs));
    text(
      'roadCargoBadge',
      v.cargoGoodId ? `${GOODS[v.cargoGoodId].name} ×${v.cargoQuantity}（+${money(v.lockedProfit)}）` : '空车调拨',
    );
  } else if (v.status === 'arriving') {
    pill.textContent = '进站结算';
    pill.classList.remove('is-moving');
    text('roadRouteTitle', `抵达 ${CITIES[v.currentCity].name}`);
    text('roadCorridorTag', '自动卸货入账');
    text('roadEta', '已到站');
    text('roadCargoBadge', v.lastDeliveryNet > 0 ? `刚赚 +${money(v.lastDeliveryNet)}` : '空车到站');
  } else {
    pill.textContent = '停靠待命';
    pill.classList.remove('is-moving');
    text('roadRouteTitle', `停靠在 ${CITIES[v.currentCity].name}`);
    text('roadCorridorTag', CITIES[v.currentCity].district);
    text('roadEta', '等发车');
    text('roadCargoBadge', '点击地图城市选线装货');
  }

  const pct = Math.round(currentVehicleProgress(s) * 100);
  roadProgressEl.style.setProperty('--progress', `${pct}%`);
  roadProgressEl.setAttribute('aria-valuenow', String(pct));

  const tipBtn = el('eventBtn');
  tipBtn.hidden = !s.marketTip;
  if (s.marketTip) {
    text('eventHeadline', s.marketTip.title);
    tipBtn.title = `${s.marketTip.detail}（点击响应）`;
  }

  if (skin === 'sheet') {
    sheetWb?.sync(false);
  }
}

let mapCtrl!: ReturnType<typeof createMapController>;
let drawerCtrl!: ReturnType<typeof createDrawerController>;

function act(cmd: Command): boolean {
  tick();
  const result = dispatchCommand(s, cmd);
  if (result.ok) {
    persist();
    updateHud();
    if (cmd.type === 'dispatch') {
      road.triggerLoadBounce();
      playChime('depart');
      if (mini && miniMapOpen) {
        window.setTimeout(() => setMiniMapOpen(false), 700);
      }
    } else {
      playChime('earn');
    }
    drawOnce();
  }
  notify(result.message);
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
      notify(
        next === 'sheet'
          ? '已切换为「通用电子表格伪装」(按 H 切纯表静默 / 按 B 快速切回)'
          : next === 'pixel-hud'
            ? '已切换为「海湾像素游戏风」'
            : '已切换为「现代极简工具风」',
      );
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
    onResetSave: () => {
      isResetting = true;
      try {
        localStorage.removeItem('millennium-trade-road.phase-a.v2');
        localStorage.removeItem('millennium-trade-road.phase-a.v1');
      } catch {
        // ignore storage blocked
      }
      location.reload();
    },
  },
);

mapCtrl = createMapController(
  s,
  act,
  () => {},
  () => drawerCtrl.open('factory'),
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
  onExitSheet: () => applySkin(lastGameSkin),
  onToggleScheme: toggleQuickScheme,
  getSaveOk: () => saveOk,
  onResetSave: () => {
    isResetting = true;
    try {
      localStorage.removeItem('millennium-trade-road.phase-a.v2');
      localStorage.removeItem('millennium-trade-road.phase-a.v1');
    } catch {
      // ignore storage blocked
    }
    location.reload();
  },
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

  if (now - lastSave > 5_000 || s.deliveries !== prevDeliveries) {
    persist();
  }

  if (!document.hidden) {
    updateHud();
    mapCtrl.syncUi(false);
  }
}

// =========================================================================
// Efficient Background-Aware rAF Render Loop (`efficient-background-processing`)
// Pauses WebGL2/Canvas rendering when hidden or skipped by `content-visibility: auto`.
// =========================================================================
let animMs = 0;
let lastFrameMono = performance.now();
let lastDrawMono = 0;
let rafId = 0;
let roadSkipped = false;

function isStealthPaused(): boolean {
  return skin === 'sheet';
}

function drawOnce(now = performance.now()) {
  if (document.hidden || isStealthPaused()) return;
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

function rafLoop(now: number) {
  rafId = 0;
  const compact = mini || narrowBarMq.matches;
  if (document.hidden || !moving || reduceMotionMq.matches || isStealthPaused()) return;

  // 60 FPS when focused; gentle ~30 FPS throttle when unfocused to protect office-laptop battery
  const minInterval = document.hasFocus() ? 15 : 33;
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
    !document.hidden &&
    moving &&
    !reduceMotionMq.matches &&
    !isStealthPaused() &&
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

// Direct `contentvisibilityautostatechange` listener on the `content-visibility: auto` container
// with `IntersectionObserver` fallback only when unsupported.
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
  if (shown) {
    mapCtrl.fitViewport();
    mapCtrl.syncUi(true);
    drawOnce();
  }
  syncRenderLoop();
}

function syncDisplayMode() {
  const compact = mini || narrowBarMq.matches;
  document.body.classList.toggle('mini', compact);
  if (!compact) {
    miniMapOpen = false;
    document.body.classList.remove('mini-map-open');
  }
  el('compactCash').hidden = !compact;
  el('compactMapBtn').hidden = !compact;
  el('compactExpandBtn').hidden = !compact;
  el('closeMiniMap').hidden = !(compact && miniMapOpen);
  el('compactBtn').setAttribute('aria-pressed', String(compact));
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
document.querySelectorAll<HTMLButtonElement>('[data-skin-pick]').forEach((btn) => {
  btn.onclick = () => {
    const next = btn.dataset.skinPick as UiSkin;
    if (next === skin) return;
    applySkin(next);
    if (next !== 'sheet') {
      notify(next === 'pixel-hud' ? '已切换为「海湾像素游戏风」' : '已切换为「现代极简工具风」');
    }
  };
});

installToolbarFallback(el('wbRibbonTools'));
installToolbarFallback(el('wbTablist'));
installToolbarFallback(el('wbMenubar'));

el('ambienceBtn').onclick = () => {
  autoCycle = false;
  const next = AMBIENCE_CYCLE[(AMBIENCE_CYCLE.indexOf(ambience) + 1) % AMBIENCE_CYCLE.length];
  applyAmbience(next);
  notify(`场景时段切换为「${AMBIENCES[next].label}」`);
  drawOnce();
};

el('schemeBtn').onclick = toggleQuickScheme;

el('soundBtn').onclick = () => {
  muted = !muted;
  if (!muted) {
    audio ??= new AudioContext();
    void audio.resume();
    playChime('earn');
  }
  const b = el('soundBtn');
  b.setAttribute('aria-pressed', String(!muted));
  const svg = createElement(muted ? VolumeX : Volume2);
  svg.setAttribute('aria-hidden', 'true');
  b.replaceChildren(svg);
};

el('compactBtn').onclick = () => {
  mini = !mini;
  savePrefs();
  syncDisplayMode();
};

el('compactExpandBtn').onclick = () => {
  mini = false;
  savePrefs();
  syncDisplayMode();
};

el('compactMapBtn').onclick = () => setMiniMapOpen(!miniMapOpen);
el('closeMiniMap').onclick = () => setMiniMapOpen(false);
el('eventBtn').onclick = () => act({ type: 'follow-event' });

// Cross-tab color-scheme sync
window.addEventListener('storage', (e) => {
  if (e.key === schemeKey) {
    applyColorScheme(readStoredScheme(), false);
    drawerCtrl.refresh();
  }
});

// Keyboard shortcuts: 1-3 pick destination, Enter launch, B boss-sheet toggle, H pure-table stealth, M mini-map, Esc close
window.addEventListener('keydown', (e) => {
  const drawer = el<HTMLDialogElement>('drawer');
  if (drawer.open) return;
  const tag = (e.target as HTMLElement)?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;

  const k = e.key.toLowerCase();
  if (e.key === '1' || e.key === '2' || e.key === '3') {
    mapCtrl.selectCityByRank(Number(e.key) - 1);
    sheetWb?.sync(true);
  } else if (e.key === 'Enter' && (document.activeElement === document.body || document.activeElement === el('wbGridHost'))) {
    mapCtrl.launchSelected();
  } else if (k === 'b' && !e.ctrlKey && !e.metaKey && !e.altKey) {
    const targetSkin: UiSkin = skin === 'sheet' ? lastGameSkin : 'sheet';
    applySkin(targetSkin);
    if (targetSkin !== 'sheet') {
      notify('已恢复游戏界面');
    }
  } else if (k === 'm' && skin !== 'sheet' && (mini || narrowBarMq.matches)) {
    setMiniMapOpen(!miniMapOpen);
  } else if (e.key === 'Escape') {
    if (mapCtrl.isEditingLoop()) mapCtrl.cancelLoopEdit();
    else if (miniMapOpen) setMiniMapOpen(false);
  }
});

narrowBarMq.onchange = syncDisplayMode;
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

// Boot
applySkin(skin);
applyColorScheme(schemePref, false);
applyAmbience(ambience);
document.body.classList.toggle('still', !moving);
void assetPack.load('/assets/pack-ai').then(() => drawOnce());
syncDisplayMode();
tick();
mapCtrl.syncUi(true);
drawOnce();
syncRenderLoop();

if (recovered) {
  notify('旧存档损坏，已开启全新海湾存档');
} else if (receipt?.netEarned) {
  notify(`离线实业结算 +${money(receipt.netEarned)}${receipt.capped ? '（已达 12h 上限）' : ''}`);
}

setInterval(tick, 250);
setInterval(() => {
  if (!document.hidden) {
    drawerCtrl.refresh();
    if (!moving) drawOnce();
  }
}, 1000);
