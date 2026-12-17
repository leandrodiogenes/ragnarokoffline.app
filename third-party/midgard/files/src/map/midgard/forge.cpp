// Midgard -- Forja: refino (DEC-13), grade (DEC-14), bônus de grade do equipamento comum (DEC-15) e encantamento (DEC-17). Ver forge.hpp.

#include "forge.hpp"
#include "grupo.hpp"  // conta principal (contas ligadas, #797)

#include <algorithm>
#include <iterator>
#include <cstdlib>
#include <map>
#include <set>
#include <sstream>
#include <string>
#include <unordered_map>
#include <vector>

#include <common/random.hpp>
#include <common/showmsg.hpp>
#include <common/sql.hpp>
#include <common/utilities.hpp>

#include "../achievement.hpp"
#include "../autocaca/autoitens.hpp"
#include "../clif.hpp"
#include "../inventario/lote.hpp"
#include "../itemdb.hpp"
#include "../log.hpp"
#include "../map.hpp"
#include "../mob.hpp"
#include "../pc.hpp"
#include "../population_engine.hpp"
#include "../script.hpp"
#include "../status.hpp"
#include "../storage.hpp"
#include "cards.hpp"
#include "compendium.hpp"
#include "bestiary.hpp"
#include "midgard.hpp"
#include "observatory.hpp"

namespace midgard {

namespace {

constexpr const char* MODULE = "refine";
constexpr int32 ADMIN = 99;
constexpr uint32 NEAR_LEVEL = 15;  ///< mapa "perto do meu nível": mesmo valor no ForjaWindow.js

struct s_curve {
	int32 base, inc, dust;
};
constexpr s_curve CURVE[MAX_REFINE + 1] = {
	{ 0, 0, 0 },
	{ 100, 0, 0 }, { 100, 0, 0 }, { 100, 0, 0 }, { 100, 0, 0 },    // +1 a +4
	{ 80, 10, 5 }, { 70, 10, 5 }, { 60, 10, 5 },                   // +5 a +7
	{ 40, 10, 10 }, { 30, 10, 10 }, { 20, 10, 10 },                // +8 a +10
	{ 20, 8, 30 }, { 15, 8, 30 }, { 15, 7, 30 },                   // +11 a +13
	{ 10, 6, 60 }, { 10, 5, 60 },                                  // +14 e +15
	{ 8, 5, 100 }, { 6, 4, 100 }, { 5, 4, 100 },                   // +16 a +18
	{ 3, 3, 150 }, { 2, 2, 150 },                                  // +19 e +20
};

/// Grade alvo: refino mínimo, chance base, soma por falha, joias, dust e zeny por tentativa.
struct s_grade {
	int32 min, base, inc, jewels, dust, zeny;
};
constexpr s_grade GRADES[MAX_ENCHANTGRADE + 1] = { {}, { 9, 60, 10, 1, 100, 500000 }, { 10, 40, 8, 1, 200, 1000000 }, { 11, 20, 5, 1, 400, 2000000 }, { 11, 10, 5, 2, 800, 4000000 } };

/// Percentual aplicado à chance: 1–30, 31–60, 61–99, 100–150, 151–199, 200+ e shadow.
constexpr int32 TIERS[8] = { 0, 150, 130, 115, 100, 85, 70, 80 };

/// Bônus de grade do equipamento comum (DEC-15): dois valores por tipo de peça, total em cada grade (D, C, B, A).
enum e_kind : int32 { KIND_NONE, KIND_WEAPON, KIND_MAGIC, KIND_ARMOR, KIND_SHIELD, KIND_GARMENT, KIND_SHOES, KIND_HEAD, KIND_MAX };
struct s_bonus {
	int32 value[MAX_ENCHANTGRADE], high;  ///< high 0 = tipo sem este valor
};
constexpr s_bonus BONUS[KIND_MAX][2] = { {},
	{ { { 2, 4, 7, 10 }, 100 }, { { 5, 10, 15, 20 }, 1000 } },     // ATK %, HIT
	{ { { 2, 4, 7, 10 }, 100 }, { { 1, 2, 3, 5 }, 100 } },         // MATK %, conjuração variável -%
	{ { { 2, 4, 6, 8 }, 100 }, { { 10, 20, 35, 50 }, 1000 } },     // HP %, DEF
	{ { { 1, 2, 3, 5 }, 50 }, {} },                                // dano físico e mágico recebido -%
	{ { { 1, 2, 3, 5 }, 50 }, { { 3, 6, 9, 15 }, 1000 } },         // dano de todos os elementos recebido -%, FLEE
	{ { { 1, 2, 3, 5 }, 100 }, {} },                               // HP e SP %
	{ { { 1, 2, 3, 4 }, 100 }, {} },                               // todos os atributos
};

/// Tipo da peça; KIND_NONE = acessório, shadow, visual ou sem refino.
int32 piece_of(const item_data& id) {
	if (id.flag.no_refine || (id.equip & EQP_COSTUME))
		return KIND_NONE;
	if (id.type == IT_WEAPON)  // várias armas físicas têm um pouco de MATK: só conta como mágica se ele não for menor que o ATK
		return id.subtype == W_STAFF || id.subtype == W_2HSTAFF || (id.matk > 0 && id.matk >= id.atk) ? KIND_MAGIC : KIND_WEAPON;
	if (id.type != IT_ARMOR)
		return KIND_NONE;
	return id.equip & EQP_ARMOR ? KIND_ARMOR : id.equip & EQP_HAND_L ? KIND_SHIELD : id.equip & EQP_GARMENT ? KIND_GARMENT
		: id.equip & EQP_SHOES ? KIND_SHOES : id.equip & EQP_HEAD_TOP ? KIND_HEAD : KIND_NONE;
}

/// Tipo de peça que ganha o bônus da Forja: quem tem grade nativa fica com os bônus dele.
int32 kind_of(const item_data& id) {
	return id.flag.gradable ? KIND_NONE : piece_of(id);
}

/// Encantamentos (DEC-17): itens do próprio jogo, do nível 1 ao 4. Mesma ordem do ENCHANTS em ForjaConta.js.
constexpr int32 MAX_ENCHANT = 4, ENCHANT_SPOTS = 2;
constexpr int32 STATS = 1 << KIND_GARMENT | 1 << KIND_SHOES | 1 << KIND_HEAD, BODY = 1 << KIND_ARMOR | 1 << KIND_SHIELD;
constexpr struct { int32 kinds; t_itemid id[MAX_ENCHANT]; } ENCHANTS[] = {
	{ 1 << KIND_WEAPON, { 4766, 4767, 4894, 4895 } },  // dano físico
	{ 1 << KIND_WEAPON, { 4832, 4833, 4834, 4835 } },  // dano à distância
	{ 1 << KIND_WEAPON, { 4863, 4864, 4865, 4866 } },  // dano crítico
	{ 1 << KIND_WEAPON, { 4869, 4872, 4873, 4881 } },  // velocidade de ataque
	{ 1 << KIND_MAGIC, { 4896, 4897, 4898, 4899 } },   // MATK %
	{ 1 << KIND_MAGIC, { 4815, 4814, 4813, 4812 } },   // MATK e conjuração variável
	{ BODY, { 4862, 4867, 4868, 4900 } },              // HP %
	{ BODY, { 4792, 4793, 4794, 4893 } },              // DEF
	{ BODY, { 4787, 4788, 4789, 4790 } },              // MDEF
	{ STATS, { 4701, 4702, 4703, 4705 } },             // STR
	{ STATS, { 4731, 4732, 4733, 4735 } },             // AGI
	{ STATS, { 4741, 4742, 4743, 4745 } },             // VIT
	{ STATS, { 4711, 4712, 4713, 4715 } },             // INT
	{ STATS, { 4721, 4722, 4723, 4725 } },             // DEX
	{ STATS, { 4751, 4752, 4753, 4755 } },             // LUK
};
constexpr int32 LINES = static_cast<int32>(std::size(ENCHANTS));
/// Nível alvo: chance base, soma por falha, dust e zeny por tentativa.
constexpr struct { int32 base, inc, dust, zeny; } ENCHANT_COST[MAX_ENCHANT + 1] = { {}, { 100, 0, 50, 250000 }, { 60, 10, 100, 500000 }, { 40, 8, 200, 1000000 }, { 20, 5, 400, 2000000 } };

int32 tier_of(const item_data& id) {
	return id.type == IT_SHADOWGEAR ? 7 : id.elv >= 200 ? 6 : id.elv >= 151 ? 5 : id.elv >= 100 ? 4 : id.elv >= 61 ? 3 : id.elv >= 31 ? 2 : 1;
}

/// Falhas no nível alvo. Vale sobre o SQL, que só recebe a mudança depois de o personagem ser salvo.
struct s_count {
	int32 target = 0, failures = 0;
};
using t_counts = std::map<uint64, s_count>;
t_counts g_refine, g_grade, g_enchant[LINES];
std::string mode_of(const t_counts& counts) {
	for (int32 l = 0; l < LINES; ++l)
		if (&counts == &g_enchant[l])
			return "enchant" + std::to_string(l);
	return &counts == &g_grade ? "grade" : "refine";
}

struct s_step {
	int32 target = 0, chance = 0, inc = 0, failures = 0, dust = 0, tier = 0, ores = 1;
	t_itemid ore = 0;
	uint32 zeny = 0;
};

/// Chave de configuração editável: padrão e limites. false = não existe.
bool known_key(const std::string& key, int64& fallback, int64& low, int64& high) {
	const size_t cut = key.rfind('_');
	const std::string name = key.substr(0, cut == std::string::npos ? 0 : cut);
	const int32 n = cut == std::string::npos ? 0 : std::atoi(key.c_str() + cut + 1);
	if (key != name + "_" + std::to_string(n))
		return false;
	if (name == "base" || name == "inc" || name == "dust" || name == "ore") {
		if (n < 1 || n > MAX_REFINE)
			return false;
		low = name == "ore" ? 1 : 0;
		high = name == "dust" ? 100000 : name == "ore" ? 1000 : 100;
		fallback = name == "base" ? CURVE[n].base : name == "inc" ? CURVE[n].inc : name == "dust" ? CURVE[n].dust : 1;
		return true;
	}
	if (name.size() > 1 && name[0] == 'g') {
		if (n < 1 || n > MAX_ENCHANTGRADE)
			return false;
		if (name.size() == 4 && name[1] == 'k' && name[2] > '0' && name[2] < '0' + KIND_MAX && (name[3] == 'a' || name[3] == 'b')) {
			const s_bonus& b = BONUS[name[2] - '0'][name[3] - 'a'];
			fallback = b.value[n - 1];
			low = 0;
			high = b.high;
			return b.high > 0;
		}
		const s_grade& g = GRADES[n];
		const struct { const char* name; int64 fallback, low, high; } fields[] = { { "gmin", g.min, 0, MAX_REFINE }, { "gbase", g.base, 0, 100 }, { "ginc", g.inc, 0, 100 },
			{ "gjewel", g.jewels, 0, 1000 }, { "gdust", g.dust, 0, 1000000 }, { "gzeny", g.zeny, 0, 999999999 } };
		for (const auto& f : fields)
			if (name == f.name) {
				fallback = f.fallback;
				low = f.low;
				high = f.high;
				return true;
			}
		return false;
	}
	if (name == "ebase" || name == "einc" || name == "edust" || name == "ezeny") {
		if (n < 1 || n > MAX_ENCHANT)
			return false;
		const auto& c = ENCHANT_COST[n];
		low = 0;
		high = name == "ebase" || name == "einc" ? 100 : name == "edust" ? 1000000 : 999999999;
		fallback = name == "ebase" ? c.base : name == "einc" ? c.inc : name == "edust" ? c.dust : c.zeny;
		return true;
	}
	// Encantamento oficial pago com dust: escolher o 1º, 2º e 3º, sortear, subir (por nível) e remover.
	const struct { const char* key; int64 fallback; } official_keys[] = { { "opick_1", 500 }, { "opick_2", 500 }, { "opick_3", 1000 }, { "opickz_1", 5000000 }, { "opickz_2", 5000000 },
		{ "opickz_3", 10000000 }, { "oroll_1", 200 }, { "orollz_1", 2000000 }, { "oup_1", 100 }, { "oremove_1", 1000000 } };
	for (const auto& k : official_keys)
		if (key == k.key) {
			low = 0;
			high = k.fallback > 1000 ? 999999999 : 1000000;
			fallback = k.fallback;
			return true;
		}
	if (key == "eremove_1") {
		low = 0;
		high = 999999999;
		fallback = 100000;
		return true;
	}
	if (n < 1 || n > 7 || (name != "tier" && name != "tzeny" && name != "tdust" && name != "tore"))
		return false;
	low = name == "tier" || name == "tore" ? 1 : 0;
	high = name == "tore" ? 1000 : name == "tier" ? 1000 : 10000;
	fallback = name == "tier" ? TIERS[n] : name == "tore" ? 1 : 100;
	return true;
}
int32 cfg(const char* name, int32 n) {
	int64 fallback = 0, low = 0, high = 0;
	const std::string key = std::string(name) + "_" + std::to_string(n);
	return known_key(key, fallback, low, high) ? static_cast<int32>(std::clamp(config_int(MODULE, key.c_str(), fallback), low, high)) : 0;
}
int32 bonus(int32 kind, int32 part, int32 grade) {
	const char name[] = { 'g', 'k', static_cast<char>('0' + kind), static_cast<char>('a' + part), 0 };
	return cfg(name, grade);
}
/// [[a,b] de D a A]. O texto é montado no client (ForjaConta.js).
std::string bonus_json(int32 kind) {
	std::string out;
	for (int32 g = 1; g <= MAX_ENCHANTGRADE; ++g)
		out += (g > 1 ? ",[" : "[") + std::to_string(bonus(kind, 0, g)) + "," + std::to_string(bonus(kind, 1, g)) + "]";
	return "[" + out + "]";
}
int64 dust_reg() {
	return reference_uid(add_str("#MG_DUST"), 0);
}

/// Lê do SQL os contadores que ainda não estão na memória.
bool load_counts(t_counts& counts, const std::vector<uint64>& uids) {
	std::string in;
	for (const uint64 uid : uids)
		if (uid != 0 && !counts.count(uid))
			in += (in.empty() ? "" : ",") + std::to_string(uid);
	if (in.empty())
		return true;
	if (SQL_ERROR == Sql_QueryStr(mmysql_handle, ("SELECT `unique_id`, `target`, `failures` FROM `midgard_enhancement` WHERE `mode` = '" + mode_of(counts) + "' AND `unique_id` IN (" + in + ")").c_str())) {
		Sql_ShowDebug(mmysql_handle);
		return false;
	}
	std::map<uint64, s_count> found;
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		char* d[3] = {};
		for (size_t i = 0; i < 3; ++i)
			Sql_GetData(mmysql_handle, i, &d[i], nullptr);
		found[std::strtoull(d[0] ? d[0] : "0", nullptr, 10)] = { d[1] ? std::atoi(d[1]) : 0, d[2] ? std::atoi(d[2]) : 0 };
	}
	Sql_FreeResult(mmysql_handle);
	for (const uint64 uid : uids)
		if (uid != 0 && !counts.count(uid))
			counts[uid] = found.count(uid) ? found[uid] : s_count{};
	return true;
}

/// SQL que grava o contador do item, para rodar depois de o personagem ser salvo.
std::string count_sql(t_counts& counts, uint64 uid) {
	const s_count& n = counts[uid];
	const std::string mode = mode_of(counts), id = std::to_string(uid);
	return n.failures == 0 ? "DELETE FROM `midgard_enhancement` WHERE `mode` = '" + mode + "' AND `unique_id` = " + id
		: "INSERT INTO `midgard_enhancement` (`unique_id`, `mode`, `target`, `failures`, `updated_at`) VALUES (" + id + ", '" + mode + "', " + std::to_string(n.target) + ", "
			+ std::to_string(n.failures) + ", UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE `target` = VALUES(`target`), `failures` = VALUES(`failures`), `updated_at` = VALUES(`updated_at`)";
}

/// Observatório: tentativa, sucesso e dust.
void count_attempt(const map_session_data* sd, const char* kind, const s_step& s, bool hit) {
	obs_workshop(*sd, "workshop", kind, std::to_string(s.target), 1, hit ? 1 : 0);
	if (s.dust > 0)
		obs_workshop(*sd, "dust", kind, "", 1, -s.dust);
}

// ------------------------------------------------------------------ materiais: mochila e as páginas da Kafra (#765)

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

/// De onde sai o material: 0 só a mochila (pedido sem o campo), 1 a mochila e depois a Kafra, 2 a Kafra e depois a mochila.
constexpr int32 SRC_BAG = 0, SRC_BAG_FIRST = 1, SRC_KAFRA_FIRST = 2;
int32 read_source(std::istringstream& in) {
	int32 src = SRC_BAG;
	if (!(in >> src))
		in.clear();
	return src == SRC_BAG_FIRST || src == SRC_KAFRA_FIRST ? src : SRC_BAG;
}

/// Quanto há de cada material: na mochila e por página da Kafra (1 = depósito principal).
struct s_stock {
	int64 bag = 0;
	std::map<int32, int64> pages;
	int64 kafra() const {
		int64 n = 0;
		for (const auto& [page, amount] : pages)
			n += amount;
		return n;
	}
};
using t_stock = std::map<t_itemid, s_stock>;
using t_taken = std::vector<std::pair<int32, int64>>;  ///< [página (0 = mochila), quantidade]

/// Página que está na memória do map-server: a principal sempre; a extra, se é ela que foi carregada por último.
s_storage* page_memory(map_session_data* sd, int32 page) {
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
std::string id_list(const t_stock& stock) {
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
int64 take_page(map_session_data* sd, int32 page, t_itemid id, int64 rest, e_log_pick_type type) {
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
		ShowWarning("Midgard: Forja tirou %lld de %lld do item %u (CID %u); o resto mudou de lugar.\n", static_cast<long long>(n - rest), static_cast<long long>(n), id, sd->status.char_id);
	return rest <= 0;
}
std::string taken_json(const t_taken& from) {
	std::string out;
	for (const auto& [page, n] : from)
		out += (out.empty() ? "[" : ",[") + std::to_string(page) + "," + std::to_string(n) + "]";
	return "[" + out + "]";
}

/// A próxima etapa do item. false = a Forja não refina este item.
bool next_step(item& it, const item_data* id, s_step& s) {
	if (it.nameid == 0 || it.amount != 1 || id == nullptr || it.unique_id == 0 || it.identify == 0 || it.attribute != 0 || it.expire_time != 0
		|| it.equipSwitch != 0 || (id->equip & EQP_COSTUME) || it.refine < 0 || it.refine >= MAX_REFINE)
		return false;
	const std::shared_ptr<s_refine_level_info> info = refine_db.findLevelInfo(*id, it);
	const std::shared_ptr<s_refine_cost> cost = info != nullptr ? rathena::util::umap_find(info->costs, static_cast<uint16>(REFINE_COST_NORMAL)) : nullptr;
	if (cost == nullptr || cost->nameid == 0)
		return false;
	s.target = it.refine + 1;
	s.ore = cost->nameid;
	s.tier = tier_of(*id);
	s.zeny = static_cast<uint32>(std::min<int64>(MAX_ZENY, static_cast<int64>(cost->zeny) * cfg("tzeny", s.tier) / 100));
	s.ores = cfg("ore", s.target) * cfg("tore", s.tier);
	s.dust = (cfg("dust", s.target) * cfg("tdust", s.tier) + 99) / 100;
	const int32 pct = cfg("tier", s.tier), base = cfg("base", s.target);
	s.inc = cfg("inc", s.target) * pct / 10;
	const auto n = g_refine.find(it.unique_id);
	s.failures = n != g_refine.end() && n->second.target == s.target ? n->second.failures : 0;
	s.chance = base >= 100 ? 1000 : static_cast<int32>(std::min<int64>(1000, base * pct / 10 + static_cast<int64>(s.failures) * s.inc));
	return true;
}

/// A próxima grade: item que o jogo já aceita (Gradable) ou equipamento comum refinável (kind_of), que usa a joia
/// da arma nv 5 ou armadura nv 2 e a chance da faixa dele. Refino baixo não impede de listar.
bool next_grade(item& it, const item_data* id, s_step& s, int32& min_refine) {
	if (it.nameid == 0 || it.amount != 1 || id == nullptr || it.unique_id == 0 || it.identify == 0 || it.attribute != 0 || it.expire_time != 0 || it.equipSwitch != 0
		|| it.enchantgrade >= MAX_ENCHANTGRADE)
		return false;
	const int32 kind = kind_of(*id);
	if (!id->flag.gradable && kind == KIND_NONE)
		return false;
	const std::shared_ptr<s_enchantgrade> db = enchantgrade_db.find(id->type);
	if (db == nullptr)
		return false;
	const auto level = db->levels.find(static_cast<uint16>(kind != KIND_NONE ? (id->type == IT_WEAPON ? 5 : 2) : id->type == IT_WEAPON ? id->weapon_level : id->armor_level));
	if (level == db->levels.end())
		return false;
	const auto now = level->second.find(static_cast<e_enchantgrade>(it.enchantgrade));
	if (now == level->second.end() || now->second->options.empty())
		return false;
	s.target = it.enchantgrade + 1;
	s.tier = it.enchantgrade;
	s.ore = now->second->options.begin()->second->item;
	s.ores = cfg("gjewel", s.target);
	s.dust = cfg("gdust", s.target);
	s.zeny = cfg("gzeny", s.target);
	const int32 pct = kind != KIND_NONE ? cfg("tier", tier_of(*id)) : 100, base = cfg("gbase", s.target);
	s.inc = cfg("ginc", s.target) * pct / 10;
	min_refine = cfg("gmin", s.target);
	const auto n = g_grade.find(it.unique_id);
	s.failures = n != g_grade.end() && n->second.target == s.target ? n->second.failures : 0;
	s.chance = base >= 100 ? 1000 : static_cast<int32>(std::min<int64>(1000, base * pct / 10 + static_cast<int64>(s.failures) * s.inc));
	return true;
}

std::string list(map_session_data* sd, int32 src) {
	std::vector<uint64> uids;
	for (int32 i = 0; i < MAX_INVENTORY; ++i) {
		const item_data* id = sd->inventory_data[i];
		if (id != nullptr && (id->type == IT_WEAPON || id->type == IT_ARMOR || id->type == IT_SHADOWGEAR))
			uids.push_back(std::strtoull(item_uid(sd, i).c_str(), nullptr, 10));
	}
	if (!load_counts(g_refine, uids) || !load_counts(g_grade, uids))
		return "err|Não consegui ler os contadores; veja o log do servidor.";
	std::string gear, ore;
	std::map<t_itemid, int32> ores;
	std::string grades;
	auto row = [&](std::string& out, int32 i, const item& it, const s_step& s) {
		ores[s.ore] = 0;
		out += (out.empty() ? "[" : ",[") + std::to_string(i) + ",\"" + std::to_string(it.unique_id) + "\"," + std::to_string(it.nameid) + "," + std::to_string(it.equip) + ","
			+ std::to_string(it.refine) + ",[" + std::to_string(it.card[0]) + "," + std::to_string(it.card[1]) + "," + std::to_string(it.card[2]) + "," + std::to_string(it.card[3]) + "],"
			+ std::to_string(s.chance) + "," + std::to_string(s.failures) + "," + std::to_string(s.inc) + "," + std::to_string(s.ore) + "," + std::to_string(s.zeny) + ","
			+ std::to_string(s.dust) + "," + std::to_string(s.tier) + "," + std::to_string(s.ores);
	};
	for (int32 i = 0; i < MAX_INVENTORY; ++i) {
		item& it = sd->inventory.u.items_inventory[i];
		s_step refine, grade;
		int32 min_refine = 0;
		if (next_step(it, sd->inventory_data[i], refine)) {
			row(gear, i, it, refine);
			gear += "]";
		}
		if (next_grade(it, sd->inventory_data[i], grade, min_refine)) {
			row(grades, i, it, grade);
			const item_data& id = *sd->inventory_data[i];
			grades += "," + std::to_string(min_refine) + "," + std::to_string(kind_of(id)) + "," + std::to_string(tier_of(id)) + "]";
		}
	}
	t_stock stock;
	for (const auto& [id, n] : ores)
		stock[id] = {};
	read_stock(sd, stock, src != SRC_BAG);   // Kafra (#765): só com a janela pedindo
	for (const auto& [id, s] : stock)
		ore += (ore.empty() ? "\"" : ",\"") + std::to_string(id) + "\":" + std::to_string(s.bag);
	std::string bonuses;
	for (int32 k = 1; k < KIND_MAX; ++k)
		bonuses += (k > 1 ? "," : "") + bonus_json(k);
	return "ok|{\"bonus\":[" + bonuses + "],\"dust\":" + std::to_string(pc_readaccountreg(sd, dust_reg())) + ",\"zeny\":" + std::to_string(sd->status.zeny) + ",\"ore\":{" + ore + "},\"kafra\":" + stock_json(stock) + ",\"gear\":[" + gear + "],\"grades\":[" + grades + "],\"admin\":" + (pc_get_group_level(sd) >= ADMIN ? "1}" : "0}");
}

std::string attempt(map_session_data* sd, std::istringstream& in, bool grade, t_taken* taken = nullptr) {
	static const char* const CHANGED = "err|O item mudou ou não pode ser tirado do corpo agora. Nada foi gasto.";
	uint64 uid = 0;
	t_itemid nameid = 0;
	t_counts& counts = grade ? g_grade : g_refine;
	int32 refine = -1, failures = -1, chance = -1, dust = -1, ores = -1, old_grade = -1, min_refine = 0;
	int64 zeny = -1;
	in >> uid >> nameid >> refine >> failures >> chance >> dust >> zeny >> ores;
	if (grade)
		in >> old_grade;
	const int32 i = in.fail() ? -1 : item_index_by_uid(sd, uid);
	const int32 src = in.fail() ? SRC_BAG : read_source(in);
	s_step s;
	if (i < 0 || !load_counts(counts, { uid }))
		return CHANGED;
	item& it = sd->inventory.u.items_inventory[i];
	const item_data* id = sd->inventory_data[i];
	if (it.nameid != nameid || it.refine != refine || !(grade ? next_grade(it, id, s, min_refine) && it.enchantgrade == old_grade : next_step(it, id, s)) || s.failures != failures || s.chance != chance || s.dust != dust || s.zeny != zeny || s.ores != ores || !can_reequip(sd, i))
		return CHANGED;
	const int64 balance = pc_readaccountreg(sd, dust_reg());
	if (it.refine < min_refine)
		return "err|Esta grade exige refino +" + std::to_string(min_refine) + ". Nada foi gasto.";
	if (s.ores > 0 && have_material(sd, s.ore, src) < s.ores)
		return grade ? "err|Falta a joia. Nada foi gasto." : "err|Falta o minério. Nada foi gasto.";
	if (balance < s.dust)
		return "err|Essence Dust insuficiente. Nada foi gasto.";
	const zeny_source_scope source(grade ? "forge:grade" : "forge:refine");
	if (static_cast<int64>(sd->status.zeny) < s.zeny || (s.zeny > 0 && pc_payzeny(sd, s.zeny, LOG_TYPE_CONSUME) != 0))
		return "err|Zeny insuficiente. Nada foi gasto.";
	t_taken from;
	if (s.ores > 0 && !take_stock(sd, s.ore, s.ores, src, LOG_TYPE_CONSUME, from)) {
		if (s.zeny > 0)
			pc_getzeny(sd, s.zeny, LOG_TYPE_CONSUME);  // devolve: o material mudou de lugar no meio
		return grade ? "err|Falta a joia. Nada foi gasto." : "err|Falta o minério. Nada foi gasto.";
	}
	if (taken)
		*taken = from;
	if (s.dust > 0)
		pc_setaccountreg(sd, dust_reg(), balance - s.dust);

	const bool hit = rnd_value(1, 1000) <= s.chance;
	if (hit) {
		const uint32 equip = it.equip;
		log_pick_pc(sd, LOG_TYPE_OTHER, -1, &it);
		if (equip)
			pc_unequipitem(sd, i, 2 | 4);  // 4 = não derruba a munição
		if (grade) {
			it.enchantgrade = static_cast<uint8>(s.target);
			it.refine = 0;  // como no nativo (decisão do usuário, DEC-14)
		} else
			it.refine = static_cast<char>(s.target);
		item_touched(uid);
		clif_delitem(*sd, i, 1, 3);
		log_pick_pc(sd, LOG_TYPE_OTHER, 1, &it);
		clif_additem(sd, i, 1, 0);
		if (equip && !pc_equipitem(sd, i, equip))
			ShowWarning("Midgard: item %u (CID %u) não voltou para o corpo; ficou na mochila.\n", it.nameid, sd->status.char_id);
		if (id->type == IT_WEAPON && !grade)
			achievement_update_objective(sd, AG_ENCHANT_SUCCESS, 2, id->weapon_level, it.refine);
		counts[uid] = {};
	} else {
		achievement_update_objective(sd, AG_ENCHANT_FAIL, 1, 1);
		counts[uid] = { s.target, s.failures + 1 };
	}
	clif_misceffect(*sd, hit ? NOTIFYEFFECT_REFINE_SUCCESS : NOTIFYEFFECT_REFINE_FAILURE);

	count_attempt(sd, grade ? "grade" : "refine", s, hit);
	if (s.ores > 0)
		obs_workshop(*sd, "material", grade ? "grade" : "refine", std::to_string(s.ore), 1, -s.ores);

	s_event e;
	e.operation_id = new_operation_id("refine", sd->status.char_id);
	e.event_type = grade ? "grade.attempt" : "refine.attempt";
	e.source = MODULE;
	fill_actor(e, sd);
	e.payload = "{\"uid\":\"" + std::to_string(uid) + "\",\"id\":" + std::to_string(nameid) + ",\"tier\":" + std::to_string(s.tier) + ",\"refine\":" + std::to_string(refine) + ",\"target\":" + std::to_string(s.target) + ",\"chance\":" + std::to_string(s.chance)
		+ ",\"failures\":" + std::to_string(s.failures) + ",\"hit\":" + (hit ? "1" : "0") + ",\"ore\":" + std::to_string(s.ore) + ",\"ores\":" + std::to_string(s.ores) + ",\"zeny\":" + std::to_string(s.zeny)
		+ ",\"dust\":" + std::to_string(s.dust) + ",\"dust_after\":" + std::to_string(balance - s.dust) + ",\"from\":" + taken_json(from) + "}";
	const s_count& n = counts[uid];
	e.after_sql = count_sql(counts, uid);
	value_save(sd, std::move(e));
	return "ok|{\"hit\":" + std::string(hit ? "1" : "0") + ",\"refine\":" + std::to_string(it.refine) + ",\"failures\":" + std::to_string(n.failures) + ",\"grade\":" + std::to_string(it.enchantgrade)
		+ ",\"from\":" + taken_json(from) + "}";
}

// ------------------------------------------------------------------ encantamentos oficiais (DEC-18), regras do item_enchant.yml

using t_materials = std::unordered_map<t_itemid, uint16>;

bool is_seal(t_itemid card) {
	return card >= 59901 && card <= 59906;
}
bool official_ok(const item& it, const item_data* id) {
	return it.nameid != 0 && it.amount == 1 && id != nullptr && it.unique_id != 0 && it.identify != 0 && it.attribute == 0 && it.expire_time == 0 && it.equipSwitch == 0 && !itemdb_isspecial(it.card[0]);
}
bool is_target(const s_item_enchant& g, t_itemid id) {
	return std::find(g.target_item_ids.begin(), g.target_item_ids.end(), id) != g.target_item_ids.end();
}
std::string requirement(const s_item_enchant& g, const item& it) {
	if (it.refine < g.minimumRefine)
		return "Exige refino +" + std::to_string(g.minimumRefine) + ".";
	if (it.enchantgrade < g.minimumEnchantgrade)
		return "Exige uma grade maior.";
	if (!g.allowRandomOptions)
		for (const s_item_randomoption& o : it.option)
			if (o.id != 0)
				return "Este encantamento recusa itens com afixos.";
	return "";
}

/// Próxima posição na ordem do grupo. O Selo não conta como ocupada: `seal_to` diz para onde ele vai (-1 = não precisa).
bool next_spot(const s_item_enchant& g, const item& it, const item_data& id, int32& spot, int32& ordinal, int32& seal_to) {
	spot = seal_to = -1;
	ordinal = 0;
	for (const uint16 k : g.order) {
		++ordinal;
		if (k < MAX_SLOTS && k >= id.slots && (it.card[k] == 0 || is_seal(it.card[k]))) {
			spot = k;
			break;
		}
	}
	if (spot < 0 || it.card[spot] == 0)
		return spot >= 0;
	int32 best = -1;  // fora da ordem do grupo é melhor; senão, a última da ordem. A posição 0 marca itens forjados
	for (int32 k = std::max<int32>(1, id.slots); k < MAX_SLOTS; ++k) {
		if (it.card[k] != 0)
			continue;
		const int32 rank = static_cast<int32>(std::find(g.order.begin(), g.order.end(), static_cast<uint16>(k)) - g.order.begin());
		if (rank > best) {
			best = rank;
			seal_to = k;
		}
	}
	return seal_to >= 0;
}

/// Sorteio da grade do item; se o grupo não define essa grade, vale a maior abaixo dela.
std::shared_ptr<s_item_enchant_normal> roll_table(const s_item_enchant_slot& s, int32 grade) {
	for (int32 g = grade; g >= 0; --g)
		if (const auto found = s.normal.enchants.find(static_cast<uint16>(g)); found != s.normal.enchants.end() && !found->second->enchants.empty())
			return found->second;
	return nullptr;
}

/// Nível que a melhoria alcança: 2 para a primeira da cadeia.
int32 upgrade_level(const s_item_enchant_slot& s, t_itemid from) {
	int32 level = 2;
	for (bool again = true; again && level < 30;) {
		again = false;
		for (const auto& [key, u] : s.upgrade.enchants)
			if (u->upgrade_item_id == from && u->enchant_item_id != from) {
				from = u->enchant_item_id;
				++level;
				again = true;
				break;
			}
	}
	return level;
}

bool belongs(const s_item_enchant_slot& s, t_itemid card) {
	if (s.perfect.enchants.count(card) || s.upgrade.enchants.count(card))
		return true;
	for (const auto& [key, u] : s.upgrade.enchants)
		if (u->upgrade_item_id == card)
			return true;
	for (const auto& [grade, table] : s.normal.enchants)
		if (table->enchants.count(card))
			return true;
	return false;
}

/// Último encantamento na ordem do grupo; -1 = nenhum, ou é pedra de outra origem.
int32 last_spot(const s_item_enchant& g, const item& it, const item_data& id) {
	for (auto k = g.order.rbegin(); k != g.order.rend(); ++k)
		if (*k < MAX_SLOTS && *k >= id.slots && it.card[*k] != 0 && !is_seal(it.card[*k])) {
			const auto s = g.slots.find(*k);
			return s != g.slots.end() && belongs(*s->second, it.card[*k]) ? *k : -1;
		}
	return -1;
}

/// Uma operação: 'p' escolher (arg = encantamento), 'r' sortear, 'u' subir (arg = posição).
struct s_official {
	int32 spot = -1, ordinal = 0, seal_to = -1, dust = 0;
	int64 zeny = 0, dust_zeny = 0;  ///< com materiais e com dust
	t_itemid result = 0;            ///< 0 = sorteio
	const t_materials* materials = nullptr;
	std::shared_ptr<s_item_enchant_normal> table;
};
bool official_step(const s_item_enchant& g, const item& it, const item_data& id, char op, uint32 arg, s_official& o) {
	if (op == 'u') {
		const auto s = arg < MAX_SLOTS && arg >= id.slots ? g.slots.find(static_cast<uint16>(arg)) : g.slots.end();
		if (s == g.slots.end() || it.card[arg] == 0)
			return false;
		const auto u = s->second->upgrade.enchants.find(it.card[arg]);
		if (u == s->second->upgrade.enchants.end())
			return false;
		o.spot = static_cast<int32>(arg);
		o.result = u->second->upgrade_item_id;
		o.materials = &u->second->materials;
		o.zeny = o.dust_zeny = u->second->zeny;
		o.dust = cfg("oup", 1) * upgrade_level(*s->second, it.card[arg]);
		return true;
	}
	if (!next_spot(g, it, id, o.spot, o.ordinal, o.seal_to))
		return false;
	const auto s = g.slots.find(static_cast<uint16>(o.spot));
	if (s == g.slots.end())
		return false;
	if (op == 'r') {
		o.table = roll_table(*s->second, it.enchantgrade);
		o.materials = &s->second->normal.materials;
		o.zeny = s->second->normal.zeny;
		o.dust = cfg("oroll", 1);
		o.dust_zeny = std::max<int64>(o.zeny, cfg("orollz", 1));
		return o.table != nullptr;
	}
	const auto p = s->second->perfect.enchants.find(arg);
	if (op != 'p' || p == s->second->perfect.enchants.end())
		return false;
	const int32 n = std::min(o.ordinal, 3);
	o.result = p->second->item_id;
	o.materials = &p->second->materials;
	o.zeny = p->second->zeny;
	o.dust = cfg("opick", n);
	o.dust_zeny = std::max<int64>(o.zeny, cfg("opickz", n));
	return true;
}

/// Tudo o que dá para fazer numa peça com encantamento oficial.
std::string official_get(map_session_data* sd, std::istringstream& in) {
	uint64 uid = 0;
	in >> uid;
	const int32 i = in.fail() ? -1 : item_index_by_uid(sd, uid);
	const int32 src = in.fail() ? SRC_BAG : read_source(in);
	if (i < 0 || !official_ok(sd->inventory.u.items_inventory[i], sd->inventory_data[i]))
		return "err|O item mudou.";
	const item& it = sd->inventory.u.items_inventory[i];
	const item_data& id = *sd->inventory_data[i];
	std::map<t_itemid, int64> have;
	auto row = [&have](const s_official& o, uint32 arg) {
		std::string mats;
		for (const auto& [m, n] : *o.materials) {
			have[m] = 0;
			mats += (mats.empty() ? "[" : ",[") + std::to_string(m) + "," + std::to_string(n) + "]";
		}
		return "[" + std::to_string(arg) + "," + std::to_string(o.result) + "," + std::to_string(o.zeny) + ",[" + mats + "]," + std::to_string(o.dust) + "," + std::to_string(o.dust_zeny) + "]";
	};
	std::string groups;
	for (const auto& [key, g] : item_enchant_db) {
		if (!is_target(*g, it.nameid))
			continue;
		std::string pick, up, roll = "null", pool;
		int32 spot = -1, ordinal = 0, seal_to = -1;
		const bool room = next_spot(*g, it, id, spot, ordinal, seal_to);
		if (const auto s = room ? g->slots.find(static_cast<uint16>(spot)) : g->slots.end(); s != g->slots.end()) {
			std::map<t_itemid, int32> sorted;
			for (const auto& [card, p] : s->second->perfect.enchants)
				sorted[card] = 1;
			for (const auto& [card, one] : sorted)
				if (s_official o; official_step(*g, it, id, 'p', card, o))
					pick += (pick.empty() ? "" : ",") + row(o, card);
			if (s_official o; official_step(*g, it, id, 'r', 0, o)) {
				roll = row(o, 0);
				for (const auto& [card, e] : o.table->enchants)
					pool += (pool.empty() ? "[" : ",[") + std::to_string(card) + "," + std::to_string(e->chance) + "]";
			}
		}
		for (const uint16 k : g->order)
			if (s_official o; official_step(*g, it, id, 'u', k, o))
				up += (up.empty() ? "" : ",") + row(o, k);
		std::string order;
		for (const uint16 k : g->order)
			order += (order.empty() ? "" : ",") + std::to_string(k);
		const std::string need = requirement(*g, it);
		groups += (groups.empty() ? "{" : ",{") + std::string("\"id\":") + std::to_string(key) + ",\"refine\":" + std::to_string(it.refine < g->minimumRefine ? g->minimumRefine : 0)
			+ ",\"ok\":" + (need.empty() ? "1" : "0") + ",\"order\":[" + order + "],\"spot\":" + std::to_string(room ? spot : -1) + ",\"n\":" + std::to_string(ordinal) + ",\"seal\":" + std::to_string(room ? seal_to : -1)
			+ ",\"last\":" + std::to_string(last_spot(*g, it, id)) + ",\"pick\":[" + pick + "],\"roll\":" + roll + ",\"pool\":[" + pool + "],\"up\":[" + up + "]}";
	}
	t_stock all;
	for (const auto& [m, n] : have)
		all[m] = {};
	read_stock(sd, all, src != SRC_BAG);
	std::string stock;
	for (const auto& [m, n] : all)
		stock += (stock.empty() ? "\"" : ",\"") + std::to_string(m) + "\":" + std::to_string(n.bag + n.kafra());
	return "ok|{\"groups\":[" + groups + "],\"have\":{" + stock + "},\"remove\":" + std::to_string(cfg("oremove", 1)) + "}";
}

std::string official(map_session_data* sd, std::istringstream& in, bool remove) {
	static const char* const CHANGED = "err|O item mudou ou não pode ser tirado do corpo agora. Nada foi gasto.";
	uint64 uid = 0, group = 0;
	t_itemid nameid = 0;
	std::string cards, now;
	char op = 'x', pay = 'm';
	uint32 arg = 0;
	int64 dust = 0, zeny = -1;
	in >> uid >> nameid >> cards >> group;
	if (!remove)
		in >> op >> arg >> pay >> dust;
	in >> zeny;
	const int32 i = in.fail() ? -1 : item_index_by_uid(sd, uid);
	const int32 src = in.fail() || remove ? SRC_BAG : read_source(in);
	const std::shared_ptr<s_item_enchant> g = item_enchant_db.find(group);
	if (i < 0 || g == nullptr || !official_ok(sd->inventory.u.items_inventory[i], sd->inventory_data[i]))
		return CHANGED;
	const item& it = sd->inventory.u.items_inventory[i];
	const item_data& id = *sd->inventory_data[i];
	for (int32 k = 0; k < MAX_SLOTS; ++k)
		now += (k ? "." : "") + std::to_string(it.card[k]);
	if (it.nameid != nameid || now != cards || !is_target(*g, nameid) || !can_reequip(sd, i))
		return CHANGED;
	s_official o;
	if (remove) {
		o.spot = last_spot(*g, it, id);
		o.zeny = cfg("oremove", 1);
		if (o.spot < 0)
			return "err|Não há encantamento oficial para remover. Nada foi gasto.";
	} else {
		if (const std::string need = requirement(*g, it); !need.empty())
			return "err|" + need + " Nada foi gasto.";
		if (!official_step(*g, it, id, op, arg, o) || (pay != 'd' && pay != 'm'))
			return CHANGED;
	}
	const bool with_dust = !remove && pay == 'd';
	const int64 price = with_dust ? o.dust_zeny : o.zeny, balance = pc_readaccountreg(sd, dust_reg()), spent = with_dust ? o.dust : 0;
	if (zeny != price || dust != spent)
		return CHANGED;
	if (balance < spent)
		return "err|Essence Dust insuficiente. Nada foi gasto.";
	if (!remove && !with_dust)
		for (const auto& [m, n] : *o.materials)
			if (have_material(sd, m, src) < n)
				return "err|Faltam materiais. Nada foi gasto.";
	const zeny_source_scope source("forge:official");
	if (static_cast<int64>(sd->status.zeny) < price || (price > 0 && pc_payzeny(sd, static_cast<int32>(price), LOG_TYPE_ENCHANT) != 0))
		return "err|Zeny insuficiente. Nada foi gasto.";
	if (spent > 0) {
		pc_setaccountreg(sd, dust_reg(), balance - spent);
		obs_workshop(*sd, "dust", "official", "", 1, -spent);
	}
	if (!remove && !with_dust)
		for (const auto& [m, n] : *o.materials) {
			t_taken from;
			take_stock(sd, m, n, src, LOG_TYPE_ENCHANT, from);
			obs_workshop(*sd, "material", "official", std::to_string(m), 1, -static_cast<int64>(n));
		}
	if (!remove) {
		obs_workshop(*sd, "workshop", "official", "", 1, 1);
		if (o.table != nullptr) {
			int64 sum = 0;
			for (const auto& [card, e] : o.table->enchants)
				sum += e->chance;
			int64 roll = rnd_value<int64>(1, std::max<int64>(1, sum));
			for (const auto& [card, e] : o.table->enchants) {
				o.result = card;
				if ((roll -= e->chance) <= 0)
					break;
			}
		}
	}
	const t_itemid before = it.card[o.spot];
	std::map<int32, t_itemid> changes = { { o.spot, o.result } };
	if (o.seal_to >= 0)
		changes[o.seal_to] = before;  // o Selo dá lugar ao encantamento
	write_cards(sd, i, changes);
	if (!remove)
		clif_misceffect(*sd, NOTIFYEFFECT_REFINE_SUCCESS);
	s_event e;
	e.operation_id = new_operation_id("official", sd->status.char_id);
	e.event_type = remove ? "official.remove" : "official.enchant";
	e.source = MODULE;
	fill_actor(e, sd);
	e.payload = "{\"uid\":\"" + std::to_string(uid) + "\",\"id\":" + std::to_string(nameid) + ",\"group\":" + std::to_string(group) + ",\"op\":\"" + std::string(1, op) + "\",\"before\":\"" + cards + "\",\"spot\":"
		+ std::to_string(o.spot) + ",\"after\":" + std::to_string(o.result) + ",\"zeny\":" + std::to_string(price) + ",\"dust\":" + std::to_string(spent) + ",\"dust_after\":" + std::to_string(balance - spent) + "}";
	value_save(sd, std::move(e));
	std::string after;   // as cartas depois da operação: o sorteio automático (#767) segue sem reler a peça
	for (int32 k = 0; k < MAX_SLOTS; ++k)
		after += (k ? "." : "") + std::to_string(it.card[k]);
	return "ok|{\"got\":" + std::to_string(o.result) + ",\"cards\":\"" + after + "\"}";
}

/// Linha e nível de um encantamento nosso nesta peça; linha -1 = carta, Selo ou pedra de outra origem.
std::pair<int32, int32> line_of(int32 piece, t_itemid card) {
	for (int32 l = 0; l < LINES && card != 0; ++l)
		if (ENCHANTS[l].kinds & 1 << piece)
			for (int32 n = 0; n < MAX_ENCHANT; ++n)
				if (ENCHANTS[l].id[n] == card)
					return { l, n + 1 };
	return { -1, 0 };
}

/// Posições de encantamento: as de carta além das vagas. A 0 nunca entra: ela marca itens forjados.
int32 first_spot(const item_data& id) {
	return std::max<int32>(1, id.slots);
}
int32 free_spot(const item& it, const item_data& id) {
	for (int32 k = MAX_SLOTS - 1; k >= first_spot(id); --k)
		if (it.card[k] == 0)
			return k;
	return -1;
}

const std::set<t_itemid>& official_items() {
	static const std::set<t_itemid> official = []() {
		std::set<t_itemid> out;
		for (const auto& [key, group] : item_enchant_db)
			out.insert(group->target_item_ids.begin(), group->target_item_ids.end());
		return out;
	}();
	return official;
}

/// Tipo da peça que aceita encantamento; KIND_NONE = não aceita (inclui quem tem encantamento oficial no item_enchant.yml).
int32 enchantable(const item& it, const item_data* id) {
	if (it.nameid == 0 || it.amount != 1 || id == nullptr || it.unique_id == 0 || it.identify == 0 || it.attribute != 0 || it.expire_time != 0 || it.equipSwitch != 0
		|| itemdb_isspecial(it.card[0]) || official_items().count(it.nameid))
		return KIND_NONE;
	return piece_of(*id);
}

s_step enchant_step(const item& it, const item_data& id, int32 line, int32 target) {
	s_step s;
	s.target = target;
	s.tier = tier_of(id);
	s.dust = cfg("edust", target);
	s.zeny = cfg("ezeny", target);
	const int32 pct = cfg("tier", s.tier), base = cfg("ebase", target);
	s.inc = cfg("einc", target) * pct / 10;
	const auto n = g_enchant[line].find(it.unique_id);
	s.failures = n != g_enchant[line].end() && n->second.target == target ? n->second.failures : 0;
	s.chance = base >= 100 ? 1000 : static_cast<int32>(std::min<int64>(1000, base * pct / 10 + static_cast<int64>(s.failures) * s.inc));
	return s;
}

std::string enchant_list(map_session_data* sd) {
	std::vector<uint64> uids;
	for (int32 i = 0; i < MAX_INVENTORY; ++i)
		if (enchantable(sd->inventory.u.items_inventory[i], sd->inventory_data[i]) != KIND_NONE)
			uids.push_back(sd->inventory.u.items_inventory[i].unique_id);
	for (t_counts& c : g_enchant)
		if (!load_counts(c, uids))
			return "err|Não consegui ler os contadores; veja o log do servidor.";
	std::string gear;
	for (int32 i = 0; i < MAX_INVENTORY; ++i) {
		const item& it = sd->inventory.u.items_inventory[i];
		const int32 piece = enchantable(it, sd->inventory_data[i]);
		if (piece == KIND_NONE)
			continue;
		const item_data& id = *sd->inventory_data[i];
		std::string lines;
		for (int32 l = 0; l < LINES; ++l) {
			if (!(ENCHANTS[l].kinds & 1 << piece))
				continue;
			int32 spot = -1, level = 0;
			for (int32 k = first_spot(id); k < MAX_SLOTS; ++k)
				if (const auto [line, n] = line_of(piece, it.card[k]); line == l) {
					spot = k;
					level = n;
				}
			const s_step s = level < MAX_ENCHANT ? enchant_step(it, id, l, level + 1) : s_step{};
			lines += (lines.empty() ? "[" : ",[") + std::to_string(l) + "," + std::to_string(spot) + "," + std::to_string(level) + "," + std::to_string(s.chance) + ","
				+ std::to_string(s.failures) + "," + std::to_string(s.inc) + "," + std::to_string(s.dust) + "," + std::to_string(s.zeny) + "]";
		}
		gear += (gear.empty() ? "[" : ",[") + std::to_string(i) + ",\"" + std::to_string(it.unique_id) + "\"," + std::to_string(it.nameid) + "," + std::to_string(it.equip) + ","
			+ std::to_string(it.refine) + "," + std::to_string(it.enchantgrade) + ",[" + std::to_string(it.card[0]) + "," + std::to_string(it.card[1]) + "," + std::to_string(it.card[2]) + ","
			+ std::to_string(it.card[3]) + "]," + std::to_string(piece) + "," + std::to_string(tier_of(id)) + "," + (free_spot(it, id) >= 0 ? "1" : "0") + ",[" + lines + "]]";
	}
	std::string official;  // peças com encantamento próprio do jogo
	for (int32 i = 0; i < MAX_INVENTORY; ++i) {
		const item& it = sd->inventory.u.items_inventory[i];
		if (official_ok(it, sd->inventory_data[i]) && official_items().count(it.nameid))
			official += (official.empty() ? "[" : ",[") + std::to_string(i) + ",\"" + std::to_string(it.unique_id) + "\"," + std::to_string(it.nameid) + "," + std::to_string(it.equip) + ","
				+ std::to_string(it.refine) + "," + std::to_string(it.enchantgrade) + ",[" + std::to_string(it.card[0]) + "," + std::to_string(it.card[1]) + "," + std::to_string(it.card[2]) + ","
				+ std::to_string(it.card[3]) + "]]";
	}
	return "ok|{\"gear\":[" + gear + "],\"official\":[" + official + "],\"remove\":" + std::to_string(cfg("eremove", 1)) + "}";
}

/// Sobe uma linha da peça, põe uma nova num espaço livre, troca a que está em `from` ou remove.
std::string enchant(map_session_data* sd, std::istringstream& in, bool remove) {
	uint64 uid = 0;
	t_itemid nameid = 0;
	std::string cards, now;
	int32 from = -1, line = -1, target = 0, failures = -1, chance = -1, dust = 0;
	int64 zeny = -1;
	in >> uid >> nameid >> cards >> from;
	if (!remove)
		in >> line >> target >> failures >> chance >> dust;
	in >> zeny;
	static const char* const CHANGED = "err|O item mudou ou não pode ser tirado do corpo agora. Nada foi gasto.";
	const int32 i = in.fail() ? -1 : item_index_by_uid(sd, uid);
	if (i < 0)
		return CHANGED;
	const item& it = sd->inventory.u.items_inventory[i];
	const int32 piece = enchantable(it, sd->inventory_data[i]);
	for (int32 k = 0; k < MAX_SLOTS; ++k)
		now += (k ? "." : "") + std::to_string(it.card[k]);
	if (piece == KIND_NONE || it.nameid != nameid || now != cards || !can_reequip(sd, i))
		return CHANGED;
	const item_data& id = *sd->inventory_data[i];
	if (from != -1 && (from < first_spot(id) || from >= MAX_SLOTS || line_of(piece, it.card[from]).first < 0))
		return "err|Esse encantamento não é da Forja. Nada foi gasto.";
	const t_itemid before = from >= 0 ? it.card[from] : 0;
	const int64 balance = pc_readaccountreg(sd, dust_reg());
	s_step s;
	bool hit = true;
	if (remove) {
		if (from < 0 || zeny != cfg("eremove", 1))
			return CHANGED;
		s.zeny = static_cast<uint32>(zeny);
	} else {
		if (line < 0 || line >= LINES || !(ENCHANTS[line].kinds & 1 << piece) || target < 1 || target > MAX_ENCHANT || !load_counts(g_enchant[line], { uid }))
			return CHANGED;
		int32 used = 0, level = 0;
		for (int32 k = first_spot(id); k < MAX_SLOTS; ++k) {
			const auto [l, n] = line_of(piece, it.card[k]);
			used += l >= 0 ? 1 : 0;
			if (l == line) {
				level = n;
				if (from != k)
					return "err|A peça já tem esse encantamento. Nada foi gasto.";
			}
		}
		if (target != level + 1)
			return CHANGED;
		if (target > it.enchantgrade)
			return "err|A grade do item não permite esse nível. Nada foi gasto.";
		if (from < 0) {
			if (used >= std::min<int32>(it.enchantgrade, ENCHANT_SPOTS))
				return "err|A grade do item não libera outro encantamento. Nada foi gasto.";
			from = free_spot(it, id);
			if (from < 0)
				return "err|Sem posição livre: cartas, Selo e encantamentos dividem 4 posições. Nada foi gasto.";
		}
		s = enchant_step(it, id, line, target);
		if (s.failures != failures || s.chance != chance || s.dust != dust || s.zeny != zeny)
			return CHANGED;
		if (balance < s.dust)
			return "err|Essence Dust insuficiente. Nada foi gasto.";
		hit = rnd_value(1, 1000) <= s.chance;
	}
	const zeny_source_scope source("forge:enchant");
	if (static_cast<int64>(sd->status.zeny) < s.zeny || (s.zeny > 0 && pc_payzeny(sd, s.zeny, LOG_TYPE_CONSUME) != 0))
		return "err|Zeny insuficiente. Nada foi gasto.";
	if (s.dust > 0)
		pc_setaccountreg(sd, dust_reg(), balance - s.dust);
	const t_itemid after = remove ? 0 : ENCHANTS[line].id[target - 1];
	if (hit)
		write_cards(sd, i, { { from, after } });
	s_event e;
	e.operation_id = new_operation_id("enchant", sd->status.char_id);
	e.event_type = remove ? "enchant.remove" : "enchant.attempt";
	e.source = MODULE;
	fill_actor(e, sd);
	e.payload = "{\"uid\":\"" + std::to_string(uid) + "\",\"id\":" + std::to_string(nameid) + ",\"spot\":" + std::to_string(from) + ",\"before\":" + std::to_string(before) + ",\"after\":" + std::to_string(after)
		+ ",\"chance\":" + std::to_string(s.chance) + ",\"failures\":" + std::to_string(s.failures) + ",\"hit\":" + (hit ? "1" : "0") + ",\"zeny\":" + std::to_string(s.zeny)
		+ ",\"dust\":" + std::to_string(s.dust) + ",\"dust_after\":" + std::to_string(balance - s.dust) + "}";
	if (!remove) {
		count_attempt(sd, "enchant", s, hit);
		clif_misceffect(*sd, hit ? NOTIFYEFFECT_REFINE_SUCCESS : NOTIFYEFFECT_REFINE_FAILURE);
		g_enchant[line][uid] = hit ? s_count{} : s_count{ target, s.failures + 1 };
		e.after_sql = count_sql(g_enchant[line], uid);
	}
	value_save(sd, std::move(e));
	return std::string("ok|{\"hit\":") + (hit ? "1}" : "0}");
}

// ------------------------------------------------------------------ modo automático (#767): várias tentativas num pedido
// Cada tentativa é o mesmo pedido da manual (attempt/enchant), montado aqui com os números de agora: as conferências,
// o log, o Observatório e o efeito no personagem são os mesmos. Nunca compra nada; para no que a janela pediu.

constexpr int32 AUTO_BATCH = 20;  ///< tentativas por pedido; a janela pede o próximo lote enquanto não houver parada

std::string json_esc(const std::string& in) {
	std::string out;
	for (const char c : in)
		out += c == '"' || c == '\\' ? std::string("\\") + c : std::string(1, c);
	return out;
}
std::string auto_reply(const std::string& tries, const std::string& stop, const std::string& why, const std::string& tail) {
	return "ok|{\"a\":[" + tries + "],\"stop\":\"" + stop + "\",\"why\":\"" + json_esc(why) + "\"" + tail + "}";
}
/// Para antes de cobrar? Pisos de zeny e de Dust vêm da janela (teto de gasto e reserva já somados).
std::string auto_floor(map_session_data* sd, int64 zeny, int64 dust, int64 zfloor, int64 dfloor) {
	if (static_cast<int64>(sd->status.zeny) - zeny < zfloor)
		return static_cast<int64>(sd->status.zeny) < zeny ? "nozeny" : "zeny";
	const int64 balance = pc_readaccountreg(sd, dust_reg());
	if (balance - dust < dfloor)
		return balance < dust ? "nodust" : "dust";
	return "";
}

/// plan <r|g|e> <uid> <alvo> [linha]: cada nível até o alvo, para a estimativa da janela (só leitura).
/// O primeiro já vem com as falhas acumuladas; os seguintes, do zero.
std::string plan(map_session_data* sd, std::istringstream& in) {
	char mode = 'x';
	uint64 uid = 0;
	int32 goal = 0, line = -1;
	in >> mode >> uid >> goal;
	if (mode == 'e')
		in >> line;
	const int32 i = in.fail() ? -1 : item_index_by_uid(sd, uid);
	if (i < 0 || (mode != 'r' && mode != 'g' && (mode != 'e' || line < 0 || line >= LINES)))
		return "err|O item mudou.";
	item copy = sd->inventory.u.items_inventory[i];
	const item_data* id = sd->inventory_data[i];
	std::string out;
	auto add = [&out](const s_step& s, int32 min_refine) {
		out += (out.empty() ? "[" : ",[") + std::to_string(s.target) + "," + std::to_string(s.chance) + "," + std::to_string(s.inc) + "," + std::to_string(s.ore) + ","
			+ std::to_string(s.ores) + "," + std::to_string(s.zeny) + "," + std::to_string(s.dust) + "," + std::to_string(min_refine) + "]";
	};
	if (mode == 'e') {
		const int32 piece = enchantable(copy, id);
		if (piece == KIND_NONE || !load_counts(g_enchant[line], { uid }))
			return "err|O item mudou.";
		int32 level = 0;
		for (int32 k = first_spot(*id); k < MAX_SLOTS; ++k)
			if (const auto [l, n] = line_of(piece, copy.card[k]); l == line)
				level = n;
		for (int32 t = level + 1; t <= std::min(goal, MAX_ENCHANT); ++t)
			add(enchant_step(copy, *id, line, t), 0);
		return "ok|[" + out + "]";
	}
	const bool g = mode == 'g';
	if (!load_counts(g ? g_grade : g_refine, { uid }))
		return "err|Não consegui ler os contadores; veja o log do servidor.";
	for (int32 n = 0; n < MAX_REFINE + MAX_ENCHANTGRADE; ++n) {
		s_step s;
		int32 min_refine = 0;
		if (!(g ? next_grade(copy, id, s, min_refine) : next_step(copy, id, s)) || s.target > goal)
			break;
		add(s, min_refine);
		if (g)
			break;   // uma grade por vez: a seguinte pede refinar de novo
		copy.refine = static_cast<char>(s.target);   // o contador guarda o nível da falha: os seguintes vêm sem falhas
	}
	return "ok|[" + out + "]";
}

/// auto <r|g> <uid> <item> <refino> <grade> <origem> <máx.> <alvo> <1º sucesso 0|1> <piso de zeny> <piso de dust>
std::string auto_refine(map_session_data* sd, std::istringstream& in) {
	char mode = 'x';
	uint64 uid = 0;
	t_itemid nameid = 0;
	int32 refine = -1, grade = -1, src = SRC_BAG, max = 0, goal = 0, first = 0;
	int64 zfloor = 0, dfloor = 0;
	in >> mode >> uid >> nameid >> refine >> grade >> src >> max >> goal >> first >> zfloor >> dfloor;
	if (in.fail() || (mode != 'r' && mode != 'g') || max < 1)
		return "err|Pedido inválido.";
	const bool g = mode == 'g';
	src = src == SRC_BAG_FIRST || src == SRC_KAFRA_FIRST ? src : SRC_BAG;
	max = std::min(max, AUTO_BATCH);
	if (!load_counts(g ? g_grade : g_refine, { uid }))
		return "err|Não consegui ler os contadores; veja o log do servidor.";
	if (const int32 i = item_index_by_uid(sd, uid); i < 0 || sd->inventory.u.items_inventory[i].nameid != nameid || sd->inventory.u.items_inventory[i].refine != refine
			|| (g && sd->inventory.u.items_inventory[i].enchantgrade != grade))   // grade só confere na grade; no refino a janela pode não saber
		return "err|O item mudou. Nada foi gasto.";
	std::string tries, stop, why;
	int32 done = 0;
	for (;;) {
		const int32 i = item_index_by_uid(sd, uid);
		if (i < 0 || sd->inventory.u.items_inventory[i].nameid != nameid) {
			stop = "changed";
			break;
		}
		item& it = sd->inventory.u.items_inventory[i];
		s_step s;
		int32 min_refine = 0;
		if (!(g ? next_grade(it, sd->inventory_data[i], s, min_refine) : next_step(it, sd->inventory_data[i], s))) {
			stop = "max";
			break;
		}
		if (s.target > goal) {
			stop = "goal";
			break;
		}
		if (it.refine < min_refine) {   // grade: subir zera o refino; a próxima pede refinar de novo
			stop = "refine";
			why = std::to_string(min_refine);
			break;
		}
		if (done >= max) {
			stop = "batch";
			break;
		}
		if (stop = auto_floor(sd, s.zeny, s.dust, zfloor, dfloor); !stop.empty())
			break;
		if (s.ores > 0 && have_material(sd, s.ore, src) < s.ores) {
			stop = "lack";
			why = std::to_string(s.ore);
			break;
		}
		std::ostringstream line;
		line << uid << ' ' << nameid << ' ' << static_cast<int32>(it.refine) << ' ' << s.failures << ' ' << s.chance << ' ' << s.dust << ' ' << s.zeny << ' ' << s.ores;
		if (g)
			line << ' ' << static_cast<int32>(it.enchantgrade);
		line << ' ' << src;
		std::istringstream one(line.str());
		t_taken from;
		const std::string r = attempt(sd, one, g, &from);
		if (r.rfind("ok|", 0) != 0) {
			stop = "err";
			why = r.substr(r.find('|') + 1);
			break;
		}
		const bool hit = r.find("\"hit\":1") != std::string::npos;
		tries += (tries.empty() ? "[" : ",[") + std::to_string(s.target) + "," + std::to_string(s.chance) + "," + (hit ? "1" : "0") + "," + taken_json(from) + "]";
		++done;
		if (hit && first) {
			stop = "first";
			break;
		}
	}
	const int32 i = item_index_by_uid(sd, uid);
	const item* it = i >= 0 ? &sd->inventory.u.items_inventory[i] : nullptr;
	return auto_reply(tries, stop, why, ",\"refine\":" + std::to_string(it ? it->refine : -1) + ",\"grade\":" + std::to_string(it ? it->enchantgrade : -1)
		+ ",\"zeny\":" + std::to_string(sd->status.zeny) + ",\"dust\":" + std::to_string(pc_readaccountreg(sd, dust_reg())));
}

/// eauto <uid> <item> <linha> <máx.> <nível alvo> <1º sucesso 0|1> <piso de zeny> <piso de dust>
/// Sobe uma linha de encantamento da Forja; sem a linha na peça, a primeira tentativa a põe numa posição livre.
std::string auto_enchant(map_session_data* sd, std::istringstream& in) {
	uint64 uid = 0;
	t_itemid nameid = 0;
	int32 line = -1, max = 0, goal = 0, first = 0;
	int64 zfloor = 0, dfloor = 0;
	in >> uid >> nameid >> line >> max >> goal >> first >> zfloor >> dfloor;
	if (in.fail() || line < 0 || line >= LINES || max < 1)
		return "err|Pedido inválido.";
	max = std::min(max, AUTO_BATCH);
	if (!load_counts(g_enchant[line], { uid }))
		return "err|Não consegui ler os contadores; veja o log do servidor.";
	std::string tries, stop, why;
	int32 done = 0, level = 0;
	for (;;) {
		const int32 i = item_index_by_uid(sd, uid);
		const int32 piece = i >= 0 ? enchantable(sd->inventory.u.items_inventory[i], sd->inventory_data[i]) : KIND_NONE;
		if (piece == KIND_NONE || sd->inventory.u.items_inventory[i].nameid != nameid || !(ENCHANTS[line].kinds & 1 << piece)) {
			stop = "changed";
			break;
		}
		const item& it = sd->inventory.u.items_inventory[i];
		const item_data& id = *sd->inventory_data[i];
		int32 spot = -1;
		level = 0;
		std::string cards;
		for (int32 k = 0; k < MAX_SLOTS; ++k)
			cards += (k ? "." : "") + std::to_string(it.card[k]);
		for (int32 k = first_spot(id); k < MAX_SLOTS; ++k)
			if (const auto [l, n] = line_of(piece, it.card[k]); l == line) {
				spot = k;
				level = n;
			}
		if (level >= goal) {
			stop = "goal";
			break;
		}
		if (level >= MAX_ENCHANT) {
			stop = "max";
			break;
		}
		if (level + 1 > it.enchantgrade) {
			stop = "grade";
			break;
		}
		if (done >= max) {
			stop = "batch";
			break;
		}
		const s_step s = enchant_step(it, id, line, level + 1);
		if (stop = auto_floor(sd, s.zeny, s.dust, zfloor, dfloor); !stop.empty())
			break;
		std::ostringstream req;
		req << uid << ' ' << nameid << ' ' << cards << ' ' << spot << ' ' << line << ' ' << level + 1 << ' ' << s.failures << ' ' << s.chance << ' ' << s.dust << ' ' << s.zeny;
		std::istringstream one(req.str());
		const std::string r = enchant(sd, one, false);
		if (r.rfind("ok|", 0) != 0) {
			stop = "err";
			why = r.substr(r.find('|') + 1);
			break;
		}
		const bool hit = r.find("\"hit\":1") != std::string::npos;
		tries += (tries.empty() ? "[" : ",[") + std::to_string(level + 1) + "," + std::to_string(s.chance) + "," + (hit ? "1" : "0") + ",[]]";
		++done;
		if (hit && first) {
			stop = "first";
			level++;
			break;
		}
	}
	return auto_reply(tries, stop, why, ",\"level\":" + std::to_string(level) + ",\"zeny\":" + std::to_string(sd->status.zeny) + ",\"dust\":" + std::to_string(pc_readaccountreg(sd, dust_reg())));
}

/// Compras e trocas da aba Materiais, pelos preços dos NPCs: npc/re/merchants/refine.txt, barters/{refine,enchantgrade}.yml,
/// joalherias e mod eden-rework-2021. A ordem é a da janela; a primeira receita do item é a usada na compra em cadeia.
struct s_recipe {
	t_itemid item;
	uint32 zeny;
	struct { t_itemid id; int32 amount; } need[2];
};
constexpr s_recipe RECIPES[] = {
	{ 1000325, 100000, { { 1000323, 3 }, { 720, 1 } } },        // Etel Skyblue Jewel (D)
	{ 1000326, 200000, { { 1000323, 6 }, { 728, 1 } } },        // Etel Topaz (C)
	{ 1000327, 300000, { { 1000323, 10 }, { 719, 1 } } },       // Etel Violet Jewel (B)
	{ 1000328, 500000, { { 1000323, 15 }, { 1000321, 1 } } },   // Etel Amber (A)
	{ 1000323, 100000, { { 1000322, 5 } } },                    // Etel Stone
	{ 720, 6000, {} }, { 728, 4500, {} }, { 719, 6000, {} }, { 1000321, 45000, {} },
	{ 1010, 200, {} }, { 1011, 1000, {} },                      // Phracon, Emveretarcon
	{ 984, 0, { { 756, 5 } } }, { 984, 80000, {} },             // Oridecon
	{ 985, 0, { { 757, 5 } } }, { 985, 80000, {} },             // Elunium
	{ 6224, 50000, { { 984, 3 } } },                            // Bradium
	{ 6223, 50000, { { 985, 3 } } }, { 6223, 50000, { { 6090, 1 } } },  // Carnium
	{ 1000332, 10000, { { 1000322, 1 }, { 984, 1 } } },         // Etherdeocon
	{ 1000331, 10000, { { 1000322, 1 }, { 985, 1 } } },         // Ethernium
	{ 1000368, 50000, { { 1000322, 3 }, { 6224, 1 } } },        // Etel Bradium
	{ 1000370, 50000, { { 1000322, 3 }, { 6223, 1 } } },        // Etel Carnium
	{ 25729, 0, { { 25728, 20 } } }, { 25731, 0, { { 25730, 20 } } },  // Shadowdecon, Zelunium
};
constexpr int32 MAX_BUY = 10000;

/// Conta de uma compra: o que sai da mochila, o que falta e o zeny.
struct s_quote {
	std::map<t_itemid, int64> have, use, lack;
	int64 zeny = 0;
};
void quote(s_quote& q, const s_recipe& r, int64 n, bool chain) {
	q.zeny += r.zeny * n;
	for (const auto& need : r.need) {
		if (need.id == 0)
			continue;
		int64 rest = need.amount * n;
		const int64 take = std::min(q.have[need.id], rest);
		q.have[need.id] -= take;
		if (take > 0)
			q.use[need.id] += take;
		rest -= take;
		const s_recipe* next = nullptr;
		for (const s_recipe& other : RECIPES)
			if (chain && next == nullptr && other.item == need.id)
				next = &other;
		if (rest > 0 && next != nullptr)
			quote(q, *next, rest, chain);
		else if (rest > 0)
			q.lack[need.id] += rest;
	}
}

/// Motivo para não comprar; vazio = pode.
std::string refusal(map_session_data* sd, const s_recipe& r, int32 n, const s_quote& q, const std::map<t_itemid, int64>& bag) {
	const std::shared_ptr<item_data> id = item_db.find(r.item);
	if (id == nullptr)
		return "Item desconhecido.";
	if (!q.lack.empty())
		return "Faltam materiais.";
	if (q.zeny > static_cast<int64>(sd->status.zeny))
		return "Zeny insuficiente.";
	int64 weight = static_cast<int64>(sd->weight) + static_cast<int64>(id->weight) * n;
	for (const auto& [need, amount] : q.use)   // só o que sai da mochila alivia o peso; o da Kafra não estava nela
		if (const std::shared_ptr<item_data> data = item_db.find(need); data != nullptr)
			weight -= std::min(amount, bag.count(need) ? bag.at(need) : 0) * data->weight;
	if (weight > sd->max_weight)
		return "Peso demais para carregar.";
	const char add = pc_checkadditem(sd, r.item, n);
	if (add == CHKADDITEM_OVERAMOUNT || (add == CHKADDITEM_NEW && pc_inventoryblank(sd) < id->inventorySlotNeeded(n)))
		return "Sem espaço na mochila.";
	return "";
}

/// list: receitas e estoque. quote e buy: <receita> <quantidade> <cadeia>; buy repete zeny e estoque do item, e recusa se mudaram.
std::string shop(map_session_data* sd, std::istringstream& in, const std::string& verb) {
	std::map<t_itemid, int64> have, kafra;
	t_stock stock;
	for (const s_recipe& r : RECIPES) {
		stock[r.item] = {};
		for (const auto& need : r.need)
			if (need.id != 0)
				stock[need.id] = {};
	}
	size_t way = 0;
	int32 n = 0, chain = 0, src = SRC_BAG;
	int64 zeny = -1, current = -1;
	if (verb != "shop") {
		in >> way >> n >> chain;
		if (verb == "buy")
			in >> zeny >> current;
	}
	if (!in.fail())
		src = read_source(in);   // Kafra (#765): todas as páginas entram na conta e na troca
	read_stock(sd, stock, src != SRC_BAG);
	for (const auto& [id, s] : stock) {
		have[id] = s.bag;
		kafra[id] = s.kafra();
	}
	auto pairs = [](const std::map<t_itemid, int64>& list) {
		std::string out;
		for (const auto& [id, n] : list)
			out += (out.empty() ? "\"" : ",\"") + std::to_string(id) + "\":" + std::to_string(n);
		return "{" + out + "}";
	};
	if (verb == "shop") {
		std::string ways;
		for (const s_recipe& r : RECIPES) {
			ways += (ways.empty() ? "[" : ",[") + std::to_string(r.item) + "," + std::to_string(r.zeny) + ",[";
			for (const auto& need : r.need)
				if (need.id != 0)
					ways += (ways.back() == '[' ? "[" : ",[") + std::to_string(need.id) + "," + std::to_string(need.amount) + "]";
			ways += "]]";
		}
		return "ok|{\"ways\":[" + ways + "],\"have\":" + pairs(have) + ",\"kafra\":" + pairs(kafra) + ",\"zeny\":" + std::to_string(sd->status.zeny) + "}";
	}
	if (in.fail() || way >= std::size(RECIPES) || n < 1 || n > MAX_BUY)
		return "err|Quantidade inválida.";
	const s_recipe& r = RECIPES[way];
	auto price = [&](int32 amount) {
		s_quote q;
		q.have = have;
		if (src != SRC_BAG)
			for (const auto& [id, k] : kafra)
				q.have[id] += k;
		quote(q, r, amount, chain != 0);
		return q;
	};
	const s_quote q = price(n);
	const std::string why = refusal(sd, r, n, q, have);
	if (verb == "quote") {
		int32 low = 0, high = MAX_BUY;  // maior quantidade possível
		while (low < high) {
			const int32 mid = (low + high + 1) / 2;
			if (refusal(sd, r, mid, price(mid), have).empty())
				low = mid;
			else
				high = mid - 1;
		}
		return "ok|{\"zeny\":" + std::to_string(q.zeny) + ",\"use\":" + pairs(q.use) + ",\"lack\":" + pairs(q.lack) + ",\"max\":" + std::to_string(low) + ",\"ok\":" + (why.empty() ? "1" : "0") + "}";
	}
	if (zeny != q.zeny || current != have[r.item])
		return "err|O preço ou a mochila mudou. Nada foi gasto.";
	if (!why.empty())
		return "err|" + why + " Nada foi gasto.";
	const zeny_source_scope source("forge:buy");
	if (q.zeny > 0 && pc_payzeny(sd, static_cast<int32>(q.zeny), LOG_TYPE_BARTER) != 0)
		return "err|Zeny insuficiente. Nada foi gasto.";
	for (const auto& [id, amount] : q.use) {
		obs_workshop(*sd, "material", "buy", std::to_string(id), 1, -amount);
		t_taken from;
		take_stock(sd, id, amount, src, LOG_TYPE_BARTER, from);
	}
	item made = {};
	made.nameid = r.item;
	made.identify = 1;
	const bool added = pc_additem(sd, &made, n, LOG_TYPE_BARTER) == ADDITEM_SUCCESS;
	if (!added)
		ShowError("Midgard: compra de %d x %u (CID %u) paga e não entregue.\n", n, r.item, sd->status.char_id);
	s_event e;
	e.operation_id = new_operation_id("shop", sd->status.char_id);
	e.event_type = "forge.buy";
	e.source = MODULE;
	fill_actor(e, sd);
	e.payload = "{\"id\":" + std::to_string(r.item) + ",\"n\":" + std::to_string(n) + ",\"zeny\":" + std::to_string(q.zeny) + ",\"use\":" + pairs(q.use) + ",\"added\":" + (added ? "1}" : "0}");
	value_save(sd, std::move(e));
	return added ? "ok|" + std::to_string(n) : "err|O item não entrou na mochila; a compra ficou no log do servidor.";
}

/// Mapa de monstros que aceita teleporte. GM com permissão vai a qualquer um, como no @warp.
bool can_visit(map_session_data* sd, const std::string& name) {
	const int16 m = map_mapname2mapid(name.c_str());
	if (m < 0 || (map_getmapflag(m, MF_NOWARPTO) && !pc_has_permission(sd, PC_PERM_WARP_ANYWHERE)))
		return false;
	const uint16 index = map_id2index(m);
	for (const auto& [mob_id, list] : mob_spawn_data)
		for (const spawn_info& s : list)
			if (s.mapindex == index)
				return true;
	return false;
}

/// Onde caçar o item, por mapa, da maior para a menor chance média por abate (todos os monstros do mapa contam).
/// Drop de monstro já vem com as taxas do servidor e os bônus de drop do personagem (#167); drop de mapa (map_drops.yml) não usa essas taxas.
std::string sources(map_session_data* sd, std::istringstream& in) {
	t_itemid id = 0;
	in >> id;
	if (in.fail() || !item_db.exists(id))
		return "err|Item desconhecido.";
	struct s_mob {
		uint32 id, level, rate, qty;  // rate em 0,001%
		std::string name;
	};
	struct s_spot {
		uint64 sum = 0;  // chance × quantidade
		uint32 total = 0;
		std::vector<s_mob> mobs;
	};
	std::map<uint16, s_spot> spots;
	for (const auto& [mob_id, list] : mob_spawn_data) {
		const std::shared_ptr<s_mob_db> mob = mob_db.find(mob_id);
		if (mob == nullptr)
			continue;
		uint32 own = 0;
		for (const auto& d : mob->dropitem)
			if (d != nullptr && d->nameid == id)
				own = std::max<uint32>(own, static_cast<uint32>(drop_with_bonus(sd, mob, d->rate)) * 10);  // com os bônus do personagem, como o @mobinfo (#167)
		std::map<uint16, uint32> here;  // o mesmo monstro pode ter vários spawns no mapa
		for (const spawn_info& s : list)
			here[s.mapindex] += s.qty;
		for (const auto& [index, qty] : here) {
			uint32 rate = own;
			const int16 m = map_mapindex2mapid(index);
			const std::shared_ptr<s_map_drops> drops = m >= 0 ? map_drop_db.find(m) : nullptr;
			if (drops != nullptr) {
				for (const auto& [k, d] : drops->globals)
					if (d->nameid == id)
						rate += d->rate;
				const auto extra = drops->specific.find(mob_id);
				if (extra != drops->specific.end())
					for (const auto& [k, d] : extra->second)
						if (d->nameid == id)
							rate += d->rate;
			}
			s_spot& spot = spots[index];
			spot.total += qty;
			if (rate == 0)
				continue;
			rate = std::min<uint32>(rate, 100000);
			spot.sum += static_cast<uint64>(rate) * qty;
			std::string name;
			for (const char c : std::string(mob->jname.c_str()))  // sem os zeros de preenchimento
				name += static_cast<unsigned char>(c) < 0x20 || static_cast<unsigned char>(c) > 0x7e || c == '"' || c == '\\' ? '?' : c;
			spot.mobs.push_back({ mob_id, mob->lv, rate, qty, name });
		}
	}
	std::vector<std::pair<uint64, uint16>> order;
	for (const auto& [index, spot] : spots)
		if (spot.sum > 0 && spot.total >= 10)  // sala de chefe não é lugar de farm
			order.emplace_back(spot.sum / spot.total, index);
	std::sort(order.begin(), order.end(), [](const auto& a, const auto& b) { return a.first != b.first ? a.first > b.first : a.second < b.second; });
	// Os 12 melhores no geral e os 12 melhores para o nível do personagem.
	std::string out;
	int32 all = 0, fit = 0;
	for (const auto& [chance, index] : order) {
		s_spot& spot = spots[index];
		uint64 levels = 0, count = 0;
		for (const s_mob& m : spot.mobs) {
			levels += static_cast<uint64>(m.level) * m.qty;
			count += m.qty;
		}
		const bool near_level = levels / count <= sd->status.base_level + NEAR_LEVEL;
		if (!(all < 12 || (near_level && fit < 15)))
			continue;
		++all;
		fit += near_level ? 1 : 0;
		std::sort(spot.mobs.begin(), spot.mobs.end(), [](const s_mob& a, const s_mob& b) { return static_cast<uint64>(a.rate) * a.qty > static_cast<uint64>(b.rate) * b.qty; });
		std::string mobs;
		for (size_t k = 0; k < spot.mobs.size() && k < 8; ++k) {
			const s_mob& m = spot.mobs[k];
			mobs += (k ? ",[" : "[") + std::to_string(m.id) + "," + std::to_string(m.level) + "," + std::to_string(m.rate) + "," + std::to_string(m.qty) + ",\"" + m.name + "\"]";
		}
		const std::string name = mapindex_id2name(index);
		out += (out.empty() ? "[\"" : ",[\"") + name + "\"," + std::to_string(chance) + "," + std::to_string(spot.total) + (can_visit(sd, name) ? ",1,[" : ",0,[") + mobs + "]]";
	}
	int32 have = 0;
	for (int32 i = 0; i < MAX_INVENTORY; ++i)
		if (sd->inventory.u.items_inventory[i].nameid == id)
			have += sd->inventory.u.items_inventory[i].amount;
	return "ok|{\"spots\":[" + out + "],\"have\":" + std::to_string(have) + ",\"level\":" + std::to_string(sd->status.base_level) + "}";
}

std::string settings() {
	std::string now, def;
	for (const char* name : { "base", "inc", "dust", "ore", "tier", "tzeny", "tdust", "tore", "gmin", "gbase", "ginc", "gjewel", "gdust", "gzeny",
		"gk1a", "gk1b", "gk2a", "gk2b", "gk3a", "gk3b", "gk4a", "gk5a", "gk5b", "gk6a", "gk7a", "ebase", "einc", "edust", "ezeny", "eremove", "opick", "opickz", "oroll", "orollz", "oup", "oremove" })
		for (int32 n = 1; n <= MAX_REFINE; ++n) {
			const std::string key = std::string(name) + "_" + std::to_string(n);
			int64 fallback = 0, low = 0, high = 0;
			if (!known_key(key, fallback, low, high))
				continue;
			now += (now.empty() ? "\"" : ",\"") + key + "\":" + std::to_string(cfg(name, n));
			def += (def.empty() ? "\"" : ",\"") + key + "\":" + std::to_string(fallback);
		}
	std::string native;
	const struct { const char* name; e_refine_type type; uint16 level; } groups[] = { { "armor1", REFINE_TYPE_ARMOR, 1 }, { "armor2", REFINE_TYPE_ARMOR, 2 },
		{ "weapon4", REFINE_TYPE_WEAPON, 4 }, { "weapon5", REFINE_TYPE_WEAPON, 5 }, { "shadow", REFINE_TYPE_SHADOW_ARMOR, 1 } };
	for (const auto& g : groups) {
		const std::shared_ptr<s_refine_info> info = refine_db.find(g.type);
		const std::shared_ptr<s_refine_levels_info> levels = info != nullptr ? rathena::util::umap_find(info->levels, g.level) : nullptr;
		native += (native.empty() ? "\"" : ",\"") + std::string(g.name) + "\":[";
		for (uint16 n = 0; n < MAX_REFINE; ++n) {
			const std::shared_ptr<s_refine_level_info> step = levels != nullptr ? rathena::util::umap_find(levels->levels, n) : nullptr;
			const std::shared_ptr<s_refine_cost> cost = step != nullptr ? rathena::util::umap_find(step->costs, static_cast<uint16>(REFINE_COST_NORMAL)) : nullptr;
			native += (n ? "," : "") + std::to_string(cost != nullptr ? cost->zeny : 0);
		}
		native += "]";
	}
	return "ok|{\"now\":{" + now + "},\"def\":{" + def + "},\"native\":{" + native + "}}";
}

std::string change_settings(map_session_data* sd, std::istringstream& in) {
	std::string text, part;
	in >> text;
	std::vector<std::pair<std::string, int64>> changes;
	std::istringstream parts(text);
	while (std::getline(parts, part, ',')) {
		const size_t eq = part.find('=');
		int64 fallback = 0, low = 0, high = 0;
		if (eq == std::string::npos || !known_key(part.substr(0, eq), fallback, low, high))
			return "err|Ajuste desconhecido. Nada foi salvo.";
		const std::string number = part.substr(eq + 1);
		const int64 value = number.empty() || number.size() > 9 || number.find_first_not_of("0123456789") != std::string::npos ? -1 : std::atoll(number.c_str());
		if (value < low || value > high)
			return "err|Valor fora do limite em " + part.substr(0, eq) + " (" + std::to_string(low) + " a " + std::to_string(high) + "). Nada foi salvo.";
		changes.emplace_back(part.substr(0, eq), value);
	}
	if (changes.empty())
		return "err|Nenhum ajuste recebido.";
	const std::string by = "gm:" + std::to_string(sd->status.char_id);
	for (const auto& [key, value] : changes)
		if (config_int(MODULE, key.c_str(), -1) != value && !set_config_int(MODULE, key.c_str(), value, by.c_str()))
			return "err|Não consegui salvar " + key + "; veja o log do servidor.";
	if (sd->state.active)
		status_calc_pc(sd, SCO_NONE);  // bônus de grade podem ter mudado
	return "ok|" + std::to_string(changes.size());
}

}  // namespace

int32 forge_ui(const int32 fd, map_session_data* sd, const char* message) {
	if (sd == nullptr || message == nullptr)
		return -1;
	std::istringstream in(message);
	std::string req, verb, out;
	in >> req >> verb;
	if (in.fail() || req.size() > 15 || req.find_first_not_of("0123456789") != std::string::npos)
		return -1;
	if (!enabled(MODULE))
		out = "err|A Forja está desligada. Ligue com @midgard enable refine.";
	else if (!sd->vars_ok || population_engine_is_population_pc(sd->id))
		out = "err|Personagem ainda carregando.";
	else if (verb == "list")
		out = list(sd, read_source(in));
	else if (verb == "bonus") {
		t_itemid id = 0;
		in >> id;
		const std::shared_ptr<item_data> data = in.fail() ? nullptr : item_db.find(id);
		const int32 kind = data != nullptr ? kind_of(*data) : KIND_NONE;
		out = "ok|{\"kind\":" + std::to_string(kind) + ",\"values\":" + (kind != KIND_NONE ? bonus_json(kind) : "[]") + "}";
	} else if (verb == "src")
		out = sources(sd, in);
	else if (verb == "plan")
		out = plan(sd, in);
	else if (verb == "elist")
		out = enchant_list(sd);
	else if (verb == "oget")
		out = official_get(sd, in);
	else if (verb == "shop" || verb == "quote")
		out = shop(sd, in, verb);
	else if (verb == "cfg" || verb == "cfgset")
		out = pc_get_group_level(sd) < ADMIN ? "err|Só para administradores." : verb == "cfg" ? settings() : change_settings(sd, in);
	else if (pc_cant_act(sd) || pc_isdead(sd) || sd->mail.item[0].nameid != 0)
		out = "err|Feche loja, troca, correio ou conversa com NPC. Nada foi gasto.";
	if (out.empty() && verb == "go") {
		std::string name;
		in >> name;
		if (map_getmapflag(sd->m, MF_NOWARP) && !pc_has_permission(sd, PC_PERM_WARP_ANYWHERE))
			out = "err|Não é possível se teleportar deste mapa.";
		else if (!can_visit(sd, name))
			out = "err|Esse mapa não aceita teleporte.";
		else {
			ui_reply(fd, req.c_str(), "ok|1");  // antes: a troca de mapa pode engolir a resposta
			if (pc_setpos(sd, map_id2index(map_mapname2mapid(name.c_str())), 0, 0, CLR_TELEPORT) != SETPOS_OK)
				clif_displaymessage(fd, "Forja: não foi possível teleportar.");
			return 0;
		}
	} else if (out.empty())
		out = verb == "auto" ? auto_refine(sd, in) : verb == "eauto" ? auto_enchant(sd, in) : verb == "buy" ? shop(sd, in, verb) : verb == "otry" || verb == "orem" ? official(sd, in, verb == "orem") : verb == "etry" || verb == "erem" ? enchant(sd, in, verb == "erem") : verb == "try" || verb == "gtry" ? attempt(sd, in, verb == "gtry") : "err|Pedido desconhecido.";
	ui_reply(fd, req.c_str(), out);
	return 0;
}

void forge_bonus(map_session_data& sd) {
	if (!enabled(MODULE))
		return;
	for (int32 i = 0; i < EQI_MAX; ++i) {
		const int16 index = sd.equip_index[i];
		if (index < 0 || i == EQI_AMMO || sd.inventory_data[index] == nullptr || pc_is_same_equip_index(static_cast<equip_index>(i), sd.equip_index, index))
			continue;
		const item_data& id = *sd.inventory_data[index];
		const int32 grade = std::min<int32>(sd.inventory.u.items_inventory[index].enchantgrade, MAX_ENCHANTGRADE);
		if (grade == 0 || (!pc_has_permission(&sd, PC_PERM_USE_ALL_EQUIPMENT) && itemdb_isNoEquip(sd.inventory_data[index], sd.m)))
			continue;
		const int32 kind = kind_of(id);
		if (kind == KIND_NONE)
			continue;
		const int32 a = bonus(kind, 0, grade), b = bonus(kind, 1, grade);
		switch (kind) {
			case KIND_WEAPON:
				give_bonus(sd, "forge", SP_ATK_RATE, a);
				give_bonus(sd, "forge", SP_HIT, b);
				break;
			case KIND_MAGIC:
				give_bonus(sd, "forge", SP_MATK_RATE, a);
				give_bonus(sd, "forge", SP_VARCASTRATE, -b);
				break;
			case KIND_ARMOR:
				give_bonus(sd, "forge", SP_MAXHPRATE, a);
				give_bonus(sd, "forge", SP_DEF1, b);
				break;
			case KIND_SHIELD:
				give_bonus(sd, "forge", SP_NEAR_ATK_DEF, a);
				give_bonus(sd, "forge", SP_LONG_ATK_DEF, a);
				give_bonus(sd, "forge", SP_MAGIC_ATK_DEF, a);
				break;
			case KIND_GARMENT:
				give_bonus2(sd, "forge", SP_SUBELE, ELE_ALL, a);
				give_bonus(sd, "forge", SP_FLEE1, b);
				break;
			case KIND_SHOES:
				give_bonus(sd, "forge", SP_MAXHPRATE, a);
				give_bonus(sd, "forge", SP_MAXSPRATE, a);
				break;
			case KIND_HEAD:
				give_bonus(sd, "forge", SP_ALL_STATS, a);
				break;
		}
	}
}

void forge_final() {
	g_refine.clear();
	g_grade.clear();
	for (t_counts& c : g_enchant)
		c.clear();
}

}  // namespace midgard
