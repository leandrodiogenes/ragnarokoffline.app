"""Barra de 2 slots (QuickSlot, veio no merge do upstream de 2026-12): opção de mostrar ou esconder (#1364).

A opção fica na janela nativa de Gráficos (Esc → Gráficos → Basic), abaixo do "FPS Display", e vale na hora. Guardada na
preferência da própria barra (localStorage 'QuickSlot'.show); ligada por padrão, como no jogo. Escondida, os slots continuam
guardados no servidor (atalhos 36 e 37).
Os comandos /q1 e /q2 não usam esta barra: são o clique direito (F9) e a roda do mouse (F7/F8) da barra de atalhos.
Idempotente; falha alto se uma âncora mudar.
"""
from pathlib import Path
import sys


def _edit(path: Path, edits):
    raw = path.read_bytes()
    s = raw.decode('utf-8').replace('\r\n', '\n')
    for old, new, marker in edits:
        if marker in s:
            continue
        if s.count(old) != 1:
            sys.exit(f'quick_slot: anchor not unique in {path.name}: {old[:70]!r}')
        s = s.replace(old, new, 1)
    path.write_text(s, encoding='utf-8', newline='\r\n' if b'\r\n' in raw else '\n')


def apply(root: Path, rb: Path):
    comp = rb / 'src/UI/Components'
    shown = 'const shown = _available && _shortCutShown && serviceOption(TT.TT_QUICK_SLOT_ON_OFF);'
    clean = '/**\n * Logging out: the slots belong to the character\n */\n'
    _edit(comp / 'QuickSlot/QuickSlot.js', [
        (shown, shown.replace(';', ' && QuickSlot.isEnabled();'), '&& QuickSlot.isEnabled()'),
        (clean, '/** quick_slot (#1364): a opção "Barra de 2 slots" da janela de Gráficos */\n'
                'QuickSlot.isEnabled = () => _preferences.show !== false;\n'
                'QuickSlot.setEnabled = function setEnabled(on) {\n'
                '\t_preferences.show = !!on;\n'
                '\t_preferences.save();\n'
                '\tthis.updateVisibility();\n'
                '};\n\n' + clean, 'QuickSlot.setEnabled = '),
    ])
    row = ('\t\t\t\t<tr>\n\t\t\t\t\t<td>FPS Display</td>\n\t\t\t\t\t<td>\n\t\t\t\t\t\t<label>\n'
           '\t\t\t\t\t\t\t<input class="fps" type="checkbox" />\n\t\t\t\t\t\t</label>\n\t\t\t\t\t</td>\n\t\t\t\t</tr>\n')
    _edit(comp / 'GraphicsOption/GraphicsOption.html', [
        (row, row + '\t\t\t\t<tr>\n\t\t\t\t\t<td title="Dois atalhos extras ao lado da barra de atalhos: arraste um item ou skill e use com duplo clique">'
                    'Barra de 2 slots</td>\n\t\t\t\t\t<td>\n\t\t\t\t\t\t<label>\n'
                    '\t\t\t\t\t\t\t<input class="quickslot" type="checkbox" />\n\t\t\t\t\t\t\tMostrar\n'
                    '\t\t\t\t\t\t</label>\n\t\t\t\t\t</td>\n\t\t\t\t</tr>\n', 'class="quickslot"'),
    ])
    bind = "\tbindChange('.fps', onToggleFPSDisplay);\n"
    check = "\troot.querySelector('.fps').checked = FPS._host ? FPS._host.style.display !== 'none' : false;\n"
    _edit(comp / 'GraphicsOption/GraphicsOption.js', [
        (bind, bind + "\tbindChange('.quickslot', function () { // quick_slot (#1364)\n"
                      "\t\tUIManager.getComponent('QuickSlot')?.setEnabled(this.checked);\n\t});\n", "bindChange('.quickslot'"),
        (check, check + "\troot.querySelector('.quickslot').checked = UIManager.getComponent('QuickSlot')?.isEnabled() ?? true;\n",
         "querySelector('.quickslot')"),
    ])
    print('quick_slot: opção "Barra de 2 slots" em Gráficos (#1364)')
