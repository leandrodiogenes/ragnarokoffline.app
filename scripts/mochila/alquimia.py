"""Instala a Alquimia (épico 59, patches/AlquimiaWindow.*, AlquimiaConta.js e o admin de receitas AlquimiaReceitas.*, #1189): janela, ícone da HUD e ponte @alqui.
Instala também o CraftKit (plano e produção em lote) e o OficioKit (nível, espaços de buff e Onde caçar), comuns à Cozinha.
Aplicado depois de dps.py (usa as linhas dele como âncora) e de item_grid.py (MarketPrices).
Servidor: third-party/midgard (alquimia.cpp)."""
from pathlib import Path
import shutil

from selo import add_after, add_before


def apply(root: Path, rb: Path):
    dst = rb / 'src/UI/Components/AlquimiaWindow'
    dst.mkdir(parents=True, exist_ok=True)
    for name in ('AlquimiaWindow.js', 'AlquimiaWindow.html', 'AlquimiaWindow.css', 'AlquimiaConta.js', 'AlquimiaDados.js', 'AlquimiaGuia.js',
                 'AlquimiaReceitas.js', 'AlquimiaReceitas.html', 'AlquimiaReceitas.css', 'AlquimiaReceitaTexto.js'):
        shutil.copyfile(root / 'patches' / name, dst / name)
    kit = rb / 'src/UI/Components/CraftKit'
    kit.mkdir(parents=True, exist_ok=True)
    for name in ('CraftKit.js', 'OficioKit.js'):
        shutil.copyfile(root / 'patches' / name, kit / name)
    request = "?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));"
    for file, edits in {
        'src/Engine/MapEngine.js': [
            (add_after, "import DpsWindow, { dpsIcon, dpsStrip } from 'UI/Components/DpsWindow/DpsWindow.js';",
             "\nimport AlquimiaWindow, { alquimiaIcon } from 'UI/Components/AlquimiaWindow/AlquimiaWindow.js';\n"
             "import AlquimiaReceitas from 'UI/Components/AlquimiaWindow/AlquimiaReceitas.js';", 'UI/Components/AlquimiaWindow/AlquimiaReceitas.js'),
            (add_after, '\t\t\tdpsStrip.prepare();', '\n\t\t\tAlquimiaWindow.prepare();\n\t\t\tAlquimiaReceitas.prepare();\n\t\t\talquimiaIcon.prepare();', 'AlquimiaWindow.prepare();'),
            (add_after, '\t\tdpsIcon.append();', '\n\t\talquimiaIcon.append();\n\t\tAlquimiaReceitas.back();', 'alquimiaIcon.append();'),
            (add_after, "\t\t\tHudButtonDock.register({ icon: dpsIcon, label: 'Medidor de DPS', rank: 22 });",
             "\n\t\t\tHudButtonDock.register({ icon: alquimiaIcon, label: 'Alquimia', rank: 24 });", 'HudButtonDock.register({ icon: alquimiaIcon'),
        ],
        'src/Plugins/Ragnarok/ExtensionBridge.mjs': [
            (add_after, "    component('DpsWindow')" + request, "\n    component('AlquimiaWindow')" + request + "\n    component('AlquimiaReceitas')" + request, "component('AlquimiaWindow')?.setTransport"),
            (add_before, '        Runtime.serverEvent(command, text);',
             "        if (command === 'alquimia') component('AlquimiaWindow')?.serverEvent?.(text);\n", "command === 'alquimia'"),
        ],
        'src/UI/UIScale.js': [
            (add_after, '\tDpsWindow: TOP_LEFT,', '\n\tAlquimiaIcon: TOP_RIGHT,\n\tAlquimiaWindow: TOP_LEFT,\n\tAlquimiaReceitas: TOP_LEFT,', 'AlquimiaWindow: TOP_LEFT'),
        ],
    }.items():
        path = rb / file
        source = path.read_text(encoding='utf-8')
        for fn, anchor, block, marker in edits:
            source = fn(source, anchor, block, marker, path)
        path.write_text(source, encoding='utf-8', newline='\n')
    print('installed Alquimia window and HUD icon')
