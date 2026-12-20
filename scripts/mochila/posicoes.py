"""Posição das janelas quando a tela muda de tamanho (épico 41, #582-#589). Plano: ro-source/POSICOES-PROJECT.md.

Um módulo para todas as janelas arrastáveis, sem mexer nelas:
  - copia patches/WindowPlace.js e WindowPlaceMath.js para src/UI/;
  - GUIComponent: _fixPositionOverflow (fim do append, show, toggle) põe a janela pela âncora antes do fit-screen/clamp;
    o laço do arraste desenha a guia; o fim do arraste grava a âncora;
  - UIManager.fixResizeOverflow (mudança de tamanho da tela): põe cada janela pela âncora antes do fit-screen/clamp;
  - janela Esc → "Janelas na tela" (patches/PosicoesWindow.js), botão no Escape.html, escala no UIScale.
Roda depois do fit_screen.py (as âncoras dele) e do carta.py (botão Notificações). Idempotente; falha alto se uma âncora mudar.
"""
from pathlib import Path
import shutil
import sys

GUARD = 'posicoes (#582)'


def _edit(path: Path, edits):
    raw = path.read_bytes()
    s = raw.decode('utf-8').replace('\r\n', '\n')
    if GUARD in s and all(marker in s for _, _, marker in edits):
        return
    for old, new, marker in edits:
        if marker in s:
            continue
        if s.count(old) != 1:
            sys.exit(f'posicoes: anchor not unique in {path.name}: {old[:70]!r}')
        s = s.replace(old, new, 1)
    path.write_text(s, encoding='utf-8', newline='\r\n' if b'\r\n' in raw else '\n')


def apply(root: Path, rb: Path):
    ui = rb / 'src/UI'
    for name in ('WindowPlace.js', 'WindowPlaceMath.js'):
        shutil.copyfile(root / 'patches' / name, ui / name)
    dst = ui / 'Components/PosicoesWindow'
    dst.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(root / 'patches/PosicoesWindow.js', dst / 'PosicoesWindow.js')

    imp = "import UIScale from 'UI/UIScale.js';\n"
    fix = '\t\tfitToViewport(this._host, WIDTH, HEIGHT); // fit-screen (#348)\n'
    _edit(ui / 'GUIComponent.js', [
        (imp, imp + "import WindowPlace from 'UI/WindowPlace.js'; // posicoes (#582)\n", "import WindowPlace from 'UI/WindowPlace.js'"),
        (fix, '\t\tWindowPlace.place(this, WIDTH, HEIGHT); // posicoes (#582): pela âncora, antes de pôr dentro da tela\n' + fix,
         'WindowPlace.place(this, WIDTH, HEIGHT)'),
    ])
    # O arrastar mora no UI/GUI/Draggable.js desde o merge do upstream de 2026-12.
    drag_imp = "import Mouse from 'Controls/MouseEventHandler.js';\n"
    loop = '\t\t\thost.style.opacity = currentOpacity;\n'
    stop = 'component.onDragStop?.(ev, { moved, cancelled });\n'
    _edit(ui / 'GUI/Draggable.js', [
        (drag_imp, drag_imp + "import WindowPlace from 'UI/WindowPlace.js'; // posicoes (#582)\n", "import WindowPlace from 'UI/WindowPlace.js'"),
        (loop, loop + '\t\t\tWindowPlace.dragging(component); // posicoes (#588): guia até a referência\n', 'WindowPlace.dragging(component)'),
        (stop, stop + '\t\t\t\t// posicoes (#582): grava a âncora (depois do gridSnap, que acerta left/top logo abaixo)\n'
                      '\t\t\t\tWindowPlace.dragStop(component, moved && !cancelled, getRenderer()?.width ?? window.innerWidth, getRenderer()?.height ?? window.innerHeight);\n',
         'WindowPlace.dragStop(component'),
    ])

    imp2 = "import { fitToViewport } from 'UI/ClampToViewport.js';\n"
    res = '\t\t\tif (component._isDraggable) fitToViewport(el, WIDTH, HEIGHT); // fit-screen (#348)\n'
    _edit(ui / 'UIManager.js', [
        (imp2, imp2 + "import WindowPlace from 'UI/WindowPlace.js'; // posicoes (#582)\n", "import WindowPlace from 'UI/WindowPlace.js'"),
        (res, '\t\t\tWindowPlace.place(component, WIDTH, HEIGHT); // posicoes (#582): pela âncora na tela nova\n' + res,
         'WindowPlace.place(component, WIDTH, HEIGHT)'),
    ])

    esc = ui / 'Components/Escape'
    carta_btn = '<button class="carta-cfg" title="Avisos, loot e celebração de carta: duração, fila, som">Notificações</button>'
    _edit(esc / 'Escape.html', [
        (carta_btn, carta_btn + '\n\t\t<button class="posicoes-cfg" title="Onde as janelas ficam quando o tamanho da tela muda">Janelas na tela</button>'
                                ' <!-- posicoes (#582) -->',
         'class="posicoes-cfg"'),
    ])
    carta_click = "UIManager.getComponent('CartaConfig').open();\n\t});"
    _edit(esc / 'Escape.js', [
        (carta_click, carta_click + "\n\troot.querySelector('.posicoes-cfg').addEventListener('click', function () { // posicoes (#582)\n"
                                    "\t\tEscape._host.style.display = 'none';\n"
                                    "\t\tUIManager.getComponent('PosicoesWindow').open();\n\t});",
         "UIManager.getComponent('PosicoesWindow').open()"),
    ])
    path = esc / 'Escape.js'
    s = path.read_text(encoding='utf-8')
    if '.carta-cfg, .posicoes-cfg' not in s:   # o botão novo esconde/mostra junto com os outros
        s = s.replace('.carta-cfg, .hooked', '.carta-cfg, .posicoes-cfg, .hooked')
        path.write_bytes(s.encode('utf-8'))
    css = esc / 'Escape.css'
    c = css.read_text(encoding='utf-8')
    if '.posicoes-cfg' not in c:
        c = c.replace('#Escape .container .carta-cfg {', '#Escape .container .carta-cfg, #Escape .container .posicoes-cfg {', 1)
        if '.posicoes-cfg' not in c:
            sys.exit('posicoes: Escape.css sem a regra do .carta-cfg (carta.py rodou antes?)')
        css.write_text(c, encoding='utf-8', newline='\n')

    _edit(rb / 'src/Engine/MapEngine.js', [
        ("import CartaConfig from 'UI/Components/CartaCelebra/CartaConfig.js';\n",
         "import CartaConfig from 'UI/Components/CartaCelebra/CartaConfig.js';\n"
         "import PosicoesWindow from 'UI/Components/PosicoesWindow/PosicoesWindow.js'; // posicoes (#582)\n",
         'UI/Components/PosicoesWindow/PosicoesWindow.js'),
        ('\t\t\tCartaConfig.prepare();\n', '\t\t\tCartaConfig.prepare();\n\t\t\tPosicoesWindow.prepare();\n', 'PosicoesWindow.prepare();'),
    ])
    _edit(ui / 'UIScale.js', [
        ('\tCartaConfig: TOP_LEFT,\n', '\tCartaConfig: TOP_LEFT,\n\tPosicoesWindow: TOP_LEFT, // posicoes (#582)\n', 'PosicoesWindow: TOP_LEFT'),
    ])
    print('posicoes: janelas ancoradas por tamanho de tela + Esc > Janelas na tela (#582-#589)')
