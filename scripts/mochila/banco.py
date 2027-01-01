"""Instala o Banco de itens (épico 82, patches/banco): janela, ícone da HUD, Banco.js (de onde vem cada item, para qualquer janela) e a ponte @bancoui.
Aplicado depois de armario.py (usa as linhas dele como âncora e o catálogo de visuais). A tela usa também CaixasApi, ItemEditLive, MarketPrices e
MobTooltip, que outros módulos instalam na mesma rodada. Servidor: third-party/midgard (banco.cpp). Prévia: ro-source/docs/banco-itens/preview.html."""
from pathlib import Path
import shutil

from selo import add_after


def apply(root: Path, rb: Path):
    dst = rb / 'src/UI/Components/BancoWindow'
    dst.mkdir(parents=True, exist_ok=True)
    for name in ('Banco.js', 'BancoWindow.js', 'BancoIncluir.js', 'BancoOnde.js', 'BancoWindow.html', 'BancoWindow.css'):
        shutil.copyfile(root / 'patches/banco' / name, dst / name)
    request = "?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));"
    for file, edits in {
        'src/Engine/MapEngine.js': [
            ("import ArmarioWindow, { armarioIcon } from 'UI/Components/ArmarioWindow/ArmarioWindow.js';",
             "\nimport BancoWindow, { bancoIcon } from 'UI/Components/BancoWindow/BancoWindow.js';", 'UI/Components/BancoWindow/BancoWindow.js'),
            ('\t\t\tarmarioIcon.prepare();', '\n\t\t\tBancoWindow.prepare();\n\t\t\tbancoIcon.prepare();', 'BancoWindow.prepare();'),
            ('\t\tarmarioIcon.append();', '\n\t\tbancoIcon.append();', 'bancoIcon.append();'),
            ("\t\t\tHudButtonDock.register({ icon: armarioIcon, label: 'Armário de visuais', rank: 26 });",
             "\n\t\t\tHudButtonDock.register({ icon: bancoIcon, label: 'Banco de itens', rank: 27 });", 'HudButtonDock.register({ icon: bancoIcon'),
        ],
        'src/Plugins/Ragnarok/ExtensionBridge.mjs': [
            ("    component('ArmarioWindow')" + request, "\n    component('BancoWindow')" + request, "component('BancoWindow')?.setTransport"),
        ],
        'src/UI/UIScale.js': [
            ('\tArmarioWindow: TOP_LEFT,', '\n\tBancoIcon: TOP_RIGHT,\n\tBancoWindow: TOP_LEFT,', 'BancoWindow: TOP_LEFT'),
        ],
    }.items():
        path = rb / file
        source = path.read_text(encoding='utf-8')
        for anchor, block, marker in edits:
            source = add_after(source, anchor, block, marker, path)
        path.write_text(source, encoding='utf-8', newline='\n')
    print('installed Banco de itens (janela, HUD e origens dos itens)')
