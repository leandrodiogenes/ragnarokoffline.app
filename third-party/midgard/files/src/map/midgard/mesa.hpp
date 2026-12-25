// Midgard -- Mesa (épico 81, #1252): espaços de buff próprios para comida e poção.
// Quatro espaços: 1 prato principal, 2 bebida, 3 sobremesa, 4 poção. Um efeito por espaço: usar outro item do mesmo espaço troca, e o
// mesmo item recomeça o tempo. Os quatro somam entre si, com a gum (SC_ITEMBOOST) e com o resto, porque são bonus_script do rAthena.
// Saem ao morrer (BSF_REM_ON_DEAD). Não saem ao sair do jogo, com Dispell nem com o bonus_script_clear comum (BSF_PERMANENT).
//
// No script do item:   mesa <espaço>,<segundos>,"{ <bônus> }"{,<1 = todo o grupo no mapa>};
// O item e o espaço ficam gravados num comentário no começo do próprio script ("/*mesa1:59950*/"), que o char-server guarda e devolve.
// Aviso ao client a cada mudança e a cada mapa: @@event cozinha mesa <espaço>:<item>:<ms que faltam>:<ms ao todo>,...   ("-" = tudo livre)

#ifndef MIDGARD_MESA_HPP
#define MIDGARD_MESA_HPP

#include <string>

#include <common/cbasetypes.hpp>
#include <common/mmo.hpp>

class map_session_data;

namespace midgard {

constexpr int32 MESA_SLOTS = 4;

/// Comando de script `mesa`. false = pedido errado (o log diz por quê).
bool mesa_use(map_session_data* sd, int32 slot, int32 seconds, const char* bonus, bool party);
/// Item ativo no espaço (0 = livre). `left` recebe quanto falta, em ms.
t_itemid mesa_active(const map_session_data& sd, int32 slot, int64* left = nullptr);
/// Espaço que o item ocupa (0 = não é da mesa). Lê o script do item: vale também para item criado no editor.
int32 mesa_slot_of(t_itemid id);
/// "<espaço>:<item>:<faltam>:<ao todo>,..." ou "-".
std::string mesa_text(const map_session_data& sd);
/// Mapa carregado, ou efeitos que chegaram do char-server no login: ícones e estado.
void mesa_map_loaded(map_session_data& sd);
/// Manda o estado ao client do personagem. Também roda no pc_dead, depois de o rAthena tirar os efeitos (apply-midgard.py).
void mesa_tell(map_session_data& sd);

}  // namespace midgard

#endif  // MIDGARD_MESA_HPP
