// Bossnia nativa: rodadas individuais, limites diarios e configuracao GM.
#ifndef MIDGARD_BOSSNIA_HPP
#define MIDGARD_BOSSNIA_HPP

#include <common/cbasetypes.hpp>
#include <vector>
class map_session_data;
struct mob_data;

namespace midgard {
void bossnia_init();
void bossnia_final();
void bossnia_kill(const mob_data& md, map_session_data* sd);
void bossnia_death(map_session_data& sd);
bool bossnia_spawn(const mob_data& md);
/// Da arena e com ficha no Bestiário: vale como monstro de mapa. As cópias de evento não têm ficha e não contam.
bool bossnia_counts(const mob_data& md);
/// Status que o monstro da arena não recebe (status_change_start, #379): SC_INVINCIBLE. O NPC_INVINCIBLE do Evil Fanatics
/// deixava o golpe em 1 de dano; na instância original a quest tira esse estado, na arena não há como.
bool bossnia_sc_blocked(const mob_data& md, int32 type);
std::vector<int32> bossnia_pool();
int32 bossnia_ui(int32 fd, map_session_data* sd, const char* message);
} // namespace midgard
#endif
