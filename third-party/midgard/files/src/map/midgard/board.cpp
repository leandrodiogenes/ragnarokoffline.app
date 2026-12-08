// Midgard -- Tabuleiro de Legado (DEC-22). Ver board.hpp.

#include "board.hpp"

#include <algorithm>
#include <cstdlib>
#include <iterator>
#include <map>
#include <random>
#include <vector>

#include <common/showmsg.hpp>
#include <common/sql.hpp>
#include <common/timer.hpp>

#include "../map.hpp"
#include "../pc.hpp"
#include "../status.hpp"
#include "compendium.hpp"
#include "midgard.hpp"

namespace midgard {

namespace {

constexpr const char* MODULE = "legacy";
constexpr int32 MAX_R = 5, SIDE = MAX_R * 2 + 1, CELLS = 5, REGIONS = 4, OUTER_RING = 3;
constexpr size_t PIECE_TEXT = 5;  ///< letras por peça no layout
constexpr int32 FIGHT_MS = 5000;  ///< sem lutar por este tempo para mudar

struct s_cell {
	int32 x, y;
};
/// Peças por caminho (ordem do PATHS em legacy.cpp): o rank usa as primeiras células, sempre ligadas entre si.
constexpr s_cell SHAPES[BOARD_PATHS][CELLS] = {
	{ { 0, 0 }, { 1, 0 }, { 2, 0 }, { 1, 1 }, { 1, 2 } },  // Dragon Knight: T
	{ { 0, 0 }, { 1, 0 }, { 1, 1 }, { 0, 1 }, { 0, 2 } },  // Imperial Guard: P
	{ { 0, 0 }, { 1, 0 }, { 2, 0 }, { 2, 1 }, { 2, 2 } },  // Arch Mage: V
	{ { 0, 0 }, { 1, 0 }, { 1, 1 }, { 2, 1 }, { 2, 2 } },  // Elemental Master: W
	{ { 0, 0 }, { 1, 0 }, { 2, 0 }, { 3, 0 }, { 3, 1 } },  // Meister: L
	{ { 0, 1 }, { 0, 0 }, { 1, 0 }, { 2, 0 }, { 2, 1 } },  // Biolo: U
	{ { 1, 1 }, { 1, 0 }, { 0, 1 }, { 2, 1 }, { 1, 2 } },  // Cardinal: cruz
	{ { 1, 1 }, { 1, 0 }, { 0, 1 }, { 1, 2 }, { 2, 0 } },  // Inquisitor: F
	{ { 0, 0 }, { 1, 0 }, { 2, 0 }, { 3, 0 }, { 4, 0 } },  // Windhawk: reta
	{ { 0, 0 }, { 1, 0 }, { 2, 0 }, { 3, 0 }, { 1, 1 } },  // Troubadour / Trouvere: Y
	{ { 0, 0 }, { 1, 0 }, { 1, 1 }, { 1, 2 }, { 2, 2 } },  // Shadow Cross: Z
	{ { 0, 0 }, { 1, 0 }, { 2, 0 }, { 2, 1 }, { 3, 1 } },  // Abyss Chaser: N
	{ { 0, 0 }, { 1, 0 }, { 2, 0 }, { 3, 0 }, { 3, 1 } },  // Sky Emperor: L
	{ { 0, 0 }, { 1, 0 }, { 2, 0 }, { 2, 1 }, { 2, 2 } },  // Soul Ascetic: V
	{ { 0, 0 }, { 1, 0 }, { 2, 0 }, { 2, 1 }, { 3, 1 } },  // Shinkiro / Shiranui: N
	{ { 0, 0 }, { 1, 0 }, { 2, 0 }, { 3, 0 }, { 1, 1 } },  // Night Watch: Y
	{ { 0, 0 }, { 1, 0 }, { 1, 1 }, { 0, 1 }, { 0, 2 } },  // Hyper Novice: P
	{ { 0, 0 }, { 1, 0 }, { 2, 0 }, { 1, 1 }, { 1, 2 } },  // Spirit Handler: T
};
/// Duplas: 2i e 2i+1 encostadas. Atributos e valor padrão na mesma ordem do LegadoTabuleiro.js.
constexpr int32 PAIRS = BOARD_PATHS / 2;

struct s_config {
	std::array<int32, 3> grow = { 6, 10, 15 };
	std::array<int32, 5> per = { 2, 150, 3, 1, 2 };
	std::array<int32, 2> out = { 3, 5 };
	std::array<int32, PAIRS> pair = { 2, 2, 10, 5, 2, 3, 2, 2, 3 };
};
s_config g_config;
uint32 g_config_seen = UINT32_MAX;

const s_config& config() {
	if (g_config_seen != config_version()) {
		g_config_seen = config_version();
		const s_config def;
		auto read = [](auto& list, const auto& base, const char* name, int32 min) {
			for (size_t i = 0; i < list.size(); ++i)
				list[i] = static_cast<int32>(std::clamp<int64>(config_int(MODULE, (std::string(name) + std::to_string(i + 1)).c_str(), base[i]), min, 10000));
		};
		read(g_config.grow, def.grow, "bgrow_", 0);
		read(g_config.per, def.per, "bper_", 0);
		read(g_config.out, def.out, "bout_", 1);
		read(g_config.pair, def.pair, "bpair_", 0);
	}
	return g_config;
}

struct s_piece {
	int32 path, size, turn, x, y;
};
using layout_t = std::vector<s_piece>;
std::map<uint32, std::pair<uint32, layout_t>> g_saved;  ///< char_id -> conta e tabuleiro

/// 0 ataque (cima), 1 vida (direita), 2 defesa (baixo), 3 precisão (esquerda); 4 = núcleo. Cada diagonal fica com uma região.
int32 region(int32 x, int32 y) {
	if (x == 0 && y == 0)
		return REGIONS;
	if (y < 0 && x > y && x <= -y)
		return 0;
	if (x > 0 && y > -x && y <= x)
		return 1;
	if (y > 0 && x < y && x >= -y)
		return 2;
	return 3;
}
int32 have(const board_ranks& ranks) {
	return static_cast<int32>(std::count_if(ranks.begin(), ranks.end(), [](int32 r) { return r > 0; }));
}
int32 radius(const board_ranks& ranks) {
	int32 r = 2;
	for (const int32 need : config().grow)
		r += have(ranks) >= need ? 1 : 0;
	return r;
}
s_cell cell(const s_piece& p, int32 i) {
	const s_cell &first = SHAPES[p.path][0], &c = SHAPES[p.path][i];
	int32 x = c.x - first.x, y = c.y - first.y;
	if (p.turn & 4)
		x = -x;
	for (int32 t = p.turn & 3; t > 0; --t) {
		const int32 old = x;
		x = -y;
		y = old;
	}
	return { p.x + x, p.y + y };
}

/// Tabuleiro com as peças colocadas. Casa: -1 livre, -2 núcleo, ou o caminho. A borda extra evita testar limites nos vizinhos.
struct s_grid {
	std::array<std::array<int32, SIDE + 2>, SIDE + 2> at;
	int32 r;
	explicit s_grid(int32 radius) : r(radius) {
		for (auto& row : at)
			row.fill(-1);
		get(0, 0) = -2;
	}
	int32& get(int32 x, int32 y) { return at[y + MAX_R + 1][x + MAX_R + 1]; }
	bool fits(const s_piece& p) {
		for (int32 i = 0; i < p.size; ++i) {
			const s_cell c = cell(p, i);
			if (std::abs(c.x) > r || std::abs(c.y) > r || get(c.x, c.y) != -1)
				return false;
		}
		return true;
	}
	void put(const s_piece& p) {
		for (int32 i = 0; i < p.size; ++i) {
			const s_cell c = cell(p, i);
			get(c.x, c.y) = p.path;
		}
	}
	/// Chama fn com o que está nas casas vizinhas da peça.
	template <typename F> void around(const s_piece& p, F fn) {
		for (int32 i = 0; i < p.size; ++i) {
			const s_cell c = cell(p, i);
			for (const auto& [dx, dy] : { std::pair{ 1, 0 }, { -1, 0 }, { 0, 1 }, { 0, -1 } })
				fn(get(c.x + dx, c.y + dy));
		}
	}
};

struct s_result {
	std::array<int32, REGIONS> cells{}, edge{};
	std::vector<int32> pairs, loose;
	int32 outer(int32 i) const { return std::min(config().out[1], edge[i] / config().out[0]); }
};
/// Peça sem rank, repetida, sem lugar ou não ligada ao núcleo fica sem efeito.
s_result evaluate(const layout_t& layout, const board_ranks& ranks) {
	s_result out;
	s_grid grid(radius(ranks));
	layout_t placed;
	std::array<bool, BOARD_PATHS> used{}, linked{};
	for (const s_piece& p : layout)
		if (!used[p.path] && p.size <= ranks[p.path] && grid.fits(p)) {
			used[p.path] = true;
			grid.put(p);
			placed.push_back(p);
		} else
			out.loose.push_back(p.path);
	for (bool more = true; more;) {
		more = false;
		for (const s_piece& p : placed)
			if (!linked[p.path]) {
				grid.around(p, [&](int32 n) { linked[p.path] = linked[p.path] || n == -2 || (n >= 0 && n != p.path && linked[n]); });
				more = more || linked[p.path];
			}
	}
	for (const s_piece& p : placed) {
		if (!linked[p.path]) {
			out.loose.push_back(p.path);
			continue;
		}
		for (int32 i = 0; i < p.size; ++i) {
			const s_cell c = cell(p, i);
			++out.cells[region(c.x, c.y)];
			if (std::max(std::abs(c.x), std::abs(c.y)) >= OUTER_RING)
				++out.edge[region(c.x, c.y)];
		}
		if (p.path % 2 == 0) {
			bool touch = false;
			grid.around(p, [&](int32 n) { touch = touch || n == p.path + 1; });
			if (touch)
				out.pairs.push_back(p.path / 2);
		}
	}
	return out;
}

/// false = texto inválido.
bool parse(const std::string& text, layout_t& out) {
	out.clear();
	if (text == "-")
		return true;
	if (text.empty() || text.size() % PIECE_TEXT != 0 || text.size() > PIECE_TEXT * BOARD_PATHS)
		return false;
	for (size_t i = 0; i < text.size(); i += PIECE_TEXT) {
		const s_piece p{ text[i] - 'a', text[i + 1] - '0', text[i + 2] - '0', text[i + 3] - 'a' - MAX_R, text[i + 4] - 'a' - MAX_R };
		if (p.path < 0 || p.path >= BOARD_PATHS || p.size < 1 || p.size > CELLS || p.turn < 0 || p.turn > 7 || std::abs(p.x) > MAX_R || std::abs(p.y) > MAX_R)
			return false;
		out.push_back(p);
	}
	return true;
}
std::string text_of(const layout_t& layout) {
	std::string out;
	for (const s_piece& p : layout)
		for (const int32 c : { 'a' + p.path, '0' + p.size, '0' + p.turn, 'a' + MAX_R + p.x, 'a' + MAX_R + p.y })
			out += static_cast<char>(c);
	return out.empty() ? "-" : out;
}

/// Sugestão: monta várias vezes em ordem sorteada, sempre no melhor lugar que encosta no que já existe, e fica com a melhor.
layout_t suggest(const board_ranks& ranks, int32 focus) {
	std::vector<int32> order;
	for (int32 i = 0; i < BOARD_PATHS; ++i)
		if (ranks[i] > 0)
			order.push_back(i);
	std::mt19937 rng(7);
	layout_t best;
	int32 best_score = -1;
	const int32 r = radius(ranks);
	const t_tick start = gettick_nocache();
	for (int32 round = 0; round < 400 && gettick_nocache() - start < 60; ++round) {  // não segura o servidor
		std::shuffle(order.begin(), order.end(), rng);
		s_grid grid(r);
		layout_t layout;
		std::array<int32, REGIONS> count{};
		int32 total = 0;
		for (const int32 path : order) {
			s_piece top{};
			int32 top_score = -1, ties = 0;
			for (int32 turn = 0; turn < 8; ++turn)
				for (int32 y = -r; y <= r; ++y)
					for (int32 x = -r; x <= r; ++x) {
						const s_piece p{ path, ranks[path], turn, x, y };
						if (!grid.fits(p))
							continue;
						bool touch = false, pair = false;
						grid.around(p, [&](int32 n) { touch = touch || n != -1; pair = pair || n == (path ^ 1); });
						if (!touch)
							continue;
						int32 score = pair ? 25 : 0;
						for (int32 i = 0; i < p.size; ++i) {
							const s_cell c = cell(p, i);
							const int32 g = region(c.x, c.y), edge = std::max(std::abs(c.x), std::abs(c.y)) >= OUTER_RING ? 5 : 0;
							score += focus == REGIONS ? 20 + edge - std::min(19, count[g] * 2) : g == focus ? 20 + edge : 2;
						}
						ties = score > top_score ? 1 : score == top_score ? ties + 1 : ties;
						if (score > top_score || (score == top_score && rng() % ties == 0)) {
							top = p;
							top_score = score;
						}
					}
			if (top_score < 0)
				continue;  // não coube
			grid.put(top);
			layout.push_back(top);
			total += top_score;
			for (int32 i = 0; i < top.size; ++i) {
				const s_cell c = cell(top, i);
				++count[region(c.x, c.y)];
			}
		}
		if (total > best_score) {
			best_score = total;
			best = layout;
		}
	}
	return best;
}

template <typename T> std::string numbers(const T& list) {
	std::string out;
	for (const int32 n : list)
		out += (out.empty() ? "" : ",") + std::to_string(n);
	return "[" + out + "]";
}
std::string json(const s_result& r) {
	std::array<int32, REGIONS> outer{};
	for (int32 i = 0; i < REGIONS; ++i)
		outer[i] = r.outer(i);
	return "{\"cells\":" + numbers(r.cells) + ",\"outer\":" + numbers(outer) + ",\"pairs\":" + numbers(r.pairs) + ",\"loose\":" + numbers(r.loose) + "}";
}
std::string board(const map_session_data& sd, const board_ranks& ranks) {
	const s_config& c = config();
	const int32 r = radius(ranks);
	std::string shapes, map, pairs, saved;
	for (const auto& shape : SHAPES) {
		std::string one;
		for (const s_cell& p : shape)
			one += (one.empty() ? "" : ",") + numbers(std::array<int32, 2>{ p.x, p.y });
		shapes += (shapes.empty() ? "[" : ",[") + one + "]";
	}
	for (int32 y = -r; y <= r; ++y)
		for (int32 x = -r; x <= r; ++x)
			map += std::to_string(region(x, y));
	for (int32 i = 0; i < PAIRS; ++i)
		pairs += (i ? "," : "") + numbers(std::array<int32, 3>{ i * 2, i * 2 + 1, c.pair[i] });
	for (const auto& [id, entry] : g_saved)
		if (entry.first == sd.status.account_id)
			saved += (saved.empty() ? "\"" : ",\"") + std::to_string(id) + "\":\"" + text_of(entry.second) + "\"";
	const auto mine = g_saved.find(sd.status.char_id);
	return "ok|{\"r\":" + std::to_string(r) + ",\"grow\":" + numbers(c.grow) + ",\"have\":" + std::to_string(have(ranks)) + ",\"ranks\":" + numbers(ranks) + ",\"shapes\":[" + shapes + "],\"map\":\"" + map + "\",\"per\":" + numbers(c.per)
		+ ",\"out\":" + numbers(c.out) + ",\"pairs\":[" + pairs + "],\"me\":" + std::to_string(sd.status.char_id) + ",\"saved\":{" + saved + "},\"now\":" + json(evaluate(mine != g_saved.end() ? mine->second.second : layout_t(), ranks)) + "}";
}
std::string save(map_session_data* sd, const layout_t& layout, const board_ranks& ranks) {
	const s_result result = evaluate(layout, ranks);
	if (!result.loose.empty())
		return "err|Há peça solta: todas precisam estar ligadas ao centro.";
	if (sd->canlog_tick != 0 && DIFF_TICK(gettick(), sd->canlog_tick) < FIGHT_MS)
		return "err|Em luta: espere " + std::to_string(FIGHT_MS / 1000) + " segundos sem lutar (pause o Auto Caça) e salve de novo.";
	// text_of só tem letras minúsculas, números ou "-".
	if (SQL_ERROR == Sql_Query(mmysql_handle, "REPLACE INTO `midgard_board` (`char_id`, `account_id`, `layout`) VALUES (%u, %u, '%s')", sd->status.char_id, sd->status.account_id, text_of(layout).c_str())) {
		Sql_ShowDebug(mmysql_handle);
		return "err|Não consegui gravar o tabuleiro.";
	}
	g_saved[sd->status.char_id] = { sd->status.account_id, layout };
	if (sd->state.active)
		status_calc_pc(sd, SCO_NONE);
	return "ok|" + json(result);
}

}  // namespace

void board_init() {
	g_saved.clear();
	g_config_seen = UINT32_MAX;
	if (SQL_ERROR == Sql_QueryStr(mmysql_handle, "SELECT `char_id`, `account_id`, `layout` FROM `midgard_board`")) {
		Sql_ShowDebug(mmysql_handle);
		return;
	}
	char* d[3] = {};
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		for (size_t i = 0; i < 3; ++i)
			Sql_GetData(mmysql_handle, i, &d[i], nullptr);
		layout_t layout;
		if (d[2] != nullptr && parse(d[2], layout))
			g_saved[std::strtoul(d[0], nullptr, 10)] = { std::strtoul(d[1], nullptr, 10), layout };
		else
			ShowWarning("midgard: tabuleiro invalido do personagem %s ignorado.\n", d[0]);
	}
	Sql_FreeResult(mmysql_handle);
}

void board_bonus(map_session_data& sd, const board_ranks& ranks) {
	const auto mine = g_saved.find(sd.status.char_id);
	if (mine == g_saved.end() || mine->second.second.empty())
		return;
	const s_result r = evaluate(mine->second.second, ranks);
	const s_config& c = config();
	auto add = [&sd](int32 type, int32 value) {
		if (value > 0)
			give_bonus(sd, "board", type, value);
	};
	auto add_all = [&sd](int32 type, int32 value) {
		if (value > 0)
			give_bonus2(sd, "board", type, CLASS_ALL, value);
	};
	add(SP_BASE_ATK, r.cells[0] * c.per[0]);
	add(SP_EMATK, r.cells[0] * c.per[0]);
	add(SP_MAXHP, r.cells[1] * c.per[1]);
	add(SP_DEF1, r.cells[2] * c.per[2]);
	add(SP_MDEF1, r.cells[2] * c.per[3]);
	add(SP_HIT, r.cells[3] * c.per[4]);
	add(SP_FLEE1, r.cells[3] * c.per[4]);
	add_all(SP_ADDCLASS, r.outer(0));
	add_all(SP_MAGIC_ADDCLASS, r.outer(0));
	add(SP_MAXHPRATE, r.outer(1));
	add_all(SP_SUBCLASS, r.outer(2));
	add(SP_ASPD_RATE, r.outer(3));
	for (const int32 i : r.pairs) {
		const int32 value = c.pair[i];
		switch (i) {
			case 0: add(SP_MAXHPRATE, value); break;
			case 1: add_all(SP_MAGIC_ADDCLASS, value); break;
			case 2: add(SP_BASE_ATK, value); add(SP_EMATK, value); break;
			case 3: add(SP_ADD_HEAL_RATE, value); break;
			case 4: add(SP_LONG_ATK_RATE, value); break;
			case 5: add(SP_CRIT_ATK_RATE, value); break;
			case 6: add(SP_ALL_STATS, value); break;
			case 7: add(SP_ASPD_RATE, value); break;
			case 8: add(SP_MAXSPRATE, value); break;
		}
	}
}

std::string board_ui(map_session_data* sd, const std::string& verb, const std::string& arg, const board_ranks& ranks) {
	if (verb == "board")
		return board(*sd, ranks);
	if (verb == "bauto") {
		const int32 focus = std::atoi(arg.c_str());
		return "ok|\"" + text_of(suggest(ranks, std::clamp(focus, 0, REGIONS))) + "\"";
	}
	layout_t layout;
	if (!parse(arg, layout))
		return "err|Tabuleiro inválido.";
	return verb == "bsave" ? save(sd, layout, ranks) : verb == "btry" ? "ok|" + json(evaluate(layout, ranks)) : "err|Pedido desconhecido.";
}

}  // namespace midgard
