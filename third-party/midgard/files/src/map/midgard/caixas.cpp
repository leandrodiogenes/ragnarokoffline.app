// Midgard -- Caixas do épico 50. Ver caixas.hpp.

#include "caixas.hpp"

#include <algorithm>
#include <cstdlib>
#include <cstring>
#include <map>
#include <set>
#include <unordered_map>
#include <sstream>
#include <string>
#include <vector>

#include <common/random.hpp>
#include <common/showmsg.hpp>
#include <common/sql.hpp>

#include "../clif.hpp"
#include "../itemdb.hpp"
#include "../log.hpp"
#include "../map.hpp"
#include "../mob.hpp"
#include "../pc.hpp"
#include "../pc_groups.hpp"
#include "../population_engine.hpp"
#include "caixas_seed.hpp"
#include "midgard.hpp"
#include "observatory.hpp"
#include "treino.hpp"

namespace midgard {

namespace {

constexpr const char* MODULE = "caixas";
constexpr int32 GM_LEVEL = 99;
constexpr size_t PAGE = 200;
constexpr size_t MAX_IDS = 20;  ///< por pedido: o comando de chat tem 254 bytes
constexpr int32 RULE = -1;
constexpr int32 MAX_WEIGHT = 1000000;

const char* const BOXES[] = { "t1", "t2", "t3", "t4", "t5", "t6", "arsenal", "relicario", "cos_comum", "cos_raro", "shadow" };

struct s_row {
	int32 item = 0;
	int32 weight = 1000;  ///< RULE = regra de nível
	bool active = true;
};
std::map<std::string, std::vector<s_row>> g_pool;
bool g_loaded = false;

/// Chave de config, padrão e limites. Chances em 0,001%.
struct s_key {
	const char* key;
	int64 def, lo, hi;
};
const s_key KEYS[] = {
	{ "arpg", 0, 0, 1 },  // 0 = as Caixas ARPG ainda caem pelo mod; 1 = caem por aqui (#697)
	{ "semcos", 1, 0, 1 }, { "semshadow", 1, 0, 1 }, { "cosafixo", 0, 0, 1 },
	{ "ars_on", 1, 0, 1 }, { "ars_rate", 100, 0, 100000 }, { "ars_mob", 100, 1, 999 }, { "ars_abaixo", 50, 0, 999 },
	{ "ars_l1", 240, 1, 999 }, { "ars_l2", 260, 1, 999 }, { "ars_w0", 1000, 0, MAX_WEIGHT }, { "ars_w1", 500, 0, MAX_WEIGHT },
	{ "ars_w2", 250, 0, MAX_WEIGHT }, { "ars_afixo", 1, 0, 1 },
	{ "rel_on", 1, 0, 1 }, { "rel_rate", 100, 0, 100000 }, { "rel_mob", 100, 1, 999 }, { "rel_abaixo", 50, 0, 999 },
	{ "rel_l1", 240, 1, 999 }, { "rel_l2", 260, 1, 999 }, { "rel_w0", 1000, 0, MAX_WEIGHT }, { "rel_w1", 500, 0, MAX_WEIGHT },
	{ "rel_w2", 250, 0, MAX_WEIGHT }, { "rel_afixo", 1, 0, 1 },
	{ "cos_on", 1, 0, 1 }, { "cos_rate", 20, 0, 100000 }, { "cos_mob", 100, 1, 999 }, { "cos_raro", 20, 0, 100 }, { "cos_modo", 0, 0, 1 },
	{ "sha_on", 1, 0, 1 }, { "sha_rate", 50, 0, 100000 }, { "sha_mob", 100, 1, 999 }, { "sha_afixo", 0, 0, 1 },
	// Caixas ARPG (valem com arpg=1): ligada, chance e faixa principal, chance e faixa secundária.
	{ "t1_on", 1, 0, 1 }, { "t1_r", 2000, 0, 100000 }, { "t1_a", 1, 1, 999 }, { "t1_b", 30, 1, 999 }, { "t1_s", 1000, 0, 100000 }, { "t1_c", 31, 1, 999 }, { "t1_d", 99, 1, 999 },
	{ "t2_on", 1, 0, 1 }, { "t2_r", 2000, 0, 100000 }, { "t2_a", 31, 1, 999 }, { "t2_b", 60, 1, 999 }, { "t2_s", 1000, 0, 100000 }, { "t2_c", 61, 1, 999 }, { "t2_d", 99, 1, 999 },
	{ "t3_on", 1, 0, 1 }, { "t3_r", 2000, 0, 100000 }, { "t3_a", 61, 1, 999 }, { "t3_b", 99, 1, 999 }, { "t3_s", 1000, 0, 100000 }, { "t3_c", 100, 1, 999 }, { "t3_d", 150, 1, 999 },
	{ "t4_on", 1, 0, 1 }, { "t4_r", 1500, 0, 100000 }, { "t4_a", 100, 1, 999 }, { "t4_b", 150, 1, 999 }, { "t4_s", 900, 0, 100000 }, { "t4_c", 151, 1, 999 }, { "t4_d", 250, 1, 999 },
	{ "t5_on", 1, 0, 1 }, { "t5_r", 1000, 0, 100000 }, { "t5_a", 151, 1, 999 }, { "t5_b", 200, 1, 999 }, { "t5_s", 500, 0, 100000 }, { "t5_c", 201, 1, 999 }, { "t5_d", 250, 1, 999 },
	{ "t6_on", 1, 0, 1 }, { "t6_r", 500, 0, 100000 }, { "t6_a", 200, 1, 999 }, { "t6_b", 250, 1, 999 }, { "t6_s", 0, 0, 100000 }, { "t6_c", 0, 0, 999 }, { "t6_d", 0, 0, 999 },
};

const s_key* find_key(const std::string& k) {
	for (const s_key& s : KEYS)
		if (k == s.key)
			return &s;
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
	cache.emplace(key, v);
	return v;
}
int64 cfg(const std::string& key) { return cfg(key.c_str()); }
bool active() { return ready() && config_int(MODULE, "enabled", 1) != 0; }
bool is_box(const std::string& b) {
	for (const char* x : BOXES)
		if (b == x)
			return true;
	return false;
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
		std::string q = "INSERT INTO `midgard_caixas_item` (`box`, `item_id`, `weight`, `active`) VALUES ";
		for (size_t i = k; i < std::min(rows.size(), k + 250); ++i)
			q += std::string(i > k ? "," : "") + "('" + box + "'," + std::to_string(rows[i].item) + "," + std::to_string(rows[i].weight) + ","
				+ (rows[i].active ? "1" : "0") + ")";
		if (!sql(q)) {
			sql("ROLLBACK");
			return false;
		}
	}
	return sql("COMMIT");
}

bool write_row(const std::string& box, const s_row& r) {
	return sql("INSERT INTO `midgard_caixas_item` (`box`, `item_id`, `weight`, `active`) VALUES ('" + box + "'," + std::to_string(r.item) + ","
		+ std::to_string(r.weight) + "," + (r.active ? "1" : "0") + ") ON DUPLICATE KEY UPDATE `weight` = VALUES(`weight`), `active` = VALUES(`active`)");
}

/// Lê as listas; caixa que nunca foi semeada (config seed_<caixa> = 0) recebe a padrão.
void load() {
	g_pool.clear();
	if (SQL_ERROR == Sql_QueryStr(mmysql_handle, "SELECT `box`, `item_id`, `weight`, `active` FROM `midgard_caixas_item` ORDER BY `box`, `item_id`")) {
		Sql_ShowDebug(mmysql_handle);
		return;
	}
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		char* d[4];
		for (int32 i = 0; i < 4; ++i)
			Sql_GetData(mmysql_handle, i, &d[i], nullptr);
		g_pool[d[0]].push_back({ std::atoi(d[1]), std::atoi(d[2]), std::atoi(d[3]) != 0 });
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

/// Itens possíveis para quem abre, com o peso de cada um.
std::vector<std::pair<int32, int64>> candidates(const s_who& who, const std::string& box) {
	std::vector<std::pair<int32, int64>> cand;
	const auto it = g_pool.find(box);
	if (it == g_pool.end())
		return cand;
	const bool tier = is_tier(box), rule = by_rule(box);
	const bool semcos = cfg("semcos") != 0, semshadow = cfg("semshadow") != 0;
	const int32 base = who.level;
	const int32 below = rule ? static_cast<int32>(cfg(prefix(box) + "_abaixo")) : 0;
	for (const s_row& r : it->second) {
		if (!r.active)
			continue;
		const std::shared_ptr<item_data> id = item_db.find(static_cast<t_itemid>(r.item));
		if (id == nullptr)
			continue;
		if (tier && ((semcos && in_box("cos_comum", r.item)) || (semshadow && id->type == IT_SHADOWGEAR)))
			continue;
		int64 w = r.weight;
		if (rule) {
			const int32 elv = id->elv;  // 0 = sem nível mínimo: entra para qualquer nível (peso da regra mais baixo)
			if ((elv > 0 && (elv > base || elv < base - below)) || (id->elvmax && base > id->elvmax) || !can_equip(who, *id))
				continue;
			if (w == RULE)
				w = rule_weight(box, elv);
		}
		if (w <= 0)
			continue;
		cand.emplace_back(r.item, w);
	}
	return cand;
}

/// Item sorteado da lista (0 = nenhum possível).
int32 draw(const map_session_data& sd, const std::string& box) {
	const std::vector<std::pair<int32, int64>> cand = candidates(who_of(sd), box);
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

/// Tier dos afixos do item (0 = sem afixos).
int32 affix_tier(const std::string& box, const item_data& id) {
	if (id.type == IT_SHADOWGEAR)  // shadow: com sha_afixo, afixos do tier da caixa (Caixa de Shadow = T6)
		return cfg("sha_afixo") != 0 ? (is_tier(box) ? box[1] - '0' : 6) : 0;
	if (id.type != IT_WEAPON && id.type != IT_ARMOR)  // consumível (martelos da T6) e o resto: sem afixos
		return 0;
	if (id.equip & EQP_COSTUME)
		return cfg("cosafixo") != 0 ? (is_tier(box) ? box[1] - '0' : 6) : 0;
	if (is_tier(box))
		return box[1] - '0';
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

/// Mesmo sorteio do script das Caixas ARPG: uma opção por slot e um especial no 4º.
void roll_affixes(item& it, const item_data& id, int32 tier) {
	const s_caixas_tier& t = CAIXAS_TIER[tier];
	for (int32 s = 0; s < 4 && s < MAX_ITEM_RDM_OPT; ++s) {
		const s_caixas_slot& slot = CAIXAS_SLOTS[s];
		const int32 roll = rnd_value(1, 10000);
		int32 opt = slot.ids[slot.n - 1];
		for (int32 k = 0; k < slot.n; ++k)
			if (roll <= slot.chance * (k + 1)) {
				opt = slot.ids[k];
				break;
			}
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
	for (const s_key& s : KEYS) {
		const std::string sep = c.empty() ? "" : ",", k = "\"" + std::string(s.key) + "\":";
		c += sep + k + std::to_string(cfg(s.key));
		d += sep + k + std::to_string(s.def);
		lo += sep + k + std::to_string(s.lo);
		hi += sep + k + std::to_string(s.hi);
	}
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

std::string n_json(size_t n) { return "ok|{\"n\":" + std::to_string(n) + "}"; }

std::string pool_page(const std::string& box, size_t page) {
	const std::vector<s_row>& rows = g_pool[box];
	const size_t pages = std::max<size_t>(1, (rows.size() + PAGE - 1) / PAGE);
	std::string it;
	for (size_t i = page * PAGE; i < std::min(rows.size(), (page + 1) * PAGE); ++i)
		it += std::string(it.empty() ? "" : ",") + "[" + std::to_string(rows[i].item) + "," + std::to_string(rows[i].weight) + "," + (rows[i].active ? "1" : "0") + "]";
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
	std::string a, b;
	in >> a;
	if (verb == "move") {
		if (!is_box(a) || a == box)
			return "err|Destino inválido.";
		in >> b;
		std::vector<s_row>& to = g_pool[a];
		for (const int32 id : parse_ids(b)) {
			auto r = find(id);
			if (r == rows.end())
				continue;
			if (std::none_of(to.begin(), to.end(), [id](const s_row& x) { return x.item == id; })) {
				s_row m{ id, by_rule(a) ? RULE : (r->weight == RULE ? 1000 : r->weight), r->active };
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
		if (verb == "add" && r == rows.end()) {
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
		if (!set_config_int(MODULE, key->key, value, sd->status.name))
			return "err|Não consegui gravar " + std::string(key->key) + ".";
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
	for (const auto& [item, w] : candidates(who, box))
		it += std::string(it.empty() ? "" : ",") + "[" + std::to_string(item) + "," + std::to_string(w) + "]";
	return "ok|{\"box\":\"" + box + "\",\"it\":[" + it + "]}";
}

std::string stats() {
	std::string out;
	for (const char* b : BOXES) {
		const std::vector<s_row>& rows = g_pool[b];
		const size_t on = static_cast<size_t>(std::count_if(rows.begin(), rows.end(), [](const s_row& r) { return r.active; }));
		out += std::string(out.empty() ? "" : ",") + "\"" + b + "\":[" + std::to_string(rows.size()) + "," + std::to_string(on) + "]";
	}
	return "ok|{" + out + "}";
}

}  // namespace

void caixas_init() {
	load();  // chamado pelo init() do núcleo já com ready()
}

void caixas_final() {
	g_pool.clear();
	g_loaded = false;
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
	struct s_drop {
		const char* p;
		t_itemid item;
	};
	static const s_drop NEW[] = { { "ars", 59921 }, { "rel", 59922 }, { "cos", 59923 }, { "sha", 59925 } };
	for (const s_drop& d : NEW) {
		const std::string p = d.p;
		if (cfg(p + "_on") == 0 || lv < cfg(p + "_mob"))
			continue;
		int64 rate = cfg(p + "_rate");
		if (p == "cos" && cfg("cos_modo") == 1) {  // duas caixas: a rara tem a chance da comum vezes o % do raro
			if (rnd_value<int64>(0, 99999) < rate * cfg("cos_raro") / 100)
				give_box(sd, md, 59924);
		}
		if (rate > 0 && rnd_value<int64>(0, 99999) < rate)
			give_box(sd, md, d.item);
	}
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
		if (rate > 0 && rnd_value<int64>(0, 99999) < rate)
			give_box(sd, md, static_cast<t_itemid>(54999 + t));
	}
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
		tell(sd, "Nada desta caixa serve para a sua classe e nível agora. A caixa voltou para a mochila.", 0xFFAA33);
		return;
	}
	item it{};
	it.nameid = id->nameid;
	it.identify = 1;
	const int32 tier = affix_tier(box, *id);
	if (tier > 0)
		roll_affixes(it, *id, tier);
	if (pc_additem(sd, &it, 1, LOG_TYPE_SCRIPT) != ADDITEM_SUCCESS)
		map_addflooritem(&it, 1, sd->m, sd->x, sd->y, sd->status.char_id, 0, 0, 4, 0);
	tell(sd, "Você abriu a caixa: " + item_name(id->nameid) + (tier > 0 ? ", com afixos." : "."), 0x66CCFF);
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
	else if (verb == "cfg")
		out = cfg_json(sd);
	else if (verb == "set")
		out = set_keys(sd, in);
	else if (verb == "stats")
		out = stats();
	else if (verb == "sim")
		out = simulate(in);
	else if (verb == "pool") {
		std::string box;
		size_t page = 0;
		in >> box >> page;
		out = is_box(box) ? pool_page(box, page) : "err|Caixa desconhecida.";
	} else if (verb == "w" || verb == "on" || verb == "add" || verb == "del" || verb == "move" || verb == "reset")
		out = edit(sd, verb, in);
	else
		out = "err|Pedido desconhecido.";
	ui_reply(fd, req.c_str(), out);
	return 0;
}

}  // namespace midgard
