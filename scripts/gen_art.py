#!/usr/bin/env python3
"""
《千禧淘金路 / Millennium Trade Road》跨平台统一 AI 生图 CLI
- 自动读取仓外 .secrets/art.env 与 .env.local（纯标准库 + Pillow）
- 主接 Amux AI 网关（gpt-image-2.6-sunburst / gpt-image-2.6-flare）：
  - 无参考图：POST /v1/images/generations (application/json)
  - 含参考图：POST /v1/images/edits (multipart/form-data，支持最多 16 张参考图与 input_fidelity)
  - 原生支持 background=transparent/opaque、output_format=webp/png/jpeg/svg/gif、quality、complexity
- 支持 --trim（裁去多余透明边并保留安全边距）与 --resize <px>（等比缩放压体积至 <100KB），以及 --postprocess-only 离线本地处理
- 内置每日调用配额保护（默认上限 180 次/天，安全低于 200 次红线）
"""

from __future__ import annotations

import argparse
import base64
import datetime as dt
import io
import json
import os
import sys
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path
from typing import Any

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
USAGE_FILE = ROOT / ".local-evidence" / "art-usage.json"

MODEL_ALIASES: dict[str, str] = {
    "flare": "gpt-image-2.6-flare",
    "sunburst": "gpt-image-2.6-sunburst",
}

PRESET_STYLES: dict[str, str] = {
    "commodity": (
        "Warm editorial travel-journal watercolor illustration with crisp fine sepia ink outlines (#241E18), "
        "{bg_clause}. Clean centered object silhouette with generous breathing margins, "
        "gentle watercolor wash shading, authentic early-2000s Chinese commerce aesthetic, "
        "NO text, NO price tags, NO letters, NO border frames, NO drop shadows on background."
    ),
    "npc": (
        "Warm editorial watercolor & ink bust portrait of a grounded contemporary Chinese merchant character, "
        "crisp sepia ink linework (#241E18), muted terracotta coral (#C94F38), forest sage (#1F7A5E) and amber (#C4821E) accents, "
        "{bg_clause}, expressive eyes and era-authentic clothing, NO text, NO borders."
    ),
    "protagonist": (
        "Warm editorial watercolor & ink character portrait of a determined Chinese entrepreneur across 2000-2020, "
        "sepia ink outlines (#241E18), strict facial identity consistency with reference portrait, "
        "{bg_clause}, cozy editorial atlas palette, NO text, NO borders."
    ),
    "estate": (
        "Warm editorial watercolor & sepia ink architectural vignette of a Chinese roadside shop / depot / logistics yard, "
        "3/4 isometric miniature atlas style, {bg_clause}, clean edges, NO text, NO signage letters, NO frame."
    ),
    "story": (
        "Wide 16:9 warm editorial travel-atlas watercolor illustration with sepia ink linework (#241E18), "
        "sunlit parchment atmosphere (#F6EFE2), evocative storytelling lighting and atmospheric depth, "
        "NO text, NO speech bubbles, NO watermarks."
    ),
    "raw": "",
}

ASPECT_TO_SIZE: dict[str, str] = {
    "1:1": "1024x1024",
    "4:3": "1024x768",
    "3:4": "768x1024",
    "3:2": "1536x1024",
    "2:3": "1024x1536",
    "16:9": "1536x1024",
    "9:16": "1024x1536",
}


def load_env_files(paths: list[Path]) -> None:
    """Load KEY=VALUE files without overwriting existing OS environment variables."""
    for p in paths:
        if not p.exists():
            continue
        for raw_line in p.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, val = line.split("=", 1)
            key = key.strip()
            val = val.strip().strip('"').strip("'")
            if key and key not in os.environ and val:
                os.environ[key] = val


def mask_secret(val: str) -> str:
    if not val:
        return "(未配置)"
    if len(val) <= 10:
        return "***"
    return f"{val[:5]}...{val[-4:]}"


def image_to_png_bytes(path: Path) -> bytes:
    with Image.open(path) as img:
        buf = io.BytesIO()
        img.convert("RGBA").save(buf, format="PNG")
        return buf.getvalue()


def load_daily_usage() -> dict[str, int]:
    if not USAGE_FILE.exists():
        return {}
    try:
        data = json.loads(USAGE_FILE.read_text(encoding="utf-8"))
        return {str(k): int(v) for k, v in data.items()} if isinstance(data, dict) else {}
    except Exception:
        return {}


def get_today_key() -> str:
    return dt.date.today().isoformat()


def check_daily_quota(limit: int, ignore_limit: bool) -> int:
    usage = load_daily_usage()
    count = usage.get(get_today_key(), 0)
    if not ignore_limit and count >= limit:
        raise RuntimeError(
            f"已达到今日生图配额保护上限 ({count}/{limit})，为保护每日 ≤200 次额度已中止；如确需继续可加 --ignore-daily-limit。"
        )
    return count


def bump_daily_quota() -> int:
    usage = load_daily_usage()
    key = get_today_key()
    usage[key] = usage.get(key, 0) + 1
    USAGE_FILE.parent.mkdir(parents=True, exist_ok=True)
    USAGE_FILE.write_text(json.dumps(usage, ensure_ascii=False, indent=2), encoding="utf-8")
    return usage[key]


def postprocess_raster(
    raw_bytes: bytes,
    *,
    output_format: str,
    trim: bool,
    pad: int,
    resize: int | None,
    webp_quality: int,
) -> tuple[bytes, tuple[int, int] | None]:
    """Optionally trim transparent edges, fit into resize x resize, and re-encode raster output."""
    if output_format in ("svg", "gif") or (not trim and not resize):
        try:
            with Image.open(io.BytesIO(raw_bytes)) as im:
                return raw_bytes, im.size
        except Exception:
            return raw_bytes, None

    with Image.open(io.BytesIO(raw_bytes)) as im:
        work = im.convert("RGBA") if "A" in im.getbands() else im.convert("RGB")
        if trim and work.mode == "RGBA":
            alpha = work.getchannel("A")
            bbox = alpha.point(lambda p: 255 if p > 8 else 0).getbbox()
            if bbox:
                work = work.crop(bbox)
                side = max(work.width, work.height) + pad * 2
                canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
                canvas.paste(work, ((side - work.width) // 2, (side - work.height) // 2))
                work = canvas

        if resize and resize > 0:
            if max(work.width, work.height) != resize:
                scale = resize / max(work.width, work.height)
                new_w = max(1, round(work.width * scale))
                new_h = max(1, round(work.height * scale))
                work = work.resize((new_w, new_h), Image.Resampling.LANCZOS)

        buf = io.BytesIO()
        if output_format == "webp":
            work.save(buf, format="WEBP", quality=webp_quality, method=6)
        elif output_format == "jpeg":
            work.convert("RGB").save(buf, format="JPEG", quality=webp_quality, optimize=True)
        else:
            work.save(buf, format="PNG", optimize=True)
        return buf.getvalue(), work.size


def http_post(
    url: str,
    headers: dict[str, str],
    body: bytes,
    timeout: int,
    retries: int,
) -> dict[str, Any]:
    last_err: Exception | None = None
    for attempt in range(1, retries + 1):
        req = urllib.request.Request(url, data=body, headers=headers, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            last_err = exc
            detail = ""
            try:
                detail = exc.read().decode("utf-8", errors="ignore")[:500]
            except Exception:
                pass
            if exc.code in (400, 401, 402, 403, 404):
                raise RuntimeError(f"HTTP {exc.code} 请求被拒绝: {detail}") from exc
            if attempt < retries:
                retry_after = exc.headers.get("Retry-After") if exc.headers else None
                wait_s = int(retry_after) if (retry_after and retry_after.isdigit()) else (2**attempt)
                print(f"[第 {attempt}/{retries} 次失败] HTTP {exc.code} -> {wait_s}s 后重试...", file=sys.stderr)
                time.sleep(wait_s)
            else:
                raise RuntimeError(f"HTTP {exc.code} ({attempt} 次重试后失败): {detail}") from exc
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
            last_err = exc
            if attempt < retries:
                wait_s = 2**attempt
                print(f"[第 {attempt}/{retries} 次网络异常] {exc} -> {wait_s}s 后重试...", file=sys.stderr)
                time.sleep(wait_s)
            else:
                raise RuntimeError(f"网络异常 ({attempt} 次重试后失败): {exc}") from exc
    raise RuntimeError(f"未知错误: {last_err}")


def fetch_url_bytes(url: str, timeout: int) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "mtr-art/2.0"}, method="GET")
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def encode_multipart_form(fields: dict[str, str], files: list[tuple[str, str, str, bytes]]) -> tuple[str, bytes]:
    boundary = f"----MtrArtBoundary{uuid.uuid4().hex}"
    chunks: list[bytes] = []
    for k, v in fields.items():
        if v == "":
            continue
        chunks.append(f"--{boundary}\r\n".encode("ascii"))
        chunks.append(f'Content-Disposition: form-data; name="{k}"\r\n\r\n'.encode("utf-8"))
        chunks.append(v.encode("utf-8"))
        chunks.append(b"\r\n")
    for field_name, filename, content_type, data in files:
        chunks.append(f"--{boundary}\r\n".encode("ascii"))
        chunks.append(
            f'Content-Disposition: form-data; name="{field_name}"; filename="{filename}"\r\n'.encode("utf-8")
        )
        chunks.append(f"Content-Type: {content_type}\r\n\r\n".encode("ascii"))
        chunks.append(data)
        chunks.append(b"\r\n")
    chunks.append(f"--{boundary}--\r\n".encode("ascii"))
    return f"multipart/form-data; boundary={boundary}", b"".join(chunks)


def extract_amux_image_bytes(resp: dict[str, Any], timeout: int) -> bytes:
    for item in resp.get("data") or []:
        if isinstance(item, dict):
            if item.get("b64_json"):
                return base64.b64decode(item["b64_json"])
            if item.get("url"):
                return fetch_url_bytes(item["url"], timeout=timeout)
    amux_meta = resp.get("amux") or {}
    for item in amux_meta.get("images") or []:
        if isinstance(item, dict) and item.get("url"):
            return fetch_url_bytes(item["url"], timeout=timeout)
    raise RuntimeError(f"Amux 未返回有效图像数据：{json.dumps(resp, ensure_ascii=False)[:450]}")


def call_amux(
    *,
    prompt: str,
    refs: list[Path],
    model: str,
    size: str,
    quality: str,
    complexity: str,
    background: str,
    output_format: str,
    compression: int | None,
    input_fidelity: str,
    frame_count: int | None,
    frame_duration_ms: int | None,
    timeout: int,
    retries: int,
) -> tuple[bytes, dict[str, Any]]:
    api_key = os.environ.get("AMUX_API_KEY", "").strip()
    base_url = os.environ.get("AMUX_BASE_URL", "https://gateway.amux.ai/v1").strip().rstrip("/")
    if not api_key:
        raise RuntimeError("缺少 AMUX_API_KEY，请在 .secrets/art.env 中配置。")

    if refs:
        url = f"{base_url}/images/edits"
        fields: dict[str, str] = {
            "model": model,
            "prompt": prompt,
            "n": "1",
            "size": size,
            "quality": quality,
            "complexity": complexity,
            "background": background,
            "output_format": output_format,
            "input_fidelity": input_fidelity,
        }
        if compression is not None and output_format in ("webp", "jpeg"):
            fields["output_compression"] = str(compression)
        files: list[tuple[str, str, str, bytes]] = []
        for idx, ref in enumerate(refs[:16]):
            png_data = image_to_png_bytes(ref)
            files.append(("image[]", f"ref_{idx}_{ref.stem}.png", "image/png", png_data))
        ctype, body = encode_multipart_form(fields, files)
        headers = {
            "Authorization": f"Bearer {api_key}",
            "Content-Type": ctype,
            "User-Agent": "mtr-art/2.0",
        }
        resp = http_post(url, headers, body, timeout=timeout, retries=retries)
    else:
        url = f"{base_url}/images/generations"
        payload: dict[str, Any] = {
            "model": model,
            "prompt": prompt,
            "n": 1,
            "size": size,
            "quality": quality,
            "complexity": complexity,
            "background": background,
            "output_format": output_format,
        }
        if compression is not None and output_format in ("webp", "jpeg"):
            payload["output_compression"] = compression
        if output_format == "gif":
            if frame_count is not None:
                payload["frame_count"] = frame_count
            if frame_duration_ms is not None:
                payload["frame_duration_ms"] = frame_duration_ms
        headers = {
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
            "User-Agent": "mtr-art/2.0",
        }
        resp = http_post(url, headers, json.dumps(payload).encode("utf-8"), timeout=timeout, retries=retries)

    img_bytes = extract_amux_image_bytes(resp, timeout=timeout)
    return img_bytes, resp


def call_gemini(prompt: str, refs: list[Path], aspect: str, timeout: int, retries: int) -> bytes:
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError("缺少 GEMINI_API_KEY，请在 .secrets/art.env 中配置。")
    base_url = os.environ.get("GEMINI_BASE_URL", "https://generativelanguage.googleapis.com").rstrip("/")
    model = os.environ.get("GEMINI_IMAGE_MODEL", "gemini-2.5-flash-image").strip()

    parts: list[dict[str, Any]] = []
    for ref in refs:
        parts.append({"inlineData": {"mimeType": "image/png", "data": base64.b64encode(image_to_png_bytes(ref)).decode("ascii")}})
    parts.append({"text": prompt})

    payload: dict[str, Any] = {
        "contents": [{"role": "user", "parts": parts}],
        "generationConfig": {
            "responseModalities": ["IMAGE", "TEXT"],
            "imageConfig": {"aspectRatio": aspect},
        },
    }
    url = f"{base_url}/v1beta/models/{model}:generateContent"
    headers = {
        "Content-Type": "application/json",
        "x-goog-api-key": api_key,
    }
    data = http_post(url, headers, json.dumps(payload).encode("utf-8"), timeout=timeout, retries=retries)
    for cand in data.get("candidates", []):
        for part in cand.get("content", {}).get("parts", []):
            inline = part.get("inlineData") or part.get("inline_data")
            if inline and inline.get("data"):
                return base64.b64decode(inline["data"])
    raise RuntimeError(f"Gemini 未返回图片数据：{json.dumps(data, ensure_ascii=False)[:400]}")


def resolve_model_name(raw_model: str) -> str:
    m = raw_model.strip()
    return MODEL_ALIASES.get(m.lower(), m)


def main() -> int:
    load_env_files([ROOT / ".secrets" / "art.env", ROOT / ".env.local"])

    parser = argparse.ArgumentParser(description="《千禧淘金路 / Millennium Trade Road》Direction A 统一生图工具")
    parser.add_argument("--prompt", default="", help="主体画面描述（使用 --postprocess-only 时可省略）")
    parser.add_argument(
        "--preset",
        choices=list(PRESET_STYLES.keys()),
        default="commodity",
        help="风格预设（commodity / npc / protagonist / estate / story / raw）",
    )
    parser.add_argument("--ref", action="append", default=[], help="参考图路径（可多次传入最多 16 张）")
    parser.add_argument("--provider", choices=["amux", "openai_compat", "gemini"], default="", help="覆盖 ART_PROVIDER")
    parser.add_argument("--model", default="", help="模型 ID 或简写（flare / sunburst / 完整 ID）")
    parser.add_argument("--aspect", choices=list(ASPECT_TO_SIZE.keys()), default="", help="比例快捷映射")
    parser.add_argument("--size", default="", help="生成像素尺寸如 1024x1024 / 1536x1024 / auto")
    parser.add_argument("--quality", choices=["low", "medium", "high", "xhigh", "max", "auto"], default="high")
    parser.add_argument("--complexity", choices=["low", "medium", "high"], default="high")
    parser.add_argument("--background", choices=["transparent", "opaque", "auto"], default="")
    parser.add_argument("--format", choices=["webp", "png", "jpeg", "svg", "gif"], default="")
    parser.add_argument("--compression", type=int, default=85, help="webp/jpeg 输出压缩质量 0~100（默认 85）")
    parser.add_argument("--input-fidelity", choices=["high", "low"], default="high", help="参考图还原保真度")
    parser.add_argument("--frame-count", type=int, default=None, help="gif 帧数 2~16")
    parser.add_argument("--frame-duration-ms", type=int, default=None, help="gif 每帧毫秒数 >=20")
    parser.add_argument("--trim", action="store_true", help="裁去多余透明边并按 --pad 居中留白成正方画布")
    parser.add_argument("--pad", type=int, default=12, help="搭配 --trim 的透明边缘留白像素（默认 12）")
    parser.add_argument("--resize", type=int, default=None, help="后处理等比缩放最大边像素（如 512 或 256）")
    parser.add_argument("--postprocess-only", default="", help="离线模式：仅对已有图片路径做 --trim/--resize 压图，不发起 API 请求")
    parser.add_argument("--out", default="", help="输出路径（默认存 .local-evidence/art-raw/）")
    parser.add_argument("--retries", type=int, default=3, help="网络/5xx 重试次数（默认 3）")
    parser.add_argument("--timeout", type=int, default=120, help="单次超时秒数（默认 120）")
    parser.add_argument("--ignore-daily-limit", action="store_true", help="临时忽略每日调用次数保护")
    parser.add_argument("--dry-run", action="store_true", help="仅检查配置与拼装后的参数，不发起请求")
    args = parser.parse_args()

    out_ext_fmt = ""
    if args.out:
        ext = Path(args.out).suffix.lower().lstrip(".")
        if ext in ("webp", "png", "jpeg", "jpg", "svg", "gif"):
            out_ext_fmt = "jpeg" if ext == "jpg" else ext

    # Offline postprocess mode (0 API calls)
    if args.postprocess_only:
        src_path = Path(args.postprocess_only)
        if not src_path.is_absolute():
            src_path = ROOT / src_path
        if not src_path.exists():
            print(f"❌ 输入文件不存在: {src_path}", file=sys.stderr)
            return 1
        output_format = args.format or out_ext_fmt or "webp"
        out_path = (
            (Path(args.out) if Path(args.out).is_absolute() else (ROOT / args.out))
            if args.out
            else src_path.with_name(f"{src_path.stem}_processed.{output_format}")
        )
        raw_bytes = src_path.read_bytes()
        processed_bytes, final_dim = postprocess_raster(
            raw_bytes,
            output_format=output_format,
            trim=args.trim,
            pad=args.pad,
            resize=args.resize,
            webp_quality=args.compression,
        )
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_bytes(processed_bytes)
        print(
            json.dumps(
                {
                    "ok": True,
                    "mode": "postprocess-only",
                    "source": str(src_path),
                    "sourceKB": round(len(raw_bytes) / 1024, 1),
                    "output": str(out_path),
                    "outputKB": round(len(processed_bytes) / 1024, 1),
                    "dimensions": final_dim,
                    "trimmed": args.trim,
                    "resizedTo": args.resize,
                },
                ensure_ascii=False,
                indent=2,
            )
        )
        return 0

    if not args.prompt.strip():
        print("❌ 必须传入 --prompt（或使用 --postprocess-only）。", file=sys.stderr)
        return 1

    default_provider = os.environ.get("ART_PROVIDER", "").strip()
    if not default_provider:
        default_provider = "amux" if os.environ.get("AMUX_API_KEY") else "gemini"
    provider = (args.provider or default_provider).strip().lower()
    if provider == "openai_compat":
        provider = "amux"

    default_bg = "opaque" if args.preset == "story" else "transparent"
    background = args.background or default_bg
    output_format = args.format or out_ext_fmt or ("webp" if provider == "amux" else "png")

    default_aspect = args.aspect or ("16:9" if args.preset == "story" else "1:1")
    size = args.size or ASPECT_TO_SIZE.get(default_aspect, "1024x1024")

    if provider == "amux":
        raw_model = args.model or os.environ.get("AMUX_IMAGE_MODEL", "gpt-image-2.6-sunburst")
        model = resolve_model_name(raw_model)
    else:
        model = args.model or os.environ.get("GEMINI_IMAGE_MODEL", "gemini-2.5-flash-image")

    ref_paths: list[Path] = []
    for r in args.ref:
        p = Path(r) if Path(r).is_absolute() else (ROOT / r)
        if not p.exists():
            print(f"❌ 参考图不存在: {p}", file=sys.stderr)
            return 1
        ref_paths.append(p)

    bg_clause = (
        "isolated cleanly on a fully transparent alpha background (zero paper fill or checkerboard)"
        if background == "transparent"
        else "painted on a clean flat uniform warm cream paper background (#F7F1E3)"
    )
    style_template = PRESET_STYLES[args.preset]
    style_block = style_template.format(bg_clause=bg_clause) if style_template else ""
    full_prompt = f"{args.prompt}\n\nStyle & Constraints: {style_block}".strip() if style_block else args.prompt

    ts = dt.datetime.now().strftime("%Y%m%d_%H%M%S")
    out_path = (
        (Path(args.out) if Path(args.out).is_absolute() else (ROOT / args.out))
        if args.out
        else (ROOT / ".local-evidence" / "art-raw" / f"{args.preset}_{ts}.{output_format}")
    )

    daily_limit = int(os.environ.get("AMUX_DAILY_LIMIT", "180"))
    today_count = load_daily_usage().get(get_today_key(), 0)

    if args.dry_run:
        info = {
            "provider": provider,
            "endpoint": "/images/edits (multipart)" if (provider == "amux" and ref_paths) else ("/images/generations" if provider == "amux" else "gemini:generateContent"),
            "model": model,
            "amuxBaseUrl": os.environ.get("AMUX_BASE_URL", "https://gateway.amux.ai/v1"),
            "amuxKey": mask_secret(os.environ.get("AMUX_API_KEY", "")),
            "geminiKey": mask_secret(os.environ.get("GEMINI_API_KEY", "")),
            "size": size,
            "quality": args.quality,
            "complexity": args.complexity,
            "background": background,
            "output_format": output_format,
            "trim": args.trim,
            "pad": args.pad if args.trim else None,
            "resize": args.resize,
            "input_fidelity": args.input_fidelity if ref_paths else None,
            "refs": [str(p.relative_to(ROOT)).replace("\\", "/") if p.is_relative_to(ROOT) else str(p) for p in ref_paths],
            "dailyUsage": f"{today_count}/{daily_limit}",
            "out": str(out_path),
            "composedPrompt": full_prompt,
        }
        print(json.dumps(info, ensure_ascii=False, indent=2))
        return 0

    check_daily_quota(daily_limit, args.ignore_daily_limit)

    t0 = time.perf_counter()
    if provider == "amux":
        raw_bytes, meta = call_amux(
            prompt=full_prompt,
            refs=ref_paths,
            model=model,
            size=size,
            quality=args.quality,
            complexity=args.complexity,
            background=background,
            output_format=output_format,
            compression=args.compression,
            input_fidelity=args.input_fidelity,
            frame_count=args.frame_count,
            frame_duration_ms=args.frame_duration_ms,
            timeout=args.timeout,
            retries=args.retries,
        )
    else:
        raw_bytes = call_gemini(full_prompt, ref_paths, default_aspect, args.timeout, args.retries)
        meta = {}

    final_bytes, final_dim = postprocess_raster(
        raw_bytes,
        output_format=output_format,
        trim=args.trim,
        pad=args.pad,
        resize=args.resize,
        webp_quality=args.compression,
    )

    elapsed = round(time.perf_counter() - t0, 2)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_bytes(final_bytes)
    new_count = bump_daily_quota()

    summary = {
        "ok": True,
        "model": model,
        "endpoint": "edits" if ref_paths else "generations",
        "elapsedSec": elapsed,
        "output": str(out_path),
        "rawKB": round(len(raw_bytes) / 1024, 1),
        "sizeKB": round(len(final_bytes) / 1024, 1),
        "dimensions": final_dim,
        "dailyUsage": f"{new_count}/{daily_limit}",
        "usage": meta.get("usage") or {},
    }
    print(json.dumps(summary, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
