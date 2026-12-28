"""Instala a janela de Dungeons (épico 86, #1413, patches/dungeons): janela, ícone da HUD, quadro do tempo na tela e a ponte @dungui.

A Memorial Dungeon do jogo sai de cena: os pacotes dela continuam chegando ao MemorialDungeon.js, que agora só avisa a janela nova
(__dungeons.memorialChanged) em vez de abrir a dele; a tecla dela (Alt+B, que brigava com a Bossnia) fica sem uso e some da tela Atalhos.
Aplicado depois de banco.py (linhas dele como âncora), eventos.py (EventKit) e grupo.py. Servidor: third-party/midgard (dungeon.cpp).
A tabela das instâncias (DungeonDados.js) é gerada por ro-source/docs/dungeons/gerar.py."""
from pathlib import Path
import json
import shutil

from selo import add_after

FILES = ('DungeonWindow.js', 'DungeonWindow.html', 'DungeonWindow.css', 'DungeonDados.js', 'DungeonGuias.js', 'DungeonEstado.js',
         'DungeonNossas.js', 'DungeonLuta.js', 'DungeonLuta.css', 'DungeonAreas.js', 'DungeonConfig.js', 'DungeonPremios.js', 'DungeonPremiosConfig.js')
# Monstros das dungeons próprias (mob_db_nativo.yml): o desenho de cada um. dg_* vem de patches/dungeons/client-data/sprite/monster.
MOBS = {30901: 'dg_umbral_ifrit', 30902: 'IFRIT', 30903: 'dg_frost_ifrit', 30904: 'dg_gale_ifrit', 30905: 'dg_stone_ifrit', 30906: 'FLAME_SKULL', 30907: 'KASA',
        30910: 'dg_frost_queen', 30911: 'dg_frost_knight', 30912: 'dg_ice_shard', 30913: 'dg_frost_wraith',
        30920: 'dg_arbiter', 30921: 'dg_clock_spider',
        30930: 'dg_sunna', 30931: 'dg_mani', 30932: 'dg_dawn_knight', 30933: 'dg_dusk_knight',
        30940: 'dg_warlord', 30941: 'dg_flame_knight', 30942: 'dg_magma_wolf', 30943: 'dg_grove_heart',
        30950: 'dg_bone_lady', 30951: 'dg_bone_pawn', 30952: 'dg_bone_rook',
        30960: 'dg_siren', 30961: 'dg_drowned', 30962: 'dg_abyss_angler',
        30970: 'GARM', 30971: 'RANDGRIS', 30972: 'FALLINGBISHOP', 30973: 'MAGALETA', 30974: 'WRAITH_DEAD', 30975: 'DEATHWORD', 30976: 'GARM_BABY', 30977: 'SKOGUL', 30978: 'RIDEWORD'}


GUARD = 'Dungeons (#1418)'


def items(root: Path, rb: Path):
    """Nome, arte, descrição e ilustração dos itens próprios (docs/dungeons/premios.py) no ItemTable.js, como em tecelao.py."""
    path = rb / 'src/DB/Items/ItemTable.js'
    source = ''.join(line for line in path.read_text(encoding='utf-8').splitlines(True) if f'// {GUARD}' not in line)
    esc = lambda t: ''.join('\\x%02x' % b for b in t.encode('cp949'))
    lines = ''
    for x in json.loads((root / 'patches/dungeons/itens.json').read_text(encoding='utf-8')):
        name, desc = json.dumps(x['nome'], ensure_ascii=False), json.dumps(x['desc'], ensure_ascii=False)
        lines += (f"\t{x['id']}: {{ ClassNum: 0, identifiedDisplayName: {name}, unidentifiedDisplayName: {name}, identifiedResourceName: '{esc(x['arte'])}', unidentifiedResourceName: '{esc(x['arte'])}', "
                  f"identifiedDescriptionName: {desc}, unidentifiedDescriptionName: {desc}, " + (f"illustResourcesName: '{esc(x['ilustra'])}', " if x.get('ilustra') else '') + f"slotCount: {x.get('slots', 0)} }}, // {GUARD}\n")
    anchor = 'export default {\n'
    if source.count(anchor) != 1:
        raise SystemExit('dungeons.py: âncora do ItemTable.js mudou')
    path.write_text(source.replace(anchor, anchor + lines, 1), encoding='utf-8', newline='\n')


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
    items(root, rb)
    dst = rb / 'src/UI/Components/DungeonWindow'
    dst.mkdir(parents=True, exist_ok=True)
    for name in FILES:
        shutil.copyfile(root / 'patches/dungeons' / name, dst / name)
    request = "?.setTransport?.((name, line, timeout) => Windows.request(name, line, timeout, serverCommand));"
    for file, edits in {
        'src/Engine/MapEngine.js': [
            ("import BancoWindow, { bancoIcon } from 'UI/Components/BancoWindow/BancoWindow.js';",
             "\nimport DungeonWindow, { dungeonFim, dungeonIcon, dungeonLuta, dungeonTrack } from 'UI/Components/DungeonWindow/DungeonWindow.js';", 'UI/Components/DungeonWindow/DungeonWindow.js'),
            ('\t\t\tbancoIcon.prepare();', '\n\t\t\tDungeonWindow.prepare();\n\t\t\tdungeonIcon.prepare();\n\t\t\tdungeonTrack.prepare();\n\t\t\tdungeonLuta.prepare();\n\t\t\tdungeonFim.prepare();', 'DungeonWindow.prepare();'),
            ('\t\tbancoIcon.append();', '\n\t\tdungeonIcon.append();\n\t\tdungeonTrack.append();', 'dungeonIcon.append();'),
            ("\t\t\tHudButtonDock.register({ icon: bancoIcon, label: 'Banco de itens', rank: 27 });",
             "\n\t\t\tHudButtonDock.register({ icon: dungeonIcon, label: 'Dungeons', rank: 28 });", 'HudButtonDock.register({ icon: dungeonIcon'),
        ],
        'src/Plugins/Ragnarok/ExtensionBridge.mjs': [
            ("    component('BancoWindow')" + request, "\n    component('DungeonWindow')" + request, "component('DungeonWindow')?.setTransport"),
            ("        if (command === 'mobfase') component('MobEditorWindow')?.phaseEvent?.(text);",
             "\n        if (command === 'dungeon') component('DungeonWindow')?.serverEvent?.(text); // dungeons próprias (#1415)", "command === 'dungeon'"),
        ],
        'src/UI/UIScale.js': [
            ('\tBancoWindow: TOP_LEFT,', '\n\tDungeonIcon: TOP_RIGHT,\n\tDungeonTrack: TOP_LEFT,\n\tDungeonLuta: TOP_LEFT,\n\tDungeonFim: TOP_LEFT,\n\tDungeonWindow: TOP_LEFT,', 'DungeonWindow: TOP_LEFT'),
        ],
    }.items():
        path = rb / file
        source = path.read_text(encoding='utf-8')
        for anchor, block, marker in edits:
            source = add_after(source, anchor, block, marker, path)
        path.write_text(source, encoding='utf-8', newline='\n')
    table = rb / 'src/DB/Monsters/MonsterTable.js'
    source = table.read_text(encoding='utf-8').rstrip()
    rows = [f"\t{mob}: '{name}'" for mob, name in MOBS.items() if f'\t{mob}:' not in source]
    if rows:
        if not source.endswith('};'):
            raise SystemExit('dungeons: fim do MonsterTable.js mudou')
        source = source[:-2].rstrip().rstrip(',') + ',\n\t// dungeons próprias (#1417)\n' + ',\n'.join(rows) + '\n};\n'
        table.write_text(source, encoding='utf-8', newline='\n')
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
