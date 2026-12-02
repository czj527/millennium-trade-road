# ARCH-001｜《千禧淘金路》数据驱动框架与内容填充规范｜v1.0（留档基线）

> **定位**：与 [GDD-001-千禧淘金路核心设计案.md](../design/GDD-001-千禧淘金路核心设计案.md) 配套的**工程框架与内容契约规范**。  
> **核心思想**：**先搭一套与具体朝代/国家/人物零硬编码耦合的“空架子 + 校验门禁”**，把 8 类游戏内容全部抽象成严格的 TypeScript Schema 槽位；后续无论是填充第一幕（2000–2005）、扩充后三幕（2006–2020），还是做美/欧地区 DLC，都只需要按契约往槽位里填数据并跑过自动化门禁即可，无需反复动摇引擎底座。

---

## 一、总体架构：引擎框架与剧本内容包硬解耦

```mermaid
flowchart TB
    subgraph Content["内容层 · ScenarioPack（纯数据与配置，可横向扩展地区/时代）"]
        S1["1. 时代与基建轴\neraTimeline"]
        S2["2. 地理与风物考据\ntowns + town-lore"]
        S3["3. 商品生命周期表\ncommodities"]
        S4["4. 载具与吞吐层级\nvehicles"]
        S5["5. 气候与天气规则\nweather"]
        S6["6. 主要NPC命运图谱\nnpcs"]
        S7["7. 群像/事件/手机流\ncameos + events + phone"]
        S8["8. 可选人生支线\nlifeTracks"]
    end

    subgraph Gate["构建与测试门禁（Vitest + Python）"]
        Linter["Content Linter\n引用完整性 · 数值边界 · 分支可达性"]
        Bot["Headless Bot\n经济曲线与节奏压测"]
    end

    subgraph Engine["无头纯 TS 仿真引擎 · src/engine/（零 DOM / React / 剧本硬编码）"]
        Facade["GameEngine 命令分发门面"]
        Sub1["calendar + weather"]
        Sub2["market + travel"]
        Sub3["npcContacts + eventDsl"]
        Sub4["life + chronicle + storage"]
        Facade --> Sub1
        Facade --> Sub2
        Facade --> Sub3
        Facade --> Sub4
    end

    subgraph Presentation["表现层 · src/ui + src/map + src/audio"]
        Map["MapLibre 舆图主舞台\n语义缩放 · 基建生长 · 3-7s动态航线"]
        Phone["随身手机壳\n随时代换肤：BP机→彩屏→智能机"]
        Panels["商贸手账 + 可选小家面板 + 五年回放"]
        Audio["WebAudio 轻量音效与微动效"]
    end

    Content --> Gate
    Content --> Engine
    Engine --> Presentation
```

### 四条不可突破的框架铁律
1. **引擎零剧本硬编码**：`src/engine/` 严禁出现 `'qiang'`、`'yiwu_sundries'`、`2001`、`'CN'` 或 `Cny` 专属分支——所有规则由注入的 `ScenarioPack` 驱动。
2. **所有条件与后果走统一 DSL**：事件、NPC 命运分叉、手机消息触发、人情牌技能全部用统一的声明式 `ConditionSpec` / `EffectSpec` 表达，杜绝 Agent 往引擎里堆 `if-else`。
3. **可选支线零入侵**：`lifeTracks`（买房/买车/成家/生子）作为独立插件态挂载在 `state.life`，未激活时对核心商贸主循环产生 0 干扰、0 弹窗。
4. **内容入库必过 Content Linter**：任何由人或 Agent 填充的新增商品、城镇风物、NPC 分支、事件或短信，必须通过自动校验器才能合并。

---

## 二、推荐目录拓扑（兼容原仓库 `AGENTS.md`）

```text
src/
├── types/
│   ├── dsl.ts                  # 统一 ConditionSpec / EffectSpec / StoryFlag 契约
│   ├── scenario.ts             # ScenarioPack 总契约与 8 大槽位接口
│   └── state.ts                # 引擎运行态 GameState 与 EngineEvent 通道
├── engine/                     # 纯无头仿真（严禁引入 React / DOM / MapLibre）
│   ├── index.ts                # GameEngine 门面（命令分发 + 细粒度事件派发）
│   ├── dslRunner.ts            # 统一条件评估与效果执行器
│   ├── calendar.ts             # 压缩历法、四季与年代推进
│   ├── weather.ts              # 气候带天气演进与商机/风险计算
│   ├── market.ts               # 双层商品定价、时代生命周期、生鲜损耗、内卷压缩
│   ├── travel.ts               # 三层吞吐量分流、基建提速、路线策略与途经节点
│   ├── npcContacts.ts          # 隐性交情、命运分叉求值、人情牌冷却、手机消息调度
│   ├── life.ts                 # 完全可选人生支线（买房按揭/私家车/伴侣家庭）
│   ├── chronicle.ts            # 五年纪事（按人情知晓度分级）与二十年终局生成器
│   ├── storage.ts              # SAVE_VERSION=4 序列化与降级兜底
│   └── botRunner.ts            # 无头启发式模拟玩家（经济曲线验证专用）
├── content/
│   ├── registry.ts             # 剧本注册表（加载与校验 ScenarioPack）
│   └── scenarios/
│       ├── _seed-minimal/      # ★ Step 0 最小可运行空壳种子包（验框架用）
│       └── cn-2000/            # 本体：《千禧淘金路 · 中国篇 2000–2020》
│           ├── index.ts        # 组装导出 ScenarioPack
│           ├── eraTimeline.ts  # 槽位 1：四幕边界、基建生长线、手机换代节点
│           ├── commodities.ts  # 槽位 3：经济大类与时代生命周期
│           ├── vehicles.ts     # 槽位 4：载具阶跃与三层吞吐量门槛
│           ├── weather.ts      # 槽位 5：气候带季节天气表
│           ├── npcs.ts         # 槽位 6：主要 NPC 隐性命运图谱与人情牌
│           ├── cameos.ts       # 槽位 7a：次要时代群像档案（阿凯/贴膜小哥等）
│           ├── events.ts       # 槽位 7b：按时代分池的商旅/天气/人文事件
│           ├── phoneFeed.ts    # 槽位 7c：新闻头条、过年拜年短信、日常与朋友圈模板
│           └── lifeTracks.ts   # 槽位 8：可选房产/私家车/伴侣家庭配置
├── audio/                      # WebAudio 轻量 SFX + BGM 管理器
├── map/                        # MapLibre 舆图渲染（语义缩放、天气层、动态航线）
└── ui/                         # 现代手账面板、随身手机壳组件、五年纪事回放器
public/data/
├── cn-2000/
│   ├── towns-geo.json          # 槽位 2a：2,030 城几何/行政/气候带索引（编译产物）
│   └── towns-lore.json         # 槽位 2b：2,030 城真实地标特产名与风物志（Agent 分省考据填充）
scripts/
├── build_world_data.py         # 地理几何编译脚本
├── build_town_lore.py          # 槽位 2b 风物考据合入与质量校验脚本
└── lint_content.ts             # 自动化内容门禁（Content Linter）
```

---

## 三、统一条件与效果 DSL（防引擎硬编码的核心胶水）

所有事件、NPC 命运分支、手机消息触发、人情牌技能全部复用这套轻量 DSL：

```ts
// src/types/dsl.ts
export type SeasonId = 'spring' | 'summer' | 'autumn' | 'winter';
export type TrustTier = 'stranger' | 'acquaintance' | 'trusted' | 'sworn'; // 隐藏交情四档，UI 绝不直出分数

export interface ConditionSpec {
  yearMin?: number;
  yearMax?: number;
  months?: number[];                 // 如 [1, 2] 触发春节档
  seasons?: SeasonId[];
  townTiers?: (1 | 2 | 3)[];
  belts?: string[];
  weatherIds?: string[];
  minVehicleRank?: number;
  minNetWorth?: number;
  hasCargoTrait?: 'perishable' | 'fragile' | 'durable';
  requiredFlags?: string[];          // 跨十年伏笔回收，如 ['met_akai_2002', 'helped_qiang_2008']
  excludedFlags?: string[];
  minNpcTrust?: Record<string, TrustTier>;
  lifeTrackActive?: ('housing' | 'car' | 'partner' | 'child')[];
}

export type EffectSpec =
  | { type: 'cash'; delta: number }
  | { type: 'cargo'; commodityId: string; qtyDelta: number }
  | { type: 'freshness'; delta: number }                // 生鲜损耗或保鲜修复
  | { type: 'delayDays'; days: number }                 // 天气/路阻耽搁工期
  | { type: 'setFlag'; flag: string; value?: boolean }  // 写入隐性命运/彩蛋标记
  | { type: 'npcTrust'; npcId: string; delta: number }  // 后台隐性增减交情
  | { type: 'heat'; commodityId?: string; delta: number }
  | { type: 'revealTowns'; count: number; scope?: 'nearby' | 'belt' | 'hub' }
  | { type: 'pushPhoneMsg'; templateId: string }        // 往随身手机投递一条消息
  | { type: 'recordChronicle'; tag: string; textZh: string; textEn?: string }
  | { type: 'grantFriendLoan'; npcId: string; amount: number }; // 老友无息江湖救急
```

---

## 四、8 大内容槽位的标准填充契约（Content Schemas）

### 槽位 1：剧本元数据、四幕与基建/手机演进轴（`eraTimeline.ts`）
定义整个 20 年如何分段、地图基建如何逐年提速、随身手机如何换代：

```ts
export type PhoneDeviceEra =
  | 'pager_bw'          // 2000-2003：BP机/黑白点阵短信
  | 'color_sms_qq'      // 2004-2009：彩屏短信 + 早期QQ群/空间留言
  | 'smartphone_wechat' // 2010-2015：触屏智能机 + 微信/朋友圈
  | 'fullscreen_radar'; // 2016-2020：全面屏 + 热搜风口雷达

export interface EraActDef {
  id: string;                       // 如 'act1_2000_2005'
  startYear: number;
  endYear: number;
  titleZh: string;
  uiThemeToken: string;             // 触发手账纸张/单据样式切换
  phoneDevice: PhoneDeviceEra;
  macroHeadlineZh: string[];        // 用于《五年纪事》国家经济脉搏左栏
  summaryReviewPromptZh: string;    // 本幕末尾回放导语
}

export interface InfraMilestoneDef {
  year: number;
  id: string;
  labelZh: string;                  // 如 "2008 国家高速主干网合龙"
  affectedBelts?: string[];         // 空表示全国生效
  travelTimeMult: number;           // 如 0.82（通行提速 18%）
  fareMult: number;                 // 如 0.90
  mapVisualLayer: 'national_road' | 'expressway' | 'highspeed_rail' | 'air_hub';
}
```
- **填充要点**：只要填好 `InfraMilestoneDef[]`，引擎自动随年份降低路程耗时、地图渲染层自动逐年点亮高速与高铁干线，完全不需要在代码里写死年份判断。

---

### 槽位 2：真实地理索引与双层风物考据槽（`towns-geo.json` + `towns-lore.json`）
将几何数据与人文风物彻底解耦，方便 Agent 按省份分批考据填充：

```ts
// public/data/cn-2000/towns-lore.json 中的单城条目
export interface TownLoreRecord {
  townId: number;                   // 与 towns-geo.json 严格一一对应
  climateZone: 'south_coast' | 'jiangnan' | 'north_plain' | 'northeast' | 'southwest' | 'northwest';
  specialtyCommodityId: string;     // 映射到槽位 3 的核心经济大类 ID
  localSpecialtyNameZh: string;     // 真实地标特产显示名，如 "安溪铁观音" / "赣南脐橙" / "天门成衣"
  localSpecialtyNameEn?: string;
  loreBlurbZh: string;              // 25~45 字地道风物志（进入城镇或途经气泡展示）
  eraTags?: string[];               // 如 ['yiwu_wholesale', 'textile_hub']，供事件精准匹配
  confidence: 'verified' | 'belt_fallback'; // 标明是人工/考据确认还是产业带回退，方便追踪补全进度
}
```
- **Agent 分省填充工作流**：
  - 每次给子代理派单只负责 **1~2 个省**（约 60~100 座县市），输入该省 `towns-geo` 列表 + 允许的 `specialtyCommodityId` 白名单；
  - 子代理输出标准 JSON 补丁，由 `scripts/build_town_lore.py` 合入并做字段长度、白名单合法性、0 空值校验。

---

### 槽位 3：商品大类与时代生命周期槽（`commodities.ts`）

```ts
export type CargoTrait = 'perishable' | 'fragile' | 'durable';

export interface CommodityArchetypeDef {
  id: string;                       // 核心经济大类 ID（全剧本约 20~28 个）
  tier: 1 | 2 | 3 | 4;
  basePrice: number;
  weightKg: number;
  trait: CargoTrait;
  spoilagePer10Days?: number;       // 仅 perishable 必填，如 0.08（夏季自动 ×1.5）
  fragileBreakRisk?: number;        // 仅 fragile 必填，省道/抢跑时生效
  productionBelts: string[];
  demandBelts: string[];
  seasonalBias?: Partial<Record<SeasonId, number>>; // 如 { winter: +0.18 }
  involutionRate: number;           // 0..1 易内卷程度
  lifecycle: {
    introYear: number;              // 上市年份（如初代 MP3 为 2002）
    peakYears: [number, number];    // 黄金风口期
    sunsetYear?: number;            // 过时起跌年份（如 VCD/小灵通为 2007）
    sunsetAnnualDecay?: number;     // 如 0.15/年
    floorMult?: number;             // 最低残值倍率，如 0.35
  };
  iconSvgId: string;                // 强制引用统一矢量图标库 ID，禁止 Emoji
  nameZh: string;
  nameEn: string;
  tipZh: string;
}
```

---

### 槽位 4：载具与三层物流升维槽（`vehicles.ts`）

```ts
export interface VehicleDef {
  rank: number;
  id: string;
  unlockYear: number;               // 年代限制，如 2000 徒步/单车、2004 五菱、2008 轻卡、2015 班列
  cost: number;
  capacityKg: number;
  maxRangeKm: number;
  speedKmh: number;
  fixedDispatchCost: number;        // 单次发车固定成本（自然推动后期转向高吞吐 T2/T1 城市）
  farePerKm: number;
  monthlyUpkeep: number;            // 货币回收口：月度油保维护
  maxCommodityTier: 1 | 2 | 3 | 4;
  bulkAccessLevel: 1 | 2 | 3;       // 1=县镇散货 2=地级市整批 3=枢纽大宗集装箱
  iconSvgId: string;
  nameZh: string;
  descZh: string;
}
```

---

### 槽位 5：气候带四季天气规则槽（`weather.ts`）

```ts
export interface WeatherDef {
  id: string;                       // 如 'typhoon' | 'blizzard' | 'heatwave' | 'plum_rain' | 'sandstorm' | 'clear'
  nameZh: string;
  mapOverlayStyle: 'clear' | 'rain' | 'snow' | 'storm' | 'sand' | 'heat';
  travelTimeMult: number;           // 恶劣天气延误，如 1.40
  provincialRoadRisk: number;       // 省道事故/封路概率加成
  spoilageMult: number;             // 如高温 1.5
  surgeCommodityIds: string[];      // 天气商机：受灾城这些货瞬间紧缺涨价
  surgePriceMult: number;           // 如 1.32
}

export interface ClimateSeasonMatrix {
  climateZone: TownLoreRecord['climateZone'];
  season: SeasonId;
  weights: Record<string, number>;  // weatherId -> 权重
}
```

---

### 槽位 6：主要 NPC 隐性命运图谱与人情牌槽（`npcs.ts`）

```ts
export interface NpcFavorSkillDef {
  id: string;
  nameZh: string;                   // 如 "问底摸货" / "熟路避堵" / "精装保鲜"
  descZh: string;
  minTrustTier: TrustTier;          // 后台隐性满足后在手机通讯录里自动亮起
  cooldownDays: number;
  effect:
    | { kind: 'reveal_nearby'; count: number }
    | { kind: 'bypass_weather_trip' }
    | { kind: 'protect_cargo_trip'; reductionPct: number }
    | { kind: 'preview_next_news' }
    | { kind: 'cool_heat'; amount: number };
}

export interface NpcArcNodeDef {
  id: string;                       // 如 'qiang_2008_ecommerce_shock'
  condition: ConditionSpec;         // 年份窗口 + 前置 flags + 隐性信赖档位
  dialogueZh: string;
  choices: Array<{
    labelZh: string;
    replyZh: string;
    effects: EffectSpec[];          // 必须包含明确取舍与写入后续命运分支的 setFlag
  }>;
}

export interface MajorNpcDef {
  id: string;                       // 如 'qiang' | 'chen' | 'su' | 'lin' | 'zhou' | 'ayong' | 'shen'
  introYear: number;                // 2000=初代领路人，2006/2011/2016=每五年时代新人
  homeBelt: string;
  archetypeLabelZh: string;         // 代表人群标签
  portraitByEra: Record<string, string>; // eraActId -> 岁月变化头像路径
  favorSkill: NpcFavorSkillDef;
  arcNodes: NpcArcNodeDef[];
  // 按「五年幕次 + 隐性交情档位 + 可选命运分支Flag」自动匹配《五年纪事》揭晓文本
  chronicleByAct: Array<{
    actId: string;
    requiredFlag?: string;          // 匹配特定命运分支，无则作默认线
    byTrustTier: Record<TrustTier, string>;
  }>;
}
```
- **为什么这套设计极爽？**
  - 填剧本的人只要往 `arcNodes` 里写清楚触发年份与 `setFlag`，再把 `chronicleByAct` 里 4 档交情文案填满；
  - 引擎完全自动实现“隐藏交情推进 → 关键年份分叉 → 除夕发短信 → 五年纪事按交情深浅揭晓近况”，**零 UI 数值剧透，零手写特例代码**！

---

### 槽位 7：次要时代群像、随机事件与手机消息流（`cameos.ts` / `events.ts` / `phoneFeed.ts`）

```ts
// 7a. 次要时代群像（轻量化、高梗密度、支持跨十年重逢）
export interface CameoCharacterDef {
  id: string;                       // 如 'cameo_akai_y2k'（杀马特黄毛阿凯）
  nameZh: string;
  activeYears: [number, number];
  avatarSvgOrPath: string;
  catchphrasesZh: string[];         // 时代梗口头禅，如 "踩踩空间" / "886"
}

// 7b. 统一事件槽（商旅、天气、次要群像、春节档全部共用一套 schema）
export interface GameEventDef {
  id: string;
  category: 'road' | 'market' | 'weather' | 'cameo' | 'spring_festival';
  speakerId?: string;               // 可指向 MajorNpc 或 CameoCharacter
  repeatable?: boolean;
  weight: number;
  condition: ConditionSpec;
  titleZh: string;
  bodyZh: string;
  choices: Array<{
    labelZh: string;
    costHintZh?: string;            // 清晰提示代价，杜绝盲赌
    riskOutcome?: {                 // 可选真风险博弈（Content Linter 会强制校验输了真亏！）
      winChance: number;
      winTextZh: string;
      winEffects: EffectSpec[];
      loseTextZh: string;
      loseEffects: EffectSpec[];
    };
    safeTextZh?: string;
    safeEffects?: EffectSpec[];
  }>;
}

// 7c. 随身手机收件箱消息模板（新闻、除夕拜年、老友碎碎念、朋友圈/空间留言）
export interface PhoneMessageTemplateDef {
  id: string;
  channel: 'news' | 'new_year' | 'friend_dm' | 'social_feed' | 'urgent_contract';
  senderId: string;                 // 'system_press' | npcId | cameoId
  condition: ConditionSpec;
  titleZh?: string;
  bodyZh: string;                   // 支持 {playerName} {homeTown} {year} 模板变量
  marketShock?: {                   // 仅 news 通道可用：触发市场暴涨/暴跌风口
    commodityId: string;
    belt?: string;
    priceMult: number;
    durationDays: number;
  };
}
```

---

### 槽位 8：完全可选的人生支线槽（`lifeTracks.ts`）

```ts
export interface HousingOptionDef {
  id: string;                       // 如 'county_walkup_2000' / 'metro_apt_2010'
  scope: 'hometown' | 'tier2' | 'tier1';
  basePrice2000: number;
  priceIndexByYear: Record<number, number>; // 真实时代房价倍数曲线（线性插值）
  downPaymentRatio: number;         // 如 0.30（支持全款或按揭）
  mortgageAnnualRate: number;
  mortgageMonths: number;
  nameZh: string;
  blurbZh: string;
}

export interface LifeTracksPack {
  housingOptions: HousingOptionDef[];
  personalCars: Array<{ id: string; unlockYear: number; price: number; nameZh: string; blurbZh: string }>;
  companionEncounters: GameEventDef[];      // 均内置“礼貌婉拒并永久关闭感情线”选项
  familyMilestoneLetters: PhoneMessageTemplateDef[]; // 仅在主动开启家庭后按孩子年龄触发家书
}
```

---

## 五、自动化内容门禁（Content Linter 10 条规则）

在 `scripts/lint_content.ts` + `tests/content.test.ts` 中固化以下自动检查，以后不管是你手填还是让多个 Agent 并行批量写内容，跑一条 `pnpm test` 就能把低级错误全拦截在门外：

1. **ID 闭环引用检查**：事件、手机消息、风物库、天气商机引用的所有 `commodityId / npcId / cameoId / belt / iconSvgId` 必须真实存在，0 悬空引用。
2. **文案与数值脱节检查**：禁止在台词里硬写会漂移的配置数值，须优先使用模板变量（如 `{vehicle.capacityKg}`）；静态扫描检测异常占位符。
3. **禁止“输了反赚”的穿帮赌博事件**：凡带 `riskOutcome` 的选项，自动计算 `loseEffects` 的净现金+货物价值变动，强制校验失败必须产生真实代价（亏钱、掉货、降鲜度或延误工期）。
4. **生命周期合法性**：校验 `introYear <= peakYears[0] <= peakYears[1] < sunsetYear`，且第一幕（2000–2005）必有足够覆盖 T1–T2 的上架商品。
5. **五年纪事无空洞**：每个主要 NPC 在其登场后的每一幕，必须完整填齐 `stranger / acquaintance / trusted / sworn` 四档回放文案，防止总结页开天窗。
6. **可选支线零强制校验**：校验所有 `companionEncounters` 必含永久婉拒分支；无头 Bot **完全不触碰 `lifeTracks`** 跑满 20 年必须 100% 正常抵达 2020 终局。
7. **2,030 城风物完整性**：`towns-lore.json` 与 `towns-geo.json` ID 100% 匹配，`loreBlurbZh` 字数严格落在 15–60 字，禁止空字符串与重复占位垃圾文本。
8. **零原生 Emoji 门禁**：扫描核心 UI 与内容图标字段，杜绝 `🥾🚲🚐📦` 等系统 Emoji 混入。
9. **全图零同城套利 + 迷雾零泄价**：沿用并扩展原仓 40,600 组经济硬不变量测试。
10. **无头 Bot 动态经济曲线门禁**：第一幕（2000–2005）跑 100 局模拟，校验正常玩家节奏落在健康成长带（无 1 年暴富通胀、无卡死破产墙）。

---

## 六、“先搭空架子，再填血肉”的四步施工路线

严格遵循你的工程直觉——**先验框架，绝不一上来就写几万字文案和 2,030 城数据**：

| 阶段 | 目标与产出 | 验证通过标准（Done） |
| :--- | :--- | :--- |
| **Phase 0**<br>搭最小可运行空框架 | 1. 建好 `src/types/{dsl,scenario,state}.ts` 契约与 `src/engine/` 8 个纯模块骨架；<br>2. 建 `_seed-minimal` 最小种子包（仅 3 商品 + 2 载具 + 1 领路人 + 2 条手机消息 + 1 种恶天气 + 1 份五年回放）；<br>3. 接通 `Content Linter`、新版极简手账/黑白手机 UI 壳、地图 3–7s 动态航线、WebAudio 基础音效。 | 用极简种子包能在浏览器跑通 **2000→2005 全流程（含天气、呼叫人情牌、收除夕短信、看五年纪事）**，且 `pnpm test` + `Content Linter` 全绿！ |
| **Phase 1**<br>批量填充第一幕（2000–2005）血肉 | 框架不动，只往 `cn-2000/` 与 `towns-lore.json` 填内容（可多 Agent 并行）：<br>• 填满第一幕 10 商品 + 4 载具 + 四季天气表；<br>• 分省考据 T1/T2 + Top 300 县真实风物；<br>• 填初代 3 位 NPC 命运线、3~4 位千禧次要梗角色（阿凯等）、15+ 事件与手机消息流；<br>• 填第一幕可选买房/代步车支线。 | `Content Linter` 10 条全绿 + 无头 Bot 100 局跑出丝滑 5 年经济曲线。 |
| **Phase 2**<br>Demo 质感打磨与盲测发布 | 替换全套定制 SVG 图标、精调 2000–2005 报刊/黑白手机视觉与音效手感、完成独立验收与人类 30 分钟盲测。 | 产出可上架的 **Steam 免费 Demo + Web 试玩版**！ |
| **Phase 3**<br>按同一契约扩充 2006–2020 后三幕（及未来 DLC） | 引擎零大改，按 8 大槽位依次追加第二~四幕商品、基建生长节点、林婉清/周明哲/阿勇/沈工、手机换代皮肤与 2020 双轨终局长卷。 | 完整版《千禧淘金路》达成上架条件。 |

---

- **状态**：`v1.0 已留档（供 Phase 0 骨架搭建直接执行）`｜日期：2026-12-02
