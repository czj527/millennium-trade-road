/**
 * Type-safe bridge to the Tauri 2 Windows desktop shell (`window.__TAURI__`).
 * Zero runtime dependency on `@tauri-apps/api` so Web builds remain completely unaffected.
 */

export type DesktopWindowMode = 'dock-quiet' | 'dock' | 'dock-map' | 'full';

export interface DesktopPixelPoint {
  x: number;
  y: number;
}

export interface DesktopPixelSize {
  width: number;
  height: number;
}

export interface DesktopLogicalDimensions {
  width: number;
  height: number;
}

export interface DesktopPixelRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DesktopMonitorInfo {
  name: string | null;
  position: DesktopPixelPoint;
  size: DesktopPixelSize;
  workArea: DesktopPixelRect;
  scaleFactor: number;
}

export interface DesktopWindowBounds {
  outerPosition: DesktopPixelPoint;
  innerPosition: DesktopPixelPoint;
  outerSize: DesktopPixelSize;
  innerSize: DesktopPixelSize;
  logicalOuterSize: DesktopLogicalDimensions;
  logicalInnerSize: DesktopLogicalDimensions;
  scaleFactor: number;
}

export interface DesktopSnapshot {
  capturedAtUnixMs: number;
  windowLabel: string;
  windowMode: DesktopWindowMode;
  barHeightLogicalPx: number;
  focused: boolean;
  visible: boolean;
  bossHidden: boolean;
  ignoreCursorEvents: boolean;
  clickThroughScope: string;
  clickThroughRecovery: string;
  localHitRegionTesting: string;
  trayReady: boolean;
  hotkeysRegistered: string[];
  bounds: DesktopWindowBounds;
  currentMonitor: DesktopMonitorInfo | null;
  primaryMonitor: DesktopMonitorInfo | null;
  availableMonitors: DesktopMonitorInfo[];
  focusGainedEvents: number;
  focusLostEvents: number;
  lastFocusChangeUnixMs: number | null;
  setupWarnings: string[];
}

export interface DesktopActionEvent {
  action:
    | 'mode-quiet'
    | 'mode-dock'
    | 'mode-full'
    | 'toggle-workbench'
    | 'toggle-click-through'
    | 'boss-hidden'
    | 'boss-restored'
    | 'realigned';
  snapshot?: DesktopSnapshot;
}

export interface DesktopStartupConfig {
  mode: DesktopWindowMode | null;
  skin: 'pixel-hud' | 'sheet' | null;
  camera: 'follow' | 'corridor' | null;
  lowPower: boolean | null;
  shaderEnabled: boolean | null;
  bossHidden: boolean;
}

interface TauriGlobal {
  core?: {
    invoke: <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
  };
  event?: {
    listen: <T = unknown>(
      event: string,
      handler: (event: { payload: T }) => void,
    ) => Promise<() => void>;
  };
}

function getTauri(): TauriGlobal | null {
  const g = (window as unknown as { __TAURI__?: TauriGlobal }).__TAURI__;
  if (!g?.core?.invoke) return null;
  return g;
}

export function isTauriDesktop(): boolean {
  return getTauri() !== null;
}

export interface DesktopBridge {
  readonly isDesktop: boolean;
  getSnapshot(): DesktopSnapshot | null;
  refreshSnapshot(): Promise<DesktopSnapshot | null>;
  getStartupConfig(): Promise<DesktopStartupConfig | null>;
  setWindowMode(mode: DesktopWindowMode, focus?: boolean): Promise<DesktopSnapshot | null>;
  setIgnoreCursorEvents(ignore: boolean): Promise<DesktopSnapshot | null>;
  setBossHidden(hidden: boolean): Promise<DesktopSnapshot | null>;
  realignDock(): Promise<DesktopSnapshot | null>;
  subscribe(handlers: {
    onSnapshot?: (snapshot: DesktopSnapshot) => void;
    onAction?: (event: DesktopActionEvent) => void;
  }): () => void;
}

export function createDesktopBridge(): DesktopBridge {
  const tauri = getTauri();
  if (!tauri?.core?.invoke) {
    return {
      isDesktop: false,
      getSnapshot: () => null,
      refreshSnapshot: async () => null,
      getStartupConfig: async () => null,
      setWindowMode: async () => null,
      setIgnoreCursorEvents: async () => null,
      setBossHidden: async () => null,
      realignDock: async () => null,
      subscribe: () => () => {},
    };
  }

  let latest: DesktopSnapshot | null = null;
  const snapshotListeners = new Set<(s: DesktopSnapshot) => void>();
  const actionListeners = new Set<(e: DesktopActionEvent) => void>();

  const updateSnapshot = (snap: DesktopSnapshot) => {
    latest = snap;
    snapshotListeners.forEach((fn) => fn(snap));
  };

  if (tauri.event?.listen) {
    void tauri.event.listen<DesktopSnapshot>('probe-state', (ev) => {
      if (ev.payload) updateSnapshot(ev.payload);
    });
    void tauri.event.listen<DesktopActionEvent>('desktop-action', (ev) => {
      if (!ev.payload) return;
      if (ev.payload.snapshot) updateSnapshot(ev.payload.snapshot);
      actionListeners.forEach((fn) => fn(ev.payload));
    });
  }

  const invokeSafe = async <T>(cmd: string, args?: Record<string, unknown>): Promise<T | null> => {
    try {
      return await tauri.core!.invoke<T>(cmd, args);
    } catch (err) {
      console.warn(`[desktop] invoke ${cmd} failed:`, err);
      return null;
    }
  };

  return {
    isDesktop: true,
    getSnapshot: () => latest,
    async refreshSnapshot() {
      const snap = await invokeSafe<DesktopSnapshot>('get_probe_snapshot');
      if (snap) updateSnapshot(snap);
      return snap;
    },
    async getStartupConfig() {
      return invokeSafe<DesktopStartupConfig>('get_startup_config');
    },
    async setWindowMode(mode, focus = false) {
      const snap = await invokeSafe<DesktopSnapshot>('set_window_mode', { mode, focus });
      if (snap) updateSnapshot(snap);
      return snap;
    },
    async setIgnoreCursorEvents(ignore) {
      const snap = await invokeSafe<DesktopSnapshot>('set_ignore_cursor_events', { ignore });
      if (snap) updateSnapshot(snap);
      return snap;
    },
    async setBossHidden(hidden) {
      const snap = await invokeSafe<DesktopSnapshot>('set_boss_hidden', { hidden });
      if (snap) updateSnapshot(snap);
      return snap;
    },
    async realignDock() {
      const snap = await invokeSafe<DesktopSnapshot>('realign_dock');
      if (snap) updateSnapshot(snap);
      return snap;
    },
    subscribe(handlers) {
      if (handlers.onSnapshot) snapshotListeners.add(handlers.onSnapshot);
      if (handlers.onAction) actionListeners.add(handlers.onAction);
      return () => {
        if (handlers.onSnapshot) snapshotListeners.delete(handlers.onSnapshot);
        if (handlers.onAction) actionListeners.delete(handlers.onAction);
      };
    },
  };
}
