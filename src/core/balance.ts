export const CITY_IDS = ['alley', 'tidal', 'glass', 'night'] as const;
export type CityId = (typeof CITY_IDS)[number];

export const GOOD_IDS = [
  'tea-base',
  'blind-boxes',
  'used-gpu',
  'reclaimed-cells',
  'data-cables',
  'night-snacks',
  'portable-power',
  'compute-chips',
] as const;
export type GoodId = (typeof GOOD_IDS)[number];

export interface CityCoords {
  x: number;
  y: number;
}

export interface CityDefinition {
  id: CityId;
  name: string;
  district: string;
  tag: string;
  coords: CityCoords;
  sceneVariant: 0 | 1;
  supplyFactor: number;
  demandFactor: number;
}

export type RoadKind = 'highway' | 'bridge' | 'coastal';

export interface RoadLink {
  from: CityId;
  to: CityId;
  distanceFactor: number;
  kind: RoadKind;
  label: string;
}

export interface GoodDefinition {
  id: GoodId;
  name: string;
  category: string;
  basePrice: number;
  origin: CityId;
  destinations: CityId[];
}

export const CITIES: Record<CityId, CityDefinition> = {
  alley: {
    id: 'alley',
    name: '巷口批发城',
    district: '东街货场',
    tag: '源头批发',
    coords: { x: 16, y: 66 },
    sceneVariant: 0,
    supplyFactor: 0.84,
    demandFactor: 1.04,
  },
  tidal: {
    id: 'tidal',
    name: '潮汐港',
    district: '旧码头仓区',
    tag: '深水码头',
    coords: { x: 56, y: 74 },
    sceneVariant: 1,
    supplyFactor: 0.88,
    demandFactor: 1.18,
  },
  glass: {
    id: 'glass',
    name: '玻璃湾',
    district: '新桥电子城',
    tag: '科技新区',
    coords: { x: 84, y: 38 },
    sceneVariant: 1,
    supplyFactor: 0.98,
    demandFactor: 1.42,
  },
  night: {
    id: 'night',
    name: '新桥夜市',
    district: '雨棚街市',
    tag: '夜宵潮玩',
    coords: { x: 40, y: 34 },
    sceneVariant: 0,
    supplyFactor: 1.02,
    demandFactor: 1.38,
  },
};

export const ROAD_LINKS: readonly RoadLink[] = [
  { from: 'alley', to: 'night', distanceFactor: 0.78, kind: 'highway', label: '城北快速路' },
  { from: 'alley', to: 'tidal', distanceFactor: 0.88, kind: 'coastal', label: '滨海货运道' },
  { from: 'night', to: 'tidal', distanceFactor: 0.86, kind: 'highway', label: '中环高架' },
  { from: 'night', to: 'glass', distanceFactor: 1.15, kind: 'bridge', label: '新桥跨海主线' },
  { from: 'tidal', to: 'glass', distanceFactor: 1.24, kind: 'bridge', label: '海湾跨海大桥' },
  { from: 'alley', to: 'glass', distanceFactor: 1.38, kind: 'bridge', label: '全线跨海高速' },
];

export function getRoadLink(from: CityId, to: CityId): RoadLink {
  if (from === to) {
    return { from, to, distanceFactor: 1, kind: 'highway', label: '同城短驳' };
  }
  const link = ROAD_LINKS.find(
    (entry) => (entry.from === from && entry.to === to) || (entry.from === to && entry.to === from),
  );
  if (!link) {
    throw new Error(`Missing road link between ${from} and ${to}`);
  }
  return {
    from,
    to,
    distanceFactor: link.distanceFactor,
    kind: link.kind,
    label: link.label,
  };
}

export const GOODS: Record<GoodId, GoodDefinition> = {
  'tea-base': {
    id: 'tea-base',
    name: '茶饮原料',
    category: '餐饮原料',
    basePrice: 86,
    origin: 'alley',
    destinations: ['tidal', 'night'],
  },
  'blind-boxes': {
    id: 'blind-boxes',
    name: '潮玩盲盒',
    category: '潮流消费',
    basePrice: 124,
    origin: 'night',
    destinations: ['tidal', 'glass'],
  },
  'used-gpu': {
    id: 'used-gpu',
    name: '二手显卡',
    category: '数码回收',
    basePrice: 248,
    origin: 'glass',
    destinations: ['night', 'alley'],
  },
  'reclaimed-cells': {
    id: 'reclaimed-cells',
    name: '回收电芯',
    category: '工业原料',
    basePrice: 142,
    origin: 'tidal',
    destinations: ['glass', 'alley'],
  },
  'data-cables': {
    id: 'data-cables',
    name: '短距数据线',
    category: '数码配件',
    basePrice: 64,
    origin: 'alley',
    destinations: ['glass', 'night'],
  },
  'night-snacks': {
    id: 'night-snacks',
    name: '夜班补给包',
    category: '便利消费',
    basePrice: 52,
    origin: 'night',
    destinations: ['tidal', 'alley'],
  },
  'portable-power': {
    id: 'portable-power',
    name: '便携电源',
    category: '加工成品',
    basePrice: 296,
    origin: 'tidal',
    destinations: ['glass', 'night'],
  },
  'compute-chips': {
    id: 'compute-chips',
    name: '算力模组',
    category: '精密电子',
    basePrice: 332,
    origin: 'glass',
    destinations: ['tidal', 'alley'],
  },
};

export interface VehicleDefinition {
  id: 'trike' | 'microvan' | 'box-truck';
  name: string;
  capacity: number;
  cycleMs: number;
  price: number;
}

export const VEHICLES: readonly VehicleDefinition[] = [
  { id: 'trike', name: '电三轮', capacity: 10, cycleMs: 42_000, price: 0 },
  { id: 'microvan', name: '微面', capacity: 16, cycleMs: 36_000, price: 9_600 },
  { id: 'box-truck', name: '厢式货车', capacity: 26, cycleMs: 32_000, price: 46_000 },
];

export const FACTORY_CITY: CityId = 'alley';
export const FACTORY_RAW_GOOD: GoodId = 'reclaimed-cells';
export const FACTORY_FINISHED_GOOD: GoodId = 'portable-power';

export const PHASE_A = {
  initialCash: 3_200,
  factoryCost: 24_000,
  factoryCycleMs: 60_000,
  factoryInputCost: 196,
  factoryAssemblyFeePerUnit: 32,
  factoryRawCap: 32,
  factoryFinishedCap: 32,
  factoryUnits: 6,
  factorySelfUnits: 8,
  factorySelfFallbackRate: 0.75,
  reserve: 400,
  operatingCostRate: 0.08,
  saturationFloor: 0.62,
  saturationDecayPerDelivery: 0.16,
  saturationRecoveryPerMinute: 0.062,
  offlineEfficiency: 0.75,
  maxOfflineMs: 12 * 60 * 60 * 1_000,
  marketWaveAmplitude: 0.12,
  marketWavePeriodMs: 180_000,
  marketTickMs: 12_000,
  eventIntervalMs: 95_000,
  eventLifetimeMs: 60_000,
  eventAcceptedLifetimeMs: 150_000,
  commissionBonusRate: 0.34,
  commissionFlatPerCap: 22,
  shuttleUnlockDeliveries: 4,
  shuttleUnlockNet: 1_800,
  shuttleCost: 600,
  loopUnlockNet: 18_000,
  loopUnlockDeliveriesWithVan: 30,
  loopCost: 4_200,
  smartUnlockNet: 92_000,
  smartUnlockNetWithFactory: 76_000,
  smartCost: 12_000,
  arrivingDurationMs: 1_600,
} as const;

export const formatMoney = (value: number): string =>
  `¥${Math.max(0, Math.round(value)).toLocaleString('zh-CN')}`;
