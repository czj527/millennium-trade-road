# 白天异步任务队列（`docs/tasks/00-QUEUE.md`）

> 白天派单给外部 Agent（**Zcode / DeepSeek**），晚上回家只看 `REPORT.md` + `.local-evidence/smoke/` 截图并试玩 10 分钟验收。

---

## 一、复制即用的 Zcode 派单指令模板

开新任务时，先把下方 `<TASK-DIR>` 与 `<branch>` 换成下表中的实际值，整段贴给 Zcode 即可：

```text
请先阅读根目录 AGENTS.md，再严格按照 docs/tasks/<TASK-DIR>/BRIEF.md 在分支 <branch> 上实施。
改动仅限 BRIEF 授权的文件白名单；如遇到文档未写明的接口/字段/数值歧义，立刻停止并在 docs/tasks/<TASK-DIR>/REPORT.md 的「待拍板事项（BLOCKERS）」说明，不要自行拍板。
完成后必须跑通 node scripts/check_repo.mjs（Phase 0 起改为 pnpm run check；若涉及 src/ui、src/map 或 src/styles 须加跑 pnpm run smoke 并附上截图路径），将改动清单、命令原始输出与未验项写入 docs/tasks/<TASK-DIR>/REPORT.md。
严禁合并 dev/main，也严禁执行 git push。
```

---

## 二、任务状态流转看板

| Task ID | 任务主题 | 执行端 | 分配分支 | 当前状态 | 工单 / 依据入口 |
| --- | --- | --- | --- | --- | --- |
| `TASK-20261202-01` | 归档旧仓并建立新仓、`GDD-001` 与 `ARCH-001` 基线 | Antigravity | `main / dev` | 已完成 | [ledger.html](../ledger.html) |
| `TASK-20261209-01` | 升级 v2.0 双平台异步工作流、门禁、冒烟、Amux 生图与开单脚手架 | Antigravity | `chore/async-studio-v2` | 已完成（已合入 `dev`） | [ledger.html](../ledger.html) |
| `TASK-20261209-02` | Phase 0A：纯无头引擎骨架、DSL、`_seed-minimal` 种子包与门禁 | 已派单 Zcode | `feat/phase0a-engine-seed` | 进行中（契约已冻结） | [BRIEF.md](./TASK-20261209-02-phase0a-engine-seed/BRIEF.md) |
| `TASK-20261210-01` | Phase 0B：极简可玩壳（MapLibre 舆图 + 手账 + 黑白手机 + 音效） | 计划派单 Zcode | `feat/phase0b-playable-shell` | 排队中（待 0A 合入） | [ARCH-001 第六节](../architecture/ARCH-001-数据驱动框架与内容填充规范.md) |

> **快捷开单脚手架**：在 PowerShell 运行 `.\scripts\New-TaskBrief.ps1 -TaskId TASK-20261209-02 -Slug phase0-seed-framework -Title "Phase 0 纯无头框架骨架与种子包" -CreateBranch` 可一键生成工单骨架与分支。
