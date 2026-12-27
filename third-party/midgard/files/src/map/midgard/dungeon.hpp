// Midgard -- Dungeons (épico 86, #1413): a janela única das instâncias oficiais, no lugar da Memorial Dungeon do jogo.
// A tabela (entradas, esperas, requisitos, chefes) sai de ro-source/docs/dungeons/gerar.py: o client faz a conta de "Pronta" com o que o
// servidor responde aqui. Nada é gravado; sem módulo, config ou schema.
//
// Protocolo (@dungui <req> <verbo>; ok|JSON ou err|texto):
//   estado <quests|-> <variáveis|-> <itens|->   (listas com vírgula)
//        -> {"lv":nível,"jb":nível de classe,"cls":classe,"now":hora do servidor (epoch),"wd":dia da semana (0 domingo),
//            "pt":[gente no grupo (party), você é o líder 0|1],          0 = sem grupo
//            "q":[[quest,estado 0 inativa|1 andamento|2 feita,segundos que faltam]],   só as que o personagem tem
//            "v":{"variável":valor},                                     só as diferentes de 0
//            "i":{"item":quantos na Mochila},                            só os que tem
//            "in":null | {"id":instância,"in":você está dentro 0|1,"keep":segundos até acabar,"idle":segundos para entrar (0 = tem gente dentro),
//                         "wait":1 ainda na fila,"end":1 você pode encerrar}}
//   ir <instância> [n]   teleporta para perto do NPC de entrada (n = 0) ou de quem resolve o que falta (n do gerar.py). Só os pontos da tabela;
//                        vale também para mapa que não aceita teleporte (o NPC confere os requisitos dele). A resposta sai antes da troca de mapa.
//   direto <instância>   (#1423) abre e entra sem falar com o NPC, só o líder e só as da DUNGEON_DIRETAS (gerar.py, campo dir). Dá as quests que ele daria.
//   nossas, entrar, sair, repetir, vivo   as dungeons próprias: dungeon_motor.hpp
//   encerrar             fecha a instância do grupo (só o líder), como o botão da Memorial Dungeon
#ifndef MIDGARD_DUNGEON_HPP
#define MIDGARD_DUNGEON_HPP

#include <common/cbasetypes.hpp>

class map_session_data;

namespace midgard {

int32 dungeon_ui(int32 fd, map_session_data* sd, const char* message);

}  // namespace midgard

#endif  // MIDGARD_DUNGEON_HPP
