# BRIEF｜TASK-20261209-02 · Phase 0A 纯无头引擎骨架、DSL 与种子包

- **分配分支**：`feat/phase0a-engine-seed`（已从 `dev` 切出并预置冻结契约 `src/types/*.ts`；**严禁切换/合入 `dev` 或 `main`，严禁 `git push`**）
- **关联规范**：`docs/architecture/ARCH-001-数据驱动框架与内容填充规范.md`｜`docs/design/GDD-001-千禧淘金路核心设计案.md`｜**规则正本**：`AGENTS.md @ v2.0`
- **任务级别**：M（Phase 0 拆单 A：纯无头底座与自动化门禁，**不含** React / MapLibre / WebAudio 界面层，界面层留给 Phase 0B）

---

## 1. 目标（做完后可观察 / 可验证的交付）

1. **工程脚手架与门禁链条就绪**：初始化 `package.json`、`pnpm-lock.yaml`、`tsconfig.json`、`vite.config.ts`、`vitest.config.ts` 与极简占位入口 `index.html` + `src/main.ts`，确保 `pnpm run check`（`check_repo` → `lint:content` → `test` → `build`）与 `.github/workflows/ci.yml`（`pnpm install --frozen-lockfile` → `pnpm test` → `pnpm run build`）完全兼容。
2. **纯无头确定性仿真引擎（`src/engine/`）**：基于已冻结的 `src/types/{dsl,scenario,state}.ts`，实现 `rng`、`calendar`、`weather`、`market`、`travel`、`dslRunner`、`npcContacts`、`life`、`chronicle`、`storage`、`botRunner` 与 `GameEngine` 门面（`index.ts`），做到**零 React / DOM / MapLibre 依赖**、**零剧本/年份/人物 ID 硬编码**、**同 seed 完全可复现**。
3. **地理加载器 + 剧本注册表 + 最小种子包（`_seed-minimal`）**：
   - `src/content/geoLoader.ts` 支持解析仓内 12 字段紧凑元组格式 `public/data/towns-cn.json`（`CompactGeoFile` → `TownGeoRecord[]`）；
   - `src/content/scenarios/_seed-minimal/` 提供最小可运行种子包（6 城 / 3 产业带 / 3 商品 / 2 载具 / 3 路线策略 / 2 天气 / 1 主要 NPC / 1 群像角色 / 2+ 事件 / 3 手机模板 / 1 幕 `2000–2005` / 1 条基建里程碑 / 最小可选 `lifeTracks`）；
   - `src/content/registry.ts` 负责注册与按 ID 获取 `ScenarioPack`。
4. **Content Linter 10 条规则（`scripts/lint_content.ts`）**：导出 `lintScenarioPack(pack, options?)` 并支持 `pnpm run lint:content` 独立执行，覆盖 `ARCH-001` 第五节全部校验规则。
5. **Vitest 测试集全绿（`tests/`）**：覆盖架构纯度与零硬编码、核心仿真与双重隐私、存档迁移/损坏兜底、Content Linter 正反用例 + 真实 `public/data/towns-cn.json`（2,030 城）解码与 0 同城套利校验，以及无头 Bot 20 个随机种子不碰 `lifeTracks` 完整跑通 `2000 → 2005`（`actSummaries.length === 1`）。

---

## 2. 写域白名单与只读禁区

### 允许新建 / 修改的文件（仅限以下路径）
- 工程根配置与极简占位入口：
  - `package.json`
  - `pnpm-lock.yaml`（**必须提交**，CI 使用 `--frozen-lockfile`）
  - `tsconfig.json`
  - `vite.config.ts`
  - `vitest.config.ts`
  - `index.html`（极简静态占位页，加载 `src/main.ts`，零业务 UI、零 Emoji）
  - `src/main.ts`（极简启动探针，读取 `_seed-minimal` 构造一次 `GameEngine` 并在控制台打印标题与当前年月，便于 `vite build` 产出有效 bundle）
- 无头引擎模块（`src/engine/`）：
  - `src/engine/rng.ts`
  - `src/engine/calendar.ts`
  - `src/engine/weather.ts`
  - `src/engine/market.ts`
  - `src/engine/travel.ts`
  - `src/engine/dslRunner.ts`
  - `src/engine/npcContacts.ts`
  - `src/engine/life.ts`
  - `src/engine/chronicle.ts`
  - `src/engine/storage.ts`
  - `src/engine/botRunner.ts`
  - `src/engine/index.ts`
- 内容加载器与最小种子包（`src/content/`）：
  - `src/content/geoLoader.ts`
  - `src/content/registry.ts`
  - `src/content/scenarios/_seed-minimal/*.ts`（含 `index.ts` 导出 `seedMinimalPack: ScenarioPack`）
- 内容门禁脚本：
  - `scripts/lint_content.ts`
- 单元测试（`tests/`）：
  - `tests/architecture.test.ts`
  - `tests/engine.test.ts`
  - `tests/storage.test.ts`
  - `tests/content.test.ts`
  - `tests/bot.test.ts`
- 本单执行回执：
  - `docs/tasks/TASK-20261209-02-phase0a-engine-seed/REPORT.md`

### 严禁修改（只读禁区）
- **`src/types/dsl.ts`、`src/types/scenario.ts`、`src/types/state.ts`**（本单已冻结，如确发现阻塞性类型缺口，请立即停手写入 `REPORT.md` 的 `BLOCKERS`）
- `AGENTS.md`、`CLAUDE.md`、`README.md`、`docs/design/**`、`docs/architecture/**`、`docs/workflow/**`、`docs/tasks/00-QUEUE.md`、`docs/ledger.html`
- `public/data/**`、`public/assets/**`
- `scripts/check_repo.mjs`、`scripts/smoke_playtest.mjs`、`scripts/gen_art.py`、`scripts/process_art.py`、`scripts/build_world_data.py`、`scripts/*.ps1`
- `.github/**`、`.githooks/**`、`.secrets/**`、`.gitignore`
- `src/ui/**`、`src/map/**`、`src/audio/**`、`src/styles/**`（Phase 0B 再创建）

---

## 3. 脚手架与脚本约定

### 3.1 依赖安装（保持精简，暂不装 `react` / `maplibre-gl`）
- `devDependencies`（Node 22 CI & Node 24 本地兼容，使用 `pnpm add -D` 生成 `pnpm-lock.yaml`）：
  - `typescript@^5.7.0`
  - `vite@^6.2.0`
  - `vitest@^3.1.0`
  - `tsx@^4.19.0`
  - `@types/node@^22.13.0`
- `package.json` 设 `"private": true`、`"type": "module"`，必需 `scripts`：
  ```json
  {
    "scripts": {
      "dev": "vite",
      "lint:content": "tsx scripts/lint_content.ts",
      "typecheck": "tsc --noEmit",
      "test": "vitest run",
      "build": "tsc --noEmit && vite build",
      "check": "node scripts/check_repo.mjs && pnpm run lint:content && pnpm test && pnpm run build",
      "smoke": "node scripts/smoke_playtest.mjs"
    }
  }
  ```

### 3.2 `tsconfig.json` 要点
- `target: "ES2022"`、`module: "ESNext"`、`moduleResolution: "bundler"`、`strict: true`、`noEmit: true`、`isolatedModules: true`、`skipLibCheck: true`、`resolveJsonModule: true`、`esModuleInterop: true`。
- `include: ["src", "scripts/lint_content.ts", "tests"]`。

---

## 4. 冻结契约与核心公式（严格执行，禁止脑补偏离）

> 完整 TS 类型已直接落盘于仓库根目录的 `src/types/dsl.ts`、`src/types/scenario.ts`、`src/types/state.ts`，请直接 `import type` / `import` 引用。

### 4.1 `GameEngine` 门面签名（`src/engine/index.ts`）
```ts
export function createInitialState(pack: ScenarioPack, options?: NewGameOptions): GameState;

export class GameEngine {
  constructor(pack: ScenarioPack, initialStateOrOptions?: GameState | NewGameOptions);
  getPack(): ScenarioPack;
  getState(): Readonly<GameState>;
  subscribe(listener: EngineEventListener): () => void;
  dispatch(command: GameCommand): CommandResult;

  // 隐私安全查询接口（严禁绕过）
  getTownVisibility(townId: number): TownVisibility;
  /** 未访城镇（fog / rumored）仅返回粗略风物传闻；若已访则仍可返回 null */
  getTownCoarseIntel(townId: number): TownCoarseIntel | null;
  /** 仅当 townId 在 visitedTownIds 中才返回精确报价，未访城镇必须返回 null */
  getTownMarketQuote(townId: number): TownMarketView | null;
  /** 严禁在返回对象或其嵌套属性中包含 trustScore */
  getPublicNpcContacts(): PublicNpcContactView[];
  getTravelPreview(targetTownId: number, strategy: RouteStrategyId): TravelPreview | null;
  getCurrentCargoWeightKg(): number;
  getNetWorth(): number;
}
```
同时 `src/engine/index.ts` 统一 re-export `serializeState`、`loadOrSanitizeState`（来自 `./storage`）、`runHeadlessBot`（来自 `./botRunner`）与 `computeTrustTier`（来自 `./npcContacts`）。

### 4.2 确定性 PRNG（`src/engine/rng.ts`）
- 采用无符号 32 位 **Mulberry32**，内部仅读写 `state.rngState`（**严禁调用 `Math.random()` 或 `Date.now()`**）：
  - `nextFloat(state): number` → 返回 `[0, 1)`，同时推进 `state.rngState = (state.rngState + 0x6d2b79f5) >>> 0`。
  - `nextInt(state, min, max): number` → 返回闭区间 `[min, max]` 整数。
  - `pickWeighted(state, entries: Array<{ item: T; weight: number }>): T`。

### 4.3 历法、年代与基建（`src/engine/calendar.ts`）
- 月份 → 季节固定映射：`3,4,5 → 'spring'`；`6,7,8 → 'summer'`；`9,10,11 → 'autumn'`；`12,1,2 → 'winter'`。
- `findActForYear(timeline, year)`：匹配 `act.startYear <= year && year <= act.endYear`；若越过终年则返回最后一幕。
- `advanceDays(pack, state, days)`：
  - 每次递增按 `timeline.daysPerMonth` 进位月、按 `12` 进位年，同步更新 `season`、`totalDaysElapsed`、`currentActId`、`phoneDevice`。
  - 递减 `activeShocks[i].remainingDays`（`<= 0` 移除）与 `npcContacts[id].favorCooldownDays`（下限 `0`）。
  - 跨月时触发 `MONTH_ROLLED`：
    1. 衰减 `routeHeat`：每个 key 减去 `economy.heatDecayPerMonth`，`<= 0` 删除；
    2. 清空 `state.townStocks = {}`（下一次访问城镇时懒加载补货）；
    3. 扣除当前载具 `monthlyUpkeep`、可选住房按揭 `monthlyPayment`（递减 `remainingMonths` 与 `remainingPrincipal`）与可选子女月度开销 `childCount * lifeTracks.childMonthlyUpkeep`（扣款后现金下限钳制为 `0`，并在 `MONTH_ROLLED` 记录实际扣款金额）；
    4. 若跨入新季节，按 `weather.ts` 重掷各气候带天气并发出 `SEASON_CHANGED` + `WEATHER_UPDATED`；
    5. 若进入 `economy.newYearMonths` 且 `state.lastNewYearGreetingYear !== calendar.year`，投递所有条件满足的 `channel === 'new_year'` 手机消息并更新 `lastNewYearGreetingYear`。
  - 跨幕或抵达剧本终点（超过当前幕 `act.endYear` 第 12 月第 `daysPerMonth` 天，即刚离开 `act.endYear`）时：调用 `chronicle.ts` 生成 `ActSummaryRecord`（避免重复生成同一 `actId`），追加到 `state.actSummaries`，重置 `state.actStartCash = state.cash`，发出 `ACT_COMPLETED`。
  - 若推进后时间超过 `(endYear, endMonth, daysPerMonth)`：钳制日历停在 `(endYear, endMonth, daysPerMonth)`，置 `state.completed = true`，发出 `GAME_COMPLETED`。此后 `BUY_CARGO` / `SELL_CARGO` / `TRAVEL_TO` / `WAIT_DAYS` 等推进类命令返回 `{ ok: false, error: 'GAME_COMPLETED' }`。

### 4.4 气候与天气（`src/engine/weather.ts`）
- `rollAllZoneWeather(pack, season, state)`：遍历全部 6 个 `ClimateZoneId`；在 `weather.climateSeasonMatrix` 中查找 `(climateZone, season)` 权重表并通过 `pickWeighted` 选出 `weatherId`；若该组合未配置或总权重 `<= 0`，回退 `weather.defaultWeatherId`。
- 初始建档时即按起始季节执行一次 `rollAllZoneWeather`。

### 4.5 双层定价、库存与交易（`src/engine/market.ts`）
- 商品是否在当年上架：`year >= c.lifecycle.introYear`。
- 生命周期倍率 `getLifecycleMult(lifecycle, year)`：
  - `year < introYear` → `0`（不上架）；
  - `introYear <= year < peakYears[0]` → 从 `0.90` 线性升至 `1.12`；
  - `peakYears[0] <= year <= peakYears[1]` → `1.12`；
  - 若无 `sunsetYear` 或 `year < sunsetYear` → `1.00`；
  - `year >= sunsetYear` → `Math.max(floorMult ?? 0.35, 1.0 - (year - sunsetYear + 1) * (sunsetAnnualDecay ?? 0.15))`。
- `computeCommodityPrices(pack, state, town, lore, commodity)`：
  - 产销带倍率 `beltMult`：若 `productionBelts.includes(town.belt)` 取 `economy.productionBeltMult`；否则若 `demandBelts.includes(town.belt)` 取 `economy.demandBeltMult`；否则 `1.0`。
  - 特产倍率 `specMult`：`lore.specialtyCommodityId === commodity.id ? economy.specialtyPriceMult : 1.0`。
  - 季节倍率 `seasonMult`：`1 + (commodity.seasonalBias?.[state.calendar.season] ?? 0)`。
  - 天气商机倍率 `weatherMult`：若当前城天气 `surgeCommodityIds.includes(commodity.id)` 取 `weather.surgePriceMult`，否则 `1.0`。
  - 新闻冲击倍率 `shockMult`：将所有匹配 `commodityId` 且（`!belt || belt === town.belt`）的 `activeShocks` 的 `priceMult` 连乘。
  - 确定性城镇微扰 `townJitter`：基于 `(town.id, commodity.id, year, month)` 的纯整数哈希映射到 `[0.95, 1.05]`（**不消耗 `rngState`**，保证重复查询完全幂等）。
  - `eraMult = getLifecycleMult(commodity.lifecycle, state.calendar.year)`。
  - 原始买价：`rawBuy = commodity.basePrice * beltMult * specMult * seasonMult * weatherMult * shockMult * townJitter * eraMult`。
  - 钳制买价：`buyPrice = Math.max(2, Math.round(clamp(rawBuy, commodity.basePrice * economy.minPriceRatio, commodity.basePrice * economy.maxPriceRatio)))`。
  - 热度内卷惩罚：`heat = state.routeHeat[\`${town.id}:${commodity.id}\`] ?? 0`；`involutionMult = Math.max(0.2, 1 - heat * commodity.involutionRate * economy.maxInvolutionPenalty)`。
  - 钳制卖价（**数学保证 0 同城套利**）：
    `rawSell = buyPrice * economy.sellSpreadRatio * involutionMult`；
    `sellPrice = Math.max(1, Math.min(buyPrice - 1, Math.round(rawSell)))`。
  - 展示名 `displayNameZh`：若 `lore.specialtyCommodityId === commodity.id` 显示 `lore.localSpecialtyNameZh`，否则显示 `commodity.nameZh`。
  - 非 Emoji `tags`：
    - `(commodity.seasonalBias?.[season] ?? 0) >= 0.1` → `'seasonal_hot'`
    - `(commodity.seasonalBias?.[season] ?? 0) <= -0.1` → `'seasonal_low'`
    - `weatherMult > 1` → `'weather_surge'`
    - `commodity.trait === 'perishable' && season === economy.hotSeasonId` → `'high_spoilage'`
    - `commodity.lifecycle.sunsetYear !== undefined && year >= commodity.lifecycle.sunsetYear` → `'sunset'`
    - `lore.specialtyCommodityId === commodity.id` → `'local_specialty'`
- 库存懒加载：首次在某月访问某城时，按 `Math.max(1, Math.round(economy.baseStockByTier[town.tier] * (lore.specialtyCommodityId === commodity.id ? 1.5 : 1) * eraMult))` 写入 `state.townStocks[town.id][commodity.id]`。
- `BUY_CARGO`：校验 `state.pendingEvent === null`、`qty` 为正整数、商品已上架、`commodity.tier <= vehicle.maxCommodityTier`、库存足够、现金足够、新增重量后不超过 `vehicle.capacityKg`。合并 `cargo` 时按加权平均更新 `avgUnitCost` 与 `freshness`（新购入货 `freshness = 100`）。
- `SELL_CARGO`：校验 `state.pendingEvent === null`、`qty` 为正整数、持仓足够。生鲜折价：`effectiveUnitPrice = commodity.trait === 'perishable' ? Math.max(1, Math.round(quote.sellPrice * (0.35 + 0.65 * (lot.freshness / 100)))) : quote.sellPrice`（且不得超过 `quote.buyPrice - 1`）。卖出后增加该城该货热度 `heat = clamp(heat + Math.min(0.4, qty / Math.max(4, economy.baseStockByTier[town.tier]) * 0.25), 0, 1)`，累计 `stats.totalRevenue`、`stats.totalProfit` 并刷新 `stats.bestTradeProfit` / `stats.bestTradeLabelZh`。
- **迷雾零泄价**：
  - `getTownMarketQuote(townId)`：若 `!state.visitedTownIds.includes(townId)` **直接返回 `null`**。
  - `getTownCoarseIntel(townId)`：若已访返回 `null`；若 `fog` 不附带 `weatherId` 与 `specialtyHintBand`；若 `rumored` 可附带 `weatherId` 与定性 `specialtyHintBand`（`'low' | 'normal' | 'high'`，依据 `buyPrice / basePrice <= 0.90` → `'low'`、`>= 1.12` → `'high'`、其余 `'normal'`），**对象中绝不出现任何价格或库存数字键**。

### 4.6 路线、距离与赶路（`src/engine/travel.ts`）
- 球面距离 `haversineKm(aLon, aLat, bLon, bLat)`（地球半径 `6371` km），四舍五入保留 1 位小数。
- 基建累计倍率：筛选 `m.year <= calendar.year` 且（`!m.affectedBelts?.length` 或命中起点/终点 `belt`）的里程碑，连乘 `travelTimeMult` 与 `fareMult`。
- 天气倍率：若 `state.activeTripBuffs.bypassWeather` 为 `true`，本趟有效天气 `travelTimeMult = 1`、`provincialRoadRisk = 0`、`spoilageMult = 1`。
- `estimatedDays = Math.round(clamp((distanceKm / Math.max(1, vehicle.speedKmh * economy.travelHoursPerDay)) * strategy.timeMult * infraTimeMult * weatherTimeMult, economy.minTripDays, economy.maxTripDays))`。
- 已购房运费折扣：若 `state.life.ownedHousing` 包含起点或终点 `townId`，乘 `economy.ownedHousingFareMult`。
- `fareCost = Math.max(0, Math.round((vehicle.fixedDispatchCost + distanceKm * vehicle.farePerKm) * strategy.fareMult * infraFareMult * housingMult))`。
- `TRAVEL_TO` 流程：
  1. 校验 `!state.completed`、`state.pendingEvent === null`、`targetTownId !== state.currentTownId`、目标存在、`inRange`（`distanceKm <= vehicle.maxRangeKm`）、`canAfford`（`state.cash >= fareCost`）。
  2. 扣 `fareCost`，更新 `currentTownId = targetTownId`，加入 `visitedTownIds` 与 `revealedTownIds`（去重）。
  3. 消耗货物鲜度与易碎破损判定（`protect = clamp(state.activeTripBuffs.cargoProtectionPct, 0, 1)`）：
     - `perishable`：`drop = (commodity.spoilagePer10Days ?? 0) * 100 * (estimatedDays / 10) * strategy.spoilageMult * weatherSpoilageMult * hotSeasonMult * (1 - protect)`；`lot.freshness = clamp(Math.round(lot.freshness - drop), 0, 100)`；若 `freshness === 0` 则整批报废移除并计入 `spoiledQty`。
     - `fragile`：`risk = clamp((commodity.fragileBreakRisk ?? 0) * strategy.fragileRiskMult * (1 + weatherRisk * strategy.weatherRiskMult) * (1 - protect), 0, 0.9)`；逐单次或按 `nextFloat(state) < risk` 损耗 `Math.max(1, Math.ceil(lot.qty * 0.25))` 件并计入 `brokenQty`。
  4. 重置 `state.activeTripBuffs = { bypassWeather: false, cargoProtectionPct: 0 }`。
  5. 累加 `stats.totalTrips += 1`、`stats.totalDistanceKm = Math.round((stats.totalDistanceKm + distanceKm) * 10) / 10`，发出 `TRIP_COMPLETED`。
  6. 调用 `advanceDays(pack, state, estimatedDays)`。
  7. 若游戏未结束：
     - 触发老友救急检查：若 `state.cash < economy.friendLoanTriggerCash && state.cargo.length === 0`，选交情分最高（平手按 `pack.npcs` 顺序）的已登场 NPC 发放 `economy.friendLoanAmount` 无息借款并记录 `FRIEND_LOAN_GRANTED`；
     - 触发手机消息检查（符合 `condition` 且尚未触发的 `news` / `friend_dm` / `social_feed`，每次到达最多投递 1 条普通消息；若 `news` 带 `marketShock` 则写入 `state.activeShocks`）；
     - 触发待处理事件（若 `state.pendingEvent === null`）：优先检查符合条件的未触发 `npc.arcNodes`，否则按 `strategy.eventChance` 从符合条件的 `pack.events` 加权抽取（不主动抽取 `lifeTracks.companionEncounters`，除非 `!state.life.romanceOptedOut && state.life.partnerStatus === 'none'` 且 `!storyFlags[pack.lifeTracks.romanceDeclinedFlag]`，且单次抽中权重低、绝不阻止纯商贸玩家，Bot 遇 `companion` 时自动选婉拒项）。

### 4.7 统一 DSL 执行器（`src/engine/dslRunner.ts`）
- `evaluateCondition(pack, state, cond: ConditionSpec): boolean`：按 `ConditionSpec` 全部可选字段执行逻辑与（AND）判断。
- `applyEffects(pack, state, effects: EffectSpec[]): EngineEvent[]`：完整实现全部 11 种 `EffectSpec`（含 `cash` 扣款钳制 `>= 0`、`cargo` 增减、`freshness` 作用于全部 `perishable` 货、`delayDays` 复用 `advanceDays`、`setFlag`、`npcTrust`、`heat`、`revealTowns` 按 `nearby` / `belt` / `hub` 将 `fog` 升级为 `rumored`、`pushPhoneMsg` 渲染模板变量并入队、`recordChronicle`、`grantFriendLoan`）。
- 模板变量渲染白名单（仅允许以下 7 个）：`{playerName}`、`{homeTown}`、`{currentTown}`、`{year}`、`{month}`、`{vehicle.nameZh}`、`{vehicle.capacityKg}`。

### 4.8 隐性 NPC 人脉与手机（`src/engine/npcContacts.ts`）
- `computeTrustTier(score, thresholds)`：`>= sworn` → `'sworn'`；`>= trusted` → `'trusted'`；`>= acquaintance` → `'acquaintance'`；否则 `'stranger'`。
- `getPublicNpcContacts(pack, state)`：只返回 `introYear <= calendar.year` 的 NPC，**绝对不含 `trustScore` 属性**（用显式字段组装，禁止对象展开 `...contact`）。
- `USE_NPC_FAVOR`：校验 NPC 已登场、档位 `>= favorSkill.minTrustTier`、`favorCooldownDays === 0`，按 `effect.kind` 执行 5 种技能并设冷却 `favorCooldownDays = favorSkill.cooldownDays`：
  - `reveal_nearby`：将最近 `count` 座 `fog` 城镇升级为 `rumored`；
  - `bypass_weather_trip`：`state.activeTripBuffs.bypassWeather = true`；
  - `protect_cargo_trip`：`state.activeTripBuffs.cargoProtectionPct = Math.max(prev, effect.reductionPct)`；
  - `preview_next_news`：查找下一条未触发的 `channel === 'news'` 模板 ID 存入 `state.previewedNewsTemplateId`；
  - `cool_heat`：将当前城所有 `routeHeat` key 减少 `effect.amount`（下限 `0`）。
- `REPAY_FRIEND_LOAN`：校验正整数金额、`friendLoanBalance > 0`、`state.cash > 0`，按 `Math.min(amount, friendLoanBalance, state.cash)` 扣减现金与借款余额。

### 4.9 可选人生支线（`src/engine/life.ts`）
- 房价插值 `computeHousingPrice(option, year)`：对 `Object.keys(option.priceIndexByYear).map(Number).sort((a, b) => a - b)` 做边界钳制 + 线性插值，**禁止在函数内写死 `2000` 等年份常量**；结果 `Math.max(1, Math.round(option.basePrice2000 * mult))`。
- `BUY_HOUSING`：校验 `scope`（`hometown` 要求 `townId === state.homeTownId`、`tier2` 要求 `town.tier === 2`、`tier1` 要求 `town.tier === 1`）。
  - 全款：扣 `purchasePrice`，`remainingPrincipal = 0`、`monthlyPayment = 0`、`remainingMonths = 0`。
  - 按揭：首付 `Math.round(purchasePrice * option.downPaymentRatio)`，本金 `P = purchasePrice - downPayment`，月利率 `r = option.mortgageAnnualRate / 12`，期数 `n = option.mortgageMonths`；若 `r === 0` 则 `Math.ceil(P / n)`，否则标准等额本息 `Math.ceil(P * (r * (1 + r) ** n) / ((1 + r) ** n - 1))`。
  - 激活 `'housing'` 至 `state.life.activeTracks`（去重）。
- `BUY_PERSONAL_CAR`：校验 `calendar.year >= car.unlockYear`、未重复购买、现金足够，扣款并激活 `'car'`。
- `OPT_OUT_ROMANCE`：置 `romanceOptedOut = true`、`partnerStatus = 'declined'`、写入 `storyFlags[pack.lifeTracks.romanceDeclinedFlag] = true`。
- `ADVANCE_FAMILY_MILESTONE`：`marry` 要求 `!romanceOptedOut && partnerStatus !== 'married'`（激活 `'partner'`，置 `'married'`）；`welcome_child` 要求 `partnerStatus === 'married'`（`childCount += 1`，激活 `'child'`）。

### 4.10 五年纪事生成器（`src/engine/chronicle.ts`）
- `buildActSummary(pack, state, act)`：
  - `npcRetrospectives`：遍历 `npc.introYear <= act.endYear` 的主要 NPC；在 `npc.chronicleByAct` 中筛选 `entry.actId === act.id`，优先取带 `requiredFlag` 且 `state.storyFlags[entry.requiredFlag] === true` 的条目，否则取无 `requiredFlag` 的默认条目；按当前 `computeTrustTier(contact.trustScore, economy.trustThresholds)` 读取 `byTrustTier[tier]`。
  - `lifeSnapshotsZh`：仅当玩家实际激活/拥有对应支线记录时写入摘要，未碰支线时为空数组 `[]`（零评判、零催促文案）。

### 4.11 存档序列化与降级兜底（`src/engine/storage.ts`）
- `serializeState(state: GameState): string`
- `loadOrSanitizeState(pack: ScenarioPack, raw: unknown): LoadSaveResult`：
  - 若 `raw` 为字符串，先 `try { JSON.parse(raw) } catch` → 失败返回 `{ status: 'corrupt_reset', messageZh, state: createInitialState(pack) }`；
  - 若解析后不是对象或缺少核心字段 → `corrupt_reset`；
  - 若 `parsed.saveVersion !== SAVE_VERSION`（例如旧版 `v1/v2/v3`）→ 返回 `{ status: 'migrated_reset', messageZh, state: createInitialState(pack) }`；
  - 若 `parsed.scenarioId !== pack.id` → `corrupt_reset`；
  - 若 `saveVersion === SAVE_VERSION`，补齐缺失的可选集合字段，修正非有限数字（`NaN`/`Infinity`）与非法 `currentTownId` / `vehicleId`，确保 `visitedTownIds` 为 `revealedTownIds` 子集，返回 `{ status: 'ok', state }`。

### 4.12 最小种子包（`src/content/scenarios/_seed-minimal/`）
- `id: '_seed-minimal'`，时间跨度 `2000-01` → `2005-12`（`daysPerMonth: 30`，单幕 `act_1`）。
- 6 座城镇（`id: 1001..1006`），分布在 3 个产业带（`belt_alpha` / `belt_beta` / `belt_gamma`），覆盖 `tier: 1, 2, 3`，经纬度相邻间距控制在 `35–160 km`（确保 `1001` 首趟在 `veh_pack` 航程内存在明显正利润航线）。每城 `TownLoreRecord.loreBlurbZh` 严格在 `20–45` 字且互不重复。
- 3 种商品：
  - `seed_fruit`（`tier: 1`, `perishable`, `spoilagePer10Days: 0.08`, 产于 `belt_alpha`, 销于 `belt_beta`）
  - `seed_craft`（`tier: 1`, `fragile`, `fragileBreakRisk: 0.12`, 产于 `belt_beta`, 销于 `belt_gamma`）
  - `seed_tea`（`tier: 2`, `durable`, 产于 `belt_gamma`, 销于 `belt_alpha`, `introYear: 2000`, `peakYears: [2001, 2003]`, `sunsetYear: 2005`, `sunsetAnnualDecay: 0.15`, `floorMult: 0.4`）
- 2 级载具：`veh_pack`（`rank: 1`, `cost: 0`, `capacityKg: 30`, `maxRangeKm: 130`, `maxCommodityTier: 1`）、`veh_van`（`rank: 2`, `cost: 800`, `capacityKg: 120`, `maxRangeKm: 360`, `maxCommodityTier: 2`）。
- 3 种路线策略：`provincial` / `highway` / `overnight`。
- 2 种天气：`clear`（默认）与 `storm`（`travelTimeMult: 1.4`, `provincialRoadRisk: 0.25`, `spoilageMult: 1.2`, `surgeCommodityIds: ['seed_fruit']`, `surgePriceMult: 1.35`），完整覆盖 6 气候带 × 4 季节权重表。
- 1 位主要 NPC：`npc_mentor`（`introYear: 2000`, `favorSkill.effect = { kind: 'reveal_nearby', count: 2 }`, 1 个带 `setFlag` 与 `npcTrust` 的 `arcNode`, `chronicleByAct` 含 `act_1` 默认 4 档 + 1 个分支旗标 4 档）。
- 1 位群像角色 `cameo_guest`、2 个事件（其中至少 1 个含 `riskOutcome` 且 `loseEffects` 为明确负收益）、3 条手机消息（`news` 带 `marketShock`、`new_year`、`friend_dm`）、1 条基建里程碑（`2003`）、最小 `lifeTracks`（含 1 房、1 车、1 带永久婉拒选项的 `companionEncounter`、1 封家书）。
- 全部文案与图标 ID **严禁使用系统原生 Emoji**。

### 4.13 无头启发式 Bot（`src/engine/botRunner.ts`）
- `runHeadlessBot(pack: ScenarioPack, seed: number, options?: { maxSteps?: number; homeTownId?: number }): BotRunSummary`
- **严禁调用任何 `lifeTracks` 激活命令**；若遇到 `pendingEvent`，若 `kind === 'companion'` 则必选对应婉拒选项，否则选无风险或索引 `0` 选项。
- 贪心策略：先卖掉当前有利润或即将跨期/空仓的货 → 尝试升级可负担的更高 rank 载具 → 评估航程与资金内可达城镇，按 `estimatedProfit / estimatedDays` 择优买货并 `TRAVEL_TO` → 若无可行买货/位移则 `WAIT_DAYS`（`15` 天），直至 `state.completed === true` 或达到 `maxSteps`（默认 `600`）。

### 4.14 Content Linter 10 条规则（`scripts/lint_content.ts`）
导出 `lintScenarioPack(pack: ScenarioPack, opts?: { botSeeds?: number[] }): ContentLintResult`，实现并编号 `RULE-01` ~ `RULE-10`（对应 `ARCH-001` 第五节）：
1. `RULE-01`：ID 闭环引用检查（`belt`、`commodityId`、`npcId`、`cameoId`、`weatherId`、`iconSvgId`、`startingVehicleId`、`defaultStartTownId`、`pushPhoneMsg.templateId` 全部存在，0 悬空；`marketShock` 仅允许出现在 `channel === 'news'`）。
2. `RULE-02`：模板变量白名单检查（扫描 `bodyZh` / `dialogueZh` / `loreBlurbZh` 的 `{...}` 占位符，未命中 §4.7 的 7 个白名单变量报 `error`）。
3. `RULE-03`：禁止“输了反赚”的 `riskOutcome`（估算 `loseEffects` 现金 + `cargo` 按 `basePrice` 估值 + `freshness` + `delayDays` 必须存在真实负向代价：净价值 `< 0` 或 `freshness < 0` 或 `delayDays > 0`）。
4. `RULE-04`：生命周期合法性（`introYear <= peakYears[0] <= peakYears[1]`，若有 `sunsetYear` 则 `peakYears[1] < sunsetYear`；且 `acts[0]` 年份窗口内至少存在 1 个 `tier === 1` 上架商品）。
5. `RULE-05`：五年纪事无空洞（每个 `MajorNpcDef` 对其 `introYear <= act.endYear` 的每一幕，必须至少有一条无 `requiredFlag` 默认 `chronicleByAct`，且所有条目的 `stranger / acquaintance / trusted / sworn` 均非空字符串）。
6. `RULE-06`：可选支线零强制（每个 `companionEncounters` 至少有一个选项的 `safeEffects` 包含 `{ type: 'setFlag', flag: pack.lifeTracks.romanceDeclinedFlag, value: true }` 或省略 `value`）。
7. `RULE-07`：地理风物完整性（`townsLore` 与 `townsGeo` `townId` 一一对应 0 缺失 0 多余，`loreBlurbZh` 长度 `15..60` 字符，禁止重复占位垃圾文本）。
8. `RULE-08`：零原生 Emoji 门禁（使用 `/\p{Extended_Pictographic}/u` 扫描图标 ID、商品/载具/NPC/事件/手机标题与正文、标签）。
9. `RULE-09`：全图零同城套利 + 迷雾零泄价 + 经济参数守恒（`0 < sellSpreadRatio < 1`；遍历全部城镇 × 上架商品校验 `sellPrice < buyPrice`；抽检未访城 `getTownMarketQuote === null`）。
10. `RULE-10`：无头 Bot 动态曲线检查（当传入 `opts.botSeeds` 且非空时逐 seed 运行 `runHeadlessBot`，校验 `completed === true`、`lifeTracksTouched === false`、`finalNetWorth > economy.startingCash`）。
- 直接通过 `tsx scripts/lint_content.ts` 执行时，默认校验注册表中全部剧本（当前为 `_seed-minimal`，附 `botSeeds: [1, 2, 3, 4, 5]`），有任意 `error` 则以非零退出码结束。

---

## 5. 明确不做 & 遇歧义处理

- **本期不做**：React 组件、MapLibre 地图渲染、CSS 样式、WebAudio 音效、`src/content/scenarios/cn-2000/` 完整中国篇内容、分省风物考据、生图调用、`pnpm run smoke` 执行。
- **特别注意零硬编码门禁**：`src/engine/*.ts` 内不要出现独立年份数字字面量（按词边界 `\b(2000|2001|2005|2020)\b` 检测，属性名 `option.basePrice2000` 为 `ARCH-001` 既有字段不受影响）以及 `'qiang'`、`'chen'`、`'su'`、`'yiwu_sundries'`、`'lfp_battery'`、`'seed_fruit'`、`'npc_mentor'`、`'CN'`、`Math.random`、`Date.now`、`window.`、`document.` 等字面量或全局 API。
- 如发现与 `src/types/*.ts` 冻结契约冲突、必须修改白名单之外的文件、或公式存在歧义：**立即停止并将问题、选项与影响写入 `docs/tasks/TASK-20261209-02-phase0a-engine-seed/REPORT.md` 的「待拍板事项（BLOCKERS）」**，严禁自行修改 `src/types/` 或脑补拍板。

---

## 6. 交卷硬门禁与提交规范

- 分支：`feat/phase0a-engine-seed`（**严禁合并 `dev`/`main`，严禁 `git push`，严禁 `--force`**）。
- 提交格式：`<type>(<scope>): <中文简述>`（≤50 字，末尾无句号，例如 `feat(engine): 搭建Phase0A无头引擎骨架与种子包`）。
- 提交前**最后一次编辑后**必须实跑并把**原始汇总输出**写入 `docs/tasks/TASK-20261209-02-phase0a-engine-seed/REPORT.md`：
  1. `pnpm run check`（必须全绿退出码 `0`）
  2. `pnpm run smoke`：本单未修改 `src/ui/`、`src/map/`、`src/styles/`，在 `REPORT.md` 标明「未验（本单无 UI 改动，Phase 0B 执行）」。
