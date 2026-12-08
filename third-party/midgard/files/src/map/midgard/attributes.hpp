// Midgard -- janela Atributos (#104): lê os valores que o rAthena já calculou; não aplica nem guarda nada.
//   @statui <req> get -> ok|{"cap":[12 tetos],"aspdmax":0|1,"cast":[DEX*2+INT, total que zera],"hp":n,"sp":n,"el":[ataque,armadura,nível],"size":[P,M,G],"rescap":n,"rows":[["nome",sub,valor,extra]]}
//     Só vêm linhas diferentes de zero. sub = raça, classe, elemento, tamanho, habilidade, monstro, item ou efeito (-1 = não usa).
//     Listas por raça/classe/elemento/tamanho vêm cruas: a janela soma "todos" a cada uma, como a batalha faz.
//     extra = filtro BF_* (bônus condicionais), nível (magia automática) ou % do dano (roubo de HP e SP).
// Depois de um "get", o primeiro recálculo do personagem manda "@@event atributos changed" uma vez; o próximo só sai após outro "get".
// Funciona com o Midgard desligado.

#ifndef MIDGARD_ATTRIBUTES_HPP
#define MIDGARD_ATTRIBUTES_HPP

#include <common/cbasetypes.hpp>

class map_session_data;

namespace midgard {

int32 attributes_ui(const int32 fd, map_session_data* sd, const char* message);
/// Chamada no fim do status_calc_bl_, com o personagem já recalculado.
void attributes_changed(map_session_data& sd);

}  // namespace midgard

#endif  // MIDGARD_ATTRIBUTES_HPP
