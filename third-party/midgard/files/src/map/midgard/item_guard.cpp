// Midgard -- proteções de item (#284, #285). Ver item_guard.hpp.

#include "item_guard.hpp"

#include <algorithm>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <map>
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
constexpr size_t MAX_AFFIX = 60;     ///< linhas por conta; a resposta do get cabe folgada
constexpr int32 MAX_OPTION = 32767;  ///< s_item_randomoption::id é int16

struct s_rule {
	int32 min = 0, mods = 0;
};
struct s_guard {
	int32 kafra = KAFRA_ALL;
	int32 perfect = 0;  ///< afixo perfeito (#319): nasce desligado nos dois módulos
	bool card = true;   ///< carta equipada (#1282): nasce ligada
	std::map<int32, s_rule> affix;
};

std::unordered_set<uint64> g_kafra;      ///< unique_id dos equipamentos que já saíram da Kafra
std::map<uint32, s_guard> g_accounts;    ///< cache por conta; só o @guardui escreve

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
			g.perfect = std::atoi(v) & ALL;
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
	return "ok|{\"kafra\":" + std::to_string(g.kafra) + ",\"perfect\":" + std::to_string(g.perfect) + ",\"card\":" + (g.card ? "1" : "0") + ",\"affix\":[" + affix + "],\"inv\":"
		+ inventory_marks(sd) + "}";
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
	if (g->perfect & module) {
		for (const s_item_randomoption& o : it.option) {
			const int32 ceil = o.id != 0 ? affix_ceiling(o.id) : 0;
			if (ceil > 0 && o.value >= ceil)
				return "perfect:" + std::to_string(o.id);
		}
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
		g.perfect = a;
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
}

void item_guard_final() {
	g_kafra.clear();
	g_accounts.clear();
}

}  // namespace midgard
