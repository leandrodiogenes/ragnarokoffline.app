// Guia de Quests (épico 12 do backlog; só usa a ponte do Midgard). O servidor informa o progresso e teleporta; os passos ficam na janela (GuiaQuestsDados.js).
//   @questui <req> get -> ok|{"lv":nível,"vars":{"ep16_royal":3},"quests":[[id,estado]]}
//     vars: só as de WATCHED (quest_guide.cpp) diferentes de 0. estado: 0 inativa, 1 em andamento, 2 concluída.
//   @questui <req> go <mapa> <x> <y> -> ok|1 e teleporta para uma célula livre com visão do ponto (0 0 = lugar sorteado do mapa)
// Avisos: "@@event quests <variável> <valor>" quando uma variável de WATCHED muda, "@@event quests log" quando o registro de quests muda

#ifndef MIDGARD_QUEST_GUIDE_HPP
#define MIDGARD_QUEST_GUIDE_HPP

#include <common/cbasetypes.hpp>

class map_session_data;

namespace midgard {

/// Chamado pelo pc_setregistry depois de gravar uma variável do personagem.
void quest_var_changed(map_session_data& sd, const char* name, int64 value);
/// Chamado pelo quest.cpp depois de criar, trocar, apagar ou concluir uma quest.
void quest_log_changed(map_session_data& sd);
/// Troca o ponto por uma célula livre perto dele, com visão dele. Também das Dungeons (dungeon.cpp).
void celula_ao_lado(int16 m, int16& x, int16& y);
int32 quest_guide_ui(const int32 fd, map_session_data* sd, const char* message);

}  // namespace midgard

#endif  // MIDGARD_QUEST_GUIDE_HPP
