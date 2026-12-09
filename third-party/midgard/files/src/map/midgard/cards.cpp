// Midgard -- Oficina de Cartas (DEC-12). Ver cards.hpp.

#include "cards.hpp"

#include <algorithm>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <map>
#include <set>
#include <sstream>
#include <string>
#include <vector>

#include <common/showmsg.hpp>

#include "../autocaca/autoitens.hpp"
#include "../clif.hpp"
#include "../itemdb.hpp"
#include "../log.hpp"
#include "../pc.hpp"
#include "../population_engine.hpp"
#include "../script.hpp"
#include "album.hpp"
#include "midgard.hpp"
#include "observatory.hpp"
#include "recycling.hpp"

namespace midgard {

namespace {

constexpr const char* MODULE = "cards";

item& inv(map_session_data* sd, int32 i) {
	return sd->inventory.u.items_inventory[i];
}
int64 balance_reg() {
	return reference_uid(add_str("#MG_CARD"), 0);
}

int32 cost_of(int32 tier) {
	static const char* const keys[4] = { "", "remove_normal", "remove_boss", "remove_mvp" };
	static const int32 fallback[4] = { 0, 3, 10, 20 };
	return tier < 1 || tier > 3 ? 0 : static_cast<int32>(std::clamp<int64>(config_int(MODULE, keys[tier], fallback[tier]), 0, 1000000));
}

/// Nível (1 a 3) de uma carta de verdade; 0 para Selo, encantamento ou outra coisa na vaga.
int32 real_card(t_itemid id) {
	if (id == 0 || (id >= 59901 && id <= 59906))
		return 0;
	const std::shared_ptr<item_data> data = item_db.find(id);
	if (data == nullptr || data->type != IT_CARD || data->subtype != CARD_NORMAL || data->equip == 0)
		return 0;
	const int32 tier = card_tier(id);
	return tier >= 1 && tier <= 3 ? tier : 1;  // carta que nenhum monstro dropa conta como normal
}

/// Equipamento em que a Oficina mexe. As vagas de carta são só as `slots` primeiras.
bool gear_ok(const item& it, const item_data* id) {
	return it.nameid != 0 && it.amount == 1 && id != nullptr && (id->type == IT_WEAPON || id->type == IT_ARMOR) && id->slots > 0
		&& it.identify != 0 && it.expire_time == 0 && it.equipSwitch == 0 && !itemdb_isspecial(it.card[0]);
}

/// Mesmas regras de encaixe do pc_insert_card.
bool fits(const item_data& gear, const item_data& card) {
	if ((gear.equip & card.equip) == 0 || (gear.type == IT_WEAPON && card.equip == EQP_SHIELD))
		return false;
	return !(gear.type == IT_ARMOR && (card.equip & EQP_ACC) && (card.equip & EQP_ACC) != EQP_ACC && (gear.equip & EQP_ACC) != (card.equip & EQP_ACC));
}

/// Equipamento do pedido, conferido por unique_id, item e as quatro cartas. -1 = mudou.
int32 find_gear(map_session_data* sd, std::istringstream& in) {
	uint64 uid = 0;
	t_itemid id = 0;
	std::string cards;
	in >> uid >> id >> cards;
	const int32 i = item_index_by_uid(sd, uid);
	if (in.fail() || i < 0 || !gear_ok(inv(sd, i), sd->inventory_data[i]) || inv(sd, i).nameid != id)
		return -1;
	std::string now;
	for (int32 k = 0; k < MAX_SLOTS; ++k)
		now += (k ? "." : "") + std::to_string(inv(sd, i).card[k]);
	return now == cards && can_reequip(sd, i) ? i : -1;
}

}  // namespace

/// Troca as cartas no próprio item. Vestido, sai e volta para a mesma posição.
void write_cards(map_session_data* sd, int32 i, const std::map<int32, t_itemid>& changes) {
	item& it = inv(sd, i);
	const uint32 equip = it.equip;
	log_pick_pc(sd, LOG_TYPE_OTHER, -1, &it);
	if (equip)
		pc_unequipitem(sd, i, 2 | 4);  // 4 = não derruba a munição
	for (const auto& [slot, card] : changes)
		it.card[slot] = card;
	item_touched(it.unique_id);
	clif_delitem(*sd, i, 1, 3);
	log_pick_pc(sd, LOG_TYPE_OTHER, 1, &it);
	clif_additem(sd, i, 1, 0);
	if (equip && !pc_equipitem(sd, i, equip))
		ShowWarning("Midgard: item %u (CID %u) não voltou para o corpo; ficou na mochila.\n", it.nameid, sd->status.char_id);
}

namespace {

/// Cabe tudo na mochila? (cartas repetidas no mesmo item contam juntas)
bool room_for(map_session_data* sd, const std::vector<t_itemid>& cards) {
	std::map<t_itemid, int32> count;
	for (const t_itemid c : cards)
		++count[c];
	uint32 weight = 0;
	int32 blank = 0;
	for (const auto& [id, n] : count) {
		weight += itemdb_weight(id) * n;
		const char r = pc_checkadditem(sd, id, n);
		if (r == CHKADDITEM_OVERAMOUNT)
			return false;
		blank += 1;  // a pilha existente pode ser de outra variação (vinculada): exige uma vaga
	}
	return sd->weight + weight <= sd->max_weight && pc_inventoryblank(sd) >= blank;
}

void journal(map_session_data* sd, const char* type, const std::string& payload) {
	s_event e;
	e.operation_id = new_operation_id("cards", sd->status.char_id);
	e.event_type = type;
	e.source = MODULE;
	fill_actor(e, sd);
	e.payload = payload;
	value_save(sd, std::move(e));
}
std::string gear_json(const item& it) {
	return "{\"uid\":\"" + std::to_string(it.unique_id) + "\",\"id\":" + std::to_string(it.nameid) + "}";
}

const char* const CHANGED = "err|O item mudou ou não pode ser tirado do corpo agora. Nada foi feito.";
const char* const POOR = "err|Card Essence insuficiente. Nada foi feito.";

std::string insert(map_session_data* sd, std::istringstream& in) {
	const int32 g = find_gear(sd, in);
	int32 slot = -1;
	t_itemid card = 0;
	in >> slot >> card;
	if (g < 0 || in.fail() || slot < 0 || slot >= sd->inventory_data[g]->slots || inv(sd, g).card[slot] != 0)
		return CHANGED;
	int32 c = -1;
	for (int32 i = 0; i < MAX_INVENTORY && c < 0; ++i) {
		const item& it = inv(sd, i);
		if (it.nameid == card && it.amount > 0 && it.bound == 0 && it.expire_time == 0 && sd->inventory_data[i] != nullptr)
			c = i;
	}
	if (c < 0 || real_card(card) == 0)
		return "err|A carta não está mais na mochila. Nada foi feito.";
	if (!fits(*sd->inventory_data[g], *sd->inventory_data[c]))
		return "err|Esta carta não encaixa neste equipamento.";
	if (pc_delitem(sd, c, 1, 0, 0, LOG_TYPE_OTHER) != 0)
		return "err|A carta não está mais na mochila. Nada foi feito.";
	write_cards(sd, g, { { slot, card } });
	journal(sd, "cards.insert", "{\"gear\":" + gear_json(inv(sd, g)) + ",\"slot\":" + std::to_string(slot) + ",\"card\":" + std::to_string(card) + "}");
	return "ok|1";
}

std::string remove(map_session_data* sd, std::istringstream& in) {
	const int32 g = find_gear(sd, in);
	int32 mask = 0;
	int64 price = -1;
	in >> mask >> price;
	if (g < 0 || in.fail())
		return CHANGED;
	std::vector<t_itemid> cards;
	std::map<int32, t_itemid> changes;
	int64 cost = 0;
	std::string json;
	for (int32 k = 0; k < sd->inventory_data[g]->slots && k < MAX_SLOTS; ++k) {
		if (!(mask & (1 << k)))
			continue;
		const t_itemid card = inv(sd, g).card[k];
		const int32 tier = real_card(card);
		if (tier == 0)
			return CHANGED;
		cards.push_back(card);
		changes[k] = 0;
		cost += cost_of(tier);
		json += (json.empty() ? "" : ",") + std::to_string(card);
	}
	if (cards.empty() || mask >> sd->inventory_data[g]->slots || cost != price)
		return CHANGED;
	const int64 balance = pc_readaccountreg(sd, balance_reg());
	if (balance < cost)
		return POOR;
	if (!room_for(sd, cards))
		return "err|Sem espaço ou peso na mochila para as cartas. Nada foi feito.";
	write_cards(sd, g, changes);
	for (const t_itemid card : cards) {
		item it{};
		it.nameid = card;
		it.identify = 1;
		if (pc_additem(sd, &it, 1, LOG_TYPE_OTHER) != ADDITEM_SUCCESS)
			ShowError("Midgard: Oficina de Cartas não devolveu a carta %u (CID %u); está no evento cards.remove.\n", card, sd->status.char_id);
	}
	if (cost > 0)
		pc_setaccountreg(sd, balance_reg(), balance - cost);
	if (cost > 0)
		obs_workshop(*sd, "essence", "cards", "", 1, -static_cast<int64>(cost));
	journal(sd, "cards.remove", "{\"gear\":" + gear_json(inv(sd, g)) + ",\"cards\":[" + json + "],\"cost\":" + std::to_string(cost) + ",\"after\":" + std::to_string(balance - cost) + "}");
	return "ok|1";
}

std::string transfer(map_session_data* sd, std::istringstream& in) {
	const int32 from = find_gear(sd, in);
	int32 slot = -1, slot2 = -1;
	int64 price = -1;
	in >> slot >> price;
	const int32 to = find_gear(sd, in);
	in >> slot2;
	if (from < 0 || to < 0 || from == to || in.fail() || slot < 0 || slot >= sd->inventory_data[from]->slots
		|| slot2 < 0 || slot2 >= sd->inventory_data[to]->slots || inv(sd, to).card[slot2] != 0)
		return CHANGED;
	const t_itemid card = inv(sd, from).card[slot];
	const int32 tier = real_card(card);
	if (tier == 0 || cost_of(tier) != price)
		return CHANGED;
	if (!fits(*sd->inventory_data[to], *itemdb_search(card)))
		return "err|Esta carta não encaixa no outro equipamento. Nada foi feito.";
	const int64 balance = pc_readaccountreg(sd, balance_reg());
	if (balance < price)
		return POOR;
	write_cards(sd, from, { { slot, 0 } });
	write_cards(sd, to, { { slot2, card } });
	if (price > 0)
		pc_setaccountreg(sd, balance_reg(), balance - price);
	if (price > 0)
		obs_workshop(*sd, "essence", "cards", "", 1, -static_cast<int64>(price));
	journal(sd, "cards.move", "{\"from\":" + gear_json(inv(sd, from)) + ",\"to\":" + gear_json(inv(sd, to)) + ",\"card\":" + std::to_string(card)
		+ ",\"cost\":" + std::to_string(price) + ",\"after\":" + std::to_string(balance - price) + "}");
	return "ok|1";
}

std::string list(map_session_data* sd) {
	std::map<t_itemid, int32> album;
	if (!card_album(sd, album))
		return "err|Não consegui ler o álbum de cartas; veja o log do servidor.";
	const std::set<t_itemid> ruled = recycling_ruled(sd);
	std::string gear, cards, autos, locs;
	std::set<t_itemid> checked, located;
	auto mark = [&](t_itemid id) {
		if (checked.insert(id).second && (ruled.count(id) || autoitens_has_rule(sd, id)))
			autos += (autos.empty() ? "" : ",") + std::to_string(id);
	};
	for (int32 i = 0; i < MAX_INVENTORY; ++i) {
		const item& it = inv(sd, i);
		const item_data* id = sd->inventory_data[i];
		if (gear_ok(it, id)) {
			const std::string uid = item_uid(sd, i);
			std::string in_slots, tiers;
			for (int32 k = 0; k < MAX_SLOTS; ++k) {
				const int32 tier = k < id->slots ? real_card(it.card[k]) : 0;
				if (tier > 0) {
					mark(it.card[k]);
					if (located.insert(it.card[k]).second)
						locs += (locs.empty() ? "\"" : ",\"") + std::to_string(it.card[k]) + "\":" + std::to_string(itemdb_search(it.card[k])->equip);
				}
				in_slots += (k ? "," : "") + std::to_string(it.card[k]);
				tiers += (k ? "," : "") + std::to_string(tier);
			}
			gear += (gear.empty() ? "[" : ",[") + std::to_string(i) + ",\"" + uid + "\"," + std::to_string(it.nameid) + "," + std::to_string(id->slots) + ","
				+ std::to_string(it.equip) + (id->type == IT_WEAPON ? ",1," : ",0,") + std::to_string(id->equip) + ",[" + in_slots + "],[" + tiers + "],"
				+ std::to_string(it.refine) + "]";
		} else if (it.nameid != 0 && it.amount > 0 && it.bound == 0 && it.expire_time == 0 && id != nullptr && id->type == IT_CARD) {
			const int32 tier = real_card(it.nameid);
			if (tier == 0)
				continue;
			const auto have = album.find(it.nameid);
			cards += (cards.empty() ? "[" : ",[") + std::to_string(i) + "," + std::to_string(it.nameid) + "," + std::to_string(it.amount) + ","
				+ std::to_string(id->equip) + "," + std::to_string(tier) + ","
				+ std::to_string(card_tier(it.nameid) > 0 ? std::max(0, card_need(tier) - (have != album.end() ? have->second : 0)) : 0) + ",\"" + album_combo_need(sd, it.nameid) + "\"]";
		}
	}
	return "ok|{\"card\":" + std::to_string(pc_readaccountreg(sd, balance_reg())) + ",\"cost\":[" + std::to_string(cost_of(1)) + "," + std::to_string(cost_of(2)) + ","
		+ std::to_string(cost_of(3)) + "],\"gear\":[" + gear + "],\"cards\":[" + cards + "],\"auto\":[" + autos + "],\"locs\":{" + locs + "}}";
}

}  // namespace

int32 cards_ui(const int32 fd, map_session_data* sd, const char* message) {
	if (sd == nullptr || message == nullptr)
		return -1;
	std::istringstream in(message);
	std::string req, verb, out;
	in >> req >> verb;
	if (in.fail() || req.size() > 15 || req.find_first_not_of("0123456789") != std::string::npos)
		return -1;
	if (!enabled(MODULE))
		out = "err|A Oficina de Cartas está desligada. Ligue com @midgard enable cards.";
	else if (!sd->vars_ok || population_engine_is_population_pc(sd->id))
		out = "err|Personagem ainda carregando.";
	else if (verb == "list")
		out = list(sd);
	else if (pc_cant_act(sd) || pc_isdead(sd) || sd->mail.item[0].nameid != 0)
		out = "err|Feche armazém, loja, troca, correio ou conversa com NPC. Nada foi feito.";
	else
		out = verb == "ins" ? insert(sd, in) : verb == "rem" ? remove(sd, in) : verb == "mov" ? transfer(sd, in) : "err|Pedido desconhecido.";
	ui_reply(fd, req.c_str(), out);
	return 0;
}

}  // namespace midgard
