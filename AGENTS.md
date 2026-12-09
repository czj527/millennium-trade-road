# 《千禧淘金路 / Millennium Trade Road》工程规范入口 · v2.0（双平台异步工作室）

> 本文件是唯一平台无关规则正本（兼容 Zcode/DeepSeek、Claude Code 与 Antigravity）。细节按需读 `docs/`，**禁止在未读本文件及对应 `BRIEF.md` 前直接改代码**。

---

## 一、三方协作分工（白天异步开发 · 晚上玩家验收）

| 角色 | 运行端 | 核心职责 | 严禁越界行为 |
| --- | --- | --- | --- |
| **制作人 / 主程 / 美术总监** | Antigravity（Gemini Pro） | 维护 `GDD-001` & `ARCH-001`、冻结契约、写 `docs/tasks/<id>/BRIEF.md`、维护 `ART_BIBLE.md`、审高危改动与视觉美观度 | — |
| **主力实现工程师** | 外部工具 **Zcode（DeepSeek）** | 按 `BRIEF.md` 在指定分支实施、搭建引擎/DSL/内容槽位与单测、跑通静态门禁 + 构建测试（涉 UI 加跑 `smoke`）、写 `REPORT.md` | 禁止自定玩法/公式、禁止改写未授权目录、禁止合并 `dev`/`main` 或 `git push` |
| **玩家 & 终审人** | 你本人（晚间回家） | 看 `REPORT.md` 与 `.local-evidence/smoke/` 截图 → `pnpm dev` 实玩 10 分钟 → 拍板合入 `dev` 与推送 | — |

---

## 二、工程架构与写入边界

| 目录 | 定位与职责 | 写入 / 引用约束 |
| --- | --- | --- |
| `src/types/` | 统一条件/效果 DSL（`dsl.ts`）、8 大内容槽位总契约（`scenario.ts`）与运行态（`state.ts`） | 阶段 0 冻结共享契约；修改跨端字段须先对齐（或记入 `BLOCKERS`）再实施 |
| `src/engine/` | 纯确定性无头仿真引擎（历法、天气、双层定价、三层物流、隐性 NPC 人脉、可选人生支线、五年纪事、存档与 Bot 压测） | **严禁引入** `react`、`react-dom`、`maplibre-gl`、`../ui/`、`../map/`、`../audio/` 或访问 `window.`/`document.`；**严禁硬编码**特定剧本/人物/年份逻辑（全部由 `ScenarioPack` + DSL 驱动） |
| `src/content/scenarios/` | 数据驱动剧本内容包（`_seed-minimal/` 空壳种子、`cn-2000/` 中国篇等） | 严格遵循 `ARCH-001` 8 大槽位契约并通过 `Content Linter` 门禁 |
| `src/map/` & `src/ui/` & `src/audio/` | MapLibre GL 现代地理舆图、随时代演进的手账/手机 UI 与 WebAudio 音效层 | 消费引擎接口与内容表；**严禁系统原生 Emoji 充当游戏图标**；杜绝高频全树无意义重渲染 |
| `public/data/` & `public/assets/` | 编译后的城镇地理底库、分省风物库（`towns-lore.json`）与统一矢量/WebP 美术资产 | `towns-cn.json`（2,030 城）由 `build_world_data.py` 编译；增补图片须经 `gen_art.py` + `process_art.py` 控体 ≤400 KB |
| `tests/` & `scripts/lint_content.ts` | Vitest 单元测试、经济硬不变量、Content Linter 10 条门禁与无头 Bot 压测 | 凡改经济公式、槽位契约、存档字段或批量填内容，必须保证门禁全绿 |
| `docs/` | `design/GDD-*`、`architecture/ARCH-*` & `ART_BIBLE.md`、`workflow/01..05`、`tasks/00-QUEUE.md` & `<id>/BRIEF+REPORT`、`ledger.html` | 严禁写入真实密钥；每完成一单更新 `REPORT.md` 与 `docs/ledger.html` |
| `.secrets/` · `.local-evidence/`（忽略） | 本地 API 密钥（`art.env`）、无头冒烟截图与配额记录（已入 `.gitignore`） | **严禁提交或泄露任何真实密钥** |

### 任务分级与分支/工作树策略

- **S（小改 / 热修 / 参数微调）**：从最新 `dev` 切出短命分支（`fix/*` / `feat/*` / `chore/*`），自测留一行记录。
- **M / L（中 / 大型玩法或跨阶段框架）**：先在 `docs/design/` 与 `docs/architecture/` 冻结设计/契约，按**可独立游玩的垂直闭环**切分任务包；需并行或隔离运行环境时，使用 `scripts/New-TaskWorktree.ps1` 在仓外兄弟目录 `..\mtr-wt\<task>` 开独立 worktree。

---

## 三、六条全局红线（所有 Agent 必守）

1. **只改 `BRIEF.md` 白名单内文件 & 零剧本硬编码**：`src/engine/` 严禁引入 UI/DOM/MapLibre 依赖，且严禁硬编码具体 NPC ID、商品 ID 或年份特例；禁止触碰未授权目录。
2. **经济不变量、双重隐私与零强制红线**：
   - 未访（`fog`）城镇严禁泄露精确商品报价；主要 NPC 交情严禁在 UI 直接透出数值进度条；
   - `lifeTracks` 人生支线保持 100% 可选零强制；修改 `GameState` 须保持 `sanitizeLoadedState` 向后兼容（`SAVE_VERSION = 4`）。
3. **交卷硬门禁（缺一不可）**：
   - 任何代码提交前必跑 `node scripts/check_repo.mjs`；Phase 0 搭建 `package.json` 后统一必跑 `pnpm run check`（静态纯度/资产 + Vitest/Content Linter + `tsc` + Vite 构建）；
   - 涉及 `src/ui/`、`src/map/`、`src/styles/` 改动必须加跑 `pnpm run smoke` 并生成 `.local-evidence/smoke/` 桌面/移动截图。
4. **遇歧义即停写 `BLOCKERS`，禁止脑补**：遇到工单未写明的接口字段、公式取舍或架构冲突，立刻停手把问题、选项与影响写进 `REPORT.md` 的 `待拍板事项（BLOCKERS）`，等人类晚上拍板。
5. **Git 线性历史与双禁令**：
   - 提交格式必须符合 `<type>(<scope>): <中文简述>`（≤50 字、末尾无句号，由 `.githooks/commit-msg` 校验）；
   - 外部 Agent 只在指定 `feat/*` / `fix/*` 分支提交，**严禁自行合入 `dev`/`main`，严禁 `git push`，严禁产生 `merge commit` 或使用 `--force`**。
6. **去 AI 味视觉洁净与实事求是**：禁止用系统原生 Emoji 充当游戏图标，新增美术先查 `ART_BIBLE.md`；未实测项一律写「未验」，只报最后一次编辑后实际运行过的命令与结果。

---

## 四、按需文档路由（不要每次全量通读）

| 文档 | 用途 | 何时才需要读 |
| --- | --- | --- |
| [docs/tasks/00-QUEUE.md](docs/tasks/00-QUEUE.md) | 白天异步任务队列与 Zcode 起手指令模板 | 派发或领取新任务时 |
| [docs/design/GDD-001-千禧淘金路核心设计案.md](docs/design/GDD-001-千禧淘金路核心设计案.md) | 2000–2020 四幕设计、五年纪事、四季天气、2,030 城风物、第一幕 Demo 边界 | 启动玩法设计、内容填充或规划前 |
| [docs/architecture/ARCH-001-数据驱动框架与内容填充规范.md](docs/architecture/ARCH-001-数据驱动框架与内容填充规范.md) | 引擎与内容解耦拓扑、DSL 契约、8 大槽位 TS Schema、Content Linter 与 Phase 0–3 | 搭建 Phase 0 框架或编写任意内容槽位前 |
| [docs/architecture/ART_BIBLE.md](docs/architecture/ART_BIBLE.md) | Direction A 去 AI 味视觉圣经、零 Emoji 原则与 Amux 双模型生图/裁切流程 | 新增或精修美术/图标/立绘前 |
| [docs/workflow/01-工作流与Git纪律.md](docs/workflow/01-工作流与Git纪律.md) · [02](docs/workflow/02-阶段开发与独立验收.md) · [03](docs/workflow/03-可复制模板.md) | 分支与 worktree 纪律、白天异步+晚间验收闭环、`BRIEF`/`REPORT`/`GDD` 可复制模板 | 建分支、开单、写回执或合并前 |
| [docs/workflow/04-游戏技术基线与踩坑清单.md](docs/workflow/04-游戏技术基线与踩坑清单.md) | 经济约束、MapLibre 拾取兜底、存档兼容、门禁与 Amux 生图 CLI 技术基线 | 改动核心系统或排障前 |
| [docs/workflow/05-L级大型任务与Swarm协作规范.md](docs/workflow/05-L级大型任务与Swarm协作规范.md) | 大版本分型、契约冻结与 Swarm 护栏 | 评估跨省批量考据或后三幕大版本前 |
| [docs/ledger.html](docs/ledger.html) | 离线交互式项目总台账（浏览器直接打开） | 查历史交付或任务收尾同步登记时 |
