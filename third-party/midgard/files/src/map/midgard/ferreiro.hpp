// Midgard -- Ferreiro (épico 88, DEC-71): faz sets e peças que já existem no jogo e não se consegue. Lingotes na fornalha, em tempo real; a peça sai
// na hora e nunca falha. Nível da CONTA. Plano e números: docs/ferreiro/PLANO.md. Itens, lingotes e primeira seleção: ferreiro_dados.hpp (gerado).
//   @ferui <req> estado <origem>
//     -> ok|{"exp","lv","next":[dentro do nível, o que ele pede],"max":100,"admin":0|1,"zeny","dust","weight":[atual,máximo],"free":slots livres,
//            "npc":como no oficio_npc.hpp (#1918: sem exigência para a linha do Blacksmith e para quem tem o poder do Meister),"longe":nível do Meister no Legado que dispensa o NPC para a conta, 0 = nunca,
//            "agora":segundos do servidor,"fornos":quantos tem,"fila":lingotes por fornalha,"tempo":[segundos por lingote comum, fino, raro],"extra":chance de um a mais em ‰,
//            "f":[[fornalha,lingote,quantos,começo,segundos de cada,já tirados]],"cat":versão do catálogo,"feitos":[lingotes,peças],"bag":{item:qtd},"kafra":{item:[[página,qtd]]}}
//   @ferui <req> catalogo
//     -> ok|{"v":versão,"l":[[lingote,tipo,abates,[[material,qtd]]]],"rec":[[os números de REC, por faixa]],"nv":[nível de cada faixa],"cfg":{},"dung":material padrão,"pes":raro do Pesadelo,
//            "i":[[item,faixa,ligado,só no Ferreiro,material de dungeon,"grupo",quantos dele, 0 = o da receita]],"s":[["id","nome",faixa,nível,"texto","versões",ligado]]}
//        faixa: 1 Médio, 2 Forte, 3 Apelão, 4 Provações (peças de uma classe, com a Marca dela, #1533) (0 e 4 eram os visuais, hoje do Tecelão). "grupo", nome e texto em encodeURIComponent; versões como no ferreiro_dados.hpp.
//        Que lingote a peça pede: o de número (item + k) % quantos há daquele tipo, na ordem de "l". A janela faz a mesma conta.
//   @ferui <req> tenho                    -> ok|{item:qtd} das peças do catálogo (Mochila, vestidas e Kafra)
//   @ferui <req> acende <fornalha> <lingote> <quantos> <origem> <senha>   -> ok|1. Fornalha acesa com o mesmo lingote aceita mais.
//   @ferui <req> coleta <fornalha, 0 = todas> <senha>   -> ok|{"made":{item:qtd},"extra":n,"xp":n,"lv":[antes,depois],"stop":"" ou "full"}
//   @ferui <req> apaga <fornalha> <senha>   -> ok|{"volta":{item:qtd}}: devolve o material do que ainda não ficou pronto
//   @ferui <req> fazer <item> <origem> <senha>   -> ok|{"item","xp","lv":[antes,depois]}
//   Só GM nível 99 (cada mudança avisa todos com @@event ferreiro catalogo):
//   @ferui <req> incluir <faixa> <só 0|1> <material de dungeon ou 0> <grupo ou -> <item,item,...>   -> ok|quantos entraram
//   @ferui <req> muda <faixa|on|so|dung|dungq> <valor> <item,...>   -> ok|quantos       @ferui <req> tira <item,...>   -> ok|quantos
//   @ferui <req> setnovo <faixa> <nível> <nome> <versões>   -> ok|"id"            @ferui <req> setmuda <id> <on|faixa> <valor> | settira <id>   -> ok|1
//   @ferui <req> rec <faixa> <os números de REC, por vírgula>   -> ok|1            @ferui <req> cfgset <chave>=<valor>,...   -> ok|1        @ferui <req> nivel <1 a 100>   -> ok|1
// Na conta principal: #FER_EXP, #FER_LIN (lingotes), #FER_PEC (peças), #FER_F1$ a #FER_F5$ (fornalhas: "lingote quantos começo segundos tirados").
// midgard_config, módulo 'ferreiro': KEYS no .cpp; rec0 a rec4. Tabelas midgard_ferreiro_item e midgard_ferreiro_set (schema v55).
#ifndef MIDGARD_FERREIRO_HPP
#define MIDGARD_FERREIRO_HPP

#include <string>
#include <vector>

#include <common/cbasetypes.hpp>

#include "cozinha.hpp"

class map_session_data;
struct mob_data;

namespace midgard {

void ferreiro_init();
void ferreiro_final();
int32 ferreiro_ui(int32 fd, map_session_data* sd, const char* message);
/// Titan Core: 1 em cada N MVPs. Chamado pelo caixas_kill, depois das mesmas travas de loot.
void ferreiro_kill(const mob_data& md, map_session_data* sd);
/// O que o Ferreiro faz e o que cada um gasta (Banco de itens). O Titan Core vem sem gasto: cai de MVP.
std::vector<s_prato> ferreiro_pratos();
/// O Ferreiro faz este item (e ele está ligado)? O Mercado Central não negocia o que ele faz (DEC-71).
bool ferreiro_faz(uint32 id);

}  // namespace midgard

#endif  // MIDGARD_FERREIRO_HPP
