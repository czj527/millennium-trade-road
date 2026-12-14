# BRIEF｜TASK-20261214-03｜引擎组（DeepSeek / Zcode）：将 12 个纯仿真引擎模块无损平移至 Godot 4

- **任务编号**：`TASK-20261214-03`
- **任务级别**：M（纯确定性引擎与自动化测试平移）
- **所属专业组**：**5. 引擎与集成开发组**（主力执行：**Zcode / DeepSeek-V4.1-Flash**）
- **目标分支**：`feat/godot4-core-engine-port`（基于 `feat/godot4-pixel3d-foundation` 切出；严禁自行合并 `dev`/`main` 或 `git push`）
- **必读前置规范**：
  1. [AGENTS.md](../../../AGENTS.md)（v3.0）
  2. [ARCH-002-Godot4架构与5组接口契约.md](../../architecture/ARCH-002-Godot4架构与5组接口契约.md)（重点第四节平移对照表）
  3. [ARCH-001-数据驱动框架与内容填充规范.md](../../architecture/ARCH-001-数据驱动框架与内容填充规范.md)（8 大内容槽位语义）

---

## 一、5 行人话版目标（派单前速览）

1. **做什么**：以现有已验收的 `src/engine/`（12 个纯 TypeScript 模块 + 129 条用例）为唯一算法正本，将其 1-to-1 无损平移为 Godot 4 严格强类型 GDScript（`godot/scripts/core/`）。
2. **数据对接**：把 `_seed-minimal` 最小验证剧本转成纯 JSON（`godot/data/scenarios/_seed_minimal.json`），让 Godot 核心引擎能加载任意剧本包与 2,030 座真实中国城镇。
3. **关键规则一丝不变**：零同城套利、未访（`fog`）城镇绝不泄价、NPC 交情对外不透出数值分数、后期 NPC 按 `introYear` 自动解锁、拜年短信每年差异化不重复、终点收口不重复月结、`lifeTracks` 100% 可选零强制、`SAVE_VERSION = 4` 坏档兜底。
4. **绝对红线**：`godot/scripts/core/` 所有文件必须 `extends RefCounted`，严禁继承 `Node` 或引用 Godot 场景树/渲染/音频，**严禁改写或新编任何玩家可见剧情/对话/风物文案**，严禁触碰 3D 书桌与像素美术文件。
5. **怎么交卷**：扩充 `godot/tests/run_tests.gd` 覆盖经济不变量、隐私红线、存档降级与 **20 种子 Bot 跑通 2000→2005 完赛**，跑通全部门禁并在 `REPORT.md` 附原始输出。

---

## 二、授权修改白名单（严禁触碰目录外文件）

- `godot/scripts/core/**`（新建/完善 12 个纯算法模块，保留已有 `rng.gd` / `state_machine.gd` / `era_palette.gd` / `geo_index.gd` 并向下兼容）
- `godot/data/scenarios/_seed_minimal.json`（新建：严格直译自 `src/content/scenarios/_seed-minimal/`，**逐字保留原中文文本，严禁自创或改写文案**）
- `godot/tests/run_tests.gd`（扩充核心算法、经济不变量、隐私红线、存档与 20 种子 Bot 自动化测试）
- `docs/tasks/TASK-20261214-03-godot-core-port-deepseek/REPORT.md`

**严禁修改**：`godot/scenes/**`、`godot/assets/**`、`godot/shaders/**`、`src/**`、`docs/ledger.html`、`AGENTS.md`。

---

## 三、模块平移与接口契约（严格对照 `src/engine/`）

| 参考正本（只读） | 目标文件（`extends RefCounted`） | 关键校验点 |
| --- | --- | --- |
| `src/engine/rng.ts` | `godot/scripts/core/rng.gd`（已有，按需补齐） | 与 TS 版同种子确定性序列一致 |
| `src/engine/dslRunner.ts` | `godot/scripts/core/dsl_runner.gd` | 完整实现 `ConditionSpec` / `EffectSpec`，零剧本硬编码 |
| `src/engine/calendar.ts` | `godot/scripts/core/calendar.gd` | 终点 `(endYear, endMonth, daysPerMonth)` 前置收口；后期 NPC 按年份幂等置 `met = true` |
| `src/engine/weather.ts` | `godot/scripts/core/weather.gd` | 气候带 × 季节天气流转与商机/风险系数 |
| `src/engine/market.ts` | `godot/scripts/core/market.gd` | 双层定价、生鲜归零移除、同城 `sell < buy` 零套利、未访城镇对外返回 `null` |
| `src/engine/travel.ts` | `godot/scripts/core/travel.gd` | `GeoIndex.haversine_km` 测距、三层吞吐量、基建提速与路线策略 |
| `src/engine/npcContacts.ts` | `godot/scripts/core/npc_contacts.gd` | 通讯录对外查询严禁透出 `trustScore`；拜年模板按年不锁死、同年不重复 |
| `src/engine/life.ts` | `godot/scripts/core/life.gd` | `lifeTracks` 100% 可选；房贷先息后本与净值口径对齐 `src/engine/life.ts` |
| `src/engine/chronicle.ts` | `godot/scripts/core/chronicle.gd` | 五年纪事按交情档位生成回望 |
| `src/engine/storage.ts` | `godot/scripts/core/storage.gd` | `SAVE_VERSION = 4` 版本校验前置、合法字段保留、坏档安全重建 |
| `src/engine/botRunner.ts` | `godot/scripts/core/bot_runner.gd` | 订阅式事件统计；20 种子全程不碰 `lifeTracks` 跑通整幕且 `actSummaries.size() == 1` |
| `src/engine/index.ts` | `godot/scripts/core/game_engine.gd` | 统一 `dispatch(command)` 门面与事件订阅/退订机制 |

---

## 四、交卷硬门禁（缺一不可）

1. `node scripts/check_repo.mjs` 退出码 `0`（确认 `godot/scripts/core/` 全部文件纯净，零 `Node` 继承、零剧本硬编码、零未播种随机）；
2. `& 'D:\Gamecode\_tools\Godot\Godot_v4.7.2-stable_win64_console.exe' --headless --path godot res://tests/test_runner.tscn` 退出码 `0`（含 20 种子 Bot 与全不变量测试全绿）；
3. `pnpm run check` 退出码 `0`（确认未破坏只读留档的 Web 参考引擎）；
4. 遇任何算法/字段歧义，立刻停手写入 `REPORT.md` 的 `BLOCKERS`，禁止脑补。
