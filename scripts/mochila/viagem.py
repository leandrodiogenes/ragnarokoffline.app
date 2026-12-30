"""Instala a Viagem (épico 102, patches/viagem): janela, ícone da HUD, pílula da tela, roda e a ponte @viagui.
Aplicado depois de atlas.py e configs.py (ClientData). Servidor: third-party/midgard (viagem.cpp). Prévia: ro-source/docs/viagem/preview.html."""
from pathlib import Path
import shutil

from selo import add_after


def apply(root: Path, rb: Path):
    dst = rb / 'src/UI/Components/ViagemWindow'
    dst.mkdir(parents=True, exist_ok=True)
    for name in ('Viagem.js', 'ViagemMapa.js', 'ViagemRoda.js', 'ViagemPilula.js', 'ViagemWindow.js', 'ViagemWindow.html', 'ViagemWindow.css'):
        shutil.copyfile(root / 'patches/viagem' / name, dst / name)
    request = "?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));"
    for file, edits in {
        'src/Engine/MapEngine.js': [
            ("import AtlasWindow, { atlasIcon, atlasQuick } from 'UI/Components/AtlasWindow/AtlasWindow.js';",
             "\nimport ViagemWindow, { viagemIcon } from 'UI/Components/ViagemWindow/ViagemWindow.js';\nimport ViagemPilula from 'UI/Components/ViagemWindow/ViagemPilula.js';", 'UI/Components/ViagemWindow/ViagemWindow.js'),
            ('\t\t\tatlasQuick.prepare();', '\n\t\t\tViagemWindow.prepare();\n\t\t\tviagemIcon.prepare();\n\t\t\tViagemPilula.prepare();', 'ViagemWindow.prepare();'),
            ('\t\tatlasIcon.append();', '\n\t\tViagemPilula.append();\n\t\tviagemIcon.append();', 'viagemIcon.append();'),
            ("\t\t\tHudButtonDock.register({ icon: atlasIcon, label: 'Atlas de mapas', rank: 21 });",
             "\n\t\t\tHudButtonDock.register({ icon: viagemIcon, label: 'Viagem', rank: 21 });", 'HudButtonDock.register({ icon: viagemIcon'),
        ],
        'src/Plugins/Ragnarok/ExtensionBridge.mjs': [
            ("    component('AtlasWindow')" + request, "\n    component('ViagemWindow')" + request, "component('ViagemWindow')?.setTransport"),
        ],
        'src/UI/UIScale.js': [
            ('\tAtlasWindow: TOP_LEFT,', '\n\tViagemIcon: TOP_RIGHT,\n\tViagemWindow: TOP_LEFT,\n\tViagemPilula: TOP_LEFT,', 'ViagemWindow: TOP_LEFT'),
        ],
    }.items():
        path = rb / file
        source = path.read_text(encoding='utf-8')
        for anchor, block, marker in edits:
            source = add_after(source, anchor, block, marker, path)
        path.write_text(source, encoding='utf-8', newline='\n')
    print('installed Viagem (janela, HUD, pílula e roda)')
