// Midgard -- Bestiário (DEC-19). Ver bestiary.hpp.

#include "bestiary.hpp"

#include <algorithm>
#include <array>
#include <cstdlib>
#include <cstring>
#include <map>
#include <sstream>
#include <string>
#include <vector>

#include <common/showmsg.hpp>
#include <common/sql.hpp>

#include "../clif.hpp"
#include "../itemdb.hpp"
#include "../map.hpp"
#include "../mapreg.hpp"
#include "../mob.hpp"
#include "../pc.hpp"
#include "../pc_groups.hpp"
#include "../population_engine.hpp"
#include "../script.hpp"
#include "../status.hpp"
#include "midgard.hpp"
#include "observatory.hpp"

namespace midgard {

namespace {

constexpr const char* MODULE = "bestiary";
constexpr int32 RANKS = 4, RACES = RC_DRAGON + 1, RACE_LEVELS = 5, MARKS = 6;
constexpr int32 POINTS[RANKS + 1] = { 0, 1, 3, 6, 10 };  ///< total no rank; MVP vale o triplo

struct s_config {
	std::array<int32, RANKS> kills[2] = { { 25, 200, 1000, 5000 }, { 1, 5, 20, 50 } };  ///< monstro, MVP
	std::array<int32, RANKS> dust[2] = { { 5, 15, 40, 100 }, { 10, 20, 40, 80 } };
	std::array<int32, RACE_LEVELS> race = { 10, 30, 60, 100, 150 };
	std::array<int32, MARKS> marks = { 100, 250, 500, 1000, 2000, 4000 };
};
s_config g_config;
bool g_on = false;
uint32 g_config_seen = UINT32_MAX;

struct s_entry {
	int64 kills = 0, pending = 0;  ///< pending = ainda não gravado
	int32 claimed = 0;
};
struct s_account {
	std::map<uint32, s_entry> mobs;
	int32 total = 0;
	std::array<int32, RACES> race = {};
};
std::map<uint32, s_account> g_accounts;

int32 rank_of(int64 kills, bool mvp) {
	int32 r = 0;
	while (r < RANKS && kills >= g_config.kills[mvp][r])
		++r;
	return r;
}
int32 points_of(int32 rank, bool mvp) {
	return POINTS[rank] * (mvp ? 3 : 1);
}
bool is_mvp(const s_mob_db& mob) {
	return mob.get_bosstype() == BOSSTYPE_MVP;
}
void recount(s_account& a) {
	a.total = 0;
	a.race.fill(0);
	for (const auto& [id, e] : a.mobs)
		if (const std::shared_ptr<s_mob_db> mob = mob_db.find(id); mob != nullptr) {
			const int32 p = points_of(rank_of(e.kills, is_mvp(*mob)), is_mvp(*mob));
			a.total += p;
			if (mob->status.race >= 0 && mob->status.race < RACES)
				a.race[mob->status.race] += p;
		}
}

/// Relê a configuração quando ela muda.
bool active() {
	if (g_config_seen != config_version()) {
		g_config_seen = config_version();
		const s_config def;
		auto read = [](auto& list, const auto& base, const char* name) {
			for (size_t i = 0; i < list.size(); ++i)
				list[i] = static_cast<int32>(std::clamp<int64>(config_int(MODULE, (std::string(name) + std::to_string(i + 1)).c_str(), base[i]), 0, 100000000));
		};
		read(g_config.kills[0], def.kills[0], "c_");
		read(g_config.kills[1], def.kills[1], "m_");
		read(g_config.dust[0], def.dust[0], "dc_");
		read(g_config.dust[1], def.dust[1], "dm_");
		read(g_config.race, def.race, "rt_");
		read(g_config.marks, def.marks, "gt_");
		g_on = ready() && config_int(MODULE, "enabled", 1) != 0;
		for (auto& [id, a] : g_accounts)
			recount(a);
	}
	return g_on;
}

template <size_t N> int32 level_of(const std::array<int32, N>& steps, int32 points) {
	int32 n = 0;
	while (n < static_cast<int32>(N) && points >= steps[n])
		++n;
	return n;
}

/// Dust dos ranks alcançados e ainda não recebidos.
int64 owed(const s_account& a) {
	int64 dust = 0;
	for (const auto& [id, e] : a.mobs)
		if (const std::shared_ptr<s_mob_db> mob = mob_db.find(id); mob != nullptr)
			for (int32 r = e.claimed; r < rank_of(e.kills, is_mvp(*mob)); ++r)
				dust += g_config.dust[is_mvp(*mob)][r];
	return dust;
}

std::string clean(const std::string& in) {
	std::string out;
	for (const char c : std::string(in.c_str()))  // sem os zeros de preenchimento
		out += static_cast<unsigned char>(c) < 0x20 || static_cast<unsigned char>(c) > 0x7e || c == '"' || c == '\\' ? '?' : c;
	return out;
}
template <typename T> std::string numbers(const T& list) {
	std::string out;
	for (const auto& n : list)
		out += (out.empty() ? "" : ",") + std::to_string(n);
	return "[" + out + "]";
}
bool can_warp(map_session_data* sd, uint16 index) {
	const int16 m = map_mapindex2mapid(index);
	return m >= 0 && (!map_getmapflag(m, MF_NOWARPTO) || pc_has_permission(sd, PC_PERM_WARP_ANYWHERE));
}
/// Quantos de cada monstro nascem em cada mapa, com os MVPs que o mod cacadas faz nascer ($@ccm_map$, $@ccm_mob).
std::map<uint16, std::map<uint32, uint32>> spawns() {
	std::map<uint16, std::map<uint32, uint32>> out;
	for (const auto& [mob_id, list] : mob_spawn_data)
		if (mob_db.exists(mob_id))
			for (const spawn_info& s : list)
				out[s.mapindex][mob_id] += s.qty;
	const int64 mobs = add_str("$@ccm_mob"), maps = add_str("$@ccm_map$");
	for (uint32 i = 0; i < 500; ++i) {
		const uint32 id = static_cast<uint32>(mapreg_readreg(reference_uid(mobs, i)));
		if (id == 0)
			break;
		const char* name = mapreg_readregstr(reference_uid(maps, i));
		if (const int16 m = name != nullptr ? map_mapname2mapid(name) : -1; m >= 0 && mob_db.exists(id))
			++out[map_id2index(m)][id];
	}
	return out;
}

std::string list(map_session_data* sd) {
	const s_account& a = g_accounts[sd->status.account_id];
	std::string kills;
	for (const auto& [id, e] : a.mobs)
		kills += (kills.empty() ? "[" : ",[") + std::to_string(id) + "," + std::to_string(e.kills) + "," + std::to_string(e.claimed) + "]";
	return "ok|{\"kills\":[" + kills + "],\"total\":" + std::to_string(a.total) + ",\"race\":" + numbers(a.race) + ",\"level\":" + std::to_string(sd->status.base_level) + ",\"dust\":" + std::to_string(owed(a))
		+ ",\"c\":" + numbers(g_config.kills[0]) + ",\"m\":" + numbers(g_config.kills[1]) + ",\"dc\":" + numbers(g_config.dust[0]) + ",\"dm\":" + numbers(g_config.dust[1])
		+ ",\"rt\":" + numbers(g_config.race) + ",\"gt\":" + numbers(g_config.marks) + "}";
}

std::string catalog() {
	std::string out;
	std::map<uint32, int32> all;  // monstro -> mapas
	for (const auto& [index, mobs] : spawns())
		for (const auto& [id, qty] : mobs)
			++all[id];
	for (const auto& [id, count] : all) {
		const std::shared_ptr<s_mob_db> mob = mob_db.find(id);
		if (mob == nullptr)
			continue;
		out += (out.empty() ? "[" : ",[") + std::to_string(id) + ",\"" + clean(mob->jname) + "\"," + std::to_string(mob->lv) + "," + std::to_string(mob->status.race) + "," + std::to_string(mob->status.def_ele) + ","
			+ std::to_string(mob->status.ele_lv) + "," + std::to_string(mob->status.size) + (is_mvp(*mob) ? ",1," : ",0,") + std::to_string(count) + "]";
	}
	return "ok|[" + out + "]";
}

std::string all_maps(map_session_data* sd) {
	std::string out;
	for (const auto& [index, mobs] : spawns()) {
		std::string row;
		for (const auto& [id, qty] : mobs)
			row += (row.empty() ? "[" : ",[") + std::to_string(id) + "," + std::to_string(qty) + "]";
		out += (out.empty() ? "[\"" : ",[\"") + std::string(mapindex_id2name(index)) + (can_warp(sd, index) ? "\",1,[" : "\",0,[") + row + "]]";
	}
	return "ok|[" + out + "]";
}

std::string details(map_session_data* sd, std::istringstream& in) {
	uint32 id = 0;
	in >> id;
	const std::shared_ptr<s_mob_db> mob = in.fail() ? nullptr : mob_db.find(id);
	if (mob == nullptr)
		return "err|Monstro desconhecido.";
	const status_data& s = mob->status;
	auto drops = [](const std::vector<std::shared_ptr<s_mob_drop>>& list) {
		std::string out;
		for (const std::shared_ptr<s_mob_drop>& d : list)
			if (d != nullptr && d->nameid != 0 && d->rate > 0)
				out += (out.empty() ? "[" : ",[") + std::to_string(d->nameid) + "," + std::to_string(d->rate * 10) + "]";
		return "[" + out + "]";
	};
	std::map<t_itemid, std::pair<uint32, int32>> extra;  // drop de mapa: maior chance e em quantos mapas
	std::string maps;
	for (const auto& [index, mobs] : spawns()) {
		const auto here = mobs.find(id);
		if (here == mobs.end())
			continue;
		uint32 total = 0;
		for (const auto& [other, qty] : mobs)
			total += qty;
		maps += (maps.empty() ? "[\"" : ",[\"") + std::string(mapindex_id2name(index)) + "\"," + std::to_string(here->second) + "," + std::to_string(total) + (can_warp(sd, index) ? ",1]" : ",0]");
		const int16 m = map_mapindex2mapid(index);
		const std::shared_ptr<s_map_drops> found = m >= 0 ? map_drop_db.find(m) : nullptr;
		if (found == nullptr)
			continue;
		auto add = [&extra](t_itemid item, uint32 rate) {
			auto& [best, count] = extra[item];
			best = std::max(best, rate);
			++count;
		};
		for (const auto& [k, d] : found->globals)
			add(d->nameid, d->rate);
		if (const auto own = found->specific.find(id); own != found->specific.end())
			for (const auto& [k, d] : own->second)
				add(d->nameid, d->rate);
	}
	std::string more;
	for (const auto& [item, e] : extra)
		more += (more.empty() ? "[" : ",[") + std::to_string(item) + "," + std::to_string(e.first) + "," + std::to_string(e.second) + "]";
	const std::pair<const char*, int64> fields[] = { { "hp", s.max_hp }, { "sp", s.max_sp }, { "def", s.def }, { "mdef", s.mdef }, { "hit", s.hit }, { "flee", s.flee }, { "str", s.str }, { "agi", s.agi },
		{ "vit", s.vit }, { "int", s.int_ }, { "dex", s.dex }, { "luk", s.luk }, { "exp", static_cast<int64>(mob->base_exp) }, { "job", static_cast<int64>(mob->job_exp) }, { "mexp", static_cast<int64>(mob->mexp) },
		{ "range", s.rhw.range }, { "speed", s.speed }, { "aggro", status_has_mode(&s, MD_AGGRESSIVE) ? 1 : 0 } };
	std::string out;
	for (const auto& [name, value] : fields)
		out += "\"" + std::string(name) + "\":" + std::to_string(value) + ",";
	return "ok|{" + out + "\"atk\":[" + std::to_string(s.rhw.atk) + "," + std::to_string(s.rhw.atk2) + "],\"drops\":" + drops(mob->dropitem) + ",\"mvp\":" + drops(mob->mvpitem) + ",\"extra\":[" + more + "],\"maps\":[" + maps + "]}";
}

std::string claim(map_session_data* sd) {
	s_account& a = g_accounts[sd->status.account_id];
	const int64 dust = owed(a);
	if (dust <= 0)
		return "err|Nenhuma recompensa para receber.";
	std::string rows;
	for (auto& [id, e] : a.mobs)
		if (const std::shared_ptr<s_mob_db> mob = mob_db.find(id); mob != nullptr)
			if (const int32 rank = rank_of(e.kills, is_mvp(*mob)); rank > e.claimed) {
				e.claimed = rank;
				rows += (rows.empty() ? "(" : ",(") + std::to_string(sd->status.account_id) + "," + std::to_string(id) + ",0," + std::to_string(rank) + ")";
			}
	const int64 reg = reference_uid(add_str("#MG_DUST"), 0), balance = pc_readaccountreg(sd, reg) + dust;
	pc_setaccountreg(sd, reg, balance);
	obs_workshop(*sd, "dust", "bestiary", "", 1, dust);
	s_event e;
	e.operation_id = new_operation_id("bestiary", sd->status.char_id);
	e.event_type = "bestiary.claim";
	e.source = MODULE;
	fill_actor(e, sd);
	e.payload = "{\"dust\":" + std::to_string(dust) + ",\"dust_after\":" + std::to_string(balance) + ",\"points\":" + std::to_string(a.total) + "}";
	// Só marca como recebido depois de o saldo do personagem ser salvo.
	e.after_sql = "INSERT INTO `midgard_bestiary` (`account_id`, `mob_id`, `kills`, `claimed`) VALUES " + rows + " ON DUPLICATE KEY UPDATE `claimed` = GREATEST(`claimed`, VALUES(`claimed`))";
	value_save(sd, std::move(e));
	return "ok|" + std::to_string(dust);
}

}  // namespace

/// Tudo em memória desde o boot: o cálculo de status não pode consultar o banco.
void bestiary_init() {
	g_accounts.clear();
	g_config_seen = UINT32_MAX;
	if (SQL_ERROR == Sql_QueryStr(mmysql_handle, "SELECT `account_id`, `mob_id`, `kills`, `claimed` FROM `midgard_bestiary`")) {
		Sql_ShowDebug(mmysql_handle);
		return;
	}
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		char* d[4] = {};
		for (size_t i = 0; i < 4; ++i)
			Sql_GetData(mmysql_handle, i, &d[i], nullptr);
		s_entry& e = g_accounts[std::strtoul(d[0], nullptr, 10)].mobs[std::strtoul(d[1], nullptr, 10)];
		e.kills = std::atoll(d[2]);
		e.claimed = std::atoi(d[3]);
	}
	Sql_FreeResult(mmysql_handle);
}

void bestiary_flush() {
	if (!ready())
		return;
	std::string rows;
	for (const auto& [account, a] : g_accounts)
		for (const auto& [id, e] : a.mobs)
			if (e.pending > 0)
				rows += (rows.empty() ? "(" : ",(") + std::to_string(account) + "," + std::to_string(id) + "," + std::to_string(e.pending) + ",0)";
	if (rows.empty())
		return;
	if (SQL_ERROR == Sql_QueryStr(mmysql_handle, ("INSERT INTO `midgard_bestiary` (`account_id`, `mob_id`, `kills`, `claimed`) VALUES " + rows + " ON DUPLICATE KEY UPDATE `kills` = `kills` + VALUES(`kills`)").c_str())) {
		Sql_ShowDebug(mmysql_handle);
		return;  // tenta de novo no próximo minuto
	}
	for (auto& [account, a] : g_accounts)
		for (auto& [id, e] : a.mobs)
			e.pending = 0;
}

void bestiary_final() {
	bestiary_flush();
	g_accounts.clear();
}

bool natural_spawn(const mob_data& md) {
	return md.spawn != nullptr || std::strcmp(md.npc_event, "cacadas_mvp::OnMvpDead") == 0;
}

void bestiary_kill(const mob_data& md, map_session_data* sd) {
	if (sd == nullptr || !natural_spawn(md) || !active() || population_engine_is_population_pc(sd->id))
		return;
	const std::shared_ptr<s_mob_db> mob = mob_db.find(md.mob_id);
	if (mob == nullptr)
		return;
	s_account& a = g_accounts[sd->status.account_id];
	s_entry& e = a.mobs[md.mob_id];
	const bool mvp = is_mvp(*mob);
	const int32 before = rank_of(e.kills, mvp);
	++e.kills;
	++e.pending;
	const int32 rank = rank_of(e.kills, mvp);
	if (rank == before)
		return;
	const int32 marks = level_of(g_config.marks, a.total);
	const std::array<int32, RACES> race = a.race;
	recount(a);
	bool better = level_of(g_config.marks, a.total) != marks;
	for (int32 r = 0; r < RACES; ++r)
		better = better || level_of(g_config.race, a.race[r]) != level_of(g_config.race, race[r]);
	if (sd->fd > 0)
		clif_displaymessage(sd->fd, ("@@event bestiario rank " + std::to_string(md.mob_id) + " " + std::to_string(rank) + " " + std::to_string(points_of(rank, mvp) - points_of(before, mvp)) + " "
			+ std::to_string(g_config.dust[mvp][rank - 1]) + (better ? " 1" : " 0")).c_str());
	if (better && sd->state.active)
		status_calc_pc(sd, SCO_NONE);
}

void bestiary_bonus(map_session_data& sd) {
	if (!active() || population_engine_is_population_pc(sd.id))
		return;
	const auto found = g_accounts.find(sd.status.account_id);
	if (found == g_accounts.end())
		return;
	const s_account& a = found->second;
	for (int32 r = 0; r < RACES; ++r)
		if (const int32 n = level_of(g_config.race, a.race[r]); n > 0) {
			pc_bonus2(&sd, SP_ADDRACE, r, n);
			pc_bonus2(&sd, SP_MAGIC_ADDRACE, r, n);
		}
	// 1 HP +1%, 2 ATK e MATK +10, 3 atributos +2, 4 HP e SP +3%, 5 ATK e MATK +30, 6 atributos +5. O maior substitui o menor.
	const int32 n = level_of(g_config.marks, a.total);
	if (n >= 1)
		pc_bonus(&sd, SP_MAXHPRATE, n >= 4 ? 3 : 1);
	if (n >= 4)
		pc_bonus(&sd, SP_MAXSPRATE, 3);
	if (n >= 2) {
		pc_bonus(&sd, SP_BASE_ATK, n >= 5 ? 30 : 10);
		pc_bonus(&sd, SP_EMATK, n >= 5 ? 30 : 10);
	}
	if (n >= 3)
		pc_bonus(&sd, SP_ALL_STATS, n >= 6 ? 5 : 2);
}

int32 bestiary_ui(const int32 fd, map_session_data* sd, const char* message) {
	if (sd == nullptr || message == nullptr)
		return -1;
	std::istringstream in(message);
	std::string req, verb, out;
	in >> req >> verb;
	if (in.fail() || req.size() > 15 || req.find_first_not_of("0123456789") != std::string::npos)
		return -1;
	if (!active())
		out = "err|O Bestiário está desligado. Ligue com @midgard enable bestiary.";
	else if (!sd->vars_ok || population_engine_is_population_pc(sd->id))
		out = "err|Personagem ainda carregando.";
	else if (verb == "list")
		out = list(sd);
	else if (verb == "cat")
		out = catalog();
	else if (verb == "maps")
		out = all_maps(sd);
	else if (verb == "get")
		out = details(sd, in);
	else
		out = verb == "claim" ? claim(sd) : "err|Pedido desconhecido.";
	ui_reply(fd, req.c_str(), out);
	return 0;
}

}  // namespace midgard
