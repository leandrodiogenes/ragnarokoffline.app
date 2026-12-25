// Midgard -- produção em lote, comum à Alquimia e à Cozinha. Ver craft.hpp.

#include "craft.hpp"

#include <algorithm>
#include <cstdlib>
#include <ctime>

#include <common/showmsg.hpp>
#include <common/sql.hpp>

#include "../clif.hpp"
#include "../inventario/lote.hpp"
#include "../itemdb.hpp"
#include "../map.hpp"
#include "../pc.hpp"
#include "../population_engine.hpp"
#include "../script.hpp"
#include "midgard.hpp"

namespace midgard::craft {

void closure(const s_livro& book, int32 recipe, bool chain, t_stock& stock, int32 depth) {
	for (const auto& [id, n] : book.mats(recipe, 1)) {
		const bool seen = stock.count(id) > 0;
		stock[id];
		if (chain && !seen && depth < FUNDO)
			if (const int32 sub = book.maker(id); sub >= 0)
				closure(book, sub, chain, stock, depth + 1);
	}
}

namespace {
void resolve(const s_livro& book, s_plan& p, int32 i, int64 uses, bool chain, std::set<int32>& path) {
	path.insert(i);
	for (const auto& [id, n] : book.mats(i, uses)) {
		const int64 take = std::min(p.have[id], n);
		p.have[id] -= take;
		if (take > 0)
			p.use[id] += take;
		const int64 rest = n - take;
		if (rest <= 0)
			continue;
		const int32 sub = chain && static_cast<int32>(path.size()) <= FUNDO ? book.maker(id) : -1;
		const int64 mean = sub >= 0 && !path.count(sub) ? book.mean(sub) : 0;
		if (mean > 0)
			resolve(book, p, sub, (rest * 100 + mean - 1) / mean, chain, path);
		else
			p.lack[id] += rest;
	}
	path.erase(i);
	p.steps.push_back({ i, uses });
}
}  // namespace

s_plan plan_of(const s_livro& book, const t_stock& stock, int32 recipe, int64 uses, bool chain) {
	s_plan p;
	for (const auto& [id, s] : stock)
		p.have[id] = s.bag + s.kafra();
	std::set<int32> path;
	resolve(book, p, recipe, uses, chain, path);
	return p;
}

int64 most(const s_livro& book, const t_stock& stock, int32 recipe, bool chain, int64 top) {
	int64 low = 0, high = top;
	while (low < high) {
		const int64 mid = (low + high + 1) / 2;
		if (plan_of(book, stock, recipe, mid, chain).lack.empty())
			low = mid;
		else
			high = mid - 1;
	}
	return low;
}

int64 freed_weight(const t_stock& stock, const t_amounts& needs, int32 src) {
	int64 w = 0;
	for (const auto& [id, need] : needs) {
		const auto s = stock.find(id);
		if (s == stock.end())
			continue;
		const int64 bag = src == SRC_KAFRA_FIRST ? std::max<int64>(0, need - s->second.kafra()) : std::min(need, s->second.bag);
		if (const std::shared_ptr<item_data> data = item_db.find(id); data != nullptr)
			w += bag * data->weight;
	}
	return w;
}

bool fits(map_session_data* sd, const t_amounts& items, int64 freed) {
	int64 weight = static_cast<int64>(sd->weight) - freed;
	int32 slots = 0;
	for (const auto& [id, amount] : items) {
		if (amount <= 0)
			continue;
		const std::shared_ptr<item_data> data = item_db.find(id);
		if (data == nullptr || amount > MAX_AMOUNT)
			return false;
		const char add = pc_checkadditem(sd, id, static_cast<int32>(amount));
		if (add == CHKADDITEM_OVERAMOUNT)
			return false;
		if (add == CHKADDITEM_NEW)
			slots += data->inventorySlotNeeded(static_cast<int32>(amount));
		weight += static_cast<int64>(data->weight) * amount;
	}
	return (slots == 0 || pc_inventoryblank(sd) >= slots) && weight <= static_cast<int64>(sd->max_weight);
}

void deliver(map_session_data* sd, const std::vector<item>& made, const char* module) {
	for (item it : made)
		if (pc_additem(sd, &it, it.amount, LOG_TYPE_PRODUCE) != ADDITEM_SUCCESS) {
			map_addflooritem(&it, it.amount, sd->m, sd->x, sd->y, 0, 0, 0, 4, 0);
			ShowWarning("Midgard: %s: %d de %u sem lugar na mochila, no chao (CID %u).\n", module, it.amount, it.nameid, sd->status.char_id);
		}
}

t_amounts& runs::of(uint32 char_id, const std::string& key) {
	s_run& run = m_list[char_id];
	if (const std::string id = key.substr(0, key.find('.')); run.id != id)
		run = { id, {} };
	return run.made;
}

std::string runs::store(map_session_data* sd, std::istringstream& in) {
	std::string id;
	int32 page = 0;
	in >> id >> page;
	const auto run = m_list.find(sd->status.char_id);
	if (in.fail() || page < 1 || page > UINT8_MAX + 1 || run == m_list.end() || run->second.id != id)
		return "err|Pedido inválido.";
	std::vector<inventario::LotePedido> picks;
	t_amounts want = run->second.made;
	for (int32 i = MAX_INVENTORY - 1; i >= 0; --i) {
		const item& it = sd->inventory.u.items_inventory[i];
		const auto w = want.find(it.nameid);
		if (it.nameid == 0 || w == want.end() || w->second <= 0 || !inventario::lote_pode_guardar(sd, i))
			continue;
		const int32 n = static_cast<int32>(std::min<int64>(w->second, it.amount));
		picks.push_back({ i, n, it.nameid });
		w->second -= n;
	}
	if (picks.empty())
		return "err|Nada desta produção na mochila.";
	const char* why = inventario::lote_guardar_em(sd, page - 1, std::move(picks), [this, id, page](map_session_data* who, const inventario::LoteResultado& r, const char* error) {
		if (const auto hit = m_list.find(who->status.char_id); hit != m_list.end() && hit->second.id == id)
			for (const inventario::LoteMovido& m : r.moved)
				hit->second.made[m.it.nameid] -= m.it.amount;
		if (who->fd > 0)
			clif_displaymessage(who->fd, ("@@event " + std::string(m_event) + " guardou " + id + " " + std::to_string(page) + " " + std::to_string(r.units) + " " + (error != nullptr ? error : "")).c_str());
	});
	return why != nullptr ? std::string("err|") + why : "ok|1";
}

int64 today() {
	const time_t t = time(nullptr);
	const struct tm* lt = localtime(&t);
	return ((lt->tm_year + 1900) * 10000LL + (lt->tm_mon + 1) * 100 + lt->tm_mday) * 100000;
}
namespace {
int64 day_reg(const char* prefix, int32 recipe) { return reference_uid(add_str((prefix + std::to_string(recipe)).c_str()), 0); }
}  // namespace
int32 used_today(const map_session_data* sd, const char* prefix, int32 recipe) {
	const int64 v = pc_readaccountreg(sd, day_reg(prefix, recipe)) - today();
	return v > 0 && v < 100000 ? static_cast<int32>(v) : 0;
}
void add_today(map_session_data* sd, const char* prefix, int32 recipe, int64 uses) {
	pc_setaccountreg(sd, day_reg(prefix, recipe), today() + used_today(sd, prefix, recipe) + uses);
}

bool number(const std::string& v, int32 low, int32 high, int32& out) {
	if (v.empty() || v.size() > 10 || v.find_first_not_of("0123456789", v[0] == '-' ? 1 : 0) != std::string::npos)
		return false;
	const int64 n = std::strtoll(v.c_str(), nullptr, 10);
	out = static_cast<int32>(n);
	return n >= low && n <= high;
}
std::string pairs(const t_amounts& list) {
	std::string out;
	for (const auto& [id, n] : list)
		out += (out.empty() ? "\"" : ",\"") + std::to_string(id) + "\":" + std::to_string(n);
	return "{" + out + "}";
}
std::string json_esc(const char* in) {
	std::string out;
	for (; *in != '\0'; ++in)
		if (static_cast<unsigned char>(*in) >= 0x20)
			out += *in == '"' || *in == '\\' ? std::string("\\") + *in : std::string(1, *in);
	return out;
}
bool plain_mat(t_itemid id) {
	const std::shared_ptr<item_data> data = item_db.find(id);
	return data != nullptr && itemdb_isstackable2(data.get());
}

void tell_all(const std::string& line) {
	s_mapiterator* it = mapit_getallusers();
	for (map_session_data* pl = (map_session_data*)mapit_first(it); mapit_exists(it); pl = (map_session_data*)mapit_next(it))
		if (pl != nullptr && pl->fd > 0 && !population_engine_is_population_pc(pl->id))
			clif_displaymessage(pl->fd, line.c_str());
	mapit_free(it);
}

std::string history(const char* module, const std::string& key) {
	if (SQL_ERROR == Sql_QueryStr(mmysql_handle, ("SELECT DATE_FORMAT(h.`changed_at`, '%Y-%m-%dT%H:%i:%sZ'), COALESCE(c.`name`, h.`changed_by`), h.`value_str` FROM `midgard_config_history` h"
			" LEFT JOIN `char` c ON h.`changed_by` = CONCAT('gm:', c.`char_id`) WHERE h.`module` = '" + std::string(module) + "' AND h.`cfg_key` = '" + key + "' ORDER BY h.`version` DESC LIMIT 40").c_str())) {
		Sql_ShowDebug(mmysql_handle);
		return "err|Não consegui ler o histórico; veja o log do servidor.";
	}
	std::string out;
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		out += out.empty() ? "[" : ",[";
		for (int32 k = 0; k < 3; ++k) {
			char* d = nullptr;
			Sql_GetData(mmysql_handle, k, &d, nullptr);
			out += std::string(k > 0 ? "," : "") + "\"" + json_esc(d != nullptr ? d : "") + "\"";
		}
		out += "]";
	}
	Sql_FreeResult(mmysql_handle);
	return "ok|[" + out + "]";
}

}  // namespace midgard::craft
