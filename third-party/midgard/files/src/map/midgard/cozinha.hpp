// Midgard -- Cozinha (épico 81): pratos em lote, com um nível de Cozinha da CONTA que sobe cozinhando. Qualquer classe usa.
// Receitas: cozinha_receitas.hpp (gerado por docs/cozinha/gerar.py), com as mudanças e as criações do GM por cima.
// Regras e números: COZINHA-PROJECT.md. Produção em lote, plano e Kafra: craft.hpp e stock.hpp, comuns à Alquimia.
//   @cozui <req> list <origem>
//     -> ok|{"exp":EXP total,"lv":nível,"next":[EXP dentro do nível, EXP que o nível pede],"max":100,"admin":0|1,"zeny":n,"weight":[atual,máximo],"free":slots livres,
//            "cfg":{chaves de configuração},"tot":[pratos,caprichados,queimados],
//            "tec":[queima devolve metade 0|1,capricho +‰,porção a mais %,não gasta %,EXP +%,capricho em dobro 0|1],
//            "r":[[receita,item,nível,EXP por prato,chance ‰,capricho ‰,média por uso ×100,mín.,máx.,prato caprichado ou 0,média dele ×100,pratos feitos,família,zeny,[limite por dia,usos de hoje],criada 0|1,
//                  [[material,qtd por uso]],[feitos sem usar,limite que ainda dá EXP ou 0 = sem limite,feitos que dão EXP ao usar]]],
//        A EXP por prato é a soma das duas partes: fazer dá (100 - cfg.usar)% e usar dá cfg.usar% (#1341).
//            "bag":{item:qtd},"kafra":{item:[[página,qtd]]},"ped":{"l":[[receita,pedidos,feitos]],"xp":EXP de cada um,"all":EXP dos três,"swap":trocas que restam hoje},"npc":como no oficio_npc.hpp (#1437),"mesa":"espaços ativos, como no mesa.hpp"}
//        Capricho: sai o prato caprichado; sem ele, a porção vem em dobro. A janela soma o bônus do ponto certo.
//   @cozui <req> plan <receita> <usos> <origem> <cadeia 0|1>
//     -> ok|{"steps":[[receita,usos,esperado ×100]],"use":{},"lack":{},"max":n,"why":motivo ou ""}
//   @cozui <req> make <receita> <usos> <origem> <cadeia> <ponto 0|1 bom|2 perfeito> <senha>
//     -> ok|{"a":[[receita,usos,saiu,[[material,[[0 = mochila ou página,qtd]]]],[deram certo,caprichados,queimados,sem gastar]]],"made":{item:qtd},"left":n,"stop":motivo,"why":texto,
//            "noexp":unidades que não deram EXP por já haver muitas sem usar,"xp":EXP ganha,"lv":[antes,depois],"first":[receitas feitas pela 1ª vez],"star":[[receita,estrelas]],"ped":[pedidos que fechou, 0 a 2; 3 = os três]}
//        Motivos e senha: iguais aos da Alquimia (alquimia.hpp). O ponto vale só para a receita pedida, até ponto_lote usos, e é a janela que mede: o servidor confia nela.
//   Aviso @@event cozinha nivel <antes> <depois>: subiu de nível usando um prato (não cozinhando).
//   @cozui <req> guardar <produção> <página>   -> ok|1 e, no fim, @@event cozinha guardou <produção> <página> <unidades> <erro ou nada>
//   @cozui <req> troca <0 a 2>                 -> ok|1; troca um pedido do dia ainda não feito (3 por dia)
//   @cozui <req> mesa   -> ok|"<espaço>:<item>:<ms que faltam>:<ms ao todo>,..." ou "-"
//   Os dois abaixo são da barra de buffs (BuffBar.js, #1645) e valem também para a Alquimia, com a Cozinha desligada:
//   @cozui <req> estoque <item,item,...>   -> ok|{"k":{item:[[página,qtd]]},"b":1 = Kafra ocupada, lista incompleta}
//   @cozui <req> usar <item>   -> ok|0 usou o da mochila, ok|1 tirou 1 da Kafra e usou
//   Só GM nível 99:
//   @cozui <req> cfg | cfgset <chave>=<valor>,...   -> ok|{"now":{},"def":{},"low":{},"high":{}}
//   @cozui <req> nivel <1 a 100>               -> ok|1; põe a conta neste nível (teste)
//   @cozui <req> rec      -> ok|{"own":[[id,"texto"]],"game":[[id,"texto original","mudança ou nada"]]}
//   @cozui <req> recset <id | 0 = nova> <texto>   -> ok|id. texto: on=0|1;i=item;n=nível;e=EXP em %;lo=;hi=;t=prato caprichado ou 0;p=chance no nível da receita, em ‰;
//        z=zeny;d=limite por dia da conta;f=família;m=material.qtd,...
//   @cozui <req> recdel <id>   exclui a criada; na que veio pronta, volta à original.      @cozui <req> rechist <id> -> ok|[["data","autor","texto"]]
//        Vale na hora e manda @@event cozinha receitas a todos. Criadas: 1000 a 1299, que não se repetem.
// Na conta principal: #COZ_EXP, #COZ_TOT, #COZ_CAP, #COZ_QUE, #COZ_N<receita> (pratos que deram certo: a maestria), #COZ_D<receita> (limite do dia), #COZ_S<item> (saldo, craft.hpp), #COZ_PED$ (pedidos).
// midgard_config, módulo 'cozinha' (ligado por padrão): ver KEYS no .cpp; receitas nas chaves r<id>.

#ifndef MIDGARD_COZINHA_HPP
#define MIDGARD_COZINHA_HPP

#include <utility>
#include <vector>

#include <common/cbasetypes.hpp>

class map_session_data;

namespace midgard {

int32 cozinha_ui(const int32 fd, map_session_data* sd, const char* message);
void cozinha_init();
void cozinha_final();
/// Pratos ligados e o que cada um gasta (Banco de itens, #1310).
struct s_prato { uint32 item; std::vector<std::pair<uint32, uint32>> need; };
std::vector<s_prato> cozinha_pratos();
/// Item gasto (comido, bebido) ou posto numa receita: dá a parte da EXP que fica para o uso, se foi a conta que fez (#1341). Chamado pelo obs_item.
void cozinha_usou(map_session_data& sd, uint32 item, int64 units);
/// Quanto a duração deste prato aumenta com as estrelas da receita, em % (mesa.cpp).
int32 cozinha_duracao(const map_session_data& sd, uint32 item);
/// Minutos que cada efeito da mesa perde na morte (mesa.cpp).
int32 cozinha_morte();
/// Nível de Cozinha da conta.
int32 cozinha_level(const map_session_data* sd);

}  // namespace midgard

#endif  // MIDGARD_COZINHA_HPP
