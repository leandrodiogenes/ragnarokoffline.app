// Casas dos depósitos da Kafra. Contrato em casas.hpp.
//
// Comando (a resposta vai em @@reply <req> i/n ok|<json> ou err|<texto>; páginas a partir de 1, mochila = 0):
//   @kafraui <req> casas                      -> {"h":[[página,categorias,"nome hex"],...],"p":[[item,página],...]}
//   @kafraui <req> casa <página> <categorias> <nome hex|->   -> <casas>
//   @kafraui <req> fixar <página|0> <item>,<item>,...   -> <casas>   (0 = tirar)
//   @kafraui <req> conteudo                   -> {"c":[[página,total,[14 contagens],"1ª palavra hex",quantos],...]}
//   @kafraui <req> onde <item>                -> {"s":página sugerida|0,"r":motivo,"c":categoria,"n":"nome da casa hex",
//        "cheio":0|1,"h":[casas do item],"t":[[página,quantidade do item,vagas],...]}   (#359, sem a Kafra aberta)
//        motivo: 0 nada, 1 fixado (Sempre guardar em), 2 casa por nome, 3 casa por categoria, 4 onde já tem mais
//   @kafraui <req> paginas                    -> {"p":[[página,"nome hex",ocupados,vagas totais],...]}   (#751, sem a Kafra aberta)
//   @kafraui <req> itens <página>             -> {"i":[["chave",item,qtd,refino,atributo,c0,c1,c2,c3,grau,"opções"],...]}
//        chave: "s<slot>" (página na memória) ou "r<linha do banco>"; opções "id.valor.param/..." (como o Mercado)
//   @kafraui <req> tirar <página> <chave> <qtd>   -> tira para a mochila; a resposta vai em @@event kafralote (lote.cpp)
//   @kafraui <req> plano organizar mochila|aberto|tudo  ou  plano juntar
//        -> {"t":plano,"g":[[de,para,categoria,[[linha,item,qtd,refino,índice do cliente],...]],...],"sem":n,"cheio":n}
// Executar a prévia: pacote do lote (lote.cpp, FLAG_PLAN) com as linhas desmarcadas.
//
// Para onde vai cada item: fixado > nome (só equipamento) > categoria. O que já está numa casa dele fica.
// Tudo em tabelas próprias por conta (kafra_home, kafra_pin), criadas na primeira vez.
#include "casas.hpp"

#include <algorithm>
#include <cctype>
#include <cstdlib>
#include <cstring>
#include <functional>
#include <sstream>
#include <tuple>
#include <unordered_map>

#include <common/showmsg.hpp>
#include <common/sql.hpp>
#include <common/utilities.hpp>
#include "../clif.hpp"
#include "../itemdb.hpp"
#include "../map.hpp"
#include "../pc.hpp"
#include "../pet.hpp"
#include "../storage.hpp"
#include "../midgard/grupo.hpp"  // Kafra da conta principal (contas ligadas, #796)

namespace inventario {

std::string casas_ultima;

namespace {

constexpr int32 MAX_PAGE = 20;
constexpr size_t MAX_NAME = 40, MAX_PINS = 1000;
constexpr t_itemid CHEST_T1 = 55000;  // Equipment Chest T1..T6

struct Saved {
	int32 token = 0;
	Plano plan;
};
std::unordered_map<uint32, Saved> plans;  // personagem -> última prévia
int32 last_token = 0;

void reply(const int32 fd, const std::string& req, const std::string& payload) {
	if (fd == 0) {
		casas_ultima = payload;
		ShowInfo("kafraui: %s\n", payload.c_str());
		return;
	}
	constexpr size_t CHUNK = 180;
	const size_t parts = std::max<size_t>(1, (payload.size() + CHUNK - 1) / CHUNK);
	for (size_t i = 0; i < parts; ++i)
		clif_displaymessage(fd, ("@@reply " + req + " " + std::to_string(i + 1) + "/" + std::to_string(parts) + " "
			+ payload.substr(i * CHUNK, CHUNK)).c_str());
}

std::string lower(std::string s) {
	for (char& c : s)
		c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
	return s;
}
std::string to_hex(const std::string& s) {
	static const char* D = "0123456789abcdef";
	std::string out;
	for (const unsigned char c : s) {
		out += D[c >> 4];
		out += D[c & 15];
	}
	return out;
}
std::string from_hex(const std::string& s) {
	std::string out;
	for (size_t i = 0; i + 1 < s.size(); i += 2)
		out += static_cast<char>(std::strtoul(s.substr(i, 2).c_str(), nullptr, 16));
	return out;
}
std::string esc(const std::string& in) {
	std::string out(in.size() * 2 + 1, '\0');
	out.resize(Sql_EscapeStringLen(mmysql_handle, &out[0], in.c_str(), in.size()));
	return out;
}

bool query(const std::string& sql) {
	if (SQL_SUCCESS == Sql_QueryStr(mmysql_handle, sql.c_str()))
		return true;
	Sql_ShowDebug(mmysql_handle);
	return false;
}

bool ensure() {
	static bool ok = false;
	if (!ok)
		ok = query("CREATE TABLE IF NOT EXISTS `kafra_home` (`account_id` INT UNSIGNED NOT NULL,"
				" `page` TINYINT UNSIGNED NOT NULL, `cats` INT UNSIGNED NOT NULL DEFAULT 0, `prio` TINYINT NOT NULL DEFAULT 0,"  // prio: sem uso desde 2026-12-11
				" `name` VARBINARY(40) NOT NULL DEFAULT '', PRIMARY KEY (`account_id`, `page`)) ENGINE=InnoDB")
			&& query("CREATE TABLE IF NOT EXISTS `kafra_pin` (`account_id` INT UNSIGNED NOT NULL,"
				" `nameid` INT UNSIGNED NOT NULL, `page` TINYINT UNSIGNED NOT NULL, PRIMARY KEY (`account_id`, `nameid`)) ENGINE=InnoDB");
	return ok;
}

bool load(uint32 account_id, Casas& out) {
	if (!ensure())
		return false;
	const std::string aid = std::to_string(account_id);
	char* d = nullptr;
	size_t len = 0;
	auto num = [&](size_t i) {
		Sql_GetData(mmysql_handle, i, &d, nullptr);
		return d ? std::strtoul(d, nullptr, 10) : 0UL;
	};
	if (!query("SELECT `page`, `cats`, `name` FROM `kafra_home` WHERE `account_id` = " + aid))
		return false;
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		Casa& c = out.pages[static_cast<int32>(num(0))];
		c.cats = static_cast<uint32>(num(1));
		Sql_GetData(mmysql_handle, 2, &d, &len);
		c.name = d ? std::string(d, len) : "";
	}
	Sql_FreeResult(mmysql_handle);
	if (!query("SELECT `nameid`, `page` FROM `kafra_pin` WHERE `account_id` = " + aid))
		return false;
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		const t_itemid id = static_cast<t_itemid>(num(0));
		out.pins[id] = static_cast<int32>(num(1));
	}
	Sql_FreeResult(mmysql_handle);
	return true;
}

bool valid_page(int32 page) {
	return page == 1 || (page > 1 && page <= MAX_PAGE && storage_exists(static_cast<uint8>(page - 1)));
}

std::string casas_json(const Casas& c) {
	std::string h, p;
	for (const auto& [page, casa] : c.pages)
		h += (h.empty() ? "[" : ",[") + std::to_string(page) + "," + std::to_string(casa.cats) + ",\"" + to_hex(casa.name) + "\"]";
	for (const auto& [id, page] : c.pins)
		p += (p.empty() ? "[" : ",[") + std::to_string(id) + "," + std::to_string(page) + "]";
	return "ok|{\"h\":[" + h + "],\"p\":[" + p + "]}";
}

/// Equipamento? (a regra de nome só vale para ele)
bool is_gear(t_itemid id) {
	const item_data* d = itemdb_search(id);
	return d->type == IT_ARMOR || d->type == IT_WEAPON || d->type == IT_SHADOWGEAR;
}

/// Por que o item mora onde mora (ordem de homes_of).
enum Por : int32 { POR_NADA, POR_FIXADO, POR_NOME, POR_CATEGORIA, POR_TEM };

/// Páginas onde o item pode morar, na ordem de preferência, só entre as que `ok` aceita.
std::vector<int32> homes_of(const Casas& casas, t_itemid id, const std::function<bool(int32)>& ok, Por* why = nullptr) {
	std::vector<int32> out;
	auto add = [&](int32 page) {
		if (ok(page) && std::find(out.begin(), out.end(), page) == out.end())
			out.push_back(page);
	};
	auto found = [&](Por p) {
		if (why)
			*why = out.empty() ? POR_NADA : p;
		return !out.empty();
	};
	if (auto pin = casas.pins.find(id); pin != casas.pins.end())
		add(pin->second);
	if (found(POR_FIXADO))
		return out;
	// nome do equipamento, senão a categoria
	if (is_gear(id)) {
		const std::string name = lower(itemdb_search(id)->ename);
		for (const auto& [page, c] : casas.pages)
			if (!c.name.empty() && name.find(c.name) != std::string::npos)
				add(page);
	}
	if (found(POR_NOME))
		return out;
	const uint32 bit = 1u << casa_categoria(id);
	for (const auto& [page, c] : casas.pages)
		if (c.cats & bit)
			add(page);
	found(POR_CATEGORIA);
	return out;
}

/// Escolhe a casa de cada item e controla as vagas.
class Chooser {
public:
	Chooser(const Casas& c, const Depositos& stores) : casas_(c) {
		for (const auto& [page, st] : stores) {
			free_[page] = std::min<int32>(st->max_amount, MAX_STORAGE) - st->amount;
			for (const item& it : st->u.items_storage)
				if (it.nameid)
					has_[it.nameid][page] += it.amount;
		}
	}

	/// Páginas onde o item pode morar, na ordem de preferência.
	std::vector<int32> homes(const item& it) const {
		return homes_of(casas_, it.nameid, [this](int32 page) { return free_.count(page) > 0; });
	}

	/// Reserva lugar na primeira casa com espaço; 0 = nenhuma.
	int32 take(const item& it, const std::vector<int32>& pages) {
		const bool stack = itemdb_isstackable2(itemdb_search(it.nameid));
		for (const int32 page : pages) {
			if (stack && has_[it.nameid].count(page))
				return page;
			if (free_[page] > 0) {
				free_[page]--;
				has_[it.nameid][page] += it.amount;
				return page;
			}
		}
		return 0;
	}

	/// Página -> quantidade do item.
	const std::map<int32, int32>& where(t_itemid id) const { return has_.at(id); }

private:
	const Casas& casas_;
	std::map<int32, int32> free_;
	std::map<t_itemid, std::map<int32, int32>> has_;
};

Depositos all_pages(const LotePaginas& page) {
	Depositos out;
	for (int32 p = 1; p <= MAX_PAGE; ++p)
		if (valid_page(p))
			if (const s_storage* st = page(p - 1))
				out[p] = st;
	return out;
}

std::string plano_json(map_session_data* sd, Plano plan) {
	std::stable_sort(plan.rows.begin(), plan.rows.end(), [](const PlanoLinha& a, const PlanoLinha& b) {
		return std::tie(a.src, a.dst, a.cat) < std::tie(b.src, b.dst, b.cat);
	});
	last_token = last_token % 60000 + 1;
	std::string out = "ok|{\"t\":" + std::to_string(last_token) + ",\"g\":[";
	for (size_t i = 0; i < plan.rows.size(); ++i) {
		const PlanoLinha& r = plan.rows[i];
		const PlanoLinha* prev = i ? &plan.rows[i - 1] : nullptr;
		const bool fresh = prev == nullptr || prev->src != r.src || prev->dst != r.dst || prev->cat != r.cat;
		if (fresh)
			out += std::string(prev ? "]]," : "") + "[" + std::to_string(r.src) + "," + std::to_string(r.dst) + "," + std::to_string(r.cat) + ",[";
		out += std::string(fresh ? "[" : ",[") + std::to_string(i) + "," + std::to_string(r.it.nameid) + "," + std::to_string(r.it.amount) + ","
			+ std::to_string(static_cast<int32>(r.it.refine)) + "," + std::to_string(r.idx + (r.src == 0 ? 2 : 1)) + "]";
	}
	out += std::string(plan.rows.empty() ? "" : "]]") + "],\"sem\":" + std::to_string(plan.homeless) + ",\"cheio\":" + std::to_string(plan.full) + "}";
	plans[sd->status.char_id] = { last_token, std::move(plan) };
	return out;
}

std::string conteudo_json(const Depositos& stores) {
	std::string out;
	for (const auto& [page, st] : stores) {
		int32 n[CASA_MAX] = {}, total = 0;
		std::map<std::string, int32> words;
		for (const item& it : st->u.items_storage) {
			if (it.nameid == 0)
				continue;
			const e_casa c = casa_categoria(it.nameid);
			n[c]++;
			total++;
			if (c <= CASA_T6 && is_gear(it.nameid)) {
				const std::string name = lower(itemdb_search(it.nameid)->ename);
				words[name.substr(0, name.find(' '))]++;
			}
		}
		std::string word, counts;
		int32 best = 0;
		for (const auto& [w, k] : words)
			if (k > best) {
				best = k;
				word = w;
			}
		for (const int32 k : n)
			counts += (counts.empty() ? "" : ",") + std::to_string(k);
		out += (out.empty() ? "[" : ",[") + std::to_string(page) + "," + std::to_string(total) + ",[" + counts + "],\"" + to_hex(word.substr(0, MAX_NAME)) + "\"," + std::to_string(best) + "]";
	}
	return "ok|{\"c\":[" + out + "]}";
}

/// Quanto do item e quantas vagas em cada depósito. Sem a Kafra aberta: o principal e a página extra em
/// memória vêm de lá; as outras, do banco (o servidor grava a página a cada mudança).
struct Onde {
	int32 qtd = 0, livre = 0;
};
std::map<int32, Onde> onde_contar(map_session_data* sd, t_itemid id) {
	std::map<int32, Onde> out;
	auto from_memory = [id](const s_storage& st, Onde& o) {
		const int32 max = std::min<int32>(st.max_amount, MAX_STORAGE);
		int32 used = 0;
		for (int32 i = 0; i < max; ++i)
			if (const item& it = st.u.items_storage[i]; it.nameid) {
				used++;
				if (it.nameid == id)
					o.qtd += it.amount;
			}
		o.livre = std::max(0, max - used);
	};
	const std::string aid = std::to_string(midgard::conta_de(*sd)), nid = std::to_string(id);
	for (int32 page = 1; page <= MAX_PAGE; ++page) {
		if (!valid_page(page))
			continue;
		const uint8 sid = static_cast<uint8>(page - 1);
		if (page == 1) {
			from_memory(sd->storage, out[page]);
			continue;
		}
		if (sd->premiumStorage.stor_id == sid && sd->premiumStorage.max_amount > 0) {
			from_memory(sd->premiumStorage, out[page]);
			continue;
		}
		const std::shared_ptr<s_storage_table> table = rathena::util::umap_find(storage_db, static_cast<uint16>(sid));
		if (!table || !query("SELECT COUNT(*), COALESCE(SUM(CASE WHEN `nameid` = " + nid + " THEN `amount` ELSE 0 END), 0) FROM `"
				+ std::string(table->table) + "` WHERE `account_id` = " + aid))
			continue;
		Onde& o = out[page];
		if (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
			char* d = nullptr;
			Sql_GetData(mmysql_handle, 0, &d, nullptr);
			const int32 used = d ? std::atoi(d) : 0;
			Sql_GetData(mmysql_handle, 1, &d, nullptr);
			o.qtd = d ? std::atoi(d) : 0;
			o.livre = std::max(0, std::min<int32>(table->max_num, MAX_STORAGE) - used);
		}
		Sql_FreeResult(mmysql_handle);
	}
	return out;
}

// ---- #751: o Mercado lista e tira itens dos depósitos sem a Kafra aberta
/// A página na memória do map-server (o principal; a extra, se é ela que está carregada); senão nullptr.
const s_storage* pagina_na_memoria(map_session_data* sd, int32 page) {
	if (page == 1)
		return &sd->storage;
	const uint8 sid = static_cast<uint8>(page - 1);
	if (sd->premiumStorage.stor_id == sid && sd->premiumStorage.max_amount > 0)
		return &sd->premiumStorage;
	return nullptr;
}

std::string opcoes_txt(const item& it) {
	std::string o;
	for (int32 k = 0; k < MAX_ITEM_RDM_OPT; ++k)
		if (it.option[k].id)
			o += (o.empty() ? "" : "/") + std::to_string(it.option[k].id) + "." + std::to_string(it.option[k].value) + "." + std::to_string(it.option[k].param);
	return o;
}

std::string linha_item(const std::string& chave, const item& it) {
	return "[\"" + chave + "\"," + std::to_string(it.nameid) + "," + std::to_string(it.amount) + "," + std::to_string(it.refine) + ","
		+ std::to_string(it.attribute) + "," + std::to_string(it.card[0]) + "," + std::to_string(it.card[1]) + "," + std::to_string(it.card[2]) + ","
		+ std::to_string(it.card[3]) + "," + std::to_string(it.enchantgrade) + ",\"" + opcoes_txt(it) + "\"]";
}

constexpr const char* COLUNAS = "`id`,`nameid`,`amount`,`identify`,`refine`,`attribute`,`card0`,`card1`,`card2`,`card3`,"
	"`option_id0`,`option_val0`,`option_parm0`,`option_id1`,`option_val1`,`option_parm1`,`option_id2`,`option_val2`,`option_parm2`,"
	"`option_id3`,`option_val3`,`option_parm3`,`option_id4`,`option_val4`,`option_parm4`,`expire_time`,`bound`,`unique_id`,`enchantgrade`";

/// Uma linha do SELECT COLUNAS -> item (a mesma identidade que o lote compara).
item item_da_linha(uint32& rowid) {
	item it{};
	char* d = nullptr;
	auto col = [&](int32 c) { Sql_GetData(mmysql_handle, c, &d, nullptr); return d ? d : "0"; };
	rowid = static_cast<uint32>(std::strtoul(col(0), nullptr, 10));
	it.nameid = static_cast<t_itemid>(std::strtoul(col(1), nullptr, 10));
	it.amount = static_cast<int16>(std::atoi(col(2)));
	it.identify = static_cast<uint8>(std::atoi(col(3)));
	it.refine = static_cast<uint8>(std::atoi(col(4)));
	it.attribute = static_cast<uint8>(std::atoi(col(5)));
	for (int32 k = 0; k < MAX_SLOTS && k < 4; ++k)
		it.card[k] = static_cast<t_itemid>(std::strtoul(col(6 + k), nullptr, 10));
	for (int32 k = 0; k < MAX_ITEM_RDM_OPT && k < 5; ++k) {
		it.option[k].id = static_cast<int16>(std::atoi(col(10 + k * 3)));
		it.option[k].value = static_cast<int16>(std::atoi(col(11 + k * 3)));
		it.option[k].param = static_cast<char>(std::atoi(col(12 + k * 3)));
	}
	it.expire_time = static_cast<uint32>(std::strtoul(col(25), nullptr, 10));
	it.bound = static_cast<char>(std::atoi(col(26)));
	it.unique_id = static_cast<uint64>(std::strtoull(col(27), nullptr, 10));
	it.enchantgrade = static_cast<uint8>(std::atoi(col(28)));
	return it;
}

std::string paginas_json(map_session_data* sd) {
	std::string out;
	const std::string aid = std::to_string(midgard::conta_de(*sd));
	for (int32 page = 1; page <= MAX_PAGE; ++page) {
		if (!valid_page(page))
			continue;
		const uint8 sid = static_cast<uint8>(page - 1);
		int32 used = 0, max = 0;
		if (const s_storage* st = pagina_na_memoria(sd, page)) {
			max = std::min<int32>(st->max_amount, MAX_STORAGE);
			for (int32 i = 0; i < max; ++i)
				if (st->u.items_storage[i].nameid)
					used++;
		} else {
			const std::shared_ptr<s_storage_table> table = rathena::util::umap_find(storage_db, static_cast<uint16>(sid));
			if (!table)
				continue;
			max = std::min<int32>(table->max_num, MAX_STORAGE);
			if (query("SELECT COUNT(*) FROM `" + std::string(table->table) + "` WHERE `account_id` = " + aid)) {
				if (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
					char* d = nullptr;
					Sql_GetData(mmysql_handle, 0, &d, nullptr);
					used = d ? std::atoi(d) : 0;
				}
				Sql_FreeResult(mmysql_handle);
			}
		}
		out += (out.empty() ? "[" : ",[") + std::to_string(page) + ",\"" + to_hex(storage_getName(sid)) + "\"," + std::to_string(used) + "," + std::to_string(max) + "]";
	}
	return "ok|{\"p\":[" + out + "]}";   // out já traz cada página entre colchetes ([1,...],[2,...])
}

std::string itens_json(map_session_data* sd, int32 page) {
	std::string out;
	if (const s_storage* st = pagina_na_memoria(sd, page)) {
		const int32 max = std::min<int32>(st->max_amount, MAX_STORAGE);
		for (int32 i = 0; i < max; ++i)
			if (const item& it = st->u.items_storage[i]; it.nameid)
				out += (out.empty() ? "" : ",") + linha_item("s" + std::to_string(i), it);
	} else {
		const std::shared_ptr<s_storage_table> table = rathena::util::umap_find(storage_db, static_cast<uint16>(page - 1));
		if (!table || !query(std::string("SELECT ") + COLUNAS + " FROM `" + table->table + "` WHERE `account_id` = " + std::to_string(midgard::conta_de(*sd))))
			return "err|Não consegui ler esse depósito.";
		while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
			uint32 rowid = 0;
			const item it = item_da_linha(rowid);
			if (it.nameid)
				out += (out.empty() ? "" : ",") + linha_item("r" + std::to_string(rowid), it);
		}
		Sql_FreeResult(mmysql_handle);
	}
	return "ok|{\"i\":[" + out + "]}";
}

/// A identidade do item que a chave aponta (para o lote achar a cópia certa). false = não existe mais.
bool item_da_chave(map_session_data* sd, int32 page, const std::string& chave, item& out) {
	if (chave.size() < 2)
		return false;
	const uint32 n = static_cast<uint32>(std::strtoul(chave.c_str() + 1, nullptr, 10));
	if (chave[0] == 's') {
		const s_storage* st = pagina_na_memoria(sd, page);
		if (!st || n >= static_cast<uint32>(MAX_STORAGE) || !st->u.items_storage[n].nameid)
			return false;
		out = st->u.items_storage[n];
		return true;
	}
	if (chave[0] != 'r')
		return false;
	const std::shared_ptr<s_storage_table> table = rathena::util::umap_find(storage_db, static_cast<uint16>(page - 1));
	if (!table || !query(std::string("SELECT ") + COLUNAS + " FROM `" + table->table + "` WHERE `id` = " + std::to_string(n)
			+ " AND `account_id` = " + std::to_string(midgard::conta_de(*sd))))
		return false;
	bool ok = false;
	if (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		uint32 rowid = 0;
		out = item_da_linha(rowid);
		ok = out.nameid != 0;
	}
	Sql_FreeResult(mmysql_handle);
	return ok;
}

/// Depósito sugerido para guardar o item (#359): a mesma ordem do Organizar; sem casa, onde já tem mais.
std::string onde_json(map_session_data* sd, const Casas& casas, t_itemid id) {
	const std::map<int32, Onde> where = onde_contar(sd, id);
	Por why = POR_NADA;
	const std::vector<int32> homes = homes_of(casas, id, [&](int32 page) { return where.count(page) > 0; }, &why);
	const bool stack = itemdb_isstackable2(itemdb_search(id));
	int32 best = 0;
	bool full = false;
	for (const int32 page : homes)
		if ((stack && where.at(page).qtd > 0) || where.at(page).livre > 0) {
			best = page;
			break;
		}
	if (best == 0 && !homes.empty()) {
		best = homes.front();
		full = true;
	}
	if (best == 0) {
		int32 most = 0;
		for (const auto& [page, o] : where)
			if (o.qtd > most) {
				most = o.qtd;
				best = page;
			}
		if (best)
			why = POR_TEM;
	}
	std::string name;
	if (why == POR_NOME)
		if (auto c = casas.pages.find(best); c != casas.pages.end())
			name = c->second.name;
	std::string h, t;
	for (const int32 page : homes)
		h += (h.empty() ? "" : ",") + std::to_string(page);
	for (const auto& [page, o] : where)
		t += (t.empty() ? "[" : ",[") + std::to_string(page) + "," + std::to_string(o.qtd) + "," + std::to_string(o.livre) + "]";
	return "ok|{\"s\":" + std::to_string(best) + ",\"r\":" + std::to_string(static_cast<int32>(why)) + ",\"c\":"
		+ std::to_string(static_cast<int32>(casa_categoria(id))) + ",\"n\":\"" + to_hex(name) + "\",\"cheio\":" + (full ? "1" : "0")
		+ ",\"h\":[" + h + "],\"t\":[" + t + "]}";
}

}  // namespace

e_casa casa_categoria(t_itemid nameid) {
	if (nameid >= CHEST_T1 && nameid < CHEST_T1 + 6)
		return static_cast<e_casa>(CASA_T1 + (nameid - CHEST_T1));
	const item_data* d = itemdb_search(nameid);
	switch (d->type) {
		case IT_SHADOWGEAR: return CASA_SOMBRA;
		case IT_PETEGG:
		case IT_PETARMOR: return CASA_PET;
		case IT_CARD: return CASA_CARTA;
		case IT_AMMO: return CASA_MUNICAO;
		case IT_ARMOR:
		case IT_WEAPON: {
			if (d->equip & EQP_COSTUME)
				return CASA_VISUAL;
			// nível BASE: o afixo de redução não muda de tier (#248). Sem nível = T1.
			const int32 lv = d->elv;
			return lv <= 30 ? CASA_T1 : lv <= 60 ? CASA_T2 : lv <= 99 ? CASA_T3 : lv <= 150 ? CASA_T4 : lv <= 199 ? CASA_T5 : CASA_T6;
		}
		default: break;
	}
	for (const auto& [mob, pet] : pet_db)
		if (nameid != 0 && pet->itemID == nameid)
			return CASA_PET;  // domador
	if (d->type == IT_ETC || d->type == IT_UNKNOWN || d->type == IT_UNKNOWN2)
		return d->value_sell > 0 && !d->flag.trade_restriction.sell ? CASA_ETC : CASA_ETC_SEM_PRECO;
	return CASA_CONSUMIVEL;
}

Plano plano_organizar(const Casas& c, const Depositos& stores, const std::vector<int32>& from, const std::map<int32, item>& bag) {
	Plano out;
	Chooser pick(c, stores);
	auto consider = [&](int32 page, int32 idx, const item& it) {
		const std::vector<int32> homes = pick.homes(it);
		if (homes.empty()) {
			out.homeless++;
			return;
		}
		if (std::find(homes.begin(), homes.end(), page) != homes.end())
			return;  // já está em casa
		if (const int32 dst = pick.take(it, homes))
			out.rows.push_back({ page, dst, casa_categoria(it.nameid), idx, it });
		else
			out.full++;
	};
	for (const int32 page : from) {
		if (page == 0)
			for (const auto& [idx, it] : bag)
				consider(0, idx, it);
		else if (auto st = stores.find(page); st != stores.end())
			for (int32 i = 0; i < MAX_STORAGE; ++i)
				if (st->second->u.items_storage[i].nameid)
					consider(page, i, st->second->u.items_storage[i]);
	}
	return out;
}

Plano plano_juntar(const Casas& c, const Depositos& stores) {
	Plano out;
	Chooser pick(c, stores);
	std::map<t_itemid, int32> target;
	for (const auto& [page, st] : stores)
		for (int32 i = 0; i < MAX_STORAGE; ++i) {
			const item& it = st->u.items_storage[i];
			if (it.nameid == 0 || pick.where(it.nameid).size() < 2 || !itemdb_isstackable2(itemdb_search(it.nameid)))
				continue;
			auto [hit, fresh] = target.try_emplace(it.nameid, 0);
			if (fresh) {
				// a casa do item (a que já tem mais); sem casa, o depósito com mais unidades
				const std::vector<int32> homes = pick.homes(it);
				int32 best = -1;
				for (const auto& [p, n] : pick.where(it.nameid))
					if (n > best && (homes.empty() || std::find(homes.begin(), homes.end(), p) != homes.end())) {
						best = n;
						hit->second = p;
					}
				if (hit->second == 0)
					hit->second = homes.front();
			}
			if (page != hit->second)
				out.rows.push_back({ page, hit->second, casa_categoria(it.nameid), i, it });
		}
	return out;
}

const char* casas_lotes(map_session_data* sd, int32 token, const std::set<int32>& skip, std::vector<Lote>& out) {
	auto p = plans.find(sd->status.char_id);
	if (p == plans.end() || p->second.token != token)
		return "A prévia não vale mais; monte de novo.";
	std::map<std::pair<int32, int32>, size_t> at;
	const std::vector<PlanoLinha>& rows = p->second.plan.rows;
	for (size_t i = 0; i < rows.size(); ++i) {
		if (skip.count(static_cast<int32>(i)))
			continue;
		const PlanoLinha& r = rows[i];
		auto [hit, fresh] = at.try_emplace({ r.src, r.dst }, out.size());
		if (fresh)
			out.push_back({ r.src - 1, r.dst - 1, false, {}, {} });
		out[hit->second].keys.push_back({ r.it, r.idx, -1 });
	}
	plans.erase(p);
	return nullptr;
}

int32 casas_ui(const int32 fd, map_session_data* sd, const char* message) {
	if (sd == nullptr || message == nullptr)
		return -1;
	std::istringstream in(message);
	std::string req, verb;
	in >> req >> verb;
	if (req.empty() || req.size() > 15 || req.find_first_not_of("0123456789") != std::string::npos)
		return -1;
	if (!sd->state.active || !sd->vars_ok) {
		reply(fd, req, "err|Personagem ainda carregando.");
		return 0;
	}
	const std::string a = std::to_string(midgard::conta_de(*sd));
	Casas casas;
	if (!load(midgard::conta_de(*sd), casas)) {
		reply(fd, req, "err|Não consegui ler as casas no banco.");
		return 0;
	}
	if (verb == "casa") {
		int32 page = 0;
		uint32 cats = 0;
		std::string hex;
		in >> page >> cats >> hex;
		const std::string name = hex == "-" ? "" : lower(from_hex(hex));
		if (!in || !valid_page(page) || name.size() > MAX_NAME) {
			reply(fd, req, "err|Depósito ou nome inválido.");
			return 0;
		}
		cats &= (1u << CASA_MAX) - 1;
		if (!query("REPLACE INTO `kafra_home` (`account_id`, `page`, `cats`, `name`) VALUES (" + a + "," + std::to_string(page) + ","
				+ std::to_string(cats) + ",'" + esc(name) + "')")) {
			reply(fd, req, "err|Não consegui salvar.");
			return 0;
		}
		casas.pages[page] = { cats, name };
	} else if (verb == "fixar") {
		int32 page = -1;
		std::string list, part;
		in >> page >> list;
		std::vector<t_itemid> ids;
		std::istringstream items(list);
		while (std::getline(items, part, ','))
			ids.push_back(static_cast<t_itemid>(std::strtoul(part.c_str(), nullptr, 10)));
		bool ok = in && !ids.empty() && (page == 0 || valid_page(page)) && (page == 0 || casas.pins.size() + ids.size() <= MAX_PINS);
		for (const t_itemid id : ids)
			ok = ok && item_db.exists(id);
		if (!ok) {
			reply(fd, req, "err|Item ou depósito inválido.");
			return 0;
		}
		std::string in_list, values;
		for (const t_itemid id : ids) {
			in_list += (in_list.empty() ? "" : ",") + std::to_string(id);
			values += (values.empty() ? "(" : ",(") + a + "," + std::to_string(id) + "," + std::to_string(page) + ")";
		}
		if (!query(page == 0 ? "DELETE FROM `kafra_pin` WHERE `account_id` = " + a + " AND `nameid` IN (" + in_list + ")"
				: "REPLACE INTO `kafra_pin` (`account_id`, `nameid`, `page`) VALUES " + values)) {
			reply(fd, req, "err|Não consegui salvar.");
			return 0;
		}
		for (const t_itemid id : ids)
			if (page)
				casas.pins[id] = page;
			else
				casas.pins.erase(id);
	} else if (verb == "plano" || verb == "conteudo") {
		std::string kind, scope;
		in >> kind >> scope;
		const char* why = lote_ler(sd, [=](map_session_data* who, const LotePaginas& page, const char* error) {
			if (error) {
				reply(who->fd, req, std::string("err|") + error);
				return;
			}
			const Depositos stores = all_pages(page);
			if (verb == "conteudo") {
				reply(who->fd, req, conteudo_json(stores));
				return;
			}
			if (kind == "juntar") {
				reply(who->fd, req, plano_json(who, plano_juntar(casas, stores)));
				return;
			}
			std::vector<int32> from;
			std::map<int32, item> bag;
			if (scope == "mochila") {
				from.push_back(0);
				for (int32 i = 0; i < MAX_INVENTORY; ++i)
					if (who->inventory.u.items_inventory[i].nameid && lote_pode_guardar(who, i))
						bag[i] = who->inventory.u.items_inventory[i];
			} else if (scope == "aberto")
				from.push_back(lote_aberta(who) + 1);
			else
				for (const auto& [p, st] : stores)
					from.push_back(p);
			reply(who->fd, req, plano_json(who, plano_organizar(casas, stores, from, bag)));
		});
		if (why)
			reply(fd, req, std::string("err|") + why);
		return 0;
	} else if (verb == "onde") {
		uint32 id = 0;
		in >> id;
		if (!in || !item_db.exists(id)) {
			reply(fd, req, "err|Item inválido.");
			return 0;
		}
		reply(fd, req, onde_json(sd, casas, static_cast<t_itemid>(id)));
		return 0;
	} else if (verb == "paginas") {
		reply(fd, req, paginas_json(sd));
		return 0;
	} else if (verb == "itens") {
		int32 page = 0;
		in >> page;
		if (!valid_page(page)) {
			reply(fd, req, "err|Esse depósito não existe.");
			return 0;
		}
		reply(fd, req, itens_json(sd, page));
		return 0;
	} else if (verb == "tirar") {
		int32 page = 0, qtd = 0;
		std::string chave;
		in >> page >> chave >> qtd;
		item key{};
		if (!valid_page(page) || qtd < 1 || !item_da_chave(sd, page, chave, key)) {
			reply(fd, req, "err|Esse item já não está nesse depósito. Atualize a lista.");
			return 0;
		}
		if (key.equip || key.expire_time || key.bound) {
			reply(fd, req, "err|Esse item não pode ser vendido no Mercado.");
			return 0;
		}
		// #759: o que o anúncio recusa não sai da Kafra (antes saía e ficava na mochila)
		if (!key.identify) {
			reply(fd, req, "err|Item não identificado não pode ser anunciado: identifique-o primeiro.");
			return 0;
		}
		if (key.enchantgrade) {
			reply(fd, req, "err|Item com grade não pode ser anunciado: ele perderia a grade.");
			return 0;
		}
		if (const char* why = lote_tirar(sd, page - 1, key, std::min<int32>(qtd, key.amount))) {
			reply(fd, req, std::string("err|") + why);
			return 0;
		}
		reply(fd, req, "ok|aguarde");   // o resultado vem em @@event kafralote
		return 0;
	} else if (verb != "casas") {
		reply(fd, req, "err|Pedido desconhecido.");
		return 0;
	}
	reply(fd, req, casas_json(casas));
	return 0;
}

}  // namespace inventario
