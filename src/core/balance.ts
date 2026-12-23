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
  factoryRawCapBoxTruck: 56,
  factoryFinishedCapBoxTruck: 56,
  factoryUnits: 6,
  factorySelfUnits: 8,
  factorySelfUnitsBoxTruck: 14,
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

/* ==================== Phase B: Stocks, Room & Reusable Rocket ==================== */

export const STOCK_IDS = ['bay-logistics', 'aero-dynamics'] as const;
export type StockId = (typeof STOCK_IDS)[number];

export interface StockDefinition {
  id: StockId;
  ticker: string;
  name: string;
  sector: string;
  summary: string;
  basePrice: number;
  minPrice: number;
  maxPrice: number;
  waveAmplitude: number;
  wavePeriodMs: number;
  wavePhase: number;
}

export const STOCKS: Record<StockId, StockDefinition> = {
  'bay-logistics': {
    id: 'bay-logistics',
    ticker: 'BYL',
    name: '海湾快运',
    sector: '公路航运',
    summary: '联动车队送达量、车型升级、线路饱和度与沿途货讯',
    basePrice: 100,
    minPrice: 50,
    maxPrice: 180,
    waveAmplitude: 0.03,
    wavePeriodMs: 240_000,
    wavePhase: 0.25,
  },
  'aero-dynamics': {
    id: 'aero-dynamics',
    ticker: 'ARD',
    name: '星穹动力',
    sector: '高端制造',
    summary: '联动工坊投产批次、火箭建造阶段与垂直回收发射里程碑',
    basePrice: 160,
    minPrice: 80,
    maxPrice: 320,
    waveAmplitude: 0.035,
    wavePeriodMs: 300_000,
    wavePhase: 1.4,
  },
};

export const ROOM_SLOTS = ['outfit', 'desk', 'wall', 'display', 'decor'] as const;
export type RoomSlot = (typeof ROOM_SLOTS)[number];

export type RoomItemUnlock =
  | { kind: 'factory' }
  | { kind: 'rocket-stage'; stage: RocketStage }
  | { kind: 'first-launch' };

export interface RoomItemDefinition {
  id: string;
  slot: RoomSlot;
  tier: 0 | 1 | 2 | 3;
  name: string;
  description: string;
  price: number;
  unlock?: RoomItemUnlock;
}

export const ROOM_SLOT_LABELS: Record<RoomSlot, string> = {
  outfit: '穿搭',
  desk: '工位',
  wall: '墙面',
  display: '展柜',
  decor: '陈设',
};

export const ROOM_ITEMS: readonly RoomItemDefinition[] = [
  // outfit
  { id: 'outfit-cap-work', slot: 'outfit', tier: 0, name: '蓝帽工装', description: '耐脏好干活的起步穿搭。', price: 0 },
  { id: 'outfit-blazer', slot: 'outfit', tier: 1, name: '轻商务西装', description: '见客户谈大单也体面。', price: 2_800 },
  { id: 'outfit-founder', slot: 'outfit', tier: 2, name: '湾区极客卫衣', description: '科技工坊主理人标配。', price: 14_000, unlock: { kind: 'factory' } },
  { id: 'outfit-flight', slot: 'outfit', tier: 3, name: '航天任务总监服', description: '亲手指挥可回收火箭点火。', price: 65_000, unlock: { kind: 'first-launch' } },
  // desk
  { id: 'desk-folding', slot: 'desk', tier: 0, name: '折叠露营桌', description: '凑合能记账发车。', price: 0 },
  { id: 'desk-dual', slot: 'desk', tier: 1, name: '双屏交易桌', description: '一边看路网，一边盯工坊。', price: 4_200 },
  { id: 'desk-walnut', slot: 'desk', tier: 2, name: '胡桃木指挥台', description: '沉稳宽敞的商业中枢。', price: 18_000 },
  { id: 'desk-holo', slot: 'desk', tier: 3, name: '航天测控光屏桌', description: '实时映照发射塔遥测参数。', price: 88_000, unlock: { kind: 'rocket-stage', stage: 'fueling' } },
  // wall
  { id: 'wall-plaster', slot: 'wall', tier: 0, name: '出租屋素墙', description: '简朴但挡风遮雨。', price: 0 },
  { id: 'wall-wood', slot: 'wall', tier: 1, name: '暖调木饰面', description: '像家一样的安心角落。', price: 3_600 },
  { id: 'wall-loft', slot: 'wall', tier: 2, name: '湾景红砖Loft', description: '挑高窗框正对跨海大桥。', price: 16_500 },
  { id: 'wall-suite', slot: 'wall', tier: 3, name: '全景行政套间', description: '远眺港湾与火箭发射塔架。', price: 78_000, unlock: { kind: 'rocket-stage', stage: 'pad' } },
  // display
  { id: 'display-box', slot: 'display', tier: 0, name: '搬家纸箱', description: '装满第一桶金的发货单。', price: 0 },
  { id: 'display-shelf', slot: 'display', tier: 1, name: '原木收纳架', description: '整齐摆放车辆微缩模型。', price: 3_000 },
  { id: 'display-cabinet', slot: 'display', tier: 2, name: '灯带玻璃陈列柜', description: '柔和灯光衬托里程碑奖杯。', price: 15_000 },
  { id: 'display-museum', slot: 'display', tier: 3, name: '帝国成就展柜', description: '完整陈列三轮到火箭的跃迁。', price: 72_000, unlock: { kind: 'first-launch' } },
  // decor
  { id: 'decor-cactus', slot: 'decor', tier: 0, name: '窗台小仙人掌', description: '忘浇水也能顽强陪伴。', price: 0 },
  { id: 'decor-monstera', slot: 'decor', tier: 1, name: '落地暖灯与龟背竹', description: '黄昏亮起一隅柔光。', price: 2_200 },
  { id: 'decor-espresso', slot: 'decor', tier: 2, name: '意式咖啡吧台', description: '摸鱼小憩的香气角落。', price: 12_000 },
  { id: 'decor-aquarium', slot: 'decor', tier: 3, name: '生态鱼缸与湾区挂画', description: '静谧又体面的个人会客厅。', price: 58_000 },
];

export const ROOM_DEFAULT_EQUIPPED: Record<RoomSlot, string> = {
  outfit: 'outfit-cap-work',
  desk: 'desk-folding',
  wall: 'wall-plaster',
  display: 'display-box',
  decor: 'decor-cactus',
};

export const ROCKET_STAGES = ['pad', 'vehicle', 'fueling'] as const;
export type RocketStage = (typeof ROCKET_STAGES)[number];

export interface RocketStageDefinition {
  id: RocketStage;
  name: string;
  description: string;
  cost: number;
  minDeliveries: number;
  minFactoryBatches: number;
  prereq: RocketStage | null;
}

export const ROCKET_STAGE_SPECS: Record<RocketStage, RocketStageDefinition> = {
  pad: {
    id: 'pad',
    name: '发射坪与塔架',
    description: '在玻璃湾东岸浇筑耐焰发射坪与钢桁架发射塔。',
    cost: 32_000,
    minDeliveries: 25,
    minFactoryBatches: 5,
    prereq: null,
  },
  vehicle: {
    id: 'vehicle',
    name: '箭体与复用引擎',
    description: '总装首枚垂直回收箭体与着陆支撑腿。',
    cost: 58_000,
    minDeliveries: 60,
    minFactoryBatches: 20,
    prereq: 'pad',
  },
  fueling: {
    id: 'fueling',
    name: '燃料加注与测控',
    description: '接通低温加注管线与海上回收测控链路。',
    cost: 48_000,
    minDeliveries: 90,
    minFactoryBatches: 35,
    prereq: 'vehicle',
  },
};

export const PHASE_B = {
  stockCapRatio: 0.2,
  stockFeeRate: 0.002,
  stockMaxHistoryLength: 24,
  stockNewsDurationMs: 120_000,
  stockNewsRampMs: 48_000,
  rocketCountdownMs: 3_000,
  rocketLaunchingMs: 8_000,
  rocketLandingMs: 6_000,
  rocketCooldownMs: 600_000,
  rocketFirstLaunchReward: 48_000,
  rocketRelaunchReward: 22_000,
  rocketRelaunchCost: 12_000,
  rocketSpeedBonusPerLaunch: 0.02,
  rocketMaxSpeedBonusLaunches: 5,
  roomOfflineBonusHoursPer5Items: 2,
} as const;
