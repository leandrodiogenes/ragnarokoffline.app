// Midgard -- regra dos afixos (épico 84, DEC-65). Ver affix_rule.hpp.

#include "affix_rule.hpp"

#include <memory>
#include <string>

#include "../clif.hpp"
#include "../itemdb.hpp"
#include "../log.hpp"
#include "../pc.hpp"

namespace midgard {

namespace {

/// Quantas opções de `a` não estão em `b` (cada uma de `b` conta uma vez).
int32 extra(const item& a, const item& b) {
	bool used[MAX_ITEM_RDM_OPT] = {};
	int32 out = 0;
	for (const s_item_randomoption& o : a.option) {
		if (o.id == 0)
			continue;
		bool found = false;
		for (int32 k = 0; k < MAX_ITEM_RDM_OPT && !found; ++k)
			if (!used[k] && b.option[k].id == o.id && b.option[k].value == o.value && b.option[k].param == o.param)
				found = used[k] = true;
		if (!found)
			++out;
	}
	return out;
}

} // namespace

bool affix_banned(const item_data& d) {
	return d.type == IT_SHADOWGEAR || (d.equip & (EQP_COSTUME | EQP_SHADOW_GEAR)) != 0;
}

int32 affix_rule(const item_data& d, const s_item_randomoption (&opt)[MAX_ITEM_RDM_OPT]) {
	const bool banned = affix_banned(d);
	for (int32 a = 0; a < MAX_ITEM_RDM_OPT; ++a) {
		if (opt[a].id == 0)
			continue;
		if (banned)
			return AFFIX_BANNED;
		for (int32 b = 0; b < a; ++b)
			if (opt[b].id == opt[a].id)
				return AFFIX_REPEATED;
	}
	return AFFIX_OK;
}

int32 affix_refuse(const item_data& d, const item& now, const item& next) {
	const int32 why = affix_rule(d, next.option);
	return why == AFFIX_OK || extra(next, now) == 0 ? static_cast<int32>(AFFIX_OK) : why;
}

int32 affix_clean(const item_data& d, item& it) {
	const bool banned = affix_banned(d);
	s_item_randomoption keep[MAX_ITEM_RDM_OPT] = {};
	int32 kept = 0, out = 0;
	for (const s_item_randomoption& o : it.option) {
		if (o.id == 0)
			continue;
		if (banned) {
			++out;
			continue;
		}
		int32 at = 0;
		while (at < kept && keep[at].id != o.id)
			++at;
		if (at == kept)
			keep[kept++] = o;
		else {
			++out;
			if (o.value > keep[at].value)
				keep[at] = o;
		}
	}
	if (out > 0)
		for (int32 i = 0; i < MAX_ITEM_RDM_OPT; ++i)
			it.option[i] = keep[i];
	return out;
}

int32 affix_clean(item& it) {
	const std::shared_ptr<item_data> d = item_db.find(it.nameid);
	return d != nullptr ? affix_clean(*d, it) : 0;
}

void affix_born(map_session_data* sd, int32 idx, uint32 log_type) {
	if (sd == nullptr || idx < 0 || idx >= MAX_INVENTORY || sd->inventory_data[idx] == nullptr)
		return;
	const item_data& d = *sd->inventory_data[idx];
	const int32 out = affix_clean(d, sd->inventory.u.items_inventory[idx]);
	if (out == 0 || log_type != LOG_TYPE_SCRIPT)
		return;
	const std::string text = d.ename + (affix_banned(d) ? " veio sem afixos: costume e shadow não têm afixo."
		: " veio com " + std::to_string(out) + " afixo(s) a menos: um item não pode ter o mesmo afixo duas vezes.");
	clif_messagecolor(sd, 0xFFAA33, text.c_str(), true, SELF);
}

} // namespace midgard
