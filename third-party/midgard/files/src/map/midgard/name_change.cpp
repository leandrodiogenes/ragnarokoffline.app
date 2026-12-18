// Midgard -- nome trocado na seleção de personagem (#198). Ver name_change.hpp.

#include "name_change.hpp"
#include "grupo.hpp"  // conta principal (contas ligadas, #797)

#include <string>
#include <vector>

#include <common/showmsg.hpp>

#include "../clif.hpp"
#include "../mod_store.hpp"
#include "../pc.hpp"
#include "../population_engine.hpp"
#include "bestiary.hpp"
#include "legacy.hpp"

namespace midgard {

namespace {

/// Anúncios (a.*) e ordens (o.*) do Mercado Central: "conta|nome|...". O script troca '|' por '/' no nome.
void mercado_renamed(uint32 account, std::string from, std::string to) {
	for (std::string* name : { &from, &to })
		for (char& c : *name)
			if (c == '|')
				c = '/';
	mod_store::s_target t;
	std::string error;
	if (!mod_store::target("mercado-central", mod_store::SCOPE_GLOBAL, nullptr, t, error))
		return;
	const std::string before = std::to_string(account) + "|" + from + "|", after = std::to_string(account) + "|" + to + "|";
	for (const char* group : { "a", "o" }) {
		std::vector<std::string> keys;
		if (!mod_store::keys(t, group, keys, error))
			continue;
		for (const std::string& key : keys) {
			const std::string path = std::string(group) + "." + key;
			mod_store::s_value v;
			bool found = false;
			if (!mod_store::get(t, path, v, found, error) || !found || !v.is_string || v.text.compare(0, before.size(), before) != 0)
				continue;
			v.text = after + v.text.substr(before.size());
			if (!mod_store::set(t, path, v, error))
				ShowWarning("Midgard: não consegui renomear %s no Mercado: %s\n", path.c_str(), error.c_str());
		}
	}
}

}  // namespace

void name_check(map_session_data& sd) {
	if (population_engine_is_population_pc(sd.id))
		return;
	// #865: a mochila de 600 vagas é do binário (INVENTORY_EXPANSION_SIZE=500), mas o personagem criado depois nasce com as
	// 100 do rAthena (char.inventory_slots). Decisão do usuário (2026-12-18): todo personagem, antigo ou novo, fica no teto,
	// sem precisar do Inventory Expansion Voucher. Sobe no login; o char-server grava no próximo save. O pc_authok já mandou
	// o tamanho antigo ao client: manda de novo.
	if (sd.status.inventory_slots < MAX_INVENTORY) {
		ShowInfo("Midgard: mochila de %s de %d para %d vagas (#865).\n", sd.status.name, sd.status.inventory_slots, MAX_INVENTORY);
		sd.status.inventory_slots = MAX_INVENTORY;
		if (sd.fd > 0)
			clif_inventory_expansion_info(&sd);
	}
	const int64 reg = add_str("MG_NOME$");
	const char* stored = pc_readglobalreg_str(&sd, reg);
	const std::string known = stored != nullptr ? stored : "", now = sd.status.name;
	if (known == now)
		return;
	if (!known.empty()) {
		legacy_renamed(conta_de(sd), known.c_str(), now.c_str());
		bestiary_renamed(conta_de(sd), known.c_str(), now.c_str());
		mercado_renamed(conta_de(sd), known, now);
		ShowInfo("Midgard: %s agora se chama %s; Legado, Bestiário e Mercado atualizados.\n", known.c_str(), now.c_str());
	}
	pc_setglobalreg_str(&sd, reg, now.c_str());
}

}  // namespace midgard
