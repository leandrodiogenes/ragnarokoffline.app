"""Tema global e kit de componentes (épico 33, #443/#444).

Copia patches/theme/ (UiTheme.js, UiTokens.css, UiKit.css) para src/UI/Components/UiTheme/ e liga:
- UI/GUIComponent.js: importa o UiTheme (que põe os tokens no <head> e o tema no <html> ao carregar) e põe o kit em todo
  shadow root como <style>, logo depois do CommonCSS e antes da CSS da janela (a janela vence o kit; o kit vence o CommonCSS).
- UI/Scrollbar.js: marca o elemento que recebeu a barra em imagem do jogo (data-ro-scroll) e guarda o padding original
  (--ro-pr), para a opção "Barra de rolagem: Do tema" trocar a barra só nas janelas do kit, por CSS e ao vivo.
Roda primeiro no apply.py. Idempotente.
"""
from pathlib import Path
import shutil
from selo import add_after

FILES = ('UiTheme.js', 'UiTokens.css', 'UiKit.css')


def apply(root: Path, rb: Path):
    src = root / 'patches/theme'
    dst = rb / 'src/UI/Components/UiTheme'
    dst.mkdir(parents=True, exist_ok=True)
    for name in FILES:
        shutil.copyfile(src / name, dst / name)

    path = rb / 'src/UI/GUIComponent.js'
    s = path.read_text(encoding='utf-8')
    s = add_after(s, "import CommonCSS from './Common.css?raw';",
                  "\nimport UiTheme from 'UI/Components/UiTheme/UiTheme.js'; // tema global + kit ui-* (épico 33)",
                  "UI/Components/UiTheme/UiTheme.js", path)
    s = add_after(s, "\t\tcommonStyle.textContent = CommonCSS;\n\t\tthis._shadow.appendChild(commonStyle);\n",
                  "\t\tthis._shadow.appendChild(UiTheme.kitStyle()); // kit ui-*: depois do Common.css, antes da CSS da janela (ela vence)\n",
                  "UiTheme.kitStyle()", path)
    path.write_bytes(s.encode('utf-8'))

    path = rb / 'src/UI/Scrollbar.js'
    s = path.read_text(encoding='utf-8')
    s = add_after(s, "\t\telement.style.overflowY = 'hidden';\n\t\telement.style.boxSizing = 'border-box';\n",
                  "\t\t// Tema global (épico 33): a opção \"Barra de rolagem: Do tema\" troca esta barra por CSS nas janelas do kit.\n"
                  "\t\telement.setAttribute('data-ro-scroll', '');\n"
                  "\t\telement.style.setProperty('--ro-pr', `${element._roOriginalPaddingRight}px`);\n",
                  "data-ro-scroll", path)
    path.write_bytes(s.encode('utf-8'))
    print('theme: UiTheme (tokens + kit) installed')
