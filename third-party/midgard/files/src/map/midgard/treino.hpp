// Campo de Treino (épico 35, #497-#507): instância individual do guild_vs2 com até 10 dummies configuráveis.
//
// Protocolo (@treinoui <req> <verbo> ...; resposta "ok|..." ou "err|texto"):
//   state                -> ok|{"in":0|1,"best":0|1,"buffer":0|1,"max":[grupo por vaga, campo],"slots":[[21 números] ou [] x10],
//                              "mobs":[[id,tipo 0 comum|1 chefe|2 MVP,nível,hp,def,mdef,elemento,nível do elemento,raça,tamanho,rank,dano recebido %,abates]],
//                              "near":[[id,abates,abates do rank B]]}   (near = rank C, os mais perto do B primeiro)
//   live                 -> ok|[[vivo 0|1, hp %, acompanhantes vivos, acompanhantes no total] x10]  (só dentro do campo)
//   set <vaga> <21 números>  grava a vaga (e renasce o que ela tem, se você estiver no campo)
//   clear <vaga>         esvazia a vaga
//   respawn <vaga>       renasce a vaga agora
//   enter | leave        entra na instância (guarda de onde veio) | volta para onde estava
//   heal                 HP, SP e AP cheios e recargas zeradas (só dentro do campo)
//   dentro               -> ok|1 se o personagem está num Campo de Treino (o dele ou o de quem ele acompanha), ok|0 fora
//   renascer             levanta onde caiu, com HP, SP e AP cheios, sem gastar Token (#1096; só morto e dentro do campo)
//   prova <mob> <opções> [atributos|-] [luta]   (GM 99; opções = 1 usa habilidades + 2 renasce + 4 parado, sem atacar + 8 imortal: a vida enche no golpe fatal) "Testar" do Editor de monstros (#1047): um alvo à parte das 10 vagas, sem rank e sem gravar nada, com
//                        os atributos do rascunho (texto do mobedit.hpp). Fora do campo, entra nele. Morreu, acabou: só renasce (em 2 s) com a opção 2. Outro pedido troca o alvo.
//   prova 0              tira o alvo do teste e não deixa renascer
//   opcoes <opções>      muda as opções do alvo que já está lá (se o jeito de lutar mudou, ele entra de novo)
//   buff                 roda o Master Buffer (Editor de NPCs, #1506) em você (só dentro do campo)
//
// Vaga (21 números, nesta ordem): monstro, ativo, revida, usa skills, vida (0 real, 1 ×N, 2 imortal), multiplicador (2-10000),
//   elemento (-1 original, senão elemento×10 + nível 1-4), formação (0 anel, 1 espalhado, 2 fila), raio (1-5), seguem o principal,
//   escolta própria, renascer (0 individual, 1 em onda), comportamento do grupo (0 igual à vaga, 1 próprio), grupo revida,
//   vida do grupo (0 real, 1 imortal), e três pares acompanhante/quantidade (0 0 = vazio; quantidade negativa = desligado, guardado).
// Guardada por conta em #TRN_<vaga>$ (texto com vírgulas). Principal e acompanhantes precisam de rank B (2) no Bestiário.
//
// Regras do mapa: instância com as flags do guild_vs2 desligadas (nomapflag) e só nobaseexp, nojobexp, nomobloot, nomvploot,
// nopenalty, nomemo e nobranch. Todo monstro do campo (inclusive escravos que o MVP invoca) nasce com o evento
// treino_ctrl::OnDummy, que tira o OnNPCKillEvent (Caçadas, Bounty...); obs_kill o trata como abate de script (Bestiário,
// Observatório e Bossnia não contam).
#ifndef MIDGARD_TREINO_HPP
#define MIDGARD_TREINO_HPP

#include <common/cbasetypes.hpp>
#include <string>

class map_session_data;
struct mob_data;

namespace midgard {
void treino_init();
void treino_final();
/// Monstro dentro de um Campo de Treino (qualquer um: dummy, acompanhante ou escravo invocado).
bool treino_spawn(const mob_data& md);
/// Chamado no mob_spawn, antes de entrar no mapa: dá o evento que corta o OnNPCKillEvent aos monstros do campo.
void treino_on_spawn(mob_data& md);
/// Dummy com vida "Imortal": o golpe que mataria enche a vida de novo (status_damage).
bool treino_immortal(const mob_data& md);
/// Medidor de DPS (#603): ondas de vida ×N vencidas e o total, para o dummy com reserva de vida. false = sem reserva.
bool treino_waves(const mob_data& md, int32& done, int32& total);
/// Testar a rotação (#606): golpe e uso de skill do jogador, vindos do Medidor de DPS (dpsmeter.cpp).
void treino_dps_hit(map_session_data& sd, const mob_data& md, uint16 skill_id, int64 dmg);
void treino_dps_cast(map_session_data& sd, uint16 skill_id, int32 cost);
/// Vida ×N acima de 2 bi: antes do golpe que zeraria a barra, enche a barra com a reserva (status_damage). Dano real.
void treino_reserve(mob_data& md, int64 hit);
/// Principal com "Escolta própria" desligada: mob_summonslave não invoca nada.
bool treino_block_summon(const mob_data& md);
/// Dummy que não revida (ou sem skills): nenhuma skill, nem a de nascimento (mobskill_use).
bool treino_no_skill(const mob_data& md);
/// O personagem está no mapa de um Campo de Treino (qualquer um)?
bool treino_here(const map_session_data& sd);
/// Renascer de graça onde caiu (#1096): tela de morte e Auto Caça. false = fora do campo ou não está morto.
bool treino_revive(map_session_data& sd);
int32 treino_ui(int32 fd, map_session_data* sd, const char* message);
#if __has_include("selftest.cpp")   // só no build de teste (build-test.sh)
std::string treino_trial_test();
std::string treino_revive_test(map_session_data& sd);
#endif
}  // namespace midgard
#endif
