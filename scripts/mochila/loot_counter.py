"""Instala o Contador de Loot (épico 51, #728-#732) depois de resumo_caca.py: o widget em forma de inventário, as janelinhas
(opções, item fixo, meta) e o relatório. Ponte: pedidos pelo @lootui, eventos `@@event loot`. Cartão em Esc → Itens pelo
`globalThis.__escTiles` (MenuEsc.js). Servidor: third-party/midgard/.../loot.cpp. Prévia aprovada: ro-source/docs/loot/preview.html."""
from pathlib import Path
import shutil

from selo import add_after, add_before


def apply(root: Path, rb: Path):
    dst = rb / 'src/UI/Components/LootCounter'
    dst.mkdir(parents=True, exist_ok=True)
    for name in ('LootCounter.js', 'LootCounter.css'):
        shutil.copyfile(root / 'patches' / name, dst / name)
    request = "?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));"
    imp = "import LootCounter, { lootDialog, lootRelatorio } from 'UI/Components/LootCounter/LootCounter.js';"
    for file, edits in {
        'src/Engine/MapEngine.js': [
            (add_after, "import ResumoCaca, { resumoOpcoes, resumoRelatorio } from 'UI/Components/ResumoCaca/ResumoCaca.js';", '\n' + imp, imp),
            (add_after, '\t\t\tResumoCaca.prepare();', '\n\t\t\tLootCounter.prepare();\n\t\t\tlootDialog.prepare();\n\t\t\tlootRelatorio.prepare();', 'LootCounter.prepare();'),
            (add_after, '\t\tResumoCaca.append();', '\n\t\tLootCounter.append();', 'LootCounter.append();'),
        ],
        'src/Plugins/Ragnarok/ExtensionBridge.mjs': [
            (add_after, "        if (command === 'botres') component('ResumoCaca')?.serverEvent?.(text);",
             "\n        if (command === 'loot') component('LootCounter')?.serverEvent?.(text);", "command === 'loot'"),
            (add_after, "    component('ResumoCaca')" + request, "\n    component('LootCounter')" + request, "component('LootCounter')?.setTransport"),
        ],
        'src/UI/UIScale.js': [
            (add_after, '\tResumoCacaRelatorio: TOP_LEFT,', '\n\tLootCounter: TOP_LEFT,\n\tLootCounterDialog: TOP_LEFT,\n\tLootCounterRelatorio: TOP_LEFT,', 'LootCounterDialog: TOP_LEFT'),
        ],
    }.items():
        path = rb / file
        s = path.read_text(encoding='utf-8')
        for fn, anchor, block, marker in edits:
            s = fn(s, anchor, block, marker, path)
        path.write_bytes(s.encode('utf-8'))
    print('installed Contador de Loot (widget, janelinhas e relatório)')
