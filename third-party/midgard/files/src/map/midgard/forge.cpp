// Midgard -- Forja: refino (DEC-13), grade (DEC-14) e bônus de grade do equipamento comum (DEC-15). Ver forge.hpp.

#include "forge.hpp"

#include <algorithm>
#include <iterator>
#include <cstdlib>
#include <map>
#include <sstream>
#include <string>
#include <vector>

#include <common/random.hpp>
#include <common/showmsg.hpp>
#include <common/sql.hpp>
#include <common/utilities.hpp>

#include "../achievement.hpp"
#include "../clif.hpp"
#include "../itemdb.hpp"
#include "../log.hpp"
#include "../map.hpp"
#include "../mob.hpp"
#include "../pc.hpp"
#include "../population_engine.hpp"
#include "../script.hpp"
#include "../status.hpp"
#include "midgard.hpp"
#include "observatory.hpp"

namespace midgard {

namespace {

constexpr const char* MODULE = "refine";
constexpr int32 ADMIN = 99;
constexpr uint32 NEAR_LEVEL = 15;  ///< mapa "perto do meu nível": mesmo valor no ForjaWindow.js

struct s_curve {
	int32 base, inc, dust;
};
constexpr s_curve CURVE[MAX_REFINE + 1] = {
	{ 0, 0, 0 },
	{ 100, 0, 0 }, { 100, 0, 0 }, { 100, 0, 0 }, { 100, 0, 0 },    // +1 a +4
	{ 80, 10, 5 }, { 70, 10, 5 }, { 60, 10, 5 },                   // +5 a +7
	{ 40, 10, 10 }, { 30, 10, 10 }, { 20, 10, 10 },                // +8 a +10
	{ 20, 8, 30 }, { 15, 8, 30 }, { 15, 7, 30 },                   // +11 a +13
	{ 10, 6, 60 }, { 10, 5, 60 },                                  // +14 e +15
	{ 8, 5, 100 }, { 6, 4, 100 }, { 5, 4, 100 },                   // +16 a +18
	{ 3, 3, 150 }, { 2, 2, 150 },                                  // +19 e +20
};

/// Grade alvo: refino mínimo, chance base, soma por falha, joias, dust e zeny por tentativa.
struct s_grade {
	int32 min, base, inc, jewels, dust, zeny;
};
constexpr s_grade GRADES[MAX_ENCHANTGRADE + 1] = { {}, { 9, 60, 10, 1, 100, 500000 }, { 10, 40, 8, 1, 200, 1000000 }, { 11, 20, 5, 1, 400, 2000000 }, { 11, 10, 5, 2, 800, 4000000 } };

/// Percentual aplicado à chance: 1–30, 31–60, 61–99, 100–150, 151–199, 200+ e shadow.
constexpr int32 TIERS[8] = { 0, 150, 130, 115, 100, 85, 70, 80 };

/// Bônus de grade do equipamento comum (DEC-15): dois valores por tipo de peça, total em cada grade (D, C, B, A).
enum e_kind : int32 { KIND_NONE, KIND_WEAPON, KIND_MAGIC, KIND_ARMOR, KIND_SHIELD, KIND_GARMENT, KIND_SHOES, KIND_HEAD, KIND_MAX };
struct s_bonus {
	int32 value[MAX_ENCHANTGRADE], high;  ///< high 0 = tipo sem este valor
};
constexpr s_bonus BONUS[KIND_MAX][2] = { {},
	{ { { 2, 4, 7, 10 }, 100 }, { { 5, 10, 15, 20 }, 1000 } },     // ATK %, HIT
	{ { { 2, 4, 7, 10 }, 100 }, { { 1, 2, 3, 5 }, 100 } },         // MATK %, conjuração variável -%
	{ { { 2, 4, 6, 8 }, 100 }, { { 10, 20, 35, 50 }, 1000 } },     // HP %, DEF
	{ { { 1, 2, 3, 5 }, 50 }, {} },                                // dano físico e mágico recebido -%
	{ { { 1, 2, 3, 5 }, 50 }, { { 3, 6, 9, 15 }, 1000 } },         // dano de todos os elementos recebido -%, FLEE
	{ { { 1, 2, 3, 5 }, 100 }, {} },                               // HP e SP %
	{ { { 1, 2, 3, 4 }, 100 }, {} },                               // todos os atributos
};

/// Tipo de peça que ganha o bônus da Forja; KIND_NONE = grade nativa, acessório, shadow, visual ou sem refino.
int32 kind_of(const item_data& id) {
	if (id.flag.gradable || id.flag.no_refine || (id.equip & EQP_COSTUME))
		return KIND_NONE;
	if (id.type == IT_WEAPON)  // várias armas físicas têm um pouco de MATK: só conta como mágica se ele não for menor que o ATK
		return id.subtype == W_STAFF || id.subtype == W_2HSTAFF || (id.matk > 0 && id.matk >= id.atk) ? KIND_MAGIC : KIND_WEAPON;
	if (id.type != IT_ARMOR)
		return KIND_NONE;
	return id.equip & EQP_ARMOR ? KIND_ARMOR : id.equip & EQP_HAND_L ? KIND_SHIELD : id.equip & EQP_GARMENT ? KIND_GARMENT
		: id.equip & EQP_SHOES ? KIND_SHOES : id.equip & EQP_HEAD_TOP ? KIND_HEAD : KIND_NONE;
}

int32 tier_of(const item_data& id) {
	return id.type == IT_SHADOWGEAR ? 7 : id.elv >= 200 ? 6 : id.elv >= 151 ? 5 : id.elv >= 100 ? 4 : id.elv >= 61 ? 3 : id.elv >= 31 ? 2 : 1;
}

/// Falhas no nível alvo. Vale sobre o SQL, que só recebe a mudança depois de o personagem ser salvo.
struct s_count {
	int32 target = 0, failures = 0;
};
using t_counts = std::map<uint64, s_count>;
t_counts g_refine, g_grade;
const char* mode_of(const t_counts& counts) {
	return &counts == &g_grade ? "grade" : "refine";
}

struct s_step {
	int32 target = 0, chance = 0, inc = 0, failures = 0, dust = 0, tier = 0, ores = 1;
	t_itemid ore = 0;
	uint32 zeny = 0;
};

/// Chave de configuração editável: padrão e limites. false = não existe.
bool known_key(const std::string& key, int64& fallback, int64& low, int64& high) {
	const size_t cut = key.rfind('_');
	const std::string name = key.substr(0, cut == std::string::npos ? 0 : cut);
	const int32 n = cut == std::string::npos ? 0 : std::atoi(key.c_str() + cut + 1);
	if (key != name + "_" + std::to_string(n))
		return false;
	if (name == "base" || name == "inc" || name == "dust" || name == "ore") {
		if (n < 1 || n > MAX_REFINE)
			return false;
		low = name == "ore" ? 1 : 0;
		high = name == "dust" ? 100000 : name == "ore" ? 1000 : 100;
		fallback = name == "base" ? CURVE[n].base : name == "inc" ? CURVE[n].inc : name == "dust" ? CURVE[n].dust : 1;
		return true;
	}
	if (name.size() > 1 && name[0] == 'g') {
		if (n < 1 || n > MAX_ENCHANTGRADE)
			return false;
		if (name.size() == 4 && name[1] == 'k' && name[2] > '0' && name[2] < '0' + KIND_MAX && (name[3] == 'a' || name[3] == 'b')) {
			const s_bonus& b = BONUS[name[2] - '0'][name[3] - 'a'];
			fallback = b.value[n - 1];
			low = 0;
			high = b.high;
			return b.high > 0;
		}
		const s_grade& g = GRADES[n];
		const struct { const char* name; int64 fallback, low, high; } fields[] = { { "gmin", g.min, 0, MAX_REFINE }, { "gbase", g.base, 0, 100 }, { "ginc", g.inc, 0, 100 },
			{ "gjewel", g.jewels, 0, 1000 }, { "gdust", g.dust, 0, 1000000 }, { "gzeny", g.zeny, 0, 999999999 } };
		for (const auto& f : fields)
			if (name == f.name) {
				fallback = f.fallback;
				low = f.low;
				high = f.high;
				return true;
			}
		return false;
	}
	if (n < 1 || n > 7 || (name != "tier" && name != "tzeny" && name != "tdust" && name != "tore"))
		return false;
	low = name == "tier" || name == "tore" ? 1 : 0;
	high = name == "tore" ? 1000 : name == "tier" ? 1000 : 10000;
	fallback = name == "tier" ? TIERS[n] : name == "tore" ? 1 : 100;
	return true;
}
int32 cfg(const char* name, int32 n) {
	int64 fallback = 0, low = 0, high = 0;
	const std::string key = std::string(name) + "_" + std::to_string(n);
	return known_key(key, fallback, low, high) ? static_cast<int32>(std::clamp(config_int(MODULE, key.c_str(), fallback), low, high)) : 0;
}
int32 bonus(int32 kind, int32 part, int32 grade) {
	const char name[] = { 'g', 'k', static_cast<char>('0' + kind), static_cast<char>('a' + part), 0 };
	return cfg(name, grade);
}
/// [[a,b] de D a A]. O texto é montado no client (ForjaConta.js).
std::string bonus_json(int32 kind) {
	std::string out;
	for (int32 g = 1; g <= MAX_ENCHANTGRADE; ++g)
		out += (g > 1 ? ",[" : "[") + std::to_string(bonus(kind, 0, g)) + "," + std::to_string(bonus(kind, 1, g)) + "]";
	return "[" + out + "]";
}
int64 dust_reg() {
	return reference_uid(add_str("#MG_DUST"), 0);
}

/// Lê do SQL os contadores que ainda não estão na memória.
bool load_counts(t_counts& counts, const std::vector<uint64>& uids) {
	std::string in;
	for (const uint64 uid : uids)
		if (uid != 0 && !counts.count(uid))
			in += (in.empty() ? "" : ",") + std::to_string(uid);
	if (in.empty())
		return true;
	if (SQL_ERROR == Sql_QueryStr(mmysql_handle, ("SELECT `unique_id`, `target`, `failures` FROM `midgard_enhancement` WHERE `mode` = '" + std::string(mode_of(counts)) + "' AND `unique_id` IN (" + in + ")").c_str())) {
		Sql_ShowDebug(mmysql_handle);
		return false;
	}
	std::map<uint64, s_count> found;
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		char* d[3] = {};
		for (size_t i = 0; i < 3; ++i)
			Sql_GetData(mmysql_handle, i, &d[i], nullptr);
		found[std::strtoull(d[0] ? d[0] : "0", nullptr, 10)] = { d[1] ? std::atoi(d[1]) : 0, d[2] ? std::atoi(d[2]) : 0 };
	}
	Sql_FreeResult(mmysql_handle);
	for (const uint64 uid : uids)
		if (uid != 0 && !counts.count(uid))
			counts[uid] = found.count(uid) ? found[uid] : s_count{};
	return true;
}

/// A próxima etapa do item. false = a Forja não refina este item.
bool next_step(item& it, const item_data* id, s_step& s) {
	if (it.nameid == 0 || it.amount != 1 || id == nullptr || it.unique_id == 0 || it.identify == 0 || it.attribute != 0 || it.expire_time != 0
		|| it.equipSwitch != 0 || (id->equip & EQP_COSTUME) || it.refine < 0 || it.refine >= MAX_REFINE)
		return false;
	const std::shared_ptr<s_refine_level_info> info = refine_db.findLevelInfo(*id, it);
	const std::shared_ptr<s_refine_cost> cost = info != nullptr ? rathena::util::umap_find(info->costs, static_cast<uint16>(REFINE_COST_NORMAL)) : nullptr;
	if (cost == nullptr || cost->nameid == 0)
		return false;
	s.target = it.refine + 1;
	s.ore = cost->nameid;
	s.tier = tier_of(*id);
	s.zeny = static_cast<uint32>(std::min<int64>(MAX_ZENY, static_cast<int64>(cost->zeny) * cfg("tzeny", s.tier) / 100));
	s.ores = cfg("ore", s.target) * cfg("tore", s.tier);
	s.dust = (cfg("dust", s.target) * cfg("tdust", s.tier) + 99) / 100;
	const int32 pct = cfg("tier", s.tier), base = cfg("base", s.target);
	s.inc = cfg("inc", s.target) * pct / 10;
	const auto n = g_refine.find(it.unique_id);
	s.failures = n != g_refine.end() && n->second.target == s.target ? n->second.failures : 0;
	s.chance = base >= 100 ? 1000 : static_cast<int32>(std::min<int64>(1000, base * pct / 10 + static_cast<int64>(s.failures) * s.inc));
	return true;
}

/// A próxima grade: item que o jogo já aceita (Gradable) ou equipamento comum refinável (kind_of), que usa a joia
/// da arma nv 5 ou armadura nv 2 e a chance da faixa dele. Refino baixo não impede de listar.
bool next_grade(item& it, const item_data* id, s_step& s, int32& min_refine) {
	if (it.nameid == 0 || it.amount != 1 || id == nullptr || it.unique_id == 0 || it.identify == 0 || it.attribute != 0 || it.expire_time != 0 || it.equipSwitch != 0
		|| it.enchantgrade >= MAX_ENCHANTGRADE)
		return false;
	const int32 kind = kind_of(*id);
	if (!id->flag.gradable && kind == KIND_NONE)
		return false;
	const std::shared_ptr<s_enchantgrade> db = enchantgrade_db.find(id->type);
	if (db == nullptr)
		return false;
	const auto level = db->levels.find(static_cast<uint16>(kind != KIND_NONE ? (id->type == IT_WEAPON ? 5 : 2) : id->type == IT_WEAPON ? id->weapon_level : id->armor_level));
	if (level == db->levels.end())
		return false;
	const auto now = level->second.find(static_cast<e_enchantgrade>(it.enchantgrade));
	if (now == level->second.end() || now->second->options.empty())
		return false;
	s.target = it.enchantgrade + 1;
	s.tier = it.enchantgrade;
	s.ore = now->second->options.begin()->second->item;
	s.ores = cfg("gjewel", s.target);
	s.dust = cfg("gdust", s.target);
	s.zeny = cfg("gzeny", s.target);
	const int32 pct = kind != KIND_NONE ? cfg("tier", tier_of(*id)) : 100, base = cfg("gbase", s.target);
	s.inc = cfg("ginc", s.target) * pct / 10;
	min_refine = cfg("gmin", s.target);
	const auto n = g_grade.find(it.unique_id);
	s.failures = n != g_grade.end() && n->second.target == s.target ? n->second.failures : 0;
	s.chance = base >= 100 ? 1000 : static_cast<int32>(std::min<int64>(1000, base * pct / 10 + static_cast<int64>(s.failures) * s.inc));
	return true;
}

std::string list(map_session_data* sd) {
	std::vector<uint64> uids;
	for (int32 i = 0; i < MAX_INVENTORY; ++i) {
		const item_data* id = sd->inventory_data[i];
		if (id != nullptr && (id->type == IT_WEAPON || id->type == IT_ARMOR || id->type == IT_SHADOWGEAR))
			uids.push_back(std::strtoull(item_uid(sd, i).c_str(), nullptr, 10));
	}
	if (!load_counts(g_refine, uids) || !load_counts(g_grade, uids))
		return "err|Não consegui ler os contadores; veja o log do servidor.";
	std::string gear, ore;
	std::map<t_itemid, int32> ores;
	std::string grades;
	auto row = [&](std::string& out, int32 i, const item& it, const s_step& s) {
		ores[s.ore] = 0;
		out += (out.empty() ? "[" : ",[") + std::to_string(i) + ",\"" + std::to_string(it.unique_id) + "\"," + std::to_string(it.nameid) + "," + std::to_string(it.equip) + ","
			+ std::to_string(it.refine) + ",[" + std::to_string(it.card[0]) + "," + std::to_string(it.card[1]) + "," + std::to_string(it.card[2]) + "," + std::to_string(it.card[3]) + "],"
			+ std::to_string(s.chance) + "," + std::to_string(s.failures) + "," + std::to_string(s.inc) + "," + std::to_string(s.ore) + "," + std::to_string(s.zeny) + ","
			+ std::to_string(s.dust) + "," + std::to_string(s.tier) + "," + std::to_string(s.ores);
	};
	for (int32 i = 0; i < MAX_INVENTORY; ++i) {
		item& it = sd->inventory.u.items_inventory[i];
		s_step refine, grade;
		int32 min_refine = 0;
		if (next_step(it, sd->inventory_data[i], refine)) {
			row(gear, i, it, refine);
			gear += "]";
		}
		if (next_grade(it, sd->inventory_data[i], grade, min_refine)) {
			row(grades, i, it, grade);
			const item_data& id = *sd->inventory_data[i];
			grades += "," + std::to_string(min_refine) + "," + std::to_string(kind_of(id)) + "," + std::to_string(tier_of(id)) + "]";
		}
	}
	for (int32 i = 0; i < MAX_INVENTORY; ++i) {
		const auto o = ores.find(sd->inventory.u.items_inventory[i].nameid);
		if (o != ores.end())
			o->second += sd->inventory.u.items_inventory[i].amount;
	}
	for (const auto& [id, n] : ores)
		ore += (ore.empty() ? "\"" : ",\"") + std::to_string(id) + "\":" + std::to_string(n);
	std::string bonuses;
	for (int32 k = 1; k < KIND_MAX; ++k)
		bonuses += (k > 1 ? "," : "") + bonus_json(k);
	return "ok|{\"bonus\":[" + bonuses + "],\"dust\":" + std::to_string(pc_readaccountreg(sd, dust_reg())) + ",\"zeny\":" + std::to_string(sd->status.zeny) + ",\"ore\":{" + ore + "},\"gear\":[" + gear + "],\"grades\":[" + grades + "],\"admin\":" + (pc_get_group_level(sd) >= ADMIN ? "1}" : "0}");
}

std::string attempt(map_session_data* sd, std::istringstream& in, bool grade) {
	static const char* const CHANGED = "err|O item mudou ou não pode ser tirado do corpo agora. Nada foi gasto.";
	uint64 uid = 0;
	t_itemid nameid = 0;
	t_counts& counts = grade ? g_grade : g_refine;
	int32 refine = -1, failures = -1, chance = -1, dust = -1, ores = -1, old_grade = -1, min_refine = 0;
	int64 zeny = -1;
	in >> uid >> nameid >> refine >> failures >> chance >> dust >> zeny >> ores;
	if (grade)
		in >> old_grade;
	const int32 i = in.fail() ? -1 : item_index_by_uid(sd, uid);
	s_step s;
	if (i < 0 || !load_counts(counts, { uid }))
		return CHANGED;
	item& it = sd->inventory.u.items_inventory[i];
	const item_data* id = sd->inventory_data[i];
	if (it.nameid != nameid || it.refine != refine || !(grade ? next_grade(it, id, s, min_refine) && it.enchantgrade == old_grade : next_step(it, id, s)) || s.failures != failures || s.chance != chance || s.dust != dust || s.zeny != zeny || s.ores != ores || !can_reequip(sd, i))
		return CHANGED;
	const int64 balance = pc_readaccountreg(sd, dust_reg());
	if (it.refine < min_refine)
		return "err|Esta grade exige refino +" + std::to_string(min_refine) + ". Nada foi gasto.";
	const int16 ore = s.ores > 0 ? pc_search_inventory(sd, s.ore) : -1;
	if (s.ores > 0 && (ore < 0 || sd->inventory.u.items_inventory[ore].amount < s.ores))
		return grade ? "err|Falta a joia. Nada foi gasto." : "err|Falta o minério. Nada foi gasto.";
	if (balance < s.dust)
		return "err|Essence Dust insuficiente. Nada foi gasto.";
	if (static_cast<int64>(sd->status.zeny) < s.zeny || (s.zeny > 0 && pc_payzeny(sd, s.zeny, LOG_TYPE_CONSUME) != 0))
		return "err|Zeny insuficiente. Nada foi gasto.";
	if (s.ores > 0)
		pc_delitem(sd, ore, s.ores, 0, 0, LOG_TYPE_CONSUME);
	if (s.dust > 0)
		pc_setaccountreg(sd, dust_reg(), balance - s.dust);

	const bool hit = rnd_value(1, 1000) <= s.chance;
	if (hit) {
		const uint32 equip = it.equip;
		log_pick_pc(sd, LOG_TYPE_OTHER, -1, &it);
		if (equip)
			pc_unequipitem(sd, i, 2 | 4);  // 4 = não derruba a munição
		if (grade) {
			it.enchantgrade = static_cast<uint8>(s.target);
			it.refine = 0;  // como no nativo (decisão do usuário, DEC-14)
		} else
			it.refine = static_cast<char>(s.target);
		item_touched(uid);
		clif_delitem(*sd, i, 1, 3);
		log_pick_pc(sd, LOG_TYPE_OTHER, 1, &it);
		clif_additem(sd, i, 1, 0);
		if (equip && !pc_equipitem(sd, i, equip))
			ShowWarning("Midgard: item %u (CID %u) não voltou para o corpo; ficou na mochila.\n", it.nameid, sd->status.char_id);
		if (id->type == IT_WEAPON && !grade)
			achievement_update_objective(sd, AG_ENCHANT_SUCCESS, 2, id->weapon_level, it.refine);
		counts[uid] = {};
	} else {
		achievement_update_objective(sd, AG_ENCHANT_FAIL, 1, 1);
		counts[uid] = { s.target, s.failures + 1 };
	}
	clif_misceffect(*sd, hit ? NOTIFYEFFECT_REFINE_SUCCESS : NOTIFYEFFECT_REFINE_FAILURE);

	s_event e;
	e.operation_id = new_operation_id("refine", sd->status.char_id);
	e.event_type = grade ? "grade.attempt" : "refine.attempt";
	e.source = MODULE;
	fill_actor(e, sd);
	e.payload = "{\"uid\":\"" + std::to_string(uid) + "\",\"id\":" + std::to_string(nameid) + ",\"tier\":" + std::to_string(s.tier) + ",\"refine\":" + std::to_string(refine) + ",\"target\":" + std::to_string(s.target) + ",\"chance\":" + std::to_string(s.chance)
		+ ",\"failures\":" + std::to_string(s.failures) + ",\"hit\":" + (hit ? "1" : "0") + ",\"ore\":" + std::to_string(s.ore) + ",\"ores\":" + std::to_string(s.ores) + ",\"zeny\":" + std::to_string(s.zeny)
		+ ",\"dust\":" + std::to_string(s.dust) + ",\"dust_after\":" + std::to_string(balance - s.dust) + "}";
	const s_count& n = counts[uid];
	const std::string mode = mode_of(counts);
	e.after_sql = n.failures == 0 ? "DELETE FROM `midgard_enhancement` WHERE `mode` = '" + mode + "' AND `unique_id` = " + std::to_string(uid)
		: "INSERT INTO `midgard_enhancement` (`unique_id`, `mode`, `target`, `failures`, `updated_at`) VALUES (" + std::to_string(uid) + ", '" + mode + "', " + std::to_string(n.target) + ", "
			+ std::to_string(n.failures) + ", UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE `target` = VALUES(`target`), `failures` = VALUES(`failures`), `updated_at` = VALUES(`updated_at`)";
	value_save(sd, std::move(e));
	return "ok|{\"hit\":" + std::string(hit ? "1" : "0") + ",\"refine\":" + std::to_string(it.refine) + ",\"failures\":" + std::to_string(n.failures) + ",\"grade\":" + std::to_string(it.enchantgrade) + "}";
}

/// Vendedores de material (npc/re/merchants/refine.txt e mod eden-rework-2021). Mesma ordem do ForjaFontes.js.
constexpr struct { const char* map; int16 x, y; } SELLERS[] = { { "prt_in", 63, 69 }, { "payon", 137, 178 }, { "morocc_in", 72, 32 }, { "alberta_in", 21, 63 },
	{ "yuno_in01", 164, 27 }, { "ein_in01", 18, 82 }, { "lhz_in02", 281, 24 }, { "paramk", 53, 104 },
	{ "paramk", 34, 184 }, { "grademk", 34, 184 }, { "morocc", 154, 55 }, { "lhz_in02", 105, 21 } };

/// Mapa de monstros que aceita teleporte. GM com permissão vai a qualquer um, como no @warp.
bool can_visit(map_session_data* sd, const std::string& name) {
	const int16 m = map_mapname2mapid(name.c_str());
	if (m < 0 || (map_getmapflag(m, MF_NOWARPTO) && !pc_has_permission(sd, PC_PERM_WARP_ANYWHERE)))
		return false;
	const uint16 index = map_id2index(m);
	for (const auto& [mob_id, list] : mob_spawn_data)
		for (const spawn_info& s : list)
			if (s.mapindex == index)
				return true;
	return false;
}

/// Onde caçar o item, por mapa, da maior para a menor chance média por abate (todos os monstros do mapa contam).
/// Drop de monstro já vem com as taxas do servidor; drop de mapa (map_drops.yml) não usa essas taxas.
std::string sources(map_session_data* sd, std::istringstream& in) {
	t_itemid id = 0;
	in >> id;
	if (in.fail() || !item_db.exists(id))
		return "err|Item desconhecido.";
	struct s_mob {
		uint32 id, level, rate, qty;  // rate em 0,001%
		std::string name;
	};
	struct s_spot {
		uint64 sum = 0;  // chance × quantidade
		uint32 total = 0;
		std::vector<s_mob> mobs;
	};
	std::map<uint16, s_spot> spots;
	for (const auto& [mob_id, list] : mob_spawn_data) {
		const std::shared_ptr<s_mob_db> mob = mob_db.find(mob_id);
		if (mob == nullptr)
			continue;
		uint32 own = 0;
		for (const auto& d : mob->dropitem)
			if (d != nullptr && d->nameid == id)
				own = std::max(own, d->rate * 10);
		std::map<uint16, uint32> here;  // o mesmo monstro pode ter vários spawns no mapa
		for (const spawn_info& s : list)
			here[s.mapindex] += s.qty;
		for (const auto& [index, qty] : here) {
			uint32 rate = own;
			const int16 m = map_mapindex2mapid(index);
			const std::shared_ptr<s_map_drops> drops = m >= 0 ? map_drop_db.find(m) : nullptr;
			if (drops != nullptr) {
				for (const auto& [k, d] : drops->globals)
					if (d->nameid == id)
						rate += d->rate;
				const auto extra = drops->specific.find(mob_id);
				if (extra != drops->specific.end())
					for (const auto& [k, d] : extra->second)
						if (d->nameid == id)
							rate += d->rate;
			}
			s_spot& spot = spots[index];
			spot.total += qty;
			if (rate == 0)
				continue;
			rate = std::min<uint32>(rate, 100000);
			spot.sum += static_cast<uint64>(rate) * qty;
			std::string name;
			for (const char c : std::string(mob->jname.c_str()))  // sem os zeros de preenchimento
				name += static_cast<unsigned char>(c) < 0x20 || static_cast<unsigned char>(c) > 0x7e || c == '"' || c == '\\' ? '?' : c;
			spot.mobs.push_back({ mob_id, mob->lv, rate, qty, name });
		}
	}
	std::vector<std::pair<uint64, uint16>> order;
	for (const auto& [index, spot] : spots)
		if (spot.sum > 0 && spot.total >= 10)  // sala de chefe não é lugar de farm
			order.emplace_back(spot.sum / spot.total, index);
	std::sort(order.begin(), order.end(), [](const auto& a, const auto& b) { return a.first != b.first ? a.first > b.first : a.second < b.second; });
	// Os 12 melhores no geral e os 12 melhores para o nível do personagem.
	std::string out;
	int32 all = 0, fit = 0;
	for (const auto& [chance, index] : order) {
		s_spot& spot = spots[index];
		uint64 levels = 0, count = 0;
		for (const s_mob& m : spot.mobs) {
			levels += static_cast<uint64>(m.level) * m.qty;
			count += m.qty;
		}
		const bool near_level = levels / count <= sd->status.base_level + NEAR_LEVEL;
		if (!(all < 12 || (near_level && fit < 15)))
			continue;
		++all;
		fit += near_level ? 1 : 0;
		std::sort(spot.mobs.begin(), spot.mobs.end(), [](const s_mob& a, const s_mob& b) { return static_cast<uint64>(a.rate) * a.qty > static_cast<uint64>(b.rate) * b.qty; });
		std::string mobs;
		for (size_t k = 0; k < spot.mobs.size() && k < 8; ++k) {
			const s_mob& m = spot.mobs[k];
			mobs += (k ? ",[" : "[") + std::to_string(m.id) + "," + std::to_string(m.level) + "," + std::to_string(m.rate) + "," + std::to_string(m.qty) + ",\"" + m.name + "\"]";
		}
		const std::string name = mapindex_id2name(index);
		out += (out.empty() ? "[\"" : ",[\"") + name + "\"," + std::to_string(chance) + "," + std::to_string(spot.total) + (can_visit(sd, name) ? ",1,[" : ",0,[") + mobs + "]]";
	}
	int32 have = 0;
	for (int32 i = 0; i < MAX_INVENTORY; ++i)
		if (sd->inventory.u.items_inventory[i].nameid == id)
			have += sd->inventory.u.items_inventory[i].amount;
	return "ok|{\"spots\":[" + out + "],\"have\":" + std::to_string(have) + ",\"level\":" + std::to_string(sd->status.base_level) + "}";
}

std::string settings() {
	std::string now, def;
	for (const char* name : { "base", "inc", "dust", "ore", "tier", "tzeny", "tdust", "tore", "gmin", "gbase", "ginc", "gjewel", "gdust", "gzeny",
		"gk1a", "gk1b", "gk2a", "gk2b", "gk3a", "gk3b", "gk4a", "gk5a", "gk5b", "gk6a", "gk7a" })
		for (int32 n = 1; n <= MAX_REFINE; ++n) {
			const std::string key = std::string(name) + "_" + std::to_string(n);
			int64 fallback = 0, low = 0, high = 0;
			if (!known_key(key, fallback, low, high))
				continue;
			now += (now.empty() ? "\"" : ",\"") + key + "\":" + std::to_string(cfg(name, n));
			def += (def.empty() ? "\"" : ",\"") + key + "\":" + std::to_string(fallback);
		}
	std::string native;
	const struct { const char* name; e_refine_type type; uint16 level; } groups[] = { { "armor1", REFINE_TYPE_ARMOR, 1 }, { "armor2", REFINE_TYPE_ARMOR, 2 },
		{ "weapon4", REFINE_TYPE_WEAPON, 4 }, { "weapon5", REFINE_TYPE_WEAPON, 5 }, { "shadow", REFINE_TYPE_SHADOW_ARMOR, 1 } };
	for (const auto& g : groups) {
		const std::shared_ptr<s_refine_info> info = refine_db.find(g.type);
		const std::shared_ptr<s_refine_levels_info> levels = info != nullptr ? rathena::util::umap_find(info->levels, g.level) : nullptr;
		native += (native.empty() ? "\"" : ",\"") + std::string(g.name) + "\":[";
		for (uint16 n = 0; n < MAX_REFINE; ++n) {
			const std::shared_ptr<s_refine_level_info> step = levels != nullptr ? rathena::util::umap_find(levels->levels, n) : nullptr;
			const std::shared_ptr<s_refine_cost> cost = step != nullptr ? rathena::util::umap_find(step->costs, static_cast<uint16>(REFINE_COST_NORMAL)) : nullptr;
			native += (n ? "," : "") + std::to_string(cost != nullptr ? cost->zeny : 0);
		}
		native += "]";
	}
	return "ok|{\"now\":{" + now + "},\"def\":{" + def + "},\"native\":{" + native + "}}";
}

std::string change_settings(map_session_data* sd, std::istringstream& in) {
	std::string text, part;
	in >> text;
	std::vector<std::pair<std::string, int64>> changes;
	std::istringstream parts(text);
	while (std::getline(parts, part, ',')) {
		const size_t eq = part.find('=');
		int64 fallback = 0, low = 0, high = 0;
		if (eq == std::string::npos || !known_key(part.substr(0, eq), fallback, low, high))
			return "err|Ajuste desconhecido. Nada foi salvo.";
		const std::string number = part.substr(eq + 1);
		const int64 value = number.empty() || number.size() > 9 || number.find_first_not_of("0123456789") != std::string::npos ? -1 : std::atoll(number.c_str());
		if (value < low || value > high)
			return "err|Valor fora do limite em " + part.substr(0, eq) + " (" + std::to_string(low) + " a " + std::to_string(high) + "). Nada foi salvo.";
		changes.emplace_back(part.substr(0, eq), value);
	}
	if (changes.empty())
		return "err|Nenhum ajuste recebido.";
	const std::string by = "gm:" + std::to_string(sd->status.char_id);
	for (const auto& [key, value] : changes)
		if (config_int(MODULE, key.c_str(), -1) != value && !set_config_int(MODULE, key.c_str(), value, by.c_str()))
			return "err|Não consegui salvar " + key + "; veja o log do servidor.";
	if (sd->state.active)
		status_calc_pc(sd, SCO_NONE);  // bônus de grade podem ter mudado
	return "ok|" + std::to_string(changes.size());
}

}  // namespace

int32 forge_ui(const int32 fd, map_session_data* sd, const char* message) {
	if (sd == nullptr || message == nullptr)
		return -1;
	std::istringstream in(message);
	std::string req, verb, out;
	in >> req >> verb;
	if (in.fail() || req.size() > 15 || req.find_first_not_of("0123456789") != std::string::npos)
		return -1;
	if (!enabled(MODULE))
		out = "err|A Forja está desligada. Ligue com @midgard enable refine.";
	else if (!sd->vars_ok || population_engine_is_population_pc(sd->id))
		out = "err|Personagem ainda carregando.";
	else if (verb == "list")
		out = list(sd);
	else if (verb == "bonus") {
		t_itemid id = 0;
		in >> id;
		const std::shared_ptr<item_data> data = in.fail() ? nullptr : item_db.find(id);
		const int32 kind = data != nullptr ? kind_of(*data) : KIND_NONE;
		out = "ok|{\"kind\":" + std::to_string(kind) + ",\"values\":" + (kind != KIND_NONE ? bonus_json(kind) : "[]") + "}";
	} else if (verb == "src")
		out = sources(sd, in);
	else if (verb == "cfg" || verb == "cfgset")
		out = pc_get_group_level(sd) < ADMIN ? "err|Só para administradores." : verb == "cfg" ? settings() : change_settings(sd, in);
	else if (pc_cant_act(sd) || pc_isdead(sd) || sd->mail.item[0].nameid != 0)
		out = "err|Feche armazém, loja, troca, correio ou conversa com NPC. Nada foi gasto.";
	if (out.empty() && (verb == "go" || verb == "npc")) {
		std::string name;
		size_t seller = 0;
		int16 x = 0, y = 0;
		bool allowed = false;
		if (verb == "go") {
			in >> name;
			allowed = can_visit(sd, name);
		} else if (in >> seller && seller < std::size(SELLERS)) {
			name = SELLERS[seller].map;
			x = SELLERS[seller].x;
			y = SELLERS[seller].y;
			const int16 m = map_mapname2mapid(name.c_str());
			allowed = m >= 0 && (!map_getmapflag(m, MF_NOWARPTO) || pc_has_permission(sd, PC_PERM_WARP_ANYWHERE)) && map_search_freecell(nullptr, m, &x, &y, 2, 2, 1) != 0;
		}
		if (map_getmapflag(sd->m, MF_NOWARP) && !pc_has_permission(sd, PC_PERM_WARP_ANYWHERE))
			out = "err|Não é possível se teleportar deste mapa.";
		else if (!allowed)
			out = "err|Esse mapa não aceita teleporte.";
		else {
			ui_reply(fd, req.c_str(), "ok|1");  // antes: a troca de mapa pode engolir a resposta
			if (pc_setpos(sd, map_id2index(map_mapname2mapid(name.c_str())), x, y, CLR_TELEPORT) != SETPOS_OK)
				clif_displaymessage(fd, "Forja: não foi possível teleportar.");
			return 0;
		}
	} else if (out.empty())
		out = verb == "try" || verb == "gtry" ? attempt(sd, in, verb == "gtry") : "err|Pedido desconhecido.";
	ui_reply(fd, req.c_str(), out);
	return 0;
}

void forge_bonus(map_session_data& sd) {
	if (!enabled(MODULE))
		return;
	for (int32 i = 0; i < EQI_MAX; ++i) {
		const int16 index = sd.equip_index[i];
		if (index < 0 || i == EQI_AMMO || sd.inventory_data[index] == nullptr || pc_is_same_equip_index(static_cast<equip_index>(i), sd.equip_index, index))
			continue;
		const item_data& id = *sd.inventory_data[index];
		const int32 grade = std::min<int32>(sd.inventory.u.items_inventory[index].enchantgrade, MAX_ENCHANTGRADE);
		if (grade == 0 || (!pc_has_permission(&sd, PC_PERM_USE_ALL_EQUIPMENT) && itemdb_isNoEquip(sd.inventory_data[index], sd.m)))
			continue;
		const int32 kind = kind_of(id);
		if (kind == KIND_NONE)
			continue;
		const int32 a = bonus(kind, 0, grade), b = bonus(kind, 1, grade);
		switch (kind) {
			case KIND_WEAPON:
				pc_bonus(&sd, SP_ATK_RATE, a);
				pc_bonus(&sd, SP_HIT, b);
				break;
			case KIND_MAGIC:
				pc_bonus(&sd, SP_MATK_RATE, a);
				pc_bonus(&sd, SP_VARCASTRATE, -b);
				break;
			case KIND_ARMOR:
				pc_bonus(&sd, SP_MAXHPRATE, a);
				pc_bonus(&sd, SP_DEF1, b);
				break;
			case KIND_SHIELD:
				pc_bonus(&sd, SP_NEAR_ATK_DEF, a);
				pc_bonus(&sd, SP_LONG_ATK_DEF, a);
				pc_bonus(&sd, SP_MAGIC_ATK_DEF, a);
				break;
			case KIND_GARMENT:
				pc_bonus2(&sd, SP_SUBELE, ELE_ALL, a);
				pc_bonus(&sd, SP_FLEE1, b);
				break;
			case KIND_SHOES:
				pc_bonus(&sd, SP_MAXHPRATE, a);
				pc_bonus(&sd, SP_MAXSPRATE, a);
				break;
			case KIND_HEAD:
				pc_bonus(&sd, SP_ALL_STATS, a);
				break;
		}
	}
}

void forge_final() {
	g_refine.clear();
	g_grade.clear();
}

}  // namespace midgard
