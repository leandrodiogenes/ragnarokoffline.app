#!/usr/bin/env bash
# Página de teste do WindowPlace (épico 41): copia os arquivos REAIS para cá e serve a pasta.
#   bash scripts/posicoes-harness/hbuild.sh && py -3 -m http.server 8961 --bind 127.0.0.1 --directory scripts/posicoes-harness
#   abrir http://127.0.0.1:8961/  →  "tudo certo" (window.__result tem o detalhe)
# O ResizeObserver é falso (disparado pelo teste) e o monitor é 5120 × 1400, então funciona com a aba escondida.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"; app="$here/../.."
cp "$app/patches/WindowPlace.js" "$app/patches/WindowPlaceMath.js" "$here/"
rb="${RAGNAROK_ROBROWSER_DIR:-$app/vendor/roBrowserLegacy}"   # com os patches: o UIScale.js precisa do setChosen (#1753)
cp "$rb/src/UI/ClampToViewport.js" "$rb/src/UI/UIScale.js" "$here/"
cp "$app/../docs/tema/galeria/UiTokens.css" "$here/"
echo "posicoes-harness pronto"
