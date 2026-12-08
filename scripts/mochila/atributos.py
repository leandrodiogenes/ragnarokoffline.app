"""Instala a janela Atributos (patches/Atributos*.*) no lugar da Status nativa V2. No celular continua a nativa.
Aplicado depois de compendio.py (usa as linhas dele como âncora). Servidor: @statui, em third-party/midgard (attributes.cpp)."""
from pathlib import Path
import shutil

from selo import add_after


def apply(root: Path, rb: Path):
    dst = rb / "src/UI/Components/AtributosWindow"
    dst.mkdir(parents=True, exist_ok=True)
    for name in ("AtributosWindow.js", "AtributosWindow.html", "AtributosWindow.css", "AtributosConta.js", "AtributosAbas.js"):
        shutil.copyfile(root / "patches" / name, dst / name)
    request = "?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));"
    for file, edits in {
        "src/UI/Components/WinStats/WinStats.js": [
            ("import WinStatsV2 from './WinStatsV2/WinStatsV2.js';",
             "\nimport AtributosWindow from 'UI/Components/AtributosWindow/AtributosWindow.js';\nimport { phoneLayout } from 'Plugins/Ragnarok/LayoutProfile.mjs';",
             "UI/Components/AtributosWindow/AtributosWindow.js"),
        ],
        "src/Plugins/Ragnarok/ExtensionBridge.mjs": [
            ("    component('CompendioWindow')" + request, "\n    component('AtributosWindow')" + request, "component('AtributosWindow')?.setTransport"),
            ("        if (command === 'botui') component('BotWindow')?.serverEvent?.(text);",
             "\n        if (command === 'atributos') component('AtributosWindow')?.serverEvent?.(text);", "command === 'atributos'"),
        ],
        # Ícone e fim de cada buff, para a aba Buffs.
        "src/UI/Components/StatusIcons/StatusIcons.js": [
            ("let _status = {};", "\nStatusIcons.look = index => _status[index] || null; // atributos", "StatusIcons.look = "),
        ],
        "src/UI/UIScale.js": [
            ("\tCompendioWindow: TOP_LEFT,", "\n\tAtributosWindow: TOP_LEFT,", "AtributosWindow: TOP_LEFT"),
        ],
    }.items():
        path = rb / file
        s = path.read_text(encoding="utf-8")
        for anchor, block, marker in edits:
            s = add_after(s, anchor, block, marker, path)
        if file.endswith("WinStats.js"):
            new = "20200520: phoneLayout ? WinStatsV2 : AtributosWindow,"
            if new not in s:
                assert s.count("20200520: WinStatsV2,") == 1, f"atributos: versão da janela não encontrada em {path}"
                s = s.replace("20200520: WinStatsV2,", new)
        path.write_bytes(s.encode("utf-8"))
    print("installed Atributos window")
