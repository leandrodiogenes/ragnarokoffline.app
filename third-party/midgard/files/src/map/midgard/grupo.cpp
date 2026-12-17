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
#include "../pc.hpp"
#include "../pc_groups.hpp"
#include "../population_engine.hpp"
#include "../status.hpp"
#include "../unit.hpp"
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
/// char_id carregando sem client -> char_id de quem pediu.
std::unordered_map<uint32, uint32> g_carregando;
/// Contas ligadas (F1, #787): conta interna do personagem -> conta principal. Lidas uma vez de `midgard_grupo_conta`; só mudam
/// com o jogo parado (tools/grupo_contas.py), e `@grupo contas` relê.
std::unordered_map<uint32, uint32> g_principal;
/// Conta principal -> contas internas ligadas a ela.
std::unordered_map<uint32, std::vector<uint32>> g_ligadas;
bool g_principal_lido = false;

void ler_contas() {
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

uint32 chave_de(const map_session_data& sd) {
	auto it = g_de.find(sd.status.char_id);
	return it == g_de.end() ? 0 : it->second;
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

void entrar_no_grupo(map_session_data& lider, uint32 cid) {
	uint32 chave = chave_de(lider);
	if (chave == 0) {
		chave = lider.status.char_id;
		g_grupos[chave].push_back(chave);
		g_de[chave] = chave;
	}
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
	sair_do_grupo(s->status.char_id);
	s->state.autotrade = 0;
	ShowInfo("Midgard grupo: %s (char %u) sai do jogo.\n", s->status.name, s->status.char_id);
	map_quit(s);
	return 0;
}

void tirar_do_jogo(uint32 cid) {
	add_timer(gettick() + 1, grupo_quit_timer, 0, static_cast<intptr_t>(cid));
}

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
	if (s.ud.skilltimer != INVALID_TIMER)
		return std::string(s.status.name) + " está conjurando.";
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
	if (why.empty())
		why = impedimento(*nxt);
	if (!why.empty()) {
		say(fd, "não troquei: " + why);
		return 0;
	}

	unit_stop_walking(cur, USW_FIXPOS);
	unit_stop_attack(cur);
	unit_stop_walking(nxt, USW_FIXPOS);
	unit_stop_attack(nxt);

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
	ShowInfo("Midgard grupo: conexão %d passou de %s (char %u) para %s (char %u).\n", fd, cur->status.name, cur->status.char_id,
		nxt->status.name, nxt->status.char_id);
	if (pc_setpos(nxt, nxt->mapindex, nxt->x, nxt->y, CLR_OUTSIGHT) != SETPOS_OK)
		ShowWarning("Midgard grupo: pc_setpos falhou depois da troca para %s.\n", nxt->status.name);
	return 0;
}

std::string carregar(map_session_data& sd, const std::string& alvo) {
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
			"SELECT c.`char_id`, c.`account_id`, c.`name`, c.`sex`, l.`sex` FROM `char` c LEFT JOIN `login` l ON l.`account_id` = c.`account_id` WHERE %s LIMIT 1",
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
	Sql_FreeResult(mmysql_handle);

	if (sexo != 'M' && sexo != 'F')
		return "não consegui saber o sexo de " + nome + ".";
	if (aid == sd.status.account_id)
		return nome + " é da mesma conta de login que você. O rAthena deixa um personagem por conta no mapa: mova-o para uma conta "
			"ligada (tools/grupo_contas.py) ou use personagem de outra conta.";
	if (map_charid2sd(cid) != nullptr || g_carregando.count(cid))
		return nome + " já está no jogo.";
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

int32 acao_chamar(map_session_data& sd) {
	int32 n = 0;
	if (auto it = g_grupos.find(chave_de(sd)); it != g_grupos.end())
		for (uint32 cid : it->second)
			if (map_session_data* s = map_charid2sd(cid); s != nullptr && s != &sd && s->fd == 0)
				n += colocar(*s, sd) ? 1 : 0;
	return n;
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
	for (uint32 cid : sair)
		tirar_do_jogo(cid);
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
std::string estado_json(map_session_data& sd) {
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
			+ (pc_isdead(s) ? "1" : "0") + "]";
	}
	const std::string contas = contas_sql(conta_de(sd));
	if (SQL_SUCCESS == Sql_Query(mmysql_handle, "SELECT `char_id`, `account_id`, `name`, `class`, `base_level`, `online` FROM `char` "
			"WHERE `account_id` IN (%s) ORDER BY `base_level` DESC, `char_id`", contas.c_str())) {
		while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
			char* d[6] = {};
			for (int32 i = 0; i < 6; ++i)
				Sql_GetData(mmysql_handle, i, &d[i], nullptr);
			const uint32 cid = std::strtoul(d[0], nullptr, 10), aid = std::strtoul(d[1], nullptr, 10);
			if (std::find(membros.begin(), membros.end(), cid) != membros.end())
				continue;
			c += std::string(c.empty() ? "" : ",") + "[" + std::to_string(cid) + ",\"" + jesc(d[2]) + "\"," + d[3] + "," + d[4] + "," + (d[5][0] != '0' ? "1" : "0")
				+ "," + (contas_no_mapa.count(aid) ? "0" : "1") + "]";
		}
		Sql_FreeResult(mmysql_handle);
	} else {
		Sql_ShowDebug(mmysql_handle);
	}
	return "{\"me\":" + std::to_string(sd.status.char_id) + ",\"g\":[" + g + "],\"c\":[" + c + "]}";
}

/// O grupo mudou (alguém entrou ou saiu): o widget de quem tem a conexão pede o estado de novo.
void avisar_widget(map_session_data* quem, const std::string& texto = "mudou") {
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

}  // namespace

uint32 conta_principal(uint32 account_id) {
	if (!g_principal_lido)
		ler_contas();
	auto it = g_principal.find(account_id);
	return it == g_principal.end() ? account_id : it->second;
}

uint32 conta_de(const map_session_data& sd) {
	return conta_principal(sd.status.account_id);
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
		out = "ok|" + estado_json(*sd);
	} else if (verbo == "trocar" && !alvo.empty()) {
		const std::string why = acao_trocar(*sd, alvo);
		out = why.empty() ? "ok|Trocando..." : "err|" + why;
	} else if (verbo == "carregar" && !alvo.empty()) {
		const std::string r = carregar(*sd, alvo);
		out = (r.rfind("carregando", 0) == 0 ? "ok|" : "err|") + r;
	} else if (verbo == "chamar") {
		out = "ok|" + std::to_string(acao_chamar(*sd)) + " ao seu lado.";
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
	// Põe ao lado só depois de carregar tudo: o TABLE_CART pode chegar antes da mochila, e é com ela que o rAthena monta o
	// visual (status_set_viewdata). Quem nasceu antes aparecia como Novice para os outros até trocar (#799).
	add_timer(gettick() + 200, grupo_colocar_timer, static_cast<int32>(sd.status.char_id), static_cast<intptr_t>(quem));
	return true;
}

void grupo_map_loaded(map_session_data& sd) {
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
	g_kafra_pedida.erase(cid);
	g_kafra_pronta.erase(cid);
	const uint32 chave = chave_de(sd);
	if (chave == 0)
		return;
	if (sd.fd > 0 && global_core->is_running()) {
		// Quem tem a conexão saiu (logout, seleção de personagem, queda): o grupo sai junto.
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
	if (dono != &sd)
		avisar_widget(dono);
}

}  // namespace midgard
