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
#include "../cashshop.hpp"
#include "caixas.hpp"
#include "../clif.hpp"
#include "../itemdb.hpp"
#include "../log.hpp"
#include "../map.hpp"
#include "../mapreg.hpp"
#include "../mod_store.hpp"
#include "../pc.hpp"
#include "../population_engine.hpp"
#include "../script.hpp"
#include "affix_ceiling.hpp"
#include "album.hpp"
#include "arsenal.hpp"
#include "grupo.hpp"
#include "grupo_interno.hpp"
#include "item_guard.hpp"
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
	int32 cap = 0;     ///< #476: teto da escolha além da pilha (automática: cópias além das que o Álbum ainda pede); 0 = só a pilha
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

/// Caixa cujo conteúdo recicla: qualquer uma que não se compre em loja de NPC nem no Cash Shop.
bool box_ok(int32 box) {
	if (box >= 55000 && box <= 55005)  // chests de equipamento do arpg
		return true;
	const std::shared_ptr<item_data> id = box > 0 ? item_db.find(static_cast<t_itemid>(box)) : nullptr;
	if (id == nullptr || id->maxchance == -1)  // -1 = vendida por NPC
		return false;
	// #713: a loja é a nativa (caixas.cpp) e a lista do que está à venda fica em cache, refeita quando a loja muda.
	return !caixas_cash_has(static_cast<int32>(id->nameid));
}

/// 100, o percentual da origem desconhecida, ou 0 (não recicla).
int32 origin_pct(const s_origin_row* o) {
	if (o == nullptr)
		return std::min(100, cfg("unknown_pct", 50));
	if (o->origin == "mob_drop" || o->origin == "mvp" || o->origin == "steal")
		return 100;
	if (o->origin == "script" && o->detail == "mercado_ctrl")  // pedido do usuário: o que vem do Mercado também recicla
		return std::min(100, cfg("market_pct", 100));
	if (o->origin == "script" && (o->detail == "AffixForge_Drops" || o->detail == "CompanionLoot" || (o->detail == "item" && box_ok(o->ref))))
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

/// Cópias de cada carta guardadas no Álbum de Cartas (DEC-29), por conta.
bool read_album(map_session_data* sd, std::map<t_itemid, int32>& out) {
	return album_copies(sd, out);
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
	const int32 need[4] = { 0, album_need(1), album_need(2), album_need(3) };
	const int32 essence[4] = { 0, cfg("card_normal", 1), cfg("card_boss", 5), cfg("card_mvp", 15) };
	// itens: [índice, ganho por unidade, tipo (0 equipamento, 1 carta), percentual | nível da carta, nosell | faltam no álbum,
	//         proteção da automática ("", "kafra", "affix:<opção>") | combos que ainda pedem a carta]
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
			const int64 tier = album_tier(it.nameid);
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
			+ std::to_string(a) + "," + std::to_string(b) + ",\"" + (e.card ? album_combo_need(sd, it.nameid) : guard_why(sd, it, GUARD_RECYCLE)) + "\"]";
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
		if (!number || (*end != ',' && *end != '\0') || e == found->second.items.end() || qty < 1 || qty > e->second.it.amount
				|| (e->second.cap > 0 && qty > e->second.cap)) {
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

/// Tira da mochila o que está marcado no lote, paga e grava: um salvamento e um evento por lote (DEC-08). Quem chama já conferiu tudo.
/// Devolve o Essence Dust pago, com o bônus do Arsenal.
int64 pay(map_session_data* sd, const s_batch& batch, int64 dust, int64 card, int64 units, const std::string& json) {
	const int64 got_dust = dust + arsenal_recycle(*sd, dust);
	const int64 dust_reg = balance_reg("#MG_DUST"), card_reg = balance_reg("#MG_CARD");
	// #1762: o saldo é da conta e espelhado entre os personagens dela. O que mudou enquanto o membro ainda carregava não chegou à cópia dele,
	// e gravar a partir dela apagaria a diferença: vale o de quem tem a conexão.
	map_session_data* const dono = sd->fd == 0 ? grupo_conexao_de(*sd) : nullptr;
	map_session_data* const saldo = dono != nullptr && dono->vars_ok ? dono : sd;
	const int64 new_dust = pc_readaccountreg(saldo, dust_reg) + got_dust, new_card = pc_readaccountreg(saldo, card_reg) + card;
	for (const auto& [idx, e] : batch.items)
		if (e.pick > 0)
			pc_delitem(sd, idx, e.pick, 2, 0, LOG_TYPE_OTHER);
	if (got_dust > 0)
		pc_setaccountreg(sd, dust_reg, new_dust);
	if (card > 0)
		pc_setaccountreg(sd, card_reg, new_card);
	clif_updatestatus(*sd, SP_WEIGHT);

	const char* kind = batch.automatic ? "recycle_auto" : "recycle";
	obs_workshop(*sd, "workshop", "recycle", "", units, 0);
	if (got_dust > 0)
		obs_workshop(*sd, "dust", kind, "", 1, got_dust);
	if (card > 0)
		obs_workshop(*sd, "essence", kind, "", 1, card);

	s_event event;
	event.operation_id = new_operation_id("recycle", sd->status.char_id);
	event.event_type = batch.automatic ? "recycling.auto" : "recycling.batch";
	event.source = "recycling";
	fill_actor(event, sd);
	event.payload = "{\"dust\":" + std::to_string(got_dust) + ",\"card\":" + std::to_string(card) + ",\"dust_after\":" + std::to_string(new_dust)
		+ ",\"card_after\":" + std::to_string(new_card) + ",\"items\":[" + json + "]}";
	value_save(sd, std::move(event));
	return got_dust;
}

void go(const int32 fd, map_session_data* sd, const char* req, const char* token, int32 rows, long long dust, long long card) {
	const auto found = g_batches.find({ sd->status.char_id, token[0] == 'a' });
	if (found == g_batches.end() || found->second.token != token) {
		ui_reply(fd, req, "err|A lista mudou. Nada foi reciclado.");
		return;
	}
	const s_batch batch = std::move(found->second);
	g_batches.erase(found);  // um token vale uma tentativa
	// #770: pc_cant_act não olha mais o armazém; a Reciclagem (manual e automática) continua esperando ele fechar.
	if (pc_cant_act(sd) || sd->state.storage_flag || sd->mail.item[0].nameid != 0) {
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
	got_dust = pay(sd, batch, got_dust, got_card, units, json);
	ui_reply(fd, req, "ok|{\"n\":" + std::to_string(units) + ",\"dust\":" + std::to_string(got_dust) + ",\"card\":" + std::to_string(got_card) + "}");
	const t_tick ms = DIFF_TICK(gettick_nocache(), start);
	if (ms > SLOW)
		ShowWarning("Midgard: reciclagem de %d linha(s) levou %d ms.\n", count, static_cast<int32>(ms));
}

// ---------------------------------------------------------------- automática (DEC-10)

constexpr int32 MAX_QTY = 100000;

struct s_rule {
	int32 trigger = 0, keep = 0, scope = 2;
	int32 affix = 0;  ///< 0 sem afixo, 1 até incomum, 2 até raro, 3 todos; a raridade só o client conhece
	bool active = false;
};

int64 reg(const char* name, int64 index = 0) {
	return reference_uid(add_str(name), static_cast<uint32>(index));
}
/// Personagem (2) ou conta (1): array por id do item, uma regra por número.
const char* rule_var(int32 scope) {
	return scope == 2 ? "MG_RRULE" : "#MG_RRULE";
}
int64 pack(const s_rule& r) {
	return (1LL << 42) | (static_cast<int64>(std::max(0, r.affix - 1)) << 43) | (static_cast<int64>(r.keep) << 22) | (static_cast<int64>(r.trigger) << 2) | (r.affix ? 2 : 0) | (r.active ? 1 : 0);
}
s_rule unpack(int64 v, int32 scope) {
	s_rule r;
	r.active = v & 1;
	r.affix = v & 2 ? 1 + static_cast<int32>((v >> 43) & 3) : 0;
	r.trigger = static_cast<int32>((v >> 2) & 0xFFFFF);
	r.keep = static_cast<int32>((v >> 22) & 0xFFFFF);
	r.scope = scope;
	return r;
}

/// A regra do personagem vale sobre a da conta.
std::map<t_itemid, s_rule> read_rules(map_session_data* sd) {
	std::map<t_itemid, s_rule> out;
	const int32 chr = add_str(rule_var(2)), acc = add_str(rule_var(1));
	DBIterator* iter = db_iterator(sd->regs.vars);
	DBKey key;
	for (DBData* d = iter->first(iter, &key); iter->exists(iter); d = iter->next(iter, &key)) {
		const int32 var = script_getvarid(key.i64);
		if (var != chr && var != acc)
			continue;
		const script_reg_num* p = static_cast<const script_reg_num*>(db_data2ptr(d));
		const t_itemid id = script_getvaridx(key.i64);
		if (p != nullptr && p->value != 0 && (var == chr || !out.count(id)))
			out[id] = unpack(p->value, var == chr ? 2 : 1);
	}
	dbi_destroy(iter);
	return out;
}

bool read_touched(const std::vector<uint64>& uids, std::set<uint64>& out) {
	if (uids.empty())
		return true;
	std::string sql = "SELECT `unique_id` FROM `midgard_item_touched` WHERE `unique_id` IN (";
	for (size_t i = 0; i < uids.size(); ++i)
		sql += (i ? "," : "") + std::to_string(uids[i]);
	if (SQL_ERROR == Sql_QueryStr(mmysql_handle, (sql + ")").c_str())) {
		Sql_ShowDebug(mmysql_handle);
		return false;
	}
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		char* d = nullptr;
		Sql_GetData(mmysql_handle, 0, &d, nullptr);
		out.insert(std::strtoull(d != nullptr ? d : "0", nullptr, 10));
	}
	Sql_FreeResult(mmysql_handle);
	return true;
}

/// Um ciclo da automática: o que tem regra ativa e passa nas proteções.
struct s_auto {
	s_batch batch;
	std::map<t_itemid, s_rule> rules;                ///< ativas
	std::vector<std::pair<int32, uint64>> slots;     ///< [índice, unique_id] dos equipamentos
	std::set<uint64> touched;
	bool cards = false;
};

/// Primeira parte, sem banco: regra, proteções e regras do Auto Sell e do Auto Store.
void auto_scan(map_session_data* sd, s_auto& a) {
	if (pc_readregistry(sd, reg("MG_RAUTO")) != 0)
		for (const auto& [id, r] : read_rules(sd))
			if (r.active)
				a.rules[id] = r;
	std::set<t_itemid> free;   // já se sabe que não têm regra no Auto Sell nem no Auto Store
	for (int32 i = 0; i < MAX_INVENTORY && !a.rules.empty(); ++i) {
		const item& it = sd->inventory.u.items_inventory[i];
		const item_data* id = sd->inventory_data[i];
		const auto rule = a.rules.find(it.nameid);
		if (it.nameid == 0 || it.amount <= 0 || id == nullptr || rule == a.rules.end() || *protected_why(it, *id) != '\0' || it.refine != 0 || it.attribute != 0)
			continue;
		s_entry e;
		e.it = it;
		e.card = id->type == IT_CARD;
		const bool affixes = std::any_of(std::begin(it.option), std::end(it.option), [](const s_item_randomoption& o) { return o.id != 0; });
		if (!e.card && (!is_gear(*id) || it.unique_id == 0 || (affixes && rule->second.affix == 0) || guarded(sd, it, GUARD_RECYCLE)))
			continue;
		if (!free.count(it.nameid)) {
			if (autoitens_has_rule(sd, it.nameid)) {
				a.rules.erase(rule);
				continue;
			}
			free.insert(it.nameid);
		}
		if (e.card)
			a.cards = true;
		else
			a.slots.emplace_back(i, it.unique_id);
		a.batch.items.emplace(i, e);
	}
}

/// Segunda parte: origem, álbum e itens alterados. Tira o que não vale nada e põe o ganho; `cap` = quantas cópias da carta podem sair.
/// false = não conseguiu ler (nada pode ser reciclado).
bool auto_values(map_session_data* sd, s_auto& a) {
	std::vector<uint64> uids;
	for (const auto& [i, uid] : a.slots)
		if (a.batch.items.count(i))
			uids.push_back(uid);
	flush_item_origins();
	std::map<uint64, s_origin_row> origins;
	std::map<t_itemid, int32> album;
	if (!read_origins(uids, origins) || !read_touched(uids, a.touched) || (a.cards && !read_album(sd, album)))
		return false;
	const int32 need[4] = { 0, album_need(1), album_need(2), album_need(3) };
	const int32 essence[4] = { 0, cfg("card_normal", 1), cfg("card_boss", 5), cfg("card_mvp", 15) };
	for (auto b = a.batch.items.begin(); b != a.batch.items.end();) {
		s_entry& e = b->second;
		int32 qty = 1;
		if (e.card) {
			const int64 tier = album_tier(e.it.nameid);
			const auto have = album.find(e.it.nameid);
			qty = tier < 1 || tier > 3 ? 0 : e.it.amount - std::max(0, need[tier] - (have != album.end() ? have->second : 0));
			e.gain = qty > 0 ? essence[tier] : 0;
			e.cap = qty;   // #476: o servidor recusa acima disto (antes o teto seguro ficava só no client)
		} else if (!a.touched.count(e.it.unique_id)) {
			const auto o = origins.find(e.it.unique_id);
			e.pct = origin_pct(o != origins.end() ? &o->second : nullptr);
			e.gain = (dust_of(sd->inventory_data[b->first]->elv) * e.pct + 99) / 100;
		}
		if (qty <= 0 || e.gain <= 0)
			b = a.batch.items.erase(b);
		else
			++b;
	}
	return true;
}

int32 auto_qty(const s_entry& e) {
	return e.card ? e.cap > 0 ? e.cap : e.it.amount : 1;
}

void auto_list(const int32 fd, map_session_data* sd, const char* req) {
	const std::pair<uint32, bool> key(sd->status.char_id, true);
	g_batches.erase(key);
	s_auto a;
	a.batch.automatic = true;
	a.batch.token = "a" + std::to_string(++g_token) + "x" + std::to_string(gettick() % 100000);
	auto_scan(sd, a);
	if (!auto_values(sd, a)) {
		ui_reply(fd, req, "err|Não consegui ler os dados dos itens; veja o log do servidor.");
		return;
	}
	std::string items, altered;
	for (const auto& [i, e] : a.batch.items)
		items += (items.empty() ? "[" : ",[") + std::to_string(i) + "," + std::to_string(e.it.nameid) + "," + std::to_string(e.gain) + ","
			+ (e.card ? "1," : "0,") + std::to_string(auto_qty(e)) + "]";
	for (const auto& [i, uid] : a.slots)
		if (a.touched.count(uid))
			altered += (altered.empty() ? "" : ",") + std::to_string(i);
	const std::string out = "ok|{\"token\":\"" + a.batch.token + "\",\"items\":[" + items + "],\"touched\":[" + altered + "]}";
	if (!a.batch.items.empty())
		g_batches[key] = std::move(a.batch);
	ui_reply(fd, req, out);
}

// ---------------------------------------------------------------- automática sem client (#1762)

constexpr t_tick AUTO_MS = 8000;         ///< o mesmo ritmo do client
constexpr t_tick AGAIN_MS = 60000;       ///< nada saiu e nada mudou na mochila: só confere de novo depois disto (o Álbum pode ter mudado)
struct s_pace {
	t_tick at = 0, idle_at = 0;
	std::string idle;                    ///< candidatos da última vez em que nada saiu
};
std::map<uint32, s_pace> g_pace;         ///< por personagem

/// A regra aceita os afixos desta cópia? Mesma conta do client (affixOk): até incomum, até raro ou todos.
bool affixes_ok(const s_rule& r, const item& it) {
	return r.affix == 3 || std::all_of(std::begin(it.option), std::end(it.option), [&](const s_item_randomoption& o) {
		const int32 tier = o.id != 0 ? affix_tier(o.id) : 1;
		return tier > 0 && tier <= r.affix + 1;
	});
}

/// Tira do ciclo os itens cuja soma de cópias não passa do gatilho.
void drop_below(s_auto& a) {
	std::map<t_itemid, int64> have;
	for (const auto& [i, e] : a.batch.items)
		have[e.it.nameid] += auto_qty(e);
	for (auto b = a.batch.items.begin(); b != a.batch.items.end();)
		b = have[b->second.it.nameid] <= a.rules[b->second.it.nameid].trigger ? a.batch.items.erase(b) : std::next(b);
}

void auto_get(const int32 fd, map_session_data* sd, const char* req) {
	std::string rules;
	for (const auto& [id, r] : read_rules(sd))
		rules += (rules.empty() ? "[" : ",[") + std::to_string(id) + "," + std::to_string(r.trigger) + "," + std::to_string(r.keep) + ","
			+ (r.active ? "1," : "0,") + std::to_string(r.affix) + "," + std::to_string(r.scope) + (autoitens_has_rule(sd, id) ? ",1]" : ",0]");
	// #1762: também o que os outros do grupo reciclaram, com o nome de quem foi.
	std::string log, who = std::to_string(sd->status.char_id);
	std::map<uint32, std::string> names;
	for (const map_session_data* s : grupo_todos(*sd))
		if (s->status.char_id != sd->status.char_id) {
			names[s->status.char_id] = grupo_jesc(s->status.name);
			who += "," + std::to_string(s->status.char_id);
		}
	if (SQL_ERROR == Sql_QueryStr(mmysql_handle, ("SELECT TIMESTAMPDIFF(SECOND, '1970-01-01', `created_at`), JSON_VALUE(`payload`, '$.dust'), JSON_VALUE(`payload`, '$.card'),"
		" JSON_COMPACT(JSON_EXTRACT(`payload`, '$.items[*].id')), JSON_COMPACT(JSON_EXTRACT(`payload`, '$.items[*].n')), e.`char_id` FROM `midgard_event` e"
		" WHERE `event_type` = 'recycling.auto' AND `char_id` IN (" + who + ") ORDER BY `created_at` DESC LIMIT 30").c_str()))
		Sql_ShowDebug(mmysql_handle);
	else {
		while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
			log += log.empty() ? "[" : ",[";
			for (size_t i = 0; i < 5; ++i) {
				char* d = nullptr;
				Sql_GetData(mmysql_handle, i, &d, nullptr);
				log += (i ? "," : "") + std::string(d != nullptr ? d : "0");
			}
			char* c = nullptr;
			Sql_GetData(mmysql_handle, 5, &c, nullptr);
			const auto name = names.find(static_cast<uint32>(std::strtoul(c != nullptr ? c : "0", nullptr, 10)));
			log += ",\"" + (name != names.end() ? name->second : std::string()) + "\"]";
		}
		Sql_FreeResult(mmysql_handle);
	}
	ui_reply(fd, req, "ok|{\"on\":" + std::string(pc_readregistry(sd, reg("MG_RAUTO")) != 0 ? "1" : "0") + ",\"rules\":[" + rules + "],\"log\":[" + log + "]}");
}

/// Grava a regra de um item. "" = gravou; senão o motivo.
std::string rule_set(map_session_data* sd, int32 id, s_rule r) {
	const std::shared_ptr<item_data> data = id > 0 ? item_db.find(static_cast<t_itemid>(id)) : nullptr;
	if (data == nullptr || (!is_gear(*data) && data->type != IT_CARD))
		return "Só equipamentos e cartas podem ter regra de reciclagem.";
	if (r.trigger < 0 || r.trigger > MAX_QTY || r.keep < 0 || r.keep > MAX_QTY || (r.scope != 1 && r.scope != 2))
		return "Use quantidades de 0 a 100000.";
	r.affix = std::clamp(r.affix, 0, 3);
	pc_setregistry(sd, reg(rule_var(r.scope), id), pack(r));
	pc_setregistry(sd, reg(rule_var(3 - r.scope), id), 0);
	return "";
}

/// #1789: a mesma regra para vários itens. `lista`: "<gatilho> <manter> <ativa> <afixos> <escopo> <item,item,...>".
void rules_many(const int32 fd, map_session_data* sd, const char* req, const char* lista) {
	int32 active = 0, usado = 0;
	s_rule r;
	if (std::sscanf(lista, "%d %d %d %d %d %n", &r.trigger, &r.keep, &active, &r.affix, &r.scope, &usado) < 5 || usado == 0) {
		ui_reply(fd, req, "err|Ajuste inválido.");
		return;
	}
	r.active = active != 0;
	int32 ok = 0, nao = 0;
	std::string por, quais;
	for (const char* p = lista + usado; *p != '\0';) {
		char* fim = nullptr;
		const int32 id = static_cast<int32>(std::strtol(p, &fim, 10));
		if (fim == p)
			break;
		if (const std::string why = rule_set(sd, id, r); why.empty())
			++ok;
		else {
			++nao;
			quais += (quais.empty() ? "" : ",") + std::to_string(id);
			if (por.empty())
				por = why;
		}
		p = *fim == ',' ? fim + 1 : fim;
	}
	ui_reply(fd, req, ok + nao == 0 ? "err|Nenhum item no pedido." : "ok|" + std::to_string(ok) + "|" + std::to_string(nao) + "|" + por + "|" + quais);
}

void automatic(const int32 fd, map_session_data* sd, const char* req, const char* op, const char* rest) {
	int32 id = 0, active = 0;
	s_rule r;
	if (!std::strcmp(op, "list")) {
		auto_list(fd, sd, req);
		return;
	}
	if (!std::strcmp(op, "on") && std::sscanf(rest, "%d", &active) == 1) {
		pc_setregistry(sd, reg("MG_RAUTO"), active ? 1 : 0);
	} else if (!std::strcmp(op, "set") && std::sscanf(rest, "%d %d %d %d %d %d", &id, &r.trigger, &r.keep, &active, &r.affix, &r.scope) == 6) {
		r.active = active != 0;
		if (const std::string why = rule_set(sd, id, r); !why.empty()) {
			ui_reply(fd, req, "err|" + why);
			return;
		}
	} else if (!std::strcmp(op, "del") && std::sscanf(rest, "%d", &id) == 1 && id > 0) {
		pc_setregistry(sd, reg(rule_var(1), id), 0);
		pc_setregistry(sd, reg(rule_var(2), id), 0);
	} else if (std::strcmp(op, "get") != 0) {
		ui_reply(fd, req, "err|Ajuste inválido.");
		return;
	}
	auto_get(fd, sd, req);
}

}  // namespace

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
	else if (!std::strcmp(verb, "auto") && !std::strcmp(token, "setm"))
		rules_many(fd, sd, req, std::strstr(message, " setm ") != nullptr ? std::strstr(message, " setm ") + 6 : "");   // a lista passa dos 255 do `rest`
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

int32 card_tier(t_itemid id) {
	return album_tier(id);
}

int32 card_need(int32 tier) {
	return album_need(tier);
}

bool card_album(map_session_data* sd, std::map<t_itemid, int32>& out) {
	return read_album(sd, out);
}

std::set<t_itemid> recycling_ruled(map_session_data* sd) {
	std::set<t_itemid> out;
	if (enabled(MODULE) && pc_readregistry(sd, reg("MG_RAUTO")) != 0)
		for (const auto& [id, r] : read_rules(sd))
			if (r.active)
				out.insert(id);
	return out;
}

bool recycling_auto_on(map_session_data* sd) {
	return sd != nullptr && sd->vars_ok && enabled(MODULE) && enabled("origin") && pc_readregistry(sd, reg("MG_RAUTO")) != 0;
}

s_recycled recycling_auto_run(map_session_data& sd) {
	s_recycled out;
	if (sd.fd != 0 || sd.prev == nullptr || pc_isdead(&sd) || population_engine_is_population_pc(sd.id) || !recycling_auto_on(&sd))
		return out;
	if (pc_cant_act(&sd) || sd.state.storage_flag || sd.mail.item[0].nameid != 0)
		return out;
	s_auto a;
	a.batch.automatic = true;
	auto_scan(&sd, a);
	for (auto b = a.batch.items.begin(); b != a.batch.items.end();)
		b = affixes_ok(a.rules[b->second.it.nameid], b->second.it) ? std::next(b) : a.batch.items.erase(b);
	drop_below(a);
	if (a.batch.items.empty())
		return out;
	// Os mesmos candidatos da última vez, em que nada saiu (origem que não recicla, travados): não pergunta ao banco de novo a cada ciclo.
	std::string sig;
	for (const auto& [i, e] : a.batch.items) {
		const s_rule& r = a.rules[e.it.nameid];
		sig += std::to_string(i) + ":" + std::to_string(e.it.nameid) + ":" + std::to_string(e.it.unique_id) + ":" + std::to_string(e.it.amount) + ":"
			+ std::to_string(r.trigger) + ":" + std::to_string(r.keep) + ",";
	}
	s_pace& pace = g_pace[sd.status.char_id];
	if (sig == pace.idle && DIFF_TICK(gettick(), pace.idle_at) < AGAIN_MS)
		return out;
	std::set<int32> locked;
	if (!locked_copies(sd, locked))
		return out;   // sem saber o que está travado, não recicla nada
	for (const int32 i : locked)
		a.batch.items.erase(i);
	if (!auto_values(&sd, a))
		return out;
	drop_below(a);
	std::map<t_itemid, int64> left;
	for (const auto& [i, e] : a.batch.items)
		left[e.it.nameid] += auto_qty(e);
	for (auto& [id, n] : left)
		n -= a.rules[id].keep;
	int64 room = cfg("max_batch", 200);
	std::string json;
	for (auto b = a.batch.items.rbegin(); b != a.batch.items.rend(); ++b) {   // como o Auto Sell: as últimas da mochila primeiro
		s_entry& e = b->second;
		const int64 n = std::min({ static_cast<int64>(auto_qty(e)), left[e.it.nameid], room });
		if (n <= 0)
			continue;
		e.pick = static_cast<int32>(n);
		left[e.it.nameid] -= n;
		room -= n;
		out.units += n;
		(e.card ? out.card : out.dust) += n * e.gain;
		json += (json.empty() ? "" : ",") + item_json(e);
	}
	if (out.units == 0) {
		pace.idle = sig;
		pace.idle_at = gettick();
		return out;
	}
	pace.idle.clear();
	out.dust = pay(&sd, a.batch, out.dust, out.card, out.units, json);
	return out;
}

void recycling_auto_tick(map_session_data& sd) {
	if (sd.fd != 0)
		return;   // com client, quem recicla é a janela
	s_pace& pace = g_pace[sd.status.char_id];
	if (pace.at != 0 && DIFF_TICK(gettick(), pace.at) < AUTO_MS)
		return;
	pace.at = gettick();
	recycling_auto_run(sd);
}

void recycling_final() {
	g_batches.clear();
	g_pace.clear();
}

}  // namespace midgard
