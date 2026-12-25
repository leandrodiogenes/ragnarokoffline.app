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

constexpr int32 POSE_MAX = 30, WHILE_TALKING = 99, TEXT_BYTES = 120, MOMENTS = 12, POINTS = 30, SOUNDS = 40, SOUND_BYTES = 80;
constexpr int32 SEEN = 18;                 // células: longe disso ninguém vê, e ele nem anda nem fala
constexpr int32 STEP = 10;                 // células por trecho, sorteando na área
constexpr t_tick CLICKED = 1500, STUCK = 3000;

struct s_run {
	s_life life;
	std::string ex;
	bool busy = false, held = false, turned = false, moving = false, back_way = false, waiting = false;
	bool flow = false;                     // o trecho de agora emenda no próximo, sem parar
	int32 stay = 0;                        // ms que vai ficar no fim deste trecho
	uint32 guest = 0;                      // char_id de quem ele está olhando
	uint8 dir = 4;                         // para onde olhava antes de virar
	size_t next = 0, at = 0;
	int32 done = 0;                        // gestos feitos
	t_tick moment = 0, walk_at = 0, busy_until = 0, pose_until = 0, wait_until = 0;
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
	const bool all = ms == -1 || pose == -3;   // o jeito normal dele vale também para quem chegar perto depois
	each_player([&](map_session_data& sd) { if (all ? sd.m == nd.m : sees(sd, nd, AREA_SIZE + 4)) clif_displaymessage(sd.fd, line.c_str()); });
}
void halt(npc_data& nd, s_run& r) {
	if (nd.ud.walktimer != INVALID_TIMER)
		unit_stop_walking(&nd, USW_FIXPOS);
	r.moving = r.flow = false;
}
int32 roll(const s_span& s) { return (s.lo + (s.hi > s.lo ? static_cast<int32>(rnd() % (s.hi - s.lo + 1)) : 0)) * 1000; }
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
bool go(npc_data& nd, s_run& r, int32 x, int32 y, const s_span& pause) {
	if ((x == nd.x && y == nd.y) || !unit_walktoxy(&nd, static_cast<int16>(x), static_cast<int16>(y), 0))
		return false;
	r.moving = true;
	r.stay = roll(pause);
	r.flow = r.stay == 0;
	return true;
}
/// O próximo ponto da rota passa a ser o seguinte.
void next_point(s_run& r) {
	const size_t n = r.life.points.size();
	if (r.life.circle) {
		r.at = (r.at + 1) % n;
		return;
	}
	if ((r.back_way && r.at == 0) || (!r.back_way && r.at + 1 == n))
		r.back_way = !r.back_way;
	r.at = r.back_way ? r.at - 1 : r.at + 1;
}
/// Começa um trecho a partir de (x, y), que é onde ele está ou onde vai pisar em seguida. false = não achou para onde ir.
bool leg(npc_data& nd, s_run& r, int32 x, int32 y) {
	const s_life& l = r.life;
	if (l.walk == 'r') {
		if (x == l.points[r.at].first && y == l.points[r.at].second)
			next_point(r);
		const s_span& own = l.stops[r.at];
		return go(nd, r, l.points[r.at].first, l.points[r.at].second, own.lo < 0 ? l.pause : own);
	}
	const auto [x1, x2] = std::minmax(l.points[0].first, l.points[1].first);
	const auto [y1, y2] = std::minmax(l.points[0].second, l.points[1].second);
	for (int32 i = 0; i < 10; ++i) {
		const int32 tx = std::clamp(x + static_cast<int32>(rnd() % (2 * STEP + 1)) - STEP, x1, x2), ty = std::clamp(y + static_cast<int32>(rnd() % (2 * STEP + 1)) - STEP, y1, y2);
		if ((tx != x || ty != y) && map_getcell(nd.m, static_cast<int16>(tx), static_cast<int16>(ty), CELL_CHKPASS) && go(nd, r, tx, ty, l.pause))
			return true;
	}
	return false;
}
/// Parado: conta a chegada, espera a pausa e sai de novo.
void walk(npc_data& nd, s_run& r, t_tick now) {
	if (r.moving) {
		r.moving = r.flow = false;
		r.walk_at = now + r.stay;
	}
	if (now < r.walk_at || now < r.pose_until)
		return;
	if (!leg(nd, r, nd.x, nd.y))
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
namespace {
/// "3" ou "3-8", até 600 segundos.
bool span_parse(const std::string& s, s_span& o) {
	const std::vector<std::string> v = split(s, '-');
	if (v.empty() || v.size() > 2 || !digits(v[0], 3) || !digits(v.back(), 3))
		return false;
	o.lo = num(v[0]);
	o.hi = num(v.back());
	return o.lo <= o.hi && o.hi <= 600;
}
std::string span_text(const s_span& s) { return std::to_string(s.lo) + (s.hi > s.lo ? "-" + std::to_string(s.hi) : ""); }
}  // namespace
std::string life_parse(std::map<std::string, std::string>& f, s_life& o) {
	if (f.count("o") != 0 && (!digits(f["o"], 2) || (o.base = num(f["o"])) > POSE_MAX))
		return "Animação normal inválida.";
	o.turn = f["u"] == "1";
	o.mute = f["v"] == "1";
	if (!o.mute && !f["v"].empty()) {
		const std::vector<std::string> v = split(f["v"], ',');
		std::string name;
		for (const std::string& one : v) {
			if (v.size() > SOUNDS || !unpct(one, name) || name.empty() || name.size() > SOUND_BYTES || std::any_of(name.begin(), name.end(), [](unsigned char c) { return c < 32; }))
				return "Sons: confira os que você calou.";
			o.hush += (o.hush.empty() ? "" : ",") + pct(name);
		}
	}
	const auto talkless = [](int32 secs) { return secs == WHILE_TALKING ? 3 : secs; };   // fora de uma conversa não há "enquanto conversa"
	for (const auto& [key, to] : { std::pair<const char*, s_gesture*>{ "i", &o.click }, { "x", &o.bye } })
		if (!f[key].empty() && !gesture_parse(f[key], *to))
			return "Confira os gestos: o balão vai até 120 letras.";
	o.bye.secs = talkless(o.bye.secs);
	if (!f["j"].empty()) {
		const std::vector<std::string> v = split(f["j"], ','), h = split(v[0], '.');
		std::vector<std::string> list(v.begin() + 1, v.end());
		const bool old = h.size() > 4;     // distância e gesto juntos (antes da #1238)
		if (old)
			list = { f["j"].substr(h[0].size() + 1) };
		if (h.size() < 4 || !digits(h[0], 2) || (o.range = num(h[0])) < 1 || o.range > AREA_SIZE || (!old && (!digits(h[1], 2) || (o.stop = num(h[1])) > 60 || !digits(h[3], 4) || (o.again = num(h[3])) > 3600)))
			return "Alguém por perto: confira a distância (1 a 14 células) e o tempo parado (até 60 segundos).";
		o.look = !old && h[2] == "1";
		if (list.size() > MOMENTS)
			return "Alguém por perto: cabem até 12 falas ou gestos.";
		for (const std::string& one : list) {
			s_gesture g;
			if (!gesture_parse(one, g))
				return "Alguém por perto: o balão vai até 120 letras.";
			g.secs = talkless(g.secs);
			if (g.any())
				o.greets.push_back(g);
		}
		if (o.greets.empty() && o.stop == 0)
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
		if ((!area && h[0] != "r") || h.size() != (area ? 3u : 4u) || !digits(h[1], 4) || (o.speed = num(h[1])) < 50 || o.speed > 1000 || !span_parse(h[2], o.pause))
			return "Andar: confira a velocidade e a pausa (até 600 segundos).";
		o.circle = !area && h[3] == "c";
		for (size_t i = 1; i < v.size(); ++i) {
			const std::vector<std::string> p = split(v[i], '.');
			s_span own = { -1, -1 };
			if (p.size() < 2 || p.size() > (area ? 2u : 3u) || !digits(p[0], 4) || !digits(p[1], 4) || (p.size() == 3 && !span_parse(p[2], own)))
				return "Andar: ponto inválido.";
			o.points.emplace_back(num(p[0]), num(p[1]));
			o.stops.push_back(own);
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
	if (o.mute)
		s += ";v=1";
	else if (!o.hush.empty())
		s += ";v=" + o.hush;
	if (o.range != 0) {
		s += ";j=" + std::to_string(o.range) + "." + std::to_string(o.stop) + "." + (o.look ? "1" : "0") + "." + std::to_string(o.again);
		for (const s_gesture& g : o.greets)
			s += "," + gesture_text(g);
	}
	if (!o.moments.empty()) {
		s += ";r=" + std::to_string(o.every) + "." + (o.shuffle ? "1" : "0");
		for (const s_gesture& g : o.moments)
			s += "," + gesture_text(g);
	}
	if (o.walk != '-') {
		s += std::string(";y=") + o.walk + "." + std::to_string(o.speed) + "." + span_text(o.pause) + (o.walk == 'r' ? (o.circle ? ".c" : ".v") : "");
		for (size_t i = 0; i < o.points.size(); ++i)
			s += "," + std::to_string(o.points[i].first) + "." + std::to_string(o.points[i].second) + (o.stops[i].lo >= 0 ? "." + span_text(o.stops[i]) : "");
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
			return i == 0 ? "Andar: ele está longe demais do ponto 1, ou há algo no caminho. Ponha os dois mais perto." : "Andar: não dá para chegar ao ponto " + std::to_string(i + 1) + " num trecho só. Marque pontos mais perto um do outro.";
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
	if (life.mute || !life.hush.empty())
		tell(nd, -3, life.mute ? 1 : 2);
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
		if (r.waiting && !r.busy && now < r.wait_until) {   // olhando para quem chegou
			for (const map_session_data* sd : players)
				if (r.life.look && sd->status.char_id == r.guest && sees(*sd, *nd))
					face(*nd, r, *sd);
			continue;
		}
		if (r.busy || r.waiting) {         // acabou: volta a ser como era
			const bool talked = r.busy;
			r.busy = r.waiting = false;
			if (r.held) {
				r.held = false;
				tell(*nd, -1, 0);
			}
			if (r.turned) {
				r.turned = false;
				if (nd->ud.dir != r.dir)
					unit_setdir(nd, r.dir);
			}
			if (talked) {
				r.walk_at = std::max(r.walk_at, now + 1000);
				act(*nd, &r, r.life.bye);
			}
			continue;
		}
		if (!r.life.any() || std::none_of(players.begin(), players.end(), [&](const map_session_data* sd) { return sees(*sd, *nd); }))
			continue;
		if (r.life.range != 0) {
			const map_session_data* guest = nullptr;
			for (const map_session_data* sd : players)
				if (sees(*sd, *nd, r.life.range)) {
					const auto it = r.greeted.find(sd->status.char_id);
					if (it == r.greeted.end() || now - it->second > r.life.again * 1000)
						guest = sd;
					r.greeted[sd->status.char_id] = now;   // enquanto fica por perto, o prazo recomeça
				}
			if (guest != nullptr) {
				if (r.life.stop != 0) {
					halt(*nd, r);
					r.waiting = true;
					r.wait_until = now + r.life.stop * 1000;
					r.guest = guest->status.char_id;
					if (r.life.look)
						face(*nd, r, *guest);
				}
				if (!r.life.greets.empty())
					act(*nd, &r, r.life.greets[rnd() % r.life.greets.size()]);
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

void npcvida_flow() {
	for (auto& [id, r] : g_run) {
		if (!r.flow || !r.moving)
			continue;
		npc_data* nd = npc_name2id(r.ex.c_str());
		if (nd == nullptr || nd->m < 0)
			continue;
		if (nd->ud.walktimer == INVALID_TIMER) {   // chegou antes de emendar: sai já
			r.moving = r.flow = false;
			leg(*nd, r, nd->x, nd->y);
		} else if (nd->ud.walkpath.path_pos + 1 >= nd->ud.walkpath.path_len && nd->ud.state.change_walk_target == 0) {   // último passo: o trecho novo começa quando ele pisar
			const int32 x = nd->ud.to_x, y = nd->ud.to_y;
			if (!leg(*nd, r, x, y))
				r.flow = false;
		}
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
		if (r.life.base != 0 || r.life.mute || !r.life.hush.empty())
			if (const npc_data* nd = npc_name2id(r.ex.c_str()); nd != nullptr && nd->m == m)
				s += (s.empty() ? "[" : ",[") + std::to_string(nd->id) + "," + std::to_string(r.life.base) + "," + (r.life.mute ? "1" : r.life.hush.empty() ? "0" : "\"" + r.life.hush + "\"") + "]";
	return "ok|{\"v\":[" + s + "]}";
}
std::string npcvida_debug(int32 id) {
	const auto it = g_run.find(id);
	const npc_data* nd = it != g_run.end() ? npc_name2id(it->second.ex.c_str()) : nullptr;
	return nd == nullptr ? "" : std::string(it->second.busy ? "1" : "0") + "." + (nd->ud.walktimer != INVALID_TIMER ? "1" : "0") + "." + std::to_string(nd->x) + "." + std::to_string(nd->y) + "." + std::to_string(it->second.done);
}

}  // namespace midgard
