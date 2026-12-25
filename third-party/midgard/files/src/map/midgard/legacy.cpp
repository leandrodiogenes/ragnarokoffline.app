// Midgard -- Legado de classes (DEC-21). Ver legacy.hpp.

#include "legacy.hpp"
#include "grupo.hpp"  // conta principal (contas ligadas, #797)

#include <algorithm>
#include <array>
#include <cstdlib>
#include <iterator>
#include <map>
#include <sstream>
#include <string>

#include <common/showmsg.hpp>
#include <common/sql.hpp>

#include "../clif.hpp"
#include "../map.hpp"
#include "../pc.hpp"
#include "../population_engine.hpp"
#include "../script.hpp"
#include "armario.hpp"
#include "board.hpp"
#include "compendium.hpp"
#include "midgard.hpp"
#include "observatory.hpp"
#include "powers.hpp"

namespace midgard {

namespace {

constexpr const char* MODULE = "legacy";
constexpr int32 RANKS = 5;

/// Segunda classe (e a inicial, onde o caminho não se divide), atributo e valor de D a S. Mesma ordem do LegadoWindow.js.
constexpr struct {
	uint64 job, first;
	int32 type, value[RANKS];
} PATHS[] = {
	{ MAPID_KNIGHT, 0, SP_STR, { 1, 2, 3, 4, 5 } },
	{ MAPID_CRUSADER, 0, SP_VIT, { 1, 2, 3, 4, 5 } },
	{ MAPID_WIZARD, 0, SP_INT, { 1, 2, 3, 4, 5 } },
	{ MAPID_SAGE, 0, SP_EMATK, { 3, 6, 9, 12, 15 } },
	{ MAPID_BLACKSMITH, 0, SP_BASE_ATK, { 3, 6, 9, 12, 15 } },
	{ MAPID_ALCHEMIST, 0, SP_MAXHPRATE, { 1, 1, 2, 2, 3 } },
	{ MAPID_PRIEST, 0, SP_MAXSPRATE, { 1, 2, 3, 4, 5 } },
	{ MAPID_MONK, 0, SP_DEF1, { 5, 10, 15, 20, 25 } },
	{ MAPID_HUNTER, 0, SP_DEX, { 1, 2, 3, 4, 5 } },
	{ MAPID_BARDDANCER, 0, SP_LUK, { 1, 2, 3, 4, 5 } },
	{ MAPID_ASSASSIN, 0, SP_AGI, { 1, 2, 3, 4, 5 } },
	{ MAPID_ROGUE, 0, SP_FLEE1, { 3, 6, 9, 12, 15 } },
	{ MAPID_STAR_GLADIATOR, 0, SP_HIT, { 3, 6, 9, 12, 15 } },
	{ MAPID_SOUL_LINKER, 0, SP_MDEF1, { 2, 4, 6, 8, 10 } },
	{ MAPID_KAGEROUOBORO, MAPID_NINJA, SP_FLEE1, { 3, 6, 9, 12, 15 } },
	{ MAPID_REBELLION, MAPID_GUNSLINGER, SP_CRITICAL, { 1, 2, 3, 4, 5 } },
	{ MAPID_SUPER_NOVICE, 0, SP_ALL_STATS, { 0, 1, 1, 2, 2 } },
	{ MAPID_SPIRIT_HANDLER, MAPID_SUMMONER, SP_MAXHPRATE, { 1, 1, 2, 2, 3 } },
};
constexpr int32 COUNT = static_cast<int32>(std::size(PATHS));
static_assert(COUNT == BOARD_PATHS);

struct s_config {
	std::array<int32, RANKS> level = { 90, 150, 200, 230, 260 }, dust = { 200, 400, 800, 1500, 3000 };
	std::array<int32, 2> exp = { 5, 100 };  ///< % por rank e máximo
};
s_config g_config;
bool g_on = false;
uint32 g_config_seen = UINT32_MAX;

struct s_path {
	int32 level = 0, claimed = 0;
	std::string who;
	bool dirty = false;
};
struct s_account {
	std::array<s_path, COUNT> paths;
	int32 top = 0;  ///< maior nível da conta, com qualquer classe
};
std::map<uint32, s_account> g_accounts;

bool active() {
	if (g_config_seen != config_version()) {
		g_config_seen = config_version();
		const s_config def;
		auto read = [](auto& list, const auto& base, const char* name) {
			for (size_t i = 0; i < list.size(); ++i)
				list[i] = static_cast<int32>(std::clamp<int64>(config_int(MODULE, (std::string(name) + std::to_string(i + 1)).c_str(), base[i]), 0, 1000000));
		};
		read(g_config.level, def.level, "lv_");
		read(g_config.dust, def.dust, "dust_");
		read(g_config.exp, def.exp, "exp_");
		g_on = ready() && config_int(MODULE, "enabled", 1) != 0;
	}
	return g_on;
}
int32 rank_of(int32 level) {
	int32 r = 0;
	while (r < RANKS && level >= g_config.level[r])
		++r;
	return r;
}
/// Só ASCII visível, sem aspas nem barra: vai para o SQL e para o JSON.
std::string clean(const char* in) {
	std::string out;
	for (; in != nullptr && *in != '\0'; ++in)
		out += *in < 0x20 || *in > 0x7e || *in == '"' || *in == '\\' || *in == '\'' ? '?' : *in;
	return out;
}
/// Guarda o maior nível. true = o caminho melhorou.
bool record(s_account& a, uint16 job, int32 level, const char* name) {
	a.top = std::max(a.top, level);
	const int32 p = legacy_path(job);
	if (p < 0 || level <= a.paths[p].level)
		return false;
	a.paths[p].level = level;
	a.paths[p].who = clean(name);
	a.paths[p].dirty = true;
	return true;
}
board_ranks ranks_of(const s_account& a) {
	board_ranks out;
	for (int32 i = 0; i < COUNT; ++i)
		out[i] = rank_of(a.paths[i].level);
	return out;
}
int32 total_ranks(const s_account& a) {
	int32 n = 0;
	for (const s_path& p : a.paths)
		n += rank_of(p.level);
	return n;
}
int32 exp_bonus(const s_account& a, const map_session_data& sd) {
	return static_cast<int32>(sd.status.base_level) < a.top ? std::min(g_config.exp[1], total_ranks(a) * g_config.exp[0]) : 0;
}
int64 owed(const s_account& a) {
	int64 dust = 0;
	for (const s_path& p : a.paths)
		for (int32 r = p.claimed; r < rank_of(p.level); ++r)
			dust += g_config.dust[r];
	return dust;
}
template <typename T> std::string numbers(const T& list) {
	std::string out;
	for (const auto& n : list)
		out += (out.empty() ? "" : ",") + std::to_string(n);
	return "[" + out + "]";
}

std::string list(map_session_data* sd) {
	const s_account& a = g_accounts[conta_de(*sd)];
	std::string paths, bonus;
	for (int32 i = 0; i < COUNT; ++i) {
		paths += (i ? ",[" : "[") + std::to_string(a.paths[i].level) + ",\"" + a.paths[i].who + "\"," + std::to_string(a.paths[i].claimed) + "]";
		bonus += (i ? "," : "") + numbers(PATHS[i].value);
	}
	return "ok|{\"paths\":[" + paths + "],\"bonus\":[" + bonus + "],\"lv\":" + numbers(g_config.level) + ",\"dust\":" + numbers(g_config.dust) + ",\"ranks\":" + std::to_string(total_ranks(a)) + ",\"exp\":" + numbers(g_config.exp)
		+ ",\"now\":" + std::to_string(exp_bonus(a, *sd)) + ",\"top\":" + std::to_string(a.top) + ",\"mine\":" + std::to_string(legacy_path(sd->status.class_)) + ",\"owed\":" + std::to_string(owed(a)) + ",\"admin\":" + (pc_get_group_level(sd) >= 99 ? "1," : "0,") + power_json() + "}";
}

/// Personagens que existem na conta, com a aparência (a do online, ao vivo).
std::string chars(map_session_data* sd) {
	if (SQL_ERROR == Sql_Query(mmysql_handle, "SELECT `char_id`, `class`, `base_level`, `job_level`, IF(`sex` = 'F', 0, 1), `hair`, `hair_color`, `clothes_color`, `body`, `weapon`, `shield`, `head_bottom`, `head_top`, `head_mid`, `robe`, `name` "
			"FROM `char` WHERE `account_id` IN (%s) ORDER BY `base_level` DESC, `char_id`", contas_sql(conta_de(*sd)).c_str())) {
		Sql_ShowDebug(mmysql_handle);
		return "err|Não consegui ler os personagens.";
	}
	std::string out;
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		std::array<int32, 15> v{};
		char* d = nullptr;
		for (size_t i = 0; i < v.size(); ++i) {
			Sql_GetData(mmysql_handle, i, &d, nullptr);
			v[i] = d != nullptr ? std::atoi(d) : 0;
		}
		Sql_GetData(mmysql_handle, v.size(), &d, nullptr);
		const mmo_charstatus& s = sd->status;
		if (static_cast<uint32>(v[0]) == s.char_id)
			v = { v[0], s.class_, static_cast<int32>(s.base_level), static_cast<int32>(s.job_level), s.sex == SEX_FEMALE ? 0 : 1, s.hair, s.hair_color, s.clothes_color, s.body, static_cast<int32>(s.weapon), static_cast<int32>(s.shield),
				static_cast<int32>(s.head_bottom), static_cast<int32>(s.head_top), static_cast<int32>(s.head_mid), static_cast<int32>(s.robe) };
		out += (out.empty() ? "[" : ",[") + std::to_string(legacy_path(static_cast<uint16>(v[1]))) + ",\"" + clean(d) + "\",\"" + clean(job_name(v[1])) + "\"," + numbers(v) + ",\"" + armario_pilha_de(static_cast<uint32>(v[0])) + "\"]";   // camadas do Armário (#1297)
	}
	Sql_FreeResult(mmysql_handle);
	return "ok|[" + out + "]";
}

/// Personagens da conta com o que a janela Personagens mostra (troca rápida, épico 32): slot, zeny, último mapa, HP/SP, atributos e
/// traits da 4ª classe. A lista da seleção não traz traits e chega incompleta com auto-login. O online vem ao vivo.
/// Linha: [[id, slot, classe, base, job, zeny, hp, hp máx, sp, sp máx, str, agi, vit, int, dex, luk, pow, sta, wis, spl, con, crt,
///          apagando, sexo, cabelo, cor do cabelo, cor da roupa, roupa, arma, escudo, baixo, topo, meio, capa], "mapa", "nome", "camadas do Armário"]
std::string roster(map_session_data* sd) {
	if (SQL_ERROR == Sql_Query(mmysql_handle, "SELECT `char_id`, `char_num`, `class`, `base_level`, `job_level`, `zeny`, `hp`, `max_hp`, `sp`, `max_sp`, "
			"`str`, `agi`, `vit`, `int`, `dex`, `luk`, `pow`, `sta`, `wis`, `spl`, `con`, `crt`, IF(`delete_date` > 0, 1, 0), IF(`sex` = 'F', 0, 1), "
			"`hair`, `hair_color`, `clothes_color`, `body`, `weapon`, `shield`, `head_bottom`, `head_top`, `head_mid`, `robe`, `last_map`, `name` "
			"FROM `char` WHERE `account_id` IN (%s) ORDER BY %s`account_id` <> %u, `char_num`", contas_sql(conta_de(*sd)).c_str(), ordem_sql(*sd).c_str(),
			conta_de(*sd))) {
		Sql_ShowDebug(mmysql_handle);
		return "err|Não consegui ler os personagens.";
	}
	std::string out;
	const bool ordem = !ordem_sql(*sd).empty();   // #816: com ordem, a vaga é a posição (a seleção usa a mesma)
	int64 pos = 0;
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		std::array<int64, 34> v{};
		char* d = nullptr;
		for (size_t i = 0; i < v.size(); ++i) {
			Sql_GetData(mmysql_handle, i, &d, nullptr);
			v[i] = d != nullptr ? std::atoll(d) : 0;
		}
		Sql_GetData(mmysql_handle, v.size(), &d, nullptr);
		const std::string map = clean(d);
		Sql_GetData(mmysql_handle, v.size() + 1, &d, nullptr);
		const std::string name = clean(d);
		const mmo_charstatus& s = sd->status;
		if (static_cast<uint32>(v[0]) == s.char_id) {
			const status_data& b = sd->battle_status;
			v = { v[0], s.slot, s.class_, s.base_level, s.job_level, s.zeny, b.hp, b.max_hp, b.sp, b.max_sp, s.str, s.agi, s.vit, s.int_, s.dex, s.luk,
				s.pow, s.sta, s.wis, s.spl, s.con, s.crt, v[22], s.sex == SEX_FEMALE ? 0 : 1, s.hair, s.hair_color, s.clothes_color, s.body, s.weapon, s.shield,
				s.head_bottom, s.head_top, s.head_mid, s.robe };
		}
		if (ordem)
			v[1] = pos;
		++pos;
		out += (out.empty() ? "[" : ",[") + numbers(v) + ",\"" + map + "\",\"" + name + "\",\"" + armario_pilha_de(static_cast<uint32>(v[0])) + "\"]";
	}
	Sql_FreeResult(mmysql_handle);
	return "ok|[" + out + "]";
}

std::string claim(map_session_data* sd) {
	s_account& a = g_accounts[conta_de(*sd)];
	const int64 dust = owed(a);
	if (dust <= 0)
		return "err|Nenhuma recompensa para receber.";
	std::string rows;
	for (int32 i = 0; i < COUNT; ++i)
		if (const int32 rank = rank_of(a.paths[i].level); rank > a.paths[i].claimed) {
			a.paths[i].claimed = rank;
			rows += (rows.empty() ? "(" : ",(") + std::to_string(conta_de(*sd)) + "," + std::to_string(i) + "," + std::to_string(a.paths[i].level) + ",'" + a.paths[i].who + "'," + std::to_string(rank) + ")";
		}
	const int64 reg = reference_uid(add_str("#MG_DUST"), 0), balance = pc_readaccountreg(sd, reg) + dust;
	pc_setaccountreg(sd, reg, balance);
	obs_workshop(*sd, "dust", "legacy", "", 1, dust);
	s_event e;
	e.operation_id = new_operation_id("legacy", sd->status.char_id);
	e.event_type = "legacy.claim";
	e.source = MODULE;
	fill_actor(e, sd);
	e.payload = "{\"dust\":" + std::to_string(dust) + ",\"dust_after\":" + std::to_string(balance) + ",\"ranks\":" + std::to_string(total_ranks(a)) + "}";
	// Só marca como recebido depois de o saldo do personagem ser salvo.
	e.after_sql = "INSERT INTO `midgard_legacy` (`account_id`, `path`, `level`, `who`, `claimed`) VALUES " + rows + " ON DUPLICATE KEY UPDATE `claimed` = GREATEST(`claimed`, VALUES(`claimed`))";
	value_save(sd, std::move(e));
	return "ok|" + std::to_string(dust);
}

}  // namespace

int32 legacy_path(uint16 job) {
	const uint64 id = pc_jobid2mapid(job);
	if (id == static_cast<uint64>(-1))
		return -1;
	const uint64 second = id & MAPID_SECONDMASK;
	for (int32 i = 0; i < COUNT; ++i)
		if (second == PATHS[i].job || (PATHS[i].first != 0 && second == PATHS[i].first))
			return i;
	return -1;
}

void legacy_renamed(uint32 account, const char* old_name, const char* new_name) {
	const std::string from = clean(old_name), to = clean(new_name);
	if (const auto it = g_accounts.find(account); it != g_accounts.end())
		for (s_path& p : it->second.paths)
			if (p.who == from)
				p.who = to;
	// clean() já tira aspas e barras: pode ir direto para o SQL.
	if (ready() && SQL_ERROR == Sql_Query(mmysql_handle, "UPDATE `midgard_legacy` SET `who` = '%s' WHERE `account_id` = %u AND `who` = '%s'", to.c_str(), account, from.c_str()))
		Sql_ShowDebug(mmysql_handle);
}

/// Tudo em memória desde o boot: o cálculo de status não pode consultar o banco.
void legacy_init() {
	g_accounts.clear();
	g_config_seen = UINT32_MAX;
	board_init();
	if (SQL_ERROR == Sql_QueryStr(mmysql_handle, "SELECT `account_id`, `path`, `level`, `who`, `claimed` FROM `midgard_legacy`")) {
		Sql_ShowDebug(mmysql_handle);
		return;
	}
	char* d[5] = {};
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		for (size_t i = 0; i < 5; ++i)
			Sql_GetData(mmysql_handle, i, &d[i], nullptr);
		const int32 p = std::atoi(d[1]);
		if (p < 0 || p >= COUNT)
			continue;
		s_account& a = g_accounts[std::strtoul(d[0], nullptr, 10)];
		a.paths[p].level = std::atoi(d[2]);
		a.paths[p].who = d[3] != nullptr ? d[3] : "";
		a.paths[p].claimed = std::atoi(d[4]);
		a.top = std::max(a.top, a.paths[p].level);
	}
	Sql_FreeResult(mmysql_handle);
	// Personagens que já existem (os das contas ligadas contam para a principal, #797).
	conta_principal(0);  // lê as contas ligadas antes: mesmo handle de SQL do laço abaixo
	if (SQL_ERROR == Sql_QueryStr(mmysql_handle, "SELECT `account_id`, `class`, `base_level`, `name` FROM `char`")) {
		Sql_ShowDebug(mmysql_handle);
		return;
	}
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		for (size_t i = 0; i < 4; ++i)
			Sql_GetData(mmysql_handle, i, &d[i], nullptr);
		record(g_accounts[conta_principal(std::strtoul(d[0], nullptr, 10))], static_cast<uint16>(std::atoi(d[1])), std::atoi(d[2]), d[3]);
	}
	Sql_FreeResult(mmysql_handle);
}

void legacy_flush() {
	if (!ready())
		return;
	std::string rows;
	for (const auto& [account, a] : g_accounts)
		for (int32 i = 0; i < COUNT; ++i)
			if (a.paths[i].dirty)
				rows += (rows.empty() ? "(" : ",(") + std::to_string(account) + "," + std::to_string(i) + "," + std::to_string(a.paths[i].level) + ",'" + a.paths[i].who + "',0)";
	if (rows.empty())
		return;
	if (SQL_ERROR == Sql_QueryStr(mmysql_handle, ("INSERT INTO `midgard_legacy` (`account_id`, `path`, `level`, `who`, `claimed`) VALUES " + rows
			+ " ON DUPLICATE KEY UPDATE `who` = IF(VALUES(`level`) > `level`, VALUES(`who`), `who`), `level` = GREATEST(`level`, VALUES(`level`))").c_str())) {
		Sql_ShowDebug(mmysql_handle);
		return;  // tenta de novo no próximo minuto
	}
	for (auto& [account, a] : g_accounts)
		for (s_path& p : a.paths)
			p.dirty = false;
}

void legacy_final() {
	legacy_flush();
	g_accounts.clear();
}

void legacy_bonus(map_session_data& sd) {
	if (!active() || population_engine_is_population_pc(sd.id))
		return;
	s_account& a = g_accounts[conta_de(sd)];
	const int32 mine = legacy_path(sd.status.class_), before = mine >= 0 ? rank_of(a.paths[mine].level) : 0;
	if (record(a, sd.status.class_, sd.status.base_level, sd.status.name))
		if (const int32 rank = rank_of(a.paths[mine].level); rank > before && sd.fd > 0 && sd.state.active) {
			int64 dust = 0;
			for (int32 r = before; r < rank; ++r)
				dust += g_config.dust[r];
			clif_displaymessage(sd.fd, ("@@event legado rank " + std::to_string(mine) + " " + std::to_string(rank) + " " + std::to_string(dust)).c_str());
		}
	for (int32 i = 0; i < COUNT; ++i)
		if (const int32 rank = rank_of(a.paths[i].level); rank > 0 && PATHS[i].value[rank - 1] > 0)
			give_bonus(sd, "legacy", PATHS[i].type, PATHS[i].value[rank - 1]);
	if (const int32 exp = exp_bonus(a, sd); exp > 0)
		give_bonus2(sd, "legacy", SP_EXP_ADDRACE, RC_ALL, exp);
	board_bonus(sd, ranks_of(a));
	power_bonus(sd, ranks_of(a));
}

bool legacy_ranks(const map_session_data& sd, board_ranks& out) {
	const auto found = active() && !population_engine_is_population_pc(sd.id) ? g_accounts.find(conta_de(sd)) : g_accounts.end();
	if (found != g_accounts.end())
		out = ranks_of(found->second);
	return found != g_accounts.end();
}

int32 legacy_level(const map_session_data& sd, int32 path) {
	const auto found = active() && !population_engine_is_population_pc(sd.id) ? g_accounts.find(conta_de(sd)) : g_accounts.end();
	return found == g_accounts.end() || path < 0 || path >= static_cast<int32>(COUNT) ? 0 : found->second.paths[path].level;
}
int32 legacy_rank_level(int32 rank) {
	active();   // relê a configuração se mudou
	return g_config.level[rank];
}

int32 legacy_ui(const int32 fd, map_session_data* sd, const char* message) {
	if (sd == nullptr || message == nullptr)
		return -1;
	std::istringstream in(message);
	std::string req, verb, arg, out;
	in >> req >> verb;
	if (in.fail() || req.size() > 15 || req.find_first_not_of("0123456789") != std::string::npos)
		return -1;
	in >> arg;
	if (!active())
		out = "err|O Legado está desligado. Ligue com @midgard enable legacy.";
	else if (!sd->vars_ok || population_engine_is_population_pc(sd->id))
		out = "err|Personagem ainda carregando.";
	else
		out = verb == "list" ? list(sd) : verb == "claim" ? claim(sd) : verb == "chars" ? chars(sd) : verb == "roster" ? roster(sd) : verb == "pcfg" || verb == "pset" ? power_ui(sd, verb, arg) : board_ui(sd, verb, arg, ranks_of(g_accounts[conta_de(*sd)]));
	ui_reply(fd, req.c_str(), out);
	return 0;
}

}  // namespace midgard
