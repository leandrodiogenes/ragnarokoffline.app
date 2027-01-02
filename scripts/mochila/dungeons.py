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
         'DungeonNossas.js', 'DungeonLuta.js', 'DungeonLuta.css', 'DungeonAreas.js', 'DungeonConfig.js', 'DungeonPremios.js', 'DungeonPremiosConfig.js', 'DungeonRank.js', 'DungeonBaralho.js', 'DungeonBaralhoDados.js', 'DungeonAjuda.js', 'DungeonBau.js', 'DungeonBau.css')
# Monstros das dungeons próprias (mob_db_nativo.yml): o desenho de cada um. dg_* vem de patches/dungeons/client-data/sprite/monster.
MOBS = {30901: 'dg_umbral_ifrit', 30902: 'IFRIT', 30903: 'dg_frost_ifrit', 30904: 'dg_gale_ifrit', 30905: 'dg_stone_ifrit', 30906: 'FLAME_SKULL', 30907: 'KASA',
        30910: 'dg_frost_queen', 30911: 'dg_frost_knight', 30912: 'dg_ice_shard', 30913: 'dg_frost_wraith',
        30920: 'dg_arbiter', 30921: 'dg_clock_spider',
        30930: 'dg_sunna', 30931: 'dg_mani', 30932: 'dg_dawn_knight', 30933: 'dg_dusk_knight',
        30940: 'dg_warlord', 30941: 'dg_flame_knight', 30942: 'dg_magma_wolf', 30943: 'dg_grove_heart',
        30950: 'dg_bone_lady', 30951: 'dg_bone_pawn', 30952: 'dg_bone_rook',
        30960: 'dg_siren', 30961: 'dg_drowned', 30962: 'dg_abyss_angler',
        30970: 'GARM', 30971: 'RANDGRIS', 30972: 'FALLINGBISHOP', 30973: 'MAGALETA', 30974: 'WRAITH_DEAD', 30975: 'DEATHWORD', 30976: 'GARM_BABY', 30977: 'SKOGUL', 30978: 'RIDEWORD',
        30979: 'DRAKE', 30980: 'PIRATE_SKEL', 30981: 'MARIONETTE', 30982: 'INCANTATION_SAMURAI', 30983: 'INCANTATION_SAMURAI', 30984: 'KHALITZBURG',
        30985: 'LADY_TANEE', 30986: 'PETAL', 30987: 'BACSOJIN', 30988: 'SOHEE', 30989: 'LORD_OF_DEATH', 30990: 'RAYDRIC',
        30991: 'ATROCE', 30992: 'WOOTAN_FIGHTER', 30993: 'STONE_SHOOTER', 30994: 'DETALE', 30995: 'NIGHTMARE', 30996: 'KNIGHT_OF_WINDSTORM',
        30997: 'BIGFOOT', 30998: 'BARRICADE', 30963: 'RSX_0806', 30964: 'DIMIK', 30965: 'VENATU', 30966: 'APOCALIPS',
        30967: 'DIMIK', 30968: 'DOPPELGANGER', 30969: 'KHALITZBURG', 30953: 'AMON_RA', 30954: 'ANUBIS', 30955: 'MOONLIGHT',
        30956: 'NINE_TAIL', 30957: 'EDDGA', 30958: 'TURTLE_GENERAL', 30959: 'TAO_GUNKA', 30944: 'WHISPER', 30945: 'BAPHOMET',
        30946: 'DEVILING', 30947: 'STONE_SHOOTER', 30800: 'dg_unlit_king', 30801: 'dg_lamplighter', 30802: 'dg_hollow_flame', 30803: 'dg_chainbound',
        30804: 'dg_umbra', 30810: 'dg_mask_fury', 30811: 'dg_mask_greed', 30812: 'dg_mask_patience', 30813: 'dg_mask_hunger', 30814: 'dg_mask_vanity',
        30815: 'dg_mask_lies', 30816: 'dg_mask_grief', 30817: 'dg_mask_sloth', 30818: 'dg_mask_nameless', 30819: 'dg_clock_spider', 30820: 'dg_mine_heart',
        30821: 'dg_buried_miner', 30822: 'dg_ore_golem', 30830: 'dg_living_storm', 30831: 'dg_thunder_sentry', 30832: 'dg_static_bat', 30840: 'dg_marionette',
        30841: 'dg_living_card', 30842: 'MARIONETTE', 30850: 'dg_fallen_star', 30851: 'dg_void_orb', 30852: 'dg_umbra', 30860: 'dg_hour_keeper',
        30861: 'dg_sand_serpent', 30862: 'dg_dune_warden', 30863: 'BIG_BEN', 30870: 'dg_deposed_king', 30871: 'dg_oathbound', 30872: 'dg_banneret',
        30880: 'dg_ferryman', 30881: 'dg_deck_revenant', 30882: 'dg_frost_wraith', 30890: 'dg_serpent_fire', 30891: 'dg_serpent_water', 30892: 'dg_serpent_wind',
        30893: 'dg_serpent_earth', 30894: 'dg_fourfold'}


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
