/**
 * Phase A Live WebGL2 Pixel-Lighting Road Strip Renderer (`src/render/scene.ts`).
 *
 * Powered by the locked Option A v2 pipeline (`PixelRoadEngine` + `/assets/lab-a/` unified
 * 88-color pixel & surgical emissive atlas). Driven directly by live `GameState`:
 *   - Real docked / traveling / arriving motion along continuous city-to-city corridors
 *   - Distinct front-elevation street districts for all 4 cities (`alley`, `night`, `tidal`, `glass`)
 *   - Open-bay steel bridge railing (`env.bridgeRail`) on cross-sea bridge links
 *   - Built Solar Portable-Power Workshop (`road.factory`) appearing live along the route
 *   - All 3 vehicle tiers (`trike`, `microvan`, `box-truck`) with spinning wheels, dynamic cargo
 *     crates proportional to load, suspension load-bounce, headlight beams & road dust
 *   - Smooth 4-phase day/night atmosphere synced with the bay map (`sunlit`/`golden`/`dusk`/`night`)
 */

import { getRoadLink, type CityId, type RoadKind } from '../core/balance';
import { vehicleSpec } from '../core/economy';
import { currentVehicleProgress } from '../core/simulation';
import type { GameState, VehicleTier } from '../core/types';
import type { AmbienceId } from './lighting';
import {
  PixelRoadEngine,
  computeAtmosphere,
  type PointLight2D,
} from './pixelRoadEngine';
import {
  drawAtaoSignatureOverlay,
  drawDockedStationActivity,
  drawDynamicVehicleCargo,
  drawRoadMilestoneCelebration,
  drawRoadsideAmbientLife,
  type AmbientBenchNpcSeed,
  type AmbientGullSeed,
  type AmbientPedestrianSeed,
  type RoadMilestoneFx,
  type RoadMilestoneKind,
} from './roadLife';

export type { AmbienceId } from './lighting';
export type { RoadMilestoneKind } from './roadLife';

export interface RoadRendererApi {
  draw: (
    state: GameState,
    timeMs: number,
    compact: boolean,
    ambience: AmbienceId,
    reducedMotion: boolean,
  ) => void;
  setHover: (hovering: boolean) => void;
  setShaderEnabled: (enabled: boolean) => void;
  triggerLoadBounce: () => void;
  triggerMilestone: (kind: RoadMilestoneKind, label: string, tier?: VehicleTier) => void;
  getBedViewportPos: () => { x: number; y: number } | null;
  dispose: () => void;
}

const AMBIENCE_TOD: Record<AmbienceId, number> = {
  sunlit: 0.18,
  golden: 0.49,
  dusk: 0.66,
  night: 0.88,
};

interface StreetProp {
  x: number;
  key: string;
  aoW: number;
  yOff?: number;
  light?: { dy: number; r: number; g: number; b: number; rad: number; inten: number };
}

interface CorridorLayout {
  key: string;
  from: CityId;
  to: CityId;
  totalLen: number;
  bridgeStart: number;
  bridgeEnd: number;
  props: StreetProp[];
  lanternXs: number[];
  lampXs: number[];
  boatXs: number[];
  pedestrians: AmbientPedestrianSeed[];
  benchNpcs: AmbientBenchNpcSeed[];
  gulls: AmbientGullSeed[];
  factoryWorldX: number | null;
  glassTowerAnchor: number;
}

interface DustPuff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
  warm: boolean;
}

interface SparklePop {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function populateAmbientLife(
  props: readonly StreetProp[],
  totalLen: number,
  from: CityId,
  to: CityId,
  bridgeStart: number,
  bridgeEnd: number,
): {
  pedestrians: AmbientPedestrianSeed[];
  benchNpcs: AmbientBenchNpcSeed[];
  gulls: AmbientGullSeed[];
  factoryWorldX: number | null;
} {
  const pedestrians: AmbientPedestrianSeed[] = [];
  const benchNpcs: AmbientBenchNpcSeed[] = [];
  const gulls: AmbientGullSeed[] = [];
  let factoryWorldX: number | null = null;

  const coatPal = ['#4A7BA8', '#C95A49', '#3D8E70', '#8A5FA0', '#C48A3A'];
  const pantsPal = ['#2A384A', '#3B4254', '#263440'];
  const hairPal = ['#2D201A', '#4A3426', '#1F2937'];

  let idx = 0;
  for (const p of props) {
    if (p.key === 'road.factory') {
      factoryWorldX = p.x;
    } else if (p.key === 'env.bench') {
      benchNpcs.push({
        x: p.x + 2,
        coat: coatPal[idx % coatPal.length],
        hair: hairPal[idx % hairPal.length],
      });
      idx++;
    }
  }

  // Gentle strolling sidewalk pedestrians near departure, mid-promenade & destination
  pedestrians.push(
    {
      homeX: -94,
      range: 34,
      speed: 0.42,
      phase: 0.4,
      coat: '#4A7BA8',
      pants: '#2A384A',
      hat: from === 'tidal' ? '#F4C430' : undefined,
    },
    {
      homeX: 146,
      range: 40,
      speed: 0.36,
      phase: 2.1,
      coat: '#C95A49',
      pants: '#3B4254',
    },
  );
  if (to !== from) {
    pedestrians.push({
      homeX: totalLen - 96,
      range: 36,
      speed: 0.4,
      phase: 1.3,
      coat: '#3D8E70',
      pants: '#263440',
      hat: to === 'glass' ? '#38BDF8' : undefined,
    });
    const mid = Math.round(totalLen * 0.5);
    if (mid < bridgeStart || mid > bridgeEnd) {
      pedestrians.push({
        homeX: mid + 46,
        range: 38,
        speed: 0.34,
        phase: 3.7,
        coat: pantsPal[0],
        pants: '#1E293B',
      });
    }
  } else {
    pedestrians.push({
      homeX: 392,
      range: 44,
      speed: 0.35,
      phase: 4.1,
      coat: '#3D8E70',
      pants: '#2A384A',
    });
  }

  // Perched coastal seagulls along the promenade railing
  gulls.push({ x: -162, phase: 0.2 }, { x: 268, phase: 1.9 });
  if (to !== from) {
    gulls.push({ x: Math.round(totalLen * 0.45), phase: 3.1 }, { x: totalLen - 220, phase: 4.5 });
  } else {
    gulls.push({ x: 520, phase: 2.8 });
  }

  return { pedestrians, benchNpcs, gulls, factoryWorldX };
}

/**
 * Stamps a signature city street frontage centered around `anchorX` (where the vehicle stops).
 */
function appendCityDistrict(
  city: CityId,
  anchorX: number,
  props: StreetProp[],
  lanternXs: number[],
  lampXs: number[],
): void {
  if (city === 'alley') {
    props.push(
      { x: anchorX - 196, key: 'env.banyan', aoW: 40, yOff: 0 },
      {
        x: anchorX - 134,
        key: 'env.vending',
        aoW: 24,
        yOff: 1,
        light: { dy: -24, r: 0.78, g: 0.94, b: 1.0, rad: 0.11, inten: 0.56 },
      },
      {
        x: anchorX - 58,
        key: 'road.alley1',
        aoW: 102,
        yOff: 1,
        light: { dy: -22, r: 1.0, g: 0.74, b: 0.42, rad: 0.15, inten: 0.72 },
      },
      {
        x: anchorX + 60,
        key: 'road.alley2',
        aoW: 104,
        yOff: 1,
        light: { dy: -22, r: 1.0, g: 0.74, b: 0.42, rad: 0.15, inten: 0.72 },
      },
      { x: anchorX + 142, key: 'env.planter', aoW: 28, yOff: 2 },
      { x: anchorX + 190, key: 'env.signpost', aoW: 16, yOff: 1 },
      { x: anchorX + 236, key: 'env.bench', aoW: 28, yOff: 1 },
    );
    lampXs.push(anchorX - 242, anchorX + 1, anchorX + 122);
    return;
  }

  if (city === 'night') {
    props.push(
      { x: anchorX - 176, key: 'env.banyan', aoW: 40, yOff: 0 },
      {
        x: anchorX - 108,
        key: 'env.kiosk',
        aoW: 44,
        yOff: 1,
        light: { dy: -24, r: 1.0, g: 0.76, b: 0.42, rad: 0.13, inten: 0.68 },
      },
      {
        x: anchorX - 24,
        key: 'road.night',
        aoW: 90,
        yOff: 1,
        light: { dy: -28, r: 1.0, g: 0.56, b: 0.34, rad: 0.17, inten: 0.96 },
      },
      {
        x: anchorX + 142,
        key: 'road.alley2',
        aoW: 104,
        yOff: 1,
        light: { dy: -22, r: 1.0, g: 0.72, b: 0.4, rad: 0.15, inten: 0.74 },
      },
      { x: anchorX + 216, key: 'env.vending', aoW: 24, yOff: 1 },
      { x: anchorX + 266, key: 'env.banyan', aoW: 40, yOff: 0 },
    );
    lanternXs.push(anchorX + 54);
    lampXs.push(anchorX - 224, anchorX + 54, anchorX + 198);
    return;
  }

  if (city === 'tidal') {
    props.push(
      { x: anchorX - 178, key: 'env.palm', aoW: 20, yOff: 1 },
      { x: anchorX - 134, key: 'env.signpost', aoW: 16, yOff: 1 },
      {
        x: anchorX - 6,
        key: 'road.tidal',
        aoW: 146,
        yOff: 2,
        light: { dy: -94, r: 1.0, g: 0.94, b: 0.68, rad: 0.18, inten: 0.96 },
      },
      { x: anchorX + 106, key: 'env.palm', aoW: 20, yOff: 1 },
      {
        x: anchorX + 160,
        key: 'env.kiosk',
        aoW: 44,
        yOff: 1,
        light: { dy: -24, r: 1.0, g: 0.76, b: 0.42, rad: 0.13, inten: 0.65 },
      },
      { x: anchorX + 218, key: 'env.bench', aoW: 28, yOff: 1 },
    );
    lampXs.push(anchorX - 214, anchorX - 102, anchorX + 82, anchorX + 244);
    return;
  }

  // 'glass' — 玻璃湾·新桥电子城
  props.push(
    { x: anchorX - 172, key: 'env.palm', aoW: 20, yOff: 1 },
    {
      x: anchorX - 120,
      key: 'env.vending',
      aoW: 24,
      yOff: 1,
      light: { dy: -24, r: 0.74, g: 0.94, b: 1.0, rad: 0.12, inten: 0.6 },
    },
    {
      x: anchorX + 6,
      key: 'road.glass',
      aoW: 118,
      yOff: 1,
      light: { dy: -36, r: 0.66, g: 0.88, b: 1.0, rad: 0.18, inten: 0.88 },
    },
    { x: anchorX + 114, key: 'env.planter', aoW: 28, yOff: 2 },
    { x: anchorX + 158, key: 'env.palm', aoW: 20, yOff: 1 },
    { x: anchorX + 206, key: 'env.signpost', aoW: 16, yOff: 1 },
  );
  lampXs.push(anchorX - 208, anchorX - 88, anchorX + 86, anchorX + 236);
}

/**
 * Builds a deterministic, overlap-free world corridor connecting `from` to `to`.
 * Vehicle anchor sits at world x = 0 on departure (`progress = 0`) and world x = `totalLen`
 * upon arrival (`progress = 1`), with scenic mid-route landmarks & built workshop in between.
 */
function buildCorridorLayout(
  from: CityId,
  to: CityId,
  kind: RoadKind,
  distanceFactor: number,
  factoryBuilt: boolean,
): CorridorLayout {
  const key = `${from}->${to}:${kind}:${factoryBuilt ? 1 : 0}`;
  const totalLen = Math.round(1180 + distanceFactor * 420);
  const props: StreetProp[] = [];
  const lanternXs: number[] = [];
  const lampXs: number[] = [];
  const boatXs: number[] = [];

  // Departure district around x = 0 (also covers parked view nicely left & right!)
  appendCityDistrict(from, 0, props, lanternXs, lampXs);

  // Destination district around x = totalLen (avoid duplicate if same city parked)
  if (to !== from) {
    appendCityDistrict(to, totalLen, props, lanternXs, lampXs);
  } else {
    // Parked / idle view: populate scenic promenade & workshop cleanly to the right
    const rightStart = 320;
    if (factoryBuilt) {
      props.push(
        { x: rightStart + 10, key: 'env.palm', aoW: 18, yOff: 1 },
        {
          x: rightStart + 118,
          key: 'road.factory',
          aoW: 128,
          yOff: 1,
          light: { dy: -26, r: 1.0, g: 0.76, b: 0.42, rad: 0.16, inten: 0.85 },
        },
        { x: rightStart + 244, key: 'env.banyan', aoW: 36, yOff: 0 },
      );
      lampXs.push(rightStart + 34, rightStart + 204);
    } else {
      props.push(
        { x: rightStart + 18, key: 'env.palm', aoW: 20, yOff: 1 },
        {
          x: rightStart + 82,
          key: 'env.kiosk',
          aoW: 44,
          yOff: 1,
          light: { dy: -24, r: 1.0, g: 0.76, b: 0.42, rad: 0.13, inten: 0.65 },
        },
        { x: rightStart + 168, key: 'env.banyan', aoW: 40, yOff: 0 },
        { x: rightStart + 242, key: 'env.palm', aoW: 20, yOff: 1 },
      );
      lampXs.push(rightStart + 124, rightStart + 284);
    }
    boatXs.push(280, 560, 860);
    const ambient = populateAmbientLife(props, totalLen, from, to, -9999, -9999);
    return {
      key,
      from,
      to,
      totalLen,
      bridgeStart: -9999,
      bridgeEnd: -9999,
      props,
      lanternXs,
      lampXs,
      boatXs,
      ...ambient,
      glassTowerAnchor: from === 'glass' ? 140 : 480,
    };
  }

  // Mid-journey corridor (from x = 290 .. totalLen - 290)
  const midStart = 300;
  const midEnd = totalLen - 300;
  const midCenter = Math.round((midStart + midEnd) * 0.5);

  let bridgeStart = -9999;
  let bridgeEnd = -9999;

  if (kind === 'bridge') {
    // Open cross-sea bridge deck overlooking shimmering bay water & boats!
    bridgeStart = midStart - 20;
    bridgeEnd = midEnd + 20;

    // Place built factory right before the bridge approach if built
    if (factoryBuilt && midStart + 80 < midCenter - 120) {
      props.push({
        x: midStart + 44,
        key: 'road.factory',
        aoW: 128,
        yOff: 1,
        light: { dy: -26, r: 1.0, g: 0.76, b: 0.42, rad: 0.16, inten: 0.85 },
      });
      bridgeStart = midStart + 136;
    }

    // Evenly spaced bridge streetlamps across the open sea span
    for (let lx = Math.max(bridgeStart + 48, midStart + 64); lx <= midEnd - 48; lx += 168) {
      lampXs.push(lx);
    }
    boatXs.push(midStart + 120, midCenter, midEnd - 110);
  } else if (kind === 'coastal') {
    // Scenic southern coastal promenade: palms, benches, open bay vistas + optional workshop
    let cursor = midStart + 36;
    if (factoryBuilt) {
      props.push(
        { x: cursor, key: 'env.palm', aoW: 18, yOff: 1 },
        {
          x: midCenter,
          key: 'road.factory',
          aoW: 128,
          yOff: 1,
          light: { dy: -26, r: 1.0, g: 0.76, b: 0.42, rad: 0.16, inten: 0.85 },
        },
        { x: midEnd - 64, key: 'env.bench', aoW: 28, yOff: 1 },
        { x: midEnd - 24, key: 'env.palm', aoW: 18, yOff: 1 },
      );
      lampXs.push(cursor + 56, midCenter - 96, midCenter + 96);
    } else {
      props.push(
        { x: cursor, key: 'env.palm', aoW: 20, yOff: 1 },
        { x: cursor + 56, key: 'env.kiosk', aoW: 44, yOff: 1 },
        { x: midCenter - 28, key: 'env.banyan', aoW: 40, yOff: 0 },
        { x: midCenter + 48, key: 'env.vending', aoW: 24, yOff: 1 },
        { x: midEnd - 68, key: 'env.palm', aoW: 20, yOff: 1 },
        { x: midEnd - 22, key: 'env.signpost', aoW: 16, yOff: 1 },
      );
      lampXs.push(cursor + 96, midCenter + 94);
    }
    boatXs.push(midStart + 90, midCenter + 140, totalLen - 160);
  } else {
    // Urban boulevard / elevated coastal highway
    if (factoryBuilt) {
      props.push(
        { x: midStart + 42, key: 'env.banyan', aoW: 36, yOff: 0 },
        {
          x: midCenter,
          key: 'road.factory',
          aoW: 128,
          yOff: 1,
          light: { dy: -26, r: 1.0, g: 0.76, b: 0.42, rad: 0.16, inten: 0.85 },
        },
        { x: midEnd - 44, key: 'env.palm', aoW: 18, yOff: 1 },
      );
      lampXs.push(midStart + 102, midCenter - 96, midCenter + 96);
    } else {
      props.push(
        { x: midStart + 44, key: 'env.banyan', aoW: 36, yOff: 0 },
        { x: midStart + 112, key: 'env.planter', aoW: 26, yOff: 2 },
        { x: midCenter, key: 'env.bench', aoW: 28, yOff: 1 },
        { x: midCenter + 66, key: 'env.palm', aoW: 18, yOff: 1 },
        { x: midEnd - 48, key: 'env.banyan', aoW: 36, yOff: 0 },
      );
      lampXs.push(midStart + 152, midCenter - 58, midEnd - 110);
    }
    boatXs.push(midStart + 180, midEnd - 80);
  }

  // Add subtle flanking scenic backdrop beyond departure (x < -250) and destination (x > totalLen + 250)
  props.push(
    { x: -290, key: 'env.palm', aoW: 18, yOff: 1 },
    { x: -344, key: 'env.bench', aoW: 28, yOff: 1 },
    { x: totalLen + 292, key: 'env.palm', aoW: 18, yOff: 1 },
    { x: totalLen + 344, key: 'env.bench', aoW: 28, yOff: 1 },
  );

  const glassTowerAnchor =
    to === 'glass' ? totalLen * 0.22 + 240 : from === 'glass' ? 180 : Math.round(totalLen * 0.12) + 320;
  const ambient = populateAmbientLife(props, totalLen, from, to, bridgeStart, bridgeEnd);

  return {
    key,
    from,
    to,
    totalLen,
    bridgeStart,
    bridgeEnd,
    props,
    lanternXs,
    lampXs,
    boatXs,
    ...ambient,
    glassTowerAnchor,
  };
}

interface VehicleRig {
  spriteKey: string;
  w: number;
  h: number;
  anchorX: number;
  rearWheel: [number, number];
  frontWheel: [number, number];
  headlight: [number, number];
  taillight: [number, number];
  bedCenter: [number, number];
  shadowW: number;
  dustX: number;
  hasScarf: boolean;
}

const VEHICLE_RIGS: Record<VehicleTier, VehicleRig> = {
  trike: {
    spriteKey: 'vehicles.trike',
    w: 76,
    h: 46,
    anchorX: 38,
    rearWheel: [17, 40],
    frontWheel: [68, 40],
    headlight: [63, 20],
    taillight: [2, 35],
    bedCenter: [20, 20],
    shadowW: 66,
    dustX: 11,
    hasScarf: true,
  },
  microvan: {
    spriteKey: 'vehicles.microvan',
    w: 86,
    h: 60,
    anchorX: 43,
    rearWheel: [16, 51],
    frontWheel: [70, 51],
    headlight: [83, 35],
    taillight: [2, 34],
    bedCenter: [34, 14],
    shadowW: 78,
    dustX: 8,
    hasScarf: false,
  },
  'box-truck': {
    spriteKey: 'vehicles.boxTruck',
    w: 112,
    h: 63,
    anchorX: 56,
    rearWheel: [25, 53],
    frontWheel: [88, 53],
    headlight: [109, 43],
    taillight: [3, 47],
    bedCenter: [38, 16],
    shadowW: 102,
    dustX: 12,
    hasScarf: false,
  },
};

export function roadRenderer(canvas: HTMLCanvasElement, onReady?: () => void): RoadRendererApi {
  const engine = new PixelRoadEngine(canvas);
  void engine.load('/assets/lab-a').then((ok) => {
    if (ok) onReady?.();
  });

  let shaderEnabled = true;
  let hovering = false;

  // Smooth atmosphere transition state
  let currentTod = AMBIENCE_TOD.sunlit;
  let targetAmbience: AmbienceId = 'sunlit';

  // Continuous physics & particle state
  let lastTimeMs = 0;
  let elapsedSec = 0;
  let wheelPhase = 0;
  let loadBounce = 0;
  let suspY = 0;
  let suspVy = 0;
  let cameraWorldX = 0;
  let lastDeliveries = -1;

  const puffs: DustPuff[] = [];
  const sparkles: SparklePop[] = [];
  let activeMilestone: RoadMilestoneFx | null = null;
  let cachedCorridor: CorridorLayout | null = null;
  let bedScreenLP = { x: 240, y: 120 };

  function ensureCorridor(state: GameState): CorridorLayout {
    const v = state.vehicle;
    const from: CityId = v.status === 'traveling' ? v.route.from : v.currentCity;
    const to: CityId = v.status === 'traveling' ? v.route.to : v.currentCity;
    const link = getRoadLink(from, to);
    const key = `${from}->${to}:${link.kind}:${state.factory.built ? 1 : 0}`;
    if (!cachedCorridor || cachedCorridor.key !== key) {
      cachedCorridor = buildCorridorLayout(
        from,
        to,
        link.kind,
        link.distanceFactor,
        state.factory.built,
      );
    }
    return cachedCorridor;
  }

  return {
    setHover(h: boolean) {
      hovering = h;
    },

    setShaderEnabled(enabled: boolean) {
      shaderEnabled = enabled;
    },

    triggerLoadBounce() {
      loadBounce = 1;
      suspVy = 18;
    },

    triggerMilestone(kind: RoadMilestoneKind, label: string, tier?: VehicleTier) {
      const durationSec = kind === 'co-driver' ? 4.0 : kind === 'vehicle' ? 3.6 : 4.2;
      activeMilestone = {
        kind,
        startedAtSec: elapsedSec,
        durationSec,
        label,
        tier,
      };
      loadBounce = 1;
      suspVy = kind === 'vehicle' ? 24 : 16;
      const vx = Math.round(engine.logW * 0.3);
      const vy = engine.logH - 48 - 10;
      for (let i = 0; i < 12; i++) {
        sparkles.push({
          x: vx - 24 + i * 5,
          y: vy - 18 - (i % 3) * 8,
          vx: (Math.random() - 0.5) * 36,
          vy: -20 - Math.random() * 24,
          age: 0,
          life: 1.1 + Math.random() * 0.5,
        });
      }
    },

    getBedViewportPos() {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      return {
        x: rect.left + (bedScreenLP.x / Math.max(1, engine.logW)) * rect.width,
        y: rect.top + (bedScreenLP.y / Math.max(1, engine.logH)) * rect.height,
      };
    },

    dispose() {
      engine.dispose();
    },

    draw(
      state: GameState,
      timeMs: number,
      compact: boolean,
      ambience: AmbienceId,
      reducedMotion: boolean,
    ) {
      if (!engine.isReady()) return;

      const dtRaw = lastTimeMs > 0 ? (timeMs - lastTimeMs) / 1000 : 0.016;
      const dt = Math.max(0, Math.min(0.1, dtRaw));
      lastTimeMs = timeMs;
      if (!reducedMotion) {
        elapsedSec += dt;
      }

      // Smooth 4-phase day/night time-of-day interpolation (~0.9s glide)
      targetAmbience = ambience;
      const targetTod = AMBIENCE_TOD[targetAmbience];
      if (reducedMotion || dt === 0) {
        currentTod = targetTod;
      } else {
        const diff = targetTod - currentTod;
        if (Math.abs(diff) < 0.002) {
          currentTod = targetTod;
        } else {
          currentTod += diff * Math.min(1, dt * 4.5);
        }
      }

      const rect = canvas.getBoundingClientRect();
      const cssW = Math.max(280, rect.width);
      const cssH = Math.max(132, rect.height);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const dispW = Math.max(1, Math.round(cssW * dpr));
      const dispH = Math.max(1, Math.round(cssH * dpr));

      // Exact 1:1 logical pixel height: 168px in desktop dock, 170px in full strip -> ZERO roof crop!
      const targetH = compact ? 168 : Math.max(168, Math.min(184, Math.round(cssH)));
      const targetW = Math.max(420, Math.min(1680, Math.round(cssW * (targetH / cssH))));
      engine.prepareFrame(targetW, targetH, dispW, dispH);

      const logW = engine.logW;
      const logH = engine.logH;
      const fgAlbCtx = engine.fgAlbCtx;
      const fgEmiCtx = engine.fgEmiCtx;

      // Grounded vertical layout coordinates (flush at bottom taskbar edge!)
      const roadTopY = logH - 48;
      const buildingBaseY = roadTopY + 6;
      const curbY = roadTopY + 12;
      const vehicleWheelY = roadTopY + 35;
      const horizonY = Math.max(66, roadTopY - 46);

      const corridor = ensureCorridor(state);
      const v = state.vehicle;
      const progress = currentVehicleProgress(state);

      // Compute realistic vehicle speed & camera position along the corridor
      let speedNorm = 0;
      if (v.status === 'traveling') {
        const rampUp = Math.min(1, progress / 0.06);
        const rampDown = Math.min(1, (1 - progress) / 0.07);
        speedNorm = Math.max(0.18, Math.min(rampUp, rampDown));
        cameraWorldX = progress * corridor.totalLen;
      } else {
        // Parked / arriving squarely in front of current city's landmark (x = 0)
        speedNorm = v.status === 'arriving' ? 0.12 : 0;
        cameraWorldX = 0;
      }

      // Arrival celebratory pixel sparkles when delivery count increments
      if (lastDeliveries >= 0 && state.deliveries > lastDeliveries && !reducedMotion) {
        const vx = Math.round(logW * (compact ? 0.28 : 0.32));
        for (let i = 0; i < 6; i++) {
          sparkles.push({
            x: vx - 12 + i * 6,
            y: vehicleWheelY - 38,
            vx: (Math.random() - 0.5) * 18,
            vy: -16 - Math.random() * 14,
            age: 0,
            life: 0.9 + Math.random() * 0.35,
          });
        }
      }
      lastDeliveries = state.deliveries;

      // Spring-damped suspension physics on departure load-bounce
      if (!reducedMotion && (loadBounce > 0.01 || Math.abs(suspY) > 0.05 || Math.abs(suspVy) > 0.05)) {
        const force = -110 * suspY - 12 * suspVy;
        suspVy += force * dt;
        suspY += suspVy * dt;
        loadBounce = Math.max(0, loadBounce - dt * 2.4);
      } else {
        suspY = 0;
        suspVy = 0;
      }

      if (!reducedMotion) {
        wheelPhase += dt * 15 * speedNorm;
      }

      const atmo = computeAtmosphere(currentTod);
      const lampPower = Math.min(1, Math.max(0, atmo.nightFactor * 1.15 + atmo.sunsetFactor * 0.45));

      const vehicleScreenX = Math.round(logW * (compact ? 0.28 : 0.32));
      const worldToScreenX = (wx: number) => wx - cameraWorldX + vehicleScreenX;

      // =====================================================================
      // LAYER 1 (Background): Clouds, Seagulls, Seamless Coastal Hills & Distant Skyline
      // =====================================================================
      const cloudYBase = compact ? 18 : 20;
      const cloudCycle = logW + 180;
      const cloudScroll = (elapsedSec * 3.8 + cameraWorldX * 0.05) % cloudCycle;
      engine.stampBg('env.cloudLg', logW + 80 - cloudScroll, cloudYBase);
      engine.stampBg(
        'env.cloudSm',
        logW + 80 - ((cloudScroll + Math.round(cloudCycle * 0.38)) % cloudCycle),
        cloudYBase + 10,
      );
      engine.stampBg(
        'env.cloudLg',
        logW + 80 - ((cloudScroll + Math.round(cloudCycle * 0.72)) % cloudCycle),
        cloudYBase - 3,
      );

      if (atmo.nightFactor < 0.6) {
        const gullFrame = reducedMotion ? 0 : Math.floor(elapsedSec * 4.0) % 2;
        const gx = logW + 24 - ((elapsedSec * 15) % (logW + 80));
        const gy = 14 + (reducedMotion ? 0 : Math.sin(elapsedSec * 2.2) * 2.6);
        engine.stampBg(`env.seagull.${gullFrame}`, gx, gy);
        engine.stampBg(`env.seagull.${(gullFrame + 1) % 2}`, gx + 17, gy + 5);
      }

      const hillParallax = ((Math.floor(cameraWorldX * 0.14) % 280) + 280) % 280;
      for (let sx = -hillParallax; sx < logW + 280; sx += 280) {
        engine.stampBg('env.hills', sx, horizonY + 1);
      }

      // Iconic distant bay horizon landmarks (once per wide horizon — zero wallpaper clutter)
      const farLoop = Math.max(960, logW + 240);
      const wrapFar = (baseX: number): number => {
        let x = (baseX - cameraWorldX * 0.16) % farLoop;
        if (x < -120) x += farLoop;
        return x;
      };
      const wheelX = wrapFar(corridor.glassTowerAnchor - 300);
      if (wheelX > -60 && wheelX < logW + 60) {
        engine.stampBg('env.farWheel', wheelX, horizonY + 1);
      }
      const towersX = wrapFar(corridor.glassTowerAnchor);
      if (towersX > -120 && towersX < logW + 120) {
        engine.stampBg('env.farTowers', towersX, horizonY + 1);
      }

      // =====================================================================
      // LAYER 2: Mid-Bay Fishing Boats Out in Open Water
      // =====================================================================
      for (let i = 0; i < corridor.boatXs.length; i++) {
        const bx = corridor.boatXs[i];
        const screenX = (bx - cameraWorldX * 0.42) + vehicleScreenX;
        if (screenX < -50 || screenX > logW + 50) continue;
        const bob = reducedMotion ? 0 : Math.sin(elapsedSec * 2.0 + i * 2.1) * 1.1;
        const boatY = Math.round(lerp(horizonY + 10, roadTopY - 22, 0.35) + bob);
        fgAlbCtx.fillStyle = 'rgba(20, 42, 66, 0.30)';
        fgAlbCtx.fillRect(Math.round(screenX - 18), boatY - 1, 36, 2);
        engine.stampFg('env.boat', screenX, boatY);
      }

      // =====================================================================
      // LAYER 3: Coastal Promenade Railing (swaps to Bridge Steel Railing on sea bridges!)
      // =====================================================================
      const railOffset = ((Math.floor(cameraWorldX - vehicleScreenX) % 64) + 64) % 64;
      for (let rx = -railOffset; rx < logW + 64; rx += 64) {
        const tileWorldX = rx - vehicleScreenX + cameraWorldX + 32;
        const onBridge = tileWorldX >= corridor.bridgeStart && tileWorldX <= corridor.bridgeEnd;
        engine.stampFg(onBridge ? 'env.bridgeRail' : 'env.railing', rx, roadTopY + 1);
      }

      const roadOffset = ((Math.floor(cameraWorldX - vehicleScreenX) % 96) + 96) % 96;
      for (let rx = -roadOffset; rx < logW + 96; rx += 96) {
        engine.stampFg('env.roadStrip', rx, roadTopY);
      }

      // =====================================================================
      // LAYER 4: City Districts, Built Solar Workshop, Foliage, Lanterns & Streetlamps
      // =====================================================================
      const lights: PointLight2D[] = [];

      const drawSidewalkAO = (cx: number, w: number) => {
        fgAlbCtx.fillStyle = 'rgba(34, 38, 52, 0.28)';
        fgAlbCtx.fillRect(Math.round(cx - w * 0.46), buildingBaseY - 2, Math.round(w * 0.92), 4);
      };

      for (const p of corridor.props) {
        const sx = worldToScreenX(p.x);
        if (sx < -170 || sx > logW + 170) continue;
        const py = buildingBaseY + (p.yOff ?? 0);
        drawSidewalkAO(sx, p.aoW);
        engine.stampFg(p.key, sx, py);

        // Live steam wisps from Night Market food counter
        if (!reducedMotion && p.key === 'road.night' && Math.random() < dt * 2.6) {
          puffs.push({
            x: sx + 8 + (Math.random() - 0.5) * 16,
            y: py - 24,
            vx: -3 - Math.random() * 2,
            vy: -8 - Math.random() * 4,
            age: 0,
            life: 1.1 + Math.random() * 0.4,
            size: 2,
            warm: true,
          });
        }

        // Live chimney smoke puffs from built Solar Portable-Power Workshop
        if (!reducedMotion && p.key === 'road.factory' && Math.random() < dt * 3.6) {
          puffs.push({
            x: sx + 43,
            y: py - 94,
            vx: -8 - Math.random() * 4,
            vy: -10 - Math.random() * 5,
            age: 0,
            life: 1.6 + Math.random() * 0.6,
            size: 3,
            warm: false,
          });
        }

        // Sweeping Tidal Harbor lighthouse beam at dusk/night
        if (p.key === 'road.tidal' && lampPower > 0.2) {
          const lx = sx + 60;
          const ly = py - 97;
          const sweep = reducedMotion ? 0.65 : Math.sin(elapsedSec * 0.95);
          fgEmiCtx.save();
          fgEmiCtx.globalAlpha = 0.2 * lampPower * (0.45 + 0.55 * Math.abs(sweep));
          fgEmiCtx.fillStyle = '#FFF3C0';
          fgEmiCtx.beginPath();
          fgEmiCtx.moveTo(lx, ly);
          fgEmiCtx.lineTo(lx + sweep * 135, ly - 15);
          fgEmiCtx.lineTo(lx + sweep * 135, ly + 11);
          fgEmiCtx.closePath();
          fgEmiCtx.fill();
          fgEmiCtx.restore();
        }

        if (p.light && lampPower > 0.05 && lights.length < 12) {
          const lightX = p.key === 'road.tidal' ? sx + 60 : sx;
          lights.push({
            x: lightX / logW,
            y: (py + p.light.dy) / logH,
            r: p.light.r,
            g: p.light.g,
            b: p.light.b,
            radius: p.light.rad,
            intensity: p.light.inten * lampPower,
          });
        }
      }

      // Swaying red-gold lantern garlands across Night Market courtyard
      const lanternFrame = reducedMotion ? 0 : Math.floor(elapsedSec * 2.0) % 2;
      for (const lx of corridor.lanternXs) {
        const sx = worldToScreenX(lx);
        if (sx < -70 || sx > logW + 70) continue;
        engine.stampFg(`env.lanterns.${lanternFrame}`, sx, buildingBaseY - 54);
      }

      // Wrought-iron streetlamps along curb (guaranteed zero tree/doorway overlaps)
      for (const lx of corridor.lampXs) {
        const sx = worldToScreenX(lx);
        if (sx < -24 || sx > logW + 24) continue;
        engine.stampFg('env.streetlamp', sx, curbY);
        if (lampPower > 0.05 && lights.length < 14) {
          lights.push({
            x: sx / logW,
            y: (curbY - 52) / logH,
            r: 1.0,
            g: 0.8,
            b: 0.48,
            radius: 0.16,
            intensity: 0.92 * lampPower,
          });
        }
      }

      // Subtle living sidewalk & mid-bay details (strolling commuters, seated bench passerby,
      // perched coastal gulls, distant ferry, and live Battery Workshop mode beacon & yard stocks)
      drawRoadsideAmbientLife(
        fgAlbCtx,
        fgEmiCtx,
        worldToScreenX,
        cameraWorldX,
        horizonY,
        roadTopY,
        buildingBaseY,
        curbY,
        vehicleScreenX,
        corridor.pedestrians,
        corridor.benchNpcs,
        corridor.gulls,
        corridor.factoryWorldX,
        state.factory,
        elapsedSec,
        lampPower,
        reducedMotion,
      );

      // Gentle atmospheric figure-ground contrast softening right behind the vehicle lane
      // (`source-atop` modifies ONLY opaque buildings/sidewalk behind hero; never touches sky/water!)
      fgAlbCtx.save();
      fgAlbCtx.globalCompositeOperation = 'source-atop';
      const hazeCol =
        atmo.nightFactor > 0.45
          ? 'rgba(18, 28, 48, 0.22)'
          : atmo.sunsetFactor > 0.35
            ? 'rgba(252, 224, 188, 0.16)'
            : 'rgba(232, 244, 252, 0.18)';
      const laneGrad = fgAlbCtx.createLinearGradient(0, buildingBaseY - 64, 0, roadTopY + 5);
      laneGrad.addColorStop(0, 'rgba(0,0,0,0)');
      laneGrad.addColorStop(0.55, hazeCol);
      laneGrad.addColorStop(1, hazeCol);
      fgAlbCtx.fillStyle = laneGrad;
      fgAlbCtx.fillRect(0, buildingBaseY - 64, logW, 69);
      fgAlbCtx.restore();

      // =====================================================================
      // LAYER 5: Live Hero Vehicle (Outlined + A-Tao Signature + Dynamic Cargo)
      //          + City Station Loading Zone & Porter Activity
      // =====================================================================
      const rig = VEHICLE_RIGS[v.tier];
      const roadVib =
        !reducedMotion && speedNorm > 0.05
          ? Math.round(Math.sin(elapsedSec * 14.0) * 0.72)
          : !reducedMotion && hovering
            ? Math.round(Math.sin(elapsedSec * 6.0) * 0.45)
            : 0;
      const vehicleBaseY = Math.round(vehicleWheelY + roadVib + Math.max(-2, Math.min(3, suspY)));

      // Station curbside loading bays & city porter NPCs at departure (`x = 0`) and arrival (`x = totalLen`)
      drawDockedStationActivity(
        fgAlbCtx,
        fgEmiCtx,
        corridor.from,
        worldToScreenX(0),
        vehicleScreenX,
        vehicleBaseY,
        curbY,
        v.status,
        v.tier,
        v.cargoGoodId,
        v.cargoKind,
        loadBounce,
        elapsedSec,
        lampPower,
        reducedMotion,
      );
      if (corridor.to !== corridor.from) {
        drawDockedStationActivity(
          fgAlbCtx,
          fgEmiCtx,
          corridor.to,
          worldToScreenX(corridor.totalLen),
          vehicleScreenX,
          vehicleBaseY,
          curbY,
          v.status === 'traveling' ? 'docked' : v.status,
          v.tier,
          v.cargoGoodId,
          v.cargoKind,
          0,
          elapsedSec,
          lampPower,
          reducedMotion,
        );
      }

      // Crisp ground contact shadow beneath hero vehicle on asphalt
      const halfSh = Math.round(rig.shadowW / 2);
      fgAlbCtx.fillStyle = 'rgba(16, 22, 34, 0.48)';
      fgAlbCtx.fillRect(vehicleScreenX - halfSh, vehicleWheelY - 2, rig.shadowW, 4);
      fgAlbCtx.fillStyle = 'rgba(16, 22, 34, 0.24)';
      fgAlbCtx.fillRect(vehicleScreenX - halfSh - 5, vehicleWheelY - 1, rig.shadowW + 10, 2);

      // Stamp hero vehicle with cached 1px crisp pixel silhouette outline for instant dock readability
      engine.stampFgOutlined(rig.spriteKey, vehicleScreenX, vehicleBaseY, '#141E2E');

      const vLeft = vehicleScreenX - rig.anchorX;
      const vTop = vehicleBaseY - rig.h;

      // Unified A-Tao vermilion cap + amber courier vest + co-driver pennant / roof beacon
      drawAtaoSignatureOverlay(
        fgAlbCtx,
        fgEmiCtx,
        v.tier,
        vLeft,
        vTop,
        elapsedSec,
        state.progression.shuttlePurchased,
        v.autopilot !== null,
        lampPower,
        reducedMotion,
      );

      // Distinct visual cargo packs matched to cargo type, supply-chain role & commission express seal!
      const spec = vehicleSpec(state);
      drawDynamicVehicleCargo(
        fgAlbCtx,
        fgEmiCtx,
        v.tier,
        vLeft,
        vTop,
        v.cargoGoodId,
        v.cargoKind,
        v.cargoQuantity,
        spec.capacity,
        v.cargoCommissionBonus > 0,
        state.factory.built,
        elapsedSec,
        lampPower,
        reducedMotion,
      );

      // Live 4-frame spinning wheels synced to real travel velocity
      const wheelFrame = Math.floor(wheelPhase) % 4;
      engine.stampFg(
        `trike.wheel.${wheelFrame}`,
        vLeft + rig.rearWheel[0],
        vTop + rig.rearWheel[1],
      );
      engine.stampFg(
        `trike.wheel.${(wheelFrame + 2) % 4}`,
        vLeft + rig.frontWheel[0],
        vTop + rig.frontWheel[1],
      );

      // Fluttering crimson courier scarf on electric trike (brisk in motion, gentle coastal breeze when docked)
      if (rig.hasScarf) {
        const scarfRate = speedNorm > 0.05 ? 7.4 : 2.1;
        const scarfFrame = reducedMotion ? 0 : Math.floor(elapsedSec * scarfRate) % 2;
        engine.stampFg(`trike.scarf.${scarfFrame}`, vLeft + 46, vTop + 11);
      }

      // Non-blocking in-scene milestone celebration vignette (co-driver hire / vehicle handover / workshop launch)
      if (activeMilestone) {
        const stillAlive = drawRoadMilestoneCelebration(
          fgAlbCtx,
          fgEmiCtx,
          activeMilestone,
          vehicleScreenX,
          vehicleBaseY,
          curbY,
          rig.w,
          rig.h,
          elapsedSec,
          reducedMotion,
        );
        if (!stillAlive) activeMilestone = null;
      }

      // Update bed viewport anchor so floating receipts & coin arcs launch from vehicle
      bedScreenLP = {
        x: vLeft + rig.bedCenter[0],
        y: vTop + rig.bedCenter[1],
      };

      const headX = vLeft + rig.headlight[0];
      const headY = vTop + rig.headlight[1];
      const tailX = vLeft + rig.taillight[0];
      const tailY = vTop + rig.taillight[1];

      if (lampPower > 0.08 && lights.length < 15) {
        lights.push({
          x: (headX + 18) / logW,
          y: (headY + 8) / logH,
          r: 1.0,
          g: 0.9,
          b: 0.62,
          radius: 0.14,
          intensity: 0.68 * lampPower,
        });
      }
      if (lampPower > 0.08 && lights.length < 16) {
        lights.push({
          x: tailX / logW,
          y: tailY / logH,
          r: 1.0,
          g: 0.28,
          b: 0.24,
          radius: 0.06,
          intensity: 0.62 * lampPower,
        });
      }

      // Subtle road dust pixels behind rear tire when rolling
      if (!reducedMotion && speedNorm > 0.12 && Math.random() < dt * 6.0 * speedNorm) {
        puffs.push({
          x: vLeft + rig.dustX,
          y: vehicleBaseY - 2,
          vx: -26 * speedNorm - Math.random() * 8,
          vy: -4 - Math.random() * 3,
          age: 0,
          life: 0.42 + Math.random() * 0.2,
          size: 2,
          warm: false,
        });
      }

      // Update & stamp ambient puffs (steam, workshop chimney smoke, tire dust)
      for (let i = puffs.length - 1; i >= 0; i--) {
        const p = puffs[i];
        p.age += dt;
        if (p.age >= p.life) {
          puffs.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        const alpha = (1 - p.age / p.life) * 0.62;
        fgAlbCtx.fillStyle = p.warm
          ? `rgba(255, 244, 224, ${alpha.toFixed(2)})`
          : `rgba(234, 234, 226, ${alpha.toFixed(2)})`;
        fgAlbCtx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
      }

      // Arrival golden pixel coin sparkles
      for (let i = sparkles.length - 1; i >= 0; i--) {
        const sp = sparkles[i];
        sp.age += dt;
        if (sp.age >= sp.life) {
          sparkles.splice(i, 1);
          continue;
        }
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.vy += 12 * dt;
        const cx = Math.round(sp.x);
        const cy = Math.round(sp.y);
        fgAlbCtx.fillStyle = '#FFE078';
        fgAlbCtx.fillRect(cx, cy, 4, 4);
        fgAlbCtx.fillStyle = '#FFFDF6';
        fgAlbCtx.fillRect(cx + 1, cy + 1, 2, 2);
        fgEmiCtx.fillStyle = '#FFE078';
        fgEmiCtx.fillRect(cx, cy, 4, 4);
      }

      engine.composite({
        elapsed: elapsedSec,
        horizonY,
        roadTopY,
        shaderEnabled,
        bloomStrength: 0.32,
        atmo,
        headlight: {
          x: headX,
          y: headY,
          strength: lampPower * (v.status === 'docked' ? 0.55 : 1.0),
          lengthUv: 0.32,
        },
        lights,
      });
    },
  };
}
