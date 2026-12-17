// Midgard -- contas ligadas do grupo de personagens (épico 55: F1 #787, #795, #796), lado do char-server.
// Copiado para src/char por scripts/apply-midgard.py; os ganchos no inter.cpp e no int_storage.cpp são do
// scripts/apply-grupo-char.py (roda por último no build-server.sh).
//
// Cada personagem do grupo mora numa conta de login interna, ligada à conta principal em `midgard_grupo_conta`
// (schema v32 do Midgard; gravada só por ro-source/tools/grupo_contas.py, com o jogo parado). O que é "da conta" e o
// char-server guarda continua na principal:
//   - variáveis de conta `#` (inter_savereg / inter_accreg_fromsql): cash, dust, limites da Bossnia, Reciclagem...;
//   - Kafra e as páginas (storage_fromsql / storage_tosql, TABLE_STORAGE com qualquer stor_id).
// As respostas ao map-server continuam com a conta de login (o map-server acha o personagem por ela).
// A tabela é lida uma vez: ela só muda com os servidores parados (`ragnarok-stack sql --write` reinicia tudo).

#ifndef MIDGARD_CHAR_GRUPO_CONTAS_HPP
#define MIDGARD_CHAR_GRUPO_CONTAS_HPP

#include <cstdlib>
#include <unordered_map>

#include <common/cbasetypes.hpp>
#include <common/showmsg.hpp>
#include <common/sql.hpp>

#include "inter.hpp"  // sql_handle

namespace grupo_contas {

inline std::unordered_map<uint32, uint32>& mapa() {
	static std::unordered_map<uint32, uint32> m;
	return m;
}

inline bool& lido() {
	static bool b = false;
	return b;
}

inline void ler() {
	lido() = true;
	mapa().clear();
	if (SQL_ERROR == Sql_QueryStr(sql_handle, "SHOW TABLES LIKE 'midgard_grupo_conta'")) {
		Sql_ShowDebug(sql_handle);
		return;
	}
	const bool existe = Sql_NumRows(sql_handle) > 0;
	Sql_FreeResult(sql_handle);
	if (!existe)
		return;
	if (SQL_ERROR == Sql_QueryStr(sql_handle, "SELECT `account_id`, `principal_id` FROM `midgard_grupo_conta`")) {
		Sql_ShowDebug(sql_handle);
		return;
	}
	while (SQL_SUCCESS == Sql_NextRow(sql_handle)) {
		char* a = nullptr;
		char* p = nullptr;
		Sql_GetData(sql_handle, 0, &a, nullptr);
		Sql_GetData(sql_handle, 1, &p, nullptr);
		if (a != nullptr && p != nullptr)
			mapa()[static_cast<uint32>(std::strtoul(a, nullptr, 10))] = static_cast<uint32>(std::strtoul(p, nullptr, 10));
	}
	Sql_FreeResult(sql_handle);
	if (!mapa().empty())
		ShowInfo("grupo: %u conta(s) ligada(s); Kafra e variaveis # ficam na conta principal.\n", static_cast<uint32>(mapa().size()));
}

/// Conta principal de uma conta de login; conta sem ligação devolve ela mesma.
inline uint32 principal(uint32 account_id) {
	if (!lido())
		ler();
	auto it = mapa().find(account_id);
	return it == mapa().end() ? account_id : it->second;
}

}  // namespace grupo_contas

#endif  // MIDGARD_CHAR_GRUPO_CONTAS_HPP
