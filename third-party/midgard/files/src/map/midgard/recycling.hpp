// Midgard -- Central de Reciclagem (DEC-09): equipamento vira Essence Dust, carta vira Card Essence.
// Os materiais ficam na conta (#MG_DUST, #MG_CARD), não na mochila.
// Protocolo da janela (índices do servidor; o client soma 2):
//   @recui <req> list                              -> ok|{token, saldos, itens, protegidos}
//   @recui <req> sel <token> <idx>[:<qtd>],...     -> ok|<linhas escolhidas até agora>
//   @recui <req> go <token> <linhas> <dust> <card> -> ok|{...}; recusa se a prévia não bater
//
// Automática (DEC-10), desligada por padrão, por personagem. Regras por item no formato do Auto Sell: recicla
// quando houver mais que <gatilho>, mantendo <manter>. Escopo 2 = personagem, 1 = conta.
// O client chama a cada 8 s; ele conta as cópias e tira as travadas (só ele conhece as travas):
//   @recui <req> auto get | on <0|1> | set <item> <gatilho> <manter> <ativa> <com afixos> <escopo> | del <item>
//                            -> ok|{"on","rules":[[item,gatilho,manter,ativa,afixos,escopo,tem regra no Auto Sell/Store]],"log"}
//   @recui <req> auto list   -> ok|{"token":"a...","items":[[idx, item, ganho, carta, qtd possível]],
//                               "touched":[idx alterados no lugar]}; depois sel e go
// Nunca entra: protegido, refinado, quebrado, com regra no Auto Sell/Store, sem origem válida, ou equipamento já
// alterado no lugar (Oficina, Selo...: `midgard_item_touched`), que pode estar sem afixo só por um momento.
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
