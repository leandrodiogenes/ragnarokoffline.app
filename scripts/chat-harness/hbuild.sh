#!/usr/bin/env bash
set -e
H="$(cd "$(dirname "$0")" && pwd)"
APP="J:/Games/Ragnarok Offline/ro-source/ragnarokoffline.app"
rm -rf "$H/src"; mkdir -p "$H/src/ChatBox" "$H/src/ChatBoxSettings"
cp "$APP"/patches/chat/*.js "$APP"/patches/chat/*.css "$APP"/patches/chat/*.html "$H/src/ChatBox/"
mv "$H/src/ChatBox/ChatBoxSettings."* "$H/src/ChatBoxSettings/"
cp "$APP/vendor/roBrowserLegacy/src/UI/Components/ChatBox/History.js" "$H/src/ChatBox/"
cd "$APP/vendor/roBrowserLegacy" && node "$H/build.mjs" "$H" "$APP"
