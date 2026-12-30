"""Instala o Ferreiro (épico 88, patches/ferreiro): janela, admin, ícone da HUD, nome e desenho dos itens próprios e a ponte @ferui.
Aplicado depois de dungeons.py (usa as linhas dela como âncora), alquimia.py (OficioKit), armario.py e banco.py. Servidor: third-party/midgard (ferreiro.cpp).
Dados: docs/ferreiro/gerar.py, gerar.js e gerar_itens.py. Prévia: ro-source/docs/ferreiro/preview.html."""
from pathlib import Path
import json
import shutil

from selo import add_after, add_before

GUARD = 'Ferreiro (#1446)'
FILES = ('Ferreiro.js', 'FerreiroTela.js', 'FerreiroDados.js', 'FerreiroSets.js', 'FerreiroGuia.js', 'FerreiroWindow.js', 'FerreiroWindow.html', 'FerreiroWindow.css', 'FerreiroAdmin.js', 'FerreiroAdmin.html', 'FerreiroAdmin.css')


def items(root: Path, rb: Path):
    """Nome, arte e descrição dos itens próprios no ItemTable.js, como em cozinha.py."""
    path = rb / 'src/DB/Items/ItemTable.js'
    source = ''.join(line for line in path.read_text(encoding='utf-8').splitlines(True) if f'// {GUARD}' not in line)   # o patch_client roda sobre o que já está lá
    lines = ''
    for x in json.loads((root / 'patches/ferreiro/itens.json').read_text(encoding='utf-8')):
        art = ''.join('\\x%02x' % b for b in x['arte'].encode('cp949'))
        name, desc = json.dumps(x['nome'], ensure_ascii=False), json.dumps(x['desc'], ensure_ascii=False)
        lines += (f"\t{x['id']}: {{ ClassNum: 0, identifiedDisplayName: {name}, unidentifiedDisplayName: {name}, identifiedResourceName: '{art}', "
                  f"unidentifiedResourceName: '{art}', identifiedDescriptionName: {desc}, unidentifiedDescriptionName: {desc}, slotCount: 0 }}, // {GUARD}\n")
    anchor = 'export default {\n'
    if source.count(anchor) != 1:
        raise SystemExit('ferreiro.py: âncora do ItemTable.js mudou')
    path.write_text(source.replace(anchor, anchor + lines, 1), encoding='utf-8', newline='\n')


def apply(root: Path, rb: Path):
    items(root, rb)
    dst = rb / 'src/UI/Components/FerreiroWindow'
    dst.mkdir(parents=True, exist_ok=True)
    for name in FILES:
        shutil.copyfile(root / 'patches/ferreiro' / name, dst / name)
    for name in ('OficioTela.js', 'OficioTela.css'):   # comum ao Tecelão
        shutil.copyfile(root / 'patches' / name, rb / 'src/UI/Components/CraftKit' / name)
    request = "?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));"
    for file, edits in {
        'src/Engine/MapEngine.js': [
            (add_after, "import BancoWindow, { bancoIcon } from 'UI/Components/BancoWindow/BancoWindow.js';",
             "\nimport FerreiroWindow, { ferreiroIcon } from 'UI/Components/FerreiroWindow/FerreiroWindow.js';\nimport FerreiroAdmin from 'UI/Components/FerreiroWindow/FerreiroAdmin.js';", 'UI/Components/FerreiroWindow/FerreiroAdmin.js'),
            (add_after, '\t\t\tbancoIcon.prepare();', '\n\t\t\tFerreiroWindow.prepare();\n\t\t\tFerreiroAdmin.prepare();\n\t\t\tferreiroIcon.prepare();', 'FerreiroWindow.prepare();'),
            (add_after, '\t\tbancoIcon.append();', '\n\t\tferreiroIcon.append();', 'ferreiroIcon.append();'),
            (add_after, "\t\t\tHudButtonDock.register({ icon: bancoIcon, label: 'Banco de itens', rank: 27 });",
             "\n\t\t\tHudButtonDock.register({ icon: ferreiroIcon, label: 'Ferreiro', rank: 25.5 });", 'HudButtonDock.register({ icon: ferreiroIcon'),
        ],
        'src/Plugins/Ragnarok/ExtensionBridge.mjs': [
            (add_after, "    component('BancoWindow')" + request, "\n    component('FerreiroWindow')" + request, "component('FerreiroWindow')?.setTransport"),
            (add_before, '        Runtime.serverEvent(command, text);', "        if (command === 'ferreiro') component('FerreiroWindow')?.serverEvent?.(text);\n", "command === 'ferreiro'"),
        ],
        'src/UI/UIScale.js': [
            (add_after, '\tBancoWindow: TOP_LEFT,', '\n\tFerreiroIcon: TOP_RIGHT,\n\tFerreiroWindow: TOP_LEFT,\n\tFerreiroAdmin: TOP_LEFT,', 'FerreiroWindow: TOP_LEFT'),
        ],
    }.items():
        path = rb / file
        source = path.read_text(encoding='utf-8')
        for fn, anchor, block, marker in edits:
            source = fn(source, anchor, block, marker, path)
        path.write_text(source, encoding='utf-8', newline='\n')
    print('installed Ferreiro (janela, admin, HUD e itens)')
