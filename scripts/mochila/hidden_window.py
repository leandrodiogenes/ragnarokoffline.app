"""Janela fechada (display:none) mede 0x0: com o ímã embaixo ou à direita, a troca
de mapa a colava fora da tela e ela "não abria mais". Fechada não é movida; ao
abrir, volta para dentro da tela (conserta também posição já gravada errada)."""
from pathlib import Path
import re
import sys

# Só onde a janela estava fechada e abre; o Status embutido no Equipamento segue a âncora dele.
SHOW = re.compile(r"(=== 'none'\) \{\s+this\._host\.style\.display = '';)")
FIX = " this._fixPositionOverflow(); // janela-oculta"
FILES = {"Inventory/InventoryCommon.js": 2, "Equipment/EquipmentCommon.js": 1, "WinStats/WinStatsCommon.js": 1, "CartItems/CartItems.js": 1}


def apply(root: Path, rb: Path):
    path = rb / "src/UI/ClampToViewport.js"
    s = path.read_text(encoding="utf-8")
    if "janela-oculta" not in s:
        anchor = "\tif (!el) return;\n"
        if s.count(anchor) != 1:
            sys.exit("ClampToViewport.js: anchor not unique")
        path.write_bytes(s.replace(anchor, anchor + "\tif (el.isConnected && getComputedStyle(el).display === 'none') return; // janela-oculta\n").encode("utf-8"))
    for name, count in FILES.items():
        path = rb / "src/UI/Components" / name
        s = path.read_text(encoding="utf-8")
        if "janela-oculta" in s:
            continue
        s, found = SHOW.subn(lambda m: m[1] + FIX, s)
        if found != count:
            sys.exit(f"{name}: expected {count} show lines, found {found}")
        path.write_bytes(s.encode("utf-8"))
    print("hidden windows no longer leave the screen")
