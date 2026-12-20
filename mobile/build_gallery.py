#!/usr/bin/env python3
"""
One-click Static Mobile H5 Photo Packager.
Compresses photos from a source folder (default: ../christmas-particle-tree/photos)
into lightweight 560px mobile JPEGs (~40KB each) inside ./photos/ and generates
`./photos/manifest.json` so the entire folder can be deployed directly to
Vercel, Cloudflare Pages, or GitHub Pages for instant WeChat/Safari H5 loading!

Usage:
  python3 build_gallery.py                         # Uses ../christmas-particle-tree/photos (up to 24 photos)
  python3 build_gallery.py /path/to/my/photos 20   # Custom folder and max count
"""

import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent
DEFAULT_SOURCE = ROOT_DIR.parent / "christmas-particle-tree" / "photos"
OUT_DIR = ROOT_DIR / "photos"
IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif", ".bmp"}


def compress_to_mobile_jpg(src: Path, dst: Path):
    """Resize max dimension to 560px and save crisp ~40KB JPEG via macOS sips."""
    try:
        subprocess.run(
            [
                "sips",
                "-Z", "560",
                "-s", "format", "jpeg",
                "-s", "formatOptions", "78",
                str(src),
                "--out", str(dst),
            ],
            capture_output=True,
            timeout=15,
            check=True,
        )
        return dst.exists()
    except Exception:
        shutil.copy2(src, dst)
        return dst.exists()


def main():
    source_dir = Path(sys.argv[1]).expanduser().resolve() if len(sys.argv) > 1 else DEFAULT_SOURCE
    max_count = int(sys.argv[2]) if len(sys.argv) > 2 else 24

    if not source_dir.exists():
        print(f"未找到源照片目录: {source_dir}")
        sys.exit(1)

    # Clean previous bundled photos
    if OUT_DIR.exists():
        shutil.rmtree(OUT_DIR)
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    candidates = []
    for dirpath, dirnames, filenames in os.walk(source_dir):
        dirnames[:] = sorted(d for d in dirnames if not d.startswith("."))
        for fn in sorted(filenames):
            if fn.startswith("."):
                continue
            p = Path(dirpath) / fn
            if p.suffix.lower() in IMAGE_EXTS:
                candidates.append(p)

    picked = candidates[:max_count]
    manifest = []
    total_bytes = 0

    for idx, src in enumerate(picked, start=1):
        safe_stem = re.sub(r"[^a-zA-Z0-9\u4e00-\u9fa5_-]+", "_", src.stem)[:28] or f"photo_{idx}"
        out_name = f"{idx:02d}_{safe_stem}.jpg"
        out_path = OUT_DIR / out_name
        if compress_to_mobile_jpg(src, out_path):
            size_b = out_path.stat().st_size
            total_bytes += size_b
            rel = src.relative_to(source_dir)
            subtitle = rel.parent.as_posix() if str(rel.parent) != "." else "Merry Christmas"
            manifest.append({
                "url": f"./photos/{out_name}",
                "title": src.stem[:18],
                "subtitle": subtitle,
            })

    manifest_path = OUT_DIR / "manifest.json"
    manifest_path.write_text(
        json.dumps({"count": len(manifest), "photos": manifest}, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    mb = total_bytes / (1024 * 1024)
    print(f"✅ 已打包 {len(manifest)} 张移动端极速照片到: {OUT_DIR}")
    print(f"📦 总大小仅 {mb:.2f} MB（平均每张 {total_bytes / max(1, len(manifest)) / 1024:.0f} KB），手机 4G/微信秒开！")
    print(f"📝 已生成清单: {manifest_path}")


if __name__ == "__main__":
    main()
