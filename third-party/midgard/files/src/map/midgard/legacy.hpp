// Midgard -- Legado de classes (DEC-21): cada caminho de classe evoluído fortalece a conta inteira.
// O rank do caminho vem do maior nível de base já alcançado nele e nunca diminui, mesmo se o personagem for apagado.
//   @legui <req> list   -> ok|{"paths":[[nível,"personagem",ranks já recebidos]],"bonus":[[valor de D a S]],"lv":[nível por rank],"dust":[dust por rank],
//                           "ranks":total,"exp":[% por rank, máximo],"now":% de EXP deste personagem,"top":maior nível da conta,"mine":caminho deste personagem ou -1,"owed":dust a receber,"admin":0|1, e os poderes (powers.hpp)}
//                         Caminhos na ordem de PATHS (legacy.cpp), a mesma do LegadoWindow.js.
//   @legui <req> chars  -> ok|[[caminho ou -1,"nome","classe",[char_id,classe,nível,nível de classe,sexo (1 = M),cabelo,cor do cabelo,cor da roupa,roupa,arma,escudo,
//                           chapéu baixo,topo,meio,capa],"camadas do Armário"]], do maior nível para o menor.
//   @legui <req> claim  -> ok|dust recebido. Cada rank paga uma vez por conta.
// Os pedidos do tabuleiro (board, btry, bsave, bauto) estão em board.hpp.
// Ao subir de rank: "@@event legado rank <caminho> <rank> <dust>".
// Módulo 'legacy', ligado por padrão (@midgard disable legacy suspende os bônus). Chaves: lv_ e dust_ (1 a 5), exp_1 (% por rank) e exp_2 (máximo).

#ifndef MIDGARD_LEGACY_HPP
#define MIDGARD_LEGACY_HPP

#include <common/cbasetypes.hpp>

#include "board.hpp"

class map_session_data;

namespace midgard {

void legacy_init();
void legacy_final();
/// Grava os níveis que subiram (junto com o Observatório, a cada minuto).
void legacy_flush();
/// Registra o nível do personagem e soma os bônus da conta. Chamado pelo status_calc_pc_sub; não acessa SQL.
void legacy_bonus(map_session_data& sd);
int32 legacy_ui(const int32 fd, map_session_data* sd, const char* message);
/// Rank de cada caminho na conta do personagem. false = Legado desligado ou companion.
bool legacy_ranks(const map_session_data& sd, board_ranks& out);
/// Maior nível já alcançado no caminho (0 = nenhum, ou Legado desligado) e o nível que cada rank pede (0 = D a 4 = S).
int32 legacy_level(const map_session_data& sd, int32 path);
int32 legacy_rank_level(int32 rank);
/// Caminho de uma classe (id de job), ou -1.
int32 legacy_path(uint16 job);
/// Personagem renomeado: troca o nome dos recordes da conta (memória e banco). name_change.hpp.
void legacy_renamed(uint32 account, const char* old_name, const char* new_name);

}  // namespace midgard

#endif  // MIDGARD_LEGACY_HPP
