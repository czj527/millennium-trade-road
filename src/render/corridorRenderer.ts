/**
 * Phase B Corridor Camera (全线走廊视角) + Reusable Rocket Launch & Vertical Recovery
 * standalone Canvas 2D pixel renderer (`src/render/corridorRenderer.ts`).
 *
 * Strict 2D side-view perspective, integer-pixel crispness (`imageSmoothingEnabled = false`),
 * synchronized day/night atmosphere from `lighting.ts`, and interactive hit testing so
 * clicking the vehicle returns to Follow Cam and clicking room / factory / rocket opens
 * the matching Phase B panel.
 */

import type { CityId, GoodId } from '../core/balance';
import {
  AMBIENCES,
  blendAmbience,
  mixRgb,
  rgb,
  type AmbienceId,
  type AmbienceProfile,
  type RGB,
} from './lighting';
import { brush, dice, disk, type Ctx } from './sky';

export type CorridorVehicleTier = 'trike' | 'microvan' | 'box-truck';
export type CorridorVehicleStatus = 'docked' | 'traveling' | 'arriving';
export type CorridorRocketStage = 0 | 1 | 2 | 3;
export type CorridorRocketPhase = 'idle' | 'countdown' | 'launching' | 'landing';
export type CorridorHitTarget = 'vehicle' | 'factory' | 'rocket' | 'room';

export interface CorridorRenderState {
  simTimeMs: number;
  ambience: AmbienceId;
  lighting?: AmbienceProfile;
  vehicle: {
    tier: CorridorVehicleTier;
    status: CorridorVehicleStatus;
    fromCity: CityId;
    toCity: CityId;
    currentCity: CityId;
    progress: number;
    cargoGoodId: GoodId | null;
    autopilotActive: boolean;
  };
  factoryBuilt: boolean;
  factoryProgress: number;
  roomUpgradeLevel: number;
  rocket: {
    stage: CorridorRocketStage;
    phase: CorridorRocketPhase;
    phaseProgress: number;
    launches: number;
  };
  reducedMotion: boolean;
  lowPower: boolean;
}

export interface CorridorRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CorridorHitResult {
  target: CorridorHitTarget | null;
}

export interface CorridorLayout {
  logW: number;
  logH: number;
  scale: number;
  horizonY: number;
  seaBottomY: number;
  sidewalkY: number;
  roadTopY: number;
  roadBottomY: number;
  wheelY: number;
  cityX: Record<CityId, number>;
  roomAnchorX: number;
  factoryAnchorX: number;
  padAnchorX: number;
  hitRects: Record<Exclude<CorridorHitTarget, 'vehicle'>, CorridorRect>;
}

export interface VehicleTransform {
  x: number;
  y: number;
  w: number;
  h: number;
  facing: 1 | -1;
  moving: boolean;
  wheelFrame: number;
  hitRect: CorridorRect;
}

export interface RocketTransform {
  visible: boolean;
  mode: 'none' | 'stacked' | 'booster';
  x: number;
  baseY: number;
  topY: number;
  bodyH: number;
  bodyW: number;
  armRetract: number; // 0 = clamped, 1 = fully retracted
  legDeploy: number; // 0 = folded, 1 = deployed
  plumeStrength: number; // 0..1
  ventingSteam: boolean;
  baseSmokeStrength: number; // 0..1
  warningBlink: boolean;
  shimmerX: number;
  touchdownGlow: number; // 0..1
  confettiStrength: number; // 0..1
}

export interface CorridorRenderMetrics {
  cssW: number;
  cssH: number;
  dpr: number;
  dispW: number;
  dispH: number;
  logW: number;
  logH: number;
  scale: number;
}

/** Target logical pixel height for crisp 140–184px dock and full-mode strip rendering. */
export const CORRIDOR_TARGET_LH = 96;
export const CORRIDOR_MIN_LH = 84;

/** Normalized horizontal positions for cities & landmarks along the panoramic strip. */
export const CORRIDOR_X_FRAC = {
  alley: 0.12,
  room: 0.165,
  night: 0.31,
  factory: 0.44,
  tidal: 0.575,
  glass: 0.735,
  rocket: 0.89,
} as const;

const VEHICLE_DIMS: Record<CorridorVehicleTier, { w: number; h: number }> = {
  trike: { w: 14, h: 9 },
  microvan: { w: 18, h: 10 },
  'box-truck': { w: 24, h: 12 },
};

const CARGO_COLORS: Record<GoodId, string> = {
  'tea-base': '#72b868',
  'blind-boxes': '#f082a8',
  'used-gpu': '#64a8e8',
  'reclaimed-cells': '#5cc8b2',
  'data-cables': '#8f9de0',
  'night-snacks': '#f4a852',
  'portable-power': '#e8c84a',
  'compute-chips': '#5ad0f0',
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function clamp01(v: number): number {
  return clamp(v, 0, 1);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Picks the largest clean integer pixel scale so logical height stays crisp around 84–118 LP
 * for both 140–184px bottom docks (at 100%/125%/150%/200% DPI) and taller full-mode strips.
 */
export function computeIntegerScale(
  dispH: number,
  targetLH = CORRIDOR_TARGET_LH,
  minLH = CORRIDOR_MIN_LH,
): number {
  const h = Math.max(1, Math.round(dispH));
  const maxScale = Math.max(1, Math.floor(h / minLH));
  let bestScale = 1;
  let bestErr = Number.POSITIVE_INFINITY;
  for (let s = 1; s <= maxScale; s++) {
    const lh = h / s;
    const err = Math.abs(lh - targetLH);
    if (err < bestErr || (err === bestErr && s > bestScale)) {
      bestErr = err;
      bestScale = s;
    }
  }
  return bestScale;
}

/**
 * Computes full-corridor logical pixel metrics and exact integer scaling factor.
 */
export function computeCorridorMetrics(cssW: number, cssH: number, dpr = 1): CorridorRenderMetrics {
  const safeCssW = Math.max(160, Math.round(cssW));
  const safeCssH = Math.max(84, Math.round(cssH));
  const safeDpr = clamp(dpr || 1, 1, 3);
  const dispW = Math.max(1, Math.round(safeCssW * safeDpr));
  const dispH = Math.max(1, Math.round(safeCssH * safeDpr));
  const scale = computeIntegerScale(dispH);
  const logW = Math.max(160, Math.ceil(dispW / scale));
  const logH = Math.max(80, Math.ceil(dispH / scale));
  return {
    cssW: safeCssW,
    cssH: safeCssH,
    dpr: safeDpr,
    dispW,
    dispH,
    logW,
    logH,
    scale,
  };
}

/**
 * Deterministic corridor layout geometry in logical pixel space (strictly 2D side-view).
 */
export function computeCorridorLayout(logW: number, logH: number, scale = 1): CorridorLayout {
  const w = Math.max(160, Math.round(logW));
  const h = Math.max(80, Math.round(logH));

  const roadBottomY = h - 2;
  const roadTopY = h - 14;
  const sidewalkY = roadTopY - 2;
  const wheelY = roadTopY + 9;
  const seaBottomY = sidewalkY;
  const horizonY = Math.max(24, Math.round(sidewalkY - Math.max(16, Math.min(26, h * 0.24))));

  const cityX: Record<CityId, number> = {
    alley: Math.round(w * CORRIDOR_X_FRAC.alley),
    night: Math.round(w * CORRIDOR_X_FRAC.night),
    tidal: Math.round(w * CORRIDOR_X_FRAC.tidal),
    glass: Math.round(w * CORRIDOR_X_FRAC.glass),
  };

  // Player HQ / personal room sits right alongside Alley Wholesale Market
  const roomOffset = Math.max(24, Math.min(38, Math.round(w * 0.056)));
  const roomAnchorX = clamp(cityX.alley + roomOffset, 48, Math.round(cityX.night - 28));
  const factoryAnchorX = Math.round(w * CORRIDOR_X_FRAC.factory);
  const padAnchorX = Math.round(w * CORRIDOR_X_FRAC.rocket);

  // Interactive hit regions (generous padding so miniature silhouettes stay easy to click)
  const roomHalfW = Math.max(11, Math.min(18, Math.round(w * 0.025)));
  const factoryHalfW = Math.max(16, Math.min(26, Math.round(w * 0.036)));
  const padHalfW = Math.max(18, Math.min(28, Math.round(w * 0.042)));

  const hitRects: Record<Exclude<CorridorHitTarget, 'vehicle'>, CorridorRect> = {
    room: {
      x: roomAnchorX - roomHalfW,
      y: Math.max(6, sidewalkY - 38),
      w: roomHalfW * 2,
      h: 40,
    },
    factory: {
      x: factoryAnchorX - factoryHalfW,
      y: Math.max(6, sidewalkY - 38),
      w: factoryHalfW * 2,
      h: 40,
    },
    rocket: {
      x: padAnchorX - padHalfW,
      y: Math.max(4, sidewalkY - 58),
      w: padHalfW * 2,
      h: 60,
    },
  };

  return {
    logW: w,
    logH: h,
    scale,
    horizonY,
    seaBottomY,
    sidewalkY,
    roadTopY,
    roadBottomY,
    wheelY,
    cityX,
    roomAnchorX,
    factoryAnchorX,
    padAnchorX,
    hitRects,
  };
}

/**
 * Computes the vehicle's logical pixel position, heading, animation frame, and click hitbox.
 */
export function computeVehicleTransform(
  vehicle: CorridorRenderState['vehicle'],
  layout: CorridorLayout,
  simTimeMs: number,
  reducedMotion: boolean,
): VehicleTransform {
  const dims = VEHICLE_DIMS[vehicle.tier];
  const fromX = layout.cityX[vehicle.fromCity];
  const toX = layout.cityX[vehicle.toCity];
  const curX = layout.cityX[vehicle.currentCity];

  let x = curX;
  let facing: 1 | -1 = 1;
  let moving = false;

  if (vehicle.status === 'traveling') {
    const t = clamp01(vehicle.progress);
    x = lerp(fromX, toX, t);
    facing = toX >= fromX ? 1 : -1;
    moving = fromX !== toX;
  } else {
    // Keep last heading natural when arriving/docked at the easternmost city
    if (vehicle.toCity !== vehicle.fromCity) {
      facing = toX >= fromX ? 1 : -1;
    } else if (vehicle.currentCity === 'glass') {
      facing = -1;
    }
    moving = vehicle.status === 'arriving';
  }

  const rx = Math.round(x);
  const bob = moving && !reducedMotion ? (Math.floor(simTimeMs / 180) % 2 === 0 ? 0 : -1) : 0;
  const ry = layout.wheelY + bob;
  const wheelFrame = moving && !reducedMotion ? Math.floor(simTimeMs / 110) % 4 : 0;

  // Slightly generous hit rect for effortless click-to-follow-cam
  const hitPadX = 6;
  const hitPadY = 6;
  return {
    x: rx,
    y: ry,
    w: dims.w,
    h: dims.h,
    facing,
    moving,
    wheelFrame,
    hitRect: {
      x: rx - Math.ceil(dims.w / 2) - hitPadX,
      y: ry - dims.h - hitPadY,
      w: dims.w + hitPadX * 2,
      h: dims.h + hitPadY + 3,
    },
  };
}

/**
 * Computes rocket position, gantry arm retraction, leg deployment, retro-burn, and effects
 * across construction stages 0..3 and flight phases (`idle`, `countdown`, `launching`, `landing`).
 */
export function computeRocketTransform(
  rocket: CorridorRenderState['rocket'],
  padX: number,
  padY: number,
  simTimeMs: number,
  reducedMotion: boolean,
): RocketTransform {
  const stage = rocket.stage;
  const phase = rocket.phase;
  const p = clamp01(rocket.phaseProgress);

  const stackedH = 38;
  const boosterH = 26;
  const bodyW = 7;

  const base: RocketTransform = {
    visible: stage >= 2 || phase !== 'idle',
    mode: phase === 'landing' ? 'booster' : 'stacked',
    x: padX,
    baseY: padY,
    topY: padY - (phase === 'landing' ? boosterH : stackedH),
    bodyH: phase === 'landing' ? boosterH : stackedH,
    bodyW,
    armRetract: 0,
    legDeploy: 0,
    plumeStrength: 0,
    ventingSteam: stage === 3 && phase === 'idle',
    baseSmokeStrength: 0,
    warningBlink: false,
    shimmerX: 0,
    touchdownGlow: 0,
    confettiStrength: 0,
  };

  if (phase === 'idle') {
    return base;
  }

  if (phase === 'countdown') {
    const blink = reducedMotion ? true : Math.floor(simTimeMs / 260) % 2 === 0;
    return {
      ...base,
      visible: true,
      mode: 'stacked',
      bodyH: stackedH,
      topY: padY - stackedH,
      armRetract: clamp01(p * 1.35),
      plumeStrength: p > 0.78 ? clamp01((p - 0.78) / 0.22) * 0.55 : 0,
      ventingSteam: true,
      baseSmokeStrength: 0.25 + p * 0.75,
      warningBlink: blink,
      shimmerX:
        !reducedMotion && p > 0.8 ? (Math.floor(simTimeMs / 90) % 2 === 0 ? -1 : 1) : 0,
    };
  }

  if (phase === 'launching') {
    // Accelerate smoothly upward past the top edge of the strip
    const riseDistance = padY + stackedH + 28;
    const ease = Math.pow(p, 2.35);
    const baseY = Math.round(padY - ease * riseDistance);
    const shimmer =
      !reducedMotion && p < 0.72
        ? Math.round(Math.sin(simTimeMs * 0.065) * (1 - p * 0.6))
        : 0;
    return {
      ...base,
      visible: true,
      mode: 'stacked',
      baseY,
      topY: baseY - stackedH,
      bodyH: stackedH,
      armRetract: 1,
      legDeploy: 0,
      plumeStrength: clamp01(0.75 + Math.sin(p * Math.PI) * 0.25),
      ventingSteam: false,
      baseSmokeStrength: clamp01(1 - p * 1.25),
      warningBlink: !reducedMotion ? Math.floor(simTimeMs / 220) % 2 === 0 : true,
      shimmerX: shimmer,
    };
  }

  // phase === 'landing' — vertical first-stage recovery sequence
  const startY = -(boosterH + 18);
  const descendT = clamp01(p / 0.88);
  // Smooth braking curve toward touchdown at p = 0.88
  const eased = 1 - Math.pow(1 - descendT, 2.15);
  const baseY = Math.round(lerp(startY, padY, eased));
  const retroActive = p >= 0.32 && p < 0.9;
  const plumeStrength = retroActive
    ? clamp01(Math.sin(((p - 0.32) / 0.58) * Math.PI) * 0.85 + 0.2)
    : 0;
  const legDeploy = clamp01((p - 0.56) / 0.28);
  const touchdown = p >= 0.84;
  const touchdownGlow = touchdown ? clamp01(1 - Math.abs(p - 0.9) / 0.14) : 0;
  const confettiStrength =
    p >= 0.86 ? clamp01(1 - Math.max(0, p - 0.92) / 0.18) : 0;

  return {
    ...base,
    visible: true,
    mode: 'booster',
    baseY,
    topY: baseY - boosterH,
    bodyH: boosterH,
    armRetract: 1,
    legDeploy,
    plumeStrength,
    ventingSteam: false,
    baseSmokeStrength: p >= 0.72 ? clamp01((p - 0.72) / 0.18) * (1 - clamp01((p - 0.9) / 0.1)) : 0,
    warningBlink: p < 0.92 ? (reducedMotion ? true : Math.floor(simTimeMs / 280) % 2 === 0) : false,
    shimmerX:
      !reducedMotion && retroActive && p < 0.86
        ? Math.round(Math.sin(simTimeMs * 0.07) * 0.6)
        : 0,
    touchdownGlow,
    confettiStrength,
  };
}

/**
 * Pure hit test helper in logical pixel coordinates.
 * Priority: vehicle (Follow Cam) -> rocket -> room -> factory -> null.
 */
export function hitTestCorridor(
  lpX: number,
  lpY: number,
  layout: CorridorLayout,
  vehicleHitRect: CorridorRect | null,
): CorridorHitResult {
  if (vehicleHitRect && pointInRect(lpX, lpY, vehicleHitRect)) {
    return { target: 'vehicle' };
  }
  const order: Array<Exclude<CorridorHitTarget, 'vehicle'>> = ['rocket', 'room', 'factory'];
  for (const key of order) {
    if (pointInRect(lpX, lpY, layout.hitRects[key])) {
      return { target: key };
    }
  }
  return { target: null };
}

function pointInRect(x: number, y: number, r: CorridorRect): boolean {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

/**
 * Builds deterministic ambience-tinted architectural color helpers.
 */
function shadeForAmbience(base: RGB, profile: AmbienceProfile, amount: number): RGB {
  return mixRgb(base, profile.shadeCool, clamp01(profile.shadeCoolAlpha * amount));
}

function litForAmbience(base: RGB, profile: AmbienceProfile, amount: number): RGB {
  return mixRgb(base, profile.litWarm, clamp01(profile.litWarmAlpha * amount));
}

interface PuffParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
}

function drawSkyAndBay(
  ctx: Ctx,
  layout: CorridorLayout,
  profile: AmbienceProfile,
  timeSec: number,
  reducedMotion: boolean,
  lowPower: boolean,
): void {
  const put = brush(ctx);
  const { logW, horizonY, seaBottomY } = layout;

  // 1. Stepped horizontal sky gradient bands
  const skyBands = 14;
  for (let i = 0; i < skyBands; i++) {
    const y0 = Math.floor((i / skyBands) * horizonY);
    const y1 = Math.ceil(((i + 1) / skyBands) * horizonY);
    const t = i / Math.max(1, skyBands - 1);
    const col =
      t < 0.52
        ? mixRgb(profile.skyTop, profile.skyMid, t / 0.52)
        : mixRgb(profile.skyMid, profile.skyHorizon, (t - 0.52) / 0.48);
    put(0, y0, logW, Math.max(1, y1 - y0), rgb(col));
  }

  // 2. Twinkling sparse stars in dusk/night
  if (profile.starAlpha > 0.05) {
    const rand = dice(907);
    const starCount = lowPower
      ? Math.max(6, Math.round(logW / 32))
      : Math.max(12, Math.round(logW / 18));
    for (let i = 0; i < starCount; i++) {
      const sx = rand(logW);
      const sy = rand(Math.max(6, Math.floor(horizonY * 0.72)));
      const phase = rand(100) / 100;
      const tw = reducedMotion ? 0.85 : 0.45 + 0.55 * Math.sin(timeSec * (1.8 + phase * 2.4) + phase * 25);
      const alpha = profile.starAlpha * tw;
      if (alpha < 0.14) continue;
      put(sx, sy, 1, 1, i % 5 === 0 ? rgb([255, 244, 214], alpha) : rgb([220, 236, 255], alpha));
    }
  }

  // 3. Sun or crescent moon with subtle pixel halo
  const orbX = Math.round(logW * (profile.isMoon ? 0.8 : 0.62));
  const orbY = Math.round(
    clamp(horizonY * (profile.id === 'sunlit' ? 0.34 : profile.id === 'golden' ? 0.56 : profile.id === 'dusk' ? 0.72 : 0.32), 9, horizonY - 5),
  );
  const orbR = profile.isMoon ? 5 : 6;

  disk(ctx, orbX, orbY, orbR + 4, rgb(profile.sunHalo, 0.14));
  disk(ctx, orbX, orbY, orbR + 2, rgb(profile.sunHalo, 0.24));
  disk(ctx, orbX, orbY, orbR, rgb(profile.sunColor));
  if (profile.isMoon) {
    disk(ctx, orbX + 2, orbY - 1, orbR - 1, rgb(mixRgb(profile.skyTop, profile.skyMid, 0.35)));
  }

  // 4. Drifting layered pixel clouds
  const cloudDrift = reducedMotion ? 0 : timeSec * 1.4;
  const cloudSpecs = [
    { base: 0.08, y: 0.32, w: 34, h: 6 },
    { base: 0.34, y: 0.44, w: 28, h: 5 },
    { base: 0.56, y: 0.28, w: 38, h: 6 },
    { base: 0.84, y: 0.38, w: 26, h: 5 },
  ];
  for (let i = 0; i < cloudSpecs.length; i++) {
    const c = cloudSpecs[i];
    const span = logW + 64;
    const cx = Math.round(((c.base * logW + cloudDrift * (0.7 + (i % 2) * 0.4)) % span) - 32);
    const cy = Math.round(horizonY * c.y);
    drawPixelCloud(ctx, cx, cy, c.w, c.h, profile);
  }

  // 5. Distant coastal hills & bay skyline silhouette
  const farH = Math.max(5, Math.round((seaBottomY - horizonY) * 0.32));
  for (let x = 0; x < logW; x += 4) {
    const n =
      Math.sin(x * 0.025 + 0.6) * 0.45 +
      Math.cos(x * 0.062) * 0.28 +
      0.55;
    const hh = Math.max(1, Math.round(n * farH));
    put(x, horizonY - hh, 4, hh, rgb(profile.hillFar));
  }
  // Subtle distant skyline cluster near center-right horizon
  const skyClusterX = Math.round(logW * 0.68);
  const farTowerHeights = [6, 9, 13, 8, 11, 7, 5];
  for (let i = 0; i < farTowerHeights.length; i++) {
    const th = farTowerHeights[i];
    put(skyClusterX + i * 5, horizonY - th, 4, th, rgb(profile.distantCity));
    if (profile.neonAlpha > 0.35 && i % 2 === 0) {
      put(skyClusterX + i * 5 + 1, horizonY - th + 2, 2, 1, rgb([255, 224, 152], profile.neonAlpha * 0.65));
    }
  }

  // 6. Bay water band with reflection shimmer
  const waterH = Math.max(8, seaBottomY - horizonY);
  const wBands = Math.min(8, waterH);
  for (let i = 0; i < wBands; i++) {
    const y0 = horizonY + Math.floor((i / wBands) * waterH);
    const y1 = horizonY + Math.ceil(((i + 1) / wBands) * waterH);
    const t = i / Math.max(1, wBands - 1);
    const col =
      t < 0.45
        ? mixRgb(profile.seaShallow, profile.seaMid, t / 0.45)
        : mixRgb(profile.seaMid, profile.seaDeep, (t - 0.45) / 0.55);
    put(0, y0, logW, Math.max(1, y1 - y0), rgb(col));
  }
  // Crisp horizon haze line
  put(0, horizonY, logW, 1, rgb(mixRgb(profile.seaShallow, profile.skyHorizon, 0.55)));

  // Animated water shimmer & sun/moon reflection column
  const waveStep = lowPower ? 20 : 12;
  const waveShift = reducedMotion ? 0 : Math.floor(timeSec * 3.5);
  for (let y = horizonY + 2; y < seaBottomY - 2; y += 3) {
    for (let x = ((y * 7 + waveShift) % waveStep); x < logW; x += waveStep) {
      const distOrb = Math.abs(x - orbX);
      if (distOrb < 18) {
        put(x, y, 4, 1, rgb(profile.sunColor, 0.28 + (1 - distOrb / 18) * 0.34));
      } else if (!lowPower) {
        put(x, y, 3, 1, rgb(profile.foam, 0.16));
      }
    }
  }
  // Subtle bay fishing boat silhouette
  if (logW >= 260) {
    const bx = Math.round(logW * 0.51 + (reducedMotion ? 0 : Math.sin(timeSec * 0.4) * 3));
    const by = horizonY + Math.round(waterH * 0.48);
    put(bx - 4, by, 9, 2, rgb(shadeForAmbience([92, 108, 128], profile, 0.8)));
    put(bx - 1, by - 2, 3, 2, rgb(shadeForAmbience([226, 224, 212], profile, 0.7)));
  }

  // Subtle ambient coastal gulls during daylight
  if (!lowPower && !reducedMotion && profile.starAlpha < 0.25) {
    const gx = Math.round((logW + 20 - ((timeSec * 9) % (logW + 40))));
    const gy = Math.round(horizonY * 0.48 + Math.sin(timeSec * 2.2) * 1.5);
    const wing = Math.floor(timeSec * 4) % 2 === 0 ? -1 : 1;
    put(gx, gy, 1, 1, rgb(profile.cloudShade));
    put(gx - 1, gy + wing, 1, 1, rgb(profile.cloudShade));
    put(gx + 1, gy + wing, 1, 1, rgb(profile.cloudShade));
  }
}

function drawPixelCloud(ctx: Ctx, x: number, y: number, w: number, h: number, profile: AmbienceProfile): void {
  const put = brush(ctx);
  put(x + 2, y, w - 4, h, rgb(profile.cloudMid));
  put(x, y + 2, w, Math.max(1, h - 2), rgb(profile.cloudMid));
  put(x + 4, y - 2, Math.max(4, w - 10), 2, rgb(profile.cloudLit));
  put(x + 2, y, w - 6, 1, rgb(profile.cloudLit));
  put(x + 1, y + h - 1, w - 2, 1, rgb(profile.cloudShade));
}

function drawHighwayAndProps(
  ctx: Ctx,
  layout: CorridorLayout,
  profile: AmbienceProfile,
): void {
  const put = brush(ctx);
  const { logW, sidewalkY, roadTopY, roadBottomY } = layout;

  // Sea wall / coastal railing behind sidewalk
  put(0, sidewalkY - 3, logW, 1, rgb(shadeForAmbience([148, 162, 178], profile, 0.7)));
  for (let x = 2; x < logW; x += 8) {
    put(x, sidewalkY - 2, 1, 2, rgb(shadeForAmbience([118, 132, 148], profile, 0.8)));
  }

  // Sidewalk slab
  put(0, sidewalkY, logW, 2, rgb(shadeForAmbience([186, 190, 196], profile, 0.55)));
  put(0, sidewalkY + 1, logW, 1, rgb(shadeForAmbience([132, 138, 148], profile, 0.65)));

  // Road deck
  put(0, roadTopY, logW, 2, rgb(profile.roadTop));
  put(0, roadTopY + 2, logW, Math.max(2, roadBottomY - roadTopY - 2), rgb(profile.roadBody));
  put(0, roadBottomY, logW, 2, rgb(shadeForAmbience([46, 52, 64], profile, 0.8)));

  // Dashed lane divider
  const dashY = roadTopY + 6;
  for (let x = 4; x < logW; x += 14) {
    put(x, dashY, 7, 1, rgb(profile.roadLine, 0.82));
  }

  // Subtle streetlamps spaced along the strip (avoiding pad zone)
  const lampInterval = Math.max(54, Math.round(logW / 10));
  for (let x = 28; x < layout.padAnchorX - 30; x += lampInterval) {
    const px = Math.round(x);
    put(px, sidewalkY - 12, 1, 12, rgb(shadeForAmbience([58, 68, 82], profile, 0.8)));
    put(px - 1, sidewalkY - 13, 3, 1, rgb(shadeForAmbience([78, 88, 102], profile, 0.7)));
    const glow = profile.lampAlpha;
    put(
      px,
      sidewalkY - 12,
      2,
      1,
      glow > 0.1 ? rgb(profile.lampColor, Math.min(1, 0.4 + glow * 0.6)) : rgb([232, 238, 244]),
    );
    if (glow > 0.15) {
      put(px - 3, sidewalkY - 11, 7, 3, rgb(profile.lampColor, glow * 0.14));
      put(px - 2, roadTopY, 5, 2, rgb(profile.lampColor, glow * 0.16));
    }
  }
}

function drawAlleyAndRoom(
  ctx: Ctx,
  layout: CorridorLayout,
  roomUpgradeLevel: number,
  profile: AmbienceProfile,
): void {
  const put = brush(ctx);
  const by = layout.sidewalkY;
  const ax = layout.cityX.alley;
  const rx = layout.roomAnchorX;
  const winGlow = Math.max(0.18, profile.lampAlpha);

  // Alley Wholesale Market facade (left anchor)
  const aw = 26;
  const ah = 21;
  const ax0 = ax - Math.floor(aw / 2);
  put(ax0, by - ah, aw, ah, rgb(shadeForAmbience([218, 206, 188], profile, 0.65)));
  put(ax0, by - ah, 2, ah, rgb(litForAmbience([242, 232, 214], profile, 0.6)));
  put(ax0 + aw - 3, by - ah, 3, ah, rgb(shadeForAmbience([172, 160, 146], profile, 0.75)));
  put(ax0 - 1, by - ah - 2, aw + 2, 2, rgb(shadeForAmbience([110, 122, 134], profile, 0.7)));
  // Striped market awning
  for (let i = 0; i < aw; i += 4) {
    put(ax0 + i, by - 9, 2, 3, rgb(shadeForAmbience([214, 96, 78], profile, 0.6)));
    put(ax0 + i + 2, by - 9, 2, 3, rgb(shadeForAmbience([248, 236, 216], profile, 0.6)));
  }
  // Warm shop windows
  put(ax0 + 3, by - 16, 5, 4, rgb([255, 224, 146], winGlow));
  put(ax0 + 11, by - 16, 5, 4, rgb([255, 224, 146], winGlow));
  put(ax0 + 19, by - 16, 4, 4, rgb([255, 224, 146], winGlow));
  put(ax0 + 9, by - 6, 7, 6, rgb(shadeForAmbience([86, 68, 58], profile, 0.7)));
  // Sidewalk AO
  put(ax0 - 1, by, aw + 2, 1, rgb(profile.shadowInk, profile.shadowAlpha));

  // Player HQ / Personal Room facade (evolves visually across upgrade levels 0..3)
  const level = clamp(Math.round(roomUpgradeLevel), 0, 3);
  const rw = level === 0 ? 16 : level === 1 ? 20 : level === 2 ? 22 : 24;
  const rh = level === 0 ? 14 : level === 1 ? 21 : level === 2 ? 28 : 35;
  const rx0 = rx - Math.floor(rw / 2);

  if (level === 0) {
    // Modest ground-floor rental studio with blue awning
    put(rx0, by - rh, rw, rh, rgb(shadeForAmbience([196, 200, 206], profile, 0.7)));
    put(rx0, by - rh - 1, rw, 2, rgb(shadeForAmbience([108, 124, 142], profile, 0.8)));
    put(rx0 + 2, by - 9, 5, 4, rgb([255, 222, 138], Math.max(0.28, winGlow)));
    put(rx0 + 9, by - 6, 5, 6, rgb(shadeForAmbience([74, 118, 168], profile, 0.7)));
    put(rx0 + 1, by - 10, 8, 2, rgb(shadeForAmbience([62, 136, 198], profile, 0.55)));
  } else if (level === 1) {
    // Warm wood-trim 2-story studio storefront
    put(rx0, by - rh, rw, rh, rgb(shadeForAmbience([226, 208, 182], profile, 0.65)));
    put(rx0, by - rh, 2, rh, rgb(litForAmbience([248, 232, 206], profile, 0.6)));
    put(rx0 - 1, by - rh - 2, rw + 2, 2, rgb(shadeForAmbience([124, 86, 62], profile, 0.7)));
    // Second floor warm windows
    put(rx0 + 3, by - 17, 5, 4, rgb([255, 220, 142], Math.max(0.32, winGlow)));
    put(rx0 + 12, by - 17, 5, 4, rgb([255, 220, 142], Math.max(0.32, winGlow)));
    // Ground floor warm awning & door
    put(rx0 + 1, by - 10, rw - 2, 2, rgb(shadeForAmbience([46, 132, 116], profile, 0.55)));
    put(rx0 + 3, by - 6, 6, 6, rgb(shadeForAmbience([94, 72, 54], profile, 0.75)));
    put(rx0 + 11, by - 7, 6, 4, rgb([255, 228, 160], Math.max(0.28, winGlow)));
    // Rooftop planter
    put(rx0 + 3, by - rh - 4, 4, 2, rgb(shadeForAmbience([76, 148, 86], profile, 0.6)));
  } else if (level === 2) {
    // Brick-and-glass bay-view loft with 1px dark structural framing, mullions & lit terrace
    const ink = rgb(shadeForAmbience([30, 38, 52], profile, 0.85));
    put(rx0 - 1, by - rh - 1, rw + 2, rh + 1, ink);
    put(rx0, by - rh, rw, rh, rgb(shadeForAmbience([188, 128, 108], profile, 0.65)));
    put(rx0, by - rh, 2, rh, rgb(litForAmbience([224, 168, 142], profile, 0.55)));
    put(rx0 + rw - 2, by - rh, 2, rh, rgb(shadeForAmbience([126, 78, 68], profile, 0.75)));
    put(rx0 - 2, by - rh - 3, rw + 4, 2, rgb(shadeForAmbience([72, 86, 108], profile, 0.75)));
    put(rx0 - 1, by - rh - 2, rw + 2, 1, rgb(litForAmbience([154, 174, 198], profile, 0.5)));
    // Glass loft floors with framed mullions & balconies
    for (let floor = 0; floor < 3; floor++) {
      const fy = by - 8 - floor * 8;
      put(rx0 + 2, fy - 5, rw - 4, 6, ink);
      put(rx0 + 3, fy - 4, rw - 6, 4, rgb(floor === 2 ? [196, 234, 255] : [255, 226, 152], Math.max(0.35, winGlow)));
      put(rx0 + Math.floor(rw / 2), fy - 4, 1, 4, ink);
      put(rx0 + 3, fy, rw - 6, 1, rgb(shadeForAmbience([92, 106, 124], profile, 0.75)));
    }
    // Warm string lights along roof terrace
    for (let sx = rx0 + 2; sx < rx0 + rw - 2; sx += 4) {
      put(sx, by - rh - 4, 2, 1, rgb([255, 228, 134], Math.max(0.45, profile.neonAlpha)));
    }
  } else {
    // Level 3: Executive coastal HQ with recessed glass atrium, stepped penthouse, outline & rooftop conservatory
    const ink = rgb(shadeForAmbience([24, 34, 48], profile, 0.88));
    put(rx0 - 1, by - rh - 1, rw + 2, rh + 1, ink);
    put(rx0, by - rh, rw, rh, rgb(shadeForAmbience([86, 118, 152], profile, 0.65)));
    put(rx0, by - rh, 2, rh, rgb(litForAmbience([166, 214, 242], profile, 0.45)));
    put(rx0 + rw - 3, by - rh, 3, rh, rgb(shadeForAmbience([48, 70, 98], profile, 0.82)));
    // Ground-floor double-height grand glass lobby with warm interior & canopy
    put(rx0 + 2, by - 8, rw - 4, 8, ink);
    put(rx0 + 3, by - 7, rw - 6, 7, rgb([255, 226, 152], Math.max(0.45, winGlow)));
    put(rx0 + Math.floor(rw / 2) - 1, by - 7, 2, 7, rgb(shadeForAmbience([64, 86, 112], profile, 0.75)));
    put(rx0 - 1, by - 9, rw + 2, 2, rgb(shadeForAmbience([54, 146, 168], profile, 0.55)));
    // Upper curtain-wall floors with crisp vertical mullions & varied office light depth
    for (let floor = 1; floor < 4; floor++) {
      const fy = by - 9 - floor * 7;
      put(rx0 + 2, fy - 4, rw - 4, 5, ink);
      for (let bay = 0; bay < 3; bay++) {
        const bx = rx0 + 3 + bay * 6;
        const bw = bay === 1 ? 6 : 5;
        const lit = (floor + bay) % 2 === 0;
        const col = lit
          ? rgb(bay === 1 ? [168, 232, 255] : [255, 228, 154], Math.max(0.42, winGlow))
          : rgb(shadeForAmbience([58, 86, 118], profile, 0.78));
        put(bx, fy - 3, bw, 3, col);
      }
    }
    // Stepped penthouse glass conservatory + rooftop garden + comms spire
    put(rx0 - 2, by - rh - 2, rw + 4, 2, ink);
    put(rx0 - 1, by - rh - 2, rw + 2, 1, rgb(litForAmbience([192, 224, 244], profile, 0.45)));
    put(rx0 + 4, by - rh - 6, rw - 10, 4, ink);
    put(rx0 + 5, by - rh - 5, rw - 12, 3, rgb([174, 232, 252], Math.max(0.42, winGlow)));
    put(rx0 + 1, by - rh - 4, 4, 2, rgb(shadeForAmbience([72, 168, 98], profile, 0.55)));
    put(rx0 + rw - 5, by - rh - 9, 1, 7, rgb(shadeForAmbience([178, 198, 216], profile, 0.6)));
    put(rx0 + rw - 5, by - rh - 10, 2, 1, rgb([106, 236, 255], 0.92));
  }
  put(rx0 - 1, by, rw + 2, 1, rgb(profile.shadowInk, profile.shadowAlpha));
}

function drawNightMarket(
  ctx: Ctx,
  layout: CorridorLayout,
  profile: AmbienceProfile,
  timeSec: number,
  reducedMotion: boolean,
): void {
  const put = brush(ctx);
  const by = layout.sidewalkY;
  const nx = layout.cityX.night;
  const glow = Math.max(0.28, profile.neonAlpha);

  // Mid-rise apartment backdrop behind night market stalls
  const bx0 = nx - 22;
  put(bx0, by - 26, 18, 26, rgb(shadeForAmbience([118, 126, 148], profile, 0.75)));
  put(bx0 + 20, by - 31, 20, 31, rgb(shadeForAmbience([102, 114, 138], profile, 0.78)));
  for (let wy = by - 22; wy < by - 10; wy += 5) {
    put(bx0 + 3, wy, 3, 2, rgb([255, 214, 138], glow * 0.85));
    put(bx0 + 9, wy, 3, 2, rgb([255, 214, 138], glow * 0.75));
  }
  for (let wy = by - 27; wy < by - 10; wy += 5) {
    put(bx0 + 23, wy, 3, 2, rgb([170, 232, 255], glow * 0.75));
    put(bx0 + 30, wy, 3, 2, rgb([255, 198, 146], glow * 0.85));
  }

  // Iconic Night Market signboards & warm stalls
  put(nx - 20, by - 10, 42, 10, rgb(shadeForAmbience([76, 56, 62], profile, 0.7)));
  // Canopies
  put(nx - 21, by - 11, 14, 3, rgb(shadeForAmbience([218, 86, 72], profile, 0.55)));
  put(nx - 5, by - 11, 14, 3, rgb(shadeForAmbience([242, 168, 56], profile, 0.55)));
  put(nx + 11, by - 11, 12, 3, rgb(shadeForAmbience([58, 158, 178], profile, 0.55)));

  // Vertical neon signboard
  const pulse = reducedMotion ? 0.9 : 0.75 + 0.25 * Math.sin(timeSec * 3.1);
  put(nx - 2, by - 22, 4, 10, rgb([255, 98, 126], Math.max(0.4, glow * pulse)));
  put(nx - 1, by - 20, 2, 6, rgb([255, 240, 200], Math.max(0.35, glow * pulse)));

  // Lantern string
  for (let lx = nx - 18; lx <= nx + 18; lx += 6) {
    const bob = reducedMotion ? 0 : Math.floor(Math.sin(timeSec * 2 + lx) * 0.4);
    put(lx, by - 13 + bob, 2, 2, rgb([255, 118, 72], Math.max(0.55, glow)));
  }

  // Warm stall interiors
  put(nx - 18, by - 7, 9, 5, rgb([255, 224, 146], Math.max(0.35, glow)));
  put(nx - 2, by - 7, 9, 5, rgb([255, 212, 134], Math.max(0.35, glow)));
  put(nx + 13, by - 7, 7, 5, rgb([255, 226, 162], Math.max(0.32, glow)));

  put(nx - 22, by, 46, 1, rgb(profile.shadowInk, profile.shadowAlpha));
}

function drawFactory(
  ctx: Ctx,
  layout: CorridorLayout,
  factoryBuilt: boolean,
  factoryProgress: number,
  profile: AmbienceProfile,
  timeSec: number,
  reducedMotion: boolean,
  lowPower: boolean,
): void {
  const put = brush(ctx);
  const by = layout.sidewalkY;
  const fx = layout.factoryAnchorX;

  if (!factoryBuilt) {
    // Fenced industrial reservation plot waiting to be built
    const fw = 30;
    const x0 = fx - Math.floor(fw / 2);
    put(x0, by - 2, fw, 2, rgb(shadeForAmbience([148, 154, 162], profile, 0.7)));
    for (let px = x0; px <= x0 + fw; px += 6) {
      put(px, by - 7, 1, 5, rgb(shadeForAmbience([122, 132, 144], profile, 0.75)));
    }
    put(x0, by - 6, fw, 1, rgb(shadeForAmbience([172, 178, 186], profile, 0.65)));
    // Small blueprint signboard
    put(fx - 4, by - 12, 9, 5, rgb(shadeForAmbience([62, 118, 168], profile, 0.6)));
    put(fx - 3, by - 11, 7, 3, rgb(shadeForAmbience([192, 226, 246], profile, 0.45)));
    put(fx, by - 7, 1, 5, rgb(shadeForAmbience([94, 102, 114], profile, 0.75)));
    return;
  }

  // Built Solar Portable-Power Workshop with sawtooth roof & animated chimney smoke
  const fw = 34;
  const fh = 18;
  const x0 = fx - Math.floor(fw / 2);

  // Smokestack chimney
  const cx = x0 + fw - 7;
  put(cx, by - 31, 5, 16, rgb(shadeForAmbience([142, 148, 158], profile, 0.72)));
  put(cx, by - 31, 1, 16, rgb(litForAmbience([192, 198, 206], profile, 0.55)));
  put(cx, by - 28, 5, 2, rgb(shadeForAmbience([216, 108, 72], profile, 0.6)));

  // Animated chimney smoke puffs
  const puffCount = lowPower ? 1 : reducedMotion ? 2 : 4;
  for (let i = 0; i < puffCount; i++) {
    const phase = reducedMotion ? i * 0.25 : ((timeSec * 0.42 + i / puffCount) % 1);
    const px = Math.round(cx + 2 + phase * 12);
    const py = Math.round(by - 33 - phase * 11);
    const size = phase < 0.4 ? 3 : phase < 0.75 ? 4 : 5;
    const alpha = (1 - phase) * 0.55;
    put(px, py, size, Math.max(2, size - 1), rgb([232, 236, 242], alpha));
  }

  // Main workshop body with crisp 1px dark perimeter outline
  const ink = rgb(shadeForAmbience([30, 38, 52], profile, 0.86));
  put(x0 - 1, by - fh - 1, fw + 2, fh + 1, ink);
  put(x0, by - fh, fw, fh, rgb(shadeForAmbience([214, 218, 222], profile, 0.68)));
  put(x0, by - fh, 2, fh, rgb(litForAmbience([244, 246, 248], profile, 0.5)));
  put(x0 + fw - 3, by - fh, 3, fh, rgb(shadeForAmbience([162, 170, 180], profile, 0.78)));

  // Sawtooth roofs with framed solar panel array
  for (let s = 0; s < 3; s++) {
    const sx = x0 + s * 11;
    put(sx - 1, by - fh - 5, 11, 5, ink);
    put(sx, by - fh - 4, 9, 4, rgb(shadeForAmbience([86, 114, 148], profile, 0.7)));
    put(sx + 1, by - fh - 3, 7, 2, rgb(litForAmbience([72, 152, 218], profile, 0.5)));
    put(sx + 4, by - fh - 3, 1, 2, rgb(shadeForAmbience([204, 228, 246], profile, 0.45)));
  }

  // Framed warm factory bay windows & teal ribbed roll-up door
  const winGlow = Math.max(0.28, profile.lampAlpha);
  put(x0 + 3, by - 14, 8, 6, ink);
  put(x0 + 4, by - 13, 6, 4, rgb([255, 220, 134], winGlow));
  put(x0 + 12, by - 14, 8, 6, ink);
  put(x0 + 13, by - 13, 6, 4, rgb([255, 220, 134], winGlow));
  put(x0 + 21, by - 10, 11, 10, ink);
  put(x0 + 22, by - 9, 9, 9, rgb(shadeForAmbience([58, 136, 142], profile, 0.68)));
  put(x0 + 23, by - 7, 7, 1, rgb(shadeForAmbience([108, 184, 188], profile, 0.6)));
  put(x0 + 23, by - 4, 7, 1, rgb(shadeForAmbience([38, 96, 102], profile, 0.75)));

  // Tiny embedded production progress bar along the cornice
  const p = clamp01(factoryProgress);
  put(x0 + 3, by - fh + 2, 18, 2, rgb([36, 46, 62]));
  if (p > 0.02) {
    put(x0 + 3, by - fh + 2, Math.max(1, Math.round(18 * p)), 2, rgb([94, 226, 168]));
  }

  put(x0 - 1, by, fw + 2, 1, rgb(profile.shadowInk, profile.shadowAlpha));
}

function drawTidalHarbor(
  ctx: Ctx,
  layout: CorridorLayout,
  profile: AmbienceProfile,
  timeSec: number,
  reducedMotion: boolean,
): void {
  const put = brush(ctx);
  const by = layout.sidewalkY;
  const tx = layout.cityX.tidal;

  // Shipping containers stacked
  put(tx - 24, by - 7, 13, 7, rgb(shadeForAmbience([202, 92, 74], profile, 0.65)));
  put(tx - 24, by - 7, 13, 1, rgb(litForAmbience([238, 128, 106], profile, 0.5)));
  put(tx - 10, by - 7, 12, 7, rgb(shadeForAmbience([58, 134, 182], profile, 0.65)));
  put(tx - 20, by - 14, 13, 7, rgb(shadeForAmbience([226, 178, 66], profile, 0.65)));

  // Harbor gantry cranes
  const craneColor = rgb(shadeForAmbience([196, 86, 62], profile, 0.68));
  const craneDark = rgb(shadeForAmbience([132, 54, 42], profile, 0.78));
  for (const offset of [-6, 14]) {
    const cx = tx + offset;
    // Vertical legs
    put(cx, by - 27, 2, 27, craneColor);
    put(cx + 8, by - 27, 2, 27, craneColor);
    put(cx + 2, by - 15, 6, 1, craneDark);
    put(cx + 2, by - 22, 6, 1, craneDark);
    // Horizontal boom extending over water
    put(cx - 7, by - 28, 26, 2, craneColor);
    put(cx + 3, by - 32, 4, 4, craneDark);
    // Hanging hoist cable
    const sway = reducedMotion ? 0 : Math.round(Math.sin(timeSec * 1.1 + offset) * 0.6);
    put(cx + 15 + sway, by - 26, 1, 8, rgb(shadeForAmbience([72, 82, 94], profile, 0.75)));
    put(cx + 14 + sway, by - 18, 3, 2, rgb(shadeForAmbience([236, 198, 86], profile, 0.65)));
  }

  // Harbor miniature lighthouse tower on right side
  const lx = tx + 27;
  put(lx, by - 22, 6, 22, rgb(shadeForAmbience([236, 232, 222], profile, 0.65)));
  put(lx, by - 16, 6, 4, rgb(shadeForAmbience([204, 72, 62], profile, 0.6)));
  put(lx, by - 8, 6, 4, rgb(shadeForAmbience([204, 72, 62], profile, 0.6)));
  put(lx - 1, by - 24, 8, 2, rgb(shadeForAmbience([62, 74, 92], profile, 0.75)));
  put(lx + 1, by - 27, 4, 3, rgb([255, 240, 174], Math.max(0.35, profile.lampAlpha)));
  if (profile.lampAlpha > 0.25) {
    const dir = reducedMotion ? 1 : Math.sin(timeSec * 0.9) >= 0 ? 1 : -1;
    put(lx + (dir > 0 ? 5 : -15), by - 27, 14, 3, rgb([255, 242, 180], profile.lampAlpha * 0.16));
  }

  put(tx - 25, by, 59, 1, rgb(profile.shadowInk, profile.shadowAlpha));
}

function drawGlassBay(
  ctx: Ctx,
  layout: CorridorLayout,
  profile: AmbienceProfile,
): void {
  const put = brush(ctx);
  const by = layout.sidewalkY;
  const gx = layout.cityX.glass;
  const winGlow = Math.max(0.24, profile.neonAlpha * 0.95);

  const towers = [
    { dx: -24, w: 13, h: 30, base: [92, 144, 186] as RGB, hi: [162, 214, 244] as RGB },
    { dx: -9, w: 16, h: 42, base: [74, 126, 176] as RGB, hi: [148, 208, 244] as RGB },
    { dx: 9, w: 14, h: 34, base: [84, 134, 182] as RGB, hi: [158, 210, 240] as RGB },
    { dx: 24, w: 10, h: 22, base: [108, 152, 192] as RGB, hi: [174, 222, 246] as RGB },
  ];

  for (let i = 0; i < towers.length; i++) {
    const t = towers[i];
    const tx = gx + t.dx;
    put(tx, by - t.h, t.w, t.h, rgb(shadeForAmbience(t.base, profile, 0.72)));
    put(tx, by - t.h, 2, t.h, rgb(litForAmbience(t.hi, profile, 0.5)));
    put(tx + t.w - 2, by - t.h, 2, t.h, rgb(shadeForAmbience([44, 72, 108], profile, 0.85)));
    // Roof cap & spire on tallest tower
    put(tx, by - t.h - 1, t.w, 1, rgb(litForAmbience([214, 236, 250], profile, 0.45)));
    if (i === 1) {
      put(tx + 7, by - t.h - 7, 1, 6, rgb(shadeForAmbience([186, 204, 222], profile, 0.6)));
      put(tx + 7, by - t.h - 8, 2, 1, rgb([255, 92, 92], Math.max(0.55, profile.neonAlpha)));
    }
    // Horizontal curtain-wall window bands
    for (let wy = by - t.h + 4; wy < by - 4; wy += 4) {
      const lit = (wy + i * 3) % 8 === 0;
      put(
        tx + 3,
        wy,
        t.w - 6,
        2,
        lit
          ? rgb([255, 232, 174], winGlow * 0.78)
          : rgb([162, 226, 255], Math.max(0.22, winGlow * 0.55)),
      );
    }
  }

  put(gx - 25, by, 60, 1, rgb(profile.shadowInk, profile.shadowAlpha));
}

function drawRocketComplex(
  ctx: Ctx,
  layout: CorridorLayout,
  rocket: CorridorRenderState['rocket'],
  xf: RocketTransform,
  profile: AmbienceProfile,
  timeSec: number,
  reducedMotion: boolean,
  lowPower: boolean,
): void {
  const put = brush(ctx);
  const by = layout.sidewalkY;
  const px = layout.padAnchorX;
  const stage = rocket.stage;

  // Stage 0: empty concrete survey lot with cones & survey flag
  if (stage === 0 && rocket.phase === 'idle') {
    put(px - 18, by - 2, 36, 2, rgb(shadeForAmbience([142, 148, 156], profile, 0.7)));
    put(px - 14, by - 5, 2, 3, rgb(shadeForAmbience([242, 134, 52], profile, 0.5)));
    put(px + 12, by - 5, 2, 3, rgb(shadeForAmbience([242, 134, 52], profile, 0.5)));
    put(px - 2, by - 11, 1, 9, rgb(shadeForAmbience([124, 136, 152], profile, 0.7)));
    put(px - 1, by - 11, 5, 3, rgb(shadeForAmbience([86, 192, 236], profile, 0.45)));
    put(px - 18, by, 36, 1, rgb(profile.shadowInk, profile.shadowAlpha));
    return;
  }

  // Concrete launch pad & dark flame trench
  put(px - 20, by - 4, 40, 4, rgb(shadeForAmbience([164, 170, 178], profile, 0.68)));
  put(px - 20, by - 4, 40, 1, rgb(litForAmbience([214, 218, 224], profile, 0.55)));
  put(px - 7, by - 2, 14, 2, rgb(shadeForAmbience([42, 46, 56], profile, 0.85)));
  // Blast deflector walls
  put(px - 18, by - 7, 3, 3, rgb(shadeForAmbience([122, 130, 140], profile, 0.75)));
  put(px + 15, by - 7, 3, 3, rgb(shadeForAmbience([122, 130, 140], profile, 0.75)));

  // Pad warning / ready lights
  if (xf.warningBlink) {
    put(px - 17, by - 8, 2, 2, rgb([255, 178, 52], 0.95));
    put(px + 15, by - 8, 2, 2, rgb([255, 178, 52], 0.95));
    put(px - 19, by - 10, 6, 5, rgb([255, 178, 52], 0.22));
    put(px + 13, by - 10, 6, 5, rgb([255, 178, 52], 0.22));
  } else if (stage === 3 && rocket.phase === 'idle') {
    put(px - 17, by - 8, 2, 2, rgb([94, 232, 162], 0.9));
    put(px + 15, by - 8, 2, 2, rgb([94, 232, 162], 0.9));
  }

  // Steel lattice gantry tower (stages >= 1)
  const gx = px + 11;
  const gh = 48;
  const steel = rgb(shadeForAmbience([154, 162, 176], profile, 0.68));
  const steelHi = rgb(litForAmbience([204, 212, 224], profile, 0.45));
  const steelDark = rgb(shadeForAmbience([86, 94, 108], profile, 0.8));

  put(gx, by - 4 - gh, 1, gh, steelHi);
  put(gx + 6, by - 4 - gh, 1, gh, steel);
  for (let y = by - 8; y > by - 4 - gh; y -= 6) {
    put(gx + 1, y, 5, 1, steelDark);
    put(gx + 2, y - 2, 1, 1, steel);
    put(gx + 4, y - 4, 1, 1, steel);
  }
  // Tower apex beacon
  const apexBlink = reducedMotion ? true : Math.floor(timeSec * 2) % 2 === 0;
  put(gx + 2, by - 6 - gh, 3, 2, steelDark);
  if (apexBlink || rocket.phase !== 'idle') {
    put(gx + 3, by - 7 - gh, 1, 1, rgb([255, 92, 84], 0.95));
  }

  // Service gantry swing arms (retract smoothly during countdown/launch/landing)
  if (stage >= 2 || rocket.phase !== 'idle') {
    const retractPx = Math.round(xf.armRetract * 5);
    const armLen = Math.max(2, 8 - retractPx);
    put(gx - armLen, by - 28, armLen, 1, steelHi);
    put(gx - armLen, by - 40, armLen, 1, steelHi);
  }

  // Touchdown warm glow ring
  if (xf.touchdownGlow > 0.05) {
    put(px - 14, by - 6, 28, 3, rgb([255, 228, 138], xf.touchdownGlow * 0.42));
  }

  // Rocket vehicle (stacked full vehicle or returning first-stage booster)
  if (xf.visible) {
    drawRocketBody(ctx, xf, stage, profile, timeSec, reducedMotion);
  }

  // Billowing cryo venting steam (stage 3 idle or countdown)
  if (xf.ventingSteam) {
    const steamCount = lowPower ? 2 : reducedMotion ? 2 : 5;
    for (let i = 0; i < steamCount; i++) {
      const sp = reducedMotion ? 0.35 + i * 0.2 : ((timeSec * 0.65 + i / steamCount) % 1);
      const sy = by - 26 - (i % 2) * 11 - Math.round(sp * 4);
      const sx = px - 4 - Math.round(sp * 9);
      put(sx, sy, 3 + (sp > 0.5 ? 2 : 0), 2, rgb([236, 246, 255], (1 - sp) * 0.65));
    }
  }

  // Base exhaust smoke / steam clouds during countdown, liftoff, and touchdown
  if (xf.baseSmokeStrength > 0.04) {
    const sCount = lowPower ? 4 : reducedMotion ? 4 : 9;
    const smokePuffs: PuffParticle[] = [];
    for (let i = 0; i < sCount; i++) {
      const dir = i % 2 === 0 ? -1 : 1;
      const spread = (i + 1) * 3.2;
      const drift = reducedMotion ? 0 : ((timeSec * 12 + i * 4.5) % 10);
      smokePuffs.push({
        x: Math.round(px + dir * (spread + drift * 0.65)),
        y: Math.round(by - 5 - (i % 3) * 2 - (reducedMotion ? 0 : drift * 0.3)),
        vx: 0,
        vy: 0,
        size: 4 + (i % 3) * 2,
        color:
          rocket.phase === 'countdown'
            ? rgb([240, 246, 252], xf.baseSmokeStrength * 0.72)
            : rgb([236, 224, 206], xf.baseSmokeStrength * 0.78),
      });
    }
    for (const sp of smokePuffs) {
      put(sp.x - Math.floor(sp.size / 2), sp.y - Math.floor(sp.size / 2), sp.size, Math.max(3, sp.size - 1), sp.color);
    }
  }

  // Celebratory pixel sparkles/confetti right after vertical booster recovery!
  if (xf.confettiStrength > 0.05 && !reducedMotion) {
    const colors = ['#ffe478', '#5eead4', '#fb7185', '#7dd3fc', '#fef9c3'];
    const cCount = lowPower ? 6 : 14;
    const rand = dice(1999);
    for (let i = 0; i < cCount; i++) {
      const ang = (rand(360) * Math.PI) / 180;
      const dist = 5 + rand(18) * (1.2 - xf.confettiStrength * 0.4);
      const cx = Math.round(px + Math.cos(ang) * dist);
      const cy = Math.round(by - 12 - Math.abs(Math.sin(ang)) * dist * 0.85 - (1 - xf.confettiStrength) * 4);
      put(cx, cy, i % 3 === 0 ? 2 : 1, i % 3 === 0 ? 2 : 1, colors[i % colors.length]);
    }
  }

  put(px - 21, by, 42, 1, rgb(profile.shadowInk, profile.shadowAlpha));
}

function drawRocketBody(
  ctx: Ctx,
  xf: RocketTransform,
  stage: CorridorRocketStage,
  profile: AmbienceProfile,
  timeSec: number,
  reducedMotion: boolean,
): void {
  const put = brush(ctx);
  const cx = xf.x + xf.shimmerX;
  const x0 = cx - Math.floor(xf.bodyW / 2);
  const by = xf.baseY;
  const h = xf.bodyH;
  const topY = xf.topY;

  // Don't draw past far below pad
  if (topY > by + 40) return;

  // Bright pixel exhaust plume (launch or retro-burn)
  if (xf.plumeStrength > 0.05) {
    const flicker = reducedMotion ? 1 : 0.82 + 0.36 * Math.abs(Math.sin(timeSec * 38));
    const pLen = Math.max(4, Math.round((8 + xf.plumeStrength * 14) * flicker));
    // Outer orange plume
    put(cx - 3, by, 7, Math.round(pLen * 0.65), rgb([255, 134, 48], 0.88));
    put(cx - 2, by + Math.round(pLen * 0.4), 5, Math.round(pLen * 0.6), rgb([255, 108, 38], 0.72));
    // Inner bright yellow/white core
    put(cx - 2, by, 5, Math.round(pLen * 0.55), rgb([255, 224, 96], 0.96));
    put(cx - 1, by, 3, Math.round(pLen * 0.38), rgb([255, 253, 240]));
    // Subtle launch light glow halo
    put(cx - 6, by - 2, 13, 6, rgb([255, 200, 112], xf.plumeStrength * 0.25));
  }

  // Landing legs (folded against booster or deployed during recovery)
  const legSpread = Math.round(1 + xf.legDeploy * 4);
  const legColor = rgb(shadeForAmbience([46, 54, 66], profile, 0.75));
  put(x0 - legSpread, by - 1, legSpread + 1, 2, legColor);
  put(x0 + xf.bodyW - 1, by - 1, legSpread + 1, 2, legColor);
  if (xf.legDeploy > 0.25) {
    put(x0 - Math.max(1, legSpread - 2), by - 5, 2, 4, legColor);
    put(x0 + xf.bodyW + Math.max(0, legSpread - 3), by - 5, 2, 4, legColor);
  }

  // Engine bells
  put(x0 + 1, by - 2, xf.bodyW - 2, 2, rgb(shadeForAmbience([58, 66, 78], profile, 0.8)));

  // Main white cylindrical airframe with 3-tone side-view shading
  const hullBase = rgb(shadeForAmbience([240, 244, 248], profile, 0.38));
  const hullHi = rgb([255, 255, 255]);
  const hullShade = rgb(shadeForAmbience([174, 186, 202], profile, 0.55));
  const darkBand = rgb(shadeForAmbience([42, 52, 68], profile, 0.7));

  put(x0, topY + 6, xf.bodyW, Math.max(4, h - 8), hullBase);
  put(x0, topY + 6, 2, Math.max(4, h - 8), hullHi);
  put(x0 + xf.bodyW - 2, topY + 6, 2, Math.max(4, h - 8), hullShade);

  // Subtle frost band when fueled (stage 3)
  if (stage === 3 && xf.mode === 'stacked') {
    put(x0, by - 15, xf.bodyW, 6, rgb(shadeForAmbience([212, 234, 252], profile, 0.28)));
  }

  // Dark interstage ring & grid fins
  const interstageY = xf.mode === 'booster' ? topY + 2 : by - 22;
  put(x0, interstageY, xf.bodyW, 3, darkBand);
  put(x0 - 2, interstageY + 1, 2, 2, darkBand);
  put(x0 + xf.bodyW, interstageY + 1, 2, 2, darkBand);

  // Painted emblem stripe
  put(x0 + 1, by - 11, xf.bodyW - 2, 2, rgb(shadeForAmbience([62, 134, 204], profile, 0.45)));

  if (xf.mode === 'stacked') {
    // Tapered nose fairing for full stacked launch vehicle
    put(x0, topY + 4, xf.bodyW, 3, hullBase);
    put(x0 + 1, topY + 2, xf.bodyW - 2, 2, hullBase);
    put(x0 + 2, topY, xf.bodyW - 4, 2, rgb(shadeForAmbience([226, 98, 72], profile, 0.45)));
    put(x0 + 1, topY + 2, 2, 2, hullHi);
  } else {
    // Open interstage cap on returning first-stage booster
    put(x0, topY, xf.bodyW, 3, darkBand);
    put(x0 + 1, topY - 1, xf.bodyW - 2, 1, rgb(shadeForAmbience([92, 102, 118], profile, 0.7)));
  }
}

function drawVehicle(
  ctx: Ctx,
  vehicle: CorridorRenderState['vehicle'],
  xf: VehicleTransform,
  profile: AmbienceProfile,
  timeSec: number,
  reducedMotion: boolean,
  lowPower: boolean,
): void {
  const put = brush(ctx);
  const f = xf.facing;
  const cx = xf.x;
  const wy = xf.y;
  const cargoColor = vehicle.cargoGoodId ? CARGO_COLORS[vehicle.cargoGoodId] : null;

  // Ground contact shadow
  put(cx - Math.floor(xf.w / 2), wy + 1, xf.w, 2, rgb(profile.shadowInk, Math.max(0.28, profile.shadowAlpha)));

  // Headlight beam & taillight in golden / dusk / night
  const headX = cx + f * Math.floor(xf.w / 2);
  const tailX = cx - f * Math.floor(xf.w / 2);
  if (profile.lampAlpha > 0.08) {
    const beamLen = vehicle.tier === 'box-truck' ? 18 : 13;
    const beamX = f > 0 ? headX : headX - beamLen;
    put(beamX, wy - 5, beamLen, 3, rgb([255, 234, 162], profile.lampAlpha * 0.24));
    put(beamX + (f > 0 ? 0 : 4), wy - 4, beamLen - 4, 2, rgb([255, 246, 200], profile.lampAlpha * 0.34));
    put(tailX - (f > 0 ? 1 : 0), wy - 5, 2, 2, rgb([255, 76, 68], 0.9));
  }

  // Subtle motion dust puffs behind rear tire
  if (xf.moving && !reducedMotion && !lowPower) {
    const phase = (timeSec * 4.5) % 1;
    const dx = tailX - f * Math.round(2 + phase * 6);
    const dy = wy - Math.round(phase * 2);
    put(dx, dy, 2, 1, rgb([226, 224, 214], (1 - phase) * 0.45));
  }

  const drawWheel = (wx: number) => {
    put(wx - 1, wy - 2, 3, 3, rgb([30, 34, 44]));
    const hub = xf.wheelFrame % 2 === 0 ? [156, 168, 182] : [204, 214, 224];
    put(wx, wy - 1, 1, 1, rgb(hub as unknown as RGB));
  };

  const outlineCol = rgb([20, 30, 46]);

  if (vehicle.tier === 'trike') {
    const x0 = cx - 7;
    const bedX = f > 0 ? x0 : x0 + 6;
    const cabX = f > 0 ? x0 + 7 : x0 + 2;
    // Crisp dark silhouette backing so A-Tao & trike pop against every district facade
    put(bedX - 1, wy - 6, 9, 5, outlineCol);
    put(bedX, wy - 5, 7, 3, rgb(shadeForAmbience([78, 126, 154], profile, 0.52)));
    put(bedX, wy - 5, 7, 1, rgb(litForAmbience([148, 198, 222], profile, 0.45)));
    if (cargoColor) {
      put(bedX, wy - 9, 7, 4, outlineCol);
      put(bedX + 1, wy - 8, 5, 3, rgb(shadeForAmbience(hexToRgb(cargoColor), profile, 0.3)));
    }
    // Rider '阿淘' with signature blue cap & fluttering red courier scarf
    put(cabX - 1, wy - 10, 5, 8, outlineCol);
    put(cabX, wy - 7, 3, 4, rgb(shadeForAmbience([234, 206, 158], profile, 0.42)));
    put(cabX + (f > 0 ? -1 : 2), wy - 7, 2, 1, rgb([218, 86, 56])); // red scarf tail
    put(cabX + (f > 0 ? 1 : 0), wy - 9, 2, 2, rgb([74, 152, 222])); // cap
    put(cabX + (f > 0 ? 2 : -1), wy - 6, 3, 3, rgb(shadeForAmbience([58, 134, 192], profile, 0.5)));
    drawWheel(x0 + 2);
    drawWheel(x0 + 11);
  } else if (vehicle.tier === 'microvan') {
    const x0 = cx - 9;
    // Crisp 1px dark vehicle outline
    put(x0 - 1, wy - 10, 20, 9, outlineCol);
    put(x0, wy - 9, 18, 7, rgb(shadeForAmbience([242, 245, 248], profile, 0.38)));
    put(x0, wy - 9, 18, 1, rgb([255, 255, 255]));
    // Coastal teal-and-amber wave livery matching lab-a microvan
    put(x0, wy - 5, 18, 2, rgb(shadeForAmbience([46, 158, 168], profile, 0.42)));
    put(x0, wy - 6, 18, 1, rgb(shadeForAmbience([232, 182, 92], profile, 0.4)));
    // Cab windshield & side cargo window
    const winX = f > 0 ? x0 + 12 : x0 + 1;
    const sideWinX = f > 0 ? x0 + 3 : x0 + 9;
    put(winX, wy - 8, 5, 3, rgb(shadeForAmbience([84, 152, 208], profile, 0.45)));
    put(sideWinX, wy - 8, 5, 2, rgb(shadeForAmbience([122, 168, 204], profile, 0.5)));
    // Roof rack + loaded parcel
    put(x0 + 2, wy - 11, 12, 1, outlineCol);
    if (cargoColor) {
      const rx = f > 0 ? x0 + 3 : x0 + 8;
      put(rx - 1, wy - 13, 8, 3, outlineCol);
      put(rx, wy - 12, 6, 2, rgb(shadeForAmbience(hexToRgb(cargoColor), profile, 0.28)));
    }
    drawWheel(x0 + 4);
    drawWheel(x0 + 14);
  } else {
    // box-truck (24x12 LP) with crisp outline, ribbed cargo box & signature wave stripe
    const x0 = cx - 12;
    const boxX = f > 0 ? x0 : x0 + 8;
    const cabX = f > 0 ? x0 + 16 : x0;
    // Outlined cargo container box
    put(boxX - 1, wy - 13, 18, 11, outlineCol);
    put(boxX, wy - 12, 16, 9, rgb(shadeForAmbience([244, 242, 232], profile, 0.4)));
    put(boxX, wy - 12, 16, 1, rgb([255, 255, 255]));
    put(boxX, wy - 4, 16, 1, rgb(shadeForAmbience([148, 158, 170], profile, 0.6)));
    // Corrugated box ribs
    for (let rx = boxX + 3; rx < boxX + 15; rx += 4) {
      put(rx, wy - 11, 1, 7, rgb(shadeForAmbience([212, 210, 200], profile, 0.5)));
    }
    if (cargoColor) {
      put(boxX + 2, wy - 9, 12, 3, rgb(shadeForAmbience(hexToRgb(cargoColor), profile, 0.25)));
    } else {
      put(boxX + 1, wy - 9, 14, 2, rgb(shadeForAmbience([46, 148, 168], profile, 0.42)));
      put(boxX + 1, wy - 7, 14, 1, rgb(shadeForAmbience([226, 176, 86], profile, 0.42)));
    }
    // Outlined forward cab + windshield + bumper
    put(cabX - 1, wy - 10, 10, 8, outlineCol);
    put(cabX, wy - 9, 8, 7, rgb(shadeForAmbience([44, 124, 154], profile, 0.46)));
    put(cabX + (f > 0 ? 3 : 1), wy - 8, 4, 3, rgb(shadeForAmbience([142, 212, 248], profile, 0.38)));
    put(cabX + (f > 0 ? 6 : 0), wy - 4, 2, 1, rgb([244, 204, 112]));
    drawWheel(x0 + 4);
    drawWheel(x0 + 10);
    drawWheel(x0 + 20);
  }

  // Subtle status / autopilot beacon pip above vehicle roof
  const beaconPulse = reducedMotion ? 0.8 : 0.45 + 0.55 * Math.abs(Math.sin(timeSec * 2.4));
  const beaconColor: RGB = vehicle.autopilotActive ? [94, 234, 212] : [255, 206, 112];
  put(cx - 1, wy - xf.h - 4, 2, 2, rgb(beaconColor, beaconPulse));
}

function hexToRgb(hex: string): RGB {
  const clean = hex.replace('#', '');
  const n = Number.parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export class CorridorRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly mainCtx: Ctx | null;
  private readonly bufferCanvas: HTMLCanvasElement | null;
  private readonly bufferCtx: Ctx | null;

  private lastMetrics: CorridorRenderMetrics = computeCorridorMetrics(640, 168, 1);
  private lastLayout: CorridorLayout = computeCorridorLayout(320, 84, 2);
  private lastVehicleHit: CorridorRect | null = null;
  private lastAmbienceProfile: AmbienceProfile | null = null;
  private lastRenderTimeMs = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.mainCtx = canvas.getContext('2d');
    if (this.mainCtx) {
      this.mainCtx.imageSmoothingEnabled = false;
    }
    if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
      this.bufferCanvas = document.createElement('canvas');
      this.bufferCtx = this.bufferCanvas.getContext('2d');
      if (this.bufferCtx) {
        this.bufferCtx.imageSmoothingEnabled = false;
      }
    } else {
      this.bufferCanvas = null;
      this.bufferCtx = null;
    }
    if (canvas.style) {
      canvas.style.imageRendering = 'pixelated';
    }
  }

  getLayout(): CorridorLayout {
    return this.lastLayout;
  }

  getMetrics(): CorridorRenderMetrics {
    return this.lastMetrics;
  }

  /**
   * Renders one crisp integer-scaled frame of the full-corridor side-view scene.
   */
  render(state: CorridorRenderState, widthCss?: number, heightCss?: number, dpr?: number): void {
    const targetCtx = this.bufferCtx ?? this.mainCtx;
    if (!targetCtx || !this.mainCtx) return;

    const rect =
      widthCss === undefined || heightCss === undefined
        ? this.canvas.getBoundingClientRect?.()
        : undefined;
    const cssW = widthCss ?? rect?.width ?? (this.canvas.width || 640);
    const cssH = heightCss ?? rect?.height ?? (this.canvas.height || 168);
    const effDpr =
      dpr ?? (typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);

    const metrics = computeCorridorMetrics(cssW, cssH, effDpr);
    const layout = computeCorridorLayout(metrics.logW, metrics.logH, metrics.scale);

    // Resize main & offscreen integer-pixel buffers only when dimensions actually change
    if (this.canvas.width !== metrics.dispW || this.canvas.height !== metrics.dispH) {
      this.canvas.width = metrics.dispW;
      this.canvas.height = metrics.dispH;
    }
    if (this.bufferCanvas) {
      if (this.bufferCanvas.width !== metrics.logW || this.bufferCanvas.height !== metrics.logH) {
        this.bufferCanvas.width = metrics.logW;
        this.bufferCanvas.height = metrics.logH;
      }
      if (this.bufferCtx) {
        this.bufferCtx.imageSmoothingEnabled = false;
      }
    }

    // Resolve smooth lighting profile
    const targetProfile = state.lighting ?? AMBIENCES[state.ambience] ?? AMBIENCES.sunlit;
    const dt =
      this.lastRenderTimeMs > 0
        ? clamp((state.simTimeMs - this.lastRenderTimeMs) / 1000, 0, 0.25)
        : 0.016;
    this.lastRenderTimeMs = state.simTimeMs;

    let profile: AmbienceProfile;
    if (state.lighting || state.reducedMotion || !this.lastAmbienceProfile) {
      profile = targetProfile;
    } else if (this.lastAmbienceProfile.id === targetProfile.id) {
      profile = targetProfile;
    } else {
      profile = blendAmbience(this.lastAmbienceProfile, targetProfile, clamp01(dt * 4.5));
    }
    this.lastAmbienceProfile = profile;

    const timeSec = state.simTimeMs / 1000;
    const vehicleXf = computeVehicleTransform(
      state.vehicle,
      layout,
      state.simTimeMs,
      state.reducedMotion,
    );
    const rocketXf = computeRocketTransform(
      state.rocket,
      layout.padAnchorX,
      layout.sidewalkY - 4,
      state.simTimeMs,
      state.reducedMotion,
    );

    // Clear logical pixel buffer and draw back-to-front
    targetCtx.clearRect(0, 0, layout.logW, layout.logH);
    drawSkyAndBay(targetCtx, layout, profile, timeSec, state.reducedMotion, state.lowPower);
    drawHighwayAndProps(targetCtx, layout, profile);
    drawAlleyAndRoom(targetCtx, layout, state.roomUpgradeLevel, profile);
    drawNightMarket(targetCtx, layout, profile, timeSec, state.reducedMotion);
    drawFactory(
      targetCtx,
      layout,
      state.factoryBuilt,
      state.factoryProgress,
      profile,
      timeSec,
      state.reducedMotion,
      state.lowPower,
    );
    drawTidalHarbor(targetCtx, layout, profile, timeSec, state.reducedMotion);
    drawGlassBay(targetCtx, layout, profile);
    drawRocketComplex(
      targetCtx,
      layout,
      state.rocket,
      rocketXf,
      profile,
      timeSec,
      state.reducedMotion,
      state.lowPower,
    );
    drawVehicle(
      targetCtx,
      state.vehicle,
      vehicleXf,
      profile,
      timeSec,
      state.reducedMotion,
      state.lowPower,
    );

    // Blit offscreen logical buffer at exact integer pixel scale
    this.mainCtx.imageSmoothingEnabled = false;
    if (this.bufferCanvas) {
      this.mainCtx.clearRect(0, 0, metrics.dispW, metrics.dispH);
      this.mainCtx.drawImage(
        this.bufferCanvas,
        0,
        0,
        metrics.logW,
        metrics.logH,
        0,
        0,
        metrics.logW * metrics.scale,
        metrics.logH * metrics.scale,
      );
    }

    this.lastMetrics = metrics;
    this.lastLayout = layout;
    this.lastVehicleHit = vehicleXf.hitRect;
  }

  /**
   * Maps a CSS pointer position relative to the canvas into the matching interactive target.
   * Priority: `'vehicle'` (Follow Cam) -> `'rocket'` -> `'room'` -> `'factory'` -> `null`.
   */
  hitTest(cssX: number, cssY: number): CorridorHitResult {
    const { cssW, cssH, logW, logH } = this.lastMetrics;
    if (cssW <= 0 || cssH <= 0) return { target: null };
    const lpX = (cssX / cssW) * logW;
    const lpY = (cssY / cssH) * logH;
    return hitTestCorridor(lpX, lpY, this.lastLayout, this.lastVehicleHit);
  }
}
