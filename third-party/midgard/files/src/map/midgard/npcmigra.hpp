// Midgard -- NPC do jogo levado para o Editor de NPCs (épico 94, #1514). O servidor só lê e descreve; quem transforma em conversa é o client (NpcMigra.js).
//   @npcedui <req> origem <gid>  ->  {"ex":nome interno,"n":nome,"k":"script"|"loja"|"outro","m","x","y","d":direção,"s":desenho,"z":tamanho,"f":arquivo,
//      "t":o script dele, sem as chaves de fora (encodeURIComponent),"l":[[item,preço],...],"i":[[ex,mapa,x,y,direção,desenho],...] os outros com o mesmo script}
// Trazer não apaga nada: o NPC do editor leva o nome interno do original no campo X, e o npcedit esconde o original enquanto o nosso está no mapa.
#pragma once

#include <string>

#include <common/cbasetypes.hpp>

struct npc_data;

namespace midgard {

std::string npcmigra_origem(int32 gid);
/// O corpo do NPC `exname` dentro do texto de um arquivo de script, sem as chaves. false = não está ali. (à parte para o autoteste)
/// `at` ("mapa,x,y"): onde procurar se o nome não estiver no arquivo. O rAthena renomeia o segundo NPC com o mesmo nome interno (dois "Job Master", #1580).
bool npcmigra_corpo(const std::string& text, const std::string& exname, std::string& out, const std::string& at = "");
/// Nome que continua valendo na próxima abertura: o interno ou, se foi o rAthena que o inventou (ele leva o número do mapa), "=mapa,x,y".
std::string npcmigra_nome(const npc_data& nd);
npc_data* npcmigra_acha(const std::string& name);

}  // namespace midgard
