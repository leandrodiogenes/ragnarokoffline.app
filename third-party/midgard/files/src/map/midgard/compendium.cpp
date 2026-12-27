// Midgard -- Compêndio (DEC-24). Ver compendium.hpp.

#include "compendium.hpp"

#include <sstream>
#include <string>

#include "../map.hpp"
#include "../pc.hpp"
#include "../population_engine.hpp"
#include "../script.hpp"
#include "album.hpp"
#include "arsenal.hpp"
#include "attributes.hpp"
#include "bestiary.hpp"
#include "forge.hpp"
#include "legacy.hpp"
#include "midgard.hpp"
#include "observatory.hpp"

namespace midgard {

namespace {

std::string* g_rows = nullptr;  ///< anotando para a janela; nulo = aplicando

constexpr struct {
	int32 type;
	const char* name;
} NAMES[] = {
	{ SP_STR, "str" }, { SP_AGI, "agi" }, { SP_VIT, "vit" }, { SP_INT, "int" }, { SP_DEX, "dex" }, { SP_LUK, "luk" }, { SP_ALL_STATS, "all" },
	{ SP_BASE_ATK, "atk" }, { SP_EMATK, "matk" }, { SP_ATK_RATE, "atkrate" }, { SP_MATK_RATE, "matkrate" }, { SP_MAXHP, "hp" }, { SP_MAXHPRATE, "hprate" }, { SP_MAXSPRATE, "sprate" },
	{ SP_DEF1, "def" }, { SP_MDEF1, "mdef" }, { SP_HIT, "hit" }, { SP_FLEE1, "flee" }, { SP_CRITICAL, "crit" }, { SP_ASPD_RATE, "aspd" }, { SP_VARCASTRATE, "cast" },
	{ SP_ADD_HEAL_RATE, "heal" }, { SP_LONG_ATK_RATE, "longatk" }, { SP_CRIT_ATK_RATE, "critatk" }, { SP_NEAR_ATK_DEF, "neardef" }, { SP_LONG_ATK_DEF, "longdef" }, { SP_MAGIC_ATK_DEF, "magicdef" },
	{ SP_ADDRACE, "race" }, { SP_MAGIC_ADDRACE, "magicrace" }, { SP_ADDCLASS, "class" }, { SP_MAGIC_ADDCLASS, "magicclass" }, { SP_SUBCLASS, "subclass" }, { SP_SUBELE, "subele" },
	{ SP_SHORT_ATK_RATE, "shortatk" }, { SP_IGNORE_DEF_CLASS_RATE, "igndef" }, { SP_IGNORE_MDEF_CLASS_RATE, "ignmdef" }, { SP_ADDSIZE, "size" }, { SP_MAGIC_ATK_ELE, "magicele" },
	{ SP_SPRATE, "spcost" }, { SP_DELAYRATE, "delay" },
	{ SP_EXP_ADDRACE, "exp" }, { SP_DROP_ADDRACE, "drop" },
};

void note(const char* source, const std::string& name, int32 sub, int32 value) {
	*g_rows += (g_rows->empty() ? "[\"" : ",[\"") + std::string(source) + "\",\"" + name + "\"," + std::to_string(sub) + "," + std::to_string(value) + "]";
}
void note(const char* source, int32 type, int32 sub, int32 value) {
	for (const auto& n : NAMES)
		if (n.type == type)
			return note(source, std::string(n.name), sub, value);
	note(source, "sp" + std::to_string(type), sub, value);  // atributo novo sem nome: aparece assim mesmo
}

std::string bonus(map_session_data* sd) {
	std::string rows;
	g_rows = &rows;
	forge_bonus(*sd);
	bestiary_bonus(*sd);
	legacy_bonus(*sd);
	arsenal_bonus(*sd);
	album_bonus(*sd);
	if (const int32 recycle = arsenal_recycle_rate(*sd); recycle > 0)
		note("arsenal", std::string("recycle"), -1, recycle);
	g_rows = nullptr;
	return "ok|{\"dust\":" + std::to_string(pc_readaccountreg(sd, reference_uid(add_str("#MG_DUST"), 0))) + ",\"rows\":[" + rows + "]}";
}

}  // namespace

void give_bonus(map_session_data& sd, const char* source, int32 type, int32 value) {
	if (g_rows != nullptr)
		note(source, type, -1, value);
	else {
		trace_source(sd, TRACE_MIDGARD, -1, 0, source);
		pc_bonus(&sd, type, value);
	}
}

void give_bonus2(map_session_data& sd, const char* source, int32 type, int32 sub, int32 value) {
	if (g_rows != nullptr)
		note(source, type, sub, value);
	else {
		trace_source(sd, TRACE_MIDGARD, -1, 0, source);
		pc_bonus2(&sd, type, sub, value);
	}
}

bool note_bonus(const char* source, const std::string& name, int32 value) {
	if (g_rows != nullptr)
		note(source, name, -1, value);
	return g_rows != nullptr;
}

int32 compendium_ui(const int32 fd, map_session_data* sd, const char* message) {
	if (sd == nullptr || message == nullptr)
		return -1;
	std::istringstream in(message);
	std::string req, verb;
	in >> req >> verb;
	if (in.fail() || req.size() > 15 || req.find_first_not_of("0123456789") != std::string::npos)
		return -1;
	ui_reply(fd, req.c_str(), !ready() ? "err|O Midgard está desligado." : !sd->vars_ok || population_engine_is_population_pc(sd->id) ? "err|Personagem ainda carregando."
		: verb == "bonus" ? bonus(sd) : "err|Pedido desconhecido.");
	return 0;
}

}  // namespace midgard
