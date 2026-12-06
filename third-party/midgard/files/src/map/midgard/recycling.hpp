// Midgard -- Central de Reciclagem (DEC-09): equipamento vira Essence Dust, carta vira Card Essence.
// Só manual. Os materiais ficam na conta (#MG_DUST, #MG_CARD), não na mochila.
// Protocolo da janela (índices do servidor; o client soma 2):
//   @recui <req> list                              -> ok|{token, saldos, itens, protegidos}
//   @recui <req> sel <token> <idx>[:<qtd>],...     -> ok|<linhas escolhidas até agora>
//   @recui <req> go <token> <linhas> <dust> <card> -> ok|{...}; recusa se a prévia não bater
// Números em midgard_config, módulo 'recycling' (ver recycling.cpp).

#ifndef MIDGARD_RECYCLING_HPP
#define MIDGARD_RECYCLING_HPP

#include <common/cbasetypes.hpp>

class map_session_data;

namespace midgard {

int32 recycling_ui(const int32 fd, map_session_data* sd, const char* message);
void recycling_final();

}  // namespace midgard

#endif  // MIDGARD_RECYCLING_HPP
