// Midgard -- peças da conversa: condições, ações, marcas, missões e código (épico 94). Formatos no npcpecas.hpp.
#include "npcpecas.hpp"

#include <algorithm>
#include <cstring>
#include <ctime>
#include <map>
#include <memory>

#include <common/random.hpp>
#include <common/showmsg.hpp>
#include <common/sql.hpp>
#include <common/strlib.hpp>
#include <common/timer.hpp>

#include "../clif.hpp"
#include "../itemdb.hpp"
#include "../log.hpp"
#include "../map.hpp"
#include "../mob.hpp"
#include "../npc.hpp"
#include "../party.hpp"
#include "../pc.hpp"
#include "../population_engine.hpp"
#include "../quest.hpp"
#include "../script.hpp"
#include "../skill.hpp"
#include "../unit.hpp"
#include "itemedit.hpp"
#include "midgard.hpp"
#include "npcedit.hpp"
#include "npctexto.hpp"

namespace midgard {
namespace {

using namespace npctexto;

constexpr size_t PIECES = 20, VALUES = 40, CODE_BYTES = 8000, TEXT_BYTES = 250, NAMES = 60, MARKS = 1000, CATALOG = 300, MISSIONS = 500;
constexpr int32 BIG = 2000000000, MISSION_MIN = 970001;

// ---------------------------------------------------------------- tabela

/// Tipo de cada valor: n:<mín>:<máx> número, i item, m marca, q missão, u ação guardada, b monstro, c classe, k skill, p mapa ou "-", w janela, x bênção,
/// t:<bytes> texto, s:<bytes> código, d dias. "*" no fim: o grupo de valores se repete.
struct s_spec { const char* key; bool act; const char* types; };
constexpr s_spec SPECS[] = {
	{ "nivel", false, "n:1:999" }, { "joblv", false, "n:1:999" }, { "classe", false, "c" }, { "grau", false, "n:1:3" }, { "sexo", false, "n:0:1" }, { "zeny", false, "n:1:2000000000" },
	{ "item", false, "i n:1:30000" }, { "vestido", false, "i n:0:20" }, { "skill", false, "k n:1:20" }, { "vaga", false, "n:1:600" }, { "marca", false, "m" }, { "semmarca", false, "m" },
	{ "conta", false, "m n:1:2000000000" }, { "missao", false, "q n:0:3" }, { "grupo", false, "n:2:12" }, { "cla", false, "" }, { "dia", false, "d" }, { "hora", false, "n:0:23 n:1:24" },
	{ "sorte", false, "n:1:100" }, { "codigo", false, "s:2000" },
	{ "cobra", true, "i n:1:30000" }, { "cobraz", true, "n:1:2000000000" }, { "da", true, "i n:1:30000" }, { "daz", true, "n:1:2000000000" }, { "exp", true, "n:0:2000000000 n:0:2000000000" },
	{ "sorteio", true, "i n:1:30000 n:1:1000000 *" }, { "troca", true, "i n:1:30000 i n:1:30000" }, { "marca", true, "m" }, { "tira", true, "m" }, { "soma", true, "m n:1:1000000" },
	{ "senha", true, "t:60" }, { "pede", true, "m n:0:2000000000 n:0:2000000000" }, { "bencao", true, "x n:1:20 n:1:240" }, { "cura", true, "" }, { "zera", true, "n:1:3" }, { "muda", true, "c" },
	{ "montaria", true, "" }, { "carrinho", true, "" }, { "falcao", true, "" }, { "salva", true, "p n:0:9999 n:0:9999" }, { "ident", true, "" }, { "mapa", true, "p n:0:9999 n:0:9999" },
	{ "efeito", true, "n:0:3000" }, { "espera", true, "n:1:60" }, { "avisa", true, "t:200" }, { "kafra", true, "" }, { "janela", true, "w" }, { "missao", true, "q" }, { "entrega", true, "q" },
	{ "ondas", true, "m0 n:1:60 b n:1:30 *" }, { "codigo", true, "s:8000" }, { "prepara", true, "s:8000" }, { "meu", true, "u" },
};
const s_spec* spec_of(const std::string& key, bool act) {
	for (const s_spec& s : SPECS)
		if (s.act == act && key == s.key)
			return &s;
	return nullptr;
}

struct s_buff { const char* key; const char* sc; int32 top; const char* name; };
/// Bênçãos da ação; os nomes para o jogador ficam no client (NpcPecas.js).
constexpr s_buff BUFFS[] = { { "bless", "SC_BLESSING", 10, "Blessing" }, { "agi", "SC_INCREASEAGI", 10, "Increase AGI" }, { "kyrie", "SC_KYRIE", 10, "Kyrie Eleison" }, { "magni", "SC_MAGNIFICAT", 5, "Magnificat" },
	{ "gloria", "SC_GLORIA", 5, "Gloria" }, { "impo", "SC_IMPOSITIO", 5, "Impositio Manus" }, { "angelus", "SC_ANGELUS", 10, "Angelus" }, { "assum", "SC_ASSUMPTIO", 5, "Assumptio" },
	{ "suffra", "SC_SUFFRAGIUM", 3, "Suffragium" }, { "provi", "SC_PROVIDENCE", 5, "Providence" }, { "wp", "SC_WEAPONPERFECTION", 10, "Weapon Perfection" }, { "ot", "SC_OVERTHRUST", 5, "Overthrust" },
	{ "renov", "SC_RENOVATIO", 4, "Renovatio" }, { "expia", "SC_EXPIATIO", 5, "Expiatio" }, { "secra", "SC_SECRAMENT", 5, "Sacrament" }, { "kaupe", "SC_KAUPE", 3, "Kaupe" }, { "kaizel", "SC_KAIZEL", 7, "Kaizel" },
	{ "aspd", "SC_ASPDPOTION2", 1, "Awakening Potion" } };
const s_buff* buff_of(const std::string& key) {
	for (const s_buff& b : BUFFS)
		if (key == b.key)
			return &b;
	return nullptr;
}

// ---------------------------------------------------------------- banco

bool run(const std::string& sql) {
	if (SQL_ERROR != Sql_QueryStr(mmysql_handle, sql.c_str()))
		return true;
	Sql_ShowDebug(mmysql_handle);
	return false;
}
std::vector<std::vector<std::string>> rows_of(const std::string& sql, size_t cols) {
	std::vector<std::vector<std::string>> out;
	if (!run(sql))
		return out;
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		std::vector<std::string> row(cols);
		for (size_t i = 0; i < cols; ++i) {
			char* d = nullptr;
			Sql_GetData(mmysql_handle, i, &d, nullptr);
			row[i] = d != nullptr ? d : "";
		}
		out.push_back(row);
	}
	Sql_FreeResult(mmysql_handle);
	return out;
}

struct s_mark { std::string name; bool account = false; int32 term = 0; };   // nome em encodeURIComponent; prazo 0 nunca, 1 dia, 2 semana
std::map<int32, s_mark> g_marks;
struct s_own { std::string name, code; };                                     // nome em encodeURIComponent, código decodificado
std::map<int32, s_own> g_own;
struct s_mission {
	std::string text, name, about;
	std::vector<std::pair<int32, int32>> kills, items;
	int32 repeat = 0, hours = 0;
};
std::map<int32, s_mission> g_missions;
std::map<std::string, std::shared_ptr<script_code>> g_code;   // contas já compiladas

// ---------------------------------------------------------------- tempo

/// O dia de hoje (1) ou a segunda-feira desta semana (2), como 20261231.
int32 period_of(int32 term) {
	time_t now = time(nullptr);
	struct tm t = *localtime(&now);
	if (term == 2) {
		t.tm_mday -= (t.tm_wday + 6) % 7;
		t.tm_hour = 12;
		mktime(&t);
	}
	return (t.tm_year + 1900) * 10000 + (t.tm_mon + 1) * 100 + t.tm_mday;
}
std::string mark_var(int32 id, const s_mark& m, bool stamp) { return std::string(m.account ? "#" : "") + "NM" + std::to_string(id) + (stamp ? "d" : ""); }
int32 count_item(const map_session_data& sd, int32 id) {
	int32 n = 0;
	for (int32 i = 0; i < MAX_INVENTORY; ++i)
		if (const item& it = sd.inventory.u.items_inventory[i]; static_cast<int32>(it.nameid) == id && it.equip == 0 && it.expire_time == 0)
			n += it.amount;
	return n;
}
std::string item_name(int32 id) {
	const std::shared_ptr<item_data> it = item_db.find(static_cast<t_itemid>(id));
	return it != nullptr ? it->ename : "#" + std::to_string(id);
}
std::string mob_name(int32 id) {
	const std::shared_ptr<s_mob_db> it = mob_db.find(id);
	return it != nullptr ? it->jname : "#" + std::to_string(id);
}
std::string dots(int64 n) {
	std::string s = std::to_string(n);
	for (int32 i = static_cast<int32>(s.size()) - 3; i > 0; i -= 3)
		s.insert(static_cast<size_t>(i), ".");
	return s;
}
/// O rAthena não aceita a barra de escape logo depois de um byte acima de 0x7e: ali o texto é partido em dois, somados.
std::string quoted(const std::string& s) {
	std::string o = "\"";
	for (const char c : s) {
		if (c == '"' || c == '\\') {
			if (static_cast<unsigned char>(o.back()) > 0x7e)
				o += "\"+\"";
			o += '\\';
		}
		o += c;
	}
	return o + "\"";
}

// ---------------------------------------------------------------- missões

const quest* log_of(const map_session_data& sd, int32 id) {
	for (int32 i = 0; i < sd.num_quests; ++i)
		if (sd.quest_log[i].quest_id == id)
			return &sd.quest_log[i];
	return nullptr;
}
std::string stamp_var(int32 id) { return "NQ" + std::to_string(id); }
std::string mission_parse(const std::string& text, s_mission& o) {
	std::map<std::string, std::string> f;
	for (const std::string& part : split(text, ';'))
		if (part.size() < 2 || part[1] != '=' || std::strchr("ndkirh", part[0]) == nullptr || !f.emplace(part.substr(0, 1), part.substr(2)).second)
			return "Missão inválida.";
	if (!unpct(f["n"], o.name) || blank(o.name) || o.name.size() > NAMES)
		return "Dê um nome de até 60 letras à missão.";
	if (!unpct(f["d"], o.about) || o.about.size() > 1000)
		return "A descrição da missão vai até 1.000 letras.";
	for (const unsigned char c : o.name)
		if (c < 32)
			return "Nome inválido.";
	for (const auto& [key, to, top, max] : { std::tuple<const char*, std::vector<std::pair<int32, int32>>*, size_t, int32>{ "k", &o.kills, 3, 30000 }, { "i", &o.items, 10, 30000 } })
		for (const std::string& one : split(f[key], ',')) {
			const std::vector<std::string> v = split(one, '.');
			if (v.size() != 2 || !digits(v[0]) || !digits(v[1], 5) || npctexto::num(v[1]) < 1 || npctexto::num(v[1]) > max || to->size() >= top)
				return *key == 'k' ? "A missão pede até 3 monstros." : "A missão pede até 10 itens.";
			for (const auto& other : *to)
				if (other.first == npctexto::num(v[0]))
					return "Há algo repetido no que a missão pede.";
			to->emplace_back(npctexto::num(v[0]), npctexto::num(v[1]));
		}
	if (!digits(f["r"], 1) || (o.repeat = npctexto::num(f["r"])) > 2 || !digits(f["h"], 4) || (o.hours = npctexto::num(f["h"])) > 720)
		return "Confira a repetição e o prazo (até 720 horas).";
	o.text = "n=" + pct(o.name) + ";d=" + pct(o.about);
	for (const auto& [key, list] : { std::pair<const char*, std::vector<std::pair<int32, int32>>*>{ ";k=", &o.kills }, { ";i=", &o.items } })
		for (size_t i = 0; i < list->size(); ++i)
			o.text += (i == 0 ? key : ",") + std::to_string((*list)[i].first) + "." + std::to_string((*list)[i].second);
	o.text += ";r=" + std::to_string(o.repeat) + ";h=" + std::to_string(o.hours);
	return "";
}
/// Põe a missão no quest_db em memória: é ele que conta os abates, grava e mostra no diário.
void mission_put(int32 id, const s_mission& m) {
	auto q = std::make_shared<s_quest_db>();
	q->id = id;
	q->time = static_cast<time_t>(m.hours) * 3600;
	q->time_at = false;
	q->time_week = -1;
	q->name = m.name;
	for (size_t i = 0; i < m.kills.size(); ++i) {
		auto k = std::make_shared<s_quest_objective>();
		k->index = static_cast<uint16>(i);
		k->mob_id = static_cast<uint16>(m.kills[i].first);
		k->count = static_cast<uint16>(m.kills[i].second);
		k->min_level = k->max_level = 0;
		k->race = RC_ALL;
		k->size = SZ_ALL;
		k->element = ELE_ALL;
		k->mapid = -1;
		q->objectives.push_back(k);
	}
	quest_db.put(id, q);
}
void missions_ready() {   // o @reloadquestdb apaga as nossas
	for (const auto& [id, m] : g_missions)
		if (quest_db.find(id) == nullptr)
			mission_put(id, m);
}

// ---------------------------------------------------------------- código

/// Compila uma vez só. nullptr = não compila.
script_code* code_of(const std::string& expr) {
	const auto it = g_code.find(expr);
	if (it != g_code.end())
		return it->second.get();
	if (g_code.size() > 500)
		g_code.clear();
	script_code* code = parse_script(("{ @npcse = (" + expr + ") ? 1 : 0; end; }").c_str(), "midgard/npcpecas", 1, 0);
	g_code[expr] = std::shared_ptr<script_code>(code, [](script_code* c) { if (c != nullptr) script_free_code(c); });
	return code;
}
bool braces_ok(const std::string& s) {
	int32 depth = 0;
	for (size_t i = 0; i < s.size(); ++i) {
		if (s[i] == '/' && i + 1 < s.size() && s[i + 1] == '/')
			while (i + 1 < s.size() && s[i + 1] != '\n')
				++i;
		else if (s[i] == '/' && i + 1 < s.size() && s[i + 1] == '*') {
			i = s.find("*/", i + 2);
			if (i == std::string::npos)
				return false;
			++i;
		} else if (s[i] == '"')
			while (++i < s.size() && s[i] != '"')
				i += s[i] == '\\';
		else if (s[i] == '{')
			++depth;
		else if (s[i] == '}' && --depth < 0)
			return false;
	}
	return depth == 0;
}
std::string code_why(const std::string& code) {
	if (!braces_ok(code))
		return "confira as chaves { }.";
	return itemedit_script_why("{ " + code + "\nend;\n}\n", "midgard/npcpecas");
}
std::string expr_why(const std::string& expr) {
	if (expr.find(';') != std::string::npos || expr.find('\n') != std::string::npos || !braces_ok(expr))
		return "a condição é uma conta só, sem ponto e vírgula.";
	return itemedit_script_why("{ @npcse = (" + expr + ") ? 1 : 0; end; }", "midgard/npcpecas");
}

bool cond_ok(map_session_data& sd, const s_piece& p, int32 npc) {
	const std::string& k = p.key;
	const int32 a = p.num(0), b = p.num(1);
	if (k == "nivel")
		return sd.status.base_level >= static_cast<uint32>(a);
	if (k == "joblv")
		return sd.status.job_level >= static_cast<uint32>(a);
	if (k == "sexo")
		return sd.status.sex == a;
	if (k == "zeny")
		return sd.status.zeny >= a;
	if (k == "classe") {
		const uint64 want = pc_jobid2mapid(static_cast<uint16>(a));   // compara até o grau da classe escolhida: Knight vale para Rune Knight
		const uint64 mask = (want & 0xf0000) != 0 ? MAPID_FOURTHMASK : (want & 0xf000) != 0 ? MAPID_THIRDMASK : (want & 0xf00) != 0 ? MAPID_SECONDMASK : MAPID_FIRSTMASK;
		return (sd.class_ & mask) == (want & mask);
	}
	if (k == "grau")
		return (sd.class_ & (a == 1 ? JOBL_UPPER : a == 2 ? JOBL_THIRD : JOBL_FOURTH)) != 0;
	if (k == "item")
		return count_item(sd, a) >= b;
	if (k == "vestido") {
		for (int32 i = 0; i < MAX_INVENTORY; ++i)
			if (const item& it = sd.inventory.u.items_inventory[i]; it.equip != 0 && static_cast<int32>(it.nameid) == a && it.refine >= b)
				return true;
		return false;
	}
	if (k == "skill")
		return pc_checkskill(&sd, static_cast<uint16>(a)) >= b;
	if (k == "vaga")
		return pc_inventoryblank(&sd) >= a;
	if (k == "marca")
		return mark_get(sd, a) > 0;
	if (k == "semmarca")
		return mark_get(sd, a) <= 0;
	if (k == "conta")
		return mark_get(sd, a) >= b;
	if (k == "missao")
		return mission_state(sd, a) == b;
	if (k == "cla")
		return sd.status.guild_id != 0;
	if (k == "grupo") {
		const party_data* party = sd.status.party_id != 0 ? party_search(sd.status.party_id) : nullptr;
		int32 n = 0;
		for (int32 i = 0; party != nullptr && i < MAX_PARTY; ++i)
			n += party->data[i].sd != nullptr;
		return n >= a;
	}
	if (k == "dia" || k == "hora") {
		const time_t now = time(nullptr);
		const struct tm t = *localtime(&now);
		if (k == "dia")
			return p.v[0][t.tm_wday] == '1';
		return a < b ? t.tm_hour >= a && t.tm_hour < b : t.tm_hour >= a || t.tm_hour < b;   // 22 a 4: passa da meia-noite
	}
	if (k == "sorte")
		return static_cast<int32>(rnd() % 100) < a;
	if (k == "codigo") {
		script_code* code = code_of(p.v[0]);
		if (code == nullptr)
			return false;
		pc_setreg2(&sd, "@npcse", 0);
		run_script(code, 0, sd.id, npc);
		return pc_readreg2(&sd, "@npcse") != 0;
	}
	return false;
}

// ---------------------------------------------------------------- ondas

struct s_waves {
	int32 mark = 0, step = 0;
	int16 m = -1, x = 0, y = 0;
	t_tick until = 0, next = 0;
	std::vector<std::pair<int32, int32>> list;
	std::vector<int32> alive;              // gid
};
std::map<uint32, s_waves> g_waves;         // char_id
void waves_say(map_session_data& sd, const std::string& text) { clif_displaymessage(sd.fd, text.c_str()); }
void waves_clear(s_waves& w) {
	for (const int32 gid : w.alive)
		if (mob_data* md = map_id2md(gid); md != nullptr)
			unit_free(md, CLR_OUTSIGHT);
	w.alive.clear();
}

}  // namespace

int32 s_piece::num(size_t i) const { return i < v.size() ? npctexto::num(v[i]) : 0; }

// ---------------------------------------------------------------- texto

std::string pieces_parse(const std::string& s, bool act, t_pieces& out) {
	const char* bad = act ? "ação inválida." : "condição inválida.";
	for (const std::string& one : split(s, act ? ',' : '+')) {
		const size_t at = one.find('~');
		s_piece p;
		p.key = one.substr(0, at);
		const s_spec* spec = spec_of(p.key, act);
		if (spec == nullptr)
			return bad;
		if (at != std::string::npos && at + 1 < one.size())
			for (const std::string& raw : split(one.substr(at + 1), '~')) {
				std::string v;
				if (!unpct(raw, v))
					return bad;
				p.v.push_back(v);
			}
		std::vector<std::string> types = split(spec->types, ' ');
		const bool many = !types.empty() && types.back() == "*";
		if (many) {
			types.pop_back();
			const size_t head = p.key == "ondas" ? 2 : 0, unit = types.size() - head;
			if (p.v.size() < types.size() || (p.v.size() - head) % unit != 0 || p.v.size() > VALUES)
				return p.key == "ondas" ? "escolha os monstros de cada onda." : "escolha os prêmios do sorteio.";
			while (types.size() < p.v.size())
				for (size_t i = 0; i < unit; ++i)
					types.push_back(types[head + i]);
		}
		if (p.v.size() != types.size())
			return bad;
		for (size_t i = 0; i < types.size(); ++i) {
			const std::vector<std::string> t = split(types[i], ':');
			const std::string& v = p.v[i];
			if (t[0] == "n") {
				if (!digits(v, 10) || std::strtoll(v.c_str(), nullptr, 10) > npctexto::num(t[2]) || npctexto::num(v) < npctexto::num(t[1]))
					return "confira os números.";
			} else if (t[0] == "m0") {
				if (!digits(v))
					return bad;
			} else if (std::strchr("imqubck", t[0][0]) != nullptr) {
				if (!digits(v) || (t[0] != "c" && npctexto::num(v) < 1))
					return t[0] == "m" ? "escolha a marca." : t[0] == "q" ? "escolha a missão." : t[0] == "i" ? "escolha o item." : bad;
			} else if (t[0] == "p") {
				if (v.empty() || v.size() > 15 || v.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-") != std::string::npos)
					return "escolha o mapa.";
			} else if (t[0] == "w") {
				if (v.empty() || v.size() > 40 || v.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_") != std::string::npos)
					return "escolha a janela.";
			} else if (t[0] == "x") {
				const s_buff* b = buff_of(v);
				if (b == nullptr || (i + 1 < p.v.size() && npctexto::num(p.v[i + 1]) > b->top))
					return b == nullptr ? bad : std::string(b->name) + " vai até o nível " + std::to_string(b->top) + ".";
			} else if (t[0] == "d") {
				if (v.size() != 7 || v.find_first_not_of("01") != std::string::npos || v.find('1') == std::string::npos)
					return "escolha pelo menos um dia.";
			} else {   // t e s
				if (blank(v) || v.size() > static_cast<size_t>(npctexto::num(t[1])))
					return t[0] == "s" ? "escreva o código (até 8.000 letras)." : "escreva o texto.";
				for (const unsigned char c : v)
					if (c < 32 && !(t[0] == "s" && (c == '\n' || c == '\t')))
						return bad;
			}
		}
		if ((p.key == "exp" && p.num(0) == 0 && p.num(1) == 0) || (p.key == "pede" && p.num(1) > p.num(2)))
			return "confira os números.";
		out.push_back(p);
	}
	return out.size() > PIECES ? "cabem até 20." : "";
}
std::string pieces_text(const t_pieces& list, bool act) {
	std::string s;
	for (const s_piece& p : list) {
		s += (s.empty() ? "" : act ? "," : "+") + p.key + "~";
		for (size_t i = 0; i < p.v.size(); ++i)
			s += (i == 0 ? "" : "~") + pct(p.v[i]);
	}
	return s;
}
bool pieces_use(const t_pieces& list, const char* key, int32 id) {
	const std::string want = key;
	for (const s_piece& p : list) {
		const std::string& k = p.key;
		const bool mark = k == "marca" || k == "semmarca" || k == "conta" || k == "tira" || k == "soma" || k == "pede" || k == "ondas";
		if (((want == "marca" && mark) || (want == "meu" && k == "meu") || (want == "missao" && (k == "missao" || k == "entrega"))) && p.num(0) == id)
			return true;
	}
	return false;
}
std::string pieces_check(const t_pieces& list, bool act) {
	int32 ends = 0;
	for (const s_piece& p : list) {
		const s_spec* spec = spec_of(p.key, act);
		std::vector<std::string> types = split(spec->types, ' ');
		if (!types.empty() && types.back() == "*") {
			types.pop_back();
			const size_t head = p.key == "ondas" ? 2 : 0, unit = types.size() - head;
			while (types.size() < p.v.size())
				for (size_t i = 0; i < unit; ++i)
					types.push_back(types[head + i]);
		}
		for (size_t i = 0; i < types.size(); ++i) {
			const int32 id = p.num(i);
			const std::string& t = types[i];
			if (t == "i") {
				const std::shared_ptr<item_data> it = item_db.find(static_cast<t_itemid>(id));
				if (it == nullptr)
					return "o item " + std::to_string(id) + " não existe no servidor.";
				const bool takes = p.key == "cobra" || (p.key == "troca" && i == 0);
				if (takes && !itemdb_isstackable2(it.get()))
					return it->ename + " não empilha: só dá para cobrar item que empilha, para não levar um equipamento seu com refino ou carta.";
				if (!takes && act && !itemdb_isstackable2(it.get()) && p.num(i + 1) > 20)
					return "dê no máximo 20 de um item que não empilha.";
			} else if ((t == "m" || (t == "m0" && id != 0)) && g_marks.count(id) == 0)
				return "a marca que ela usa não existe mais.";
			else if (t == "q" && g_missions.count(id) == 0)
				return "a missão que ela usa não existe mais.";
			else if (t == "u" && g_own.count(id) == 0)
				return "a ação guardada que ela usa não existe mais.";
			else if (t == "b" && !mob_db.exists(id))
				return "o monstro " + std::to_string(id) + " não existe no servidor.";
			else if (t == "c" && !pcdb_checkid(id))
				return "essa classe não existe no servidor.";
			else if (t == "k" && !skill_db.exists(static_cast<uint16>(id)))
				return "essa skill não existe no servidor.";
			else if (t == "p" && p.v[i] != "-") {
				const int16 m = map_mapname2mapid(p.v[i].c_str());
				if (m < 0 || !map_getcell(m, static_cast<int16>(p.num(i + 1)), static_cast<int16>(p.num(i + 2)), CELL_CHKREACH))
					return "não dá para chegar em " + p.v[i] + " " + std::to_string(p.num(i + 1)) + ", " + std::to_string(p.num(i + 2)) + ".";
			} else if (t == "p" && p.key == "mapa")
				return "escolha o mapa.";
		}
		if (p.key == "codigo" || p.key == "prepara")
			if (const std::string why = act ? code_why(p.v[0]) : expr_why(p.v[0]); !why.empty())
				return "Código: " + why;
		ends += act && (p.key == "kafra" || p.key == "janela");
	}
	return ends > 1 ? "só uma janela pode abrir no fim da conversa." : "";
}
bool conds_ok(map_session_data& sd, const t_pieces& list, int32 npc) {
	return std::all_of(list.begin(), list.end(), [&](const s_piece& p) { return cond_ok(sd, p, npc); });
}
bool conds_ok(map_session_data& sd, const std::string& text, int32 npc) {
	static std::map<std::string, t_pieces> cache;
	auto it = cache.find(text);
	if (it == cache.end()) {
		if (cache.size() > 2000)
			cache.clear();
		t_pieces list;
		if (!pieces_parse(text, false, list).empty())
			return false;
		it = cache.emplace(text, list).first;
	}
	const t_pieces list = it->second;   // o código de uma condição pode chamar outra
	return conds_ok(sd, list, npc);
}

std::string conds_code(const t_pieces& list) {
	t_pieces known;
	std::string s;
	for (const s_piece& p : list)
		if (p.key == "codigo")
			s += (s.empty() ? "" : " && ") + ("(" + p.v[0] + ")");
		else
			known.push_back(p);
	if (!known.empty())
		s = "npcse(" + quoted(pieces_text(known, false)) + ")" + (s.empty() ? "" : " && " + s);
	return s.empty() ? "1" : s;
}

// ---------------------------------------------------------------- ações -> script

s_act_code acts_code(const t_pieces& list, const std::string& name) {
	s_act_code o;
	const std::string who = "\tmes " + quoted("[" + name + "]") + ";\n";
	const auto need = [&](const std::string& when, const std::string& what) {
		o.need += (o.need.empty() ? "" : " || ") + when;
		o.list += "\n- " + what;
	};
	const auto fits = [&](const std::string& id, const std::string& n) { o.weight += (o.weight.empty() ? "!checkweight(" : " || !checkweight(") + id + "," + n + ")"; };
	const auto refuse = [&](const std::string& when, const std::string& line) { o.late += "\tif (" + when + ") {\n" + who + "\tmes " + line + ";\n\tgoto L_X;\n\t}\n"; };
	std::string together;   // o que cabe é conferido junto
	int32 turn = 0;
	for (const s_piece& p : list) {
		const std::string& k = p.key;
		const auto v = [&](size_t i) -> std::string { return i < p.v.size() ? p.v[i] : ""; };
		const std::string var = ".@a" + std::to_string(++turn);
		if (k == "cobra") {
			need("countitem(" + v(0) + ") < " + v(1), v(1) + " " + item_name(p.num(0)));
			o.run += "\tdelitem " + v(0) + "," + v(1) + ";\n";
		} else if (k == "cobraz") {
			need("Zeny < " + v(0), v(0) + " zeny");
			o.run += "\tZeny -= " + v(0) + ";\n";
		} else if (k == "da") {
			together += (together.empty() ? "" : ",") + v(0) + "," + v(1);
			o.run += "\tgetitem " + v(0) + "," + v(1) + ";\n";
		} else if (k == "daz")
			o.run += "\tZeny += " + v(0) + ";\n";
		else if (k == "exp")
			o.run += "\tgetexp " + v(0) + "," + v(1) + ";\n";
		else if (k == "sorteio") {
			int64 total = 0;
			for (size_t i = 2; i < p.v.size(); i += 3)
				total += p.num(i);
			o.run += "\t" + var + " = rand(1," + std::to_string(std::min<int64>(total, BIG)) + ");\n";
			int64 sum = 0;
			for (size_t i = 0; i + 2 < p.v.size(); i += 3) {
				sum += p.num(i + 2);
				fits(v(i), v(i + 1));
				o.run += std::string("\t") + (i == 0 ? "" : "else ") + "if (" + var + " <= " + std::to_string(sum) + ") getitem " + v(i) + "," + v(i + 1) + ";\n";
			}
		} else if (k == "troca") {
			o.ask += "\t" + var + "m = countitem(" + v(0) + ") / " + v(1) + ";\n\tif (" + var + "m > " + std::to_string(30000 / std::max(1, p.num(3))) + ") " + var + "m = " + std::to_string(30000 / std::max(1, p.num(3))) + ";\n";
			o.ask += "\tif (" + var + "m < 1) {\n" + who + "\tmes " + quoted("Você precisa de " + v(1) + " " + item_name(p.num(0)) + ".") + ";\n\tgoto L_X;\n\t}\n" + who + "\tmes " + quoted("Quantas vezes? Dá para até ") + " + " + var + "m + \".\";\n\tnext;\n\tinput " + var + ",0," + var
				+ "m;\n\tclear;\n\tif (" + var + " < 1) end;\n";
			o.late += "\tif (countitem(" + v(0) + ") < " + var + " * " + v(1) + ") end;\n";
			fits(v(2), var + " * " + v(3));
			o.run += "\tdelitem " + v(0) + "," + var + " * " + v(1) + ";\n\tgetitem " + v(2) + "," + var + " * " + v(3) + ";\n";
		} else if (k == "marca")
			o.run += "\tnpcmarcar " + v(0) + ",1,1;\n";
		else if (k == "tira")
			o.run += "\tnpcmarcar " + v(0) + ",0,1;\n";
		else if (k == "soma")
			o.run += "\tnpcmarcar " + v(0) + "," + v(1) + ";\n";
		else if (k == "senha") {
			o.ask += who + "\tmes \"Qual é a senha?\";\n\tnext;\n\tinput " + var + "$;\n\tclear;\n";
			refuse(var + "$ != " + quoted(v(0)), "\"Não é essa.\"");
		} else if (k == "pede") {
			o.ask += who + "\tmes " + quoted("Diga um número, de " + dots(p.num(1)) + " a " + dots(p.num(2)) + ".") + ";\n\tnext;\n\tinput " + var + "," + v(1) + "," + v(2) + ";\n\tclear;\n";
			o.run += "\tnpcmarcar " + v(0) + "," + var + ",1;\n";
		} else if (k == "bencao") {
			if (const s_buff* b = buff_of(v(0)); b != nullptr)
				o.run += std::string("\tsc_start ") + b->sc + "," + std::to_string(p.num(2) * 60000) + "," + v(1) + ";\n";
		} else if (k == "cura")
			o.run += "\tspecialeffect2 EF_HEAL2;\n\tpercentheal 100,100;\n";
		else if (k == "zera")
			o.run += std::string(p.num(0) & 1 ? "\tsc_end_class;\n\tresetskill;\n" : "") + (p.num(0) & 2 ? "\tresetstatus;\n" : "");
		else if (k == "muda")
			o.run += "\tjobchange " + v(0) + ";\n";
		else if (k == "montaria")
			o.run += "\tif (getskilllv(\"RK_DRAGONTRAINING\")) setdragon;\n\telse if (getskilllv(\"NC_MADOLICENCE\")) setmadogear;\n\telse setriding;\n";
		else if (k == "carrinho")
			o.run += "\tsetcart;\n";
		else if (k == "falcao")
			o.run += "\tsetfalcon;\n";
		else if (k == "salva")
			o.run += v(0) == "-" ? "\tgetmapxy " + var + "$," + var + "x," + var + "y,BL_PC;\n\tsavepoint " + var + "$," + var + "x," + var + "y;\n" : "\tsavepoint " + quoted(v(0)) + "," + v(1) + "," + v(2) + ";\n";
		else if (k == "ident")
			o.run += "\tidentifyall;\n";
		else if (k == "mapa")
			o.run += "\tnavigateto " + quoted(v(0)) + "," + v(1) + "," + v(2) + ";\n";
		else if (k == "efeito")
			o.run += "\tspecialeffect2 " + v(0) + ";\n";
		else if (k == "espera")
			o.run += "\tprogressbar \"0xFFFFFF\"," + v(0) + ";\n";
		else if (k == "avisa")
			o.run += "\tdispbottom " + quoted(v(0)) + ";\n";
		else if (k == "kafra")
			o.last += "\topenstorage;\n";
		else if (k == "janela")
			o.last += "\tdispbottom " + quoted("@@event janela " + v(0)) + ";\n";
		else if (k == "missao") {
			refuse("npcmissao(" + v(0) + ") != 0", "npcfalta(" + v(0) + ")");
			o.run += "\tnpcmissaofaz " + v(0) + ",0;\n";
		} else if (k == "entrega") {
			refuse("npcmissao(" + v(0) + ") != 2", "npcfalta(" + v(0) + ")");
			o.run += "\tnpcmissaofaz " + v(0) + ",1;\n";
		} else if (k == "ondas") {
			std::string all;
			for (const std::string& one : p.v)
				all += (all.empty() ? "" : "~") + one;
			refuse("!npcondas(\"\")", "\"Termine o desafio de agora primeiro.\"");
			o.run += "\tnpcondas " + quoted(all) + ";\n";
		} else if (k == "prepara")
			o.first += "\t{\n" + v(0) + "\n\t}\n";
		else if (k == "codigo")
			o.run += "\t{\n" + v(0) + "\n\t}\n";
		else if (k == "meu")
			if (const auto it = g_own.find(p.num(0)); it != g_own.end())
				o.run += "\t{\n" + it->second.code + "\n\t}\n";
	}
	if (!together.empty())
		o.weight = "!checkweight(" + together + ")" + (o.weight.empty() ? "" : " || ") + o.weight;
	return o;
}

// ---------------------------------------------------------------- marcas e missões

int64 mark_get(const map_session_data& sd, int32 id) {
	const auto it = g_marks.find(id);
	if (it == g_marks.end())
		return 0;
	const s_mark& m = it->second;
	if (m.term != 0 && pc_readreg2(&sd, mark_var(id, m, true).c_str()) != period_of(m.term))
		return 0;
	return pc_readreg2(&sd, mark_var(id, m, false).c_str());
}
void mark_set(map_session_data& sd, int32 id, int64 value) {
	const auto it = g_marks.find(id);
	if (it == g_marks.end())
		return;
	pc_setreg2(&sd, mark_var(id, it->second, false).c_str(), std::clamp<int64>(value, 0, BIG));
	if (it->second.term != 0)
		pc_setreg2(&sd, mark_var(id, it->second, true).c_str(), value > 0 ? period_of(it->second.term) : 0);
}
int32 mission_state(map_session_data& sd, int32 id) {
	const auto it = g_missions.find(id);
	if (it == g_missions.end())
		return 3;
	const s_mission& m = it->second;
	const quest* q = log_of(sd, id);
	if (q == nullptr || q->state == Q_COMPLETE) {
		const int64 when = pc_readreg2(&sd, stamp_var(id).c_str());
		return when == 0 && q == nullptr ? 0 : m.repeat == 0 ? 3 : when == period_of(m.repeat) ? 3 : 0;
	}
	if (m.hours != 0 && q->time != 0 && q->time < static_cast<uint32>(time(nullptr)))
		return 0;   // o prazo acabou: pode pegar de novo
	for (size_t i = 0; i < m.kills.size(); ++i)
		if (q->count[i] < m.kills[i].second)
			return 1;
	for (const auto& [item, n] : m.items)
		if (count_item(sd, item) < n)
			return 1;
	return 2;
}
std::string mission_missing(map_session_data& sd, int32 id) {
	const auto it = g_missions.find(id);
	if (it == g_missions.end())
		return "Essa missão não existe mais.";
	const s_mission& m = it->second;
	const int32 state = mission_state(sd, id);
	if (state == 3)
		return m.repeat == 1 ? "Por hoje é só. Volte amanhã." : m.repeat == 2 ? "Por esta semana é só. Volte na segunda-feira." : "Você já fez isso.";
	const quest* q = log_of(sd, id);
	if (state == 0)
		return q != nullptr && q->state != Q_COMPLETE ? "O prazo acabou. Se quiser, comece de novo." : "Você ainda não aceitou esta missão.";
	std::string s;
	for (size_t i = 0; q != nullptr && i < m.kills.size(); ++i)
		if (q->count[i] < m.kills[i].second)
			s += (s.empty() ? "" : ", ") + dots(m.kills[i].second - q->count[i]) + " " + mob_name(m.kills[i].first);
	for (const auto& [item, n] : m.items)
		if (const int32 have = count_item(sd, item); have < n)
			s += (s.empty() ? "" : ", ") + dots(n - have) + " " + item_name(item);
	return s.empty() ? "Você já aceitou esta missão." : "Ainda faltam: " + s + ".";
}
bool mission_do(map_session_data& sd, int32 id, bool deliver) {
	const auto it = g_missions.find(id);
	const int32 state = mission_state(sd, id);
	if (it == g_missions.end() || state != (deliver ? 2 : 0))
		return false;
	missions_ready();
	if (!deliver) {
		if (log_of(sd, id) != nullptr)
			quest_delete(&sd, id);
		return quest_add(&sd, id) == 0;
	}
	for (const auto& [want, n] : it->second.items) {
		int32 left = n;
		for (int32 i = 0; i < MAX_INVENTORY && left > 0; ++i)
			if (const item& have = sd.inventory.u.items_inventory[i]; static_cast<int32>(have.nameid) == want && have.equip == 0 && have.expire_time == 0) {
				const int32 cut = std::min<int32>(left, have.amount);
				if (pc_delitem(&sd, i, cut, 0, 0, LOG_TYPE_QUEST) == 0)
					left -= cut;
			}
	}
	quest_update_status(&sd, id, Q_COMPLETE);
	pc_setreg2(&sd, stamp_var(id).c_str(), it->second.repeat == 0 ? 1 : period_of(it->second.repeat));
	return true;
}

// ---------------------------------------------------------------- ondas

bool waves_start(map_session_data& sd, const std::string& text) {
	if (text.empty())
		return g_waves.count(sd.status.char_id) == 0;
	const std::vector<std::string> v = split(text, '~');
	if (v.size() < 4 || g_waves.count(sd.status.char_id) != 0)
		return false;
	s_waves w;
	w.mark = num(v[0]);
	w.until = gettick() + num(v[1]) * 60000;
	w.next = gettick() + 3000;
	w.m = sd.m;
	w.x = sd.x;
	w.y = sd.y;
	for (size_t i = 2; i + 1 < v.size(); i += 2)
		w.list.emplace_back(num(v[i]), std::clamp(num(v[i + 1]), 1, 30));
	g_waves[sd.status.char_id] = w;
	waves_say(sd, "Prepare-se: " + std::to_string(w.list.size()) + (w.list.size() == 1 ? " onda" : " ondas") + " em " + v[1] + (num(v[1]) == 1 ? " minuto." : " minutos."));
	return true;
}
void pecas_tick() {
	const t_tick now = gettick();
	static t_tick next_check = 0;
	if (DIFF_TICK(now, next_check) >= 0) {
		next_check = now + 5000;
		missions_ready();
	}
	for (auto it = g_waves.begin(); it != g_waves.end();) {
		s_waves& w = it->second;
		map_session_data* sd = map_charid2sd(it->first);
		const char* why = sd == nullptr ? "" : pc_isdead(sd) ? "Você caiu. O desafio acabou." : sd->m != w.m ? "Você saiu do mapa. O desafio acabou." : DIFF_TICK(now, w.until) >= 0 ? "O tempo acabou. O desafio terminou." : nullptr;
		if (why != nullptr) {
			waves_clear(w);
			if (sd != nullptr)
				waves_say(*sd, why);
			it = g_waves.erase(it);
			continue;
		}
		w.alive.erase(std::remove_if(w.alive.begin(), w.alive.end(), [](int32 gid) { const mob_data* md = map_id2md(gid); return md == nullptr || md->status.hp == 0; }), w.alive.end());
		if (!w.alive.empty() || DIFF_TICK(now, w.next) < 0) {
			++it;
			continue;
		}
		if (w.step >= static_cast<int32>(w.list.size())) {
			waves_say(*sd, "Você venceu o desafio!");
			if (w.mark != 0)
				mark_set(*sd, w.mark, mark_get(*sd, w.mark) + 1);
			it = g_waves.erase(it);
			continue;
		}
		const auto [mob, n] = w.list[w.step++];
		for (int32 i = 0; i < n; ++i) {
			int16 x = w.x, y = w.y;
			if (!map_search_freecell(nullptr, w.m, &x, &y, 8, 8, 1)) {
				x = w.x;
				y = w.y;
			}
			if (mob_data* md = mob_once_spawn_sub(sd, w.m, x, y, "--ja--", mob, "", SZ_SMALL, AI_NONE); md != nullptr) {
				mob_spawn(md);
				w.alive.push_back(md->id);
			}
		}
		waves_say(*sd, "Onda " + std::to_string(w.step) + " de " + std::to_string(w.list.size()) + ".");
		w.next = now + 1000;
		++it;
	}
}

// ---------------------------------------------------------------- cadastro

void pecas_init() {
	g_marks.clear();
	g_own.clear();
	g_missions.clear();
	g_code.clear();
	if (!ready())
		return;
	for (const auto& r : rows_of("SELECT `id`, `nome`, `conta`, `prazo` FROM `midgard_npcedit_marca`", 4))
		g_marks[num(r[0])] = { r[1], r[2] == "1", num(r[3]) };
	for (const auto& r : rows_of("SELECT `id`, `nome`, `x` FROM `midgard_npcedit_peca`", 3)) {
		s_own o;
		o.name = r[1];
		if (unpct(r[2], o.code))
			g_own[num(r[0])] = o;
	}
	for (const auto& r : rows_of("SELECT `id`, `x` FROM `midgard_npcedit_missao`", 2)) {
		s_mission m;
		if (mission_parse(r[1], m).empty())
			g_missions[num(r[0])] = m;
	}
	missions_ready();
}
void pecas_final() {
	for (auto& [id, w] : g_waves)
		w.alive.clear();
	g_waves.clear();
	g_marks.clear();
	g_own.clear();
	g_missions.clear();
	g_code.clear();
}
std::string pecas_ui(bool gm, const std::string& verb, const std::string& args, const std::string& by) {
	const std::vector<std::string> v = split(args, ' ');
	const auto arg = [&](size_t i) { return i < v.size() ? v[i] : std::string(); };
	const int32 id = digits(arg(0)) ? num(arg(0)) : -1;
	const auto marks = [&](int32 now) {
		std::string o;
		for (const auto& [n, m] : g_marks)
			o += (o.empty() ? "[" : ",[") + std::to_string(n) + ",\"" + m.name + "\"," + (m.account ? "1" : "0") + "," + std::to_string(m.term) + "]";
		return "ok|{\"id\":" + std::to_string(now) + ",\"m\":[" + o + "]}";
	};
	const auto own = [&](int32 now) {
		std::string o;
		for (const auto& [n, p] : g_own)
			o += (o.empty() ? "[" : ",[") + std::to_string(n) + ",\"" + p.name + "\",\"" + pct(p.code) + "\"]";
		return "ok|{\"id\":" + std::to_string(now) + ",\"p\":[" + o + "]}";
	};
	const auto missions = [&](int32 now) {
		std::string o;
		for (const auto& [n, m] : g_missions)
			o += (o.empty() ? "[" : ",[") + std::to_string(n) + ",\"" + m.text + "\"]";
		return "ok|{\"id\":" + std::to_string(now) + ",\"q\":[" + o + "]}";
	};
	const std::string fail = "err|Não consegui gravar; veja o log do servidor.", bad = "err|Pedido inválido.";
	if (verb == "missoes")
		return missions(0);
	static const char* const MINE[] = { "marcas", "marca", "tiramarca", "pecas", "peca", "tirapeca", "missao", "tiramissao" };
	if (std::none_of(std::begin(MINE), std::end(MINE), [&](const char* m) { return verb == m; }))
		return "";
	if (!gm)
		return "err|Só GM 99 cria NPCs.";
	if (verb == "marcas")
		return marks(0);
	if (verb == "pecas")
		return own(0);
	if (id < 0)
		return bad;
	std::string name;
	const auto name_ok = [&]() {
		if (!unpct(arg(1), name) || blank(name) || name.size() > NAMES)
			return false;
		return std::none_of(name.begin(), name.end(), [](unsigned char c) { return c < 32; });
	};
	const std::string tail = "', `por` = '" + by + "', `at` = UTC_TIMESTAMP()";
	const auto put = [&](const char* table, const std::string& set) {
		if (!run((id != 0 ? "UPDATE `" : "INSERT INTO `") + std::string(table) + "` SET " + set + (id != 0 ? " WHERE `id` = " + std::to_string(id) : "")))
			return 0;
		return id != 0 ? id : static_cast<int32>(Sql_LastInsertId(mmysql_handle));
	};
	if (verb == "marca") {
		if (!name_ok())
			return "err|Dê um nome de até 60 letras à marca.";
		if ((arg(2) != "0" && arg(2) != "1") || !digits(arg(3), 1) || num(arg(3)) > 2 || (id != 0 && g_marks.count(id) == 0))
			return bad;
		if (id == 0 && g_marks.size() >= MARKS)
			return "err|Cabem até 1.000 marcas.";
		if (id != 0 && g_marks[id].account != (arg(2) == "1"))
			return "err|Quem guarda a marca não muda depois de criada: quem já tem perderia. Crie outra.";
		for (const auto& [n, m] : g_marks)
			if (n != id && m.name == pct(name))
				return "err|Já existe uma marca com esse nome.";
		const int32 now = put("midgard_npcedit_marca", "`conta` = " + arg(2) + ", `prazo` = " + arg(3) + ", `nome` = '" + pct(name) + tail);
		if (now == 0)
			return fail;
		g_marks[now] = { pct(name), arg(2) == "1", num(arg(3)) };
		return marks(now);
	}
	if (verb == "peca") {
		s_own o;
		if (!name_ok())
			return "err|Dê um nome de até 60 letras à ação.";
		if (!unpct(arg(2), o.code) || blank(o.code) || o.code.size() > CODE_BYTES || (id != 0 && g_own.count(id) == 0))
			return "err|Escreva o código, até 8.000 letras.";
		if (id == 0 && g_own.size() >= CATALOG)
			return "err|O catálogo guarda até 300 ações suas.";
		if (const std::string why = code_why(o.code); !why.empty())
			return "err|" + why;
		o.name = pct(name);
		const int32 now = put("midgard_npcedit_peca", "`nome` = '" + o.name + "', `x` = '" + pct(o.code) + tail);
		if (now == 0)
			return fail;
		g_own[now] = o;
		npcedit_refaz("meu", now);
		return own(now);
	}
	if (verb == "missao") {
		s_mission m;
		if (const std::string why = mission_parse(arg(1), m); !why.empty())
			return "err|" + why;
		if ((id != 0 && g_missions.count(id) == 0) || (id == 0 && g_missions.size() >= MISSIONS))
			return bad;
		if (m.kills.empty() && m.items.empty())
			return "err|Diga o que a missão pede: monstros, itens ou os dois.";
		for (const auto& [mob, n] : m.kills)
			if (!mob_db.exists(mob))
				return "err|O monstro " + std::to_string(mob) + " não existe no servidor.";
		for (const auto& [item, n] : m.items) {
			const std::shared_ptr<item_data> it = item_db.find(static_cast<t_itemid>(item));
			if (it == nullptr || !itemdb_isstackable2(it.get()))
				return "err|" + item_name(item) + " não serve: peça só item que empilha.";
		}
		const int32 now = put("midgard_npcedit_missao", "`x` = '" + m.text + tail);
		if (now < MISSION_MIN)
			return fail;
		g_missions[now] = m;
		mission_put(now, m);
		npcedit_missoes_mudaram();
		return missions(now);
	}
	// tirar
	const char* key = verb == "tiramarca" ? "marca" : verb == "tirapeca" ? "meu" : "missao";
	if (const std::string who = npcedit_quem_usa(key, id); !who.empty())
		return "err|Está em uso por: " + who + ".";
	if (!run(std::string("DELETE FROM `midgard_npcedit_") + (verb == "tiramarca" ? "marca" : verb == "tirapeca" ? "peca" : "missao") + "` WHERE `id` = " + std::to_string(id)))
		return fail;
	if (verb == "tiramarca") {
		g_marks.erase(id);
		return marks(0);
	}
	if (verb == "tirapeca") {
		g_own.erase(id);
		return own(0);
	}
	g_missions.erase(id);
	npcedit_missoes_mudaram();
	return missions(0);
}

}  // namespace midgard
