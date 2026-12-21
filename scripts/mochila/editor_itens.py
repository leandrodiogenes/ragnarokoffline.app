"""Editor de itens no jogo, fase 1 (épico 61, #929-#933) no client. Roda depois do lootfiltro.py e antes do menu_esc.py.

- UI/Components/ItemEditor/: ItemEditLive (camada ao vivo: ItemTable, ItemMeta e View por cima do jogo, para TODO jogador),
  ItemEditorWindow (janela, só GM 99), ItemImage (BMP/SPR montados no client), ItemPack (Baixar pacote .zip), de
  patches/editor-itens/.
- MapEngine: prepara a janela e, a cada mapa pronto, pede as correções (só a 1ª vez vai ao servidor) e reabre a janela.
- ExtensionBridge: transporte @itemedui (ponte por pacote) e o aviso `@@event itemedit <id> <versão>`.
- Clique direito em item (ItemMenu e ItemSlot), atalho no HotkeyHub e cartão no Esc: o próprio ItemEditorWindow
  (globalThis.__itemEditor.menuEntries, Hotkeys.register, globalThis.__escTiles).
Servidor: módulo Midgard `itemedit` (third-party/midgard/.../itemedit.hpp). Arquivos: launcher/itemfiles.py (porta 3340).
Plano: ro-source/docs/editor-itens/PLANO.md; prévia aprovada: ro-source/docs/editor-itens/preview.html.
"""
from pathlib import Path
import shutil

from selo import add_after

FILES = ('ItemEditLive.js', 'ItemEditorWindow.js', 'ItemImage.js', 'ItemPack.js', 'DescModels.js', 'AjudaBonus.js')


def apply(root: Path, rb: Path):
    dst = rb / 'src/UI/Components/ItemEditor'
    dst.mkdir(parents=True, exist_ok=True)
    for name in FILES:
        shutil.copyfile(root / 'patches/editor-itens' / name, dst / name)
    request = "?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));"
    imp = "\nimport ItemEditorWindow from 'UI/Components/ItemEditor/ItemEditorWindow.js'; // editor de itens (#930)"
    for file, edits in {
        'src/Engine/MapEngine.js': [
            (add_after, "import LootFiltroWindow from 'UI/Components/LootFiltro/LootFiltroWindow.js';", imp, 'ItemEditor/ItemEditorWindow.js'),
            (add_after, '\t\t\tLootFiltroWindow.prepare();', '\n\t\t\tItemEditorWindow.prepare();', 'ItemEditorWindow.prepare();'),
            # a cada mapa pronto: correções do servidor (1ª vez) e a janela volta se estava aberta (teleporte desmonta tudo)
            (add_after, '\t\tLootFiltro.append();', '\n\t\tItemEditorWindow.mapReady?.(); // editor de itens (#929)', 'ItemEditorWindow.mapReady'),
        ],
        'src/Plugins/Ragnarok/ExtensionBridge.mjs': [
            (add_after, "        if (command === 'lootf') component('LootFiltro')?.serverEvent?.(text);",
             "\n        if (command === 'itemedit') component('ItemEditorWindow')?.serverEvent?.(text);", "command === 'itemedit'"),
            (add_after, "    component('LootFiltro')" + request, "\n    component('ItemEditorWindow')" + request,
             "component('ItemEditorWindow')?.setTransport"),
        ],
        'src/UI/UIScale.js': [
            (add_after, '\tLootFiltroWindow: TOP_LEFT,', '\n\tItemEditorWindow: TOP_LEFT,', 'ItemEditorWindow: TOP_LEFT'),
        ],
    }.items():
        path = rb / file
        s = path.read_text(encoding='utf-8')
        for fn, anchor, block, marker in edits:
            s = fn(s, anchor, block, marker, path)
        path.write_bytes(s.encode('utf-8'))
    print('installed Editor de itens (camada ao vivo, janela, pacote, menu e atalho) (#929-#933)')
