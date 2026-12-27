// Drops editados no jogo (#942). Regras, formatos e tabelas: mobedit.hpp.
#include "mobedit.hpp"
#include "efeitos.hpp"

#include <algorithm>
#include <array>
#include <cstdlib>
#include <cstring>
#include <map>
#include <optional>
#include <set>
#include <sstream>
#include <tuple>

#include <common/mapindex.hpp>
#include <common/random.hpp>
#include <common/showmsg.hpp>
#include <common/sql.hpp>
#include <common/utilities.hpp>

#include "../battle.hpp"
#include "../clif.hpp"
#include "../itemdb.hpp"
#include "../map.hpp"
#include "../mob.hpp"
#include "../npc.hpp"
#include "../pc.hpp"
#include "../population_engine.hpp"
#include "../script.hpp"
#include "affix_rule.hpp"
#include "album.hpp"
#include "arsenal.hpp"
#include "atlas.hpp"
#include "bestiary.hpp"
#include "chefes.hpp"
#include "itemedit.hpp"
#include "mercado.hpp"
#include "midgard.hpp"
#include "mobluta.hpp"
#include "mobnovo.hpp"
#include "observatory.hpp"

namespace midgard {
namespace {

constexpr uint32 RATE_MAX = 10000;   // 100%, na escala do mob_db (0,01%)
constexpr size_t LIST_MAX = 500;     // edições de um item (ou monstro)
constexpr int32 OPS_MAX = 50;        // operações mostradas no histórico
constexpr uint32 DRAWS_MAX = 10;      // sorteios de prêmio por morte

using t_key = std::tuple<uint32, bool, uint32>;   // monstro, prêmio de MVP, item
struct s_edit {
	uint32 rate = 0;   // 0 = tirado
	bool steal = false;
	bool operator==(const s_edit& o) const { return rate == o.rate && (rate == 0 || steal == o.steal); }
};
using t_edit = std::optional<s_edit>;   // vazio = sem edição (o do jogo)
struct s_change { t_key key; t_edit before, after; };
using t_drops = std::vector<std::shared_ptr<s_mob_drop>>;

std::map<t_key, s_edit> g_edits;
uint32 g_as_mvp = 0;   // monstro que vira MVP no mesmo salvamento: já pode ter prêmio
/// Linhas do jogo de cada drop tocado, com o lugar na lista; só enquanto a memória está trocada.
std::map<t_key, std::vector<std::pair<size_t, std::shared_ptr<s_mob_drop>>>> g_orig;

bool run(const std::string& sql) {
	if (SQL_ERROR != Sql_QueryStr(mmysql_handle, sql.c_str()))
		return true;
	Sql_ShowDebug(mmysql_handle);
	return false;
}
std::vector<std::vector<std::string>> rows(const std::string& sql, int32 cols) {
	std::vector<std::vector<std::string>> out;
	if (!run(sql))
		return out;
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		std::vector<std::string> r(cols);
		for (int32 i = 0; i < cols; ++i) {
			char* d = nullptr;
			Sql_GetData(mmysql_handle, i, &d, nullptr);
			r[i] = d != nullptr ? d : "";
		}
		out.push_back(std::move(r));
	}
	Sql_FreeResult(mmysql_handle);
	return out;
}
uint32 num(const std::string& s) { return static_cast<uint32>(std::strtoul(s.c_str(), nullptr, 10)); }
t_drops& list_of(s_mob_db& mob, bool mvp) { return mvp ? mob.mvpitem : mob.dropitem; }
uint32 side_of(e_drop_side side, const t_key& k) { return side == DROPS_OF_ITEM ? std::get<2>(k) : std::get<0>(k); }
uint32 other_of(e_drop_side side, const t_key& k) { return side == DROPS_OF_ITEM ? std::get<0>(k) : std::get<2>(k); }
std::string where_side(e_drop_side side, uint32 key) { return (side == DROPS_OF_ITEM ? "`item_id` = " : "`mob_id` = ") + std::to_string(key); }

// ---------------------------------------------------------------- aplicar ao vivo

/// Devolve à lista do monstro as linhas do jogo daquele item.
void put_back(t_drops& list, const t_key& k) {
	const auto o = g_orig.find(k);
	if (o == g_orig.end())
		return;
	const uint32 item = std::get<2>(k);
	list.erase(std::remove_if(list.begin(), list.end(), [item](const auto& d) { return d != nullptr && d->nameid == item; }), list.end());
	for (const auto& [at, d] : o->second)
		list.insert(list.begin() + std::min(at, list.size()), d);
	g_orig.erase(o);
}
/// Põe na memória o estado daquele drop (editado, tirado, criado ou o do jogo).
void apply(const t_key& k) {
	const uint32 item = std::get<2>(k);
	const std::shared_ptr<s_mob_db> mob = mob_db.find(std::get<0>(k));
	if (mob == nullptr || item == 0)   // item 0 = número de sorteios do prêmio, lido na hora do abate
		return;
	t_drops& list = list_of(*mob, std::get<1>(k));
	put_back(list, k);
	const auto e = g_edits.find(k);
	const bool off = itemedit_off(item) || item_db.find(item) == nullptr;
	if (e == g_edits.end() && !off)
		return;
	auto& keep = g_orig[k];
	for (size_t i = 0; i < list.size(); ++i)
		if (list[i] != nullptr && list[i]->nameid == item)
			keep.emplace_back(i, list[i]);
	const bool gone = off || e->second.rate == 0;
	if (gone) {
		list.erase(std::remove_if(list.begin(), list.end(), [item](const auto& d) { return d != nullptr && d->nameid == item; }), list.end());
		return;
	}
	// linha nova em vez de mexer na do jogo: a original volta intacta (e guarda o grupo de atributos aleatórios)
	auto made = [&](const s_mob_drop* from) {
		auto d = from != nullptr ? std::make_shared<s_mob_drop>(*from) : std::make_shared<s_mob_drop>();
		d->nameid = item;
		d->rate = e->second.rate;
		d->steal_protected = e->second.steal;
		if (from == nullptr)
			d->randomopt_group = 0;
		return d;
	};
	if (keep.empty()) {
		list.push_back(made(nullptr));
		return;
	}
	list[keep.front().first] = made(keep.front().second.get());
	for (size_t i = keep.size(); i-- > 1;)   // o jogo repete o item na lista: um sorteio só
		list.erase(list.begin() + keep[i].first);
}
/// Dados que o item guarda dos monstros (@whodrops, @iteminfo, log de item raro), como o mob_drop_ratio_adjust monta no boot.
void relink(uint32 item) {
	const std::shared_ptr<item_data> d = item_db.find(item);
	if (d == nullptr)
		return;
	std::memset(d->mob, 0, sizeof(d->mob));
	int32 best = 0;
	for (const auto& [id, mob] : mob_db) {
		if (mob == nullptr || mob_is_clone(id))
			continue;
		for (const auto& e : mob->mvpitem)
			if (e != nullptr && e->nameid == item)
				best = std::max<int32>(best, e->rate / 10 + 1);
		if (rathena::util::vector_exists(mob->race2, RC2_TREASURE))
			continue;
		for (const auto& e : mob->dropitem) {
			if (e == nullptr || e->nameid != item || e->rate == 0)
				continue;
			best = std::max<int32>(best, e->rate);
			int32 k = 0;
			while (k < MAX_SEARCH && d->mob[k].chance > static_cast<int32>(e->rate))
				++k;
			if (k == MAX_SEARCH)
				continue;
			if (d->mob[k].id != static_cast<int32>(id))
				std::memmove(&d->mob[k + 1], &d->mob[k], (MAX_SEARCH - k - 1) * sizeof(d->mob[0]));
			d->mob[k].chance = e->rate;
			d->mob[k].id = id;
		}
	}
	if (d->maxchance != -1)   // -1 = vendido por NPC (a Reciclagem usa)
		d->maxchance = best;
}
/// Quem monta alguma coisa a partir dos drops refaz a parte dele.
void changed(const std::set<uint32>& items) {
	if (items.empty())
		return;
	for (const uint32 item : items)
		relink(item);
	atlas_drops_changed();
	album_drops_changed();
	arsenal_drops_changed();
}
void apply_all() {
	std::set<uint32> items;
	for (const auto& [k, e] : g_edits) {
		apply(k);
		if (std::get<2>(k) != 0)
			items.insert(std::get<2>(k));
	}
	changed(items);
}

// ---------------------------------------------------------------- afixos (um sorteio só)

constexpr const char* AFFIX_NPC = "AffixForge_Drops";   // mod affix-forge, npc/affix_drops.txt
constexpr int32 TIER_SPAN = 400;                        // .ti[(tier - 1) * 400 + n]

/// Variáveis do NPC do affix-forge (.p_id[], .mult...): a lista de afixos e as configurações são as dele.
class c_affix_npc {
	DBMap* m_vars = nullptr;
public:
	c_affix_npc() {
		const npc_data* nd = npc_name2id(AFFIX_NPC);
		if (nd != nullptr && nd->subtype == NPCTYPE_SCRIPT && nd->u.scr.script != nullptr)
			m_vars = nd->u.scr.script->local.vars;
	}
	int32 get(const char* name, int32 at = 0) const {
		return m_vars == nullptr ? 0 : static_cast<int32>(i64db_i64get(m_vars, reference_uid(add_str(name), at)));
	}
	/// Chance do 2º sorteio, em % da do drop; 0 = desligado (ou a lista ainda não foi montada).
	int32 mult() const { return get(".n") > 0 && get(".cwsum") > 0 && get(".wsum") > 0 ? std::max(0, get(".mult")) : 0; }
};
drop_once* g_once = nullptr;   // o abate que está soltando os drops
/// Equipamento: um sorteio só por abate, fora do NPC do mod. Costume e shadow entram aqui, mas não ganham afixo (affix_rule.hpp).
bool takes_affixes(const item_data& d) { return d.type == IT_ARMOR || d.type == IT_WEAPON || d.type == IT_SHADOWGEAR; }
int32 between(int32 lo, int32 hi) { return hi > lo ? lo + rnd() % (hi - lo + 1) : lo; }
/// F_AffixBreakproofOption do mod: qual "não quebra" serve na peça.
int32 breakproof_of(const item_data& d) {
	if (d.type == IT_WEAPON)
		return 185;
	if (d.type != IT_ARMOR)
		return 0;
	return d.equip & EQP_HEAD_TOP ? 502 : d.equip & EQP_ARMOR ? 186 : d.equip & EQP_HAND_L ? 501 : d.equip & EQP_GARMENT ? 503 : d.equip & EQP_SHOES ? 504 : 0;
}
/// O sorteio do OnNPCKillEvent do mod: quantos afixos, o tier de cada um, o afixo e o valor. Devolve quantos pôs.
int32 roll_affixes(const c_affix_npc& npc, const item_data& d, int32 lv, item& it) {
	const bool scale = npc.get(".scaling") != 0;
	const int32 flat = scale ? 100 + lv * 2 : 100, pct = scale ? 100 + lv : 100;
	int32 want = 1;
	for (int32 r = between(1, npc.get(".cwsum")), i = 1; i <= 4; ++i)
		if ((r -= npc.get(".cw", i)) <= 0) {
			want = i;
			break;
		}
	const int32 w1 = npc.get(".w1"), w2 = npc.get(".w2"), w3 = npc.get(".w3"), wsum = npc.get(".wsum"), proof = breakproof_of(d);
	std::vector<std::pair<int32, int32>> got;   // afixo, grupo
	for (int32 n = 0; n < want; ++n)
		for (int32 tries = 0; tries < 80; ++tries) {
			const int32 r = between(1, wsum), tier = r <= w1 ? 1 : r <= w1 + w2 ? 2 : r <= w1 + w2 + w3 ? 3 : 4, many = npc.get(".tc", tier);
			if (many < 1)
				continue;
			const int32 c = npc.get(".ti", (tier - 1) * TIER_SPAN + rnd() % many), id = npc.get(".p_id", c), type = npc.get(".p_type", c), grp = npc.get(".p_grp", c);
			if (type != 0 && type != d.type)
				continue;
			if ((id == 185 || id == 186 || (id >= 501 && id <= 504)) && id != proof)
				continue;
			if (std::any_of(got.begin(), got.end(), [&](const auto& g) { return g.first == id || (grp != 0 && g.second == grp && (grp < 10 || npc.get(".uniq") != 0)); }))
				continue;
			int64 v = 1;
			if (npc.get(".p_max", c) > 0) {
				const int32 kind = npc.get(".p_kind", c), cap = npc.get(".p_cap", c);
				v = between(npc.get(".p_min", c), npc.get(".p_max", c));
				v = (kind == 0 ? v * flat / 100 : kind == 1 ? v * pct / 100 : v) * npc.get(".vm") / 100;
				if (cap > 0)
					v = std::min<int64>(v, cap);
				v = std::clamp<int64>(v, 1, INT16_MAX);
			}
			it.option[got.size()].id = static_cast<int16>(id);
			it.option[got.size()].value = static_cast<int16>(v);
			got.emplace_back(id, grp);
			break;
		}
	return static_cast<int32>(got.size());
}

// ---------------------------------------------------------------- ler e conferir

/// Linhas do jogo daquele drop: { maior chance, protegido, quantas }.
struct s_native { uint32 rate = 0; bool steal = false; int32 n = 0; bool same = true; uint32 sum = 0; };
void add_native(s_native& n, const s_mob_drop& d) {
	n.same = n.same && (n.n == 0 || (d.rate == n.rate && d.steal_protected == n.steal));
	n.rate = std::max(n.rate, d.rate);
	n.steal = n.steal || d.steal_protected;
	++n.n;
	n.sum += d.rate;
}
s_native native_of(const t_key& k) {
	s_native out;
	if (std::get<2>(k) == 0) {   // sorteios do prêmio: o padrão é um
		out.rate = 1;
		out.n = 1;
		return out;
	}
	if (const auto o = g_orig.find(k); o != g_orig.end()) {
		for (const auto& [at, d] : o->second)
			add_native(out, *d);
		return out;
	}
	if (const std::shared_ptr<s_mob_db> mob = mob_db.find(std::get<0>(k)); mob != nullptr)
		for (const auto& d : list_of(*mob, std::get<1>(k)))
			if (d != nullptr && d->nameid == std::get<2>(k))
				add_native(out, *d);
	return out;
}
/// Edição igual ao que o jogo já faz não é edição.
t_edit normal(const t_key& k, const s_edit& e) {
	const s_native n = native_of(k);
	if (n.n == 0)
		return e.rate == 0 ? t_edit() : t_edit(e);
	return n.same && e == s_edit{ n.rate, n.steal } ? t_edit() : t_edit(e);
}

std::string parse(e_drop_side side, uint32 key, const std::string& text, std::map<t_key, s_edit>& out) {
	out.clear();
	size_t p = 0;
	while (p < text.size()) {
		size_t end = text.find('_', p);
		if (end == std::string::npos)
			end = text.size();
		const std::string tok = text.substr(p, end - p);
		p = end + 1;
		std::vector<std::string> part;
		std::stringstream in(tok);
		for (std::string s; std::getline(in, s, '.');)
			part.push_back(s);
		auto digits = [](const std::string& s) { return !s.empty() && s.size() <= 8 && s.find_first_not_of("0123456789") == std::string::npos; };
		if (part.size() != 4 || !digits(part[0]) || (part[1] != "n" && part[1] != "m") || !digits(part[2]) || (part[3] != "0" && part[3] != "1"))
			return "Lista de drops inválida.";
		const uint32 other = num(part[0]), mob_id = side == DROPS_OF_ITEM ? other : key, item = side == DROPS_OF_ITEM ? key : other;
		const bool mvp = part[1] == "m";
		const s_edit e{ num(part[2]), part[3] == "1" };
		if (item == 0) {
			const std::shared_ptr<s_mob_db> own = side == DROPS_OF_MOB && mvp && !e.steal ? mob_db.find(mob_id) : nullptr;
			if (own == nullptr || (own->get_bosstype() != BOSSTYPE_MVP && g_as_mvp != mob_id))
				return "Sorteios de prêmio só existem em MVP.";
			if (e.rate < 1 || e.rate > DRAWS_MAX)
				return "O MVP faz de 1 a " + std::to_string(DRAWS_MAX) + " sorteios.";
			out[{ mob_id, mvp, 0 }] = e;
			continue;
		}
		if (e.rate > RATE_MAX)
			return "A chance vai de 0,01% a 100%.";
		const t_key k{ mob_id, mvp, item };
		if (g_edits.count(k) == 0 || !(g_edits.at(k) == e)) {   // o que já estava gravado passa como está (o monstro ou o item pode ter sumido)
			const std::shared_ptr<s_mob_db> mob = mob_db.find(mob_id);
			if (mob == nullptr || mob_is_clone(mob_id))
				return "O monstro " + std::to_string(mob_id) + " não existe no servidor.";
			if (item_db.find(item) == nullptr)
				return "O item " + std::to_string(item) + " não existe no servidor.";
			if (mvp && e.rate > 0 && mob->get_bosstype() != BOSSTYPE_MVP && g_as_mvp != mob_id)
				return "Prêmio de MVP só existe em MVP: " + std::string(mob->jname.c_str()) + " não é um.";
		}
		out[k] = e;
	}
	return out.size() > LIST_MAX ? "Drops demais de uma vez (máximo " + std::to_string(LIST_MAX) + ")." : "";
}

// ---------------------------------------------------------------- gravar

std::string sql_edit(const t_edit& e) { return e ? std::to_string(e->rate) + "," + (e->steal ? "1" : "0") : "NULL,NULL"; }
/// Grava e aplica as mudanças. op 0 = sem histórico (o desfazer cuida do dele, em `extra`).
bool commit(const std::vector<s_change>& list, uint32 op, const std::string& por, const std::string& extra = "") {
	if (list.empty())
		return true;
	std::string hist, put, del;
	for (const s_change& c : list) {
		const auto& [mob, mvp, item] = c.key;
		const std::string id = std::to_string(mob) + "," + std::to_string(item) + "," + (mvp ? "1" : "0");
		hist += (hist.empty() ? "(" : ",(") + std::to_string(op) + "," + id + "," + sql_edit(c.before) + "," + sql_edit(c.after) + ",'" + por + "',UTC_TIMESTAMP())";
		if (c.after)
			put += (put.empty() ? "(" : ",(") + id + "," + sql_edit(c.after) + ")";
		else
			del += (del.empty() ? "(" : ",(") + id + ")";
	}
	bool ok = run("START TRANSACTION");
	if (ok && op)
		ok = run("INSERT INTO `midgard_mobedit_hist` (`op`, `mob_id`, `item_id`, `mvp`, `r0`, `s0`, `r1`, `s1`, `por`, `at`) VALUES " + hist);
	if (ok && !put.empty())
		ok = run("REPLACE INTO `midgard_mobedit_drop` (`mob_id`, `item_id`, `mvp`, `rate`, `steal`) VALUES " + put);
	if (ok && !del.empty())
		ok = run("DELETE FROM `midgard_mobedit_drop` WHERE (`mob_id`, `item_id`, `mvp`) IN (" + del + ")");
	if (ok && !extra.empty())
		ok = run(extra);
	if (!run(ok ? "COMMIT" : "ROLLBACK") || !ok)
		return false;
	std::set<uint32> items;
	for (const s_change& c : list) {
		if (c.after)
			g_edits[c.key] = *c.after;
		else
			g_edits.erase(c.key);
		apply(c.key);
		if (std::get<2>(c.key) != 0)
			items.insert(std::get<2>(c.key));
	}
	changed(items);
	return true;
}
t_edit current(const t_key& k) {
	const auto e = g_edits.find(k);
	return e != g_edits.end() ? t_edit(e->second) : t_edit();
}
bool differs(const t_edit& a, const t_edit& b) { return a.has_value() != b.has_value() || (a && !(*a == *b)); }

/// O "antes" de cada linha do histórico: a mais antiga de cada drop entre as linhas pedidas.
std::map<t_key, t_edit> before_of(const std::string& where) {
	std::map<t_key, t_edit> out;
	for (const auto& r : rows("SELECT `mob_id`, `mvp`, `item_id`, IFNULL(`r0`, ''), IFNULL(`s0`, 0) FROM `midgard_mobedit_hist` WHERE " + where + " ORDER BY `hid`", 5))
		out.emplace(t_key{ num(r[0]), r[1] == "1", num(r[2]) }, r[3].empty() ? t_edit() : t_edit(s_edit{ num(r[3]), r[4] == "1" }));   // emplace: fica a 1ª
	return out;
}

// ---------------------------------------------------------------- atributos (#1047, DEC-42)

enum e_attr : size_t { A_LV, A_HP, A_DT, A_AT, A_MA, A_DF, A_MD, A_RS, A_MR, A_STR, A_AGI, A_VIT, A_INT, A_DEX, A_LUK, A_RA, A_EL, A_EV, A_SZ, A_SP, A_AD, A_RG, A_XB, A_XJ, A_XM, A_MO, A_COUNT };
struct s_field { const char* key; const char* name; int64 min, max; };
constexpr int64 EXP_MAX = 2000000000000;   // 2 trilhões: acima do que um nível pede
constexpr s_field FIELDS[A_COUNT] = {
	{ "lv", "O nível", 1, MAX_LEVEL }, { "hp", "O HP", 1, 2000000000 }, { "dt", "O dano que recebe", 1, 1000 }, { "at", "O ataque", 0, 2000000 }, { "ma", "O ataque mágico", 0, 45000 },
	{ "df", "A defesa", 0, 30000 }, { "md", "A defesa mágica", 0, 30000 }, { "rs", "A resistência", 0, 30000 }, { "mr", "A resistência mágica", 0, 30000 },
	{ "st", "Str", 0, 5000 }, { "ag", "Agi", 0, 5000 }, { "vi", "Vit", 0, 5000 }, { "in", "Int", 0, 5000 }, { "de", "Dex", 0, 5000 }, { "lu", "Luk", 0, 5000 },
	{ "ra", "A raça", RC_FORMLESS, RC_DRAGON }, { "el", "O elemento", ELE_NEUTRAL, ELE_UNDEAD }, { "ev", "O nível do elemento", 1, 4 }, { "sz", "O tamanho", SZ_SMALL, SZ_BIG },
	{ "sp", "A velocidade", 20, 1000 }, { "ad", "O tempo entre ataques", 100, 10000 }, { "rg", "O alcance", 1, 14 },
	{ "xb", "A EXP base", 0, EXP_MAX }, { "xj", "A EXP de classe", 0, EXP_MAX }, { "xm", "A EXP de MVP", 0, EXP_MAX }, { "mo", "O comportamento", 0, 0x3fff } };
/// Ordem dos bits do campo `mo` e da lista "md" da ficha. CANMOVE entra ao contrário: ligado = não sai do lugar.
constexpr int32 MODE_BITS[] = { MD_AGGRESSIVE, MD_CANMOVE, MD_ASSIST, MD_LOOTER, MD_CASTSENSORIDLE, MD_DETECTOR, MD_IGNOREMELEE, MD_IGNORERANGED, MD_IGNOREMAGIC, MD_KNOCKBACKIMMUNE, MD_STATUSIMMUNE, MD_TELEPORTBLOCK, MD_CHANGECHASE, MD_ANGRY };
constexpr int64 ATK_FIELD = 54612;   // 120% disto ainda cabe no uint16 do rAthena; o resto entra no batk

using t_attrs = std::map<size_t, int64>;
struct s_base { uint16 lv; status_data status; t_exp exp, job, mexp; uint16 dt; };
std::map<uint32, t_attrs> g_attrs;
std::map<uint32, s_base> g_base;   // como o jogo trazia; só dos monstros já tocados

std::string attrs_text(const t_attrs& a) {
	std::string o;
	for (const auto& [k, v] : a)
		o += (o.empty() ? "" : "_") + std::string(FIELDS[k].key) + "." + std::to_string(v);
	return o;
}
/// O ataque do mob_db: o rAthena só guarda 80% e 120% dele, e só um número dá os dois.
int64 raw_atk(const status_data& s) {
	for (int64 r = static_cast<int64>(s.rhw.atk) * 100 / 80; r <= static_cast<int64>(s.rhw.atk) * 100 / 80 + 2; ++r)
		if (r * 80 / 100 == s.rhw.atk && r * 120 / 100 == s.rhw.atk2)
			return r;
	return static_cast<int64>(s.rhw.atk) * 100 / 80;
}
s_base base_now(const s_mob_db& mob) { return { mob.lv, mob.status, mob.base_exp, mob.job_exp, mob.mexp, mob.damagetaken }; }
s_base base_of(const s_mob_db& mob) {
	const auto b = g_base.find(mob.id);
	return b != g_base.end() ? b->second : base_now(mob);
}
int64 mode_bits(int32 mode) {
	int64 out = 0;
	for (size_t i = 0; i < ARRAYLENGTH(MODE_BITS); ++i)
		if (((mode & MODE_BITS[i]) != 0) != (MODE_BITS[i] == MD_CANMOVE))
			out |= int64{ 1 } << i;
	return out;
}
std::array<int64, A_COUNT> values_of(const s_base& b) {
	const status_data& s = b.status;
	return { b.lv, s.max_hp, b.dt, raw_atk(s), s.rhw.matk, s.def, s.mdef, s.res, s.mres, s.str, s.agi, s.vit, s.int_, s.dex, s.luk, s.race, s.def_ele, s.ele_lv, s.size, s.speed, s.adelay, s.rhw.range,
		static_cast<int64>(b.exp), static_cast<int64>(b.job), static_cast<int64>(b.mexp), mode_bits(s.mode) };
}
std::string attrs_parse(const s_mob_db& mob, const std::string& text, t_attrs& out) {
	out.clear();
	const auto native = values_of(base_of(mob));
	std::stringstream in(text);
	for (std::string tok; std::getline(in, tok, '_');) {
		const size_t dot = tok.find('.');
		const std::string key = tok.substr(0, dot), v = dot == std::string::npos ? "" : tok.substr(dot + 1);
		size_t k = 0;
		while (k < A_COUNT && key != FIELDS[k].key)
			++k;
		if (k == A_COUNT || v.empty() || v.size() > 13 || v.find_first_not_of("0123456789") != std::string::npos)
			return "Lista de atributos inválida.";
		const int64 n = std::strtoll(v.c_str(), nullptr, 10);
		if (n == native[k])   // igual ao do jogo não é edição (e pode estar fora da nossa faixa)
			continue;
		if (n < FIELDS[k].min || n > FIELDS[k].max)
			return std::string(FIELDS[k].name) + " vai de " + std::to_string(FIELDS[k].min) + " a " + std::to_string(FIELDS[k].max) + ".";
		out[k] = n;
	}
	return "";
}
/// Quem já está no mapa: recalcula mantendo a porcentagem de HP.
int32 refresh_live(mob_data* md, va_list ap) {
	const uint32 id = va_arg(ap, uint32);
	const int32 old_lv = va_arg(ap, int32), old_dt = va_arg(ap, int32);
	if (md == nullptr || md->db == nullptr || md->db->id != id)
		return 0;
	if (md->base_status != nullptr && md->master_id == 0)   // atributos próprios (Campo de Treino, Bossnia): o cadastro não manda nele
		return 0;
	const uint32 hp = md->status.hp, max = std::max<uint32>(1, md->status.max_hp);
	if (md->level == old_lv)
		md->level = md->db->lv;
	if (md->damagetaken == old_dt)
		md->damagetaken = md->db->damagetaken;
	status_calc_mob(md, SCO_NONE);
	const status_data& base = *status_get_base_status(md);
	if (md->sc.empty()) {   // sem efeito ativo: é o cadastro inteiro (o status_calc_mob não refaz o ataque de monstro no renewal)
		const uint32 sp = std::min(md->status.sp, base.max_sp);
		std::memcpy(&md->status, &base, sizeof(status_data));
		md->status.sp = sp;
	} else {
		md->status.max_hp = base.max_hp;
		md->status.race = base.race;
		md->status.size = base.size;
		md->status.rhw = base.rhw;
	}
	md->status.hp = 0;
	if (hp > 0)
		md->status.hp = static_cast<uint32>(std::clamp<int64>(static_cast<int64>(static_cast<double>(hp) / max * base.max_hp), 1, base.max_hp));
	if (md->prev != nullptr && hp > 0) {
		clif_clearunit_area(*md, CLR_OUTSIGHT);
		clif_spawn(md);
	}
	return 0;
}
/// Os atributos do jogo com os editados por cima, já com a conta do MobDatabase::loadingFinished refeita.
s_base built(const s_base& b, const t_attrs& a) {
	s_base o = b;
	auto v = values_of(b);
	for (const auto& [k, n] : a)
		v[k] = n;
	status_data& s = o.status;
	o.lv = static_cast<uint16>(v[A_LV]);
	o.dt = static_cast<uint16>(v[A_DT]);
	o.exp = static_cast<t_exp>(v[A_XB]);
	o.job = static_cast<t_exp>(v[A_XJ]);
	o.mexp = static_cast<t_exp>(v[A_XM]);
	s.rhw.atk = static_cast<uint16>(std::min(v[A_AT], ATK_FIELD));
	s.rhw.matk = static_cast<uint16>(v[A_MA]);
	s.def = static_cast<defType>(v[A_DF]);
	s.mdef = static_cast<defType>(v[A_MD]);
	s.res = static_cast<int16>(v[A_RS]);
	s.mres = static_cast<int16>(v[A_MR]);
	s.str = static_cast<int16>(v[A_STR]);
	s.agi = static_cast<int16>(v[A_AGI]);
	s.vit = static_cast<int16>(v[A_VIT]);
	s.int_ = static_cast<int16>(v[A_INT]);
	s.dex = static_cast<int16>(v[A_DEX]);
	s.luk = static_cast<int16>(v[A_LUK]);
	s.race = static_cast<unsigned char>(v[A_RA]);
	s.def_ele = static_cast<unsigned char>(v[A_EL]);
	s.ele_lv = static_cast<unsigned char>(v[A_EV]);
	s.size = static_cast<unsigned char>(v[A_SZ]);
	s.speed = static_cast<uint16>(v[A_SP]);
	s.adelay = static_cast<uint16>(std::max<int64>(v[A_AD], s.amotion));
	s.rhw.range = static_cast<uint16>(v[A_RG]);
	for (size_t i = 0; i < ARRAYLENGTH(MODE_BITS); ++i) {
		const bool on = ((v[A_MO] >> i) & 1) != 0;
		s.mode = on != (MODE_BITS[i] == MD_CANMOVE) ? s.mode | MODE_BITS[i] : s.mode & ~MODE_BITS[i];
	}
	mob_data dummy;
	dummy.type = BL_MOB;
	dummy.level = o.lv;
	std::memcpy(&dummy.status, &s, sizeof(status_data));
	status_calc_misc(&dummy, &s, o.lv);
	s.batk += static_cast<int32>(std::max<int64>(0, v[A_AT] - ATK_FIELD));
	s.hp = s.max_hp = static_cast<uint32>(v[A_HP]);
	return o;
}
/// Põe na memória os atributos do monstro e refaz quem já está no mapa.
void apply_attrs(uint32 id, bool live) {
	const std::shared_ptr<s_mob_db> mob = mob_db.find(id);
	if (mob == nullptr)
		return;
	const auto e = g_attrs.find(id);
	if (g_base.count(id) == 0) {
		if (e == g_attrs.end() && luta_type(id) < 0)
			return;
		g_base.emplace(id, base_now(*mob));
	}
	const int32 old_lv = mob->lv, old_dt = mob->damagetaken;
	s_base o = e != g_attrs.end() ? built(g_base.at(id), e->second) : g_base.at(id);
	luta_set_type(o.status, luta_type(id));
	mob->lv = o.lv;
	mob->status = o.status;
	mob->base_exp = o.exp;
	mob->job_exp = o.job;
	mob->mexp = o.mexp;
	mob->damagetaken = o.dt;
	if (live)
		map_foreachmob(refresh_live, id, old_lv, old_dt);
}
bool commit_attrs(uint32 id, const t_attrs& after, uint32 op, const std::string& por, const std::string& extra = "") {
	const auto cur = g_attrs.find(id);
	const std::string x0 = cur != g_attrs.end() ? attrs_text(cur->second) : "", x1 = attrs_text(after), key = std::to_string(id);
	if (x0 == x1 && extra.empty())
		return true;
	bool ok = run("START TRANSACTION");
	if (ok && op != 0)
		ok = run("INSERT INTO `midgard_mobedit_attr_hist` (`op`, `mob_id`, `x0`, `x1`, `por`, `at`) VALUES (" + std::to_string(op) + "," + key + ",'" + x0 + "','" + x1 + "','" + por + "',UTC_TIMESTAMP())");
	if (ok)
		ok = run(x1.empty() ? "DELETE FROM `midgard_mobedit_attr` WHERE `mob_id` = " + key : "REPLACE INTO `midgard_mobedit_attr` (`mob_id`, `x`) VALUES (" + key + ",'" + x1 + "')");
	if (ok && !extra.empty())
		ok = run(extra);
	if (!run(ok ? "COMMIT" : "ROLLBACK") || !ok)
		return false;
	if (x0 == x1)
		return true;
	if (after.empty())
		g_attrs.erase(id);
	else
		g_attrs[id] = after;
	apply_attrs(id, true);
	return true;
}
uint32 attr_last_op(uint32 id) {
	const auto r = rows("SELECT IFNULL(MAX(`op`), 0) FROM `midgard_mobedit_attr_hist` WHERE `mob_id` = " + std::to_string(id), 1);
	return r.empty() ? 0 : num(r[0][0]);
}
/// Salvamentos do monstro, de drops e de atributos (os dois juntos contam um).
int32 all_ops(uint32 id) {
	const std::string w = " WHERE `mob_id` = " + std::to_string(id);
	const auto r = rows("SELECT COUNT(*) FROM (SELECT `op` FROM `midgard_mobedit_hist`" + w + " UNION SELECT `op` FROM `midgard_mobedit_attr_hist`" + w + " UNION SELECT `op` FROM `midgard_mobedit_extra_hist`" + w + " UNION SELECT `op` FROM `midgard_mobedit_luta_hist`" + w + ") t", 1);
	return r.empty() ? 0 : static_cast<int32>(num(r[0][0]));
}
/// Os atributos antes daquele salvamento: o `x0` da linha mais antiga a partir dele. false = nada mudou desde então.
bool attrs_before(uint32 id, uint32 op, std::string& out) {
	const auto r = rows("SELECT `x0` FROM `midgard_mobedit_attr_hist` WHERE `mob_id` = " + std::to_string(id) + " AND `op` >= " + std::to_string(op) + " ORDER BY `hid` LIMIT 1", 1);
	if (r.empty())
		return false;
	out = r[0][0];
	return true;
}
std::string attr_hist(uint32 id) {
	std::string o;
	for (const auto& r : rows("SELECT `op`, DATE_FORMAT(`at`, '%Y-%m-%d %H:%i'), `por`, `x0`, `x1` FROM `midgard_mobedit_attr_hist` WHERE `mob_id` = " + std::to_string(id) + " ORDER BY `hid` DESC LIMIT "
			+ std::to_string(OPS_MAX), 5))
		o += (o.empty() ? "[" : ",[") + r[0] + ",\"" + r[1] + "\",\"" + r[2] + "\",\"" + r[3] + "\",\"" + r[4] + "\"]";
	return "[" + o + "]";
}

std::string clean(const std::string& in) {
	std::string out;
	for (const char c : std::string(in.c_str()))   // sem os zeros de preenchimento
		out += static_cast<unsigned char>(c) < 0x20 || static_cast<unsigned char>(c) > 0x7e || c == '"' || c == '\\' ? '?' : c;
	return out;
}

}  // namespace

void mobedit_init() {
	g_edits.clear();
	g_orig.clear();
	g_attrs.clear();
	g_base.clear();
	if (!ready())
		return;
	mobnovo_load();   // monstros criados (#1048): entram no mob_db antes das edições deles
	mobnovo_apply();
	luta_load();
	luta_apply();
	for (const auto& r : rows("SELECT `mob_id`, `x` FROM `midgard_mobedit_attr`", 2)) {
		const uint32 id = num(r[0]);
		t_attrs a;
		const std::shared_ptr<s_mob_db> mob = mob_db.find(id);
		if (mob == nullptr || !attrs_parse(*mob, r[1], a).empty() || a.empty())
			continue;
		g_attrs[id] = std::move(a);
		apply_attrs(id, false);
	}
	for (const auto& [id, mob] : mob_db)   // tipo (chefe, MVP) de quem não tem atributo mudado
		if (mob_created(id) && g_attrs.count(id) == 0)
			apply_attrs(id, false);
	if (!g_attrs.empty())
		ShowStatus("Midgard: %u monstro(s) com atributos editados no jogo.\n", static_cast<uint32>(g_attrs.size()));
	int32 lost = 0;
	for (const auto& r : rows("SELECT `mob_id`, `mvp`, `item_id`, `rate`, `steal` FROM `midgard_mobedit_drop`", 5)) {
		const t_key k{ num(r[0]), r[1] == "1", num(r[2]) };
		g_edits[k] = { std::min(num(r[3]), RATE_MAX), r[4] == "1" };
		lost += mob_db.find(std::get<0>(k)) == nullptr || (std::get<2>(k) != 0 && item_db.find(std::get<2>(k)) == nullptr);
	}
	if (g_edits.empty())
		return;
	apply_all();
	ShowStatus("Midgard: %u drop(s) editado(s) no jogo.\n", static_cast<uint32>(g_edits.size()));
	if (lost)
		ShowWarning("Midgard: %d drop(s) editado(s) são de um monstro ou item que não existe mais; ficam guardados, sem efeito.\n", lost);
}

void mobedit_final() {
	g_edits.clear();
	g_orig.clear();
	g_attrs.clear();
	for (const auto& [id, b] : g_base)   // o cadastro volta ao do jogo: quem ler de novo não toma o editado por original
		apply_attrs(id, false);
	g_base.clear();
	luta_final();
	mobnovo_final();
}

void mobedit_reapply() {
	g_orig.clear();   // as linhas guardadas eram do mob_db antigo
	g_base.clear();
	mobnovo_rebuild();
	mobnovo_apply();
	luta_apply();
	for (const auto& [id, a] : g_attrs)
		apply_attrs(id, false);   // os vivos são refeitos pelo próprio mob_reload
	for (const auto& [id, mob] : mob_db)
		if (mob_created(id) && g_attrs.count(id) == 0)
			apply_attrs(id, false);
	if (!g_edits.empty())
		apply_all();
}

int32 mobedit_affix_share(uint32 item) {
	const std::shared_ptr<item_data> d = item_db.find(item);
	const int32 mult = d != nullptr && takes_affixes(*d) && !affix_banned(*d) ? c_affix_npc().mult() : 0;
	return 100 * mult / (100 + mult);
}

drop_once::drop_once() : m_prev(g_once) { g_once = this; }
drop_once::~drop_once() { g_once = m_prev; }
bool drop_once::fell(uint32 item) const { return std::find(m_got.begin(), m_got.end(), item) != m_got.end(); }

void mobedit_affixes(const mob_data& md, item& it) {
	const std::shared_ptr<item_data> d = item_db.find(it.nameid);
	if (d == nullptr || !takes_affixes(*d))
		return;
	if (g_once != nullptr)
		g_once->m_got.push_back(it.nameid);
	if (affix_banned(*d)) {
		affix_clean(*d, it);
		return;
	}
	if (std::any_of(std::begin(it.option), std::end(it.option), [](const auto& o) { return o.id != 0; }))
		return;   // atributos próprios do drop
	const c_affix_npc npc;
	const int32 mult = npc.mult();
	// o drop e a cópia do mod tinham chances 100 e `mult`: a mesma proporção entre sem e com afixos, num item só
	if (mult == 0 || static_cast<int32>(rnd() % (100 + mult)) >= mult)
		return;
	if (roll_affixes(npc, *d, md.db->lv, it) > 0 && npc.get(".ground") == 0)
		it.identify = 1;   // como o mod: só vem sem identificar no modo que joga no chão
}

bool mobedit_one_roll(int32 oid, uint32, uint32 item) {
	const npc_data* nd = map_id2nd(oid);
	if (nd == nullptr || std::strcmp(nd->exname, AFFIX_NPC) != 0)
		return false;
	const std::shared_ptr<item_data> d = item_db.find(item);
	return d != nullptr && takes_affixes(*d);
}

void mobedit_item_changed(uint32 item) {
	bool any = false;
	for (const auto& [k, e] : g_edits)
		if (std::get<2>(k) == item) {
			apply(k);
			any = true;
		}
	if (any)
		changed({ item });
}

bool mobedit_item_gone(uint32 item) {
	const std::string where = where_side(DROPS_OF_ITEM, item);
	if (!run("DELETE FROM `midgard_mobedit_drop` WHERE " + where) || !run("DELETE FROM `midgard_mobedit_hist` WHERE " + where))
		return false;
	std::vector<t_key> list;
	for (const auto& [k, e] : g_edits)
		if (std::get<2>(k) == item)
			list.push_back(k);
	for (const t_key& k : list) {
		g_edits.erase(k);
		if (const std::shared_ptr<s_mob_db> mob = mob_db.find(std::get<0>(k)); mob != nullptr) {
			t_drops& drops = list_of(*mob, std::get<1>(k));
			put_back(drops, k);
			drops.erase(std::remove_if(drops.begin(), drops.end(), [item](const auto& d) { return d != nullptr && d->nameid == item; }), drops.end());
		}
	}
	if (!list.empty())
		changed({ item });
	return true;
}

std::set<uint32> mobedit_edited_mobs() {
	std::set<uint32> out;
	for (const auto& [k, e] : g_edits)
		out.insert(std::get<0>(k));
	return out;
}
std::string mobedit_edits(e_drop_side side, uint32 key) {
	std::string o;
	for (const auto& [k, e] : g_edits)
		if (side_of(side, k) == key)
			o += (o.empty() ? "" : "_") + std::to_string(other_of(side, k)) + (std::get<1>(k) ? ".m." : ".n.") + std::to_string(e.rate) + (e.steal ? ".1" : ".0");
	return o;
}

std::string mobedit_originals(e_drop_side side, uint32 key) {
	std::map<t_key, s_native> found;
	auto scan = [&](uint32 mob_id, const s_mob_db& mob) {
		for (const bool mvp : { false, true })
			for (const auto& d : mvp ? mob.mvpitem : mob.dropitem)
				if (d != nullptr && d->nameid != 0 && (side == DROPS_OF_MOB || d->nameid == key))
					if (const t_key k{ mob_id, mvp, d->nameid }; g_orig.count(k) == 0)
						add_native(found[k], *d);
	};
	if (side == DROPS_OF_MOB) {
		if (const std::shared_ptr<s_mob_db> mob = mob_db.find(key); mob != nullptr)
			scan(key, *mob);
	} else
		for (const auto& [id, mob] : mob_db)
			if (mob != nullptr && !mob_is_clone(id))
				scan(id, *mob);
	for (const auto& [k, list] : g_orig)
		if (side_of(side, k) == key)
			for (const auto& [at, d] : list)
				add_native(found[k], *d);
	std::string o;
	for (const auto& [k, n] : found)
		o += (o.empty() ? "[" : ",[") + std::to_string(other_of(side, k)) + "," + (std::get<1>(k) ? "1," : "0,") + std::to_string(n.rate) + ","
			+ (n.steal ? "1," : "0,") + std::to_string(n.n) + (side == DROPS_OF_MOB && n.n > 1 ? "," + std::to_string(n.sum) : "") + "]";   // a soma, para a conta por abate
	return "[" + o + "]";
}

std::string mobedit_map_drops(uint32 item) {
	std::string o;
	auto add = [&](int16 m, uint32 rate, uint32 mob) {
		const map_data* md = map_getmapdata(m);
		if (md != nullptr && md->name[0] != '\0')
			o += (o.empty() ? "[\"" : ",[\"") + std::string(md->name) + "\"," + std::to_string(rate) + "," + std::to_string(mob) + "]";
	};
	for (const auto& [m, drops] : map_drop_db) {
		if (drops == nullptr)
			continue;
		for (const auto& [k, d] : drops->globals)
			if (d != nullptr && d->nameid == item)
				add(static_cast<int16>(m), d->rate, 0);
		for (const auto& [mob, list] : drops->specific)
			for (const auto& [k, d] : list)
				if (d != nullptr && d->nameid == item)
					add(static_cast<int16>(m), d->rate, mob);
	}
	return "[" + o + "]";
}

std::string mobedit_items() {
	std::set<uint32> ids;
	for (const auto& [k, e] : g_edits)
		if (std::get<2>(k) != 0)
			ids.insert(std::get<2>(k));
	std::string o;
	for (const uint32 id : ids)
		o += (o.empty() ? "" : ",") + std::to_string(id);
	return "[" + o + "]";
}

std::string mobedit_check(e_drop_side side, uint32 key, const std::string& text) {
	std::map<t_key, s_edit> want;
	return parse(side, key, text, want);
}

int32 mobedit_set(e_drop_side side, uint32 key, const std::string& text, uint32 op, const std::string& por) {
	std::map<t_key, s_edit> want;
	if (op == 0 || !parse(side, key, text, want).empty())
		return -1;
	std::vector<s_change> list;
	for (const auto& [k, e] : want)
		if (const t_edit after = normal(k, e), before = current(k); differs(before, after))
			list.push_back({ k, before, after });
	for (const auto& [k, e] : g_edits)
		if (side_of(side, k) == key && want.count(k) == 0)
			list.push_back({ k, e, t_edit() });
	return commit(list, op, por) ? static_cast<int32>(list.size()) : -1;
}

uint32 mobedit_last_op(e_drop_side side, uint32 key) {
	const auto r = rows("SELECT IFNULL(MAX(`op`), 0) FROM `midgard_mobedit_hist` WHERE " + where_side(side, key), 1);
	return r.empty() ? 0 : num(r[0][0]);
}

int32 mobedit_ops(e_drop_side side, uint32 key) {
	const auto r = rows("SELECT COUNT(DISTINCT `op`) FROM `midgard_mobedit_hist` WHERE " + where_side(side, key), 1);
	return r.empty() ? 0 : static_cast<int32>(num(r[0][0]));
}

bool mobedit_undo(e_drop_side side, uint32 key) {
	const uint32 op = mobedit_last_op(side, key);
	if (op == 0)
		return false;
	const std::string where = where_side(side, key) + " AND `op` = " + std::to_string(op);
	std::vector<s_change> list;
	for (const auto& [k, before] : before_of(where))
		list.push_back({ k, current(k), before });
	return !list.empty() && commit(list, 0, "", "DELETE FROM `midgard_mobedit_hist` WHERE " + where);
}

int32 mobedit_restore(e_drop_side side, uint32 key, uint32 op, uint32 nova, const std::string& por) {
	const auto then = before_of(where_side(side, key) + " AND `op` >= " + std::to_string(op));
	std::vector<s_change> list;
	for (const auto& [k, before] : then)
		if (const t_edit now = current(k); differs(now, before))
			list.push_back({ k, now, before });
	return commit(list, nova, por) ? static_cast<int32>(list.size()) : -1;
}

std::string mobedit_hist(e_drop_side side, uint32 key) {
	const std::string where = where_side(side, key);
	std::string o, ops;
	uint32 last = 0;
	for (const auto& r : rows("SELECT h.`op`, DATE_FORMAT(h.`at`, '%Y-%m-%d %H:%i'), h.`por`, h.`mob_id`, h.`item_id`, h.`mvp`, IFNULL(h.`r0`, -1), IFNULL(h.`s0`, 0),"
			" IFNULL(h.`r1`, -1), IFNULL(h.`s1`, 0) FROM `midgard_mobedit_hist` h JOIN (SELECT DISTINCT `op` FROM `midgard_mobedit_hist` WHERE " + where
			+ " ORDER BY `op` DESC LIMIT " + std::to_string(OPS_MAX) + ") t ON t.`op` = h.`op` WHERE h." + where + " ORDER BY h.`op` DESC, h.`hid`", 10)) {
		const uint32 op = num(r[0]);
		if (op != last) {
			o += (last ? "]],[" : "[") + r[0] + ",\"" + r[1] + "\",\"" + r[2] + "\",[";
			last = op;
		} else
			o += ",";
		o += "[" + r[side == DROPS_OF_ITEM ? 3 : 4] + "," + r[5] + "," + r[6] + "," + r[7] + "," + r[8] + "," + r[9] + "]";
	}
	return "[" + o + (last ? "]]]" : "]");
}

void mobedit_broadcast(uint32 item, uint32 versao, const std::string& more) {
	const std::string line = "@@event itemedit " + std::to_string(item) + " " + std::to_string(versao) + " drops" + (more.empty() ? "" : " " + more);
	s_mapiterator* iter = mapit_geteachpc();
	for (auto* sd = reinterpret_cast<map_session_data*>(mapit_first(iter)); mapit_exists(iter); sd = reinterpret_cast<map_session_data*>(mapit_next(iter)))
		if (sd != nullptr && sd->fd > 0 && !population_engine_is_population_pc(sd->id))
			clif_displaymessage(sd->fd, line.c_str());
	mapit_free(iter);
}

std::string mobedit_mobs() {
	std::map<uint32, std::string> where;   // monstro -> "[mapa,quantos],..."
	std::string maps, out;
	int32 n = 0;
	for (const auto& [index, mobs] : mob_spawns(true)) {
		maps += (maps.empty() ? "\"" : ",\"") + std::string(mapindex_id2name(index)) + "\"";
		for (const auto& [id, qty] : mobs) {
			std::string& w = where[id];
			w += (w.empty() ? "[" : ",[") + std::to_string(n) + "," + std::to_string(qty) + "]";
		}
		++n;
	}
	for (const auto& [id, mob] : mob_db) {
		if (mob == nullptr || mob_is_clone(id))
			continue;
		const int32 boss = mob->get_bosstype() == BOSSTYPE_MVP ? 2 : is_chefe(*mob) ? 1 : 0;
		out += (out.empty() ? "[" : ",[") + std::to_string(id) + ",\"" + clean(mob->jname) + "\"," + std::to_string(mob->lv) + "," + std::to_string(mob->status.race) + ","
			+ std::to_string(mob->status.def_ele) + "," + std::to_string(mob->status.ele_lv) + "," + std::to_string(mob->status.size) + "," + std::to_string(boss)
			+ ",[" + where[id] + "]" + (mob_created(id) ? "," + std::to_string(mobnovo_state(id)) : "") + "]";
	}
	return "{\"mm\":" + std::to_string(battle_config.item_drop_mvp_mode) + ",\"maps\":[" + maps + "],\"d\":[" + out + "]}";
}

std::vector<std::shared_ptr<s_mob_drop>> mobedit_original_list(const s_mob_db& mob, bool mvp) {
	const t_drops& live = mvp ? mob.mvpitem : mob.dropitem;
	const auto from = g_orig.lower_bound(t_key{ mob.id, mvp, 0 });
	if (from == g_orig.end() || std::get<0>(from->first) != mob.id || std::get<1>(from->first) != mvp)
		return live;
	t_drops out;
	for (const auto& d : live)
		if (d != nullptr && g_orig.count(t_key{ mob.id, mvp, d->nameid }) == 0)
			out.push_back(d);
	for (auto it = from; it != g_orig.end() && std::get<0>(it->first) == mob.id && std::get<1>(it->first) == mvp; ++it)
		for (const auto& [at, d] : it->second)
			out.push_back(d);
	return out;
}

// ---------------------------------------------------------------- prêmio de MVP

s_mob_db mobedit_pristine(const s_mob_db& mob) {
	s_mob_db out = mob;
	const s_base b = base_of(mob);
	out.lv = b.lv;
	out.status = b.status;
	out.base_exp = b.exp;
	out.job_exp = b.job;
	out.mexp = b.mexp;
	out.damagetaken = b.dt;
	out.dropitem = mobedit_original_list(mob, false);
	out.mvpitem = mobedit_original_list(mob, true);
	out.skill = luta_native(mob);
	return out;
}

int32 mobedit_original_race(const s_mob_db& mob) { const auto b = g_base.find(mob.id); return b != g_base.end() ? b->second.status.race : mob.status.race; }
int32 mobedit_original_level(const s_mob_db& mob) { const auto b = g_base.find(mob.id); return b != g_base.end() ? b->second.lv : mob.lv; }

std::string mobedit_try_check(uint32 mob, const std::string& attrs, std::string& luta) {
	const std::shared_ptr<s_mob_db> db = mob_db.find(mob);
	t_attrs a;
	if (mobnovo_state(mob) == MOB_OFF)
		return "Este monstro está desativado: reative antes.";
	if (db == nullptr || mob_is_clone(mob))
		return "Esse monstro não existe no servidor.";
	const std::string e = attrs_parse(*db, attrs, a);
	return !e.empty() || luta.empty() || luta == "-" ? e : luta_check(mob, luta, luta);
}
void mobedit_try(mob_data& md, const std::string& attrs, const std::string& luta) {
	t_attrs a;
	if (md.db == nullptr || !attrs_parse(*md.db, attrs, a).empty())
		return;
	const s_base o = built(base_of(*md.db), a);
	if (md.base_status == nullptr)   // próprio: um debuff recalcula por ele, não pelo cadastro
		md.base_status = static_cast<status_data*>(aCalloc(1, sizeof(status_data)));
	std::memcpy(md.base_status, &o.status, sizeof(status_data));
	std::memcpy(&md.status, &o.status, sizeof(status_data));
	md.level = o.lv;
	md.damagetaken = o.dt;
	if (!luta.empty())
		luta_try(md, luta);
	else if (const int32 type = luta_type(md.db->id); type >= 0)
		for (status_data* s : { md.base_status, &md.status })
			luta_set_type(*s, type);
}

int32 mobedit_draws(uint32 mob) {
	const auto e = g_edits.find(t_key{ mob, true, 0 });
	return e != g_edits.end() ? static_cast<int32>(e->second.rate) : 0;
}

bool mobedit_mvp_roll(const mob_data& md, map_session_data& sd, std::vector<std::shared_ptr<s_mob_drop>>& list) {
	const int32 chosen = md.db != nullptr ? mobedit_draws(md.db->id) : 0;
	if (!ready() || (chosen == 0 && battle_config.item_drop_mvp_mode == 2))   // modo 2 = cada prêmio com o próprio sorteio
		return false;
	int32 penalty = 100;
#if defined(RENEWAL_DROP)
	penalty = pc_level_penalty_mod(&sd, PENALTY_MVP_DROP, nullptr, const_cast<mob_data*>(&md));
#endif
	const int32 sorte = 100 + efeitos_de(sd).mvp;   // comida de MVP (#1401)
	t_drops left, won;
	for (const auto& d : list)
		if (d != nullptr && d->nameid != 0 && item_db.find(d->nameid) != nullptr)
			left.push_back(d);
	for (int32 i = 0; i < std::max(1, chosen) && !left.empty(); ++i) {
		rnd_vector_order(left);
		for (const auto& d : left) {
			int64 rate = std::clamp<int64>(static_cast<int64>(d->rate) * penalty / 100 * sorte / 100, 0, RATE_MAX);
			if (rate == 0 && !battle_config.drop_rate0item)
				rate = 1;
			if (static_cast<int64>(rnd() % RATE_MAX) >= rate)
				continue;
			const std::shared_ptr<s_mob_drop> hit = d;
			won.push_back(hit);
			left.erase(std::remove_if(left.begin(), left.end(), [&hit](const auto& o) { return o->nameid == hit->nameid; }), left.end());
			break;
		}
	}
	list = std::move(won);
	return true;
}

// ---------------------------------------------------------------- janela do Editor de monstros (#1046)
namespace {

std::string pct(const std::string& s) {   // nome do personagem como no histórico dos itens (encodeURIComponent)
	static const char* HEX = "0123456789ABCDEF";
	std::string o;
	for (const unsigned char c : s)
		if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '-' || c == '_' || c == '.')
			o += static_cast<char>(c);
		else {
			o += '%';
			o += HEX[c >> 4];
			o += HEX[c & 15];
		}
	return o.size() <= 80 ? o : "";
}
/// {"item":[em quantos outros monstros ele cai, % das vezes com afixos],...}
std::string where_else(const std::set<uint32>& items, uint32 mob_id) {
	std::map<uint32, int32> many;
	for (const auto& [id, mob] : mob_db) {
		if (mob == nullptr || id == mob_id || mob_is_clone(id))
			continue;
		std::set<uint32> here;
		for (const bool mvp : { false, true })
			for (const auto& d : mvp ? mob->mvpitem : mob->dropitem)
				if (d != nullptr && d->rate > 0 && items.count(d->nameid) != 0)
					here.insert(d->nameid);
		for (const uint32 item : here)
			++many[item];
	}
	std::string o;
	for (const uint32 item : items)
		o += (o.empty() ? "\"" : ",\"") + std::to_string(item) + "\":[" + std::to_string(many[item]) + "," + std::to_string(mobedit_affix_share(item)) + "]";
	return "{" + o + "}";
}
/// Zeny médio que o monstro dá a quem o mata sozinho (mob_dead: nível + sorteio de 0 a nível-1; no MVP, vezes um sorteio de 0 a 249).
int64 mean_zeny(const s_mob_db& mob) {
	if (!battle_config.zeny_from_mobs || mob.lv == 0)
		return 0;
	const double base = mob.lv + (mob.lv - 1) / 2.0;
	return static_cast<int64>(mob.get_bosstype() == BOSSTYPE_MVP ? base * 124.5 : base + 0.5);
}
/// Quem o monstro chama (só leitura; editar é a #1051). O jogo repete a mesma habilidade para parado e atacando: aqui sai uma vez.
std::string callers(const s_mob_db& mob) {
	std::set<std::string> seen;
	std::string o;
	for (const auto& s : mob.skill) {
		if (s == nullptr || (s->skill_id != NPC_SUMMONSLAVE && s->skill_id != NPC_SUMMONMONSTER && s->skill_id != NPC_DEATHSUMMON))
			continue;
		std::string who;
		for (const int32 v : s->val)
			if (v > 0 && mob_db.find(static_cast<uint32>(v)) != nullptr)
				who += (who.empty() ? "" : ",") + std::to_string(v);
		const std::string line = "[" + std::string(s->skill_id == NPC_SUMMONSLAVE ? "0" : s->skill_id == NPC_SUMMONMONSTER ? "1" : "2") + "," + std::to_string(s->skill_lv)
			+ ",[" + who + "],\"" + (s->cond1 == MSC_SPAWN ? "nasce" : s->cond1 == MSC_SLAVELT ? "menos" : s->cond1 == MSC_SLAVELE ? "ate" : s->cond1 == MSC_MYHPLTMAXRATE ? "hp" : "")
			+ "\"," + std::to_string(s->cond2) + "]";
		if (!who.empty() && seen.insert(line).second)
			o += (o.empty() ? "" : ",") + line;
	}
	return "[" + o + "]";
}
std::string ficha(const map_session_data& sd, uint32 id) {
	const std::shared_ptr<s_mob_db> mob = mob_db.find(id);
	const status_data& s = mob->status;
	const std::pair<const char*, int64> fields[] = { { "id", id }, { "lv", mob->lv }, { "ch", mob->get_bosstype() == BOSSTYPE_MVP ? 2 : is_chefe(*mob) ? 1 : 0 }, { "hp", s.max_hp }, { "sp", s.max_sp },
		{ "def", s.def }, { "mdef", s.mdef }, { "hit", s.hit }, { "flee", s.flee }, { "str", s.str }, { "agi", s.agi }, { "vit", s.vit }, { "int", s.int_ }, { "dex", s.dex }, { "luk", s.luk },
		{ "exp", static_cast<int64>(mob->base_exp) }, { "job", static_cast<int64>(mob->job_exp) }, { "mexp", static_cast<int64>(mob->mexp) }, { "range", s.rhw.range }, { "speed", s.speed },
		{ "adelay", s.adelay }, { "race", s.race }, { "ele", s.def_ele }, { "elv", s.ele_lv }, { "size", s.size }, { "zn", mean_zeny(*mob) }, { "mm", battle_config.item_drop_mvp_mode },
		{ "dh", all_ops(id) }, { "nv", mobnovo_state(id) }, { "nb", mobnovo_base(id) }, { "iv", mobnovo_summoned(id) }, { "cd", mobnovo_card(id) }, { "dt", mob->damagetaken }, { "res", s.res }, { "mres", s.mres } };
	std::string o;
	for (const auto& [name, value] : fields)
		o += "\"" + std::string(name) + "\":" + std::to_string(value) + ",";
	std::string md, maps, dm;
	const int64 bits = mode_bits(s.mode);
	for (size_t i = 0; i < ARRAYLENGTH(MODE_BITS); ++i)
		md += (md.empty() ? "" : ",") + std::string((bits >> i) & 1 ? "1" : "0");
	std::string native;
	const status_data origin = base_of(*mob).status;   // "ct": o tipo dele sem a escolha da aba Chefe
	const auto nv = values_of(base_of(*mob));
	for (size_t k = 0; k < A_COUNT; ++k)
		native += (native.empty() ? "\"" : ",\"") + std::string(FIELDS[k].key) + "\":" + std::to_string(nv[k]);
	const auto at = g_attrs.find(id);
	const status_data& me = sd.battle_status;
	const std::string eu = std::to_string(sd.status.base_level) + "," + std::to_string(me.max_hp) + "," + std::to_string(me.def) + "," + std::to_string(me.def2) + "," + std::to_string(me.mdef) + ","
		+ std::to_string(me.mdef2) + "," + std::to_string(me.res) + "," + std::to_string(me.mres) + "," + std::to_string(me.hit) + "," + std::to_string(me.flee);
	std::set<uint32> items;
	for (const bool mvp : { false, true })
		for (const auto& d : mobedit_original_list(*mob, mvp))
			if (d != nullptr && d->nameid != 0)
				items.insert(d->nameid);
	for (const auto& [k, e] : g_edits)
		if (std::get<0>(k) == id && std::get<2>(k) != 0)
			items.insert(std::get<2>(k));
	for (const auto& [index, mobs] : mob_spawns(true)) {
		const auto here = mobs.find(id);
		if (here == mobs.end())
			continue;
		const std::string name = mapindex_id2name(index);
		maps += (maps.empty() ? "[\"" : ",[\"") + name + "\"," + std::to_string(here->second) + "]";
		const int16 m = map_mapindex2mapid(index);
		const std::shared_ptr<s_map_drops> found = m >= 0 ? map_drop_db.find(m) : nullptr;
		if (found == nullptr)
			continue;
		auto add = [&dm, &name](const s_mob_drop& d, bool own) {
			dm += (dm.empty() ? "[\"" : ",[\"") + name + "\"," + std::to_string(d.nameid) + "," + std::to_string(d.rate) + (own ? ",1]" : ",0]");
		};
		for (const auto& [k, d] : found->globals)
			if (d != nullptr)
				add(*d, false);
		if (const auto own = found->specific.find(static_cast<uint16>(id)); own != found->specific.end())
			for (const auto& [k, d] : own->second)
				if (d != nullptr)
					add(*d, true);
	}
	return "ok|{" + o + "\"atk\":[" + std::to_string(s.rhw.atk) + "," + std::to_string(s.rhw.atk2) + "],\"matk\":[" + std::to_string(s.matk_min) + "," + std::to_string(s.matk_max)
		+ "],\"nome\":\"" + clean(mob->jname) + "\",\"aegis\":\"" + clean(mob->sprite) + "\",\"md\":[" + md + "],\"maps\":[" + maps + "],\"dm\":[" + dm + "],\"cp\":" + callers(*mob)
		+ ",\"ct\":" + (status_has_mode(&origin, MD_MVP) ? "2" : origin.class_ == CLASS_BOSS ? "1" : "0") + ",\"rl\":" + mobnovo_clock(id) + ",\"lu\":\"" + luta_text(id) + "\",\"lu0\":\"" + luta_native_text(*mob) + "\",\"fa\":" + luta_native_chats(*mob) + ",\"ex\":\"" + mobnovo_extra(id) + "\",\"at\":\"" + (at != g_attrs.end() ? attrs_text(at->second) : "") + "\",\"o\":{" + native + "},\"eu\":[" + eu + "],\"it\":" + where_else(items, id) + ",\"dr\":\"" + mobedit_edits(DROPS_OF_MOB, id) + "\",\"ds\":" + mobedit_originals(DROPS_OF_MOB, id) + "}";
}
/// Itens cujo drop muda entre duas listas de edições do monstro: vão no aviso aos clients.
std::set<uint32> touched(const std::map<t_key, s_edit>& a, const std::map<t_key, s_edit>& b) {
	std::set<uint32> out;
	for (const auto& [x, y] : { std::make_pair(&a, &b), std::make_pair(&b, &a) })
		for (const auto& [k, e] : *x)
			if (const auto o = y->find(k); std::get<2>(k) != 0 && (o == y->end() || !(o->second == e)))
				out.insert(std::get<2>(k));
	return out;
}
std::map<t_key, s_edit> edits_of(uint32 mob) {
	std::map<t_key, s_edit> out;
	for (const auto& [k, e] : g_edits)
		if (std::get<0>(k) == mob)
			out[k] = e;
	return out;
}
/// Apaga um rascunho: todas as linhas dele no banco e tudo o que a memória guarda.
bool discard(uint32 id) {
	const std::string key = std::to_string(id);
	bool ok = run("START TRANSACTION");
	for (const char* t : { "novo", "extra", "extra_hist", "attr", "attr_hist", "drop", "hist", "luta", "luta_hist" })
		ok = ok && run("DELETE FROM `midgard_mobedit_" + std::string(t) + "` WHERE `mob_id` = " + key);
	if (!run(ok ? "COMMIT" : "ROLLBACK") || !ok)
		return false;
	const bool drops = !edits_of(id).empty();
	for (auto it = g_edits.begin(); it != g_edits.end();)
		it = std::get<0>(it->first) == id ? g_edits.erase(it) : std::next(it);
	for (auto it = g_orig.begin(); it != g_orig.end();)
		it = std::get<0>(it->first) == id ? g_orig.erase(it) : std::next(it);
	g_attrs.erase(id);
	g_base.erase(id);
	luta_forget(id);
	mobnovo_forget(id);
	if (drops)
		mobedit_broadcast(0, itemedit_next_op());
	return true;
}
std::string handle(map_session_data& sd, const std::string& verb, std::istringstream& in) {
	constexpr const char* FAIL = "err|Não consegui gravar; veja o log do servidor.";
	if (verb == "visual")   // todo jogador: nome e desenho dos monstros criados e dos que trocaram de desenho (#1049)
		return "ok|{\"d\":" + mobnovo_visual() + "}";
	if (pc_get_group_level(&sd) < 99)
		return "err|Só GM 99 usa o editor de monstros.";
	if (verb == "lista") {
		std::set<uint32> ids;
		for (const auto& [k, e] : g_edits)
			ids.insert(std::get<0>(k));
		for (const auto& [id, a] : g_attrs)
			ids.insert(id);
		for (const auto& [id, mob] : mob_db)
			if (mob_created(id) || !mobnovo_extra(id).empty() || !luta_text(id).empty())
				ids.insert(id);
		std::string o;
		for (const uint32 id : ids)
			o += (o.empty() ? "" : ",") + std::to_string(id);
		return "ok|{\"d\":[" + o + "]}";
	}
	if (verb == "todos") {
		std::string o;
		for (const auto& [id, mob] : mob_db) {
			if (mob == nullptr || mob_is_clone(id) || mob_created(id))   // a comparação é com os monstros do jogo
				continue;
			const auto v = values_of(base_of(*mob));
			if (v[A_XB] == 0)   // sem EXP: planta de evento, enfeite, ajudante
				continue;
			o += (o.empty() ? "[" : ",[") + std::to_string(id) + "," + std::to_string(v[A_LV]) + (mob->get_bosstype() == BOSSTYPE_MVP ? ",2" : is_chefe(*mob) ? ",1" : ",0");
			for (const size_t k : { A_HP, A_DT, A_AT, A_MA, A_DF, A_MD, A_RS, A_MR, A_XB, A_XJ })
				o += "," + std::to_string(v[k]);
			o += "]";
		}
		return "ok|{\"d\":[" + o + "]}";
	}
	if (verb == "niveis") {   // EXP que cada nível pede, por classe (#1143); a primeira é a de quem pediu
		auto line = [](uint16 job) {
			std::string base, cls;
			for (uint32 l = 1; l < job_db.get_maxBaseLv(job); ++l)
				base += (l > 1 ? "," : "") + std::to_string(job_db.get_baseExp(job, l));
			for (uint32 l = 1; l < job_db.get_maxJobLv(job); ++l)
				cls += (l > 1 ? "," : "") + std::to_string(job_db.get_jobExp(job, l));
			return "[" + std::to_string(job) + ",[" + base + "],[" + cls + "]]";
		};
		std::string o = line(static_cast<uint16>(sd.status.class_));
		for (const uint16 job : { JOB_NOVICE, JOB_SWORDMAN, JOB_KNIGHT, JOB_LORD_KNIGHT, JOB_RUNE_KNIGHT, JOB_DRAGON_KNIGHT })
			if (job_db.exists(job))
				o += "," + line(job);
		return "ok|{\"lv\":" + std::to_string(sd.status.base_level) + ",\"jl\":" + std::to_string(sd.status.job_level) + ",\"ml\":" + (battle_config.multi_level_up ? "1" : "0") + ",\"t\":[" + o + "]}";
	}
	if (verb == "onde") {
		std::string text;
		in >> text;
		std::set<uint32> items;
		std::stringstream list(text);
		for (std::string s; std::getline(list, s, ',') && items.size() < LIST_MAX;)
			if (const uint32 id = num(s); id != 0 && item_db.find(id) != nullptr)
				items.insert(id);
		return "ok|{\"it\":" + where_else(items, 0) + "}";
	}
	if (verb == "skills")
		return "ok|{\"d\":" + luta_skills() + "}";
	if (verb == "arquivos") {   // desenhos próprios em uso: o launcher apaga os outros
		const std::string f = mobnovo_files();
		return f.empty() ? "err|Não consegui conferir o que está em uso." : "ok|{\"f\":" + f + "}";
	}
	if (verb == "criar") {   // criar <base|0> <nome> [aparência]: rascunho; a cópia leva também o que foi mudado na base; não entra no histórico do novo
		uint32 base = 0;
		std::string name, more, e, x;
		if (!(in >> base >> name) || (base != 0 && (mob_db.find(base) == nullptr || mob_is_clone(base))))
			return "err|Escolha o monstro que serve de base.";
		if (in >> more) {   // conferida antes: com erro, nada é criado
			std::stringstream parts(more);
			for (std::string tok; std::getline(parts, tok, ';');)
				if (tok.compare(0, 2, "s=") != 0 && tok.compare(0, 2, "z=") != 0 && tok.compare(0, 2, "e=") != 0)
					return "err|Aparência inválida.";
			if (e = mobnovo_check(MOB_NEW_FIRST, "n=" + name + ";" + more, x); !e.empty())
				return "err|" + e;
		}
		const std::string dr = base != 0 ? mobedit_edits(DROPS_OF_MOB, base) : "", look = base != 0 ? mobnovo_extra(base) : "";
		const std::string at = g_attrs.count(base) != 0 ? attrs_text(g_attrs.at(base)) : "", por = pct(sd.status.name);
		const uint32 op = itemedit_next_op(), root = mob_created(base) ? mobnovo_base(base) : base;
		const uint32 novo = mobnovo_create(root, name, por, e);
		if (novo == 0)
			return "err|" + e;
		bool ok = true;
		if (!dr.empty()) {
			ok = mobedit_set(DROPS_OF_MOB, novo, dr, op, por) >= 0 && run("DELETE FROM `midgard_mobedit_hist` WHERE `mob_id` = " + std::to_string(novo));
			itemedit_saved(op);
		}
		if (const std::string lu = base != 0 ? luta_text(base) : ""; !lu.empty()) {
			std::string clean_lu;
			ok = luta_check(novo, lu, clean_lu).empty() && luta_commit(novo, clean_lu, 0, por) && ok;
			apply_attrs(novo, false);
		}
		if (!at.empty()) {
			t_attrs a;
			ok = attrs_parse(*mob_db.find(novo), at, a).empty() && commit_attrs(novo, a, 0, por) && ok;
		}
		std::stringstream parts(look);
		std::string text = mobnovo_extra(novo);
		for (std::string tok; std::getline(parts, tok, ';');)
			if (tok.compare(0, 2, "s=") == 0 || tok.compare(0, 2, "z=") == 0 || tok.compare(0, 2, "e=") == 0)
				text += ";" + tok;
		if (!more.empty())
			text += ";" + more;   // o último vale
		ok = mobnovo_check(novo, text, x).empty() && mobnovo_commit(novo, x, 0, por) && ok;
		if (!ok)
			ShowWarning("Midgard: o monstro criado %u não recebeu tudo o que estava mudado na base %u.\n", novo, base);
		mobedit_broadcast(0, op);
		return ficha(sd, novo);
	}
	uint32 id = 0;
	if (!(in >> id) || mob_db.find(id) == nullptr || mob_is_clone(id))
		return "err|Esse monstro não existe no servidor.";
	if (verb == "get")
		return ficha(sd, id);
	if (verb == "hist")
		return "ok|{\"dr\":" + mobedit_hist(DROPS_OF_MOB, id) + ",\"at\":" + attr_hist(id) + ",\"ex\":" + mobnovo_hist(id) + ",\"lu\":" + luta_hist(id) + "}";
	if (verb == "invocar") {
		const std::string e = mobnovo_summon(sd, id);
		return e.empty() ? ficha(sd, id) : "err|" + e;
	}
	if (verb == "tirar") {
		mobnovo_dismiss(id);
		return ficha(sd, id);
	}
	if (verb == "conta") {   // conta <id> <a|b|c|o> <0|1>: uma chave só, já gravada (admin das Caçadas)
		std::string where;
		int32 on = -1;
		if (!(in >> where >> on) || where.size() != 1 || std::strchr("abco", where[0]) == nullptr || (on != 0 && on != 1))
			return "err|Pedido inválido.";
		if (!mob_created(id))
			return "err|Só dá para escolher onde conta um monstro criado aqui.";
		return mobedit_count_set(id, where[0], on != 0, sd.status.name) ? ficha(sd, id) : FAIL;
	}
	if (verb == "publicar") {   // rascunho -> no jogo
		if (mobnovo_state(id) != MOB_DRAFT)
			return "err|Este monstro não é um rascunho.";
		for (const int32 who : luta_calls(id))
			if (mobnovo_state(static_cast<uint32>(who)) == MOB_DRAFT)
				return "err|Ele chama " + clean(mob_db.find(static_cast<uint32>(who))->jname) + ", que ainda é um rascunho: crie esse antes.";
		if (!mobnovo_enable(id, true, pct(sd.status.name)))
			return FAIL;
		mobedit_broadcast(0, itemedit_next_op());
		return ficha(sd, id);
	}
	if (verb == "descartar") {   // só rascunho: some de vez, com o histórico
		if (mobnovo_state(id) != MOB_DRAFT)
			return "err|Só rascunho pode ser descartado; monstro já criado se desativa.";
		if (const uint32 boss = luta_called_by(id); boss != 0 && mob_db.find(boss) != nullptr)
			return "err|" + clean(mob_db.find(boss)->jname) + " chama este monstro: tire dele antes.";
		if (const std::string who = mobnovo_worn_by(id); !who.empty())
			return "err|" + clean(who) + " usa o desenho deste monstro: troque antes.";
		return discard(id) ? "ok|{\"id\":" + std::to_string(id) + "}" : FAIL;
	}
	if (verb == "desativar" || verb == "reativar") {
		if (mobnovo_state(id) == MOB_DRAFT)
			return "err|Este monstro ainda é um rascunho: use Criar monstro… ou Descartar rascunho.";
		if (mobnovo_state(id) == 0)
			return "err|Só dá para desativar monstro criado aqui.";
		if (!mobnovo_enable(id, verb == "reativar", pct(sd.status.name)))
			return FAIL;
		mobedit_broadcast(0, itemedit_next_op());
		return ficha(sd, id);
	}
	const uint32 op = itemedit_next_op();
	const std::string por = pct(sd.status.name);
	const auto before = edits_of(id);
	const auto had = g_attrs.find(id);
	const std::string at0 = had != g_attrs.end() ? attrs_text(had->second) : "", ex0 = mobnovo_extra(id), lu0 = luta_text(id);
	const s_mob_db& mob = *mob_db.find(id);
	if (verb == "set") {
		std::string dr, ex, lu;
		t_attrs at;
		bool has_dr = false, has_at = false, has_ex = false, has_lu = false;
		std::vector<std::string> toks;
		for (std::string tok; in >> tok;)   // a luta primeiro: quem vira MVP agora já pode ter prêmio
			toks.insert(tok.compare(0, 3, "lu=") == 0 ? toks.begin() : toks.end(), tok);
		struct s_reset { ~s_reset() { g_as_mvp = 0; } } reset;
		for (const std::string& tok : toks) {
			std::string e;
			if (tok.compare(0, 3, "dr=") == 0) {
				has_dr = true;
				dr = tok.substr(3);
				e = mobedit_check(DROPS_OF_MOB, id, dr);
			} else if (tok.compare(0, 3, "at=") == 0) {
				has_at = true;
				e = attrs_parse(mob, tok.substr(3), at);
			} else if (tok.compare(0, 3, "ex=") == 0) {
				has_ex = true;
				e = mobnovo_check(id, tok.substr(3), ex);
			} else if (tok.compare(0, 3, "lu=") == 0) {
				has_lu = true;
				e = luta_check(id, tok.substr(3), lu);
				if (luta_type_in(lu) == 2)
					g_as_mvp = id;
			} else
				e = "Pedido inválido.";
			if (!e.empty())
				return "err|" + e;
		}
		if (!has_dr && !has_at && !has_ex && !has_lu)
			return "err|Nada para gravar.";
		if (has_lu) {
			if (!luta_commit(id, lu, op, por))
				return FAIL;
			apply_attrs(id, true);   // o tipo mora nos atributos
			mobnovo_spawns_step();
		}
		if ((has_dr && mobedit_set(DROPS_OF_MOB, id, dr, op, por) < 0) || (has_at && !commit_attrs(id, at, op, por)) || (has_ex && !mobnovo_commit(id, ex, op, por)))
			return FAIL;
	} else if (verb == "undo") {
		const uint32 last_d = mobedit_last_op(DROPS_OF_MOB, id), last_a = attr_last_op(id), last_x = mobnovo_last_op(id), last_l = luta_last_op(id), last = std::max({ last_d, last_a, last_x, last_l });   // o último, seja de que aba for
		if (last == 0)
			return "err|Nada para desfazer.";
		if (last_l == last) {
			std::string x;
			luta_before(id, last, x);
			if (!luta_commit(id, x, 0, "", "DELETE FROM `midgard_mobedit_luta_hist` WHERE `mob_id` = " + std::to_string(id) + " AND `op` = " + std::to_string(last)))
				return FAIL;
			apply_attrs(id, true);
			mobnovo_spawns_step();
		}
		if (last_d == last && !mobedit_undo(DROPS_OF_MOB, id))
			return FAIL;
		if (last_a == last) {
			std::string x;
			t_attrs at;
			attrs_before(id, last, x);
			attrs_parse(mob, x, at);
			if (!commit_attrs(id, at, 0, "", "DELETE FROM `midgard_mobedit_attr_hist` WHERE `mob_id` = " + std::to_string(id) + " AND `op` = " + std::to_string(last)))
				return FAIL;
		}
		if (last_x == last) {
			std::string x;
			mobnovo_before(id, last, x);
			if (!mobnovo_commit(id, x, 0, "", "DELETE FROM `midgard_mobedit_extra_hist` WHERE `mob_id` = " + std::to_string(id) + " AND `op` = " + std::to_string(last)))
				return FAIL;
		}
	} else if (verb == "drestore") {
		uint32 old = 0;
		if (!(in >> old) || old == 0)
			return "err|Versão inválida.";
		std::string x, ex, lu;
		t_attrs at;
		const bool attrs = attrs_before(id, old, x), look = mobnovo_before(id, old, ex), fight = luta_before(id, old, lu);
		if (fight) {
			if (!luta_commit(id, lu, op, por))
				return FAIL;
			apply_attrs(id, true);
			mobnovo_spawns_step();
		}
		attrs_parse(mob, x, at);
		if (mobedit_restore(DROPS_OF_MOB, id, old, op, por) < 0 || (attrs && !commit_attrs(id, at, op, por)) || (look && !mobnovo_commit(id, ex, op, por)))
			return FAIL;
	} else if (verb == "reset") {
		if (!luta_commit(id, "", op, por))
			return FAIL;
		apply_attrs(id, true);
		mobnovo_spawns_step();
		if (mobedit_set(DROPS_OF_MOB, id, "", op, por) < 0 || !commit_attrs(id, {}, op, por) || !mobnovo_commit(id, mobnovo_reset_text(id), op, por))
			return FAIL;
	} else
		return "err|Pedido desconhecido.";
	const auto after = edits_of(id);
	const auto has = g_attrs.find(id);
	const bool attrs = at0 != (has != g_attrs.end() ? attrs_text(has->second) : "") || ex0 != mobnovo_extra(id) || lu0 != luta_text(id);
	if (mob_created(id) && (before != after || attrs))
		mobnovo_refresh();
	if (before != after || attrs) {
		itemedit_saved(op);
		const std::set<uint32> items = touched(before, after);
		std::string more;
		if (items.size() <= 25 && !attrs)   // mais que isso, ou atributos: item 0, os clients refazem tudo
			for (const uint32 item : items)
				more += (more.empty() ? "" : ",") + std::to_string(item);
		mobedit_broadcast(more.empty() ? 0 : *items.begin(), op, more);
	}
	return ficha(sd, id);
}

}  // namespace

bool mobedit_count_set(uint32 id, char where, bool on, const std::string& who) {
	if (mobnovo_state(id) == 0)
		return false;
	const std::string text = mobnovo_count_text(id, where, on);
	if (text == mobnovo_extra(id))
		return true;
	const uint32 op = itemedit_next_op();
	if (!mobnovo_commit(id, text, op, pct(who)))
		return false;
	mobnovo_refresh();
	itemedit_saved(op);
	mobedit_broadcast(0, op);
	return true;
}

int32 mobedit_ui(int32 fd, map_session_data* sd, const char* message) {
	if (sd == nullptr || message == nullptr)
		return -1;
	std::istringstream in(message);
	std::string req, verb;
	in >> req >> verb;
	if (in.fail() || req.size() > 15 || req.find_first_not_of("0123456789") != std::string::npos)
		return -1;
	const std::string out = !ready() || population_engine_is_population_pc(sd->id) ? "err|Editor indisponível agora." : handle(*sd, verb, in);
	if (out.compare(0, 3, "ok|") == 0)
		for (const char* w : { "set", "undo", "drestore", "reset", "desativar", "reativar", "publicar" })
			if (verb == w) {
				mercado_sync();   // #1072: a oferta do Mercado segue os drops e os mapas de agora
				break;
			}
	ui_reply(fd, req.c_str(), out);
	return 0;
}

}  // namespace midgard
