// Armário de visuais da conta (épico 69, #1287, #1289, #1292, #1293): o personagem aparece com um visual que a conta registrou, por cima do
// equipamento e do costume, sem ter o item vestido. Plano: ro-source/docs/armario/PLANO.md; prévia aprovada: docs/armario/preview.html.
//
// Visual = lugar + View (o desenho), não o item: vários itens com o mesmo desenho contam uma vez. Lugares: 0 topo, 1 meio, 2 baixo, 3 capa.
// Registrar NÃO gasta nem move o item; basta a conta ter uma cópia identificada em alguma mochila, carrinho ou página da Kafra.
// A coleção, os conjuntos e os desejos são da conta do grupo (conta_de). A escolha é de cada personagem.
//
// Onde muda a aparência: pc_set_costume_view (pc.cpp) chama armario_view depois do costume e antes do setlook_* (scripts e eventos continuam por
// cima). O rAthena já manda a diferença para quem está perto e grava os mesmos campos na tabela `char`, que a seleção de personagem lê.
// Mapa `nocostume`: aparece o equipamento. Sem bônus, sem regra de classe, sexo ou nível.
//
// Troca sozinha (cidade e caça): é do SERVIDOR, por personagem, e vale para membro do grupo sem client. Cidade = MF_TOWN. Quando o tipo de lugar
// muda, o personagem passa a usar o conjunto marcado para ele. Quem escolhe outro visual à mão fica com ele até a próxima mudança de lugar.
// O gancho resolve na hora de carregar o mapa; o relógio de 1 s cobre qualquer outro caminho. Nada de SQL no gancho: tudo na memória (lido no
// init), e o que mudou é gravado pelo relógio.
//
// Protocolo (@armui <req> <verbo> ...; ok|JSON ou err|texto). Visual num lugar: 0 = do equipamento, -1 = escondido, >0 = View registrada.
//   get                                 -> {"on":1,"preco":0,"gm":0|1,"me":cid,"v":[[lugar,view,item],...],"c":[[id,"nome64",topo,meio,baixo,capa],...],
//                                          "d":[[lugar,view,item],...]}
//   tenho                               -> {"i":[[item,cópias,com refino, carta ou afixo],...]}   só itens com visual, da conta inteira
//   reg <lugar>.<view>,...              -> {"n":registrados,"z":zeny pago}   recusa o que a conta não tem
//   grupo                               -> {"g":[[cid,"nome",classe,base,0 fora|1 no jogo|2 você,sexo,cabelo,cor do cabelo,cor da roupa,roupa,
//                                          [equipamento ×4],[escolha ×4],conjunto,trocar sozinho,conjunto da cidade,conjunto da caça,0|1 cidade|2 caça],...]}
//   vestir <cid,...> <t> <m> <b> <c>    -> {"n":1}   escolha à mão
//   vestir <cid,...> conj <id>          -> {"n":1}
//   auto <cid,...> <0|1> <cidade> <caça>-> {"n":1}   conjunto 0 = não trocar naquele lugar; ligado, já veste o conjunto do lugar de agora
//   salvar <id ou 0> <nome64> <t> <m> <b> <c> -> {"id":n}   mudar um conjunto muda quem está usando
//                                          4000000000 é o conjunto fixo "só o equipamento" (vale no vestir e no auto)
//   excluir <id>                        -> {"n":1}   quem usava continua com a mesma aparência
//   desejo <lugar> <view> <item> <0|1>  -> {"n":1}
//   ligar <0|1> · preco <zeny>          -> {"n":1}   só GM 99
// Avisos para quem tem a conexão: @@event armario mudou <cid> | desejo <lugar> <view> <item> <nome> | mercado <lugar> <view> <item> <preço>
#pragma once

#include <common/cbasetypes.hpp>
#include <common/timer.hpp>

class map_session_data;

namespace midgard {

void armario_init();
void armario_final();
int32 armario_ui(int32 fd, map_session_data* sd, const char* message);
/// pc_set_costume_view: troca os visuais já calculados (sd.status.head_* e robe) pela escolha do personagem.
void armario_view(map_session_data& sd);
/// pc_additem: item que entrou na posição `idx`; avisa se o visual dele está nos desejos da conta.
void armario_item(map_session_data* sd, int32 idx, uint32 log_type);

/// Uma volta do relógio (o timer de 1 s chama; o selftest também).
void armario_tick(t_tick tick);

}  // namespace midgard
