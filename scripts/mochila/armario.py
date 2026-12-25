"""Instala o Armário de visuais (épico 69, patches/armario): janela, ícone da HUD, coleção compartilhada (Armario.js) e a ponte @armui.
Aplicado depois de cozinha.py (usa as linhas dela como âncora) e de item_slot.py, item_menu.py, badges.py e tooltip.py, que ele usa.
Servidor: third-party/midgard (armario.cpp). Prévia aprovada: ro-source/docs/armario/preview.html."""
from pathlib import Path
import shutil

from selo import add_after, add_before


def apply(root: Path, rb: Path):
    dst = rb / 'src/UI/Components/ArmarioWindow'
    dst.mkdir(parents=True, exist_ok=True)
    for name in ('Armario.js', 'ArmarioWindow.js', 'ArmarioWindow.html', 'ArmarioWindow.css'):
        shutil.copyfile(root / 'patches/armario' / name, dst / name)
    request = "?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));"
    for file, edits in {
        'src/Engine/MapEngine.js': [
            (add_after, "import CozinhaReceitas from 'UI/Components/CozinhaWindow/CozinhaReceitas.js';",
             "\nimport ArmarioWindow, { armarioIcon } from 'UI/Components/ArmarioWindow/ArmarioWindow.js';", 'UI/Components/ArmarioWindow/ArmarioWindow.js'),
            (add_after, '\t\t\tcozinhaIcon.prepare();', '\n\t\t\tArmarioWindow.prepare();\n\t\t\tarmarioIcon.prepare();', 'ArmarioWindow.prepare();'),
            (add_after, '\t\tcozinhaIcon.append();', '\n\t\tarmarioIcon.append();', 'armarioIcon.append();'),
            (add_after, "\t\t\tHudButtonDock.register({ icon: cozinhaIcon, label: 'Cozinha', rank: 25 });",
             "\n\t\t\tHudButtonDock.register({ icon: armarioIcon, label: 'Armário de visuais', rank: 26 });", 'HudButtonDock.register({ icon: armarioIcon'),
        ],
        'src/Plugins/Ragnarok/ExtensionBridge.mjs': [
            (add_after, "    component('CozinhaWindow')" + request, "\n    component('ArmarioWindow')" + request, "component('ArmarioWindow')?.setTransport"),
            (add_before, '        Runtime.serverEvent(command, text);',
             "        if (command === 'armario') component('ArmarioWindow')?.serverEvent?.(text);\n", "command === 'armario'"),
        ],
        'src/UI/UIScale.js': [
            (add_after, '\tCozinhaReceitas: TOP_LEFT,', '\n\tArmarioIcon: TOP_RIGHT,\n\tArmarioWindow: TOP_LEFT,', 'ArmarioWindow: TOP_LEFT'),
        ],
    }.items():
        path = rb / file
        source = path.read_text(encoding='utf-8')
        for fn, anchor, block, marker in edits:
            source = fn(source, anchor, block, marker, path)
        path.write_text(source, encoding='utf-8', newline='\n')
    print('installed Armário de visuais (janela, HUD e coleção)')
