import './lab.css';
import { OptionARenderer } from './rendererA';

const shell = document.getElementById('labShell') as HTMLDivElement;
const mockDesktop = document.getElementById('mockDesktop') as HTMLElement;
const mockTaskbar = document.getElementById('mockTaskbar') as HTMLElement;
const toolbar = document.getElementById('labToolbar') as HTMLDivElement;

const frameA = document.getElementById('frameA') as HTMLDivElement;
const canvasA = document.getElementById('canvasA') as HTMLCanvasElement;
const hudBadgeEl = document.getElementById('hudBadge') as HTMLSpanElement;
const fpsAEl = document.getElementById('fpsA') as HTMLDivElement;

const viewShowcaseBtn = document.getElementById('viewShowcaseBtn') as HTMLButtonElement;
const viewDockBtn = document.getElementById('viewDockBtn') as HTMLButtonElement;
const shaderBtn = document.getElementById('shaderBtn') as HTMLButtonElement;
const autoCycleBtn = document.getElementById('autoCycleBtn') as HTMLButtonElement;

const todSlider = document.getElementById('todSlider') as HTMLInputElement;
const todReadout = document.getElementById('todReadout') as HTMLOutputElement;
const bloomSlider = document.getElementById('bloomSlider') as HTMLInputElement;
const bloomReadout = document.getElementById('bloomReadout') as HTMLOutputElement;
const speedSlider = document.getElementById('speedSlider') as HTMLInputElement;
const speedReadout = document.getElementById('speedReadout') as HTMLOutputElement;

const presetBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-tod]'));

// Roving-tabindex fallback ONLY when native focusgroup is unsupported (modern-web-guidance `toolbar`)
if (!('focusGroup' in HTMLElement.prototype)) {
  const items = Array.from(toolbar.querySelectorAll<HTMLButtonElement>('button'));
  items.forEach((b, i) => {
    b.tabIndex = i === 0 ? 0 : -1;
  });
  toolbar.addEventListener('focusin', (e) => {
    const target = e.target as HTMLButtonElement | null;
    if (target && items.includes(target)) {
      items.forEach((b) => {
        b.tabIndex = b === target ? 0 : -1;
      });
    }
  });
  toolbar.addEventListener('keydown', (e) => {
    const current = document.activeElement as HTMLButtonElement | null;
    const idx = current ? items.indexOf(current) : -1;
    if (idx < 0) return;
    const rtl = getComputedStyle(toolbar).direction === 'rtl';
    let nextIdx = -1;
    if (e.key === 'ArrowRight') nextIdx = (idx + (rtl ? -1 : 1) + items.length) % items.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx + (rtl ? 1 : -1) + items.length) % items.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = items.length - 1;
    if (nextIdx >= 0) {
      e.preventDefault();
      items[nextIdx].focus();
    }
  });
}

const state = {
  timeOfDay: 0.18,
  dockMode: false,
  shaderEnabled: true,
  autoCycle: false,
  bloomStrength: 0.32,
  cruiseSpeed: 1.0,
};

function describeTimeOfDay(t: number): { short: string; title: string; full: string } {
  const n = ((t % 1) + 1) % 1;
  if (n < 0.36) return { short: '晴昼', title: '晴昼海湾', full: '10:30 晴昼海湾' };
  if (n < 0.56) return { short: '落日', title: '落日熔金', full: '17:45 落日熔金' };
  if (n < 0.74) return { short: '暮色', title: '暮色蓝调', full: '19:20 暮色蓝调' };
  return { short: '星夜', title: '星夜霓虹', full: '22:30 星夜霓虹' };
}

/** Syncs --attr-min, --attr-max, --control-value for cross-browser slider fill fallback (`slider`). */
function syncSlider(el: HTMLInputElement): void {
  el.style.setProperty('--attr-min', el.min || '0');
  el.style.setProperty('--attr-max', el.max || '100');
  el.style.setProperty('--control-value', el.value);
}

function updateTodUI(): void {
  todSlider.value = state.timeOfDay.toFixed(3);
  syncSlider(todSlider);
  const desc = describeTimeOfDay(state.timeOfDay);
  todReadout.textContent = desc.short;
  hudBadgeEl.textContent = `${desc.title} · 像素商路`;
  todSlider.setAttribute('aria-valuetext', desc.full);

  for (const btn of presetBtns) {
    const pv = Number(btn.dataset.tod);
    btn.setAttribute('aria-pressed', Math.abs(pv - state.timeOfDay) < 0.08 ? 'true' : 'false');
  }
}

function applyDockUI(): void {
  shell.dataset.dock = state.dockMode ? 'true' : 'false';
  viewShowcaseBtn.setAttribute('aria-pressed', state.dockMode ? 'false' : 'true');
  viewDockBtn.setAttribute('aria-pressed', state.dockMode ? 'true' : 'false');
  mockDesktop.hidden = !state.dockMode;
  mockTaskbar.hidden = !state.dockMode;
}

// URL query parameters (?tod=0.88&dock=1&shader=0&speed=1) for reproducible inspection
const params = new URLSearchParams(window.location.search);
if (params.has('tod')) {
  const v = Number(params.get('tod'));
  if (!Number.isNaN(v)) state.timeOfDay = Math.max(0, Math.min(1, v));
}
if (params.get('dock') === '1') {
  state.dockMode = true;
}
if (params.get('shader') === '0') {
  state.shaderEnabled = false;
  shaderBtn.setAttribute('aria-pressed', 'false');
}
if (params.has('speed')) {
  const v = Number(params.get('speed'));
  if (!Number.isNaN(v)) {
    state.cruiseSpeed = Math.max(0, Math.min(2, v));
    speedSlider.value = state.cruiseSpeed.toFixed(1);
    speedReadout.textContent = `${state.cruiseSpeed.toFixed(1)}×`;
  }
}

viewShowcaseBtn.addEventListener('click', () => {
  state.dockMode = false;
  applyDockUI();
});

viewDockBtn.addEventListener('click', () => {
  state.dockMode = true;
  applyDockUI();
});

// Keep toggle button label constant per `toolbar` guidance; convey state via aria-pressed
shaderBtn.addEventListener('click', () => {
  state.shaderEnabled = !state.shaderEnabled;
  shaderBtn.setAttribute('aria-pressed', state.shaderEnabled ? 'true' : 'false');
});

autoCycleBtn.addEventListener('click', () => {
  state.autoCycle = !state.autoCycle;
  autoCycleBtn.setAttribute('aria-pressed', state.autoCycle ? 'true' : 'false');
});

for (const btn of presetBtns) {
  btn.addEventListener('click', () => {
    state.autoCycle = false;
    autoCycleBtn.setAttribute('aria-pressed', 'false');
    state.timeOfDay = Number(btn.dataset.tod);
    updateTodUI();
  });
}

todSlider.addEventListener('input', () => {
  state.autoCycle = false;
  autoCycleBtn.setAttribute('aria-pressed', 'false');
  state.timeOfDay = Number(todSlider.value);
  updateTodUI();
});

bloomSlider.addEventListener('input', () => {
  state.bloomStrength = Number(bloomSlider.value);
  syncSlider(bloomSlider);
  bloomReadout.textContent = state.bloomStrength.toFixed(2);
  bloomSlider.setAttribute('aria-valuetext', `${Math.round(state.bloomStrength * 100)}%`);
});

speedSlider.addEventListener('input', () => {
  state.cruiseSpeed = Number(speedSlider.value);
  syncSlider(speedSlider);
  speedReadout.textContent = `${state.cruiseSpeed.toFixed(1)}×`;
  speedSlider.setAttribute('aria-valuetext', `${state.cruiseSpeed.toFixed(1)} 倍速`);
});

applyDockUI();
updateTodUI();
syncSlider(bloomSlider);
syncSlider(speedSlider);

const rendererA = new OptionARenderer(canvasA);
rendererA.load().catch((err) => {
  console.error('Option A load failed:', err);
  fpsAEl.textContent = '加载失败';
});

// Efficient background processing: pause WebGL rAF when off-screen or tab hidden
let rafId: number | null = null;
let viewportSkipped = false;
let lastTs = performance.now();
let fpsFrames = 0;
let fpsAccum = 0;

function startLoop(): void {
  if (rafId !== null || viewportSkipped || document.hidden) return;
  lastTs = performance.now();
  rafId = requestAnimationFrame(tick);
}

function stopLoop(): void {
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
}

function tick(now: number): void {
  rafId = null;
  if (viewportSkipped || document.hidden) return;

  const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
  lastTs = now;

  if (state.autoCycle) {
    state.timeOfDay = (state.timeOfDay + dt * 0.055) % 1;
    updateTodUI();
  }

  rendererA.render(dt, {
    timeOfDay: state.timeOfDay,
    dockMode: state.dockMode,
    shaderEnabled: state.shaderEnabled,
    bloomStrength: state.bloomStrength,
    cruiseSpeed: state.cruiseSpeed,
  });

  fpsFrames++;
  fpsAccum += dt;
  if (fpsAccum >= 0.5) {
    const fps = Math.round(fpsFrames / fpsAccum);
    fpsAEl.textContent = `${fps} FPS`;
    fpsFrames = 0;
    fpsAccum = 0;
  }

  rafId = requestAnimationFrame(tick);
}

if ('contentVisibility' in document.documentElement.style) {
  frameA.addEventListener('contentvisibilityautostatechange', (event) => {
    const ev = event as Event & { skipped?: boolean };
    viewportSkipped = Boolean(ev.skipped);
    if (viewportSkipped) stopLoop();
    else startLoop();
  });
} else {
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        viewportSkipped = !entry.isIntersecting;
        if (viewportSkipped) stopLoop();
        else startLoop();
      }
    },
    { rootMargin: '200px' }
  );
  observer.observe(frameA);
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopLoop();
  else startLoop();
});

startLoop();

window.addEventListener('beforeunload', () => {
  stopLoop();
  rendererA.dispose();
});
