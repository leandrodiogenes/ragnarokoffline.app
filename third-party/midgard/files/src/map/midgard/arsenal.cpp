// Midgard -- Arsenal (DEC-23). Ver arsenal.hpp.

#include "arsenal.hpp"
#include "efeitos.hpp"

#include <algorithm>
#include <array>
#include <cstdlib>
#include <map>
#include <set>
#include <sstream>
#include <string>
#include <vector>

#include <common/showmsg.hpp>
#include <common/sql.hpp>
#include <common/timer.hpp>

#include "../battle.hpp"
#include "../clif.hpp"
#include "../itemdb.hpp"
#include "../map.hpp"
#include "../mob.hpp"
#include "../pc.hpp"
#include "../population_engine.hpp"
#include "../script.hpp"
#include "../status.hpp"
#include "bestiary.hpp"
#include "compendium.hpp"
#include "grupo.hpp"
#include "midgard.hpp"
#include "mobedit.hpp"
#include "observatory.hpp"

namespace midgard {

namespace {

constexpr const char* MODULE = "arsenal";
constexpr int32 TIERS = 3, MARKS = 6;
constexpr size_t MAP_MIN = 3;  ///< equipamentos para o mapa virar coleção
constexpr std::array<int32, 4> DROP_AT = { 1, 3, 5, 6 };  ///< marco de cada bônus de drop
constexpr std::array<int32, 3> RECYCLE_AT = { 2, 4, 6 };

struct s_config {
	std::array<int32, 2> limit = { 1000, 100 };  ///< comum a partir de 1%, incomum a partir de 0,1%
	std::array<int32, TIERS> points = { 1, 3, 8 }, pay = { 3, 10, 30 };
	std::array<int32, 1> map = { 50 };
	std::array<int32, MARKS> marks = { 500, 1000, 1500, 2000, 2700, 3300 };
	std::array<int32, 4> drop = { 3, 6, 9, 15 };
	std::array<int32, 3> recycle = { 5, 10, 15 };
};
s_config g_config;
bool g_on = false;
uint32 g_config_seen = UINT32_MAX;

struct s_item {
	uint32 base = 0, rate = 0;  ///< maior chance em 0,001%: sem e com a taxa do servidor
	int32 level = INT32_MAX;    ///< menor nível de monstro que derruba
};
std::map<t_itemid, s_item> g_catalog;
std::map<uint16, std::set<t_itemid>> g_maps;  ///< mapindex -> equipamentos

struct s_found {
	bool claimed = false, dirty = false;
};
struct s_account {
	std::map<t_itemid, s_found> items;
	std::set<std::string> paid;
	std::set<uint16> complete;
	int32 points = 0, rest = 0;  ///< rest = centésimos de dust que sobraram da Reciclagem
};
std::map<uint32, s_account> g_accounts;

int32 tier_of(const s_item& i) {
	return i.base >= static_cast<uint32>(g_config.limit[0]) ? 0 : i.base >= static_cast<uint32>(g_config.limit[1]) ? 1 : 2;
}
int32 type_of(t_itemid id) {
	const std::shared_ptr<item_data> item = item_db.find(id);
	return item == nullptr ? -1 : item->type == IT_WEAPON ? 0 : item->type == IT_ARMOR ? 1 : item->type == IT_SHADOWGEAR ? 2 : -1;
}

/// Chance mostrada de cada equipamento: a maior de agora, com os drops editados no jogo (#942).
void live_rates() {
	for (auto& [id, i] : g_catalog)
		i.rate = 0;
	auto put = [](t_itemid id, uint32 rate) {
		if (const auto i = g_catalog.find(id); i != g_catalog.end())
			i->second.rate = std::max(i->second.rate, rate);
	};
	for (const auto& [index, mobs] : mob_spawns()) {
		const int16 m = map_mapindex2mapid(index);
		const std::shared_ptr<s_map_drops> extra = m >= 0 ? map_drop_db.find(m) : nullptr;
		for (const auto& [id, qty] : mobs) {
			if (const std::shared_ptr<s_mob_db> mob = mob_db.find(id); mob != nullptr)
				for (const auto* list : { &mob->dropitem, &mob->mvpitem })
					for (const std::shared_ptr<s_mob_drop>& d : *list)
						if (d != nullptr)
							put(d->nameid, d->rate * 10);
			if (extra != nullptr)
				if (const auto own = extra->specific.find(id); own != extra->specific.end())
					for (const auto& [k, d] : own->second)
						put(d->nameid, d->rate);
		}
		if (extra != nullptr)
			for (const auto& [k, d] : extra->globals)
				put(d->nameid, d->rate);
	}
}
/// Monta o catálogo pelos monstros que nascem nos mapas. Vale o drop do jogo, sem os editados (DEC-40): a coleção não muda sozinha.
void build() {
	g_catalog.clear();
	g_maps.clear();
	auto put = [](uint16 map, t_itemid id, uint32 rate, int32 server, int32 level) {
		if (rate == 0 || type_of(id) < 0)
			return;
		s_item& i = g_catalog[id];
		i.rate = std::max(i.rate, rate);
		i.base = std::max(i.base, static_cast<uint32>(static_cast<uint64>(rate) * 100 / std::max(1, server)));
		i.level = std::min(i.level, level);
		g_maps[map].insert(id);
	};
	for (const auto& [index, mobs] : mob_spawns()) {
		const int16 m = map_mapindex2mapid(index);
		const std::shared_ptr<s_map_drops> extra = m >= 0 ? map_drop_db.find(m) : nullptr;
		int32 lowest = INT32_MAX;
		for (const auto& [id, qty] : mobs) {
			const std::shared_ptr<s_mob_db> mob = mob_db.find(id);
			if (mob == nullptr)
				continue;
			const e_mob_bosstype boss = mob->get_bosstype();
			const int32 lv = mobedit_original_level(*mob);   // editar o monstro não muda a coleção (DEC-42)
			lowest = std::min<int32>(lowest, lv);
			for (const std::shared_ptr<s_mob_drop>& d : mobedit_original_list(*mob, false))
				if (d != nullptr)
					put(index, d->nameid, d->rate * 10, boss == BOSSTYPE_MVP ? battle_config.item_rate_equip_mvp : boss == BOSSTYPE_MINIBOSS ? battle_config.item_rate_equip_boss : battle_config.item_rate_equip, lv);
			for (const std::shared_ptr<s_mob_drop>& d : mobedit_original_list(*mob, true))
				if (d != nullptr)
					put(index, d->nameid, d->rate * 10, battle_config.item_rate_mvp, lv);
			if (extra != nullptr)
				if (const auto own = extra->specific.find(id); own != extra->specific.end())
					for (const auto& [k, d] : own->second)
						put(index, d->nameid, d->rate, 100, lv);
		}
		if (extra != nullptr)
			for (const auto& [k, d] : extra->globals)
				put(index, d->nameid, d->rate, 100, lowest);
	}
	for (auto it = g_maps.begin(); it != g_maps.end();)
		it = it->second.size() < MAP_MIN ? g_maps.erase(it) : std::next(it);
	live_rates();
}
void recount(s_account& a) {
	a.points = 0;
	a.complete.clear();
	for (const auto& [id, f] : a.items)
		if (const auto i = g_catalog.find(id); i != g_catalog.end())
			a.points += g_config.points[tier_of(i->second)];
	for (const auto& [index, items] : g_maps)
		if (std::all_of(items.begin(), items.end(), [&a](t_itemid id) { return a.items.count(id) != 0; }))
			a.complete.insert(index);
}

/// Relê a configuração quando ela muda; o catálogo nasce no primeiro uso, com os mapas e NPCs já carregados.
bool active() {
	if (g_config_seen != config_version() || (g_on && g_catalog.empty())) {
		g_config_seen = config_version();
		const s_config def;
		auto read = [](auto& list, const auto& base, const char* name) {
			for (size_t i = 0; i < list.size(); ++i)
				list[i] = static_cast<int32>(std::clamp<int64>(config_int(MODULE, (std::string(name) + std::to_string(i + 1)).c_str(), base[i]), 0, 1000000));
		};
		read(g_config.limit, def.limit, "lim_");
		read(g_config.points, def.points, "pts_");
		read(g_config.pay, def.pay, "pay_");
		read(g_config.map, def.map, "map_");
		read(g_config.marks, def.marks, "gt_");
		read(g_config.drop, def.drop, "drop_");
		read(g_config.recycle, def.recycle, "rec_");
		g_on = ready() && config_int(MODULE, "enabled", 1) != 0;
		if (g_on && g_catalog.empty())
			build();
		for (auto& [id, a] : g_accounts)
			recount(a);
	}
	return g_on;
}
int32 marks_of(int32 points) {
	return static_cast<int32>(std::count_if(g_config.marks.begin(), g_config.marks.end(), [points](int32 need) { return points >= need; }));
}
/// Soma dos bônus dos marcos alcançados.
template <size_t N> int32 bonus_of(int32 points, const std::array<int32, N>& at, const std::array<int32, N>& value) {
	const int32 marks = marks_of(points);
	int32 sum = 0;
	for (size_t i = 0; i < N; ++i)
		sum += marks >= at[i] ? value[i] : 0;
	return sum;
}
int64 owed(const s_account& a) {
	int64 dust = 0;
	for (const auto& [id, f] : a.items)
		if (const auto i = g_catalog.find(id); !f.claimed && i != g_catalog.end())
			dust += g_config.pay[tier_of(i->second)];
	for (const uint16 index : a.complete)
		dust += a.paid.count(mapindex_id2name(index)) ? 0 : g_config.map[0];
	return dust;
}

template <typename T> std::string numbers(const T& list) {
	std::string out;
	for (const auto& n : list)
		out += (out.empty() ? "" : ",") + std::to_string(n);
	return "[" + out + "]";
}
std::string warp_flag(map_session_data* sd, uint16 index) {
	return can_warp(sd, index) ? "1" : "0";
}

std::string catalog() {
	std::string out;
	for (const auto& [id, i] : g_catalog)
		out += (out.empty() ? "" : ",") + numbers(std::array<int64, 5>{ id, tier_of(i), i.rate, i.level, type_of(id) });
	return "ok|[" + out + "]";
}
std::string all_maps(map_session_data* sd) {
	std::string out;
	for (const auto& [index, items] : g_maps)
		out += (out.empty() ? "[\"" : ",[\"") + std::string(mapindex_id2name(index)) + "\"," + warp_flag(sd, index) + "," + numbers(items) + "]";
	return "ok|[" + out + "]";
}
std::string list(map_session_data* sd) {
	const s_account& a = g_accounts[conta_de(*sd)];
	std::vector<t_itemid> have;
	for (const auto& [id, f] : a.items)
		if (g_catalog.count(id))
			have.push_back(id);
	std::string paid;
	for (const std::string& map : a.paid)
		paid += (paid.empty() ? "\"" : ",\"") + map + "\"";
	return "ok|{\"have\":" + numbers(have) + ",\"paid\":[" + paid + "],\"points\":" + std::to_string(a.points) + ",\"dust\":" + std::to_string(owed(a)) + ",\"level\":" + std::to_string(sd->status.base_level)
		+ ",\"pts\":" + numbers(g_config.points) + ",\"pay\":" + numbers(g_config.pay) + ",\"map\":" + std::to_string(g_config.map[0]) + ",\"marks\":" + numbers(g_config.marks) + ",\"drop\":" + numbers(g_config.drop)
		+ ",\"recycle\":" + numbers(g_config.recycle) + ",\"now\":" + numbers(std::array<int32, 2>{ bonus_of(a.points, DROP_AT, g_config.drop), bonus_of(a.points, RECYCLE_AT, g_config.recycle) }) + "}";
}
std::string sources(map_session_data* sd, std::istringstream& in) {
	t_itemid id = 0;
	in >> id;
	if (in.fail() || !g_catalog.count(id))
		return "err|Este item não está no Arsenal.";
	struct s_source {
		uint32 rate[2] = {};  ///< drop comum e prêmio de MVP
		uint32 mine = 0;      ///< drop comum com os bônus do personagem (como o @mobinfo), em 0,001%
		std::string maps;
	};
	std::map<uint32, s_source> mobs;
	std::string extra, out;
	for (const auto& [index, here] : mob_spawns()) {
		uint32 total = 0;
		for (const auto& [mob_id, qty] : here)
			total += qty;
		const std::string name = mapindex_id2name(index);
		const int16 m = map_mapindex2mapid(index);
		const std::shared_ptr<s_map_drops> drops = m >= 0 ? map_drop_db.find(m) : nullptr;
		auto add_extra = [&](uint32 rate, const std::string& mob) {
			extra += (extra.empty() ? "[\"" : ",[\"") + name + "\"," + std::to_string(rate) + "," + warp_flag(sd, index) + ",[" + mob + "]]";
		};
		for (const auto& [mob_id, qty] : here) {
			const std::shared_ptr<s_mob_db> mob = mob_db.find(mob_id);
			if (mob == nullptr)
				continue;
			uint32 rate[2] = {}, mine = 0;
			for (const std::shared_ptr<s_mob_drop>& d : mob->dropitem)
				if (d != nullptr && d->nameid == id) {
					rate[0] = std::max(rate[0], d->rate * 10);
					mine = std::max<uint32>(mine, static_cast<uint32>(drop_with_bonus(sd, mob, d->rate)) * 10);
				}
			for (const std::shared_ptr<s_mob_drop>& d : mob->mvpitem)
				if (d != nullptr && d->nameid == id)
					rate[1] = std::max(rate[1], d->rate * 10);
			if (rate[0] || rate[1]) {
				s_source& s = mobs[mob_id];
				std::copy(std::begin(rate), std::end(rate), s.rate);
				s.mine = mine;
				s.maps += (s.maps.empty() ? "[\"" : ",[\"") + name + "\"," + std::to_string(qty) + "," + std::to_string(total) + "," + warp_flag(sd, index) + "]";
			}
			if (drops != nullptr)
				if (const auto own = drops->specific.find(mob_id); own != drops->specific.end())
					for (const auto& [k, d] : own->second)
						if (d->nameid == id)
							add_extra(d->rate, std::to_string(mob_id));
		}
		if (drops != nullptr)
			for (const auto& [k, d] : drops->globals)
				if (d->nameid == id)
					add_extra(d->rate, "");
	}
	for (const auto& [mob_id, s] : mobs) {
		const std::shared_ptr<s_mob_db> mob = mob_db.find(mob_id);
		for (int32 prize = 0; prize < 2; ++prize)
			if (s.rate[prize])
				out += (out.empty() ? "[" : ",[") + std::to_string(mob_id) + "," + std::to_string(mob->lv) + (mob->get_bosstype() == BOSSTYPE_MVP ? ",1," : ",0,") + std::to_string(s.rate[prize]) + "," + std::to_string(prize) + ",[" + s.maps + "]," + std::to_string(prize ? s.rate[1] : s.mine) + "]";
	}
	return "ok|{\"mobs\":[" + out + "],\"extra\":[" + extra + "]}";
}
std::string claim(map_session_data* sd) {
	s_account& a = g_accounts[conta_de(*sd)];
	const int64 dust = owed(a);
	if (dust <= 0)
		return "err|Nenhuma recompensa para receber.";
	const std::string account = std::to_string(conta_de(*sd));
	std::string rows;
	auto add = [&](t_itemid id, const std::string& map) { rows += (rows.empty() ? "(" : ",(") + account + "," + std::to_string(id) + ",'" + map + "',1,UTC_TIMESTAMP())"; };
	for (auto& [id, f] : a.items)
		if (!f.claimed && g_catalog.count(id)) {
			f.claimed = true;
			add(id, "");
		}
	for (const uint16 index : a.complete)
		if (a.paid.insert(mapindex_id2name(index)).second)
			add(0, mapindex_id2name(index));
	const int64 reg = reference_uid(add_str("#MG_DUST"), 0), balance = pc_readaccountreg(sd, reg) + dust;
	pc_setaccountreg(sd, reg, balance);
	obs_workshop(*sd, "dust", MODULE, "", 1, dust);
	s_event e;
	e.operation_id = new_operation_id(MODULE, sd->status.char_id);
	e.event_type = "arsenal.claim";
	e.source = MODULE;
	fill_actor(e, sd);
	e.payload = "{\"dust\":" + std::to_string(dust) + ",\"dust_after\":" + std::to_string(balance) + ",\"points\":" + std::to_string(a.points) + "}";
	// Só marca como recebido depois de o saldo do personagem ser salvo.
	e.after_sql = "INSERT INTO `midgard_arsenal` (`account_id`, `nameid`, `map`, `claimed`, `first_at`) VALUES " + rows + " ON DUPLICATE KEY UPDATE `claimed` = 1";
	value_save(sd, std::move(e));
	return "ok|" + std::to_string(dust);
}

/// O item chega no meio do pc_additem: o recálculo espera ele terminar.
TIMER_FUNC(recalc) {
	if (map_session_data* sd = map_id2sd(id); sd != nullptr && sd->state.active)
		status_calc_pc(sd, SCO_NONE);
	return 0;
}

}  // namespace

void arsenal_init() {
	g_accounts.clear();
	g_catalog.clear();
	g_on = false;
	g_config_seen = UINT32_MAX;
	add_timer_func_list(recalc, "midgard_arsenal_recalc");
	if (SQL_ERROR == Sql_QueryStr(mmysql_handle, "SELECT `account_id`, `nameid`, `map`, `claimed` FROM `midgard_arsenal`")) {
		Sql_ShowDebug(mmysql_handle);
		return;
	}
	char* d[4] = {};
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		for (size_t i = 0; i < 4; ++i)
			Sql_GetData(mmysql_handle, i, &d[i], nullptr);
		s_account& a = g_accounts[std::strtoul(d[0], nullptr, 10)];
		if (const t_itemid id = std::strtoul(d[1], nullptr, 10); id != 0)
			a.items[id].claimed = std::atoi(d[3]) != 0;
		else if (d[2] != nullptr)
			a.paid.insert(d[2]);
	}
	Sql_FreeResult(mmysql_handle);
}

void arsenal_flush() {
	if (!ready())
		return;
	std::string rows;
	for (const auto& [account, a] : g_accounts)
		for (const auto& [id, f] : a.items)
			if (f.dirty)
				rows += (rows.empty() ? "(" : ",(") + std::to_string(account) + "," + std::to_string(id) + ",'',0,UTC_TIMESTAMP())";
	if (rows.empty())
		return;
	if (SQL_ERROR == Sql_QueryStr(mmysql_handle, ("INSERT IGNORE INTO `midgard_arsenal` (`account_id`, `nameid`, `map`, `claimed`, `first_at`) VALUES " + rows).c_str())) {
		Sql_ShowDebug(mmysql_handle);
		return;  // tenta de novo no próximo minuto
	}
	for (auto& [account, a] : g_accounts)
		for (auto& [id, f] : a.items)
			f.dirty = false;
}

void arsenal_final() {
	arsenal_flush();
	g_accounts.clear();
}

void arsenal_found(map_session_data& sd, t_itemid nameid) {
	if (!active() || population_engine_is_population_pc(sd.id))
		return;
	const auto item = g_catalog.find(nameid);
	s_account& a = g_accounts[conta_de(sd)];
	if (item == g_catalog.end() || a.items.count(nameid))
		return;
	const int32 marks = marks_of(a.points), tier = tier_of(item->second);
	const std::set<uint16> before = a.complete;
	a.items[nameid].dirty = true;
	recount(a);
	const bool better = marks_of(a.points) != marks;
	if (sd.fd > 0) {
		clif_displaymessage(sd.fd, ("@@event arsenal item " + std::to_string(nameid) + " " + std::to_string(tier) + " " + std::to_string(g_config.points[tier]) + " " + std::to_string(g_config.pay[tier]) + (better ? " 1" : " 0")).c_str());
		for (const uint16 index : a.complete)
			if (!before.count(index) && !a.paid.count(mapindex_id2name(index)))
				clif_displaymessage(sd.fd, ("@@event arsenal map " + std::string(mapindex_id2name(index)) + " " + std::to_string(g_config.map[0])).c_str());
	}
	if (better)
		add_timer(gettick() + 100, recalc, sd.id, 0);
}

void arsenal_drops_changed() {
	if (!g_catalog.empty())
		live_rates();
}

void arsenal_bonus(map_session_data& sd) {
	if (!active() || population_engine_is_population_pc(sd.id))
		return;
	const auto found = g_accounts.find(conta_de(sd));
	if (found == g_accounts.end())
		return;
	if (const int32 drop = bonus_of(found->second.points, DROP_AT, g_config.drop); drop > 0)
		give_bonus2(sd, "arsenal", SP_DROP_ADDRACE, RC_ALL, drop);
}

int32 arsenal_recycle_rate(const map_session_data& sd) {
	const auto found = active() ? g_accounts.find(conta_de(sd)) : g_accounts.end();
	return found == g_accounts.end() ? 0 : bonus_of(found->second.points, RECYCLE_AT, g_config.recycle);
}

int64 arsenal_recycle(const map_session_data& sd, int64 dust) {
	const int32 combo = efeitos_de(sd).recicla;   // combo do Álbum (#1490)
	const auto found = dust > 0 && active() ? g_accounts.find(conta_de(sd)) : g_accounts.end();
	if (found == g_accounts.end())
		return dust > 0 ? dust * combo / 100 : 0;
	s_account& a = found->second;
	const int64 cents = dust * (arsenal_recycle_rate(sd) + combo) + a.rest;
	a.rest = static_cast<int32>(cents % 100);
	return cents / 100;
}

int32 arsenal_ui(const int32 fd, map_session_data* sd, const char* message) {
	if (sd == nullptr || message == nullptr)
		return -1;
	std::istringstream in(message);
	std::string req, verb, out;
	in >> req >> verb;
	if (in.fail() || req.size() > 15 || req.find_first_not_of("0123456789") != std::string::npos)
		return -1;
	if (!active())
		out = "err|O Arsenal está desligado. Ligue com @midgard enable arsenal.";
	else if (!sd->vars_ok || population_engine_is_population_pc(sd->id))
		out = "err|Personagem ainda carregando.";
	else if (verb == "list")
		out = list(sd);
	else if (verb == "cat")
		out = catalog();
	else if (verb == "maps")
		out = all_maps(sd);
	else if (verb == "get")
		out = sources(sd, in);
	else
		out = verb == "claim" ? claim(sd) : "err|Pedido desconhecido.";
	ui_reply(fd, req.c_str(), out);
	return 0;
}

}  // namespace midgard
