# 多组外部派单模板与活跃队列（`docs/tasks/00-QUEUE.md`）

> **日常看进度、勾人工验收项、扔灵感，请直接双击打开 [docs/ledger.html](../ledger.html)**（唯一制作人总控看板）。本文件保留 **3D 组（GPT 6.3 Astra）** 与 **引擎组（Zcode / DeepSeek）** 的复制即用派单指令模板及当前活跃任务索引。
> **分工铁律**：3D 组专注低模像素 3D 资产与动画；引擎组（DeepSeek）仅承接纯算法/工具/单测与定稿数据搬运，**严禁撰写或改写玩家可见文案**。

---

## 一、复制即用：3D 场景与着色器组派单模板（GPT 6.3 Astra）

```text
请先阅读根目录 AGENTS.md（v3.0）、docs/architecture/ARCH-002-Godot4架构与5组接口契约.md（重点 §3 3D_ASSET_SPEC）与 docs/architecture/ART_BIBLE.md（v3.0），再严格按 docs/tasks/<TASK-DIR>/BRIEF.md 在分支 <branch> 上实施。
务必严守 Low-Poly 低模 + 64-128 px/m 整数像素贴图（Nearest、零 Mipmap、无损 PNG）铁律，严禁写实高光塑料感与伪汉字；所有节点名、相机锚点、AnimationPlayer 片段名与 3 个 SubViewport 材质槽位名必须与 ARCH-002 一字不差。
严禁触碰 godot/scripts/core/、godot/data/、src/ 与玩家可见文案；遇规格歧义立刻停手写入 REPORT.md 的 BLOCKERS。
完成后跑通 node scripts/check_repo.mjs、python scripts/check_pixel_art.py 与 Godot 4.7.2 无头测试及 --capture-preview 实机截图，严禁合并 dev/main 或 git push。
```

## 二、复制即用：引擎与集成开发组派单模板（Zcode / DeepSeek-V4.1-Flash）

```text
请先阅读根目录 AGENTS.md（v3.0）与 docs/architecture/ARCH-002-Godot4架构与5组接口契约.md（重点 §4 平移对照表），再严格按 docs/tasks/<TASK-DIR>/BRIEF.md 在分支 <branch> 上实施。
改动仅限 BRIEF 授权白名单；godot/scripts/core/ 所有脚本必须 extends RefCounted 且零 Node/SceneTree/剧本硬编码；严禁直接撰写或改写玩家可见的剧情/对话/风物/短信文案；遇歧义立刻停手写入 docs/tasks/<TASK-DIR>/REPORT.md 的「待拍板事项（BLOCKERS）」。
完成后必须跑通 node scripts/check_repo.mjs、Godot 4.7.2 无头单测（--headless --path godot res://tests/test_runner.tscn）与 pnpm run check，在 REPORT.md 顶部附 1 分钟人话速览与原始输出。
严禁合并 dev/main，也严禁执行 git push。
```

---

## 三、当前活跃任务队列（历史已验收见 [ledger.html](../ledger.html)）

| Task ID | 任务主题 | 负责专业组 / 执行端 | 分支 | 当前状态 | 入口 |
| --- | --- | --- | --- | --- | --- |
| `TASK-20261214-01` | **Godot 4 + 像素低模 3D 案头底座、5 组协作规范与可运行实机原型** | 总控组（Gemini 4 Neon） | `feat/godot4-pixel3d-foundation` | **待你验收（可双击 Godot 4.7.2 实玩）** | [REPORT.md](./TASK-20261214-01-godot4-pixel3d-foundation/REPORT.md) · [ARCH-002](../architecture/ARCH-002-Godot4架构与5组接口契约.md) |
| `TASK-20261214-02` | **3D 组首单**：2000 年像素低模 3D 时代书桌精细 `.glb` 资产与骨骼翻页/展图动画 | 3D 场景与着色器组（**GPT 6.3 Astra**） | `feat/godot4-3d-desk-2000`（待切） | **待拍板派单（已备齐 BRIEF）** | [BRIEF.md](./TASK-20261214-02-3d-desk-assets-gpt/BRIEF.md) |
| `TASK-20261214-03` | **引擎组首单**：将 `src/engine/` 12 个纯算法模块与 Bot 压测无损平移至 `godot/scripts/core/` | 引擎与集成开发组（**Zcode / DeepSeek**） | `feat/godot4-core-engine-port`（待切） | **待拍板派单（已备齐 BRIEF）** | [BRIEF.md](./TASK-20261214-03-godot-core-port-deepseek/BRIEF.md) |
| `TASK-20261213-01` | 创作立场与 2000 切片体验验证目标收口（`GDD-001 v1.3` / `SLICE-2000 v0.2`） | 总控 / 策划（已整理提交） | `feat/dev-studio-workbench`（`8338134`） | **待你审阅确认** | [REPORT.md](./TASK-20261213-01-design-intent-slice-gate/REPORT.md) |
| `TASK-20261210-04` | （历史 Web 原型归档参考）Step 4 胶片水彩网页壳 | Antigravity（主控） | `feat/literary-shell-v2`（`f774075`） | **已停止扩写 · 留档参考** | [REPORT.md](./TASK-20261210-04-literary-shell-v2/REPORT.md) |

> **快捷开单脚本（仅 M / L 级需要；S 级小改免开单）**：
> `.\scripts\New-TaskBrief.ps1 -TaskId TASK-YYYYMMDD-NN -Slug short-slug -Title "任务标题" -CreateBranch`
