// Mover itens em lote entre depósitos da Kafra, ou da mochila para um depósito (#240, #242).
// Doc: ro-source/KAFRA-PROJECT.md.
#pragma once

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
/// Põe até `amount` de `it` no depósito; devolve quanto coube. Cada slot tocado entra em `out`.
int32 lote_guardar(s_storage& dst, const item& it, int32 amount, int32 from, std::vector<LoteMovido>& out);
/// Depósito -> depósito.
LoteResultado lote_mover(s_storage& src, s_storage& dst, const std::vector<LotePedido>& picks, bool only_existing);

}  // namespace inventario
