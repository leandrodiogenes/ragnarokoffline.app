// Midgard -- Álbum de Cartas (DEC-29). Ver album.hpp.

#include "album.hpp"

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdlib>
#include <cstring>
#include <map>
#include <set>
#include <sstream>
#include <string>
#include <vector>

#include <common/showmsg.hpp>
#include <common/sql.hpp>
#include <common/timer.hpp>

#include "../itemdb.hpp"
#include "../clif.hpp"
#include "../log.hpp"
#include "../map.hpp"
#include "../mob.hpp"
#include "../npc.hpp"
#include "../pc.hpp"
#include "../pc_groups.hpp"
#include "../population_engine.hpp"
#include "../population_engine/config/population_config.hpp"
#include "../script.hpp"
#include "../status.hpp"
#include "attributes.hpp"
#include "bestiary.hpp"
#include "chefes.hpp"
#include "compendium.hpp"
#include "efeitos.hpp"
#include "grupo.hpp"
#include "midgard.hpp"
#include "mobnovo.hpp"
#include "itemedit.hpp"
#include "mobedit.hpp"
#include "observatory.hpp"

namespace midgard {

namespace {

constexpr const char* MODULE = "album";
constexpr t_itemid ETEL_DUST = 1000322;
constexpr int32 PESO_MAX = 100000000;  ///< o peso vai ao client em décimos, num inteiro de 32 bits
constexpr int32 FATAL_HP = 30;  ///< % do HP com que a Segunda chance deixa o personagem

struct s_card {
	int32 tier = 1, where = 7, source = 0;
};
std::map<t_itemid, s_card> g_catalog;
bool g_on = false, g_built = false;
uint32 g_config_seen = UINT32_MAX;

using t_bonus = std::vector<std::pair<int32, int32>>;  ///< [(tipo em KINDS, valor)]

struct s_account {
	std::map<t_itemid, int32> copies;
	std::set<int32> active;
	bool dirty = true;     ///< refazer a soma dos bônus
	std::map<int32, int32> total;
	std::vector<int32> scripts;  ///< combos ativos e completos com script avançado
};
std::map<uint32, s_account> g_accounts;

struct s_combo {
	std::string name, cards, bonus, script;  ///< bonus no formato compacto "tipo:valor,..."
	int32 need = 3;
	script_code* code = nullptr;             ///< script avançado compilado (como o de um item)
};

/// Tipos de bônus, na mesma ordem do KINDS da AlbumWindow.js (o índice é o que fica gravado).
struct s_kind {
	const char* name;
	int32 type, sub;  ///< sub < 0 = bonus de um argumento
	const char* fx = nullptr;  ///< efeito que não é bonus do rAthena (give_fx)
};
constexpr int32 KIND_FX = -2;
constexpr int32 KIND_SPEED = -1;  ///< não é bonus do rAthena: efeito "andar", que soma por cima de qualquer buff (efeitos.hpp)
const s_kind KINDS[] = {
	{ "ATK", SP_BASE_ATK, -1 }, { "MATK", SP_EMATK, -1 }, { "Max HP", SP_MAXHP, -1 }, { "Max SP", SP_MAXSP, -1 },
	{ "DEF", SP_DEF1, -1 }, { "MDEF", SP_MDEF1, -1 }, { "FLEE", SP_FLEE1, -1 }, { "HIT", SP_HIT, -1 },
	{ "STR", SP_STR, -1 }, { "AGI", SP_AGI, -1 }, { "VIT", SP_VIT, -1 }, { "INT", SP_INT, -1 }, { "DEX", SP_DEX, -1 }, { "LUK", SP_LUK, -1 },
	{ "Todos os atributos", SP_ALL_STATS, -1 }, { "Perfect Dodge", SP_FLEE2, -1 }, { "CRIT", SP_CRITICAL, -1 },
	{ "Dano à distância %", SP_LONG_ATK_RATE, -1 }, { "ASPD %", SP_ASPD_RATE, -1 }, { "Max HP %", SP_MAXHPRATE, -1 }, { "Max SP %", SP_MAXSPRATE, -1 },
	{ "Regeneração de HP %", SP_HP_RECOV_RATE, -1 }, { "Regeneração de SP %", SP_SP_RECOV_RATE, -1 },
	{ "Dano contra Demônio %", SP_ADDRACE, RC_DEMON }, { "Dano contra Morto-vivo %", SP_ADDRACE, RC_UNDEAD }, { "Dano contra Dragão %", SP_ADDRACE, RC_DRAGON },
	{ "Dano contra chefes %", SP_ADDCLASS, CLASS_BOSS }, { "Chance de drop %", SP_DROP_ADDRACE, RC_ALL }, { "EXP %", SP_EXP_ADDRACE, RC_ALL },
	// Combos com carta de MVP (#1479). Tipo novo entra sempre no fim: o índice é o que está gravado.
	{ "Velocidade de movimento %", KIND_SPEED, -1 }, { "ATK %", SP_ATK_RATE, -1 }, { "MATK %", SP_MATK_RATE, -1 }, { "Dano crítico %", SP_CRIT_ATK_RATE, -1 },
	{ "Dano corpo a corpo %", SP_SHORT_ATK_RATE, -1 }, { "Ignora DEF %", SP_IGNORE_DEF_CLASS_RATE, CLASS_ALL }, { "Ignora MDEF %", SP_IGNORE_MDEF_CLASS_RATE, CLASS_ALL },
	{ "Dano em todos os tamanhos %", SP_ADDSIZE, SZ_ALL }, { "Dano mágico %", SP_MAGIC_ATK_ELE, ELE_ALL }, { "Redução de dano de chefes %", SP_SUBCLASS, CLASS_BOSS },
	{ "Poder de cura %", SP_ADD_HEAL_RATE, -1 }, { "Custo de SP %", SP_SPRATE, -1 }, { "Pós-conjuração %", SP_DELAYRATE, -1 }, { "Conjuração variável %", SP_VARCASTRATE, -1 },
	{ "HP por abate", SP_HP_GAIN_VALUE, -1 }, { "SP por abate", SP_SP_GAIN_VALUE, -1 }, { "Dano mágico contra Dragão %", SP_MAGIC_ADDRACE, RC_DRAGON },
	// Terceira leva (#1490): efeitos que não são atributo. O nome do fx é também o que o Compêndio recebe.
	{ "Dust de MVP %", KIND_FX, -1, "dust" }, { "Caixas raras %", KIND_FX, -1, "caixas" }, { "Drops de MVP %", KIND_FX, -1, "mvp" }, { "Chance de carta %", KIND_FX, -1, "carta" },
	{ "Segunda chance (min)", KIND_FX, -1, "fatal" }, { "HP e SP por abate (0,1%)", KIND_FX, -1, "abate" }, { "Área do ataque básico", KIND_FX, -1, "area" },
	{ "Meteor Storm no ataque (0,1%)", KIND_FX, -1, "meteoro" }, { "Dano em monstro com pouca vida %", KIND_FX, -1, "executa" }, { "Etel Dust por monstro (0,01%)", KIND_FX, -1, "etel" },
	{ "Material poupado %", KIND_FX, -1, "poupa" }, { "Dust da Reciclagem %", KIND_FX, -1, "recicla" }, { "ATK e MATK de dia %", KIND_FX, -1, "dia_atk" },
	{ "Max HP à noite %", KIND_FX, -1, "noite_hp" }, { "Redução de dano de chefes à noite %", KIND_FX, -1, "noite_chefe" },
	{ "Peso por carta repetida", KIND_FX, -1, "" }, { "Peso extra", KIND_FX, -1, "peso" },
};
constexpr int32 KIND_PESO_REP = 61, KIND_PESO = 62;  ///< o 61 só existe na definição: o recount troca pelo 62, com o peso de todas as repetidas
constexpr int32 KIND_FATAL = 50;  ///< minutos entre salvamentos: de dois combos vale o menor, não a soma
/// Cresce com o nível do combo? Só atributo e dano (DEC-76): drop, EXP, velocidade, custo, conjuração e os efeitos especiais não. Igual ao CRESCE da janela.
constexpr bool grows(int32 k) {
	return k <= 26 || (k >= 30 && k <= 37) || k == 45;
}
constexpr int32 KIND_COUNT = static_cast<int32>(sizeof(KINDS) / sizeof(KINDS[0]));
constexpr int32 WHERE_COUNT = 8;

// Regras padrão da v1 (DEC-29), no formato gravado em midgard_config (value_str):
//   per_<0..7> = "tipo:valor,..."   marks / mvp = "cartas=tipo:valor,...;cartas=..."
const char* const DEFAULT_PER[WHERE_COUNT] = { "0:1,1:1", "2:10", "4:1", "6:1", "3:5", "5:1", "7:1", "2:5" };
constexpr const char* DEFAULT_MARKS = "50=14:1;150=19:2,20:2;300=14:1,0:10,1:10;600=19:3,20:3;1000=14:2,0:20,1:20";
constexpr const char* DEFAULT_MVP = "5=27:2;15=27:3;30=27:5;60=27:5,28:3;100=27:10,28:5";

/// "tipo:valor,..." -> pares válidos; false se algo não confere.
bool parse_pairs(const std::string& text, t_bonus& out) {
	out.clear();
	std::istringstream in(text);
	std::string part;
	while (std::getline(in, part, ',')) {
		if (part.empty())
			continue;
		const size_t colon = part.find(':');
		if (colon == std::string::npos)
			return false;
		const int32 kind = std::atoi(part.substr(0, colon).c_str()), value = std::atoi(part.c_str() + colon + 1);
		if (kind < 0 || kind >= KIND_COUNT || value < -100000 || value > 100000 || part.find_first_not_of("-0123456789:") != std::string::npos)
			return false;
		if (value != 0)
			out.emplace_back(kind, value);
	}
	return true;
}
/// "n=tipo:valor,...;n=..." -> marcos em ordem crescente.
bool parse_marks(const std::string& text, std::vector<std::pair<int32, t_bonus>>& out) {
	out.clear();
	std::istringstream in(text);
	std::string part;
	while (std::getline(in, part, ';')) {
		if (part.empty())
			continue;
		const size_t eq = part.find('=');
		t_bonus list;
		const int32 n = eq == std::string::npos ? 0 : std::atoi(part.substr(0, eq).c_str());
		if (n <= 0 || n > 100000 || !parse_pairs(part.substr(eq + 1), list))
			return false;
		out.emplace_back(n, list);
	}
	std::sort(out.begin(), out.end(), [](const auto& a, const auto& b) { return a.first < b.first; });
	return out.size() <= 20;
}

struct s_rules {
	std::array<t_bonus, WHERE_COUNT> per;
	std::array<int32, 4> mult = { 0, 1, 2, 3 };
	std::vector<std::pair<int32, t_bonus>> marks, mvp;
};
s_rules g_rules;
std::map<int32, s_combo> g_combos;

std::string escape(const std::string& in) {
	std::string out;
	for (const char c : in) {
		if (c == '"' || c == '\\')
			out += '\\';
		if (static_cast<unsigned char>(c) >= 0x20)
			out += c;
	}
	return out;
}

/// Carta de monstro: encantamentos e testes ficam de fora.
bool is_album_card(const item_data& item) {
	if (item.type != IT_CARD || item.subtype == CARD_ENCHANT || item.ename.find("Card") == std::string::npos)
		return false;
	for (const char* skip : { "IDTest", "Anniversary", "RO Girl", "Stars 20" })
		if (item.ename.find(skip) != std::string::npos)
			return false;
	return true;
}
int32 where_of(const item_data& item) {
	const uint32 e = item.equip;
	return e & EQP_HAND_R ? 0 : e & EQP_ARMOR ? 1 : e & EQP_HAND_L ? 2 : e & EQP_GARMENT ? 3 : e & EQP_SHOES ? 4 : e & EQP_HELM ? 5 : e & EQP_ACC ? 6 : 7;
}
int32 tier_of_mob(const s_mob_db& mob, bool prize) {
	// Chefe = base única do chefes.hpp (#405): Álbum, Atlas, Caçadas e Auto Caça usam a mesma regra.
	return prize || mob.get_bosstype() == BOSSTYPE_MVP ? 3 : is_chefe(mob) ? 2 : 1;
}
/// Drops do jogo, sem os editados (DEC-40: editar um drop não muda o tier nem a meta da carta).
template <typename F> void each_drop(const s_mob_db& mob, F&& f) {
	for (const bool mvp : { false, true })
		for (const std::shared_ptr<s_mob_drop>& d : mobedit_original_list(mob, mvp))
			if (d != nullptr && d->nameid != 0)
				f(*d, mvp);
}
/// Drops como estão agora.
template <typename F> void each_live_drop(const s_mob_db& mob, F&& f) {
	for (const bool mvp : { false, true })
		for (const std::shared_ptr<s_mob_drop>& d : mvp ? mob.mvpitem : mob.dropitem)
			if (d != nullptr && d->nameid != 0)
				f(*d, mvp);
}
/// Carta feita no editor de itens (faixa da DEC-37).
bool own_card(t_itemid id) {
	return id >= 2900000 && id <= 2999999;
}
std::set<uint32> spawned_mobs() {
	std::set<uint32> out;
	for (const auto& [index, mobs] : mob_spawns(true))   // quem usa a lista pula os criados que não contam no Álbum
		for (const auto& [mob, qty] : mobs)
			out.insert(mob);
	return out;
}

std::string migrate(bool write);

/// Sem monstro que a derrube, só o nome diz se é de MVP.
int32 tier_of_name(t_itemid id) {
	const std::shared_ptr<item_data> item = item_db.find(id);
	return item != nullptr && item->ename.find("(MVP)") != std::string::npos ? 3 : 1;
}

/// Tier de cada carta pelo monstro de mapa de menor tier que a derruba (sem monstro de mapa: entre todos). Refeito também quando a
/// base de chefes muda (#411): chefe indicado pelo jogador baixa a carta para o tier 2, chefe tirado sobe para o 1.
void retier() {
	for (auto& [id, c] : g_catalog)
		c.tier = tier_of_name(id);
	const std::set<uint32> spawned = spawned_mobs();
	std::map<t_itemid, int32> best;
	std::map<t_itemid, bool> best_map;
	for (const auto& [mob_id, mob] : mob_db) {
		if (mob == nullptr || mob_created(mob_id))
			continue;
		const bool here = spawned.count(mob_id) != 0;
		each_drop(*mob, [&](const s_mob_drop& d, bool prize) {
			if (g_catalog.find(d.nameid) == g_catalog.end())
				return;
			const int32 tier = tier_of_mob(*mob, prize);
			const auto b = best.find(d.nameid);
			if (b == best.end() || (here && !best_map[d.nameid]) || (here == best_map[d.nameid] && tier < b->second)) {
				best[d.nameid] = tier;
				best_map[d.nameid] = here;
			}
		});
	}
	// Monstro criado que conta no Álbum (#1139): só decide o tier de carta que nenhum monstro do jogo derruba.
	std::map<t_itemid, int32> own;
	for (const uint32 id : mobnovo_counting('a')) {
		const std::shared_ptr<s_mob_db> mob = mob_db.find(id);
		each_live_drop(*mob, [&](const s_mob_drop& d, bool prize) {
			if (g_catalog.count(d.nameid) == 0 || best.count(d.nameid) != 0)
				return;
			const int32 tier = tier_of_mob(*mob, prize);
			const auto [it, fresh] = own.try_emplace(d.nameid, tier);
			if (!fresh)
				it->second = std::min(it->second, tier);
		});
	}
	for (const auto& list : { best, own })
		for (const auto& [id, tier] : list)
			g_catalog[id].tier = tier;
	// #1699: o Tipo da carta escolhido no Editor de itens vale por cima de tudo.
	for (auto& [id, c] : g_catalog)
		if (const int32 type = itemedit_card_type(static_cast<uint32>(id)); type > 0)
			c.tier = type;
}

/// Cartas feitas no editor (#1052): entram no Álbum quando um monstro criado que conta nele as derruba, e saem quando nenhum derruba.
/// As cópias registradas na conta ficam guardadas.
void own_cards() {
	std::set<t_itemid> now;
	for (const uint32 id : mobnovo_counting('a'))
		each_live_drop(*mob_db.find(id), [&](const s_mob_drop& d, bool) {
			if (const auto item = own_card(d.nameid) ? item_db.find(d.nameid) : nullptr; item != nullptr && item->type == IT_CARD && item->subtype != CARD_ENCHANT)
				now.insert(d.nameid);
		});
	for (auto it = g_catalog.begin(); it != g_catalog.end();)
		it = own_card(it->first) && now.count(it->first) == 0 ? g_catalog.erase(it) : std::next(it);
	for (const t_itemid id : now) {
		s_card& c = g_catalog[id];
		c.where = where_of(*item_db.find(id));
	}
}

/// De onde a carta vem agora (nasce em mapa ou só em outro lugar), com os drops editados no jogo (#942).
void resource() {
	own_cards();
	for (auto& [id, c] : g_catalog)
		c.source &= ~(ALBUM_MAP | ALBUM_MOB);
	const std::set<uint32> spawned = spawned_mobs();
	for (const auto& [mob_id, mob] : mob_db) {
		if (mob == nullptr || !mobnovo_counts(mob_id, 'a'))
			continue;
		const int32 flag = spawned.count(mob_id) != 0 ? ALBUM_MAP : ALBUM_MOB;
		for (const auto* list : { &mob->dropitem, &mob->mvpitem })
			for (const std::shared_ptr<s_mob_drop>& d : *list)
				if (const auto c = d != nullptr ? g_catalog.find(d->nameid) : g_catalog.end(); c != g_catalog.end())
					c->second.source |= flag;
	}
}

/// Monta o catálogo com os mapas, NPCs e caixas já carregados.
void build() {
	g_catalog.clear();
	for (const auto& [id, item] : item_db)
		if (item != nullptr && !own_card(id) && is_album_card(*item)) {
			s_card& c = g_catalog[id];
			c.where = where_of(*item);
		}
	resource();
	retier();  // menor tier entre os monstros de mapa (ou entre todos, se nenhum é de mapa)
	for (const auto& [gid, group] : itemdb_group)
		if (group != nullptr)
			for (const auto& [sub, random] : group->random)
				if (random != nullptr)
					for (const auto& [k, entry] : random->data)
						if (entry != nullptr)
							if (const auto c = g_catalog.find(entry->nameid); c != g_catalog.end())
								c->second.source |= ALBUM_BOX;
	for (const auto& [prefix, table] : g_pop_market_tables)
		for (const auto& [id, row] : table)
			if (const auto c = g_catalog.find(id); c != g_catalog.end() && row.lo > 0)
				c->second.source |= ALBUM_SHOP;
	g_built = true;
	size_t natural = 0;
	for (const auto& [id, c] : g_catalog)
		natural += (c.source & ALBUM_NATURAL) ? 1 : 0;
	ShowStatus("Midgard: Álbum com %u cartas, %u com fonte natural.\n", static_cast<uint32>(g_catalog.size()), static_cast<uint32>(natural));
	// Conferência da migração (#156): cartas com mais cópias no mod que no Álbum.
	const std::string check = migrate(false);
	if (check.rfind("ok|", 0) == 0 && check.find("\"raised\":0,") == std::string::npos)
		ShowWarning("Midgard: o álbum do item-collection-ui tem cartas com mais cópias que o Álbum: %s. Use @albui 1 migrate (GM).\n", check.c_str() + 3);
	else if (check.rfind("ok|", 0) == 0)
		ShowStatus("Midgard: álbum do item-collection-ui conferido: %s\n", check.c_str() + 3);
}

int32 cfg(const char* key, int64 fallback);
void load_rules() {
	for (int32 w = 0; w < WHERE_COUNT; ++w)
		if (!parse_pairs(config_str(MODULE, ("per_" + std::to_string(w)).c_str(), DEFAULT_PER[w]), g_rules.per[w]))
			parse_pairs(DEFAULT_PER[w], g_rules.per[w]);
	for (int32 t = 1; t <= 3; ++t)
		g_rules.mult[t] = cfg(("mult_" + std::to_string(t)).c_str(), t);
	if (!parse_marks(config_str(MODULE, "marks", DEFAULT_MARKS), g_rules.marks))
		parse_marks(DEFAULT_MARKS, g_rules.marks);
	if (!parse_marks(config_str(MODULE, "mvp", DEFAULT_MVP), g_rules.mvp))
		parse_marks(DEFAULT_MVP, g_rules.mvp);
}

bool active() {
	if (g_config_seen != config_version()) {
		g_config_seen = config_version();
		g_on = ready() && config_int(MODULE, "enabled", 1) != 0;
		load_rules();
		for (auto& [id, a] : g_accounts)
			a.dirty = true;
	}
	if (g_on && !g_built)
		build();
	return g_on;
}

int32 cfg(const char* key, int64 fallback) {
	return static_cast<int32>(std::clamp<int64>(config_int(MODULE, key, fallback), 0, 100000000));
}
/// Quantos combos a conta pode ter ativos ao mesmo tempo (#1478). Pausado (falta carta) também ocupa a vaga.
int32 combo_limit() {
	return std::max(1, cfg("combos", 4));
}
std::array<int32, 4> need() {
	return { 0, std::max(1, cfg("need_1", 10)), std::max(1, cfg("need_2", 3)), std::max(1, cfg("need_3", 1)) };
}

template <typename T> std::string numbers(const T& list) {
	std::string out;
	for (const auto& n : list)
		out += (out.empty() ? "" : ",") + std::to_string(n);
	return "[" + out + "]";
}

std::string catalog() {
	std::string out;
	for (const auto& [id, c] : g_catalog)
		out += (out.empty() ? "" : ",") + numbers(std::array<int64, 4>{ id, c.tier, c.where, c.source });
	return "ok|[" + out + "]";
}

std::string cards_here(map_session_data* sd) {
	const uint16 index = map_id2index(sd->m);
	const auto spawns = mob_spawns(true);  // inclui os MVPs de $@ccm_map$/$@ccm_mob das Caçadas
	std::set<t_itemid> cards;
	if (const auto found = spawns.find(index); found != spawns.end())
		for (const auto& [mob_id, qty] : found->second)
			if (const auto mob = mob_db.find(mob_id); mob != nullptr && mobnovo_counts(mob_id, 'a')) {
				const auto take = [&](const s_mob_drop& d, bool) {
					if (g_catalog.count(d.nameid))
						cards.insert(d.nameid);
				};
				if (mob_created(mob_id))
					each_live_drop(*mob, take);
				else
					each_drop(*mob, take);
			}
	std::string out;
	for (const t_itemid id : cards)
		out += (out.empty() ? "" : ",") + std::to_string(id);
	return "ok|{\"map\":\"" + std::string(mapindex_id2name(index)) + "\",\"cards\":[" + out + "]}";
}

std::string bonus_json(const t_bonus& list) {
	std::string out;
	for (const auto& [k, v] : list)
		out += (out.empty() ? "[\"" : ",[\"") + std::string(KINDS[k].name) + "\"," + std::to_string(v) + "]";
	return "[" + out + "]";
}
std::string marks_json(const std::vector<std::pair<int32, t_bonus>>& marks) {
	std::string out;
	for (const auto& [n, list] : marks)
		out += (out.empty() ? "[" : ",[") + std::to_string(n) + "," + bonus_json(list) + "]";
	return "[" + out + "]";
}
constexpr int32 GM_LEVEL = 99;
/// Ordem do `cfg extra` e da lista "extra" que a janela recebe.
constexpr struct {
	const char* key;
	int32 base;
} EXTRA[] = { { "evo_2", 25 }, { "evo_3", 50 }, { "dia_ini", 6 }, { "dia_fim", 18 }, { "fuso", -3 }, { "dust_1", 5 }, { "dust_2", 10 }, { "dust_3", 20 }, { "dust_4", 40 } };
std::string extra_json() {
	std::string out;
	for (const auto& e : EXTRA)
		out += (out.empty() ? "[" : ",") + std::to_string(config_int(MODULE, e.key, e.base));
	return out + "]";
}
std::string config_json(map_session_data* sd) {
	std::string per;
	for (int32 w = 0; w < WHERE_COUNT; ++w)
		per += (w ? "," : "") + bonus_json(g_rules.per[w]);
	return "ok|{\"need\":" + numbers(need()) + ",\"fee\":" + numbers(std::array<int32, 2>{ cfg("fee_dep", 1000), cfg("fee_wd", 10000) })
		+ ",\"extras\":" + std::to_string(cfg("extras", 1) ? 1 : 0) + ",\"max\":" + std::to_string(std::max(1, cfg("max", 9999)))
		+ ",\"extra\":" + extra_json() + ",\"combos\":" + std::to_string(combo_limit()) + ",\"mult\":" + numbers(g_rules.mult) + ",\"per\":[" + per + "],\"marks\":" + marks_json(g_rules.marks) + ",\"mvp\":" + marks_json(g_rules.mvp)
		+ ",\"gm\":" + (pc_get_group_level(sd) >= GM_LEVEL ? "1" : "0") + "}";
}

/// Todas as cartas do combo com as cópias pedidas (carta de MVP: 1)?
bool combo_met(const s_account& a, const s_combo& k) {
	const std::array<int32, 4> goal = need();
	std::istringstream cards(k.cards);
	std::string part;
	bool any = false;
	while (std::getline(cards, part, ',')) {
		const t_itemid card = std::strtoul(part.c_str(), nullptr, 10);
		const auto c = g_catalog.find(card);
		if (c == g_catalog.end())
			return false;
		const int32 want = c->second.tier == 3 ? 1 : std::min(goal[c->second.tier], k.need);
		if (!a.copies.count(card) || a.copies.at(card) < want)
			return false;
		any = true;
	}
	return any;
}

/// Nível do combo completo (#1490): 1; 2 com toda carta comum e de chefe completa no Álbum; 3 com o dobro disso. Combo só de MVP fica no 1.
int32 combo_level(const s_account& a, const s_combo& k) {
	const std::array<int32, 4> goal = need();
	std::istringstream cards(k.cards);
	std::string part;
	int32 level = 3;
	bool any = false;
	while (std::getline(cards, part, ',')) {
		const t_itemid card = std::strtoul(part.c_str(), nullptr, 10);
		const auto c = g_catalog.find(card);
		if (c == g_catalog.end() || c->second.tier == 3)
			continue;
		any = true;
		const auto n = a.copies.find(card);
		const int32 have = n == a.copies.end() ? 0 : n->second;
		level = std::min(level, have >= goal[c->second.tier] * 2 ? 3 : have >= goal[c->second.tier] ? 2 : 1);
	}
	return any ? level : 1;
}
int32 evo_pct(int32 level) {
	return level == 3 ? cfg("evo_3", 50) : level == 2 ? cfg("evo_2", 25) : 0;
}
/// Cópias além da primeira, de todas as cartas do Álbum: é o que faz o combo de peso crescer (#1490).
int64 repetidas(const s_account& a) {
	int64 out = 0;
	for (const auto& [id, n] : a.copies)
		out += n > 1 && g_catalog.count(id) ? n - 1 : 0;
	return out;
}
/// Soma dos bônus da conta: cada carta completa, marcos, coleção de MVPs e combos ativos e completos.
void recount(s_account& a) {
	a.total.clear();
	a.dirty = false;
	const std::array<int32, 4> goal = need();
	int32 done = 0, mvps = 0;
	auto add = [&a](const t_bonus& list, int32 times) { for (const auto& [k, v] : list) a.total[k] += v * times; };
	for (const auto& [id, n] : a.copies) {
		const auto c = g_catalog.find(id);
		if (c == g_catalog.end() || n < goal[c->second.tier])
			continue;
		++done;
		mvps += c->second.tier == 3 ? 1 : 0;
		add(g_rules.per[c->second.where], g_rules.mult[c->second.tier]);
	}
	for (const auto& [n, list] : g_rules.marks)
		if (done >= n)
			add(list, 1);
	for (const auto& [n, list] : g_rules.mvp)
		if (mvps >= n)
			add(list, 1);
	a.scripts.clear();
	int32 slots = combo_limit();
	for (const int32 id : a.active) {
		// O GM baixou o limite: os que passam dele (na ordem do `active` que a janela recebe) não contam até o jogador desativar algum.
		if (--slots < 0)
			break;
		const auto k = g_combos.find(id);
		if (k == g_combos.end() || !combo_met(a, k->second))
			continue;
		t_bonus list;
		if (parse_pairs(k->second.bonus, list)) {
			const int32 pct = evo_pct(combo_level(a, k->second));
			for (const auto& [kind, v] : list) {
				const int32 value = pct != 0 && grows(kind) ? static_cast<int32>(std::floor(v * (100.0 + pct) / 100.0 + 0.5)) : v;
				if (kind == KIND_PESO_REP)
					a.total[KIND_PESO] += static_cast<int32>(std::min<int64>(PESO_MAX, static_cast<int64>(v) * repetidas(a)));
				else if (kind == KIND_FATAL && a.total[kind] > 0)
					a.total[kind] = std::min(a.total[kind], value);
				else
					a.total[kind] += value;
			}
		}
		if (k->second.code != nullptr)
			a.scripts.push_back(id);
	}
	for (auto it = a.total.begin(); it != a.total.end();)
		it = it->second == 0 ? a.total.erase(it) : std::next(it);
}
std::string now_json(s_account& a) {
	if (a.dirty)
		recount(a);
	return bonus_json(t_bonus(a.total.begin(), a.total.end()));
}
/// Recalcula o personagem (bônus novos valem na hora).
void refresh(map_session_data* sd) {
	g_accounts[conta_de(*sd)].dirty = true;
	if (sd->state.active)
		status_calc_pc(sd, SCO_NONE);
}
/// Configuração mudou: recalcula quem está no jogo.
void refresh_all() {
	for (auto& [id, a] : g_accounts)
		a.dirty = true;
	s_mapiterator* it = mapit_getallusers();
	for (map_session_data* pl = (map_session_data*)mapit_first(it); mapit_exists(it); pl = (map_session_data*)mapit_next(it))
		if (pl->state.active && !population_engine_is_population_pc(pl->id))
			status_calc_pc(pl, SCO_NONE);
	mapit_free(it);
}

/// cfg base <n> <c> <m> <xn> <xc> <xm> <taxa dep> <taxa saque> <extras> <max> | cfg combos <limite de ativos> | cfg per <0..7> <pares|-> | cfg marks <texto|-> | cfg mvp <texto|-> | cfg reset
std::string config_set(map_session_data* sd, const std::string& what, std::istringstream& in) {
	if (pc_get_group_level(sd) < GM_LEVEL)
		return "err|Só GM configura o Álbum.";
	const std::string who = sd->status.name;
	auto put_int = [&who](const char* key, int64 v) { return set_config_int(MODULE, key, v, who.c_str()); };
	auto put_str = [&who](const std::string& key, const std::string& v) { return set_config_str(MODULE, key.c_str(), v, who.c_str()); };
	bool ok = true;
	if (what == "base") {
		int64 v[10] = {};
		for (int64& x : v)
			in >> x;
		if (in.fail() || v[0] < 1 || v[1] < 1 || v[2] < 1 || v[0] > 1000 || v[1] > 1000 || v[2] > 1000 || v[6] < 0 || v[7] < 0 || v[9] < 1 || v[9] > 1000000)
			return "err|Valores inválidos.";
		const char* keys[10] = { "need_1", "need_2", "need_3", "mult_1", "mult_2", "mult_3", "fee_dep", "fee_wd", "extras", "max" };
		for (int32 i = 0; i < 10 && ok; ++i)
			ok = put_int(keys[i], i == 8 ? (v[i] ? 1 : 0) : std::clamp<int64>(v[i], 0, 100000000));
	} else if (what == "extra") {   // evolução, dia e noite e o Dust dos MVPs (#1490)
		int64 v[9] = {};
		for (int64& x : v)
			in >> x;
		if (in.fail() || v[0] < 0 || v[0] > 1000 || v[1] < v[0] || v[1] > 1000 || v[2] < 0 || v[3] <= v[2] || v[3] > 24 || v[4] < -12 || v[4] > 14
			|| std::any_of(v + 5, v + 9, [](int64 n) { return n < 0 || n > 100000; }))
			return "err|Valores inválidos.";
		for (int32 i = 0; i < 9 && ok; ++i)
			ok = put_int(EXTRA[i].key, v[i]);
	} else if (what == "combos") {
		int32 n = 0;
		in >> n;
		if (in.fail() || n < 1 || n > 100)
			return "err|Valores inválidos.";
		ok = put_int("combos", n);
	} else if (what == "per" || what == "marks" || what == "mvp") {
		int32 w = 0;
		if (what == "per" && (!(in >> w) || w < 0 || w >= WHERE_COUNT))
			return "err|Valores inválidos.";
		std::string text;
		in >> text;
		if (text == "-")
			text.clear();
		t_bonus pairs;
		std::vector<std::pair<int32, t_bonus>> marks;
		if (what == "per" ? !parse_pairs(text, pairs) : !parse_marks(text, marks))
			return "err|Valores inválidos.";
		ok = put_str(what == "per" ? "per_" + std::to_string(w) : what, text);
	} else if (what == "reset") {
		const char* keys[10] = { "need_1", "need_2", "need_3", "mult_1", "mult_2", "mult_3", "fee_dep", "fee_wd", "extras", "max" };
		const int64 base[10] = { 10, 3, 1, 1, 2, 3, 1000, 10000, 1, 9999 };
		for (int32 i = 0; i < 10 && ok; ++i)
			ok = put_int(keys[i], base[i]);
		for (int32 w = 0; w < WHERE_COUNT && ok; ++w)
			ok = put_str("per_" + std::to_string(w), DEFAULT_PER[w]);
		ok = ok && put_int("combos", 4);
		for (const auto& e : EXTRA)
			ok = ok && put_int(e.key, e.base);
		ok = ok && put_str("marks", DEFAULT_MARKS) && put_str("mvp", DEFAULT_MVP);
	} else
		return "err|Pedido desconhecido.";
	if (!ok)
		return "err|Não gravou; veja o log do servidor.";
	active();  // relê as regras
	refresh_all();
	return config_json(sd);
}

/// Cartas do catálogo na mochila que dá para depositar (não vinculadas, não alugadas, não favoritas).
std::map<t_itemid, int32> bag_of(map_session_data* sd) {
	std::map<t_itemid, int32> out;
	for (int32 i = 0; i < MAX_INVENTORY; ++i) {
		const item& it = sd->inventory.u.items_inventory[i];
		if (it.nameid != 0 && it.amount > 0 && !it.bound && it.expire_time == 0 && !it.favorite && g_catalog.count(it.nameid))
			out[it.nameid] += it.amount;
	}
	return out;
}
std::string object(const std::map<t_itemid, int32>& m) {
	std::string out;
	for (const auto& [id, n] : m)
		if (n > 0)
			out += (out.empty() ? "\"" : ",\"") + std::to_string(id) + "\":" + std::to_string(n);
	return "{" + out + "}";
}
std::string list(map_session_data* sd) {
	s_account& a = g_accounts[conta_de(*sd)];
	return "ok|{\"have\":" + object(a.copies) + ",\"bag\":" + object(bag_of(sd)) + ",\"zeny\":" + std::to_string(sd->status.zeny)
		+ ",\"active\":" + numbers(a.active) + ",\"now\":" + now_json(a) + "}";
}

std::string sources(map_session_data* sd, std::istringstream& in) {
	t_itemid id = 0;
	in >> id;
	const auto card = in.fail() ? g_catalog.end() : g_catalog.find(id);
	if (card == g_catalog.end())
		return "err|Esta carta não está no álbum.";
	std::map<uint32, std::vector<std::pair<uint32, uint16>>> where;  ///< monstro -> [(qtd, mapa)]
	for (const auto& [index, mobs] : mob_spawns(true))
		for (const auto& [mob, qty] : mobs)
			where[mob].emplace_back(qty, index);
	struct s_row {
		uint32 mob = 0, rate = 0;
		bool mvp = false, here = false;
		int32 level = 0, mine = 0;  ///< mine = chance com os bônus do personagem (como o @mobinfo)
	};
	std::vector<s_row> rows;
	for (const auto& [mob_id, mob] : mob_db) {
		if (mob == nullptr || !mobnovo_counts(mob_id, 'a'))
			continue;
		uint32 rate = 0;
		int32 mine = 0;
		const auto look = [&](const s_mob_drop& d, bool prize) {
			if (d.nameid != id)
				return;
			rate = std::max<uint32>(rate, d.rate);
			mine = std::max(mine, prize ? static_cast<int32>(d.rate) : drop_with_bonus(sd, mob, d.rate));  // prêmio de MVP: sem bônus de drop
		};
		if (mob_created(mob_id))
			each_live_drop(*mob, look);
		else
			each_drop(*mob, look);
		if (rate != 0)
			rows.push_back({ mob_id, rate, mob->get_bosstype() == BOSSTYPE_MVP, where.count(mob_id) != 0, mob->lv, mine });
	}
	std::sort(rows.begin(), rows.end(), [](const s_row& a, const s_row& b) { return a.here != b.here ? a.here : a.rate != b.rate ? a.rate > b.rate : a.mob < b.mob; });
	if (rows.size() > 12)
		rows.resize(12);
	std::string mobs;
	for (const s_row& r : rows) {
		std::vector<std::pair<uint32, uint16>> maps = where.count(r.mob) ? where[r.mob] : std::vector<std::pair<uint32, uint16>>{};
		std::sort(maps.begin(), maps.end(), [](const auto& a, const auto& b) { return a.first > b.first; });
		std::string m;
		for (size_t i = 0; i < maps.size() && i < 8; ++i)
			m += (m.empty() ? "[\"" : ",[\"") + std::string(mapindex_id2name(maps[i].second)) + "\"," + std::to_string(maps[i].first) + "," + (can_warp(maps[i].second) ? "1" : "0") + "]";
		mobs += (mobs.empty() ? "[" : ",[") + std::to_string(r.mob) + "," + std::to_string(r.level) + "," + (r.mvp ? "1" : "0") + "," + std::to_string(r.rate) + ",[" + m + "]," + std::to_string(r.mine) + "]";
	}
	int32 boxes = 0;
	for (const auto& [gid, group] : itemdb_group) {
		bool in_group = false;
		if (group != nullptr)
			for (const auto& [sub, random] : group->random)
				if (random != nullptr)
					for (const auto& [k, entry] : random->data)
						in_group |= entry != nullptr && entry->nameid == id;
		boxes += in_group ? 1 : 0;
	}
	uint32 lo = 0, hi = 0;
	for (const auto& [prefix, table] : g_pop_market_tables)
		if (const auto row = table.find(id); row != table.end() && row->second.lo > 0) {
			lo = lo == 0 ? row->second.lo : std::min(lo, row->second.lo);
			hi = std::max({ hi, row->second.hi, row->second.lo });
		}
	return "ok|{\"mobs\":[" + mobs + "],\"src\":" + std::to_string(card->second.source) + ",\"boxes\":" + std::to_string(boxes) + ",\"shop\":[" + std::to_string(lo) + "," + std::to_string(hi) + "]}";
}

std::string combos() {
	std::string out;
	for (const auto& [id, c] : g_combos)
		out += (out.empty() ? "[" : ",[") + std::to_string(id) + ",\"" + escape(c.name) + "\",[" + c.cards + "]," + std::to_string(c.need) + "," + [&c] { t_bonus b; return parse_pairs(c.bonus, b) ? bonus_json(b) : std::string("[]"); }() + ",\"" + escape(c.script) + "\"]";
	return "ok|[" + out + "]";
}

// ------------------------------------------------------------------ depositar e sacar

bool usable(const item& it) {
	return it.amount > 0 && !it.bound && it.expire_time == 0 && !it.favorite;
}
/// Teto de cópias da carta: a meta, ou o máximo quando a configuração deixa guardar extras.
int32 cap_of(t_itemid id) {
	return cfg("extras", 1) ? std::max(1, cfg("max", 9999)) : need()[g_catalog.at(id).tier];
}
/// Grava as cópias da conta depois de o personagem ser salvo (DEC-08).
void save(map_session_data* sd, const char* type, const std::map<t_itemid, int32>& changed, const std::string& payload) {
	const s_account& a = g_accounts[conta_de(*sd)];
	std::string rows;
	for (const auto& [id, n] : changed)
		rows += (rows.empty() ? "(" : ",(") + std::to_string(conta_de(*sd)) + "," + std::to_string(id) + "," + std::to_string(a.copies.count(id) ? a.copies.at(id) : 0) + ",UTC_TIMESTAMP())";
	s_event e;
	e.operation_id = new_operation_id(MODULE, sd->status.char_id);
	e.event_type = type;
	e.source = MODULE;
	fill_actor(e, sd);
	e.payload = payload;
	e.after_sql = "INSERT INTO `midgard_album` (`account_id`, `nameid`, `copies`, `updated_at`) VALUES " + rows
		+ " ON DUPLICATE KEY UPDATE `copies` = VALUES(`copies`), `updated_at` = VALUES(`updated_at`)";
	value_save(sd, std::move(e));
}
std::string pairs_json(const std::map<t_itemid, int32>& m) {
	std::string out;
	for (const auto& [id, n] : m)
		out += (out.empty() ? "[" : ",[") + std::to_string(id) + "," + std::to_string(n) + "]";
	return "[" + out + "]";
}
std::string fmt_n(int64 n) {
	std::string s = std::to_string(n);
	for (int32 i = static_cast<int32>(s.size()) - 3; i > 0; i -= 3)
		s.insert(static_cast<size_t>(i), ".");
	return s;
}

/// Confere e faz um lote de depósitos: tudo ou nada.
/// Combos que o depósito acabou de completar (#629): o client celebra (CartaCelebra) e oferece ativar.
///   @@event combo <id> <ativo 0|1> <cartas> <bônus "tipo:valor,..." ou -> <nome...>   (cabe nos 254 do chat)
std::set<int32> combos_met(const s_account& a) {
	std::set<int32> out;
	for (const auto& [id, k] : g_combos)
		if (combo_met(a, k))
			out.insert(id);
	return out;
}
void announce_combos(map_session_data* sd, const s_account& a, const std::set<int32>& before) {
	if (sd->fd <= 0)
		return;
	for (const auto& [id, k] : g_combos) {
		if (before.count(id) || !combo_met(a, k))
			continue;
		std::string line = "@@event combo " + std::to_string(id) + (a.active.count(id) ? " 1 " : " 0 ") + k.cards + " " + (k.bonus.empty() ? "-" : k.bonus) + " ";
		std::string name = k.name.empty() ? "Combo" : k.name;
		if (line.size() + name.size() > 250)
			name = name.substr(0, line.size() < 250 ? 250 - line.size() : 0);
		line += name;
		clif_displaymessage(sd->fd, line.c_str());
	}
}
std::string deposit(map_session_data* sd, const std::map<t_itemid, int32>& want, bool many) {
	if (want.empty())
		return "err|Nada para depositar.";
	s_account& a = g_accounts[conta_de(*sd)];
	const std::map<t_itemid, int32> bag = bag_of(sd);
	int32 total = 0;
	const std::set<int32> met_before = combos_met(a);
	for (const auto& [id, n] : want) {
		if (!g_catalog.count(id))
			return "err|Esta carta não está no álbum. Nada foi feito.";
		const int32 have = a.copies.count(id) ? a.copies[id] : 0, in_bag = bag.count(id) ? bag.at(id) : 0;
		if (n <= 0 || n > in_bag)
			return "err|A mochila não tem mais essas cópias. Nada foi feito.";
		if (have + n > cap_of(id))
			return "err|O álbum não guarda tantas cópias desta carta. Nada foi feito.";
		total += n;
	}
	const int64 fee = static_cast<int64>(total) * cfg("fee_dep", 1000);
	if (fee > static_cast<int64>(sd->status.zeny))
		return "err|Zeny insuficiente para a taxa (" + fmt_n(fee) + " z). Nada foi feito.";
	for (const auto& [id, n] : want) {
		int32 left = n;
		for (int32 i = 0; i < MAX_INVENTORY && left > 0; ++i) {
			const item& it = sd->inventory.u.items_inventory[i];
			if (it.nameid != id || !usable(it))
				continue;
			const int32 take = std::min<int32>(left, it.amount);
			if (pc_delitem(sd, i, take, 0, 0, LOG_TYPE_OTHER) == 0)
				left -= take;
		}
		a.copies[id] += n - left;  // a mochila já foi conferida: left fica 0
	}
	if (fee > 0)
		pc_payzeny(sd, static_cast<int32>(fee), LOG_TYPE_OTHER);
	refresh(sd);
	announce_combos(sd, a, met_before);
	save(sd, many ? "album.deposit_many" : "album.deposit", want, "{\"cards\":" + pairs_json(want) + ",\"fee\":" + std::to_string(fee) + "}");
	return "";
}
std::string deposit_one(map_session_data* sd, std::istringstream& in) {
	t_itemid id = 0;
	int32 n = 0;
	in >> id >> n;
	if (in.fail())
		return "err|Pedido inválido.";
	if (const std::string err = deposit(sd, { { id, n } }, false); !err.empty())
		return err;
	const s_account& a = g_accounts[conta_de(*sd)];
	const std::map<t_itemid, int32> bag = bag_of(sd);
	return "ok|{\"have\":" + std::to_string(a.copies.at(id)) + ",\"bag\":" + std::to_string(bag.count(id) ? bag.at(id) : 0) + ",\"zeny\":" + std::to_string(sd->status.zeny)
		+ ",\"text\":\"Depositou " + std::to_string(n) + (n > 1 ? " cópias." : " cópia.") + "\"}";
}
/// depm <carta>:<n>,<carta>:<n>,...
std::string deposit_many(map_session_data* sd, std::istringstream& in) {
	std::string list;
	in >> list;
	std::map<t_itemid, int32> want;
	std::istringstream parts(list);
	std::string part;
	while (std::getline(parts, part, ',')) {
		const size_t colon = part.find(':');
		if (colon == std::string::npos)
			return "err|Pedido inválido.";
		const t_itemid id = std::strtoul(part.substr(0, colon).c_str(), nullptr, 10);
		const int32 n = std::atoi(part.c_str() + colon + 1);
		if (id == 0 || n <= 0)
			return "err|Pedido inválido.";
		want[id] += n;
	}
	if (const std::string err = deposit(sd, want, true); !err.empty())
		return err;
	int32 total = 0;
	for (const auto& [id, n] : want)
		total += n;
	return "ok|{\"zeny\":" + std::to_string(sd->status.zeny) + ",\"text\":\"Depositou " + std::to_string(total) + " cópias de " + std::to_string(want.size()) + (want.size() > 1 ? " cartas.\"}" : " carta.\"}");
}
/// wd <carta> <n>: a carta volta para a mochila de quem está jogando.
std::string withdraw(map_session_data* sd, std::istringstream& in) {
	t_itemid id = 0;
	int32 n = 0;
	in >> id >> n;
	s_account& a = g_accounts[conta_de(*sd)];
	if (in.fail() || !g_catalog.count(id) || n <= 0)
		return "err|Pedido inválido.";
	const int32 have = a.copies.count(id) ? a.copies[id] : 0;
	if (n > have)
		return "err|O álbum não tem tantas cópias desta carta. Nada foi feito.";
	const int64 fee = static_cast<int64>(n) * cfg("fee_wd", 10000);
	if (fee > static_cast<int64>(sd->status.zeny))
		return "err|Zeny insuficiente para a taxa (" + fmt_n(fee) + " z). Nada foi feito.";
	if (pc_checkadditem(sd, id, n) == CHKADDITEM_OVERAMOUNT || sd->weight + itemdb_weight(id) * n > sd->max_weight || pc_inventoryblank(sd) < 1)
		return "err|Sem espaço ou peso na mochila. Nada foi feito.";
	item it{};
	it.nameid = id;
	it.identify = 1;
	{
		origin_scope from(MODULE, 0);
		if (pc_additem(sd, &it, n, LOG_TYPE_OTHER) != ADDITEM_SUCCESS)
			return "err|A mochila recusou a carta. Nada foi feito.";
	}
	a.copies[id] = have - n;
	if (fee > 0)
		pc_payzeny(sd, static_cast<int32>(fee), LOG_TYPE_OTHER);
	refresh(sd);
	save(sd, "album.withdraw", { { id, n } }, "{\"cards\":[[" + std::to_string(id) + "," + std::to_string(n) + "]],\"fee\":" + std::to_string(fee) + "}");
	const std::map<t_itemid, int32> bag = bag_of(sd);
	return "ok|{\"have\":" + std::to_string(a.copies[id]) + ",\"bag\":" + std::to_string(bag.count(id) ? bag.at(id) : 0) + ",\"zeny\":" + std::to_string(sd->status.zeny)
		+ ",\"text\":\"Sacou " + std::to_string(n) + (n > 1 ? " cópias" : " cópia") + " para a mochila.\"}";
}

// ------------------------------------------------------------------ combos (#155)

std::string sql_esc(const std::string& in) {
	std::string out(in.size() * 2 + 1, '\0');
	out.resize(Sql_EscapeStringLen(mmysql_handle, &out[0], in.c_str(), in.size()));
	return out;
}
bool sql(const std::string& query) {
	if (SQL_ERROR == Sql_QueryStr(mmysql_handle, query.c_str())) {
		Sql_ShowDebug(mmysql_handle);
		return false;
	}
	return true;
}
/// Compila o script avançado; nullptr se vazio. `ok` falso se tem erro.
script_code* compile(const std::string& text, bool& ok) {
	ok = true;
	if (text.empty())
		return nullptr;
	script_code* code = parse_script(("{" + text + "}").c_str(), "album_combo", 0, 0);
	ok = code != nullptr;
	return code;
}
void set_code(s_combo& c, script_code* code) {
	if (c.code != nullptr)
		script_free_code(c.code);
	c.code = code;
}
std::map<int32, std::string> g_script_parts;  ///< script chegando em partes (hex), por combo

/// combo on|off <id>
std::string combo_toggle(map_session_data* sd, bool on, std::istringstream& in) {
	int32 id = 0;
	in >> id;
	const auto k = g_combos.find(id);
	if (in.fail() || k == g_combos.end())
		return "err|Combo desconhecido.";
	s_account& a = g_accounts[conta_de(*sd)];
	if (on && !combo_met(a, k->second))
		return "err|Faltam cartas no álbum para este combo.";
	if (on && !a.active.count(id) && static_cast<int32>(a.active.size()) >= combo_limit())
		return "err|Limite de " + std::to_string(combo_limit()) + " combos ativos. Desative um para ativar este.";
	if (!sql("INSERT INTO `midgard_album_combo` (`account_id`, `combo_id`, `active`, `updated_at`) VALUES (" + std::to_string(conta_de(*sd)) + "," + std::to_string(id)
			+ "," + (on ? "1" : "0") + ",UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE `active` = VALUES(`active`), `updated_at` = VALUES(`updated_at`)"))
		return "err|Não gravou; veja o log do servidor.";
	if (on)
		a.active.insert(id);
	else
		a.active.erase(id);
	refresh(sd);
	return "ok|{\"active\":" + numbers(a.active) + "}";
}
/// combo save <id|0> <cópias> <cartas> <bônus|-> <nome...>
std::string combo_save(map_session_data* sd, std::istringstream& in) {
	int32 id = 0, copies = 0;
	std::string cards, bonus, name;
	in >> id >> copies >> cards >> bonus;
	std::getline(in, name);
	name.erase(0, name.find_first_not_of(' '));
	if (bonus == "-")
		bonus.clear();
	t_bonus list;
	if (in.bad() || copies < 1 || copies > 10 || name.empty() || name.size() > 60 || !parse_pairs(bonus, list) || (id != 0 && !g_combos.count(id)))
		return "err|Combo inválido.";
	std::set<t_itemid> seen;
	std::string clean;
	std::istringstream parts(cards);
	std::string part;
	while (std::getline(parts, part, ',')) {
		const t_itemid card = std::strtoul(part.c_str(), nullptr, 10);
		if (!g_catalog.count(card) || !seen.insert(card).second)
			return "err|Carta inválida ou repetida no combo.";
		clean += (clean.empty() ? "" : ",") + std::to_string(card);
	}
	if (seen.size() < 2 || seen.size() > 15)
		return "err|Um combo tem de 2 a 15 cartas.";
	if (id == 0) {
		id = 1000;
		for (const auto& [k, c] : g_combos)
			id = std::max(id, k + 1);
	}
	if (!sql("INSERT INTO `midgard_album_combo_def` (`combo_id`, `name`, `need`, `cards`, `bonus`, `updated_at`) VALUES (" + std::to_string(id) + ",'" + sql_esc(name) + "',"
			+ std::to_string(copies) + ",'" + clean + "','" + bonus + "',UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE `name` = VALUES(`name`), `need` = VALUES(`need`),"
			" `cards` = VALUES(`cards`), `bonus` = VALUES(`bonus`), `updated_at` = VALUES(`updated_at`)"))
		return "err|Não gravou; veja o log do servidor.";
	s_combo& c = g_combos[id];
	c.name = name;
	c.need = copies;
	c.cards = clean;
	c.bonus = bonus;
	refresh_all();
	return "ok|{\"id\":" + std::to_string(id) + "}";
}
/// combo script <id> <parte> <total> <hex|->: o script vem em partes (o comando tem 255 letras).
std::string combo_script(std::istringstream& in) {
	int32 id = 0, part = 0, total = 0;
	std::string hex;
	in >> id >> part >> total >> hex;
	const auto k = g_combos.find(id);
	if (in.fail() || k == g_combos.end() || part < 0 || total < 1 || total > 8 || part >= total)
		return "err|Pedido inválido.";
	if (part == 0)
		g_script_parts[id].clear();
	if (hex != "-") {
		if (hex.size() % 2 || hex.find_first_not_of("0123456789abcdefABCDEF") != std::string::npos)
			return "err|Pedido inválido.";
		for (size_t i = 0; i < hex.size(); i += 2)
			g_script_parts[id] += static_cast<char>(std::strtol(hex.substr(i, 2).c_str(), nullptr, 16));
	}
	if (part + 1 < total)
		return "ok|{\"part\":" + std::to_string(part) + "}";
	const std::string text = g_script_parts[id];
	g_script_parts.erase(id);
	if (text.size() > 440)
		return "err|O script passa de 440 letras.";
	bool ok = true;
	script_code* code = compile(text, ok);
	if (!ok)
		return "err|O script tem erro; veja o log do servidor. Nada mudou.";
	if (!sql("UPDATE `midgard_album_combo_def` SET `script` = '" + sql_esc(text) + "', `updated_at` = UTC_TIMESTAMP() WHERE `combo_id` = " + std::to_string(id))) {
		if (code != nullptr)
			script_free_code(code);
		return "err|Não gravou; veja o log do servidor.";
	}
	k->second.script = text;
	set_code(k->second, code);
	refresh_all();
	return "ok|{\"id\":" + std::to_string(id) + "}";
}
/// combo del <id>: some para todas as contas.
std::string combo_delete(std::istringstream& in) {
	int32 id = 0;
	in >> id;
	const auto k = g_combos.find(id);
	if (in.fail() || k == g_combos.end())
		return "err|Combo desconhecido.";
	if (!sql("DELETE FROM `midgard_album_combo_def` WHERE `combo_id` = " + std::to_string(id)) || !sql("DELETE FROM `midgard_album_combo` WHERE `combo_id` = " + std::to_string(id)))
		return "err|Não apagou; veja o log do servidor.";
	set_code(k->second, nullptr);
	g_combos.erase(k);
	for (auto& [acc, a] : g_accounts)
		a.active.erase(id);
	refresh_all();
	return "ok|{\"id\":" + std::to_string(id) + "}";
}
std::string combo(map_session_data* sd, std::istringstream& in) {
	std::string what;
	in >> what;
	if (what == "on" || what == "off")
		return combo_toggle(sd, what == "on", in);
	if (pc_get_group_level(sd) < GM_LEVEL)
		return "err|Só GM cria, edita ou apaga combos.";
	if (what == "save")
		return combo_save(sd, in);
	if (what == "script")
		return combo_script(in);
	return what == "del" ? combo_delete(in) : "err|Pedido desconhecido.";
}

// ------------------------------------------------------------------ migração do item-collection-ui (#156)

/// Lê o álbum do mod (mod store da conta) e, com `write`, traz para o Álbum sem baixar nenhuma contagem.
/// O passo 18 do schema já fez isso na primeira subida; aqui dá para repetir e conferir.
std::string migrate(bool write) {
	if (SQL_ERROR == Sql_QueryStr(mmysql_handle, "SELECT `owner`, `path`, IF(`kind` = 's', CAST(`str` AS SIGNED), `num`) FROM `mod_store`"
			" WHERE `mod_name` = 'item-collection-ui' AND `scope` = 1 AND (`path` LIKE 'client.c.%' OR `path` LIKE 'client.a.%')")) {
		Sql_ShowDebug(mmysql_handle);
		return "err|Não consegui ler o mod store; veja o log do servidor.";
	}
	std::map<uint32, std::map<t_itemid, int32>> mod;
	int32 combos = 0;
	char* d[3] = {};
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		for (size_t i = 0; i < 3; ++i)
			Sql_GetData(mmysql_handle, i, &d[i], nullptr);
		const std::string path = d[1] ? d[1] : "";
		const int64 n = d[2] ? std::strtoll(d[2], nullptr, 10) : 0;
		if (path.rfind("client.a.", 0) == 0)
			combos += n != 0 ? 1 : 0;
		else if (const t_itemid id = std::strtoul(path.c_str() + 9, nullptr, 10); id != 0 && n > 0)
			mod[std::strtoul(d[0], nullptr, 10)][id] = static_cast<int32>(std::min<int64>(n, 1000000));
	}
	Sql_FreeResult(mmysql_handle);
	int32 cards = 0, copies = 0, raised = 0, kept = 0, complete = 0;
	std::set<t_itemid> outside;
	const std::array<int32, 4> goal = need();
	std::string rows;
	for (auto& [account, list] : mod) {
		s_account& a = g_accounts[account];
		for (const auto& [id, n] : list) {
			++cards;
			copies += n;
			const auto c = g_catalog.find(id);
			if (c == g_catalog.end())
				outside.insert(id);
			else if (n >= goal[c->second.tier])
				++complete;
			const int32 now = a.copies.count(id) ? a.copies[id] : 0;
			if (now >= n) {
				++kept;
				continue;
			}
			++raised;
			if (write) {
				a.copies[id] = n;
				a.dirty = true;
				rows += (rows.empty() ? "(" : ",(") + std::to_string(account) + "," + std::to_string(id) + "," + std::to_string(n) + ",UTC_TIMESTAMP())";
			}
		}
	}
	if (write && !rows.empty()) {
		if (!sql("INSERT INTO `midgard_album` (`account_id`, `nameid`, `copies`, `updated_at`) VALUES " + rows
				+ " ON DUPLICATE KEY UPDATE `copies` = GREATEST(`copies`, VALUES(`copies`)), `updated_at` = VALUES(`updated_at`)"))
			return "err|Não gravou; veja o log do servidor.";
		refresh_all();
	}
	return "ok|{\"accounts\":" + std::to_string(mod.size()) + ",\"cards\":" + std::to_string(cards) + ",\"copies\":" + std::to_string(copies)
		+ ",\"complete\":" + std::to_string(complete) + ",\"kept\":" + std::to_string(kept) + ",\"raised\":" + std::to_string(raised)
		+ ",\"outside\":" + numbers(outside) + ",\"combos\":" + std::to_string(combos) + ",\"written\":" + (write ? "1" : "0") + "}";
}

bool load() {
	g_accounts.clear();
	for (auto& [id, c] : g_combos)
		set_code(c, nullptr);
	g_combos.clear();
	if (SQL_ERROR == Sql_QueryStr(mmysql_handle, "SELECT `account_id`, `nameid`, `copies` FROM `midgard_album`")) {
		Sql_ShowDebug(mmysql_handle);
		return false;
	}
	char* d[6] = {};
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		for (size_t i = 0; i < 3; ++i)
			Sql_GetData(mmysql_handle, i, &d[i], nullptr);
		g_accounts[std::strtoul(d[0], nullptr, 10)].copies[std::strtoul(d[1], nullptr, 10)] = std::atoi(d[2]);
	}
	Sql_FreeResult(mmysql_handle);
	if (SQL_ERROR == Sql_QueryStr(mmysql_handle, "SELECT `account_id`, `combo_id` FROM `midgard_album_combo` WHERE `active` = 1")) {
		Sql_ShowDebug(mmysql_handle);
		return false;
	}
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		for (size_t i = 0; i < 2; ++i)
			Sql_GetData(mmysql_handle, i, &d[i], nullptr);
		g_accounts[std::strtoul(d[0], nullptr, 10)].active.insert(std::atoi(d[1]));
	}
	Sql_FreeResult(mmysql_handle);
	if (SQL_ERROR == Sql_QueryStr(mmysql_handle, "SELECT `combo_id`, `name`, `need`, `cards`, `bonus`, `script` FROM `midgard_album_combo_def`")) {
		Sql_ShowDebug(mmysql_handle);
		return false;
	}
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		for (size_t i = 0; i < 6; ++i)
			Sql_GetData(mmysql_handle, i, &d[i], nullptr);
		s_combo& c = g_combos[std::atoi(d[0])];
		c.name = d[1] ? d[1] : "";
		c.need = std::max(1, std::atoi(d[2]));
		c.cards = d[3] ? d[3] : "";
		c.bonus = d[4] ? d[4] : "";
		c.script = d[5] ? d[5] : "";
		bool ok = true;
		c.code = compile(c.script, ok);
		if (!ok)
			ShowWarning("Midgard: script do combo %d do Álbum tem erro; o combo vale sem ele.\n", std::atoi(d[0]));
	}
	Sql_FreeResult(mmysql_handle);
	return true;
}

int32 g_phase = -1;  ///< 1 dia, 0 noite, -1 ainda não olhou
/// Virou dia ou noite: refaz os bônus de quem está no jogo.
TIMER_FUNC(album_dia_timer) {
	const int32 now = album_dia(time(nullptr)) ? 1 : 0;
	if (g_phase >= 0 && now != g_phase && active())
		refresh_all();
	g_phase = now;
	return 0;
}
/// Efeitos que não são bonus do rAthena (#1490).
void give_fx(map_session_data& sd, const char* fx, int32 v) {
	const std::string name = fx;
	if (v <= 0 || note_bonus(MODULE, name, v))
		return;
	trace_source(sd, TRACE_MIDGARD, -1, 0, MODULE);
	if (name == "peso")
		pc_bonus(&sd, SP_ADDMAXWEIGHT, v * 10);   // em décimos
	else if (name == "area")
		pc_bonus(&sd, SP_SPLASH_RANGE, v);
	else if (name == "meteoro")
		pc_bonus3(&sd, SP_AUTOSPELL, WZ_METEOR, 5, v);
	else if (name == "etel")
		pc_bonus2(&sd, SP_ADD_MONSTER_DROP_ITEM, ETEL_DUST, v);
	else if (name == "dia_atk") {
		if (album_dia(time(nullptr))) {
			pc_bonus(&sd, SP_ATK_RATE, v);
			pc_bonus(&sd, SP_MATK_RATE, v);
		}
	} else if (name == "noite_hp" || name == "noite_chefe") {
		if (!album_dia(time(nullptr)))
			name == "noite_hp" ? pc_bonus(&sd, SP_MAXHPRATE, v) : pc_bonus2(&sd, SP_SUBCLASS, CLASS_BOSS, v);
	} else if (name == "fatal")
		efeito_soma(sd, "fatal", v * 60, FATAL_HP);
	else
		efeito_soma(sd, name, v, 0);
}

}  // namespace

bool album_dia(int64 unix_time) {
	// O servidor roda em UTC: o fuso do jogador vem da configuração.
	const int64 hour = ((unix_time / 3600 + config_int(MODULE, "fuso", -3)) % 24 + 24) % 24;
	return hour >= config_int(MODULE, "dia_ini", 6) && hour < config_int(MODULE, "dia_fim", 18);
}

void album_init() {
	static bool timer = false;
	if (!timer) {
		timer = true;
		add_timer_func_list(album_dia_timer, "album_dia_timer");
		add_timer_interval(gettick() + 30000, album_dia_timer, 0, 0, 30000);
	}
	g_catalog.clear();
	g_built = false;
	g_on = false;
	g_config_seen = UINT32_MAX;
	if (!load())
		ShowError("Midgard: não consegui ler as tabelas do Álbum.\n");
}

void album_chefes_changed() {
	if (!g_built)
		return;
	retier();
	refresh_all();
}

void album_drops_changed() {
	if (g_built)
		resource();
}

void album_created_changed() {
	if (!g_built)
		return;
	resource();
	retier();
	refresh_all();
}

void album_final() {
	g_accounts.clear();
	for (auto& [id, c] : g_combos)
		set_code(c, nullptr);
	g_combos.clear();
	g_catalog.clear();
	g_built = false;
}

int32 album_tier(t_itemid id) {
	if (!active())
		return 0;
	const auto c = g_catalog.find(id);
	return c == g_catalog.end() ? 0 : c->second.tier;
}

std::string album_combo_need(map_session_data* sd, t_itemid id) {
	if (sd == nullptr || !active())
		return "";
	const s_account& a = g_accounts[conta_de(*sd)];
	const auto c = g_catalog.find(id);
	if (c == g_catalog.end())
		return "";
	const int32 have = a.copies.count(id) ? a.copies.at(id) : 0;
	std::string out;
	for (const auto& [cid, k] : g_combos) {
		const std::string token = "," + k.cards + ",";
		if (token.find("," + std::to_string(id) + ",") == std::string::npos)
			continue;
		const int32 want = c->second.tier == 3 ? 1 : std::min(need()[c->second.tier], k.need);
		if (have < want)
			out += (out.empty() ? "" : ", ") + escape(k.name);
	}
	return out;
}

int32 album_need(int32 tier) {
	return need()[std::clamp(tier, 1, 3)];
}

bool album_copies(map_session_data* sd, std::map<t_itemid, int32>& out) {
	if (sd == nullptr || !active())
		return false;
	const auto found = g_accounts.find(conta_de(*sd));
	if (found != g_accounts.end())
		for (const auto& [id, n] : found->second.copies)
			out[id] = n;
	return true;
}

int32 album_source(t_itemid id) {
	if (!active())
		return -1;
	const auto c = g_catalog.find(id);
	return c == g_catalog.end() ? -1 : c->second.source;
}

void album_bonus(map_session_data& sd) {
	if (!active() || population_engine_is_population_pc(sd.id))
		return;
	const auto found = g_accounts.find(conta_de(sd));
	if (found == g_accounts.end())
		return;
	s_account& a = found->second;
	if (a.dirty)
		recount(a);
	for (const auto& [k, v] : a.total) {
		const s_kind& kind = KINDS[k];
		if (kind.fx != nullptr)
			give_fx(sd, kind.fx, v);
		else if (kind.type == KIND_SPEED) {
			if (v > 0 && !note_bonus(MODULE, "speed", v)) {
				trace_source(sd, TRACE_MIDGARD, -1, 0, MODULE);
				efeito_soma(sd, "andar", v, 0);
			}
		} else if (kind.type == SP_HP_GAIN_VALUE || kind.type == SP_SP_GAIN_VALUE) {
			// O jogo separa o abate de perto, de longe e com magia: aqui vale para os três.
			const bool hp = kind.type == SP_HP_GAIN_VALUE;
			if (!note_bonus(MODULE, hp ? "hpkill" : "spkill", v))
				for (const int32 type : { kind.type, static_cast<int32>(hp ? SP_LONG_HP_GAIN_VALUE : SP_LONG_SP_GAIN_VALUE), static_cast<int32>(hp ? SP_MAGIC_HP_GAIN_VALUE : SP_MAGIC_SP_GAIN_VALUE) })
					give_bonus(sd, MODULE, type, v);
		} else if (kind.sub < 0)
			give_bonus(sd, MODULE, kind.type, v);
		else
			give_bonus2(sd, MODULE, kind.type, kind.sub, v);
	}
	for (const int32 id : a.scripts) {
		const auto c = g_combos.find(id);
		if (c == g_combos.end() || c->second.code == nullptr)
			continue;
		if (note_bonus(MODULE, "combo " + c->second.name, 1))  // Compêndio: só anota
			continue;
		trace_source(sd, TRACE_ALBUM, -1, 0, c->second.name.c_str());
		run_script(c->second.code, 0, sd.id, 0);
	}
}

int32 album_ui(const int32 fd, map_session_data* sd, const char* message) {
	if (sd == nullptr || message == nullptr)
		return -1;
	std::istringstream in(message);
	std::string req, verb, out;
	in >> req >> verb;
	if (in.fail() || req.size() > 15 || req.find_first_not_of("0123456789") != std::string::npos)
		return -1;
	if (!active())
		out = "err|O Álbum está desligado. Ligue com @midgard enable album.";
	else if (!sd->vars_ok || population_engine_is_population_pc(sd->id))
		out = "err|Personagem ainda carregando.";
	else if (verb == "cat")
		out = catalog();
	else if (verb == "here")
		out = cards_here(sd);
	else if (verb == "cfg") {
		std::string what;
		out = (in >> what) ? config_set(sd, what, in) : config_json(sd);
	}
	else if (verb == "list")
		out = list(sd);
	else if (verb == "get")
		out = sources(sd, in);
	else if (verb == "dep")
		out = deposit_one(sd, in);
	else if (verb == "depm")
		out = deposit_many(sd, in);
	else if (verb == "wd")
		out = withdraw(sd, in);
	else if (verb == "combo")
		out = combo(sd, in);
	else if (verb == "migrate" || verb == "migrate_check")
		out = pc_get_group_level(sd) < GM_LEVEL ? "err|Só GM." : migrate(verb == "migrate");
	else
		out = verb == "combos" ? combos() : "err|Pedido desconhecido.";
	ui_reply(fd, req.c_str(), out);
	return 0;
}

// ------------------------------------------------------------------ celebração de carta (épico 29, #413)

namespace {
int32 g_kill_pending = 0;  ///< > 0 dentro do mob_dead, antes do bestiary_kill
}

album_kill_pending::album_kill_pending() { ++g_kill_pending; }
album_kill_pending::~album_kill_pending() { --g_kill_pending; }

const char* album_card_source(uint32 log_type, const char* scope, const char* npc, bool item_script, bool group_loot) {
	switch (log_type) {
		case LOG_TYPE_PICKDROP_PLAYER:
			if (scope == nullptr)
				return nullptr;
			if (std::strcmp(scope, "mob_drop") == 0)
				return "drop";
			if (std::strcmp(scope, "mvp") == 0)
				return "mvp";
			if (std::strcmp(scope, "steal") == 0)
				return "steal";
			if (std::strcmp(scope, "dungeon") == 0)   // baú das dungeons próprias (#1522)
				return "dungeon";
			return nullptr;  // "ground" (largada e pega de volta), "caixa", "album" e o resto
		case LOG_TYPE_SCRIPT:
			if (item_script)
				return "box";
			if (npc == nullptr)
				return nullptr;
			if (std::strcmp(npc, "BountyUIController") == 0)
				return "bounty";
			if (std::strcmp(npc, "cacadas_ctrl") == 0)
				return "frag";
			if (std::strcmp(npc, "CompanionLife") == 0 && group_loot)
				return "group";
			return nullptr;  // Card Remover, Lixeira, @juntarpilhas e qualquer NPC que recrie a carta
		case LOG_TYPE_VENDING:
			return "market";
		default:
			return nullptr;  // Kafra, Caixa de Itens, troca, correio, GM, Oficina de Cartas (OTHER)...
	}
}

std::string album_card_event(map_session_data* sd, int32 idx, int32 amount, uint32 log_type) {
	if (sd == nullptr || idx < 0 || idx >= MAX_INVENTORY || amount <= 0 || !active() || population_engine_is_population_pc(sd->id))
		return "";
	const item& it = sd->inventory.u.items_inventory[idx];
	const auto c = g_catalog.find(it.nameid);
	if (c == g_catalog.end())
		return "";
	const char* npc = nullptr;
	bool item_script = false, group_loot = false;
	if (log_type == LOG_TYPE_SCRIPT && sd->st != nullptr) {
		item_script = fake_nd != nullptr && sd->st->oid == fake_nd->id;
		if (const npc_data* nd = item_script ? nullptr : map_id2nd(sd->st->oid); nd != nullptr)
			npc = nd->exname;
		group_loot = pc_readreg(sd, reference_uid(add_str("@mg_loot"), 0)) != 0;
	}
	const char* src = album_card_source(log_type, current_origin_scope(), npc, item_script, group_loot);
	if (src == nullptr)
		return "";
	const std::string from = src;
	int32 ref = 0, base = 0, mine = 0;
	int64 kills = 0;
	if (from == "drop" || from == "mvp" || from == "steal")
		ref = current_origin_ref();
	else if (from == "box")
		ref = static_cast<int32>(sd->itemid);
	if ((from == "drop" || from == "mvp") && ref > 0) {
		if (const std::shared_ptr<s_mob_db> mob = mob_db.find(ref); mob != nullptr) {
			for (const std::shared_ptr<s_mob_drop>& d : from == "mvp" ? mob->mvpitem : mob->dropitem)
				if (d != nullptr && d->nameid == it.nameid) {
					base = d->rate;
					break;
				}
			mine = from == "mvp" ? base : drop_with_bonus(sd, mob, base);  // prêmio de MVP não leva bônus (#167)
			kills = bestiary_rank(conta_de(*sd), ref).kills + (g_kill_pending > 0 ? 1 : 0);
		}
	}
	const s_account& a = g_accounts[conta_de(*sd)];
	const int32 have = a.copies.count(it.nameid) ? a.copies.at(it.nameid) : 0;
	const int32 tier = c->second.tier;
	const bool fresh = have == 0 && it.amount == amount;  // nada no Álbum nem outra cópia na mochila
	return "@@event carta " + std::to_string(it.nameid) + " " + std::to_string(tier) + " " + from + " " + std::to_string(ref) + " " + std::to_string(base)
		+ " " + std::to_string(mine) + " " + std::to_string(kills) + " " + std::to_string(have) + " " + std::to_string(need()[std::clamp(tier, 1, 3)])
		+ (fresh ? " 1 " : " 0 ") + std::to_string(amount);
}

void album_card_gained(map_session_data* sd, int32 idx, int32 amount, uint32 log_type) {
	const std::string line = album_card_event(sd, idx, amount, log_type);
	if (!line.empty() && sd->fd > 0)
		clif_displaymessage(sd->fd, line.c_str());
}

}  // namespace midgard
