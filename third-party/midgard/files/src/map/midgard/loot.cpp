// Contador de Loot (épico 51, #727). Protocolo e regras: loot.hpp.
#include "loot.hpp"

#include <algorithm>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <ctime>
#include <map>
#include <set>
#include <sstream>
#include <string>
#include <unordered_map>
#include <vector>

#include <common/showmsg.hpp>
#include <common/socket.hpp>
#include <common/sql.hpp>
#include <common/timer.hpp>

#include "../battle.hpp"
#include "../clif.hpp"
#include "../itemdb.hpp"
#include "../log.hpp"
#include "../map.hpp"
#include "../mob.hpp"
#include "../npc.hpp"
#include "../party.hpp"
#include "../pc.hpp"
#include "../population_engine.hpp"
#include "../script.hpp"
#include "item_guard.hpp"
#include "lootfiltro.hpp"
#include "midgard.hpp"
#include "observatory.hpp"

namespace midgard {
namespace {

constexpr t_tick PUSH_MS = 1000;        // eventos juntados em até 1 s
constexpr t_tick SAVE_MS = 60000;       // gravação no banco, se mudou
constexpr size_t LINE = 220;            // cabe no clif_displaymessage com o "@@event loot "
constexpr size_t MAX_ITEMS = 3000;      // teto de itens diferentes por contagem
constexpr size_t MAX_PINS = 24;

enum Src : uint8 { SRC_DROP = 1, SRC_MVP = 2, SRC_STEAL = 4, SRC_REWARD = 8 };

struct LItem { int32 got = 0, mob = 0; uint8 src = 0; int64 first = 0; uint32 seq = 0; };
struct LSess {
	int64 start = 0, zeny = 0;
	uint32 seq = 0;
	std::map<int32, LItem> items;
	bool empty() const { return items.empty() && zeny == 0; }
};
struct LChar {
	bool loaded = false, sub = false, dirty = false;
	LSess cur, last;
	std::vector<int32> pins;
	std::map<int32, int32> goals;
	std::set<int32> hidden;
	std::set<int32> changed;     // itens a avisar no próximo envio
	bool zchanged = false;
	t_tick saved = 0;
};
std::unordered_map<uint32, LChar> g_loot;   // só quem ligou o contador (o client manda "on" a cada mapa)
bool g_timer = false;

bool run(const std::string& sql) {
	if (SQL_ERROR != Sql_QueryStr(mmysql_handle, sql.c_str()))
		return true;
	Sql_ShowDebug(mmysql_handle);
	return false;
}
std::string esc_sql(const std::string& in) {
	std::string out(in.size() * 2 + 1, '\0');
	out.resize(Sql_EscapeStringLen(mmysql_handle, &out[0], in.c_str(), in.size()));
	return out;
}
bool real_pc(const map_session_data* sd) { return sd != nullptr && !population_engine_is_population_pc(sd->id); }

std::vector<std::string> split(const std::string& s, char sep) {
	std::vector<std::string> out;
	std::string cur;
	for (char c : s) {
		if (c == sep) { out.push_back(cur); cur.clear(); }
		else cur += c;
	}
	out.push_back(cur);
	return out;
}

// ---------------------------------------------------------------- texto compacto do banco
// sessão: v1|inicio|zeny|seq|id:qtd:mob:src:primeiro:ordem,...
std::string pack(const LSess& s) {
	if (s.empty() && s.start == 0)
		return "";
	std::string out = "v1|" + std::to_string(s.start) + "|" + std::to_string(s.zeny) + "|" + std::to_string(s.seq) + "|";
	bool first = true;
	for (const auto& [id, it] : s.items) {
		out += (first ? "" : ",") + std::to_string(id) + ":" + std::to_string(it.got) + ":" + std::to_string(it.mob) + ":"
			+ std::to_string(it.src) + ":" + std::to_string(it.first) + ":" + std::to_string(it.seq);
		first = false;
	}
	return out;
}
LSess unpack(const std::string& text) {
	LSess s;
	const std::vector<std::string> f = split(text, '|');
	if (f.size() < 5 || f[0] != "v1")
		return s;
	s.start = std::atoll(f[1].c_str());
	s.zeny = std::atoll(f[2].c_str());
	s.seq = static_cast<uint32>(std::strtoul(f[3].c_str(), nullptr, 10));
	for (const std::string& e : split(f[4], ',')) {
		long long first = 0;
		int32 id = 0, got = 0, mob = 0, src = 0;
		unsigned int seq = 0;
		if (std::sscanf(e.c_str(), "%d:%d:%d:%d:%lld:%u", &id, &got, &mob, &src, &first, &seq) == 6 && id > 0 && got > 0)
			s.items[id] = { got, mob, static_cast<uint8>(src), first, seq };
	}
	return s;
}
// opções: p=1,2,3;g=id:n,...;h=id,...
std::string pack_opts(const LChar& c) {
	std::string p, g, h;
	for (int32 id : c.pins) p += (p.empty() ? "" : ",") + std::to_string(id);
	for (const auto& [id, n] : c.goals) g += (g.empty() ? "" : ",") + std::to_string(id) + ":" + std::to_string(n);
	for (int32 id : c.hidden) h += (h.empty() ? "" : ",") + std::to_string(id);
	return "p=" + p + ";g=" + g + ";h=" + h;
}
void unpack_opts(LChar& c, const std::string& text) {
	for (const std::string& part : split(text, ';')) {
		if (part.size() < 2 || part[1] != '=')
			continue;
		const std::string v = part.substr(2);
		if (v.empty())
			continue;
		for (const std::string& e : split(v, ',')) {
			int32 id = 0, n = 0;
			if (part[0] == 'p' && (id = std::atoi(e.c_str())) > 0 && c.pins.size() < MAX_PINS)
				c.pins.push_back(id);
			else if (part[0] == 'g' && std::sscanf(e.c_str(), "%d:%d", &id, &n) == 2 && id > 0 && n > 0)
				c.goals[id] = n;
			else if (part[0] == 'h' && (id = std::atoi(e.c_str())) > 0)
				c.hidden.insert(id);
		}
	}
}

void load(uint32 cid, LChar& c) {
	if (c.loaded || !ready())
		return;
	c.loaded = true;
	if (run("SELECT `cur`, `last`, `opts` FROM `midgard_loot` WHERE `char_id` = " + std::to_string(cid))) {
		if (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
			char* d[3] = {};
			size_t len[3] = {};
			for (int32 i = 0; i < 3; ++i)
				Sql_GetData(mmysql_handle, i, &d[i], &len[i]);
			c.cur = unpack(d[0] ? std::string(d[0], len[0]) : "");
			c.last = unpack(d[1] ? std::string(d[1], len[1]) : "");
			unpack_opts(c, d[2] ? std::string(d[2], len[2]) : "");
		}
		Sql_FreeResult(mmysql_handle);
	}
	if (c.cur.start == 0)
		c.cur.start = static_cast<int64>(std::time(nullptr));
}
void save(uint32 cid, LChar& c) {
	c.dirty = false;
	c.saved = gettick();
	if (!ready() || !c.loaded)
		return;
	run("REPLACE INTO `midgard_loot` (`char_id`, `cur`, `last`, `opts`, `at`) VALUES (" + std::to_string(cid) + ", '" + esc_sql(pack(c.cur)) + "', '"
		+ esc_sql(pack(c.last)) + "', '" + esc_sql(pack_opts(c)) + "', UTC_TIMESTAMP())");
}

LChar* char_of(const map_session_data* sd) {
	if (sd == nullptr)
		return nullptr;
	const auto it = g_loot.find(sd->status.char_id);
	return it != g_loot.end() ? &it->second : nullptr;
}

/// Valor de venda ao NPC de uma unidade (com Overcharge, da skill ou do Legado, como a loja).
int32 npc_unit(map_session_data* sd, int32 nameid) {
	std::shared_ptr<item_data> id = item_db.find(nameid);
	if (!id)
		return 0;
	return sd != nullptr ? pc_modifysellvalue(sd, static_cast<int32>(id->value_sell)) : static_cast<int32>(id->value_sell);
}
bool is_card(int32 nameid) {
	std::shared_ptr<item_data> d = item_db.find(nameid);
	return d && d->type == IT_CARD;
}
std::string entry(map_session_data* sd, int32 id, const LItem& it) {
	return "[" + std::to_string(id) + "," + std::to_string(it.got) + "," + std::to_string(it.mob) + "," + std::to_string(it.src) + ","
		+ std::to_string(it.seq) + "," + std::to_string(npc_unit(sd, id)) + "," + (is_card(id) ? "1" : "0") + "]";
}

/// De onde veio o item (a mesma regra do Resumo da Caça e do album_card_source).
uint8 source_of(map_session_data* sd, uint32 log_type) {
	if (log_type == LOG_TYPE_PICKDROP_PLAYER || log_type == LOG_TYPE_PICKDROP_MONSTER) {
		const char* scope = current_origin_scope();
		if (scope == nullptr)
			return 0;
		if (std::strcmp(scope, "mob_drop") == 0) return SRC_DROP;
		if (std::strcmp(scope, "mvp") == 0) return SRC_MVP;
		if (std::strcmp(scope, "steal") == 0) return SRC_STEAL;
		return 0;   // "ground" (largou e pegou de volta), "caixa", "album"...
	}
	if (log_type == LOG_TYPE_SCRIPT && sd->st != nullptr) {
		if (fake_nd != nullptr && sd->st->oid == fake_nd->id)
			return 0;   // script do item: caixa, álbum
		const npc_data* nd = map_id2nd(sd->st->oid);
		if (nd == nullptr)
			return 0;
		if (std::strcmp(nd->exname, "cacadas_ctrl") == 0 || std::strcmp(nd->exname, "BountyUIController") == 0)
			return SRC_REWARD;
		if (std::strcmp(nd->exname, "CompanionLife") == 0 && pc_readreg(sd, reference_uid(add_str("@mg_loot"), 0)) != 0)
			return SRC_DROP;   // saque do grupo
	}
	return 0;
}

/// Manda os itens que mudaram em objetos que cabem cada um numa linha do chat.
void push(map_session_data* sd, LChar& c) {
	std::vector<std::string> parts;
	for (int32 id : c.changed) {
		const auto it = c.cur.items.find(id);
		if (it != c.cur.items.end())
			parts.push_back(entry(sd, id, it->second));
	}
	c.changed.clear();
	const std::string tail = "],\"z\":" + std::to_string(c.cur.zeny) + ",\"s\":" + std::to_string(c.cur.start) + "}";
	const std::string head = "@@event loot {\"d\":[";
	std::string line = head;
	bool any = false;
	for (const std::string& p : parts) {
		if (any && line.size() + p.size() + tail.size() + 1 > LINE) {
			clif_displaymessage(sd->fd, (line + tail).c_str());
			line = head;
			any = false;
		}
		line += (any ? "," : "") + p;
		any = true;
	}
	if (any || c.zchanged)
		clif_displaymessage(sd->fd, (line + tail).c_str());
	c.zchanged = false;
}

std::string json_session(map_session_data* sd, const LChar& c, const LSess& s) {
	std::string out = "{\"s\":" + std::to_string(s.start) + ",\"z\":" + std::to_string(s.zeny) + ",\"now\":" + std::to_string(static_cast<int64>(std::time(nullptr))) + ",\"it\":[";
	bool first = true;
	std::set<int32> mobs;
	for (const auto& [id, it] : s.items) {
		out += (first ? "" : ",") + entry(sd, id, it);
		first = false;
		if (it.mob > 0)
			mobs.insert(it.mob);
	}
	// fixados e metas: o preço e a marca de carta também (podem estar com zero)
	out += "],\"pi\":[";
	first = true;
	std::set<int32> extra(c.pins.begin(), c.pins.end());
	for (const auto& [id, n] : c.goals) extra.insert(id);
	for (int32 id : extra) {
		if (s.items.count(id))
			continue;
		out += (first ? "" : ",") + std::string("[") + std::to_string(id) + "," + std::to_string(npc_unit(sd, id)) + "," + (is_card(id) ? "1" : "0") + "]";
		first = false;
	}
	out += "],\"p\":[";
	for (size_t i = 0; i < c.pins.size(); ++i) out += (i ? "," : "") + std::to_string(c.pins[i]);
	out += "],\"g\":[";
	first = true;
	for (const auto& [id, n] : c.goals) { out += (first ? "" : ",") + std::string("[") + std::to_string(id) + "," + std::to_string(n) + "]"; first = false; }
	out += "],\"h\":[";
	first = true;
	for (int32 id : c.hidden) { out += (first ? "" : ",") + std::to_string(id); first = false; }
	// nome de cada monstro citado (monstro novo não está na tabela do client)
	out += "],\"mn\":{";
	first = true;
	for (int32 id : mobs) {
		std::shared_ptr<s_mob_db> db = mob_db.find(id);
		if (db == nullptr)
			continue;
		std::string nm;
		for (char ch : db->jname)
			nm += (ch == '"' || ch == '\\' || static_cast<unsigned char>(ch) < 32) ? ' ' : ch;
		out += (first ? "" : ",") + std::string("\"") + std::to_string(id) + "\":\"" + nm + "\"";
		first = false;
	}
	return out + "}}";
}

TIMER_FUNC(loot_timer) {
	for (auto it = g_loot.begin(); it != g_loot.end();) {
		LChar& c = it->second;
		map_session_data* sd = map_charid2sd(it->first);
		if (sd == nullptr) {   // saiu do jogo: grava o que faltava; ao voltar, o client manda "on" e relê do banco
			if (c.dirty)
				save(it->first, c);
			it = g_loot.erase(it);
			continue;
		}
		if (c.sub && (!c.changed.empty() || c.zchanged))
			push(sd, c);
		if (c.dirty && DIFF_TICK(tick, c.saved) >= SAVE_MS)
			save(it->first, c);
		++it;
	}
	return 0;
}

}  // namespace

void loot_init() {
	if (!g_timer) {
		add_timer_func_list(loot_timer, "loot_timer");
		add_timer_interval(gettick() + PUSH_MS, loot_timer, 0, 0, PUSH_MS);
		g_timer = true;
	}
}
void loot_final() {
	for (auto& [cid, c] : g_loot)
		if (c.dirty)
			save(cid, c);
	g_loot.clear();
}

int32 loot_ui(int32 fd, map_session_data* sd, const char* message) {
	if (sd == nullptr || message == nullptr)
		return -1;
	std::istringstream in(message);
	std::string req, verb;
	in >> req >> verb;
	if (req.empty() || req.size() > 15 || req.find_first_not_of("0123456789") != std::string::npos)
		return -1;
	if (!real_pc(sd) || !ready()) {
		ui_reply(fd, req.c_str(), "err|Contador de Loot indisponível.");
		return 0;
	}
	const uint32 cid = sd->status.char_id;
	if (verb == "off") {
		if (LChar* c = char_of(sd)) {
			save(cid, *c);
			g_loot.erase(cid);
		}
		ui_reply(fd, req.c_str(), "ok|1");
		return 0;
	}
	LChar& c = g_loot[cid];
	load(cid, c);
	if (verb == "on") {
		int32 v = 0;
		in >> v;
		c.sub = v != 0;
		c.changed.clear();   // o client pede o get ao abrir; o que já mudou vem nele
		ui_reply(fd, req.c_str(), "ok|1");
	} else if (verb == "get") {
		int32 h = 0;
		in >> h;
		ui_reply(fd, req.c_str(), "ok|" + json_session(sd, c, h == 1 ? c.last : c.cur));
	} else if (verb == "clear") {
		c.last = std::move(c.cur);
		c.cur = LSess{};
		c.cur.start = static_cast<int64>(std::time(nullptr));
		c.changed.clear();
		c.zchanged = false;
		save(cid, c);
		ui_reply(fd, req.c_str(), "ok|" + json_session(sd, c, c.cur));
	} else if (verb == "pin") {
		std::string list;
		in >> list;
		c.pins.clear();
		std::set<int32> seen;
		for (const std::string& e : split(list, ',')) {
			const int32 id = std::atoi(e.c_str());
			if (id > 0 && item_db.find(id) != nullptr && seen.insert(id).second && c.pins.size() < MAX_PINS)
				c.pins.push_back(id);
		}
		save(cid, c);
		ui_reply(fd, req.c_str(), "ok|1");
	} else if (verb == "goal" || verb == "hide") {
		int32 id = 0, n = 0;
		in >> id >> n;
		if (id <= 0 || item_db.find(id) == nullptr) {
			ui_reply(fd, req.c_str(), "err|Item desconhecido.");
			return 0;
		}
		if (verb == "goal") {
			if (n > 0) c.goals[id] = std::min(n, 1000000000);
			else c.goals.erase(id);
		} else if (n != 0)
			c.hidden.insert(id);
		else
			c.hidden.erase(id);
		save(cid, c);
		ui_reply(fd, req.c_str(), "ok|1");
	} else {
		ui_reply(fd, req.c_str(), "err|Pedido inválido.");
	}
	return 0;
}

void loot_item(map_session_data* sd, int32 idx, int32 amount, uint32 log_type) {
	if (sd == nullptr || idx < 0 || idx >= MAX_INVENTORY || amount <= 0)
		return;
	// Histórico de afixos das Proteções (#1885): vale para todos, com ou sem o contador ligado.
	if (const item& it = sd->inventory.u.items_inventory[idx]; it.option[0].id != 0)
		if (const uint8 from = source_of(sd, log_type); from != 0 && from != SRC_REWARD)
			affix_seen(sd, it);
	if (g_loot.empty())
		return;
	LChar* const p = char_of(sd);   // só quem ligou o contador
	if (p == nullptr || !p->loaded)
		return;
	const uint8 src = source_of(sd, log_type);
	if (src == 0)
		return;
	LChar& c = *p;
	const int32 id = static_cast<int32>(sd->inventory.u.items_inventory[idx].nameid);
	auto found = c.cur.items.find(id);
	if (found == c.cur.items.end()) {
		if (c.cur.items.size() >= MAX_ITEMS)
			return;
		found = c.cur.items.emplace(id, LItem{}).first;
		found->second.first = static_cast<int64>(std::time(nullptr));
	}
	LItem& it = found->second;
	it.got += amount;
	it.src |= src;
	it.seq = ++c.cur.seq;
	if (src != SRC_REWARD) {
		const int32 mob = current_origin_ref();
		if (mob > 0)
			it.mob = mob;
	}
	c.dirty = true;
	if (c.sub)
		c.changed.insert(id);
}

bool loot_pinned(map_session_data* sd, int32 nameid) {
	const LChar* c = char_of(sd);
	return c != nullptr && c->loaded && std::find(c->pins.begin(), c->pins.end(), nameid) != c->pins.end();
}

bool loot_autoloot(map_session_data* sd, int32 nameid, int32 rate) {
	if (sd == nullptr || nameid <= 0 || item_db.find(static_cast<t_itemid>(nameid)) == nullptr)
		return false;
	// As mesmas condições do mob_item_drop.
	if (rate > sd->state.autoloot && !pc_isautolooting(sd, static_cast<t_itemid>(nameid)))
		return false;
	if (battle_config.idle_no_autoloot != 0 && DIFF_TICK(last_tick, sd->idletime) >= battle_config.idle_no_autoloot)
		return false;
	item it{};
	it.nameid = static_cast<t_itemid>(nameid);
	it.amount = 1;
	it.identify = 1;
	origin_scope scope("mob_drop", sd->killedrid);
	// O monstro ainda existe durante o evento de abate; se o evento esperou na fila e ele já saiu, o filtro não tem o mapa e deixa passar.
	if (lootf_drop(sd, map_id2md(sd->killedgid), it))
		return true;
	return party_share_loot(party_search(sd->status.party_id), sd, &it, sd->status.char_id) == 0;
}

void loot_zeny(map_session_data* sd, int32 delta, uint32 log_type) {
	if (g_loot.empty() || sd == nullptr || delta <= 0)
		return;
	if (log_type != LOG_TYPE_PICKDROP_PLAYER && log_type != LOG_TYPE_PICKDROP_MONSTER && log_type != LOG_TYPE_MVP && log_type != LOG_TYPE_STEAL)
		return;   // vendas, Mercado, troca, correio, banco, GM, NPC: fora do loot
	LChar* const p = char_of(sd);
	if (p == nullptr || !p->loaded)
		return;
	p->cur.zeny += delta;
	p->dirty = true;
	if (p->sub)
		p->zchanged = true;
}

}  // namespace midgard
