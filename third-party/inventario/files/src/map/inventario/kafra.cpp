// Slots por página da Kafra (@kafraslots). Contrato em kafra.hpp.
#include "kafra.hpp"

#include <algorithm>
#include <cstdlib>
#include <string>

#include <common/mmo.hpp>
#include "../clif.hpp"
#include "../map.hpp"
#include "../midgard/midgard.hpp"
#include "../pc.hpp"
#include "../population_engine.hpp"

namespace inventario {
namespace {

constexpr int32 GM_LEVEL = 99;
constexpr int32 MIN_SLOTS = 100, DEFAULT_SLOTS = 2000;  // teto: MAX_STORAGE

int32 limit() {
	return static_cast<int32>(std::clamp<int64>(midgard::config_int("kafra", "slots", DEFAULT_SLOTS), MIN_SLOTS, MAX_STORAGE));
}

int32 refresh(map_session_data* sd, va_list) {
	if (population_engine_is_population_pc(sd->id))
		return 0;
	kafra_limit(&sd->storage);
	kafra_limit(&sd->premiumStorage);
	if (sd->state.storage_flag == 1)
		clif_updatestorageamount(*sd, sd->storage.amount, sd->storage.max_amount);
	else if (sd->state.storage_flag == 3)
		clif_updatestorageamount(*sd, sd->premiumStorage.amount, sd->premiumStorage.max_amount);
	return 1;
}

}  // namespace

void kafra_limit(s_storage* stor) {
	if (stor == nullptr || stor->max_amount == 0)  // ainda não carregada
		return;
	int32 used = 0;
	for (int32 i = 0; i < MAX_STORAGE; ++i)
		if (stor->u.items_storage[i].nameid != 0)
			used = i + 1;
	stor->max_amount = static_cast<uint16>(std::max(limit(), used));
}

int32 kafra_slots(const int32 fd, map_session_data* sd, const char* message) {
	if (sd == nullptr)
		return -1;
	if (message != nullptr && message[0] != '\0') {
		if (pc_get_group_level(sd) < GM_LEVEL) {
			clif_displaymessage(fd, "Só GM pode mudar os slots da Kafra.");
			return -1;
		}
		char* end = nullptr;
		const long n = std::strtol(message, &end, 10);
		if (end == message || *end != '\0' || n < MIN_SLOTS || n > MAX_STORAGE) {
			clif_displaymessage(fd, ("Slots da Kafra: use de " + std::to_string(MIN_SLOTS) + " a " + std::to_string(MAX_STORAGE) + ".").c_str());
			return -1;
		}
		if (!midgard::set_config_int("kafra", "slots", n, sd->status.name)) {
			clif_displaymessage(fd, "Não consegui gravar os slots da Kafra.");
			return -1;
		}
		map_foreachpc(refresh);
	}
	clif_displaymessage(fd, ("Kafra: " + std::to_string(limit()) + " slots por depósito (máximo " + std::to_string(MAX_STORAGE) + ").").c_str());
	return 0;
}

}  // namespace inventario
