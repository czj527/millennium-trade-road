/**
 * Phase B 2D Side-View Cross-Section Personal Room & Wardrobe Pixel Renderer.
 *
 * Strictly 2D side-view architectural diorama (NOT top-down, NOT isometric),
 * sharing exact hero '阿淘' proportions (20x30 LP), 4-tone shading rules, and
 * daylight/afternoon/dusk/night palettes from `src/render/lighting.ts` and
 * `docs/phase-a/v2-redesign-spec.md`.
 *
 * Logical canvas: 224x112 LP (14x7 grid of 16px tiles), integer-scaled with
 * `imageSmoothingEnabled = false` for razor-sharp pixel edges at any DPI.
 */

import {
  AMBIENCES,
  rgb,
  type AmbienceId,
  type AmbienceProfile,
  type RGB,
} from './lighting';
import { brush, dice, disk, type Ctx } from './sky';

export const ROOM_LOGICAL_W = 224;
export const ROOM_LOGICAL_H = 112;

export const ROOM_INTERIOR = {
  left: 6,
  right: 218,
  top: 8,
  floorY: 94,
  baseboardH: 5,
} as const;

export type RoomSlot = 'outfit' | 'desk' | 'wall' | 'display' | 'decor';
export type RoomTier = 0 | 1 | 2 | 3;
export type RoomHitTarget = 'hero' | 'desk' | 'display' | 'decor' | 'window';
export type HeroAction = 'idle' | 'coffee' | 'type' | 'window' | 'wave';

export interface RoomEquipped {
  outfit: string;
  desk: string;
  wall: string;
  display: string;
  decor: string;
}

export interface RoomMilestones {
  vehicleTier: 'trike' | 'microvan' | 'box-truck';
  factoryBuilt: boolean;
  rocketLaunches: number;
  lifetimeNet: number;
}

export interface RoomRenderState {
  simTimeMs: number;
  /** Ambience ID or blended AmbienceProfile compatible with `src/render/lighting.ts`. */
  ambience: AmbienceId | AmbienceProfile;
  equipped: RoomEquipped;
  milestones: RoomMilestones;
  reducedMotion: boolean;
}

export interface RoomResolvedTiers {
  outfit: RoomTier;
  desk: RoomTier;
  wall: RoomTier;
  display: RoomTier;
  decor: RoomTier;
}

export interface RoomSlotSpec {
  id: string;
  tier: RoomTier;
  label: string;
}

/**
 * Canonical room/wardrobe item IDs and tiers (0..3) per slot.
 * Unknown IDs passed by UI/core safely fall back to tier 0 (or match aliases).
 */
export const ROOM_SLOT_TIERS: Record<RoomSlot, readonly RoomSlotSpec[]> = {
  outfit: [
    { id: 'outfit-cap-work', tier: 0, label: '蓝帽工装' },
    { id: 'outfit-blazer', tier: 1, label: '都市西装' },
    { id: 'outfit-founder', tier: 2, label: '科技连帽' },
    { id: 'outfit-flight', tier: 3, label: '航天夹克' },
  ],
  desk: [
    { id: 'desk-folding', tier: 0, label: '折叠营地桌' },
    { id: 'desk-dual', tier: 1, label: '双屏交易桌' },
    { id: 'desk-walnut', tier: 2, label: '胡桃指挥台' },
    { id: 'desk-holo', tier: 3, label: '星穹任务台' },
  ],
  wall: [
    { id: 'wall-plaster', tier: 0, label: '城中村灰墙' },
    { id: 'wall-wood', tier: 1, label: '暖木护墙板' },
    { id: 'wall-loft', tier: 2, label: '湾景砖墙阁楼' },
    { id: 'wall-suite', tier: 3, label: '行政全景套房' },
  ],
  display: [
    { id: 'display-box', tier: 0, label: '搬家纸箱' },
    { id: 'display-shelf', tier: 1, label: '原木展示架' },
    { id: 'display-cabinet', tier: 2, label: '玻璃灯柜' },
    { id: 'display-museum', tier: 3, label: '典藏展台' },
  ],
  decor: [
    { id: 'decor-cactus', tier: 0, label: '小盆仙人掌' },
    { id: 'decor-monstera', tier: 1, label: '落地灯与龟背竹' },
    { id: 'decor-espresso', tier: 2, label: '意式咖啡角' },
    { id: 'decor-aquarium', tier: 3, label: '微缩水族箱' },
  ],
};

export interface WindowLightingState {
  ambienceId: AmbienceId;
  interiorLampOn: boolean;
  interiorLampStrength: number;
  exteriorGlowAlpha: number;
  starsVisible: boolean;
  isMoon: boolean;
  skyTopCss: string;
  skyMidCss: string;
  skyHorizonCss: string;
  coolWashAlpha: number;
}

export interface RoomViewportLayout {
  cssW: number;
  cssH: number;
  dpr: number;
  physW: number;
  physH: number;
  scale: number;
  drawW: number;
  drawH: number;
  offsetX: number;
  offsetY: number;
}

export interface RoomHitResult {
  target: RoomHitTarget | null;
  logicalX: number;
  logicalY: number;
}

export interface HeroAnimationState {
  action: HeroAction;
  breathingOffsetY: number;
  blinking: boolean;
  waveActive: boolean;
  waveProgress: number;
  jumpOffsetY: number;
  facingRight: boolean;
  steamFrame: number;
}

export interface WindowRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const SLOT_ALIASES: Record<RoomSlot, ReadonlyArray<readonly [string, RoomTier]>> = {
  outfit: [
    ['flight', 3], ['aero', 3], ['director', 3], ['rocket', 3], ['space', 3], ['astronaut', 3],
    ['founder', 2], ['hoodie', 2], ['captain', 2], ['maritime', 2], ['tech', 2],
    ['blazer', 1], ['casual', 1], ['suit', 1], ['smart', 1],
    ['cap', 0], ['work', 0], ['default', 0], ['starter', 0],
  ],
  desk: [
    ['holo', 3], ['aero', 3], ['mission', 3], ['space', 3], ['quantum', 3],
    ['walnut', 2], ['command', 2], ['console', 2], ['exec', 2],
    ['dual', 1], ['ergonomic', 1], ['trading', 1], ['trade', 1], ['monitor', 1],
    ['folding', 0], ['camp', 0], ['basic', 0], ['default', 0], ['starter', 0],
  ],
  wall: [
    ['suite', 3], ['exec', 3], ['panoramic', 3], ['penthouse', 3], ['marble', 3],
    ['loft', 2], ['brick', 2], ['bay', 2], ['industrial', 2], ['glass', 2],
    ['wood', 1], ['panel', 1], ['warm', 1], ['oak', 1],
    ['plaster', 0], ['concrete', 0], ['rent', 0], ['default', 0], ['starter', 0],
  ],
  display: [
    ['museum', 3], ['showcase', 3], ['vault', 3], ['gallery', 3], ['pedestal', 3],
    ['cabinet', 2], ['glass', 2], ['trophy', 2], ['lit', 2], ['case', 2],
    ['shelf', 1], ['wood', 1], ['rack', 1], ['book', 1],
    ['box', 0], ['cardboard', 0], ['crate', 0], ['default', 0], ['starter', 0],
  ],
  decor: [
    ['aquarium', 3], ['fish', 3], ['tank', 3], ['art', 3], ['ambient', 3],
    ['espresso', 2], ['coffee', 2], ['bar', 2], ['hanging', 2], ['cafe', 2],
    ['monstera', 1], ['lamp', 1], ['floor', 1], ['plant', 1], ['lush', 1],
    ['cactus', 0], ['pot', 0], ['small', 0], ['default', 0], ['starter', 0],
  ],
};

/** Resolve an arbitrary equipped item ID for a slot into a tier 0..3 with safe fallback to 0. */
export function resolveSlotTier(slot: RoomSlot, itemId: string | null | undefined): RoomTier {
  if (!itemId || typeof itemId !== 'string') return 0;
  const normalized = itemId.trim().toLowerCase();
  if (!normalized) return 0;

  for (const spec of ROOM_SLOT_TIERS[slot]) {
    if (spec.id.toLowerCase() === normalized) return spec.tier;
  }

  for (const [token, tier] of SLOT_ALIASES[slot]) {
    if (normalized.includes(token)) return tier;
  }

  const digitMatch = normalized.match(/(?:tier|t|lvl|v|[-_])([0-3])$/);
  if (digitMatch) return Number(digitMatch[1]) as RoomTier;

  return 0;
}

export function resolveRoomTiers(equipped: Partial<RoomEquipped> | null | undefined): RoomResolvedTiers {
  return {
    outfit: resolveSlotTier('outfit', equipped?.outfit),
    desk: resolveSlotTier('desk', equipped?.desk),
    wall: resolveSlotTier('wall', equipped?.wall),
    display: resolveSlotTier('display', equipped?.display),
    decor: resolveSlotTier('decor', equipped?.decor),
  };
}

export function resolveAmbienceProfile(ambience: AmbienceId | AmbienceProfile | null | undefined): AmbienceProfile {
  if (!ambience) return AMBIENCES.sunlit;
  if (typeof ambience === 'string') {
    return AMBIENCES[ambience] ?? AMBIENCES.sunlit;
  }
  return ambience;
}

export function computeWindowLighting(ambience: AmbienceId | AmbienceProfile): WindowLightingState {
  const profile = resolveAmbienceProfile(ambience);
  const lampStrength = Math.max(0, Math.min(1, profile.lampAlpha));
  const interiorLampOn = lampStrength >= 0.25 || profile.id === 'dusk' || profile.id === 'night';
  const exteriorGlowAlpha = Math.max(0, Math.min(1, profile.neonAlpha));
  const coolWashAlpha =
    profile.id === 'night'
      ? 0.28
      : profile.id === 'dusk'
        ? 0.16
        : profile.id === 'golden'
          ? 0.06
          : 0;

  return {
    ambienceId: profile.id,
    interiorLampOn,
    interiorLampStrength: interiorLampOn ? Math.max(0.45, lampStrength) : 0,
    exteriorGlowAlpha,
    starsVisible: profile.starAlpha > 0.08,
    isMoon: profile.isMoon,
    skyTopCss: rgb(profile.skyTop),
    skyMidCss: rgb(profile.skyMid),
    skyHorizonCss: rgb(profile.skyHorizon),
    coolWashAlpha,
  };
}

export function computeRoomViewport(cssW: number, cssH: number, dpr: number): RoomViewportLayout {
  const safeCssW = Math.max(1, cssW);
  const safeCssH = Math.max(1, cssH);
  const safeDpr = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
  const physW = Math.max(1, Math.round(safeCssW * safeDpr));
  const physH = Math.max(1, Math.round(safeCssH * safeDpr));
  const fitScale = Math.min(physW / ROOM_LOGICAL_W, physH / ROOM_LOGICAL_H);
  const scale = Math.max(1, Math.floor(fitScale));
  const drawW = ROOM_LOGICAL_W * scale;
  const drawH = ROOM_LOGICAL_H * scale;
  const offsetX = Math.floor((physW - drawW) / 2);
  const offsetY = Math.floor((physH - drawH) / 2);

  return { cssW: safeCssW, cssH: safeCssH, dpr: safeDpr, physW, physH, scale, drawW, drawH, offsetX, offsetY };
}

export function getWindowRectForWallTier(wallTier: RoomTier): WindowRect {
  switch (wallTier) {
    case 0:
      return { x: 74, y: 20, w: 76, h: 36 };
    case 1:
      return { x: 64, y: 18, w: 94, h: 40 };
    case 2:
      return { x: 54, y: 14, w: 114, h: 46 };
    case 3:
      return { x: 42, y: 12, w: 138, h: 58 };
  }
}

const WAVE_DURATION_MS = 950;

export function computeHeroAnimation(
  simTimeMs: number,
  reducedMotion: boolean,
  waveRemainingMs: number,
  hoveringHero: boolean,
): HeroAnimationState {
  const t = Math.max(0, simTimeMs) / 1000;
  const waveActive = waveRemainingMs > 0;
  const waveProgress = waveActive ? Math.max(0, Math.min(1, 1 - waveRemainingMs / WAVE_DURATION_MS)) : 0;

  // Breathing: 3.2s cycle -> 0 or 1 LP torso lift (spec §3.1)
  const breathCycle = t % 3.2;
  const breathingOffsetY = !reducedMotion && breathCycle >= 1.0 && breathCycle < 2.2 ? -1 : 0;

  // Blinking: deterministic natural blink ~every 3.9s for 120ms, occasional double blink
  const blinkMod = t % 7.8;
  const blinking =
    (blinkMod >= 3.4 && blinkMod < 3.52) ||
    (blinkMod >= 7.1 && blinkMod < 7.22) ||
    (blinkMod >= 7.32 && blinkMod < 7.44);

  // Idle action cycle every 6.5s
  let action: HeroAction = 'idle';
  let facingRight = true;
  if (waveActive) {
    action = 'wave';
    facingRight = true;
  } else if (hoveringHero) {
    action = 'window';
    facingRight = true;
  } else {
    const slot = Math.floor(t / 6.5) % 4;
    const phase = t % 6.5;
    if (slot === 0 && phase >= 1.5 && phase < 4.5) {
      action = 'type';
      facingRight = true;
    } else if (slot === 1 && phase >= 1.2 && phase < 3.8) {
      action = 'coffee';
      facingRight = false;
    } else if (slot === 2 && phase >= 1.0 && phase < 4.4) {
      action = 'window';
      facingRight = true;
    } else {
      action = 'idle';
      facingRight = true;
    }
  }

  // Happy micro-jump on click (disabled when reducedMotion)
  let jumpOffsetY = 0;
  if (waveActive && !reducedMotion && waveProgress < 0.55) {
    const p = waveProgress / 0.55;
    jumpOffsetY = -Math.round(Math.sin(p * Math.PI) * 3.5);
  }

  const steamFrame = reducedMotion ? 0 : Math.floor(t * 4) % 4;

  return {
    action,
    breathingOffsetY,
    blinking,
    waveActive,
    waveProgress,
    jumpOffsetY,
    facingRight,
    steamFrame,
  };
}

// ---------------------------------------------------------------------------
// Color utilities & 4-tone palettes (matching v2-redesign-spec.md §2.2)
// ---------------------------------------------------------------------------

interface Ramp5 {
  H: string;
  L: string;
  D: string;
  R: string;
  O: string;
}

const SKIN: Ramp5 = { H: '#FFE2C4', L: '#F5C29A', D: '#D9946C', R: '#C99A9E', O: '#7A4A3A' };
const HAIR: Ramp5 = { H: '#6A5A58', L: '#3E3236', D: '#2A2128', R: '#3C4A66', O: '#18131A' };
const CAP_BLUE: Ramp5 = { H: '#7CC4F0', L: '#2E86C8', D: '#1F5E96', R: '#3D6FA0', O: '#13385C' };
const SCARF: Ramp5 = { H: '#FFB070', L: '#F0703A', D: '#C04A2A', R: '#B65A6A', O: '#6E2418' };
const PANTS: Ramp5 = { H: '#7A94C8', L: '#4A62A0', D: '#33467A', R: '#3E5888', O: '#1C2648' };
const METAL: Ramp5 = { H: '#FFFFFF', L: '#C9D3DC', D: '#8894A0', R: '#7FA0BC', O: '#3E4650' };
const GLASS: Ramp5 = { H: '#FFFFFF', L: '#A8DDF5', D: '#5FA6CC', R: '#CFEFFF', O: '#2E5470' };
const RUBBER: Ramp5 = { H: '#6A6E78', L: '#3A3E48', D: '#24272E', R: '#3A4A60', O: '#121418' };

const WOOD_WARM: Ramp5 = { H: '#EED0A0', L: '#C89862', D: '#9C6D40', R: '#7E6458', O: '#4E3422' };
const WOOD_DARK: Ramp5 = { H: '#A67A5A', L: '#7A5238', D: '#563826', R: '#4A383E', O: '#2C1C16' };
const BRICK: Ramp5 = { H: '#D88D6E', L: '#B8694F', D: '#8E4B3A', R: '#6E4C52', O: '#482824' };
const PLANT: Ramp5 = { H: '#A8E08A', L: '#5EA85C', D: '#387444', R: '#2E5858', O: '#1E3C2C' };
const BRASS: Ramp5 = { H: '#FFF0B4', L: '#E6B856', D: '#B2822E', R: '#8E7448', O: '#583E18' };
const CARDBOARD: Ramp5 = { H: '#EED6B0', L: '#C9A472', D: '#9C784E', R: '#7E6E64', O: '#523C28' };

const OUTFIT_JACKETS: Record<RoomTier, { jacket: Ramp5; hat: Ramp5; trim: Ramp5; pants: Ramp5; hasCap: boolean; hasBadge: boolean }> = {
  // Tier 0: Default 阿淘 — blue cap + beige work jacket + orange scarf
  0: {
    jacket: { H: '#FFF3CF', L: '#EAD39A', D: '#C4A466', R: '#A9A9B8', O: '#6E5634' },
    hat: CAP_BLUE,
    trim: SCARF,
    pants: PANTS,
    hasCap: true,
    hasBadge: false,
  },
  // Tier 1: Smart casual navy blazer + crisp white shirt + warm amber tie
  1: {
    jacket: { H: '#6C84AE', L: '#3C5482', D: '#283A5E', R: '#3A4A74', O: '#18223C' },
    hat: HAIR,
    trim: { H: '#FFF8EC', L: '#E8A84E', D: '#B8762C', R: '#8C7468', O: '#5E3818' },
    pants: { H: '#7C8492', L: '#4C5464', D: '#323846', R: '#3A465C', O: '#1B1E28' },
    hasCap: false,
    hasBadge: false,
  },
  // Tier 2: Tech founder / maritime captain teal-charcoal hoodie
  2: {
    jacket: { H: '#78C2C8', L: '#3B8A96', D: '#245F6D', R: '#2E5874', O: '#143440' },
    hat: { H: '#7CC4F0', L: '#2E5470', D: '#1E3C54', R: '#2E4E6E', O: '#122234' },
    trim: { H: '#FFFFFF', L: '#C8DCE8', D: '#869EAF', R: '#6E8EA8', O: '#34485A' },
    pants: { H: '#647082', L: '#3C4656', D: '#262E3C', R: '#324258', O: '#141822' },
    hasCap: true,
    hasBadge: true,
  },
  // Tier 3: Aerospace flight jacket / mission director white-and-orange patch suit
  3: {
    jacket: { H: '#FFFFFF', L: '#E8EEF4', D: '#B8C6D6', R: '#90AEC8', O: '#3C4C64' },
    hat: { H: '#FFB878', L: '#EE7438', D: '#BE4A20', R: '#8E4E58', O: '#5E2414' },
    trim: { H: '#FFB070', L: '#F0703A', D: '#C04A2A', R: '#B65A6A', O: '#6E2418' },
    pants: { H: '#8AA2C4', L: '#486086', D: '#2E4062', R: '#3C547E', O: '#1A263C' },
    hasCap: false,
    hasBadge: true,
  },
};

function drawWarmGlow(ctx: Ctx, cx: number, cy: number, radius: number, color: RGB, alpha: number) {
  if (alpha <= 0.01) return;
  // Stepped concentric pixel disks (no blurry filter!) for crisp pixel light pool
  const steps = 3;
  for (let i = steps; i >= 1; i--) {
    const r = Math.round((radius * i) / steps);
    const stepAlpha = alpha * (1 - (i - 1) / (steps + 0.5)) * 0.42;
    disk(ctx, Math.round(cx), Math.round(cy), r, rgb(color, stepAlpha));
  }
}

// Slot hit boxes in logical 224x112 coordinates
const HERO_POS = { x: 76, y: ROOM_INTERIOR.floorY - 30 }; // 20x30 LP
const DISPLAY_RECT = { x: 10, y: 42, w: 50, h: 52 };
const DESK_RECT = { x: 102, y: 58, w: 56, h: 36 };
const DECOR_RECT = { x: 164, y: 34, w: 50, h: 60 };

function pointInRect(px: number, py: number, r: { x: number; y: number; w: number; h: number }): boolean {
  return px >= r.x && px < r.x + r.w && py >= r.y && py < r.y + r.h;
}

// ---------------------------------------------------------------------------
// Main RoomRenderer Class
// ---------------------------------------------------------------------------

export class RoomRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: Ctx | null;
  private offscreen: HTMLCanvasElement | null = null;
  private offCtx: Ctx | null = null;
  private waveRemainingMs = 0;
  private hoveringHero = false;
  private lastSimTimeMs: number | null = null;
  private lastWallTier: RoomTier = 0;
  private lastLayout: RoomViewportLayout = computeRoomViewport(ROOM_LOGICAL_W * 2, ROOM_LOGICAL_H * 2, 1);

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    if (typeof document !== 'undefined') {
      const off = document.createElement('canvas');
      off.width = ROOM_LOGICAL_W;
      off.height = ROOM_LOGICAL_H;
      this.offscreen = off;
      this.offCtx = off.getContext('2d');
    }
  }

  /** Trigger hero happy wave + micro-jump (e.g. from external button or click). */
  public triggerHeroWave(): void {
    this.waveRemainingMs = WAVE_DURATION_MS;
  }

  public getWaveRemainingMs(): number {
    return this.waveRemainingMs;
  }

  public isHoveringHero(): boolean {
    return this.hoveringHero;
  }

  public getLastLayout(): RoomViewportLayout {
    return this.lastLayout;
  }

  /** Update hover state from pointer position relative to canvas CSS box. */
  public handlePointerMove(cssX: number, cssY: number): RoomHitResult {
    const hit = this.hitTest(cssX, cssY);
    this.hoveringHero = hit.target === 'hero';
    return hit;
  }

  public handlePointerLeave(): void {
    this.hoveringHero = false;
  }

  /** Click handler: triggers hero wave/jump when clicking 阿淘, returns hit target for UI routing. */
  public handleClick(cssX: number, cssY: number): RoomHitResult {
    const hit = this.hitTest(cssX, cssY);
    if (hit.target === 'hero') {
      this.triggerHeroWave();
    }
    return hit;
  }

  /** Map CSS coordinates inside the canvas to logical 224x112 room coordinates and hit region. */
  public hitTest(cssX: number, cssY: number): RoomHitResult {
    const { dpr, scale, offsetX, offsetY } = this.lastLayout;
    const lx = (cssX * dpr - offsetX) / scale;
    const ly = (cssY * dpr - offsetY) / scale;

    if (lx < 0 || ly < 0 || lx >= ROOM_LOGICAL_W || ly >= ROOM_LOGICAL_H) {
      return { target: null, logicalX: lx, logicalY: ly };
    }

    const heroBox = { x: HERO_POS.x - 2, y: HERO_POS.y - 2, w: 24, h: 32 };
    if (pointInRect(lx, ly, heroBox)) {
      return { target: 'hero', logicalX: lx, logicalY: ly };
    }
    if (pointInRect(lx, ly, DISPLAY_RECT)) {
      return { target: 'display', logicalX: lx, logicalY: ly };
    }
    if (pointInRect(lx, ly, DESK_RECT)) {
      return { target: 'desk', logicalX: lx, logicalY: ly };
    }
    if (pointInRect(lx, ly, DECOR_RECT)) {
      return { target: 'decor', logicalX: lx, logicalY: ly };
    }
    if (pointInRect(lx, ly, getWindowRectForWallTier(this.lastWallTier))) {
      return { target: 'window', logicalX: lx, logicalY: ly };
    }
    return { target: null, logicalX: lx, logicalY: ly };
  }

  /** Render one frame of the 2D side-view cross-section room onto the canvas. */
  public render(state: RoomRenderState): void {
    const ctx = this.ctx;
    if (!ctx) return;

    // Advance wave timer deterministically using simTimeMs delta
    if (this.lastSimTimeMs !== null) {
      const dt = Math.max(0, Math.min(250, state.simTimeMs - this.lastSimTimeMs));
      if (this.waveRemainingMs > 0) {
        this.waveRemainingMs = Math.max(0, this.waveRemainingMs - dt);
      }
    }
    this.lastSimTimeMs = state.simTimeMs;

    const rect =
      typeof this.canvas.getBoundingClientRect === 'function'
        ? this.canvas.getBoundingClientRect()
        : { width: 0, height: 0 };
    const cssW = rect.width > 0 ? rect.width : this.canvas.width || ROOM_LOGICAL_W * 2;
    const cssH = rect.height > 0 ? rect.height : this.canvas.height || ROOM_LOGICAL_H * 2;
    const dpr = typeof window !== 'undefined' && window.devicePixelRatio ? window.devicePixelRatio : 1;
    const layout = computeRoomViewport(cssW, cssH, dpr);
    this.lastLayout = layout;

    if (this.canvas.width !== layout.physW || this.canvas.height !== layout.physH) {
      this.canvas.width = layout.physW;
      this.canvas.height = layout.physH;
    }

    const tiers = resolveRoomTiers(state.equipped);
    this.lastWallTier = tiers.wall;
    const profile = resolveAmbienceProfile(state.ambience);
    const lighting = computeWindowLighting(profile);
    const heroAnim = computeHeroAnimation(
      state.simTimeMs,
      state.reducedMotion,
      this.waveRemainingMs,
      this.hoveringHero,
    );

    if (this.offCtx && this.offscreen) {
      this.drawLogicalRoom(this.offCtx, state, tiers, profile, lighting, heroAnim);
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = '#18202C';
      ctx.fillRect(0, 0, layout.physW, layout.physH);
      ctx.drawImage(
        this.offscreen,
        0,
        0,
        ROOM_LOGICAL_W,
        ROOM_LOGICAL_H,
        layout.offsetX,
        layout.offsetY,
        layout.drawW,
        layout.drawH,
      );
      ctx.restore();
    } else {
      // Headless / mock canvas fallback without offscreen DOM element
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = '#18202C';
      ctx.fillRect(0, 0, layout.physW, layout.physH);
      ctx.translate(layout.offsetX, layout.offsetY);
      ctx.scale(layout.scale, layout.scale);
      this.drawLogicalRoom(ctx, state, tiers, profile, lighting, heroAnim);
      ctx.restore();
    }
  }

  public dispose(): void {
    this.offCtx = null;
    this.offscreen = null;
    this.ctx = null;
  }

  // -------------------------------------------------------------------------
  // Layered 2D Side-View Cross-Section Drawing Pipeline
  // -------------------------------------------------------------------------

  private drawLogicalRoom(
    ctx: Ctx,
    state: RoomRenderState,
    tiers: RoomResolvedTiers,
    profile: AmbienceProfile,
    lighting: WindowLightingState,
    heroAnim: HeroAnimationState,
  ): void {
    const put = brush(ctx);
    const win = getWindowRectForWallTier(tiers.wall);
    const t = state.simTimeMs / 1000;

    // 1. Interior back wall treatment
    this.drawWallTreatment(ctx, tiers.wall);

    // 2. Exterior bay window backdrop (sky, clouds, distant city/factory/rocket, sea glint)
    this.drawWindowBackdrop(ctx, win, state, profile, lighting, tiers.wall);

    // 2b. Interior baseboard & floor surface (drawn BEFORE wash, light patches, furniture & hero)
    this.drawRoomFloorAndBaseboard(ctx, tiers.wall);

    // 3. Subtle cool interior shadow wash during dusk / night (behind warm practical lights!)
    if (lighting.coolWashAlpha > 0) {
      put(
        ROOM_INTERIOR.left,
        ROOM_INTERIOR.top,
        ROOM_INTERIOR.right - ROOM_INTERIOR.left,
        ROOM_INTERIOR.floorY + 3 - ROOM_INTERIOR.top,
        rgb(profile.shadeCool, lighting.coolWashAlpha),
      );
    }

    // 4. Exterior/window sunlight beam (daytime/golden) or moonlight wash
    if (!lighting.interiorLampOn && lighting.ambienceId !== 'night') {
      const beamAlpha = lighting.ambienceId === 'golden' ? 0.14 : 0.1;
      const beamCol = rgb(profile.sunColor, beamAlpha);
      for (let i = 0; i < 6; i++) {
        const bx = win.x + 8 + i * 12;
        const by = win.y + win.h;
        const drift = state.reducedMotion ? 0 : Math.round(Math.sin(t * 0.4) * 1);
        put(bx - 10 + drift, by, 7, ROOM_INTERIOR.floorY - by, beamCol);
        // Bright floor patch
        put(bx - 18 + drift, ROOM_INTERIOR.floorY, 12, 2, rgb(profile.sunColor, beamAlpha * 1.4));
      }
    }

    // 5. Practical warm interior light pools when dusk/night lamps are ON
    if (lighting.interiorLampOn) {
      const glow = lighting.interiorLampStrength;
      // Overhead soft warm pool from room pendant
      drawWarmGlow(ctx, 112, 22, 46, profile.lampColor, 0.36 * glow);
      // Desk lamp pool
      drawWarmGlow(ctx, DESK_RECT.x + 18, DESK_RECT.y + 8, 28, profile.lampColor, 0.48 * glow);
      // Display cabinet shelf glow (tiers 2+)
      if (tiers.display >= 2) {
        drawWarmGlow(ctx, DISPLAY_RECT.x + 25, DISPLAY_RECT.y + 24, 24, [255, 232, 168], 0.5 * glow);
      }
      // Floor lamp / espresso / aquarium glow
      if (tiers.decor === 1) {
        drawWarmGlow(ctx, DECOR_RECT.x + 14, DECOR_RECT.y + 16, 30, profile.lampColor, 0.62 * glow);
      } else if (tiers.decor === 3) {
        drawWarmGlow(ctx, DECOR_RECT.x + 24, DECOR_RECT.y + 30, 26, [92, 212, 232], 0.55 * glow);
      }
    }

    // 6. Ceiling pendant lamp fixture (always visible, lit in dusk/night)
    this.drawCeilingFixture(ctx, tiers.wall, lighting, profile);

    // 7. Side-view slot furniture (16px grid aligned on FLOOR_Y = 94)
    this.drawDisplaySlot(ctx, tiers.display, state.milestones, lighting, t, state.reducedMotion);
    this.drawDeskSlot(ctx, tiers.desk, lighting, t, state.reducedMotion);
    this.drawDecorSlot(ctx, tiers.decor, lighting, t, state.reducedMotion);

    // 8. Wall framed bay art for tier 3 decor (placed right of window if space allows)
    if (tiers.decor === 3 && tiers.wall <= 2) {
      this.drawWallArt(ctx, 174, 18);
    }

    // 9. Animated Hero '阿淘' (20x30 LP) with wardrobe swap + hover cue + wave sparkles
    this.drawHero(ctx, HERO_POS.x, HERO_POS.y, tiers.outfit, heroAnim, lighting, state.reducedMotion);

    // 10. Architectural cross-section frame (subfloor slab, joists/I-beam, ceiling & cut walls)
    this.drawCrossSectionFrame(ctx, tiers.wall);
  }

  private drawWallTreatment(ctx: Ctx, tier: RoomTier): void {
    const put = brush(ctx);
    const { left, right, top, floorY } = ROOM_INTERIOR;
    const w = right - left;
    const h = floorY - top;

    if (tier === 0) {
      // Tier 0: Rented concrete/plaster with subtle texture & pinned note
      put(left, top, w, h, '#D9D2C4');
      put(left, top, w, 6, '#C8C0B0');
      put(left, floorY - 26, w, 26, '#CFC6B6');
      // Subtle plaster speckle & crack
      const rand = dice(104);
      for (let i = 0; i < 42; i++) {
        put(left + rand(w), top + rand(h), 1 + rand(2), 1, i % 2 === 0 ? '#C6BDAC' : '#E4DDD0');
      }
      // Faint hairline crack near left
      put(36, 26, 1, 5, '#B2A898');
      put(37, 31, 1, 4, '#B2A898');
      put(36, 35, 1, 3, '#B2A898');
      // Small corkboard note above display box
      put(22, 22, 18, 13, '#9C6D40');
      put(23, 23, 16, 11, '#C99B6A');
      put(25, 25, 5, 6, '#FFF6D8');
      put(32, 26, 5, 5, '#D6E9F5');
      put(27, 25, 1, 1, '#D9583B');
      put(34, 26, 1, 1, '#1F6FA8');
    } else if (tier === 1) {
      // Tier 1: Warm wood paneling dado + cream upper plaster
      put(left, top, w, h, '#EFE5D1');
      put(left, top, w, 3, '#DFD2B8');
      // Wainscoting wood lower half
      const wainY = 58;
      put(left, wainY, w, 2, WOOD_WARM.H);
      put(left, wainY + 2, w, 1, WOOD_WARM.D);
      put(left, wainY + 3, w, floorY - wainY - 3, '#BA8E5C');
      for (let x = left; x < right; x += 8) {
        put(x, wainY + 3, 1, floorY - wainY - 3, WOOD_WARM.D);
        put(x + 1, wainY + 3, 1, floorY - wainY - 3, WOOD_WARM.H);
      }
      // Small warm coastal poster on left wall
      put(24, 22, 16, 20, WOOD_DARK.L);
      put(25, 23, 14, 18, '#E4F4FB');
      put(25, 31, 14, 10, '#2E9FCF');
      put(25, 34, 14, 7, '#1F7FB8');
      put(31, 26, 4, 4, '#FFD98A');
      put(25, 37, 6, 4, '#E6D3A0');
    } else if (tier === 2) {
      // Tier 2: Exposed bay-view loft brick + industrial conduit
      put(left, top, w, h, BRICK.L);
      for (let y = top; y < floorY; y += 6) {
        put(left, y, w, 1, '#C4B6A4'); // mortar row
        const offset = ((y - top) / 6) % 2 === 0 ? 0 : 6;
        for (let x = left + offset; x < right; x += 12) {
          put(x, y, 1, 6, '#C4B6A4');
          if ((x + y) % 18 === 0) put(x + 1, y + 1, 10, 4, BRICK.H);
          else if ((x + y) % 24 === 0) put(x + 1, y + 1, 10, 4, BRICK.D);
        }
      }
      // Exposed steel conduit along top
      put(left, top + 3, w, 2, METAL.D);
      put(left, top + 3, w, 1, METAL.H);
      put(26, top + 3, 2, 18, METAL.D);
      put(190, top + 3, 2, 22, METAL.D);
    } else {
      // Tier 3: Executive panoramic suite — acoustic warm timber slats + cream limestone
      put(left, top, w, h, '#E6E2D8');
      put(left, top, w, 3, BRASS.D);
      put(left, top + 3, w, 1, BRASS.H);
      // Left & right vertical walnut acoustic slats flanking the panoramic window
      for (let x = left + 2; x < 40; x += 4) {
        put(x, top + 4, 2, floorY - top - 4, WOOD_DARK.L);
        put(x + 1, top + 4, 1, floorY - top - 4, WOOD_DARK.D);
      }
      for (let x = 182; x < right - 2; x += 4) {
        put(x, top + 4, 2, floorY - top - 4, WOOD_DARK.L);
        put(x + 1, top + 4, 1, floorY - top - 4, WOOD_DARK.D);
      }
      // Subtle brass dado rail
      put(left, 70, w, 1, BRASS.L);
    }
  }

  private drawWindowBackdrop(
    ctx: Ctx,
    win: WindowRect,
    state: RoomRenderState,
    profile: AmbienceProfile,
    lighting: WindowLightingState,
    wallTier: RoomTier,
  ): void {
    const put = brush(ctx);
    const t = state.reducedMotion ? 0 : state.simTimeMs / 1000;

    // Exterior window frame shadow
    put(win.x - 3, win.y - 2, win.w + 6, win.h + 5, 'rgba(30,42,60,0.22)');

    ctx.save();
    ctx.beginPath();
    ctx.rect(win.x, win.y, win.w, win.h);
    ctx.clip();

    const horizonY = win.y + Math.round(win.h * 0.66);
    const seaY = win.y + Math.round(win.h * 0.78);

    // 1. Stepped horizontal pixel sky gradient (matching lighting.ts)
    const skyH = Math.max(1, horizonY - win.y);
    for (let dy = 0; dy < skyH; dy += 2) {
      const f = dy / skyH;
      const bandCol =
        f < 0.5
          ? mixColor(profile.skyTop, profile.skyMid, Math.round((f / 0.5) * 3) / 3)
          : mixColor(profile.skyMid, profile.skyHorizon, Math.round(((f - 0.5) / 0.5) * 3) / 3);
      put(win.x, win.y + dy, win.w, 2, rgb(bandCol));
    }

    // 2. Twinkling stars during dusk/night
    if (lighting.starsVisible) {
      const rand = dice(777);
      const count = Math.floor(win.w * 0.22);
      for (let i = 0; i < count; i++) {
        const sx = win.x + 2 + rand(win.w - 4);
        const sy = win.y + 2 + rand(Math.max(4, skyH - 8));
        const twinkle = state.reducedMotion ? 1 : 0.6 + 0.4 * Math.sin(t * 2.1 + i * 1.9);
        put(sx, sy, 1, 1, rgb([255, 248, 224], profile.starAlpha * twinkle));
      }
    }

    // 3. Sun or crescent moon + stepped halo
    const orbX = win.x + Math.round(win.w * 0.74);
    const orbY = win.y + Math.round(skyH * (lighting.ambienceId === 'golden' ? 0.68 : 0.36));
    disk(ctx, orbX, orbY, 8, rgb(profile.sunHalo, 0.2));
    disk(ctx, orbX, orbY, 5, rgb(profile.sunHalo, 0.34));
    disk(ctx, orbX, orbY, 3, rgb(profile.sunColor));
    if (lighting.isMoon) {
      disk(ctx, orbX + 2, orbY - 1, 3, rgb(profile.skyTop));
    }

    // 4. Drifting bay clouds
    const cloudDrift = (t * 2.4) % (win.w + 36);
    const cloudConfigs = [
      { bx: 12, by: win.y + 7, cw: 18 },
      { bx: 58, by: win.y + 12, cw: 24 },
      { bx: 102, by: win.y + 6, cw: 16 },
    ];
    for (const c of cloudConfigs) {
      const cx = win.x + ((c.bx + cloudDrift) % (win.w + 36)) - 18;
      put(cx, c.by, c.cw, 3, rgb(profile.cloudShade));
      put(cx + 2, c.by - 2, c.cw - 4, 3, rgb(profile.cloudLit));
      put(cx + 5, c.by - 3, Math.max(4, c.cw - 10), 2, rgb(profile.cloudLit));
    }

    // 5. Distant bay hills
    put(win.x, horizonY - 5, win.w, 6, rgb(profile.hillFar));
    for (let x = win.x; x < win.x + win.w; x += 6) {
      const h = 2 + Math.round(Math.sin(x * 0.11) * 2.5 + Math.cos(x * 0.05) * 1.5);
      put(x, horizonY - 4 - h, 6, h + 5, rgb(profile.hillFar));
    }

    // 6. Distant bay skyline reacting to lifetimeNet + factory + rocket milestones
    const skylineBaseY = horizonY + 1;
    const netTier =
      state.milestones.lifetimeNet >= 100000
        ? 3
        : state.milestones.lifetimeNet >= 25000
          ? 2
          : state.milestones.lifetimeNet >= 5000
            ? 1
            : 0;
    const towerCount = 5 + netTier * 3;
    const trand = dice(404);
    for (let i = 0; i < towerCount; i++) {
      const tx = win.x + 6 + Math.round((i / Math.max(1, towerCount)) * (win.w - 30));
      const tw = 5 + trand(5);
      const th = 5 + trand(8 + netTier * 3);
      put(tx, skylineBaseY - th, tw, th + 2, rgb(profile.distantCity));
      if (lighting.exteriorGlowAlpha > 0.12) {
        for (let wy = skylineBaseY - th + 2; wy < skylineBaseY - 1; wy += 3) {
          for (let wx = tx + 1; wx < tx + tw - 1; wx += 2) {
            if ((wx + wy + i) % 3 !== 0) {
              put(wx, wy, 1, 1, rgb(profile.lampColor, lighting.exteriorGlowAlpha * 0.9));
            }
          }
        }
      }
    }

    // Distant factory chimney when factoryBuilt
    if (state.milestones.factoryBuilt) {
      const fx = win.x + 12;
      put(fx, skylineBaseY - 8, 12, 8, rgb(profile.distantCity));
      put(fx + 9, skylineBaseY - 14, 2, 6, rgb(profile.distantCity));
      const puffShift = state.reducedMotion ? 0 : Math.floor(t * 2) % 3;
      put(fx + 10 + puffShift, skylineBaseY - 16 - (puffShift % 2), 3, 2, rgb(profile.cloudMid, 0.72));
      put(fx + 13 + puffShift, skylineBaseY - 18, 2, 1, rgb(profile.cloudLit, 0.55));
    }

    // Distant rocket gantry silhouette on far right of bay skyline
    const gx = win.x + win.w - 18;
    if (state.milestones.rocketLaunches > 0) {
      // Full gantry + rocket silhouette
      put(gx, skylineBaseY - 18, 2, 18, rgb(profile.distantCity));
      put(gx + 2, skylineBaseY - 16, 4, 1, rgb(profile.distantCity));
      put(gx + 2, skylineBaseY - 11, 4, 1, rgb(profile.distantCity));
      put(gx + 2, skylineBaseY - 6, 4, 1, rgb(profile.distantCity));
      // Tiny silver rocket beside tower
      put(gx + 4, skylineBaseY - 14, 2, 14, rgb([228, 236, 244]));
      put(gx + 4, skylineBaseY - 15, 2, 1, rgb([232, 92, 58]));
      // Blinking aviation beacon on top
      const beaconOn = state.reducedMotion || Math.floor(t * 2) % 2 === 0;
      if (beaconOn) {
        put(gx, skylineBaseY - 19, 1, 1, '#FF5C4E');
      }
    } else if (state.milestones.factoryBuilt) {
      // Early construction crane stub before first launch
      put(gx, skylineBaseY - 10, 2, 10, rgb(profile.distantCity));
      put(gx + 1, skylineBaseY - 10, 5, 1, rgb(profile.distantCity));
    }

    // 7. Bay water band & glint ripples
    const waterH = Math.max(2, win.y + win.h - seaY);
    put(win.x, horizonY, win.w, Math.max(1, seaY - horizonY), rgb(profile.seaShallow));
    put(win.x, seaY, win.w, Math.ceil(waterH * 0.5), rgb(profile.seaMid));
    put(win.x, seaY + Math.ceil(waterH * 0.5), win.w, waterH, rgb(profile.seaDeep));
    // Horizon crisp highlight
    put(win.x, horizonY, win.w, 1, rgb(profile.hazeColor, 0.72));
    // Shimmering water glint under sun/moon
    for (let i = 0; i < 6; i++) {
      const gy = seaY + 1 + ((i * 2) % Math.max(2, waterH - 1));
      const wobble = state.reducedMotion ? 0 : Math.round(Math.sin(t * 2.2 + i * 1.4) * 2);
      const gw = 3 + (i % 3) * 2;
      put(orbX - Math.round(gw / 2) + wobble, gy, gw, 1, rgb(profile.foam, 0.7));
    }

    // Subtle diagonal pixel glass reflection stripe
    for (let d = 0; d < win.h; d += 2) {
      put(Math.round(win.x + 12 + d * 0.45), win.y + d, 2, 2, 'rgba(255,255,255,0.12)');
    }

    ctx.restore();

    // Window frame & mullions (4-tone shaded per wall tier)
    const frame = wallTier === 0 ? METAL : wallTier === 1 ? WOOD_WARM : wallTier === 2 ? RUBBER : BRASS;
    // Outer frame border
    put(win.x - 2, win.y - 2, win.w + 4, 2, frame.D);
    put(win.x - 2, win.y + win.h, win.w + 4, 2, frame.H); // sill top
    put(win.x - 3, win.y + win.h + 2, win.w + 6, 2, frame.O); // sill lip shadow
    put(win.x - 2, win.y, 2, win.h, frame.D);
    put(win.x + win.w, win.y, 2, win.h, frame.L);
    // Vertical mullions
    const panes = wallTier === 3 ? 4 : wallTier === 2 ? 3 : 2;
    for (let p = 1; p < panes; p++) {
      const mx = Math.round(win.x + (win.w * p) / panes);
      put(mx, win.y, 2, win.h, frame.D);
      put(mx + 1, win.y, 1, win.h, frame.L);
    }
    // Horizontal industrial loft crossbar for tier 2
    if (wallTier === 2) {
      const my = win.y + Math.round(win.h * 0.42);
      put(win.x, my, win.w, 1, frame.O);
    }
  }

  private drawCeilingFixture(
    ctx: Ctx,
    wallTier: RoomTier,
    lighting: WindowLightingState,
    profile: AmbienceProfile,
  ): void {
    const put = brush(ctx);
    const cx = 112;
    const cordH = wallTier === 3 ? 3 : 5;
    put(cx, ROOM_INTERIOR.top, 1, cordH, '#3E4650');
    const shadeY = ROOM_INTERIOR.top + cordH;
    const shadeCol = wallTier >= 2 ? BRASS : METAL;
    put(cx - 5, shadeY, 11, 2, shadeCol.D);
    put(cx - 4, shadeY, 9, 1, shadeCol.H);
    put(cx - 6, shadeY + 2, 13, 1, shadeCol.O);
    // Bulb
    put(cx - 1, shadeY + 3, 3, 2, lighting.interiorLampOn ? rgb(profile.lampColor) : '#E8EEF2');
  }

  private drawDisplaySlot(
    ctx: Ctx,
    tier: RoomTier,
    milestones: RoomMilestones,
    lighting: WindowLightingState,
    t: number,
    reducedMotion: boolean,
  ): void {
    const put = brush(ctx);
    const fy = ROOM_INTERIOR.floorY;
    const bx = 14;

    if (tier === 0) {
      // Tier 0: Cardboard moving box stacked with starter trinket & vehicle model
      put(bx + 4, fy - 14, 30, 14, CARDBOARD.L);
      put(bx + 4, fy - 14, 30, 1, CARDBOARD.H);
      put(bx + 32, fy - 14, 2, 14, CARDBOARD.D);
      put(bx + 4, fy - 2, 30, 2, CARDBOARD.R);
      put(bx + 3, fy - 14, 1, 14, CARDBOARD.O);
      put(bx + 34, fy - 14, 1, 14, CARDBOARD.O);
      put(bx + 17, fy - 14, 4, 14, '#E8C48E'); // packing tape
      // Vehicle miniature resting on box
      this.drawMiniVehicleTrophy(ctx, bx + 11, fy - 14, milestones.vehicleTier);
      if (milestones.rocketLaunches > 0) {
        this.drawMiniRocketTrophy(ctx, bx + 26, fy - 14, milestones.rocketLaunches);
      }
    } else if (tier === 1) {
      // Tier 1: Warm wooden shelf unit with 3 tiers
      const w = 38;
      const h = 44;
      const sx = bx + 2;
      const sy = fy - h;
      put(sx, sy, w, h, WOOD_DARK.O);
      put(sx + 2, sy + 2, w - 4, h - 4, '#6A4C36');
      // Shelves
      for (const relY of [0, 15, 29, 41]) {
        put(sx, sy + relY, w, 2, WOOD_WARM.L);
        put(sx, sy + relY, w, 1, WOOD_WARM.H);
      }
      // Top shelf: vehicle miniature
      this.drawMiniVehicleTrophy(ctx, sx + 10, sy, milestones.vehicleTier);
      // Mid shelf: factory model or books
      if (milestones.factoryBuilt) {
        this.drawMiniFactoryTrophy(ctx, sx + 8, sy + 15);
      } else {
        put(sx + 6, sy + 7, 3, 8, '#2E86C8');
        put(sx + 10, sy + 6, 3, 9, '#F0703A');
        put(sx + 14, sy + 8, 3, 7, '#5EA85C');
      }
      // Rocket trophy
      if (milestones.rocketLaunches > 0) {
        this.drawMiniRocketTrophy(ctx, sx + 26, sy + 15, milestones.rocketLaunches);
      }
      // Bottom shelf: neat cargo crates & binder
      put(sx + 6, sy + 22, 8, 7, CARDBOARD.L);
      put(sx + 6, sy + 22, 8, 1, CARDBOARD.H);
      put(sx + 18, sy + 21, 10, 8, '#4A62A0');
    } else if (tier === 2) {
      // Tier 2: Illuminated glass trophy cabinet
      const w = 40;
      const h = 48;
      const sx = bx;
      const sy = fy - h;
      put(sx, sy, w, h, METAL.O);
      put(sx + 2, sy + 2, w - 4, h - 14, lighting.interiorLampOn ? '#3C4658' : '#C8DCE8');
      // Base drawer
      put(sx + 2, fy - 12, w - 4, 10, WOOD_DARK.L);
      put(sx + 2, fy - 12, w - 4, 1, WOOD_DARK.H);
      put(sx + 15, fy - 8, 10, 2, BRASS.L);
      // Interior glass shelves
      put(sx + 2, sy + 18, w - 4, 1, GLASS.H);
      put(sx + 2, sy + 32, w - 4, 1, GLASS.H);
      // Top LED bar inside cabinet
      const ledColor = lighting.interiorLampOn ? '#FFE6A2' : '#FFFFFF';
      put(sx + 6, sy + 2, w - 12, 1, ledColor);
      // Trophies inside
      this.drawMiniVehicleTrophy(ctx, sx + 12, sy + 18, milestones.vehicleTier);
      if (milestones.factoryBuilt) {
        this.drawMiniFactoryTrophy(ctx, sx + 8, sy + 32);
      }
      if (milestones.rocketLaunches > 0) {
        this.drawMiniRocketTrophy(ctx, sx + 26, sy + 32, milestones.rocketLaunches);
      } else {
        put(sx + 24, sy + 27, 8, 5, BRASS.D);
      }
      // Diagonal glass highlight
      put(sx + 5, sy + 4, 2, 26, 'rgba(255,255,255,0.22)');
      put(sx + 33, sy + 4, 1, 26, 'rgba(255,255,255,0.16)');
    } else {
      // Tier 3: Museum showcase pedestal with velvet backdrop, spotlight & gold plaques
      const w = 44;
      const h = 50;
      const sx = bx - 2;
      const sy = fy - h;
      // Velvet arched backdrop
      put(sx, sy + 2, w, h - 2, '#1F2C44');
      put(sx + 2, sy, w - 4, 3, BRASS.L);
      put(sx + 2, sy, w - 4, 1, BRASS.H);
      put(sx + 3, sy + 4, w - 6, h - 18, '#2E4062');
      // Subtle animated spotlight beam
      const pulse = reducedMotion ? 0.16 : 0.14 + 0.04 * Math.sin(t * 1.6);
      put(sx + 10, sy + 4, 24, 28, rgb([255, 238, 178], pulse));
      // Marble plinth base
      put(sx + 2, fy - 14, w - 4, 14, '#E8EEF2');
      put(sx + 2, fy - 14, w - 4, 2, '#FFFFFF');
      put(sx + 2, fy - 3, w - 4, 3, '#A8B4C2');
      // Gold museum plaque
      put(sx + 16, fy - 9, 12, 4, BRASS.L);
      put(sx + 17, fy - 8, 10, 1, BRASS.H);
      // Display shelf & glass hood
      put(sx + 5, sy + 20, w - 10, 1, BRASS.H);
      this.drawMiniVehicleTrophy(ctx, sx + 14, sy + 20, milestones.vehicleTier);
      if (milestones.factoryBuilt) {
        this.drawMiniFactoryTrophy(ctx, sx + 8, fy - 14);
      }
      if (milestones.rocketLaunches > 0) {
        this.drawMiniRocketTrophy(ctx, sx + 28, fy - 14, milestones.rocketLaunches);
      } else {
        // Golden laurel emblem awaiting rocket
        put(sx + 26, fy - 20, 8, 6, BRASS.D);
        put(sx + 27, fy - 19, 6, 4, BRASS.H);
      }
      // Subtle glass hood edge
      put(sx + 4, sy + 4, 1, h - 18, 'rgba(200,236,255,0.4)');
      put(sx + w - 5, sy + 4, 1, h - 18, 'rgba(200,236,255,0.4)');
    }
  }

  private drawMiniVehicleTrophy(ctx: Ctx, x: number, baseY: number, tier: RoomMilestones['vehicleTier']): void {
    const put = brush(ctx);
    // Tiny brass plinth
    put(x - 1, baseY - 2, 16, 2, BRASS.D);
    if (tier === 'trike') {
      // Mint green electric trike
      put(x, baseY - 6, 7, 3, '#6CCB9C');
      put(x + 1, baseY - 7, 5, 1, '#C8F4DC');
      put(x + 7, baseY - 8, 4, 5, '#3E9A72');
      put(x + 1, baseY - 3, 2, 2, RUBBER.L);
      put(x + 9, baseY - 3, 2, 2, RUBBER.L);
    } else if (tier === 'microvan') {
      // Cream + blue stripe microvan
      put(x, baseY - 9, 13, 6, '#EDEAE0');
      put(x, baseY - 9, 13, 1, '#FFFFFF');
      put(x, baseY - 5, 13, 1, '#2E86C8');
      put(x + 9, baseY - 8, 3, 2, GLASS.L);
      put(x + 2, baseY - 3, 2, 2, RUBBER.L);
      put(x + 9, baseY - 3, 2, 2, RUBBER.L);
    } else {
      // Amber cargo box truck
      put(x - 1, baseY - 10, 10, 7, '#F4B840');
      put(x - 1, baseY - 10, 10, 1, '#FFE29A');
      put(x + 9, baseY - 8, 5, 5, '#C98A1E');
      put(x + 10, baseY - 7, 3, 2, GLASS.L);
      put(x + 1, baseY - 3, 2, 2, RUBBER.L);
      put(x + 10, baseY - 3, 2, 2, RUBBER.L);
    }
  }

  private drawMiniFactoryTrophy(ctx: Ctx, x: number, baseY: number): void {
    const put = brush(ctx);
    put(x - 1, baseY - 2, 14, 2, METAL.D);
    put(x, baseY - 8, 11, 6, '#9AA6B4');
    put(x, baseY - 9, 4, 1, '#5FA6CC'); // sawtooth roof skylight
    put(x + 5, baseY - 9, 4, 1, '#5FA6CC');
    put(x + 8, baseY - 13, 2, 5, '#C9D3DC'); // mini chimney
    put(x + 2, baseY - 6, 2, 2, '#FFE08A');
    put(x + 5, baseY - 6, 2, 2, '#FFE08A');
  }

  private drawMiniRocketTrophy(ctx: Ctx, x: number, baseY: number, launches: number): void {
    const put = brush(ctx);
    const pedestalColor = launches >= 3 ? BRASS.L : METAL.L;
    put(x - 2, baseY - 2, 10, 2, pedestalColor);
    // Fins
    put(x, baseY - 5, 2, 3, '#E85E3A');
    put(x + 4, baseY - 5, 2, 3, '#C04426');
    // Body
    put(x + 1, baseY - 12, 4, 10, '#E8EEF4');
    put(x + 3, baseY - 12, 2, 10, '#FFFFFF');
    // Nosecone
    put(x + 2, baseY - 14, 2, 2, '#E85E3A');
    put(x + 2, baseY - 15, 1, 1, '#FF9E6E');
    // Window porthole
    put(x + 2, baseY - 10, 2, 2, '#5FA6CC');
    // Launch pips on pedestal (up to 4)
    const pips = Math.min(4, launches);
    for (let i = 0; i < pips; i++) {
      put(x - 1 + i * 2, baseY - 1, 1, 1, '#FFF3A0');
    }
  }

  private drawDeskSlot(
    ctx: Ctx,
    tier: RoomTier,
    lighting: WindowLightingState,
    t: number,
    reducedMotion: boolean,
  ): void {
    const put = brush(ctx);
    const fy = ROOM_INTERIOR.floorY;
    const dx = 104;

    if (tier === 0) {
      // Tier 0: Folding camp table + old laptop + ceramic coffee mug
      const ty = fy - 18;
      // Crossed folding steel legs
      put(dx + 6, ty + 3, 2, 15, METAL.D);
      put(dx + 38, ty + 3, 2, 15, METAL.D);
      put(dx + 8, ty + 10, 30, 1, METAL.D);
      // Table top
      put(dx + 2, ty, 42, 3, '#E6D6BC');
      put(dx + 2, ty, 42, 1, '#FFF6E6');
      put(dx + 2, ty + 3, 42, 1, '#9C8A70');
      // Laptop
      put(dx + 14, ty - 2, 14, 2, METAL.L);
      put(dx + 20, ty - 10, 10, 8, METAL.D);
      put(dx + 21, ty - 9, 8, 6, '#3C6E98');
      put(dx + 22, ty - 7, 5, 1, '#8CE0B0');
      // Mug + steam
      put(dx + 7, ty - 4, 4, 4, '#FFFFFF');
      put(dx + 11, ty - 3, 1, 2, '#C9D3DC');
      const steamY = reducedMotion ? 0 : Math.floor(t * 2.5) % 3;
      put(dx + 8, ty - 6 - steamY, 1, 2, 'rgba(255,255,255,0.65)');
      // Simple folding stool beside desk
      put(dx - 8, fy - 11, 10, 2, WOOD_WARM.L);
      put(dx - 7, fy - 9, 2, 9, METAL.D);
      put(dx - 1, fy - 9, 2, 9, METAL.D);
    } else if (tier === 1) {
      // Tier 1: Ergonomic dual-monitor trading desk + swivel chair
      const ty = fy - 20;
      put(dx + 4, ty + 3, 4, 17, METAL.O);
      put(dx + 42, ty + 3, 4, 17, METAL.O);
      put(dx, ty, 50, 3, WOOD_WARM.L);
      put(dx, ty, 50, 1, WOOD_WARM.H);
      put(dx, ty + 3, 50, 1, WOOD_WARM.D);
      // Monitor stand + dual monitors
      put(dx + 16, ty - 4, 2, 4, METAL.D);
      put(dx + 32, ty - 4, 2, 4, METAL.D);
      this.drawMonitorScreen(ctx, dx + 8, ty - 14, 17, 10, t, reducedMotion, false);
      this.drawMonitorScreen(ctx, dx + 27, ty - 14, 17, 10, t + 1.5, reducedMotion, true);
      // Small desk lamp
      put(dx + 2, ty - 9, 2, 9, BRASS.D);
      put(dx + 1, ty - 11, 6, 3, BRASS.L);
      if (lighting.interiorLampOn) {
        put(dx + 2, ty - 8, 4, 2, '#FFE08A');
      }
      // Ergonomic task chair left edge
      put(dx - 9, fy - 16, 3, 10, '#3C4658');
      put(dx - 9, fy - 11, 11, 2, '#3C4658');
      put(dx - 4, fy - 9, 2, 7, METAL.D);
      put(dx - 8, fy - 2, 10, 2, RUBBER.L);
    } else if (tier === 2) {
      // Tier 2: Custom walnut command console + triple monitor array + brass lamp
      const ty = fy - 21;
      // Solid walnut drawer pedestals
      put(dx, ty + 3, 12, 18, WOOD_DARK.L);
      put(dx + 1, ty + 5, 10, 4, WOOD_DARK.D);
      put(dx + 4, ty + 7, 4, 1, BRASS.L);
      put(dx + 1, ty + 11, 10, 4, WOOD_DARK.D);
      put(dx + 4, ty + 13, 4, 1, BRASS.L);
      put(dx + 40, ty + 3, 12, 18, WOOD_DARK.L);
      put(dx + 41, ty + 5, 10, 4, WOOD_DARK.D);
      put(dx + 44, ty + 7, 4, 1, BRASS.L);
      // Heavy walnut slab top
      put(dx - 2, ty, 56, 3, WOOD_DARK.L);
      put(dx - 2, ty, 56, 1, WOOD_WARM.H);
      put(dx - 2, ty + 3, 56, 1, WOOD_DARK.O);
      // Triple curved command screens
      this.drawMonitorScreen(ctx, dx + 4, ty - 14, 14, 10, t, reducedMotion, false);
      this.drawMonitorScreen(ctx, dx + 19, ty - 16, 16, 12, t + 0.8, reducedMotion, true);
      this.drawMonitorScreen(ctx, dx + 36, ty - 14, 14, 10, t + 1.9, reducedMotion, false);
      // Brass banker lamp on edge
      put(dx - 1, ty - 7, 2, 7, BRASS.L);
      put(dx - 2, ty - 9, 5, 2, '#2E8A62');
      if (lighting.interiorLampOn) {
        put(dx - 1, ty - 7, 3, 1, '#FFE69C');
      }
      // Leather chair
      put(dx - 10, fy - 22, 4, 14, '#563826');
      put(dx - 10, fy - 12, 12, 3, '#6E4630');
      put(dx - 5, fy - 9, 2, 7, BRASS.D);
      put(dx - 9, fy - 2, 10, 2, RUBBER.L);
    } else {
      // Tier 3: Holographic aerospace mission desk
      const ty = fy - 21;
      // Sleek white-composite console wings
      put(dx, ty + 3, 54, 18, '#2C3A50');
      put(dx + 2, ty + 6, 50, 12, '#1E2A3C');
      put(dx + 6, ty + 10, 42, 1, '#4CD8E8'); // glowing cyan accent strip
      put(dx - 2, ty, 58, 3, '#DCE6F0');
      put(dx - 2, ty, 58, 1, '#FFFFFF');
      put(dx - 2, ty + 3, 58, 1, '#7A90A8');
      // Embedded side mission screens
      this.drawMonitorScreen(ctx, dx + 2, ty - 10, 14, 8, t, reducedMotion, false);
      this.drawMonitorScreen(ctx, dx + 38, ty - 10, 14, 8, t + 1.2, reducedMotion, true);
      // Center holographic emitter pad + animated rocket trajectory arc!
      put(dx + 20, ty - 1, 14, 1, '#68ECFF');
      const bob = reducedMotion ? 0 : Math.round(Math.sin(t * 2.4));
      const holoAlpha = lighting.interiorLampOn ? 0.56 : 0.34;
      put(dx + 19, ty - 18 + bob, 16, 14, rgb([72, 224, 248], holoAlpha * 0.45));
      // Orbit ring pixels
      put(dx + 21, ty - 11 + bob, 12, 1, rgb([156, 248, 255], holoAlpha));
      put(dx + 23, ty - 14 + bob, 8, 1, rgb([156, 248, 255], holoAlpha));
      put(dx + 23, ty - 8 + bob, 8, 1, rgb([156, 248, 255], holoAlpha));
      // Tiny holo rocket ascending arc
      const rDot = reducedMotion ? 2 : Math.floor(t * 3) % 5;
      put(dx + 24 + rDot, ty - 8 - rDot * 2 + bob, 2, 2, '#FFFFFF');
      // Sleek mission director chair
      put(dx - 9, fy - 24, 3, 15, '#D4DEE8');
      put(dx - 9, fy - 12, 12, 3, '#3C547E');
      put(dx - 4, fy - 9, 2, 7, METAL.L);
      put(dx - 8, fy - 2, 10, 2, METAL.D);
    }
  }

  private drawMonitorScreen(
    ctx: Ctx,
    x: number,
    y: number,
    w: number,
    h: number,
    t: number,
    reducedMotion: boolean,
    isGreenChart: boolean,
  ): void {
    const put = brush(ctx);
    put(x, y, w, h, '#222A38');
    put(x + 1, y + 1, w - 2, h - 2, '#132030');
    // Subtle chart bars animated gently
    const barColor = isGreenChart ? '#5CE09A' : '#64C8F4';
    const bars = Math.max(2, Math.floor((w - 4) / 3));
    for (let i = 0; i < bars; i++) {
      const wave = reducedMotion ? 0.5 : 0.5 + 0.45 * Math.sin(t * 1.8 + i * 1.1);
      const bh = Math.max(1, Math.round(wave * (h - 4)));
      put(x + 2 + i * 3, y + h - 2 - bh, 2, bh, barColor);
    }
    // Status dot
    put(x + w - 2, y + 1, 1, 1, '#FFE08A');
  }

  private drawDecorSlot(
    ctx: Ctx,
    tier: RoomTier,
    lighting: WindowLightingState,
    t: number,
    reducedMotion: boolean,
  ): void {
    const put = brush(ctx);
    const fy = ROOM_INTERIOR.floorY;
    const x = 168;

    if (tier === 0) {
      // Tier 0: Small terracotta potted cactus on wooden crate
      put(x + 10, fy - 8, 16, 8, WOOD_WARM.L);
      put(x + 10, fy - 8, 16, 1, WOOD_WARM.H);
      put(x + 10, fy - 1, 16, 1, WOOD_WARM.D);
      // Terracotta pot
      put(x + 14, fy - 14, 8, 6, '#C86E4E');
      put(x + 13, fy - 15, 10, 2, '#DE8866');
      // Cactus
      put(x + 16, fy - 24, 4, 9, PLANT.L);
      put(x + 18, fy - 24, 2, 9, PLANT.H);
      put(x + 14, fy - 21, 2, 3, PLANT.L);
      put(x + 20, fy - 22, 2, 3, PLANT.D);
    } else if (tier === 1) {
      // Tier 1: Warm brass floor lamp + lush monstera
      // Floor lamp
      put(x + 4, fy - 2, 10, 2, BRASS.D);
      put(x + 8, fy - 42, 2, 40, BRASS.L);
      put(x + 2, fy - 48, 14, 7, lighting.interiorLampOn ? '#FFE29A' : '#EDE4CC');
      put(x + 3, fy - 48, 12, 1, '#FFFFFF');
      put(x + 2, fy - 41, 14, 1, BRASS.D);
      // Lush monstera plant in ceramic pot
      put(x + 22, fy - 10, 12, 10, '#E8E2D8');
      put(x + 21, fy - 11, 14, 2, '#FFFFFF');
      put(x + 27, fy - 24, 2, 13, PLANT.D);
      put(x + 22, fy - 22, 6, 5, PLANT.L);
      put(x + 28, fy - 26, 7, 5, PLANT.H);
      put(x + 25, fy - 30, 6, 5, PLANT.L);
      put(x + 30, fy - 20, 6, 4, PLANT.D);
    } else if (tier === 2) {
      // Tier 2: Espresso bar cart + hanging trailing plants
      // Cart base
      put(x + 4, fy - 20, 32, 20, WOOD_DARK.L);
      put(x + 4, fy - 20, 32, 2, WOOD_WARM.H);
      put(x + 6, fy - 12, 28, 1, WOOD_DARK.D);
      put(x + 8, fy - 8, 8, 5, '#EDEAE0'); // cups stacked
      put(x + 22, fy - 8, 10, 6, '#B8844A'); // coffee bag
      // Espresso machine on top
      put(x + 8, fy - 34, 18, 14, METAL.L);
      put(x + 8, fy - 34, 18, 2, METAL.H);
      put(x + 12, fy - 27, 8, 5, RUBBER.D);
      put(x + 14, fy - 24, 4, 3, '#FFFFFF'); // espresso cup
      put(x + 22, fy - 30, 2, 2, '#6CE09A'); // ready LED
      const steam = reducedMotion ? 0 : Math.floor(t * 2.5) % 4;
      put(x + 16, fy - 36 - steam, 1, 2, 'rgba(255,255,255,0.6)');
      // Hanging trailing vine from ceiling
      const vx = x + 30;
      put(vx + 2, ROOM_INTERIOR.top, 1, 10, METAL.D);
      put(vx - 1, ROOM_INTERIOR.top + 10, 7, 5, '#C86E4E');
      const sway = reducedMotion ? 0 : Math.round(Math.sin(t * 1.4));
      put(vx - 2 + sway, ROOM_INTERIOR.top + 15, 3, 6, PLANT.L);
      put(vx + 3 + sway, ROOM_INTERIOR.top + 15, 3, 9, PLANT.H);
      put(vx + 1, ROOM_INTERIOR.top + 15, 2, 12, PLANT.D);
    } else {
      // Tier 3: Glowing bay aquarium on dark cabinet with animated fish + bubbles
      const ax = x + 2;
      const ay = fy - 38;
      // Cabinet stand
      put(ax, fy - 18, 40, 18, '#26303E');
      put(ax, fy - 18, 40, 1, '#4A5E76');
      put(ax + 19, fy - 14, 1, 10, '#141B24');
      // Aquarium tank glass
      put(ax, ay, 40, 20, '#1A4E74');
      put(ax + 1, ay + 1, 38, 18, lighting.interiorLampOn ? '#1F7FB8' : '#2E9FCF');
      put(ax + 1, ay + 1, 38, 2, '#8CE8FF'); // light bar shimmer
      // Sand bed & coral plants
      put(ax + 1, ay + 16, 38, 3, '#E6D3A0');
      put(ax + 6, ay + 11, 2, 5, PLANT.L);
      put(ax + 9, ay + 12, 2, 4, PLANT.H);
      put(ax + 30, ay + 10, 2, 6, '#F07060');
      // 3 animated pixel fish
      const f1 = ax + 4 + Math.round(((reducedMotion ? 8 : t * 6) % 28));
      const f2 = ax + 32 - Math.round(((reducedMotion ? 10 : t * 4.5 + 8) % 26));
      put(f1, ay + 6, 3, 2, '#FFB85C');
      put(f1 - 1, ay + 6, 1, 1, '#FF8C42');
      put(f2, ay + 11, 3, 2, '#FFE88A');
      put(f2 + 3, ay + 11, 1, 1, '#FFC84A');
      // Rising bubbles
      const b1 = reducedMotion ? 4 : Math.floor(t * 4) % 10;
      put(ax + 14, ay + 14 - b1, 1, 1, '#E6FBFF');
      put(ax + 26, ay + 15 - ((b1 + 5) % 10), 1, 1, '#E6FBFF');
      // Tank frame border
      put(ax, ay, 40, 1, METAL.O);
      put(ax, ay + 19, 40, 1, METAL.O);
      put(ax, ay, 1, 20, METAL.O);
      put(ax + 39, ay, 1, 20, METAL.O);
    }
  }

  private drawWallArt(ctx: Ctx, x: number, y: number): void {
    const put = brush(ctx);
    put(x, y, 22, 16, WOOD_DARK.L);
    put(x + 1, y + 1, 20, 14, '#5FB4F0');
    put(x + 1, y + 8, 20, 7, '#1F7FB8');
    put(x + 13, y + 3, 4, 4, '#FFD98A');
    put(x + 1, y + 11, 8, 4, '#F4B840');
  }

  /**
   * Draw Hero '阿淘' at 20x30 LP scale (matching `v2-redesign-spec.md` §2.3).
   */
  private drawHero(
    ctx: Ctx,
    baseX: number,
    baseY: number,
    outfitTier: RoomTier,
    anim: HeroAnimationState,
    lighting: WindowLightingState,
    reducedMotion: boolean,
  ): void {
    const put = brush(ctx);
    const outfit = OUTFIT_JACKETS[outfitTier];
    const x = Math.round(baseX);
    const y = Math.round(baseY + anim.jumpOffsetY);
    const bob = anim.breathingOffsetY;

    // Ground contact shadow ellipse on floor
    disk(ctx, x + 10, ROOM_INTERIOR.floorY, 7, 'rgba(30,44,68,0.28)');

    // Optional hover ring cue (subtle crisp pixel highlight dots near feet)
    if (this.hoveringHero) {
      put(x + 2, ROOM_INTERIOR.floorY - 1, 16, 1, 'rgba(255,220,118,0.85)');
    }

    // 1. Hair + back locks
    put(x + 4, y + 4 + bob, 4, 6, HAIR.L);
    put(x + 3, y + 6 + bob, 2, 4, HAIR.D);

    // 2. Cap / Hair crown (y: 0..5)
    if (outfit.hasCap) {
      put(x + 4, y + bob, 11, 5, outfit.hat.L);
      put(x + 5, y + bob, 9, 1, outfit.hat.H);
      put(x + 4, y + bob, 1, 5, outfit.hat.O);
      // Cap visor facing direction
      if (anim.facingRight) {
        put(x + 13, y + 3 + bob, 5, 2, outfit.hat.D);
        put(x + 14, y + 3 + bob, 4, 1, outfit.hat.H);
      } else {
        put(x + 2, y + 3 + bob, 5, 2, outfit.hat.D);
      }
    } else {
      // Styled executive / aerospace director hair
      put(x + 4, y + 1 + bob, 11, 4, outfit.hat.L);
      put(x + 6, y + 1 + bob, 7, 1, outfit.hat.H);
      put(x + 13, y + 2 + bob, 2, 2, outfit.hat.D);
    }

    // 3. Face (6,5,8,7)
    put(x + 6, y + 5 + bob, 8, 7, SKIN.L);
    put(x + 13, y + 5 + bob, 1, 7, SKIN.H);
    put(x + 6, y + 11 + bob, 8, 1, SKIN.D);
    put(x + 5, y + 7 + bob, 1, 2, SKIN.D); // ear

    // Eyes & blush
    const eyeY = y + 7 + bob;
    if (anim.blinking) {
      put(x + 9, eyeY + 1, 1, 1, SKIN.O);
      put(x + 12, eyeY + 1, 1, 1, SKIN.O);
    } else {
      put(x + 9, eyeY, 1, 2, SKIN.O);
      put(x + 12, eyeY, 1, 2, SKIN.O);
      put(x + 12, eyeY, 1, 1, '#FFFFFF'); // glint
    }
    put(x + 8, y + 9 + bob, 1, 1, 'rgba(242,160,138,0.65)'); // blush
    // Mouth
    if (anim.waveActive) {
      put(x + 10, y + 10 + bob, 3, 1, '#B85A4A'); // happy grin
    } else {
      put(x + 10, y + 10 + bob, 2, 1, SKIN.O);
    }

    // 4. Scarf / Collar (y: 12..14)
    put(x + 5, y + 12 + bob, 10, 2, outfit.trim.L);
    put(x + 6, y + 12 + bob, 8, 1, outfit.trim.H);
    if (outfitTier === 0 || outfitTier === 3) {
      // Scarf tail behind shoulder
      const flutter = reducedMotion ? 0 : Math.floor(Math.sin(anim.steamFrame * 1.6));
      put(x + 2, y + 13 + bob, 3, 2, outfit.trim.D);
      put(x + 1, y + 14 + bob + flutter, 3, 2, outfit.trim.L);
    }

    // 5. Jacket / Torso (4,14,12,10)
    put(x + 4, y + 14 + bob, 12, 10, outfit.jacket.L);
    put(x + 15, y + 14 + bob, 1, 10, outfit.jacket.H);
    put(x + 4, y + 14 + bob, 1, 10, outfit.jacket.D);
    put(x + 4, y + 23 + bob, 12, 1, outfit.jacket.R);
    // Center placket / zipper
    put(x + 10, y + 14 + bob, 1, 10, outfit.jacket.D);
    // Pockets
    put(x + 6, y + 20 + bob, 2, 2, outfit.jacket.D);
    put(x + 12, y + 20 + bob, 2, 2, outfit.jacket.D);
    // Mission patch / badge on tiers 2-3
    if (outfit.hasBadge) {
      put(x + 12, y + 16 + bob, 2, 2, BRASS.H);
    }

    // 6. Animated Arms
    if (anim.action === 'wave') {
      const waveFlip = !reducedMotion && Math.sin(anim.waveProgress * Math.PI * 6) > 0;
      put(x + 15, y + 10 + bob + (waveFlip ? -2 : 0), 3, 6, outfit.jacket.L);
      put(x + 16, y + 8 + bob + (waveFlip ? -2 : 0), 2, 2, SKIN.L);
      // Celebration pixel sparkles!
      if (!reducedMotion && anim.waveProgress < 0.78) {
        put(x + 19, y + 4 + (waveFlip ? -1 : 1), 1, 1, '#FFE88A');
        put(x + 2, y + 3 + (waveFlip ? 1 : -1), 1, 1, '#FFE88A');
        put(x + 17, y + 1, 1, 1, '#FFFFFF');
      }
    } else if (anim.action === 'coffee') {
      // Raising ceramic mug
      put(x + 15, y + 14 + bob, 3, 4, outfit.jacket.L);
      put(x + 15, y + 11 + bob, 3, 3, '#FFFFFF');
      put(x + 16, y + 9 - (anim.steamFrame % 2) + bob, 1, 1, 'rgba(255,255,255,0.75)');
    } else if (anim.action === 'type') {
      // Slight reach toward desk
      const tap = reducedMotion ? 0 : anim.steamFrame % 2;
      put(x + 15, y + 17 + bob + tap, 4, 3, outfit.jacket.L);
      put(x + 18, y + 18 + bob + tap, 2, 2, SKIN.L);
    } else {
      // Relaxed side arms
      put(x + 2, y + 15 + bob, 2, 7, outfit.jacket.D);
      put(x + 16, y + 15 + bob, 2, 7, outfit.jacket.L);
      put(x + 16, y + 21 + bob, 2, 2, SKIN.L);
    }

    // 7. Pants & shoes (5,24,10,6)
    put(x + 5, y + 24, 10, 4, outfit.pants.L);
    put(x + 9, y + 24, 1, 4, outfit.pants.D); // leg gap
    put(x + 14, y + 24, 1, 4, outfit.pants.H);
    // Shoes
    put(x + 5, y + 28, 4, 2, RUBBER.L);
    put(x + 11, y + 28, 4, 2, RUBBER.L);
    put(x + 14, y + 28, 1, 1, RUBBER.H);

    // Subtle warm edge highlight when room lamp is active at night
    if (lighting.interiorLampOn) {
      put(x + 14, y + 5 + bob, 1, 18, 'rgba(255,218,136,0.22)');
    }
  }

  private drawRoomFloorAndBaseboard(ctx: Ctx, wallTier: RoomTier): void {
    const put = brush(ctx);
    const { left, right, floorY, baseboardH } = ROOM_INTERIOR;
    const innerW = right - left;

    // 1. Baseboard along interior back wall above floor
    const baseboardCol = wallTier === 3 ? BRASS.D : wallTier >= 1 ? WOOD_DARK.L : '#B8B0A0';
    put(left, floorY - baseboardH, innerW, baseboardH, baseboardCol);
    put(left, floorY - baseboardH, innerW, 1, wallTier === 3 ? BRASS.H : WOOD_WARM.H);

    // 2. Floor surface (16px plank rhythm)
    const floorSurf =
      wallTier === 0
        ? '#B89E7E'
        : wallTier === 1
          ? '#C89862'
          : wallTier === 2
            ? '#8E6244'
            : '#D8DEE6';
    const floorDark =
      wallTier === 0
        ? '#8E785E'
        : wallTier === 1
          ? '#9C6D40'
          : wallTier === 2
            ? '#64422C'
            : '#A4B0BC';
    put(left, floorY, innerW, 3, floorSurf);
    put(left, floorY, innerW, 1, wallTier === 3 ? '#FFFFFF' : '#EED8BA');
    for (let x = left; x < right; x += 16) {
      put(x, floorY + 1, 1, 2, floorDark);
    }
  }

  private drawCrossSectionFrame(ctx: Ctx, wallTier: RoomTier): void {
    const put = brush(ctx);
    const { left, right, top, floorY } = ROOM_INTERIOR;
    const innerW = right - left;

    // 1. Structural subfloor cross-section slab (y: 97..112)
    put(0, floorY + 3, ROOM_LOGICAL_W, ROOM_LOGICAL_H - (floorY + 3), '#242D3C');
    put(0, floorY + 3, ROOM_LOGICAL_W, 1, '#4A5A70'); // slab top lip
    // Timber floor joists / steel I-beams depending on tier
    if (wallTier <= 1) {
      for (let x = 12; x < ROOM_LOGICAL_W - 12; x += 24) {
        put(x, floorY + 6, 6, 6, '#5A4230');
        put(x, floorY + 6, 6, 1, '#7A5E44');
      }
    } else {
      // Industrial steel I-beam cut cross-section
      put(6, floorY + 7, innerW, 2, '#5C6A7E');
      put(6, floorY + 11, innerW, 2, '#3C4858');
      for (let x = 14; x < ROOM_LOGICAL_W - 14; x += 32) {
        put(x, floorY + 7, 3, 6, '#7C8A9E');
      }
    }

    // 2. Ceiling slab cross-section (y: 0..8)
    put(0, 0, ROOM_LOGICAL_W, top, '#242D3C');
    put(left, top - 1, innerW, 1, '#4A5A70');

    // 3. Left & right structural exterior cut walls
    put(0, 0, left, ROOM_LOGICAL_H, '#1F2836');
    put(left - 1, top, 1, floorY - top, '#46566E');
    put(right, 0, ROOM_LOGICAL_W - right, ROOM_LOGICAL_H, '#1F2836');
    put(right, top, 1, floorY - top, '#344256');
  }
}

function mixColor(a: RGB, b: RGB, t: number): RGB {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
