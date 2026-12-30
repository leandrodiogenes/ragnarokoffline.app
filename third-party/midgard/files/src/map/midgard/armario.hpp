// Armário de visuais da conta (épico 69, #1287, #1289, #1292, #1293, #1386): o personagem aparece com um visual que a conta registrou, por cima do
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
// Registrar sozinho (#1386): opção da conta (midgard_armario_conta). Item que entra na mochila (armario_item) ou é identificado (armario_identificou)
// só confere a memória; visual novo vai para uma fila, e o relógio de 1 s grava todos num INSERT e manda um aviso só. A varredura da conta inteira
// roda ao ligar a opção, e uma vez no próximo `get` depois que o preço volta a 0 ou o Armário é religado. Com preço, fica parado: nunca gasta zeny.
//
// Efeito e Pegada (#1719): dois lugares a mais, 4 e 5, em que o "view" é o número do efeito (HAT_EF_* e FOOTPRINT_EF_*) que o script do item liga. Item com
// desenho e efeito registra os dois; o mesmo efeito em itens diferentes conta uma vez; carta de efeito vale, sem gastar. Um de cada por vez. O rAthena
// continua dono da lista de efeitos do equipamento (unit_data.hatEffects, que os scripts ligam e desligam): aqui só se decide o que APARECE, no
// clif_hat_effects (quem passa a ver) e no buildin_hateffect (mudou na hora). Lugar 0 = os do equipamento, como sempre; -1 ou um escolhido tapam os dele.
//
// Protocolo (@armui <req> <verbo> ...; ok|JSON ou err|texto). Visual num lugar: 0 = do equipamento, -1 = escondido, >0 = View registrada.
//   get                                 -> {"on":1,"preco":0,"camadas":limite,"sozinho":0|1,"gm":0|1,"me":cid,"v":[[lugar,view,item],...],"c":[[id,"nome64",topo,meio,baixo,capa,"pilha","donos"],...],
//                                          "fx":[[conjunto,efeito,pegada],...] só os que têm,"d":[[lugar,view,item],...],"novos":[[lugar,view],...],"quando":[s,...]}   novos: registrados que o jogador ainda não clicou (#1470)
//                                          quando: data de registro de cada um, em segundos desde 1970, na mesma ordem do "v"
//   tenho                               -> {"i":[[item,cópias,com refino, carta ou afixo],...]}   só itens com visual, da conta inteira
//   reg <lugar>.<view>,...              -> {"n":registrados,"z":zeny pago}   recusa o que a conta não tem
//   visto <lugar>.<view>,... | *        -> {"n":1}   deixam de ser novos (* = todos)
//   sozinho <0|1>                       -> {"n":registrados agora}   registrar sozinho, da conta; ligar varre o que a conta já tem
//   grupo                               -> {"g":[[cid,"nome",classe,base,0 fora|1 no jogo|2 você,sexo,cabelo,cor do cabelo,cor da roupa,roupa,
//                                          [equipamento ×4],[escolha ×4],conjunto,trocar sozinho,conjunto da cidade,conjunto da caça,0|1 cidade|2 caça,"pilha",
//                                          option (só os bits que mudam o corpo), tipo do Mado (0 robô, 2 suit), 0|1 montaria comprada,
//                                          [efeito,pegada do equipamento],[efeito,pegada escolhidos]],...]}
//   vestir <cid,...> <t> <m> <b> <c> [pilha ou -] [efeito pegada] -> {"n":1}   escolha à mão
//   vestir <cid,...> conj <id>          -> {"n":1}
//   auto <cid,...> <0|1> <cidade> <caça>-> {"n":1}   conjunto 0 = não trocar naquele lugar; ligado, já veste o conjunto do lugar de agora
//   salvar <id ou 0> <nome64> <t> <m> <b> <c> [pilha ou -] [donos] [efeito pegada] -> {"id":n}   mudar um conjunto muda quem está usando
//                                          4000000000 é o conjunto fixo "só o equipamento" (vale no vestir e no auto)
//                                          donos: 0 = da conta; "cid,cid" = só estes vestem, na mão e na troca sozinha. Sem o campo, fica como estava
//   excluir <id>                        -> {"n":1}   quem usava continua com a mesma aparência
//   pilhas                              -> {"p":[[cid,"pilha"],...]}   só quem tem; o client guarda para a seleção de personagem (#1297)
//   desejo <lugar> <view> <item> <0|1>  -> {"n":1}
//   ligar <0|1> · preco <zeny> · camadas <0 a 12> -> {"n":1}   só GM 99
// Avisos para quem tem a conexão: @@event armario mudou <cid> | desejo <lugar> <view> <item> <nome> | mercado <lugar> <view> <item> <preço>
//   | auto <quantos> <item,item,...> <nome>   registrados sozinhos (até 30 itens na lista)
//
// Sprite trocado (#1329): o Editor de itens dá uma View nova ao item que ganha desenho próprio (e devolve a antiga no "voltar ao original"). O visual
// guarda o item de origem, então dá para seguir: se nenhum item usa mais o desenho antigo, a coleção, os desejos, os conjuntos e a escolha de cada
// personagem passam para o novo, sem cobrar. Se outro item ainda usa o antigo, ele fica, e o novo entra registrado também. Item que mudou de lugar não segue.
//
// Camadas (#1295, experimental): vários visuais no mesmo lugar e a ordem deles. pilha = lista da frente para trás, separada por vírgula:
//   0 1 2 3 = o visual de cada lugar (o de sempre) | h = cabelo | b = corpo | <lugar>.<view> = camada a mais | -<lugar>.<view> = escondida
// Os seis primeiros aparecem uma vez cada, com o cabelo à frente do corpo; camada a mais é registrada pela conta e não repete. A ordem do jogo,
// sem camada a mais, é gravada vazia. O que vem depois do corpo aparece atrás dele (e na frente quando o personagem está de costas).
// Os pacotes do jogo levam só um desenho por lugar, então quem vê o personagem recebe "@@event armario pilha <block id> <pilha ou ->": quando
// muda, quando ele aparece e quando alguém passa a vê-lo. Client sem isso mostra um visual por lugar. Limite 0 desliga as camadas.
#pragma once

#include <string>
#include <vector>

#include <common/cbasetypes.hpp>
#include <common/timer.hpp>

class map_session_data;
struct block_list;

namespace midgard {

void armario_init();
void armario_final();
int32 armario_ui(int32 fd, map_session_data* sd, const char* message);
/// pc_set_costume_view: troca os visuais já calculados (sd.status.head_* e robe) pela escolha do personagem.
void armario_view(map_session_data& sd);
/// clif_spawn e clif_getareachar_unit: conta a pilha de camadas para quem passa a ver o personagem (#1295).
void armario_spawn(const block_list& bl);
void armario_unit(const map_session_data& sd, const block_list& bl);
/// clif_hat_effects: os efeitos que aparecem nesta unidade, no lugar de `veste` (os que os scripts ligaram). #1719
std::vector<int16> armario_efeitos(const block_list& bl, const std::vector<int16>& veste);
/// buildin_hateffect: um script ligou ou desligou `efeito`; conta a quem está vendo o que de fato mudou.
void armario_efeito(block_list& bl, int16 efeito, bool liga);
/// O script deste item mudou (item_db lido, Editor de itens): lê o efeito dele de novo.
void armario_script(uint32 nameid);
/// É uma carta de efeito ou de pegada? (o Tecelão faz)
bool armario_carta(uint32 nameid);
/// Efeitos que os clients têm deste personagem, "1,2" (selftest).
std::string armario_mostra(int32 id);
/// Pilha que os clients têm deste personagem (selftest).
std::string armario_pilha(int32 id);
/// Camadas de um personagem, no jogo ou fora: janela do Grupo, Personagens e Legado (#1297). Só memória, sem SQL. '' = sem pilha.
std::string armario_pilha_de(uint32 cid);
/// pc_additem: item que entrou na posição `idx`; registra sozinho (#1386) ou avisa se o visual está nos desejos da conta.
void armario_item(map_session_data* sd, int32 idx, uint32 log_type);
/// O visual deste item entra na coleção da conta, mesmo com "registrar sozinho" desligado (o Tecelão, épico 91). false = já tinha, não é visual ou não gravou.
bool armario_registra(map_session_data& sd, uint32 nameid);
/// O desenho deste item já está na coleção da conta?
bool armario_tem(const map_session_data& sd, uint32 nameid);
/// clif_item_identified: o item da posição `idx` acabou de ser identificado.
void armario_identificou(const map_session_data& sd, int32 idx);

/// Algum item mudou de desenho (Editor de itens, #1329): quem registrou o visual por ele passa para o desenho novo. O init também confere.
void armario_desenhos();

/// Uma volta do relógio (o timer de 1 s chama; o selftest também).
void armario_tick(t_tick tick);

}  // namespace midgard
