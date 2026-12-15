# REPORT｜TASK-20261214-03｜Godot 4 纯无头仿真引擎平移（在 SLICE-2000 集成工作树内完成前置）

- **执行端**：Zcode（DeepSeek-V4.1-Flash）｜**日期**：2026-12-15
- **执行分支 / 工作树**：`feat/godot4-slice2000-integration` @ `D:/mtr-wt/godot4-slice2000-integration`（基于当前 Godot 基线 `aec78b1`；未合入 `dev`/`main`，未推送）
- **前置说明**：开工时悬赏分支 `feat/godot4-core-engine-port` 与 12 模块平移均不存在；按 `TASK-20261215-02` 工单前置要求，在本独立任务工作树中先完成本单全部交付，再继续集成。

## 0. 1 分钟人话速览

1. **本轮目标**：把 `src/engine/` 12 个纯 TypeScript 模块 1-to-1 平移为 `godot/scripts/core/` 纯 `RefCounted` GDScript，并把 `_seed-minimal` 原样转为 JSON。
2. **能力变化**：Godot 侧现已具备确定性 RNG、历法/季节、天气、双层定价、物流旅行、隐藏 NPC 交情、完全可选人生支线、五年纪事、`SAVE_VERSION=4` 存读档、统一 DSL 与无头 Bot 压测。
3. **关键不变量**：全部 12 模块 `extends RefCounted`、零 Node / SceneTree / 渲染 / 音频 / 未播种随机 / 剧本硬编码；核心算法与数值公式未改写；20 种子 Bot 全程不触碰 `lifeTracks`。
4. **代码位置**：`godot/scripts/core/`、`godot/data/scenarios/_seed_minimal.json`、`godot/tests/run_tests.gd`。
5. **风险与未验项**：核心结果与 TS 参考（含 Bot seed 1 数值）一致；无头测试覆盖 444 条总用例（含集成用例与 20 种子 Bot）；Godot 端尚无独立实机 UI 试玩验证（由 TASK-20261215-02 集成覆盖）。

## 1. 交付清单

- 保留并向下兼容已有 4 模块：`godot/scripts/core/rng.gd`（补充 TS 一致的状态式 PRNG / `derive_rng_state` / `pick_weighted_state`）、`state_machine.gd`、`era_palette.gd`、`geo_index.gd`。
- 新增纯引擎模块：
  - `godot/scripts/core/core_util.gd`（JS `Math.round` 语义与严格类型/数值工具）
  - `godot/scripts/core/dsl_runner.gd`（`ConditionSpec` 全字段 AND 求值 + 12 种 `EffectSpec`）
  - `godot/scripts/core/calendar.gd`（压缩历法、月结/热度衰减/月费/房贷/家庭开销、跨季天气、拜年档、终点收口不重复月结）
  - `godot/scripts/core/weather.gd`（6 气候带 × 四季矩阵与回退）
  - `godot/scripts/core/market.gd`（双层定价、同城零套利、生命周期、热度内卷、库存、净值）
  - `godot/scripts/core/life.gd`（可选房贷/私家车/感情线婉拒/家庭里程碑，100% 可选）
  - `godot/scripts/core/travel.gd`（球面距离、基建/天气/策略预览、货损/破损、到达钩子）
  - `godot/scripts/core/npc_contacts.gd`（隐性交情档位、人情牌 5 技能、拜年模板差异化、通讯录脱敏）
  - `godot/scripts/core/chronicle.gd`（按旗标/交情档位生成五年纪事回望，零数值剧透）
  - `godot/scripts/core/storage.gd`（确定性建档、`SAVE_VERSION=4` 序列化、旧档迁移/坏档重建/sanitize）
  - `godot/scripts/core/game_engine.gd`（`dispatch(command)` 门面、订阅/退订、隐私视图）
  - `godot/scripts/core/bot_runner.gd`（20 种子无头 Bot，零人生支线触碰）
  - `godot/scripts/core/scenario_loader.gd`（纯 JSON 剧本包加载辅助）
- 数据：`godot/data/scenarios/_seed_minimal.json`（由 `src/content/scenarios/_seed-minimal/` 程序化直译输出，中文文本逐字保留）。
- 测试：`godot/tests/run_tests.gd` 扩充核心算法、经济不变量、隐私红线、存档降级、DSL 全效果、可选人生支线与 20 种子 Bot；同时保留并扩充后续 SLICE 集成用例。

## 2. 平移一致性核对

- PRNG：`derive_rng_state(42) == 2837194290`、连续 5 次 `next_float_state` 与 TS 序列逐位一致（误差 `<1e-12`）、末态 `rngState == 3405088763`。
- 双层定价：全部城镇 × 全部在架商品 `sellPrice < buyPrice` 且 `buyPrice >= 2 / sellPrice >= 1`；热度拉满仍保持零同城套利。
- 生命周期：`seed_tea` 导入/峰值/日落/地板倍率与 TS 用例一致。
- 天气/隐私：未访城镇 `get_town_market_quote == null`，粗情报不含 price/stock/quote/cost 键；通讯录 JSON 不含 `trustScore`。
- 历法/终点：月结扣维护费、跨季重掷 6 带天气、同年拜年不重复、2005-12-30 后 1 日收口且 `ACT_COMPLETED + GAME_COMPLETED` 恰好各一次，完成后推进/买卖/旅行均返回 `GAME_COMPLETED` 且不重复月结。
- 存档：`serialize -> loadOrSanitize` 归一化后稳定往返；损坏 JSON / 非对象 / 缺核心字段 / 剧本不符 → `corrupt_reset`；旧版本 → `migrated_reset`；NaN/Infinity/非法城镇/车辆/货物/天气/路径/交情/人生支线字段安全修复。
- 20 种子 Bot（`_seed-minimal` 2000→2005）：全部 `completed == true`、`finalYear=2005`、`finalMonth=12`、`actSummariesCount=1`、`lifeTracksTouched=false`、净值 > 起始现金、现金 > 0、`totalTrips > 0`。seed 1 与 TS 参考逐项一致：`finalCash=264541`、`finalNetWorth=264361`、`totalTrips=432`、`friendLoansTriggered=4`。同种子结果完全确定；seed 4 借款计数 0；强制低现金空仓场景可触发老友借款事件。

## 3. 门禁原始结果（最后一次编辑后）

```text
$ node scripts/check_repo.mjs
✅ check_repo passed: ts-engine=12 pure | gd-core=17 pure | towns-cn=2030 | web-assets=4 ok (<= 400KB) | no tracked secrets

$ & 'D:/Gamecode/_tools/Godot/Godot_v4.7.2-stable_win64_console.exe' --headless --path godot res://tests/test_runner.tscn
SUMMARY: passed=444 failed=0

$ pnpm run check
Test Files  6 passed (6)
Tests       129 passed (129)
tsc --noEmit && vite build: built in 4.14s

$ python scripts/check_pixel_art.py
check_pixel_art passed: checked=9 png files | warnings=0 | errors=0
```

## 4. 待拍板事项（BLOCKERS）

- 无阻断本单施工的未决算法/字段歧义。所有数值公式均按 `src/engine/` 平移，未新增剧本硬编码；`SAVE_VERSION = 4` 字段语义保持兼容。
