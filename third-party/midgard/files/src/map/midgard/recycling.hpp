// Midgard -- Central de Reciclagem (DEC-09): equipamento vira Essence Dust, carta vira Card Essence.
// Os materiais ficam na conta (#MG_DUST, #MG_CARD), não na mochila.
// Protocolo da janela (índices do servidor; o client soma 2):
//   @recui <req> list                              -> ok|{token, saldos, itens, protegidos}; carta: [idx,ganho,1,tier,faltam no Álbum,"combos que ainda pedem"]
//                                                     equipamento: [idx,ganho,0,pct,nosell,"proteção da automática"] ("", "kafra" ou "affix:<opção>", item_guard.hpp)
//   @recui <req> sel <token> <idx>[:<qtd>],...     -> ok|<linhas escolhidas até agora>
//   @recui <req> go <token> <linhas> <dust> <card> -> ok|{...}; recusa se a prévia não bater
//
// Automática (DEC-10), desligada por padrão, por personagem. Regras por item no formato do Auto Sell: recicla
// quando houver mais que <gatilho>, mantendo <manter>. Escopo 2 = personagem, 1 = conta.
// Quem dispara (#1762): com client, a janela, a cada 8 s; ela conta as cópias e tira as travadas. Sem client (membro do grupo, morador em
// missão), o servidor, no mesmo ritmo (recycling_auto_tick), com as travas do espaço `marks` do @cdata. Nunca os dois.
// Pedidos da janela:
//   @recui <req> auto get | on <0|1> | set <item> <gatilho> <manter> <ativa> <afixos> <escopo> | del <item>
//   @recui <req> auto setm <gatilho> <manter> <ativa> <afixos> <escopo> <item,item,...>   a mesma regra para vários (#1789)
//                            -> ok|<gravadas>|<recusadas>|<motivo da primeira>|<itens recusados>
//                            (afixos: 0 nenhum, 1 até incomum, 2 até raro, 3 todos; o client filtra pela raridade)
//                            log: [hora, dust, card, itens, quantidades, "nome" de quem reciclou ("" = este personagem)], do grupo inteiro
//                            -> ok|{"on","rules":[[item,gatilho,manter,ativa,afixos,escopo,tem regra no Auto Sell/Store]],"log"}
//   @recui <req> auto list   -> ok|{"token":"a...","items":[[idx, item, ganho, carta, qtd possível]],
//                               "touched":[idx alterados no lugar]}; depois sel e go
// Nunca entra: protegido, refinado, quebrado, com regra no Auto Sell/Store, sem origem válida, protegido pelo item_guard
// (passou pela Kafra, afixo protegido: #284, #285), ou equipamento já
// alterado no lugar (Oficina, Selo...: `midgard_item_touched`), que pode estar sem afixo só por um momento.
// Números em midgard_config, módulo 'recycling' (ver recycling.cpp).

#ifndef MIDGARD_RECYCLING_HPP
#define MIDGARD_RECYCLING_HPP

#include <map>
#include <set>

#include <common/cbasetypes.hpp>
#include <common/mmo.hpp>

class map_session_data;

namespace midgard {

int32 recycling_ui(const int32 fd, map_session_data* sd, const char* message);
void recycling_final();

/// O que um ciclo da automática fez.
struct s_recycled {
	int64 units = 0, dust = 0, card = 0;
};
/// A automática está ligada neste personagem (e o módulo também)?
bool recycling_auto_on(map_session_data* sd);
/// Um ciclo agora, pelas regras dele. Só para quem está sem client; com client não faz nada.
s_recycled recycling_auto_run(map_session_data& sd);
/// O mesmo, no máximo uma vez a cada 8 s: o tique do grupo e o das missões chamam a cada segundo.
void recycling_auto_tick(map_session_data& sd);

// Usado também pela Oficina de Cartas (cards.cpp).
/// 1 normal, 2 miniboss, 3 MVP, pelo álbum; 0 = fora dele.
int32 card_tier(t_itemid id);
/// Cópias que o álbum pede para esse nível.
int32 card_need(int32 tier);
/// Cópias já entregues ao álbum. false = não consegui ler.
bool card_album(map_session_data* sd, std::map<t_itemid, int32>& out);
/// Itens com regra ativa, se a reciclagem automática está ligada neste personagem.
std::set<t_itemid> recycling_ruled(map_session_data* sd);

}  // namespace midgard

#endif  // MIDGARD_RECYCLING_HPP
