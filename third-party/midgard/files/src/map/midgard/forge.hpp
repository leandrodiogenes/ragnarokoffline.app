// Midgard -- Forja, refino seguro (DEC-13). Falha nunca quebra nem reduz: soma chance na próxima tentativa.
// Índices do servidor; o client soma 2.
//   @forgeui <req> list
//     -> ok|{"dust":n,"zeny":n,"ore":{minério:qtd},
//            "gear":[[idx,"uid",item,vestido em,refino,[c0..c3],chance,falhas,incremento,minério,zeny,dust,faixa]]}
//   @forgeui <req> try <uid> <item> <refino> <falhas> <chance> <dust>
//     -> ok|{"hit":0|1,"refine":n,"failures":n}. Se refino, falhas ou custo não baterem, nada acontece:
//        repetir um pedido não cobra duas vezes.
// Chance e incremento em décimos de 1% (1000 = 100%). Faixa 1 a 6 pelo nível do item, como os chests T1 a T6; 7 = shadow.
// Minério e zeny vêm da tabela nativa (refine.yml, custo normal). Chance = (base + falhas × incremento) × percentual da faixa;
// nível com base 100% é garantido em qualquer faixa.
// Contador em `midgard_enhancement`, por unique_id; vale só para o próximo nível.
// midgard_config, módulo 'refine': base_<nível>, inc_<nível>, dust_<nível> (nível alvo, 1 a 20); tier_1 a tier_6, tier_7 = shadow.

#ifndef MIDGARD_FORGE_HPP
#define MIDGARD_FORGE_HPP

#include <common/cbasetypes.hpp>

class map_session_data;

namespace midgard {

int32 forge_ui(const int32 fd, map_session_data* sd, const char* message);
void forge_final();

}  // namespace midgard

#endif  // MIDGARD_FORGE_HPP
