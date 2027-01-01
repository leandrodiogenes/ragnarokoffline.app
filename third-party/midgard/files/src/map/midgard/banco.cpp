// Midgard -- Banco de itens. Ver banco.hpp.

#include "banco.hpp"

#include <algorithm>
#include <cctype>
#include <cmath>
#include <cstdlib>
#include <cstring>
#include <ctime>
#include <filesystem>
#include <fstream>
#include <functional>
#include <future>
#include <iterator>
#include <map>
#include <queue>
#include <set>
#include <sstream>
#include <string_view>
#include <tuple>
#include <unordered_map>
#include <unordered_set>
#include <vector>

#include <common/showmsg.hpp>
#include <common/sql.hpp>
#include <common/timer.hpp>

#include "../achievement.hpp"
#include "../itemdb.hpp"
#include "../map.hpp"
#include "../mapreg.hpp"
#include "../mob.hpp"
#include "../npc.hpp"
#include "../pc.hpp"
#include "../population_engine.hpp"
#include "../quest.hpp"
#include "../script.hpp"
#include "../skill.hpp"
#include "atlas.hpp"
#include "bestiary.hpp"
#include "caixas.hpp"
#include "caixas_jogo.hpp"
#include "alquimia.hpp"
#include "cozinha.hpp"
#include "dungeon_premio.hpp"
#include "ferreiro.hpp"
#include "tecelao.hpp"
#include "craft.hpp"
#include "grupo.hpp"
#include "itemedit.hpp"
#include "midgard.hpp"
#include "npcedit.hpp"  // lojas do Editor de NPCs
#include "observatory.hpp"

extern std::vector<std::string> npc_src_files;  // npc.cpp: os arquivos que o servidor carregou
extern MobSummonDatabase mob_summon_db;         // mob.cpp

namespace midgard {

namespace {

constexpr int32 GM_LEVEL = 99;
constexpr double CHOOSE = -1, UNKNOWN = -2, BY_CLASS = -3;  ///< chances que não são um número

enum e_k : uint8 { K_MOB, K_MAP, K_INV, K_NOMOB, K_ANY, K_OWN, K_BOX, K_CASH, K_SHOP, K_BARTER, K_SYNTH, K_CRAFT, K_HUNT, K_ACH, K_NPC, K_QUEST, K_EVENT, K_INST, K_QDROP, K_MAX };
constexpr const char* KIND[K_MAX] = { "mob", "map", "inv", "nomob", "any", "own", "box", "cash", "shop", "barter", "synth", "craft", "hunt", "ach", "npc", "quest", "event", "inst", "qdrop" };

// em ordem de "quão perto de funcionar": o motivo mostrado é o menor. Os quatro primeiros são do grupo 1.
enum e_c : uint8 { C_NPC, C_QUEST, C_EVENT, C_INST, C_OFF, C_CLOSED, C_EVOFF, C_NOMOB, C_SWAP, C_NONE, C_MAX };
constexpr const char* CODE[C_MAX] = { "npc", "quest", "event", "inst", "deact", "closed", "evoff", "nomob", "swap", "none" };

bool starts(const std::string& s, const char* p) { return s.compare(0, std::strlen(p), p) == 0; }
bool has(const std::string& s, const char* p) { return s.find(p) != std::string::npos; }

// ------------------------------------------------------------------ scripts de NPC (só texto; roda num thread)

/// Um NPC ou função que entrega itens. As palavras viram IDs na hora da conta: item criado no editor pode mudar de nome.
struct s_give {
	std::string file, name, map;
	int32 x = 0, y = 0;
	bool fn = false, quest = false, pays = false;
	bool unsure = false;  ///< pede algo escolhido por conta: não dá para dizer que é fácil
	std::set<std::string> items, groups, asks;
};
struct s_where { std::string name, map; int32 x = 0, y = 0; };
struct s_scan {
	std::vector<s_give> gives;
	std::set<std::string> called;                 ///< monstros invocados por script (ID ou AegisName)
	std::map<std::string, s_where> opens;         ///< loja flutuante -> NPC que a abre (callshop)
	std::vector<std::pair<std::string, s_give>> off;  ///< evento que o servidor não carrega -> o que ele daria
};

/// Scripts que só devolvem ou entregam o que já existe: compra do Mercado, reciclagem, juntar pilhas, personagem novo.
constexpr const char* NOT_SOURCE[] = { "npc/mods/mercado-central", "npc/mods/recycle-bin", "npc/mods/stack-fix", "npc/mods/companion-party-overhaul",
	"npc/mods/affix-", "npc/mods/selo-indestrutivel", "npc/mods/storage-pages", "npc/native_mods/storage-manager", "npc/native_mods/arpg", "npc/native_mods/caixa/" };

std::string read_file(const std::string& f) {
	std::ifstream in(f, std::ios::binary);
	return in ? std::string(std::istreambuf_iterator<char>(in), std::istreambuf_iterator<char>()) : std::string();
}

/// Sem comentários; o texto entre aspas fica.
std::string no_comments(const std::string& t) {
	std::string o;
	o.reserve(t.size());
	const size_t n = t.size();
	for (size_t i = 0; i < n;) {
		if (t[i] == '"') {
			const size_t from = i++;
			while (i < n && t[i] != '"' && t[i] != '\n')
				i += t[i] == '\\' ? 2 : 1;
			i = std::min(i + 1, n);
			o.append(t, from, i - from);
		} else if (t[i] == '/' && i + 1 < n && t[i + 1] == '/') {
			while (i < n && t[i] != '\n')
				++i;
		} else if (t[i] == '/' && i + 1 < n && t[i + 1] == '*') {
			const size_t e = t.find("*/", i + 2);
			const size_t to = e == std::string::npos ? n : e + 2;
			for (; i < to; ++i)
				if (t[i] == '\n')
					o += '\n';
			o += ' ';
		} else
			o += t[i++];
	}
	return o;
}

struct s_tok { char t; std::string_view v; };  ///< w palavra, s texto entre aspas (sem elas), p sinal
bool word_char(char c) { return std::isalnum(static_cast<unsigned char>(c)) || c == '_' || c == '@' || c == '.' || c == '$'; }
std::vector<s_tok> tokens(std::string_view t) {
	std::vector<s_tok> out;
	for (size_t i = 0; i < t.size();) {
		if (std::isspace(static_cast<unsigned char>(t[i]))) {
			++i;
			continue;
		}
		const size_t from = i;
		if (t[i] == '"') {
			for (++i; i < t.size() && t[i] != '"' && t[i] != '\n'; ++i)
				if (t[i] == '\\')
					++i;
			const size_t to = std::min(i, t.size());
			out.push_back({ 's', t.substr(from + 1, to - from - 1) });
			++i;
		} else if (word_char(t[i])) {
			while (i < t.size() && word_char(t[i]))
				++i;
			out.push_back({ 'w', t.substr(from, i - from) });
		} else
			out.push_back({ 'p', t.substr(i++, 1) });
	}
	return out;
}
bool digits(std::string_view v) { return !v.empty() && std::all_of(v.begin(), v.end(), [](unsigned char c) { return std::isdigit(c); }); }
bool variable(std::string_view v) { return v[0] == '.' || v[0] == '@' || v[0] == '$'; }

const std::set<std::string_view> GIVES = { "getitem", "getitem2", "getitem3", "getitem4", "getitembound", "getitembound2", "getitembound3", "getitembound4", "getnameditem", "getrandomoptgroupitem",
	"makeitem", "makeitem2", "makeitem3", "makeitem4", "makeitemowned" };   // os makeitem põem no chão: tesouro e prêmio de dungeon (#1424)
const std::set<std::string_view> QUESTY = { "setquest", "completequest", "checkquest", "isbegin_quest", "changequest", "erasequest", "getexp", "F_Quest", "F_QuestS" };

/// Variáveis de um bloco: os valores postos direto (setarray, =) e de que outras variáveis cada uma sai. Com isso, `getitem .@id` é seguido
/// até a lista certa: um NPC costuma ter outras listas de números (preços, o que ele recebe), que não são o que ele entrega.
struct s_vars {
	std::map<std::string, std::vector<std::string>, std::less<>> values;
	std::map<std::string, std::set<std::string>, std::less<>> from;
	void merge(const s_vars& o) {
		for (const auto& [k, v] : o.values)
			values[k].insert(values[k].end(), v.begin(), v.end());
		for (const auto& [k, v] : o.from)
			from[k].insert(v.begin(), v.end());
	}
};
/// Valores de um texto "id,qtd;id,qtd" ou de um número solto.
void split_ids(std::string_view v, std::vector<std::string>& out) {
	if (digits(v) || v.find_first_of(",;:|") == std::string_view::npos) {
		out.emplace_back(v);
		return;
	}
	for (size_t i = 0; i < v.size();) {
		const size_t e = std::min(v.find_first_of(",;:|", i), v.size());
		if (const std::string_view x = v.substr(i, e - i); digits(x) && x.size() >= 3)
			out.emplace_back(x);
		i = e + 1;
	}
}
/// Fim da expressão que começa em `i`: a vírgula, o ponto e vírgula ou o parêntese que a fecha.
size_t expr_end(const std::vector<s_tok>& t, size_t i, bool comma) {
	int32 deep = 0;
	for (; i < t.size(); ++i) {
		if (t[i].t != 'p')
			continue;
		const char c = t[i].v[0];
		if (c == '(' || c == '[')
			++deep;
		else if (c == ')' || c == ']') {
			if (--deep < 0)
				return i;
		} else if (c == ';' || c == '{' || c == '}' || (comma && c == ',' && deep == 0))
			return i;
	}
	return i;
}
/// Variáveis de uma expressão, sem as que são só índice (entre colchetes).
void expr_vars(const std::vector<s_tok>& t, size_t i, size_t e, std::set<std::string>& out) {
	int32 index = 0;
	for (; i < e; ++i)
		if (t[i].t == 'p')
			index += t[i].v == "[" ? 1 : t[i].v == "]" ? -1 : 0;
		else if (t[i].t == 'w' && index == 0 && variable(t[i].v))
			out.emplace(t[i].v);
		else if (t[i].t == 'w' && index == 0 && i + 2 < t.size() && t[i + 1].v == "(") {
			if (t[i].v == "getarg" && digits(t[i + 2].v))   // parâmetro de callsub: ver read_vars
				out.insert(".getarg" + std::string(t[i + 2].v));
			else if (t[i].v == "getd" && t[i + 2].t == 's' && t[i + 2].v.size() > 3)   // nome montado: getd(".@lista_" + .@n)
				out.insert("?" + std::string(t[i + 2].v.substr(0, t[i + 2].v.find('['))));
		}
}
void read_vars(const std::vector<s_tok>& t, s_vars& v) {
	const auto comma = [&t](size_t i) { return i < t.size() && t[i].v == "," ? i + 1 : i; };
	for (size_t i = 0; i + 2 < t.size(); ++i) {
		if (t[i].t != 'w')
			continue;
		const std::string_view w = t[i].v;
		if (w == "setarray") {
			const std::string name(t[i + 1].v);
			for (size_t k = comma(expr_end(t, i + 1, true)); k < t.size() && t[k].v != ";"; ++k)
				if (t[k].t == 'w' && variable(t[k].v))
					v.from[name].emplace(t[k].v);
				else if (t[k].t != 'p')
					split_ids(t[k].v, v.values[name]);
		} else if (w == "callsub") {   // callsub(S_Da, .@lista, 501): o getarg(0) da sub-rotina pode ser a lista ou o número
			size_t a = t[i + 1].v == "(" ? i + 2 : i + 1;
			for (int32 n = 0; n < 8; ++n) {
				a = expr_end(t, a, true);
				if (a >= t.size() || t[a].v != ",")
					break;
				const size_t e = expr_end(t, ++a, true);
				const std::string to = ".getarg" + std::to_string(n);
				expr_vars(t, a, e, v.from[to]);
				if (e == a + 1 && !variable(t[a].v))
					split_ids(t[a].v, v.values[to]);
			}
		} else if (w == "copyarray" || w == "explode") {
			const size_t a = t[i + 1].v == "(" ? i + 2 : i + 1;
			if (a >= t.size())
				continue;
			const size_t b = comma(expr_end(t, a, true));
			expr_vars(t, b, expr_end(t, b, true), v.from[std::string(t[a].v)]);
		} else if (variable(w) || w == "set") {
			size_t name = i, k = i + 1;
			if (w == "set") {
				name = i + 1;
				k = expr_end(t, name, true);
				if (k >= t.size() || t[k].v != ",")
					continue;
			} else {
				if (t[k].v == "[")
					k = expr_end(t, k + 1, false) + 1;
				if (k + 1 >= t.size() || t[k].v != "=" || t[k + 1].v == "=" || (i > 0 && (t[i - 1].v == "=" || t[i - 1].v == "<" || t[i - 1].v == ">")))
					continue;
			}
			const size_t e = expr_end(t, k + 1, false);
			const std::string to(t[name].v);
			// "Base EXP " + .@exp é mensagem, não lista: sem isto, a EXP das missões do Éden virava item (#1847). Só fora de parênteses e colchetes: .lista[select("Um item:Outro")] é lista.
			bool phrase = false;
			int32 deep = 0;
			for (size_t q = k + 1; q < e; ++q)
				if (t[q].t == 'p')
					deep += t[q].v == "(" || t[q].v == "[" ? 1 : t[q].v == ")" || t[q].v == "]" ? -1 : 0;
				else if (t[q].t == 's' && deep == 0 && t[q].v.find(' ') != std::string_view::npos && std::any_of(t[q].v.begin(), t[q].v.end(), [](unsigned char c) { return std::isalpha(c); }))
					phrase = true;
			if (phrase)
				continue;
			expr_vars(t, k + 1, e, v.from[to]);
			if (std::none_of(t.begin() + k + 1, t.begin() + e, [](const s_tok& x) { return x.v == "(" || x.v == "*" || x.v == "/"; }))
				for (size_t q = k + 1; q < e; ++q)
					if (t[q].t == 's' || (t[q].t == 'w' && !variable(t[q].v)))
						split_ids(t[q].v, v.values[to]);
		}
	}
}
/// Tudo o que uma expressão pode valer, seguindo as variáveis até quatro passos.
void expr_values(const std::vector<s_tok>& t, size_t i, size_t e, const s_vars& v, std::set<std::string>& out) {
	std::set<std::string> seen, step;
	expr_vars(t, i, e, step);
	for (int32 n = 0; n < 4 && !step.empty(); ++n) {
		std::set<std::string> next;
		for (const std::string& name : step) {
			if (!seen.insert(name).second)
				continue;
			if (name[0] == '?') {   // todas as variáveis que começam assim
				for (auto x = v.values.lower_bound(name.substr(1)); x != v.values.end() && starts(x->first, name.c_str() + 1); ++x)
					next.insert(x->first);
				for (auto x = v.from.lower_bound(name.substr(1)); x != v.from.end() && starts(x->first, name.c_str() + 1); ++x)
					next.insert(x->first);
				continue;
			}
			if (const auto x = v.values.find(name); x != v.values.end())
				out.insert(x->second.begin(), x->second.end());
			if (const auto x = v.from.find(name); x != v.from.end())
				next.insert(x->second.begin(), x->second.end());
		}
		step = std::move(next);
	}
	if (i < e && t[i].v == "callfunc")  // callfunc("F_Rand",501,502): os números são as opções
		for (size_t k = i + 1; k < e; ++k)
			if (t[k].t == 'w' && digits(t[k].v) && t[k].v.size() >= 3)
				out.emplace(t[k].v);
}
/// Função que entrega o que recebe (`getitem getarg(0)`): o número do parâmetro, para quem a chama com callfunc.
using t_givers = std::map<std::string, std::set<int32>, std::less<>>;
void read_giver(const std::vector<s_tok>& t, const s_vars& v, std::set<int32>& out) {
	for (size_t i = 0; i + 1 < t.size(); ++i) {
		if (t[i].t != 'w' || GIVES.count(t[i].v) == 0)
			continue;
		const size_t a = t[i + 1].v == "(" ? i + 2 : i + 1;
		std::set<std::string> seen, step;
		expr_vars(t, a, expr_end(t, a, true), step);
		for (int32 n = 0; n < 4 && !step.empty(); ++n) {
			std::set<std::string> next;
			for (const std::string& name : step)
				if (seen.insert(name).second) {
					if (starts(name, ".getarg"))
						out.insert(std::atoi(name.c_str() + 7));
					if (const auto x = v.from.find(name); x != v.from.end())
						next.insert(x->second.begin(), x->second.end());
				}
			step = std::move(next);
		}
	}
}

/// Item válido como palavra de script: número de 3 a 7 algarismos ou AegisName.
bool item_word(const std::string& s) { return digits(s) ? s.size() >= 3 && s.size() <= 7 : s.size() >= 3 && s.size() < 60; }

/// O corpo de um NPC: o que entrega, o que pede e se é quest. `v` = as variáveis dele (e as globais do arquivo).
void read_body(const std::vector<s_tok>& t, const s_vars& v, const t_givers& givers, s_give& g, std::set<std::string>* called, std::vector<std::string>* shops) {
	const auto arg = [&t](size_t i) { return i + 1 < t.size() && t[i + 1].v == "(" ? i + 2 : i + 1; };
	// a expressão em `a`: uma palavra direta, ou o que as variáveis dela podem valer. false = não deu para saber
	const auto read = [&](size_t a, std::set<std::string>& out) {
		const size_t e = expr_end(t, a, true);
		if (e == a + 1 && !(t[a].t == 'w' && variable(t[a].v))) {
			out.emplace(t[a].v);
			return true;
		}
		std::set<std::string> got;
		expr_values(t, a, e, v, got);
		for (const std::string& s : got)
			if (item_word(s))
				out.insert(s);
		return !got.empty();
	};
	for (size_t i = 0; i < t.size(); ++i) {
		if (t[i].t != 'w')
			continue;
		const std::string_view w = t[i].v;
		if (w.compare(0, 3, "IG_") == 0)
			g.groups.emplace(w.substr(3));
		else if (GIVES.count(w) != 0) {
			if (const size_t a = arg(i); a < t.size() && t[a].v.compare(0, 3, "IG_") != 0)
				read(a, g.items);
		} else if (w == "delitem" || w == "delitem2" || w == "countitem") {
			std::set<std::string> what;
			const size_t a = arg(i);
			if (a >= t.size())
				continue;
			const bool direct = t[a].t != 'w' || !variable(t[a].v);
			if (!read(a, what) || (!direct && what.size() != 1))
				g.unsure = true;
			else
				g.asks.insert(what.begin(), what.end());
		} else if (QUESTY.count(w) != 0 || w.compare(0, 9, "instance_") == 0)
			g.quest = true;
		else if (w == "Zeny" && ((i + 2 < t.size() && t[i + 1].v == "-" && t[i + 2].v == "=") || (i > 0 && t[i - 1].v == "set")))
			g.pays = true;
		else if (w == "callfunc" && i + 3 < t.size()) {
			size_t a = t[i + 1].v == "(" ? i + 2 : i + 1;
			if (const auto f = givers.find(t[a].v); f != givers.end())
				for (int32 n = 0; n < 8; ++n) {
					a = expr_end(t, a, true);
					if (a + 1 >= t.size() || t[a].v != ",")
						break;
					if (++a; f->second.count(n) != 0)
						read(a, g.items);
				}
		} else if (w == "callshop" && shops != nullptr) {
			if (const size_t a = arg(i); a < t.size() && t[a].t == 's')
				shops->emplace_back(t[a].v);
		} else if ((w == "monster" || w == "areamonster") && called != nullptr) {
			// mapa, posição, "nome" e o monstro logo depois do último texto que tem algo a seguir
			for (size_t k = i + 1; k + 2 < t.size() && t[k].v != ";" && t[k].v != "}"; ++k)
				if (t[k].t == 's' && t[k + 1].v == ",") {
					std::set<std::string> got;
					read(k + 2, got);
					for (const std::string& s : got)
						if (digits(s) ? s.size() >= 4 && s.size() <= 5 : s.size() > 3)
							called->insert(s);
				}
		}
	}
	g.pays = g.pays || g.unsure || !g.asks.empty();
}

/// Os blocos de um arquivo de NPC: cabeçalho na coluna 0, com campos separados por tab.
void read_npcs(const std::string& file, const std::string& clean, bool source, s_scan& out) {
	struct s_head { size_t body; size_t from; s_give g; bool script; };
	std::vector<s_head> heads;
	for (size_t i = 0; i < clean.size();) {
		const size_t e = std::min(clean.find('\n', i), clean.size());
		const char c = clean[i];
		if (c != ' ' && c != '\t' && c != '{' && c != '}' && c != '\r' && e > i) {
			std::vector<std::string> f;
			for (size_t p = i; p < e && f.size() < 4;) {
				size_t q = clean.find('\t', p);
				q = std::min(q, e);
				f.push_back(clean.substr(p, q - p));
				p = clean.find_first_not_of('\t', q);
				if (p == std::string::npos)
					break;
			}
			static const char* const TYPES[] = { "script", "function", "shop", "cashshop", "itemshop", "pointshop", "marketshop", "monster", "boss_monster", "duplicate", "warp", "mapflag" };
			if (f.size() >= 3 && std::any_of(std::begin(TYPES), std::end(TYPES), [&f](const char* t) { return starts(f[1], t); })) {
				s_head h{ e, i, {}, starts(f[1], "script") || starts(f[1], "function") };
				h.g.file = file;
				h.g.fn = f[0] == "function";
				h.g.name = f[2].substr(0, std::min(f[2].find("::"), f[2].find('#')));
				while (!h.g.name.empty() && std::isspace(static_cast<unsigned char>(h.g.name.back())))
					h.g.name.pop_back();
				if (const size_t a = f[0].find(','); a != std::string::npos) {
					h.g.map = f[0].substr(0, a);
					h.g.x = std::atoi(f[0].c_str() + a + 1);
					if (const size_t b = f[0].find(',', a + 1); b != std::string::npos)
						h.g.y = std::atoi(f[0].c_str() + b + 1);
				}
				heads.push_back(std::move(h));
			}
		}
		i = e + 1;
	}
	std::vector<std::vector<s_tok>> body(heads.size());
	std::vector<s_vars> vars(heads.size());
	s_vars global;   // variáveis $ e $@: um NPC monta a lista e outro do mesmo arquivo usa
	t_givers givers;
	for (size_t n = 0; n < heads.size(); ++n) {
		if (!heads[n].script)
			continue;
		const size_t to = n + 1 < heads.size() ? heads[n + 1].from : clean.size();
		body[n] = tokens(std::string_view(clean).substr(heads[n].body, to - heads[n].body));
		read_vars(body[n], vars[n]);
		if (heads[n].g.fn)
			if (std::set<int32> args; read_giver(body[n], vars[n], args), !args.empty())
				givers[heads[n].g.name] = std::move(args);
		for (const auto& [k, v] : vars[n].values)
			if (k[0] == '$')
				global.values[k] = v;
		for (const auto& [k, v] : vars[n].from)
			if (k[0] == '$')
				global.from[k] = v;
	}
	for (size_t n = 0; n < heads.size(); ++n) {
		if (!heads[n].script)
			continue;
		s_give& g = heads[n].g;
		std::vector<std::string> shops;
		vars[n].merge(global);
		read_body(body[n], vars[n], givers, g, &out.called, &shops);
		for (const std::string& s : shops)
			out.opens.emplace(s, s_where{ g.name, g.map, g.x, g.y });
		if (source && (!g.items.empty() || !g.groups.empty()))
			out.gives.push_back(std::move(g));
	}
}

s_scan scan_all(const std::vector<std::string>& files) {
	s_scan out;
	for (const std::string& f : files)
		read_npcs(f, no_comments(read_file(f)), std::none_of(std::begin(NOT_SOURCE), std::end(NOT_SOURCE), [&f](const char* p) { return starts(f, p); }), out);
	// eventos que vêm com o rAthena e não estão ligados: servem para dizer "evento desligado"
	const std::set<std::string> on(files.begin(), files.end());
	for (const char* dir : { "npc/events", "npc/re/events", "npc/custom/events" }) {
		std::error_code ec;
		for (auto it = std::filesystem::recursive_directory_iterator(dir, ec); !ec && it != std::filesystem::recursive_directory_iterator(); it.increment(ec)) {
			const std::string f = it->path().generic_string();
			if (it->path().extension() != ".txt" || on.count(f) != 0)
				continue;
			s_scan one;
			read_npcs(f, no_comments(read_file(f)), true, one);
			for (s_give& g : one.gives)
				out.off.emplace_back(it->path().stem().string(), std::move(g));
		}
	}
	return out;
}

std::future<s_scan> g_future;
s_scan g_scan;

// ------------------------------------------------------------------ a conta

struct s_src { e_k k; uint32 ref; double p; };
struct s_shop { std::string name, map; int32 x, y; uint32 price; uint8 coin; };
struct s_swap { std::string name, map; std::vector<std::pair<uint32, uint32>> need; uint32 zeny; uint32 tool; uint32 count; };  ///< barter, síntese e fabricação
struct s_npc { e_k k; const s_give* g; std::set<uint32> asks; };

struct s_model {
	std::vector<uint32> ids;                       ///< todos os itens, em ordem
	std::unordered_map<uint32, uint32> at;
	std::vector<std::vector<s_src>> src;
	std::vector<uint8> group, code;
	std::vector<uint8> sem, loja;                  ///< dá para conseguir sem a loja de cash; a loja o dá (vendido ou numa caixa que só ela dá)
	std::vector<uint32> via, text;                 ///< próxima caixa do motivo e texto em `texts`
	std::vector<double> best;
	std::vector<int32> pick;
	std::vector<s_box_view> own;
	std::vector<s_cash_view> cash;
	std::vector<s_shop> shops;
	std::vector<s_swap> swaps;
	std::vector<s_npc> npcs;
	std::vector<std::string> texts, names;         ///< textos dos motivos; conquistas e quests
	std::unordered_map<uint32, std::vector<std::pair<uint32, double>>> boxes;  ///< caixa -> o que sai (do jogo e nossas)
	std::unordered_set<uint32> open;               ///< caixa nossa que cai de monstro
	std::unordered_map<uint32, uint32> caller;     ///< monstro chamado por outro -> quem chama
	std::unordered_map<uint32, std::vector<std::pair<uint16, uint32>>> where;  ///< monstro -> mapas em que nasce
	std::unordered_set<uint32> invoked;
};
s_model g_model;
bool g_dirty = true;
uint32 g_cfg = static_cast<uint32>(-1), g_version = 0;
t_tick g_built = 0;
std::string g_all, g_best;   ///< pedaços prontos das respostas
constexpr t_tick REBUILD = 300000;  ///< spawns mudam sem aviso (MVP das Caçadas, Monstros do mapa): refaz no máximo a cada 5 min

/// Chance de cada item de uma caixa do jogo. Guardada enquanto o script não muda.
std::unordered_map<uint32, std::pair<size_t, std::vector<std::pair<uint32, double>>>> g_chances;
const std::vector<std::pair<uint32, double>>& box_chances(uint32 id, const std::vector<uint32>& items) {
	const std::string text = itemedit_script(id);
	const size_t key = std::hash<std::string>()(text) ^ (items.size() * 1000003u);
	auto& entry = g_chances[id];
	if (entry.first == key && !entry.second.empty())
		return entry.second;
	std::map<uint32, double> out;
	for (const uint32 i : items)
		out[i] = UNKNOWN;
	if (item_package_db.find(id) != nullptr)
		for (auto& [i, p] : out)
			p = CHOOSE;
	else {
		const std::string clean = no_comments(text);   // os pedaços apontam para este texto
		const std::vector<s_tok> t = tokens(clean);
		size_t draws = 0, all = 0, other = 0;
		std::string group;
		bool whole = false;
		for (size_t i = 0; i < t.size(); ++i) {
			const std::string w(t[i].v);
			if (w == "getgroupitem" || w == "getrandgroupitem") {
				++draws;
				whole = w == "getgroupitem";
			} else if (starts(w, "IG_"))
				group = w;
			else if (GIVES.count(t[i].v) != 0)
				++all;
			else if (w == "rand" || w == "if" || w == "switch" || w == "select" || w == "callfunc" || w == "for" || w == "while" || w == "?")
				++other;
		}
		int64 v = 0;
		if (draws == 1 && all == 0 && other == 0 && !group.empty() && script_get_constant(group.c_str(), &v)) {
			if (const std::shared_ptr<s_item_group_db> g = itemdb_group.find(static_cast<uint16>(v)); g != nullptr)
				for (const auto& [sub, r] : g->random) {
					uint64 total = 0;
					for (const auto& [n, e] : r->data)
						total += e->rate;
					for (const auto& [n, e] : r->data) {
						const double p = r->algorithm == GROUP_ALGORITHM_ALL ? (whole ? 1. : 1. / std::max<size_t>(1, r->data.size()))
							: r->algorithm == GROUP_ALGORITHM_DROP ? std::min(1., e->rate / 10000.) : total > 0 ? static_cast<double>(e->rate) / total : 0;
						if (const auto o = out.find(e->nameid); o != out.end())
							o->second = o->second < 0 ? p : std::min(1., o->second + p);
					}
				}
		} else if (draws == 0 && all > 0 && other == 0)
			for (auto& [i, p] : out)
				p = 1;
		else if (has(text, "rand") && !itemedit_script_edited(id)) {
			std::vector<s_jogo_row> rows;
			if (caixas_jogo_sorteio(id, rows).empty()) {
				double total = 0;
				for (const s_jogo_row& r : rows)
					total += r.weight;
				for (const s_jogo_row& r : rows)
					if (const auto o = out.find(r.item); o != out.end() && total > 0)
						o->second = r.weight / total;
			}
		}
	}
	entry.first = key;
	entry.second.assign(out.begin(), out.end());
	return entry.second;
}

uint32 item_of(const std::string& w) {
	if (digits(w)) {
		const uint32 id = static_cast<uint32>(std::strtoul(w.c_str(), nullptr, 10));
		return item_db.find(id) != nullptr ? id : 0;
	}
	const std::shared_ptr<item_data> d = item_db.search_aegisname(w.c_str());
	return d != nullptr ? d->nameid : 0;
}
void give_items(const s_give& g, std::set<uint32>& out) {
	for (const std::string& w : g.items)
		if (const uint32 id = item_of(w); id != 0)
			out.insert(id);
	for (const std::string& name : g.groups) {
		int64 v = 0;
		if (!script_get_constant(("IG_" + name).c_str(), &v))
			continue;
		if (const std::shared_ptr<s_item_group_db> d = itemdb_group.find(static_cast<uint16>(v)); d != nullptr)
			for (const auto& [sub, r] : d->random)
				for (const auto& [n, e] : r->data)
					out.insert(e->nameid);
	}
}
e_k npc_kind(const s_give& g) {
	const std::string& f = g.file;
	if (starts(f, "npc/mods/cacadas") || f == "npc/custom/bounty_ui.txt" || has(f, "enable_bounties"))
		return K_HUNT;
	if (has(f, "/instances/"))
		return K_INST;
	if (has(f, "/events/") || has(f, "/eventos/") || has(f, "anniversary"))
		return K_EVENT;
	return g.pays && !g.quest && !g.fn ? K_NPC : K_QUEST;
}

std::vector<std::tuple<npc_data*, uint16>>* g_npcs = nullptr;  // preenchido pelo map_foreachnpc
int32 shop_rows(npc_data* nd, va_list) {
	if (nd->subtype == NPCTYPE_SHOP || nd->subtype == NPCTYPE_CASHSHOP || nd->subtype == NPCTYPE_ITEMSHOP || nd->subtype == NPCTYPE_POINTSHOP || nd->subtype == NPCTYPE_MARKETSHOP)
		for (uint16 i = 0; i < nd->u.shop.count; ++i)
			g_npcs->emplace_back(nd, i);
	return 0;
}
std::string clean_name(const char* n) { const std::string s = n; return s.substr(0, s.find('#')); }

/// Refaz tudo: origens, grupos, melhor caminho e motivos.
void build() {
	s_model m;
	for (const auto& [id, d] : item_db)
		if (d != nullptr)
			m.ids.push_back(id);
	std::sort(m.ids.begin(), m.ids.end());
	const size_t n = m.ids.size();
	m.at.reserve(n * 2);
	for (uint32 i = 0; i < n; ++i)
		m.at.emplace(m.ids[i], i);
	m.src.resize(n);
	const auto add = [&m](uint32 item, e_k k, uint32 ref, double p) {
		const auto i = m.at.find(item);
		if (i == m.at.end())
			return;
		for (s_src& s : m.src[i->second])
			if (s.k == k && s.ref == ref) {
				s.p = std::max(s.p, p);
				return;
			}
		m.src[i->second].push_back({ k, ref, p });
	};

	// ---- monstros
	std::vector<uint32> todo;
	std::unordered_map<uint32, uint8> alive;  // 1 nasce, 2 chamado por outro
	for (const auto& [index, here] : atlas_spawns())
		for (const auto& [mob, qty] : here) {
			m.where[mob].emplace_back(index, qty);
			if (alive.emplace(mob, 1).second)
				todo.push_back(mob);
		}
	while (!todo.empty()) {
		const uint32 id = todo.back();
		todo.pop_back();
		const std::shared_ptr<s_mob_db> mob = mob_db.find(id);
		if (mob == nullptr)
			continue;
		for (const std::shared_ptr<s_mob_skill>& s : mob->skill) {
			if (s->skill_id != NPC_SUMMONSLAVE && s->skill_id != NPC_SUMMONMONSTER && s->skill_id != NPC_METAMORPHOSIS && s->skill_id != NPC_TRANSFORMATION && s->skill_id != NPC_DEATHSUMMON)
				continue;
			for (const int32 v : s->val)
				if (v > 1000 && mob_db.exists(v) && alive.emplace(static_cast<uint32>(v), 2).second) {
					m.caller[v] = id;
					todo.push_back(v);
				}
		}
	}
	for (const std::string& w : g_scan.called) {
		if (digits(w))
			m.invoked.insert(static_cast<uint32>(std::strtoul(w.c_str(), nullptr, 10)));
		else if (const std::shared_ptr<s_mob_db> mob = mobdb_search_aegisname(w.c_str()); mob != nullptr)
			m.invoked.insert(mob->id);
	}
	for (const auto& [id, mob] : mob_db) {
		const e_k k = alive.count(id) != 0 ? K_MOB : m.invoked.count(id) != 0 ? K_INV : K_NOMOB;
		for (const auto* list : { &mob->dropitem, &mob->mvpitem })
			for (const std::shared_ptr<s_mob_drop>& d : *list)
				if (d != nullptr && d->nameid != 0 && d->rate > 0)
					add(d->nameid, k, id, std::min(1., d->rate / 10000.));
	}
	for (const auto& [index, here] : atlas_spawns()) {
		const int16 map = map_mapindex2mapid(index);
		const std::shared_ptr<s_map_drops> extra = map >= 0 ? map_drop_db.find(map) : nullptr;
		if (extra == nullptr || here.empty())
			continue;
		for (const auto& [k, d] : extra->globals)
			if (d != nullptr && d->nameid != 0)
				add(d->nameid, K_MAP, index, d->rate / 100000.);
		for (const auto& [mob, drops] : extra->specific)
			if (here.count(mob) != 0)
				for (const auto& [k, d] : drops)
					if (d != nullptr && d->nameid != 0)
						add(d->nameid, K_MOB, mob, d->rate / 100000.);
	}

	// ---- lojas
	std::vector<std::tuple<npc_data*, uint16>> rows;
	g_npcs = &rows;
	map_foreachnpc(shop_rows);
	g_npcs = nullptr;
	for (const auto& [nd, i] : rows) {
		s_shop s{ clean_name(nd->name), nd->m >= 0 ? map_getmapdata(nd->m)->name : "", nd->x, nd->y, 0, 0 };
		if (nd->m < 0)
			if (const auto o = g_scan.opens.find(nd->exname); o != g_scan.opens.end())
				s = { o->second.name, o->second.map, o->second.x, o->second.y, 0, 0 };
			else if (s_oficio_npc who; npcedit_loja(nd->exname, who))
				s = { who.name, who.map, who.x, who.y, 0, 0 };
		s.price = nd->u.shop.shop_item[i].value;
		s.coin = nd->subtype == NPCTYPE_CASHSHOP ? 1 : nd->subtype == NPCTYPE_POINTSHOP ? 2 : 0;
		if (nd->subtype == NPCTYPE_ITEMSHOP) {  // cobra em item: é uma troca
			add(nd->u.shop.shop_item[i].nameid, K_BARTER, static_cast<uint32>(m.swaps.size()), 1);
			m.swaps.push_back({ s.name, s.map, { { nd->u.shop.itemshop_nameid, s.price } }, 0, 0, 1 });
			continue;
		}
		add(nd->u.shop.shop_item[i].nameid, K_SHOP, static_cast<uint32>(m.shops.size()), 1);
		m.shops.push_back(std::move(s));
	}
	m.cash = caixas_cash_view();
	for (size_t i = 0; i < m.cash.size(); ++i)
		add(m.cash[i].item, K_CASH, static_cast<uint32>(i), 1);

	// ---- caixas
	m.own = caixas_view();
	for (size_t i = 0; i < m.own.size(); ++i) {
		const s_box_view& b = m.own[i];
		if (b.per_kill > 0) {
			m.open.insert(b.item);
			add(b.item, K_ANY, b.item, b.per_kill / 100000.);
		}
		auto& in = m.boxes[b.item];
		for (const auto& [item, w] : b.items) {
			const double p = b.by_class ? BY_CLASS : b.total > 0 ? static_cast<double>(w) / b.total * b.share : 0;
			add(static_cast<uint32>(item), K_OWN, static_cast<uint32>(i), p);
			in.emplace_back(static_cast<uint32>(item), p);
		}
	}
	for (const auto& [id, items] : caixas_jogo_lista()) {
		if (m.boxes.count(id) != 0)
			continue;
		const auto& in = m.boxes[id] = box_chances(id, items);
		for (const auto& [item, p] : in)
			add(item, K_BOX, id, p);
	}

	// ---- trocas, síntese e fabricação
	const auto swap = [&](uint32 item, e_k k, s_swap&& s) {
		add(item, k, static_cast<uint32>(m.swaps.size()), 1);
		m.swaps.push_back(std::move(s));
	};
	for (const auto& [name, b] : barter_db)
		for (const auto& [i, it] : b->items) {
			s_swap s{ clean_name(name.c_str()), b->m >= 0 ? map_getmapdata(b->m)->name : "", {}, it->price, 0, 0 };
			for (const auto& [r, q] : it->requirements)
				s.need.emplace_back(q->nameid, q->amount);
			s.count = static_cast<uint32>(s.need.size());
			swap(it->nameid, K_BARTER, std::move(s));
		}
	for (const auto& [id, l] : laphine_synthesis_db) {
		const std::shared_ptr<s_item_group_db> g = itemdb_group.find(l->rewardGroupId);
		if (g == nullptr)
			continue;
		s_swap base{ "", "", {}, 0, l->item_id, l->requiredRequirements };
		for (const auto& [i, r] : l->requirements)
			base.need.emplace_back(i, r->amount);
		const uint32 ref = static_cast<uint32>(m.swaps.size());
		m.swaps.push_back(std::move(base));
		for (const auto& [sub, r] : g->random)
			for (const auto& [x, e] : r->data)
				add(e->nameid, K_SYNTH, ref, 1);
	}
	for (const auto& [id, r] : item_reform_db)
		for (const auto& [b, x] : r->base_items) {
			s_swap s{ "", "", { { b, 1 } }, 0, r->item_id, 1 };
			for (const auto& [i, q] : x->materials)
				s.need.emplace_back(i, q);
			s.count = static_cast<uint32>(s.need.size());
			swap(x->resultItemId, K_SYNTH, std::move(s));
		}
	const auto craft = [&](uint32 item, const char* name, const std::vector<std::pair<uint32, uint32>>& need) {
		swap(item, K_CRAFT, { name, "", need, 0, 0, static_cast<uint32>(need.size()) });
	};
	for (const s_skill_produce_db& p : skill_produce_db) {
		if (p.nameid == 0)
			continue;
		std::vector<std::pair<uint32, uint32>> need;
		for (int32 i = 0; i < MAX_PRODUCE_RESOURCE; ++i)
			if (p.mat_id[i] != 0)
				need.emplace_back(p.mat_id[i], p.mat_amount[i]);
		craft(p.nameid, p.req_skill == 0 ? "Fabricação" : skill_get_desc(p.req_skill), need);
	}
	for (const auto& [id, a] : skill_arrow_db)
		for (const auto& [item, qty] : a->created)
			craft(item, "Criar flechas", { { id, 1 } });
	for (const s_prato& p : cozinha_pratos())
		craft(p.item, "Cozinha", p.need);
	for (const s_prato& p : alquimia_proprias())
		craft(p.item, "Alquimia", p.need);
	for (const s_prato& p : ferreiro_pratos())
		craft(p.item, p.need.empty() ? "MVP de nível alto" : "Ferreiro", p.need);
	for (const s_prato& p : tecelao_pratos())
		craft(p.item, "Tecelão", p.need);
	for (const auto& [item, de] : premio_origens())
		craft(item, de.c_str(), {});

	// ---- NPCs, conquistas e quests
	for (const s_give& g : g_scan.gives) {
		std::set<uint32> items, asks;
		give_items(g, items);
		for (const std::string& w : g.asks)
			if (const uint32 id = item_of(w); id != 0)
				asks.insert(id);
		const e_k k = npc_kind(g);
		const uint32 ref = static_cast<uint32>(m.npcs.size());
		m.npcs.push_back({ k, &g, asks });
		for (const uint32 id : items)
			if (asks.count(id) == 0)
				add(id, k, ref, 1);
	}
	// prêmios configurados na janela das Caçadas: "id:qtd:peso,..." em variáveis do servidor
	static const s_give hunt = [] { s_give g; g.file = "npc/mods/cacadas/cacadas.txt"; g.name = "Caçadas"; return g; }();
	m.npcs.push_back({ K_HUNT, &hunt, {} });
	for (const char* var : { "$cc_it$", "$cc_wi$", "$cc_r_chit$" })
		for (uint32 i = 0; i < 200; ++i) {
			const char* v = mapreg_readregstr(reference_uid(add_str(var), i));
			if (v == nullptr || *v == '\0')
				break;
			for (const char* p = v; *p != '\0';) {
				char* e = nullptr;
				const unsigned long id = std::strtoul(p, &e, 10);
				if (e != p && *e == ':' && id >= 100)
					add(static_cast<uint32>(id), K_HUNT, static_cast<uint32>(m.npcs.size()) - 1, 1);
				for (p = e != p ? e : p + 1; *p != '\0' && *p != ',' && *p != '='; ++p) {}
				if (*p != '\0')
					++p;
			}
		}
	for (const auto& [id, a] : achievement_db)
		if (a->rewards.nameid != 0) {
			add(a->rewards.nameid, K_ACH, static_cast<uint32>(m.names.size()), 1);
			m.names.push_back(a->name);
		}
	for (const auto& [id, q] : quest_db)
		for (const std::shared_ptr<s_quest_dropitem>& d : q->dropitem) {
			add(d->nameid, K_QDROP, static_cast<uint32>(m.names.size()), d->rate / 10000.);
			m.names.push_back(q->name);
		}

	// ---- o que dá para conseguir: parte do que é direto e fecha o conjunto de caixa em caixa e de troca em troca
	std::unordered_map<uint32, std::vector<uint32>> summons;  // item -> monstros que ele pode invocar
	for (const uint32 id : m.ids)
		if (const std::string s = itemedit_script(id); has(s, "MOBG_"))
			for (const s_tok& t : tokens(s)) {
				int64 v = 0;
				if (t.t == 'w' && t.v.compare(0, 5, "MOBG_") == 0 && script_get_constant(std::string(t.v).c_str(), &v))
					if (const std::shared_ptr<s_randomsummon_group> g = mob_summon_db.find(static_cast<uint16>(v)); g != nullptr)
						for (const auto& [mob, e] : g->list)
							summons[id].push_back(mob);
			}
	std::unordered_map<uint32, std::vector<uint32>> npc_items;  // NPC que só pede itens -> itens
	for (uint32 i = 0; i < n; ++i)
		for (const s_src& s : m.src[i])
			if (s.k == K_NPC)
				npc_items[s.ref].push_back(i);
	std::vector<std::pair<uint32, uint32>> swap_items;
	for (uint32 i = 0; i < n; ++i)
		for (const s_src& s : m.src[i])
			if (s.k == K_BARTER || s.k == K_SYNTH || s.k == K_CRAFT)
				swap_items.emplace_back(i, s.ref);
	std::unordered_set<uint32> met;
	const auto close = [&](std::vector<uint8>& have) {
		std::vector<uint32> work;
		const auto got = [&](uint32 i) {
			if (!have[i]) {
				have[i] = 1;
				work.push_back(i);
			}
		};
		const auto owns = [&](uint32 id) { const auto a = m.at.find(id); return a != m.at.end() && have[a->second]; };
		for (uint32 i = 0; i < n; ++i)
			if (have[i])
				work.push_back(i);
		for (bool more = true; more;) {
			while (!work.empty()) {
				const uint32 id = m.ids[work.back()];
				work.pop_back();
				if (itemedit_off(id))
					continue;
				if (const auto b = m.boxes.find(id); b != m.boxes.end())
					for (const auto& [item, p] : b->second)
						if (const auto a = m.at.find(item); a != m.at.end())
							got(a->second);
				if (const auto s = summons.find(id); s != summons.end())
					for (const uint32 mob : s->second)
						if (met.insert(mob).second)
							if (const std::shared_ptr<s_mob_db> d = mob_db.find(mob); d != nullptr)
								for (const auto& x : d->dropitem)
									if (x != nullptr && x->rate > 0)
										if (const auto a = m.at.find(x->nameid); a != m.at.end())
											got(a->second);
			}
			for (const auto& [item, ref] : swap_items) {
				const s_swap& s = m.swaps[ref];
				if (have[item] || (s.tool != 0 && !owns(s.tool)))
					continue;
				uint32 k = 0;
				for (const auto& [i, q] : s.need)
					k += owns(i) ? 1 : 0;
				if (k >= s.count)
					got(item);
			}
			for (const auto& [ref, items] : npc_items)
				if (!m.npcs[ref].g->unsure && std::all_of(m.npcs[ref].asks.begin(), m.npcs[ref].asks.end(), owns))
					for (const uint32 i : items)
						got(i);
			more = !work.empty();
		}
	};
	constexpr uint32 DIRECT = 1u << K_MOB | 1u << K_MAP | 1u << K_ANY | 1u << K_SHOP | 1u << K_CASH | 1u << K_HUNT | 1u << K_ACH;
	constexpr uint32 MAYBE = 1u << K_NPC | 1u << K_QUEST | 1u << K_EVENT | 1u << K_INST | 1u << K_INV | 1u << K_QDROP;
	// primeiro sem a loja de cash (e as lojas de NPC que cobram em cash); depois com ela: a diferença é o que só ela dá (#1853)
	std::vector<uint8> can(n, 0);
	for (uint32 i = 0; i < n; ++i)
		for (const s_src& s : m.src[i])
			if ((DIRECT >> s.k & 1) != 0 && s.k != K_CASH && !(s.k == K_SHOP && m.shops[s.ref].coin == 1))
				can[i] = 1;
	close(can);
	m.sem = can;
	std::vector<uint32> work;
	m.loja.assign(n, 0);
	for (const s_cash_view& c : m.cash)
		if (const auto a = m.at.find(c.item); a != m.at.end() && !m.loja[a->second]) {
			m.loja[a->second] = 1;
			work.push_back(a->second);
		}
	while (!work.empty()) {   // de caixa em caixa, só pelas que a loja é a única a dar
		const uint32 i = work.back();
		work.pop_back();
		if (m.sem[i])
			continue;
		if (const auto b = m.boxes.find(m.ids[i]); b != m.boxes.end())
			for (const auto& [item, p] : b->second)
				if (const auto a = m.at.find(item); a != m.at.end() && !m.loja[a->second]) {
					m.loja[a->second] = 1;
					work.push_back(a->second);
				}
	}
	for (uint32 i = 0; i < n; ++i)
		for (const s_src& s : m.src[i])
			if ((DIRECT >> s.k & 1) != 0)
				can[i] = 1;
	close(can);
	std::vector<uint8> maybe = can;
	for (uint32 i = 0; i < n; ++i)
		for (const s_src& s : m.src[i])
			if ((MAYBE >> s.k & 1) != 0)
				maybe[i] = 1;
	close(maybe);
	m.group.resize(n);
	for (uint32 i = 0; i < n; ++i)
		m.group[i] = itemedit_off(m.ids[i]) ? 2 : can[i] ? 0 : maybe[i] ? 1 : 2;

	// ---- melhor caminho: a maior chance por tentativa (um abate, uma compra, uma abertura), de caixa em caixa
	m.best.assign(n, 0);
	m.pick.assign(n, -1);
	const auto best_of = [&m](uint32 id) { const auto a = m.at.find(id); return a != m.at.end() ? m.best[a->second] : 0.; };
	for (int32 turn = 0; turn < 12; ++turn) {
		bool moved = false;
		for (uint32 i = 0; i < n; ++i) {
			if (m.group[i] != 0)
				continue;
			for (size_t k = 0; k < m.src[i].size(); ++k) {
				const s_src& s = m.src[i][k];
				double p = 0;
				if (s.k == K_MOB || s.k == K_MAP || s.k == K_ANY)
					p = s.p;
				else if (s.k == K_SHOP)
					p = 1;
				else if (s.k == K_CASH)
					p = .99;
				else if (s.k == K_HUNT || s.k == K_ACH)
					p = .01;
				else if (s.k == K_OWN || s.k == K_BOX) {
					const uint32 box = s.k == K_OWN ? m.own[s.ref].item : s.ref;
					p = best_of(box) * (s.p >= 0 ? s.p : s.p == CHOOSE ? 1. : 1. / std::max<size_t>(1, m.boxes[box].size()));
				} else if (s.k == K_BARTER || s.k == K_SYNTH || s.k == K_CRAFT) {
					const s_swap& w = m.swaps[s.ref];
					p = w.tool != 0 ? best_of(w.tool) : 1;
					if (w.count >= w.need.size())
						for (const auto& [id, q] : w.need)
							p = std::min(p, best_of(id) / std::max<uint32>(1, q));
					p *= s.k == K_SYNTH ? .01 : .98;
				} else if (s.k == K_NPC) {
					if (m.npcs[s.ref].g->unsure)
						continue;
					p = .5;
					for (const uint32 id : m.npcs[s.ref].asks)
						p = std::min(p, best_of(id) * .5);
				}
				if (p > m.best[i] * 1.0000001) {
					m.best[i] = p;
					m.pick[i] = static_cast<int32>(k);
					moved = true;
				}
			}
		}
		if (!moved)
			break;
	}

	// ---- motivos: a causa na ponta, passando pelas caixas do mesmo grupo
	std::unordered_map<std::string, uint32> text_at;
	const auto text = [&](const std::string& s) {
		const auto [it, fresh] = text_at.emplace(s, static_cast<uint32>(m.texts.size()));
		if (fresh)
			m.texts.push_back(s);
		return it->second;
	};
	text("");
	std::unordered_map<uint32, std::string> off;  // item -> evento desligado que o daria
	for (const auto& [event, g] : g_scan.off) {
		std::set<uint32> items;
		give_items(g, items);
		for (const uint32 id : items)
			off.emplace(id, event);
	}
	m.code.assign(n, C_NONE);
	m.via.assign(n, 0);
	m.text.assign(n, 0);
	using t_step = std::tuple<uint8, uint32, uint32, uint32, uint32>;  // código, caixas no meio, item, próxima caixa, texto
	std::priority_queue<t_step, std::vector<t_step>, std::greater<t_step>> heap;
	const auto mob_name = [](uint32 id) { const std::shared_ptr<s_mob_db> d = mob_db.find(id); return d != nullptr ? d->jname : std::string(); };
	for (uint32 i = 0; i < n; ++i) {
		const uint32 id = m.ids[i];
		if (m.group[i] == 0)
			continue;
		uint8 c = C_MAX;
		std::string t;
		const auto see = [&](e_c code, const std::string& what) {
			if (code < c) {
				c = code;
				t = what;
			}
		};
		bool boxed = false;
		for (const s_src& s : m.src[i]) {
			boxed = boxed || s.k == K_BOX || s.k == K_OWN;
			if (m.group[i] == 1) {
				if (s.k == K_NPC || s.k == K_QUEST || s.k == K_EVENT || s.k == K_INST)
					see(s.k == K_NPC ? C_NPC : s.k == K_QUEST ? C_QUEST : s.k == K_EVENT ? C_EVENT : C_INST, m.npcs[s.ref].g->name);
				else if (s.k == K_QDROP)
					see(C_QUEST, m.names[s.ref]);
				else if (s.k == K_INV)
					see(C_INST, mob_name(s.ref));
			} else if (s.k == K_NOMOB)
				see(C_NOMOB, mob_name(s.ref));
			else if (s.k == K_BARTER || s.k == K_SYNTH || s.k == K_CRAFT)
				see(C_SWAP, m.swaps[s.ref].name);
		}
		if (m.group[i] == 2) {
			if (itemedit_off(id))
				see(C_OFF, "");
			else if (m.boxes.count(id) != 0 && m.open.count(id) == 0 && std::any_of(m.own.begin(), m.own.end(), [id](const s_box_view& b) { return b.item == id; }))
				see(C_CLOSED, "");
			if (const auto e = off.find(id); e != off.end())
				see(C_EVOFF, e->second);
			if (c == C_MAX && !boxed)
				c = C_NONE;
		}
		if (c != C_MAX)
			heap.emplace(c, 0, i, 0, text(t));
	}
	std::vector<uint8> done(n, 0);
	while (!heap.empty()) {
		const auto [c, hops, i, via, t] = heap.top();
		heap.pop();
		if (done[i])
			continue;
		done[i] = 1;
		m.code[i] = c;
		m.via[i] = via;
		m.text[i] = t;
		if (const auto b = m.boxes.find(m.ids[i]); b != m.boxes.end())
			for (const auto& [item, p] : b->second)
				if (const auto a = m.at.find(item); a != m.at.end() && !done[a->second] && m.group[a->second] == m.group[i])
					heap.emplace(c, hops + 1, a->second, m.ids[i], t);
	}
	for (uint32 i = 0; i < n; ++i)
		if (!done[i] && m.group[i] == 1)  // laço de caixas ou troca com algo de quest
			m.code[i] = C_QUEST;
	g_model = std::move(m);
}

// ------------------------------------------------------------------ respostas

std::string b36(uint32 v) {
	std::string s;
	do
		s.insert(s.begin(), "0123456789abcdefghijklmnopqrstuvwxyz"[v % 36]);
	while ((v /= 36) != 0);
	return s;
}
struct s_deltas {
	std::string s;
	uint32 last = 0;
	void add(uint32 id) {
		s += (s.empty() ? "" : ".") + b36(id - last);
		last = id;
	}
};
std::string json_text(const std::string& s) { return "\"" + craft::json_esc(s.c_str()) + "\""; }
std::string ppm(double p) { return p < 0 ? std::to_string(static_cast<int32>(p)) : std::to_string(static_cast<int64>(std::llround(std::min(1., p) * 1000000))); }
/// Tipo de origem do filtro da janela.
const char* way_of(e_k k) {
	switch (k) {
		case K_MOB: case K_MAP: case K_INV: case K_NOMOB: case K_ANY: return "mob";
		case K_OWN: return "own";
		case K_BOX: return "box";
		case K_CASH: return "cash";
		case K_SHOP: return "shop";
		case K_BARTER: case K_SYNTH: case K_CRAFT: return "swap";
		default: return "npc";
	}
}

void replies() {
	const s_model& m = g_model;
	const size_t n = m.ids.size();
	s_deltas grp[2], loja[3];
	std::map<std::string, s_deltas> kinds;
	for (const uint32 id : caixas_fora_itens())
		loja[2].add(id);
	std::string why, best;
	std::vector<std::string> names;
	std::unordered_map<std::string, uint32> name_at;
	const auto name = [&](const std::string& s) {
		const auto [it, fresh] = name_at.emplace(s, static_cast<uint32>(names.size()));
		if (fresh)
			names.push_back(s);
		return it->second;
	};
	for (uint32 i = 0; i < n; ++i) {
		const uint32 id = m.ids[i];
		if (m.group[i] < 2)
			grp[m.group[i]].add(id);
		if (m.group[i] == 0 && !m.sem[i])
			loja[0].add(id);
		else if (m.loja[i] && m.sem[i])
			loja[1].add(id);
		std::set<std::string> ways;
		for (const s_src& s : m.src[i])
			ways.insert(way_of(s.k));
		for (const std::string& w : ways)
			kinds[w].add(id);
		if (m.group[i] != 0 && (m.code[i] != C_NONE || m.via[i] != 0))
			why += (why.empty() ? "[" : ",[") + std::to_string(id) + "," + std::to_string(m.code[i]) + "," + std::to_string(m.via[i]) + "," + std::to_string(m.text[i]) + "]";
		if (m.group[i] != 0 || m.pick[i] < 0)
			continue;
		const s_src& s = m.src[i][m.pick[i]];
		uint32 a = 0;
		std::string v = ppm(s.p), map;
		if (s.k == K_MOB) {
			const std::shared_ptr<s_mob_db> mob = mob_db.find(s.ref);
			a = name(mob != nullptr ? mob->jname : "");
		} else if (s.k == K_MAP)
			map = mapindex_id2name(static_cast<uint16>(s.ref));
		else if (s.k == K_OWN)
			a = m.own[s.ref].item;
		else if (s.k == K_BOX)
			a = s.ref;
		else if (s.k == K_CASH)
			v = std::to_string(m.cash[s.ref].price);
		else if (s.k == K_SHOP) {
			a = name(m.shops[s.ref].name);
			v = std::to_string(m.shops[s.ref].price);
			map = m.shops[s.ref].map;
		} else if (s.k == K_BARTER || s.k == K_SYNTH || s.k == K_CRAFT) {
			a = s.k == K_SYNTH ? m.swaps[s.ref].tool : name(m.swaps[s.ref].name);
			v = "0";
			map = m.swaps[s.ref].map;
		} else if (s.k == K_ACH) {
			a = name(m.names[s.ref]);
			v = "0";
		} else if (s.k == K_HUNT || s.k == K_NPC) {
			a = name(m.npcs[s.ref].g->name);
			v = "0";
			map = m.npcs[s.ref].g->map;
		}
		best += (best.empty() ? "[" : ",[") + std::to_string(id) + "," + std::to_string(s.k) + "," + std::to_string(a) + "," + v + (map.empty() || map == "-" ? "" : ",\"" + map + "\"") + "]";
	}
	std::string k, c, t;
	for (const auto& [w, d] : kinds)
		k += (k.empty() ? "\"" : ",\"") + w + "\":\"" + d.s + "\"";
	for (const char* x : CODE)
		c += (c.empty() ? "\"" : ",\"") + std::string(x) + "\"";
	for (const std::string& x : m.texts)
		t += (t.empty() ? "" : ",") + json_text(x);
	const std::string all = "\"s\":[\"" + grp[0].s + "\",\"" + grp[1].s + "\"],\"lo\":[\"" + loja[0].s + "\",\"" + loja[1].s + "\",\"" + loja[2].s + "\"],\"k\":{" + k + "},\"c\":[" + c + "],\"w\":[" + why + "],\"t\":[" + t + "]";
	std::string kd, nm;
	for (const char* x : KIND)
		kd += (kd.empty() ? "\"" : ",\"") + std::string(x) + "\"";
	for (const std::string& x : names)
		nm += (nm.empty() ? "" : ",") + json_text(x);
	const std::string b = "{\"b\":[" + best + "],\"t\":[" + nm + "],\"k\":[" + kd + "]}";
	if (all != g_all || b != g_best) {
		g_all = all;
		g_best = b;
		++g_version;
	}
}

/// Em dia? Senão, refaz. false = a leitura dos scripts ainda não terminou.
bool fresh() {
	if (g_future.valid()) {
		if (g_future.wait_for(std::chrono::seconds(0)) != std::future_status::ready)
			return false;
		g_scan = g_future.get();
		g_dirty = true;
	}
	if (g_dirty || g_cfg != config_version() || DIFF_TICK(gettick(), g_built) >= REBUILD) {
		const t_tick start = gettick_nocache();
		g_dirty = false;
		g_cfg = config_version();
		build();
		replies();
		g_built = gettick();
		const t_tick ms = DIFF_TICK(gettick_nocache(), start);
		if (ms > 400)
			ShowWarning("Midgard: a conta do Banco de itens levou %d ms.\n", static_cast<int32>(ms));
	}
	return true;
}

/// Marcas da conta: item -> 1 quero incluir, 2 não quero. Lidas do banco uma vez por conta.
std::unordered_map<uint32, std::map<uint32, uint8>> g_marks;
std::map<uint32, uint8>* marks_of(uint32 account) {
	const auto it = g_marks.find(account);
	if (it != g_marks.end())
		return &it->second;
	if (SQL_ERROR == Sql_Query(mmysql_handle, "SELECT `item_id`, `marca` FROM `midgard_banco_marca` WHERE `account_id` = %u", account)) {
		Sql_ShowDebug(mmysql_handle);
		return nullptr;
	}
	auto& out = g_marks[account];
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		char *a = nullptr, *b = nullptr;
		Sql_GetData(mmysql_handle, 0, &a, nullptr);
		Sql_GetData(mmysql_handle, 1, &b, nullptr);
		if (a != nullptr && b != nullptr)
			out[static_cast<uint32>(std::strtoul(a, nullptr, 10))] = static_cast<uint8>(std::atoi(b));
	}
	Sql_FreeResult(mmysql_handle);
	return &out;
}

std::string mark(map_session_data* sd, std::istringstream& in) {
	int32 v = -1;
	std::string list;
	in >> v >> list;
	if (v < 0 || v > 2 || list.empty() || list.find_first_not_of("0123456789,") != std::string::npos)
		return "err|Pedido incompleto.";
	const uint32 account = conta_de(*sd);
	auto* marks = marks_of(account);
	if (marks == nullptr)
		return "err|Não consegui ler as marcas; veja o log do servidor.";
	std::set<uint32> ids;
	std::istringstream parts(list);
	for (std::string p; std::getline(parts, p, ',');)
		if (const uint32 id = static_cast<uint32>(std::strtoul(p.c_str(), nullptr, 10)); item_db.exists(id))
			ids.insert(id);
	std::string values, plain;
	for (const uint32 id : ids) {
		values += (values.empty() ? "(" : ",(") + std::to_string(account) + "," + std::to_string(id) + "," + std::to_string(v) + ",UTC_TIMESTAMP())";
		plain += (plain.empty() ? "" : ",") + std::to_string(id);
	}
	if (ids.empty())
		return "ok|{\"n\":0}";
	const std::string q = v == 0 ? "DELETE FROM `midgard_banco_marca` WHERE `account_id` = " + std::to_string(account) + " AND `item_id` IN (" + plain + ")"
		: "INSERT INTO `midgard_banco_marca` (`account_id`, `item_id`, `marca`, `at`) VALUES " + values + " ON DUPLICATE KEY UPDATE `marca` = VALUES(`marca`), `at` = VALUES(`at`)";
	if (SQL_ERROR == Sql_QueryStr(mmysql_handle, q.c_str())) {
		Sql_ShowDebug(mmysql_handle);
		return "err|Não consegui gravar.";
	}
	for (const uint32 id : ids)
		if (v == 0)
			marks->erase(id);
		else
			(*marks)[id] = static_cast<uint8>(v);
	return "ok|{\"n\":" + std::to_string(ids.size()) + "}";
}

std::string everything(map_session_data* sd, std::istringstream& in) {
	uint32 have = 0;
	in >> have;
	if (have == g_version)
		return "ok|{\"v\":" + std::to_string(g_version) + ",\"same\":1}";
	s_deltas m[2];
	if (const auto* marks = marks_of(conta_de(*sd)); marks != nullptr)
		for (const auto& [id, v] : *marks)
			if (v == 1 || v == 2)
				m[v - 1].add(id);
	return "ok|{\"v\":" + std::to_string(g_version) + ",\"gm\":" + (pc_get_group_level(sd) >= GM_LEVEL ? "1" : "0") + "," + g_all + ",\"m\":[\"" + m[0].s + "\",\"" + m[1].s + "\"]}";
}

std::string pairs(const std::vector<std::pair<uint32, uint32>>& list) {
	std::string s;
	for (const auto& [a, b] : list)
		s += (s.empty() ? "[" : ",[") + std::to_string(a) + "," + std::to_string(b) + "]";
	return "[" + s + "]";
}
std::string at_map(const std::string& map, int32 x, int32 y) { return "\"" + (map == "-" ? std::string() : map) + "\"," + std::to_string(x) + "," + std::to_string(y); }

std::string item_page(map_session_data* sd, std::istringstream& in) {
	uint32 id = 0;
	in >> id;
	const s_model& m = g_model;
	const auto a = m.at.find(id);
	if (a == m.at.end())
		return "err|Item desconhecido.";
	std::map<std::string, std::string> out;
	const auto row = [&out](const char* list, const std::string& text) { out[list] += (out[list].empty() ? "[" : ",[") + text + "]"; };
	std::vector<s_src> src = m.src[a->second];
	std::stable_sort(src.begin(), src.end(), [](const s_src& x, const s_src& y) { return x.k != y.k ? x.k < y.k : x.p > y.p; });
	for (const s_src& s : src)
		switch (s.k) {
			case K_MOB: case K_INV: case K_NOMOB: {
				const std::shared_ptr<s_mob_db> mob = mob_db.find(s.ref);
				if (mob == nullptr)
					break;
				double p = s.p;  // com os bônus do personagem; prêmio de MVP não leva bônus
				for (const auto& d : mob->dropitem)
					if (d != nullptr && d->nameid == id && d->rate > 0)
						p = std::max(p, drop_with_bonus(sd, mob, d->rate) / 10000.);
				std::string maps, who;
				size_t total = 0;
				if (const auto w = m.where.find(s.ref); w != m.where.end()) {
					std::vector<std::pair<uint16, uint32>> list = w->second;
					std::stable_sort(list.begin(), list.end(), [](const auto& x, const auto& y) { return x.second > y.second; });
					total = list.size();
					for (size_t i = 0; i < std::min<size_t>(4, total); ++i)
						maps += (maps.empty() ? "[\"" : ",[\"") + std::string(mapindex_id2name(list[i].first)) + "\"," + std::to_string(list[i].second) + "]";
				}
				if (const auto c = m.caller.find(s.ref); c != m.caller.end())
					if (const std::shared_ptr<s_mob_db> by = mob_db.find(c->second); by != nullptr)
						who = by->jname;
				const int32 how = s.k == K_INV ? 1 : s.k == K_NOMOB ? 2 : total == 0 ? 3 : 0;
				row("mob", std::to_string(s.ref) + "," + json_text(mob->jname) + "," + std::to_string(mob->lv) + "," + (mob->get_bosstype() == BOSSTYPE_MVP ? "1" : "0") + "," + ppm(p) + ","
					+ std::to_string(how) + ",[" + maps + "]," + std::to_string(total) + "," + json_text(who));
				break;
			}
			case K_MAP:
				row("map", "\"" + std::string(mapindex_id2name(static_cast<uint16>(s.ref))) + "\"," + ppm(s.p));
				break;
			case K_ANY:
				row("any", ppm(s.p));
				break;
			case K_OWN: {
				const s_box_view& b = m.own[s.ref];
				row("own", "\"" + b.key + "\"," + std::to_string(b.item) + "," + ppm(s.p) + "," + ppm(b.per_kill / 100000.) + "," + std::to_string(b.items.size()));
				break;
			}
			case K_BOX:
				row("box", std::to_string(s.ref) + "," + ppm(s.p));
				break;
			case K_CASH:
				row("cash", std::to_string(m.cash[s.ref].price) + ",\"" + m.cash[s.ref].cat + "\"");
				break;
			case K_SHOP: {
				const s_shop& p = m.shops[s.ref];
				row("shop", json_text(p.name) + "," + at_map(p.map, p.x, p.y) + "," + std::to_string(p.price) + "," + std::to_string(p.coin));
				break;
			}
			case K_BARTER: case K_CRAFT: {
				const s_swap& w = m.swaps[s.ref];
				row("swap", std::string(s.k == K_BARTER ? "\"barter\"," : "\"craft\",") + json_text(w.name) + ",\"" + w.map + "\"," + pairs(w.need) + "," + std::to_string(w.zeny));
				break;
			}
			case K_SYNTH: {
				const s_swap& w = m.swaps[s.ref];
				row("swap", "\"synth\"," + std::to_string(w.tool) + "," + std::to_string(w.count) + "," + pairs(w.need) + ",0");
				break;
			}
			case K_ACH: case K_QDROP:
				row("npc", "\"" + std::string(KIND[s.k]) + "\"," + json_text(m.names[s.ref]) + ",\"\",0,0,\"\",[]");
				break;
			default: {
				const s_npc& w = m.npcs[s.ref];
				std::string asks;
				for (const uint32 i : w.asks)
					asks += (asks.empty() ? "" : ",") + std::to_string(i);
				row("npc", "\"" + std::string(KIND[s.k]) + "\"," + json_text(w.g->name) + "," + at_map(w.g->map, w.g->x, w.g->y) + "," + json_text(starts(w.g->file, "npc/") ? w.g->file.substr(4) : w.g->file) + ",[" + asks + "]");
			}
		}
	std::string s;
	for (const auto& [k, v] : out)
		s += ",\"" + k + "\":[" + v + "]";
	return "ok|{\"s\":" + std::to_string(m.group[a->second]) + s + "}";
}

std::string inside(std::istringstream& in) {
	uint32 id = 0;
	in >> id;
	const auto b = g_model.boxes.find(id);
	std::string s;
	if (b != g_model.boxes.end())
		for (const auto& [item, p] : b->second)
			s += (s.empty() ? "[" : ",[") + std::to_string(item) + "," + ppm(p) + "]";
	return "ok|[" + s + "]";
}

}  // namespace

void banco_init() {
	g_dirty = true;
	g_version = static_cast<uint32>(std::time(nullptr));   // o client guarda a versão: a contagem não pode recomeçar igual depois de reiniciar
	// só arquivo e texto: nada do servidor é tocado no thread
	g_future = std::async(std::launch::async, scan_all, npc_src_files);
}

void banco_final() {
	if (g_future.valid())
		g_future.wait();
	g_future = {};
	g_scan = {};
	g_model = {};
	g_marks.clear();
	g_chances.clear();
	g_all.clear();
	g_best.clear();
	g_dirty = true;
}

void banco_changed() { g_dirty = true; }

int32 banco_grupo(uint32 item) {
	if (g_future.valid())
		g_future.wait();
	fresh();
	const auto a = g_model.at.find(item);
	return a != g_model.at.end() ? g_model.group[a->second] : 2;
}

std::set<uint32> banco_loja_caixas() {
	if (g_future.valid())
		g_future.wait();
	fresh();
	std::set<uint32> out;
	for (const auto& [id, in] : g_model.boxes)
		if (const auto a = g_model.at.find(id); a != g_model.at.end() && g_model.loja[a->second] && !g_model.sem[a->second])
			out.insert(id);
	return out;
}

std::string banco_ler(const std::string& text) {
	s_scan s;
	read_npcs("npc/teste.txt", no_comments(text), true, s);
	std::string out;
	const auto list = [](const std::set<std::string>& l) { std::string r; for (const std::string& x : l) r += (r.empty() ? "" : ",") + x; return r; };
	for (const s_give& g : s.gives)
		out += "da:" + list(g.items) + (g.asks.empty() ? "" : " pede:" + list(g.asks)) + (g.quest ? " quest" : "") + (g.unsure ? " incerto" : "") + ";";
	for (const std::string& m : s.called)
		out += "mob:" + m + ";";
	for (const auto& [shop, w] : s.opens)
		out += "loja:" + shop + "=" + w.name + "@" + w.map + ";";
	return out;
}

int32 banco_ui(const int32 fd, map_session_data* sd, const char* message) {
	if (sd == nullptr || message == nullptr)
		return -1;
	std::istringstream in(message);
	std::string req, verb;
	in >> req >> verb;
	if (in.fail() || req.size() > 15 || req.find_first_not_of("0123456789") != std::string::npos)
		return -1;
	std::string out;
	if (!ready() || config_int("banco", "enabled", 1) == 0)
		out = "err|O Banco de itens está desligado no servidor.";
	else if (!sd->vars_ok || population_engine_is_population_pc(sd->id))
		out = "err|Personagem ainda carregando.";
	else if (verb == "marca")
		out = mark(sd, in);
	else if (!fresh())
		out = "err|O servidor ainda está lendo os NPCs. Tente de novo em alguns segundos.";
	else if (verb == "tudo")
		out = everything(sd, in);
	else if (verb == "melhor")
		out = "ok|" + g_best;
	else if (verb == "item")
		out = item_page(sd, in);
	else if (verb == "dentro")
		out = inside(in);
	else
		out = "err|Pedido desconhecido.";
	ui_reply(fd, req.c_str(), out);
	return 0;
}

}  // namespace midgard
