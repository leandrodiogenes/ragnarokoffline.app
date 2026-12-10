// Midgard -- Caixa de Itens (#185, #186): um item que guarda outros itens.
//
// A caixa é um item usável com UniqueId (cada uma é única) e NoConsume (#187). O conteúdo é da
// caixa, não do personagem: fica em `midgard_box` pela unique_id dela e acompanha a caixa pela
// Kafra até outro personagem da conta. Cada item guardado mantém tudo o que tinha (refino, cartas,
// opções, grade, vínculo de conta e a própria unique_id, que afixos e selos usam).
//
// Pedidos (o cliente manda req = número do pedido; índice da mochila do cliente = servidor + 2):
//   @caixa <req> cfg                       -> ok|{"item":<id da caixa>,"cap":40,"preco":<zeny>,"gm":0|1}
//   @caixa <req> cfg preco <zeny>          -> ok|<cfg>   só GM 99 (#190); o NPC vendedor (#189) lê o preço a cada clique
//   @caixa <req> lista                     -> ok|[[índice,"uid","nome",usados],...]   caixas na mochila
//   @caixa <req> abrir <índice>            -> ok|<caixa>
//   @caixa <req> guardar <uid> <índice>:<qtd>,...    -> ok|<caixa>   guarda o que puder; "text" diz o que ficou
//   @caixa <req> retirar <uid> <espaço>:<qtd>,...    -> ok|<caixa>   retira o que couber na mochila
//   @caixa <req> tudo <uid>                -> ok|<caixa>   retira tudo o que couber
//   @caixa <req> nome <uid> <hex UTF-8|->  -> ok|<caixa>   até 24 letras; "-" apaga o nome
//   @caixa <req> perdidas                  -> ok|[["uid","nome",usados],...]  caixas da conta com itens que não estão em lugar nenhum
//   @caixa <req> recuperar <uid>           -> ok|<caixa>   uma caixa nova na mochila recebe o conteúdo da perdida
// <caixa> = {"idx":<índice>,"uid":"...","nome":"...","cap":n,"usados":n,
//            "it":[[espaço,id,qtd,identificado,refino,atributo,c1,c2,c3,c4,grade,vínculo,"uid",[[opção,valor,parâmetro],...]],...],
//            "text":"..."}
// Não entram: outra caixa, item equipado (ou na troca rápida), alugado e vinculado a personagem,
// grupo ou clã (vínculo de conta entra). O peso do conteúdo não conta.
// Cada operação salva o personagem e só então grava a caixa (DEC-08, value_save), num só comando.
// Módulo 'caixa', ligado por padrão. Chaves: enabled, item_id (59910), cap (40, até 100), preco.

#ifndef MIDGARD_CAIXA_HPP
#define MIDGARD_CAIXA_HPP

#include <common/cbasetypes.hpp>

class map_session_data;

namespace midgard {

void caixa_final();
int32 caixa_ui(const int32 fd, map_session_data* sd, const char* message);
/// Script `caixa_usar` do item (#187): manda "@@event caixa abrir <índice do cliente>" com a caixa que
/// acabou de ser usada (sd->itemindex; vale também pela barra de atalhos). Sem efeito fora do uso de item.
void caixa_use(map_session_data* sd);

}  // namespace midgard

#endif  // MIDGARD_CAIXA_HPP
