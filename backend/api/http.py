"""Request checks, reading what was sent, and sending answers."""

import json
import mimetypes
import os
import re
import sys
import urllib.parse
from http.server import BaseHTTPRequestHandler

from ..services.problems import Problem

MAX_JSON = 2 * 1024 * 1024
CSP = ("default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
       "object-src 'none'; base-uri 'none'; frame-ancestors 'none'")
STATUS = {"invalid": 400, "refused": 403, "missing": 404, "conflict": 409, "too-big": 413}
TYPES = {".js": "text/javascript", ".woff2": "font/woff2", ".mp3": "audio/mpeg", ".m4a": "audio/mp4"}


class Handler(BaseHTTPRequestHandler):
    server_version = "MikeEkaStudio"
    sys_version = ""

    def log_message(self, fmt, *args):
        if os.environ.get("STUDIO_VERBOSE"):
            super().log_message(fmt, *args)

    # ------------------------------------------------------------- checks

    def check_sender(self):
        """Only the studio's own server (frontend/apps/studio) may talk to it. Checking Host stops a
        website pointing its own name at this computer; checking Origin stops
        one posting here from the browser."""
        port = self.server.server_address[1]
        host = self.headers.get("Host", "")
        origin = self.headers.get("Origin")
        ok = (host in (f"127.0.0.1:{port}", f"localhost:{port}")
              and origin in ((None, f"http://{host}") if self.command == "GET" else (f"http://{host}",)))
        if self.path.startswith("/api/"):
            ok = ok and self.headers.get("Sec-Fetch-Site") in (None, "same-origin", "none")
        if not ok:
            raise Problem("Only the studio page can do that.", "refused")

    def body_length(self, limit, too_big):
        try:
            n = int(self.headers.get("Content-Length", ""))
        except ValueError:
            raise Problem("Nothing was sent.") from None
        if n > limit:
            raise Problem(too_big, "too-big")
        if n <= 0:
            raise Problem("That file is empty.")
        return n

    def json_body(self):
        data = json.loads(self.rfile.read(self.body_length(MAX_JSON, "That's too long.")))
        if not isinstance(data, dict):
            raise Problem("That didn't make sense.")
        return data

    def text_body(self, n):
        data = self.rfile.read(n)
        if len(data) < n:
            raise Problem("The words stopped part way. Try again.")
        text = data.decode()
        if "\0" in text:
            raise Problem("Those words couldn't be read as text.")
        return text

    def save_body(self, path, n):
        with open(path, "wb") as fh:
            while n:
                chunk = self.rfile.read(min(1 << 20, n))
                if not chunk:
                    raise Problem("The file stopped part way. Try again.")
                fh.write(chunk)
                n -= len(chunk)

    # ------------------------------------------------------------ answers

    def end_headers(self):
        self.send_header("Content-Security-Policy", CSP)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def send_json(self, obj, status=200):
        self.send_bytes("application/json", json.dumps(obj).encode(), status)

    def send_bytes(self, kind, body, status=200):
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def send_file(self, path):
        try:
            fh = open(path, "rb")
        except OSError:
            raise Problem("Not found.", "missing") from None
        with fh:
            size = os.fstat(fh.fileno()).st_size
            start, end = 0, size - 1
            # Range requests: the <audio> element needs these to seek.
            m = re.fullmatch(r"bytes=(\d*)-(\d*)", self.headers.get("Range") or "")
            partial = bool(m and (m.group(1) or m.group(2)))
            if partial:
                if m.group(1):
                    start, end = int(m.group(1)), min(int(m.group(2) or end), end)
                else:
                    start = max(0, size - int(m.group(2)))
                if start > end:
                    self.send_response(416)
                    self.send_header("Content-Range", f"bytes */{size}")
                    self.send_header("Content-Length", "0")
                    self.end_headers()
                    return
            kind = (TYPES.get(os.path.splitext(path)[1].lower()) or mimetypes.guess_type(path)[0]
                    or "application/octet-stream")
            self.send_response(206 if partial else 200)
            self.send_header("Content-Type", kind + ("; charset=utf-8" if kind.startswith("text/") else ""))
            self.send_header("Accept-Ranges", "bytes")
            self.send_header("Content-Length", str(end - start + 1))
            if partial:
                self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
            self.end_headers()
            fh.seek(start)
            left = end - start + 1
            while left > 0 and (chunk := fh.read(min(1 << 16, left))):
                self.wfile.write(chunk)
                left -= len(chunk)

    # ------------------------------------------------------------- routing

    def answer(self, routes):
        try:
            self.check_sender()
            url = urllib.parse.urlparse(self.path)
            q = {k: v[0] for k, v in urllib.parse.parse_qs(url.query).items()}
            route = routes.get(url.path)
            if route:
                route(self, self.server.studio, q)
            else:
                raise Problem("Not found.", "missing")
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Problem as exc:
            self.send_json({"error": str(exc)}, STATUS.get(exc.kind, 400))
        except (json.JSONDecodeError, UnicodeDecodeError):
            self.send_json({"error": "That couldn't be read."}, 400)
        except Exception as exc:  # noqa: BLE001 - surface it on the page
            print(f"{type(exc).__name__}: {exc}", file=sys.stderr, flush=True)
            self.send_json({"error": "Something went wrong in the studio."}, 500)

    def do_GET(self):
        self.answer(self.server.routes["GET"])

    def do_POST(self):
        self.answer(self.server.routes["POST"])
