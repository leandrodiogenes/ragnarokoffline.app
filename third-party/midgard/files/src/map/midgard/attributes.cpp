// Midgard -- janela Atributos (#104). Ver attributes.hpp.

#include "attributes.hpp"

#include <sstream>
#include <string>
#include <unordered_set>
#include <vector>

#include "../battle.hpp"
#include "../clif.hpp"
#include "../map.hpp"
#include "../pc.hpp"
#include "../population_engine.hpp"
#include "../status.hpp"
#include "observatory.hpp"

namespace midgard {

namespace {

std::unordered_set<uint32> g_armed;  ///< personagens cuja janela espera o aviso de mudança

struct Rows {
	std::string out;
	void add(const char* name, int32 sub, int64 value, int32 extra = 0) {
		if (value == 0)
			return;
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
	void autospells(const char* name, const std::vector<s_autospell>& values) {
		for (const s_autospell& it : values)
			add(name, it.id, it.rate, it.lv);
	}
};

/// Dano físico contra o alvo: arma direita, mais a munição (arma de longe) ou a arma esquerda, como em battle_calc_cardfix.
template <typename T, size_t N> void against(Rows& r, const char* name, const T (&right)[N], const T (&left)[N], const T (&arrow)[N], bool ranged) {
	for (size_t i = 0; i < N; ++i)
		r.add(name, static_cast<int32>(i), right[i] + (ranged ? arrow[i] : battle_config.left_cardfix_to_right ? left[i] : 0));
}

std::string get(map_session_data& sd) {
	const auto& b = sd.bonus;
	const auto& x = sd.indexed_bonus;
	const status_data& st = sd.battle_status;
	const weapon_data &rw = sd.right_weapon, &lw = sd.left_weapon;
	const bool ranged = sd.status.weapon == W_BOW || sd.status.weapon == W_MUSICAL || sd.status.weapon == W_WHIP || (sd.status.weapon >= W_REVOLVER && sd.status.weapon <= W_GRENADE);
	Rows r;

	// Ataque
	r.one("atkrate", b.atk_rate);
	r.one("watkrate", b.weapon_atk_rate);
	r.one("short", b.short_attack_atk_rate);
	r.one("long", b.long_attack_atk_rate);
	r.one("critatk", b.crit_atk_rate);
	r.one("noncrit", b.non_crit_atk_rate);
	r.one("critlong", b.critical_rangeatk / 10);
	r.one("skillratio", b.skill_ratio);
	r.one("double", b.double_rate);
	r.one("perfecthit", b.perfect_hit);
	r.one("splash", b.splash_range);
	r.one("range", st.rhw.range);
	r.one("nosize", sd.special_state.no_sizefix);
	r.one("breakweapon", b.break_weapon_rate / 100);
	r.one("breakarmor", b.break_armor_rate / 100);
	against(r, "race", rw.addrace, lw.addrace, x.arrow_addrace, ranged);
	against(r, "class", rw.addclass, lw.addclass, x.arrow_addclass, ranged);
	against(r, "ele", rw.addele, lw.addele, x.arrow_addele, ranged);
	against(r, "size", rw.addsize, lw.addsize, x.arrow_addsize, ranged);
	for (const s_addele2& it : rw.addele2)
		r.add("eleif", it.ele, it.rate, it.flag);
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
		r.add("subraceif", it.race, it.rate, it.flag);
	r.list("subclass", x.subclass);
	r.list("wsubclass", x.weapon_subclass);
	for (int32 i = 0; i < ELE_MAX; ++i)
		r.add("subele", i, x.subele[i] + x.subele_script[i]);
	for (const s_addele2& it : sd.subele2)
		r.add("subeleif", it.ele, it.rate, it.flag);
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
	r.add("hpdrain", -1, rw.hp_drain_rate.rate, rw.hp_drain_rate.per);
	r.add("spdrain", -1, rw.sp_drain_rate.rate, rw.sp_drain_rate.per);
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
		r.add("eff", it.sc, it.rate + (ranged ? it.arrow_rate : 0), it.flag);
	for (const s_addeffect& it : sd.addeff_atked)
		r.add("effhit", it.sc, it.rate, it.flag);

	std::ostringstream out;
	out << "ok|{\"cap\":[";
	for (int32 i = 0; i < PARAM_MAX; ++i)
		out << (i ? "," : "") << pc_maxparameter(&sd, static_cast<e_params>(i));
	out << "],\"aspdmax\":" << (st.amotion <= pc_maxaspd(&sd) ? 1 : 0) << ",\"cast\":[" << status_cast_dex(&sd) * 2 + status_get_int(&sd) << ',' << battle_config.vcast_stat_scale << "],\"hp\":" << st.max_hp << ",\"sp\":" << st.max_sp
		<< ",\"el\":[" << static_cast<int32>(st.rhw.ele) << ',' << static_cast<int32>(st.def_ele) << ',' << static_cast<int32>(st.ele_lv)
		<< "],\"size\":[" << rw.atkmods[SZ_SMALL] << ',' << rw.atkmods[SZ_MEDIUM] << ',' << rw.atkmods[SZ_BIG] << "],\"rescap\":" << battle_config.max_res_mres_ignored << ",\"rows\":[" << r.out << "]}";
	return out.str();
}

}  // namespace

void attributes_changed(map_session_data& sd) {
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
	if (population_engine_is_population_pc(sd->id) || verb != "get") {
		ui_reply(fd, req.c_str(), "err|Pedido desconhecido.");
		return 0;
	}
	ui_reply(fd, req.c_str(), get(*sd));
	g_armed.insert(sd->status.char_id);
	return 0;
}

}  // namespace midgard
