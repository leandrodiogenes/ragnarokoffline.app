// Midgard -- materiais da mochila e das páginas da Kafra (#765). Ver stock.hpp.

#include "stock.hpp"

#include <algorithm>
#include <cstdlib>
#include <memory>

#include <common/showmsg.hpp>
#include <common/sql.hpp>
#include <common/utilities.hpp>

#include "../autocaca/autoitens.hpp"
#include "../inventario/lote.hpp"
#include "../map.hpp"
#include "../pc.hpp"
#include "../storage.hpp"
#include "grupo.hpp"  // conta principal (contas ligadas, #797)

namespace midgard {

bool is_material(const item& it) {
	return it.nameid != 0 && it.amount > 0 && it.equip == 0 && it.equipSwitch == 0 && it.expire_time == 0;
}
int64 count_material(const map_session_data* sd, t_itemid id) {
	int64 n = 0;
	for (const item& it : sd->inventory.u.items_inventory)
		n += it.nameid == id && is_material(it) ? it.amount : 0;
	return n;
}
void take_material(map_session_data* sd, t_itemid id, int64 rest, e_log_pick_type type) {
	for (int32 i = 0; i < MAX_INVENTORY && rest > 0; ++i) {
		const item& it = sd->inventory.u.items_inventory[i];
		if (it.nameid != id || !is_material(it))
			continue;
		const int32 take = static_cast<int32>(std::min<int64>(rest, it.amount));
		pc_delitem(sd, i, take, 0, 0, type);
		rest -= take;
	}
}

int32 read_source(std::istringstream& in) {
	int32 src = SRC_BAG;
	if (!(in >> src))
		in.clear();
	return src == SRC_BAG_FIRST || src == SRC_KAFRA_FIRST ? src : SRC_BAG;
}

/// Página que está na memória do map-server: a principal sempre; a extra, se é ela que foi carregada por último.
static s_storage* page_memory(map_session_data* sd, int32 page) {
	if (page == 1)
		return &sd->storage;
	if (page > 1 && sd->premiumStorage.stor_id == page - 1 && sd->premiumStorage.max_amount > 0)
		return &sd->premiumStorage;
	return nullptr;
}
/// A Kafra está sendo mexida por outro módulo (lote, Mercado, Auto Store): as páginas fora da memória podem estar a caminho.
bool kafra_busy(const map_session_data* sd) {
	return inventario::lote_ocupado(sd->status.account_id) || autoitens_waiting(sd->status.account_id);
}
static std::string id_list(const t_stock& stock) {
	std::string ids;
	for (const auto& [id, s] : stock)
		ids += (ids.empty() ? "" : ",") + std::to_string(id);
	return ids;
}

/// Preenche o estoque dos materiais já listados em `stock` (as chaves). Kafra: a página na memória é lida dela;
/// as outras, das tabelas storage_N numa só consulta (DESEMPENHO: uma ida ao banco por leitura da janela).
void read_stock(map_session_data* sd, t_stock& stock, bool kafra) {
	for (auto& [id, s] : stock) {
		s.bag = count_material(sd, id);
		s.pages.clear();
	}
	if (!kafra || stock.empty())
		return;
	std::string sql;
	for (int32 sid = 0; sid <= UINT8_MAX; ++sid) {
		const int32 page = sid + 1;
		if (sid > 0 && !storage_exists(static_cast<uint8>(sid)))
			continue;
		if (const s_storage* st = page_memory(sd, page)) {
			for (int32 k = 0; k < std::min<int32>(st->max_amount ? st->max_amount : MAX_STORAGE, MAX_STORAGE); ++k)
				if (const item& it = st->u.items_storage[k]; is_material(it))
					if (auto hit = stock.find(it.nameid); hit != stock.end())
						hit->second.pages[page] += it.amount;
			continue;
		}
		if (kafra_busy(sd))
			continue;
		const std::shared_ptr<s_storage_table> table = rathena::util::umap_find(storage_db, static_cast<uint16>(sid));
		if (table)
			sql += std::string(sql.empty() ? "" : " UNION ALL ") + "SELECT " + std::to_string(page) + ", `nameid`, SUM(`amount`) FROM `" + table->table + "` WHERE `account_id` = "
				+ std::to_string(conta_de(*sd)) + " AND `nameid` IN (" + id_list(stock) + ") AND `equip` = 0 AND `expire_time` = 0 GROUP BY `nameid`";
	}
	if (sql.empty())
		return;
	if (SQL_ERROR == Sql_QueryStr(mmysql_handle, sql.c_str())) {
		Sql_ShowDebug(mmysql_handle);
		return;
	}
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		char* d[3] = {};
		for (int32 c = 0; c < 3; ++c)
			Sql_GetData(mmysql_handle, c, &d[c], nullptr);
		if (d[0] && d[1] && d[2])
			if (auto hit = stock.find(static_cast<t_itemid>(std::strtoul(d[1], nullptr, 10))); hit != stock.end())
				hit->second.pages[std::atoi(d[0])] += std::strtoll(d[2], nullptr, 10);
	}
	Sql_FreeResult(mmysql_handle);
}
int64 have_material(map_session_data* sd, t_itemid id, int32 src) {
	t_stock stock = { { id, {} } };
	read_stock(sd, stock, src != SRC_BAG);
	return stock[id].bag + stock[id].kafra();
}
std::string stock_json(const t_stock& stock) {
	std::string out;
	for (const auto& [id, s] : stock) {
		std::string pages;
		for (const auto& [page, n] : s.pages)
			if (n > 0)
				pages += (pages.empty() ? "[" : ",[") + std::to_string(page) + "," + std::to_string(n) + "]";
		out += (out.empty() ? "\"" : ",\"") + std::to_string(id) + "\":[" + pages + "]";
	}
	return "{" + out + "}";
}

/// Tira `rest` de uma página. Na memória: como a Kafra faria (fica suja e é gravada no próximo save). Fora dela:
/// direto na tabela, linha a linha, conferindo a quantidade lida (a página não está com ninguém: kafra_busy).
static int64 take_page(map_session_data* sd, int32 page, t_itemid id, int64 rest, e_log_pick_type type, std::vector<item>* out = nullptr) {
	int64 taken = 0;
	if (s_storage* st = page_memory(sd, page)) {
		for (int32 k = 0; k < MAX_STORAGE && rest > 0; ++k) {
			const item it = st->u.items_storage[k];
			if (it.nameid != id || !is_material(it))
				continue;
			const int32 take = static_cast<int32>(std::min<int64>(rest, it.amount));
			if (storage_delitem(sd, st, k, take) != 0)
				continue;
			log_pick_pc(sd, type, -take, &it);
			if (out != nullptr) {
				out->push_back(it);
				out->back().amount = static_cast<int16>(take);
			}
			rest -= take;
			taken += take;
		}
		return taken;
	}
	const std::shared_ptr<s_storage_table> table = page > 1 ? rathena::util::umap_find(storage_db, static_cast<uint16>(page - 1)) : nullptr;
	if (!table || kafra_busy(sd))
		return 0;
	const std::string aid = std::to_string(conta_de(*sd));  // Kafra da conta principal (#796)
	if (SQL_ERROR == Sql_QueryStr(mmysql_handle, ("SELECT `id`, `amount`, `identify`, `refine`, `attribute`, `card0`, `card1`, `card2`, `card3`, `bound`, `unique_id` FROM `"
			+ std::string(table->table) + "` WHERE `account_id` = " + aid + " AND `nameid` = " + std::to_string(id)
			+ " AND `equip` = 0 AND `expire_time` = 0 ORDER BY `amount`").c_str())) {
		Sql_ShowDebug(mmysql_handle);
		return 0;
	}
	std::vector<std::pair<uint64, item>> rows;
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		char* d[11] = {};
		for (int32 c = 0; c < 11; ++c)
			Sql_GetData(mmysql_handle, c, &d[c], nullptr);
		item it = {};
		it.nameid = id;
		it.amount = static_cast<int16>(d[1] ? std::atoi(d[1]) : 0);
		it.identify = static_cast<uint8>(d[2] ? std::atoi(d[2]) : 1);
		it.refine = static_cast<char>(d[3] ? std::atoi(d[3]) : 0);
		it.attribute = static_cast<char>(d[4] ? std::atoi(d[4]) : 0);
		for (int32 c = 0; c < MAX_SLOTS; ++c)
			it.card[c] = static_cast<t_itemid>(d[5 + c] ? std::strtoul(d[5 + c], nullptr, 10) : 0);
		it.bound = static_cast<char>(d[9] ? std::atoi(d[9]) : 0);
		it.unique_id = d[10] ? std::strtoull(d[10], nullptr, 10) : 0;
		rows.emplace_back(d[0] ? std::strtoull(d[0], nullptr, 10) : 0, it);
	}
	Sql_FreeResult(mmysql_handle);
	for (auto& [row, it] : rows) {
		if (rest <= 0)
			break;
		const int32 take = static_cast<int32>(std::min<int64>(rest, it.amount));
		const std::string where = " WHERE `id` = " + std::to_string(row) + " AND `account_id` = " + aid + " AND `amount` = " + std::to_string(it.amount);
		const std::string q = take == it.amount ? "DELETE FROM `" + std::string(table->table) + "`" + where
			: "UPDATE `" + std::string(table->table) + "` SET `amount` = `amount` - " + std::to_string(take) + where;
		if (SQL_ERROR == Sql_QueryStr(mmysql_handle, q.c_str())) {
			Sql_ShowDebug(mmysql_handle);
			break;
		}
		if (Sql_NumRowsAffected(mmysql_handle) != 1)
			continue;  // mudou entre a leitura e a escrita: pula a linha
		it.amount = static_cast<int16>(take);
		log_pick_pc(sd, type, -take, &it);
		if (out != nullptr)
			out->push_back(it);
		rest -= take;
		taken += take;
	}
	return taken;
}

/// Tira `n` do material na ordem pedida. Confere antes: faltando, nada é tirado e devolve false.
bool take_stock(map_session_data* sd, t_itemid id, int64 n, int32 src, e_log_pick_type type, t_taken& from) {
	if (n <= 0)
		return true;
	t_stock stock = { { id, {} } };
	read_stock(sd, stock, src != SRC_BAG);
	const s_stock& s = stock[id];
	if (s.bag + s.kafra() < n)
		return false;
	int64 rest = n;
	auto bag = [&]() {
		const int64 take = std::min(rest, s.bag);
		if (take <= 0)
			return;
		take_material(sd, id, take, type);
		from.emplace_back(0, take);
		rest -= take;
	};
	auto kafra = [&]() {
		for (const auto& [page, amount] : s.pages) {
			if (rest <= 0)
				break;
			if (amount <= 0)
				continue;
			const int64 take = take_page(sd, page, id, std::min(rest, amount), type);
			if (take > 0)
				from.emplace_back(page, take);
			rest -= take;
		}
	};
	if (src == SRC_KAFRA_FIRST) {
		kafra();
		bag();
	} else {
		bag();
		if (src != SRC_BAG)
			kafra();
	}
	if (rest > 0)
		ShowWarning("Midgard: materiais: saíram %lld de %lld do item %u (CID %u); o resto mudou de lugar.\n", static_cast<long long>(n - rest), static_cast<long long>(n), id, sd->status.char_id);
	return rest <= 0;
}
/// Da Kafra de `dono` para a mochila de `quem` (o mesmo, ou um membro do grupo dele). Ver stock.hpp.
int64 kafra_para(map_session_data* dono, map_session_data* quem, t_itemid id, int64 n) {
	const std::shared_ptr<item_data> data = item_db.find(id);
	if (dono == nullptr || quem == nullptr || data == nullptr || !itemdb_isstackable2(data.get()) || conta_de(*dono) != conta_de(*quem) || !grupo_kafra_livre(*dono))
		return -1;
	// O que cabe: peso, pilha e espaço. Conferido antes, para nada sair da Kafra sem ter onde entrar.
	if (data->weight > 0)
		n = std::min<int64>(n, (static_cast<int64>(quem->max_weight) - quem->weight) / data->weight);
	if (n <= 0)
		return -1;
	const char room = pc_checkadditem(quem, id, static_cast<int32>(n));
	if (room == CHKADDITEM_OVERAMOUNT || (room == CHKADDITEM_NEW && pc_inventoryblank(quem) == 0))
		return -1;
	t_stock stock = { { id, {} } };
	read_stock(dono, stock, true);
	std::vector<item> out;
	int64 rest = n;
	for (const auto& [page, amount] : stock[id].pages)
		if (rest > 0 && amount > 0)
			rest -= take_page(dono, page, id, std::min(rest, amount), LOG_TYPE_STORAGE, &out);
	int64 given = 0;
	for (item& it : out) {
		if (pc_additem(quem, &it, it.amount, LOG_TYPE_STORAGE) == ADDITEM_SUCCESS)
			given += it.amount;
		else if (pc_additem(dono, &it, it.amount, LOG_TYPE_STORAGE) != ADDITEM_SUCCESS)
			map_addflooritem(&it, it.amount, dono->m, dono->x, dono->y, dono->status.char_id, 0, 0, 4, 0);  // nunca some: cai no chão, só do dono
	}
	return given;
}
std::string taken_json(const t_taken& from) {
	std::string out;
	for (const auto& [page, n] : from)
		out += (out.empty() ? "[" : ",[") + std::to_string(page) + "," + std::to_string(n) + "]";
	return "[" + out + "]";
}

}  // namespace midgard
