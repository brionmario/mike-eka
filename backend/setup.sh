#!/usr/bin/env bash
# One-time setup: system deps + a Python virtualenv with Demucs and a
# shaping-enabled Pillow (needed for Sinhala vowel signs to attach).
set -euo pipefail
cd "$(dirname "$0")"

if ! command -v brew >/dev/null; then
  echo "Homebrew is required: https://brew.sh" >&2
  exit 1
fi

echo "==> System dependencies"
brew install ffmpeg deno python@3.12

PY=$(brew --prefix)/bin/python3.12

echo "==> Virtualenv"
"$PY" -m venv .venv
./.venv/bin/python -m pip install --quiet --upgrade pip

echo "==> Demucs (this pulls PyTorch — a few hundred MB)"
./.venv/bin/python -m pip install --quiet demucs numpy

# YouTube changes often and an old yt-dlp stops working, so this always gets the
# current one. [default] adds the scripts it runs in Deno (2.3+) or Node (22+):
# https://github.com/yt-dlp/yt-dlp/wiki/EJS
echo "==> yt-dlp (YouTube downloads)"
./.venv/bin/python -m pip install --quiet --upgrade "yt-dlp[default]"

# Pillow >=13 bundles raqm/HarfBuzz in its macOS wheel. Demucs pulls in an
# older Pillow that does NOT, and without it Sinhala vowel signs render
# detached from their consonants — so pin it explicitly, after Demucs.
echo "==> Pillow (with complex-script shaping)"
./.venv/bin/python -m pip install --quiet --upgrade "pillow>=13"

echo
./.venv/bin/python - <<'PY'
import sys
from PIL import features
ok = features.check("raqm")
print(f"text shaping (raqm): {'OK' if ok else 'MISSING'}")
if not ok:
    print("  Sinhala vowel signs will render detached from their consonants.")
    print("  Try:  brew install libraqm && ./backend/setup.sh")
    sys.exit(1)
PY

./.venv/bin/python - <<'PY'
import re, shutil, subprocess, sys
from importlib.metadata import version

print(f"yt-dlp: {version('yt-dlp')}, with yt-dlp-ejs {version('yt-dlp-ejs')}")
for name, least in (("deno", (2, 3)), ("node", (22, 0))):
    path = shutil.which(name)
    out = subprocess.run([path, "--version"], capture_output=True, text=True).stdout if path else ""
    m = re.search(r"(\d+)\.(\d+)", out)
    if m and tuple(map(int, m.groups())) >= least:
        print(f"JavaScript for YouTube: {name} {m.group(0)}")
        break
else:
    print("JavaScript for YouTube: MISSING. Links won't download, files still work.")
    print("  Try:  brew upgrade deno && ./backend/setup.sh")
    sys.exit(1)
PY

echo
echo "Setup complete. Next:  cd frontend && npm ci && npm start"
