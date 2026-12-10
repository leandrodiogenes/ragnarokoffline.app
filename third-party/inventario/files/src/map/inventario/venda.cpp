// Venda de bolso (#170) e venda direto da Kafra (#171).
//
// Mesmas regras do npc_selllist do rAthena (loja comum, NPCTYPE_SHOP), sem exigir
// um NPC por perto:
//   - pc_can_sell_item (favorito, aluguel, vinculado, NoSell, ovo chocado, troca rápida...);
//   - preço = pc_modifysellvalue(value_sell) (Overcharge); aluguel vale 0 com rental_item_novalue;
//   - zeny com teto MAX_ZENY, log LOG_TYPE_NPC e o bônus de exp do shop_exp.
// Na Kafra vale o depósito ABERTO (principal = storage_flag 1, página = 3); o item sai
// do depósito sem passar pela mochila, então peso e vagas não importam.
//
// Pedidos (o cliente manda o req = número do pedido):
//   @vendaui <req> lista inv|kafra
//       ok|{"z":<zeny>,"src":"inv|kafra","sid":<depósito>,"flag":<storage_flag>,"seen":<itens vistos>,
//          "it":[[índice, preço com bônus, id, qtd, identificado, refino, c1..c4, preço base], ...]}
//   @vendaui <req> vender inv|kafra <sid> <índice>:<qtd>:<id do item>,...
//       ok|{"n":<itens>,"q":<unidades>,"z":<zeny ganho>,"zeny":<zeny agora>}
//   pacote nativo CZ_PC_SELL_ITEMLIST (#196), o caminho da janela: {0xFFFF, sid + 2}, {índice, qtd}...
//       a lista acima arma a venda (origem, sid e o id do item em cada índice); a resposta vai
//       como @@event vendaui ok|{...} ou err|<texto>.
//       NUNCA mandar listas longas como comando de chat: o rAthena descarta em silêncio
//       mensagem de chat acima de 254 caracteres (CHAT_SIZE_MAX), e o pedido morria em timeout.
// Índices do cliente: mochila = servidor + 2; Kafra = servidor + 1.
// sid = depósito aberto (0 = principal, N = página storage_N; -1 = mochila). Se a
// página trocou ou o item do índice não é mais o mesmo id, nada é vendido.
#include "venda.hpp"

#include <algorithm>
#include <cstdlib>
#include <sstream>
#include <string>
#include <unordered_map>
#include <vector>

#include <common/showmsg.hpp>
#include <common/utils.hpp>
#include "../battle.hpp"
#include "../clif.hpp"
#include "../itemdb.hpp"
#include "../log.hpp"
#include "../intif.hpp"
#include "../npc.hpp"
#include "../packets.hpp"
#include "../pc.hpp"
#include "../pet.hpp"
#include "../skill.hpp"
#include "../storage.hpp"

namespace inventario {
namespace {

/// Venda armada pela última `lista` de cada personagem (#196): origem, depósito e o id do
/// item em cada índice do cliente. O pacote nativo só traz índice e quantidade.
struct Armed {
	bool kafra = false;
	int32 sid = -1;
	std::unordered_map<int32, t_itemid> ids;
};
std::unordered_map<int32, Armed> armed;  // char_id -> venda armada

struct Want {
	int32 idx;        // índice do servidor
	int32 amount;
	t_itemid nameid;  // id esperado naquele índice
};

void reply(const int32 fd, const std::string& req, const std::string& payload) {
	if (fd == 0) {
		ShowInfo("vendaui: %s\n", payload.c_str());
		return;
	}
	constexpr size_t CHUNK = 180;
	const size_t parts = std::max<size_t>(1, (payload.size() + CHUNK - 1) / CHUNK);
	for (size_t i = 0; i < parts; ++i)
		clif_displaymessage(fd, ("@@reply " + req + " " + std::to_string(i + 1) + "/" + std::to_string(parts) + " "
			+ payload.substr(i * CHUNK, CHUNK)).c_str());
}

/// Id do depósito aberto: 0 principal, N página (stor_id), -1 nenhum.
int32 storage_sid(map_session_data* sd) {
	if (sd->state.storage_flag == 1)
		return 0;
	if (sd->state.storage_flag == 3)
		return sd->premiumStorage.stor_id;
	return -1;
}

/// Depósito aberto agora (principal ou página) ou nullptr.
s_storage* open_storage(map_session_data* sd) {
	if (sd->state.storage_flag == 1)
		return &sd->storage;
	if (sd->state.storage_flag == 3)
		return &sd->premiumStorage;
	return nullptr;
}

/// Preço unitário de venda ao NPC, ou -1 se o item não pode ser vendido.
/// Item do depósito para a checagem de venda. As tabelas storage_N não têm `favorite` nem
/// `equip_switch` e o char-server não preenche esses campos ao carregar uma página extra:
/// chegam com lixo e o pc_can_sell_item recusava TODOS os itens das páginas 2+. No depósito
/// eles (e `equip`) não têm sentido, então zeramos numa cópia.
item storage_view(const item& it) {
	item copy = it;
	copy.favorite = 0;
	copy.equipSwitch = 0;
	copy.equip = 0;
	return copy;
}

int32 unit_price(map_session_data* sd, const item& it0, const item_data* data, bool from_storage = false) {
	const item it = from_storage ? storage_view(it0) : it0;
	if (it.nameid == 0 || data == nullptr || it.amount <= 0)
		return -1;
	if (!pc_can_sell_item(sd, &it, NPCTYPE_SHOP))
		return -1;
	if (battle_config.rental_item_novalue && it.expire_time)
		return 0;
	if (data->value_sell < 0)
		return -1;
	return pc_modifysellvalue(sd, data->value_sell);
}

const char* busy(map_session_data* sd) {
	if (sd->state.trading)
		return "Termine a troca antes de vender.";
	if (sd->state.vending || sd->state.buyingstore)
		return "Feche a sua loja antes de vender.";
	if (pc_isdead(sd))
		return "Não dá para vender morto.";
	return nullptr;
}

std::string list(map_session_data* sd, const std::string& src) {
	std::string rows;
	int32 seen = 0, kept = 0;
	Armed arm;
	arm.kafra = src != "inv";
	// [índice do cliente, preço com bônus, id, qtd, identificado, refino, c1, c2, c3, c4, preço base]
	auto add = [&](int32 idx, int32 price, const item& it, const item_data* data) {
		rows += (kept ? ",[" : "[") + std::to_string(idx) + "," + std::to_string(price) + "," + std::to_string(it.nameid) + ","
			+ std::to_string(it.amount) + "," + std::to_string(it.identify) + "," + std::to_string(it.refine);
		for (int32 c = 0; c < 4; c++)
			rows += "," + std::to_string(it.card[c]);
		rows += "," + std::to_string(data ? static_cast<int64>(data->value_sell) : 0) + "]";
		arm.ids[idx] = it.nameid;
		kept++;
	};
	if (src == "inv") {
		for (int32 i = 0; i < MAX_INVENTORY; i++) {
			const item& it = sd->inventory.u.items_inventory[i];
			if (it.nameid == 0)
				continue;
			seen++;
			const int32 price = unit_price(sd, it, sd->inventory_data[i]);
			if (price >= 0)
				add(i + 2, price, it, sd->inventory_data[i]);
		}
	} else {
		s_storage* stor = open_storage(sd);
		if (stor == nullptr)
			return "err|Abra a Kafra antes.";
		for (int32 i = 0; i < MAX_STORAGE; i++) {
			const item& it = stor->u.items_storage[i];
			if (it.nameid == 0)
				continue;
			seen++;
			const item_data* data = itemdb_search(it.nameid);
			const int32 price = unit_price(sd, it, data, true);
			if (price >= 0)
				add(i + 1, price, it, data);
		}
	}
	arm.sid = arm.kafra ? storage_sid(sd) : -1;
	armed[sd->status.char_id] = std::move(arm);
	ShowInfo("vendaui lista %s: AID %d flag %d sid %d premium(stor_id %d, amount %d, max %d) storage(amount %d) vistos %d vendaveis %d\n",
		src.c_str(), sd->status.account_id, sd->state.storage_flag, storage_sid(sd), sd->premiumStorage.stor_id,
		sd->premiumStorage.amount, sd->premiumStorage.max_amount, sd->storage.amount, seen, kept);
	return "ok|{\"z\":" + std::to_string(sd->status.zeny) + ",\"src\":\"" + src + "\",\"sid\":"
		+ std::to_string(src == "inv" ? -1 : storage_sid(sd)) + ",\"flag\":" + std::to_string(sd->state.storage_flag)
		+ ",\"pid\":" + std::to_string(sd->premiumStorage.stor_id) + ",\"pamount\":" + std::to_string(sd->premiumStorage.amount)
		+ ",\"seen\":" + std::to_string(seen) + ",\"it\":[" + rows + "]}";
}

/// Junta índices repetidos e descarta quantidades <= 0.
void add_want(std::vector<Want>& want, int32 idx, int32 amount, t_itemid nameid) {
	if (amount <= 0)
		return;
	auto hit = std::find_if(want.begin(), want.end(), [idx](const Want& w) { return w.idx == idx; });
	if (hit != want.end())
		hit->amount += amount;
	else
		want.push_back({ idx, amount, nameid });
}

std::string sell_core(map_session_data* sd, bool kafra, int32 sid, const std::vector<Want>& want);

/// Caminho antigo (texto): só para listas curtas; a janela usa o pacote nativo (#196).
std::string sell(map_session_data* sd, const std::string& src, int32 sid, const std::string& spec) {
	const bool kafra = src == "kafra";
	// <índice>:<qtd>:<id>,... (índices repetidos somam)
	std::vector<Want> want;
	std::istringstream in(spec);
	std::string part;
	while (std::getline(in, part, ',')) {
		const size_t colon = part.find(':');
		if (colon == std::string::npos)
			return "err|Pedido inválido.";
		const size_t colon2 = part.find(':', colon + 1);
		if (colon2 == std::string::npos)
			return "err|Pedido inválido.";
		const int32 idx = std::atoi(part.substr(0, colon).c_str()) - (kafra ? 1 : 2);
		const int32 amount = std::atoi(part.substr(colon + 1, colon2 - colon - 1).c_str());
		const t_itemid nameid = static_cast<t_itemid>(std::strtoul(part.substr(colon2 + 1).c_str(), nullptr, 10));
		add_want(want, idx, amount, nameid);
	}
	return sell_core(sd, kafra, sid, want);
}

std::string sell_core(map_session_data* sd, bool kafra, int32 sid, const std::vector<Want>& want) {
	if (const char* why = busy(sd))
		return std::string("err|") + why;
	s_storage* stor = nullptr;
	if (kafra) {
		if ((stor = open_storage(sd)) == nullptr)
			return "err|A Kafra fechou; abra de novo.";
		if (storage_sid(sd) != sid)
			return "err|A página da Kafra mudou; reabra a venda.";
	}
	if (want.empty())
		return "err|Nada para vender.";

	// confere tudo antes de apagar qualquer coisa
	double z = 0;
	int32 units = 0;
	for (const auto& [idx, amount, nameid] : want) {
		const item* it;
		const item_data* data;
		if (stor) {
			if (idx < 0 || idx >= MAX_STORAGE)
				return "err|Item não está mais na Kafra.";
			it = &stor->u.items_storage[idx];
			data = it->nameid ? itemdb_search(it->nameid) : nullptr;
		} else {
			if (idx < 0 || idx >= MAX_INVENTORY)
				return "err|Item não está mais na mochila.";
			it = &sd->inventory.u.items_inventory[idx];
			data = sd->inventory_data[idx];
		}
		if (it->nameid == 0 || it->nameid != nameid || it->amount < amount)
			return "err|Os itens mudaram; reabra a venda.";
		const int32 price = unit_price(sd, *it, data, stor != nullptr);
		if (price < 0)
			return "err|Um dos itens não pode ser vendido.";
		z += static_cast<double>(price) * amount;
		units += amount;
	}

	for (const auto& [idx, amount, nameid] : want) {
		if (stor) {
			item copy = stor->u.items_storage[idx];
			copy.amount = amount;
			log_pick_pc(sd, LOG_TYPE_NPC, -amount, &copy);
			if (storage_delitem(sd, stor, idx, amount))
				return "err|Falha ao tirar o item da Kafra.";
		} else {
			item& it = sd->inventory.u.items_inventory[idx];
			if (sd->inventory_data[idx]->type == IT_PETEGG && it.card[0] == CARD0_PET && pet_db_search(it.nameid, PET_EGG))
				intif_delete_petdata(MakeDWord(it.card[1], it.card[2]));
			if (pc_delitem(sd, idx, amount, 0, 6, LOG_TYPE_NPC))
				return "err|Falha ao tirar o item da mochila.";
		}
	}
	if (stor)
		stor->dirty = true;

	if (z > MAX_ZENY)
		z = MAX_ZENY;
	pc_getzeny(sd, static_cast<int32>(z), LOG_TYPE_NPC);

	// mesmo bônus de exp do npc_selllist (shop_exp + Overcharge)
	int32 skill;
	if (battle_config.shop_exp > 0 && z > 0 && (skill = pc_checkskill(sd, MC_OVERCHARGE)) > 0) {
		const uint16 sk_idx = skill_get_index(MC_OVERCHARGE);
		if (sd->status.skill[sk_idx].flag >= SKILL_FLAG_REPLACED_LV_0)
			skill = sd->status.skill[sk_idx].flag - SKILL_FLAG_REPLACED_LV_0;
		if (skill > 0) {
			double exp = z * static_cast<double>(skill) * static_cast<double>(battle_config.shop_exp) / 10000.;
			pc_gainexp(sd, nullptr, 0, static_cast<t_exp>(exp < 1 ? 1 : exp), 0);
		}
	}

	return "ok|{\"n\":" + std::to_string(want.size()) + ",\"q\":" + std::to_string(units) + ",\"z\":"
		+ std::to_string(static_cast<int64>(z)) + ",\"zeny\":" + std::to_string(sd->status.zeny) + "}";
}

}  // namespace

bool venda_pacote(map_session_data* sd, int32 n, const PACKET_CZ_PC_SELL_ITEMLIST_sub* list) {
	if (sd == nullptr || n < 1 || list[0].index != 0xFFFF)
		return false;
	const bool kafra = list[0].amount >= 2;
	const int32 sid = static_cast<int32>(list[0].amount) - 2;
	std::string out;
	auto arm = armed.find(sd->status.char_id);
	if (!sd->state.active || !sd->vars_ok)
		out = "err|Personagem ainda carregando.";
	else if (arm == armed.end() || arm->second.kafra != kafra || arm->second.sid != sid)
		out = "err|A lista mudou; reabra a venda.";
	else {
		std::vector<Want> want;
		for (int32 i = 1; i < n && out.empty(); i++) {
			auto id = arm->second.ids.find(list[i].index);
			if (id == arm->second.ids.end())
				out = "err|Os itens mudaram; reabra a venda.";
			else
				add_want(want, list[i].index - (kafra ? 1 : 2), list[i].amount, id->second);
		}
		if (out.empty())
			out = sell_core(sd, kafra, sid, want);
	}
	ShowInfo("vendaui pacote: AID %d %s sid %d entradas %d -> %.60s\n", sd->status.account_id,
		kafra ? "kafra" : "inv", sid, n - 1, out.c_str());
	clif_displaymessage(sd->fd, ("@@event vendaui " + out).c_str());
	return true;
}

int32 venda_ui(const int32 fd, map_session_data* sd, const char* message) {
	if (sd == nullptr || message == nullptr)
		return -1;
	std::istringstream in(message);
	std::string req, verb, src, spec;
	int32 sid = -1;
	in >> req >> verb >> src;
	if (verb == "vender")
		in >> sid >> spec;
	if (in.fail() && src.empty())
		return -1;
	if (req.empty() || req.size() > 15 || req.find_first_not_of("0123456789") != std::string::npos)
		return -1;
	std::string out;
	if (src != "inv" && src != "kafra")
		out = "err|Origem inválida.";
	else if (!sd->state.active || !sd->vars_ok)
		out = "err|Personagem ainda carregando.";
	else if (verb == "lista")
		out = list(sd, src);
	else if (verb == "vender")
		out = sell(sd, src, sid, spec);
	else
		out = "err|Pedido desconhecido.";
	reply(fd, req, out);
	return 0;
}

}  // namespace inventario
