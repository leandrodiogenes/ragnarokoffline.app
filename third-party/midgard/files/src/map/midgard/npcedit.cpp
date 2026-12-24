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
#include <vector>

#include <common/showmsg.hpp>
#include <common/sql.hpp>
#include <common/strlib.hpp>
#include <common/timer.hpp>

#include "../battle.hpp"
#include "../clif.hpp"
#include "../homunculus.hpp"
#include "../map.hpp"
#include "../mob.hpp"
#include "../npc.hpp"
#include "../pc.hpp"
#include "../pc_groups.hpp"
#include "../population_engine.hpp"
#include "../script.hpp"
#include "../status.hpp"
#include "../unit.hpp"
#include "midgard.hpp"
#include "observatory.hpp"

namespace midgard {
namespace {

constexpr int32 CHECK = 3000;             // ms entre uma conferência e outra
constexpr size_t NAME_BYTES = 23, TALK_BYTES = 1500, TOTAL_MAX = 500;
constexpr int32 MAP_ROOM = 8;             // vagas de NPC que o mapa guarda para o próprio jogo
constexpr size_t LOOKS = 12;
enum e_state { HIDDEN = 0, SHOWN = 1, NO_MAP = 2, NO_SPRITE = 3, FULL = 4 };

struct s_npc {
	bool on = true;
	std::string name, map, kind, window, talk;   // nome e fala já decodificados
	int32 x = 0, y = 0, dir = 4, size = 0, sprite = 0;
	bool person = false;
	std::array<int32, LOOKS> look{};
};
struct s_saved { std::string text, by; s_npc npc; };
std::map<int32, s_saved> g_saved;
std::map<int32, std::string> g_live;    // texto que está no mundo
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
bool digits(const std::string& s, size_t max = 9) { return !s.empty() && s.size() <= max && s.find_first_not_of("0123456789") == std::string::npos; }
int32 num(const std::string& s) { return static_cast<int32>(std::strtol(s.c_str(), nullptr, 10)); }
std::vector<std::string> split(const std::string& s, char by) {
	std::vector<std::string> out;
	std::stringstream in(s);
	for (std::string tok; std::getline(in, tok, by);)
		out.push_back(tok);
	return out;
}
std::string pct(const std::string& s) {
	static const char* HEX = "0123456789ABCDEF";
	std::string o;
	for (const unsigned char c : s)
		if (std::isalnum(c) != 0 || c == '-' || c == '_' || c == '.')
			o += static_cast<char>(c);
		else {
			o += '%';
			o += HEX[c >> 4];
			o += HEX[c & 15];
		}
	return o;
}
bool unpct(const std::string& s, std::string& out) {
	out.clear();
	for (size_t i = 0; i < s.size(); ++i) {
		const unsigned char c = s[i];
		if (c == '%') {
			if (i + 2 >= s.size() || std::isxdigit(static_cast<unsigned char>(s[i + 1])) == 0 || std::isxdigit(static_cast<unsigned char>(s[i + 2])) == 0)
				return false;
			out += static_cast<char>(std::strtol(s.substr(i + 1, 2).c_str(), nullptr, 16));
			i += 2;
		} else if (std::isalnum(c) != 0 || std::strchr("-_.!~*'()", c) != nullptr)   // o que o encodeURIComponent deixa como está
			out += static_cast<char>(c);
		else
			return false;
	}
	return true;
}
std::string rev_of(const std::string& text) {   // FNV-1a
	uint32 h = 2166136261u;
	for (const unsigned char c : text)
		h = (h ^ c) * 16777619u;
	return std::to_string(h);
}
std::string exname_of(int32 id) { return "midgard_npc_" + std::to_string(id); }

// ---------------------------------------------------------------- texto

/// "" = entendido. Não olha o mundo (mapa, desenho): isso é do check().
std::string parse(const std::string& text, s_npc& o) {
	std::map<std::string, std::string> f;
	for (const std::string& part : split(text, ';')) {
		const size_t eq = part.find('=');
		if (eq != 1 || !f.emplace(part.substr(0, 1), part.substr(2)).second)
			return "Pedido inválido.";
	}
	for (const auto& [k, v] : f)
		if (std::strchr("enmpdzsafwt", k[0]) == nullptr)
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
	if (o.map.empty() || o.map.size() >= MAP_NAME_LENGTH || o.map.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-") != std::string::npos)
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
	if (!unpct(f["t"], o.talk))
		return "Fala inválida.";
	if (o.talk.size() > TALK_BYTES)
		return "A fala passou de 1.500 letras.";
	for (const unsigned char c : o.talk)
		if (c < 32 && c != '\n')
			return "Fala inválida.";
	if (o.kind == "janela") {
		if (o.window.empty() || o.window.size() > 40 || o.window.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_") != std::string::npos)
			return "Escolha a janela que o NPC abre.";
	} else if (o.kind == "fala") {
		if (o.talk.find_first_not_of(" \n") == std::string::npos)
			return "Escreva a fala do NPC.";
	} else if (o.kind != "enfeite")
		return "Escolha o que o NPC faz.";
	return "";
}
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
	if (o.kind != "enfeite" && o.talk.find_first_not_of(" \n") != std::string::npos)
		s += ";t=" + pct(o.talk);
	return s;
}

// ---------------------------------------------------------------- mundo

bool sprite_ok(const s_npc& o) {
	if (o.person || pcdb_checkid(o.sprite))
		return o.person && pcdb_checkid(o.sprite);
	return (npcdb_checkid(o.sprite) && o.sprite != JT_INVISIBLE && o.sprite != JT_HIDDEN_WARP_NPC) || mobdb_checkid(o.sprite) || homdb_checkid(o.sprite);
}
/// Pelo nome interno, que é único: nenhum ponteiro ou número fica guardado, então o @reloadscript não deixa referência morta.
npc_data* live_of(int32 id) { return npc_name2id(exname_of(id).c_str()); }
e_state state_of(int32 id, const s_npc& o) {
	if (!o.on)
		return HIDDEN;
	const int16 m = map_mapname2mapid(o.map.c_str());
	const map_data* mapdata = m >= 0 ? map_getmapdata(m) : nullptr;
	if (mapdata == nullptr || o.x >= mapdata->xs || o.y >= mapdata->ys)
		return NO_MAP;
	if (!sprite_ok(o))
		return NO_SPRITE;
	const npc_data* nd = live_of(id);
	return (nd == nullptr || nd->m != m) && mapdata->npc_num >= MAX_NPC_PER_MAP - MAP_ROOM ? FULL : SHOWN;
}
std::string quoted(const std::string& s) {
	std::string o = "\"";
	for (const char c : s) {
		if (c == '"' || c == '\\')
			o += '\\';
		o += c;
	}
	return o + "\"";
}
/// O corpo do script, com as chaves.
std::string body_of(const s_npc& o) {
	std::string s = "{\n";
	if (o.kind != "enfeite" && !o.talk.empty()) {
		s += "\tmes " + quoted("[" + o.name + "]") + ";\n";
		for (const std::string& line : split(o.talk, '\n'))
			s += "\tmes " + quoted(line.empty() ? " " : line) + ";\n";
		s += o.kind == "janela" ? "\tclose2;\n" : "\tclose;\n";
	}
	if (o.kind == "janela")
		s += "\tdispbottom " + quoted("@@event janela " + o.window) + ";\n";
	return s + "\tend;\n}\n";
}
/// Quem conversa com ele veria a caixa presa na tela: o script acaba junto com o NPC.
void take_out(int32 id) {
	if (npc_data* nd = live_of(id); nd != nullptr) {
		s_mapiterator* iter = mapit_getallusers();
		for (map_session_data* sd = reinterpret_cast<map_session_data*>(mapit_first(iter)); mapit_exists(iter); sd = reinterpret_cast<map_session_data*>(mapit_next(iter)))
			if (sd->npc_id == nd->id)
				clif_scriptclose(*sd, nd->id);
		mapit_free(iter);
		npc_unload(nd, true);
	}
	g_live.erase(id);
}
bool put_in(int32 id, const s_npc& o, const std::string& text) {
	const std::string body = body_of(o);
	script_code* code = parse_script(body.c_str(), "midgard/npcedit", 1, 0);
	if (code == nullptr)
		return false;
	script_free_code(code);
	take_out(id);
	const std::string ex = exname_of(id);
	std::string w1 = o.map + "," + std::to_string(o.x) + "," + std::to_string(o.y) + "," + std::to_string(o.dir), w2 = "script", w3 = o.name + "::" + ex, w4 = std::to_string(o.sprite) + ",{";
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
	g_live[id] = text;
	return true;
}
TIMER_FUNC(npcedit_timer) {
	npcedit_step();
	return 0;
}

// ---------------------------------------------------------------- respostas

std::string row_json(int32 id, const s_saved& s) {
	return "[" + std::to_string(id) + "," + std::to_string(state_of(id, s.npc)) + ",\"" + rev_of(s.text) + "\",\"" + s.by + "\",\"" + s.text + "\"]";
}
std::string answer(const map_session_data& sd, int32 id = 0) {
	std::string rows;
	for (const auto& [n, s] : g_saved)
		rows += (rows.empty() ? "" : ",") + row_json(n, s);
	const map_data* mapdata = sd.m >= 0 ? map_getmapdata(sd.m) : nullptr;
	return "ok|{\"map\":\"" + std::string(mapdata != nullptr ? mapdata->name : "") + "\",\"x\":" + std::to_string(sd.x) + ",\"y\":" + std::to_string(sd.y) + ",\"id\":" + std::to_string(id) + ",\"rows\":[" + rows + "]}";
}
/// "" = pode gravar assim.
std::string check(int32 id, const s_npc& o) {
	const int16 m = map_mapname2mapid(o.map.c_str());
	const map_data* mapdata = m >= 0 ? map_getmapdata(m) : nullptr;
	if (mapdata == nullptr)
		return o.on ? "O mapa " + o.map + " não existe no servidor." : "";
	if (mapdata->instance_id > 0)
		return "Este mapa é de instância: os NPCs dele vêm do evento.";
	if (o.x < 1 || o.y < 1 || o.x >= mapdata->xs || o.y >= mapdata->ys)
		return "Esse lugar fica fora do mapa.";
	if (!sprite_ok(o))
		return "Este servidor não tem esse desenho.";
	if (!o.on)
		return "";
	if (state_of(id, o) == FULL)
		return "O mapa já tem NPCs demais.";
	const npc_data* mine = live_of(id);
	for (int32 i = 0; i < mapdata->npc_num; ++i)
		if (const npc_data* nd = mapdata->npc[i]; nd != nullptr && nd != mine && nd->x == o.x && nd->y == o.y && nd->class_ != JT_FAKENPC && nd->state == NPCVIEW_ENABLE)
			return std::string("Já existe um NPC nesse lugar: ") + std::string(nd->name).substr(0, std::string(nd->name).find('#')) + ".";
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
std::string go_there(map_session_data& sd, const s_npc& o) {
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
std::string handle(map_session_data& sd, const std::string& verb, std::istringstream& in) {
	if (pc_get_group_level(&sd) < 99)
		return "err|Só GM 99 cria NPCs.";
	if (verb == "lista") {
		npcedit_step();
		return answer(sd);
	}
	if (verb == "apagados")
		return old_rows("SELECT `h`.`id`, `h`.`at`, `h`.`por`, `h`.`x0` FROM `midgard_npcedit_hist` AS `h` LEFT JOIN `midgard_npcedit` AS `n` ON `n`.`id` = `h`.`id` WHERE `h`.`x1` = '' AND `n`.`id` IS NULL ORDER BY `h`.`hid` DESC LIMIT 30");
	std::string word, rev, text;
	if (!(in >> word) || !digits(word))
		return "err|Pedido inválido.";
	const int32 id = num(word);
	if (verb == "hist")
		return old_rows("SELECT `id`, `at`, `por`, `x1` FROM `midgard_npcedit_hist` WHERE `id` = " + std::to_string(id) + " AND `x1` <> '' ORDER BY `hid` DESC LIMIT 30");
	const auto it = g_saved.find(id);
	if (id != 0 && it == g_saved.end())
		return "err|Esse NPC não existe mais. Feche e abra a janela.";
	if (verb == "ir")
		return id == 0 ? "err|Pedido inválido." : go_there(sd, it->second.npc);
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
		take_out(id);
		g_saved.erase(id);
		return answer(sd);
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
		if (id != 0 && clean == it->second.text)
			return answer(sd, id);
		script_code* code = parse_script(body_of(npc).c_str(), "midgard/npcedit", 1, 0);
		if (code == nullptr)
			return "err|O servidor não entendeu a fala. O NPC continua como estava.";
		script_free_code(code);
		const int32 now = store(id, clean, by);
		if (now == 0)
			return "err|Não consegui gravar; veja o log do servidor.";
		g_saved[now] = { clean, by, npc };
		g_broken.erase(now);
		npcedit_step();
		return answer(sd, now);
	}
	return "err|Pedido desconhecido.";
}

}  // namespace

int32 npcedit_step() {
	if (!ready())
		return 0;
	int32 n = 0;
	for (const auto& [id, s] : g_saved) {
		const bool here = live_of(id) != nullptr, want = state_of(id, s.npc) == SHOWN;
		if (!want) {
			if (here) {
				take_out(id);
				++n;
			}
			continue;
		}
		if ((here && g_live[id] == s.text) || g_broken.count(id) != 0)
			continue;
		if (put_in(id, s.npc, s.text))
			++n;
		else {
			g_broken.insert(id);
			ShowWarning("Midgard: o NPC %d do editor não compilou e ficou como estava.\n", id);
		}
	}
	return n;
}

void npcedit_init() {
	g_saved.clear();
	g_live.clear();
	g_broken.clear();
	if (!ready())
		return;
	for (const auto& r : rows_of("SELECT `id`, `x`, `por` FROM `midgard_npcedit`", 3)) {
		s_npc npc;
		if (const std::string why = parse(r[1], npc); !why.empty()) {
			ShowWarning("Midgard: não entendi o NPC %s do editor (%s); ele fica fora do jogo.\n", r[0].c_str(), why.c_str());
			continue;
		}
		g_saved[num(r[0])] = { r[1], r[2], npc };
	}
	if (!g_saved.empty())
		ShowStatus("Midgard: %u NPC(s) do editor.\n", static_cast<uint32>(g_saved.size()));
	if (!g_timer) {
		add_timer_func_list(npcedit_timer, "midgard_npcedit_timer");
		add_timer_interval(gettick() + CHECK, npcedit_timer, 0, 0, CHECK);
		g_timer = true;
	}
}
void npcedit_final() {
	g_saved.clear();
	g_live.clear();
	g_broken.clear();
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
