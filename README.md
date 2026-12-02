# 《千禧淘金路 / Millennium Trade Road》

> 回到 2000 年，揣着 ¥500 从你真实的老家县城出发——在跨越二十年（2000–2020）的中国真实舆图跑商史里，一边靠眼力与胆识从草根走到商帮巨贾，一边可自由经历安家立业的人间烟火，写下国运腾飞与小人物命运交织的二十年人生账本。

## 当前项目阶段

- **状态**：立项与核心设计/架构基线已留档（`v0.1.0-docs`），**待启动 Phase 0 最小可运行框架搭建**。
- **前序原型归档**：早期探索原型已只读归档于 `czj527/globe-flippers`（Tag `v0.1.0`），本仓直接继承其最核心的 2,030 座中国真实城镇编译底库（`public/data/`）与成熟的双分支/多 Agent 工程治理规范，以零历史代码包袱轻装启航。

## 核心文档索引

| 文档 | 定位 |
| :--- | :--- |
| [docs/design/GDD-001-千禧淘金路核心设计案.md](docs/design/GDD-001-千禧淘金路核心设计案.md) | 核心游戏设计案（2000–2020 四幕结构、五年纪事与终局双轨、四季天气、2,030 城风物考据、二十年 NPC 人脉与随身手机、完全可选人生支线、第一幕 Demo 边界） |
| [docs/architecture/ARCH-001-数据驱动框架与内容填充规范.md](docs/architecture/ARCH-001-数据驱动框架与内容填充规范.md) | 工程框架与内容填充契约（引擎零剧本硬编码架构、统一条件/效果 DSL、8 大内容槽位 TS Schema、10 条自动化 Content Linter 门禁与 Phase 0–3 施工路线） |
| [AGENTS.md](AGENTS.md) | 仓库唯一工程规范入口、六条全局红线与按需文档路由 |
| [docs/ledger.html](docs/ledger.html) | 离线交互式项目任务总台账（浏览器直接打开） |

## 仓库内置资产（已就绪）

- `public/data/towns-cn.json`：全国 **2,030 座真实城镇**（T1=8, T2=83, T3=1939，0 缺失中文名，已校准天门/襄阳等历史地名误译）
- `public/data/towns-us.json` & `towns-ru.json` & `countries-meta.json`：为远期跨地区 2000–2020 DLC 预留的地理底库
- `scripts/build_world_data.py`：地理名录编译脚本
- `scripts/New-TaskWorktree.ps1` & `Remove-TaskWorktree.ps1`：并发开发兄弟目录 worktree 脚本（`..\mtr-wt\<task>`）
- `.githooks/commit-msg` & `.github/workflows/ci.yml`：中文规范提交钩子与 GitHub Actions 自动门禁

## 后续启动开发（Phase 0 起手式）

当你有时间启动开发时，按以下两步即可无缝开工：

```powershell
# 1. 启用内置中文 commit-msg 格式校验钩子（首次克隆必跑）
git config core.hooksPath .githooks

# 2. 从 dev 检出 Phase 0 特性分支（或使用 New-TaskWorktree.ps1 开兄弟工作树）
git checkout dev
git checkout -b feat/phase0-seed-framework
```

随后对照 [ARCH-001](docs/architecture/ARCH-001-数据驱动框架与内容填充规范.md) 第六节，先搭建 `src/types/` + `src/engine/` 骨架与 `_seed-minimal` 最小种子包，跑通全流程与 `Content Linter` 后，再分批填充第一幕（2000–2005）内容。
