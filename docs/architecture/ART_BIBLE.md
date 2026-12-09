# 《千禧淘金路》美术圣经与生图管线（`ART_BIBLE.md`）

> 核心理念：**去 AI 塑料感、零系统 Emoji、70% 靠工程配色/排版/矢量线条 + 30% 靠“参考图锚定 + 原生透明 WebP + 标准化裁切压缩”**。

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

## 二、Amux 双模型选型与参数速查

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
