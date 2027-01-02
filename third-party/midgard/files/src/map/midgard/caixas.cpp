// Midgard -- Caixas do épico 50. Ver caixas.hpp.

#include "caixas.hpp"

#include <algorithm>
#include <cstdlib>
#include <cstring>
#include <ctime>
#include <map>
#include <set>
#include <unordered_map>
#include <sstream>
#include <string>
#include <vector>

#include <common/random.hpp>
#include <common/showmsg.hpp>
#include <common/sql.hpp>

#include "../cashshop.hpp"
#include "../clif.hpp"
#include "../itemdb.hpp"
#include "../log.hpp"
#include "../map.hpp"
#include "../mob.hpp"
#include "../pc.hpp"
#include "../pc_groups.hpp"
#include "../population_engine.hpp"
#include "../script.hpp"
#include "affix_rule.hpp"
#include "banco.hpp"
#include "caixas_jogo.hpp"
#include "efeitos.hpp"
#include "ferreiro.hpp"
#include "caixas_seed.hpp"
#include "cashshop_seed.hpp"
#include "caixas_fora_seed.hpp"
#include "itemedit.hpp"
#include "item_guard.hpp"
#include "midgard.hpp"
#include "observatory.hpp"
#include "treino.hpp"

namespace midgard {

namespace {

constexpr const char* MODULE = "caixas";
constexpr int32 GM_LEVEL = 99;
constexpr size_t PAGE = 200;
constexpr size_t MAX_IDS = 1000;  ///< por pedido: pela ponte por pacote (#776) a janela manda até 1.000; pelo chat (254 bytes), 20
constexpr int32 RULE = -1;
constexpr int32 MAX_WEIGHT = 1000000;

const char* const BOXES[] = { "t1", "t2", "t3", "t4", "t5", "t6", "arsenal", "relicario", "cos_comum", "cos_raro", "shadow" };

struct s_row {
	int32 item = 0;
	int32 weight = 1000;  ///< RULE = regra de nível
	bool active = true;
	int32 qmin = 1, qmax = 1;  ///< quantidade que sai (só item que empilha, #943)
};
constexpr int32 MAX_QTY = 1000;
std::map<std::string, std::vector<s_row>> g_pool;
bool g_loaded = false;

/// Item da loja de cash. state: 0 = automático (sai se tem motivo e loja_tirar), 1 = mantido à mão, 2 = tirado à mão.
struct s_cash {
	int32 tab = 0, item = 0, price = 1, state = 0;
	std::string why;  ///< "" | nova | arpg | pacote | encanta
	bool added = false;  ///< incluído pela janela (não está na lista padrão)
};
std::vector<s_cash> g_cash;
std::set<int32> g_cash_shown;  ///< o que está à venda agora (Reciclagem #713, Gacha)
constexpr int32 CASH_TABS = 8;  ///< New..Other (Sale fica com o rAthena)
constexpr size_t CASH_PAGE = 150;

/// Abas da janela Cash Shop nova (#681): o GM cria, renomeia, ordena e escolhe o ícone; cada item tem uma aba (ou nenhuma =
/// "Sem aba", só em Tudo). Nome guardado como encodeURIComponent (o pedido de chat não leva acento nem espaço).
struct s_cat {
	int32 id = 0;
	std::string name;
	int32 icon = 0, ord = 0;
};
std::vector<s_cat> g_cats;                    ///< na ordem do GM (ord)
std::unordered_map<int32, int32> g_item_cat;  ///< item -> aba
uint32 g_loja_ver = 0;                        ///< muda a cada mudança da loja ou das abas: a janela só baixa a lista de novo quando muda

/// Chave de config, padrão e limites. Chances em 0,001%.
struct s_key {
	const char* key;
	int64 def, lo, hi;
};
const s_key KEYS[] = {
	{ "arpg", 1, 0, 1 },  // 1 = Caixas ARPG caem por aqui (#697; o drop do mod é desligado pelo apply-arpg-caixas.py); 0 = não caem
	{ "semcos", 1, 0, 1 }, { "semshadow", 1, 0, 1 },
	{ "ars_on", 1, 0, 1 }, { "ars_rate", 100, 0, 100000 }, { "ars_mob", 100, 1, 999 }, { "ars_abaixo", 50, 0, 999 },
	{ "ars_l1", 240, 1, 999 }, { "ars_l2", 260, 1, 999 }, { "ars_w0", 1000, 0, MAX_WEIGHT }, { "ars_w1", 500, 0, MAX_WEIGHT },
	{ "ars_w2", 250, 0, MAX_WEIGHT }, { "ars_afixo", 1, 0, 1 },
	{ "rel_on", 1, 0, 1 }, { "rel_rate", 100, 0, 100000 }, { "rel_mob", 100, 1, 999 }, { "rel_abaixo", 50, 0, 999 },
	{ "rel_l1", 240, 1, 999 }, { "rel_l2", 260, 1, 999 }, { "rel_w0", 1000, 0, MAX_WEIGHT }, { "rel_w1", 500, 0, MAX_WEIGHT },
	{ "rel_w2", 250, 0, MAX_WEIGHT }, { "rel_afixo", 1, 0, 1 },
	{ "cos_on", 1, 0, 1 }, { "cos_rate", 20, 0, 100000 }, { "cos_mob", 100, 1, 999 }, { "cos_raro", 20, 0, 100 }, { "cos_modo", 0, 0, 1 },
	// Loja de cash (fase 4, #698): tirar o que vem nas caixas, pontos, vendedor e Gacha (NPCs em patches/caixas/server/npc/loja.txt).
	{ "loja_tirar", 1, 0, 1 }, { "loja_ini_on", 1, 0, 1 }, { "loja_ini", 250, 0, 1000000 },
	{ "loja_tempo_on", 1, 0, 1 }, { "loja_tempo_min", 10, 1, 1440 }, { "loja_tempo_pts", 15, 0, 1000000 },
	{ "loja_abate_on", 1, 0, 1 }, { "loja_abate_n", 100, 1, 100000 }, { "loja_abate_pts", 15, 0, 1000000 },
	{ "loja_teto", 0, 0, 100000000 }, { "loja_aviso", 1, 0, 1 },
	{ "loja_p1", 15, 0, 1000000 }, { "loja_z1", 300000, 0, MAX_ZENY }, { "loja_p2", 150, 0, 1000000 }, { "loja_z2", 3000000, 0, MAX_ZENY },
	{ "loja_p3", 1500, 0, 1000000 }, { "loja_z3", 30000000, 0, MAX_ZENY },
	{ "gacha_zeny", 200000, 0, MAX_ZENY }, { "gacha_pts", 30, 0, 1000000 }, { "gacha_cupom", 3, 0, 1000 },
	{ "sha_on", 1, 0, 1 }, { "sha_rate", 50, 0, 100000 }, { "sha_mob", 100, 1, 999 },
	// Caixas ARPG (valem com arpg=1): ligada, chance e faixa principal, chance e faixa secundária.
	{ "t1_on", 1, 0, 1 }, { "t1_r", 2000, 0, 100000 }, { "t1_a", 1, 1, 999 }, { "t1_b", 30, 1, 999 }, { "t1_s", 1000, 0, 100000 }, { "t1_c", 31, 1, 999 }, { "t1_d", 99, 1, 999 },
	{ "t2_on", 1, 0, 1 }, { "t2_r", 2000, 0, 100000 }, { "t2_a", 31, 1, 999 }, { "t2_b", 60, 1, 999 }, { "t2_s", 1000, 0, 100000 }, { "t2_c", 61, 1, 999 }, { "t2_d", 99, 1, 999 },
	{ "t3_on", 1, 0, 1 }, { "t3_r", 2000, 0, 100000 }, { "t3_a", 61, 1, 999 }, { "t3_b", 99, 1, 999 }, { "t3_s", 1000, 0, 100000 }, { "t3_c", 100, 1, 999 }, { "t3_d", 150, 1, 999 },
	{ "t4_on", 1, 0, 1 }, { "t4_r", 1500, 0, 100000 }, { "t4_a", 100, 1, 999 }, { "t4_b", 150, 1, 999 }, { "t4_s", 900, 0, 100000 }, { "t4_c", 151, 1, 999 }, { "t4_d", 250, 1, 999 },
	{ "t5_on", 1, 0, 1 }, { "t5_r", 1000, 0, 100000 }, { "t5_a", 151, 1, 999 }, { "t5_b", 200, 1, 999 }, { "t5_s", 500, 0, 100000 }, { "t5_c", 201, 1, 999 }, { "t5_d", 250, 1, 999 },
	{ "t6_on", 1, 0, 1 }, { "t6_r", 500, 0, 100000 }, { "t6_a", 200, 1, 999 }, { "t6_b", 250, 1, 999 }, { "t6_s", 0, 0, 100000 }, { "t6_c", 0, 0, 999 }, { "t6_d", 0, 0, 999 },
};

/// Caixa criada no Editor de itens (#943) ou do jogo assumida (#1163): a chave da lista é o ID do item, em texto. 0 = não é uma.
uint32 own_box(const std::string& b) {
	if (b.empty() || b.size() > 7 || b[0] == '0' || b.find_first_not_of("0123456789") != std::string::npos)
		return 0;
	const uint32 id = static_cast<uint32>(std::strtoul(b.c_str(), nullptr, 10));
	return itemedit_is_box(id) ? id : 0;
}
/// Regras de cada caixa criada, na config como as das outras: n<ID>_on, _rate, _mob, _afixo (0 sem, 1-6 = T1-T6) e _classe.
const s_key OWN_KEYS[] = { { "_on", 0, 0, 1 }, { "_rate", 100, 0, 100000 }, { "_mob", 100, 1, 999 }, { "_afixo", 0, 0, 6 }, { "_classe", 0, 0, 1 } };

const s_key* find_key(const std::string& k) {
	for (const s_key& s : KEYS)
		if (k == s.key)
			return &s;
	static std::map<std::string, s_key> own;  // o nó do mapa não muda de lugar: `key` aponta para o texto dele
	const size_t cut = k.find('_');
	if (k[0] != 'n' || cut == std::string::npos || own_box(k.substr(1, cut - 1)) == 0)
		return nullptr;
	for (const s_key& s : OWN_KEYS)
		if (k.compare(cut, std::string::npos, s.key) == 0) {
			const auto it = own.emplace(k, s).first;
			it->second.key = it->first.c_str();
			return &it->second;
		}
	return nullptr;
}
/// Valores guardados até a config mudar (config_version): o gancho por abate lê ~14 chaves (#DESEMPENHO "texto derivado em gancho quente").
int64 cfg(const char* key) {
	static std::unordered_map<std::string, int64> cache;
	static uint32 version = static_cast<uint32>(-1);
	if (version != config_version()) {
		cache.clear();
		version = config_version();
	}
	const auto it = cache.find(key);
	if (it != cache.end())
		return it->second;
	const s_key* s = find_key(key);
	const int64 v = config_int(MODULE, key, s != nullptr ? s->def : 0);
	if (s != nullptr)  // caixa que ainda não existe não fica com o padrão errado guardado
		cache.emplace(key, v);
	return v;
}
int64 cfg(const std::string& key) { return cfg(key.c_str()); }
bool active() { return ready() && config_int(MODULE, "enabled", 1) != 0; }
bool is_box(const std::string& b) {
	for (const char* x : BOXES)
		if (b == x)
			return true;
	return own_box(b) != 0;
}
/// As fixas e as criadas.
std::vector<std::string> all_boxes() {
	std::vector<std::string> out(std::begin(BOXES), std::end(BOXES));
	for (const s_own_box& b : itemedit_boxes())
		out.push_back(std::to_string(b.id));
	return out;
}
bool is_tier(const std::string& b) { return b.size() == 2 && b[0] == 't' && b[1] >= '1' && b[1] <= '6'; }
bool by_rule(const std::string& b) { return b == "arsenal" || b == "relicario"; }
std::string prefix(const std::string& b) { return b == "arsenal" ? "ars" : "rel"; }

// ------------------------------------------------------------------ banco

bool sql(const std::string& q) {
	if (SQL_ERROR == Sql_QueryStr(mmysql_handle, q.c_str())) {
		Sql_ShowDebug(mmysql_handle);
		return false;
	}
	return true;
}

/// Lista padrão da caixa (caixas_seed.hpp).
std::vector<s_row> seed_of(const std::string& box) {
	std::vector<s_row> out;
	for (const s_caixas_seed_row& r : CAIXAS_SEED)
		if (box == r.box)
			out.push_back({ r.item, r.weight, true });
	return out;
}

/// Troca a lista inteira numa transação: falhou no meio, o banco fica como estava.
bool write_box(const std::string& box, const std::vector<s_row>& rows) {
	if (!sql("START TRANSACTION"))
		return false;
	if (!sql("DELETE FROM `midgard_caixas_item` WHERE `box` = '" + box + "'")) {
		sql("ROLLBACK");
		return false;
	}
	for (size_t k = 0; k < rows.size(); k += 250) {
		std::string q = "INSERT INTO `midgard_caixas_item` (`box`, `item_id`, `weight`, `active`, `qmin`, `qmax`) VALUES ";
		for (size_t i = k; i < std::min(rows.size(), k + 250); ++i)
			q += std::string(i > k ? "," : "") + "('" + box + "'," + std::to_string(rows[i].item) + "," + std::to_string(rows[i].weight) + ","
				+ (rows[i].active ? "1" : "0") + "," + std::to_string(rows[i].qmin) + "," + std::to_string(rows[i].qmax) + ")";
		if (!sql(q)) {
			sql("ROLLBACK");
			return false;
		}
	}
	return sql("COMMIT");
}

bool write_row(const std::string& box, const s_row& r) {
	return sql("INSERT INTO `midgard_caixas_item` (`box`, `item_id`, `weight`, `active`, `qmin`, `qmax`) VALUES ('" + box + "'," + std::to_string(r.item) + ","
		+ std::to_string(r.weight) + "," + (r.active ? "1" : "0") + "," + std::to_string(r.qmin) + "," + std::to_string(r.qmax)
		+ ") ON DUPLICATE KEY UPDATE `weight` = VALUES(`weight`), `active` = VALUES(`active`), `qmin` = VALUES(`qmin`), `qmax` = VALUES(`qmax`)");
}

constexpr int32 MAX_PRICE = 1000000;
/// À venda: item existe no item_db, preço válido e (mantido à mão, ou automático sem motivo para sair).
bool cash_shown(const s_cash& c) {
	if (c.price < 1 || c.price > MAX_PRICE || item_db.find(static_cast<t_itemid>(c.item)) == nullptr)
		return false;
	return c.state == 1 || (c.state == 0 && !(cfg("loja_tirar") != 0 && !c.why.empty()));
}

uint32 g_shop_version = static_cast<uint32>(-1);  ///< config_version() da última montagem
size_t g_shop_items = 0;                         ///< itens montados (se o rAthena recarregar a loja, o número muda)

/// Monta as abas New..Other do cash_shop_db do rAthena com o que está à venda. O rAthena manda a lista uma vez por login
/// (status.cashshop_sent): ao mudar, todo jogador online volta a receber a lista no próximo pedido do client.
void apply_shop() {
	g_cash_shown.clear();
	g_shop_items = 0;
	for (int32 t = 0; t < CASH_TABS; ++t) {
		std::shared_ptr<s_cash_item_tab> tab = cash_shop_db.find(static_cast<uint16>(t));
		if (tab == nullptr) {
			tab = std::make_shared<s_cash_item_tab>();
			tab->tab = static_cast<e_cash_shop_tab>(t);
			cash_shop_db.put(static_cast<uint16>(t), tab);
		}
		tab->items.clear();
		for (const s_cash& c : g_cash) {
			if (c.tab != t || !cash_shown(c) || item_db.find(static_cast<t_itemid>(c.item)) == nullptr)
				continue;
			auto it = std::make_shared<s_cash_item>();
			it->nameid = static_cast<t_itemid>(c.item);
			it->price = static_cast<uint32>(c.price);
			tab->items.push_back(it);
			g_cash_shown.insert(c.item);
			++g_shop_items;
		}
	}
	g_shop_version = config_version();
	++g_loja_ver;
	s_mapiterator* iter = mapit_getallusers();
	for (map_session_data* pl = (map_session_data*)mapit_first(iter); mapit_exists(iter); pl = (map_session_data*)mapit_next(iter))
		pl->status.cashshop_sent = false;
	mapit_free(iter);
}

/// A loja montada ainda vale? Remonta se a config mudou por fora da janela (@midgard set) ou se o rAthena recarregou
/// a loja (@reloadcashdb, @reloaditemdb), que volta ao item_cash.yml.
void ensure_shop() {
	if (!g_loaded)
		return;
	size_t n = 0;
	for (int32 t = 0; t < CASH_TABS; ++t)
		if (std::shared_ptr<s_cash_item_tab> tab = cash_shop_db.find(static_cast<uint16>(t)); tab != nullptr)
			n += tab->items.size();
	if (g_shop_version != config_version() || n != g_shop_items)
		apply_shop();
}

std::string sql_str(const std::string& in) {
	std::string out(in.size() * 2 + 1, '\0');
	out.resize(Sql_EscapeStringLen(mmysql_handle, &out[0], in.c_str(), in.size()));
	return out;
}

bool write_cash(const s_cash& c) {
	return sql("INSERT INTO `midgard_caixas_cash` (`tab`, `item_id`, `price`, `state`, `why`, `added`) VALUES (" + std::to_string(c.tab) + ","
		+ std::to_string(c.item) + "," + std::to_string(c.price) + "," + std::to_string(c.state) + ",'" + sql_str(c.why) + "'," + (c.added ? "1" : "0")
		+ ") ON DUPLICATE KEY UPDATE `price` = VALUES(`price`), `state` = VALUES(`state`), `added` = VALUES(`added`)");
}

/// Troca as linhas padrão de uma aba (-1 = todas) pela lista de caixas_seed.hpp, numa transação. As incluídas à mão saem.
bool seed_cash(int32 tab) {
	if (!sql("START TRANSACTION"))
		return false;
	bool ok = sql(tab < 0 ? "DELETE FROM `midgard_caixas_cash`" : "DELETE FROM `midgard_caixas_cash` WHERE `tab` = " + std::to_string(tab));
	std::string q;
	size_t n = 0;
	for (const s_caixas_cash_row& r : CAIXAS_CASH) {
		if (!ok || (tab >= 0 && r.tab != tab))
			continue;
		q += std::string(q.empty() ? "" : ",") + "(" + std::to_string(r.tab) + "," + std::to_string(r.item) + "," + std::to_string(r.price) + ",0,'" + r.why + "',0)";
		if (++n % 200 == 0) {
			ok = sql("INSERT IGNORE INTO `midgard_caixas_cash` (`tab`, `item_id`, `price`, `state`, `why`, `added`) VALUES " + q);
			q.clear();
		}
	}
	if (ok && !q.empty())
		ok = sql("INSERT IGNORE INTO `midgard_caixas_cash` (`tab`, `item_id`, `price`, `state`, `why`, `added`) VALUES " + q);
	if (!ok) {
		sql("ROLLBACK");
		return false;
	}
	return sql("COMMIT");
}

/// false = a consulta falhou (nada é semeado por cima: as edições do GM ficam no banco).
bool read_cash() {
	g_cash.clear();
	if (SQL_ERROR == Sql_QueryStr(mmysql_handle, "SELECT `tab`, `item_id`, `price`, `state`, `why`, `added` FROM `midgard_caixas_cash` ORDER BY `tab`, `item_id`")) {
		Sql_ShowDebug(mmysql_handle);
		return false;
	}
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		char* d[6];
		for (int32 i = 0; i < 6; ++i)
			Sql_GetData(mmysql_handle, i, &d[i], nullptr);
		g_cash.push_back({ std::atoi(d[0]), std::atoi(d[1]), std::atoi(d[2]), std::atoi(d[3]), d[4] ? d[4] : "", std::atoi(d[5]) != 0 });
	}
	Sql_FreeResult(mmysql_handle);
	return true;
}

/// Loja: primeira vez (ou tabela vazia) recebe o catálogo padrão; depois monta o cash_shop_db.
void load_cash() {
	if (!read_cash()) {
		ShowError("Midgard caixas: não consegui ler a loja de cash; ela fica como o rAthena carregou.\n");
		return;
	}
	if (g_cash.empty() && config_int(MODULE, "seed_loja", 0) == 0 && seed_cash(-1))
		read_cash();
	if (!g_cash.empty() && config_int(MODULE, "seed_loja", 0) == 0)
		set_config_int(MODULE, "seed_loja", 1, "caixas");
	// Correção de 2026-12-15 (review): equipamento da loja que não estava em caixa nenhuma (Fifth Element, Valkyrie Curse
	// Bright) foi para o Relicário e ganhou motivo para sair. Uma vez: o motivo da lista padrão vale nas linhas automáticas.
	// 2027-01-01 (#1827): os encantamentos saem com a chegada do Encantador. O que o GM manteve ou tirou à mão fica como está.
	for (const char* fix : { "fix_loja_why", "fix_loja_encanta" }) {
		if (config_int(MODULE, fix, 0) != 0)
			continue;
		for (s_cash& c : g_cash)
			for (const s_caixas_cash_row& r : CAIXAS_CASH)
				if (r.tab == c.tab && r.item == c.item && !c.added && c.why != r.why) {
					c.why = r.why;
					sql("UPDATE `midgard_caixas_cash` SET `why` = '" + sql_str(c.why) + "' WHERE `tab` = " + std::to_string(c.tab) + " AND `item_id` = " + std::to_string(c.item));
				}
		set_config_int(MODULE, fix, 1, "caixas");
	}
	apply_shop();
	ShowStatus("Midgard caixas: loja de cash com %u itens, %u à venda.\n", static_cast<uint32>(g_cash.size()), static_cast<uint32>(g_cash_shown.size()));
}

/// Abas da Cash Shop nova (#681). Tabela vazia e nunca semeada: recebe as abas padrão (cashshop_seed.hpp, as da prévia aprovada).
bool read_cats() {
	g_cats.clear();
	g_item_cat.clear();
	if (SQL_ERROR == Sql_QueryStr(mmysql_handle, "SELECT `id`, `name`, `icon`, `ord` FROM `midgard_caixas_cashcat` ORDER BY `ord`, `id`")) {
		Sql_ShowDebug(mmysql_handle);
		return false;
	}
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		char* d[4];
		for (int32 i = 0; i < 4; ++i)
			Sql_GetData(mmysql_handle, i, &d[i], nullptr);
		g_cats.push_back({ std::atoi(d[0]), d[1] ? d[1] : "", std::atoi(d[2]), std::atoi(d[3]) });
	}
	Sql_FreeResult(mmysql_handle);
	if (SQL_ERROR == Sql_QueryStr(mmysql_handle, "SELECT `item_id`, `cat` FROM `midgard_caixas_cashitem`")) {
		Sql_ShowDebug(mmysql_handle);
		return false;
	}
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		char *a, *b;
		Sql_GetData(mmysql_handle, 0, &a, nullptr);
		Sql_GetData(mmysql_handle, 1, &b, nullptr);
		g_item_cat[std::atoi(a)] = std::atoi(b);
	}
	Sql_FreeResult(mmysql_handle);
	return true;
}

bool seed_cats() {
	if (!sql("START TRANSACTION"))
		return false;
	bool ok = sql("DELETE FROM `midgard_caixas_cashcat`") && sql("DELETE FROM `midgard_caixas_cashitem`");
	int32 ord = 0;
	for (const s_cashcat_seed& c : CASHCAT_SEED)
		ok = ok && sql("INSERT INTO `midgard_caixas_cashcat` (`id`, `name`, `icon`, `ord`) VALUES (" + std::to_string(c.id) + ",'" + c.name + "',"
			+ std::to_string(c.icon) + "," + std::to_string(++ord) + ")");
	std::string q;
	size_t n = 0;
	for (const s_cashcat_item& r : CASHCAT_ITEMS) {
		q += std::string(q.empty() ? "" : ",") + "(" + std::to_string(r.item) + "," + std::to_string(r.cat) + ")";
		if (++n % 200 == 0) {
			ok = ok && sql("INSERT IGNORE INTO `midgard_caixas_cashitem` (`item_id`, `cat`) VALUES " + q);
			q.clear();
		}
	}
	if (!q.empty())
		ok = ok && sql("INSERT IGNORE INTO `midgard_caixas_cashitem` (`item_id`, `cat`) VALUES " + q);
	if (!ok) {
		sql("ROLLBACK");
		return false;
	}
	return sql("COMMIT");
}

void load_cats() {
	if (!read_cats()) {
		ShowError("Midgard caixas: não consegui ler as abas da Cash Shop; a janela mostra tudo sem abas.\n");
		return;
	}
	if (g_cats.empty() && config_int(MODULE, "seed_cat", 0) == 0 && seed_cats() && set_config_int(MODULE, "seed_cat", 1, "caixas"))
		read_cats();
}

/// Lê as listas; caixa que nunca foi semeada (config seed_<caixa> = 0) recebe a padrão.
void load() {
	g_pool.clear();
	if (SQL_ERROR == Sql_QueryStr(mmysql_handle, "SELECT `box`, `item_id`, `weight`, `active`, `qmin`, `qmax` FROM `midgard_caixas_item` ORDER BY `box`, `item_id`")) {
		Sql_ShowDebug(mmysql_handle);
		return;
	}
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		char* d[6];
		for (int32 i = 0; i < 6; ++i)
			Sql_GetData(mmysql_handle, i, &d[i], nullptr);
		g_pool[d[0]].push_back({ std::atoi(d[1]), std::atoi(d[2]), std::atoi(d[3]) != 0, std::atoi(d[4]), std::atoi(d[5]) });
	}
	Sql_FreeResult(mmysql_handle);
	size_t seeded = 0;
	const bool empty = g_pool.empty();  // tabela recriada ou esvaziada: semeia tudo de novo
	for (const char* b : BOXES) {
		const std::string key = std::string("seed_") + b;
		if (!empty && config_int(MODULE, key.c_str(), 0) != 0)
			continue;
		std::vector<s_row> rows = seed_of(b);
		if (write_box(b, rows) && set_config_int(MODULE, key.c_str(), 1, "caixas")) {
			g_pool[b] = std::move(rows);
			++seeded;
		}
	}
	// Correção de 2026-12-15 (review): 11 shadows escritas "Shadowgear" no item_db ficaram fora da lista padrão da
	// Caixa de Shadow. Uma vez, entram as linhas da lista padrão que faltam (sem mexer nas edições do GM).
	if (config_int(MODULE, "fix_seed_2", 0) == 0) {  // review: equipamento da loja sem caixa (Fifth Element, Valkyrie Curse Bright)
		for (const char* b : { "arsenal", "relicario" }) {
			std::vector<s_row>& cur = g_pool[b];
			for (const s_row& r : seed_of(b))
				if (std::none_of(cur.begin(), cur.end(), [&r](const s_row& x) { return x.item == r.item; }) && write_row(b, r))
					cur.push_back(r);
		}
		set_config_int(MODULE, "fix_seed_2", 1, "caixas");
	}
	if (config_int(MODULE, "fix_shadow", 0) == 0) {
		std::vector<s_row>& cur = g_pool["shadow"];
		size_t added = 0;
		for (const s_row& r : seed_of("shadow"))
			if (std::none_of(cur.begin(), cur.end(), [&r](const s_row& x) { return x.item == r.item; }) && write_row("shadow", r)) {
				cur.push_back(r);
				++added;
			}
		set_config_int(MODULE, "fix_shadow", 1, "caixas");
		if (added)
			ShowStatus("Midgard caixas: %u shadows acrescentadas na Caixa de Shadow.\n", static_cast<uint32>(added));
	}
	g_loja_ver = static_cast<uint32>(time(nullptr));  // reabrir o servidor nunca repete uma versão que a janela já tenha
	load_cash();
	load_cats();
	g_loaded = true;
	size_t n = 0;
	for (const auto& [b, rows] : g_pool)
		n += rows.size();
	ShowStatus("Midgard caixas: %u itens em %u caixas (%u semeadas agora).\n", static_cast<uint32>(n), static_cast<uint32>(g_pool.size()),
		static_cast<uint32>(seeded));
}

// ------------------------------------------------------------------ sorteio

/// Quem abre: classe (MAPID), sexo e nível base. O simulador da janela monta um sem personagem.
struct s_who {
	uint64 class_ = 0;
	int32 sex = SEX_BOTH;  ///< SEX_BOTH = não filtra por sexo
	int32 level = 1;
};
s_who who_of(const map_session_data& sd) { return { sd.class_, sd.status.sex, static_cast<int32>(sd.status.base_level) }; }

/// Mesma regra do pc_isequip: classe base (1-1, 2-1, 2-2), tipo de classe (normal, trans., 3ª, 4ª...) e sexo.
bool can_equip(const s_who& w, const item_data& id) {
	const uint64 job = 1ULL << (w.class_ & MAPID_FIRSTMASK);
	const size_t index = (w.class_ & JOBL_2_1) != 0 ? 1 : (w.class_ & JOBL_2_2) != 0 ? 2 : 0;
	if ((id.class_base[index] & job) == 0)
		return false;
	const uint64 c = w.class_;
	const bool kind = (id.class_upper & ITEMJ_NORMAL && !(c & (JOBL_UPPER | JOBL_BABY | JOBL_THIRD | JOBL_FOURTH)))
		|| (id.class_upper & ITEMJ_UPPER && c & JOBL_UPPER && !(c & JOBL_THIRD))
		|| (id.class_upper & ITEMJ_BABY && c & JOBL_BABY && !(c & JOBL_THIRD))
		|| (id.class_upper & ITEMJ_THIRD && c & JOBL_THIRD && !(c & (JOBL_UPPER | JOBL_BABY)) && !(c & JOBL_FOURTH))
		|| (id.class_upper & ITEMJ_THIRD_UPPER && c & JOBL_THIRD && c & JOBL_UPPER && !(c & JOBL_FOURTH))
		|| (id.class_upper & ITEMJ_THIRD_BABY && c & JOBL_THIRD && c & JOBL_BABY && !(c & JOBL_FOURTH))
		|| (id.class_upper & ITEMJ_FOURTH && c & JOBL_FOURTH);
	if (!kind)
		return false;
	return id.sex == SEX_BOTH || w.sex == SEX_BOTH || w.sex == id.sex;
}

bool in_box(const std::string& box, int32 item) {
	const auto it = g_pool.find(box);
	if (it == g_pool.end())
		return false;
	return std::any_of(it->second.begin(), it->second.end(), [item](const s_row& r) { return r.item == item; });
}

int32 rule_weight(const std::string& box, int32 elv) {
	const std::string p = prefix(box);
	return static_cast<int32>(elv >= cfg(p + "_l2") ? cfg(p + "_w2") : elv >= cfg(p + "_l1") ? cfg(p + "_w1") : cfg(p + "_w0"));
}

/// Itens possíveis para quem abre, com o peso de cada um. `who` nulo = sem olhar classe nem nível (chance "entre todos").
std::vector<std::pair<int32, int64>> candidates(const s_who* who, const std::string& box) {
	std::vector<std::pair<int32, int64>> cand;
	const auto it = g_pool.find(box);
	if (it == g_pool.end())
		return cand;
	const bool tier = is_tier(box), rule = by_rule(box);
	const bool semcos = cfg("semcos") != 0, semshadow = cfg("semshadow") != 0;
	const bool mine = own_box(box) != 0 && cfg("n" + box + "_classe") != 0;  // caixa criada: só o que quem abre pode usar
	const int32 below = rule ? static_cast<int32>(cfg(prefix(box) + "_abaixo")) : 0;
	for (const s_row& r : it->second) {
		if (!r.active)
			continue;
		const std::shared_ptr<item_data> id = item_db.find(static_cast<t_itemid>(r.item));
		if (id == nullptr || itemedit_off(static_cast<uint32>(r.item)))  // desativado no editor: não sai, mas fica na lista
			continue;
		if (tier && ((semcos && in_box("cos_comum", r.item)) || (semshadow && id->type == IT_SHADOWGEAR)))
			continue;
		int64 w = r.weight;
		const int32 elv = id->elv;  // 0 = sem nível mínimo: entra para qualquer nível (peso da regra mais baixo)
		if (who != nullptr && (rule || (mine && id->equip != 0 && id->type != IT_CARD))) {
			const int32 base = who->level;
			if ((elv > 0 && (elv > base || (rule && elv < base - below))) || (id->elvmax && base > id->elvmax) || !can_equip(*who, *id))
				continue;
		}
		if (rule && w == RULE)
			w = rule_weight(box, elv);
		if (w <= 0)
			continue;
		cand.emplace_back(r.item, w);
	}
	return cand;
}

/// Item sorteado da lista (0 = nenhum possível).
int32 draw(const map_session_data& sd, const std::string& box) {
	const s_who who = who_of(sd);
	const std::vector<std::pair<int32, int64>> cand = candidates(&who, box);
	int64 total = 0;
	for (const auto& c : cand)
		total += c.second;
	if (total <= 0)
		return 0;
	int64 roll = rnd_value<int64>(1, total);
	for (const auto& [item, w] : cand) {
		if (roll <= w)
			return item;
		roll -= w;
	}
	return cand.back().first;
}

/// Tier dos afixos do item (0 = sem afixos). Costume e shadow nunca têm (affix_rule.hpp, DEC-65).
int32 affix_tier(const std::string& box, const item_data& id) {
	const bool own = own_box(box) != 0;  // caixa criada: o tier escolhido nela
	const int32 tier = is_tier(box) ? box[1] - '0' : own ? static_cast<int32>(cfg("n" + box + "_afixo")) : 6;
	if ((id.type != IT_WEAPON && id.type != IT_ARMOR) || affix_banned(id))  // consumível (martelos da T6) e o resto: sem afixos
		return 0;
	if (is_tier(box) || own)
		return tier;
	if (by_rule(box))
		return cfg(prefix(box) + "_afixo") != 0 ? 6 : 0;
	return 0;
}

/// Opção de indestrutível pelo lugar do item (mesma regra do F_AffixBreakproofOption, apply-custom-affixes.py).
int32 breakproof(const item_data& id) {
	if (id.type == IT_WEAPON)
		return 185;
	if (id.type != IT_ARMOR)
		return 0;
	if (id.equip & EQP_HEAD_TOP) return 502;
	if (id.equip & EQP_ARMOR) return 186;
	if (id.equip & EQP_SHIELD) return 501;
	if (id.equip & EQP_GARMENT) return 503;
	if (id.equip & EQP_SHOES) return 504;
	return 0;
}

/// Mesmo sorteio do script das Caixas ARPG: uma opção por slot e um especial no 4º. O 166 está em dois slots: o que já saiu é
/// sorteado de novo (sem repetido, DEC-65).
void roll_affixes(item& it, const item_data& id, int32 tier) {
	const s_caixas_tier& t = CAIXAS_TIER[tier];
	for (int32 s = 0; s < 4 && s < MAX_ITEM_RDM_OPT; ++s) {
		const s_caixas_slot& slot = CAIXAS_SLOTS[s];
		int32 opt = 0;
		do {
			const int32 roll = rnd_value(1, 10000);
			opt = slot.ids[slot.n - 1];
			for (int32 k = 0; k < slot.n; ++k)
				if (roll <= slot.chance * (k + 1)) {
					opt = slot.ids[k];
					break;
				}
		} while (std::any_of(it.option, it.option + s, [opt](const s_item_randomoption& o) { return o.id == opt; }));
		const int32 g = caixas_group(opt);
		it.option[s].id = static_cast<int16>(opt);
		it.option[s].value = static_cast<int16>(g >= 0 ? rnd_value(t.lo[g], t.hi[g]) : 0);
		it.option[s].param = 0;
	}
	const int32 sp = rnd_value(1, 100);
	if (sp <= 5 && id.elv > 1) {
		it.option[3].id = 500;
		it.option[3].value = static_cast<int16>(rnd_value(t.lvlo, t.lvhi));
	} else if (sp >= 6 && sp <= 10) {
		if (const int32 bp = breakproof(id); bp != 0) {
			it.option[3].id = static_cast<int16>(bp);
			it.option[3].value = 0;
		}
	} else if (sp >= 11 && sp <= 15 && t.sp505) {
		it.option[3].id = 505;
		it.option[3].value = 0;
	}
}

void tell(map_session_data* sd, const std::string& msg, unsigned long rgb) {
	clif_messagecolor(sd, rgb, msg.c_str(), true, SELF);
}

std::string item_name(t_itemid id) {
	const std::shared_ptr<item_data> d = item_db.find(id);
	return d != nullptr ? d->ename : std::to_string(id);
}

/// Dá a caixa do abate (mochila; sem espaço, no chão preso ao jogador).
void give_box(map_session_data* sd, const mob_data& md, t_itemid box) {
	if (item_db.find(box) == nullptr)
		return;
	item it{};
	it.nameid = box;
	it.identify = 1;
	origin_scope scope("mob_drop", md.mob_id);
	if (pc_additem(sd, &it, 1, LOG_TYPE_PICKDROP_PLAYER) != ADDITEM_SUCCESS)
		map_addflooritem(&it, 1, sd->m, sd->x, sd->y, sd->status.char_id, 0, 0, 4, 0);
	tell(sd, "Você achou: " + item_name(box) + "!", 0xFFAA33);
}

// ------------------------------------------------------------------ janela

bool gm(map_session_data* sd) { return pc_get_group_level(sd) >= GM_LEVEL; }

/// c = valor atual; d = padrão; lo/hi = limites (a janela usa os mesmos: "Restaurar padrões" e os campos).
std::string cfg_json(map_session_data* sd) {
	std::string c, d, lo, hi;
	auto add = [&](const s_key& s) {
		const std::string sep = c.empty() ? "" : ",", k = "\"" + std::string(s.key) + "\":";
		c += sep + k + std::to_string(cfg(s.key));
		d += sep + k + std::to_string(s.def);
		lo += sep + k + std::to_string(s.lo);
		hi += sep + k + std::to_string(s.hi);
	};
	for (const s_key& s : KEYS)
		add(s);
	for (const s_own_box& b : itemedit_boxes())  // caixas criadas: a janela acha cada uma pelas chaves n<ID>_*
		for (const s_key& s : OWN_KEYS)
			add(*find_key("n" + std::to_string(b.id) + s.key));
	return "ok|{\"gm\":" + std::string(gm(sd) ? "1" : "0") + ",\"c\":{" + c + "},\"d\":{" + d + "},\"lo\":{" + lo + "},\"hi\":{" + hi + "}}";
}

/// `known` = só ids que existem no item_db (add); os outros verbos aceitam id que saiu do item_db, para poder tirá-lo.
std::vector<int32> parse_ids(const std::string& text, bool known = false) {
	std::vector<int32> out;
	std::istringstream in(text);
	std::string part;
	while (std::getline(in, part, ',') && out.size() < MAX_IDS) {
		if (part.empty() || part.find_first_not_of("0123456789") != std::string::npos)
			continue;
		const int32 id = std::atoi(part.c_str());
		if (id > 0 && (!known || item_db.find(static_cast<t_itemid>(id)) != nullptr))
			out.push_back(id);
	}
	return out;
}

/// A lista de uma caixa do jogo, como o jogo sorteia. "" = ok; senão, por que não dá.
std::string game_rows(uint32 id, std::vector<s_row>& out) {
	std::vector<s_jogo_row> l;
	const std::string e = caixas_jogo_sorteio(id, l);
	out.clear();
	for (const s_jogo_row& r : l)
		out.push_back({ static_cast<int32>(r.item), r.weight, true, r.qty, r.qty });
	return e;
}

std::string n_json(size_t n) { return "ok|{\"n\":" + std::to_string(n) + "}"; }

std::string pool_page(const std::string& box, size_t page) {
	const std::vector<s_row>& rows = g_pool[box];
	const size_t pages = std::max<size_t>(1, (rows.size() + PAGE - 1) / PAGE);
	std::string it;
	for (size_t i = page * PAGE; i < std::min(rows.size(), (page + 1) * PAGE); ++i)
		it += std::string(it.empty() ? "" : ",") + "[" + std::to_string(rows[i].item) + "," + std::to_string(rows[i].weight) + "," + (rows[i].active ? "1" : "0")
			+ "," + std::to_string(rows[i].qmin) + "," + std::to_string(rows[i].qmax) + "]";
	return "ok|{\"box\":\"" + box + "\",\"n\":" + std::to_string(rows.size()) + ",\"p\":" + std::to_string(page) + ",\"pages\":" + std::to_string(pages)
		+ ",\"it\":[" + it + "]}";
}

std::string edit(map_session_data* sd, const std::string& verb, std::istringstream& in) {
	if (!gm(sd))
		return "err|Só GM 99 muda as caixas.";
	std::string box;
	in >> box;
	if (!is_box(box))
		return "err|Caixa desconhecida.";
	std::vector<s_row>& rows = g_pool[box];
	auto find = [&rows](int32 id) { return std::find_if(rows.begin(), rows.end(), [id](const s_row& r) { return r.item == id; }); };
	size_t n = 0;
	if (verb == "reset") {
		std::vector<s_row> fresh = seed_of(box);
		if (const uint32 id = own_box(box); id != 0) {
			if (const std::string e = game_rows(id, fresh); !e.empty())   // assumida: a lista do jogo de novo
				return "err|Caixa criada não tem lista padrão.";
		}
		if (!write_box(box, fresh))
			return "err|Não consegui gravar.";
		rows = std::move(fresh);
		return n_json(rows.size());
	}
	if (verb == "w" || verb == "on") {
		long long v = 0;
		std::string ids;
		if (!(in >> v >> ids))
			return "err|Pedido incompleto.";
		if (verb == "w" && (v < RULE || v > MAX_WEIGHT || (v == RULE && !by_rule(box))))
			return "err|Peso inválido.";
		for (const int32 id : parse_ids(ids)) {
			auto r = find(id);
			if (r == rows.end())
				continue;
			if (verb == "w")
				r->weight = static_cast<int32>(v);
			else
				r->active = v != 0;
			if (write_row(box, *r))
				++n;
		}
		return n_json(n);
	}
	if (verb == "q") {  // quantidade: só item que empilha
		int32 lo = 0, hi = 0;
		std::string ids;
		if (!(in >> lo >> hi >> ids) || lo < 1 || hi < lo || hi > MAX_QTY)
			return "err|Quantidade inválida (de 1 a " + std::to_string(MAX_QTY) + ").";
		for (const int32 id : parse_ids(ids, true)) {
			auto r = find(id);
			if (r == rows.end() || !itemdb_isstackable(static_cast<t_itemid>(id)))
				continue;
			s_row m = *r;
			m.qmin = lo;
			m.qmax = hi;
			if (write_row(box, m)) {
				*r = m;
				++n;
			}
		}
		return n_json(n);
	}
	std::string a, b;
	in >> a;
	if (verb == "move") {
		if (!is_box(a) || a == box)
			return "err|Destino inválido.";
		in >> b;
		std::vector<s_row>& to = g_pool[a];
		for (const int32 id : parse_ids(b)) {
			auto r = find(id);
			if (r == rows.end() || std::to_string(id) == a)  // a caixa não entra nela mesma
				continue;
			if (std::none_of(to.begin(), to.end(), [id](const s_row& x) { return x.item == id; })) {
				s_row m{ id, by_rule(a) ? RULE : (r->weight == RULE ? 1000 : r->weight), r->active, r->qmin, r->qmax };
				if (!write_row(a, m))
					continue;
				to.push_back(m);
			}
			if (sql("DELETE FROM `midgard_caixas_item` WHERE `box` = '" + box + "' AND `item_id` = " + std::to_string(id))) {
				rows.erase(r);
				++n;
			}
		}
		return n_json(n);
	}
	for (const int32 id : parse_ids(a, verb == "add")) {
		auto r = find(id);
		if (verb == "add" && r == rows.end() && std::to_string(id) != box) {
			s_row m{ id, by_rule(box) ? RULE : 1000, true };
			if (write_row(box, m)) {
				rows.push_back(m);
				++n;
			}
		} else if (verb == "del" && r != rows.end()) {
			if (sql("DELETE FROM `midgard_caixas_item` WHERE `box` = '" + box + "' AND `item_id` = " + std::to_string(id))) {
				rows.erase(r);
				++n;
			}
		}
	}
	return n_json(n);
}

std::string set_keys(map_session_data* sd, std::istringstream& in) {
	if (!gm(sd))
		return "err|Só GM 99 muda as caixas.";
	std::vector<std::pair<const s_key*, long long>> todo;  // confere todas antes de gravar a primeira
	std::string k;
	long long v = 0;
	while (in >> k >> v) {
		const s_key* s = find_key(k);
		if (s == nullptr)
			return "err|Chave desconhecida: " + k;
		if (v < s->lo || v > s->hi)
			return "err|" + k + " fora do limite (" + std::to_string(s->lo) + " a " + std::to_string(s->hi) + ").";
		todo.emplace_back(s, v);
	}
	for (const auto& [key, value] : todo)
		if (!set_config_int(MODULE, key->key, value, sd->status.name)) {
			ensure_shop();  // o que já gravou (loja_tirar) vale na loja mesmo com o erro
			return "err|Não consegui gravar " + std::string(key->key) + ".";
		}
	ensure_shop();
	return cfg_json(sd);
}

/// Simulador: o que sairia para a classe (id do job) e o nível dados. ok|{"box","it":[[id,peso],...]}
std::string simulate(std::istringstream& in) {
	std::string box;
	int32 job = 0, level = 1;
	if (!(in >> box >> job >> level) || !is_box(box) || level < 1 || level > 999)
		return "err|Pedido incompleto.";
	if (!pcdb_checkid(job))
		return "err|Classe desconhecida.";
	s_who who{ pc_jobid2mapid(static_cast<uint16>(job)), SEX_BOTH, level };
	std::string it;
	for (const auto& [item, w] : candidates(&who, box))
		it += std::string(it.empty() ? "" : ",") + "[" + std::to_string(item) + "," + std::to_string(w) + "]";
	return "ok|{\"box\":\"" + box + "\",\"it\":[" + it + "]}";
}

// "" nova arpg pacote -> 0 1 2 3 (protocolo curto)
int32 why_code(const std::string& w) { return w == "nova" ? 1 : w == "arpg" ? 2 : w == "pacote" ? 3 : w == "encanta" ? 4 : 0; }

std::string shop_page(int32 tab, size_t page) {
	std::vector<const s_cash*> rows;
	for (const s_cash& c : g_cash)
		if (c.tab == tab)
			rows.push_back(&c);
	const size_t pages = std::max<size_t>(1, (rows.size() + CASH_PAGE - 1) / CASH_PAGE);
	std::string it;
	for (size_t i = page * CASH_PAGE; i < std::min(rows.size(), (page + 1) * CASH_PAGE); ++i)
		it += std::string(it.empty() ? "" : ",") + "[" + std::to_string(rows[i]->item) + "," + std::to_string(rows[i]->price) + "," + std::to_string(rows[i]->state)
			+ "," + std::to_string(why_code(rows[i]->why)) + "," + (rows[i]->added ? "1" : "0") + "," + (cash_shown(*rows[i]) ? "1" : "0") + "]";
	return "ok|{\"tab\":" + std::to_string(tab) + ",\"n\":" + std::to_string(rows.size()) + ",\"p\":" + std::to_string(page) + ",\"pages\":" + std::to_string(pages)
		+ ",\"it\":[" + it + "]}";
}

std::string shop_stats() {
	std::string out;
	for (int32 t = 0; t < CASH_TABS; ++t) {
		size_t n = 0, on = 0;
		for (const s_cash& c : g_cash)
			if (c.tab == t) {
				++n;
				on += cash_shown(c) ? 1 : 0;
			}
		out += std::string(out.empty() ? "" : ",") + "[" + std::to_string(n) + "," + std::to_string(on) + "]";
	}
	return "ok|[" + out + "]";
}

/// sp <aba> <preço> <ids> | ss <aba> <estado 0|1|2> <ids> | sadd <aba> <preço> <ids> | sdel <aba> <ids> | sreset <aba>
std::string shop_edit(map_session_data* sd, const std::string& verb, std::istringstream& in) {
	if (!gm(sd))
		return "err|Só GM 99 muda a loja.";
	int32 tab = -1;
	if (!(in >> tab) || tab < 0 || tab >= CASH_TABS)
		return "err|Aba inválida.";
	size_t n = 0;
	if (verb == "sreset") {
		if (!seed_cash(tab))
			return "err|Não consegui gravar.";
		read_cash();
		apply_shop();
		return n_json(1);
	}
	long long v = 0;
	if (verb != "sdel" && !(in >> v))
		return "err|Pedido incompleto.";
	if ((verb == "sp" || verb == "sadd") && (v < 1 || v > 1000000))
		return "err|Preço de 1 a 1.000.000 pontos.";
	if (verb == "ss" && (v < 0 || v > 2))
		return "err|Estado inválido.";
	std::string ids;
	in >> ids;
	for (const int32 id : parse_ids(ids, verb == "sadd")) {
		auto c = std::find_if(g_cash.begin(), g_cash.end(), [tab, id](const s_cash& x) { return x.tab == tab && x.item == id; });
		if (verb == "sadd") {
			if (c != g_cash.end())
				continue;
			s_cash nc{ tab, id, static_cast<int32>(v), 1, "", true };
			if (write_cash(nc)) {
				g_cash.push_back(nc);
				++n;
			}
			continue;
		}
		if (c == g_cash.end())
			continue;
		if (verb == "sdel") {  // incluído à mão: sai da lista; padrão: fica tirado (volta com "Manter" ou "Restaurar")
			if (c->added) {
				if (sql("DELETE FROM `midgard_caixas_cash` WHERE `tab` = " + std::to_string(tab) + " AND `item_id` = " + std::to_string(id))) {
					g_cash.erase(c);
					++n;
				}
				continue;
			}
		}
		s_cash upd = *c;  // grava antes de mudar a memória: falhou no banco, nada muda
		if (verb == "sdel")
			upd.state = 2;
		else if (verb == "sp")
			upd.price = static_cast<int32>(v);
		else
			upd.state = static_cast<int32>(v);
		if (write_cash(upd)) {
			*c = upd;
			++n;
		}
	}
	apply_shop();
	return n_json(n);
}

// ------------------------------------------------------------------ Cash Shop nova (#681)

/// Pontos ganhos hoje (as mesmas variáveis do NPC CashPointRewards, loja.txt): zera quando a data muda.
int64 today_points(map_session_data* sd) {
	const time_t t = time(nullptr);
	const struct tm* lt = localtime(&t);
	const int64 today = (lt->tm_year + 1900) * 10000 + (lt->tm_mon + 1) * 100 + lt->tm_mday;
	if (pc_readaccountreg(sd, reference_uid(add_str("#CashRewardDate"), 0)) != today)
		return 0;
	return pc_readaccountreg(sd, reference_uid(add_str("#CashTodayPoints"), 0));
}

/// loja <versão da janela>: saldo, ganho do dia e teto sempre; abas e itens à venda só se a versão mudou.
///   ok|{"v":ver,"pts":N,"hoje":N,"teto":N,"gm":0|1[,"same":1 | ,"man":0|1,"cat":[[id,"nome",ícone],...],"it":[[id,preço,aba nativa,aba],...]]}
std::string loja_json(map_session_data* sd, uint32 have) {
	ensure_shop();
	std::string out = "ok|{\"v\":" + std::to_string(g_loja_ver) + ",\"pts\":" + std::to_string(sd->cashPoints) + ",\"hoje\":"
		+ std::to_string(today_points(sd)) + ",\"teto\":" + std::to_string(cfg("loja_teto")) + ",\"gm\":" + (gm(sd) ? "1" : "0");
	if (have == g_loja_ver)
		return out + ",\"same\":1}";
	std::string cats, it;
	for (const s_cat& c : g_cats)
		cats += std::string(cats.empty() ? "" : ",") + "[" + std::to_string(c.id) + ",\"" + c.name + "\"," + std::to_string(c.icon) + "]";
	std::set<int32> seen;  // o mesmo item em duas abas nativas: vale a primeira
	for (const s_cash& c : g_cash) {
		if (!cash_shown(c) || !seen.insert(c.item).second)
			continue;
		const auto k = g_item_cat.find(c.item);
		it += std::string(it.empty() ? "" : ",") + "[" + std::to_string(c.item) + "," + std::to_string(c.price) + "," + std::to_string(c.tab) + ","
			+ std::to_string(k != g_item_cat.end() ? k->second : 0) + "]";
	}
	return out + ",\"man\":" + std::to_string(config_int(MODULE, "cat_manual", 0)) + ",\"cat\":[" + cats + "],\"it\":[" + it + "]}";
}

/// Nome de aba: o que o encodeURIComponent da janela produz (sem aspas nem espaço), até 120 letras.
bool cat_name_ok(const std::string& s) {
	return !s.empty() && s.size() <= 120 && s.find_first_not_of("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789%._~!*()-") == std::string::npos;
}
s_cat* find_cat(int32 id) {
	for (s_cat& c : g_cats)
		if (c.id == id)
			return &c;
	return nullptr;
}
std::string ver_json() { return "ok|{\"v\":" + std::to_string(g_loja_ver) + "}"; }

/// lcat add <nome> | ren <id> <nome> | ico <id> <item|0> | del <id> <destino|0> | ord <id,id,...> | az
std::string cat_edit(map_session_data* sd, std::istringstream& in) {
	if (!gm(sd))
		return "err|Só GM 99 muda as abas.";
	std::string op;
	in >> op;
	if (op == "add") {
		std::string name;
		if (!(in >> name) || !cat_name_ok(name))
			return "err|Nome inválido.";
		if (g_cats.size() >= 40)
			return "err|No máximo 40 abas.";
		int32 id = 1, ord = 1;
		for (const s_cat& c : g_cats) {
			id = std::max(id, c.id + 1);
			ord = std::max(ord, c.ord + 1);
		}
		if (!sql("INSERT INTO `midgard_caixas_cashcat` (`id`, `name`, `icon`, `ord`) VALUES (" + std::to_string(id) + ",'" + name + "',0," + std::to_string(ord) + ")"))
			return "err|Não consegui gravar.";
		g_cats.push_back({ id, name, 0, ord });
	} else if (op == "ren" || op == "ico") {
		int32 id = 0;
		std::string v;
		in >> id >> v;
		s_cat* c = find_cat(id);
		if (c == nullptr)
			return "err|Aba não encontrada.";
		if (op == "ren") {
			if (!cat_name_ok(v))
				return "err|Nome inválido.";
			if (!sql("UPDATE `midgard_caixas_cashcat` SET `name` = '" + v + "' WHERE `id` = " + std::to_string(id)))
				return "err|Não consegui gravar.";
			c->name = v;
		} else {
			const int32 icon = v.find_first_not_of("0123456789") == std::string::npos ? std::atoi(v.c_str()) : -1;
			if (icon < 0 || (icon > 0 && item_db.find(static_cast<t_itemid>(icon)) == nullptr))
				return "err|Item desconhecido.";
			if (!sql("UPDATE `midgard_caixas_cashcat` SET `icon` = " + std::to_string(icon) + " WHERE `id` = " + std::to_string(id)))
				return "err|Não consegui gravar.";
			c->icon = icon;
		}
	} else if (op == "del") {
		int32 id = 0, to = 0;
		in >> id >> to;
		if (find_cat(id) == nullptr || to == id || (to != 0 && find_cat(to) == nullptr))
			return "err|Aba não encontrada.";
		// nenhum item sai da loja: os da aba vão para a escolhida (0 = "Sem aba", só no Tudo)
		bool ok = sql("START TRANSACTION")
			&& sql(to ? "UPDATE `midgard_caixas_cashitem` SET `cat` = " + std::to_string(to) + " WHERE `cat` = " + std::to_string(id)
			          : "DELETE FROM `midgard_caixas_cashitem` WHERE `cat` = " + std::to_string(id))
			&& sql("DELETE FROM `midgard_caixas_cashcat` WHERE `id` = " + std::to_string(id));
		if (!ok) {
			sql("ROLLBACK");
			return "err|Não consegui gravar.";
		}
		sql("COMMIT");
		for (auto it = g_item_cat.begin(); it != g_item_cat.end();) {
			if (it->second == id) {
				if (to)
					(it++)->second = to;
				else
					it = g_item_cat.erase(it);
			} else
				++it;
		}
		g_cats.erase(std::remove_if(g_cats.begin(), g_cats.end(), [id](const s_cat& c) { return c.id == id; }), g_cats.end());
	} else if (op == "ord") {
		std::string list, part;
		in >> list;
		std::istringstream ids(list);
		std::vector<int32> order;
		while (std::getline(ids, part, ','))
			if (!part.empty() && part.find_first_not_of("0123456789") == std::string::npos && find_cat(std::atoi(part.c_str())) != nullptr)
				order.push_back(std::atoi(part.c_str()));
		if (order.size() != g_cats.size())
			return "err|A lista de abas mudou; abra a janela de novo.";
		bool ok = sql("START TRANSACTION");
		for (size_t i = 0; ok && i < order.size(); ++i)
			ok = sql("UPDATE `midgard_caixas_cashcat` SET `ord` = " + std::to_string(i + 1) + " WHERE `id` = " + std::to_string(order[i]));
		if (!ok) {
			sql("ROLLBACK");
			return "err|Não consegui gravar.";
		}
		sql("COMMIT");
		for (size_t i = 0; i < order.size(); ++i)
			find_cat(order[i])->ord = static_cast<int32>(i + 1);
		std::stable_sort(g_cats.begin(), g_cats.end(), [](const s_cat& a, const s_cat& b) { return a.ord < b.ord; });
		set_config_int(MODULE, "cat_manual", 1, "caixas");
	} else if (op == "az")
		set_config_int(MODULE, "cat_manual", 0, "caixas");
	else
		return "err|Pedido desconhecido.";
	++g_loja_ver;
	return ver_json();
}

/// lit <aba|0> <ids>: muda a aba dos itens (0 = "Sem aba"). No máximo 20 ids por pedido.
std::string item_cat(map_session_data* sd, std::istringstream& in) {
	if (!gm(sd))
		return "err|Só GM 99 muda as abas.";
	int32 cat = -1;
	std::string ids;
	if (!(in >> cat >> ids) || cat < 0 || (cat > 0 && find_cat(cat) == nullptr))
		return "err|Aba não encontrada.";
	for (const int32 id : parse_ids(ids)) {
		const bool ok = cat ? sql("INSERT INTO `midgard_caixas_cashitem` (`item_id`, `cat`) VALUES (" + std::to_string(id) + "," + std::to_string(cat)
		                          + ") ON DUPLICATE KEY UPDATE `cat` = VALUES(`cat`)")
		                    : sql("DELETE FROM `midgard_caixas_cashitem` WHERE `item_id` = " + std::to_string(id));
		if (!ok)
			return "err|Não consegui gravar.";
		if (cat)
			g_item_cat[id] = cat;
		else
			g_item_cat.erase(id);
	}
	++g_loja_ver;
	return ver_json();
}

// ------------------------------------------------------------------ admin da Cash Shop (#734): o catálogo por item, sem as abas nativas

/// Preço padrão (catálogo de caixas_seed.hpp) por item; incluído à mão não tem padrão (0).
int32 default_price(int32 item) {
	static std::unordered_map<int32, int32> m;
	if (m.empty())
		for (const s_caixas_cash_row& r : CAIXAS_CASH)
			m.emplace(r.item, r.price);
	const auto it = m.find(item);
	return it != m.end() ? it->second : 0;
}

/// adm <página>: o catálogo inteiro, um item por linha (o mesmo item em duas abas nativas aparece uma vez). 200 por página.
///   ok|{"v","n","p","pages","tirar","it":[[id,preço,estado,motivo,incluído,à venda,aba,preço padrão],...]}
std::string adm_page(size_t page) {
	ensure_shop();
	std::vector<const s_cash*> rows;
	std::set<int32> seen;
	for (const s_cash& c : g_cash)
		if (seen.insert(c.item).second)
			rows.push_back(&c);
	const size_t pages = std::max<size_t>(1, (rows.size() + PAGE - 1) / PAGE);
	std::string it;
	for (size_t i = page * PAGE; i < std::min(rows.size(), (page + 1) * PAGE); ++i) {
		const s_cash& c = *rows[i];
		const auto k = g_item_cat.find(c.item);
		it += std::string(it.empty() ? "" : ",") + "[" + std::to_string(c.item) + "," + std::to_string(c.price) + "," + std::to_string(c.state) + ","
			+ std::to_string(why_code(c.why)) + "," + (c.added ? "1" : "0") + "," + (cash_shown(c) ? "1" : "0") + ","
			+ std::to_string(k != g_item_cat.end() ? k->second : 0) + "," + std::to_string(c.added ? c.price : default_price(c.item)) + "]";
	}
	return "ok|{\"v\":" + std::to_string(g_loja_ver) + ",\"n\":" + std::to_string(rows.size()) + ",\"p\":" + std::to_string(page) + ",\"pages\":"
		+ std::to_string(pages) + ",\"tirar\":" + std::to_string(cfg("loja_tirar")) + ",\"it\":[" + it + "]}";
}

/// ap <preço> <ids> | as <0|1|2> <ids> | adel <ids> | adef <ids> | aadd <preço> <aba|0> <ids> | areset
/// Vale em todas as linhas do item (todas as abas nativas). Grava antes de mudar a memória. -> ok|{"n","v"}
std::string adm_edit(map_session_data* sd, const std::string& verb, std::istringstream& in) {
	if (!gm(sd))
		return "err|Só GM 99 muda a loja.";
	if (verb == "areset") {  // o catálogo inteiro volta ao padrão; incluídos saem. As abas de cada item ficam.
		if (!seed_cash(-1))
			return "err|Não consegui gravar.";
		read_cash();
		apply_shop();
		return "ok|{\"n\":1,\"v\":" + std::to_string(g_loja_ver) + "}";
	}
	long long v = 0, cat = 0;
	if ((verb == "ap" || verb == "as" || verb == "aadd") && !(in >> v))
		return "err|Pedido incompleto.";
	if ((verb == "ap" || verb == "aadd") && (v < 1 || v > MAX_PRICE))
		return "err|Preço de 1 a 1.000.000 pontos.";
	if (verb == "as" && (v < 0 || v > 2))
		return "err|Estado inválido.";
	if (verb == "aadd" && (!(in >> cat) || cat < 0 || (cat > 0 && find_cat(static_cast<int32>(cat)) == nullptr)))
		return "err|Aba não encontrada.";
	std::string ids;
	in >> ids;
	size_t n = 0;
	for (const int32 id : parse_ids(ids, verb == "aadd")) {
		if (verb == "aadd") {
			if (std::any_of(g_cash.begin(), g_cash.end(), [id](const s_cash& c) { return c.item == id; }))
				continue;  // já está no catálogo
			s_cash nc{ CASH_TABS - 1, id, static_cast<int32>(v), 1, "", true };  // aba nativa Other: só serve para o pacote de compra
			if (!write_cash(nc))
				return "err|Não consegui gravar.";
			g_cash.push_back(nc);
			if (cat > 0 && sql("INSERT INTO `midgard_caixas_cashitem` (`item_id`, `cat`) VALUES (" + std::to_string(id) + "," + std::to_string(cat)
			                   + ") ON DUPLICATE KEY UPDATE `cat` = VALUES(`cat`)"))
				g_item_cat[id] = static_cast<int32>(cat);
			++n;
			continue;
		}
		bool any = false;
		for (auto c = g_cash.begin(); c != g_cash.end();) {
			if (c->item != id) {
				++c;
				continue;
			}
			any = true;
			if (verb == "adel" && c->added) {  // incluído à mão: sai do catálogo
				if (!sql("DELETE FROM `midgard_caixas_cash` WHERE `tab` = " + std::to_string(c->tab) + " AND `item_id` = " + std::to_string(id)))
					return "err|Não consegui gravar.";
				c = g_cash.erase(c);
				continue;
			}
			s_cash upd = *c;
			if (verb == "ap")
				upd.price = static_cast<int32>(v);
			else if (verb == "as")
				upd.state = upd.added ? 1 : static_cast<int32>(v);
			else if (verb == "adel")
				upd.state = 2;
			else if (verb == "adef" && !upd.added) {
				upd.state = 0;
				if (const int32 p = default_price(id); p > 0)
					upd.price = p;
			}
			if (!write_cash(upd))
				return "err|Não consegui gravar.";
			*c = upd;
			++c;
		}
		n += any ? 1 : 0;
	}
	apply_shop();
	return "ok|{\"n\":" + std::to_string(n) + ",\"v\":" + std::to_string(g_loja_ver) + "}";
}

std::string stats() {
	std::string out;
	for (const std::string& b : all_boxes()) {
		const std::vector<s_row>& rows = g_pool[b];
		const size_t on = static_cast<size_t>(std::count_if(rows.begin(), rows.end(), [](const s_row& r) { return r.active; }));
		out += std::string(out.empty() ? "" : ",") + "\"" + b + "\":[" + std::to_string(rows.size()) + "," + std::to_string(on) + "]";
	}
	return "ok|{" + out + "}";
}

// ------------------------------------------------------------------ tirar da loja (#1855)

std::map<uint32, std::set<uint32>> g_fora;   ///< caixa (0 = venda direta) -> itens que não saem mais dela

bool write_fora(uint32 box, const std::set<uint32>& items, const std::string& by) {
	std::string q;
	for (const uint32 i : items)
		q += (q.empty() ? "(" : ",(") + std::to_string(box) + "," + std::to_string(i) + ",'" + sql_str(by) + "',UTC_TIMESTAMP())";
	return q.empty() || sql("INSERT IGNORE INTO `midgard_caixas_fora` (`box`, `item_id`, `por`, `at`) VALUES " + q);
}
/// Põe no item o script sem os itens tirados. "" = ok; "vazia" = não sobraria nada; senão, por que não dá.
std::string fora_box(uint32 box, const std::set<uint32>& items) {
	if (items.empty()) {
		const std::string e = itemedit_base(box, nullptr);
		caixas_jogo_changed(box);
		return e;
	}
	std::string text;
	if (const std::string e = caixas_jogo_sem(box, items, text); !e.empty())
		return e;
	if (text.empty())
		return "vazia";
	if (const std::string e = itemedit_base(box, &text); !e.empty())
		return e;
	caixas_jogo_changed(box);
	return "";
}
/// Tira um item da loja e das caixas `in`. A caixa que ficaria vazia entra na fila para sair no lugar dele.
bool fora_item(uint32 id, const std::set<uint32>& in, std::vector<uint32>& fila, std::set<uint32>& mexidas, std::map<uint32, std::string>& nao, const std::string& by) {
	bool any = false;
	for (auto c = g_cash.begin(); c != g_cash.end();) {
		if (c->item != static_cast<int32>(id) || !cash_shown(*c)) {
			++c;
			continue;
		}
		if (c->added) {   // incluído à mão: sai do catálogo
			if (!sql("DELETE FROM `midgard_caixas_cash` WHERE `tab` = " + std::to_string(c->tab) + " AND `item_id` = " + std::to_string(id)))
				return any;
			c = g_cash.erase(c);
		} else {
			s_cash now = *c;
			now.state = 2;
			if (!write_fora(0, { id }, by) || !write_cash(now))
				return any;
			*c = now;
			g_fora[0].insert(id);
			++c;
		}
		any = true;
	}
	for (const uint32 box : in) {
		const auto list = caixas_jogo_lista().find(box);
		const std::string key = std::to_string(box);
		const auto pool = g_pool.find(key);   // assumida: a lista é nossa
		const bool ours = pool != g_pool.end() && std::any_of(pool->second.begin(), pool->second.end(), [id](const s_row& r) { return r.item == static_cast<int32>(id) && r.active; });
		if (!ours && (list == caixas_jogo_lista().end() || std::find(list->second.begin(), list->second.end(), id) == list->second.end()))
			continue;
		std::set<uint32> now = g_fora.count(box) != 0 ? g_fora[box] : std::set<uint32>();
		now.insert(id);
		const std::string e = fora_box(box, now);
		if (e == "vazia") {
			fila.push_back(box);
			any = true;
			continue;
		}
		if (!e.empty()) {
			nao[box] = e;
			continue;
		}
		if (!write_fora(box, { id }, by)) {
			nao[box] = "não consegui gravar";
			continue;
		}
		g_fora[box] = now;
		if (ours)
			caixas_liga(key.c_str(), static_cast<int32>(id), false);
		mexidas.insert(box);
		any = true;
	}
	return any;
}
std::string fora_edit(map_session_data* sd, const std::string& verb, std::istringstream& in) {
	if (!gm(sd))
		return "err|Só GM 99 muda a loja.";
	std::string text;
	in >> text;
	const std::vector<int32> ids = parse_ids(text, true);
	if (ids.empty())
		return "err|Pedido incompleto.";
	const std::string by = "gm:" + std::to_string(sd->status.char_id);
	std::vector<uint32> fila(ids.begin(), ids.end());
	std::set<uint32> feitos, mexidas;
	size_t n = 0;
	if (verb == "fora") {
		const std::set<uint32> caixas = banco_loja_caixas();
		std::map<uint32, std::string> nao;
		for (size_t i = 0; i < fila.size(); ++i)
			if (feitos.insert(fila[i]).second && fora_item(fila[i], caixas, fila, mexidas, nao, by))
				n += i < ids.size() ? 1 : 0;
		apply_shop();
		std::string l;
		for (const auto& [b, e] : nao)
			l += (l.empty() ? "[" : ",[") + std::to_string(b) + ",\"" + e + "\"]";
		return "ok|{\"n\":" + std::to_string(n) + ",\"c\":" + std::to_string(mexidas.size()) + ",\"nao\":[" + l + "]}";
	}
	const std::set<uint32> fora = caixas_fora_itens();
	for (size_t i = 0; i < fila.size(); ++i) {
		const uint32 id = fila[i];
		if (!feitos.insert(id).second)
			continue;
		for (const auto& [b, list] : caixas_jogo_lista())   // a caixa que saiu inteira por causa dele volta também
			if (fora.count(b) != 0 && std::find(list.begin(), list.end(), id) != list.end())
				fila.push_back(b);
		bool any = false;
		for (auto f = g_fora.begin(); f != g_fora.end();) {
			if (f->second.count(id) == 0) {
				++f;
				continue;
			}
			std::set<uint32> now = f->second;
			now.erase(id);
			if (!sql("DELETE FROM `midgard_caixas_fora` WHERE `box` = " + std::to_string(f->first) + " AND `item_id` = " + std::to_string(id)))
				return "err|Não consegui gravar.";
			if (f->first == 0) {
				for (s_cash& c : g_cash)
					if (c.item == static_cast<int32>(id) && c.state == 2) {
						c.state = 1;
						write_cash(c);
					}
			} else {
				fora_box(f->first, now);
				caixas_liga(std::to_string(f->first).c_str(), static_cast<int32>(id), true);
			}
			any = true;
			f->second = now;
			f = now.empty() ? g_fora.erase(f) : std::next(f);
		}
		n += any && i < ids.size() ? 1 : 0;
	}
	apply_shop();
	return "ok|{\"n\":" + std::to_string(n) + "}";
}
/// O que já tinha outra forma de conseguir sai dos pacotes (aprovado em 01/01/2027, docs/caixas/loja-relatorio.html). Uma vez; depois é do GM.
void semear_fora() {
	if (config_int(MODULE, "fora_semeado", 0) != 0)
		return;
	std::map<uint32, std::set<uint32>> list;
	for (const auto& [box, item] : SEED_FORA)
		if (item_db.exists(box) && item_db.exists(item))
			list[box].insert(item);
	size_t n = 0;
	for (const auto& [box, items] : list) {
		std::set<uint32> now = items;
		now.insert(g_fora[box].begin(), g_fora[box].end());
		if (!write_fora(box, items, MODULE))
			return;
		g_fora[box] = now;
		for (const uint32 i : items)
			caixas_liga(std::to_string(box).c_str(), static_cast<int32>(i), false);
		n += items.size();
	}
	set_config_int(MODULE, "fora_semeado", 1, "caixas");
	ShowStatus("Midgard caixas: %u itens com outra origem tirados de %u pacotes da loja.\n", static_cast<uint32>(n), static_cast<uint32>(list.size()));
}
void load_fora() {
	g_fora.clear();
	if (SQL_ERROR == Sql_QueryStr(mmysql_handle, "SELECT `box`, `item_id` FROM `midgard_caixas_fora`")) {
		Sql_ShowDebug(mmysql_handle);
		return;
	}
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		char *b = nullptr, *i = nullptr;
		Sql_GetData(mmysql_handle, 0, &b, nullptr);
		Sql_GetData(mmysql_handle, 1, &i, nullptr);
		g_fora[static_cast<uint32>(std::strtoul(b != nullptr ? b : "0", nullptr, 10))].insert(static_cast<uint32>(std::strtoul(i != nullptr ? i : "0", nullptr, 10)));
	}
	Sql_FreeResult(mmysql_handle);
	semear_fora();
}

/// O que se consegue sem depender de caixa do jogo: a loja de cash e o que sai das nossas.
std::set<uint32> game_seeds() {
	ensure_shop();
	std::set<uint32> s(g_cash_shown.begin(), g_cash_shown.end());
	for (const std::string& b : all_boxes())
		for (const auto& [id, w] : candidates(nullptr, b))
			s.insert(static_cast<uint32>(id));
	return s;
}

/// Em que caixas o item está (aba Caixas do Editor de itens, #943): [caixa,peso,ativo,mín,máx,chance em 0,0001%]. A chance é
/// entre todos os itens ativos da caixa, sem olhar classe e nível; na Caixa de Costume única já conta o grupo (comum ou raro).
std::string boxes_of(int32 item) {
	std::string out;
	for (const std::string& b : all_boxes()) {
		const auto p = g_pool.find(b);
		if (p == g_pool.end())
			continue;
		const auto r = std::find_if(p->second.begin(), p->second.end(), [item](const s_row& x) { return x.item == item; });
		if (r == p->second.end())
			continue;
		int64 total = 0, mine = 0;
		for (const auto& [id, w] : candidates(nullptr, b)) {
			total += w;
			if (id == item)
				mine = w;
		}
		double ch = total > 0 ? static_cast<double>(mine) / total : 0;
		if (cfg("cos_modo") == 0 && (b == "cos_comum" || b == "cos_raro"))
			ch *= (b == "cos_raro" ? cfg("cos_raro") : 100 - cfg("cos_raro")) / 100.0;
		out += std::string(out.empty() ? "" : ",") + "[\"" + b + "\"," + std::to_string(r->weight) + "," + (r->active ? "1" : "0") + ","
			+ std::to_string(r->qmin) + "," + std::to_string(r->qmax) + "," + std::to_string(static_cast<int64>(ch * 1e6 + 0.5)) + "]";
	}
	// caixas do jogo que entregam o item: [id, dá para conseguir]
	const std::set<uint32> have = caixas_jogo_alcance(game_seeds());
	std::string game;
	for (const auto& [b, items] : caixas_jogo_lista())
		if (std::binary_search(items.begin(), items.end(), static_cast<uint32>(item)))
			game += std::string(game.empty() ? "" : ",") + "[" + std::to_string(b) + "," + (have.count(b) != 0 ? "1" : "0") + "]";
	return "ok|{\"b\":[" + out + "],\"j\":[" + game + "]}";
}

/// Caixas do jogo para assumir (#1163), as que dá para conseguir: [id, motivo (-1 = dá), itens, na loja de cash].
std::string game_list() {
	const std::set<uint32> have = caixas_jogo_alcance(game_seeds());
	std::vector<std::string> why;
	std::string out;
	for (const uint32 id : have) {
		std::vector<s_jogo_row> l;
		const std::string e = itemedit_script_edited(id) ? "o script dela foi mudado no Editor de itens" : caixas_jogo_sorteio(id, l);
		int32 k = -1;
		if (!e.empty()) {
			const auto w = std::find(why.begin(), why.end(), e);
			k = static_cast<int32>(w - why.begin());
			if (w == why.end())
				why.push_back(e);
		}
		out += std::string(out.empty() ? "" : ",") + "[" + std::to_string(id) + "," + std::to_string(k) + "," + std::to_string(caixas_jogo_lista().at(id).size()) + ","
			+ (g_cash_shown.count(static_cast<int32>(id)) != 0 ? "1" : "0") + "]";
	}
	std::string w;
	for (const std::string& e : why)
		w += (w.empty() ? "\"" : ",\"") + e + "\"";
	return "ok|{\"b\":[" + out + "],\"w\":[" + w + "]}";
}

/// Assumir: a lista do jogo vem para cá e o item passa a abrir por ela. Soltar: o script do jogo volta e a lista some.
std::string assume(map_session_data* sd, uint32 id, bool on) {
	if (!gm(sd))
		return "err|Só GM 99 muda as caixas.";
	const std::string box = std::to_string(id);
	if (item_db.find(id) == nullptr || itemedit_is_box(id) == on)
		return on ? "err|Esta caixa já está aqui." : "err|Esta caixa não está assumida.";
	std::vector<s_row> rows;
	if (on) {
		if (itemedit_script_edited(id))
			return "err|O script desta caixa foi mudado no Editor de itens. Volte ao original antes.";
		if (const std::string e = game_rows(id, rows); !e.empty())
			return "err|Não dá para assumir esta caixa: ela " + e + ".";
		if (!write_box(box, rows))
			return "err|Não consegui gravar.";
	} else {
		const auto all = itemedit_boxes();
		if (std::none_of(all.begin(), all.end(), [id](const s_own_box& b) { return b.id == id && b.game; }))
			return "err|Esta caixa foi criada por você: ela não tem original no jogo.";
	}
	if (const std::string e = itemedit_box_script(id, on, sd); !e.empty()) {
		if (on)
			sql("DELETE FROM `midgard_caixas_item` WHERE `box` = '" + box + "'");
		return "err|" + e;
	}
	if (on) {
		g_pool[box] = rows;
		for (const s_key& s : OWN_KEYS)   // regras de uma vez anterior não voltam: começa igual ao jogo
			if (const std::string k = "n" + box + s.key; cfg(k) != s.def)
				set_config_int(MODULE, k.c_str(), s.def, "caixas");
	} else {
		sql("DELETE FROM `midgard_caixas_item` WHERE `box` = '" + box + "'");
		g_pool.erase(box);
	}
	caixas_boxes_changed();
	return "ok|{\"n\":" + std::to_string(rows.size()) + "}";
}

std::string b36(uint32 n) {
	std::string s;
	do
		s.insert(s.begin(), "0123456789abcdefghijklmnopqrstuvwxyz"[n % 36]);
	while ((n /= 36) != 0);
	return s;
}
/// Ids em ordem, cada um como a diferença do anterior, em base 36.
template <class T> std::string deltas(const T& ids) {
	std::string s;
	uint32 last = 0;
	for (const uint32 id : ids) {
		s += (s.empty() ? "" : ".") + b36(id - last);
		last = id;
	}
	return s;
}
/// Tudo de uma vez para a janela (#1162): as nossas (só o que sai) e as do jogo. Caixas do jogo com a mesma lista vão juntas.
std::string all_origins() {
	std::string ours, game;
	for (const std::string& b : all_boxes()) {
		std::set<uint32> ids;
		for (const auto& [id, w] : candidates(nullptr, b))
			ids.insert(static_cast<uint32>(id));
		ours += std::string(ours.empty() ? "" : ",") + "\"" + b + "\":\"" + deltas(ids) + "\"";
	}
	std::map<std::string, std::string> lists;
	for (const auto& [b, items] : caixas_jogo_lista()) {
		std::string& who = lists[deltas(items)];
		who += (who.empty() ? "" : ".") + b36(b);
	}
	for (const auto& [items, who] : lists)
		game += (game.empty() ? "" : ";") + who + ":" + items;
	return "ok|{\"n\":{" + ours + "},\"j\":\"" + game + "\",\"r\":\"" + deltas(caixas_jogo_alcance(game_seeds())) + "\"}";
}

/// Caixas criadas que caem de qualquer monstro a partir de um nível. Refeito só quando a config ou as caixas mudam: é lido por abate.
struct s_own_drop { t_itemid item; int32 mob; int64 rate; };
bool g_own_dirty = true;
const std::vector<s_own_drop>& own_drops() {
	static std::vector<s_own_drop> list;
	static uint32 version = 0;
	if (g_own_dirty || version != config_version()) {
		list.clear();
		for (const s_own_box& b : itemedit_boxes()) {
			const std::string p = "n" + std::to_string(b.id);
			if (b.active && cfg(p + "_on") != 0 && cfg(p + "_rate") > 0)
				list.push_back({ b.id, static_cast<int32>(cfg(p + "_mob")), cfg(p + "_rate") });
		}
		version = config_version();
		g_own_dirty = false;
	}
	return list;
}

}  // namespace

void caixas_boxes_changed() { g_own_dirty = true; }

bool caixas_item_gone(uint32 id) {
	const std::string sid = std::to_string(id);
	if (!sql("DELETE FROM `midgard_caixas_item` WHERE `item_id` = " + sid + " OR `box` = '" + sid + "'"))
		return false;
	g_pool.erase(sid);
	for (auto& [box, rows] : g_pool)
		rows.erase(std::remove_if(rows.begin(), rows.end(), [id](const s_row& r) { return r.item == static_cast<int32>(id); }), rows.end());
	g_own_dirty = true;
	return true;
}

void caixas_init() {
	load();  // chamado pelo init() do núcleo já com ready()
	caixas_jogo_init();
	load_fora();
	caixas_fora_aplica();
}

void caixas_final() {
	g_pool.clear();
	g_fora.clear();
	g_loaded = false;
	caixas_jogo_final();
}

void caixas_kill(const mob_data& md, map_session_data* sd, int32 type, bool by_script) {
	if (sd == nullptr || !g_loaded || !active() || population_engine_is_population_pc(sd->id))
		return;
	// Mesma regra do drop normal (mob_dead): sem loot (type&1), mapa sem loot, monstro invocado por jogador. E o que o
	// Observatório não conta: morto por script/@killmonster e o Campo de Treino (renasce sem parar). Monstro nascido
	// por script (instância, Caçadas) dá caixa normalmente.
	if ((type & 1) || by_script || kill_ignored() || treino_spawn(md) || md.special_state.ai != AI_NONE
		|| map_getmapflag(md.m, MF_NOMOBLOOT) || (md.get_bosstype() == BOSSTYPE_NONE && map_getmapflag(md.m, MF_NOLOOTNORMALMOB)))
		return;
	const int32 lv = md.level;
	const int64 sorte = 100 + efeitos_de(*sd).caixas;   // só nas raras (#1401)
	ferreiro_kill(md, sd);   // Titan Core (épico 88): as mesmas travas de loot
	struct s_drop {
		const char* p;
		t_itemid item;
	};
	static const s_drop NEW[] = { { "ars", 59921 }, { "rel", 59922 }, { "cos", 59923 }, { "sha", 59925 } };
	for (const s_drop& d : NEW) {
		const std::string p = d.p;
		if (cfg(p + "_on") == 0 || lv < cfg(p + "_mob"))
			continue;
		int64 rate = cfg(p + "_rate") * sorte / 100;
		if (p == "cos" && cfg("cos_modo") == 1) {  // duas caixas: a rara tem a chance da comum vezes o % do raro
			if (rnd_value<int64>(0, 99999) < rate * cfg("cos_raro") / 100)
				give_box(sd, md, 59924);
		}
		if (rate > 0 && rnd_value<int64>(0, 99999) < rate)
			give_box(sd, md, d.item);
	}
	for (const s_own_drop& d : own_drops())
		if (lv >= d.mob && rnd_value<int64>(0, 99999) < d.rate)
			give_box(sd, md, d.item);
	if (cfg("arpg") == 0)
		return;
	for (int32 t = 1; t <= 6; ++t) {
		const std::string p = "t" + std::to_string(t);
		if (cfg(p + "_on") == 0)
			continue;
		int64 rate = 0;
		if (lv >= cfg(p + "_a") && lv <= cfg(p + "_b"))
			rate = cfg(p + "_r");
		else if (cfg(p + "_s") > 0 && lv >= cfg(p + "_c") && lv <= cfg(p + "_d"))
			rate = cfg(p + "_s");
		if (t == 6)
			rate = rate * sorte / 100;
		if (rate > 0 && rnd_value<int64>(0, 99999) < rate)
			give_box(sd, md, static_cast<t_itemid>(54999 + t));
	}
}

bool caixas_cash_has(int32 nameid) {
	ensure_shop();
	return g_cash_shown.count(nameid) != 0;
}

int32 caixas_gacha() {
	ensure_shop();
	int64 total = 0;
	std::vector<std::pair<int32, int64>> cand;
	for (const s_cash& c : g_cash)
		if (cash_shown(c) && item_db.find(static_cast<t_itemid>(c.item)) != nullptr) {
			const int64 w = std::max<int64>(1, 15000 / std::max(1, c.price));  // regra do mod: barato sai mais
			cand.emplace_back(c.item, w);
			total += w;
		}
	if (total <= 0)
		return 0;
	int64 roll = rnd_value<int64>(1, total);
	for (const auto& [item, w] : cand) {
		if (roll <= w)
			return item;
		roll -= w;
	}
	return cand.back().first;
}

void caixas_afixos(item& it, int32 tier) {
	const std::shared_ptr<item_data> id = item_db.find(it.nameid);
	if (id != nullptr && tier >= 1 && tier <= 6 && (id->type == IT_WEAPON || id->type == IT_ARMOR) && !affix_banned(*id))
		roll_affixes(it, *id, tier);
}

void caixas_abrir(map_session_data* sd, const char* box_name, int32 self) {
	if (sd == nullptr || box_name == nullptr)
		return;
	std::string box = box_name;
	if (box == "costume") {
		if (cfg("cos_modo") == 1)  // duas caixas: esta só dá o comum (o raro é a 59924)
			box = "cos_comum";
		else {  // uma caixa só: o sorteio escolhe o grupo (sem item num grupo, tenta o outro)
			const bool raro = rnd_value(0, 99) < cfg("cos_raro");
			box = raro ? "cos_raro" : "cos_comum";
			if (draw(*sd, box) == 0)
				box = raro ? "cos_comum" : "cos_raro";
		}
	}
	if (!g_loaded || !active()) {  // lista não carregada: devolve a caixa sem dizer que "nada serve"
		if (self > 0) {
			item back{};
			back.nameid = static_cast<t_itemid>(self);
			back.identify = 1;
			if (pc_additem(sd, &back, 1, LOG_TYPE_SCRIPT) != ADDITEM_SUCCESS)
				map_addflooritem(&back, 1, sd->m, sd->x, sd->y, sd->status.char_id, 0, 0, 4, 0);
		}
		tell(sd, "As caixas estão indisponíveis no servidor agora. A caixa voltou para a mochila.", 0xFF6666);
		return;
	}
	const int32 got = is_box(box) ? draw(*sd, box) : 0;
	const std::shared_ptr<item_data> id = got > 0 ? item_db.find(static_cast<t_itemid>(got)) : nullptr;
	if (id == nullptr) {
		if (self > 0) {
			item back{};
			back.nameid = static_cast<t_itemid>(self);
			back.identify = 1;
			if (pc_additem(sd, &back, 1, LOG_TYPE_SCRIPT) != ADDITEM_SUCCESS)
				map_addflooritem(&back, 1, sd->m, sd->x, sd->y, sd->status.char_id, 0, 0, 4, 0);
		}
		tell(sd, candidates(nullptr, box).empty() ? "Esta caixa está vazia. Ela voltou para a mochila."
			: "Nada desta caixa serve para a sua classe e nível agora. A caixa voltou para a mochila.", 0xFFAA33);
		return;
	}
	item it{};
	it.nameid = id->nameid;
	it.identify = 1;
	const int32 tier = affix_tier(box, *id);
	if (tier > 0) {
		roll_affixes(it, *id, tier);
		affix_seen(sd, it, true);   // histórico das Proteções (#1885)
	}
	int32 amount = 1;
	if (itemdb_isstackable2(id.get()))
		for (const s_row& r : g_pool[box])
			if (r.item == got)
				amount = rnd_value(r.qmin, std::max(r.qmin, r.qmax));
	if (pc_additem(sd, &it, amount, LOG_TYPE_SCRIPT) != ADDITEM_SUCCESS)
		map_addflooritem(&it, amount, sd->m, sd->x, sd->y, sd->status.char_id, 0, 0, 4, 0);
	tell(sd, "Você abriu a caixa: " + (amount > 1 ? std::to_string(amount) + "x " : std::string()) + item_name(id->nameid) + (tier > 0 ? ", com afixos." : "."), 0x66CCFF);
}

int32 caixas_ui(const int32 fd, map_session_data* sd, const char* message) {
	if (sd == nullptr || message == nullptr)
		return -1;
	std::istringstream in(message);
	std::string req, verb, out;
	in >> req >> verb;
	if (in.fail() || req.size() > 15 || req.find_first_not_of("0123456789") != std::string::npos)
		return -1;
	if (!ready())
		out = "err|Midgard fora do ar.";
	else if (!g_loaded)
		out = "err|Caixas ainda não carregadas.";
	else if (verb == "cfg") {
		ensure_shop();
		out = cfg_json(sd);
	}
	else if (verb == "set")
		out = set_keys(sd, in);
	else if (verb == "stats")
		out = stats();
	else if (verb == "sim")
		out = simulate(in);
	else if (verb == "shop") {
		int32 tab = -1;
		size_t page = 0;
		in >> tab >> page;
		out = tab >= 0 && tab < CASH_TABS ? shop_page(tab, page) : "err|Aba inválida.";
	} else if (verb == "sstats")
		out = shop_stats();
	else if (verb == "loja") {  // Cash Shop nova (#681)
		uint32 have = 0;
		in >> have;
		out = loja_json(sd, have);
	} else if (verb == "adm") {  // admin da Cash Shop (#734)
		size_t page = 0;
		in >> page;
		out = gm(sd) ? adm_page(page) : "err|Só GM 99.";
	} else if (verb == "ap" || verb == "as" || verb == "adel" || verb == "adef" || verb == "aadd" || verb == "areset")
		out = adm_edit(sd, verb, in);
	else if (verb == "fora" || verb == "volta")
		out = fora_edit(sd, verb, in);
	else if (verb == "lcat")
		out = cat_edit(sd, in);
	else if (verb == "lit")
		out = item_cat(sd, in);
	else if (verb == "sp" || verb == "ss" || verb == "sadd" || verb == "sdel" || verb == "sreset")
		out = shop_edit(sd, verb, in);
	else if (verb == "pool") {
		std::string box;
		size_t page = 0;
		in >> box >> page;
		out = is_box(box) ? pool_page(box, page) : "err|Caixa desconhecida.";
	} else if (verb == "jogo")
		out = gm(sd) ? game_list() : "err|Só GM 99.";
	else if (verb == "assumir" || verb == "soltar") {
		uint32 id = 0;
		in >> id;
		out = assume(sd, id, verb == "assumir");
	} else if (verb == "vem")
		out = all_origins();
	else if (verb == "de") {
		int32 id = 0;
		in >> id;
		out = boxes_of(id);
	} else if (verb == "w" || verb == "q" || verb == "on" || verb == "add" || verb == "del" || verb == "move" || verb == "reset")
		out = edit(sd, verb, in);
	else
		out = "err|Pedido desconhecido.";
	static const std::set<std::string> READ = { "cfg", "stats", "sim", "pool", "de", "jogo", "vem", "sstats", "shop", "loja", "adm" };
	if (READ.count(verb) == 0)
		banco_changed();  // lista, chance ou loja mudou: o Banco de itens refaz a conta (#1310)
	ui_reply(fd, req.c_str(), out);
	return 0;
}

bool caixas_liga(const char* box, int32 item, bool on) {
	const auto list = g_pool.find(box);
	if (!g_loaded || list == g_pool.end())
		return false;
	for (s_row& r : list->second)
		if (r.item == item) {
			if (r.active == on)
				return true;
			s_row now = r;
			now.active = on;
			if (!write_row(box, now))
				return false;
			r = now;
			return true;
		}
	return false;
}

std::vector<s_box_view> caixas_view() {
	std::vector<s_box_view> out;
	if (!g_loaded || !active())
		return out;
	const bool two = cfg("cos_modo") == 1;
	for (const std::string& b : all_boxes()) {
		s_box_view v;
		v.key = b;
		if (is_tier(b)) {
			v.item = 54999 + (b[1] - '0');
			if (cfg("arpg") != 0 && cfg(b + "_on") != 0)
				v.per_kill = std::max(cfg(b + "_r"), cfg(b + "_s"));
		} else if (by_rule(b)) {
			v.item = b == "arsenal" ? 59921 : 59922;
			v.by_class = true;
			v.per_kill = cfg(prefix(b) + "_on") != 0 ? cfg(prefix(b) + "_rate") : 0;
		} else if (b == "cos_comum" || b == "cos_raro") {
			const bool rare = b == "cos_raro";
			v.item = rare && two ? 59924 : 59923;
			v.per_kill = cfg("cos_on") != 0 ? cfg("cos_rate") : 0;
			if (rare && two)
				v.per_kill = v.per_kill * cfg("cos_raro") / 100;
			else if (!two)
				v.share = (rare ? cfg("cos_raro") : 100 - cfg("cos_raro")) / 100.;
		} else if (b == "shadow") {
			v.item = 59925;
			v.per_kill = cfg("sha_on") != 0 ? cfg("sha_rate") : 0;
		} else {
			v.item = own_box(b);
			v.by_class = cfg("n" + b + "_classe") != 0;
			v.per_kill = !itemedit_off(v.item) && cfg("n" + b + "_on") != 0 ? cfg("n" + b + "_rate") : 0;
		}
		v.items = candidates(nullptr, b);
		for (const auto& [id, w] : v.items)
			v.total += w;
		out.push_back(std::move(v));
	}
	return out;
}

void caixas_fora_aplica() {
	for (const auto& [box, items] : g_fora)
		if (box != 0)
			if (const std::string e = fora_box(box, items); !e.empty())
				ShowWarning("Midgard caixas: não tirei os itens da caixa %u: %s.\n", box, e.c_str());
}
std::set<uint32> caixas_fora_itens() {
	std::set<uint32> out;
	for (const auto& [box, items] : g_fora)
		out.insert(items.begin(), items.end());
	return out;
}

std::vector<s_cash_view> caixas_cash_view() {
	ensure_shop();
	std::vector<s_cash_view> out;
	std::set<int32> seen;
	for (const s_cash& c : g_cash) {
		if (!cash_shown(c) || !seen.insert(c.item).second)
			continue;
		s_cash_view v{ static_cast<uint32>(c.item), c.price, "" };
		if (const auto k = g_item_cat.find(c.item); k != g_item_cat.end())
			for (const s_cat& cat : g_cats)
				if (cat.id == k->second)
					v.cat = cat.name;
		out.push_back(std::move(v));
	}
	return out;
}

}  // namespace midgard
