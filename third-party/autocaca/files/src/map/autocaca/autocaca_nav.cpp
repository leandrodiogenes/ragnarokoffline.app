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
#include "../npc.hpp"
#include "../path.hpp"
#include "../unit.hpp"

namespace autocaca {

namespace {

std::unordered_map<int16, NavGrid> g_grids;

// Trechos aceitos pelo unit_walktoxy (OFFICIAL_WALKPATH): com obstaculo na linha reta, ate 14.
constexpr int32 OBSTACLE_LEG = 14;
// Trecho com obstaculo que o cliente ainda desenha sem engasgar.
constexpr int32 CLIENT_BENT_LEG = 8;

int32 cheb(int32 ax, int32 ay, int32 bx, int32 by) {
	return std::max(std::abs(ax - bx), std::abs(ay - by));
}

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

	// Portais para o proprio mapa (#130). So o NPC warp simples: o de script pode ter condicao.
	const uint16 here = md->index;
	for (int32 i = 0; i < md->npc_num; ++i) {
		const npc_data* nd = md->npc[i];
		if (nd == nullptr || nd->subtype != NPCTYPE_WARP || nd->u.warp.mapindex != here)
			continue;
		Portal p;
		p.in = { nd->x, nd->y };
		p.out = { nd->u.warp.x, nd->u.warp.y };
		// lado de fora da area de toque, o mais perto do centro
		const int32 rx = std::max<int32>(nd->u.warp.xs, 0), ry = std::max<int32>(nd->u.warp.ys, 0);
		int32 best = -1;
		for (int32 y = nd->y - ry - 2; y <= nd->y + ry + 2; ++y)
			for (int32 x = nd->x - rx - 2; x <= nd->x + rx + 2; ++x) {
				if (!g.ok(x, y))
					continue;
				const int32 d = cheb(x, y, nd->x, nd->y);
				if (best < 0 || d < best) {
					best = d;
					p.stand = { static_cast<int16>(x), static_cast<int16>(y) };
				}
			}
		if (best < 0)
			continue;
		p.from = g.region_at(p.stand.x, p.stand.y);
		for (int32 r = 0; r <= 3 && p.to < 0; ++r)
			for (int32 y = p.out.y - r; y <= p.out.y + r && p.to < 0; ++y)
				for (int32 x = p.out.x - r; x <= p.out.x + r && p.to < 0; ++x)
					if (g.ok(x, y))
						p.to = g.region_at(x, y);
		if (p.from >= 0 && p.to >= 0 && p.from != p.to)
			g.portals.push_back(p);
	}
}

int32 octile(int32 dx, int32 dy) {
	dx = std::abs(dx);
	dy = std::abs(dy);
	return 10 * std::max(dx, dy) + 4 * std::min(dx, dy);
}

} // namespace

const NavGrid* nav_grid(int16 m) {
	if (m < 0)
		return nullptr;
	auto it = g_grids.find(m);
	const struct map_data* md = map_getmapdata(m);
	// A instancia que fechou fica com o tamanho, mas sem as celulas (map_delinstancemap): ler as paredes dela derrubava o map-server (#1850).
	if (md != nullptr && md->cell == nullptr) {
		if (it != g_grids.end())
			g_grids.erase(it);
		return nullptr;
	}
	const int32 inst = md != nullptr ? md->instance_id : 0;
	if (it != g_grids.end() && it->second.inst != inst)   // #1570: o numero do mapa de uma instancia volta a ser usado por outra, com outras paredes
		g_grids.erase(it), it = g_grids.end();
	if (it == g_grids.end()) {
		it = g_grids.emplace(m, NavGrid{}).first;
		build(it->second, m);
		it->second.inst = inst;
	}
	return it->second.xs > 0 ? &it->second : nullptr;
}

std::vector<int32> nav_region_path(const NavGrid& g, int32 from, int32 to, const std::vector<uint8_t>* skip) {
	if (from < 0 || to < 0 || from == to || g.portals.empty())
		return {};
	std::unordered_map<int32, int32> via;  // regiao -> portal que chegou nela
	std::deque<int32> q{ from };
	via[from] = -1;
	while (!q.empty() && via.find(to) == via.end()) {
		const int32 r = q.front();
		q.pop_front();
		for (int32 i = 0; i < static_cast<int32>(g.portals.size()); ++i) {
			const Portal& p = g.portals[i];
			if (p.from != r || via.count(p.to) || (skip != nullptr && i < static_cast<int32>(skip->size()) && (*skip)[i]))
				continue;
			via[p.to] = i;
			q.push_back(p.to);
		}
	}
	if (via.find(to) == via.end())
		return {};
	std::vector<int32> path;
	for (int32 r = to; via[r] >= 0; r = g.portals[via[r]].from)
		path.push_back(via[r]);
	std::reverse(path.begin(), path.end());
	return path;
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

bool nav_server_leg(const NavGrid& g, Cell from, Cell to) {
	if (from.x == to.x && from.y == to.y)
		return false;
	walkpath_data wpd{};
	if (!path_search(&wpd, g.m, from.x, from.y, to.x, to.y, 0, CELL_CHKNOPASS))
		return false;
	if (wpd.path_len > battle_config.max_walk_path)
		return false;
	// Com obstaculo na linha reta: o servidor aceita ate 14, mas o pathfinding do CLIENTE (roBrowser:
	// janela 32x32, heap de 150 nos) falha em contornos longos -- o personagem para na tela enquanto o
	// servidor anda, e depois "pula" para frente. Trecho torto so curto; longo so em linha livre.
	const bool straight = path_search_long(nullptr, g.m, from.x, from.y, to.x, to.y, CELL_CHKNOPASS);
	if (!straight && wpd.path_len > CLIENT_BENT_LEG)
		return false;
	int32 x = from.x, y = from.y;
	for (int32 i = 0; i < wpd.path_len; ++i) {
		x += dirx[wpd.path[i]];
		y += diry[wpd.path[i]];
		if (g.inside(x, y) && g.npc[g.idx(x, y)])
			return false;  // o caminho do servidor passaria por um warp
	}
	return true;
}

int32 nav_best_leg(const NavGrid& g, Cell from, const std::vector<Cell>& cells, size_t first, size_t last) {
	if (cells.empty())
		return -1;
	last = std::min(last, cells.size() - 1);
	for (size_t j = last + 1; j-- > first;) {
		if (cheb(from.x, from.y, cells[j].x, cells[j].y) > battle_config.max_walk_path)
			continue;
		if (nav_server_leg(g, from, cells[j]))
			return static_cast<int32>(j);
	}
	return -1;
}

std::vector<int32> nav_legs(const NavGrid& g, const std::vector<Cell>& cells) {
	std::vector<int32> legs;
	if (cells.size() < 2)
		return legs;
	const size_t last = cells.size() - 1;
	const size_t reach = static_cast<size_t>(battle_config.max_walk_path) + 2;
	size_t i = 0;
	while (i < last) {
		int32 j = nav_best_leg(g, cells[i], cells, i + 1, i + reach);
		if (j < 0)
			j = static_cast<int32>(i + 1);  // nem um passo? o seguidor resolve na hora (replaneja)
		legs.push_back(j);
		i = static_cast<size_t>(j);
	}
	return legs;
}

} // namespace autocaca
