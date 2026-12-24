// Monstros criados no jogo e aparência (#1048, #1049). Regras e formatos: mobnovo.hpp.
#include "mobnovo.hpp"

#include <algorithm>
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
#include "../itemdb.hpp"
#include "../map.hpp"
#include "../mapreg.hpp"
#include "../mob.hpp"
#include "../npc.hpp"
#include "../pc.hpp"
#include "../population_engine.hpp"
#include "../script.hpp"
#include "../status.hpp"
#include "../unit.hpp"
#include "album.hpp"
#include "bestiary.hpp"
#include "mapmobs.hpp"
#include "midgard.hpp"

namespace midgard {
namespace {

constexpr const char* SPAWN_MARK = "midgard/mobnovo";
constexpr int32 SPAWN_CHECK = 3000;   // ms entre uma conferência e outra
constexpr size_t MAPS_MAX = 30;       // mapas por monstro
constexpr int32 QTY_MAX = 200, SECS_MAX = 604800, SCALE_MIN = 30, SCALE_MAX = 400;
constexpr int32 SUMMON_MAX = 20;      // invocados vivos de um mesmo monstro
constexpr uint32 BLANK_BODY = 1002;   // corpo do monstro feito do zero
constexpr int32 HIST_MAX = 50;
constexpr size_t FX_MAX = 5;
constexpr const char* COUNTS = "abco";   // onde conta (mobnovo.hpp)
constexpr int32 MVP_CLOCK_MAX = 20;       // MVPs por mapa no relógio das Caçadas

struct s_novo { int32 st = MOB_ACTIVE; uint32 base = 0; };
struct s_place { std::string map; int32 qty = 0, secs = 0; };
struct s_extra {
	std::string name, sprite, fx, count;   // nome já em texto; desenho = ID ou arquivo; efeitos "678.679" ou "-" (nenhum)
	int32 size = 0;
	std::vector<s_place> where;
	bool empty() const { return name.empty() && sprite.empty() && fx.empty() && count.empty() && size == 0 && where.empty(); }
};
std::map<uint32, s_novo> g_novos;
std::map<uint32, s_extra> g_extra;
std::map<uint32, view_data> g_views;     // aparência do jogo de quem trocou de desenho
std::map<int32, uint32> g_summoned;      // gid -> monstro
std::set<int16> g_maps;                  // mapas onde já pusemos alguém
std::vector<std::string> g_clock;        // o que o relógio das Caçadas recebeu
bool g_timer = false;

bool run(const std::string& sql) {
	if (SQL_ERROR != Sql_QueryStr(mmysql_handle, sql.c_str()))
		return true;
	Sql_ShowDebug(mmysql_handle);
	return false;
}
bool rows(const std::string& sql, int32 cols, std::vector<std::vector<std::string>>& out) {
	out.clear();
	if (!run(sql))
		return false;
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
	return true;
}
bool digits(const std::string& s, size_t max = 9) { return !s.empty() && s.size() <= max && s.find_first_not_of("0123456789") == std::string::npos; }
uint32 num(const std::string& s) { return static_cast<uint32>(std::strtoul(s.c_str(), nullptr, 10)); }

std::string pct(const std::string& s) {   // encodeURIComponent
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
	return o;
}
bool unpct(const std::string& s, std::string& out) {
	auto hex = [](char c) { return c >= '0' && c <= '9' ? c - '0' : c >= 'A' && c <= 'F' ? c - 'A' + 10 : c >= 'a' && c <= 'f' ? c - 'a' + 10 : -1; };
	out.clear();
	for (size_t i = 0; i < s.size(); ++i) {
		if (s[i] != '%') {
			out += s[i];
			continue;
		}
		if (i + 2 >= s.size() || hex(s[i + 1]) < 0 || hex(s[i + 2]) < 0)
			return false;
		out += static_cast<char>(hex(s[i + 1]) * 16 + hex(s[i + 2]));
		i += 2;
	}
	return true;
}
/// O nome vai cru nos pacotes: cabe em NAME_LENGTH e não tem o que o client usa como marca.
std::string name_error(const std::string& n) {
	if (n.empty() || n.front() == ' ' || n.back() == ' ')
		return "Dê um nome ao monstro.";
	if (n.size() >= NAME_LENGTH)
		return "O nome passa de " + std::to_string(NAME_LENGTH - 1) + " letras (letra com acento conta duas).";
	for (const unsigned char c : n)
		if (c < 0x20 || c == 0x7f || std::strchr("\"\\|#@<>~;^", c) != nullptr)
			return "O nome não pode ter \" \\ | # @ < > ~ ; ^.";
	return "";
}
/// Arquivo gravado pelo launcher para monstro: ro_m<id>_<8 hex>.
bool sprite_file(const std::string& s) {
	if (s.size() < 14 || s.size() > 19 || s.compare(0, 4, "ro_m") != 0 || s[s.size() - 9] != '_')
		return false;
	return s.find_first_not_of("0123456789", 4) == s.size() - 9 && s.find_first_not_of("0123456789abcdef", s.size() - 8) == std::string::npos;
}

std::string text_of(const s_extra& x) {
	std::string o, w;
	auto add = [&o](const char* k, const std::string& v) {
		if (!v.empty())
			o += (o.empty() ? "" : ";") + std::string(k) + "=" + v;
	};
	add("n", pct(x.name));
	add("s", x.sprite);
	add("z", x.size != 0 ? std::to_string(x.size) : "");
	add("e", x.fx);
	add("c", x.count);
	for (const s_place& p : x.where)
		w += (w.empty() ? "" : ",") + p.map + ":" + std::to_string(p.qty) + ":" + std::to_string(p.secs);
	add("w", w);
	return o;
}
/// Lê o texto. `live` = pedido da janela (confere tudo contra o mundo); sem ele, o que veio do banco só precisa ter a forma certa.
std::string parse(uint32 id, const std::string& text, s_extra& x, bool live) {
	const bool own = mob_created(id);
	x = {};
	std::stringstream in(text);
	for (std::string tok; std::getline(in, tok, ';');) {
		if (tok.size() < 3 || tok[1] != '=')
			return "Aparência inválida.";
		const std::string v = tok.substr(2);
		if (tok[0] == 'n') {
			if (!own)
				return "Só dá para mudar o nome de monstro criado aqui.";
			if (!unpct(v, x.name))
				return "Nome inválido.";
			if (const std::string e = name_error(x.name); !e.empty())
				return e;
		} else if (tok[0] == 's') {
			if (!sprite_file(v)) {
				if (!digits(v))
					return "Desenho inválido.";
				const uint32 other = num(v);
				if (live && (mob_db.find(other) == nullptr || mob_is_clone(other)))
					return "O monstro " + v + " não existe no servidor.";
				if (other == id)
					continue;
			}
			x.sprite = v;
		} else if (tok[0] == 'z') {
			if (!digits(v, 4) || static_cast<int32>(num(v)) < SCALE_MIN || static_cast<int32>(num(v)) > SCALE_MAX)
				return "O tamanho vai de " + std::to_string(SCALE_MIN) + "% a " + std::to_string(SCALE_MAX) + "%.";
			x.size = num(v) == 100 ? 0 : static_cast<int32>(num(v));
		} else if (tok[0] == 'e') {
			std::stringstream list(v);
			size_t many = 0;
			if (v != "-")
				for (std::string one; std::getline(list, one, '.'); ++many)
					if (!digits(one, 4))
						return "Lista de efeitos inválida.";
			if (many > FX_MAX || v.back() == '.')
				return "São até " + std::to_string(FX_MAX) + " efeitos por monstro.";
			x.fx = v;
		} else if (tok[0] == 'c') {
			if (!own)
				return "Só dá para escolher onde conta um monstro criado aqui.";
			if (v.find_first_not_of(COUNTS) != std::string::npos)
				return "Lista de onde ele conta inválida.";
			for (const char* k = COUNTS; *k != 0; ++k)
				if (v.find(*k) != std::string::npos)
					x.count += *k;
		} else if (tok[0] == 'w') {
			if (!own)
				return "Só dá para escolher os mapas de monstro criado aqui.";
			std::set<std::string> seen;
			std::stringstream list(v);
			for (std::string one; std::getline(list, one, ',');) {
				std::vector<std::string> p;
				std::stringstream parts(one);
				for (std::string s; std::getline(parts, s, ':');)
					p.push_back(s);
				if (p.size() != 3 || p[0].empty() || p[0].size() >= MAP_NAME_LENGTH || p[0].find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-@") != std::string::npos
						|| !digits(p[1], 6) || !digits(p[2], 7))
					return "Lista de mapas inválida.";
				const s_place place{ p[0], static_cast<int32>(num(p[1])), static_cast<int32>(num(p[2])) };
				if (place.qty < 1 || place.qty > QTY_MAX)
					return "Em cada mapa nascem de 1 a " + std::to_string(QTY_MAX) + ".";
				if (place.secs < 1 || place.secs > SECS_MAX)
					return "O tempo para renascer vai de 1 segundo a 7 dias.";
				if (live && p[0].find('@') != std::string::npos)
					return "O mapa " + p[0] + " é de instância: nele o monstro não apareceria.";
				if (live && map_mapname2mapid(p[0].c_str()) < 0)
					return "O mapa " + p[0] + " não existe no servidor.";
				if (!seen.insert(p[0]).second)
					return "O mapa " + p[0] + " está repetido.";
				x.where.push_back(place);
			}
			if (x.where.size() > MAPS_MAX)
				return "Mapas demais (máximo " + std::to_string(MAPS_MAX) + ").";
		} else
			return "Aparência inválida.";
	}
	return own && x.name.empty() ? "Dê um nome ao monstro." : "";
}

// ---------------------------------------------------------------- cadastro

/// Do zero: corpo de Poring, nível 1, neutro, sem drops, habilidades nem EXP de MVP.
void blank(s_mob_db& d) {
	d.dropitem.clear();
	d.mvpitem.clear();
	d.skill.clear();
	d.race2.clear();
	d.lv = 1;
	d.base_exp = d.job_exp = 10;
	d.mexp = 0;
	d.damagetaken = 100;
	d.group_id = 0;
	d.title.clear();
	status_data& s = d.status;
	s.race = RC_FORMLESS;
	s.def_ele = ELE_NEUTRAL;
	s.ele_lv = 1;
}
bool put(uint32 id, const s_novo& n) {
	const std::shared_ptr<s_mob_db> from = mob_db.find(n.base != 0 ? n.base : BLANK_BODY);
	const std::shared_ptr<s_mob_db> body = from != nullptr ? from : mob_db.find(BLANK_BODY);
	if (body == nullptr)
		return false;
	if (from == nullptr)
		ShowWarning("Midgard: a base %u do monstro criado %u sumiu do mob_db; ele fica com corpo de Poring.\n", n.base, id);
	auto d = std::make_shared<s_mob_db>(mobedit_pristine(*body));
	if (const auto v = g_views.find(body->id); v != g_views.end())   // a base está com o desenho trocado
		d->vd = v->second;
	const uint32 look = static_cast<uint32>(d->vd.look[LOOK_BASE]);
	d->id = id;
	d->sprite = "MOB_" + std::to_string(id);
	if (look == body->id)   // desenho de personagem (Seyren, Eremes...) fica como está
		d->vd.look[LOOK_BASE] = id;
	if (n.base == 0 || from == nullptr)
		blank(*d);
	const auto x = g_extra.find(id);
	d->name = d->jname = x != g_extra.end() && !x->second.name.empty() ? x->second.name : d->sprite;
	mob_db.put(id, d);
	return true;
}

/// Quem está no mapa: nome e aparência novos.
int32 redraw_sub(mob_data* md, va_list ap) {
	const uint32 id = va_arg(ap, uint32);
	if (md == nullptr || static_cast<uint32>(md->mob_id) != id || md->db == nullptr)
		return 0;
	if (mob_created(id))
		safestrncpy(md->name, md->db->jname.c_str(), NAME_LENGTH);
	if (md->prev != nullptr && md->status.hp > 0) {
		clif_clearunit_area(*md, CLR_OUTSIGHT);
		clif_spawn(md);
	}
	return 0;
}
/// Nome e aparência no cadastro. Com desenho trocado o client precisa receber o ID do próprio monstro: é por ele que acha o arquivo.
void apply_look(uint32 id, bool live) {
	const std::shared_ptr<s_mob_db> mob = mob_db.find(id);
	if (mob == nullptr)
		return;
	const auto x = g_extra.find(id);
	const bool traded = x != g_extra.end() && !x->second.sprite.empty();
	if (traded && g_views.count(id) == 0)
		g_views[id] = mob->vd;
	if (const auto v = g_views.find(id); v != g_views.end()) {
		mob->vd = v->second;
		if (traded) {
			std::memset(&mob->vd, 0, sizeof(mob->vd));
			mob->vd.look[LOOK_BASE] = id;
			mob->vd.dead_sit = v->second.dead_sit;
		}
	}
	if (mob_created(id) && x != g_extra.end())
		mob->name = mob->jname = x->second.name;
	if (live)
		map_foreachmob(redraw_sub, id);
}

// ---------------------------------------------------------------- nascimento

/// O servidor encolhe ou estica o tempo de renascer (mob_setdelayspawn): aqui vai o contrário, para valer o que foi escolhido.
uint32 delay_for(const s_mob_db& mob, int32 secs) {
	const int32 rate = status_has_mode(&mob.status, MD_STATUSIMMUNE) ? battle_config.boss_spawn_delay
		: status_has_mode(&mob.status, MD_IGNOREMELEE | MD_IGNOREMAGIC | MD_IGNORERANGED | MD_IGNOREMISC) ? battle_config.plant_spawn_delay : battle_config.mob_spawn_delay;
	return static_cast<uint32>(static_cast<int64>(secs) * 1000 * 100 / (rate > 0 ? rate : 100));
}
std::vector<int32> g_gids;
int32 gids_of_spawn(mob_data* md, va_list ap) {
	const spawn_data* s = va_arg(ap, const spawn_data*);
	if (md != nullptr && md->spawn == s)
		g_gids.push_back(md->id);
	return 0;
}
int32 gids_of_mob(mob_data* md, va_list ap) {
	const uint32 id = va_arg(ap, uint32);
	if (md != nullptr && static_cast<uint32>(md->mob_id) == id)
		g_gids.push_back(md->id);
	return 0;
}
int32 free_gids() {   // fora da varredura: o unit_free tira o monstro da lista percorrida
	int32 n = 0;
	for (const int32 gid : g_gids)
		if (mob_data* md = map_id2md(gid); md != nullptr) {
			if (md->tomb_nid != 0)
				mvptomb_destroy(md);
			unit_free(md, CLR_OUTSIGHT);
			++n;
		}
	g_gids.clear();
	return n;
}
void take_out(map_data& mapdata, int32 slot) {
	spawn_data* s = mapdata.moblist[slot];
	g_gids.clear();
	map_foreachmob(gids_of_spawn, s);
	free_gids();
	mapmobs_count(static_cast<uint32>(s->id), mapdata.index, -static_cast<int32>(s->num));   // só o que era daqui: o monstro pode ter linhas da janela Monstros do mapa (#1055)
	mapdata.moblist[slot] = nullptr;
	aFree(s);
}
bool put_in(int16 m, map_data& mapdata, const s_mob_db& mob, int32 qty, uint32 delay) {
	auto* s = static_cast<spawn_data*>(aCalloc(1, sizeof(spawn_data)));
	s->id = static_cast<int16>(mob.id);
	s->m = m;
	s->x = s->y = -1;   // em qualquer lugar do mapa
	s->num = s->num_base = static_cast<uint16>(qty);
	s->delay1 = delay;
	s->state.dynamic = true;
	s->state.boss = mob.get_bosstype() == BOSSTYPE_MVP;   // lápide ao morrer, como os MVPs do jogo
	safestrncpy(s->name, mob.jname.c_str(), NAME_LENGTH);
	safestrncpy(s->filepath, SPAWN_MARK, sizeof(s->filepath));
	if (map_addmobtolist(m, s) < 0) {
		aFree(s);
		return false;
	}
	mob_add_spawn(static_cast<uint16>(mob.id), spawn_info{ mapdata.index, static_cast<uint16>(qty) });
	if (mapdata.users > 0 || mapdata.mob_delete_timer != INVALID_TIMER)   // com o timer correndo, os outros ainda estão lá e ninguém chamaria o nosso
		npc_parse_mob2(s);
	return true;
}
bool is_mvp(const s_mob_db& mob) { return mob.get_bosstype() == BOSSTYPE_MVP; }
/// O relógio das Caçadas está no ar (cacadas_mvp.txt põe a marca no OnInit)?
bool clock_on() { return mapreg_readreg(reference_uid(add_str("$@ccm_base"), 0)) > 0; }
int32 card_of(const s_mob_db& mob) {
	for (const std::shared_ptr<s_mob_drop>& d : mob.dropitem)
		if (const std::shared_ptr<item_data> item = d != nullptr && d->nameid != 0 ? item_db.find(d->nameid) : nullptr; item != nullptr && item->type == IT_CARD)
			return static_cast<int32>(d->nameid);
	return 0;
}
/// Entrega ao NPC a lista dos MVPs criados, se mudou ou se os scripts foram recarregados. 1 = entregou.
int32 publish_mvps() {
	if (!clock_on())
		return 0;
	std::vector<std::string> list;
	for (const auto& [id, n] : g_novos) {
		const auto x = g_extra.find(id);
		const std::shared_ptr<s_mob_db> mob = mob_db.find(id);
		if (n.st != MOB_ACTIVE || x == g_extra.end() || mob == nullptr || !is_mvp(*mob))
			continue;
		const std::string tail = "|" + (x->second.count.empty() ? "-" : x->second.count) + "|" + std::to_string(card_of(*mob)) + "|" + std::to_string(mob->lv) + "|" + pct(mob->jname);
		for (const s_place& p : x->second.where)
			if (map_mapname2mapid(p.map.c_str()) >= 0)
				list.push_back(std::to_string(id) + "|" + p.map + "|" + std::to_string(p.secs) + "|" + std::to_string(p.qty) + tail);
	}
	const int64 total = reference_uid(add_str("$@mgo_n"), 0), rows_reg = add_str("$@mgo_row$");
	const int64 have = mapreg_readreg(total);   // 0 = scripts recarregados; senão, quantas linhas + 1
	if (have == static_cast<int64>(list.size()) + 1 && list == g_clock)
		return 0;
	for (size_t i = 0; i < std::max(list.size(), g_clock.size()); ++i)
		mapreg_setregstr(reference_uid(rows_reg, static_cast<uint32>(i)), i < list.size() ? list[i].c_str() : "");
	mapreg_setreg(total, static_cast<int64>(list.size()) + 1);
	g_clock = list;
	npc_event_do("cacadas_mvp::OnOwn");
	return 1;
}
TIMER_FUNC(mobnovo_timer) {
	mobnovo_spawns_step();
	return 0;
}

bool save_novo(uint32 id, const s_novo& n, const std::string& por) {
	return run("INSERT INTO `midgard_mobedit_novo` (`mob_id`, `estado`, `base`, `por`, `at`) VALUES (" + std::to_string(id) + "," + std::to_string(n.st) + "," + std::to_string(n.base) + ",'" + por
		+ "',UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE `estado` = VALUES(`estado`), `por` = VALUES(`por`), `at` = VALUES(`at`)");
}
void tell_clients() {
	s_mapiterator* iter = mapit_geteachpc();
	for (auto* sd = reinterpret_cast<map_session_data*>(mapit_first(iter)); mapit_exists(iter); sd = reinterpret_cast<map_session_data*>(mapit_next(iter)))
		if (sd != nullptr && sd->fd > 0 && !population_engine_is_population_pc(sd->id))
			clif_displaymessage(sd->fd, "@@event mobvisual");
	mapit_free(iter);
}

}  // namespace

void mobnovo_load() {
	g_novos.clear();
	g_extra.clear();
	g_views.clear();
	std::vector<std::vector<std::string>> r;
	rows("SELECT `mob_id`, `estado`, `base` FROM `midgard_mobedit_novo`", 3, r);
	for (const auto& c : r)
		if (const uint32 id = num(c[0]); mob_created(id))
			g_novos[id] = { c[1] == "1" ? MOB_ACTIVE : c[1] == "3" ? MOB_DRAFT : MOB_OFF, num(c[2]) };
	rows("SELECT `mob_id`, `x` FROM `midgard_mobedit_extra`", 2, r);
	for (const auto& c : r) {
		s_extra x;
		if (const std::string e = parse(num(c[0]), c[1], x, false); e.empty())
			g_extra[num(c[0])] = std::move(x);
		else
			ShowWarning("Midgard: aparência do monstro %s ignorada: %s\n", c[0].c_str(), e.c_str());
	}
	mobnovo_rebuild();
	if (!g_novos.empty())
		ShowStatus("Midgard: %u monstro(s) criado(s) no jogo.\n", static_cast<uint32>(g_novos.size()));
}
void mobnovo_rebuild() {
	g_views.clear();
	for (const auto& [id, n] : g_novos)
		put(id, n);
}
void mobnovo_apply() {
	for (const auto& [id, x] : g_extra)
		apply_look(id, false);
	if (!g_timer) {
		add_timer_func_list(mobnovo_timer, "midgard_mobnovo_timer");
		add_timer_interval(gettick() + SPAWN_CHECK, mobnovo_timer, 0, 0, SPAWN_CHECK);
		g_timer = true;
	}
}
void mobnovo_final() {   // as linhas de nascimento são liberadas com as do mapa
	for (const auto& [id, v] : g_views)
		if (const std::shared_ptr<s_mob_db> mob = mob_db.find(id); mob != nullptr)
			mob->vd = v;
	g_novos.clear();
	g_extra.clear();
	g_views.clear();
	g_summoned.clear();
	g_clock.clear();
}

bool mobnovo_counts(uint32 id, char where) {
	if (!mob_created(id))
		return true;
	const auto n = g_novos.find(id);
	const auto x = g_extra.find(id);
	return n != g_novos.end() && n->second.st == MOB_ACTIVE && x != g_extra.end() && x->second.count.find(where) != std::string::npos;
}
std::vector<uint32> mobnovo_counting(char where) {
	std::vector<uint32> out;
	for (const auto& [id, n] : g_novos)
		if (mobnovo_counts(id, where))
			if (const std::shared_ptr<s_mob_db> mob = mob_db.find(id); mob != nullptr && ((where != 'c' && where != 'o') || is_mvp(*mob)))
				out.push_back(id);
	return out;
}
std::string mobnovo_count_text(uint32 id, char where, bool on) {
	const auto x = g_extra.find(id);
	s_extra v = x != g_extra.end() ? x->second : s_extra{};
	std::string count;
	for (const char* k = COUNTS; *k != 0; ++k)
		if (*k == where ? on : v.count.find(*k) != std::string::npos)
			count += *k;
	v.count = count;
	return text_of(v);
}

int32 mobnovo_state(uint32 id) {
	const auto n = g_novos.find(id);
	return n == g_novos.end() ? 0 : n->second.st;
}
uint32 mobnovo_base(uint32 id) {
	const auto n = g_novos.find(id);
	return n != g_novos.end() ? n->second.base : 0;
}

uint32 mobnovo_create(uint32 base, const std::string& name, const std::string& por, std::string& err) {
	s_extra x;
	if (!unpct(name, x.name))
		err = "Nome inválido.";
	else
		err = name_error(x.name);
	if (!err.empty())
		return 0;
	uint32 id = g_novos.empty() ? MOB_NEW_FIRST : std::max(MOB_NEW_FIRST, g_novos.rbegin()->first + 1);
	if (id > MOB_NEW_MAX)
		for (id = MOB_NEW_MIN; id <= MOB_NEW_MAX && g_novos.count(id) != 0;)
			++id;
	if (id > MOB_NEW_MAX) {
		err = "A faixa de IDs dos monstros criados acabou.";
		return 0;
	}
	const s_novo n{ MOB_DRAFT, base };
	const std::string text = text_of(x);
	bool ok = run("START TRANSACTION") && save_novo(id, n, por)
		&& run("REPLACE INTO `midgard_mobedit_extra` (`mob_id`, `x`) VALUES (" + std::to_string(id) + ",'" + text + "')");
	if (!run(ok ? "COMMIT" : "ROLLBACK") || !ok) {
		err = "Não consegui gravar; veja o log do servidor.";
		return 0;
	}
	g_novos[id] = n;
	g_extra[id] = std::move(x);
	put(id, n);
	apply_look(id, false);
	tell_clients();
	return id;
}
void mobnovo_refresh() {
	mobnovo_spawns_step();
	bestiary_created_changed();
	album_created_changed();
	tell_clients();   // Bestiário, Álbum e Caçadas abertos releem a lista
}
bool mobnovo_enable(uint32 id, bool on, const std::string& por) {
	const auto n = g_novos.find(id);
	if (n == g_novos.end())
		return false;
	s_novo c = n->second;
	c.st = on ? MOB_ACTIVE : MOB_OFF;
	if (!save_novo(id, c, por))
		return false;
	n->second = c;
	mobnovo_refresh();
	if (!on) {   // também os invocados e os do Campo de Treino
		g_gids.clear();
		map_foreachmob(gids_of_mob, id);
		free_gids();
	}
	tell_clients();
	return true;
}
std::string mobnovo_worn_by(uint32 id) {
	const std::string text = std::to_string(id);
	for (const auto& [other, x] : g_extra)
		if (other != id && x.sprite == text)
			if (const std::shared_ptr<s_mob_db> mob = mob_db.find(other); mob != nullptr)
				return mob->jname.c_str();
	return "";
}
void mobnovo_forget(uint32 id) {
	g_gids.clear();
	map_foreachmob(gids_of_mob, id);   // o do Campo de Treino
	free_gids();
	mobnovo_summoned(id);
	g_novos.erase(id);
	g_extra.erase(id);
	g_views.erase(id);
	mob_db.erase(id);
	mobnovo_refresh();
}

std::string mobnovo_summon(map_session_data& sd, uint32 id) {
	if (mobnovo_state(id) == MOB_OFF)
		return "Este monstro está desativado: reative antes.";
	if (mobnovo_state(id) == MOB_DRAFT)
		return "Este monstro ainda é um rascunho: teste no Campo de Treino ou clique em Criar monstro….";
	if (sd.prev == nullptr || pc_isdead(&sd))
		return "Você precisa estar vivo e dentro de um mapa.";
	if (mobnovo_summoned(id) >= SUMMON_MAX)
		return "Já há " + std::to_string(SUMMON_MAX) + " invocados: tire os que estão no mapa.";
	int16 x = sd.x, y = sd.y;
	if (!map_search_freecell(&sd, sd.m, &x, &y, 3, 3, 1)) {
		x = sd.x;
		y = sd.y;
	}
	const int32 gid = mob_once_spawn(&sd, sd.m, x, y, "--ja--", static_cast<int32>(id), 1, "", SZ_SMALL, AI_NONE);
	if (gid <= 0)
		return "O servidor não conseguiu invocar o monstro aqui.";
	g_summoned[gid] = id;
	return "";
}
int32 mobnovo_summoned(uint32 id) {
	int32 n = 0;
	for (auto it = g_summoned.begin(); it != g_summoned.end();) {
		const mob_data* md = map_id2md(it->first);
		if (md == nullptr || static_cast<uint32>(md->mob_id) != it->second || md->status.hp == 0) {
			it = g_summoned.erase(it);
			continue;
		}
		n += it->second == id;
		++it;
	}
	return n;
}
int32 mobnovo_dismiss(uint32 id) {
	mobnovo_summoned(id);   // limpa quem já morreu
	g_gids.clear();
	for (const auto& [gid, mob] : g_summoned)
		if (mob == id)
			g_gids.push_back(gid);
	const int32 n = free_gids();
	mobnovo_summoned(id);
	return n;
}

std::string mobnovo_extra(uint32 id) {
	const auto x = g_extra.find(id);
	return x != g_extra.end() ? text_of(x->second) : "";
}
std::string mobnovo_check(uint32 id, const std::string& text, std::string& out) {
	s_extra x;
	const std::string e = parse(id, text, x, true);
	out = e.empty() ? text_of(x) : "";
	return e;
}
bool mobnovo_commit(uint32 id, const std::string& text, uint32 op, const std::string& por, const std::string& extra) {
	const std::string before = mobnovo_extra(id), key = std::to_string(id);
	if (before == text && extra.empty())
		return true;
	s_extra x;
	if (!parse(id, text, x, false).empty())
		return false;
	bool ok = run("START TRANSACTION");
	if (ok && op != 0)
		ok = run("INSERT INTO `midgard_mobedit_extra_hist` (`op`, `mob_id`, `x0`, `x1`, `por`, `at`) VALUES (" + std::to_string(op) + "," + key + ",'" + before + "','" + text + "','" + por + "',UTC_TIMESTAMP())");
	if (ok)
		ok = run(text.empty() ? "DELETE FROM `midgard_mobedit_extra` WHERE `mob_id` = " + key : "REPLACE INTO `midgard_mobedit_extra` (`mob_id`, `x`) VALUES (" + key + ",'" + text + "')");
	if (ok && !extra.empty())
		ok = run(extra);
	if (!run(ok ? "COMMIT" : "ROLLBACK") || !ok)
		return false;
	if (before == text)
		return true;
	const auto cur = g_extra.find(id);
	const s_extra was = cur != g_extra.end() ? cur->second : s_extra{};
	if (x.empty())
		g_extra.erase(id);
	else
		g_extra[id] = x;
	if (was.name != x.name || was.sprite != x.sprite || was.size != x.size || was.fx != x.fx) {
		tell_clients();          // antes de o monstro reaparecer: o client já pede a lista nova
		apply_look(id, true);
	}
	mobnovo_spawns_step();
	return true;
}
std::string mobnovo_reset_text(uint32 id) {
	const auto x = g_extra.find(id);
	if (x == g_extra.end())
		return "";
	s_extra keep;
	if (mob_created(id)) {
		keep.name = x->second.name;
		keep.where = x->second.where;
		keep.count = x->second.count;
	}
	return text_of(keep);
}
bool mobnovo_before(uint32 id, uint32 op, std::string& out) {
	std::vector<std::vector<std::string>> r;
	rows("SELECT `x0` FROM `midgard_mobedit_extra_hist` WHERE `mob_id` = " + std::to_string(id) + " AND `op` >= " + std::to_string(op) + " ORDER BY `hid` LIMIT 1", 1, r);
	if (r.empty())
		return false;
	out = r[0][0];
	return true;
}
uint32 mobnovo_last_op(uint32 id) {
	std::vector<std::vector<std::string>> r;
	rows("SELECT IFNULL(MAX(`op`), 0) FROM `midgard_mobedit_extra_hist` WHERE `mob_id` = " + std::to_string(id), 1, r);
	return r.empty() ? 0 : num(r[0][0]);
}
std::string mobnovo_hist(uint32 id) {
	std::vector<std::vector<std::string>> r;
	rows("SELECT `op`, DATE_FORMAT(`at`, '%Y-%m-%d %H:%i'), `por`, `x0`, `x1` FROM `midgard_mobedit_extra_hist` WHERE `mob_id` = " + std::to_string(id) + " ORDER BY `hid` DESC LIMIT " + std::to_string(HIST_MAX), 5, r);
	std::string o;
	for (const auto& c : r)
		o += (o.empty() ? "[" : ",[") + c[0] + ",\"" + c[1] + "\",\"" + c[2] + "\",\"" + c[3] + "\",\"" + c[4] + "\"]";
	return "[" + o + "]";
}

int32 mobnovo_card(uint32 id) {
	const std::shared_ptr<s_mob_db> mob = mob_db.find(id);
	return mob != nullptr ? card_of(*mob) : 0;
}
std::vector<s_mob_place> mobnovo_places(uint32 id) {
	std::vector<s_mob_place> out;
	const auto x = g_extra.find(id);
	const std::shared_ptr<s_mob_db> mob = mob_db.find(id);
	if (mobnovo_state(id) != MOB_ACTIVE || x == g_extra.end() || mob == nullptr)
		return out;
	const int64 mul = clock_on() ? mapreg_readreg(reference_uid(add_str("$ccm_mul"), 0)) : 100;
	for (const s_place& p : x->second.where) {
		if (map_mapname2mapid(p.map.c_str()) < 0)
			continue;
		if (!is_mvp(*mob) || p.qty > MVP_CLOCK_MAX || !clock_on()) {
			out.push_back({ p.map, p.qty, 86400.0 * p.qty / p.secs });
			continue;
		}
		double day = 0;   // relógio das Caçadas: cada um tem o tempo próprio e a chave dele
		int32 on = 0;
		for (int32 k = 0; k < p.qty; ++k) {
			const std::string key = p.map + "_" + std::to_string(id) + "_" + std::to_string(k);
			if (mapreg_readreg(reference_uid(add_str(("$ccm_x_" + key).c_str()), 0)) != 0)
				continue;
			const int64 mins = mapreg_readreg(reference_uid(add_str(("$ccm_m_" + key).c_str()), 0));
			day += 86400.0 / std::max(1.0, (mins > 0 ? mins * 60.0 : p.secs) * mul / 100.0);
			++on;
		}
		if (on > 0)
			out.push_back({ p.map, on, day });
	}
	return out;
}
std::string mobnovo_clock(uint32 id) {
	const auto x = g_extra.find(id);
	const std::shared_ptr<s_mob_db> mob = mob_db.find(id);
	if (!mob_created(id) || x == g_extra.end() || mob == nullptr || !is_mvp(*mob) || !clock_on())
		return "[]";
	std::string o;
	for (const s_place& p : x->second.where) {
		if (p.qty > MVP_CLOCK_MAX)
			continue;
		int64 mins = 0;
		int32 off = 0;
		for (int32 k = 0; k < p.qty; ++k) {
			const std::string key = p.map + "_" + std::to_string(id) + "_" + std::to_string(k);
			mins = std::max(mins, mapreg_readreg(reference_uid(add_str(("$ccm_m_" + key).c_str()), 0)));
			off += mapreg_readreg(reference_uid(add_str(("$ccm_x_" + key).c_str()), 0)) != 0;
		}
		if (mins > 0 || off > 0)
			o += (o.empty() ? "[\"" : ",[\"") + p.map + "\"," + std::to_string(mins) + "," + std::to_string(off) + "]";
	}
	return "[" + o + "]";
}

std::string mobnovo_visual() {
	std::set<uint32> ids;
	for (const auto& [id, n] : g_novos)
		ids.insert(id);
	for (const auto& [id, x] : g_extra)
		if (!x.sprite.empty() || x.size != 0 || !x.fx.empty())
			ids.insert(id);
	std::string o;
	for (const uint32 id : ids) {
		const auto x = g_extra.find(id);
		const auto n = g_novos.find(id);
		const s_extra v = x != g_extra.end() ? x->second : s_extra{};
		o += (o.empty() ? "[" : ",[") + std::to_string(id) + ",\"" + pct(v.name) + "\",\"" + v.sprite + "\"," + std::to_string(v.size) + ","
			+ std::to_string(n == g_novos.end() ? 0 : n->second.base != 0 ? n->second.base : BLANK_BODY) + "," + std::to_string(mobnovo_state(id)) + ",\"" + v.fx + "\",\"" + v.count + "\"]";
	}
	return "[" + o + "]";
}
std::string mobnovo_files() {
	std::set<std::string> files;
	std::vector<std::vector<std::string>> r;
	if (!rows("SELECT `x` FROM `midgard_mobedit_extra` UNION SELECT `x0` FROM `midgard_mobedit_extra_hist` UNION SELECT `x1` FROM `midgard_mobedit_extra_hist`", 1, r))
		return "";
	for (const auto& c : r) {
		std::stringstream in(c[0]);
		for (std::string tok; std::getline(in, tok, ';');)
			if (tok.compare(0, 2, "s=") == 0 && sprite_file(tok.substr(2)))
				files.insert(tok.substr(2));
	}
	std::string o;
	for (const std::string& f : files)
		o += (o.empty() ? "\"" : ",\"") + f + "\"";
	return "[" + o + "]";
}

int32 mobnovo_spawns_step() {
	const int32 told = publish_mvps();
	if (!battle_config.dynamic_mobs)
		return told;
	const bool clock = clock_on();
	struct s_want { int32 qty; uint32 delay; };
	std::map<std::pair<int16, uint32>, s_want> want;
	for (const auto& [id, n] : g_novos) {
		const auto x = g_extra.find(id);
		const std::shared_ptr<s_mob_db> mob = mob_db.find(id);
		if (n.st != MOB_ACTIVE || x == g_extra.end() || mob == nullptr)
			continue;
		for (const s_place& p : x->second.where)
			if (const int16 m = map_mapname2mapid(p.map.c_str()); m >= 0 && !(clock && is_mvp(*mob) && p.qty <= MVP_CLOCK_MAX)) {
				want[{ m, id }] = { p.qty, delay_for(*mob, p.secs) };
				g_maps.insert(m);
			}
	}
	int32 changed = told;
	for (const int16 m : g_maps) {
		map_data* mapdata = map_getmapdata(m);
		if (mapdata == nullptr)
			continue;
		for (int32 i = 0; i < MAX_MOB_LIST_PER_MAP; ++i) {
			const spawn_data* s = mapdata->moblist[i];
			if (s == nullptr || std::strcmp(s->filepath, SPAWN_MARK) != 0)
				continue;
			const uint32 id = static_cast<uint32>(s->id);
			const auto w = want.find({ m, id });
			const std::shared_ptr<s_mob_db> mob = mob_db.find(id);
			if (w != want.end() && mob != nullptr && s->num_base == w->second.qty && s->delay1 == w->second.delay && (s->state.boss != 0) == (mob->get_bosstype() == BOSSTYPE_MVP) && mob->jname.compare(0, NAME_LENGTH - 1, s->name) == 0) {
				want.erase(w);
				continue;
			}
			take_out(*mapdata, i);
			++changed;
		}
	}
	for (const auto& [key, w] : want)
		if (put_in(key.first, *map_getmapdata(key.first), *mob_db.find(key.second), w.qty, w.delay))
			++changed;
	return changed;
}

}  // namespace midgard
