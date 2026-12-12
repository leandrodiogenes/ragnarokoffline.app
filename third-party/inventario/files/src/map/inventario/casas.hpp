// Casas dos depósitos da Kafra (#244), prévia do Organizar (#246) e juntar repetidos (#243).
// Doc: ro-source/KAFRA-PROJECT.md.
#pragma once

#include <map>
#include <set>
#include <string>
#include <vector>

#include <common/cbasetypes.hpp>
#include <common/mmo.hpp>

#include "lote.hpp"

class map_session_data;

namespace inventario {

/// Comando @kafraui (protocolo em casas.cpp).
int32 casas_ui(const int32 fd, map_session_data* sd, const char* message);
/// Última resposta do @kafraui com fd 0 (selftest).
extern std::string casas_ultima;
/// Lotes da prévia `token`, menos as linhas desmarcadas. nullptr = ok; senão o motivo.
const char* casas_lotes(map_session_data* sd, int32 token, const std::set<int32>& skip, std::vector<Lote>& out);

// ---- núcleo, sem rede nem banco (usado pelo selftest)
enum e_casa : int32 {
	CASA_T1, CASA_T2, CASA_T3, CASA_T4, CASA_T5, CASA_T6,
	CASA_SOMBRA, CASA_VISUAL, CASA_CONSUMIVEL, CASA_MUNICAO, CASA_CARTA, CASA_PET, CASA_ETC, CASA_ETC_SEM_PRECO,
	CASA_MAX
};
e_casa casa_categoria(t_itemid nameid);

struct Casa {
	uint32 cats = 0;   // bits de e_casa
	std::string name;  // equipamento com este texto no nome (minúsculas)
};
struct Casas {
	std::map<int32, Casa> pages;       // página (1 = principal)
	std::map<t_itemid, int32> pins;    // item -> página
};
struct PlanoLinha {
	int32 src, dst;  // página; src 0 = mochila
	e_casa cat;
	int32 idx;       // slot do servidor
	item it;         // amount = quanto vai
};
struct Plano {
	std::vector<PlanoLinha> rows;
	int32 homeless = 0;  // sem casa: ficam
	int32 full = 0;      // a casa está cheia
};
using Depositos = std::map<int32, const s_storage*>;  // página -> depósito
/// `from` = páginas de origem; 0 = `bag` (slot -> item).
Plano plano_organizar(const Casas& c, const Depositos& stores, const std::vector<int32>& from, const std::map<int32, item>& bag);
Plano plano_juntar(const Casas& c, const Depositos& stores);

}  // namespace inventario
