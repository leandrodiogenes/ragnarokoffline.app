// Midgard -- Mesa (épico 81, #1252): espaços de buff próprios para comida e poção.
// Seis espaços: 1 prato principal, 2 bebida, 3 sobremesa, 4 poção, 5 lanche, 6 revestimento (#1342). Um efeito por espaço: usar outro item do
// mesmo espaço troca, e o mesmo item recomeça o tempo. Os seis somam entre si, com a gum (SC_ITEMBOOST) e com o resto, porque são bonus_script do rAthena.
// Bebida, sobremesa, poção e lanche servem também os outros personagens da sua conta no mapa, só onde o espaço deles está livre (#1342).
// Morrer tira 5 min de cada efeito, não o efeito (DEC-67; "morte" no Configurar da Cozinha). Não saem ao sair do jogo, com Dispell nem com o
// bonus_script_clear comum (BSF_PERMANENT). No Campo de Treino, morrer não tira nada.
//
// No script do item:   mesa <espaço>,<segundos>,"{ <bônus> }"{,<1 = banquete: todo o grupo no mapa, trocando o que estiver no espaço>};
// O item e o espaço ficam gravados num comentário no começo do próprio script ("/*mesa1:59950*/"), que o char-server guarda e devolve.
// Aviso ao client a cada mudança e a cada mapa: @@event cozinha mesa <espaço>:<item>:<ms que faltam>:<ms ao todo>,...   ("-" = tudo livre)

#ifndef MIDGARD_MESA_HPP
#define MIDGARD_MESA_HPP

#include <string>

#include <common/cbasetypes.hpp>
#include <common/mmo.hpp>

class map_session_data;

namespace midgard {

constexpr int32 MESA_SLOTS = 6;

/// Comando de script `mesa`. false = pedido errado (o log diz por quê).
bool mesa_use(map_session_data* sd, int32 slot, int32 seconds, const char* bonus, bool party);
/// Item ativo no espaço (0 = livre). `left` recebe quanto falta, em ms.
t_itemid mesa_active(const map_session_data& sd, int32 slot, int64* left = nullptr);
/// Espaço que o item ocupa (0 = não é da mesa). Lê o script do item: vale também para item criado no editor.
int32 mesa_slot_of(t_itemid id);
/// "<espaço>:<item>:<faltam>:<ao todo>,..." ou "-".
std::string mesa_text(const map_session_data& sd);
/// O que há na Kafra destes itens da mesa ("<id>,<id>,..."), em todas as páginas (#1645): ok|{"k":{item:[[página,qtd]]},"b":1 = Kafra ocupada, lista incompleta}.
std::string mesa_estoque(map_session_data& sd, const std::string& ids);
/// Usa um item da mesa: o da mochila; sem ele, tira 1 da Kafra e usa na hora. ok|<0 mochila, 1 Kafra, 2 mochila do dono> ou err|motivo.
/// `dono` (#1749): quem você controla dando a comida a um membro do grupo. É a Kafra dele, e a mochila dele quando não há em mais nenhum lugar.
std::string mesa_usar(map_session_data& sd, t_itemid id, map_session_data* dono = nullptr);
/// Mapa carregado, ou efeitos que chegaram do char-server no login: ícones e estado.
void mesa_map_loaded(map_session_data& sd);
/// pc_dead (apply-midgard.py): desconta o tempo da morte de cada efeito e avisa o client.
void mesa_dead(map_session_data& sd);
/// Manda o estado ao client do personagem.
void mesa_tell(map_session_data& sd);

}  // namespace midgard

#endif  // MIDGARD_MESA_HPP
