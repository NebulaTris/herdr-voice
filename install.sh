#!/bin/sh
# Install Voice into Herdr App.
#
#   curl -fsSL https://raw.githubusercontent.com/NebulaTris/herdr-voice/main/install.sh | sh
#   sh install.sh               from a clone
#   sh install.sh --uninstall   take it out again (your keys stay as they were before)
#
# What it does: copies mods/voice into Herdr's home (an older copy is moved to a backup first),
# adds this mod's keys to your keys.json only where you haven't bound that key yourself, and checks
# the mod with `herdr-app check`. It never deletes anything: removed copies go to a backup folder.
set -eu

MOD="voice"
REPO="NebulaTris/herdr-voice"
NAME="Voice"
HERDR_HOME="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
STAMP=$(date +%Y%m%d-%H%M%S)-$$

bold() { printf '\033[1m%s\033[0m\n' "$1"; }
ok()   { printf '  \033[32m✓\033[0m %s\n' "$1"; }
note() { printf '  \033[33m•\033[0m %s\n' "$1"; }
fail() { printf '  \033[31m✗\033[0m %s\n' "$1" >&2; exit 1; }

[ -d "$HERDR_HOME" ] || fail "Herdr App's folder isn't at $HERDR_HOME. Install Herdr from https://herdr.dev and open it once (or set HERDR_APP_HOME)."
command -v python3 >/dev/null 2>&1 || fail "python3 is needed to merge keys.json (macOS: xcode-select --install)."

# Where the mod's files are: next to this script, else a fresh download.
SRC=""
case "$0" in */*) here=$(cd "$(dirname "$0")" && pwd) ;; *) here="" ;; esac
if [ -n "$here" ] && [ -d "$here/mods/$MOD" ]; then SRC="$here"
else
  TMP=$(mktemp -d)
  trap 'rm -rf "$TMP"' EXIT
  if command -v git >/dev/null 2>&1 && git clone -q --depth 1 "https://github.com/$REPO" "$TMP/src" 2>/dev/null; then SRC="$TMP/src"
  else
    curl -fsSL "https://github.com/$REPO/archive/refs/heads/main.tar.gz" | tar -xz -C "$TMP" || fail "Couldn't download $REPO."
    SRC=$(find "$TMP" -maxdepth 1 -mindepth 1 -type d | head -1)
  fi
fi

keys() { # keys <add|remove> : merge (or unmerge) this repo's keys.json into Herdr's, never replacing yours
  [ -f "$SRC/keys.json" ] || return 0
  python3 - "$1" "$SRC/keys.json" "$HERDR_HOME/keys.json" <<'PY'
import json, os, sys
mode, mine_path, theirs_path = sys.argv[1:4]
mine = json.load(open(mine_path))
theirs = json.load(open(theirs_path)) if os.path.exists(theirs_path) else {}
changed = False
for section, binds in mine.items():
    have = theirs.setdefault(section, {})
    for key, action in binds.items():
        if mode == "add":
            if key not in have: have[key] = action; changed = True; print(f"  \033[32m✓\033[0m {key} → {action}")
            elif have[key] != action: print(f"  \033[33m•\033[0m {key} is already yours ({have[key]}): left as it is. Bind {action} to another key in keys.json if you like.")
        elif have.get(key) == action: del have[key]; changed = True; print(f"  \033[32m✓\033[0m {key} unbound")
if changed:
    tmp = theirs_path + ".tmp"
    json.dump(theirs, open(tmp, "w"), indent=2); open(tmp, "a").write("\n"); os.replace(tmp, theirs_path)
PY
}

if [ "${1:-}" = "--uninstall" ]; then
  bold "Removing $NAME"
  if [ -d "$HERDR_HOME/mods/$MOD" ]; then
    mkdir -p "$HERDR_HOME/backup-mods"
    mv "$HERDR_HOME/mods/$MOD" "$HERDR_HOME/backup-mods/$MOD-$STAMP"
    ok "moved mods/$MOD to backup-mods/$MOD-$STAMP (delete it whenever you like)"
  else note "it wasn't installed"; fi
  keys remove
  pkill -f 'whisper-server.*--port 47391' 2>/dev/null && ok "stopped whisper-server" || true
  bold "Done."
  exit 0
fi

bold "Installing $NAME into Herdr"
mkdir -p "$HERDR_HOME/mods"
if [ -d "$HERDR_HOME/mods/$MOD" ]; then
  mkdir -p "$HERDR_HOME/backup-mods"
  mv "$HERDR_HOME/mods/$MOD" "$HERDR_HOME/backup-mods/$MOD-$STAMP"
  note "updating: your previous copy is in backup-mods/$MOD-$STAMP"
fi
cp -R "$SRC/mods/$MOD" "$HERDR_HOME/mods/$MOD"
ok "copied mods/$MOD"
keys add

if command -v herdr-app >/dev/null 2>&1; then
  if herdr-app check "$HERDR_HOME/mods/$MOD" >/dev/null 2>&1; then ok "herdr-app check passed"
  else note "herdr-app check didn't pass: run  herdr-app check \"$HERDR_HOME/mods/$MOD\"  to see why"; fi
fi

xcode-select -p >/dev/null 2>&1 && ok "Swift compiler found" || note "run  xcode-select --install  once: Voice builds its recorder with swiftc"
if command -v whisper-server >/dev/null 2>&1 || command -v whisper-cli >/dev/null 2>&1; then ok "whisper.cpp found"
else note "for Whisper (recommended):  brew install whisper-cpp   (until then: Apple speech)"; fi
m=$(defaults read ru.starmel.OpenSuperWhisper selectedWhisperModelPath 2>/dev/null || true)
if [ -n "$m" ] && [ -f "$m" ]; then ok "using your OpenSuperWhisper model: $(basename "$m")"
elif ls "$HERDR_HOME/data/voice/models/"ggml-*.bin >/dev/null 2>&1; then ok "Whisper model found"
else note "no Whisper model yet. A small English one:"; printf '      mkdir -p "%s/data/voice/models" && curl -L -o "%s/data/voice/models/ggml-base.en.bin" https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.en.bin\n' "$HERDR_HOME" "$HERDR_HOME"; fi
[ -d "$HERDR_HOME/mods/dispatch" ] && ok "Dispatch found: stuck agents connect to your voice" || note "pairs well with Dispatch:  curl -fsSL https://raw.githubusercontent.com/NebulaTris/herdr-dispatch/main/install.sh | sh"

bold "Done. $NAME is live in Herdr (no restart needed)."
printf "\n  Press \033[1m⌘⇧J\033[0m in Herdr and talk. The VOICE bar is at the bottom of your window.\n"
