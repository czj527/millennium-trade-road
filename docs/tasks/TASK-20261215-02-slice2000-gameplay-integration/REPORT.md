# REPORT｜TASK-20261215-02 · SLICE-2000 可玩闭环集成

- **执行端**：编码子代理（Zcode / DeepSeek-V4.1-Flash）｜**日期**：2026-12-15
- **任务分支 / 工作树**：`feat/godot4-slice2000-integration` @ `D:/mtr-wt/godot4-slice2000-integration`（基于当前 Godot 基线 `aec78b1`；未合入 `dev`/`main`，未推送）
- **前置**：`TASK-20261214-03` 纯引擎平移已在本工作树先行完成并通过门禁（回执见 `docs/tasks/TASK-20261214-03-godot-core-port-deepseek/REPORT.md`）。

## 0. 1 分钟人话速览

1. **本轮目标**：把演示硬编码买卖/旅行/驻城接入正式 Godot 纯引擎与 `cn_2000.json` 场景数据，形成能从 2000-03-01 金华起步、走完浙皖赣 10 城、经历四季与 2001 春节、存读档并抵达 2001-04-30 切片终点的可玩闭环。
2. **能力变化**：地图交易/旅行/天气/日期全部由引擎驱动；驻城舞台接收 `town_key / npc_id / 事件上下文`，选择一次性提交进引擎并写入账本一次；旅行期间目标城、货单与车辆目的地锁定一致；现金不足/超载/无货可售/超航程均有场内反馈；1–4 年代光影与游戏日历分离；`SAVE_VERSION = 4` 存读档与坏档回退；鼠标＋键盘操作、对白快进与选项确认；强哥纸卡动态加载无框底稿（存在时仅肖像子节点 MUL 混合），苏晓岚缺稿不以强哥代替。
3. **AI 暂定选择**：SLICE 未给出具体数值配置的部分沿用已批准 `_seed_minimal.json` 数值模板并补齐 10 城/5 商品/3 载具；强哥拜年短信条件 B 因冻结 DSL 无“上限/现金小于”字段，用 `minVehicleRank` 做可行近似（详见 §6 说明）；季节印章改为只读日历指示，避免与 HUD 日期脱节。
4. **代码位置**：`godot/data/scenarios/cn_2000.json`、`godot/scripts/autoload/game_session.gd`、`godot/scripts/main.gd`、`godot/scenes/map/grand_map.gd`、`godot/scenes/town/town_stage.gd`、`godot/tests/run_tests.gd`，以及前置平移的 `godot/scripts/core/**` 与 `_seed_minimal.json`。
5. **风险与未验项**：无头自动测试 444/444 全绿（含 20 种子 Bot 与 10 城走廊自动走查）；RTX 4060 `Forward+` 实机 `--capture-preview` 输出 6 张 1080p 截图并肉眼复核；**人工鼠标键盘实机按 10 城走廊完整走一轮、F5/F9 实机存读档、`qiang_2000_ink_base.png` 存在时的 MUL 路径**在本工作树未实际触发（底稿未随分支提供，自动化测试动态断言回退路径并保留动态检测），标注“未验”。

## 1. 改动文件（全部位于白名单）

- `godot/scripts/core/**`（TASK-20261214-03 前置平移；详见该单 REPORT）
- `godot/data/scenarios/_seed_minimal.json`（TASK-20261214-03 前置；逐字直译自 `src/content/scenarios/_seed-minimal/`）
- `godot/data/scenarios/cn_2000.json`（SLICE-2000 场景包：10 城 / 5 商品 / 3 载具 / 2000-03→2001-04 / 强哥＋苏晓岚 / 四季与春节 / 可选人生支线）
- `godot/scripts/autoload/game_session.gd`
- `godot/scripts/main.gd`
- `godot/scenes/map/grand_map.gd`
- `godot/scenes/town/town_stage.gd`
- `godot/tests/run_tests.gd`
- `docs/tasks/TASK-20261215-02-slice2000-gameplay-integration/REPORT.md`
- `docs/tasks/TASK-20261214-03-godot-core-port-deepseek/REPORT.md`（前置单回执）
- 未修改 `godot/assets/**`、`godot/scenes/desk/**`、`scripts/blender/**`、`src/**`、美术规范文件；Godot 首次导入产生的 `.import` 元数据改动已还原，工作树保持干净白名单。

## 2. 体验断点修复对照（BRIEF §3）

1. **`town_key` / `npc_id` / 事件上下文**：`GameSession.get_town_stage_context()` 根据真实城镇 id 与场景 `eraTags` 解析驻城人物（义乌→`npc_qiang`，景德镇→`npc_xiaolan`，其他城无 NPC），并附带事件、发言名签与日期/城镇上下文；`main.gd` 进入舞台时按 `town_key` 传参；`town_stage.gd` 位置牌、名签、对白、肖像卡全部跟随上下文，非义乌/无 NPC 城镇不再显示强哥。
2. **驻城选项一次性提交/结果状态**：选项由引擎 `pendingEvent` 生成；点击/键盘确认后立即锁定且禁用全部选项按钮、返回按钮在事件未解决时锁定；`GameSession.resolve_pending_event()` 走 `RESOLVE_EVENT`，结果写回引擎 state/event，账本仅追加一次；重复确认或重复解析被拒绝且不再写账本。
3. **旅行状态一致**：`start_travel()` 一次性提交 `TRAVEL_TO` 并锁定 `traveling/travel_from_key/travel_target_key/travel_days`；期间拒绝二次旅行/交易/换城选择；地图货单强制指向行进目标；`complete_travel_to()` 幂等收尾（不重复扣钱/推进日期）；完成后才恢复正常选城与下一个事件上下文。
4. **交易失败反馈**：引擎错误码映射为场内提示（现银不足 / 货舱已满 / 无货可售 / 当日货已售罄 / 超出当前载具航程 / 先了结眼前照面 / 正在赶路，抵达后再定下一站等），通过 `action_feedback` 信号显示在货单底部，成功后清空；失败不写账本、不改状态。
5. **日历年份与调试年代光影分离**：`set_era_year(1–4)` 只改 `_era_override_year` 并触发灯光，不改 `current_year/month/day` 与引擎 `calendar`；地图 HUD 始终从引擎日历/落脚/现金/货舱镜像刷新；季节印章改为只读日历指示，与 HUD 日期/季节一致。
6. **`SAVE_VERSION = 4` 存读档**：`GameSession.export_save_text()` / `import_save_text()` / `save_game()` / `load_game()` 复用核心 `StorageEngine`；`main.gd` 增加 `F5` 存档 / `F9` 读档；覆盖完整往返、旧版本迁移、损坏 JSON/缺字段/剧本不符回退、运行中待决事件与旅行锁清理。
7. **鼠标与键盘 / 对白快进 / 可拒绝**：舞台支持鼠标点击按钮与点击对白区快进、`Space/Enter` 快进并确认当前选项、方向键切换高亮、`1–9` 数字键直接选择确认、`Esc` 返回（待决事件未解决时锁定）；地图按钮可 `Tab` 聚焦/`Enter` 触发，方向键巡城、`Enter` 确认、`Esc` 折回案头；强哥/苏晓岚样章均含可继续跑商的非承诺选项，茶摊偶遇含礼貌永久婉拒选项，拒绝后仍可自由旅行交易且 `lifeTracks` 保持未激活。

## 3. 内容与文案合规

- 所有玩家可见剧情/对白/短信/城镇角色描述/人物小传/风物皮肤全部逐字取自 `docs/design/SLICE-2000-极小切片策划案.md` 或已批准 `_seed_minimal.json` 文本（仅去除 Markdown 引号/星号/反引号等标记），未新写或改写任何故事性文案：
  - 强哥/苏晓岚样章 2、样章 3 正文、选项标签与回报句；样章 1 抵达短笺；样章 4 五条拜年短信；阿凯群像与人物档案句；10 城角色/相邻实距/地标特产/5 商品描述/3 载具描述/金华老巷单间意向均按 SLICE-2000 原文复用。
  - 路遇事件与茶摊偶遇沿用 `_seed_minimal.json` 原文，仅把引用 NPC/商品 id 映射到本剧本（`npc_mentor→npc_qiang`、`seed_fruit→citrus_fruit` 等），文本未变。
- 新增的非剧情功能性 UI 标签（用于清晰操作反馈/控件）：错误反馈短句（“现银不足/货舱已满/无货可售/当日货已售罄/超出当前载具航程/已在当前城镇/先了结眼前照面/正在赶路，抵达后再定下一站/数量无效/当前载具无法承运此货/此货尚未上架/本切片已到尾声/无此货品/无法前往该城镇/载具异常/无法升级到该载具/载具尚未解锁/操作未成”）以及“入城照面 · 见%s / 入城照面 / 正在赶路 / 年后日期数字格式”。如制作人要求连这些功能标签也须进入文案审批，请在验收时指出。
- 未改 `src/types` 冻结契约、未改 `src/engine` 公式、未自定经济/好感/天气/路线/人生支线公式。

## 4. 自动化测试覆盖（`godot/tests/run_tests.gd`）

总计 **444 passed / 0 failed**，主要包括：

- 前置核心：确定性 RNG 与 TS 向量一致、历法/月结/终点、天气矩阵、双层定价与零同城套利、生命周期、迷雾隐私、通讯录脱敏、旅行预览/扣费/货损、DSL 条件与全部效果、NPC 人情牌/冷却/后期解锁、可选人生支线、`SAVE_VERSION=4` 往返/坏档/修复、可复选事件一次解析、20 种子 Bot（含 seed 1 与 TS 参考数值逐项一致）。
- SLICE 内容：10 城 / 5 商品 / 3 载具 / 2001-04 终点 / 5 条拜年短信 / 样章 1–3 / 风物皮肤 / 人生支线名称逐字校验。
- SLICE 10 城走查：14 段航程访问全部 10 城（起步帆布蛇皮袋 130km 内分段可达），在义乌触发强哥、在景德镇触发苏晓岚样章并选择非承诺选项后继续卖货，途经四季，2001-01 收到强哥 B＋苏晓岚 A 拜年短信，2001-04-30 收口、单幕纪事、`lifeTracks` 未触发。
- 拜年短信差异条件：默认状态（强哥 B / 晓岚 A）、已换微面＋曾学十字捆法状态（强哥 C / 晓岚 B），同年不重复。
- GameSession 集成：初始建档/城镇映射/迷雾价格、买卖成功与失败反馈（现银不足/超载/无货可售）、旅行预览/原子提交/行进锁/幂等完成/事件上下文/一次性解析与账本不重复、不同城镇 NPC 上下文（金华无、义乌强哥、景德镇苏晓岚、丽水无）、可选住房显式购买与未购买不激活、年代光影切换不改日期、季节/天气随历法推进、存读档往返/坏档/旧档/F5-F9 文件接口、2001-04-30 切片收口。
- 驻城舞台：无试片页签/无“试片”文案；对白快进；方向键/确认键/选择方法；强哥选项一次性锁定与重复确认不写账本；景德镇苏晓岚不借用强哥图且缺稿留空；经衢州→屯溪→景德镇实际触发苏晓岚样章并写入 `flag_xiaolan_wrap_learned` 与延误 1 日。
- 地图 HUD：日期/季节/落脚/现银/货舱随引擎同步；年代光影不改 HUD 日期；失败反馈显示与成功清空；旅行期间货单与选择锁定在目标城；日历推进后 HUD 更新。

## 5. 门禁与实机截图结果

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

$ git diff --check
exit 0

$ & 'D:/Gamecode/_tools/Godot/Godot_v4.7.2-stable_win64_console.exe' --path godot --borderless --resolution 1920x1080 -- --capture-preview
Vulkan 1.4.341 - Forward+ - Using Device #0: NVIDIA - NVIDIA GeForce RTX 4060 Laptop GPU
SAVED_FRAME ... 01-desk-2000-idle.png err=0 size=1920x1055
SAVED_FRAME ... 02-desk-2000-ledger-open.png err=0 size=1920x1055
SAVED_FRAME ... 03-desk-2000-phone-focus.png err=0 size=1920x1055
SAVED_FRAME ... 04-desk-map-one-take.png err=0 size=1920x1055
SAVED_FRAME ... 05-town-stage-paper-card.png err=0 size=1920x1055
SAVED_FRAME ... 06-desk-2018-era.png err=0 size=1920x1055
CAPTURE_PREVIEW_OK
```

- 截图保存在工作树本地忽略目录：`D:/mtr-wt/godot4-slice2000-integration/.local-evidence/godot-preview/`（未提交）。
- 肉眼复核 `04-desk-map-one-take.png`：HUD 日期/季节/落脚与货舱同步，义乌为迷雾未泄价，10 城路网与“故人”印章正常，季节印章高亮与 HUD 春季一致；`05-town-stage-paper-card.png`：位置牌显示“2000年3月1日 · 义乌 · 雨后黄昏”，强哥纸卡（本工作树缺 `ink_base`，回退净边清线稿普通混合）含棉纸、名签“强哥”、朱印“梦”，无三试片页签。
- 截图输出视口实际为 `1920×1055`（borderless 窗口装饰差异，非脚本缩放）。

## 6. 已知限制与待拍板事项（BLOCKERS）

无阻断施工的未决字段/流程；以下实现口径请制作人验收时确认：

1. **强哥拜年短信条件 B 的近似**：冻结 `ConditionSpec` 无 `maxVehicleRank/maxNetWorth/cash` 上限字段，无法直接表达“仍背着蛇皮袋且现金不足 600”。本实现以高特异度条件 C（`minVehicleRank:3` 或 `minNetWorth:1200`，两条同文模板实现 OR）优先；条件 B 以 `minVehicleRank:1` 作为未富有玩家默认档，A 保留为更低特异度保底模板（切片内较少触发）。未改动冻结 DSL；如需精确现金条件需后续在契约层新增字段。
2. **SLICE 未给定的数据数值**：5 商品/3 载具/10 城产业带映射、概率天气矩阵、路线策略与人生支线基础数值沿用已批准 `_seed_minimal.json` 模板；新增中间载具 `veh_bike` 与商品基价/重量/季节偏置为 SLICE 描述下的最小数据配置，未改核心公式。10 城均按真实 `towns-cn.json` 坐标/层级/产业带入库（仅景德镇为 `fujian-craft`，其余 `yangtze-delta`）。
3. **城镇级“低/高”价差**：仅靠冻结引擎的 `productionBelts/demandBelts` + 特产 1.12 倍 + 季节/天气/城镇抖动表达，无法在 9 座 `yangtze-delta` 城内部再细分“义乌低/杭州高”的城级系数；未新增公式。
4. **季节印章**：为避免与引擎日历脱节，地图底部四季印章改为只读日历指示（不再作为调试换季按钮）；年代光影仍由 `1–4` 调试切换且不影响游戏日期。
5. **未验项**：人工鼠标/键盘按 10 城走廊实机走完整轮、`F5/F9` 实机存档读档、以及 `qiang_2000_ink_base.png` 真实存在时的 `BLEND_MODE_MUL` 实机观感（美术支线已在主工作树产出该 432×502 RGB 底稿，但按白名单本分支不携带 `godot/assets/**`；合并后 `town_stage.gd` 的 `ResourceLoader.exists` 动态检测会自动启用 MUL，本工作树单测动态校验了缺稿时的净边稿回退路径）；苏晓岚立绘仍缺稿，当前纸卡保留空白肖像位＋名签/朱印，待美术分支提供。
6. **capture preview 口径**：已与美术分支协调为一张正式纸卡截图 `05-town-stage-paper-card.png`（替换原 `05a/05b/05c` 三试片输出）；`set_art_probe_mode` 保留为空兼容桩，不再驱动玩家路径。
