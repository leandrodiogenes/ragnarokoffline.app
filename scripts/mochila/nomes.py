"""Nome dos players no mapa (#1611): sempre visível e o que ele mostra (patches/nomes/).

- Renderer/Entity/NomePlayer.js: regra e texto (sem imports, como o MobRank.js do Bestiário).
- EntityDisplay.js: as linhas do nome de um player vêm do NomePlayer; o emblema só com a opção ligada.
- EntityRender.js: desenha também sem o mouse em cima, junto do `nameAlways` dos monstros (bestiario.py roda antes).
- UI/Components/NomesWindow: Esc → Nomes dos personagens. Botão antes do "Tooltips" (tooltips.py roda antes).
Roda depois do grupo.py (usa o estado do Grupo) e antes do menu_esc.py. Idempotente.
"""
from pathlib import Path
import shutil
import sys
from selo import add_after

IMPORT = "import { badgeWidth, drawBadge, rankOfEntity } from 'Renderer/Entity/MobRank.js';\n"


def _edit(path: Path, marker: str, edits):
    raw = path.read_bytes()
    s = raw.decode('utf-8').replace('\r\n', '\n')
    if marker in s:
        return
    for old, new in edits:
        if s.count(old) != 1:
            sys.exit(f'nomes: âncora não encontrada ou repetida em {path.name}: {old[:80]!r} ({s.count(old)})')
        s = s.replace(old, new, 1)
    path.write_text(s, encoding='utf-8', newline='\r\n' if b'\r\n' in raw else '\n')


def apply(root: Path, rb: Path) -> None:
    src = rb / 'src'
    ent = src / 'Renderer/Entity'
    shutil.copyfile(root / 'patches/nomes/NomePlayer.js', ent / 'NomePlayer.js')
    dst = src / 'UI/Components/NomesWindow'
    dst.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(root / 'patches/nomes/NomesWindow.js', dst / 'NomesWindow.js')

    _edit(ent / 'EntityDisplay.js', 'NomePlayer.js', [
        (IMPORT, IMPORT + "import { linhasPlayer, semEmblema } from 'Renderer/Entity/NomePlayer.js';\n"),
        ("\t_redraw(style) {\n\t\tthis._dirty = false;\n",
         "\t_redraw(style) {\n\t\t// #1611: emblema de player só com a opção ligada\n"
         "\t\tif (this.emblem && semEmblema(this.owner)) {\n"
         "\t\t\tconst { emblem, gifEmblem } = this;\n"
         "\t\t\tthis.emblem = this.gifEmblem = null;\n"
         "\t\t\ttry {\n\t\t\t\tthis._redraw(style);\n\t\t\t} finally {\n\t\t\t\tthis.emblem = emblem;\n\t\t\t\tthis.gifEmblem = gifEmblem;\n\t\t\t}\n"
         "\t\t\treturn;\n\t\t}\n\t\tthis._dirty = false;\n"),
        ("\t\t// Setup the canvas\n",
         "\t\t// #1611: o nome dos players mostra o que o jogador escolheu (Esc → Nomes dos personagens)\n"
         "\t\tconst pc = linhasPlayer(this.owner, this);\n"
         "\t\tif (pc) {\n\t\t\tlines[0] = pc[0];\n\t\t\tlines[1] = pc[1];\n\t\t}\n\n"
         "\t\t// Setup the canvas\n"),
        ("\t\tif (this.gifEmblem) {\n\t\t\tconst now = Date.now();\n", "\t\tif (this.gifEmblem && !semEmblema(this.owner)) {\n\t\t\tconst now = Date.now();\n"),
    ])
    # cor de quem é do seu grupo
    _edit(ent / 'EntityDisplay.js', 'corPlayer', [
        ("import { linhasPlayer, semEmblema }", "import { corPlayer, linhasPlayer, semEmblema }"),
        ("\t\tconst fontBold2 = ", "\t\tcolor = corPlayer(this.owner) || color;\n\n\t\tconst fontBold2 = "),
    ])
    _edit(ent / 'EntityRender.js', 'NomePlayer.js', [
        ("import { nameAlways } from 'Renderer/Entity/MobRank.js';\n",
         "import { nameAlways } from 'Renderer/Entity/MobRank.js';\nimport { playerSempre } from 'Renderer/Entity/NomePlayer.js';\n"),
        ("\t\tif (entity.display.display || nameAlways(entity)) {\n", "\t\tif (playerSempre(entity) || entity.display.display || nameAlways(entity)) {\n"),
    ])

    for file, edits in {
        'Engine/MapEngine.js': [
            ("import TooltipConfig from 'UI/Components/Tooltips/TooltipConfig.js';", "\nimport NomesWindow from 'UI/Components/NomesWindow/NomesWindow.js'; // #1611", 'UI/Components/NomesWindow/NomesWindow.js'),
            ('\t\t\tTooltipConfig.prepare();', '\n\t\t\tNomesWindow.prepare();', 'NomesWindow.prepare();'),
        ],
        'UI/UIScale.js': [('\tTooltipConfig: TOP_LEFT,', '\n\tNomesWindow: TOP_LEFT,', 'NomesWindow: TOP_LEFT')],
        'UI/Components/Escape/Escape.html': [
            ('<button class="tooltips-cfg" title="Tooltips de item, monstro e mapa: o que mostram e como fixar">Tooltips</button>',
             '\n\t\t<button class="nomes-cfg" title="Nome dos personagens no mapa: sempre visível e o que mostra">Nomes dos personagens</button>', 'class="nomes-cfg"'),
        ],
        'UI/Components/Escape/Escape.js': [
            ("UIManager.getComponent('TooltipConfig').open();\n\t});",
             "\n\troot.querySelector('.nomes-cfg').addEventListener('click', function () { // #1611\n"
             "\t\tEscape._host.style.display = 'none';\n\t\tUIManager.getComponent('NomesWindow').open();\n\t});",
             "UIManager.getComponent('NomesWindow').open()"),
        ],
    }.items():
        path = src / file
        s = path.read_text(encoding='utf-8')
        for anchor, block, marker in edits:
            s = add_after(s, anchor, block, marker, path)
        path.write_text(s, encoding='utf-8', newline='\n')
    # a lista de botões que o Escape liga e esconde
    path = src / 'UI/Components/Escape/Escape.js'
    s = path.read_text(encoding='utf-8')
    if '.tooltips-cfg, .nomes-cfg' not in s:
        s = s.replace('.tooltips-cfg, .carta-cfg', '.tooltips-cfg, .nomes-cfg, .carta-cfg')
        if '.tooltips-cfg, .nomes-cfg' not in s:
            sys.exit('nomes: Escape.js sem a lista de botões do carta.py')
        path.write_text(s, encoding='utf-8', newline='\n')
    print('nomes: nome dos players sempre visível e Esc > Nomes dos personagens (#1611)')
