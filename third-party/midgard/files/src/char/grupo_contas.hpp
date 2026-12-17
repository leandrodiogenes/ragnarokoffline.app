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
// A tabela é lida uma vez: a ligação conta -> principal só muda com os servidores parados (`ragnarok-stack sql --write`).
//
// Seleção de personagem com todos (#812): na conta principal, a lista mostra também os personagens das contas ligadas, em
// vagas livres da principal ("vagas virtuais"). Escolher um deles faz dele o líder: ele vem para a principal e o personagem
// da principal que está no grupo salvo (#MG_GRUPO$) vai para a conta ligada dele, numa transação (remanejar). Só muda o
// personagem da linha `midgard_grupo_conta`, nunca a ligação conta -> principal. Plano: docs/grupo-personagens/LIDER-PLANO.md.

#ifndef MIDGARD_CHAR_GRUPO_CONTAS_HPP
#define MIDGARD_CHAR_GRUPO_CONTAS_HPP

#include <algorithm>
#include <cstdlib>
#include <sstream>
#include <string>
#include <unordered_map>
#include <unordered_set>
#include <vector>

#include <common/cbasetypes.hpp>
#include <common/showmsg.hpp>
#include <common/sql.hpp>

#include "char.hpp"   // char_session_data, char_get_chardb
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

// ---------------------------------------------------------------- seleção com todos os personagens (#812)

/// Contas ligadas a uma principal (o mapa ao contrário).
inline std::vector<uint32> ligadas(uint32 p) {
	if (!lido())
		ler();
	std::vector<uint32> out;
	for (const auto& [a, pr] : mapa())
		if (pr == p)
			out.push_back(a);
	return out;
}

/// Vagas virtuais da última lista de cada principal: vaga -> char_id do personagem ligado.
inline std::unordered_map<uint32, std::unordered_map<int32, uint32>>& virtuais() {
	static std::unordered_map<uint32, std::unordered_map<int32, uint32>> m;
	return m;
}
inline std::unordered_set<uint32>& da_lista() {
	static std::unordered_set<uint32> s;
	return s;
}

inline bool tem_tabela(const char* nome) {
	static std::unordered_map<std::string, bool> visto;
	auto it = visto.find(nome);
	if (it != visto.end())
		return it->second;
	bool ok = false;
	if (SQL_SUCCESS == Sql_Query(sql_handle, "SHOW TABLES LIKE '%s'", nome)) {
		ok = Sql_NumRows(sql_handle) > 0;
		Sql_FreeResult(sql_handle);
	}
	return visto[nome] = ok;
}

/// Reparo (2026-12-17): uma conta ligada sem personagem, cujo personagem da linha `midgard_grupo_conta` está na principal e
/// fora do jogo, recebe ele de volta (como o `grupo_contas.py ida`). Desfaz o que a troca incompleta deixou e não toca em
/// quem não tem linha (os personagens que são só da principal). Roda na lista da seleção, com ninguém da conta no mapa.
inline void reparar(uint32 p) {
	struct Linha { uint32 a, c; };
	std::vector<Linha> casos;
	if (SQL_SUCCESS != Sql_Query(sql_handle, "SELECT g.`account_id`, g.`char_id` FROM `midgard_grupo_conta` g "
			"WHERE g.`principal_id` = %u AND NOT EXISTS (SELECT 1 FROM `char` c WHERE c.`account_id` = g.`account_id`) "
			"AND EXISTS (SELECT 1 FROM `char` c WHERE c.`char_id` = g.`char_id` AND c.`account_id` = %u AND c.`online` = 0 AND c.`delete_date` = 0)", p, p)) {
		Sql_ShowDebug(sql_handle);
		return;
	}
	while (SQL_SUCCESS == Sql_NextRow(sql_handle)) {
		char* a = nullptr;
		char* c = nullptr;
		Sql_GetData(sql_handle, 0, &a, nullptr);
		Sql_GetData(sql_handle, 1, &c, nullptr);
		if (a != nullptr && c != nullptr)
			casos.push_back({ static_cast<uint32>(std::strtoul(a, nullptr, 10)), static_cast<uint32>(std::strtoul(c, nullptr, 10)) });
	}
	Sql_FreeResult(sql_handle);
	for (const Linha& x : casos) {
		const std::string A = std::to_string(x.a), C = std::to_string(x.c), P = std::to_string(p);
		std::vector<std::string> q = { "START TRANSACTION",
			"UPDATE `char` SET `account_id` = " + A + ", `char_num` = 0 WHERE `char_id` = " + C + " AND `account_id` = " + P };
		for (const char* t : { "sc_data", "skillcooldown", "pet", "vendings", "buyingstores", "party_bookings", "guild_expulsion" })
			if (tem_tabela(t))
				q.push_back(std::string("UPDATE `") + t + "` SET `account_id` = " + A + " WHERE `char_id` = " + C);
		q.push_back("UPDATE `party` SET `leader_id` = " + A + " WHERE `leader_char` = " + C);
		bool ok = true;
		for (const std::string& y : q)
			if (SQL_ERROR == Sql_QueryStr(sql_handle, y.c_str())) {
				Sql_ShowDebug(sql_handle);
				ok = false;
				break;
			}
		Sql_QueryStr(sql_handle, ok ? "COMMIT" : "ROLLBACK");
		if (ok) {
			char_get_chardb().erase(x.c);
			ShowInfo("grupo: reparo: o personagem %u voltou para a conta ligada %u (estava na principal %u).\n", x.c, x.a, p);
		}
	}
}

/// WHERE da lista da seleção (char_mmo_chars_fromsql). Sem contas ligadas é o do rAthena; com elas, a principal primeiro
/// (vagas dela) e depois os ligados, que recebem vagas livres em vaga().
inline std::string where_lista(uint32 aid, int32 max_chars) {
	virtuais()[aid].clear();
	da_lista().clear();
	const std::vector<uint32> lig = ligadas(aid);
	if (!lig.empty())
		reparar(aid);
	std::string base = "`account_id`='" + std::to_string(aid) + "' AND `char_num` < '" + std::to_string(max_chars) + "'";
	if (lig.empty())
		return base;
	std::string in;
	for (uint32 a : lig)
		in += (in.empty() ? "" : ",") + std::to_string(a);
	if (SQL_SUCCESS == Sql_Query(sql_handle, "SELECT `char_id` FROM `char` WHERE `account_id` IN (%s) AND `delete_date` = 0", in.c_str())) {
		while (SQL_SUCCESS == Sql_NextRow(sql_handle)) {
			char* c = nullptr;
			Sql_GetData(sql_handle, 0, &c, nullptr);
			if (c != nullptr)
				da_lista().insert(static_cast<uint32>(std::strtoul(c, nullptr, 10)));
		}
		Sql_FreeResult(sql_handle);
	} else {
		Sql_ShowDebug(sql_handle);
	}
	return "(" + base + ") OR (`account_id` IN (" + in + ") AND `delete_date` = 0) ORDER BY `account_id` <> '" + std::to_string(aid) + "', `char_num`";
}

/// Na volta da lista: personagem de conta ligada ganha uma vaga livre da principal (a vaga que o client mostra e manda).
inline void vaga(char_session_data& sd, mmo_charstatus& p, int32 max_chars) {
	if (!da_lista().count(p.char_id))
		return;
	const int32 limite = std::min<int32>(max_chars, sd.char_slots > 0 ? sd.char_slots : max_chars);
	for (int32 k = 0; k < limite; ++k)
		if (sd.found_char[k] == -1) {
			p.slot = static_cast<uint8>(k);
			virtuais()[sd.account_id][k] = p.char_id;
			return;
		}
	ShowWarning("grupo: sem vaga livre na conta %u para mostrar o personagem ligado %u.\n", sd.account_id, p.char_id);
}

inline int64 um_numero(const std::string& q) {
	int64 v = -1;
	if (SQL_SUCCESS == Sql_QueryStr(sql_handle, q.c_str()) && SQL_SUCCESS == Sql_NextRow(sql_handle)) {
		char* d = nullptr;
		Sql_GetData(sql_handle, 0, &d, nullptr);
		v = d != nullptr ? std::strtoll(d, nullptr, 10) : -1;
	}
	Sql_FreeResult(sql_handle);
	return v;
}

/// Escolheu a vaga `slot` na seleção. Vaga virtual: o personagem ligado vira o líder (vem para a principal, na vaga
/// escolhida) e o personagem da principal que está no grupo salvo vai para a conta ligada dele. false = não deu (a seleção
/// recusa); vaga normal devolve true sem fazer nada.
inline bool remanejar(char_session_data& sd, int32 slot) {
	auto vm = virtuais().find(sd.account_id);
	if (vm == virtuais().end())
		return true;
	auto vs = vm->second.find(slot);
	if (vs == vm->second.end())
		return true;
	const uint32 p = sd.account_id, m = vs->second;
	const int64 a = um_numero("SELECT `account_id` FROM `char` WHERE `char_id` = " + std::to_string(m) + " AND `delete_date` = 0");
	if (a <= 0 || principal(static_cast<uint32>(a)) != p || static_cast<uint32>(a) == p) {
		ShowWarning("grupo: remanejo recusado: o personagem %u não está numa conta ligada à %u.\n", m, p);
		return false;
	}
	if (um_numero("SELECT `online` FROM `char` WHERE `char_id` = " + std::to_string(m)) != 0) {
		ShowWarning("grupo: remanejo recusado: o personagem %u ainda está no jogo.\n", m);
		return false;
	}
	if (um_numero("SELECT COUNT(*) FROM `char` WHERE `account_id` = " + std::to_string(p) + " AND `char_num` = " + std::to_string(slot)) != 0) {
		ShowWarning("grupo: remanejo recusado: a vaga %d da conta %u já está ocupada.\n", slot, p);
		return false;
	}
	// Quem sai da principal: o personagem dela que está no grupo salvo (#MG_GRUPO$, na principal).
	uint32 l = 0;
	// #MG_GRUPO$ tem um # só: fica na acc_reg_str (as ## é que vão para a global_acc_reg_str). Com a tabela errada o líder
	// antigo não saía da principal e todos foram parar nela (2026-12-17).
	if (SQL_SUCCESS == Sql_Query(sql_handle, "SELECT `value` FROM `acc_reg_str` WHERE `account_id` = %u AND `key` = '#MG_GRUPO$' AND `index` = 0 LIMIT 1", p)
			&& SQL_SUCCESS == Sql_NextRow(sql_handle)) {
		char* d = nullptr;
		Sql_GetData(sql_handle, 0, &d, nullptr);
		std::string lista = d != nullptr ? d : "";
		Sql_FreeResult(sql_handle);
		std::istringstream in(lista);
		for (std::string tok; std::getline(in, tok, ',');) {
			const uint32 c = static_cast<uint32>(std::strtoul(tok.c_str(), nullptr, 10));
			if (c != 0 && c != m && um_numero("SELECT COUNT(*) FROM `char` WHERE `char_id` = " + std::to_string(c) + " AND `account_id` = " + std::to_string(p)) == 1) {
				l = c;
				break;
			}
		}
	} else {
		Sql_FreeResult(sql_handle);
	}
	if (l != 0 && um_numero("SELECT `online` FROM `char` WHERE `char_id` = " + std::to_string(l)) != 0) {
		ShowWarning("grupo: remanejo recusado: o líder atual %u ainda está no jogo.\n", l);
		return false;
	}
	const std::string P = std::to_string(p), A = std::to_string(a), M = std::to_string(m), L = std::to_string(l), S = std::to_string(slot);
	std::vector<std::string> q = { "START TRANSACTION" };
	if (l != 0)
		q.push_back("UPDATE `char` SET `account_id` = " + A + ", `char_num` = 0 WHERE `char_id` = " + L + " AND `account_id` = " + P);
	q.push_back("UPDATE `char` SET `account_id` = " + P + ", `char_num` = " + S + " WHERE `char_id` = " + M + " AND `account_id` = " + A);
	for (const char* t : { "sc_data", "skillcooldown", "pet", "vendings", "buyingstores", "party_bookings", "guild_expulsion" }) {
		if (!tem_tabela(t))
			continue;
		if (l != 0)
			q.push_back(std::string("UPDATE `") + t + "` SET `account_id` = " + A + " WHERE `char_id` = " + L);
		q.push_back(std::string("UPDATE `") + t + "` SET `account_id` = " + P + " WHERE `char_id` = " + M);
	}
	if (l != 0)
		q.push_back("UPDATE `party` SET `leader_id` = " + A + " WHERE `leader_char` = " + L);
	q.push_back("UPDATE `party` SET `leader_id` = " + P + " WHERE `leader_char` = " + M);
	if (l != 0)
		q.push_back("UPDATE `midgard_grupo_conta` SET `char_id` = " + L + " WHERE `account_id` = " + A);
	for (const std::string& x : q) {
		if (SQL_ERROR == Sql_QueryStr(sql_handle, x.c_str())) {
			Sql_ShowDebug(sql_handle);
			Sql_QueryStr(sql_handle, "ROLLBACK");
			ShowWarning("grupo: remanejo desfeito (erro no banco).\n");
			return false;
		}
	}
	if (SQL_ERROR == Sql_QueryStr(sql_handle, "COMMIT")) {
		Sql_ShowDebug(sql_handle);
		Sql_QueryStr(sql_handle, "ROLLBACK");
		return false;
	}
	// O char-server guarda personagens na memória: os dois recarregam do banco.
	char_get_chardb().erase(m);
	if (l != 0)
		char_get_chardb().erase(l);
	vm->second.clear();
	ShowInfo("grupo: %u virou líder na conta %u (vaga %d); %u foi para a conta ligada %lld.\n", m, p, slot, l, static_cast<long long>(a));
	return true;
}

}  // namespace grupo_contas

#endif  // MIDGARD_CHAR_GRUPO_CONTAS_HPP
