// Midgard -- Alquimia (épico 59): todas as receitas de alquimia do jogo numa janela, em lote e com os materiais da Kafra.
// A produção é a do rAthena: o módulo tira os materiais e chama o skill_produce_mix, que sorteia com a chance do jogo e soma a fama.
// Receitas: skill_produce_db em memória, das skills em GRUPOS (alquimia.cpp). "Uso" = uma vez da skill: 1 unidade na Pharmacy, um
// conjunto nas outras (Mix Cooking no nível 2 = 10 conjuntos). Receita com equipamento de material (Coal de Guard...) fica de fora.
// Quem usa: Alchemist e superiores, com as skills que aprenderam; ou qualquer personagem com o poder do Biolo no Legado (powers.hpp),
// que conta com todas as skills de alquimia no nível máximo.
//   @alqui <req> list <origem>
//     -> ok|{"can":0 ninguém|1 classe|2 Legado,"cfg":{livros,tigela,sp,nivel},"admin":0|1,"lv":nível de base,"zeny":n,"sp":n,"weight":[atual,máximo],"free":slots livres,
//            "sk":{skill:nível deste personagem},"books":[livros aprendidos na conta],
//            "r":[[índice,item,skill,nível pedido,liberada 0|1,chance em 0,01%,média por uso ×100,mín.,máx.,livro ou 0,livro ok 0|1,[[material,qtd por uso]](,extra)]],
//            "bag":{item:qtd na mochila},"kafra":{item:[[página,qtd]]}}
//        extra: {"f":família,"o":1 criada pelo GM,"z":zeny por uso,"l":nível de base,"d":[limite por dia, usos de hoje],"v":1 receita própria (#1345),"n":nível de Alquimia,
//               "x":[EXP por unidade ×100 (fazer + usar),vezes que deu certo,feitos sem usar,limite que ainda dá EXP,feitos que dão EXP ao usar,unidades que valem uma receita]}
//        E "al":{"exp":EXP total,"lv":nível,"next":[EXP dentro do nível, EXP que ele pede],"tot":[deram certo,falharam,em dobro]},"mesa":"como no mesa.hpp"
//        Chance: de sair alguma coisa num uso. A Medicine Bowl já vem nos materiais quando a configuração a cobra inteira.
//   @alqui <req> plan <receita> <usos> <origem> <cadeia 0|1>
//     -> ok|{"steps":[[receita,usos,esperado ×100]],"use":{material:qtd},"lack":{material:qtd},"max":maior número de usos possível,"why":motivo ou ""}
//        Cadeia: faz antes o intermediário que falta (Alcohol do Bottle Grenade), contando a chance de falha. Último passo = a receita pedida.
//   @alqui <req> make <receita> <usos> <origem> <cadeia> <senha>
//     -> ok|{"a":[[receita,usos,saiu,[[material,[[0 = mochila ou página da Kafra,qtd]]]]]],"made":{item:qtd},
//            "left":usos que faltam da receita pedida,"stop":motivo,"why":texto,"noexp":unidades sem EXP por já haver muitas sem usar,"xp":EXP ganha,"al":[nível antes,depois],
//            "first":[receitas feitas pela 1ª vez],"star":[[receita,estrelas]]}
//        Receita própria traz mais um campo em cada passo: [deram certo,falharam,em dobro,pouparam o reagente,não gastaram nada].
//        Até LOTE usos por pedido; a janela pede o próximo com "left". Motivos: done, batch (peça de novo), lack (why = material), full (mochila), sp, zeny, day (limite),
//        wait (a Kafra está com outro módulo: espere e peça de novo), busy (a Kafra mudou no meio).
//        Senha = "<produção>.<n>": produção nova zera o que o `guardar` pode levar.
//        Pedido repetido com a mesma senha devolve a mesma resposta e não gasta de novo. Nunca compra nada.
//   @alqui <req> guardar <produção> <página>   -> ok|1; leva para o depósito só o que essa produção pôs na mochila (lote da Kafra).
//        No fim: @@event alquimia guardou <produção> <página> <unidades> <erro ou nada>. O depósito certo do item vem do @kafraui onde.
//   @alqui <req> fame   -> ok|{"class":0|1,"points","rank":0 a 10,"streak":Condensed seguidas,"top":[["nome",pontos,é você 0|1]],"embryo":n,"owns":0|1,
//                              "hom":null|{"name","class","level","hunger","grade":0 a 5,"hp":[atual,máximo],"state":0 ativo|1 descansando|2 mudando},"sk":{skill:nível}}
//   @alqui <req> hom call|rest|revive   Usa a skill do personagem (SP, Embryo e recarga dela).
//   Receitas do admin (#1189, DEC-51), só GM nível 99. Gravadas em midgard_config (módulo alquimia, chave r<id>), com histórico; "x" = excluída/original.
//   @alqui <req> rec      -> ok|{"own":[[id,"texto"]],"game":[[índice,item,skill,livro,"materiais originais","mudança ou nada"]]}
//   @alqui <req> recset <id | 0 = nova> <texto>   -> ok|id. texto: on=0|1;i=item (só criada);c=fix|skill (criada) ou fix|jogo;p=chance e a=ajuste em
//        décimos de 1%;lo=;hi=;z=zeny;l=nível;d=limite por dia da conta;f=família;m=material.qtd,...
//   @alqui <req> recdel <id>   exclui a criada; na do jogo, volta à original.      @alqui <req> rechist <id>  -> ok|[["data","autor","texto"]]
//        Receita salva vale na hora e manda @@event alquimia receitas a todos. Criadas: IDs 1000 a 1299, que não se repetem.
//        Do jogo: os materiais mudam também na skill (produce_db em memória); chance, quantidade, zeny, nível, limite e desligar valem só na janela.
//        n=nível de Alquimia (0 = não pede) e e=EXP em %: nas próprias e nas criadas.
//   @alqui <req> ofnivel <1 a 100>   Só GM: põe a conta neste nível de Alquimia (teste).
//   Aviso @@event alquimia nivel <antes> <depois>: subiu usando um item feito por ela.
//   @alqui <req> cfg | cfgset <chave>=<valor>,...   Só GM nível 99. -> ok|{"now":{},"def":{},"low":{},"high":{}}
// midgard_config, módulo 'alquimia' (ligado por padrão; @midgard disable alquimia desliga):
//   livros  0 não pede (padrão, DEC-49), 1 basta ter tido uma vez (fica aprendido na conta, #ALQ_LIVROS$), 2 pede sempre na mochila ou Kafra, como no jogo
//   tigela  % da Medicine Bowl por unidade de Pharmacy (100 = 1 por unidade, 0 = não pede, padrão)
//   nivel   nível do Biolo no Legado que libera a janela para a conta (padrão: o do rank B, 200; #1196)
//   sp      % do SP da skill cobrado por uso (0 = não cobra, padrão)
//   npc = 1 só fabrica depois de falar com um NPC alquimista, e perto dele (#1437, oficio_npc.hpp); a linha do Alchemist não precisa, e a conta deixa de precisar no nível `longe` do Biolo (DEC-106). Na lista: "npc":{"on","ok","l"}
//   exp, usar, limite, queda, estrela   EXP de Alquimia, como na Cozinha (DEC-67); falha 0 = as próprias nunca falham; recarga = décimos de segundo
// Na conta principal: #ALQ_EXP, #ALQ_N<receita> (vezes que deu certo: estrelas), #ALQ_S<item> (saldo, craft.hpp), #ALQ_D<receita>, #ALQ_TOT, #ALQ_FAL, #ALQ_DOB.
// Receitas próprias (601 em diante) e reagentes: alquimia_receitas.hpp, gerado por docs/cozinha/gerar.py. Regras: ALQUIMIA-PROJECT.md e DEC-68.

#ifndef MIDGARD_ALQUIMIA_HPP
#define MIDGARD_ALQUIMIA_HPP

#include <vector>

#include <common/cbasetypes.hpp>
#include <common/mmo.hpp>

class map_session_data;

namespace midgard {

struct s_prato;   // cozinha.hpp

int32 alquimia_ui(const int32 fd, map_session_data* sd, const char* message);
void alquimia_final();
/// Aplica as receitas gravadas (no boot) e de novo depois do @reloadskilldb, que relê o produce_db.
void alquimia_init();
void alquimia_reapply();

/// Nível de Alquimia da conta, de 1 a 100 (#1344).
int32 alquimia_level(const map_session_data* sd);
/// Item gasto (bebido, passado, pedido por uma habilidade) ou posto numa receita: dá a parte da EXP que fica para o uso, se foi a conta que fez. Chamado pelo obs_item.
void alquimia_usou(map_session_data& sd, uint32 item, int64 units);
/// Quanto a duração deste item aumenta com as estrelas da receita, em % (mesa.cpp).
int32 alquimia_duracao(const map_session_data& sd, uint32 item);
/// Poção de cura própria (Herbal Draught, Twin Elixir...)?
bool alquimia_cura(uint32 item);
/// Recarga comum das poções de cura próprias: ainda não pode beber outra? pc_useitem pergunta antes de gastar e avisa quando bebeu (apply-midgard.py).
bool alquimia_espera(const map_session_data& sd, uint32 item);
void alquimia_bebeu(const map_session_data& sd, uint32 item);
/// Receitas próprias e as criadas pelo GM, com o que gastam (Banco de itens).
std::vector<s_prato> alquimia_proprias();

/// Twilight Pharmacy I, II e III: de graça na árvore com a Pharmacy 10, sem Soul Link (#893). Usado no pc.cpp e nas builds.
bool alquimia_livre(uint16 skill_id);

// Ganchos do skill_produce_mix (apply-midgard.py). Fora de um "make" fazem o de sempre.

/// O módulo já tirou os materiais?
bool alquimia_fazendo();
uint8 alquimia_checkskill(map_session_data* sd, uint16 skill_id);
/// Guarda o item produzido, para o módulo decidir entre mochila e Kafra.
char alquimia_additem(map_session_data* sd, item* it, int32 amount);
/// Sem os efeitos e as mensagens de cada uso: a janela mostra o resultado.
bool alquimia_mudo();
void alquimia_addfame(map_session_data& sd, int32 count);

}  // namespace midgard

#endif  // MIDGARD_ALQUIMIA_HPP
