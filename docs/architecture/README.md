# 架构与框架规范区（`docs/architecture/`）

存放《千禧淘金路 / Millennium Trade Road》的数据驱动框架规范、内容槽位契约、状态机梳理、经济模型推演与数据管线说明。

## 当前基线文档

- [ARCH-001-数据驱动框架与内容填充规范.md](ARCH-001-数据驱动框架与内容填充规范.md)（v1.0 框架与内容契约基线）

## 目标工程四层地图（Phase 0 按此搭建）

| 层级 | 目录 | 关键职责 |
| --- | --- | --- |
| 契约与 DSL 层 | `src/types/` | `dsl.ts`、`scenario.ts`、`state.ts`（8 大槽位契约与统一条件/效果 DSL） |
| 无头仿真引擎层 | `src/engine/` | `index.ts`、`dslRunner.ts`、`calendar.ts`、`weather.ts`、`market.ts`、`travel.ts`、`npcContacts.ts`、`life.ts`、`chronicle.ts`、`storage.ts`、`botRunner.ts` |
| 剧本内容包层 | `src/content/scenarios/` & `public/data/` | `_seed-minimal/` 最小种子、`cn-2000/` 中国篇配置表、`towns-cn.json` 与 `towns-lore.json` |
| 舆图、手机与视听层 | `src/map/`、`src/ui/`、`src/audio/` | MapLibre 语义缩放舆图、随时代换代手机壳与手账 UI、WebAudio 轻量音效 |

- 所有跨系统重构或新玩法梳理文档请沉淀在此，严禁写入任何敏感凭证或本地私钥。
