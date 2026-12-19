"""Instala o Filtro de Loot (épico 48, #881-#885) depois de loot_counter.py: o widget (LootFiltro.js) e a janela
(LootFiltroWindow.js). Ponte: pedidos pelo @lootfui, eventos `@@event lootf`. Cartão em Esc → Itens pelo `globalThis.__escTiles`.
Os menus do Contador de Loot, do Atlas e da Mochila chamam `globalThis.__lootFiltro.menu(...)` (nos próprios arquivos deles).
Servidor: third-party/midgard/.../lootfiltro.cpp. Prévia aprovada: ro-source/docs/lootfiltro/preview.html."""
from pathlib import Path
import shutil

from selo import add_after


def apply(root: Path, rb: Path):
    dst = rb / 'src/UI/Components/LootFiltro'
    dst.mkdir(parents=True, exist_ok=True)
    for name in ('LootFiltro.js', 'LootFiltro.css', 'LootFiltroWindow.js', 'LootFiltroWindow.css'):
        shutil.copyfile(root / 'patches' / name, dst / name)
    request = "?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));"
    imp = ("import LootFiltro from 'UI/Components/LootFiltro/LootFiltro.js';\n"
           "import LootFiltroWindow from 'UI/Components/LootFiltro/LootFiltroWindow.js';")
    for file, edits in {
        'src/Engine/MapEngine.js': [
            (add_after, "import LootCounter, { lootDialog, lootRelatorio } from 'UI/Components/LootCounter/LootCounter.js';", '\n' + imp, 'LootFiltro/LootFiltro.js'),
            (add_after, '\t\t\tlootRelatorio.prepare();', '\n\t\t\tLootFiltro.prepare();\n\t\t\tLootFiltroWindow.prepare();', 'LootFiltro.prepare();'),
            (add_after, '\t\tLootCounter.append();', '\n\t\tLootFiltro.append();', 'LootFiltro.append();'),
        ],
        'src/Plugins/Ragnarok/ExtensionBridge.mjs': [
            (add_after, "        if (command === 'loot') component('LootCounter')?.serverEvent?.(text);",
             "\n        if (command === 'lootf') component('LootFiltro')?.serverEvent?.(text);", "command === 'lootf'"),
            (add_after, "    component('LootCounter')" + request, "\n    component('LootFiltro')" + request, "component('LootFiltro')?.setTransport"),
        ],
        'src/UI/UIScale.js': [
            (add_after, '\tLootCounterRelatorio: TOP_LEFT,', '\n\tLootFiltro: TOP_LEFT,\n\tLootFiltroWindow: TOP_LEFT,', 'LootFiltroWindow: TOP_LEFT'),
        ],
    }.items():
        path = rb / file
        s = path.read_text(encoding='utf-8')
        for fn, anchor, block, marker in edits:
            s = fn(s, anchor, block, marker, path)
        path.write_bytes(s.encode('utf-8'))
    print('installed Filtro de Loot (widget e janela)')
