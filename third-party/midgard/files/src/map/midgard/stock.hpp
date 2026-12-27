// Midgard -- materiais da mochila e das páginas da Kafra (#765), comum à Forja e à Alquimia (#896).
// Contam e tiram de todas as páginas: a que está na memória (principal ou a extra carregada) pelo map-server; as outras direto nas
// tabelas storage_N. Com lote, Mercado ou Auto Store mexendo na Kafra (kafra_busy), só a memória conta.

#ifndef MIDGARD_STOCK_HPP
#define MIDGARD_STOCK_HPP

#include <map>
#include <sstream>
#include <string>
#include <utility>
#include <vector>

#include <common/cbasetypes.hpp>
#include <common/mmo.hpp>

#include "../log.hpp"

class map_session_data;

namespace midgard {

/// De onde sai o material: 0 só a mochila (pedido sem o campo), 1 a mochila e depois a Kafra, 2 a Kafra e depois a mochila.
constexpr int32 SRC_BAG = 0, SRC_BAG_FIRST = 1, SRC_KAFRA_FIRST = 2;
/// Lê o campo <origem> do fim do pedido; sem ele, só a mochila.
int32 read_source(std::istringstream& in);

/// Quanto há de cada material: na mochila e por página da Kafra (1 = depósito principal).
struct s_stock {
	int64 bag = 0;
	std::map<int32, int64> pages;
	int64 kafra() const {
		int64 n = 0;
		for (const auto& [page, amount] : pages)
			n += amount;
		return n;
	}
};
using t_stock = std::map<t_itemid, s_stock>;
using t_taken = std::vector<std::pair<int32, int64>>;  ///< [página (0 = mochila), quantidade]

/// Serve de material: não vestido, sem prazo. Refino, cartas e opções não são olhados: quem usa equipamento confere antes.
bool is_material(const item& it);
int64 count_material(const map_session_data* sd, t_itemid id);
void take_material(map_session_data* sd, t_itemid id, int64 rest, e_log_pick_type type);
/// A Kafra está sendo mexida por outro módulo (lote, Mercado, Auto Store)?
bool kafra_busy(const map_session_data* sd);
/// Preenche o estoque dos materiais já listados em `stock` (as chaves).
void read_stock(map_session_data* sd, t_stock& stock, bool kafra);
int64 have_material(map_session_data* sd, t_itemid id, int32 src);
/// Só a Kafra: {material:[[página,qtd]]}.
std::string stock_json(const t_stock& stock);
/// Tira `n` do material na ordem pedida. Confere antes: faltando, nada é tirado e devolve false.
bool take_stock(map_session_data* sd, t_itemid id, int64 n, int32 src, e_log_pick_type type, t_taken& from);
/// Tira até `n` de um item empilhável da Kafra (todas as páginas) de `dono` e põe na mochila de `quem`, da mesma conta principal: é como um
/// membro sem client, que não mexe na Kafra, recebe a comida dele (#1340). Devolve quantos entraram; 0 = não há; -1 = não pode agora
/// (peso, espaço, Kafra ocupada por outro personagem).
int64 kafra_para(map_session_data* dono, map_session_data* quem, t_itemid id, int64 n);
std::string taken_json(const t_taken& from);

}  // namespace midgard

#endif  // MIDGARD_STOCK_HPP
