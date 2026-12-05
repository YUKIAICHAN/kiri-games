"""顔写真を暗号化して game-a/faces.enc を作る。

使い方:
  1. monster-game/photos/ に、キャラIDの名前で写真を置く（c1.jpg 〜 c6.jpg。png・webp も可）
     本当の名前は photos/names.json に {"c1": "名前", ...} の形で書く
  2. python tools/build_faces.py
  3. 表示された「仲間用URL」を、秘密の6人にだけ送る

photos/ フォルダ（元の写真と鍵 key.txt）は .gitignore で GitHub に上げないようにしてある。
暗号化は Edge のブラウザ機能（WebCrypto の AES-GCM）で行うので、追加のインストールは要らない。
"""
import base64
import json
import os
import secrets
import subprocess
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PHOTOS = ROOT / "photos"
OUT = ROOT / "game-a" / "faces.enc"
KEY_FILE = PHOTOS / "key.txt"
CHAR_IDS = ["c1", "c2", "c3", "c4", "c5", "c6"]
NAMES_FILE = PHOTOS / "names.json"
EXTS = {".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp"}
GAME_URL = "https://yukiaichan.github.io/kiri-games/game-a/"
PORT = 8790

TOOL_HTML = """<!DOCTYPE html><meta charset="utf-8"><body><script>
(async () => {
  const b64 = u8 => { let s = ''; for (const b of u8) s += String.fromCharCode(b); return btoa(s); };
  const keyStr = location.hash.slice(3).replace(/-/g, '+').replace(/_/g, '/');
  const raw = Uint8Array.from(atob(keyStr + '='.repeat((4 - keyStr.length % 4) % 4)), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
  const list = await (await fetch('/list')).json();
  const bundle = await (await fetch('/names')).json();
  const faces = {};
  for (const item of list) {
    const img = new Image();
    img.src = '/photo/' + encodeURIComponent(item.file);
    await img.decode();
    const s = Math.min(img.naturalWidth, img.naturalHeight);
    const c = document.createElement('canvas'); c.width = c.height = 192;
    c.getContext('2d').drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, 192, 192);
    faces[item.id] = c.toDataURL('image/jpeg', 0.85);
  }
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify({ names: bundle, faces }))));
  await fetch('/result', { method: 'POST', body: JSON.stringify({ v: 1, iv: b64(iv), data: b64(data) }) });
})().catch(e => fetch('/error', { method: 'POST', body: String(e && e.stack || e) }));
</script>"""


def find_photos():
    found = []
    for cid in CHAR_IDS:
        for ext in EXTS:
            p = PHOTOS / (cid + ext)
            if p.exists():
                found.append({"id": cid, "file": p.name})
                break
    return found


def load_key():
    PHOTOS.mkdir(exist_ok=True)
    if KEY_FILE.exists():
        return KEY_FILE.read_text(encoding="ascii").strip()
    key = base64.urlsafe_b64encode(secrets.token_bytes(32)).decode("ascii").rstrip("=")
    KEY_FILE.write_text(key, encoding="ascii")
    return key


def find_edge():
    for base in (os.environ.get("ProgramFiles(x86)"), os.environ.get("ProgramFiles")):
        if base:
            p = Path(base) / "Microsoft" / "Edge" / "Application" / "msedge.exe"
            if p.exists():
                return str(p)
    sys.exit("Microsoft Edge が見つかりませんでした")


def main():
    photos = find_photos()
    names = json.loads(NAMES_FILE.read_text(encoding="utf-8-sig")) if NAMES_FILE.exists() else {}
    if not photos and not names:
        sys.exit(f"写真も名前もありません。{PHOTOS} に c1.jpg などの写真か names.json を置いてください。")
    key = load_key()
    done = threading.Event()
    result = {}

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def _send(self, code, body=b"", ctype="text/plain"):
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self):
            if self.path == "/tool.html":
                return self._send(200, TOOL_HTML.encode("utf-8"), "text/html; charset=utf-8")
            if self.path == "/names":
                return self._send(200, json.dumps(names, ensure_ascii=False).encode("utf-8"), "application/json")
            if self.path == "/list":
                return self._send(200, json.dumps(photos).encode(), "application/json")
            if self.path.startswith("/photo/"):
                name = self.path[len("/photo/"):]
                allowed = {p["file"] for p in photos}
                if name in allowed:
                    f = PHOTOS / name
                    return self._send(200, f.read_bytes(), EXTS[f.suffix.lower()])
            self._send(404)

        def do_POST(self):
            body = self.rfile.read(int(self.headers.get("Content-Length", 0)))
            if self.path == "/result":
                result["ok"] = body
            else:
                result["error"] = body.decode("utf-8", "replace")
            self._send(200)
            done.set()

    server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    profile = ROOT / "photos" / ".edge-profile"
    edge = subprocess.Popen([find_edge(), "--headless=new", "--disable-gpu", f"--user-data-dir={profile}",
                             f"http://127.0.0.1:{PORT}/tool.html#k={key}"],
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        if not done.wait(60):
            sys.exit("時間内に暗号化が終わりませんでした")
    finally:
        edge.kill()
        server.shutdown()
    if "error" in result:
        sys.exit("暗号化に失敗しました: " + result["error"])
    OUT.write_bytes(result["ok"])
    print("暗号化した名前:", len(names), "人 / 写真:", ", ".join(p["id"] for p in photos) or "なし")
    print("書き出し:", OUT)
    print("仲間用URL:", GAME_URL + "#k=" + key)


if __name__ == "__main__":
    main()
