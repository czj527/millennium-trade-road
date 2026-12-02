# 01｜工作流与 Git 纪律（v1.0）

> 借鉴 MMM `v1.2` 双卡点与线性历史规范，适配《千禧淘金路 / Millennium Trade Road》单仓私有 GitHub 工程。

---

## 1. 分支模型（`main` / `dev` + 短命特性分支）

| 分支 | 定位 | 保护与合入规则 |
| --- | --- | --- |
| `main` | 稳定可玩里程碑基线 | 只接受来自已充分验收 `dev` 的线性快进合入；合入后打语义化 Tag（如 `v0.1.0`、`v0.2.0`）；**严禁直接开发或直推** |
| `dev` | 日常集成主干 | 各 S / M / L 任务完成并验证后，先 `rebase dev` 再 `--ff-only` 线性合入；Push 自动触发 GitHub Actions CI（`pnpm test` + `pnpm run build`） |
| `feat/<task>` / `fix/<task>` / `docs/<task>` / `chore/<task>` | 单任务开发分支 | 从最新 `dev` 检出，单任务闭环后线性合入 `dev` 并按需清理 |

---

## 2. 普通分支 vs 兄弟目录 Worktree

1. **常规 S 级修改 / 单线功能开发**：
   ```powershell
   git checkout dev
   git pull --ff-only origin dev
   git checkout -b fix/mobile-topbar-wrap
   ```
2. **M / L 并行或主工作区保持运行（如 `pnpm dev` 常驻 `5173`）**：
   使用仓内配套脚本在兄弟目录 `..\mtr-wt\<task>` 创建隔离工作树，避免污染当前未提交状态或与兄弟目录共享同一仓库元数据：
   ```powershell
   # 开启独立 worktree（自动基于 dev 建分支 feat/<TaskName>）
   .\scripts\New-TaskWorktree.ps1 -TaskName story-chapter-2 -InstallDeps

   # 完成后在确认无未提交改动的前提下安全回收（保留分支与 docs/tasks 记录）
   .\scripts\Remove-TaskWorktree.ps1 -TaskName story-chapter-2
   ```
   - 严禁多人/多 Agent 在同一目录并行写同一批文件；若在 `..\mtr-wt\` 下另起 Vite，注意 `--port` 错开默认的 `5173`。

---

## 3. Git 提交规范（中文 Subject + 原子提交）

仓库已内置 [`.githooks/commit-msg`](../../.githooks/commit-msg) 钩子，首次在某台机器克隆或初始化后执行一次即可启用本地强校验：

```powershell
git config core.hooksPath .githooks
```

### 提交格式
```text
<type>(<scope>): <中文简述>

[可选正文：说明动机、公式调整原因或与旧行为差异，每行建议不超过 72 字符]

[可选页脚：BREAKING CHANGE / Closes #issue]
```

- **必填 `<type>`**：`feat` | `fix` | `docs` | `style` | `refactor` | `perf` | `test` | `chore` | `revert` | `build` | `ci`
- **推荐游戏 `<scope>`**：
  - `core`：全局框架与入口配置
  - `engine`：纯仿真引擎、时钟、寻路与状态流转
  - `market`：定价公式、供需库存、黑市与特产委托
  - `map`：MapLibre 图层、拾取与路线可视化
  - `ui`：抽屉、弹窗、列表、响应式布局与主题样式
  - `story`：开篇/章节剧情、NPC 好感与对话事件
  - `content`：商品/载具/地契/奇遇数据表
  - `geo`：2,030 城镇地理名录编译与省市修正
  - `art`：WebP 资产管线与 manifest
  - `save`：存档字段、版本迁移与兼容性
  - `test` / `docs` / `ci` / `workflow`
- **`<subject>` 硬规定**：**统一使用中文**，长度 `1~50` 字符，**末尾不加句号**，做到“一次提交只做一件事”。
  - 合法示例：`feat(market): 新增跨城特产行情传闻卡片`
  - 合法示例：`fix(map): 修复高分屏下小城镇点击拾取偏移`
  - 非法示例：`feat: update market.`（英文/带句号，会被钩子拦截）

---

## 4. 线性合入与双卡点规则（重要）

1. **禁止产生 `merge commit`**：
   ```powershell
   # 1) 在特性分支上对齐最新 dev
   git checkout feat/story-chapter-2
   git rebase dev

   # 2) 切回 dev 线性快进合入（严禁普通 merge）
   git checkout dev
   git merge --ff-only feat/story-chapter-2
   ```
2. **两道停下询问卡点**：
   - **卡点 A（合入 `dev` / `main` 前）**：必须先确认本地 `pnpm test` 与 `pnpm run build` 全绿（M/L 须含独立验收结论），然后**停下来请用户明确确认**再执行 `rebase` + `--ff-only`；
   - **卡点 B（`git push` 到 GitHub 前）**：推送 `origin/dev` 或 `origin/main` 与 Tag 前，**必须再次停下来请用户确认**（除非用户当次已明确一次性授权两步）。
   - 严禁 `--force` 强推 `main` 或 `dev`。
