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
#include "../mob.hpp"
#include "../pc.hpp"
#include "../population_engine.hpp"
#include "../status.hpp"
#include "attributes.hpp"
#include "compendium.hpp"
#include "efeitos.hpp"
#include "legacy.hpp"
#include "midgard.hpp"

namespace midgard {

namespace {

constexpr const char* MODULE = "legacy";
constexpr int32 ADMIN = 99, RANKS = 5;

/// Efeitos, agrupados por caminho (ordem do PATHS em legacy.cpp) e, dentro do caminho, na ordem em que a janela mostra.
/// Um caminho pode ter vários efeitos (DEC-33). O índice só vale para o protocolo; o que fica gravado é a chave de cada efeito.
enum e_power : int32 {
	PIERCE, RESIST, CAST, MATK, SP_REGEN, SP_COST, FIX_CAST, OVERCHARGE, UNBREAKABLE, SMITH, DISCOUNT, UNSTRIPABLE, ALCHEMY, HP_TICK, HEAL_IN, BOSS_GUARD, ENDURE,
	NO_KNOCKBACK, PERFECT_HIT, LONG_ATK, CRIT_ATK, DELAY, DOUBLE, ZENY, SPEED, SP_KILL, DODGE, PATK, CHANCE, POTION, POWERS
};
constexpr struct {
	const char* key;  ///< pw<key>_<rank> e pwon_<key> no midgard_config
	int32 path, value[RANKS], low, high;
} DEFAULTS[POWERS] = {
	{ "0", 0, { 3, 6, 9, 12, 15 }, 0, 50 },          // Dragon Knight: ignora % da DEF e MDEF
	{ "1", 1, { 4, 8, 12, 16, 20 }, 0, 100 },        // Imperial Guard: % de resistência a estados
	{ "am_cast", 2, { 2, 4, 6, 8, 10 }, 0, 50 },     // Arch Mage: % de conjuração variável a menos
	{ "am_matk", 2, { 1, 2, 3, 4, 5 }, 0, 50 },      // Arch Mage: % de MATK (multiplica com o S.MATK do Night Watch)
	{ "2b", 2, { 10, 20, 30, 40, 50 }, 0, 1000 },    // Arch Mage: % de SP natural (chave nova: o "2" antigo valia o dobro)
	{ "3", 3, { 2, 4, 6, 8, 10 }, 0, 50 },           // Elemental Master: % de SP a menos por skill
	{ "em_fixcast", 3, { 3, 6, 9, 12, 15 }, 0, 50 }, // Elemental Master: % de conjuração fixa a menos (como nos itens, vale o maior)
	{ "4", 4, { 2, 4, 6, 8, 10 }, 0, 10 },           // Meister: nível de Overcharge
	{ "me_unbreak", 4, { 0, 0, 1, 1, 1 }, 0, 1 },    // Meister: equipamento inquebrável (1 = ligado neste rank)
	{ "me_forge", 4, { 0, 0, 0, 1, 1 }, 0, 1 },     // Meister: a conta inteira usa o Ferreiro longe do NPC (1 = ligado neste rank, DEC-112)
	{ "5", 5, { 2, 4, 6, 8, 10 }, 0, 10 },           // Biolo: nível de Discount
	{ "bi_unstrip", 5, { 0, 0, 1, 1, 1 }, 0, 1 },    // Biolo: imune a strip (1 = ligado neste rank)
	{ "bi_alchemy", 5, { 0, 0, 1, 1, 1 }, 0, 1 },    // Biolo: a janela de Alquimia inteira para toda a conta (1 = ligado neste rank)
	{ "6", 6, { 10, 8, 6, 5, 4 }, 1, 600 },          // Cardinal: segundos entre curas de 1% do HP
	{ "iq_heal", 7, { 3, 6, 9, 12, 15 }, 0, 100 },   // Inquisitor: % de cura recebida
	{ "iq_boss", 7, { 2, 4, 6, 8, 10 }, 0, 50 },     // Inquisitor: % de dano de chefes e MVPs a menos
	{ "iq_endure", 7, { 0, 1, 1, 1, 1 }, 0, 1 },     // Inquisitor: sem pancada ao apanhar (Endure permanente)
	{ "iq_knock", 7, { 0, 0, 1, 1, 1 }, 0, 1 },      // Inquisitor: não é empurrado
	{ "wh_hit", 8, { 2, 4, 6, 8, 10 }, 0, 50 },      // Windhawk: % de acerto garantido
	{ "wh_long", 8, { 2, 3, 5, 7, 10 }, 0, 100 },    // Windhawk: % de dano à distância
	{ "wh_crit", 8, { 3, 6, 9, 12, 15 }, 0, 100 },   // Windhawk: % de dano crítico
	{ "9", 9, { 3, 6, 9, 12, 15 }, 0, 50 },          // Troubadour / Trouvere: % de pós-conjuração a menos
	{ "10", 10, { 5, 10, 15, 20, 25 }, 0, 100 },     // Shadow Cross: % de ataque duplo
	{ "11", 11, { 5, 10, 15, 20, 25 }, 0, 100 },     // Abyss Chaser: % de chance de zeny extra
	{ "12", 12, { 3, 6, 9, 12, 15 }, 0, 50 },        // Sky Emperor: % de velocidade
	{ "13", 13, { 5, 10, 15, 20, 30 }, 0, 1000 },    // Soul Ascetic: SP por abate
	{ "14", 14, { 3, 6, 9, 12, 15 }, 0, 50 },        // Shinkiro / Shiranui: esquiva perfeita
	{ "15", 15, { 2, 3, 4, 6, 8 }, 0, 50 },          // Night Watch: P.ATK e S.MATK
	{ "16", 16, { 30, 25, 20, 15, 10 }, 1, 1440 },   // Hyper Novice: minutos entre salvamentos
	{ "17", 17, { 4, 8, 12, 16, 20 }, 0, 200 },      // Spirit Handler: % de cura de consumíveis
};
constexpr bool grouped() {
	for (int32 i = 1; i < POWERS; ++i)
		if (DEFAULTS[i].path < DEFAULTS[i - 1].path || DEFAULTS[i].path > DEFAULTS[i - 1].path + 1)
			return false;
	return DEFAULTS[0].path == 0 && DEFAULTS[POWERS - 1].path == BOARD_PATHS - 1;
}
static_assert(grouped(), "todo caminho tem ao menos um efeito, em ordem");
constexpr int32 ZENY_MAX = 5000, SAVE_HP = 50;

struct s_power {
	std::array<int32, RANKS> value;
	bool on;
};
std::array<s_power, POWERS> g_powers;
uint32 g_config_seen = UINT32_MAX;
std::map<uint32, t_tick> g_saved_at;  ///< char_id -> última Segunda chance

std::string key_of(int32 power, int32 rank) {
	return std::string("pw") + DEFAULTS[power].key + "_" + std::to_string(rank + 1);
}
/// O único efeito que vale por nível, não por rank (#1196). As chaves pwbi_alchemy_* só servem a quem nunca gravou o nível.
int32 alchemy_level() {
	int32 fallback = MAX_LEVEL + 1;
	for (int32 r = RANKS - 1; r >= 0; --r)
		if (config_int(MODULE, key_of(ALCHEMY, r).c_str(), DEFAULTS[ALCHEMY].value[r]) != 0)
			fallback = legacy_rank_level(r);
	return static_cast<int32>(std::clamp<int64>(config_int("alquimia", "nivel", fallback), 1, MAX_LEVEL + 1));
}
int32 alchemy_far_level() {
	return static_cast<int32>(std::clamp<int64>(config_int("alquimia", "longe", 260), 1, MAX_LEVEL));
}
const std::array<s_power, POWERS>& powers() {
	if (g_config_seen != config_version()) {
		g_config_seen = config_version();
		for (int32 i = 0; i < POWERS; ++i) {
			const auto& d = DEFAULTS[i];
			for (int32 r = 0; r < RANKS; ++r)
				g_powers[i].value[r] = static_cast<int32>(std::clamp<int64>(config_int(MODULE, key_of(i, r).c_str(), d.value[r]), d.low, d.high));
			g_powers[i].on = config_int(MODULE, (std::string("pwon_") + d.key).c_str(), 1) != 0;
		}
		for (int32 r = 0; r < RANKS; ++r) {   // o Legado mostra os ranks que já passam do nível; 2 = também sem o NPC por perto (DEC-106)
			const int32 lv = legacy_rank_level(r);
			g_powers[ALCHEMY].value[r] = lv < alchemy_level() ? 0 : lv >= alchemy_far_level() ? 2 : 1;
		}
	}
	return g_powers;
}
/// Valor do poder neste rank; 0 = sem rank ou desligado.
int32 value_of(int32 power, const board_ranks& ranks) {
	const s_power& p = powers()[power];
	const int32 rank = ranks[DEFAULTS[power].path];
	return p.on && rank > 0 ? p.value[rank - 1] : 0;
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
/// Caminho de cada efeito, na ordem do protocolo.
std::string paths() {
	std::vector<int32> out;
	for (const auto& d : DEFAULTS)
		out.push_back(d.path);
	return numbers(out);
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
	return "ok|{\"now\":[" + now + "],\"def\":[" + def + "],\"on\":[" + on + "],\"low\":[" + low + "],\"high\":[" + high + "],\"path\":" + paths() + "}";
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
	if (v[0] == ALCHEMY) {   // o rank escolhido no Legado vira o nível dele; "Nunca" desliga
		const auto first = std::find(v.begin() + 2, v.end(), 1);
		if (first == v.end())
			v[1] = 0;
		else if (!std::equal(v.begin() + 2, v.end(), before.value.begin()))
			ok = set_config_int("alquimia", "nivel", legacy_rank_level(static_cast<int32>(first - v.begin()) - 2), by.c_str());
	} else {
		for (int32 r = 0; r < RANKS; ++r)
			if (before.value[r] != v[2 + r])
				ok = set_config_int(MODULE, key_of(v[0], r).c_str(), v[2 + r], by.c_str()) && ok;
	}
	if (before.on != (v[1] != 0))
		ok = set_config_int(MODULE, (std::string("pwon_") + d.key).c_str(), v[1] != 0 ? 1 : 0, by.c_str()) && ok;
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
			case CAST:     pc_bonus(&sd, SP_VARCASTRATE, -v); break;
			case MATK:     pc_bonus(&sd, SP_MATK_RATE, v); break;
			case SP_REGEN: pc_bonus(&sd, SP_SP_RECOV_RATE, v); break;
			case SP_COST:  pc_bonus(&sd, SP_SPRATE, -v); break;
			case FIX_CAST: pc_bonus(&sd, SP_FIXCASTRATE, -v); break;  // o rAthena guarda só a maior redução
			case UNBREAKABLE:
				for (const int32 type : { SP_UNBREAKABLE_WEAPON, SP_UNBREAKABLE_ARMOR, SP_UNBREAKABLE_HELM, SP_UNBREAKABLE_SHIELD, SP_UNBREAKABLE_GARMENT, SP_UNBREAKABLE_SHOES })
					pc_bonus(&sd, type, 1);
				break;
			case UNSTRIPABLE: pc_bonus(&sd, SP_UNSTRIPABLE, 1); break;
			case HP_TICK:  pc_bonus2(&sd, SP_REGEN_PERCENT_HP, 1, v * 1000); break;
			case HEAL_IN:  pc_bonus(&sd, SP_ADD_HEAL2_RATE, v); break;
			case BOSS_GUARD: pc_bonus2(&sd, SP_SUBCLASS, CLASS_BOSS, v); break;
			case ENDURE:   pc_bonus(&sd, SP_NO_WALK_DELAY, 1); break;
			case NO_KNOCKBACK: pc_bonus(&sd, SP_NO_KNOCKBACK, 1); break;
			case PERFECT_HIT: pc_bonus(&sd, SP_PERFECT_HIT_ADD_RATE, v); break;  // soma; o _RATE fica só com o maior
			case LONG_ATK: pc_bonus(&sd, SP_LONG_ATK_RATE, v); break;
			case CRIT_ATK: pc_bonus(&sd, SP_CRIT_ATK_RATE, v); break;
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
			default:       break;  // Overcharge, Discount, Alquimia, Ferreiro, velocidade e Segunda chance têm gancho próprio
		}
	}
}

std::string power_json() {
	std::string now, on;
	for (const s_power& p : powers()) {
		now += (now.empty() ? "" : ",") + numbers(p.value);
		on += (on.empty() ? "" : ",") + std::string(p.on ? "1" : "0");
	}
	return "\"power\":[" + now + "],\"pon\":[" + on + "],\"ppath\":" + paths();
}

std::string power_ui(map_session_data* sd, const std::string& verb, const std::string& arg) {
	if (pc_get_group_level(sd) < ADMIN)
		return "err|Só para administradores.";
	return verb == "pcfg" ? settings() : change(sd, arg);
}

int32 power_skill(const map_session_data* sd, uint16 skill_id) {
	return sd == nullptr ? 0 : value_for(*sd, skill_id == MC_DISCOUNT ? DISCOUNT : OVERCHARGE);
}

bool power_alchemy(const map_session_data& sd) {
	return powers()[ALCHEMY].on && legacy_level(sd, DEFAULTS[ALCHEMY].path) >= alchemy_level();
}

bool power_alchemy_far(const map_session_data& sd) {
	return power_alchemy(sd) && legacy_level(sd, DEFAULTS[ALCHEMY].path) >= alchemy_far_level();
}

bool power_smith_far(const map_session_data& sd) {
	return value_for(sd, SMITH) != 0;
}

int32 power_smith_level() {
	const s_power& p = powers()[SMITH];
	for (int32 r = 0; p.on && r < RANKS; ++r)
		if (p.value[r] != 0)
			return legacy_rank_level(r);
	return 0;
}

int32 power_alchemy_level() {
	return alchemy_level();
}

int32 power_speed(const map_session_data& sd) {
	return value_for(sd, SPEED) + efeitos_de(sd).andar;   // comida de movimento (#1401)
}

bool power_second_chance(map_session_data& sd, const block_list* src) {
	// Sem agressor (comando, script) ou por conta própria, a morte é de verdade.
	if (src == nullptr || src->id == sd.id || mapdata_flag_vs2(map_getmapdata(sd.m)))
		return false;
	if (efeito_fatal(sd))   // o da comida primeiro: volta antes (#1401)
		return true;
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
