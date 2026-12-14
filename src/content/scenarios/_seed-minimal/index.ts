import type { ScenarioPack } from '../../../types/scenario';
import { seedCameos } from './cameos';
import { seedCommodities, seedRouteStrategies, seedVehicles } from './commodities';
import { seedEraTimeline } from './eraTimeline';
import { seedEvents } from './events';
import { seedLifeTracks } from './lifeTracks';
import { seedNpcs } from './npcs';
import { seedPhoneFeed } from './phoneFeed';
import { seedTownsGeo, seedTownsLore } from './towns';
import { seedBelts, seedWeatherPack } from './weather';

/** Phase 0A 最小可运行种子包：6 城 / 3 商品 / 2 载具 / 单幕 2000–2005 */
export const seedMinimalPack: ScenarioPack = {
  id: '_seed-minimal',
  version: '0.1.0',
  titleZh: '千禧之梦（暂定） · 最小种子包',
  titleEn: 'Millennium Dream (Provisional) · Minimal Seed',
  belts: seedBelts,
  validIconSvgIds: [
    'seed_fruit_icon',
    'seed_craft_icon',
    'seed_tea_icon',
    'veh_pack_icon',
    'veh_van_icon',
    'icon_portrait_mentor',
    'icon_portrait_guest',
  ],
  economy: {
    currencySymbol: '¥',
    startingCash: 600,
    startingVehicleId: 'veh_pack',
    defaultStartTownId: 1001,
    initialRevealRadiusKm: 120,
    initialMinRevealedCount: 3,
    sellSpreadRatio: 0.9,
    productionBeltMult: 0.72,
    demandBeltMult: 1.45,
    specialtyPriceMult: 1.12,
    baseStockByTier: { 1: 60, 2: 42, 3: 26 },
    maxInvolutionPenalty: 0.55,
    heatDecayPerMonth: 0.3,
    minPriceRatio: 0.5,
    maxPriceRatio: 2.2,
    friendLoanTriggerCash: 40,
    friendLoanAmount: 150,
    travelHoursPerDay: 10,
    minTripDays: 5,
    maxTripDays: 16,
    hotSeasonId: 'summer',
    hotSeasonPerishableMult: 1.6,
    newYearMonths: [2],
    trustThresholds: { acquaintance: 20, trusted: 45, sworn: 75 },
    ownedHousingFareMult: 0.9,
  },
  eraTimeline: seedEraTimeline,
  townsGeo: seedTownsGeo,
  townsLore: seedTownsLore,
  commodities: seedCommodities,
  vehicles: seedVehicles,
  routeStrategies: seedRouteStrategies,
  weather: seedWeatherPack,
  npcs: seedNpcs,
  cameos: seedCameos,
  events: seedEvents,
  phoneFeed: seedPhoneFeed,
  lifeTracks: seedLifeTracks,
};
