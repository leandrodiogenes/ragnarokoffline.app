// Medidor de DPS nativo (épico 36, #603/#605). Protocolo e ganchos: dpsmeter.hpp.
#include "dpsmeter.hpp"

#include <algorithm>
#include <cstdlib>
#include <map>
#include <set>
#include <sstream>
#include <string>
#include <tuple>
#include <unordered_map>
#include <unordered_set>
#include <vector>

#include <common/showmsg.hpp>
#include <common/sql.hpp>
#include <common/timer.hpp>

#include "../battle.hpp"
#include "../clif.hpp"
#include "../map.hpp"
#include "../mob.hpp"
#include "../pc.hpp"
#include "../population_engine.hpp"
#include "../status.hpp"
#include "midgard.hpp"
#include "observatory.hpp"
#include "treino.hpp"

namespace midgard {
namespace {

// ------------------------------------------------------------------ janela (#603)
struct Sk {
	int64 casts = 0, sp = 0, ap = 0, cut = 0, miss = 0, over = 0, pre = 0;
	int32 ele = -1, mult = 100;
};
struct Acc {
	bool on = false, dirty = false;
	t_tick last = 0, idle = 5000;
	uint32 seq = 0;
	std::map<uint16, Sk> sk;
	int32 tmob = 0, tdef = 0, tmdef = 0, tele = 0, wdone = -1, wtotal = 0;
};
std::unordered_map<uint32, Acc> g_acc;   ///< por personagem, só com a janela aberta
std::unordered_set<uint32> g_off;         ///< #614: personagens com o Medidor desligado (nada é medido)

// ------------------------------------------------------------------ medida para o Sugerir (#605)
struct M {
	int64 uses = 0, dmg = 0;
	bool dirty = false;
};
using Key = std::tuple<uint16, uint8, uint8>;   // skill, raça, tamanho
struct Meas {
	bool loaded = false;
	std::map<Key, M> m;
	uint8 race = 0, size = 0;   ///< tipo do último alvo (o uso de uma skill conta para ele)
	bool has_target = false;
};
std::unordered_map<uint32, Meas> g_meas;
constexpr int64 MIN_USES = 5;

// ------------------------------------------------------------------ golpe em andamento
struct Cur {
	bool active = false;
	block_list* src = nullptr;
	map_session_data* sd = nullptr;
	block_list* target = nullptr;
	uint16 skill = 0;
	int64 cut = 0;
	int32 ele = -1, mult = 100;
};
Cur g_cur;
int32 g_depth = 0;
bool g_timer = false;

bool run(const std::string& sql) {
	if (SQL_ERROR != Sql_QueryStr(mmysql_handle, sql.c_str()))
		return true;
	Sql_ShowDebug(mmysql_handle);
	return false;
}
bool real_pc(const map_session_data* sd) { return sd != nullptr && !population_engine_is_population_pc(sd->id); }
bool is_off(const map_session_data* sd) { return !g_off.empty() && g_off.count(sd->status.char_id) != 0; }

/// A skill que o jogador usou: o pulso da Astral Strike no chão, o botão da All Bloom... são golpes internos, com outro número (#1729).
uint16 skill_usada(uint16 id) { return id != 0 ? skill_dummy2skill_id(id) : 0; }

void flush_meas();
Meas& meas_of(uint32 cid) {
	Meas& m = g_meas[cid];
	if (!m.loaded && ready()) {
		m.loaded = true;
		std::string velhas;
		if (run("SELECT `skill_id`, `race`, `size`, `uses`, `dmg` FROM `midgard_dps_measure` WHERE `char_id` = " + std::to_string(cid))) {
			while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
				char* d[5] = {};
				for (int32 c = 0; c < 5; ++c)
					Sql_GetData(mmysql_handle, c, &d[c], nullptr);
				const uint16 id = static_cast<uint16>(std::atoi(d[0])), pai = skill_usada(id);
				M& v = m.m[Key(pai, static_cast<uint8>(std::atoi(d[1])), static_cast<uint8>(std::atoi(d[2])))];
				v.uses += std::atoll(d[3]);
				v.dmg += std::atoll(d[4]);
				if (pai != id) {   // medida antiga do golpe interno (#1729): passa para a skill usada e sai do banco
					v.dirty = true;
					velhas += (velhas.empty() ? "" : ",") + std::to_string(id);
				}
			}
			Sql_FreeResult(mmysql_handle);
		}
		if (!velhas.empty()) {
			flush_meas();
			run("DELETE FROM `midgard_dps_measure` WHERE `char_id` = " + std::to_string(cid) + " AND `skill_id` IN (" + velhas + ")");
		}
	}
	return m;
}
void flush_meas() {
	if (!ready())
		return;
	std::string values;
	for (auto& [cid, ms] : g_meas)
		for (auto& [k, v] : ms.m) {
			if (!v.dirty)
				continue;
			v.dirty = false;
			values += (values.empty() ? "" : ",") + std::string("(") + std::to_string(cid) + "," + std::to_string(std::get<0>(k)) + ","
				+ std::to_string(std::get<1>(k)) + "," + std::to_string(std::get<2>(k)) + "," + std::to_string(v.uses) + "," + std::to_string(v.dmg) + ",UTC_TIMESTAMP())";
		}
	if (!values.empty())
		run("REPLACE INTO `midgard_dps_measure` (`char_id`, `skill_id`, `race`, `size`, `uses`, `dmg`, `at`) VALUES " + values);
}

Acc* acc_of(const map_session_data* sd) {
	if (sd == nullptr)
		return nullptr;
	const auto it = g_acc.find(sd->status.char_id);
	return it != g_acc.end() && it->second.on ? &it->second : nullptr;
}
/// Golpe ou uso novo: recomeça a soma se passou o tempo de luta ociosa (a mesma regra da janela).
void touch(Acc& a) {
	const t_tick now = gettick();
	if (a.last && DIFF_TICK(now, a.last) > a.idle) {
		a.sk.clear();
		a.wdone = -1;
	}
	a.last = now;
	a.dirty = true;
}

void send(map_session_data& sd, Acc& a) {
	std::vector<std::string> parts;
	for (const auto& [id, s] : a.sk)
		parts.push_back("s " + std::to_string(id) + " " + std::to_string(s.casts) + " " + std::to_string(s.sp) + " " + std::to_string(s.ap) + " "
			+ std::to_string(s.ele) + " " + std::to_string(s.mult) + " " + std::to_string(s.cut) + " " + std::to_string(s.miss) + " "
			+ std::to_string(s.over) + " " + std::to_string(s.pre));
	if (a.wdone >= 0)
		parts.push_back("w " + std::to_string(a.wdone) + " " + std::to_string(a.wtotal));
	if (a.tmob)
		parts.push_back("t " + std::to_string(a.tmob) + " " + std::to_string(a.tdef) + " " + std::to_string(a.tmdef) + " " + std::to_string(a.tele));
	// cada mensagem cabe folgada no chat (255 bytes): junta partes até ~190
	std::vector<std::string> msgs;
	for (const std::string& p : parts) {
		if (msgs.empty() || msgs.back().size() + p.size() + 1 > 190)
			msgs.emplace_back();
		msgs.back() += (msgs.back().empty() ? "" : ";") + p;
	}
	if (msgs.empty())
		msgs.emplace_back();
	++a.seq;
	for (size_t i = 0; i < msgs.size(); ++i)
		clif_displaymessage(sd.fd, ("@@event dps d " + std::to_string(a.seq) + " " + std::to_string(i + 1) + "/" + std::to_string(msgs.size()) + " " + msgs[i]).c_str());
}

TIMER_FUNC(dps_timer) {
	for (auto it = g_acc.begin(); it != g_acc.end();) {
		map_session_data* sd = map_charid2sd(it->first);
		if (sd == nullptr) {
			it = g_acc.erase(it);
			continue;
		}
		if (it->second.on && it->second.dirty) {
			it->second.dirty = false;
			send(*sd, it->second);
		}
		++it;
	}
	static int32 n = 0;
	if (++n % 60 == 0)
		flush_meas();
	return 0;
}

}  // namespace

bool g_ensaio = false;

void dpsmeter_init() {
	if (!g_timer) {
		add_timer_func_list(dps_timer, "dps_timer");
		add_timer_interval(gettick() + 1000, dps_timer, 0, 0, 1000);
		g_timer = true;
	}
}
void dpsmeter_final() {
	flush_meas();
	g_acc.clear();
	g_meas.clear();
	g_off.clear();
}

int32 dps_ui(int32 fd, map_session_data* sd, const char* message) {
	if (sd == nullptr || message == nullptr)
		return -1;
	std::istringstream in(message);
	std::string req, verb;
	int32 arg = 5;
	in >> req >> verb >> arg;
	if (req.empty() || req.size() > 15 || req.find_first_not_of("0123456789") != std::string::npos)
		return -1;
	if (verb == "on") {
		Acc& a = g_acc[sd->status.char_id];
		a.on = true;
		a.idle = std::clamp(arg, 2, 60) * 1000;
	} else if (verb == "power") {
		if (arg == 0) {
			g_off.insert(sd->status.char_id);
			g_acc.erase(sd->status.char_id);
		} else
			g_off.erase(sd->status.char_id);
	} else if (verb == "off")
		g_acc.erase(sd->status.char_id);
	else if (verb == "reset") {
		if (Acc* a = acc_of(sd)) {
			a->sk.clear();
			a->wdone = -1;
			a->last = 0;
			a->dirty = true;
		}
	} else {
		ui_reply(fd, req.c_str(), "err|Pedido inválido.");
		return 0;
	}
	ui_reply(fd, req.c_str(), "ok|1");
	return 0;
}

dps_scope::dps_scope(block_list* src, block_list* target, uint16 skill_id) {
	if (g_depth++ != 0 || src == nullptr || target == nullptr || src->type != BL_PC || target->type != BL_MOB)
		return;
	map_session_data* sd = BL_CAST(BL_PC, src);
	if (!real_pc(sd) || is_off(sd))
		return;
	mine = true;
	g_cur = Cur{true, src, sd, target, skill_usada(skill_id), 0, -1, 100};
}
dps_scope::~dps_scope() {
	--g_depth;
	if (mine)
		g_cur.active = false;
}
void dps_scope::done(const Damage& d) {
	if (!mine || !g_cur.active)
		return;
	map_session_data* sd = g_cur.sd;
	const int64 dmg = std::max<int64>(0, d.damage) + std::max<int64>(0, d.damage2);
	const status_data* ts = status_get_status_data(*g_cur.target);
	// #605: dano por tipo de monstro, para o Sugerir do Auto Caça (sempre, não só com a janela aberta)
	if (ts != nullptr) {
		Meas& m = meas_of(sd->status.char_id);
		m.race = static_cast<uint8>(ts->race);
		m.size = static_cast<uint8>(ts->size);
		m.has_target = true;
		if (g_cur.skill && dmg > 0) {
			M& v = m.m[Key(g_cur.skill, m.race, m.size)];
			v.dmg += dmg;
			v.dirty = true;
		}
	}
	if (g_cur.target->type == BL_MOB)
		treino_dps_hit(*sd, *BL_CAST(BL_MOB, g_cur.target), g_cur.skill, dmg);   // Testar a rotação (#606)
	Acc* a = acc_of(sd);
	if (a == nullptr)
		return;
	touch(*a);
	Sk& s = a->sk[g_cur.skill];
	if (dmg < 1) {
		++s.miss;
		return;
	}
	s.pre += dmg + g_cur.cut;
	s.cut += g_cur.cut;
	if (g_cur.ele >= 0) {
		s.ele = g_cur.ele;
		s.mult = g_cur.mult;
	}
	if (g_cur.target->type == BL_MOB) {
		const mob_data* md = BL_CAST(BL_MOB, g_cur.target);
		int32 done = 0, total = 0;
		if (treino_waves(*md, done, total)) {
			a->wdone = done;
			a->wtotal = total;
		} else if (dmg > static_cast<int64>(md->status.hp))
			s.over += dmg - md->status.hp;
		a->tmob = md->mob_id;
		a->tdef = md->status.def;
		a->tmdef = md->status.mdef;
		a->tele = md->status.def_ele;
	}
}

dps_def_scope::dps_def_scope(Damage* d) : wd(d), before(d && g_cur.active ? d->damage + d->damage2 : 0) {}
dps_def_scope::~dps_def_scope() {
	if (wd != nullptr && g_cur.active)
		dps_def_cut(before - (wd->damage + wd->damage2));
}
void dps_def_cut(int64 cut) {
	if (g_cur.active && cut > 0)
		g_cur.cut += cut;
}
void dps_attr(block_list* src, int32 atk_elem, int32 ratio) {
	if (g_cur.active && src == g_cur.src) {
		g_cur.ele = atk_elem;
		g_cur.mult = ratio;
	}
}
void dps_cast(map_session_data& sd, uint16 skill_id, int32 sp, int32 ap) {
	if (!real_pc(&sd) || skill_id == 0 || is_off(&sd))
		return;
	Meas& m = meas_of(sd.status.char_id);
	if (m.has_target) {
		M& v = m.m[Key(skill_id, m.race, m.size)];
		++v.uses;
		v.dirty = true;
	}
	treino_dps_cast(sd, skill_id, std::max(0, sp) + std::max(0, ap));   // Testar a rotação (#606)
	if (Acc* a = acc_of(&sd)) {
		touch(*a);
		Sk& s = a->sk[skill_id];
		++s.casts;
		s.sp += std::max(0, sp);
		s.ap += std::max(0, ap);
	}
}

std::map<uint16, int64> dps_uso(uint32 char_id) {
	std::map<uint16, int64> out;
	for (const auto& [k, v] : meas_of(char_id).m)
		out[std::get<0>(k)] += v.dmg;
	return out;
}
bool dps_last_target(uint32 char_id, int32& race, int32& size) {
	const Meas& m = meas_of(char_id);
	race = m.race;
	size = m.size;
	return m.has_target;
}
int64 dps_measured(uint32 char_id, uint16 skill_id, int32 race, int32 size, int32* uses) {
	Meas& m = meas_of(char_id);
	const auto it = m.m.find(Key(skill_id, static_cast<uint8>(race), static_cast<uint8>(size)));
	const int64 n = it != m.m.end() ? it->second.uses : 0;
	if (uses != nullptr)
		*uses = static_cast<int32>(std::min<int64>(n, 1 << 30));
	return n >= MIN_USES ? it->second.dmg / n : 0;
}

}  // namespace midgard
