// Midgard -- Forja: refino (DEC-13) e grade (DEC-14) seguros. Falha nunca quebra nem reduz: soma chance na próxima tentativa.
// Índices do servidor; o client soma 2.
//   @forgeui <req> list
//     -> ok|{"dust":n,"zeny":n,"ore":{minério:qtd},
//            "gear":[[idx,"uid",item,vestido em,refino,[c0..c3],chance,falhas,incremento,minério,zeny,dust,faixa,qtd de minério]],
//            "grades":[[igual, com grade atual no lugar da faixa, e no fim: refino mínimo, tipo de peça (0 = grade nativa) e faixa]],
//            "bonus":[por tipo, de 1 a 7: [[a,b] de D a A]],"admin":0|1}
//   @forgeui <req> try <uid> <item> <refino> <falhas> <chance> <dust> <zeny> <qtd de minério>
//     -> ok|{"hit":0|1,"refine":n,"failures":n}. Se refino, falhas ou custo não baterem, nada acontece:
//        repetir um pedido não cobra duas vezes.
//   @forgeui <req> gtry <uid> <item> <refino> <falhas> <chance> <dust> <zeny> <qtd de joia> <grade atual>
//     -> ok|{"hit","refine","failures","grade"}. Subir de grade zera o refino, como no nativo.
//   @forgeui <req> bonus <item>  -> ok|{"kind":tipo de peça,"values":[[a,b] de D a A]}. Para o tooltip.
//   @forgeui <req> elist      -> ok|{"gear":[[idx,"uid",item,vestido em,refino,grade,[c0..c3],tipo de peça,faixa,há posição livre,
//                                      [[linha,posição ou -1,nível,chance,falhas,incremento,dust,zeny]]]],"remove":zeny}
//   @forgeui <req> etry <uid> <item> <c0.c1.c2.c3> <posição: -1 = nova> <linha> <nível alvo> <falhas> <chance> <dust> <zeny>
//   @forgeui <req> erem <uid> <item> <c0.c1.c2.c3> <posição> <zeny>   -> ok|{"hit":0|1}
//     Encantamento (DEC-17): grade D libera 1, C libera 2; nível máximo = grade. Custos em ebase_, einc_, edust_, ezeny_ (1 a 4), eremove_1.
//   elist também traz "official":[[idx,"uid",item,vestido em,refino,grade,[c0..c3]]]: peças do item_enchant.yml (DEC-18).
//   @forgeui <req> oget <uid>
//     -> ok|{"groups":[{"id","refine":refino que falta ou 0,"ok":0|1,"order":[posições],"spot":próxima ou -1,"n":ordinal,"seal":para onde o Selo vai ou -1,
//            "last":posição removível ou -1,"pick":[op],"roll":op|null,"pool":[[item,peso]],"up":[op]}],"have":{material:qtd},"remove":zeny}
//        op = [argumento,resultado,zeny oficial,[[material,qtd]],dust,zeny com dust]
//   @forgeui <req> otry <uid> <item> <c0.c1.c2.c3> <grupo> <p|r|u> <argumento> <m|d> <dust> <zeny>   m = materiais, d = dust
//   @forgeui <req> orem <uid> <item> <c0.c1.c2.c3> <grupo> <zeny>   -> ok|{"got":encantamento,"cards":"c0.c1.c2.c3" depois}. Remove o último da ordem.
//     Preços em opick_, opickz_ (1 a 3), oroll_1, orollz_1, oup_1 (por nível) e oremove_1.
//   @forgeui <req> src <item>
//     -> ok|{"spots":[[mapa,chance média por abate em 0,001%,monstros no mapa,dá para teleportar,
//                     [[monstro,nível,chance em 0,001%,qtd,"nome"]]]],"have":n,"level":nível do personagem}
//   @forgeui <req> go <mapa>  -> ok|1 e teleporta. Só mapas com monstros, com as travas de teleporte das Caçadas.
//   @forgeui <req> shop       -> ok|{"ways":[[item,zeny,[[ingrediente,qtd]]]],"have":{item:mochila},"kafra":{item:página 1},"zeny":n}
//   @forgeui <req> quote <receita> <qtd> <cadeia 0|1>
//     -> ok|{"zeny":total,"use":{sai da mochila},"lack":{falta},"max":maior quantidade possível,"ok":0|1}
//        Cadeia: fabrica também os ingredientes que faltam, pela primeira receita de cada um.
//   @forgeui <req> buy <receita> <qtd> <cadeia> <zeny> <estoque atual do item>  -> ok|qtd. Repetir o pedido é recusado.
//   Materiais da Kafra (#765): `list`, `try`, `gtry`, `oget`, `otry`, `shop`, `quote` e `buy` aceitam no fim <origem>:
//     0 (ou nada) só a mochila; 1 a mochila e depois a Kafra; 2 a Kafra e depois a mochila. Contam e tiram de todas as
//     páginas: a que está na memória (principal ou a extra carregada) pelo map-server; as outras direto nas tabelas
//     storage_N. Com lote/Mercado/Auto Store mexendo na Kafra, só a memória conta. `list` traz "kafra":{material:[[página,qtd]]};
//     `try`/`gtry` devolvem "from":[[página (0 = mochila),qtd]]; `shop` traz "kafra" com todas as páginas.
//   @forgeui <req> plan <r|g|e> <uid> <alvo> [linha]  -> ok|[[alvo,chance,incremento,material,qtd,zeny,dust,refino mínimo]]
//     Cada nível até o alvo, para a estimativa do automático (o primeiro com as falhas acumuladas). Grade: só a próxima.
//   Modo automático (#767), várias tentativas num pedido (até 20); a janela pede o próximo lote. Nunca compra nada.
//   @forgeui <req> auto <r|g> <uid> <item> <refino> <grade> <origem> <máx.> <alvo> <1º sucesso 0|1> <piso de zeny> <piso de dust>
//   @forgeui <req> eauto <uid> <item> <linha> <máx.> <nível alvo> <1º sucesso 0|1> <piso de zeny> <piso de dust>
//     -> ok|{"a":[[alvo,chance,acertou,[[página,qtd]]]],"stop":motivo,"why":texto,"refine","grade" (eauto: "level"),"zeny","dust"}
//        motivo: goal (chegou), first, batch (lote cheio: peça de novo), max, refine (grade pede refino; why = mínimo),
//        grade (encantamento pede grade), lack (why = material), zeny/dust (piso), nozeny/nodust, changed, err (why = mensagem).
//   Só GM nível 99:
//   @forgeui <req> cfg        -> ok|{"now":{chave:valor},"def":{chave:padrão},"native":{grupo:[zeny de +1 a +20]}}
//   @forgeui <req> cfgset <chave>=<valor>,...
// Chance e incremento em décimos de 1% (1000 = 100%). Faixa 1 a 6 pelo nível do item, como os chests T1 a T6; 7 = shadow.
// Minério e zeny vêm da tabela nativa (refine.yml, custo normal). Chance = (base + falhas × incremento) × percentual da faixa;
// nível com base 100% é garantido em qualquer faixa.
// Contador em `midgard_enhancement`, por unique_id; vale só para o próximo nível.
// midgard_config, módulo 'refine': base_<nível>, inc_<nível>, dust_<nível>, ore_<nível> (nível alvo, 1 a 20) e, por faixa
// (1 a 7): tier_ (chance %), tzeny_ (% do zeny nativo), tdust_ (% do dust), tore_ (minérios por tentativa). Grade alvo (1 D a 4 A): gmin_ (refino),
// gbase_, ginc_ (%), gjewel_, gdust_, gzeny_. A joia é a do enchantgrade.yml.
// Equipamento comum (DEC-15): chance da grade × tier_ da faixa; bônus em gk<tipo>a_<grade> e gk<tipo>b_<grade>, tipos e
// padrões em BONUS (forge.cpp). Com o módulo desligado, esse bônus some; a grade continua no item.

#ifndef MIDGARD_FORGE_HPP
#define MIDGARD_FORGE_HPP

#include <functional>

#include <common/cbasetypes.hpp>
#include <common/mmo.hpp>

class map_session_data;

namespace midgard {

int32 forge_ui(const int32 fd, map_session_data* sd, const char* message);
/// Soma os bônus de grade do equipamento comum vestido. Chamado pelo status_calc_pc_sub; não acessa SQL.
void forge_bonus(map_session_data& sd);
/// Custo médio, em zeny, de levar o item de +0 a +refine na Forja: tentativas (com a soma por falha) × (zeny + minério), pela
/// configuração de agora. O Dust não entra (decisão do usuário, #1281). `market` dá o preço do minério (0 = o Mercado não vende: usa a receita).
int64 forge_refine_cost(t_itemid nameid, int32 refine, const std::function<int64(t_itemid)>& market);
void forge_final();

}  // namespace midgard

#endif  // MIDGARD_FORGE_HPP
