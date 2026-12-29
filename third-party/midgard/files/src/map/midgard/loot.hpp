// Contador de Loot (épico 51, #727): a contagem própria do widget em forma de inventário, com ou sem o Auto Caça.
// Plano: ro-source/docs/loot/PLANO.md; prévia aprovada: ro-source/docs/loot/preview.html; client: patches/LootCounter.js.
//
// Conta o que entra na mochila pela mesma regra de origem do Resumo da Caça e do Álbum (album_card_source): drop, MVP,
// roubo, recompensa de Caçadas/Bounty e saque do grupo. Caixa ou álbum aberto, Kafra, Mercado, compra, troca, correio e item
// largado e pego de volta não contam. O zeny de monstro entra só no total. Tudo por personagem (decisão do usuário).
// É separado do "Drops da sessão" do Resumo: o Limpar daqui não mexe nele, e o Zerar de lá não mexe aqui.
//
// Protocolo (@lootui <req> <verbo> ...; resposta pelo ui_reply, em partes de 180 letras):
//   on 0|1            -> ok|1   começa a contar (o client manda a cada mapa); 1 = widget visível, recebe os eventos
//   off               -> ok|1   para de contar e grava
//   get [0|1]         -> ok|{...} a contagem inteira (0 atual, 1 a de antes do último Limpar) e as opções do personagem
//   clear             -> ok|{...} a atual vira "Última" e começa outra vazia (fixados, metas e ocultados ficam)
//   pin <id,id,...>   -> ok|1   fixados na ordem (até 24; cabe nos 254 bytes do chat)
//   goal <id> <n>     -> ok|1   meta de um item (0 tira)
//   hide <id> 0|1     -> ok|1   ocultar o item da grade (continua no relatório)
// Evento, só com o widget visível e só o que mudou, juntado em 1 s, em linhas que cabem no chat:
//   @@event loot {"d":[[id,qtd,monstro,origem,ordem,NPC un.,carta],...],"z":zeny,"s":inicio}
#pragma once

#include <common/cbasetypes.hpp>

class map_session_data;

namespace midgard {

void loot_init();
void loot_final();
int32 loot_ui(int32 fd, map_session_data* sd, const char* message);

/// pc_additem: `amount` unidades entraram na posição `idx` da mochila.
void loot_item(map_session_data* sd, int32 idx, int32 amount, uint32 log_type);
/// pc_getzeny: zeny ganho (só o de monstro conta).
void loot_zeny(map_session_data* sd, int32 delta, uint32 log_type);
/// O item está fixado no Contador de Loot deste personagem? (Filtro de Loot: proteção "fixados passam".)
bool loot_pinned(map_session_data* sd, int32 nameid);
/// Drop criado por script no abate (Cartões de EXP, #1670): segue o caminho do mob_item_drop. `rate` = chance em 0,01%, comparada com
/// o @autoloot. true = resolvido (entrou na mochila ou o Filtro de Loot tirou); false = quem chamou põe no chão, como no drop normal.
bool loot_autoloot(map_session_data* sd, int32 nameid, int32 rate);

}  // namespace midgard
