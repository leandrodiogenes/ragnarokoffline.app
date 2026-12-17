// Midgard -- Ponte por pacote (épico 53, #773): pedido e resposta das janelas por pacote próprio, no lugar do chat.
//
// Hoje a janela manda `@<comando> <req> <texto>` como fala e recebe linhas `@@reply <req> N/M <texto>` de 180 bytes.
// Com a ponte, o mesmo pedido vai num pacote e a resposta volta inteira (até 60 KB por pacote, 512 KB no total).
//
// Pacotes (tamanho variável, IDs livres na packetver 20221005; o client registra os mesmos em PacketLength):
//   0x0CF0 CZ_UI_REQUEST  W id, W len, L req, char cmd[24], corpo (UTF-8, sem NUL)
//   0x0CF1 ZC_UI_REPLY    W id, W len, L req, B flags (1 = continua, 2 = erro), B código, corpo
//   0x0CF2 ZC_UI_EVENT    W id, W len, char cmd[24], corpo   (no lugar da linha @@event, #774)
//
// Aperto de mão (seguro com client ou servidor de versão antiga):
//   1. O client novo pergunta pelo chat: `@ponteui <req> hello`. Servidor antigo não conhece o comando: a janela fica no chat.
//   2. O servidor novo marca a sessão, sobe o buffer de leitura dela para 32 KB e responde pelo chat
//      `1|*` (versão; `*` = todo comando, #774) ou `off`.
//   3. Só então o client manda pacotes. O servidor só responde por pacote a pedido que chegou por pacote;
//      comando desligado responde "não liberado" e o client refaz o pedido pelo chat.
//
// O despachante entrega o pedido ao is_atcommand, como se fosse digitado: mesma permissão de grupo, mesmos
// bindatcmd de NPC, mesmo log (quiet_command). Pedido que não cabe em CHAT_SIZE_MAX (#775, até ~32 KB) vai por
// midgard_ponte_exec (custom/atcommand.inc), com as mesmas checagens: o C++ recebe o texto inteiro; o NPC recebe
// os parâmetros de sempre (o rAthena para de ler numa palavra de 127 letras) e lê o corpo inteiro com
// `uibody(<req>)`. Pelo chat o teto de 254 bytes continua.
// Resposta: `ui_reply` vai direto num pacote; quem responde em linhas `@@reply` (dispbottom do NPC, C++ montado
// à mão, modstore) é juntado por ponte_line, chamado no clif_displaymessage e no clif_messagecolor_target.
// Na sessão que fez o aperto de mão, toda linha `@@event` vira 0x0CF2.
//
// Config (@midgard set ponte <chave> 0|1): `enabled` (tudo), `todos` (padrão 1), `<comando>` (desliga ou liga um),
// `eventos` (padrão 1, avisos por pacote).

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
/// Linha de chat para o jogador (clif_displaymessage / dispbottom): true = foi por pacote e não vai pelo chat.
bool ponte_line(const int32 fd, const char* line);
/// Troca de personagem do grupo (#786): a conexão `fd` agora é de `sd`; a sessão da ponte acompanha (sem novo aperto de mão).
void ponte_rebind(const int32 fd, const map_session_data& sd);
/// Corpo inteiro do pedido <req> que veio por pacote (o texto depois do id), para o buildin uibody (#775); "" se não veio.
std::string ponte_body(map_session_data* sd, uint32 req);

}  // namespace midgard

#endif  // MIDGARD_PONTE_HPP
