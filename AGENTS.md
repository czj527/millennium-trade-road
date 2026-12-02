# 《千禧淘金路 / Millennium Trade Road》工程规范入口 · v1.0

> 本文件是本仓库唯一的根目录规则入口（演进自前序原型规范，专为数据驱动的多时代/多地区单仓独立游戏工程定制）。各专项细则按需查阅 `docs/workflow/`，不在业务代码中复制粘贴规范文本。

---

## 一、工程架构与写入边界

| 目录 | 定位与职责 | 写入 / 引用约束 |
| --- | --- | --- |
| `src/types/` | 统一条件/效果 DSL（`dsl.ts`）、8 大内容槽位总契约（`scenario.ts`）与运行态（`state.ts`） | 阶段 0 冻结共享契约；修改跨端字段须先对齐再实施 |
| `src/engine/` | 纯确定性无头仿真引擎（历法、天气、双层定价、三层物流、隐性 NPC 人脉、可选人生支线、五年纪事、存档与 Bot 压测） | **严禁引入** `react`、`react-dom`、DOM API、`maplibre-gl`；**严禁硬编码**特定剧本/人物/年份逻辑（全部由 `ScenarioPack` + DSL 驱动） |
| `src/content/scenarios/` | 数据驱动剧本内容包（`_seed-minimal/` 空壳种子、`cn-2000/` 中国篇等） | 所有内容严格遵循 `ARCH-001` 8 大槽位契约并通过 `Content Linter` 门禁 |
| `src/map/` & `src/ui/` & `src/audio/` | MapLibre GL 现代地理舆图、随时代演进的手账/手机 UI 与 WebAudio 音效层 | 消费引擎导出接口与内容表；严禁系统原生 Emoji 充当游戏图标；杜绝高频全树无意义重渲染 |
| `public/data/` & `public/assets/` | 编译后的城镇地理底库、分省考据风物库（`towns-lore.json`）与统一矢量/WebP 美术资产 | 地理数据由 `scripts/build_world_data.py` 编译，风物数据由 `scripts/build_town_lore.py` 校验合入 |
| `tests/` & `scripts/lint_content.ts` | Vitest 单元测试、经济硬不变量、Content Linter 10 条门禁与无头 Bot 压测 | 凡改经济公式、槽位契约、存档字段或批量填内容，必须保证门禁全绿 |
| `docs/design/` | 核心游戏设计案（GDD）与玩法边界冻结文档 | M / L 级需求在写代码前须先在此冻结设计案 |
| `docs/architecture/` | 数据驱动框架规范（ARCH）与系统梳理文档 | 记录核心状态机、Schema 契约与模块拓扑，严禁存放密钥 |
| `docs/tasks/` | M / L 任务的计划、工单回执、阶段 `STATE.md` 交接与独立验收报告 | 每个任务独立子目录 `docs/tasks/<task-id>/`；仅作交付流水与证据索引 |
| `docs/workflow/` | 工作流纪律、独立验收、可复制模板、游戏技术基线与 L 级 Swarm 规范 | 按需查阅，不在非规范任务中全量通读 |
| `docs/ledger.html` | 离线交互式总任务台账 | **每个任务（S / M / L / 梳理 / 规范）完成时同步更新**底部 JSON 数据源 |
| `.local-evidence/`（忽略） | 本地浏览器验收截图与临时 trace | 已加入 `.gitignore`，严禁纳入 Git |

### 任务分级与分支/工作树策略

- **S（小改 / 热修 / 参数微调）**：目标清楚且范围可控。直接从最新 `dev` 切出短命分支（`fix/*` / `feat/*` / `docs/*` / `chore/*`），自测留一行记录即可。
- **M / L（中 / 大型玩法或系统）**：先在 `docs/design/` 与 `docs/architecture/` 冻结设计/契约，按**可独立游玩的垂直闭环**切分阶段推进；需隔离并行时，使用 `scripts/New-TaskWorktree.ps1` 在仓外兄弟目录 `..\mtr-wt\<task>` 开独立 worktree。

### 角色分离原则

- **交付主控**：与用户沟通的唯一窗口（玩法取舍使用 `ask_question` 确认），负责对齐设计、派发工单、集成复核与阶段交接，**不替实现或验收签字**。
- **实现者**：按工单在指定写域实施，**只报自测**（改动文件、命令与原始输出、证据、未验项）。
- **独立验收方**：未参与本次实现的干净上下文，只读候选快照，执行单测/构建与真实浏览器实测，**不改业务代码**；只有独立验收报告承载正式结论。

---

## 二、六条全局红线（所有会话适用）

1. **严守分层与零剧本硬编码**：`src/engine/` 严禁引入 UI/DOM/MapLibre 依赖，且严禁硬编码具体 NPC ID、商品 ID 或年份特例；不修改当前工单白名单外的模块。
2. **经济不变量、内容门禁、隐私与存档兼容**：
   - 接入代码后提交前 `pnpm test`（含经济不变量、Content Linter 与 Bot 压测）与 `pnpm run build` 必须全绿；
   - 未访问（`fog`）城镇严禁泄露精确商品报价；主要 NPC 交情严禁在 UI 直接透出数值进度条；
   - `lifeTracks` 人生支线必须保持 100% 可选零强制；修改 `GameState` 须保持 `sanitizeLoadedState` 兼容或递增 `SAVE_VERSION`。
3. **Git 线性历史与双卡点询问**：
   - 提交格式遵循 `<type>(<scope>): <中文简述>`，`<subject>` 使用中文、不超过 50 字符且**结尾不加句号**；
   - **禁止产生 `merge commit`**（合入前先 `rebase` 目标主干再 `git merge --ff-only`）；
   - **开发分支合并到本地 `dev`/`main`**、以及 **`git push` 到 GitHub 远端**前，均须**停下来请用户明确确认**（除非当次已明确授权）；禁止直推 `main`、禁止强推（`--force`）。
4. **阶段停泊与子代理不跨段复用**：M/L 阶段达到收口条件时，主控须落盘 `docs/tasks/<task>/STATE.md` 并停在断点等待用户 `/compact`，不抢跑下一段；进入新阶段一律重建干净子代理。
5. **去 AI 味视觉洁净与凭证安全**：禁止用系统原生 Emoji 充当游戏图标，禁止将带伪字乱码或未经处理的超大原图入仓；验收截图存 `.local-evidence/`（严禁真实密钥/令牌入仓）。
6. **实事求是报告**：自测不能代替验收；未实际跑过的检查一律写「未验」；只报告最后一次编辑之后实际运行过的命令与浏览器实测结果。

---

## 三、按需文档路由（不要每次全量通读）

| 文档 | 用途 | 何时才需要读 |
| --- | --- | --- |
| [docs/design/GDD-001-千禧淘金路核心设计案.md](docs/design/GDD-001-千禧淘金路核心设计案.md) | 2000–2020 四幕设计、五年纪事、四季天气、2,030 城风物、NPC 人脉与随身手机、第一幕 Demo 边界 | 启动任何玩法设计、内容填充或阶段规划前 |
| [docs/architecture/ARCH-001-数据驱动框架与内容填充规范.md](docs/architecture/ARCH-001-数据驱动框架与内容填充规范.md) | 引擎与内容解耦拓扑、DSL 契约、8 大槽位 TS Schema、Content Linter 10 条规则与 Phase 0–3 路线 | 搭建 Phase 0 框架或编写/校验任意内容槽位前 |
| [docs/workflow/01-工作流与Git纪律.md](docs/workflow/01-工作流与Git纪律.md) | `main`/`dev`/`feat/*` 分支模型、兄弟 worktree 用法、中文 commit 规范与双卡点 | 建分支、开 worktree、`git commit` 或合入/推送前 |
| [docs/workflow/02-阶段开发与独立验收.md](docs/workflow/02-阶段开发与独立验收.md) | S/M/L 纵切分段、工单与自测、干净上下文浏览器实测验收、断点交接 | 承接 M/L 玩法阶段开发或担任独立验收方时 |
| [docs/workflow/03-可复制模板.md](docs/workflow/03-可复制模板.md) | S 级记录、GDD 设计案、开工卡/工单/回执、独立验收报告、`STATE.md` 交接模板 | 起草设计案、任务单、工单、验收或交接文档时按章节复制 |
| [docs/workflow/04-游戏技术基线与踩坑清单.md](docs/workflow/04-游戏技术基线与踩坑清单.md) | 经济数值约束、MapLibre 拾取兜底、GeoNames 编译、存档兼容、Content Linter 与 PS5.1 踩坑 | 改动仿真数值、地图交互、地理数据、存档结构或本地构建前 |
| [docs/workflow/05-L级大型任务与Swarm协作规范.md](docs/workflow/05-L级大型任务与Swarm协作规范.md) | 跨系统 L 级大版本分型、契约冻结与 `/teamwork`（Swarm）协作硬护栏 | 评估大版本（后三幕、跨省考据扇出、海外 DLC）或准备启用 Swarm 前 |
| [docs/ledger.html](docs/ledger.html) | 离线交互式项目总台账（浏览器直接打开） | 查询历史交付或任何任务收尾同步登记时 |
