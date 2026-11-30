// Auto Caca -- bot nativo do servidor (substitui o mod huntcraft).
// Projeto: ro-source/BOT-PROJECT.md. Aplicado por scripts/apply-autocaca.py.
//
// F1 (navegacao): andar para qualquer ponto do mapa por uma rota global (A*) quebrada em
// trechos que o servidor aceita, e explorar o mapa sozinho (areas nao vistas e areas de
// spawn), sem ficar parado.
// Explorar vai primeiro ate os monstros VIVOS que o servidor sabe onde estao (os da lista,
// nunca MVP), o mais perto pelo caminho real; area nao vista/spawn so quando nao ha nenhum. Comandos de teste:
//   @bot ping | ir <x> <y> | explorar | parar | rota | status | mapa
// Ainda nao ataca (F2).
#include "autocaca.hpp"

#include <algorithm>
#include <cstdarg>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
#include <unordered_map>
#include <vector>

#include <common/nullpo.hpp>
#include <common/strlib.hpp>
#include <common/timer.hpp>

#include "../clif.hpp"
#include "../map.hpp"
#include "../mob.hpp"
#include "../pc.hpp"
#include "../unit.hpp"
#include "autocaca_nav.hpp"

namespace autocaca {
namespace {

constexpr int32 TICK_MS = 200;
constexpr t_tick STUCK_MS = 2500;      // sem mudar de celula com rota ativa = travado
constexpr int32 MAX_STUCK_PER_GOAL = 3; // depois disso o destino e abandonado
constexpr int32 BUCKET = 16;            // explorar: o mapa em quadrados de 16x16
constexpr int32 SEEN_RADIUS = 12;       // o que conta como "visto" em volta do personagem
constexpr t_tick BAD_BUCKET_MS = 120000;
constexpr uint32 MARK_NPC_ID = 0x0AC0CA;
constexpr int32 MAX_MARKS = 30;
// O minimapa desenha a marca como uma cruz de 8 px que pisca: verde some no campo.
constexpr uint32 MARK_WAYPOINT = 0xFFFF00;  // amarelo
constexpr uint32 MARK_GOAL = 0xFF00FF;      // magenta
constexpr t_tick MARK_REFRESH_MS = 3000;    // reenvia (o minimapa limpa as marcas ao recarregar)
constexpr int32 MOB_CANDIDATES = 6;       // quantos monstros mais perto (linha reta) ganham um A*
constexpr int32 MOB_REACHED = 3;          // chegou: a esta distancia do monstro
constexpr int32 MOB_WARP_GAP = 6;         // monstro colado em warp e ignorado
constexpr t_tick MOB_RECHECK_MS = 1000;   // o monstro anda: confere a posicao dele
constexpr t_tick MOB_VISITED_MS = 30000;  // F1: depois de chegar, vai para outro (a F2 vai atacar)
constexpr t_tick MOB_BAD_MS = 60000;      // sem caminho/travou: esquece esse monstro por 1 min

enum class Mode { None, Goto, Explore };

struct Bot {
	Mode mode = Mode::None;
	int16 m = -1;
	Cell goal{ 0, 0 };
	std::vector<Cell> wps;
	size_t wi = 0;
	int32 route_cells = 0;
	Cell issued{ -1, -1 };
	Cell last_pos{ -1, -1 };
	t_tick last_move = 0;
	int32 walk_fail = 0;
	int32 stuck_goal = 0;
	// estatisticas
	int32 replans = 0, stucks = 0, goals_done = 0, goals_dropped = 0, steps = 0;
	int64 plan_us_last = 0, plan_us_total = 0;
	int32 plans = 0;
	// explorar
	int32 nbx = 0, nby = 0;
	std::vector<t_tick> seen, bad_until;
	std::vector<uint8_t> spawn_bucket;
	int32 cur_bucket = -1;
	// monstros
	std::vector<int32> want;                     // mob_id da lista; vazia = todos (menos MVP)
	int32 goal_mob = 0;                          // GID do monstro que e o destino (0 = lugar)
	t_tick mob_check = 0;
	std::unordered_map<int32, t_tick> skip_mob;  // GID -> ignorar ate
	int32 alive = 0;                             // monstros validos no mapa na ultima busca
	int32 mobs_reached = 0;
	// minimapa
	bool show = false;
	int32 marks = 0;
	t_tick marks_at = 0;
};

std::unordered_map<int32, Bot> g_bots;  // char_id -> estado
std::unordered_map<int32, bool> g_show; // char_id -> rota no minimapa (@bot rota)
int32 g_timer = INVALID_TIMER;

void say(map_session_data* sd, const char* fmt, ...) {
	char out[CHAT_SIZE_MAX];
	va_list ap;
	va_start(ap, fmt);
	vsnprintf(out, sizeof(out), fmt, ap);
	va_end(ap);
	clif_displaymessage(sd->fd, out);
}

int32 cheb(int32 ax, int32 ay, int32 bx, int32 by) {
	return std::max(std::abs(ax - bx), std::abs(ay - by));
}

const char* mode_name(Mode m) {
	return m == Mode::Goto ? "indo" : m == Mode::Explore ? "explorando" : "parado";
}

void clear_marks(map_session_data* sd, Bot& b) {
	for (int32 i = 1; i <= b.marks; ++i)
		clif_viewpoint(*sd, MARK_NPC_ID, 2, 0, 0, i, 0);
	b.marks = 0;
}

void show_marks(map_session_data* sd, Bot& b) {
	clear_marks(sd, b);
	if (!b.show || b.wps.empty())
		return;
	const size_t n = b.wps.size();
	// No maximo MAX_MARKS pontos, espalhados pela rota; o ultimo (destino) em vermelho.
	const size_t step = std::max<size_t>(1, (n + MAX_MARKS - 1) / MAX_MARKS);
	int32 id = 0;
	for (size_t i = b.wi; i < n; i += step) {
		const bool last = (i + step >= n);
		const Cell c = last ? b.wps[n - 1] : b.wps[i];
		clif_viewpoint(*sd, MARK_NPC_ID, 1, c.x, c.y, ++id, last ? MARK_GOAL : MARK_WAYPOINT);
		if (last)
			break;
	}
	b.marks = id;
	b.marks_at = gettick();
}

void reset_route(Bot& b) {
	b.wps.clear();
	b.wi = 0;
	b.route_cells = 0;
	b.issued = { -1, -1 };
	b.walk_fail = 0;
}

/// Rota da posicao atual ate b.goal. Falso se nao ha caminho.
bool plan(map_session_data* sd, Bot& b, const NavGrid& g) {
	reset_route(b);
	PathResult r = nav_find_path(g, { sd->x, sd->y }, b.goal);
	b.plan_us_last = r.micros;
	b.plan_us_total += r.micros;
	++b.plans;
	if (!r.ok)
		return false;
	b.route_cells = static_cast<int32>(r.cells.size()) - 1;
	b.wps = nav_waypoints(g, r.cells);
	b.last_move = gettick();
	show_marks(sd, b);
	return !b.wps.empty();
}

// ---------------------------------------------------------------- explorar

void explore_init(Bot& b, const NavGrid& g) {
	b.nbx = (g.xs + BUCKET - 1) / BUCKET;
	b.nby = (g.ys + BUCKET - 1) / BUCKET;
	const size_t n = static_cast<size_t>(b.nbx) * b.nby;
	b.seen.assign(n, 0);
	b.bad_until.assign(n, 0);
	b.spawn_bucket.assign(n, 0);
	b.cur_bucket = -1;
	// Areas de spawn do mapa: onde os monstros aparecem vale mais a pena passar.
	struct map_data* md = map_getmapdata(g.m);
	if (md == nullptr)
		return;
	for (int32 i = 0; i < MAX_MOB_LIST_PER_MAP; ++i) {
		const spawn_data* s = md->moblist[i];
		if (s == nullptr || (s->x == 0 && s->y == 0))
			continue;  // spawn no mapa inteiro: nao marca um lugar
		const int32 x0 = std::max(0, s->x - s->xs), x1 = std::min(g.xs - 1, s->x + s->xs);
		const int32 y0 = std::max(0, s->y - s->ys), y1 = std::min(g.ys - 1, s->y + s->ys);
		for (int32 by = y0 / BUCKET; by <= y1 / BUCKET; ++by)
			for (int32 bx = x0 / BUCKET; bx <= x1 / BUCKET; ++bx)
				b.spawn_bucket[bx + by * b.nbx] = 1;
	}
}

void mark_seen(Bot& b, int32 x, int32 y, t_tick now) {
	if (b.nbx == 0)
		return;
	const int32 bx0 = std::max(0, (x - SEEN_RADIUS) / BUCKET), bx1 = std::min(b.nbx - 1, (x + SEEN_RADIUS) / BUCKET);
	const int32 by0 = std::max(0, (y - SEEN_RADIUS) / BUCKET), by1 = std::min(b.nby - 1, (y + SEEN_RADIUS) / BUCKET);
	for (int32 by = by0; by <= by1; ++by)
		for (int32 bx = bx0; bx <= bx1; ++bx)
			b.seen[bx + by * b.nbx] = now;
}

bool near_warp(const NavGrid& g, int32 x, int32 y, int32 r) {
	for (int32 yy = std::max(0, y - r); yy <= std::min(g.ys - 1, y + r); ++yy)
		for (int32 xx = std::max(0, x - r); xx <= std::min(g.xs - 1, x + r); ++xx)
			if (g.npc[g.idx(xx, yy)])
				return true;
	return false;
}

bool mob_valid(const mob_data* md, int16 m) {
	return md != nullptr && md->m == m && md->status.hp > 0 && md->spawn_timer == INVALID_TIMER
		&& md->master_id == 0 && !md->special_state.ai && md->get_bosstype() != BOSSTYPE_MVP;
}

bool wanted(const Bot& b, int32 mob_id) {
	return b.want.empty() || std::find(b.want.begin(), b.want.end(), mob_id) != b.want.end();
}

/// Monstro vivo da lista mais perto pelo caminho real. Falso se nao ha nenhum alcancavel.
bool mob_goal(map_session_data* sd, Bot& b, const NavGrid& g, int32 region, t_tick now) {
	struct Cand { int32 d; int32 gid; Cell c; };
	std::vector<Cand> cands;
	b.alive = 0;
	s_mapiterator* it = mapit_geteachmob();
	for (block_list* bl = mapit_first(it); mapit_exists(it); bl = mapit_next(it)) {
		mob_data* md = reinterpret_cast<mob_data*>(bl);
		if (!mob_valid(md, sd->m) || !wanted(b, md->mob_id))
			continue;
		++b.alive;
		auto sk = b.skip_mob.find(md->id);
		if (sk != b.skip_mob.end() && sk->second > now)
			continue;
		Cell c;
		if (!nav_nearest_walkable(g, md->x, md->y, region, 2, c))
			continue;  // em outra parte do mapa, sem caminho a pe
		if (near_warp(g, md->x, md->y, MOB_WARP_GAP))
			continue;
		cands.push_back({ cheb(sd->x, sd->y, c.x, c.y), md->id, c });
	}
	mapit_free(it);
	if (cands.empty())
		return false;
	std::sort(cands.begin(), cands.end(), [](const Cand& a, const Cand& c) { return a.d < c.d; });
	if (cands.size() > static_cast<size_t>(MOB_CANDIDATES))
		cands.resize(MOB_CANDIDATES);

	int32 best = -1, best_cost = 0;
	std::vector<Cell> best_cells;
	for (size_t i = 0; i < cands.size(); ++i) {
		PathResult r = nav_find_path(g, { sd->x, sd->y }, cands[i].c);
		b.plan_us_last = r.micros;
		b.plan_us_total += r.micros;
		++b.plans;
		if (!r.ok) {
			b.skip_mob[cands[i].gid] = now + MOB_BAD_MS;
			continue;
		}
		if (best < 0 || r.cost < best_cost) {
			best = static_cast<int32>(i);
			best_cost = r.cost;
			best_cells = std::move(r.cells);
		}
	}
	if (best < 0)
		return false;
	reset_route(b);
	b.goal = cands[best].c;
	b.goal_mob = cands[best].gid;
	b.mob_check = now;
	b.cur_bucket = -1;
	b.stuck_goal = 0;
	b.route_cells = static_cast<int32>(best_cells.size()) - 1;
	b.wps = nav_waypoints(g, best_cells);
	b.last_move = now;
	show_marks(sd, b);
	return !b.wps.empty();
}

/// Escolhe o proximo destino: monstro vivo da lista; senao, o quadrado a visitar.
bool explore_next(map_session_data* sd, Bot& b, const NavGrid& g, t_tick now) {
	const int32 region = g.region_at(sd->x, sd->y);
	Cell here_ok{ sd->x, sd->y };
	int32 reg = region;
	if (reg < 0 && nav_nearest_walkable(g, sd->x, sd->y, -1, 3, here_ok))
		reg = g.region_at(here_ok.x, here_ok.y);
	if (reg < 0)
		return false;

	b.goal_mob = 0;
	if (mob_goal(sd, b, g, reg, now))
		return true;

	for (int32 attempt = 0; attempt < 6; ++attempt) {
		int32 best = -1;
		double best_score = -1e18;
		Cell best_cell{ 0, 0 };
		for (int32 by = 0; by < b.nby; ++by)
			for (int32 bx = 0; bx < b.nbx; ++bx) {
				const int32 bi = bx + by * b.nbx;
				if (b.bad_until[bi] > now || bi == b.cur_bucket)
					continue;
				Cell c;
				if (!nav_nearest_walkable(g, bx * BUCKET + BUCKET / 2, by * BUCKET + BUCKET / 2, reg, BUCKET / 2, c))
					continue;
				const int32 dist = cheb(sd->x, sd->y, c.x, c.y);
				if (dist < 10)
					continue;
				const double age = b.seen[bi] == 0 ? 300.0 : std::min(300.0, DIFF_TICK(now, b.seen[bi]) / 1000.0);
				const double score = age + (b.spawn_bucket[bi] ? 90.0 : 0.0) - dist * 0.6;
				if (score > best_score) {
					best_score = score;
					best = bi;
					best_cell = c;
				}
			}
		if (best < 0)
			return false;
		b.goal = best_cell;
		b.cur_bucket = best;
		b.stuck_goal = 0;
		if (plan(sd, b, g))
			return true;
		b.bad_until[best] = now + BAD_BUCKET_MS;
	}
	return false;
}

// ---------------------------------------------------------------- seguidor

void stop(map_session_data* sd, Bot& b, const char* why) {
	if (sd != nullptr) {
		clear_marks(sd, b);
		unit_stop_walking(sd, USW_FIXPOS);
		if (why != nullptr)
			say(sd, "[Auto Caca] parado: %s", why);
	}
	b.mode = Mode::None;
	reset_route(b);
}

void drop_goal(map_session_data* sd, Bot& b, const NavGrid& g, t_tick now, const char* why) {
	++b.goals_dropped;
	if (b.mode == Mode::Goto) {
		stop(sd, b, why);
		return;
	}
	if (b.goal_mob != 0)
		b.skip_mob[b.goal_mob] = now + MOB_BAD_MS;
	else if (b.cur_bucket >= 0)
		b.bad_until[b.cur_bucket] = now + BAD_BUCKET_MS;
	b.goal_mob = 0;
	reset_route(b);
	(void)g;
}

void step(map_session_data* sd, Bot& b, t_tick now) {
	if (pc_isdead(sd)) {
		stop(sd, b, "personagem caido");
		return;
	}
	const NavGrid* g = nav_grid(sd->m);
	if (g == nullptr) {
		stop(sd, b, "mapa sem grade");
		return;
	}
	if (sd->m != b.m) {
		// Mudou de mapa (teleporte, asa, warp).
		if (b.mode == Mode::Goto) {
			stop(sd, b, "o mapa mudou");
			return;
		}
		clear_marks(sd, b);
		b.m = sd->m;
		reset_route(b);
		explore_init(b, *g);
	}

	if (sd->x != b.last_pos.x || sd->y != b.last_pos.y) {
		if (b.last_pos.x >= 0)
			++b.steps;
		b.last_pos = { sd->x, sd->y };
		b.last_move = now;
	}
	if (b.mode == Mode::Explore)
		mark_seen(b, sd->x, sd->y, now);

	if (pc_issit(sd)) {
		pc_setstand(sd, true);
		clif_standing(*sd);
	}

	// Sem rota: planeja (ir) ou escolhe o proximo lugar (explorar).
	if (b.wps.empty()) {
		if (b.mode == Mode::Goto) {
			if (cheb(sd->x, sd->y, b.goal.x, b.goal.y) <= 1) {
				++b.goals_done;
				stop(sd, b, nullptr);
				say(sd, "[Auto Caca] cheguei em (%d,%d). %d passos, %d replanejamentos.", b.goal.x, b.goal.y, b.steps, b.replans);
				return;
			}
			if (!plan(sd, b, *g)) {
				stop(sd, b, "sem caminho ate o destino");
				return;
			}
		} else if (!explore_next(sd, b, *g, now)) {
			stop(sd, b, "nada mais para explorar a partir daqui");
			return;
		}
	}

	// Destino e um monstro: chegou perto? morreu? andou?
	if (b.mode == Mode::Explore && b.goal_mob != 0) {
		mob_data* md = map_id2md(b.goal_mob);
		if (!mob_valid(md, sd->m)) {
			b.goal_mob = 0;
			reset_route(b);
			return;  // o proximo tick escolhe outro
		}
		if (cheb(sd->x, sd->y, md->x, md->y) <= MOB_REACHED) {
			++b.mobs_reached;
			++b.goals_done;
			b.skip_mob[b.goal_mob] = now + MOB_VISITED_MS;  // F1: so chega; a F2 vai atacar aqui
			b.goal_mob = 0;
			unit_stop_walking(sd, USW_FIXPOS);
			reset_route(b);
			return;
		}
		if (DIFF_TICK(now, b.mob_check) >= MOB_RECHECK_MS) {
			b.mob_check = now;
			if (cheb(md->x, md->y, b.goal.x, b.goal.y) > 4) {
				Cell c;
				if (nav_nearest_walkable(*g, md->x, md->y, g->region_at(sd->x, sd->y), 2, c)) {
					const int32 gid = b.goal_mob;
					b.goal = c;
					if (!plan(sd, b, *g)) {
						b.goal_mob = gid;
						drop_goal(sd, b, *g, now, nullptr);
						return;
					}
					b.goal_mob = gid;
				}
			}
		}
	}

	// Chegou no ponto atual (ou perto o bastante): passa para o proximo.
	while (b.wi < b.wps.size()) {
		const Cell t = b.wps[b.wi];
		const int32 d = cheb(sd->x, sd->y, t.x, t.y);
		const bool last = (b.wi + 1 == b.wps.size());
		if (d == 0 || (!last && d <= 2))
			++b.wi;
		else
			break;
	}
	if (b.wi >= b.wps.size()) {
		// Fim da rota.
		if (b.mode == Mode::Explore) {
			++b.goals_done;
			b.stuck_goal = 0;
		}
		reset_route(b);
		return;
	}

	// Travado: com rota ativa e sem trocar de celula ha STUCK_MS.
	if (DIFF_TICK(now, b.last_move) > STUCK_MS) {
		++b.stucks;
		if (++b.stuck_goal >= MAX_STUCK_PER_GOAL) {
			drop_goal(sd, b, *g, now, "travado varias vezes no caminho");
			return;
		}
		++b.replans;
		if (!plan(sd, b, *g)) {
			drop_goal(sd, b, *g, now, "sem caminho ate o destino");
			return;
		}
	}

	if (b.show && DIFF_TICK(now, b.marks_at) >= MARK_REFRESH_MS)
		show_marks(sd, b);

	const Cell t = b.wps[b.wi];
	unit_data* ud = unit_bl2ud(sd);
	const bool walking = ud != nullptr && ud->walktimer != INVALID_TIMER;
	if (walking && b.issued.x == t.x && b.issued.y == t.y)
		return;  // ja indo para la

	if (unit_walktoxy(sd, t.x, t.y, 4)) {
		b.issued = t;
		b.walk_fail = 0;
		return;
	}
	// O servidor recusou o trecho (status que prende, celula ocupada, mudanca no mapa).
	if (++b.walk_fail >= 3) {
		b.walk_fail = 0;
		++b.replans;
		if (!plan(sd, b, *g))
			drop_goal(sd, b, *g, now, "o servidor recusou o caminho");
	}
}

TIMER_FUNC(autocaca_timer) {
	for (auto it = g_bots.begin(); it != g_bots.end();) {
		map_session_data* sd = map_charid2sd(it->first);
		if (sd == nullptr || it->second.mode == Mode::None) {
			it = g_bots.erase(it);
			continue;
		}
		step(sd, it->second, tick);
		++it;
	}
	return 0;
}

void ensure_timer() {
	if (g_timer != INVALID_TIMER)
		return;
	add_timer_func_list(autocaca_timer, "autocaca_timer");
	g_timer = add_timer_interval(gettick() + TICK_MS, autocaca_timer, 0, 0, TICK_MS);
}

Bot& start(map_session_data* sd, Mode mode) {
	ensure_timer();
	Bot& b = g_bots[sd->status.char_id];
	clear_marks(sd, b);
	b = Bot{};
	b.show = g_show[sd->status.char_id];
	b.mode = mode;
	b.m = sd->m;
	b.last_pos = { sd->x, sd->y };
	b.last_move = gettick();
	return b;
}

// ---------------------------------------------------------------- comandos

void cmd_ping(map_session_data* sd) {
	const NavGrid* g = nav_grid(sd->m);
	struct map_data* md = map_getmapdata(sd->m);
	say(sd, "[Auto Caca] pong v%s | tick %lld | %s (%d,%d) | mapa %dx%d, %d celulas andaveis, %d regioes",
		AUTOCACA_VERSION, static_cast<long long>(gettick()), md ? md->name : "?", sd->x, sd->y,
		g ? g->xs : 0, g ? g->ys : 0, g ? g->walkable : 0, g ? g->regions : 0);
}

void cmd_mapa(map_session_data* sd) {
	const NavGrid* g = nav_grid(sd->m);
	struct map_data* md = map_getmapdata(sd->m);
	if (g == nullptr || md == nullptr) {
		say(sd, "[Auto Caca] mapa sem grade");
		return;
	}
	int32 npc = 0, spawns = 0;
	for (uint8_t v : g->npc)
		npc += v;
	for (int32 i = 0; i < MAX_MOB_LIST_PER_MAP; ++i)
		if (md->moblist[i] != nullptr)
			++spawns;
	say(sd, "[Auto Caca] %s %dx%d: %d andaveis, %d regioes, %d celulas de warp/toque, %d linhas de spawn. Voce esta na regiao %d.",
		md->name, g->xs, g->ys, g->walkable, g->regions, npc, spawns, g->region_at(sd->x, sd->y));
}

void cmd_ir(map_session_data* sd, int32 x, int32 y) {
	const NavGrid* g = nav_grid(sd->m);
	if (g == nullptr) {
		say(sd, "[Auto Caca] mapa sem grade");
		return;
	}
	if (!g->inside(x, y)) {
		say(sd, "[Auto Caca] (%d,%d) fica fora do mapa (%dx%d)", x, y, g->xs, g->ys);
		return;
	}
	Cell here{ sd->x, sd->y };
	int32 reg = g->region_at(here.x, here.y);
	if (reg < 0 && nav_nearest_walkable(*g, here.x, here.y, -1, 3, here))
		reg = g->region_at(here.x, here.y);
	Cell to;
	if (!nav_nearest_walkable(*g, x, y, reg, 6, to)) {
		if (nav_nearest_walkable(*g, x, y, -1, 6, to))
			say(sd, "[Auto Caca] (%d,%d) fica numa parte do mapa sem caminho a pe daqui (regiao %d, voce esta na %d)",
				x, y, g->region_at(to.x, to.y), reg);
		else
			say(sd, "[Auto Caca] nao ha celula andavel perto de (%d,%d)", x, y);
		return;
	}
	Bot& b = start(sd, Mode::Goto);
	b.goal = to;
	if (!plan(sd, b, *g)) {
		stop(sd, b, "sem caminho ate o destino");
		return;
	}
	say(sd, "[Auto Caca] indo para (%d,%d): rota de %d celulas em %d trechos, calculada em %.1f ms",
		to.x, to.y, b.route_cells, static_cast<int32>(b.wps.size()), b.plan_us_last / 1000.0);
}

void cmd_explorar(map_session_data* sd, const char* list) {
	const NavGrid* g = nav_grid(sd->m);
	if (g == nullptr) {
		say(sd, "[Auto Caca] mapa sem grade");
		return;
	}
	Bot& b = start(sd, Mode::Explore);
	explore_init(b, *g);
	if (list != nullptr && *list) {
		char buf[256];
		safestrncpy(buf, list, sizeof(buf));
		for (char* tok = strtok(buf, ", "); tok != nullptr; tok = strtok(nullptr, ", ")) {
			const int32 id = atoi(tok);
			if (id > 0)
				b.want.push_back(id);
		}
	}
	int32 spawn = 0;
	for (uint8_t v : b.spawn_bucket)
		spawn += v;
	say(sd, "[Auto Caca] explorando: vai ate os monstros vivos %s (sem MVP); sem nenhum, %d quadrados (%d com spawn). @bot parar para parar.",
		b.want.empty() ? "do mapa" : "da lista", b.nbx * b.nby, spawn);
}

void cmd_status(map_session_data* sd) {
	auto it = g_bots.find(sd->status.char_id);
	if (it == g_bots.end() || it->second.mode == Mode::None) {
		say(sd, "[Auto Caca] parado.");
		return;
	}
	const Bot& b = it->second;
	say(sd, "[Auto Caca] %s | destino (%d,%d) | trecho %d/%d (rota %d celulas) | passos %d",
		mode_name(b.mode), b.goal.x, b.goal.y, static_cast<int32>(b.wi), static_cast<int32>(b.wps.size()), b.route_cells, b.steps);
	if (b.goal_mob != 0) {
		mob_data* md = map_id2md(b.goal_mob);
		say(sd, "[Auto Caca] alvo: %s (%d,%d) | monstros alcancados %d | validos no mapa %d",
			md ? md->name : "?", md ? md->x : 0, md ? md->y : 0, b.mobs_reached, b.alive);
	} else {
		say(sd, "[Auto Caca] destino e um lugar (sem monstro valido alcancavel) | monstros alcancados %d | validos no mapa %d",
			b.mobs_reached, b.alive);
	}
	say(sd, "[Auto Caca] destinos ok %d, abandonados %d | travadas %d, replanejamentos %d | %d rotas, ultima %.1f ms, media %.1f ms",
		b.goals_done, b.goals_dropped, b.stucks, b.replans, b.plans, b.plan_us_last / 1000.0,
		b.plans ? b.plan_us_total / 1000.0 / b.plans : 0.0);
}

} // namespace
} // namespace autocaca

int32 autocaca_atcommand(const int32 fd, map_session_data* sd, const char* message) {
	using namespace autocaca;
	nullpo_retr(-1, sd);

	char sub[32] = "";
	int32 x = -1, y = -1;
	if (message != nullptr)
		sscanf(message, "%31s %d %d", sub, &x, &y);

	if (sub[0] == '\0' || strcmp(sub, "ping") == 0) {
		cmd_ping(sd);
	} else if (strcmp(sub, "mapa") == 0) {
		cmd_mapa(sd);
	} else if (strcmp(sub, "ir") == 0) {
		if (x < 0 || y < 0) {
			say(sd, "[Auto Caca] uso: @bot ir <x> <y>");
			return -1;
		}
		cmd_ir(sd, x, y);
	} else if (strcmp(sub, "explorar") == 0) {
		const char* rest = message ? strstr(message, "explorar") : nullptr;
		cmd_explorar(sd, rest ? rest + 8 : nullptr);
	} else if (strcmp(sub, "parar") == 0) {
		auto it = g_bots.find(sd->status.char_id);
		if (it != g_bots.end())
			stop(sd, it->second, "pedido seu");
		else
			say(sd, "[Auto Caca] ja estava parado.");
	} else if (strcmp(sub, "rota") == 0) {
		const bool on = !g_show[sd->status.char_id];
		g_show[sd->status.char_id] = on;
		auto it = g_bots.find(sd->status.char_id);
		if (it != g_bots.end()) {
			it->second.show = on;
			if (on)
				show_marks(sd, it->second);
			else
				clear_marks(sd, it->second);
		}
		if (on) {
			// Marca de teste de 15 s em cima de voce: se ela nao aparecer, o minimapa nao recebe marcas.
			clif_viewpoint(*sd, MARK_NPC_ID, 0, sd->x, sd->y, MAX_MARKS + 1, MARK_GOAL);
			say(sd, "[Auto Caca] rota no minimapa: ligada. Trechos em amarelo, destino em magenta (piscam). Marca de teste em voce por 15 s.");
		} else {
			say(sd, "[Auto Caca] rota no minimapa: desligada");
		}
	} else if (strcmp(sub, "status") == 0) {
		cmd_status(sd);
	} else if (strcmp(sub, "recarregar") == 0) {
		nav_clear();
		say(sd, "[Auto Caca] grades dos mapas descartadas; serao montadas de novo.");
	} else {
		say(sd, "[Auto Caca] uso: @bot ping | ir <x> <y> | explorar [id,id...] | parar | rota | status | mapa | recarregar");
		return -1;
	}
	(void)fd;
	return 0;
}
