/**
 * Phase A.2 Batch 3 — 2.5D Bay Map Economic Districts, Night Illumination &
 * Visible Player-Owned Assets (`src/render/mapDistricts.ts`).
 *
 * Transforms bare coastal grass around the 4 districts into readable economic
 * landscapes (wholesale yards/farms, night-market lantern lanes, container yard +
 * freight rail spur, silicon tech campus) and visualizes the player's own growing
 * empire directly on the 640×360 bay map:
 *   1. Player Home Fleet Depot (scales from trike tarp -> microvan bay -> box-truck depot)
 *   2. Solar Battery Workshop (surveyed lot -> live crane construction -> managed/self-op yard stacks)
 *   3. Bay Dispatch & Automation Center (L1 booth -> L2 ops office -> L3 radar control tower)
 *   4. Per-city crisp architectural night windows & lantern strips for night legibility
 */

import { type CityId } from '../core/balance';
import { factoryFinishedCap, factoryRawCap } from '../core/economy';
import type { GameState, VehicleTier } from '../core/types';
import { drawTintedSpriteSlice, type AssetPackRegistry } from './assetPack';
import { rgb, spriteAmbienceTint, type AmbienceProfile } from './lighting';
import { brush, disk, type Ctx } from './sky';

export const FACTORY_PLOT_LP = { x: 170, y: 212 } as const;
export const FLEET_DEPOT_LP = { x: 46, y: 282 } as const;
export const DISPATCH_TOWER_LP = { x: 284, y: 218 } as const;

export type MapMilestoneKind = 'co-driver' | 'vehicle' | 'factory';

export interface MapMilestoneFx {
  kind: MapMilestoneKind;
  startedAtSec: number;
  durationSec: number;
}

/**
 * Checks whether a coordinate falls inside one of the static economic district footprints
 * so forest grove seeding never places trees directly over warehouses, yards, or rail spurs.
 */
export function isReservedDistrictFootprint(x: number, y: number): boolean {
  // Alley suburban wholesale warehouses, residential blocks & player fleet depot
  if (x >= 20 && x <= 96 && y >= 164 && y <= 296) return true;
  // West Valley Workshop industrial plot & rail siding
  if (Math.hypot(x - FACTORY_PLOT_LP.x, y - FACTORY_PLOT_LP.y) < 34) return true;
  // Night Market northern old-town streets, lantern promenade & festive square
  if (x >= 166 && x <= 318 && y >= 22 && y <= 118) return true;
  // Tidal Port container marshalling yard & breakwater approach
  if (x >= 256 && x <= 350 && y >= 246 && y <= 310) return true;
  // Harbor rail spur corridor connecting Tidal yard (276,260) -> Workshop (182,218)
  if (x >= 180 && x <= 284 && y >= 210 && y <= 268) {
    const lineY = 218 + ((x - 182) / (276 - 182)) * (260 - 218);
    if (Math.abs(y - lineY) < 9) return true;
  }
  // Dispatch center hillside overlook
  if (Math.hypot(x - DISPATCH_TOWER_LP.x, y - DISPATCH_TOWER_LP.y) < 20) return true;
  // Glass Bay silicon R&D campus & south electronics fulfillment hub
  if (x >= 496 && x <= 630 && y >= 54 && y <= 206) return true;
  return false;
}

function drawCorrugatedWarehouse(
  ctx: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  roof: string,
  roofLit: string,
  night: boolean,
): void {
  const put = brush(ctx);
  put(x - 1, y + h, w + 3, 2, night ? 'rgba(6,12,24,0.48)' : 'rgba(24,46,68,0.24)');
  put(x, y, w, h, night ? '#263244' : '#4E5A68');
  put(x + 1, y + 1, w - 2, h - 2, night ? '#5A6A7E' : '#EAE4D8');
  // Corrugated pitched roof
  put(x - 1, y - 4, w + 2, 6, roof);
  put(x, y - 4, w, 1, roofLit);
  for (let rx = x + 2; rx < x + w - 1; rx += 3) {
    put(rx, y - 3, 1, 4, night ? 'rgba(10,18,32,0.35)' : 'rgba(255,255,255,0.22)');
  }
  // Loading bay shutter door
  put(x + 3, y + h - 4, Math.max(4, Math.floor(w * 0.35)), 4, night ? '#1E2C3E' : '#3C5468');
  if (night) {
    put(x + w - 5, y + 3, 3, 2, '#FFE28A');
  }
}

function drawResidentialRow(
  ctx: Ctx,
  x: number,
  y: number,
  count: number,
  night: boolean,
  golden: boolean,
): void {
  const put = brush(ctx);
  const roofs = night
    ? ['#5C3236', '#465268', '#604632', '#3A4A5C']
    : golden
      ? ['#B85034', '#C97E38', '#4E748E', '#A84A3A']
      : ['#BA4E38', '#CC7C36', '#4A7898', '#A65442'];
  let cursorX = x;
  for (let i = 0; i < count; i++) {
    const hash = (Math.round(x) * 7 + Math.round(y) * 13 + i * 19) % 11;
    const bw = 8 + (hash % 3); // organic varied widths 8..10
    const bh = 5 + ((hash >> 1) % 3); // organic varied heights 5..7
    const by = y + ((hash % 3) - 1) * 2;
    put(cursorX, by + bh, bw, 2, night ? 'rgba(6,12,24,0.44)' : 'rgba(24,46,68,0.22)');
    put(cursorX, by, bw, bh + 1, night ? '#242E3E' : '#584638');
    put(cursorX + 1, by + 1, bw - 2, bh - 1, night ? '#546276' : '#E8DAC2');
    put(cursorX - 1, by - 3, bw + 2, 4, roofs[(i + hash) % roofs.length]);
    put(cursorX, by - 3, bw, 1, night ? '#7E8B9C' : '#F4DFC0');
    if (night && (i + hash) % 2 === 0) {
      put(cursorX + 2, by + 2, 2, 2, '#FFE084');
      if (bw >= 9) put(cursorX + 5, by + 2, 2, 1, '#FFCB6B');
    }
    cursorX += bw + 2 + (hash % 2);
  }
}

function drawTechLabBlock(
  ctx: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  night: boolean,
): void {
  const put = brush(ctx);
  put(x - 1, y + h, w + 3, 2, night ? 'rgba(6,12,24,0.5)' : 'rgba(24,52,78,0.24)');
  put(x, y, w, h, night ? '#1B3048' : '#3C5E7A');
  put(x + 1, y + 1, w - 2, h - 2, night ? '#365678' : '#C8DCE8');
  // Architectural glass curtain-wall band
  put(x + 2, y + 3, w - 4, 2, night ? '#7CE2FF' : '#589EC4');
  put(x + 2, y + Math.max(5, h - 3), w - 4, 1, night ? '#4888B0' : '#86B4CE');
  // Soft steel-blue architectural roof deck with recessed solar array
  put(x, y - 3, w, 4, night ? '#2A4A6A' : '#94B8D0');
  put(x + 1, y - 3, w - 2, 1, night ? '#82D4FA' : '#DCECF6');
  if (w >= 14) {
    put(x + 3, y - 2, w - 6, 2, night ? '#1E5484' : '#2E6FA4');
    put(x + 4, y - 2, w - 8, 1, '#70C8EE');
  }
}

/**
 * Stamps rich static economic surroundings around all 4 coastal districts into
 * the pre-baked 640×360 terrain canvas so players can read each city's economic
 * specialty purely from its geography and surrounding land use.
 */
export function bakeDistrictSurroundings(
  ctx: Ctx,
  profile: AmbienceProfile,
): void {
  const put = brush(ctx);
  const isNight = profile.id === 'night';
  const isDusk = profile.id === 'dusk';
  const isGolden = profile.id === 'golden';
  const warmLit = isNight || isDusk;

  // =========================================================================
  // 1. 巷口批发城 (`alley` 108,238) — Suburban Wholesale Freight Yards,
  //    Terraced Residential Alleys, Produce/Tea Farms & Logistics Lanes
  // =========================================================================
  // Freight apron & concrete wholesale yard west of Alley
  put(26, 212, 62, 42, isNight ? '#384658' : '#CFC8B8');
  put(28, 214, 58, 38, isNight ? '#46566A' : '#E2DDD0');
  // Feeder lane linking freight yard to Alley plaza
  put(74, 232, 22, 6, isNight ? '#4A586C' : '#C6C4BC');
  // Wholesale logistics warehouses
  drawCorrugatedWarehouse(
    ctx,
    30,
    218,
    20,
    10,
    isNight ? '#345870' : '#4E8EB0',
    isNight ? '#6898B8' : '#A6D6EC',
    isNight,
  );
  drawCorrugatedWarehouse(
    ctx,
    54,
    216,
    22,
    11,
    isNight ? '#5C4434' : '#C8783E',
    isNight ? '#967258' : '#F4C284',
    isNight,
  );
  drawCorrugatedWarehouse(
    ctx,
    32,
    237,
    18,
    9,
    isNight ? '#2C5C4C' : '#3C9872',
    isNight ? '#68B498' : '#A6E8C8',
    isNight,
  );
  // Tarpaulin cargo stacks & tiny parked local delivery vans in yard
  put(58, 236, 8, 5, '#D8964A');
  put(68, 237, 7, 4, '#4E9CC8');
  put(56, 244, 6, 3, '#FBF8F1');
  put(66, 245, 6, 3, '#5EC898');

  // Warm terraced residential shophouse alleys north-west of Alley
  drawResidentialRow(ctx, 26, 178, 5, isNight, isGolden);
  drawResidentialRow(ctx, 32, 194, 4, isNight, isGolden);
  // Small irrigation pond & farm service track near terraced west-valley farms
  disk(ctx, 88, 142, 7, isNight ? '#244A68' : '#58B4CC');
  disk(ctx, 87, 141, 4, isNight ? '#3A6E94' : '#96DCE8');
  put(96, 146, 3, 28, isNight ? '#444C54' : '#CBB88E');

  // =========================================================================
  // 2. 新桥夜市 (`night` 248,112) — Organic Old-Town Courtyard Blocks, Lantern
  //    Lanes, Waterfront Food-Stall Promenade & Festive Pocket Square
  // =========================================================================
  // Irregular stone alleys & courtyard paving (no boxy flat tan slab)
  put(190, 48, 86, 4, isNight ? '#343C50' : '#B6AA94');
  put(196, 65, 76, 4, isNight ? '#343C50' : '#B6AA94');
  put(226, 36, 5, 48, isNight ? '#343C50' : '#B6AA94');
  // Organic staggered old-town shophouse clusters with leafy green courtyards between
  drawResidentialRow(ctx, 186, 38, 3, isNight, isGolden);
  drawResidentialRow(ctx, 236, 36, 4, isNight, isGolden);
  drawResidentialRow(ctx, 192, 55, 3, isNight, isGolden);
  drawResidentialRow(ctx, 236, 56, 3, isNight, isGolden);
  drawResidentialRow(ctx, 200, 72, 4, isNight, isGolden);
  // Courtyard shade trees softening old-town blocks
  for (const [tx, ty] of [[220, 44], [274, 52], [186, 66], [248, 72]]) {
    disk(ctx, tx, ty, 3, isNight ? '#1E4042' : '#4C8E46');
    put(tx - 1, ty - 2, 2, 1, isNight ? '#3A6E72' : '#8AD06A');
  }
  // Warm glowing red-gold lantern avenues leading into Night Market
  for (let lx = 192; lx <= 268; lx += 8) {
    put(lx, 50, 2, 2, warmLit ? '#FFDA70' : '#E0523A');
    put(lx + 4, 67, 2, 2, warmLit ? '#FF9858' : '#F2B840');
  }
  // Northern waterfront food-stall promenade overlooking the bay strait
  put(284, 56, 24, 34, isNight ? '#3E485C' : '#D6CEBC');
  const stallCols = ['#E0523A', '#F4B840', '#38A2C4', '#E67A98'];
  for (let i = 0; i < 4; i++) {
    put(288, 59 + i * 7, 13, 5, stallCols[i]);
    put(289, 59 + i * 7, 11, 1, '#FFF4DC');
    if (warmLit) {
      put(292, 62 + i * 7, 5, 2, '#FFE48C');
    }
  }
  // West festive mini-plaza & striped carousel pavilion
  disk(ctx, 188, 102, 12, isNight ? '#3E4458' : '#E2DAC6');
  disk(ctx, 188, 100, 7, '#D94C3C');
  disk(ctx, 188, 99, 4, '#FFE084');
  put(187, 94, 2, 4, '#FFF8DC');

  // =========================================================================
  // 3. 潮汐港 (`tidal` 346,274) — Container Marshalling Yard, Harbor Freight
  //    Rail Spur (-> West Valley Workshop Siding!) & Stone Breakwater Jetty
  // =========================================================================
  // Freight rail spur curving cleanly from Tidal Container Yard -> Workshop siding!
  const railPts = 28;
  for (let i = 0; i <= railPts; i++) {
    const t = i / railPts;
    const rx = Math.round(284 + (182 - 284) * t);
    const ry = Math.round(268 + (218 - 268) * t + Math.sin(t * Math.PI) * 8);
    // Gravel ballast bed
    put(rx - 2, ry - 1, 5, 4, isNight ? '#3A4452' : '#9E9A90');
    // Timber sleeper ties
    if (i % 2 === 0) {
      put(rx - 1, ry - 1, 3, 4, isNight ? '#262C36' : '#6A5848');
    }
    // Twin steel rails
    put(rx, ry, 2, 1, isNight ? '#8294A8' : '#DCE4EC');
    put(rx, ry + 2, 2, 1, isNight ? '#687A8E' : '#B8C4D0');
  }

  // Deepwater Container Marshalling Yard tarmac west/south-west of Tidal quay
  put(262, 256, 56, 44, isNight ? '#384658' : '#B2BCC6');
  put(264, 258, 52, 40, isNight ? '#4A5A6E' : '#CFD6DE');
  // Neat rows of colorful shipping containers in the yard
  const boxColors = [
    ['#2E86C8', '#7AC2F4'],
    ['#D9583B', '#FFA484'],
    ['#F4B840', '#FFE496'],
    ['#3E9A72', '#8CE0B8'],
  ];
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const cx = 268 + col * 14;
      const cy = 262 + row * 10;
      const [body, top] = boxColors[(row * 3 + col) % boxColors.length];
      put(cx, cy + 5, 11, 2, isNight ? 'rgba(6,12,24,0.45)' : 'rgba(20,38,56,0.22)');
      put(cx, cy, 11, 6, isNight ? '#1E2C3E' : '#304458');
      put(cx + 1, cy + 1, 9, 4, body);
      put(cx + 1, cy + 1, 9, 1, top);
    }
  }
  if (warmLit) {
    // Yard high-mast floodlight glow dots
    put(270, 259, 2, 2, '#FFF2B8');
    put(304, 259, 2, 2, '#FFF2B8');
    put(286, 294, 2, 2, '#FFF2B8');
  }

  // Stone breakwater jetty jutting into southern bay with channel beacon
  put(374, 296, 36, 6, isNight ? '#3E4C5E' : '#A6B2BE');
  put(376, 297, 32, 3, isNight ? '#586A80' : '#D6DEE6');
  put(406, 293, 3, 5, '#D94C3C');
  put(406, 292, 3, 2, warmLit ? '#FF6B5A' : '#FFFFFF');

  // =========================================================================
  // 4. 玻璃湾 (`glass` 536,136) — Modern Silicon R&D Tech Campus, Ring Road,
  //    Reflecting Pond & South Electronics Fulfillment Center
  // =========================================================================
  // Clean modern tech-campus ring avenue (grounded slate-silver curb, not stark white)
  put(506, 74, 108, 4, isNight ? '#3E526A' : '#A4B8C8');
  put(507, 75, 106, 2, isNight ? '#526A84' : '#CFDCE6');
  put(506, 178, 106, 4, isNight ? '#3E526A' : '#A4B8C8');
  put(507, 179, 104, 2, isNight ? '#526A84' : '#CFDCE6');
  put(608, 76, 4, 104, isNight ? '#3E526A' : '#A4B8C8');
  put(609, 77, 2, 102, isNight ? '#526A84' : '#CFDCE6');
  put(506, 76, 4, 104, isNight ? '#3E526A' : '#A4B8C8');
  put(507, 77, 2, 102, isNight ? '#526A84' : '#CFDCE6');

  // Landscaped central tech park & cyan reflecting pool east of twin towers
  put(568, 104, 34, 26, isNight ? '#1E3C46' : '#96D492');
  put(574, 110, 22, 12, isNight ? '#2A5C84' : '#64C8E8');
  put(576, 111, 18, 3, isNight ? '#7CE2FF' : '#C8F4FF');

  // Sleek low-rise R&D lab pavilions & rooftop solar arrays
  drawTechLabBlock(ctx, 520, 62, 24, 10, isNight);
  drawTechLabBlock(ctx, 554, 60, 28, 11, isNight);
  drawTechLabBlock(ctx, 588, 84, 22, 11, isNight);
  drawTechLabBlock(ctx, 574, 144, 26, 12, isNight);
  drawTechLabBlock(ctx, 594, 162, 20, 10, isNight);

  // South electronics fulfillment warehouse near cable-stayed bridgehead
  drawCorrugatedWarehouse(
    ctx,
    514,
    186,
    26,
    11,
    isNight ? '#285272' : '#4E8EB8',
    isNight ? '#7AD4FF' : '#C4EAFF',
    isNight,
  );
  drawTechLabBlock(ctx, 548, 186, 22, 10, isNight);

  if (warmLit) {
    // Cool cyan-white modern streetlamp dots along Glass Bay ring avenue
    for (const [lx, ly] of [
      [518, 74], [552, 74], [588, 74], [610, 104], [610, 146], [576, 178], [534, 178],
    ]) {
      put(lx, ly, 2, 2, '#9CE8FF');
    }
  }
}

/**
 * Adds crisp per-city architectural night window grids, lantern rows, and dock
 * floodlights directly on top of the 4 AI city sprites so night mode stays vivid
 * and detailed rather than turning murky.
 */
export function drawCityNightAccents(
  ctx: Ctx,
  cid: CityId,
  x: number,
  y: number,
  timeSec: number,
  lamp: number,
): void {
  if (lamp <= 0.22) return;
  const put = brush(ctx);
  const a = Math.min(1, lamp * 1.15);

  if (cid === 'alley') {
    const warm = `rgba(255, 222, 130, ${(0.88 * a).toFixed(2)})`;
    const glow = `rgba(255, 174, 86, ${(0.65 * a).toFixed(2)})`;
    // Shophouse upper window pairs & warm central market hall arcade
    put(x - 24, y - 5, 4, 3, warm);
    put(x - 16, y - 5, 4, 3, warm);
    put(x - 4, y - 8, 8, 4, warm);
    put(x + 12, y - 5, 4, 3, warm);
    put(x + 20, y - 5, 4, 3, warm);
    put(x - 14, y + 4, 28, 3, glow);
    return;
  }

  if (cid === 'night') {
    const gold = `rgba(255, 220, 118, ${(0.95 * a).toFixed(2)})`;
    const coral = `rgba(255, 112, 82, ${(0.92 * a).toFixed(2)})`;
    // Festive arch lantern string
    for (let lx = x - 22; lx <= x + 4; lx += 5) {
      put(lx, y - 16, 2, 3, gold);
      put(lx + 1, y - 10, 2, 2, coral);
    }
    // Warm food stall counter lights
    put(x - 24, y + 2, 10, 3, gold);
    put(x + 4, y + 2, 10, 3, gold);
    // Illuminated rotating Ferris Wheel rim pods
    const wx = x + 17;
    const wy = y - 24;
    for (let i = 0; i < 8; i++) {
      const ang = timeSec * 0.45 + (i / 8) * Math.PI * 2;
      const gx = wx + Math.round(Math.cos(ang) * 11);
      const gy = wy + Math.round(Math.sin(ang) * 11);
      put(gx, gy, 2, 2, i % 2 === 0 ? '#FFE078' : '#7CE2FF');
    }
    return;
  }

  if (cid === 'tidal') {
    const warm = `rgba(255, 232, 148, ${(0.9 * a).toFixed(2)})`;
    // Warehouse bay light, gantry cabin lamp & warm pier beacons
    put(x - 22, y - 26, 3, 2, '#FF7A66'); // gantry aviation light
    put(x + 2, y - 4, 9, 4, warm); // port warehouse gate glow
    put(x - 18, y + 4, 4, 2, warm);
    put(x + 16, y + 4, 4, 2, warm);
    return;
  }

  // 'glass' — crisp cyan & warm-gold skyscraper curtain-wall floors + blinking roof beacons
  const cyan = `rgba(124, 232, 255, ${(0.88 * a).toFixed(2)})`;
  const amber = `rgba(255, 224, 140, ${(0.82 * a).toFixed(2)})`;
  for (let fy = y - 34; fy <= y - 6; fy += 6) {
    put(x - 12, fy, 7, 2, fy % 12 === 0 ? cyan : amber);
    put(x + 4, fy - 4, 7, 2, fy % 12 === 0 ? amber : cyan);
  }
  // Skybridge neon line
  put(x - 4, y - 20, 8, 2, cyan);
  // Blinking twin rooftop aviation beacons
  const blink = Math.floor(timeSec * 1.6) % 2 === 0;
  put(x - 9, y - 44, 2, 2, blink ? '#FF5E4E' : '#7F1D1D');
  put(x + 8, y - 47, 2, 2, blink ? '#FF5E4E' : '#7F1D1D');
}

/**
 * Draws the player's own Home Fleet Depot (scales with vehicle tier!),
 * Solar Battery Workshop (surveyed lot -> live construction -> managed/self-op yard inventory!),
 * Bay Dispatch & Automation Center (L1 booth -> L2 ops office -> L3 radar control tower!),
 * and non-blocking milestone pulse rings directly on the 640×360 bay map.
 */
export function drawPlayerMapAssets(
  ctx: Ctx,
  state: GameState,
  timeSec: number,
  profile: AmbienceProfile,
  activeMilestone: MapMilestoneFx | null,
  assetPack?: AssetPackRegistry,
): void {
  const put = brush(ctx);
  const night = profile.neonAlpha > 0.45;
  const lamp = profile.lampAlpha;

  // =========================================================================
  // 1. Player Home Fleet Depot & Parking Bay (`FLEET_DEPOT_LP`: 64, 274)
  //    Visibly grows from humble tarp shelter -> microvan garage -> box-truck depot!
  // =========================================================================
  {
    const dx = FLEET_DEPOT_LP.x;
    const dy = FLEET_DEPOT_LP.y;
    const tier: VehicleTier = state.vehicle.tier;

    if (tier === 'trike') {
      // Humble startup gravel pad + blue tarp carport + wooden crate stack
      put(dx - 11, dy - 4, 22, 12, isNightHex(night, '#384658', '#C6BEAA'));
      put(dx - 10, dy - 3, 20, 10, isNightHex(night, '#46566A', '#DCD5C2'));
      put(dx - 8, dy - 7, 13, 5, '#2E78B4');
      put(dx - 7, dy - 7, 11, 1, '#7CD4FA');
      put(dx - 8, dy - 2, 1, 5, '#5A4434');
      put(dx + 4, dy - 2, 1, 5, '#5A4434');
      put(dx + 6, dy, 4, 4, '#D69A4C');
      if (lamp > 0.25) put(dx - 2, dy - 1, 3, 2, '#FFE084');
    } else if (tier === 'microvan') {
      // Upgraded concrete van garage bay + cream-blue awning + yellow bay lines + spare trike!
      put(dx - 15, dy - 6, 30, 15, isNightHex(night, '#38485C', '#B8C2CC'));
      put(dx - 14, dy - 5, 28, 13, isNightHex(night, '#4A5C72', '#DCE4EC'));
      // Arched steel garage bay
      put(dx - 13, dy - 11, 20, 10, '#24384E');
      put(dx - 12, dy - 10, 18, 8, night ? '#5C728A' : '#F4EFE4');
      put(dx - 14, dy - 14, 22, 4, '#2563EB');
      put(dx - 13, dy - 14, 20, 1, '#93C5FD');
      put(dx - 10, dy - 6, 8, 5, lamp > 0.25 ? '#FFE084' : '#334E68');
      put(dx, dy - 6, 5, 5, '#10B981');
      // Yellow parking stripe + parked retired trike beside bay
      put(dx + 8, dy + 4, 5, 1, '#F59E0B');
      put(dx + 8, dy - 2, 6, 3, '#5EC898');
    } else {
      // Full Dual-Bay Box-Truck Logistics Depot + warm amber company banner + night floodlights!
      put(dx - 18, dy - 7, 37, 18, isNightHex(night, '#36465A', '#AEB8C4'));
      put(dx - 17, dy - 6, 35, 16, isNightHex(night, '#485C74', '#D6DFE8'));
      // Main dual-bay steel depot hall
      put(dx - 16, dy - 15, 28, 14, '#1E3044');
      put(dx - 15, dy - 14, 26, 12, night ? '#60768E' : '#FBF7EC');
      put(dx - 17, dy - 18, 30, 4, '#1F6FA8');
      put(dx - 16, dy - 18, 28, 1, '#7CE2FF');
      // Golden company fascia sign
      put(dx - 12, dy - 13, 20, 3, '#F4B840');
      // Twin illuminated loading shutters
      put(dx - 13, dy - 8, 9, 6, lamp > 0.25 ? '#FFE28A' : '#2E4860');
      put(dx - 1, dy - 8, 9, 6, lamp > 0.25 ? '#FFE28A' : '#2E4860');
      // Parked support microvan & cargo pallets on apron
      put(dx + 12, dy - 4, 7, 4, '#FBF8F1');
      put(dx + 12, dy - 2, 7, 1, '#2563EB');
      put(dx - 13, dy + 3, 6, 3, '#E8901E');
      put(dx - 5, dy + 3, 6, 3, '#38BDF8');
      if (lamp > 0.25) {
        put(dx + 15, dy - 10, 2, 2, '#FFF2B8');
      }
    }
  }

  // =========================================================================
  // 2. Solar Battery Workshop (`FACTORY_PLOT_LP`: 170, 212)
  //    Surveyed lot -> 4.5s Crane Construction -> Managed/Self-Op Live Yard!
  // =========================================================================
  {
    const fx = FACTORY_PLOT_LP.x;
    const fy = FACTORY_PLOT_LP.y;

    if (!state.factory.built) {
      // Surveyed West Valley industrial lot waiting for player investment
      put(fx - 18, fy - 7, 36, 16, isNightHex(night, '#324252', '#BDB8A6'));
      put(fx - 17, fy - 6, 34, 14, isNightHex(night, '#3E5062', '#D4CEBC'));
      // Corner survey stakes & safety tape
      for (const [sx, sy] of [
        [fx - 17, fy - 8],
        [fx + 16, fy - 8],
        [fx - 17, fy + 6],
        [fx + 16, fy + 6],
      ]) {
        put(sx, sy, 2, 4, '#D9583B');
        put(sx, sy, 2, 1, '#FFF8DC');
      }
      // Subtle dashed foundation footprint
      for (let bx = fx - 12; bx <= fx + 10; bx += 4) {
        put(bx, fy - 3, 2, 1, isNightHex(night, '#7490A8', '#7C867C'));
        put(bx, fy + 4, 2, 1, isNightHex(night, '#7490A8', '#7C867C'));
      }
    } else {
      const facAge =
        activeMilestone?.kind === 'factory' ? timeSec - activeMilestone.startedAtSec : 99;
      const inConstruction = facAge >= 0 && facAge < 2.4;
      const inReveal = facAge >= 2.4 && facAge < 4.5;

      // Ground concrete industrial apron + yard bay markings
      put(fx - 26, fy - 6, 54, 18, isNightHex(night, '#38485A', '#B8C0C8'));
      put(fx - 25, fy - 5, 52, 16, isNightHex(night, '#485A6E', '#D2D8DE'));

      if (inConstruction) {
        // Stage 1: Active Construction — yellow scaffolding, swinging crane arm & welding sparks!
        const rise = Math.min(1, facAge / 2.2);
        const wallH = Math.max(4, Math.round(14 * rise));
        put(fx - 14, fy + 6 - wallH, 28, wallH, '#64748B');
        put(fx - 13, fy + 7 - wallH, 26, Math.max(2, wallH - 2), '#CBD5E1');
        // Yellow steel scaffolding frame
        put(fx - 16, fy - 12, 2, 20, '#F59E0B');
        put(fx + 14, fy - 12, 2, 20, '#F59E0B');
        put(fx - 16, fy - 12, 32, 2, '#F59E0B');
        put(fx - 16, fy - 4, 32, 1, '#D97706');
        // Miniature tower crane beside plot with swinging hook
        put(fx + 19, fy - 24, 3, 30, '#EAB308');
        const jibW = 22 + Math.round(Math.sin(timeSec * 3.5) * 4);
        put(fx + 21 - jibW, fy - 24, jibW + 4, 2, '#FACC15');
        put(fx + 21 - jibW + 3, fy - 22, 1, 9, '#E2E8F0');
        // Welding sparks popping at roof ridge
        const sparkOn = Math.floor(timeSec * 14) % 2 === 0;
        if (sparkOn) {
          put(fx - 4 + (Math.floor(timeSec * 9) % 10), fy - 8, 3, 3, '#FFF9C4');
          put(fx - 2 + (Math.floor(timeSec * 13) % 8), fy - 11, 2, 2, '#FB923C');
        }
      } else {
        // Stage 2 & Operational: Full Solar Portable-Power Workshop!
        const facSprite = assetPack?.getSlice('map.factory') ?? null;
        if (facSprite) {
          const tint = spriteAmbienceTint(profile);
          put(fx - 18, fy + 6, 36, 3, rgb(profile.shadowInk, 0.34));
          drawTintedSpriteSlice(ctx, facSprite, fx, fy + 9, {
            tintColor: tint.tintColor,
            tintAlpha: tint.tintAlpha,
          });
          if (lamp > 0.25) {
            put(fx - 15, fy - 3, 7, 4, '#FFE28A');
            put(fx - 5, fy - 3, 7, 4, '#FFE28A');
          }
        } else {
          put(fx - 13, fy + 6, 28, 3, rgb(profile.shadowInk, 0.32));
          put(fx - 12, fy - 5, 24, 12, '#3C3A36');
          put(fx - 11, fy - 4, 22, 10, night ? '#8894A6' : '#F2ECE0');
          for (let i = 0; i < 3; i++) {
            put(fx - 10 + i * 7, fy - 8, 6, 4, '#2A6EA6');
            put(fx - 10 + i * 7, fy - 8, 6, 1, '#8CC8F4');
          }
          put(fx - 8, fy - 1, 5, 4, lamp > 0.25 ? '#FFE084' : '#94D4F0');
          put(fx - 1, fy - 1, 5, 4, lamp > 0.25 ? '#FFE084' : '#94D4F0');
          put(fx + 6, fy - 1, 4, 6, '#3886A0');
          put(fx + 10, fy - 12, 4, 14, '#D6D2C6');
          put(fx + 10, fy - 9, 4, 2, '#E05A44');
        }

        // Mode indicator beacon bar (steady emerald = managed, pulsing gold-cyan = self-operated!)
        const isSelf = state.factory.mode === 'self-operated';
        const pulse = Math.floor(timeSec * 2.4) % 2 === 0;
        const ledCol = isSelf ? (pulse ? '#38BDF8' : '#F59E0B') : '#34D399';
        put(fx - 8, fy - 24, 16, 3, '#182436');
        put(fx - 7, fy - 23, 14, 1, ledCol);

        // Live chimney smoke puffs
        const puff = Math.floor(timeSec * 4) % 8;
        disk(ctx, fx + 14 + Math.floor(puff * 0.8), fy - 24 - puff, 2, 'rgba(255,255,255,0.72)');

        // Live physical yard stocks: west = raw cell pallets (`rawStock`), east = finished power packs (`finishedStock`)!
        const rawStacks = Math.min(
          4,
          Math.ceil((state.factory.rawStock / Math.max(1, factoryRawCap(state))) * 4),
        );
        for (let i = 0; i < rawStacks; i++) {
          const sx = fx - 25 + (i % 2) * 5;
          const sy = fy + 4 - Math.floor(i / 2) * 4;
          put(sx, sy, 4, 3, '#2A5C92');
          put(sx, sy, 4, 1, '#7CE8FF');
        }
        const finStacks = Math.min(
          4,
          Math.ceil((state.factory.finishedStock / Math.max(1, factoryFinishedCap(state))) * 4),
        );
        for (let i = 0; i < finStacks; i++) {
          const sx = fx + 18 + (i % 2) * 5;
          const sy = fy + 4 - Math.floor(i / 2) * 4;
          put(sx, sy, 4, 3, '#E88B22');
          put(sx, sy, 4, 1, '#6EE7B7');
        }

        // Stage 2 reveal crisp pixel glow ring
        if (inReveal) {
          const frac = (facAge - 2.4) / 2.1;
          drawPixelRing(
            ctx,
            fx,
            fy - 4,
            14 + frac * 34,
            `rgba(253, 224, 71, ${(1 - frac).toFixed(2)})`,
            2,
          );
        }
      }
    }
  }

  // =========================================================================
  // 3. Bay Dispatch & Automation Center (`DISPATCH_TOWER_LP`: 284, 218)
  //    L1 Co-Driver Booth -> L2 Multi-Route Ops Office -> L3 Smart Radar Tower!
  // =========================================================================
  const p = state.progression;
  if (p.shuttlePurchased || p.loopPurchased || p.smartPurchased) {
    const dx = DISPATCH_TOWER_LP.x;
    const dy = DISPATCH_TOWER_LP.y;
    const pulseOn = Math.floor(timeSec * 2.2) % 2 === 0;

    if (p.smartPurchased) {
      // L3 Smart Dispatch Control Tower with illuminated observation deck & dual telemetry rings!
      put(dx - 9, dy + 4, 19, 4, rgb(profile.shadowInk, 0.36));
      put(dx - 8, dy - 6, 17, 11, '#1E3044');
      put(dx - 7, dy - 5, 15, 9, night ? '#5A7690' : '#EBF4FA');
      // Elevated glass control deck
      put(dx - 6, dy - 16, 13, 10, '#1E3044');
      put(dx - 5, dy - 15, 11, 5, '#38BDF8');
      put(dx - 4, dy - 14, 9, 2, '#E0F7FF');
      // Rotating radar antenna spire
      put(dx - 1, dy - 24, 3, 8, '#94A3B8');
      const dishOff = Math.round(Math.sin(timeSec * 3.2) * 3);
      put(dx - 3 + dishOff, dy - 26, 7, 2, '#E2E8F0');
      put(dx - 1, dy - 28, 3, 2, pulseOn ? '#38BDF8' : '#34D399');
      drawPixelRing(ctx, dx, dy - 26, 6 + ((timeSec * 10) % 10), 'rgba(56, 189, 248, 0.52)', 1);
    } else if (p.loopPurchased) {
      // L2 Multi-Route Operations Office with directional dish & route board
      put(dx - 8, dy + 4, 17, 3, rgb(profile.shadowInk, 0.34));
      put(dx - 7, dy - 7, 15, 11, '#24384E');
      put(dx - 6, dy - 6, 13, 9, night ? '#5E748C' : '#EEF4F8');
      put(dx - 8, dy - 10, 17, 4, '#059669');
      put(dx - 6, dy - 10, 13, 1, '#6EE7B7');
      put(dx - 4, dy - 4, 9, 3, lamp > 0.25 ? '#FFE084' : '#38BDF8');
      put(dx + 2, dy - 18, 2, 8, '#94A3B8');
      put(dx + 1, dy - 20, 4, 2, pulseOn ? '#34D399' : '#10B981');
    } else {
      // L1 Co-Driver Dispatch Booth with emerald awning & waving pennant
      put(dx - 6, dy + 3, 13, 3, rgb(profile.shadowInk, 0.3));
      put(dx - 5, dy - 5, 11, 9, '#2C3E52');
      put(dx - 4, dy - 4, 9, 7, night ? '#5A728A' : '#F4F2EA');
      put(dx - 6, dy - 8, 13, 3, '#10B981');
      put(dx - 3, dy - 2, 6, 3, lamp > 0.25 ? '#FFE084' : '#7CE2FF');
      put(dx + 5, dy - 14, 1, 10, '#64748B');
      put(dx + 6, dy - 14 + (pulseOn ? 0 : 1), 4, 2, '#34D399');
    }
  }

  // =========================================================================
  // 4. Non-Blocking Milestone Pulse Rings for Co-Driver & Vehicle Handover
  // =========================================================================
  if (activeMilestone && activeMilestone.kind !== 'factory') {
    const age = timeSec - activeMilestone.startedAtSec;
    if (age >= 0 && age <= activeMilestone.durationSec) {
      const frac = age / activeMilestone.durationSec;
      const anchor = activeMilestone.kind === 'co-driver' ? DISPATCH_TOWER_LP : FLEET_DEPOT_LP;
      const col = activeMilestone.kind === 'co-driver' ? '52, 211, 153' : '245, 184, 64';
      drawPixelRing(
        ctx,
        anchor.x,
        anchor.y - 4,
        10 + frac * 34,
        `rgba(${col}, ${(1 - frac).toFixed(2)})`,
        2,
      );
    }
  }
}

function drawPixelRing(
  ctx: Ctx,
  cx: number,
  cy: number,
  radius: number,
  color: string,
  thickness = 1,
): void {
  const r = Math.max(1, Math.round(radius));
  const ix = Math.round(cx);
  const iy = Math.round(cy);
  const steps = Math.max(24, Math.round(r * 6.5));
  ctx.fillStyle = color;
  let lastX = Number.NaN;
  let lastY = Number.NaN;
  for (let i = 0; i < steps; i++) {
    const ang = (i / steps) * Math.PI * 2;
    const px = ix + Math.round(Math.cos(ang) * r);
    const py = iy + Math.round(Math.sin(ang) * r);
    if (px === lastX && py === lastY) continue;
    lastX = px;
    lastY = py;
    ctx.fillRect(px, py, thickness, thickness);
  }
}

function isNightHex(night: boolean, darkHex: string, lightHex: string): string {
  return night ? darkHex : lightHex;
}
