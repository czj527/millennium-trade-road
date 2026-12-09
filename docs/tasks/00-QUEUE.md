# 白天异步任务队列（`docs/tasks/00-QUEUE.md`）

> **开工前**：先向制作人展示 5 行人话确认卡。**分工提醒**：Zcode（DeepSeek-V4.1-Flash）仅承接规格明确的引擎/工具/单测与**定稿文案入槽搬运**，**严禁直接撰写或改写玩家可见文案**；UI 主视觉骨架与联调由 Antigravity（Neon / Hydrogen）主导。

---

## 一、复制即用的 Zcode 派单指令模板

开新任务时，先把下方 `<TASK-DIR>` 与 `<branch>` 换成下表中的实际值，整段贴给 Zcode 即可：

```text
请先阅读根目录 AGENTS.md（v2.1），再严格按照 docs/tasks/<TASK-DIR>/BRIEF.md 在分支 <branch> 上实施。
改动仅限 BRIEF 授权的文件白名单；严禁直接撰写或改写玩家可见的剧情/对话/风物/短信文案；如遇到文档未写明的接口/字段/数值歧义，立刻停止并在 docs/tasks/<TASK-DIR>/REPORT.md 的「待拍板事项（BLOCKERS）」说明，不要自行拍板。
完成后必须跑通 pnpm run check（若涉及 src/ui、src/map 或 src/styles 须加跑 pnpm run smoke 并附上截图路径），在 docs/tasks/<TASK-DIR>/REPORT.md 顶部先填写「0. 1 分钟人话速览」（≤15 行，少用代码术语），再附改动清单、命令原始输出与未验项。
严禁合并 dev/main，也严禁执行 git push。
```

---

## 二、任务状态流转看板

| Task ID | 任务主题 | 执行端 | 分配分支 | 当前状态 | 工单 / 依据入口 |
| --- | --- | --- | --- | --- | --- |
| `TASK-20261202-01` | 归档旧仓并建立新仓、`GDD-001` 与 `ARCH-001` 基线 | Antigravity | `main / dev` | 已完成 | [ledger.html](../ledger.html) |
| `TASK-20261209-01` | 升级 v2.0 双平台异步工作流、门禁、冒烟、Amux 生图与开单脚手架 | Antigravity | `chore/async-studio-v2` | 已完成（已合入 `dev`） | [ledger.html](../ledger.html) |
| `TASK-20261209-02` | Phase 0A：纯无头引擎骨架、DSL、`_seed-minimal` 种子包与门禁 | Zcode（DeepSeek-V4.1-Flash）实施 + Antigravity（Neon）终审收口 | `feat/phase0a-engine-seed` | 已完成（已合入 `dev`） | [BRIEF.md](./TASK-20261209-02-phase0a-engine-seed/BRIEF.md) · [REPORT.md](./TASK-20261209-02-phase0a-engine-seed/REPORT.md) |
| `TASK-20261210-01` | Phase 0B：极简可玩壳（MapLibre 舆图 + 手账 + 黑白手机 + 音效） | Antigravity `/swarm`（Neon 主视觉 / Opus 5.5 图标与手机试点 / Hydrogen 脚手架·地图·QA，第 3 轮 429 热切 Hydrogen 收尾） | `feat/phase0b-playable-shell` | 已完成（已合入 `dev`） | [BRIEF.md](./TASK-20261210-01-phase0b-playable-shell/BRIEF.md) · [REPORT.md](./TASK-20261210-01-phase0b-playable-shell/REPORT.md) |
| `TASK-20261210-02` | Phase 1 前置：《文案圣经》+ `lint:content` 去 AI 味预警 + Nano Banana 3 首张盲测 + `cn-2000` 骨架 | Antigravity（Neon 定调/文案圣经 + `image-generator` 盲测；Zcode 仅承接词表脚本与客观数据槽位） | `feat/phase1-cn2000-prep` | 待开工（下一单） | [GDD-001](../design/GDD-001-千禧淘金路核心设计案.md) · [ART_BIBLE.md](../architecture/ART_BIBLE.md) |

> **快捷开单脚手架**：在 PowerShell 运行 `.\scripts\New-TaskBrief.ps1 -TaskId TASK-20261209-02 -Slug phase0-seed-framework -Title "Phase 0 纯无头框架骨架与种子包" -CreateBranch` 可一键生成工单骨架与分支。
