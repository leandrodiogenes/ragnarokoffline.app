"""Monstros do mapa (épico 67, #1055) no client. Roda depois do editor_monstros.py e antes do menu_esc.py.

- UI/Components/MapaMonstros/: a janela (só GM 99) e o AreasNoChao (áreas no chão e no minimapa, e escolher um ponto do chão), de
  patches/mapa-monstros/.
- MapEngine: prepara a janela e a reabre a cada mapa pronto. ExtensionBridge: transporte @mapmobui (ponte por pacote).
- MiniMapCommon: `globalThis.__minimapOver(ctx, projectX, projectY)` logo depois do desenho do mapa, por baixo dos ícones e da seta.
Servidor: módulo Midgard `mapmobs` (third-party/midgard/.../mapmobs.hpp). Prévia: ro-source/docs/mapas/spawns-preview.html.
"""
from pathlib import Path
import shutil

from selo import add_after

FILES = ('MapaMonstrosWindow.js', 'AreasNoChao.js')


def apply(root: Path, rb: Path):
    dst = rb / 'src/UI/Components/MapaMonstros'
    dst.mkdir(parents=True, exist_ok=True)
    for name in FILES:
        shutil.copyfile(root / 'patches/mapa-monstros' / name, dst / name)
    request = "?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));"
    for file, edits in {
        'src/Engine/MapEngine.js': [
            ("import MobEditorWindow from 'UI/Components/MobEditor/MobEditorWindow.js'; // editor de monstros (#1046)",
             "\nimport MapaMonstrosWindow from 'UI/Components/MapaMonstros/MapaMonstrosWindow.js'; // monstros do mapa (#1055)", 'MapaMonstros/MapaMonstrosWindow.js'),
            ('\t\t\tMobEditorWindow.prepare();', '\n\t\t\tMapaMonstrosWindow.prepare();', 'MapaMonstrosWindow.prepare();'),
            ('\t\tMobEditorWindow.mapReady?.(); // editor de monstros (#1046)', '\n\t\tMapaMonstrosWindow.mapReady?.(); // monstros do mapa (#1055)', 'MapaMonstrosWindow.mapReady'),
        ],
        'src/Plugins/Ragnarok/ExtensionBridge.mjs': [
            ("    component('MobEditorWindow')" + request, "\n    component('MapaMonstrosWindow')" + request, "component('MapaMonstrosWindow')?.setTransport"),
        ],
        'src/UI/UIScale.js': [
            ('\tMobEditorWindow: TOP_LEFT,', '\n\tMapaMonstrosWindow: TOP_LEFT,', 'MapaMonstrosWindow: TOP_LEFT'),
        ],
        'src/UI/Components/MiniMap/MiniMapCommon.js': [
            ('\t\t\t\t\t\t0,\n\t\t\t\t\t\t0,\n\t\t\t\t\t\t128,\n\t\t\t\t\t\t128\n\t\t\t\t\t);\n\t\t\t\t}\n\t\t\t}\n',
             '\n\t\t\tglobalThis.__minimapOver?.(_ctx, projectX, projectY); // áreas marcadas (#1055)\n', '__minimapOver'),
        ],
    }.items():
        path = rb / file
        raw = path.read_bytes().decode('utf-8')
        crlf, s = '\r\n' in raw, raw.replace('\r\n', '\n')
        for anchor, block, marker in edits:
            s = add_after(s, anchor, block, marker, path)
        path.write_bytes((s.replace('\n', '\r\n') if crlf else s).encode('utf-8'))
    print('installed Monstros do mapa (#1055)')
