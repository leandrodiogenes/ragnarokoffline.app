// Midgard -- Ranking das dungeons próprias (#1647): toda vitória fica no banco, com quem estava e o que cada um fez. A luta é o dungeon_motor.cpp.
//
// Tabelas (schema 64): midgard_dungeon_vitoria (uma linha por vitória) e midgard_dungeon_vitoria_pj (uma por personagem). Derrota não entra. As Provações entram
// como solo. O recorde antigo da conta (#DG_R<n>$, dungeon_premio) continua lá: não tem grupo nem dano, então só a ficha o mostra.
//
// Protocolo (@dungui <req> rank ...):
//   rank quadro                              -> ok|{"q":[[dungeon,dificuldade,vitórias em grupo,melhor ms em grupo,"quem",vitórias solo,melhor ms solo,"quem"],...],"n":vitórias ao todo}
//   rank lista <g|s> <dungeon ou 0> <dificuldade ou -1> <tempo|dps|dano|golpe|nova>   -> ok|{"l":[[id,dungeon,dif,prova,mao,gente,ms,dano,mortes,maior golpe,áreas levadas,quando,
//                                               [["nome",classe,nível,dano,mortes,maior golpe,áreas levadas],...]],...]}   até 40; g = dois ou mais; s = um só (com as Provações)
//   rank pessoas                             -> ok|{"l":[[char_id,"nome",classe,nível,vitórias,solo,mais dano do grupo,dano somado,melhor dps,maior golpe,mortes,sem cair],...]}
#ifndef MIDGARD_DUNGEON_RANK_HPP
#define MIDGARD_DUNGEON_RANK_HPP

#include <string>
#include <utility>
#include <vector>

#include <common/cbasetypes.hpp>

namespace midgard {

struct s_rank_pj {
	uint32 cid = 0;
	std::string nome;
	int32 classe = 0, nivel = 0, mortes = 0, sofreu = 0;   ///< sofreu: áreas que acertaram
	int64 dano = 0, maior = 0;
};
/// Grava a vitória. Devolve a posição do tempo entre as da mesma dungeon, dificuldade e tipo (grupo, solo ou na mão), e quantas são. {0,0} = não gravou.
std::pair<int32, int32> rank_grava(int32 dungeon, int32 dif, bool prova, bool mao, int64 ms, const std::vector<s_rank_pj>& gente);
/// Resposta de `rank <resto>`.
std::string rank_ui(const std::string& resto);

}  // namespace midgard

#endif  // MIDGARD_DUNGEON_RANK_HPP
