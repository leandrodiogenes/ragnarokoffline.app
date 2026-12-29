// Tudo que eu tenho (épico 97). Protocolo e regras: tudo.hpp.
#include "tudo.hpp"

#include <algorithm>
#include <cstdlib>
#include <map>
#include <memory>
#include <set>
#include <sstream>
#include <string>
#include <unordered_map>
#include <utility>

#include <common/showmsg.hpp>
#include <common/sql.hpp>
#include <common/timer.hpp>
#include <common/utilities.hpp>

#include "../inventario/casas.hpp"
#include "../inventario/lote.hpp"
#include "../itemdb.hpp"
#include "../map.hpp"
#include "../mob.hpp"
#include "../pc.hpp"
#include "../pet.hpp"
#include "../population_engine.hpp"
#include "../skill.hpp"
#include "../storage.hpp"
#include "alquimia.hpp"
#include "cozinha.hpp"
#include "craft.hpp"
#include "ferreiro.hpp"
#include "grupo.hpp"
#include "midgard.hpp"
#include "observatory.hpp"
#include "tecelao.hpp"
#include "tudo_dados.hpp"

namespace midgard {
namespace {

constexpr int32 MAX_PAGINA = 20;
constexpr size_t MAX_RESPOSTA = 300 * 1024;   // a ponte recusa acima de 512 KB (ponte.cpp); um lugar cheio cabe com folga
constexpr size_t MAX_ITENS = 6000, MAX_USOS = 60, MAX_TEXTOS = 6;
constexpr int32 ESPERA_MS = 120, ESPERAS = 45;   // o lote terminou e o banco ainda grava: espera até ~5 s
constexpr t_tick USOS_MS = 30000;
enum e_marca : int32 { M_NAO_IDENT = 1, M_PRESO = 2, M_VESTIDO = 4, M_FAVORITO = 8 };

std::string S(int64 n) { return std::to_string(n); }
bool run(const std::string& sql) {
	if (SQL_ERROR != Sql_QueryStr(mmysql_handle, sql.c_str()))
		return true;
	Sql_ShowDebug(mmysql_handle);
	return false;
}
std::string coluna(size_t i) {
	char* d = nullptr;
	size_t len = 0;
	Sql_GetData(mmysql_handle, i, &d, &len);
	return d != nullptr ? std::string(d, len) : "";
}
uint32 unum(const std::string& s) { return static_cast<uint32>(std::strtoul(s.c_str(), nullptr, 10)); }
std::string hex(const std::string& s) {
	static const char* D = "0123456789abcdef";
	std::string out;
	for (const unsigned char c : s) {
		out += D[c >> 4];
		out += D[c & 15];
	}
	return out;
}
void soma(uint64& h, uint64 v) { h = (h ^ v) * 1099511628211ULL; }

// ------------------------------------------------------------------ lugares

struct s_linha { std::string chave; item it; int32 marcas; };
struct s_versao { int32 n = 0; std::string v = "0"; };

int32 marcas_de(const item& it, bool vestido, bool favorito) {
	return (it.identify ? 0 : M_NAO_IDENT) | (it.bound ? M_PRESO : 0) | (vestido ? M_VESTIDO : 0) | (favorito ? M_FAVORITO : 0);
}
/// Versão do que está na memória: não depende da ordem dos slots.
void conta_versao(s_versao& out, uint64& total, const item& it, bool vestido, bool favorito) {
	uint64 h = 1469598103934665603ULL;
	soma(h, it.nameid);
	soma(h, static_cast<uint64>(it.amount));
	soma(h, static_cast<uint64>(it.refine) | static_cast<uint64>(static_cast<uint8>(it.attribute)) << 8 | static_cast<uint64>(it.enchantgrade) << 16
		| static_cast<uint64>(marcas_de(it, vestido, favorito)) << 24);
	for (int32 k = 0; k < MAX_SLOTS; ++k)
		soma(h, it.card[k]);
	for (int32 k = 0; k < MAX_ITEM_RDM_OPT; ++k)
		soma(h, static_cast<uint64>(static_cast<uint16>(it.option[k].id)) << 32 | static_cast<uint64>(static_cast<uint16>(it.option[k].value)) << 8 | static_cast<uint8>(it.option[k].param));
	soma(h, it.expire_time);
	total += h;
	++out.n;
}
std::string versao_txt(char kind, uint64 total) { return kind + S(static_cast<int64>(total & 0x7fffffffffffffULL)); }
template <size_t N>
s_versao versao_memoria(const item (&list)[N], bool mochila) {
	s_versao out;
	uint64 total = 0;
	for (const item& it : list)
		if (it.nameid != 0 && it.amount > 0)
			conta_versao(out, total, it, mochila && it.equip != 0, mochila && it.favorite != 0);
	out.v = versao_txt('m', total);
	return out;
}
/// Personagem da conta que está no jogo (o próprio, ou um membro do grupo), ou nullptr.
map_session_data* no_jogo(map_session_data& sd, uint32 cid) {
	map_session_data* s = cid == sd.status.char_id ? &sd : map_charid2sd(cid);
	return s != nullptr && s->state.active && s->vars_ok ? s : nullptr;
}
const char* CRC = "COUNT(*), SUM(CRC32(CONCAT_WS(',',`nameid`,`amount`,`identify`,`refine`,`attribute`,`card0`,`card1`,`card2`,`card3`,`option_id0`,`option_val0`,`option_parm0`,"
	"`option_id1`,`option_val1`,`option_parm1`,`option_id2`,`option_val2`,`option_parm2`,`option_id3`,`option_val3`,`option_parm3`,`option_id4`,`option_val4`,`option_parm4`,"
	"`expire_time`,`bound`,`enchantgrade`,`equip`)))";

struct s_pessoa { uint32 cid; std::string nome, sexo; int32 classe, nivel; map_session_data* s; };
/// Personagens da conta inteira (principal e ligadas), na ordem da seleção.
bool pessoas(map_session_data& sd, std::vector<s_pessoa>& out) {
	if (!run("SELECT `char_id`, `name`, `class`, `base_level`, `sex` FROM `char` WHERE `account_id` IN (" + contas_sql(conta_de(sd)) + ") ORDER BY " + ordem_sql(sd) + "`account_id`, `char_num`"))
		return false;
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		s_pessoa p{ unum(coluna(0)), coluna(1), coluna(4), std::atoi(coluna(2).c_str()), std::atoi(coluna(3).c_str()), nullptr };
		out.push_back(std::move(p));
	}
	Sql_FreeResult(mmysql_handle);
	if (std::none_of(out.begin(), out.end(), [&](const s_pessoa& p) { return p.cid == sd.status.char_id; }))
		out.push_back({ sd.status.char_id, "", "", 0, 0, nullptr });
	for (s_pessoa& p : out)
		if ((p.s = no_jogo(sd, p.cid)) != nullptr) {   // o banco pode estar atrasado
			p.nome = p.s->status.name;
			p.classe = p.s->status.class_;
			p.nivel = p.s->status.base_level;
			p.sexo = p.s->status.sex == SEX_MALE ? "M" : "F";
		}
	for (s_pessoa& p : out)
		if (p.sexo != "M" && p.sexo != "F")
			p.sexo = sd.status.sex == SEX_MALE ? "M" : "F";
	return true;
}
/// Versão de cada lugar da conta, com o que está no banco lido numa consulta só. `so` vazio = todos.
bool versoes(map_session_data& sd, const std::vector<s_pessoa>& gente, const std::set<std::string>& so, std::map<std::string, s_versao>& out) {
	auto quero = [&](const std::string& k) { return so.empty() || so.count(k) > 0; };
	std::string sql, fora_m, fora_c;
	for (int32 page = 1; page <= MAX_PAGINA; ++page) {
		const std::string k = "k" + S(page);
		if (!inventario::pagina_valida(page) || !quero(k))
			continue;
		out[k] = {};
		if (const s_storage* st = inventario::pagina_na_memoria(&sd, page))
			out[k] = versao_memoria(st->u.items_storage, false);
		else if (const std::shared_ptr<s_storage_table> t = rathena::util::umap_find(storage_db, static_cast<uint16>(page - 1)))
			sql += std::string(sql.empty() ? "" : " UNION ALL ") + "SELECT '" + k + "', " + CRC + " FROM `" + t->table + "` WHERE `account_id` = " + S(conta_de(sd));
	}
	for (const s_pessoa& p : gente) {
		const std::string m = "m" + S(p.cid), c = "c" + S(p.cid);
		if (quero(m)) {
			out[m] = p.s ? versao_memoria(p.s->inventory.u.items_inventory, true) : s_versao();
			if (!p.s)
				fora_m += (fora_m.empty() ? "" : ",") + S(p.cid);
		}
		if (quero(c)) {
			out[c] = p.s ? versao_memoria(p.s->cart.u.items_cart, false) : s_versao();
			if (!p.s)
				fora_c += (fora_c.empty() ? "" : ",") + S(p.cid);
		}
	}
	if (!fora_m.empty())
		sql += std::string(sql.empty() ? "" : " UNION ALL ") + "SELECT CONCAT('m',`char_id`), " + CRC + " FROM `inventory` WHERE `char_id` IN (" + fora_m + ") GROUP BY `char_id`";
	if (!fora_c.empty())
		sql += std::string(sql.empty() ? "" : " UNION ALL ") + "SELECT CONCAT('c',`char_id`), " + CRC + " FROM `cart_inventory` WHERE `char_id` IN (" + fora_c + ") GROUP BY `char_id`";
	if (sql.empty())
		return true;
	if (!run(sql))
		return false;
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		s_versao& v = out[coluna(0)];
		v.n = std::atoi(coluna(1).c_str());
		v.v = v.n > 0 ? "d" + coluna(2) : "0";
	}
	Sql_FreeResult(mmysql_handle);
	return true;
}

template <size_t N>
void da_memoria(const item (&list)[N], bool mochila, std::vector<s_linha>& out) {
	for (size_t i = 0; i < N; ++i)
		if (const item& it = list[i]; it.nameid != 0 && it.amount > 0)
			out.push_back({ "s" + S(static_cast<int64>(i)), it, marcas_de(it, mochila && it.equip != 0, mochila && it.favorite != 0) });
}
/// O conteúdo de um lugar. O lugar já foi conferido: é da conta.
bool le_lugar(map_session_data& sd, const std::string& k, std::vector<s_linha>& out) {
	const uint32 n = unum(k.substr(1));
	if (k[0] == 'k') {
		inventario::ItensComChave list;
		if (!inventario::pagina_itens(&sd, static_cast<int32>(n), list))
			return false;
		for (auto& [chave, it] : list)
			out.push_back({ chave, it, marcas_de(it, false, false) });
		return true;
	}
	const bool mochila = k[0] == 'm';
	if (const map_session_data* s = no_jogo(sd, n)) {
		if (mochila)
			da_memoria(s->inventory.u.items_inventory, true, out);
		else
			da_memoria(s->cart.u.items_cart, false, out);
		return true;
	}
	if (!run(std::string("SELECT ") + inventario::COLUNAS_ITEM + ",`equip`" + (mochila ? ",`favorite`" : ",0") + " FROM `" + (mochila ? "inventory" : "cart_inventory") + "` WHERE `char_id` = " + S(n)))
		return false;
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		uint32 row = 0;
		const item it = inventario::item_da_linha(row);
		if (it.nameid != 0)
			out.push_back({ "r" + S(row), it, marcas_de(it, mochila && unum(coluna(29)) != 0, unum(coluna(30)) != 0) });
	}
	Sql_FreeResult(mmysql_handle);
	return true;
}
std::string linha_txt(const s_linha& l) {
	const item& it = l.it;
	std::string out = "[\"" + l.chave + "\"," + S(it.nameid) + "," + S(it.amount);
	const std::string opts = inventario::opcoes_txt(it);
	if (it.refine || it.attribute || it.card[0] || it.card[1] || it.card[2] || it.card[3] || it.enchantgrade || !opts.empty() || l.marcas || it.expire_time)
		out += "," + S(it.refine) + "," + S(it.attribute) + ",[" + S(it.card[0]) + "," + S(it.card[1]) + "," + S(it.card[2]) + "," + S(it.card[3]) + "]," + S(it.enchantgrade) + ",\"" + opts + "\","
			+ S(l.marcas) + "," + S(it.expire_time);
	return out + "]";
}

// ------------------------------------------------------------------ usos

struct s_gasto {
	std::map<std::string, int64> itens;   // item feito (número) ou "texto" -> quantidade
};
struct s_usos {
	std::unordered_map<uint32, std::map<char, s_gasto>> gasta;   // item -> ofício -> o que é feito com ele
	std::set<uint32> feito_coz, feito_alq;
	std::unordered_map<uint32, uint8> pet;                       // bits: 1 domar, 2 equipamento, 4 comida, 8 ovo
	std::string versao;
};
s_usos g_usos;
t_tick g_usos_em = 0;
std::unordered_map<uint32, uint8> g_fixo;

bool e_equip(uint32 id) {
	const std::shared_ptr<item_data> d = item_db.find(id);
	return d != nullptr && (d->type == IT_ARMOR || d->type == IT_WEAPON || d->type == IT_SHADOWGEAR);
}
void junta(s_usos& u, char oficio, uint32 feito, uint32 material, int64 qtd, const char* pecas = nullptr) {
	auto& list = u.gasta[material][oficio].itens;
	if (pecas != nullptr && e_equip(feito))
		++list[std::string("\"") + pecas + "\""];   // centenas de peças: só quantas
	else
		list[S(feito)] = qtd;
}
/// Texto de tabela do jogo num JSON.
std::string texto(const char* s) { return "\"" + craft::json_esc(s) + "\""; }

const s_usos& usos() {
	if (g_fixo.empty())
		for (const auto& l : tudo_dados::FIXOS)
			for (size_t i = 0; i < l.n; ++i)
				for (uint32 k = 0; k < l.f[i].n; ++k)
					g_fixo[l.f[i].id + k] = l.secao;
	if (!g_usos.versao.empty() && DIFF_TICK(gettick(), g_usos_em) < USOS_MS)
		return g_usos;
	g_usos_em = gettick();
	s_usos u;
	for (const s_prato& p : cozinha_pratos()) {
		u.feito_coz.insert(p.item);
		for (const auto& [m, n] : p.need)
			junta(u, 'c', p.item, m, n);
	}
	for (const s_prato& p : alquimia_proprias()) {
		u.feito_alq.insert(p.item);
		for (const auto& [m, n] : p.need)
			junta(u, 'a', p.item, m, n);
	}
	for (const s_skill_produce_db& p : skill_produce_db) {
		if (p.nameid == 0)
			continue;
		char k = 'p';
		switch (p.req_skill) {
			case GN_CHANGEMATERIAL: k = 'g'; break;
			case GN_MIX_COOKING: k = 'c'; u.feito_coz.insert(p.nameid); break;
			case AM_PHARMACY: case AM_BIOETHICS: case GN_MAKEBOMB: case GN_S_PHARMACY: case BO_BIONIC_PHARMACY: k = 'a'; u.feito_alq.insert(p.nameid); break;
			default: break;
		}
		for (int32 i = 0; i < MAX_PRODUCE_RESOURCE; ++i)
			if (p.mat_id[i] != 0 && (k != 'p' || u.feito_coz.count(p.nameid) == 0))   // prato que a Cozinha já faz: não repete em Outras produções
				junta(u, k, p.nameid, p.mat_id[i], p.mat_amount[i]);
	}
	for (const s_prato& p : ferreiro_pratos())
		for (const auto& [m, n] : p.need)
			junta(u, 'f', p.item, m, n, "Peças do Ferreiro");
	for (const s_prato& p : tecelao_pratos())
		for (const auto& [m, n] : p.need)
			junta(u, 't', p.item, m, n, "Visuais do Tecelão");
	for (const auto& [id, s] : skill_db)
		for (int32 i = 0; i < MAX_SKILL_ITEM_REQUIRE; ++i)
			if (s->require.itemid[i] != 0)
				u.gasta[s->require.itemid[i]]['s'].itens[texto(s->desc)] = std::max(1, s->require.amount[i]);
	for (const auto& [mob, p] : pet_db) {
		const std::shared_ptr<s_mob_db> m = mob_db.find(p->class_);
		const std::string nome = m != nullptr ? texto(m->jname.c_str()) : "";
		const auto de = [&](t_itemid id, uint8 bit) {
			if (id == 0)
				return;
			u.pet[id] |= bit;
			if (!nome.empty())
				u.gasta[id]['b'].itens[nome] = 0;
		};
		de(p->itemID, 1);
		de(p->AcceID, 2);
		de(p->FoodID, 4);
		de(p->EggID, 8);
	}
	uint64 total = 0;
	for (const auto& [id, por] : u.gasta)
		for (const auto& [k, g] : por)
			for (const auto& [x, n] : g.itens) {
				uint64 h = 1469598103934665603ULL;
				soma(h, id);
				soma(h, static_cast<uint8>(k));
				soma(h, static_cast<uint64>(n));
				for (const char c : x)
					soma(h, static_cast<uint8>(c));
				total += h;
			}
	u.versao = versao_txt('u', total);
	g_usos = std::move(u);
	return g_usos;
}
std::vector<uint8> secoes(const s_usos& u, uint32 id) {
	const std::shared_ptr<item_data> d = item_db.find(id);
	if (d == nullptr)
		return { US_NPC_NAO };
	switch (d->type) {
		case IT_CARD: return { US_CARTA };
		case IT_SHADOWGEAR: return { US_SHADOW };
		case IT_AMMO: return { US_MUNICAO };
		case IT_ARMOR:
		case IT_WEAPON:
			if (d->equip & EQP_COSTUME)
				return { US_COSTUME };
			if (d->type == IT_WEAPON)
				return { US_ARMA };
			if (d->equip & EQP_HELM)
				return { US_CABECA };
			if (d->equip & EQP_ARMOR)
				return { US_ARMADURA };
			if (d->equip & EQP_HAND_L)
				return { US_ESCUDO };
			if (d->equip & EQP_GARMENT)
				return { US_CAPA };
			if (d->equip & EQP_SHOES)
				return { US_CALCADO };
			if (d->equip & EQP_ACC_RL)
				return { US_ACESSORIO };
			return { US_EQ_OUTRO };
		default: break;
	}
	const auto fixo = g_fixo.find(id);
	const uint8 f = fixo == g_fixo.end() ? 0 : fixo->second;
	const auto p = u.pet.find(id);
	const uint8 pet = p == u.pet.end() ? 0 : p->second;
	const auto g = u.gasta.find(id);
	const auto serve = [&](char k) { return g != u.gasta.end() && g->second.count(k) > 0; };
	std::vector<uint8> out;
	if (d->type == IT_PETEGG || (pet & 8))
		out.push_back(US_PET_OVO);
	if (d->type == IT_PETARMOR || (pet & 2))
		out.push_back(US_PET_EQUIP);
	if (pet & 1)
		out.push_back(US_PET_DOMAR);
	if ((d->type == IT_HEALING || d->type == IT_USABLE || d->type == IT_DELAYCONSUME || d->type == IT_CASH) && out.empty()) {
		if (u.feito_coz.count(id))
			out.push_back(US_FEITO_COZ);
		else if (u.feito_alq.count(id) && (id < 501 || id > 505))   // as poções de loja continuam em Cura
			out.push_back(US_FEITO_ALQ);
		else
			out.push_back(f >= US_CURA && f <= US_CX_OUTRA ? f : d->type == IT_HEALING ? static_cast<uint8>(US_CURA) : static_cast<uint8>(US_OUTRO_USO));
	}
	if (serve('c'))
		out.push_back(US_COZINHA);
	if (serve('a'))
		out.push_back(US_ALQUIMIA);
	if (serve('f'))
		out.push_back(US_FERREIRO);
	if (serve('t'))
		out.push_back(US_TECELAO);
	if (f == US_REFINO)
		out.push_back(US_REFINO);
	if (pet & 4)
		out.push_back(US_PET_COMIDA);
	if (serve('s'))
		out.push_back(US_SKILL);
	if (!out.empty())
		return out;
	if (f == US_CARTA || f == US_MOEDA)
		return { f };
	if (serve('p'))
		return { US_PRODUCAO };
	if (f == US_QUEST)
		return { US_QUEST };
	if (serve('g'))
		return { US_CHANGE };
	return { static_cast<uint8>(d->value_sell > 0 && !d->flag.trade_restriction.sell ? US_NPC_COMPRA : US_NPC_NAO) };
}
std::string uso_json(const s_usos& u, uint32 id) {
	std::string sec, por;
	for (const uint8 s : secoes(u, id))
		sec += (sec.empty() ? "" : ",") + S(s);
	if (const auto g = u.gasta.find(id); g != u.gasta.end())
		for (const auto& [k, l] : g->second) {
			const size_t max = k == 's' || k == 'b' || k == 'g' || k == 'p' ? MAX_TEXTOS : MAX_USOS;
			std::string list;
			size_t n = 0;
			int64 total = 0;
			for (const auto& [x, q] : l.itens) {
				const bool pecas = (k == 'f' || k == 't') && x[0] == '"';
				total += pecas ? q : 1;
				if (n++ < max)
					list += (list.empty() ? "[" : ",[") + x + "," + S(pecas ? -q : q) + "]";   // negativo: quantas peças, não quanto cada uma pede
			}
			por += (por.empty() ? "\"" : ",\"") + std::string(1, k) + "\":[" + S(total) + ",[" + list + "]]";
		}
	return "[" + S(id) + ",[" + sec + "]" + (por.empty() ? "" : ",{" + por + "}") + "]";
}

// ------------------------------------------------------------------ pedidos

std::string lugares(map_session_data& sd) {
	std::vector<s_pessoa> gente;
	std::map<std::string, s_versao> v;
	if (!pessoas(sd, gente) || !versoes(sd, gente, {}, v))
		return "err|Não consegui ler o banco; veja o log do servidor.";
	std::string k, m;
	const int32 slots = static_cast<int32>(std::clamp<int64>(config_int("kafra", "slots", 2000), 100, MAX_STORAGE));
	for (int32 page = 1; page <= MAX_PAGINA; ++page) {
		if (!inventario::pagina_valida(page))
			continue;
		const s_versao& x = v["k" + S(page)];
		k += (k.empty() ? "[" : ",[") + S(page) + ",\"" + hex(storage_getName(static_cast<uint8>(page - 1))) + "\"," + S(x.n) + "," + S(std::max(slots, x.n)) + ",\"" + x.v + "\"]";
	}
	for (const s_pessoa& p : gente) {
		const s_versao &a = v["m" + S(p.cid)], &c = v["c" + S(p.cid)];
		m += (m.empty() ? "[" : ",[") + S(p.cid) + ",\"" + hex(p.nome) + "\"," + S(p.classe) + "," + S(p.nivel) + ",\"" + p.sexo + "\"," + (p.cid == sd.status.char_id ? "2" : p.s ? "1" : "0") + ","
			+ S(a.n) + ",\"" + a.v + "\"," + S(c.n) + ",\"" + c.v + "\"]";
	}
	return "ok|{\"eu\":" + S(sd.status.char_id) + ",\"u\":\"" + usos().versao + "\",\"k\":[" + k + "],\"m\":[" + m + "]}";
}

std::vector<std::string> separa(const std::string& s, char c) {
	std::vector<std::string> out;
	std::istringstream in(s);
	std::string x;
	while (std::getline(in, x, c))
		out.push_back(x);
	return out;
}

std::string itens(map_session_data& sd, std::istringstream& in) {
	std::string list;
	in >> list;
	std::vector<s_pessoa> gente;
	if (!pessoas(sd, gente))
		return "err|Não consegui ler o banco; veja o log do servidor.";
	std::vector<std::string> quais;
	std::set<std::string> so;
	for (const std::string& k : separa(list, ',')) {
		const uint32 n = k.size() > 1 && k.size() < 13 ? unum(k.substr(1)) : 0;
		const bool ok = n != 0 && (k[0] == 'k' ? inventario::pagina_valida(static_cast<int32>(n))
			: (k[0] == 'm' || k[0] == 'c') && std::any_of(gente.begin(), gente.end(), [n](const s_pessoa& p) { return p.cid == n; }));
		if (!ok)
			return "err|Esse lugar não existe.";
		const std::string nome = k.substr(0, 1) + S(n);
		if (so.insert(nome).second)
			quais.push_back(nome);
	}
	std::map<std::string, s_versao> v;
	if (so.empty() || !versoes(sd, gente, so, v))
		return so.empty() ? "err|Que lugar?" : "err|Não consegui ler o banco; veja o log do servidor.";
	std::string out, falta;
	for (const std::string& k : quais) {
		if (out.size() > MAX_RESPOSTA) {
			falta += (falta.empty() ? "\"" : ",\"") + k + "\"";
			continue;
		}
		std::vector<s_linha> l;
		if (!le_lugar(sd, k, l))
			return "err|Não consegui ler o banco; veja o log do servidor.";
		std::string rows;
		for (const s_linha& x : l)
			rows += (rows.empty() ? "" : ",") + linha_txt(x);
		if (!out.empty() && out.size() + rows.size() > MAX_RESPOSTA + 100 * 1024) {   // não coube junto: vai sozinho no próximo
			falta += (falta.empty() ? "\"" : ",\"") + k + "\"";
			continue;
		}
		out += (out.empty() ? "[\"" : ",[\"") + k + "\",\"" + v[k].v + "\",[" + rows + "]]";
	}
	return "ok|{\"l\":[" + out + "],\"falta\":[" + falta + "]}";
}

std::string pede_usos(std::istringstream& in) {
	std::string list, out;
	in >> list;
	const s_usos& u = usos();
	size_t n = 0;
	for (const std::string& x : separa(list, ','))
		if (const uint32 id = unum(x); id != 0 && ++n <= MAX_ITENS)
			out += (out.empty() ? "" : ",") + uso_json(u, id);
	return "ok|{\"v\":\"" + u.versao + "\",\"u\":[" + out + "]}";
}

/// Tira do carrinho para a mochila, na hora.
int32 do_carrinho(map_session_data& sd, const std::vector<std::pair<int32, int32>>& picks) {
	int32 n = 0;
	for (const auto& [idx, qtd] : picks) {
		const int32 antes = sd.cart.u.items_cart[idx].amount;
		pc_getitemfromcart(&sd, idx, std::min(qtd, antes));
		n += sd.cart.u.items_cart[idx].amount < antes || sd.cart.u.items_cart[idx].nameid == 0 ? 1 : 0;
	}
	return n;
}

/// Devolve a resposta, ou vazio quando ela vai depois (o servidor está lendo os depósitos).
std::string mover(const int32 fd, map_session_data& sd, const std::string& req, std::istringstream& in) {
	std::string para, list;
	in >> para >> list;
	const int32 destino = para == "m" ? 0 : para == "a" ? -1 : para.size() > 1 && para[0] == 'k' ? static_cast<int32>(unum(para.substr(1))) : -2;
	if (destino == -2 || (destino > 0 && !inventario::pagina_valida(destino)))
		return "err|Esse depósito não existe.";
	struct s_pedido { std::string chave; uint32 id; int32 qtd; };
	std::map<std::string, std::vector<s_pedido>> por;
	size_t n = 0;
	for (const std::string& x : separa(list, ',')) {
		const size_t a = x.find(':');
		const std::vector<std::string> p = a == std::string::npos ? std::vector<std::string>() : separa(x.substr(a + 1), '.');
		if (p.size() != 3 || p[0].size() < 2 || std::atoi(p[2].c_str()) < 1 || ++n > MAX_ITENS)
			return "err|Pedido inválido.";
		por[x.substr(0, a)].push_back({ p[0], unum(p[1]), std::atoi(p[2].c_str()) });
	}
	if (por.empty())
		return "err|Nada para mover.";
	const std::string eu = S(sd.status.char_id);
	std::vector<inventario::Lote> lots;
	std::vector<inventario::CasaPedido> casas;
	std::vector<std::pair<int32, int32>> carrinho;
	int32 vao = 0, sumiu = 0;
	for (const auto& [lugar, pedidos] : por) {
		const int32 page = lugar.size() > 1 && lugar[0] == 'k' ? static_cast<int32>(unum(lugar.substr(1))) : 0;
		const bool minha = lugar == "m" + eu, meu_carro = lugar == "c" + eu;
		if (page == 0 && !minha && !meu_carro)
			return "err|Este item está com outro personagem: por aqui, é só consulta.";
		if (page != 0 && !inventario::pagina_valida(page))
			return "err|Esse depósito não existe.";
		if (meu_carro && destino != 0)
			return "err|Do carrinho, só dá para tirar para a mochila.";
		if (meu_carro && !pc_iscarton(&sd))
			return "err|Você está sem o carrinho.";
		if ((minha && destino == 0) || (page != 0 && page == destino))
			return "err|O item já está aí.";
		std::map<std::string, item> tem;
		if (page != 0) {
			inventario::ItensComChave l;
			if (!inventario::pagina_itens(&sd, page, l))
				return "err|Não consegui ler esse depósito.";
			tem.insert(l.begin(), l.end());
		} else {
			std::vector<s_linha> l;
			le_lugar(sd, lugar, l);
			for (const s_linha& x : l)
				tem.emplace(x.chave, x.it);
		}
		inventario::Lote lote{ page - 1, destino - 1, false, {}, {} };
		for (const s_pedido& p : pedidos) {
			const auto hit = tem.find(p.chave);
			if (hit == tem.end() || hit->second.nameid != p.id) {
				++sumiu;
				continue;
			}
			const int32 idx = p.chave[0] == 's' ? std::atoi(p.chave.c_str() + 1) : -1;
			item it = hit->second;
			it.amount = static_cast<int16>(std::min<int32>(p.qtd, it.amount));
			if (destino < 0 && page == 0 && !inventario::lote_pode_guardar(&sd, idx)) {
				++sumiu;   // vestido, favorito ou não armazenável
				continue;
			}
			if (meu_carro)
				carrinho.emplace_back(idx, static_cast<int32>(it.amount));
			else if (destino < 0)
				casas.push_back({ page, idx, it });
			else if (page == 0)
				lote.picks.push_back({ idx, it.amount, it.nameid });
			else
				lote.keys.push_back({ it, idx, -1 });
			++vao;
		}
		if (!lote.picks.empty() || !lote.keys.empty())
			lots.push_back(std::move(lote));
	}
	if (!carrinho.empty() && lots.empty()) {
		const int32 foi = do_carrinho(sd, carrinho);
		return foi > 0 ? "ok|{\"vao\":" + S(foi) + ",\"feito\":1}" : "err|Não coube na mochila (vagas ou peso).";
	}
	if (lots.empty() && casas.empty())
		return sumiu ? "err|Esse item já não está aí, ou não pode sair. Atualize a lista." : "err|Nada para mover.";
	if (inventario::lote_ocupado(sd.status.account_id))
		return "err|Ainda estou movendo o lote anterior.";
	if (destino < 0) {
		const char* why = inventario::casas_levar(&sd, std::move(casas), [req, fd](map_session_data* who, const inventario::CasaResumo& r, const char* error) {
			if (who->fd != fd)
				return;
			ui_reply(fd, req.c_str(), error ? std::string("err|") + error
				: "ok|{\"vao\":" + S(r.vao) + ",\"sem\":" + S(r.sem) + ",\"casa\":" + S(r.em_casa) + ",\"cheio\":" + S(r.cheio) + "}");
		});
		return why ? std::string("err|") + why : "";
	}
	do_carrinho(sd, carrinho);
	ui_reply(fd, req.c_str(), "ok|{\"vao\":" + S(vao) + ",\"sem\":0,\"casa\":0,\"cheio\":0}");   // antes: o resultado do lote pode sair na hora
	inventario::lote_iniciar(&sd, std::move(lots));
	return "";
}

std::string responde(const int32 fd, map_session_data& sd, const std::string& req, const std::string& verb, std::istringstream& in) {
	if (verb == "lugares")
		return lugares(sd);
	if (verb == "itens")
		return itens(sd, in);
	if (verb == "usos")
		return pede_usos(in);
	if (verb == "mover")
		return mover(fd, sd, req, in);
	return "err|Pedido desconhecido.";
}

/// Leitura pedida enquanto o banco grava o fim de um lote: espera, senão a lista voltaria velha.
struct s_espera { uint32 cid; int32 fd, vezes; std::string req, verb, resto; };
std::map<int32, s_espera> g_espera;
int32 g_espera_id = 0;
TIMER_FUNC(tudo_espera) {
	const auto it = g_espera.find(id);
	if (it == g_espera.end())
		return 0;
	s_espera& e = it->second;
	map_session_data* sd = map_charid2sd(e.cid);
	if (sd == nullptr || sd->fd != e.fd) {
		g_espera.erase(it);
		return 0;
	}
	if (--e.vezes > 0 && (inventario::lote_ocupado(sd->status.account_id) || inventario::lote_gravando(sd->status.account_id))) {
		add_timer(gettick() + ESPERA_MS, tudo_espera, id, 0);
		return 0;
	}
	const s_espera p = std::move(e);
	g_espera.erase(it);
	std::istringstream in(p.resto);
	ui_reply(p.fd, p.req.c_str(), responde(p.fd, *sd, p.req, p.verb, in));
	return 0;
}

}  // namespace

std::vector<uint8> tudo_secoes(uint32 item) { return secoes(usos(), item); }

int32 tudo_ui(const int32 fd, map_session_data* sd, const char* message) {
	if (sd == nullptr || message == nullptr)
		return -1;
	std::istringstream in(message);
	std::string req, verb;
	in >> req >> verb;
	if (req.empty() || req.size() > 15 || req.find_first_not_of("0123456789") != std::string::npos)
		return -1;
	if (!sd->state.active || !sd->vars_ok || IS_POPULATION_ENGINE_ACCOUNT_ID(sd->status.account_id)) {
		ui_reply(fd, req.c_str(), "err|Personagem ainda carregando.");
		return 0;
	}
	if ((verb == "lugares" || verb == "itens") && fd > 0 && (inventario::lote_ocupado(sd->status.account_id) || inventario::lote_gravando(sd->status.account_id))) {
		std::string resto;
		std::getline(in, resto);
		g_espera[++g_espera_id] = { sd->status.char_id, fd, ESPERAS, req, verb, resto };
		add_timer(gettick() + ESPERA_MS, tudo_espera, g_espera_id, 0);
		return 0;
	}
	if (const std::string out = responde(fd, *sd, req, verb, in); !out.empty())
		ui_reply(fd, req.c_str(), out);
	return 0;
}

void tudo_final() {
	g_espera.clear();
	g_usos = {};
	g_fixo.clear();
}

}  // namespace midgard
