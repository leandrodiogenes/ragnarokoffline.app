// Midgard -- o dia a dia do Grupo (épico 95, fase 3): avisos (#1555), levantar (#1556), mandar item (#1557), usar em todos (#1558),
// arrumar as mochilas (#1559), visão geral (#1560) e ordem de alvo (#1561).
//
// @grupoui <req> levantar <cid>          Ressurreição de quem tiver no mapa, o Token dele ou o seu
//                mandar <cid> <idx> <n>  item da sua mochila (índice do servidor) para o membro
//                usar <item> [1]         cada um usa o seu; a Kafra completa. 1 = também em quem já está com o efeito
//                comida <cid> estoque <id,id,...>  (#1749) ok|{"m":{item:qtd na mochila dele},"s":{item:qtd na sua},"k":{item:[[página,qtd]]},"b":1 = Kafra ocupada}
//                comida <cid> usar <id>  dá a comida ou poção a um membro: a da mochila dele, a da Kafra ou a sua, nesta ordem
//                arrumar                 Auto Sell, reciclagem, Auto Store e Guardar (receita) de todos agora
//                alvo                    todos que estão com você atacam o seu alvo
//                geral                   ok|{"cid":[gum em s,comidas ativas,poções,EXP/h],...}
//                avisos <máscara>        bits desligados: 1 morte, 2 mochila, 4 parou, 8 buff, 16 pontos, 32 missão

#ifndef MIDGARD_GRUPO_EXTRA_HPP
#define MIDGARD_GRUPO_EXTRA_HPP

#include <string>

class map_session_data;

namespace midgard {

bool extra_verbo(map_session_data& sd, const std::string& verbo, const std::string& alvo, std::string& out);
/// Uma vez por segundo, para o grupo de `dono`: repara no que merece aviso.
void extra_tique(map_session_data& dono);

}  // namespace midgard

#endif  // MIDGARD_GRUPO_EXTRA_HPP
