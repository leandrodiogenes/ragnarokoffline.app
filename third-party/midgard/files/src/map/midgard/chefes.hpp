// Midgard -- Chefes (#405): base única de "chefe" (mini-boss) para o Álbum, o Atlas, as Caçadas e o Auto Caça.
// Chefe = monstro de classe Boss que não é MVP (BOSSTYPE_MINIBOSS). Quem é chefe se corrige aqui, em is_chefe: o Álbum (tier 2 da
// carta), o Atlas (selo de chefe), a aba Chefões das Caçadas e o "Priorizar chefes" do Auto Caça leem esta função.
// Indicações do jogador (#411): midgard_config, módulo "chefes": `add` = monstros que viram chefe (ex.: Bloody Knight, que é
// classe Normal) e `del` = monstros de classe Boss que deixam de ser chefe; listas "id,id,..." (até 1024 letras). MVP nunca é chefe.
// Mudou a lista: o Álbum refaz o tier das cartas (album_chefes_changed) e recalcula quem está no jogo.
//   @bestui <req> chefe-set <monstro> <0|1|2> -> ok|{"add":[ids],"del":[ids]}   0 = como a classe manda, 1 = é chefe, 2 = não é chefe
//   @bestui <req> chefes -> ok|{"now":unix,"list":[[monstro,"nome",nível,carta,grupo,[["mapa",total,mortos,s até o próximo,teleporte 0|1,respawn mín s,máx s]]]],"miss":[cartas]}
//      miss: cartas de chefe e de MVP que ainda faltam completar no Álbum da conta (vazio com o Álbum desligado).
//      Funciona mesmo com o Bestiário desligado. Só entra chefe que nasce em algum mapa e dá EXP (bonecos de treino e baús ficam fora).
//      grupo: 0 chefe (até 5 por mapa), 1 em bando (6 ou mais num mapa), 2 sem teleporte (nenhum mapa dele aceita teleporte).
//      carta: a primeira carta do Álbum nos drops (0 = sem carta).
//      "add"/"del" (no fim): as indicações do jogador. Chefe indicado nunca cai no grupo 1 (em bando).
//      mortos = esperando renascer (timer do spawn nativo). Vivos = total - mortos. Com dynamic_mobs o mapa sem ninguém não tem
//      monstro na memória: quem não está morto nasce assim que alguém entra, por isso conta como vivo.
//      O respawn dos chefes é o nativo: ao reiniciar o servidor todos voltam vivos (os MVPs têm o relógio das Caçadas).

#ifndef MIDGARD_CHEFES_HPP
#define MIDGARD_CHEFES_HPP

#include <map>
#include <string>
#include <utility>
#include <vector>

#include <common/cbasetypes.hpp>

class map_session_data;
struct s_mob_db;

namespace midgard {

bool is_chefe(const s_mob_db& mob);
bool is_chefe(uint32 mob_id);

struct s_chefe_state {
	int32 total = 0;  ///< monstros que as linhas de spawn pedem
	int32 dead = 0;   ///< esperando renascer
	int64 next = 0;   ///< segundos até o próximo nascer (0 = nenhum esperando)
	int32 dmin = 0, dmax = 0;  ///< quanto ele demora para renascer, em segundos (#1591; linhas de spawn diferentes = a faixa toda)
	int32 alive() const { return total > dead ? total - dead : 0; }
};
/// Estado de todos os chefes, por (mapa, monstro). Uma passada pelos monstros e pelas listas de spawn dos mapas.
std::map<std::pair<int16, uint32>, s_chefe_state> chefe_states();
/// Estado de um chefe num mapa (map id). total 0 = não nasce lá.
s_chefe_state chefe_state(int16 m, uint32 mob_id);
/// Resposta do "@bestui chefes".
std::string chefes_list(map_session_data* sd);
/// Chefes da seção principal da aba (dão EXP, algum mapa com teleporte, até 5 por mapa ou indicados): "Marcar todos os chefes".
std::vector<uint32> chefes_main();
/// "@bestui chefe-set <monstro> <0|1|2>" (#411).
std::string chefe_set(map_session_data* sd, uint32 mob_id, int32 mode);

}  // namespace midgard

#endif  // MIDGARD_CHEFES_HPP
