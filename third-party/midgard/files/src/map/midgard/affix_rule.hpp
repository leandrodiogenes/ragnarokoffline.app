// Midgard -- regra dos afixos (épico 84, DEC-65): costume e shadow nunca têm afixo, e nenhum item tem o mesmo afixo duas vezes.
//
// Mesmo afixo = mesmo id de opção, com qualquer valor ou parâmetro. Entre dois iguais fica o de valor maior: o valor gravado é
// sempre positivo, inclusive nas reduções (conjuração, pós-conjuração, dano recebido), então maior é sempre melhor.
//
// Onde vale:
//  - affix_clean: limpa o item que está nascendo. Chamado no drop (mobedit_affixes), nos grupos de atributos do rAthena
//    (s_random_opt_group::apply: drop, caixas e trocas nativas) e, como rede geral, no pc_additem de todo item novo.
//  - affix_refuse: a alteração no lugar (setitemidx: Oficina, Affix Smith, NPC do hub, Enchanter) não pode piorar o item.
//    Tirar afixo sempre pode, mesmo num item que ainda esteja fora da regra.
//  - afixoregra(<item>, <id1>..<id5>) no script: 0 pode, 1 costume ou shadow, 2 repetido. Para o NPC explicar a recusa antes de cobrar.
// Quem sorteia (caixas.cpp, mobedit.cpp, Oficina) já evita o repetido na hora, para o item não nascer com um afixo a menos.

#ifndef MIDGARD_AFFIX_RULE_HPP
#define MIDGARD_AFFIX_RULE_HPP

#include <common/cbasetypes.hpp>
#include <common/mmo.hpp>

struct item_data;
class map_session_data;

namespace midgard {

enum e_affix_rule : int32 { AFFIX_OK = 0, AFFIX_BANNED = 1, AFFIX_REPEATED = 2 };

/// Costume ou shadow: nunca tem afixo.
bool affix_banned(const item_data& d);
/// O item, com estas opções, está dentro da regra?
int32 affix_rule(const item_data& d, const s_item_randomoption (&opt)[MAX_ITEM_RDM_OPT]);
/// `next` põe algo que a regra proíbe e que `now` ainda não tinha? AFFIX_OK = pode gravar.
int32 affix_refuse(const item_data& d, const item& now, const item& next);
/// Aplica a regra: costume e shadow perdem todos; de cada repetido fica o mais forte, no lugar do primeiro. Devolve quantos saíram.
int32 affix_clean(const item_data& d, item& it);
int32 affix_clean(item& it);
/// Item novo já na mochila (pc_additem). Se um item recriado (Descartes, NPC) perdeu afixo aqui, avisa o jogador.
void affix_born(map_session_data* sd, int32 idx, uint32 log_type);

} // namespace midgard

#endif // MIDGARD_AFFIX_RULE_HPP
