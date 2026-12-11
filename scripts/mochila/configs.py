"""Configurações do client salvas no servidor (épico 20, #275-#277, #281). Guia: ro-source/CONFIG-CLIENT-PROJECT.md.

- ConfigStore.mjs em Plugins/Ragnarok, como PRIMEIRO import do App/Online.js (aplica a recuperação antes do Preferences).
- Janela ConfigSalvasWindow + botão "Configurações salvas" no menu Esc.
- Preferences.get não grava mais os padrões na chave "undefined".
Roda depois do caixa.py (usa as linhas dele como âncora).
"""
from pathlib import Path
import shutil

from selo import add_after, add_before


def replace_once(source, old, new, marker, path):
    if marker in source:
        return source
    if source.count(old) != 1:
        raise SystemExit(f'configs.py: âncora mudou em {path}: {old!r}')
    return source.replace(old, new, 1)


def edit(path: Path, *edits):
    s = path.read_text(encoding='utf-8')
    for fn, old, new, marker in edits:
        s = fn(s, old, new, marker, path)
    path.write_bytes(s.encode('utf-8'))


def apply(root: Path, rb: Path) -> None:
    src = rb / 'src'
    shutil.copyfile(root / 'patches/client/ConfigStore.mjs', src / 'Plugins/Ragnarok/ConfigStore.mjs')
    shutil.copyfile(root / 'patches/client/ClientData.mjs', src / 'Plugins/Ragnarok/ClientData.mjs')
    dst = src / 'UI/Components/ConfigSalvasWindow'
    dst.mkdir(parents=True, exist_ok=True)
    for ext in ('js', 'html', 'css'):
        shutil.copyfile(root / 'patches' / f'ConfigSalvasWindow.{ext}', dst / f'ConfigSalvasWindow.{ext}')

    edit(src / 'App/Online.js',
         (add_before, "import GameEngine from 'Engine/GameEngine.js';",
          "import 'Plugins/Ragnarok/ConfigStore.mjs'; // primeiro: aplica a recuperação antes de qualquer Preferences\n",
          'ConfigStore.mjs'),
         (add_after, "import { roInitSpinner } from 'App/PreLoader.js';",
          "\nimport 'UI/Components/ConfigSalvasWindow/ConfigSalvasWindow.js';", 'ConfigSalvasWindow.js'),
         (replace_once, "\t\t\tconsole.warn('could not save the window layout', e);\n\t\t}\n",
          "\t\t\tconsole.warn('could not save the window layout', e);\n\t\t}\n\t\tglobalThis.__roConfig?.flush();\n", '__roConfig?.flush()'))

    # #281: com a chave ausente, o save() rodava antes de _key existir e gravava em "undefined". Não grava: o padrão está no código.
    edit(src / 'Core/Preferences.js',
         (replace_once, "._version !== version) {\n\t\t\t\tPreferences.save(def);\n\t\t\t\treturn;",
          "._version !== version) {\n\t\t\t\treturn; // #281: sem gravar na chave \"undefined\"", '#281'))

    edit(src / 'Core/Client.js', (replace_once, 'JSON.stringify(list.slice(-200))', 'JSON.stringify(list.slice(-40))', 'list.slice(-40)'))

    edit(src / 'Engine/MapEngine.js',
         (add_after, "import CaixaWindow, { caixaConfig } from 'UI/Components/CaixaWindow/CaixaWindow.js';",
          "\nimport ConfigSalvasWindow from 'UI/Components/ConfigSalvasWindow/ConfigSalvasWindow.js';\nimport ClientData from 'Plugins/Ragnarok/ClientData.mjs';", 'import ConfigSalvasWindow'),
         (add_after, '\t\tCaixaWindow.reopen();', '\n\t\tConfigSalvasWindow.reopen();\n\t\tClientData.enterMap();', 'ConfigSalvasWindow.reopen();'))

    # #279/#280: travas, painel Organizar e páginas da Kafra no banco.
    edit(src / 'Plugins/Ragnarok/ExtensionBridge.mjs',
         (add_after, "    component('CaixaWindow')?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));",
          "\n    ClientData.setTransport((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));", 'ClientData.setTransport'),
         (add_after, '    ExitHooks.on(event => Runtime.exit(event));', '\n    ExitHooks.on(() => ClientData.leave());', 'ClientData.leave()'),
         (add_after, "import Entity from 'Renderer/Entity/Entity.js';", "\nimport ClientData from './ClientData.mjs';", 'import ClientData'))

    edit(src / 'UI/UIScale.js', (add_after, '\tCaixaConfig: TOP_LEFT,', '\n\tConfigSalvasWindow: TOP_LEFT,', 'ConfigSalvasWindow: TOP_LEFT'))

    escape = src / 'UI/Components/Escape'
    edit(escape / 'Escape.html',
         (add_after, 'title="Preço da Caixa de Itens no Vendedor de Caixas (Prontera)">Caixa de Itens</button>',
          '\n\t\t<button class="config-salvas" title="Salvar e recuperar janelas, atalhos e preferências">Configurações salvas</button>',
          'class="config-salvas"'))
    edit(escape / 'Escape.js',
         (add_before, "\troot.querySelector('.hud-layout').addEventListener('click', function () {",
          "\troot.querySelector('.config-salvas').addEventListener('click', function () {\n"
          "\t\tEscape._host.style.display = 'none';\n"
          "\t\tUIManager.getComponent('ConfigSalvasWindow').open();\n\t});\n",
          "getComponent('ConfigSalvasWindow')"))
    js = escape / 'Escape.js'
    s = js.read_text(encoding='utf-8')
    if '.caixa-cfg, .hooked' in s:  # some e aparece junto com os outros
        js.write_bytes(s.replace('.caixa-cfg, .hooked', '.caixa-cfg, .config-salvas, .hooked').encode('utf-8'))
    css = escape / 'Escape.css'
    c = css.read_text(encoding='utf-8')
    if '.config-salvas' not in c:
        css.write_bytes(c.replace('#Escape .container .caixa-cfg {', '#Escape .container .caixa-cfg, #Escape .container .config-salvas {', 1).encode('utf-8'))
    print('configs: ConfigSalvasWindow instalada')
