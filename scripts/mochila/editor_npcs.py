"""Editor de NPCs (épico 80, #1205) e registro único de janelas (#1206) no client. Roda depois do mapa_monstros.py e antes do menu_esc.py.

- UI/Components/NpcEditor/: a janela (só GM 99), de patches/editor-npcs/.
- UI/Components/JanelaHub/: abre qualquer janela pelo nome, de patches/JanelaHub.js. O Menu Esc usa a mesma abertura.
- MapEngine: prepara a janela e a reabre a cada mapa pronto. ExtensionBridge: transporte @npcedui e "@@event janela <nome>".
Servidor: módulo Midgard `npcedit` (third-party/midgard/.../npcedit.hpp). Telas: ro-source/docs/editor-npcs/tela-*.jpg.
"""
from pathlib import Path
import shutil

from selo import add_after, add_before

FILES = ('NpcEditorWindow.js', 'NpcTexto.js', 'NpcDesenho.js')


def apply(root: Path, rb: Path):
    dst = rb / 'src/UI/Components/NpcEditor'
    dst.mkdir(parents=True, exist_ok=True)
    for name in FILES:
        shutil.copyfile(root / 'patches/editor-npcs' / name, dst / name)
    hub = rb / 'src/UI/Components/JanelaHub'
    hub.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(root / 'patches/JanelaHub.js', hub / 'JanelaHub.js')
    request = "?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));"
    for file, edits in {
        'src/Engine/MapEngine.js': [
            (add_after, "import MapaMonstrosWindow from 'UI/Components/MapaMonstros/MapaMonstrosWindow.js'; // monstros do mapa (#1055)",
             "\nimport NpcEditorWindow from 'UI/Components/NpcEditor/NpcEditorWindow.js'; // editor de NPCs (#1205)", 'NpcEditor/NpcEditorWindow.js'),
            (add_after, '\t\t\tMapaMonstrosWindow.prepare();', '\n\t\t\tNpcEditorWindow.prepare();', 'NpcEditorWindow.prepare();'),
            (add_after, '\t\tMapaMonstrosWindow.mapReady?.(); // monstros do mapa (#1055)', '\n\t\tNpcEditorWindow.mapReady?.(); // editor de NPCs (#1205)', 'NpcEditorWindow.mapReady'),
        ],
        'src/Plugins/Ragnarok/ExtensionBridge.mjs': [
            (add_after, "    component('MapaMonstrosWindow')" + request, "\n    component('NpcEditorWindow')" + request, "component('NpcEditorWindow')?.setTransport"),
            (add_before, '        Runtime.serverEvent(command, text);',
             "        if (command === 'janela') globalThis.__janelaHub?.serverEvent?.(text); // NPC abre janela pelo nome (#1206)\n", "command === 'janela'"),
        ],
        'src/UI/UIScale.js': [
            (add_after, '\tMapaMonstrosWindow: TOP_LEFT,', '\n\tNpcEditorWindow: TOP_LEFT,', 'NpcEditorWindow: TOP_LEFT'),
        ],
    }.items():
        path = rb / file
        raw = path.read_bytes().decode('utf-8')
        crlf, s = '\r\n' in raw, raw.replace('\r\n', '\n')
        for fn, anchor, block, marker in edits:
            s = fn(s, anchor, block, marker, path)
        path.write_bytes((s.replace('\n', '\r\n') if crlf else s).encode('utf-8'))
    print('installed Editor de NPCs (#1205) e JanelaHub (#1206)')
