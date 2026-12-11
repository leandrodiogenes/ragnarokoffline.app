"""Instala a janela nativa da Bossnia depois de caixa.py."""
from pathlib import Path
import shutil
from selo import add_after, add_before


def apply(root: Path, rb: Path):
    dst = rb / 'src/UI/Components/BossniaWindow'
    dst.mkdir(parents=True, exist_ok=True)
    for name in ('BossniaWindow.js', 'BossniaWindow.html', 'BossniaWindow.css'):
        shutil.copyfile(root / 'patches' / name, dst / name)
    request = "?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));"
    for file, edits in {
        'src/Engine/MapEngine.js': [
            (add_after, "import CaixaWindow, { caixaConfig } from 'UI/Components/CaixaWindow/CaixaWindow.js';",
             "\nimport BossniaWindow, { bossniaIcon } from 'UI/Components/BossniaWindow/BossniaWindow.js';", 'UI/Components/BossniaWindow/BossniaWindow.js'),
            (add_after, '\t\t\tcaixaConfig.prepare();', '\n\t\t\tBossniaWindow.prepare();\n\t\t\tbossniaIcon.prepare();', 'BossniaWindow.prepare();'),
            (add_after, '\t\tCaixaWindow.reopen();', '\n\t\tbossniaIcon.append();', 'bossniaIcon.append();'),
            (add_after, "HudButtonDock.register({ icon: albumIcon, label: 'Álbum de Cartas', rank: 19 });",
             "\n\t\t\tHudButtonDock.register({ icon: bossniaIcon, label: 'Bossnia', rank: 20 });", "HudButtonDock.register({ icon: bossniaIcon"),
        ],
        'src/Plugins/Ragnarok/ExtensionBridge.mjs': [
            (add_after, "    component('CaixaWindow')" + request,
             "\n    component('BossniaWindow')" + request, "component('BossniaWindow')?.setTransport"),
            (add_before, '        Runtime.serverEvent(command, text);',
             "        if (command === 'bossnia') component('BossniaWindow')?.serverEvent?.(text);\n", "command === 'bossnia'"),
        ],
        'src/UI/UIScale.js': [
            (add_after, '\tCaixaConfig: TOP_LEFT,', '\n\tBossniaIcon: TOP_RIGHT,\n\tBossniaWindow: TOP_LEFT,', 'BossniaWindow: TOP_LEFT'),
        ],
    }.items():
        path = rb / file
        source = path.read_text(encoding='utf-8')
        for fn, anchor, block, marker in edits:
            source = fn(source, anchor, block, marker, path)
        path.write_text(source, encoding='utf-8', newline='\n')
    print('installed Bossnia window and HUD icon')
