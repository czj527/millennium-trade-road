import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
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
