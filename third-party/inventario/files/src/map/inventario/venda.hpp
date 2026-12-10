// Venda de bolso (#170) e venda direto da Kafra (#171).
// Comando @vendaui <req> <verbo> ...: responde com @@reply <req> i/n ok|<json> ou err|<texto>.
#pragma once

#include <common/cbasetypes.hpp>

class map_session_data;
struct PACKET_CZ_PC_SELL_ITEMLIST_sub;

namespace inventario {

int32 venda_ui(const int32 fd, map_session_data* sd, const char* message);

/// #196: venda de bolso/Kafra pelo pacote nativo CZ_PC_SELL_ITEMLIST (um envio só).
/// A 1ª entrada é a marca {índice 0xFFFF, qtd = sid + 2} (mochila = 1, Kafra principal = 2,
/// página N = N + 2). Devolve false se o pacote não é de venda de bolso (segue o fluxo do NPC).
bool venda_pacote(map_session_data* sd, int32 n, const PACKET_CZ_PC_SELL_ITEMLIST_sub* list);

}  // namespace inventario
