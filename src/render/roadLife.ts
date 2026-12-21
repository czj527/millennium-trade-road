/**
 * Phase A.2 Batch 3 — Living Coastal Road Strip Details (`src/render/roadLife.ts`).
 *
 * Adds high-contrast pixel-art character readability, cargo visual identity,
 * lively docked/loading station activity, subtle ambient roadside life,
 * live Battery Workshop stock piles, and non-blocking in-scene milestone vignettes
 * directly into the Option A v2 logical pixel canvases (`fgAlbCtx` / `fgEmiCtx`).
 *
 * Note: Because `PixelRoadEngine`'s WebGL2 shader uses an opaque alpha cutout
 * (`fgAlb.a > 0.5`), all foreground silhouettes drawn here use crisp solid colors.
 */

import type { CityId, GoodId } from '../core/balance';
import { PHASE_A } from '../core/balance';
import type { CargoKind, FactoryState, VehicleStatus, VehicleTier } from '../core/types';

export type RoadMilestoneKind = 'co-driver' | 'vehicle' | 'factory';

export interface RoadMilestoneFx {
  kind: RoadMilestoneKind;
  startedAtSec: number;
  durationSec: number;
  label: string;
  tier?: VehicleTier;
}

export interface AmbientPedestrianSeed {
  homeX: number;
  range: number;
  speed: number;
  phase: number;
  coat: string;
  pants: string;
  hat?: string;
}

export interface AmbientBenchNpcSeed {
  x: number;
  coat: string;
  hair: string;
}

export interface AmbientGullSeed {
  x: number;
  phase: number;
}

const px = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
) => {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
};

/**
 * Unifies A-Tao's signature courier silhouette across all 3 vehicles so he stands out
 * immediately even inside the 168px desktop dock strip:
 *   - Vermilion courier cap (`#DF4630` + `#FF9A76` lit + `#6E1C14` brim)
 *   - Warm saffron-amber work vest (`#E89624` + `#FFD66B` trim) over cream sleeves
 *   - Crisp gold bed rail highlight on trike & optional emerald co-driver indicator
 */
export function drawAtaoSignatureOverlay(
  alb: CanvasRenderingContext2D,
  emi: CanvasRenderingContext2D,
  tier: VehicleTier,
  vLeft: number,
  vTop: number,
  elapsedSec: number,
  hasCoDriver: boolean,
  isAutopilot: boolean,
  lampPower: number,
  reducedMotion: boolean,
): void {
  if (tier === 'trike') {
    // 1. Unified vermilion courier cap on A-Tao (replaces low-contrast muted blue cap)
    px(alb, vLeft + 47, vTop + 0, 8, 1, '#6E1C14');
    px(alb, vLeft + 46, vTop + 1, 9, 3, '#DF4630');
    px(alb, vLeft + 48, vTop + 1, 5, 1, '#FF8E6B');
    px(alb, vLeft + 46, vTop + 4, 12, 1, '#9A261B'); // crisp cap visor pointing right
    px(alb, vLeft + 54, vTop + 3, 3, 1, '#F5B856'); // small brass cap badge

    // 2. High-contrast warm saffron work vest over beige coat (prevents blending into beige arcade!)
    px(alb, vLeft + 43, vTop + 12, 9, 9, '#D98218');
    px(alb, vLeft + 44, vTop + 13, 7, 7, '#F0A62C');
    px(alb, vLeft + 45, vTop + 13, 3, 4, '#FFD66E'); // sunlit shoulder catch
    px(alb, vLeft + 43, vTop + 20, 9, 1, '#7A430D'); // dark vest hem
    px(alb, vLeft + 49, vTop + 14, 2, 4, '#FFF3D6'); // crisp shirt collar strip
    // Vivid crimson scarf knot right at collar
    px(alb, vLeft + 45, vTop + 10, 7, 2, '#D9382C');
    px(alb, vLeft + 46, vTop + 10, 4, 1, '#FF7A68');

    // 3. Crisp warm-gold cargo rail & teal chassis accent so trike pops over dark asphalt
    px(alb, vLeft + 7, vTop + 25, 32, 1, '#F6C254');
    px(alb, vLeft + 7, vTop + 26, 32, 1, '#B8741C');
    px(alb, vLeft + 61, vTop + 27, 4, 3, '#38A89D'); // bright teal fender pop

    // 4. Co-driver dispatch pennant on rear cargo post once L1 hired
    if (hasCoDriver) {
      const wave = reducedMotion ? 0 : Math.floor(elapsedSec * 6) % 2;
      px(alb, vLeft + 6, vTop + 12, 1, 13, '#334155');
      px(alb, vLeft + 1, vTop + 12 + wave, 5, 3, isAutopilot ? '#10B981' : '#3B82F6');
      px(alb, vLeft + 2, vTop + 12 + wave, 3, 1, isAutopilot ? '#A7F3D0' : '#BFDBFE');
      if (isAutopilot) {
        px(emi, vLeft + 2, vTop + 12 + wave, 3, 2, '#34D399');
      }
    }
    return;
  }

  if (tier === 'microvan') {
    // Crisp vermilion cap highlight on A-Tao inside cab + subtle gold-teal door stripe
    px(alb, vLeft + 52, vTop + 15, 7, 2, '#E84832');
    px(alb, vLeft + 54, vTop + 15, 4, 1, '#FF9676');
    px(alb, vLeft + 4, vTop + 37, 78, 1, '#F4C24C'); // warm gold beltline pop
    if (hasCoDriver) {
      // Emerald-capped co-driver silhouette visible in passenger/rear seat + dispatch roof beacon
      px(alb, vLeft + 34, vTop + 16, 6, 3, '#10B981');
      px(alb, vLeft + 35, vTop + 16, 4, 1, '#A7F3D0');
      px(alb, vLeft + 35, vTop + 19, 5, 4, '#F5CFA8');
      px(alb, vLeft + 64, vTop + 6, 3, 2, '#1E293B');
      if (isAutopilot) {
        const blink = reducedMotion || Math.floor(elapsedSec * 2.6) % 2 === 0;
        px(alb, vLeft + 64, vTop + 4, 3, 2, blink ? '#34D399' : '#059669');
        if (blink || lampPower > 0.15) {
          px(emi, vLeft + 64, vTop + 4, 3, 2, '#34D399');
        }
      }
    }
    return;
  }

  // 'box-truck'
  px(alb, vLeft + 85, vTop + 13, 6, 2, '#E84832');
  px(alb, vLeft + 86, vTop + 13, 3, 1, '#FF9676');
  // Subtle gold trim along cab beltline
  px(alb, vLeft + 82, vTop + 31, 27, 1, '#F6C254');
  if (hasCoDriver) {
    px(alb, vLeft + 92, vTop + 4, 4, 2, '#1E293B');
    if (isAutopilot) {
      const blink = reducedMotion || Math.floor(elapsedSec * 2.6) % 2 === 0;
      px(alb, vLeft + 92, vTop + 2, 4, 2, blink ? '#34D399' : '#059669');
      if (blink || lampPower > 0.15) {
        px(emi, vLeft + 92, vTop + 2, 4, 2, '#34D399');
      }
    }
  }
}

interface CratePalette {
  outline: string;
  body: string;
  lit: string;
  band: string;
  accent: string;
  emi?: string;
}

function getCratePalette(goodId: GoodId | null, cargoKind: CargoKind): CratePalette {
  if (cargoKind === 'factory-raw') {
    return {
      outline: '#16283D',
      body: '#2E6296',
      lit: '#5BA2DB',
      band: '#1E3A5A',
      accent: '#7CE8FF',
      emi: '#4DD8FF',
    };
  }
  if (cargoKind === 'factory-finished') {
    return {
      outline: '#1A2432',
      body: '#E88B22',
      lit: '#FFCA58',
      band: '#2C3F52',
      accent: '#4ADE80',
      emi: '#4ADE80',
    };
  }
  switch (goodId) {
    case 'tea-base':
      return {
        outline: '#263824',
        body: '#4D8E4A',
        lit: '#88C86E',
        band: '#D4A85C',
        accent: '#FBF4DC',
      };
    case 'night-snacks':
      return {
        outline: '#4A1F18',
        body: '#D9543B',
        lit: '#FF9870',
        band: '#F4CE6A',
        accent: '#FFF6DC',
      };
    case 'blind-boxes':
      return {
        outline: '#3D2448',
        body: '#E67AA8',
        lit: '#FFC0DC',
        band: '#58C4E8',
        accent: '#FFFDF5',
      };
    case 'reclaimed-cells':
      return {
        outline: '#1C2E42',
        body: '#3C6E9C',
        lit: '#7AB4DF',
        band: '#243C54',
        accent: '#9AE6FF',
      };
    case 'portable-power':
      return {
        outline: '#242E3C',
        body: '#D98628',
        lit: '#F8BE58',
        band: '#3B4E62',
        accent: '#6EE7B7',
      };
    case 'used-gpu':
    case 'data-cables':
    case 'compute-chips':
      return {
        outline: '#1B2434',
        body: '#445C78',
        lit: '#7BA0C2',
        band: '#253548',
        accent: '#5CE1E6',
        emi: '#38BDF8',
      };
    default:
      return {
        outline: '#3A281A',
        body: '#C88D4C',
        lit: '#F0C07A',
        band: '#8A5628',
        accent: '#FFEAC2',
      };
  }
}

function drawStyledCrate(
  alb: CanvasRenderingContext2D,
  emi: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  pal: CratePalette,
  lampPower: number,
): void {
  px(alb, x, y, w, h, pal.outline);
  px(alb, x + 1, y + 1, w - 2, h - 2, pal.body);
  px(alb, x + 1, y + 1, w - 2, 2, pal.lit);
  px(alb, x + 1, y + Math.floor(h * 0.5), w - 2, 1, pal.band);
  // Signature detail pixel (LED dot / label / ribbon)
  px(alb, x + Math.floor(w * 0.5) - 1, y + 2, 3, 2, pal.accent);
  if (pal.emi && (lampPower > 0.1 || pal.emi === '#4ADE80')) {
    px(emi, x + Math.floor(w * 0.5) - 1, y + 2, 3, 2, pal.emi);
  }
}

/**
 * Draws cargo visually matched to actual cargo type (`standard` goods by category,
 * `factory-raw` battery cells, `factory-finished` portable power packs, and
 * urgent `commission` express tags) across trike, microvan, and box-truck.
 */
export function drawDynamicVehicleCargo(
  alb: CanvasRenderingContext2D,
  emi: CanvasRenderingContext2D,
  tier: VehicleTier,
  vLeft: number,
  vTop: number,
  goodId: GoodId | null,
  cargoKind: CargoKind,
  quantity: number,
  capacity: number,
  hasCommission: boolean,
  factoryBuilt: boolean,
  elapsedSec: number,
  lampPower: number,
  reducedMotion: boolean,
): void {
  const loadRatio = quantity > 0 ? Math.min(1, quantity / Math.max(1, capacity)) : 0;
  const pal = getCratePalette(goodId, cargoKind);

  if (tier === 'trike') {
    if (loadRatio <= 0) return;
    const count = loadRatio < 0.35 ? 1 : loadRatio < 0.65 ? 2 : loadRatio < 0.9 ? 3 : 4;
    // Bottom layer on trike flatbed (`vTop + 25` is top edge of cargo rail)
    drawStyledCrate(alb, emi, vLeft + 8, vTop + 16, 13, 10, pal, lampPower);
    if (count >= 2) {
      drawStyledCrate(alb, emi, vLeft + 22, vTop + 16, 13, 10, pal, lampPower);
    }
    if (count >= 3) {
      drawStyledCrate(alb, emi, vLeft + 14, vTop + 8, 13, 9, pal, lampPower);
    }
    if (count >= 4) {
      // Extra top parcel when nearly/fully loaded!
      drawStyledCrate(alb, emi, vLeft + 26, vTop + 10, 10, 7, pal, lampPower);
    }
    // Tied cargo rope over stacked boxes
    if (count >= 2) {
      px(alb, vLeft + 19, vTop + 16, 1, 9, '#5A3A1E');
    }
    if (hasCommission) {
      const wave = reducedMotion ? 0 : Math.floor(elapsedSec * 7) % 2;
      const topY = count >= 3 ? vTop + 3 : vTop + 11;
      px(alb, vLeft + 19, topY, 2, 6, '#B91C1C');
      px(alb, vLeft + 14, topY + wave, 6, 3, '#EF4444');
      px(alb, vLeft + 15, topY + 1 + wave, 4, 1, '#FDE047');
      px(emi, vLeft + 15, topY + 1 + wave, 4, 1, '#FDE047');
    }
    return;
  }

  if (tier === 'microvan') {
    if (loadRatio <= 0) return;
    const count = loadRatio < 0.45 ? 1 : loadRatio < 0.8 ? 2 : 3;
    // Side rear cargo window shows cargo tint stacked inside!
    px(alb, vLeft + 13, vTop + 19, 10, 5, pal.body);
    px(alb, vLeft + 14, vTop + 19, 8, 1, pal.lit);
    if (count >= 2) {
      px(alb, vLeft + 24, vTop + 18, 9, 6, pal.body);
      px(alb, vLeft + 25, vTop + 18, 7, 1, pal.lit);
    }
    // Strapped roof-rack parcels (`y = vTop - 7 .. vTop + 2`)
    drawStyledCrate(alb, emi, vLeft + 16, vTop - 5, 13, 8, pal, lampPower);
    if (count >= 2) {
      drawStyledCrate(alb, emi, vLeft + 30, vTop - 5, 13, 8, pal, lampPower);
    }
    if (count >= 3) {
      drawStyledCrate(alb, emi, vLeft + 44, vTop - 4, 11, 7, pal, lampPower);
    }
    if (hasCommission) {
      const wave = reducedMotion ? 0 : Math.floor(elapsedSec * 7) % 2;
      px(alb, vLeft + 28, vTop - 10, 1, 6, '#B91C1C');
      px(alb, vLeft + 22, vTop - 10 + wave, 7, 3, '#EF4444');
      px(alb, vLeft + 23, vTop - 9 + wave, 5, 1, '#FDE047');
      px(emi, vLeft + 23, vTop - 9 + wave, 5, 1, '#FDE047');
    }
    return;
  }

  // 'box-truck': crisp cargo-manifest emblem & company insignia plaque on the trailer flank!
  const px0 = vLeft + 52;
  const py0 = vTop + 8;
  px(alb, px0, py0, 22, 13, '#1E2D40');
  px(alb, px0 + 1, py0 + 1, 20, 11, '#FBF7EC');
  if (loadRatio > 0) {
    // Left color block shows cargo identity; right pixels show fill bars
    px(alb, px0 + 2, py0 + 2, 8, 9, pal.body);
    px(alb, px0 + 3, py0 + 3, 6, 2, pal.lit);
    px(alb, px0 + 4, py0 + 6, 4, 3, pal.accent);
    if (pal.emi) {
      px(emi, px0 + 4, py0 + 6, 4, 3, pal.emi);
    }
    // 3-bar load fullness gauge on trailer plaque
    const bars = loadRatio < 0.4 ? 1 : loadRatio < 0.78 ? 2 : 3;
    for (let i = 0; i < 3; i++) {
      px(alb, px0 + 12, py0 + 8 - i * 3, 7, 2, i < bars ? pal.body : '#D6DDE6');
    }
  } else {
    // Empty return emblem
    px(alb, px0 + 3, py0 + 5, 16, 2, '#94A3B8');
  }
  // Workshop company crest badge on left trailer corner once factory built
  if (factoryBuilt) {
    px(alb, vLeft + 6, vTop + 7, 10, 7, '#1B3852');
    px(alb, vLeft + 7, vTop + 8, 8, 5, '#38BDF8');
    px(alb, vLeft + 9, vTop + 9, 4, 3, '#FFE078');
    if (lampPower > 0.15) px(emi, vLeft + 9, vTop + 9, 4, 3, '#FFE078');
  }
  if (hasCommission) {
    const wave = reducedMotion ? 0 : Math.floor(elapsedSec * 7) % 2;
    px(alb, vLeft + 68, vTop - 4, 2, 7, '#B91C1C');
    px(alb, vLeft + 60, vTop - 4 + wave, 9, 4, '#EF4444');
    px(alb, vLeft + 62, vTop - 3 + wave, 5, 2, '#FDE047');
    px(emi, vLeft + 62, vTop - 3 + wave, 5, 2, '#FDE047');
  }
}

/**
 * Draws a crisp 16–18px pixel human NPC (station porter, pedestrian, or co-driver)
 * matching A-Tao's exact scale and dark-ink silhouette language.
 */
function drawPixelPerson(
  alb: CanvasRenderingContext2D,
  x: number,
  feetY: number,
  opts: {
    coat: string;
    coatLit?: string;
    pants: string;
    hat?: string;
    hair?: string;
    facing: 1 | -1;
    stepFrame: number; // 0 = idle, 1/-1 = stride
    armRaised?: boolean;
    holdingCrate?: CratePalette | null;
    holdingClipboard?: boolean;
  },
): void {
  const cx = Math.round(x);
  const fy = Math.round(feetY);
  const f = opts.facing;

  // Ground shadow
  px(alb, cx - 4, fy - 1, 9, 2, 'rgba(20, 28, 42, 0.34)');

  // Legs (stride or planted)
  const stride = opts.stepFrame;
  px(alb, cx - 3 + stride, fy - 6, 3, 5, '#182230');
  px(alb, cx - 2 + stride, fy - 6, 2, 4, opts.pants);
  px(alb, cx + 1 - stride, fy - 6, 3, 5, '#182230');
  px(alb, cx + 1 - stride, fy - 6, 2, 4, opts.pants);

  // Torso jacket with 1px dark outline
  px(alb, cx - 4, fy - 13, 9, 8, '#182230');
  px(alb, cx - 3, fy - 12, 7, 6, opts.coat);
  if (opts.coatLit) {
    px(alb, cx - 2, fy - 12, 3, 3, opts.coatLit);
  }

  // Head & skin
  px(alb, cx - 3, fy - 19, 7, 6, '#182230');
  px(alb, cx - 2, fy - 18, 5, 4, '#F5CCA4');
  // Eye dot
  px(alb, cx + (f > 0 ? 1 : -1), fy - 16, 1, 1, '#1E293B');

  // Hair or signature cap
  if (opts.hat) {
    px(alb, cx - 3, fy - 20, 7, 3, opts.hat);
    px(alb, cx + (f > 0 ? 1 : -4), fy - 18, 4, 1, opts.hat); // cap visor
  } else {
    px(alb, cx - 3, fy - 19, 7, 2, opts.hair ?? '#3B2820');
  }

  // Animated arm / clipboard / crate handoff
  if (opts.holdingCrate) {
    const bx = f > 0 ? cx + 3 : cx - 10;
    const by = fy - 14;
    px(alb, bx, by, 8, 6, opts.holdingCrate.outline);
    px(alb, bx + 1, by + 1, 6, 4, opts.holdingCrate.body);
    px(alb, bx + 1, by + 1, 6, 1, opts.holdingCrate.lit);
  } else if (opts.holdingClipboard) {
    const bx = f > 0 ? cx + 4 : cx - 7;
    px(alb, bx, fy - 12, 4, 5, '#7C4D25');
    px(alb, bx + 1, fy - 11, 2, 3, '#FFFDF7');
  } else if (opts.armRaised) {
    px(alb, cx + (f > 0 ? 4 : -6), fy - 15, 2, 4, opts.coat);
    px(alb, cx + (f > 0 ? 4 : -6), fy - 16, 2, 1, '#F5CCA4');
  }
}

/**
 * Draws city-specific curbside loading station markers, parked station porter NPC,
 * active crate loading/unloading handoff when arriving or departing, and subtle A-Tao idle check.
 */
export function drawDockedStationActivity(
  alb: CanvasRenderingContext2D,
  emi: CanvasRenderingContext2D,
  city: CityId,
  stationScreenX: number,
  vehicleScreenX: number,
  vehicleBaseY: number,
  curbY: number,
  status: VehicleStatus,
  tier: VehicleTier,
  cargoGoodId: GoodId | null,
  cargoKind: CargoKind,
  loadBounce: number,
  elapsedSec: number,
  lampPower: number,
  reducedMotion: boolean,
): void {
  // 1. Grounded station loading bay stripes & city cargo marker right at station anchor
  if (stationScreenX > -120 && stationScreenX < alb.canvas.width + 120) {
    const sx = Math.round(stationScreenX);
    // Yellow-slate painted curb loading zone markings
    const bayColor =
      city === 'glass'
        ? '#58C4E8'
        : city === 'night'
          ? '#F08844'
          : city === 'tidal'
            ? '#F2BE3E'
            : '#E5B24C';
    for (let dx = -38; dx <= 34; dx += 12) {
      px(alb, sx + dx, curbY + 2, 7, 2, bayColor);
    }

    // Small city-themed cargo staging stack on the sidewalk right of the loading bay
    const stageX = sx + 64;
    if (city === 'alley') {
      // Stacked wholesale tea & carton pallets
      px(alb, stageX, curbY - 9, 12, 8, '#3A281A');
      px(alb, stageX + 1, curbY - 8, 10, 6, '#C88D4C');
      px(alb, stageX + 1, curbY - 8, 10, 2, '#ECC078');
      px(alb, stageX + 12, curbY - 7, 10, 6, '#263824');
      px(alb, stageX + 13, curbY - 6, 8, 4, '#4D8E4A');
    } else if (city === 'night') {
      // Festive glowing snack-station A-frame signboard
      px(alb, stageX + 2, curbY - 14, 12, 13, '#4A1F18');
      px(alb, stageX + 3, curbY - 13, 10, 10, '#FFF2D6');
      px(alb, stageX + 4, curbY - 12, 8, 3, '#E04832');
      px(alb, stageX + 5, curbY - 7, 6, 2, '#D98218');
      if (lampPower > 0.2) {
        px(emi, stageX + 3, curbY - 13, 10, 9, '#FFD282');
      }
    } else if (city === 'tidal') {
      // Harbor yellow/black cargo bollard + blue cell pallet
      px(alb, stageX, curbY - 8, 5, 7, '#1E293B');
      px(alb, stageX + 1, curbY - 7, 3, 2, '#F4C430');
      px(alb, stageX + 8, curbY - 9, 13, 8, '#16283D');
      px(alb, stageX + 9, curbY - 8, 11, 6, '#3C6E9C');
      px(alb, stageX + 10, curbY - 7, 9, 2, '#7CE8FF');
    } else {
      // Glass Bay sleek smart logistics kiosk totem
      px(alb, stageX + 3, curbY - 19, 8, 18, '#1E3248');
      px(alb, stageX + 4, curbY - 18, 6, 16, '#DCEBF6');
      px(alb, stageX + 5, curbY - 16, 4, 6, '#38BDF8');
      if (lampPower > 0.15) {
        px(emi, stageX + 5, curbY - 16, 4, 6, '#67E8F9');
      }
    }

    // 2. Station Porter NPC beside the loading zone (active crate handoff on arriving / departure!)
    const porterStyle: Record<CityId, { coat: string; coatLit: string; pants: string; hat: string }> = {
      alley: { coat: '#B87436', coatLit: '#DF9B56', pants: '#3A4A5C', hat: '#7A4F26' },
      night: { coat: '#C94436', coatLit: '#F07860', pants: '#2B3242', hat: '#F4E8D4' },
      tidal: { coat: '#2E6DA4', coatLit: '#5AA0D6', pants: '#263445', hat: '#F4C430' },
      glass: { coat: '#334E68', coatLit: '#627D98', pants: '#1F2937', hat: '#38BDF8' },
    };
    const ps = porterStyle[city];
    const isActiveTransfer = status === 'arriving' || loadBounce > 0.08;
    const transferWave = reducedMotion ? 0 : Math.sin(elapsedSec * 7.5);
    const porterOffset =
      tier === 'box-truck' ? 68 : tier === 'microvan' ? 56 : 50;
    const porterX = isActiveTransfer
      ? vehicleScreenX + porterOffset - Math.round((transferWave * 0.5 + 0.5) * 6)
      : sx + 50;
    const porterPal = isActiveTransfer ? getCratePalette(cargoGoodId, cargoKind) : null;
    const waveIdle = !reducedMotion && Math.sin(elapsedSec * 1.9) > 0.72;

    drawPixelPerson(alb, porterX, curbY + 2, {
      coat: ps.coat,
      coatLit: ps.coatLit,
      pants: ps.pants,
      hat: ps.hat,
      facing: -1,
      stepFrame: isActiveTransfer && !reducedMotion ? (transferWave > 0 ? 1 : -1) : 0,
      armRaised: !isActiveTransfer && waveIdle,
      holdingCrate: porterPal,
    });

    // Floating parcel transfer arc when actively loading/unloading
    if (isActiveTransfer && porterPal && !reducedMotion) {
      const arcT = (elapsedSec * 2.2) % 1;
      const boxX = Math.round(porterX - 8 - arcT * 22);
      const boxY = Math.round(curbY - 16 - Math.sin(arcT * Math.PI) * 10);
      drawStyledCrate(alb, emi, boxX, boxY, 9, 7, porterPal, lampPower);
    }
  }
  void vehicleBaseY;
}

/**
 * Draws subtle living background sidewalk life (strolling commuters, seated bench passerby,
 * perched gulls on promenade railing, distant bay ferry, and live Battery Workshop stock piles).
 */
export function drawRoadsideAmbientLife(
  alb: CanvasRenderingContext2D,
  emi: CanvasRenderingContext2D,
  worldToScreenX: (wx: number) => number,
  cameraWorldX: number,
  horizonY: number,
  roadTopY: number,
  buildingBaseY: number,
  curbY: number,
  vehicleScreenX: number,
  pedestrians: readonly AmbientPedestrianSeed[],
  benchNpcs: readonly AmbientBenchNpcSeed[],
  gulls: readonly AmbientGullSeed[],
  factoryWorldX: number | null,
  factory: FactoryState,
  elapsedSec: number,
  lampPower: number,
  reducedMotion: boolean,
): void {
  const logW = alb.canvas.width;

  // 1. Slow distant harbor ferry gliding peacefully along mid-bay water
  const ferryCycle = logW + 180;
  const ferryX = logW + 80 - (((elapsedSec * 9.5 + cameraWorldX * 0.28) % ferryCycle + ferryCycle) % ferryCycle);
  const ferryBob = reducedMotion ? 0 : Math.round(Math.sin(elapsedSec * 1.8) * 0.8);
  const ferryY = Math.round(horizonY + (roadTopY - horizonY) * 0.32 + ferryBob);
  if (ferryX > -44 && ferryX < logW + 44) {
    px(alb, ferryX - 18, ferryY, 36, 4, '#243C54'); // hull
    px(alb, ferryX - 16, ferryY - 1, 32, 2, '#F5F2EB'); // deck trim
    px(alb, ferryX - 12, ferryY - 6, 22, 5, '#FBF9F2'); // cabin
    px(alb, ferryX - 11, ferryY - 7, 18, 2, '#D9543B'); // cabin roof
    px(alb, ferryX - 9, ferryY - 5, 4, 2, lampPower > 0.25 ? '#FFE084' : '#64A6D6');
    px(alb, ferryX - 3, ferryY - 5, 4, 2, lampPower > 0.25 ? '#FFE084' : '#64A6D6');
    px(alb, ferryX + 3, ferryY - 5, 4, 2, lampPower > 0.25 ? '#FFE084' : '#64A6D6');
    if (lampPower > 0.25) {
      px(emi, ferryX - 9, ferryY - 5, 16, 2, '#FFE084');
    }
    // Crisp wake foam behind ferry
    px(alb, ferryX + 18, ferryY + 3, 10, 1, 'rgba(236, 248, 255, 0.58)');
  }

  // 2. Seated passersby resting on coastal benches
  for (const b of benchNpcs) {
    const sx = worldToScreenX(b.x);
    if (sx < -24 || sx > logW + 24) continue;
    // Seated silhouette resting cleanly on `env.bench`
    px(alb, sx - 3, buildingBaseY - 11, 6, 5, '#182230');
    px(alb, sx - 2, buildingBaseY - 10, 4, 4, b.coat);
    px(alb, sx - 2, buildingBaseY - 15, 5, 4, '#182230');
    px(alb, sx - 1, buildingBaseY - 14, 3, 3, '#F4C9A0');
    px(alb, sx - 2, buildingBaseY - 15, 5, 2, b.hair);
  }

  // 3. Strolling sidewalk commuters (slow, unhurried coastal neighborhood vibe)
  for (const p of pedestrians) {
    const t = reducedMotion ? p.phase : elapsedSec * p.speed + p.phase;
    const ping = Math.sin(t);
    const wx = p.homeX + ping * p.range;
    const sx = worldToScreenX(wx);
    if (sx < -24 || sx > logW + 24) continue;
    const facing: 1 | -1 = Math.cos(t) >= 0 ? 1 : -1;
    const step = reducedMotion ? 0 : Math.floor(elapsedSec * 4.5 + p.phase * 3) % 2 === 0 ? 1 : -1;
    drawPixelPerson(alb, sx, curbY - 1, {
      coat: p.coat,
      pants: p.pants,
      hat: p.hat,
      facing,
      stepFrame: step,
    });
  }

  // 4. Perched coastal gulls on the promenade railing (flutter gently if vehicle passes nearby!)
  for (const g of gulls) {
    const sx = worldToScreenX(g.x);
    if (sx < -16 || sx > logW + 16) continue;
    const nearVeh = Math.abs(sx - vehicleScreenX) < 52;
    const hop = !reducedMotion && nearVeh ? Math.round(Math.abs(Math.sin(elapsedSec * 9 + g.phase)) * 6) : 0;
    const gy = roadTopY - 21 - hop;
    px(alb, sx - 2, gy, 5, 3, '#F8FAFC');
    px(alb, sx - 1, gy + 1, 3, 1, '#CBD5E1');
    px(alb, sx + 2, gy - 1, 2, 2, '#F8FAFC');
    px(alb, sx + 4, gy, 2, 1, '#F59E0B'); // tiny orange beak
    if (hop > 1) {
      px(alb, sx - 4, gy - 2, 4, 2, '#E2E8F0'); // flutter wings
      px(alb, sx + 1, gy - 2, 4, 2, '#E2E8F0');
    }
  }

  // 5. Built Battery Workshop (`road.factory`) live mode beacon & outdoor raw/finished yard stacks!
  if (factory.built && factoryWorldX !== null) {
    const fx = worldToScreenX(factoryWorldX);
    if (fx > -160 && fx < logW + 160) {
      const isSelf = factory.mode === 'self-operated';
      // Mode LED light bar right above the teal rolling shutter door (`+31, -43`)
      const ledPulse = reducedMotion || Math.floor(elapsedSec * 2.5) % 2 === 0;
      const ledColor = isSelf ? (ledPulse ? '#38BDF8' : '#F59E0B') : '#34D399';
      px(alb, fx + 15, buildingBaseY - 44, 34, 4, '#182436');
      px(alb, fx + 17, buildingBaseY - 43, 30, 2, ledColor);
      px(emi, fx + 17, buildingBaseY - 43, 30, 2, ledColor);

      // Physical outdoor raw reclaimed-cell crates stacked left of shutter (`rawStock`)
      const rawPiles = Math.min(4, Math.ceil((factory.rawStock / Math.max(1, PHASE_A.factoryRawCap)) * 4));
      const rawPal = getCratePalette('reclaimed-cells', 'factory-raw');
      for (let i = 0; i < rawPiles; i++) {
        const col = i % 2;
        const row = Math.floor(i / 2);
        drawStyledCrate(
          alb,
          emi,
          fx - 12 + col * 10,
          buildingBaseY - 7 - row * 7,
          10,
          7,
          rawPal,
          lampPower,
        );
      }

      // Physical outdoor finished portable-power units stacked right of shutter (`finishedStock`)
      const finPiles = Math.min(
        4,
        Math.ceil((factory.finishedStock / Math.max(1, PHASE_A.factoryFinishedCap)) * 4),
      );
      const finPal = getCratePalette('portable-power', 'factory-finished');
      for (let i = 0; i < finPiles; i++) {
        const col = i % 2;
        const row = Math.floor(i / 2);
        drawStyledCrate(
          alb,
          emi,
          fx + 56 + col * 10,
          buildingBaseY - 7 - row * 7,
          10,
          7,
          finPal,
          lampPower,
        );
      }
    }
  }
}

/**
 * Draws non-blocking in-scene milestone celebration visuals directly inside the road strip:
 *   - `co-driver`: Emerald-capped co-driver walks up, receives manifest with check burst, boards!
 *   - `vehicle`: Crisp golden-white delivery sheen sweep + festive ribbon bow on new Microvan/Truck!
 *   - `factory`: Celebratory golden-cyan starburst sparks over the coastal horizon!
 */
export function drawRoadMilestoneCelebration(
  alb: CanvasRenderingContext2D,
  emi: CanvasRenderingContext2D,
  fx: RoadMilestoneFx,
  vehicleScreenX: number,
  vehicleBaseY: number,
  curbY: number,
  rigW: number,
  rigH: number,
  elapsedSec: number,
  reducedMotion: boolean,
): boolean {
  const age = elapsedSec - fx.startedAtSec;
  if (age < 0 || age > fx.durationSec) return false;
  const t = Math.min(1, age / fx.durationSec);

  if (fx.kind === 'co-driver') {
    // Phase 1 (0..0.42): Co-driver jogs in from right to vehicle; Phase 2 (0.42..0.78): Handoff & cheer; Phase 3: Boards!
    if (t < 0.82) {
      const approach = Math.min(1, t / 0.42);
      const cx = Math.round(vehicleScreenX + Math.round(rigW * 0.5) + 46 - approach * 32);
      const stride = approach < 1 && !reducedMotion ? (Math.floor(elapsedSec * 9) % 2 === 0 ? 1 : -1) : 0;
      drawPixelPerson(alb, cx, curbY + 3, {
        coat: '#10B981',
        coatLit: '#6EE7B7',
        pants: '#1E3A5F',
        hat: '#059669',
        facing: -1,
        stepFrame: stride,
        holdingClipboard: approach >= 1,
      });

      // Celebratory manifest checkmark badge & sparkles right during handoff
      if (t >= 0.4 && t <= 0.8) {
        const lift = Math.round((t - 0.4) * 18);
        const bx = cx - 4;
        const by = curbY - 26 - lift;
        px(alb, bx, by, 11, 9, '#064E3B');
        px(alb, bx + 1, by + 1, 9, 7, '#34D399');
        px(alb, bx + 3, by + 4, 2, 2, '#FFFFFF');
        px(alb, bx + 5, by + 3, 2, 2, '#FFFFFF');
        px(alb, bx + 7, by + 2, 2, 2, '#FFFFFF');
        px(emi, bx + 1, by + 1, 9, 7, '#34D399');
      }
    }
    return true;
  }

  if (fx.kind === 'vehicle') {
    // Diagonal bright sheen sweeping cleanly across newly delivered Microvan / Box-Truck + delivery bow
    const vLeft = vehicleScreenX - Math.round(rigW / 2);
    const vTop = vehicleBaseY - rigH;
    const sweepX = vLeft - 14 + t * (rigW + 36);
    if (!reducedMotion && t < 0.72) {
      for (let i = 0; i < 14; i++) {
        const sx = Math.round(sweepX - i * 1.1);
        const sy = Math.round(vTop + 8 + i * 2.5);
        if (sx > vLeft + 4 && sx < vLeft + rigW - 6 && sy < vehicleBaseY - 10) {
          px(alb, sx, sy, 3, 2, '#FFF9D6');
          px(emi, sx, sy, 3, 2, '#FFE078');
        }
      }
    }
    // Red-gold handover ribbon bow above roof fading cleanly
    if (t < 0.88) {
      const bob = reducedMotion ? 0 : Math.round(Math.sin(elapsedSec * 7) * 1.5);
      const rx = vehicleScreenX - 6;
      const ry = vTop - 9 + bob;
      px(alb, rx, ry, 13, 6, '#7F1D1D');
      px(alb, rx + 1, ry + 1, 4, 4, '#EF4444');
      px(alb, rx + 8, ry + 1, 4, 4, '#EF4444');
      px(alb, rx + 5, ry + 1, 3, 4, '#FDE047');
      px(emi, rx + 5, ry + 1, 3, 4, '#FDE047');
    }
    return true;
  }

  // 'factory': festive golden-cyan floating spark burst across horizon sky above road
  if (!reducedMotion) {
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2 + t * 0.6;
      const rad = 10 + t * 38;
      const sx = Math.round(vehicleScreenX + 54 + Math.cos(ang) * rad);
      const sy = Math.round(curbY - 46 + Math.sin(ang) * rad * 0.55 - t * 14);
      const col = i % 2 === 0 ? '#FFE078' : '#67E8F9';
      px(alb, sx, sy, 3, 3, col);
      px(emi, sx, sy, 3, 3, col);
    }
  }
  return true;
}
