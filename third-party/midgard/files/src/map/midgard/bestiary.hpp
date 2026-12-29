// Midgard -- Bestiário (DEC-19): abates por conta viram ranks, bônus permanentes e Essence Dust.
// Conta abate de monstro que nasceu no mapa; Auto Caça e companions valem. Invocado e morte por comando, não.
//   @bestui <req> list     -> ok|{"kills":[[monstro,abates,ranks já recebidos]],"total":pontos,"race":[pontos por raça, 0 Formless a 9 Dragon],
//                              "level":nível,"dust":a receber,"c":[abates por rank],"m":[MVP],"dc":[dust por rank],"dm":[MVP],"rt":[pontos por nível de raça],"gt":[pontos por marco]}
//        Maestria (DEC-20): "mvps":[[monstro,estrelas,melhor luta em ms,"personagem","primeiro dia"]],"stars":total,"variety":MVPs diferentes,"st":[passos de estrelas],
//        "vt":[passos de variedade],"star":[segundos da Veloz,dust por estrela]. Estrelas: 1 Veloz, 2 Sem cair, 4 Na mão.
//   @bestui <req> cat      -> ok|[[monstro,"nome",nível,raça,elemento,nível do elemento,tamanho,MVP 0|1,mapas]]   (todos os que nascem em algum mapa; dos criados no editor, os que o GM pôs no Bestiário, #1139)
//   @bestui <req> maps     -> ok|[["mapa",dá para teleportar,[[monstro,qtd]]]]
//   @bestui <req> get <monstro>
//     -> ok|{"hp","sp","atk":[mín,máx],"def","mdef","hit","flee","str","agi","vit","int","dex","luk","exp","job","mexp","range","speed","aggro":0|1,"matk":[mín,máx] (#371),
//            "drops":[[item,chance em 0,001%,0,chance com os bônus do personagem]],"mvp":[[item,chance,0,chance]],"extra":[[item,chance,mapas com esse drop]],"maps":[["mapa",qtd,monstros no mapa,dá para teleportar]]}
//   @bestui <req> claim    -> ok|dust recebido. Cada rank paga uma vez por conta.
//   @bestui <req> chefes   -> lista de chefes com o estado ao vivo (#405). Protocolo no chefes.hpp; funciona com o Bestiário desligado.
//   @bestui <req> chefe-set <monstro> <0|1|2> -> indica (1) ou tira (2) um chefe, 0 volta ao padrão (#411, chefes.hpp).
// Ao subir de rank: "@@event bestiario rank <monstro> <rank> <pontos> <dust> <bônus melhorou 0|1>" (aviso na tela).
// Estrela ou recorde: "@@event bestiario mvp <monstro> <estrelas novas> <ms> <recorde 0|1> <dust>".
// O teleporte usa "@forgeui go" e o Auto Caça, "@botui cacada".
// Módulo 'bestiary', ligado por padrão (@midgard disable bestiary suspende contagem e bônus). Chaves: c_, m_ (abates), dc_, dm_ (dust), 1 a 4; rt_ (1 a 5); gt_ (1 a 6);
// st_ (1 a 5), vt_ (1 a 4), star_1 (segundos da Veloz) e star_2 (dust por estrela).

#ifndef MIDGARD_BESTIARY_HPP
#define MIDGARD_BESTIARY_HPP

#include <map>
#include <memory>
#include <string>
#include <vector>

#include <common/cbasetypes.hpp>

class block_list;
class map_session_data;
class mob_data;
struct s_mob_db;

namespace midgard {

/// Quantos de cada monstro nascem em cada mapa (mapindex), com os MVPs do mod cacadas. `created` = também os criados no editor.
std::map<uint16, std::map<uint32, uint32>> mob_spawns(bool created = false);
/// #1625 (DEC-87): dá para ir a este mapa pelas nossas janelas? Regra única (Atlas, Missões, Caçadas, bot, guias). A trava de teleporte do
/// mapa (nowarp, nowarpto) não conta, nem precisa de permissão de GM. Fora só o que não existe agora, instância e a arena da Bossnia.
bool mapa_aberto(int16 m);
bool can_warp(uint16 index);
/// Chance de drop para este personagem, como no @mobinfo (mob_getdroprate: bônus de drop por raça/classe, buffs, VIP e teto).
/// `rate` e o retorno em 0,01%, já com a taxa do servidor.
int32 drop_with_bonus(map_session_data* sd, const std::shared_ptr<s_mob_db>& mob, int32 rate);

void bestiary_init();
void bestiary_final();
/// Grava os abates que ainda estão na memória (junto com o Observatório, a cada minuto).
void bestiary_flush();
/// Personagem renomeado: troca o nome dos recordes de MVP da conta (memória e banco). name_change.hpp.
void bestiary_renamed(uint32 account, const char* old_name, const char* new_name);
/// Nasceu no mapa, e não invocado. Inclui os MVPs com respawn controlado pelo mod cacadas, que nascem por script.
bool natural_spawn(const mob_data& md);
/// O monstro tem ficha no Bestiário sem depender da Bossnia (nasce em mapa ou está em SCRIPTED).
bool bestiary_lists(int32 mob_id);
void bestiary_kill(const mob_data& md, map_session_data* sd);
/// Toda morte de monstro passa aqui: encerra a luta do MVP (DEC-20) e, se `counts`, conta o abate.
void bestiary_kill(const mob_data& md, map_session_data* sd, bool counts);
void mvp_hit(const mob_data& md, block_list* src, int64 damage);
void mvp_player_dead(const map_session_data& sd);
/// Soma os bônus da conta. Chamado pelo status_calc_pc_sub; não acessa SQL.
void bestiary_bonus(map_session_data& sd);
/// Alvo do Auto Caça na tela (#116): "<gid> <monstro> <nível> <mvp 0|1> <rank> <faixa de HP 1 a 4> <hp> <hp máximo> <nome>".
/// O HP é a recompensa do rank C: abaixo dele, hp e hp máximo vão 0 e só a faixa (cor da barra) é informada.
std::string bestiary_target(const map_session_data& sd, const mob_data& md);
/// Rank da conta no monstro (0 a 4), abates e abates do próximo rank (0 = rank máximo). Usado pelo Atlas; não acessa SQL.
struct s_bestiary_rank {
	int32 rank = 0;
	int64 kills = 0, next = 0;
};
s_bestiary_rank bestiary_rank(uint32 account_id, uint32 mob_id);
/// Monstros com abate na conta (Campo de Treino, #498): id, rank (0 a 4), abates e abates do próximo rank. Sem SQL.
struct s_bestiary_owned {
	uint32 mob_id = 0;
	int32 rank = 0;
	int64 kills = 0, next = 0;
};
std::vector<s_bestiary_owned> bestiary_owned(uint32 account_id);
/// Mudou quais monstros criados no editor contam (#1139): refaz os pontos e recalcula quem está no jogo.
void bestiary_created_changed();
/// Bestiário ligado (nasce ligado: config "enabled" ausente = 1).
bool bestiary_on();
int32 bestiary_ui(const int32 fd, map_session_data* sd, const char* message);

}  // namespace midgard

#endif  // MIDGARD_BESTIARY_HPP
