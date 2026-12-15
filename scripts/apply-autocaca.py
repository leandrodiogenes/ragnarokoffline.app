"""Aplica o modulo Auto Caca (bot nativo) num checkout do rAthena, no lugar.

    python apply-autocaca.py <raiz-do-app> <checkout-do-rathena>

Rodar DEPOIS do apply-server-mods.sh (o population-engine ja tem que estar la).
Idempotente: copia os arquivos de third-party/autocaca/files toda vez e so insere
os ganchos em src/custom/*.inc se ainda nao estiverem.
Projeto e passo a passo: ro-source/BOT-PROJECT.md.
"""
from pathlib import Path
import shutil
import sys

root, server = map(Path, sys.argv[1:])
files = root / 'third-party/autocaca/files'
if not (server / 'src/map/map.cpp').is_file():
    sys.exit(f'nao e um checkout do rAthena: {server}')

for src in files.rglob('*'):
    if src.is_file():
        dst = server / src.relative_to(files)
        dst.parent.mkdir(parents=True, exist_ok=True)
        # LF sempre: o checkout do Windows pode ter vindo com CRLF.
        dst.write_bytes(src.read_bytes().replace(b'\r\n', b'\n'))


def add_once(path: Path, marker: str, block: str) -> None:
    text = path.read_text(encoding='utf-8')
    if marker in text:
        return
    path.write_text(text.rstrip('\n') + '\n\n' + block.strip('\n') + '\n', encoding='utf-8', newline='\n')


add_once(server / 'src/custom/atcommand_def.inc', 'ACMD_DEF(bot)', 'ACMD_DEF(bot), // Auto Caca')
add_once(server / 'src/custom/atcommand_def.inc', 'ACMD_DEF(botui)', 'ACMD_DEF(botui), // Auto Caca: janela')
add_once(server / 'src/custom/atcommand.inc', 'atcommand_autocaca', '''
/* @bot -- Auto Caca (bot nativo). Marker: atcommand_autocaca */
#include "../map/autocaca/autocaca.hpp"
ACMD_FUNC(bot)
{
	return autocaca_atcommand(fd, sd, message);
}
''')

# Controle manual: o que o jogador manda pelo cliente pausa o bot (ele volta sozinho).
# O bot age pelo unit_* do servidor, entao estes parsers so rodam com o jogador no comando.
clif = server / 'src/map/clif.cpp'
text = clif.read_text(encoding='utf-8')
if 'autocaca_on_manual' not in text:
    inc = '#include "clif.hpp"\n'
    pos = text.find('\n' + inc)
    if pos < 0:
        sys.exit('clif.cpp: include do clif.hpp nao encontrado')
    text = text[:pos + 1] + inc + '#include "autocaca/autocaca.hpp" // Auto Caca\n' + text[pos + 1 + len(inc):]
    for sig in ('void clif_parse_WalkToXY(int32 fd, map_session_data *sd)',
                'void clif_parse_ActionRequest(int32 fd, map_session_data *sd)',
                'void clif_parse_UseSkillToId( int32 fd, map_session_data *sd )',
                'void clif_parse_UseSkillToPos(int32 fd, map_session_data *sd)'):
        at = text.find(sig)
        if at < 0:
            sys.exit(f'clif.cpp: nao achei {sig}')
        brace = text.index('{', at + len(sig))
        text = text[:brace + 1] + '\n\tautocaca_on_manual(sd); // Auto Caca' + text[brace + 1:]
    clif.write_text(text, encoding='utf-8', newline='\n')

# Alvo fora do alcance: cacando, quem persegue e o bot, nao o cliente (#330). O gancho antigo
# (autocaca_is_driving) deixava o cliente perseguir na pausa manual mesmo com o ataque sendo do bot.
text = clif.read_text(encoding='utf-8')
if 'autocaca_blocks_chase' not in text:
    old_hook = '\tif (autocaca_is_driving(sd.status.char_id)) // Auto Caca\n'
    new_hook = '\tif (autocaca_blocks_chase(sd)) // Auto Caca (#330)\n'
    sig = 'void clif_movetoattack( const map_session_data& sd, block_list& bl ){\n'
    if text.count(old_hook) == 1:
        text = text.replace(old_hook, new_hook, 1)
    elif text.count(sig) == 1:
        text = text.replace(sig, sig + new_hook + '\t\treturn;\n', 1)
    else:
        sys.exit('clif.cpp: clif_movetoattack nao encontrado')
    clif.write_text(text, encoding='utf-8', newline='\n')

# Portal so com voce no comando (#331): marca a andada pedida pelo jogador e o ataque mandado por ele.
text = clif.read_text(encoding='utf-8')
if 'autocaca_on_player_walk' not in text:
    sig = 'void clif_parse_WalkToXY(int32 fd, map_session_data *sd)\n{\n\tautocaca_on_manual(sd); // Auto Caca\n'
    if text.count(sig) != 1:
        sys.exit('clif.cpp: gancho do clif_parse_WalkToXY nao encontrado')
    text = text.replace(sig, sig + '\tautocaca_on_player_walk(sd); // Auto Caca (#331)\n', 1)
    sig = 'void clif_parse_ActionRequest_sub( map_session_data& sd, uint8 action_type, int32 target_id, t_tick tick ){\n'
    if text.count(sig) != 1:
        sys.exit('clif.cpp: clif_parse_ActionRequest_sub nao encontrado')
    text = text.replace(sig, sig + '\tautocaca_on_player_action(&sd, action_type == DMG_NORMAL || action_type == DMG_REPEAT); // Auto Caca (#330)\n', 1)
    clif.write_text(text, encoding='utf-8', newline='\n')

npc = server / 'src/map/npc.cpp'
text = npc.read_text(encoding='utf-8')
if 'autocaca_blocks_touch' not in text:
    inc = '#include "npc.hpp"\n'
    anchor = '\tif (x < (nd->x - xs) || x > (nd->x + xs) || y < (nd->y - ys) || y > (nd->y + ys))\n\t\treturn 0;\n'
    if text.count(inc) != 1 or text.count(anchor) != 1:
        sys.exit('npc.cpp: include do npc.hpp ou teste de area do npc_touch_areanpc nao encontrados')
    text = text.replace(inc, inc + '#include "autocaca/autocaca.hpp" // Auto Caca: portal bloqueado cacando (#331)\n', 1)
    text = text.replace(anchor, anchor + (
        '\tif (autocaca_blocks_touch(sd, nd)) // Auto Caca (#331, #620): so o portal onde esta o alvo\n'
        '\t\treturn 1;\n'), 1)
    npc.write_text(text, encoding='utf-8', newline='\n')
# #620: o gancho antigo (#331) passava so "e warp"; o novo recebe o NPC para bloquear so o portal onde esta o alvo.
old_touch = '\tif (autocaca_blocks_touch(sd, nd->subtype == NPCTYPE_WARP)) // Auto Caca (#331): so com voce no comando\n'
if old_touch in text:
    text = text.replace(old_touch, '\tif (autocaca_blocks_touch(sd, nd)) // Auto Caca (#331, #620): so o portal onde esta o alvo\n', 1)
    npc.write_text(text, encoding='utf-8', newline='\n')

add_once(server / 'src/custom/atcommand_def.inc', 'ACMD_DEF(autosell)', 'ACMD_DEF(autosell), // Itens automaticos: Auto Sell')
add_once(server / 'src/custom/atcommand.inc', 'atcommand_autoitens_sell', '''
/* @autosell -- Auto Sell no source (o NPC do mod saiu). Marker: atcommand_autoitens_sell */
#include "../map/autocaca/autoitens.hpp"
ACMD_FUNC(autosell)
{
	return autosell_atcommand(fd, sd, message);
}
''')

add_once(server / 'src/custom/atcommand_def.inc', 'ACMD_DEF(autostore)', 'ACMD_DEF(autostore), // Itens automaticos: Auto Store')
add_once(server / 'src/custom/atcommand.inc', 'atcommand_autoitens_store', '''
/* @autostore -- Auto Store no source (guarda e repoe sem a Kafra). Marker: atcommand_autoitens_store */
ACMD_FUNC(autostore)
{
	return autostore_atcommand(fd, sd, message);
}
''')

add_once(server / 'src/custom/atcommand_def.inc', 'ACMD_DEF(autoid)', 'ACMD_DEF(autoid), // Itens automaticos: Auto-ID')
add_once(server / 'src/custom/atcommand.inc', 'atcommand_autoitens_autoid', '''
/* @autoid -- Auto-ID no source (#143; o NPC do mod auto-identify saiu). Marker: atcommand_autoitens_autoid */
ACMD_FUNC(autoid)
{
	return autoid_atcommand(fd, sd, message);
}
''')

# Auto-ID (#143): o timer do servidor nasce no do_init do map-server (o primeiro disparo e 2 s depois).
mapcpp = server / 'src/map/map.cpp'
text = mapcpp.read_text(encoding='utf-8')
if 'autoitens_init()' not in text:
    inc = '#include "map.hpp"\n'
    call = '\tdo_init_pc();\n'
    if text.count(inc) != 1 or text.count(call) != 1:
        sys.exit('map.cpp: #include "map.hpp" ou do_init_pc() nao encontrados')
    text = text.replace(inc, inc + '#include "autocaca/autoitens.hpp" // Auto-ID nativo (#143)\n', 1)
    text = text.replace(call, call + '\tautoitens_init(); // Auto-ID nativo (#143)\n', 1)
    mapcpp.write_text(text, encoding='utf-8', newline='\n')

add_once(server / 'src/custom/atcommand.inc', 'atcommand_autocaca_ui', '''
/* @botui -- ponte da janela do Auto Caca. Marker: atcommand_autocaca_ui */
ACMD_FUNC(botui)
{
	return autocaca_ui_atcommand(fd, sd, message);
}
''')

# Auto Store nas paginas extras da Kafra (mod storage-pages): a pagina pedida pelo Auto Store
# chega pelo intif e normalmente abriria a janela; o gancho trata ela sem abrir.
intif = server / 'src/map/intif.cpp'
text = intif.read_text(encoding='utf-8')
if 'autoitens_premium_received' not in text:
    inc = '#include "intif.hpp"\n'
    if text.count(inc) != 1:
        sys.exit('intif.cpp: include do intif.hpp nao encontrado')
    text = text.replace(inc, inc + '#include "autocaca/autoitens.hpp" // Auto Store: paginas da Kafra\n', 1)
    anchor = '\tp = (struct s_storage *)RFIFOP(fd,10);\n'
    if text.count(anchor) != 1:
        sys.exit('intif.cpp: leitura do s_storage no intif_parse_StorageReceived nao encontrada')
    text = text.replace(anchor, anchor + (
        '\tif (type == TABLE_STORAGE && p->stor_id != 0 && RFIFOW(fd,2)-10 == sizeof(struct s_storage)\n'
        '\t\t&& autoitens_premium_received(sd, p)) // Auto Store: pagina pedida em segundo plano\n'
        '\t\treturn true;\n'), 1)
    intif.write_text(text, encoding='utf-8', newline='\n')

# Resumo da Caca (#661): item que entra, item que sai e zeny, so com o bot no ciclo de caca.
# Tres linhas no pc.cpp; a regra (o que conta e de onde veio) fica toda em autocaca/resumo.cpp.
pc = server / 'src/map/pc.cpp'
text = pc.read_text(encoding='utf-8')
if 'autocaca_resumo_item' not in text:
    for anchor, add in (
        ('#include "pc.hpp"\n', '#include "autocaca/resumo.hpp" // Resumo da Caca (#661)\n'),
        ('\tlog_pick_pc(sd, log_type, amount, &sd->inventory.u.items_inventory[i]);\n',
         '\tautocaca_resumo_item(sd, i, amount, log_type); // Resumo da Caca (#661)\n'),
        ('\tlog_pick_pc(sd, log_type, -amount, &sd->inventory.u.items_inventory[n]);\n',
         '\tautocaca_resumo_delitem(sd, n, amount, log_type); // Resumo da Caca (#661)\n'),
        ('\tlog_zeny(*sd, type, log_charid, -zeny);\n', '\tautocaca_resumo_zeny(sd, -zeny, type); // Resumo da Caca (#661)\n'),
        ('\tlog_zeny(*sd, type, log_charid, zeny);\n', '\tautocaca_resumo_zeny(sd, zeny, type); // Resumo da Caca (#661)\n'),
    ):
        if text.count(anchor) != 1:
            sys.exit(f'pc.cpp: ancora do Resumo da Caca nao encontrada ou repetida: {anchor!r}')
        text = text.replace(anchor, anchor + add, 1)
    pc.write_text(text, encoding='utf-8', newline='\n')

print('Auto Caca aplicado')
