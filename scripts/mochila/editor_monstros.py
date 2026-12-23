"""Editor de monstros no jogo, fase 1 (épico 66, #1046) no client. Roda depois do editor_itens.py e antes do menu_esc.py.

- UI/Components/MobEditor/: janela (só GM 99), abas Ficha, Atributos (contas em MobMath) e Drops e a conta do prêmio de MVP, de patches/editor-monstros/.
  O que as duas janelas de edição têm em comum (MobPicker, ItemPicker, DropRate, ItemEditLive) mora em UI/Components/ItemEditor/.
- MapEngine: prepara a janela e a reabre a cada mapa pronto (o teleporte desmonta tudo).
- ExtensionBridge: transporte @mobedui (ponte por pacote). O aviso de mudança é o mesmo do Editor de itens (`@@event itemedit ... drops`).
- Atalho no HotkeyHub e cartão no Esc: o próprio MobEditorWindow. Clique no monstro da aba Onde cai: globalThis.__mobEditor.open.
Servidor: módulo Midgard `mobedit` (third-party/midgard/.../mobedit.hpp). Plano: ro-source/docs/editor-monstros/PLANO.md.
"""
from pathlib import Path
import shutil

from selo import add_after

FILES = ('MobEditorWindow.js', 'MobFichaPane.js', 'MobAttrPane.js', 'MobMath.js', 'MobDropsPane.js', 'PrizeOdds.js')


def apply(root: Path, rb: Path):
    dst = rb / 'src/UI/Components/MobEditor'
    dst.mkdir(parents=True, exist_ok=True)
    for name in FILES:
        shutil.copyfile(root / 'patches/editor-monstros' / name, dst / name)
    request = "?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));"
    for file, edits in {
        'src/Engine/MapEngine.js': [
            (add_after, "import ItemEditorWindow from 'UI/Components/ItemEditor/ItemEditorWindow.js'; // editor de itens (#930)",
             "\nimport MobEditorWindow from 'UI/Components/MobEditor/MobEditorWindow.js'; // editor de monstros (#1046)", 'MobEditor/MobEditorWindow.js'),
            (add_after, '\t\t\tItemEditorWindow.prepare();', '\n\t\t\tMobEditorWindow.prepare();', 'MobEditorWindow.prepare();'),
            (add_after, '\t\tItemEditorWindow.mapReady?.(); // editor de itens (#929)', '\n\t\tMobEditorWindow.mapReady?.(); // editor de monstros (#1046)', 'MobEditorWindow.mapReady'),
        ],
        'src/Plugins/Ragnarok/ExtensionBridge.mjs': [
            (add_after, "    component('ItemEditorWindow')" + request, "\n    component('MobEditorWindow')" + request, "component('MobEditorWindow')?.setTransport"),
        ],
        'src/UI/UIScale.js': [
            (add_after, '\tItemEditorWindow: TOP_LEFT,', '\n\tMobEditorWindow: TOP_LEFT,', 'MobEditorWindow: TOP_LEFT'),
        ],
    }.items():
        path = rb / file
        s = path.read_text(encoding='utf-8')
        for fn, anchor, block, marker in edits:
            s = fn(s, anchor, block, marker, path)
        path.write_bytes(s.encode('utf-8'))
    print('installed Editor de monstros (janela, ficha, drops) (#1046)')
