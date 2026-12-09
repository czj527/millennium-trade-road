# 《千禧淘金路 / Millennium Trade Road》

> 回到 2000 年，揣着 ¥500 从你真实的老家县城出发——在跨越二十年（2000–2020）的中国真实舆图跑商史里，一边靠眼力与胆识从草根走到商帮巨贾，一边可自由经历安家立业的人间烟火，写下国运腾飞与小人物命运交织的二十年人生账本。

## 当前项目阶段

- **工程治理与工具链**：已完成 **v2.0 双平台异步游戏工作室**升级（Antigravity 定设计/契约/美术方向 + 白天 **Zcode / DeepSeek** 异步实施与硬门禁 + 晚间实玩验收），并接入 Amux 双生图模型管线。
- **代码进度**：立项设计案与架构规范（`v0.1.0-docs`）已就绪，即将启动 **Phase 0 最小可运行框架搭建**。
- **前序原型归档**：早期探索原型已只读归档于 `czj527/globe-flippers`（Tag `v0.1.0`），本仓直接继承其 2,030 座中国真实城镇编译底库（`public/data/`），以零历史包袱轻装启航。

## 核心文档索引

| 文档 | 定位 |
| :--- | :--- |
| [AGENTS.md](AGENTS.md) · [CLAUDE.md](CLAUDE.md) | 工程规范正本（v2.0）、三方分工、六条全局红线与外部 Agent 双禁令 |
| [docs/tasks/00-QUEUE.md](docs/tasks/00-QUEUE.md) | 白天异步任务队列、Zcode 派单指令模板与任务目录索引 |
| [docs/design/GDD-001-千禧淘金路核心设计案.md](docs/design/GDD-001-千禧淘金路核心设计案.md) | 核心游戏设计案（2000–2020 四幕结构、五年纪事与终局双轨、四季天气、2,030 城风物、可选人生支线、第一幕 Demo 边界） |
| [docs/architecture/ARCH-001-数据驱动框架与内容填充规范.md](docs/architecture/ARCH-001-数据驱动框架与内容填充规范.md) | 数据驱动框架与 8 大内容槽位 TS Schema、统一 DSL、Content Linter 门禁与 Phase 0–3 路线 |
| [docs/architecture/ART_BIBLE.md](docs/architecture/ART_BIBLE.md) | Direction A 暖色手账视觉圣经、零 Emoji 纪律与 Amux 双模型生图/裁切流程 |
| [docs/ledger.html](docs/ledger.html) | 离线交互式项目任务总台账（浏览器直接打开） |

## 工具链与日常起步

```powershell
# 1. 启用内置中文 commit-msg 格式校验钩子（首次克隆必跑）
git config core.hooksPath .githooks

# 2. 跑通仓内静态门禁（引擎纯净度 / 地理底库 / 资产体积 <=400KB / 无泄密追踪）
node scripts/check_repo.mjs

# 3. Phase 0 建立 package.json 后：
#    pnpm run check   # 静态门禁 + Content Linter + Vitest + tsc + Vite 构建
#    pnpm run smoke   # 无头 Playwright 自动跑通桌面/移动并截图至 .local-evidence/smoke/

# 4. 一键新建白天派给 Zcode 的工单与分支
.\scripts\New-TaskBrief.ps1 -TaskId TASK-20261209-02 -Slug phase0-seed-framework -Title "Phase 0 纯无头框架骨架与种子包" -CreateBranch

# 5. 美术生图（先复制 .env.example 到 .secrets/art.env 填好凭证）
python scripts/gen_art.py --help
```
