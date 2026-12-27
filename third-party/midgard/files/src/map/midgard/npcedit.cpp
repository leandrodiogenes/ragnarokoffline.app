// Midgard -- Editor de NPCs (#1204). Formatos no npcedit.hpp.
#include "npcedit.hpp"

#include <algorithm>
#include <array>
#include <cctype>
#include <cstdlib>
#include <cstring>
#include <map>
#include <set>
#include <sstream>
#include <tuple>
#include <vector>

#include <common/showmsg.hpp>
#include <common/sql.hpp>
#include <common/strlib.hpp>
#include <common/timer.hpp>

#include "../battle.hpp"
#include "../clif.hpp"
#include "../homunculus.hpp"
#include "../itemdb.hpp"
#include "../map.hpp"
#include "../mob.hpp"
#include "../npc.hpp"
#include "../pc.hpp"
#include "../pc_groups.hpp"
#include "../population_engine.hpp"
#include "../script.hpp"
#include "../status.hpp"
#include "../unit.hpp"
#include "itemedit.hpp"
#include "midgard.hpp"
#include "npcedit_hub.hpp"
#include "npctexto.hpp"
#include "npcvida.hpp"
#include "observatory.hpp"
#include "oficio_npc.hpp"

namespace midgard {
namespace {

using namespace npctexto;

constexpr int32 FLOW = 60, LIFE = 500;               // ms entre um passo e outro de quem anda e faz gestos
constexpr size_t SHOP_MAX = 100, GOES = 20, GO_BYTES = 40, SCENE_BYTES = 40, PLACES = 60;
constexpr int32 CHECK = 3000;             // ms entre uma conferência e outra
constexpr size_t NAME_BYTES = 23, TALK_BYTES = 1500, TOTAL_MAX = 500;
constexpr int32 MAP_ROOM = 8;             // vagas de NPC que o mapa guarda para o próprio jogo
constexpr size_t LOOKS = 12;
constexpr int32 OWN_MIN = 19123, OWN_MAX = 19998;   // desenhos próprios: o client trata até 19998 como NPC, e o jogo não usa nada dali
constexpr size_t PAGES = 40, OPTIONS = 8, OPTION_BYTES = 60, LINES_MAX = 10, TEXT_MAX = 28000;
constexpr int32 ZENY_MAX = 2000000000, AMOUNT_MAX = 30000;
enum e_state { HIDDEN = 0, SHOWN = 1, NO_MAP = 2, NO_SPRITE = 3, FULL = 4 };

struct s_art { int32 side = -1; std::string file; };
struct s_thing { char kind = 'z'; int32 id = 0, qty = 0; };   // z zeny, i item, h cura
struct s_option { int32 to = 0; std::string window, map; int32 x = 0, y = 0; char cond = '-'; int32 a = 0, b = 0; std::string text; };
struct s_page {
	int32 uid = 0, limit = 0, next = 0, x = 0, y = 0;
	std::string talk, window, map;
	s_art art;
	s_gesture gesture;                    // sem balão: a fala já está na caixa
	std::vector<s_thing> cost, give;
	std::vector<s_option> options;
	char after = '-';                     // sem opções: p página, w janela, m mapa
};
struct s_go { int32 price = 0, x = 0, y = 0; std::string map, name; };
struct s_place { std::string map; int32 x = 0, y = 0, dir = 4; };
struct s_npc {
	std::vector<s_place> places;          // os outros lugares dele (#1505); o primeiro é map, x, y, dir
	s_art art;
	std::vector<s_page> pages;
	s_life life;
	std::vector<std::pair<int32, int32>> shop;   // item, preço
	bool only_buy = false, heals = true;
	std::vector<s_go> goes;
	int32 fee = 0, minutes = 10;
	std::vector<std::string> buffs;
	std::string script, scene;
	bool crafts_set = false;              // false: valem os ofícios das janelas que ele abre
	std::vector<std::string> crafts;
	bool on = true;
	std::string name, map, kind, window, talk;   // nome e fala já decodificados
	int32 x = 0, y = 0, dir = 4, size = 0, sprite = 0;
	bool person = false;
	std::array<int32, LOOKS> look{};
};
struct s_saved { std::string text, by; s_npc npc; };
struct s_sprite { std::string file, name, by; bool walks = false; };   // nome em encodeURIComponent
std::map<int32, s_saved> g_saved;
std::map<int32, s_sprite> g_sprites;
struct s_file { std::string name; bool gone = false; };   // nome em encodeURIComponent
std::map<std::string, s_file> g_arts;     // artes de canto enviadas (#1240)
std::map<std::pair<int32, int32>, std::string> g_live;   // (NPC, lugar) -> texto que está no mundo
std::map<int32, std::string> g_shops;   // o mesmo, da loja escondida dele
std::set<int32> g_broken;                 // avisados no log
bool g_timer = false;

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
std::string rev_of(const std::string& text) {   // FNV-1a
	uint32 h = 2166136261u;
	for (const unsigned char c : text)
		h = (h ^ c) * 16777619u;
	return std::to_string(h);
}
/// `k`: qual dos lugares dele, 0 o primeiro.
std::string exname_of(int32 id, int32 k = 0) { return "midgard_npc_" + std::to_string(id) + (k != 0 ? "_" + std::to_string(k) : ""); }

// ---------------------------------------------------------------- texto

bool window_ok(const std::string& s) { return !s.empty() && s.size() <= 40 && s.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_") == std::string::npos; }
bool map_ok(const std::string& s) { return !s.empty() && s.size() < MAP_NAME_LENGTH && s.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-") == std::string::npos; }
std::string talk_why(const std::string& raw, std::string& out) {
	if (!unpct(raw, out))
		return "Fala inválida.";
	if (out.size() > TALK_BYTES)
		return "A fala passou de 1.500 letras.";
	for (const unsigned char c : out)
		if (c < 32 && c != '\n')
			return "Fala inválida.";
	return "";
}
bool parse_art(const std::string& s, s_art& o) {
	if (s.size() < 7 || s[1] != ',' || s[0] < '0' || s[0] > '2')
		return false;
	o.side = s[0] - '0';
	o.file = s.substr(2);
	const size_t dot = o.file.rfind('.');
	const std::string ext = dot != std::string::npos ? o.file.substr(dot) : "";
	return o.file.size() <= 60 && dot > 0 && (ext == ".bmp" || ext == ".png" || ext == ".jpg")
		&& o.file.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_.-") == std::string::npos;
}
bool parse_things(const std::string& s, bool give, std::vector<s_thing>& out) {
	for (const std::string& one : split(s, ',')) {
		const std::vector<std::string> v = split(one, ':');
		s_thing t;
		t.kind = one[0];
		if (give && one == "h") {
		} else if (v.size() == 2 && v[0] == "z" && digits(v[1], 10) && std::strtoll(v[1].c_str(), nullptr, 10) <= ZENY_MAX)
			t.qty = num(v[1]);
		else if (v.size() == 3 && v[0] == "i" && digits(v[1]) && digits(v[2], 5)) {
			t.id = num(v[1]);
			t.qty = num(v[2]);
			if (t.qty > AMOUNT_MAX)
				return false;
		} else
			return false;
		if (t.kind != 'h' && t.qty < 1)
			return false;
		for (const s_thing& other : out)
			if (other.kind == t.kind && other.id == t.id)
				return false;
		out.push_back(t);
	}
	return !out.empty() && out.size() <= LINES_MAX;
}
bool parse_cond(const std::string& s, s_option& o) {
	if (s == "-")
		return true;
	if (s.size() < 2 || std::strchr("nzi", s[0]) == nullptr)
		return false;
	o.cond = s[0];
	const std::vector<std::string> v = split(s.substr(1), 'x');
	if (v.size() != (o.cond == 'i' ? 2u : 1u))
		return false;
	for (const std::string& n : v)
		if (!digits(n, 10) || std::strtoll(n.c_str(), nullptr, 10) > ZENY_MAX || num(n) < 1)
			return false;
	o.a = num(v[0]);
	o.b = v.size() > 1 ? num(v[1]) : 0;
	return true;
}
/// Para onde a opção leva: página, fim (0), janela ou outro mapa, sem precisar de uma página no meio.
bool parse_target(const std::string& s, s_option& o) {
	const std::vector<std::string> v = split(s, '.');
	if (v.size() == 1 && digits(s, 3))
		o.to = num(s);
	else if (v.size() == 2 && v[0] == "w" && window_ok(v[1]))
		o.window = v[1];
	else if (v.size() == 4 && v[0] == "m" && map_ok(v[1]) && digits(v[2], 4) && digits(v[3], 4)) {
		o.map = v[1];
		o.x = num(v[2]);
		o.y = num(v[3]);
	} else
		return false;
	return true;
}
std::string target_text(const s_option& o) {
	return !o.window.empty() ? "w." + o.window : !o.map.empty() ? "m." + o.map + "." + std::to_string(o.x) + "." + std::to_string(o.y) : std::to_string(o.to);
}
std::string parse_pages(const std::string& text, std::vector<s_page>& out) {
	std::set<int32> uids;
	for (const std::string& raw : split(text, '|')) {
		s_page p;
		std::map<char, std::string> f;
		for (const std::string& part : split(raw, '&'))
			if (part.size() < 3 || part[1] != '=' || std::strchr("utcxglofa", part[0]) == nullptr || !f.emplace(part[0], part.substr(2)).second)
				return "Conversa inválida.";
		const std::string where = "Fala " + std::to_string(out.size() + 1) + ": ";
		if (!digits(f['u'], 3) || (p.uid = num(f['u'])) < 1 || !uids.insert(p.uid).second)
			return "Conversa inválida.";
		if (const std::string why = talk_why(f['t'], p.talk); !why.empty())
			return where + why;
		if (blank(p.talk))
			return where + "escreva a fala.";
		if (f.count('c') != 0 && !parse_art(f['c'], p.art))
			return where + "arte de canto inválida.";
		if (f.count('a') != 0 && (!gesture_parse(f['a'], p.gesture) || !p.gesture.text.empty()))
			return where + "gesto inválido.";
		if ((f.count('x') != 0 && !parse_things(f['x'], false, p.cost)) || (f.count('g') != 0 && !parse_things(f['g'], true, p.give)))
			return where + "confira o que ela cobra e o que ela dá.";
		if (f.count('l') != 0 && (!digits(f['l'], 1) || (p.limit = num(f['l'])) > 4))
			return where + "limite inválido.";
		if (f.count('o') != 0) {
			bool always = false;
			for (const std::string& one : split(f['o'], ',')) {
				const std::vector<std::string> v = split(one, ':');
				s_option o;
				if (v.size() != 3 || !parse_target(v[0], o) || !parse_cond(v[1], o) || !unpct(v[2], o.text))
					return where + "opção inválida.";
				if (blank(o.text))
					return where + "escreva o texto de cada opção.";
				if (o.text.size() > OPTION_BYTES)
					return where + "uma opção passou de 60 letras.";
				for (const unsigned char c : o.text)
					if (c < 32 || c == ':')
						return where + "o texto da opção não pode ter dois-pontos.";
				always = always || o.cond == '-';
				p.options.push_back(o);
			}
			if (p.options.size() > OPTIONS)
				return where + "cabem até 8 opções.";
			if (!always)
				return where + "deixe pelo menos uma opção sem condição.";
		}
		if (f.count('f') != 0) {
			const std::vector<std::string> v = split(f['f'], ':');
			p.after = v[0].size() == 1 ? v[0][0] : '?';
			if (!p.options.empty())
				return "Conversa inválida.";
			if (p.after == 'p' && v.size() == 2 && digits(v[1], 3))
				p.next = num(v[1]);
			else if (p.after == 'w' && v.size() == 2 && window_ok(v[1]))
				p.window = v[1];
			else if (p.after == 'm' && v.size() == 4 && map_ok(v[1]) && digits(v[2], 4) && digits(v[3], 4)) {
				p.map = v[1];
				p.x = num(v[2]);
				p.y = num(v[3]);
			} else
				return where + "escolha o que vem depois.";
		}
		out.push_back(p);
	}
	if (out.empty())
		return "A conversa precisa de pelo menos uma fala.";
	if (out.size() > PAGES)
		return "A conversa vai até 40 falas.";
	for (size_t i = 0; i < out.size(); ++i) {
		bool ok = out[i].after != 'p' || uids.count(out[i].next) != 0;
		for (const s_option& o : out[i].options)
			ok = ok && (o.to == 0 || uids.count(o.to) != 0);
		if (!ok)
			return "Fala " + std::to_string(i + 1) + ": leva a uma fala que não existe mais.";
	}
	return "";
}
std::string art_text(const s_art& a) { return std::to_string(a.side) + "," + a.file; }
std::string things_text(const std::vector<s_thing>& list) {
	std::string s;
	for (const s_thing& t : list)
		s += (s.empty() ? "" : ",") + (t.kind == 'h' ? std::string("h") : t.kind == 'z' ? "z:" + std::to_string(t.qty) : "i:" + std::to_string(t.id) + ":" + std::to_string(t.qty));
	return s;
}
std::string pages_text(const std::vector<s_page>& pages) {
	std::string s;
	for (const s_page& p : pages) {
		s += (s.empty() ? "u=" : "|u=") + std::to_string(p.uid) + "&t=" + pct(p.talk);
		if (p.art.side >= 0)
			s += "&c=" + art_text(p.art);
		if (p.gesture.any())
			s += "&a=" + gesture_text(p.gesture);
		if (!p.cost.empty())
			s += "&x=" + things_text(p.cost);
		if (!p.give.empty())
			s += "&g=" + things_text(p.give);
		if (p.limit != 0)
			s += "&l=" + std::to_string(p.limit);
		std::string o;
		for (const s_option& e : p.options)
			o += (o.empty() ? "" : ",") + target_text(e) + ":" + e.cond + (e.cond == '-' ? "" : std::to_string(e.a)) + (e.cond == 'i' ? "x" + std::to_string(e.b) : "") + ":" + pct(e.text);
		if (!o.empty())
			s += "&o=" + o;
		if (p.after == 'p')
			s += "&f=p:" + std::to_string(p.next);
		else if (p.after == 'w')
			s += "&f=w:" + p.window;
		else if (p.after == 'm')
			s += "&f=m:" + p.map + ":" + std::to_string(p.x) + ":" + std::to_string(p.y);
	}
	return s;
}

struct s_buff { const char* key; const char* sc; int32 val; };
/// Bênçãos do curandeiro; os nomes para o jogador ficam no client (NpcModelos.js).
constexpr s_buff BUFFS[] = { { "bless", "SC_BLESSING", 10 }, { "agi", "SC_INCREASEAGI", 10 }, { "kyrie", "SC_KYRIE", 10 }, { "magni", "SC_MAGNIFICAT", 5 }, { "gloria", "SC_GLORIA", 5 },
	{ "impo", "SC_IMPOSITIO", 5 }, { "angelus", "SC_ANGELUS", 10 }, { "assum", "SC_ASSUMPTIO", 5 }, { "aspd", "SC_ASPDPOTION2", 0 } };
const s_buff* buff_of(const std::string& key) {
	for (const s_buff& b : BUFFS)
		if (key == b.key)
			return &b;
	return nullptr;
}
bool price_ok(const std::string& s) { return digits(s, 10) && std::strtoll(s.c_str(), nullptr, 10) <= ZENY_MAX; }
/// Os modelos prontos (#1211) e o script livre (#1212).
std::string parse_model(std::map<std::string, std::string>& f, s_npc& o) {
	if (o.kind == "loja") {
		const std::vector<std::string> v = split(f["l"], ',');
		if (v.size() < 2)
			return "Escolha o que a loja vende.";
		if (v.size() > SHOP_MAX + 1)
			return "A loja vende até 100 itens.";
		o.only_buy = v[0] == "1";
		for (size_t i = 1; i < v.size(); ++i) {
			const std::vector<std::string> p = split(v[i], ':');
			if (p.size() != 2 || !digits(p[0]) || !price_ok(p[1]) || num(p[1]) < 1)
				return "Confira os preços da loja.";
			for (const auto& [id, price] : o.shop)
				if (id == num(p[0]))
					return "A loja tem um item repetido.";
			o.shop.emplace_back(num(p[0]), num(p[1]));
		}
	} else if (o.kind == "teleporte") {
		for (const std::string& one : split(f["g"], ',')) {
			const std::vector<std::string> v = split(one, '.', 5);
			s_go g;
			if (v.size() != 5 || !price_ok(v[0]) || !map_ok(v[1]) || !digits(v[2], 4) || !digits(v[3], 4) || !unpct(v[4], g.name))
				return "Confira os destinos.";
			g.price = num(v[0]);
			g.map = v[1];
			g.x = num(v[2]);
			g.y = num(v[3]);
			if (blank(g.name) || g.name.size() > GO_BYTES)
				return "Dê um nome de até 40 letras a cada destino.";
			for (const unsigned char c : g.name)
				if (c < 32 || c == ':')
					return "O nome do destino não pode ter dois-pontos.";
			o.goes.push_back(g);
		}
		if (o.goes.empty())
			return "Escolha pelo menos um destino.";
		if (o.goes.size() > GOES)
			return "Cabem até 20 destinos.";
	} else if (o.kind == "curandeiro") {
		const std::vector<std::string> v = split(f["h"], ','), h = v.empty() ? v : split(v[0], '.');
		if (h.size() != 3 || !price_ok(h[0]) || !digits(h[1], 1) || !digits(h[2], 3) || num(h[2]) < 1 || num(h[2]) > 240)
			return "Confira o preço e a duração (de 1 a 240 minutos).";
		o.fee = num(h[0]);
		o.heals = h[1] == "1";
		o.minutes = num(h[2]);
		for (size_t i = 1; i < v.size(); ++i) {
			if (buff_of(v[i]) == nullptr || std::find(o.buffs.begin(), o.buffs.end(), v[i]) != o.buffs.end())
				return "Bênção desconhecida.";
			o.buffs.push_back(v[i]);
		}
		if (!o.heals && o.buffs.empty())
			return "Escolha a cura ou pelo menos uma bênção.";
	} else if (o.kind == "script") {
		if (!unpct(f["k"], o.script) || blank(o.script))
			return "Escreva o script.";
		for (const unsigned char c : o.script)
			if (c < 32 && c != '\n' && c != '\t')
				return "O script tem uma letra inválida.";
	} else
		return "Escolha o que o NPC faz.";
	return "";
}
std::string model_text(const s_npc& o) {
	std::string s;
	if (o.kind == "loja") {
		s = std::string(";l=") + (o.only_buy ? "1" : "0");
		for (const auto& [id, price] : o.shop)
			s += "," + std::to_string(id) + ":" + std::to_string(price);
	} else if (o.kind == "teleporte") {
		for (const s_go& g : o.goes)
			s += (s.empty() ? ";g=" : ",") + std::to_string(g.price) + "." + g.map + "." + std::to_string(g.x) + "." + std::to_string(g.y) + "." + pct(g.name);
	} else if (o.kind == "curandeiro") {
		s = ";h=" + std::to_string(o.fee) + "." + (o.heals ? "1" : "0") + "." + std::to_string(o.minutes);
		for (const std::string& b : o.buffs)
			s += "," + b;
	} else if (o.kind == "script")
		s = ";k=" + pct(o.script);
	return s;
}

/// "" = entendido. Não olha o mundo (mapa, desenho): isso é do check().
std::string parse(const std::string& text, s_npc& o) {
	std::map<std::string, std::string> f;
	for (const std::string& part : split(text, ';')) {
		const size_t eq = part.find('=');
		if (eq != 1 || !f.emplace(part.substr(0, 1), part.substr(2)).second)
			return "Pedido inválido.";
	}
	for (const auto& [k, v] : f)
		if (std::strchr("enmpdzsafwtcblghkqPOouixvjry", k[0]) == nullptr)
			return "Pedido inválido.";
	if (f["e"] != "0" && f["e"] != "1")
		return "Pedido inválido.";
	o.on = f["e"] == "1";
	if (!unpct(f["n"], o.name) || o.name.empty() || o.name.find_first_not_of(' ') == std::string::npos)
		return "Dê um nome ao NPC.";
	if (o.name.size() > NAME_BYTES)
		return "Nome longo demais: cabem 23 letras, e letra com acento conta duas.";
	for (const unsigned char c : o.name)
		if (c < 32 || std::strchr("#:\"\\", c) != nullptr)
			return "O nome não pode ter # : \" nem \\.";
	o.map = f["m"];
	if (!map_ok(o.map))
		return "Este mapa não aceita NPC do editor.";
	const std::vector<std::string> at = split(f["p"], '.');
	if (at.size() != 2 || !digits(at[0], 4) || !digits(at[1], 4))
		return "Lugar inválido.";
	o.x = num(at[0]);
	o.y = num(at[1]);
	if (!digits(f["d"], 1) || (o.dir = num(f["d"])) > 7)
		return "Direção inválida.";
	if (!digits(f["z"], 1) || (o.size = num(f["z"])) > 2)
		return "Tamanho inválido.";
	if (!digits(f["s"], 5) || (o.sprite = num(f["s"])) > INT16_MAX)
		return "Escolha a aparência do NPC.";
	o.person = f.count("a") != 0 && !f["a"].empty();
	if (o.person) {
		const std::vector<std::string> a = split(f["a"], '.');
		if (a.size() != LOOKS)
			return "Aparência inválida.";
		for (size_t i = 0; i < LOOKS; ++i) {
			if (!digits(a[i]))
				return "Aparência inválida.";
			o.look[i] = num(a[i]);
		}
		if (o.look[0] > 1 || o.look[11] > 1)
			return "Aparência inválida.";
	}
	o.kind = f["f"];
	o.window = f["w"];
	if (const std::string why = talk_why(f["t"], o.talk); !why.empty())
		return why;
	if (!f["c"].empty() && !parse_art(f["c"], o.art))
		return "Arte de canto inválida.";
	if (o.kind == "janela") {
		if (!window_ok(o.window))
			return "Escolha a janela que o NPC abre.";
	} else if (o.kind == "fala" || o.kind == "placa") {
		if (blank(o.talk))
			return o.kind == "fala" ? "Escreva a fala do NPC." : "Escreva o texto da placa.";
	} else if (o.kind == "conversa") {
		if (const std::string why = parse_pages(f["b"], o.pages); !why.empty())
			return why;
	} else if (o.kind != "enfeite") {
		if (const std::string why = parse_model(f, o); !why.empty())
			return why;
	}
	if (!unpct(f["q"], o.scene) || o.scene.size() > SCENE_BYTES)
		return "Nome de cena inválido: use até 40 letras.";
	for (const unsigned char c : o.scene)
		if (c < 32)
			return "Nome de cena inválido: use até 40 letras.";
	for (const std::string& one : split(f["P"], ',')) {
		const std::vector<std::string> v = split(one, '.');
		if (v.size() != 4 || !map_ok(v[0]) || !digits(v[1], 4) || !digits(v[2], 4) || !digits(v[3], 1) || num(v[3]) > 7)
			return "Confira os outros lugares dele.";
		o.places.push_back({ v[0], num(v[1]), num(v[2]), num(v[3]) });
	}
	if (o.places.size() > PLACES)
		return "Cabem até 60 lugares além do primeiro.";
	if (f.count("O") != 0) {
		o.crafts_set = true;
		if (f["O"] != "-" && !oficio_lista(f["O"], o.crafts))
			return "Ofício desconhecido.";
	}
	return life_parse(f, o.life);
}
/// Abre esta janela, direto, pela conversa ou pelo script?
bool opens(const s_npc& o, const std::string& window) {
	if (o.kind == "janela")
		return o.window == window;
	if (o.kind == "conversa")
		return std::any_of(o.pages.begin(), o.pages.end(), [&](const s_page& p) {
			return p.window == window || std::any_of(p.options.begin(), p.options.end(), [&](const s_option& e) { return e.window == window; });
		});
	if (o.kind != "script")
		return false;
	const std::string call = "@@event janela " + window;
	for (size_t at = o.script.find(call); at != std::string::npos; at = o.script.find(call, at + 1))
		if (const unsigned char c = at + call.size() < o.script.size() ? o.script[at + call.size()] : ' '; !std::isalnum(c) && c != '_')
			return true;
	return false;
}
std::vector<std::string> crafts_of(const s_npc& o) {
	if (o.crafts_set)
		return o.crafts;
	std::vector<std::string> out;
	for (const s_oficio& c : OFICIOS)
		if (opens(o, c.janela))
			out.push_back(c.key);
	return out;
}
bool talks(const s_npc& o) { return o.kind != "enfeite" && o.kind != "conversa" && o.kind != "script"; }
/// O texto na ordem certa e sem sobras do que não vale para aquele tipo.
std::string normal(const s_npc& o) {
	std::string s = std::string("e=") + (o.on ? "1" : "0") + ";n=" + pct(o.name) + ";m=" + o.map + ";p=" + std::to_string(o.x) + "." + std::to_string(o.y) + ";d=" + std::to_string(o.dir)
		+ ";z=" + std::to_string(o.size) + ";s=" + std::to_string(o.sprite);
	if (o.person) {
		s += ";a=";
		for (size_t i = 0; i < LOOKS; ++i)
			s += (i != 0 ? "." : "") + std::to_string(o.look[i]);
	}
	s += ";f=" + o.kind;
	if (o.kind == "janela")
		s += ";w=" + o.window;
	if (talks(o) && !blank(o.talk))
		s += ";t=" + pct(o.talk);
	if (o.kind != "enfeite" && o.kind != "script" && o.art.side >= 0)
		s += ";c=" + art_text(o.art);
	if (o.kind == "conversa")
		s += ";b=" + pages_text(o.pages);
	s += model_text(o);
	if (!o.scene.empty())
		s += ";q=" + pct(o.scene);
	for (size_t i = 0; i < o.places.size(); ++i) {
		const s_place& p = o.places[i];
		s += (i == 0 ? ";P=" : ",") + p.map + "." + std::to_string(p.x) + "." + std::to_string(p.y) + "." + std::to_string(p.dir);
	}
	if (o.crafts_set) {
		std::string list;
		for (const std::string& key : o.crafts)
			list += (list.empty() ? "" : ",") + key;
		s += ";O=" + (list.empty() ? "-" : list);
	}
	return s + life_text(o.life);
}

// ---------------------------------------------------------------- mundo

bool sprite_ok(const s_npc& o) {
	if (o.sprite >= OWN_MIN && o.sprite <= OWN_MAX)
		return !o.person && g_sprites.count(o.sprite) != 0;
	if (o.person || pcdb_checkid(o.sprite))
		return o.person && pcdb_checkid(o.sprite);
	return (npcdb_checkid(o.sprite) && o.sprite != JT_INVISIBLE && o.sprite != JT_HIDDEN_WARP_NPC) || mobdb_checkid(o.sprite) || homdb_checkid(o.sprite);
}
/// Pelo nome interno, que é único: nenhum ponteiro ou número fica guardado, então o @reloadscript não deixa referência morta.
npc_data* live_of(int32 id, int32 k = 0) { return npc_name2id(exname_of(id, k).c_str()); }
int32 places_of(const s_npc& o) { return 1 + static_cast<int32>(o.places.size()); }
s_place place_of(const s_npc& o, int32 k) { return k == 0 ? s_place{ o.map, o.x, o.y, o.dir } : o.places[k - 1]; }
/// O primeiro lugar em que ele está no mundo.
npc_data* any_of(int32 id, const s_npc& o) {
	for (int32 k = 0; k < places_of(o); ++k)
		if (npc_data* nd = live_of(id, k); nd != nullptr)
			return nd;
	return nullptr;
}
e_state state_of(int32 id, const s_npc& o, int32 k = 0) {
	if (!o.on)
		return HIDDEN;
	const s_place p = place_of(o, k);
	const int16 m = map_mapname2mapid(p.map.c_str());
	const map_data* mapdata = m >= 0 ? map_getmapdata(m) : nullptr;
	if (mapdata == nullptr || p.x >= mapdata->xs || p.y >= mapdata->ys)
		return NO_MAP;
	if (!sprite_ok(o))
		return NO_SPRITE;
	const npc_data* nd = live_of(id, k);
	return (nd == nullptr || nd->m != m) && mapdata->npc_num >= MAX_NPC_PER_MAP - MAP_ROOM ? FULL : SHOWN;
}
/// O rAthena não aceita a barra de escape logo depois de um byte acima de 0x7e (metade de uma letra coreana): ali o texto é partido em dois, somados.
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
std::string says(const s_npc& o, const std::string& talk, const s_art& art) {
	std::string s;
	if (art.side >= 0)
		s += "\tcutin " + quoted(art.file) + "," + std::to_string(art.side) + ";\n";
	if (o.kind != "placa")
		s += "\tmes " + quoted("[" + o.name + "]") + ";\n";
	for (const std::string& line : split(talk, '\n'))
		s += "\tmes " + quoted(line.empty() ? " " : line) + ";\n";
	return s;
}
constexpr const char* BYE = "\tclose2;\n\tcutin \"\",255;\n";
std::string item_name(int32 id) {
	const std::shared_ptr<item_data> it = item_db.find(static_cast<t_itemid>(id));
	return it != nullptr ? it->ename : "#" + std::to_string(id);
}
/// Uma página é um rótulo. Cobrança, limite e peso são conferidos antes de qualquer troca: ou tudo acontece, ou nada.
std::string page_body(int32 id, const s_npc& o, const s_page& p) {
	const s_art& art = p.art.side >= 0 ? p.art : o.art;
	const std::string label = "L_" + std::to_string(p.uid), mark = std::string(p.limit > 2 ? "#" : "") + "NE" + std::to_string(id) + "_" + std::to_string(p.uid);
	const auto refuse = [&](const std::string& when, const std::string& talk) { return "\tif (" + when + ") {\n" + says(o, talk, art) + "\tgoto L_X;\n\t}\n"; };
	std::string s = label + ":\n", need, list, weight;
	if (p.limit == 1 || p.limit == 3)
		s += refuse(mark, "Isso é só uma vez, e você já recebeu.");
	else if (p.limit != 0)
		s += "\t.@day = atoi(gettimestr(\"%Y%m%d\",9));\n" + refuse(mark + " == .@day", "Por hoje é só. Volte amanhã.");
	for (const s_thing& t : p.cost) {
		need += (need.empty() ? "" : " || ") + (t.kind == 'z' ? "Zeny < " : "countitem(" + std::to_string(t.id) + ") < ") + std::to_string(t.qty);
		list += "\n- " + std::to_string(t.qty) + (t.kind == 'z' ? " zeny" : " " + item_name(t.id));
	}
	if (!need.empty())
		s += refuse(need, "Você precisa de:" + list);
	for (const s_thing& t : p.give)
		if (t.kind == 'i')
			weight += (weight.empty() ? "" : ",") + std::to_string(t.id) + "," + std::to_string(t.qty);
	if (!weight.empty())
		s += refuse("!checkweight(" + weight + ")", "Sua mochila está cheia ou pesada demais. Abra espaço e volte.");
	for (const s_thing& t : p.cost)
		s += t.kind == 'z' ? "\tZeny -= " + std::to_string(t.qty) + ";\n" : "\tdelitem " + std::to_string(t.id) + "," + std::to_string(t.qty) + ";\n";
	if (p.limit != 0)
		s += "\t" + mark + " = " + (p.limit == 1 || p.limit == 3 ? "1" : ".@day") + ";\n";
	for (const s_thing& t : p.give)
		s += t.kind == 'h' ? "\tpercentheal 100,100;\n" : t.kind == 'z' ? "\tZeny += " + std::to_string(t.qty) + ";\n" : "\tgetitem " + std::to_string(t.id) + "," + std::to_string(t.qty) + ";\n";
	if (p.gesture.any())
		s += "\tnpcpose " + std::to_string(p.gesture.pose) + "," + std::to_string(p.gesture.secs) + "," + std::to_string(p.gesture.emote) + ";\n";
	s += says(o, p.talk, art);
	if (!p.options.empty()) {
		std::string all, go;
		for (size_t i = 0; i < p.options.size(); ++i) {
			const s_option& e = p.options[i];
			const std::string when = e.cond == 'n' ? "BaseLevel >= " + std::to_string(e.a) : e.cond == 'z' ? "Zeny >= " + std::to_string(e.a) : "countitem(" + std::to_string(e.a) + ") >= " + std::to_string(e.b);
			all += (all.empty() ? "" : ",") + (e.cond == '-' ? quoted(e.text) : "(" + when + ") ? " + quoted(e.text) + " : \"\"");
			const std::string picked = "\tif (.@go == " + std::to_string(i + 1) + ") ";
			if (e.to != 0)
				go += picked + "goto L_" + std::to_string(e.to) + ";\n";
			else if (!e.window.empty())
				go += picked + "{\n\tdispbottom " + quoted("@@event janela " + e.window) + ";\n\tend;\n\t}\n";
			else if (!e.map.empty())
				go += picked + "{\n\twarp " + quoted(e.map) + "," + std::to_string(e.x) + "," + std::to_string(e.y) + ";\n\tend;\n\t}\n";
		}
		return s + "\t.@go = select(" + all + ");\n\tclear;\n" + go + "\tend;\n";   // o clear fecha a caixa e a arte: a próxima página abre limpa
	}
	if (p.after == 'p')
		return s + "\tnext;\n\tgoto L_" + std::to_string(p.next) + ";\n";
	s += BYE;
	if (p.after == 'w')
		s += "\tdispbottom " + quoted("@@event janela " + p.window) + ";\n";
	else if (p.after == 'm')
		s += "\twarp " + quoted(p.map) + "," + std::to_string(p.x) + "," + std::to_string(p.y) + ";\n";
	return s + "\tend;\n";
}
std::string shop_of(int32 id) { return "midgard_shop_" + std::to_string(id); }
std::string dots(int32 n) {   // 12500 -> 12.500
	std::string s = std::to_string(n);
	for (int32 i = static_cast<int32>(s.size()) - 3; i > 0; i -= 3)
		s.insert(static_cast<size_t>(i), ".");
	return s;
}
std::string pay(const s_npc& o, int32 price) {
	return price == 0 ? "" : "\tif (Zeny < " + std::to_string(price) + ") {\n" + says(o, "Você precisa de " + dots(price) + " zeny.", o.art) + "\tgoto L_X;\n\t}\n\tZeny -= " + std::to_string(price) + ";\n";
}
std::string model_body(int32 id, const s_npc& o) {
	std::string s;
	if (o.kind == "loja")
		return (blank(o.talk) ? "" : says(o, o.talk, o.art) + BYE) + "\tcallshop " + quoted(shop_of(id)) + "," + (o.only_buy ? "1" : "0") + ";\n";
	if (o.kind == "teleporte") {
		std::string all, go;
		for (size_t i = 0; i < o.goes.size(); ++i) {
			const s_go& g = o.goes[i];
			all += quoted(g.name + (g.price != 0 ? " (" + dots(g.price) + " zeny)" : "")) + ",";
			go += "\tif (.@go == " + std::to_string(i + 1) + ") {\n" + pay(o, g.price) + "\twarp " + quoted(g.map) + "," + std::to_string(g.x) + "," + std::to_string(g.y) + ";\n\tend;\n\t}\n";
		}
		return says(o, blank(o.talk) ? "Para onde você quer ir?" : o.talk, o.art) + "\t.@go = select(" + all + quoted("Ficar por aqui") + ");\n\tclear;\n" + go + "\tend;\nL_X:\n" + BYE;
	}
	if (o.fee != 0)   // curandeiro
		s += says(o, blank(o.talk) ? "Posso cuidar de você por " + dots(o.fee) + " zeny." : o.talk, o.art) + "\t.@go = select(" + quoted("Quero (" + dots(o.fee) + " zeny)") + "," + quoted("Não, obrigado") + ");\n\tclear;\n\tif (.@go != 1) end;\n" + pay(o, o.fee);
	if (o.heals)
		s += "\tspecialeffect2 EF_HEAL2;\n\tpercentheal 100,100;\n";
	for (const std::string& key : o.buffs)
		if (const s_buff* b = buff_of(key); b != nullptr)
			s += std::string("\tsc_start ") + b->sc + "," + std::to_string(o.minutes * 60000) + "," + std::to_string(b->val) + ";\n";
	if (o.fee == 0 && !blank(o.talk))
		s += says(o, o.talk, o.art) + BYE;
	return s + "\tend;\nL_X:\n" + BYE;
}
/// O corpo do script, com as chaves. O script livre começa na mesma linha da chave: assim a linha do erro é a que a pessoa vê.
std::string body_of(int32 id, const s_npc& o) {
	const std::string hello = std::string(o.life.any() ? "npcchamou;" : "") + (crafts_of(o).empty() ? "" : "npcoficio;");
	if (o.kind == "script")
		return "{ " + hello + o.script + "\nend;\n}\n";
	std::string s = "{\n" + (hello.empty() ? "" : "\t" + hello + "\n");
	if (o.kind == "loja" || o.kind == "teleporte" || o.kind == "curandeiro")
		return s + model_body(id, o) + "\tend;\n}\n";
	if (o.kind == "conversa") {
		for (const s_page& p : o.pages)
			s += page_body(id, o, p);
		return s + "L_X:\n" + BYE + "\tend;\n}\n";
	}
	if (o.kind != "enfeite" && !blank(o.talk))
		s += says(o, o.talk, o.art) + BYE;
	if (o.kind == "janela")
		s += "\tdispbottom " + quoted("@@event janela " + o.window) + ";\n";
	return s + "\tend;\n}\n";
}
/// Quem conversa com ele veria a caixa presa na tela: o script acaba junto com o NPC.
int32 life_key(int32 id, int32 k) { return id + k * 1000000; }   // no npcvida, cada lugar é um
void take_out(int32 id, int32 k) {
	if (npc_data* nd = live_of(id, k); nd != nullptr) {
		s_mapiterator* iter = mapit_getallusers();
		for (map_session_data* sd = reinterpret_cast<map_session_data*>(mapit_first(iter)); mapit_exists(iter); sd = reinterpret_cast<map_session_data*>(mapit_next(iter)))
			if (sd->npc_id == nd->id)
				clif_scriptclose(*sd, nd->id);
		mapit_free(iter);
		npcvida_drop(life_key(id, k), nd);
		npc_unload(nd, true);
	} else
		npcvida_drop(life_key(id, k), nullptr);
	g_live.erase({ id, k });
}
void drop_shop(int32 id) {
	g_shops.erase(id);
	if (npc_data* shop = npc_name2id(shop_of(id).c_str()); shop != nullptr) {
		s_mapiterator* iter = mapit_getallusers();
		for (map_session_data* sd = reinterpret_cast<map_session_data*>(mapit_first(iter)); mapit_exists(iter); sd = reinterpret_cast<map_session_data*>(mapit_next(iter)))
			if (sd->npc_shopid == shop->id)
				sd->npc_shopid = 0;
		mapit_free(iter);
		npc_unload(shop, true);
	}
}
/// Tira de todos os lugares a partir do `from`.
int32 take_all(int32 id, int32 from = 0) {
	std::vector<int32> list;
	for (const auto& [key, text] : g_live)
		if (key.first == id && key.second >= from)
			list.push_back(key.second);
	for (const int32 k : list)
		take_out(id, k);
	if (from == 0)
		drop_shop(id);
	return static_cast<int32>(list.size());
}
bool put_in(int32 id, int32 k, const s_npc& o, const std::string& text) {
	const std::string body = body_of(id, o);
	script_code* code = parse_script(body.c_str(), "midgard/npcedit", 1, 0);
	if (code == nullptr)
		return false;
	script_free_code(code);
	take_out(id, k);
	const std::string ex = exname_of(id, k);
	const s_place at = place_of(o, k);
	if (o.kind != "loja")
		drop_shop(id);
	else if (g_shops[id] != text || npc_name2id(shop_of(id).c_str()) == nullptr) {   // uma loja só, para todos os lugares
		drop_shop(id);
		std::string s1 = "-", s2 = "shop", s3 = shop_of(id), s4 = "-1,no";
		for (const auto& [item, price] : o.shop)
			s4 += "," + std::to_string(item) + ":" + std::to_string(price);
		const std::string line = s1 + "\t" + s2 + "\t" + s3 + "\t" + s4 + "\n";
		npc_midgard_shop(s1.data(), s2.data(), s3.data(), s4.data(), line.c_str());
		if (npc_name2id(s3.c_str()) == nullptr)
			return false;
		g_shops[id] = text;
	}
	std::string w1 = at.map + "," + std::to_string(at.x) + "," + std::to_string(at.y) + "," + std::to_string(at.dir), w2 = "script", w3 = o.name + "::" + ex, w4 = std::to_string(o.sprite) + ",{";
	const std::string all = w1 + "\t" + w2 + "\t" + w3 + "\t" + w4 + body.substr(1);
	npc_midgard_parse(w1.data(), w2.data(), w3.data(), w4.data(), all.c_str());
	npc_data* nd = npc_name2id(ex.c_str());
	if (nd == nullptr)
		return false;
	nd->size = o.size;
	if (o.person) {   // a classe já foi posta e zerou o resto
		static constexpr int32 PART[] = { LOOK_HAIR, LOOK_HAIR_COLOR, LOOK_CLOTHES_COLOR, LOOK_BODY2, LOOK_HEAD_TOP, LOOK_HEAD_MID, LOOK_HEAD_BOTTOM, LOOK_ROBE, LOOK_WEAPON, LOOK_SHIELD };
		nd->vd.sex = static_cast<char>(o.look[0]);
		for (size_t i = 0; i < ARRAYLENGTH(PART); ++i)
			if (PART[i] != LOOK_BODY2 || o.look[i + 1] != 0)
				nd->vd.look[PART[i]] = o.look[i + 1];
		nd->vd.dead_sit = o.look[11] != 0 ? 2 : 0;
	}
	if (o.person || o.size != 0)
		unit_refresh(nd);
	s_life life = o.life;
	if (k != 0)
		life.walk = '-';   // a rota é do primeiro lugar
	npcvida_put(life_key(id, k), *nd, life);
	if (o.kind == "script" && o.script.find("OnInit:") != std::string::npos)
		npc_event_do((ex + "::OnInit").c_str());
	g_live[{ id, k }] = text;
	return true;
}
TIMER_FUNC(npcedit_timer) {
	npcedit_step();
	oficio_tick();
	return 0;
}
TIMER_FUNC(npcvida_timer) {
	npcvida_tick();
	return 0;
}
TIMER_FUNC(npcflow_timer) {
	npcvida_flow();
	return 0;
}

// ---------------------------------------------------------------- respostas

std::string row_json(int32 id, const s_saved& s) {
	std::string more;
	for (int32 k = 1; k < places_of(s.npc); ++k)
		more += std::to_string(state_of(id, s.npc, k));
	return "[" + std::to_string(id) + "," + std::to_string(state_of(id, s.npc)) + ",\"" + rev_of(s.text) + "\",\"" + s.by + "\",\"" + s.text + "\",\"" + more + "\"]";
}
std::string answer(const map_session_data& sd, int32 id = 0, const std::string& warn = "") {
	std::string rows;
	for (const auto& [n, s] : g_saved)
		rows += (rows.empty() ? "" : ",") + row_json(n, s);
	const map_data* mapdata = sd.m >= 0 ? map_getmapdata(sd.m) : nullptr;
	return "ok|{\"map\":\"" + std::string(mapdata != nullptr ? mapdata->name : "") + "\",\"x\":" + std::to_string(sd.x) + ",\"y\":" + std::to_string(sd.y) + ",\"id\":" + std::to_string(id) + ",\"warn\":\"" + warn + "\",\"rows\":[" + rows + "]}";
}
bool can_go(const std::string& map, int32 x, int32 y) {
	const int16 m = map_mapname2mapid(map.c_str());
	const map_data* mapdata = m >= 0 ? map_getmapdata(m) : nullptr;
	return mapdata != nullptr && mapdata->instance_id <= 0 && x > 0 && y > 0 && x < mapdata->xs && y < mapdata->ys && map_getcell(m, static_cast<int16>(x), static_cast<int16>(y), CELL_CHKREACH);
}
/// Itens e mapas da conversa existem? "" = sim.
std::string check_pages(const s_npc& o) {
	for (size_t i = 0; i < o.pages.size(); ++i) {
		const s_page& p = o.pages[i];
		const std::string where = "Fala " + std::to_string(i + 1) + ": ";
		for (const s_option& e : p.options) {
			if (e.cond == 'i' && !item_db.exists(static_cast<t_itemid>(e.a)))
				return where + "o item " + std::to_string(e.a) + " não existe no servidor.";
			if (!e.map.empty() && !can_go(e.map, e.x, e.y))
				return where + "não dá para chegar em " + e.map + " " + std::to_string(e.x) + ", " + std::to_string(e.y) + ".";
		}
		for (const std::vector<s_thing>* list : { &p.cost, &p.give })
			for (const s_thing& t : *list) {
				const std::shared_ptr<item_data> it = t.kind == 'i' ? item_db.find(static_cast<t_itemid>(t.id)) : nullptr;
				if (t.kind == 'i' && it == nullptr)
					return where + "o item " + std::to_string(t.id) + " não existe no servidor.";
				if (it != nullptr && list == &p.cost && !itemdb_isstackable2(it.get()))
					return where + it->ename + " não empilha: só dá para cobrar item que empilha, para não levar um equipamento seu com refino ou carta.";
				if (it != nullptr && !itemdb_isstackable2(it.get()) && t.qty > 20)
					return where + "dê no máximo 20 de um item que não empilha.";
			}
		if (p.after == 'm' && !can_go(p.map, p.x, p.y))
			return where + "não dá para chegar em " + p.map + " " + std::to_string(p.x) + ", " + std::to_string(p.y) + ".";
	}
	return "";
}
std::string check_model(const s_npc& o) {
	for (const auto& [id, price] : o.shop)
		if (!item_db.exists(static_cast<t_itemid>(id)))
			return "O item " + std::to_string(id) + " não existe no servidor.";
	for (const s_go& g : o.goes)
		if (!can_go(g.map, g.x, g.y))
			return "Não dá para chegar em " + g.name + ": " + g.map + " " + std::to_string(g.x) + ", " + std::to_string(g.y) + ".";
	return "";
}
/// Loja que dá lucro a quem compra e vende de volta (com o Overcharge no máximo). "" = nenhuma. Em encodeURIComponent.
std::string shop_warn(const s_npc& o) {
	std::string s;
	int32 n = 0;
	for (const auto& [id, price] : o.shop)
		if (const std::shared_ptr<item_data> it = item_db.find(static_cast<t_itemid>(id)); it != nullptr && price < it->value_sell * 1.24 && ++n <= 3)
			s += (s.empty() ? "" : ", ") + it->ename;
	return n == 0 ? "" : pct("Salvo, mas dá para comprar e vender de volta com lucro: " + s + (n > 3 ? " e outros " + std::to_string(n - 3) : "") + ".");
}
/// Um "}" a mais fecharia o script antes da hora, em silêncio.
std::string check_braces(const std::string& s) {
	int32 depth = 0, line = 1;
	for (size_t i = 0; i < s.size(); ++i) {
		if (s[i] == '\n')
			++line;
		else if (s[i] == '/' && i + 1 < s.size() && s[i + 1] == '/')
			while (i + 1 < s.size() && s[i + 1] != '\n')
				++i;
		else if (s[i] == '/' && i + 1 < s.size() && s[i + 1] == '*') {
			for (i += 2; i + 1 < s.size() && !(s[i] == '*' && s[i + 1] == '/'); ++i)
				line += s[i] == '\n';
			++i;
		} else if (s[i] == '"')
			while (++i < s.size() && s[i] != '"') {
				i += s[i] == '\\';
				line += i < s.size() && s[i] == '\n';
			}
		else if (s[i] == '{')
			++depth;
		else if (s[i] == '}' && --depth < 0)
			return "Linha " + std::to_string(line) + ": sobra um }.";
	}
	return depth > 0 ? "Falta fechar " + std::to_string(depth) + " chave(s) }." : "";
}
std::string compile_why(int32 id, const s_npc& o) {
	if (o.kind == "script")
		if (const std::string why = check_braces(o.script); !why.empty())
			return why;
	const std::string why = itemedit_script_why(body_of(id, o), "midgard/npcedit");
	return why.empty() ? "" : o.kind == "script" ? why : "O servidor não entendeu a fala. O NPC continua como estava.";
}
/// Dá para pôr o NPC no lugar `k`? "" = sim. `mine`: quem não conta como ocupando a célula.
std::string check_place(int32 id, const s_npc& o, int32 k, const std::set<const npc_data*>& mine) {
	const s_place p = place_of(o, k);
	const int16 m = map_mapname2mapid(p.map.c_str());
	const map_data* mapdata = m >= 0 ? map_getmapdata(m) : nullptr;
	if (mapdata == nullptr)
		return o.on ? "O mapa " + p.map + " não existe no servidor." : "";
	if (mapdata->instance_id > 0)
		return "Este mapa é de instância: os NPCs dele vêm do evento.";
	if (p.x < 1 || p.y < 1 || p.x >= mapdata->xs || p.y >= mapdata->ys)
		return "Esse lugar fica fora do mapa.";
	for (int32 i = 0; i < k; ++i)
		if (const s_place q = place_of(o, i); q.map == p.map && q.x == p.x && q.y == p.y)
			return "Este lugar está repetido.";
	if (!o.on)
		return "";
	if (state_of(id, o, k) == FULL)
		return "O mapa já tem NPCs demais.";
	for (int32 i = 0; i < mapdata->npc_num; ++i)
		if (const npc_data* nd = mapdata->npc[i]; nd != nullptr && mine.count(nd) == 0 && nd->x == p.x && nd->y == p.y && nd->class_ != JT_FAKENPC && nd->state == NPCVIEW_ENABLE)
			return std::string("Já existe um NPC nesse lugar: ") + std::string(nd->name).substr(0, std::string(nd->name).find('#')) + ".";
	return "";
}
/// "" = pode gravar assim. `moving`: os que mudam de lugar junto (cena) não contam como ocupando a célula.
std::string check(int32 id, const s_npc& o, const std::set<int32>& moving = {}) {
	if (const std::string why = check_pages(o); !why.empty())
		return why;
	if (const std::string why = check_model(o); !why.empty())
		return why;
	std::set<const npc_data*> mine;
	for (const auto& [key, text] : g_live)
		if (key.first == id || moving.count(key.first) != 0)
			mine.insert(live_of(key.first, key.second));
	const int16 m = map_mapname2mapid(o.map.c_str());
	if (m >= 0 && !sprite_ok(o))
		return "Este servidor não tem esse desenho.";
	for (int32 k = 0; k < places_of(o); ++k) {
		if (const std::string why = check_place(id, o, k, mine); !why.empty())
			return (k != 0 ? place_of(o, k).map + " " + std::to_string(place_of(o, k).x) + ", " + std::to_string(place_of(o, k).y) + ": " : "") + why;
		if (k == 0 && m >= 0)
			if (const std::string why = life_check(o.life, m, o.x, o.y); !why.empty())
				return why;
	}
	return "";
}
/// Grava com histórico. x1 vazio = apagado. Devolve o id (0 = falhou).
int32 store(int32 id, const std::string& x1, const std::string& by) {
	const std::string x0 = id != 0 ? g_saved[id].text : "";
	if (!run("START TRANSACTION"))
		return 0;
	bool ok = id != 0 ? (x1.empty() ? run("DELETE FROM `midgard_npcedit` WHERE `id` = " + std::to_string(id))
			: run("UPDATE `midgard_npcedit` SET `x` = '" + x1 + "', `por` = '" + by + "', `at` = UTC_TIMESTAMP() WHERE `id` = " + std::to_string(id)))
		: run("INSERT INTO `midgard_npcedit` (`x`, `por`, `at`) VALUES ('" + x1 + "','" + by + "',UTC_TIMESTAMP())");
	if (ok && id == 0)
		id = static_cast<int32>(Sql_LastInsertId(mmysql_handle));
	ok = ok && id > 0 && run("INSERT INTO `midgard_npcedit_hist` (`id`, `x0`, `x1`, `por`, `at`) VALUES (" + std::to_string(id) + ",'" + x0 + "','" + x1 + "','" + by + "',UTC_TIMESTAMP())") && run("COMMIT");
	if (!ok) {
		run("ROLLBACK");
		return 0;
	}
	return id;
}
std::string quote_free(const std::string& s) {   // o encodeURIComponent deixa ' como está, e aqui ele entraria no SQL
	std::string o;
	for (const char c : s)
		o += c == '\'' ? std::string("%27") : std::string(1, c);
	return o;
}
std::string old_rows(const std::string& sql) {
	std::string o;
	for (const auto& r : rows_of(sql, 4))
		o += (o.empty() ? "[" : ",[") + r[0] + ",\"" + r[1] + "\",\"" + r[2] + "\",\"" + r[3] + "\"]";
	return "ok|{\"rows\":[" + o + "]}";
}
std::string go_there(map_session_data& sd, const s_place& o) {
	const int16 m = map_mapname2mapid(o.map.c_str());
	map_data* mapdata = m >= 0 ? map_getmapdata(m) : nullptr;
	if (mapdata == nullptr)
		return "err|O mapa " + o.map + " não existe no servidor.";
	static constexpr int16 DX[] = { 0, -1, -1, -1, 0, 1, 1, 1 }, DY[] = { 1, 1, 0, -1, -1, -1, 0, 1 };
	int16 x = static_cast<int16>(o.x + 2 * DX[o.dir]), y = static_cast<int16>(o.y + 2 * DY[o.dir]);
	if (!map_getcell(m, x, y, CELL_CHKREACH)) {
		x = static_cast<int16>(o.x);
		y = static_cast<int16>(o.y);
		if (!map_search_freecell(nullptr, m, &x, &y, 5, 5, 1))
			return "err|Não dá para andar perto dele.";
	}
	if (pc_isdead(&sd) || pc_setpos(&sd, mapdata->index, x, y, CLR_TELEPORT) != SETPOS_OK)
		return "err|Não consegui levar você até lá.";
	return "ok|{}";
}
std::string sprites_json(int32 id = 0) {
	std::string o;
	for (const auto& [n, s] : g_sprites)
		o += (o.empty() ? "[" : ",[") + std::to_string(n) + ",\"" + s.file + "\",\"" + s.name + "\"," + (s.walks ? "1" : "0") + "]";
	return "ok|{\"id\":" + std::to_string(id) + ",\"d\":[" + o + "]}";
}
void tell_clients() {
	s_mapiterator* iter = mapit_geteachpc();
	for (auto* sd = reinterpret_cast<map_session_data*>(mapit_first(iter)); mapit_exists(iter); sd = reinterpret_cast<map_session_data*>(mapit_next(iter)))
		if (sd != nullptr && sd->fd > 0 && !population_engine_is_population_pc(sd->id))
			clif_displaymessage(sd->fd, "@@event npcvisual");
	mapit_free(iter);
}
std::string save_sprite(int32 id, const std::string& file, const std::string& raw, const std::string& walks, const std::string& by) {
	std::string name;
	if (file.size() != 13 || file.compare(0, 5, "ro_n_") != 0 || file.find_first_not_of("0123456789abcdef", 5) != std::string::npos || (walks != "0" && walks != "1"))
		return "err|Desenho inválido.";
	if (!unpct(raw, name) || blank(name))
		return "err|Dê um nome ao desenho.";
	if (name.size() > 60)
		return "err|O nome do desenho passou de 60 letras.";
	for (const unsigned char c : name)
		if (c < 32)
			return "err|Dê um nome ao desenho.";
	const s_sprite now = { file, pct(name), by, walks == "1" };
	const std::string values = "`arquivo` = '" + now.file + "', `nome` = '" + now.name + "', `anda` = " + walks + ", `por` = '" + by + "', `at` = UTC_TIMESTAMP()";
	if (id != 0) {
		if (!run("UPDATE `midgard_npcedit_sprite` SET " + values + " WHERE `id` = " + std::to_string(id)))
			return "err|Não consegui gravar; veja o log do servidor.";
	} else {
		if (!run("INSERT INTO `midgard_npcedit_sprite` SET " + values))
			return "err|Não consegui gravar; veja o log do servidor.";
		id = static_cast<int32>(Sql_LastInsertId(mmysql_handle));
		if (id < OWN_MIN || id > OWN_MAX) {
			run("DELETE FROM `midgard_npcedit_sprite` WHERE `id` = " + std::to_string(id));
			return "err|Acabaram os números de desenho próprio.";
		}
	}
	g_sprites[id] = now;
	tell_clients();
	npcedit_step();
	return sprites_json(id);
}
std::string drop_sprite(int32 id) {
	std::string who;
	for (const auto& [n, s] : g_saved)
		if (s.npc.sprite == id && !s.npc.person)
			who += (who.empty() ? "" : ", ") + s.npc.name;
	if (!who.empty())
		return "err|Este desenho está em uso por: " + who + ".";
	if (!run("DELETE FROM `midgard_npcedit_sprite` WHERE `id` = " + std::to_string(id)))
		return "err|Não consegui apagar; veja o log do servidor.";
	g_sprites.erase(id);
	tell_clients();
	return sprites_json();
}
// ---------------------------------------------------------------- artes de canto enviadas (#1240)

bool art_ok(const std::string& s) { return s.size() == 17 && s.compare(0, 5, "ro_c_") == 0 && s.compare(13, 4, ".png") == 0 && s.find_first_not_of("0123456789abcdef", 5) == 13; }
std::string arts_json(int32 n = 0) {
	std::string o;
	for (const auto& [file, a] : g_arts)
		o += (o.empty() ? "[\"" : ",[\"") + file + "\",\"" + a.name + "\"," + (a.gone ? "1" : "0") + "]";
	return "ok|{\"n\":" + std::to_string(n) + ",\"a\":[" + o + "]}";
}
bool art_store(const std::string& file, const s_file& a, const std::string& by) {
	const std::string set = "`nome` = '" + a.name + "', `fora` = " + (a.gone ? "1" : "0") + ", `por` = '" + by + "', `at` = UTC_TIMESTAMP()";
	if (!run("INSERT INTO `midgard_npcedit_arte` SET `arquivo` = '" + file + "', " + set + " ON DUPLICATE KEY UPDATE " + set))
		return false;
	g_arts[file] = a;
	return true;
}
std::string name_art(const std::string& file, const std::string& raw, const std::string& by) {
	std::string name;
	if (!art_ok(file) || !unpct(raw, name) || blank(name) || name.size() > 60)
		return "err|Dê um nome de até 60 letras à arte.";
	for (const unsigned char c : name)
		if (c < 32)
			return "err|Dê um nome de até 60 letras à arte.";
	return art_store(file, { pct(name), false }, by) ? arts_json() : "err|Não consegui gravar; veja o log do servidor.";
}
/// Troca uma arte por outra em todo NPC que a usa; `to` vazio = tira. O arquivo continua no PC: o Histórico pode usar.
std::string swap_art(const std::string& file, const std::string& to, const std::string& by) {
	if (!art_ok(file) || (!to.empty() && (!art_ok(to) || to == file)))
		return "err|Pedido inválido.";
	const auto turn = [&](s_art& a) {
		if (a.side < 0 || a.file != file)
			return false;
		if (to.empty())
			a = {};
		else
			a.file = to;
		return true;
	};
	std::map<int32, s_npc> all;
	for (const auto& [id, s] : g_saved) {
		s_npc npc = s.npc;
		bool hit = turn(npc.art);
		for (s_page& p : npc.pages)
			hit = turn(p.art) || hit;
		if (hit)
			all[id] = npc;
	}
	for (const auto& [id, npc] : all) {
		const std::string clean = quote_free(normal(npc));
		if (store(id, clean, by) == 0)
			return "err|Não consegui gravar; veja o log do servidor.";
		g_saved[id] = { clean, by, npc };
		g_broken.erase(id);
	}
	s_file old = g_arts.count(file) != 0 ? g_arts[file] : s_file{};
	if (!to.empty() && !art_store(to, { old.name, false }, by))
		return "err|Não consegui gravar; veja o log do servidor.";
	old.gone = true;
	if (!art_store(file, old, by))
		return "err|Não consegui gravar; veja o log do servidor.";
	npcedit_step();
	return arts_json(static_cast<int32>(all.size()));
}
/// Leva um NPC, e com ele a cena inteira, mantendo a distância entre eles. Ou vão todos, ou nenhum.
std::string move_scene(map_session_data& sd, int32 id, const std::string& map, int32 x, int32 y, const std::string& by) {
	const s_npc from = g_saved[id].npc;
	std::map<int32, s_npc> all;
	std::set<int32> ids;
	for (const auto& [n, s] : g_saved)
		if (n == id || (!from.scene.empty() && s.npc.scene == from.scene)) {
			s_npc npc = s.npc;
			npc.map = map;
			npc.x += x - from.x;
			npc.y += y - from.y;
			for (auto& [px, py] : npc.life.points) {
				px += x - from.x;
				py += y - from.y;
			}
			all[n] = npc;
			ids.insert(n);
		}
	for (const auto& [n, npc] : all)
		if (const std::string why = check(n, npc, ids); !why.empty())
			return "err|" + (all.size() > 1 ? npc.name + ": " : "") + why;
	for (const auto& [n, npc] : all) {   // todos saem antes: um pode ir para a célula do outro
		const std::string clean = quote_free(normal(npc));
		if (store(n, clean, by) == 0)
			return "err|Não consegui gravar; veja o log do servidor.";
		take_all(n);
		g_saved[n] = { clean, by, npc };
		g_broken.erase(n);
	}
	npcedit_step();
	return answer(sd, id);
}
std::string handle(map_session_data& sd, const std::string& verb, std::istringstream& in) {
	if (verb == "desenhos")
		return sprites_json();
	if (verb == "vida")
		return npcvida_bases(sd.m);
	if (pc_get_group_level(&sd) < 99)
		return "err|Só GM 99 cria NPCs.";
	if (verb == "lista") {
		npcedit_step();
		return answer(sd);
	}
	if (verb == "apagados")
		return old_rows("SELECT `h`.`id`, `h`.`at`, `h`.`por`, `h`.`x0` FROM `midgard_npcedit_hist` AS `h` LEFT JOIN `midgard_npcedit` AS `n` ON `n`.`id` = `h`.`id` WHERE `h`.`x1` = '' AND `n`.`id` IS NULL ORDER BY `h`.`hid` DESC LIMIT 30");
	std::string word, rev, text;
	if (verb == "artes")
		return arts_json();
	if (verb == "arte" || verb == "trocararte" || verb == "tirararte") {
		const std::string by = pct(sd.status.name);
		if (!(in >> word) || (verb != "tirararte" && !(in >> text)))
			return "err|Pedido inválido.";
		return verb == "arte" ? name_art(word, text, by) : swap_art(word, verb == "trocararte" ? text : "", by);
	}
	if (verb == "script") {   // o script que o formulário gera, para ver ou para virar script livre
		s_npc npc;
		if (!(in >> word >> text) || !digits(word))
			return "err|Pedido inválido.";
		if (const std::string why = parse(text, npc); !why.empty())
			return "err|" + why;
		npc.life = {};
		npc.crafts_set = true;   // o ofício é do NPC, não do script: a janela guarda à parte
		npc.crafts.clear();
		const std::string body = body_of(num(word), npc);
		return "ok|{\"s\":\"" + pct(npc.kind == "script" ? npc.script : body.substr(2, body.rfind('}') - 2)) + "\"}";
	}
	if (!(in >> word) || !digits(word, 10))
		return "err|Pedido inválido.";
	const int32 id = num(word);
	if (verb == "quem") {
		const npc_data* nd = map_id2nd(id);
		int32 who = 0, k = 0;
		for (const auto& [key, live] : g_live)
			if (nd != nullptr && live_of(key.first, key.second) == nd)
				std::tie(who, k) = key;
		return "ok|{\"id\":" + std::to_string(who) + ",\"k\":" + std::to_string(k) + "}";
	}
	if (verb == "hist")
		return old_rows("SELECT `id`, `at`, `por`, `x1` FROM `midgard_npcedit_hist` WHERE `id` = " + std::to_string(id) + " AND `x1` <> '' ORDER BY `hid` DESC LIMIT 30");
	if (verb == "desenho" || verb == "tirardesenho") {
		if (id != 0 ? g_sprites.count(id) == 0 : verb != "desenho")
			return "err|Esse desenho não existe mais.";
		std::string file, name, walks;
		if (verb == "tirardesenho")
			return drop_sprite(id);
		return in >> file >> name >> walks ? save_sprite(id, file, name, walks, pct(sd.status.name)) : "err|Pedido inválido.";
	}
	const auto it = g_saved.find(id);
	if (id != 0 && it == g_saved.end())
		return "err|Esse NPC não existe mais. Feche e abra a janela.";
	if (verb == "ir") {
		const int32 k = in >> text ? num(text) : 0;
		return id == 0 || k < 0 || k >= places_of(it->second.npc) ? "err|Pedido inválido." : go_there(sd, place_of(it->second.npc, k));
	}
	if (!(in >> rev))
		return "err|Pedido inválido.";
	if (id != 0 && rev != rev_of(it->second.text))
		return "err|Outro GM mudou este NPC agora. Feche e abra a janela para ver como ficou.";
	const std::string by = pct(sd.status.name);
	if (verb == "apagar") {
		if (id == 0)
			return "err|Pedido inválido.";
		if (store(id, "", by) == 0)
			return "err|Não consegui gravar; veja o log do servidor.";
		take_all(id);
		g_saved.erase(id);
		return answer(sd);
	}
	if (verb == "levar") {
		std::string map, x, y;
		if (id == 0 || !(in >> map >> x >> y) || !map_ok(map) || !digits(x, 4) || !digits(y, 4))
			return "err|Pedido inválido.";
		return move_scene(sd, id, map, num(x), num(y), by);
	}
	if (verb == "salvar") {
		if (!(in >> text))
			return "err|Pedido inválido.";
		s_npc npc;
		if (const std::string why = parse(text, npc); !why.empty())
			return "err|" + why;
		if (const std::string why = check(id, npc); !why.empty())
			return "err|" + why;
		if (id == 0 && g_saved.size() >= TOTAL_MAX)
			return "err|O editor guarda até 500 NPCs. Apague algum antes.";
		const std::string clean = quote_free(normal(npc));
		if (clean.size() > TEXT_MAX)
			return npc.kind == "script" ? "err|O script ficou grande demais." : "err|A conversa ficou grande demais. Divida em dois NPCs.";
		if (id != 0 && clean == it->second.text)
			return answer(sd, id);
		if (const std::string why = compile_why(id, npc); !why.empty())
			return "err|" + why;
		const int32 now = store(id, clean, by);
		if (now == 0)
			return "err|Não consegui gravar; veja o log do servidor.";
		g_saved[now] = { clean, by, npc };
		g_broken.erase(now);
		npcedit_step();
		return answer(sd, now, shop_warn(npc));
	}
	return "err|Pedido desconhecido.";
}

}  // namespace

int32 npcedit_step() {
	if (!ready())
		return 0;
	int32 n = 0;
	for (const auto& [id, s] : g_saved) {
		n += take_all(id, places_of(s.npc));   // lugares que ele não tem mais
		bool shown = false;
		for (int32 k = 0; k < places_of(s.npc); ++k) {
			const bool here = live_of(id, k) != nullptr;
			if (state_of(id, s.npc, k) != SHOWN) {
				if (here) {
					take_out(id, k);
					++n;
				}
				continue;
			}
			shown = true;
			if ((here && g_live[{ id, k }] == s.text) || g_broken.count(id) != 0)
				continue;
			if (put_in(id, k, s.npc, s.text))
				++n;
			else {
				g_broken.insert(id);
				ShowWarning("Midgard: o NPC %d do editor não compilou e ficou como estava.\n", id);
			}
		}
		if (!shown && g_shops.count(id) != 0)
			drop_shop(id);
	}
	return n;
}

namespace {
/// A primeira versão da #1506 punha um NPC por lugar ("f=copia;I=<original>"). Cada um vira um lugar do original; o que o GM tinha mudado (nome ou desenho)
/// vira um NPC à parte, com o que o original faz.
void join_copies() {
	std::map<int32, s_npc> to;
	std::vector<int32> gone;
	for (const auto& r : rows_of("SELECT `id`, `x`, `por` FROM `midgard_npcedit` WHERE `x` LIKE '%;f=copia;I=%' ORDER BY `id`", 3)) {
		const size_t at = r[1].find(";f=copia;I="), end = r[1].find(';', at + 11);
		const int32 id = num(r[0]), from = num(r[1].substr(at + 11, end == std::string::npos ? end : end - at - 11));
		s_npc me;
		if (!parse(r[1].substr(0, at) + ";f=enfeite" + (end == std::string::npos ? "" : r[1].substr(end)), me).empty())
			continue;
		if (to.count(from) == 0) {
			const auto x = rows_of("SELECT `x` FROM `midgard_npcedit` WHERE `id` = " + std::to_string(from), 1);
			if (x.empty() || !parse(x[0][0], to[from]).empty()) {
				to.erase(from);
				continue;
			}
		}
		s_npc& all = to[from];
		if (me.name == all.name && me.sprite == all.sprite && me.on && all.places.size() < PLACES) {
			all.places.push_back({ me.map, me.x, me.y, me.dir });
			gone.push_back(id);
			continue;
		}
		s_npc own = all;
		own.places.clear();
		own.on = me.on;
		own.name = me.name;
		own.map = me.map;
		own.x = me.x;
		own.y = me.y;
		own.dir = me.dir;
		own.size = me.size;
		own.sprite = me.sprite;
		own.person = me.person;
		own.look = me.look;
		own.life = me.life;
		own.scene = me.scene;
		store(id, normal(own), "npcedit");
	}
	for (const auto& [id, npc] : to)
		if (!npc.places.empty() && store(id, normal(npc), "npcedit") == 0)
			return;   // as cópias continuam lá, e a próxima subida tenta de novo
	std::string list;
	for (const int32 id : gone)
		list += (list.empty() ? "" : ",") + std::to_string(id);
	if (!list.empty() && run("DELETE FROM `midgard_npcedit` WHERE `id` IN (" + list + ")") && run("DELETE FROM `midgard_npcedit_hist` WHERE `id` IN (" + list + ")"))
		ShowStatus("Midgard: %u copia(s) de NPC viraram lugares do original.\n", static_cast<uint32>(gone.size()));
}
/// Os NPCs do arpg_hub (#1506), uma vez só: depois disso são NPCs comuns do editor, para mudar ou apagar.
void hub_seed() {
	if (config_int("npcedit", "seed_hub", 0) != 0)
		return;
	bool ok = true;
	int32 n = 0;
	const auto put = [&](s_npc o, const char* name, const s_place& at, int32 sprite, const std::vector<s_place>& more = {}) {
		if (map_mapname2mapid(at.map.c_str()) < 0)
			return 0;
		for (const auto& [id, s] : g_saved)   // uma subida interrompida no meio
			if (s.npc.name == name && s.npc.map == at.map && s.npc.x == at.x && s.npc.y == at.y)
				return id;
		o.name = name;
		o.map = at.map;
		o.x = at.x;
		o.y = at.y;
		o.dir = at.dir;
		o.sprite = sprite;
		for (const s_place& p : more)
			if (map_mapname2mapid(p.map.c_str()) >= 0)
				o.places.push_back(p);
		const std::string text = normal(o);
		const int32 id = store(0, text, "npcedit");
		ok = ok && id != 0;
		if (id != 0) {
			g_saved[id] = { text, "npcedit", o };
			++n;
		}
		return id;
	};
	const auto script = [](const char* body) { s_npc o; o.kind = "script"; o.script = body; return o; };
	const auto go = [](const char* talk, const char* name, const char* map, int32 x, int32 y) { s_npc o; o.kind = "teleporte"; o.talk = talk; o.goes.push_back({ 0, x, y, map, name }); return o; };
	s_npc tools;
	tools.kind = "loja";
	for (const auto& [id, price] : hub::TOOLS)
		if (const std::shared_ptr<item_data> it = item_db.find(static_cast<t_itemid>(id)); it != nullptr)
			tools.shop.emplace_back(id, std::max(1, price != 0 ? price : static_cast<int32>(it->value_buy)));
	std::vector<s_place> towns;
	for (const hub::s_lugar& p : hub::BUFFERS)
		towns.push_back({ p.map, p.x, p.y, p.dir });

	const int32 buffer = put(script(hub::BUFFER), "Master Buffer", { "arpg_hub", 153, 120, 4 }, 936, towns);
	put(tools, "Tool Dealer", { "arpg_hub", 153, 116, 4 }, 497, { { "prontera", 143, 178, 4 } });
	put(script(hub::RESET), "Reset Girl", { "arpg_hub", 153, 112, 4 }, 124, { { "prontera", 154, 195, 5 } });
	put(script(hub::PLAGIO), "Plagiarism Master", { "arpg_hub", 153, 104, 4 }, 747, { { "prontera", 171, 182, 4 } });
	put(script(hub::KAFRA), "Kafra", { "arpg_hub", 153, 108, 4 }, 117);
	put(go("Quer voltar para Prontera?", "Prontera", "prontera", 156, 180), "Return to Prontera", { "arpg_hub", 157, 124, 4 }, 404);
	put(go("Quer ir para o ARPG Hub?", "ARPG Hub", "arpg_hub", 159, 120), "ARPG Hub Teleporter", { "prontera", 140, 174, 4 }, 404);
	if (buffer != 0)
		set_config_int("npcedit", "buffer", buffer, "npcedit");
	if (ok)
		set_config_int("npcedit", "seed_hub", 1, "npcedit");
	ShowStatus("Midgard: %d NPC(s) do arpg_hub no Editor de NPCs.\n", n);
}
}  // namespace

npc_data* npcedit_acha(const char* name) {
	if (npc_data* nd = npc_name2id(name); nd != nullptr)
		return nd;
	std::string want = name;
	if (want == NPC_BUFFER)
		if (const auto it = g_saved.find(static_cast<int32>(config_int("npcedit", "buffer", 0))); it != g_saved.end())
			if (npc_data* nd = any_of(it->first, it->second.npc); nd != nullptr)
				return nd;
	want = want.substr(0, want.find('#'));
	for (const auto& [id, s] : g_saved)
		if (s.npc.name == want)
			if (npc_data* nd = any_of(id, s.npc); nd != nullptr)
				return nd;
	return nullptr;
}
bool npcedit_loja(const std::string& shop, s_oficio_npc& out) {
	for (const auto& [id, s] : g_saved)
		if (shop == shop_of(id)) {
			out = { s.npc.name, s.npc.map, s.npc.x, s.npc.y };
			return true;
		}
	return false;
}

void npcedit_init() {
	g_saved.clear();
	g_sprites.clear();
	g_live.clear();
	g_shops.clear();
	g_broken.clear();
	npcvida_clear();
	oficio_clear();
	if (!ready())
		return;
	for (const auto& r : rows_of("SELECT `id`, `arquivo`, `nome`, `anda`, `por` FROM `midgard_npcedit_sprite`", 5))
		g_sprites[num(r[0])] = { r[1], r[2], r[4], r[3] == "1" };
	g_arts.clear();
	for (const auto& r : rows_of("SELECT `arquivo`, `nome`, `fora` FROM `midgard_npcedit_arte`", 3))
		g_arts[r[0]] = { r[1], r[2] == "1" };
	join_copies();
	for (const auto& r : rows_of("SELECT `id`, `x`, `por` FROM `midgard_npcedit`", 3)) {
		s_npc npc;
		if (const std::string why = parse(r[1], npc); !why.empty()) {
			ShowWarning("Midgard: não entendi o NPC %s do editor (%s); ele fica fora do jogo.\n", r[0].c_str(), why.c_str());
			continue;
		}
		g_saved[num(r[0])] = { r[1], r[2], npc };
	}
	hub_seed();
	if (!g_saved.empty())
		ShowStatus("Midgard: %u NPC(s) do editor.\n", static_cast<uint32>(g_saved.size()));
	if (!g_timer) {
		add_timer_func_list(npcedit_timer, "midgard_npcedit_timer");
		add_timer_interval(gettick() + CHECK, npcedit_timer, 0, 0, CHECK);
		add_timer_func_list(npcvida_timer, "midgard_npcvida_timer");
		add_timer_interval(gettick() + CHECK, npcvida_timer, 0, 0, LIFE);
		add_timer_func_list(npcflow_timer, "midgard_npcflow_timer");
		add_timer_interval(gettick() + CHECK, npcflow_timer, 0, 0, FLOW);
		g_timer = true;
	}
}
void npcedit_garante(const std::string& key, const std::string& name, int32 sprite, const std::string& talk) {
	const s_oficio* o = oficio_of(key);
	const std::string flag = "seed_" + key;
	if (!ready() || o == nullptr || config_int("npcedit", flag.c_str(), 0) != 0)
		return;
	const s_npc* perto = nullptr;
	for (const auto& [id, s] : g_saved) {
		const std::vector<std::string> atende = crafts_of(s.npc);
		if (std::find(atende.begin(), atende.end(), key) != atende.end()) {   // já há um
			set_config_int("npcedit", flag.c_str(), 1, "npcedit");
			return;
		}
		if (perto == nullptr && s.npc.on && !atende.empty())
			perto = &s.npc;
	}
	s_npc n;
	n.map = perto != nullptr ? perto->map : "prontera";
	const int32 x0 = perto != nullptr ? perto->x : 156, y0 = perto != nullptr ? perto->y : 180;
	auto livre = [&](int32 x, int32 y) {
		return can_go(n.map, x, y) && std::none_of(g_saved.begin(), g_saved.end(), [&](const auto& s) { return s.second.npc.map == n.map && std::abs(s.second.npc.x - x) < 3 && std::abs(s.second.npc.y - y) < 3; });
	};
	for (int32 r = 4; r <= 14 && n.x == 0; ++r)
		for (const auto& [dx, dy] : { std::pair<int32, int32>{ r, 0 }, { -r, 0 }, { 0, r }, { 0, -r }, { r, r }, { -r, r } })
			if (n.x == 0 && livre(x0 + dx, y0 + dy)) {
				n.x = x0 + dx;
				n.y = y0 + dy;
			}
	if (n.x == 0) {
		ShowWarning("Midgard: npcedit: nao achei lugar para o NPC do oficio %s; tento de novo na proxima subida.\n", key.c_str());
		return;
	}
	n.name = name;
	n.sprite = sprite;
	n.kind = "janela";
	n.window = o->janela;
	n.talk = talk;
	const std::string text = normal(n);
	const int32 id = store(0, text, "npcedit");
	if (id == 0)
		return;
	g_saved[id] = { text, "npcedit", n };
	set_config_int("npcedit", flag.c_str(), 1, "npcedit");
	ShowStatus("Midgard: NPC %s posto em %s %d,%d.\n", key.c_str(), n.map.c_str(), n.x, n.y);
}
void npcedit_final() {
	g_saved.clear();
	g_sprites.clear();
	g_live.clear();
	g_shops.clear();
	g_broken.clear();
	npcvida_clear();
	oficio_clear();
}

std::vector<std::string> npcedit_oficios(int32 gid) {
	const npc_data* nd = map_id2nd(gid);
	for (const auto& [id, s] : g_saved)
		for (int32 k = 0; nd != nullptr && k < places_of(s.npc); ++k)
			if (nd == live_of(id, k))
				return crafts_of(s.npc);
	return {};
}
std::vector<s_oficio_npc> npcedit_quem(const std::string& key) {
	std::vector<s_oficio_npc> out;
	for (const auto& [id, s] : g_saved)
		if (const std::vector<std::string> list = crafts_of(s.npc); std::find(list.begin(), list.end(), key) != list.end())
			for (int32 k = 0; k < places_of(s.npc); ++k)
				if (live_of(id, k) != nullptr) {
					const s_place p = place_of(s.npc, k);
					out.push_back({ s.npc.name, p.map, p.x, p.y });
				}
	return out;
}

int32 npcedit_ui(int32 fd, map_session_data* sd, const char* message) {
	if (sd == nullptr || message == nullptr)
		return -1;
	std::istringstream in(message);
	std::string req, verb;
	in >> req >> verb;
	if (in.fail() || !digits(req, 15))
		return -1;
	ui_reply(fd, req.c_str(), !ready() || population_engine_is_population_pc(sd->id) ? "err|Indisponível agora." : handle(*sd, verb, in));
	return 0;
}

}  // namespace midgard
