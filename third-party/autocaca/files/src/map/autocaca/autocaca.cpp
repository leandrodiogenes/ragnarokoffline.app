// Auto Caca -- bot nativo do servidor (substitui o mod huntcraft).
// Projeto: ro-source/BOT-PROJECT.md. Aplicado por scripts/apply-autocaca.py.
//
// F0: so o @bot ping, para provar o pipeline (compilar o rAthena, trocar o map-server
// na imagem, subir o jogo) e que o modulo enxerga a grade de celulas do mapa, que e a
// base do planejador de rota (F1).
#include "autocaca.hpp"

#include <cstdio>
#include <cstring>

#include <common/nullpo.hpp>
#include <common/timer.hpp>

#include "../clif.hpp"
#include "../map.hpp"
#include "../pc.hpp"

namespace {

void autocaca_ping(const int32 fd, map_session_data* sd) {
	struct map_data* md = map_getmapdata(sd->m);
	int32 walkable = 0;
	int32 xs = 0, ys = 0;
	const char* mapname = "?";

	if (md != nullptr) {
		xs = md->xs;
		ys = md->ys;
		mapname = md->name;
		for (int16 y = 0; y < ys; ++y)
			for (int16 x = 0; x < xs; ++x)
				if (map_getcell(sd->m, x, y, CELL_CHKPASS))
					++walkable;
	}

	char out[CHAT_SIZE_MAX];
	snprintf(out, sizeof(out),
		"[Auto Caca] pong v%s | tick %lld | %s (%d,%d) | mapa %dx%d, %d celulas andaveis",
		AUTOCACA_VERSION, static_cast<long long>(gettick()), mapname,
		sd->x, sd->y, xs, ys, walkable);
	clif_displaymessage(fd, out);
}

} // namespace

int32 autocaca_atcommand(const int32 fd, map_session_data* sd, const char* message) {
	nullpo_retr(-1, sd);

	char sub[32] = "";
	if (message != nullptr)
		sscanf(message, "%31s", sub);

	if (sub[0] == '\0' || strcmp(sub, "ping") == 0) {
		autocaca_ping(fd, sd);
		return 0;
	}

	clif_displaymessage(fd, "[Auto Caca] uso: @bot ping");
	return -1;
}
