// Midgard -- Banco de itens (épico 82, #1310, #1311): de onde vem cada item do jogo e, quando não vem de lugar nenhum, por quê.
// Plano: ro-source/docs/banco-itens/PLANO.md; prévia aprovada: docs/banco-itens/preview.html (caminhos.py e motivos.py são o protótipo desta conta).
//
// Três grupos:
//   0 dá para conseguir   monstro que nasce em mapa (ou chamado por um que nasce, ou de galho que dá para conseguir), drop do mapa, loja de NPC,
//                         loja de cash, caixa nossa, Caçadas, conquista, fabricação, NPC que só pede itens que dá para conseguir (sem quest), e
//                         caixa, troca ou síntese em que tudo o que é preciso dá para conseguir
//   1 depende             só um NPC de quest, evento ligado, instância ou monstro invocado entrega (ou uma caixa que só vem dali)
//   2 sem caminho         o resto
// Motivo: a causa na ponta do caminho, passando de caixa em caixa (CODES em banco.cpp).
//
// A leitura dos scripts de NPC é só texto, num thread à parte, uma vez por boot: números, nomes, grupos IG_* e, quando o item vem de uma variável, as
// listas (setarray, =, explode) que chegam até ela. É aproximada: o que vem de função de outro arquivo ou de variável do jogador não é seguido.
// O resto sai do que o servidor carregou (mob_db, lojas, barter_db...) e é refeito no próximo pedido depois de uma mudança (banco_changed).
//
// Protocolo (@bancoui <req> <verbo>; ok|JSON ou err|texto). ids = diferença do anterior em base 36, com ponto, como no `@caixasui vem`:
//   tudo [versão]   -> {"v":versão,"same":1} se nada mudou; senão {"v","gm":0|1,"s":["ids do grupo 0","ids do grupo 1"],"k":{"mob":"ids",...},
//                      "c":[códigos dos motivos],"w":[[id,código,próxima caixa ou 0,texto],...],"t":[textos],"m":["ids quero incluir","ids não quero"]}
//                      "lo":["só pela loja de cash","na loja e em outro lugar","tirados da loja"] (ids). Só pela loja: sem ela, o item deixa o grupo 0 (vendido, dentro de
//                      pacote, ou feito com algo de lá)
//                      fora de "s" = grupo 2; fora de "w" = nada no servidor entrega. k = itens por tipo de origem (filtro da janela)
//   melhor          -> {"b":[[id,tipo,a,n,mapa],...],"t":[textos],"k":[tipos]}   o melhor caminho de cada item do grupo 0. tipo, a e n:
//                      mob: texto, ppm | map: 0, ppm | own/box: caixa, ppm | cash: 0, preço | shop: texto, preço | barter/synth/craft/ach/hunt/npc: texto, 0
//                      | any (caixa que cai de qualquer monstro): 0, ppm      ppm = partes por milhão; -1 você escolhe, -2 sem dado, -3 pela classe e nível
//   item <id>       -> {"s":grupo,"mob":[[monstro,"nome",nível,mvp,ppm,situação,[[mapa,qtd] até 4],mapas,"quem chama"],...],"map":[[mapa,ppm]],
//                      "any":[[ppm por abate]],"own":[["chave",item da caixa,ppm,ppm por abate,itens]],"box":[[caixa,ppm]],"cash":[[preço,"aba"]],
//                      "shop":[["NPC",mapa,x,y,preço,moeda 0 zeny|1 cash|2 pontos]],
//                      "swap":[["barter","nome",mapa,[[item,qtd]],zeny] ou ["synth",ferramenta,quantos precisa,[itens]] ou ["craft","onde",0,[[item,qtd]]]],
//                      "npc":[["tipo","nome",mapa,x,y,"arquivo",[itens que pede]]]}
//                      situação: 0 nasce, 1 só em instância ou invocado, 2 não nasce, 3 chamado por outro. A chance já tem os bônus do personagem.
//   dentro <id>     -> [[item,ppm],...]   o que sai de uma caixa (do jogo ou nossa)
//   marca <0|1|2> <ids com vírgula>  -> {"n":itens}   0 tira, 1 quero incluir, 2 não quero (da conta)
#pragma once

#include <set>
#include <string>

#include <common/cbasetypes.hpp>

class map_session_data;

namespace midgard {

void banco_init();
void banco_final();
int32 banco_ui(int32 fd, map_session_data* sd, const char* message);
/// Drop, caixa, loja de cash, item ou monstro mudou: a conta é refeita no próximo pedido.
void banco_changed();
/// Grupo de um item (0, 1 ou 2). Faz a conta se for preciso.
int32 banco_grupo(uint32 item);
/// Caixas que só a loja de cash dá, à venda ou dentro de outra (#1855). Uma que também cai de monstro fica de fora.
std::set<uint32> banco_loja_caixas();
/// O que a leitura entende de um texto de NPC: "dá:a,b pede:c quest incerto; ...", um trecho por NPC (selftest).
std::string banco_ler(const std::string& text);

}  // namespace midgard
