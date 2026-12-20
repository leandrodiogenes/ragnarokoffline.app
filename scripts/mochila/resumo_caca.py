"""Instala o Resumo da Caça (épico 2, #663/#664/#669) depois de bot.py e guia_classe.py: o widget do Auto Caça em 3 tamanhos,
o painel de opções e a janela dos relatórios. Ponte: pedidos pelo @botui (res-*), eventos `@@event botres`.
Servidor: third-party/autocaca/.../resumo.cpp. Prévia aprovada: ro-source/docs/autocaca/resumo/preview.html."""
from pathlib import Path
import shutil

from selo import add_after


def apply(root: Path, rb: Path):
    dst = rb / 'src/UI/Components/ResumoCaca'
    dst.mkdir(parents=True, exist_ok=True)
    for name in ('ResumoCaca.js', 'ResumoCaca.css'):
        shutil.copyfile(root / 'patches' / name, dst / name)
    request = "?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));"
    imp = "import ResumoCaca, { resumoOpcoes, resumoRelatorio } from 'UI/Components/ResumoCaca/ResumoCaca.js';"
    for file, edits in {
        'src/Engine/MapEngine.js': [
            ("import GuiaClasse, { guiaClasseIcon, guiaClasseWidget, temFicha } from 'UI/Components/GuiaClasse/GuiaClasse.js';", '\n' + imp, imp),
            ('\t\t\tGuiaClasse.prepare();', '\n\t\t\tResumoCaca.prepare();\n\t\t\tresumoOpcoes.prepare();\n\t\t\tresumoRelatorio.prepare();', 'ResumoCaca.prepare();'),
            ('\t\tguiaClasseIcon.append();', '\n\t\tResumoCaca.append();', 'ResumoCaca.append();'),
        ],
        'src/Plugins/Ragnarok/ExtensionBridge.mjs': [
            ("        if (command === 'botui') component('BotWindow')?.serverEvent?.(text);",
             "\n        if (command === 'botres') component('ResumoCaca')?.serverEvent?.(text);", "command === 'botres'"),
            ("    component('GuiaClasseWindow')" + request, "\n    component('ResumoCaca')" + request, "component('ResumoCaca')?.setTransport"),
        ],
        # #672: indicador do Auto Caça embaixo da barra de HP/SP do personagem (o ResumoCaca.js define __lifeBadge)
        'src/Renderer/Entity/EntityLife.js': [
            ('\t\tEntityOverlay.append(canvas);', '\n\t\tglobalThis.__lifeBadge?.(this, canvas, true); // Resumo da Caça (#672)', '__lifeBadge?.(this, canvas, true)'),
            ('\t\t\tthis._canvas.remove();', '\n\t\t\tglobalThis.__lifeBadge?.(this, null, false); // Resumo da Caça (#672)', '__lifeBadge?.(this, null, false)'),
        ],
        'src/UI/UIScale.js': [
            ('\tGuiaClasseWidget: TOP_LEFT,', '\n\tResumoCaca: TOP_LEFT,\n\tResumoCacaOpcoes: TOP_LEFT,\n\tResumoCacaRelatorio: TOP_LEFT,', 'ResumoCacaOpcoes: TOP_LEFT'),
        ],
    }.items():
        path = rb / file
        s = path.read_text(encoding='utf-8')
        # widget arrastável (WindowPlace): escala a partir do canto esquerdo, como as janelas (era TOP_RIGHT)
        s = s.replace('\tResumoCaca: TOP_RIGHT,', '\tResumoCaca: TOP_LEFT,')
        for anchor, block, marker in edits:
            s = add_after(s, anchor, block, marker, path)
        path.write_bytes(s.encode('utf-8'))
    print('installed Resumo da Caça (widget, opções e relatórios)')
