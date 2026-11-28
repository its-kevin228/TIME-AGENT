#!/usr/bin/env bash
set -euo pipefail
project_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$project_dir"
if ! docker compose up -d --no-build --wait app; then
  command -v notify-send >/dev/null && notify-send 'TIME' 'Démarrez Docker Desktop puis réouvrez TIME.' || true
  exit 1
fi
for browser in google-chrome google-chrome-stable chromium chromium-browser; do
  if command -v "$browser" >/dev/null; then
    exec "$browser" --app=http://localhost:5173/ --class=TIME
  fi
done
exec xdg-open http://localhost:5173/
