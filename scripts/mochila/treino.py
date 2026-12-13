"""Instala a janela do Campo de Treino (épico 35, #502) depois de bossnia.py: janela, ícone da HUD e ponte @treinoui."""
from pathlib import Path
import shutil
from selo import add_after, add_before


def apply(root: Path, rb: Path):
    dst = rb / 'src/UI/Components/TreinoWindow'
    dst.mkdir(parents=True, exist_ok=True)
    for name in ('TreinoWindow.js', 'TreinoWindow.html', 'TreinoWindow.css'):
        shutil.copyfile(root / 'patches' / name, dst / name)
    request = "?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));"
    for file, edits in {
        'src/Engine/MapEngine.js': [
            (add_after, "import BossniaWindow, { bossniaIcon } from 'UI/Components/BossniaWindow/BossniaWindow.js';",
             "\nimport TreinoWindow, { treinoIcon } from 'UI/Components/TreinoWindow/TreinoWindow.js';", 'UI/Components/TreinoWindow/TreinoWindow.js'),
            (add_after, '\t\t\tbossniaIcon.prepare();', '\n\t\t\tTreinoWindow.prepare();\n\t\t\ttreinoIcon.prepare();', 'TreinoWindow.prepare();'),
            (add_after, '\t\tbossniaIcon.append();', '\n\t\ttreinoIcon.append();', 'treinoIcon.append();'),
            (add_after, "HudButtonDock.register({ icon: bossniaIcon, label: 'Bossnia', rank: 20 });",
             "\n\t\t\tHudButtonDock.register({ icon: treinoIcon, label: 'Campo de Treino', rank: 21 });", "HudButtonDock.register({ icon: treinoIcon"),
        ],
        'src/Plugins/Ragnarok/ExtensionBridge.mjs': [
            (add_after, "    component('BossniaWindow')" + request,
             "\n    component('TreinoWindow')" + request, "component('TreinoWindow')?.setTransport"),
            (add_before, '        Runtime.serverEvent(command, text);',
             "        if (command === 'treino') component('TreinoWindow')?.serverEvent?.(text);\n", "command === 'treino'"),
        ],
        'src/UI/UIScale.js': [
            (add_after, '\tBossniaWindow: TOP_LEFT,', '\n\tTreinoIcon: TOP_RIGHT,\n\tTreinoWindow: TOP_LEFT,', 'TreinoWindow: TOP_LEFT'),
        ],
    }.items():
        path = rb / file
        source = path.read_text(encoding='utf-8')
        for fn, anchor, block, marker in edits:
            source = fn(source, anchor, block, marker, path)
        path.write_text(source, encoding='utf-8', newline='\n')
    print('installed Campo de Treino window and HUD icon')
