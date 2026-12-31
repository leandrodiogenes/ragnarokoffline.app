// Casas dos depósitos da Kafra (#244), prévia do Organizar (#246) e juntar repetidos (#243).
// Doc: ro-source/KAFRA-PROJECT.md.
#pragma once

#include <functional>
#include <map>
#include <set>
#include <string>
#include <utility>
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
/// O clique do Guardar (#1027) na mochila de `quem`, pela conexão de `dono` (Arrumar as mochilas do grupo, #1791): a parte Automática da
/// receita da conta. Travado e lixo ficam, como na janela. nullptr = começou; senão o motivo. `fim` é chamado uma vez, às vezes antes de
/// a função voltar: unidades guardadas, itens que não couberam e o erro (nullptr = deu certo, mesmo sem nada para guardar).
using GuardarFim = std::function<void(int32 unidades, int32 cheio, const char* error)>;
const char* casas_guardar_de(map_session_data* dono, map_session_data* quem, GuardarFim fim);
/// Lotes da prévia `token`: `edits` = linha -> 0 (desmarcada, fica) ou outra página de destino (#1026). nullptr = ok; senão o motivo.
const char* casas_lotes(map_session_data* sd, int32 token, const std::map<int32, int32>& edits, std::vector<Lote>& out);

// ---- para outras janelas (Tudo que eu tenho, épico 97), sem a Kafra aberta
/// Colunas de um item nas tabelas storage_N, inventory e cart_inventory, na ordem que o item_da_linha lê (0 a 28).
extern const char* const COLUNAS_ITEM;
/// A linha atual do SELECT COLUNAS_ITEM -> item (a mesma identidade que o lote compara).
item item_da_linha(uint32& rowid);
/// Afixos de um item: "id.valor.param/...".
std::string opcoes_txt(const item& it);
/// Uma página que existe (1 = principal).
bool pagina_valida(int32 page);
/// A página na memória do map-server (a principal; a extra, se é ela que está carregada); senão nullptr = está no banco.
const s_storage* pagina_na_memoria(map_session_data* sd, int32 page);
/// Os itens de uma página com a chave de cada um: "s<slot>" (na memória) ou "r<linha do banco>". false = o banco não respondeu.
using ItensComChave = std::vector<std::pair<std::string, item>>;
bool pagina_itens(map_session_data* sd, int32 page, ItensComChave& out);
/// Item a guardar no depósito da casa dele (o mesmo do `onde`): page 0 = mochila; it.amount = quanto vai.
struct CasaPedido {
	int32 page, idx;
	item it;
};
/// Resultado do casas_levar antes de mover: quantos vão, quantos não têm casa, quantos já estão nela, quantos não cabem.
struct CasaResumo {
	int32 vao = 0, sem = 0, em_casa = 0, cheio = 0;
};
/// Leva cada item para a casa dele, num pedido só e com Desfazer. nullptr = começou, e `aviso` recebe o resumo ou o erro; o resultado do
/// movimento vem em @@event kafralote.
const char* casas_levar(map_session_data* sd, std::vector<CasaPedido> list, std::function<void(map_session_data* sd, const CasaResumo& r, const char* error)> aviso);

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
