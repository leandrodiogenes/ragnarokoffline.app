// Midgard -- Poderes do Legado (DEC-26): cada caminho com rank dá um poder a todos os personagens da conta. Nada fica gravado no personagem:
// o servidor calcula pelo rank e pela tabela de valores, então mudar um número vale para todos na hora.
//   @legui <req> pcfg  (GM) -> ok|{"now":[[D a S]],"def":[[D a S]],"on":[0|1],"low":[mínimo],"high":[máximo]}   caminhos na ordem do PATHS (legacy.cpp)
//   @legui <req> pset <caminho>,<ligado>,<D>,<C>,<B>,<A>,<S>  (GM) -> ok|1
// O "list" do Legado traz "power":[[D a S]] e "pon":[ligado]. Segunda chance usada: "@@event legado chance <minutos até a próxima>".
// Módulo 'legacy'. Chaves: pw<caminho>_<1 a 5> e pwon_<caminho>.

#ifndef MIDGARD_POWERS_HPP
#define MIDGARD_POWERS_HPP

#include <string>

#include <common/cbasetypes.hpp>

#include "board.hpp"

class block_list;
class map_session_data;

namespace midgard {

/// Soma os poderes que são bônus comuns. Chamado pelo legacy_bonus; não acessa SQL.
void power_bonus(map_session_data& sd, const board_ranks& ranks);
/// Trecho do "list": "power":...,"pon":...
std::string power_json();
std::string power_ui(map_session_data* sd, const std::string& verb, const std::string& arg);

/// Nível de MC_DISCOUNT ou MC_OVERCHARGE que o Legado dá; quem chama usa o maior entre ele e a skill.
int32 power_skill(const map_session_data* sd, uint16 skill_id);
/// % de velocidade, somada à maior aceleração ativa (Increase Agility, botas...).
int32 power_speed(const map_session_data& sd);
/// Chamado no começo do pc_dead. true = o personagem foi salvo e continua vivo.
bool power_second_chance(map_session_data& sd, const block_list* src);

}  // namespace midgard

#endif  // MIDGARD_POWERS_HPP
