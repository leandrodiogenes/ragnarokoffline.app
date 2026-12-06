// Midgard -- núcleo nativo da expansão (ro-source/docs/midgard/).
// Schema próprio (`midgard_*`, InnoDB) criado e migrado pelo map-server no boot (DEC-03).
// Aplicado no checkout do rAthena por scripts/apply-midgard.py.
//
// Contratos (M0-13):
//  - Eventos: operation_id único; repetir a mesma operação nunca grava duas vezes.
//    record_event() grava na hora (operações de valor); queue_event() acumula e grava a
//    cada FLUSH_INTERVAL ou ao desligar (eventos frequentes, ex.: abates).
//  - Flags: cada módulo começa DESLIGADO; liga com midgard_config(module, 'enabled') = 1.
//  - Config: toda mudança sobe a versão da linha e vai para o histórico, na mesma transação.
//    config_version() = id do último registro do histórico (0 = nunca configurado).

#ifndef MIDGARD_HPP
#define MIDGARD_HPP

#include <string>

#include <common/cbasetypes.hpp>

class map_session_data;

namespace midgard {

/// Cria/migra o schema e carrega a configuração. Em falha, registra o erro e deixa o
/// Midgard desligado; o map-server continua subindo normalmente.
void init();
void final();

/// true quando o schema está na versão que este binário conhece.
bool ready();

/// Versão do schema de um módulo gravada em `midgard_schema` (0 = ausente).
uint32 schema_version(const char* module);

// ------------------------------------------------------------------ configuração

/// Módulo ligado? Falso se o núcleo não está pronto ou se não há flag.
bool enabled(const char* module);
int64 config_int(const char* module, const char* key, int64 fallback);
uint32 config_version();
/// Grava (transação: valor + histórico) e recarrega o cache. `by` = quem mudou.
bool set_config_int(const char* module, const char* key, int64 value, const char* by);
bool reload_config();

// ------------------------------------------------------------------ eventos

struct s_event {
	std::string operation_id;  ///< [A-Za-z0-9:._-]{1,64}
	std::string event_type;    ///< [a-z0-9_.]{1,48}
	std::string source;        ///< [a-z0-9_.:]{1,32}
	uint32 account_id = 0;
	uint32 char_id = 0;
	std::string map;
	std::string payload;       ///< JSON ou vazio (o banco recusa JSON inválido)
	std::string created_at;    ///< preenchido pelo núcleo (UTC, ms)
};

enum e_event_result : int8 {
	EVENT_ERROR = -1,
	EVENT_DUPLICATE = 0,
	EVENT_WRITTEN = 1,
};

e_event_result record_event(s_event event);
/// false se o evento é inválido ou o núcleo não está pronto (nada é enfileirado).
bool queue_event(s_event event);
/// Grava a fila agora. Devolve quantos eventos novos entraram.
size_t flush_events();
/// Id novo e único: "<prefixo>:<char_id>:<ms UTC>:<contador>".
std::string new_operation_id(const char* prefix, uint32 char_id);
/// Preenche conta/personagem/mapa a partir do jogador (sd pode ser nullptr).
void fill_actor(s_event& event, map_session_data* sd);

// ------------------------------------------------------------------ identidade de item (M0-14, DEC-04)

/// unique_id do item na posição `idx` da mochila, como texto. Não-empilhável ainda sem id
/// (kit inicial, criado direto pelo char-server) ganha um na hora; empilhável sem id = "0".
/// "" se a posição não tem item.
std::string item_uid(map_session_data* sd, int32 idx);
/// Posição na mochila do item com esse unique_id, ou -1 (0 nunca casa).
int32 item_index_by_uid(map_session_data* sd, uint64 uid);

// ------------------------------------------------------------------ administração

/// @midgard status | reload | flush | get <módulo> <chave> | set <módulo> <chave> <inteiro>
///          | enable <módulo> | disable <módulo>
int32 atcommand(const int32 fd, map_session_data* sd, const char* message);

}  // namespace midgard

#endif  // MIDGARD_HPP
