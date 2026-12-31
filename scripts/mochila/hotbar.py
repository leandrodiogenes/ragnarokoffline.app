"""Barra de atalhos própria (épico 104, #1759 e #1760): patches/hotbar/.

- HotBar.js, HotBarMath.js, HotBarArte.js, HotBar.css e HotBarConfig.js vão para src/UI/Components/ShortCut/. O ShortCut.js do jogo continua o motor;
  aqui ele só ganha os pontos de contato: ícone pronto (onIcon), recarga (onCool), a tecla dos espaços a mais e o espaço de onde sai a cópia.
- Preferences/ShortCutControls.js: teclas dos 37 espaços a mais (F5_1 a F5_37). De fábrica, 0, - e = na barra de 1 a 9; tecla já usada nasce vazia.
- Engine/MapEngine/Skill.js: lê e grava a segunda aba de atalhos do servidor (o rAthena guarda duas de 38, MAX_HOTKEYS_DB).
- UI/Components/FPS/FPS.js: o widget de FPS do jogo sai; o número é da barra (#1798), e a opção de Gráficos liga e desliga o dela.
- Engine/MapEngine.js, UIScale.js e Escape: liga o módulo, a janela de configuração e o botão Esc → Barra de atalhos.
Depois de posicoes.py, tooltips.py, resumo_caca.py e dano.py; antes de menu_esc.py e de buffs.py. Idempotente; falha alto se uma âncora mudar.
"""
from pathlib import Path
import shutil
import sys

ARQUIVOS = ('HotBar.js', 'HotBarMath.js', 'HotBarArte.js', 'HotBar.css', 'HotBarConfig.js')


def _edit(path: Path, edits):
    raw = path.read_bytes()
    s = raw.decode('utf-8').replace('\r\n', '\n')
    for old, new, marker in edits:
        if marker in s:
            continue
        if s.count(old) != 1:
            sys.exit(f'hotbar: âncora não encontrada ou repetida em {path.name}: {old[:80]!r} ({s.count(old)})')
        s = s.replace(old, new, 1)
    path.write_text(s, encoding='utf-8', newline='\r\n' if b'\r\n' in raw else '\n')


def apply(root: Path, rb: Path) -> None:
    src = rb / 'src'
    dst = src / 'UI/Components/ShortCut'
    for name in ARQUIVOS:
        shutil.copyfile(root / 'patches/hotbar' / name, dst / name)
    shutil.copyfile(root / 'patches/hotbar/FPS.js', src / 'UI/Components/FPS/FPS.js')

    icone = "\t\tui.setAttribute('data-tooltip', tooltipText);\n\t});\n"
    gira = '\t\toverlay.style.background = `conic-gradient(transparent 0deg, transparent ${degrees}deg, rgba(0,0,0,0.75) ${degrees}deg)`;\n'
    acaba = '\t\tif (remaining <= 0 || !_list[index].Delay) {\n\t\t\toverlay.remove();\n'
    tira = '\tShortCut.removeElement(entry.isSkill, entry.ID, row, entry.isSkill ? entry.count : null);\n'
    tecla = "\tif (index < 0 || index >= shortcutKeys.length) {\n\t\treturn '';\n\t}\n\n\tconst scKey = shortcutKeys[index];\n"
    _edit(dst / 'ShortCut.js', [
        (icone, icone.replace('\t});\n', '\t\tShortCut.onIcon?.(ui, url, isSkill, ID); // hotbar (#1759)\n\t});\n'), 'ShortCut.onIcon?.('),
        (gira, gira + '\t\tShortCut.onCool?.(ui, overlay, remaining, delay); // hotbar (#1759)\n', 'ShortCut.onCool?.(ui, overlay, remaining'),
        (acaba, acaba + '\t\t\tShortCut.onCool?.(ui, null, 0, delay); // hotbar (#1759)\n', 'ShortCut.onCool?.(ui, null'),
        (tira, tira.replace(' : null)', ' : null, index)'), 'entry.count : null, index)'),
        (tecla, "\t// hotbar (#1759): os espaços 38 a 74 são os das colunas a mais e o do losango\n"
                "\tconst scKey = index >= 38 ? `F5_${index - 37}` : shortcutKeys[index];\n\tif (index < 0 || !scKey) {\n\t\treturn '';\n\t}\n", '`F5_${index - 37}`'),
    ])

    fim = 'const ShortCutControls = { ShortCuts: ShortCuts };\n'
    _edit(src / 'Preferences/ShortCutControls.js', [(fim, '''// hotbar (#1759): três colunas a mais em cada barra (F5_1 a F5_12), o atalho do losango (F5_13) e mais seis colunas (F5_14 a F5_37, #1796). Tecla de fábrica só na barra de 1 a 9.
for (let n = 1; n <= 37; ++n) {
	ShortCuts[`F5_${n}`] = {
		init: { key: { 4: KEYS[0], 5: KEYS['-'], 6: KEYS['=']}[n] || 0, alt: false, ctrl: false, shift: false },
		cust: false,
		component: 'ShortCut',
		cmd: `EXECUTE${37 + n}`
	};
}

''' + fim, 'ShortCuts[`F5_${n}`]')])

    aba = '\tif (pkt.tab && pkt.tab > 0) {\n\t\treturn;\n\t} // not available yet\n'
    manda = '\tpkt.Index = index;\n\tpkt.ShortCutKey.isSkill = isSkill ? 1 : 0;\n'
    _edit(src / 'Engine/MapEngine/Skill.js', [
        (aba, '\tif (pkt.tab && pkt.tab > 0) {\n\t\tif (pkt.tab === 1) ShortCut.setExtra?.(pkt.ShortCutKey); // hotbar (#1759): a segunda aba guarda os espaços a mais\n\t\treturn;\n\t}\n', 'ShortCut.setExtra?.('),
        (manda, '\tif (index >= 38) { // hotbar (#1759): segunda aba\n\t\tpkt.tab = 1;\n\t\tindex -= 38;\n\t}\n' + manda, 'index -= 38;'),
    ])

    me = "import DanoWindow from 'UI/Components/DanoWindow/DanoWindow.js'; // #1691\n"
    _edit(src / 'Engine/MapEngine.js', [
        (me, me + "import 'UI/Components/ShortCut/HotBar.js'; // barra de atalhos (#1759)\nimport HotBarConfig from 'UI/Components/ShortCut/HotBarConfig.js';\n", 'ShortCut/HotBar.js'),
        ('\t\t\tDanoWindow.prepare();\n', '\t\t\tDanoWindow.prepare();\n\t\t\tHotBarConfig.prepare();\n', 'HotBarConfig.prepare();'),
    ])
    _edit(src / 'UI/UIScale.js', [('\tDanoWindow: TOP_LEFT,\n', '\tDanoWindow: TOP_LEFT,\n\tHotBarConfig: TOP_LEFT,\n', 'HotBarConfig: TOP_LEFT')])
    botao = '>Números de dano</button>\n'
    _edit(src / 'UI/Components/Escape/Escape.html', [
        (botao, botao + '\t\t<button class="hotbar-cfg" title="Barra de atalhos e barra de buffs: linhas, colunas, losango do Auto Caça e lugar">Barra de atalhos</button>\n', 'class="hotbar-cfg"')])
    abre = "UIManager.getComponent('DanoWindow').open();\n\t});\n"
    _edit(src / 'UI/Components/Escape/Escape.js', [
        (abre, abre + "\troot.querySelector('.hotbar-cfg').addEventListener('click', function () { // #1759\n"
                      "\t\tEscape._host.style.display = 'none';\n\t\tUIManager.getComponent('HotBarConfig').open();\n\t});\n",
         "UIManager.getComponent('HotBarConfig').open()")])
    path = src / 'UI/Components/Escape/Escape.js'
    s = path.read_text(encoding='utf-8')
    if '.dano-cfg, .hotbar-cfg' not in s:
        if '.dano-cfg, .carta-cfg' not in s:
            sys.exit('hotbar: Escape.js sem a lista de botões do dano.py')
        path.write_text(s.replace('.dano-cfg, .carta-cfg', '.dano-cfg, .hotbar-cfg, .carta-cfg'), encoding='utf-8', newline='\n')
    print('hotbar: barra de atalhos própria e Esc > Barra de atalhos (#1759, #1760)')
