// Midgard -- Ponte por pacote (épico 53, #773): pedido e resposta das janelas por pacote próprio, no lugar do chat.
//
// Hoje a janela manda `@<comando> <req> <texto>` como fala e recebe linhas `@@reply <req> N/M <texto>` de 180 bytes.
// Com a ponte, o mesmo pedido vai num pacote e a resposta volta inteira (até 60 KB por pacote, 512 KB no total).
//
// Pacotes (tamanho variável, IDs livres na packetver 20221005; o client registra os mesmos em PacketLength):
//   0x0CF0 CZ_UI_REQUEST  W id, W len, L req, char cmd[24], corpo (UTF-8, sem NUL)
//   0x0CF1 ZC_UI_REPLY    W id, W len, L req, B flags (1 = continua, 2 = erro), B código, corpo
//   0x0CF2 ZC_UI_EVENT    reservado para os avisos (@@event), #774
//
// Aperto de mão (seguro com client ou servidor de versão antiga):
//   1. O client novo pergunta pelo chat: `@ponteui <req> hello`. Servidor antigo não conhece o comando: a janela fica no chat.
//   2. O servidor novo marca a sessão, sobe o buffer de leitura dela para 32 KB e responde pelo chat
//      `1|cmd,cmd,...` (versão e comandos liberados) ou `off`.
//   3. Só então o client manda pacotes, e só para os comandos liberados. O servidor só responde por pacote
//      a pedido que chegou por pacote; o resto continua no chat.
//
// O despachante entrega o pedido ao is_atcommand, como se fosse digitado: mesma permissão de grupo, mesmos
// bindatcmd de NPC, mesmo log (quiet_command). Por isso, até a #775, o pedido inteiro cabe em CHAT_SIZE_MAX.
// Resposta de módulo que não passa por ui_reply (NPC, @@reply montado à mão) ainda volta pelo chat; o client
// aceita a resposta pelos dois caminhos.
//
// Config (@midgard set ponte <chave> 0|1): `enabled` (padrão 1) e um por comando liberado (padrão: só atlasui).

#ifndef MIDGARD_PONTE_HPP
#define MIDGARD_PONTE_HPP

#include <string>

#include <common/cbasetypes.hpp>

class map_session_data;

namespace midgard {

constexpr uint16 PONTE_CZ_REQUEST = 0x0cf0;
constexpr uint16 PONTE_ZC_REPLY = 0x0cf1;
constexpr uint16 PONTE_ZC_EVENT = 0x0cf2;

/// @ponteui <req> hello -- aperto de mão pelo chat.
int32 ponte_ui(const int32 fd, map_session_data* sd, const char* message);
/// Pacote 0x0CF0 (clif_parse_UiRequest).
void ponte_request(const int32 fd, map_session_data* sd);
/// Resposta de um pedido que veio por pacote: manda ZC_UI_REPLY e devolve true. False = o pedido veio pelo chat.
bool ponte_reply(const int32 fd, const char* req, const std::string& payload);

}  // namespace midgard

#endif  // MIDGARD_PONTE_HPP
