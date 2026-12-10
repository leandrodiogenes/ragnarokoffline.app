// Midgard -- Caixa de Itens (#185, #186). Ver caixa.hpp.

#include "caixa.hpp"

#include <algorithm>
#include <cstdlib>
#include <cstring>
#include <map>
#include <set>
#include <sstream>
#include <string>
#include <vector>

#include <common/showmsg.hpp>
#include <common/sql.hpp>

#include "../itemdb.hpp"
#include "../clif.hpp"
#include "../log.hpp"
#include "../map.hpp"
#include "../pc.hpp"
#include "../pc_groups.hpp"
#include "../population_engine.hpp"
#include "midgard.hpp"
#include "observatory.hpp"

namespace midgard {

namespace {

constexpr const char* MODULE = "caixa";
constexpr int32 CAP_LIMIT = 100;
constexpr int32 GM_LEVEL = 99;  ///< mesmo nível da configuração do Álbum
constexpr size_t NAME_CHARS = 24;
constexpr int32 FIELDS = 11 + MAX_SLOTS + 3 * MAX_ITEM_RDM_OPT;  ///< colunas de um espaço gravado

struct s_box {
	uint32 account_id = 0;
	std::string name;
	std::vector<item> slots;  ///< nameid 0 = espaço vazio
};
std::map<uint64, s_box> g_boxes;

bool active() { return ready() && config_int(MODULE, "enabled", 1) != 0; }
t_itemid box_item() { return static_cast<t_itemid>(config_int(MODULE, "item_id", 59910)); }
int32 cap() { return static_cast<int32>(std::clamp<int64>(config_int(MODULE, "cap", 40), 1, CAP_LIMIT)); }

std::string sql_esc(const std::string& in) {
	std::string out(in.size() * 2 + 1, '\0');
	out.resize(Sql_EscapeStringLen(mmysql_handle, &out[0], in.c_str(), in.size()));
	return out;
}
std::string json_esc(const std::string& in) {
	std::string out;
	for (const char c : in) {
		if (c == '"' || c == '\\')
			out += '\\';
		if (static_cast<unsigned char>(c) >= 0x20)
			out += c;
	}
	return out;
}
std::string u64(uint64 v) { return std::to_string(static_cast<unsigned long long>(v)); }
uint64 parse_u64(const std::string& s) {
	if (s.empty() || s.find_first_not_of("0123456789") != std::string::npos)
		return 0;
	return std::strtoull(s.c_str(), nullptr, 10);
}

// ------------------------------------------------------------------ gravação

/// Um espaço por item: "espaço,id,qtd,identificado,refino,atributo,c1..c4,(opção,valor,parâmetro)x5,validade,vínculo,uid,grade,favorito"
std::string encode(const std::vector<item>& slots) {
	std::string out;
	for (size_t s = 0; s < slots.size(); ++s) {
		const item& it = slots[s];
		if (it.nameid == 0)
			continue;
		std::string row = std::to_string(s) + "," + std::to_string(it.nameid) + "," + std::to_string(it.amount) + "," + std::to_string(static_cast<int32>(it.identify))
			+ "," + std::to_string(static_cast<int32>(it.refine)) + "," + std::to_string(static_cast<int32>(it.attribute));
		for (int32 c = 0; c < MAX_SLOTS; ++c)
			row += "," + std::to_string(it.card[c]);
		for (int32 o = 0; o < MAX_ITEM_RDM_OPT; ++o)
			row += "," + std::to_string(it.option[o].id) + "," + std::to_string(it.option[o].value) + "," + std::to_string(static_cast<int32>(it.option[o].param));
		row += "," + std::to_string(it.expire_time) + "," + std::to_string(static_cast<int32>(it.bound)) + "," + u64(it.unique_id)
			+ "," + std::to_string(static_cast<int32>(it.enchantgrade)) + "," + std::to_string(static_cast<int32>(it.favorite));
		out += (out.empty() ? "" : ";") + row;
	}
	return out;
}

/// false se o texto está corrompido (nada é perdido: a linha fica no banco como estava).
bool decode(const std::string& text, std::vector<item>& slots) {
	slots.clear();
	std::istringstream rows(text);
	std::string row;
	while (std::getline(rows, row, ';')) {
		if (row.empty())
			continue;
		std::vector<std::string> f;
		std::istringstream cols(row);
		std::string col;
		while (std::getline(cols, col, ','))
			f.push_back(col);
		if (static_cast<int32>(f.size()) != FIELDS)
			return false;
		size_t k = 0;
		auto num = [&]() { return std::strtoll(f[k++].c_str(), nullptr, 10); };
		const int64 s = num();
		if (s < 0 || s >= CAP_LIMIT)
			return false;
		item it{};
		it.nameid = static_cast<t_itemid>(num());
		it.amount = static_cast<int16>(num());
		it.identify = static_cast<char>(num());
		it.refine = static_cast<char>(num());
		it.attribute = static_cast<char>(num());
		for (int32 c = 0; c < MAX_SLOTS; ++c)
			it.card[c] = static_cast<t_itemid>(num());
		for (int32 o = 0; o < MAX_ITEM_RDM_OPT; ++o) {
			it.option[o].id = static_cast<int16>(num());
			it.option[o].value = static_cast<int16>(num());
			it.option[o].param = static_cast<char>(num());
		}
		it.expire_time = static_cast<uint32>(num());
		it.bound = static_cast<char>(num());
		it.unique_id = std::strtoull(f[k++].c_str(), nullptr, 10);
		it.enchantgrade = static_cast<uint8>(num());
		it.favorite = static_cast<char>(num());
		if (it.nameid == 0 || it.amount <= 0)
			return false;
		if (slots.size() <= static_cast<size_t>(s))
			slots.resize(static_cast<size_t>(s) + 1);
		slots[static_cast<size_t>(s)] = it;
	}
	return true;
}

/// Caixa da memória; na primeira vez lê do banco. nullptr se o banco falhou ou a linha está corrompida.
s_box* load(uint64 uid) {
	if (auto it = g_boxes.find(uid); it != g_boxes.end())
		return &it->second;
	if (SQL_ERROR == Sql_Query(mmysql_handle, "SELECT `account_id`, `name`, `items` FROM `midgard_box` WHERE `uid` = %llu", static_cast<unsigned long long>(uid))) {
		Sql_ShowDebug(mmysql_handle);
		return nullptr;
	}
	s_box box;
	bool ok = true;
	if (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		char* d[3] = {};
		for (size_t i = 0; i < 3; ++i)
			Sql_GetData(mmysql_handle, i, &d[i], nullptr);
		box.account_id = d[0] ? static_cast<uint32>(std::strtoul(d[0], nullptr, 10)) : 0;
		box.name = d[1] ? d[1] : "";
		ok = decode(d[2] ? d[2] : "", box.slots);
	}
	Sql_FreeResult(mmysql_handle);
	if (!ok) {
		ShowError("Caixa: conteúdo da caixa %llu ilegível no banco; nada foi mudado.\n", static_cast<unsigned long long>(uid));
		return nullptr;
	}
	return &(g_boxes[uid] = std::move(box));
}

int32 used(const s_box& box) {
	int32 n = 0;
	for (const item& it : box.slots)
		n += it.nameid != 0 ? 1 : 0;
	return n;
}

/// Salva o personagem e só então grava a caixa inteira (um comando: o último retrato vale).
void persist(map_session_data* sd, uint64 uid, const s_box& box, const char* type, const std::string& payload) {
	s_event e;
	e.operation_id = new_operation_id(MODULE, sd->status.char_id);
	e.event_type = type;
	e.source = MODULE;
	fill_actor(e, sd);
	e.payload = payload;
	e.after_sql = "INSERT INTO `midgard_box` (`uid`, `account_id`, `char_id`, `name`, `items`, `created_at`, `updated_at`) VALUES ("
		+ u64(uid) + "," + std::to_string(box.account_id) + "," + std::to_string(sd->status.char_id) + ",'" + sql_esc(box.name) + "','"
		+ sql_esc(encode(box.slots)) + "',UTC_TIMESTAMP(),UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE `account_id` = VALUES(`account_id`),"
		" `char_id` = VALUES(`char_id`), `name` = VALUES(`name`), `items` = VALUES(`items`), `updated_at` = VALUES(`updated_at`)";
	value_save(sd, std::move(e));
}

// ------------------------------------------------------------------ respostas

std::string box_json(map_session_data* sd, uint64 uid, const s_box& box, const std::string& text) {
	std::string rows;
	for (size_t s = 0; s < box.slots.size(); ++s) {
		const item& it = box.slots[s];
		if (it.nameid == 0)
			continue;
		std::string row = "[" + std::to_string(s) + "," + std::to_string(it.nameid) + "," + std::to_string(it.amount) + "," + std::to_string(static_cast<int32>(it.identify))
			+ "," + std::to_string(static_cast<int32>(it.refine)) + "," + std::to_string(static_cast<int32>(it.attribute));
		for (int32 c = 0; c < MAX_SLOTS; ++c)
			row += "," + std::to_string(it.card[c]);
		row += "," + std::to_string(static_cast<int32>(it.enchantgrade)) + "," + std::to_string(static_cast<int32>(it.bound)) + ",\"" + u64(it.unique_id) + "\",[";
		bool first = true;
		for (int32 o = 0; o < MAX_ITEM_RDM_OPT; ++o) {
			if (it.option[o].id == 0)
				continue;
			row += std::string(first ? "" : ",") + "[" + std::to_string(it.option[o].id) + "," + std::to_string(it.option[o].value) + ","
				+ std::to_string(static_cast<int32>(it.option[o].param)) + "]";
			first = false;
		}
		rows += (rows.empty() ? "" : ",") + row + "]]";
	}
	const int32 idx = item_index_by_uid(sd, uid);
	return "ok|{\"idx\":" + std::to_string(idx < 0 ? -1 : idx + 2) + ",\"uid\":\"" + u64(uid) + "\",\"nome\":\"" + json_esc(box.name) + "\",\"cap\":" + std::to_string(cap())
		+ ",\"usados\":" + std::to_string(used(box)) + ",\"it\":[" + rows + "],\"text\":\"" + json_esc(text) + "\"}";
}

const char* busy(map_session_data* sd) {
	if (sd->state.trading)
		return "Termine a troca antes.";
	if (sd->state.vending || sd->state.buyingstore)
		return "Feche a sua loja antes.";
	return nullptr;
}

/// Caixa pela unique_id; tem que estar na mochila de quem pede.
s_box* held(map_session_data* sd, const std::string& uid_text, uint64& uid, std::string& err) {
	uid = parse_u64(uid_text);
	const int32 idx = item_index_by_uid(sd, uid);
	if (idx < 0 || sd->inventory.u.items_inventory[idx].nameid != box_item()) {
		err = "err|A caixa não está na mochila.";
		return nullptr;
	}
	s_box* box = load(uid);
	if (box == nullptr) {
		err = "err|Não consegui ler esta caixa. Nada foi feito.";
		return nullptr;
	}
	if (box->account_id == 0)
		box->account_id = sd->status.account_id;
	return box;
}

/// Lista "a:b,c:d" (a > 0 e b > 0). false se malformada.
bool parse_pairs(const std::string& text, std::vector<std::pair<int32, int32>>& out) {
	std::istringstream parts(text);
	std::string part;
	while (std::getline(parts, part, ',')) {
		const size_t colon = part.find(':');
		if (colon == std::string::npos)
			return false;
		const int32 a = std::atoi(part.substr(0, colon).c_str()), b = std::atoi(part.c_str() + colon + 1);
		if (a < 0 || b <= 0)
			return false;
		out.emplace_back(a, b);
	}
	return !out.empty();
}

bool same_stack(const item& a, const item& b) {
	return a.nameid == b.nameid && a.identify == b.identify && a.refine == b.refine && a.attribute == b.attribute && a.bound == b.bound
		&& a.expire_time == b.expire_time && a.enchantgrade == b.enchantgrade && a.unique_id == b.unique_id
		&& std::memcmp(a.card, b.card, sizeof(a.card)) == 0 && std::memcmp(a.option, b.option, sizeof(a.option)) == 0;
}

// ------------------------------------------------------------------ verbos

std::string list(map_session_data* sd) {
	std::string rows;
	for (int32 i = 0; i < MAX_INVENTORY; ++i) {
		const item& it = sd->inventory.u.items_inventory[i];
		if (it.nameid != box_item() || it.amount <= 0 || it.unique_id == 0)
			continue;
		const s_box* box = load(it.unique_id);
		rows += (rows.empty() ? "[" : ",[") + std::to_string(i + 2) + ",\"" + u64(it.unique_id) + "\",\"" + json_esc(box ? box->name : "") + "\","
			+ std::to_string(box ? used(*box) : 0) + "]";
	}
	return "ok|[" + rows + "]";
}

std::string open_box(map_session_data* sd, std::istringstream& in) {
	int32 cidx = -1;
	in >> cidx;
	const int32 idx = cidx - 2;
	if (in.fail() || idx < 0 || idx >= MAX_INVENTORY)
		return "err|Pedido inválido.";
	item& it = sd->inventory.u.items_inventory[idx];
	if (it.nameid != box_item() || it.amount <= 0)
		return "err|Este item não é uma caixa.";
	if (it.unique_id == 0)  // criada sem passar pelo pc_additem (kit do char-server): ganha a identidade agora
		it.unique_id = pc_generate_unique_id(sd);
	s_box* box = load(it.unique_id);
	if (box == nullptr)
		return "err|Não consegui ler esta caixa.";
	return box_json(sd, it.unique_id, *box, "");
}

std::string store(map_session_data* sd, std::istringstream& in) {
	std::string uid_text, list_text, err;
	in >> uid_text >> list_text;
	uint64 uid = 0;
	std::vector<std::pair<int32, int32>> want;
	if (in.fail() || !parse_pairs(list_text, want))
		return "err|Pedido inválido.";
	s_box* box = held(sd, uid_text, uid, err);
	if (box == nullptr)
		return err;
	const int32 room = cap();
	if (static_cast<int32>(box->slots.size()) < room)
		box->slots.resize(static_cast<size_t>(room));
	int32 moved = 0;
	std::set<std::string> refused;
	std::string payload;
	for (const auto& [cidx, qty] : want) {
		const int32 idx = cidx - 2;
		if (idx < 0 || idx >= MAX_INVENTORY)
			continue;
		item& it = sd->inventory.u.items_inventory[idx];
		const item_data* data = sd->inventory_data[idx];
		if (it.nameid == 0 || it.amount <= 0 || data == nullptr)
			continue;
		if (it.nameid == box_item()) { refused.insert("uma caixa não cabe dentro de outra"); continue; }
		if (it.equip != 0 || it.equipSwitch != 0) { refused.insert("desequipe antes"); continue; }
		if (it.expire_time != 0) { refused.insert("item alugado não entra"); continue; }
		if (it.bound > BOUND_ACCOUNT) { refused.insert("item vinculado ao personagem não entra"); continue; }
		const int32 n = std::min<int32>(qty, it.amount);
		if (!itemdb_isstackable2(data) && it.unique_id == 0)
			item_uid(sd, idx);  // equipamento sem id (kit inicial): ganha um antes de sair, para os afixos acharem
		item copy = it;
		copy.id = 0;
		copy.amount = static_cast<int16>(n);
		copy.equip = 0;
		copy.equipSwitch = 0;
		copy.favorite = 0;
		int32 target = -1;
		if (itemdb_isstackable2(data))
			for (int32 s = 0; s < static_cast<int32>(box->slots.size()) && target < 0; ++s)
				if (same_stack(box->slots[s], copy) && box->slots[s].amount + n <= MAX_AMOUNT)
					target = s;
		for (int32 s = 0; s < room && target < 0; ++s)
			if (box->slots[s].nameid == 0)
				target = s;
		if (target < 0) { refused.insert("a caixa está cheia"); break; }
		if (pc_delitem(sd, idx, n, 0, 0, LOG_TYPE_STORAGE) != 0) { refused.insert("a mochila recusou"); continue; }
		if (box->slots[target].nameid != 0)
			box->slots[target].amount = static_cast<int16>(box->slots[target].amount + n);
		else
			box->slots[target] = copy;
		payload += (payload.empty() ? "[" : ",[") + std::to_string(copy.nameid) + "," + std::to_string(n) + ",\"" + u64(copy.unique_id) + "\"]";
		++moved;
	}
	std::string text = moved > 0 ? "Guardou " + std::to_string(moved) + (moved > 1 ? " itens." : " item.") : "Nada foi guardado.";
	for (const std::string& r : refused)
		text += " Recusado: " + r + ".";
	if (moved > 0)
		persist(sd, uid, *box, "caixa.store", "{\"box\":\"" + u64(uid) + "\",\"items\":[" + payload + "]}");
	return box_json(sd, uid, *box, text);
}

/// Retira os espaços pedidos (qtd 0 = tudo do espaço); o que não couber fica na caixa.
std::string take(map_session_data* sd, uint64 uid, s_box& box, const std::vector<std::pair<int32, int32>>& want) {
	int32 moved = 0, left = 0;
	std::string payload;
	for (const auto& [slot, qty] : want) {
		if (slot < 0 || slot >= static_cast<int32>(box.slots.size()) || box.slots[slot].nameid == 0)
			continue;
		item& it = box.slots[slot];
		int32 n = qty > 0 ? std::min<int32>(qty, it.amount) : it.amount;
		item copy = it;
		e_additem_result r;
		{
			origin_scope from(MODULE, 0);
			r = pc_additem(sd, &copy, n, LOG_TYPE_STORAGE);
			if (r == ADDITEM_OVERWEIGHT && itemdb_isstackable(it.nameid)) {  // pilha: leva o que o peso deixa
				const int32 w = itemdb_weight(it.nameid);
				const int32 fits = w > 0 ? static_cast<int32>((sd->max_weight - sd->weight) / w) : n;
				if (fits > 0 && fits < n) {
					n = fits;
					copy = it;
					r = pc_additem(sd, &copy, n, LOG_TYPE_STORAGE);
				}
			}
		}
		if (r != ADDITEM_SUCCESS) {
			++left;
			continue;
		}
		payload += (payload.empty() ? "[" : ",[") + std::to_string(it.nameid) + "," + std::to_string(n) + ",\"" + u64(it.unique_id) + "\"]";
		it.amount = static_cast<int16>(it.amount - n);
		if (it.amount <= 0)
			it = {};
		else
			++left;
		++moved;
	}
	while (!box.slots.empty() && box.slots.back().nameid == 0 && static_cast<int32>(box.slots.size()) > cap())
		box.slots.pop_back();
	std::string text = moved > 0 ? "Retirou " + std::to_string(moved) + (moved > 1 ? " itens." : " item.") : "Nada foi retirado.";
	if (left > 0)
		text += " " + std::to_string(left) + (left > 1 ? " itens ficaram" : " item ficou") + " na caixa: falta espaço ou peso na mochila.";
	if (moved > 0)
		persist(sd, uid, box, "caixa.take", "{\"box\":\"" + u64(uid) + "\",\"items\":[" + payload + "]}");
	return box_json(sd, uid, box, text);
}

std::string withdraw(map_session_data* sd, std::istringstream& in, bool all) {
	std::string uid_text, list_text, err;
	in >> uid_text;
	if (!all)
		in >> list_text;
	uint64 uid = 0;
	std::vector<std::pair<int32, int32>> want;
	if (in.fail() || (!all && !parse_pairs(list_text, want)))
		return "err|Pedido inválido.";
	s_box* box = held(sd, uid_text, uid, err);
	if (box == nullptr)
		return err;
	if (all)
		for (int32 s = 0; s < static_cast<int32>(box->slots.size()); ++s)
			if (box->slots[s].nameid != 0)
				want.emplace_back(s, 0);
	if (want.empty())
		return box_json(sd, uid, *box, "A caixa está vazia.");
	return take(sd, uid, *box, want);
}

/// Texto em hexadecimal (UTF-8, como a janela manda) para bytes; "" se inválido.
std::string unhex(const std::string& hex) {
	if (hex.size() % 2 != 0 || hex.find_first_not_of("0123456789abcdefABCDEF") != std::string::npos)
		return "";
	std::string out;
	for (size_t i = 0; i < hex.size(); i += 2)
		out += static_cast<char>(std::strtol(hex.substr(i, 2).c_str(), nullptr, 16));
	return out;
}
size_t utf8_chars(const std::string& s) {
	size_t n = 0;
	for (const char c : s)
		n += (static_cast<unsigned char>(c) & 0xC0) != 0x80 ? 1 : 0;
	return n;
}

std::string set_name(map_session_data* sd, std::istringstream& in) {
	std::string uid_text, hex, err;
	in >> uid_text >> hex;
	if (in.fail())
		return "err|Pedido inválido.";
	std::string name = hex == "-" ? "" : unhex(hex);
	if (hex != "-" && name.empty())
		return "err|Pedido inválido.";
	name.erase(std::remove_if(name.begin(), name.end(), [](char c) { return static_cast<unsigned char>(c) < 0x20; }), name.end());
	while (!name.empty() && name.back() == ' ')
		name.pop_back();
	while (!name.empty() && name.front() == ' ')
		name.erase(name.begin());
	if (utf8_chars(name) > NAME_CHARS)
		return "err|O nome tem no máximo " + std::to_string(NAME_CHARS) + " letras.";
	uint64 uid = 0;
	s_box* box = held(sd, uid_text, uid, err);
	if (box == nullptr)
		return err;
	box->name = name;
	persist(sd, uid, *box, "caixa.rename", "{\"box\":\"" + u64(uid) + "\"}");
	return box_json(sd, uid, *box, name.empty() ? "Nome apagado." : "Nome salvo.");
}

// ------------------------------------------------------------------ caixas perdidas

bool in_list(const item* items, int32 count, uint64 uid) {
	for (int32 i = 0; i < count; ++i)
		if (items[i].nameid != 0 && items[i].unique_id == uid)
			return true;
	return false;
}

/// A caixa está em algum lugar? Primeiro quem está no jogo (a memória vale mais que o banco), depois
/// toda tabela de itens com unique_id (mochila, carrinho, Kafra e páginas, clã, correio).
bool box_exists(uint64 uid) {
	bool found = false;
	s_mapiterator* iter = mapit_getallusers();
	for (map_session_data* pl = (map_session_data*)mapit_first(iter); mapit_exists(iter) && !found; pl = (map_session_data*)mapit_next(iter))
		found = in_list(pl->inventory.u.items_inventory, MAX_INVENTORY, uid) || in_list(pl->cart.u.items_cart, MAX_CART, uid)
			|| in_list(pl->storage.u.items_storage, MAX_STORAGE, uid) || in_list(pl->premiumStorage.u.items_storage, MAX_STORAGE, uid);
	mapit_free(iter);
	if (found)
		return true;
	if (SQL_ERROR == Sql_QueryStr(mmysql_handle, "SELECT `TABLE_NAME` FROM information_schema.`COLUMNS` WHERE `TABLE_SCHEMA` = DATABASE()"
			" AND `COLUMN_NAME` = 'unique_id' AND (`TABLE_NAME` IN ('inventory', 'cart_inventory', 'mail_attachments', 'auction') OR `TABLE_NAME` LIKE '%storage%')")) {
		Sql_ShowDebug(mmysql_handle);
		return true;  // na dúvida, não está perdida
	}
	std::vector<std::string> tables;
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		char* d = nullptr;
		Sql_GetData(mmysql_handle, 0, &d, nullptr);
		if (d)
			tables.emplace_back(d);
	}
	Sql_FreeResult(mmysql_handle);
	for (const std::string& t : tables) {
		if (SQL_ERROR == Sql_Query(mmysql_handle, "SELECT 1 FROM `%s` WHERE `unique_id` = %llu LIMIT 1", t.c_str(), static_cast<unsigned long long>(uid))) {
			Sql_ShowDebug(mmysql_handle);
			return true;
		}
		found = Sql_NumRows(mmysql_handle) > 0;
		Sql_FreeResult(mmysql_handle);
		if (found)
			return true;
	}
	return false;
}

/// Caixas da conta com itens cuja caixa não existe mais.
std::vector<uint64> lost_boxes(map_session_data* sd) {
	std::vector<uint64> candidates, lost;
	if (SQL_ERROR == Sql_Query(mmysql_handle, "SELECT `uid` FROM `midgard_box` WHERE `account_id` = %u AND `items` <> ''", sd->status.account_id)) {
		Sql_ShowDebug(mmysql_handle);
		return lost;
	}
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		char* d = nullptr;
		Sql_GetData(mmysql_handle, 0, &d, nullptr);
		if (d)
			candidates.push_back(std::strtoull(d, nullptr, 10));
	}
	Sql_FreeResult(mmysql_handle);
	for (const uint64 uid : candidates) {
		const s_box* box = load(uid);
		if (box != nullptr && used(*box) > 0 && !box_exists(uid))
			lost.push_back(uid);
	}
	return lost;
}

std::string lost(map_session_data* sd) {
	std::string rows;
	for (const uint64 uid : lost_boxes(sd)) {
		const s_box& box = g_boxes[uid];
		rows += (rows.empty() ? "[\"" : ",[\"") + u64(uid) + "\",\"" + json_esc(box.name) + "\"," + std::to_string(used(box)) + "]";
	}
	return "ok|[" + rows + "]";
}

std::string recover(map_session_data* sd, std::istringstream& in) {
	std::string uid_text;
	in >> uid_text;
	const uint64 old_uid = parse_u64(uid_text);
	const std::vector<uint64> gone = lost_boxes(sd);
	if (old_uid == 0 || std::find(gone.begin(), gone.end(), old_uid) == gone.end())
		return "err|Esta caixa não está perdida.";
	if (pc_inventoryblank(sd) < 1)
		return "err|A mochila precisa de um espaço livre para a caixa nova.";
	item fresh{};
	fresh.nameid = box_item();
	fresh.identify = 1;
	fresh.unique_id = pc_generate_unique_id(sd);  // o pc_additem mantém o id dado: a caixa nova não se junta a nenhuma
	{
		origin_scope from(MODULE, 0);
		if (pc_additem(sd, &fresh, 1, LOG_TYPE_OTHER) != ADDITEM_SUCCESS)
			return "err|A mochila recusou a caixa nova. Nada foi feito.";
	}
	const uint64 uid = fresh.unique_id;
	s_box box = g_boxes[old_uid];
	g_boxes.erase(old_uid);
	box.account_id = sd->status.account_id;
	s_box& placed = g_boxes[uid] = std::move(box);
	s_event e;
	e.operation_id = new_operation_id(MODULE, sd->status.char_id);
	e.event_type = "caixa.recover";
	e.source = MODULE;
	fill_actor(e, sd);
	e.payload = "{\"from\":\"" + u64(old_uid) + "\",\"to\":\"" + u64(uid) + "\"}";
	e.after_sql = "UPDATE `midgard_box` SET `uid` = " + u64(uid) + ", `char_id` = " + std::to_string(sd->status.char_id) + ", `updated_at` = UTC_TIMESTAMP() WHERE `uid` = " + u64(old_uid);
	value_save(sd, std::move(e));
	return box_json(sd, uid, placed, "Caixa recuperada com " + std::to_string(used(placed)) + (used(placed) > 1 ? " itens." : " item."));
}

/// cfg -> ok|{"item","cap","preco","gm"} ; cfg preco <zeny> (só GM 99, #190): grava com histórico e vale na hora
/// para o NPC vendedor (que lê a config a cada clique).
std::string config(map_session_data* sd, std::istringstream& in) {
	std::string what;
	if (in >> what) {
		if (pc_get_group_level(sd) < GM_LEVEL)
			return "err|Só GM pode mudar o preço da caixa.";
		long long price = -1;
		if (what != "preco" || !(in >> price) || price < 1 || price > MAX_ZENY)
			return "err|Preço inválido (1 a " + std::to_string(MAX_ZENY) + " z).";
		if (!set_config_int(MODULE, "preco", price, sd->status.name))
			return "err|Não consegui gravar o preço.";
	}
	return "ok|{\"item\":" + std::to_string(box_item()) + ",\"cap\":" + std::to_string(cap()) + ",\"preco\":" + std::to_string(config_int(MODULE, "preco", 10000))
		+ ",\"gm\":" + (pc_get_group_level(sd) >= GM_LEVEL ? "1" : "0") + "}";
}

}  // namespace

void caixa_final() {
	g_boxes.clear();
}

void caixa_use(map_session_data* sd) {
	if (sd == nullptr || sd->itemindex < 0 || sd->itemindex >= MAX_INVENTORY)
		return;
	item& it = sd->inventory.u.items_inventory[sd->itemindex];
	if (it.nameid != box_item() || it.amount <= 0)
		return;
	if (!active()) {
		clif_displaymessage(sd->fd, "As caixas estão desligadas.");
		return;
	}
	if (it.unique_id == 0)
		it.unique_id = pc_generate_unique_id(sd);
	clif_displaymessage(sd->fd, ("@@event caixa abrir " + std::to_string(sd->itemindex + 2)).c_str());
}

int32 caixa_ui(const int32 fd, map_session_data* sd, const char* message) {
	if (sd == nullptr || message == nullptr)
		return -1;
	std::istringstream in(message);
	std::string req, verb, out;
	in >> req >> verb;
	if (in.fail() || req.size() > 15 || req.find_first_not_of("0123456789") != std::string::npos)
		return -1;
	if (!active())
		out = "err|As caixas estão desligadas. Ligue com @midgard enable caixa.";
	else if (!sd->vars_ok || population_engine_is_population_pc(sd->id))
		out = "err|Personagem ainda carregando.";
	else if (verb == "cfg")
		out = config(sd, in);
	else if (verb == "lista")
		out = list(sd);
	else if (verb == "abrir")
		out = open_box(sd, in);
	else if (verb == "perdidas")
		out = lost(sd);
	else if (const char* why = busy(sd); why != nullptr && (verb == "guardar" || verb == "retirar" || verb == "tudo" || verb == "recuperar"))
		out = std::string("err|") + why;
	else if (verb == "guardar")
		out = store(sd, in);
	else if (verb == "retirar")
		out = withdraw(sd, in, false);
	else if (verb == "tudo")
		out = withdraw(sd, in, true);
	else if (verb == "nome")
		out = set_name(sd, in);
	else if (verb == "recuperar")
		out = recover(sd, in);
	else
		out = "err|Pedido desconhecido.";
	ui_reply(fd, req.c_str(), out);
	return 0;
}

}  // namespace midgard
