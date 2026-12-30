// Dados do client no banco. Ver client_data.hpp.

#include "client_data.hpp"

#include <cstdlib>
#include <cstring>
#include <sstream>
#include <string>
#include <utility>
#include <vector>

#include <common/showmsg.hpp>
#include <common/sql.hpp>

#include "../map.hpp"
#include "../pc.hpp"
#include "../population_engine.hpp"
#include "grupo.hpp"
#include "midgard.hpp"
#include "observatory.hpp"

namespace midgard {

namespace {

constexpr size_t MAX_KEY = 160, MAX_VALUE = 200;
constexpr int32 MAX_ROWS = 2000;

enum e_owner : uint8 { OWN_CHAR, OWN_ACCOUNT, OWN_SERVER };

struct s_space {
	const char* name;
	e_owner owner;
};
// atlas: aba e origem dos recentes (#354); tips: Esc → Tooltips (#371); carta: Esc → Celebração de cartas (#416);
// usos: o que o jogador mudou no uso de cada item, na janela Tudo que eu tenho (#1614);
// viagem: os pontos da Viagem, com célula, tecla e ordem, e a casa (épico 102);
// cash: favoritos e últimas compras da Cash Shop (#681); ceu: janela Céu e nuvens, do servidor inteiro (épico 63, #957)
constexpr s_space SPACES[] = { { "marks", OWN_CHAR }, { "area", OWN_CHAR }, { "pages", OWN_ACCOUNT }, { "atlas", OWN_ACCOUNT },
	{ "tips", OWN_ACCOUNT }, { "nomes", OWN_ACCOUNT }, { "carta", OWN_ACCOUNT }, { "cash", OWN_ACCOUNT }, { "usos", OWN_ACCOUNT }, { "viagem", OWN_ACCOUNT }, { "ceu", OWN_SERVER } };
constexpr int32 GM_LEVEL = 99;

/// Só o que cabe sem escape no SQL e no JSON (sem aspas, barra invertida nem espaço).
bool valid(const std::string& s, size_t max) {
	if (s.empty() || s.size() > max)
		return false;
	for (const char c : s)
		if (!((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || std::strchr("._-:/%~!*(),#@", c) != nullptr) || c == '\0')
			return false;
	return true;
}

bool run(const std::string& sql) {
	if (SQL_ERROR != Sql_QueryStr(mmysql_handle, sql.c_str()))
		return true;
	Sql_ShowDebug(mmysql_handle);
	return false;
}

std::string handle(const std::string& where, const std::string& owner, const std::string& verb, std::istringstream& in) {
	constexpr const char* FAIL = "err|Não consegui ler ou gravar; veja o log do servidor.";
	if (verb == "get") {
		if (!run("SELECT `k`, `v` FROM `midgard_client_data` WHERE " + where + " ORDER BY `k`"))
			return FAIL;
		std::string out;
		while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
			char *k = nullptr, *v = nullptr;
			Sql_GetData(mmysql_handle, 0, &k, nullptr);
			Sql_GetData(mmysql_handle, 1, &v, nullptr);
			if (k != nullptr && v != nullptr && valid(k, MAX_KEY) && valid(v, MAX_VALUE))
				out += (out.empty() ? "\"" : ",\"") + std::string(k) + "\":\"" + v + "\"";
		}
		Sql_FreeResult(mmysql_handle);
		return "ok|{" + out + "}";
	}
	std::string list, k, v;
	int32 count = 0;
	if (verb == "set") {
		while (in >> k) {
			if (!(in >> v) || !valid(k, MAX_KEY) || !valid(v, MAX_VALUE))
				return "err|Dado inválido.";
			list += (list.empty() ? "(" : ",(") + owner + ",'" + k + "','" + v + "',UTC_TIMESTAMP())";
			++count;
		}
		if (count == 0)
			return "err|Nada para gravar.";
		if (!run("SELECT COUNT(*) FROM `midgard_client_data` WHERE " + where))
			return FAIL;
		int32 rows = 0;
		if (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
			char* d = nullptr;
			Sql_GetData(mmysql_handle, 0, &d, nullptr);
			rows = d != nullptr ? std::atoi(d) : 0;
		}
		Sql_FreeResult(mmysql_handle);
		if (rows + count > MAX_ROWS)
			return "err|Limite de dados atingido.";
		return run("INSERT INTO `midgard_client_data` (`scope`, `owner`, `space`, `k`, `v`, `updated_at`) VALUES " + list
			+ " ON DUPLICATE KEY UPDATE `v` = VALUES(`v`), `updated_at` = VALUES(`updated_at`)") ? "ok|1" : FAIL;
	}
	if (verb == "del") {
		while (in >> k) {
			if (!valid(k, MAX_KEY))
				return "err|Dado inválido.";
			list += (list.empty() ? "'" : ",'") + k + "'";
		}
		if (list.empty())
			return "err|Nada para apagar.";
		return run("DELETE FROM `midgard_client_data` WHERE " + where + " AND `k` IN (" + list + ")") ? "ok|1" : FAIL;
	}
	return "err|Pedido desconhecido.";
}

}  // namespace

int32 client_data_ui(const int32 fd, map_session_data* sd, const char* message) {
	if (sd == nullptr || message == nullptr)
		return -1;
	std::istringstream in(message);
	std::string req, verb, name;
	in >> req >> verb >> name;
	if (in.fail() || req.size() > 15 || req.find_first_not_of("0123456789") != std::string::npos)
		return -1;
	std::string out = "err|Espaço desconhecido.";
	if (!ready() || population_engine_is_population_pc(sd->id))
		out = "err|Dados indisponíveis agora.";
	else
		for (const s_space& space : SPACES)
			if (name == space.name) {
				// scope 0 = servidor (dono 0): todo jogador lê, só GM grava ou apaga
				const bool server = space.owner == OWN_SERVER, gm = pc_get_group_level(sd) >= GM_LEVEL;
				const std::string scope = server ? "0" : space.owner == OWN_ACCOUNT ? "1" : "2";
				const std::string id = server ? "0" : std::to_string(space.owner == OWN_ACCOUNT ? conta_de(*sd) : sd->status.char_id);
				if (server && verb != "get" && !gm) {
					out = "err|Só GM muda esta configuração.";
					break;
				}
				out = handle("`scope` = " + scope + " AND `owner` = " + id + " AND `space` = '" + name + "'",
					scope + "," + id + ",'" + name + "'", verb, in);
				// quem pediu é GM? A janela libera os controles só para ele.
				if (server && verb == "get" && out.rfind("ok|{", 0) == 0)
					out = "ok|{\"_gm\":\"" + std::string(gm ? "1" : "0") + "\"" + (out.size() > 5 ? "," : "") + out.substr(4);
			}
	ui_reply(fd, req.c_str(), out);
	return 0;
}

}  // namespace midgard
