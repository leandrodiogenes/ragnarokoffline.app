"""Aplica o núcleo nativo do Midgard num checkout do rAthena, no lugar.

    python apply-midgard.py <raiz-do-app> <checkout-do-rathena>

Idempotente: copia third-party/midgard/files toda vez (LF) e só insere os ganchos
no map.cpp se ainda não estiverem. O Makefile do map compila qualquer .cpp em
src/map, então src/map/midgard/*.cpp entra sozinho.
Projeto: ro-source/docs/midgard/ (DEC-03, DEC-07; tarefa M0-12).
"""
from pathlib import Path
import re
import sys

root, server = map(Path, sys.argv[1:])
files = root / 'third-party/midgard/files'
map_cpp = server / 'src/map/map.cpp'
if not map_cpp.is_file():
    sys.exit(f'não é um checkout do rAthena: {server}')

for src in files.rglob('*'):
    if src.is_file():
        dst = server / src.relative_to(files)
        dst.parent.mkdir(parents=True, exist_ok=True)
        dst.write_bytes(src.read_bytes().replace(b'\r\n', b'\n'))

text = map_cpp.read_text(encoding='utf-8')
hooks = [
    # (marcador já aplicado, âncora única, texto novo no lugar da âncora)
    ('#include "midgard/midgard.hpp"',
     '#include "mod_store.hpp"\n',
     '#include "mod_store.hpp"\n#include "midgard/midgard.hpp" // Midgard\n'),
    ('\tmidgard::init();',
     '\tmod_store::init();\n',
     '\tmod_store::init();\n\tmidgard::init(); // Midgard: schema midgard_*\n'),
    ('\tmidgard::final();',
     '\tmod_store::final();\n',
     '\tmidgard::final(); // Midgard\n\tmod_store::final();\n'),
]
for marker, anchor, block in hooks:
    if marker in text:
        continue
    if text.count(anchor) != 1:
        sys.exit(f'map.cpp: âncora não encontrada ou repetida: {anchor!r}')
    text = text.replace(anchor, block, 1)
map_cpp.write_text(text, encoding='utf-8', newline='\n')


def add_once(path: Path, marker: str, block: str) -> None:
    body = path.read_text(encoding='utf-8')
    if marker in body:
        return
    path.write_text(body.rstrip('\n') + '\n\n' + block.strip('\n') + '\n', encoding='utf-8', newline='\n')


custom = server / 'src/custom'

# @midgard (GM): status, reload, flush, get/set/enable/disable de configuração.
add_once(custom / 'atcommand_def.inc', 'ACMD_DEF(midgard)', 'ACMD_DEF(midgard), // Midgard: núcleo')
add_once(custom / 'atcommand.inc', 'atcommand_midgard_core', '''
/* @midgard -- Midgard (núcleo nativo). Marker: atcommand_midgard_core */
#include "../map/midgard/midgard.hpp"
ACMD_FUNC(midgard)
{
	return midgard::atcommand(fd, sd, message);
}
''')

# @obsui: ponte da janela do Observatório.
add_once(custom / 'atcommand_def.inc', 'ACMD_DEF(obsui)', 'ACMD_DEF(obsui), // Midgard: janela do Observatorio')
add_once(custom / 'atcommand.inc', 'atcommand_midgard_obsui', '''
/* @obsui -- janela do Observatorio. Marker: atcommand_midgard_obsui */
#include "../map/midgard/observatory.hpp"
ACMD_FUNC(obsui)
{
	return midgard::observatory_ui(fd, sd, message);
}
''')

# @recui: ponte da janela da Reciclagem.
add_once(custom / 'atcommand_def.inc', 'ACMD_DEF(recui)', 'ACMD_DEF(recui), // Midgard: janela da Reciclagem')
add_once(custom / 'atcommand.inc', 'atcommand_midgard_recui', '''
/* @recui -- janela da Reciclagem. Marker: atcommand_midgard_recui */
#include "../map/midgard/recycling.hpp"
ACMD_FUNC(recui)
{
	return midgard::recycling_ui(fd, sd, message);
}
''')

# @cardui: ponte da Oficina de Cartas.
add_once(custom / 'atcommand_def.inc', 'ACMD_DEF(cardui)', 'ACMD_DEF(cardui), // Midgard: Oficina de Cartas')
add_once(custom / 'atcommand.inc', 'atcommand_midgard_cardui', '''
/* @cardui -- Oficina de Cartas. Marker: atcommand_midgard_cardui */
#include "../map/midgard/cards.hpp"
ACMD_FUNC(cardui)
{
	return midgard::cards_ui(fd, sd, message);
}
''')

# @forgeui: ponte da Forja.
add_once(custom / 'atcommand_def.inc', 'ACMD_DEF(forgeui)', 'ACMD_DEF(forgeui), // Midgard: Forja')
add_once(custom / 'atcommand.inc', 'atcommand_midgard_forgeui', '''
/* @forgeui -- Forja. Marker: atcommand_midgard_forgeui */
#include "../map/midgard/forge.hpp"
ACMD_FUNC(forgeui)
{
	return midgard::forge_ui(fd, sd, message);
}
''')

# @compui: ponte do Compêndio.
add_once(custom / 'atcommand_def.inc', 'ACMD_DEF(compui)', 'ACMD_DEF(compui), // Midgard: Compendio')
add_once(custom / 'atcommand.inc', 'atcommand_midgard_compui', '''
/* @compui -- Compendio. Marker: atcommand_midgard_compui */
#include "../map/midgard/compendium.hpp"
ACMD_FUNC(compui)
{
	return midgard::compendium_ui(fd, sd, message);
}
''')

# @statui: ponte da janela Atributos.
add_once(custom / 'atcommand_def.inc', 'ACMD_DEF(statui)', 'ACMD_DEF(statui), // Midgard: janela Atributos')
add_once(custom / 'atcommand.inc', 'atcommand_midgard_statui', '''
/* @statui -- janela Atributos. Marker: atcommand_midgard_statui */
#include "../map/midgard/attributes.hpp"
ACMD_FUNC(statui)
{
	return midgard::attributes_ui(fd, sd, message);
}
''')

# @questui: ponte do Guia de Quests.
add_once(custom / 'atcommand_def.inc', 'ACMD_DEF(questui)', 'ACMD_DEF(questui), // Guia de Quests')
add_once(custom / 'atcommand.inc', 'atcommand_midgard_questui', '''
/* @questui -- Guia de Quests. Marker: atcommand_midgard_questui */
#include "../map/midgard/quest_guide.hpp"
ACMD_FUNC(questui)
{
	return midgard::quest_guide_ui(fd, sd, message);
}
''')

# @classeui: Guia de Classe (épico 46, classe.hpp).
add_once(custom / 'atcommand_def.inc', 'ACMD_DEF(classeui)', 'ACMD_DEF(classeui), // Midgard: Guia de Classe')
add_once(custom / 'atcommand.inc', 'atcommand_midgard_classeui', '''
/* @classeui -- Guia de Classe. Marker: atcommand_midgard_classeui */
#include "../map/midgard/classe.hpp"
ACMD_FUNC(classeui)
{
	return midgard::classe_ui(fd, sd, message);
}
''')

# @arsui: ponte do Arsenal.
add_once(custom / 'atcommand_def.inc', 'ACMD_DEF(arsui)', 'ACMD_DEF(arsui), // Midgard: Arsenal')
add_once(custom / 'atcommand.inc', 'atcommand_midgard_arsui', '''
/* @arsui -- Arsenal. Marker: atcommand_midgard_arsui */
#include "../map/midgard/arsenal.hpp"
ACMD_FUNC(arsui)
{
	return midgard::arsenal_ui(fd, sd, message);
}
''')

# @albui: ponte do Álbum de Cartas.
add_once(custom / 'atcommand_def.inc', 'ACMD_DEF(albui)', 'ACMD_DEF(albui), // Midgard: Album de Cartas')
add_once(custom / 'atcommand.inc', 'atcommand_midgard_albui', '''
/* @albui -- Album de Cartas. Marker: atcommand_midgard_albui */
#include "../map/midgard/album.hpp"
ACMD_FUNC(albui)
{
	return midgard::album_ui(fd, sd, message);
}
''')

# @guardui: proteções contra a reciclagem automática e o Auto Sell (marca da Kafra e afixos protegidos, #284, #285).
add_once(custom / 'atcommand_def.inc', 'ACMD_DEF(guardui)', 'ACMD_DEF(guardui), // Midgard: protecoes de item')
add_once(custom / 'atcommand.inc', 'atcommand_midgard_guardui', '''
/* @guardui -- protecoes de item. Marker: atcommand_midgard_guardui */
#include "../map/midgard/item_guard.hpp"
ACMD_FUNC(guardui)
{
	return midgard::item_guard_ui(fd, sd, message);
}
''')

# @cdata: travas, painel Organizar e páginas da Kafra guardados pelo client (#279, #280).
add_once(custom / 'atcommand_def.inc', 'ACMD_DEF(cdata)', 'ACMD_DEF(cdata), // Midgard: dados do client')
add_once(custom / 'atcommand.inc', 'atcommand_midgard_cdata', '''
/* @cdata -- dados do client no banco. Marker: atcommand_midgard_cdata */
#include "../map/midgard/client_data.hpp"
ACMD_FUNC(cdata)
{
	return midgard::client_data_ui(fd, sd, message);
}
''')

# @bossui: ponte da Bossnia nativa.
add_once(custom / 'atcommand_def.inc', 'ACMD_DEF(bossui)', 'ACMD_DEF(bossui), // Midgard: Bossnia')
add_once(custom / 'atcommand.inc', 'atcommand_midgard_bossui', '''
/* @bossui -- Bossnia nativa. Marker: atcommand_midgard_bossui */
#include "../map/midgard/bossnia.hpp"
ACMD_FUNC(bossui)
{
	return midgard::bossnia_ui(fd, sd, message);
}
''')

# @treinoui: Campo de Treino (épico 35, treino.hpp).
add_once(custom / 'atcommand_def.inc', 'ACMD_DEF(treinoui)', 'ACMD_DEF(treinoui), // Midgard: Campo de Treino')
add_once(custom / 'atcommand.inc', 'atcommand_midgard_treinoui', '''
/* @treinoui -- Campo de Treino. Marker: atcommand_midgard_treinoui */
#include "../map/midgard/treino.hpp"
ACMD_FUNC(treinoui)
{
	return midgard::treino_ui(fd, sd, message);
}
''')

# @grupo: grupo de personagens da conta, F0 (épico 55, #786; grupo.hpp). Teste técnico da troca ao vivo, só GM.
add_once(custom / 'atcommand_def.inc', 'ACMD_DEF(grupo)', 'ACMD_DEF(grupo), // Midgard: grupo de personagens (F0)')
add_once(custom / 'atcommand.inc', 'Marker: atcommand_midgard_grupo */', '''
/* @grupo -- grupo de personagens da conta, F0 (#786). Marker: atcommand_midgard_grupo */
#include "../map/midgard/grupo.hpp"
ACMD_FUNC(grupo)
{
	return midgard::grupo_cmd(fd, sd, message);
}
''')
# @grupoui: widget de troca do grupo (#799), pela ponte por pacote.
add_once(custom / 'atcommand_def.inc', 'ACMD_DEF(grupoui)', 'ACMD_DEF(grupoui), // Midgard: widget do grupo de personagens')
add_once(custom / 'atcommand.inc', 'atcommand_midgard_grupoui', '''
/* @grupoui -- widget de troca do grupo (#799). Marker: atcommand_midgard_grupoui */
ACMD_FUNC(grupoui)
{
	return midgard::grupo_ui(fd, sd, message);
}
''')
# cartaprotegida(<c1>,<c2>,<c3>,<c4>): 1 = a conta protege item com carta e alguma dessas é carta (#1282). Para NPC que tira o item
# do jogador (Mercado, Descartes, Oficina, extração da ARPG); quem chama já sabe que o item é equipamento.
add_once(custom / 'script_def.inc', 'BUILDIN_DEF(cartaprotegida', 'BUILDIN_DEF(cartaprotegida, "iiii"), // Midgard: carta equipada (#1282)')
add_once(custom / 'script.inc', 'BUILDIN_FUNC(cartaprotegida)', '''
/* cartaprotegida(<c1>,<c2>,<c3>,<c4>) -> 1 = não pode sair do jogador. Marker: BUILDIN_FUNC(cartaprotegida) */
#include "../map/midgard/item_guard.hpp"
BUILDIN_FUNC(cartaprotegida)
{
	map_session_data* sd;
	if (!script_rid2sd(sd)) {
		script_pushint(st, 0);
		return SCRIPT_CMD_SUCCESS;
	}
	t_itemid card[MAX_SLOTS] = {};
	for (int32 i = 0; i < MAX_SLOTS; ++i)
		card[i] = static_cast<t_itemid>(script_getnum(st, 2 + i));
	script_pushint(st, midgard::has_card(card) && midgard::card_guard_on(sd) ? 1 : 0);
	return SCRIPT_CMD_SUCCESS;
}
''')
# afixoregra(<item>, <id1>, <id2>, <id3>, <id4>, <id5>): 0 = o item pode ter esses afixos, 1 = costume ou shadow, 2 = repetido (épico 84).
# O setitemidx recusa sozinho; isto é para o NPC dizer o motivo antes de cobrar.
add_once(custom / 'script_def.inc', 'BUILDIN_DEF(afixoregra', 'BUILDIN_DEF(afixoregra, "iiiiii"), // Midgard: regra dos afixos (#1350)')
add_once(custom / 'script.inc', 'BUILDIN_FUNC(afixoregra)', '''
/* afixoregra(<item>,<id1>,<id2>,<id3>,<id4>,<id5>) -> 0 pode, 1 costume ou shadow, 2 repetido. Marker: BUILDIN_FUNC(afixoregra) */
#include "../map/midgard/affix_rule.hpp"
BUILDIN_FUNC(afixoregra)
{
	const std::shared_ptr<item_data> d = item_db.find(static_cast<t_itemid>(script_getnum(st, 2)));
	s_item_randomoption opt[MAX_ITEM_RDM_OPT] = {};
	for (int32 i = 0; i < MAX_ITEM_RDM_OPT; ++i)
		opt[i].id = static_cast<int16>(script_getnum(st, 3 + i));
	script_pushint(st, d != nullptr ? midgard::affix_rule(*d, opt) : 0);
	return SCRIPT_CMD_SUCCESS;
}
''')
# contaprincipal({<account_id>}): conta principal (contas ligadas do grupo, #797). Para NPC que guarda dado por conta
# (Mercado: saldo, anúncios, ordens). Sem argumento, a do jogador ligado ao script. getcharid(3) continua a conta de login
# (é com ela que attachrid/isloggedin acham o personagem).
add_once(custom / 'script_def.inc', 'BUILDIN_DEF(contaprincipal', 'BUILDIN_DEF(contaprincipal, "?"), // Midgard: grupo, conta principal (#797)')
add_once(custom / 'script.inc', 'buildin_midgard_contaprincipal', '''
/*==========================================
 * contaprincipal({<account_id>}) -- conta principal das contas ligadas do grupo. Marker: buildin_midgard_contaprincipal
 *------------------------------------------*/
#include "../map/midgard/grupo.hpp"
BUILDIN_FUNC(contaprincipal)
{
	if (script_hasdata(st, 2)) {
		script_pushint(st, static_cast<int32>(midgard::conta_principal(static_cast<uint32>(script_getnum(st, 2)))));
		return SCRIPT_CMD_SUCCESS;
	}
	map_session_data* sd;
	if (!script_rid2sd(sd)) {
		script_pushint(st, 0);
		return SCRIPT_CMD_SUCCESS;
	}
	script_pushint(st, static_cast<int32>(midgard::conta_de(*sd)));
	return SCRIPT_CMD_SUCCESS;
}
''')
# Épico 56 (#830), Caçadas do grupo: o NPC fala com as caçadas de um membro sem trocar de personagem.
# grupochar(<char_id>): a conta (para attachrid) do personagem se ele está no mundo e no mesmo grupo de quem roda o script
# (ou é ele mesmo); 0 senão. grupodono(): o nome de quem tem a conexão do grupo do personagem ligado ao script, se não é ele
# mesmo; "" sem grupo ou quando é ele (para mandar o aviso do membro a quem está jogando).
add_once(custom / 'script_def.inc', 'BUILDIN_DEF(grupochar', 'BUILDIN_DEF(grupochar, "i"), // Midgard: Caçadas do grupo (#830)')
add_once(custom / 'script_def.inc', 'BUILDIN_DEF(grupodono', 'BUILDIN_DEF(grupodono, ""), // Midgard: Caçadas do grupo (#830)')
add_once(custom / 'script.inc', 'buildin_midgard_grupochar', '''
/*==========================================
 * grupochar(<char_id>) / grupodono() -- Caçadas do grupo (#830). Marker: buildin_midgard_grupochar
 *------------------------------------------*/
BUILDIN_FUNC(grupochar)
{
	map_session_data* sd;
	map_session_data* alvo = map_charid2sd(script_getnum(st, 2));
	if (!script_rid2sd(sd) || alvo == nullptr || !alvo->state.active) {
		script_pushint(st, 0);
		return SCRIPT_CMD_SUCCESS;
	}
	script_pushint(st, alvo == sd || midgard::grupo_mesmo(*sd, *alvo) ? static_cast<int32>(alvo->status.account_id) : 0);
	return SCRIPT_CMD_SUCCESS;
}
BUILDIN_FUNC(grupodono)
{
	map_session_data* sd;
	map_session_data* dono = script_rid2sd(sd) ? midgard::grupo_conexao_de(*sd) : nullptr;
	script_pushstrcopy(st, dono != nullptr && dono != sd ? dono->status.name : "");
	return SCRIPT_CMD_SUCCESS;
}
''')
# mod_store (#797): o escopo "conta" de um personagem em conta ligada é o da conta principal (docs compartilhados na memória).
mod_store_cpp = server / 'src/map/mod_store.cpp'
text = mod_store_cpp.read_text(encoding='utf-8')
for marker, anchor, block in [
    ('#include "midgard/grupo.hpp"', '#include "mod_store.hpp"\n', '#include "mod_store.hpp"\n#include "midgard/grupo.hpp" // Midgard: conta principal\n'),
    ('void midgard_flush()', 'void final() {\n\tif (ready)\n\t\tsave_all();\n',
     '/// Midgard (#940): grava o pendente antes de o editor contar as cópias de um item.\nvoid midgard_flush() {\n\tif (ready)\n\t\tsave_all();\n}\n\n'
     'void final() {\n\tif (ready)\n\t\tsave_all();\n'),
    ('midgard::conta_de(*sd); // Midgard',
     '\tout.owner = scope == SCOPE_CHAR ? sd->status.char_id : sd->status.account_id;\n',
     '\tout.owner = scope == SCOPE_CHAR ? sd->status.char_id : midgard::conta_de(*sd); // Midgard: contas ligadas na principal (#797)\n'),
    ('key.owner == midgard::conta_de(sd)',
     '\t\t\t|| (key.scope == SCOPE_ACCOUNT && key.owner == sd.status.account_id);\n',
     '\t\t\t|| (key.scope == SCOPE_ACCOUNT && key.owner == midgard::conta_de(sd)); // Midgard: salva e solta; quem ficou relê do banco\n'),
]:
    if marker in text:
        continue
    if text.count(anchor) != 1:
        sys.exit(f'mod_store.cpp: âncora não encontrada ou repetida: {anchor!r}')
    text = text.replace(anchor, block, 1)
mod_store_cpp.write_text(text, encoding='utf-8', newline='\n')
# Personagem do grupo carregado sem client (caminho do autotrade): entra ao lado de quem pediu e não liga o timer de loja.
intif_cpp = server / 'src/map/intif.cpp'
text = intif_cpp.read_text(encoding='utf-8')
for marker, anchor, block in [
    ('#include "midgard/grupo.hpp"', '#include "intif.hpp"\n', '#include "intif.hpp"\n#include "midgard/grupo.hpp" // Midgard\n'),
    ('midgard::grupo_loaded(',
     '\t\t\tif (sd->state.autotrade) {\n\t\t\t\tclif_parse_LoadEndAck(sd->fd, sd);\n'
     '\t\t\t\tsd->autotrade_tid = add_timer(gettick() + battle_config.feature_autotrade_open_delay, pc_autotrade_timer, sd->id, 0);\n',
     '\t\t\tif (sd->state.autotrade) {\n\t\t\t\tclif_parse_LoadEndAck(sd->fd, sd);\n'
     '\t\t\t\tif (!midgard::grupo_loaded(*sd)) // Midgard: membro do grupo (#786) nao e loja do autotrade\n'
     '\t\t\t\tsd->autotrade_tid = add_timer(gettick() + battle_config.feature_autotrade_open_delay, pc_autotrade_timer, sd->id, 0);\n'),
    # #1623: o carrinho pode chegar antes da mochila, e é com ela que se monta a aparência: aparecia como Novice
    ('midgard::grupo_espera(',
     '\t\t\tif (sd->state.autotrade) {\n\t\t\t\tclif_parse_LoadEndAck(sd->fd, sd);\n\t\t\t\tif (!midgard::grupo_loaded(',
     '\t\t\tif (sd->state.autotrade) {\n\t\t\t\tif (!midgard::grupo_espera(*sd)) // Midgard: so aparece com tudo carregado (#1623)\n'
     '\t\t\t\tclif_parse_LoadEndAck(sd->fd, sd);\n\t\t\t\tif (!midgard::grupo_loaded('),
]:
    if marker in text:
        continue
    if text.count(anchor) != 1:
        sys.exit(f'intif.cpp: âncora não encontrada ou repetida: {anchor!r}')
    text = text.replace(anchor, block, 1)
intif_cpp.write_text(text, encoding='utf-8', newline='\n')
# Depois de uma troca, o LoadEndAck do novo personagem recebe o resto da ficha (HP, SP, zeny, velocidade, buffs; #786).
text = (server / 'src/map/clif.cpp').read_text(encoding='utf-8')
for marker, anchor, block in [
    ('#include "midgard/grupo.hpp"', '#include "midgard/atlas.hpp" // Midgard\n',
     '#include "midgard/atlas.hpp" // Midgard\n#include "midgard/grupo.hpp" // Midgard: grupo de personagens\n'),
    ('midgard::grupo_map_loaded(', '\tmidgard::atlas_map_loaded(*sd); // Midgard: recentes do Atlas\n',
     '\tmidgard::atlas_map_loaded(*sd); // Midgard: recentes do Atlas\n\tmidgard::grupo_map_loaded(*sd); // Midgard: ficha completa depois da troca (#786)\n'),
    ('#include "midgard/mesa.hpp"', '#include "midgard/grupo.hpp" // Midgard: grupo de personagens\n',
     '#include "midgard/grupo.hpp" // Midgard: grupo de personagens\n#include "midgard/mesa.hpp" // Midgard\n'),
    ('midgard::mesa_map_loaded(', '\tmidgard::grupo_map_loaded(*sd); // Midgard: ficha completa depois da troca (#786)\n',
     '\tmidgard::grupo_map_loaded(*sd); // Midgard: ficha completa depois da troca (#786)\n\tmidgard::mesa_map_loaded(*sd); // Midgard: espaços de buff (#1252)\n'),
    # Camadas do Armário (#1295): quem passa a ver o personagem recebe a pilha, depois do pacote que o cria no client.
    ('#include "midgard/armario.hpp"', '#include "midgard/mesa.hpp" // Midgard\n',
     '#include "midgard/mesa.hpp" // Midgard\n#include "midgard/armario.hpp" // Midgard\n'),
    ('midgard::armario_spawn(', '\tclif_hat_effects( *bl, AREA, *bl );\n',
     '\tclif_hat_effects( *bl, AREA, *bl );\n\tmidgard::armario_spawn(*bl); // Midgard: camadas do Armário (#1295)\n'),
    ('midgard::armario_unit(', '\tclif_hat_effects( *bl, SELF, *sd );\n',
     '\tclif_hat_effects( *bl, SELF, *sd );\n\tmidgard::armario_unit(*sd, *bl); // Midgard: camadas do Armário (#1295)\n'),
    # Efeito e pegada do Armário (#1719): quem passa a ver o personagem recebe a lista já com a escolha dele.
    ('midgard::armario_efeitos(', '\tif( ud->hatEffects.empty() ){\n\t\treturn;\n\t}\n',
     '\tconst std::vector<int16> hatEffects = midgard::armario_efeitos( bl, ud->hatEffects ); // Midgard: Efeito e Pegada do Armário (#1719)\n\n\tif( hatEffects.empty() ){\n\t\treturn;\n\t}\n'),
    ('i < hatEffects.size()', '\tfor( size_t i = 0; i < ud->hatEffects.size(); i++ ){\n\t\tp->effects[i] = ud->hatEffects[i];\n',
     '\tfor( size_t i = 0; i < hatEffects.size(); i++ ){\n\t\tp->effects[i] = hatEffects[i];\n'),
    # Registrar sozinho (#1386): todo item identificado passa por aqui (Auto-ID, lupa e skill).
    ('midgard::armario_identificou(', '\tpacket.packetType = HEADER_ZC_ACK_ITEMIDENTIFY;\n',
     '\tif (!failure)\n\t\tmidgard::armario_identificou(sd, idx); // Midgard: Armário registra sozinho (#1386)\n\n\tpacket.packetType = HEADER_ZC_ACK_ITEMIDENTIFY;\n'),
]:
    if marker in text:
        continue
    if text.count(anchor) != 1:
        sys.exit(f'clif.cpp: âncora não encontrada ou repetida: {anchor!r}')
    text = text.replace(anchor, block, 1)
(server / 'src/map/clif.cpp').write_text(text, encoding='utf-8', newline='\n')
# Kafra do grupo (#796): com outro personagem da mesma conta principal online, abrir lê do banco antes (a cópia da memória
# pode estar velha: duplicou item no teste de 2026-12-17) e abre quando a cópia chega.
text = intif_cpp.read_text(encoding='utf-8')
anchor = '\t\t\t\tpc_check_available_item(sd, ITMCHK_STORAGE);\n\t\t\t}\n\t\t\tbreak;\n'
if 'midgard::grupo_kafra_chegou(' not in text:
    if text.count(anchor) != 1:
        sys.exit(f'intif.cpp: âncora não encontrada ou repetida: {anchor!r}')
    text = text.replace(anchor, '\t\t\t\tpc_check_available_item(sd, ITMCHK_STORAGE);\n\t\t\t\tmidgard::grupo_kafra_chegou(*sd); // Midgard: Kafra do grupo lida do banco (#796)\n\t\t\t}\n\t\t\tbreak;\n', 1)
intif_cpp.write_text(text, encoding='utf-8', newline='\n')
storage_cpp = server / 'src/map/storage.cpp'
text = storage_cpp.read_text(encoding='utf-8')
for marker, anchor, block in [
    ('#include "midgard/grupo.hpp"', '#include "storage.hpp"\n', '#include "storage.hpp"\n#include "midgard/grupo.hpp" // Midgard\n'),
    ('midgard::grupo_kafra_abrir(', '\tsd->state.storage_flag = 1;\n\tstorage_sortitem(sd->storage.u.items_storage',
     '\tif (midgard::grupo_kafra_abrir(*sd)) // Midgard: grupo, lê a Kafra do banco e abre quando chegar (#796)\n\t\treturn 0;\n\n'
     '\tsd->state.storage_flag = 1;\n\tstorage_sortitem(sd->storage.u.items_storage'),
    ('midgard::grupo_kafra_compartilhada(', '\tif (sd->premiumStorage.stor_id != num)\n\t\treturn intif_storage_request(sd, TABLE_STORAGE, num, mode);\n',
     '\tif (sd->premiumStorage.stor_id != num\n'
     '\t\t|| (!sd->premiumStorage.dirty && midgard::grupo_kafra_compartilhada(*sd))) // Midgard: grupo, página sempre do banco (#796)\n'
     '\t\treturn intif_storage_request(sd, TABLE_STORAGE, num, mode);\n'),
]:
    if marker in text:
        continue
    if text.count(anchor) != 1:
        sys.exit(f'storage.cpp: âncora não encontrada ou repetida: {anchor!r}')
    text = text.replace(anchor, block, 1)
storage_cpp.write_text(text, encoding='utf-8', newline='\n')
# Quem tem a conexão sai do jogo: os membros sem client do grupo saem junto (#786).
text = map_cpp.read_text(encoding='utf-8')
for marker, anchor, block in [
    ('#include "midgard/grupo.hpp"', '#include "midgard/midgard.hpp" // Midgard\n',
     '#include "midgard/midgard.hpp" // Midgard\n#include "midgard/grupo.hpp" // Midgard: grupo de personagens\n'),
    ('midgard::grupo_on_quit(', '\t\tpopulation_engine_on_owner_quit(sd);\n',
     '\t\tpopulation_engine_on_owner_quit(sd);\n\tmidgard::grupo_on_quit(*sd); // Midgard: grupo de personagens (#786)\n'),
]:
    if marker in text:
        continue
    if text.count(anchor) != 1:
        sys.exit(f'map.cpp: âncora não encontrada ou repetida: {anchor!r}')
    text = text.replace(anchor, block, 1)
map_cpp.write_text(text, encoding='utf-8', newline='\n')

# @skillui: janela de habilidades nova e builds salvas (épico 43, skill_builds.hpp).
add_once(custom / 'atcommand_def.inc', 'ACMD_DEF(skillui)', 'ACMD_DEF(skillui), // Midgard: builds de habilidade')
add_once(custom / 'atcommand.inc', 'atcommand_midgard_skillui', '''
/* @skillui -- builds de habilidade e respec parcial. Marker: atcommand_midgard_skillui */
#include "../map/midgard/skill_builds.hpp"
ACMD_FUNC(skillui)
{
	return midgard::skill_builds_ui(fd, sd, message);
}
''')

# @dpsui: Medidor de DPS (épico 36, dpsmeter.hpp).
add_once(custom / 'atcommand_def.inc', 'ACMD_DEF(dpsui)', 'ACMD_DEF(dpsui), // Midgard: Medidor de DPS')
add_once(custom / 'atcommand.inc', 'atcommand_midgard_dpsui', '''
/* @dpsui -- Medidor de DPS. Marker: atcommand_midgard_dpsui */
#include "../map/midgard/dpsmeter.hpp"
ACMD_FUNC(dpsui)
{
	return midgard::dps_ui(fd, sd, message);
}
''')

# @lootui: Contador de Loot (épico 51, loot.hpp).
add_once(custom / 'atcommand_def.inc', 'ACMD_DEF(lootui)', 'ACMD_DEF(lootui), // Midgard: Contador de Loot')
add_once(custom / 'atcommand.inc', 'atcommand_midgard_lootui', '''
/* @lootui -- Contador de Loot. Marker: atcommand_midgard_lootui */
#include "../map/midgard/loot.hpp"
ACMD_FUNC(lootui)
{
	return midgard::loot_ui(fd, sd, message);
}
''')

# @lootfui: Filtro de Loot (épico 48, lootfiltro.hpp).
add_once(custom / 'atcommand_def.inc', 'ACMD_DEF(lootfui)', 'ACMD_DEF(lootfui), // Midgard: Filtro de Loot')
add_once(custom / 'atcommand.inc', 'atcommand_midgard_lootfui', '''
/* @lootfui -- Filtro de Loot. Marker: atcommand_midgard_lootfui */
#include "../map/midgard/lootfiltro.hpp"
ACMD_FUNC(lootfui)
{
	return midgard::lootf_ui(fd, sd, message);
}
''')

# @itemedui: editor de itens no jogo (épico 61, #928, itemedit.hpp). Ficha e correções; só GM 99 grava (o servidor confere).
add_once(custom / 'atcommand_def.inc', 'ACMD_DEF(itemedui)', 'ACMD_DEF(itemedui), // Midgard: editor de itens')
add_once(custom / 'atcommand.inc', 'atcommand_midgard_itemedui', '''
/* @itemedui -- editor de itens no jogo. Marker: atcommand_midgard_itemedui */
#include "../map/midgard/itemedit.hpp"
ACMD_FUNC(itemedui)
{
	return midgard::itemedit_ui(fd, sd, message);
}
''')

# @alqui: Alquimia (épico 59, alquimia.hpp).
add_once(custom / 'atcommand_def.inc', 'ACMD_DEF(alqui)', 'ACMD_DEF(alqui), // Midgard: Alquimia')
add_once(custom / 'atcommand.inc', 'atcommand_midgard_alqui', '''
/* @alqui -- Alquimia. Marker: atcommand_midgard_alqui */
#include "../map/midgard/alquimia.hpp"
ACMD_FUNC(alqui)
{
	return midgard::alquimia_ui(fd, sd, message);
}
''')

# @cozui: Cozinha (épico 81, cozinha.hpp).
add_once(custom / 'atcommand_def.inc', 'ACMD_DEF(cozui)', 'ACMD_DEF(cozui), // Midgard: Cozinha')
add_once(custom / 'atcommand.inc', 'atcommand_midgard_cozui', '''
/* @cozui -- Cozinha. Marker: atcommand_midgard_cozui */
#include "../map/midgard/cozinha.hpp"
ACMD_FUNC(cozui)
{
	return midgard::cozinha_ui(fd, sd, message);
}
''')
# @ferui: Ferreiro (épico 88, ferreiro.hpp).
add_once(custom / 'atcommand_def.inc', 'ACMD_DEF(ferui)', 'ACMD_DEF(ferui), // Midgard: Ferreiro')
add_once(custom / 'atcommand.inc', 'atcommand_midgard_ferui', '''
/* @ferui -- Ferreiro. Marker: atcommand_midgard_ferui */
#include "../map/midgard/ferreiro.hpp"
ACMD_FUNC(ferui)
{
	return midgard::ferreiro_ui(fd, sd, message);
}
''')
# @tecui: Tecelão (épico 91, tecelao.hpp).
add_once(custom / 'atcommand_def.inc', 'ACMD_DEF(tecui)', 'ACMD_DEF(tecui), // Midgard: Tecelão')
add_once(custom / 'atcommand.inc', 'atcommand_midgard_tecui', '''
/* @tecui -- Tecelão. Marker: atcommand_midgard_tecui */
#include "../map/midgard/tecelao.hpp"
ACMD_FUNC(tecui)
{
	return midgard::tecelao_ui(fd, sd, message);
}
''')
# @encui: Encantador (#1826, encantador.hpp).
add_once(custom / 'atcommand_def.inc', 'ACMD_DEF(encui)', 'ACMD_DEF(encui), // Midgard: Encantador')
add_once(custom / 'atcommand.inc', 'atcommand_midgard_encui', '''
/* @encui -- Encantador. Marker: atcommand_midgard_encui */
#include "../map/midgard/encantador.hpp"
ACMD_FUNC(encui)
{
	return midgard::encantador_ui(fd, sd, message);
}
''')
# @armui: Armário de visuais (épico 69, armario.hpp).
add_once(custom / 'atcommand_def.inc', 'ACMD_DEF(armui)', 'ACMD_DEF(armui), // Midgard: Armário de visuais')
add_once(custom / 'atcommand.inc', 'atcommand_midgard_armui', '''
/* @armui -- Armário de visuais. Marker: atcommand_midgard_armui */
#include "../map/midgard/armario.hpp"
ACMD_FUNC(armui)
{
	return midgard::armario_ui(fd, sd, message);
}
''')
# @bancoui: Banco de itens (épico 82, banco.hpp).
add_once(custom / 'atcommand_def.inc', 'ACMD_DEF(bancoui)', 'ACMD_DEF(bancoui), // Midgard: Banco de itens')
add_once(custom / 'atcommand.inc', 'atcommand_midgard_bancoui', '''
/* @bancoui -- Banco de itens. Marker: atcommand_midgard_bancoui */
#include "../map/midgard/banco.hpp"
ACMD_FUNC(bancoui)
{
	return midgard::banco_ui(fd, sd, message);
}
''')
# @tudoui: Tudo que eu tenho (épico 97, tudo.hpp).
add_once(custom / 'atcommand_def.inc', 'ACMD_DEF(tudoui)', 'ACMD_DEF(tudoui), // Midgard: Tudo que eu tenho')
add_once(custom / 'atcommand.inc', 'atcommand_midgard_tudoui', '''
/* @tudoui -- Tudo que eu tenho. Marker: atcommand_midgard_tudoui */
#include "../map/midgard/tudo.hpp"
ACMD_FUNC(tudoui)
{
	return midgard::tudo_ui(fd, sd, message);
}
''')
# @viagui: Viagem (épico 102, viagem.hpp).
add_once(custom / 'atcommand_def.inc', 'ACMD_DEF(viagui)', 'ACMD_DEF(viagui), // Midgard: Viagem')
add_once(custom / 'atcommand.inc', 'atcommand_midgard_viagui', '''
/* @viagui -- Viagem. Marker: atcommand_midgard_viagui */
#include "../map/midgard/viagem.hpp"
ACMD_FUNC(viagui)
{
	return midgard::viagem_ui(fd, sd, message);
}
''')
# @dungui: Dungeons (épico 86, dungeon.hpp).
add_once(custom / 'atcommand_def.inc', 'ACMD_DEF(dungui)', 'ACMD_DEF(dungui), // Midgard: Dungeons')
add_once(custom / 'atcommand.inc', 'atcommand_midgard_dungui', '''
/* @dungui -- Dungeons. Marker: atcommand_midgard_dungui */
#include "../map/midgard/dungeon.hpp"
ACMD_FUNC(dungui)
{
	return midgard::dungeon_ui(fd, sd, message);
}
''')
# mesa: espaços de buff das comidas e poções (#1252, #1342, mesa.hpp). No script do item: mesa <espaço>,<segundos>,"{ <bônus> }"{,<grupo>};
add_once(custom / 'script_def.inc', 'BUILDIN_DEF(mesa', 'BUILDIN_DEF(mesa, "iis?"), // Midgard: espaços de buff da Cozinha (#1252)')
add_once(custom / 'script.inc', 'BUILDIN_FUNC(mesa)', '''
/* mesa <espaço 1 a 4>,<segundos>,"{ <bônus> }"{,<1 = todo o grupo no mapa>} -- Marker: BUILDIN_FUNC(mesa) */
#include "../map/midgard/mesa.hpp"
BUILDIN_FUNC(mesa)
{
	map_session_data* sd;
	if (!script_rid2sd(sd))
		return SCRIPT_CMD_FAILURE;
	const bool ok = midgard::mesa_use(sd, script_getnum(st, 2), script_getnum(st, 3), script_getstr(st, 4), script_hasdata(st, 5) && script_getnum(st, 5) != 0);
	return ok ? SCRIPT_CMD_SUCCESS : SCRIPT_CMD_FAILURE;
}
''')
# efeito: o que as comidas fazem e o rAthena não tem (#1401, efeitos.hpp). Só dentro de script de bônus: efeito "<nome>",<valor>{,<valor 2>};
add_once(custom / 'script_def.inc', 'BUILDIN_DEF(efeito', 'BUILDIN_DEF(efeito, "si?"), // Midgard: efeitos próprios de item (#1401)')
add_once(custom / 'script.inc', 'BUILDIN_FUNC(efeito)', '''
/* efeito "abate|andar|caixas|mvp|fatal",<valor>{,<% do HP, no fatal>} -- Marker: BUILDIN_FUNC(efeito) */
#include "../map/midgard/efeitos.hpp"
BUILDIN_FUNC(efeito)
{
	map_session_data* sd;
	if (!script_rid2sd(sd))
		return SCRIPT_CMD_FAILURE;
	return midgard::efeito_soma(*sd, script_getstr(st, 2), script_getnum(st, 3), script_hasdata(st, 4) ? script_getnum(st, 4) : 0) ? SCRIPT_CMD_SUCCESS : SCRIPT_CMD_FAILURE;
}
''')
# dropautoloot: drop criado por script no abate entra na mochila pelas regras do drop normal (#1670, loot.hpp).
add_once(custom / 'script_def.inc', 'BUILDIN_DEF(dropautoloot', 'BUILDIN_DEF(dropautoloot, "ii"), // Midgard: drop de script com autoloot (#1670)')
add_once(custom / 'script.inc', 'BUILDIN_FUNC(dropautoloot)', '''
/* dropautoloot(<item>,<chance em 0,01%>) -> 1 = entrou na mochila ou o Filtro de Loot tirou; 0 = ponha no chão. Marker: BUILDIN_FUNC(dropautoloot) */
#include "../map/midgard/loot.hpp"
BUILDIN_FUNC(dropautoloot)
{
	map_session_data* sd;
	if (!script_rid2sd(sd))
		return SCRIPT_CMD_FAILURE;
	script_pushint(st, midgard::loot_autoloot(sd, script_getnum(st, 2), script_getnum(st, 3)) ? 1 : 0);
	return SCRIPT_CMD_SUCCESS;
}
''')
# Os efeitos da mesa chegam do char-server depois do login: avisa o client (#1252).
chrif = server / 'src/map/chrif.cpp'
text = chrif.read_text(encoding='utf-8')
if 'midgard::mesa_map_loaded(' not in text:
    old = "		if (sd->bonus_script.head)\n			status_calc_pc(sd,SCO_NONE);\n"
    if text.count(old) != 1:
        raise SystemExit('apply-midgard: chrif_bsdata_received mudou, refaça o aviso da mesa (#1252)')
    text = text.replace(old, old + "		midgard::mesa_map_loaded(*sd); // Midgard: mesa (#1252)\n")
    first = '#include "autocaca/autocaca.hpp"' if '#include "autocaca/autocaca.hpp"' in text else '#include "battle.hpp"'
    if text.count(first) != 1:
        raise SystemExit('apply-midgard: includes do chrif.cpp mudaram (#1252)')
    chrif.write_text(text.replace(first, first + '\n#include "midgard/mesa.hpp" // Midgard'), encoding='utf-8', newline='\n')

# Limite de nível da EXP dividida (#1737): o char-server começa com o do inter_athena.conf; o nosso vai a cada conexão, antes de tudo.
text = chrif.read_text(encoding='utf-8')
if 'midgard::grupo_exp_limite(' not in text:
    old = '\tShowStatus("Map Server is now online.\\n");\n\n\tchrif_state = 2;\n'
    if text.count(old) != 1:
        raise SystemExit('apply-midgard: chrif_on_ready mudou, refaça o limite da EXP dividida (#1737)')
    text = text.replace(old, old + '\tmidgard::grupo_exp_limite(true); // Midgard: limite de nível da EXP dividida (#1737)\n')
    first = '#include "midgard/mesa.hpp" // Midgard\n'
    if text.count(first) != 1:
        raise SystemExit('apply-midgard: includes do chrif.cpp mudaram (#1737)')
    chrif.write_text(text.replace(first, '#include "midgard/grupo.hpp" // Midgard\n' + first), encoding='utf-8', newline='\n')

# Party do grupo (#1741): a troca de líder muda a conta de login do personagem, e a party guardada no map-server tem a antiga. Vale o char_id.
party = server / 'src/map/party.cpp'
text = party.read_text(encoding='utf-8')
if 'Midgard: conta nova (#1741)' not in text:
    old = "\tARR_FIND( 0, MAX_PARTY, i, p->party.member[i].account_id == sd.status.account_id && p->party.member[i].char_id == sd.status.char_id );\n\n\tif (i < MAX_PARTY) {\n"
    if text.count(old) != 1:
        raise SystemExit('apply-midgard: party_member_joined mudou, refaça a conta nova do membro (#1741)')
    text = text.replace(old, old.replace("\tif (i < MAX_PARTY) {\n", """\tif (i == MAX_PARTY) { // Midgard: conta nova (#1741)
\t\tARR_FIND( 0, MAX_PARTY, i, p->party.member[i].account_id != 0 && p->party.member[i].char_id == sd.status.char_id );
\t\tif (i < MAX_PARTY)
\t\t\tp->party.member[i].account_id = sd.status.account_id;
\t}

\tif (i < MAX_PARTY) {
"""))
    party.write_text(text, encoding='utf-8', newline='\n')

# Membro do grupo com a mochila cheia (#1739): o loot dele vai para quem do grupo está mais leve. Na divisão de itens da party, ele fica de fora.
text = party.read_text(encoding='utf-8')
if 'midgard::grupo_loot_livre(' not in text:
    trocas = (
        ("sd->m != psd->m || pc_isdead(psd) ||", "sd->m != psd->m || pc_isdead(psd) || midgard::grupo_cheio(psd) ||"),
        ("psd[count]->m != sd->m || pc_isdead(psd[count]) ||", "psd[count]->m != sd->m || pc_isdead(psd[count]) || midgard::grupo_cheio(psd[count]) ||"),
        ("\t\ttarget = sd; //Give it to the char that picked it up\n\n\t\tif ((i = pc_additem(sd,item,",
         "\t\ttarget = midgard::grupo_loot_livre(sd, *item); //Give it to the char that picked it up (Midgard: ou a quem tem espaço, #1739)\n"
         "\t\tif (target == nullptr)\n\t\t\treturn ADDITEM_OVERWEIGHT;\n\n\t\tif ((i = pc_additem(target,item,"),
        ('#include "party.hpp"\n', '#include "party.hpp"\n#include "midgard/grupo.hpp" // Midgard\n'),
    )
    for old, new in trocas:
        if text.count(old) != 1:
            raise SystemExit(f'apply-midgard: party_share_loot mudou, refaça o loot de quem está cheio (#1739): {old!r}')
        text = text.replace(old, new)
    party.write_text(text, encoding='utf-8', newline='\n')

# @mobedui: Editor de monstros (épico 66, #1046, mobedit.hpp). Só GM 99.
add_once(custom / 'atcommand_def.inc', 'ACMD_DEF(mobedui)', 'ACMD_DEF(mobedui), // Midgard: editor de monstros')
add_once(custom / 'atcommand.inc', 'atcommand_midgard_mobedui', '''
/* @mobedui -- editor de monstros no jogo. Marker: atcommand_midgard_mobedui */
#include "../map/midgard/mobedit.hpp"
ACMD_FUNC(mobedui)
{
	return midgard::mobedit_ui(fd, sd, message);
}
''')

# @mapmobui: Monstros do mapa (épico 67, #1055, mapmobs.hpp). Só GM 99.
add_once(custom / 'atcommand_def.inc', 'ACMD_DEF(mapmobui)', 'ACMD_DEF(mapmobui), // Midgard: monstros do mapa')
add_once(custom / 'atcommand.inc', 'atcommand_midgard_mapmobui', '''
/* @mapmobui -- monstros do mapa. Marker: atcommand_midgard_mapmobui */
#include "../map/midgard/mapmobs.hpp"
ACMD_FUNC(mapmobui)
{
	return midgard::mapmobs_ui(fd, sd, message);
}
''')

# @npcedui: Editor de NPCs (épico 80, #1204, npcedit.hpp). Só GM 99.
add_once(custom / 'atcommand_def.inc', 'ACMD_DEF(npcedui)', 'ACMD_DEF(npcedui), // Midgard: editor de NPCs')
add_once(custom / 'atcommand.inc', 'atcommand_midgard_npcedui', '''
/* @npcedui -- editor de NPCs. Marker: atcommand_midgard_npcedui */
#include "../map/midgard/npcedit.hpp"
ACMD_FUNC(npcedui)
{
	return midgard::npcedit_ui(fd, sd, message);
}
''')
# npc_parse_script é interno do npc.cpp: o módulo entra por aqui.
add_once(server / 'src/map/npc.cpp', 'npc_midgard_parse(', '''
// Midgard: NPC criado com o jogo aberto (#1204, midgard/npcedit.cpp). `text` é a linha do NPC inteira, com o script.
const char* npc_midgard_parse(char* w1, char* w2, char* w3, char* w4, const char* text) {
	return npc_parse_script(w1, w2, w3, w4, text, text, "midgard/npcedit");
}
''')
add_once(server / 'src/map/npc.cpp', 'npc_midgard_shop(', '''
// Midgard: a loja escondida de um NPC do editor (#1211), aberta por callshop.
const char* npc_midgard_shop(char* w1, char* w2, char* w3, char* w4, const char* text) {
	return npc_parse_shop(w1, w2, w3, w4, text, text, "midgard/npcedit");
}
''')
# Sem isto, o NPC com cara de personagem some e volta a cada fim de trecho (o rAthena o recria como NPC; aqui ele já anda como NPC, #1237).
unit = server / 'src/map/unit.cpp'
text = unit.read_text(encoding='utf-8')
if 'npc-pc-walk' not in text:
    old = "		if( bl->type == BL_NPC && pcdb_checkid( status_get_viewdata( bl )->look[LOOK_BASE] ) ){"
    if text.count(old) != 1:
        raise SystemExit('apply-midgard: unit_walktoxy_timer mudou, refaça o ajuste do NPC com cara de personagem que anda (#1237)')
    unit.write_text(text.replace(old, "		if( false ){ // Midgard: npc-pc-walk (#1237)"), encoding='utf-8', newline='\n')
# Gestos dos NPCs (#1213, midgard/npcvida.hpp). Valem em qualquer script; sem o NPC ser do editor, só a animação aparece.
add_once(custom / 'script_def.inc', 'BUILDIN_DEF(npcpose', 'BUILDIN_DEF(npcpose, "i???"), // Midgard: gesto de NPC (#1213)')
add_once(custom / 'script_def.inc', 'BUILDIN_DEF(npcchamou', 'BUILDIN_DEF(npcchamou, ""), // Midgard: NPC clicado vira e faz o gesto dele (#1213)')
for nome, tipos, para in (('npcse', 's', 'as condições valem para o jogador?'), ('npcmarca', 'i', 'valor de uma marca, 0 sem ela'), ('npcmarcar', 'ii?', 'soma numa marca, ou põe o valor'),
                          ('npcmissao', 'i', 'como anda uma missão'), ('npcfalta', 'i', 'o que falta na missão, em português'), ('npcmissaofaz', 'ii', 'aceita ou entrega'), ('npcondas', 's', 'começa o desafio')):
    add_once(custom / 'script_def.inc', f'BUILDIN_DEF({nome},', f'BUILDIN_DEF({nome}, "{tipos}"), // Midgard: {para} (npcpecas.hpp, épico 94)')
add_once(custom / 'script_def.inc', 'BUILDIN_DEF(npcoficio', 'BUILDIN_DEF(npcoficio, "?"), // Midgard: NPC que atende alquimia, cozinha... (#1437)')
add_once(custom / 'script.inc', 'BUILDIN_FUNC(npcoficio)', '''
/* npcoficio {"<ofício>,<ofício>"} -- quem falou com este NPC pode fabricar enquanto estiver perto dele. Marker: BUILDIN_FUNC(npcoficio) */
#include "../map/midgard/oficio_npc.hpp"
BUILDIN_FUNC(npcoficio)
{
	midgard::oficio_falou(st->oid, map_id2sd(st->rid), script_hasdata(st, 2) ? script_getstr(st, 2) : "");
	return SCRIPT_CMD_SUCCESS;
}
''')
add_once(custom / 'script.inc', 'BUILDIN_FUNC(npcse)', '''
/*
 * Peças da conversa de um NPC do editor (midgard/npcpecas.hpp). Servem em qualquer script. Marker: BUILDIN_FUNC(npcse)
 * npcse("<condições>") 1 se todas valem | npcmarca(<marca>) o valor dela | npcmarcar <marca>,<n>{,1} soma n, ou com o 1 põe n
 * npcmissao(<missão>) 0 pode pegar, 1 em andamento, 2 pronta, 3 já feita | npcfalta(<missão>) texto | npcmissaofaz <missão>,<0 aceita | 1 entrega>
 * npcondas("<marca>~<minutos>~<monstro>~<n>...") começa; npcondas("") 1 se dá para começar
 */
#include "../map/midgard/npcpecas.hpp"
BUILDIN_FUNC(npcse)
{
	map_session_data* sd = map_id2sd(st->rid);
	script_pushint(st, sd != nullptr && midgard::conds_ok(*sd, script_getstr(st, 2), st->oid) ? 1 : 0);
	return SCRIPT_CMD_SUCCESS;
}
BUILDIN_FUNC(npcmarca)
{
	map_session_data* sd = map_id2sd(st->rid);
	script_pushint(st, sd != nullptr ? midgard::mark_get(*sd, script_getnum(st, 2)) : 0);
	return SCRIPT_CMD_SUCCESS;
}
BUILDIN_FUNC(npcmarcar)
{
	map_session_data* sd = map_id2sd(st->rid);
	if (sd != nullptr)
		midgard::mark_set(*sd, script_getnum(st, 2), (script_hasdata(st, 4) && script_getnum(st, 4) != 0 ? 0 : midgard::mark_get(*sd, script_getnum(st, 2))) + script_getnum(st, 3));
	return SCRIPT_CMD_SUCCESS;
}
BUILDIN_FUNC(npcmissao)
{
	map_session_data* sd = map_id2sd(st->rid);
	script_pushint(st, sd != nullptr ? midgard::mission_state(*sd, script_getnum(st, 2)) : 3);
	return SCRIPT_CMD_SUCCESS;
}
BUILDIN_FUNC(npcfalta)
{
	map_session_data* sd = map_id2sd(st->rid);
	script_pushstrcopy(st, sd != nullptr ? midgard::mission_missing(*sd, script_getnum(st, 2)).c_str() : "");
	return SCRIPT_CMD_SUCCESS;
}
BUILDIN_FUNC(npcmissaofaz)
{
	map_session_data* sd = map_id2sd(st->rid);
	if (sd != nullptr)
		midgard::mission_do(*sd, script_getnum(st, 2), script_getnum(st, 3) != 0);
	return SCRIPT_CMD_SUCCESS;
}
BUILDIN_FUNC(npcondas)
{
	map_session_data* sd = map_id2sd(st->rid);
	script_pushint(st, sd != nullptr && midgard::waves_start(*sd, script_getstr(st, 2)) ? 1 : 0);
	return SCRIPT_CMD_SUCCESS;
}
''')
add_once(custom / 'script.inc', 'BUILDIN_FUNC(npcpose)', '''
/*
 * npcpose <animação>{,<segundos>{,<emote>{,"<balão>"}}} -- segundos: 0 uma vez, 99 enquanto conversa; -1 = sem animação ou sem emote.
 * npcchamou -- vira para quem clicou, para de andar e faz o gesto de clicar. Marker: BUILDIN_FUNC(npcpose)
 */
#include "../map/midgard/npcvida.hpp"
BUILDIN_FUNC(npcpose)
{
	midgard::s_gesture g;
	g.pose = cap_value(script_getnum(st, 2), -1, 30);
	if (script_hasdata(st, 3))
		g.secs = cap_value(script_getnum(st, 3), 0, 99);
	if (script_hasdata(st, 4))
		g.emote = cap_value(script_getnum(st, 4), -1, ET_MAX - 1);
	if (script_hasdata(st, 5))
		g.text = script_getstr(st, 5);
	midgard::npcvida_gesture(st->oid, g);
	return SCRIPT_CMD_SUCCESS;
}
BUILDIN_FUNC(npcchamou)
{
	midgard::npcvida_click(st->oid, map_id2sd(st->rid));
	return SCRIPT_CMD_SUCCESS;
}
''')
# Personagem andando como NPC ia no pacote como jogador de verdade: o client o tratava como gente (#1214). O nosso client sabe andar com NPC.
clif = server / 'src/map/clif.cpp'
text = clif.read_text(encoding='utf-8')
if 'npc-pc-walk' not in text:
    old = "		if (pcdb_checkid( status_get_viewdata( bl )->look[LOOK_BASE] ) && walking)\n			return 0x0;"
    if text.count(old) != 1:
        raise SystemExit('apply-midgard: clif_bl_type mudou, refaça o ajuste do NPC com cara de personagem que anda (#1214)')
    clif.write_text(text.replace(old, "		if (pcdb_checkid( status_get_viewdata( bl )->look[LOOK_BASE] )) // Midgard: npc-pc-walk (#1214)\n			return 0x6;"), encoding='utf-8', newline='\n')

# @ponteui: aperto de mão da ponte por pacote (épico 53, #773, ponte.hpp). O pacote 0x0CF0 entra no clif mais abaixo.
add_once(custom / 'atcommand_def.inc', 'ACMD_DEF(ponteui)', 'ACMD_DEF(ponteui), // Midgard: ponte por pacote')
add_once(custom / 'atcommand.inc', 'atcommand_midgard_ponteui', '''
/* @ponteui -- ponte por pacote (aperto de mão). Marker: atcommand_midgard_ponteui */
#include "../map/midgard/ponte.hpp"
ACMD_FUNC(ponteui)
{
	return midgard::ponte_ui(fd, sd, message);
}
''')
# #775: pedido longo da ponte. Fica no custom/atcommand.inc porque ele é incluído dentro do atcommand.cpp e enxerga o
# catálogo (get_atcommandinfo_byname) sem mexer no rAthena. Mesmas checagens do is_atcommand para comando do jogador.
add_once(custom / 'atcommand.inc', 'midgard_ponte_exec', '''
/* Ponte por pacote (#775): comando com o texto inteiro, acima de CHAT_SIZE_MAX. Marker: midgard_ponte_exec */
bool midgard_ponte_exec(const int32 fd, map_session_data* sd, const char* command, const char* params)
{
	if (sd == nullptr || (sd->state.block_action & PCBLOCK_COMMANDS))
		return false;
	if (atcmd_binding_count > 0) {
		struct atcmd_binding_data* binding = get_atcommandbind_byname(command);
		if (binding != nullptr && binding->npc_event[0] && pc_get_group_level(sd) >= binding->level) {
			npc_do_atcmd_event(sd, command, params, binding->npc_event);  // o NPC lê o corpo inteiro com uibody(<req>)
			return true;
		}
	}
	AtCommandInfo* info = get_atcommandinfo_byname(atcommand_alias_db.checkAlias(command + 1));
	if (info == nullptr || info->at_groups[sd->group->index] == 0)
		return false;
	if (pc_isdead(sd) && pc_has_permission(sd, PC_PERM_DISABLE_CMD_DEAD))
		return false;
	info->func(fd, sd, command, params);
	return true;
}
''')
add_once(custom / 'script_def.inc', 'BUILDIN_DEF(uibody', 'BUILDIN_DEF(uibody, "i"), // Midgard: ponte por pacote (#775)')
add_once(custom / 'script.inc', 'BUILDIN_FUNC(uibody)', '''
/*==========================================
 * uibody(<req>) -> corpo inteiro do pedido <req> que veio pela ponte por pacote; "" se veio pelo chat.
 * Use no OnRequest de um bindatcmd quando o pedido passa de 254 bytes (#775). Marker: BUILDIN_FUNC(uibody)
 *------------------------------------------*/
#include "../map/midgard/ponte.hpp"
BUILDIN_FUNC(uibody)
{
	map_session_data* sd = nullptr;
	if (!script_rid2sd(sd)) {
		script_pushconststr(st, "");
		return SCRIPT_CMD_SUCCESS;
	}
	script_pushstrcopy(st, midgard::ponte_body(sd, static_cast<uint32>(script_getnum(st, 2))).c_str());
	return SCRIPT_CMD_SUCCESS;
}
''')

# @atlasui e @ir: Atlas de mapas (épico 22, atlas.hpp).
add_once(custom / 'atcommand_def.inc', 'ACMD_DEF(atlasui)', 'ACMD_DEF(atlasui), // Midgard: Atlas de mapas\nACMD_DEF(ir), // Midgard: teleporte pelo Atlas')
add_once(custom / 'atcommand.inc', 'atcommand_midgard_atlas', '''
/* @atlasui e @ir -- Atlas de mapas. Marker: atcommand_midgard_atlas */
#include "../map/midgard/atlas.hpp"
ACMD_FUNC(atlasui)
{
	return midgard::atlas_ui(fd, sd, message);
}
ACMD_FUNC(ir)
{
	return midgard::atlas_go(fd, sd, message);
}
''')

# @caixa: ponte da Caixa de Itens (#186).
add_once(custom / 'atcommand_def.inc', 'ACMD_DEF(caixa)', 'ACMD_DEF(caixa), // Midgard: Caixa de Itens')
add_once(custom / 'atcommand.inc', 'atcommand_midgard_caixa', '''
/* @caixa -- Caixa de Itens. Marker: atcommand_midgard_caixa */
#include "../map/midgard/caixa.hpp"
ACMD_FUNC(caixa)
{
	return midgard::caixa_ui(fd, sd, message);
}
''')
# caixa_usar: script do item Caixa de Itens (#187, patches/caixa/server/db/item_db.yml).
add_once(custom / 'script_def.inc', 'BUILDIN_DEF(caixa_usar', 'BUILDIN_DEF(caixa_usar, ""), // Midgard: Caixa de Itens')
add_once(custom / 'script.inc', 'buildin_midgard_caixa', '''
/*==========================================
 * caixa_usar -- abre a janela da Caixa de Itens usada agora. Marker: buildin_midgard_caixa
 *------------------------------------------*/
#include "../map/midgard/caixa.hpp"
BUILDIN_FUNC(caixa_usar)
{
	map_session_data* sd;
	if (script_rid2sd(sd))
		midgard::caixa_use(sd);
	return SCRIPT_CMD_SUCCESS;
}
''')

# @caixasui e caixas_abrir: caixas do épico 50 (caixas.hpp).
add_once(custom / 'atcommand_def.inc', 'ACMD_DEF(caixasui)', 'ACMD_DEF(caixasui), // Midgard: Caixas e Loja')
add_once(custom / 'atcommand.inc', 'atcommand_midgard_caixasui', '''
/* @caixasui -- Caixas e Loja (épico 50). Marker: atcommand_midgard_caixasui */
#include "../map/midgard/caixas.hpp"
ACMD_FUNC(caixasui)
{
	return midgard::caixas_ui(fd, sd, message);
}
''')
add_once(custom / 'script_def.inc', 'BUILDIN_DEF(caixas_abrir', 'BUILDIN_DEF(caixas_abrir, "si"), // Midgard: caixas do épico 50')
add_once(custom / 'script_def.inc', 'BUILDIN_DEF(caixas_gacha', 'BUILDIN_DEF(caixas_gacha, ""), // Midgard: Gacha da loja nativa')
add_once(custom / 'script.inc', 'BUILDIN_FUNC(caixas_gacha)', '''
/*==========================================
 * caixas_gacha() -> item à venda sorteado (peso 15000 / preço) ou 0. Marker: BUILDIN_FUNC(caixas_gacha)
 *------------------------------------------*/
#include "../map/midgard/caixas.hpp"
BUILDIN_FUNC(caixas_gacha)
{
	script_pushint(st, midgard::caixas_gacha());
	return SCRIPT_CMD_SUCCESS;
}
''')
add_once(custom / 'script.inc', 'BUILDIN_FUNC(caixas_abrir)', '''
/*==========================================
 * caixas_abrir "<caixa>", <item da caixa> -- sorteia e entrega o item da caixa. Marker: BUILDIN_FUNC(caixas_abrir)
 *------------------------------------------*/
#include "../map/midgard/caixas.hpp"
BUILDIN_FUNC(caixas_abrir)
{
	map_session_data* sd;
	if (script_rid2sd(sd))
		midgard::caixas_abrir(sd, script_getstr(st, 2), script_getnum(st, 3));
	return SCRIPT_CMD_SUCCESS;
}
''')

# Mercado Central (#720): o script do NPC conversa com o motor da economia por um comando só.
add_once(custom / 'script_def.inc', 'BUILDIN_DEF(mercado_api', 'BUILDIN_DEF(mercado_api, "s*"), // Midgard: Mercado Central (#720)')
add_once(custom / 'script.inc', 'BUILDIN_FUNC(mercado_api)', '''
/*==========================================
 * mercado_api("<op>", <args>...) -> texto. Protocolo em midgard/mercado.hpp. Marker: BUILDIN_FUNC(mercado_api)
 *------------------------------------------*/
#include "../map/midgard/mercado.hpp"
BUILDIN_FUNC(mercado_api)
{
	std::vector<std::string> args;
	for (int32 i = 3; script_hasdata(st, i); i++)
		args.emplace_back(script_getstr(st, i));
	script_pushstrcopy(st, midgard::mercado_api(script_getstr(st, 2), args).c_str());
	return SCRIPT_CMD_SUCCESS;
}
''')

# MVPs por abates (#1589): o NPC das Caçadas liga e consulta; @abates é do GM.
add_once(custom / 'script_def.inc', 'BUILDIN_DEF(abates_api', 'BUILDIN_DEF(abates_api, "s?"), // Midgard: MVPs por abates (#1589)')
add_once(custom / 'script.inc', 'BUILDIN_FUNC(abates_api)', '''
/*==========================================
 * abates_api("<op>"{, "<mapa>"}) -> numero. Protocolo em midgard/abates.hpp. Marker: BUILDIN_FUNC(abates_api)
 *------------------------------------------*/
#include "../map/midgard/abates.hpp"
BUILDIN_FUNC(abates_api)
{
	script_pushint64(st, midgard::abates_api(script_getstr(st, 2), script_hasdata(st, 3) ? script_getstr(st, 3) : "", map_id2sd(st->rid)));
	return SCRIPT_CMD_SUCCESS;
}
''')
add_once(custom / 'atcommand_def.inc', 'ACMD_DEF(abatesui)', 'ACMD_DEF(abatesui), // Midgard: MVPs por abates, janela')
add_once(custom / 'atcommand.inc', 'Marker: atcommand_midgard_abatesui */', '''
/* @abatesui -- MVPs por abates nas Cacadas e no widget (#1590, #1594). Marker: atcommand_midgard_abatesui */
#include "../map/midgard/abates.hpp"
ACMD_FUNC(abatesui)
{
	return midgard::abates_ui(fd, sd, message);
}
''')
add_once(custom / 'atcommand_def.inc', 'ACMD_DEF(abates)', 'ACMD_DEF(abates), // Midgard: MVPs por abates')
add_once(custom / 'atcommand.inc', 'Marker: atcommand_midgard_abates */', '''
/* @abates -- MVPs por abates, so GM (#1589). Marker: atcommand_midgard_abates */
#include "../map/midgard/abates.hpp"
ACMD_FUNC(abates)
{
	return midgard::abates_cmd(fd, sd, message);
}
''')

# @legui: ponte do Legado.
add_once(custom / 'atcommand_def.inc', 'ACMD_DEF(legui)', 'ACMD_DEF(legui), // Midgard: Legado')
add_once(custom / 'atcommand.inc', 'atcommand_midgard_legui', '''
/* @legui -- Legado de classes. Marker: atcommand_midgard_legui */
#include "../map/midgard/legacy.hpp"
ACMD_FUNC(legui)
{
	return midgard::legacy_ui(fd, sd, message);
}
''')

# @bestui: ponte do Bestiário.
add_once(custom / 'atcommand_def.inc', 'ACMD_DEF(bestui)', 'ACMD_DEF(bestui), // Midgard: Bestiario')
add_once(custom / 'atcommand.inc', 'atcommand_midgard_bestui', '''
/* @bestui -- Bestiario. Marker: atcommand_midgard_bestui */
#include "../map/midgard/bestiary.hpp"
ACMD_FUNC(bestui)
{
	return midgard::bestiary_ui(fd, sd, message);
}
''')

# Comandos de script para os NPCs nativos do Midgard (npc/native_mods/midgard/).
add_once(custom / 'script_def.inc', 'BUILDIN_DEF(midgard_enabled', '''
// Midgard (núcleo nativo)
BUILDIN_DEF(midgard_enabled, "s"),
BUILDIN_DEF(midgard_config_int, "ss?"),
BUILDIN_DEF(midgard_opid, "s"),
BUILDIN_DEF(midgard_event, "ss?"),
''')
add_once(custom / 'script.inc', 'buildin_midgard_core', '''
/*==========================================
 * Midgard (núcleo nativo). Marker: buildin_midgard_core
 *------------------------------------------*/
#include "../map/midgard/midgard.hpp"

/// midgard_enabled("<módulo>") -> 1 ligado, 0 desligado (ou núcleo fora do ar)
BUILDIN_FUNC(midgard_enabled)
{
	script_pushint(st, midgard::enabled(script_getstr(st, 2)) ? 1 : 0);
	return SCRIPT_CMD_SUCCESS;
}

/// midgard_config_int("<módulo>", "<chave>"{, <padrão>}) -> valor configurado ou o padrão
BUILDIN_FUNC(midgard_config_int)
{
	int64 fallback = script_hasdata(st, 4) ? script_getnum64(st, 4) : 0;
	script_pushint64(st, midgard::config_int(script_getstr(st, 2), script_getstr(st, 3), fallback));
	return SCRIPT_CMD_SUCCESS;
}

/// midgard_opid("<prefixo>") -> id de operação novo e único (usa o personagem anexado, se houver)
BUILDIN_FUNC(midgard_opid)
{
	map_session_data* sd = map_id2sd(st->rid);
	std::string id = midgard::new_operation_id(script_getstr(st, 2), sd ? sd->status.char_id : 0);
	script_pushstrcopy(st, id.c_str());
	return SCRIPT_CMD_SUCCESS;
}

/// midgard_event("<tipo>", "<operation_id>"{, "<payload JSON>"})
/// -> 1 gravado, 0 já existia (mesmo operation_id), -1 erro/inválido/núcleo fora do ar
BUILDIN_FUNC(midgard_event)
{
	midgard::s_event e;
	e.event_type = script_getstr(st, 2);
	e.operation_id = script_getstr(st, 3);
	if (script_hasdata(st, 4))
		e.payload = script_getstr(st, 4);
	e.source = "script";
	midgard::fill_actor(e, map_id2sd(st->rid));
	script_pushint(st, static_cast<int32>(midgard::record_event(std::move(e))));
	return SCRIPT_CMD_SUCCESS;
}
''')

# Identidade de item (M0-14, DEC-04): getinventorylist também devolve o unique_id.
script_cpp = server / 'src/map/script.cpp'
text = script_cpp.read_text(encoding='utf-8')
fav = ('\t\t\tpc_setreg(sd,reference_uid(add_str("@inventorylist_favorite"), j),'
       'sd->inventory.u.items_inventory[i].favorite);\n')
for marker, anchor, block in [
    ('#include "midgard/midgard.hpp"', '#include "mod_store.hpp"\n',
     '#include "mod_store.hpp"\n#include "midgard/midgard.hpp" // Midgard\n'),
    ('@inventorylist_uniqueid$', fav,
     fav + '\t\t\tpc_setregstr(sd,reference_uid(add_str("@inventorylist_uniqueid$"), j),'
           'midgard::item_uid(sd, i).c_str()); // Midgard: identidade da instância\n'),
]:
    if marker in text:
        continue
    if text.count(anchor) != 1:
        sys.exit(f'script.cpp: âncora não encontrada ou repetida: {anchor!r}')
    text = text.replace(anchor, block, 1)
script_cpp.write_text(text, encoding='utf-8', newline='\n')

# rand(a, a) e rand(1) encerravam o script no meio (o reroll de afixos ficava sem resposta): devolvem o único valor possível.
text = script_cpp.read_text(encoding='utf-8')
if 'Midgard: rand de um valor' not in text:
    at = text.index('BUILDIN_FUNC(rand)')
    small, equal = 'if( maximum < 1 ){', 'if( minimum == maximum ){'
    for anchor in (small, equal):
        if text.count(anchor, at, at + 2500) != 1:
            sys.exit(f'script.cpp: âncora do rand não encontrada: {anchor!r}')
    i = text.index(small, at)
    text = text[:i] + 'if( maximum < 0 ){' + text[i + len(small):]
    i = text.index(equal, at)
    text = (text[:i] + 'if( minimum == maximum ){ // Midgard: rand de um valor só\n\t\tscript_pushint64( st, minimum );\n\t\treturn SCRIPT_CMD_SUCCESS;\n'
            + text[i + len(equal):])
    script_cpp.write_text(text, encoding='utf-8', newline='\n')

# Proveniência (M0-15): nascimento no pc_additem e contexto onde ainda se conhece o monstro.
uid_line = ('\t\t\tsd->inventory.u.items_inventory[i].unique_id = item->unique_id ? '
            'item->unique_id : pc_generate_unique_id(sd);\n')
guid = '\tif (id->flag.guid && !item->unique_id)\n'
take = '\tif ((flag = party_share_loot(p,sd,&fitem->item, fitem->first_get_charid))) {\n'
steal = '\tflag = pc_additem(sd,&tmp_item,1,LOG_TYPE_PICKDROP_PLAYER);\n'
reg_end = '\n\treturn true;\n}\n\n/**\n * Serves the following variable types:\n * - \'type$\' (permanent str char reg)'
loot = '\t\tif (party_share_loot(party_search(sd->status.party_id),\n\t\t\tsd, &ditem->item_data, sd->status.char_id) == 0\n'
mvp = '\t\t\t\tif((temp = pc_additem(mvp_sd,&item,1,LOG_TYPE_PICKDROP_PLAYER)) != 0) {\n'
include = '#include "midgard/midgard.hpp" // Midgard\n'
for name, edits in {
    'pc.cpp': [
        (include, '#include "pc.hpp"\n', '#include "pc.hpp"\n' + include),
        ('midgard_new = ', guid, '\tconst bool midgard_new = item->unique_id == 0; // Midgard: item nascendo\n' + guid),
        ('midgard::item_born(', uid_line, uid_line
         + '\t\tif (midgard_new && !itemdb_isstackable2(id))\n\t\t\tmidgard::item_born(sd, i, log_type); // Midgard\n'),
        # Marca da Kafra (#284): equipamento que entra na mochila vindo do armazém.
        ('#include "midgard/item_guard.hpp"', include, include + '#include "midgard/item_guard.hpp" // Midgard\n'),
        ('midgard::item_from_storage(', '\t\t\tmidgard::item_born(sd, i, log_type); // Midgard\n',
         '\t\t\tmidgard::item_born(sd, i, log_type); // Midgard\n'
         '\t\tif (log_type == LOG_TYPE_STORAGE || log_type == LOG_TYPE_GSTORAGE)\n'
         '\t\t\tmidgard::item_from_storage(sd, i); // Midgard: passou pela Kafra (#284)\n'),
        # Carta equipada (#1282): nem a venda no NPC nem o chão aceitam equipamento com carta que a conta protege.
        ('midgard::card_locked(sd, *item)) // Midgard: venda', '\tif (item->equip > 0 || item->amount < 0)\n\t\treturn false;\n\n\tif (battle_config.hide_fav_sell',
         '\tif (item->equip > 0 || item->amount < 0)\n\t\treturn false;\n\n'
         '\tif (midgard::card_locked(sd, *item)) // Midgard: venda de item com carta (#1282)\n\t\treturn false;\n\n\tif (battle_config.hide_fav_sell'),
        ('midgard::card_locked(sd, *item)) // Midgard: chão', '\tif( item && itemdb_ishatched_egg(item) )\n\t\treturn false;\n\tif (pc_has_permission(sd, PC_PERM_TRADE_UNCONDITIONAL))',
         '\tif( item && itemdb_ishatched_egg(item) )\n\t\treturn false;\n'
         '\tif (item && midgard::card_locked(sd, *item)) // Midgard: chão (#1282)\n\t\treturn false;\n\tif (pc_has_permission(sd, PC_PERM_TRADE_UNCONDITIONAL))'),
        ('midgard_take(', take,
         '\tmidgard::origin_scope midgard_take(fitem->mob_id ? "mob_drop" : "ground", fitem->mob_id); // Midgard\n' + take),
        # Regra dos afixos (épico 84): rede geral, todo item novo que chega à mochila sai dentro da regra.
        ('#include "midgard/affix_rule.hpp"', include, include + '#include "midgard/affix_rule.hpp" // Midgard\n'),
        ('midgard::affix_born(', '\t\tif (midgard_new && !itemdb_isstackable2(id))\n\t\t\tmidgard::item_born(sd, i, log_type); // Midgard\n',
         '\t\tif (midgard_new && !itemdb_isstackable2(id))\n\t\t\tmidgard::affix_born(sd, i, log_type); // Midgard: costume e shadow sem afixo, nenhum repetido (#1350)\n'
         '\t\tif (midgard_new && !itemdb_isstackable2(id))\n\t\t\tmidgard::item_born(sd, i, log_type); // Midgard\n'),
        ('#include "midgard/powers.hpp"', include, include + '#include "midgard/powers.hpp" // Midgard\n'),
        ('midgard::power_skill(sd, MC_DISCOUNT)', '\tif((skill=pc_checkskill(sd,MC_DISCOUNT))>0)', '\tif((skill=max(static_cast<int32>(pc_checkskill(sd,MC_DISCOUNT)), midgard::power_skill(sd, MC_DISCOUNT)))>0)'),
        ('midgard::power_skill(sd, MC_OVERCHARGE)', '\tif((skill=pc_checkskill(sd,MC_OVERCHARGE))>0)', '\tif((skill=max(static_cast<int32>(pc_checkskill(sd,MC_OVERCHARGE)), midgard::power_skill(sd, MC_OVERCHARGE)))>0)'),
        ('midgard::power_second_chance(', '\t// Activate Steel body if a super novice dies at 99+% exp [celest]\n',
         '\tif (midgard::power_second_chance(*sd, src)) // Midgard: poder do Hyper Novice\n\t\treturn 0;\n\n\t// Activate Steel body if a super novice dies at 99+% exp [celest]\n'),
        ('#include "midgard/attributes.hpp"', include, include + '#include "midgard/attributes.hpp" // Midgard\n'),
        # Álbum (item-collection-ui): bonus_script permanente, com a marca 2048. Os outros são temporários.
        ('midgard::trace_source(', '\t\t\tif (entry->script)\n\t\t\t\trun_script(entry->script, 0, sd->id, 0);\n',
         '\t\t\tmidgard::trace_source(*sd, entry->flag & 2048 ? midgard::TRACE_ALBUM : midgard::TRACE_TEMP); // Midgard: origem do bonus\n'
         '\t\t\tif (entry->script)\n\t\t\t\trun_script(entry->script, 0, sd->id, 0);\n'),
        ('#include "midgard/quest_guide.hpp"', include, include + '#include "midgard/quest_guide.hpp" // Midgard\n'),
        ('midgard::quest_var_changed(', '\tif (!reg_load && p)\n\t\tsd->vars_dirty = true;\n' + reg_end,
         '\tif (!reg_load && p) {\n\t\tsd->vars_dirty = true;\n\t\tif (index == 0)\n\t\t\tmidgard::quest_var_changed(*sd, regname, val); // Guia de Quests\n\t}\n' + reg_end),
        ('midgard_steal(', steal, '\tmidgard::origin_scope midgard_steal("steal", md->mob_id); // Midgard\n' + steal),
        # Celebração de carta (épico 29, #413): toda carta que entra na mochila; o Álbum decide pela origem se avisa o client.
        ('#include "midgard/album.hpp"', include, include + '#include "midgard/album.hpp" // Midgard\n'),
        # Contador de Loot (épico 51, #727): item que entra e zeny de monstro; a regra fica em midgard/loot.cpp.
        ('#include "midgard/loot.hpp"', include, include + '#include "midgard/loot.hpp" // Midgard\n'),
        ('midgard::loot_item(', '\tlog_pick_pc(sd, log_type, amount, &sd->inventory.u.items_inventory[i]);\n',
         '\tlog_pick_pc(sd, log_type, amount, &sd->inventory.u.items_inventory[i]);\n'
         '\tmidgard::loot_item(sd, i, amount, log_type); // Midgard: Contador de Loot (#727)\n'),
        ('midgard::loot_zeny(', '\tlog_zeny(*sd, type, log_charid, zeny);\n',
         '\tlog_zeny(*sd, type, log_charid, zeny);\n\tmidgard::loot_zeny(sd, zeny, type); // Midgard: Contador de Loot (#727)\n'),
        ('midgard::album_card_gained(', '\tlog_pick_pc(sd, log_type, amount, &sd->inventory.u.items_inventory[i]);\n',
         '\tlog_pick_pc(sd, log_type, amount, &sd->inventory.u.items_inventory[i]);\n'
         '\tmidgard::album_card_gained(sd, i, amount, log_type); // Midgard: celebração de carta (#413)\n'),
        # Armário de visuais (épico 69): por cima do equipamento e do costume, por baixo do setlook_* dos scripts; e o aviso dos desejos.
        ('#include "midgard/armario.hpp"', include, include + '#include "midgard/armario.hpp" // Midgard\n'),
        ('midgard::armario_view(', '\tif (sd->setlook_head_bottom)\n',
         '\tmidgard::armario_view(*sd); // Midgard: Armário de visuais (épico 69)\n\n\tif (sd->setlook_head_bottom)\n'),
        ('midgard::armario_item(', '\tmidgard::loot_item(sd, i, amount, log_type); // Midgard: Contador de Loot (#727)\n',
         '\tmidgard::loot_item(sd, i, amount, log_type); // Midgard: Contador de Loot (#727)\n'
         '\tmidgard::armario_item(sd, i, log_type); // Midgard: desejos e registro sozinho do Armário (épico 69)\n'),
        # #198: nome trocado na seleção de personagem atualiza Legado, Bestiário e Mercado.
        ('#include "midgard/name_change.hpp"', include, include + '#include "midgard/name_change.hpp" // Midgard\n'),
        ('midgard::name_check(', '\tsd->die_counter = static_cast<int32>(pc_readglobalreg(sd, add_str(PCDIECOUNTER_VAR)));\n',
         '\tsd->die_counter = static_cast<int32>(pc_readglobalreg(sd, add_str(PCDIECOUNTER_VAR)));\n'
         '\tmidgard::name_check(*sd); // Midgard: nome trocado na seleção (#198)\n'),
    ],
    'mob.cpp': [
        (include, '#include "mob.hpp"\n', '#include "mob.hpp"\n' + include),
        ('midgard_loot(', loot, '\t\tmidgard::origin_scope midgard_loot("mob_drop", md->mob_id); // Midgard\n' + loot),
        ('midgard_mvp(', mvp, '\t\t\t\tmidgard::origin_scope midgard_mvp("mvp", md->mob_id); // Midgard\n' + mvp),
        # Celebração de carta (#413): dentro do mob_dead o abate ainda não foi contado no Bestiário.
        ('#include "midgard/album.hpp"', include, include + '#include "midgard/album.hpp" // Midgard\n'),
        ('midgard_kill_loot;', '\t\tmidgard::origin_scope midgard_loot("mob_drop", md->mob_id); // Midgard\n',
         '\t\tmidgard::origin_scope midgard_loot("mob_drop", md->mob_id); // Midgard\n'
         '\t\tmidgard::album_kill_pending midgard_kill_loot; // Midgard: abate ainda não contado (#413)\n'),
        ('midgard_kill_mvp;', '\t\t\t\tmidgard::origin_scope midgard_mvp("mvp", md->mob_id); // Midgard\n',
         '\t\t\t\tmidgard::origin_scope midgard_mvp("mvp", md->mob_id); // Midgard\n'
         '\t\t\t\tmidgard::album_kill_pending midgard_kill_mvp; // Midgard: abate ainda não contado (#413)\n'),
        # Filtro de Loot (épico 48, #879): no autoloot, o item filtrado vira zeny (ou some) e não vai para a mochila nem para o chão.
        ('#include "midgard/lootfiltro.hpp"', include, include + '#include "midgard/lootfiltro.hpp" // Midgard\n'),
        ('midgard::lootf_drop(', '\t\tmidgard::album_kill_pending midgard_kill_loot; // Midgard: abate ainda não contado (#413)\n',
         '\t\tmidgard::album_kill_pending midgard_kill_loot; // Midgard: abate ainda não contado (#413)\n'
         '\t\tif (midgard::lootf_drop(sd, md, ditem->item_data)) // Midgard: Filtro de Loot (épico 48)\n\t\t\treturn;\n'),
    ],
}.items():
    path = server / 'src/map' / name.split('#')[0]   # 'arquivo#assunto': mais de um grupo de ganchos no mesmo arquivo
    text = path.read_text(encoding='utf-8')
    for marker, anchor, block in edits:
        if marker in text:
            continue
        if text.count(anchor) != 1:
            sys.exit(f'{name}: âncora não encontrada ou repetida: {anchor!r}')
        text = text.replace(anchor, block, 1)
    path.write_text(text, encoding='utf-8', newline='\n')

# Guia de Quests: aviso quando o registro de quests muda (criar, trocar, apagar e concluir).
quest_cpp = server / 'src/map/quest.cpp'
text = quest_cpp.read_text(encoding='utf-8')
if 'midgard::quest_log_changed' not in text:
    text = text.replace('#include "quest.hpp"\n', '#include "quest.hpp"\n#include "midgard/quest_guide.hpp" // Midgard\n', 1)
    text, found = re.subn(r'(\tif ?\( ?save_settings&CHARSAVE_QUEST ?\)\n\t\tchrif_save\()', r'\tmidgard::quest_log_changed(*sd); // Guia de Quests\n\n\1', text)
    if found != 4 or text.count('midgard/quest_guide.hpp') != 1:
        sys.exit(f'quest.cpp: esperava 4 pontos do registro de quests, achei {found}')
    quest_cpp.write_text(text, encoding='utf-8', newline='\n')

# Atlas (#356): todo mapa carregado vira recente (e o teleporte pelo Atlas ganha a origem 1).
clif_cpp = server / 'src/map/clif.cpp'
text = clif_cpp.read_text(encoding='utf-8')
if 'midgard::atlas_map_loaded' not in text:
    anchor = "\t// Don't trigger NPC event or opening vending/buyingstore will be failed\n"
    if text.count(anchor) != 1 or text.count('#include "clif.hpp"\n') < 1:
        sys.exit('clif.cpp: âncora do Atlas não encontrada ou repetida')
    text = text.replace('#include "clif.hpp"\n', '#include "clif.hpp"\n#include "midgard/atlas.hpp" // Midgard\n', 1)
    text = text.replace(anchor, '\tmidgard::atlas_map_loaded(*sd); // Midgard: recentes do Atlas\n\n' + anchor, 1)
    clif_cpp.write_text(text, encoding='utf-8', newline='\n')

# Ponte por pacote (épico 53, #773): pedido 0x0CF0 das janelas, entregue a midgard::ponte_request (ponte.hpp).
# O ID tem de ficar abaixo de MAX_PACKET_DB (0xCFF); 0x0CF0-0x0CFE estão livres no rAthena e no roBrowser.
text = clif_cpp.read_text(encoding='utf-8')
if 'clif_parse_UiRequest' not in text:
    anchor = 'void packetdb_readdb(){\n'
    if text.count(anchor) != 1:
        sys.exit('clif.cpp: âncora da ponte por pacote (packetdb_readdb) não encontrada ou repetida')
    text = text.replace('#include "clif.hpp"\n', '#include "clif.hpp"\n#include "midgard/ponte.hpp" // Midgard: ponte por pacote\n', 1)
    text = text.replace(anchor, '/// Midgard: pedido de janela por pacote (#773).\n'
                        'void clif_parse_UiRequest(int32 fd, map_session_data* sd) {\n\tmidgard::ponte_request(fd, sd);\n}\n\n' + anchor, 1)
    clif_cpp.write_text(text, encoding='utf-8', newline='\n')
# #1576: pacote que chega cortado espera o resto. O rAthena derrubava a conexão, e todo pedido grande de janela (salvar um NPC com script) caía às vezes.
# Só derruba se ele nem coubesse no buffer de leitura; conexão parada cai pelo stall_time de sempre.
text = clif_cpp.read_text(encoding='utf-8')
if 'pacote cortado' not in text:
    anchor = '\tif ((int32)RFIFOREST(fd) < packet_len){\n'
    if text.count(anchor) != 1:
        sys.exit('clif.cpp: âncora do pacote incompleto (clif_parse) não encontrada ou repetida')
    text = text.replace(anchor, anchor + '\t\tif (static_cast<size_t>(packet_len) <= session[fd]->max_rdata)\n\t\t\treturn 0; // Midgard: pacote cortado, o resto vem na próxima leitura (#1576)\n', 1)
    clif_cpp.write_text(text, encoding='utf-8', newline='\n')
# #774: linhas @@reply/@@event para o jogador (clif_displaymessage do C++ e dispbottom do NPC) viram pacote na sessão da ponte.
text = clif_cpp.read_text(encoding='utf-8')
if 'midgard::ponte_line' not in text:
    display = 'void clif_displaymessage(const int32 fd, const char* mes)\n{\n\tnullpo_retv(mes);\n'
    color = ('void clif_messagecolor_target(const block_list* bl, unsigned long color, const char *msg, bool rgb2bgr, '
             'enum send_target type, const map_session_data* sd) {\n\tuint16 msg_len = (uint16)(strlen(msg) + 1);\n'
             '\tuint8 buf[CHAT_SIZE_MAX];\n\n\tnullpo_retv(bl);\n')
    if text.count(display) != 1 or text.count(color) != 1:
        sys.exit('clif.cpp: âncora do clif_displaymessage ou do clif_messagecolor_target (ponte por pacote) não encontrada')
    text = text.replace(display, display + '\tif (midgard::ponte_line(fd, mes)) // Midgard: ponte por pacote (#774)\n\t\treturn;\n', 1)
    text = text.replace(color, color + '\tif (type == SELF) { // Midgard: ponte por pacote (#774), dispbottom\n'
                        '\t\tconst block_list* to = sd != nullptr ? sd : bl;\n'
                        '\t\tif (to->type == BL_PC && midgard::ponte_line(static_cast<const map_session_data*>(to)->fd, msg))\n'
                        '\t\t\treturn;\n\t}\n', 1)
    clif_cpp.write_text(text, encoding='utf-8', newline='\n')
packetdb = server / 'src/map/clif_packetdb.hpp'
text = packetdb.read_text(encoding='utf-8')
if 'clif_parse_UiRequest' not in text:
    anchor = '#endif /* CLIF_PACKETDB_HPP */'
    if text.count(anchor) != 1:
        sys.exit('clif_packetdb.hpp: fim do arquivo não encontrado')
    text = text.replace(anchor, '\t// Midgard: ponte por pacote (#773)\n\tparseable_packet( 0x0cf0, -1, clif_parse_UiRequest, 0 );\n\n' + anchor, 1)
    packetdb.write_text(text, encoding='utf-8', newline='\n')

# Observatório (F1): pontos de medição. Só contam; não mudam o resultado de nada.
obs = '#include "midgard/observatory.hpp" // Midgard\n'
dps_inc = '#include "midgard/dpsmeter.hpp" // Midgard: Medidor de DPS\n'
zeny = 'void log_zeny( const map_session_data &target_sd, e_log_pick_type type, uint32 src_id, int32 amount )\n{\n'
cash = 'void log_cash( const map_session_data* sd, e_log_pick_type type, e_log_cash_type cash_type, int32 amount ){\n\tnullpo_retv( sd );\n'
pick = '\tlog_pick(sd->status.char_id, sd->m, type, amount, itm);\n'
kill = '\tif( !rebirth ) { // Only trigger event on final kill\n'
exp = '\t// Give EXP for Base Level\n\tif (base_exp) {\n'
dead = '\tpc_setdead(sd);\n\n\tclif_party_dead( *sd );\n'
mvp_log = '\t\treturn; //Do not log non-damaging effects from non-enemies.\n'
hate_why = ('\t\tif ((pos == 1 && max_hp < 6000) || (pos == 2 && max_hp < 20000))\n\t\t\treturn false;\n'
            '\t\tif (pos != status_get_size(bl))\n\t\t\treturn false; //Wrong size\n')
hate_why_new = ('\t\tif ((pos == 1 && max_hp < 6000) || (pos == 2 && max_hp < 20000) || pos != status_get_size(bl)) { // Midgard: motivo do Hatred\n'
                '\t\t\tstatic const char* astro[3] = { "do Sol", "da Lua", "da Estrela" };\n'
                '\t\t\tstatic const char* need[3] = { "monstro pequeno", "monstro médio com 6.000+ HP", "monstro grande com 20.000+ HP" };\n'
                '\t\t\tstatic const char* size[3] = { "pequeno", "médio", "grande" };\n'
                '\t\t\tstd::shared_ptr<s_mob_db> mdb = mob_db.find(class_);\n'
                '\t\t\tconst int32 sz = status_get_size(bl);\n'
                '\t\t\tchar msg[CHAT_SIZE_MAX];\n'
                '\t\t\tsafesnprintf(msg, sizeof(msg), "Hatred %s: precisa de %s. %s é %s, %u HP.", astro[pos], need[pos],\n'
                '\t\t\t\tmdb != nullptr ? mdb->name.c_str() : "Este monstro", sz >= 0 && sz <= 2 ? size[sz] : "?", max_hp);\n'
                '\t\t\tclif_displaymessage(sd->fd, msg);\n'
                '\t\t\treturn false;\n'
                '\t\t}\n')
gm_kill = '\tif (flag)\n\t\tstatus_zap(bl,md->status.hp, 0);\n\telse\n\t\tstatus_kill(bl);\n\treturn 1;\n'
for name, edits in {
    'log.cpp': [
        (obs, '#include "log.hpp"\n', '#include "log.hpp"\n' + obs),
        ('midgard::obs_zeny(', zeny, zeny + '\tmidgard::obs_zeny(target_sd, type, amount); // Midgard\n'),
        ('midgard::obs_cash(', cash, cash + '\tmidgard::obs_cash(*sd, type, amount); // Midgard\n'),
        ('midgard::obs_item(', pick, '\tmidgard::obs_item(*sd, type, amount, itm); // Midgard\n' + pick),
        # Pedidos automáticos das janelas (@caixa, @albui...) não vão para o atcommandlog: eram centenas de milhares de linhas.
        ('#include "midgard/midgard.hpp" // Midgard: quiet_command', '#include "log.hpp"\n',
         '#include "log.hpp"\n#include "midgard/midgard.hpp" // Midgard: quiet_command\n'),
        ('midgard::quiet_command(', 'void log_atcommand( map_session_data* sd, const char* message )\n{\n\tnullpo_retv(sd);\n',
         'void log_atcommand( map_session_data* sd, const char* message )\n{\n\tnullpo_retv(sd);\n'
         '\tif (midgard::quiet_command(message)) // Midgard: pedido de janela, nao vai para o atcommandlog\n\t\treturn;\n'),
    ],
    'mob.cpp': [
        (obs, '#include "mob.hpp"\n', '#include "mob.hpp"\n' + obs),
        ('#include "midgard/bestiary.hpp"', '#include "mob.hpp"\n', '#include "mob.hpp"\n#include "midgard/bestiary.hpp" // Midgard\n'),
        ('midgard::mvp_hit(', mvp_log, mvp_log + '\n\tif (md->get_bosstype() == BOSSTYPE_MVP)\n\t\tmidgard::mvp_hit(*md, src, damage); // Midgard: luta com MVP\n'),
        ('midgard::obs_kill(', kill, kill + '\t\tmidgard::obs_kill(*md, first_sd, md->state.npc_killmonster); // Midgard\n'),
        # Caixas do épico 50 (caixas.hpp): Arsenal, Relicário, Costume, Shadow e, com arpg=1, as Caixas ARPG.
        ('#include "midgard/caixas.hpp"', '#include "mob.hpp"\n', '#include "mob.hpp"\n#include "midgard/caixas.hpp" // Midgard\n'),
        ('midgard::caixas_kill(*md, ', kill, kill + '\t\tmidgard::caixas_kill(*md, first_sd, type, md->state.npc_killmonster); // Midgard: caixas\n'),
        # Loot de MVP para quem você controla (#1548): no sorteio e na entrega do loot, ele faz o papel de quem matou e de quem tem
        # o direito ao item. EXP, título de MVP e crédito do abate continuam de quem fez.
        ('#include "midgard/grupo.hpp"', '#include "mob.hpp"\n', '#include "mob.hpp"\n#include "midgard/grupo.hpp" // Midgard\n'),
        ('midgard_dono =', "\t// Looted items have an independent drop position and also don't show special effects when dropped\n",
         '\t// Midgard: loot de MVP para quem você controla (#1548), daqui até o prêmio de MVP\n'
         '\tmap_session_data* const midgard_first = first_sd;\n\tmap_session_data* const midgard_killer = sd;\n\tblock_list* const midgard_src = src;\n'
         '\tmap_session_data* const midgard_dono = midgard::grupo_loot(*md, first_sd);\n'
         '\tif (midgard_dono != nullptr) {\n\t\tfirst_sd = midgard_dono;\n\t\tif (src != nullptr)\n\t\t\tsrc = sd = midgard_dono;\n\t}\n\n'
         "\t// Looted items have an independent drop position and also don't show special effects when dropped\n"),
        ('first_sd = midgard_first;', '\t// MVP Reward\n\tif( mvp_sd != nullptr ){\n',
         '\tfirst_sd = midgard_first; // Midgard (#1548)\n\tsd = midgard_killer;\n\tsrc = midgard_src;\n\n\t// MVP Reward\n\tif( mvp_sd != nullptr ){\n'),
        ('midgard_mvp_sd =', '\t\tif( !(map_getmapflag(m, MF_NOMVPLOOT) || type&1) ) {\n',
         '\t\tmap_session_data* const midgard_mvp_sd = mvp_sd; // Midgard: o prêmio também (#1548)\n'
         '\t\tif (map_session_data* dono = midgard::grupo_loot(*md, mvp_sd); dono != nullptr)\n\t\t\tmvp_sd = dono;\n'
         '\t\tif( !(map_getmapflag(m, MF_NOMVPLOOT) || type&1) ) {\n'),
        ('mvp_sd = midgard_mvp_sd;', '\t\tlog_mvpdrop(mvp_sd, md->mob_id, log_mvp_nameid, log_mvp_exp);\n',
         '\t\tmvp_sd = midgard_mvp_sd; // Midgard (#1548)\n\t\tlog_mvpdrop(mvp_sd, md->mob_id, log_mvp_nameid, log_mvp_exp);\n'),
        ('midgard::caixas_kill(*md, midgard_dono', '\t\tmidgard::caixas_kill(*md, first_sd, type,', '\t\tmidgard::caixas_kill(*md, midgard_dono != nullptr ? midgard_dono : first_sd, type,'),
        # Efeitos próprios de item (#1401): recuperar a cada abate e o drop de MVP.
        ('#include "midgard/efeitos.hpp"', '#include "mob.hpp"\n', '#include "mob.hpp"\n#include "midgard/efeitos.hpp" // Midgard\n'),
        ('midgard::efeito_abate(', kill, kill + '\t\tmidgard::efeito_abate(*md, first_sd, md->state.npc_killmonster); // Midgard: recupera a cada abate (#1401)\n'),
        ('midgard::efeito_carta(', '\t\t\t// attempt to drop the item\n\t\t\tif (rnd() % 10000 >= drop_rate)\n',
         '\t\t\t// attempt to drop the item\n\t\t\tif (rnd() % 10000 >= drop_rate && !midgard::efeito_carta(src, entry->nameid, drop_rate)) // Midgard: combo do Album (#1490)\n'),
        ('midgard::efeito_drop(', '\t\t\tif (sd->sc.getSCE(SC_ITEMBOOST))\n\t\t\t\tdrop_rate_bonus +=', '\t\t\tdrop_rate_bonus += midgard::efeito_drop(*sd, *mob); // Midgard: drop de MVP (#1401)\n\t\t\tif (sd->sc.getSCE(SC_ITEMBOOST))\n\t\t\t\tdrop_rate_bonus +='),
        # Olho de fio, do Tecelão (#1711): a chance do fio para quem matou, no sorteio dos drops de monstro por mapa (5 tabs; o do mapa inteiro tem 4).
        ('#include "midgard/tecelao.hpp"', '#include "mob.hpp"\n', '#include "mob.hpp"\n#include "midgard/tecelao.hpp" // Midgard\n'),
        ('midgard::tecelao_fio(', '\n\t\t\t\t\tif( rnd_chance( final_rate, 100000u ) ){\n', '\n\t\t\t\t\tfinal_rate = midgard::tecelao_fio(first_sd, it.second->nameid, final_rate); // Midgard: Olho de fio (#1711)\n\t\t\t\t\tif( rnd_chance( final_rate, 100000u ) ){\n'),
        # Drops editados no jogo (#942): o mob_reload relê o mob_db; as edições voltam antes de os monstros vivos apontarem para ele.
        ('#include "midgard/mobedit.hpp"', '#include "mob.hpp"\n', '#include "mob.hpp"\n#include "midgard/mobedit.hpp" // Midgard\n'),
        # Fases por HP do Editor de monstros (#1051): no fim do mob_damage, com o HP já descido, venha o dano de onde vier.
        ('#include "midgard/mobluta.hpp"', '#include "mob.hpp"\n', '#include "mob.hpp"\n#include "midgard/mobluta.hpp" // Midgard\n'),
        ('midgard::luta_hit(', 'void mob_damage(mob_data *md, block_list *src, int32 damage)\n{\n\tif (src != nullptr) { //Store total damage...\n\t\t//Log damage\n\t\tmob_log_damage(md, src, static_cast<int64>(damage));\n\t}\n',
         'void mob_damage(mob_data *md, block_list *src, int32 damage)\n{\n\tif (src != nullptr) { //Store total damage...\n\t\t//Log damage\n\t\tmob_log_damage(md, src, static_cast<int64>(damage));\n\t}\n'
         '\tmidgard::luta_hit(*md); // Midgard: fases por HP (#1051)\n'),
        ('midgard::mobedit_reapply(', '\tdo_final_mob(true);\n\tmob_db_load(true);\n', '\tdo_final_mob(true);\n\tmob_db_load(true);\n\tmidgard::mobedit_reapply(); // Midgard: drops editados (#942)\n'),
        # Monstros do mapa (#1055): o @reloadscript acabou de soltar as linhas de spawn; as nossas referências vão junto.
        ('#include "midgard/mapmobs.hpp"', '#include "mob.hpp"\n', '#include "mob.hpp"\n#include "midgard/mapmobs.hpp" // Midgard\n'),
        ('midgard::mapmobs_reset(', '\tmob_spawn_data.clear();\n}\n', '\tmob_spawn_data.clear();\n\tmidgard::mapmobs_reset(); // Midgard: monstros do mapa (#1055)\n}\n'),
        # Equipamento: um sorteio só por abate, com ou sem afixos (#942; no lugar da 2ª cópia do affix-forge).
        ('midgard::mobedit_affixes(', '\t\t\tstd::shared_ptr<s_item_drop> ditem = mob_setdropitem(entry, 1, md->mob_id);\n\n\t\t\t//A Rare Drop',
         '\t\t\tstd::shared_ptr<s_item_drop> ditem = mob_setdropitem(entry, 1, md->mob_id);\n'
         '\t\t\tmidgard::mobedit_affixes(*md, ditem->item_data); // Midgard: drop editado (#942)\n\n\t\t\t//A Rare Drop'),
        # Prêmio de MVP (#1081, DEC-41): sorteios em ordem embaralhada, sem repetir; a lista já chega ao laço do rAthena só com quem saiu.
        ('midgard::mobedit_mvp_roll(', '\t\t\tfor( const std::shared_ptr<s_mob_drop>& entry : mdrop ){\n',
         '\t\t\tconst bool midgard_mvp_won = midgard::mobedit_mvp_roll(*md, *mvp_sd, mdrop); // Midgard: prêmio de MVP (#1081)\n'
         '\t\t\tfor( const std::shared_ptr<s_mob_drop>& entry : mdrop ){\n'),
        ('if (!midgard_mvp_won && temp != 10000)', '\t\t\t\tif (temp != 10000) {\n\t\t\t\t\tif(temp <= 0 && !battle_config.drop_rate0item)\n\t\t\t\t\t\ttemp = 1;\n\t\t\t\t\tif(rnd()%10000 >= temp) //if ==0, then it doesn\'t drop\n',
         '\t\t\t\tif (!midgard_mvp_won && temp != 10000) { // Midgard (#1081)\n\t\t\t\t\tif(temp <= 0 && !battle_config.drop_rate0item)\n\t\t\t\t\t\ttemp = 1;\n\t\t\t\t\tif(rnd()%10000 >= temp) //if ==0, then it doesn\'t drop\n'),
        ('if(!midgard_mvp_won && battle_config.item_drop_mvp_mode != 2)', '\t\t\t\tif(battle_config.item_drop_mvp_mode != 2) {\n',
         '\t\t\t\tif(!midgard_mvp_won && battle_config.item_drop_mvp_mode != 2) { // Midgard (#1081)\n'),
        ('midgard::drop_once midgard_once;', '\t\t// Regular mob drops drop after script-granted drops\n',
         '\t\tmidgard::drop_once midgard_once; // Midgard: o mesmo equipamento não cai duas vezes no abate (#942)\n\t\t// Regular mob drops drop after script-granted drops\n'),
        ('midgard_once.fell(', '\t\t\tdrop_rate = mob_getdroprate(src, md->db, entry->rate, drop_modifier, md);\n',
         '\t\t\tif (midgard_once.fell(entry->nameid)) // Midgard (#942)\n\t\t\t\tcontinue;\n\n'
         '\t\t\tdrop_rate = mob_getdroprate(src, md->db, entry->rate, drop_modifier, md);\n'),
        # MVPs por abates (#1589): conta a morte e guarda o chefe que o script de uma Ilusão criou.
        ('#include "midgard/abates.hpp"', '#include "mob.hpp"\n', '#include "mob.hpp"\n#include "midgard/abates.hpp" // Midgard\n'),
        ('midgard::abates_morte(', kill, kill + '\t\tmidgard::abates_morte(*md, first_sd, src, md->state.npc_killmonster); // Midgard: MVPs por abates (#1589)\n'),
        # Campo de Treino (#500, #507): monstro do campo nasce com evento (sem OnNPCKillEvent); escolta própria desligada não invoca.
        ('#include "midgard/treino.hpp"', '#include "mob.hpp"\n', '#include "mob.hpp"\n#include "midgard/treino.hpp" // Midgard\n'),
        ('midgard::treino_on_spawn(', '\tif(map_addblock(md))\n\t\treturn 2;\n\tif( map_getmapdata(md->m)->users )\n\t\tclif_spawn(md);\n',
         '\tmidgard::treino_on_spawn(*md); // Midgard: Campo de Treino\n\tif(map_addblock(md))\n\t\treturn 2;\n\tif( map_getmapdata(md->m)->users )\n\t\tclif_spawn(md);\n'),
        # entrada própria: a árvore já aplicada tem o treino_on_spawn e não este
        ('midgard::luta_on_spawn(', '\tmidgard::treino_on_spawn(*md); // Midgard: Campo de Treino\n',
         '\tmidgard::treino_on_spawn(*md); // Midgard: Campo de Treino\n\tmidgard::luta_on_spawn(*md); // Midgard: fases por HP (#1051)\n'),
        ('midgard::abates_nasceu(', '\tmidgard::treino_on_spawn(*md); // Midgard: Campo de Treino\n',
         '\tmidgard::treino_on_spawn(*md); // Midgard: Campo de Treino\n\tmidgard::abates_nasceu(*md); // Midgard: MVPs por abates (#1589)\n'),
        ('midgard::treino_no_skill(', '\tif (!battle_config.mob_skill_rate || md->ud.skilltimer != INVALID_TIMER || ms.empty() || status_has_mode(&md->status,MD_NOCAST))\n\t\treturn 0;\n',
         '\tif (!battle_config.mob_skill_rate || md->ud.skilltimer != INVALID_TIMER || ms.empty() || status_has_mode(&md->status,MD_NOCAST))\n\t\treturn 0;\n\tif (midgard::treino_no_skill(*md)) // Midgard: Campo de Treino, dummy sem skills\n\t\treturn 0;\n'),
        ('midgard::treino_block_summon(', 'int32 mob_summonslave(mob_data *md2,int32 *value,int32 amount,uint16 skill_id)\n{\n',
         'int32 mob_summonslave(mob_data *md2,int32 *value,int32 amount,uint16 skill_id)\n{\n\tif (md2 != nullptr && midgard::treino_block_summon(*md2)) // Midgard: Campo de Treino, escolta desligada\n\t\treturn 0;\n'),
    ],
    'pc.cpp': [
        (obs, '#include "pc.hpp"\n', '#include "pc.hpp"\n' + obs),
        ('midgard::obs_exp(', exp, '\tmidgard::obs_exp(*sd, src, base_exp, job_exp); // Midgard\n' + exp),
        ('midgard::obs_death(', dead, dead + '\tmidgard::obs_death(*sd, src); // Midgard\n'),
        # Os efeitos da mesa saem ao morrer: o client precisa saber que os espaços ficaram livres (#1252).
        ('#include "midgard/mesa.hpp"', '#include "pc.hpp"\n', '#include "pc.hpp"\n#include "midgard/mesa.hpp" // Midgard\n'),
        ('*sd); // Midgard: mesa (#1252)', '\tpc_bonus_script_clear(sd,BSF_REM_ON_DEAD);\n', '\tpc_bonus_script_clear(sd,BSF_REM_ON_DEAD);\n\tmidgard::mesa_tell(*sd); // Midgard: mesa (#1252)\n'),
        # Recarga comum das poções de cura da Alquimia (#1345): pergunta antes de gastar e marca quando bebeu.
        ('#include "midgard/alquimia.hpp"', '#include "pc.hpp"\n', '#include "pc.hpp"\n#include "midgard/alquimia.hpp" // Midgard\n'),
        ('midgard::alquimia_espera(', '\tif( id->delay.duration > 0 && !pc_has_permission(sd,PC_PERM_ITEM_UNCONDITIONAL) && pc_itemcd_check(sd, id, tick, n))\n\t\treturn 0;\n',
         '\tif (midgard::alquimia_espera(*sd, nameid)) // Midgard: recarga das poções da Alquimia (#1345)\n\t\treturn 0;\n'
         '\tif( id->delay.duration > 0 && !pc_has_permission(sd,PC_PERM_ITEM_UNCONDITIONAL) && pc_itemcd_check(sd, id, tick, n))\n\t\treturn 0;\n'),
        ('midgard::alquimia_bebeu(', '\tsd->itemid = item.nameid;\n\tsd->itemindex = n;\n\tamount = item.amount;\n',
         '\tmidgard::alquimia_bebeu(*sd, nameid); // Midgard (#1345)\n\tsd->itemid = item.nameid;\n\tsd->itemindex = n;\n\tamount = item.amount;\n'),
        # Desde a #1342 a morte só desconta tempo. Em dois passos: o vendor do build incremental já tem a linha antiga.
        ('midgard::mesa_dead(', '\tmidgard::mesa_tell(*sd); // Midgard: mesa (#1252)\n', '\tmidgard::mesa_dead(*sd); // Midgard: mesa (#1252)\n'),
        # #615: Hatred recusado dizia so "falhou"; agora diz o motivo (tamanho ou HP minimo da vaga).
        ('Midgard: motivo do Hatred', hate_why, hate_why_new),
        # Grupo de personagens (#795): variável # que muda num personagem muda nos outros online da mesma conta principal.
        ('#include "midgard/grupo.hpp"', '#include "pc.hpp"\n', '#include "pc.hpp"\n#include "midgard/grupo.hpp" // Midgard\n'),
        ('midgard::grupo_reg_changed(',
         "\t\t\tmidgard::quest_var_changed(*sd, regname, val); // Guia de Quests\n\t}\n\n\treturn true;\n}",
         "\t\t\tmidgard::quest_var_changed(*sd, regname, val); // Guia de Quests\n\t}\n"
         "\tif (!reg_load)\n\t\tmidgard::grupo_reg_changed(*sd, reg, val); // Midgard: grupo, conta principal ao vivo (#795)\n\n\treturn true;\n}"),
        ('midgard::grupo_reg_changed_str(',
         "\tif( !reg_load && p )\n\t\tsd->vars_dirty = true;\n\n\treturn true;\n}",
         "\tif( !reg_load && p )\n\t\tsd->vars_dirty = true;\n"
         "\tif (!reg_load)\n\t\tmidgard::grupo_reg_changed_str(*sd, reg, val); // Midgard: grupo, conta principal ao vivo (#795)\n\n\treturn true;\n}"),
    ],
    # Medidor de DPS (épico 36, #603/#605): o que só o servidor sabe do golpe (elemento, DEF, além da vida) e o SP/AP de cada uso.
    'battle.cpp': [
        (dps_inc, '#include "battle.hpp"\n', '#include "battle.hpp"\n' + dps_inc),
        ('midgard::dps_scope midgard_dps(', 'struct Damage battle_calc_attack(int32 attack_type,block_list *bl,block_list *target,uint16 skill_id,uint16 skill_lv,int32 flag)\n{\n\tstruct Damage d;\n',
         'struct Damage battle_calc_attack(int32 attack_type,block_list *bl,block_list *target,uint16 skill_id,uint16 skill_lv,int32 flag)\n{\n\tstruct Damage d;\n'
         '\tmidgard::dps_scope midgard_dps(bl, target, skill_id); // Midgard: Medidor de DPS\n'),
        # Ensaio de dano do Auto Caça (#1730): sem mexer nos status do alvo.
        ('midgard::g_ensaio', '\tif( !damage )\n\t\treturn 0;\n\tif( battle_config.ksprotection && mob_ksprotected(src, bl) )\n',
         '\tif( !damage )\n\t\treturn 0;\n\tif( midgard::g_ensaio ) // Midgard: ensaio do Auto Caca (#1730)\n\t\treturn damage;\n\tif( battle_config.ksprotection && mob_ksprotected(src, bl) )\n'),
        # O golpe físico ensaiado (#1850) devolvia dano refletido e tirava HP/SP do alvo de verdade: o ensaio sai antes de qualquer efeito.
        ('ensaio (#1850): nada de refletir', 'void battle_do_reflect(int32 attack_type, struct Damage *wd, block_list* src, block_list* target, uint16 skill_id, uint16 skill_lv)\n{\n',
         'void battle_do_reflect(int32 attack_type, struct Damage *wd, block_list* src, block_list* target, uint16 skill_id, uint16 skill_lv)\n{\n'
         '\tif (midgard::g_ensaio) // Midgard: ensaio (#1850): nada de refletir\n\t\treturn;\n'),
        ('ensaio (#1850): so a conta', '\tskill_lua_damage(attack_type, bl, target, skill_id, skill_lv, d, flag);\n',
         '\tskill_lua_damage(attack_type, bl, target, skill_id, skill_lv, d, flag);\n'
         '\tif (midgard::g_ensaio) { // Midgard: ensaio (#1850): so a conta\n\t\tmidgard::efeito_golpe(bl, target, d);\n\t\treturn d;\n\t}\n'),
        ('#include "midgard/efeitos.hpp"', '#include "battle.hpp"\n', '#include "battle.hpp"\n#include "midgard/efeitos.hpp" // Midgard\n'),
        ('midgard::efeito_golpe(', '\tif (sd && d.damage + d.damage2 > 1)\n\t\tbattle_vanish_damage(sd, target, d.flag);\n',
         '\tmidgard::efeito_golpe(bl, target, d); // Midgard: mais dano em monstro com pouca vida (#1490)\n'
         '\tif (sd && d.damage + d.damage2 > 1)\n\t\tbattle_vanish_damage(sd, target, d.flag);\n'),
        ('midgard_dps.done(d);', '\tif (sd && d.damage + d.damage2 > 1)\n\t\tbattle_vanish_damage(sd, target, d.flag);\n\n\treturn d;\n',
         '\tif (sd && d.damage + d.damage2 > 1)\n\t\tbattle_vanish_damage(sd, target, d.flag);\n\n\tmidgard_dps.done(d); // Midgard: Medidor de DPS\n\treturn d;\n'),
        ('midgard::dps_def_scope midgard_def(', 'static void battle_calc_defense_reduction( Damage* wd, block_list* src, block_list* target, uint16 skill_id, uint16 skill_lv )\n{\n',
         'static void battle_calc_defense_reduction( Damage* wd, block_list* src, block_list* target, uint16 skill_id, uint16 skill_lv )\n{\n'
         '\tmidgard::dps_def_scope midgard_def(wd); // Midgard: Medidor de DPS, quanto a DEF cortou\n'),
        ('midgard::dps_def_cut(', '\t\t\tad.damage = ad.damage * (1000 + mdef) / (1000 + mdef * 10) - mdef2;\n',
         '\t\t\tconst int64 midgard_mdef_pre = ad.damage; // Midgard: Medidor de DPS\n'
         '\t\t\tad.damage = ad.damage * (1000 + mdef) / (1000 + mdef * 10) - mdef2;\n'
         '\t\t\tmidgard::dps_def_cut(midgard_mdef_pre - ad.damage); // Midgard: quanto a MDEF cortou\n'),
        ('midgard::dps_attr(', '\tratio = elemental_attribute_db.getAttribute(def_lv, atk_elem, def_type);\n',
         '\tratio = elemental_attribute_db.getAttribute(def_lv, atk_elem, def_type);\n\tmidgard::dps_attr(src, atk_elem, ratio); // Midgard: Medidor de DPS\n'),
    ],
    'skill.cpp#arcano': [   # The Hermit (#1830): cura e buff de outro jogador não pegam
        ('#include "midgard/dungeon_motor.hpp"', '#include "skill.hpp"\n', '#include "skill.hpp"\n#include "midgard/dungeon_motor.hpp" // Midgard\n'),
        ('midgard::dungeon_isolado(', '\tdstsd = BL_CAST(BL_PC, bl);\n\tdstmd = BL_CAST(BL_MOB, bl);\n\n\tif(bl->prev == nullptr)\n\t\treturn 1;\n\tif(status_isdead(*src))\n\t\treturn 1;\n',
         '\tdstsd = BL_CAST(BL_PC, bl);\n\tdstmd = BL_CAST(BL_MOB, bl);\n\n\tif(bl->prev == nullptr)\n\t\treturn 1;\n\tif(status_isdead(*src))\n\t\treturn 1;\n'
         '\tif (sd != nullptr && dstsd != nullptr && midgard::dungeon_isolado(*sd, *dstsd, skill_id)) // Midgard: The Hermit (#1830)\n\t\treturn 0;\n'),
    ],
    'skill.cpp': [
        (dps_inc, '#include "skill.hpp"\n', '#include "skill.hpp"\n' + dps_inc),
        ('midgard::dps_cast(', '\t\tif(require.hp || require.sp || require.ap)\n\t\t\tskill_consume_hpspap(sd, skill_id, require.hp, require.sp, require.ap);\n',
         '\t\tmidgard::dps_cast(*sd, skill_id, require.sp, require.ap); // Midgard: Medidor de DPS, um uso e o SP/AP gasto\n'
         '\t\tif(require.hp || require.sp || require.ap)\n\t\t\tskill_consume_hpspap(sd, skill_id, require.hp, require.sp, require.ap);\n'),
    ],
    # Viagem (#1713): a célula em que o jogador estava, um instante antes de ele sair do mapa por qualquer meio. Depois das recusas do pc_setpos.
    'pc.cpp#viagem': [
        ('#include "midgard/viagem.hpp"', include, include + '#include "midgard/viagem.hpp" // Midgard\n'),
        ('midgard::viagem_saindo(', '\tif(sd->prev != nullptr){\n\t\tunit_remove_map_pc(sd,clrtype);\n\t\tclif_changemap( *sd, m, x, y );\n',
         '\tif(sd->prev != nullptr){\n\t\tif (sd->state.changemap && sd->fd)\n\t\t\tmidgard::viagem_saindo(*sd); // Midgard: Viagem, onde voce parou (#1713)\n'
         '\t\tunit_remove_map_pc(sd,clrtype);\n\t\tclif_changemap( *sd, m, x, y );\n'),
    ],
    # Twilight Pharmacy I, II e III sem Soul Link, sem Super Novice/Taekwon no grupo e sem gastar ponto (#893). Só elas: as outras skills
    # de espírito continuam iguais. TEMPORARY = não entra na conta de pontos, no reset nem no banco, como as do Soul Link.
    'pc.cpp#twilight': [
        ('#include "midgard/alquimia.hpp"', include, include + '#include "midgard/alquimia.hpp" // Midgard\n'),
        ('!sd->sc.getSCE(SC_SPIRIT) && !midgard::alquimia_livre(skid))\n\t\t\t\t))\n',
         '\t(skill->inf2[INF2_ISSPIRIT] && !sd->sc.getSCE(SC_SPIRIT))\n\t\t\t\t))\n',
         '\t(skill->inf2[INF2_ISSPIRIT] && !sd->sc.getSCE(SC_SPIRIT) && !midgard::alquimia_livre(skid))\n\t\t\t\t))\n'),
        ('!sd->sc.getSCE(SC_SPIRIT) && !midgard::alquimia_livre(skid))\n\t\t\t) )\n',
         '\t(skill->inf2[INF2_ISSPIRIT] && !sd->sc.getSCE(SC_SPIRIT))\n\t\t\t) )\n\t\t\t\tcontinue; //Cannot be learned via normal means.\n\n\t\t\tsd->status.skill[sk_idx].id = skid;\n',
         '\t(skill->inf2[INF2_ISSPIRIT] && !sd->sc.getSCE(SC_SPIRIT) && !midgard::alquimia_livre(skid))\n\t\t\t) )\n\t\t\t\tcontinue; //Cannot be learned via normal means.\n\n\t\t\tsd->status.skill[sk_idx].id = skid;\n'
         '\t\t\tif (midgard::alquimia_livre(skid)) { // Midgard: vem no nivel 1, sem poder gastar ponto (#893)\n\t\t\t\tsd->status.skill[sk_idx].lv = 1;\n\t\t\t\tsd->status.skill[sk_idx].flag = SKILL_FLAG_TEMPORARY;\n\t\t\t}\n'),
    ],
    'skill.cpp#twilight': [
        ('// Midgard: Twilight II e III sem Super Novice', '\t\tcase AM_TWILIGHT2:\n\t\tcase AM_TWILIGHT3:\n\t\t\tif (!party_skill_check(&sd, sd.status.party_id, skill_id, skill_lv)) {\n\t\t\t\tclif_skill_fail( sd, skill_id );\n\t\t\t\treturn false;\n\t\t\t}\n\t\t\tbreak;\n',
         '\t\t// Midgard: Twilight II e III sem Super Novice nem Taekwon no grupo (#893)\n'),
    ],
    'atcommand.cpp': [
        (obs, '#include "atcommand.hpp"\n', '#include "atcommand.hpp"\n' + obs),
        ('midgard_gm_kill;', gm_kill, '\tmidgard::kill_ignore_scope midgard_gm_kill; // Midgard: nao conta como abate\n' + gm_kill),
        # Editor de itens (#928): o @reloaditemdb recria o item_db; o View corrigido no jogo volta na hora.
        ('#include "midgard/itemedit.hpp"', '#include "atcommand.hpp"\n', '#include "atcommand.hpp"\n#include "midgard/itemedit.hpp" // Midgard\n'),
        ('midgard::itemedit_reapply(', '\titemdb_reload();\n\tclif_displaymessage(fd, msg_txt(sd,97)); // Item database has been reloaded.\n',
         '\titemdb_reload();\n\tmidgard::itemedit_reapply(); // Midgard: editor de itens (#928)\n\tclif_displaymessage(fd, msg_txt(sd,97)); // Item database has been reloaded.\n'),
    ],
    # Editor de itens, bônus ao vivo (#934): o rAthena só guarda o script compilado; o editor precisa do texto (aba Bônus e
    # "Scripts de outro item"). Uma linha depois de cada parse_script do item.
    'itemdb.cpp': [
        ('#include "midgard/itemedit.hpp"', '#include "itemdb.hpp"\n', '#include "itemdb.hpp"\n#include "midgard/itemedit.hpp" // Midgard\n'),
    ] + [
        (f'midgard::itemedit_source(item->nameid, {i},',
         f'\t\titem->{field} = parse_script(script.c_str(), this->getCurrentFile().c_str(), this->getLineNumber(node["{node}"]), SCRIPT_IGNORE_EXTERNAL_BRACKETS);\n',
         f'\t\titem->{field} = parse_script(script.c_str(), this->getCurrentFile().c_str(), this->getLineNumber(node["{node}"]), SCRIPT_IGNORE_EXTERNAL_BRACKETS);\n'
         f'\t\tmidgard::itemedit_source(item->nameid, {i}, script.c_str()); // Midgard: texto do script (#934)\n')
        for i, (field, node) in enumerate([('script', 'Script'), ('equip_script', 'EquipScript'), ('unequip_script', 'UnEquipScript')])
    ],
    # Regra dos afixos (épico 84): os grupos de atributos do rAthena (drop, caixa, reforma, Laphine) passam todos por aqui.
    'itemdb.cpp#afixo': [
        ('#include "midgard/affix_rule.hpp"', '#include "itemdb.hpp"\n', '#include "itemdb.hpp"\n#include "midgard/affix_rule.hpp" // Midgard\n'),
        ('midgard::affix_clean(', '\t\t\t}else{\n\t\t\t\t// Cancel early\n\t\t\t\tbreak;\n\t\t\t}\n\t\t}\n\t}\n}\n',
         '\t\t\t}else{\n\t\t\t\t// Cancel early\n\t\t\t\tbreak;\n\t\t\t}\n\t\t}\n\t}\n'
         '\tmidgard::affix_clean( item ); // Midgard: costume e shadow sem afixo, nenhum repetido (#1350)\n}\n'),
    ],
    # Combos do editor (#938): o texto do script de cada combo e o lugar no YAML (agrupa as combinações de um conjunto).
    'itemdb.cpp#combo': [
        ('midgard::itemedit_combo_source(', '\t\t\tcombo->script = parse_script(script.c_str(), this->getCurrentFile().c_str(), this->getLineNumber(node["Script"]), SCRIPT_IGNORE_EXTERNAL_BRACKETS);\n',
         '\t\t\tcombo->script = parse_script(script.c_str(), this->getCurrentFile().c_str(), this->getLineNumber(node["Script"]), SCRIPT_IGNORE_EXTERNAL_BRACKETS);\n'
         '\t\t\tmidgard::itemedit_combo_source(combo->id, script.c_str(), (this->getCurrentFile() + ":" + std::to_string(this->getLineNumber(node["Script"]))).c_str()); // Midgard (#938)\n'),
    ],
    # Itens criados no editor (#940): voltam ao item_db dentro do itemdb_reload, antes de as mochilas serem conferidas, e entram na
    # busca por nome (os mapas de nome são privados da classe).
    'itemdb.hpp': [
        ('midgard_name(', '\tstd::shared_ptr<item_data> search_aegisname( const char *name );\n',
         '\tstd::shared_ptr<item_data> search_aegisname( const char *name );\n'
         '\tvoid midgard_name( const std::shared_ptr<item_data>& item, bool add ); // Midgard: itens criados no editor (#940)\n'),
    ],
    'itemdb.cpp#novo': [
        ('midgard::itemedit_created(', '\tmob_reload_itemmob_data();\n\n\t// readjust itemdb pointer cache for each player\n',
         '\tmidgard::itemedit_created(); // Midgard: itens criados no editor (#940)\n'
         '\tmob_reload_itemmob_data();\n\n\t// readjust itemdb pointer cache for each player\n'),
        ('void ItemDatabase::midgard_name(', 'void itemdb_reload(void) {\n',
         '// Midgard: nomes de um item criado no editor (#940)\n'
         'void ItemDatabase::midgard_name( const std::shared_ptr<item_data>& item, bool add ){\n'
         '\tstd::string aegis = item->name, ename = item->ename;\n'
         '\tutil::tolower( aegis );\n\tutil::tolower( ename );\n'
         '\tif( add ){\n\t\tthis->aegisNameToItemDataMap[aegis] = item;\n\t\tthis->nameToItemDataMap.emplace( ename, item );\n\t\treturn;\n\t}\n'
         '\tthis->aegisNameToItemDataMap.erase( aegis );\n'
         '\tauto it = this->nameToItemDataMap.find( ename );\n'
         '\tif( it != this->nameToItemDataMap.end() && it->second == item )\n\t\tthis->nameToItemDataMap.erase( it );\n'
         '}\n\nvoid itemdb_reload(void) {\n'),
    ],
    # Validar do editor (#934): a mensagem e a posição do erro do parse_script (o rAthena só as manda para o log).
    'script.cpp': [
        ('#include "midgard/itemedit.hpp"', '#include "mod_store.hpp"\n', '#include "mod_store.hpp"\n#include "midgard/itemedit.hpp" // Midgard\n'),
        ('midgard::itemedit_parse_error(', '\t\tif( error_report )\n\t\t\tscript_error(src,file,line,error_msg,error_pos);\n\t\taFree( error_msg );\n',
         '\t\tmidgard::itemedit_parse_error(src, error_msg, error_pos); // Midgard: Validar do editor de itens (#934)\n'
         '\t\tif( error_report )\n\t\t\tscript_error(src,file,line,error_msg,error_pos);\n\t\taFree( error_msg );\n'),
        # Efeito e pegada do Armário (#1719): o script muda a lista do equipamento; o Armário decide o que aparece.
        ('#include "midgard/armario.hpp"', '#include "mod_store.hpp"\n', '#include "mod_store.hpp"\n#include "midgard/armario.hpp" // Midgard\n'),
        ('midgard::armario_efeito(', '\tif( map_session_data* sd = BL_CAST( BL_PC, bl ); sd == nullptr || !sd->state.connect_new ){\n\t\tclif_hat_effect_single( *bl, effectID, enable );\n\t}\n',
         '\tmidgard::armario_efeito( *bl, effectID, enable ); // Midgard: Efeito e Pegada do Armário (#1719)\n'),
        # Regra dos afixos (épico 84): o setrandomoption também não grava afixo proibido.
        ('#include "midgard/affix_rule.hpp"', '#include "mod_store.hpp"\n', '#include "mod_store.hpp"\n#include "midgard/affix_rule.hpp" // Midgard\n'),
        ('midgard::affix_refuse(', '\tif (i >= 0) {\n\t\tep = sd->inventory.u.items_inventory[i].equip;\n\t\tlog_pick_pc(sd, LOG_TYPE_SCRIPT, -1, &sd->inventory.u.items_inventory[i]);\n\t\tpc_unequipitem(sd, i, 2);\n\t\tsd->inventory.u.items_inventory[i].option[index].id = id;\n',
         '\tif (i >= 0) {\n'
         '\t\titem midgard_next = sd->inventory.u.items_inventory[i]; // Midgard: costume e shadow sem afixo, nenhum repetido (#1350)\n'
         '\t\tmidgard_next.option[index].id = static_cast<int16>(id);\n\t\tmidgard_next.option[index].value = static_cast<int16>(value);\n\t\tmidgard_next.option[index].param = static_cast<char>(param);\n'
         '\t\tif (sd->inventory_data[i] == nullptr || midgard::affix_refuse(*sd->inventory_data[i], sd->inventory.u.items_inventory[i], midgard_next) != 0) {\n\t\t\tscript_pushint(st, 0);\n\t\t\treturn SCRIPT_CMD_SUCCESS;\n\t\t}\n'
         '\t\tep = sd->inventory.u.items_inventory[i].equip;\n\t\tlog_pick_pc(sd, LOG_TYPE_SCRIPT, -1, &sd->inventory.u.items_inventory[i]);\n\t\tpc_unequipitem(sd, i, 2);\n\t\tsd->inventory.u.items_inventory[i].option[index].id = id;\n'),
        # Um sorteio só por abate (#942): o NPC do affix-forge não vê os equipamentos, para não entregar uma 2ª cópia.
        ('#include "midgard/mobedit.hpp"', '#include "mod_store.hpp"\n', '#include "mod_store.hpp"\n#include "midgard/mobedit.hpp" // Midgard\n'),
        ('midgard::mobedit_one_roll(', '\t\tif( !item_db.exists(entry->nameid) )\n\t\t\tcontinue;\n\n\t\tmapreg_setreg(reference_uid(add_str("$@MobDrop_item"), j), entry->nameid);\n',
         '\t\tif( !item_db.exists(entry->nameid) )\n\t\t\tcontinue;\n\t\tif( midgard::mobedit_one_roll(st->oid, class_, entry->nameid) ) // Midgard: drop editado (#942)\n\t\t\tcontinue;\n\n'
         '\t\tmapreg_setreg(reference_uid(add_str("$@MobDrop_item"), j), entry->nameid);\n'),
    ],
}.items():
    path = server / 'src/map' / name.split('#')[0]   # 'arquivo#assunto': mais de um grupo de ganchos no mesmo arquivo
    text = path.read_text(encoding='utf-8')
    for marker, anchor, block in edits:
        if marker in text:
            continue
        if text.count(anchor) != 1:
            sys.exit(f'{name}: âncora não encontrada ou repetida: {anchor!r}')
        text = text.replace(anchor, block, 1)
    path.write_text(text, encoding='utf-8', newline='\n')

# Alquimia (#896): o módulo tira os materiais (mochila e Kafra) e chama o skill_produce_mix; só dentro desta função, os materiais já
# contam como pagos, o nível das skills passa pelo módulo (Legado), o resultado volta para ele e os efeitos por uso ficam mudos.
path = server / 'src/map/skill.cpp'
text = path.read_text(encoding='utf-8')
if 'bool midgard_changematerial(' not in text:
    head = 'bool skill_produce_mix(map_session_data *sd, uint16 skill_id, t_itemid nameid, int32 slot1, int32 slot2, int32 slot3, int32 qty, int16 produce_idx)\n{\n'
    if text.count(head) != 1:
        sys.exit('skill.cpp: skill_produce_mix não encontrado')
    start = text.index(head) + len(head)
    end = text.index('\n}\n', start)
    body = text[start:end]
    for old, new, count in [
        ('\t\tnum++;\n', '\t\tnum++;\n\t\tif (midgard::alquimia_fazendo()) // Midgard: a Alquimia já tirou os materiais\n\t\t\tcontinue;\n', 1),
        ('pc_additem(sd,&tmp_item,tmp_item.amount,LOG_TYPE_PRODUCE)', 'midgard::alquimia_additem(sd,&tmp_item,tmp_item.amount)', 3),
        ('pc_addfame(*sd, fame)', 'midgard::alquimia_addfame(*sd, fame)', 1),
        ('pc_checkskill(sd', 'midgard::alquimia_checkskill(sd', None),
        ('clif_produceeffect(', 'if (!midgard::alquimia_mudo()) clif_produceeffect(', None),
        ('clif_misceffect(', 'if (!midgard::alquimia_mudo()) clif_misceffect(', None),
        ('clif_msg_skill(', 'if (!midgard::alquimia_mudo()) clif_msg_skill(', None),
    ]:
        found = body.count(old)
        if found == 0 or (count is not None and found != count):
            sys.exit(f'skill.cpp: skill_produce_mix mudou: {found}x {old!r}')
        body = body.replace(old, new)
    text = text[:start] + body + text[end:]
    anchor = 'static uint16 skill_changematerial_count;\n'
    if text.count(anchor) != 1:
        sys.exit('skill.cpp: âncora do Change Material não encontrada')
    text = text.replace(anchor, anchor + '''
// Midgard: chance e quantidades do Change Material para a janela de Alquimia (#895)
bool midgard_changematerial(t_itemid nameid, uint16& rate, const uint16*& qty, const uint16*& qty_rate) {
	for (const s_skill_changematerial_db& it : skill_changematerial_db)
		if (nameid != 0 && it.nameid == nameid) {
			rate = it.rate;
			qty = it.qty;
			qty_rate = it.qty_rate;
			return true;
		}
	return false;
}
''', 1)
    inc = '#include "skill.hpp"\n'
    if text.count(inc) != 1:
        sys.exit('skill.cpp: include não encontrado')
    text = text.replace(inc, inc + '#include "midgard/alquimia.hpp" // Midgard\n', 1)
    path.write_text(text, encoding='utf-8', newline='\n')
# Receitas do admin (#1189): o @reloadskilldb relê o produce_db; as mudanças voltam por cima.
if 'midgard::alquimia_reapply(' not in text:
    anchor = '\tskill_arrow_db.clear();\n\n\tskill_readdb();\n'
    if text.count(anchor) != 1:
        sys.exit('skill.cpp: âncora do skill_reload não encontrada')
    text = text.replace(anchor, anchor + '\tmidgard::alquimia_reapply(); // Midgard: receitas do admin (#1189)\n', 1)
    path.write_text(text, encoding='utf-8', newline='\n')

# Bônus de grade do equipamento comum (DEC-15), junto dos bônus temporários. A grade nativa, que reforça o refino,
# continua só para os itens Gradable: ninguém recebe as duas.
path = server / 'src/map/status.cpp'
text = path.read_text(encoding='utf-8')
grade = '\t\tif( sd->inventory.u.items_inventory[index].enchantgrade > 0 ){\n'


def origin(tabs: int, anchor: str, call: str, after: bool = False) -> tuple:
    """Janela Atributos, "De onde vem" (attributes.hpp): troca a origem logo antes (ou depois) da linha âncora."""
    line, hook = '\t' * tabs + anchor + '\n', '\t' * tabs + f'midgard::{call}; // Midgard: origem do bonus\n'
    both = line + hook if after else hook + line
    return both, line, both


for marker, anchor, block in [
    ('#include "midgard/forge.hpp"', '#include "status.hpp"\n', '#include "status.hpp"\n#include "midgard/forge.hpp" // Midgard\n'),
    ('midgard::forge_bonus(', '\tpc_bonus_script(sd);\n', '\tpc_bonus_script(sd);\n\tmidgard::forge_bonus(*sd); // Midgard: grade do equipamento comum\n'),
    ('#include "midgard/encantador.hpp"', '#include "status.hpp"\n', '#include "status.hpp"\n#include "midgard/encantador.hpp" // Midgard\n'),
    ('midgard::encantador_cala(', '\t\t\t\tcurrent_equip_card_id= c;\n', '\t\t\t\tif (midgard::encantador_cala(*sd, index, c)) // Midgard: linha repetida do Encantador so conta uma vez\n\t\t\t\t\tcontinue;\n\t\t\t\tcurrent_equip_card_id= c;\n'),
    ('#include "midgard/bestiary.hpp"', '#include "status.hpp"\n', '#include "status.hpp"\n#include "midgard/bestiary.hpp" // Midgard\n'),
    ('midgard::bestiary_bonus(', '\tmidgard::forge_bonus(*sd); // Midgard: grade do equipamento comum\n',
     '\tmidgard::forge_bonus(*sd); // Midgard: grade do equipamento comum\n\tmidgard::bestiary_bonus(*sd); // Midgard: Bestiario\n'),
    ('#include "midgard/legacy.hpp"', '#include "status.hpp"\n', '#include "status.hpp"\n#include "midgard/legacy.hpp" // Midgard\n'),
    ('midgard::legacy_bonus(', '\tmidgard::bestiary_bonus(*sd); // Midgard: Bestiario\n',
     '\tmidgard::bestiary_bonus(*sd); // Midgard: Bestiario\n\tmidgard::legacy_bonus(*sd); // Midgard: Legado de classes\n'),
    ('#include "midgard/arsenal.hpp"', '#include "status.hpp"\n', '#include "status.hpp"\n#include "midgard/arsenal.hpp" // Midgard\n'),
    ('midgard::arsenal_bonus(', '\tmidgard::legacy_bonus(*sd); // Midgard: Legado de classes\n',
     '\tmidgard::legacy_bonus(*sd); // Midgard: Legado de classes\n\tmidgard::arsenal_bonus(*sd); // Midgard: Arsenal\n'),
    ('#include "midgard/album.hpp"', '#include "status.hpp"\n', '#include "status.hpp"\n#include "midgard/album.hpp" // Midgard\n'),
    ('midgard::album_bonus(', '\tmidgard::arsenal_bonus(*sd); // Midgard: Arsenal\n',
     '\tmidgard::arsenal_bonus(*sd); // Midgard: Arsenal\n\tmidgard::album_bonus(*sd); // Midgard: Album de Cartas\n'),
    ('#include "midgard/powers.hpp"', '#include "status.hpp"\n', '#include "status.hpp"\n#include "midgard/powers.hpp" // Midgard\n'),
    ('midgard::power_speed(', '\t\t\tval = max( val, -(sd->bonus.speed_rate + sd->bonus.speed_add_rate) );\n',
     '\t\t\tval = max( val, -(sd->bonus.speed_rate + sd->bonus.speed_add_rate) );\n\t\tif( sd )\n\t\t\tval += midgard::power_speed(*sd); // Midgard: poder do Sky Emperor\n'),
    ('#include "midgard/attributes.hpp"', '#include "status.hpp"\n', '#include "status.hpp"\n#include "midgard/attributes.hpp" // Midgard\n'),
    ('#include "midgard/attributes_edit.hpp"', '#include "status.hpp"\n', '#include "status.hpp"\n#include "midgard/attributes_edit.hpp" // Midgard\n'),
    ('midgard::buff_blocked(', '\tif (status_change_isDisabledOnMap(type, map_getmapdata(bl->m)))\n',
     '\tif (bl->type == BL_PC && midgard::buff_blocked(*BL_CAST(BL_PC, bl), type)) // Midgard: buff tirado na janela Atributos\n\t\treturn false;\n\n'
     '\tif (status_change_isDisabledOnMap(type, map_getmapdata(bl->m)))\n'),
    # #379: monstro da arena da Bossnia não fica invencível (NPC_INVINCIBLE do Evil Fanatics; a quest que tira não existe ali).
    ('#include "midgard/bossnia.hpp"', '#include "status.hpp"\n', '#include "status.hpp"\n#include "midgard/bossnia.hpp" // Midgard\n'),
    ('midgard::bossnia_sc_blocked(', '\tif (status_change_isDisabledOnMap(type, map_getmapdata(bl->m)))\n',
     '\tif (bl->type == BL_MOB && midgard::bossnia_sc_blocked(*BL_CAST(BL_MOB, bl), type)) // Midgard: Bossnia (#379)\n\t\treturn false;\n\n'
     '\tif (status_change_isDisabledOnMap(type, map_getmapdata(bl->m)))\n'),
    ('midgard::attributes_changed(', '\t\t\tclif_updatestatus(*sd, SP_AP);\n#endif\n\t} else if( bl->type == BL_HOM ) {\n',
     '\t\t\tclif_updatestatus(*sd, SP_AP);\n#endif\n\t\tmidgard::attributes_changed(*sd); // Midgard: janela Atributos\n\t} else if( bl->type == BL_HOM ) {\n'),
    # Campo de Treino (#499): o golpe que mataria o dummy "Imortal" enche a vida dele de novo.
    ('#include "midgard/treino.hpp"', '#include "status.hpp"\n', '#include "status.hpp"\n#include "midgard/treino.hpp" // Midgard\n'),
    ('midgard::treino_immortal(', '\tif ((uint32)hp >= status->hp) {\n\t\tif (flag&2) return 0;\n',
     '\tif (target->type == BL_MOB && hp > 0 && (uint32)hp >= status->hp && midgard::treino_immortal(*BL_CAST(BL_MOB, target))) { // Midgard: Campo de Treino\n'
     '\t\tstatus->hp = status->max_hp;\n\t\tif ((uint32)hp >= status->hp)\n\t\t\thp = status->hp - 1;\n\t}\n\n'
     '\tif ((uint32)hp >= status->hp) {\n\t\tif (flag&2) return 0;\n'),
    # Campo de Treino: vida ×N acima de 2 bi fica numa reserva que enche a barra; o dano do golpe é o real.
    ('midgard::treino_reserve(', '\tif (target->type == BL_MOB && hp > 0 && (uint32)hp >= status->hp && midgard::treino_immortal(*BL_CAST(BL_MOB, target))) { // Midgard: Campo de Treino\n',
     '\tif (target->type == BL_MOB && hp > 0 && (uint32)hp >= status->hp) // Midgard: Campo de Treino, reserva de vida\n\t\tmidgard::treino_reserve(*BL_CAST(BL_MOB, target), hp);\n'
     '\tif (target->type == BL_MOB && hp > 0 && (uint32)hp >= status->hp && midgard::treino_immortal(*BL_CAST(BL_MOB, target))) { // Midgard: Campo de Treino\n'),
    # Dungeons próprias (#1415): a vida de verdade (64 bits, com piso por etapa) é a do motor; a barra do monstro mostra a proporção.
    ('#include "midgard/dungeon_motor.hpp"', '#include "status.hpp"\n', '#include "status.hpp"\n#include "midgard/dungeon_motor.hpp" // Midgard\n'),
    ('midgard::dungeon_golpe(', '\tif (target->type == BL_MOB && hp > 0 && (uint32)hp >= status->hp) // Midgard: Campo de Treino, reserva de vida\n',
     '\tif (target->type == BL_MOB && hp > 0) // Midgard: dungeons próprias\n\t\thp = midgard::dungeon_golpe(src, *BL_CAST(BL_MOB, target), hp);\n'
     '\tif (target->type == BL_MOB && hp > 0 && (uint32)hp >= status->hp) // Midgard: Campo de Treino, reserva de vida\n'),
    # Abismo (#1828): o golpe acima de 2.147.483.647 chega inteiro ao motor das nossas dungeons. Entrada própria: o vendor já tem a linha de cima.
    (', hp, hp == INT_MAX ? dhp : 0', '\t\thp = midgard::dungeon_golpe(src, *BL_CAST(BL_MOB, target), hp);\n',
     '\t\thp = midgard::dungeon_golpe(src, *BL_CAST(BL_MOB, target), hp, hp == INT_MAX ? dhp : 0); // Midgard: inteiro\n'),
    # Arcanos (#1830): o tipo do golpe (The High Priestess) e a cura (The Temperance, The Hanged Man, The Hermit).
    ('dhp : 0, skill_id); // Midgard: inteiro', 'hp, hp == INT_MAX ? dhp : 0); // Midgard: inteiro\n', 'hp, hp == INT_MAX ? dhp : 0, skill_id); // Midgard: inteiro\n'),
    ('midgard::dungeon_cura(', '\tint32 hp = (int32)cap_value(hhp,INT_MIN,INT_MAX);\n', '\thhp = midgard::dungeon_cura(*bl, hhp); // Midgard: Arcanos do Abismo\n\tint32 hp = (int32)cap_value(hhp,INT_MIN,INT_MAX);\n'),
    # Abismo (#1828): a cicatriz tira vida máxima, depois do teto do jogo. São dois lugares: o cálculo inteiro e o refeito por um buff.
    ('midgard::dungeon_cicatriz(*sd) / 100; // Midgard: base', '// ----- SP MAX CALCULATION -----\n',
     '\tbase_status->max_hp -= static_cast<uint64>(base_status->max_hp) * midgard::dungeon_cicatriz(*sd) / 100; // Midgard: base\n\n// ----- SP MAX CALCULATION -----\n'),
    ('midgard::dungeon_cicatriz(*sd) / 100; // Midgard: buff', '\t\t\t\tstatus->max_hp = umin(status->max_hp,(uint32)battle_config.max_hp);\n',
     '\t\t\t\tstatus->max_hp = umin(status->max_hp,(uint32)battle_config.max_hp);\n\t\t\tstatus->max_hp -= static_cast<uint64>(status->max_hp) * midgard::dungeon_cicatriz(*sd) / 100; // Midgard: buff\n'),
    # Cabeça de orc (#1740): o status não tem ícone no status.yml, e o jogador não via que ainda durava. A faixa 20000-22999 é a nossa (como a da mesa.cpp);
    # fica fora do StatusRelevantBLTypes, que para número fora da tabela já responde BL_PC.
    ('static_cast<efst_type>( 22917 )', '\t\tif( status->icon == EFST_BLANK ){\n\t\t\tcontinue;\n',
     '\t\tif( status->type == SC_ORCISH ){ // Midgard (#1740): icone proprio, o do BuffBar.js\n\t\t\tstatus->icon = static_cast<efst_type>( 22917 );\n\t\t\tcontinue;\n\t\t}\n\n'
     '\t\tif( status->icon == EFST_BLANK ){\n\t\t\tcontinue;\n'),
    origin(1, '// Parse equipment', 'trace_begin(*sd)'),
    origin(2, 'base_status->def += sd->inventory_data[index]->def;', 'trace_source(*sd, midgard::TRACE_ITEM, index)'),
    origin(3, 'sd->bonus.arrow_atk += sd->inventory_data[index]->atk;', 'trace_source(*sd, midgard::TRACE_ITEM, index)'),
    origin(3, 'run_script(combo->bonus, 0, sd->id, 0);', 'trace_source(*sd, midgard::TRACE_COMBO, -1, combo->id)'),
    origin(1, 'base_status->def += (refinedef+50)/100;', 'trace_source(*sd, midgard::TRACE_REFINE)'),
    origin(4, 'current_equip_card_id= c;', 'trace_source(*sd, midgard::TRACE_CARD, index, c)', after=True),
    origin(4, 'current_equip_opt_index = j;', 'trace_source(*sd, midgard::TRACE_OPTION, index, opt_id)', after=True),
    origin(3, 'std::shared_ptr<item_data> data = item_db.find(sc->getSCE(SC_ITEMSCRIPT)->val1);', 'trace_source(*sd, midgard::TRACE_TEMP)'),
    origin(4, 'run_script( scdb->script, 0, sd->id, 0 );', 'trace_source(*sd, midgard::TRACE_BUFF, -1, scdb->skill_id)'),
    origin(1, 'skill_lua_bonus(sd);', 'trace_source(*sd, midgard::TRACE_SKILL)'),
    origin(1, 'if( sd->pd ) { // Pet Bonus', 'trace_source(*sd, midgard::TRACE_PET)'),
    origin(1, '// param_bonus now holds card bonuses.', 'trace_end(*sd)'),
    ('enchantgrade > 0 && sd->inventory_data[index]->flag.gradable ){ // Midgard', grade,
     grade.replace(' ){', ' && sd->inventory_data[index]->flag.gradable ){ // Midgard')),
]:
    if marker in text:
        continue
    if text.count(anchor) != 1:
        sys.exit(f'status.cpp: âncora não encontrada ou repetida: {anchor!r}')
    text = text.replace(anchor, block, 1)
path.write_text(text, encoding='utf-8', newline='\n')

add_once(custom / 'script_def.inc', 'BUILDIN_DEF(getitemuid', '''
// Midgard: identidade e alteração de item no lugar (M0-14)
BUILDIN_DEF(getitemuid, "i?"),
BUILDIN_DEF(getitemidxbyuid, "s?"),
BUILDIN_DEF(setitemidx, "iiiiiiiiirrr?"),
''')
add_once(custom / 'script.inc', 'buildin_midgard_item', '''
/*==========================================
 * Midgard: identidade de item e alteração no lugar. Marker: buildin_midgard_item
 *------------------------------------------*/

/// getitemuid(<índice da mochila>{, <char id>}) -> "<unique_id>"; "0" empilhável sem id; "" sem item
BUILDIN_FUNC(getitemuid)
{
	map_session_data* sd;
	if (!script_charid2sd(3, sd)) {
		script_pushconststr(st, "");
		return SCRIPT_CMD_FAILURE;
	}
	script_pushstrcopy(st, midgard::item_uid(sd, script_getnum(st, 2)).c_str());
	return SCRIPT_CMD_SUCCESS;
}

/// getitemidxbyuid("<unique_id>"{, <char id>}) -> índice da mochila (como @inventorylist_idx) ou -1
BUILDIN_FUNC(getitemidxbyuid)
{
	map_session_data* sd;
	if (!script_charid2sd(3, sd)) {
		script_pushint(st, -1);
		return SCRIPT_CMD_FAILURE;
	}
	script_pushint(st, midgard::item_index_by_uid(sd, strtoull(script_getstr(st, 2), nullptr, 10)));
	return SCRIPT_CMD_SUCCESS;
}

/// setitemidx(<índice>, <identificado>, <refino>, <atributo>, <carta1>, <carta2>, <carta3>, <carta4>, <grade>,
///            <RandomIDArray>, <RandomValueArray>, <RandomParamArray>{, <char id>})
/// Altera o próprio equipamento (mesma ordem do getitem4, sem id e quantidade). Mantém unique_id,
/// bound, favorito, prazo de aluguel e, se equipado, reequipa na mesma posição. -> 1 ok, 0 recusado
BUILDIN_FUNC(setitemidx)
{
	map_session_data* sd;
	if (!script_charid2sd(14, sd)) {
		script_pushint(st, 0);
		return SCRIPT_CMD_FAILURE;
	}
	const int32 idx = script_getnum(st, 2);
	if (idx < 0 || idx >= MAX_INVENTORY || sd->inventory_data[idx] == nullptr || sd->inventory.u.items_inventory[idx].nameid == 0) {
		ShowWarning("buildin_setitemidx: índice %d sem item (CID: %u).\\n", idx, sd->status.char_id);
		script_pushint(st, 0);
		return SCRIPT_CMD_SUCCESS;
	}
	item& it = sd->inventory.u.items_inventory[idx];
	const int32 refine = script_getnum(st, 4), grade = script_getnum(st, 10);
	if (itemdb_isstackable2(sd->inventory_data[idx]) || it.amount != 1 || it.equipSwitch != 0
		|| refine < 0 || refine > MAX_REFINE || grade < 0 || grade > MAX_ENCHANTGRADE || !midgard::can_reequip(sd, idx)) {
		ShowWarning("buildin_setitemidx: item %u no índice %d recusado (empilhável, em troca rápida ou valor fora do limite; CID: %u).\\n",
			it.nameid, idx, sd->status.char_id);
		script_pushint(st, 0);
		return SCRIPT_CMD_SUCCESS;
	}
	item next = it;
	next.identify = script_getnum(st, 3) ? 1 : 0;
	next.refine = static_cast<char>(refine);
	next.attribute = script_getnum(st, 5) ? 1 : 0;
	for (int32 k = 0; k < MAX_SLOTS; k++)
		next.card[k] = script_getnum(st, 6 + k);
	next.enchantgrade = static_cast<uint8>(grade);
	memset(next.option, 0, sizeof(next.option));
	if (!script_getitem_randomoption(st, sd, &next, "setitemidx", 11)) {
		script_pushint(st, 0);
		return SCRIPT_CMD_FAILURE;
	}
	const uint32 equip = it.equip;
	log_pick_pc(sd, LOG_TYPE_SCRIPT, -1, &it);
	if (equip)
		pc_unequipitem(sd, idx, 2 | 4);
	it.identify = next.identify;
	it.refine = next.refine;
	it.attribute = next.attribute;
	memcpy(it.card, next.card, sizeof(it.card));
	it.enchantgrade = next.enchantgrade;
	memcpy(it.option, next.option, sizeof(it.option));
	midgard::item_uid(sd, idx); // kit inicial sem id ganha um agora
	midgard::item_touched(it.unique_id);
	clif_delitem(*sd, idx, 1, 3);
	log_pick_pc(sd, LOG_TYPE_SCRIPT, 1, &it);
	clif_additem(sd, idx, 1, 0);
	if (equip)
		pc_equipitem(sd, idx, equip);
	script_pushint(st, 1);
	return SCRIPT_CMD_SUCCESS;
}
''')

# Item recriado por NPC herda a origem (Lixeira e companions, #40 e #41).
add_once(custom / 'script_def.inc', 'BUILDIN_DEF(midgard_inherit', '''
// Midgard: item recriado por NPC
BUILDIN_DEF(midgard_inherit, "si"),
''')
add_once(custom / 'script.inc', 'buildin_midgard_inherit', '''
/* Midgard: item recriado por NPC. Marker: buildin_midgard_inherit */
#include "../map/midgard/midgard.hpp"

/// midgard_inherit "<unique_id antigo>", <item>; -> o proximo getitem desse equipamento herda a origem do antigo
BUILDIN_FUNC(midgard_inherit)
{
	midgard::item_inherit(strtoull(script_getstr(st, 2), nullptr, 10), script_getnum(st, 3));
	return SCRIPT_CMD_SUCCESS;
}
''')

# Observatório: dinheiro que o NPC guarda fora do personagem (saldo do Mercado).
add_once(custom / 'script_def.inc', 'BUILDIN_DEF(midgard_transfer', '''
// Midgard: Observatorio
BUILDIN_DEF(midgard_transfer, ""),
BUILDIN_DEF(midgard_account_zeny, "ii"),
''')
add_once(custom / 'script.inc', 'buildin_midgard_obs', '''
/* Midgard: Observatorio. Marker: buildin_midgard_obs */
#include "../map/midgard/observatory.hpp"

/// midgard_transfer; -> a proxima mudanca de Zeny do jogador e transferencia, nao ganho/gasto
BUILDIN_FUNC(midgard_transfer)
{
	map_session_data* sd = map_id2sd(st->rid);
	if (sd != nullptr)
		midgard::obs_transfer(*sd);
	return SCRIPT_CMD_SUCCESS;
}

/// midgard_account_zeny <account id>, <valor>; -> ganho (> 0) ou gasto (< 0) que nao passou pelo Zeny
BUILDIN_FUNC(midgard_account_zeny)
{
	npc_data* nd = map_id2nd(st->oid);
	midgard::obs_account_zeny(script_getnum(st, 2), script_getnum64(st, 3), nd != nullptr ? nd->exname : "", map_id2sd(st->rid));
	return SCRIPT_CMD_SUCCESS;
}
''')
# Checkout que já tinha a versão anterior deste bloco.
inc = custom / 'script.inc'
body = inc.read_text(encoding='utf-8')
inc.write_text(body.replace('script_getnum64(st, 3), nd != nullptr ? nd->exname : "");',
                            'script_getnum64(st, 3), nd != nullptr ? nd->exname : "", map_id2sd(st->rid));'),
               encoding='utf-8', newline='\n')
# Checkout que já tinha o setitemidx sem o registro de item alterado.
body = inc.read_text(encoding='utf-8')
if 'midgard::item_touched(' not in body:
    old = '\tmidgard::item_uid(sd, idx); // kit inicial sem id ganha um agora\n'
    if body.count(old) != 1:
        sys.exit('script.inc: âncora do setitemidx não encontrada')
    inc.write_text(body.replace(old, old + '\tmidgard::item_touched(it.unique_id);\n'), encoding='utf-8', newline='\n')
# Checkout com o setitemidx que derrubava a munição.
body = inc.read_text(encoding='utf-8')
for old, new in [('|| refine < 0 || refine > MAX_REFINE || grade < 0 || grade > MAX_ENCHANTGRADE) {', '|| refine < 0 || refine > MAX_REFINE || grade < 0 || grade > MAX_ENCHANTGRADE || !midgard::can_reequip(sd, idx)) {'), ('pc_unequipitem(sd, idx, 2);', 'pc_unequipitem(sd, idx, 2 | 4);')]:
    if new not in body:
        if body.count(old) != 1:
            sys.exit(f'script.inc: âncora do setitemidx não encontrada: {old}')
        body = body.replace(old, new)
# Regra dos afixos (épico 84): o setitemidx não põe afixo em costume ou shadow nem cria repetido; tirar pode sempre.
if 'midgard::affix_refuse(' not in body:
    for old, new in [('BUILDIN_FUNC(setitemidx)\n', '#include "../map/midgard/affix_rule.hpp"\nBUILDIN_FUNC(setitemidx)\n'),
                     ('\tconst uint32 equip = it.equip;\n\tlog_pick_pc(sd, LOG_TYPE_SCRIPT, -1, &it);\n',
                      '\tif (midgard::affix_refuse(*sd->inventory_data[idx], it, next) != 0) { // afixo em costume/shadow ou repetido (#1350)\n'
                      '\t\tscript_pushint(st, 0);\n\t\treturn SCRIPT_CMD_SUCCESS;\n\t}\n'
                      '\tconst uint32 equip = it.equip;\n\tlog_pick_pc(sd, LOG_TYPE_SCRIPT, -1, &it);\n')]:
        if body.count(old) != 1:
            sys.exit(f'script.inc: âncora do setitemidx não encontrada: {old}')
        body = body.replace(old, new)
inc.write_text(body, encoding='utf-8', newline='\n')
print('midgard aplicado em', server)
