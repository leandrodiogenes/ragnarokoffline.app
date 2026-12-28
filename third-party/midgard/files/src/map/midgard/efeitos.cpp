// Midgard -- Efeitos próprios de item (#1401). Ver efeitos.hpp.

#include "efeitos.hpp"

#include <algorithm>
#include <string>
#include <unordered_map>

#include <common/showmsg.hpp>
#include <common/timer.hpp>

#include "../battle.hpp"
#include "../clif.hpp"
#include "../itemdb.hpp"
#include "../mob.hpp"
#include "../pc.hpp"
#include "../population_engine.hpp"
#include "../script.hpp"
#include "../status.hpp"
#include "midgard.hpp"
#include "observatory.hpp"
#include "treino.hpp"

namespace midgard {

namespace {

std::unordered_map<uint32, s_efeitos> g_now;   ///< char_id -> efeitos do último recálculo; só quem tem algum
std::unordered_map<uint32, t_tick> g_saved;    ///< char_id -> último golpe fatal evitado: trocar de comida não zera a espera
constexpr int32 POUCA_VIDA = 35;               ///< % da vida abaixo da qual o "executa" vale

/// Dust do MVP (#1490). As travas são as das caixas: nada de monstro morto por script, do Campo de Treino ou invocado por jogador.
void dust_do_mvp(const mob_data& md, map_session_data& sd) {
	const int32 chance = efeitos_de(sd).dust;
	if (chance <= 0 || md.get_bosstype() != BOSSTYPE_MVP || kill_ignored() || treino_spawn(md) || rnd_value(0, 99) >= chance)
		return;
	const int32 faixa = md.level < 100 ? 1 : md.level < 150 ? 2 : md.level < 200 ? 3 : 4;
	static constexpr int64 PADRAO[] = { 0, 5, 10, 20, 40 };
	const int64 n = config_int("album", ("dust_" + std::to_string(faixa)).c_str(), PADRAO[faixa]);
	if (n <= 0)
		return;
	const int64 reg = reference_uid(add_str("#MG_DUST"), 0);
	pc_setaccountreg(&sd, reg, pc_readaccountreg(&sd, reg) + n);
	obs_workshop(sd, "dust", "mvp_combo", "", 1, n);
	if (sd.fd > 0)
		clif_displaymessage(sd.fd, ("@@chat loot Areias de Morroc: +" + std::to_string(n) + " Dust de " + std::string(md.name)).c_str());
}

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
	static const std::unordered_map<std::string, int32 s_efeitos::*> FIELDS = {
		{ "abate", &s_efeitos::abate }, { "andar", &s_efeitos::andar }, { "caixas", &s_efeitos::caixas }, { "mvp", &s_efeitos::mvp }, { "carta", &s_efeitos::carta },
		{ "executa", &s_efeitos::executa }, { "dust", &s_efeitos::dust }, { "poupa", &s_efeitos::poupa }, { "recicla", &s_efeitos::recicla },
		{ "guarda", &s_efeitos::guarda }, { "bau", &s_efeitos::bau },
	};
	const auto known = FIELDS.find(nome);
	int32 s_efeitos::*field = known == FIELDS.end() ? nullptr : known->second;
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
	if (sd == nullptr || by_script || md.special_state.ai != AI_NONE)
		return;
	dust_do_mvp(md, *sd);
	if (pc_isdead(sd))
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

bool efeito_carta(const block_list* src, uint32 nameid, int32 rate) {
	if (src == nullptr || src->type != BL_PC || rate <= 0)
		return false;
	const int32 mais = efeitos_de(*static_cast<const map_session_data*>(src)).carta;
	if (mais <= 0)
		return false;
	const std::shared_ptr<item_data> item = item_db.find(nameid);
	return item != nullptr && item->type == IT_CARD && rnd_value<int64>(0, 999999) < static_cast<int64>(rate) * mais;
}

void efeito_golpe(const block_list* src, const block_list* target, Damage& d) {
	if (src == nullptr || target == nullptr || src->type != BL_PC || target->type != BL_MOB || d.damage + d.damage2 <= 0)
		return;
	const int32 mais = efeitos_de(*static_cast<const map_session_data*>(src)).executa;
	if (mais <= 0)
		return;
	const status_data& st = static_cast<const mob_data*>(target)->status;
	if (static_cast<int64>(st.hp) * 100 >= static_cast<int64>(st.max_hp) * POUCA_VIDA)
		return;
	d.damage += d.damage * mais / 100;
	d.damage2 += d.damage2 * mais / 100;
}

int64 efeito_poupa(const map_session_data& sd, int64 n) {
	const int32 chance = efeitos_de(sd).poupa;
	int64 livres = 0;
	for (int64 k = 0; chance > 0 && k < n; ++k)
		livres += rnd_value(0, 99) < chance ? 1 : 0;
	return livres;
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
