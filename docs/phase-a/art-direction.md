# Phase A Art Direction — Parallel New-City Night Freight Line

Scope: the controlled Phase A visual sample implemented in `src/render/sprites.ts`.
It covers one 320 × 42 logical pixel night-freight strip with two city skyline
variants, one electric cargo tricycle with its seated rider, road and sidewalk
furniture, one small factory, and a six-emblem goods palette. Everything is drawn
with Canvas 2D `fillRect` calls in integer-aligned pixel blocks. There are no
external images, fonts, logos, UI text, emoji, or engine/game-state imports.

This is **code-native prototype art**, not a finished hand-painted production set.
See "What is actually included" at the end for the honest inventory and limits.

---

## 1. Palette

Eight colours only. No gradients, transparency, glows, or colours outside this
table are used anywhere in the module.

| Token | Hex | Role in the strip |
| --- | --- | --- |
| `ink` | `#111c23` | Deep night sky base, far foreground, spoked wheel interior |
| `nightTeal` | `#1e3940` | Far skyline blocks, cool shadows, secondary metalwork, roof trims |
| `roadSlate` | `#34484a` | Asphalt, sidewalk band, factory walls, cargo body, steel highlights |
| `amber` | `#e3aa59` | Lit windows, lane dashes, lamps, helmet, cargo accents, crane lights |
| `ember` | `#cf7651` | Tail lights, beacons, warm secondary accents, awnings, ring stripes |
| `rice` | `#e7dfc5` | Moon, bright stars, parcel stamp, face, window glints, label marks |
| `mutedTeal` | `#69a99a` | Cool windows, rider jacket, lifebuoy/ribs, foreground tufts, smoke head |
| `outline` | `#0a1217` | Near-skyline silhouettes, all borders, tyres, frames, foreground lip |

Restraint rules used by the sample:

- Warm light is a sparse accent on a mostly ink / night-teal field. Windows light
  roughly 38–50% of their grid cells; far-layer windows are cool pixels only.
- `amber` marks where the eye should go first: windows, lane dashes, the rider's
  helmet, cargo accents, and the factory bays.
- `ember` is the secondary pulse: beacons, tail light, harbor signal, container
  corners, cloth layer.
- `outline` fills the near skyline rather than using a mid tone, so the lit
  windows and the moon read as light shapes at small display size.

---

## 2. Grid, units, and anchors

- Logical canvas: **320 × 42 px** (`LOGICAL_WIDTH`, `LOGICAL_HEIGHT`).
- All drawing coordinates are snapped with `Math.round`; every mark is a whole
  number of logical pixels. No sub-pixel strokes, no arcs, no gradients.
- **16 px macro grid**: building footprints and props are anchored to 16 px
  columns in a repeating **160 px** world tile (= 10 columns). Near-skyline
  blocks sit on column-aligned `x` positions with 2 px alleys between them.
  The factory is **48 px wide** (3 × 16) and 24 px tall; the goods emblems are
  **16 × 16**; the tricycle bounding box is **32 px wide** (2 × 16) with a
  16 px-tall vehicle body plus roof cargo/rider rising above it (24 px total
  height). Vertical proportions are compacted to 4 px steps because the whole
  strip is only 42 rows tall; widths and footprints keep the 16 px rhythm.
- Animation and small details use 1 px steps inside those modules (windows,
  rivets, ribs, roof steps), which is what keeps the strip crisp at 4× scale.
- Vertical layout (rows, 0-indexed from the top):

| Rows | Content |
| --- | --- |
| 0–25 | Sky, stars, moon, far skyline, near skyline (city baseline `HORIZON_Y = 26`) |
| 26–27 | Sidewalk slab band with seams every 16 px (`roadSlate`) |
| 28 | Curb shadow line (`outline`) |
| 29 | Gutter line (`nightTeal`) |
| 30–36 | Asphalt (`roadSlate`); amber lane dashes on row 33 (8 on / 12 off) |
| 37 | Lower road edge (`outline`); tricycle wheel baseline sits here (`ROAD_BASE_Y = 37`, bottom-exclusive) |
| 38–41 | Dark foreground lip (`ink`) with broken teal line and small reeds |

- Baselines are **bottom-exclusive**: an asset at `baseY` occupies rows up to
  `baseY - 1`.
  - Sidewalk props and factory: `WALK_BASE_Y = 28` (the factory's base row is 27).
  - Tricycle: `ROAD_BASE_Y = 37` (wheel bottom row is 36).
- Horizontal scrolling uses one world unit in logical pixels:
  - stars drift `0.12×`, far skyline `0.35×`, near skyline `0.65×`,
    sidewalk props/road `1.0×`, foreground lip `1.25×`.
  - World tiles wrap every 160 px; road dashes wrap every 20 px; sidewalk seams
    every 16 px. All wrap arithmetic handles negative offsets.

---

## 3. Composition and layer order

Side-view only, no top-down or 3/4 views. The strip is composed as horizontal
bands, with the tricycle as the single warm focal figure on the road.

1. **Sky** — `ink` field; a 17-entry fixed star field (some entries blink
   through `frame`), two 5 px sparkle crosses, one rice crescent moon at
   `width - 34`.
2. **Far skyline** — quiet `nightTeal` blocks with sparse 1 px `mutedTeal`
   windows, occasional roof tanks, masts, steps and a silo.
3. **Near skyline** — `outline` silhouettes with 2 × 2 amber / muted-teal
   windows, roof-top signs, antennas and beacons.
4. **Road band** — lighter sidewalk slab strip (rows 26–27), curb/gutter lines,
   `roadSlate` asphalt, amber lane dashes, dark foreground lip.
5. **Sidewalk props** (`drawRoadside`) — street lamps plus variant furniture.
6. **Factory** (`drawFactory`) — 48 × 24 sawtooth landmark with smoke.
7. **Tricycle + rider** (`drawTrike`) — 32 × 24, facing right by default.

Recommended manual layer order:
`drawCityBackdrop → drawRoad → drawRoadside → drawFactory → drawTrike`.
Drawing the factory after the props lets its opaque silhouette naturally hide
props inside its footprint. `drawScene` wraps everything and instead skips
props inside the factory's x-range by default.

### City variants

| Variant | Index | Real-world label | Signature silhouettes | Roadside furniture |
| --- | --- | --- | --- | --- |
| `market` | `0` | 巷口批发城 / 东街货场 (wholesale quarter) | Stepped parapets, a rooftop route billboard with a pixel arrow (no text), water tank, antenna masts, a three-bay wholesale shed with lit loading bays, neon strips, tall set-back block | Gooseneck lamp, amber/slate crate stack, round waybill signpost, ribbed barrel |
| `harbor` | `1` | 潮汐港 / 旧码头仓区 (dock quarter) | Container stacks, a gantry crane with trolley, cable and hanging container, portal legs, quay warehouse, outline control tower with a lit glass band and antenna, crane beacons | Gooseneck lamp, amber/ember signal post, ember-and-rice lifebuoy post, small container stack |

`CityVariantInput` accepts `'market' | 'harbor'` as well as `0 | 1`, matching
`sceneVariant` in `src/core/balance.ts` (0 = `alley` / `night`, 1 = `tidal` / `glass`).

### Tricycle and rider

- Bounding box **32 × 24**: vehicle body occupies the lower 16 px (local rows
  8–23); cargo boxes and rider rise above it. Wheel centres are local (7, 20)
  and (24, 20) with 7 px wheels that touch row 36 on the road.
- Facing right by default (`facing: 'left'` mirrors the whole sprite and moves
  the tail-light override to local column 29).
- Identity elements: amber helmet with ember stripe, rice face with a single
  ink eye, muted-teal jacket with a rice reflective band, road-slate trousers
  and dark boots; road-slate cargo box with night-teal top band, amber
  stripe, a 4 × 3 rice/amber parcel stamp and muted-teal seam; amber crate and
  teal parcel on the roof; ember tail light; amber 2 × 2 headlamp.
- Motion loop (`frame`): wheels alternate plus/diagonal spokes each frame and
  carry an amber hub; whole body bobs up 1 px when `frame % 4 === 1`; the
  tail light goes dark for ticks 24–31 of each 32-tick cycle.
- `drawDriver(ctx, x, baseY, frame, { facing })` draws only the seated rider in
  the same 32 × 24 tricycle frame (same anchor and bob as `drawTrike`). It is
  an overlay for `drawTrike(..., { driver: false })`, not a standing character.

### Small factory

- 48 × 24 px, anchor `(x, baseY)` with `baseY` at `WALK_BASE_Y` in the strip.
- Three sawtooth roof teeth with amber vertical glazing slits; road-slate walls
  with night-teal trim bands; three 8 × 6 window bays with amber/rice panes and
  dimmed lower panes; low wall sign blocks (abstract colour chips, no lettering);
  a brick-pattern chimney with ember/amber hazard bands; a 3-bay annex with a
  lit roll-up door, office window and a two-pixel parcel.
- Animated smoke: three soft puffs (muted teal → night teal) rise
  `baseY - 24 + 5` upward and drift right across a 9-tick loop; the cap beacon
  blinks amber/ember across 24 ticks. With a three-argument call
  `drawFactory(ctx, x, y)`, `frame` defaults to `0` and the plume is static.

### Goods emblem palette

Six 16 × 16 stamps with transparent backgrounds, drawn by `drawGoodsEmblem` or
in one strip by `drawGoodsPalette` (116 × 16 px at the default 4 px gap):

| Kind | Motif | Main colours |
| --- | --- | --- |
| `rice` | Tied sack with stamped label | rice, amber, ember, mutedTeal |
| `tea` | Lidded caddy tin with leaf mark | mutedTeal, amber, rice, ember |
| `textile` | Three folded cloth layers | ember, rice, mutedTeal, amber |
| `hardware` | Eight-tooth cog with dark hub | amber, rice, roadSlate, ember |
| `electronics` | Handheld terminal with lit screen and antenna | mutedTeal, amber, rice, ember |
| `produce` | Crate of two citrus fruits with leaves | amber, ember, rice, mutedTeal |

These six stamps are a Phase A sample palette (the design brief caps the sample
at 4–6 icons). They are intentionally not typed against `GoodId` in `src/core/`
and do not yet cover all eight core goods; mapping a good to an emblem (or
adding stamps) is a renderer/UI decision.

---

## 4. Scaling and legibility (160–172 CSS px)

- Target display height is **160–172 CSS px**. The logical height is 42 px, so
  **4× nearest-neighbour scaling gives 168 CSS px** — squarely inside the range.
  At 4× the strip is 1280 × 168 CSS px.
- Keep the backing store at logical size and scale with CSS / integer transform:
  - `canvas.width = 320; canvas.height = 42;`
  - CSS: `width: 1280px; height: 168px; image-rendering: pixelated;`
  - in canvas: `ctx.imageSmoothingEnabled = false;`
- Do not use fractional scales such as 160/42 (≈3.81×) or stretch height to 160
  or 172 CSS px: non-integer sampling blurs 1 px details (stars, windows, lane
  dashes). If a container is shorter, crop or letterbox rather than resampling.
  On HiDPI displays, keep the logical backing store at 320 × 42 and let CSS
  pixels / integer device-pixel scaling preserve hard edges.
- Legibility checks used during authoring at 168 CSS px tall:
  - the tricycle and its amber helmet + rice parcel stamp are distinguishable
    from the moving skyline at a glance;
  - amber lane dashes and the lighter sidewalk band still read as separate
    horizontal strips;
  - beacons, tail light and signal lenses remain visible as 1–2 px pulses;
  - the factory's sawtooth silhouette, three lit bays and smoke plume still read
    against both city variants when props are not covering it.
- Vector text is deliberately absent from the scene. Prices, event bubbles and
  any labels belong to the vector UI layer per `docs/DESIGN.md` section 5.

---

## 5. Using the module

```ts
import {
  drawScene, drawCityBackdrop, drawRoad, drawRoadside,
  drawFactory, drawTrike, drawDriver, drawGoodsEmblem, drawGoodsPalette,
  PALETTE, LOGICAL_WIDTH, LOGICAL_HEIGHT, WALK_BASE_Y, ROAD_BASE_Y,
} from './render/sprites';

// ctx is a CanvasRenderingContext2D whose canvas is 320 x 42 logical px.
ctx.imageSmoothingEnabled = false;

// A. Complete preview strip (auto-scrolls at 2 logical px per frame tick
//    when scrollX is omitted; frame drives wheels, smoke, lights, windows).
drawScene(ctx, 'market', frame, { scrollX, tricycleX: 148, factoryX: 212 });
// drawScene(ctx, 'harbor', frame, { scrollX, tricycleX: 92 });

// B. Manual layer composition (recommended order).
drawCityBackdrop(ctx, 320, 42, variant, frame, { scrollX });
drawRoad(ctx, 320, 42, scrollX);
drawRoadside(ctx, variant, frame, scrollX);
drawFactory(ctx, 212, WALK_BASE_Y, frame);
drawTrike(ctx, 148, ROAD_BASE_Y, frame, { facing: 'right' });

// C. Tricycle without rider, then rider overlay (same anchor / facing).
drawTrike(ctx, 148, ROAD_BASE_Y, frame, { driver: false });
drawDriver(ctx, 148, ROAD_BASE_Y, frame);

// D. Goods strip (116 x 16) or single emblem (16 x 16, top-left anchored).
drawGoodsPalette(ctx, 8, 8);
drawGoodsEmblem(ctx, 'tea', 8, 30);
```

Key signatures and anchors:

| Export | Signature | Anchor / notes |
| --- | --- | --- |
| `drawCityBackdrop` | `(ctx, width, height, variant, frame, options?)` | Draws sky + far/near skyline only; `options.scrollX` optional, default 0 |
| `drawRoad` | `(ctx, width, height, offset)` | Sidewalk + road + lane dashes + foreground lip; `offset` = world px |
| `drawRoadside` | `(ctx, variant, frame, offset, width = 320)` | Call after `drawRoad`; props wrap on a 160 px tile |
| `drawFactory` | `(ctx, x, baseY, frame = 0, options?)` | `x` left, `baseY` bottom-exclusive baseline; 48 × 24; `options.smoke` |
| `drawTrike` | `(ctx, x, baseY, frame = 0, options?)` | `x` left, `baseY` wheel baseline; 32 × 24; `facing`, `driver` |
| `drawDriver` | `(ctx, x, baseY, frame = 0, options?)` | Seated rider overlay in the trike frame; same anchor as `drawTrike` |
| `drawGoodsEmblem` | `(ctx, kind, x, y)` | 16 × 16, top-left anchored |
| `drawGoodsPalette` | `(ctx, x, y, options?)` | All six emblems in a row, `options.gap` default 4 |
| `drawScene` | `(ctx, variant, frame, options?)` | Full 320 × 42 composite convenience |

`frame` is an integer animation tick (roughly 8–12 ticks per second works well;
all motion is modulo-driven, so dropping frames never breaks the loop). It is
the only driver of animation; `scrollX` / `offset` drive world position. The
module is stateless: it keeps no caches, timers, or mutable game data, and every
public call is wrapped in `ctx.save()` / `ctx.restore()` for `fillStyle`.

`drawScene` defaults: `factoryX = 212`, `tricycleX = 148` for `market` and `92`
for `harbor`, `scrollX = frame * 2`, and roadside props overlapping the factory
are skipped (`skipPropsNearFactory: true`). Pass `factoryX: null` to hide the
factory, `showTricycle: false` to hide the vehicle, or explicit `scrollX` when
your simulation owns the scroll offset. `tricycleX` / `factoryX` are
screen-space positions; the environment layers scroll behind them.

---

## 6. Extending the assets

1. **Stay inside the palette and pixel-snapping rules.** Emblems and props are
   character maps (`'.'` transparent, keys: `k t s a e r m o`); buildings and
   effects are assembled from `fill(...)` rectangles. Both go through the same
   integer rounding, so do not add gradients, shadows with alpha, or strokes.
2. **Add a building or silhouette feature** in `drawMarketNearTile` or
   `drawHarborNearTile`. Keep the tile width at 160 px (10 × 16 px columns),
   keep rows at or above `HORIZON_Y` (26), leave a 2 px alley at tile edges,
   reuse `drawWindowGrid(ctx, frame, x, y, w, h, seed, options)` for lit
   windows (2 × 2 cells, gap 2 is the default), and place roof-top detail
   upward from the wall top. Beacon and flicker phases should stay on short,
   independent modulo cycles (24, 32, 40 ticks) so the scene feels calm.
3. **Add a far-layer block** to `MARKET_FAR` or `HARBOR_FAR`: `{ x, w, h, seed }`
   with optional `antenna`, `tank`, `step`, or `silo`. Far blocks are flat
   `nightTeal` with 1 px `mutedTeal` windows only.
4. **Add roadside furniture**: draw a new 1-character-per-pixel map, add its
   key to the `PropKind` union and `drawProp`, add a `PropSpec` entry with an
   `x` inside 0–159, and keep height ≤ 17 px so the base sits on the sidewalk.
   Animated props (like the harbor signal) draw their lens inside `drawProp`
   using `wrap(frame, 32)`.
5. **Add a goods emblem**: create a 16 × 16 map using the palette keys, add the
   kind to `GOODS_KINDS`, add it to `GOODS_MAPS`, and call `drawGoodsEmblem`.
   Keep 1 px transparent margin around the stamp so emblems do not collide when
   laid out with a 4 px gap.
6. **Add a city variant**: add the name to `CITY_VARIANTS`, build far/near
   drawing functions with the same 160 px tile and anchors, and branch in
   `drawCityBackdrop` / `drawRoadsideRange`. Update this document and the
   variant table.
7. **Re-check at 4× (168 CSS px tall)**: new bright elements should not compete
   with the tricycle; if a new feature adds more than a couple of amber LEDs,
   dim or remove existing ones to keep the warm/cool balance.

Out-of-scope for this module (tracked in `docs/DESIGN.md`): microvan and box
truck sprites, walking/standing character frames, factory upgrade tiers, rocket
launch sequence, vertical room cross-section, event bubbles, floating income
numbers, and any vector UI typography. Those need their own assets or live in
the UI layer.

---

## 7. What is actually included (honest inventory)

Implemented in `src/render/sprites.ts` and verified at 4× against 1280 × 168 px
renders:

- 320 × 42 logical strip layout with sky, star field, crescent moon, two 160 px
  city tiles (market and harbor), far + near parallax skyline layers, sidewalk,
  road markings and foreground lip.
- One 32 × 24 electric cargo tricycle with cargo and seated rider, 4-frame
  looping motion (wheel spokes, 1 px bob, blinking tail light), left-facing
  mirroring, and a separate `drawDriver` overlay.
- One 48 × 24 sawtooth factory with animated smoke, blinking cap beacon, lit
  window bays and annex loading door.
- 5 roadside props (lamp, crates, waybill signpost, barrel, harbor container)
  plus 2 animated/variant props (amber/ember signal post, lifebuoy post),
  placed via 160 px sidewalk tiles.
- Six 16 × 16 goods emblems in a palette strip.
- Deterministic, stateless drawing only; no external assets, fonts, or engine
  types.

Not claimed or included: a complete hand-painted production art library,
per-city bespoke architecture beyond the two 160 px tiles, additional vehicle
classes, additional tricycle animation frames beyond the 4-tick loop, event
bubbles / income popups, or final goods-to-`GoodId` icon mapping. Window
lighting patterns are procedurally placed from a fixed seed, not individually
painted window-by-window.
