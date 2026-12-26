// Midgard -- Cozinha (épico 81). Ver cozinha.hpp.

#include "cozinha.hpp"

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdlib>
#include <map>
#include <set>
#include <sstream>
#include <string>
#include <vector>

#include <common/random.hpp>
#include <common/showmsg.hpp>

#include "../clif.hpp"
#include "../itemdb.hpp"
#include "../map.hpp"
#include "../pc.hpp"
#include "../population_engine.hpp"
#include "../script.hpp"
#include "cozinha_receitas.hpp"
#include "craft.hpp"
#include "itemedit.hpp"
#include "mesa.hpp"
#include "midgard.hpp"
#include "observatory.hpp"
#include "stock.hpp"

namespace midgard {

namespace {

using namespace craft;

constexpr const char* MODULE = "cozinha";
constexpr const char* DIA = "#COZ_D";
constexpr int32 ADMIN = 99;
constexpr int32 LOTE = 100;                  ///< usos por pedido
constexpr int32 MAX_LV = 100;
constexpr int32 OWN = 1000, MAX_OWN = 300;   ///< receitas criadas: 1000 a 1299
constexpr size_t MAX_MATS = 12;
constexpr int32 STARS[] = { 10, 50, 150, 400, 1000 };   ///< pratos que deram certo para cada estrela da receita
constexpr int32 MAX_CAP = 600;               ///< teto do capricho, em ‰

constexpr struct { const char* key; int32 fallback, low, high; } KEYS[] = {
	{ "exp", 100, 10, 2000 },       // EXP de Cozinha, em %
	{ "capricho", 100, 0, 500 },    // chance de capricho, em %
	{ "queima", 1, 0, 1 },          // 0 = nada queima
	{ "pedidos", 1, 0, 1 },         // pedidos do dia
	{ "ponto_bom", 80, 0, 500 },    // capricho a mais no ponto bom, em ‰
	{ "ponto_perf", 150, 0, 500 },  // e no perfeito
	{ "ponto_lote", 20, 1, 100 },   // pratos por vez no ponto
};
int32 cfg(const char* key) {
	for (const auto& k : KEYS)
		if (std::string(k.key) == key)
			return static_cast<int32>(std::clamp<int64>(config_int(MODULE, key, k.fallback), k.low, k.high));
	return 0;
}
bool active() { return ready() && config_int(MODULE, "enabled", 1) != 0; }

// ------------------------------------------------------------------ registros da conta

int64 reg_of(const std::string& name) { return reference_uid(add_str(name.c_str()), 0); }
int64 get(const map_session_data* sd, const std::string& name) { return pc_readaccountreg(sd, reg_of(name)); }
void put(map_session_data* sd, const std::string& name, int64 v) { pc_setaccountreg(sd, reg_of(name), v); }
void bump(map_session_data* sd, const std::string& name, int64 n) {
	if (n != 0)
		put(sd, name, get(sd, name) + n);
}
std::string count_reg(int32 recipe) { return "#COZ_N" + std::to_string(recipe); }

// ------------------------------------------------------------------ nível e técnicas

/// EXP de um prato do nível `lv`. A mesma conta do docs/cozinha/gerar.py.
int64 dish_exp(int32 lv) { return std::llround(10 * std::pow(1.05, lv - 1)); }
/// Do nível `lv` para o seguinte.
int64 need_exp(int32 lv) { return std::llround((5 + 0.6 * lv) * 10 * std::pow(1.05, lv - 1)); }
/// EXP acumulada para estar no nível (1 a 100).
int64 total_exp(int32 lv) {
	static const std::array<int64, MAX_LV + 1> table = [] {
		std::array<int64, MAX_LV + 1> t{};
		for (int32 i = 2; i <= MAX_LV; ++i)
			t[i] = t[i - 1] + need_exp(i - 1);
		return t;
	}();
	return table[std::clamp(lv, 1, MAX_LV)];
}
int32 level_at(int64 exp) {
	int32 lv = 1;
	while (lv < MAX_LV && exp >= total_exp(lv + 1))
		++lv;
	return lv;
}

/// Uma técnica a cada 10 níveis.
struct s_tec {
	bool half = false, legend = false;   ///< 10: queimou, metade dos ingredientes volta; 100: o capricho sai em dobro
	int32 cap = 0, extra = 0, save = 0, exp = 0;
	explicit s_tec(int32 lv) {
		half = lv >= 10;
		cap = (lv >= 20 ? 30 : 0) + (lv >= 50 ? 50 : 0) + (lv >= 90 ? 70 : 0);   // ‰
		extra = lv >= 70 ? 20 : lv >= 30 ? 10 : 0;   // %: uma porção a mais
		save = lv >= 80 ? 20 : lv >= 40 ? 10 : 0;    // %: não gasta os ingredientes
		exp = lv >= 60 ? 15 : 0;                     // %
		legend = lv >= 100;
	}
};
int32 stars_of(int64 count) {
	return static_cast<int32>(std::count_if(std::begin(STARS), std::end(STARS), [&](int32 n) { return count >= n; }));
}

// ------------------------------------------------------------------ receitas

struct s_rec {
	bool own = false, on = true, edited = false;
	t_itemid nameid = 0, top = 0;
	int32 level = 1, exp = 100, lo = 1, hi = 1, chance = 750, zeny = 0, day = 0;
	std::string family, text;   ///< text: como está gravada; vazio = a que veio pronta
	std::vector<std::pair<t_itemid, int32>> mats;
};
std::map<int32, s_rec> g_recs;
uint32 g_seen = UINT32_MAX;

std::string key_of(int32 id) { return "r" + std::to_string(id); }

/// Põe o texto do recset (cozinha.hpp) por cima de `rec`. "" = certo; senão o motivo.
std::string parse(const std::string& text, s_rec& rec) {
	std::istringstream in(text);
	int32 item = static_cast<int32>(rec.nameid), top = static_cast<int32>(rec.top), on = 1;
	for (std::string part; std::getline(in, part, ';');) {
		const size_t cut = part.find('=');
		if (cut == std::string::npos)
			return "Pedido inválido.";
		const std::string k = part.substr(0, cut), v = part.substr(cut + 1);
		bool ok = true;
		if (k == "on") ok = number(v, 0, 1, on);
		else if (k == "i") ok = number(v, 1, INT32_MAX, item);
		else if (k == "t") ok = number(v, 0, INT32_MAX, top);
		else if (k == "n") ok = number(v, 1, MAX_LV, rec.level);
		else if (k == "e") ok = number(v, 0, 5000, rec.exp);
		else if (k == "lo") ok = number(v, 1, 999, rec.lo);
		else if (k == "hi") ok = number(v, 1, 999, rec.hi);
		else if (k == "p") ok = number(v, 1, 1000, rec.chance);
		else if (k == "z") ok = number(v, 0, 999999999, rec.zeny);
		else if (k == "d") ok = number(v, 0, 9999, rec.day);
		else if (k == "f") ok = v.size() <= 8 && v.find_first_not_of("abcdefghijklmnopqrstuvwxyz") == std::string::npos, rec.family = v;
		else if (k == "m") {
			rec.mats.clear();
			std::istringstream list(v);
			for (std::string one; ok && std::getline(list, one, ',');) {
				const size_t dot = one.find('.');
				int32 id = 0, n = 0;
				ok = dot != std::string::npos && number(one.substr(0, dot), 1, INT32_MAX, id) && number(one.substr(dot + 1), 1, 9999, n);
				if (ok && !item_db.exists(static_cast<t_itemid>(id)))
					return "Ingrediente desconhecido: " + std::to_string(id) + ".";
				if (ok && !plain_mat(static_cast<t_itemid>(id)))
					return "Arma, armadura e outros itens que não empilham não servem de ingrediente.";
				if (ok && std::any_of(rec.mats.begin(), rec.mats.end(), [&](const auto& m) { return m.first == static_cast<t_itemid>(id); }))
					return "O mesmo ingrediente está duas vezes.";
				rec.mats.emplace_back(static_cast<t_itemid>(id), n);
			}
		} else
			ok = false;
		if (!ok)
			return "Valor inválido em \"" + k + "\".";
	}
	rec.on = on != 0;
	rec.nameid = static_cast<t_itemid>(item);
	rec.top = static_cast<t_itemid>(top);
	if (!plain_mat(rec.nameid))
		return "Escolha o prato que a receita faz. Precisa ser um item que empilha.";
	if (rec.top != 0 && !plain_mat(rec.top))
		return "O prato caprichado precisa existir e empilhar.";
	if (rec.top == rec.nameid)
		return "O prato caprichado é igual ao comum. Deixe vazio para sair em dobro.";
	if (rec.mats.empty() || rec.mats.size() > MAX_MATS)
		return "Use de 1 a " + std::to_string(MAX_MATS) + " ingredientes.";
	if (rec.hi < rec.lo)
		return "A quantidade máxima é menor que a mínima.";
	if (std::any_of(rec.mats.begin(), rec.mats.end(), [&](const auto& m) { return m.first == rec.nameid || m.first == rec.top; }))
		return "O prato está na lista de ingredientes.";
	rec.edited = !rec.own;
	rec.text = text;
	return "";
}
/// Receita como veio pronta.
bool original(int32 id, s_rec& rec) {
	for (const s_cozinha_receita& r : COZINHA_RECEITAS) {
		if (r.id != id)
			continue;
		rec = {};
		rec.nameid = static_cast<t_itemid>(r.item);
		rec.top = static_cast<t_itemid>(r.top);
		rec.level = r.level;
		rec.exp = r.exp;
		rec.lo = r.lo;
		rec.hi = r.hi;
		rec.day = r.day;
		rec.family = r.family;
		for (const auto& [mat, n] : r.mats)
			rec.mats.emplace_back(static_cast<t_itemid>(mat), n);
		return true;
	}
	return false;
}
std::string text_of(const s_rec& r) {
	std::string m;
	for (const auto& [id, n] : r.mats)
		m += (m.empty() ? "" : ",") + std::to_string(id) + "." + std::to_string(n);
	return "on=1;i=" + std::to_string(r.nameid) + ";n=" + std::to_string(r.level) + ";e=" + std::to_string(r.exp) + ";lo=" + std::to_string(r.lo) + ";hi=" + std::to_string(r.hi) + ";t="
		+ std::to_string(r.top) + ";p=" + std::to_string(r.chance) + ";z=0;d=" + std::to_string(r.day) + ";f=" + r.family + ";m=" + m;
}
/// Relê as receitas quando a configuração muda.
void load_recs() {
	if (!ready() || g_seen == config_version())
		return;
	g_seen = config_version();
	g_recs.clear();
	for (const s_cozinha_receita& r : COZINHA_RECEITAS) {
		s_rec rec;
		original(r.id, rec);
		if (const std::string text = config_str(MODULE, key_of(r.id).c_str(), "x"); text != "x") {
			s_rec now = rec;
			if (const std::string why = parse(text, now); why.empty())
				rec = now;
			else
				ShowWarning("Midgard: cozinha: receita %d com mudanca invalida (%s); valendo a original.\n", r.id, why.c_str());
		}
		g_recs.emplace(r.id, std::move(rec));
	}
	for (int32 i = OWN; i < OWN + MAX_OWN; ++i) {
		const std::string text = config_str(MODULE, key_of(i).c_str(), "x");
		if (text == "x")
			continue;
		s_rec rec;
		rec.own = true;
		if (!parse(text, rec).empty())   // item excluído no editor: fica na lista do admin, fora da janela
			rec.on = false;
		rec.text = text;
		g_recs.emplace(i, std::move(rec));
	}
}
const s_rec& rec_of(int32 i) {
	static const s_rec none;
	const auto it = g_recs.find(i);
	return it == g_recs.end() ? none : it->second;
}
bool usable(int32 i) {
	const s_rec& r = rec_of(i);
	auto there = [](t_itemid id) { return plain_mat(id) && !itemedit_off(static_cast<uint32>(id)); };
	return r.nameid != 0 && r.on && there(r.nameid) && (r.top == 0 || there(r.top)) && !r.mats.empty()
		&& std::all_of(r.mats.begin(), r.mats.end(), [&](const auto& m) { return there(m.first); });
}

// ------------------------------------------------------------------ chance, capricho e média

struct s_ctx {
	map_session_data* sd;
	int32 lv;
	s_tec tec;
	bool burns;
	int32 cap_pct;
	explicit s_ctx(map_session_data* who) : sd(who), lv(cozinha_level(who)), tec(lv), burns(cfg("queima") != 0), cap_pct(cfg("capricho")) {}
	bool open(int32 i) const { return lv >= rec_of(i).level; }
	int32 stars(int32 i) const { return stars_of(get(sd, count_reg(i))); }
	t_amounts mats(int32 i, int64 uses) const {
		t_amounts out;
		for (const auto& [id, n] : rec_of(i).mats)
			out[id] += uses * n;
		return out;
	}
	/// Dar certo, em ‰: a da receita no nível dela, +25 por nível acima, +20 por estrela.
	int32 chance(int32 i) const {
		const s_rec& r = rec_of(i);
		return burns ? std::clamp(r.chance + 25 * (lv - r.level) + 20 * stars(i), 1, 1000) : 1000;
	}
	/// Caprichar, em ‰: 50, +3 por nível acima (até +150), +10 por estrela, as técnicas e o ponto certo.
	int32 caprice(int32 i, int32 ponto) const {
		const int32 base = 50 + std::clamp(3 * (lv - rec_of(i).level), 0, 150) + 10 * stars(i) + tec.cap;
		return std::clamp(base * cap_pct / 100 + (ponto == 2 ? cfg("ponto_perf") : ponto == 1 ? cfg("ponto_bom") : 0), 0, MAX_CAP);
	}
	/// Quantas porções saem no capricho, em relação ao prato comum.
	int32 mult(int32 i) const { return (rec_of(i).top != 0 ? 1 : 2) + (tec.legend ? 1 : 0); }
};
struct s_yield {
	int64 mean = 0, top = 0;   ///< unidades do prato e do caprichado por uso, ×100
};
s_yield yield_of(const s_ctx& c, int32 i) {
	const s_rec& r = rec_of(i);
	const double ok = c.chance(i) / 1000.0, cap = c.caprice(i, 0) / 1000.0, avg = (r.lo + r.hi) / 2.0, extra = c.tec.extra / 100.0;
	const double plain = ok * (1 - cap) * (avg + extra), fine = ok * cap * (avg * c.mult(i) + extra);
	s_yield y;
	y.mean = std::llround((r.top != 0 ? plain : plain + fine) * 100);
	y.top = r.top != 0 ? std::llround(fine * 100) : 0;
	return y;
}
/// Quem faz este ingrediente: receita liberada, sem zeny nem limite por dia.
int32 maker_of(const s_ctx& c, t_itemid id) {
	for (const auto& [i, r] : g_recs)
		if (r.nameid == id && r.zeny == 0 && r.day == 0 && usable(i) && c.open(i))
			return i;
	return -1;
}
/// `c` precisa viver mais que o livro.
s_livro livro_of(const s_ctx& c) {
	return {
		[&c](int32 i, int64 uses) { return c.mats(i, uses); },
		[&c](t_itemid id) { return maker_of(c, id); },
		[&c](int32 i) { return yield_of(c, i).mean; },
	};
}

// ------------------------------------------------------------------ pedidos do dia

constexpr int32 ORDERS = 3, SWAPS = 3;
struct s_order {
	int32 recipe = 0, want = 0, done = 0;
};
struct s_orders {
	int64 date = 0;
	int32 lv = 1, swaps = 0;
	bool paid = false;
	std::array<s_order, ORDERS> list;
	int64 each() const { return std::max<int64>(1, need_exp(std::min(lv, MAX_LV - 1)) / 10); }
	int64 all() const { return std::max<int64>(1, need_exp(std::min(lv, MAX_LV - 1)) * 15 / 100); }
};
void save_orders(map_session_data* sd, const s_orders& o) {
	std::string text = std::to_string(o.date) + " " + std::to_string(o.lv) + " " + std::to_string(o.swaps) + " " + (o.paid ? "1" : "0");
	for (const s_order& x : o.list)
		text += " " + std::to_string(x.recipe) + " " + std::to_string(x.want) + " " + std::to_string(x.done);
	pc_setaccountregstr(sd, reg_of("#COZ_PED$"), text.c_str());
}
/// Sorteia um pedido entre as receitas liberadas dos últimos 25 níveis; sem opção, entre todas as liberadas.
s_order draw_order(const s_ctx& c, const s_orders& o) {
	std::vector<int32> near, any;
	for (const auto& [i, r] : g_recs) {
		if (!usable(i) || !c.open(i) || r.zeny > 0 || r.day > 0 || std::any_of(o.list.begin(), o.list.end(), [&](const s_order& x) { return x.recipe == i; }))
			continue;
		any.push_back(i);
		if (r.level >= c.lv - 25)
			near.push_back(i);
	}
	const std::vector<int32>& from = near.empty() ? any : near;
	if (from.empty())
		return {};
	const int32 pick = from[rnd() % from.size()];
	const bool big = rec_of(pick).exp > 100 || rec_of(pick).mats.size() > 8;   // banquete, obra do chef e prato trabalhoso: poucos
	return { pick, big ? 3 : rnd_value<int32>(1, 3) * 5, 0 };
}
s_orders orders_of(const s_ctx& c) {
	s_orders o;
	const char* text = pc_readaccountregstr(c.sd, reg_of("#COZ_PED$"));
	std::istringstream in(text != nullptr ? text : "");
	int32 paid = 0;
	in >> o.date >> o.lv >> o.swaps >> paid;
	o.paid = paid != 0;
	for (s_order& x : o.list)
		in >> x.recipe >> x.want >> x.done;
	bool changed = false;
	if (in.fail() || o.date != today()) {
		o = {};
		o.date = today();
		o.lv = c.lv;
		changed = true;
	}
	for (s_order& x : o.list)
		if (x.recipe == 0 || (x.done < x.want && !usable(x.recipe))) {   // novo, ou a receita saiu do jogo
			x = {};
			if ((x = draw_order(c, o)).recipe != 0)
				changed = true;
		}
	if (changed)
		save_orders(c.sd, o);
	return o;
}

// ------------------------------------------------------------------ respostas

runs g_runs(MODULE);
std::map<uint32, std::pair<std::string, std::string>> g_last;   ///< pedido repetido com a mesma senha não gasta de novo

std::string list(map_session_data* sd, int32 src) {
	s_ctx c(sd);
	t_stock stock;
	for (const auto& [i, r] : g_recs)
		if (usable(i)) {
			stock[r.nameid];
			if (r.top != 0)
				stock[r.top];
			for (const auto& [id, n] : r.mats)
				stock[id];
		}
	read_stock(sd, stock, src != SRC_BAG);
	std::string out;
	for (const auto& [i, r] : g_recs) {
		if (!usable(i))
			continue;
		const s_yield y = yield_of(c, i);
		std::string mats;
		for (const auto& [id, n] : r.mats)
			mats += (mats.empty() ? "[" : ",[") + std::to_string(id) + "," + std::to_string(n) + "]";
		out += out.empty() ? "[" : ",[";
		for (const int64 v : { static_cast<int64>(i), static_cast<int64>(r.nameid), static_cast<int64>(r.level), dish_exp(r.level) * r.exp / 100, static_cast<int64>(c.chance(i)), static_cast<int64>(c.caprice(i, 0)),
				 y.mean, static_cast<int64>(r.lo), static_cast<int64>(r.hi), static_cast<int64>(r.top), y.top, get(sd, count_reg(i)) })
			out += std::to_string(v) + ",";
		out += "\"" + r.family + "\"," + std::to_string(r.zeny) + ",[" + std::to_string(r.day) + "," + std::to_string(r.day > 0 ? used_today(sd, DIA, i) : 0) + "]," + (r.own ? "1" : "0") + ",[" + mats + "]]";
	}
	t_amounts bag;
	for (const auto& [id, s] : stock)
		if (s.bag > 0)
			bag[id] = s.bag;
	for (auto it = stock.begin(); it != stock.end();)
		it = it->second.kafra() > 0 ? std::next(it) : stock.erase(it);
	std::string conf, ped;
	for (const auto& k : KEYS)
		conf += std::string(conf.empty() ? "\"" : ",\"") + k.key + "\":" + std::to_string(cfg(k.key));
	if (cfg("pedidos") != 0) {
		const s_orders o = orders_of(c);
		for (const s_order& x : o.list)
			if (x.recipe != 0)
				ped += (ped.empty() ? "[" : ",[") + std::to_string(x.recipe) + "," + std::to_string(x.want) + "," + std::to_string(x.done) + "]";
		ped = "{\"l\":[" + ped + "],\"xp\":" + std::to_string(o.each()) + ",\"all\":" + std::to_string(o.all()) + ",\"swap\":" + std::to_string(SWAPS - o.swaps) + "}";
	} else
		ped = "null";
	const int64 exp = get(sd, "#COZ_EXP");
	const s_tec& t = c.tec;
	return "ok|{\"exp\":" + std::to_string(exp) + ",\"lv\":" + std::to_string(c.lv) + ",\"next\":[" + std::to_string(exp - total_exp(c.lv)) + "," + std::to_string(c.lv < MAX_LV ? need_exp(c.lv) : 0) + "],\"max\":"
		+ std::to_string(MAX_LV) + ",\"admin\":" + (pc_get_group_level(sd) >= ADMIN ? "1" : "0") + ",\"zeny\":" + std::to_string(sd->status.zeny) + ",\"weight\":[" + std::to_string(sd->weight) + ","
		+ std::to_string(sd->max_weight) + "],\"free\":" + std::to_string(pc_inventoryblank(sd)) + ",\"cfg\":{" + conf + "},\"tot\":[" + std::to_string(get(sd, "#COZ_TOT")) + ","
		+ std::to_string(get(sd, "#COZ_CAP")) + "," + std::to_string(get(sd, "#COZ_QUE")) + "],\"tec\":[" + (t.half ? "1," : "0,") + std::to_string(t.cap) + "," + std::to_string(t.extra) + ","
		+ std::to_string(t.save) + "," + std::to_string(t.exp) + (t.legend ? ",1]" : ",0]") + ",\"r\":[" + out + "],\"bag\":" + pairs(bag) + ",\"kafra\":" + stock_json(stock) + ",\"ped\":" + ped + ",\"mesa\":\"" + mesa_text(*sd) + "\"}";
}

/// Motivo de não poder fazer esta receita; vazio = pode.
std::string refusal(const s_ctx& c, int32 i) {
	if (!usable(i))
		return "Receita desconhecida.";
	return c.open(i) ? "" : "Precisa do nível " + std::to_string(rec_of(i).level) + " de Cozinha.";
}

bool read_request(std::istringstream& in, int32& recipe, int64& uses, int32& src, int32& chain) {
	in >> recipe >> uses >> src >> chain;
	src = src == SRC_BAG_FIRST || src == SRC_KAFRA_FIRST ? src : SRC_BAG;
	return !in.fail() && uses >= 1 && uses <= MAX_USOS;
}

std::string plan(map_session_data* sd, std::istringstream& in) {
	int32 recipe = -1, src = SRC_BAG, chain = 0;
	int64 uses = 0;
	if (!read_request(in, recipe, uses, src, chain))
		return "err|Quantidade inválida.";
	if (!usable(recipe))
		return "err|Receita desconhecida.";
	const s_ctx c(sd);
	const s_livro book = livro_of(c);
	t_stock stock;
	closure(book, recipe, chain != 0, stock);
	read_stock(sd, stock, src != SRC_BAG);
	const s_plan p = plan_of(book, stock, recipe, uses, chain != 0);
	std::string steps;
	for (const s_step& s : p.steps)
		steps += (steps.empty() ? "[" : ",[") + std::to_string(s.recipe) + "," + std::to_string(s.uses) + "," + std::to_string(s.uses * yield_of(c, s.recipe).mean) + "]";
	return "ok|{\"steps\":[" + steps + "],\"use\":" + pairs(p.use) + ",\"lack\":" + pairs(p.lack) + ",\"max\":" + std::to_string(most(book, stock, recipe, chain != 0, MAX_USOS)) + ",\"why\":\""
		+ refusal(c, recipe) + "\"}";
}

/// O que aconteceu em `n` usos: sorteado antes de tirar os ingredientes, porque as técnicas mudam quanto se gasta.
struct s_roll {
	int64 ok = 0, caps = 0, burnt = 0, saved = 0;
	t_amounts out, use;
};
s_roll roll(const s_ctx& c, int32 i, int64 n, int32 ponto) {
	const s_rec& r = rec_of(i);
	const uint32 chance = c.chance(i), cap = c.caprice(i, ponto);
	s_roll x;
	for (int64 k = 0; k < n; ++k) {
		if (rnd() % 1000 >= chance) {
			++x.burnt;
			continue;
		}
		++x.ok;
		int32 amount = rnd_value(r.lo, r.hi);
		t_itemid id = r.nameid;
		if (rnd() % 1000 < cap) {
			++x.caps;
			amount *= c.mult(i);
			id = r.top != 0 ? r.top : id;
		}
		if (static_cast<int32>(rnd() % 100) < c.tec.extra)
			++amount;
		x.out[id] += amount;
		if (static_cast<int32>(rnd() % 100) < c.tec.save)
			++x.saved;
	}
	for (const auto& [id, need] : r.mats)
		if (const int64 q = need * (x.ok - x.saved) + (c.tec.half ? (need * x.burnt + 1) / 2 : need * x.burnt); q > 0)
			x.use[id] = q;
	return x;
}

std::string make(map_session_data* sd, std::istringstream& in) {
	int32 recipe = -1, src = SRC_BAG, chain = 0, ponto = 0;
	int64 uses = 0;
	std::string key;
	if (!read_request(in, recipe, uses, src, chain) || !(in >> ponto >> key) || key.size() > 24 || ponto < 0 || ponto > 2)
		return "err|Pedido inválido.";
	if (ponto > 0 && uses > cfg("ponto_lote"))
		return "err|No ponto certo, até " + std::to_string(cfg("ponto_lote")) + " pratos por vez. Nada foi gasto.";
	auto& last = g_last[sd->status.char_id];
	if (last.first == key)
		return last.second;
	const int32 was = cozinha_level(sd);
	if (const std::string why = refusal(s_ctx(sd), recipe); !why.empty())
		return "err|" + why + " Nada foi gasto.";
	const bool kafra = src != SRC_BAG;
	t_stock stock;
	{
		const s_ctx c(sd);
		closure(livro_of(c), recipe, chain != 0, stock);
	}
	read_stock(sd, stock, kafra);
	std::string done, stop, why, first, star, ped;
	t_amounts made, spent, &mine = g_runs.of(sd->status.char_id, key);
	int64 paid = 0, gained = 0;
	for (int32 budget = LOTE; stop.empty();) {
		if (kafra && kafra_busy(sd)) {   // as páginas fora da memória não contam agora: esperar, não dizer que falta
			stop = "wait";
			break;
		}
		if (uses <= 0) {
			stop = "done";
			break;
		}
		if (budget <= 0) {
			stop = "batch";
			break;
		}
		const s_ctx c(sd);   // o nível pode subir no meio
		const s_livro book = livro_of(c);
		s_plan p = plan_of(book, stock, recipe, uses, chain != 0);
		if (!p.lack.empty()) {
			const int64 some = most(book, stock, recipe, chain != 0, uses);
			if (some <= 0) {
				p = plan_of(book, stock, recipe, 1, chain != 0);
				stop = "lack";
				why = p.lack.empty() ? "" : std::to_string(p.lack.begin()->first);
				break;
			}
			p = plan_of(book, stock, recipe, some, chain != 0);
		}
		const s_step step = p.steps.front();
		const s_rec& r = rec_of(step.recipe);
		int64 n = std::min<int64>(step.uses, budget);
		if (r.day > 0) {
			n = std::min<int64>(n, r.day - used_today(sd, DIA, step.recipe));
			if (n <= 0) {
				stop = "day";
				break;
			}
		}
		if (r.zeny > 0) {
			n = std::min<int64>(n, sd->status.zeny / r.zeny);
			if (n <= 0) {
				stop = "zeny";
				break;
			}
		}
		s_roll x;
		for (; n > 0; n /= 2) {
			x = roll(c, step.recipe, n, step.recipe == recipe ? ponto : 0);
			if (fits(sd, x.out, freed_weight(stock, x.use, src)))
				break;
		}
		if (n <= 0) {
			stop = "full";
			break;
		}
		std::string from;
		bool ok = true;
		for (const auto& [id, need] : x.use) {
			t_taken taken;
			ok = take_stock(sd, id, need, src, LOG_TYPE_PRODUCE, taken);
			from += (from.empty() ? "[" : ",[") + std::to_string(id) + "," + taken_json(taken) + "]";
			spent[id] += need;
			if (!ok)
				break;
			obs_workshop(*sd, "material", "cooking", std::to_string(id), 1, -need);
		}
		if (!ok) {   // a Kafra mudou no meio (outro módulo): o log do servidor diz o que saiu
			stop = "busy";
			break;
		}
		if (r.zeny > 0) {
			const zeny_source_scope source("cooking");
			pc_payzeny(sd, static_cast<int32>(n * r.zeny), LOG_TYPE_CONSUME);   // coube no zeny logo acima
			paid += n * r.zeny;
		}
		if (r.day > 0)
			add_today(sd, DIA, step.recipe, n);
		std::vector<item> out;
		for (const auto& [id, amount] : x.out) {
			item it = {};
			it.nameid = id;
			it.identify = 1;
			it.amount = static_cast<int16>(amount);
			out.push_back(it);
			made[id] += amount;
			if (step.recipe == recipe)
				mine[id] += amount;
		}
		deliver(sd, out, MODULE);
		// EXP: 100% o prato, 150% o caprichado, 25% o que queimou; 5 pratos de bônus na primeira vez
		const int64 each = dish_exp(r.level) * r.exp / 100, before = get(sd, count_reg(step.recipe));
		int64 xp = each * ((x.ok - x.caps) * 100 + x.caps * 150 + x.burnt * 25) / 100;
		if (step.recipe == recipe && ponto > 0)
			xp += xp * (ponto == 2 ? 25 : 10) / 100;
		if (before == 0 && x.ok > 0) {
			xp += each * 5;
			first += (first.empty() ? "" : ",") + std::to_string(step.recipe);
		}
		xp += xp * c.tec.exp / 100;
		bump(sd, count_reg(step.recipe), x.ok);
		if (const int32 now = stars_of(before + x.ok); now > stars_of(before))
			star += (star.empty() ? "[" : ",[") + std::to_string(step.recipe) + "," + std::to_string(now) + "]";
		bump(sd, "#COZ_TOT", x.ok);
		bump(sd, "#COZ_CAP", x.caps);
		bump(sd, "#COZ_QUE", x.burnt);
		if (cfg("pedidos") != 0 && x.ok > 0) {
			s_orders o = orders_of(c);
			bool changed = false;
			for (int32 k = 0; k < ORDERS; ++k) {
				s_order& q = o.list[k];
				if (q.recipe != step.recipe || q.done >= q.want)
					continue;
				changed = true;
				q.done = static_cast<int32>(std::min<int64>(q.want, q.done + x.ok));
				if (q.done >= q.want) {
					xp += o.each();
					ped += (ped.empty() ? "" : ",") + std::to_string(k);
				}
			}
			if (changed && !o.paid && std::all_of(o.list.begin(), o.list.end(), [](const s_order& q) { return q.recipe != 0 && q.done >= q.want; })) {
				o.paid = true;
				xp += o.all();
				ped += ",3";
			}
			if (changed)
				save_orders(sd, o);
		}
		xp = std::max<int64>(xp > 0 ? 1 : 0, xp * cfg("exp") / 100);
		bump(sd, "#COZ_EXP", xp);
		gained += xp;
		const auto plain = x.out.find(r.nameid);
		const int64 got = plain == x.out.end() ? 0 : plain->second;
		obs_workshop(*sd, "workshop", "cooking", std::to_string(r.nameid), n, got);
		done += (done.empty() ? "[" : ",[") + std::to_string(step.recipe) + "," + std::to_string(n) + "," + std::to_string(got) + ",[" + from + "],[" + std::to_string(x.ok) + "," + std::to_string(x.caps) + ","
			+ std::to_string(x.burnt) + "," + std::to_string(x.saved) + "]]";
		budget -= static_cast<int32>(n);
		if (step.recipe == recipe)
			uses -= n;
		read_stock(sd, stock, kafra);
	}
	if (!done.empty()) {
		s_event e;
		e.operation_id = new_operation_id(MODULE, sd->status.char_id);
		e.event_type = "cooking.make";
		e.source = MODULE;
		fill_actor(e, sd);
		e.payload = "{\"r\":" + std::to_string(recipe) + ",\"use\":" + pairs(spent) + ",\"zeny\":" + std::to_string(paid) + ",\"made\":" + pairs(made) + ",\"xp\":" + std::to_string(gained) + "}";
		value_save(sd, std::move(e));
	}
	last = { key, "ok|{\"a\":[" + done + "],\"made\":" + pairs(made) + ",\"left\":" + std::to_string(uses) + ",\"stop\":\"" + stop + "\",\"why\":\"" + why + "\",\"xp\":" + std::to_string(gained) + ",\"lv\":["
		+ std::to_string(was) + "," + std::to_string(cozinha_level(sd)) + "],\"first\":[" + first + "],\"star\":[" + star + "],\"ped\":[" + ped + "]}" };
	return last.second;
}

std::string swap_order(map_session_data* sd, std::istringstream& in) {
	int32 k = -1;
	in >> k;
	if (in.fail() || k < 0 || k >= ORDERS || cfg("pedidos") == 0)
		return "err|Pedido inválido.";
	const s_ctx c(sd);
	s_orders o = orders_of(c);
	if (o.list[k].done >= o.list[k].want)
		return "err|Esse pedido já foi entregue.";
	if (o.swaps >= SWAPS)
		return "err|As trocas de hoje acabaram. Pedidos novos à meia-noite.";
	const s_order now = draw_order(c, o);
	if (now.recipe == 0)
		return "err|Não há outra receita liberada para trocar.";
	o.list[k] = now;
	++o.swaps;
	save_orders(sd, o);
	return "ok|1";
}

// ------------------------------------------------------------------ administração

std::string settings() {
	std::string now, def, low, high;
	for (const auto& k : KEYS) {
		const std::string name = std::string(now.empty() ? "\"" : ",\"") + k.key + "\":";
		now += name + std::to_string(cfg(k.key));
		def += name + std::to_string(k.fallback);
		low += name + std::to_string(k.low);
		high += name + std::to_string(k.high);
	}
	return "ok|{\"now\":{" + now + "},\"def\":{" + def + "},\"low\":{" + low + "},\"high\":{" + high + "}}";
}
std::string change_settings(map_session_data* sd, std::istringstream& in) {
	std::string text;
	in >> text;
	std::vector<std::pair<const char*, int32>> list;
	std::istringstream parts(text);
	for (std::string part; std::getline(parts, part, ',');) {
		const size_t cut = part.find('=');
		const std::string key = part.substr(0, cut);
		const auto k = std::find_if(std::begin(KEYS), std::end(KEYS), [&](const auto& it) { return key == it.key; });
		int32 n = 0;
		if (k == std::end(KEYS) || cut == std::string::npos)
			return "err|Ajuste inválido. Nada foi salvo.";
		if (!number(part.substr(cut + 1), k->low, k->high, n))
			return "err|" + key + ": use de " + std::to_string(k->low) + " a " + std::to_string(k->high) + ". Nada foi salvo.";
		list.emplace_back(k->key, n);
	}
	if (list.empty())
		return "err|Nenhum ajuste.";
	const std::string by = "gm:" + std::to_string(sd->status.char_id);
	bool ok = true;
	for (const auto& [key, n] : list)
		if (cfg(key) != n)
			ok = set_config_int(MODULE, key, n, by.c_str()) && ok;
	return ok ? settings() : "err|Não consegui gravar todos os valores; veja o log do servidor.";
}
std::string set_level(map_session_data* sd, std::istringstream& in) {
	int32 lv = 0;
	in >> lv;
	if (in.fail() || lv < 1 || lv > MAX_LV)
		return "err|Use um nível de 1 a " + std::to_string(MAX_LV) + ".";
	put(sd, "#COZ_EXP", total_exp(lv));
	return "ok|1";
}
std::string admin_list() {
	std::string own, game;
	for (const auto& [i, r] : g_recs) {
		if (r.own) {
			own += (own.empty() ? "[" : ",[") + std::to_string(i) + ",\"" + json_esc(r.text.c_str()) + "\"]";
			continue;
		}
		s_rec begin;
		original(i, begin);
		game += (game.empty() ? "[" : ",[") + std::to_string(i) + ",\"" + text_of(begin) + "\",\"" + json_esc(r.text.c_str()) + "\"]";
	}
	return "ok|{\"own\":[" + own + "],\"game\":[" + game + "]}";
}
std::string write_rec(map_session_data* sd, int32 id, const std::string& text) {
	if (!set_config_str(MODULE, key_of(id).c_str(), text, ("gm:" + std::to_string(sd->status.char_id)).c_str()))
		return "err|Não consegui gravar; veja o log do servidor.";
	load_recs();
	tell_all("@@event cozinha receitas");
	return "ok|" + std::to_string(id);
}
std::string admin_set(map_session_data* sd, std::istringstream& in) {
	int32 id = -1;
	std::string text;
	in >> id >> text;
	if (in.fail() || text.size() > 1000)
		return "err|Pedido inválido.";
	s_rec rec;
	if (id == 0 || id >= OWN) {
		rec.own = true;
		if (id != 0 && !rec_of(id).own)
			return "err|Essa receita não existe mais.";
	} else if (!original(id, rec))
		return "err|Essa receita não existe.";
	if (const std::string why = parse(text, rec); !why.empty())
		return "err|" + why;
	if (id == 0) {   // o número de uma receita excluída não volta: a maestria e o histórico são dela
		for (int32 i = OWN; i < OWN + MAX_OWN && id == 0; ++i)
			if (config_str(MODULE, key_of(i).c_str(), "-") == "-")
				id = i;
		if (id == 0)
			return "err|Já foram criadas " + std::to_string(MAX_OWN) + " receitas, o máximo.";
	}
	return write_rec(sd, id, text);
}
std::string admin_del(map_session_data* sd, std::istringstream& in) {
	int32 id = -1;
	in >> id;
	if (in.fail() || !g_recs.count(id) || rec_of(id).text.empty())
		return "err|Nada para desfazer nessa receita.";
	return write_rec(sd, id, "x");
}
std::string admin_hist(std::istringstream& in) {
	int32 id = -1;
	in >> id;
	return in.fail() || id < 0 || id >= OWN + MAX_OWN ? "err|Pedido inválido." : history(MODULE, key_of(id));
}

}  // namespace

int32 cozinha_level(const map_session_data* sd) {
	return level_at(get(sd, "#COZ_EXP"));
}

void cozinha_init() {
	load_recs();
}
void cozinha_final() {
	g_last.clear();
	g_runs.clear();
}

int32 cozinha_ui(const int32 fd, map_session_data* sd, const char* message) {
	if (sd == nullptr || message == nullptr)
		return -1;
	std::istringstream in(message);
	std::string req, verb, out;
	in >> req >> verb;
	if (in.fail() || req.size() > 15 || req.find_first_not_of("0123456789") != std::string::npos)
		return -1;
	load_recs();
	const bool gm = pc_get_group_level(sd) >= ADMIN;
	if (!active())
		out = "err|A Cozinha está desligada. Ligue com @midgard enable cozinha.";
	else if (!sd->vars_ok || population_engine_is_population_pc(sd->id))
		out = "err|Personagem ainda carregando.";
	else if (verb == "list")
		out = list(sd, read_source(in));
	else if (verb == "plan")
		out = plan(sd, in);
	else if (verb == "mesa")
		out = "ok|\"" + mesa_text(*sd) + "\"";
	else if (verb == "troca")
		out = swap_order(sd, in);
	else if (verb == "cfg" || verb == "cfgset" || verb == "nivel" || verb.rfind("rec", 0) == 0)
		out = !gm ? "err|Só para administradores." : verb == "cfg" ? settings() : verb == "cfgset" ? change_settings(sd, in) : verb == "nivel" ? set_level(sd, in) : verb == "rec" ? admin_list()
			: verb == "recset" ? admin_set(sd, in) : verb == "recdel" ? admin_del(sd, in) : verb == "rechist" ? admin_hist(in) : "err|Pedido desconhecido.";
	else if (verb != "make" && verb != "guardar")
		out = "err|Pedido desconhecido.";
	else if (pc_cant_act(sd) || pc_isdead(sd) || sd->mail.item[0].nameid != 0)
		out = "err|Feche loja, troca, correio ou conversa com NPC. Nada foi gasto.";
	else
		out = verb == "make" ? make(sd, in) : g_runs.store(sd, in);
	ui_reply(fd, req.c_str(), out);
	return 0;
}

std::vector<s_prato> cozinha_pratos() {
	std::vector<s_prato> out;
	if (config_int("cozinha", "enabled", 1) == 0)
		return out;
	for (const auto& [id, r] : g_recs) {
		if (!r.on || r.nameid == 0)
			continue;
		s_prato p{ r.nameid, {} };
		for (const auto& [mat, qty] : r.mats)
			p.need.emplace_back(mat, static_cast<uint32>(qty));
		out.push_back(p);
		if (r.top != 0) {  // o prato caprichado sai da mesma receita
			p.item = r.top;
			out.push_back(std::move(p));
		}
	}
	return out;
}

}  // namespace midgard
