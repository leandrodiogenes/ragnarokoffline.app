// Midgard -- Drops editados no jogo (#942, épico 61): base comum do Editor de itens (aba Onde cai) e do Editor de monstros (épico 66).
// Desenho aprovado: ro-source/docs/editor-monstros/PLANO.md → "Onde cai (#942)". Regra: DEC-40.
//
// Um cadastro só: cada linha de midgard_mobedit_drop diz como um item cai de um monstro (mob, item, prêmio de MVP). Sem linha = o do jogo.
//   rate   chance final em 0,01% (1 a 10000), a que vale no jogo: não passa pelas taxas do servidor. 0 = tirado.
//   steal  1 = protegido contra Steal.
// Aplicado no s_mob_db em memória (dropitem e mvpitem), então o monstro que já está no mapa muda na hora e quem lê a lista (Bestiário,
// Atlas, Forja, Caçadas, autoloot) vê sozinho. Refeito no boot e depois do mob_reload (gancho no mob.cpp). Nenhum YAML é editado.
// Item criado e desativado ([DISABLED], itemedit) não cai: as linhas ficam e voltam a valer ao reativar.
// Monstro com o mesmo item em duas linhas do jogo: a edição deixa uma só (a chance digitada é a do abate).
//
// Um sorteio só por equipamento (pedido do usuário em 2026-12-22, DEC-40), em todo drop normal de monstro, editado ou não:
//   1. o item cai? A chance é a do drop. O mesmo equipamento duas vezes na lista do monstro também não sai duas vezes no abate.
//   2. caiu: vem com afixos? drop_mult / (100 + drop_mult) das vezes (metade, com os 100% do mod affix-forge).
// Antes o affix-forge fazia, a cada abate, um 2º sorteio de cada equipamento e entregava uma cópia com afixos: podiam sair os dois. Os afixos
// saem da lista e das regras do próprio mod, lidas do NPC dele; sem o mod, cai sempre sem afixos. Item que já cai com atributos próprios
// (RandomOptionGroup no mob_db, ex.: armas Scarlet) fica com os dele.
//
// Prêmio de MVP (decisão do usuário em 2026-12-22, DEC-41): cada morte faz N sorteios (1 por padrão, escolhido por MVP, até 10). Em cada sorteio os
// prêmios entram em ordem embaralhada, cada um com a própria chance, e sai o primeiro que acertar; quem já saiu não entra nos seguintes.
// Antes a ordem era a da lista: com o primeiro a 100%, os outros nunca saíam. O número de sorteios é uma edição como as outras, com o item 0
// na lista do prêmio e a quantidade no lugar da chance ("0.m.2.0"): entra no mesmo histórico e no Desfazer. Só pelo lado do monstro.
//
// Texto de uma lista de edições, do lado do item: "monstro.n|m.rate.steal_..." (n drop, m prêmio de MVP; ex. "1002.n.20.0_1039.m.500.0");
// do lado do monstro, "item.n|m.rate.steal_...". O pedido traz a lista inteira: o que faltar volta ao original.
// Histórico (midgard_mobedit_hist): cada salvamento é uma operação `op` (o mesmo número do histórico do item, no salvamento que muda os
// dois), com o antes (r0/s0) e o depois (r1/s1) de cada linha; NULL = sem edição.
//
// Comando da janela do Editor de monstros (#1046): @mobedui <req> <verbo> ..., só GM 99. Resposta "ok|{json}" ou "err|motivo".
//   lista                  {"d":[monstros com drop editado]}
//   get <mob>              ficha (abaixo)
//   onde <item,item,...>   {"it":{"909":[em quantos outros monstros cai,% com afixos],...}}
//   set <mob> [dr=<lista>] [at=<atributos>] [ex=<aparência e mapas>] [lu=<luta>]   grava a lista inteira de cada um (vazia = o do jogo) no mesmo salvamento e devolve a ficha
//   todos                  {"d":[[id,nível,tipo,HP,dano que recebe,ataque,ataque mágico,def,mdef,res,mres,EXP,EXP de classe],...]} do jogo, sem edição
//   niveis                 {"lv","jl" de quem pediu,"ml" sobe vários níveis num abate,"t":[[classe,[EXP base de cada nível],[EXP de classe]],...]}
//   undo <mob>             desfaz o último salvamento que tocou o monstro (de qualquer um dos dois editores)
//   drestore <mob> <op>    volta ao que era antes daquele salvamento
//   reset <mob>            tira todas as edições
//   hist <mob>             {"dr":[...],"at":[...],"ex":[...]}
//   skills                 {"d":[...]} habilidades que dá para escolher (luta_skills)
//   visual                 {"d":[...]} nome e desenho trocados (mobnovo_visual); o único que não pede GM
//   criar <base|0> <nome> [s=..;z=..;e=..]  rascunho de monstro novo (#1048, #1216), cópia da base com as edições dela; devolve a ficha
//   publicar <mob>         põe o rascunho no jogo; devolve a ficha · descartar <mob>   apaga o rascunho de vez
//   desativar | reativar <mob>   só monstro criado · invocar <mob> (um do seu lado, já com o que foi salvo) · tirar <mob> (os invocados)
//   conta <mob> <a|b|c|o> <0|1>   liga ou desliga onde um monstro criado conta (#1139), já gravado; devolve a ficha
//   arquivos               {"f":["ro_m31234_...",...]} desenhos próprios em uso
// Ficha: atributos do s_mob_db, "md" (comportamento: agressivo, parado, ajuda os outros, cata itens, percebe conjuração, vê escondidos),
//   "maps":[["mapa",quantos],...], "ds"/"dr" (do jogo e edições), "dm":[["mapa",item,chance em 0,001%,1 só dele],...], "it" (como em `onde`),
//   "dh" (salvamentos), "zn" (zeny médio que o próprio monstro dá, sozinho e sem bônus; 0 = desligado), "mm" (modo do prêmio) e
//   "cp":[[tipo 0 capanga|1 solto|2 ao morrer,quantos,[monstros],condição,valor],...] (quem ele chama; só leitura).
//   "lu"/"lu0"/"fa" (luta editada, habilidades do jogo e falas do jogo, mobluta.hpp), "ex" (aparência e mapas, mobnovo.hpp), "nv" (0 do jogo, 1 criado, 2 desativado, 3 rascunho), "nb" (base), "iv" (invocados vivos), "cd" (a carta que ele derruba), "rl" (tempo posto pelo admin das Caçadas, mobnovo_clock),
//   "at" (atributos editados), "o" (os do jogo, nas mesmas chaves) e "eu" (quem pediu: nível, HP, def, mdef, res, hit, flee) para a conta contra ele.
//
// Atributos (#1047, DEC-42): texto "chave.valor_..." só com o que difere do jogo, em midgard_mobedit_attr (histórico em _attr_hist, com o mesmo `op`).
//   lv nível · hp · dt dano que recebe (%) · at ataque · ma ataque mágico (os do mob_db; o jogo usa 80% a 120% e 70% a 130%) · df md defesas ·
//   rs mr resistências (RES, MRES) · st ag vi in de lu · ra raça · el elemento · ev nível dele · sz tamanho · sp velocidade (ms por passo) ·
//   ad tempo entre ataques (ms) · rg alcance · xb xj xm EXP base, de classe e de MVP (o valor final, já com as taxas) · mo comportamento (bits de MODE_BITS)
// Aplicado no s_mob_db em memória e em quem já está no mapa, com a mesma porcentagem de HP. O original fica guardado: progresso (Bestiário, Arsenal)
// usa mobedit_original_race / _level. Ataque acima do que cabe no campo do rAthena (54.612) entra pelo ataque base.
// Depois de mudar: @@event itemedit <item> <versão> drops [item,item,...]; item 0 = refaça tudo.
#pragma once

#include <memory>
#include <set>
#include <string>
#include <vector>

#include <common/cbasetypes.hpp>

struct item;
struct s_mob_db;
struct s_mob_drop;
struct mob_data;
class map_session_data;

namespace midgard {

/// De que lado se olha o cadastro: os monstros de um item ou os itens de um monstro.
enum e_drop_side : uint8 { DROPS_OF_ITEM, DROPS_OF_MOB };

void mobedit_init();
void mobedit_final();
/// Gancho no mob_reload: o mob_db foi relido; põe as edições de novo.
void mobedit_reapply();
/// Item criado desativado ou reativado (itemedit): tira ou devolve os drops dele.
void mobedit_item_changed(uint32 item);
/// Item criado excluído de vez: apaga as linhas e o histórico dele.
bool mobedit_item_gone(uint32 item);

/// Gancho no mob_dead, em volta dos drops normais de um abate: lembra os equipamentos que já caíram nele.
class drop_once {
	drop_once* m_prev;
	std::vector<uint32> m_got;
	friend void mobedit_affixes(const mob_data& md, item& it);
public:
	drop_once();
	~drop_once();
	drop_once(const drop_once&) = delete;
	drop_once& operator=(const drop_once&) = delete;
	bool fell(uint32 item) const;
};
/// Gancho no mob_dead, no item que acabou de sair: equipamento pode vir com afixos (`it` é mudado).
void mobedit_affixes(const mob_data& md, item& it);
/// Gancho no getmobdrops: o NPC do affix-forge não vê os equipamentos (o sorteio deles é um só, acima). oid = NPC que chamou.
bool mobedit_one_roll(int32 oid, uint32 mob, uint32 item);
/// De cada 100 vezes que o item cai de um monstro, quantas vem com afixos (0 = não é equipamento ou o mod está desligado).
int32 mobedit_affix_share(uint32 item);

/// Gancho no mob_dead, antes do prêmio de MVP: troca a lista pelos prêmios já sorteados desta morte. false = o rAthena sorteia (como antes).
bool mobedit_mvp_roll(const mob_data& md, map_session_data& sd, std::vector<std::shared_ptr<s_mob_drop>>& list);
/// Sorteios de prêmio escolhidos para o MVP; 0 = o padrão.
int32 mobedit_draws(uint32 mob);
/// Raça e nível do jogo, sem a edição: o progresso dos módulos conta por eles (DEC-42).
int32 mobedit_original_race(const s_mob_db& mob);
int32 mobedit_original_level(const s_mob_db& mob);
/// Atributos de um rascunho num monstro só (Campo de Treino, "Testar" do Editor de monstros): nada é gravado e o cadastro não muda. "" = ok.
/// `luta` (mobluta.hpp): "" = a salva, "-" = a do jogo; sai normalizada.
std::string mobedit_try_check(uint32 mob, const std::string& attrs, std::string& luta);
inline std::string mobedit_try_check(uint32 mob, const std::string& attrs) { std::string none; return mobedit_try_check(mob, attrs, none); }
void mobedit_try(mob_data& md, const std::string& attrs, const std::string& luta = "");
/// @mobedui (janela do Editor de monstros).
int32 mobedit_ui(int32 fd, map_session_data* sd, const char* message);

/// Monstros com algum drop editado (#1072: a oferta do Mercado lê a lista viva deles).
std::set<uint32> mobedit_edited_mobs();
/// Edições no formato de texto acima ("" = nenhuma).
std::string mobedit_edits(e_drop_side side, uint32 key);
/// Drops do jogo: [[outro,mvp 0|1,rate,steal,quantas linhas],...] (outro = monstro ou item).
std::string mobedit_originals(e_drop_side side, uint32 key);
/// Drops do próprio mapa (map_drops.yml), só leitura: [["mapa",chance em 0,001%,monstro (0 = qualquer um)],...].
std::string mobedit_map_drops(uint32 item);
/// Itens com alguma edição de drop: [ids].
std::string mobedit_items();
/// Confere uma lista sem gravar. "" = ok; senão o erro.
std::string mobedit_check(e_drop_side side, uint32 key, const std::string& text);
/// Grava a lista inteira e aplica. Devolve quantas linhas mudaram ou -1 (erro no banco; nada foi gravado).
int32 mobedit_set(e_drop_side side, uint32 key, const std::string& text, uint32 op, const std::string& por);
/// Última operação que tocou o item (ou o monstro); 0 = nenhuma.
uint32 mobedit_last_op(e_drop_side side, uint32 key);
/// Quantas operações há no histórico.
int32 mobedit_ops(e_drop_side side, uint32 key);
/// Desfaz a última operação naquele item (ou monstro) e a tira do histórico.
bool mobedit_undo(e_drop_side side, uint32 key);
/// Volta ao que era antes da operação `op`, como uma operação nova. Mesmo retorno do mobedit_set (0 = `op` não está no histórico).
int32 mobedit_restore(e_drop_side side, uint32 key, uint32 op, uint32 nova, const std::string& por);
/// [[op,"data","autor",[[outro,mvp,r0,s0,r1,s1],...]],...]  da mais nova para a mais antiga (até 50); r -1 = sem edição.
std::string mobedit_hist(e_drop_side side, uint32 key);
/// @@event itemedit <item> <versão> drops, a todo jogador: os caches de drop do client são refeitos. `more`: outros itens do mesmo salvamento.
void mobedit_broadcast(uint32 item, uint32 versao, const std::string& more = "");
/// Todos os monstros, para o "Adicionar monstro": {"mm":modo do prêmio de MVP,"maps":["mapa",...],
/// "d":[[id,"nome",nível,raça,elemento,nível do elemento,tamanho,0|1 chefe|2 MVP,[[mapa (posição em maps),quantos],...][,1 criado|2 desativado]],...]}
std::string mobedit_mobs();

/// Lista de drops do jogo, sem as edições. O Álbum e o Arsenal montam as metas por ela (DEC-40): editar um drop não muda progresso.
std::vector<std::shared_ptr<s_mob_drop>> mobedit_original_list(const s_mob_db& mob, bool mvp);

/// Liga ou desliga onde um monstro criado conta (mobnovo.hpp, `c`), com histórico e aviso aos clients.
bool mobedit_count_set(uint32 id, char where, bool on, const std::string& who);

}  // namespace midgard
