// Midgard -- gestos e andar dos NPCs do editor (#1213, #1214). Formatos no npcvida.hpp.
#include "npcvida.hpp"

#include <algorithm>

#include <common/random.hpp>
#include <common/timer.hpp>

#include "../battle.hpp"
#include "../clif.hpp"
#include "../map.hpp"
#include "../npc.hpp"
#include "../path.hpp"
#include "../pc.hpp"
#include "../population_engine.hpp"
#include "../status.hpp"
#include "../unit.hpp"
#include "npctexto.hpp"

namespace midgard {

bool npcvida_testing = false;
std::string npcvida_last;

namespace {

using namespace npctexto;

constexpr int32 POSE_MAX = 30, WHILE_TALKING = 99, TEXT_BYTES = 120, MOMENTS = 12, POINTS = 30;
constexpr int32 SEEN = 18;                 // células: longe disso ninguém vê, e ele nem anda nem fala
constexpr int32 STEP = 10;                 // células por trecho, sorteando na área
constexpr t_tick GREET_AGAIN = 60000, CLICKED = 1500, STUCK = 3000;

struct s_run {
	s_life life;
	std::string ex;
	bool busy = false, held = false, turned = false, moving = false, back_way = false;
	uint8 dir = 4;                         // para onde olhava antes de virar
	size_t next = 0, at = 0;
	int32 done = 0;                        // gestos feitos
	t_tick moment = 0, walk_at = 0, busy_until = 0, pose_until = 0;
	std::map<uint32, t_tick> greeted;      // char_id -> quando
};
std::map<int32, s_run> g_run;

bool live(const map_session_data* sd) { return npcvida_testing ? sd != nullptr : sd != nullptr && sd->fd > 0 && sd->prev != nullptr && !population_engine_is_population_pc(sd->id); }
template <class F> void each_player(F fn) {
	s_mapiterator* iter = mapit_getallusers();
	for (auto* sd = reinterpret_cast<map_session_data*>(mapit_first(iter)); mapit_exists(iter); sd = reinterpret_cast<map_session_data*>(mapit_next(iter)))
		if (live(sd))
			fn(*sd);
	mapit_free(iter);
}
bool sees(const map_session_data& sd, const npc_data& nd, int32 range = SEEN) { return sd.m == nd.m && std::abs(sd.x - nd.x) <= range && std::abs(sd.y - nd.y) <= range; }
void tell(const npc_data& nd, int32 pose, int32 ms, const std::string& text = "") {
	const std::string line = "@@event npcpose " + std::to_string(nd.id) + " " + std::to_string(pose) + " " + std::to_string(ms) + (text.empty() ? "" : " " + pct(text));
	if (npcvida_testing) {
		npcvida_last = line;
		return;
	}
	each_player([&](map_session_data& sd) { if (sees(sd, nd, AREA_SIZE + 4)) clif_displaymessage(sd.fd, line.c_str()); });
}
void halt(npc_data& nd, s_run& r) {
	if (nd.ud.walktimer != INVALID_TIMER)
		unit_stop_walking(&nd, USW_FIXPOS);
	r.moving = false;
}
void act(npc_data& nd, s_run* r, const s_gesture& g) {
	if (!g.any())
		return;
	const t_tick now = gettick();
	if (r != nullptr) {
		++r->done;
		if (g.pose >= 0) {
			halt(nd, *r);
			r->held = g.secs == WHILE_TALKING;
			r->pose_until = now + (g.secs == 0 || r->held ? CLICKED : g.secs * 1000);
		}
	}
	if (g.pose >= 0 || !g.text.empty())
		tell(nd, g.pose >= 0 ? g.pose : -2, g.secs == WHILE_TALKING ? 600000 : g.secs * 1000, g.text);
	if (g.emote >= 0)
		clif_emotion(nd, static_cast<emotion_type>(g.emote));
}
void face(npc_data& nd, s_run& r, const map_session_data& sd) {
	if (sd.x == nd.x && sd.y == nd.y)
		return;
	const uint8 to = map_calc_dir(&nd, sd.x, sd.y);
	if (!r.turned) {
		r.turned = true;
		r.dir = nd.ud.dir;
	}
	if (to != nd.ud.dir)
		unit_setdir(&nd, to);
}
s_run* run_of(const npc_data& nd) {
	for (auto& [id, r] : g_run)
		if (r.ex == nd.exname)
			return &r;
	return nullptr;
}
bool go(npc_data& nd, s_run& r, int32 x, int32 y) {
	if ((x == nd.x && y == nd.y) || !unit_walktoxy(&nd, static_cast<int16>(x), static_cast<int16>(y), 0))
		return false;
	r.moving = true;
	return true;
}
void walk(npc_data& nd, s_run& r, t_tick now) {
	const s_life& l = r.life;
	if (r.moving) {                        // chegou
		r.moving = false;
		r.walk_at = now + l.pause * 1000;
		if (l.walk == 'r' && nd.x == l.points[r.at].first && nd.y == l.points[r.at].second) {
			const size_t n = l.points.size();
			if (l.circle)
				r.at = (r.at + 1) % n;
			else {
				if ((r.back_way && r.at == 0) || (!r.back_way && r.at + 1 == n))
					r.back_way = !r.back_way;
				r.at = r.back_way ? r.at - 1 : r.at + 1;
			}
		}
	}
	if (now < r.walk_at || now < r.pose_until)
		return;
	if (l.walk == 'r') {
		if (nd.x == l.points[r.at].first && nd.y == l.points[r.at].second) {
			r.moving = true;               // já está no ponto: conta como chegada
			return;
		}
		if (!go(nd, r, l.points[r.at].first, l.points[r.at].second))
			r.walk_at = now + STUCK;
		return;
	}
	const auto [x1, x2] = std::minmax(l.points[0].first, l.points[1].first);
	const auto [y1, y2] = std::minmax(l.points[0].second, l.points[1].second);
	for (int32 i = 0; i < 10; ++i) {
		const int32 x = std::clamp(nd.x + static_cast<int32>(rnd() % (2 * STEP + 1)) - STEP, x1, x2), y = std::clamp(nd.y + static_cast<int32>(rnd() % (2 * STEP + 1)) - STEP, y1, y2);
		if (map_getcell(nd.m, static_cast<int16>(x), static_cast<int16>(y), CELL_CHKPASS) && go(nd, r, x, y))
			return;
	}
	r.walk_at = now + STUCK;
}

}  // namespace

bool gesture_parse(const std::string& s, s_gesture& o) {
	const std::vector<std::string> v = split(s, '.', 4);
	if (v.size() < 3 || (v[0] != "-" && (!digits(v[0], 2) || num(v[0]) > POSE_MAX)) || !digits(v[1], 2) || (num(v[1]) > 60 && num(v[1]) != WHILE_TALKING) || (v[2] != "-" && (!digits(v[2], 3) || num(v[2]) >= ET_MAX)))
		return false;
	o.pose = v[0] == "-" ? -1 : num(v[0]);
	o.secs = num(v[1]);
	o.emote = v[2] == "-" ? -1 : num(v[2]);
	if (v.size() == 4 && (!unpct(v[3], o.text) || o.text.size() > TEXT_BYTES))
		return false;
	for (const unsigned char c : o.text)
		if (c < 32)
			return false;
	return true;
}
std::string gesture_text(const s_gesture& g) {
	return (g.pose < 0 ? "-" : std::to_string(g.pose)) + "." + std::to_string(g.secs) + "." + (g.emote < 0 ? "-" : std::to_string(g.emote)) + "." + pct(g.text);
}
std::string life_parse(std::map<std::string, std::string>& f, s_life& o) {
	if (f.count("o") != 0 && (!digits(f["o"], 2) || (o.base = num(f["o"])) > POSE_MAX))
		return "Animação normal inválida.";
	o.turn = f["u"] == "1";
	const auto talkless = [](int32 secs) { return secs == WHILE_TALKING ? 3 : secs; };   // fora de uma conversa não há "enquanto conversa"
	for (const auto& [key, to] : { std::pair<const char*, s_gesture*>{ "i", &o.click }, { "x", &o.bye } })
		if (!f[key].empty() && !gesture_parse(f[key], *to))
			return "Confira os gestos: o balão vai até 120 letras.";
	o.bye.secs = talkless(o.bye.secs);
	if (!f["j"].empty()) {
		const std::vector<std::string> v = split(f["j"], '.', 2);
		if (v.size() != 2 || !digits(v[0], 2) || (o.range = num(v[0])) < 1 || o.range > AREA_SIZE || !gesture_parse(v[1], o.near))
			return "Confira o gesto de quando alguém chega perto.";
		o.near.secs = talkless(o.near.secs);
		if (!o.near.any())
			o.range = 0;
	}
	if (!f["r"].empty()) {
		const std::vector<std::string> v = split(f["r"], ','), h = v.empty() ? v : split(v[0], '.');
		if (h.size() != 2 || !digits(h[0], 4) || (o.every = num(h[0])) < 5 || o.every > 3600 || v.size() > MOMENTS + 1)
			return "De tempos em tempos: use de 5 a 3600 segundos e até 12 gestos.";
		o.shuffle = h[1] == "1";
		for (size_t i = 1; i < v.size(); ++i) {
			s_gesture g;
			if (!gesture_parse(v[i], g))
				return "Confira os gestos de tempos em tempos: o balão vai até 120 letras.";
			g.secs = talkless(g.secs);
			if (g.any())
				o.moments.push_back(g);
		}
	}
	if (!f["y"].empty()) {
		const std::vector<std::string> v = split(f["y"], ','), h = split(v[0], '.');
		const bool area = h[0] == "a";
		if ((!area && h[0] != "r") || h.size() != (area ? 3u : 4u) || !digits(h[1], 4) || (o.speed = num(h[1])) < 50 || o.speed > 1000 || !digits(h[2], 3) || (o.pause = num(h[2])) > 600)
			return "Andar: confira a velocidade e a pausa (até 600 segundos).";
		o.circle = !area && h[3] == "c";
		for (size_t i = 1; i < v.size(); ++i) {
			const std::vector<std::string> p = split(v[i], '.');
			if (p.size() != 2 || !digits(p[0], 4) || !digits(p[1], 4))
				return "Andar: ponto inválido.";
			o.points.emplace_back(num(p[0]), num(p[1]));
		}
		if (area ? o.points.size() != 2 : o.points.size() < 2)
			return area ? "Andar: marque os dois cantos da área." : "Andar: marque pelo menos dois pontos da rota.";
		if (o.points.size() > POINTS)
			return "Andar: a rota vai até 30 pontos.";
		o.walk = h[0][0];
	}
	return "";
}
std::string life_text(const s_life& o) {
	std::string s;
	if (o.base != 0)
		s += ";o=" + std::to_string(o.base);
	if (o.turn)
		s += ";u=1";
	if (o.click.any())
		s += ";i=" + gesture_text(o.click);
	if (o.bye.any())
		s += ";x=" + gesture_text(o.bye);
	if (o.range != 0)
		s += ";j=" + std::to_string(o.range) + "." + gesture_text(o.near);
	if (!o.moments.empty()) {
		s += ";r=" + std::to_string(o.every) + "." + (o.shuffle ? "1" : "0");
		for (const s_gesture& g : o.moments)
			s += "," + gesture_text(g);
	}
	if (o.walk != '-') {
		s += std::string(";y=") + o.walk + "." + std::to_string(o.speed) + "." + std::to_string(o.pause) + (o.walk == 'r' ? (o.circle ? ".c" : ".v") : "");
		for (const auto& [x, y] : o.points)
			s += "," + std::to_string(x) + "." + std::to_string(y);
	}
	return s;
}
std::string life_check(const s_life& o, int16 m, int32 x, int32 y) {
	const map_data* mapdata = map_getmapdata(m);
	if (o.walk == '-' || mapdata == nullptr)
		return "";
	for (const auto& [px, py] : o.points)
		if (px < 1 || py < 1 || px >= mapdata->xs || py >= mapdata->ys)
			return "Andar: um dos pontos fica fora do mapa.";
	const auto reach = [m](int32 x0, int32 y0, int32 x1, int32 y1) { return (x0 == x1 && y0 == y1) || path_search(nullptr, m, static_cast<int16>(x0), static_cast<int16>(y0), static_cast<int16>(x1), static_cast<int16>(y1), 0, CELL_CHKNOPASS); };
	if (o.walk == 'a') {
		const auto [x1, x2] = std::minmax(o.points[0].first, o.points[1].first);
		const auto [y1, y2] = std::minmax(o.points[0].second, o.points[1].second);
		return x < x1 || x > x2 || y < y1 || y > y2 ? "Andar: o lugar dele precisa ficar dentro da área." : "";
	}
	for (size_t i = 0; i < o.points.size(); ++i) {
		const auto from = i == 0 ? std::pair<int32, int32>{ x, y } : o.points[i - 1];
		if (!reach(from.first, from.second, o.points[i].first, o.points[i].second))
			return "Andar: não dá para chegar ao ponto " + std::to_string(i + 1) + " num trecho só. Marque pontos mais perto um do outro.";
	}
	if (o.circle && !reach(o.points.back().first, o.points.back().second, o.points[0].first, o.points[0].second))
		return "Andar: o último ponto fica longe demais do primeiro para fechar o círculo.";
	return "";
}

void npcvida_put(int32 id, npc_data& nd, const s_life& life) {
	s_run r;
	r.life = life;
	r.ex = nd.exname;
	r.walk_at = gettick() + 1000;
	if (life.walk != '-') {
		nd.speed = static_cast<uint16>(life.speed);
		status_calc_npc(&nd, SCO_FIRST);
	}
	g_run[id] = r;
	if (life.base != 0)
		tell(nd, life.base, -1);
}
void npcvida_drop(int32 id, npc_data* nd) {
	if (nd != nullptr && nd->ud.walktimer != INVALID_TIMER)
		unit_stop_walking(nd, USW_NONE);
	g_run.erase(id);
}
void npcvida_clear() { g_run.clear(); }

void npcvida_tick() {
	if (g_run.empty())
		return;
	std::vector<map_session_data*> players;
	std::map<int32, int32> talking;        // gid do NPC -> quantos conversam
	each_player([&](map_session_data& sd) {
		players.push_back(&sd);
		if (sd.npc_id != 0)
			++talking[sd.npc_id];
	});
	if (players.empty())
		return;
	const t_tick now = gettick();
	for (auto& [id, r] : g_run) {
		npc_data* nd = npc_name2id(r.ex.c_str());
		if (nd == nullptr || nd->m < 0)
			continue;
		if (talking.count(nd->id) != 0 || now < r.busy_until) {
			r.busy = true;
			halt(*nd, r);
			continue;
		}
		if (r.busy) {                      // acabou: volta a ser como era
			r.busy = false;
			if (r.held) {
				r.held = false;
				tell(*nd, -1, 0);
			}
			if (r.turned) {
				r.turned = false;
				if (nd->ud.dir != r.dir)
					unit_setdir(nd, r.dir);
			}
			r.walk_at = std::max(r.walk_at, now + 1000);
			act(*nd, &r, r.life.bye);
			continue;
		}
		if (!r.life.any() || std::none_of(players.begin(), players.end(), [&](const map_session_data* sd) { return sees(*sd, *nd); }))
			continue;
		if (r.life.range != 0) {
			bool greeted = false;
			for (const map_session_data* sd : players)
				if (sees(*sd, *nd, r.life.range)) {
					const auto it = r.greeted.find(sd->status.char_id);
					greeted = greeted || it == r.greeted.end() || now - it->second > GREET_AGAIN;
					r.greeted[sd->status.char_id] = now;   // enquanto fica por perto, o prazo recomeça
				}
			if (greeted) {
				act(*nd, &r, r.life.near);
				r.moment = std::max(r.moment, now + 5000);
				continue;
			}
		}
		if (!r.life.moments.empty()) {
			if (r.moment == 0)
				r.moment = now + 2000 + rnd() % 3000;
			else if (now >= r.moment && now >= r.pose_until) {
				const size_t n = r.life.moments.size(), i = r.life.shuffle ? rnd() % n : r.next % n;
				r.next = i + 1;
				r.moment = now + r.life.every * 1000;
				act(*nd, &r, r.life.moments[i]);
				continue;
			}
		}
		if (r.life.walk != '-' && nd->ud.walktimer == INVALID_TIMER)
			walk(*nd, r, now);
	}
}

void npcvida_click(int32 gid, map_session_data* sd) {
	npc_data* nd = map_id2nd(gid);
	s_run* r = nd != nullptr ? run_of(*nd) : nullptr;
	if (r == nullptr)
		return;
	halt(*nd, *r);
	r->busy = true;
	r->busy_until = gettick() + CLICKED;
	if (r->life.turn && sd != nullptr)
		face(*nd, *r, *sd);
	act(*nd, r, r->life.click);
	r->busy_until = std::max(r->busy_until, r->pose_until);
}
void npcvida_gesture(int32 gid, const s_gesture& g) {
	if (npc_data* nd = map_id2nd(gid); nd != nullptr && nd->m >= 0)
		act(*nd, run_of(*nd), g);
}
std::string npcvida_bases(int16 m) {
	std::string s;
	for (const auto& [id, r] : g_run)
		if (r.life.base != 0)
			if (const npc_data* nd = npc_name2id(r.ex.c_str()); nd != nullptr && nd->m == m)
				s += (s.empty() ? "[" : ",[") + std::to_string(nd->id) + "," + std::to_string(r.life.base) + "]";
	return "ok|{\"v\":[" + s + "]}";
}
std::string npcvida_debug(int32 id) {
	const auto it = g_run.find(id);
	const npc_data* nd = it != g_run.end() ? npc_name2id(it->second.ex.c_str()) : nullptr;
	return nd == nullptr ? "" : std::string(it->second.busy ? "1" : "0") + "." + (nd->ud.walktimer != INVALID_TIMER ? "1" : "0") + "." + std::to_string(nd->x) + "." + std::to_string(nd->y) + "." + std::to_string(it->second.done);
}

}  // namespace midgard
