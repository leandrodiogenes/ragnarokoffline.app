"""Instala a Cozinha (épico 81, patches/Cozinha*): janela, ícone da HUD, admin de receitas e ponte @cozui.
Aplicado depois de alquimia.py: usa as linhas dela como âncora, o CraftKit que ela instala e a CSS do admin dela.
Os dados dos pratos (CozinhaDados.js) saem de docs/cozinha/gerar.py. Servidor: third-party/midgard (cozinha.cpp)."""
from pathlib import Path
import json
import shutil

from selo import add_after, add_before


GUARD = 'Cozinha (#1250)'
# Ícones dos espaços de buff (22911 a 22916, mesa.cpp), com figuras que o jogo já tem. A faixa 20000-22999 é a que o client reserva para mods.
SEATS = [('gogi.tga', 'Prato principal'), ('\\xbf\\xa1\\xc0\\xcc\\xb6\\xf3\\x31.tga', 'Bebida'), ('\\xbf\\xf4\\xc0\\xbd\\xb9\\xf6\\xbc\\xb8.tga', 'Sobremesa'), ('item.tga', 'Poção'),
         ('str_gogi.tga', 'Lanche'), ('efst_def.tga', 'Revestimento')]


def items(root: Path, rb: Path):
    """Nome, arte e descrição dos itens próprios no ItemTable.js (como a Caixa de Itens, caixa.py) e os ícones dos espaços."""
    path = rb / 'src/DB/Items/ItemTable.js'
    source = path.read_text(encoding='utf-8')
    if GUARD not in source:
        lines = ''
        for x in json.loads((root / 'patches/cozinha/itens.json').read_text(encoding='utf-8')):
            # O DBManager guarda o nome da arte como os BYTES CP949 lidos em latin1 (ver caixa.py).
            art = ''.join('\\x%02x' % b for b in x['arte'].encode('cp949'))
            name, desc = json.dumps(x['nome'], ensure_ascii=False), json.dumps(x['desc'], ensure_ascii=False)
            lines += (f"\t{x['id']}: {{ ClassNum: 0, identifiedDisplayName: {name}, unidentifiedDisplayName: {name}, identifiedResourceName: '{art}', "
                      f"unidentifiedResourceName: '{art}', identifiedDescriptionName: {desc}, unidentifiedDescriptionName: {desc}, slotCount: 0 }}, // {GUARD}\n")
        anchor = 'export default {\n'
        if source.count(anchor) != 1:
            raise SystemExit('cozinha.py: âncora do ItemTable.js mudou')
        path.write_text(source.replace(anchor, anchor + lines, 1), encoding='utf-8', newline='\n')
    path = rb / 'src/DB/Status/StatusInfo.js'
    source = path.read_text(encoding='utf-8')
    if GUARD not in source:
        block = ''.join(f"StatusInfo[{22911 + k}] = {{ icon: '{icon}', haveTimeLimit: 1, posTimeLimitStr: 2, descript: [['Cozinha: {name}', COLOR_TITLE_BUFF], ['%s', COLOR_TIME], "
                        f"['Sem este ícone, o espaço está livre.']] }}; // {GUARD}\n" for k, (icon, name) in enumerate(SEATS))
        anchor = 'export default StatusInfo;'
        if source.count(anchor) != 1:
            raise SystemExit('cozinha.py: âncora do StatusInfo.js mudou')
        path.write_text(source.replace(anchor, block + '\n' + anchor, 1), encoding='utf-8', newline='\n')


def apply(root: Path, rb: Path):
    items(root, rb)
    dst = rb / 'src/UI/Components/CozinhaWindow'
    dst.mkdir(parents=True, exist_ok=True)
    for name in ('CozinhaWindow.js', 'CozinhaWindow.html', 'CozinhaWindow.css', 'CozinhaConta.js', 'CozinhaDados.js', 'CozinhaGuia.js', 'CozinhaMesa.js',
                 'CozinhaReceitas.js', 'CozinhaReceitas.html', 'CozinhaReceitaTexto.js'):
        shutil.copyfile(root / 'patches' / name, dst / name)
    request = "?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));"
    for file, edits in {
        'src/Engine/MapEngine.js': [
            (add_after, "import AlquimiaReceitas from 'UI/Components/AlquimiaWindow/AlquimiaReceitas.js';",
             "\nimport CozinhaWindow, { cozinhaIcon } from 'UI/Components/CozinhaWindow/CozinhaWindow.js';\n"
             "import CozinhaReceitas from 'UI/Components/CozinhaWindow/CozinhaReceitas.js';", 'UI/Components/CozinhaWindow/CozinhaReceitas.js'),
            (add_after, '\t\t\talquimiaIcon.prepare();', '\n\t\t\tCozinhaWindow.prepare();\n\t\t\tCozinhaReceitas.prepare();\n\t\t\tcozinhaIcon.prepare();', 'CozinhaWindow.prepare();'),
            (add_after, '\t\tAlquimiaReceitas.back();', '\n\t\tcozinhaIcon.append();\n\t\tCozinhaReceitas.back();', 'cozinhaIcon.append();'),
            (add_after, "\t\t\tHudButtonDock.register({ icon: alquimiaIcon, label: 'Alquimia', rank: 24 });",
             "\n\t\t\tHudButtonDock.register({ icon: cozinhaIcon, label: 'Cozinha', rank: 25 });", 'HudButtonDock.register({ icon: cozinhaIcon'),
        ],
        'src/Plugins/Ragnarok/ExtensionBridge.mjs': [
            (add_after, "    component('AlquimiaReceitas')" + request, "\n    component('CozinhaWindow')" + request + "\n    component('CozinhaReceitas')" + request, "component('CozinhaWindow')?.setTransport"),
            (add_before, '        Runtime.serverEvent(command, text);',
             "        if (command === 'cozinha') component('CozinhaWindow')?.serverEvent?.(text);\n", "command === 'cozinha'"),
        ],
        'src/UI/UIScale.js': [
            (add_after, '\tAlquimiaReceitas: TOP_LEFT,', '\n\tCozinhaIcon: TOP_RIGHT,\n\tCozinhaWindow: TOP_LEFT,\n\tCozinhaReceitas: TOP_LEFT,', 'CozinhaWindow: TOP_LEFT'),
        ],
    }.items():
        path = rb / file
        source = path.read_text(encoding='utf-8')
        for fn, anchor, block, marker in edits:
            source = fn(source, anchor, block, marker, path)
        path.write_text(source, encoding='utf-8', newline='\n')
    print('installed Cozinha window and HUD icon')
