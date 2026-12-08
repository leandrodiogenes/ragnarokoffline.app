// Midgard -- Poderes do Legado (DEC-26). Ver powers.hpp.

#include "powers.hpp"

#include <algorithm>
#include <array>
#include <cstdlib>
#include <map>
#include <sstream>
#include <vector>

#include <common/timer.hpp>

#include "../clif.hpp"
#include "../map.hpp"
#include "../pc.hpp"
#include "../population_engine.hpp"
#include "../status.hpp"
#include "attributes.hpp"
#include "compendium.hpp"
#include "legacy.hpp"
#include "midgard.hpp"

namespace midgard {

namespace {

constexpr const char* MODULE = "legacy";
constexpr int32 ADMIN = 99, RANKS = 5;

/// Um por caminho, na ordem do PATHS (legacy.cpp).
enum e_power : int32 {
	PIERCE, RESIST, SP_REGEN, SP_COST, OVERCHARGE, DISCOUNT, HP_TICK, HP_REGEN, RANGE, DELAY, DOUBLE, ZENY, SPEED, SP_KILL, DODGE, PATK, CHANCE, POTION, POWERS
};
static_assert(POWERS == BOARD_PATHS);
constexpr struct {
	int32 value[RANKS], low, high;
} DEFAULTS[POWERS] = {
	{ { 3, 6, 9, 12, 15 }, 0, 50 },          // Dragon Knight: ignora % da DEF e MDEF
	{ { 4, 8, 12, 16, 20 }, 0, 100 },        // Imperial Guard: % de resistência a estados
	{ { 20, 40, 60, 80, 100 }, 0, 1000 },    // Arch Mage: % de SP natural
	{ { 2, 4, 6, 8, 10 }, 0, 50 },           // Elemental Master: % de SP a menos por skill
	{ { 2, 4, 6, 8, 10 }, 0, 10 },           // Meister: nível de Overcharge
	{ { 2, 4, 6, 8, 10 }, 0, 10 },           // Biolo: nível de Discount
	{ { 10, 8, 6, 5, 4 }, 1, 600 },          // Cardinal: segundos entre curas de 1% do HP
	{ { 20, 40, 60, 80, 100 }, 0, 1000 },    // Inquisitor: % de HP natural
	{ { 1, 1, 2, 2, 3 }, 0, 9 },             // Windhawk: casas de alcance
	{ { 3, 6, 9, 12, 15 }, 0, 50 },          // Troubadour / Trouvere: % de pós-conjuração a menos
	{ { 5, 10, 15, 20, 25 }, 0, 100 },       // Shadow Cross: % de ataque duplo
	{ { 5, 10, 15, 20, 25 }, 0, 100 },       // Abyss Chaser: % de chance de zeny extra
	{ { 3, 6, 9, 12, 15 }, 0, 50 },          // Sky Emperor: % de velocidade
	{ { 5, 10, 15, 20, 30 }, 0, 1000 },      // Soul Ascetic: SP por abate
	{ { 3, 6, 9, 12, 15 }, 0, 50 },          // Shinkiro / Shiranui: esquiva perfeita
	{ { 2, 3, 4, 6, 8 }, 0, 50 },            // Night Watch: P.ATK e S.MATK
	{ { 30, 25, 20, 15, 10 }, 1, 1440 },     // Hyper Novice: minutos entre salvamentos
	{ { 4, 8, 12, 16, 20 }, 0, 200 },        // Spirit Handler: % de cura de consumíveis
};
constexpr int32 ZENY_MAX = 5000, SAVE_HP = 50;

struct s_power {
	std::array<int32, RANKS> value;
	bool on;
};
std::array<s_power, POWERS> g_powers;
uint32 g_config_seen = UINT32_MAX;
std::map<uint32, t_tick> g_saved_at;  ///< char_id -> última Segunda chance

std::string key_of(int32 power, int32 rank) {
	return "pw" + std::to_string(power) + "_" + std::to_string(rank + 1);
}
const std::array<s_power, POWERS>& powers() {
	if (g_config_seen != config_version()) {
		g_config_seen = config_version();
		for (int32 i = 0; i < POWERS; ++i) {
			const auto& d = DEFAULTS[i];
			for (int32 r = 0; r < RANKS; ++r)
				g_powers[i].value[r] = static_cast<int32>(std::clamp<int64>(config_int(MODULE, key_of(i, r).c_str(), d.value[r]), d.low, d.high));
			g_powers[i].on = config_int(MODULE, ("pwon_" + std::to_string(i)).c_str(), 1) != 0;
		}
	}
	return g_powers;
}
/// Valor do poder neste rank; 0 = sem rank ou desligado.
int32 value_of(int32 power, const board_ranks& ranks) {
	const s_power& p = powers()[power];
	return p.on && ranks[power] > 0 ? p.value[ranks[power] - 1] : 0;
}
int32 value_for(const map_session_data& sd, int32 power) {
	board_ranks ranks;
	return legacy_ranks(sd, ranks) ? value_of(power, ranks) : 0;
}

template <typename T> std::string numbers(const T& list) {
	std::string out;
	for (const int32 n : list)
		out += (out.empty() ? "" : ",") + std::to_string(n);
	return "[" + out + "]";
}
std::string settings() {
	std::string def, low, high;
	for (const auto& d : DEFAULTS) {
		def += (def.empty() ? "" : ",") + numbers(d.value);
		low += (low.empty() ? "" : ",") + std::to_string(d.low);
		high += (high.empty() ? "" : ",") + std::to_string(d.high);
	}
	std::string now, on;
	for (const s_power& p : powers()) {
		now += (now.empty() ? "" : ",") + numbers(p.value);
		on += (on.empty() ? "" : ",") + std::string(p.on ? "1" : "0");
	}
	return "ok|{\"now\":[" + now + "],\"def\":[" + def + "],\"on\":[" + on + "],\"low\":[" + low + "],\"high\":[" + high + "]}";
}
std::string change(map_session_data* sd, const std::string& arg) {
	std::vector<int32> v;
	std::istringstream in(arg);
	for (std::string part; std::getline(in, part, ',');) {
		if (part.empty() || part.size() > 6 || part.find_first_not_of("0123456789") != std::string::npos)
			return "err|Valor inválido. Nada foi salvo.";
		v.push_back(std::atoi(part.c_str()));
	}
	if (v.size() != 2 + RANKS || v[0] >= POWERS)
		return "err|Ajuste inválido. Nada foi salvo.";
	const auto& d = DEFAULTS[v[0]];
	for (int32 r = 0; r < RANKS; ++r)
		if (v[2 + r] < d.low || v[2 + r] > d.high)
			return "err|Use de " + std::to_string(d.low) + " a " + std::to_string(d.high) + ". Nada foi salvo.";
	const std::string by = "gm:" + std::to_string(sd->status.char_id);
	const s_power before = powers()[v[0]];
	bool ok = true;
	for (int32 r = 0; r < RANKS; ++r)
		if (before.value[r] != v[2 + r])
			ok = set_config_int(MODULE, key_of(v[0], r).c_str(), v[2 + r], by.c_str()) && ok;
	if (before.on != (v[1] != 0))
		ok = set_config_int(MODULE, ("pwon_" + std::to_string(v[0])).c_str(), v[1] != 0 ? 1 : 0, by.c_str()) && ok;
	if (sd->state.active)
		status_calc_pc(sd, SCO_NONE);
	return ok ? "ok|1" : "err|Não consegui gravar todos os valores; veja o log do servidor.";
}

}  // namespace

void power_bonus(map_session_data& sd, const board_ranks& ranks) {
	for (int32 i = 0; i < POWERS; ++i) {
		const int32 v = value_of(i, ranks);
		if (v <= 0 || note_bonus("power", "pw" + std::to_string(i), v))
			continue;
		trace_source(sd, TRACE_MIDGARD, -1, i, "power");
		switch (i) {
			case PIERCE:
				pc_bonus2(&sd, SP_IGNORE_DEF_RACE_RATE, RC_ALL, v);
				pc_bonus2(&sd, SP_IGNORE_MDEF_RACE_RATE, RC_ALL, v);
				break;
			case RESIST:
				for (const sc_type sc : { SC_STUN, SC_FREEZE, SC_STONE, SC_SLEEP, SC_SILENCE })
					pc_bonus2(&sd, SP_RESEFF, sc, v * 100);
				break;
			case SP_REGEN: pc_bonus(&sd, SP_SP_RECOV_RATE, v); break;
			case SP_COST:  pc_bonus(&sd, SP_SPRATE, -v); break;
			case HP_TICK:  pc_bonus2(&sd, SP_REGEN_PERCENT_HP, 1, v * 1000); break;
			case HP_REGEN: pc_bonus(&sd, SP_HP_RECOV_RATE, v); break;
			case RANGE:    pc_bonus(&sd, SP_ATTACKRANGE, v); break;
			case DELAY:    pc_bonus(&sd, SP_DELAYRATE, -v); break;
			case DOUBLE:   pc_bonus(&sd, SP_DOUBLE_RATE, v); break;
			case ZENY:     pc_bonus2(&sd, SP_GET_ZENY_NUM, ZENY_MAX, v); break;
			case SP_KILL:
				pc_bonus(&sd, SP_SP_GAIN_VALUE, v);
				pc_bonus(&sd, SP_LONG_SP_GAIN_VALUE, v);
				pc_bonus(&sd, SP_MAGIC_SP_GAIN_VALUE, v);
				break;
			case DODGE:    pc_bonus(&sd, SP_FLEE2, v); break;
			case PATK:
				pc_bonus(&sd, SP_PATK, v);
				pc_bonus(&sd, SP_SMATK, v);
				break;
			case POTION:   pc_bonus(&sd, SP_ADD_ITEM_HEAL_RATE, v); break;
			default:       break;  // Overcharge, Discount, velocidade e Segunda chance têm gancho próprio
		}
	}
}

std::string power_json() {
	std::string now, on;
	for (const s_power& p : powers()) {
		now += (now.empty() ? "" : ",") + numbers(p.value);
		on += (on.empty() ? "" : ",") + std::string(p.on ? "1" : "0");
	}
	return "\"power\":[" + now + "],\"pon\":[" + on + "]";
}

std::string power_ui(map_session_data* sd, const std::string& verb, const std::string& arg) {
	if (pc_get_group_level(sd) < ADMIN)
		return "err|Só para administradores.";
	return verb == "pcfg" ? settings() : change(sd, arg);
}

int32 power_skill(const map_session_data* sd, uint16 skill_id) {
	return sd == nullptr ? 0 : value_for(*sd, skill_id == MC_DISCOUNT ? DISCOUNT : OVERCHARGE);
}

int32 power_speed(const map_session_data& sd) {
	return value_for(sd, SPEED);
}

bool power_second_chance(map_session_data& sd, const block_list* src) {
	// Sem agressor (comando, script) ou por conta própria, a morte é de verdade.
	if (src == nullptr || src->id == sd.id || mapdata_flag_vs2(map_getmapdata(sd.m)))
		return false;
	const int32 minutes = value_for(sd, CHANCE);
	const t_tick now = gettick();
	const auto last = g_saved_at.find(sd.status.char_id);
	if (minutes <= 0 || (last != g_saved_at.end() && DIFF_TICK(now, last->second) < static_cast<t_tick>(minutes) * 60000))
		return false;
	g_saved_at[sd.status.char_id] = now;
	// Como o anjo do Super Novice, logo abaixo no pc_dead.
	pc_setrestartvalue(&sd, 1);
	status_percent_heal(&sd, SAVE_HP, 0);
	clif_resurrection(sd);
	pc_setinvincibletimer(sd);
	if (sd.fd > 0)
		clif_displaymessage(sd.fd, ("@@event legado chance " + std::to_string(minutes)).c_str());
	return true;
}

}  // namespace midgard
