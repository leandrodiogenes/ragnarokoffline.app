// Midgard -- as peças da conversa de um NPC do editor (épico 94, #1534): condições ("só aparece se"), ações ("e nesta hora ele"), marcas, missões e código.
//
// Uma peça é "<chave>~<valor>~<valor>...", com cada valor em encodeURIComponent. Condições se juntam com "+" (todas têm de valer), ações com ",".
//
// Condições (a conta é daqui, pelo comando npcse("<condições>"): serve para a opção, para quem vê o NPC e para o ícone na cabeça):
//   nivel~n   joblv~n   classe~<classe: vale para as evoluções dela>   grau~<1 transclasse | 2 3ª classe | 3 4ª classe>   sexo~<0 mulher | 1 homem>
//   zeny~n   item~<item>~n   vestido~<item>~<refino mínimo>   skill~<skill>~<nível>   vaga~<espaços livres na Mochila>
//   marca~<marca>   semmarca~<marca>   conta~<marca>~<no mínimo>   missao~<missão>~<0 pode pegar | 1 em andamento | 2 pronta para entregar | 3 já feita>
//   grupo~<membros ligados>   cla   dia~<7 algarismos 0/1, domingo primeiro>   hora~<de 0 a 23>~<até antes de, 1 a 24>   sorte~<%>   codigo~<conta do rAthena>
// Ações:
//   cobra~<item>~n   cobraz~n   da~<item>~n   daz~n   exp~<base>~<classe>   sorteio~<item>~n~<peso>~...   troca~<item>~n~<item>~n (quantas vezes quiser)
//   marca~<marca>   tira~<marca>   soma~<marca>~n   senha~<palavra>   pede~<marca>~<mín>~<máx> (o número digitado fica na marca)
//   bencao~<bênção>~<nível>~<minutos>   cura   zera~<1 skills | 2 status | 3 os dois>   muda~<classe>   montaria   carrinho   falcao
//   salva~<mapa ou ->~x~y (- = onde o jogador está)   ident   mapa~<mapa>~x~y   efeito~n   espera~<segundos>   avisa~<texto>
//   kafra   janela~<nome>            acabam a conversa: só numa fala sem opções
//   missao~<missão>   entrega~<missão>   ondas~<marca de quem vencer ou 0>~<minutos>~<monstro>~n~... (uma onda por par)
//   codigo~<script>   prepara~<script: roda antes dos desvios da fala>   meu~<ação guardada no catálogo>
// O que a fala pede (item, zeny, espaço, senha, missão) é conferido antes de qualquer troca: ou tudo acontece, ou nada.
//
// Marca: midgard_npcedit_marca (schema 60). Valor em NM<id> (personagem) ou #NM<id> (conta); com prazo, NM<id>d guarda o dia ou a semana em que foi posta.
// Ação guardada: midgard_npcedit_peca. Missão: midgard_npcedit_missao, número a partir de 970001, posta no quest_db em memória; o client lê o título daqui.
//   texto da missão: n=<nome>;d=<descrição>;k=<monstro>.n,...(até 3);i=<item>.n,...(até 10);r=<0 uma vez | 1 por dia | 2 por semana>;h=<prazo em horas, 0 sem>
#pragma once

#include <string>
#include <vector>

#include <common/cbasetypes.hpp>

class map_session_data;
struct npc_data;

namespace midgard {

struct s_piece {
	std::string key;
	std::vector<std::string> v;            // já decodificados
	int32 num(size_t i) const;
};
using t_pieces = std::vector<s_piece>;

/// Lê a lista. "" = entendido; senão o motivo. `act`: ações (",") ou condições ("+").
std::string pieces_parse(const std::string& s, bool act, t_pieces& out);
std::string pieces_text(const t_pieces& list, bool act);
/// O que elas citam existe no servidor, e o código compila? "" = sim.
std::string pieces_check(const t_pieces& list, bool act);
bool pieces_use(const t_pieces& list, const char* key, int32 id);   ///< alguma usa esta marca, ação guardada ou missão? key: "marca", "meu", "missao"

/// As condições valem para este jogador? `npc`: quem pergunta (o código roda como ele).
bool conds_ok(map_session_data& sd, const t_pieces& list, int32 npc);
bool conds_ok(map_session_data& sd, const std::string& text, int32 npc);
/// A mesma conta dentro de um script: npcse("...") e, para o código, a própria conta (ali ela enxerga as variáveis .@ da conversa).
std::string conds_code(const t_pieces& list);

/// O pedaço de script de cada ação. `refuse(quando, fala)` devolve o script que recusa e sai.
struct s_act_code {
	std::string first, ask, need, list, weight, late, run, last;
	// first: código que roda antes dos desvios (prepara)
	// ask: pergunta antes de tudo; need/list: "falta x || falta y" e a lista em português; weight: o que tem de caber; late: outras recusas, prontas;
	// run: as trocas, na ordem; last: depois da última fala (kafra, janela)
};
s_act_code acts_code(const t_pieces& list, const std::string& name);

int64 mark_get(const map_session_data& sd, int32 id);
void mark_set(map_session_data& sd, int32 id, int64 value);
int32 mission_state(map_session_data& sd, int32 id);
/// O que falta para entregar, ou por que não pode pegar.
std::string mission_missing(map_session_data& sd, int32 id);
bool mission_do(map_session_data& sd, int32 id, bool deliver);
/// Começa as ondas. `text`: os valores da ação, separados por "~".
bool waves_start(map_session_data& sd, const std::string& text);
void pecas_tick();

void pecas_init();
void pecas_final();
/// Verbos do @npcedui: marcas, marca, tiramarca, pecas, peca, tirapeca, missoes, missao, tiramissao. "" = não é daqui. `by` em encodeURIComponent.
std::string pecas_ui(bool gm, const std::string& verb, const std::string& args, const std::string& by);

}  // namespace midgard
