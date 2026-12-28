// Armário de visuais (épico 69). Protocolo e regras: armario.hpp.
#include "armario.hpp"

#include <algorithm>
#include <array>
#include <cstdlib>
#include <cstring>
#include <ctime>
#include <iterator>
#include <map>
#include <set>
#include <sstream>
#include <string>
#include <type_traits>
#include <unordered_map>
#include <utility>
#include <vector>

#include <common/showmsg.hpp>
#include <common/socket.hpp>
#include <common/sql.hpp>
#include <common/timer.hpp>
#include <common/utilities.hpp>

#include "../battle.hpp"
#include "../clif.hpp"
#include "../itemdb.hpp"
#include "../log.hpp"
#include "../map.hpp"
#include "../pc.hpp"
#include "../pc_groups.hpp"
#include "../population_engine.hpp"
#include "../storage.hpp"
#include "grupo.hpp"
#include "mercado.hpp"
#include "midgard.hpp"
#include "observatory.hpp"

namespace midgard {
namespace {

constexpr const char* MODULE = "armario";
constexpr int32 GM_LEVEL = 99;
constexpr int32 LUGARES = 4, TOPO = 0, MEIO = 1, BAIXO = 2, CAPA = 3;
constexpr int32 ESCONDIDO = -1;
constexpr int32 VIEW_MAX = 32767;          // o campo do rAthena é int16
constexpr size_t MAX_CONJ = 120, MAX_DONOS = 50, NOME64 = 160, MAX_REG = 6000, MAX_DESEJOS = 300;
constexpr int64 PRECO_MAX = 1000000000;
constexpr uint32 SO_EQUIPAMENTO = 4000000000u;   // conjunto fixo: nada por cima, nada escondido
constexpr uint8 CIDADE = 1, CACA = 2;
constexpr int32 CAMADAS = 6, CAMADAS_MAX = 12;   // camadas a mais por personagem (#1295): padrão e teto do que o GM pode pôr
constexpr const char* DO_JOGO = "2,0,1,h,b,3";    // a pilha que é igual ao desenho do jogo: gravada vazia
constexpr t_tick TIQUE = 1000, MERCADO_MS = 60000, REPETE_MS = 600000, REGRAVA_MS = 60000;

using t_look = std::array<int32, LUGARES>;
using t_visual = std::pair<int32, int32>;   // lugar, View

struct s_char {
	t_look look{};
	std::string pilha;             // camadas (#1295); vazio = a ordem do jogo, sem nada a mais
	uint32 conj = 0;               // conjunto em uso; 0 = escolhido à mão
	bool sozinho = false;
	uint32 cidade = 0, caca = 0;   // conjunto de cada lugar; 0 = não trocar
	uint8 onde = 0;                // último tipo de lugar: 1 cidade, 2 caça
	bool sujo = false, avisar = false;
};
struct s_conj { std::string nome; t_look look{}; std::string pilha; std::set<uint32> donos; };   // donos: vazio = da conta; senão, só estes personagens (#1307)
struct s_conta {
	std::map<t_visual, uint32> tem, quer;    // visual -> item de origem (nome e ícone)
	std::set<t_visual> novos;                // registrados que o jogador ainda não clicou na janela (#1470); sempre dentro de `tem`
	std::map<t_visual, int64> quando;        // data de registro, em segundos desde 1970 (ordem "Mais recentes")
	std::map<uint32, s_conj> conj;
	std::map<t_visual, bool> venda;          // desejos: estava à venda na última olhada
	std::map<t_visual, t_tick> avisado;
	bool sozinho = false, varrer = false;    // registrar sozinho (#1386); varrer = no próximo `get`, procurar o que ficou para trás
	std::map<t_visual, uint32> fila;         // visual novo -> item; o relógio grava
	uint32 quem = 0;                         // último personagem que pôs algo na fila (nome do aviso)
};

std::unordered_map<uint32, s_char> g_char;      // por char_id; só quem já escolheu algo
std::unordered_map<uint32, s_conta> g_conta;    // por conta principal
std::unordered_map<uint32, t_look> g_eq;        // aparência do equipamento de quem está no jogo (antes do armário)
std::unordered_map<int32, std::string> g_mostra;   // pilha que os clients têm, por block id; só quem já mostrou alguma
t_tick g_mercado = 0;
bool g_fila = false;       // alguma conta tem visual na fila (#1386)
t_tick g_regrava = 0;      // a gravação falhou: não tenta antes disto
bool g_timer = false;

bool run(const std::string& sql) {
	if (SQL_ERROR != Sql_QueryStr(mmysql_handle, sql.c_str()))
		return true;
	Sql_ShowDebug(mmysql_handle);
	return false;
}
bool rows(const std::string& sql, int32 cols, std::vector<std::vector<std::string>>& out) {
	out.clear();
	if (!run(sql))
		return false;
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		std::vector<std::string> r(cols);
		for (int32 i = 0; i < cols; ++i) {
			char* d = nullptr;
			size_t len = 0;
			Sql_GetData(mmysql_handle, i, &d, &len);
			r[i] = d != nullptr ? std::string(d, len) : "";
		}
		out.push_back(std::move(r));
	}
	Sql_FreeResult(mmysql_handle);
	return true;
}
int32 num(const std::string& s) { return static_cast<int32>(std::strtol(s.c_str(), nullptr, 10)); }
uint32 unum(const std::string& s) { return static_cast<uint32>(std::strtoul(s.c_str(), nullptr, 10)); }
std::string S(int64 n) { return std::to_string(n); }
std::string jstr(const char* s) {
	std::string o = "\"";
	for (; s != nullptr && *s != '\0'; ++s)
		o += (*s == '"' || *s == '\\' || static_cast<unsigned char>(*s) < 32) ? ' ' : *s;
	return o + "\"";
}
std::string look_txt(const t_look& l) { return S(l[0]) + "," + S(l[1]) + "," + S(l[2]) + "," + S(l[3]); }

bool ligado() { return ready() && config_int(MODULE, "ligado", 1) != 0; }
int32 camadas() { return static_cast<int32>(std::clamp<int64>(config_int(MODULE, "camadas", CAMADAS), 0, CAMADAS_MAX)); }

// ---------------------------------------------------------------- visual de um item
/// Lugar em que o desenho do item aparece, como no pc_set_costume_view: peça de vários lugares fica no mais alto. -1 = não aparece.
int32 lugar_de(const item_data& d) {
	if (d.look == 0 || d.look > VIEW_MAX || d.type != IT_ARMOR)
		return -1;
	if (d.equip & (EQP_HEAD_TOP | EQP_COSTUME_HEAD_TOP)) return TOPO;
	if (d.equip & (EQP_HEAD_MID | EQP_COSTUME_HEAD_MID)) return MEIO;
	if (d.equip & (EQP_HEAD_LOW | EQP_COSTUME_HEAD_LOW)) return BAIXO;
	if (d.equip & (EQP_GARMENT | EQP_COSTUME_GARMENT)) return CAPA;
	return -1;
}
bool visual_de(t_itemid id, t_visual& v) {
	const std::shared_ptr<item_data> d = item_db.find(id);
	const int32 p = d != nullptr ? lugar_de(*d) : -1;
	if (p < 0)
		return false;
	v = { p, static_cast<int32>(d->look) };
	return true;
}
bool com_extra(const item& it) {
	if (it.refine > 0 || it.option[0].id != 0)
		return true;
	for (const t_itemid c : it.card)
		if (c != 0)
			return true;
	return false;
}
/// Aparência do equipamento salvo no banco (quem está fora do jogo): peça normal primeiro, costume por cima.
t_look look_de_equips(const std::vector<std::pair<t_itemid, uint32>>& equips) {
	static const uint32 NORMAL[LUGARES] = { EQP_HEAD_TOP, EQP_HEAD_MID, EQP_HEAD_LOW, EQP_GARMENT };
	static const uint32 COSTUME[LUGARES] = { EQP_COSTUME_HEAD_TOP, EQP_COSTUME_HEAD_MID, EQP_COSTUME_HEAD_LOW, EQP_COSTUME_GARMENT };
	t_look l{};
	for (const uint32* vagas : { NORMAL, COSTUME })
		for (const auto& [id, pos] : equips) {
			bool cobre = false;
			for (int32 p = 0; p < LUGARES; ++p)
				if (pos & vagas[p]) {
					l[p] = 0;   // a peça tapa todos os lugares que ocupa e só desenha no dela
					cobre = true;
				}
			t_visual v;
			if (cobre && visual_de(id, v))
				l[v.first] = v.second;
		}
	return l;
}

// ---------------------------------------------------------------- escolha do personagem
uint8 tipo_de_lugar(const map_session_data& sd) {
	map_data* md = sd.m >= 0 ? map_getmapdata(sd.m) : nullptr;
	return md == nullptr ? 0 : md->getMapFlag(MF_TOWN) ? CIDADE : CACA;
}
const s_conj* conj_de(uint32 conta, uint32 id) {
	static const s_conj equipamento;
	if (id == SO_EQUIPAMENTO)
		return &equipamento;
	const auto c = g_conta.find(conta);
	if (id == 0 || c == g_conta.end())
		return nullptr;
	const auto k = c->second.conj.find(id);
	return k == c->second.conj.end() ? nullptr : &k->second;
}
/// O conjunto, se este personagem pode usar: da conta ou com ele marcado.
const s_conj* conj_para(uint32 conta, uint32 id, uint32 cid) {
	const s_conj* k = conj_de(conta, id);
	return k != nullptr && (k->donos.empty() || k->donos.count(cid)) ? k : nullptr;
}
std::string donos_txt(const std::set<uint32>& donos) {
	std::string o;
	for (const uint32 cid : donos)
		o += (o.empty() ? "" : ",") + S(cid);
	return o;
}
std::set<uint32> le_donos(const std::string& t) {
	std::set<uint32> o;
	std::istringstream in(t);
	for (std::string x; std::getline(in, x, ',');)
		if (const uint32 cid = unum(x); cid != 0)
			o.insert(cid);
	return o;
}
/// Quem não está em `ficam` para de acompanhar o conjunto, e continua com a aparência.
void solta_conjunto(uint32 id, const std::set<uint32>& ficam) {
	for (auto& [cid, c] : g_char)
		if (!ficam.count(cid) && (c.conj == id || c.cidade == id || c.caca == id)) {
			if (c.conj == id) c.conj = 0;
			if (c.cidade == id) c.cidade = 0;
			if (c.caca == id) c.caca = 0;
			c.sujo = true;
		}
}
/// Veste o conjunto do lugar de agora, se a troca sozinha está ligada e há um marcado. true = mudou a escolha.
bool veste_do_lugar(s_char& c, uint32 conta) {
	if (!c.sozinho || c.onde == 0)
		return false;
	const uint32 id = c.onde == CIDADE ? c.cidade : c.caca;
	const s_conj* k = conj_de(conta, id);
	if (k == nullptr || (c.conj == id && c.look == k->look && c.pilha == k->pilha))
		return false;
	c.look = k->look;
	c.pilha = k->pilha;
	c.conj = id;
	c.sujo = c.avisar = true;
	return true;
}
/// Mudou de cidade para caça ou o contrário? Atualiza e troca o conjunto.
void confere_lugar(map_session_data& sd, s_char& c) {
	const uint8 onde = tipo_de_lugar(sd);
	if (onde == 0 || onde == c.onde)
		return;
	c.onde = onde;
	c.sujo = true;
	veste_do_lugar(c, conta_de(sd));
}
bool no_jogo(const map_session_data* sd) { return sd != nullptr && sd->state.active && sd->state.pc_loaded; }
/// Refaz a aparência de quem está no mapa; fora do mapa (trocando), o LoadEndAck refaz.
void redesenha(uint32 cid) {
	map_session_data* sd = map_charid2sd(cid);
	if (no_jogo(sd) && sd->prev != nullptr)
		pc_set_costume_view(sd);
}
void redesenha_todos() {
	std::vector<uint32> ids;
	for (const auto& [cid, c] : g_char)
		ids.push_back(cid);
	for (const uint32 cid : ids)
		redesenha(cid);
}
void grava_char(uint32 cid, s_char& c) {
	c.sujo = !run("REPLACE INTO `midgard_armario_char` (`char_id`, `topo`, `meio`, `baixo`, `capa`, `pilha`, `conjunto`, `sozinho`, `cidade`, `caca`, `onde`) VALUES ("
		+ S(cid) + "," + look_txt(c.look) + ",'" + c.pilha + "'," + S(c.conj) + "," + S(c.sozinho ? 1 : 0) + "," + S(c.cidade) + "," + S(c.caca) + "," + S(c.onde) + ")");
}
map_session_data* com_conexao(map_session_data* sd) {
	if (sd == nullptr || sd->fd > 0)
		return sd;
	map_session_data* dono = grupo_conexao_de(*sd);
	return dono != nullptr && dono->fd > 0 ? dono : nullptr;
}
void evento(map_session_data* sd, const std::string& texto) {
	if (sd != nullptr && sd->fd > 0)
		clif_displaymessage(sd->fd, ("@@event armario " + texto).c_str());
}

// ---------------------------------------------------------------- camadas (#1295)
/// O pacote do jogo só leva um desenho por lugar: a pilha vai num aviso nosso, para quem está vendo o personagem. '-' = sem pilha.
std::string pilha_aviso(int32 id, const std::string& pilha) { return "@@event armario pilha " + S(id) + " " + (pilha.empty() ? "-" : pilha); }
void conta_pilha(const map_session_data* sd, const std::string& linha) {
	if (sd != nullptr && sd->fd > 0 && !population_engine_is_population_pc(sd->id))
		clif_displaymessage(sd->fd, linha.c_str());
}
int32 conta_pilha_sub(block_list* bl, va_list ap) {
	conta_pilha(BL_CAST(BL_PC, bl), *va_arg(ap, const std::string*));
	return 0;
}
void espalha_pilha(const block_list& bl, const std::string& pilha) {
	const std::string linha = pilha_aviso(bl.id, pilha);
	map_foreachinallrange(conta_pilha_sub, const_cast<block_list*>(&bl), AREA_SIZE, BL_PC, &linha);
}
void mostra_pilha(map_session_data& sd, const std::string& pilha) {
	const auto it = g_mostra.find(sd.id);
	if (it == g_mostra.end() ? pilha.empty() : it->second == pilha)
		return;
	g_mostra[sd.id] = pilha;   // quem já mostrou uma continua na lista: o client guarda por id e precisa saber que acabou
	if (sd.prev != nullptr)
		espalha_pilha(sd, pilha);
}

// ---------------------------------------------------------------- desejos no Mercado
/// Desejo que passou a ter anúncio desde a última olhada. A primeira olhada só anota: reiniciar o servidor não repete o aviso.
void olha_mercado() {
	std::map<uint32, map_session_data*> donos;
	s_mapiterator* iter = mapit_getallusers();
	for (auto* sd = reinterpret_cast<map_session_data*>(mapit_first(iter)); mapit_exists(iter); sd = reinterpret_cast<map_session_data*>(mapit_next(iter)))
		if (sd != nullptr && sd->fd > 0 && no_jogo(sd))
			donos[conta_de(*sd)] = sd;
	mapit_free(iter);
	std::map<t_visual, std::vector<t_itemid>> itens;
	for (const auto& [conta, sd] : donos)
		if (const auto a = g_conta.find(conta); a != g_conta.end())
			for (const auto& [v, id] : a->second.quer)
				itens[v];
	if (itens.empty())
		return;
	for (const auto& [id, d] : item_db)
		if (const int32 p = lugar_de(*d); p >= 0)
			if (const auto it = itens.find({ p, static_cast<int32>(d->look) }); it != itens.end())
				it->second.push_back(id);
	for (const auto& [conta, sd] : donos) {
		const auto a = g_conta.find(conta);
		if (a == g_conta.end())
			continue;
		for (const auto& [v, origem] : a->second.quer) {
			t_itemid achado = 0;
			int64 menor = 0;
			for (const t_itemid id : itens[v]) {
				std::istringstream in(mercado_api("info", { S(id) }));   // "P|menor anúncio|à venda|..."
				std::string p, m, q;
				std::getline(in, p, '|');
				std::getline(in, m, '|');
				std::getline(in, q, '|');
				const int64 preco = std::strtoll(m.c_str(), nullptr, 10);
				if (std::strtoll(q.c_str(), nullptr, 10) > 0 && preco > 0 && (achado == 0 || preco < menor)) {
					achado = id;
					menor = preco;
				}
			}
			const auto [antes, primeira] = a->second.venda.try_emplace(v, achado != 0);
			if (!primeira && achado != 0 && !antes->second)
				evento(sd, "mercado " + S(v.first) + " " + S(v.second) + " " + S(achado) + " " + S(menor));
			antes->second = achado != 0;
		}
	}
}

TIMER_FUNC(armario_timer) {
	armario_tick(tick);
	return 0;
}

// ---------------------------------------------------------------- o que a conta tem
/// Personagens da conta inteira (principal e ligadas).
bool personagens(uint32 conta, std::vector<uint32>& out) {
	std::vector<std::vector<std::string>> r;
	if (!rows("SELECT `char_id` FROM `char` WHERE `account_id` IN (" + contas_sql(conta) + ")", 1, r))
		return false;
	for (const auto& x : r)
		out.push_back(unum(x[0]));
	return true;
}
struct s_qtd { int64 n = 0, extra = 0; };
/// Itens com visual da conta: mochila e carrinho (na memória para quem está no jogo) e todas as páginas da Kafra (no banco).
bool o_que_tenho(map_session_data& sd, std::map<t_itemid, s_qtd>& out) {
	const uint32 conta = conta_de(sd);
	std::vector<uint32> ids;
	if (!personagens(conta, ids))
		return false;
	auto conta_item = [&](const item& it) {
		t_visual v;
		if (it.nameid == 0 || it.amount <= 0 || !it.identify || !visual_de(it.nameid, v))
			return;
		s_qtd& q = out[it.nameid];
		q.n += it.amount;
		q.extra += com_extra(it) ? it.amount : 0;
	};
	std::string fora;
	if (std::find(ids.begin(), ids.end(), sd.status.char_id) == ids.end())
		ids.push_back(sd.status.char_id);
	for (const uint32 cid : ids) {
		const map_session_data* s = cid == sd.status.char_id ? &sd : map_charid2sd(cid);
		if (s == nullptr) {
			fora += (fora.empty() ? "" : ",") + S(cid);
			continue;
		}
		for (const item& it : s->inventory.u.items_inventory)
			conta_item(it);
		for (const item& it : s->cart.u.items_cart)
			conta_item(it);
	}
	const std::string campos = "SELECT `nameid`, SUM(`amount`) AS n, SUM(IF(`refine` > 0 OR `card0` OR `card1` OR `card2` OR `card3` OR `option_id0`, `amount`, 0)) AS e FROM ";
	std::string sql;
	auto junta = [&](const std::string& tabela, const std::string& onde) {
		sql += (sql.empty() ? "" : " UNION ALL ") + campos + "`" + tabela + "` WHERE " + onde + " AND `identify` = 1 GROUP BY `nameid`";
	};
	if (!fora.empty()) {
		junta("inventory", "`char_id` IN (" + fora + ")");
		junta("cart_inventory", "`char_id` IN (" + fora + ")");
	}
	for (int32 sid = 0; sid <= UINT8_MAX; ++sid) {
		if (sid > 0 && !storage_exists(static_cast<uint8>(sid)))
			continue;
		if (const std::shared_ptr<s_storage_table> t = rathena::util::umap_find(storage_db, static_cast<uint16>(sid)); t != nullptr)
			junta(t->table, "`account_id` = " + S(conta));
	}
	if (sql.empty())
		return true;
	std::vector<std::vector<std::string>> r;
	if (!rows(sql, 3, r))
		return false;
	for (const auto& x : r) {
		const t_itemid id = unum(x[0]);
		t_visual v;
		if (!visual_de(id, v))
			continue;
		out[id].n += std::strtoll(x[1].c_str(), nullptr, 10);
		out[id].extra += std::strtoll(x[2].c_str(), nullptr, 10);
	}
	return true;
}

/// Visuais do que a conta tem -> item com mais cópias.
std::map<t_visual, uint32> origens(const std::map<t_itemid, s_qtd>& tenho) {
	std::map<t_visual, std::pair<uint32, int64>> m;
	for (const auto& [id, q] : tenho) {
		t_visual v;
		if (visual_de(id, v) && q.n > m[v].second)
			m[v] = { static_cast<uint32>(id), q.n };
	}
	std::map<t_visual, uint32> out;
	for (const auto& [v, o] : m)
		out[v] = o.first;
	return out;
}
/// Grava visuais novos na coleção (um INSERT só) e tira dos desejos. Falhou: nada muda na memória.
bool guarda(s_conta& a, uint32 conta, const std::map<t_visual, uint32>& novos) {
	const int64 agora = static_cast<int64>(std::time(nullptr));
	std::string valores;
	for (const auto& [v, id] : novos)
		valores += (valores.empty() ? "(" : ",(") + S(conta) + "," + S(v.first) + "," + S(v.second) + "," + S(id) + ",1,UTC_TIMESTAMP())";
	if (!valores.empty() && !run("INSERT IGNORE INTO `midgard_armario_visual` (`account_id`, `lugar`, `view`, `item_id`, `novo`, `at`) VALUES " + valores))
		return false;
	for (const auto& [v, id] : novos) {
		a.tem[v] = id;
		a.novos.insert(v);
		a.quando[v] = agora;
		if (a.quer.erase(v)) {
			a.venda.erase(v);
			run("DELETE FROM `midgard_armario_desejo` WHERE `account_id` = " + S(conta) + " AND `lugar` = " + S(v.first) + " AND `view` = " + S(v.second));
		}
	}
	return true;
}

// ---------------------------------------------------------------- registrar sozinho (#1386)
/// Com preço, fica parado: não gasta zeny sem perguntar.
bool pode_sozinho() { return ligado() && config_int(MODULE, "preco", 0) <= 0; }
/// Item da mochila com visual que a conta ainda não tem: vai para a fila. Só memória. true = vai ser (ou já está sendo) registrado.
bool enfileira(const map_session_data& sd, s_conta& a, const t_visual& v, int32 idx) {
	const item& it = sd.inventory.u.items_inventory[idx];
	if (!a.sozinho || !it.identify || a.tem.count(v) || !pode_sozinho())
		return false;
	a.fila.try_emplace(v, static_cast<uint32>(it.nameid));
	a.quem = sd.status.char_id;
	g_fila = true;
	return true;
}
void grava_fila(t_tick tick, bool avisa) {
	if (!g_fila || (avisa && DIFF_TICK(tick, g_regrava) < 0))
		return;
	g_fila = false;
	for (auto& [conta, a] : g_conta) {
		for (auto it = a.fila.begin(); it != a.fila.end();)
			it = a.tem.count(it->first) ? a.fila.erase(it) : std::next(it);   // registrado à mão nesse meio tempo
		if (a.fila.empty())
			continue;
		if (!guarda(a, conta, a.fila)) {
			g_fila = true;
			g_regrava = tick + REGRAVA_MS;
			continue;
		}
		std::string itens;
		size_t n = 0;
		for (const auto& [v, id] : a.fila)
			if (++n <= 30)
				itens += (itens.empty() ? "" : ",") + S(id);
		if (map_session_data* sd = avisa ? map_charid2sd(a.quem) : nullptr; sd != nullptr)
			evento(com_conexao(sd), "auto " + S(static_cast<int64>(n)) + " " + itens + " " + sd->status.name);
		a.fila.clear();
	}
}
/// Varre mochilas, carrinhos e Kafra e registra o que falta. -1 = falhou.
int64 varre(map_session_data& sd, s_conta& a, uint32 conta) {
	std::map<t_itemid, s_qtd> tenho;
	if (!o_que_tenho(sd, tenho))
		return -1;
	std::map<t_visual, uint32> novos = origens(tenho);
	for (auto it = novos.begin(); it != novos.end();)
		it = a.tem.count(it->first) ? novos.erase(it) : std::next(it);
	return guarda(a, conta, novos) ? static_cast<int64>(novos.size()) : -1;
}

// ---------------------------------------------------------------- respostas
std::string estado(map_session_data& sd) {
	const s_conta& a = g_conta[conta_de(sd)];
	auto lista = [](const std::map<t_visual, uint32>& m) {
		std::string o;
		for (const auto& [v, id] : m)
			o += (o.empty() ? "[" : ",[") + S(v.first) + "," + S(v.second) + "," + S(id) + "]";
		return o;
	};
	std::string c;
	for (const auto& [id, k] : a.conj)
		c += (c.empty() ? "[" : ",[") + S(id) + ",\"" + k.nome + "\"," + look_txt(k.look) + ",\"" + k.pilha + "\",\"" + donos_txt(k.donos) + "\"]";
	std::string novos;
	for (const auto& [p, v] : a.novos)
		novos += (novos.empty() ? "[" : ",[") + S(p) + "," + S(v) + "]";
	std::string quando;   // na mesma ordem do "v"
	for (const auto& [v, id] : a.tem) {
		const auto t = a.quando.find(v);
		quando += (quando.empty() ? "" : ",") + S(t != a.quando.end() ? t->second : 0);
	}
	return "ok|{\"on\":" + S(config_int(MODULE, "ligado", 1) != 0) + ",\"preco\":" + S(config_int(MODULE, "preco", 0)) + ",\"camadas\":" + S(camadas()) + ",\"sozinho\":" + S(a.sozinho) + ",\"gm\":" + S(pc_get_group_level(&sd) >= GM_LEVEL)
		+ ",\"me\":" + S(sd.status.char_id) + ",\"v\":[" + lista(a.tem) + "],\"c\":[" + c + "],\"d\":[" + lista(a.quer) + "],\"novos\":[" + novos + "],\"quando\":[" + quando + "]}";
}
/// O que muda o corpo no client: montaria e roupa de festa (option), tipo do Mado (0 robô, 2 suit) e montaria comprada.
constexpr uint32 OPTION_CORPO = OPTION_RIDING | OPTION_DRAGON | OPTION_WUGRIDER | OPTION_MADOGEAR | OPTION_FLYING | OPTION_COSTUME;
std::string grupo_json(map_session_data& sd) {
	const std::string contas = contas_sql(conta_de(sd));
	std::vector<std::vector<std::string>> r, e, f;
	if (!rows("SELECT `char_id`, `name`, `class`, `base_level`, `sex`, `hair`, `hair_color`, `clothes_color`, `body`, `option` FROM `char` WHERE `account_id` IN (" + contas
			+ ") AND `delete_date` = 0 ORDER BY " + ordem_sql(sd) + "`base_level` DESC, `char_id`", 10, r)
		|| !rows("SELECT i.`char_id`, i.`nameid`, i.`equip` FROM `inventory` i JOIN `char` c ON c.`char_id` = i.`char_id` WHERE i.`equip` <> 0 AND c.`account_id` IN (" + contas + ")", 3, e)
		|| !rows("SELECT s.`char_id`, s.`type`, s.`val1` FROM `sc_data` s JOIN `char` c ON c.`char_id` = s.`char_id` WHERE s.`type` IN (" + S(static_cast<int32>(SC_MADOGEAR)) + "," + S(static_cast<int32>(SC_ALL_RIDING)) + ") AND c.`account_id` IN (" + contas + ")", 3, f))
		return "err|Não consegui ler os personagens; veja o log do servidor.";
	std::unordered_map<uint32, std::vector<std::pair<t_itemid, uint32>>> equips;
	for (const auto& x : e)
		equips[unum(x[0])].emplace_back(unum(x[1]), unum(x[2]));
	std::unordered_map<uint32, std::pair<int32, bool>> forma;   // quem está fora: tipo do Mado, montaria comprada
	for (const auto& x : f) {
		if (num(x[1]) == SC_MADOGEAR)
			forma[unum(x[0])].first = static_cast<int32>(num(x[2]));
		else
			forma[unum(x[0])].second = true;
	}
	std::string g;
	for (const auto& x : r) {
		const uint32 cid = unum(x[0]);
		const map_session_data* s = map_charid2sd(cid);
		if (!no_jogo(s))
			s = nullptr;
		const auto eq = g_eq.find(cid);
		const t_look veste = s != nullptr && eq != g_eq.end() ? eq->second : look_de_equips(equips[cid]);
		const auto ch = g_char.find(cid);
		const s_char c = ch != g_char.end() ? ch->second : s_char{};
		g += (g.empty() ? "[" : ",[") + S(cid) + "," + jstr(s ? s->status.name : x[1].c_str()) + "," + (s ? S(s->status.class_) : S(num(x[2]))) + "," + (s ? S(s->status.base_level) : S(num(x[3])))
			+ "," + S(s == nullptr ? 0 : s == &sd ? 2 : 1) + "," + S(s ? s->status.sex : (x[4] == "M" ? 1 : 0)) + "," + S(s ? s->status.hair : num(x[5])) + "," + S(s ? s->status.hair_color : num(x[6]))
			+ "," + S(s ? s->status.clothes_color : num(x[7])) + "," + S(s ? s->status.body : num(x[8])) + ",[" + look_txt(veste) + "],[" + look_txt(c.look) + "]," + S(c.conj)
			+ "," + S(c.sozinho ? 1 : 0) + "," + S(c.cidade) + "," + S(c.caca) + "," + S(s ? tipo_de_lugar(*s) : 0) + ",\"" + c.pilha + "\"";
		const status_change_entry* mado = s ? s->sc.getSCE(SC_MADOGEAR) : nullptr;
		g += "," + S((s ? static_cast<uint32>(s->sc.option) : unum(x[9])) & OPTION_CORPO) + "," + S(s ? (mado ? mado->val1 : 0) : forma[cid].first)
			+ "," + S((s ? s->sc.getSCE(SC_ALL_RIDING) != nullptr : forma[cid].second) ? 1 : 0) + "]";
	}
	return "ok|{\"g\":[" + g + "]}";
}

/// Lista "cid,cid" só com personagens da conta. Vazio = pedido inválido.
std::vector<uint32> meus(map_session_data& sd, const std::string& lista) {
	std::vector<uint32> out, conta;
	if (lista.empty() || lista.size() > 600 || lista.find_first_not_of("0123456789,") != std::string::npos || !personagens(conta_de(sd), conta))
		return out;
	conta.push_back(sd.status.char_id);
	std::istringstream in(lista);
	for (std::string t; std::getline(in, t, ',');) {
		const uint32 cid = unum(t);
		if (std::find(conta.begin(), conta.end(), cid) == conta.end())
			return {};
		if (std::find(out.begin(), out.end(), cid) == out.end())
			out.push_back(cid);
	}
	return out;
}
/// Quatro visuais do pedido: 0, -1 ou um registrado pela conta.
bool le_look(std::istringstream& in, const s_conta& a, t_look& l) {
	for (int32 p = 0; p < LUGARES; ++p)
		if (!(in >> l[p]) || l[p] < ESCONDIDO || (l[p] > 0 && !a.tem.count({ p, l[p] })))
			return false;
	return true;
}
/// Pilha do pedido (formato em armario.hpp). Falta ou '-' = sem pilha; a ordem do jogo sem camada a mais também vira vazio. false = inválida.
bool le_pilha(std::istringstream& in, const s_conta& a, std::string& out) {
	std::string t;
	out.clear();
	if (!(in >> t) || t == "-")
		return true;
	if (t.size() > 250 || t.back() == ',' || t.find_first_not_of("0123456789.,hb-") != std::string::npos)
		return false;
	std::set<std::string> marcas;
	std::set<t_visual> extras;
	std::istringstream lista(t);
	for (std::string x; std::getline(lista, x, ',');) {
		const size_t p = x.find('.');
		if (p == std::string::npos) {   // o visual de um lugar, o cabelo ou o corpo: cada um uma vez
			if (x.size() != 1 || std::string("0123hb").find(x[0]) == std::string::npos || !marcas.insert(x).second || (x == "b" && !marcas.count("h")))
				return false;
			continue;
		}
		const size_t i = x[0] == '-' ? 1 : 0;   // '-' na frente = camada escondida
		const t_visual v{ num(x.substr(i, p - i)), num(x.substr(p + 1)) };
		if (S(v.first) + "." + S(v.second) != x.substr(i) || !a.tem.count(v) || !extras.insert(v).second)
			return false;
	}
	if (marcas.size() != 6 || extras.size() > static_cast<size_t>(camadas()))
		return false;
	if (t != DO_JOGO)
		out = t;
	return true;
}
bool nome_ok(const std::string& s) {
	return !s.empty() && s.size() <= NOME64 && s.find_first_not_of("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-") == std::string::npos;
}

std::string registra(map_session_data& sd, s_conta& a, uint32 conta, const std::string& lista) {
	std::set<t_visual> pedido;
	std::istringstream in(lista);
	for (std::string t; std::getline(in, t, ',');) {
		const size_t p = t.find('.');
		if (p == std::string::npos || pedido.size() >= MAX_REG)
			return "err|Pedido inválido.";
		pedido.insert({ num(t.substr(0, p)), num(t.substr(p + 1)) });
	}
	std::map<t_itemid, s_qtd> tenho;
	if (!o_que_tenho(sd, tenho))
		return "err|Não consegui ler os seus itens; veja o log do servidor.";
	const std::map<t_visual, uint32> origem = origens(tenho);
	std::map<t_visual, uint32> novos;
	for (const t_visual& v : pedido) {
		if (a.tem.count(v))
			continue;
		const auto o = origem.find(v);
		if (o == origem.end())
			return "err|Você não tem mais um item com esse visual. Atualize a janela e tente de novo.";
		novos[v] = o->second;
	}
	if (novos.empty())
		return "ok|{\"n\":0,\"z\":0}";
	const int64 custo = std::clamp<int64>(config_int(MODULE, "preco", 0), 0, PRECO_MAX) * static_cast<int64>(novos.size());
	if (custo > sd.status.zeny)
		return "err|Faltam " + S(custo - sd.status.zeny) + " z para registrar.";
	if (!guarda(a, conta, novos))
		return "err|Não consegui gravar; veja o log do servidor.";
	if (custo > 0)
		pc_payzeny(&sd, static_cast<int32>(custo), LOG_TYPE_OTHER);
	return "ok|{\"n\":" + S(static_cast<int64>(novos.size())) + ",\"z\":" + S(custo) + "}";
}

/// O jogador clicou nestes visuais ("lugar.view,..." ou "*" = todos): deixam de ser novos (#1470). false = pedido torto ou banco falhou.
bool marca_visto(s_conta& a, uint32 conta, const std::string& lista, bool& sql_ruim) {
	std::set<t_visual> vistos;
	if (lista == "*")
		vistos = a.novos;
	else {
		std::istringstream in(lista);
		size_t n = 0;
		for (std::string t; std::getline(in, t, ',');) {
			const size_t p = t.find('.');
			if (p == std::string::npos || ++n > MAX_REG)
				return false;
			if (const t_visual v{ num(t.substr(0, p)), num(t.substr(p + 1)) }; a.novos.count(v))
				vistos.insert(v);
		}
	}
	if (vistos.empty())
		return true;
	std::string pares;
	for (const auto& [p, v] : vistos)
		pares += (pares.empty() ? "(" : ",(") + S(p) + "," + S(v) + ")";
	if (!run("UPDATE `midgard_armario_visual` SET `novo` = 0 WHERE `account_id` = " + S(conta) + " AND (`lugar`, `view`) IN (" + pares + ")")) {
		sql_ruim = true;
		return false;
	}
	for (const t_visual& v : vistos)
		a.novos.erase(v);
	return true;
}

std::string responde(map_session_data& sd, const std::string& verb, std::istringstream& in) {
	static const char* const RUIM = "err|Pedido inválido.";
	static const char* const SQL_RUIM = "err|Não consegui gravar; veja o log do servidor.";
	static const char* const FEITO = "ok|{\"n\":1}";
	static const char* const DE_OUTRO = "err|Esse conjunto não é deste personagem. Marque ele no ✎ do conjunto.";
	const uint32 conta = conta_de(sd);
	s_conta& a = g_conta[conta];
	if (verb == "get") {
		if (a.varrer && a.sozinho && pode_sozinho() && varre(sd, a, conta) >= 0)
			a.varrer = false;
		return estado(sd);
	}
	if (verb == "pilhas") {
		std::vector<uint32> ids;
		if (!personagens(conta, ids))
			return "err|Não consegui ler os personagens; veja o log do servidor.";
		std::string o;
		for (const uint32 cid : ids)
			if (const std::string p = armario_pilha_de(cid); !p.empty())
				o += (o.empty() ? "[" : ",[") + S(cid) + ",\"" + p + "\"]";
		return "ok|{\"p\":[" + o + "]}";
	}
	if (verb == "ligar" || verb == "preco" || verb == "camadas") {
		int64 v = -1;
		in >> v;
		if (pc_get_group_level(&sd) < GM_LEVEL)
			return "err|Só GM.";
		if (v < 0 || v > (verb == "ligar" ? 1 : verb == "camadas" ? CAMADAS_MAX : PRECO_MAX))
			return RUIM;
		const bool parado = !pode_sozinho();
		if (!set_config_int(MODULE, verb == "ligar" ? "ligado" : verb.c_str(), v, sd.status.name))
			return SQL_RUIM;
		if (verb != "preco")
			redesenha_todos();
		if (parado && pode_sozinho())   // o que chegou enquanto o registro sozinho estava parado (#1386)
			for (auto& [id, c] : g_conta)
				c.varrer = c.sozinho;
		return FEITO;
	}
	if (!ligado())
		return "err|O Armário está desligado neste servidor.";
	if (verb == "tenho") {
		std::map<t_itemid, s_qtd> tenho;
		if (!o_que_tenho(sd, tenho))
			return "err|Não consegui ler os seus itens; veja o log do servidor.";
		std::string o;
		for (const auto& [id, q] : tenho)
			o += (o.empty() ? "[" : ",[") + S(id) + "," + S(q.n) + "," + S(q.extra) + "]";
		return "ok|{\"i\":[" + o + "]}";
	}
	if (verb == "reg") {
		std::string lista;
		in >> lista;
		return lista.empty() ? std::string(RUIM) : registra(sd, a, conta, lista);
	}
	if (verb == "visto") {
		std::string lista;
		in >> lista;
		bool sql_ruim = false;
		return !lista.empty() && marca_visto(a, conta, lista, sql_ruim) ? FEITO : sql_ruim ? SQL_RUIM : RUIM;
	}
	if (verb == "sozinho") {
		int32 on = -1;
		if (!(in >> on) || (on != 0 && on != 1))
			return RUIM;
		if (on != 0 && !pode_sozinho())
			return "err|O registro custa zeny neste servidor: use o botão Registrar.";
		if (!run("REPLACE INTO `midgard_armario_conta` (`account_id`, `sozinho`) VALUES (" + S(conta) + "," + S(on) + ")"))
			return SQL_RUIM;
		a.sozinho = on != 0;
		a.varrer = false;
		const int64 n = on != 0 ? varre(sd, a, conta) : 0;
		if (n < 0) {
			a.varrer = true;   // a opção ficou ligada; tenta de novo no próximo `get`
			return "err|Ligado, mas não consegui ler os seus itens agora; veja o log do servidor.";
		}
		return "ok|{\"n\":" + S(n) + "}";
	}
	if (verb == "grupo")
		return grupo_json(sd);
	if (verb == "vestir" || verb == "auto") {
		std::string quem;
		in >> quem;
		const std::vector<uint32> ids = meus(sd, quem);
		if (ids.empty())
			return "err|Esse personagem não é da sua conta.";
		t_look look{};
		std::string pilha;
		uint32 conj = 0, cidade = 0, caca = 0;
		int32 on = 0;
		if (verb == "auto") {
			if (!(in >> on >> cidade >> caca) || (on != 0 && on != 1) || (cidade != 0 && conj_de(conta, cidade) == nullptr) || (caca != 0 && conj_de(conta, caca) == nullptr))
				return RUIM;
			for (const uint32 cid : ids)
				if ((cidade != 0 && conj_para(conta, cidade, cid) == nullptr) || (caca != 0 && conj_para(conta, caca, cid) == nullptr))
					return DE_OUTRO;
		} else {
			const std::streampos volta = in.tellg();
			std::string modo;
			in >> modo;
			if (modo == "conj") {
				in >> conj;
				const s_conj* k = conj_de(conta, conj);
				if (k == nullptr)
					return "err|Esse conjunto não existe mais.";
				for (const uint32 cid : ids)
					if (conj_para(conta, conj, cid) == nullptr)
						return DE_OUTRO;
				look = k->look;
				pilha = k->pilha;
			} else {
				in.clear();
				in.seekg(volta);
				if (!le_look(in, a, look) || !le_pilha(in, a, pilha))
					return "err|Só dá para usar visual que está no Armário, até o limite de camadas.";
			}
		}
		bool gravou = true;
		for (const uint32 cid : ids) {
			s_char& c = g_char[cid];
			const map_session_data* s = map_charid2sd(cid);
			if (no_jogo(s) && c.onde == 0)
				c.onde = tipo_de_lugar(*s);   // primeira escolha: o lugar de agora não conta como mudança
			if (verb == "auto") {
				c.sozinho = on == 1;
				c.cidade = cidade;
				c.caca = caca;
				if (no_jogo(s))
					c.onde = tipo_de_lugar(*s);
				veste_do_lugar(c, conta);
				c.avisar = false;   // quem pediu relê sozinho
			} else {
				c.look = look;
				c.pilha = pilha;
				c.conj = conj;
			}
			grava_char(cid, c);
			gravou = gravou && !c.sujo;
		}
		for (const uint32 cid : ids)
			redesenha(cid);
		return gravou ? FEITO : SQL_RUIM;
	}
	if (verb == "salvar") {
		uint32 id = 0;
		std::string nome, pilha;
		t_look look{};
		if (!(in >> id >> nome) || !nome_ok(nome) || !le_look(in, a, look) || !le_pilha(in, a, pilha))
			return "err|Só dá para salvar visual que está no Armário, até o limite de camadas.";
		std::set<uint32> donos;
		if (std::string t; in >> t) {
			if (t != "0") {
				const std::vector<uint32> ids = meus(sd, t);
				if (ids.empty() || ids.size() > MAX_DONOS)
					return "err|Esse personagem não é da sua conta.";
				donos.insert(ids.begin(), ids.end());
			}
		} else if (a.conj.count(id)) {
			donos = a.conj[id].donos;   // sem os donos no pedido, fica como estava
		}
		if (id == 0) {
			if (a.conj.size() >= MAX_CONJ)
				return "err|Limite de " + S(MAX_CONJ) + " conjuntos.";
			if (!run("INSERT INTO `midgard_armario_conjunto` (`account_id`, `nome`, `topo`, `meio`, `baixo`, `capa`, `pilha`, `donos`, `at`) VALUES (" + S(conta) + ",'" + nome + "'," + look_txt(look) + ",'" + pilha + "','" + donos_txt(donos) + "',UTC_TIMESTAMP())"))
				return SQL_RUIM;
			id = static_cast<uint32>(Sql_LastInsertId(mmysql_handle));
			a.conj[id] = { nome, look, pilha, donos };
			return "ok|{\"id\":" + S(id) + "}";
		}
		if (!a.conj.count(id))
			return "err|Esse conjunto não existe mais.";
		if (!run("UPDATE `midgard_armario_conjunto` SET `nome` = '" + nome + "', `topo` = " + S(look[0]) + ", `meio` = " + S(look[1]) + ", `baixo` = " + S(look[2]) + ", `capa` = " + S(look[3])
				+ ", `pilha` = '" + pilha + "', `donos` = '" + donos_txt(donos) + "', `at` = UTC_TIMESTAMP() WHERE `id` = " + S(id) + " AND `account_id` = " + S(conta)))
			return SQL_RUIM;
		a.conj[id] = { nome, look, pilha, donos };
		if (!donos.empty())
			solta_conjunto(id, donos);
		std::vector<uint32> usam;
		for (auto& [cid, c] : g_char)
			if (c.conj == id && (c.look != look || c.pilha != pilha)) {
				c.look = look;
				c.pilha = pilha;
				c.sujo = true;
				usam.push_back(cid);
			}
		for (const uint32 cid : usam)
			redesenha(cid);
		return "ok|{\"id\":" + S(id) + "}";
	}
	if (verb == "excluir") {
		uint32 id = 0;
		in >> id;
		if (!a.conj.count(id))
			return "err|Esse conjunto não existe mais.";
		if (!run("DELETE FROM `midgard_armario_conjunto` WHERE `id` = " + S(id) + " AND `account_id` = " + S(conta)))
			return SQL_RUIM;
		a.conj.erase(id);
		solta_conjunto(id, {});
		return FEITO;
	}
	if (verb == "desejo") {
		int32 lugar = -1, view = 0, quer = 0;
		uint32 id = 0;
		t_visual v;
		if (!(in >> lugar >> view >> id >> quer) || !visual_de(id, v) || v != t_visual{ lugar, view })
			return RUIM;
		if (quer == 0) {
			if (!run("DELETE FROM `midgard_armario_desejo` WHERE `account_id` = " + S(conta) + " AND `lugar` = " + S(lugar) + " AND `view` = " + S(view)))
				return SQL_RUIM;
			a.quer.erase(v);
			a.venda.erase(v);
			return FEITO;
		}
		if (a.tem.count(v))
			return "err|Esse visual já está no Armário.";
		if (a.quer.size() >= MAX_DESEJOS && !a.quer.count(v))
			return "err|Limite de " + S(MAX_DESEJOS) + " desejos.";
		if (!run("REPLACE INTO `midgard_armario_desejo` (`account_id`, `lugar`, `view`, `item_id`, `at`) VALUES (" + S(conta) + "," + S(lugar) + "," + S(view) + "," + S(id) + ",UTC_TIMESTAMP())"))
			return SQL_RUIM;
		a.quer[v] = id;
		return FEITO;
	}
	return RUIM;
}

// ---------------------------------------------------------------- sprite trocado (#1329)
using t_trocas = std::map<t_visual, t_visual>;   // desenho que ninguém mais usa -> o novo, sempre no mesmo lugar
bool troca_look(t_look& l, const t_trocas& t) {
	bool mudou = false;
	for (int32 p = 0; p < LUGARES; ++p)
		if (const auto it = t.find({ p, l[p] }); it != t.end()) {
			l[p] = it->second.second;
			mudou = true;
		}
	return mudou;
}
/// Camada a mais não repete: se o desenho novo já estava na pilha, fica a da frente.
bool troca_pilha(std::string& pilha, const t_trocas& t) {
	std::string out;
	std::set<t_visual> extras;
	std::istringstream in(pilha);
	for (std::string x; std::getline(in, x, ',');) {
		if (const size_t p = x.find('.'); p != std::string::npos) {
			const size_t i = x[0] == '-' ? 1 : 0;
			t_visual v{ num(x.substr(i, p - i)), num(x.substr(p + 1)) };
			if (const auto it = t.find(v); it != t.end())
				v = it->second;
			if (!extras.insert(v).second)
				continue;
			x = (i ? "-" : "") + S(v.first) + "." + S(v.second);
		}
		out += (out.empty() ? "" : ",") + x;
	}
	if (out == DO_JOGO)
		out.clear();
	if (out == pilha)
		return false;
	pilha = out;
	return true;
}
std::string onde_sql(uint32 conta, const t_visual& v) { return " WHERE `account_id` = " + S(conta) + " AND `lugar` = " + S(v.first) + " AND `view` = " + S(v.second); }
bool grava_visual(const char* tabela, uint32 conta, const t_visual& v, uint32 item) {
	return run("REPLACE INTO `" + std::string(tabela) + "` (`account_id`, `lugar`, `view`, `item_id`, `at`) VALUES (" + S(conta) + "," + S(v.first) + "," + S(v.second) + "," + S(item) + ",UTC_TIMESTAMP())");
}
/// Uma conta. A coleção muda por último: se o banco falhar no meio, a próxima conferência acha a mesma troca e termina.
void segue_itens(uint32 conta, s_conta& a, const std::map<t_visual, uint32>& desenha, std::vector<uint32>& mudou) {
	// visual cujo item de origem agora tem outro desenho no mesmo lugar
	auto novo_de = [](const t_visual& v, uint32 item, t_visual& w) { return visual_de(item, w) && w.first == v.first && w.second != v.second; };
	t_trocas t;
	std::vector<std::pair<t_visual, uint32>> origem, novos;
	t_visual w;
	for (const auto& [v, item] : a.tem)
		if (novo_de(v, item, w)) {
			if (const auto outro = desenha.find(v); outro != desenha.end())
				origem.emplace_back(v, outro->second);   // outro item ainda tem o antigo: fica, em nome dele
			else
				t[v] = w;
			novos.emplace_back(w, item);
		}
	if (!t.empty()) {
		for (auto& [id, k] : a.conj) {
			s_conj n = k;
			const bool l = troca_look(n.look, t), p = troca_pilha(n.pilha, t);
			if (!l && !p)
				continue;
			if (!run("UPDATE `midgard_armario_conjunto` SET `topo` = " + S(n.look[0]) + ", `meio` = " + S(n.look[1]) + ", `baixo` = " + S(n.look[2]) + ", `capa` = " + S(n.look[3])
					+ ", `pilha` = '" + n.pilha + "' WHERE `id` = " + S(id) + " AND `account_id` = " + S(conta)))
				return;
			k = std::move(n);
		}
		std::vector<uint32> ids;
		if (!personagens(conta, ids))
			return;
		for (const uint32 cid : ids) {
			const auto c = g_char.find(cid);
			if (c == g_char.end())
				continue;
			const bool l = troca_look(c->second.look, t), p = troca_pilha(c->second.pilha, t);
			if (!l && !p)
				continue;
			grava_char(cid, c->second);
			c->second.avisar = true;
			mudou.push_back(cid);
			if (c->second.sujo)
				return;
		}
	}
	for (const auto& [v, item] : novos)
		if (!a.tem.count(v)) {
			if (!grava_visual("midgard_armario_visual", conta, v, item))
				return;
			a.tem[v] = item;
			a.quando[v] = static_cast<int64>(std::time(nullptr));
		}
	for (const auto& [v, item] : origem)
		if (run("UPDATE `midgard_armario_visual` SET `item_id` = " + S(item) + onde_sql(conta, v)))
			a.tem[v] = item;
	for (const auto& [v, n] : t) {
		if (a.novos.count(v) && run("UPDATE `midgard_armario_visual` SET `novo` = 1" + onde_sql(conta, n)))   // ainda não visto: continua novo com o desenho novo
			a.novos.insert(n);
		if (const auto q = a.quando.find(v); q != a.quando.end() && run("UPDATE `midgard_armario_visual` SET `at` = '1970-01-01' + INTERVAL " + S(q->second) + " SECOND" + onde_sql(conta, n)))
			a.quando[n] = q->second;   // é o mesmo visual com outro desenho: a data não muda
		if (run("DELETE FROM `midgard_armario_visual`" + onde_sql(conta, v))) {
			a.quando.erase(v);
			a.tem.erase(v);
			a.novos.erase(v);
		}
	}
	// desejos: seguem o item; o que já está na coleção deixa de ser desejo
	const std::map<t_visual, uint32> quer = a.quer;
	for (const auto& [v, item] : quer) {
		const bool segue = novo_de(v, item, w);
		if (segue && !a.tem.count(w) && !a.quer.count(w)) {
			if (!grava_visual("midgard_armario_desejo", conta, w, item))
				continue;
			a.quer[w] = item;
		}
		if ((segue || a.tem.count(v)) && run("DELETE FROM `midgard_armario_desejo`" + onde_sql(conta, v))) {
			a.quer.erase(v);
			a.venda.erase(v);
			a.avisado.erase(v);
		}
	}
	ShowStatus("Midgard: armário da conta %u acompanhou a troca de sprite de %u visual(is).\n", conta, static_cast<uint32>(novos.size()));
}

}  // namespace

void armario_desenhos() {
	if (!ready())
		return;
	// quase sempre não há nada a seguir: a lista do que cada item desenha só é montada se houver
	auto algum = [](const std::map<t_visual, uint32>& m) {
		for (const auto& [v, item] : m)
			if (t_visual w; visual_de(item, w) && w.first == v.first && w.second != v.second)
				return true;
		return false;
	};
	std::map<t_visual, uint32> desenha;   // visual -> o item de menor ID que tem esse desenho
	std::vector<uint32> mudou;
	for (auto& [conta, a] : g_conta) {
		if (!algum(a.tem) && !algum(a.quer))
			continue;
		if (desenha.empty())
			for (const auto& [id, d] : item_db)
				if (const int32 p = lugar_de(*d); p >= 0) {
					const auto [it, novo] = desenha.try_emplace({ p, static_cast<int32>(d->look) }, static_cast<uint32>(id));
					if (!novo && id < it->second)
						it->second = static_cast<uint32>(id);
				}
		segue_itens(conta, a, desenha, mudou);
	}
	for (const uint32 cid : mudou)
		redesenha(cid);
}

void armario_init() {
	g_char.clear();
	g_conta.clear();
	std::vector<std::vector<std::string>> r;
	if (rows("SELECT `account_id`, `lugar`, `view`, `item_id`, `novo`, TIMESTAMPDIFF(SECOND, '1970-01-01', `at`) FROM `midgard_armario_visual`", 6, r))
		for (const auto& x : r) {
			s_conta& a = g_conta[unum(x[0])];
			a.tem[{ num(x[1]), num(x[2]) }] = unum(x[3]);
			a.quando[{ num(x[1]), num(x[2]) }] = std::strtoll(x[5].c_str(), nullptr, 10);
			if (num(x[4]) != 0)
				a.novos.insert({ num(x[1]), num(x[2]) });
		}
	if (rows("SELECT `account_id`, `lugar`, `view`, `item_id` FROM `midgard_armario_desejo`", 4, r))
		for (const auto& x : r)
			g_conta[unum(x[0])].quer[{ num(x[1]), num(x[2]) }] = unum(x[3]);
	if (rows("SELECT `account_id` FROM `midgard_armario_conta` WHERE `sozinho` = 1", 1, r))
		for (const auto& x : r)
			g_conta[unum(x[0])].sozinho = true;
	if (rows("SELECT `account_id`, `id`, `nome`, `topo`, `meio`, `baixo`, `capa`, `pilha`, `donos` FROM `midgard_armario_conjunto`", 9, r))
		for (const auto& x : r)
			g_conta[unum(x[0])].conj[unum(x[1])] = { x[2], { num(x[3]), num(x[4]), num(x[5]), num(x[6]) }, x[7], le_donos(x[8]) };
	if (rows("SELECT `char_id`, `topo`, `meio`, `baixo`, `capa`, `conjunto`, `sozinho`, `cidade`, `caca`, `onde`, `pilha` FROM `midgard_armario_char`", 11, r))
		for (const auto& x : r) {
			s_char& c = g_char[unum(x[0])];
			c.look = { num(x[1]), num(x[2]), num(x[3]), num(x[4]) };
			c.conj = unum(x[5]);
			c.sozinho = num(x[6]) != 0;
			c.cidade = unum(x[7]);
			c.caca = unum(x[8]);
			c.onde = static_cast<uint8>(num(x[9]));
			c.pilha = x[10];
		}
	armario_desenhos();   // sprite trocado antes desta versão, ou com o banco falhando no meio
	g_mercado = gettick();
	g_fila = false;
	if (!g_timer) {
		add_timer_func_list(armario_timer, "armario_timer");
		add_timer_interval(gettick() + TIQUE, armario_timer, 0, 0, TIQUE);
		g_timer = true;
	}
}
void armario_final() {
	if (ready())
		grava_fila(gettick(), false);
	if (ready())
		for (auto& [cid, c] : g_char)
			if (c.sujo)
				grava_char(cid, c);
	g_char.clear();
	g_conta.clear();
	g_eq.clear();
	g_mostra.clear();
}

void armario_tick(t_tick tick) {
	if (!ready())
		return;
	const bool on = ligado();
	std::vector<uint32> mudou;
	for (auto& [cid, c] : g_char) {
		map_session_data* sd = map_charid2sd(cid);
		if (on && no_jogo(sd) && sd->prev != nullptr) {
			const uint8 onde = tipo_de_lugar(*sd);
			if (onde != 0 && onde != c.onde)
				mudou.push_back(cid);   // o gancho troca: pc_set_costume_view -> armario_view
		}
	}
	for (const uint32 cid : mudou)
		redesenha(cid);
	for (auto& [cid, c] : g_char) {
		if (c.sujo)
			grava_char(cid, c);
		if (c.avisar) {
			c.avisar = false;
			evento(com_conexao(map_charid2sd(cid)), "mudou " + S(cid));
		}
	}
	grava_fila(tick, true);
	if (on && DIFF_TICK(tick, g_mercado) >= MERCADO_MS) {
		g_mercado = tick;
		olha_mercado();
	}
}

void armario_view(map_session_data& sd) {
	if (IS_POPULATION_ENGINE_ACCOUNT_ID(sd.status.account_id))
		return;   // milhares de personagens da população passam aqui
	mmo_charstatus& st = sd.status;
	g_eq[st.char_id] = { static_cast<int32>(st.head_top), static_cast<int32>(st.head_mid), static_cast<int32>(st.head_bottom), static_cast<int32>(st.robe) };
	const auto it = g_char.find(st.char_id);
	if (it == g_char.end() || !ligado())
		return mostra_pilha(sd, "");
	if (sd.state.pc_loaded)
		confere_lugar(sd, it->second);
	if (sd.m >= 0 && map_getmapflag(sd.m, MF_NOCOSTUME))
		return mostra_pilha(sd, "");
	const t_look& l = it->second.look;
	auto poe = [](auto& campo, int32 v) {
		if (v != 0)
			campo = static_cast<std::remove_reference_t<decltype(campo)>>(v > 0 ? v : 0);
	};
	poe(st.head_top, l[TOPO]);
	poe(st.head_mid, l[MEIO]);
	poe(st.head_bottom, l[BAIXO]);
	poe(st.robe, l[CAPA]);
	mostra_pilha(sd, camadas() > 0 ? it->second.pilha : "");
}

std::string armario_pilha(int32 id) {
	const auto it = g_mostra.find(id);
	return it == g_mostra.end() ? "" : it->second;
}
std::string armario_pilha_de(uint32 cid) {
	const map_session_data* s = map_charid2sd(cid);
	if (no_jogo(s))
		return armario_pilha(s->id);   // o que está aparecendo agora (mapa sem costume = nada)
	const auto it = g_char.find(cid);
	return it != g_char.end() && ligado() && camadas() > 0 ? it->second.pilha : "";
}
void armario_spawn(const block_list& bl) {
	if (bl.type != BL_PC || g_mostra.empty())
		return;
	if (const auto it = g_mostra.find(bl.id); it != g_mostra.end())
		espalha_pilha(bl, it->second);
}
void armario_unit(const map_session_data& sd, const block_list& bl) {
	if (bl.type != BL_PC || g_mostra.empty())
		return;
	if (const auto it = g_mostra.find(bl.id); it != g_mostra.end())
		conta_pilha(&sd, pilha_aviso(bl.id, it->second));
}

void armario_item(map_session_data* sd, int32 idx, uint32 log_type) {
	if (sd == nullptr || idx < 0 || idx >= MAX_INVENTORY || log_type == LOG_TYPE_STORAGE || log_type == LOG_TYPE_GSTORAGE || !ready())
		return;
	const item_data* d = sd->inventory_data[idx];
	const int32 p = d != nullptr ? lugar_de(*d) : -1;
	if (p < 0 || IS_POPULATION_ENGINE_ACCOUNT_ID(sd->status.account_id))
		return;
	const auto a = g_conta.find(conta_de(*sd));
	const t_visual v{ p, static_cast<int32>(d->look) };
	if (a == g_conta.end() || enfileira(*sd, a->second, v, idx) || !a->second.quer.count(v))
		return;
	const auto [quando, primeira] = a->second.avisado.try_emplace(v, gettick());
	if (!primeira) {
		if (DIFF_TICK(gettick(), quando->second) < REPETE_MS)
			return;
		quando->second = gettick();
	}
	evento(com_conexao(sd), "desejo " + S(p) + " " + S(v.second) + " " + S(d->nameid) + " " + sd->status.name);
}

bool armario_tem(const map_session_data& sd, uint32 nameid) {
	t_visual v;
	if (!visual_de(nameid, v))
		return false;
	const auto a = g_conta.find(conta_de(sd));
	return a != g_conta.end() && a->second.tem.count(v) != 0;
}

bool armario_registra(map_session_data& sd, uint32 nameid) {
	t_visual v;
	if (!ready() || !ligado() || !visual_de(nameid, v))
		return false;
	const uint32 conta = conta_de(sd);
	s_conta& a = g_conta[conta];   // conta que ainda não registrou nada: nasce aqui, como no armario_ui
	if (a.tem.count(v) || !guarda(a, conta, { { v, nameid } }))
		return false;
	evento(com_conexao(&sd), "auto 1 " + S(nameid) + " " + sd.status.name);
	return true;
}

void armario_identificou(const map_session_data& sd, int32 idx) {
	if (idx < 0 || idx >= MAX_INVENTORY || !ready() || IS_POPULATION_ENGINE_ACCOUNT_ID(sd.status.account_id))
		return;
	const item_data* d = sd.inventory_data[idx];
	const int32 p = d != nullptr ? lugar_de(*d) : -1;
	if (p < 0)
		return;
	if (const auto a = g_conta.find(conta_de(sd)); a != g_conta.end())
		enfileira(sd, a->second, { p, static_cast<int32>(d->look) }, idx);
}

int32 armario_ui(int32 fd, map_session_data* sd, const char* message) {
	if (sd == nullptr || message == nullptr)
		return -1;
	std::istringstream in(message);
	std::string req, verb;
	in >> req >> verb;
	if (req.empty() || req.size() > 15 || req.find_first_not_of("0123456789") != std::string::npos)
		return -1;
	ui_reply(fd, req.c_str(), !ready() || !sd->vars_ok || IS_POPULATION_ENGINE_ACCOUNT_ID(sd->status.account_id) ? std::string("err|Armário indisponível.") : responde(*sd, verb, in));
	return 0;
}

}  // namespace midgard
