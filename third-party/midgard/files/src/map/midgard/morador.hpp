// Midgard -- moradores do lounge (épico 95, #1598): personagens da conta que ficam no lounge sem estar no Grupo.
//
// Morador é carregado sem client, como um membro, mas fica fora do grupo e da party: não caça com você, não ganha EXP nem loot e não ocupa
// vaga. Pode ir em missão (#1738, missao.hpp): enquanto está nela o lounge não manda nele, e no fim ele volta para lá. Por isso não passa pelo limite de nível (`grupo.nivel_dif`), que continua valendo para ele entrar no grupo.
//
// - A lista é da conta principal (`#MG_GRUPO_MORA$`, char_ids separados por vírgula). Pode ter quem está no grupo: ao sair do grupo, ele volta
//   para o lounge em vez de sair do jogo.
// - Entram um por vez, depois que o grupo terminou de voltar. Quem não consegue tenta de novo sozinho; o motivo vai no estado.
// - O rAthena deixa um personagem por conta de login no mapa: dois da mesma conta não podem morar juntos.
// - Você saiu do jogo: eles saem junto.
//
// @grupoui <req> mora <cid> <0|1> | mora todos | mora ninguem
// No estado: "mr":[[cid,id no mapa (0 = não está no lounge),pose,"nome",classe,base,"motivo","humor"],...], um por morador da lista.

#ifndef MIDGARD_MORADOR_HPP
#define MIDGARD_MORADOR_HPP

#include <string>
#include <vector>

#include <common/cbasetypes.hpp>

class map_session_data;

namespace midgard {

/// Primeiro mapa depois do login de `sd`: os moradores entram dali a pouco.
void morador_login(map_session_data& sd);
/// Terminou de carregar sem client (grupo_loaded).
void morador_chegou(map_session_data& s);
/// Saiu do grupo: se é da lista, fica no lounge. false = não mora lá.
bool morador_fica(map_session_data& dono, map_session_data& s);
/// Entrou no grupo: deixa de ser morador agora (a lista não muda).
void morador_solta(uint32 cid);
/// map_quit de qualquer personagem: o morador sai da conta de quem está lá; quem tem a conexão leva os moradores junto.
void morador_on_quit(map_session_data& sd);

/// Está no mundo como morador?
bool morador_e(uint32 cid);
/// Moradores da conta de `sd` que estão no mundo, e um deles pelo char_id.
std::vector<map_session_data*> morador_todos(const map_session_data& sd);
map_session_data* morador_achar(const map_session_data& sd, uint32 cid);

bool morador_verbo(map_session_data& sd, const std::string& verbo, const std::string& alvo, std::string& out);
std::string morador_json(map_session_data& sd);
/// Um segundo dos moradores de todas as contas (o autoteste chama direto; `adianta` pula as esperas).
void morador_tique(bool adianta = false);

}  // namespace midgard

#endif  // MIDGARD_MORADOR_HPP
