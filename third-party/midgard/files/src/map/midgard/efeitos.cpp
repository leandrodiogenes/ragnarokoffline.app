// Midgard -- Efeitos próprios de item (#1401). Ver efeitos.hpp.

#include "efeitos.hpp"

#include <algorithm>
#include <unordered_map>

#include <common/showmsg.hpp>
#include <common/timer.hpp>

#include "../clif.hpp"
#include "../mob.hpp"
#include "../pc.hpp"
#include "../population_engine.hpp"
#include "../status.hpp"

namespace midgard {

namespace {

std::unordered_map<uint32, s_efeitos> g_now;   ///< char_id -> efeitos do último recálculo; só quem tem algum
std::unordered_map<uint32, t_tick> g_saved;    ///< char_id -> último golpe fatal evitado: trocar de comida não zera a espera

}  // namespace

const s_efeitos& efeitos_de(const map_session_data& sd) {
	static const s_efeitos none;
	if (g_now.empty())
		return none;
	const auto it = g_now.find(sd.status.char_id);
	return it == g_now.end() ? none : it->second;
}

void efeitos_zerar(const map_session_data& sd) {
	if (!g_now.empty())
		g_now.erase(sd.status.char_id);
}

bool efeito_soma(const map_session_data& sd, const std::string& nome, int32 valor, int32 extra) {
	int32 s_efeitos::*field = nome == "abate" ? &s_efeitos::abate : nome == "andar" ? &s_efeitos::andar : nome == "caixas" ? &s_efeitos::caixas : nome == "mvp" ? &s_efeitos::mvp : nullptr;
	const bool fatal = nome == "fatal";
	if ((field == nullptr && !fatal) || valor < 1 || valor > 100000 || (fatal && (extra < 1 || extra > 100))) {
		ShowError("Midgard: efeito \"%s\",%d,%d: nome ou valor errado (efeitos.hpp).\n", nome.c_str(), valor, extra);
		return false;
	}
	s_efeitos& now = g_now[sd.status.char_id];
	if (!fatal)
		now.*field = std::min(100000, now.*field + valor);
	else if (now.fatal == 0 || valor < now.fatal || (valor == now.fatal && extra > now.fatal_hp)) {
		now.fatal = valor;
		now.fatal_hp = extra;
	}
	return true;
}

void efeito_abate(const mob_data& md, map_session_data* sd, bool by_script) {
	// Morto por script e monstro invocado por jogador não contam, como nas caixas.
	if (sd == nullptr || by_script || md.special_state.ai != AI_NONE || pc_isdead(sd))
		return;
	const int32 n = efeitos_de(*sd).abate;
	if (n <= 0)
		return;
	const status_data& st = sd->battle_status;
	const int64 hp = static_cast<int64>(st.max_hp) * n / 1000, sp = static_cast<int64>(st.max_sp) * n / 1000;
	if ((hp > 0 && st.hp < st.max_hp) || (sp > 0 && st.sp < st.max_sp))
		status_heal(sd, hp, sp, 0);
}

int32 efeito_drop(const map_session_data& sd, const s_mob_db& mob) {
	const int32 n = efeitos_de(sd).mvp;
	return n > 0 && mob.get_bosstype() == BOSSTYPE_MVP ? n : 0;
}

bool efeito_fatal(map_session_data& sd) {
	const s_efeitos now = efeitos_de(sd);
	const t_tick tick = gettick();
	const auto last = g_saved.find(sd.status.char_id);
	if (now.fatal <= 0 || (last != g_saved.end() && DIFF_TICK(tick, last->second) < static_cast<t_tick>(now.fatal) * 1000))
		return false;
	g_saved[sd.status.char_id] = tick;
	// Como a Segunda chance do Legado (power_second_chance): levanta antes de a morte valer, então nada se perde. Sem o pc_setrestartvalue de lá,
	// que já devolve o HP do renascer (aqui, cheio) e esconderia o % do efeito.
	sd.battle_status.hp = 1;   // com 0 a cura não entra
	status_percent_heal(&sd, now.fatal_hp, 0);
	clif_resurrection(sd);
	pc_setinvincibletimer(sd);
	if (sd.fd > 0)
		clif_displaymessage(sd.fd, ("@@event cozinha salvou " + std::to_string(now.fatal)).c_str());
	return true;
}

}  // namespace midgard
