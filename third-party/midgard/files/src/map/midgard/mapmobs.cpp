// Monstros do mapa (#1055). Regras e formatos: mapmobs.hpp.
#include "mapmobs.hpp"

#include <algorithm>
#include <cctype>
#include <cstdlib>
#include <cstring>
#include <map>
#include <set>
#include <sstream>
#include <vector>

#include <common/malloc.hpp>
#include <common/mapindex.hpp>
#include <common/showmsg.hpp>
#include <common/sql.hpp>
#include <common/strlib.hpp>
#include <common/timer.hpp>

#include "../battle.hpp"
#include "../clif.hpp"
#include "../map.hpp"
#include "../mapreg.hpp"
#include "../mob.hpp"
#include "../npc.hpp"
#include "../pc.hpp"
#include "../population_engine.hpp"
#include "../script.hpp"
#include "../status.hpp"
#include "../unit.hpp"
#include "midgard.hpp"
#include "mobnovo.hpp"
#include "observatory.hpp"

namespace midgard {
namespace {

constexpr const char* MARK = "midgard/mapmobs";
constexpr const char* OURS = "midgard/";   // também as linhas do mobnovo
constexpr int32 CHECK = 3000;              // ms entre uma conferência e outra
constexpr int32 QTY_MAX = 500, MAP_MAX = 2000, SECS_MAX = 604800, RADIUS_MAX = 60;
constexpr size_t TEXT_MAX = 30000;

/// Onde e quantos: o que a janela mexe numa linha.
struct s_spot {
	int32 qty = 0;
	int16 x = -1, y = -1, xs = 0, ys = 0;
	uint32 d1 = 0, d2 = 0;
	bool same_place(const s_spot& o) const { return x == o.x && y == o.y && xs == o.xs && ys == o.ys; }
	bool operator==(const s_spot& o) const { return qty == o.qty && same_place(o) && d1 == o.d1 && d2 == o.d2; }
};
struct s_line {
	std::string key;
	spawn_data native{};      // como o jogo a leu (ou como foi posta aqui)
	spawn_data* at = nullptr;   // no moblist agora; nullptr = tirada
	bool added = false;
};
struct s_entry {
	bool off = false;
	uint32 mob = 0;              // só nas postas aqui
	std::string qty, place, secs;
};
using t_entries = std::map<std::string, s_entry>;   // "a1" ou a chave da linha

struct s_saved { std::string text, por; };
std::map<std::string, s_saved> g_saved;                 // mapa -> texto
std::map<int16, std::vector<s_line>> g_lines;           // mapas já lidos
std::map<int16, std::string> g_applied;                 // texto que está no mundo
std::map<int16, int32> g_walk;
std::vector<std::pair<std::string, std::string>> g_told;   // o que as Caçadas receberam
std::set<int16> g_tell;                                 // mapas que já mudaram desde o boot
bool g_timer = false;

bool run(const std::string& sql) {
	if (SQL_ERROR != Sql_QueryStr(mmysql_handle, sql.c_str()))
		return true;
	Sql_ShowDebug(mmysql_handle);
	return false;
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
std::string pct(const std::string& s) {   // encodeURIComponent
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
std::string rev_of(const std::string& text) {   // FNV-1a: igual entre um boot e outro
	uint32 h = 2166136261u;
	for (const unsigned char c : text)
		h = (h ^ c) * 16777619u;
	return std::to_string(h);
}
const std::string& text_of(const std::string& map) {
	static const std::string none;
	const auto it = g_saved.find(map);
	return it != g_saved.end() ? it->second.text : none;
}

// ---------------------------------------------------------------- contas

/// O centro de cada monstro também é sorteado na área (randomize_center_cell): o alcance é o dobro do que a linha diz.
int32 reach_step() { return battle_config.randomize_center_cell ? 2 : 1; }
int32 radius_of(int16 span) { return span > 1 ? (span - 1) * reach_step() : 0; }
int16 span_of(int32 radius) { return static_cast<int16>(radius / reach_step() + 1); }
/// O servidor encolhe ou estica o tempo de renascer (mob_setdelayspawn).
int32 rate_of(const s_mob_db& mob) {
	const int32 rate = status_has_mode(&mob.status, MD_STATUSIMMUNE) ? battle_config.boss_spawn_delay
		: status_has_mode(&mob.status, MD_IGNOREMELEE | MD_IGNOREMAGIC | MD_IGNORERANGED | MD_IGNOREMISC) ? battle_config.plant_spawn_delay : battle_config.mob_spawn_delay;
	return rate > 0 ? rate : 100;
}
int32 secs_of(const s_mob_db& mob, uint32 d1, uint32 d2) { return std::max<int32>(1, static_cast<int32>((static_cast<int64>(d1) + d2 / 2) * rate_of(mob) / 100 / 1000)); }
uint32 delay_for(const s_mob_db& mob, int32 secs) { return static_cast<uint32>(static_cast<int64>(secs) * 1000 * 100 / rate_of(mob)); }

s_spot spot_of(const spawn_data& s) {
	s_spot o;
	o.qty = s.num;
	o.x = s.x;
	o.y = s.y;
	o.xs = s.xs;
	o.ys = s.ys;
	o.d1 = s.delay1;
	o.d2 = s.delay2;
	return o;
}
bool is_mvp(const s_mob_db& mob) { return mob.get_bosstype() == BOSSTYPE_MVP; }
bool ours(const spawn_data& s) { return std::strncmp(s.filepath, OURS, std::strlen(OURS)) == 0; }
std::string base_key(const spawn_data& s) {
	return std::to_string(s.id) + ":" + std::to_string(static_cast<int16>(s.x)) + ":" + std::to_string(static_cast<int16>(s.y)) + ":"   // no servidor x e y são uint16
		 + std::to_string(s.xs) + ":" + std::to_string(s.ys) + ":" + std::to_string(s.delay1) + ":" + std::to_string(s.delay2) + ":";
}

// ---------------------------------------------------------------- mundo

std::vector<std::pair<bool, int32>> g_gids;   // vivo?, gid
int32 gids_of_spawn(mob_data* md, va_list ap) {
	const spawn_data* s = va_arg(ap, const spawn_data*);
	if (md != nullptr && md->spawn == s)
		g_gids.emplace_back(md->prev != nullptr, md->id);
	return 0;
}
/// Tira até `max` monstros da linha, os que esperam para renascer primeiro. Fora da varredura: o unit_free mexe na lista percorrida.
void free_mobs(spawn_data* s, int32 max) {
	g_gids.clear();
	map_foreachmob(gids_of_spawn, s);
	std::sort(g_gids.begin(), g_gids.end());
	int32 n = 0;
	for (const auto& [alive, gid] : g_gids) {
		if (n++ >= max)
			break;
		if (mob_data* md = map_id2md(gid); md != nullptr)
			unit_free(md, CLR_OUTSIGHT);
	}
	g_gids.clear();
}
/// Há monstros de pé no mapa? Com o timer de limpeza correndo eles ainda estão lá, e ninguém chamaria os novos.
bool awake(const map_data& mapdata) { return mapdata.users > 0 || mapdata.mob_delete_timer != INVALID_TIMER; }

void take_out(map_data& mapdata, s_line& line) {
	if (line.at == nullptr)
		return;
	free_mobs(line.at, INT32_MAX);
	mapmobs_count(static_cast<uint32>(line.at->id), mapdata.index, -static_cast<int32>(line.at->num));
	for (spawn_data*& slot : mapdata.moblist)
		if (slot == line.at)
			slot = nullptr;
	aFree(line.at);
	line.at = nullptr;
}
void write_spot(spawn_data& s, const s_spot& to) {
	s.x = to.x;
	s.y = to.y;
	s.xs = to.xs;
	s.ys = to.ys;
	s.num = s.num_base = static_cast<uint16>(to.qty);
	s.delay1 = to.d1;
	s.delay2 = to.d2;
}
bool put_in(int16 m, map_data& mapdata, s_line& line, const s_spot& to) {
	auto* s = static_cast<spawn_data*>(aCalloc(1, sizeof(spawn_data)));
	std::memcpy(s, &line.native, sizeof(spawn_data));
	s->active = 0;
	s->m = m;
	s->state.dynamic = true;
	write_spot(*s, to);
	if (map_addmobtolist(m, s) < 0) {
		aFree(s);
		return false;
	}
	line.at = s;
	mapmobs_count(static_cast<uint32>(s->id), mapdata.index, s->num);
	if (awake(mapdata))
		npc_parse_mob2(s);
	return true;
}
/// Deixa a linha como `to` (nullptr = fora do mapa). true = mudou alguma coisa.
bool move_line(int16 m, map_data& mapdata, s_line& line, const s_spot* to) {
	if (to == nullptr) {
		const bool had = line.at != nullptr;
		take_out(mapdata, line);
		return had;
	}
	if (line.at == nullptr)
		return put_in(m, mapdata, line, *to);
	const s_spot was = spot_of(*line.at);
	if (was == *to)
		return false;
	spawn_data* s = line.at;
	if (!was.same_place(*to))
		free_mobs(s, INT32_MAX);   // todos nascem de novo no lugar novo
	else if (to->qty < was.qty)
		free_mobs(s, std::max(0, static_cast<int32>(s->active) - to->qty));
	mapmobs_count(static_cast<uint32>(s->id), mapdata.index, to->qty - was.qty);
	write_spot(*s, *to);
	if (awake(mapdata))
		npc_parse_mob2(s);
	return true;
}

/// Lê as linhas do jogo que ainda não conhecemos e esquece as que sumiram (@reloadscript, script descarregado). true = apareceu alguma.
bool read_lines(int16 m, const map_data& mapdata) {
	std::vector<s_line>& lines = g_lines[m];
	const auto there = [&mapdata](const spawn_data* s) { return std::find(std::begin(mapdata.moblist), std::end(mapdata.moblist), s) != std::end(mapdata.moblist); };
	bool fresh = false;
	for (const spawn_data* s : mapdata.moblist)
		fresh = fresh || (s != nullptr && !ours(*s) && std::none_of(lines.begin(), lines.end(), [s](const s_line& l) { return l.at == s; }));
	const bool lost = std::any_of(lines.begin(), lines.end(), [&there](const s_line& l) { return l.at != nullptr && !there(l.at); });
	if (!fresh && !lost)
		return false;
	// Sem nenhuma das que conhecíamos: os scripts foram recarregados e até as tiradas voltaram.
	if (std::none_of(lines.begin(), lines.end(), [&there](const s_line& l) { return l.at != nullptr && there(l.at); }))
		lines.clear();
	lines.erase(std::remove_if(lines.begin(), lines.end(), [&there](const s_line& l) { return l.at != nullptr && !there(l.at); }), lines.end());
	for (spawn_data* s : mapdata.moblist) {
		if (s == nullptr || ours(*s) || std::any_of(lines.begin(), lines.end(), [s](const s_line& l) { return l.at == s; }))
			continue;
		const std::string base = base_key(*s);
		int32 n = 0;
		while (std::any_of(lines.begin(), lines.end(), [&](const s_line& l) { return l.key == base + std::to_string(n); }))
			++n;
		s_line line;
		line.key = base + std::to_string(n);
		std::memcpy(&line.native, s, sizeof(spawn_data));
		line.at = s;
		lines.push_back(line);
	}
	return true;
}
s_line* line_of(int16 m, const std::string& key) {
	for (s_line& l : g_lines[m])
		if (l.key == key)
			return &l;
	return nullptr;
}

// ---------------------------------------------------------------- texto

bool parse(const std::string& text, t_entries& out) {
	out.clear();
	for (const std::string& tok : split(text, ';')) {
		const size_t eq = tok.find('=');
		const std::string key = tok.substr(1, eq == std::string::npos ? std::string::npos : eq - 1);
		if (eq != std::string::npos && tok.find_first_not_of("0123456789.,m-", eq + 1) != std::string::npos)
			return false;   // vai para o SQL como está
		const std::vector<std::string> v = eq == std::string::npos ? std::vector<std::string>() : split(tok.substr(eq + 1), ',');
		s_entry e;
		std::string id = key;
		if (key.empty() || key.size() > 80 || key.find_first_not_of("0123456789:-") != std::string::npos)
			return false;
		if (tok[0] == 'r' && eq == std::string::npos)
			e.off = true;
		else if (tok[0] == 'e' && v.size() == 3) {
			e.qty = v[0];
			e.place = v[1];
			e.secs = v[2];
		} else if (tok[0] == 'a' && v.size() == 4 && digits(key, 5) && digits(v[0], 5)) {
			e.mob = static_cast<uint32>(num(v[0]));
			e.qty = v[1];
			e.place = v[2];
			e.secs = v[3];
			id = "a" + key;
		} else
			return false;
		if (!out.emplace(id, e).second)
			return false;
	}
	return true;
}
std::string join(const t_entries& entries) {
	std::string o;
	for (const auto& [id, e] : entries) {
		o += o.empty() ? "" : ";";
		o += e.off ? "r" + id : id[0] == 'a' ? id + "=" + std::to_string(e.mob) + "," + e.qty + "," + e.place + "," + e.secs : "e" + id + "=" + e.qty + "," + e.place + "," + e.secs;
	}
	return o;
}
/// A linha pedida por `e`, a partir de `from`. "" = ok; senão o motivo.
std::string target(const s_entry& e, const s_mob_db& mob, const s_spot& from, s_spot& to) {
	to = from;
	if (e.qty != "-") {
		if (!digits(e.qty, 4) || num(e.qty) < 1 || num(e.qty) > std::max(QTY_MAX, from.qty))
			return "Escolha de 1 a " + std::to_string(QTY_MAX) + " monstros.";
		to.qty = num(e.qty);
	}
	if (e.secs != "-") {
		if (!digits(e.secs, 6) || num(e.secs) < 1 || num(e.secs) > SECS_MAX)
			return "O tempo para renascer vai de 1 segundo a 7 dias.";
		to.d1 = delay_for(mob, num(e.secs));
		to.d2 = 0;
	}
	if (e.place == "m") {
		to.x = to.y = -1;
		to.xs = to.ys = 0;
	} else if (e.place != "-") {
		const std::vector<std::string> p = split(e.place, '.');
		if (p.size() != 3 || !digits(p[0], 4) || !digits(p[1], 4) || !digits(p[2], 2) || num(p[2]) > RADIUS_MAX)
			return "Lugar inválido.";
		to.x = static_cast<int16>(num(p[0]));
		to.y = static_cast<int16>(num(p[1]));
		to.xs = to.ys = span_of(num(p[2]));
	}
	return "";
}
bool can_stand(int16 m, const map_data& mapdata, const s_spot& s) {
	if (s.x < 0)
		return true;
	const int32 rx = radius_of(s.xs), ry = radius_of(s.ys);
	for (int32 y = std::max(0, s.y - ry); y <= std::min<int32>(mapdata.ys - 1, s.y + ry); ++y)
		for (int32 x = std::max(0, s.x - rx); x <= std::min<int32>(mapdata.xs - 1, s.x + rx); ++x)
			if (map_getcell(m, static_cast<int16>(x), static_cast<int16>(y), CELL_CHKREACH))
				return true;
	return false;
}
/// Confere tudo contra o mapa e normaliza: some o que ficou igual ao jogo. "" = ok; senão o motivo.
std::string check(int16 m, const map_data& mapdata, const std::string& text, std::string& out) {
	t_entries in, keep;
	if (text.size() > TEXT_MAX || !parse(text, in))
		return "Pedido inválido.";
	int32 total = 0, lines = 0;
	for (const spawn_data* s : mapdata.moblist)
		lines += s != nullptr && std::strncmp(s->filepath, OURS, std::strlen(OURS)) == 0 && std::strcmp(s->filepath, MARK) != 0;   // as do Editor de monstros
	for (const s_line& l : g_lines[m]) {
		if (l.added)
			continue;
		const auto e = in.find(l.key);
		if (e == in.end()) {
			total += l.native.num;
			++lines;
			continue;
		}
		const std::shared_ptr<s_mob_db> mob = mob_db.find(l.native.id);
		if (mob == nullptr || is_mvp(*mob))
			return "MVP não se muda por aqui: use a administração das Caçadas.";
		if (e->second.off) {
			keep.insert(*e);
			continue;
		}
		const s_spot from = spot_of(l.native);
		s_spot to;
		if (const std::string why = target(e->second, *mob, from, to); !why.empty())
			return mob->jname + ": " + why;
		s_entry n = e->second;
		if (to.qty == from.qty)
			n.qty = "-";
		if (to.same_place(from))
			n.place = "-";
		if (n.secs != "-" && num(n.secs) == secs_of(*mob, from.d1, from.d2))
			n.secs = "-";
		if (n.place != "-" && !can_stand(m, mapdata, to))
			return mob->jname + ": não dá para andar em nenhum ponto dessa área.";
		total += to.qty;
		++lines;
		if (n.qty != "-" || n.place != "-" || n.secs != "-")
			keep[l.key] = n;
	}
	for (const auto& [id, e] : in) {
		if (id[0] != 'a') {
			if (line_of(m, id) == nullptr)
				keep[id] = e;   // sem alvo hoje (linha do jogo mudou numa atualização): fica guardada, sem efeito
			continue;
		}
		const std::shared_ptr<s_mob_db> mob = mob_db.find(e.mob);
		if (mob == nullptr || mob_is_clone(e.mob) || mobnovo_state(e.mob) >= MOB_OFF)
			return "Esse monstro não existe mais no servidor.";
		if (is_mvp(*mob))
			return "MVP não entra por aqui: use a administração das Caçadas.";
		s_spot to;
		if (e.qty == "-" || e.place == "-" || e.secs == "-")
			return "Pedido inválido.";
		if (const std::string why = target(e, *mob, s_spot(), to); !why.empty())
			return mob->jname + ": " + why;
		if (!can_stand(m, mapdata, to))
			return mob->jname + ": não dá para andar em nenhum ponto dessa área.";
		total += to.qty;
		++lines;
		keep[id] = e;
	}
	if (total > MAP_MAX)
		return "São " + std::to_string(total) + " monstros: o máximo por mapa é " + std::to_string(MAP_MAX) + ".";
	if (lines > MAX_MOB_LIST_PER_MAP)
		return "O mapa aceita até " + std::to_string(MAX_MOB_LIST_PER_MAP) + " linhas de monstros.";
	out = join(keep);
	return "";
}

/// Deixa o mundo como o texto pede. Devolve quantas linhas mudaram.
int32 apply(int16 m, map_data& mapdata, const std::string& text) {
	t_entries want;
	parse(text, want);
	std::vector<s_line>& lines = g_lines[m];
	int32 n = 0;
	for (s_line& l : lines) {   // tirar e mudar antes de pôr: libera vaga no moblist
		const auto e = want.find(l.key);
		const std::shared_ptr<s_mob_db> mob = mob_db.find(l.native.id);
		if (mob == nullptr || (!l.added && is_mvp(*mob)))
			continue;
		s_spot to = spot_of(l.native);
		const s_spot from = to;
		const bool out = l.added ? e == want.end() || e->second.mob != static_cast<uint32>(l.native.id) || mobnovo_state(l.native.id) >= MOB_OFF : e != want.end() && e->second.off;
		if (!out && e != want.end() && !target(e->second, *mob, from, to).empty())
			to = from;
		n += move_line(m, mapdata, l, out ? nullptr : &to);
	}
	lines.erase(std::remove_if(lines.begin(), lines.end(), [](const s_line& l) { return l.added && l.at == nullptr; }), lines.end());
	for (const auto& [id, e] : want) {
		const std::shared_ptr<s_mob_db> mob = id[0] == 'a' && line_of(m, id) == nullptr ? mob_db.find(e.mob) : nullptr;
		s_spot to;
		if (mob == nullptr || mobnovo_state(e.mob) >= MOB_OFF || is_mvp(*mob) || !target(e, *mob, s_spot(), to).empty())
			continue;
		s_line l;
		l.key = id;
		l.added = true;
		l.native.id = static_cast<int16>(e.mob);
		safestrncpy(l.native.name, mob->jname.c_str(), NAME_LENGTH);
		safestrncpy(l.native.filepath, MARK, sizeof(l.native.filepath));
		if (put_in(m, mapdata, l, to)) {
			std::memcpy(&l.native, l.at, sizeof(spawn_data));
			lines.push_back(l);
			++n;
		} else
			ShowWarning("Midgard: o mapa %s não tem vaga para mais uma linha de monstros.\n", mapdata.name);
	}
	return n;
}

/// O texto com o estado dos criados que ele põe: desativar ou reativar um no Editor de monstros também pede para aplicar de novo.
std::string sign(const std::string& text) {
	std::string o = text;
	t_entries e;
	if (text.find('a') != std::string::npos && parse(text, e))
		for (const auto& [id, x] : e)
			if (x.mob != 0 && mob_created(x.mob))
				o += "|" + std::to_string(mobnovo_state(x.mob));
	return o;
}

/// Leva às Caçadas os monstros de agora dos mapas mudados: os mesmos que o sorteio dela usa (comuns, 3 ou mais, sem campeões nem criados).
void tell_hunts() {
	std::vector<std::pair<std::string, std::string>> list;
	for (const int16 m : g_tell) {
		const map_data* mapdata = map_getmapdata(m);
		std::map<uint32, int32> here;
		for (const spawn_data* s : mapdata->moblist)
			if (s != nullptr)
				here[static_cast<uint32>(s->id)] += s->num;
		std::string o;
		for (const auto& [id, qty] : here) {
			const std::shared_ptr<s_mob_db> mob = mob_db.find(id);
			if (mob == nullptr || qty < 3 || mob_created(id) || mob->status.class_ == CLASS_BOSS || (mob->sprite.size() > 3 && mob->sprite[0] == 'C' && std::isdigit(static_cast<unsigned char>(mob->sprite[1])) != 0 && mob->sprite[2] == '_'))
				continue;
			o += (o.empty() ? "" : ",") + std::to_string(id) + ":" + std::to_string(qty);
		}
		list.emplace_back(mapdata->name, o.empty() ? "-" : o);
	}
	const int64 total = reference_uid(add_str("$@mgm_n"), 0);
	if (list == g_told && mapreg_readreg(total) == static_cast<int64>(list.size()))
		return;
	const int32 maps = add_str("$@mgm_map$"), mobs = add_str("$@mgm_mobs$");
	for (size_t i = 0; i < list.size(); ++i) {
		mapreg_setregstr(reference_uid(maps, static_cast<uint32>(i)), list[i].first.c_str());
		mapreg_setregstr(reference_uid(mobs, static_cast<uint32>(i)), list[i].second.c_str());
	}
	mapreg_setreg(total, static_cast<int64>(list.size()));
	g_told = list;
	npc_event_do("cacadas_ctrl::OnMapaMobs");
}
TIMER_FUNC(mapmobs_timer) {
	mapmobs_step();
	return 0;
}

// ---------------------------------------------------------------- respostas

std::string spot_json(const s_spot& s, const s_mob_db& mob) {
	return std::to_string(s.qty) + "," + std::to_string(s.x) + "," + std::to_string(s.y) + "," + std::to_string(radius_of(s.xs)) + "," + std::to_string(radius_of(s.ys)) + "," + std::to_string(secs_of(mob, s.d1, s.d2));
}
std::string mob_json(uint32 id, const s_mob_db& mob) {
	const bool plant = status_has_mode(&mob.status, MD_IGNOREMELEE | MD_IGNOREMAGIC | MD_IGNORERANGED | MD_IGNOREMISC);
	return "\"" + std::to_string(id) + "\":[" + std::to_string(mob.lv) + "," + std::to_string(mob.base_exp) + "," + std::to_string(mob.job_exp) + "," + (is_mvp(mob) ? "2" : mob.status.class_ == CLASS_BOSS ? "1" : "0") + ","
		+ (plant ? "1" : "0") + "," + (mob_created(id) ? "1" : "0") + "]";
}
/// "" = dá para mexer aqui; senão o motivo.
std::string why_not(const map_session_data& sd, int16 m) {
	const map_data* mapdata = m >= 0 ? map_getmapdata(m) : nullptr;
	if (mapdata == nullptr || (sd.prev == nullptr && sd.fd > 0))
		return "Espere o mapa carregar.";
	if (!battle_config.dynamic_mobs)
		return "O servidor está com dynamic_mobs desligado.";
	if (mapdata->instance_id > 0 || std::strchr(mapdata->name, '@') != nullptr)
		return "Este mapa é de instância: os monstros dele vêm do evento.";
	return "";
}
int32 walk_of(int16 m, const map_data& mapdata) {
	const auto [it, fresh] = g_walk.try_emplace(m, 0);
	if (fresh)
		for (int16 y = 0; y < mapdata.ys; ++y)
			for (int16 x = 0; x < mapdata.xs; ++x)
				it->second += map_getcell(m, x, y, CELL_CHKREACH) != 0;
	return it->second;
}
std::string answer(const map_session_data& sd, int16 m) {
	const map_data& mapdata = *map_getmapdata(m);
	const std::string name = mapdata.name;
	std::string out;
	std::set<uint32> ids;
	int32 used = 0;
	const auto add = [&](const std::string& key, uint32 id, const s_mob_db& mob, const s_spot& s, int32 state, const std::string& native) {
		ids.insert(id);
		out += (out.empty() ? "[\"" : ",[\"") + key + "\"," + std::to_string(id) + "," + spot_json(s, mob) + "," + std::to_string(state) + "," + native + "]";
	};
	for (const s_line& l : g_lines[m]) {
		const std::shared_ptr<s_mob_db> mob = mob_db.find(l.native.id);
		if (mob == nullptr)
			continue;
		const s_spot from = spot_of(l.native), now = l.at != nullptr ? spot_of(*l.at) : from;
		add(l.key, static_cast<uint32>(l.native.id), *mob, now, l.added ? 3 : is_mvp(*mob) ? 4 : l.at == nullptr ? 2 : now == from ? 0 : 1, l.added ? "0" : "[" + spot_json(from, *mob) + "]");
	}
	for (const spawn_data* s : mapdata.moblist) {
		used += s != nullptr;
		if (s != nullptr && ours(*s) && std::strcmp(s->filepath, MARK) != 0)
			if (const std::shared_ptr<s_mob_db> mob = mob_db.find(s->id); mob != nullptr)
				add("n" + std::to_string(s->id), static_cast<uint32>(s->id), *mob, spot_of(*s), 5, "0");
	}
	const int32 maps = add_str("$@ccm_map$");   // MVPs do relógio das Caçadas
	for (uint32 i = 0; i < 2000; ++i) {
		const uint32 id = static_cast<uint32>(mapreg_readreg(reference_uid(add_str("$@ccm_mob"), i)));
		if (id == 0)
			break;
		const char* where = mapreg_readregstr(reference_uid(maps, i));
		const std::shared_ptr<s_mob_db> mob = where != nullptr && name == where ? mob_db.find(id) : nullptr;
		if (mob == nullptr)
			continue;
		const auto reg = [i](const char* var) { return static_cast<int32>(mapreg_readreg(reference_uid(add_str(var), i))); };
		s_spot s;
		s.qty = 1;
		if (reg("$@ccm_x") > 0) {
			s.x = static_cast<int16>(reg("$@ccm_x"));
			s.y = static_cast<int16>(reg("$@ccm_y"));
			s.xs = static_cast<int16>(std::max(1, reg("$@ccm_xs")));
			s.ys = static_cast<int16>(std::max(1, reg("$@ccm_ys")));
		}
		s.d1 = delay_for(*mob, std::max(1, reg("$@ccm_d1")));
		add("m" + std::to_string(i), id, *mob, s, 4, "0");
	}
	std::string mobs;
	for (const uint32 id : ids)
		mobs += (mobs.empty() ? "" : ",") + mob_json(id, *mob_db.find(id));
	const auto saved = g_saved.find(name);
	return "ok|{\"map\":\"" + name + "\",\"rev\":\"" + rev_of(text_of(name)) + "\",\"por\":\"" + (saved != g_saved.end() ? saved->second.por : "") + "\",\"w\":" + std::to_string(mapdata.xs) + ",\"h\":" + std::to_string(mapdata.ys)
		+ ",\"walk\":" + std::to_string(walk_of(m, mapdata)) + ",\"free\":" + std::to_string(MAX_MOB_LIST_PER_MAP - used) + ",\"max\":" + std::to_string(MAP_MAX) + ",\"x\":" + std::to_string(sd.x) + ",\"y\":" + std::to_string(sd.y)
		+ ",\"mobs\":{" + mobs + "},\"rows\":[" + out + "]}";
}
bool store(const std::string& map, const std::string& text, const std::string& por) {
	if (!run("START TRANSACTION"))
		return false;
	const bool ok = run("INSERT INTO `midgard_mapmobs_hist` (`map`, `x0`, `x1`, `por`, `at`) VALUES ('" + map + "','" + text_of(map) + "','" + text + "','" + por + "',UTC_TIMESTAMP())")
		&& (text.empty() ? run("DELETE FROM `midgard_mapmobs` WHERE `map` = '" + map + "'")
			: run("REPLACE INTO `midgard_mapmobs` (`map`, `x`, `por`, `at`) VALUES ('" + map + "','" + text + "','" + por + "',UTC_TIMESTAMP())"))
		&& run("COMMIT");
	if (!ok) {
		run("ROLLBACK");
		return false;
	}
	if (text.empty())
		g_saved.erase(map);
	else
		g_saved[map] = { text, por };
	return true;
}
std::string handle(map_session_data& sd, const std::string& verb, std::istringstream& in) {
	if (pc_get_group_level(&sd) < 99)
		return "err|Só GM 99 muda os monstros do mapa.";
	if (verb == "mob") {
		uint32 id = 0;
		in >> id;
		const std::shared_ptr<s_mob_db> mob = in.fail() ? nullptr : mob_db.find(id);
		return mob == nullptr ? "err|Esse monstro não existe no servidor." : "ok|{" + mob_json(id, *mob) + "}";
	}
	const int16 m = sd.m;
	if (const std::string why = why_not(sd, m); !why.empty())
		return "err|" + why;
	map_data& mapdata = *map_getmapdata(m);
	if (verb == "ir") {
		int16 x = 0, y = 0;
		in >> x >> y;
		if (in.fail() || x < 0 || y < 0 || x >= mapdata.xs || y >= mapdata.ys)
			return "err|Lugar inválido.";
		if (!map_getcell(m, x, y, CELL_CHKREACH) && !map_search_freecell(nullptr, m, &x, &y, 10, 10, 1))
			return "err|Não dá para andar perto dali.";
		if (pc_isdead(&sd) || pc_setpos(&sd, mapdata.index, x, y, CLR_TELEPORT) != SETPOS_OK)
			return "err|Não consegui levar você até lá.";
		return "ok|{}";
	}
	mapmobs_step();
	read_lines(m, mapdata);
	if (verb == "aqui")
		return answer(sd, m);
	if (verb == "salvar") {
		std::string map, rev, text, clean;
		if (!(in >> map >> rev >> text))
			return "err|Pedido inválido.";
		if (map != mapdata.name)
			return "err|Você mudou de mapa. Nada foi salvo.";
		if (rev != rev_of(text_of(map)))
			return "err|Outro GM mudou este mapa agora. Feche e abra a janela para ver como ficou.";
		if (const std::string why = check(m, mapdata, text == "-" ? "" : text, clean); !why.empty())
			return "err|" + why;
		if (clean != text_of(map)) {
			if (!store(map, clean, pct(sd.status.name)))
				return "err|Não consegui gravar; veja o log do servidor.";
			mapmobs_step();
		}
		return answer(sd, m);
	}
	return "err|Pedido desconhecido.";
}

}  // namespace

void mapmobs_count(uint32 mob, uint16 mapindex, int32 delta) {
	if (delta > 0) {
		mob_add_spawn(static_cast<uint16>(mob), spawn_info{ mapindex, static_cast<uint16>(delta) });
		return;
	}
	const auto it = mob_spawn_data.find(static_cast<uint16>(mob));
	if (it == mob_spawn_data.end())
		return;
	for (spawn_info& i : it->second)
		if (i.mapindex == mapindex)
			i.qty = static_cast<uint16>(std::max(0, static_cast<int32>(i.qty) + delta));
	it->second.erase(std::remove_if(it->second.begin(), it->second.end(), [](const spawn_info& i) { return i.qty == 0; }), it->second.end());
	std::sort(it->second.begin(), it->second.end(), [](const spawn_info& a, const spawn_info& b) { return a.qty > b.qty; });
}

int32 mapmobs_step() {
	if (!ready() || !battle_config.dynamic_mobs)
		return 0;
	std::set<int16> maps;
	for (const auto& [name, s] : g_saved)
		if (const int16 m = map_mapname2mapid(name.c_str()); m >= 0)
			maps.insert(m);
	for (const auto& [m, text] : g_applied)   // voltou ao original
		maps.insert(m);
	int32 n = 0;
	for (const int16 m : maps) {
		map_data* mapdata = map_getmapdata(m);
		if (mapdata == nullptr)
			continue;
		const bool fresh = read_lines(m, *mapdata);
		const std::string& text = text_of(mapdata->name);
		const std::string now = sign(text);
		const auto done = g_applied.find(m);
		if (!fresh && done != g_applied.end() && done->second == now)
			continue;
		if (g_lines[m].empty() && text.find('a') == std::string::npos && done == g_applied.end())
			continue;   // os scripts ainda não carregaram
		n += apply(m, *mapdata, text);
		g_applied[m] = now;
		g_tell.insert(m);
	}
	tell_hunts();
	return n;
}

void mapmobs_init() {
	g_saved.clear();
	g_lines.clear();
	g_applied.clear();
	g_told.clear();
	g_tell.clear();
	g_walk.clear();
	if (!ready())
		return;
	if (SQL_ERROR == Sql_QueryStr(mmysql_handle, "SELECT `map`, `x`, `por` FROM `midgard_mapmobs`"))
		Sql_ShowDebug(mmysql_handle);
	else {
		while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
			std::string v[3];
			for (int32 i = 0; i < 3; ++i) {
				char* d = nullptr;
				Sql_GetData(mmysql_handle, i, &d, nullptr);
				v[i] = d != nullptr ? d : "";
			}
			t_entries e;
			if (parse(v[1], e) && !e.empty())
				g_saved[v[0]] = { v[1], v[2] };
			else
				ShowWarning("Midgard: não entendi os monstros mudados do mapa %s; ele fica como no jogo.\n", v[0].c_str());
		}
		Sql_FreeResult(mmysql_handle);
	}
	if (!g_saved.empty())
		ShowStatus("Midgard: %u mapa(s) com monstros mudados no jogo.\n", static_cast<uint32>(g_saved.size()));
	if (!g_timer) {
		add_timer_func_list(mapmobs_timer, "midgard_mapmobs_timer");
		add_timer_interval(gettick() + CHECK, mapmobs_timer, 0, 0, CHECK);
		g_timer = true;
	}
}
void mapmobs_reset() {
	g_lines.clear();
	g_applied.clear();
}
void mapmobs_final() {
	g_saved.clear();
	g_lines.clear();
	g_applied.clear();
	g_told.clear();
	g_tell.clear();
	g_walk.clear();
}

int32 mapmobs_ui(int32 fd, map_session_data* sd, const char* message) {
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
