// Auto Caca -- bot nativo do servidor (substitui o mod huntcraft).
// Projeto: ro-source/BOT-PROJECT.md. Aplicado por scripts/apply-autocaca.py.
#pragma once

#include <common/cbasetypes.hpp>

class map_session_data;

/// Versao do modulo, mostrada pelo @bot ping.
#define AUTOCACA_VERSION "0.1.0-f1"

/// Corpo do comando @bot (ping, ir, explorar, parar, rota, status, mapa).
int32 autocaca_atcommand(const int32 fd, map_session_data* sd, const char* message);
