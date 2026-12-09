import type { BeltDef, ClimateSeasonMatrix, WeatherDef, WeatherPack } from '../../../types/scenario';

export const seedBelts: BeltDef[] = [
  { id: 'belt_alpha', nameZh: '云溪果园带', nameEn: 'Yunxi Orchard Belt', defaultClimateZone: 'jiangnan' },
  { id: 'belt_beta', nameZh: '陶安工坊带', nameEn: 'Taoan Craft Belt', defaultClimateZone: 'north_plain' },
  { id: 'belt_gamma', nameZh: '茶岭茶山带', nameEn: 'Chaling Tea Belt', defaultClimateZone: 'south_coast' },
];

export const seedWeathers: WeatherDef[] = [
  {
    id: 'clear',
    nameZh: '晴好',
    mapOverlayStyle: 'clear',
    travelTimeMult: 1.0,
    provincialRoadRisk: 0,
    spoilageMult: 1.0,
    surgeCommodityIds: [],
    surgePriceMult: 1.0,
  },
  {
    id: 'storm',
    nameZh: '暴雨',
    mapOverlayStyle: 'storm',
    travelTimeMult: 1.4,
    provincialRoadRisk: 0.25,
    spoilageMult: 1.2,
    surgeCommodityIds: ['seed_fruit'],
    surgePriceMult: 1.35,
  },
];

const ZONES = ['south_coast', 'jiangnan', 'north_plain', 'northeast', 'southwest', 'northwest'] as const;

const SEASON_WEIGHTS: Record<string, Record<string, number>> = {
  spring: { clear: 0.85, storm: 0.15 },
  summer: { clear: 0.7, storm: 0.3 },
  autumn: { clear: 0.9, storm: 0.1 },
  winter: { clear: 0.95, storm: 0.05 },
};

export const seedClimateSeasonMatrix: ClimateSeasonMatrix[] = [];
for (const climateZone of ZONES) {
  for (const season of ['spring', 'summer', 'autumn', 'winter'] as const) {
    seedClimateSeasonMatrix.push({
      climateZone,
      season,
      weights: { ...SEASON_WEIGHTS[season] },
    });
  }
}

export const seedWeatherPack: WeatherPack = {
  defaultWeatherId: 'clear',
  weathers: seedWeathers,
  climateSeasonMatrix: seedClimateSeasonMatrix,
};
