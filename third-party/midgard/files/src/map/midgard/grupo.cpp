// Midgard -- Grupo de personagens da conta, F0 (#786). Ver grupo.hpp.

#include "grupo.hpp"

#include <algorithm>
#include <cstdlib>
#include <cstring>
#include <sstream>
#include <string>
#include <unordered_map>
#include <unordered_set>
#include <vector>

#include <common/core.hpp>
#include <common/malloc.hpp>
#include <common/showmsg.hpp>
#include <common/socket.hpp>
#include <common/sql.hpp>
#include <common/strlib.hpp>
#include <common/timer.hpp>
#include <common/utils.hpp>
#include <config/core.hpp>
#include <config/packets.hpp>

#include "../chrif.hpp"
#include "../clif.hpp"
#include "../intif.hpp"
#include "../script.hpp"
#include "../storage.hpp"
#include "../map.hpp"
#include "../party.hpp"
#include "../pc.hpp"
#include "../pc_groups.hpp"
#include "../population_engine.hpp"
#include "../status.hpp"
#include "../unit.hpp"
#include "../autocaca/autocaca.hpp"
#include "armario.hpp"
#include "midgard.hpp"
#include "observatory.hpp"  // ui_reply
#include "ponte.hpp"

namespace midgard {

namespace {

constexpr int32 GM_LEVEL = 99;  ///< F0 é teste técnico: só GM.
constexpr size_t MAX_MEMBROS = 12;  ///< Teto da party nativa.

/// Grupo = personagens que dividem uma conexão. Chave: char_id de quem abriu o grupo.
std::unordered_map<uint32, std::vector<uint32>> g_grupos;
/// char_id -> chave do grupo.
std::unordered_map<uint32, uint32> g_de;
/// Quem tem a conexão de cada grupo (chave -> char_id). Não dá para deduzir pelo fd: na espera de logout depois de um
/// combate (`prevent_logout`, clif_quitsave) o rAthena zera o fd de quem saiu e só o tira do jogo 10 s depois; o grupo
/// achava que era um membro saindo e deixava os outros soltos no mundo, sem grupo (2026-12-17).
std::unordered_map<uint32, uint32> g_dono;
/// char_id carregando sem client -> char_id de quem pediu.
std::unordered_map<uint32, uint32> g_carregando;
/// Contas ligadas (F1, #787): conta interna do personagem -> conta principal. Lidas uma vez de `midgard_grupo_conta`; só mudam
/// com o jogo parado (tools/grupo_contas.py), e `@grupo contas` relê.
std::unordered_map<uint32, uint32> g_principal;
/// Conta principal -> contas internas ligadas a ela.
std::unordered_map<uint32, std::vector<uint32>> g_ligadas;
bool g_principal_lido = false;

void ler_contas() {
	const size_t antes = g_principal_lido ? g_principal.size() : SIZE_MAX;
	g_principal.clear();
	g_ligadas.clear();
	// Lida no init do Midgard, logo depois de migrar o schema (antes dos módulos): ninguém precisa ler no meio de outra
	// consulta (mesmo handle de SQL). Sem a tabela, fica vazia.
	g_principal_lido = true;
	if (SQL_ERROR == Sql_QueryStr(mmysql_handle, "SELECT `account_id`, `principal_id` FROM `midgard_grupo_conta`")) {
		Sql_ShowDebug(mmysql_handle);
		return;
	}
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		char* a = nullptr;
		char* p = nullptr;
		Sql_GetData(mmysql_handle, 0, &a, nullptr);
		Sql_GetData(mmysql_handle, 1, &p, nullptr);
		if (a != nullptr && p != nullptr) {
			const uint32 aid = std::strtoul(a, nullptr, 10), pid = std::strtoul(p, nullptr, 10);
			g_principal[aid] = pid;
			g_ligadas[pid].push_back(aid);
		}
	}
	Sql_FreeResult(mmysql_handle);
	if (g_principal.size() != antes)   // relida a cada janela aberta: só fala quando muda
		ShowInfo("Midgard grupo: %zu conta(s) ligada(s).\n", g_principal.size());
}

/// Personagens online da mesma conta principal (a própria principal e as contas ligadas a ela), menos `fora`.
std::vector<map_session_data*> online_da_principal(uint32 principal, const map_session_data* fora) {
	std::vector<map_session_data*> out;
	auto pega = [&](uint32 aid) {
		map_session_data* s = map_id2sd(aid);
		if (s != nullptr && s != fora && s->state.active)
			out.push_back(s);
	};
	pega(principal);
	if (auto it = g_ligadas.find(principal); it != g_ligadas.end())
		for (uint32 aid : it->second)
			pega(aid);
	return out;
}

/// Variável de conta local (`#nome`, não `##nome`).
const char* var_de_conta(int64 reg) {
	const char* nome = get_str(script_getvarid(reg));
	return nome != nullptr && nome[0] == '#' && nome[1] != '#' ? nome : nullptr;
}

/// Uma variável mudando nos outros personagens da mesma principal (evita propagar de volta).
bool g_propagando = false;

/// Acabou de receber a conexão: no próximo LoadEndAck recebe o resto da ficha (grupo_map_loaded).
std::unordered_set<uint32> g_trocou;

void say(int32 fd, const std::string& text) {
	if (fd > 0)
		clif_displaymessage(fd, ("Grupo: " + text).c_str());
}

/// Quem do grupo tem a conexão agora (fd > 0), ou nullptr.
map_session_data* com_conexao(uint32 chave) {
	auto it = g_grupos.find(chave);
	if (it == g_grupos.end())
		return nullptr;
	for (uint32 cid : it->second)
		if (map_session_data* s = map_charid2sd(cid); s != nullptr && s->fd > 0)
			return s;
	return nullptr;
}

void avisar_widget(map_session_data* quem, const std::string& texto = "mudou");


/// Modo do membro (#789), guardado no personagem (MG_GRUPO_MODO): o que ele faz quando você não o controla.
enum e_modo : int32 { MODO_SEGUIR = 0, MODO_SOLO = 1, MODO_PARADO = 2 };
int32 modo_de(map_session_data& s) {
	const int64 v = pc_readglobalreg(&s, add_str("MG_GRUPO_MODO"));
	return v >= MODO_SEGUIR && v <= MODO_PARADO ? static_cast<int32>(v) : MODO_SEGUIR;
}

uint32 chave_de(const map_session_data& sd) {
	auto it = g_de.find(sd.status.char_id);
	return it == g_de.end() ? 0 : it->second;
}

/// #803 (subgrupos): quem o membro segue, guardado no personagem (MG_GRUPO_SEGUE = char_id; 0 = quem você controla).
uint32 segue_cid(map_session_data& s) {
	const int64 v = pc_readglobalreg(&s, add_str("MG_GRUPO_SEGUE"));
	return v > 0 ? static_cast<uint32>(v) : 0;
}

/// Quem `s` segue agora: o membro escolhido, se estiver no grupo, no mesmo mapa e de pé; senão quem tem a conexão. Dois que
/// se seguem: o 2º (quem é seguido por quem ele segue) volta para você. nullptr = sem dono.
map_session_data* seguido(map_session_data& s, map_session_data* dono) {
	const uint32 alvo = segue_cid(s);
	if (alvo == 0 || alvo == s.status.char_id || dono == nullptr || alvo == dono->status.char_id)
		return dono;
	map_session_data* m = map_charid2sd(static_cast<int32>(alvo));
	if (m == nullptr || chave_de(*m) == 0 || chave_de(*m) != chave_de(s) || m->m != s.m || pc_isdead(m) || !m->state.active || m->prev == nullptr)
		return dono;
	if (m->fd == 0 && segue_cid(*m) == s.status.char_id)
		return dono;   // um segue o outro: não andam em roda
	return m;
}

/// Membro carregado do grupo de `sd` pelo nome (sem caixa) ou char_id.
map_session_data* achar_membro(const map_session_data& sd, const std::string& alvo) {
	const uint32 chave = chave_de(sd);
	auto it = g_grupos.find(chave);
	if (chave == 0 || it == g_grupos.end() || alvo.empty())
		return nullptr;
	const bool numero = alvo.find_first_not_of("0123456789") == std::string::npos;
	for (uint32 cid : it->second) {
		map_session_data* s = map_charid2sd(cid);
		if (s == nullptr)
			continue;
		if (numero ? s->status.char_id == std::strtoul(alvo.c_str(), nullptr, 10) : !strcmpi(s->status.name, alvo.c_str()))
			return s;
	}
	return nullptr;
}

void garantir_tique();
void salvar_grupo(map_session_data& dono);

void entrar_no_grupo(map_session_data& lider, uint32 cid) {
	garantir_tique();
	uint32 chave = chave_de(lider);
	if (chave == 0) {
		chave = lider.status.char_id;
		g_grupos[chave].push_back(chave);
		g_de[chave] = chave;
	}
	if (lider.fd > 0)
		g_dono[chave] = lider.status.char_id;
	auto& lista = g_grupos[chave];
	if (std::find(lista.begin(), lista.end(), cid) == lista.end())
		lista.push_back(cid);
	g_de[cid] = chave;
}

void sair_do_grupo(uint32 cid) {
	auto de = g_de.find(cid);
	if (de == g_de.end())
		return;
	const uint32 chave = de->second;
	g_de.erase(de);
	auto it = g_grupos.find(chave);
	if (it == g_grupos.end())
		return;
	auto& lista = it->second;
	lista.erase(std::remove(lista.begin(), lista.end(), cid), lista.end());
	if (lista.size() <= 1) {
		for (uint32 resto : lista)
			g_de.erase(resto);
		g_grupos.erase(it);
		g_dono.erase(chave);
	}
}

/// Põe um membro sem client ao lado de `lider`. Personagem sem client não manda o "mapa carregado" (LoadEndAck):
/// o servidor faz por ele, como o rAthena faz com as lojas do @autotrade.
bool colocar(map_session_data& membro, map_session_data& lider) {
	if (membro.fd != 0 || !membro.state.active)
		return false;
	int16 x = lider.x, y = lider.y;
	if (!map_search_freecell(&lider, lider.m, &x, &y, 2, 2, 1)) {
		x = lider.x;
		y = lider.y;
	}
	if (pc_setpos(&membro, lider.mapindex, x, y, CLR_TELEPORT) != SETPOS_OK)
		return false;
	if (membro.prev == nullptr)
		clif_parse_LoadEndAck(0, &membro);
	if (membro.prev == nullptr)
		return false;
	unit_setdir(&membro, unit_getdir(&lider));  // nasce virado para o mesmo lado de quem chamou
	return true;
}

TIMER_FUNC(grupo_quit_timer) {
	map_session_data* s = map_charid2sd(static_cast<int32>(data));
	if (s == nullptr || s->fd != 0 || !s->state.active)
		return 0;
	// #820: quem tem a conexão grava o grupo sem ele. O grupo_on_quit não grava mais: o sair_do_grupo daqui vem antes do
	// map_quit, e lá ele já não acha o grupo. Membros tirados voltavam no próximo login. Com o dono saindo (logout), os
	// outros já saíram do grupo antes deste timer e nada é gravado: o grupo volta, como deve.
	const uint32 chave = chave_de(*s);
	map_session_data* dono = chave != 0 ? com_conexao(chave) : nullptr;
	sair_do_grupo(s->status.char_id);
	if (dono != nullptr && dono != s) {
		salvar_grupo(*dono);
		avisar_widget(dono);
	}
	s->state.autotrade = 0;
	ShowInfo("Midgard grupo: %s (char %u) sai do jogo.\n", s->status.name, s->status.char_id);
	map_quit(s);
	return 0;
}

void tirar_do_jogo(uint32 cid) {
	add_timer(gettick() + 1, grupo_quit_timer, 0, static_cast<intptr_t>(cid));
}

/// #806: no 1º mapa de cada login, o personagem que você controla usa o perfil de jogo do Auto Caça (a troca marca o dela).
std::unordered_set<uint32> g_papel_login;

/// Motivo para não trocar agora ("" = pode).
std::string impedimento(const map_session_data& s) {
	if (!s.state.active || s.prev == nullptr || s.state.warping || s.state.changemap)
		return std::string(s.status.name) + " está entrando no mapa.";
	if (s.npc_id != 0)
		return std::string(s.status.name) + " está falando com um NPC.";
	if (s.state.trading || s.trade_partner.id != 0)
		return std::string(s.status.name) + " está numa troca.";
	if (s.state.storage_flag)
		return std::string(s.status.name) + " está com a Kafra aberta.";
	if (s.state.vending || s.state.buyingstore)
		return std::string(s.status.name) + " está com loja aberta.";
	// Conjurando não impede (#789, pedido do usuário): a magia segue no servidor e termina; o client novo só não vê a barra.
	if (s.chatID != 0)
		return std::string(s.status.name) + " está numa sala de chat.";
	return "";
}

/// Visual e ficha curta do personagem para o client trocar o "eu" (GrupoTroca.js).
std::string visual(const map_session_data& s) {
	const view_data& vd = s.vd;
	std::ostringstream o;
	o << s.id << ' ' << s.status.char_id << ' ' << int(s.status.sex) << ' ' << vd.look[LOOK_BASE] << ' ' << vd.look[LOOK_HAIR] << ' '
	  << vd.look[LOOK_HAIR_COLOR] << ' ' << vd.look[LOOK_CLOTHES_COLOR] << ' ' << vd.look[LOOK_WEAPON] << ' ' << vd.look[LOOK_SHIELD] << ' '
	  << vd.look[LOOK_HEAD_BOTTOM] << ' ' << vd.look[LOOK_HEAD_TOP] << ' ' << vd.look[LOOK_HEAD_MID] << ' ' << vd.look[LOOK_ROBE] << ' '
	  << vd.look[LOOK_BODY2] << ' ' << s.status.base_level << ' ' << s.status.job_level << ' ' << s.status.zeny << ' ' << int(unit_getdir(&s)) << ' ' << int(s.head_dir) << ' ' << s.status.name;
	return o.str();
}

/// A troca de verdade. Roda num timer: o clif_parse que leu o @grupo continua no laço com o sd antigo.
TIMER_FUNC(grupo_troca_timer) {
	map_session_data* cur = map_charid2sd(id);
	map_session_data* nxt = map_charid2sd(static_cast<int32>(data));
	if (cur == nullptr || nxt == nullptr || cur->fd <= 0)
		return 0;
	const int32 fd = cur->fd;
	std::string why = nxt->fd != 0 ? std::string(nxt->status.name) + " já está com uma conexão." : "";
	if (why.empty() && chave_de(*cur) != chave_de(*nxt))
		why = std::string(nxt->status.name) + " não é do seu grupo.";
	if (why.empty() && (!nxt->state.pc_loaded || pc_isdead(nxt)))
		why = std::string(nxt->status.name) + (pc_isdead(nxt) ? " está morto." : " ainda está carregando.");
	if (why.empty() && nxt->m != cur->m)
		why = "Os dois precisam estar no mesmo mapa (@grupo chamar).";
	if (why.empty())
		why = impedimento(*cur);
	if (why.empty() && nxt->prev == nullptr && nxt->state.active)
		clif_parse_LoadEndAck(0, nxt);   // teleportado sem client e ainda "chegando": termina a chegada agora (#789)
	if (why.empty())
		why = impedimento(*nxt);
	if (!why.empty()) {
		avisar_widget(cur, "erro Não troquei: " + why);
		return 0;
	}

	// #789: o de quem fica sem client o tique religa no modo dele. #823: o de quem você vai controlar continua caçando, agora
	// como o seu bot e ainda no perfil de membro (o client pergunta se troca para o seu perfil); sem bot, ele fica parado.
	// #835: em Seguir com um seguido escolhido, o bot dele continua atrás do seguido com você no controle
	// #867: o time segue o seu estado. Quem estava em Seguir herda o do personagem que você deixa (caçando = continua;
	// parado = para). Solo é independente: se caçava sozinho, continua (deixar um parado e trocar para outro que caça).
	// Em cidade (zona segura, inclui o arpg_hub) a troca nunca deixa bot ligado; a fila do grupo só vai junto se estava
	// andando (as viagens do próprio bot, como o preparo, contam como andando).
	const bool eu_cacando = autocaca_em_ciclo(static_cast<int32>(cur->status.char_id));
	const map_data* nmd = map_getmapdata(nxt->m);
	const bool cidade = nmd != nullptr && nmd->getMapFlag(MF_TOWN);
	bool continua = false;
	if ((modo_de(*nxt) == MODO_SEGUIR && !eu_cacando) || cidade)
		autocaca_grupo_parar(nxt);
	else
		continua = autocaca_grupo_assumir(nxt, modo_de(*nxt) == MODO_SEGUIR && segue_cid(*nxt) != 0);
	const bool fila_grupo = autocaca_gfila_largar(cur);   // #842: a fila do grupo vai junto com o controle (#867: só a que anda)
	autocaca_grupo_parar(cur);
	unit_stop_walking(cur, USW_FIXPOS);
	unit_stop_attack(cur);
	if (!continua) {
		unit_stop_walking(nxt, USW_FIXPOS);
		unit_stop_attack(nxt);
	}

	// Kafra (#796): quem sai grava o que mudou (Auto Store mexe nela fechada); quem entra recarrega do banco depois disso.
	if (cur->storage.dirty)
		storage_storagesave(cur);

	// A conexão muda de dono. Ofuscação de pacote, língua e o grupo de GM seguem a conexão.
	const int32 grupo_gm = cur->group_id;
	cur->fd = 0;
	cur->group_id = 0;
	pc_group_pc_load(cur);
	nxt->fd = fd;
	nxt->group_id = grupo_gm;
	pc_group_pc_load(nxt);
#ifdef PACKET_OBFUSCATION
	nxt->cryptKey = cur->cryptKey;
#endif
	nxt->langtype = cur->langtype;
	nxt->client_tick = cur->client_tick;
	nxt->idletime = last_tick;
	nxt->state.autotrade = 0;
	session[fd]->session_data = nxt;
	ponte_rebind(fd, *nxt);  // as janelas continuam falando por pacote
	// A cópia da Kafra do novo dono é a do login dele: pode estar velha. O pedido vai depois do salvar acima (mesma conexão
	// com o char-server, em ordem); o rAthena recusa sozinho se a Kafra dele estiver aberta ou com mudança não salva.
	if (!nxt->storage.dirty && !nxt->storage.status)
		intif_storage_request(nxt, TABLE_STORAGE, 0, STOR_MODE_ALL);

	// Client: novo AID (ZC_AID, 0x283), novo "eu" e mapa recarregado com a ficha inteira do novo.
	WFIFOHEAD(fd, 6);
	WFIFOW(fd, 0) = 0x283;
	WFIFOL(fd, 2) = nxt->id;
	WFIFOSET(fd, 6);
	clif_displaymessage(fd, ("@@event grupo troca " + visual(*nxt)).c_str());
	nxt->state.connect_new = 1;
	g_trocou.insert(nxt->status.char_id);
	g_dono[chave_de(*nxt)] = nxt->status.char_id;
	g_papel_login.insert(nxt->status.char_id);   // o 1º mapa dele não mexe no papel: a troca decide
	if (!continua)
		autocaca_papel(nxt, "jogo");   // #806: quem você assume usa o perfil de jogo; caçando, continua no de membro até a resposta
	ShowInfo("Midgard grupo: conexão %d passou de %s (char %u) para %s (char %u).\n", fd, cur->status.name, cur->status.char_id,
		nxt->status.name, nxt->status.char_id);
	if (pc_setpos(nxt, nxt->mapindex, nxt->x, nxt->y, CLR_OUTSIGHT) != SETPOS_OK)
		ShowWarning("Midgard grupo: pc_setpos falhou depois da troca para %s.\n", nxt->status.name);
	if (fila_grupo)
		autocaca_gfila_continuar(nxt);   // #842: o bot de quem você assume continua a fila do grupo (mesma parada, ou a próxima)
	return 0;
}

/// #864: limite de diferença de nível no grupo (config `grupo.nivel_dif`, 0 = sem limite). Só vale para chamar alguém novo:
/// `limite` = false na volta do grupo ao entrar no jogo (quem já era do grupo continua, mesmo que passe do limite).
std::string carregar(map_session_data& sd, const std::string& alvo, bool limite = true) {
	ler_contas();   // Ligar à conta de novo cria outra conta interna (a de antes foi apagada no Desligar): o cache ficaria velho
	if (g_carregando.size() > 4)
		return "espere os que estão carregando.";
	const uint32 chave = chave_de(sd);
	if (chave != 0 && g_grupos[chave].size() >= MAX_MEMBROS)
		return "o grupo já tem " + std::to_string(MAX_MEMBROS) + " personagens.";
	const bool numero = !alvo.empty() && alvo.find_first_not_of("0123456789") == std::string::npos;
	char esc[NAME_LENGTH * 2 + 1];
	Sql_EscapeStringLen(mmysql_handle, esc, alvo.c_str(), std::min(alvo.size(), size_t(NAME_LENGTH)));
	const std::string onde = numero ? "c.`char_id` = " + std::to_string(std::strtoul(alvo.c_str(), nullptr, 10)) : "c.`name` = '" + std::string(esc) + "'";
	if (SQL_ERROR == Sql_Query(mmysql_handle,
			"SELECT c.`char_id`, c.`account_id`, c.`name`, c.`sex`, l.`sex`, c.`base_level` FROM `char` c LEFT JOIN `login` l ON l.`account_id` = c.`account_id` WHERE %s LIMIT 1",
			onde.c_str())) {
		Sql_ShowDebug(mmysql_handle);
		return "erro ao ler o personagem no banco.";
	}
	if (SQL_SUCCESS != Sql_NextRow(mmysql_handle)) {
		Sql_FreeResult(mmysql_handle);
		return "personagem não encontrado: " + alvo + ".";
	}
	char* v = nullptr;
	Sql_GetData(mmysql_handle, 0, &v, nullptr);
	const uint32 cid = std::strtoul(v, nullptr, 10);
	Sql_GetData(mmysql_handle, 1, &v, nullptr);
	const uint32 aid = std::strtoul(v, nullptr, 10);
	Sql_GetData(mmysql_handle, 2, &v, nullptr);
	const std::string nome = v != nullptr ? v : "";
	Sql_GetData(mmysql_handle, 3, &v, nullptr);
	char sexo = v != nullptr ? v[0] : 'U';
	if (sexo != 'M' && sexo != 'F') {
		Sql_GetData(mmysql_handle, 4, &v, nullptr);
		sexo = v != nullptr ? v[0] : 'U';
	}
	Sql_GetData(mmysql_handle, 5, &v, nullptr);
	const int32 nivel = v != nullptr ? std::atoi(v) : 0;
	Sql_FreeResult(mmysql_handle);

	if (sexo != 'M' && sexo != 'F')
		return "não consegui saber o sexo de " + nome + ".";
	if (aid == sd.status.account_id)
		return nome + " é da mesma conta de login que você. O rAthena deixa um personagem por conta no mapa: use \"Ligar à conta\" "
			"na ficha dele, na janela do Grupo, e escolha o personagem de novo depois da seleção.";
	if (map_session_data* solto = map_charid2sd(cid); solto != nullptr && solto->fd == 0 && chave_de(*solto) == 0 && !g_carregando.count(cid)
			&& conta_principal(solto->status.account_id) == conta_de(sd)) {
		// Ficou no mundo sem grupo (o dono saiu durante a espera de logout, antes desta correção): volta para o grupo na hora.
		entrar_no_grupo(sd, cid);
		salvar_grupo(sd);
		autocaca_grupo_parar(solto);
		colocar(*solto, sd);
		avisar_widget(&sd, "ok " + nome + " voltou para o grupo.");
		ShowInfo("Midgard grupo: %s adotou %s (char %u), que estava no mundo sem grupo.\n", sd.status.name, nome.c_str(), cid);
		return "carregando " + nome + "...";
	}
	if (map_charid2sd(cid) != nullptr || g_carregando.count(cid))
		return nome + " já está no jogo.";
	if (const int64 lim = config_int("grupo", "nivel_dif", 0); limite && lim > 0 && nivel > 0) {
		// faixa do grupo de agora: quem você controla e quem está com você
		int32 menor = sd.status.base_level, maior = sd.status.base_level;
		if (auto it = g_grupos.find(chave); it != g_grupos.end())
			for (uint32 outro : it->second)
				if (map_session_data* s = map_charid2sd(outro); s != nullptr) {
					menor = std::min<int32>(menor, s->status.base_level);
					maior = std::max<int32>(maior, s->status.base_level);
				}
		if (std::max(maior, nivel) - std::min(menor, nivel) > lim) {
			const int64 de = std::max<int64>(1, maior - lim), ate = menor + lim;
			return nome + " (Nv " + std::to_string(nivel) + ") não pode entrar: o limite é de " + std::to_string(lim)
				+ " níveis de diferença no grupo" + (de <= ate ? ", e hoje entra quem tem do Nv " + std::to_string(de) + " ao "
				+ std::to_string(ate) + "." : ", e o grupo de agora já passa disso.");
		}
	}
	if (map_id2sd(aid) != nullptr || chrif_search(aid) != nullptr)
		return "a conta de " + nome + " já tem um personagem no jogo.";
	if (auto it = g_grupos.find(chave); it != g_grupos.end())
		for (uint32 outro : it->second)
			if (map_session_data* s = map_charid2sd(outro); s != nullptr && s->status.account_id == aid)
				return "já há um personagem dessa conta no grupo.";
	if (!chrif_isconnected())
		return "char-server desconectado.";

	map_session_data* nsd = nullptr;
	CREATE(nsd, map_session_data, 1);
	new (nsd) map_session_data();
	pc_setnewpc(nsd, aid, cid, 0, gettick(), sexo == 'F' ? SEX_FEMALE : SEX_MALE, 0);
	nsd->state.autotrade = 1;  // caminho do autotrade: o char-server entrega a ficha sem login; vira 0 na troca
	// Contas ligadas (#795, #796): o que é da conta principal e ainda está só na memória vai para o banco antes de o novo
	// membro ler. Mesma conexão com o char-server, então a gravação chega antes do pedido de carga.
	for (map_session_data* s : online_da_principal(conta_principal(aid), nullptr)) {
		intif_saveregistry(s);
		if (s->storage.dirty && !s->storage.status)
			storage_storagesave(s);
	}
	g_carregando[cid] = sd.status.char_id;
	chrif_authreq(nsd, true);
	ShowInfo("Midgard grupo: %s (char %u) pediu %s (char %u, conta %u) sem client.\n", sd.status.name, sd.status.char_id, nome.c_str(), cid, aid);
	return "carregando " + nome + "...";
}

std::string lista(map_session_data& sd) {
	const uint32 chave = chave_de(sd);
	auto it = g_grupos.find(chave);
	if (chave == 0 || it == g_grupos.end())
		return "você ainda não tem grupo. Use @grupo carregar <nome>.";
	std::string out = std::to_string(it->second.size()) + " personagem(ns):";
	for (uint32 cid : it->second) {
		map_session_data* s = map_charid2sd(cid);
		if (s == nullptr) {
			out += "\n  char " + std::to_string(cid) + ": fora do jogo";
			continue;
		}
		out += "\n  " + std::string(s->status.name) + " (" + job_name(s->status.class_) + " " + std::to_string(s->status.base_level) + ") "
			+ map_getmapdata(s->m)->name + " " + std::to_string(s->x) + "," + std::to_string(s->y) + " HP " + std::to_string(s->battle_status.hp) + "/"
			+ std::to_string(s->battle_status.max_hp) + (s->fd > 0 ? "  <- você" : "  (sem client)");
	}
	return out;
}

// ---------------------------------------------------------------- ações (comando @grupo e widget @grupoui)

/// Troca para `alvo` (nome ou char_id do grupo). "" = pedida; senão o motivo.
std::string acao_trocar(map_session_data& sd, const std::string& alvo) {
	map_session_data* nxt = achar_membro(sd, alvo);
	if (nxt == &sd)
		return "você já está com esse personagem.";
	if (nxt == nullptr)
		return "não achei " + alvo + " no seu grupo.";
	add_timer(gettick() + 1, grupo_troca_timer, static_cast<int32>(sd.status.char_id), static_cast<intptr_t>(nxt->status.char_id));
	return "";
}

int32 acao_chamar(map_session_data& sd, uint32 so = 0) {
	int32 n = 0;
	if (auto it = g_grupos.find(chave_de(sd)); it != g_grupos.end())
		for (uint32 cid : it->second)
			if (map_session_data* s = map_charid2sd(cid); s != nullptr && s != &sd && s->fd == 0 && (so == 0 || cid == so)) {
				autocaca_grupo_parar(s);
				n += colocar(*s, sd) ? 1 : 0;
			}
	return n;
}

/// #811: "Ligar à conta". Só anota o pedido em #MG_GRUPO_LIGAR$ (na conta principal): quem faz é o char-server na próxima
/// lista da seleção (grupo_contas::ligar_pendentes), com o personagem fora do mapa. O client volta à seleção logo depois.
std::string acao_ligar(map_session_data& sd, uint32 cid) {
	const uint32 p = conta_de(sd);
	if (cid == 0 || map_charid2sd(static_cast<int32>(cid)) != nullptr)
		return "Esse personagem está no jogo: só dá para ligar quem está fora.";
	if (SQL_ERROR == Sql_Query(mmysql_handle, "SELECT `name`, `online`, `delete_date` FROM `char` WHERE `char_id` = %u AND `account_id` = %u", cid, p)) {
		Sql_ShowDebug(mmysql_handle);
		return "Erro ao ler o personagem.";
	}
	std::string nome;
	bool ok = false;
	if (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		char* d[3] = {};
		for (int32 i = 0; i < 3; ++i)
			Sql_GetData(mmysql_handle, i, &d[i], nullptr);
		nome = d[0] != nullptr ? d[0] : "";
		ok = d[1] != nullptr && d[1][0] == '0' && d[2] != nullptr && d[2][0] == '0';
	}
	Sql_FreeResult(mmysql_handle);
	if (nome.empty())
		return "Esse personagem não está na sua conta principal.";
	if (!ok)
		return nome + " está no jogo ou marcado para apagar.";
	if (SQL_SUCCESS == Sql_Query(mmysql_handle, "SELECT 1 FROM `midgard_grupo_conta` WHERE `char_id` = %u", cid) && Sql_NumRows(mmysql_handle) > 0) {
		Sql_FreeResult(mmysql_handle);
		return nome + " já tem conta ligada.";
	}
	Sql_FreeResult(mmysql_handle);
	const char* atual = pc_readaccountregstr(&sd, add_str("#MG_GRUPO_LIGAR$"));
	std::string lista = atual != nullptr ? atual : "";
	const std::string c = std::to_string(cid);
	if (("," + lista + ",").find("," + c + ",") == std::string::npos)
		lista += (lista.empty() ? "" : ",") + c;
	pc_setaccountregstr(&sd, add_str("#MG_GRUPO_LIGAR$"), lista.c_str());
	return "";
}

/// Saída de emergência (pedido do usuário, 2026-12-17): "Desligar da conta" devolve um personagem de conta ligada à conta
/// principal, para jogar com ele do jeito normal (seleção de personagem). Anota em #MG_GRUPO_DESLIGAR$; quem faz é o
/// char-server na próxima lista da seleção (grupo_contas::desligar_pendentes). Tira o personagem do grupo salvo (#MG_GRUPO$).
/// `alvo` = nome ou char_id. Devolve "" e o nome em `nome`, ou o motivo.
std::string acao_desligar(map_session_data& sd, const std::string& alvo, std::string& nome) {
	const uint32 p = conta_de(sd);
	const bool numero = !alvo.empty() && alvo.find_first_not_of("0123456789") == std::string::npos;
	char esc[NAME_LENGTH * 2 + 1];
	Sql_EscapeStringLen(mmysql_handle, esc, alvo.c_str(), std::min(alvo.size(), size_t(NAME_LENGTH)));
	const std::string onde = numero ? "c.`char_id` = " + std::to_string(std::strtoul(alvo.c_str(), nullptr, 10)) : "c.`name` = '" + std::string(esc) + "'";
	if (SQL_ERROR == Sql_Query(mmysql_handle, "SELECT c.`char_id`, c.`name`, c.`online` FROM `char` c JOIN `midgard_grupo_conta` g "
			"ON g.`account_id` = c.`account_id` AND g.`char_id` = c.`char_id` WHERE g.`principal_id` = %u AND %s LIMIT 1", p, onde.c_str())) {
		Sql_ShowDebug(mmysql_handle);
		return "Erro ao ler o personagem.";
	}
	uint32 cid = 0;
	bool online = false;
	if (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		char* d[3] = {};
		for (int32 i = 0; i < 3; ++i)
			Sql_GetData(mmysql_handle, i, &d[i], nullptr);
		cid = d[0] != nullptr ? std::strtoul(d[0], nullptr, 10) : 0;
		nome = d[1] != nullptr ? d[1] : "";
		online = d[2] != nullptr && d[2][0] != '0';
	}
	Sql_FreeResult(mmysql_handle);
	if (cid == 0)
		return "Não achei esse personagem nas contas ligadas da sua conta principal.";
	if (online || map_charid2sd(static_cast<int32>(cid)) != nullptr)
		return nome + " está no jogo: tire do grupo primeiro (ele sai do mundo) e tente de novo.";
	const std::string c = std::to_string(cid);
	const char* atual = pc_readaccountregstr(&sd, add_str("#MG_GRUPO_DESLIGAR$"));
	std::string lista = atual != nullptr ? atual : "";
	if (("," + lista + ",").find("," + c + ",") == std::string::npos)
		lista += (lista.empty() ? "" : ",") + c;
	pc_setaccountregstr(&sd, add_str("#MG_GRUPO_DESLIGAR$"), lista.c_str());
	// Fora do grupo salvo: no próximo login ele não é chamado (estaria na mesma conta de quem entra).
	const char* salvo = pc_readaccountregstr(&sd, add_str("#MG_GRUPO$"));
	std::string novo;
	std::istringstream in(salvo != nullptr ? salvo : "");
	for (std::string tok; std::getline(in, tok, ',');)
		if (!tok.empty() && tok != c)
			novo += (novo.empty() ? "" : ",") + tok;
	pc_setaccountregstr(&sd, add_str("#MG_GRUPO$"), novo.c_str());
	return "";
}

/// #810: quem você controla vai até um membro (mapa e posição dele). Os outros vêm junto pelo tique (troca de mapa).
/// Sem custo por enquanto (decisão pendente do usuário). Respeita os mapas: sair de mapa sem warp (MF_NOWARP, ou
/// MF_NOTELEPORT no mesmo mapa) e entrar em mapa que não aceita warp (MF_NOWARPTO), a não ser com a permissão de GM.
std::string acao_ir(map_session_data& sd, uint32 cid) {
	map_session_data* m = cid != 0 ? achar_membro(sd, std::to_string(cid)) : nullptr;
	if (m == nullptr || m == &sd)
		return "Escolha outro personagem do grupo.";
	if (m->prev == nullptr || !m->state.active)
		return std::string(m->status.name) + " está entrando no mapa.";
	if (pc_isdead(&sd))
		return "Você está caído.";
	const bool livre = pc_has_permission(&sd, PC_PERM_WARP_ANYWHERE);
	if (!livre && m->m == sd.m && map_getmapflag(sd.m, MF_NOTELEPORT))
		return "Este mapa não deixa teleportar.";
	if (!livre && m->m != sd.m && map_getmapflag(sd.m, MF_NOWARP))
		return "Não dá para sair deste mapa por teleporte.";
	if (!livre && map_getmapflag(m->m, MF_NOWARPTO))
		return std::string("O mapa de ") + m->status.name + " não aceita teleporte.";
	int16 x = m->x, y = m->y;
	if (!map_search_freecell(m, m->m, &x, &y, 2, 2, 1)) {
		x = m->x;
		y = m->y;
	}
	if (pc_setpos(&sd, m->mapindex, x, y, CLR_TELEPORT) != SETPOS_OK)
		return "Não deu para ir até lá.";
	return "";
}

/// #792: a ordem da barra (e das teclas). `cids` = char_ids do grupo na ordem nova; quem faltar fica no fim, como estava.
bool acao_ordem(map_session_data& sd, const std::string& cids) {
	auto it = g_grupos.find(chave_de(sd));
	if (it == g_grupos.end())
		return false;
	std::vector<uint32> nova;
	std::istringstream in(cids);
	for (std::string tok; std::getline(in, tok, ',');) {
		const uint32 cid = std::strtoul(tok.c_str(), nullptr, 10);
		if (std::find(it->second.begin(), it->second.end(), cid) != it->second.end() && std::find(nova.begin(), nova.end(), cid) == nova.end())
			nova.push_back(cid);
	}
	for (uint32 cid : it->second)
		if (std::find(nova.begin(), nova.end(), cid) == nova.end())
			nova.push_back(cid);
	it->second = nova;
	return true;
}

/// Tira do jogo (salva antes) quem está sem client: `alvo` nome/char_id ou "todos". Devolve quantos.
size_t acao_soltar(map_session_data& sd, const std::string& alvo) {
	std::vector<uint32> sair;
	if (alvo == "todos") {
		if (auto it = g_grupos.find(chave_de(sd)); it != g_grupos.end())
			for (uint32 cid : it->second)
				if (map_session_data* s = map_charid2sd(cid); s != nullptr && s->fd == 0)
					sair.push_back(cid);
	} else if (map_session_data* s = achar_membro(sd, alvo); s != nullptr && s->fd == 0) {
		sair.push_back(s->status.char_id);
	}
	for (uint32 cid : sair) {
		map_session_data* s = map_charid2sd(cid);
		if (s != nullptr && s->status.party_id != 0 && s->status.party_id == sd.status.party_id)
			party_leave(*s, false);   // #802: solto do grupo, sai da party dele também
		tirar_do_jogo(cid);
	}
	return sair.size();
}

std::string jesc(const char* s) {
	std::string out;
	for (const char* p = s; p != nullptr && *p != '\0'; ++p) {
		if (*p == '"' || *p == '\\')
			out += '\\';
		if (static_cast<unsigned char>(*p) >= 0x20)
			out += *p;
	}
	return out;
}

/// Estado para o widget: {"me":cid,"g":[membros],"c":[personagens da conta principal fora do grupo]}.
/// Membro: [cid,"nome",classe,base,job,hp,hpmax,sp,spmax,"mapa",controlado,morto]
/// Personagem: [cid,"nome",classe,base,online,pode] (pode = 0 quando a conta de login dele já tem alguém no mapa).
/// Ficha de um membro para a janela do Grupo (#792). Só leitura.
/// {"cid","nome","classe","base","job","st":[STR..LUK],"tr":[POW..CRT],"hp","hpm","sp","spm","peso","pesom","zeny",
///  "mapa","x","y","bexp":permil,"jexp":permil,"eq":[[pos,item,refino]],"sk":[[id,nivel]],"modo","bot":"..."}
std::string ficha_json(map_session_data& s) {
	const mmo_charstatus& c = s.status;
	auto permil = [](t_exp v, t_exp next) { return next > 0 ? static_cast<int32>(std::min<t_exp>(1000, v * 1000 / next)) : 1000; };
	std::ostringstream o;
	o << "{\"cid\":" << c.char_id << ",\"nome\":\"" << jesc(c.name) << "\",\"classe\":" << c.class_ << ",\"base\":" << c.base_level
	  << ",\"job\":" << c.job_level << ",\"st\":[" << c.str << ',' << c.agi << ',' << c.vit << ',' << c.int_ << ',' << c.dex << ',' << c.luk
	  << "],\"tr\":[" << c.pow << ',' << c.sta << ',' << c.wis << ',' << c.spl << ',' << c.con << ',' << c.crt << "],\"hp\":"
	  << s.battle_status.hp << ",\"hpm\":" << s.battle_status.max_hp << ",\"sp\":" << s.battle_status.sp << ",\"spm\":" << s.battle_status.max_sp
	  << ",\"peso\":" << s.weight / 10 << ",\"pesom\":" << s.max_weight / 10 << ",\"zeny\":" << c.zeny << ",\"mapa\":\"" << map_getmapdata(s.m)->name
	  << "\",\"x\":" << s.x << ",\"y\":" << s.y << ",\"bexp\":" << permil(c.base_exp, pc_nextbaseexp(&s)) << ",\"jexp\":"
	  << permil(c.job_exp, pc_nextjobexp(&s)) << ",\"eq\":[";
	const int32 vagas[] = { EQI_HAND_R, EQI_HAND_L, EQI_HEAD_TOP, EQI_HEAD_MID, EQI_HEAD_LOW, EQI_ARMOR, EQI_GARMENT, EQI_SHOES, EQI_ACC_L, EQI_ACC_R };
	bool primeiro = true;
	int16 visto = -1;
	for (int32 v : vagas) {
		const int16 i = s.equip_index[v];
		if (i < 0 || i >= MAX_INVENTORY || (v == EQI_HAND_L && i == visto))
			continue;
		if (v == EQI_HAND_R)
			visto = i;
		const item& it = s.inventory.u.items_inventory[i];
		if (it.nameid == 0)
			continue;
		o << (primeiro ? "" : ",") << '[' << v << ',' << it.nameid << ',' << int(it.refine) << ']';
		primeiro = false;
	}
	o << "],\"sk\":[";
	primeiro = true;
	for (const s_skill& k : c.skill) {
		if (k.id == 0 || k.lv == 0 || k.flag != SKILL_FLAG_PERMANENT)
			continue;
		o << (primeiro ? "" : ",") << '[' << k.id << ',' << int(k.lv) << ']';
		primeiro = false;
	}
	const char* bot = s.fd == 0 ? autocaca_estado(static_cast<int32>(c.char_id)) : "";
	o << "],\"modo\":" << modo_de(s) << ",\"bot\":\"" << jesc(bot != nullptr ? bot : "") << "\"}";
	return o.str();
}

/// #822: ficha de quem está fora do grupo (fora do mundo), lida do banco, só leitura: o que foi salvo da última vez. Só
/// personagens da mesma conta principal. Sem peso (não fica no banco): -1. Devolve "" se não achar.
std::string ficha_banco(map_session_data& sd, uint32 cid) {
	const std::string contas = contas_sql(conta_de(sd));
	if (SQL_ERROR == Sql_Query(mmysql_handle, "SELECT `char_id`, `name`, `class`, `base_level`, `job_level`, `str`, `agi`, `vit`, `int`, `dex`, `luk`, "
			"`pow`, `sta`, `wis`, `spl`, `con`, `crt`, `hp`, `max_hp`, `sp`, `max_sp`, `zeny`, `last_map`, `last_x`, `last_y`, `base_exp`, `job_exp` "
			"FROM `char` WHERE `char_id` = %u AND `account_id` IN (%s) LIMIT 1", cid, contas.c_str())) {
		Sql_ShowDebug(mmysql_handle);
		return "";
	}
	if (SQL_SUCCESS != Sql_NextRow(mmysql_handle)) {
		Sql_FreeResult(mmysql_handle);
		return "";
	}
	char* d[27] = {};
	for (int32 i = 0; i < 27; ++i)
		Sql_GetData(mmysql_handle, i, &d[i], nullptr);
	auto num = [&](int32 i) { return d[i] != nullptr ? std::string(d[i]) : std::string("0"); };
	const uint16 classe = static_cast<uint16>(std::strtoul(num(2).c_str(), nullptr, 10));
	const uint32 base = std::strtoul(num(3).c_str(), nullptr, 10), job = std::strtoul(num(4).c_str(), nullptr, 10);
	const t_exp bexp = std::strtoull(num(25).c_str(), nullptr, 10), jexp = std::strtoull(num(26).c_str(), nullptr, 10);
	auto permil = [](t_exp v, t_exp next) { return next > 0 ? static_cast<int32>(std::min<t_exp>(1000, v * 1000 / next)) : 1000; };
	std::ostringstream o;
	o << "{\"cid\":" << num(0) << ",\"nome\":\"" << jesc(d[1]) << "\",\"classe\":" << classe << ",\"base\":" << base << ",\"job\":" << job
	  << ",\"st\":[" << num(5) << ',' << num(6) << ',' << num(7) << ',' << num(8) << ',' << num(9) << ',' << num(10) << "],\"tr\":["
	  << num(11) << ',' << num(12) << ',' << num(13) << ',' << num(14) << ',' << num(15) << ',' << num(16) << "],\"hp\":" << num(17)
	  << ",\"hpm\":" << num(18) << ",\"sp\":" << num(19) << ",\"spm\":" << num(20) << ",\"peso\":-1,\"pesom\":-1,\"zeny\":" << num(21)
	  << ",\"mapa\":\"" << jesc(d[22]) << "\",\"x\":" << num(23) << ",\"y\":" << num(24)
	  << ",\"bexp\":" << permil(bexp, job_db.get_baseExp(classe, base)) << ",\"jexp\":" << permil(jexp, job_db.get_jobExp(classe, job)) << ",\"eq\":[";
	Sql_FreeResult(mmysql_handle);
	// Equipamento: a posição do banco é a máscara EQP; a janela usa a vaga EQI. Arma de duas mãos vale uma vez.
	const std::pair<int32, int32> vagas[] = { { EQP_HAND_R, EQI_HAND_R }, { EQP_HAND_L, EQI_HAND_L }, { EQP_HEAD_TOP, EQI_HEAD_TOP },
		{ EQP_HEAD_MID, EQI_HEAD_MID }, { EQP_HEAD_LOW, EQI_HEAD_LOW }, { EQP_ARMOR, EQI_ARMOR }, { EQP_GARMENT, EQI_GARMENT },
		{ EQP_SHOES, EQI_SHOES }, { EQP_ACC_L, EQI_ACC_L }, { EQP_ACC_R, EQI_ACC_R } };
	bool primeiro = true;
	if (SQL_SUCCESS == Sql_Query(mmysql_handle, "SELECT `nameid`, `refine`, `equip` FROM `inventory` WHERE `char_id` = %u AND `equip` <> 0", cid)) {
		while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
			char* e[3] = {};
			for (int32 i = 0; i < 3; ++i)
				Sql_GetData(mmysql_handle, i, &e[i], nullptr);
			const int32 pos = e[2] != nullptr ? std::atoi(e[2]) : 0;
			for (const auto& [eqp, eqi] : vagas)
				if (pos & eqp) {
					o << (primeiro ? "" : ",") << '[' << eqi << ',' << (e[0] != nullptr ? e[0] : "0") << ',' << (e[1] != nullptr ? e[1] : "0") << ']';
					primeiro = false;
					break;   // a 1ª vaga da máscara (duas mãos, os dois acessórios de uma vez: uma linha só)
				}
		}
	}
	Sql_FreeResult(mmysql_handle);
	o << "],\"sk\":[";
	primeiro = true;
	if (SQL_SUCCESS == Sql_Query(mmysql_handle, "SELECT `id`, `lv` FROM `skill` WHERE `char_id` = %u AND `lv` > 0 AND `flag` = 0", cid)) {
		while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
			char* k[2] = {};
			Sql_GetData(mmysql_handle, 0, &k[0], nullptr);
			Sql_GetData(mmysql_handle, 1, &k[1], nullptr);
			o << (primeiro ? "" : ",") << '[' << (k[0] != nullptr ? k[0] : "0") << ',' << (k[1] != nullptr ? k[1] : "0") << ']';
			primeiro = false;
		}
	}
	Sql_FreeResult(mmysql_handle);
	o << "],\"modo\":0,\"bot\":\"\",\"banco\":1}";
	return o.str();
}

/// Aparência para o desenho do personagem (CharSprite): [sexo, cabelo, cor do cabelo, cor da roupa, body2, arma, escudo, baixo, topo, meio, capa].
std::string aparencia(const map_session_data& s) {
	const view_data& v = s.vd;
	std::ostringstream o;
	o << '[' << int(s.status.sex) << ',' << v.look[LOOK_HAIR] << ',' << v.look[LOOK_HAIR_COLOR] << ',' << v.look[LOOK_CLOTHES_COLOR] << ','
	  << v.look[LOOK_BODY2] << ',' << v.look[LOOK_WEAPON] << ',' << v.look[LOOK_SHIELD] << ',' << v.look[LOOK_HEAD_BOTTOM] << ','
	  << v.look[LOOK_HEAD_TOP] << ',' << v.look[LOOK_HEAD_MID] << ',' << v.look[LOOK_ROBE] << ",\"" << armario_pilha_de(s.status.char_id) << "\"]";   // camadas do Armário (#1297)
	return o.str();
}

/// #828: zeny, slots da mochila (usados, total) e peso / peso máximo (em unidades do jogo) para a barra do Grupo.
std::string mochila(const map_session_data& s) {
	int32 usados = 0;
	for (int32 i = 0; i < MAX_INVENTORY; ++i)
		if (s.inventory.u.items_inventory[i].nameid != 0)
			++usados;
	const int32 total = s.status.inventory_slots > 0 ? s.status.inventory_slots : MAX_INVENTORY;
	return std::to_string(s.status.zeny) + "," + std::to_string(usados) + "," + std::to_string(total) + "," + std::to_string(s.weight / 10) + ","
		+ std::to_string(s.max_weight / 10);
}

std::string estado_json(map_session_data& sd, bool conta = true) {
	std::string g, c;
	std::vector<uint32> membros;
	if (auto it = g_grupos.find(chave_de(sd)); it != g_grupos.end())
		membros = it->second;
	else
		membros.push_back(sd.status.char_id);
	std::unordered_set<uint32> contas_no_mapa;
	for (uint32 cid : membros) {
		map_session_data* s = map_charid2sd(cid);
		if (s == nullptr)
			continue;
		contas_no_mapa.insert(s->status.account_id);
		const status_data& st = s->battle_status;
		g += std::string(g.empty() ? "" : ",") + "[" + std::to_string(cid) + ",\"" + jesc(s->status.name) + "\"," + std::to_string(s->status.class_) + ","
			+ std::to_string(s->status.base_level) + "," + std::to_string(s->status.job_level) + "," + std::to_string(st.hp) + "," + std::to_string(st.max_hp)
			+ "," + std::to_string(st.sp) + "," + std::to_string(st.max_sp) + ",\"" + jesc(map_getmapdata(s->m)->name) + "\"," + (s->fd > 0 ? "1" : "0") + ","
			+ (pc_isdead(s) ? "1" : "0") + "," + std::to_string(modo_de(*s)) + ",\"" + jesc(s->fd > 0 ? "" : autocaca_estado(cid)) + "\"," + aparencia(*s) + ","
			+ (s->status.account_id == conta_de(*s) ? "1" : "0") + "," + std::to_string(segue_cid(*s)) + "," + mochila(*s) + "]";   // #813: líder na principal; #803: quem segue; #828: zeny, mochila, peso
	}
	if (conta)
		ler_contas();   // lista completa (janela aberta): relê as contas ligadas; Ligar/Desligar mudam elas na seleção, no char-server
	const std::string contas = contas_sql(conta_de(sd));
	if (!conta) {
		// barra do grupo (#792): a cada poucos segundos, sem ir ao banco
	} else if (SQL_SUCCESS == Sql_Query(mmysql_handle, "SELECT `char_id`, `account_id`, `name`, `class`, `base_level`, `online`, `job_level`, "
			"IF(`sex`='F',0,1), `hair`, `hair_color`, `clothes_color`, `body`, `weapon`, `shield`, `head_bottom`, `head_top`, `head_mid`, `robe`, `last_map` "
			"FROM `char` WHERE `account_id` IN (%s) ORDER BY %s`base_level` DESC, `char_id`", contas.c_str(), ordem_sql(sd).c_str())) {
		while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
			char* d[19] = {};
			for (int32 i = 0; i < 19; ++i)
				Sql_GetData(mmysql_handle, i, &d[i], nullptr);
			const uint32 cid = std::strtoul(d[0], nullptr, 10), aid = std::strtoul(d[1], nullptr, 10);
			if (std::find(membros.begin(), membros.end(), cid) != membros.end())
				continue;
			std::string look = "[";
			for (int32 i = 7; i <= 17; ++i)
				look += std::string(i > 7 ? "," : "") + (d[i] != nullptr ? d[i] : "0");
			look += ",\"" + armario_pilha_de(cid) + "\"]";   // camadas do Armário (#1297)
			c += std::string(c.empty() ? "" : ",") + "[" + std::to_string(cid) + ",\"" + jesc(d[2]) + "\"," + d[3] + "," + d[4] + "," + (d[5][0] != '0' ? "1" : "0")
				+ "," + (contas_no_mapa.count(aid) ? "0" : "1") + "," + d[6] + "," + look + ",\"" + jesc(d[18]) + "\"]";
		}
		Sql_FreeResult(mmysql_handle);
	} else {
		Sql_ShowDebug(mmysql_handle);
	}
	const party_data* p = sd.status.party_id ? party_search(sd.status.party_id) : nullptr;
	const int32 volta = pc_readaccountreg(&sd, add_str("#MG_GRUPO_SEMVOLTA")) ? 0 : 1;
	return "{\"me\":" + std::to_string(sd.status.char_id) + ",\"g\":[" + g + "],\"c\":[" + c + "],\"o\":{\"volta\":" + std::to_string(volta)
		+ ",\"exp\":" + std::to_string(p != nullptr ? int(p->party.exp) : 0) + ",\"party\":" + std::to_string(p != nullptr ? 1 : 0)
		+ ",\"nivel\":" + std::to_string(config_int("grupo", "nivel_dif", 0))   // #864
		+ ",\"revive\":" + std::to_string(pc_readaccountreg(&sd, add_str("#MG_GRUPO_REVIVE")) ? 1 : 0) + "}}";   // #869
}

/// O grupo mudou (alguém entrou ou saiu): o widget de quem tem a conexão pede o estado de novo.
void avisar_widget(map_session_data* quem, const std::string& texto) {
	if (quem != nullptr && quem->fd > 0)
		clif_displaymessage(quem->fd, ("@@event grupoui " + texto).c_str());
}

/// Membro recém-carregado: espera terminar de carregar (até ~5 s) e põe ao lado de quem pediu, nascendo de novo com o visual certo.
std::unordered_map<uint32, int32> g_espera;
TIMER_FUNC(grupo_colocar_timer) {
	map_session_data* s = map_charid2sd(id);
	map_session_data* lider = map_charid2sd(static_cast<int32>(data));
	if (s == nullptr || s->fd != 0 || lider == nullptr || lider->fd <= 0) {
		g_espera.erase(static_cast<uint32>(id));
		return 0;
	}
	if (!s->state.pc_loaded && ++g_espera[s->status.char_id] < 25) {
		add_timer(gettick() + 200, grupo_colocar_timer, id, data);
		return 0;
	}
	g_espera.erase(s->status.char_id);
	const bool perto = colocar(*s, *lider);
	avisar_widget(lider, std::string(perto ? "ok " : "erro ") + s->status.name
		+ (perto ? " entrou ao seu lado." : " entrou, mas não consegui pôr ao seu lado: use ⤓ para chamar."));
	return 0;
}

/// Vai para perto de quem você controla (2 células), a pé.
void andar_ate(map_session_data& s, map_session_data& dono) {
	if (s.ud.walktimer != INVALID_TIMER || distance_bl(&s, &dono) <= 3)
		return;
	int16 x = dono.x, y = dono.y;
	if (map_search_freecell(&dono, dono.m, &x, &y, 2, 2, 1))
		unit_walktoxy(&s, x, y, 0);
}

/// Party nativa do grupo (#802): todos na mesma party, com quem você controla de líder. Assim a janela de party mostra o grupo,
/// a EXP segue a regra da party e o suporte do Auto Caça ("grupo", "líder") reconhece todos. Criar, entrar, sair e trocar
/// líder são pedidos ao char-server (respostas assíncronas): o tique pede um passo por vez e confere no seguinte.
///   - quem você controla sem party: cria "Grupo <nome>" (nome já usado: "Grupo <char_id>");
///   - membro em outra party: sai dela; sem party: entra na sua;
///   - líder diferente de quem você controla: passa a liderança.
std::unordered_map<uint32, std::pair<int32, t_tick>> g_party_criar;   // char_id -> (tentativas, quando)
void cuidar_party(map_session_data& dono, const std::vector<uint32>& membros) {
	if (dono.party_creating || dono.party_joining)
		return;
	if (dono.status.party_id == 0) {
		auto& [tent, quando] = g_party_criar[dono.status.char_id];
		if (tent >= 3 || (tent > 0 && DIFF_TICK(gettick(), quando) < 10000))
			return;
		std::string nome = tent == 0 ? std::string("Grupo ") + dono.status.name : "Grupo " + std::to_string(dono.status.char_id);
		char buf[NAME_LENGTH];
		safestrncpy(buf, nome.c_str(), sizeof(buf));
		++tent;
		quando = gettick();
		party_create(dono, buf, 0, 0);
		return;
	}
	g_party_criar.erase(dono.status.char_id);
	party_data* p = party_search(dono.status.party_id);
	if (p == nullptr)
		return;
	bool todos = true;
	for (uint32 cid : membros) {
		map_session_data* s = map_charid2sd(cid);
		if (s == nullptr || s == &dono || s->fd != 0 || !s->state.active || s->prev == nullptr)
			continue;
		if (s->status.party_id == dono.status.party_id)
			continue;
		todos = false;
		if (s->party_creating || s->party_joining)
			continue;
		if (s->status.party_id != 0)
			party_leave(*s, false);              // a party antiga dele (a resposta chega depois; o próximo tique o põe na sua)
		else
			party_join(*s, dono.status.party_id);
	}
	if (!todos)
		return;
	int32 lider = -1, eu = -1;
	for (int32 i = 0; i < MAX_PARTY; ++i) {
		if (p->party.member[i].account_id == 0)
			continue;
		if (p->party.member[i].leader)
			lider = i;
		if (p->data[i].sd == &dono)
			eu = i;
	}
	// Sem o líder de agora online não dá para avisar a troca (o rAthena usa o sd dele): fica como está.
	if (eu >= 0 && lider >= 0 && lider != eu && p->data[lider].sd != nullptr)
		party_changeleader(nullptr, &dono, p);
}

/// Membro em Seguir longe de quem você controla: desde quando (o tique o traz depois de LONGE_MS).
std::unordered_map<uint32, t_tick> g_longe;
constexpr int32 LONGE_CELULAS = 16;   // fora da tela, mais ou menos
constexpr t_tick LONGE_MS = 4000;

/// Tique do grupo (#789), a cada 1 s: cada membro sem client faz o que o modo dele manda.
///   Seguir: Auto Caça com "seguir" (fora da luta fica perto de você); em cidade, só anda atrás.
///   Solo: Auto Caça livre no mapa. Parado: fica onde está.
///   Qualquer modo: você trocou de mapa, todos vão junto.
TIMER_FUNC(grupo_tick) {
	for (auto& [chave, lista] : g_grupos) {
		map_session_data* dono = com_conexao(chave);
		if (dono == nullptr || !dono->state.active || dono->prev == nullptr || dono->state.warping)
			continue;
		const std::vector<uint32> membros = lista;   // cópia: colocar mexe no mapa
		// #869: com a opção ligada, você numa zona segura (cidade, inclui o arpg_hub) ressuscita os membros caídos e os traz
		// para o seu lado.
		const map_data* dmd = map_getmapdata(dono->m);
		const bool revive = dmd != nullptr && dmd->getMapFlag(MF_TOWN) && pc_readaccountreg(dono, add_str("#MG_GRUPO_REVIVE")) != 0;
		for (uint32 cid : membros) {
			map_session_data* s = map_charid2sd(cid);
			if (revive && s != nullptr && s != dono && s->fd == 0 && s->state.active && pc_isdead(s) && !g_espera.count(cid)) {
				autocaca_grupo_parar(s);
				status_revive(s, 100, 100, 0);
				colocar(*s, *dono);
				g_longe.erase(cid);
				avisar_widget(dono, std::string("ok ") + s->status.name + " ressuscitou e veio para o seu lado.");
				continue;
			}
			if (s == nullptr || s == dono || s->fd != 0 || !s->state.active || pc_isdead(s) || g_espera.count(cid))
				continue;
			// Teleportado (Asa, habilidade, portal) e sem client para dizer "cheguei": fica fora do mapa, invisível e
			// "entrando no mapa" para a troca. O servidor termina a chegada por ele.
			if (s->prev == nullptr) {
				if (s->state.pc_loaded)
					clif_parse_LoadEndAck(0, s);
				continue;
			}
			const int32 modo = modo_de(*s);
			if (s->m != dono->m) {
				autocaca_grupo_parar(s);
				colocar(*s, *dono);
				g_longe.erase(cid);
				continue;
			}
			// Seguir e ficou longe (preso atrás de algo, caminho que não fecha) por uns segundos: vem para o lado de quem ele segue
			// (você ou, no subgrupo #803, o membro escolhido).
			map_session_data* guia = seguido(*s, dono);
			if (modo == MODO_SEGUIR && distance_bl(s, guia) > LONGE_CELULAS) {
				auto [it, novo] = g_longe.try_emplace(cid, gettick());
				if (!novo && DIFF_TICK(gettick(), it->second) >= LONGE_MS) {
					autocaca_grupo_parar(s);
					colocar(*s, *dono);
					g_longe.erase(cid);
					continue;
				}
			} else {
				g_longe.erase(cid);
			}
			if (modo == MODO_PARADO) {
				if (autocaca_is_hunting(cid))
					autocaca_grupo_parar(s);
				continue;
			}
			if (autocaca_is_hunting(cid) || autocaca_grupo_cacar(s, modo == MODO_SEGUIR))
				continue;
			if (modo == MODO_SEGUIR)
				andar_ate(*s, *guia);   // cidade ou mapa sem grade: o bot não caça, mas ele vem junto
		}
		cuidar_party(*dono, membros);
	}
	return 0;
}

/// Quem está no grupo fica guardado na conta principal (#788, `#MG_GRUPO$`: char_ids separados por vírgula), para o grupo
/// voltar no próximo login. Grava quando alguém entra ou é solto; sair do jogo com a conexão não mexe (o grupo volta).
void salvar_grupo(map_session_data& dono) {
	if (dono.fd <= 0 || !dono.vars_ok)
		return;
	std::string lista;
	if (auto it = g_grupos.find(chave_de(dono)); it != g_grupos.end())
		for (uint32 cid : it->second)
			lista += (lista.empty() ? "" : ",") + std::to_string(cid);
	pc_setaccountregstr(&dono, add_str("#MG_GRUPO$"), lista.c_str());
}

/// Login (#788): quem estava no grupo da última vez volta ao seu lado. Uma tentativa por login.
std::unordered_set<uint32> g_voltou;
TIMER_FUNC(grupo_volta_timer) {
	map_session_data* sd = map_charid2sd(id);
	if (sd == nullptr || sd->fd <= 0 || !sd->state.active || sd->prev == nullptr || !sd->vars_ok || chave_de(*sd) != 0)
		return 0;
	ler_contas();   // #811: o char-server pode ter ligado uma conta nova na seleção (Ligar à conta); fora de outra consulta
	if (pc_readaccountreg(sd, add_str("#MG_GRUPO_SEMVOLTA")))
		return 0;   // #792: "Voltar com o grupo ao entrar no jogo" desligado na janela do Grupo
	const char* salvo = pc_readaccountregstr(sd, add_str("#MG_GRUPO$"));
	std::istringstream in(salvo != nullptr ? salvo : "");
	int32 n = 0;
	for (std::string tok; std::getline(in, tok, ',');) {
		const uint32 cid = std::strtoul(tok.c_str(), nullptr, 10);
		if (cid == 0 || cid == sd->status.char_id)
			continue;
		if (map_session_data* s = map_charid2sd(cid); s != nullptr && (s->fd != 0 || chave_de(*s) != 0))
			continue;   // online com client ou já em outro grupo; solto no mundo, o carregar adota
		if (carregar(*sd, std::to_string(cid), false).rfind("carregando", 0) == 0)   // #864: quem era do grupo volta sem o limite
			++n;
	}
	if (n > 0)
		avisar_widget(sd, "ok Trazendo o grupo de volta: " + std::to_string(n) + " personagem(ns).");
	return 0;
}

void garantir_tique() {
	static bool ligado = false;
	if (ligado)
		return;
	ligado = true;
	add_timer_func_list(grupo_tick, "grupo_tick");
	add_timer_interval(gettick() + 1000, grupo_tick, 0, 0, 1000);
}

}  // namespace

map_session_data* grupo_lider_de(const map_session_data& sd) {
	const uint32 chave = chave_de(sd);
	if (chave == 0)
		return nullptr;
	map_session_data* dono = com_conexao(chave);
	if (dono == nullptr)
		return nullptr;
	if (dono == &sd) {
		// #835: você joga com ele e o bot dele está ligado: segue o membro escolhido (subgrupo), se houver
		if (segue_cid(const_cast<map_session_data&>(sd)) == 0)
			return nullptr;
		map_session_data* guia = seguido(const_cast<map_session_data&>(sd), dono);
		return guia != nullptr && guia != &sd && guia->m == sd.m ? guia : nullptr;
	}
	if (sd.fd != 0)
		return nullptr;
	map_session_data* guia = seguido(const_cast<map_session_data&>(sd), dono);   // #803: o membro escolhido ou você
	return guia != nullptr && guia != &sd && guia->m == sd.m ? guia : nullptr;
}

map_session_data* grupo_conexao_de(const map_session_data& sd) {
	const uint32 chave = chave_de(sd);
	return chave != 0 ? com_conexao(chave) : nullptr;
}

std::vector<map_session_data*> grupo_membros(map_session_data& sd) {
	std::vector<map_session_data*> v{ &sd };
	if (const auto it = g_grupos.find(chave_de(sd)); it != g_grupos.end())
		for (const uint32 cid : it->second)
			if (map_session_data* s = map_charid2sd(cid); s != nullptr && s != &sd)
				v.push_back(s);
	return v;
}
int32 grupo_chamar(map_session_data& sd) { return acao_chamar(sd); }

bool grupo_mesmo(const map_session_data& a, const map_session_data& b) {
	const uint32 ca = chave_de(a);
	return ca != 0 && ca == chave_de(b);
}

uint32 conta_principal(uint32 account_id) {
	if (!g_principal_lido)
		ler_contas();
	auto it = g_principal.find(account_id);
	return it == g_principal.end() ? account_id : it->second;
}

uint32 conta_de(const map_session_data& sd) {
	return conta_principal(sd.status.account_id);
}

/// #816: a ordem dos personagens da conta (seleção do login, janela Personagens e "Na conta"), em #MG_ORDEM$ da principal:
/// char_ids separados por vírgula. Só dígitos e vírgulas.
std::string ordem_conta(map_session_data& sd) {
	const char* v = pc_readaccountregstr(&sd, add_str("#MG_ORDEM$"));
	std::string out;
	for (const char* p = v != nullptr ? v : ""; *p != '\0'; ++p)
		if (ISDIGIT(*p) || *p == ',')
			out += *p;
	while (!out.empty() && out.back() == ',')
		out.pop_back();
	while (!out.empty() && out.front() == ',')
		out.erase(out.begin());
	return out;
}

std::string ordem_sql(map_session_data& sd) {
	const std::string l = ordem_conta(sd);
	return l.empty() ? "" : "FIELD(`char_id`," + l + ") = 0, FIELD(`char_id`," + l + "), ";
}

std::string contas_sql(uint32 principal) {
	if (!g_principal_lido)
		ler_contas();
	std::string out = std::to_string(principal);
	if (auto it = g_ligadas.find(principal); it != g_ligadas.end())
		for (uint32 aid : it->second)
			out += "," + std::to_string(aid);
	return out;
}

void grupo_reg_changed(map_session_data& sd, int64 reg, int64 val) {
	if (g_propagando)
		return;
	if (!g_principal_lido)
		ler_contas();
	const char* nome = g_principal.empty() ? nullptr : var_de_conta(reg);
	if (nome == nullptr)
		return;
	const uint32 p = conta_de(sd);
	if (p == sd.status.account_id && g_ligadas.find(p) == g_ligadas.end())
		return;  // conta sem ligação: nada a espelhar
	g_propagando = true;
	for (map_session_data* s : online_da_principal(p, &sd)) {
		if (!s->vars_ok)
			continue;
		pc_setregistry(s, reg, val);
		// O cash e os pontos Kafra também vivem fora da variável (pc_setparam lê deles).
		if (!std::strcmp(nome, CASHPOINT_VAR))
			s->cashPoints = static_cast<int32>(cap_value(val, 0, MAX_CASHPOINT));
		else if (!std::strcmp(nome, KAFRAPOINT_VAR))
			s->kafraPoints = static_cast<int32>(cap_value(val, 0, MAX_KAFRAPOINT));
	}
	g_propagando = false;
}

void grupo_reg_changed_str(map_session_data& sd, int64 reg, const char* val) {
	if (g_propagando)
		return;
	if (!g_principal_lido)
		ler_contas();
	if (g_principal.empty() || var_de_conta(reg) == nullptr)
		return;
	const uint32 p = conta_de(sd);
	if (p == sd.status.account_id && g_ligadas.find(p) == g_ligadas.end())
		return;
	g_propagando = true;
	for (map_session_data* s : online_da_principal(p, &sd))
		if (s->vars_ok)
			pc_setregistry_str(s, reg, val != nullptr ? val : "");
	g_propagando = false;
}

namespace {
/// Kafra pedida ao char-server para abrir com a cópia do banco; e a que acabou de chegar (abre sem pedir de novo).
std::unordered_set<uint32> g_kafra_pedida, g_kafra_pronta;
}  // namespace

bool grupo_kafra_compartilhada(const map_session_data& sd) {
	if (!g_principal_lido)
		ler_contas();
	return !g_principal.empty() && !online_da_principal(conta_de(sd), &sd).empty();
}

bool grupo_kafra_abrir(map_session_data& sd) {
	const uint32 cid = sd.status.char_id;
	if (g_kafra_pronta.erase(cid))
		return false;  // chegou agora do banco: abre
	if (sd.storage.dirty || sd.storage.status)
		return false;  // mudança ainda não salva é a mais nova
	if (!g_principal_lido)
		ler_contas();
	if (online_da_principal(conta_de(sd), &sd).empty())
		return false;  // sozinho na conta principal: a cópia dele é a única
	if (g_kafra_pedida.insert(cid).second)
		intif_storage_request(&sd, TABLE_STORAGE, 0, STOR_MODE_ALL);
	return true;
}

void grupo_kafra_chegou(map_session_data& sd) {
	const uint32 cid = sd.status.char_id;
	if (!g_kafra_pedida.erase(cid) || sd.fd <= 0 || sd.state.storage_flag)
		return;
	g_kafra_pronta.insert(cid);
	storage_storageopen(&sd);
	g_kafra_pronta.erase(cid);
}

bool grupo_kafra_livre(const map_session_data& sd) {
	if (sd.fd > 0)
		return true;  // quem tem a conexão é o dono da Kafra
	if (!g_principal_lido)
		ler_contas();
	return online_da_principal(conta_de(sd), &sd).empty();
}

int32 grupo_cmd(const int32 fd, map_session_data* sd, const char* message) {
	if (sd == nullptr)
		return -1;
	if (pc_get_group_level(sd) < GM_LEVEL) {
		say(fd, "na F0 o comando é só para GM (teste técnico).");
		return -1;
	}
	if (population_engine_is_population_pc(sd->id))
		return -1;
	std::istringstream in(message != nullptr ? message : "");
	std::string verbo, alvo;
	in >> verbo;
	std::getline(in >> std::ws, alvo);
	while (!alvo.empty() && alvo.back() == ' ')
		alvo.pop_back();

	if (verbo == "carregar" && !alvo.empty()) {
		say(fd, carregar(*sd, alvo));
		return 0;
	}
	if (verbo == "trocar" && !alvo.empty()) {
		const std::string why = acao_trocar(*sd, alvo);
		say(fd, why.empty() ? "trocando para " + alvo + "..." : why);
		return why.empty() ? 0 : -1;
	}
	if (verbo == "chamar") {
		say(fd, std::to_string(acao_chamar(*sd)) + " membro(s) ao seu lado.");
		return 0;
	}
	if (verbo == "soltar" && !alvo.empty()) {
		const size_t n = acao_soltar(*sd, alvo);
		say(fd, n == 0 ? "ninguém para soltar (só sai quem está sem client)." : std::to_string(n) + " membro(s) saindo do jogo (salva antes).");
		return n == 0 ? -1 : 0;
	}
	if (verbo == "desligar" && !alvo.empty()) {
		// Saída de emergência pelo chat (sem a janela): @grupo desligar <nome>, depois Esc -> Seleção de personagem.
		std::string nome;
		const std::string why = acao_desligar(*sd, alvo, nome);
		say(fd, why.empty() ? nome + " volta para a conta principal na próxima seleção de personagem: use Esc -> Seleção de personagem." : why);
		return 0;
	}
	if (verbo == "lista" || verbo.empty()) {
		say(fd, lista(*sd));
		return 0;
	}
	if (verbo == "contas") {
		ler_contas();
		std::string out = std::to_string(g_principal.size()) + " conta(s) ligada(s). Você: conta " + std::to_string(sd->status.account_id)
			+ ", principal " + std::to_string(conta_principal(sd->status.account_id)) + ".";
		say(fd, out);
		return 0;
	}
	say(fd, "uso: @grupo carregar|trocar <nome ou char_id>, @grupo chamar, @grupo soltar <nome|todos>, @grupo lista, @grupo contas.");
	return -1;
}

int32 grupo_ui(const int32 fd, map_session_data* sd, const char* message) {
	if (sd == nullptr || message == nullptr)
		return -1;
	std::istringstream in(message);
	std::string req, verbo, alvo;
	in >> req >> verbo;
	std::getline(in >> std::ws, alvo);
	while (!alvo.empty() && alvo.back() == ' ')
		alvo.pop_back();
	if (req.empty() || req.size() > 15 || req.find_first_not_of("0123456789") != std::string::npos)
		return -1;
	if (pc_get_group_level(sd) < GM_LEVEL || population_engine_is_population_pc(sd->id)) {
		ui_reply(fd, req.c_str(), "err|O grupo de personagens ainda é teste: só para GM.");
		return 0;
	}
	if (!ready() || !sd->vars_ok) {
		ui_reply(fd, req.c_str(), "err|Personagem ainda carregando.");
		return 0;
	}
	std::string out;
	if (verbo == "estado") {
		out = "ok|" + estado_json(*sd, alvo != "g");
	} else if (verbo == "trocar" && !alvo.empty()) {
		const std::string why = acao_trocar(*sd, alvo);
		out = why.empty() ? "ok|Trocando..." : "err|" + why;
	} else if (verbo == "carregar" && !alvo.empty()) {
		const std::string r = carregar(*sd, alvo);
		out = (r.rfind("carregando", 0) == 0 ? "ok|" : "err|") + r;
	} else if (verbo == "modo" && !alvo.empty()) {
		uint32 cid = 0;
		int32 modo = -1;
		std::istringstream a(alvo);
		a >> cid >> modo;
		map_session_data* s = cid != 0 ? achar_membro(*sd, std::to_string(cid)) : nullptr;
		if (s == nullptr || modo < MODO_SEGUIR || modo > MODO_PARADO) {
			out = "err|Pedido inválido.";
		} else {
			pc_setglobalreg(s, add_str("MG_GRUPO_MODO"), modo);
			if (s->fd == 0)
				autocaca_grupo_parar(s);   // o tique religa no modo novo
			out = std::string("ok|") + s->status.name + (modo == MODO_SEGUIR ? ": seguindo você." : modo == MODO_SOLO ? ": caçando sozinho no mapa." : ": parado.");
		}
	} else if (verbo == "segue" && !alvo.empty()) {
		// #803: `segue <cid> <alvo>` = quem o membro segue no Seguir (0 = quem você controla).
		uint32 cid = 0, quem = 0;
		std::istringstream a(alvo);
		a >> cid >> quem;
		map_session_data* s = cid != 0 ? achar_membro(*sd, std::to_string(cid)) : nullptr;
		// Escolher quem você controla agora também fica gravado com o nome dele: na próxima troca ele continua seguindo esse
		// personagem (0 = sempre quem você controlar, troca junto).
		map_session_data* q = quem == 0 ? nullptr : quem == sd->status.char_id ? sd : achar_membro(*sd, std::to_string(quem));
		if (s == nullptr || quem == cid || (quem != 0 && q == nullptr)) {
			out = "err|Pedido inválido.";
		} else {
			pc_setglobalreg(s, add_str("MG_GRUPO_SEGUE"), static_cast<int64>(quem));
			out = std::string("ok|") + s->status.name + (quem == 0 ? " segue quem você controla." : " segue " + std::string(q->status.name) + ".");
		}
	} else if (verbo == "ficha" && !alvo.empty()) {
		map_session_data* s = achar_membro(*sd, alvo);
		if (s == nullptr && (alvo == std::to_string(sd->status.char_id) || !strcmpi(alvo.c_str(), sd->status.name)))
			s = sd;
		if (s != nullptr && s->prev != nullptr) {
			out = "ok|" + ficha_json(*s);
		} else {
			// #822: fora do grupo (ou fora do mundo): o que está salvo no banco
			const uint32 cid = std::strtoul(alvo.c_str(), nullptr, 10);
			const std::string f = cid != 0 && map_charid2sd(static_cast<int32>(cid)) == nullptr ? ficha_banco(*sd, cid) : "";
			out = f.empty() ? "err|Este personagem não está no grupo agora." : "ok|" + f;
		}
	} else if (verbo == "chamar") {
		const uint32 so = alvo.empty() ? 0 : std::strtoul(alvo.c_str(), nullptr, 10);
		out = "ok|" + std::to_string(acao_chamar(*sd, so)) + " ao seu lado.";
	} else if (verbo == "desligar" && !alvo.empty()) {
		std::string nome;
		const std::string why = acao_desligar(*sd, alvo, nome);
		out = why.empty() ? "ok|Desligando " + nome + ": você volta à seleção e entra de novo em alguns segundos." : "err|" + why;
	} else if (verbo == "ligar" && !alvo.empty()) {
		const std::string why = acao_ligar(*sd, std::strtoul(alvo.c_str(), nullptr, 10));
		out = why.empty() ? "ok|Ligando: você volta à seleção e entra de novo em alguns segundos." : "err|" + why;
	} else if (verbo == "ir" && !alvo.empty()) {
		const uint32 cid = std::strtoul(alvo.c_str(), nullptr, 10);
		const std::string why = acao_ir(*sd, cid);
		map_session_data* m = map_charid2sd(static_cast<int32>(cid));
		out = why.empty() ? std::string("ok|Indo até ") + (m != nullptr ? m->status.name : "ele") + "..." : "err|" + why;
	} else if (verbo == "ordem-conta" && !alvo.empty()) {
		// #816: a ordem dos personagens da conta; o char-server põe cada um na vaga da ordem na próxima seleção. `alvo` é a ordem
		// nova dos de "Na conta"; os outros (membros do grupo) ficam onde estavam na ordem salva.
		auto ler = [](const std::string& txt) {
			std::vector<uint32> v;
			std::istringstream in(txt);
			for (std::string tok; std::getline(in, tok, ',');)
				if (const uint32 c = std::strtoul(tok.c_str(), nullptr, 10); c != 0 && std::find(v.begin(), v.end(), c) == v.end())
					v.push_back(c);
			return v;
		};
		const std::vector<uint32> novo = ler(alvo);
		std::vector<uint32> antes = ler(ordem_conta(*sd));
		if (antes.empty()) {
			// Sem ordem salva: parte da ordem de hoje com TODOS os personagens (senão quem não foi arrastado, como os do grupo,
			// ia para as vagas que sobram no fim). Mesma ordem da seleção: a principal primeiro, pela vaga.
			const uint32 p = conta_de(*sd);
			if (SQL_SUCCESS == Sql_Query(mmysql_handle, "SELECT `char_id` FROM `char` WHERE `account_id` IN (%s) AND `delete_date` = 0 ORDER BY `account_id` <> %u, `char_num`, `char_id`",
					contas_sql(p).c_str(), p)) {
				while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
					char* d = nullptr;
					Sql_GetData(mmysql_handle, 0, &d, nullptr);
					if (d != nullptr)
						antes.push_back(static_cast<uint32>(std::strtoul(d, nullptr, 10)));
				}
			}
			Sql_FreeResult(mmysql_handle);
		}
		std::vector<uint32> junta;
		size_t k = 0;
		for (uint32 c : antes)
			if (std::find(novo.begin(), novo.end(), c) == novo.end())
				junta.push_back(c);
			else if (k < novo.size())
				junta.push_back(novo[k++]);
		while (k < novo.size())
			junta.push_back(novo[k++]);
		std::string l;
		for (uint32 c : junta)
			l += (l.empty() ? "" : ",") + std::to_string(c);
		pc_setaccountregstr(sd, add_str("#MG_ORDEM$"), l.c_str());
		out = "ok|Ordem salva: vale na janela Personagens e na próxima seleção de personagem.";
	} else if (verbo == "ordem" && !alvo.empty()) {
		out = acao_ordem(*sd, alvo) ? "ok|Ordem salva." : "err|Você ainda não tem grupo.";
		if (sd->fd > 0)
			salvar_grupo(*sd);
	} else if (verbo == "nivel" && !alvo.empty()) {   // #864: limite de diferença de nível para entrar (0 = sem limite)
		const int64 n = std::clamp<int64>(std::strtoll(alvo.c_str(), nullptr, 10), 0, 1000);
		if (!set_config_int("grupo", "nivel_dif", n, sd->status.name))
			out = "err|Não consegui gravar o limite.";
		else
			out = n > 0 ? "ok|Limite de " + std::to_string(n) + " níveis de diferença para entrar no grupo. Quem já está continua."
				: "ok|Sem limite de nível para entrar no grupo.";
	} else if (verbo == "revive" && !alvo.empty()) {   // #869: ressuscitar os caídos ao chegar numa zona segura
		const bool liga = alvo != "0";
		pc_setaccountreg(sd, add_str("#MG_GRUPO_REVIVE"), liga ? 1 : 0);
		out = liga ? "ok|Na cidade, os membros caídos ressuscitam e vêm para o seu lado." : "ok|Os membros caídos não ressuscitam mais sozinhos.";
	} else if (verbo == "volta" && !alvo.empty()) {
		const bool liga = alvo != "0";
		pc_setaccountreg(sd, add_str("#MG_GRUPO_SEMVOLTA"), liga ? 0 : 1);
		out = liga ? "ok|O grupo volta com você ao entrar no jogo." : "ok|O grupo não volta mais sozinho ao entrar.";
	} else if (verbo == "exp" && !alvo.empty()) {
		party_data* p = sd->status.party_id ? party_search(sd->status.party_id) : nullptr;
		// O char-server só divide com a diferença de nível dentro do `party_share_level` (inter_athena.conf, padrão 15) e recusa
		// calado: o map-server não lê esse valor, então a conta é feita aqui com o padrão, para dizer o motivo.
		constexpr int32 SHARE_LEVEL = 15;
		int32 menor = 0, maior = 0;
		if (p != nullptr)
			for (const party_member& pm : p->party.member)
				if (pm.account_id != 0 && pm.online) {
					menor = menor == 0 ? pm.lv : std::min<int32>(menor, pm.lv);
					maior = std::max<int32>(maior, pm.lv);
				}
		if (p == nullptr || !party_isleader(sd)) {
			out = "err|Só quem lidera a party muda a EXP (troque para o líder).";
		} else if (alvo != "0" && maior - menor > SHARE_LEVEL) {
			out = "err|Não dá para dividir: a diferença de nível no grupo é " + std::to_string(maior - menor) + " (o limite da party é "
				+ std::to_string(SHARE_LEVEL) + ", party_share_level no inter_athena.conf).";
		} else {
			party_changeoption(sd, alvo != "0" ? 1 : 0, p->party.item);
			out = alvo != "0" ? "ok|EXP dividida igual na party." : "ok|Cada um fica com a sua EXP.";
		}
	} else if (verbo == "soltar" && !alvo.empty()) {
		const size_t n = acao_soltar(*sd, alvo);
		out = n == 0 ? "err|Ninguém para soltar (só sai quem está sem client)." : "ok|" + std::to_string(n) + " saindo do jogo.";
	} else {
		out = "err|Pedido inválido.";
	}
	ui_reply(fd, req.c_str(), out);
	return 0;
}

bool grupo_loaded(map_session_data& sd) {
	auto it = g_carregando.find(sd.status.char_id);
	if (it == g_carregando.end())
		return false;
	const uint32 quem = it->second;
	g_carregando.erase(it);
	map_session_data* lider = map_charid2sd(quem);
	if (lider == nullptr || lider->fd <= 0) {
		ShowInfo("Midgard grupo: %s carregou, mas quem pediu saiu; tirando do jogo.\n", sd.status.name);
		tirar_do_jogo(sd.status.char_id);
		return true;
	}
	entrar_no_grupo(*lider, sd.status.char_id);
	salvar_grupo(*lider);   // #788: volta no próximo login
	// Põe ao lado só depois de carregar tudo: o TABLE_CART pode chegar antes da mochila, e é com ela que o rAthena monta o
	// visual (status_set_viewdata). Quem nasceu antes aparecia como Novice para os outros até trocar (#799).
	add_timer(gettick() + 200, grupo_colocar_timer, static_cast<int32>(sd.status.char_id), static_cast<intptr_t>(quem));
	return true;
}


void grupo_map_loaded(map_session_data& sd) {
	if (sd.fd > 0 && g_papel_login.insert(sd.status.char_id).second)
		autocaca_papel(&sd, "jogo");
	// #788: no 1º mapa depois do login, o grupo guardado volta (3 s depois: o mapa e as janelas primeiro). Só GM enquanto é teste.
	if (sd.fd > 0 && chave_de(sd) == 0 && pc_get_group_level(&sd) >= GM_LEVEL && g_voltou.insert(sd.status.char_id).second)
		add_timer(gettick() + 3000, grupo_volta_timer, static_cast<int32>(sd.status.char_id), 0);
	if (sd.fd <= 0 || g_trocou.erase(sd.status.char_id) == 0)
		return;
	// No login normal estes valores vão quando o personagem é calculado, com o client já conectado. Quem entrou sem client
	// mandou tudo para o fd 0; o LoadEndAck só manda atributos, EXP, pontos e peso. Sem isto o client ficava com o HP, o SP,
	// o zeny, a velocidade e os buffs do personagem anterior (#786).
	for (const _sp t : { SP_HP, SP_MAXHP, SP_SP, SP_MAXSP, SP_ZENY, SP_BASELEVEL, SP_JOBLEVEL, SP_STATUSPOINT, SP_SKILLPOINT, SP_SPEED,
			SP_ASPD, SP_ATTACKRANGE, SP_WEIGHT, SP_MAXWEIGHT
#ifdef RENEWAL
			, SP_AP, SP_MAXAP, SP_TRAITPOINT
#endif
		})
		clif_updatestatus(sd, t);
	// #865: o tamanho da mochila só vai no pc_authok (fd 0 para quem entrou sem client); sem isto o client ficava com as vagas
	// do personagem anterior (99/600 numa mochila de 100, e o servidor recusava item por falta de espaço).
	clif_inventory_expansion_info(&sd);
	// Ícones de buff: o efst_status_change_sub só manda os que aparecem para os outros (aura, esferas). Os comuns vão quando o
	// buff começa, e o client do personagem anterior não os tinha (o buff continuava, só o ícone sumia).
	int32 icones = 0;
	if (!sd.sc.empty()) {
		for (const auto& it : status_db) {
			const sc_type type = static_cast<sc_type>(it.first);
			const status_change_entry* sce = sd.sc.getSCE(type);
			if (sce == nullptr || it.second->icon == EFST_BLANK || it.second->flag[SCF_DISPLAYPC] || it.second->flag[SCF_DISPLAYNPC])
				continue;
			const TimerData* td = sce->timer != INVALID_TIMER ? get_timer(sce->timer) : nullptr;
			const t_tick left = td != nullptr ? std::max<t_tick>(DIFF_TICK(td->tick, gettick()), 1) : INFINITE_TICK;
			clif_status_change(&sd, it.second->icon, 1, left, it.second->flag[SCF_SENDVAL1] ? sce->val1 : 1,
				it.second->flag[SCF_SENDVAL2] ? sce->val2 : 0, it.second->flag[SCF_SENDVAL3] ? sce->val3 : 0);
			++icones;
		}
	}
	clif_efst_status_change_sub(&sd, &sd, SELF);
	ShowInfo("Midgard grupo: %s recebeu a ficha depois da troca (%d buff(s) com ícone).\n", sd.status.name, icones);
	// O mapa recarregado deixa o "eu" olhando para o norte; volta a direção do corpo e da cabeça de antes da troca.
	clif_changed_dir(sd, SELF);
}

void grupo_on_quit(map_session_data& sd) {
	const uint32 cid = sd.status.char_id;
	g_carregando.erase(cid);
	g_trocou.erase(cid);
	g_voltou.erase(cid);   // #788: no próximo login o grupo volta de novo
	g_papel_login.erase(cid);
	g_kafra_pedida.erase(cid);
	g_kafra_pronta.erase(cid);
	const uint32 chave = chave_de(sd);
	if (chave == 0)
		return;
	auto dn = g_dono.find(chave);
	const bool era_dono = sd.fd > 0 || (dn != g_dono.end() && dn->second == cid);
	if (era_dono && global_core->is_running()) {
		// Quem tem a conexão saiu (logout, seleção de personagem, queda; também depois da espera de logout de 10 s, já com o
		// fd zerado): o grupo sai junto.
		std::vector<uint32> outros;
		if (auto it = g_grupos.find(chave); it != g_grupos.end())
			for (uint32 m : it->second)
				if (m != cid)
					outros.push_back(m);
		sair_do_grupo(cid);
		for (uint32 m : outros) {
			sair_do_grupo(m);
			tirar_do_jogo(m);
		}
		if (!outros.empty())
			ShowInfo("Midgard grupo: %s saiu com a conexão; %zu membro(s) saem junto.\n", sd.status.name, outros.size());
		return;
	}
	map_session_data* dono = com_conexao(chave);  // antes de sair: o grupo pode deixar de existir
	sair_do_grupo(cid);
	if (dono != nullptr && dono != &sd) {
		salvar_grupo(*dono);   // #788: quem foi solto não volta no próximo login
		avisar_widget(dono);
	}
}

}  // namespace midgard
