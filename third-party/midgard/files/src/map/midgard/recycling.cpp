// Midgard -- Central de Reciclagem (DEC-09, DEC-10). Ver recycling.hpp.
//
// Segurança: `list` fotografa a mochila e gera um token; `go` só aceita aquele token, uma vez, e
// confere item por item contra a foto antes de apagar o primeiro. Tudo ou nada.

#include "recycling.hpp"

#include <algorithm>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <map>
#include <set>
#include <string>
#include <utility>
#include <vector>

#include <common/db.hpp>
#include <common/showmsg.hpp>
#include <common/sql.hpp>
#include <common/timer.hpp>

#include "../autocaca/autoitens.hpp"
#include "../clif.hpp"
#include "../itemdb.hpp"
#include "../log.hpp"
#include "../map.hpp"
#include "../mapreg.hpp"
#include "../mod_store.hpp"
#include "../pc.hpp"
#include "../population_engine.hpp"
#include "../script.hpp"
#include "midgard.hpp"
#include "observatory.hpp"

namespace midgard {

namespace {

constexpr const char* MODULE = "recycling";
constexpr t_tick SLOW = 50;

struct s_entry {
	item it{};         ///< como estava no `list`
	bool card = false;
	int32 gain = 0;    ///< por unidade
	int32 pct = 100;
	int32 pick = 0;    ///< unidades escolhidas
};
struct s_batch {
	std::string token;
	bool automatic = false;
	std::map<int32, s_entry> items;
};
std::map<std::pair<uint32, bool>, s_batch> g_batches;  ///< personagem e se é automático; um lote de cada por vez
uint32 g_token = 0;

struct s_origin_row {
	std::string origin, detail;
	int32 ref = 0;
};

int32 cfg(const char* key, int64 fallback) {
	return static_cast<int32>(std::clamp<int64>(config_int(MODULE, key, fallback), 0, 1000000));
}

int32 dust_of(uint16 level) {
	return level >= 200 ? cfg("dust_200", 12) : level >= 150 ? cfg("dust_150", 8) : level >= 100 ? cfg("dust_100", 4)
		: level >= 50 ? cfg("dust_50", 2) : cfg("dust_1", 1);
}

/// 100, o percentual da origem desconhecida, ou 0 (não recicla).
int32 origin_pct(const s_origin_row* o) {
	if (o == nullptr)
		return std::min(100, cfg("unknown_pct", 50));
	if (o->origin == "mob_drop" || o->origin == "mvp" || o->origin == "steal")
		return 100;
	if (o->origin == "script" && (o->detail == "AffixForge_Drops" || (o->detail == "item" && o->ref >= 55000 && o->ref <= 55005)))
		return 100;
	return 0;
}

bool is_gear(const item_data& id) {
	return id.type == IT_ARMOR || id.type == IT_WEAPON || id.type == IT_SHADOWGEAR;
}

/// Motivo de o item não entrar na lista ("" = entra). Não olha a origem.
const char* protected_why(const item& it, const item_data& id) {
	if (it.equip != 0)
		return "equip";
	if (it.equipSwitch != 0)
		return "switch";
	if (it.favorite != 0)
		return "fav";
	if (it.expire_time != 0)
		return "rent";
	if (it.bound != 0)
		return "bound";
	if (it.enchantgrade != 0)
		return "grade";
	if (is_gear(id)) {
		if (id.equip & EQP_COSTUME)
			return "costume";
		for (const t_itemid c : it.card)
			if (c != 0)
				return "card";
		if (it.refine > cfg("max_refine", 6))
			return "refine";
	}
	return "";
}

/// Origem de cada unique_id. false = erro de banco (melhor recusar do que tratar como desconhecida).
bool read_origins(const std::vector<uint64>& uids, std::map<uint64, s_origin_row>& out) {
	if (uids.empty())
		return true;
	std::string sql = "SELECT `unique_id`, `origin`, `origin_ref`, `detail` FROM `midgard_item_origin` WHERE `unique_id` IN (";
	for (size_t i = 0; i < uids.size(); ++i)
		sql += (i ? "," : "") + std::to_string(uids[i]);
	if (SQL_ERROR == Sql_QueryStr(mmysql_handle, (sql + ")").c_str())) {
		Sql_ShowDebug(mmysql_handle);
		return false;
	}
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		char* d[4] = {};
		for (size_t i = 0; i < 4; ++i)
			Sql_GetData(mmysql_handle, i, &d[i], nullptr);
		s_origin_row& o = out[std::strtoull(d[0] ? d[0] : "0", nullptr, 10)];
		o.origin = d[1] ? d[1] : "";
		o.ref = d[2] ? std::atoi(d[2]) : 0;
		o.detail = d[3] ? d[3] : "";
	}
	Sql_FreeResult(mmysql_handle);
	return true;
}

/// Cópias de cada carta já entregues ao álbum (mod item-collection-ui, por conta).
bool read_album(map_session_data* sd, std::map<t_itemid, int32>& out) {
	mod_store::s_target t;
	std::string error;
	std::vector<std::pair<std::string, mod_store::s_value>> rows;
	if (!mod_store::target("item-collection-ui", mod_store::SCOPE_ACCOUNT, sd, t, error) || !mod_store::read(t, "client.c", rows, error))
		return false;
	for (const auto& [id, value] : rows)
		out[static_cast<t_itemid>(std::strtoul(id.c_str(), nullptr, 10))] =
			static_cast<int32>(value.is_string ? std::atoi(value.text.c_str()) : value.number);
	return true;
}

int64 balance_reg(const char* name) {
	return reference_uid(add_str(name), 0);
}

void list(const int32 fd, map_session_data* sd, const char* req) {
	const std::pair<uint32, bool> chr(sd->status.char_id, false);
	g_batches.erase(chr);
	std::vector<uint64> uids;
	for (int32 i = 0; i < MAX_INVENTORY; ++i) {
		const item& it = sd->inventory.u.items_inventory[i];
		if (it.nameid != 0 && sd->inventory_data[i] != nullptr && is_gear(*sd->inventory_data[i]) && it.unique_id != 0)
			uids.push_back(it.unique_id);
	}
	flush_item_origins();
	std::map<uint64, s_origin_row> origins;
	std::map<t_itemid, int32> album;
	if (!read_origins(uids, origins)) {
		ui_reply(fd, req, "err|Não consegui ler a origem dos itens; veja o log do servidor.");
		return;
	}
	if (!read_album(sd, album)) {
		ui_reply(fd, req, "err|Não consegui ler o álbum de cartas; veja o log do servidor.");
		return;
	}
	s_batch batch;
	batch.token = std::to_string(++g_token) + "x" + std::to_string(gettick() % 100000);
	const int32 need[4] = { 0, cfg("need_normal", 10), cfg("need_boss", 3), cfg("need_mvp", 1) };
	const int32 essence[4] = { 0, cfg("card_normal", 1), cfg("card_boss", 5), cfg("card_mvp", 15) };
	// itens: [índice, ganho por unidade, tipo (0 equipamento, 1 carta), percentual | nível da carta, nosell | faltam no álbum]
	std::string items, locked;
	for (int32 i = 0; i < MAX_INVENTORY; ++i) {
		const item& it = sd->inventory.u.items_inventory[i];
		const item_data* id = sd->inventory_data[i];
		if (it.nameid == 0 || it.amount <= 0 || id == nullptr || (!is_gear(*id) && id->type != IT_CARD))
			continue;
		s_entry e;
		e.it = it;
		e.card = !is_gear(*id);
		std::string why = protected_why(it, *id);
		int32 a = 0, b = 0;
		if (why.empty() && e.card) {
			const int64 tier = mapreg_readreg(reference_uid(add_str("$@ICUI_tier"), it.nameid));
			if (tier < 1 || tier > 3)
				why = "enchant";
			else {
				const auto have = album.find(it.nameid);
				a = static_cast<int32>(tier);
				b = std::max(0, need[tier] - (have != album.end() ? have->second : 0));
				e.gain = essence[tier];
			}
		} else if (why.empty()) {
			const auto o = origins.find(it.unique_id);
			e.pct = it.unique_id != 0 && o != origins.end() ? origin_pct(&o->second) : origin_pct(nullptr);
			if (e.pct == 0)
				why = o != origins.end() ? "origin" : "unknown";
			e.gain = (dust_of(id->elv) * e.pct + 99) / 100;
			a = e.pct;
			b = id->flag.trade_restriction.sell ? 1 : 0;
		}
		if (why.empty() && e.gain <= 0)
			why = "zero";
		if (!why.empty()) {
			locked += (locked.empty() ? "[" : ",[") + std::to_string(i) + ",\"" + why + "\"]";
			continue;
		}
		items += (items.empty() ? "[" : ",[") + std::to_string(i) + "," + std::to_string(e.gain) + "," + (e.card ? "1," : "0,")
			+ std::to_string(a) + "," + std::to_string(b) + "]";
		batch.items.emplace(i, e);
	}
	const std::string out = "ok|{\"token\":\"" + batch.token + "\",\"dust\":" + std::to_string(pc_readaccountreg(sd, balance_reg("#MG_DUST")))
		+ ",\"card\":" + std::to_string(pc_readaccountreg(sd, balance_reg("#MG_CARD"))) + ",\"max\":" + std::to_string(cfg("max_batch", 200))
		+ ",\"items\":[" + items + "],\"locked\":[" + locked + "]}";
	g_batches[chr] = std::move(batch);
	ui_reply(fd, req, out);
}

void select(const int32 fd, map_session_data* sd, const char* req, const char* token, const char* picks) {
	const auto found = g_batches.find({ sd->status.char_id, token[0] == 'a' });
	if (found == g_batches.end() || found->second.token != token) {
		ui_reply(fd, req, "err|A lista mudou. Confira de novo.");
		return;
	}
	for (const char* p = picks; *p != '\0';) {
		char* end = nullptr;
		const long idx = std::strtol(p, &end, 10);
		long qty = 1;
		const bool number = end != p;
		if (number && *end == ':')
			qty = std::strtol(end + 1, &end, 10);
		const auto e = found->second.items.find(static_cast<int32>(idx));
		if (!number || (*end != ',' && *end != '\0') || e == found->second.items.end() || qty < 1 || qty > e->second.it.amount) {
			ui_reply(fd, req, "err|Seleção inválida. Confira de novo.");
			return;
		}
		e->second.pick = static_cast<int32>(qty);
		p = *end == ',' ? end + 1 : end;
	}
	ui_reply(fd, req, "ok|" + std::to_string(std::count_if(found->second.items.begin(), found->second.items.end(),
		[](const auto& e) { return e.second.pick > 0; })));
}

/// Continua sendo o mesmo item, no mesmo estado? (`id` é a linha do banco e muda a cada gravação.)
bool same(item now, item then) {
	now.id = then.id = 0;
	now.amount = then.amount = 0;
	return std::memcmp(&now, &then, sizeof(item)) == 0;
}

std::string item_json(const s_entry& e) {
	const item& it = e.it;
	std::string out = "{\"id\":" + std::to_string(it.nameid) + ",\"n\":" + std::to_string(e.pick) + ",\"g\":" + std::to_string(e.gain);
	if (!e.card) {
		out += ",\"uid\":\"" + std::to_string(it.unique_id) + "\",\"pct\":" + std::to_string(e.pct) + ",\"ident\":" + std::to_string(it.identify)
			+ ",\"refine\":" + std::to_string(it.refine) + ",\"attr\":" + std::to_string(it.attribute) + ",\"opt\":[";
		for (int32 k = 0; k < MAX_ITEM_RDM_OPT; ++k)
			out += (k ? ",[" : "[") + std::to_string(it.option[k].id) + "," + std::to_string(it.option[k].value) + "," + std::to_string(it.option[k].param) + "]";
		out += "]";
	}
	return out + "}";
}

void go(const int32 fd, map_session_data* sd, const char* req, const char* token, int32 rows, long long dust, long long card) {
	const auto found = g_batches.find({ sd->status.char_id, token[0] == 'a' });
	if (found == g_batches.end() || found->second.token != token) {
		ui_reply(fd, req, "err|A lista mudou. Nada foi reciclado.");
		return;
	}
	const s_batch batch = std::move(found->second);
	g_batches.erase(found);  // um token vale uma tentativa
	if (pc_cant_act(sd) || sd->mail.item[0].nameid != 0) {
		ui_reply(fd, req, "err|Feche armazém, loja, troca, correio ou conversa com NPC. Nada foi reciclado.");
		return;
	}
	int64 got_dust = 0, got_card = 0, units = 0;
	int32 count = 0;
	std::string json;
	for (const auto& [idx, e] : batch.items) {
		if (e.pick <= 0)
			continue;
		const item& now = sd->inventory.u.items_inventory[idx];
		if (now.amount < e.pick || sd->inventory_data[idx] == nullptr || !same(now, e.it)) {
			ui_reply(fd, req, "err|A mochila mudou depois da prévia. Nada foi reciclado.");
			return;
		}
		(e.card ? got_card : got_dust) += static_cast<int64>(e.gain) * e.pick;
		units += e.pick;
		++count;
		json += (json.empty() ? "" : ",") + item_json(e);
	}
	if (count == 0 || count != rows || got_dust != dust || got_card != card || units > cfg("max_batch", 200)) {
		ui_reply(fd, req, "err|A prévia não bate com o servidor. Nada foi reciclado.");
		return;
	}
	const t_tick start = gettick_nocache();
	const int64 dust_reg = balance_reg("#MG_DUST"), card_reg = balance_reg("#MG_CARD");
	const int64 new_dust = pc_readaccountreg(sd, dust_reg) + got_dust, new_card = pc_readaccountreg(sd, card_reg) + got_card;
	for (const auto& [idx, e] : batch.items)
		if (e.pick > 0)
			pc_delitem(sd, idx, e.pick, 2, 0, LOG_TYPE_OTHER);
	if (got_dust > 0)
		pc_setaccountreg(sd, dust_reg, new_dust);
	if (got_card > 0)
		pc_setaccountreg(sd, card_reg, new_card);
	clif_updatestatus(*sd, SP_WEIGHT);

	s_event event;
	event.operation_id = new_operation_id("recycle", sd->status.char_id);
	event.event_type = batch.automatic ? "recycling.auto" : "recycling.batch";
	event.source = "recycling";
	fill_actor(event, sd);
	event.payload = "{\"dust\":" + std::to_string(got_dust) + ",\"card\":" + std::to_string(got_card) + ",\"dust_after\":" + std::to_string(new_dust)
		+ ",\"card_after\":" + std::to_string(new_card) + ",\"items\":[" + json + "]}";
	value_save(sd, std::move(event));
	ui_reply(fd, req, "ok|{\"n\":" + std::to_string(units) + ",\"dust\":" + std::to_string(got_dust) + ",\"card\":" + std::to_string(got_card) + "}");
	const t_tick ms = DIFF_TICK(gettick_nocache(), start);
	if (ms > SLOW)
		ShowWarning("Midgard: reciclagem de %d linha(s) levou %d ms.\n", count, static_cast<int32>(ms));
}

// ---------------------------------------------------------------- automática (DEC-10)

/// Só em memória, por personagem, e só com a automática ligada.
struct s_fresh {
	std::map<uint64, item> gear;         ///< unique_id -> o equipamento como caiu
	std::map<t_itemid, int32> cards;     ///< cópias caídas de monstro que ainda não saíram
};
std::map<uint32, s_fresh> g_fresh;
constexpr size_t FRESH_LIMIT = 2000;

int64 reg(const char* name, int64 index = 0) {
	return reference_uid(add_str(name), static_cast<uint32>(index));
}
bool auto_on(const map_session_data* sd) {
	return sd->vars_ok && pc_readregistry(sd, reg("MG_RAUTO")) != 0;
}

/// Pode ser reciclado sem ninguém olhar? Não considera travas, que são do client.
bool auto_gear_ok(const item& it, const item_data& id) {
	if (!is_gear(id) || *protected_why(it, id) != '\0' || it.refine != 0 || it.attribute != 0 || id.flag.trade_restriction.sell)
		return false;
	for (const s_item_randomoption& o : it.option)
		if (o.id != 0)
			return false;
	// Drop raro (chance máxima entre os monstros, em 0,01%, já com as taxas do servidor). 0 = nenhum monstro dropa.
	return id.maxchance == -1 || id.maxchance > cfg("auto_rare", 50);
}
bool auto_allowed(map_session_data* sd, t_itemid nameid) {
	return pc_readaccountreg(sd, reg("#MG_RKEEP", nameid)) == 0 && !autoitens_has_rule(sd, nameid);
}
int32 auto_level(map_session_data* sd) {
	const int64 level = pc_readregistry(sd, reg("MG_RAUTO_LV"));
	return level > 0 ? static_cast<int32>(level) : 99;
}

/// Continua como caiu? Identificar não conta como mudança.
bool untouched(item now, item then) {
	now.identify = then.identify = 0;
	return same(now, then);
}

void auto_list(const int32 fd, map_session_data* sd, const char* req) {
	const std::pair<uint32, bool> key(sd->status.char_id, true);
	g_batches.erase(key);
	s_batch batch;
	batch.automatic = true;
	batch.token = "a" + std::to_string(++g_token) + "x" + std::to_string(gettick() % 100000);
	std::string items;
	int32 room = cfg("max_batch", 200);
	auto add = [&](int32 i, s_entry e, int32 qty) {
		items += (items.empty() ? "[" : ",[") + std::to_string(i) + "," + std::to_string(e.it.nameid) + "," + std::to_string(e.gain) + ","
			+ (e.card ? "1," : "0,") + std::to_string(qty) + "]";
		batch.items.emplace(i, std::move(e));
		room -= qty;
	};
	if (auto_on(sd)) {
		s_fresh& fresh = g_fresh[sd->status.char_id];
		const int32 level = auto_level(sd);
		std::map<uint64, int32> where;
		for (int32 i = 0; i < MAX_INVENTORY; ++i) {
			const item& it = sd->inventory.u.items_inventory[i];
			if (it.nameid != 0 && it.unique_id != 0)
				where[it.unique_id] = i;
		}
		for (auto g = fresh.gear.begin(); g != fresh.gear.end();) {
			const auto w = where.find(g->first);
			if (w == where.end() || !untouched(sd->inventory.u.items_inventory[w->second], g->second)) {
				g = fresh.gear.erase(g);  // saiu da mochila ou mudou: não é mais da automática
				continue;
			}
			const item_data* id = sd->inventory_data[w->second];
			s_entry e;
			e.it = sd->inventory.u.items_inventory[w->second];
			if (room > 0 && id != nullptr && id->elv <= level && auto_gear_ok(e.it, *id) && (e.gain = dust_of(id->elv)) > 0 && auto_allowed(sd, e.it.nameid))
				add(w->second, e, 1);
			++g;
		}
		std::map<t_itemid, int32> album;
		if (pc_readregistry(sd, reg("MG_RAUTO_CARD")) != 0 && !fresh.cards.empty() && read_album(sd, album))
			for (int32 i = 0; i < MAX_INVENTORY && room > 0; ++i) {
				const item& it = sd->inventory.u.items_inventory[i];
				const auto c = fresh.cards.find(it.nameid);
				if (it.nameid == 0 || c == fresh.cards.end() || sd->inventory_data[i] == nullptr || *protected_why(it, *sd->inventory_data[i]) != '\0'
					|| mapreg_readreg(reg("$@ICUI_tier", it.nameid)) != 1 || !auto_allowed(sd, it.nameid))
					continue;
				const auto have = album.find(it.nameid);
				const int32 missing = std::max(0, cfg("need_normal", 10) - (have != album.end() ? have->second : 0));
				const int32 qty = std::min({ c->second, it.amount - missing - 1, room });
				s_entry e;
				e.it = it;
				e.card = true;
				e.gain = cfg("card_normal", 1);
				if (qty > 0 && e.gain > 0)
					add(i, e, qty);
			}
	}
	const std::string out = "ok|{\"token\":\"" + batch.token + "\",\"items\":[" + items + "]}";
	if (!batch.items.empty())
		g_batches[key] = std::move(batch);
	ui_reply(fd, req, out);
}

/// Ajustes, "nunca reciclar", equipamentos da mochila do tipo que entraria (só exemplo) e os últimos lotes.
void auto_get(const int32 fd, map_session_data* sd, const char* req) {
	std::string keep, like;
	const int64 keep_var = add_str("#MG_RKEEP");
	DBIterator* iter = db_iterator(sd->regs.vars);
	DBKey key;
	for (DBData* d = iter->first(iter, &key); iter->exists(iter); d = iter->next(iter, &key)) {
		const script_reg_num* p = static_cast<const script_reg_num*>(db_data2ptr(d));
		if (script_getvarid(key.i64) == keep_var && p != nullptr && p->value != 0)
			keep += (keep.empty() ? "" : ",") + std::to_string(script_getvaridx(key.i64));
	}
	dbi_destroy(iter);
	const int32 level = auto_level(sd);
	std::set<t_itemid> shown;
	for (int32 i = 0; i < MAX_INVENTORY && shown.size() < 60; ++i) {
		const item& it = sd->inventory.u.items_inventory[i];
		const item_data* id = sd->inventory_data[i];
		if (it.nameid != 0 && id != nullptr && id->elv <= level && !shown.count(it.nameid) && auto_gear_ok(it, *id) && auto_allowed(sd, it.nameid)) {
			shown.insert(it.nameid);
			like += (like.empty() ? "" : ",") + std::to_string(it.nameid);
		}
	}
	std::string log;
	if (SQL_ERROR == Sql_QueryStr(mmysql_handle, ("SELECT TIMESTAMPDIFF(SECOND, '1970-01-01', `created_at`), JSON_VALUE(`payload`, '$.dust'), JSON_VALUE(`payload`, '$.card'),"
		" JSON_COMPACT(JSON_EXTRACT(`payload`, '$.items[*].id')), JSON_COMPACT(JSON_EXTRACT(`payload`, '$.items[*].n')) FROM `midgard_event`"
		" WHERE `event_type` = 'recycling.auto' AND `char_id` = " + std::to_string(sd->status.char_id) + " ORDER BY `created_at` DESC LIMIT 15").c_str()))
		Sql_ShowDebug(mmysql_handle);
	else {
		while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
			log += log.empty() ? "[" : ",[";
			for (size_t i = 0; i < 5; ++i) {
				char* d = nullptr;
				Sql_GetData(mmysql_handle, i, &d, nullptr);
				log += (i ? "," : "") + std::string(d != nullptr ? d : "0");
			}
			log += "]";
		}
		Sql_FreeResult(mmysql_handle);
	}
	ui_reply(fd, req, "ok|{\"on\":" + std::to_string(auto_on(sd) ? 1 : 0) + ",\"level\":" + std::to_string(level) + ",\"cards\":"
		+ std::to_string(pc_readregistry(sd, reg("MG_RAUTO_CARD")) != 0 ? 1 : 0) + ",\"keep\":[" + keep + "],\"like\":[" + like + "],\"log\":[" + log + "]}");
}

void automatic(const int32 fd, map_session_data* sd, const char* req, const char* op, const char* rest) {
	int32 a = 0, b = 0, c = 0;
	if (!std::strcmp(op, "list")) {
		auto_list(fd, sd, req);
		return;
	}
	if (!std::strcmp(op, "set") && std::sscanf(rest, "%d %d %d", &a, &b, &c) == 3 && b >= 1 && b <= 999) {
		pc_setregistry(sd, reg("MG_RAUTO"), a ? 1 : 0);
		pc_setregistry(sd, reg("MG_RAUTO_LV"), b);
		pc_setregistry(sd, reg("MG_RAUTO_CARD"), c ? 1 : 0);
		g_fresh.erase(sd->status.char_id);  // ajuste novo só vale para o que cair daqui em diante
	} else if (!std::strcmp(op, "keep") && std::sscanf(rest, "%d %d", &a, &b) == 2 && a > 0 && item_db.exists(static_cast<t_itemid>(a))) {
		pc_setaccountreg(sd, reg("#MG_RKEEP", a), b ? 1 : 0);
		if (!b) {
			const auto f = g_fresh.find(sd->status.char_id);
			if (f != g_fresh.end()) {
				f->second.cards.erase(static_cast<t_itemid>(a));
				for (auto g = f->second.gear.begin(); g != f->second.gear.end();)
					g = g->second.nameid == static_cast<t_itemid>(a) ? f->second.gear.erase(g) : std::next(g);
			}
		}
	} else if (std::strcmp(op, "get") != 0) {
		ui_reply(fd, req, "err|Ajuste inválido.");
		return;
	}
	auto_get(fd, sd, req);
}

}  // namespace

void recycling_born(map_session_data* sd, const item& it, const std::string& origin, int32 ref, const std::string& detail) {
	const item_data* id = itemdb_search(it.nameid);
	s_origin_row o;
	o.origin = origin;
	o.ref = ref;
	o.detail = detail;
	if (id == nullptr || origin == "mvp" || origin_pct(&o) != 100 || !enabled(MODULE) || !auto_on(sd) || !auto_gear_ok(it, *id))
		return;
	s_fresh& fresh = g_fresh[sd->status.char_id];
	if (fresh.gear.size() < FRESH_LIMIT)
		fresh.gear[it.unique_id] = it;
}

void recycling_moved(const map_session_data& sd, int32 amount, const item& it, bool drop) {
	if (amount < 0) {
		const auto f = g_fresh.find(sd.status.char_id);
		if (f == g_fresh.end())
			return;
		const auto c = f->second.cards.find(it.nameid);
		if (c != f->second.cards.end() && (c->second += amount) <= 0)
			f->second.cards.erase(c);
	} else if (drop && itemdb_type(it.nameid) == IT_CARD && enabled(MODULE) && !population_engine_is_population_pc(sd.id) && auto_on(&sd))
		g_fresh[sd.status.char_id].cards[it.nameid] += amount;
}

int32 recycling_ui(const int32 fd, map_session_data* sd, const char* message) {
	char req[16] = "", verb[8] = "", token[24] = "", rest[256] = "";
	if (sd == nullptr || message == nullptr || std::sscanf(message, "%15[0-9] %7s %23s %255[^\n]", req, verb, token, rest) < 2)
		return -1;
	if (!enabled(MODULE) || !enabled("origin")) {
		ui_reply(fd, req, "err|A Reciclagem está desligada. Ligue com @midgard enable recycling (a origem também precisa: @midgard enable origin).");
		return 0;
	}
	if (!sd->vars_ok || population_engine_is_population_pc(sd->id)) {
		ui_reply(fd, req, "err|Personagem ainda carregando.");
		return 0;
	}
	int32 rows = 0;
	long long dust = 0, card = 0;
	if (!std::strcmp(verb, "list"))
		list(fd, sd, req);
	else if (!std::strcmp(verb, "auto"))
		automatic(fd, sd, req, token, rest);
	else if (!std::strcmp(verb, "sel") && rest[0] != '\0')
		select(fd, sd, req, token, rest);
	else if (!std::strcmp(verb, "go") && std::sscanf(rest, "%d %lld %lld", &rows, &dust, &card) == 3)
		go(fd, sd, req, token, rows, dust, card);
	else
		ui_reply(fd, req, "err|Pedido desconhecido.");
	return 0;
}

void recycling_final() {
	g_batches.clear();
	g_fresh.clear();
}

}  // namespace midgard
