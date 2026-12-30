// Dados do jogador que moravam só no navegador (#279, #280): travas e lixo dos itens, painel Organizar e páginas da Kafra.
// O client guarda uma cópia local e acerta as diferenças (Plugins/Ragnarok/ClientData.mjs); aqui é só chave e valor.
//   @cdata <req> get <espaço>                      -> ok|{"chave":"valor",...}
//   @cdata <req> set <espaço> <chave> <valor> ...  -> ok|1      vários pares por pedido
//   @cdata <req> del <espaço> <chave> ...          -> ok|1
// Espaços: marks e area (do personagem), pages, atlas, tips, nomes, carta, cash, usos e viagem (da conta), ceu (do servidor inteiro: todo jogador lê,
// só GM 99 grava ou apaga; o get traz "_gm":"1" ou "0" para a janela saber se libera os controles; épico 63, #957). Chave (até 160 letras) e valor (até 200): letras, números e
// ._-:/%~!*(),#@ ; o resto o client manda com %XX. Até MAX_ROWS chaves por espaço.

#ifndef MIDGARD_CLIENT_DATA_HPP
#define MIDGARD_CLIENT_DATA_HPP

#include <common/cbasetypes.hpp>

class map_session_data;

namespace midgard {

int32 client_data_ui(const int32 fd, map_session_data* sd, const char* message);

}  // namespace midgard

#endif  // MIDGARD_CLIENT_DATA_HPP
