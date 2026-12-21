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
/// Auto Store pela receita (#1030): chamado no fim de cada ciclo do Auto Store; guarda a parte Automática da receita
/// (no máximo a cada 30 s e só quando a mochila mudou desde a última vez que não havia o que guardar).
void casas_auto_receita(map_session_data* sd);
/// Lotes da prévia `token`: `edits` = linha -> 0 (desmarcada, fica) ou outra página de destino (#1026). nullptr = ok; senão o motivo.
const char* casas_lotes(map_session_data* sd, int32 token, const std::map<int32, int32>& edits, std::vector<Lote>& out);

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
	int32 por = 0;   // por que vai para lá (Por em casas.cpp: 1 fixado, 2 nome, 3 categoria, 4 já tem lá)
	int32 faixa = 0; // Guardar (#1024): 0 = vai agora, 1 = revisar
};
struct Plano {
	std::vector<PlanoLinha> rows;
	int32 homeless = 0;  // sem casa: ficam
	int32 full = 0;      // a casa está cheia
};
using Depositos = std::map<int32, const s_storage*>;  // página -> depósito

// ---- Receita do Guardar (#1024): o que fazer com cada aba da Mochila e o que fica nela
enum e_aba : int32 { ABA_CONSUMIVEL, ABA_EQUIP, ABA_VISUAL, ABA_CARTA, ABA_OUTROS, ABA_MAX };
enum e_modo : int32 { MODO_AUTO, MODO_REVISAR, MODO_NUNCA };
/// A aba da receita: Consumíveis (cura, uso, cash, munição), Equipamentos (inclui shadow gear), Costumes, Cartas, Outros.
e_aba receita_aba(t_itemid nameid);
constexpr uint32 OPC_REPOR = 1, OPC_AO_ABRIR = 2, OPC_AUTO_STORE = 4;
/// Padrão: Consumíveis, Equipamentos e Costumes em Revisar; Cartas em Nunca; Outros em Automático. Usa o Repor do Auto Store.
constexpr uint32 RECEITA_MODOS = 1u | (1u << 2) | (1u << 4) | (2u << 6), RECEITA_OPCOES = OPC_REPOR;
struct Receita {
	uint32 modos = RECEITA_MODOS;    // 2 bits por aba (e_modo)
	uint32 opcoes = RECEITA_OPCOES;  // OPC_*
	std::map<t_itemid, int32> fica;  // item -> quanto fica na mochila (0 = nunca guarda)
	std::map<t_itemid, uint32> quando;  // item -> quando entrou na lista (unix; 0 = antes de existir a coluna)
	e_modo modo(e_aba a) const { return static_cast<e_modo>((modos >> (2 * a)) & 3u); }
};
enum e_fica : int32 { FICA_NUNCA = 1, FICA_QTD, FICA_SEM_CASA, FICA_CHEIA, FICA_NAO_PODE };
struct Fica {
	int32 idx;   // slot do servidor
	item it;     // amount = quanto fica
	int32 motivo;
};
/// Guardar a mochila pela receita: linhas com faixa 0 (vai agora) e 1 (revisar); o resto em `stay`.
/// `keep` = quanto fica de cada item (Fica na mochila e Repor do Auto Store). Sem casa: o depósito que já tem mais do item.
Plano plano_guardar(const Casas& c, const Depositos& stores, const std::map<int32, item>& bag, const Receita& r,
	const std::map<t_itemid, int32>& keep, std::vector<Fica>& stay);
/// `from` = páginas de origem; 0 = `bag` (slot -> item).
Plano plano_organizar(const Casas& c, const Depositos& stores, const std::vector<int32>& from, const std::map<int32, item>& bag);
Plano plano_juntar(const Casas& c, const Depositos& stores);

}  // namespace inventario
