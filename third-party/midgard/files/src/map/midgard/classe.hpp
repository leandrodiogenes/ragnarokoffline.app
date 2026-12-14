// Guia de Classe (épico 46, #608/#609): o que só o servidor sabe para o widget da classe.
//
// Protocolo (@classeui <req> <verbo>; resposta "ok|..." ou "err|texto"):
//   state -> ok|{"feel":["mapa Sol","mapa Lua","mapa Estrela"],"hate":[[id,"nome"] x3],"day":[Sol,Lua,Estrela],"miracle":0|1}
//            mapa "" e id -1 = vaga vazia; day = 1 se hoje é o dia do astro (date.cpp, o mesmo que o Comfort e o Blessing usam).
// O client relê quando chega um 0x20e (Feeling/Hatred registrado, Document) e a cada troca de mapa.
#ifndef MIDGARD_CLASSE_HPP
#define MIDGARD_CLASSE_HPP

#include <common/cbasetypes.hpp>

class map_session_data;

namespace midgard {

int32 classe_ui(int32 fd, map_session_data* sd, const char* message);

}  // namespace midgard

#endif
