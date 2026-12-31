"""Posição das janelas quando a tela muda de tamanho (épico 41, #582-#589). Plano: ro-source/POSICOES-PROJECT.md.

Um módulo para todas as janelas arrastáveis, sem mexer nelas:
  - copia patches/WindowPlace.js e WindowPlaceMath.js para src/UI/;
  - GUIComponent: _fixPositionOverflow (fim do append, show, toggle) põe a janela pela âncora antes do fit-screen/clamp;
    o laço do arraste desenha a guia; o fim do arraste grava a âncora;
  - UIManager.fixResizeOverflow (mudança de tamanho da tela): põe cada janela pela âncora antes do fit-screen/clamp;
  - janela Esc → "Janelas na tela" (patches/PosicoesWindow.js), botão no Escape.html, escala no UIScale;
  - tamanho em % de cada widget, por tela (#1753): patches/WidgetSize.js e a camada `setChosen` do UIScale.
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
    for name in ('WindowPlace.js', 'WindowPlaceMath.js', 'WidgetSize.js'):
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
        (carta_btn, carta_btn + '\n\t\t<button class="posicoes-cfg" title="Onde as janelas ficam quando o tamanho da tela muda, e o tamanho de cada widget">Janelas na tela</button>'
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
        # #1753: o que o jogador escolheu para cada widget fica à parte do fator que os mods (ui-scale) põem; os dois se multiplicam.
        ('/** The factor every scalable window is multiplied by. */\n',
         '/** posicoes (#1753): o tamanho que o jogador escolheu para cada widget (UI/WindowPlace.js), à parte do fator dos mods. */\n'
         'const _chosen = new Map();\n\n/** The factor every scalable window is multiplied by. */\n', 'const _chosen = new Map();'),
        ('\treturn _global * (_scales.get(name) ?? 1);\n', '\treturn _global * (_scales.get(name) ?? 1) * (_chosen.get(name) ?? 1); // posicoes (#1753)\n',
         '(_chosen.get(name) ?? 1); // posicoes (#1753)'),
        ('/**\n * Set the factor every scalable window is multiplied by. Kept between 0.5\n',
         '/**\n * posicoes (#1753): os tamanhos escolhidos, { nome: fator }; quem não está na lista volta a 1. Redesenha os widgets na página que\n'
         ' * mudaram e os devolve. Não os põe no lugar: quem chama (WindowPlace) sabe a que borda cada um está preso.\n */\n'
         'function setChosen(factors) {\n'
         '\tconst changed = new Set(), list = [];\n'
         '\tfor (const name of new Set([..._chosen.keys(), ...Object.keys(factors)])) {\n'
         '\t\tif (!Object.hasOwn(SCALABLE, name)) continue;\n'
         '\t\tconst scale = checkValue(factors[name] ?? 1);\n'
         '\t\tif (scale === (_chosen.get(name) ?? 1)) continue;\n'
         '\t\tif (scale === 1) _chosen.delete(name); else _chosen.set(name, scale);\n'
         '\t\tchanged.add(name);\n'
         '\t}\n'
         '\tif (changed.size) _mounted.forEach(component => { if (changed.has(scaleName(component))) list.push(component); });\n'
         '\tfor (const component of list) {\n'
         '\t\tapply(component);\n'
         '\t\ttry { component.onScale?.(of(component)); } catch (error) { console.error(`[UIScale] ${component.name} failed to adjust:`, error); }\n'
         '\t}\n'
         '\treturn list;\n'
         '}\n\n'
         '/** posicoes (#1753): os componentes na página desenhados com o tamanho deste nome. */\n'
         'const mounted = name => [..._mounted.values()].filter(component => scaleName(component) === name);\n\n'
         '/**\n * Set the factor every scalable window is multiplied by. Kept between 0.5\n', 'function setChosen(factors) {'),
        ('\tofElement,\n\ton,\n', '\tofElement,\n\tsetChosen, // posicoes (#1753)\n\tmounted,\n\ton,\n', '\tsetChosen, // posicoes (#1753)\n'),
    ])
    # #909: as 4 caixas da NpcStore (loja de cash, MARKETSHOP, loja de jogador) guardam x/y por tipo de loja, fora do WindowPlace.
    # Guardadas numa tela de 5120 px, abriam em x=1979 numa de 1920: fora da tela e sem como arrastar. Ao abrir, a caixa é
    # mostrada dentro da tela; a posição guardada só muda se o jogador arrastar (a tela grande volta com a posição dela).
    place = ("\tPurchaseResult.style.left = `${currentPref.PurchaseResult.x}px`;\n")
    _edit(rb / 'src/UI/Components/NpcStore/NpcStore.js', [
        (place, place +
         "\t[InputWindow, OutputWindow, AvailableItemsWindow, PurchaseResult].forEach(box => { // posicoes (#909)\n"
         "\t\tconst x = parseInt(box.style.left, 10) || 0, y = parseInt(box.style.top, 10) || 0;\n"
         "\t\tconst w = Math.min(box.offsetWidth || 280, window.innerWidth);\n"
         "\t\tconst cx = Math.max(0, Math.min(x, window.innerWidth - w)), cy = Math.max(0, Math.min(y, window.innerHeight - 80));\n"
         "\t\tbox.__saved = { x, y, cx, cy };\n"
         "\t\tbox.style.left = `${cx}px`;\n"
         "\t\tbox.style.top = `${cy}px`;\n"
         "\t});\n",
         'box.__saved = { x, y, cx, cy };'),
        ("\tcurrentPref.inputWindow.x = parseInt(InputWindow.style.left, 10);\n\tcurrentPref.inputWindow.y = parseInt(InputWindow.style.top, 10);\n",
         "\t[currentPref.inputWindow.x, currentPref.inputWindow.y] = savedPos(InputWindow); // posicoes (#909)\n",
         'savedPos(InputWindow)'),
        ("\tcurrentPref.outputWindow.x = parseInt(OutputWindow.style.left, 10);\n\tcurrentPref.outputWindow.y = parseInt(OutputWindow.style.top, 10);\n",
         "\t[currentPref.outputWindow.x, currentPref.outputWindow.y] = savedPos(OutputWindow); // posicoes (#909)\n",
         'savedPos(OutputWindow)'),
        ("\tcurrentPref.AvailableItemsWindow.x = parseInt(AvailableItemsWindow.style.left, 10);\n\tcurrentPref.AvailableItemsWindow.y = parseInt(AvailableItemsWindow.style.top, 10);\n",
         "\t[currentPref.AvailableItemsWindow.x, currentPref.AvailableItemsWindow.y] = savedPos(AvailableItemsWindow); // posicoes (#909)\n",
         'savedPos(AvailableItemsWindow)'),
        ("\tcurrentPref.PurchaseResult.x = parseInt(PurchaseResult.style.left, 10);\n\tcurrentPref.PurchaseResult.y = parseInt(PurchaseResult.style.top, 10);\n",
         "\t[currentPref.PurchaseResult.x, currentPref.PurchaseResult.y] = savedPos(PurchaseResult); // posicoes (#909)\n",
         'savedPos(PurchaseResult)'),
        ("NpcStore.onRemove = function onRemove() {\n",
         "/** posicoes (#909): onde a caixa fica guardada. Se o jogador não a tirou do lugar em que foi mostrada, vale a posição\n"
         " * que já estava guardada (pode ser de uma tela maior); se arrastou, vale a nova. */\n"
         "function savedPos(box) {\n"
         "\tconst x = parseInt(box.style.left, 10), y = parseInt(box.style.top, 10), s = box.__saved;\n"
         "\treturn s && x === s.cx && y === s.cy ? [s.x, s.y] : [x, y];\n"
         "}\n\n"
         "NpcStore.onRemove = function onRemove() {\n",
         'function savedPos(box)'),
    ])
    # #1362: a barra de atalhos também lembra as linhas de cada tela (component.placeSize do WindowPlace).
    changed = 'globalThis.__windowPlace?.sizeChanged(ShortCut); // posicoes (#1362)'
    clean = '/**\n * Request to clean the list\n'
    extend = '\t\t\tShortCut.onSizeChange(_preferences.size);\n\t\t\tbreak;\n'
    mouseup = "\t\t\twindow.removeEventListener('mouseup', mouseUpHandler);\n"
    closed = '\tShortCut.onSizeChange(0);\n'
    _edit(ui / 'Components/ShortCut/ShortCut.js', [
        (clean, '/** posicoes (#1362): linhas da barra, por tamanho de tela */\n'
                'ShortCut.placeSize = {\n'
                '\tget: () => ({ rows: _preferences.size }),\n'
                '\tset: ({ rows }) => {\n'
                '\t\t_preferences.size = Math.max(0, Math.min(4, Number(rows) || 0));\n'
                '\t\t_preferences.save();\n'
                '\t\tShortCut._host.style.height = `${_preferences.size * 34}px`;\n'
                '\t\tShortCut.onSizeChange(_preferences.size);\n'
                '\t}\n'
                '};\n\n' + clean, 'ShortCut.placeSize = {'),
        (extend, extend.replace('\t\t\tbreak;', '\t\t\t' + changed + ' atalho\n\t\t\tbreak;'), changed + ' atalho'),
        (mouseup, mouseup + '\t\t\t' + changed + ' pega\n', changed + ' pega'),
        (closed, closed + '\t' + changed + ' fechar\n', changed + ' fechar'),
    ])
    print('posicoes: janelas ancoradas por tamanho de tela + Esc > Janelas na tela (#582-#589)')
