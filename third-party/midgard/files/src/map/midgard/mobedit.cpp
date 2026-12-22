// Drops editados no jogo (#942). Regras, formatos e tabelas: mobedit.hpp.
#include "mobedit.hpp"

#include <algorithm>
#include <cstdlib>
#include <cstring>
#include <map>
#include <optional>
#include <set>
#include <sstream>
#include <tuple>

#include <common/mapindex.hpp>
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
#include "album.hpp"
#include "arsenal.hpp"
#include "atlas.hpp"
#include "bestiary.hpp"
#include "chefes.hpp"
#include "itemedit.hpp"
#include "midgard.hpp"

namespace midgard {
namespace {

constexpr uint32 RATE_MAX = 10000;   // 100%, na escala do mob_db (0,01%)
constexpr size_t LIST_MAX = 500;     // edições de um item (ou monstro)
constexpr int32 OPS_MAX = 50;        // operações mostradas no histórico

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
	if (mob == nullptr)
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
struct s_native { uint32 rate = 0; bool steal = false; int32 n = 0; bool same = true; };
void add_native(s_native& n, const s_mob_drop& d) {
	n.same = n.same && (n.n == 0 || (d.rate == n.rate && d.steal_protected == n.steal));
	n.rate = std::max(n.rate, d.rate);
	n.steal = n.steal || d.steal_protected;
	++n.n;
}
s_native native_of(const t_key& k) {
	s_native out;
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
		if (e.rate > RATE_MAX)
			return "A chance vai de 0,01% a 100%.";
		const t_key k{ mob_id, mvp, item };
		if (g_edits.count(k) == 0 || !(g_edits.at(k) == e)) {   // o que já estava gravado passa como está (o monstro ou o item pode ter sumido)
			const std::shared_ptr<s_mob_db> mob = mob_db.find(mob_id);
			if (mob == nullptr || mob_is_clone(mob_id))
				return "O monstro " + std::to_string(mob_id) + " não existe no servidor.";
			if (item_db.find(item) == nullptr)
				return "O item " + std::to_string(item) + " não existe no servidor.";
			if (mvp && e.rate > 0 && mob->get_bosstype() != BOSSTYPE_MVP)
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
	if (!ready())
		return;
	int32 lost = 0;
	for (const auto& r : rows("SELECT `mob_id`, `mvp`, `item_id`, `rate`, `steal` FROM `midgard_mobedit_drop`", 5)) {
		const t_key k{ num(r[0]), r[1] == "1", num(r[2]) };
		g_edits[k] = { std::min(num(r[3]), RATE_MAX), r[4] == "1" };
		lost += mob_db.find(std::get<0>(k)) == nullptr || item_db.find(std::get<2>(k)) == nullptr;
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
}

void mobedit_reapply() {
	g_orig.clear();   // as linhas guardadas eram do mob_db antigo
	if (!g_edits.empty())
		apply_all();
}

int32 mobedit_affix_share(uint32 item) {
	const std::shared_ptr<item_data> d = item_db.find(item);
	const int32 mult = d != nullptr && takes_affixes(*d) ? c_affix_npc().mult() : 0;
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
			+ (n.steal ? "1," : "0,") + std::to_string(n.n) + "]";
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

void mobedit_broadcast(uint32 item, uint32 versao) {
	const std::string line = "@@event itemedit " + std::to_string(item) + " " + std::to_string(versao) + " drops";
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
	for (const auto& [index, mobs] : mob_spawns()) {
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
			+ ",[" + where[id] + "]]";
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

}  // namespace midgard
