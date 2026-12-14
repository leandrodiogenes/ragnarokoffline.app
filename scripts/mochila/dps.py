"""Instala o Medidor de DPS nativo (épico 36, #598) depois de treino.py: motor, janela, faixa, ícone da HUD e ponte @dpsui."""
from pathlib import Path
import shutil
from selo import add_after, add_before


def apply(root: Path, rb: Path):
    dst = rb / 'src/UI/Components/DpsWindow'
    dst.mkdir(parents=True, exist_ok=True)
    for name in ('DpsMeter.js', 'DpsIcons.js', 'DpsWindow.js', 'DpsWindow.html', 'DpsWindow.css'):
        shutil.copyfile(root / 'patches' / name, dst / name)
    request = "?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));"
    for file, edits in {
        'src/Engine/MapEngine.js': [
            (add_after, "import TreinoWindow, { treinoIcon } from 'UI/Components/TreinoWindow/TreinoWindow.js';",
             "\nimport DpsWindow, { dpsIcon, dpsStrip } from 'UI/Components/DpsWindow/DpsWindow.js';", 'UI/Components/DpsWindow/DpsWindow.js'),
            (add_after, '\t\t\ttreinoIcon.prepare();', '\n\t\t\tDpsWindow.prepare();\n\t\t\tdpsIcon.prepare();\n\t\t\tdpsStrip.prepare();', 'DpsWindow.prepare();'),
            (add_after, '\t\ttreinoIcon.append();', '\n\t\tdpsIcon.append();', 'dpsIcon.append();'),
            (add_after, "\t\t\tHudButtonDock.register({ icon: treinoIcon, label: 'Campo de Treino', rank: 21 });",
             "\n\t\t\tHudButtonDock.register({ icon: dpsIcon, label: 'Medidor de DPS', rank: 22 });", "HudButtonDock.register({ icon: dpsIcon"),
        ],
        'src/Plugins/Ragnarok/ExtensionBridge.mjs': [
            (add_after, "    component('TreinoWindow')" + request,
             "\n    component('DpsWindow')" + request, "component('DpsWindow')?.setTransport"),
            (add_before, '        Runtime.serverEvent(command, text);',
             "        if (command === 'dps') component('DpsWindow')?.serverEvent?.(text);\n", "command === 'dps'"),
        ],
        # #613: o equipamento de cada luta sai da lista do Equipamento (vestido de verdade), não da mochila
        'src/UI/Components/Equipment/EquipmentCommon.js': [
            (add_before, '\t\tconst root = Component.getRoot();\n\t\tconst selector = getSelectorFromLocation(location);',
             '\t\titem.__worn = location;   // Medidor de DPS: onde está vestido\n', 'item.__worn = location;'),
            (add_after, '\tComponent.getWorn = index => _list[index] || null;',
             '\n\t// Medidor de DPS: tudo o que está vestido\n\tComponent.getWornList = () => Object.values(_list);', 'Component.getWornList'),
        ],
        'src/UI/UIScale.js': [
            (add_after, '\tTreinoWindow: TOP_LEFT,', '\n\tDpsIcon: TOP_RIGHT,\n\tDpsStrip: TOP_LEFT,\n\tDpsWindow: TOP_LEFT,', 'DpsWindow: TOP_LEFT'),
        ],
    }.items():
        path = rb / file
        source = path.read_text(encoding='utf-8')
        for fn, anchor, block, marker in edits:
            source = fn(source, anchor, block, marker, path)
        path.write_text(source, encoding='utf-8', newline='\n')
    print('installed Medidor de DPS window, strip and HUD icon')
