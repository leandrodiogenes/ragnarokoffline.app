"""Janela "Organizar a Kafra" (#243, #244, #245, #246).

patches/KafraOrganizar.* -> src/UI/Components/KafraOrganizar/; MapEngine (import e prepare),
ExtensionBridge (transporte @kafraui) e UIScale. Roda depois do caixa.py (usa as linhas dele como
âncora). Doc: ro-source/KAFRA-PROJECT.md.
"""
from pathlib import Path
import shutil

from selo import add_after


def apply(root: Path, rb: Path) -> None:
    dst = rb / 'src/UI/Components/KafraOrganizar'
    dst.mkdir(parents=True, exist_ok=True)
    for name in ('KafraOrganizar.js', 'KafraOrganizar.css'):
        shutil.copyfile(root / 'patches' / name, dst / name)
    request = "?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));"
    for file, edits in {
        'src/Engine/MapEngine.js': [
            ("import CaixaWindow, { caixaConfig } from 'UI/Components/CaixaWindow/CaixaWindow.js';",
             "\nimport KafraOrganizar from 'UI/Components/KafraOrganizar/KafraOrganizar.js';", 'UI/Components/KafraOrganizar/KafraOrganizar.js'),
            ('\t\t\tcaixaConfig.prepare();', '\n\t\t\tKafraOrganizar.prepare();', 'KafraOrganizar.prepare();'),
        ],
        'src/Plugins/Ragnarok/ExtensionBridge.mjs': [
            ("    component('CaixaWindow')" + request, "\n    component('KafraOrganizar')" + request, "component('KafraOrganizar')?.setTransport"),
        ],
        'src/UI/UIScale.js': [
            ('\tCaixaConfig: TOP_LEFT,', '\n\tKafraOrganizar: TOP_LEFT,', 'KafraOrganizar: TOP_LEFT'),
        ],
    }.items():
        path = rb / file
        s = path.read_text(encoding='utf-8')
        for anchor, block, marker in edits:
            s = add_after(s, anchor, block, marker, path)
        path.write_bytes(s.encode('utf-8'))
    print('kafra organizar: janela instalada')
