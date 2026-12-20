#!/usr/bin/env python3
"""
Lightweight local server for the Christmas Particle Tree app.
- Serves static files
- `GET  /api/photos`                -> Scans `./photos/` recursively
- `GET  /api/apple-photos/albums`   -> Lists macOS Apple Photos albums via AppleScript
- `POST /api/apple-photos/import`   -> Exports selected Apple Photos album as JPEGs into `./photos/<album>/`
"""

import json
import os
import platform
import re
import shutil
import subprocess
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import quote, urlparse

ROOT_DIR = Path(__file__).resolve().parent
PHOTOS_DIR = ROOT_DIR / "photos"
THUMB_CACHE_DIR = ROOT_DIR / ".thumb_cache"
IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif", ".bmp"}
VIDEO_EXTENSIONS = {".mov", ".mp4", ".m4v", ".avi", ".mkv"}
HEIC_EXTENSIONS = {".heic", ".heif"}


def ensure_web_thumb(full_path: Path) -> Path:
    """
    Create a fast 900px web-optimized JPEG thumbnail in `.thumb_cache/`
    so 12MP-48MP iPhone photos load ~25x faster without touching originals.
    """
    try:
        if full_path.stat().st_size < 220_000 and full_path.suffix.lower() in {".jpg", ".jpeg", ".webp"}:
            return full_path
        THUMB_CACHE_DIR.mkdir(exist_ok=True)
        rel_key = full_path.relative_to(PHOTOS_DIR).as_posix()
        stat = full_path.stat()
        safe_hash = re.sub(r"[^a-zA-Z0-9_-]+", "_", rel_key)
        thumb_path = THUMB_CACHE_DIR / f"{safe_hash}_{int(stat.st_mtime)}.jpg"
        if thumb_path.exists():
            return thumb_path
        if platform.system() == "Darwin":
            subprocess.run(
                [
                    "sips",
                    "-Z", "900",
                    "-s", "format", "jpeg",
                    "-s", "formatOptions", "84",
                    str(full_path),
                    "--out", str(thumb_path),
                ],
                capture_output=True,
                timeout=10,
                check=True,
            )
            if thumb_path.exists():
                return thumb_path
    except Exception:
        pass
    return full_path


def scan_photos():
    PHOTOS_DIR.mkdir(exist_ok=True)
    items = []
    for dirpath, dirnames, filenames in os.walk(PHOTOS_DIR):
        dirnames[:] = sorted(d for d in dirnames if not d.startswith("."))
        for fname in sorted(filenames):
            if fname.startswith("."):
                continue
            ext = Path(fname).suffix.lower()
            if ext not in IMAGE_EXTENSIONS:
                continue
            full_path = Path(dirpath) / fname
            serve_path = ensure_web_thumb(full_path)
            rel_path = serve_path.relative_to(ROOT_DIR).as_posix()
            encoded_url = "/" + "/".join(quote(part) for part in rel_path.split("/"))
            rel_to_photos = full_path.relative_to(PHOTOS_DIR)
            title = full_path.stem
            subtitle = (
                rel_to_photos.parent.as_posix()
                if str(rel_to_photos.parent) != "."
                else "Merry Christmas"
            )
            items.append({
                "url": encoded_url,
                "title": title,
                "subtitle": subtitle,
                "filename": fname,
            })
    return items


def sanitize_folder_name(name: str) -> str:
    cleaned = re.sub(r'[\\/:*?"<>|\r\n\t]+', "_", (name or "ApplePhotos").strip())
    return cleaned[:48] or "ApplePhotos"


def run_applescript(script: str, timeout: int = 25):
    if platform.system() != "Darwin":
        return False, "", "仅支持在 macOS 上读取苹果「照片」App 相册。"
    try:
        proc = subprocess.run(
            ["osascript", "-e", script],
            capture_output=True,
            text=True,
            timeout=timeout,
        )
        if proc.returncode != 0:
            err = (proc.stderr or proc.stdout or "").strip()
            return False, "", err or "AppleScript 执行失败"
        return True, proc.stdout.strip(), ""
    except subprocess.TimeoutExpired:
        return (
            False,
            "",
            "读取苹果「照片」App 超时：请检查系统是否弹出了「允许控制照片」权限确认窗，或在 macOS 终端中运行 `python3 server.py` 启动服务。",
        )
    except Exception as exc:
        return False, "", str(exc)


def list_apple_photos_albums():
    script = r'''
tell application "Photos"
    set sep to "|||"
    set linesOut to {}
    try
        set favCount to count of (every media item whose favorite is true)
        set end of linesOut to "__favorites__" & sep & "⭐ 个人收藏 (Favorites)" & sep & (favCount as text)
    end try
    try
        set recentCount to count of media items
        set end of linesOut to "__recent__" & sep & "🕒 最近照片 (最新)" & sep & (recentCount as text)
    end try
    repeat with a in albums
        try
            set aId to id of a
            set aName to name of a
            set aCount to count of media items of a
            if aCount > 0 then
                set end of linesOut to aId & sep & aName & sep & (aCount as text)
            end if
        end try
    end repeat
    set AppleScript's text item delimiters to linefeed
    return linesOut as text
end tell
'''
    ok, out, err = run_applescript(script, timeout=45)
    if not ok:
        hint = (
            "若提示权限不足或超时，请打开 macOS 终端运行：\n"
            f"python3 {ROOT_DIR / 'server.py'}\n"
            "并在系统弹窗中允许「终端」控制「照片」App。"
        )
        return {"ok": False, "error": err, "hint": hint, "albums": []}

    albums = []
    for line in out.splitlines():
        parts = line.split("|||")
        if len(parts) != 3:
            continue
        aid, name, count_str = parts[0].strip(), parts[1].strip(), parts[2].strip()
        try:
            count = int(count_str)
        except ValueError:
            count = 0
        if count > 0:
            albums.append({"id": aid, "name": name, "count": count})

    return {"ok": True, "albums": albums}


def clear_photos_dir():
    PHOTOS_DIR.mkdir(exist_ok=True)
    for child in PHOTOS_DIR.iterdir():
        if child.name == "README.txt" or child.name.startswith("."):
            continue
        if child.is_dir():
            shutil.rmtree(child, ignore_errors=True)
        else:
            try:
                child.unlink()
            except OSError:
                pass


def normalize_exported_files(target_dir: Path):
    """Remove video sidecars (e.g. Live Photo .mov) and convert any stray HEIC to JPEG via sips."""
    for p in list(target_dir.iterdir()):
        if not p.is_file():
            continue
        ext = p.suffix.lower()
        if ext in VIDEO_EXTENSIONS:
            try:
                p.unlink()
            except OSError:
                pass
        elif ext in HEIC_EXTENSIONS:
            out_jpg = p.with_suffix(".jpg")
            try:
                subprocess.run(
                    ["sips", "-s", "format", "jpeg", "-s", "formatOptions", "88", str(p), "--out", str(out_jpg)],
                    capture_output=True,
                    timeout=15,
                    check=True,
                )
                p.unlink()
            except Exception:
                pass


def import_apple_photos_album(album_id: str, album_name: str, max_count: int = 24, clear_existing: bool = True):
    if not album_id:
        return {"ok": False, "error": "缺少相册 ID"}

    PHOTOS_DIR.mkdir(exist_ok=True)
    if clear_existing:
        clear_photos_dir()

    folder_name = sanitize_folder_name(album_name or "ApplePhotos")
    target_dir = PHOTOS_DIR / folder_name
    target_dir.mkdir(parents=True, exist_ok=True)

    # Escape quotes for AppleScript
    safe_id = album_id.replace("\\", "\\\\").replace('"', '\\"')
    safe_target = str(target_dir).replace("\\", "\\\\").replace('"', '\\"')
    limit = max(1, min(int(max_count or 24), 120))

    if album_id == "__favorites__":
        fetch_expr = "every media item whose favorite is true"
    elif album_id == "__recent__":
        fetch_expr = "every media item"
    else:
        fetch_expr = f'every media item of (first album whose id is "{safe_id}")'

    # Export up to `limit` photo items (skipping videos using native case-insensitive AppleScript checks)
    script = f'''
tell application "Photos"
    set allItems to {fetch_expr}
    set totalCount to count of allItems
    if totalCount is 0 then
        return "0"
    end if
    set picked to {{}}
    set maxPick to {limit}
    set videoExts to {{".mov", ".mp4", ".m4v", ".avi", ".mkv"}}
    if "{safe_id}" is "__recent__" then
        repeat with i from totalCount to 1 by -1
            if (count of picked) >= maxPick then exit repeat
            set m to item i of allItems
            try
                set fn to (filename of m) as text
                set isVid to false
                repeat with ext in videoExts
                    if fn ends with ext then
                        set isVid to true
                        exit repeat
                    end if
                end repeat
                if not isVid then
                    set end of picked to m
                end if
            on error
                set end of picked to m
            end try
        end repeat
    else
        repeat with i from 1 to totalCount
            if (count of picked) >= maxPick then exit repeat
            set m to item i of allItems
            try
                set fn to (filename of m) as text
                set isVid to false
                repeat with ext in videoExts
                    if fn ends with ext then
                        set isVid to true
                        exit repeat
                    end if
                end repeat
                if not isVid then
                    set end of picked to m
                end if
            on error
                set end of picked to m
            end try
        end repeat
    end if

    if (count of picked) > 0 then
        export picked to POSIX file "{safe_target}" using originals false
    end if
    return (count of picked) as text
end tell
'''

    ok, out, err = run_applescript(script, timeout=120)
    if not ok:
        return {
            "ok": False,
            "error": err,
            "hint": "如果照片存储在 iCloud 中，可能需要稍等下载；若遇权限问题，请在 macOS 终端运行 `python3 server.py`。",
        }

    normalize_exported_files(target_dir)
    all_photos = scan_photos()
    exported_in_folder = [p for p in all_photos if f"/{folder_name}/" in p["url"] or p["subtitle"] == folder_name]

    return {
        "ok": True,
        "folder": str(target_dir),
        "folderName": folder_name,
        "importedCount": len(exported_in_folder),
        "photos": all_photos,
    }


class ChristmasHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT_DIR), **kwargs)

    def send_json(self, data, status=200):
        payload = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == "/api/photos":
            photos = scan_photos()
            self.send_json({
                "folder": str(PHOTOS_DIR),
                "count": len(photos),
                "photos": photos,
            })
            return

        if parsed.path == "/api/apple-photos/albums":
            result = list_apple_photos_albums()
            self.send_json(result, status=200 if result.get("ok") else 500)
            return

        return super().do_GET()

    def do_POST(self):
        parsed = urlparse(self.path)
        if parsed.path == "/api/apple-photos/import":
            length = int(self.headers.get("Content-Length", "0") or 0)
            raw = self.rfile.read(length) if length > 0 else b"{}"
            try:
                body = json.loads(raw.decode("utf-8"))
            except json.JSONDecodeError:
                self.send_json({"ok": False, "error": "请求格式错误"}, status=400)
                return

            result = import_apple_photos_album(
                album_id=body.get("albumId", ""),
                album_name=body.get("albumName", "ApplePhotos"),
                max_count=body.get("maxCount", 24),
                clear_existing=bool(body.get("clearExisting", True)),
            )
            self.send_json(result, status=200 if result.get("ok") else 500)
            return

        self.send_json({"ok": False, "error": "Not found"}, status=404)


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8789
    PHOTOS_DIR.mkdir(exist_ok=True)
    server = ThreadingHTTPServer(("0.0.0.0", port), ChristmasHandler)
    print(f"✨ 星光圣诞树服务已启动: http://localhost:{port}/")
    print(f"📁 图库文件夹路径: {PHOTOS_DIR}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n服务已停止")
        server.server_close()


if __name__ == "__main__":
    main()
