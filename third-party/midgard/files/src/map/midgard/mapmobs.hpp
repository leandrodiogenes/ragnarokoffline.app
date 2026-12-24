// Midgard -- Monstros do mapa (#1055, épico 67): ver, mudar, pôr e tirar onde nasce cada monstro, no mapa em que o GM está. Regra: DEC-50.
//
// Comando da janela: @mapmobui <req> <verbo> ..., só GM 99. Resposta "ok|{json}" ou "err|motivo".
//   aqui                       o mapa em que o personagem está
//   salvar <mapa> <rev> <texto|->   grava o mapa inteiro ("-" = tudo como no jogo) e aplica na hora; `rev` = o que a janela tinha lido
//   mob <id>                   ficha curta de um monstro que ainda não está no mapa
//   ir <x> <y>                 leva o GM até lá
//   -> {"map","rev","por","w","h","walk","free","max","x","y","mobs":{id:[nível,EXP base,EXP classe,tipo 0 comum|1 chefe|2 MVP,planta 0|1,criado 0|1]},
//       "rows":[[chave,monstro,quantos,x,y,raio x,raio y,segundos,estado,original]]}
//      estado: 0 do jogo, 1 mudado, 2 tirado, 3 posto aqui, 4 MVP (só leitura: relógio das Caçadas), 5 do Editor de monstros (só leitura)
//      original: [quantos,x,y,raio x,raio y,segundos], ou 0. x = -1: nasce no mapa todo. walk = células onde dá para andar; free = linhas que ainda cabem.
//
// Texto de um mapa, itens separados por ";" (só o que difere do jogo):
//   e<chave>=<quantos|->,<lugar|->,<segundos|->   linha do jogo mudada; "-" = como no jogo
//   r<chave>                                      linha do jogo tirada
//   a<n>=<monstro>,<quantos>,<lugar>,<segundos>   posta aqui
//   lugar: "m" (mapa todo) ou "x.y.raio"
// Chave de uma linha do jogo: "monstro:x:y:xs:ys:tempo1:tempo2:n", como o servidor a leu (n = ordem entre as iguais). Se uma atualização do
// rAthena mudar a linha, a mudança perde o alvo: fica no banco, sem efeito, e vale a linha nova.
//
// Aplicar: a mesma linha (spawn_data) do moblist é mudada no lugar. Mudou só a quantidade: entram ou saem só os que faltam ou sobram. As postas
// aqui têm "midgard/mapmobs" no filepath. Um timer confere os mapas mudados: depois do boot e do @reloadscript as linhas voltam a ser as do jogo e
// recebem tudo de novo.
// Caçadas (#1055): $@mgm_map$[] e $@mgm_mobs$[] ("id:quantos,...") levam os monstros de agora dos mapas mudados, e cacadas_ctrl::OnMapaMobs
// refaz a linha deles no sorteio: caçada nova não pede monstro que saiu do mapa.
#pragma once

#include <string>

#include <common/cbasetypes.hpp>

class map_session_data;

namespace midgard {

void mapmobs_init();
void mapmobs_final();
/// @reloadscript esvaziou os mapas (mob_clear_spawninfo): as linhas conhecidas não existem mais.
void mapmobs_reset();
/// @mapmobui (janela Monstros do mapa).
int32 mapmobs_ui(int32 fd, map_session_data* sd, const char* message);
/// Põe o que está gravado nos mapas que ainda não receberam. Devolve quantas linhas mudaram (o timer chama a cada 3 s).
int32 mapmobs_step();
/// Soma `delta` ao total do monstro naquele mapa (Bestiário, Atlas, Álbum: mob_spawn_data). Também do mobnovo.
void mapmobs_count(uint32 mob, uint16 mapindex, int32 delta);

}  // namespace midgard
