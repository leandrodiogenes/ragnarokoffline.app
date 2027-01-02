// Filtro de Loot (épico 48, #879-#880). Protocolo e regras: lootfiltro.hpp.
#include "lootfiltro.hpp"

#include <algorithm>
#include <climits>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <ctime>
#include <map>
#include <set>
#include <sstream>
#include <string>
#include <tuple>
#include <unordered_map>
#include <unordered_set>
#include <vector>

#include <common/showmsg.hpp>
#include <common/socket.hpp>
#include <common/sql.hpp>
#include <common/timer.hpp>

#include "../clif.hpp"
#include "../itemdb.hpp"
#include "../log.hpp"
#include "../map.hpp"
#include "../mob.hpp"
#include "../pc.hpp"
#include "../population_engine.hpp"
#include "affix_ceiling.hpp"
#include "grupo.hpp"
#include "item_guard.hpp"
#include "loot.hpp"
#include "midgard.hpp"
#include "observatory.hpp"

namespace midgard {
namespace {

constexpr t_tick PUSH_MS = 1000;      // eventos juntados em até 1 s
constexpr t_tick FLUSH_MS = 30000;    // histórico gravado em lote
constexpr size_t LINE = 220;          // cabe no clif_displaymessage com o "@@event lootf "
constexpr size_t MAX_RULES = 3000;    // regras por conta
constexpr size_t MAX_SESS = 4000;     // linhas (mapa, item) por sessão
constexpr uint8 K_NEVER = 1, K_HERE = 2, K_ALLOW = 3, K_HARD = 4;   // K_HARD (mapa '*'): nunca, mesmo com afixo (#1325)

struct s_acct {
	bool on = true, pin = false, chat = false;
	int32 tier = 2, days = 30;
	std::unordered_set<int32> never;
	std::unordered_set<int32> hard;   // parte do `never`: as proteções de afixo não salvam o item (#1325)
	std::map<std::string, std::map<int32, uint8>> maps;   // mapa -> item -> K_HERE | K_ALLOW
	bool empty() const { return never.empty() && maps.empty(); }
	size_t size() const { size_t n = never.size(); for (const auto& [m, r] : maps) n += r.size(); return n; }
};
struct s_cnt { int64 n = 0, z = 0; time_t last = 0; };
struct s_pass { int32 id = 0; std::string map, why; int32 opt = 0, val = 0; time_t at = 0; };
struct s_sess {
	bool sub = false;
	std::map<std::pair<std::string, int32>, s_cnt> d;
	std::set<std::pair<std::string, int32>> changed;
	std::vector<s_pass> pend;   // passaram pelas proteções, ainda não avisados
};

std::unordered_map<uint32, s_acct> g_acc;     // por conta principal (conta_de)
std::unordered_map<uint32, s_sess> g_sess;    // por personagem
std::map<std::tuple<uint32, std::string, int32>, s_cnt> g_hist;   // a gravar
std::vector<std::pair<uint32, s_pass>> g_pass;                    // a gravar
t_tick g_flushed = 0;
time_t g_pruned = 0;
bool g_timer = false;

bool run(const std::string& sql) {
	if (SQL_ERROR != Sql_QueryStr(mmysql_handle, sql.c_str()))
		return true;
	Sql_ShowDebug(mmysql_handle);
	return false;
}
std::vector<std::vector<std::string>> rows(const std::string& sql, int32 cols) {
	std::vector<std::vector<std::string>> out;
	if (!run(sql))
		return out;
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		std::vector<std::string> r(cols);
		for (int32 i = 0; i < cols; ++i) {
			char* d = nullptr;
			size_t len = 0;
			Sql_GetData(mmysql_handle, i, &d, &len);
			r[i] = d != nullptr ? std::string(d, len) : "";
		}
		out.push_back(std::move(r));
	}
	Sql_FreeResult(mmysql_handle);
	return out;
}
bool real_pc(const map_session_data* sd) { return sd != nullptr && !population_engine_is_population_pc(sd->id); }
/// Nome de mapa seguro para SQL e JSON: letras minúsculas, números, _ - @ (até 15) e o mapa existe neste servidor.
bool map_ok(const std::string& m) {
	if (m.empty() || m.size() > 15)
		return false;
	for (char c : m)
		if (!((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '_' || c == '-' || c == '@'))
			return false;
	return map_mapname2mapid(m.c_str()) >= 0;
}
std::string q(const std::string& s) { return "'" + s + "'"; }   // só para texto já validado (mapa, motivo)
std::string jstr(const std::string& s) {
	std::string o = "\"";
	for (char c : s)
		o += (c == '"' || c == '\\' || static_cast<unsigned char>(c) < 32) ? ' ' : c;
	return o + "\"";
}

// ---------------------------------------------------------------- conta: opções e regras
const std::string OPTS_WHERE = "`scope` = 1 AND `space` = 'lootf' AND `owner` = ";
s_acct* acct(uint32 account) {
	const auto found = g_acc.find(account);
	if (found != g_acc.end())
		return &found->second;
	if (!ready())
		return nullptr;
	s_acct a;
	for (const auto& r : rows("SELECT `k`, `v` FROM `midgard_client_data` WHERE " + OPTS_WHERE + std::to_string(account), 2)) {
		const int32 v = std::atoi(r[1].c_str());
		if (r[0] == "on") a.on = v != 0;
		else if (r[0] == "tier") a.tier = std::clamp(v, 0, 4);
		else if (r[0] == "pin") a.pin = v != 0;
		else if (r[0] == "chat") a.chat = v != 0;
		else if (r[0] == "days") a.days = std::max(0, v);
	}
	for (const auto& r : rows("SELECT `map`, `item_id`, `kind` FROM `midgard_lootf_rule` WHERE `account_id` = " + std::to_string(account), 3)) {
		const int32 id = std::atoi(r[1].c_str()), k = std::atoi(r[2].c_str());
		if (id <= 0)
			continue;
		if (r[0] == "*" && (k == K_NEVER || k == K_HARD)) {
			a.never.insert(id);
			if (k == K_HARD)
				a.hard.insert(id);
		}
		else if (k == K_HERE || k == K_ALLOW)
			a.maps[r[0]][id] = static_cast<uint8>(k);
	}
	return &(g_acc[account] = std::move(a));
}
bool save_opt(uint32 account, const char* key, int32 v) {
	return run("INSERT INTO `midgard_client_data` (`scope`, `owner`, `space`, `k`, `v`, `updated_at`) VALUES (1, " + std::to_string(account)
		+ ", 'lootf', '" + key + "', '" + std::to_string(v) + "', UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE `v` = VALUES(`v`), `updated_at` = VALUES(`updated_at`)");
}
bool put_rule(uint32 account, const std::string& map, int32 id, uint8 kind) {
	return run("REPLACE INTO `midgard_lootf_rule` (`account_id`, `map`, `item_id`, `kind`, `at`) VALUES (" + std::to_string(account) + ", " + q(map) + ", "
		+ std::to_string(id) + ", " + std::to_string(kind) + ", UTC_TIMESTAMP())");
}
bool del_rules(uint32 account, int32 id, const std::string& extra) {
	return run("DELETE FROM `midgard_lootf_rule` WHERE `account_id` = " + std::to_string(account) + " AND `item_id` = " + std::to_string(id) + extra);
}

std::string state_json(const s_acct& a) {
	std::vector<int32> never(a.never.begin(), a.never.end());
	std::sort(never.begin(), never.end());
	std::string g, h, m;
	for (int32 id : never) {
		g += (g.empty() ? "" : ",") + std::to_string(id);
		if (a.hard.count(id))
			h += (h.empty() ? "" : ",") + std::to_string(id);
	}
	for (const auto& [map, r] : a.maps) {
		if (r.empty())
			continue;
		std::string l;
		for (const auto& [id, k] : r)
			l += (l.empty() ? "[" : ",[") + std::to_string(id) + "," + std::to_string(k) + "]";
		m += (m.empty() ? "[" : ",[") + jstr(map) + ",[" + l + "]]";
	}
	return "ok|{\"on\":" + std::to_string(a.on ? 1 : 0) + ",\"tier\":" + std::to_string(a.tier) + ",\"pin\":" + std::to_string(a.pin ? 1 : 0)
		+ ",\"chat\":" + std::to_string(a.chat ? 1 : 0) + ",\"days\":" + std::to_string(a.days) + ",\"g\":[" + g + "],\"h\":[" + h + "],\"m\":[" + m + "]}";
}

// ---------------------------------------------------------------- decisão
bool rule_blocks(const s_acct& a, const char* map, int32 id) {
	if (a.empty())
		return false;
	if (!a.maps.empty()) {
		const auto mi = a.maps.find(map);
		if (mi != a.maps.end()) {
			const auto r = mi->second.find(id);
			if (r != mi->second.end())
				return r->second == K_HERE;
		}
	}
	return a.never.count(id) != 0;
}
/// Motivo de o item passar mesmo filtrado ("" = não passa): tier, affix, perfect, pin. `opt`/`val` = o afixo que salvou.
/// "Nunca, mesmo com afixo" (#1325) pula as proteções de afixo; o item fixado no Contador de Loot continua passando.
std::string protection(map_session_data* sd, const s_acct& a, const item& it, int32& opt, int32& val) {
	const bool hard = a.hard.count(static_cast<int32>(it.nameid)) != 0;
	if (!hard && a.tier > 0)
		for (const s_item_randomoption& o : it.option)
			if (o.id != 0 && affix_tier(o.id) >= a.tier) {
				opt = o.id;
				val = o.value;
				return "tier";
			}
	const std::string why = hard ? "" : guard_why(sd, it, GUARD_LOOT);
	if (!why.empty()) {
		const size_t cut = why.find(':');
		if (cut != std::string::npos) {
			opt = std::atoi(why.c_str() + cut + 1);
			for (const s_item_randomoption& o : it.option)
				if (o.id == opt)
					val = o.value;
			return why.substr(0, cut);   // affix | perfect
		}
		return "affix";   // banco fora (item_guard responde "kafra"): melhor deixar passar
	}
	if (a.pin && loot_pinned(sd, static_cast<int32>(it.nameid)))
		return "pin";
	return "";
}
bool is_card(const std::shared_ptr<item_data>& d) { return d == nullptr || d->type == IT_CARD; }

// ---------------------------------------------------------------- eventos e gravação
void push(map_session_data* sd, s_sess& s) {
	std::vector<std::string> d, p;
	for (const auto& key : s.changed) {
		const auto it = s.d.find(key);
		if (it != s.d.end())
			d.push_back("[" + jstr(key.first) + "," + std::to_string(key.second) + "," + std::to_string(it->second.n) + "," + std::to_string(it->second.z) + "]");
	}
	for (const s_pass& x : s.pend)
		p.push_back("[" + std::to_string(x.id) + "," + jstr(x.map) + "," + jstr(x.why) + "," + std::to_string(x.opt) + "," + std::to_string(x.val) + "]");
	s.changed.clear();
	s.pend.clear();
	auto send = [&](const char* field, const std::vector<std::string>& parts) {
		const std::string head = std::string("@@event lootf {\"") + field + "\":[", tail = "]}";
		std::string line = head;
		bool any = false;
		for (const std::string& e : parts) {
			if (any && line.size() + e.size() + tail.size() + 1 > LINE) {
				clif_displaymessage(sd->fd, (line + tail).c_str());
				line = head;
				any = false;
			}
			line += (any ? "," : "") + e;
			any = true;
		}
		if (any)
			clif_displaymessage(sd->fd, (line + tail).c_str());
	};
	send("d", d);
	send("p", p);
}

void flush() {
	g_flushed = gettick();
	if (!ready())
		return;
	if (!g_hist.empty()) {
		std::string values;
		size_t n = 0;
		auto go = [&]() {
			if (values.empty())
				return;
			run("INSERT INTO `midgard_lootf_hist` (`account_id`, `map`, `item_id`, `qty`, `zeny`, `last`) VALUES " + values
				+ " ON DUPLICATE KEY UPDATE `qty` = `qty` + VALUES(`qty`), `zeny` = `zeny` + VALUES(`zeny`), `last` = VALUES(`last`)");
			values.clear();
			n = 0;
		};
		for (const auto& [key, c] : g_hist) {
			values += (values.empty() ? "(" : ",(") + std::to_string(std::get<0>(key)) + "," + q(std::get<1>(key)) + "," + std::to_string(std::get<2>(key)) + ","
				+ std::to_string(c.n) + "," + std::to_string(c.z) + ",FROM_UNIXTIME(" + std::to_string(static_cast<int64>(c.last)) + "))";
			if (++n >= 400)
				go();
		}
		go();
		g_hist.clear();
	}
	if (!g_pass.empty()) {
		std::string values;
		for (const auto& [account, x] : g_pass)
			values += (values.empty() ? "(" : ",(") + std::to_string(account) + ",FROM_UNIXTIME(" + std::to_string(static_cast<int64>(x.at)) + ")," + std::to_string(x.id) + ","
				+ q(x.map) + "," + q(x.why) + "," + std::to_string(x.opt) + "," + std::to_string(x.val) + ")";
		run("INSERT INTO `midgard_lootf_pass` (`account_id`, `at`, `item_id`, `map`, `why`, `opt`, `val`) VALUES " + values);
		g_pass.clear();
	}
	// histórico mais velho que o escolhido por cada conta carregada; "passaram" fica 30 dias (a janela mostra os 50 últimos)
	const time_t now = std::time(nullptr);
	if (now - g_pruned >= 3600) {
		g_pruned = now;
		for (const auto& [account, a] : g_acc)
			if (a.days > 0)
				run("DELETE FROM `midgard_lootf_hist` WHERE `account_id` = " + std::to_string(account) + " AND `last` < UTC_TIMESTAMP() - INTERVAL " + std::to_string(a.days) + " DAY");
		run("DELETE FROM `midgard_lootf_pass` WHERE `at` < UTC_TIMESTAMP() - INTERVAL 30 DAY");
	}
}

TIMER_FUNC(lootf_timer) {
	for (auto it = g_sess.begin(); it != g_sess.end();) {
		map_session_data* sd = map_charid2sd(it->first);
		if (sd == nullptr) {   // saiu do jogo: a contagem da sessão some (o histórico já está na fila)
			it = g_sess.erase(it);
			continue;
		}
		if (it->second.sub && sd->fd > 0 && (!it->second.changed.empty() || !it->second.pend.empty()))
			push(sd, it->second);
		++it;
	}
	if ((!g_hist.empty() || !g_pass.empty()) && DIFF_TICK(tick, g_flushed) >= FLUSH_MS)
		flush();
	return 0;
}

void count(map_session_data* sd, uint32 account, const std::string& map, int32 id, int32 amount, int64 zeny) {
	const time_t now = std::time(nullptr);
	s_sess& s = g_sess[sd->status.char_id];
	const auto key = std::make_pair(map, id);
	if (s.d.size() < MAX_SESS || s.d.count(key)) {
		s_cnt& c = s.d[key];
		c.n += amount;
		c.z += zeny;
		c.last = now;
		if (s.sub)
			s.changed.insert(key);
	}
	s_cnt& h = g_hist[std::make_tuple(account, map, id)];
	h.n += amount;
	h.z += zeny;
	h.last = now;
}

}  // namespace

void lootf_init() {
	if (!g_timer) {
		add_timer_func_list(lootf_timer, "lootf_timer");
		add_timer_interval(gettick() + PUSH_MS, lootf_timer, 0, 0, PUSH_MS);
		g_timer = true;
	}
	g_flushed = gettick();
}
void lootf_final() {
	flush();
	g_acc.clear();
	g_sess.clear();
}

bool lootf_drop(map_session_data* sd, const mob_data* md, const item& it) {
	if (sd == nullptr || md == nullptr || it.nameid == 0 || !ready())
		return false;
	const uint32 account = conta_de(*sd);
	s_acct* a = acct(account);
	if (a == nullptr || !a->on || a->empty())
		return false;
	const map_data* mapd = map_getmapdata(md->m);
	if (mapd == nullptr)
		return false;
	const int32 id = static_cast<int32>(it.nameid);
	if (!rule_blocks(*a, mapd->name, id))
		return false;
	std::shared_ptr<item_data> data = item_db.find(it.nameid);
	if (is_card(data))
		return false;   // carta sempre passa (inclusive de MVP)
	const std::string map = mapd->name;
	int32 opt = 0, val = 0;
	const std::string why = protection(sd, *a, it, opt, val);
	if (!why.empty()) {
		s_pass x{ id, map, why, opt, val, std::time(nullptr) };
		g_pass.emplace_back(account, x);
		s_sess& s = g_sess[sd->status.char_id];
		if (s.sub && s.pend.size() < 20)
			s.pend.push_back(x);
		return false;
	}
	affix_seen(sd, it);   // #1885: também conta no histórico das Proteções
	const int32 amount = it.amount > 0 ? it.amount : 1;
	const int64 zeny = static_cast<int64>(std::max(0, pc_modifysellvalue(sd, static_cast<int32>(data->value_sell)))) * amount;
	if (zeny > 0)
		pc_getzeny(sd, static_cast<int32>(std::min<int64>(zeny, INT_MAX)), LOG_TYPE_NPC);
	count(sd, account, map, id, amount, zeny);
	if (a->chat && sd->fd > 0 && session_isActive(sd->fd)) {
		const std::string line = "@@chat loot Filtro de Loot: " + std::string(data->ename.c_str()) + (amount > 1 ? " x" + std::to_string(amount) : "")
			+ (zeny > 0 ? " vendido (+" + std::to_string(zeny) + " z)" : " descartado (sem preço no NPC)");
		clif_displaymessage(sd->fd, line.c_str());
	}
	return true;
}

bool lootf_blocks(map_session_data* sd, const item& it, int16 m) {
	if (sd == nullptr || it.nameid == 0 || !ready())
		return false;
	s_acct* a = acct(conta_de(*sd));
	const map_data* mapd = map_getmapdata(m);
	if (a == nullptr || !a->on || a->empty() || mapd == nullptr || !rule_blocks(*a, mapd->name, static_cast<int32>(it.nameid)))
		return false;
	if (is_card(item_db.find(it.nameid)))
		return false;
	int32 opt = 0, val = 0;
	return protection(sd, *a, it, opt, val).empty();
}

int32 lootf_ui(int32 fd, map_session_data* sd, const char* message) {
	if (sd == nullptr || message == nullptr)
		return -1;
	std::istringstream in(message);
	std::string req, verb;
	in >> req >> verb;
	if (req.empty() || req.size() > 15 || req.find_first_not_of("0123456789") != std::string::npos)
		return -1;
	if (!real_pc(sd) || !ready() || !sd->vars_ok) {
		ui_reply(fd, req.c_str(), "err|Filtro de Loot indisponível.");
		return 0;
	}
	const uint32 account = conta_de(*sd);
	s_acct* ap = acct(account);
	if (ap == nullptr) {
		ui_reply(fd, req.c_str(), "err|Não consegui ler o Filtro de Loot; veja o log do servidor.");
		return 0;
	}
	s_acct& a = *ap;
	if (verb == "get") {
		ui_reply(fd, req.c_str(), state_json(a));
	} else if (verb == "set") {
		int32 id = 0;
		std::string map, to;
		in >> id >> map >> to;
		std::shared_ptr<item_data> data = id > 0 ? item_db.find(id) : nullptr;
		if (data == nullptr || !map_ok(map) || (to != "take" && to != "here" && to != "never" && to != "hard" && to != "soft")) {
			ui_reply(fd, req.c_str(), "err|Pedido inválido.");
			return 0;
		}
		if (data->type == IT_CARD) {
			ui_reply(fd, req.c_str(), "err|Carta sempre passa pelo filtro.");
			return 0;
		}
		if (to != "take" && !a.never.count(id) && a.size() >= MAX_RULES) {
			ui_reply(fd, req.c_str(), "err|Limite de " + std::to_string(MAX_RULES) + " regras.");
			return 0;
		}
		auto& here = a.maps[map];
		bool ok = true;
		if (to == "take") {
			here.erase(id);
			ok = del_rules(account, id, " AND `map` = " + q(map));
			if (a.never.count(id)) {
				here[id] = K_ALLOW;
				ok = ok && put_rule(account, map, id, K_ALLOW);
			}
		} else if (to == "here") {
			a.never.erase(id);
			a.hard.erase(id);
			for (auto& [m, r] : a.maps) {
				const auto f = r.find(id);
				if (f != r.end() && f->second == K_ALLOW)
					r.erase(f);
			}
			here[id] = K_HERE;
			ok = del_rules(account, id, " AND (`map` = '*' OR `kind` = 3)") && put_rule(account, map, id, K_HERE);
		} else if (to != "never" && a.never.count(id)) {   // liga ou desliga o "mesmo com afixo" sem mexer nas exceções por mapa
			if (to == "hard")
				a.hard.insert(id);
			else
				a.hard.erase(id);
			ok = put_rule(account, "*", id, to == "hard" ? K_HARD : K_NEVER);
		} else {   // "never" num item que já é "mesmo com afixo" continua assim (só o "soft" tira)
			a.never.insert(id);
			if (to == "hard")
				a.hard.insert(id);
			for (auto& [m, r] : a.maps) {   // "não aqui" em outros mapas fica redundante
				const auto f = r.find(id);
				if (f != r.end() && f->second == K_HERE)
					r.erase(f);
			}
			here.erase(id);
			ok = del_rules(account, id, " AND (`kind` = 2 OR `map` = " + q(map) + ")") && put_rule(account, "*", id, a.hard.count(id) ? K_HARD : K_NEVER);
		}
		if (here.empty())
			a.maps.erase(map);
		if (!ok) {
			g_acc.erase(account);   // relê do banco na próxima vez
			ui_reply(fd, req.c_str(), "err|Não consegui gravar; veja o log do servidor.");
			return 0;
		}
		ui_reply(fd, req.c_str(), state_json(a));
	} else if (verb == "del") {
		int32 id = 0;
		std::string map;
		in >> id >> map;
		if (id <= 0 || (map != "*" && !map_ok(map))) {
			ui_reply(fd, req.c_str(), "err|Pedido inválido.");
			return 0;
		}
		if (map == "*") {
			a.never.erase(id);
			a.hard.erase(id);
			for (auto& [m, r] : a.maps) {
				const auto f = r.find(id);
				if (f != r.end() && f->second == K_ALLOW)
					r.erase(f);
			}
			del_rules(account, id, " AND (`map` = '*' OR `kind` = 3)");
		} else {
			if (const auto f = a.maps.find(map); f != a.maps.end())
				f->second.erase(id);
			del_rules(account, id, " AND `map` = " + q(map));
		}
		for (auto it = a.maps.begin(); it != a.maps.end();)
			it = it->second.empty() ? a.maps.erase(it) : std::next(it);
		ui_reply(fd, req.c_str(), state_json(a));
	} else if (verb == "on") {
		int32 v = 1;
		in >> v;
		a.on = v != 0;
		save_opt(account, "on", a.on ? 1 : 0);
		ui_reply(fd, req.c_str(), state_json(a));
	} else if (verb == "opt") {
		std::string key;
		int32 v = 0;
		in >> key >> v;
		if (key == "tier") a.tier = std::clamp(v, 0, 4), v = a.tier;
		else if (key == "pin") a.pin = v != 0, v = a.pin ? 1 : 0;
		else if (key == "chat") a.chat = v != 0, v = a.chat ? 1 : 0;
		else if (key == "days") a.days = std::clamp(v, 0, 3650), v = a.days;
		else {
			ui_reply(fd, req.c_str(), "err|Opção desconhecida.");
			return 0;
		}
		save_opt(account, key.c_str(), v);
		ui_reply(fd, req.c_str(), state_json(a));
	} else if (verb == "sub") {
		int32 v = 0;
		in >> v;
		s_sess& s = g_sess[sd->status.char_id];
		s.sub = v != 0;
		s.changed.clear();   // o client pede o sess ao ligar; o que já mudou vem nele
		s.pend.clear();
		ui_reply(fd, req.c_str(), "ok|1");
	} else if (verb == "sess") {
		const time_t now = std::time(nullptr);
		std::string d, p;
		if (const auto f = g_sess.find(sd->status.char_id); f != g_sess.end())
			for (const auto& [key, c] : f->second.d)
				d += (d.empty() ? "[" : ",[") + jstr(key.first) + "," + std::to_string(key.second) + "," + std::to_string(c.n) + "," + std::to_string(c.z) + ","
					+ std::to_string(static_cast<int64>(now - c.last)) + "]";
		flush();
		for (const auto& r : rows("SELECT `item_id`, `map`, `why`, `opt`, `val`, TIMESTAMPDIFF(SECOND, `at`, UTC_TIMESTAMP()) FROM `midgard_lootf_pass` WHERE `account_id` = "
				+ std::to_string(account) + " ORDER BY `at` DESC LIMIT 50", 6))
			p += (p.empty() ? "[" : ",[") + r[0] + "," + jstr(r[1]) + "," + jstr(r[2]) + "," + r[3] + "," + r[4] + "," + std::to_string(std::max(0, std::atoi(r[5].c_str()))) + "]";
		ui_reply(fd, req.c_str(), "ok|{\"d\":[" + d + "],\"p\":[" + p + "]}");
	} else if (verb == "hist") {
		flush();
		std::string d;
		for (const auto& r : rows("SELECT `map`, `item_id`, `qty`, `zeny`, TIMESTAMPDIFF(SECOND, `last`, UTC_TIMESTAMP()) FROM `midgard_lootf_hist` WHERE `account_id` = "
				+ std::to_string(account) + " ORDER BY `qty` DESC LIMIT 2000", 5))
			d += (d.empty() ? "[" : ",[") + jstr(r[0]) + "," + r[1] + "," + r[2] + "," + r[3] + "," + std::to_string(std::max(0, std::atoi(r[4].c_str()))) + "]";
		ui_reply(fd, req.c_str(), "ok|{\"d\":[" + d + "]}");
	} else if (verb == "info") {
		std::string list, out;
		in >> list;
		size_t n = 0;
		std::istringstream ids(list);
		for (std::string e; std::getline(ids, e, ',') && n < 600; ++n) {
			const int32 id = std::atoi(e.c_str());
			std::shared_ptr<item_data> data = id > 0 ? item_db.find(id) : nullptr;
			if (data == nullptr)
				continue;
			out += (out.empty() ? "[" : ",[") + std::to_string(id) + "," + std::to_string(std::max(0, pc_modifysellvalue(sd, static_cast<int32>(data->value_sell)))) + ","
				+ std::to_string(static_cast<int32>(data->type)) + "]";
		}
		ui_reply(fd, req.c_str(), "ok|{\"d\":[" + out + "]}");
	} else if (verb == "clearhist") {
		flush();
		run("DELETE FROM `midgard_lootf_hist` WHERE `account_id` = " + std::to_string(account));
		run("DELETE FROM `midgard_lootf_pass` WHERE `account_id` = " + std::to_string(account));
		if (const auto f = g_sess.find(sd->status.char_id); f != g_sess.end()) {
			f->second.d.clear();
			f->second.changed.clear();
		}
		ui_reply(fd, req.c_str(), "ok|1");
	} else {
		ui_reply(fd, req.c_str(), "err|Pedido inválido.");
	}
	return 0;
}

}  // namespace midgard
