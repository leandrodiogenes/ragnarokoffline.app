// Slots por depósito da Kafra: limite configurável até MAX_STORAGE (5000). Doc: ro-source/MOCHILA-PROJECT.md.
#pragma once

#include <common/cbasetypes.hpp>

class map_session_data;
struct s_storage;

namespace inventario {

/// Aplica o limite configurado (midgard_config kafra.slots) a uma página recém-carregada.
/// Nunca fica abaixo do último slot ocupado: baixar o limite não prende item.
void kafra_limit(s_storage* stor);

/// @kafraslots [n]: mostra ou (GM 99) muda o limite de todas as páginas, na hora.
int32 kafra_slots(const int32 fd, map_session_data* sd, const char* message);

}  // namespace inventario
