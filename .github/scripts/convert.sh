#!/usr/bin/env bash
# Take the vocals out of a recording.
#   .github/scripts/convert.sh recording.mp3 songs/my-song-12/track.mp3
# Needs ffmpeg and requirements.txt. PYTHON picks another Python.
set -euo pipefail
from="${1:?usage: $0 recording track.mp3}"
to="${2:?usage: $0 recording track.mp3}"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

ffmpeg -nostdin -y -loglevel error -i "$from" -vn -ac 2 -ar 44100 "$work/song.wav"
"${PYTHON:-python}" -m demucs --two-stems=vocals -n htdemucs --device cpu -o "$work" "$work/song.wav"
mkdir -p "$(dirname "$to")"
# 160k keeps a four-minute song near 5 MB.
ffmpeg -nostdin -y -loglevel error -i "$work/htdemucs/song/no_vocals.wav" \
  -map_metadata -1 -codec:a libmp3lame -b:a 160k "$to"
