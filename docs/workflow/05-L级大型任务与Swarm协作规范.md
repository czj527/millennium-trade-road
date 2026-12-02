# 05｜L 级大型任务与 Swarm 协作规范（v1.0）

> 裁剪自 MMM `v0.1` L 级与 `/teamwork`（Swarm）试行规范，专为《千禧淘金路 / Millennium Trade Road》单仓 + 可选兄弟目录 Worktree 场景定制。仅在承接跨多子域大特性（如 US/RU 新国家资料片、社交系统、核心框架大重构）或准备启用 Swarm 时阅读。

---

## 一、大型任务分型（先判拆 M，再走 L）

| 类型 | 特征 | 推荐策略 |
| --- | --- | --- |
| **A. 可独立解耦的多子域大需求** | 例如“新增 10 个成就 + 一章支线 + 3 辆载具”各自边界独立 | 先在 `docs/design/` 冻结共享类型接口，再拆为多个独立 M 级任务逐个验收合入 `dev`，避免长寿分支冲突 |
| **B. 强耦合跨系统大特性** | 例如开放 `US` 跨洋/本土版本、社交排行榜、或重构整套地图+经济循环 | **阶段 0 契约冻结 + 滚动纵切 + 段内并行**：先定死 TS 类型、存档迁移策略与经济公式，再拆 3~5 个可游玩闭环段推进 |
| **C. 全仓批量机械修改 / 巡检** | 例如全商品表补字段、全组件检查 i18n 漏键 | 使用 `run_workflow` 脚本批处理扇出，无需开 Swarm |

---

## 二、Swarm（`/teamwork`）单仓 5 条硬护栏

1. **角色与写域白名单零重叠**：
   - 推荐 **1 主控（Coordinator）+ 2~4 名 Worker**，按工程分层划定写入白名单：
     - `engine-worker`：只写 `src/engine/`、`tests/`
     - `content-worker`：只写 `src/content/`、`public/data/`、`scripts/`
     - `ui-map-worker`：只写 `src/map/`、`src/components/`、`src/styles/`
   - **禁止**两名 Worker 在同一工作树写入同一个文件；若存在跨模块并行冲突风险，使用 `scripts/New-TaskWorktree.ps1` 为冲突方开启独立 `..\mtr-wt\<worker>` 工作树（此时使用 `workspace: "inherit"` + 显式目录隔离最稳妥；若让 Swarm 使用 `share`/`branch`，切记 `kill` 会删除对应隔离目录，必须先收拢分支再销毁）。
2. **独占运行资源严格串行**：
   - 本地 `5173` 开发服务器（`pnpm dev`）、全量生产构建（`pnpm run build`）、`scripts/build_world_data.py` 与 Playwright 浏览器实测，仅授权主控或唯一指定集成者在联调窗口串行执行，避免多 Worker 同时读写产物或抢端口。
3. **契约先冻结，变动先 `@coordinator`**：
   - `src/types/state.ts` 与 `src/types/scenario.ts` 由阶段 0 先冻结。实施中若必须改字段名或签名，立刻停写并在消息板 `@coordinator` 与受影响端对齐后再改，不许私自改类型导致对方构建爆炸。
4. **独立验收必须用干净 `verifier`（严禁 `fork` 开发群）**：
   - 全程围观消息板的 Worker 已带有开发者思维盲区。段末验收时，必须先让编码 Worker 停写并合并提交到候选分支，再**新拉一个未 `fork` 的干净 `verifier`**（或外部 `browser` 子代理），只喂给它定稿 GDD、验收表与运行端口做实测。
5. **段末收口即停 & 线性收拢**：
   - 阶段验完并写好 `docs/tasks/<task>/STATE.md` 后，先确认所有改动已提交并安全合入候选分支，再 `kill` 本阶段编码 Worker 停等 `/compact`；合入 `dev` 与推送远端前仍严格执行双卡点询问用户。

---

## 三、Worker Brief 可附护栏模板

```markdown
【《千禧淘金路》Swarm 协作红线】
1. 严格写域：仅允许修改分配给你的目录白名单：<填写具体路径>，严禁触碰 `prototypes/` 与白名单外文件。
2. 引擎纯洁性：`src/engine/` 严禁引入 React / DOM / MapLibre；未访城镇保持 `fog` 零价格泄露。
3. Git 纪律：严禁自行合并 `dev`/`main`、严禁 `git push`、严禁产生 merge commit；提交使用中文 subject（≤50 字无句号）。
4. 契约冲突先沟通：需修改 `src/types/` 或跨端字段时，停写并 `@coordinator` 对齐。
5. 独占资源串行：勿并发启动多个 `5173` Vite 服务或抢跑全量 `pnpm run build`（由集成/主控统一排期）。
6. 只报自测：汇报改动文件、命令原始输出与未验项，不替验收签字。
```
