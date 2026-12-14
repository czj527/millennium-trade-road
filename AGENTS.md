# 《千禧之梦》工程规范入口 · v2.2（滚动规划 × 双重验收）

> **暂定名说明**：项目内部定名 **《千禧之梦》**（原案名《千禧淘金路》，仓库目录/GitHub 暂保留 `millennium-trade-road` 不折腾路径）。**发售前复议备忘**：Steam 已于 2026-01 发售中式梦核独游《千禧梦》（*Millennium Dream*），若未来对外上架需重新评估正式书名。
> **作品定位**：以经商奔波为驱动形式的**文学性年代群像作品**（无强制单一主线），自由打捞当年奋斗、蛮荒生长的中国与各色人物。无工期压迫，以审美与打磨品质为最高优先级。
> 本文件是唯一平台无关规则正本（兼容 Zcode / DeepSeek-V4.1-Flash、Claude Code 与 Antigravity）。细节按需读 `docs/`，**禁止在未读本文件及对应 `BRIEF.md`（S 级小改除外）前直接改代码**。

---

## 一、三模型协作分工与掌舵节奏

| 角色 | 运行端 / 模型 | 核心职责 | 严禁越界行为 |
| --- | --- | --- | --- |
| **策划 / 主程 / 美术总监 / 文案总编剧** | Antigravity（**Gemini 4 Neon**） | 维护 `GDD-001` / `ARCH-001` / `ART_BIBLE.md` / `WRITING_BIBLE.md`、冻结 `src/types/` 与核心验收测试骨架、写 `BRIEF.md`、**搭首版 UI 视觉骨架**、**主笔核心剧情/NPC/拜年/纪事文案**、审 diff 并输出合入前终审简报 | — |
| **联调执行 / 文案副笔** | Antigravity（**Gemini 4 Hydrogen**） | 复杂交互接线与 MapLibre 拾取、Playwright `smoke` 截图联调与终端排障、晚间在线小步快跑迭代；照《文案圣经》**每次 10–15 条小批次**扩写日常事件、新闻与重点城市风物志 | 禁止大批量一口气生成上百条同质化文案 |
| **可选视觉单品专员（按需）** | Antigravity `/swarm`（**Claude Opus 5.5 Medium**） | 仅在 1–2 轮可一次性定型的聚焦 UI/SVG 视觉单品上点状使用（如复古手机外壳、成套矢量图标） | 第三方额度极紧（实测约 2 轮后触发 `429`，且面板余量显示可能滞后）；严禁分配多轮联调或长返工任务 |
| **白天异步施工工程师** | 外部工具 **Zcode（DeepSeek-V4.1-Flash）** | 按 `BRIEF.md` 在指定分支实施规格明确的引擎/工具代码、单测、**把 Gemini 定稿文案录入 TS 内容槽位**、整理客观地理/特产事实初表、跑通门禁并回填 `REPORT.md` | **严禁直接撰写或改写玩家可见的剧情/对话/风物/短信文案**；禁止自定玩法/公式、禁止越权改目录、禁止合并 `dev`/`main` 或 `git push` |
| **玩家 & 终审人** | 你本人 | 仅在「派单前」「合入前」两个刹车点看《1 分钟人话速览》拍板，阶段试玩核心手感与文案去 AI 味，掌握合并与推送权 | — |

### 掌舵机制：1 分钟人话速览 + 双刹车点

- **按需在顶部附《1 分钟人话速览》**（仅当回复**专业性高、复杂度高或篇幅较长**时使用，日常简短问答直接回复、不必每轮硬套；附带时 ≤15 行、少用代码名与术语，技术细节放下方按需展开）：
  1. **本轮目标**：一句话说清解决什么问题；
  2. **能力变化**：现在多了什么能做的、还不能做什么；
  3. **AI 替你暂定的选择**：凡文档未写死、AI 暂定下来的规则或体验口径；
  4. **代码位置**：在隔离副本 / 开发分支 / `dev`，主仓是否干净；
  5. **风险与未测项**：只写会影响玩家或后续开发的点；
  6. **现在要你做什么**：收口成 1 个明确动作或选择题。
- **状态流转与双重验收**（杜绝“AI 跑通门禁 = 制作人已满意”）：
  - **`已落 dev · 待你验收`**：AI 跑通自动门禁并合入 `dev`，看板归入「待你验收」，附**人工验收/试玩清单**；**不得提前标为 `已验收`**。
  - **`已验收`**：仅在制作人打开 [docs/ledger.html](docs/ledger.html) 勾选体验/审美项并反馈确认后转入；`main` 仅定期从 `已验收` 节点线性快进。
- **滚动规划与极致小切片护栏**：不提前锁死远期整条路线，看板固定四列 **`想法池 → 下一步（硬限 1–2 项）→ 待你验收 → 已验收`**。无工期压力但不无限摊大饼：**先立工具台、美术基调与叙事容器，再把 2000 年极小切片（约 8–10 座真城、2 位核心人物、1 轮四季与春节）打磨到高完成度，确认灵魂后再铺全量**。
- **内部开发工具边界**：只建设**只读审阅、游戏内导演调试、人工批注导出与自动体检**工具（正本永远是 Git 内的 `.ts` / `.json`），**严禁演变为重型写回式表单 CMS 或独立数据库后台**。
- **派单前刹车（开工 Gate）**：M / L 级任务写完 `BRIEF.md` 后，先展示 5 行人话版（做完多什么 + 关键规则），确认后再派发或大改。
- **合入前刹车（收工 Gate）**：无论中间返工几轮，最终合成**一页终审简报**，同步更新 [docs/ledger.html](docs/ledger.html) 与 [docs/PROGRESS.md](docs/PROGRESS.md)（3–5 行简记）。

---

## 二、工程架构与写入边界

| 目录 | 定位与职责 | 写入 / 引用约束 |
| --- | --- | --- |
| `src/types/` | 统一条件/效果 DSL（`dsl.ts`）、8 大内容槽位总契约（`scenario.ts`）与运行态（`state.ts`） | 阶段 0 冻结共享契约；修改跨端字段须先对齐（或记入 `BLOCKERS`）再实施 |
| `src/engine/` | 纯确定性无头仿真引擎（历法、天气、双层定价、三层物流、隐性 NPC 人脉、可选人生支线、五年纪事、存档与 Bot 压测） | **严禁引入** `react`、`react-dom`、`maplibre-gl`、`../ui/`、`../map/`、`../audio/` 或访问 `window.`/`document.`；**严禁硬编码**特定剧本/人物/年份逻辑（全部由 `ScenarioPack` + DSL 驱动） |
| `src/content/scenarios/` | 数据驱动剧本内容包（`_seed-minimal/` 空壳种子、`cn-2000/` 中国篇等） | 严格遵循 `ARCH-001` 8 大槽位契约并通过 `Content Linter` 门禁 |
| `src/map/` & `src/ui/` & `src/audio/` | MapLibre GL 现代地理舆图、随时代演进的手账/手机 UI 与 WebAudio 音效层 | 消费引擎接口与内容表；**严禁系统原生 Emoji 充当游戏图标**；杜绝高频全树无意义重渲染 |
| `public/data/` & `public/assets/` | 编译后的城镇地理底库、分省风物库（`towns-lore.json`）与统一矢量/WebP 美术资产 | `towns-cn.json`（2,030 城）由 `build_world_data.py` 编译；增补图片走双通道（Antigravity 内置 `image-generator` / Nano Banana 3 主力精修，或 `gen_art.py` 调 Amux `gpt-image-2.6` 批量/动图兜底）并统一裁边压至 WebP ≤400 KB |
| `tests/` & `scripts/lint_content.ts` | Vitest 单元测试、经济硬不变量、Content Linter 10 条门禁与无头 Bot 压测 | 凡改经济公式、槽位契约、存档字段或批量填内容，必须保证门禁全绿 |
| `docs/` | `ledger.html`（制作人唯一主控看板）、`PROGRESS.md`（极简 AI/Git 日志）、`design/`、`architecture/`、`workflow/01..05`、`tasks/` | 严禁写入真实密钥；**S 级小改**免开 `BRIEF`/`REPORT`，同步 `ledger.html` + `PROGRESS.md` 一行即可；**M/L 级**补齐 `BRIEF`/`REPORT` |
| `.secrets/` · `.local-evidence/`（忽略） | 本地 API 密钥（`art.env`）、无头冒烟截图与配额记录（已入 `.gitignore`） | **严禁提交或泄露任何真实密钥** |

### 任务分级与分支/工作树策略

- **S（小改 / 热修 / 手感与文案微调）**：从最新 `dev` 切出短命分支（`fix/*` / `feat/*` / `chore/*`），**免开重型工单**，自测后在 `ledger.html` 与 `PROGRESS.md` 留简短记录。
- **M / L（中 / 大型玩法或跨阶段框架）**：先在 `docs/design/` 与 `docs/architecture/` 冻结设计/契约，按**可独立游玩的垂直闭环**切分任务包；需并行或隔离运行环境时，使用 `scripts/New-TaskWorktree.ps1` 在仓外兄弟目录 `..\mtr-wt\<task>` 开独立 worktree。

---

## 三、六条全局红线（所有 Agent 必守）

1. **只改 `BRIEF.md` 白名单内文件 & 零剧本硬编码**：`src/engine/` 严禁引入 UI/DOM/MapLibre 依赖，且严禁硬编码具体 NPC ID、商品 ID 或年份特例；禁止触碰未授权目录。
2. **经济不变量、双重隐私与零强制红线**：
   - 未访（`fog`）城镇严禁泄露精确商品报价；主要 NPC 交情严禁在 UI 直接透出数值进度条；
   - `lifeTracks` 人生支线保持 100% 可选零强制；修改 `GameState` 须保持 `loadOrSanitizeState` 向后兼容（`SAVE_VERSION = 4`）。
3. **交卷硬门禁（缺一不可）**：
   - 任何代码提交前必跑 `node scripts/check_repo.mjs`；Phase 0 搭建 `package.json` 后统一必跑 `pnpm run check`（静态纯度/资产 + Vitest/Content Linter + `tsc` + Vite 构建）；
   - 涉及 `src/ui/`、`src/map/`、`src/styles/` 改动必须加跑 `pnpm run smoke` 并生成 `.local-evidence/smoke/` 桌面/移动截图。
4. **遇歧义即停写 `BLOCKERS`，禁止脑补**：遇到工单未写明的接口字段、公式取舍或架构冲突，立刻停手把问题、选项与影响写进 `REPORT.md` 的 `待拍板事项（BLOCKERS）`，等人类晚上拍板。
5. **Git 线性历史与双禁令**：
   - 提交格式必须符合 `<type>(<scope>): <中文简述>`（≤50 字、末尾无句号，由 `.githooks/commit-msg` 校验）；
   - 外部 Agent 只在指定 `feat/*` / `fix/*` 分支提交，**严禁自行合入 `dev`/`main`，严禁 `git push`，严禁产生 `merge commit` 或使用 `--force`**。
6. **去 AI 味视觉/文案洁净与实事求是**：禁止用系统原生 Emoji 充当游戏图标，新增美术先查 `ART_BIBLE.md`；**玩家可见文案统一由 Gemini 分级主笔，严禁交给 DeepSeek 直出**，规避 AI 八股、套话与同质化（Phase 1 起受 `WRITING_BIBLE.md` 与 `lint:content` 约束）；未实测项一律写「未验」，只报最后一次编辑后实际运行过的命令与结果。

---

## 四、按需文档路由（不要每次全量通读）

| 文档 | 用途 | 何时才需要读 |
| --- | --- | --- |
| [docs/ledger.html](docs/ledger.html) | **制作人唯一离线主控看板**（人工验收清单 + 反馈一键复制 + 滚动四列 + 历史台账，浏览器直接双击打开） | 制作人日常看进度、勾验收项，或每单收尾同步登记时 |
| [docs/PROGRESS.md](docs/PROGRESS.md) | 极简纯文本时间线（每单追加 3–5 行，主要供 AI 与 Git 快速回溯） | 新会话快速掌握历史脉络或任务收尾简记时 |
| [docs/tasks/00-QUEUE.md](docs/tasks/00-QUEUE.md) | Zcode 派单指令模板与当前待派单索引 | 准备向 Zcode 派发异步代码/搬运单时 |
| [docs/design/GDD-001-千禧淘金路核心设计案.md](docs/design/GDD-001-千禧淘金路核心设计案.md) | 2000–2020 四幕设计、五年纪事、四季天气、2,030 城风物、文学叙事定位（保留原文件名防断链） | 启动玩法设计、内容填充或规划前 |
| [docs/architecture/ARCH-001-数据驱动框架与内容填充规范.md](docs/architecture/ARCH-001-数据驱动框架与内容填充规范.md) | 引擎与内容解耦拓扑、DSL 契约、8 大槽位 TS Schema、Content Linter 与框架分层 | 编写工具台、扩展契约或编写任意内容槽位前 |
| [docs/architecture/ART_BIBLE.md](docs/architecture/ART_BIBLE.md) | v2.0「胶片交通图志」× 2000–2020 四幕时代显影滤镜、零 Emoji 原则与双通道生图（Nano Banana 3 + Amux `gpt-image-2.6`） | 新增、重塑或精修美术/UI/滤镜/图标/立绘前 |
| [docs/workflow/01-工作流与Git纪律.md](docs/workflow/01-工作流与Git纪律.md) · [02](docs/workflow/02-阶段开发与独立验收.md) · [03](docs/workflow/03-可复制模板.md) | 分支与 worktree 纪律、异步+验收闭环、`BRIEF`/`REPORT`/`GDD` 可复制模板 | 建分支、开 M/L 单、写回执或合并前 |
| [docs/workflow/04-游戏技术基线与踩坑清单.md](docs/workflow/04-游戏技术基线与踩坑清单.md) | 经济约束、MapLibre 拾取兜底、存档兼容、门禁与生图 CLI 技术基线 | 改动核心系统或排障前 |
| [docs/workflow/05-L级大型任务与Swarm协作规范.md](docs/workflow/05-L级大型任务与Swarm协作规范.md) | 大版本分型、契约冻结与 Swarm 护栏 | 评估跨省批量考据或大型并行重构前 |
