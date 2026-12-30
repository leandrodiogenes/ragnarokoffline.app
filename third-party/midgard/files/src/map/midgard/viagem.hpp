// Midgard -- Viagem (épico 102, #1713): pontos com a célula gravada, ida e volta ao farm e os últimos lugares.
// Os pontos (nome, mapa, célula, tecla, grupo, ordem) e a casa são da conta e moram no @cdata, espaço `viagem`; aqui ficam a viagem e o rastro.
//
// Rastro: ao trocar de mapa por qualquer meio (viagem, @warp, @go, asa, portal, morte), o pc_setpos grava a célula em que você estava.
// É de quem tem a conexão e da conta principal: trocar de personagem do grupo não perde o farm, e membro sem client não suja a lista.
// Instância não entra. O "farm" da volta é o último mapa com monstros de que você saiu; cidade nunca vira farm.
//
// Pedidos (@viagui <req> ...):
//   estado [mapa,mapa,...]  -> ok|{"m":["mapa",x,y,caça],"l":["mapa",x,y,segundos,bot]|null,"t":[["mapa",x,y,segundos,caça]],"s":["mapa",x,y],
//                               "g":[[id,"nome","#cor"]],"d":[["mapa",largura,altura,caça,existe]]}
//        m: onde você está; l: o farm da volta (bot 1 = o Auto Caça estava ligado ao sair); t: últimos lugares; s: ponto de save;
//        g: grupos do Atlas; d: medidas dos mapas pedidos e dos citados na resposta
//   ir <mapa> <x> <y> <0|1>     teleporta para a célula. 1 = "onde parei": a do rastro vale antes da gravada. 0 0 = sem célula (entrada aleatória)
//   volta <mapa|-> <x> <y> <0|1>  ida e volta: num mapa com monstros vai para a casa do pedido ("-" = ponto de save); fora, volta ao farm
//        -> ok|casa|<mapa>|<x>|<y>|0  ou  ok|farm|<mapa>|<x>|<y>|<bot>
//   perto <mapa> <x> <y>        -> ok|<x>|<y>: a célula livre mais próxima, longe de portal
// A resposta do ir e do volta sai antes da troca de mapa. Checagens iguais às do Atlas. Módulo 'viagem', ligado por padrão.
// Tabela midgard_viagem_rastro (schema 66).

#ifndef MIDGARD_VIAGEM_HPP
#define MIDGARD_VIAGEM_HPP

#include <common/cbasetypes.hpp>

class map_session_data;

namespace midgard {

int32 viagem_ui(const int32 fd, map_session_data* sd, const char* message);
/// pc_setpos, com o personagem ainda no mapa antigo: guarda a célula dele.
void viagem_saindo(map_session_data& sd);

}  // namespace midgard

#endif  // MIDGARD_VIAGEM_HPP
