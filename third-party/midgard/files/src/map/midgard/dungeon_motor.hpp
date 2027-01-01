// Midgard -- Motor das dungeons próprias (épico 86, #1415 e #1416). Plano: ro-source/docs/dungeons/PLANO.md. As oficiais são o dungeon.cpp.
//
// Uma dungeon é um texto (dungeon_proprias.hpp): linhas "chave=valor" e uma linha "etapa=<tipo>;chave=valor;..." por etapa, na ordem.
// Valor com três números separados por vírgula vale por dificuldade (0 Normal, 1 Difícil, 2 Pesadelo); com um só, vale para todas.
//   nome, mapa, entra=x,y, centro=x,y, nivel, chefe=<monstro>, vida=<milhões>, reviver, tempo=<s>, reacao=<ms que a área leva para encher>,
//   golpe e calor=<% da vida máxima; o equipamento corta até 60% disso>
//   etapa=ondas;n=<ondas>;mob=<monstro>[;mob2];qtd;vida=<milhões>;em=x.y,x.y...
//   ab_mais=<s>: no Abismo, segundos além da % do tempo (a dungeon tem etapa de duração fixa)
//   elem=<fogo|gelo|mar|luz|trevas|tempo>: o elemento da lança e da onda. parado=1: o chefe não anda. sala=<raio que cobre a sala, 26>. chefe2=<monstro>: gêmeas, cada uma com metade da vida.
//   fogo=x.y,... (fogueiras) | relogio=<raio das 12 horas> | tab=x,y,casa,quantas (tabuleiro) | coracao=<monstro>@x.y, coracao_vida, coracao_fim=<texto> (perdeu)
//   ajudante, ajudante_vida=<milhões>, ajuda_em=x.y,... (com coracao, os ajudantes vão até ele)
//   etapa=chefe;ate=<% em que a vida para>;usa=<golpes>   (ate=0: até morrer; coroa = círculo em volta dele e, depois, o anel de fora;
//     golpe = a cada 3 s em quem ele mira, ou lança de fogo de longe com metade; calor = a sala toda, a cada 12 s. Pedem golpe= e calor=)
//   etapa=selos;prazo=<ms>;vida=<milésimos da vida do chefe>;m=<monstro>@x.y,...   um aceso por vez; os outros e o chefe não tomam dano
//   etapa=escudo;prazo=<ms>;vida=<milésimos>;segura=x.y.raio   quebrar o escudo, ou estar na área segura na hora do golpe
//   etapa=selos;...;livre=1;acende=1   livre: todos tomam dano, em qualquer ordem; acende: cada um que cai vira fogueira
//   etapa=salvos;n=<rodadas>;tipo=horas|casas|ilhas;ilhas=<quantas>;em=x.y,... (ilhas);raio;prazo=<ms>;some=<ms até sumir do chão, 0 = nunca>;pct   fora de uma casa segura na hora: perde pct
//   etapa=defender;n;mob;qtd;vida;em=x.y,...;cada=<ms entre ondas>[;para=x.y,...;chega=<% da sala>]   só andam até o coração, ou de cada em= até o seu para=
//   etapa=fuga;ate=x.y;portoes=x.y.raio,...;mob;qtd;vida;folga=<ms até a maré sair>;passo=<ms a cada 7 células>;largura   chegou um, chegam todos
//   Golpes grandes, um por vez (usa=): ponteiro (fatias que giram), grade (listras e depois os vãos), xadrez (movimento de uma peça; pede tab), polar (cada um no lado do Sol ou da Lua),
//     partilha (meteoro que se divide entre quem está no círculo), bomba (leve para longe do grupo), puxao (redemoinho), salvos (uma rodada; mesmos campos da etapa). Também: linha (lanças), frio (pede fogo).
//   As de 29/12 (#1572 a #1575, #1648 a #1657). Em qualquer etapa: sala=x.y (o grupo inteiro muda para lá, e o centro também) | novo=<monstro>;vida=<milésimos> (outro chefe) |
//     chao=<raio>[;encolhe=<ms>] (a borda da sala cai e, com encolhe, continua caindo) | liga=<golpe>,... (nos selos livres: cada peça que cai desliga o golpe dela, na ordem de m=)
//   etapa=escolta;por=x.y,...   a lanterna (lanterna=<monstro>) anda por ali, só com alguém dentro da luz (luz=<raio>)
//   etapa=dominar;em=x.y,...;de=x.y,...;raio;precisa=<ms>   ficar nos pontos, um de cada vez, enquanto as ondas vêm de de=
//   etapa=entrega;n   levar n minérios (minerio=x.y,...) até a forja (forja=x.y)          etapa=raios;n   levar o raio a um para-raios (pararaio=x.y,...)
//   Golpes: luz (o chefe só apanha dentro dela), raio (persegue um), sequencia (placas=x.y,...: decorar e repetir), muralha (parede com um vão), terreno (terreno=x.y,...: fora do aceso, 1/5 do dano),
//     ampulheta (ampulheta=x.y,...; relogio_mob; relogio_vida: se não quebrar, o chefe volta à vida que tinha), copias (quatro falsos), perto (só de até 3 células fere), investida (na parede, o dobro),
//     cobrir (o golpe vai no coração; quem está na faixa segura por ele), almas (o que cai deixa uma luz: quem passa se cura; senão, volta ao chefe), couraca (só o minério entregue na forja a abre; pede minerio e forja)
//   Provações (#1533): classe=<nome em inglês; com " / " serve para as duas> no alto do texto: solo, e toda lista de CINCO números é por grau (I a V). Golpes delas:
//     salta (o chefe some e aparece longe), aura (círculo em volta dele), astros (astros=x.y,x.y,x.y: só de dentro do aceso o golpe vale), elementos (o escudo troca de elemento).
//     coracao_cura=<ms>: quem fica a até 5 células do coração devolve 1 de vida a ele nesse tempo.
//   Em toda etapa: fala=<texto do chefe>. O texto do guia mora no client (DungeonNossas.js), com as etapas na mesma ordem.
//
// A vida de verdade fica aqui, em 64 bits; a barra do monstro mostra a proporção. O dano nunca passa do piso da etapa.
// Os golpes da dungeon tiram % da vida máxima. Reviver: levantar-se, seja como for, gasta um do grupo; sem nenhum, quem cai fica.
//
// Protocolo (@dungui <req> <verbo>, junto do dungeon.hpp):
//   nossas                     -> ok|{"l":[[id,"nome","mapa",nível,etapas,[vida em milhões],[reviver],[tempo]],...],"off":[ids desligados],"gm":0|1,"g":[["nome",nível],...],"in":0|id}. Os números já são os do Configurar
//        "pv":[[id,"nome","mapa",nível,"classe",[vida em milhões por grau],[reviver],[tempo],[vida sem o bot],[tempo sem o bot]],...]   as Provações
//   entrar <id> <dificuldade ou grau> [passe] [mao]  -> ok|1 (antes da troca de mapa) | err|motivo. passe: gasta um Dungeon Pass se estiver fechada; mao: Provação sem Auto Caça
//   premios, bau, compra, semana, pcfg, pcfgset   prêmios, loja e dias da semana: dungeon_premio.hpp
//   rank quadro | lista ... | pessoas              vitórias guardadas: dungeon_rank.hpp
//   cfg                        -> ok|{"g":{"vida_pct":[padrão,agora],...},"k":{"chave":[mín,máx],...},"l":[[id,"nome",desligada,{"chave":[padrão x3,agora x3],...}],...]}   (GM 99)
//   cfgset 0 vida_pct=100;...  | cfgset <id> [off=1;][<dificuldade>.<chave>=<valor>;...]   o texto inteiro da dungeon: o que faltar volta ao padrão. Chaves: AJUSTES no .cpp
//        "ab":{"ate":nível do Abismo já vencido pela conta,"vida":[‰ da vida do Pesadelo, do I ao X],"tempo":% do tempo do Pesadelo,"mais":[[id,segundos a mais],...],"cica":% por cicatriz,"bot":[atraso em ms, a mais por nível],"dupla":nível,"rev":até que nível alguém levanta,"arc":[Arcano da próxima luta (1 a 18, ordem de ARCANOS),dá para virar outra hoje 0|1,máscara dos que a conta já ganhou,a partir de que nível,máscara das invertidas]}
//   O Abismo (#1828) é a dificuldade 11 a 20 (I a X) em entrar, no aviso de luta e de fim, e no ranking. Só dungeon já vencida no Pesadelo; vencer o nível n em qualquer uma abre o n+1.
//   virar                      -> ok|<novo Arcano>   uma vez por dia; sem isso, a carta só muda quando a conta vence com ela (#1829)
//   sair | repetir | vivo      vivo: manda de novo os avisos abaixo (client recarregado)
// Avisos: @@event dungeon <JSON>, a quem está no mapa:
//   {"k":"luta","id","arc":Arcano ou 0,"d":dificuldade,"st":0 chegando|1 contagem|2 luta|3 venceu|4 perdeu,"e":etapa,"s":segundos,"lim":segundos que faltam,"v":reviver,
//    "hp":‰ da vida ou -1,"piso":‰,"x":[feito,total],"pz":ms do prazo,"esc":‰ do escudo,"co":coroa 0|1 fuja|2 volte,"ca":segundos para o calor, nos 3 últimos (0 = não vem),"mk":[gid a derrubar agora: guardião aceso, ajudantes],"g":[["nome",% HP,morto],...]}
//    "hp2":‰ da segunda chefe ou -1,"cor":[vida do coração,ao todo],"av":["mecânica",n,ms,"quem"]; em g, a 5ª posição é a % de vida máxima que as cicatrizes tiram; a 4ª: frio 1 a 10, 11 Sol, 12 Lua, 13 bomba, 14 minério, 15 raio. "ch": o id do chefe da vez
//   {"k":"area","l":[[nº,tipo,x,y,raio,ms ao todo,ms que faltam,raio do miolo livre ou -1,forma 0 círculo|1 retângulo|2 fatia,graus,meia largura ou meia abertura,ms até sumir ou 0,gid que a carrega],...]}
//     tipo: 0 perigo, 1 segura, 3 fogueira, 4 meteoro dividido, 5 bomba, 6 hora, 7 Sol, 8 Lua, 9 água, 10 barreira, 11 redemoinho, 12 luz, 13 abismo, 14 ponto a dominar (meia largura = progresso, 0 a 1000), 15 minério ou alma, 16 forja, 17 para-raios (1 = já usado), 18 raio,
//       19 placa, 20 mostra a ordem das placas, 21 a 24 terreno (água, terra, fogo, vento), 25 de perto, 26 cobrir, 27 laço do The Lovers. Fogueira, água e barreira duram 1 h (até o servidor tirar)
//   {"k":"premio","id","p":{"bau":há baú para abrir 0|1,"novo":saiu agora 0|1,"rec":recorde 0|1,"antes":ms}}   {"k":"minuto","q":"quem usou o Borrowed Minute"}
//   {"k":"fala","q":"quem","t":"texto"}   {"k":"fim","ok":0|1,"por":"motivo","id","d","ms","mortes","g":[["nome",mortes,dano,maior golpe,áreas levadas,classe],...],"pos":[lugar no ranking,de quantas]}   {"k":"saiu"}
// Config (módulo `dungeon`): vida_pct (100), dano_pct (100), bot_ms (600, atraso do Auto Caça para sair da área), ab_* (o Abismo: GERAIS no .cpp) e aj_<id> (texto do cfgset, só o que saiu do padrão).
//   vida_pct, dano_pct e bot_ms valem na hora (a vida, na próxima luta); aj_<id>, na próxima entrada ou no Tentar de novo: a corrida guarda uma cópia já ajustada.
#ifndef MIDGARD_DUNGEON_MOTOR_HPP
#define MIDGARD_DUNGEON_MOTOR_HPP

#include <string>
#include <utility>
#include <vector>

#include <common/cbasetypes.hpp>

class map_session_data;
struct block_list;
struct mob_data;

namespace midgard {

void motor_init();
void motor_final();
/// Verbos das dungeons próprias. "" = já respondeu. false = não é daqui.
bool motor_ui(int32 fd, map_session_data& sd, const std::string& req, const std::string& verbo, const std::string& resto, std::string& out);

/// A classe do personagem é esta? ("Windhawk", "Sky Emperor", "Cardinal", "Arch Mage"; montado também conta)
bool dungeon_classe(const map_session_data& sd, const std::string& classe);
std::string dungeon_nome(int32 id);
/// Provação sem Auto Caça: aqui o bot não age.
bool dungeon_sem_bot(const map_session_data& sd);
/// O mapa é de uma dungeon nossa? (nada ali conta em Bestiário, caixas e Observatório)
bool dungeon_aqui(int16 m);
/// Monstros só das dungeons: o Auto Caça sempre os aceita como alvo.
constexpr bool dungeon_mob(int32 id) { return id >= 30800 && id <= 30999; }
/// status_damage: a vida de verdade é a do motor. Devolve o dano que segue no golpe.
/// `inteiro`: o golpe antes do corte em 2.147.483.647, que aqui vale por completo (#1828).
int32 dungeon_golpe(block_list* src, mob_data& md, int32 hp, int64 inteiro = 0, uint16 skill_id = 0);
/// Arcanos (#1830): quanto de uma cura entra (status_heal). Negativo = machuca.
int64 dungeon_cura(const block_list& bl, int64 hp);
/// The Hermit: cura e buff de outra pessoa não pegam (skill_castend_nodamage_id).
bool dungeon_isolado(const map_session_data& de, const map_session_data& em, uint16 skill_id);
/// Abismo: % da vida máxima que as cicatrizes deste personagem tiram agora (status_calc_pc e SCB_MAXHP).
int32 dungeon_cicatriz(const map_session_data& sd);

/// Auto Caça: o ajudante mais perto, que vale mais que o chefe porque o cura. 0 = nenhum ao alcance.
int32 dungeon_prioridade(const map_session_data& sd);
/// Auto Caça: dá para bater neste monstro agora? (guardião apagado e chefe imune: não)
bool dungeon_alvo(const mob_data& md);
enum e_dungeon_bot : int32 { DBOT_LIVRE, DBOT_ANDAR, DBOT_FICAR };
using t_caminho = std::vector<std::pair<int16, int16>>;   // células, sem a de onde sai
/// O que o bot faz por causa das mecânicas: ANDAR para x,y (`cam` traz o caminho), porque está em cima de uma área; FICAR: já está saindo;
/// LIVRE: lugar seguro, luta normal. Com `alvo`, prefere sair para um lugar de onde ainda o alcança.
e_dungeon_bot dungeon_bot(const map_session_data& sd, int16& x, int16& y, const block_list* alvo = nullptr, int32 alcance = 0, t_caminho* cam = nullptr);
/// O grupo defende alguém aqui (o coração)? O bot não se afasta atrás do alvo só para usar outra habilidade (#1742).
bool dungeon_defende(const map_session_data& sd);
/// Há área no chão agora? Só então valem as três de baixo.
bool dungeon_areas(const map_session_data& sd);
/// Dá para andar direto até x,y sem pisar em área?
bool dungeon_livre(const map_session_data& sd, int16 x, int16 y);
/// O passo em andamento vai entrar numa área?
bool dungeon_cruza(const map_session_data& sd);
/// Volta pelos lados até a célula mais perto de onde x,y está ao alcance (com linha livre), sem pisar em área. Vazio e true: já alcança. false: não há como.
bool dungeon_caminho(const map_session_data& sd, int16 x, int16 y, int32 alcance, t_caminho& cam);

/// Para o autoteste: confere um texto ("" = certo) e adianta o motor até `agora` num mapa.
std::string motor_confere(const std::string& texto);
struct s_motor_visto { int32 estado = -1, etapa = -1, vidas = -1, areas = 0, chefe = 0, chefe2 = 0, alvo = 0, coroa = 0, coracao = 0, portao = 0, frio = 0; int64 total = 0, escudo = 0; int32 cicatrizes = 0, duplas = 0, lim = 0; std::string aviso; };
s_motor_visto motor_ver(int16 m);
int16 motor_teste(map_session_data& sd, int32 id, int32 dif);
void motor_passo(int16 m, int64 agora);
void motor_area(int16 m, int16 x, int16 y, int16 r, int32 ms);   // põe uma área e tira as outras
void motor_fecha(int16 m);

}  // namespace midgard

#endif  // MIDGARD_DUNGEON_MOTOR_HPP
