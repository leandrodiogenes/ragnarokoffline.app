// Midgard -- moradores do lounge (#1598). Ver morador.hpp.

#include "morador.hpp"

#include <algorithm>
#include <cstdlib>
#include <map>
#include <set>
#include <sstream>
#include <unordered_map>

#include <common/core.hpp>
#include <common/mmo.hpp>
#include <common/showmsg.hpp>
#include <common/sql.hpp>
#include <common/timer.hpp>

#include "../autocaca/autocaca.hpp"
#include "../clif.hpp"
#include "../map.hpp"
#include "../party.hpp"
#include "../pc.hpp"
#include "../script.hpp"
#include "../status.hpp"
#include "grupo.hpp"
#include "grupo_interno.hpp"
#include "lounge.hpp"
#include "midgard.hpp"
#include "missao.hpp"
#include "prosa.hpp"

namespace midgard {

namespace {

constexpr const char* LISTA = "#MG_GRUPO_MORA$";
constexpr t_tick ESPERA_LOGIN = 6000, ESPERA_CURTA = 10000, ESPERA_LONGA = 60000;

struct s_tenta {
	t_tick prox = 0;
	int32 n = 0;
	bool pedido = false;    // o char-server já foi chamado nesta tentativa
	std::string motivo;     // por que ainda não está lá
};
struct s_casa {
	uint32 dono = 0;                  // quem tem a conexão (visto no último segundo)
	t_tick prox = 0;                  // não chama ninguém antes disto
	std::map<uint32, int32> aqui;     // no mundo -> segundos esperando terminar de carregar
	std::map<uint32, s_tenta> falta;
};
std::unordered_map<uint32, s_casa> g_casas;   // conta principal

std::vector<uint32> lista_de(map_session_data& dono) {
	const char* t = pc_readaccountregstr(&dono, add_str(LISTA));
	return grupo_cids(t != nullptr ? t : "");
}
void lista_poe(map_session_data& dono, const std::vector<uint32>& v) {
	std::string t;
	for (const uint32 c : v)
		t += (t.empty() ? "" : ",") + std::to_string(c);
	pc_setaccountregstr(&dono, add_str(LISTA), t.c_str());
}
bool tem(const std::vector<uint32>& v, uint32 c) { return std::find(v.begin(), v.end(), c) != v.end(); }
map_session_data* sd_de(uint32 cid) { return map_charid2sd(static_cast<int32>(cid)); }

/// Quem tem a conexão na conta principal.
map_session_data* dono_de(uint32 principal) {
	for (map_session_data* s : grupo_online(principal))
		if (s->fd > 0)
			return s;
	return nullptr;
}

/// Quem está no lounge: some quem saiu, foi para o grupo ou foi tirado da lista; os outros vivem mais um segundo.
void cuidar(s_casa& casa, map_session_data& dono, const std::vector<uint32>& lista) {
	for (auto it = casa.aqui.begin(); it != casa.aqui.end();) {
		const uint32 cid = it->first;
		map_session_data* s = sd_de(cid);
		if (s == nullptr || s->fd != 0 || grupo_tem(*s)) {
			it = casa.aqui.erase(it);
			continue;
		}
		// Quem está na conta de login principal nunca sai enquanto você joga com outro: é por ele que se volta à seleção (#813, #1604).
		// Em missão (#1738), só sai quando ela acabar.
		if (!tem(lista, cid) && s->status.account_id != conta_de(*s) && missao_id(*s) == 0) {
			lounge_solta(cid);
			grupo_tirar_do_jogo(cid);
			it = casa.aqui.erase(it);
			continue;
		}
		int32& espera = it->second;
		++it;
		if (!s->state.active || (!s->state.pc_loaded && ++espera < 6))
			continue;
		if (!grupo_aparece(*s))   // só agora, com a mochila carregada (#1623)
			continue;
		if (s->status.party_id != 0 && s->status.party_id == dono.status.party_id && !s->party_joining && !missao_party(*s))
			party_leave(*s, false);   // ficou na party de quando era do grupo: contaria na divisão da EXP
		if (missao_id(*s) != 0)
			continue;   // #1738: quem manda nele é a missão
		lounge_cuidar(dono, *s);
	}
}

/// Chama um morador que falta (um por vez: cada um traz a ficha inteira do banco).
void chamar(s_casa& casa, map_session_data& dono, const std::vector<uint32>& lista, t_tick agora) {
	if (DIFF_TICK(casa.prox, agora) > 0 || grupo_voltando(dono))
		return;
	const std::vector<uint32> do_grupo = grupo_salvos(dono);
	for (const uint32 cid : lista) {
		if (cid == dono.status.char_id || casa.aqui.count(cid) || tem(do_grupo, cid))
			continue;
		if (map_session_data* s = sd_de(cid); s != nullptr) {
			if (s->fd == 0 && s->state.active && !grupo_tem(*s) && conta_de(*s) == conta_de(dono))
				casa.aqui[cid] = 0;   // já estava no mundo, sem grupo
			continue;
		}
		s_tenta& t = casa.falta[cid];
		if (DIFF_TICK(t.prox, agora) > 0)
			continue;
		if (t.pedido)
			t.motivo = "o servidor não deixou entrar";
		t.pedido = false;
		bool passa = false;
		const std::string r = grupo_carregar_morador(dono, cid, passa);
		if (r.empty())
			t.pedido = true;
		else
			t.motivo = r;
		t.prox = agora + (++t.n <= 6 && (r.empty() || passa) ? ESPERA_CURTA : ESPERA_LONGA);
		return;
	}
}

TIMER_FUNC(morador_timer) {
	morador_tique();
	return 0;
}
s_casa& casa_de(uint32 principal) {
	static bool ligado = false;
	if (!ligado) {
		ligado = true;
		add_timer_func_list(morador_timer, "morador_timer");
		add_timer_interval(gettick() + 1000, morador_timer, 0, 0, 1000);
	}
	return g_casas[principal];
}

}  // namespace

void morador_tique(bool adianta) {
	const t_tick agora = gettick();
	for (auto& [principal, casa] : g_casas) {
		map_session_data* dono = dono_de(principal);
		if (dono == nullptr || !dono->state.active || dono->prev == nullptr || !dono->vars_ok || dono->state.warping)
			continue;
		if (casa.dono != dono->status.char_id) {   // trocou de personagem: quem não podia entrar pode poder agora
			casa.dono = dono->status.char_id;
			casa.falta.clear();
		}
		if (adianta) {
			casa.prox = 0;
			casa.falta.clear();
		}
		const std::vector<uint32> lista = lista_de(*dono);
		cuidar(casa, *dono, lista);
		chamar(casa, *dono, lista, agora);
		if (!grupo_tem(*dono) && !grupo_visita(*dono))
			missao_tique(*dono);   // #1738: sem grupo, o tique do grupo não roda
	}
}

void morador_login(map_session_data& sd) {
	s_casa& casa = casa_de(conta_de(sd));
	casa.dono = sd.status.char_id;
	casa.falta.clear();
	casa.prox = gettick() + ESPERA_LOGIN;   // o mapa e o grupo primeiro
}

void morador_chegou(map_session_data& s) {
	s_casa& casa = casa_de(conta_de(s));
	casa.aqui[s.status.char_id] = 0;
	casa.falta.erase(s.status.char_id);
}

bool morador_fica(map_session_data& dono, map_session_data& s) {
	const uint32 cid = s.status.char_id;
	if (s.fd != 0 || !s.state.active || conta_de(s) != conta_de(dono) || !tem(lista_de(dono), cid))
		return false;
	s_casa& casa = casa_de(conta_de(dono));
	casa.dono = dono.status.char_id;
	casa.aqui[cid] = 0;
	casa.falta.erase(cid);
	lounge_solta(cid);
	lounge_cuidar(dono, s);   // sem lugar ainda: vai para lá agora
	return true;
}

void morador_solta(uint32 cid) {
	bool era = false;
	for (auto& [_, casa] : g_casas)
		era = casa.aqui.erase(cid) > 0 || era;
	if (era)
		lounge_solta(cid);
}

void morador_on_quit(map_session_data& sd) {
	const uint32 cid = sd.status.char_id;
	const auto it = g_casas.find(conta_de(sd));
	if (it == g_casas.end())
		return;
	if (it->second.aqui.erase(cid) > 0) {
		lounge_solta(cid);
		return;
	}
	// O rAthena zera o fd na espera de logout (10 s depois de um combate): vale também quem tinha a conexão no último segundo.
	const map_session_data* outro = dono_de(it->first);
	if ((sd.fd <= 0 && it->second.dono != cid) || (outro != nullptr && outro != &sd))
		return;
	if (global_core->is_running())
		for (const auto& [c, _] : it->second.aqui) {
			lounge_solta(c);
			grupo_tirar_do_jogo(c);
		}
	g_casas.erase(it);
}

bool morador_e(uint32 cid) {
	return std::any_of(g_casas.begin(), g_casas.end(), [cid](const auto& c) { return c.second.aqui.count(cid) > 0; });
}

std::vector<map_session_data*> morador_todos(const map_session_data& sd) {
	std::vector<map_session_data*> v;
	if (const auto it = g_casas.find(conta_de(sd)); it != g_casas.end())
		for (const auto& [cid, _] : it->second.aqui)
			if (map_session_data* s = sd_de(cid); s != nullptr && s->fd == 0 && !grupo_tem(*s))
				v.push_back(s);
	return v;
}

map_session_data* morador_achar(const map_session_data& sd, uint32 cid) {
	for (map_session_data* s : morador_todos(sd))
		if (s->status.char_id == cid)
			return s;
	return nullptr;
}

std::string morador_json(map_session_data& sd) {
	const auto it = g_casas.find(conta_de(sd));
	std::string o;
	for (const uint32 cid : lista_de(sd)) {
		const map_session_data* s = morador_achar(sd, cid);
		const bool pronto = s != nullptr && s->prev != nullptr;
		std::string motivo;
		if (s == nullptr && it != g_casas.end())
			if (const auto f = it->second.falta.find(cid); f != it->second.falta.end())
				motivo = f->second.motivo;
		o += (o.empty() ? "[" : ",[") + std::to_string(cid) + "," + std::to_string(pronto ? s->id : 0) + "," + std::to_string(pronto ? lounge_pose(cid) : 0) + ",\""
			+ (s != nullptr ? grupo_jesc(s->status.name) : "") + "\"," + std::to_string(s != nullptr ? s->status.class_ : 0) + "," + std::to_string(s != nullptr ? s->status.base_level : 0)
			+ ",\"" + grupo_jesc(motivo.c_str()) + "\",\"" + (s != nullptr ? prosa_humor(cid) : "") + "\"]";
	}
	return "[" + o + "]";
}

bool morador_verbo(map_session_data& sd, const std::string& verbo, const std::string& alvo, std::string& out) {
	if (verbo != "mora")
		return false;
	std::istringstream in(alvo);
	std::string quem;
	int32 liga = -1;
	in >> quem >> liga;
	std::vector<uint32> lista = lista_de(sd);
	const uint32 cid = std::strtoul(quem.c_str(), nullptr, 10);
	if (quem == "ninguem") {
		lista.clear();
		out = "ok|Ninguém mora no lounge agora.";
	} else if (quem == "todos" || (cid != 0 && (liga == 0 || liga == 1))) {
		// Todos da conta, o de maior nível primeiro. Um por conta de login; quem está no grupo (ou é você) tem a vez na conta dele.
		struct s_pj { uint32 cid, aid; std::string nome; };
		std::vector<s_pj> conta;
		if (SQL_SUCCESS != Sql_Query(mmysql_handle, "SELECT `char_id`, `account_id`, `name` FROM `char` WHERE `account_id` IN (%s) AND `delete_date` = 0 ORDER BY `base_level` DESC, `char_id`",
				contas_sql(conta_de(sd)).c_str())) {
			Sql_ShowDebug(mmysql_handle);
			out = "err|Não consegui ler os personagens da conta.";
			return true;
		}
		while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
			char* d[3] = {};
			for (int32 i = 0; i < 3; ++i)
				Sql_GetData(mmysql_handle, i, &d[i], nullptr);
			conta.push_back({ static_cast<uint32>(std::strtoul(d[0], nullptr, 10)), static_cast<uint32>(std::strtoul(d[1], nullptr, 10)), d[2] != nullptr ? d[2] : "" });
		}
		Sql_FreeResult(mmysql_handle);
		if (quem == "todos") {
			std::map<uint32, uint32> da_conta;   // conta de login -> personagem
			da_conta[sd.status.account_id] = sd.status.char_id;
			for (const map_session_data* s : grupo_todos(sd))
				da_conta[s->status.account_id] = s->status.char_id;
			lista.clear();
			for (const s_pj& p : conta)
				if (da_conta.try_emplace(p.aid, p.cid).first->second == p.cid)
					lista.push_back(p.cid);
			out = "ok|" + std::to_string(lista.size()) + " personagens moram no lounge. Eles entram um por vez.";
		} else {
			const auto eu = std::find_if(conta.begin(), conta.end(), [cid](const s_pj& p) { return p.cid == cid; });
			if (eu == conta.end()) {
				out = "err|Esse personagem não é da sua conta.";
				return true;
			}
			if (liga == 1)
				for (const s_pj& p : conta)
					if (p.aid == eu->aid && p.cid != cid && tem(lista, p.cid)) {
						out = "err|" + eu->nome + " e " + p.nome + " são da mesma conta de login: só um pode ficar no mundo. Tire " + p.nome + " do lounge, ou use \"Ligar à conta\" na ficha de " + eu->nome + ".";
						return true;
					}
			lista.erase(std::remove(lista.begin(), lista.end(), cid), lista.end());
			if (liga == 1)
				lista.push_back(cid);
			map_session_data* s = sd_de(cid);
			const bool no_grupo = cid == sd.status.char_id || (s != nullptr && grupo_mesmo(*s, sd));
			if (liga == 0 && morador_e(cid) && s != nullptr && missao_id(*s) != 0)
				out = "ok|" + eu->nome + " está em missão: sai do lounge quando ela acabar.";
			else if (liga == 0 && morador_e(cid) && eu->aid == conta_de(sd))
				out = "ok|" + eu->nome + " não mora mais no lounge, mas fica lá até você sair do jogo: é da conta principal.";
			else
				out = "ok|" + eu->nome + (liga == 0 ? (no_grupo ? " não volta mais para o lounge ao sair do grupo." : " saiu do lounge.")
					: no_grupo ? " fica no lounge quando sair do grupo." : " está indo para o lounge.");
		}
	} else {
		out = "err|Pedido inválido.";
		return true;
	}
	lista_poe(sd, lista);
	s_casa& casa = casa_de(conta_de(sd));
	casa.dono = sd.status.char_id;
	casa.falta.clear();
	return true;
}

}  // namespace midgard
