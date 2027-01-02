// Midgard -- Poderes do Legado (DEC-26, DEC-33): cada caminho com rank dá um ou mais efeitos a todos os personagens da conta. Nada fica
// gravado no personagem: o servidor calcula pelo rank e pela tabela de valores, então mudar um número vale para todos na hora.
// Os efeitos vêm agrupados por caminho (DEFAULTS em powers.cpp); "path"/"ppath" dizem o caminho de cada um. Efeito liga/desliga
// (inquebrável, sem strip, sem pancada, sem empurrão) usa 1 = ligado naquele rank.
//   @legui <req> pcfg  (GM) -> ok|{"now":[[D a S]],"def":[[D a S]],"on":[0|1],"low":[mínimo],"high":[máximo],"path":[caminho]}
//   @legui <req> pset <efeito>,<ligado>,<D>,<C>,<B>,<A>,<S>  (GM) -> ok|1
// O "list" do Legado traz "power":[[D a S]], "pon":[ligado] e "ppath":[caminho], por efeito. Segunda chance usada:
// "@@event legado chance <minutos até a próxima>".
// Módulo 'legacy'. Chaves: pw<chave>_<1 a 5> e pwon_<chave>, com a chave de cada efeito (DEFAULTS). As antigas pw2_*, pw7_* e
// pw8_* (SP natural com o dobro, HP natural, alcance) ficaram sem uso.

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
/// Alquimia liberada para a conta, com as skills no máximo (alquimia.hpp, #900)?
bool power_alchemy(const map_session_data& sd);
/// O caminho do Biolo da conta chegou ao nível que dispensa o NPC alquimista ("longe" do módulo alquimia, padrão 260, DEC-106)?
bool power_alchemy_far(const map_session_data& sd);
/// Nível do Biolo que libera (#1196): "nivel" do módulo alquimia; sem ele, o do rank marcado no Legado (padrão B, 200).
int32 power_alchemy_level();
/// O Meister da conta chegou ao rank que dispensa o NPC ferreiro para todos ("me_forge" do Legado, padrão A, DEC-112)?
bool power_smith_far(const map_session_data& sd);
/// Nível do Meister em que isso começa; 0 = desligado no Legado.
int32 power_smith_level();
/// % de velocidade do Sky Emperor e da comida de movimento (efeitos.hpp), somada à maior aceleração ativa (Increase Agility, botas...).
int32 power_speed(const map_session_data& sd);
/// Chamado no começo do pc_dead. true = o personagem foi salvo e continua vivo.
bool power_second_chance(map_session_data& sd, const block_list* src);

}  // namespace midgard

#endif  // MIDGARD_POWERS_HPP
