# Zcode 异步派单模板与活跃队列（`docs/tasks/00-QUEUE.md`）

> **日常看进度、勾人工验收项、扔灵感，请直接双击打开 [docs/ledger.html](../ledger.html)**（唯一制作人总控看板）。本文件仅保留 **Zcode 派单指令模板** 与 **当前活跃任务简表**，避免多处重复抄写。
> **分工红线**：Zcode（`DeepSeek-V4.1-Flash`）仅承接规格明确的引擎/工具/单测与**定稿文案入槽搬运**，**严禁直接撰写或改写玩家可见文案**。

---

## 一、复制即用的 Zcode 派单指令模板

```text
请先阅读根目录 AGENTS.md（v2.2），再严格按照 docs/tasks/<TASK-DIR>/BRIEF.md 在分支 <branch> 上实施。
改动仅限 BRIEF 授权的文件白名单；严禁直接撰写或改写玩家可见的剧情/对话/风物/短信文案；遇到文档未写明的接口/字段/数值歧义，立刻停手并在 docs/tasks/<TASK-DIR>/REPORT.md 的「待拍板事项（BLOCKERS）」说明，不要自行拍板。
完成后必须跑通 pnpm run check（若涉及 src/ui、src/map 或 src/styles 须加跑 pnpm run smoke 并附截图路径），在 REPORT.md 顶部先写「0. 1 分钟人话速览」（≤15 行），再附改动清单、命令原始输出与未验项。
严禁合并 dev/main，也严禁执行 git push。
```

---

## 二、当前活跃任务（已验收归档见 [ledger.html](../ledger.html)）

| Task ID | 任务主题 | 执行端 | 分支 | 当前状态 | 入口 |
| --- | --- | --- | --- | --- | --- |
| `TASK-20261210-01` | Phase 0B：极简可玩壳（地图 + 旧手账 UI + 绿屏手机 + 音效） | Antigravity `/swarm` | `dev`（`936e89f`） | **已落 dev · 待你验收** | [REPORT.md](./TASK-20261210-01-phase0b-playable-shell/REPORT.md) |
| `TASK-20261210-02` | Step 1+2：《千禧之梦》定名、流程瘦身、制作人总控看板升级与视觉定调样片 | Antigravity（Neon + `image-generator`） | `dev`（`6ecc605`） | **已验收（暂定方向，后续继续降 AI 味）** | [ledger.html](../ledger.html) · [ART_BIBLE.md](../architecture/ART_BIBLE.md) |
| `TASK-20261210-03` | Step 3：内部创作审阅台 `/studio.html`（含 21 年年表与 4 方向试片对比）+ 导演调试台 + 文案圣经/切片前置包 | Antigravity（主控 + 双通道生图） | `feat/dev-studio-workbench` | **待你验收** | [ledger.html](../ledger.html) · [HANDOFF](./HANDOFF-20261210.md) |
| `TASK-20261213-01` | 创作立场与 2000 切片验证目标收口（`GDD-001 v1.3` / `SLICE-2000 v0.2`） | Codex + ZCode（Antigravity 已整理提交） | `feat/dev-studio-workbench`（`8338134`） | **已提交特性分支 · 待审阅** | [REPORT.md](./TASK-20261213-01-design-intent-slice-gate/REPORT.md) |
| `TASK-20261210-04` | Step 4：主界面「胶片交通图志 v2.0（柔和水彩）」重塑与双形态文学叙事舞台 | Antigravity（主控） | `feat/literary-shell-v2`（`0979027`） | **待你验收（未合入 dev）** | [REPORT.md](./TASK-20261210-04-literary-shell-v2/REPORT.md) |

> **快捷开单脚本（仅 M / L 级需要；S 级小改免开单）**：
> `.\scripts\New-TaskBrief.ps1 -TaskId TASK-YYYYMMDD-NN -Slug short-slug -Title "任务标题" -CreateBranch`
