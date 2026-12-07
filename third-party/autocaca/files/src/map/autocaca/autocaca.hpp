// Auto Caca -- bot nativo do servidor (substitui o mod huntcraft).
// Projeto: ro-source/BOT-PROJECT.md. Aplicado por scripts/apply-autocaca.py.
#pragma once

#include <common/cbasetypes.hpp>

class map_session_data;

/// Versao do modulo, mostrada pelo @bot ping.
#define AUTOCACA_VERSION "0.9.12-f9b5"

/// Corpo do comando @bot (cacar, semdano, ping, ir, explorar, parar, rota, status, mapa).
int32 autocaca_atcommand(const int32 fd, map_session_data* sd, const char* message);

/// Comando @botui <id> get|set|on|off|menu: a ponte da janela BotWindow (respostas @@reply,
/// status em @@event botui).
int32 autocaca_ui_atcommand(const int32 fd, map_session_data* sd, const char* message);

/// O jogador mandou andar/atacar/usar skill pelo cliente: o bot pausa e volta sozinho.
/// Chamado pelos ganchos que o apply-autocaca.py poe no clif.cpp.
void autocaca_on_manual(map_session_data* sd);

/// O personagem esta com a caca automatica ligada? (Midgard: separa automatico de manual.)
bool autocaca_is_hunting(int32 char_id);

/// O bot esta no comando agora (cacando e sem pausa manual)? Nesse caso o clif_movetoattack nao pede
/// ao cliente para perseguir o alvo: o pedido voltava como "controle manual" e pausava o bot.
bool autocaca_is_driving(int32 char_id);
