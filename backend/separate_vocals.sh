#!/usr/bin/env bash
# Strip the vocals from a song, and start a folder for it in songs/.
#
#   ./backend/separate_vocals.sh https://youtu.be/VIDEO_ID
#   ./backend/separate_vocals.sh path/to/song.mp3
#   ./backend/separate_vocals.sh --best path/to/song.mp3     # slower, cleaner model
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
[[ -x "$here/.venv/bin/python" ]] || { echo "Run ./backend/setup.sh first." >&2; exit 1; }
PYTHONPATH="$here/.." exec "$here/.venv/bin/python" -m backend.services.separation "$@"
