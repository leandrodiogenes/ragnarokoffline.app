// Midgard -- janela Atributos (#104): lê os valores que o rAthena já calculou; não aplica nem guarda nada.
//   @statui <req> get -> ok|{"cap":[12 tetos],"aspd":[teto,antes dos bônus],"aspdmax":0|1,"cast":[DEX*2+INT, total que zera],"hp":n,"sp":n,"el":[ataque,armadura,nível],"size":[P,M,G],"rescap":n,"rows":[["nome",sub,valor,extra]]}
//     Só vêm linhas diferentes de zero. sub = raça, classe, elemento, tamanho, habilidade, monstro, item ou efeito (-1 = não usa).
//     Listas por raça/classe/elemento/tamanho vêm cruas: a janela soma "todos" a cada uma, como a batalha faz.
//     extra = filtro BF_* (bônus condicionais), nível (magia automática) ou % do dano (roubo de HP e SP).
// Depois de um "get", o primeiro recálculo do personagem manda "@@event atributos changed" uma vez; o próximo só sai após outro "get".
//   @statui <req> from <nome> <sub,sub...> <extra> -> ok|[[tipo e_trace,"nome",índice do client,item,[ids],valor]] ou wait| (tente de novo)
//     De onde vem um bônus (#105). Recalcula o personagem uma vez e compara os valores antes e depois de cada origem; nada fica ligado
//     entre um pedido e outro. Valores na unidade crua da linha. Aceita também str..crt, atak, matak, def, mdef, hit, flee, flee2, critical, patk...
//   Pontos, presets, buffs e tempos de conjuração: attributes_edit.hpp.
// Funciona com o Midgard desligado.

#ifndef MIDGARD_ATTRIBUTES_HPP
#define MIDGARD_ATTRIBUTES_HPP

#include <string>

#include <common/cbasetypes.hpp>

class map_session_data;

namespace midgard {

int32 attributes_ui(const int32 fd, map_session_data* sd, const char* message);
/// Chamada no fim do status_calc_bl_, com o personagem já recalculado.
void attributes_changed(map_session_data& sd);

/// Retrato para o "compare" (attributes_edit): {"v":{valores dos pacotes},"data":{o mesmo do get}}.
std::string attributes_snapshot(map_session_data& sd);
void attributes_quiet(bool on);

enum e_trace : int32 { TRACE_NONE, TRACE_ITEM, TRACE_CARD, TRACE_OPTION, TRACE_COMBO, TRACE_REFINE, TRACE_BUFF, TRACE_ALBUM, TRACE_TEMP, TRACE_MIDGARD, TRACE_SKILL, TRACE_PET };
/// Ganchos do status_calc_pc_sub. trace_source: a partir daqui, o que mudar é desta origem. Sem pedido da janela não fazem nada.
void trace_begin(map_session_data& sd);
void trace_source(map_session_data& sd, e_trace kind, int32 index = -1, uint32 id = 0, const char* name = "");
void trace_end(map_session_data& sd);

}  // namespace midgard

#endif  // MIDGARD_ATTRIBUTES_HPP
