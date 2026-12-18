#!/usr/bin/env python3
"""
Deterministic Pixel-Art Sanitizer & Spritesheet Compiler for Millennium Trade Road.

Converts raw AI-generated concept sprites (on solid chroma magenta/green backgrounds)
into crisp, unified-palette, mixel-free game-ready PNG sprites + manifest.json:
  1. Auto-detects background chroma from image corners + flood-fills exterior + interior magenta holes.
  2. Suppresses edge chroma spill before resampling so zero pink/green fringe leaks in.
  3. Crops tightly to opaque bounding box and resamples with premultiplied alpha to exact LP dimensions.
  4. Quantizes every opaque pixel into ONE curated 56-color Sunlit Bay indie pixel-art master palette
     (perceptual redmean distance, clean pixel clusters, zero messy dithering).
  5. Cleans orphan 1px specks and packs all sprites into a spritesheet + manifest.json
     plus a 4x nearest-neighbor visual inspection contact sheet.
"""

from __future__ import annotations

import argparse
import json
import math
from collections import deque
from pathlib import Path
from typing import Iterable

from PIL import Image

# Curated 56-color "Sunlit Bay Coastal Pixel" master palette
# Cohesive sunlit daylight tones + selective dark tinted outlines (never muddy gray, never pure black).
MASTER_PALETTE_HEX = [
    # Tinted Outlines & Deep Shadows (5)
    "#182234",  # deep bay navy outline
    "#262E44",  # slate shadow
    "#3E2924",  # warm espresso brown outline
    "#1A3D38",  # dark coastal pine outline
    "#4A3C4C",  # muted plum shadow
    # Warm Plaster, Cream, Limestone & Whites (8)
    "#FFFDF6",  # sunlit pure highlight
    "#FAF1DC",  # bright warm cream
    "#EFE0C2",  # shophouse plaster light
    "#DFC8A2",  # plaster midtone
    "#C4A882",  # plaster shaded
    "#9E8366",  # warm taupe stone
    "#755E4B",  # dark stone
    "#DCE6EE",  # cool concrete white
    # Cool Concrete & Architectural Steel (6)
    "#B6C4D2",  # light concrete / aluminum
    "#8E9FAE",  # mid steel
    "#647688",  # dark steel / slate roof
    "#445468",  # deep steel shadow
    "#2D3D52",  # dark glass frame
    "#F2F7FB",  # bright glass highlight
    # Terracotta, Brick, Coral & Wood (9)
    "#FFBA84",  # sunlit peach wood / awning highlight
    "#F08A54",  # bright coral / awning
    "#D95C42",  # coastal terracotta red
    "#B63E32",  # deep crimson lantern / brick
    "#862824",  # dark brick shadow
    "#D89F66",  # warm cedar wood
    "#B07442",  # mid timber
    "#824E2A",  # dark timber
    "#5E361E",  # shaded wood
    # Sunlit Gold, Amber & Warm Lanterns (6)
    "#FFF4B8",  # bright lantern core
    "#FFE078",  # warm yellow highlight
    "#F5B83D",  # amber gold / box-truck / signage
    "#DB8822",  # deep marigold orange
    "#B06016",  # burnt ochre
    "#F6A294",  # warm blush / pink accent
    # Coastal Mint, Emerald & Lush Foliage (9)
    "#D8F6CC",  # sunlit leaf rim
    "#9EE07A",  # bright sunlit grass / canopy
    "#64B858",  # mid foliage green
    "#3E8A44",  # shaded leaf green
    "#286036",  # deep foliage shadow
    "#C2F2DC",  # mint trike highlight
    "#62C69A",  # mint trike / awning teal
    "#369474",  # emerald roof / deep mint
    "#226A58",  # dark teal shade
    # Bay Sky, Curtain-Wall Glass & Sea Blue (9)
    "#C8F0FF",  # bright sky glass glint
    "#82D2F5",  # sunlit glass curtain wall
    "#46A6DF",  # bright coastal sky blue
    "#2A7CC0",  # vibrant sea blue (cap / sign / container)
    "#1E5A94",  # deep ocean blue
    "#19406E",  # dark glass reflection
    "#56D8D4",  # neon cyan / aqua accent
    "#2E9EA6",  # harbor turquoise
    "#364A7A",  # denim indigo pants
    # Warm Skin & Accent Pops (4)
    "#FFE2C4",  # lit skin
    "#F0BC94",  # mid skin
    "#CE8E68",  # shaded skin
    "#EE6842",  # bright courier scarf orange-red
]


def hex_to_rgb(h: str) -> tuple[int, int, int]:
    h = h.lstrip("#")
    return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)


PALETTE_RGB = [hex_to_rgb(c) for c in MASTER_PALETTE_HEX]


def color_dist_sq(a: tuple[int, int, int], b: tuple[int, int, int]) -> float:
    """Redmean perceptual RGB squared distance."""
    rmean = (a[0] + b[0]) * 0.5
    dr = a[0] - b[0]
    dg = a[1] - b[1]
    db = a[2] - b[2]
    return (2 + rmean / 256.0) * dr * dr + 4.0 * dg * dg + (2 + (255 - rmean) / 256.0) * db * db


def is_magenta_like(r: int, g: int, b: int, strict: bool = False) -> bool:
    """Detects chroma-key magenta (#FF00FF) including JPEG/anti-aliased variants."""
    if strict:
        return r > 175 and b > 175 and g < 115 and (r - g) > 80 and (b - g) > 80 and abs(r - b) < 70
    return r > 135 and b > 135 and g < 140 and (r - g) > 45 and (b - g) > 45 and abs(r - b) < 85


def detect_corner_bg(img: Image.Image) -> tuple[int, int, int]:
    w, h = img.size
    px = img.load()
    samples = []
    for cx, cy in [(2, 2), (w - 3, 2), (2, h - 3), (w - 3, h - 3), (w // 2, 2), (2, h // 2)]:
        r, g, b, _ = px[max(0, min(w - 1, cx)), max(0, min(h - 1, cy))]
        samples.append((r, g, b))
    # Pick median channel values
    rs = sorted(s[0] for s in samples)
    gs = sorted(s[1] for s in samples)
    bs = sorted(s[2] for s in samples)
    m = len(samples) // 2
    return (rs[m], gs[m], bs[m])


def remove_chroma_background(img: Image.Image) -> Image.Image:
    """Flood-fills border background + strong interior chroma holes, then despills halo fringe."""
    rgba = img.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()
    bg = detect_corner_bg(rgba)
    bg_is_magenta = is_magenta_like(*bg, strict=False)

    bg_mask = bytearray(w * h)
    q: deque[tuple[int, int]] = deque()

    def matches_bg(r: int, g: int, b: int, a: int) -> bool:
        if a < 20:
            return True
        if bg_is_magenta and is_magenta_like(r, g, b, strict=False):
            return True
        return color_dist_sq((r, g, b), bg) < (62 * 62 * 4)

    # Seed from all 4 image borders
    for x in range(w):
        for y in (0, h - 1):
            r, g, b, a = px[x, y]
            if matches_bg(r, g, b, a):
                idx = y * w + x
                if not bg_mask[idx]:
                    bg_mask[idx] = 1
                    q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            r, g, b, a = px[x, y]
            if matches_bg(r, g, b, a):
                idx = y * w + x
                if not bg_mask[idx]:
                    bg_mask[idx] = 1
                    q.append((x, y))

    # BFS exterior flood-fill
    while q:
        cx, cy = q.popleft()
        for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
            if 0 <= nx < w and 0 <= ny < h:
                idx = ny * w + nx
                if not bg_mask[idx]:
                    r, g, b, a = px[nx, ny]
                    if matches_bg(r, g, b, a):
                        bg_mask[idx] = 1
                        q.append((nx, ny))

    # Also knock out clear interior chroma-magenta cutouts (wheel gaps, under skybridge, etc.)
    if bg_is_magenta:
        for y in range(h):
            row = y * w
            for x in range(w):
                if not bg_mask[row + x]:
                    r, g, b, a = px[x, y]
                    if is_magenta_like(r, g, b, strict=True):
                        bg_mask[row + x] = 1

    # Erode 1-2px of strong magenta fringe touching transparent background
    if bg_is_magenta:
        for _ in range(2):
            to_clear: list[tuple[int, int]] = []
            for y in range(1, h - 1):
                row = y * w
                for x in range(1, w - 1):
                    if bg_mask[row + x]:
                        continue
                    if (
                        bg_mask[row + x - 1]
                        or bg_mask[row + x + 1]
                        or bg_mask[row - w + x]
                        or bg_mask[row + w + x]
                    ):
                        r, g, b, _ = px[x, y]
                        if (r - g) > 30 and (b - g) > 30 and abs(r - b) < 95:
                            to_clear.append((x, y))
            for x, y in to_clear:
                bg_mask[y * w + x] = 1

    # Apply mask + mild despill on remaining edge pixels
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    opx = out.load()
    for y in range(h):
        row = y * w
        for x in range(w):
            if bg_mask[row + x]:
                opx[x, y] = (0, 0, 0, 0)
            else:
                r, g, b, a = px[x, y]
                # Despill faint magenta tint on silhouette border
                if bg_is_magenta and r > g + 22 and b > g + 22 and abs(r - b) < 75:
                    # Replace with average of non-magenta neighbors if available
                    nr, ng, nb, cnt = 0, 0, 0, 0
                    for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                        nx, ny = x + dx, y + dy
                        if 0 <= nx < w and 0 <= ny < h and not bg_mask[ny * w + nx]:
                            rr, gg, bb, _ = px[nx, ny]
                            if not (rr > gg + 22 and bb > gg + 22 and abs(rr - bb) < 75):
                                nr += rr
                                ng += gg
                                nb += bb
                                cnt += 1
                    if cnt > 0:
                        r, g, b = nr // cnt, ng // cnt, nb // cnt
                opx[x, y] = (r, g, b, a)
    return out


def keep_main_components(img: Image.Image, min_ratio: float = 0.008) -> Image.Image:
    """Drops tiny disconnected background artifacts/specks while keeping real sprite islands."""
    w, h = img.size
    px = img.load()
    visited = bytearray(w * h)
    components: list[list[tuple[int, int]]] = []

    for y in range(h):
        for x in range(w):
            idx = y * w + x
            if visited[idx] or px[x, y][3] < 128:
                continue
            comp: list[tuple[int, int]] = []
            q: deque[tuple[int, int]] = deque([(x, y)])
            visited[idx] = 1
            while q:
                cx, cy = q.popleft()
                comp.append((cx, cy))
                for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
                    if 0 <= nx < w and 0 <= ny < h:
                        nidx = ny * w + nx
                        if not visited[nidx] and px[nx, ny][3] >= 128:
                            visited[nidx] = 1
                            q.append((nx, ny))
            components.append(comp)

    if not components:
        return img
    largest = max(len(c) for c in components)
    threshold = max(8, int(largest * min_ratio))
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    opx = out.load()
    for comp in components:
        if len(comp) >= threshold:
            for x, y in comp:
                opx[x, y] = px[x, y]
    return out


def crop_tight(img: Image.Image) -> Image.Image:
    bbox = img.getbbox()
    if not bbox:
        return img
    return img.crop(bbox)


def premult_downsample(img: Image.Image, target_w: int, target_h: int) -> Image.Image:
    """
    Premultiplied-alpha box downsample preserving crisp edges and exact aspect ratio
    inside (target_w, target_h), anchored bottom-center.
    """
    sw, sh = img.size
    scale = min(target_w / max(1, sw), target_h / max(1, sh))
    nw = max(1, round(sw * scale))
    nh = max(1, round(sh * scale))

    # Manual premultiplied area averaging onto nw x nh so transparent pixels never bleed RGB!
    src = img.load()
    out = Image.new("RGBA", (nw, nh), (0, 0, 0, 0))
    opx = out.load()

    rx = sw / nw
    ry = sh / nh
    for ty in range(nh):
        y0 = int(math.floor(ty * ry))
        y1 = min(sh, max(y0 + 1, int(math.ceil((ty + 1) * ry))))
        for tx in range(nw):
            x0 = int(math.floor(tx * rx))
            x1 = min(sw, max(x0 + 1, int(math.ceil((tx + 1) * rx))))
            sum_r = 0.0
            sum_g = 0.0
            sum_b = 0.0
            sum_a = 0.0
            total = (x1 - x0) * (y1 - y0)
            for sy in range(y0, y1):
                for sx in range(x0, x1):
                    r, g, b, a = src[sx, sy]
                    if a >= 128:
                        sum_r += r
                        sum_g += g
                        sum_b += b
                        sum_a += 1.0
            cov = sum_a / max(1, total)
            if cov >= 0.44 and sum_a > 0:
                opx[tx, ty] = (
                    int(round(sum_r / sum_a)),
                    int(round(sum_g / sum_a)),
                    int(round(sum_b / sum_a)),
                    255,
                )
            else:
                opx[tx, ty] = (0, 0, 0, 0)

    return out


def quantize_to_palette(img: Image.Image, palette: list[tuple[int, int, int]]) -> Image.Image:
    """Maps every opaque pixel cleanly to the unified Sunlit Bay master palette (no dithering)."""
    w, h = img.size
    src = img.load()
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    opx = out.load()
    cache: dict[tuple[int, int, int], tuple[int, int, int]] = {}

    for y in range(h):
        for x in range(w):
            r, g, b, a = src[x, y]
            if a < 128:
                continue
            key = (r, g, b)
            mapped = cache.get(key)
            if mapped is None:
                best = palette[0]
                best_d = 1e18
                for p in palette:
                    d = color_dist_sq(key, p)
                    if d < best_d:
                        best_d = d
                        best = p
                cache[key] = best
                mapped = best
            opx[x, y] = (mapped[0], mapped[1], mapped[2], 255)
    return out


def drop_orphan_pixels(img: Image.Image) -> Image.Image:
    """Removes isolated 1px orphan alpha specks (0 orthogonal opaque neighbors)."""
    w, h = img.size
    src = img.load()
    out = img.copy()
    opx = out.load()
    for y in range(h):
        for x in range(w):
            if src[x, y][3] < 128:
                continue
            n = 0
            for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                nx, ny = x + dx, y + dy
                if 0 <= nx < w and 0 <= ny < h and src[nx, ny][3] >= 128:
                    n += 1
            if n == 0:
                opx[x, y] = (0, 0, 0, 0)
    return out


def sanitize_single(
    src_path: Path,
    max_w: int,
    max_h: int,
    use_palette: bool = True,
) -> Image.Image:
    raw = Image.open(src_path)
    cut = remove_chroma_background(raw)
    cut = keep_main_components(cut)
    cut = crop_tight(cut)
    down = premult_downsample(cut, max_w, max_h)
    down = drop_orphan_pixels(down)
    if use_palette:
        down = quantize_to_palette(down, PALETTE_RGB)
    return down


def pack_spritesheet(
    sprites: list[tuple[str, Image.Image, tuple[int, int] | None]],
    out_dir: Path,
    pack_name: str,
    pack_license: str,
    tile_size: int = 16,
    preview_path: Path | None = None,
) -> dict:
    """Packs sanitized sprites into a single crisp RGBA spritesheet + manifest.json."""
    out_dir.mkdir(parents=True, exist_ok=True)
    pad = 2
    total_w = sum(im.width + pad for _, im, _ in sprites) + pad
    max_h = max((im.height for _, im, _ in sprites), default=16) + pad * 2
    sheet = Image.new("RGBA", (total_w, max_h), (0, 0, 0, 0))

    manifest_sprites: dict[str, dict] = {}
    cursor_x = pad
    for key, im, anchor in sprites:
        sheet.paste(im, (cursor_x, pad))
        ax, ay = anchor if anchor is not None else (im.width // 2, im.height)
        manifest_sprites[key] = {
            "sheet": "main",
            "x": cursor_x,
            "y": pad,
            "w": im.width,
            "h": im.height,
            "anchorX": ax,
            "anchorY": ay,
        }
        cursor_x += im.width + pad

    sheet_path = out_dir / "sprites.png"
    sheet.save(sheet_path)

    manifest = {
        "name": pack_name,
        "license": pack_license,
        "tileSize": tile_size,
        "sheets": {"main": "sprites.png"},
        "sprites": manifest_sprites,
    }
    (out_dir / "manifest.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")

    if preview_path is not None:
        preview_path.parent.mkdir(parents=True, exist_ok=True)
        # 4x nearest-neighbor preview over subtle checkerboard for human/AI visual inspection
        scale = 4
        pw, ph = total_w * scale, max_h * scale
        bg = Image.new("RGBA", (pw, ph), (226, 234, 242, 255))
        bpx = bg.load()
        for y in range(ph):
            for x in range(pw):
                if ((x // 8) + (y // 8)) % 2 == 0:
                    bpx[x, y] = (242, 246, 250, 255)
        up = sheet.resize((pw, ph), Image.Resampling.NEAREST)
        bg.alpha_composite(up)
        bg.save(preview_path)

    return manifest


def quantize_sheet_shared_palette(
    sprites: list[tuple[str, Image.Image, tuple[int, int] | None]],
    max_colors: int = 80,
) -> list[tuple[str, Image.Image, tuple[int, int] | None]]:
    """
    Derives ONE unified cohesive indie pixel-art palette across all sprites combined
    (opaque pixels only, median-cut, zero dithering) so every sprite shares the exact
    same sunlit color ramps while keeping full richness of terracotta, timber, glass & mint.
    """
    opaque_rgb: list[tuple[int, int, int]] = []
    for _, im, _ in sprites:
        px = im.load()
        for y in range(im.height):
            for x in range(im.width):
                r, g, b, a = px[x, y]
                if a >= 128:
                    opaque_rgb.append((r, g, b))
    if not opaque_rgb:
        return sprites

    # Pack all opaque pixels into a 1D/2D sample strip for Pillow median-cut palette extraction
    strip_w = min(512, len(opaque_rgb))
    strip_h = (len(opaque_rgb) + strip_w - 1) // strip_w
    sample = Image.new("RGB", (strip_w, strip_h), opaque_rgb[0])
    spx = sample.load()
    for idx, rgb in enumerate(opaque_rgb):
        spx[idx % strip_w, idx // strip_w] = rgb

    q_img = sample.quantize(colors=max_colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    raw_pal = q_img.getpalette() or []
    palette: list[tuple[int, int, int]] = []
    for i in range(0, min(len(raw_pal), max_colors * 3), 3):
        palette.append((raw_pal[i], raw_pal[i + 1], raw_pal[i + 2]))

    if not palette:
        return sprites
    return [(k, quantize_to_palette(im, palette), anc) for k, im, anc in sprites]


def main() -> None:
    parser = argparse.ArgumentParser(description="Sanitize raw sprites into a crisp pixel spritesheet.")
    parser.add_argument("--config", required=True, help="Path to JSON build spec")
    args = parser.parse_args()

    spec = json.loads(Path(args.config).read_text(encoding="utf-8"))
    out_dir = Path(spec["outDir"])
    preview_path = Path(spec["previewPath"]) if spec.get("previewPath") else None
    palette_mode = spec.get("paletteMode", "shared")  # "shared" | "master" | "none"
    shared_colors = int(spec.get("sharedColors", 80))

    built: list[tuple[str, Image.Image, tuple[int, int] | None]] = []
    for item in spec["items"]:
        im = sanitize_single(
            Path(item["src"]),
            int(item["maxW"]),
            int(item["maxH"]),
            use_palette=(palette_mode == "master"),
        )
        anchor = tuple(item["anchor"]) if "anchor" in item else (im.width // 2, im.height)
        built.append((item["key"], im, anchor))
        print(f"[sanitized] {item['key']} -> {im.width}x{im.height} (anchor={anchor})")

    if palette_mode == "shared":
        built = quantize_sheet_shared_palette(built, max_colors=shared_colors)
        print(f"[palette] Quantized all {len(built)} sprites into unified {shared_colors}-color shared palette")

    manifest = pack_spritesheet(
        built,
        out_dir=out_dir,
        pack_name=spec.get("name", "ai-sanitized-pack"),
        pack_license=spec.get("license", "Internal Prototype Sample"),
        tile_size=int(spec.get("tileSize", 16)),
        preview_path=preview_path,
    )
    print(f"[done] Wrote {len(manifest['sprites'])} sprites to {out_dir}")


if __name__ == "__main__":
    main()
