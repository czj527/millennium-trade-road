# Art Direction (SSOT) — 《千禧淘金路》晴昼海湾精细像素与克制大气光影规范

> **状态说明（唯一美术基准 / SSOT）**：本文档已于 2026-12-23 更新为当前生产资产与渲染管线的唯一事实来源（SSOT）。早期的 v1「8 色纯夜景 320×42 灰盒原型」规范（旧 `src/render/sprites.ts` 阶段）已废弃归档，不再作为扩城或美术验收依据。

---

## 1. 核心视觉定位与画风基线

- **主题气质**：阳光通透、有生活烟火气的现代海湾小城（骑楼批发城、夜市灯笼街、潮汐集装箱港与灯塔、玻璃湾现代科技园），默认时段为 **晴昼海湾 (`sunlit`)**，并支持 **暖金午后 (`golden`) / 港湾黄昏 (`dusk`) / 星夜霓虹 (`night`)** 四时段动态光影流转。
- **技术路线**：**高清源图确定性降采样 + 统一共享调色板量化 + 手术级手工自发光遮罩 + WebGL2 4-Pass 像素光影管线**。
- **桌面防干扰红线**：默认常驻 `168px` 底栏与 `32px` 静默条必须满足高 DPI 锐利（`sharpPixelUv` + 整数缩放，无闪烁/糊边）、暗色桌面夜间不刺眼。

---

## 2. 调色板与自发光预算

| 资产集 | 路径 | 色彩上限 | 作用 |
| --- | --- | --- | --- |
| **横版实景道路图集** | `public/assets/lab-a/` (`sprites.png` + `tiles.png`) | **94 色统一海湾共享调色板**（82 建筑/载具主色 + 12 海岸植被/路面扩展色） | `168px` 底栏与全窗底部实景跟车视角 |
| **海湾大地图图集** | `public/assets/pack-ai/` (`sprites.png`) | 共享晴昼海湾调色板 | `640×360` 策略地图五座核心地标（四城 + 工坊） |
| **代码像素模块** | `roomRenderer.ts` / `corridorRenderer.ts` / `mapDistricts.ts` | 严格绑定 `src/render/lighting.ts` 四时段色板 | 224×112 侧视个人小屋、2D 走廊全景、地图产业设施 |

### 自发光遮罩纪律（`*_emissive.png`）
1. **严格限定发光区**：只允许玻璃窗格、灯笼球心、灯塔灯室、霓虹招牌与车灯发光；禁止在石膏墙柱、屋瓦或人物皮肤上出现阈值伪影。
2. **办公桌面亮度克制**：建筑立面（尤其玻璃幕墙类建筑如 `road.glass`）夜间亮窗占比控制在 **35%–42%**，并混合暖琥珀与冷青办公光、保留未开灯暗窗以维持层次，禁止整栋均亮抢戏。

---

## 3. 透视、比例与描边统一规则

1. **视角统一**：
   - **横版道路 (`lab-a`) & 走廊 (`corridorRenderer`) & 小屋 (`roomRenderer`)**：严格 2D 正侧视立面，脚底锚点（`anchorY = height`）对齐地面/人行道基准线。
   - **策略大地图 (`pack-ai` + `mapCanvas.ts`)**：`map.alley`、`map.night`、`map.tidal`、`map.glass`、`map.factory` **全部采用统一正立面微俯视像素视角**，禁止混入 30° 等轴斜俯视建筑造成贴纸拼贴感。
2. **建筑与载具比例（`lab-a` 逻辑像素）**：
   - 载具：`vehicles.trike` (`76×46`) < `vehicles.microvan` (`86×60`) < `vehicles.boxTruck` (`112×63`)；
   - 建筑：二层骑楼 (`108×110` / `110×112`)、夜市小吃店 (`94×115`)、光伏工坊 (`134×95`)、潮汐港 (`154×121`)、玻璃湾 (`112×118`)。
3. **前景辨识度与描边**：
   - 前景活动载具与主角由渲染层（`pixelRoadEngine.ts` 的 `stampFgOutlined` 与 `corridorRenderer.ts`）统一加 **1px 深海蓝黑轮廓 (`#141E2E`)**，确保在写实骑楼与夜景前余光一眼可辨。
   - `640×360` 像素地图离屏画布禁止使用抗锯齿矢量 `ctx.arc` / `ctx.ellipse` / `createRadialGradient`，统一使用整数像素对齐的 `pixelRing` / `pixelEllipse` / `pixelGlowPool` 与 `brush`/`disk` 原语。

---

## 4. 100% 仓库内可复现的资产构建管线

所有源图均随仓库归档于 `art-src/lab-a/`（严禁脚本硬编码作者本机临时目录）：

```bash
# 1. 重建横版实景道路图集（public/assets/lab-a/sprites.png, tiles.png, *_emissive.png, manifest.json）
python scripts/build_lab_a_assets.py

# （可选）输出 2x 昼夜自发光核验拼图到指定临时目录
python scripts/build_lab_a_assets.py --preview-dir tmp/art-previews

# 2. 同步大地图玻璃湾正立面地标（public/assets/pack-ai/sprites.png, manifest.json）
python scripts/update_pack_ai_glass.py
```

### 源图清单（`art-src/lab-a/`）
- 载具：`vehicles_trike.jpg`、`vehicles_microvan.png`、`vehicles_box_truck.png`
- 建筑：`road_alley1.jpg`、`road_alley2.jpg`、`road_night.jpg`、`road_factory.jpg`、`road_tidal.jpg`、`road_glass.png`

---

## 5. 渲染管线与性能分档（与 `DESIGN.md` 对齐）

- **WebGL2 4-Pass 管线 (`src/render/pixelRoadEngine.ts`)**：`albedo + emissive` 分离渲染，片元着色器内用 `sharpPixelUv`（`fwidth` 边界约束）保证 Windows 125% / 150% DPI 像素锐利不闪烁；支持关闭着色器降级为轻省电 Canvas 模式。
- **帧率与功耗约束**：
  - 完整经营窗：`24–60 FPS`；
  - `168px` 常驻底栏：`24–30 FPS`（低功耗档 `15 FPS`）；
  - `32px` 静默条 / 商业数据工作台 / 老板键隐藏态：**`0 FPS` 零画布渲染**。
