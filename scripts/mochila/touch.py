"""Toque (épico 28, #398/#399): tudo de monitor touch do client num lugar só.

- Core/Mobile.js: `[data-ui-touch]` no UI_TOUCH_SELECTOR. Janela com esse atributo no host
  conta inteira como interface: o toque não vai para o chão e os eventos seguem para a
  janela (#333; o host do chat usa).
- UI/TouchScroll.js (patches/touch/): arrastar o dedo rola a lista.
- UI/Scrollbar.js: toda div com a barra de rolagem do jogo (overflow-y: hidden + barra
  desenhada) ganha o TouchScroll; antes nenhuma lista rolava com o dedo (#399, Álbum).
- UI/GUIComponent.js: janela que se arrasta pelo corpo não começa a andar com um toque
  dentro de uma lista que rola.
- UI/Components/MobileUI: a interface de toque do roBrowser (botões e "Mobile UI guide") só
  abre no layout de celular do mod mobile-ui; com o mod desligado, o primeiro toque a abria.

Regras: ro-source/UI-PADROES.md, seção "Toque". Idempotente: cada troca confere se já foi
feita e falha alto se o trecho do roBrowser mudar.
"""
import shutil


def _replace(path, old, new, marker):
    source = path.read_text(encoding='utf-8')
    if marker in source:
        return
    found = source.count(old)
    if found != 1:
        raise RuntimeError(f'touch: esperava 1 trecho em {path}, achei {found}: {old!r}')
    path.write_text(source.replace(old, new), encoding='utf-8', newline='\n')


def apply(root, rb):
    shutil.copyfile(root / 'patches/touch/TouchScroll.js', rb / 'src/UI/TouchScroll.js')

    _replace(rb / 'src/Core/Mobile.js',
             ".event_add_cursor, td.tab, .draggable';",
             ".event_add_cursor, td.tab, .draggable, [data-ui-touch]';",
             marker='[data-ui-touch]')

    scrollbar = rb / 'src/UI/Scrollbar.js'
    _replace(scrollbar,
             "import WheelSteps from 'UI/WheelSteps.js';",
             "import WheelSteps from 'UI/WheelSteps.js';\nimport TouchScroll from 'UI/TouchScroll.js';",
             marker="import TouchScroll from")
    _replace(scrollbar,
             "\t\telement.addEventListener('scroll', updateThumb);\n",
             "\t\telement.addEventListener('scroll', updateThumb);\n"
             "\t\t// Toque (#399): o overflow-y: hidden acima tira a rolagem nativa; o dedo rola aqui.\n"
             "\t\tTouchScroll.attach(element);\n",
             marker="TouchScroll.attach(element);")

    # O arrastar das janelas mora no UI/GUI/Draggable.js desde o merge do upstream de 2026-12.
    gui = rb / 'src/UI/GUI/Draggable.js'
    _replace(gui,
             "import Mouse from 'Controls/MouseEventHandler.js';",
             "import Mouse from 'Controls/MouseEventHandler.js';\nimport TouchScroll from 'UI/TouchScroll.js';",
             marker="import TouchScroll from")
    _replace(gui,
             "\tconst onStart = event => {\n"
             "\t\tif (component.canStartDrag && !component.canStartDrag(event)) return;\n",
             "\tconst onStart = event => {\n"
             "\t\tif (component.canStartDrag && !component.canStartDrag(event)) return;\n"
             "\t\t// Toque numa lista que rola é rolagem, não arrastar a janela (#399).\n"
             "\t\tif (event.type === 'touchstart' && TouchScroll.owns(event)) return;\n",
             marker="TouchScroll.owns(event)")

    # O patch-client-controls.py só segura o MobileUI com o mod mobile-ui ligado. Desligado, o
    # primeiro toque abria o guia e os botões. phoneLayout já é falso sem o mod.
    mobile = rb / 'src/UI/Components/MobileUI/MobileUI.js'
    _replace(mobile,
             "\tif (mobileModAvailable ? phoneLayout : Session.isTouchDevice) {\n",
             "\tif (phoneLayout) {\n",
             marker="\tif (phoneLayout) {\n")
    _replace(mobile,
             "\tif (mobileModAvailable && !phoneLayout) return;\n",
             "\tif (!phoneLayout) return false;\n",
             marker="\tif (!phoneLayout) return false;\n")
    _replace(mobile,
             "import { phoneLayout, mobileModAvailable } from",
             "import { phoneLayout } from",
             marker="import { phoneLayout } from")

    print('touch: rolagem com o dedo (Scrollbar/GUIComponent) e [data-ui-touch] no Mobile.js')
