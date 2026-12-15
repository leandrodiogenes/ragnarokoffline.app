// Midgard -- Observatório: coleta (F1). Só mede; não muda nada no jogo.
// Módulo 'observatory' (desligado por padrão: @midgard enable observatory).
// Base técnica: ro-source/docs/midgard/INVESTIGATIONS.md, INV-03 e INV-04.
//
// Totais por hora (UTC) em `midgard_metric_hour`. Uma linha por combinação de
// personagem, métrica, tipo, detalhe, mapa e automático/manual:
//
//   metric  kind                                  detail              qty         amount_in / amount_out
//   zeny    tipo da transação (npc_shop, ...)     NPC ou item:<id>    transações  zeny ganho / gasto
//   cash    tipo da transação                     NPC ou item:<id>    transações  cash ganho / gasto
//   item    tipo da movimentação                  id do item          movimentos  unidades que entraram / saíram
//   kill    mob, mvp, summon, mvp_summon          id do monstro       abates      -
//   exp     base, job                             mob ou other        ganhos      EXP / -
//   death   mob, player, other                    id do monstro       mortes      -
//   online  -                                     -                   minutos     -
//   dust, essence       recycle, recycle_auto, refine, grade, enchant, cards   -   operações   saldo que entrou / saiu
//   workshop  refine, grade, enchant, recycle     nível alvo          tentativas  sucessos (recycle: itens reciclados em qty)
//   material  refine, grade, buy                  id do item          operações   - / unidades gastas
//   loot    -                                     -                   itens pegos valor de venda no NPC (com o bônus do personagem)
//
// Zeny gasto na Forja tem detail forge:refine, forge:grade, forge:enchant ou forge:buy.
// 'bank' (depósito/saque) é transferência, não ganho. Movimentos de storage, troca, loja de
// jogador e correio não entram em 'item'. "summon" = monstro que não veio de um spawn do mapa.

#ifndef MIDGARD_OBSERVATORY_HPP
#define MIDGARD_OBSERVATORY_HPP

#include <string>

#include <common/cbasetypes.hpp>

class block_list;
class map_session_data;
class mob_data;
struct item;

namespace midgard {

void observatory_init();
void observatory_final();
/// Relê a flag do módulo (chamado quando a configuração muda).
void observatory_config();
/// Grava o que está em memória. Devolve quantas linhas foram enviadas.
size_t observatory_flush();

void obs_zeny(const map_session_data& sd, uint32 log_type, int64 amount);
/// A próxima mudança de zeny deste personagem é transferência dele para ele mesmo (ex.: depósito
/// no saldo do Mercado): entra como 'bank', que não conta como ganho nem gasto.
void obs_transfer(const map_session_data& sd);
/// Ganho (> 0) ou gasto (< 0) da conta que não passou pelo zeny de um personagem: compra e venda
/// pelo saldo do Mercado, bolsa dos companions. Com `sd` da mesma conta, fica no personagem dele
/// (mapa e Auto Caça incluídos); sem ele (ex.: venda offline), em char_id 0.
void obs_account_zeny(uint32 account_id, int64 amount, const char* source, const map_session_data* sd);
void obs_cash(const map_session_data& sd, uint32 log_type, int64 amount);
void obs_item(const map_session_data& sd, uint32 log_type, int32 amount, const item* it);
/// Oficinas do Midgard: linhas dust, essence, workshop e material da tabela acima.
void obs_workshop(const map_session_data& sd, const char* metric, const char* kind, const std::string& detail, int64 qty, int64 amount);
void obs_exp(const map_session_data& sd, const block_list* src, uint64 base, uint64 job);
void obs_death(const map_session_data& sd, block_list* src);
/// `sd` = quem o rAthena considera dono do abate (first_sd em mob_dead).
void obs_kill(const mob_data& md, const map_session_data* sd, bool by_script);

/// @obsui <pedido> get <desde, epoch em s> <a|m|t> <char id ou 0>: dados da janela, em JSON,
/// só da conta de quem pede. a = Auto Caça, m = manual, t = tudo.
/// @obsui <pedido> diag <desde> <fuso em s>: totais por dia e limites do diagnóstico.
int32 observatory_ui(const int32 fd, map_session_data* sd, const char* message);

/// Enquanto existir, abates não contam (@killmonster).
/// Dentro de um kill_ignore_scope (morte que não conta: @killmonster etc.)?
bool kill_ignored();
class kill_ignore_scope {
public:
	kill_ignore_scope();
	~kill_ignore_scope();
	kill_ignore_scope(const kill_ignore_scope&) = delete;
	kill_ignore_scope& operator=(const kill_ignore_scope&) = delete;
};

/// Enquanto existir, o zeny gasto fica com este detail ("forge:refine").
class zeny_source_scope {
public:
	explicit zeny_source_scope(const char* source);
	~zeny_source_scope();
	zeny_source_scope(const zeny_source_scope&) = delete;
	zeny_source_scope& operator=(const zeny_source_scope&) = delete;
};

/// Resposta às janelas do Midgard: "@@reply <req> <parte>/<total> ..." (fd 0 = testes, vai para o log).
extern std::string ui_last_reply;  ///< última resposta com fd 0; só os testes leem
void ui_reply(const int32 fd, const char* req, const std::string& payload);

}  // namespace midgard

#endif  // MIDGARD_OBSERVATORY_HPP
