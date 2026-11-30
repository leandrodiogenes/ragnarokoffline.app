// Itens automaticos no source: Auto Sell (A1) e armazem sem Kafra (A0) -- e, na A2, o Auto Store.
// Projeto: ro-source/AUTOITENS-PROJECT.md. Aplicado por scripts/apply-autocaca.py.
//
// As regras continuam no mod store dos mods originais (namespace "auto-sell"), entao nada
// e migrado e a janela AutoSellWindow do client fala com este codigo sem mudar uma linha.
#pragma once

#include <common/cbasetypes.hpp>

class map_session_data;

/// Comando @autosell <id> list|inventory|info|set|remove|sset|sremove|enabled|tick|lockclear|lockadd|ignores|ignore
/// (o mesmo protocolo do antigo NPC npc/mods/auto-sell/auto_sell.txt).
int32 autosell_atcommand(const int32 fd, map_session_data* sd, const char* message);

/// Vende/descarta pelas regras agora (o que o tick fazia). Falso se o Auto Sell esta desligado.
bool autosell_run(map_session_data* sd, int32& sold, int64& earned, int32& discarded);

/// Guarda `amount` do item no indice `idx` da mochila no armazem, sem a Kafra aberta.
/// 0 = ok, 1 = nao pode (equipado, nao armazenavel, vinculado...), 2 = armazem cheio/pilha no limite.
int32 autoitens_storage_put(map_session_data* sd, int32 idx, int32 amount);

/// Tira `amount` do indice `sidx` do armazem para a mochila, sem a Kafra aberta. 0 = ok.
int32 autoitens_storage_take(map_session_data* sd, int32 sidx, int32 amount);
