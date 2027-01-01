// Midgard -- em que caixas do jogo cada item já vem. Ver caixas_jogo.hpp.

#include "caixas_jogo.hpp"

#include <algorithm>
#include <cctype>
#include <cstdlib>
#include <fstream>
#include <future>
#include <iterator>
#include <regex>
#include <unordered_map>

#include <common/showmsg.hpp>

#include "../itemdb.hpp"
#include "../map.hpp"
#include "../mob.hpp"
#include "../npc.hpp"
#include "../script.hpp"
#include "banco.hpp"
#include "itemedit.hpp"

extern std::vector<std::string> npc_src_files;  // npc.cpp: os arquivos que o servidor carregou

namespace midgard {

namespace {

/// O que um script entrega, só pelo texto: números e nomes dos `getitem`, e os grupos IG_*.
struct s_achado {
	std::set<uint32> ids;
	std::set<std::string> names, groups;
};

bool word_char(char c) { return std::isalnum(static_cast<unsigned char>(c)) || c == '_' || c == '@' || c == '.' || c == '$'; }

const std::set<std::string>& give_words() {
	static const std::set<std::string> w = { "getitem", "getitem2", "getitem3", "getitem4", "getitembound", "getitembound2", "getitembound3", "getitembound4",
		"getnameditem", "rentitem", "rentitem2", "rentitem3", "rentitem4", "getrandomoptgroupitem" };
	return w;
}

/// Uma passada pelo texto. Item escolhido por variável (`getitem .@id`): valem os números dos setarray do mesmo script.
void scan(const std::string& t, s_achado& out) {
	bool variable = false;
	std::set<uint32> arrays;
	const size_t n = t.size();
	for (size_t i = 0; i < n;) {
		const char c = t[i];
		if (c == '/' && i + 1 < n && t[i + 1] == '/') {
			while (i < n && t[i] != '\n')
				++i;
			continue;
		}
		if (c == '/' && i + 1 < n && t[i + 1] == '*') {
			const size_t e = t.find("*/", i + 2);
			i = e == std::string::npos ? n : e + 2;
			continue;
		}
		if (c == '"') {
			for (++i; i < n && t[i] != '"' && t[i] != '\n'; ++i)
				if (t[i] == '\\')
					++i;
			++i;
			continue;
		}
		if (!word_char(c)) {
			++i;
			continue;
		}
		size_t e = i;
		while (e < n && word_char(t[e]))
			++e;
		const std::string w = t.substr(i, e - i);
		i = e;
		if (w.compare(0, 3, "IG_") == 0)
			out.groups.insert(w);
		else if (w == "setarray") {
			const size_t end = std::min(t.find(';', i), n);
			for (size_t p = i; p < end;) {
				if (!word_char(t[p])) {
					++p;
					continue;
				}
				size_t q = p;
				bool digits = true;
				for (; q < end && word_char(t[q]); ++q)
					digits = digits && std::isdigit(static_cast<unsigned char>(t[q]));
				if (digits && q - p >= 3 && q - p <= 7)
					arrays.insert(static_cast<uint32>(std::strtoul(t.substr(p, q - p).c_str(), nullptr, 10)));
				p = q;
			}
		} else if (give_words().count(w) != 0) {
			while (i < n && (t[i] == ' ' || t[i] == '\t' || t[i] == '('))
				++i;
			if (i < n && t[i] == '"') {
				const size_t q = t.find('"', i + 1);
				if (q != std::string::npos && q - i < 60)
					out.names.insert(t.substr(i + 1, q - i - 1));
				continue;
			}
			size_t q = i;
			bool digits = true;
			for (; q < n && word_char(t[q]); ++q)
				digits = digits && std::isdigit(static_cast<unsigned char>(t[q]));
			if (q == i)
				variable = true;
			else if (digits)
				out.ids.insert(static_cast<uint32>(std::strtoul(t.substr(i, q - i).c_str(), nullptr, 10)));
			else if (std::isalpha(static_cast<unsigned char>(t[i])) && t.compare(i, 3, "IG_") != 0 && t[q] != '(' && t[q] != '[')
				out.names.insert(t.substr(i, q - i));   // constante com o AegisName; variável temporária começa com . ou @
			else
				variable = true;
		}
	}
	if (variable)
		out.ids.insert(arrays.begin(), arrays.end());
}

void group_items(const std::string& name, std::set<uint32>& out) {
	int64 v = 0;
	if (!script_get_constant(name.c_str(), &v))
		return;
	const std::shared_ptr<s_item_group_db> g = itemdb_group.find(static_cast<uint16>(v));
	if (g == nullptr)
		return;
	for (const auto& [sub, r] : g->random)
		for (const auto& [i, e] : r->data)
			if (e != nullptr)
				out.insert(e->nameid);
}
/// Números, nomes e grupos achados -> itens que existem.
void resolve(const s_achado& a, std::set<uint32>& out) {
	for (const uint32 id : a.ids)
		if (item_db.find(id) != nullptr)
			out.insert(id);
	for (const std::string& s : a.names)
		if (const std::shared_ptr<item_data> d = item_db.search_aegisname(s.c_str()); d != nullptr)
			out.insert(d->nameid);
	for (const std::string& g : a.groups)
		group_items(g, out);
}

bool box_type(const item_data& d) {
	return d.type == IT_USABLE || d.type == IT_CASH || d.type == IT_DELAYCONSUME || d.type == IT_HEALING || d.type == IT_ETC;
}

std::map<uint32, std::vector<uint32>> g_boxes;
bool g_dirty = true;
std::future<s_achado> g_npc_scan;
s_achado g_npc;

std::set<uint32> g_shop;  // preenchido pelo map_foreachnpc
int32 shop_items(npc_data* nd, va_list) {
	if (nd->subtype == NPCTYPE_SHOP || nd->subtype == NPCTYPE_CASHSHOP || nd->subtype == NPCTYPE_ITEMSHOP || nd->subtype == NPCTYPE_POINTSHOP || nd->subtype == NPCTYPE_MARKETSHOP)
		for (uint16 i = 0; i < nd->u.shop.count; ++i)
			g_shop.insert(nd->u.shop.shop_item[i].nameid);
	return 0;
}

}  // namespace

void caixas_jogo_init() {
	g_dirty = true;
	// só arquivo e texto: nada do servidor é tocado no thread
	g_npc_scan = std::async(std::launch::async, [files = npc_src_files]() {
		s_achado all;
		for (const std::string& f : files) {
			std::ifstream in(f, std::ios::binary);
			if (in)
				scan(std::string(std::istreambuf_iterator<char>(in), std::istreambuf_iterator<char>()), all);
		}
		return all;
	});
}

void caixas_jogo_final() {
	if (g_npc_scan.valid())
		g_npc_scan.wait();
	g_npc_scan = {};
	g_npc = {};
	g_boxes.clear();
	g_dirty = true;
}

namespace {
/// Lê (de novo) o que um item entrega.
void read_item(uint32 id, const item_data& d) {
	std::set<uint32> got;
	if (box_type(d)) {
		if (const std::string text = itemedit_script(id); !text.empty()) {
			s_achado a;
			scan(text, a);
			resolve(a, got);
		}
		if (const std::shared_ptr<s_item_package> p = item_package_db.find(id); p != nullptr)
			for (const auto& [g, grp] : p->groups)
				for (const auto& [i, e] : grp->items)
					got.insert(i);
		got.erase(id);
	}
	if (got.empty())
		g_boxes.erase(id);
	else
		g_boxes[id].assign(got.begin(), got.end());
}
}  // namespace

void caixas_jogo_changed(uint32 id) {
	banco_changed();
	if (id == 0)
		g_dirty = true;
	if (g_dirty)
		return;
	if (const std::shared_ptr<item_data> d = item_db.find(id); d != nullptr)
		read_item(id, *d);
	else
		g_boxes.erase(id);
}

const std::map<uint32, std::vector<uint32>>& caixas_jogo_lista() {
	if (!g_dirty)
		return g_boxes;
	g_dirty = false;
	g_boxes.clear();
	for (const auto& [id, d] : item_db)
		if (d != nullptr)
			read_item(id, *d);
	return g_boxes;
}

namespace {
/// Sem comentários e com um espaço só entre as palavras.
std::string plain(const std::string& t) {
	std::string o;
	for (size_t i = 0; i < t.size(); ++i) {
		if (t[i] == '/' && i + 1 < t.size() && t[i + 1] == '/') {
			while (i < t.size() && t[i] != '\n')
				++i;
			o += ' ';
		} else if (t[i] == '/' && i + 1 < t.size() && t[i + 1] == '*') {
			const size_t e = t.find("*/", i + 2);
			i = e == std::string::npos ? t.size() : e + 1;
			o += ' ';
		} else
			o += std::isspace(static_cast<unsigned char>(t[i])) ? ' ' : t[i];
	}
	std::string r;
	for (const char c : o)
		if (c != ' ' || (!r.empty() && r.back() != ' '))
			r += c;
	while (!r.empty() && r.back() == ' ')
		r.pop_back();
	return r;
}
}  // namespace

namespace {
/// O sorteio de um texto de script. `sure` != nullptr = aceita antes dele itens garantidos (`getitem 1001070,1;`), que vão para lá.
std::string read_draw(const std::string& text, std::vector<s_jogo_row>& out, std::vector<s_jogo_row>* sure) {
	out.clear();
	std::string s = plain(text);
	const auto add = [&out, sure](uint32 item, int64 weight, int32 qty) -> std::string {
		const std::shared_ptr<item_data> d = item_db.find(item);
		if (d == nullptr)
			return "tem item que não existe no servidor";
		if (qty < 1 || qty > 1000 || (sure == nullptr && qty > 1 && !itemdb_isstackable2(d.get())))
			return "tem quantidade que a lista não aceita";
		if (weight <= 0)
			return "";
		for (s_jogo_row& r : out)
			if (r.item == item) {
				if (r.qty != qty)
					return "repete um item com quantidades diferentes";
				r.weight += static_cast<int32>(weight);
				return "";
			}
		out.push_back({ item, static_cast<int32>(std::min<int64>(weight, 1000000)), qty });
		return "";
	};
	const auto item_of = [](const std::string& t) -> uint32 {
		if (std::all_of(t.begin(), t.end(), [](unsigned char c) { return std::isdigit(c); }))
			return static_cast<uint32>(std::strtoul(t.c_str(), nullptr, 10));
		const std::string name = t[0] == '"' ? t.substr(1, t.size() - 2) : t;
		const std::shared_ptr<item_data> d = item_db.search_aegisname(name.c_str());
		return d != nullptr ? d->nameid : 0;
	};
	static const std::string ITEM = R"re(getitem ?\(? ?(\w+|"[^"]+") ?(?:, ?(\d+))? ?\)? ?; ?)re";
	static const std::regex GROUP(R"re((getgroupitem|getrandgroupitem) ?\( ?(IG_\w+) ?(, ?\w+ ?)?\) ?;)re"), ONE(ITEM),
		RAND(R"re(\.@(\w+) ?= ?rand ?\( ?(\d+) ?\) ?; ?)re"), BRANCH(R"re((?:else )?if ?\( ?\.@(\w+) ?< ?(\d+) ?\) ?)re" + ITEM), LAST("else " + ITEM);
	std::smatch m;
	std::string e;
	if (std::regex_match(s, m, GROUP)) {
		int64 v = 0;
		const std::shared_ptr<s_item_group_db> g = script_get_constant(m[2].str().c_str(), &v) ? itemdb_group.find(static_cast<uint16>(v)) : nullptr;
		if (g == nullptr || g->random.empty())
			return "usa um grupo de itens que não existe";
		if (g->random.size() > 1)
			return "dá mais de um item por abertura";
		if (m[1].str() == "getrandgroupitem" && m[3].matched)
			return "tem um sorteio que ainda não sei ler";
		const auto& r = *g->random.begin()->second;
		if (sure != nullptr && r.algorithm == GROUP_ALGORITHM_ALL && m[1].str() == "getgroupitem" && std::all_of(r.data.begin(), r.data.end(), [](const auto& x) {
				return x.second->duration == 0 && x.second->bound == 0 && x.second->refineMaximum == 0 && x.second->randomOptionGroup == nullptr && x.second->maximumEnchantgrade == 0; })) {
			for (const auto& [i, x] : r.data)   // dá todos de uma vez
				sure->push_back({ static_cast<uint32>(x->nameid), 0, x->amount });
			return "";
		}
		if (r.algorithm == GROUP_ALGORITHM_DROP || (r.algorithm == GROUP_ALGORITHM_ALL && r.data.size() > 1 && m[1].str() == "getgroupitem"))
			return "dá mais de um item por abertura";
		for (const auto& [i, x] : r.data) {
			if (x->duration != 0 || x->bound != 0 || x->refineMinimum != 0 || x->refineMaximum != 0 || x->randomOptionGroup != nullptr || x->minimumEnchantgrade != 0
				|| x->maximumEnchantgrade != 0 || x->isNamed)
				return "tem item alugado, preso à conta, refinado ou com bônus sorteado";
			if (!(e = add(x->nameid, r.algorithm == GROUP_ALGORITHM_ALL ? 1000 : x->rate, x->amount)).empty())
				return e;
		}
		return out.empty() ? "não tem itens" : "";
	}
	if (sure != nullptr) {
		auto p = s.cbegin();
		for (; std::regex_search(p, s.cend(), m, ONE, std::regex_constants::match_continuous); p = m[0].second) {
			const uint32 item = item_of(m[1]);
			if (item_db.find(item) == nullptr)
				return "tem item que não existe no servidor";
			sure->push_back({ item, 0, m[2].matched ? std::atoi(m[2].str().c_str()) : 1 });
		}
		s.erase(s.cbegin(), p);
		if (s.empty())
			return "";
	}
	if (std::regex_match(s, m, ONE))
		return add(item_of(m[1]), 1000, m[2].matched ? std::atoi(m[2].str().c_str()) : 1);
	auto p = s.cbegin();
	const auto next = [&](const std::regex& re) {
		if (!std::regex_search(p, s.cend(), m, re, std::regex_constants::match_continuous))
			return false;
		p = m[0].second;
		return true;
	};
	const std::string odd = std::regex_search(s, ONE) || s.find("groupitem") != std::string::npos ? "dá mais de um item ou tem um sorteio que ainda não sei ler" : "não tem itens no script";
	if (!next(RAND))
		return odd;
	const std::string var = m[1];
	const int64 total = std::atoll(m[2].str().c_str());
	int64 from = 0;
	while (next(BRANCH)) {
		const int64 to = std::atoll(m[2].str().c_str());
		if (m[1].str() != var || to <= from || to > total)
			return odd;
		if (!(e = add(item_of(m[3]), to - from, m[4].matched ? std::atoi(m[4].str().c_str()) : 1)).empty())
			return e;
		from = to;
	}
	if (from == 0 || !next(LAST))
		return odd;
	e = add(item_of(m[1]), total - from, m[2].matched ? std::atoi(m[2].str().c_str()) : 1);
	return !e.empty() ? e : p == s.cend() ? "" : odd;
}
}  // namespace

std::string caixas_jogo_sorteio(uint32 id, std::vector<s_jogo_row>& out) {
	out.clear();
	if (item_package_db.find(id) != nullptr)
		return "é um pacote: quem abre escolhe os itens";
	return read_draw(itemedit_script_original(id), out, nullptr);
}

std::string caixas_jogo_sem(uint32 id, const std::set<uint32>& fora, std::string& text, std::set<uint32>* tinha) {
	text.clear();
	if (item_package_db.find(id) != nullptr)
		return "é um pacote: quem abre escolhe os itens";
	std::vector<s_jogo_row> rows, sure;
	if (const std::string e = read_draw(itemedit_script_jogo(id), rows, &sure); !e.empty())
		return e;
	const auto out = [&fora, tinha](const s_jogo_row& r) {
		if (tinha != nullptr)
			tinha->insert(r.item);
		return fora.count(r.item) != 0;
	};
	rows.erase(std::remove_if(rows.begin(), rows.end(), out), rows.end());
	sure.erase(std::remove_if(sure.begin(), sure.end(), out), sure.end());
	const auto give = [](const s_jogo_row& r) { return "getitem " + std::to_string(r.item) + "," + std::to_string(r.qty) + ";"; };
	for (const s_jogo_row& r : sure)
		text += give(r) + " ";
	if (rows.size() == 1)
		text += give(rows[0]);
	else if (!rows.empty()) {
		int64 total = 0, to = 0;
		for (const s_jogo_row& r : rows)
			total += r.weight;
		text += ".@r = rand(" + std::to_string(total) + "); ";
		for (size_t i = 0; i < rows.size(); ++i) {
			to += rows[i].weight;
			text += i + 1 == rows.size() ? "else " + give(rows[i]) : (i == 0 ? "if (.@r < " : "else if (.@r < ") + std::to_string(to) + ") " + give(rows[i]) + " ";
		}
	}
	return "";
}

std::set<uint32> caixas_jogo_alcance(const std::set<uint32>& seeds) {
	if (g_npc_scan.valid())
		g_npc = g_npc_scan.get();
	const auto& boxes = caixas_jogo_lista();
	std::set<uint32> have = seeds;
	resolve(g_npc, have);
	for (const auto& [id, mob] : mob_db)
		for (const auto* list : { &mob->dropitem, &mob->mvpitem })
			for (const std::shared_ptr<s_mob_drop>& d : *list)
				if (d != nullptr && d->rate > 0)
					have.insert(d->nameid);
	g_shop.clear();
	map_foreachnpc(shop_items);
	have.insert(g_shop.begin(), g_shop.end());
	for (const auto& [name, b] : barter_db)
		for (const auto& [i, it] : b->items)
			have.insert(it->nameid);
	// de caixa em caixa, até não aparecer mais nada
	std::vector<uint32> todo;
	std::set<uint32> out;
	for (const uint32 id : have)
		if (boxes.count(id) != 0)
			todo.push_back(id);
	while (!todo.empty()) {
		const uint32 b = todo.back();
		todo.pop_back();
		if (!out.insert(b).second)
			continue;
		for (const uint32 i : boxes.at(b))
			if (boxes.count(i) != 0 && out.count(i) == 0)
				todo.push_back(i);
	}
	return out;
}

}  // namespace midgard
