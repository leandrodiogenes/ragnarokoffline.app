// Midgard -- Oficina de Cartas (DEC-12): inserir (grátis), remover e transferir cartas (paga com #MG_CARD).
// Sem sorteio: equipamento e carta sempre sobrevivem. Índices do servidor; o client soma 2.
//   @cardui <req> list
//     -> ok|{"card":saldo,"cost":[normal,miniboss,MVP],
//            "gear":[[idx,"uid",item,slots,equipado em,é arma,locais,[c0..c3],[nível da carta removível por vaga],refino]],
//            "cards":[[idx,item,qtd,locais,nível,faltam no álbum,"combos que ainda pedem a carta"]],"auto":[cartas com regra automática],"locs":{carta inserida: locais}}
//   Nas operações, <eq> = "<uid> <item> <c0.c1.c2.c3>": se algo não bater, nada acontece. Por isso repetir um
//   pedido não cobra nem move duas vezes.
//   @cardui <req> ins <eq> <vaga> <carta>
//   @cardui <req> rem <eq> <máscara de vagas> <custo>
//   @cardui <req> mov <eq> <vaga> <custo> <eq destino> <vaga destino>
// Preços em midgard_config, módulo 'cards': remove_normal, remove_boss, remove_mvp.

#ifndef MIDGARD_CARDS_HPP
#define MIDGARD_CARDS_HPP

#include <map>

#include <common/cbasetypes.hpp>
#include <common/mmo.hpp>

class map_session_data;

namespace midgard {

/// Troca posições de carta no próprio item. Vestido, sai e volta para a mesma posição.
void write_cards(map_session_data* sd, int32 i, const std::map<int32, t_itemid>& changes);
int32 cards_ui(const int32 fd, map_session_data* sd, const char* message);

}  // namespace midgard

#endif  // MIDGARD_CARDS_HPP
