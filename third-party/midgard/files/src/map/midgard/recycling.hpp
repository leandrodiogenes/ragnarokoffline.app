// Midgard -- Central de Reciclagem (DEC-09): equipamento vira Essence Dust, carta vira Card Essence.
// Os materiais ficam na conta (#MG_DUST, #MG_CARD), não na mochila.
// Protocolo da janela (índices do servidor; o client soma 2):
//   @recui <req> list                              -> ok|{token, saldos, itens, protegidos}
//   @recui <req> sel <token> <idx>[:<qtd>],...     -> ok|<linhas escolhidas até agora>
//   @recui <req> go <token> <linhas> <dust> <card> -> ok|{...}; recusa se a prévia não bater
//
// Automática (DEC-10), desligada por padrão, por personagem. O client chama a cada 8 s, como o Auto Sell,
// e tira da lista o que está travado (só ele conhece as travas):
//   @recui <req> auto get | set <0|1> <nível máx.> <cartas 0|1> | keep <item> <0|1> -> ok|{ajustes, prévia, histórico}
//   @recui <req> auto list   -> ok|{"token":"a...","items":[[idx, item, ganho, carta, qtd]]}; depois sel e go
// Só entra equipamento cujo drop o servidor viu, com o unique_id e o estado idênticos aos do drop. Se mudou
// (Oficina, refino, equipado, armazém...), sai para sempre. Essa memória some ao reiniciar o servidor.
// Números em midgard_config, módulo 'recycling' (ver recycling.cpp).

#ifndef MIDGARD_RECYCLING_HPP
#define MIDGARD_RECYCLING_HPP

#include <string>

#include <common/cbasetypes.hpp>

struct item;
class map_session_data;

namespace midgard {

int32 recycling_ui(const int32 fd, map_session_data* sd, const char* message);
/// Equipamento acabou de nascer na mochila (item_born).
void recycling_born(map_session_data* sd, const item& it, const std::string& origin, int32 ref, const std::string& detail);
/// Todo movimento de item do jogador (log_pick_pc). `drop` = veio de monstro.
void recycling_moved(const map_session_data& sd, int32 amount, const item& it, bool drop);
void recycling_final();

}  // namespace midgard

#endif  // MIDGARD_RECYCLING_HPP
