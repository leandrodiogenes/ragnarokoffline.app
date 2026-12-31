// Mover itens em lote entre depósitos da Kafra, ou da mochila para um depósito (#240, #242).
// Doc: ro-source/KAFRA-PROJECT.md.
#pragma once

#include <functional>
#include <vector>

#include <common/cbasetypes.hpp>
#include <common/mmo.hpp>

class map_session_data;
struct PACKET_CZ_PC_SELL_ITEMLIST_sub;

namespace inventario {

/// Pacote do lote (CZ_PC_SELL_ITEMLIST com a marca 0xFFFE). false = não é do lote.
bool lote_pacote(map_session_data* sd, int32 n, const PACKET_CZ_PC_SELL_ITEMLIST_sub* list);
/// Gancho do intif_parse_StorageReceived: página que o lote pediu (não abre a janela). false = não é do lote.
bool lote_recebida(map_session_data* sd, const s_storage* p);
/// Gancho do intif_parse_StorageSaved (só TABLE_STORAGE).
void lote_gravado(uint32 account_id, uint8 stor_id, bool ok);
/// Há lote em andamento nesta conta? O Auto Store espera.
bool lote_ocupado(uint32 account_id);

// ---- núcleo, sem rede nem banco (usado pelo lote e pelo selftest)
struct LotePedido {
	int32 idx;     // slot da origem
	int32 amount;
	t_itemid nameid;
};
struct LoteMovido {
	item it;       // amount = quantidade movida
	int32 from, to;  // slot da origem e do destino
};
struct LoteResultado {
	std::vector<LoteMovido> moved;  // uma linha por slot de destino tocado
	int32 items = 0, units = 0;     // itens da origem que saíram (ao menos em parte) e unidades
	int32 absent = 0;               // pulados: não existem no destino ("só o que já existe")
	int32 full = 0;                 // ficaram (inteiros ou em parte): destino cheio ou pilha no limite
	int32 refused = 0;              // recusados: mudaram, equipados, não armazenáveis...
};
/// Um trecho: itens de uma origem para um destino (-1 = mochila, 0 = depósito principal, N = storage_N).
struct Lote {
	int32 src, dst;
	bool only_existing;
	std::vector<LotePedido> picks;  // por slot (a janela acabou de mostrar)
	std::vector<LoteMovido> keys;   // ou pela identidade do item (amount = quanto; from = slot provável)
};
/// Move vários lotes em sequência; a resposta vai em @@event kafralote e o desfazer devolve todos. Vale com a Kafra fechada (#1025).
void lote_iniciar(map_session_data* sd, std::vector<Lote> lots);
/// Auto Store pela receita (#1030): como lote_iniciar, sem mexer no Desfazer e com o aviso no chat. nullptr = começou.
const char* lote_iniciar_auto(map_session_data* sd, std::vector<Lote> lots);
/// Carrega todos os depósitos (sem abrir janela) e entrega: page(sid) = o depósito; ou error != nullptr.
using LotePaginas = std::function<s_storage*(int32 sid)>;
using LoteLeitor = std::function<void(map_session_data* sd, const LotePaginas& page, const char* error)>;
/// nullptr = começou; senão o motivo (o leitor não é chamado).
const char* lote_ler(map_session_data* sd, LoteLeitor reader);
/// Tira `amount` de `key` (identidade do item) do depósito `sid` para a mochila, mesmo com a Kafra fechada (Mercado, #751).
/// nullptr = começou (a resposta vai em @@event kafralote); senão o motivo.
const char* lote_tirar(map_session_data* sd, int32 sid, const item& key, int32 amount);
/// Guarda slots da mochila no depósito `sid`, mesmo com a Kafra fechada, sem Desfazer e sem aviso nas janelas da Kafra (Alquimia, #896).
/// nullptr = começou, e `aviso` recebe o resultado ou o erro; senão o motivo.
using LoteAviso = std::function<void(map_session_data* sd, const LoteResultado& r, const char* error)>;
const char* lote_guardar_em(map_session_data* sd, int32 sid, std::vector<LotePedido> picks, LoteAviso aviso);
bool lote_pode_guardar(map_session_data* sd, int32 idx);
/// Mochila de `quem` (você ou um membro do grupo sem client) -> depósitos da conta, pela conexão de `dono` (#1791). Sem Desfazer e sem
/// aviso nas janelas da Kafra. nullptr = começou, e `aviso` recebe o resultado ou o erro; senão o motivo.
const char* lote_guardar_de(map_session_data* dono, const map_session_data& quem, std::vector<Lote> lots, LoteAviso aviso);
/// Página de depósito mandada gravar por um lote e ainda sem confirmação do char-server (até 5 s)? Lida do banco agora, viria velha (#1613).
bool lote_gravando(uint32 account_id);
/// Depósito na tela: 0, N ou negativo (nenhum).
int32 lote_aberta(map_session_data* sd);

/// Põe até `amount` de `it` no depósito; devolve quanto coube. Cada slot tocado entra em `out`.
int32 lote_guardar(s_storage& dst, const item& it, int32 amount, int32 from, std::vector<LoteMovido>& out);
/// Depósito -> depósito.
LoteResultado lote_mover(s_storage& src, s_storage& dst, const std::vector<LotePedido>& picks, bool only_existing);

}  // namespace inventario
