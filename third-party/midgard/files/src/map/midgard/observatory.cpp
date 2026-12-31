// Midgard -- Observatório: coleta (F1). Contrato em observatory.hpp.
// Os ganchos só somam em memória; a gravação é em lote, a cada minuto e ao desligar. Se o
// servidor cair, perde-se no máximo o último minuto de medição.

#include "observatory.hpp"
#include "alquimia.hpp"
#include "cozinha.hpp"
#include "grupo.hpp"  // conta principal (contas ligadas, #797)
#include "ponte.hpp"

#include <algorithm>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <ctime>
#include <map>
#include <string>
#include <tuple>
#include <vector>

#include <common/showmsg.hpp>
#include <common/sql.hpp>
#include <common/timer.hpp>

#include "../autocaca/autocaca.hpp"
#include "../battle.hpp"
#include "../clif.hpp"
#include "../itemdb.hpp"
#include "../log.hpp"
#include "../map.hpp"
#include "../mapreg.hpp"
#include "../mob.hpp"
#include "../npc.hpp"
#include "../pc.hpp"
#include "../population_engine.hpp"
#include "../script.hpp"
#include "arsenal.hpp"
#include "bestiary.hpp"
#include "bossnia.hpp"
#include "treino.hpp"
#include "dungeon_motor.hpp"
#include "legacy.hpp"
#include "midgard.hpp"
#include "missao.hpp"
#include "prosa.hpp"
#include "tecelao.hpp"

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
uint32 g_transfer_char = 0;
const char* g_zeny_source = nullptr;

// #472: add() roda em cada abate, EXP, item, zeny e morte; a hora formatada só muda uma vez por hora.
std::string current_hour() {
	static int64 g_hour_of = -1;
	static std::string g_hour_text;
	std::time_t t = std::time(nullptr);
	if (static_cast<int64>(t / 3600) == g_hour_of)
		return g_hour_text;
	g_hour_of = static_cast<int64>(t / 3600);
	std::tm tm{};
#ifdef _WIN32
	gmtime_s(&tm, &t);
#else
	gmtime_r(&t, &tm);
#endif
	char buf[24];
	std::strftime(buf, sizeof(buf), "%Y-%m-%d %H:00:00", &tm);
	g_hour_text = buf;
	return g_hour_text;
}

/// Só ASCII visível, sem aspas nem barra: o texto vai direto para o SQL.
std::string clean(const char* in, size_t max) {
	std::string out;
	for (; in != nullptr && *in != '\0' && out.size() < max; ++in)
		out += (*in >= 0x20 && *in <= 0x7e && *in != '\'' && *in != '\\') ? *in : '?';
	return out;
}

void add_row(key_t_ key, int64 qty, int64 amount) {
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

/// Nome do mapa já limpo, por mapa (#472: era refeito a cada evento).
const std::string& map_clean(int16 m) {
	static std::vector<std::string> names;
	static const std::string none;
	if (m < 0)
		return none;
	if (static_cast<size_t>(m) >= names.size())
		names.resize(static_cast<size_t>(m) + 1);
	if (names[m].empty())
		names[m] = clean(map_mapid2mapname(m), 16);
	return names[m];
}

void add(const map_session_data& sd, const char* metric, const char* kind, const std::string& detail, int64 qty, int64 amount) {
	add_row(key_t_{ current_hour(), conta_de(sd), sd.status.char_id, metric, kind, detail,
		map_clean(sd.m), autocaca_is_hunting(sd.status.char_id) }, qty, amount);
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
	bestiary_flush();
	legacy_flush();
	arsenal_flush();
	return 0;
}

}  // namespace

// ------------------------------------------------------------------ ciclo de vida

void observatory_config() {
	g_on = enabled("observatory");
}

void observatory_init() {
	observatory_config();
	mapreg_setreg(reference_uid(add_str("$@mg_xp_on"), 0), 1);   // NPC: este servidor conta a EXP entregue (quest_exp)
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
	// A marca vale para uma mudança só, mesmo que de valor zero.
	const bool transfer = g_transfer_char != 0 && g_transfer_char == sd.status.char_id;
	if (transfer)
		g_transfer_char = 0;
	if (!transfer && (log_type == LOG_TYPE_PICKDROP_MONSTER || log_type == LOG_TYPE_NPC))
		missao_zeny(sd, amount);   // #1564: relatório da missão
	if (amount != 0 && counts(sd))
		add(sd, "zeny", transfer ? "bank" : type_name(log_type), g_zeny_source != nullptr ? g_zeny_source : script_source(sd, log_type), 1, amount);
}

void obs_transfer(const map_session_data& sd) {
	g_transfer_char = sd.status.char_id;
}

void obs_account_zeny(uint32 account_id, int64 amount, const char* source, const map_session_data* sd) {
	if (sd != nullptr && conta_de(*sd) == account_id) {
		if (amount != 0 && counts(*sd))
			add(*sd, "zeny", "script", clean(source, 64), 1, amount);
	} else if (g_on && account_id != 0 && amount != 0)
		add_row(key_t_{ current_hour(), account_id, 0, "zeny", "script", clean(source, 64), "", false }, 1, amount);
}

void obs_cash(const map_session_data& sd, uint32 log_type, int64 amount) {
	if (amount != 0 && counts(sd))
		add(sd, "cash", type_name(log_type), script_source(sd, log_type), 1, amount);
}

void obs_item(const map_session_data& sd, uint32 log_type, int32 amount, const item* it) {
	if (it != nullptr && amount < 0 && (log_type == LOG_TYPE_CONSUME || log_type == LOG_TYPE_PRODUCE)) {   // #1341, #1344: usar também dá EXP, mesmo com o Observatório desligado
		cozinha_usou(const_cast<map_session_data&>(sd), it->nameid, -static_cast<int64>(amount));
		alquimia_usou(const_cast<map_session_data&>(sd), it->nameid, -static_cast<int64>(amount));
	}
	if (it != nullptr && (log_type == LOG_TYPE_PICKDROP_PLAYER || log_type == LOG_TYPE_PICKDROP_MONSTER || log_type == LOG_TYPE_MVP))
		missao_item(sd, it->nameid, amount), prosa_item(sd, it->nameid, amount), tecelao_caiu(sd, static_cast<uint32>(it->nameid), amount);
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
	if (log_type == LOG_TYPE_PICKDROP_PLAYER && amount > 0) {
		const item_data* id = itemdb_search(it->nameid);
		add(sd, "loot", "", "", amount, id != nullptr ? static_cast<int64>(pc_modifysellvalue(&sd, id->value_sell)) * amount : 0);
	}
}

void obs_workshop(const map_session_data& sd, const char* metric, const char* kind, const std::string& detail, int64 qty, int64 amount) {
	if (!strcmp(metric, "workshop"))
		prosa_oficio(sd, kind, detail, qty, amount);   // #1612
	if (counts(sd))
		add(sd, metric, kind, detail, qty, amount);
}

/// EXP dada por NPC (getexp), já com o bônus do personagem, a taxa do clã e o teto do nível: o NPC lê a soma antes e depois da
/// entrega (#1186). @mg_xpn = quantas vezes entrou (morto ou fora do mapa, o pc_gainexp não chega aqui e nada é contado).
static void quest_exp(map_session_data& sd, uint64 base, uint64 job) {
	static const int64 regs[3] = { static_cast<int64>(reference_uid(add_str("@mg_xpb"), 0)), static_cast<int64>(reference_uid(add_str("@mg_xpj"), 0)),
		static_cast<int64>(reference_uid(add_str("@mg_xpn"), 0)) };
	const int64 more[3] = { static_cast<int64>(base), static_cast<int64>(job), 1 };
	for (int32 i = 0; i < 3; ++i)
		pc_setreg(&sd, regs[i], pc_readreg(&sd, regs[i]) + more[i]);
}

void obs_exp(const map_session_data& sd, const block_list* src, uint64 base, uint64 job) {
	if (src == nullptr && !population_engine_is_population_pc(sd.id))
		quest_exp(const_cast<map_session_data&>(sd), base, job);
	missao_exp(sd, base, job);   // #1560, #1564
	if (!counts(sd))
		return;
	const char* from = src != nullptr && src->type == BL_MOB ? "mob" : "other";
	if (base > 0)
		add(sd, "exp", "base", from, 1, static_cast<int64>(base));
	if (job > 0)
		add(sd, "exp", "job", from, 1, static_cast<int64>(job));
}

/// #429: a tela de morte mostra quem matou. O client não recebe isso em pacote nenhum; vai num aviso:
/// `@@event morte mob <id do monstro> <nome>` | `@@event morte pc 0 <nome>`. Sem aviso = causa desconhecida (veneno, script).
/// Armadilha, pet, homúnculo e mercenário contam como o dono.
void death_notice(const map_session_data& sd, block_list* src) {
	if (sd.fd <= 0 || src == nullptr || population_engine_is_population_pc(sd.id))
		return;
	if (block_list* master = battle_get_master(src); master != nullptr)
		src = master;
	if (src->id == sd.id)
		return;
	std::string name = status_get_name(*src) != nullptr ? status_get_name(*src) : "";
	if (name.empty() || name.size() > 60)
		return;
	if (src->type == BL_MOB)
		clif_displaymessage(sd.fd, ("@@event morte mob " + std::to_string(static_cast<mob_data*>(src)->mob_id) + " " + name).c_str());
	else if (src->type == BL_PC)
		clif_displaymessage(sd.fd, ("@@event morte pc 0 " + name).c_str());
}

void obs_death(const map_session_data& sd, block_list* src) {
	death_notice(sd, src);
	mvp_player_dead(sd);
	bossnia_death(const_cast<map_session_data&>(sd));
	prosa_morte(sd, BL_CAST(BL_MOB, src));   // #1612
	if (!counts(sd))
		return;
	if (src != nullptr && src->type == BL_MOB)
		add(sd, "death", "mob", std::to_string(static_cast<mob_data*>(src)->mob_id), 1, 0);
	else
		add(sd, "death", src != nullptr && src->type == BL_PC && src->id != sd.id ? "player" : "other", "", 1, 0);
}

void obs_kill(const mob_data& md, const map_session_data* sd, bool by_script) {
	// Campo de Treino (#500): dummy, acompanhante ou escravo invocado não conta em nada.
	const bool ignored = by_script || g_kill_ignore > 0 || treino_spawn(md) || dungeon_aqui(md.m);
	bestiary_kill(md, const_cast<map_session_data*>(sd), !ignored);
	if (!ignored) bossnia_kill(md, const_cast<map_session_data*>(sd));
	if (sd == nullptr || ignored)
		return;
	missao_abate(*sd, md);   // #1564
	prosa_abate(*sd, md);    // #1612
	if (!counts(*sd))
		return;
	const bool mvp = md.get_bosstype() == BOSSTYPE_MVP;
	const bool summoned = !natural_spawn(md);
	add(*sd, "kill", mvp ? (summoned ? "mvp_summon" : "mvp") : (summoned ? "summon" : "mob"), std::to_string(md.mob_id), 1, 0);
}

// ------------------------------------------------------------------ janela (@obsui)

namespace {

std::string json_str(const char* in) {
	std::string out = "\"";
	for (; in != nullptr && *in != '\0'; ++in) {
		const unsigned char c = static_cast<unsigned char>(*in);
		if (c == '"' || c == '\\') {
			out += '\\';
			out += *in;
		} else if (c < 0x20 || c > 0x7e) {
			char buf[8];
			std::snprintf(buf, sizeof(buf), "\\u%04x", c);
			out += buf;
		} else
			out += *in;
	}
	return out + "\"";
}

/// Resultado como [[...],[...]]; as primeiras `text` colunas são texto e o resto é número.
bool json_rows(const std::string& sql, size_t cols, size_t text, std::string& out) {
	if (SQL_ERROR == Sql_QueryStr(mmysql_handle, sql.c_str())) {
		Sql_ShowDebug(mmysql_handle);
		return false;
	}
	out += "[";
	for (bool first = true; SQL_SUCCESS == Sql_NextRow(mmysql_handle); first = false) {
		out += first ? "[" : ",[";
		for (size_t i = 0; i < cols; ++i) {
			char* data = nullptr;
			Sql_GetData(mmysql_handle, i, &data, nullptr);
			out += i ? "," : "";
			out += i < text ? json_str(data) : std::string(data != nullptr ? data : "0");
		}
		out += "]";
	}
	Sql_FreeResult(mmysql_handle);
	out += "]";
	return true;
}

void reply(const int32 fd, const char* req, const std::string& payload) {
	if (fd == 0) {  // comando rodado por script (testes): sem cliente para responder
		ShowInfo("Midgard ui: %s\n", payload.c_str());
		return;
	}
	if (ponte_reply(fd, req, payload))  // pedido que veio por pacote: resposta inteira, sem fatiar (#773)
		return;
	// Corte só entre caracteres UTF-8: o client lê cada linha como UTF-8 e, se ela vier partida no meio de
	// um acento, cai para windows-1252 na linha inteira ("CÃ³pia", #334).
	constexpr size_t CHUNK = 180;
	std::vector<size_t> cuts{0};
	while (cuts.back() < payload.size()) {
		size_t end = std::min(payload.size(), cuts.back() + CHUNK);
		size_t back = end;
		while (back < payload.size() && back > cuts.back() && (static_cast<unsigned char>(payload[back]) & 0xC0) == 0x80)
			--back;
		cuts.push_back(back > cuts.back() ? back : end);
	}
	const size_t parts = std::max<size_t>(1, cuts.size() - 1);
	for (size_t i = 0; i < parts; ++i)
		clif_displaymessage(fd, (std::string("@@reply ") + req + " " + std::to_string(i + 1) + "/" + std::to_string(parts) + " "
			+ (i + 1 < cuts.size() ? payload.substr(cuts[i], cuts[i + 1] - cuts[i]) : std::string())).c_str());
}

}  // namespace

int32 observatory_ui(const int32 fd, map_session_data* sd, const char* message) {
	char req[16] = "", verb[8] = "", mode = 't';
	long long since = 0;
	uint32 chr = 0;
	if (sd == nullptr || message == nullptr || std::sscanf(message, "%15[0-9] %7s %lld %c %u", req, verb, &since, &mode, &chr) < 2)
		return -1;
	const bool diag = std::strcmp(verb, "diag") == 0;
	if (!diag && std::strcmp(verb, "get") != 0) {
		reply(fd, req, "err|Pedido desconhecido.");
		return 0;
	}
	if (!ready()) {
		reply(fd, req, "err|O Midgard está desligado; veja o log do servidor.");
		return 0;
	}
	const t_tick start = gettick_nocache();
	observatory_flush();
	// Contas ligadas (#797): a conta principal e os personagens de todas as contas dela.
	const std::string account = std::to_string(conta_de(*sd)), contas = contas_sql(conta_de(*sd));
	if (diag) {
		int32 tz = 0;
		std::sscanf(message, "%*s %*s %*d %d", &tz);
		const std::string day = "DATE(DATE_ADD(`hour`, INTERVAL " + std::to_string(std::clamp(tz, -50400, 50400)) + " SECOND))";
		// dia, zeny que entrou, que saiu, cash que entrou, que saiu, minutos online
		std::string json = "ok|{\"days\":";
		const bool done = json_rows("SELECT " + day + ", SUM(IF(`metric`='zeny',`amount_in`,0)), SUM(IF(`metric`='zeny',`amount_out`,0)),"
			" SUM(IF(`metric`='cash',`amount_in`,0)), SUM(IF(`metric`='cash',`amount_out`,0)), SUM(IF(`metric`='online',`qty`,0))"
			" FROM `midgard_metric_hour` WHERE (`char_id` = 0 OR `char_id` IN (SELECT `char_id` FROM `char` WHERE `account_id` IN (" + contas + ")))"
			" AND `account_id` = " + account + " AND `metric` IN ('zeny','cash','online') AND `kind` <> 'bank'"
			" AND `hour` >= DATE_ADD('1970-01-01 00:00:00', INTERVAL " + std::to_string(std::max(0LL, since)) + " SECOND)"
			" GROUP BY 1 ORDER BY 1", 6, 1, json);
		json += ",\"cfg\":{";
		const std::pair<const char*, int64> limits[] = { { "min_days", 3 }, { "min_minutes", 600 }, { "inflation_pct", 50 }, { "farm_pct", 60 },
			{ "cash_ratio", 200 }, { "workshop_seconds", 60 }, { "min_ops", 20 } };
		for (const auto& [key, fallback] : limits)
			json += (json.back() == '{' ? "\"" : ",\"") + std::string(key) + "\":" + std::to_string(config_int("diag", key, fallback));
		reply(fd, req, done ? json + "}}" : "err|Não consegui ler os dados; veja o log do servidor.");
		return 0;
	}
	std::string where = " FROM `midgard_metric_hour` WHERE "
		+ (chr != 0 ? "`char_id` = " + std::to_string(chr) : "(`char_id` = 0 OR `char_id` IN (SELECT `char_id` FROM `char` WHERE `account_id` IN (" + contas + ")))")
		+ " AND `account_id` = " + account
		+ " AND `hour` >= DATE_ADD('1970-01-01 00:00:00', INTERVAL " + std::to_string(std::max(0LL, since)) + " SECOND)"
		+ (mode == 'a' ? " AND `auto` = 1" : mode == 'm' ? " AND `auto` = 0" : "");
	std::string out = std::string("ok|{\"on\":") + (g_on ? "1" : "0") + ",\"chars\":";
	bool ok = json_rows("SELECT `name`, `char_id` FROM `char` WHERE `account_id` IN (" + contas + ") ORDER BY `account_id` <> " + account + ", `char_num`", 2, 1, out);
	// mapa, min. auto, min. manual, abates, MVPs, EXP base, EXP classe, zeny de monstro, loot, mortes
	out += ",\"maps\":";
	ok = ok && json_rows("SELECT `map`, SUM(IF(`metric`='online' AND `auto`=1,`qty`,0)), SUM(IF(`metric`='online' AND `auto`=0,`qty`,0)),"
		" SUM(IF(`metric`='kill',`qty`,0)), SUM(IF(`metric`='kill' AND `kind` IN ('mvp','mvp_summon'),`qty`,0)),"
		" SUM(IF(`metric`='exp' AND `kind`='base',`amount_in`,0)), SUM(IF(`metric`='exp' AND `kind`='job',`amount_in`,0)),"
		" SUM(IF(`metric`='zeny' AND `kind`='monster',`amount_in`,0)), SUM(IF(`metric`='loot',`amount_in`,0)),"
		" SUM(IF(`metric`='death',`qty`,0))" + where
		+ " AND `map` <> '' AND `metric` IN ('online','kill','exp','zeny','loot','death') GROUP BY `map` ORDER BY 2 DESC, 3 DESC LIMIT 400", 10, 1, out);
	// métrica, tipo, detalhe, transações, entrou, saiu (banco é transferência)
	out += ",\"money\":";
	ok = ok && json_rows("SELECT `metric`, `kind`, `detail`, SUM(`qty`), SUM(`amount_in`), SUM(`amount_out`)" + where
		+ " AND `metric` IN ('zeny','cash') AND `kind` <> 'bank' GROUP BY 1, 2, 3 ORDER BY SUM(`amount_in` + `amount_out`) DESC LIMIT 200", 6, 3, out);
	// métrica, tipo, detalhe, operações, entrou (ou sucessos), saiu
	out += ",\"work\":";
	ok = ok && json_rows("SELECT `metric`, `kind`, `detail`, SUM(`qty`), SUM(`amount_in`), SUM(`amount_out`)" + where
		+ " AND `metric` IN ('dust','essence','workshop','material') GROUP BY 1, 2, 3 ORDER BY 6 DESC LIMIT 300", 6, 3, out);
	out += ",\"mobs\":";
	ok = ok && json_rows("SELECT `kind`, `detail`, SUM(`qty`)" + where
		+ " AND `metric` = 'kill' GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 100", 3, 1, out);
	reply(fd, req, ok ? out + "}" : "err|Não consegui ler os dados; veja o log do servidor.");
	const t_tick ms = DIFF_TICK(gettick_nocache(), start);
	if (ms > SLOW_FLUSH)
		ShowWarning("Midgard: consulta da janela do Observatório levou %d ms.\n", static_cast<int32>(ms));
	return 0;
}

std::string ui_last_reply;

void ui_reply(const int32 fd, const char* req, const std::string& payload) {
	if (fd == 0)
		ui_last_reply = payload;
	reply(fd, req, payload);
}

bool kill_ignored() { return g_kill_ignore > 0; }
kill_ignore_scope::kill_ignore_scope() { ++g_kill_ignore; }
kill_ignore_scope::~kill_ignore_scope() { --g_kill_ignore; }
zeny_source_scope::zeny_source_scope(const char* source) { g_zeny_source = source; }
zeny_source_scope::~zeny_source_scope() { g_zeny_source = nullptr; }

}  // namespace midgard
