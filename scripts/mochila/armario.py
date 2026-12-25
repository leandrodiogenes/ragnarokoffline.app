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
    # Camadas (#1295): o EntityRender passa por aqui só em quem tem pilha
    shutil.copyfile(root / 'patches/armario/Camadas.js', rb / 'src/Renderer/Entity/Camadas.js')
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
        'src/Renderer/Entity/EntityRender.js': [
            (add_after, "import RobeLayer from 'DB/Items/RobeLayer.js';", "\nimport Camadas from './Camadas.js'; // Armário: camadas (#1295)", "from './Camadas.js'"),
            (add_before, '\t\t\t\t\t// Robe: before every layer, right after the body, or after every layer (client lua),',
             '\t\t\t\t\tconst pile = Camadas.of(self); // Armário: camadas (#1295)\n\t\t\t\t\tif (pile) {\n'
             '\t\t\t\t\t\tCamadas.draw(self, pile, order, direction, _position, renderElement, robePlacement);\n'
             '\t\t\t\t\t\tEntityComposer.end();\n\t\t\t\t\t\treturn;\n\t\t\t\t\t}\n\n', 'Camadas.draw('),
        ],
        # Camadas na seleção de personagem (#1297): a última pilha vista, guardada no client
        'src/UI/Components/CharSelect/CharSelectCommon.js': [
            (add_after, "import Entity from 'Renderer/Entity/Entity.js';", "\nimport Camadas from 'Renderer/Entity/Camadas.js'; // Armário: camadas (#1297)", "Renderer/Entity/Camadas.js"),
            (add_before, '\t\tentity.effectState = entity._effectState & ~StatusConst.EffectState.INVISIBLE;',
             '\t\tentity._pile = Camadas.parse(Camadas.recall(character.GID)); // Armário: camadas (#1297)\n', 'entity._pile = Camadas.parse('),
            (add_after, 'hats.some(id => id > 0 && !DB.getHatPath(id, character.sex)) ||',
             '\n\t\t\tCamadas.lacksTable(Camadas.recall(character.GID), character.job, character.sex) || // Armário: camadas (#1297)', 'Camadas.lacksTable('),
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
    print('installed Armário de visuais (janela, HUD, coleção e camadas)')
