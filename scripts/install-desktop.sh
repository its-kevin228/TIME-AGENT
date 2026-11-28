#!/usr/bin/env bash
set -euo pipefail
project_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
data_dir="${XDG_DATA_HOME:-$HOME/.local/share}"
install -Dm644 "$project_dir/public/icons/icon-512.png" "$data_dir/icons/hicolor/512x512/apps/time-clock.png"
mkdir -p "$data_dir/applications"
python3 - "$project_dir" "$data_dir/applications/time-clock.desktop" <<'PY'
import sys
from pathlib import Path
project, target = sys.argv[1:]
executable = project + '/scripts/launch-desktop.sh'
escaped = executable.replace('\\', '\\\\').replace('"', '\\"').replace('`', '\\`').replace('$', '\\$').replace('%', '%%')
Path(target).write_text(f'''[Desktop Entry]
Version=1.0
Type=Application
Name=TIME
Comment=Horloge, alarmes et musique de nuit
Exec=bash "{escaped}"
Icon=time-clock
Terminal=false
Categories=Utility;Clock;
StartupWMClass=TIME
StartupNotify=true
''')
PY
if command -v update-desktop-database >/dev/null; then update-desktop-database "$data_dir/applications"; fi
printf 'TIME est installé dans le menu des applications.\n'
