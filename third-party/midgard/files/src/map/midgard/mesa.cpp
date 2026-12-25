// Midgard -- Mesa (épico 81, #1252). Ver mesa.hpp.

#include "mesa.hpp"

#include <cstdio>
#include <algorithm>
#include <cstdlib>
#include <vector>

#include <common/db.hpp>
#include <common/showmsg.hpp>
#include <common/strlib.hpp>
#include <common/timer.hpp>

#include "../clif.hpp"
#include "../itemdb.hpp"
#include "../map.hpp"
#include "../pc.hpp"
#include "../population_engine.hpp"
#include "../status.hpp"
#include "grupo.hpp"
#include "itemedit.hpp"
/// pc.cpp; não está no pc.hpp.
void pc_bonus_script_free_entry(map_session_data* sd, s_bonus_script_entry* entry);

namespace midgard {

namespace {

/// Ícones próprios na coluna de buffs: números da faixa que o client reserva para mods (scripts/mochila/cozinha.py).
constexpr int32 ICON = 22910;

/// "/*mesa<espaço>:<item>:<ms ao todo>*/"; false = não é da mesa.
bool read_mark(const char* text, int32& slot, uint32& item, uint32& total) {
	return text != nullptr && std::sscanf(text, "/*mesa%d:%u:%u*/", &slot, &item, &total) == 3;
}
/// Chama fn(espaço, item, total, entrada, nó) para cada efeito da mesa.
template <typename F>
void each(const map_session_data& sd, F fn) {
	for (linkdb_node* node = sd.bonus_script.head, *next = nullptr; node != nullptr; node = next) {
		next = node->next;
		auto* entry = static_cast<s_bonus_script_entry*>(node->data);
		int32 slot = 0;
		uint32 item = 0, total = 0;
		if (entry != nullptr && read_mark(StringBuf_Value(entry->script_buf), slot, item, total))
			fn(slot, static_cast<t_itemid>(item), static_cast<int64>(total), entry);
	}
}
/// Quanto falta. Antes do primeiro status_calc_pc, `tick` ainda é a duração.
int64 left_of(const s_bonus_script_entry& entry) {
	return entry.tid == INVALID_TIMER ? static_cast<int64>(entry.tick) : std::max<int64>(0, DIFF_TICK(entry.tick, gettick()));
}

void serve(map_session_data* sd, int32 slot, t_itemid item, int32 seconds, const char* bonus) {
	const std::string text = "/*mesa" + std::to_string(slot) + ":" + std::to_string(item) + ":" + std::to_string(seconds * 1000) + "*/" + bonus;
	if (text.size() >= MAX_BONUS_SCRIPT_LENGTH) {
		ShowError("Midgard: mesa: bonus grande demais no item %u.\n", item);
		return;
	}
	std::vector<s_bonus_script_entry*> old;
	each(*sd, [&](int32 s, t_itemid, int64, s_bonus_script_entry* e) {
		if (s == slot)
			old.push_back(e);
	});
	auto clear = [&](bool same) {
		for (s_bonus_script_entry*& e : old)
			if (e != nullptr && (!same || text == StringBuf_Value(e->script_buf))) {
				linkdb_erase(&sd->bonus_script.head, reinterpret_cast<void*>(reinterpret_cast<intptr_t>(e)));
				pc_bonus_script_free_entry(sd, e);
				e = nullptr;
			}
	};
	clear(true);   // o rAthena recusa script repetido: o mesmo prato sai antes de voltar com o tempo cheio
	// Outro prato: o novo entra antes de o velho sair, e script com erro não tira o efeito que já valia.
	s_bonus_script_entry* entry = pc_bonus_script_add(sd, text.c_str(), static_cast<t_tick>(seconds) * 1000, static_cast<efst_type>(ICON + slot), BSF_REM_ON_DEAD | BSF_PERMANENT, 0);
	if (entry == nullptr)
		return;
	linkdb_insert(&sd->bonus_script.head, reinterpret_cast<void*>(reinterpret_cast<intptr_t>(entry)), entry);
	clear(false);
	status_calc_pc(sd, SCO_NONE);
	mesa_tell(*sd);
}

}  // namespace

bool mesa_use(map_session_data* sd, int32 slot, int32 seconds, const char* bonus, bool party) {
	if (sd == nullptr || slot < 1 || slot > MESA_SLOTS || seconds < 1 || seconds > 86400 || bonus == nullptr || bonus[0] == '\0') {
		ShowError("Midgard: mesa: use mesa <1 a %d>,<segundos>,\"{ bonus }\".\n", MESA_SLOTS);
		return false;
	}
	const t_itemid item = sd->itemid;
	serve(sd, slot, item, seconds, bonus);
	if (!party)
		return true;
	// Banquete: também para quem está no mesmo mapa e é do seu grupo, ou da sua conta (grupo de personagens).
	s_mapiterator* it = mapit_getallusers();
	for (map_session_data* pl = (map_session_data*)mapit_first(it); mapit_exists(it); pl = (map_session_data*)mapit_next(it))
		if (pl != nullptr && pl != sd && pl->m == sd->m && !pc_isdead(pl) && !population_engine_is_population_pc(pl->id)
			&& ((sd->status.party_id != 0 && pl->status.party_id == sd->status.party_id) || conta_de(*pl) == conta_de(*sd)))
			serve(pl, slot, item, seconds, bonus);
	mapit_free(it);
	return true;
}

t_itemid mesa_active(const map_session_data& sd, int32 slot, int64* left) {
	t_itemid item = 0;
	each(sd, [&](int32 s, t_itemid id, int64, s_bonus_script_entry* e) {
		if (s != slot)
			return;
		item = id;
		if (left != nullptr)
			*left = left_of(*e);
	});
	return item;
}

int32 mesa_slot_of(t_itemid id) {
	int32 slot = 0;
	const std::string text = itemedit_script(static_cast<uint32>(id));
	if (const size_t at = text.find("mesa "); at != std::string::npos && (at == 0 || !ISALNUM(text[at - 1])))
		slot = std::atoi(text.c_str() + at + 5);
	return slot >= 1 && slot <= MESA_SLOTS ? slot : 0;
}

std::string mesa_text(const map_session_data& sd) {
	std::string out;
	each(sd, [&](int32 slot, t_itemid id, int64 total, s_bonus_script_entry* e) {
		out += (out.empty() ? "" : ",") + std::to_string(slot) + ":" + std::to_string(id) + ":" + std::to_string(left_of(*e)) + ":" + std::to_string(total);
	});
	return out.empty() ? "-" : out;
}

void mesa_map_loaded(map_session_data& sd) {
	each(sd, [&](int32 slot, t_itemid, int64, s_bonus_script_entry* e) {
		if (e->tid != INVALID_TIMER)   // a troca de personagem do grupo recarrega o client sem os ícones
			clif_status_change(&sd, ICON + slot, 1, left_of(*e), 1, 0, 0);
	});
	mesa_tell(sd);
}

void mesa_tell(map_session_data& sd) {
	if (sd.fd > 0)
		clif_displaymessage(sd.fd, ("@@event cozinha mesa " + mesa_text(sd)).c_str());
}

}  // namespace midgard
