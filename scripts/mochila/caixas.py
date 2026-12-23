"""Caixas do épico 50 no client (#699-#702, #706).

- Nome, ícone e descrição das caixas novas (59921-59925) no DB/Items/ItemTable.js (como os Cartões de EXP, expcard.py).
  Ícones de caixas que já existem no client (recurso CP949, ver caixa.py).
- Janela CaixasWindow (patches/CaixasWindow.js): Esc → "Caixas" (a loja de cash saiu daqui na #734), transporte @caixasui no ExtensionBridge.
Roda depois do expcard.py (usa o botão e o clique dele como âncora) e antes do menu_esc.py.
Doc: ro-source/CAIXAS-PROJECT.md.
"""
from pathlib import Path
import shutil
import sys

GUARD = 'caixas (#706)'


def res(korean: str) -> str:
    return ''.join('\\x%02x' % b for b in korean.encode('cp949'))


ITEMS = [  # id, nome, recurso, descrição
    (59921, 'Arsenal', '화려한상자', [
        'Uma arma que a ^0000CCsua classe^000000 usa, perto do seu nível base.',
        'Sai com afixos, como a Caixa ARPG T6.',
        'Se nada servir para a sua classe e nível agora, a caixa volta para a mochila.',
        'Cai de monstros de nível 100 ou mais.']),
    (59922, 'Relicário', '상인전직상자', [
        'Armadura, chapéu, acessório, escudo, capa ou sapato que a ^0000CCsua classe^000000 equipa, perto do seu nível base.',
        'Sai com afixos, como a Caixa ARPG T6.',
        'Se nada servir para a sua classe e nível agora, a caixa volta para a mochila.',
        'Cai de monstros de nível 100 ou mais.']),
    (59923, 'Caixa de Costume', '캐시상자_노랑', [
        'Um costume (só visual). Às vezes, um ^CC0000raro^000000.',
        'Cai de monstros de nível 100 ou mais.']),
    (59924, 'Caixa de Costume Rara', '캐시상자_보라', [
        'Um costume ^CC0000raro^000000 (só visual).',
        'Cai de monstros de nível 100 ou mais.']),
    (59925, 'Caixa de Shadow', '우울한상자', [
        'Um equipamento shadow (com ou sem afixos: Esc > Caixas).',
        'Cai de monstros de nível 100 ou mais.']),
]


def entries() -> str:
    out = []
    for i, name, kor, desc in ITEMS:
        r = res(kor)
        lines = desc + ['Chances e conteúdo: Esc > Caixas.', 'Peso: ^7777771^000000']
        js = ', '.join("'" + d.replace("'", "\\'") + "'" for d in lines)
        out.append(f"\t{i}: {{ ClassNum: 0, identifiedDisplayName: '{name}', unidentifiedDisplayName: '{name}', "
                   f"identifiedResourceName: '{r}', unidentifiedResourceName: '{r}', identifiedDescriptionName: [{js}], "
                   f"unidentifiedDescriptionName: ['{name}'], slotCount: 0 }}, // {GUARD}\n")
    return ''.join(out)


def _edit(path: Path, edits):
    raw = path.read_bytes()
    s = raw.decode('utf-8').replace('\r\n', '\n')
    changed = False
    for old, new, marker in edits:
        if marker in s:
            continue
        if s.count(old) != 1:
            sys.exit(f'caixas: âncora não é única em {path.name}: {old[:70]!r}')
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
            sys.exit('caixas: âncora do ItemTable.js mudou')
        table.write_text(source.replace(anchor, anchor + entries(), 1), encoding='utf-8', newline='\n')

    ui = rb / 'src/UI'
    dst = ui / 'Components/CaixasWindow'
    dst.mkdir(parents=True, exist_ok=True)
    for name in ('CaixasWindow.js', 'CaixasApi.js'):   # CaixasApi: também usada pela aba Caixas do Editor de itens (#943)
        shutil.copyfile(root / 'patches' / name, dst / name)

    esc = ui / 'Components/Escape'
    exp_btn = '<button class="expcard-cfg" title="Chance de drop e quanto vale cada Cartão de EXP">Cartões de EXP</button> <!-- expcard (#650) -->'
    _edit(esc / 'Escape.html', [
        (exp_btn, exp_btn + '\n\t\t<button class="caixas-cfg" title="Chances, regras e itens das caixas (a loja de cash se administra na própria Cash Shop)">Caixas</button>'
                            f' <!-- {GUARD} -->', 'class="caixas-cfg"'),
    ])
    exp_click = "UIManager.getComponent('ExpCardWindow').open();\n\t});"
    _edit(esc / 'Escape.js', [
        (exp_click, exp_click + f"\n\troot.querySelector('.caixas-cfg').addEventListener('click', function () {{ // {GUARD}\n"
                                "\t\tEscape._host.style.display = 'none';\n"
                                "\t\tUIManager.getComponent('CaixasWindow').open();\n\t});",
         "UIManager.getComponent('CaixasWindow').open()"),
    ])
    path = esc / 'Escape.js'
    s = path.read_text(encoding='utf-8')
    if '.expcard-cfg, .caixas-cfg' not in s:
        s = s.replace('.posicoes-cfg, .expcard-cfg, .hooked', '.posicoes-cfg, .expcard-cfg, .caixas-cfg, .hooked')
        if '.expcard-cfg, .caixas-cfg' not in s:
            sys.exit('caixas: Escape.js sem a lista de botões do expcard.py')
        path.write_bytes(s.encode('utf-8'))
    css = esc / 'Escape.css'
    c = css.read_text(encoding='utf-8')
    if '.caixas-cfg' not in c:
        c = c.replace('#Escape .container .expcard-cfg {', '#Escape .container .expcard-cfg, #Escape .container .caixas-cfg {', 1)
        if '.caixas-cfg' not in c:
            sys.exit('caixas: Escape.css sem a regra do .expcard-cfg (expcard.py rodou antes?)')
        css.write_text(c, encoding='utf-8', newline='\n')

    imp = "import ExpCardWindow from 'UI/Components/ExpCardWindow/ExpCardWindow.js'; // expcard (#650)\n"
    _edit(rb / 'src/Engine/MapEngine.js', [
        (imp, imp + f"import CaixasWindow from 'UI/Components/CaixasWindow/CaixasWindow.js'; // {GUARD}\n",
         'UI/Components/CaixasWindow/CaixasWindow.js'),
        ('\t\t\tExpCardWindow.prepare();\n', '\t\t\tExpCardWindow.prepare();\n\t\t\tCaixasWindow.prepare();\n', 'CaixasWindow.prepare();'),
    ])
    _edit(ui / 'UIScale.js', [
        ('\tExpCardWindow: TOP_LEFT,\n', '\tExpCardWindow: TOP_LEFT,\n\tCaixasWindow: TOP_LEFT,\n', 'CaixasWindow: TOP_LEFT'),
    ])
    request = "?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));"
    _edit(rb / 'src/Plugins/Ragnarok/ExtensionBridge.mjs', [
        ("    component('ExpCardWindow')" + request, "    component('ExpCardWindow')" + request + "\n    component('CaixasWindow')" + request,
         "component('CaixasWindow')?.setTransport"),
    ])
    print('caixas: 5 caixas no ItemTable + Esc > Caixas (#706)')
