// Filtro de Loot (épico 48, #879-#880): o autoloot pega tudo; o filtro tira o que o jogador não quer, em todo mapa ou só num.
// Prévia aprovada: ro-source/docs/lootfiltro/preview.html. Client: patches/LootFiltro.js (widget) e LootFiltroWindow.js (janela).
//
// Regras da CONTA (conta_de: valem para todos os personagens e para os membros do grupo), por item:
//   nunca  -> em todo mapa (tabela midgard_lootf_rule, mapa '*', kind 1)
//   nunca, mesmo com afixo -> como o nunca, sem as proteções de afixo (mapa '*', kind 4, #1325)
//   aqui   -> só naquele mapa (kind 2)
//   livre  -> exceção a um "nunca" naquele mapa (kind 3)
// Item filtrado não entra na mochila nem cai no chão: vira zeny pelo preço de venda ao NPC (com Overcharge, como a loja);
// sem preço, é descartado. O gancho é o autoloot do mob_item_drop (mob.cpp); a Coleta do Auto Caça pula o que o filtro tira.
// Sempre passam: cartas (inclusive de MVP) e prêmio de MVP (não passa pelo autoloot). Conforme as proteções, também passam:
// equipamento com afixo a partir da raridade escolhida (affix_tier), e as regras de afixo do item_guard: lista, porcentagem e combinação (módulo
// GUARD_LOOT, a mesma lista da Reciclagem) e itens fixados no Contador de Loot. O equipamento que cai com afixo segue o caminho
// do drop comum desde a #942 (mobedit_affixes), então também é filtrado.
//
// Opções da conta em midgard_client_data, espaço 'lootf': on (1), tier (2 = Incomum; 0 desliga), pin (0), chat (0), days (30).
// Histórico da conta em midgard_lootf_hist (mapa, item, vezes, zeny), gravado em lote a cada 30 s; "passaram pelas proteções"
// em midgard_lootf_pass (os 50 últimos da conta). A contagem da sessão é do personagem, em memória.
//
// Protocolo (@lootfui <req> <verbo> ...; resposta inteira pela ponte por pacote):
//   get                        -> ok|{"on":1,"tier":2,"pin":0,"chat":0,"days":30,"g":[ids],"h":[ids],"m":[["mapa",[[id,2|3],...]],...]}
//                                 g = nunca; h = os do g que são "mesmo com afixo"
//   set <id> <mapa> take|here|never   -> como o get (transições: take com "nunca" cria a exceção; here tira o "nunca")
//   set <id> <mapa> hard|soft  -> como o get (nunca com | sem o "mesmo com afixo"; as exceções por mapa ficam)
//   del <id> <mapa|*>          -> como o get ('*' tira o "nunca" e as exceções do item)
//   on 0|1 · opt tier|pin|chat|days <n>   -> como o get
//   sub 0|1                    -> ok|1   1 = widget visível: recebe os eventos
//   sess                       -> ok|{"d":[["mapa",id,vezes,zeny,segundos],...],"p":[[id,"mapa","motivo",afixo,valor,segundos],...]}
//   hist                       -> ok|{"d":[["mapa",id,vezes,zeny,segundos],...]}   (até 2.000 linhas, mais vezes primeiro)
//   info <id,id,...>           -> ok|{"d":[[id,venda ao NPC por unidade (com Overcharge),tipo do item],...]}   (até 600)
//   clearhist                  -> ok|1
// Evento (só com sub 1, juntado em 1 s): @@event lootf {"d":[["mapa",id,vezes,zeny],...],"p":[[id,"mapa","motivo",afixo,valor],...]}
// Motivo: tier, affix, perfect, pct (qualquer afixo a partir de X%), combo (favoritos juntos), pin.
#pragma once

#include <common/cbasetypes.hpp>
#include <common/mmo.hpp>

class map_session_data;
struct mob_data;

namespace midgard {

void lootf_init();
void lootf_final();
int32 lootf_ui(int32 fd, map_session_data* sd, const char* message);

/// mob_item_drop, no autoloot: true = o filtro tirou o item (já vendido ou descartado); o drop não vai para a mochila nem para o chão.
bool lootf_drop(map_session_data* sd, const mob_data* md, const item& it);
/// Coleta do Auto Caça: true = o filtro tiraria este item neste mapa (o bot não vai buscar).
bool lootf_blocks(map_session_data* sd, const item& it, int16 m);

}  // namespace midgard
