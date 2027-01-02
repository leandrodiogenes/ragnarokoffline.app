// Midgard -- proteções de item (#284, #285). Ver item_guard.hpp.

#include "item_guard.hpp"

#include <algorithm>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <ctime>
#include <map>
#include <set>
#include <sstream>
#include <string>
#include <unordered_set>
#include <vector>

#include <common/showmsg.hpp>
#include <common/sql.hpp>

#include "../itemdb.hpp"
#include "../log.hpp"
#include "../map.hpp"
#include "../pc.hpp"
#include "../population_engine.hpp"
#include "affix_ceiling.hpp"
#include "grupo.hpp"
#include "midgard.hpp"
#include "observatory.hpp"

namespace midgard {

namespace {

constexpr int32 ALL = GUARD_RECYCLE | GUARD_SELL | GUARD_LOOT;
constexpr int32 KAFRA_ALL = GUARD_RECYCLE | GUARD_SELL;  ///< a marca da Kafra não vale no Filtro de Loot (drop nunca passou pela Kafra)
constexpr size_t MAX_AFFIX = 400;    ///< linhas por conta: cabem todos os afixos que existem (220)
constexpr size_t MAX_SEEN = 8000;    ///< itens do histórico mandados à janela, por fonte, dos mais novos para os antigos
constexpr int32 SEEN_DAYS = 30;
constexpr int32 MAX_OPTION = 32767;  ///< s_item_randomoption::id é int16

struct s_rule {
	int32 min = 0, mods = 0;
};
struct s_any {
	bool on = false;
	int32 mods = KAFRA_ALL, pct = 100;
};
struct s_combo {
	bool on = false;
	int32 mods = KAFRA_ALL, pct = 70, n = 2;
};
struct s_guard {
	int32 kafra = KAFRA_ALL;
	s_any any;          ///< qualquer afixo a partir de X% (#319, #1885)
	s_combo combo;      ///< N favoritos no mesmo item (#1885)
	std::set<int32> fav;
	bool card = true;   ///< carta equipada (#1282): nasce ligada
	std::map<int32, s_rule> affix;
};

std::unordered_set<uint64> g_kafra;      ///< unique_id dos equipamentos que já saíram da Kafra
std::map<uint32, s_guard> g_accounts;    ///< cache por conta; só o @guardui escreve
struct s_seen {
	uint32 account;
	time_t at;
	std::string affix;
	bool box;
};
std::vector<s_seen> g_seen;              ///< histórico ainda não gravado (#1885)
time_t g_seen_saved = 0, g_seen_pruned = 0;

bool run(const std::string& sql) {
	if (SQL_ERROR != Sql_QueryStr(mmysql_handle, sql.c_str()))
		return true;
	Sql_ShowDebug(mmysql_handle);
	return false;
}

bool gear(const item_data* id) {
	return id != nullptr && (id->type == IT_ARMOR || id->type == IT_WEAPON || id->type == IT_SHADOWGEAR);
}

const std::string WHERE(uint32 account) {
	return "`scope` = 1 AND `owner` = " + std::to_string(account) + " AND `space` = 'guard'";
}

/// `<bits>` (antes da #1885: ligada em 100%) ou `<bits>_<ligada>_<%>`.
void parse_any(const char* v, s_any& out) {
	int32 mods = 0, on = 1, pct = 100;
	if (std::sscanf(v, "%d_%d_%d", &mods, &on, &pct) < 1)
		return;
	mods &= ALL;
	out = { on != 0 && mods != 0, mods ? mods : KAFRA_ALL, std::clamp(pct, 50, 100) };
}

/// Valor que vale `pct`% do máximo alcançável do afixo; 0 = efeito fixo ou sem dado.
int32 affix_at(int32 opt, int32 pct) {
	const int32 top = affix_top(opt);
	return top > 0 ? std::max(1, (top * pct + 99) / 100) : 0;
}

/// Grava o histórico juntado e, de hora em hora, tira o que passou do prazo.
void save_seen() {
	const time_t now = std::time(nullptr);
	g_seen_saved = now;
	for (size_t i = 0; i < g_seen.size(); i += 400) {
		std::string values;
		for (size_t k = i; k < std::min(g_seen.size(), i + 400); ++k)
			values += (values.empty() ? "(" : ",(") + std::to_string(g_seen[k].account) + ",FROM_UNIXTIME(" + std::to_string(static_cast<int64>(g_seen[k].at)) + "),'" + g_seen[k].affix + "'," + (g_seen[k].box ? "1)" : "0)");
		run("INSERT INTO `midgard_afixo_caiu` (`account_id`, `at`, `affix`, `fonte`) VALUES " + values);
	}
	g_seen.clear();
	if (now - g_seen_pruned >= 3600) {
		g_seen_pruned = now;
		run("DELETE FROM `midgard_afixo_caiu` WHERE `at` < UTC_TIMESTAMP() - INTERVAL " + std::to_string(SEEN_DAYS) + " DAY");
	}
}

/// Lê do banco na primeira vez; depois, só a memória. nullptr = banco fora (ninguém fica protegido por engano: tudo protegido).
const s_guard* load(uint32 account) {
	const auto found = g_accounts.find(account);
	if (found != g_accounts.end())
		return &found->second;
	if (!ready() || !run("SELECT `k`, `v` FROM `midgard_client_data` WHERE " + WHERE(account)))
		return nullptr;
	s_guard g;
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		char *k = nullptr, *v = nullptr;
		Sql_GetData(mmysql_handle, 0, &k, nullptr);
		Sql_GetData(mmysql_handle, 1, &v, nullptr);
		if (k == nullptr || v == nullptr)
			continue;
		if (!std::strcmp(k, "kafra"))
			g.kafra = std::atoi(v) & KAFRA_ALL;
		else if (!std::strcmp(k, "perfect"))
			parse_any(v, g.any);
		else if (!std::strcmp(k, "combo")) {
			int32 mods = 0, on = 0, pct = 0, n = 0;
			if (std::sscanf(v, "%d_%d_%d_%d", &mods, &on, &pct, &n) == 4)
				g.combo = { on != 0, mods & ALL, std::clamp(pct, 30, 100), std::clamp(n, 2, 4) };
		} else if (k[0] == 'f')
			g.fav.insert(std::atoi(k + 1));
		else if (!std::strcmp(k, "card"))
			g.card = std::atoi(v) != 0;
		else if (k[0] == 'a') {
			s_rule r;
			if (std::sscanf(v, "%d_%d", &r.min, &r.mods) == 2 && (r.mods & ALL))
				g.affix[std::atoi(k + 1)] = { r.min, r.mods & ALL };
		}
	}
	Sql_FreeResult(mmysql_handle);
	return &(g_accounts[account] = std::move(g));
}

bool save(uint32 account, const std::string& key, const std::string& value) {
	const std::string where = WHERE(account);
	if (value.empty())
		return run("DELETE FROM `midgard_client_data` WHERE " + where + " AND `k` = '" + key + "'");
	return run("INSERT INTO `midgard_client_data` (`scope`, `owner`, `space`, `k`, `v`, `updated_at`) VALUES (1, " + std::to_string(account)
		+ ", 'guard', '" + key + "', '" + value + "', UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE `v` = VALUES(`v`), `updated_at` = VALUES(`updated_at`)");
}

/// Cada pedaço de uma lista separada por vírgula; false = lista vazia, grande demais ou com pedaço recusado.
template <typename F>
bool each(const std::string& text, F take) {
	if (text.empty())
		return false;
	std::istringstream in(text);
	std::string part;
	for (size_t n = 0; std::getline(in, part, ','); ++n)
		if (n >= MAX_AFFIX || !take(part.c_str()))
			return false;
	return true;
}

std::string inventory_marks(map_session_data* sd) {
	std::string out;
	for (int32 i = 0; i < MAX_INVENTORY; ++i) {
		const item& it = sd->inventory.u.items_inventory[i];
		if (it.nameid != 0 && it.amount > 0 && it.unique_id != 0 && g_kafra.count(it.unique_id))
			out += (out.empty() ? "" : ",") + std::to_string(i);
	}
	return "[" + out + "]";
}

std::string state(map_session_data* sd, const s_guard& g) {
	std::string affix;
	for (const auto& [opt, r] : g.affix)
		affix += (affix.empty() ? "[" : ",[") + std::to_string(opt) + "," + std::to_string(r.min) + "," + std::to_string(r.mods) + "]";
	std::string fav;
	for (const int32 opt : g.fav)
		fav += (fav.empty() ? "" : ",") + std::to_string(opt);
	return "ok|{\"kafra\":" + std::to_string(g.kafra) + ",\"perfect\":" + std::to_string(g.any.on ? g.any.mods : 0) + ",\"card\":" + (g.card ? "1" : "0") + ",\"affix\":[" + affix + "],\"inv\":"
		+ inventory_marks(sd) + ",\"geral\":[" + (g.any.on ? "1," : "0,") + std::to_string(g.any.mods) + "," + std::to_string(g.any.pct) + "],\"combo\":["
		+ (g.combo.on ? "1," : "0,") + std::to_string(g.combo.mods) + "," + std::to_string(g.combo.pct) + "," + std::to_string(g.combo.n) + "],\"fav\":[" + fav + "]}";
}

/// Primeira vez (#1885): o histórico de cada fonte começa com o que o picklog do jogo já guardou. Sem picklog neste banco, começa vazio.
/// Caixa: a peça (N) entra logo depois de a caixa ser gasta (C), na linha seguinte do mesmo personagem.
void seed_seen(bool box) {
	bool empty = false, log = false;
	if (run("SELECT NOT EXISTS (SELECT 1 FROM `midgard_afixo_caiu` WHERE `fonte` = " + std::string(box ? "1" : "0") + "), EXISTS (SELECT 1 FROM `information_schema`.`tables` WHERE `table_schema` = DATABASE() AND `table_name` = 'picklog')")
		&& SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		char *a = nullptr, *b = nullptr;
		Sql_GetData(mmysql_handle, 0, &a, nullptr);
		Sql_GetData(mmysql_handle, 1, &b, nullptr);
		empty = a != nullptr && *a == '1';
		log = b != nullptr && *b == '1';
	}
	Sql_FreeResult(mmysql_handle);
	if (!empty || !log)
		return;
	std::string affix;
	for (int32 i = 0; i < 5; ++i) {
		const std::string n = std::to_string(i);
		affix += ", IF(p.`option_id" + n + "` > 0, CONCAT(p.`option_id" + n + "`, ':', p.`option_val" + n + "`), NULL)";
	}
	run("INSERT INTO `midgard_afixo_caiu` (`account_id`, `at`, `affix`, `fonte`) SELECT COALESCE(g.`principal_id`, c.`account_id`), p.`time`, CONCAT_WS(','" + affix
		+ "), " + (box ? "1" : "0") + " FROM `picklog` p" + (box ? " JOIN `picklog` b ON b.`id` = p.`id` - 1 AND b.`char_id` = p.`char_id` AND b.`type` = 'C' AND b.`amount` < 0" : "") + " JOIN `char` c ON c.`char_id` = p.`char_id` LEFT JOIN `midgard_grupo_conta` g ON g.`account_id` = c.`account_id`"
		" WHERE p.`type` = '" + (box ? "N" : "P") + "' AND p.`amount` > 0 AND p.`option_id0` > 0 AND p.`time` >= UTC_TIMESTAMP() - INTERVAL " + std::to_string(SEEN_DAYS) + " DAY");
	ShowStatus("Midgard: histórico de afixos (%s) começou com %u item(ns) do picklog.\n", box ? "caixas" : "monstros", static_cast<uint32>(Sql_NumRowsAffected(mmysql_handle)));
}

/// O que caiu para a conta nos últimos dias e o que os personagens dela vestem (#1885).
std::string seen(uint32 account) {
	save_seen();
	std::string items[2], worn;
	std::set<std::string> days[2];
	for (int32 box = 0; box < 2; ++box) {
		if (!run("SELECT DATE(`at`), `affix` FROM `midgard_afixo_caiu` WHERE `account_id` = " + std::to_string(account) + " AND `fonte` = " + std::to_string(box) + " ORDER BY `at` DESC LIMIT " + std::to_string(MAX_SEEN)))
			return "err|Não consegui ler o histórico; veja o log do servidor.";
		while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
			char *d = nullptr, *a = nullptr;
			Sql_GetData(mmysql_handle, 0, &d, nullptr);
			Sql_GetData(mmysql_handle, 1, &a, nullptr);
			if (d == nullptr || a == nullptr)
				continue;
			days[box].insert(d);
			items[box] += (items[box].empty() ? "" : ";") + std::string(a);
		}
		Sql_FreeResult(mmysql_handle);
	}
	std::map<int32, int32> uses;
	if (run("SELECT i.`option_id0`, i.`option_id1`, i.`option_id2`, i.`option_id3`, i.`option_id4` FROM `inventory` i JOIN `char` c ON c.`char_id` = i.`char_id` WHERE c.`account_id` IN ("
			+ contas_sql(account) + ") AND i.`equip` <> 0 AND i.`option_id0` + i.`option_id1` + i.`option_id2` + i.`option_id3` + i.`option_id4` > 0")) {
		while (SQL_SUCCESS == Sql_NextRow(mmysql_handle))
			for (size_t k = 0; k < 5; ++k) {
				char* d = nullptr;
				Sql_GetData(mmysql_handle, k, &d, nullptr);
				if (const int32 opt = d != nullptr ? std::atoi(d) : 0; opt > 0)
					++uses[opt];
			}
		Sql_FreeResult(mmysql_handle);
	}
	for (const auto& [opt, n] : uses)
		worn += (worn.empty() ? "[" : ",[") + std::to_string(opt) + "," + std::to_string(n) + "]";
	return "ok|{\"dias\":" + std::to_string(days[0].size()) + ",\"itens\":\"" + items[0] + "\",\"dcaixas\":" + std::to_string(days[1].size()) + ",\"caixas\":\"" + items[1] + "\",\"uso\":[" + worn + "]}";
}

}  // namespace

bool has_card(const t_itemid (&card)[MAX_SLOTS]) {
	if (itemdb_isspecial(card[0]))
		return false;
	for (const t_itemid c : card) {
		const std::shared_ptr<item_data> id = c != 0 ? item_db.find(c) : nullptr;
		if (id != nullptr && id->type == IT_CARD)
			return true;
	}
	return false;
}

bool card_guard_on(const map_session_data* sd) {
	if (sd == nullptr || !ready() || population_engine_is_population_pc(sd->id))
		return false;
	const s_guard* g = load(conta_de(*sd));
	return g == nullptr || g->card;  // banco fora: melhor segurar
}

bool card_locked(const map_session_data* sd, const item& it) {
	// as cartas primeiro: quase nenhum item tem, e aí a conta nem é consultada
	return it.nameid != 0 && has_card(it.card) && gear(item_db.find(it.nameid).get()) && card_guard_on(sd);
}

std::string guard_why(map_session_data* sd, const item& it, int32 module) {
	if (sd == nullptr || !ready())
		return "";  // Midgard desligado: sem proteções, como antes delas
	const s_guard* g = load(conta_de(*sd));
	if (g == nullptr)
		return "kafra";  // banco fora: melhor não mexer
	if ((g->kafra & module) && it.unique_id != 0 && g_kafra.count(it.unique_id))
		return "kafra";
	if ((module & (GUARD_RECYCLE | GUARD_SELL)) && card_locked(sd, it))
		return "card";
	for (const s_item_randomoption& o : it.option) {
		if (o.id == 0)
			continue;
		const auto r = g->affix.find(o.id);
		if (r != g->affix.end() && (r->second.mods & module) && o.value >= r->second.min)
			return "affix:" + std::to_string(o.id);
	}
	if (g->any.on && (g->any.mods & module)) {
		for (const s_item_randomoption& o : it.option) {
			const int32 least = o.id != 0 ? affix_at(o.id, g->any.pct) : 0;
			if (least > 0 && o.value >= least)
				return (g->any.pct == 100 ? "perfect:" : "pct:") + std::to_string(o.id);
		}
	}
	if (g->combo.on && (g->combo.mods & module) && static_cast<int32>(g->fav.size()) >= g->combo.n) {
		int32 n = 0, first = 0;
		for (const s_item_randomoption& o : it.option)
			if (o.id != 0 && g->fav.count(o.id) && o.value >= affix_at(o.id, g->combo.pct) && ++n == 1)
				first = o.id;
		if (n >= g->combo.n)
			return "combo:" + std::to_string(first);
	}
	return "";
}

bool guarded(map_session_data* sd, const item& it, int32 module) {
	return !guard_why(sd, it, module).empty();
}

bool locked_copies(const map_session_data& sd, std::set<int32>& out, bool lixo) {
	if (!ready() || !run("SELECT `k`, `v` FROM `midgard_client_data` WHERE `scope` = 2 AND `owner` = " + std::to_string(sd.status.char_id)
			+ " AND `space` = 'marks' AND (`k` LIKE 'l:%'" + (lixo ? " OR `k` LIKE 't:%'" : "") + ")"))
		return false;
	std::unordered_set<uint32> piles;
	std::map<std::string, int32> gears;   // versão sem os extras -> cópias travadas; -1 = todas
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		char *k = nullptr, *v = nullptr;
		Sql_GetData(mmysql_handle, 0, &k, nullptr);
		Sql_GetData(mmysql_handle, 1, &v, nullptr);
		if (k == nullptr || v == nullptr)
			continue;
		const std::string sig = k + 2;
		if (sig.compare(0, 2, "e:") != 0) {
			piles.insert(static_cast<uint32>(std::strtoul(sig.c_str(), nullptr, 10)));
			continue;
		}
		const std::string version = sig.substr(2, sig.rfind(':') - 2);
		const int32 n = std::atoi(v);
		int32& total = gears[version];
		total = n < 0 || total < 0 ? -1 : total + n;
	}
	Sql_FreeResult(mmysql_handle);
	std::map<std::string, std::vector<int32>> copies;
	for (int32 i = 0; i < MAX_INVENTORY; ++i) {
		const item& it = sd.inventory.u.items_inventory[i];
		if (it.nameid == 0 || it.amount <= 0)
			continue;
		if (piles.count(it.nameid))
			out.insert(i);
		if (gears.empty() || it.equip != 0)
			continue;
		std::string version = std::to_string(it.nameid) + ":" + std::to_string(it.refine) + ":", options;
		for (int32 c = 0; c < 4; ++c)
			version += (c ? "." : "") + std::to_string(it.card[c]);
		for (const s_item_randomoption& o : it.option)
			if (o.id > 0)
				options += (options.empty() ? "" : "/") + std::to_string(o.id) + "." + std::to_string(o.value) + "." + std::to_string(static_cast<int32>(o.param));
		version += ":" + options;
		if (gears.count(version))
			copies[version].push_back(i);
	}
	for (const auto& [version, list] : copies) {
		// Diferem num dos extras (identificado, quebrado, grade, vínculo): a trava é de uma delas e daqui não se sabe qual. Todas ficam.
		const item& first = sd.inventory.u.items_inventory[list.front()];
		const bool same = std::all_of(list.begin(), list.end(), [&](int32 i) {
			const item& it = sd.inventory.u.items_inventory[i];
			return it.identify == first.identify && it.attribute == first.attribute && it.enchantgrade == first.enchantgrade && it.bound == first.bound;
		});
		const int32 n = gears[version];
		const size_t keep = n < 0 || !same ? list.size() : std::min(list.size(), static_cast<size_t>(n));
		out.insert(list.begin(), list.begin() + keep);
	}
	return true;
}

bool item_kafra(uint64 uid) {
	return uid != 0 && g_kafra.count(uid) != 0;
}

void item_from_storage(map_session_data* sd, int32 idx) {
	if (sd == nullptr || idx < 0 || idx >= MAX_INVENTORY || !ready() || population_engine_is_population_pc(sd->id))
		return;
	// A Caixa de Itens tira os itens com o mesmo tipo de log do armazém, dentro do origin_scope dela.
	const char* scope = current_origin_scope();
	if (scope != nullptr && !std::strcmp(scope, "caixa"))
		return;
	const item& it = sd->inventory.u.items_inventory[idx];
	if (it.unique_id == 0 || !gear(sd->inventory_data[idx]) || !g_kafra.insert(it.unique_id).second)
		return;
	run("INSERT IGNORE INTO `midgard_item_kafra` VALUES (" + std::to_string(it.unique_id) + ", UTC_TIMESTAMP())");
}

void item_kafra_inherit(uint64 old_uid, uint64 new_uid) {
	if (!item_kafra(old_uid) || new_uid == 0 || !g_kafra.insert(new_uid).second)
		return;
	run("INSERT IGNORE INTO `midgard_item_kafra` VALUES (" + std::to_string(new_uid) + ", UTC_TIMESTAMP())");
}

void affix_seen(const map_session_data* sd, const item& it, bool box) {
	std::string affix;
	for (const s_item_randomoption& o : it.option)
		if (o.id > 0)
			affix += (affix.empty() ? "" : ",") + std::to_string(o.id) + ":" + std::to_string(o.value);
	if (affix.empty() || sd == nullptr || !ready() || population_engine_is_population_pc(sd->id))
		return;
	const time_t now = std::time(nullptr);
	g_seen.push_back({ conta_de(*sd), now, affix, box });
	if (g_seen.size() >= 100 || now - g_seen_saved >= 60)
		save_seen();
}

int32 item_guard_ui(const int32 fd, map_session_data* sd, const char* message) {
	char req[16] = "", verb[8] = "";
	int32 a = 0, b = 0, c = 0;
	if (sd == nullptr || message == nullptr || std::sscanf(message, "%15[0-9] %7s", req, verb) < 2)
		return -1;
	if (!ready() || !sd->vars_ok || population_engine_is_population_pc(sd->id)) {
		ui_reply(fd, req, "err|Personagem ainda carregando.");
		return 0;
	}
	const uint32 account = conta_de(*sd);
	if (!std::strcmp(verb, "inv")) {
		ui_reply(fd, req, "ok|" + inventory_marks(sd));
		return 0;
	}
	if (!std::strcmp(verb, "mark")) {  // menu do item (#290): pôr ou tirar a marca sem passar pela Kafra
		if (std::sscanf(message, "%*s %*s %d %d", &a, &b) != 2 || a < 0 || a >= MAX_INVENTORY || (b != 0 && b != 1)) {
			ui_reply(fd, req, "err|Pedido inválido.");
			return 0;
		}
		item& it = sd->inventory.u.items_inventory[a];
		if (it.nameid == 0 || it.amount <= 0 || !gear(sd->inventory_data[a])) {
			ui_reply(fd, req, "err|Só equipamento pode ser marcado. A mochila mudou?");
			return 0;
		}
		if (it.unique_id == 0)
			item_uid(sd, a);  // equipamento antigo sem id ganha um agora
		const std::string uid = std::to_string(it.unique_id);
		if (b ? g_kafra.insert(it.unique_id).second : g_kafra.erase(it.unique_id) != 0)
			run(b ? "INSERT IGNORE INTO `midgard_item_kafra` VALUES (" + uid + ", UTC_TIMESTAMP())"
				: "DELETE FROM `midgard_item_kafra` WHERE `unique_id` = " + uid);
		ui_reply(fd, req, "ok|" + inventory_marks(sd));
		return 0;
	}
	if (!std::strcmp(verb, "caiu")) {
		ui_reply(fd, req, seen(account));
		return 0;
	}
	const s_guard* loaded = load(account);
	if (loaded == nullptr) {
		ui_reply(fd, req, "err|Não consegui ler as proteções; veja o log do servidor.");
		return 0;
	}
	s_guard& g = g_accounts[account];
	if (!std::strcmp(verb, "set")) {
		if (std::sscanf(message, "%*s %*s %d %d %d", &a, &b, &c) != 3 || a < 1 || a > MAX_OPTION || b < 0 || b > 1000000 || c < 0 || c > ALL) {
			ui_reply(fd, req, "err|Afixo inválido.");
			return 0;
		}
		if (c != 0 && !g.affix.count(a) && g.affix.size() >= MAX_AFFIX) {
			ui_reply(fd, req, "err|Limite de " + std::to_string(MAX_AFFIX) + " afixos protegidos.");
			return 0;
		}
		const std::string key = "a" + std::to_string(a);
		if (!save(account, key, c ? std::to_string(b) + "_" + std::to_string(c) : "")) {
			ui_reply(fd, req, "err|Não consegui gravar; veja o log do servidor.");
			return 0;
		}
		if (c)
			g.affix[a] = { b, c };
		else
			g.affix.erase(a);
	} else if (!std::strcmp(verb, "kafra")) {
		if (std::sscanf(message, "%*s %*s %d", &a) != 1 || a < 0 || a > ALL) {
			ui_reply(fd, req, "err|Ajuste inválido.");
			return 0;
		}
		if (!save(account, "kafra", std::to_string(a))) {
			ui_reply(fd, req, "err|Não consegui gravar; veja o log do servidor.");
			return 0;
		}
		g.kafra = a & KAFRA_ALL;
	} else if (!std::strcmp(verb, "perfect")) {  // afixo perfeito (#319)
		if (std::sscanf(message, "%*s %*s %d", &a) != 1 || a < 0 || a > ALL) {
			ui_reply(fd, req, "err|Ajuste inválido.");
			return 0;
		}
		if (!save(account, "perfect", std::to_string(a))) {
			ui_reply(fd, req, "err|Não consegui gravar; veja o log do servidor.");
			return 0;
		}
		parse_any(std::to_string(a).c_str(), g.any);
	} else if (!std::strcmp(verb, "geral")) {  // qualquer afixo a partir de X% (#1885)
		if (std::sscanf(message, "%*s %*s %d %d %d", &a, &b, &c) != 3 || (a != 0 && a != 1) || b < 0 || b > ALL || c < 50 || c > 100) {
			ui_reply(fd, req, "err|Ajuste inválido.");
			return 0;
		}
		if (!save(account, "perfect", std::to_string(b) + "_" + std::to_string(a) + "_" + std::to_string(c))) {
			ui_reply(fd, req, "err|Não consegui gravar; veja o log do servidor.");
			return 0;
		}
		g.any = { a != 0, b, c };
	} else if (!std::strcmp(verb, "combo")) {  // N favoritos no mesmo item (#1885)
		int32 d = 0;
		if (std::sscanf(message, "%*s %*s %d %d %d %d", &a, &b, &c, &d) != 4 || (a != 0 && a != 1) || b < 0 || b > ALL || c < 30 || c > 100 || d < 2 || d > 4) {
			ui_reply(fd, req, "err|Ajuste inválido.");
			return 0;
		}
		if (!save(account, "combo", std::to_string(b) + "_" + std::to_string(a) + "_" + std::to_string(c) + "_" + std::to_string(d))) {
			ui_reply(fd, req, "err|Não consegui gravar; veja o log do servidor.");
			return 0;
		}
		g.combo = { a != 0, b, c, d };
	} else if (!std::strcmp(verb, "fav")) {  // favoritos (#1885)
		std::istringstream in(message);
		std::string skip, text;
		std::set<int32> opts;
		in >> skip >> skip >> a >> text;
		if (!in || (a != 0 && a != 1) || !each(text, [&](const char* part) {
				int32 opt = 0, end = 0;
				if (std::sscanf(part, "%d%n", &opt, &end) != 1 || part[end] != '\0' || opt < 1 || opt > MAX_OPTION)
					return false;
				opts.insert(opt);
				return true;
			})) {
			ui_reply(fd, req, "err|Afixo inválido.");
			return 0;
		}
		for (const int32 opt : opts) {
			if (a && !g.fav.count(opt) && g.fav.size() >= MAX_AFFIX)
				break;
			if ((a != 0) == (g.fav.count(opt) != 0))
				continue;
			if (!save(account, "f" + std::to_string(opt), a ? "1" : "")) {
				ui_reply(fd, req, "err|Não consegui gravar; veja o log do servidor.");
				return 0;
			}
			if (a)
				g.fav.insert(opt);
			else
				g.fav.erase(opt);
		}
	} else if (!std::strcmp(verb, "lote")) {  // várias linhas num pedido (#1885)
		std::istringstream in(message);
		std::string skip, text;
		std::map<int32, s_rule> rules;
		in >> skip >> skip >> text;
		if (!in || !each(text, [&](const char* part) {
				int32 opt = 0, end = 0;
				s_rule r;
				if (std::sscanf(part, "%d:%d:%d%n", &opt, &r.min, &r.mods, &end) != 3 || part[end] != '\0' || opt < 1 || opt > MAX_OPTION || r.min < 0 || r.min > 1000000 || r.mods < 0 || r.mods > ALL)
					return false;
				rules[opt] = r;
				return true;
			})) {
			ui_reply(fd, req, "err|Afixo inválido.");
			return 0;
		}
		for (const auto& [opt, r] : rules) {
			if (r.mods != 0 && !g.affix.count(opt) && g.affix.size() >= MAX_AFFIX) {
				ui_reply(fd, req, "err|Limite de " + std::to_string(MAX_AFFIX) + " afixos protegidos.");
				return 0;
			}
			if (!save(account, "a" + std::to_string(opt), r.mods ? std::to_string(r.min) + "_" + std::to_string(r.mods) : "")) {
				ui_reply(fd, req, "err|Não consegui gravar; veja o log do servidor.");
				return 0;
			}
			if (r.mods)
				g.affix[opt] = r;
			else
				g.affix.erase(opt);
		}
	} else if (!std::strcmp(verb, "card")) {  // carta equipada (#1282)
		if (std::sscanf(message, "%*s %*s %d", &a) != 1 || (a != 0 && a != 1)) {
			ui_reply(fd, req, "err|Ajuste inválido.");
			return 0;
		}
		if (!save(account, "card", std::to_string(a))) {
			ui_reply(fd, req, "err|Não consegui gravar; veja o log do servidor.");
			return 0;
		}
		g.card = a != 0;
	} else if (std::strcmp(verb, "get") != 0) {
		ui_reply(fd, req, "err|Pedido desconhecido.");
		return 0;
	}
	ui_reply(fd, req, state(sd, g));
	return 0;
}

void item_guard_init() {
	g_kafra.clear();
	g_accounts.clear();
	if (!run("SELECT `unique_id` FROM `midgard_item_kafra`"))
		return;
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		char* d = nullptr;
		Sql_GetData(mmysql_handle, 0, &d, nullptr);
		const uint64 uid = std::strtoull(d != nullptr ? d : "0", nullptr, 10);
		if (uid != 0)
			g_kafra.insert(uid);
	}
	Sql_FreeResult(mmysql_handle);
	ShowStatus("Midgard: %u equipamento(s) com a marca da Kafra.\n", static_cast<uint32>(g_kafra.size()));
	seed_seen(false);
	seed_seen(true);
}

void item_guard_final() {
	if (ready())
		save_seen();
	g_kafra.clear();
	g_accounts.clear();
}

}  // namespace midgard
