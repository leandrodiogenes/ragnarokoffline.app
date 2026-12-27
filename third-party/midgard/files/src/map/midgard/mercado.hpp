// Midgard -- Mercado Central: motor da economia (#720). Especificação: ro-source/docs/mercado/MOTOR.md.
//
// O núcleo (mercado_core.hpp, C++ puro) simula cada item sozinho, com sorteio fixo por item e dia; este módulo segura
// o motor, anda os itens no relógio, grava no banco (`midgard_mercado_item`, schema v30) e responde ao script do NPC
// `mercado_ctrl` (mod mercado-central) pelo comando `mercado_api(op$, ...)`. O script continua dono da conta do
// jogador (mochila, Armazém, saldo, entregas, histórico pessoal) e das pessoas da rua (nome, aparência, abre/fecha).
//
// mercado_api (sempre devolve texto; "err|..." em erro):
//   cfg <chave> <inteiro>              número do Admin (chaves de docs/mercado/admin/configs.js) -> "ok"
//   nivel                              nível guardado do formato antigo (só a migração do NPC lê; DEC-35)
//   lojas <v1,v2,...> <c1,c2,...>      pessoas da rua abertas (venda e compra): os anúncios/ordens fake são repartidos entre elas
//   registra <item> <valor> <npc> <1 em 1?> [grupo]   item que a tabela não tem (o mercado do script negocia ~22 mil);
//                                      grupo 1 costume, 2 shadow gear: valor cru, o motor multiplica (#769)
//   criados                            "id:preço:categoria:subcategoria:de MVP 0|1;..." itens do Editor de itens à venda (#1072);
//                                      mudou a lista: o motor chama mercado_ctrl::OnCriados
//   ferreiro <item>                    1 = o Ferreiro faz este item, 2 = o Tecelão: não se anuncia nem se encomenda (DEC-71, DEC-75)
//   acompanha                          depois dos números: livro com preço longe do valor novo vai junto (#769) -> quantos
//   ajuste <item> <valor|-1> <comerc.×100|-1> <oferta×100|0>   Admin > Preço de itens
//   p <item>                           preço de mercado (0 = o motor não conhece)
//   info <item>                        "P|menor anúncio|à venda|variação‰|comerciantes×100"
//   precos <id,id,...>                 "id,P;..." (só os que o motor conhece)
//   ref <item>                         "P|menor anúncio fake|maior ordem fake|qtd dela|comerciantes×100|aparece×1000/dia"
//   lista                              "id,menor,qtd,anúncios,var‰;..." itens com anúncio fake
//   ofertas <item>                     "pessoa:cid:qtd:preço;..." anúncios fake do item (pessoa = loja da rua que mostra)
//   loja <pessoa>                      venda: "item:cid:qtd:preço;..."  compra (>1000): "item:bid:qtd:preço;..."
//   ordens                             "pessoa:item:bid:qtd:preço;..." ordens fake abertas (até 400, as maiores)
//   ver <item> <cid>                   "qtd:preço" do anúncio fake, sem comprar (0:0 = não existe mais)
//   pago                               zeny que os comerciantes pagaram hoje ao jogador (estatística; não há teto, DEC-35)
//   ver_ordem <item> <bid>             "qtd:preço" da ordem fake, sem vender (0:0 = não existe mais)
//   compra <item> <cid> <qtd>          "qtd:preço" (0 = já vendido)
//   vende <item> <bid> <qtd>           vende para UMA ordem fake -> "qtd:total"
//   anuncio <n> <item> <qtd> <preço> <refino>     anúncio a.<n> do jogador entra no livro
//   anunref <n> <item> <refino>        acerta o refino de um anúncio que já está no livro (boot, #1281)
//   refino <item> <refino>             zeny que o refino soma ao preço do item limpo (0 = nada)
//   ordem <n> <item> <qtd> <preço>     ordem o.<n> do jogador (pode comprar na hora: ver avisos)
//   cancela <a|o> <n> <item>           -> qtd que sobrou no livro
//   avisos                             "tipo:n:item:qtd:preço;..." e esvazia (a vendeu, o encheu, c comprou na criação)
//   item <id> <página>                 JSON do mercado do item (#722): resumo, livro, dias, eventos (página de 100)
//   dbg <item>                         linha de diagnóstico
//   salva                              grava agora
#ifndef MIDGARD_MERCADO_HPP
#define MIDGARD_MERCADO_HPP

#include <string>
#include <vector>

struct item_data;

namespace midgard {

/// Depois do itemedit_init e do mobedit_init: a oferta lê os itens criados e os drops editados.
void mercado_init();
void mercado_final();
/// Item criado, drop ou mapa mudou nos editores (#1072): o motor acompanha na hora; o relógio confere a cada minuto.
void mercado_sync();
/// Para a aba Dados do Editor de itens: {"p":preço sugerido,"lam":quantos aparecem por dia,"mvp":0|1,"on":à venda,"P":preço de agora,
/// "n":quantos à venda,"menor":menor anúncio}
std::string mercado_ficha(const item_data& d);
std::string mercado_api(const std::string& op, const std::vector<std::string>& args);

}  // namespace midgard

#endif  // MIDGARD_MERCADO_HPP
