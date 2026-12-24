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
//        extra, só em receita criada ou mudada: {"f":família,"o":1 criada,"z":zeny por uso,"l":nível de base,"d":[limite por dia, usos de hoje]}.
//        Chance: de sair alguma coisa num uso. A Medicine Bowl já vem nos materiais quando a configuração a cobra inteira.
//   @alqui <req> plan <receita> <usos> <origem> <cadeia 0|1>
//     -> ok|{"steps":[[receita,usos,esperado ×100]],"use":{material:qtd},"lack":{material:qtd},"max":maior número de usos possível,"why":motivo ou ""}
//        Cadeia: faz antes o intermediário que falta (Alcohol do Bottle Grenade), contando a chance de falha. Último passo = a receita pedida.
//   @alqui <req> make <receita> <usos> <origem> <cadeia> <senha>
//     -> ok|{"a":[[receita,usos,saiu,[[material,[[0 = mochila ou página da Kafra,qtd]]]]]],"made":{item:qtd},
//            "left":usos que faltam da receita pedida,"stop":motivo,"why":texto}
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
//   @alqui <req> cfg | cfgset <chave>=<valor>,...   Só GM nível 99. -> ok|{"now":{},"def":{},"low":{},"high":{}}
// midgard_config, módulo 'alquimia' (ligado por padrão; @midgard disable alquimia desliga):
//   livros  0 não pede (padrão, DEC-49), 1 basta ter tido uma vez (fica aprendido na conta, #ALQ_LIVROS$), 2 pede sempre na mochila ou Kafra, como no jogo
//   tigela  % da Medicine Bowl por unidade de Pharmacy (100 = 1 por unidade, 0 = não pede, padrão)
//   nivel   nível do Biolo no Legado que libera a janela para a conta (padrão: o do rank B, 200; #1196)
//   sp      % do SP da skill cobrado por uso (0 = não cobra, padrão)

#ifndef MIDGARD_ALQUIMIA_HPP
#define MIDGARD_ALQUIMIA_HPP

#include <common/cbasetypes.hpp>
#include <common/mmo.hpp>

class map_session_data;

namespace midgard {

int32 alquimia_ui(const int32 fd, map_session_data* sd, const char* message);
void alquimia_final();
/// Aplica as receitas gravadas (no boot) e de novo depois do @reloadskilldb, que relê o produce_db.
void alquimia_init();
void alquimia_reapply();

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
