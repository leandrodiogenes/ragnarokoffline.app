"""Instala a janela de Dungeons (épico 86, #1413, patches/dungeons): janela, ícone da HUD, quadro do tempo na tela e a ponte @dungui.

A Memorial Dungeon do jogo sai de cena: os pacotes dela continuam chegando ao MemorialDungeon.js, que agora só avisa a janela nova
(__dungeons.memorialChanged) em vez de abrir a dele; a tecla dela (Alt+B, que brigava com a Bossnia) fica sem uso e some da tela Atalhos.
Aplicado depois de banco.py (linhas dele como âncora), eventos.py (EventKit) e grupo.py. Servidor: third-party/midgard (dungeon.cpp).
A tabela das instâncias (DungeonDados.js) é gerada por ro-source/docs/dungeons/gerar.py."""
from pathlib import Path
import shutil

from selo import add_after

FILES = ('DungeonWindow.js', 'DungeonWindow.html', 'DungeonWindow.css', 'DungeonDados.js', 'DungeonGuias.js', 'DungeonEstado.js')


def swap(path: Path, edits):
    source = path.read_text(encoding='utf-8')
    for old, new in edits:
        if new in source:
            continue
        if source.count(old) != 1:
            raise SystemExit(f'dungeons: trecho não achado (ou repetido) em {path}: {old[:60]!r}')
        source = source.replace(old, new)
    path.write_text(source, encoding='utf-8', newline='\n')


def apply(root: Path, rb: Path):
    dst = rb / 'src/UI/Components/DungeonWindow'
    dst.mkdir(parents=True, exist_ok=True)
    for name in FILES:
        shutil.copyfile(root / 'patches/dungeons' / name, dst / name)
    request = "?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));"
    for file, edits in {
        'src/Engine/MapEngine.js': [
            ("import BancoWindow, { bancoIcon } from 'UI/Components/BancoWindow/BancoWindow.js';",
             "\nimport DungeonWindow, { dungeonIcon, dungeonTrack } from 'UI/Components/DungeonWindow/DungeonWindow.js';", 'UI/Components/DungeonWindow/DungeonWindow.js'),
            ('\t\t\tbancoIcon.prepare();', '\n\t\t\tDungeonWindow.prepare();\n\t\t\tdungeonIcon.prepare();\n\t\t\tdungeonTrack.prepare();', 'DungeonWindow.prepare();'),
            ('\t\tbancoIcon.append();', '\n\t\tdungeonIcon.append();\n\t\tdungeonTrack.append();', 'dungeonIcon.append();'),
            ("\t\t\tHudButtonDock.register({ icon: bancoIcon, label: 'Banco de itens', rank: 27 });",
             "\n\t\t\tHudButtonDock.register({ icon: dungeonIcon, label: 'Dungeons', rank: 28 });", 'HudButtonDock.register({ icon: dungeonIcon'),
        ],
        'src/Plugins/Ragnarok/ExtensionBridge.mjs': [
            ("    component('BancoWindow')" + request, "\n    component('DungeonWindow')" + request, "component('DungeonWindow')?.setTransport"),
        ],
        'src/UI/UIScale.js': [
            ('\tBancoWindow: TOP_LEFT,', '\n\tDungeonIcon: TOP_RIGHT,\n\tDungeonTrack: TOP_LEFT,\n\tDungeonWindow: TOP_LEFT,', 'DungeonWindow: TOP_LEFT'),
        ],
    }.items():
        path = rb / file
        source = path.read_text(encoding='utf-8')
        for anchor, block, marker in edits:
            source = add_after(source, anchor, block, marker, path)
        path.write_text(source, encoding='utf-8', newline='\n')
    note = '\t// Dungeons (#1413): no lugar desta janela, o quadro e a janela novos.\n'
    swap(rb / 'src/UI/Components/MemorialDungeon/MemorialDungeon.js', [
        ("MemorialDungeon.ensure = function ensure() {\n\tif (!this.info.name) {", f"MemorialDungeon.ensure = function ensure() {{\n{note}\tglobalThis.__dungeons?.memorialChanged();\n\tif (globalThis.__dungeons || !this.info.name) {{"),
        ("MemorialDungeon.close = function close() {\n\tthis.windowOpen = false;", f"MemorialDungeon.close = function close() {{\n{note}\tif (this.info.name) {{\n\t\tglobalThis.__dungeons?.memorialChanged();\n\t}}\n\tthis.windowOpen = false;"),
    ])
    swap(rb / 'src/Preferences/ShortCutControls.js', [
        ('addMissingShortCuts(ShortCutPreferences.ShortCuts, ShortCuts);', "addMissingShortCuts(ShortCutPreferences.ShortCuts, ShortCuts);\n// Dungeons (#1413): a Memorial Dungeon não abre mais, então a tecla dela (Alt+B) fica livre, mesmo a já guardada.\n"
         "ShortCutPreferences.ShortCuts.MemorialDungeon = { init: { key: 0, alt: false, ctrl: false, shift: false }, cust: false, component: 'MemorialDungeon', cmd: 'TOGGLE' };"),
    ])
    print('installed Dungeons (janela, HUD, quadro do tempo; Memorial Dungeon desligada)')
