# 《千禧淘金路》美术圣经与双通道生图管线（`ART_BIBLE.md`）

> 核心理念：**去 AI 塑料感、零系统 Emoji、70% 靠工程配色/排版/矢量线条 + 30% 靠“参考图锚定 + 原生透明资产 + 标准化裁切压缩”**。
> 生产工具：**Antigravity 内置 `image-generator`（Nano Banana 3，2026-12-08 发布）** + **Amux CLI `gpt-image-2.6`（`flare` / `sunburst`）** 双通道互补；UI 代码与手工矢量单品可选 `Claude Opus 5.5 (Medium)` 点状攻坚。

---

## 一、视觉基线：暖色年代手账 × 2000–2020 媒介演进

1. **基础色板（与地图/手账 UI 统一）**：
   - 宣纸暖底 `#F6EFE2` / 卡片浅底 `#FCF8EF` / 精灵提示统一纸底 `#F7F1E3`
   - 棕墨主线 `#241E18` / 次级墨 `#5D5043` / 辅助墨 `#887A6A`
   - 赤陶印章红 `#C94F38` · 森林青 `#1F7A5E` · 琥珀金 `#C4821E` · 靛青水系 `#24586E`
2. **四条不可妥协的视觉洁净铁律**：
   - **严禁使用系统原生 Emoji**（如 `🥾🚲📦`）充当按钮、商品或状态图标——轻量图标优先使用统一 `1.5px` 棕墨描边 SVG（或由生图脚本 `--format svg` 生成后再精修）。
   - **禁止“无参考单张盲抽”**：生成同类商品/人物/建筑时，必须通过 `--ref` 传入手绘棕墨水彩参考图锚定笔触与线宽。
   - **严禁生成伪汉字与边框**：提示词一律要求 `NO text, NO price tags, NO letters, NO border frames, NO drop shadows on background`；文字一律由前端字体排版叠加。
   - **单文件体积严格 ≤ 400 KB**（由 `scripts/check_repo.mjs` 强校验）：商品/头像图标建议压缩至 **≤ 80 KB**，章节插画 **≤ 250 KB**。
3. **2000–2020 随身手机与界面风味切换**：
   - 第一幕（2000–2005）：BP 机 / 诺基亚黑白点阵短信风，绿底液晶 `#9BB78D` 辅以牛皮纸手账；
   - 第二幕（2006–2010）：塞班彩屏机与早期网页门户卡片；
   - 第三/四幕（2011–2020）：智能机移动资讯卡片与热搜雷达（纯 CSS/SVG 切换外壳与状态色，无需为 UI 皮肤重画大量位图）。

---

## 二、双通道生图与视觉模型选型速查

### 2.1 双通道总览（按场景互补选用）

| 工具 / 通道 | 模型 | 突出强项 | 成本与调用方式 | 推荐负责资产 | 当前核验状态 |
| --- | --- | --- | --- | --- | --- |
| **Antigravity 内置 `image-generator` 子代理** | **Google Nano Banana 3**（2026-12-08 发布） | 对象级局部编辑、**3–6 层图层拆分**、多轮角色/画风一致性、原生透明 RGBA PNG 与**分层 SVG**、最高 8K 放大 | 直接由 Antigravity 发起子代理调用，走当前套餐生图额度，交互精修零配置 | **主力精修**：7 大 NPC / 主角跨 20 年同脸演进立绘、16:9 五年纪事插画（可利用分层做微视差）、关键商品母版参考图 | 公开能力已核实；**本机账号首张实测待跑**（启用前先出 1 张到 `.local-evidence/` 确认透明底与分层回传形态） |
| **Amux 网关 CLI（`scripts/gen_art.py`）** | **OpenAI `gpt-image-2.6`**（`flare` / `sunburst`） | `flare` 出图快、`sunburst` 细节稳、支持**原生透明 WebP** 与**原生动态 GIF**、支持 1~16 张 `--ref` | 本地调 `https://gateway.amux.ai/v1`（密钥在 `.secrets/art.env`），**$0.01/张**，自带 **180 次/日**配额熔断与 `--trim --resize` | **批量 / 备选**：大批量商品脚本跑图、需要轻量动态 GIF 时、或 Antigravity 生图额度紧张时兜底 | `--dry-run` 与离线 `--postprocess-only` 已通 |
| **Antigravity `/swarm` 代码视觉专员（非生图）** | **Claude Opus 5.5 (`medium`)** | 纯代码 `1.5px` 手绘风 SVG 图标集、复古硬件 CSS 外壳与排版质感极强 | 仅在 `/swarm` 中按需临时指定 1 个聚焦切片 | **点状精修**：Phase 0B 已用其产出 47 枚图标与 `MTR-2000` 绿屏随身机；后续可用于塞班/智能机外壳等关键单品 | **已实测（第三方额度极紧）**：约 2 轮主力写码/修 bug 后第 3 轮即触发 `429`（约 4.5h 重置），且 `swarm models` 百分比可能滞后于实时耗尽；**严禁分配多轮联调或长任务** |

> **合规与落盘统一要求**：
> - Nano Banana 3 产出默认嵌入 SynthID 隐形水印与 C2PA 元数据；无论使用哪家生图，Steam 上架前均须按平台规则统一披露 AI 生成资产。
> - 无论产出源自 `image-generator` 还是 `gen_art.py`，进入 `public/assets/` 前都须经 `scripts/process_art.py`（或 `--trim --resize`）统一裁边并压为 WebP（图标/头像 `≤ 80 KB`、插画 `≤ 250 KB`、门禁硬上限 `≤ 400 KB`）。

### 2.2 Amux `gpt-image-2.6` 参数速查

本地通过 `https://gateway.amux.ai/v1` 调用（真实密钥仅放 `.secrets/art.env`，**每日上限保护 180 次**；两款模型计费同为 **$0.01/张**）：

| 模型 ID（脚本简写） | 定位与特点 | 建议参数 | 适用《千禧淘金路》场景 |
| --- | --- | --- | --- |
| `gpt-image-2.6-flare`（`--model flare`） | 出图快，适合探构图、试配色、批量出草稿 | `quality=medium`、`complexity=medium/high` | 初期构图摸索、2×2 商品草稿、批量图标初筛 |
| `gpt-image-2.6-sunburst`（`--model sunburst`） | 细节极高、文字/结构稳定性强、参考图保真度高 | `quality=high`、`complexity=high`、`input_fidelity=high` | **正式定稿**：主角跨二十年年龄/着装演化立绘、7 大 NPC 肖像、16:9 五年纪事/时代插画 |

> 协议说明：未传 `--ref` 时调用 `POST /v1/images/generations`；传入 1~16 张 `--ref` 时自动切换为 multipart `POST /v1/images/edits`，支持原生 `background=transparent` + `output_format=webp`（自带真 Alpha 透明通道，或按需输出 `svg` / `gif`）。

---

## 三、一步到位生图 + 自动去边压体积流水线

`scripts/gen_art.py` 已内置 `--trim`（裁去多余透明边并保留安全边距 `--pad 12`）与 `--resize <px>`（高质量 Lanczos 等比缩放重存 WebP）：

```powershell
# 1. 快速试稿（Flare，成本低速度快）
python scripts/gen_art.py --model flare --quality medium --preset commodity `
  --prompt "Year 2000 classic Chinese red floral thermos flask, warm editorial watercolor travel-journal icon" `
  --trim --resize 512 --out .local-evidence/art-raw/thermos_draft.webp

# 2. 定稿输出（Sunburst + 参考图锁画风 + 自动裁边缩放到 512px WebP，体积可压至 <80KB）
python scripts/gen_art.py --model sunburst --quality high --input-fidelity high --preset commodity `
  --ref path/to/reference_icon.webp `
  --prompt "Year 2002 classic metallic MP3 player with wired earbuds, matching exact sepia ink line weight of reference" `
  --trim --resize 512 --out public/assets/commodities/mp3_player.webp

# 3. 若一次生成了 2x2 拼图想自动切分去纸底为 4 张独立 WebP，使用 process_art.py：
python scripts/process_art.py --help

# 4. 运行静态门禁确认无超大图片（<=400KB）且格式合规
node scripts/check_repo.mjs
```
