// Midgard -- Observatório: coleta (F1). Contrato em observatory.hpp.
// Os ganchos só somam em memória; a gravação é em lote, a cada minuto e ao desligar. Se o
// servidor cair, perde-se no máximo o último minuto de medição.

#include "observatory.hpp"

#include <ctime>
#include <map>
#include <string>
#include <tuple>

#include <common/showmsg.hpp>
#include <common/sql.hpp>
#include <common/timer.hpp>

#include "../autocaca/autocaca.hpp"
#include "../log.hpp"
#include "../map.hpp"
#include "../mob.hpp"
#include "../npc.hpp"
#include "../pc.hpp"
#include "../population_engine.hpp"
#include "../script.hpp"
#include "midgard.hpp"

namespace midgard {

namespace {

constexpr t_tick TICK_INTERVAL = 60 * 1000;
constexpr size_t MAX_ROWS = 50000;   ///< teto em memória se o banco parar de aceitar
constexpr t_tick SLOW_FLUSH = 200;   ///< ms; acima disso avisa no log (a gravação segura o servidor)

// hora, conta, personagem, métrica, tipo, detalhe, mapa, automático
using key_t_ = std::tuple<std::string, uint32, uint32, std::string, std::string, std::string, std::string, bool>;

struct s_sum {
	int64 qty = 0, in = 0, out = 0;
};

std::map<key_t_, s_sum> g_rows;
bool g_on = false;
bool g_timer = false;
bool g_full_warned = false;
int32 g_kill_ignore = 0;

std::string current_hour() {
	std::time_t t = std::time(nullptr);
	std::tm tm{};
#ifdef _WIN32
	gmtime_s(&tm, &t);
#else
	gmtime_r(&t, &tm);
#endif
	char buf[24];
	std::strftime(buf, sizeof(buf), "%Y-%m-%d %H:00:00", &tm);
	return buf;
}

/// Só ASCII visível, sem aspas nem barra: o texto vai direto para o SQL.
std::string clean(const char* in, size_t max) {
	std::string out;
	for (; in != nullptr && *in != '\0' && out.size() < max; ++in)
		out += (*in >= 0x20 && *in <= 0x7e && *in != '\'' && *in != '\\') ? *in : '?';
	return out;
}

void add(const map_session_data& sd, const char* metric, const char* kind, const std::string& detail, int64 qty, int64 amount) {
	key_t_ key{ current_hour(), sd.status.account_id, sd.status.char_id, metric, kind, detail,
		clean(map_mapid2mapname(sd.m), 16), autocaca_is_hunting(sd.status.char_id) };
	auto it = g_rows.find(key);
	if (it == g_rows.end()) {
		if (g_rows.size() >= MAX_ROWS) {
			if (!g_full_warned)
				ShowWarning("Midgard: Observatório com %u linhas sem gravar; novas combinações estão sendo ignoradas.\n", static_cast<uint32>(MAX_ROWS));
			g_full_warned = true;
			return;
		}
		it = g_rows.emplace(std::move(key), s_sum{}).first;
	}
	it->second.qty += qty;
	if (amount > 0)
		it->second.in += amount;
	else
		it->second.out -= amount;
}

bool counts(const map_session_data& sd) {
	return g_on && !population_engine_is_population_pc(sd.id);
}

const char* type_name(uint32 type) {
	switch (type) {
		case LOG_TYPE_TRADE:            return "trade";
		case LOG_TYPE_VENDING:          return "vending";
		case LOG_TYPE_PICKDROP_PLAYER:  return "pickup";
		case LOG_TYPE_PICKDROP_MONSTER: return "monster";
		case LOG_TYPE_NPC:              return "npc_shop";
		case LOG_TYPE_SCRIPT:           return "script";
		case LOG_TYPE_STEAL:            return "steal";
		case LOG_TYPE_CONSUME:          return "consume";
		case LOG_TYPE_PRODUCE:          return "craft";
		case LOG_TYPE_MVP:              return "mvp";
		case LOG_TYPE_COMMAND:          return "gm";
		case LOG_TYPE_STORAGE:          return "storage";
		case LOG_TYPE_GSTORAGE:         return "gstorage";
		case LOG_TYPE_MAIL:             return "mail";
		case LOG_TYPE_AUCTION:          return "auction";
		case LOG_TYPE_BUYING_STORE:     return "buying_store";
		case LOG_TYPE_CASH:             return "cash_shop";
		case LOG_TYPE_BANK:             return "bank";
		case LOG_TYPE_QUEST:            return "quest";
		case LOG_TYPE_BARTER:           return "barter";
		default:                        return "other";
	}
}

/// Quem está por trás de uma transação de script: o NPC, ou "item:<id>" (caixa, consumível).
std::string script_source(const map_session_data& sd, uint32 type) {
	if (type != LOG_TYPE_SCRIPT || sd.st == nullptr)
		return "";
	if (fake_nd != nullptr && sd.st->oid == fake_nd->id)
		return "item:" + std::to_string(sd.itemid);
	npc_data* nd = map_id2nd(sd.st->oid);
	return nd != nullptr ? clean(nd->exname, 64) : "";
}

TIMER_FUNC(observatory_timer) {
	if (g_on) {
		s_mapiterator* iter = mapit_getallusers();
		for (map_session_data* sd = reinterpret_cast<map_session_data*>(mapit_first(iter)); mapit_exists(iter);
				sd = reinterpret_cast<map_session_data*>(mapit_next(iter)))
			if (sd != nullptr && counts(*sd))
				add(*sd, "online", "", "", 1, 0);
		mapit_free(iter);
	}
	observatory_flush();
	return 0;
}

}  // namespace

// ------------------------------------------------------------------ ciclo de vida

void observatory_config() {
	g_on = enabled("observatory");
}

void observatory_init() {
	observatory_config();
	if (!g_timer) {
		add_timer_func_list(observatory_timer, "midgard_observatory_timer");
		add_timer_interval(gettick() + TICK_INTERVAL, observatory_timer, 0, 0, TICK_INTERVAL);
		g_timer = true;
	}
}

void observatory_final() {
	observatory_flush();
	g_rows.clear();
	g_on = false;
}

size_t observatory_flush() {
	if (!ready() || g_rows.empty())
		return 0;
	const t_tick start = gettick_nocache();
	size_t sent = 0;
	constexpr size_t BATCH = 300;
	// Um INSERT por lote (atômico no InnoDB): só sai da memória o que o banco aceitou.
	while (!g_rows.empty()) {
		std::string sql = "INSERT INTO `midgard_metric_hour` (`hour`, `account_id`, `char_id`, `metric`, `kind`, `detail`, `map`, `auto`,"
			" `qty`, `amount_in`, `amount_out`) VALUES ";
		auto it = g_rows.begin();
		size_t n = 0;
		for (; it != g_rows.end() && n < BATCH; ++it, ++n) {
			const auto& [hour, account, chr, metric, kind, detail, map, hunting] = it->first;
			sql += (n ? ",('" : "('") + hour + "'," + std::to_string(account) + "," + std::to_string(chr) + ",'" + metric + "','" + kind
				+ "','" + detail + "','" + map + "'," + (hunting ? "1" : "0") + "," + std::to_string(it->second.qty) + ","
				+ std::to_string(it->second.in) + "," + std::to_string(it->second.out) + ")";
		}
		sql += " ON DUPLICATE KEY UPDATE `qty` = `qty` + VALUES(`qty`), `amount_in` = `amount_in` + VALUES(`amount_in`),"
			" `amount_out` = `amount_out` + VALUES(`amount_out`)";
		if (SQL_ERROR == Sql_QueryStr(mmysql_handle, sql.c_str())) {
			Sql_ShowDebug(mmysql_handle);
			break;  // fica na memória e tenta de novo no próximo minuto
		}
		g_rows.erase(g_rows.begin(), it);
		sent += n;
		g_full_warned = false;
	}
	const t_tick ms = DIFF_TICK(gettick_nocache(), start);
	if (ms > SLOW_FLUSH)
		ShowWarning("Midgard: gravar %u linhas do Observatório levou %d ms.\n", static_cast<uint32>(sent), static_cast<int32>(ms));
	return sent;
}

// ------------------------------------------------------------------ ganchos

void obs_zeny(const map_session_data& sd, uint32 log_type, int64 amount) {
	if (amount != 0 && counts(sd))
		add(sd, "zeny", type_name(log_type), script_source(sd, log_type), 1, amount);
}

void obs_cash(const map_session_data& sd, uint32 log_type, int64 amount) {
	if (amount != 0 && counts(sd))
		add(sd, "cash", type_name(log_type), script_source(sd, log_type), 1, amount);
}

void obs_item(const map_session_data& sd, uint32 log_type, int32 amount, const item* it) {
	if (it == nullptr || amount == 0 || !counts(sd))
		return;
	switch (log_type) {
		case LOG_TYPE_NONE:
		case LOG_TYPE_TRADE:
		case LOG_TYPE_VENDING:
		case LOG_TYPE_STORAGE:
		case LOG_TYPE_GSTORAGE:
		case LOG_TYPE_MAIL:
		case LOG_TYPE_AUCTION:
		case LOG_TYPE_BUYING_STORE:
			return;
		default:
			break;
	}
	add(sd, "item", type_name(log_type), std::to_string(it->nameid), 1, amount);
}

void obs_exp(const map_session_data& sd, const block_list* src, uint64 base, uint64 job) {
	if (!counts(sd))
		return;
	const char* from = src != nullptr && src->type == BL_MOB ? "mob" : "other";
	if (base > 0)
		add(sd, "exp", "base", from, 1, static_cast<int64>(base));
	if (job > 0)
		add(sd, "exp", "job", from, 1, static_cast<int64>(job));
}

void obs_death(const map_session_data& sd, block_list* src) {
	if (!counts(sd))
		return;
	if (src != nullptr && src->type == BL_MOB)
		add(sd, "death", "mob", std::to_string(static_cast<mob_data*>(src)->mob_id), 1, 0);
	else
		add(sd, "death", src != nullptr && src->type == BL_PC && src->id != sd.id ? "player" : "other", "", 1, 0);
}

void obs_kill(const mob_data& md, const map_session_data* sd, bool by_script) {
	if (sd == nullptr || by_script || g_kill_ignore > 0 || !counts(*sd))
		return;
	const bool mvp = md.get_bosstype() == BOSSTYPE_MVP;
	const bool summoned = md.spawn == nullptr;
	add(*sd, "kill", mvp ? (summoned ? "mvp_summon" : "mvp") : (summoned ? "summon" : "mob"), std::to_string(md.mob_id), 1, 0);
}

kill_ignore_scope::kill_ignore_scope() { ++g_kill_ignore; }
kill_ignore_scope::~kill_ignore_scope() { --g_kill_ignore; }

}  // namespace midgard
