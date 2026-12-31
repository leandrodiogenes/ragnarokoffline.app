"""Cartões de EXP nativos no client (épico 47, #650).

- Nome, ícone e descrição dos 38 cartões no DB/Items/ItemTable.js (como a Caixa de Itens, caixa.py): Lv1-10 com os IDs
  do antigo mod exp-card (50051-50070), Lv11-19 em 50101-50119. As faixas vêm do NPC (setarray .lv[1]), fonte única.
- Janela ExpCardWindow (patches/ExpCardWindow.js): Esc → "Cartões de EXP", transporte @expcardui no ExtensionBridge.
Roda depois do posicoes.py (usa o botão e o clique dele como âncora) e antes do menu_esc.py.
"""
from pathlib import Path
import re
import shutil
import sys

GUARD = 'expcard (#650)'
# Ícone, arte e desenho no chão: Base usa os do item 1001828 (Chuseok Gift Ticket) e Classe os do 1001824 (Buff Ticket) (#1669).
RESOURCE = ('Re_Costama_Ticket_3', '24_A_Ev_Ticket')


def item_id(tier, job):
    return (50050 if tier <= 10 else 50090) + tier + (10 if job else 0)


def tiers(root: Path):
    npc = (root / 'patches/expcard/server/npc/expcard.txt').read_text(encoding='utf-8')
    return [int(x) for x in re.search(r'setarray \.lv\[1\], ([\d, ]+);', npc).group(1).split(',')]


def entries(lv):
    out = []
    for job in (0, 1):
        kind, label = ('de classe', 'Cartão de EXP de Classe') if job else ('base', 'Cartão de EXP Base')
        for t, low in enumerate(lv, start=1):
            mobs = f'{low} a {lv[t] - 1}' if t < len(lv) else f'{low} ou mais'
            name = f'{label} Nv {t}'
            desc = [
                f'Guarda a experiência de muitos abates. Use para ganhar ^0000CCexperiência {kind}^000000 na hora.',
                'Vale um número de abates de um monstro típico da faixa, no rate do servidor (Esc > Cartões de EXP).',
                f'Cai de monstros de nível ^0000CC{mobs}^000000.',
                '^FF0000Não pode ser negociado, largado nem vendido a jogadores.^000000',
                f'Nível base mínimo: ^0000CC{low}^000000',
                'Peso: ^7777771^000000',
            ]
            js_desc = ', '.join("'" + d.replace("'", "\\'") + "'" for d in desc)
            out.append(f"\t{item_id(t, job)}: {{ ClassNum: 0, identifiedDisplayName: '{name}', unidentifiedDisplayName: '{name}', "
                       f"identifiedResourceName: '{RESOURCE[job]}', unidentifiedResourceName: '{RESOURCE[job]}', "
                       f"identifiedDescriptionName: [{js_desc}], unidentifiedDescriptionName: ['{name}'], slotCount: 0 }}, // {GUARD}\n")
    return ''.join(out)


def _edit(path: Path, edits):
    raw = path.read_bytes()
    s = raw.decode('utf-8').replace('\r\n', '\n')
    changed = False
    for old, new, marker in edits:
        if marker in s:
            continue
        if s.count(old) != 1:
            sys.exit(f'expcard: âncora não é única em {path.name}: {old[:70]!r}')
        s = s.replace(old, new, 1)
        changed = True
    if changed:
        path.write_text(s, encoding='utf-8', newline='\r\n' if b'\r\n' in raw else '\n')


def apply(root: Path, rb: Path) -> None:
    table = rb / 'src/DB/Items/ItemTable.js'
    source = table.read_text(encoding='utf-8')
    if GUARD not in source:
        anchor = 'export default {\n'
        if source.count(anchor) != 1:
            sys.exit('expcard: âncora do ItemTable.js mudou')
        table.write_text(source.replace(anchor, anchor + entries(tiers(root)), 1), encoding='utf-8', newline='\n')

    ui = rb / 'src/UI'
    dst = ui / 'Components/ExpCardWindow'
    dst.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(root / 'patches/ExpCardWindow.js', dst / 'ExpCardWindow.js')

    esc = ui / 'Components/Escape'
    pos_btn = '<button class="posicoes-cfg" title="Onde as janelas ficam quando o tamanho da tela muda, e o tamanho de cada widget">Janelas na tela</button> <!-- posicoes (#582) -->'
    _edit(esc / 'Escape.html', [
        (pos_btn, pos_btn + '\n\t\t<button class="expcard-cfg" title="Chance de drop e quanto vale cada Cartão de EXP">Cartões de EXP</button>'
                            f' <!-- {GUARD} -->', 'class="expcard-cfg"'),
    ])
    pos_click = "UIManager.getComponent('PosicoesWindow').open();\n\t});"
    _edit(esc / 'Escape.js', [
        (pos_click, pos_click + f"\n\troot.querySelector('.expcard-cfg').addEventListener('click', function () {{ // {GUARD}\n"
                                "\t\tEscape._host.style.display = 'none';\n"
                                "\t\tUIManager.getComponent('ExpCardWindow').open();\n\t});",
         "UIManager.getComponent('ExpCardWindow').open()"),
    ])
    path = esc / 'Escape.js'
    s = path.read_text(encoding='utf-8')
    if '.posicoes-cfg, .expcard-cfg' not in s:  # o botão novo esconde/mostra junto com os outros
        s = s.replace('.posicoes-cfg, .hooked', '.posicoes-cfg, .expcard-cfg, .hooked')
        if '.posicoes-cfg, .expcard-cfg' not in s:
            sys.exit('expcard: Escape.js sem a lista de botões do posicoes.py')
        path.write_bytes(s.encode('utf-8'))
    css = esc / 'Escape.css'
    c = css.read_text(encoding='utf-8')
    if '.expcard-cfg' not in c:
        c = c.replace('#Escape .container .posicoes-cfg {', '#Escape .container .posicoes-cfg, #Escape .container .expcard-cfg {', 1)
        if '.expcard-cfg' not in c:
            sys.exit('expcard: Escape.css sem a regra do .posicoes-cfg (posicoes.py rodou antes?)')
        css.write_text(c, encoding='utf-8', newline='\n')

    imp = "import PosicoesWindow from 'UI/Components/PosicoesWindow/PosicoesWindow.js'; // posicoes (#582)\n"
    _edit(rb / 'src/Engine/MapEngine.js', [
        (imp, imp + f"import ExpCardWindow from 'UI/Components/ExpCardWindow/ExpCardWindow.js'; // {GUARD}\n",
         'UI/Components/ExpCardWindow/ExpCardWindow.js'),
        ('\t\t\tPosicoesWindow.prepare();\n', '\t\t\tPosicoesWindow.prepare();\n\t\t\tExpCardWindow.prepare();\n', 'ExpCardWindow.prepare();'),
    ])
    _edit(ui / 'UIScale.js', [
        ('\tPosicoesWindow: TOP_LEFT, // posicoes (#582)\n', '\tPosicoesWindow: TOP_LEFT, // posicoes (#582)\n\tExpCardWindow: TOP_LEFT,\n',
         'ExpCardWindow: TOP_LEFT'),
    ])
    request = "?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));"
    _edit(rb / 'src/Plugins/Ragnarok/ExtensionBridge.mjs', [
        ("    component('CaixaWindow')" + request, "    component('CaixaWindow')" + request + "\n    component('ExpCardWindow')" + request,
         "component('ExpCardWindow')?.setTransport"),
    ])
    print('expcard: 38 Exp Cards no ItemTable + Esc > Cartoes de EXP (#650)')
