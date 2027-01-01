// Midgard -- em que caixas do jogo cada item já vem (#1162). Ver caixas.hpp (pedidos `vem` e `de`).
//
// "Caixa do jogo" = item usável, de cash ou diverso que entrega outros itens. O conteúdo é lido do que o servidor carregou, com os mods e
// as edições do Editor de itens: grupos do item_group_db citados no script (IG_*), `getitem` e parecidos no próprio script e os pacotes
// do item_packages. É aproximado: item escolhido por conta dentro do script não é visto.
//
// Dá para conseguir? = está à venda na loja de cash, em loja de NPC ou de troca, cai de monstro, é entregue por algum NPC carregado, ou sai
// de outra caixa que dá para conseguir (as nossas contam). Os scripts dos NPCs são lidos uma vez, num thread à parte, para não parar o jogo.

#ifndef MIDGARD_CAIXAS_JOGO_HPP
#define MIDGARD_CAIXAS_JOGO_HPP

#include <common/cbasetypes.hpp>
#include <map>
#include <set>
#include <string>
#include <vector>

namespace midgard {

void caixas_jogo_init();
void caixas_jogo_final();
/// Um item mudou no editor (script, criado, excluído): relê só ele. 0 = relê tudo no próximo pedido.
void caixas_jogo_changed(uint32 id);
/// Caixa -> itens que ela pode dar, em ordem.
const std::map<uint32, std::vector<uint32>>& caixas_jogo_lista();
/// Lê o sorteio de uma caixa do jogo no script original (#1163), se ela dá um item por abertura: grupo com um sorteio só, `.@r = rand(N)` com
/// `if/else if/else` ou um `getitem`. Os pesos são os do jogo: a chance de cada item fica igual. "" = ok; senão, por que não dá.
struct s_jogo_row { uint32 item; int32 weight, qty; };
std::string caixas_jogo_sorteio(uint32 id, std::vector<s_jogo_row>& out);
/// O script de uma caixa do jogo sem os itens de `fora` (#1855): o que fica divide a chance na mesma proporção, e os garantidos continuam. `text` vazio = não sobrou
/// nada. "" = ok; senão, por que não dá (pacote de escolha, sorteio que não sei ler). `tinha` recebe o conteúdo da caixa como o jogo a fez.
std::string caixas_jogo_sem(uint32 id, const std::set<uint32>& fora, std::string& text, std::set<uint32>* tinha = nullptr);
/// Caixas do jogo que dá para conseguir; `seeds` = o que já se consegue por fora (loja de cash e as nossas caixas).
std::set<uint32> caixas_jogo_alcance(const std::set<uint32>& seeds);

}  // namespace midgard

#endif  // MIDGARD_CAIXAS_JOGO_HPP
