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
#include <vector>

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
/// Valor em texto (até 1024 letras); `fallback` se a chave não existe ou é numérica.
std::string config_str(const char* module, const char* key, const std::string& fallback);
uint32 config_version();
/// Grava (transação: valor + histórico) e recarrega o cache. `by` = quem mudou.
bool set_config_int(const char* module, const char* key, int64 value, const char* by);
/// Igual, para texto (listas de bônus do Álbum, por exemplo).
bool set_config_str(const char* module, const char* key, const std::string& value, const char* by);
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
	std::string after_sql;     ///< só em value_save: comando rodado depois de salvar o personagem
	std::vector<std::string> more_sql;   ///< idem, quando são vários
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
/// Vestido, o item pode sair e voltar agora para a mesma posição? (fora do corpo: sempre)
bool can_reequip(map_session_data* sd, int32 idx);
/// Registra que o item foi alterado no lugar (setitemidx). Vale para sempre.
void item_touched(uint64 uid);
/// Posição na mochila do item com esse unique_id, ou -1 (0 nunca casa).
int32 item_index_by_uid(map_session_data* sd, uint64 uid);

// ------------------------------------------------------------------ proveniência (M0-15)
//
// Um não-empilhável que entra na mochila SEM unique_id está nascendo; com id, só mudou de lugar.
// Com o módulo 'origin' ligado, o nascimento vai para `midgard_item_origin`:
//   mob_drop, mvp, steal (ref = mob) | ground (chão, sem monstro) | npc_shop | cash_shop | gm
//   script (detail = NPC, ou ref = item usado, ex.: caixa) | quest | craft | barter | mail
//   vendor_bot (loja de rua da população) | other
// Sem linha = desconhecido (legado ou transferência de item sem id).
// ATENÇÃO: NPC que recria o item (delitemidx + getitem*) aparece como 'script' com o nome dele.

/// Contexto de quem está entregando o item (pilha por escopo; vale para PICKDROP_PLAYER).
class origin_scope {
public:
	origin_scope(const char* origin, int32 ref);
	~origin_scope();
	origin_scope(const origin_scope&) = delete;
	origin_scope& operator=(const origin_scope&) = delete;

private:
	const char* prev_origin_;
	int32 prev_ref_;
};

/// Um NPC vai recriar agora o equipamento `uid` (Lixeira, companions): o próximo `nameid` que nascer neste instante herda a origem e a
/// marca de alterado dele, em vez de nascer como "script". O unique_id continua novo, então nunca há id repetido.
void item_inherit(uint64 uid, uint32 nameid);

/// Chamado pelo pc_additem quando o item da posição `idx` acabou de ganhar o unique_id.
void item_born(map_session_data* sd, int32 idx, uint32 log_type);

/// Grava agora as origens ainda na memória (antes de consultar `midgard_item_origin`).
void flush_item_origins();

/// Origem do origin_scope ativo agora (nullptr = nenhum). Ex.: "caixa" quando a Caixa de Itens devolve um item.
const char* current_origin_scope();
/// Referência do origin_scope ativo (monstro em mob_drop/mvp/steal; 0 = nenhuma). Celebração de carta (album.hpp).
int32 current_origin_ref();

// ------------------------------------------------------------------ gravação após operação de valor (DEC-08)

/// Salva personagem, variáveis e mochila juntos e só então grava `event` no journal.
/// No máximo um salvamento por personagem a cada core.save_ms (padrão 2000; 0 = não antecipa o
/// salvamento): o primeiro é imediato, os seguintes se agrupam num só.
void value_save(map_session_data* sd, s_event event);

// ------------------------------------------------------------------ log de comandos

/// true para os pedidos que as janelas mandam sozinhas ("@caixa 12 abrir 302", "@albui 3 list"...): o
/// log_atcommand não os grava (o atcommandlog passava de 200 mil linhas). Comandos digitados continuam no log.
bool quiet_command(const char* message);

// ------------------------------------------------------------------ administração

/// @midgard status | reload | flush | get <módulo> <chave> | set <módulo> <chave> <inteiro>
///          | enable <módulo> | disable <módulo>
int32 atcommand(const int32 fd, map_session_data* sd, const char* message);

}  // namespace midgard

#endif  // MIDGARD_HPP
