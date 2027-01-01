// Itens automaticos no source: Auto Sell (A1) e armazem sem Kafra (A0) -- e, na A2, o Auto Store.
// Projeto: ro-source/AUTOITENS-PROJECT.md. Aplicado por scripts/apply-autocaca.py.
//
// As regras continuam no mod store dos mods originais (namespace "auto-sell"), entao nada
// e migrado e a janela AutoSellWindow do client fala com este codigo sem mudar uma linha.
#pragma once

#include <utility>
#include <vector>

#include <common/cbasetypes.hpp>

class map_session_data;
struct s_storage;

/// Comando @autosell <id> list|inventory|info|set|remove|sset|sremove|enabled|tick|lockclear|lockadd|ignores|ignore
/// (o mesmo protocolo do antigo NPC npc/mods/auto-sell/auto_sell.txt).
int32 autosell_atcommand(const int32 fd, map_session_data* sd, const char* message);

/// Vende/descarta pelas regras agora (o que o tick fazia). Falso se o Auto Sell esta desligado.
bool autosell_run(map_session_data* sd, int32& sold, int64& earned, int32& discarded);

/// Comando @autostore <id> list|inventory|storage|info|set|remove|enabled|kafra|tick|ignore|ignores
/// (A2: Auto Store no C++; guarda e repoe direto no armazem, sem a Kafra aberta).
int32 autostore_atcommand(const int32 fd, map_session_data* sd, const char* message);

/// Guarda o excedente e repoe ate o alvo pelas regras agora. Falso se desligado ou (com "so perto
/// de uma Kafra") longe de uma; `why` diz o motivo.
bool autostore_run(map_session_data* sd, int32& stored, int32& restocked, const char** why);

/// Quanto cada regra ATIVA do Auto Store deixa na mochila (item, quantidade): "Repor ate" (repor), o maior entre
/// "Manter" e "Repor ate" (guardar e repor) ou "Manter" (guardar). O Organizar usa como minimo (#1024).
std::vector<std::pair<int32, int32>> autostore_pisos(map_session_data* sd);

/// Ha regra (ativa ou pausada, de qualquer escopo) do Auto Sell ou do Auto Store para este item?
/// A reciclagem automatica do Midgard nao toca nele.
bool autoitens_has_rule(map_session_data* sd, uint32 nameid);

/// Guarda `amount` do item no indice `idx` da mochila no armazem, sem a Kafra aberta.
/// 0 = ok, 1 = nao pode (equipado, nao armazenavel, vinculado...), 2 = armazem cheio/pilha no limite.
int32 autoitens_storage_put(map_session_data* sd, int32 idx, int32 amount);

/// Tira `amount` do indice `sidx` do armazem para a mochila, sem a Kafra aberta. 0 = ok.
int32 autoitens_storage_take(map_session_data* sd, int32 sidx, int32 amount);

/// Gancho do intif_parse_StorageReceived (apply-autocaca.py): uma pagina extra do armazem
/// (premium, stor_id > 0) chegou do char-server. Se foi o Auto Store que pediu, guarda/repoe nela
/// e salva SEM abrir a janela, e devolve true (o rAthena nao abre). Senao devolve false.
bool autoitens_premium_received(map_session_data* sd, const s_storage* p);

/// O Auto Store desistiu de esperar esta pagina (1 = principal): se a resposta ainda chegar, o autoitens_premium_received a descarta.
void autoitens_late(uint32 account_id, int32 page);

/// O Auto Store espera uma página extra do char-server? O lote da Kafra (#240) só começa depois.
bool autoitens_waiting(uint32 account_id);

/// Auto-ID nativo (#143): liga o timer que identifica a mochila de quem esta com ele ligado. Chamado no
/// do_init do map-server (apply-autocaca.py), uma vez.
void autoitens_init();

/// Comando @autoid [on|off|msg] (o mesmo do antigo NPC do mod auto-identify).
int32 autoid_atcommand(const int32 fd, map_session_data* sd, const char* message);
