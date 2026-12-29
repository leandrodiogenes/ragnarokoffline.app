"""Números de dano que não cobrem o monstro (#1691): patches/dano/.

- Renderer/Effects/DanoNumeros.js: colunas, textos e desenho próprios, por cima do mapa.
- Damage.js: entrega cada número ao DanoNumeros; o desenho do client fica só no visual clássico.
- Engine/MapEngine/Entity.js: diz quem bateu no começo de cada pacote de golpe e de quem é cada área de skill.
- UI/Components/DanoWindow: Esc → Números de dano. Botão depois do "Nomes dos personagens" (nomes.py roda antes, menu_esc.py depois).
Idempotente; falha alto se uma âncora mudar.
"""
from pathlib import Path
import shutil
import sys


def _edit(path: Path, edits):
    raw = path.read_bytes()
    s = raw.decode('utf-8').replace('\r\n', '\n')
    for old, new, marker in edits:
        if marker in s:
            continue
        if s.count(old) != 1:
            sys.exit(f'dano: âncora não encontrada ou repetida em {path.name}: {old[:80]!r} ({s.count(old)})')
        s = s.replace(old, new, 1)
    path.write_text(s, encoding='utf-8', newline='\r\n' if b'\r\n' in raw else '\n')


def apply(root: Path, rb: Path) -> None:
    src = rb / 'src'
    shutil.copyfile(root / 'patches/dano/DanoNumeros.js', src / 'Renderer/Effects/DanoNumeros.js')
    dst = src / 'UI/Components/DanoWindow'
    dst.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(root / 'patches/dano/DanoWindow.js', dst / 'DanoWindow.js')

    imp = "import DanoNumeros from 'Renderer/Effects/DanoNumeros.js'; // #1691\n"
    cam = "import Camera from 'Renderer/Camera.js';\n"
    skin = '\t\tif (_skin == 3) {\n\t\t\treturn;\n\t\t}\n'
    nada = '\t\t// Nothing to render exiting\n\t\tif (!_list.length) {\n'
    limpa = '\t\t_list.length = 0;\n\t}\n'
    _edit(src / 'Renderer/Effects/Damage.js', [
        (cam, cam + imp, 'DanoNumeros.js'),
        (skin, skin + '\t\t// #1691: o visual novo desenha os números dele\n\t\tif (DanoNumeros.add(damage, entity, tick, weapon, type, color)) {\n\t\t\treturn;\n\t\t}\n', 'DanoNumeros.add('),
        (nada, '\t\tDanoNumeros.render(gl, modelView, projection, tick); // #1691\n\n' + nada, 'DanoNumeros.render('),
        (limpa, '\t\t_list.length = 0;\n\t\tDanoNumeros.free(); // #1691\n\t}\n', 'DanoNumeros.free('),
    ])
    dmg = "import Damage from 'Renderer/Effects/Damage.js';\n"
    acao = '\tsrcEntity.targetGID = pkt.targetGID;\n\n\tswitch (pkt.action) {\n'
    skill = "\tconst dstEntity = EntityManager.get(pkt.targetID);\n\tlet srcWeapon;\n"
    zona = '\tEffectManager.spamSkillZone(pkt.job, pkt.xPos, pkt.yPos, pkt.AID, pkt.creatorAID, pkt.level, pkt.range);\n'
    _edit(src / 'Engine/MapEngine/Entity.js', [
        (dmg, dmg + imp, 'DanoNumeros.js'),
        (acao, acao.replace('\n\n', '\n\tDanoNumeros.de(pkt.GID); // #1691\n\n'), 'DanoNumeros.de(pkt.GID)'),
        (skill, skill + '\tDanoNumeros.de(pkt.AID); // #1691\n', 'DanoNumeros.de(pkt.AID)'),
        (zona, zona + '\tDanoNumeros.area(pkt.AID, pkt.creatorAID); // #1691\n', 'DanoNumeros.area('),
    ])

    nomes_imp = "import NomesWindow from 'UI/Components/NomesWindow/NomesWindow.js'; // #1611\n"
    _edit(src / 'Engine/MapEngine.js', [
        (nomes_imp, nomes_imp + "import DanoWindow from 'UI/Components/DanoWindow/DanoWindow.js'; // #1691\n", 'DanoWindow/DanoWindow.js'),
        ('\t\t\tNomesWindow.prepare();\n', '\t\t\tNomesWindow.prepare();\n\t\t\tDanoWindow.prepare();\n', 'DanoWindow.prepare();'),
    ])
    _edit(src / 'UI/UIScale.js', [('\tNomesWindow: TOP_LEFT,\n', '\tNomesWindow: TOP_LEFT,\n\tDanoWindow: TOP_LEFT,\n', 'DanoWindow: TOP_LEFT')])
    fim = '>Nomes dos personagens</button>\n'
    _edit(src / 'UI/Components/Escape/Escape.html', [
        (fim, fim + '\t\t<button class="dano-cfg" title="Números de dano: tamanho, opacidade e o que mostram">Números de dano</button>\n', 'class="dano-cfg"')])
    abre = "UIManager.getComponent('NomesWindow').open();\n\t});\n"
    _edit(src / 'UI/Components/Escape/Escape.js', [
        (abre, abre + "\troot.querySelector('.dano-cfg').addEventListener('click', function () { // #1691\n"
                      "\t\tEscape._host.style.display = 'none';\n\t\tUIManager.getComponent('DanoWindow').open();\n\t});\n",
         "UIManager.getComponent('DanoWindow').open()"),
    ])
    # as listas de botões que o Escape liga e esconde
    path = src / 'UI/Components/Escape/Escape.js'
    s = path.read_text(encoding='utf-8')
    if '.nomes-cfg, .dano-cfg' not in s:
        if '.nomes-cfg, .carta-cfg' not in s:
            sys.exit('dano: Escape.js sem a lista de botões do nomes.py')
        path.write_text(s.replace('.nomes-cfg, .carta-cfg', '.nomes-cfg, .dano-cfg, .carta-cfg'), encoding='utf-8', newline='\n')
    print('dano: números de dano novos e Esc > Números de dano (#1691)')
