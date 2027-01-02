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
#include "../mob.hpp"
#include "../party.hpp"
#include "../pc.hpp"
#include "../pc_groups.hpp"
#include "../population_engine.hpp"
#include "../status.hpp"
#include "../unit.hpp"
#include "../autocaca/autocaca.hpp"
#include "../autocaca/resumo.hpp"
#include "armario.hpp"
#include "chefes.hpp"
#include "grupo_extra.hpp"
#include "grupo_interno.hpp"
#include "lounge.hpp"
#include "mesa.hpp"  // espaços de comida (#1749)
#include "midgard.hpp"
#include "missao.hpp"
#include "morador.hpp"
#include "observatory.hpp"  // ui_reply
#include "ponte.hpp"
#include "prosa.hpp"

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
/// char_id carregando sem client -> quem pediu, a conta dele e quando.
struct s_carga {
	uint32 quem = 0, conta = 0;
	t_tick quando = 0;
	bool morador = false;   // vai morar no lounge, sem entrar no grupo (#1598)
};
std::unordered_map<uint32, s_carga> g_carregando;

/// Ainda está carregando? #1547: quando o char-server recusa a entrada, o rAthena só apaga o pedido (chrif_authfail) e ninguém
/// avisa: o personagem ficava "já está no jogo" até reiniciar o servidor.
bool carregando(uint32 cid) {
	auto it = g_carregando.find(cid);
	if (it == g_carregando.end())
		return false;
	if (map_charid2sd(static_cast<int32>(cid)) != nullptr)
		return true;   // aceito; falta a mochila chegar
	const t_tick faz = DIFF_TICK(gettick(), it->second.quando);
	if (faz > 30000 || (faz > 3000 && chrif_search(it->second.conta) == nullptr)) {
		g_carregando.erase(it);
		return false;
	}
	return true;
}
size_t carregando_quantos() {
	std::vector<uint32> todos;
	for (const auto& [cid, _] : g_carregando)
		todos.push_back(cid);
	return std::count_if(todos.begin(), todos.end(), [](uint32 cid) { return carregando(cid); });
}

/// #1547: quem ainda falta entrar no grupo: a volta no login, o Desfazer e o "adicionar vários". A fila tenta de novo o que é
/// passageiro (ainda saindo do jogo, conta ocupada) e guarda o motivo do que não deu. Por conta principal.
struct s_falta {
	uint32 cid = 0;
	std::string nome, motivo;
	int32 job = 0, base = 0;
	bool novo = false;       // adicionado agora: respeita o limite de nível e sai da fila se não puder entrar
	bool pedido = false;     // o char-server já foi chamado nesta tentativa
	bool desistiu = false;   // espera o "Tentar de novo"
	t_tick prox = 0, ate = 0;
};
std::unordered_map<uint32, std::vector<s_falta>> g_falta;
std::unordered_set<uint32> g_fila_ligada;
/// #1549: quem acabou de sair do grupo -> quando e em que lugar da lista estava (Desfazer).
struct s_solto {
	t_tick quando = 0;
	size_t lugar = 0;
};
std::unordered_map<uint32, s_solto> g_solto;
/// #1549: desfeito enquanto ainda carregava: sai do jogo assim que terminar de entrar (grupo_loaded).
std::unordered_set<uint32> g_cancelado;
constexpr t_tick DESFAZER_MS = 120000;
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

/// #1604: a "visita". Você joga com um morador do lounge, que não é do grupo, e o grupo continua no mundo: `g_dono` aponta para ele, mas
/// ele não está em `g_grupos`. Quem cuida do grupo (tique, missões, avisos, Kafra) é a conexão dele.
uint32 chave_visitada(uint32 cid) {
	for (const auto& [chave, dono] : g_dono)
		if (dono == cid)
			if (const auto it = g_grupos.find(chave); it != g_grupos.end() && std::find(it->second.begin(), it->second.end(), cid) == it->second.end())
				return chave;
	return 0;
}

/// Quem tem a conexão do grupo agora (fd > 0): um membro ou a visita. nullptr = ninguém.
map_session_data* com_conexao(uint32 chave) {
	auto it = g_grupos.find(chave);
	if (it == g_grupos.end())
		return nullptr;
	for (uint32 cid : it->second)
		if (map_session_data* s = map_charid2sd(cid); s != nullptr && s->fd > 0)
			return s;
	if (const auto dn = g_dono.find(chave); dn != g_dono.end())
		if (map_session_data* s = map_charid2sd(dn->second); s != nullptr && s->fd > 0)
			return s;
	return nullptr;
}

void avisar_widget(map_session_data* quem, const std::string& texto = "mudou");


/// Modo do membro (#789), guardado no personagem (MG_GRUPO_MODO): o que ele faz quando você não o controla.
int32 modo_de(map_session_data& s) {
	const int64 v = pc_readglobalreg(&s, add_str("MG_GRUPO_MODO"));
	return v >= MODO_SEGUIR && v <= MODO_PARADO ? static_cast<int32>(v) : MODO_SEGUIR;
}
/// "Segurem a posição" (#1561): chave do grupo -> ligado. Só enquanto o servidor roda.
std::unordered_set<uint32> g_segura;
/// #1763: a frente. Você trocou para alguém do lounge ou em missão com o grupo caçando: quem estava com você continua no mapa.
/// Só na memória e só para quem está em LUGAR_ESPERA (grupo_lugar_poe tira quem sai dele). Por chave do grupo.
struct s_frente {
	std::vector<uint32> caps;           // quem você deixou, do mais recente ao mais antigo: o time segue o primeiro que está no mapa dele
	std::unordered_set<uint32> quem;
	std::unordered_set<uint32> fila;    // de caps, quem fazia a fila de Caçadas do grupo
};
std::unordered_map<uint32, s_frente> g_frente;
bool na_frente(uint32 cid) {
	const auto de = g_de.find(cid);
	const auto it = de != g_de.end() ? g_frente.find(de->second) : g_frente.end();
	return it != g_frente.end() && it->second.quem.count(cid) > 0;
}
void frente_tira(uint32 cid) {
	for (auto it = g_frente.begin(); it != g_frente.end();) {
		s_frente& f = it->second;
		f.quem.erase(cid);
		f.fila.erase(cid);
		f.caps.erase(std::remove(f.caps.begin(), f.caps.end(), cid), f.caps.end());
		it = f.quem.empty() ? g_frente.erase(it) : std::next(it);
	}
}
/// Quem o time de `s` segue na frente, no mapa dele: o personagem que você deixou ali ou, com ele caído, o primeiro de pé. nullptr = ele mesmo.
map_session_data* frente_capitao(const map_session_data& s) {
	const auto it = g_frente.find(g_de.count(s.status.char_id) ? g_de[s.status.char_id] : 0);
	const auto gr = it != g_frente.end() ? g_grupos.find(it->first) : g_grupos.end();
	if (gr == g_grupos.end())
		return nullptr;
	std::vector<uint32> ordem = it->second.caps;
	ordem.insert(ordem.end(), gr->second.begin(), gr->second.end());
	for (const uint32 cid : ordem)
		if (map_session_data* c = it->second.quem.count(cid) ? map_charid2sd(static_cast<int32>(cid)) : nullptr;
			c != nullptr && c->fd == 0 && c->m == s.m && c->state.active && c->prev != nullptr && !pc_isdead(c))
			return c == &s ? nullptr : c;
	return nullptr;
}
/// Lugar de quem ainda está entrando no jogo (composição que chama quem falta, #1554).
std::unordered_map<uint32, int32> g_chega;

uint32 chave_de(const map_session_data& sd) {
	auto it = g_de.find(sd.status.char_id);
	return it == g_de.end() ? 0 : it->second;
}

/// O grupo de que `sd` cuida: o dele, ou o que ele visita (#1604).
uint32 grupo_da(const map_session_data& sd) {
	const uint32 chave = chave_de(sd);
	return chave != 0 ? chave : chave_visitada(sd.status.char_id);
}
/// Estado para a janela: "cid,cid" de quem continua caçando sem você (#1763).
std::string frente_json(const map_session_data& sd) {
	std::string t;
	if (const auto it = g_frente.find(grupo_da(sd)); it != g_frente.end())
		for (const uint32 cid : it->second.quem)
			t += (t.empty() ? "" : ",") + std::to_string(cid);
	return t;
}
bool visita(const map_session_data& sd) { return chave_de(sd) == 0 && chave_visitada(sd.status.char_id) != 0; }

/// #803 (subgrupos): quem o membro segue, guardado no personagem (MG_GRUPO_SEGUE = char_id; 0 = quem você controla).
uint32 segue_cid(map_session_data& s) {
	const int64 v = pc_readglobalreg(&s, add_str("MG_GRUPO_SEGUE"));
	return v > 0 ? static_cast<uint32>(v) : 0;
}

/// Quem `s` segue agora: o membro escolhido, se estiver no grupo, no mesmo mapa e de pé; senão quem tem a conexão. Dois que
/// se seguem: o 2º (quem é seguido por quem ele segue) volta para você. nullptr = sem dono.
map_session_data* seguido(map_session_data& s, map_session_data* dono) {
	const int32 lugar = grupo_lugar(s);
	if (lugar == LUGAR_MISSAO) {   // #1585: a equipe segue o capitão; ele não segue ninguém
		map_session_data* cap = missao_capitao(s);
		return cap != nullptr && cap != &s && cap->m == s.m && !pc_isdead(cap) && cap->state.active && cap->prev != nullptr ? cap : nullptr;
	}
	if (lugar == LUGAR_ESPERA && s.fd == 0 && na_frente(s.status.char_id))
		return frente_capitao(s);   // #1763
	if (lugar != LUGAR_JUNTO && s.fd == 0)
		return nullptr;   // descansando ou esperando: não segue ninguém
	const uint32 alvo = segue_cid(s);
	if (alvo == 0 || alvo == s.status.char_id || dono == nullptr || alvo == dono->status.char_id)
		return dono;
	map_session_data* m = map_charid2sd(static_cast<int32>(alvo));
	if (m == nullptr || chave_de(*m) == 0 || chave_de(*m) != chave_de(s) || (m->fd == 0 && grupo_lugar(*m) != LUGAR_JUNTO) || m->m != s.m || pc_isdead(m) || !m->state.active || m->prev == nullptr)
		return dono;
	if (m->fd == 0 && segue_cid(*m) == s.status.char_id)
		return dono;   // um segue o outro: não andam em roda
	return m;
}

/// Membro carregado do grupo de `sd` pelo nome (sem caixa) ou char_id.
map_session_data* achar_membro(const map_session_data& sd, const std::string& alvo) {
	const uint32 chave = grupo_da(sd);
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
void salvar_grupo(map_session_data& dono, uint32 tirar = 0);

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
	frente_tira(cid);
	auto it = g_grupos.find(chave);
	if (it == g_grupos.end())
		return;
	auto& lista = it->second;
	lista.erase(std::remove(lista.begin(), lista.end(), cid), lista.end());
	// Com uma visita cuidando dele (#1604), o grupo existe até com um só: é para ele que ela volta.
	const auto dn = g_dono.find(chave);
	const map_session_data* dono = dn != g_dono.end() && dn->second != cid ? map_charid2sd(dn->second) : nullptr;
	if (lista.size() <= (dono != nullptr && visita(*dono) ? 0u : 1u)) {
		for (uint32 resto : lista)
			g_de.erase(resto);
		g_grupos.erase(it);
		g_dono.erase(chave);
	}
}

/// Põe um membro sem client perto de x,y (0,0 = qualquer ponto do mapa) e termina a chegada por ele.
bool por_em(map_session_data& membro, int16 m, int16 x, int16 y) {
	if (membro.fd != 0 || !membro.state.active || m < 0)
		return false;
	int16 px = x, py = y;
	const bool perto = x > 0 && y > 0;
	if (!map_search_freecell(nullptr, m, &px, &py, perto ? 2 : -1, perto ? 2 : -1, 1)) {
		if (!perto)
			return false;
		px = x;
		py = y;
	}
	if (membro.state.dead_sit == 2 && pc_setstand(&membro, true))   // sentado no lounge: levanta antes de ir
		clif_standing(membro);
	if (pc_setpos(&membro, map_id2index(m), px, py, CLR_TELEPORT) != SETPOS_OK)
		return false;
	return grupo_aparece(membro);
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
	if (membro.state.dead_sit == 2 && pc_setstand(&membro, true))
		clif_standing(membro);
	if (pc_setpos(&membro, lider.mapindex, x, y, CLR_TELEPORT) != SETPOS_OK)
		return false;
	if (!grupo_aparece(membro))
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
		salvar_grupo(*dono, s->status.char_id);
		const bool fica = morador_fica(*dono, *s);   // #1598: mora no lounge, então não sai do jogo
		avisar_widget(dono);
		if (fica)
			return 0;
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

TIMER_FUNC(grupo_volta_timer);
/// #1737: diferença máxima de nível para dividir a EXP (0 = sem limite).
int64 exp_dif() { return std::clamp<int64>(config_int("grupo", "exp_dif", 15), 0, 1000); }
/// Menor e maior nível de quem da party está no jogo: é o que o char-server confere.
std::pair<int32, int32> niveis_da_party(const party_data& p) {
	int32 menor = 0, maior = 0;
	for (const party_member& pm : p.party.member)
		if (pm.account_id != 0 && pm.online) {
			menor = menor == 0 ? pm.lv : std::min<int32>(menor, pm.lv);
			maior = std::max<int32>(maior, pm.lv);
		}
	return { menor, maior };
}
bool na_lista_salva(map_session_data& sd, uint32 cid);
/// Por que alguém de nível `nivel` não cabe num grupo que vai de `menor` a `maior` (#864). "" = cabe, ou não há limite.
std::string fora_do_limite(const std::string& nome, int32 nivel, int32 menor, int32 maior) {
	const int64 lim = config_int("grupo", "nivel_dif", 0);
	if (lim <= 0 || nivel <= 0 || std::max(maior, nivel) - std::min(menor, nivel) <= lim)
		return "";
	const int64 de = std::max<int64>(1, maior - lim), ate = menor + lim;
	return nome + " (Nv " + std::to_string(nivel) + ") não pode entrar: o limite é de " + std::to_string(lim) + " níveis de diferença no grupo"
		+ (de <= ate ? ", e hoje entra quem tem do Nv " + std::to_string(de) + " ao " + std::to_string(ate) + "." : ", e o grupo de agora já passa disso.");
}
std::string recusa_visita(const map_session_data& sd) {
	return std::string("Você está com ") + sd.status.name + ", que não é do grupo. Volte para alguém do grupo, ou entre no grupo, para fazer isso.";
}

/// #1809: no `data` da troca, acima do char_id: quem você deixa fica em missão.
constexpr int64 TROCA_MISSAO = 1LL << 40;
/// #1819: quando essa missão para (char_id de quem você deixa -> paradas). O timer da troca consome.
std::unordered_map<uint32, std::string> g_troca_paradas;
/// A troca de verdade. Roda num timer: o clif_parse que leu o @grupo continua no laço com o sd antigo.
TIMER_FUNC(grupo_troca_timer) {
	map_session_data* cur = map_charid2sd(id);
	map_session_data* nxt = map_charid2sd(static_cast<int32>(data));
	const bool fica_missao = (static_cast<int64>(data) & TROCA_MISSAO) != 0;
	std::string paradas;
	if (const auto p = g_troca_paradas.find(static_cast<uint32>(id)); fica_missao && p != g_troca_paradas.end()) {
		paradas = p->second;
		g_troca_paradas.erase(p);
	}
	if (cur == nullptr || nxt == nullptr || cur->fd <= 0)
		return 0;
	const int32 fd = cur->fd;
	std::string why = nxt->fd != 0 ? std::string(nxt->status.name) + " já está com uma conexão." : "";
	// #1604: ida para um morador do lounge, e volta dele para alguém do grupo.
	const bool ida = morador_e(nxt->status.char_id) && conta_de(*cur) == conta_de(*nxt);
	const bool volta = !ida && visita(*cur) && chave_de(*nxt) == grupo_da(*cur);
	if (why.empty() && !ida && !volta && (chave_de(*nxt) == 0 || chave_de(*cur) != chave_de(*nxt)))
		why = std::string(nxt->status.name) + " não é do seu grupo.";
	if (why.empty() && (!nxt->state.pc_loaded || pc_isdead(nxt)))
		why = std::string(nxt->status.name) + (pc_isdead(nxt) ? " está morto." : " ainda está carregando.");
	if (why.empty())
		why = impedimento(*cur);
	if (why.empty() && nxt->prev == nullptr && nxt->state.active)
		clif_parse_LoadEndAck(0, nxt);   // teleportado sem client e ainda "chegando": termina a chegada agora (#789)
	if (why.empty())
		why = impedimento(*nxt);
	if (why.empty() && fica_missao)
		why = missao_deixa_nao(*cur, paradas);   // #1809: sem a missão, você continua com ele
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
	// #1553: quem está descansando ou em missão pode ser assumido onde está. O time que estava com você fica esperando ali
	// (se defende, não sai do lugar) até você voltar ou chamar.
	const int32 lnxt = !ida ? grupo_lugar(*nxt) : missao_id(*nxt) != 0 ? static_cast<int32>(LUGAR_MISSAO) : static_cast<int32>(LUGAR_DESCANSO);
	// Você entrou no jogo com alguém fora do limite de nível, sem o grupo, e troca para um do grupo guardado: o grupo volta com ele.
	const bool reune = ida && grupo_da(*cur) == 0 && !pc_readaccountreg(cur, add_str("#MG_GRUPO_SEMVOLTA")) && na_lista_salva(*cur, nxt->status.char_id);
	uint32 visitado = ida ? grupo_da(*cur) : 0;
	if (ida && visitado == 0 && !reune) {   // você estava sem grupo: quem você deixa espera no lounge, e é para ele que se volta
		garantir_tique();
		visitado = cur->status.char_id;
		g_grupos[visitado] = { visitado };
		g_de[visitado] = visitado;
	}
	const bool longe = lnxt == LUGAR_DESCANSO || lnxt == LUGAR_MISSAO;
	const bool eu_cacando = autocaca_em_ciclo(static_cast<int32>(cur->status.char_id));
	// #1763: o Auto Caça estava ligado e você vai para alguém do lounge ou em missão: quem estava com você continua caçando ali, atrás de quem
	// você deixou. Voltar para qualquer um deles junta o time de novo, sem parar a caça. Sem caça (ou na cidade) vale a regra de antes.
	const map_data* cmd = map_getmapdata(cur->m);
	const uint32 chave_cur = chave_de(*cur);
	const bool frente = longe && eu_cacando && chave_cur != 0 && grupo_lugar(*cur) == LUGAR_JUNTO && cmd != nullptr && !cmd->getMapFlag(MF_TOWN)
		&& cmd->instance_id == 0 && !pc_isdead(cur);   // dungeon é de quem você controla: lá vale a regra de antes
	const bool retoma = !ida && lnxt == LUGAR_ESPERA && na_frente(nxt->status.char_id);
	const bool fila_frente = retoma && !g_frente[chave_de(*nxt)].fila.empty();
	std::unordered_set<uint32> religa;   // na volta: quem só guardava ou liderava a frente recomeça no modo dele; o resto nem para
	if (retoma)
		for (const map_session_data* s : grupo_todos(*cur))
			if (!na_frente(s->status.char_id) || frente_capitao(*s) == nullptr)
				religa.insert(s->status.char_id);
	std::vector<uint32> da_frente;
	if (frente)
		for (map_session_data* s : grupo_todos(*cur))
			if (s != nxt && s->m == cur->m && grupo_lugar(*s) == LUGAR_JUNTO && (s == cur || !g_segura.count(chave_cur)))
				da_frente.push_back(s->status.char_id);
	for (map_session_data* s : ida ? std::vector<map_session_data*>{} : grupo_todos(*cur)) {
		if (retoma && grupo_lugar(*s) == LUGAR_ESPERA) {
			grupo_lugar_poe(*s, LUGAR_JUNTO);
			if (s != nxt && religa.count(s->status.char_id))
				autocaca_grupo_parar(s);
		} else if (longe && s != nxt && grupo_lugar(*s) == LUGAR_JUNTO) {
			grupo_lugar_poe(*s, LUGAR_ESPERA);
			if (s != cur && std::find(da_frente.begin(), da_frente.end(), s->status.char_id) == da_frente.end())
				autocaca_grupo_parar(s);   // o tique religa na guarda
		} else if (lnxt == LUGAR_ESPERA && grupo_lugar(*s) == LUGAR_ESPERA) {
			grupo_lugar_poe(*s, LUGAR_JUNTO);
			if (s != nxt)
				autocaca_grupo_parar(s);
		}
	}
	if (nxt->state.dead_sit == 2 && pc_setstand(nxt, true))
		clif_standing(*nxt);
	if (ida) {
		morador_solta(nxt->status.char_id);
		grupo_lugar_poe(*nxt, lnxt == LUGAR_MISSAO ? LUGAR_MISSAO : LUGAR_JUNTO);
	}
	lounge_solta(nxt->status.char_id);
	const map_data* nmd = map_getmapdata(nxt->m);
	const bool cidade = nmd != nullptr && nmd->getMapFlag(MF_TOWN);
	bool continua = false;
	if (lnxt == LUGAR_MISSAO)   // a missão segue: ele continua caçando, agora com você olhando
		continua = autocaca_grupo_assumir(nxt, missao_capitao(*nxt) != nxt);
	else if (retoma && !cidade)   // #1763: já caçava sem você
		continua = autocaca_grupo_assumir(nxt, modo_de(*nxt) == MODO_SEGUIR && segue_cid(*nxt) != 0);
	else if ((modo_de(*nxt) == MODO_SEGUIR && !eu_cacando) || cidade || lnxt != LUGAR_JUNTO)
		autocaca_grupo_parar(nxt);
	else
		continua = autocaca_grupo_assumir(nxt, modo_de(*nxt) == MODO_SEGUIR && segue_cid(*nxt) != 0);
	const bool fila_grupo = autocaca_gfila_largar(cur);   // #842: a fila do grupo vai junto com o controle (#867: só a que anda)
	if (!da_frente.empty()) {
		for (const uint32 cid : da_frente)   // na ida (#1604) o lugar deles ainda é o de antes
			if (map_session_data* s = map_charid2sd(static_cast<int32>(cid)); s != nullptr)
				grupo_lugar_poe(*s, LUGAR_ESPERA);
		s_frente& f = g_frente[chave_cur];
		f.quem.insert(da_frente.begin(), da_frente.end());
		f.caps.erase(std::remove(f.caps.begin(), f.caps.end(), cur->status.char_id), f.caps.end());
		f.caps.insert(f.caps.begin(), cur->status.char_id);
		if (fila_grupo)
			f.fila.insert(cur->status.char_id);
		ShowInfo("Midgard grupo: %zu continuam cacando em %s sem quem voce controla.\n", da_frente.size(), cmd->name);
	}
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
	if (const uint32 chave = ida ? visitado : chave_de(*nxt); chave != 0)
		g_dono[chave] = nxt->status.char_id;
	g_papel_login.insert(nxt->status.char_id);   // o 1º mapa dele não mexe no papel: a troca decide
	if (!continua)
		autocaca_papel(nxt, "jogo");   // #806: quem você assume usa o perfil de jogo; caçando, continua no de membro até a resposta
	ShowInfo("Midgard grupo: conexão %d passou de %s (char %u) para %s (char %u).\n", fd, cur->status.name, cur->status.char_id,
		nxt->status.name, nxt->status.char_id);
	if (pc_setpos(nxt, nxt->mapindex, nxt->x, nxt->y, CLR_OUTSIGHT) != SETPOS_OK)
		ShowWarning("Midgard grupo: pc_setpos falhou depois da troca para %s.\n", nxt->status.name);
	if (ida)
		for (map_session_data* s : visitado != 0 ? grupo_todos(*nxt) : std::vector<map_session_data*>{})
			if (s != nxt && s->fd == 0 && grupo_lugar(*s) != LUGAR_MISSAO && !na_frente(s->status.char_id))   // quem está em missão ou na frente continua
				lounge_descansar(*nxt, *s);
	if ((ida || volta) && chave_de(*cur) == 0)
		morador_chegou(*cur);   // volta para o lounge; se não é da lista dos moradores, sai do jogo
	if (fica_missao)
		if (const std::string por = missao_deixa(*nxt, *cur, paradas); !por.empty()) {
			ShowWarning("Midgard grupo: %s nao ficou em missao: %s\n", cur->status.name, por.c_str());
			grupo_notifica(nxt, "missao", cur->status.char_id, std::string(cur->status.name) + " não ficou em missão. " + por);
		}
	if (volta)
		if (const auto g = g_grupos.find(chave_de(*nxt)); g != g_grupos.end() && g->second.size() <= 1) {   // você não tinha grupo
			const uint32 chave = g->first;
			g_grupos.erase(g);
			g_dono.erase(chave);
			g_de.erase(nxt->status.char_id);
			grupo_lugar_poe(*nxt, LUGAR_JUNTO);
		}
	if (reune)
		add_timer(gettick() + 1500, grupo_volta_timer, static_cast<int32>(nxt->status.char_id), 0);
	if (retoma && fila_frente && !cidade)
		autocaca_gfila_continuar(nxt);   // #1763: a fila de Caçadas do grupo volta com você
	else if (!ida && fila_grupo && nxt->m == cur->m)
		autocaca_gfila_continuar(nxt);   // #842: o bot de quem você assume continua a fila do grupo (mesma parada, ou a próxima)
	return 0;
}

/// #864: limite de diferença de nível no grupo (config `grupo.nivel_dif`, 0 = sem limite). Só vale para chamar alguém novo:
/// `limite` = false na volta do grupo ao entrar no jogo (quem já era do grupo continua, mesmo que passe do limite).
/// `depois` (#1547) = o motivo é passageiro: dá para tentar de novo daqui a pouco.
/// `morador` (#1598): vai para o lounge sem entrar no grupo; não confere o nível nem as vagas.
void chegou(map_session_data& s, map_session_data& lider, bool entrando = false);
void ordenar_grupo(map_session_data& lider);
std::string carregar(map_session_data& sd, const std::string& alvo, bool limite = true, bool* depois = nullptr, bool morador = false) {
	auto passa = [depois](const std::string& motivo) {
		if (depois != nullptr)
			*depois = true;
		return motivo;
	};
	if (!morador && visita(sd))
		return passa(recusa_visita(sd));   // senão o novo membro abriria outro grupo, com a visita dentro
	ler_contas();   // Ligar à conta de novo cria outra conta interna (a de antes foi apagada no Desligar): o cache ficaria velho
	if (carregando_quantos() > 4)
		return passa("espere os que estão carregando.");
	const uint32 chave = chave_de(sd);
	if (!morador && chave != 0 && g_grupos[chave].size() >= MAX_MEMBROS)
		return "o grupo já tem " + std::to_string(MAX_MEMBROS) + " personagens.";
	const bool numero = !alvo.empty() && alvo.find_first_not_of("0123456789") == std::string::npos;
	char esc[NAME_LENGTH * 2 + 1];
	Sql_EscapeStringLen(mmysql_handle, esc, alvo.c_str(), std::min(alvo.size(), size_t(NAME_LENGTH)));
	const std::string onde = numero ? "c.`char_id` = " + std::to_string(std::strtoul(alvo.c_str(), nullptr, 10)) : "c.`name` = '" + std::string(esc) + "'";
	if (SQL_ERROR == Sql_Query(mmysql_handle,
			"SELECT c.`char_id`, c.`account_id`, c.`name`, c.`sex`, l.`sex`, c.`base_level` FROM `char` c LEFT JOIN `login` l ON l.`account_id` = c.`account_id` WHERE %s LIMIT 1",
			onde.c_str())) {
		Sql_ShowDebug(mmysql_handle);
		return passa("erro ao ler o personagem no banco.");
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
	map_session_data* solto = map_charid2sd(cid);
	if (solto != nullptr && (solto->fd != 0 || chave_de(*solto) != 0 || carregando(cid) || conta_principal(solto->status.account_id) != conta_de(sd)))
		solto = nullptr;
	if (solto == nullptr && (map_charid2sd(cid) != nullptr || carregando(cid)))
		return passa(nome + " já está no jogo.");
	if (limite && !morador) {
		// faixa do grupo de agora: quem você controla e quem está com você
		int32 menor = sd.status.base_level, maior = sd.status.base_level;
		if (auto it = g_grupos.find(chave); it != g_grupos.end())
			for (uint32 outro : it->second)
				if (map_session_data* s = map_charid2sd(outro); s != nullptr) {
					menor = std::min<int32>(menor, s->status.base_level);
					maior = std::max<int32>(maior, s->status.base_level);
				}
		if (const std::string por = fora_do_limite(nome, nivel, menor, maior); !por.empty())
			return por;
	}
	if (solto != nullptr) {
		if (morador)
			return passa(nome + " já está no jogo.");
		// Já no mundo, fora do grupo: morador do lounge (#1598), ou ficou solto quando o dono saiu durante a espera de logout.
		if (limite)
			missao_tira(*solto, "foi chamado para o grupo");   // #1738
		morador_solta(cid);
		entrar_no_grupo(sd, cid);
		ordenar_grupo(sd);
		salvar_grupo(sd);
		autocaca_grupo_parar(solto);
		if (limite)
			grupo_lugar_poe(*solto, LUGAR_JUNTO);   // chamado agora; no Desfazer e na composição vale o lugar de antes
		chegou(*solto, sd);
		ShowInfo("Midgard grupo: %s trouxe para o grupo %s (char %u), que já estava no mundo.\n", sd.status.name, nome.c_str(), cid);
		return "carregando " + nome + "...";
	}
	if (map_id2sd(aid) != nullptr || chrif_search(aid) != nullptr)
		return passa("a conta de " + nome + " já tem um personagem no jogo.");
	if (auto it = g_grupos.find(chave); it != g_grupos.end())
		for (uint32 outro : it->second)
			if (map_session_data* s = map_charid2sd(outro); s != nullptr && s->status.account_id == aid)
				return "já há um personagem dessa conta no grupo.";
	if (!chrif_isconnected())
		return passa("char-server desconectado.");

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
	g_carregando[cid] = { sd.status.char_id, aid, gettick(), morador };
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
/// `missao` (#1809): o morador que você deixa fica em missão no mapa em que está, até uma das `paradas` (#1819).
std::string acao_trocar(map_session_data& sd, const std::string& alvo, bool missao = false, const std::string& paradas = "") {
	map_session_data* nxt = achar_membro(sd, alvo);
	if (nxt == nullptr)
		nxt = morador_achar(sd, std::strtoul(alvo.c_str(), nullptr, 10));   // #1604
	if (nxt == &sd)
		return "você já está com esse personagem.";
	if (nxt != nullptr)
		prosa_solta(nxt->status.char_id);   // com placa na cabeça (sala de conversa) a troca seria recusada (#1612)
	if (nxt == nullptr)
		return "não achei " + alvo + " no seu grupo.";
	if (missao) {
		if (!visita(sd))
			return "só quem mora no lounge fica em missão na troca.";
		if (const std::string por = missao_deixa_nao(sd, paradas); !por.empty())
			return por;
		g_troca_paradas[sd.status.char_id] = paradas;
	}
	add_timer(gettick() + 1, grupo_troca_timer, static_cast<int32>(sd.status.char_id), static_cast<intptr_t>(nxt->status.char_id | (missao ? TROCA_MISSAO : 0)));
	return "";
}

/// `todos` (o "Chamar todos"): também quem descansa ou espera. Sem isso, só quem já está com você (dungeons). Quem está em missão só
/// vem se for chamado pelo nome (`so`).
int32 acao_chamar(map_session_data& sd, uint32 so = 0, bool todos = true) {
	if (visita(sd))
		return 0;   // #1604: o grupo não vem para o lado de quem não é dele (o limite de nível)
	int32 n = 0;
	const std::vector<map_session_data*> grupo = grupo_todos(sd);
	for (map_session_data* s : grupo) {
		if (s == &sd || s->fd != 0 || (so != 0 && s->status.char_id != so))
			continue;
		const int32 lugar = grupo_lugar(*s);
		if (so == 0 && (lugar == LUGAR_MISSAO || (!todos && lugar != LUGAR_JUNTO)))
			continue;
		n += grupo_trazer(sd, *s) ? 1 : 0;
	}
	if (todos && grupo_lugar(sd) != LUGAR_MISSAO)
		grupo_lugar_poe(sd, LUGAR_JUNTO);   // você saiu do descanso com a turma: na próxima troca ele não volta sozinho para lá
	return n;
}
/// "Ir sozinho" (#1551): quem está com você, ou esperando, vai descansar.
int32 acao_sozinho(map_session_data& sd) {
	int32 n = 0;
	for (map_session_data* s : grupo_todos(sd))
		if (s != &sd && s->fd == 0 && (grupo_lugar(*s) == LUGAR_JUNTO || grupo_lugar(*s) == LUGAR_ESPERA)) {
			lounge_descansar(sd, *s);
			++n;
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
		return nome + (morador_e(cid) ? " está no lounge: tire de lá primeiro e tente de novo." : " está no jogo: tire do grupo primeiro (ele sai do mundo) e tente de novo.");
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
/// Sem custo por enquanto (decisão pendente do usuário). Vale em qualquer mapa (#1625: a trava de teleporte não conta).
std::string acao_ir(map_session_data& sd, uint32 cid) {
	map_session_data* m = cid != 0 ? achar_membro(sd, std::to_string(cid)) : nullptr;
	if (m == nullptr)
		m = morador_achar(sd, cid);   // #1738: a equipe pode ser só de moradores
	if (m == nullptr || m == &sd)
		return "Escolha outro personagem do grupo.";
	if (m->prev == nullptr || !m->state.active)
		return std::string(m->status.name) + " está entrando no mapa.";
	if (pc_isdead(&sd))
		return "Você está caído.";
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
	auto it = g_grupos.find(grupo_da(sd));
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

/// Lista guardada do grupo (#788), na ordem da barra.
std::vector<uint32> lista_salva(map_session_data& sd) {
	std::vector<uint32> v;
	const char* txt = pc_readaccountregstr(&sd, add_str("#MG_GRUPO$"));
	std::istringstream in(txt != nullptr ? txt : "");
	for (std::string tok; std::getline(in, tok, ',');)
		if (const uint32 c = std::strtoul(tok.c_str(), nullptr, 10); c != 0 && std::find(v.begin(), v.end(), c) == v.end())
			v.push_back(c);
	return v;
}

/// Tira do jogo (salva antes) quem está sem client: `alvo` nome/char_id ou "todos". Devolve quantos.
size_t acao_soltar(map_session_data& sd, const std::string& alvo) {
	std::vector<uint32> sair;
	if (alvo == "todos") {
		if (auto it = g_grupos.find(grupo_da(sd)); it != g_grupos.end())
			for (uint32 cid : it->second)
				if (map_session_data* s = map_charid2sd(cid); s != nullptr && s->fd == 0)
					sair.push_back(cid);
	} else if (map_session_data* s = achar_membro(sd, alvo); s != nullptr && s->fd == 0) {
		sair.push_back(s->status.char_id);
	}
	const std::vector<uint32> salva = lista_salva(sd);
	for (uint32 cid : sair) {
		g_solto[cid] = { gettick(), static_cast<size_t>(std::find(salva.begin(), salva.end(), cid) - salva.begin()) };   // #1549: Desfazer
		map_session_data* s = map_charid2sd(cid);
		if (s != nullptr) {
			missao_tira(*s, "saiu do grupo");
			grupo_lugar_poe(*s, LUGAR_JUNTO);
		}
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
	if (auto it = g_grupos.find(grupo_da(sd)); it != g_grupos.end())
		membros = it->second;
	else
		membros.push_back(sd.status.char_id);
	std::unordered_set<uint32> contas_no_mapa;
	std::unordered_map<uint32, uint32> contas_do_lounge;   // #1598: conta de login -> morador que está no mundo
	for (const map_session_data* s : morador_todos(sd))
		contas_do_lounge[s->status.account_id] = s->status.char_id;
	contas_no_mapa.insert(sd.status.account_id);
	const auto linha = [](map_session_data* s) {
		const uint32 cid = s->status.char_id;
		const status_data& st = s->battle_status;
		return "[" + std::to_string(cid) + ",\"" + jesc(s->status.name) + "\"," + std::to_string(s->status.class_) + ","
			+ std::to_string(s->status.base_level) + "," + std::to_string(s->status.job_level) + "," + std::to_string(st.hp) + "," + std::to_string(st.max_hp)
			+ "," + std::to_string(st.sp) + "," + std::to_string(st.max_sp) + ",\"" + jesc(map_getmapdata(s->m)->name) + "\"," + (s->fd > 0 ? "1" : "0") + ","
			+ (pc_isdead(s) ? "1" : "0") + "," + std::to_string(missao_modo(*s, modo_de(*s))) + ",\"" + jesc(s->fd > 0 ? "" : autocaca_estado(cid)) + "\"," + aparencia(*s) + ","
			+ (s->status.account_id == conta_de(*s) ? "1" : "0") + "," + std::to_string(missao_guia(*s, segue_cid(*s))) + "," + mochila(*s) + ","
			+ std::to_string(grupo_lugar(*s)) + "," + std::to_string(missao_id(*s)) + "," + std::to_string(tempo_saldo(*s)) + "," + std::to_string(lounge_pose(cid)) + "," + std::to_string(s->id) + ",\"" + prosa_humor(cid) + "\"," + std::to_string(st.ap) + "," + std::to_string(st.max_ap) + "," + std::to_string(missao_mapa(*s)) + "]";   // #1809: 0 = o mapa serve para missão; #813: líder na principal; #803: quem segue; #828: zeny, mochila, peso; #1752: AP (0 de 0 = a classe não tem)
	};
	std::string cm;   // #1749: os seis espaços de comida de cada um ("espaço:item:faltam:ao todo,..."), só de quem tem algo
	const auto come = [&cm](const map_session_data& s) {
		if (const std::string t = mesa_text(s); t != "-")
			cm += (cm.empty() ? "\"" : ",\"") + std::to_string(s.status.char_id) + "\":\"" + t + "\"";
	};
	for (uint32 cid : membros) {
		map_session_data* s = map_charid2sd(cid);
		if (s == nullptr)
			continue;
		contas_no_mapa.insert(s->status.account_id);
		g += (g.empty() ? "" : ",") + linha(s);
		come(*s);
	}
	std::string mm;   // #1738: moradores que estão no mundo, no formato de `g` (missão, tempo, vida, mochila)
	for (map_session_data* s : morador_todos(sd))
		if (s->state.active && s->prev != nullptr)
			mm += (mm.empty() ? "" : ",") + linha(s);
	const map_session_data* principal = map_id2sd(conta_de(sd));   // #1604: quem está na conta principal; a volta à seleção passa por ele
	if (principal != nullptr && !principal->state.active)
		principal = nullptr;
	const bool fora = visita(sd);   // #1604: você joga com um morador; a linha dele vai à parte
	if (fora)
		come(sd);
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
			if (cid == sd.status.char_id || std::find(membros.begin(), membros.end(), cid) != membros.end())
				continue;
			std::string look = "[";
			for (int32 i = 7; i <= 17; ++i)
				look += std::string(i > 7 ? "," : "") + (d[i] != nullptr ? d[i] : "0");
			look += ",\"" + armario_pilha_de(cid) + "\"]";   // camadas do Armário (#1297)
			const auto mora = contas_do_lounge.find(aid);
			c += std::string(c.empty() ? "" : ",") + "[" + std::to_string(cid) + ",\"" + jesc(d[2]) + "\"," + d[3] + "," + d[4] + "," + (d[5][0] != '0' ? "1" : "0")
				+ "," + (contas_no_mapa.count(aid) || (mora != contas_do_lounge.end() && mora->second != cid) ? "0" : "1") + "," + d[6] + "," + look + ",\"" + jesc(d[18]) + "\","
				+ (mora != contas_do_lounge.end() && mora->second == cid ? "1" : "0") + "]";
		}
		Sql_FreeResult(mmysql_handle);
	} else {
		Sql_ShowDebug(mmysql_handle);
	}
	// #1547: quem falta entrar: [cid,"nome",classe,base,"motivo",desistiu,novo,lugar na lista salva]
	std::string f;
	if (auto it = g_falta.find(conta_de(sd)); it != g_falta.end()) {
		const std::vector<uint32> salva = lista_salva(sd);
		for (const s_falta& x : it->second)
			if (std::find(membros.begin(), membros.end(), x.cid) == membros.end())
				f += std::string(f.empty() ? "" : ",") + "[" + std::to_string(x.cid) + ",\"" + jesc(x.nome.c_str()) + "\"," + std::to_string(x.job) + ","
					+ std::to_string(x.base) + ",\"" + jesc(x.motivo.c_str()) + "\"," + (x.desistiu ? "1" : "0") + "," + (x.novo ? "1" : "0") + ","
					+ std::to_string(std::find(salva.begin(), salva.end(), x.cid) - salva.begin()) + "]";
	}
	const party_data* p = sd.status.party_id ? party_search(sd.status.party_id) : nullptr;
	const int32 volta = pc_readaccountreg(&sd, add_str("#MG_GRUPO_SEMVOLTA")) ? 0 : 1;
	return "{\"me\":" + std::to_string(sd.status.char_id) + ",\"pr\":" + (principal != nullptr ? "[" + std::to_string(principal->status.char_id) + ",\"" + jesc(principal->status.name) + "\"]" : "0") + ",\"v\":" + (fora ? linha(&sd) : "0") + ",\"g\":[" + g + "],\"c\":[" + c + "],\"f\":[" + f + "],\"o\":{\"volta\":" + std::to_string(volta)
		+ ",\"exp\":" + std::to_string(p != nullptr ? int(p->party.exp) : 0) + ",\"party\":" + std::to_string(p != nullptr ? 1 : 0)
		+ ",\"nivel\":" + std::to_string(config_int("grupo", "nivel_dif", 0))   // #864
		+ ",\"expnivel\":" + std::to_string(exp_dif())   // #1737
		+ ",\"revive\":" + std::to_string(pc_readaccountreg(&sd, add_str("#MG_GRUPO_REVIVE")) ? 1 : 0)   // #869
		+ ",\"loot\":" + std::to_string(pc_readaccountreg(&sd, add_str("#MG_GRUPO_SEMLOOT")) ? 0 : 1)   // #1548
		+ ",\"lootc\":" + std::to_string(pc_readaccountreg(&sd, add_str("#MG_GRUPO_LOOTCHEFE")) ? 1 : 0)   // #1551 em diante: segurar, avisos desligados e as opções das missões
		+ ",\"segura\":" + std::to_string(g_segura.count(chave_de(sd)) ? 1 : 0) + ",\"fr\":[" + frente_json(sd) + "],\"avisos\":" + std::to_string(pc_readaccountreg(&sd, add_str("#MG_GRUPO_AVISOS")))
		+ missao_opcoes_json() + "},\"mr\":" + morador_json(sd) + ",\"mm\":[" + mm + "]" + ",\"ms\":" + missao_resumo_json(sd) + (conta ? ",\"cp\":" + comp_json(sd) : "")
		+ ",\"cm\":{" + cm + "}}";   // no fim: os tempos mudam a cada pedido, e o client compara o resto (GrupoWidget.js)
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
	chegou(*s, *lider, true);
	return 0;
}
/// Já é do grupo e está pronto: vai para o lugar dele (ao lado de quem chamou, no lounge ou de volta à missão).
void chegou(map_session_data& s, map_session_data& lider, bool entrando) {
	if (const auto ch = g_chega.find(s.status.char_id); ch != g_chega.end()) {   // #1554: a composição disse onde ele fica
		grupo_lugar_poe(s, ch->second);
		g_chega.erase(ch);
	}
	int32 lugar = grupo_lugar(s);
	if (lugar == LUGAR_ESPERA || (lugar == LUGAR_MISSAO && missao_id(s) == 0))
		grupo_lugar_poe(s, lugar = lugar == LUGAR_ESPERA ? LUGAR_JUNTO : LUGAR_DESCANSO);
	if (lugar == LUGAR_DESCANSO || lugar == LUGAR_MISSAO) {   // #1551: o lugar é lembrado; a missão leva daqui
		grupo_aparece(s);
		if (!lounge_ficar(lider, s) && !lounge_por(lider, s))   // já está no lounge: sem teleporte (#1623)
			colocar(s, lider);
		avisar_widget(&lider, std::string("ok ") + s.status.name + (lugar == LUGAR_MISSAO ? " voltou para a missão." : " entrou e foi descansar."));
		return;
	}
	// #1623: entrou no jogo e já apareceu do seu lado: não precisa pular de uma célula para outra
	const bool perto = (entrando && s.m == lider.m && distance_bl(&s, &lider) <= 5 && grupo_aparece(s)) || colocar(s, lider);
	avisar_widget(&lider, std::string(perto ? "ok " : "erro ") + s.status.name
		+ (perto ? " entrou ao seu lado." : " entrou, mas não consegui pôr ao seu lado: use ⤓ para chamar."));
}
/// #1547: a ordem da barra é a da lista guardada, não a de quem carregou primeiro.
void ordenar_grupo(map_session_data& lider) {
	const std::vector<uint32> salva = lista_salva(lider);
	auto& membros = g_grupos[chave_de(lider)];
	std::stable_sort(membros.begin(), membros.end(), [&salva](uint32 a, uint32 b) {
		return std::find(salva.begin(), salva.end(), a) < std::find(salva.begin(), salva.end(), b);
	});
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
///   - quem você controla sem party: cria "Grupo <nome>" (nome já usado: "Grupo <char_id>"; os dois usados: com um número no fim, #1741);
///   - membro em outra party: sai dela; sem party: entra na sua;
///   - líder diferente de quem você controla: passa a liderança.
std::unordered_map<uint32, std::pair<int32, t_tick>> g_party_criar;   // char_id -> (tentativas, quando)
void cuidar_party(map_session_data& dono, const std::vector<uint32>& membros) {
	if (dono.party_creating || dono.party_joining || missao_party(dono))
		return;
	if (dono.status.party_id == 0) {
		auto& [tent, quando] = g_party_criar[dono.status.char_id];
		if (tent >= 3 || (tent > 0 && DIFF_TICK(gettick(), quando) < 10000))
			return;
		std::string nome = tent == 0 ? std::string("Grupo ") + dono.status.name : "Grupo " + std::to_string(dono.status.char_id);
		if (tent >= 2)
			nome += " " + std::to_string(gettick() % 10000);   // #1741: um nome que não repete, para o grupo nunca ficar sem party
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
		if (s->status.party_id == dono.status.party_id || missao_party(*s))   // #1738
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

}  // namespace

void grupo_cuidar(map_session_data& s, map_session_data& guia, int32 modo) {
	const uint32 cid = s.status.char_id;
	if (s.m != guia.m) {
		autocaca_grupo_parar(&s);
		colocar(s, guia);
		g_longe.erase(cid);
		return;
	}
	// Seguir e ficou longe (preso atrás de algo, caminho que não fecha) por uns segundos: vem para o lado de quem ele segue
	// (você ou, no subgrupo #803, o membro escolhido).
	map_session_data* perto = seguido(s, &guia);
	if (perto == nullptr)
		perto = &guia;
	if (modo == MODO_SEGUIR && distance_bl(&s, perto) > LONGE_CELULAS) {
		auto [it, novo] = g_longe.try_emplace(cid, gettick());
		if (!novo && DIFF_TICK(gettick(), it->second) >= LONGE_MS) {
			autocaca_grupo_parar(&s);
			colocar(s, *perto);
			g_longe.erase(cid);
			return;
		}
	} else {
		g_longe.erase(cid);
	}
	if (modo == MODO_PARADO) {
		if (autocaca_is_hunting(cid))
			autocaca_grupo_parar(&s);
		return;
	}
	if (autocaca_is_hunting(cid) || autocaca_grupo_cacar(&s, modo == MODO_SEGUIR))
		return;
	if (modo == MODO_SEGUIR)
		andar_ate(s, *perto);   // cidade ou mapa sem grade: o bot não caça, mas ele vem junto
}

namespace {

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
		const bool eh_visita = chave_de(*dono) != chave;   // #1604
		const bool revive = !eh_visita && dmd != nullptr && dmd->getMapFlag(MF_TOWN) && pc_readaccountreg(dono, add_str("#MG_GRUPO_REVIVE")) != 0;
		for (uint32 cid : membros) {
			map_session_data* s = map_charid2sd(cid);
			if (revive && s != nullptr && s != dono && s->fd == 0 && s->state.active && pc_isdead(s) && !g_espera.count(cid) && grupo_lugar(*s) == LUGAR_JUNTO) {
				autocaca_grupo_parar(s);
				status_revive(s, 100, 100, 0);
				colocar(*s, *dono);
				g_longe.erase(cid);
				avisar_widget(dono, std::string("ok ") + s->status.name + " ressuscitou e veio para o seu lado.");
				continue;
			}
			if (s == nullptr || s == dono || s->fd != 0 || !s->state.active || g_espera.count(cid) || (pc_isdead(s) && grupo_lugar(*s) != LUGAR_DESCANSO))
				continue;
			// Teleportado (Asa, habilidade, portal) e sem client para dizer "cheguei": fica fora do mapa, invisível e
			// "entrando no mapa" para a troca. O servidor termina a chegada por ele.
			if (s->prev == nullptr) {
				if (s->state.pc_loaded)
					clif_parse_LoadEndAck(0, s);
				continue;
			}
			const int32 lugar = grupo_lugar(*s);
			if (lugar == LUGAR_MISSAO)
				continue;   // missao_tique
			if (lugar == LUGAR_ESPERA && na_frente(cid)) {   // #1763: continua caçando sem você
				if (map_session_data* cap = frente_capitao(*s); cap != nullptr)
					grupo_cuidar(*s, *cap, modo_de(*s));
				else if (!autocaca_is_hunting(cid))
					autocaca_grupo_cacar(s, false);
				continue;
			}
			if (lugar == LUGAR_DESCANSO || eh_visita) {   // a visita não leva ninguém junto
				if (lugar != LUGAR_DESCANSO)
					lounge_descansar(*dono, *s);
				lounge_cuidar(*dono, *s);
				continue;
			}
			if (lugar == LUGAR_ESPERA || (g_segura.count(chave) && s->m == dono->m)) {   // #1553, #1561: fica ali e se defende
				if (!autocaca_is_hunting(cid))
					autocaca_grupo_guardar(s);
				continue;
			}
			grupo_cuidar(*s, *dono, modo_de(*s));
		}
		if (dono->state.active && grupo_lugar(*dono) == LUGAR_DESCANSO && dono->m != lounge_mapa(*dono))
			grupo_lugar_poe(*dono, LUGAR_JUNTO);   // saiu do lounge com você: já não está descansando
		missao_tique(*dono);
		extra_tique(*dono);
		if (!eh_visita)
			cuidar_party(*dono, membros);
	}
	return 0;
}

/// Quem está no grupo fica guardado na conta principal (#788, `#MG_GRUPO$`: char_ids separados por vírgula), para o grupo
/// voltar no próximo login. Grava quando alguém entra ou é solto; sair do jogo com a conexão não mexe (o grupo volta).
/// #1547: a lista só muda quando o JOGADOR põe, tira ou ordena alguém. Quem não está no mundo (não conseguiu entrar, ou o
/// servidor está desligando) continua nela, no mesmo lugar. Antes a lista era sempre "quem está aqui agora": no desligamento
/// cada membro saía e a gravação seguinte já não o tinha, até sobrar uma lista vazia. `tirar` = quem o jogador tirou.
void gravar_lista(map_session_data& dono, const std::vector<uint32>& lista) {
	std::string txt;
	for (uint32 cid : lista)
		txt += (txt.empty() ? "" : ",") + std::to_string(cid);
	pc_setaccountregstr(&dono, add_str("#MG_GRUPO$"), txt.c_str());
}
void salvar_grupo(map_session_data& dono, uint32 tirar) {
	if (dono.fd <= 0 || !dono.vars_ok)
		return;
	std::vector<uint32> grupo;
	if (auto it = g_grupos.find(grupo_da(dono)); it != g_grupos.end())
		grupo = it->second;
	// Com a volta desligada ninguém ausente é esperado: vale quem está aqui.
	const bool volta = pc_readaccountreg(&dono, add_str("#MG_GRUPO_SEMVOLTA")) == 0;
	gravar_lista(dono, grupo_lista_juntar(volta ? lista_salva(dono) : std::vector<uint32>{}, grupo, tirar));
}

/// #1547: a fila de quem falta entrar, uma vez por segundo enquanto houver alguém tentando. `data` = conta principal.
TIMER_FUNC(grupo_fila_timer) {
	const uint32 p = static_cast<uint32>(data);
	map_session_data* dono = nullptr;
	for (map_session_data* s : online_da_principal(p, nullptr))
		if (s->fd > 0)
			dono = s;
	auto it = g_falta.find(p);
	if (it == g_falta.end() || dono == nullptr) {   // saiu do jogo: a lista guardada fica inteira e a volta recomeça no login
		g_falta.erase(p);
		g_fila_ligada.erase(p);
		return 0;
	}
	bool mudou = false, tentando = false;
	if (dono->prev != nullptr && dono->vars_ok && !dono->state.warping) {
		std::vector<s_falta>& fila = it->second;
		std::vector<std::string> recusas;
		for (size_t i = 0; i < fila.size();) {
			s_falta& f = fila[i];
			map_session_data* s = map_charid2sd(static_cast<int32>(f.cid));
			if (f.cid == dono->status.char_id || (s != nullptr && chave_de(*s) != 0 && chave_de(*s) == chave_de(*dono))) {
				fila.erase(fila.begin() + i);   // entrou (ou é quem você controla)
				mudou = true;
				continue;
			}
			const t_tick agora = gettick();
			if (f.desistiu || carregando(f.cid) || DIFF_TICK(f.prox, agora) > 0) {
				++i;
				continue;
			}
			if (f.pedido) {
				f.pedido = false;
				f.motivo = "o servidor não deixou " + f.nome + " entrar.";
			}
			bool passageiro = true;
			if (DIFF_TICK(agora, f.ate) < 0) {
				f.prox = agora + 2000;
				passageiro = false;
				const std::string r = carregar(*dono, std::to_string(f.cid), f.novo, &passageiro);
				if (r.rfind("carregando", 0) == 0) {
					f.pedido = true;
					passageiro = true;
				} else {
					f.motivo = r;
				}
				if (passageiro) {
					++i;
					continue;
				}
			}
			mudou = true;
			if (f.novo) {
				recusas.push_back(f.motivo.empty() ? f.nome + " não entrou." : f.motivo);
				fila.erase(fila.begin() + i);
				continue;
			}
			ShowInfo("Midgard grupo: %s não voltou para o grupo de %s: %s\n", f.nome.c_str(), dono->status.name, f.motivo.c_str());
			f.desistiu = true;
			++i;
		}
		for (const std::string& r : recusas)
			avisar_widget(dono, "erro " + r);
	}
	for (const s_falta& f : it->second)
		tentando = tentando || !f.desistiu;
	if (it->second.empty())
		g_falta.erase(it);
	if (mudou)
		avisar_widget(dono);
	if (tentando)
		add_timer(gettick() + 1000, grupo_fila_timer, 0, data);
	else
		g_fila_ligada.erase(p);
	return 0;
}
void ligar_fila(uint32 principal) {
	static bool nome = false;
	if (!nome) {
		nome = true;
		add_timer_func_list(grupo_fila_timer, "grupo_fila_timer");
	}
	if (g_fila_ligada.insert(principal).second)
		add_timer(gettick() + 1, grupo_fila_timer, 0, static_cast<intptr_t>(principal));
}

/// Põe na fila quem falta entrar. Devolve quantos; char_id que não é da conta (ou foi apagado) sai da lista guardada.
size_t por_na_fila(map_session_data& sd, const std::vector<uint32>& cids, bool novo) {
	const uint32 p = conta_de(sd);
	std::string ids;
	std::vector<uint32> quero;
	for (uint32 cid : cids) {
		map_session_data* s = map_charid2sd(static_cast<int32>(cid));
		if (cid == 0 || cid == sd.status.char_id || (s != nullptr && chave_de(*s) != 0 && chave_de(*s) == grupo_da(sd)))
			continue;
		quero.push_back(cid);
		ids += (ids.empty() ? "" : ",") + std::to_string(cid);
	}
	if (quero.empty())
		return 0;
	std::unordered_map<uint32, s_falta> achados;
	if (SQL_SUCCESS != Sql_Query(mmysql_handle, "SELECT `char_id`, `name`, `class`, `base_level` FROM `char` WHERE `char_id` IN (%s) AND `account_id` IN (%s)",
			ids.c_str(), contas_sql(p).c_str())) {
		Sql_ShowDebug(mmysql_handle);
		return 0;
	}
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		char* d[4] = {};
		for (int32 i = 0; i < 4; ++i)
			Sql_GetData(mmysql_handle, i, &d[i], nullptr);
		s_falta f;
		f.cid = std::strtoul(d[0], nullptr, 10);
		f.nome = d[1] != nullptr ? d[1] : "";
		f.job = d[2] != nullptr ? std::atoi(d[2]) : 0;
		f.base = d[3] != nullptr ? std::atoi(d[3]) : 0;
		achados[f.cid] = f;
	}
	Sql_FreeResult(mmysql_handle);
	size_t n = 0;
	std::vector<s_falta>& fila = g_falta[p];
	for (uint32 cid : quero) {
		auto a = achados.find(cid);
		if (a == achados.end()) {
			std::vector<uint32> l = lista_salva(sd);
			if (auto x = std::find(l.begin(), l.end(), cid); x != l.end()) {
				l.erase(x);
				gravar_lista(sd, l);
			}
			continue;
		}
		s_falta f = a->second;
		g_cancelado.erase(cid);
		f.novo = novo;
		f.ate = gettick() + (novo ? 30000 : 90000);   // a espera de logout do rAthena leva até 10 s; o pedido perdido, 60 s
		auto x = std::find_if(fila.begin(), fila.end(), [cid](const s_falta& y) { return y.cid == cid; });
		if (x != fila.end())
			*x = f;
		else
			fila.push_back(f);
		++n;
	}
	if (fila.empty())
		g_falta.erase(p);
	else
		ligar_fila(p);
	return n;
}

std::vector<uint32> ler_cids(const std::string& txt) {
	std::vector<uint32> v;
	std::istringstream in(txt);
	for (std::string tok; std::getline(in, tok, ',');)
		if (const uint32 c = std::strtoul(tok.c_str(), nullptr, 10); c != 0 && std::find(v.begin(), v.end(), c) == v.end())
			v.push_back(c);
	return v;
}

/// Tira da lista guardada e da fila quem ainda não entrou (#1547); se o char-server já foi chamado, sai assim que chegar (#1549).
void esquecer(map_session_data& sd, uint32 cid) {
	std::vector<uint32> l = lista_salva(sd);
	l.erase(std::remove(l.begin(), l.end(), cid), l.end());
	gravar_lista(sd, l);
	if (auto it = g_falta.find(conta_de(sd)); it != g_falta.end()) {
		auto& v = it->second;
		v.erase(std::remove_if(v.begin(), v.end(), [cid](const s_falta& f) { return f.cid == cid; }), v.end());
	}
	if (carregando(cid))
		g_cancelado.insert(cid);
}

/// #1549: Desfazer de uma retirada. Quem foi tirado há pouco volta para o mesmo lugar da lista, sem passar pelo limite de nível.
size_t acao_desfazer(map_session_data& sd, const std::string& alvo) {
	std::vector<std::pair<size_t, uint32>> volta;
	for (uint32 cid : ler_cids(alvo))
		if (auto it = g_solto.find(cid); it != g_solto.end()) {
			if (DIFF_TICK(gettick(), it->second.quando) <= DESFAZER_MS)
				volta.push_back({ it->second.lugar, cid });
			g_solto.erase(it);
		}
	std::sort(volta.begin(), volta.end());
	std::vector<uint32> l = lista_salva(sd), cids;
	for (const auto& [lugar, cid] : volta) {
		l.erase(std::remove(l.begin(), l.end(), cid), l.end());
		l.insert(l.begin() + std::min(lugar, l.size()), cid);
		cids.push_back(cid);
	}
	if (cids.empty())
		return 0;
	gravar_lista(sd, l);
	return por_na_fila(sd, cids, false);
}

/// Login (#788): quem estava no grupo da última vez volta ao seu lado. Uma vez por login; a fila cuida do resto (#1547).
std::unordered_set<uint32> g_voltou;
/// Quem entrou no jogo sem trazer o grupo, por estar fora do limite de nível (#1604): quem é do grupo e mora no lounge vai para lá.
std::unordered_set<uint32> g_sem_grupo;
bool na_lista_salva(map_session_data& sd, uint32 cid) {
	const std::vector<uint32> l = lista_salva(sd);
	return std::find(l.begin(), l.end(), cid) != l.end();
}
/// Quem não é do grupo guardado e está longe demais no nível de alguém dele entra sozinho. "" = o grupo vem.
std::string volta_recusa(map_session_data& sd) {
	const std::vector<uint32> l = lista_salva(sd);
	if (l.empty() || config_int("grupo", "nivel_dif", 0) <= 0 || std::find(l.begin(), l.end(), sd.status.char_id) != l.end())
		return "";
	std::string ids;
	for (const uint32 cid : l)
		ids += (ids.empty() ? "" : ",") + std::to_string(cid);
	int32 menor = 0, maior = 0;
	if (SQL_SUCCESS != Sql_Query(mmysql_handle, "SELECT MIN(`base_level`), MAX(`base_level`) FROM `char` WHERE `char_id` IN (%s)", ids.c_str())) {
		Sql_ShowDebug(mmysql_handle);
		return "";
	}
	if (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		char* d[2] = {};
		Sql_GetData(mmysql_handle, 0, &d[0], nullptr);
		Sql_GetData(mmysql_handle, 1, &d[1], nullptr);
		menor = d[0] != nullptr ? std::atoi(d[0]) : 0;
		maior = d[1] != nullptr ? std::atoi(d[1]) : 0;
	}
	Sql_FreeResult(mmysql_handle);
	return maior == 0 || fora_do_limite("", sd.status.base_level, menor, maior).empty() ? ""
		: "O grupo não veio: " + std::string(sd.status.name) + " não é dele e está fora do limite de nível. Quem mora no lounge está lá.";
}
TIMER_FUNC(grupo_volta_timer) {
	map_session_data* sd = map_charid2sd(id);
	if (sd == nullptr || sd->fd <= 0 || grupo_da(*sd) != 0)
		return 0;
	if (!sd->state.active || sd->prev == nullptr || !sd->vars_ok) {
		// #1547: 3 s depois do mapa você pode estar num teleporte ou o banco ainda respondendo: antes o grupo não voltava mais.
		if (data < 20)
			add_timer(gettick() + 1000, grupo_volta_timer, id, data + 1);
		return 0;
	}
	ler_contas();   // #811: o char-server pode ter ligado uma conta nova na seleção (Ligar à conta); fora de outra consulta
	if (pc_readaccountreg(sd, add_str("#MG_GRUPO_SEMVOLTA")))
		return 0;   // #792: "Voltar com o grupo ao entrar no jogo" desligado na janela do Grupo
	if (const std::string por = volta_recusa(*sd); !por.empty()) {   // #1604
		g_sem_grupo.insert(sd->status.char_id);
		avisar_widget(sd, "ok " + por);
		return 0;
	}
	const size_t n = por_na_fila(*sd, lista_salva(*sd), false);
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
	if (sd.fd == 0 && missao_id(sd) != 0 && grupo_lugar(const_cast<map_session_data&>(sd)) == LUGAR_MISSAO)
		return seguido(const_cast<map_session_data&>(sd), nullptr);   // #1738: na missão segue o capitão, do grupo ou do lounge
	const uint32 chave = chave_de(sd);
	if (chave == 0)
		return nullptr;
	map_session_data* dono = com_conexao(chave);
	if (dono != nullptr && sd.fd == 0 && na_frente(sd.status.char_id))
		return frente_capitao(sd);   // #1763: também com uma visita
	if (dono == nullptr || chave_de(*dono) != chave)
		return nullptr;   // sem ninguém, ou com uma visita (#1604): ninguém a segue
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
	if (chave != 0)
		return com_conexao(chave);
	if (missao_id(sd) != 0 && !visita(sd))   // #1738: morador em missão (Kafra, avisos, mochila cheia)
		for (map_session_data* s : online_da_principal(conta_de(sd), nullptr))
			if (s->fd > 0)
				return s;
	return nullptr;
}
bool grupo_exp_cabe(const party_data& p) {
	const int64 lim = exp_dif();
	const auto [menor, maior] = niveis_da_party(p);
	return lim <= 0 || maior - menor <= lim;
}

std::vector<map_session_data*> grupo_membros(map_session_data& sd) {   // #1551: só quem está com você
	std::vector<map_session_data*> v{ &sd };
	if (visita(sd))
		return v;
	for (map_session_data* s : grupo_todos(sd))
		if (s != &sd && (s->fd > 0 || grupo_lugar(*s) == LUGAR_JUNTO))
			v.push_back(s);
	return v;
}
int32 grupo_chamar(map_session_data& sd) { return acao_chamar(sd, 0, false); }

// ---------------------------------------------------------------- grupo_interno.hpp
int32 grupo_lugar(map_session_data& s) {
	const int64 v = pc_readglobalreg(&s, add_str("MG_GRUPO_LUGAR"));
	return v >= LUGAR_JUNTO && v <= LUGAR_ESPERA ? static_cast<int32>(v) : LUGAR_JUNTO;
}
void grupo_lugar_poe(map_session_data& s, int32 lugar) {
	if (grupo_lugar(s) == lugar)
		return;
	pc_setglobalreg(&s, add_str("MG_GRUPO_LUGAR"), lugar);
	g_longe.erase(s.status.char_id);
	if (lugar != LUGAR_ESPERA)
		frente_tira(s.status.char_id);
	if (lugar != LUGAR_DESCANSO)
		lounge_solta(s.status.char_id);
}
int32 grupo_modo(map_session_data& s) { return modo_de(s); }
bool grupo_frente(const map_session_data& s) { return na_frente(s.status.char_id); }
std::vector<map_session_data*> grupo_todos(const map_session_data& sd) {
	std::vector<map_session_data*> v;
	if (const auto it = g_grupos.find(grupo_da(sd)); it != g_grupos.end())
		for (const uint32 cid : it->second)
			if (map_session_data* s = map_charid2sd(static_cast<int32>(cid)); s != nullptr)
				v.push_back(s);
	if (v.empty())
		v.push_back(const_cast<map_session_data*>(&sd));
	return v;
}
map_session_data* grupo_achar(const map_session_data& sd, uint32 cid) {
	for (map_session_data* s : grupo_todos(sd))
		if (s->status.char_id == cid)
			return s;
	return nullptr;
}
bool grupo_aparece(map_session_data& s) {
	// Duas vezes: mudar de lugar quem ainda não apareceu liga o `rewarp`, e o primeiro LoadEndAck só o desliga.
	for (int32 i = 0; i < 2 && s.prev == nullptr; ++i)
		clif_parse_LoadEndAck(0, &s);
	return s.prev != nullptr;
}
bool grupo_por_em(map_session_data& s, int16 m, int16 x, int16 y) { return por_em(s, m, x, y); }
bool grupo_chegando(const map_session_data& s) { return g_espera.count(s.status.char_id) > 0; }
void grupo_aviso(map_session_data* dono, const std::string& texto) { avisar_widget(dono, texto); }
void grupo_notifica(map_session_data* dono, const char* tipo, uint32 cid, const std::string& texto) {
	static const char* const TIPOS[] = { "morte", "mochila", "parou", "buff", "pontos", "missao" };
	if (dono == nullptr || dono->fd <= 0)
		return;
	for (int32 i = 0; i < 6; ++i)
		if (strcmp(TIPOS[i], tipo) == 0 && (pc_readaccountreg(dono, add_str("#MG_GRUPO_AVISOS")) >> i & 1))
			return;   // desligado nas opções
	avisar_widget(dono, std::string("aviso ") + tipo + " " + std::to_string(cid) + " " + texto);
}
bool grupo_calado(const char* tipo, uint32 cid, int64 ms) {
	static std::unordered_map<std::string, t_tick> quando;
	const std::string k = std::string(tipo) + std::to_string(cid);
	const auto it = quando.find(k);
	if (it != quando.end() && DIFF_TICK(gettick(), it->second) < ms)
		return true;
	quando[k] = gettick();
	return false;
}
std::string grupo_jesc(const char* s) { return jesc(s); }
std::vector<uint32> grupo_cids(const std::string& txt) { return ler_cids(txt); }
size_t grupo_entrar(map_session_data& sd, const std::vector<uint32>& cids, int32 lugar) {
	for (const uint32 cid : cids)
		g_chega[cid] = lugar;
	return por_na_fila(sd, cids, false);
}
bool grupo_trazer(map_session_data& dono, map_session_data& s) {
	if (s.fd != 0 || !s.state.active || visita(dono))
		return false;
	missao_tira(s, "foi chamado por você");
	lounge_solta(s.status.char_id);
	grupo_lugar_poe(s, LUGAR_JUNTO);
	autocaca_grupo_parar(&s);
	return colocar(s, dono);
}

bool grupo_tem(const map_session_data& s) { return chave_de(s) != 0; }
std::vector<map_session_data*> grupo_online(uint32 principal) { return online_da_principal(principal, nullptr); }
bool grupo_voltando(map_session_data& dono) {
	if (carregando_quantos() > 0)
		return true;
	const auto it = g_falta.find(conta_de(dono));
	return it != g_falta.end() && std::any_of(it->second.begin(), it->second.end(), [](const s_falta& f) { return !f.desistiu; });
}
std::vector<uint32> grupo_salvos(map_session_data& dono) {
	return pc_readaccountreg(&dono, add_str("#MG_GRUPO_SEMVOLTA")) || g_sem_grupo.count(dono.status.char_id) ? std::vector<uint32>{} : lista_salva(dono);
}
std::string grupo_carregar_morador(map_session_data& dono, uint32 cid, bool& passa) {
	const std::string r = carregar(dono, std::to_string(cid), false, &passa, true);
	return r.rfind("carregando", 0) == 0 ? "" : r;
}
void grupo_tirar_do_jogo(uint32 cid) { tirar_do_jogo(cid); }

bool grupo_visita(const map_session_data& sd) { return visita(sd); }
bool grupo_cuida(const map_session_data& dono, const map_session_data& s) {
	return (chave_de(s) != 0 && chave_de(s) == grupo_da(dono)) || (morador_e(s.status.char_id) && conta_de(s) == conta_de(dono));
}
/// "Entrar no grupo" (#1604): a visita passa a ser membro, se couber no limite de nível.
std::string acao_entrar(map_session_data& sd) {
	const uint32 chave = chave_visitada(sd.status.char_id);
	if (chave_de(sd) != 0 || chave == 0)
		return "Você já está no grupo.";
	std::vector<uint32>& lista = g_grupos[chave];
	if (lista.size() >= MAX_MEMBROS)
		return "O grupo já tem " + std::to_string(MAX_MEMBROS) + " personagens.";
	int32 menor = sd.status.base_level, maior = sd.status.base_level;
	for (const map_session_data* s : grupo_todos(sd)) {
		menor = std::min<int32>(menor, s->status.base_level);
		maior = std::max<int32>(maior, s->status.base_level);
	}
	if (const std::string por = fora_do_limite(sd.status.name, sd.status.base_level, menor, maior); !por.empty())
		return por;
	lista.push_back(sd.status.char_id);
	g_de[sd.status.char_id] = chave;
	g_dono[chave] = sd.status.char_id;
	grupo_lugar_poe(sd, LUGAR_JUNTO);
	salvar_grupo(sd);
	return "";
}
void grupo_test_troca(map_session_data& cur, map_session_data& nxt, bool missao, const std::string& paradas) {
	if (missao)
		g_troca_paradas[cur.status.char_id] = paradas;
	grupo_troca_timer(INVALID_TIMER, gettick(), static_cast<int32>(cur.status.char_id), static_cast<intptr_t>(nxt.status.char_id | (missao ? TROCA_MISSAO : 0)));
}

bool grupo_mesmo(const map_session_data& a, const map_session_data& b) {
	const uint32 ca = chave_de(a);
	if (ca != 0 && ca == chave_de(b))
		return true;
	const int32 m = missao_id(a);   // #1738
	return m != 0 && m == missao_id(b);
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
	static const char* const SO_DO_GRUPO[] = { "chamar", "sozinho", "segurar", "alvo", "usar", "comida", "carregar", "adicionar", "desfazer" };
	if (visita(*sd) && ((verbo == "comp" && alvo.rfind("usa ", 0) == 0) || std::any_of(std::begin(SO_DO_GRUPO), std::end(SO_DO_GRUPO), [&](const char* v) { return verbo == v; }))) {
		out = "err|" + recusa_visita(*sd);   // #1604
	} else if (verbo == "entrar") {
		const std::string why = acao_entrar(*sd);
		out = why.empty() ? std::string("ok|") + sd->status.name + " entrou no grupo. Os outros continuam descansando: use Chamar todos." : "err|" + why;
	} else if (verbo == "estado") {
		out = "ok|" + estado_json(*sd, alvo != "g");
	} else if (verbo == "caca") {   // #1915: a caça de cada membro e morador no mundo, para o Modo descanso (resumo_curto)
		std::vector<map_session_data*> quem;
		if (auto it = g_grupos.find(grupo_da(*sd)); it != g_grupos.end())
			for (const uint32 cid : it->second)
				if (map_session_data* s = map_charid2sd(cid); s != nullptr && s->prev != nullptr)
					quem.push_back(s);
		for (map_session_data* s : morador_todos(*sd))
			if (s->state.active && s->prev != nullptr)
				quem.push_back(s);
		if (std::find(quem.begin(), quem.end(), sd) == quem.end())
			quem.insert(quem.begin(), sd);
		out = "ok|[";
		for (size_t i = 0; i < quem.size(); ++i)
			out += (i ? "," : "") + autocaca::resumo_curto(quem[i]);
		out += "]";
	} else if (verbo == "trocar" && !alvo.empty()) {
		const size_t fim = alvo.find(" missao");   // "trocar <cid> missao [paradas]" (#1809, #1819)
		const std::string why = acao_trocar(*sd, alvo.substr(0, fim), fim != std::string::npos, fim != std::string::npos && alvo.size() > fim + 8 ? alvo.substr(fim + 8) : "");
		out = why.empty() ? "ok|Trocando..." : "err|" + why;
	} else if (verbo == "carregar" && !alvo.empty()) {
		const std::string r = carregar(*sd, alvo);
		out = (r.rfind("carregando", 0) == 0 ? "ok|" : "err|") + r;
	} else if (verbo == "adicionar" && !alvo.empty()) {   // #1549: vários de uma vez, pela fila
		const std::vector<uint32> cids = ler_cids(alvo);
		const auto g = g_grupos.find(grupo_da(*sd));
		const size_t tem = g != g_grupos.end() ? g->second.size() : 1;
		if (tem + cids.size() > MAX_MEMBROS) {
			out = "err|Não cabe: o grupo tem " + std::to_string(tem) + " de " + std::to_string(MAX_MEMBROS) + " personagens.";
		} else {
			const size_t n = por_na_fila(*sd, cids, true);
			out = n > 0 ? "ok|Adicionando " + std::to_string(n) + (n == 1 ? " personagem..." : " personagens...") : "err|Nenhum desses personagens pode entrar.";
		}
	} else if (verbo == "desfazer" && !alvo.empty()) {   // #1549
		const size_t n = acao_desfazer(*sd, alvo);
		bool dentro = false;
		for (uint32 cid : ler_cids(alvo))
			dentro = dentro || achar_membro(*sd, std::to_string(cid)) != nullptr;
		out = n == 0 && dentro ? "err|Já está no grupo." : n > 0 ? std::string("ok|") + (n == 1 ? "Voltando para o grupo..." : std::to_string(n) + " voltando para o grupo...") : "err|Já passou do tempo de desfazer: adicione de novo pela janela do Grupo.";
	} else if (verbo == "cancelar" && !alvo.empty()) {   // #1549: Desfazer de quem foi adicionado, já no grupo ou ainda entrando
		size_t n = 0;
		for (uint32 cid : ler_cids(alvo)) {
			if (cid == sd->status.char_id)
				continue;
			if (acao_soltar(*sd, std::to_string(cid)) == 0)
				esquecer(*sd, cid);
			++n;
		}
		out = n > 0 ? "ok|Saindo do grupo..." : "err|Ninguém para tirar do grupo.";
	} else if (verbo == "retentar" && !alvo.empty()) {   // #1547
		const uint32 cid = std::strtoul(alvo.c_str(), nullptr, 10);   // "todos" = 0
		std::vector<uint32> cids;
		if (auto it = g_falta.find(conta_de(*sd)); it != g_falta.end())
			for (const s_falta& f : it->second)
				if (f.desistiu && (cid == 0 || f.cid == cid))
					cids.push_back(f.cid);
		out = por_na_fila(*sd, cids, false) > 0 ? "ok|Tentando de novo..." : "err|Ninguém esperando para voltar.";
	} else if (verbo == "esquecer" && !alvo.empty()) {   // #1547: tira da lista quem não conseguiu voltar
		esquecer(*sd, std::strtoul(alvo.c_str(), nullptr, 10));
		out = "ok|Fora do grupo: não volta mais no próximo login.";
	} else if (verbo == "loot" || verbo == "lootchefe") {   // #1548
		const bool liga = alvo != "0", chefe = verbo == "lootchefe";
		pc_setaccountreg(sd, add_str(chefe ? "#MG_GRUPO_LOOTCHEFE" : "#MG_GRUPO_SEMLOOT"), chefe ? (liga ? 1 : 0) : (liga ? 0 : 1));
		out = chefe ? (liga ? "ok|Os chefões entram na regra do loot de MVP." : "ok|Chefões fora da regra: o loot segue o normal.")
			: (liga ? "ok|O loot de MVP vai para quem você controla, com o bônus de drop dele." : "ok|O loot de MVP segue o normal: maior dano e último golpe.");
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
		if (s == nullptr)
			s = morador_achar(*sd, std::strtoul(alvo.c_str(), nullptr, 10));   // #1598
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
		const int32 n = acao_chamar(*sd, so);
		out = n > 0 ? "ok|" + std::to_string(n) + " ao seu lado." : "err|Ninguém para chamar.";
	} else if (verbo == "sozinho") {   // #1551
		const int32 n = acao_sozinho(*sd);
		out = n > 0 ? "ok|" + std::to_string(n) + (n == 1 ? " foi descansar." : " foram descansar.") : "err|Ninguém está com você.";
	} else if (verbo == "descansar" && !alvo.empty()) {
		int32 n = 0;
		for (const uint32 cid : ler_cids(alvo))
			if (map_session_data* s = grupo_achar(*sd, cid); s != nullptr && s != sd && s->fd == 0) {
				lounge_descansar(*sd, *s);
				++n;
			} else if (map_session_data* mor = morador_achar(*sd, cid); mor != nullptr && missao_id(*mor) != 0) {   // #1738
				lounge_descansar(*sd, *mor);
				++n;
			}
		out = n > 0 ? std::string("ok|") + (n == 1 ? "Foi descansar." : std::to_string(n) + " foram descansar.") : "err|Escolha outro personagem do grupo.";
	} else if (verbo == "segurar") {   // #1561
		const uint32 chave = chave_de(*sd);
		const bool liga = alvo.empty() ? !g_segura.count(chave) : alvo != "0";
		if (chave != 0 && liga)
			g_segura.insert(chave);
		else
			g_segura.erase(chave);
		for (map_session_data* s : grupo_todos(*sd))
			if (s != sd && s->fd == 0 && grupo_lugar(*s) == LUGAR_JUNTO)
				autocaca_grupo_parar(s);   // o tique religa do jeito novo
		out = liga ? "ok|Segurando a posição: ficam onde estão e só se defendem." : "ok|Livres: cada um volta ao seu modo.";
	} else if (missao_verbo(*sd, verbo, alvo, out) || lounge_verbo(*sd, verbo, alvo, out) || morador_verbo(*sd, verbo, alvo, out) || extra_verbo(*sd, verbo, alvo, out)) {
		// missões, tempo e composições (missao.cpp), lounge (lounge.cpp), itens, levantar, ordens e visão geral (grupo_extra.cpp)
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
	} else if (verbo == "expnivel" && !alvo.empty()) {   // #1737: limite de diferença de nível para dividir a EXP (0 = sem limite)
		const int64 n = std::clamp<int64>(std::strtoll(alvo.c_str(), nullptr, 10), 0, 1000);
		const party_data* p = sd->status.party_id ? party_search(sd->status.party_id) : nullptr;
		if (!set_config_int("grupo", "exp_dif", n, sd->status.name)) {
			out = "err|Não consegui gravar o limite.";
		} else {
			out = n > 0 ? "ok|A EXP divide igual com até " + std::to_string(n) + " níveis de diferença." : "ok|Sem limite de nível para dividir a EXP.";
			if (const auto [menor, maior] = p != nullptr ? niveis_da_party(*p) : std::pair<int32, int32>{ 0, 0 }; n > 0 && maior - menor > n && p->party.exp)
				out += " O grupo tem " + std::to_string(maior - menor) + ": a divisão foi desligada.";
		}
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
		// O char-server recusa calado quando a diferença passa do limite: a conta é feita aqui também, para dizer o motivo.
		const int64 lim = exp_dif();
		const auto [menor, maior] = p != nullptr ? niveis_da_party(*p) : std::pair<int32, int32>{ 0, 0 };
		if (p == nullptr || !party_isleader(sd)) {
			out = "err|Só quem lidera a party muda a EXP (troque para o líder).";
		} else if (alvo != "0" && lim > 0 && maior - menor > lim) {
			out = "err|Não dá para dividir: a diferença de nível no grupo é " + std::to_string(maior - menor) + " e o limite para dividir é "
				+ std::to_string(lim) + ". Mude o limite logo abaixo.";
		} else {
			party_changeoption(sd, alvo != "0" ? 1 : 0, p->party.item);
			out = alvo != "0" ? "ok|EXP dividida igual na party." : "ok|Cada um fica com a sua EXP.";
		}
	} else if (verbo == "soltar" && !alvo.empty()) {
		const size_t n = acao_soltar(*sd, alvo);
		out = n == 0 ? "err|Ninguém para soltar (só sai quem está sem client)." : "ok|" + std::to_string(n) + " saindo do grupo.";
	} else {
		out = "err|Pedido inválido.";
	}
	ui_reply(fd, req.c_str(), out);
	return 0;
}

void grupo_exp_limite(bool conectou) {
	static int64 enviado = -1;
	const int64 n = exp_dif();
	if (!conectou && n == enviado)
		return;
	enviado = intif_party_sharelvlupdate(n > 0 ? static_cast<uint32>(n) : 1000) != 0 ? n : -1;   // char-server fora: vai quando ele conectar
}

bool grupo_espera(const map_session_data& sd) { return g_carregando.count(sd.status.char_id) > 0; }
bool grupo_loaded(map_session_data& sd) {
	auto it = g_carregando.find(sd.status.char_id);
	if (it == g_carregando.end())
		return false;
	const uint32 quem = it->second.quem;
	const bool morador = it->second.morador;
	g_carregando.erase(it);
	map_session_data* lider = map_charid2sd(quem);
	if (morador)   // #1598: vale quem tiver a conexão agora, com grupo ou sem
		for (map_session_data* s : online_da_principal(conta_de(sd), &sd))
			if (s->fd > 0)
				lider = s;
	if (lider != nullptr && lider->fd <= 0 && chave_de(*lider) != 0)
		lider = com_conexao(chave_de(*lider));   // #1547: você trocou de personagem enquanto ele carregava
	const bool cancelado = g_cancelado.erase(sd.status.char_id) > 0;
	if (cancelado || lider == nullptr || lider->fd <= 0) {
		ShowInfo("Midgard grupo: %s carregou, mas %s; tirando do jogo.\n", sd.status.name, cancelado ? "a entrada foi desfeita" : "quem pediu saiu");
		tirar_do_jogo(sd.status.char_id);
		return true;
	}
	if (morador) {
		morador_chegou(sd);
		return true;
	}
	if (visita(*lider)) {   // #1604: carregava para o grupo quando você trocou para um morador
		const uint32 chave = grupo_da(*lider);
		g_grupos[chave].push_back(sd.status.char_id);
		g_de[sd.status.char_id] = chave;
		grupo_lugar_poe(sd, LUGAR_DESCANSO);
	} else {
		entrar_no_grupo(*lider, sd.status.char_id);
		ordenar_grupo(*lider);
	}
	salvar_grupo(*lider);   // #788: volta no próximo login
	// Põe ao lado só depois de carregar tudo: o TABLE_CART pode chegar antes da mochila, e é com ela que o rAthena monta o
	// visual (status_set_viewdata). Quem nasceu antes aparecia como Novice para os outros até trocar (#799).
	g_espera[sd.status.char_id] = 0;   // o tique do grupo não mexe nele até lá
	add_timer(gettick() + 200, grupo_colocar_timer, static_cast<int32>(sd.status.char_id), static_cast<intptr_t>(lider->status.char_id));
	return true;
}


void grupo_map_loaded(map_session_data& sd) {
	if (sd.fd > 0 && g_papel_login.insert(sd.status.char_id).second)
		autocaca_papel(&sd, "jogo");
	// #788: no 1º mapa depois do login, o grupo guardado volta (3 s depois: o mapa e as janelas primeiro). Só GM enquanto é teste.
	if (sd.fd > 0 && chave_de(sd) == 0 && pc_get_group_level(&sd) >= GM_LEVEL && g_voltou.insert(sd.status.char_id).second) {
		add_timer(gettick() + 3000, grupo_volta_timer, static_cast<int32>(sd.status.char_id), 0);
		morador_login(sd);   // #1598
	}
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

/// Só o autoteste, que roda com o servidor ainda parado: a saída de verdade, e não a do desligamento.
bool g_test_rodando = false;
void grupo_test_sair(map_session_data& sd) {
	g_test_rodando = true;
	grupo_on_quit(sd);
	g_test_rodando = false;
}
/// Só o autoteste: um segundo da vida do grupo.
void grupo_test_tique() { grupo_tick(INVALID_TIMER, gettick(), 0, 0); }

void grupo_on_quit(map_session_data& sd) {
	const uint32 cid = sd.status.char_id;
	g_carregando.erase(cid);
	g_trocou.erase(cid);
	g_voltou.erase(cid);   // #788: no próximo login o grupo volta de novo
	g_papel_login.erase(cid);
	g_kafra_pedida.erase(cid);
	g_kafra_pronta.erase(cid);
	morador_on_quit(sd);   // #1598
	g_sem_grupo.erase(cid);
	const uint32 chave = grupo_da(sd);   // #1604: a visita que sai leva o grupo, como quem é dele
	if (chave == 0)
		return;
	auto dn = g_dono.find(chave);
	const bool era_dono = sd.fd > 0 || (dn != g_dono.end() && dn->second == cid);
	if (era_dono && (g_test_rodando || global_core->is_running())) {
		// Quem tem a conexão saiu (logout, seleção de personagem, queda; também depois da espera de logout de 10 s, já com o
		// fd zerado): o grupo sai junto.
		std::vector<uint32> outros;
		if (auto it = g_grupos.find(chave); it != g_grupos.end())
			for (uint32 m : it->second)
				if (m != cid)
					outros.push_back(m);
		sair_do_grupo(cid);
		g_falta.erase(conta_de(sd));   // #1547: a fila recomeça no próximo login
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
	// #1547: aqui não se grava a lista. Quem o jogador tira sai pelo grupo_quit_timer, que grava; o resto (servidor desligando,
	// queda de um membro) não é escolha dele, e o personagem volta no próximo login.
	if (dono != nullptr && dono != &sd)
		avisar_widget(dono);
}

std::vector<uint32> grupo_lista_juntar(const std::vector<uint32>& salva, const std::vector<uint32>& grupo, uint32 tirar) {
	std::vector<uint32> nova;
	size_t k = 0;
	for (uint32 cid : salva) {
		if (cid == tirar)
			continue;
		if (std::find(grupo.begin(), grupo.end(), cid) == grupo.end())
			nova.push_back(cid);          // ausente: fica no lugar dele
		else
			nova.push_back(grupo[k++]);   // os presentes entram na ordem de agora
	}
	for (; k < grupo.size(); ++k)
		nova.push_back(grupo[k]);
	return nova;
}

// ---------------------------------------------------------------- #1548: loot de MVP
map_session_data* grupo_loot(const mob_data& md, map_session_data* quem) {
	if (quem == nullptr || md.db == nullptr)
		return nullptr;
	const bool mvp = md.get_bosstype() == BOSSTYPE_MVP;
	if (!mvp && !is_chefe(*md.db))
		return nullptr;
	map_session_data* dono = grupo_conexao_de(*quem);
	if (grupo_lugar(*quem) == LUGAR_MISSAO)   // #1586: na missão o loot é do capitão, com o bônus dele
		if (map_session_data* cap = missao_capitao(*quem); cap != nullptr) {
			if (cap->m != md.m || cap->prev == nullptr || pc_isdead(cap))
				return nullptr;
			return cap;
		}
	if (dono == nullptr || dono->m != md.m || !dono->state.active || dono->prev == nullptr || pc_isdead(dono) || !grupo_mesmo(*dono, *quem))
		return nullptr;
	if (pc_readaccountreg(dono, add_str("#MG_GRUPO_SEMLOOT")) != 0 || (!mvp && pc_readaccountreg(dono, add_str("#MG_GRUPO_LOOTCHEFE")) == 0))
		return nullptr;
	return dono;
}

bool grupo_cheio(const map_session_data* sd) {
	return sd != nullptr && sd->fd == 0 && autocaca_cheia(sd) != 0;
}

map_session_data* grupo_loot_livre(map_session_data* sd, const item& it) {
	if (!grupo_cheio(sd))
		return sd;
	const std::shared_ptr<item_data> id = item_db.find(it.nameid);
	const int64 peso = id != nullptr ? static_cast<int64>(id->weight) * it.amount : 0;
	const auto depois = [&](const map_session_data& s) {
		return s.max_weight > 0 ? (static_cast<int64>(s.weight) + peso) * 100 / s.max_weight : 100;
	};
	const auto cabe = [&](const map_session_data& s) {
		const char r = pc_checkadditem(&s, it.nameid, it.amount);
		return r == CHKADDITEM_EXIST || (r == CHKADDITEM_NEW && pc_inventoryblank(&s) > 0);
	};
	map_session_data* leve = nullptr;
	for (map_session_data* s : grupo_todos(*sd)) {
		if (s == sd || s->m != sd->m || s->prev == nullptr || !s->state.active || pc_isdead(s) || grupo_cheio(s) || (s->fd == 0 && grupo_lugar(*s) != grupo_lugar(*sd)))
			continue;
		if (depois(*s) < 85 && cabe(*s) && (leve == nullptr || depois(*s) < depois(*leve)))
			leve = s;
	}
	if (leve != nullptr)
		return leve;
	return cabe(*sd) && (depois(*sd) < 90 || (id != nullptr && id->type == IT_CARD)) ? sd : nullptr;
}

}  // namespace midgard
