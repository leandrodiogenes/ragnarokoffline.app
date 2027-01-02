// Midgard -- proteções de item contra a reciclagem automática e o Auto Sell (#284, #285).
//
// Duas proteções, da conta inteira, valendo para cada módulo à parte (bits: 1 Reciclagem, 2 Auto Sell, 4 Filtro de Loot):
//  - Kafra: equipamento que já saiu da Kafra pelo menos uma vez (pc_additem com LOG_TYPE_STORAGE/GSTORAGE;
//    a Caixa de Itens também usa esse tipo e não conta). Marca em `midgard_item_kafra`, só daqui para a frente.
//    Liga/desliga por módulo; nasce ligada nos dois. A mesma marca pode ser posta ou tirada à mão pelo menu do item (#290).
//  - Afixos protegidos: lista de afixos (id da opção aleatória) com valor mínimo opcional (0 = qualquer valor).
//    Cada linha diz em quais módulos vale.
//  - Qualquer afixo a partir de X% do máximo (#319, #1885): o máximo é o maior valor que alguma fonte do jogo alcança (affix_top em
//    affix_ceiling.hpp, gerado). Em 100% é o "só perfeito" de antes. Uma chave, módulos e porcentagem (50 a 100); nasce desligada.
//  - Combinação (#1885): N ou mais afixos favoritos (★) no mesmo item, cada um com pelo menos X% do máximo (o de efeito fixo conta
//    só por estar lá). Uma chave, módulos, porcentagem (30 a 100) e N (2 a 4); nasce desligada. Os favoritos são da conta.
//  - Carta equipada (#1282): equipamento com carta (ou encantamento/Selo, que ocupam posição de carta). Liga/desliga para a
//    conta; nasce ligada. É a única que vale também para a ação MANUAL: venda no NPC, Mercado, descarte, chão e extração de
//    afixos (card_locked no pc_can_sell_item e no pc_candrop; os NPCs perguntam por cartaprotegida()). A reciclagem recusa
//    item com carta sempre, com a chave ligada ou não (recycling.cpp: protected_why).
// Nas outras proteções a reciclagem manual continua liberada: a janela só avisa. O refino já era proteção da automática
// (recycling.cpp: auto_list) e do Auto Sell por ID (autoitens.cpp: safe_slot).
//
// Dados em `midgard_client_data`, espaço 'guard' da conta (o @cdata não escreve nele):
//   kafra = <bits>    perfect = <bits>_<0|1>_<%>    combo = <bits>_<0|1>_<%>_<N>    card = <0|1>    a<opção> = <mínimo>_<bits>    f<opção> = 1
//   (perfect só com <bits>, de antes da #1885: ligada em 100%)
// Histórico (#1885): todo item com afixo que cai de monstro para a conta entra em `midgard_afixo_caiu` (30 dias), inclusive o que o
// Filtro de Loot tirou (fonte 0), e toda peça com afixo que sai de caixa ou de baú de dungeon (fonte 1). É só para a janela mostrar o que veio
// e quantos cada regra guardaria. Na primeira vez, sai do picklog.
// Protocolo da janela:
//   @guardui <req> get                         -> ok|{"kafra":3,"perfect":0,"card":1,"affix":[[opção,mínimo,bits],...],"inv":[idx da mochila marcados]}
//   @guardui <req> inv                         -> ok|[idx,...]   (índices do servidor; o client soma 2)
//   @guardui <req> mark <idx> <0|1>            -> ok|[idx,...]   põe/tira a marca à mão (menu do item, #290); só equipamento
//   @guardui <req> set <opção> <mínimo> <bits> -> como o get; bits 0 apaga a linha
//   @guardui <req> kafra <bits>                -> como o get
//   @guardui <req> perfect <bits>              -> como o get (client antigo: liga em 100%)
//   @guardui <req> geral <0|1> <bits> <%>      -> como o get
//   @guardui <req> combo <0|1> <bits> <%> <N>  -> como o get
//   @guardui <req> fav <0|1> <opção,...>       -> como o get
//   @guardui <req> lote <opção:mínimo:bits,...> -> como o get; grava todas ou nenhuma se alguma for inválida; bits 0 apaga
//   @guardui <req> caiu                        -> ok|{"dias":12,"itens":"17:35,13:4;...","dcaixas":5,"caixas":"...","uso":[[opção,vezes],...]}   (uso = afixos vestidos na conta)
// O get traz também "geral":[ligada,bits,%], "combo":[ligada,bits,%,N] e "fav":[opção,...].
//   @guardui <req> card <0|1>                  -> como o get

#ifndef MIDGARD_ITEM_GUARD_HPP
#define MIDGARD_ITEM_GUARD_HPP

#include <set>
#include <string>

#include <common/cbasetypes.hpp>
#include <common/mmo.hpp>

class map_session_data;

namespace midgard {

enum e_guard_module : int32 {
	GUARD_RECYCLE = 1,
	GUARD_SELL = 2,
	GUARD_LOOT = 4,  ///< Filtro de Loot (épico 48): afixos protegidos e afixo perfeito passam pelo filtro (a marca da Kafra não vale)
};

int32 item_guard_ui(const int32 fd, map_session_data* sd, const char* message);

/// Motivo de o módulo não mexer no item: "" (pode), "kafra", "card", "affix:<opção>", "perfect:<opção>" (regra geral em 100%),
/// "pct:<opção>" (regra geral abaixo disso) ou "combo:<opção>" (o primeiro dos favoritos).
std::string guard_why(map_session_data* sd, const item& it, int32 module);
/// Mesmo teste, só sim ou não (Auto Sell, a cada 8 s).
bool guarded(map_session_data* sd, const item& it, int32 module);

/// Alguma das quatro posições tem carta de verdade (carta, encantamento ou Selo)? Forja, criação e pet guardam outra coisa ali.
bool has_card(const t_itemid (&card)[MAX_SLOTS]);
/// Equipamento com carta que a conta protege (#1282): não pode ser vendido, anunciado, descartado nem extraído, nem à mão.
bool card_locked(const map_session_data* sd, const item& it);
/// Só a chave da conta (o NPC confere as cartas do registro que ele guarda).
bool card_guard_on(const map_session_data* sd);

/// Posições da mochila com cópia travada pelo jogador (Alt+clique), para o servidor mexer nos itens de quem está sem client (#1762).
/// Lê o espaço `marks` do personagem (@cdata), que a janela mantém: `l:<item>` = todas as cópias da pilha; `l:e:<item>:<refino>:<cartas>:<afixos>:<extras>`
/// = quantas cópias daquela versão (-1 = todas). Cópias da mesma versão valem o mesmo: trava as de menor posição, como o client ao relogar.
/// `lixo` inclui também as marcadas como lixo (`t:`), que o Guardar deixa na mochila (#1791).
/// false = não conseguiu ler: quem chamou não pode mexer em nada.
bool locked_copies(const map_session_data& sd, std::set<int32>& out, bool lixo = false);

/// O equipamento já saiu da Kafra alguma vez?
bool item_kafra(uint64 uid);
/// pc_additem: o item da posição `idx` acabou de entrar na mochila vindo do armazém.
void item_from_storage(map_session_data* sd, int32 idx);
/// Item recriado por NPC (item_inherit): a marca passa para o unique_id novo.
void item_kafra_inherit(uint64 old_uid, uint64 new_uid);

/// Item com afixo que veio para a conta (#1885): caiu de monstro (entrou na mochila ou o Filtro de Loot tirou) ou saiu de caixa ou baú.
void affix_seen(const map_session_data* sd, const item& it, bool box = false);

void item_guard_init();
void item_guard_final();

}  // namespace midgard

#endif  // MIDGARD_ITEM_GUARD_HPP
