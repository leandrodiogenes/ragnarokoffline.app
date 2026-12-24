// Midgard -- Bestiário (DEC-19) e Maestria de MVPs (DEC-20). Ver bestiary.hpp.

#include "bestiary.hpp"

#include <algorithm>
#include <array>
#include <cstdlib>
#include <cstring>
#include <ctime>
#include <map>
#include <set>
#include <sstream>
#include <string>
#include <vector>

#include <common/showmsg.hpp>
#include <common/sql.hpp>

#include "../autocaca/autocaca.hpp"
#include "../battle.hpp"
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
#include "compendium.hpp"
#include "bossnia.hpp"
#include "chefes.hpp"
#include "grupo.hpp"
#include "midgard.hpp"
#include "mobnovo.hpp"
#include "mobedit.hpp"
#include "observatory.hpp"

namespace midgard {

int32 drop_with_bonus(map_session_data* sd, const std::shared_ptr<s_mob_db>& mob, int32 rate) {
	return sd == nullptr || mob == nullptr || rate <= 0 ? rate : mob_getdroprate(sd, mob, rate, 100);
}

bool can_warp(map_session_data* sd, uint16 index) {
	const int16 m = map_mapindex2mapid(index);
	return m >= 0 && std::strcmp(mapindex_id2name(index), "bossnia_01") != 0 && (!map_getmapflag(m, MF_NOWARPTO) || pc_has_permission(sd, PC_PERM_WARP_ANYWHERE));
}
/// Quantos de cada monstro nascem em cada mapa, com os MVPs que o mod cacadas faz nascer ($@ccm_map$, $@ccm_mob).
/// Monstro criado no editor (#1048) só com `created`; o módulo que conta progresso escolhe os dele pelo mobnovo_counts (#1139).
std::map<uint16, std::map<uint32, uint32>> mob_spawns(bool created) {
	std::map<uint16, std::map<uint32, uint32>> out;
	for (const auto& [mob_id, list] : mob_spawn_data)
		if (mob_db.exists(mob_id) && (created || !mob_created(mob_id)))
			for (const spawn_info& s : list)
				out[s.mapindex][mob_id] += s.qty;
	const int64 mobs = add_str("$@ccm_mob"), maps = add_str("$@ccm_map$");
	for (uint32 i = 0; i < 2000; ++i) {
		const uint32 id = static_cast<uint32>(mapreg_readreg(reference_uid(mobs, i)));
		if (id == 0)
			break;
		const char* name = mapreg_readregstr(reference_uid(maps, i));
		if (const int16 m = name != nullptr ? map_mapname2mapid(name) : -1; m >= 0 && mob_db.exists(id) && (created || !mob_created(id)))
			++out[map_id2index(m)][id];
	}
	if (const int16 m = map_mapname2mapid("bossnia_01"); m >= 0)
		for (int32 id : bossnia_pool())
			if (created || !mob_created(static_cast<uint32>(id)))
				out[map_id2index(m)][id] = 1;
	return out;
}

namespace {

constexpr const char* MODULE = "bestiary";
constexpr int32 RANKS = 4, RACES = RC_DRAGON + 1, RACE_LEVELS = 5, MARKS = 6;
/// MVPs que só existem em instância ou por script de mapa (#132). Entram no catálogo sem mapa; a janela diz onde ficam (MvpLugares.js).
constexpr uint32 SCRIPTED[] = {
	1373, 1646, 1647, 1648, 1649, 1650, 1651, 1708, 1779, 1874, 1956, 1957, 1980, 2022, 2131, 2187, 2188, 2189, 2190, 2194,
	2235, 2236, 2237, 2238, 2239, 2240, 2241, 2319, 2475, 2476, 2529, 2532, 2533, 2534, 2535, 2942, 2996, 3000, 3029, 3073,
	3097, 3124, 3181, 3188, 3190, 3220, 3221, 3222, 3223, 3224, 3225, 3240, 3241, 3242, 3243, 3244, 3245, 3246, 3254, 3426,
	3427, 3428, 3429, 3430, 3450, 3473, 3621, 3628, 3658, 3659, 3757, 3758, 3796, 3804, 3810, 20273, 20277, 20340, 20346, 20620,
	20621, 20642, 20659, 20667, 20668, 20811, 20843, 21314, 21316, 21317, 21360, 21361, 21395, 21533
};
constexpr int32 POINTS[RANKS + 1] = { 0, 1, 3, 6, 10 };  ///< total no rank; MVP vale o triplo

struct s_config {
	std::array<int32, RANKS> kills[2] = { { 25, 200, 1000, 5000 }, { 1, 5, 20, 50 } };  ///< monstro, MVP
	std::array<int32, RANKS> dust[2] = { { 5, 15, 40, 100 }, { 10, 20, 40, 80 } };
	std::array<int32, RACE_LEVELS> race = { 10, 30, 60, 100, 150 };
	std::array<int32, MARKS> marks = { 100, 250, 500, 1000, 2000, 4000 };
	std::array<int32, 5> stars = { 15, 40, 80, 130, 180 };   ///< estrelas: dano contra chefes +1% a +5%
	std::array<int32, 4> variety = { 10, 25, 40, 60 };       ///< MVPs diferentes: dano recebido de chefes, SHIELD
	std::array<int32, 2> star = { 60, 20 };                  ///< segundos da estrela Veloz e dust por estrela
};
constexpr int32 SHIELD[5] = { 0, 1, 2, 3, 5 };
enum e_star : int32 { STAR_FAST = 1, STAR_ALIVE = 2, STAR_MANUAL = 4 };
s_config g_config;
bool g_on = false;
uint32 g_config_seen = UINT32_MAX;

struct s_entry {
	int64 kills = 0, pending = 0;  ///< pending = ainda não gravado
	int32 claimed = 0;
};
struct s_mvp {
	int32 stars = 0, claimed = 0;  ///< e_star; claimed = dust já recebido
	uint32 best = 0;               ///< melhor luta, em ms
	std::string who, first;        ///< personagem do recorde e dia do primeiro abate
};
struct s_account {
	std::map<uint32, s_entry> mobs;
	std::map<uint32, s_mvp> mvps;
	int32 total = 0, stars = 0, variety = 0;
	std::array<int32, RACES> race = {};
};
std::map<uint32, s_account> g_accounts;

/// Luta em andamento com um MVP.
struct s_fight {
	uint32 mob_id = 0;
	int16 m = -1;
	t_tick start = 0, last = 0;
	bool died = false, automatic = false;
};
std::map<int32, s_fight> g_fights;  ///< id do MVP no mapa
constexpr t_tick FIGHT_GAP = 30000;  ///< sem dano por este tempo e com o MVP recuperado, a luta recomeça
int32 count_stars(int32 mask) {
	return (mask & 1) + (mask >> 1 & 1) + (mask >> 2 & 1);
}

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
/// Criado no editor e fora do Bestiário: não conta, não aparece e não soma pontos. Os abates ficam guardados para quando voltar.
bool hidden(uint32 mob_id) {
	return !mobnovo_counts(mob_id, 'b');
}
std::map<uint16, std::map<uint32, uint32>> listed_spawns() {
	auto out = mob_spawns(true);
	for (auto it = out.begin(); it != out.end();) {
		for (auto m = it->second.begin(); m != it->second.end();)
			m = hidden(m->first) ? it->second.erase(m) : std::next(m);
		it = it->second.empty() ? out.erase(it) : std::next(it);
	}
	return out;
}
void recount(s_account& a) {
	a.total = 0;
	a.race.fill(0);
	a.stars = a.variety = 0;
	for (const auto& [id, v] : a.mvps)
		a.stars += hidden(id) ? 0 : count_stars(v.stars);
	for (const auto& [id, e] : a.mobs)
		if (const std::shared_ptr<s_mob_db> mob = mob_db.find(id); mob != nullptr && !hidden(id)) {
			a.variety += is_mvp(*mob) && e.kills > 0 ? 1 : 0;
			const int32 p = points_of(rank_of(e.kills, is_mvp(*mob)), is_mvp(*mob));
			a.total += p;
			if (const int32 race = mobedit_original_race(*mob); race >= 0 && race < RACES)   // editar a raça não muda os pontos (DEC-42)
				a.race[race] += p;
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
		read(g_config.stars, def.stars, "st_");
		read(g_config.variety, def.variety, "vt_");
		read(g_config.star, def.star, "star_");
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
	for (const auto& [id, v] : a.mvps)
		dust += hidden(id) ? 0 : static_cast<int64>(count_stars(v.stars & ~v.claimed)) * g_config.star[1];
	for (const auto& [id, e] : a.mobs)
		if (const std::shared_ptr<s_mob_db> mob = mob_db.find(id); mob != nullptr && !hidden(id))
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
std::string list(map_session_data* sd) {
	const s_account& a = g_accounts[conta_de(*sd)];
	std::string kills;
	for (const auto& [id, e] : a.mobs)
		if (!hidden(id))
			kills += (kills.empty() ? "[" : ",[") + std::to_string(id) + "," + std::to_string(e.kills) + "," + std::to_string(e.claimed) + "]";
	std::string mvps;
	for (const auto& [id, v] : a.mvps)
		if (!hidden(id))
			mvps += (mvps.empty() ? "[" : ",[") + std::to_string(id) + "," + std::to_string(v.stars) + "," + std::to_string(v.best) + ",\"" + v.who + "\",\"" + v.first + "\"]";
	return "ok|{\"mvps\":[" + mvps + "],\"stars\":" + std::to_string(a.stars) + ",\"variety\":" + std::to_string(a.variety) + ",\"st\":" + numbers(g_config.stars) + ",\"vt\":" + numbers(g_config.variety)
		+ ",\"star\":" + numbers(g_config.star) + ",\"kills\":[" + kills + "],\"total\":" + std::to_string(a.total) + ",\"race\":" + numbers(a.race) + ",\"level\":" + std::to_string(sd->status.base_level) + ",\"dust\":" + std::to_string(owed(a))
		+ ",\"c\":" + numbers(g_config.kills[0]) + ",\"m\":" + numbers(g_config.kills[1]) + ",\"dc\":" + numbers(g_config.dust[0]) + ",\"dm\":" + numbers(g_config.dust[1])
		+ ",\"rt\":" + numbers(g_config.race) + ",\"gt\":" + numbers(g_config.marks) + "}";
}

/// Monstros que contam para o Bestiário: os que nascem em mapa (com a Bossnia), os de script e os criados. monstro -> mapas
std::map<uint32, int32> counted_mobs() {
	std::map<uint32, int32> all;
	for (const auto& [index, mobs] : listed_spawns())
		for (const auto& [id, qty] : mobs)
			++all[id];
	for (const uint32 id : SCRIPTED)
		all.try_emplace(id, 0);
	for (const uint32 id : mobnovo_counting('b'))   // sem mapa ainda (#1139)
		all.try_emplace(id, 0);
	return all;
}
std::string catalog_row(uint32 id, const s_mob_db& mob, int32 count) {
	return "[" + std::to_string(id) + ",\"" + clean(mob.jname) + "\"," + std::to_string(mob.lv) + "," + std::to_string(mob.status.race) + "," + std::to_string(mob.status.def_ele) + ","
		+ std::to_string(mob.status.ele_lv) + "," + std::to_string(mob.status.size) + (is_mvp(mob) ? ",1," : ",0,") + std::to_string(count) + "]";
}
std::string catalog() {
	std::string out;
	for (const auto& [id, count] : counted_mobs())
		if (const std::shared_ptr<s_mob_db> mob = mob_db.find(id); mob != nullptr)
			out += (out.empty() ? "" : ",") + catalog_row(id, *mob, count);
	return "ok|[" + out + "]";
}
/// #778: o resto do mob_db, que não nasce em lugar nenhum (invocados, de evento, de quest). Não conta abate nem ponto: a janela
/// mostra como banco de dados. Pedido à parte (`catdb`), só quando o jogador escolhe ver ou busca: o catálogo normal não cresce.
std::string catalog_db() {
	const std::map<uint32, int32> counted = counted_mobs();
	std::string out;
	for (const auto& [id, mob] : mob_db)
		if (mob != nullptr && counted.find(id) == counted.end() && !hidden(id) && !mob->jname.empty())
			out += (out.empty() ? "" : ",") + catalog_row(id, *mob, 0);
	return "ok|[" + out + "]";
}

std::string all_maps(map_session_data* sd) {
	std::string out;
	for (const auto& [index, mobs] : listed_spawns()) {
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
	// [item, chance em 0,001%, 0, chance com os bônus do personagem]; o prêmio de MVP não leva bônus de drop.
	auto drops = [sd, &mob](const std::vector<std::shared_ptr<s_mob_drop>>& list, bool bonus) {
		std::string out;
		for (const std::shared_ptr<s_mob_drop>& d : list)
			if (d != nullptr && d->nameid != 0 && d->rate > 0)
				out += (out.empty() ? "[" : ",[") + std::to_string(d->nameid) + "," + std::to_string(d->rate * 10) + ",0,"
					+ std::to_string((bonus ? drop_with_bonus(sd, mob, d->rate) : d->rate) * 10) + "]";
		return "[" + out + "]";
	};
	std::map<t_itemid, std::pair<uint32, int32>> extra;  // drop de mapa: maior chance e em quantos mapas
	std::string maps;
	for (const auto& [index, mobs] : mob_spawns(mob_created(id))) {   // a ficha de um criado abre também no Atlas e nas Caçadas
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
	return "ok|{" + out + "\"atk\":[" + std::to_string(s.rhw.atk) + "," + std::to_string(s.rhw.atk2) + "],\"matk\":[" + std::to_string(s.matk_min) + "," + std::to_string(s.matk_max) + "],\"drops\":" + drops(mob->dropitem, true) + ",\"mvp\":" + drops(mob->mvpitem, false) + ",\"extra\":[" + more + "],\"maps\":[" + maps + "]}";
}

std::string claim(map_session_data* sd) {
	s_account& a = g_accounts[conta_de(*sd)];
	const int64 dust = owed(a);
	if (dust <= 0)
		return "err|Nenhuma recompensa para receber.";
	std::string rows;
	for (auto& [id, e] : a.mobs)
		if (const std::shared_ptr<s_mob_db> mob = mob_db.find(id); mob != nullptr)
			if (const int32 rank = rank_of(e.kills, is_mvp(*mob)); rank > e.claimed && !hidden(id)) {
				e.claimed = rank;
				rows += (rows.empty() ? "(" : ",(") + std::to_string(conta_de(*sd)) + "," + std::to_string(id) + ",0," + std::to_string(rank) + ")";
			}
	std::string stars;
	for (auto& [id, v] : a.mvps)
		if ((v.stars & ~v.claimed) && !hidden(id)) {
			v.claimed = v.stars;
			stars += (stars.empty() ? "" : ",") + std::to_string(id);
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
	if (!rows.empty())
		e.after_sql = "INSERT INTO `midgard_bestiary` (`account_id`, `mob_id`, `kills`, `claimed`) VALUES " + rows + " ON DUPLICATE KEY UPDATE `claimed` = GREATEST(`claimed`, VALUES(`claimed`))";
	if (!stars.empty()) {
		s_event s = e;
		s.operation_id = new_operation_id("bestiary", sd->status.char_id);
		s.event_type = "bestiary.stars";
		s.payload = "{\"mvps\":[" + stars + "]}";
		s.after_sql = "UPDATE `midgard_mvp` SET `claimed` = `stars` WHERE `account_id` = " + std::to_string(conta_de(*sd)) + " AND `mob_id` IN (" + stars + ")";
		value_save(sd, std::move(s));
	}
	value_save(sd, std::move(e));
	return "ok|" + std::to_string(dust);
}

}  // namespace

void bestiary_renamed(uint32 account, const char* old_name, const char* new_name) {
	// Mesma limpeza do recorde (bestiary_kill): só ASCII visível, sem aspas nem barra.
	auto clean = [](const char* in) {
		std::string out;
		for (; in != nullptr && *in != '\0'; ++in)
			out += static_cast<unsigned char>(*in) < 0x20 || static_cast<unsigned char>(*in) > 0x7e || *in == '"' || *in == '\\' || *in == '\'' ? '?' : *in;
		return out;
	};
	const std::string from = clean(old_name), to = clean(new_name);
	if (const auto it = g_accounts.find(account); it != g_accounts.end())
		for (auto& [id, v] : it->second.mvps)
			if (v.who == from)
				v.who = to;
	if (ready() && SQL_ERROR == Sql_Query(mmysql_handle, "UPDATE `midgard_mvp` SET `best_char` = '%s' WHERE `account_id` = %u AND `best_char` = '%s'", to.c_str(), account, from.c_str()))
		Sql_ShowDebug(mmysql_handle);
}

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
	if (SQL_ERROR == Sql_QueryStr(mmysql_handle, "SELECT `account_id`, `mob_id`, `stars`, `claimed`, `best_ms`, `best_char`, DATE_FORMAT(`first_at`, '%Y-%m-%d') FROM `midgard_mvp`")) {
		Sql_ShowDebug(mmysql_handle);
		return;
	}
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		char* d[7] = {};
		for (size_t i = 0; i < 7; ++i)
			Sql_GetData(mmysql_handle, i, &d[i], nullptr);
		s_mvp& v = g_accounts[std::strtoul(d[0], nullptr, 10)].mvps[std::strtoul(d[1], nullptr, 10)];
		v.stars = std::atoi(d[2]);
		v.claimed = std::atoi(d[3]);
		v.best = static_cast<uint32>(std::strtoul(d[4], nullptr, 10));
		v.who = d[5] != nullptr ? d[5] : "";
		v.first = d[6] != nullptr ? d[6] : "";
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
	g_fights.clear();
}

bool bestiary_lists(int32 mob_id) {
	// Montado no primeiro abate, com os NPCs já carregados. Os mapas não mudam com o servidor no ar.
	static const std::set<uint32> listed = [] {
		std::set<uint32> out(std::begin(SCRIPTED), std::end(SCRIPTED));
		for (const auto& [index, mobs] : mob_spawns())
			for (const auto& [id, count] : mobs)
				out.insert(id);
		return out;
	}();
	return listed.count(static_cast<uint32>(mob_id)) > 0;
}

bool natural_spawn(const mob_data& md) {
	return md.spawn != nullptr || bossnia_counts(md) || std::strcmp(md.npc_event, "cacadas_mvp::OnMvpDead") == 0;
}

/// Vale para o Bestiário: nasceu no mapa, ou é MVP criado pelo script de uma instância, mapa ou evento (DEC-28).
/// Chefe das Caçadas fica de fora; Bloody Branch, @summon e escravos não têm evento de script.
static bool counted_spawn(const mob_data& md) {
	if (hidden(static_cast<uint32>(md.mob_id)))   // criado no editor e fora do Bestiário (#1139)
		return false;
	return natural_spawn(md) || (md.npc_event[0] != '\0' && md.master_id == 0 && md.get_bosstype() == BOSSTYPE_MVP && std::strncmp(md.npc_event, "cacadas_", 8) != 0);
}

/// #473: só mvp_end apagava a luta, e ele só roda quando o MVP morre. MVP que some sem morrer (instância destruída, arena
/// da Bossnia limpa, despawn) deixava a entrada para sempre. No máximo uma vez por minuto: sai a luta cujo MVP não existe
/// mais (ou é outro monstro no mesmo id) e a parada há mais de 30 min (se voltarem a bater, a luta recomeça do zero).
static void prune_fights(t_tick now) {
	static t_tick last = 0;
	if (last != 0 && DIFF_TICK(now, last) < 60000)
		return;
	last = now;
	for (auto it = g_fights.begin(); it != g_fights.end();) {
		const mob_data* md = map_id2md(it->first);
		if (md == nullptr || md->mob_id != it->second.mob_id || DIFF_TICK(now, it->second.last) > 30 * 60 * 1000)
			it = g_fights.erase(it);
		else
			++it;
	}
}

/// Dano num MVP: começa ou continua a luta. `damage` já saiu do HP.
void mvp_hit(const mob_data& md, block_list* src, int64 damage) {
	if (damage <= 0 || src == nullptr || src->id == md.id || !counted_spawn(md) || !active())
		return;
	block_list* master = battle_get_master(src);
	map_session_data* sd = BL_CAST(BL_PC, master != nullptr ? master : src);
	if (sd != nullptr && population_engine_is_population_pc(sd->id))
		sd = population_engine_companion_loot_owner(sd);
	if (sd == nullptr)
		return;
	const t_tick now = gettick();
	prune_fights(now);
	s_fight& f = g_fights[md.id];
	if (f.start == 0 || f.mob_id != md.mob_id || (DIFF_TICK(now, f.last) > FIGHT_GAP && static_cast<int64>(md.status.hp) + damage >= static_cast<int64>(md.status.max_hp) / 100 * 99)) {
		f = {};
		f.mob_id = md.mob_id;
		f.m = md.m;
		f.start = now;
	}
	f.last = now;
	f.automatic = f.automatic || autocaca_is_hunting(sd->status.char_id);
}

/// Personagem do jogador caiu: as lutas em andamento no mapa perdem a estrela "Sem cair".
void mvp_player_dead(const map_session_data& sd) {
	if (!population_engine_is_population_pc(sd.id)) {
		prune_fights(gettick());
		for (auto& [id, f] : g_fights)
			f.died = f.died || (f.m == sd.m && DIFF_TICK(gettick(), f.last) <= FIGHT_GAP);
	}
}

/// Fim da luta, com qualquer desfecho. Grava estrelas e recorde de quem levou o abate.
static void mvp_end(const mob_data& md, map_session_data* sd, bool counts) {
	const auto found = g_fights.find(md.id);
	if (found == g_fights.end())
		return;
	const s_fight f = found->second;
	g_fights.erase(found);
	if (!counts || sd == nullptr || f.mob_id != md.mob_id)
		return;
	s_account& a = g_accounts[conta_de(*sd)];
	s_mvp& v = a.mvps[md.mob_id];
	const uint32 ms = static_cast<uint32>(std::max<t_tick>(1, DIFF_TICK(gettick(), f.start)));
	const int32 mask = (ms <= static_cast<uint32>(g_config.star[0]) * 1000 ? STAR_FAST : 0) | (f.died ? 0 : STAR_ALIVE)
		| (f.automatic || autocaca_is_hunting(sd->status.char_id) ? 0 : STAR_MANUAL);
	const int32 fresh = mask & ~v.stars;
	const bool first = v.best == 0, record = first || ms < v.best;
	v.stars |= mask;
	if (record) {
		v.best = ms;
		v.who.clear();
		for (const char c : std::string(sd->status.name))  // vai para o SQL e para o JSON
			v.who += static_cast<unsigned char>(c) < 0x20 || static_cast<unsigned char>(c) > 0x7e || c == '"' || c == '\\' || c == '\'' ? '?' : c;
	}
	if (v.first.empty()) {
		const std::time_t t = std::time(nullptr);
		char day[16] = "";
		std::strftime(day, sizeof(day), "%Y-%m-%d", std::gmtime(&t));
		v.first = day;
	}
	const std::string stars = std::to_string(v.stars), best = std::to_string(v.best);
	if (SQL_ERROR == Sql_QueryStr(mmysql_handle, ("INSERT INTO `midgard_mvp` (`account_id`, `mob_id`, `stars`, `claimed`, `best_ms`, `best_char`, `first_at`) VALUES (" + std::to_string(conta_de(*sd)) + "," + std::to_string(md.mob_id)
			+ "," + stars + ",0," + best + ",'" + v.who + "',UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE `stars` = " + stars + ", `best_ms` = " + best + ", `best_char` = '" + v.who + "'").c_str()))
		Sql_ShowDebug(mmysql_handle);
	const int32 before = level_of(g_config.stars, a.stars);
	recount(a);
	if (sd->fd > 0 && (fresh != 0 || (record && !first)))
		clif_displaymessage(sd->fd, ("@@event bestiario mvp " + std::to_string(md.mob_id) + " " + std::to_string(fresh) + " " + std::to_string(ms) + (record && !first ? " 1 " : " 0 ") + std::to_string(count_stars(fresh) * g_config.star[1])).c_str());
	if (level_of(g_config.stars, a.stars) != before && sd->state.active)
		status_calc_pc(sd, SCO_NONE);
}

void bestiary_kill(const mob_data& md, map_session_data* sd, bool counts) {
	// Conta e encerra a luta; `counts` falso = morte por comando ou script.
	if (md.get_bosstype() == BOSSTYPE_MVP)
		mvp_end(md, sd, counts && sd != nullptr && counted_spawn(md) && active() && !population_engine_is_population_pc(sd->id));
	if (counts)
		bestiary_kill(md, sd);
}

void bestiary_kill(const mob_data& md, map_session_data* sd) {
	if (sd == nullptr || !counted_spawn(md) || !active() || population_engine_is_population_pc(sd->id))
		return;
	const std::shared_ptr<s_mob_db> mob = mob_db.find(md.mob_id);
	if (mob == nullptr)
		return;
	s_account& a = g_accounts[conta_de(*sd)];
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
	const int32 variety = level_of(g_config.variety, a.variety);
	recount(a);
	bool better = level_of(g_config.marks, a.total) != marks || level_of(g_config.variety, a.variety) != variety;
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
	const auto found = g_accounts.find(conta_de(sd));
	if (found == g_accounts.end())
		return;
	const s_account& a = found->second;
	for (int32 r = 0; r < RACES; ++r)
		if (const int32 n = level_of(g_config.race, a.race[r]); n > 0) {
			give_bonus2(sd, "bestiary", SP_ADDRACE, r, n);
			give_bonus2(sd, "bestiary", SP_MAGIC_ADDRACE, r, n);
		}
	if (const int32 n = level_of(g_config.stars, a.stars); n > 0) {
		give_bonus2(sd, "mvp", SP_ADDCLASS, CLASS_BOSS, n);
		give_bonus2(sd, "mvp", SP_MAGIC_ADDCLASS, CLASS_BOSS, n);
	}
	if (const int32 n = level_of(g_config.variety, a.variety); n > 0)
		give_bonus2(sd, "mvp", SP_SUBCLASS, CLASS_BOSS, SHIELD[n]);
	// 1 HP +1%, 2 ATK e MATK +10, 3 atributos +2, 4 HP e SP +3%, 5 ATK e MATK +30, 6 atributos +5. O maior substitui o menor.
	const int32 n = level_of(g_config.marks, a.total);
	if (n >= 1)
		give_bonus(sd, "bestiary", SP_MAXHPRATE, n >= 4 ? 3 : 1);
	if (n >= 4)
		give_bonus(sd, "bestiary", SP_MAXSPRATE, 3);
	if (n >= 2) {
		give_bonus(sd, "bestiary", SP_BASE_ATK, n >= 5 ? 30 : 10);
		give_bonus(sd, "bestiary", SP_EMATK, n >= 5 ? 30 : 10);
	}
	if (n >= 3)
		give_bonus(sd, "bestiary", SP_ALL_STATS, n >= 6 ? 5 : 2);
}

s_bestiary_rank bestiary_rank(uint32 account_id, uint32 mob_id) {
	s_bestiary_rank out;
	const std::shared_ptr<s_mob_db> mob = mob_db.find(mob_id);
	if (mob == nullptr || !active() || hidden(mob_id))
		return out;
	const bool mvp = is_mvp(*mob);
	if (const auto a = g_accounts.find(account_id); a != g_accounts.end())
		if (const auto e = a->second.mobs.find(mob_id); e != a->second.mobs.end())
			out.kills = e->second.kills;
	out.rank = rank_of(out.kills, mvp);
	out.next = out.rank < RANKS ? g_config.kills[mvp][out.rank] : 0;
	return out;
}

bool bestiary_on() { return active(); }

void bestiary_created_changed() {
	if (!active())
		return;
	for (auto& [id, a] : g_accounts)
		recount(a);
	s_mapiterator* it = mapit_getallusers();
	for (auto* sd = reinterpret_cast<map_session_data*>(mapit_first(it)); mapit_exists(it); sd = reinterpret_cast<map_session_data*>(mapit_next(it)))
		if (sd->state.active && !population_engine_is_population_pc(sd->id))
			status_calc_pc(sd, SCO_NONE);
	mapit_free(it);
}

std::vector<s_bestiary_owned> bestiary_owned(uint32 account_id) {
	std::vector<s_bestiary_owned> out;
	if (!active())
		return out;
	const auto a = g_accounts.find(account_id);
	if (a == g_accounts.end())
		return out;
	for (const auto& [id, e] : a->second.mobs) {
		const std::shared_ptr<s_mob_db> mob = mob_db.find(id);
		if (mob == nullptr || e.kills <= 0 || hidden(id))
			continue;
		s_bestiary_owned o;
		o.mob_id = id;
		o.kills = e.kills;
		o.rank = rank_of(e.kills, is_mvp(*mob));
		o.next = o.rank < RANKS ? g_config.kills[is_mvp(*mob)][o.rank] : 0;
		out.push_back(o);
	}
	return out;
}

std::string bestiary_target(const map_session_data& sd, const mob_data& md) {
	const bool mvp = is_mvp(*md.db);
	int32 rank = 0;
	if (active() && !hidden(static_cast<uint32>(md.mob_id)))
		if (const auto a = g_accounts.find(conta_de(sd)); a != g_accounts.end())
			if (const auto e = a->second.mobs.find(md.mob_id); e != a->second.mobs.end())
				rank = rank_of(e->second.kills, mvp);
	const int64 hp = md.status.hp, max = md.status.max_hp;
	const int32 band = hp * 4 > max * 3 ? 4 : hp * 2 > max ? 3 : hp * 4 > max ? 2 : 1;
	std::string out;
	for (const int64 n : { static_cast<int64>(md.id), static_cast<int64>(md.mob_id), static_cast<int64>(md.level), static_cast<int64>(mvp), static_cast<int64>(rank),
			static_cast<int64>(band), rank > 0 ? hp : 0, rank > 0 ? max : 0 })
		out += std::to_string(n) + " ";
	return out + md.name;
}

int32 bestiary_ui(const int32 fd, map_session_data* sd, const char* message) {
	if (sd == nullptr || message == nullptr)
		return -1;
	std::istringstream in(message);
	std::string req, verb, out;
	in >> req >> verb;
	if (in.fail() || req.size() > 15 || req.find_first_not_of("0123456789") != std::string::npos)
		return -1;
	if (!sd->vars_ok || population_engine_is_population_pc(sd->id))
		out = "err|Personagem ainda carregando.";
	else if (verb == "chefes")
		out = chefes_list(sd);  // #405: base única de chefes; não depende do Bestiário ligado
	else if (verb == "chefe-set") {  // #411: o jogador indica ou tira um chefe
		uint32 mob = 0;
		int32 mode = -1;
		in >> mob >> mode;
		out = in.fail() ? "err|Pedido inválido." : chefe_set(sd, mob, mode);
	}
	else if (!active())
		out = "err|O Bestiário está desligado. Ligue com @midgard enable bestiary.";
	else if (verb == "list")
		out = list(sd);
	else if (verb == "catdb")
		out = catalog_db();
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
