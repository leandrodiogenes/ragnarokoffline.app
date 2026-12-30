// Midgard -- produção em lote, comum à Alquimia e à Cozinha. Ver craft.hpp.

#include "craft.hpp"

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdlib>
#include <ctime>

#include <common/random.hpp>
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
#include "observatory.hpp"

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

const char* nao_limpa(const item& x) {
	if (const char* no = x.equip != 0 || x.equipSwitch != 0 ? "está equipada" : x.refine != 0 ? "tem refino" : x.enchantgrade != 0 ? "tem grau" : x.favorite != 0 ? "está nos favoritos" : x.bound != 0 ? "está vinculada"
		: x.expire_time != 0 ? "tem prazo" : x.attribute != 0 ? "está quebrada" : nullptr; no != nullptr)
		return no;
	for (int32 k = 0; k < MAX_SLOTS; ++k)
		if (x.card[k] != 0)
			return "tem carta";
	for (int32 k = 0; k < MAX_ITEM_RDM_OPT; ++k)
		if (x.option[k].id != 0)
			return "tem afixo";
	return nullptr;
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

// O registro guarda dia (contado de 1970) × 10^12 + pend × 10^6 + cred.
namespace {
constexpr int64 SALDO_MAX = 999999, SALDO_PEND = 1000000, SALDO_DIA = SALDO_PEND * 1000000;
int64 day_index() {
	const time_t t = time(nullptr);
	struct tm noon = *localtime(&t);
	noon.tm_hour = 12;
	noon.tm_min = noon.tm_sec = 0;
	return mktime(&noon) / 86400;
}
void saldo_put(map_session_data* sd, const char* prefix, t_itemid id, const s_saldo& s) {
	const int64 pend = std::clamp<int64>(s.pend, 0, SALDO_MAX), cred = std::clamp<int64>(s.cred, 0, SALDO_MAX);
	pc_setaccountreg(sd, day_reg(prefix, static_cast<int32>(id)), pend == 0 && cred == 0 ? 0 : day_index() * SALDO_DIA + pend * SALDO_PEND + cred);
}
}  // namespace
s_saldo saldo_of(const map_session_data* sd, const char* prefix, t_itemid id, int32 queda) {
	const int64 v = pc_readaccountreg(sd, day_reg(prefix, static_cast<int32>(id)));
	if (v <= 0)
		return {};
	const int64 days = std::max<int64>(0, day_index() - v / SALDO_DIA);
	return { std::max<int64>(0, v % SALDO_DIA / SALDO_PEND - days * queda), v % SALDO_PEND };
}
void saldo_made(map_session_data* sd, const char* prefix, t_itemid id, int64 units, int32 queda) {
	if (units <= 0)
		return;
	s_saldo s = saldo_of(sd, prefix, id, queda);
	s.pend += units;
	s.cred += units;
	saldo_put(sd, prefix, id, s);
}
int64 saldo_used(map_session_data* sd, const char* prefix, t_itemid id, int64 units, int32 queda) {
	s_saldo s = saldo_of(sd, prefix, id, queda);
	const int64 mine = std::min(units, s.cred);
	if (mine <= 0)
		return 0;
	s.cred -= mine;
	s.pend -= mine;
	saldo_put(sd, prefix, id, s);
	return mine;
}

int64 oficio_exp(int32 lv) { return std::llround(10 * std::pow(1.05, lv - 1)); }
int64 oficio_need(int32 lv) { return std::llround((5 + 0.6 * lv) * 10 * std::pow(1.05, lv - 1)); }
int64 oficio_total(int32 lv) {
	static const std::array<int64, OFICIO_MAX + 1> table = [] {
		std::array<int64, OFICIO_MAX + 1> t{};
		for (int32 i = 2; i <= OFICIO_MAX; ++i)
			t[i] = t[i - 1] + oficio_need(i - 1);
		return t;
	}();
	return table[std::clamp(lv, 1, OFICIO_MAX)];
}
int32 oficio_level(int64 exp) {
	int32 lv = 1;
	while (lv < OFICIO_MAX && exp >= oficio_total(lv + 1))
		++lv;
	return lv;
}
int32 oficio_stars(int64 count) {
	constexpr int32 STARS[] = { 10, 30, 75, 150, 300 };
	return static_cast<int32>(std::count_if(std::begin(STARS), std::end(STARS), [&](int32 n) { return count >= n; }));
}
int64 oficio_round(int64 cents) { return cents / 100 + (static_cast<int64>(rnd() % 100) < cents % 100 ? 1 : 0); }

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

/// Confere tudo antes; faltando, nada sai. `why` = o que dizer.
bool spend(map_session_data* sd, const t_amounts& mats, int32 src, const char* module, std::string& why) {
	if (src != SRC_BAG && kafra_busy(sd)) {
		why = "A Kafra está em uso por outro módulo. Espere um instante.";
		return false;
	}
	for (const auto& [id, n] : mats)
		if (have_material(sd, id, src) < n) {
			const std::shared_ptr<item_data> d = item_db.find(id);
			why = "Falta " + (d != nullptr ? d->ename : "material") + ".";
			return false;
		}
	for (const auto& [id, n] : mats) {
		t_taken from;
		if (!take_stock(sd, id, n, src, LOG_TYPE_PRODUCE, from)) {
			why = "Um material mudou de lugar no meio. Confira a Mochila e a Kafra.";
			return false;
		}
		obs_workshop(*sd, "material", module, std::to_string(id), 1, -n);
	}
	return true;
}

}  // namespace midgard::craft
