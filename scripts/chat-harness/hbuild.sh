#!/usr/bin/env bash
set -e
H="$(cd "$(dirname "$0")" && pwd)"
APP="J:/Games/Ragnarok Offline/ro-source/ragnarokoffline.app"
rm -rf "$H/src"; mkdir -p "$H/src/ChatBox" "$H/src/ChatBoxSettings"
cp "$APP"/patches/chat/*.js "$APP"/patches/chat/*.css "$APP"/patches/chat/*.html "$H/src/ChatBox/"
mv "$H/src/ChatBox/ChatBoxSettings."* "$H/src/ChatBoxSettings/"
cp "$APP/vendor/roBrowserLegacy/src/UI/Components/ChatBox/History.js" "$H/src/ChatBox/"
# Toque (épico 28): o helper também vai solto para a página touch.html
cp "$APP/patches/touch/TouchScroll.js" "$H/src/"
# Lista de @comandos do Tab (#328), gerada como no build pelo chat.py
(cd "$APP" && PYTHONIOENCODING=utf-8 py -3 -c "import sys, json; sys.path.insert(0, 'scripts/mochila'); from pathlib import Path; import chat; Path(sys.argv[1]).write_text(json.dumps(chat.build_commands(Path('.').resolve()), ensure_ascii=False), encoding='utf-8')" "$H/src/ChatBox/ChatCommands.json")
cd "$APP/vendor/roBrowserLegacy" && node "$H/build.mjs" "$H" "$APP"
