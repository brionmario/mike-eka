#!/usr/bin/env bash
# Render a song into a karaoke video.
#
#   ./backend/render.sh songs/my-song
#   ./backend/render.sh songs/my-song --preview 45
set -euo pipefail
cd "$(dirname "$0")/.."   # project root: songs/, videos/
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

SONG="${1:-}"
[[ -n "$SONG" ]] || { echo "usage: $0 songs/<song> [renderer options]" >&2; exit 1; }
shift
SONG="${SONG%/}"
SONG="${SONG%/words.txt}"
[[ -f "$SONG/words.txt" ]] || { echo "No words.txt in $SONG" >&2; exit 1; }
[[ -x backend/.venv/bin/python ]] || { echo "Run ./backend/setup.sh first." >&2; exit 1; }

mkdir -p videos
./backend/.venv/bin/python backend/services/renderer.py "$SONG/words.txt" \
  -o "videos/$(basename "$SONG").mp4" "$@"
