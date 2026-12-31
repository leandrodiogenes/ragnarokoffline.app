// Midgard -- lounge do Grupo. Ver lounge.hpp.

#include "lounge.hpp"

#include <algorithm>
#include <cstdlib>
#include <sstream>
#include <unordered_map>
#include <vector>

#include <common/mmo.hpp>
#include <common/random.hpp>
#include <common/showmsg.hpp>
#include <common/sql.hpp>
#include <common/timer.hpp>

#include "../autocaca/autocaca.hpp"
#include "../clif.hpp"
#include "../map.hpp"
#include "../npc.hpp"
#include "../path.hpp"
#include "../pc.hpp"
#include "../status.hpp"
#include "../unit.hpp"
#include "grupo.hpp"
#include "grupo_interno.hpp"
#include "midgard.hpp"
#include "missao.hpp"
#include "morador.hpp"
#include "prosa.hpp"

namespace midgard {

namespace {

constexpr const char* PADRAO = "arpg_hub";
constexpr int16 PADRAO_X = 159, PADRAO_Y = 120;   // chegada do arpg_hub
constexpr int32 EM_VOLTA = 12;   // sem lugar marcado, ficam até esta distância da chegada
enum e_pose : int32 { POSE_EM_PE = 1, POSE_SENTADO = 2, POSE_DEITADO = 4, POSE_ANDANDO = 8 };

struct s_ponto { int32 id = 0, x = 0, y = 0, rx = 0, ry = 0, poses = POSE_EM_PE, dir = 4; };
struct s_lounge { std::string mapa; std::vector<s_ponto> pontos; };
std::unordered_map<uint32, s_lounge> g_lounges;   // conta principal

struct s_vida {
	int32 ponto = 0, pose = 0;     // ponto 0 = sem lugar marcado
	t_tick prox = 0;               // próxima decisão
	int32 npc = 0;                 // indo até este NPC
	int32 ultima = -1;             // última coisa feita, para não repetir
};
std::unordered_map<uint32, s_vida> g_vida;        // char_id

const emotion_type EMOTES[] = { ET_SMILE, ET_THROB, ET_HUM, ET_DELIGHT, ET_GOODBOY, ET_BIGTHROB, ET_THINK, ET_OK, ET_CHUP, ET_SCRATCH };

// ---------------------------------------------------------------- lugares

s_lounge& lounge_de(const map_session_data& dono) {
	const uint32 p = conta_de(dono);
	auto it = g_lounges.find(p);
	if (it != g_lounges.end())
		return it->second;
	s_lounge l;
	if (SQL_SUCCESS == Sql_Query(mmysql_handle, "SELECT `id`, `map`, `x`, `y`, `rx`, `ry`, `poses`, `dir` FROM `midgard_lounge` WHERE `principal` = %u ORDER BY `id`", p)) {
		while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
			char* d[8] = {};
			for (int32 i = 0; i < 8; ++i)
				Sql_GetData(mmysql_handle, i, &d[i], nullptr);
			l.mapa = d[1] != nullptr ? d[1] : "";
			l.pontos.push_back({ std::atoi(d[0]), std::atoi(d[2]), std::atoi(d[3]), std::atoi(d[4]), std::atoi(d[5]), std::atoi(d[6]), std::atoi(d[7]) });
		}
		Sql_FreeResult(mmysql_handle);
	} else {
		Sql_ShowDebug(mmysql_handle);
	}
	return g_lounges[p] = l;
}
const s_ponto* ponto_de(const s_lounge& l, int32 id) {
	for (const s_ponto& p : l.pontos)
		if (p.id == id)
			return &p;
	return nullptr;
}
bool ocupado(int32 id, uint32 menos) {
	for (const auto& [cid, v] : g_vida)
		if (cid != menos && v.ponto == id && id != 0)
			return true;
	return false;
}
/// Um lugar livre, ao acaso, diferente do de agora se houver outro.
int32 escolhe(const s_lounge& l, uint32 cid, int32 agora) {
	std::vector<int32> v;
	for (const s_ponto& p : l.pontos)
		if (p.id != agora && !ocupado(p.id, cid))
			v.push_back(p.id);
	return v.empty() ? agora : v[rnd() % v.size()];
}

void levanta(map_session_data& s, s_vida& v) {
	if (s.state.dead_sit == 2 && pc_setstand(&s, true))
		clif_standing(s);
	v.pose = 0;
}
void faz_pose(map_session_data& s, s_vida& v, int32 poses, int32 dir) {
	std::vector<int32> pode;
	for (const int32 p : { POSE_EM_PE, POSE_SENTADO, POSE_DEITADO })
		if (poses & p)
			pode.push_back(p);
	const int32 p = pode.empty() ? static_cast<int32>(POSE_EM_PE) : pode[rnd() % pode.size()];
	levanta(s, v);
	unit_setdir(&s, static_cast<uint8>(dir & 7));
	if (p == POSE_SENTADO) {
		pc_setsit(&s);
		clif_sitting(s);
		v.pose = 1;
	} else if (p == POSE_DEITADO) {
		v.pose = 2;
	}
}
/// Quem pode estar no lounge desta conta: o grupo e os moradores (#1598).
std::vector<map_session_data*> gente(const map_session_data& dono) {
	std::vector<map_session_data*> v = grupo_todos(dono);
	for (map_session_data* s : morador_todos(dono))
		v.push_back(s);
	return v;
}
void anda(map_session_data& s, s_vida& v, int16 x, int16 y) {
	levanta(s, v);
	unit_walktoxy(&s, x, y, 0);
}

int32 npc_perto_sub(block_list* bl, va_list ap) {
	std::vector<int32>* v = va_arg(ap, std::vector<int32>*);
	const npc_data* nd = reinterpret_cast<const npc_data*>(bl);
	if (nd->subtype == NPCTYPE_SCRIPT && nd->class_ > 45 && nd->class_ != JT_INVISIBLE && nd->class_ != JT_HIDDEN_NPC && !(nd->sc.option & (OPTION_INVISIBLE | OPTION_HIDE | OPTION_CLOAK)))
		v->push_back(bl->id);
	return 0;
}

}  // namespace

// ---------------------------------------------------------------- interface

void lounge_init() {
	g_lounges.clear();
	g_vida.clear();
}

int16 lounge_mapa(const map_session_data& dono) {
	const s_lounge& l = lounge_de(dono);
	const int16 m = l.mapa.empty() ? -1 : map_mapname2mapid(l.mapa.c_str());
	return m >= 0 ? m : map_mapname2mapid(PADRAO);
}

bool lounge_por(map_session_data& dono, map_session_data& s) {
	const int16 m = lounge_mapa(dono);
	if (m < 0 || s.fd != 0)
		return false;
	const s_lounge& l = lounge_de(dono);
	s_vida& v = g_vida[s.status.char_id];
	v = {};
	v.ponto = l.pontos.empty() || map_mapname2mapid(l.mapa.c_str()) != m ? 0 : escolhe(l, s.status.char_id, 0);
	const s_ponto* p = ponto_de(l, v.ponto);
	int16 x = p != nullptr ? static_cast<int16>(p->x) : 0, y = p != nullptr ? static_cast<int16>(p->y) : 0;
	if (p == nullptr) {   // sem lugar marcado, ou todos ocupados: em volta da chegada (ou de um lugar qualquer)
		x = l.pontos.empty() ? PADRAO_X : static_cast<int16>(l.pontos[rnd() % l.pontos.size()].x);
		y = l.pontos.empty() ? PADRAO_Y : static_cast<int16>(l.pontos[rnd() % l.pontos.size()].y);
		if (map_getcell(m, x, y, CELL_CHKNOPASS) || !map_search_freecell(nullptr, m, &x, &y, 8, 8, 1))
			x = y = 0;
	}
	if (p != nullptr && !map_getcell(m, x, y, CELL_CHKNOPASS)) {   // em cima do lugar, não perto dele
		if (s.state.dead_sit == 2 && pc_setstand(&s, true))
			clif_standing(s);
		if (pc_setpos(&s, map_id2index(m), x, y, CLR_TELEPORT) != SETPOS_OK)
			return false;
		grupo_aparece(s);
	} else if (!grupo_por_em(s, m, x, y)) {
		return false;
	}
	if (s.prev == nullptr)
		return false;
	faz_pose(s, v, p != nullptr ? p->poses : POSE_EM_PE | POSE_SENTADO, p != nullptr ? p->dir : static_cast<int32>(rnd() % 8));
	v.prox = gettick() + 8000 + rnd() % 20000;
	return true;
}

bool lounge_ficar(map_session_data& dono, map_session_data& s) {
	const int16 m = lounge_mapa(dono);
	if (m < 0 || s.m != m || s.fd != 0 || s.prev == nullptr || !s.state.active || pc_isdead(&s))
		return false;
	const s_lounge& l = lounge_de(dono);
	const uint32 cid = s.status.char_id;
	s_vida v;
	int32 cx = PADRAO_X, cy = PADRAO_Y;   // em volta de onde se fica: o lugar marcado mais perto, ou a chegada
	if (!l.pontos.empty() && map_mapname2mapid(l.mapa.c_str()) == m) {
		int32 livre = INT32_MAX, qualquer = INT32_MAX;
		for (const s_ponto& p : l.pontos) {
			const int32 dx = std::abs(s.x - p.x), dy = std::abs(s.y - p.y);
			if (dx + dy < qualquer) {
				qualquer = dx + dy;
				cx = p.x;
				cy = p.y;
			}
			if (dx <= p.rx + 2 && dy <= p.ry + 2 && dx + dy < livre && !ocupado(p.id, cid)) {
				livre = dx + dy;
				v.ponto = p.id;
			}
		}
	}
	int16 x = 0, y = 0;
	bool volta = false;
	if (v.ponto == 0) {
		if (const s_ponto* p = ponto_de(l, escolhe(l, cid, 0)); p != nullptr) {   // há lugar livre: vai até ele
			v.ponto = p->id;
			x = static_cast<int16>(p->x);
			y = static_cast<int16>(p->y);
		} else if (std::max(std::abs(s.x - cx), std::abs(s.y - cy)) > EM_VOLTA) {   // longe: volta para perto
			x = static_cast<int16>(cx);
			y = static_cast<int16>(cy);
			volta = true;
		}
	}
	if (x > 0) {   // andando; longe demais para ir a pé, quem chama teleporta
		levanta(s, v);
		bool foi = false;
		for (int32 k = 0; k < (volta ? 12 : 1) && !foi; ++k) {   // a célula sorteada pode ficar atrás de um obstáculo: tenta outra
			if (volta) {
				x = static_cast<int16>(cx);
				y = static_cast<int16>(cy);
				if (!map_search_freecell(nullptr, m, &x, &y, 4, 4, 1))
					continue;
			}
			foi = unit_walktoxy(&s, x, y, 0) != 0;
		}
		if (!foi)
			return false;
		v.ultima = 3;
		v.prox = gettick() + 6000;
	} else {
		const s_ponto* p = ponto_de(l, v.ponto);
		faz_pose(s, v, p != nullptr ? p->poses : POSE_EM_PE | POSE_SENTADO, p != nullptr ? p->dir : static_cast<int32>(rnd() % 8));
		v.prox = gettick() + 8000 + rnd() % 20000;
	}
	g_vida[cid] = v;
	return true;
}

void lounge_descansar(map_session_data& dono, map_session_data& s) {
	if (s.fd != 0 || !s.state.active)
		return;
	missao_tira(s, "foi descansar");
	autocaca_missao_parar(&s);
	if (pc_isdead(&s))
		status_revive(&s, 100, 100, 0);
	grupo_lugar_poe(s, LUGAR_DESCANSO);
	lounge_por(dono, s);
}

void lounge_solta(uint32 cid) {
	g_vida.erase(cid);
	prosa_solta(cid);
}
bool lounge_la(uint32 cid) { return g_vida.count(cid) > 0; }
std::vector<map_session_data*> lounge_gente(const map_session_data& dono) {
	std::vector<map_session_data*> v = gente(dono);
	const int16 m = lounge_mapa(dono);
	v.erase(std::remove_if(v.begin(), v.end(), [m](const map_session_data* s) { return s->fd != 0 || s->m != m || s->prev == nullptr || pc_isdead(s) || !lounge_la(s->status.char_id); }), v.end());
	return v;
}

int32 lounge_pose(uint32 cid) {
	const auto it = g_vida.find(cid);
	return it != g_vida.end() ? it->second.pose : 0;
}

void lounge_cuidar(map_session_data& dono, map_session_data& s) {
	const int16 m = lounge_mapa(dono);
	const uint32 cid = s.status.char_id;
	if (m < 0)
		return;
	if (!g_vida.count(cid) && lounge_ficar(dono, s))
		return;   // acabou de entrar no jogo e já está no lounge: fica onde apareceu, sem teleportar (#1623)
	if (pc_isdead(&s) || s.m != m || !g_vida.count(cid)) {
		if (!morador_e(cid)) {
			lounge_descansar(dono, s);
			return;
		}
		autocaca_grupo_parar(&s);   // morador (#1598): sem missão nem lugar do grupo para mudar
		if (pc_isdead(&s))
			status_revive(&s, 100, 100, 0);
		lounge_por(dono, s);
		return;
	}
	if (s.prev == nullptr) {   // teleportado e sem client para dizer que chegou
		if (s.state.pc_loaded)
			clif_parse_LoadEndAck(0, &s);
		return;
	}
	if (autocaca_is_hunting(cid))
		autocaca_grupo_parar(&s);
	s_vida& v = g_vida[cid];
	prosa_tique(dono);
	const map_data* md = map_getmapdata(m);
	if (md == nullptr || md->users == 0 || prosa_ocupado(cid))
		return;   // ninguém olhando, ou está numa conversa
	if (s.ud.walktimer != INVALID_TIMER || DIFF_TICK(v.prox, gettick()) > 0)
		return;
	const s_lounge& l = lounge_de(dono);
	const s_ponto* p = ponto_de(l, v.ponto);
	v.prox = gettick() + 12000 + rnd() % 38000;
	if (v.npc != 0) {   // chegou no NPC: olha para ele e reage
		if (block_list* nd = map_id2bl(v.npc); nd != nullptr && nd->m == s.m && distance_bl(&s, nd) <= 3) {
			unit_setdir(&s, map_calc_dir(&s, nd->x, nd->y));
			clif_emotion(s, EMOTES[rnd() % ARRAYLENGTH(EMOTES)]);
		}
		v.npc = 0;
		return;
	}
	const int32 k = static_cast<int32>(rnd() % 100);
	int32 acao = k < 38 ? 0 : k < 66 ? 1 : k < 86 ? 2 : 3;   // falar é com a prosa (#1612)
	if (acao == v.ultima)
		acao = (acao + 1 + static_cast<int32>(rnd() % 3)) % 4;
	v.ultima = acao;
	if (acao == 0) {   // outra pose
		faz_pose(s, v, p != nullptr ? p->poses : POSE_EM_PE | POSE_SENTADO, p != nullptr ? p->dir : static_cast<int32>(rnd() % 8));
	} else if (acao == 1) {   // outro lugar, ou uma volta na área
		int16 x = s.x, y = s.y;
		if (p != nullptr && (p->poses & POSE_ANDANDO) && rnd_chance(2, 3)) {
			x = static_cast<int16>(p->x + (p->rx > 0 ? static_cast<int32>(rnd() % (p->rx * 2 + 1)) - p->rx : 0));
			y = static_cast<int16>(p->y + (p->ry > 0 ? static_cast<int32>(rnd() % (p->ry * 2 + 1)) - p->ry : 0));
		} else if (!l.pontos.empty()) {
			const int32 novo = escolhe(l, cid, v.ponto);
			if (const s_ponto* q = ponto_de(l, novo); q != nullptr) {
				v.ponto = novo;
				x = static_cast<int16>(q->x);
				y = static_cast<int16>(q->y);
			}
		} else if (std::max(std::abs(s.x - PADRAO_X), std::abs(s.y - PADRAO_Y)) > EM_VOLTA - 3) {   // de volta para perto da chegada
			x = static_cast<int16>(s.x + (PADRAO_X - s.x) / 2);
			y = static_cast<int16>(s.y + (PADRAO_Y - s.y) / 2);
			if (!map_search_freecell(nullptr, s.m, &x, &y, 3, 3, 1)) {
				x = s.x;
				y = s.y;
			}
		} else {
			map_search_freecell(&s, s.m, &x, &y, 5, 5, 1);
		}
		if (x != s.x || y != s.y)
			anda(s, v, x, y);
		v.prox = gettick() + 6000;
		v.ultima = 3;   // ao chegar, a próxima decisão tende a ser uma pose
	} else if (acao == 2) {
		clif_emotion(s, EMOTES[rnd() % ARRAYLENGTH(EMOTES)]);
	} else {   // vai até um NPC
		std::vector<int32> perto;
		map_foreachinrange(npc_perto_sub, &s, 12, BL_NPC, &perto);
		if (!perto.empty()) {
			const int32 id = perto[rnd() % perto.size()];
			if (const block_list* nd = map_id2bl(id); nd != nullptr) {
				int16 x = nd->x, y = nd->y;
				if (map_search_freecell(const_cast<block_list*>(nd), nd->m, &x, &y, 2, 2, 1) && unit_can_reach_pos(&s, x, y, 1)) {
					anda(s, v, x, y);
					v.npc = id;
					v.prox = gettick() + 5000;
				}
			}
		}
	}
}

bool lounge_verbo(map_session_data& sd, const std::string& verbo, const std::string& alvo, std::string& out) {
	if (verbo == "fala") {
		const uint32 cid = std::strtoul(alvo.c_str(), nullptr, 10);
		map_session_data* s = grupo_achar(sd, cid);
		if (s == nullptr)
			s = morador_achar(sd, cid);
		if (s == nullptr || s == &sd) {
			out = "err|Ele não está no jogo agora.";
			return true;
		}
		const std::string t = prosa_resposta(sd, *s);
		if (s->m == sd.m && s->fd == 0) {
			if (lounge_pose(s->status.char_id) == 0)
				unit_setdir(s, map_calc_dir(s, sd.x, sd.y));
			clif_showscript(s, (std::string(s->status.name) + " : " + t).c_str(), AREA);
		}
		out = "ok|" + t;
		return true;
	}
	if (verbo != "lounge")
		return false;
	const uint32 p = conta_de(sd);
	s_lounge& l = lounge_de(sd);
	std::istringstream in(alvo);
	std::string acao;
	in >> acao;
	auto recoloca = [&]() {   // #1623: os lugares mudaram: quem precisa sair vai andando; teleporte só para outro mapa ou longe demais
		std::vector<map_session_data*> v;
		for (map_session_data* s : gente(sd))
			if (s->fd == 0 && missao_id(*s) == 0 && (morador_e(s->status.char_id) || grupo_lugar(*s) == LUGAR_DESCANSO)) {
				v.push_back(s);
				lounge_solta(s->status.char_id);
			}
		for (map_session_data* s : v)
			if (!lounge_ficar(sd, *s))
				lounge_por(sd, *s);
	};
	if (acao.empty()) {
		std::string o;
		for (const s_ponto& x : l.pontos)
			o += (o.empty() ? "[" : ",[") + std::to_string(x.id) + "," + std::to_string(x.x) + "," + std::to_string(x.y) + "," + std::to_string(x.rx) + "," + std::to_string(x.ry) + ","
				+ std::to_string(x.poses) + "," + std::to_string(x.dir) + "]";
		const int16 m = lounge_mapa(sd);
		out = "ok|{\"m\":\"" + std::string(m >= 0 ? map_getmapdata(m)->name : "") + "\",\"p\":[" + o + "]}";
	} else if (acao == "por") {
		s_ponto x;
		x.poses = 0;
		in >> x.id >> x.x >> x.y >> x.rx >> x.ry >> x.poses >> x.dir;
		const map_data* md = map_getmapdata(sd.m);
		const std::string mapa = md != nullptr ? md->name : "";
		x.rx = std::clamp(x.rx, 0, 20);
		x.ry = std::clamp(x.ry, 0, 20);
		x.poses &= 15;
		x.dir &= 7;
		if (md == nullptr || md->instance_id != 0 || !md->getMapFlag(MF_TOWN)) {
			out = "err|O lounge precisa ser numa cidade ou no arpg_hub: em mapa de caça os monstros atacariam quem descansa.";
			return true;
		}
		if (x.poses == 0 || map_getcell(sd.m, static_cast<int16>(x.x), static_cast<int16>(x.y), CELL_CHKNOPASS)) {
			out = x.poses == 0 ? "err|Escolha pelo menos uma pose." : "err|Não dá para ficar nesse ponto do chão.";
			return true;
		}
		if (mapa != l.mapa) {
			if (SQL_ERROR == Sql_Query(mmysql_handle, "DELETE FROM `midgard_lounge` WHERE `principal` = %u", p))
				Sql_ShowDebug(mmysql_handle);
			l.pontos.clear();
			l.mapa = mapa;
			x.id = 0;
		}
		if (x.id == 0 && l.pontos.size() >= 30) {
			out = "err|O limite é de 30 lugares.";
			return true;
		}
		const auto it = std::find_if(l.pontos.begin(), l.pontos.end(), [&](const s_ponto& y) { return y.id == x.id; });
		if (it == l.pontos.end()) {
			if (SQL_ERROR == Sql_Query(mmysql_handle, "INSERT INTO `midgard_lounge` (`principal`, `map`, `x`, `y`, `rx`, `ry`, `poses`, `dir`) VALUES (%u, '%s', %d, %d, %d, %d, %d, %d)", p,
					mapa.c_str(), x.x, x.y, x.rx, x.ry, x.poses, x.dir)) {
				Sql_ShowDebug(mmysql_handle);
				out = "err|Não consegui gravar.";
				return true;
			}
			x.id = static_cast<int32>(Sql_LastInsertId(mmysql_handle));
			l.pontos.push_back(x);
		} else {
			*it = x;
			if (SQL_ERROR == Sql_Query(mmysql_handle, "UPDATE `midgard_lounge` SET `x` = %d, `y` = %d, `rx` = %d, `ry` = %d, `poses` = %d, `dir` = %d WHERE `id` = %d", x.x, x.y, x.rx, x.ry,
					x.poses, x.dir, x.id))
				Sql_ShowDebug(mmysql_handle);
		}
		recoloca();
		out = "ok|Lugar salvo.";
	} else if (acao == "tira" || acao == "limpa") {
		int32 id = 0;
		in >> id;
		if (SQL_ERROR == (acao == "limpa" ? Sql_Query(mmysql_handle, "DELETE FROM `midgard_lounge` WHERE `principal` = %u", p)
				: Sql_Query(mmysql_handle, "DELETE FROM `midgard_lounge` WHERE `principal` = %u AND `id` = %d", p, id)))
			Sql_ShowDebug(mmysql_handle);
		if (acao == "limpa")
			l.pontos.clear();
		else
			l.pontos.erase(std::remove_if(l.pontos.begin(), l.pontos.end(), [id](const s_ponto& x) { return x.id == id; }), l.pontos.end());
		if (l.pontos.empty())
			l.mapa.clear();
		recoloca();
		out = acao == "limpa" ? "ok|Lounge de volta ao arpg_hub." : "ok|Lugar apagado.";
	} else {
		out = "err|Pedido inválido.";
	}
	return true;
}

}  // namespace midgard
