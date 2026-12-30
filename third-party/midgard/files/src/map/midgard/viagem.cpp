// Midgard -- Viagem (épico 102). Protocolo e regras: viagem.hpp.

#include "viagem.hpp"

#include <algorithm>
#include <cstdlib>
#include <set>
#include <sstream>
#include <string>
#include <vector>

#include <common/showmsg.hpp>
#include <common/sql.hpp>

#include "../autocaca/autocaca.hpp"
#include "../clif.hpp"
#include "../map.hpp"
#include "../npc.hpp"
#include "../pc.hpp"
#include "../population_engine.hpp"
#include "atlas.hpp"
#include "bestiary.hpp"
#include "grupo.hpp"
#include "midgard.hpp"
#include "observatory.hpp"

namespace midgard {

namespace {

constexpr const char* MODULE = "viagem";
constexpr int32 MAX_RASTRO = 30;
constexpr size_t MAX_MAPAS = 200;   ///< mapas medidos por pedido
constexpr const char* FAIL = "err|Não consegui ler ou gravar; veja o log do servidor.";

using t_rows = std::vector<std::vector<std::string>>;

bool active() { return ready() && config_int(MODULE, "enabled", 1) != 0; }

bool run(const std::string& sql) {
	if (SQL_ERROR != Sql_QueryStr(mmysql_handle, sql.c_str()))
		return true;
	Sql_ShowDebug(mmysql_handle);
	return false;
}
bool query(const std::string& sql, size_t cols, t_rows& out) {
	if (!run(sql))
		return false;
	out.clear();
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		std::vector<std::string> row;
		for (size_t c = 0; c < cols; ++c) {
			char* d = nullptr;
			Sql_GetData(mmysql_handle, static_cast<int32>(c), &d, nullptr);
			row.emplace_back(d != nullptr ? d : "");
		}
		out.push_back(std::move(row));
	}
	Sql_FreeResult(mmysql_handle);
	return true;
}
std::string json_esc(const std::string& in) {
	std::string out;
	for (const char c : in) {
		if (c == '"' || c == '\\')
			out += '\\';
		if (static_cast<unsigned char>(c) >= 0x20)
			out += c;
	}
	return out;
}
bool valid_map(const std::string& s) {
	return !s.empty() && s.size() <= 15 && s.find_first_not_of("abcdefghijklmnopqrstuvwxyz0123456789_-") == std::string::npos;
}
/// Mapa em que a Viagem entra (fora instância e a arena da Bossnia), ou -1.
int16 map_of(const std::string& name) {
	const int16 m = valid_map(name) ? map_mapname2mapid(name.c_str()) : -1;
	return m >= 0 && mapa_aberto(m) ? m : -1;
}
std::string conta(map_session_data* sd) { return std::to_string(conta_de(*sd)); }

bool livre(int16 m, int32 x, int32 y) {
	const map_data* md = map_getmapdata(m);
	return x > 0 && y > 0 && x < md->xs - 1 && y < md->ys - 1 && !map_getcell(m, x, y, CELL_CHKNOPASS) && !npc_check_areanpc(1, m, x, y, 1);
}
/// Leva a célula para a livre mais próxima. Quem saiu andando por um portal parou em cima dele: voltar ali sairia do mapa na hora.
bool perto(int16 m, int32& x, int32& y) {
	if (livre(m, x, y))
		return true;
	const map_data* md = map_getmapdata(m);
	const int32 top = std::max(md->xs, md->ys);
	for (int32 r = 1; r < top; ++r)
		for (int32 dy = -r; dy <= r; ++dy)
			for (int32 dx = -r; dx <= r; dx += std::abs(dy) == r ? 1 : 2 * r)
				if (livre(m, x + dx, y + dy)) {
					x += dx;
					y += dy;
					return true;
				}
	return false;
}
std::string pos(const std::string& map, int32 x, int32 y) { return "\"" + map + "\"," + std::to_string(x) + "," + std::to_string(y); }

/// A célula do rastro da conta neste mapa.
bool do_rastro(map_session_data* sd, const std::string& map, int32& x, int32& y) {
	t_rows r;
	if (!query("SELECT `x`, `y` FROM `midgard_viagem_rastro` WHERE `account_id` = " + conta(sd) + " AND `map` = '" + map + "'", 2, r) || r.empty())
		return false;
	x = std::atoi(r[0][0].c_str());
	y = std::atoi(r[0][1].c_str());
	return true;
}

std::string estado(map_session_data* sd, std::istringstream& in) {
	std::string pedidos;
	in >> pedidos;
	std::vector<std::string> medir;
	std::istringstream list(pedidos);
	for (std::string name; medir.size() < MAX_MAPAS && std::getline(list, name, ',');)
		medir.push_back(name);
	t_rows rastro, grupos;
	const std::string where = " WHERE `account_id` = " + conta(sd);
	if (!query("SELECT `map`, `x`, `y`, TIMESTAMPDIFF(SECOND, `at`, UTC_TIMESTAMP()), `bot` FROM `midgard_viagem_rastro`" + where + " ORDER BY `ord` DESC LIMIT "
			+ std::to_string(MAX_RASTRO), 5, rastro)
		|| !query("SELECT `id`, `name`, `color` FROM `midgard_atlas_group`" + where + " AND `id` > 0 ORDER BY `id`", 3, grupos))
		return FAIL;
	const map_data* md = map_getmapdata(sd->m);
	const std::string here = md != nullptr ? md->name : "", save = mapindex_id2name(map_mapname2mapid(sd->status.save_point.map) >= 0 ? mapindex_name2id(sd->status.save_point.map) : 0);
	std::string t, g, d, l = "null";
	for (const auto& row : rastro) {
		const int16 m = map_of(row[0]);
		if (m < 0)
			continue;
		const bool caca = atlas_caca(m);
		const std::string at = std::to_string(std::max(0, std::atoi(row[3].c_str()))), cell = pos(row[0], std::atoi(row[1].c_str()), std::atoi(row[2].c_str()));
		if (caca && l == "null")
			l = "[" + cell + "," + at + "," + (row[4] == "1" ? "1" : "0") + "]";
		t += (t.empty() ? "[" : ",[") + cell + "," + at + (caca ? ",1]" : ",0]");
		medir.push_back(row[0]);
	}
	for (const auto& row : grupos)
		g += (g.empty() ? "[" : ",[") + std::to_string(std::atoi(row[0].c_str())) + ",\"" + json_esc(row[1]) + "\",\"" + json_esc(row[2]) + "\"]";
	medir.push_back(here);
	medir.push_back(save);
	std::set<std::string> done;
	for (const std::string& name : medir) {
		if (!valid_map(name) || !done.insert(name).second)
			continue;
		const int16 m = map_of(name);
		const map_data* one = m >= 0 ? map_getmapdata(m) : nullptr;
		d += (d.empty() ? "[\"" : ",[\"") + name + "\"," + (one != nullptr ? std::to_string(one->xs) + "," + std::to_string(one->ys) + (atlas_caca(m) ? ",1,1]" : ",0,1]") : "0,0,0,0]");
	}
	return "ok|{\"m\":[" + pos(json_esc(here), sd->x, sd->y) + (sd->m >= 0 && atlas_caca(sd->m) ? ",1]" : ",0]") + ",\"l\":" + l + ",\"t\":[" + t + "],\"s\":["
		+ pos(json_esc(save), sd->status.save_point.x, sd->status.save_point.y) + "],\"g\":[" + g + "],\"d\":[" + d + "]}";
}

/// Teleporta. `antes` = o começo da resposta ("" = só ok); ela sai antes, porque a troca de mapa pode engolir o que vem depois.
std::string viajar(map_session_data* sd, const int32 fd, const std::string& req, const std::string& destino, int32 x, int32 y, bool parei, const std::string& antes, const std::string& depois) {
	if (pc_isdead(sd))
		return "err|Você está caído: reviva antes de viajar.";
	if (pc_cant_act(sd) || sd->mail.item[0].nameid != 0)
		return "err|Feche loja, troca, correio ou conversa com NPC antes de viajar.";
	const int16 m = map_of(destino);
	if (m < 0)
		return "err|Esse mapa não existe neste servidor ou não aceita teleporte.";
	if (parei)
		do_rastro(sd, destino, x, y);
	if (x <= 0 || y <= 0 || !perto(m, x, y))
		x = y = 0;   // sem célula: o pc_setpos sorteia
	ui_reply(fd, req.c_str(), "ok|" + antes + destino + "|" + std::to_string(x) + "|" + std::to_string(y) + depois);
	if (pc_setpos(sd, map_id2index(m), x, y, CLR_TELEPORT) != SETPOS_OK)
		clif_displaymessage(fd, "Viagem: não foi possível teleportar agora.");
	return "";
}

bool le_lugar(std::istringstream& in, std::string& map, int32& x, int32& y, int32& parei) {
	in >> map >> x >> y >> parei;
	return !in.fail() && x >= 0 && y >= 0 && x < 1000 && y < 1000 && (parei == 0 || parei == 1);
}

std::string handle(const int32 fd, map_session_data* sd, const std::string& req, const std::string& verb, std::istringstream& in) {
	std::string map;
	int32 x = 0, y = 0, parei = 0;
	if (verb == "estado")
		return estado(sd, in);
	if (verb == "ir") {
		if (!le_lugar(in, map, x, y, parei))
			return "err|Lugar inválido.";
		return viajar(sd, fd, req, map, x, y, parei != 0, "", "");
	}
	if (verb == "volta") {
		if (!le_lugar(in, map, x, y, parei))
			return "err|Lugar inválido.";
		if (sd->m >= 0 && atlas_caca(sd->m)) {
			if (map == "-") {
				map = mapindex_id2name(map_mapname2mapid(sd->status.save_point.map) >= 0 ? mapindex_name2id(sd->status.save_point.map) : 0);
				x = sd->status.save_point.x;
				y = sd->status.save_point.y;
			}
			return viajar(sd, fd, req, map, x, y, parei != 0, "casa|", "|0");
		}
		t_rows r;
		if (!query("SELECT `map`, `x`, `y`, `bot` FROM `midgard_viagem_rastro` WHERE `account_id` = " + conta(sd) + " ORDER BY `ord` DESC LIMIT " + std::to_string(MAX_RASTRO), 4, r))
			return FAIL;
		for (const auto& row : r)
			if (const int16 m = map_of(row[0]); m >= 0 && atlas_caca(m))
				return viajar(sd, fd, req, row[0], std::atoi(row[1].c_str()), std::atoi(row[2].c_str()), false, "farm|", row[3] == "1" ? "|1" : "|0");
		return "err|Ainda não há lugar para voltar: saia de um mapa com monstros primeiro.";
	}
	if (verb == "perto") {
		in >> map >> x >> y;
		const int16 m = in.fail() ? -1 : map_of(map);
		if (m < 0)
			return "err|Mapa desconhecido.";
		const map_data* md = map_getmapdata(m);
		x = std::clamp<int32>(x, 1, md->xs - 2);
		y = std::clamp<int32>(y, 1, md->ys - 2);
		return perto(m, x, y) ? "ok|" + std::to_string(x) + "|" + std::to_string(y) : "err|Não há célula livre neste mapa.";
	}
	return "err|Pedido desconhecido.";
}

}  // namespace

int32 viagem_ui(const int32 fd, map_session_data* sd, const char* message) {
	if (sd == nullptr || message == nullptr)
		return -1;
	std::istringstream in(message);
	std::string req, verb;
	in >> req >> verb;
	if (in.fail() || req.size() > 15 || req.find_first_not_of("0123456789") != std::string::npos)
		return -1;
	std::string out;
	if (!active())
		out = "err|A Viagem está desligada. Ligue com @midgard enable viagem.";
	else if (!sd->vars_ok || population_engine_is_population_pc(sd->id))
		out = "err|Personagem ainda carregando.";
	else
		out = handle(fd, sd, req, verb, in);
	if (!out.empty())
		ui_reply(fd, req.c_str(), out);
	return 0;
}

void viagem_saindo(map_session_data& sd) {
	if (!active() || sd.state.autotrade || population_engine_is_population_pc(sd.id))
		return;
	const map_data* md = sd.m >= 0 && mapa_aberto(sd.m) ? map_getmapdata(sd.m) : nullptr;
	if (md == nullptr || !valid_map(md->name))
		return;
	// Ordem pela contagem, não pela hora: duas saídas no mesmo segundo empatariam.
	const std::string acc = conta(&sd), who = " WHERE `account_id` = " + acc;
	t_rows top;
	if (!query("SELECT COALESCE(MAX(`ord`), 0) + 1 FROM `midgard_viagem_rastro`" + who, 1, top) || top.empty())
		return;
	const int64 ord = std::atoll(top[0][0].c_str());
	if (!run("REPLACE INTO `midgard_viagem_rastro` (`account_id`, `map`, `x`, `y`, `bot`, `ord`, `at`) VALUES (" + acc + ", '" + md->name + "', " + std::to_string(sd.x) + ", "
			+ std::to_string(sd.y) + ", " + (autocaca_is_hunting(sd.status.char_id) ? "1" : "0") + ", " + std::to_string(ord) + ", UTC_TIMESTAMP())"))
		return;
	t_rows old;
	if (query("SELECT `ord` FROM `midgard_viagem_rastro`" + who + " ORDER BY `ord` DESC LIMIT 1 OFFSET " + std::to_string(MAX_RASTRO), 1, old) && !old.empty())
		run("DELETE FROM `midgard_viagem_rastro`" + who + " AND `ord` <= " + std::to_string(std::atoll(old[0][0].c_str())));
}

}  // namespace midgard
