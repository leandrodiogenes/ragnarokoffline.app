// Resumo da Caça (épico 2, #661/#662): o registro da sessão do Auto Caça que o widget mostra.
// Projeto: ro-source/BOT-PROJECT.md ("Resumo da Caça"); prévia aprovada em ro-source/docs/autocaca/resumo/preview.html.
//
// A sessão é separada do Bot (que zera a cada start(): troca de caçada na fila, mapa reserva, caça de MVP, volta do
// preparo). Ela só zera pelo botão Zerar ou, com a opção "Ao ligar de novo: zerar", quando VOCÊ liga o bot parado.
// Conta só o que foi ganho na caça: drop (bot ou autoloot), MVP, roubo e recompensa de Caçadas/Bounty (mesma regra
// de origem do album_card_source). Conteúdo de caixa/álbum aberto, Kafra, Mercado, compra, troca e correio não contam.
#pragma once

#include <common/cbasetypes.hpp>
#include <common/timer.hpp>
#include <string>

class map_session_data;

// ---------------------------------------------------------------- ganchos do rAthena (apply-autocaca.py, pc.cpp)

/// pc_additem: `amount` unidades entraram na posição `idx` da mochila.
void autocaca_resumo_item(map_session_data* sd, int32 idx, int32 amount, uint32 log_type);
/// pc_delitem: `amount` unidades vão sair da posição `idx` (chamado antes de tirar).
void autocaca_resumo_delitem(map_session_data* sd, int32 idx, int32 amount, uint32 log_type);
/// pc_getzeny / pc_payzeny: `delta` positivo ganhou, negativo pagou.
void autocaca_resumo_zeny(map_session_data* sd, int32 delta, uint32 log_type);

namespace autocaca {

// ---------------------------------------------------------------- eventos do bot (autocaca.cpp)

/// Você ligou o bot (janela, @bot cacar, "Ir caçar"/fila/MVP pelas Caçadas). Com a opção "zerar ao ligar" e a sessão
/// parada, a atual vira "Última" e começa outra.
void resumo_user_on(map_session_data* sd);
/// O bot ligou ou desligou (qualquer start/stop): avisa o widget na hora, mesmo sem ele estar inscrito.
void resumo_notify(map_session_data* sd);
void resumo_kill(map_session_data* sd, int32 mob_id);
void resumo_death(map_session_data* sd);
void resumo_stuck(map_session_data* sd);
/// A cada tick do timer do bot (200 ms): tempo, EXP, envio ao widget e gravação.
void resumo_tick(t_tick now);
/// @botui <id> res-...: pedidos do widget. Verdadeiro = o verbo era do Resumo (já respondeu).
bool resumo_ui(map_session_data* sd, const char* req, const char* verb, const char* rest);
/// Modo descanso (#1915): a sessão atual em uma linha, para o quadro por membro do grupo:
/// [cid,estado (0 desligado, 1 ligado, 2 pausado, 3 caído),segundos,exp,jexp,abates,mortes,zeny,[[item,ganhos,marca],...]]
/// marca: 1 carta, 2 drop de MVP. No máximo 40 itens: as cartas e os de MVP primeiro, depois pelo valor no NPC. Não cria estado para quem não caça.
std::string resumo_curto(map_session_data* sd);

// ---------------------------------------------------------------- o que o resumo pergunta ao bot (autocaca.cpp)

/// Bot em ciclo de caça: caçando (sem ser o teste do Campo de Treino), indo para a caçada, preparando ou caçando MVP.
bool resumo_in_cycle(int32 char_id);
/// Caçando agora (o relógio da sessão só anda aqui).
bool resumo_hunting(int32 char_id);
/// Campos do estado ao vivo, sem chaves: "on":1,"s":"atacando","m":"gl_knt02","tg":1163,"fp":3,"fn":8,"fd":233,"fg":400
std::string resumo_live(map_session_data* sd);
/// Estado resumido para o indicador embaixo do personagem (#672): 0 desligado, 1 ligado, 2 pausado (você no controle), 3 caído.
int32 resumo_coarse(map_session_data* sd);
/// Fila das Caçadas inteira, para a Completa: [[mob,"mapa",feito,meta,estado],...] (estado 0 fila, 1 agora, 2 feita).
std::string resumo_fila(map_session_data* sd);

} // namespace autocaca
