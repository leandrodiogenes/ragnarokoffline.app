"""A ordem das janelas (quem está por cima) sobrevive à troca de mapa (#1366).

Copia patches/WindowStack.js para src/UI/ e liga em quatro pontos:
  - UIManager.removeComponents({ keepOrder }): guarda a ordem na troca de mapa; nas outras saídas (login, personagem) esquece;
  - MapRenderer.setMap: é a única chamada com keepOrder;
  - GUIComponent: o fim do append() devolve a janela ao lugar dela em vez de dar focus(); focus() avisa quem veio para a frente;
  - MapEngine: avisa quando a interface terminou de ser remontada.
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
            sys.exit(f'window_stack: anchor not unique in {path.name}: {old[:70]!r}')
        s = s.replace(old, new, 1)
    path.write_text(s, encoding='utf-8', newline='\r\n' if b'\r\n' in raw else '\n')


def apply(root: Path, rb: Path):
    ui = rb / 'src/UI'
    shutil.copyfile(root / 'patches/WindowStack.js', ui / 'WindowStack.js')
    imp = "import WindowStack from 'UI/WindowStack.js'; // window_stack (#1366)\n"
    place = "import WindowPlace from 'UI/WindowPlace.js'; // posicoes (#582)\n"

    end = '\t\t// Focus\n\t\tthis.focus();\n\t}\n'
    guard = '\t\tif (!this.manager || !this.needFocus) return;\n\n\t\tconst components = this.manager.components;\n\t\tconst list = [];\n'
    _edit(ui / 'GUIComponent.js', [
        (place, place + imp, "from 'UI/WindowStack.js'"),
        (end, '\t\t// Focus; after a map change, back to the place it had in the stack (#1366)\n'
              '\t\tif (!WindowStack.back(this, this.manager?.components)) this.focus();\n\t}\n', 'WindowStack.back(this'),
        (guard, guard.replace('needFocus) return;\n', 'needFocus) return;\n'
                              '\t\tif (WindowStack.holding(this)) return; // window_stack (#1366): coming back from a map change\n'
                              '\t\tWindowStack.raised(this);\n'), 'WindowStack.raised(this)'),
    ])
    remove = '\tstatic removeComponents() {\n'
    _edit(ui / 'UIManager.js', [
        (place, place + imp, "from 'UI/WindowStack.js'"),
        (remove, '\tstatic removeComponents({ keepOrder = false } = {}) {\n'
                 '\t\tif (keepOrder) WindowStack.capture(this.components); // window_stack (#1366)\n'
                 '\t\telse WindowStack.clear();\n', 'removeComponents({ keepOrder'),
    ])
    call = 'UIManager.removeComponents();\n'
    _edit(rb / 'src/Renderer/MapRenderer.js', [
        (call, 'UIManager.removeComponents({ keepOrder: true }); // window_stack (#1366)\n', 'removeComponents({ keepOrder: true })'),
    ])
    mimp = "import UIManager from 'UI/UIManager.js';\n"
    ready = '\t\t_mapReady = true;\n'
    _edit(rb / 'src/Engine/MapEngine.js', [
        (mimp, mimp + imp, "from 'UI/WindowStack.js'"),
        (ready, ready + '\t\tWindowStack.ready(); // window_stack (#1366): a interface toda voltou\n', 'WindowStack.ready()'),
    ])
    print('window_stack: ordem das janelas mantida na troca de mapa (#1366)')
