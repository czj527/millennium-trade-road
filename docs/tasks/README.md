# 任务流水与验收记录区（`docs/tasks/`）

存放《千禧淘金路 / Millennium Trade Road》M / L 级开发任务的开工卡、计划、工作者回执、阶段 `STATE.md` 交接与独立验收报告。

## 目录组织约定

- 每个 M / L 任务单独建立子目录：`docs/tasks/<TASK-YYYYMMDD-NN-简名>/`（如 `docs/tasks/TASK-20261205-01-phase0-framework/`）。
- 子目录内推荐文件：`计划与工单.md`、`STATE.md`、`验收报告.md`（模板见 [../workflow/03-可复制模板.md](../workflow/03-可复制模板.md)）。
- 浏览器验收产生的截图、trace 等大尺寸二进制产物统一放在仓库根目录 `.local-evidence/<task>/`（已被 `.gitignore` 忽略），不要直接提交进 `docs/tasks/`。
- 任意任务（S / M / L / 梳理 / 规范）完成后，同步更新总台账 [../ledger.html](../ledger.html)。
