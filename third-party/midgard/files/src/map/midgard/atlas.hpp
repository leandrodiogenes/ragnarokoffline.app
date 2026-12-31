// Midgard -- Atlas de mapas (épico 22, #338-#346): base de todos os mapas, com títulos, notas e favoritos da conta.
// Substitui o mod world-map-teleport (a migração dos favoritos worldfav.* é o passo 23 do schema).
//
// Pedidos (@atlasui <req> ...; textos livres vão em hex UTF-8 por causa da codificação do chat):
//   cat               -> ok|{"lv":nível,"cur":"mapa atual","maps":[["mapa",tipo,teleporte,flags,nível médio,mín,máx,qtd,raça,%,elemento,nível do elemento,%,
//                                 EXP por HP ×100,MVPs,[[monstro,qtd]]]],"mobs":[[monstro,"nome",nível,raça,elemento,nível do elemento,tamanho,MVP]],"items":[itens que caem]}
//                        tipo: 0 cidade, 1 campo, 2 dungeon, 3 outro (sem monstros). flags: 1 sem Asa de Mosca, 2 sem memo, 4 PvP, 8 GvG, 16 sem Galho,
//                        32 sem salvar, 64 não sai por teleporte. Raça/elemento/nível contam só os monstros comuns (MVP fora).
//   map <mapa>        -> ok|{"mobs":[[monstro,qtd,hp,exp,exp classe,chefe 0|1|2 (2 = MVP),agressivo,rank,abates,próximo rank]],
//                            "drops":[[item,por 100 abates ×1000,[[monstro (0 = drop do mapa),chance em 0,001% com os bônus do personagem]],tipo do item]],"mvp":[[item,chance,monstro]],
//                            "album":[[carta,cópias,meta]],"hist":{"min","kills","exp","loot","last" (segundos),"days":[minutos por dia, 14 dias]}|null}
//   item <id>         -> ok|[["mapa",por 100 abates ×1000],...]   todos os mapas que dão o item, do melhor para o pior (com os bônus de drop)
//   sugg [todos]      (todos = cartas e Bestiário de todos os mapas, para o client filtrar; senão os 8 melhores)
//                     -> ok|{"level":[["mapa",nível médio,EXP por HP ×100]],"cards":[["mapa",[cartas]]],"rank":[["mapa",[[monstro,rank,faltam]]]]}
//   data              -> ok|{"titles":[["mapa","título","nota"]],"favs":[["mapa",0 conta|1 personagem,grupo,ordem,[alvos]]],"groups":[[id,"nome","#cor"]],
//                            "recent":[["mapa",segundos atrás]]}
//   title <mapa> <hex|->              título da conta (até 40 letras; "-" apaga)
//   note <mapa> <parte> <total> <hex|->   nota da conta (até 180 letras), em até 8 partes de até 200 letras hex; grava na última
//   fav <mapa> <0|1> <grupo>          favorito da conta (0) ou só deste personagem (1); um por mapa
//   unfav <mapa> | move <mapa> <grupo> <posição> | targets <mapa> <id,id,...|0> (até 12 alvos do Auto Caça)
//   group <id|0> <#rrggbb> <hex>      cria (0) ou renomeia um grupo -> ok|id   (até 20 grupos, nome até 20 letras)
//   ungroup <id>                      apaga o grupo; os favoritos dele ficam sem grupo
//   visit             grava o mapa atual nos recentes do personagem (20 últimos); a janela manda ao entrar em cada mapa
//   clearrecent | go <mapa>  (teleporte com as checagens da Forja; a resposta sai antes da troca de mapa)
// @ir <texto>: teleporta para o primeiro título, favorito ou mapa que bate com o texto (sem acento, sem maiúsculas).
// Módulo 'atlas', ligado por padrão (@midgard disable atlas desliga a janela e o @ir). Tabelas midgard_atlas_note/fav/group/recent.

#ifndef MIDGARD_ATLAS_HPP
#define MIDGARD_ATLAS_HPP

#include <map>

#include <common/cbasetypes.hpp>

class map_session_data;

namespace midgard {

int32 atlas_ui(const int32 fd, map_session_data* sd, const char* message);
/// @ir <texto>
int32 atlas_go(const int32 fd, map_session_data* sd, const char* message);
/// Mapa carregado (clif_parse_LoadEndAck): grava o recente; origem 1 quando foi o Atlas que teleportou (#356).
void atlas_map_loaded(map_session_data& sd);
/// Um drop foi editado no jogo (#942): o "onde cai" é refeito no próximo pedido, sem esperar os 30 s.
void atlas_drops_changed();
/// Mapa -> monstro -> quantos nascem ali, com os MVPs das Caçadas (guardado por 30 s).
const std::map<uint16, std::map<uint32, uint32>>& atlas_spawns();
/// O mapa tem monstros nascendo e não é cidade (lugar de caça). Barato: a lista de mapas é refeita a cada 5 min (Viagem, #1713).
bool atlas_caca(int16 m);

}  // namespace midgard

#endif  // MIDGARD_ATLAS_HPP
