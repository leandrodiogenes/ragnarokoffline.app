// Midgard -- o que é comum às janelas que produzem em lote (Alquimia e Cozinha): plano com intermediários, "cabe na mochila?",
// entrega, guardar na Kafra o que a produção fez, limite por dia e histórico das receitas do GM.
// Módulo novo de produção: preencha um s_livro com as receitas dele e use plan_of/most/closure; materiais pelo stock.hpp.

#ifndef MIDGARD_CRAFT_HPP
#define MIDGARD_CRAFT_HPP

#include <functional>
#include <map>
#include <set>
#include <sstream>
#include <string>
#include <vector>

#include <common/cbasetypes.hpp>
#include <common/mmo.hpp>

#include "stock.hpp"

class map_session_data;

namespace midgard::craft {

constexpr int32 MAX_USOS = 30000;
constexpr int32 FUNDO = 4;   ///< níveis de intermediário

using t_amounts = std::map<t_itemid, int64>;

/// Como o módulo responde sobre as receitas dele.
struct s_livro {
	std::function<t_amounts(int32 recipe, int64 uses)> mats;
	std::function<int32(t_itemid)> maker;       ///< receita que faz este material sozinha, ou -1
	std::function<int64(int32 recipe)> mean;    ///< unidades do produto por uso, ×100
};
struct s_step {
	int32 recipe;
	int64 uses;
};
struct s_plan {
	t_amounts have, use, lack;
	std::vector<s_step> steps;   ///< intermediários primeiro; o último é a receita pedida
};
/// Lista em `stock` todos os materiais que a receita (e os intermediários) pode pedir.
void closure(const s_livro& book, int32 recipe, bool chain, t_stock& stock, int32 depth = 0);
s_plan plan_of(const s_livro& book, const t_stock& stock, int32 recipe, int64 uses, bool chain);
/// Maior número de usos com o estoque de agora, até `top`.
int64 most(const s_livro& book, const t_stock& stock, int32 recipe, bool chain, int64 top);

/// Peso que sai da mochila quando estes materiais forem gastos na ordem `src`.
int64 freed_weight(const t_stock& stock, const t_amounts& needs, int32 src);
/// Cabe tudo junto na mochila? `freed` = peso que sai junto com os materiais.
bool fits(map_session_data* sd, const t_amounts& items, int64 freed);
/// Entrega na mochila (LOG_TYPE_PRODUCE). O fits() já conferiu; se mesmo assim não couber, cai no chão como na skill.
void deliver(map_session_data* sd, const std::vector<item>& made, const char* module);
/// Confere tudo antes de tirar; faltando, nada sai, e `why` diz o quê. Anota no Observatório por `module` (Ferreiro e Tecelão).
bool spend(map_session_data* sd, const t_amounts& mats, int32 src, const char* module, std::string& why);

/// O que a produção em curso pôs na mochila e ainda não guardou: o `guardar` nunca leva o que o jogador já tinha.
class runs {
public:
	explicit runs(const char* event) : m_event(event) {}
	/// Senha "<produção>.<n>": produção nova zera a conta.
	t_amounts& of(uint32 char_id, const std::string& key);
	/// "<produção> <página>": leva para o depósito. No fim: @@event <módulo> guardou <produção> <página> <unidades> <erro ou nada>.
	std::string store(map_session_data* sd, std::istringstream& in);
	void clear() { m_list.clear(); }

private:
	struct s_run {
		std::string id;
		t_amounts made;
	};
	const char* m_event;
	std::map<uint32, s_run> m_list;
};

/// Limite por dia: registro da conta "<prefixo><receita>" = data × 100000 + usos. Zera à meia-noite do servidor.
int64 today();
int32 used_today(const map_session_data* sd, const char* prefix, int32 recipe);
void add_today(map_session_data* sd, const char* prefix, int32 recipe, int64 uses);

/// Saldo de um item feito pela conta (#1341), no registro "<prefixo><item>". `pend` = feitos e ainda não usados, e cai `queda` por dia (é o que
/// segura a EXP de fazer: vendido ou jogado fora não trava para sempre). `cred` = feitos que ainda podem dar EXP ao usar, sem prazo.
struct s_saldo {
	int64 pend = 0, cred = 0;
};
s_saldo saldo_of(const map_session_data* sd, const char* prefix, t_itemid id, int32 queda);
void saldo_made(map_session_data* sd, const char* prefix, t_itemid id, int64 units, int32 queda);
/// Usou `units`. Devolve quantos eram da conta: só esses dão EXP.
int64 saldo_used(map_session_data* sd, const char* prefix, t_itemid id, int64 units, int32 queda);

/// Nível de ofício da conta (Cozinha e Alquimia), de 1 a 100. A mesma conta do docs/cozinha/gerar.py.
constexpr int32 OFICIO_MAX = 100;
int64 oficio_exp(int32 lv);     ///< EXP de uma receita do nível `lv`
int64 oficio_need(int32 lv);    ///< do nível `lv` para o seguinte
int64 oficio_total(int32 lv);   ///< EXP acumulada para estar no nível
int32 oficio_level(int64 exp);
int32 oficio_stars(int64 count);   ///< estrelas da receita, de 0 a 5
/// EXP guardada em centésimos vira inteiro: o resto é a chance de mais 1.
int64 oficio_round(int64 cents);

bool number(const std::string& v, int32 low, int32 high, int32& out);
std::string pairs(const t_amounts& list);
std::string json_esc(const char* in);
/// Por que este equipamento não é uma cópia limpa, para desmanchar (Refundir e Desfiar): "tem refino", "está equipada"... nullptr = limpa.
const char* nao_limpa(const item& it);
/// Item que empilha: serve de material.
bool plain_mat(t_itemid id);
/// Manda um aviso a todos os jogadores com client.
void tell_all(const std::string& line);
/// Histórico de uma chave do midgard_config -> ok|[["data","autor","texto"]], da mais nova para a mais velha.
std::string history(const char* module, const std::string& key);

}  // namespace midgard::craft

#endif  // MIDGARD_CRAFT_HPP
