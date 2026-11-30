// Auto Caca -- navegacao (F1). Ver autocaca_nav.hpp.
#include "autocaca_nav.hpp"

#include <algorithm>
#include <chrono>
#include <cstdlib>
#include <deque>
#include <queue>
#include <unordered_map>

#include "../battle.hpp"
#include "../map.hpp"
#include "../path.hpp"

namespace autocaca {

namespace {

std::unordered_map<int16, NavGrid> g_grids;

// Trechos aceitos pelo unit_walktoxy (OFFICIAL_WALKPATH): com obstaculo na linha reta, ate 14.
constexpr int32 OBSTACLE_LEG = 14;
// Com warp por perto o caminho local do servidor pode desviar para dentro dele: pulos curtos.
constexpr int32 NEAR_WARP_LEG = 4;

void build(NavGrid& g, int16 m) {
	struct map_data* md = map_getmapdata(m);
	g.m = m;
	g.xs = md ? md->xs : 0;
	g.ys = md ? md->ys : 0;
	const size_t n = static_cast<size_t>(g.xs) * static_cast<size_t>(g.ys);
	g.pass.assign(n, 0);
	g.npc.assign(n, 0);
	g.region.assign(n, -1);
	g.regions = 0;
	g.walkable = 0;
	if (md == nullptr)
		return;

	for (int32 y = 0; y < g.ys; ++y)
		for (int32 x = 0; x < g.xs; ++x) {
			const int32 i = g.idx(x, y);
			if (map_getcellp(md, x, y, CELL_CHKPASS)) {
				g.pass[i] = 1;
				++g.walkable;
			}
			if (map_getcellp(md, x, y, CELL_CHKNPC))
				g.npc[i] = 1;
		}

	// Regioes por 4 vizinhos: a diagonal do rAthena exige as duas ortogonais livres,
	// entao a conectividade em 8 direcoes e a mesma da de 4.
	std::deque<int32> q;
	for (int32 s = 0; s < static_cast<int32>(n); ++s) {
		if (!g.pass[s] || g.npc[s] || g.region[s] != -1)
			continue;
		const int32 r = g.regions++;
		g.region[s] = r;
		q.push_back(s);
		while (!q.empty()) {
			const int32 c = q.front();
			q.pop_front();
			const int32 cx = c % g.xs, cy = c / g.xs;
			const int32 nx[4] = { cx + 1, cx - 1, cx, cx };
			const int32 ny[4] = { cy, cy, cy + 1, cy - 1 };
			for (int k = 0; k < 4; ++k) {
				if (!g.ok(nx[k], ny[k]))
					continue;
				const int32 ni = g.idx(nx[k], ny[k]);
				if (g.region[ni] != -1)
					continue;
				g.region[ni] = r;
				q.push_back(ni);
			}
		}
	}
}

int32 octile(int32 dx, int32 dy) {
	dx = std::abs(dx);
	dy = std::abs(dy);
	return 10 * std::max(dx, dy) + 4 * std::min(dx, dy);
}

bool warp_near(const NavGrid& g, Cell a, Cell b) {
	const int32 x0 = std::max(0, std::min<int32>(a.x, b.x) - 2), x1 = std::min(g.xs - 1, std::max<int32>(a.x, b.x) + 2);
	const int32 y0 = std::max(0, std::min<int32>(a.y, b.y) - 2), y1 = std::min(g.ys - 1, std::max<int32>(a.y, b.y) + 2);
	for (int32 y = y0; y <= y1; ++y)
		for (int32 x = x0; x <= x1; ++x)
			if (g.npc[g.idx(x, y)])
				return true;
	return false;
}

} // namespace

const NavGrid* nav_grid(int16 m) {
	if (m < 0)
		return nullptr;
	auto it = g_grids.find(m);
	if (it == g_grids.end()) {
		it = g_grids.emplace(m, NavGrid{}).first;
		build(it->second, m);
	}
	return it->second.xs > 0 ? &it->second : nullptr;
}

void nav_clear() {
	g_grids.clear();
}

bool nav_nearest_walkable(const NavGrid& g, int32 x, int32 y, int32 region, int32 radius, Cell& out) {
	for (int32 r = 0; r <= radius; ++r)
		for (int32 dy = -r; dy <= r; ++dy)
			for (int32 dx = -r; dx <= r; ++dx) {
				if (std::max(std::abs(dx), std::abs(dy)) != r)
					continue;
				const int32 cx = x + dx, cy = y + dy;
				if (!g.ok(cx, cy))
					continue;
				if (region >= 0 && g.region_at(cx, cy) != region)
					continue;
				out = { static_cast<int16>(cx), static_cast<int16>(cy) };
				return true;
			}
	return false;
}

PathResult nav_find_path(const NavGrid& g, Cell from, Cell to) {
	const auto t0 = std::chrono::steady_clock::now();
	PathResult res;
	if (!g.inside(from.x, from.y) || !g.ok(to.x, to.y))
		return res;

	// Buffers reaproveitados entre chamadas (o map-server tem uma thread so).
	static std::vector<int32> gcost, parent;
	static std::vector<uint32> stamp;
	static uint32 gen = 0;
	const size_t n = static_cast<size_t>(g.xs) * static_cast<size_t>(g.ys);
	if (gcost.size() < n) {
		gcost.resize(n);
		parent.resize(n);
		stamp.assign(n, 0);
		gen = 0;
	}
	if (++gen == 0) {
		std::fill(stamp.begin(), stamp.end(), 0);
		gen = 1;
	}
	// stamp == gen: aberto/visto nesta busca; stamp == gen com gcost < 0: fechado (sinal invertido).
	using Node = std::pair<int32, int32>;  // (f, idx)
	std::priority_queue<Node, std::vector<Node>, std::greater<Node>> open;

	const int32 s = g.idx(from.x, from.y), goal = g.idx(to.x, to.y);
	stamp[s] = gen;
	gcost[s] = 0;
	parent[s] = -1;
	open.push({ octile(to.x - from.x, to.y - from.y), s });

	static const int32 DX[8] = { 1, -1, 0, 0, 1, 1, -1, -1 };
	static const int32 DY[8] = { 0, 0, 1, -1, 1, -1, 1, -1 };

	bool found = false;
	while (!open.empty()) {
		const auto [f, c] = open.top();
		open.pop();
		if (gcost[c] < 0)
			continue;  // ja fechado
		const int32 gc = gcost[c];
		if (f - octile(to.x - c % g.xs, to.y - c / g.xs) > gc)
			continue;  // entrada velha da fila
		gcost[c] = -gc - 1;  // fecha
		++res.expanded;
		if (c == goal) {
			found = true;
			break;
		}
		const int32 cx = c % g.xs, cy = c / g.xs;
		for (int k = 0; k < 8; ++k) {
			const int32 nx = cx + DX[k], ny = cy + DY[k];
			if (!g.ok(nx, ny))
				continue;
			if (k >= 4 && (!g.ok(cx + DX[k], cy) || !g.ok(cx, cy + DY[k])))
				continue;  // regra de quina do rAthena
			const int32 ni = g.idx(nx, ny);
			const int32 ng = gc + (k >= 4 ? 14 : 10);
			if (stamp[ni] == gen && (gcost[ni] < 0 || gcost[ni] <= ng))
				continue;
			stamp[ni] = gen;
			gcost[ni] = ng;
			parent[ni] = c;
			open.push({ ng + octile(to.x - nx, to.y - ny), ni });
		}
	}

	if (found) {
		res.ok = true;
		res.cost = -gcost[goal] - 1;
		for (int32 c = goal; c != -1; c = parent[c])
			res.cells.push_back({ static_cast<int16>(c % g.xs), static_cast<int16>(c / g.xs) });
		std::reverse(res.cells.begin(), res.cells.end());
	}
	res.micros = std::chrono::duration_cast<std::chrono::microseconds>(std::chrono::steady_clock::now() - t0).count();
	return res;
}

std::vector<Cell> nav_waypoints(const NavGrid& g, const std::vector<Cell>& cells) {
	std::vector<Cell> wps;
	if (cells.size() < 2)
		return wps;
	const int32 last = static_cast<int32>(cells.size()) - 1;
	const int32 max_leg = std::max(OBSTACLE_LEG, battle_config.max_walk_path - 2);
	int32 i = 0;
	while (i < last) {
		int32 j = std::min(last, i + max_leg);
		// Acima de 14 passos, so se a linha reta estiver livre (regra do OFFICIAL_WALKPATH).
		while (j - i > OBSTACLE_LEG
			&& !path_search_long(nullptr, g.m, cells[i].x, cells[i].y, cells[j].x, cells[j].y, CELL_CHKNOPASS))
			--j;
		if (warp_near(g, cells[i], cells[j]))
			j = std::min(j, i + NEAR_WARP_LEG);
		wps.push_back(cells[j]);
		i = j;
	}
	return wps;
}

} // namespace autocaca
