"""Instala a Tudo que eu tenho (épico 97, patches/tudo): janela, ícone da HUD, dados (Tudo.js), uso dos itens (TudoUso.js) e a ponte @tudoui.
Aplicado depois de banco.py (usa as linhas dele como âncora). Os botões da Mochila e da Kafra estão no InventarioPlus.js. Usa KafraLote, StoragePages,
ItemGrid, ItemMenu e ItemMarks, instalados na mesma rodada. Servidor: third-party/midgard (tudo.cpp). Plano: ro-source/docs/itens-por-uso/PLANO.md."""
from pathlib import Path
import shutil

from selo import add_after


def apply(root: Path, rb: Path):
    dst = rb / 'src/UI/Components/TudoWindow'
    dst.mkdir(parents=True, exist_ok=True)
    for name in ('Tudo.js', 'TudoUso.js', 'TudoWindow.js', 'TudoWindow.html', 'TudoWindow.css'):
        shutil.copyfile(root / 'patches/tudo' / name, dst / name)
    request = "?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));"
    for file, edits in {
        'src/Engine/MapEngine.js': [
            ("import BancoWindow, { bancoIcon } from 'UI/Components/BancoWindow/BancoWindow.js';",
             "\nimport TudoWindow, { tudoIcon } from 'UI/Components/TudoWindow/TudoWindow.js';", 'UI/Components/TudoWindow/TudoWindow.js'),
            ('\t\t\tbancoIcon.prepare();', '\n\t\t\tTudoWindow.prepare();\n\t\t\ttudoIcon.prepare();', 'TudoWindow.prepare();'),
            ('\t\tbancoIcon.append();', '\n\t\ttudoIcon.append();', 'tudoIcon.append();'),
            ("\t\t\tHudButtonDock.register({ icon: bancoIcon, label: 'Banco de itens', rank: 27 });",
             "\n\t\t\tHudButtonDock.register({ icon: tudoIcon, label: 'Tudo que eu tenho', rank: 9.5 });", 'HudButtonDock.register({ icon: tudoIcon'),
        ],
        'src/Plugins/Ragnarok/ExtensionBridge.mjs': [
            ("    component('BancoWindow')" + request, "\n    component('TudoWindow')" + request, "component('TudoWindow')?.setTransport"),
        ],
        'src/UI/UIScale.js': [
            ('\tBancoWindow: TOP_LEFT,', '\n\tTudoIcon: TOP_RIGHT,\n\tTudoWindow: TOP_LEFT,', 'TudoWindow: TOP_LEFT'),
        ],
    }.items():
        path = rb / file
        source = path.read_text(encoding='utf-8')
        for anchor, block, marker in edits:
            source = add_after(source, anchor, block, marker, path)
        path.write_text(source, encoding='utf-8', newline='\n')
    print('installed Tudo que eu tenho (janela, HUD, dados e usos)')
