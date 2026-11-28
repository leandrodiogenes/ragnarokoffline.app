"""Mochila: tema claro da janela de Equipamento (EquipmentV4)."""
from pathlib import Path
import sys


def apply(root, rb):
    # Mesmo tema claro na janela de Equipamento (EquipmentV4).
    eq_css = rb / "src/UI/Components/Equipment/EquipmentV4/EquipmentV4.css"
    _e = eq_css.read_text()
    if "Mochila theme" in _e:
        print("EquipmentV4.css already has the Mochila theme")
    else:
        _etheme = (root / "patches" / "EquipmentV4-theme.css").read_text()
        eq_css.write_text(_e + "\n\n" + _etheme)
        print("appended the Mochila theme to EquipmentV4.css")

