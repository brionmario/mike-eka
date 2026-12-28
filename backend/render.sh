#!/usr/bin/env bash
# Render a song sheet into a karaoke video.
#
#   ./backend/render.sh songs/my-song.txt
#   ./backend/render.sh songs/my-song.txt --preview 45
set -euo pipefail
cd "$(dirname "$0")/.."   # project root: songs/, audio/, videos/
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

SHEET="${1:-}"
[[ -n "$SHEET" ]] || { echo "usage: $0 <song-sheet.txt> [renderer options]" >&2; exit 1; }
shift
[[ -f "$SHEET" ]] || { echo "No such sheet: $SHEET" >&2; exit 1; }
[[ -x backend/.venv/bin/python ]] || { echo "Run ./backend/setup.sh first." >&2; exit 1; }

mkdir -p videos
./backend/.venv/bin/python backend/services/renderer.py "$SHEET" \
  -o "videos/$(basename "${SHEET%.*}").mp4" "$@"
