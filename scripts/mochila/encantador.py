"""Instala o Encantador (#1826, patches/encantador): janela, ícone da HUD e a ponte @encui. Aplicado depois de tecelao.py (usa as linhas dele como âncora).
Servidor: third-party/midgard (encantador.cpp). Dados: docs/encantamentos/gerar.mjs. Os materiais próprios vêm de docs/dungeons/premios.py. Prévia: ro-source/docs/encantamentos/janela.html."""
from pathlib import Path
import shutil

from selo import add_after, add_before

FILES = ('Encantador.js', 'EncantadorDados.js', 'EncantadorGuia.js', 'EncantadorWindow.js', 'EncantadorWindow.html', 'EncantadorWindow.css')


def apply(root: Path, rb: Path):
    dst = rb / 'src/UI/Components/EncantadorWindow'
    dst.mkdir(parents=True, exist_ok=True)
    for name in FILES:
        shutil.copyfile(root / 'patches/encantador' / name, dst / name)
    request = "?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));"
    for file, edits in {
        'src/Engine/MapEngine.js': [
            (add_after, "import TecelaoAdmin from 'UI/Components/TecelaoWindow/TecelaoAdmin.js';",
             "\nimport EncantadorWindow, { encantadorIcon } from 'UI/Components/EncantadorWindow/EncantadorWindow.js';", 'UI/Components/EncantadorWindow/EncantadorWindow.js'),
            (add_after, '\t\t\ttecelaoIcon.prepare();', '\n\t\t\tEncantadorWindow.prepare();\n\t\t\tencantadorIcon.prepare();', 'EncantadorWindow.prepare();'),
            (add_after, '\t\ttecelaoIcon.append();', '\n\t\tencantadorIcon.append();', 'encantadorIcon.append();'),
            (add_after, "\t\t\tHudButtonDock.register({ icon: tecelaoIcon, label: 'Tecelão', rank: 25.7 });",
             "\n\t\t\tHudButtonDock.register({ icon: encantadorIcon, label: 'Encantador', rank: 25.8 });", 'HudButtonDock.register({ icon: encantadorIcon'),
        ],
        'src/Plugins/Ragnarok/ExtensionBridge.mjs': [
            (add_after, "    component('TecelaoWindow')" + request, "\n    component('EncantadorWindow')" + request, "component('EncantadorWindow')?.setTransport"),
            (add_before, '        Runtime.serverEvent(command, text);', "        if (command === 'encantador') component('EncantadorWindow')?.serverEvent?.(text);\n", "command === 'encantador'"),
        ],
        'src/UI/UIScale.js': [
            (add_after, '\tTecelaoAdmin: TOP_LEFT,', '\n\tEncantadorIcon: TOP_RIGHT,\n\tEncantadorWindow: TOP_LEFT,', 'EncantadorWindow: TOP_LEFT'),
        ],
    }.items():
        path = rb / file
        source = path.read_text(encoding='utf-8')
        for fn, anchor, block, marker in edits:
            source = fn(source, anchor, block, marker, path)
        path.write_text(source, encoding='utf-8', newline='\n')
    print('installed Encantador (janela e HUD)')
