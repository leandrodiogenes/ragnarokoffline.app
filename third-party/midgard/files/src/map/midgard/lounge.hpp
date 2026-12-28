// Midgard -- lounge do Grupo (épico 95, #1565 a #1567): onde e como ficam os personagens que descansam.
//
// Quem descansa é o personagem de verdade, sem client: a roupa, as camadas do Armário e a montaria já aparecem certas. Os lugares são da
// conta (`midgard_lounge`), todos no mesmo mapa; sem nenhum, ele fica no arpg_hub, em volta do ponto de chegada.
// Poses (bits): 1 em pé, 2 sentado, 4 deitado (só o desenho, no client: `lounge_pose`), 8 andando na área.
// A vida (trocar de pose e de lugar, ir até um NPC, emote, balão, conversa) só roda com alguém olhando o mapa.
//
// @grupoui <req> lounge                                                -> ok|{"m":"mapa","p":[[id,x,y,rx,ry,poses,dir],...]}
//                lounge por <id|0> <x> <y> <rx> <ry> <poses> <dir>     no mapa em que você está; mudar de mapa apaga os lugares do antigo
//                lounge tira <id> | lounge limpa
//                fala <cid>                                            -> ok|<texto>  (e o balão na cabeça dele)

#ifndef MIDGARD_LOUNGE_HPP
#define MIDGARD_LOUNGE_HPP

#include <string>

#include <common/cbasetypes.hpp>

class map_session_data;

namespace midgard {

void lounge_init();
/// Mapa de descanso da conta de `dono`.
int16 lounge_mapa(const map_session_data& dono);
/// Põe num lugar livre do descanso, sem mudar o lugar (e_lugar) dele. false = não deu.
bool lounge_por(map_session_data& dono, map_session_data& s);
/// Para o bot, levanta se estava caído, muda para "descansando" e leva ao lounge.
void lounge_descansar(map_session_data& dono, map_session_data& s);
/// Um segundo de quem descansa (tique do grupo).
void lounge_cuidar(map_session_data& dono, map_session_data& s);
/// Deixou o descanso: libera o lugar e a pose.
void lounge_solta(uint32 cid);
/// 0 em pé, 1 sentado, 2 deitado (o client desenha).
int32 lounge_pose(uint32 cid);
bool lounge_verbo(map_session_data& sd, const std::string& verbo, const std::string& alvo, std::string& out);

}  // namespace midgard

#endif  // MIDGARD_LOUNGE_HPP
