// Midgard -- Motor das dungeons próprias (épico 86, #1415 e #1416). Plano: ro-source/docs/dungeons/PLANO.md. As oficiais são o dungeon.cpp.
//
// Uma dungeon é um texto (dungeon_proprias.hpp): linhas "chave=valor" e uma linha "etapa=<tipo>;chave=valor;..." por etapa, na ordem.
// Valor com três números separados por vírgula vale por dificuldade (0 Normal, 1 Difícil, 2 Pesadelo); com um só, vale para todas.
//   nome, mapa, entra=x,y, centro=x,y, nivel, chefe=<monstro>, vida=<milhões>, reviver, tempo=<s>, reacao=<ms que a área leva para encher>
//   etapa=ondas;n=<ondas>;mob=<monstro>;qtd;vida=<milhões>;em=x.y,x.y...
//   etapa=chefe;ate=<% em que a vida para>;usa=brasa,chuva,ajudantes,coroa   (ate=0: até morrer; coroa = círculo em volta dele e, depois, o anel de fora)
//   etapa=selos;prazo=<ms>;vida=<milésimos da vida do chefe>;m=<monstro>@x.y,...   um aceso por vez; os outros e o chefe não tomam dano
//   etapa=escudo;prazo=<ms>;vida=<milésimos>;segura=x.y.raio   quebrar o escudo, ou estar na área segura na hora do golpe
//   Em toda etapa: fala=<texto do chefe>. O texto do guia mora no client (DungeonNossas.js), com as etapas na mesma ordem.
//
// A vida de verdade fica aqui, em 64 bits; a barra do monstro mostra a proporção. O dano nunca passa do piso da etapa.
// Os golpes da dungeon tiram % da vida máxima. Reviver: levantar-se, seja como for, gasta um do grupo; sem nenhum, quem cai fica.
//
// Protocolo (@dungui <req> <verbo>, junto do dungeon.hpp):
//   nossas                     -> ok|{"l":[[id,"nome","mapa",nível,etapas,[vida em milhões],[reviver],[tempo]],...],"g":[["nome",nível],...],"in":0|id}
//   entrar <id> <dificuldade>  -> ok|1 (antes da troca de mapa) | err|motivo
//   sair | repetir | vivo      vivo: manda de novo os avisos abaixo (client recarregado)
// Avisos: @@event dungeon <JSON>, a quem está no mapa:
//   {"k":"luta","id","d":dificuldade,"st":0 chegando|1 contagem|2 luta|3 venceu|4 perdeu,"e":etapa,"s":segundos,"lim":segundos que faltam,"v":reviver,
//    "hp":‰ da vida ou -1,"piso":‰,"x":[feito,total],"pz":ms do prazo,"esc":‰ do escudo,"co":coroa 0|1 fuja|2 volte,"mk":[gid a derrubar agora: guardião aceso, ajudantes],"g":[["nome",% HP,morto],...]}
//   {"k":"area","l":[[nº,tipo 0 perigo|1 segura,x,y,raio,ms ao todo,ms que faltam,raio do miolo livre ou -1],...]}
//   {"k":"fala","q":"quem","t":"texto"}   {"k":"fim","ok":0|1,"por":"motivo","id","d","ms","mortes","g":[["nome",mortes,dano],...]}   {"k":"saiu"}
// Config (módulo `dungeon`): vida_pct (100), dano_pct (100), bot_ms (600, atraso do Auto Caça para sair da área).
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

/// O mapa é de uma dungeon nossa? (nada ali conta em Bestiário, caixas e Observatório)
bool dungeon_aqui(int16 m);
/// Monstros só das dungeons: o Auto Caça sempre os aceita como alvo.
constexpr bool dungeon_mob(int32 id) { return id >= 30900 && id <= 30999; }
/// status_damage: a vida de verdade é a do motor. Devolve o dano que segue no golpe.
int32 dungeon_golpe(block_list* src, mob_data& md, int32 hp);

/// Auto Caça: o ajudante mais perto, que vale mais que o chefe porque o cura. 0 = nenhum ao alcance.
int32 dungeon_prioridade(const map_session_data& sd);
/// Auto Caça: dá para bater neste monstro agora? (guardião apagado e chefe imune: não)
bool dungeon_alvo(const mob_data& md);
enum e_dungeon_bot : int32 { DBOT_LIVRE, DBOT_ANDAR, DBOT_FICAR };
using t_caminho = std::vector<std::pair<int16, int16>>;   // células, sem a de onde sai
/// O que o bot faz por causa das mecânicas: ANDAR para x,y (`cam` traz o caminho), porque está em cima de uma área; FICAR: já está saindo;
/// LIVRE: lugar seguro, luta normal. Com `alvo`, prefere sair para um lugar de onde ainda o alcança.
e_dungeon_bot dungeon_bot(const map_session_data& sd, int16& x, int16& y, const block_list* alvo = nullptr, int32 alcance = 0, t_caminho* cam = nullptr);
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
struct s_motor_visto { int32 estado = -1, etapa = -1, vidas = -1, areas = 0, chefe = 0, alvo = 0, coroa = 0; int64 total = 0, escudo = 0; };
s_motor_visto motor_ver(int16 m);
int16 motor_teste(map_session_data& sd, int32 id, int32 dif);
void motor_passo(int16 m, int64 agora);
void motor_area(int16 m, int16 x, int16 y, int16 r, int32 ms);   // põe uma área e tira as outras
void motor_fecha(int16 m);

}  // namespace midgard

#endif  // MIDGARD_DUNGEON_MOTOR_HPP
