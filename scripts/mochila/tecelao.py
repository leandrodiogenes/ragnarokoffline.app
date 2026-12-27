"""Instala o Tecelão (épico 91, patches/tecelao): janela, admin, ícone da HUD, nome e desenho dos itens próprios e a ponte @tecui.
Aplicado depois de ferreiro.py (usa as linhas dele como âncora e o OficioTela que ele instala). Servidor: third-party/midgard (tecelao.cpp).
Dados: docs/tecelao/gerar.py. Prévia: ro-source/docs/tecelao/preview.html."""
from pathlib import Path
import json
import shutil

from selo import add_after, add_before

GUARD = 'Tecelão (#1482)'
FILES = ('Tecelao.js', 'TecelaoGuia.js', 'TecelaoWindow.js', 'TecelaoWindow.html', 'TecelaoWindow.css', 'TecelaoAdmin.js', 'TecelaoAdmin.html', 'TecelaoAdmin.css')


def items(root: Path, rb: Path):
    """Nome, arte e descrição dos itens próprios no ItemTable.js, como em cozinha.py."""
    path = rb / 'src/DB/Items/ItemTable.js'
    source = ''.join(line for line in path.read_text(encoding='utf-8').splitlines(True) if f'// {GUARD}' not in line)   # o patch_client roda sobre o que já está lá
    lines = ''
    for x in json.loads((root / 'patches/tecelao/itens.json').read_text(encoding='utf-8')):
        art = ''.join('\\x%02x' % b for b in x['arte'].encode('cp949'))
        name, desc = json.dumps(x['nome'], ensure_ascii=False), json.dumps(x['desc'], ensure_ascii=False)
        lines += (f"\t{x['id']}: {{ ClassNum: 0, identifiedDisplayName: {name}, unidentifiedDisplayName: {name}, identifiedResourceName: '{art}', "
                  f"unidentifiedResourceName: '{art}', identifiedDescriptionName: {desc}, unidentifiedDescriptionName: {desc}, slotCount: 0 }}, // {GUARD}\n")
    anchor = 'export default {\n'
    if source.count(anchor) != 1:
        raise SystemExit('tecelao.py: âncora do ItemTable.js mudou')
    path.write_text(source.replace(anchor, anchor + lines, 1), encoding='utf-8', newline='\n')


def apply(root: Path, rb: Path):
    items(root, rb)
    dst = rb / 'src/UI/Components/TecelaoWindow'
    dst.mkdir(parents=True, exist_ok=True)
    for name in FILES:
        shutil.copyfile(root / 'patches/tecelao' / name, dst / name)
    request = "?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));"
    for file, edits in {
        'src/Engine/MapEngine.js': [
            (add_after, "import FerreiroAdmin from 'UI/Components/FerreiroWindow/FerreiroAdmin.js';",
             "\nimport TecelaoWindow, { tecelaoIcon } from 'UI/Components/TecelaoWindow/TecelaoWindow.js';\nimport TecelaoAdmin from 'UI/Components/TecelaoWindow/TecelaoAdmin.js';", 'UI/Components/TecelaoWindow/TecelaoAdmin.js'),
            (add_after, '\t\t\tferreiroIcon.prepare();', '\n\t\t\tTecelaoWindow.prepare();\n\t\t\tTecelaoAdmin.prepare();\n\t\t\ttecelaoIcon.prepare();', 'TecelaoWindow.prepare();'),
            (add_after, '\t\tferreiroIcon.append();', '\n\t\ttecelaoIcon.append();', 'tecelaoIcon.append();'),
            (add_after, "\t\t\tHudButtonDock.register({ icon: ferreiroIcon, label: 'Ferreiro', rank: 25.5 });",
             "\n\t\t\tHudButtonDock.register({ icon: tecelaoIcon, label: 'Tecelão', rank: 25.7 });", 'HudButtonDock.register({ icon: tecelaoIcon'),
        ],
        'src/Plugins/Ragnarok/ExtensionBridge.mjs': [
            (add_after, "    component('FerreiroWindow')" + request, "\n    component('TecelaoWindow')" + request, "component('TecelaoWindow')?.setTransport"),
            (add_before, '        Runtime.serverEvent(command, text);', "        if (command === 'tecelao') component('TecelaoWindow')?.serverEvent?.(text);\n", "command === 'tecelao'"),
        ],
        'src/UI/UIScale.js': [
            (add_after, '\tFerreiroAdmin: TOP_LEFT,', '\n\tTecelaoIcon: TOP_RIGHT,\n\tTecelaoWindow: TOP_LEFT,\n\tTecelaoAdmin: TOP_LEFT,', 'TecelaoWindow: TOP_LEFT'),
        ],
    }.items():
        path = rb / file
        source = path.read_text(encoding='utf-8')
        for fn, anchor, block, marker in edits:
            source = fn(source, anchor, block, marker, path)
        path.write_text(source, encoding='utf-8', newline='\n')
    print('installed Tecelão (janela, admin, HUD e itens)')
