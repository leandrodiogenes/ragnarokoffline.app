// Midgard -- Efeitos próprios de item (#1401): o que as comidas e poções fazem e o rAthena não tem. Valem em qualquer script de bônus (comida da
// mesa, equipamento, carta) e somem com ele, porque são zerados e refeitos a cada recálculo do personagem, como os bônus do jogo.
//
//   efeito "<nome>",<valor>{,<valor 2>};
//     "abate",n       recupera n décimos de % do HP e do SP máximos a cada abate seu (5 = 0,5%)
//     "andar",n       +n% de movimento, SOMADO ao maior buff ativo. O bSpeedRate do jogo não soma: vale só o maior
//     "caixas",n      +n% de chance das caixas raras: T6, Arsenal, Relicário, visuais e shadow (caixas.cpp). O bônus de drop não vale para elas
//     "mvp",n         +n% nos drops de MVP (soma com a gum, como todo bônus de drop) e na chance do prêmio
//     "fatal",s,hp    golpe que mataria deixa com hp% do HP, uma vez a cada s segundos. De duas fontes vale a de menor espera
//   Os quatro primeiros somam entre fontes. Dentro do mesa: mesa 1,3600,"{ efeito \"abate\",5; bonus bMaxHPrate,10; }";
//
// Aviso ao client do personagem salvo: @@event cozinha salvou <segundos até poder de novo>.
// Na janela Atributos: linhas fxabate, fxandar, fxcaixas, fxmvp e fxfatal (attributes.cpp), com a origem de cada uma.

#ifndef MIDGARD_EFEITOS_HPP
#define MIDGARD_EFEITOS_HPP

#include <string>

#include <common/cbasetypes.hpp>

class block_list;
class map_session_data;
class mob_data;
struct s_mob_db;

namespace midgard {

struct s_efeitos {
	int32 abate = 0, andar = 0, caixas = 0, mvp = 0;
	int32 fatal = 0, fatal_hp = 0;   ///< segundos entre salvamentos (0 = sem o efeito) e % do HP
};
const s_efeitos& efeitos_de(const map_session_data& sd);
/// Começo do recálculo (trace_begin).
void efeitos_zerar(const map_session_data& sd);
/// Comando de script. false = nome ou valor errado (o log diz).
bool efeito_soma(const map_session_data& sd, const std::string& nome, int32 valor, int32 extra);

/// Abate com dono (mob_dead, junto do caixas_kill).
void efeito_abate(const mob_data& md, map_session_data* sd, bool by_script);
/// Parcela a mais no bônus de drop deste monstro, em % (mob_getdroprate).
int32 efeito_drop(const map_session_data& sd, const s_mob_db& mob);
/// Golpe fatal (pc_dead). true = salvo.
bool efeito_fatal(map_session_data& sd);

}  // namespace midgard

#endif  // MIDGARD_EFEITOS_HPP
