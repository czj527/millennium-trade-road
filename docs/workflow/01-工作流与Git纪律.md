# 01｜工作流与 Git 纪律（v2.0）

> 面向 **Antigravity（制作人/审阅）+ Zcode/DeepSeek（白天异步编码）+ 晚间人类拍板** 的单仓双分支 Git 流程。

---

## 1. 分支模型（`main` / `dev` + 单任务短命分支）

| 分支 | 定位 | 权限与合入规则 |
| --- | --- | --- |
| `main` | 稳定可玩里程碑基线 | 仅接受已验收 `dev` 的 `--ff-only` 快进合入并打 Tag（如 `v0.1.0-docs`、`v0.2.0-phase0`）；**严禁直开发或直推** |
| `dev` | 日常集成主干 | 每晚人类确认无误后，由特性分支 `rebase dev` + `--ff-only` 线性合入；Push 自动触发 GitHub Actions CI |
| `feat/<task>` / `fix/<task>` / `chore/<task>` | 单任务开发分支 | 从最新 `dev` 检出，白天交由 Zcode/DeepSeek 实施并在该分支提交 |

---

## 2. 普通分支 vs 兄弟目录 Worktree

1. **绝大多数单线白天任务**：直接从最新 `dev` 切出短命分支（或直接用 `New-TaskBrief.ps1 -CreateBranch` 一键建分支）：
   ```powershell
   git checkout dev
   git pull --ff-only origin dev
   git checkout -b feat/phase0-seed-framework
   ```
2. **主工作区保持运行调试或需并发开发**：使用脚本在兄弟目录 `..\mtr-wt\<task>` 开独立 worktree（注意另起 Vite 时错开默认端口）：
   ```powershell
   .\scripts\New-TaskWorktree.ps1 -TaskName phase0-seed-framework
   # 验完合入后再安全回收：
   .\scripts\Remove-TaskWorktree.ps1 -TaskName phase0-seed-framework
   ```

---

## 3. 中文提交规范（全平台统一钩子）

首次在某台机器克隆后运行一次：
```powershell
git config core.hooksPath .githooks
```
[`.githooks/commit-msg`](../../.githooks/commit-msg) 对所有平台（Antigravity、Zcode、命令行）强制校验：
- 格式：`<type>(<scope>): <中文简述>`
- `type`：`feat` | `fix` | `docs` | `style` | `refactor` | `perf` | `test` | `chore` | `revert` | `build` | `ci`
- 常用 `scope`：`core` | `dsl` | `engine` | `market` | `travel` | `weather` | `npc` | `life` | `scenario` | `map` | `ui` | `phone` | `audio` | `geo` | `lore` | `art` | `save` | `lint` | `test` | `docs` | `ci` | `workflow`
- `subject` 必须用中文、长度 `1~50` 字符、**末尾不加句号**。

---

## 4. 外部 Agent 双禁令与晚间合入卡点

1. **外部编码 Agent（Zcode / DeepSeek）双禁令**：
   - **只能**在分配的任务分支提交，**严禁**切回 `dev`/`main` 执行合并；
   - **严禁**主动执行 `git push`；
   - 交卷前必须跑通 `node scripts/check_repo.mjs`（Phase 0 起为 `pnpm run check`；改 UI/地图加跑 `pnpm run smoke`）。
2. **晚间人类终审双卡点**：
   - 先确认 `REPORT.md` 门禁全绿 + 截图/实玩正常；
   - 经你确认后执行线性合入（禁止 `merge commit`）：
     ```powershell
     git checkout feat/<task>
     git rebase dev
     git checkout dev
     git merge --ff-only feat/<task>
     ```
   - 再次确认后执行 `git push origin dev`（里程碑时再快进 `main` 并打 Tag 推送）。
