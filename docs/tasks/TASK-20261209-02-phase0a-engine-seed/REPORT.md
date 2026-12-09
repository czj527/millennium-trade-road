# REPORT｜TASK-20261209-02 · 执行回执

- **执行端 / 模型**：Zcode（DeepSeek）主控编排 + mmm-coder 实现子代理 + mmm-qa 独立验收子代理（两轮）
- **分支与最新提交**：`feat/phase0a-engine-seed` 基线 `d0ca7e2`；第一轮提交 `3b9fbbb`；第二轮复审修复提交见 `git log -1`；本工作树为 detached HEAD（说明见 §5）
- **完成状态**：已完成两轮自测与独立复核（第二轮 5 项 P1 + P2 抽查全部 PASS），待晚间玩家验收

## 1. 改动文件清单

### 工程脚手架（7）
- `package.json`：`private`/`type: module` 与 BRIEF 规定的 `dev`/`lint:content`/`typecheck`/`test`/`build`/`check`/`smoke` 脚本
- `pnpm-lock.yaml`：`pnpm add -D` 生成并提交，供 CI `--frozen-lockfile`
- `tsconfig.json`：ES2022 / ESNext / bundler / strict / noEmit / resolveJsonModule，include `src`、`scripts/lint_content.ts`、`tests`
- `vite.config.ts`、`vitest.config.ts`：构建与 Node 环境测试最小配置
- `index.html`：极简静态占位页，零业务 UI、零 Emoji
- `src/main.ts`：极简启动探针，用 `_seed-minimal` 构造 `GameEngine` 并在控制台打印标题与当前年月

### 纯无头引擎 `src/engine/`（12，严格白名单内）
- `rng.ts`：Mulberry32 确定性 PRNG（仅读写 `state.rngState`）与加权抽取
- `calendar.ts`：季节映射、幕匹配、逐日推进、月度扣费/热度衰减/库存清空、季节天气重掷、拜年消息、跨幕纪事与终点钳制
- `weather.ts`：6 气候带 × 季节矩阵滚动天气
- `market.ts`：双层定价、生命周期倍率、确定性城镇微扰、懒加载库存、买卖、热度与统计、净值
- `travel.ts`：haversine、基建/天气/住房倍率、赶路预览与执行、生鲜/易碎损耗、到站借贷/消息/事件钩子
- `dslRunner.ts`：`evaluateCondition` 与 11 种 `EffectSpec` 完整执行，模板变量经白名单渲染
- `npcContacts.ts`：隐性交情四档、公开通讯录（显式组装、零 `trustScore`）、5 种人情牌、还款、手机消息投递
- `life.ts`：房价线性插值、全款/按揭、私家车、永久婉拒、家庭里程碑
- `chronicle.ts`：五年纪事（按交情档位与命运旗标），未碰支线时 `lifeSnapshotsZh: []`
- `storage.ts`：`createInitialState`、序列化、`SAVE_VERSION=4` 迁移/损坏兜底与结构 sanitize
- `botRunner.ts`：无头贪心 Bot，严禁调用人生支线激活命令
- `index.ts`：`GameEngine` 门面、隐私安全查询、命令 dispatch、统一 re-export

### 内容层 `src/content/`（12）
- `geoLoader.ts`：12 字段紧凑元组 `CompactGeoFile → TownGeoRecord[]`
- `registry.ts`：剧本注册、按 ID 获取、去重注册
- `scenarios/_seed-minimal/`：`index.ts` + `eraTimeline`/`towns`/`commodities`/`weather`/`npcs`/`cameos`/`events`/`phoneFeed`/`lifeTracks` 共 10 个种子文件；6 城 / 3 产业带 / 3 商品 / 2 载具（BRIEF 数值：`veh_pack 130 km`、`veh_van 800 元 / 120 kg / 360 km`）/ 3 策略 / 2 天气 / 1 主要 NPC + 1 群像 / 2 事件 / 3 手机模板 / 1 基建里程碑 / 最小可选 `lifeTracks`

### 门禁与测试（6）
- `scripts/lint_content.ts`：`lintScenarioPack` + RULE-01~10 + CLI（registry 全部剧本，`botSeeds: [1,2,3,4,5]`，error 时非零退出）
- `tests/architecture.test.ts`（7）、`engine.test.ts`（52）、`storage.test.ts`（14）、`content.test.ts`（15）、`bot.test.ts`（23）

### 第二轮复审修复（在 `3b9fbbb` 之上，共 11 个文件）
- `src/engine/calendar.ts`：后期 NPC 跨年自动 `met=true`（幂等）；终点进入下一天前先收口，避免超界月结/换季/拜年；`isPastActEnd` 支持末幕 `endMonth<12`；末幕纪事使用推进前现金。
- `src/engine/npcContacts.ts`：通讯录 `canUse = met && unlocked && cooldown===0`；拜年模板不再受 `triggeredPhoneTemplateIds` 阻止，按 `lastNewYearGreetingYear` 每年复用；`reveal_nearby` 改用 haversine 排序。
- `src/engine/storage.ts`：5 处「已重新建军」改「已重新建档」；`saveVersion` 检查前置（旧档优先 `migrated_reset`）；`visited` 去重并补入 `currentTownId`；NPC 缺失/锁死条目按 `introYear<=year` 校正 `met`；逐字段校验 `phoneInbox`/`actSummaries`，保留合法 `pendingEvent`/`townStocks`。
- `src/engine/botRunner.ts`：改用 `engine.subscribe` 累计 `FRIEND_LOAN_GRANTED` 事件数（`finally` 退订），删除按终局余额反推。
- `src/engine/dslRunner.ts`：`freshness` 归零的易腐货整批移除；`revealTowns(nearby)` 改用 haversine 排序。
- `src/engine/index.ts`：`WAIT_DAYS` 改用 `Number.isInteger`，拒绝 `0.5`。
- `scripts/lint_content.ts`：RULE-01 补扫 companion `condition`/`speakerId`、infra `affectedBelts`；RULE-02 补扫 companion/phone `titleZh`、`bodyZh`、`recordChronicle.textZh`；肖像/头像允许合法图标 ID 或资源路径（`.webp/.svg/.png/.jpg` 或含 `/`）。
- `tests/{engine,storage,bot,content}.test.ts`：新增上述回归用例，测试总数 98 → 111。

## 2. 门禁实测原始结果（最后一次编辑后由主控亲自运行）

```
$ pnpm run check
$ node scripts/check_repo.mjs && pnpm run lint:content && pnpm test && pnpm run build
✅ check_repo passed: engine=12 files pure | towns-cn=2030 | assets=0 ok (<= 400KB) | no tracked secrets
$ tsx scripts/lint_content.ts
[lint:content] PASS scenario=_seed-minimal errors=0 warnings=0
[lint:content] summary scenarios=1 errors=0 warnings=0
$ vitest run
 ✓ tests/architecture.test.ts (7 tests)
 ✓ tests/storage.test.ts (14 tests)
 ✓ tests/engine.test.ts (52 tests)
 ✓ tests/bot.test.ts (23 tests)
 ✓ tests/content.test.ts (15 tests)
 Test Files  5 passed (5)
      Tests  111 passed (111)
$ tsc --noEmit && vite build
✓ 27 modules transformed.
✓ built in 404ms
CHECK_EXIT:0
```

- `pnpm run smoke`：**未验（本单无 `src/ui/`、`src/map/`、`src/styles/` 改动，Phase 0B 执行）**
- 独立 QA 复核：亲自复跑 `pnpm run check` exit 0；对 RULE-01~10 各注入违规探针均能捕获；CLI 有 error 时 exit 1；另以临时目录验证 `pnpm install --frozen-lockfile` 在无 `pnpm-workspace.yaml` 时正常。

## 3. 架构与红线核对

- **`src/engine/` 零 DOM/React/MapLibre 且零剧本硬编码：是。**
  - `check_repo` 引擎纯净度 12 文件通过；`tests/architecture.test.ts` 剥离注释后扫描 `react/react-dom/maplibre-gl`、`../ui|map|audio`、`window.`、`document.`、`Math.random`、`Date.now`，并核验 `2000|2001|2005|2020`、角色/商品/剧本 ID、`CN` 等字面量零命中。
  - 独立 QA 探针补充扫描 `src/content` 导入、`belt_*/veh_*/act_1/_seed-minimal` 等字面量，零违规。
- **未访城镇 `fog` 零泄价 / 隐性 NPC 交情零进度条：是。**
  - `getTownMarketQuote` 对未访城镇返回 `null`；`getTownCoarseIntel` 递归无 `price/stock/buy/sell/cost` 键，`fog` 不含 `weatherId` 与 `specialtyHintBand`，`rumored` 仅给定性 band。
  - `getPublicNpcContacts` 显式字段组装，递归键与 JSON 均无 `trustScore`。
- **`lifeTracks` 零强制 & 零系统 Emoji 图标：是。**
  - Bot 20 seeds 全程 `lifeTracksTouched === false`；偶遇必含永久婉拒选项，Bot 抽到必选婉拒。
  - `RULE-08` 与源文件扫描均未发现 `Extended_Pictographic`。
- **经济不变量**：种子包全城 × 上架商品、真实 `towns-cn.json` 2030 城 × 3 商品均满足 `sellPrice < buyPrice`；20 seeds Bot 均跑完 2000→2005、`actSummaries.length === 1`、`finalNetWorth` 约 26–28 万 > 起始 600。
- **存档兼容**：`src/types/` 零 diff，`SAVE_VERSION = 4` 未改；损坏串/缺字段/异剧本 → `corrupt_reset`，旧版本 → `migrated_reset`，当前版本补齐字段并修正非法引用后 `ok`。
- **第二轮复审缺陷回归（独立 QA 定向探针）：全部 PASS。**
  - 后期 NPC：`introYear=2002` 的 NPC 在 2001 年 `met=false`、通讯录 `canUse=false`；跨到 2002 年 `met=true`，提信任分后 `canUse=true`；storage 缺失/锁死条目按年份校正。
  - 终点收口：2005-12-30 推进 1 天不再滚月、不扣维护/按揭/子女、不清库存、不换季、不投拜年、`totalDaysElapsed` 不虚增；恰 1 条 `ACT_COMPLETED` + 1 条 `GAME_COMPLETED`，`actSummary.endCash` 等于推进前现金；自造 `endMonth=6` 末幕同样正确收口。
  - storage：消息统一「重新建档」；v3 缺字段 → `migrated_reset`、纯垃圾对象 → `corrupt_reset`；`visited` 去重并补入 `currentTownId`，读档后当前城报价非 null；合法 `pendingEvent`/`townStocks` 保留、非法项剔除。
  - 拜年：通用模板 2000/2001/2002 每年 1 条、同年不重复。
  - Bot 借款：`subscribe` 事件计数与外部独立计数一致（195/195），同一 NPC 多次借款累加、还清不归零。
  - P2：Linter companion condition/speaker/title、phone title、`recordChronicle.textZh`、头像路径放宽均经反例探针验证；`freshness` 归零移除、`WAIT_DAYS 0.5` 拒绝、haversine reveal 排序均实测生效。
- **白名单**：`git status --porcelain -uall` 仅含 BRIEF §2 允许路径；无 `docs/**`（本 REPORT 除外）、`public/**`、`.github/**`、`.githooks/**`、`src/types/**`、`src/ui|map|audio|styles/**` 改动；`src/engine` 恰为白名单 12 文件，无额外 helper 文件。
- **越界清理**：`pnpm-workspace.yaml`（非白名单占位文件）已删除，`pnpm-lock.yaml` 保留并提交。

## 4. 待拍板事项（BLOCKERS）

BRIEF 未写死、需制作人晚间拍板的口径（本轮未自行改动）：

1. **`computeNetWorth` 口径**：当前为 `cash + Σ(commodity.basePrice × qty)`，不计房产/私家车，也不扣按揭余本与老友借款。
   - 选项 A：维持最简现金流口径（改动最小、Bot 曲线稳定）。
   - 选项 B：计入不动产净值（市价或购价 − 余本）与车辆残值，并扣减借款余额。
   - 选项 C：只扣负债、不计资产增值。
   - 影响：Bot RULE-10 `finalNetWorth`、五年纪事 `endNetWorth`；`GameState` 无新增存档字段。
2. **按揭利息摊销与断供口径**：当前含息月供整笔冲减本金；现金为 0 断供时 `remainingMonths` 仍递减、末月直接清零余本。
   - 选项 A：维持简化规则（零强制、实现成本低）。
   - 选项 B：标准等额本息拆分利息/本金，断供进入逾期、罚息或回收流程。
   - 影响：经济不变量、五年纪事摘要；`OwnedHousingState` 无利息/逾期字段，选 B 需改冻结契约并升 `SAVE_VERSION`。
3. **Bot 读取未访城镇内部定价**：`botRunner` 直接调用 `computeCommodityEconomics` / `buildCommodityQuote`（后者会懒加载库存），绕过 UI 查询接口。
   - 选项 A：维持现状（推荐；隐私红线只约束对外查询 API，Bot 是引擎内无头压测器）。
   - 选项 B：给 Bot 引入“已访知识”模型，未访城只按粗略情报估算。
   - 影响：RULE-10 经济曲线与 Bot 拟真度。

## 5. 未验项与交接建议

- **未验**：`pnpm run smoke`（本单无 UI 改动，Phase 0B 执行）；浏览器实玩、MapLibre 渲染、WebAudio 均不在本单范围。
- **未验**：真实 CI（Node 22 / Ubuntu / pnpm 11）未跑；本机为 Node 24 / Windows，已本地验证 `pnpm install --frozen-lockfile` 与全部门禁。建议合入后由 CI 复核。
- **已验（本轮）**：`pnpm run check` 由主控在最后一次代码编辑后亲自复跑，`CHECK_EXIT:0`、Vitest 111/111；第二轮缺陷另由独立 QA 用临时探针复验。
- **非阻断技术债**：`tsconfig.json` 仅含 ES2022 lib（Phase 0B 接 DOM 时补）；`src/engine` 存在函数级 ESM 循环依赖（当前运行正常，后续重构需避免顶层求值）。
- **交接说明（工作树）**：本工作树为 detached HEAD，`feat/phase0a-engine-seed` 同时被 `D:/millennium-trade-road` 工作区占用，Git 拒绝在本工作树切换该分支。为避免改动另一处工作区或分支指针，两笔提交（`3b9fbbb` + 本轮修复提交）均基于分支尖端 `d0ca7e2` 在当前工作树落盘；未 merge、未 push、无 merge commit。晚间验收可在主工作区对 `git log -1` 的提交执行 `merge --ff-only`。
- **台账**：`docs/ledger.html` 与 `docs/tasks/00-QUEUE.md` 不在本单 BRIEF 写域内，未改动；建议制作人收工后同步登记。

---

## 6. 主控终审与合入记录（Antigravity · Gemini 4 Neon · 2026-12-09）

- **验收结论**：通过，已获玩家拍板线性快进合入 `dev`（未执行 `git push`）。
- **合并摘要**：Zcode 初版 `3b9fbbb` 一次性完成 38 文件骨架且白名单/红线干净；首轮逐行审计查出 5 项 P1 后，Zcode 于 `e52bcc9` 全部修复并顺手补齐多项 P2；主控于 `36af6cd` 落地 4 项终审微调（净值计入房产当年估值与私家车并扣余本与老友借款、按揭先息后本与断供顺延、拜年短信按发件人每年择优 1 条、读档校验 `pendingEvent.eventId` 与选项范围）、补齐 `pnpm-workspace.yaml`（`allowBuilds.esbuild: true`，排除 pnpm 11 CI 报错），并将引擎硬编码检查与 `pnpm run lint:content` 分别下沉到 `scripts/check_repo.mjs` 和 `.github/workflows/ci.yml`。
- **BLOCKERS 拍板关闭**：1）`computeNetWorth` 采用资产净值扣负债口径；2）按揭采用先息后本 + 断供顺延（无需改冻结契约或升 `SAVE_VERSION`）；3）Bot 维持直接读取内部定价用于后台经济压测。
- **主控复跑结果（`36af6cd`）**：
  - `pnpm install --frozen-lockfile`：通过（`pnpm v11.0.8`）
  - `pnpm run check`：`CHECK_EXIT:0`（`check_repo` 12 文件纯净 / `towns-cn=2030` / 无泄密；`lint:content` `errors=0 warnings=0`；Vitest 5 文件 `115/115` 通过；`tsc --noEmit` + `vite build` `27 modules transformed`）
  - `pnpm run smoke` / GitHub Ubuntu Node 22 CI：未验（本单无 UI 改动，CI 待推送后复核）。
