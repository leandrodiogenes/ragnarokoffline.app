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
#include <common/random.hpp>
#include <common/showmsg.hpp>
#include <common/sql.hpp>

#include "char.hpp"   // char_session_data, char_get_chardb
#include "inter.hpp"  // sql_handle

/// int_party.cpp (scripts/apply-grupo-char.py): o personagem mudou de conta de login; a party em memória passa a ter a conta nova.
void int_party_midgard_conta(uint32 char_id, uint32 account_id);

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

inline int64 um_numero(const std::string& q);
/// O personagem mudou de conta (depois do COMMIT): esquece a ficha em memória e corrige a conta dele na party (#1741). Sem isso o servidor
/// não o reconhecia como membro, ele perdia a party ao entrar e ela ficava no banco sem ninguém, prendendo o nome.
inline void conta_mudou(uint32 c) {
	char_get_chardb().erase(c);
	if (const int64 a = um_numero("SELECT `account_id` FROM `char` WHERE `char_id` = " + std::to_string(c)); a > 0)
		int_party_midgard_conta(c, static_cast<uint32>(a));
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
			conta_mudou(x.c);
			ShowInfo("grupo: reparo: o personagem %u voltou para a conta ligada %u (estava na principal %u).\n", x.c, x.a, p);
		}
	}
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

/// Dá ao personagem `c` da principal `p` uma conta interna, como o `grupo_contas.py ida`: login `grp<char_id>` (ou
/// `grp<char_id>_N`, se o nome já for de outro membro) com senha que ninguém conhece, o personagem vai para ela (vaga 0) e a
/// linha da `midgard_grupo_conta` é criada. Só personagem da principal, fora do jogo, sem ligação. false = não ligou.
inline bool ligar_um(uint32 p, uint32 c) {
	const std::string C = std::to_string(c), P = std::to_string(p);
	if (um_numero("SELECT COUNT(*) FROM `char` WHERE `char_id` = " + C + " AND `account_id` = " + P + " AND `online` = 0 AND `delete_date` = 0") != 1
			|| um_numero("SELECT COUNT(*) FROM `midgard_grupo_conta` WHERE `char_id` = " + C) != 0) {
		ShowWarning("grupo: ligar recusado para o personagem %u (fora da principal, online ou já ligado).\n", c);
		return false;
	}
	// O login interno nasce grp<char_id>, mas a troca de líder (remanejar) troca os personagens de conta e o nome não
	// acompanha: grp<este personagem> pode já guardar outro membro (2026-12-18, Chemical). Usa o primeiro nome livre.
	std::string login = "grp" + C;
	for (int32 n = 2; um_numero("SELECT COUNT(*) FROM `login` WHERE `userid` = '" + login + "'") != 0; ++n)
		login = "grp" + C + "_" + std::to_string(n);
	std::string sexo = "M";
	if (SQL_SUCCESS == Sql_Query(sql_handle, "SELECT `sex` FROM `char` WHERE `char_id` = %u", c) && SQL_SUCCESS == Sql_NextRow(sql_handle)) {
		char* d = nullptr;
		Sql_GetData(sql_handle, 0, &d, nullptr);
		if (d != nullptr && (d[0] == 'M' || d[0] == 'F'))
			sexo = std::string(1, d[0]);
	}
	Sql_FreeResult(sql_handle);
	char senha[33];
	for (int32 i = 0; i < 32; ++i)
		senha[i] = "0123456789abcdef"[rnd() % 16];
	senha[32] = '\0';
	std::vector<std::string> q = { "START TRANSACTION",
		"INSERT INTO `login` (`userid`, `user_pass`, `sex`, `email`, `group_id`, `state`, `birthdate`, `character_slots`) VALUES ('" + login + "', '"
			+ senha + "', '" + sexo + "', '', 0, 0, '2000-01-01', 0)",
		"SET @a := LAST_INSERT_ID()",
		"UPDATE `char` SET `account_id` = @a, `char_num` = 0 WHERE `char_id` = " + C + " AND `account_id` = " + P };
	for (const char* t : { "sc_data", "skillcooldown", "pet", "vendings", "buyingstores", "party_bookings", "guild_expulsion" })
		if (tem_tabela(t))
			q.push_back(std::string("UPDATE `") + t + "` SET `account_id` = @a WHERE `char_id` = " + C);
	q.push_back("UPDATE `party` SET `leader_id` = @a WHERE `leader_char` = " + C);
	q.push_back("INSERT INTO `midgard_grupo_conta` (`account_id`, `principal_id`, `char_id`, `criado`) VALUES (@a, " + P + ", " + C + ", UTC_TIMESTAMP())");
	bool ok = true;
	for (const std::string& y : q)
		if (SQL_ERROR == Sql_QueryStr(sql_handle, y.c_str())) {
			Sql_ShowDebug(sql_handle);
			ok = false;
			break;
		}
	if (!ok || SQL_ERROR == Sql_QueryStr(sql_handle, "COMMIT")) {
		Sql_QueryStr(sql_handle, "ROLLBACK");
		ShowWarning("grupo: ligar o personagem %u desfeito (erro no banco).\n", c);
		return false;
	}
	const int64 a = um_numero("SELECT `account_id` FROM `char` WHERE `char_id` = " + C);
	if (a > 0)
		mapa()[static_cast<uint32>(a)] = p;
	conta_mudou(c);
	ShowInfo("grupo: o personagem %u ganhou a conta ligada %lld (principal %u).\n", c, static_cast<long long>(a), p);
	return true;
}

/// #811 "Ligar à conta": pedidos em #MG_GRUPO_LIGAR$ (acc_reg_str da principal) viram conta interna (ligar_um). Roda na
/// lista da seleção.
inline void ligar_pendentes(uint32 p) {
	std::string lista;
	if (SQL_SUCCESS == Sql_Query(sql_handle, "SELECT `value` FROM `acc_reg_str` WHERE `account_id` = %u AND `key` = '#MG_GRUPO_LIGAR$' AND `index` = 0", p)
			&& SQL_SUCCESS == Sql_NextRow(sql_handle)) {
		char* d = nullptr;
		Sql_GetData(sql_handle, 0, &d, nullptr);
		lista = d != nullptr ? d : "";
	}
	Sql_FreeResult(sql_handle);
	if (lista.empty())
		return;
	Sql_Query(sql_handle, "DELETE FROM `acc_reg_str` WHERE `account_id` = %u AND `key` = '#MG_GRUPO_LIGAR$'", p);
	std::istringstream in(lista);
	for (std::string tok; std::getline(in, tok, ',');)
		if (const uint32 c = static_cast<uint32>(std::strtoul(tok.c_str(), nullptr, 10)); c != 0)
			ligar_um(p, c);
}

/// Saída de emergência: pedidos em #MG_GRUPO_DESLIGAR$ (acc_reg_str da principal) devolvem o personagem à principal, numa
/// vaga livre, e apagam a conta interna dele, como o `grupo_contas.py volta`. Só com ele fora do jogo. Roda na lista.
inline void desligar_pendentes(uint32 p, int32 max_chars) {
	std::string lista;
	if (SQL_SUCCESS == Sql_Query(sql_handle, "SELECT `value` FROM `acc_reg_str` WHERE `account_id` = %u AND `key` = '#MG_GRUPO_DESLIGAR$' AND `index` = 0", p)
			&& SQL_SUCCESS == Sql_NextRow(sql_handle)) {
		char* d = nullptr;
		Sql_GetData(sql_handle, 0, &d, nullptr);
		lista = d != nullptr ? d : "";
	}
	Sql_FreeResult(sql_handle);
	if (lista.empty())
		return;
	Sql_Query(sql_handle, "DELETE FROM `acc_reg_str` WHERE `account_id` = %u AND `key` = '#MG_GRUPO_DESLIGAR$'", p);
	std::istringstream in(lista);
	for (std::string tok; std::getline(in, tok, ',');) {
		const uint32 c = static_cast<uint32>(std::strtoul(tok.c_str(), nullptr, 10));
		if (c == 0)
			continue;
		const std::string C = std::to_string(c), P = std::to_string(p);
		const int64 a = um_numero("SELECT `account_id` FROM `midgard_grupo_conta` WHERE `char_id` = " + C + " AND `principal_id` = " + P);
		if (a <= 0 || um_numero("SELECT COUNT(*) FROM `char` WHERE `char_id` = " + C + " AND `account_id` = " + std::to_string(a) + " AND `online` = 0") != 1) {
			ShowWarning("grupo: desligar recusado para o personagem %u (sem ligação na principal %u ou ainda no jogo).\n", c, p);
			continue;
		}
		// Vaga livre na principal
		std::unordered_set<int32> usadas;
		if (SQL_SUCCESS == Sql_Query(sql_handle, "SELECT `char_num` FROM `char` WHERE `account_id` = %u", p)) {
			while (SQL_SUCCESS == Sql_NextRow(sql_handle)) {
				char* d = nullptr;
				Sql_GetData(sql_handle, 0, &d, nullptr);
				if (d != nullptr)
					usadas.insert(std::atoi(d));
			}
		}
		Sql_FreeResult(sql_handle);
		int32 vaga = -1;
		for (int32 k = 0; k < max_chars && vaga < 0; ++k)
			if (!usadas.count(k))
				vaga = k;
		if (vaga < 0) {
			ShowWarning("grupo: desligar recusado para o personagem %u: a conta principal %u não tem vaga livre.\n", c, p);
			continue;
		}
		const std::string A = std::to_string(a);
		std::vector<std::string> q = { "START TRANSACTION",
			"UPDATE `char` SET `account_id` = " + P + ", `char_num` = " + std::to_string(vaga) + " WHERE `char_id` = " + C + " AND `account_id` = " + A };
		for (const char* t : { "sc_data", "skillcooldown", "pet", "vendings", "buyingstores", "party_bookings", "guild_expulsion" })
			if (tem_tabela(t))
				q.push_back(std::string("UPDATE `") + t + "` SET `account_id` = " + P + " WHERE `char_id` = " + C);
		q.push_back("UPDATE `party` SET `leader_id` = " + P + " WHERE `leader_char` = " + C);
		q.push_back("DELETE FROM `midgard_grupo_conta` WHERE `account_id` = " + A + " AND `char_id` = " + C);
		// Pelo id da conta: depois de uma troca de líder, o nome (grp<char_id>) não é mais o deste personagem (2026-12-18).
		q.push_back("DELETE FROM `login` WHERE `account_id` = " + A + " AND `userid` LIKE 'grp%'");
		bool ok = true;
		for (const std::string& y : q)
			if (SQL_ERROR == Sql_QueryStr(sql_handle, y.c_str())) {
				Sql_ShowDebug(sql_handle);
				ok = false;
				break;
			}
		if (!ok || SQL_ERROR == Sql_QueryStr(sql_handle, "COMMIT")) {
			Sql_QueryStr(sql_handle, "ROLLBACK");
			ShowWarning("grupo: desligar o personagem %u desfeito (erro no banco).\n", c);
			continue;
		}
		mapa().erase(static_cast<uint32>(a));
		conta_mudou(c);
		ShowInfo("grupo: o personagem %u voltou para a conta principal %u (vaga %d); a conta interna %lld foi apagada.\n", c, p, vaga, static_cast<long long>(a));
	}
}

/// #816: a ordem escolhida na janela do Grupo (#MG_ORDEM$ da principal): char_id -> vaga. Os da principal mudam de
/// `char_num` (fora do jogo); os ligados ganham a vaga virtual da posição (vaga()). Quem não está na ordem fica nas que sobram.
inline std::unordered_map<uint32, int32>& desejado() {
	static std::unordered_map<uint32, int32> m;
	return m;
}
inline void ordenar(uint32 p, int32 max_chars) {
	desejado().clear();
	std::string lista;
	if (SQL_SUCCESS == Sql_Query(sql_handle, "SELECT `value` FROM `acc_reg_str` WHERE `account_id` = %u AND `key` = '#MG_ORDEM$' AND `index` = 0", p)
			&& SQL_SUCCESS == Sql_NextRow(sql_handle)) {
		char* d = nullptr;
		Sql_GetData(sql_handle, 0, &d, nullptr);
		lista = d != nullptr ? d : "";
	}
	Sql_FreeResult(sql_handle);
	if (lista.empty())
		return;
	std::istringstream in(lista);
	int32 pos = 0;
	for (std::string tok; std::getline(in, tok, ',') && pos < max_chars;) {
		const uint32 c = static_cast<uint32>(std::strtoul(tok.c_str(), nullptr, 10));
		if (c != 0 && !desejado().count(c))
			desejado()[c] = pos++;
	}
	// Os da principal: [char_id, char_num, online]
	struct Pc { uint32 cid; int32 num; bool online; };
	std::vector<Pc> pcs;
	if (SQL_SUCCESS == Sql_Query(sql_handle, "SELECT `char_id`, `char_num`, `online` FROM `char` WHERE `account_id` = %u AND `delete_date` = 0", p)) {
		while (SQL_SUCCESS == Sql_NextRow(sql_handle)) {
			char* d[3] = {};
			for (int32 i = 0; i < 3; ++i)
				Sql_GetData(sql_handle, i, &d[i], nullptr);
			pcs.push_back({ static_cast<uint32>(std::strtoul(d[0] ? d[0] : "0", nullptr, 10)), std::atoi(d[1] ? d[1] : "0"), d[2] != nullptr && d[2][0] != '0' });
		}
	}
	Sql_FreeResult(sql_handle);
	// Vagas presas: as da ordem e as de quem está no jogo (não muda de vaga com ele online).
	std::unordered_set<int32> presas;
	for (const auto& [c, v] : desejado())
		presas.insert(v);
	for (const Pc& x : pcs)
		if (x.online)
			presas.insert(x.num);
	std::unordered_map<uint32, int32> alvo;
	std::unordered_set<int32> usadas;
	for (const Pc& x : pcs) {
		if (x.online) {
			alvo[x.cid] = x.num;
			usadas.insert(x.num);
		} else if (auto it = desejado().find(x.cid); it != desejado().end() && !usadas.count(it->second)) {
			alvo[x.cid] = it->second;
			usadas.insert(it->second);
		}
	}
	for (const Pc& x : pcs) {
		if (alvo.count(x.cid))
			continue;
		int32 k = x.num < max_chars && !presas.count(x.num) && !usadas.count(x.num) ? x.num : -1;   // fica onde está, se der
		for (int32 j = 0; k < 0 && j < max_chars; ++j)
			if (!presas.count(j) && !usadas.count(j))
				k = j;
		alvo[x.cid] = k < 0 ? x.num : k;
		usadas.insert(alvo[x.cid]);
	}
	bool muda = false;
	for (const Pc& x : pcs)
		muda = muda || alvo[x.cid] != x.num;
	if (!muda)
		return;
	// Em duas passadas: nenhuma vaga fica com dois personagens no meio do caminho.
	for (const Pc& x : pcs)
		if (!x.online && alvo[x.cid] != x.num)
			Sql_Query(sql_handle, "UPDATE `char` SET `char_num` = %d WHERE `char_id` = %u AND `account_id` = %u", 1000 + alvo[x.cid], x.cid, p);
	for (const Pc& x : pcs)
		if (!x.online && alvo[x.cid] != x.num) {
			Sql_Query(sql_handle, "UPDATE `char` SET `char_num` = %d WHERE `char_id` = %u AND `account_id` = %u", alvo[x.cid], x.cid, p);
			char_get_chardb().erase(x.cid);
		}
	ShowInfo("grupo: personagens da conta %u na ordem escolhida (#816).\n", p);
}

/// WHERE da lista da seleção (char_mmo_chars_fromsql). Sem contas ligadas é o do rAthena; com elas, a principal primeiro
/// (vagas dela) e depois os ligados, que recebem vagas livres em vaga().
inline std::string where_lista(uint32 aid, int32 max_chars) {
	virtuais()[aid].clear();
	da_lista().clear();
	desligar_pendentes(aid, max_chars);   // saída de emergência: antes da lista, ele já aparece na vaga dele
	ligar_pendentes(aid);   // #811: antes da lista, para o ligado já aparecer como ligado
	ordenar(aid, max_chars);   // #816: a ordem escolhida na janela do Grupo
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
	// #816: a vaga da ordem escolhida, se estiver livre
	if (auto it = desejado().find(p.char_id); it != desejado().end() && it->second < limite && sd.found_char[it->second] == -1) {
		p.slot = static_cast<uint8>(it->second);
		virtuais()[sd.account_id][it->second] = p.char_id;
		return;
	}
	for (int32 k = 0; k < limite; ++k)
		if (sd.found_char[k] == -1) {
			p.slot = static_cast<uint8>(k);
			virtuais()[sd.account_id][k] = p.char_id;
			return;
		}
	ShowWarning("grupo: sem vaga livre na conta %u para mostrar o personagem ligado %u.\n", sd.account_id, p.char_id);
}

/// #891: entrou por uma vaga normal da principal `p`. Todo OUTRO personagem da principal que está no grupo salvo
/// (#MG_GRUPO$, o líder de antes entra nele) ganha conta ligada (ligar_um), senão fica preso na principal e não volta ao
/// grupo: o rAthena deixa um personagem por conta no mapa (2026-12-18: líder Chemical, entrou com o Linker recém-criado).
/// Quem é da principal e não está no grupo continua onde está. Só na conta principal (conta ligada não faz login).
inline void soltar_antigos(uint32 p, int32 slot) {
	if (principal(p) != p)
		return;
	const int64 escolhido = um_numero("SELECT `char_id` FROM `char` WHERE `account_id` = " + std::to_string(p) + " AND `char_num` = "
		+ std::to_string(slot) + " AND `delete_date` = 0");
	if (escolhido <= 0)
		return;
	std::string lista;
	if (SQL_SUCCESS == Sql_Query(sql_handle, "SELECT `value` FROM `acc_reg_str` WHERE `account_id` = %u AND `key` = '#MG_GRUPO$' AND `index` = 0", p)
			&& SQL_SUCCESS == Sql_NextRow(sql_handle)) {
		char* d = nullptr;
		Sql_GetData(sql_handle, 0, &d, nullptr);
		lista = d != nullptr ? d : "";
	}
	Sql_FreeResult(sql_handle);
	std::istringstream in(lista);
	for (std::string tok; std::getline(in, tok, ',');) {
		const uint32 c = static_cast<uint32>(std::strtoul(tok.c_str(), nullptr, 10));
		if (c == 0 || c == static_cast<uint32>(escolhido)
				|| um_numero("SELECT COUNT(*) FROM `char` WHERE `char_id` = " + std::to_string(c) + " AND `account_id` = " + std::to_string(p)) != 1)
			continue;
		if (ligar_um(p, c))
			ShowInfo("grupo: %u entrou pela vaga %d da principal %u; %u, que estava no grupo, foi para conta ligada.\n",
				static_cast<uint32>(escolhido), slot, p, c);
	}
}

/// Escolheu a vaga `slot` na seleção. Vaga virtual: o personagem ligado vira o líder (vem para a principal, na vaga
/// escolhida) e o personagem da principal que está no grupo salvo vai para a conta ligada dele. false = não deu (a seleção
/// recusa); vaga normal devolve true sem fazer nada.
inline bool remanejar(char_session_data& sd, int32 slot) {
	auto vm = virtuais().find(sd.account_id);
	if (vm == virtuais().end() || vm->second.find(slot) == vm->second.end()) {
		soltar_antigos(sd.account_id, slot);   // #891: vaga normal; o líder antigo não pode ficar preso na principal
		return true;
	}
	auto vs = vm->second.find(slot);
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
	conta_mudou(m);
	if (l != 0)
		conta_mudou(l);
	vm->second.clear();
	ShowInfo("grupo: %u virou líder na conta %u (vaga %d); %u foi para a conta ligada %lld.\n", m, p, slot, l, static_cast<long long>(a));
	return true;
}

/// #963: na seleção do login o jogador arrastou o personagem da vaga `from` para a vaga `to` (pacote nativo 0x8d4,
/// CH_REQ_CHANGE_CHARACTER_SLOT; o gancho no chclif_parse_moveCharSlot responde e reenvia a lista). Não troca `char_num`
/// como o rAthena: grava a ordem nova em #MG_ORDEM$ da conta principal, a mesma das janelas Personagens e Grupo (#816), e o
/// ordenar() da próxima lista põe cada um na vaga da posição. A ordem nova parte das vagas que a tela mostra agora
/// (sd.found_char, com as virtuais): o arrastado sai de onde estava e entra antes do alvo (subindo) ou depois dele
/// (descendo); numa vaga vazia, fica depois de todos que estão antes dela. Devolve false se o pedido não serve.
inline bool mover_vaga(char_session_data& sd, uint16 from, uint16 to) {
	if (from >= MAX_CHARS || to >= MAX_CHARS || sd.found_char[from] <= 0)
		return false;
	const uint32 movido = static_cast<uint32>(sd.found_char[from]);
	std::vector<uint32> lista;
	int32 antes_do_alvo = 0;   // quantos (sem o arrastado) estão em vagas antes do alvo
	for (int32 k = 0; k < MAX_CHARS; ++k) {
		if (sd.found_char[k] <= 0 || k == from)
			continue;
		lista.push_back(static_cast<uint32>(sd.found_char[k]));
		if (k < to)
			++antes_do_alvo;
	}
	int32 pos = antes_do_alvo;
	if (to > from && sd.found_char[to] > 0)
		++pos;   // descendo sobre um personagem: fica depois dele
	pos = std::min<int32>(pos, static_cast<int32>(lista.size()));
	lista.insert(lista.begin() + pos, movido);
	std::string valor;
	for (uint32 c : lista)
		valor += (valor.empty() ? "" : ",") + std::to_string(c);
	const uint32 p = principal(sd.account_id);
	if (SQL_ERROR == Sql_Query(sql_handle, "REPLACE INTO `acc_reg_str` (`account_id`, `key`, `index`, `value`) VALUES (%u, '#MG_ORDEM$', 0, '%s')",
			p, valor.c_str())) {
		Sql_ShowDebug(sql_handle);
		return false;
	}
	ShowInfo("grupo: personagem %u arrastado da vaga %d para a %d na seleção da conta %u; ordem nova: %s (#963).\n", movido, from, to, p,
		valor.c_str());
	return true;
}

}  // namespace grupo_contas

#endif  // MIDGARD_CHAR_GRUPO_CONTAS_HPP
