// Guia de Quests. Ver quest_guide.hpp.

#include "quest_guide.hpp"

#include <algorithm>
#include <cstring>
#include <sstream>
#include <string>

#include "../clif.hpp"
#include "../map.hpp"
#include "../path.hpp"
#include "../pc.hpp"
#include "../population_engine.hpp"
#include "../script.hpp"
#include "bestiary.hpp"
#include "midgard.hpp"
#include "observatory.hpp"

namespace midgard {

namespace {

constexpr int32 REACH = 4;  ///< distância máxima do ponto ao teleportar
/// Variáveis de história que a janela acompanha, do Novo Mundo ao episódio 19.
constexpr const char* WATCHED[] = { "ep13_ryu", "ep13_start", "ep16_royal", "ep16_wal", "ep16_wig", "ep16_lug", "ep16_gaobs", "terra_gloria_main", "terra_gloria_lady_part", "ep17_2_main", "ep18_main", "ep19_main" };

std::string progress(map_session_data* sd) {
	std::string vars, quests;
	for (const char* name : WATCHED)
		if (const int64 value = pc_readreg2(sd, name); value != 0)
			vars += (vars.empty() ? "\"" : ",\"") + std::string(name) + "\":" + std::to_string(value);
	for (int32 i = 0; i < sd->num_quests; ++i)
		quests += (quests.empty() ? "[" : ",[") + std::to_string(sd->quest_log[i].quest_id) + "," + std::to_string(static_cast<int32>(sd->quest_log[i].state)) + "]";
	return "ok|{\"lv\":" + std::to_string(sd->status.base_level) + ",\"vars\":{" + vars + "},\"quests\":[" + quests + "]}";
}

}  // namespace

/// Célula livre mais perto do ponto, com visão dele (não cai atrás de parede). NPC em cima de célula fechada (portal, móvel) ou com área grande de
/// toque nunca tem uma dessas: aí vale a mais perto sem a visão, até quatro vezes a distância. Se nem assim houver, fica o próprio ponto.
void celula_ao_lado(int16 m, int16& x, int16& y) {
	const int16 tx = x, ty = y;
	for (const bool visao : { true, false })
		for (int32 r = 1; r <= (visao ? REACH : REACH * 4); ++r)
			for (int32 dy = -r; dy <= r; ++dy)
				for (int32 dx = -r; dx <= r; ++dx) {
					const int16 cx = static_cast<int16>(tx + dx), cy = static_cast<int16>(ty + dy);
					if (std::max(std::abs(dx), std::abs(dy)) != r || !map_getcell(m, cx, cy, CELL_CHKPASS) || map_getcell(m, cx, cy, CELL_CHKNPC) || (visao && !path_search_long(nullptr, m, cx, cy, tx, ty, CELL_CHKWALL)))
						continue;
					x = cx;
					y = cy;
					return;
				}
}

void quest_var_changed(map_session_data& sd, const char* name, int64 value) {
	if (sd.fd <= 0 || !sd.state.active || !std::any_of(std::begin(WATCHED), std::end(WATCHED), [name](const char* w) { return std::strcmp(w, name) == 0; }))
		return;
	clif_displaymessage(sd.fd, ("@@event quests " + std::string(name) + " " + std::to_string(value)).c_str());
}

void quest_log_changed(map_session_data& sd) {
	if (sd.fd > 0 && sd.state.active && !population_engine_is_population_pc(sd.id))
		clif_displaymessage(sd.fd, "@@event quests log");
}

int32 quest_guide_ui(const int32 fd, map_session_data* sd, const char* message) {
	if (sd == nullptr || message == nullptr)
		return -1;
	std::istringstream in(message);
	std::string req, verb, name;
	in >> req >> verb;
	if (in.fail() || req.size() > 15 || req.find_first_not_of("0123456789") != std::string::npos)
		return -1;
	std::string out = "err|Pedido desconhecido.";
	if (!sd->vars_ok || population_engine_is_population_pc(sd->id))
		out = "err|Personagem ainda carregando.";
	else if (verb == "get")
		out = progress(sd);
	else if (verb == "go") {
		int32 tx = 0, ty = 0;
		in >> name >> tx >> ty;
		const int16 m = in.fail() ? -1 : map_mapname2mapid(name.c_str());
		if (m < 0 || map_getmapdata(m)->instance_id > 0 || tx < 0 || ty < 0 || tx >= map_getmapdata(m)->xs || ty >= map_getmapdata(m)->ys)
			out = "err|Destino inválido.";
		else if (pc_cant_act(sd) || pc_isdead(sd))
			out = "err|Feche loja, troca ou conversa com NPC antes de viajar.";
		else if (map_getmapflag(sd->m, MF_NOWARP) && !pc_has_permission(sd, PC_PERM_WARP_ANYWHERE))
			out = "err|Não é possível se teleportar deste mapa.";
		else if (!can_warp(sd, map_id2index(m)))
			out = "err|Esse mapa não aceita teleporte.";
		else {
			int16 x = static_cast<int16>(tx), y = static_cast<int16>(ty);
			if (x > 0 && y > 0)  // 0,0 = lugar sorteado
				celula_ao_lado(m, x, y);
			ui_reply(fd, req.c_str(), "ok|1");  // antes: a troca de mapa pode engolir a resposta
			if (pc_setpos(sd, map_id2index(m), x, y, CLR_TELEPORT) != SETPOS_OK)
				clif_displaymessage(fd, "Guia de Quests: não foi possível teleportar.");
			return 0;
		}
	}
	ui_reply(fd, req.c_str(), out);
	return 0;
}

}  // namespace midgard
