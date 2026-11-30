// Auto Caca -- navegacao (F1): grade do mapa, regioes, A* no mapa inteiro e trechos
// que o servidor aceita. Projeto: ro-source/BOT-PROJECT.md.
//
// Por que existe: o unit_walktoxy do rAthena recusa caminho maior que max_walk_path
// (24 aqui) e, com OFFICIAL_WALKPATH, recusa acima de 14 celulas se houver obstaculo
// na linha reta. O planejador acha a rota completa e a quebra em trechos que passam
// nessas duas regras.
#pragma once

#include <cstdint>
#include <vector>

#include <common/cbasetypes.hpp>

namespace autocaca {

struct Cell {
	int16 x, y;
};

/// Grade de um mapa, montada uma vez e guardada.
struct NavGrid {
	int16 m = -1;
	int32 xs = 0, ys = 0;
	std::vector<uint8_t> pass;    ///< 1 = andavel, 0 = parede/abismo
	std::vector<uint8_t> npc;     ///< 1 = area de toque de NPC (warp): nunca pisar
	std::vector<int32> region;    ///< componente conexo (4 vizinhos); -1 = nao andavel
	int32 regions = 0;
	int32 walkable = 0;

	int32 idx(int32 x, int32 y) const { return x + y * xs; }
	bool inside(int32 x, int32 y) const { return x >= 0 && y >= 0 && x < xs && y < ys; }
	bool ok(int32 x, int32 y) const { return inside(x, y) && pass[idx(x, y)] && !npc[idx(x, y)]; }
	int32 region_at(int32 x, int32 y) const { return inside(x, y) ? region[idx(x, y)] : -1; }
};

/// Grade do mapa m (monta na primeira vez).
const NavGrid* nav_grid(int16 m);

/// Esquece as grades guardadas (para @bot recarregar).
void nav_clear();

/// Celula andavel mais perto de (x,y) na regiao `region` (ou em qualquer uma, se -1), ate `radius`.
bool nav_nearest_walkable(const NavGrid& g, int32 x, int32 y, int32 region, int32 radius, Cell& out);

struct PathResult {
	bool ok = false;
	std::vector<Cell> cells;  ///< da origem (inclusive) ao destino (inclusive)
	int32 cost = 0;           ///< 10 por passo reto, 14 por diagonal
	int32 expanded = 0;       ///< nos abertos (para medir)
	int64 micros = 0;
};

/// A* no mapa inteiro, 8 direcoes com a regra de quina do rAthena, sem pisar em warp.
PathResult nav_find_path(const NavGrid& g, Cell from, Cell to);

/// O servidor aceita andar de `from` ate `to` num pedido so? Pergunta ao proprio path_search
/// do rAthena (heuristica gananciosa e tabela 32x32: ele recusa caminhos que um A* acha) e
/// aplica as regras do unit_walktoxy (max_walk_path; acima de 14 so com linha livre). Falso
/// tambem se o caminho que ELE faria pisa em warp.
bool nav_server_leg(const NavGrid& g, Cell from, Cell to);

/// Maior trecho aceito pelo servidor a partir de `from`, entre cells[first..last]. -1 = nenhum.
int32 nav_best_leg(const NavGrid& g, Cell from, const std::vector<Cell>& cells, size_t first, size_t last);

/// Indices dos fins de trecho da rota, simulando os pedidos a partir de cells[0] (para o minimapa).
std::vector<int32> nav_legs(const NavGrid& g, const std::vector<Cell>& cells);

} // namespace autocaca
