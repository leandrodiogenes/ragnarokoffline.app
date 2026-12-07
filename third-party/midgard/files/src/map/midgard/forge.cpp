// Midgard -- Forja, refino seguro (DEC-13). Ver forge.hpp.

#include "forge.hpp"

#include <algorithm>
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
#include "../pc.hpp"
#include "../population_engine.hpp"
#include "../script.hpp"
#include "../status.hpp"
#include "midgard.hpp"
#include "observatory.hpp"

namespace midgard {

namespace {

constexpr const char* MODULE = "refine";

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

/// Percentual aplicado à chance: 1–30, 31–60, 61–99, 100–150, 151–199, 200+ e shadow.
constexpr int32 TIERS[8] = { 0, 150, 130, 115, 100, 85, 70, 80 };

int32 tier_of(const item_data& id) {
	return id.type == IT_SHADOWGEAR ? 7 : id.elv >= 200 ? 6 : id.elv >= 151 ? 5 : id.elv >= 100 ? 4 : id.elv >= 61 ? 3 : id.elv >= 31 ? 2 : 1;
}

/// Falhas no nível alvo. Vale sobre o SQL, que só recebe a mudança depois de o personagem ser salvo.
struct s_count {
	int32 target = 0, failures = 0;
};
std::map<uint64, s_count> g_counts;

struct s_step {
	int32 target = 0, chance = 0, inc = 0, failures = 0, dust = 0, tier = 0;
	t_itemid ore = 0;
	uint32 zeny = 0;
};

int32 cfg(const char* key, int32 level, int64 fallback, int64 low, int64 high) {
	return static_cast<int32>(std::clamp(config_int(MODULE, (key + std::to_string(level)).c_str(), fallback), low, high));
}
int64 dust_reg() {
	return reference_uid(add_str("#MG_DUST"), 0);
}

/// Lê do SQL os contadores que ainda não estão na memória.
bool load_counts(const std::vector<uint64>& uids) {
	std::string in;
	for (const uint64 uid : uids)
		if (uid != 0 && !g_counts.count(uid))
			in += (in.empty() ? "" : ",") + std::to_string(uid);
	if (in.empty())
		return true;
	if (SQL_ERROR == Sql_QueryStr(mmysql_handle, ("SELECT `unique_id`, `target`, `failures` FROM `midgard_enhancement` WHERE `mode` = 'refine' AND `unique_id` IN (" + in + ")").c_str())) {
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
		if (uid != 0 && !g_counts.count(uid))
			g_counts[uid] = found.count(uid) ? found[uid] : s_count{};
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
	s.zeny = cost->zeny;
	const s_curve& c = CURVE[s.target];
	s.tier = tier_of(*id);
	const int32 pct = cfg("tier_", s.tier, TIERS[s.tier], 1, 1000), base = cfg("base_", s.target, c.base, 0, 100);
	s.inc = cfg("inc_", s.target, c.inc, 0, 100) * pct / 10;
	s.dust = cfg("dust_", s.target, c.dust, 0, 1000000);
	const auto n = g_counts.find(it.unique_id);
	s.failures = n != g_counts.end() && n->second.target == s.target ? n->second.failures : 0;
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
	if (!load_counts(uids))
		return "err|Não consegui ler os contadores; veja o log do servidor.";
	std::string gear, ore;
	std::map<t_itemid, int32> ores;
	for (int32 i = 0; i < MAX_INVENTORY; ++i) {
		item& it = sd->inventory.u.items_inventory[i];
		s_step s;
		if (!next_step(it, sd->inventory_data[i], s))
			continue;
		ores[s.ore] = 0;
		gear += (gear.empty() ? "[" : ",[") + std::to_string(i) + ",\"" + std::to_string(it.unique_id) + "\"," + std::to_string(it.nameid) + "," + std::to_string(it.equip) + ","
			+ std::to_string(it.refine) + ",[" + std::to_string(it.card[0]) + "," + std::to_string(it.card[1]) + "," + std::to_string(it.card[2]) + "," + std::to_string(it.card[3]) + "],"
			+ std::to_string(s.chance) + "," + std::to_string(s.failures) + "," + std::to_string(s.inc) + "," + std::to_string(s.ore) + "," + std::to_string(s.zeny) + ","
			+ std::to_string(s.dust) + "," + std::to_string(s.tier) + "]";
	}
	for (int32 i = 0; i < MAX_INVENTORY; ++i) {
		const auto o = ores.find(sd->inventory.u.items_inventory[i].nameid);
		if (o != ores.end())
			o->second += sd->inventory.u.items_inventory[i].amount;
	}
	for (const auto& [id, n] : ores)
		ore += (ore.empty() ? "\"" : ",\"") + std::to_string(id) + "\":" + std::to_string(n);
	return "ok|{\"dust\":" + std::to_string(pc_readaccountreg(sd, dust_reg())) + ",\"zeny\":" + std::to_string(sd->status.zeny) + ",\"ore\":{" + ore + "},\"gear\":[" + gear + "]}";
}

std::string attempt(map_session_data* sd, std::istringstream& in) {
	static const char* const CHANGED = "err|O item mudou ou não pode ser tirado do corpo agora. Nada foi gasto.";
	uint64 uid = 0;
	t_itemid nameid = 0;
	int32 refine = -1, failures = -1, chance = -1, dust = -1;
	in >> uid >> nameid >> refine >> failures >> chance >> dust;
	const int32 i = in.fail() ? -1 : item_index_by_uid(sd, uid);
	s_step s;
	if (i < 0 || !load_counts({ uid }))
		return CHANGED;
	item& it = sd->inventory.u.items_inventory[i];
	const item_data* id = sd->inventory_data[i];
	if (it.nameid != nameid || it.refine != refine || !next_step(it, id, s) || s.failures != failures || s.chance != chance || s.dust != dust || !can_reequip(sd, i))
		return CHANGED;
	const int64 balance = pc_readaccountreg(sd, dust_reg());
	const int16 ore = pc_search_inventory(sd, s.ore);
	if (ore < 0)
		return "err|Falta o minério. Nada foi gasto.";
	if (balance < s.dust)
		return "err|Essence Dust insuficiente. Nada foi gasto.";
	if (static_cast<int64>(sd->status.zeny) < s.zeny || (s.zeny > 0 && pc_payzeny(sd, s.zeny, LOG_TYPE_CONSUME) != 0))
		return "err|Zeny insuficiente. Nada foi gasto.";
	pc_delitem(sd, ore, 1, 0, 0, LOG_TYPE_CONSUME);
	if (s.dust > 0)
		pc_setaccountreg(sd, dust_reg(), balance - s.dust);

	const bool hit = rnd_value(1, 1000) <= s.chance;
	if (hit) {
		const uint32 equip = it.equip;
		log_pick_pc(sd, LOG_TYPE_OTHER, -1, &it);
		if (equip)
			pc_unequipitem(sd, i, 2 | 4);  // 4 = não derruba a munição
		it.refine = static_cast<char>(s.target);
		item_touched(uid);
		clif_delitem(*sd, i, 1, 3);
		log_pick_pc(sd, LOG_TYPE_OTHER, 1, &it);
		clif_additem(sd, i, 1, 0);
		if (equip && !pc_equipitem(sd, i, equip))
			ShowWarning("Midgard: item %u (CID %u) não voltou para o corpo; ficou na mochila.\n", it.nameid, sd->status.char_id);
		if (id->type == IT_WEAPON)
			achievement_update_objective(sd, AG_ENCHANT_SUCCESS, 2, id->weapon_level, it.refine);
		g_counts[uid] = {};
	} else {
		achievement_update_objective(sd, AG_ENCHANT_FAIL, 1, 1);
		g_counts[uid] = { s.target, s.failures + 1 };
	}
	clif_misceffect(*sd, hit ? NOTIFYEFFECT_REFINE_SUCCESS : NOTIFYEFFECT_REFINE_FAILURE);

	s_event e;
	e.operation_id = new_operation_id("refine", sd->status.char_id);
	e.event_type = "refine.attempt";
	e.source = MODULE;
	fill_actor(e, sd);
	e.payload = "{\"uid\":\"" + std::to_string(uid) + "\",\"id\":" + std::to_string(nameid) + ",\"tier\":" + std::to_string(s.tier) + ",\"target\":" + std::to_string(s.target) + ",\"chance\":" + std::to_string(s.chance)
		+ ",\"failures\":" + std::to_string(s.failures) + ",\"hit\":" + (hit ? "1" : "0") + ",\"ore\":" + std::to_string(s.ore) + ",\"zeny\":" + std::to_string(s.zeny)
		+ ",\"dust\":" + std::to_string(s.dust) + ",\"dust_after\":" + std::to_string(balance - s.dust) + "}";
	const s_count& n = g_counts[uid];
	e.after_sql = n.failures == 0 ? "DELETE FROM `midgard_enhancement` WHERE `mode` = 'refine' AND `unique_id` = " + std::to_string(uid)
		: "INSERT INTO `midgard_enhancement` (`unique_id`, `mode`, `target`, `failures`, `updated_at`) VALUES (" + std::to_string(uid) + ", 'refine', " + std::to_string(n.target) + ", "
			+ std::to_string(n.failures) + ", UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE `target` = VALUES(`target`), `failures` = VALUES(`failures`), `updated_at` = VALUES(`updated_at`)";
	value_save(sd, std::move(e));
	return "ok|{\"hit\":" + std::string(hit ? "1" : "0") + ",\"refine\":" + std::to_string(it.refine) + ",\"failures\":" + std::to_string(n.failures) + "}";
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
	else if (pc_cant_act(sd) || pc_isdead(sd) || sd->mail.item[0].nameid != 0)
		out = "err|Feche armazém, loja, troca, correio ou conversa com NPC. Nada foi gasto.";
	else
		out = verb == "try" ? attempt(sd, in) : "err|Pedido desconhecido.";
	ui_reply(fd, req.c_str(), out);
	return 0;
}

void forge_final() {
	g_counts.clear();
}

}  // namespace midgard
