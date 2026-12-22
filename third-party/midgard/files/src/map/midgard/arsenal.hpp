// Midgard -- Arsenal (DEC-23): álbum dos equipamentos que caem de monstros que nascem nos mapas, com os drops extras de mapa.
// Registra quando a conta recebe o item de um monstro (chão, autoloot, roubo, prêmio de MVP, drop com afixo ou bolsa dos companions), uma vez, sem gastar o item. Compra, caixa, troca, comando e item que outro jogador largou, não.
// Raridade pela maior chance sem a taxa do servidor: 0 comum, 1 incomum, 2 raro.
//   @arsui <req> cat          -> ok|[[item,raridade,maior chance em 0,001% (com a taxa do servidor),menor nível de monstro que derruba,tipo (0 arma, 1 armadura, 2 sombra)]]
//   @arsui <req> maps         -> ok|[["mapa",dá para teleportar,[item]]]   só mapas com 3 equipamentos ou mais
//   @arsui <req> list         -> ok|{"have":[item],"paid":["mapa já pago"],"points":pontos,"dust":a receber,"level":nível,"pts":[por raridade],"pay":[dust por raridade],"map":dust por mapa,
//                                 "marks":[pontos],"drop":[% dos marcos 1, 3, 5 e 6],"recycle":[% dos marcos 2, 4 e 6],"now":[% de drop, % de dust da Reciclagem]}
//   @arsui <req> get <item>   -> ok|{"mobs":[[monstro,nível,MVP 0|1,chance em 0,001%,prêmio de MVP 0|1,[["mapa",qtd,monstros no mapa,dá para teleportar]],chance com os bônus do personagem]],"extra":[["mapa",chance,dá para teleportar,[monstros; vazio = todos]]]}
//   @arsui <req> claim        -> ok|dust recebido. Cada item e cada mapa paga uma vez por conta.
// Item novo: "@@event arsenal item <item> <raridade> <pontos> <dust> <bônus melhorou 0|1>". Mapa completo: "@@event arsenal map <mapa> <dust>".
// Os bônus dos marcos se somam. Módulo 'arsenal', ligado por padrão. Chaves: lim_ (1 e 2, em 0,001%), pts_ e pay_ (1 a 3), map_1 (dust), gt_ (1 a 6), drop_ (1 a 4), rec_ (1 a 3).

#ifndef MIDGARD_ARSENAL_HPP
#define MIDGARD_ARSENAL_HPP

#include <common/cbasetypes.hpp>
#include <common/mmo.hpp>

class map_session_data;

namespace midgard {

void arsenal_init();
void arsenal_final();
/// Grava os itens novos (junto com o Observatório, a cada minuto).
void arsenal_flush();
/// Equipamento recém-recebido de um monstro. Chamado pelo item_born.
void arsenal_found(map_session_data& sd, t_itemid nameid);
/// Soma o bônus de drop da conta. Chamado pelo status_calc_pc_sub; não acessa SQL.
void arsenal_bonus(map_session_data& sd);
/// % de dust extra da Reciclagem.
int32 arsenal_recycle_rate(const map_session_data& sd);
/// Dust extra da Reciclagem sobre `dust`. A fração que sobra vale na próxima vez.
int64 arsenal_recycle(const map_session_data& sd, int64 dust);
/// Um drop foi editado no jogo (#942): atualiza a chance mostrada. O que entra na coleção continua o dos drops do jogo (DEC-40).
void arsenal_drops_changed();
int32 arsenal_ui(const int32 fd, map_session_data* sd, const char* message);

}  // namespace midgard

#endif  // MIDGARD_ARSENAL_HPP
