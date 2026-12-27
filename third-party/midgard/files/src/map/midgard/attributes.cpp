// Midgard -- janela Atributos (#104). Ver attributes.hpp.

#include "attributes.hpp"

#include <map>
#include <sstream>
#include <string>
#include <string_view>
#include <tuple>
#include <unordered_set>
#include <vector>

#include "../battle.hpp"
#include "../clif.hpp"
#include "../itemdb.hpp"
#include "../map.hpp"
#include "../pc.hpp"
#include "../population_engine.hpp"
#include "../status.hpp"
#include "attributes_edit.hpp"
#include "efeitos.hpp"
#include "observatory.hpp"

#ifdef RENEWAL_ASPD
int32 status_base_amotion_pc(map_session_data* sd, struct status_data* status);  // status.cpp; o status.hpp pode nao declarar
#endif

namespace midgard {

namespace {

bool g_quiet = false;  ///< comparando presets: os recálculos do meio não são mudança de verdade
std::unordered_set<uint32> g_armed;  ///< personagens cuja janela espera o aviso de mudança

using Key = std::tuple<std::string_view, int32, int32>;  ///< nome, sub, filtro/nível (só onde ele separa bônus diferentes)
using Sums = std::map<Key, int64>;
using Source = std::tuple<int32, std::string, int32, uint32>;  ///< tipo (e_trace), nome, índice na mochila, id

struct Rows {
	std::string out;
	Sums* sums = nullptr;  ///< rastreando a origem: soma aqui em vez de escrever a resposta
	void add(const char* name, int32 sub, int64 value, int32 extra = 0, bool apart = false) {
		if (value == 0)
			return;
		if (sums != nullptr) {
			(*sums)[{ name, sub, apart ? extra : 0 }] += value;
			return;
		}
		out += (out.empty() ? "[\"" : ",[\"") + std::string(name) + "\"," + std::to_string(sub) + "," + std::to_string(value)
			+ (extra != 0 ? "," + std::to_string(extra) : "") + "]";
	}
	void one(const char* name, int64 value) { add(name, -1, value); }
	template <typename T, size_t N> void list(const char* name, const T (&values)[N], int32 div = 1) {
		for (size_t i = 0; i < N; ++i)
			add(name, static_cast<int32>(i), values[i] / div);
	}
	void items(const char* name, const std::vector<s_item_bonus>& values) {
		for (const s_item_bonus& it : values)
			add(name, it.id, it.val);
	}
	/// sub = intervalo em ms.
	void timed(const char* name, const std::vector<s_regen>& values) {
		for (const s_regen& it : values)
			add(name, it.rate, it.value);
	}
	void autospells(const char* name, const std::vector<s_autospell>& values) {
		for (const s_autospell& it : values)
			add(name, it.id, it.rate, it.lv, true);
	}
};

/// Dano físico contra o alvo: arma direita, mais a munição (arma de longe) ou a arma esquerda, como em battle_calc_cardfix.
template <typename T, size_t N> void against(Rows& r, const char* name, const T (&right)[N], const T (&left)[N], const T (&arrow)[N], bool ranged) {
	for (size_t i = 0; i < N; ++i)
		r.add(name, static_cast<int32>(i), right[i] + (ranged ? arrow[i] : battle_config.left_cardfix_to_right ? left[i] : 0));
}

/// Rastro de um recálculo: tudo que mudou desde a última troca de origem pertence à origem anterior.
struct {
	map_session_data* sd = nullptr;
	bool done = false;
	Source source;
	Sums last;
	std::map<Key, std::map<Source, int64>> from;
} g_trace;

/// st: battle_status para a janela; base_status durante o recálculo.
void collect(map_session_data& sd, const status_data& st, Rows& r) {
	const auto& b = sd.bonus;
	const auto& x = sd.indexed_bonus;
	const weapon_data &rw = sd.right_weapon, &lw = sd.left_weapon;
	const bool ranged = sd.status.weapon == W_BOW || sd.status.weapon == W_MUSICAL || sd.status.weapon == W_WHIP || (sd.status.weapon >= W_REVOLVER && sd.status.weapon <= W_GRENADE);

	// Ataque
	r.one("atkrate", b.atk_rate);
	r.one("watkrate", b.weapon_atk_rate);
	r.one("short", b.short_attack_atk_rate);
	r.one("long", b.long_attack_atk_rate);
	r.one("critatk", b.crit_atk_rate);
	r.one("noncrit", b.non_crit_atk_rate);
	r.one("critlong", b.critical_rangeatk / 10);
	r.one("skillratio", b.skill_ratio);
	r.one("double", b.double_rate + (r.sums ? b.double_add_rate : 0));  // os "add" só entram no total no fim do recálculo
	r.one("perfecthit", b.perfect_hit + (r.sums ? b.perfect_hit_add : 0));
	r.one("splash", b.splash_range + (r.sums ? b.splash_add_range : 0));
	r.one("range", st.rhw.range);
	r.one("nosize", sd.special_state.no_sizefix);
	r.one("breakweapon", b.break_weapon_rate / 100);
	r.one("breakarmor", b.break_armor_rate / 100);
	against(r, "race", rw.addrace, lw.addrace, x.arrow_addrace, ranged);
	against(r, "class", rw.addclass, lw.addclass, x.arrow_addclass, ranged);
	against(r, "ele", rw.addele, lw.addele, x.arrow_addele, ranged);
	against(r, "size", rw.addsize, lw.addsize, x.arrow_addsize, ranged);
	for (const s_addele2& it : rw.addele2)
		r.add("eleif", it.ele, it.rate, it.flag, true);
	r.items("mob", rw.add_dmg);
	r.list("critrace", x.critaddrace, 10);
	r.list("idefrace", x.ignore_def_by_race);
	r.list("idefclass", x.ignore_def_by_class);
	r.list("iresrace", x.ignore_res_by_race);
	if (sd.weapontype1 < MAX_WEAPON_TYPE) {
		r.one("weaponatk", x.weapon_atk[sd.weapontype1]);
		r.one("weapondmg", x.weapon_damage_rate[sd.weapontype1]);
	}
	// Ignorar toda a DEF ou bater mais em DEF alta (cartas como Thanatos): máscara de bits por alvo.
	r.one("fulldefrace", rw.ignore_def_race);
	r.one("fulldefclass", rw.ignore_def_class);
	r.one("fulldefele", rw.ignore_def_ele);
	r.one("ratiorace", rw.def_ratio_atk_race);
	r.one("ratioclass", rw.def_ratio_atk_class);
	r.one("ratioele", rw.def_ratio_atk_ele);

	// Magia
	r.one("matkrate", sd.matk_rate - 100);
	r.one("wmatkrate", b.weapon_matk_rate);
	r.one("matkhidden", b.ematk_hidden);
	r.list("mrace", x.magic_addrace);
	r.list("mclass", x.magic_addclass);
	for (int32 i = 0; i < ELE_MAX; ++i)
		r.add("mele", i, x.magic_addele[i] + x.magic_addele_script[i]);
	r.list("msize", x.magic_addsize);
	r.list("matkele", x.magic_atk_ele);
	r.items("mmob", sd.add_mdmg);
	r.list("imdefrace", x.ignore_mdef_by_race);
	r.list("imdefclass", x.ignore_mdef_by_class);
	r.list("imresrace", x.ignore_mres_by_race);
	r.one("fullmdefrace", b.ignore_mdef_race);
	r.one("fullmdefclass", b.ignore_mdef_class);
	r.one("fullmdefele", b.ignore_mdef_ele);
	r.one("varcast", b.varcastrate);
	r.one("fixcast", b.fixcastrate);
	r.one("varcastms", b.add_varcast);
	r.one("fixcastms", b.add_fixcast);
	r.one("delay", b.delayrate);
	r.one("spuse", sd.dsprate - 100);
	r.one("nocancel", sd.special_state.no_castcancel | sd.special_state.no_castcancel2);
	r.one("nogem", sd.special_state.no_gemstone);

	// Defesa
	r.one("neardef", b.near_attack_def_rate);
	r.one("longdef", b.long_attack_def_rate);
	r.one("magicdef", b.magic_def_rate);
	r.one("miscdef", b.misc_def_rate);
	r.one("critdef", b.crit_def_rate);
	r.one("noncritdef", b.non_crit_def_rate);
	r.one("critavoid", b.critical_def);
	r.one("noweapon", sd.special_state.no_weapon_damage);
	r.one("nomagic", sd.special_state.no_magic_damage);
	r.one("nomisc", sd.special_state.no_misc_damage);
	r.list("subrace", x.subrace);
	for (const s_addrace2& it : sd.subrace3)
		r.add("subraceif", it.race, it.rate, it.flag, true);
	r.list("subclass", x.subclass);
	r.list("wsubclass", x.weapon_subclass);
	for (int32 i = 0; i < ELE_MAX; ++i)
		r.add("subele", i, x.subele[i] + x.subele_script[i]);
	for (const s_addele2& it : sd.subele2)
		r.add("subeleif", it.ele, it.rate, it.flag, true);
	r.list("subsize", x.subsize);
	r.list("wsubsize", x.weapon_subsize);
	r.list("msubsize", x.magic_subsize);
	r.list("subdefele", x.subdefele);
	r.list("msubdefele", x.magic_subdefele);
	r.items("defmob", sd.add_def);
	r.items("mdefmob", sd.add_mdef);
	for (const s_item_bonus& it : sd.reseff)
		r.add("reseff", it.id, it.val);
	r.one("reflectshort", b.short_weapon_damage_return);
	r.one("reflectlong", b.long_weapon_damage_return);
	r.one("reflectmagic", b.magic_damage_return);
	r.one("reflectres", b.reduce_damage_return);
	r.one("noknock", sd.special_state.no_knockback);
	r.one("nowalkdelay", sd.special_state.no_walk_delay);
	r.one("unbreakable", b.unbreakable_equip);
	r.one("unstrip", b.unstripable_equip);

	// Vida e utilidade
	r.one("hpflat", b.hp);
	r.one("spflat", b.sp);
	r.one("hprate", sd.hprate - 100);
	r.one("sprate", sd.sprate - 100);
	r.one("hprecov", sd.hprecov_rate - 100);
	r.one("sprecov", sd.sprecov_rate - 100);
	r.one("hpdrain", rw.hp_drain_rate.rate);  // chance em décimos de %; o quanto rouba vai separado, para ter a própria origem
	r.one("spdrain", rw.sp_drain_rate.rate);
	r.one("hpdrainper", rw.hp_drain_rate.per);
	r.one("spdrainper", rw.sp_drain_rate.per);
	r.timed("hploss", sd.hp_loss);
	r.timed("sploss", sd.sp_loss);
	r.timed("hptick", sd.hp_regen);
	r.timed("sptick", sd.sp_regen);
	r.timed("hptickper", sd.percent_hp_regen);
	r.timed("sptickper", sd.percent_sp_regen);
	r.list("hphit", rw.hp_drain_class);
	r.list("sphit", rw.sp_drain_class);
	r.one("hpkill", b.hp_gain_value);
	r.one("spkill", b.sp_gain_value);
	r.one("hpkilllong", b.long_hp_gain_value);
	r.one("spkilllong", b.long_sp_gain_value);
	r.one("hpkillmagic", b.magic_hp_gain_value);
	r.one("spkillmagic", b.magic_sp_gain_value);
	r.one("heal", b.add_heal_rate);
	r.one("healed", b.add_heal2_rate);
	r.one("itemheal", b.itemhealrate2);
	r.one("itemsp", b.itemsphealrate2);
	r.one("aspdrate", sd.base_status.aspd_rate2);
	r.one("aspdflat", -b.aspd_add / 10);
	r.one("speed", -(b.speed_rate + b.speed_add_rate));
	const s_efeitos& fx = efeitos_de(sd);   // efeitos próprios de item (#1401)
	r.one("fxandar", fx.andar);
	r.one("fxabate", fx.abate);
	r.one("fxcaixas", fx.caixas);
	r.one("fxmvp", fx.mvp);
	r.one("fxcarta", fx.carta);
	r.one("fxexecuta", fx.executa);
	r.one("fxdust", fx.dust);
	r.one("fxpoupa", fx.poupa);
	r.one("fxrecicla", fx.recicla);
	r.add("fxfatal", -1, fx.fatal, fx.fatal_hp);
	r.one("weight", sd.add_max_weight / 10);
	r.one("steal", b.add_steal_rate);
	r.add("zeny", -1, b.get_zeny_rate, b.get_zeny_num);
	r.list("exprace", x.expaddrace);
	r.list("expclass", x.expaddclass);
	r.list("droprace", x.dropaddrace);
	r.list("dropclass", x.dropaddclass);

	// Por habilidade
	r.items("sk", sd.skillatk);
	r.items("sksub", sd.subskill);
	r.items("skheal", sd.skillheal);
	r.items("skhealed", sd.skillheal2);
	r.items("skcool", sd.skillcooldown);
	r.items("skdelay", sd.skilldelay);
	r.items("skvar", sd.skillcastrate);
	r.items("skfix", sd.skillfixcastrate);
	r.items("skvarms", sd.skillvarcast);
	r.items("skfixms", sd.skillfixcast);
	r.items("sksp", sd.skillusesp);
	r.items("sksprate", sd.skillusesprate);
	r.items("skblow", sd.skillblown);
	r.autospells("auto", sd.autospell);
	r.autospells("autohit", sd.autospell2);
	r.autospells("autoskill", sd.autospell3);
	for (const s_addeffect& it : sd.addeff)
		r.add("eff", it.sc, it.rate + (ranged ? it.arrow_rate : 0), it.flag, true);
	for (const s_addeffect& it : sd.addeff_atked)
		r.add("effhit", it.sc, it.rate, it.flag, true);

	if (r.sums == nullptr)
		return;
	// Valores que a janela já recebe por pacote: aqui só para saber de onde vêm.
	static constexpr const char* PARAMS[PARAM_MAX] = { "str", "agi", "vit", "int", "dex", "luk", "pow", "sta", "wis", "spl", "con", "crt" };
	for (int32 i = 0; i < PARAM_MAX; ++i)
		r.one(PARAMS[i], x.param_bonus[i] + x.param_equip[i]);
	r.one("atak", b.eatk + st.rhw.atk + st.rhw.atk2 + st.lhw.atk + st.lhw.atk2);
	r.one("matak", b.ematk + st.rhw.matk + st.lhw.matk);
	r.one("def", st.def);
	r.one("mdef", st.mdef);
	r.one("hit", st.hit);
	r.one("flee", st.flee);
	r.one("flee2", st.flee2 / 10);
	r.one("critical", st.cri / 10);
	r.one("patk", st.patk);
	r.one("smatk", st.smatk);
	r.one("res", st.res);
	r.one("mres", st.mres);
	r.one("hplus", st.hplus);
	r.one("crate", st.crate);
}

std::string values_json(map_session_data& sd) {
	const status_data& st = sd.battle_status;
	const weapon_data& rw = sd.right_weapon;
	Rows r;
	collect(sd, st, r);

	const int32 fastest = pc_maxaspd(&sd) / AMOTION_DIVIDER_PC;  // pc_maxaspd vem na unidade do adelay
	const int32 aspd_cap = (AMOTION_ZERO_ASPD - fastest) / AMOTION_INTERVAL;
#ifdef RENEWAL_ASPD
	const int32 aspd_base = status_base_amotion_pc(&sd, &sd.battle_status);  // classe, arma, AGI e DEX, antes dos bônus
#else
	const int32 aspd_base = 0;
#endif
	std::ostringstream out;
	out << "{\"cap\":[";
	for (int32 i = 0; i < PARAM_MAX; ++i)
		out << (i ? "," : "") << pc_maxparameter(&sd, static_cast<e_params>(i));
	out << "],\"aspd\":[" << aspd_cap << "," << aspd_base << "],\"aspdmax\":" << (st.amotion <= fastest ? 1 : 0) << ",\"cast\":[" << status_cast_dex(&sd) * 2 + status_get_int(&sd) << ',' << battle_config.vcast_stat_scale << "],\"hp\":" << st.max_hp << ",\"sp\":" << st.max_sp
		<< ",\"el\":[" << static_cast<int32>(st.rhw.ele) << ',' << static_cast<int32>(st.def_ele) << ',' << static_cast<int32>(st.ele_lv)
		<< "],\"size\":[" << rw.atkmods[SZ_SMALL] << ',' << rw.atkmods[SZ_MEDIUM] << ',' << rw.atkmods[SZ_BIG] << "],\"rescap\":" << battle_config.max_res_mres_ignored << ",\"rows\":[" << r.out << "]}";
	return out.str();
}

/// Os números que a janela recebe por pacote, com os mesmos nomes (WinStats.update).
std::string packets_json(map_session_data& sd) {
	const status_data& st = sd.battle_status;
	const std::pair<const char*, int64> list[] = {
		{ "atak", pc_leftside_atk(&sd) }, { "atak2", pc_rightside_atk(&sd) }, { "matak", pc_leftside_matk(&sd) }, { "matak2", pc_rightside_matk(&sd) },
		{ "def", pc_leftside_def(&sd) }, { "def2", pc_rightside_def(&sd) }, { "mdef", pc_leftside_mdef(&sd) }, { "mdef2", pc_rightside_mdef(&sd) },
		{ "hit", st.hit }, { "flee", st.flee }, { "flee2", st.flee2 / 10 }, { "critical", st.cri / 10 }, { "aspd", (AMOTION_ZERO_ASPD - st.amotion) / AMOTION_INTERVAL },
		{ "patk", st.patk }, { "smatk", st.smatk }, { "res", st.res }, { "mres", st.mres }, { "hplus", st.hplus }, { "crate", st.crate },
	};
	std::string out;
	for (const auto& [name, value] : list)
		out += (out.empty() ? "\"" : ",\"") + std::string(name) + "\":" + std::to_string(value);
	return "{" + out + "}";
}

void trace_close() {
	Sums now;
	Rows r;
	r.sums = &now;
	collect(*g_trace.sd, g_trace.sd->base_status, r);
	for (const auto& [key, value] : now) {
		const auto old = g_trace.last.find(key);
		if (const int64 diff = value - (old != g_trace.last.end() ? old->second : 0); diff != 0)
			g_trace.from[key][g_trace.source] += diff;
	}
	for (const auto& [key, value] : g_trace.last)
		if (now.find(key) == now.end())
			g_trace.from[key][g_trace.source] -= value;
	g_trace.last = std::move(now);
}

/// Recalcula o personagem anotando a origem. Falso = o servidor adiou o recálculo (dano a caminho).
bool trace(map_session_data& sd) {
	g_trace = {};
	g_trace.sd = &sd;
	status_calc_pc(&sd, SCO_NONE);
	g_trace.sd = nullptr;
	return g_trace.done;
}

std::string from(map_session_data& sd, std::istringstream& in) {
	std::string name, subs;
	int32 extra = 0;
	in >> name >> subs >> extra;
	if (in.fail() || name.size() > 20 || subs.size() > 20)
		return "err|Pedido inválido.";
	if (!sd.state.active || sd.prev == nullptr || !trace(sd))
		return "wait|";
	std::map<Source, int64> total;
	std::istringstream list(subs);
	for (std::string sub; std::getline(list, sub, ',');)
		if (const auto it = g_trace.from.find({ name, std::atoi(sub.c_str()), extra }); it != g_trace.from.end())
			for (const auto& [source, value] : it->second)
				total[source] += value;
	std::string out;
	for (const auto& [source, value] : total) {
		const auto& [kind, text, index, id] = source;
		if (value == 0)
			continue;
		std::string ids = std::to_string(id);
		if (kind == TRACE_COMBO)
			if (const std::shared_ptr<s_item_combo> combo = itemdb_combo.find(id); combo != nullptr) {
				ids.clear();
				for (const t_itemid nameid : combo->nameid)
					ids += (ids.empty() ? "" : ",") + std::to_string(nameid);
			}
		const bool worn = index >= 0 && index < MAX_INVENTORY;
		out += (out.empty() ? "[" : ",[") + std::to_string(kind) + ",\"" + text + "\"," + std::to_string(worn ? index + 2 : 0) + ","
			+ std::to_string(worn ? sd.inventory.u.items_inventory[index].nameid : 0) + ",[" + ids + "]," + std::to_string(value) + "]";
	}
	g_trace = {};
	return "ok|[" + out + "]";
}

}  // namespace

std::string attributes_snapshot(map_session_data& sd) { return "{\"v\":" + packets_json(sd) + ",\"data\":" + values_json(sd) + "}"; }
void attributes_quiet(bool on) { g_quiet = on; }

void trace_begin(map_session_data& sd) {
	efeitos_zerar(sd);   // antes da primeira peça: os efeitos próprios são refeitos junto com os bônus (#1401)
	if (g_trace.sd != &sd)
		return;
	g_trace.done = false;
	g_trace.from.clear();
	g_trace.last.clear();
	g_trace.source = { TRACE_NONE, "", -1, 0 };
	trace_close();  // ponto de partida: não é bônus de ninguém
	g_trace.from.clear();
}

void trace_source(map_session_data& sd, e_trace kind, int32 index, uint32 id, const char* name) {
	if (g_trace.sd != &sd || g_trace.done)
		return;
	trace_close();
	g_trace.source = { kind, name, index, id };
}

void trace_end(map_session_data& sd) {
	if (g_trace.sd != &sd || g_trace.done)
		return;
	trace_close();
	g_trace.done = true;
}

void attributes_changed(map_session_data& sd) {
	if (g_trace.sd == &sd || g_quiet)  // recálculo pedido pela própria janela
		return;
	if (!g_armed.empty() && sd.state.active && sd.fd > 0 && g_armed.erase(sd.status.char_id) > 0)
		clif_displaymessage(sd.fd, "@@event atributos changed");
}

int32 attributes_ui(const int32 fd, map_session_data* sd, const char* message) {
	if (sd == nullptr || message == nullptr)
		return -1;
	std::istringstream in(message);
	std::string req, verb;
	in >> req >> verb;
	if (in.fail() || req.size() > 15 || req.find_first_not_of("0123456789") != std::string::npos)
		return -1;
	if (population_engine_is_population_pc(sd->id)) {
		ui_reply(fd, req.c_str(), "err|Pedido desconhecido.");
		return 0;
	}
	if (verb != "get" && verb != "from") {
		const std::string out = attributes_edit(*sd, verb, in);
		ui_reply(fd, req.c_str(), out.empty() ? "err|Pedido desconhecido." : out);
		return 0;
	}
	if (verb == "from") {
		ui_reply(fd, req.c_str(), from(*sd, in));
		return 0;
	}
	ui_reply(fd, req.c_str(), "ok|" + values_json(*sd));
	g_armed.insert(sd->status.char_id);
	return 0;
}

}  // namespace midgard
