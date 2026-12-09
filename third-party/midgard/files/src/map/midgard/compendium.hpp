// Midgard -- Compêndio (DEC-24): soma dos bônus do Midgard, com a origem de cada um.
// Todo módulo que dá bônus usa give_bonus/give_bonus2; a janela roda as mesmas funções, mas anotando em vez de aplicar.
//   @compui <req> bonus -> ok|{"dust":saldo,"rows":[["origem","atributo",sub,valor]]}
//     Origens: forge, bestiary, mvp, legacy, board, arsenal, album, power. Atributos: nomes em NAMES (compendium.cpp) ou pw<caminho> (poderes); sub = raça, classe ou elemento (-1 = não usa).

#ifndef MIDGARD_COMPENDIUM_HPP
#define MIDGARD_COMPENDIUM_HPP

#include <string>

#include <common/cbasetypes.hpp>

class map_session_data;

namespace midgard {

/// pc_bonus e pc_bonus2, com a origem.
void give_bonus(map_session_data& sd, const char* source, int32 type, int32 value);
void give_bonus2(map_session_data& sd, const char* source, int32 type, int32 sub, int32 value);
/// Para efeito que não é um bônus simples (poderes do Legado): true = a janela está anotando, não aplique.
bool note_bonus(const char* source, const std::string& name, int32 value);
int32 compendium_ui(const int32 fd, map_session_data* sd, const char* message);

}  // namespace midgard

#endif  // MIDGARD_COMPENDIUM_HPP
