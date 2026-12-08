// Midgard -- Tabuleiro de Legado (DEC-22): cada caminho com rank vira uma peça; encaixada no tabuleiro do personagem, dá bônus pelo lugar.
// Coordenadas com o núcleo em 0,0 (x para a direita, y para baixo). O tabuleiro só cresce, então o que foi salvo continua valendo.
// Layout: 5 letras por peça, sem separador, ou "-" vazio: caminho (a = 0), células (1 a 5), orientação, x e y (f = 0). Curto porque o comando vai pelo chat (255 letras).
// Orientação 0 a 7: bits 0-1 = giros de 90°, bit 2 = espelhada antes de girar.
// A célula 0 da peça fica em x,y. Peça que subiu de rank pode continuar no tamanho em que foi salva.
//   @legui <req> board           -> ok|{"r":raio,"grow":[caminhos para 7x7, 9x9 e 11x11],"have":caminhos com rank,"ranks":[18],"shapes":[[[x,y] x 5]],"map":"região de cada casa, linha a linha (0 a 3, 4 = núcleo)",
//                                   "per":[ATK e MATK, HP, DEF, MDEF, HIT e FLEE],"out":[casas da borda por 1%, máximo],"pairs":[[caminho, caminho, valor]],"me":char_id,"saved":{"char_id":"layout"},"now":<conta>}
//   @legui <req> btry <layout>   -> ok|<conta> = {"cells":[ataque, vida, defesa, precisão],"outer":[% de cada região],"pairs":[duplas formadas],"loose":[peças sem efeito]}
//   @legui <req> bsave <layout>  -> ok|<conta>. Recusa com peça solta ou em luta.
//   @legui <req> bauto <foco>    -> ok|"layout": sugestão; foco 0 a 3 = região, 4 = equilibrado. Não salva.
// Módulo 'legacy'. Chaves: bgrow_ (1 a 3), bper_ (1 a 5), bout_ (1 e 2), bpair_ (1 a 9).

#ifndef MIDGARD_BOARD_HPP
#define MIDGARD_BOARD_HPP

#include <array>
#include <string>

#include <common/cbasetypes.hpp>

class map_session_data;

namespace midgard {

constexpr int32 BOARD_PATHS = 18;
using board_ranks = std::array<int32, BOARD_PATHS>;

/// Lê os tabuleiros salvos. Chamado pelo legacy_init.
void board_init();
/// Soma os bônus do tabuleiro do personagem. Chamado pelo legacy_bonus; não acessa SQL.
void board_bonus(map_session_data& sd, const board_ranks& ranks);
std::string board_ui(map_session_data* sd, const std::string& verb, const std::string& arg, const board_ranks& ranks);

}  // namespace midgard

#endif  // MIDGARD_BOARD_HPP
