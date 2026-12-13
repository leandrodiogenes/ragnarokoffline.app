"""Tela única de atalhos de teclado (épico 40, #575/#576). Plano: ro-source/ATALHOS-PROJECT.md.

Copia patches/AtalhosWindow.js para src/UI/Components/AtalhosWindow/, importa no MapEngine (o import registra o atalho
da própria tela no HotkeyHub) e faz o botão "Teclas de atalho" do Esc abrir a tela nova no lugar da janela nativa de
teclas (ShortCutOption), que continua existindo só para o controle/gamepad (botão "Configurar o controle" da tela).
O hub (patches/client/HotkeyHub*.mjs) entra pelo patch-client-controls.py, como o HotkeyControl. Roda depois do
tooltips.py (âncora no import do TooltipConfig). Idempotente.
"""
from pathlib import Path
import shutil
from selo import add_after

OLD_TOGGLE = ("function onToggleShortcutUI() {\n"
              "\tif (!ShortCutOption._host || !ShortCutOption._host.parentNode) {\n"
              "\t\tShortCutOption.append();\n"
              "\t} else {\n"
              "\t\tShortCutOption.remove();\n"
              "\t}\n"
              "}\n")
NEW_TOGGLE = ("function onToggleShortcutUI() {\n"
              "\t// #576: os atalhos de teclado (do jogo e do client) ficam na tela Atalhos; a janela nativa só para o controle.\n"
              "\tvoid ShortCutOption;\n"
              "\tEscape._host.style.display = 'none';\n"
              "\tUIManager.getComponent('AtalhosWindow').toggle();\n"
              "}\n")


def apply(root: Path, rb: Path):
    dst = rb / 'src/UI/Components/AtalhosWindow'
    dst.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(root / 'patches/AtalhosWindow.js', dst / 'AtalhosWindow.js')
    for file, edits in {
        'src/Engine/MapEngine.js': [
            (add_after, "import TooltipConfig from 'UI/Components/Tooltips/TooltipConfig.js';",
             "\nimport AtalhosWindow from 'UI/Components/AtalhosWindow/AtalhosWindow.js';", 'UI/Components/AtalhosWindow/AtalhosWindow.js'),
            (add_after, '\t\t\tTooltipConfig.prepare();', '\n\t\t\tAtalhosWindow.prepare();', 'AtalhosWindow.prepare();'),
        ],
        'src/UI/UIScale.js': [
            (add_after, '\tTooltipConfig: TOP_LEFT,', '\n\tAtalhosWindow: TOP_LEFT,', 'AtalhosWindow: TOP_LEFT'),
        ],
    }.items():
        path = rb / file
        s = path.read_text(encoding='utf-8')
        for fn, anchor, block, marker in edits:
            s = fn(s, anchor, block, marker, path)
        path.write_bytes(s.encode('utf-8'))
    esc = rb / 'src/UI/Components/Escape/Escape.js'
    s = esc.read_text(encoding='utf-8')
    if NEW_TOGGLE not in s:
        if s.count(OLD_TOGGLE) != 1:
            raise SystemExit(f'atalhos: onToggleShortcutUI não achado em {esc}')
        s = s.replace(OLD_TOGGLE, NEW_TOGGLE)
        esc.write_bytes(s.encode('utf-8'))
    print('atalhos: tela Atalhos instalada (Esc > Teclas de atalho)')
