# CLAUDE.md — 外部 Coding Agent 入口指针

本仓唯一工程规则正本为根目录 [AGENTS.md](./AGENTS.md)。动手修改任何代码前，请先完整阅读：
1. [AGENTS.md](./AGENTS.md)（架构边界、六条红线与双禁令）
2. 本次指派的工单文件 `docs/tasks/<TASK-ID>/BRIEF.md`（写域白名单与冻结契约）

**不可违背的底线**：交卷前必须跑通 `node scripts/check_repo.mjs`（Phase 0 搭建 `package.json` 后跑 `pnpm run check`；涉及界面/地图/样式改动加跑 `pnpm run smoke`），并将结果与未决问题写入对应 `REPORT.md`；**严禁自行合并 `dev`/`main`、严禁 `git push`、严禁改动工单白名单以外的文件**。
