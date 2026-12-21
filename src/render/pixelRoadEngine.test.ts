import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AMBIENCES, spriteAmbienceTint } from './lighting';
import { CITY_LP, hitTestMap } from './mapCanvas';
import {
  DISPATCH_TOWER_LP,
  FACTORY_PLOT_LP,
  FLEET_DEPOT_LP,
  isReservedDistrictFootprint,
} from './mapDistricts';
import { computeAtmosphere, type AtlasManifest } from './pixelRoadEngine';

describe('computeAtmosphere', () => {
  it('produces valid sunlit, golden sunset, dusk, and starlit night profiles', () => {
    const day = computeAtmosphere(0.18);
    const golden = computeAtmosphere(0.49);
    const dusk = computeAtmosphere(0.66);
    const night = computeAtmosphere(0.88);

    expect(day.nightFactor).toBe(0);
    expect(day.sunsetFactor).toBeLessThan(0.15);
    expect(golden.sunsetFactor).toBeGreaterThan(0.9);
    expect(dusk.nightFactor).toBeGreaterThan(0.4);
    expect(night.nightFactor).toBe(1);

    for (const state of [day, golden, dusk, night]) {
      for (const rgb of [state.skyTop, state.skyMid, state.skyHor, state.sunColor]) {
        for (const ch of rgb) {
          expect(ch).toBeGreaterThanOrEqual(0);
          expect(ch).toBeLessThanOrEqual(1.1);
        }
      }
    }
  });
});

describe('Option A v2 pixel atlas manifest', () => {
  it('contains all 4 cities, workshop, 3 vehicle tiers, bridge rail, and live vehicle parts', () => {
    const raw = readFileSync(resolve(process.cwd(), 'public/assets/lab-a/manifest.json'), 'utf8');
    const manifest = JSON.parse(raw) as AtlasManifest;

    const requiredKeys = [
      'vehicles.trike',
      'vehicles.microvan',
      'vehicles.boxTruck',
      'road.alley1',
      'road.alley2',
      'road.night',
      'road.tidal',
      'road.glass',
      'road.factory',
      'trike.wheel.0',
      'trike.wheel.1',
      'trike.wheel.2',
      'trike.wheel.3',
      'trike.scarf.0',
      'trike.scarf.1',
      'cargo.fruit',
      'cargo.tech',
      'cargo.coffee',
      'env.roadStrip',
      'env.railing',
      'env.bridgeRail',
      'env.banyan',
      'env.palm',
      'env.planter',
      'env.vending',
      'env.signpost',
      'env.kiosk',
      'env.streetlamp',
      'env.lanterns.0',
      'env.lanterns.1',
      'env.boat',
      'env.hills',
      'env.farTowers',
      'env.farWheel',
    ];

    for (const key of requiredKeys) {
      const entry = manifest.entries[key];
      expect(entry, `missing atlas entry ${key}`).toBeDefined();
      expect(entry.w).toBeGreaterThan(0);
      expect(entry.h).toBeGreaterThan(0);
    }
  });
});

describe('Batch 3 bay map districts, hit-testing and night readability', () => {
  it('reserves footprints for districts, fleet depot, workshop, and dispatch center without blocking open hillsides', () => {
    expect(isReservedDistrictFootprint(FACTORY_PLOT_LP.x, FACTORY_PLOT_LP.y)).toBe(true);
    expect(isReservedDistrictFootprint(FLEET_DEPOT_LP.x, FLEET_DEPOT_LP.y)).toBe(true);
    expect(isReservedDistrictFootprint(DISPATCH_TOWER_LP.x, DISPATCH_TOWER_LP.y)).toBe(true);
    expect(isReservedDistrictFootprint(290, 275)).toBe(true); // Tidal container yard
    expect(isReservedDistrictFootprint(560, 80)).toBe(true); // Glass Bay R&D campus
    expect(isReservedDistrictFootprint(110, 40)).toBe(false); // Open northern highland forest
  });

  it('hit-tests all 4 cities and the West Valley Battery Workshop plot distinctly', () => {
    for (const id of ['alley', 'night', 'tidal', 'glass'] as const) {
      expect(hitTestMap(CITY_LP[id].x, CITY_LP[id].y)).toEqual({ kind: 'city', cityId: id });
    }
    expect(hitTestMap(FACTORY_PLOT_LP.x, FACTORY_PLOT_LP.y)).toEqual({ kind: 'factory' });
  });

  it('keeps night sprite ambience tint legible so buildings do not crush to dark mud', () => {
    const nightTint = spriteAmbienceTint(AMBIENCES.night);
    expect(nightTint.tintAlpha).toBeGreaterThan(0.2);
    expect(nightTint.tintAlpha).toBeLessThanOrEqual(0.4);
  });
});
