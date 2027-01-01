// Midgard -- Caixas do épico 50 (#683, #697-#702, #706): Arsenal, Relicário, Costume, Shadow e as Caixas ARPG T1-T6.
//
// Cada caixa tem uma lista editável em `midgard_caixas_item` (box, item_id, weight, active). Na primeira vez a lista
// vem de caixas_seed.hpp (scripts/caixas-gen.py); "reset" volta a ela. Peso -1 = regra de nível (Arsenal/Relicário).
// O abate dá a caixa (caixas_kill, depois do Observatório no mob_dead); abrir chama `caixas_abrir` pelo script do item:
// o servidor sorteia o item da lista e põe os afixos do tier (cópia do sorteio do ARPG, caixas_seed.hpp).
//
// Caixas (chave da lista -> item que a dá):
//   arsenal 59921 · relicario 59922 · cos_comum/cos_raro 59923 (uma caixa: o sorteio escolhe o grupo) e 59924 (modo
//   duas caixas: só o raro) · shadow 59925 · t1..t6 = Caixas ARPG 55000-55005 (drop nativo só com a chave arpg=1).
// Arsenal/Relicário: só o que a classe de quem abre equipa, nível do item entre base-abaixo e base.
// ARPG: sem os costumes da lista cos_comum (semcos) e sem shadows (semshadow). Costume sai sem afixos (cosafixo=0),
// shadow também (sha_afixo=0); ligados, usam os afixos do tier da caixa (Caixa de Shadow = T6).
//
// Caixas criadas no Editor de itens (#943, DEC-47): item criado do tipo `caixa`; a chave da lista é o ID dele ("2912355") e o script,
// posto pelo editor, é `caixas_abrir "<ID>", <ID>`. Regras na mesma config, uma por caixa: n<ID>_on (cai de qualquer monstro), _rate, _mob
// (nível mínimo do monstro), _afixo (0 sem, 1-6 = T1-T6; costume e shadow seguem cosafixo/sha_afixo) e _classe (só o que quem abre pode
// usar). Cair de monstros escolhidos é o Onde cai (mobedit). Todo pedido abaixo que recebe <caixa> aceita o ID de uma criada (menos o reset).
// Item desativado no editor não sai de caixa nenhuma, mas a linha fica; excluído, sai das listas (caixas_item_gone).
//
// Pedidos (@caixasui <req> ...; mudanças só GM 99; listas de ids separadas por vírgula, no máximo 20 por pedido):
//   cfg                                 -> ok|{"gm":0|1,"c":{"chave":valor,...},"d":{padrões},"lo":{mínimos},"hi":{máximos}}
//   set <chave> <valor> [...]           -> ok|<cfg>                 chaves e limites em KEYS (caixas.cpp)
//   stats                               -> ok|{"caixa":[itens,ativos],...}
//   sim <caixa> <job> <nível>           -> ok|{"box":"arsenal","it":[[id,peso],...]}   o que sairia (simulador da janela)
//   pool <caixa> <página>               -> ok|{"box":"t6","n":185,"p":0,"pages":1,"it":[[id,peso,ativo,mín,máx],...]}  200 por página
//   w <caixa> <peso> <ids>              -> ok|{"n":alterados}       peso -1 = regra de nível
//   q <caixa> <mín> <máx> <ids>         -> ok|{"n":alterados}       quantidade que sai, 1 a 1.000 (só item que empilha)
//   de <item>                           -> ok|{"b":[["caixa",peso,ativo,mín,máx,chance em 0,0001%],...],"j":[[id,1|0],...]}   em que caixas o item está; j = as
//                                          do jogo que o entregam (1 = dá para conseguir a caixa, caixas_jogo.hpp)
//   jogo                                -> ok|{"b":[[id,motivo,itens,1|0 na loja de cash],...],"w":[motivos]}   caixas do jogo que dá para conseguir;
//                                          motivo -1 = dá para assumir (#1163, GM 99)
//   assumir | soltar <id>               -> ok|{"n":itens}   a lista do jogo vem para o módulo e o item abre por ela; soltar devolve o original
//                                          (o `reset` de uma assumida relê a lista do jogo)
//   vem                                 -> ok|{"n":{"t6":"ids",...},"j":"caixa.caixa:ids;...","r":"ids"}   de uma vez: o que sai das nossas, o das
//                                          do jogo e quais delas dá para conseguir. ids = diferença do anterior em base 36, com ponto
//   on <caixa> <0|1> <ids>              -> ok|{"n":alterados}
//   add <caixa> <ids>                   -> ok|{"n":incluídos}       peso padrão (regra no Arsenal/Relicário, 1000 nas outras)
//   del <caixa> <ids>                   -> ok|{"n":tirados}
//   move <caixa> <destino> <ids>        -> ok|{"n":movidos}
//   reset <caixa>                       -> ok|{"n":itens}            volta à lista padrão
// Loja de cash (fase 4, tabela `midgard_caixas_cash`; abas 0-7 = New..Other; o rAthena monta a lista ao abrir a loja):
//   sstats                              -> ok|[[itens,à venda] por aba]
//   shop <aba> <página>                 -> ok|{"tab","n","p","pages","it":[[id,preço,estado,motivo,incluído,à venda],...]}  150 por página
//                                          estado 0 automático, 1 mantido, 2 tirado; motivo 0 fica, 1 caixa nova, 2 ARPG, 3 pacote
//   sp <aba> <preço> <ids> · ss <aba> <estado> <ids> · sadd <aba> <preço> <ids> · sdel <aba> <ids> · sreset <aba>
// Cash Shop nova (#681, janela CashShopWindow; abas em `midgard_caixas_cashcat`, aba do item em `midgard_caixas_cashitem`, v29):
//   loja <versão>                       -> ok|{"v","pts","hoje","teto","gm"} + "same":1 (versão igual) ou "man","cat":[[id,"nome",ícone]],
//                                          "it":[[id,preço,aba nativa,aba]]   nome = encodeURIComponent; aba 0 = "Sem aba"
//   lcat add <nome> | ren <id> <nome> | ico <id> <item|0> | del <id> <destino|0> | ord <id,id,...> | az   -> ok|{"v"}  (GM 99)
//   lit <aba|0> <ids>                   -> ok|{"v"}   muda a aba dos itens (GM 99)
// Admin da Cash Shop (#734, GM 99; o Esc → Caixas e Loja não tem mais a loja): o catálogo por item, sem as abas nativas.
//   adm <página>                        -> ok|{"v","n","p","pages","tirar","it":[[id,preço,estado,motivo,incluído,à venda,aba,preço padrão],...]}
//   ap <preço> <ids> | as <0|1|2> <ids> | adel <ids> | adef <ids> | aadd <preço> <aba|0> <ids> | areset   -> ok|{"n","v"}
//   valem em todas as linhas do item; item incluído entra na aba nativa Other (só serve para o pacote de compra).
//   Os pedidos shop/sstats/sp/ss/sadd/sdel/sreset (por aba nativa) ficam para compatibilidade; nenhuma janela usa mais.
//   A compra é o pacote nativo (CZ_SE_PC_BUY_CASHITEM_LIST, aba nativa do item); favoritos e "comprar de novo" no @cdata `cash`.
// Tirar da loja (#1855, GM 99): o item deixa de ser vendido e de sair das caixas que só a loja dá (banco_loja_caixas). A caixa que ficaria vazia sai no lugar dele.
//   fora <ids>                          -> ok|{"n":itens tirados,"c":caixas mudadas,"nao":[[caixa,"por que não deu"],...]}
//   volta <ids>                         -> ok|{"n":itens}   devolve: à venda e às caixas de onde saíram
//   Tabela `midgard_caixas_fora` (v69): box 0 = a venda direta. O que fica na caixa divide a chance dos que saíram, na mesma proporção.
// Config: midgard_config, módulo 'caixas' (ligado por padrão); chances em 0,001% (100 = 0,1%).

#ifndef MIDGARD_CAIXAS_HPP
#define MIDGARD_CAIXAS_HPP

#include <set>
#include <string>
#include <utility>
#include <vector>

#include <common/cbasetypes.hpp>

class map_session_data;
struct item;
struct mob_data;

namespace midgard {

void caixas_init();
/// Põe os afixos do tier (1 a 6; 0 = nenhum) num item novo, com as regras das caixas: costume e shadow ficam sem.
void caixas_afixos(item& it, int32 tier);
void caixas_final();
/// Abate (mob_dead, dono = first_sd; type e npc_killmonster do mob_dead): sorteia as caixas que este monstro pode dar.
void caixas_kill(const mob_data& md, map_session_data* sd, int32 type, bool by_script);
/// Loja de cash nativa (fase 4): o item está à venda agora? (Reciclagem: item que se compra não recicla, #713)
bool caixas_cash_has(int32 nameid);
/// Gacha: um item à venda, peso 15000 / preço (0 = loja vazia).
int32 caixas_gacha();
/// Script do item da caixa: sorteia o item, põe os afixos e entrega. Sem item possível, devolve a caixa `self`.
void caixas_abrir(map_session_data* sd, const char* box, int32 self);
/// O Editor de itens criou, desativou ou reativou uma caixa.
void caixas_boxes_changed();
/// Item criado que vai ser excluído: sai de todas as listas; se é uma caixa, a lista dela também. false = o banco recusou.
bool caixas_item_gone(uint32 id);
/// Liga ou desliga um item no sorteio de uma caixa nossa, se ele estiver nela (Ferreiro, épico 88). false = não está ou não gravou.
bool caixas_liga(const char* box, int32 item, bool on);
/// Uma caixa nossa vista de fora (Banco de itens, #1310): o que sai dela agora e quanto cai.
struct s_box_view {
	std::string key;       ///< chave da lista ("t6", "arsenal", "2912355")
	uint32 item = 0;       ///< o item que é a caixa
	int64 per_kill = 0;    ///< chance por abate, em 0,001% (0 = não cai sozinha)
	bool by_class = false; ///< o sorteio olha classe e nível de quem abre
	double share = 1;      ///< parte do sorteio que é desta lista (costume comum e raro numa caixa só)
	int64 total = 0;       ///< soma dos pesos
	std::vector<std::pair<int32, int64>> items;  ///< item, peso
};
std::vector<s_box_view> caixas_view();
/// O que está à venda na loja de cash agora. `cat` = nome da aba em encodeURIComponent ("" = sem aba).
struct s_cash_view { uint32 item = 0; int32 price = 0; std::string cat; };
std::vector<s_cash_view> caixas_cash_view();
/// Itens tirados da loja de cash e das caixas que só ela dá (#1855): aplica a lista `midgard_caixas_fora` nos scripts das caixas. Depois do item_db (init e recarregar).
void caixas_fora_aplica();
/// Os itens tirados.
std::set<uint32> caixas_fora_itens();
int32 caixas_ui(const int32 fd, map_session_data* sd, const char* message);

}  // namespace midgard

#endif  // MIDGARD_CAIXAS_HPP
