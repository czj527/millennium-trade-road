import { CITIES, CITY_IDS, ROAD_LINKS, getRoadLink, type CityId, type RoadLink } from '../core/balance';
import { routeBestSummary } from '../core/economy';
import { currentVehicleProgress } from '../core/simulation';
import type { GameState, VehicleTier } from '../core/types';
import { drawTintedSpriteSlice, type AssetPackRegistry } from './assetPack';
import {
  AMBIENCES,
  blendAmbience,
  rgb,
  spriteAmbienceTint,
  type AmbienceId,
  type AmbienceProfile,
} from './lighting';
import {
  FACTORY_PLOT_LP,
  bakeDistrictSurroundings,
  drawCityNightAccents,
  drawPlayerMapAssets,
  isReservedDistrictFootprint,
  type MapMilestoneFx,
  type MapMilestoneKind,
} from './mapDistricts';
import { brush, dice, disk, type Ctx } from './sky';

export type { MapMilestoneKind } from './mapDistricts';

export const MAP_W = 640;
export const MAP_H = 360;

/** Crisp integer-aligned pixel circle/ring (zero anti-aliased vector `ctx.arc` on the 640×360 pixel buffer). */
function pixelRing(
  ctx: Ctx,
  cx: number,
  cy: number,
  radius: number,
  color: string,
  thickness = 1,
  dashed = false,
  phase = 0,
): void {
  const r = Math.max(1, Math.round(radius));
  const ix = Math.round(cx);
  const iy = Math.round(cy);
  const steps = Math.max(24, Math.round(r * 6.5));
  ctx.fillStyle = color;
  let lastX = Number.NaN;
  let lastY = Number.NaN;
  for (let i = 0; i < steps; i++) {
    if (dashed && Math.floor((i + phase) / 4) % 2 === 1) continue;
    const ang = (i / steps) * Math.PI * 2;
    const px = ix + Math.round(Math.cos(ang) * r);
    const py = iy + Math.round(Math.sin(ang) * r);
    if (px === lastX && py === lastY) continue;
    lastX = px;
    lastY = py;
    ctx.fillRect(px, py, thickness, thickness);
  }
}

/** Crisp integer-aligned horizontal-span pixel ellipse (replaces smooth anti-aliased `ctx.ellipse`). */
function pixelEllipse(
  ctx: Ctx,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  color: string,
): void {
  const irx = Math.max(1, Math.round(rx));
  const iry = Math.max(1, Math.round(ry));
  const ix = Math.round(cx);
  const iy = Math.round(cy);
  ctx.fillStyle = color;
  for (let dy = -iry; dy <= iry; dy++) {
    const ny = dy / iry;
    const span = Math.round(irx * Math.sqrt(Math.max(0, 1 - ny * ny)));
    if (span > 0) {
      ctx.fillRect(ix - span, iy + dy, span * 2, 1);
    }
  }
}

/** Crisp stepped pixel district glow pool (replaces blurry `ctx.createRadialGradient`). */
function pixelGlowPool(
  ctx: Ctx,
  cx: number,
  cy: number,
  radius: number,
  color: readonly [number, number, number],
  maxAlpha: number,
): void {
  const steps = 3;
  for (let i = steps; i >= 1; i--) {
    const r = Math.round((radius * i) / steps);
    const a = maxAlpha * (1 - (i - 1) / (steps + 0.6)) * 0.48;
    disk(ctx, Math.round(cx), Math.round(cy), r, rgb(color, a));
  }
}

export interface MapPoint {
  x: number;
  y: number;
}

export interface MapViewState {
  zoom: number; // 1.0 .. 2.2
  panX: number; // logical pixels offset (center shift)
  panY: number;
}

/** High-density 640x360 logical-pixel anchors for the 4 coastal bay districts. */
export const CITY_LP: Record<CityId, MapPoint> = {
  alley: { x: 108, y: 238 },
  night: { x: 248, y: 112 },
  tidal: { x: 346, y: 274 },
  glass: { x: 536, y: 136 },
};

/**
 * Cleanly separated Bezier control points for all 6 corridors on 640x360,
 * preventing cluttered visual overlap while matching bridge / island geography.
 */
const LINK_CONTROL: Record<string, MapPoint> = {
  'alley:night': { x: 146, y: 150 },     // 城北快速路 (west terraced hills)
  'alley:tidal': { x: 224, y: 298 },     // 滨海货运道 (scenic southern cove road)
  'night:tidal': { x: 296, y: 194 },     // 中环高架 (urban elevated viaduct)
  'glass:night': { x: 402, y: 82 },      // 新桥跨海主线 (north red suspension bridge)
  'glass:tidal': { x: 472, y: 234 },     // 海湾跨海大桥 (south white cable-stayed bridge)
  'alley:glass': { x: 364, y: 176 },     // 全线跨海高速 (passes mid-bay artificial island)
};

export function linkKey(a: CityId, b: CityId): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

export function routeCurvePoint(from: CityId, to: CityId, t: number): MapPoint {
  const p0 = CITY_LP[from];
  const p2 = CITY_LP[to];
  const cp = LINK_CONTROL[linkKey(from, to)] ?? { x: (p0.x + p2.x) / 2, y: (p0.y + p2.y) / 2 };
  const inv = 1 - t;
  return {
    x: inv * inv * p0.x + 2 * inv * t * cp.x + t * t * p2.x,
    y: inv * inv * p0.y + 2 * inv * t * cp.y + t * t * p2.y,
  };
}

export function routeCurveTangent(from: CityId, to: CityId, t: number): MapPoint {
  const p0 = CITY_LP[from];
  const p2 = CITY_LP[to];
  const cp = LINK_CONTROL[linkKey(from, to)] ?? { x: (p0.x + p2.x) / 2, y: (p0.y + p2.y) / 2 };
  const dx = 2 * (1 - t) * (cp.x - p0.x) + 2 * t * (p2.x - cp.x);
  const dy = 2 * (1 - t) * (cp.y - p0.y) + 2 * t * (p2.y - cp.y);
  const len = Math.hypot(dx, dy) || 1;
  return { x: dx / len, y: dy / len };
}

export type MapHit =
  | { kind: 'city'; cityId: CityId }
  | { kind: 'factory' }
  | { kind: 'road'; link: RoadLink }
  | null;

/**
 * Hit test in 640x360 logical-pixel space: checks city districts first (radius 34 LP),
 * then the West Valley Battery Workshop plot (radius 20 LP),
 * then samples each of the 6 road corridors (distance <= 9.5 LP).
 */
export function hitTestMap(lpX: number, lpY: number): MapHit {
  for (const id of CITY_IDS) {
    const p = CITY_LP[id];
    if (Math.hypot(lpX - p.x, lpY - p.y) <= 34) {
      return { kind: 'city', cityId: id };
    }
  }
  if (Math.hypot(lpX - FACTORY_PLOT_LP.x, lpY - FACTORY_PLOT_LP.y) <= 20) {
    return { kind: 'factory' };
  }
  let closest: { link: RoadLink; dist: number } | null = null;
  for (const rl of ROAD_LINKS) {
    for (let i = 2; i <= 22; i++) {
      const pt = routeCurvePoint(rl.from, rl.to, i / 24);
      const d = Math.hypot(lpX - pt.x, lpY - pt.y);
      if (d <= 9.5 && (!closest || d < closest.dist)) {
        closest = { link: rl, dist: d };
      }
    }
  }
  return closest ? { kind: 'road', link: closest.link } : null;
}

const BAYER4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

interface BayGeography {
  land: Uint8Array;
  seaDist: Uint8Array;
  inlandDist: Uint8Array;
  coastPixels: Array<{ x: number; y: number }>;
}

let cachedGeo: BayGeography | null = null;

function buildGeography(): BayGeography {
  if (cachedGeo) return cachedGeo;

  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = MAP_W;
  maskCanvas.height = MAP_H;
  const mctx = maskCanvas.getContext('2d')!;
  mctx.clearRect(0, 0, MAP_W, MAP_H);
  mctx.fillStyle = '#FFFFFF';

  // 1. West Bay Mainland Peninsula (Alley, Night Market, Tidal Peninsula, northern highlands)
  mctx.beginPath();
  mctx.moveTo(0, 0);
  mctx.lineTo(344, 0);
  mctx.bezierCurveTo(354, 42, 326, 72, 304, 96);
  mctx.bezierCurveTo(286, 120, 310, 152, 330, 180);
  mctx.bezierCurveTo(352, 210, 396, 236, 402, 272);
  mctx.bezierCurveTo(408, 304, 372, 326, 328, 322);
  mctx.bezierCurveTo(284, 318, 250, 302, 200, 308);
  mctx.bezierCurveTo(150, 314, 92, 342, 36, 360);
  mctx.lineTo(0, 360);
  mctx.closePath();
  mctx.fill();

  // 2. East Tech Island (Glass Bay)
  mctx.beginPath();
  mctx.moveTo(516, 42);
  mctx.bezierCurveTo(578, 28, 628, 56, 640, 102);
  mctx.lineTo(640, 236);
  mctx.bezierCurveTo(604, 246, 550, 234, 504, 204);
  mctx.bezierCurveTo(474, 182, 468, 138, 482, 92);
  mctx.bezierCurveTo(490, 62, 498, 48, 516, 42);
  mctx.closePath();
  mctx.fill();

  // 3. Mid-bay Artificial Tunnel Island on Alley<->Glass expressway
  mctx.beginPath();
  mctx.ellipse(394, 174, 19, 10, -0.14, 0, Math.PI * 2);
  mctx.fill();

  // 4. Scenic coastal emerald islets
  mctx.beginPath();
  mctx.ellipse(442, 302, 16, 8, 0.22, 0, Math.PI * 2);
  mctx.fill();
  mctx.beginPath();
  mctx.ellipse(430, 36, 17, 8, -0.24, 0, Math.PI * 2);
  mctx.fill();

  const img = mctx.getImageData(0, 0, MAP_W, MAP_H).data;
  const total = MAP_W * MAP_H;
  const land = new Uint8Array(total);
  const seaDist = new Uint8Array(total);
  const inlandDist = new Uint8Array(total);

  for (let i = 0; i < total; i++) {
    land[i] = img[i * 4 + 3] > 128 ? 1 : 0;
    seaDist[i] = land[i] ? 0 : 255;
    inlandDist[i] = land[i] ? 255 : 0;
  }

  const runDist = (arr: Uint8Array) => {
    for (let y = 0; y < MAP_H; y++) {
      for (let x = 0; x < MAP_W; x++) {
        const i = y * MAP_W + x;
        let v = arr[i];
        if (v === 0) continue;
        if (x > 0 && arr[i - 1] + 1 < v) v = arr[i - 1] + 1;
        if (y > 0 && arr[i - MAP_W] + 1 < v) v = arr[i - MAP_W] + 1;
        if (x > 0 && y > 0 && arr[i - MAP_W - 1] + 1.4 < v) v = Math.min(255, arr[i - MAP_W - 1] + 1);
        arr[i] = v;
      }
    }
    for (let y = MAP_H - 1; y >= 0; y--) {
      for (let x = MAP_W - 1; x >= 0; x--) {
        const i = y * MAP_W + x;
        let v = arr[i];
        if (v === 0) continue;
        if (x < MAP_W - 1 && arr[i + 1] + 1 < v) v = arr[i + 1] + 1;
        if (y < MAP_H - 1 && arr[i + MAP_W] + 1 < v) v = arr[i + MAP_W] + 1;
        if (x < MAP_W - 1 && y < MAP_H - 1 && arr[i + MAP_W + 1] + 1.4 < v)
          v = Math.min(255, arr[i + MAP_W + 1] + 1);
        arr[i] = v;
      }
    }
  };

  runDist(seaDist);
  runDist(inlandDist);

  const coastPixels: Array<{ x: number; y: number }> = [];
  for (let y = 2; y < MAP_H - 2; y++) {
    for (let x = 2; x < MAP_W - 2; x++) {
      const d = seaDist[y * MAP_W + x];
      if (d === 3 || d === 7) coastPixels.push({ x, y });
    }
  }

  cachedGeo = { land, seaDist, inlandDist, coastPixels };
  return cachedGeo;
}

function strokePixelCurve(
  ctx: Ctx,
  from: CityId,
  to: CityId,
  width: number,
  color: string,
  step = 0.004,
  dashPeriod = 0,
  dashOffset = 0,
): void {
  ctx.fillStyle = color;
  let acc = 0;
  let prev = routeCurvePoint(from, to, 0);
  const half = Math.floor(width / 2);
  for (let t = step; t <= 1.0001; t += step) {
    const pt = routeCurvePoint(from, to, Math.min(1, t));
    acc += Math.hypot(pt.x - prev.x, pt.y - prev.y);
    prev = pt;
    if (dashPeriod > 0) {
      const m = ((acc - dashOffset) % dashPeriod + dashPeriod) % dashPeriod;
      if (m > dashPeriod * 0.45) continue;
    }
    ctx.fillRect(Math.round(pt.x) - half, Math.round(pt.y) - half, width, width);
  }
}

/**
 * Draws a fine layered 2.5D diorama tree on the 640x360 bay map (broadleaf, pine, or coastal palm).
 */
function drawMapTree(
  ctx: Ctx,
  tx: number,
  ty: number,
  night: boolean,
  golden: boolean,
  kind: 'broad' | 'pine' | 'palm',
): void {
  const put = brush(ctx);
  put(tx - 2, ty + 2, 6, 2, night ? 'rgba(6,12,24,0.45)' : 'rgba(26,52,72,0.22)');
  const cDeep = night ? '#0E2028' : golden ? '#2F5C30' : '#2C6634';
  const cDark = night ? '#152C32' : golden ? '#3E7238' : '#3C7E3B';
  const cMid = night ? '#1E3E44' : golden ? '#5E9844' : '#5EA84C';
  const cLit = night ? '#326068' : golden ? '#9AC85E' : '#96D668';
  const cRim = night ? '#4C848E' : golden ? '#D4E47C' : '#C8F088';

  if (kind === 'pine') {
    put(tx, ty - 6, 1, 1, cRim);
    put(tx - 1, ty - 5, 3, 2, cLit);
    put(tx - 2, ty - 3, 5, 2, cMid);
    put(tx - 3, ty - 1, 7, 2, cDark);
    put(tx - 2, ty, 5, 1, cDeep);
    put(tx, ty - 4, 2, 2, cLit);
    put(tx, ty + 1, 1, 2, '#4C3624');
  } else if (kind === 'palm') {
    put(tx, ty - 3, 1, 5, night ? '#48382C' : '#96704C');
    put(tx - 1, ty - 1, 1, 2, night ? '#3A2C22' : '#B88E62');
    put(tx - 3, ty - 5, 7, 1, cMid);
    put(tx - 2, ty - 6, 5, 2, cLit);
    put(tx - 4, ty - 4, 2, 1, cDark);
    put(tx + 3, ty - 4, 2, 1, cDark);
    put(tx - 1, ty - 6, 2, 1, cRim);
  } else {
    put(tx - 3, ty - 2, 7, 4, cDeep);
    put(tx - 2, ty - 3, 6, 4, cDark);
    put(tx - 2, ty - 4, 5, 3, cMid);
    put(tx - 1, ty - 4, 3, 2, cLit);
    put(tx, ty - 4, 2, 1, cRim);
    put(tx, ty + 1, 1, 2, '#4C3624');
  }
}

/**
 * Draws a miniature 2.5D sunlit coastal cottage/warehouse roof cluster for rural warmth.
 */
function drawMapCottage(
  ctx: Ctx,
  cx: number,
  cy: number,
  night: boolean,
  roofColor: string,
): void {
  const put = brush(ctx);
  put(cx - 4, cy + 2, 9, 2, night ? 'rgba(6,12,24,0.45)' : 'rgba(26,52,72,0.24)');
  put(cx - 3, cy - 2, 7, 5, night ? '#242E3E' : '#564438');
  put(cx - 2, cy - 1, 5, 3, night ? '#5A6678' : '#F4E8D2');
  put(cx - 4, cy - 4, 9, 3, roofColor);
  put(cx - 3, cy - 4, 7, 1, night ? '#7A889A' : '#FFF0D4');
  if (night) {
    put(cx - 1, cy, 2, 1, '#FFE084');
  }
}

/**
 * Pre-bakes the static 2.5D diorama terrain on 640x360:
 * - 5-band Bayer-dithered bathymetry + underwater shoals
 * - 2.5D vertical coastal cliff / seawall embankment cross-sections along southern edges!
 * - Terraced highlands with directional sunlight & south-west ridge shade
 * - Terraced farmlands, fine forest groves, harbor concrete aprons, and all 6 road/bridge decks.
 */
function bakeStaticTerrain(canvas: HTMLCanvasElement, profile: AmbienceProfile): void {
  canvas.width = MAP_W;
  canvas.height = MAP_H;
  const ctx = canvas.getContext('2d')!;
  const geo = buildGeography();
  const img = ctx.createImageData(MAP_W, MAP_H);
  const d = img.data;

  const isNight = profile.id === 'night';
  const isDusk = profile.id === 'dusk';
  const isGolden = profile.id === 'golden';

  const beachCol: [number, number, number] = isNight
    ? [74, 82, 98]
    : isDusk
      ? [174, 162, 166]
      : isGolden
        ? [244, 214, 158]
        : [238, 222, 182];
  const grassLow: [number, number, number] = isNight
    ? [36, 66, 76]
    : isDusk
      ? [98, 128, 122]
      : isGolden
        ? [162, 190, 108]
        : [148, 200, 118];
  const grassMid: [number, number, number] = isNight
    ? [30, 56, 68]
    : isDusk
      ? [82, 112, 112]
      : isGolden
        ? [138, 170, 92]
        : [124, 182, 94];
  const grassHi: [number, number, number] = isNight
    ? [24, 46, 60]
    : isDusk
      ? [68, 96, 102]
      : isGolden
        ? [116, 150, 78]
        : [102, 162, 78];
  const ridgeShade: [number, number, number] = isNight
    ? [12, 24, 38]
    : isDusk
      ? [52, 76, 86]
      : isGolden
        ? [92, 122, 62]
        : [78, 134, 64];
  const shallowsAqua: [number, number, number] = isNight
    ? [34, 72, 108]
    : isDusk
      ? [106, 134, 176]
      : isGolden
        ? [136, 202, 190]
        : [98, 216, 210];
  const cliffLit: [number, number, number] = isNight
    ? [52, 62, 82]
    : isDusk
      ? [124, 116, 126]
      : [184, 168, 144];
  const cliffDark: [number, number, number] = isNight
    ? [32, 42, 58]
    : isDusk
      ? [88, 86, 100]
      : [136, 124, 106];

  for (let y = 0; y < MAP_H; y++) {
    const bRow = BAYER4[y & 3];
    for (let x = 0; x < MAP_W; x++) {
      const idx = y * MAP_W + x;
      const pIdx = idx * 4;
      const bayer = (bRow[x & 3] + 0.5) / 16;

      if (!geo.land[idx]) {
        // Check if this water pixel sits directly below a southern land edge -> 2.5D cliff/seawall face!
        let cliffDepth = 0;
        for (let k = 1; k <= 5; k++) {
          if (y - k >= 0 && geo.land[(y - k) * MAP_W + x]) {
            cliffDepth = k;
            break;
          }
        }
        if (cliffDepth > 0 && cliffDepth <= 4) {
          const col = cliffDepth <= 2 ? cliffLit : cliffDark;
          d[pIdx] = col[0];
          d[pIdx + 1] = col[1];
          d[pIdx + 2] = col[2];
          d[pIdx + 3] = 255;
          continue;
        }
        if (cliffDepth === 5) {
          // Cast water shadow strip right below the 2.5D embankment wall
          d[pIdx] = Math.round(profile.seaDeep[0] * 0.72);
          d[pIdx + 1] = Math.round(profile.seaDeep[1] * 0.72);
          d[pIdx + 2] = Math.round(profile.seaDeep[2] * 0.78);
          d[pIdx + 3] = 255;
          continue;
        }

        // 5-band Bayer-dithered coastal bathymetry
        const sd = geo.seaDist[idx];
        let col: readonly [number, number, number];
        if (sd <= 4) {
          col = shallowsAqua;
        } else if (sd <= 12) {
          const f = (sd - 4) / 8;
          col = bayer > f ? shallowsAqua : profile.seaShallow;
        } else if (sd <= 26) {
          const f = (sd - 12) / 14;
          col = bayer > f ? profile.seaShallow : profile.seaMid;
        } else if (sd <= 50) {
          const f = (sd - 26) / 24;
          col = bayer > f ? profile.seaMid : profile.seaDeep;
        } else {
          col = profile.seaDeep;
        }
        d[pIdx] = col[0];
        d[pIdx + 1] = col[1];
        d[pIdx + 2] = col[2];
        d[pIdx + 3] = 255;
      } else {
        // 2.5D Terraced Coastal Hills with Directional Top-Right Sunlight & SW Ridge Shadows
        const id = geo.inlandDist[idx];
        const hillNoise =
          Math.sin(x * 0.028) * 6 + Math.cos(y * 0.034) * 6 + Math.sin((x + y) * 0.018) * 4;
        const elev = id + hillNoise;
        const southElev =
          y + 2 < MAP_H && geo.land[idx + MAP_W * 2]
            ? geo.inlandDist[idx + MAP_W * 2] + Math.sin(x * 0.028) * 6 + Math.cos((y + 2) * 0.034) * 6
            : 0;

        let col: readonly [number, number, number];
        if (id <= 3) {
          col = beachCol;
        } else if (elev < 24) {
          col = grassLow;
        } else if (elev < 46) {
          col = southElev < 24 ? ridgeShade : grassMid;
        } else {
          col = southElev < 46 ? ridgeShade : grassHi;
        }

        const grain = ((x * 13 + y * 29) & 15) === 0 ? (isNight ? 3 : 5) : 0;
        d[pIdx] = Math.min(255, col[0] + grain);
        d[pIdx + 1] = Math.min(255, col[1] + grain);
        d[pIdx + 2] = Math.min(255, col[2] + grain);
        d[pIdx + 3] = 255;
      }
    }
  }
  ctx.putImageData(img, 0, 0);

  const put = brush(ctx);

  // Sunlit terraced farmlands in West Valley with crisp irrigation borders
  const farms = [
    { x: 60, y: 120, w: 38, h: 22 },
    { x: 106, y: 94, w: 32, h: 18 },
    { x: 34, y: 158, w: 36, h: 22 },
    { x: 162, y: 196, w: 36, h: 18 },
  ];
  for (const f of farms) {
    put(f.x - 1, f.y - 1, f.w + 2, f.h + 2, isNight ? '#1C2C2E' : isDusk ? '#687A62' : '#7BA256');
    put(f.x, f.y, f.w, f.h, isNight ? '#283A38' : isDusk ? '#8E9876' : '#D4DA82');
    put(f.x, f.y, f.w, 1, isNight ? '#3A504C' : '#EFF0AC');
    for (let ry = f.y + 3; ry < f.y + f.h; ry += 4) {
      put(f.x + 2, ry, f.w - 4, 1, isNight ? '#1E2E2E' : isDusk ? '#6E7E66' : '#AFC468');
    }
  }

  // Rural coastal hamlet cottages tucked near farmlands & hillside coves
  const cottages: Array<[number, number, string]> = [
    [94, 152, isNight ? '#5C3034' : '#C8563E'],
    [106, 156, isNight ? '#3A4E62' : '#4E82A4'],
    [48, 194, isNight ? '#5C3034' : '#C8563E'],
    [144, 86, isNight ? '#584434' : '#D68438'],
    [224, 246, isNight ? '#5C3034' : '#C8563E'],
    [562, 198, isNight ? '#3A4E62' : '#4A88A8'],
  ];
  for (const [cx, cy, roof] of cottages) {
    drawMapCottage(ctx, cx, cy, isNight, roof);
  }

  // Lush Y-sorted clustered forest groves (natural dense woodland pockets + coastal palms!)
  const r = dice(739);
  const trees: Array<{ x: number; y: number; kind: 'broad' | 'pine' | 'palm' }> = [];

  const canPlaceTree = (tx: number, ty: number) => {
    if (tx < 8 || tx >= MAP_W - 8 || ty < 8 || ty >= MAP_H - 8) return false;
    const idx = ty * MAP_W + tx;
    if (!geo.land[idx] || geo.inlandDist[idx] < 5) return false;
    for (const cid of CITY_IDS) {
      if (Math.hypot(tx - CITY_LP[cid].x, ty - CITY_LP[cid].y) < 40) return false;
    }
    if (Math.hypot(tx - 170, ty - 210) < 26) return false; // workshop industrial plot
    if (isReservedDistrictFootprint(tx, ty)) return false;
    for (const f of farms) {
      if (tx >= f.x - 4 && tx <= f.x + f.w + 4 && ty >= f.y - 4 && ty <= f.y + f.h + 4) return false;
    }
    for (const [cx, cy] of cottages) {
      if (Math.hypot(tx - cx, ty - cy) < 11) return false;
    }
    return true;
  };

  // Seed 44 organic grove centers with 4..7 tightly clustered trees each
  for (let g = 0; g < 44; g++) {
    const gx = 16 + r(MAP_W - 32);
    const gy = 16 + r(MAP_H - 32);
    if (!canPlaceTree(gx, gy)) continue;
    const count = 4 + r(4);
    const gKind: 'broad' | 'pine' | 'palm' =
      geo.inlandDist[gy * MAP_W + gx] <= 11
        ? 'palm'
        : g % 3 === 0
          ? 'pine'
          : 'broad';
    for (let k = 0; k < count; k++) {
      const tx = gx + r(22) - 11;
      const ty = gy + r(16) - 8;
      if (canPlaceTree(tx, ty)) {
        const kind =
          geo.inlandDist[ty * MAP_W + tx] <= 10
            ? 'palm'
            : k === 0 && g % 2 === 0
              ? 'pine'
              : gKind;
        trees.push({ x: tx, y: ty, kind });
      }
    }
  }
  // Sprinkle accent palms on scenic emerald islets & sandy east-island bays
  for (const [px, py] of [
    [438, 300], [446, 303], [426, 35], [435, 37],
    [500, 108], [508, 178], [588, 72], [608, 176], [248, 294], [156, 304],
  ]) {
    if (px < MAP_W - 6 && py < MAP_H - 6 && geo.land[py * MAP_W + px]) {
      trees.push({ x: px, y: py, kind: 'palm' });
    }
  }

  // Sort strictly by Y so southern canopies naturally overlap northern trunks in 2.5D!
  trees.sort((a, b) => a.y - b.y);
  for (const t of trees) {
    drawMapTree(ctx, t.x, t.y, isNight, isGolden, t.kind);
  }

  // Rich 4-City Economic Surroundings: wholesale yards, night-market alleys, container yard,
  // harbor freight rail spur -> workshop siding, and Glass Bay silicon tech campus!
  bakeDistrictSurroundings(ctx, profile);

  // Cozy southern wooden marina pier & moored fishing boats near Alley/Tidal cove
  put(196, 306, 4, 15, isNight ? '#44382C' : '#A67C52');
  put(197, 306, 2, 14, isNight ? '#5C4C3E' : '#D4AE7C');
  put(192, 315, 12, 3, isNight ? '#44382C' : '#B68A5E');
  put(186, 316, 5, 2, '#FBF8F1');
  put(205, 318, 6, 2, '#D9583B');

  // Concrete Quays, Seawall Plazas & Urban Aprons beneath the 4 Districts
  for (const cid of CITY_IDS) {
    const p = CITY_LP[cid];
    if (cid === 'tidal') {
      // Deepwater stone harbor quay extending into bay with 2.5D vertical concrete wall!
      put(p.x - 28, p.y - 14, 58, 30, isNight ? '#465466' : '#B6C0CA');
      put(p.x - 26, p.y - 12, 54, 26, isNight ? '#5C6C7E' : '#DCE2E8');
      put(p.x - 28, p.y + 16, 58, 5, isNight ? '#283444' : '#6A7A8C'); // 2.5D quay drop wall
      // Berth dock piers jutting right into harbor water
      put(p.x + 28, p.y - 4, 20, 7, isNight ? '#526274' : '#CFD8E0');
      put(p.x + 28, p.y + 3, 20, 3, isNight ? '#243040' : '#6A7A8C');
    } else if (cid === 'glass') {
      put(p.x - 26, p.y - 16, 52, 32, isNight ? '#34485E' : '#C2D4E2');
      put(p.x - 24, p.y - 14, 48, 28, isNight ? '#445C74' : '#E6F0F6');
      put(p.x - 26, p.y + 16, 52, 3, isNight ? '#1E2C3E' : '#7E96AA');
      // Helipad 'H' on east edge of tech island
      disk(ctx, p.x + 24, p.y + 12, 7, isNight ? '#304458' : '#A4B8C8');
      put(p.x + 22, p.y + 9, 1, 6, '#FFFFFF');
      put(p.x + 26, p.y + 9, 1, 6, '#FFFFFF');
      put(p.x + 22, p.y + 12, 5, 1, '#FFFFFF');
    } else {
      disk(ctx, p.x, p.y + 3, 23, isNight ? '#3A4656' : '#D4CCB8');
      disk(ctx, p.x, p.y + 1, 20, isNight ? '#4C586A' : '#ECE6D8');
    }
  }

  // --- Clean 2.5D Infrastructure: All 6 Differentiated Road & Bridge Corridors ---
  for (const rl of ROAD_LINKS) {
    const key = linkKey(rl.from, rl.to);
    if (rl.kind === 'bridge') {
      // Bridge piers dropping into bay water + soft sea shadow
      for (let t = 0.2; t <= 0.82; t += 0.12) {
        const pt = routeCurvePoint(rl.from, rl.to, t);
        const rx = Math.round(pt.x);
        const ry = Math.round(pt.y);
        if (!geo.land[ry * MAP_W + rx]) {
          put(rx - 1, ry + 1, 3, 7, isNight ? '#2A384A' : '#7E8E9E');
          put(rx, ry + 7, 3, 2, rgb(profile.foam, 0.45));
        }
      }
      ctx.save();
      ctx.translate(-2, 5);
      strokePixelCurve(ctx, rl.from, rl.to, 5, rgb(profile.shadowInk, 0.28), 0.006);
      ctx.restore();

      // Bridge railings & clean deck
      strokePixelCurve(ctx, rl.from, rl.to, 7, isNight ? '#3C4E64' : '#7A8C9E', 0.004);
      strokePixelCurve(ctx, rl.from, rl.to, 4, isNight ? '#6A7B92' : '#F2EFE8', 0.004);

      if (key === 'glass:night') {
        // Twin vermilion suspension portal towers + hanging cable hints
        for (const t of [0.36, 0.66]) {
          const pt = routeCurvePoint(rl.from, rl.to, t);
          put(Math.round(pt.x) - 2, Math.round(pt.y) - 14, 5, 16, '#9E2A22');
          put(Math.round(pt.x) - 1, Math.round(pt.y) - 13, 3, 14, '#D84838');
          put(Math.round(pt.x) + 1, Math.round(pt.y) - 13, 1, 13, '#FFA688');
          if (isNight) put(Math.round(pt.x), Math.round(pt.y) - 15, 2, 2, '#FF5E4E');
        }
      } else if (key === 'glass:tidal') {
        // Twin white A-frame cable-stayed towers with beacon tips
        for (const t of [0.35, 0.67]) {
          const pt = routeCurvePoint(rl.from, rl.to, t);
          const bx = Math.round(pt.x);
          const by = Math.round(pt.y);
          put(bx - 2, by - 16, 4, 18, isNight ? '#5C7088' : '#8A9CAE');
          put(bx - 1, by - 16, 2, 16, isNight ? '#B8CCE0' : '#FFFFFF');
          put(bx - 1, by - 17, 2, 2, '#EE584A');
        }
      } else if (key === 'alley:glass') {
        // Mid-bay Artificial Island with seawall & dual illuminated tunnel portals
        put(380, 168, 28, 12, isNight ? '#445264' : '#D8D4C8');
        put(382, 170, 24, 8, isNight ? '#284E44' : '#6AA05A');
        put(384, 172, 6, 5, '#1E2836'); // West tunnel portal
        put(398, 172, 6, 5, '#1E2836'); // East tunnel portal
        put(386, 173, 2, 2, '#FFE084');
        put(400, 173, 2, 2, '#FFE084');
      }
    } else if (rl.kind === 'coastal') {
      // Grounded coastal embankment shoulder beneath highway
      strokePixelCurve(ctx, rl.from, rl.to, 9, isNight ? 'rgba(18,28,44,0.65)' : 'rgba(92,102,88,0.45)', 0.004);
      strokePixelCurve(ctx, rl.from, rl.to, 7, isNight ? '#4C5C70' : '#FFFFFF', 0.004);
      strokePixelCurve(ctx, rl.from, rl.to, 4, isNight ? '#525E6E' : '#E2D2AA', 0.004);
      for (let t = 0.2; t <= 0.82; t += 0.12) {
        const pt = routeCurvePoint(rl.from, rl.to, t);
        drawMapTree(ctx, Math.round(pt.x), Math.round(pt.y) - 6, isNight, isGolden, 'palm');
      }
    } else {
      if (key === 'night:tidal') {
        ctx.save();
        ctx.translate(0, 3);
        strokePixelCurve(ctx, rl.from, rl.to, 7, rgb(profile.shadowInk, 0.25), 0.004);
        ctx.restore();
      } else {
        // Grounded gravel/earth embankment shoulder so inland roads sit into the landscape
        strokePixelCurve(ctx, rl.from, rl.to, 9, isNight ? 'rgba(18,28,44,0.65)' : 'rgba(84,96,74,0.42)', 0.004);
      }
      strokePixelCurve(ctx, rl.from, rl.to, 7, isNight ? '#344052' : '#6A7A8A', 0.004);
      strokePixelCurve(ctx, rl.from, rl.to, 4, isNight ? '#4C5C70' : '#BCC4CC', 0.004);
      strokePixelCurve(ctx, rl.from, rl.to, 1, isNight ? '#E8C87A' : '#FFFFFF', 0.006, 9, 0);
    }

    // Tiny warm streetlamp dots along bridges & highways at night
    if (isNight || isDusk) {
      for (let t = 0.15; t <= 0.86; t += 0.1) {
        const pt = routeCurvePoint(rl.from, rl.to, t);
        put(Math.round(pt.x), Math.round(pt.y) - 3, 1, 1, '#FFE496');
      }
    }
  }
}

/**
 * Draws the 4 high-detail animated 2.5D city districts + dynamic player-built growth landmarks!
 */
function drawMapLandmarks(
  ctx: Ctx,
  state: GameState,
  timeSec: number,
  profile: AmbienceProfile,
  hoveredCity: CityId | null,
  selectedDest: CityId | null,
  currentCity: CityId,
  activeMilestone: MapMilestoneFx | null,
  assetPack?: AssetPackRegistry,
): void {
  const put = brush(ctx);
  const night = profile.neonAlpha > 0.45;
  const lamp = profile.lampAlpha;

  for (const cid of CITY_IDS) {
    const { x, y } = CITY_LP[cid];

    // Stepped pixel city district glow pool at night (no smooth vector radial gradient)
    if (night) {
      const glowRgb: readonly [number, number, number] =
        cid === 'glass' ? [92, 216, 255] : cid === 'night' ? [255, 134, 92] : [255, 204, 112];
      const glowAlpha = cid === 'night' ? 0.24 : 0.19;
      pixelGlowPool(ctx, x, y + 2, 34, glowRgb, glowAlpha);
    }

    // Crisp pixel selection / current-docked indicator ring directly on plaza
    if (cid === currentCity) {
      const pulse = 23 + Math.round(Math.sin(timeSec * 2.8) * 1.5);
      pixelRing(ctx, x, y + 2, pulse, '#E8901E', 2, false);
    }
    if (cid === selectedDest || cid === hoveredCity) {
      pixelRing(ctx, x, y + 2, 26, cid === selectedDest ? '#2563EB' : '#FFFFFF', 2, false);
    }

    const citySprite = assetPack?.getSlice(`map.${cid}`) ?? null;
    if (citySprite) {
      const tint = spriteAmbienceTint(profile);
      // Crisp pixel-stepped contact shadow directly under miniature city cluster
      pixelEllipse(
        ctx,
        x,
        y + 14,
        Math.round(citySprite.slice.w * 0.44),
        6,
        night ? 'rgba(6, 12, 24, 0.48)' : 'rgba(24, 46, 72, 0.22)',
      );

      drawTintedSpriteSlice(ctx, citySprite, x, y + 16, {
        tintColor: tint.tintColor,
        tintAlpha: tint.tintAlpha,
      });

      if (lamp > 0.22) {
        drawCityNightAccents(ctx, cid, x, y, timeSec, lamp);
      }

      if (cid === 'tidal') {
        const lx = x + Math.round(citySprite.slice.w * 0.34);
        const ly = y + 16 - Math.round(citySprite.slice.h * 0.8);
        const beamDx = Math.round(Math.cos(timeSec * 1.5) * 26);
        const beamDy = Math.round(Math.sin(timeSec * 1.5) * 9);
        const beamCol = night ? 'rgba(255,244,176,0.58)' : 'rgba(255,250,220,0.32)';
        for (let s = 1; s <= 12; s++) {
          const t = s / 12;
          const bx = Math.round(lx + beamDx * t);
          const by = Math.round(ly + beamDy * t);
          const sz = s > 7 ? 3 : 2;
          put(bx, by, sz, sz, beamCol);
        }
      }
      continue;
    }

    if (cid === 'alley') {
      // Shophouse rows + vaulted wholesale market hall + stacked crates
      put(x - 20, y - 10, 15, 14, night ? '#262C3C' : '#5A4434');
      put(x - 19, y - 9, 13, 12, night ? '#5A6274' : '#F4E6CE');
      put(x - 20, y - 12, 15, 3, '#C25038');
      put(x - 17, y - 4, 9, 3, '#E87236');
      if (lamp > 0.3) put(x - 16, y - 7, 3, 2, '#FFE084');

      // Vaulted central market hall
      put(x - 3, y - 16, 22, 20, night ? '#1E3430' : '#3A564A');
      put(x - 2, y - 15, 20, 18, night ? '#586472' : '#F6EFE2');
      put(x - 4, y - 20, 24, 6, night ? '#266A52' : '#3C9870');
      put(x - 1, y - 20, 18, 2, night ? '#6AC2A2' : '#A8E8CA');
      put(x + 2, y - 11, 12, 3, '#E8901E');
      put(x + 4, y - 4, 8, 7, '#2A3848');
      if (lamp > 0.3) put(x + 5, y - 3, 6, 5, '#FFDE8A');

      // Stacked wholesale parcel boxes on loading apron
      put(x - 14, y + 7, 6, 4, '#D6A464');
      put(x - 7, y + 8, 5, 3, '#52CBD2');
      put(x + 12, y + 6, 6, 4, '#E8763A');
    } else if (cid === 'night') {
      // Large rotating spoked Bay Ferris Wheel (radius 12 LP, 12 lit gondolas!)
      const wx = x + 14;
      const wy = y - 14;
      const wr = 12;
      put(wx - 4, wy + 2, 2, 14, '#4E6074');
      put(wx + 3, wy + 2, 2, 14, '#4E6074');
      for (let i = 0; i < 12; i++) {
        const ang = timeSec * 0.45 + (i / 12) * Math.PI * 2;
        const gx = wx + Math.round(Math.cos(ang) * wr);
        const gy = wy + Math.round(Math.sin(ang) * wr);
        put(gx - 1, gy - 1, 3, 3, ['#FF5E6C', '#FFD058', '#52E6E0', '#F484C4'][i % 4]);
      }
      put(wx - 1, wy - 1, 3, 3, night ? '#7CE2FF' : '#FFFFFF');

      // Market Archway + festive stall promenade + lanterns
      put(x - 20, y - 12, 22, 16, night ? '#241C2C' : '#583432');
      put(x - 19, y - 11, 20, 14, night ? '#484458' : '#F6E8D8');
      put(x - 22, y - 16, 26, 5, '#C64034');
      put(x - 19, y - 16, 20, 1, '#FFE098');
      for (let lx = x - 17; lx <= x - 2; lx += 4) {
        put(lx, y - 9, 2, 3, lamp > 0.2 ? '#FFE084' : '#F06040');
      }
      put(x - 17, y + 6, 8, 4, '#2A82C4');
      put(x - 7, y + 6, 8, 4, '#F4B840');
      put(x + 3, y + 6, 8, 4, '#E85A4A');
    } else if (cid === 'tidal') {
      // Docked Miniature Container Cargo Ship at the right berth pier!
      put(x + 28, y - 12, 22, 7, '#243C54');
      put(x + 29, y - 11, 20, 2, '#D94C3C');
      put(x + 31, y - 15, 5, 4, '#2E86C8');
      put(x + 37, y - 15, 5, 4, '#F4B840');
      put(x + 43, y - 17, 5, 6, '#FBF8F1');
      if (lamp > 0.3) put(x + 44, y - 15, 3, 2, '#FFE084');

      // Colorful 3D Container Stacks
      put(x - 22, y - 3, 11, 6, '#2E86C8');
      put(x - 22, y - 9, 11, 6, '#F4B840');
      put(x - 10, y - 3, 11, 6, '#3E9A72');
      put(x - 10, y - 9, 11, 6, '#D9583B');
      put(x - 16, y + 4, 12, 5, '#8C5AA8');

      // Twin Animated Port Gantry Cranes
      for (const offset of [-18, -3]) {
        put(x + offset, y - 22, 20, 3, '#D9583B');
        put(x + offset + 1, y - 22, 18, 1, '#FFA484');
        put(x + offset + 4, y - 19, 2, 17, '#344E68');
        put(x + offset + 12, y - 19, 2, 17, '#263A50');
      }
      const hoist = Math.round((Math.sin(timeSec * 1.4) + 1) * 3);
      put(x - 16, y - 19, 1, 5 + hoist, '#DCE6F0');
      put(x - 18, y - 14 + hoist, 5, 3, '#F4B840');

      // Tall Red-White Coastal Lighthouse + Sweeping Volumetric Beam!
      const lx = x + 17;
      put(lx - 3, y - 22, 7, 25, night ? '#BCC8D8' : '#FBF8F1');
      put(lx - 3, y - 18, 7, 4, '#D94C3C');
      put(lx - 3, y - 10, 7, 4, '#D94C3C');
      put(lx - 2, y - 25, 5, 3, '#FFF8C8');
      put(lx - 2, y - 27, 5, 2, '#D94C3C');
      const beamDx = Math.round(Math.cos(timeSec * 1.5) * 28);
      const beamDy = Math.round(Math.sin(timeSec * 1.5) * 10);
      ctx.save();
      ctx.strokeStyle = night ? 'rgba(255,244,176,0.62)' : 'rgba(255,250,220,0.3)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(lx, y - 24);
      ctx.lineTo(lx + beamDx, y - 24 + beamDy);
      ctx.stroke();
      ctx.restore();
    } else {
      // Glass Bay: Sleek Twin Glass Skyscrapers + Flanking Tower + Skybridge + Tech Dome
      // Flanking left tower
      put(x - 22, y - 20, 9, 24, night ? '#14263A' : '#2E5470');
      put(x - 21, y - 19, 7, 22, night ? '#26486A' : '#70BCE4');
      // Tall twin towers
      put(x - 11, y - 30, 11, 34, night ? '#14263A' : '#2A4E6A');
      put(x - 10, y - 29, 9, 32, night ? '#284C70' : '#7EC6EB');
      put(x - 2, y - 29, 1, 32, night ? '#7CE2FF' : '#FFFFFF');
      put(x + 4, y - 35, 11, 39, night ? '#14263A' : '#2A4E6A');
      put(x + 5, y - 34, 9, 37, night ? '#2E547A' : '#96D4EC');
      put(x + 13, y - 34, 1, 37, night ? '#7CE2FF' : '#FFFFFF');
      // Lit night office floors
      if (lamp > 0.3) {
        for (let fy = y - 30; fy < y - 2; fy += 5) {
          put(x + 6, fy, 6, 2, fy % 10 === 0 ? '#7CE2FF' : '#FFE496');
          if (fy > y - 27) put(x - 9, fy, 6, 2, '#FFE496');
        }
      }
      // Skybridge
      put(x, y - 19, 5, 5, '#2A4E6A');
      put(x, y - 18, 5, 3, night ? '#7CE2FF' : '#DFF4FF');
      // Blinking aviation lights
      const blink = Math.floor(timeSec * 1.4) % 2 === 0;
      put(x - 6, y - 33, 2, 3, blink ? '#FF5E4E' : '#8A302E');
      put(x + 9, y - 38, 2, 3, blink ? '#FF5E4E' : '#8A302E');
      // White Geodesic Tech Dome
      disk(ctx, x - 6, y + 6, 7, night ? '#5A7894' : '#D8ECF6');
      put(x - 9, y + 3, 6, 3, night ? '#8AC8EA' : '#FFFFFF');
    }
  }

  // --- Dynamic Player Growth Visualized Directly on the Bay Map! ---
  drawPlayerMapAssets(ctx, state, timeSec, profile, activeMilestone, assetPack);
}

/**
 * Draws the detailed miniature hero freight vehicle on the 640x360 bay map.
 */
function drawMapVehicleSprite(
  ctx: Ctx,
  x: number,
  y: number,
  dx: number,
  tier: VehicleTier,
  isTraveling: boolean,
  isAutopilot: boolean,
  isNight: boolean,
  timeSec: number,
  cargoBadgeColor?: string,
): void {
  const put = brush(ctx);
  const px = Math.round(x);
  const py = Math.round(y);
  const flip = dx < -0.15 ? -1 : 1;

  if (isAutopilot) {
    pixelRing(ctx, px, py - 3, 14, '#10B981', 1, true, Math.floor(timeSec * 12));
  }

  const w = tier === 'box-truck' ? 18 : tier === 'microvan' ? 15 : 12;
  put(px - Math.floor(w / 2), py + 2, w, 3, 'rgba(20, 36, 56, 0.36)');

  // Night headlight cone projecting along vehicle heading on the map!
  if (isNight && isTraveling) {
    ctx.save();
    const beamX = px + flip * (Math.floor(w / 2) + 2);
    const hg = ctx.createLinearGradient(beamX, py - 2, beamX + flip * 22, py - 2);
    hg.addColorStop(0, 'rgba(255, 246, 198, 0.72)');
    hg.addColorStop(1, 'rgba(255, 246, 198, 0)');
    ctx.fillStyle = hg;
    ctx.beginPath();
    ctx.moveTo(beamX, py - 4);
    ctx.lineTo(beamX + flip * 22, py - 9);
    ctx.lineTo(beamX + flip * 22, py + 4);
    ctx.lineTo(beamX, py);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  if (isTraveling) {
    for (let i = 1; i <= 3; i++) {
      const tx = px - flip * (Math.floor(w / 2) + i * 4);
      put(tx, py, 2, 1, `rgba(244, 236, 220, ${(0.85 - i * 0.22).toFixed(2)})`);
    }
  }

  const bodyCol = tier === 'box-truck' ? '#F4B840' : tier === 'microvan' ? '#FBF8F1' : '#5EC898';
  const trimCol = tier === 'box-truck' ? '#1F6FA8' : tier === 'microvan' ? '#2563EB' : '#E8901E';
  const outline = '#182432';

  put(px - Math.floor(w / 2) - 1, py - 7, w + 2, 8, outline);
  put(px - Math.floor(w / 2), py - 6, w, 6, bodyCol);
  put(px - Math.floor(w / 2), py - 6, w, 1, '#FFFFFF');
  put(px - Math.floor(w / 2), py - 3, w, 1, trimCol);
  const winX = flip > 0 ? px + Math.floor(w / 2) - 4 : px - Math.floor(w / 2) + 1;
  put(winX, py - 5, 3, 3, '#9AD3F7');
  put(px - Math.floor(w / 2) + 2, py + 1, 3, 2, outline);
  put(px + Math.floor(w / 2) - 5, py + 1, 3, 2, outline);
  // Special shipment badge pixel atop roof (cyan = raw cells, emerald-gold = factory finished, red-gold = urgent commission)
  if (cargoBadgeColor) {
    put(px - 2, py - 9, 4, 2, outline);
    put(px - 1, py - 9, 2, 2, cargoBadgeColor);
  }
}

export interface MapRenderInput {
  state: GameState;
  selectedDest: CityId | null;
  hovered: MapHit;
  loopDraft: CityId[] | null;
  ambience: AmbienceId;
  timeMs: number;
  reducedMotion: boolean;
}

export interface BayMapRendererApi {
  draw: (input: MapRenderInput) => void;
  triggerMilestone: (kind: MapMilestoneKind) => void;
  clientToLogical: (clientX: number, clientY: number) => MapPoint | null;
  logicalToPercent: (p: MapPoint) => { leftPct: number; topPct: number };
  getView: () => MapViewState;
  zoomAt: (delta: number, normX?: number, normY?: number) => MapViewState;
  panBy: (dxCss: number, dyCss: number) => MapViewState;
  resetView: () => MapViewState;
}

/**
 * Core 640x360 LP 2.5D Interactive Bay Trade Atlas Renderer.
 * Features vertical coastal relief, 4-phase lighting (incl. Neon Night), map-embedded growth landmarks,
 * living harbor vessels & ambient highway traffic, de-cluttered routes, and smooth pan & zoom.
 */
export function bayMapRenderer(canvas: HTMLCanvasElement, assetPack?: AssetPackRegistry): BayMapRendererApi {
  const staticCanvas = document.createElement('canvas');
  const offCanvas = document.createElement('canvas');
  offCanvas.width = MAP_W;
  offCanvas.height = MAP_H;
  const oCtx = offCanvas.getContext('2d', { alpha: false })!;
  const ctx = canvas.getContext('2d', { alpha: false })!;

  let bakedAmbience: AmbienceId | null = null;
  let lastProfile: AmbienceProfile = AMBIENCES.sunlit;
  let fromProfile: AmbienceProfile = AMBIENCES.sunlit;
  let targetAmbience: AmbienceId = 'sunlit';
  let transitionStart = 0;

  let view: MapViewState = { zoom: 1, panX: 0, panY: 0 };
  let lastArrivalCity: CityId | null = null;
  let arrivalRippleUntil = 0;
  let lastDeliveries = -1;
  let hasPainted = false;
  let lastIsNight = false;
  let lastTimeSec = 0;
  let activeMilestone: MapMilestoneFx | null = null;

  function presentOffscreen(isNight: boolean) {
    if (!canvas.width || !canvas.height) return;
    const srcW = MAP_W / view.zoom;
    const srcH = MAP_H / view.zoom;
    const srcX = MAP_W / 2 + view.panX - srcW / 2;
    const srcY = MAP_H / 2 + view.panY - srcH / 2;

    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(offCanvas, srcX, srcY, srcW, srcH, 0, 0, canvas.width, canvas.height);

    // Gentle atmospheric corner sheen (sun warmth by day, cool moon sheen by night)
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const sg = ctx.createRadialGradient(
      canvas.width * 0.88,
      canvas.height * 0.08,
      8,
      canvas.width * 0.88,
      canvas.height * 0.08,
      canvas.width * 0.55,
    );
    sg.addColorStop(0, rgb(lastProfile.sunColor, isNight ? 0.1 : 0.16));
    sg.addColorStop(1, rgb(lastProfile.sunColor, 0));
    ctx.fillStyle = sg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
  }

  function clampView(next: MapViewState): MapViewState {
    const zoom = Math.max(1, Math.min(2.2, Math.round(next.zoom * 100) / 100));
    const maxPanX = (MAP_W * (zoom - 1)) / (2 * zoom);
    const maxPanY = (MAP_H * (zoom - 1)) / (2 * zoom);
    return {
      zoom,
      panX: Math.max(-maxPanX, Math.min(maxPanX, next.panX)),
      panY: Math.max(-maxPanY, Math.min(maxPanY, next.panY)),
    };
  }

  const ensureCanvasSize = () => {
    const parent = canvas.parentElement;
    if (!parent || parent.clientWidth === 0 || parent.clientHeight === 0) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const maxW = Math.max(320, parent.clientWidth);
    const maxH = Math.max(180, parent.clientHeight);
    const scale = Math.max(1, Math.min(2, Math.round(Math.min((maxW * dpr) / MAP_W, (maxH * dpr) / MAP_H)) || 1));
    const dw = MAP_W * scale;
    const dh = MAP_H * scale;
    if (canvas.width !== dw || canvas.height !== dh) {
      canvas.width = dw;
      canvas.height = dh;
      if (hasPainted) presentOffscreen(lastIsNight);
    }
  };

  ensureCanvasSize();
  if (canvas.parentElement) new ResizeObserver(ensureCanvasSize).observe(canvas.parentElement);

  return {
    getView: () => ({ ...view }),

    triggerMilestone(kind: MapMilestoneKind) {
      activeMilestone = {
        kind,
        startedAtSec: lastTimeSec,
        durationSec: kind === 'factory' ? 4.5 : 3.2,
      };
    },

    zoomAt(delta: number, normX = 0.5, normY = 0.5) {
      const oldZ = view.zoom;
      const newZ = Math.max(1, Math.min(2.2, oldZ + delta));
      if (newZ === oldZ) return { ...view };
      // Keep the logical point under (normX, normY) stationary while zooming
      const focusLpX = MAP_W / 2 + view.panX + ((normX - 0.5) * MAP_W) / oldZ;
      const focusLpY = MAP_H / 2 + view.panY + ((normY - 0.5) * MAP_H) / oldZ;
      const nextPanX = focusLpX - MAP_W / 2 - ((normX - 0.5) * MAP_W) / newZ;
      const nextPanY = focusLpY - MAP_H / 2 - ((normY - 0.5) * MAP_H) / newZ;
      view = clampView({ zoom: newZ, panX: nextPanX, panY: nextPanY });
      return { ...view };
    },

    panBy(dxCss: number, dyCss: number) {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return { ...view };
      const dLpX = (dxCss / rect.width) * (MAP_W / view.zoom);
      const dLpY = (dyCss / rect.height) * (MAP_H / view.zoom);
      view = clampView({ zoom: view.zoom, panX: view.panX - dLpX, panY: view.panY - dLpY });
      return { ...view };
    },

    resetView() {
      view = { zoom: 1, panX: 0, panY: 0 };
      return { ...view };
    },

    clientToLogical(clientX: number, clientY: number) {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      const nx = (clientX - rect.left) / rect.width;
      const ny = (clientY - rect.top) / rect.height;
      if (nx < 0 || nx > 1 || ny < 0 || ny > 1) return null;
      const x = MAP_W / 2 + view.panX + ((nx - 0.5) * MAP_W) / view.zoom;
      const y = MAP_H / 2 + view.panY + ((ny - 0.5) * MAP_H) / view.zoom;
      return { x, y };
    },

    logicalToPercent(p: MapPoint) {
      const nx = 0.5 + ((p.x - MAP_W / 2 - view.panX) * view.zoom) / MAP_W;
      const ny = 0.5 + ((p.y - MAP_H / 2 - view.panY) * view.zoom) / MAP_H;
      return { leftPct: nx * 100, topPct: ny * 100 };
    },

    draw({ state, selectedDest, hovered, loopDraft, ambience, timeMs, reducedMotion }) {
      ensureCanvasSize();

      if (ambience !== targetAmbience) {
        fromProfile = lastProfile;
        targetAmbience = ambience;
        transitionStart = timeMs;
      }
      const tBlend = reducedMotion ? 1 : Math.min(1, Math.max(0, (timeMs - transitionStart) / 1200));
      lastProfile = blendAmbience(fromProfile, AMBIENCES[targetAmbience], tBlend);

      if (bakedAmbience !== ambience) {
        bakeStaticTerrain(staticCanvas, AMBIENCES[ambience]);
        bakedAmbience = ambience;
      }

      const timeSec = timeMs * 0.001;
      lastTimeSec = timeSec;
      if (activeMilestone && timeSec - activeMilestone.startedAtSec > activeMilestone.durationSec) {
        activeMilestone = null;
      }
      const v = state.vehicle;
      const geo = buildGeography();
      const put = brush(oCtx);
      const isNight = lastProfile.neonAlpha > 0.5;

      if (lastDeliveries >= 0 && state.deliveries > lastDeliveries) {
        lastArrivalCity = v.lastDeliveryCity ?? v.currentCity;
        arrivalRippleUntil = timeSec + 1.1;
      }
      lastDeliveries = state.deliveries;

      // 1. Pre-baked 640x360 2.5D terrain & road infrastructure
      oCtx.imageSmoothingEnabled = false;
      oCtx.drawImage(staticCanvas, 0, 0);

      // 2. Animated Shoreline Double Foam Waves & Sea Sparkles
      const wavePhase = reducedMotion ? 0 : Math.floor(timeSec * 4);
      for (let i = 0; i < geo.coastPixels.length; i += 3) {
        const pt = geo.coastPixels[i];
        const hash = (pt.x * 7 + pt.y * 13 + wavePhase) % 14;
        if (hash < 2) {
          put(pt.x, pt.y, 3, 1, rgb(lastProfile.foam, isNight ? 0.35 : 0.72));
        } else if (hash === 7 && !isNight) {
          put(pt.x, pt.y, 2, 1, 'rgba(216, 255, 250, 0.5)');
        }
      }

      // 3. Living Bay Ecology: Cargo Freighter, Harbor Ferry & Cruising Sailboats with wakes
      const boatT = reducedMotion ? 0.35 : (timeSec * 0.02) % 1;
      // Container freighter navigating southern channel near Tidal Port
      const frX = Math.round(476 + Math.sin(boatT * Math.PI * 2) * 32);
      const frY = Math.round(284 - boatT * 26);
      if (frY > 10 && frY < MAP_H - 10 && !geo.land[frY * MAP_W + frX]) {
        put(frX - 9, frY, 18, 4, '#243C54');
        put(frX - 8, frY - 2, 4, 2, '#D9583B');
        put(frX - 3, frY - 2, 4, 2, '#F4B840');
        put(frX + 2, frY - 3, 4, 3, '#FBF8F1');
        put(frX - 16, frY + 2, 7, 1, rgb(lastProfile.foam, 0.55));
        put(frX - 14, frY + 4, 5, 1, rgb(lastProfile.foam, 0.35));
      }
      // Two cruising white sailboats in mid-bay strait
      const sbX = Math.round(426 + Math.sin(boatT * Math.PI * 2) * 24);
      const sbY = Math.round(138 + boatT * 76);
      if (sbY > 4 && sbY < MAP_H - 4 && !geo.land[sbY * MAP_W + sbX]) {
        put(sbX - 3, sbY, 7, 2, '#FFFFFF');
        put(sbX, sbY - 5, 3, 5, '#FFF8E8');
        put(sbX - 7, sbY + 1, 5, 1, rgb(lastProfile.foam, 0.58));
      }
      const sb2X = Math.round(456 + Math.cos(boatT * Math.PI * 2) * 22);
      const sb2Y = Math.round(268 - boatT * 38);
      if (sb2Y > 4 && sb2Y < MAP_H - 4 && !geo.land[sb2Y * MAP_W + sb2X]) {
        put(sb2X - 3, sb2Y, 6, 2, '#C8483E');
        put(sb2X, sb2Y - 4, 3, 4, '#FFFFFF');
        put(sb2X + 4, sb2Y + 1, 4, 1, rgb(lastProfile.foam, 0.5));
      }

      // 4. Subtle Ambient Background Traffic Specks gliding along all 6 corridors
      if (!reducedMotion) {
        for (let i = 0; i < ROAD_LINKS.length; i++) {
          const rl = ROAD_LINKS[i];
          const t1 = (timeSec * 0.055 + i * 0.19) % 1;
          const t2 = (1 - ((timeSec * 0.048 + i * 0.31) % 1)) % 1;
          for (const tt of [t1, t2]) {
            const pt = routeCurvePoint(rl.from, rl.to, tt);
            if (isNight) {
              put(Math.round(pt.x), Math.round(pt.y), 2, 1, '#FFE89A');
              put(Math.round(pt.x) - 2, Math.round(pt.y), 1, 1, '#FF5E4E');
            } else {
              put(Math.round(pt.x), Math.round(pt.y), 2, 2, i % 2 === 0 ? '#FFFFFF' : '#E8901E');
            }
          }
        }
      }

      // 5. De-cluttered Active Route Highlight & Top-Recommendation Pulse
      const anchorCity = v.status === 'traveling' ? v.route.from : v.currentCity;
      let bestOutboundKey = '';
      let bestOutboundRate = -1;
      for (const rl of ROAD_LINKS) {
        if (rl.from === anchorCity || rl.to === anchorCity) {
          const dest = rl.from === anchorCity ? rl.to : rl.from;
          const s = routeBestSummary(state, anchorCity, dest);
          if (s.netPerMin > bestOutboundRate) {
            bestOutboundRate = s.netPerMin;
            bestOutboundKey = linkKey(rl.from, rl.to);
          }
        }
      }

      for (const rl of ROAD_LINKS) {
        const key = linkKey(rl.from, rl.to);
        const isHovered = hovered?.kind === 'road' && linkKey(hovered.link.from, hovered.link.to) === key;
        const isSelected =
          selectedDest !== null &&
          ((anchorCity === rl.from && selectedDest === rl.to) ||
            (anchorCity === rl.to && selectedDest === rl.from));
        const isRunning =
          v.status === 'traveling' &&
          ((v.route.from === rl.from && v.route.to === rl.to) ||
            (v.route.from === rl.to && v.route.to === rl.from));

        if (isHovered && !isSelected && !isRunning) {
          strokePixelCurve(oCtx, rl.from, rl.to, 8, 'rgba(255,255,255,0.62)', 0.005);
        }

        if (isSelected || isRunning) {
          strokePixelCurve(
            oCtx,
            rl.from,
            rl.to,
            7,
            isRunning ? 'rgba(232, 144, 30, 0.78)' : 'rgba(37, 99, 235, 0.76)',
            0.005,
          );
          const dirFrom = isRunning ? v.route.from : anchorCity;
          const dirTo = isRunning ? v.route.to : selectedDest!;
          const dashOff = reducedMotion ? 0 : timeSec * 36;
          strokePixelCurve(oCtx, dirFrom, dirTo, 2, isRunning ? '#FFF4C0' : '#FFFFFF', 0.005, 16, dashOff);
        } else if (key === bestOutboundKey && !reducedMotion) {
          // Only gently pulse the single hottest outbound corridor so the map stays crisp & uncluttered
          const dest = rl.from === anchorCity ? rl.to : rl.from;
          strokePixelCurve(oCtx, anchorCity, dest, 2, 'rgba(245, 158, 11, 0.75)', 0.006, 26, timeSec * 22);
        }
      }

      // L2 Multi-Stop Loop Editor path
      if (loopDraft && loopDraft.length >= 2) {
        for (let i = 0; i < loopDraft.length; i++) {
          const a = loopDraft[i];
          const b = loopDraft[(i + 1) % loopDraft.length];
          if (i === loopDraft.length - 1 && loopDraft.length < 3) continue;
          if (a === b) continue;
          strokePixelCurve(oCtx, a, b, 3, '#10B981', 0.006, 12, reducedMotion ? 0 : timeSec * 24);
        }
      }

      // 6. Animated 4-City 2.5D Districts + Player-Built Growth Landmarks
      drawMapLandmarks(
        oCtx,
        state,
        timeSec,
        lastProfile,
        hovered?.kind === 'city' ? hovered.cityId : null,
        selectedDest,
        v.currentCity,
        activeMilestone,
        assetPack,
      );

      // Arrival celebration expanding pixel ring
      if (lastArrivalCity && timeSec < arrivalRippleUntil) {
        const frac = 1 - (arrivalRippleUntil - timeSec) / 1.1;
        const ap = CITY_LP[lastArrivalCity];
        pixelRing(
          oCtx,
          ap.x,
          ap.y,
          10 + frac * 28,
          `rgba(16, 185, 129, ${(1 - frac).toFixed(2)})`,
          2,
          false,
        );
      }

      // 7. Crisp Pixel-Stepped Drifting Cloud Shadows (day/golden)
      if (!reducedMotion && !isNight) {
        oCtx.save();
        oCtx.globalCompositeOperation = 'multiply';
        const shadowCol = rgb(lastProfile.shadowInk, 0.1);
        for (let c = 0; c < 3; c++) {
          const cx = Math.round(((timeSec * 9.5 + c * 245) % (MAP_W + 180)) - 90);
          const cy = Math.round(54 + c * 96 + Math.sin(timeSec * 0.2 + c) * 14);
          pixelEllipse(oCtx, cx, cy, 52, 18, shadowCol);
          pixelEllipse(oCtx, cx + 18, cy - 6, 30, 11, shadowCol);
        }
        oCtx.restore();
      }

      // 8. Hero Fleet Vehicle Sprite on Map
      let vehPt: MapPoint;
      let vehDx = 1;
      if (v.status === 'traveling') {
        const p = Math.min(1, Math.max(0, currentVehicleProgress(state)));
        vehPt = routeCurvePoint(v.route.from, v.route.to, p);
        vehDx = routeCurveTangent(v.route.from, v.route.to, p).x;
      } else {
        const dockBase = CITY_LP[v.currentCity];
        const bob = reducedMotion ? 0 : Math.sin(timeSec * 3.2) * 0.9;
        vehPt = { x: dockBase.x - 18, y: dockBase.y + 18 + bob };
      }

      const cargoBadgeColor =
        v.status === 'traveling'
          ? v.cargoKind === 'factory-raw'
            ? '#38BDF8'
            : v.cargoKind === 'factory-finished'
              ? '#4ADE80'
              : v.cargoCommissionBonus > 0
                ? '#FDE047'
                : undefined
          : undefined;

      drawMapVehicleSprite(
        oCtx,
        vehPt.x,
        vehPt.y,
        vehDx,
        v.tier,
        v.status === 'traveling',
        v.autopilot !== null,
        isNight,
        timeSec,
        cargoBadgeColor,
      );

      // 9. Blit Zoomed/Panned Region of 640x360 Atlas to Display Canvas with Razor-Sharp Pixels
      hasPainted = true;
      lastIsNight = isNight;
      ensureCanvasSize();
      presentOffscreen(isNight);
    },
  };
}

export function getMapCityName(id: CityId): string {
  return CITIES[id].name;
}

export function getMapLinkMeta(a: CityId, b: CityId): RoadLink {
  return getRoadLink(a, b);
}
