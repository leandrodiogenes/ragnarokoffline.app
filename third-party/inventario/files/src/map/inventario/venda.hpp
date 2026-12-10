// Venda de bolso (#170) e venda direto da Kafra (#171).
// Comando @vendaui <req> <verbo> ...: responde com @@reply <req> i/n ok|<json> ou err|<texto>.
#pragma once

#include <common/cbasetypes.hpp>

class map_session_data;

namespace inventario {

int32 venda_ui(const int32 fd, map_session_data* sd, const char* message);

}  // namespace inventario
