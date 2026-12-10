// Midgard -- nome trocado na seleção de personagem (#198).
//
// Recordes e anúncios guardam o nome do personagem como texto: Legado (midgard_legacy.who),
// Bestiário (midgard_mvp.best_char) e Mercado Central (anúncios a.* e ordens o.* no mod store,
// "conta|nome|..."). A troca de nome acontece no char-server, longe desses caches, então quem
// corrige é o map-server: a variável MG_NOME$ guarda o último nome visto e, no login, se o nome
// mudou, os três são atualizados (memória e banco). Personagem sem a variável só a ganha.

#ifndef MIDGARD_NAME_CHANGE_HPP
#define MIDGARD_NAME_CHANGE_HPP

class map_session_data;

namespace midgard {

/// Chamado pelo pc_reg_received, quando as variáveis do personagem já chegaram.
void name_check(map_session_data& sd);

}  // namespace midgard

#endif  // MIDGARD_NAME_CHANGE_HPP
