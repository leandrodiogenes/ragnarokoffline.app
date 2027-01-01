// Editor de itens no jogo, fase 1 (épico 61, #928). Plano: ro-source/docs/editor-itens/PLANO.md.
// Client: patches/ItemEditorWindow.js (janela, só GM 99) e patches/ItemEditLive.js (camada ao vivo, todo jogador).
//
// Nenhum arquivo do jogo é editado: as correções moram em midgard_itemedit_item (estado atual de cada item editado) e
// midgard_itemedit_hist (versão anterior de cada salvamento) e são aplicadas por cima do original, na memória:
//   - servidor: o View (item_data->look) muda na hora, e quem está vestindo o item recebe a aparência nova;
//   - client: nome, descrição, recurso do ícone, recurso da arte, ClassNum e View chegam pela ficha (`since`) e trocam o
//     ItemTable/ItemMeta/HatTable do client.
// O View é reaplicado no boot e depois do @reloaditemdb (gancho no atcommand.cpp, itemedit_reapply).
//
// Campos (chave de uma letra): n nome, d descrição, i recurso (ícone, arte e sprite no chão), a recurso da ilustração da carta
// (cardbmp, #992), c ClassNum, w View; s Script, e EquipScript, u UnEquipScript (#934: aplicados ao vivo no item_data, com
// recálculo de quem está com o item ou a carta vestidos; script que não compila nunca é gravado).
// O texto original dos scripts vem do gancho no itemdb.cpp (itemedit_source): o rAthena só guarda o compilado.
// x: dados do item_db (#936), só o que difere: "t.5_l.256_w.100_j0.-1" (chaves em DFIELDS no itemedit.cpp; GUIA → "Aba Dados").
//   get traz "dt" (agora) e "dt0" (o item_db). Quem tem o item recebe peso, mochila e recálculo; equipamento que não serve mais sai.
// Texto vai e volta como encodeURIComponent (com ' também em %27): só [A-Za-z0-9%-_.!~*()] no banco e no JSON.
// Campo ausente = original do jogo. Item com todos os campos ausentes = original (a linha fica, com versão nova, para os
// clients saberem que voltou).
//
// Protocolo (@itemedui <req> <verbo> ...; resposta inteira pela ponte por pacote):
//   since <versão>          -> ok|{"v":N,"gm":0|1,"d":[[id,{"n":"..","w":123,...}],...]}   todo jogador; o client guarda a versão
//   get <id>                -> ok|{"id":..,"aegis":"..","nome":"..","tipo":..,"loc":..,"look":..,"look0":..,"ed":{..},"h":N,"v":N,"at":"..","por":".."}
//   set <id> <k>=<valor> ... -k ...   (GM 99) grava (-k volta o campo ao original)  -> como o get
//   hist <id>               (GM 99) -> ok|{"d":[[hid,versão,"data","autor",{campos}],...]}   (50 mais novas primeiro)
//   undo <id>               (GM 99) volta à versão anterior (tira do histórico)        -> como o get
//   restore <id> <hid>      (GM 99) volta a uma versão do histórico (a atual vai para ele) -> como o get
//   reset <id>              (GM 99) volta ao original (a atual vai para o histórico)   -> como o get
//   histdel <id> <hid>      (GM 99) exclui uma versão do histórico; a do original do jogo (sem campos) nunca  -> como o get
//   list                    (GM 99) -> ok|{"d":[[id,versão,"data","autor","campos"],...]}  itens com alguma correção
//   get também traz "src":{"s":"..","e":"..","u":".."} (scripts originais, codificados) e "cb":[[ids],...] (conjuntos do item)
//   check s=.. e=.. u=..    (GM 99) compila sem gravar -> ok|{"e":[["s",linha,"mensagem","texto da linha"],...]}  (vazio = ok)
//   src <id>                (GM 99) scripts de outro item -> ok|{"id":..,"src":{..},"ed":{..}}
//   combos                  (GM 99) conjuntos (combos) #938 -> ok|{"d":[[gid,flags,"a,b;c,d","nome"],...]}  flags: 1 editado, 2 criado, 4 desligado
//   combo <gid>             (GM 99) -> ok|{"gid","f","n","p","p0","s","s0","v","at","por"}  (p0/s0 = o do item_db)
//   comboset <gid|0> [n=..] [p=a,b;c,d] [s=..] [off=0|1]  (GM 99) grava e liga na hora (0 cria; gid criado = 100000 + linha)
//   combodel <gid>          (GM 99) criado: apaga; nativo: volta ao item_db
//   get traz também "cb":[[gid,flags,"a,b;c,d"],...] (conjuntos em que o item entra)
//   uses <palavra>          (GM 99) itens cujo script atual tem a palavra (bônus ou comando) -> ok|{"n":total,"d":[ids, até 200]}
//
// Itens criados (#940, fase 4): IDs 2.900.000 a 2.999.999 (DEC-37), dados a partir de 2912345, tabela midgard_itemedit_novo (estado 0 rascunho, 1 ativo,
// 2 desativado, 3 excluído; base = item copiado, 0 = do zero; tipo = usavel|etc|carta|arma|armadura|costume|shadow|caixa).
// O item entra no item_db em memória a partir do modelo (o item_db original da base ou o do tipo) e os campos de sempre vão por
// cima, como uma edição (midgard_itemedit_item). Recriado no boot e dentro do itemdb_reload, antes de conferir as mochilas.
//   novos                   (GM 99) -> ok|{"d":[[id,estado,"tipo",base,"aegis","nome"(,"ícone","Dados")],...]}   rascunhos (com ícone e Dados) e criados
//   novo <tipo|-> <base> [k=v ...]  (GM 99) rascunho novo (base > 0 copia o item; - = o tipo da base) -> ficha do rascunho
//   rasc <id> [ae=Aegis] k=v ... -k  (GM 99) grava o rascunho (sem compilar)                       -> ficha do rascunho
//   criar <id>              (GM 99) confere nome, AegisName e scripts e põe o item no jogo           -> ficha
//   rascdel <id>            (GM 99) descarta o rascunho
//   excluir <id>            (GM 99) sem cópias no jogo: apaga (o ID não volta); com cópias: desativa -> ficha com "copias"
//   desativar|reativar <id> (GM 99) desativado: o client põe " [DISABLED]" no fim do nome
//   dar <id>                (GM 99) põe uma cópia na mochila de quem pediu (qualquer item; rascunho não) -> ok|{"id":..}
//   get/ficha trazem "novo":{"st":..,"base":..,"k":"..","aegis":".."}; o since traz "z" (estado) e "k" (Dados completos,
//   "t.5_l.256_...") dos itens criados, para o client criar a entrada que ele não tem; z 3 = excluído.
//   reset de item criado é recusado (não há original do jogo).
//
// Desenho próprio (#941, DEC-38): Views 9.000 a 9.999, dados a partir de 9123, tabela midgard_itemedit_view (View → peça h chapéu, r capa,
// a arma ou e escudo, #1044; arquivo ro_<id>_<hash> gravado pelo launcher). O item aponta para o View no campo w, como para qualquer desenho do jogo.
//   set / rasc com sp=<h|r|a|e>.<arquivo>.<view|0>[.<camada>]   0 = View novo; um View próprio = troca o arquivo dele (o número fica e todo item que o
//                           usa muda junto). O w do item passa a ser esse View.
//                           arma e escudo: o servidor continua mandando o número do item; é o client que acha o View dele (OwnGear.js).
//                           camada (item de Capa): a automática (como as capas do jogo), f sempre na frente, t sempre atrás; sem ela, fica a atual.
//                           Só a camada muda? O mesmo pedido, com o arquivo e o View que o desenho já tem.
//   since traz "vw":[[view,"h","arquivo","camada"],...] (só os que mudaram); get/ficha trazem "vw":[view,"h","arquivo",quantos itens usam,"camada"]
//   hist guarda em "f" o arquivo e em "fc" a camada (só se não for a automática) que o View próprio usava: undo e restore voltam os dois
// Onde cai (#942, DEC-40): os drops moram na base comum com o Editor de monstros (mobedit.hpp).
//   get/ficha trazem "dr":"monstro.n|m.rate.steal_..." (edições), "ds":[[monstro,mvp,rate,steal,linhas],...] (os do jogo),
//                           "dm":[["mapa",chance em 0,001%,monstro],...] (do próprio mapa, só leitura) e "dh" (salvamentos de drops no histórico)
//   set com dr=<lista>      a lista inteira de edições (vazia = volta aos do jogo); no mesmo salvamento que os campos, se vierem juntos
//   monstros                (GM 99) todos os monstros, com onde nascem (mobedit_mobs)
//   drestore <id> <op>      (GM 99) os drops voltam ao que eram antes daquele salvamento                       -> ficha
//   hist traz também "dr":[[op,"data","autor",[[monstro,mvp,r0,s0,r1,s1],...]],...]; undo desfaz o último salvamento, da ficha, dos
//   drops ou dos dois; reset volta os dois ao jogo; o since do GM traz "dd":[ids com drop editado].
//   @@event itemedit <id> <versão> drops   os drops do item mudaram: os clients refazem o que guardam deles
//   usados <id>             (GM 99) nomes ro_<id>_* em uso (itens, histórico, rascunhos, Views) -> ok|{"m":["ro_..",...]}
// Tipo da carta (#1699): o campo ct dos Dados (x), 0 automático | 1 normal | 2 chefe | 3 MVP, manda no tier do Álbum. O original é 0, ou 3 nas
// cartas de cartas_mvp.hpp. get traz "tier": como ela conta no Álbum agora (0 = fora dele).
// Mercado (#1072): o campo mk dos Dados (x) é o preço de referência; só vale em item criado, ativo e negociável. Cópia nasce sem ele.
//   mercado <id>            (GM 99) sugestão de preço e como o item está no Mercado (mercado_ficha, mercado.hpp); aceita rascunho
// Aviso a todos os clients depois de cada mudança: @@event itemedit <id> <versão>
#pragma once

#include <common/cbasetypes.hpp>
#include <string>
#include <vector>

class map_session_data;

namespace midgard {

void itemedit_init();
void itemedit_final();
int32 itemedit_ui(int32 fd, map_session_data* sd, const char* message);
/// Depois do @reloaditemdb: o item_db foi recriado; volta o View editado.
void itemedit_reapply();
/// Gancho no itemdb.cpp (#934): texto do Script (0), EquipScript (1) e UnEquipScript (2) de cada item lido do item_db.
void itemedit_source(uint32 nameid, int32 which, const char* text);
/// Gancho no script.cpp (#934): erro do parse_script; só é guardado quando o editor está compilando.
void itemedit_parse_error(const char* src, const char* msg, const char* pos);
/// Compila um script com chaves, sem aplicar nada. "" = compilou; senão "Linha 3: <mensagem>" (Editor de NPCs, #1212).
std::string itemedit_script_why(const std::string& text, const char* file);
/// Gancho no itemdb.cpp (#938): texto do script de cada combo e o lugar no YAML (file:linha), que agrupa as combinações.
void itemedit_combo_source(uint16 id, const char* script, const char* where);
/// Gancho no itemdb_reload (#940): recria os itens criados no editor antes de conferir as mochilas (senão as cópias somem).
void itemedit_created();
/// Itens criados no editor, ativos ou desativados, com o preço de referência no Mercado (#1072; campo mk dos Dados). 0 = não vai à venda
/// (sem preço, desativado ou com "não pode negociar").
struct s_market_item { uint32 id; int64 price; };
std::vector<s_market_item> itemedit_market();
/// Tipo da carta escolhido no editor (#1699, campo ct dos Dados): 0 automático, 1 normal, 2 chefe, 3 MVP.
int32 itemedit_card_type(uint32 id);
/// Item criado e desativado (#942): não cai de monstro nenhum.
bool itemedit_off(uint32 id);
/// Caixas com lista no módulo `caixas`: as criadas no editor (#943, tipo `caixa`) e as do jogo assumidas (#1163, `game`): item cujo Script,
/// editado, é só `caixas_abrir "<ID>", <ID>;`. O script é o estado: voltar ao original pelo editor também devolve a caixa ao jogo.
struct s_own_box { uint32 id; bool active, game; };
std::vector<s_own_box> itemedit_boxes();
bool itemedit_is_box(uint32 id);
/// Texto do Script do item como está valendo: o editado ou o do item_db.
std::string itemedit_script(uint32 id);
/// Script do item_db, sem a edição, e se há uma.
std::string itemedit_script_original(uint32 id);
std::string itemedit_scripts(uint32 id);   // Script e EquipScript em vigor, juntos (#1719)
bool itemedit_script_edited(uint32 id);
/// Troca o que passa a valer como script do jogo deste item (caixas da loja sem o que já tem outra origem, #1855); nullptr devolve o de verdade. A edição do GM continua por cima.
/// "" = ok; senão o erro de compilação. O recarregar dos itens desfaz: quem trocou aplica de novo (caixas_fora_aplica).
std::string itemedit_base(uint32 id, const std::string* text);
/// O script do item_db de verdade, sem a troca acima.
std::string itemedit_script_jogo(uint32 id);
/// Põe (ou tira) o script que faz o item abrir a lista dele, como uma edição do GM: entra no histórico. "" = ok; senão o erro.
std::string itemedit_box_script(uint32 id, bool on, map_session_data* sd);
/// Número do salvamento que começa agora, comum aos dois editores (#1046); `itemedit_saved` avisa que ele foi usado.
uint32 itemedit_next_op();
void itemedit_saved(uint32 op);

}  // namespace midgard
