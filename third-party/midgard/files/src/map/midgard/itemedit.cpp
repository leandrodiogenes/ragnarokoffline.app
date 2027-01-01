// Editor de itens no jogo, fase 1 (épico 61, #928). Protocolo e regras: itemedit.hpp.
#include "itemedit.hpp"

#include <algorithm>
#include <array>
#include <cctype>
#include <memory>
#include <cstdlib>
#include <cstring>
#include <map>
#include <set>
#include <sstream>
#include <string>
#include <unordered_map>
#include <vector>

#include <common/showmsg.hpp>
#include <common/sql.hpp>
#include <common/utilities.hpp>

#include "../clif.hpp"
#include "../itemdb.hpp"
#include "../log.hpp"
#include "../map.hpp"
#include "../pc.hpp"
#include "../pet.hpp"
#include "../script.hpp"
#include "../status.hpp"
#include "../population_engine.hpp"
#include "album.hpp"
#include "armario.hpp"
#include "banco.hpp"
#include "caixas.hpp"
#include "caixas_jogo.hpp"
#include "cartas_mvp.hpp"
#include "mercado.hpp"
#include "midgard.hpp"
#include "mobedit.hpp"
#include "observatory.hpp"

namespace mod_store { void midgard_flush(); }   // gancho no mod_store.cpp (#940): grava o que está pendente na memória

namespace midgard {
namespace {

constexpr int32 GM_LEVEL = 99;
constexpr size_t NF = 10;
constexpr const char* KEYS[NF] = { "n", "d", "i", "a", "c", "w", "s", "e", "u", "x" };
constexpr size_t MAX_LEN[NF] = { 600, 30000, 400, 400, 8, 8, 24000, 12000, 12000, 600 };   // texto codificado (encodeURIComponent)
constexpr size_t K_DATA = 9;     // x: dados do item_db, "t.5_l.256_w.10" (#936)
constexpr size_t K_SCRIPT = 6;   // s Script, e EquipScript, u UnEquipScript (#934)
constexpr const char* SCRIPT_NAME[3] = { "Script", "EquipScript", "UnEquipScript" };
/// `n`, `d`, ... na ordem de KEYS, para os SELECT/INSERT
std::string cols() {
	std::string o;
	for (size_t k = 0; k < NF; ++k)
		o += (k ? ", `" : "`") + std::string(KEYS[k]) + "`";
	return o;
}
constexpr int32 HIST_MAX = 50;

struct s_row {
	std::array<bool, NF> has{};
	std::array<std::string, NF> v;
	uint32 versao = 0;
	std::string at, por;
	bool empty() const { for (bool h : has) if (h) return false; return true; }
};

std::map<uint32, s_row> g_rows;                 // estado atual de cada item editado (inclusive os que voltaram ao original)
std::unordered_map<uint32, uint32> g_look0;     // View original dos itens com View editado
uint32 g_versao = 0;

// Desenho próprio (#941, DEC-38): View 9.000 a 9.999 → arquivo gravado pelo launcher. O item só aponta para o View; trocar o
// arquivo mantém o número e muda o nome, então vale na hora e em todo item que o usa.
constexpr uint32 VIEW_MIN = 9000, VIEW_MAX = 9999;
constexpr uint32 VIEW_FIRST = 9123;   // 1º View dado: fácil de ler (pedido do usuário)
struct s_view { char peca = 'h'; std::string file; char cam = 'a'; uint32 versao = 0; };   // peca: h chapéu, r capa, a arma, e escudo (#1044); cam: a automática, f frente, t trás
std::map<uint32, s_view> g_views;
struct s_sprite { bool on = false; char peca = 'h'; std::string file; uint32 view = 0; char cam = 0; };   // token sp= (view 0 = View novo; cam 0 = não disse)
bool peca_ok(const std::string& p) { return p == "h" || p == "r" || p == "a" || p == "e"; }
const char* peca_nome(char p) { return p == 'r' ? "capa" : p == 'a' ? "arma" : p == 'e' ? "escudo" : "chapéu"; }
bool cam_ok(const std::string& c) { return c == "a" || c == "f" || c == "t"; }

bool run(const std::string& sql) {
	if (SQL_ERROR != Sql_QueryStr(mmysql_handle, sql.c_str()))
		return true;
	Sql_ShowDebug(mmysql_handle);
	return false;
}
std::vector<std::vector<std::pair<bool, std::string>>> rows(const std::string& sql, int32 cols) {
	std::vector<std::vector<std::pair<bool, std::string>>> out;
	if (!run(sql))
		return out;
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		std::vector<std::pair<bool, std::string>> r(cols);
		for (int32 i = 0; i < cols; ++i) {
			char* d = nullptr;
			size_t len = 0;
			Sql_GetData(mmysql_handle, i, &d, &len);
			r[i] = d != nullptr ? std::make_pair(true, std::string(d, len)) : std::make_pair(false, std::string());
		}
		out.push_back(std::move(r));
	}
	Sql_FreeResult(mmysql_handle);
	return out;
}

/// Só o alfabeto do encodeURIComponent (sem '), com %XX bem formados.
bool safe(const std::string& s, size_t max) {
	if (s.size() > max)
		return false;
	for (size_t i = 0; i < s.size(); ++i) {
		const char c = s[i];
		if (c == '%') {
			if (i + 2 >= s.size() || !std::isxdigit(static_cast<unsigned char>(s[i + 1])) || !std::isxdigit(static_cast<unsigned char>(s[i + 2])))
				return false;
			i += 2;
			continue;
		}
		if (!((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || std::strchr("-_.!~*()", c) != nullptr))
			return false;
	}
	return true;
}
bool number(const std::string& s, int64 lo, int64 hi) {
	if (s.empty() || s.size() > 8 || s.find_first_not_of("0123456789") != std::string::npos)
		return false;
	const int64 v = std::atoll(s.c_str());
	return v >= lo && v <= hi;
}
/// Valor válido para o campo k? (c = ClassNum, w = View: números)
bool valid(size_t k, const std::string& s) {
	if (k == 4)
		return number(s, 0, 99999);
	if (k == 5)
		return number(s, 0, 65535);
	return safe(s, MAX_LEN[k]);
}
std::string pct(const std::string& s) {
	static const char* HEX = "0123456789ABCDEF";
	std::string o;
	for (unsigned char c : s)
		if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '-' || c == '_' || c == '.')
			o += static_cast<char>(c);
		else {
			o += '%';
			o += HEX[c >> 4];
			o += HEX[c & 15];
		}
	return o;
}
std::string jstr(const std::string& s) {
	std::string o = "\"";
	for (char c : s)
		o += (c == '"' || c == '\\' || static_cast<unsigned char>(c) < 32) ? ' ' : c;
	return o + "\"";
}
std::string sqlv(bool has, const std::string& v) { return has ? "'" + v + "'" : "NULL"; }

/// scripts = false: sem s/e/u (o `since` vai a todo jogador no login, e o client só usa os campos que ele desenha)
std::string fields_json(const s_row& r, bool scripts = true) {
	std::string o = "{";
	for (size_t k = 0; k < NF; ++k)
		if (r.has[k] && (scripts || k < K_SCRIPT || k >= K_SCRIPT + 3))
			o += (o.size() > 1 ? ",\"" : "\"") + std::string(KEYS[k]) + "\":" + (k == 4 || k == 5 ? r.v[k] : "\"" + r.v[k] + "\"");
	return o + "}";
}

bool is_gm(map_session_data* sd) { return pc_get_group_level(sd) >= GM_LEVEL; }

// ---------------------------------------------------------------- aplicar ao vivo

/// Quem está vestindo o item recebe a aparência de novo (chapéu, capa, arma e escudo).
void refresh_wearers(uint32 nameid) {
	s_mapiterator* iter = mapit_geteachpc();
	for (auto* sd = reinterpret_cast<map_session_data*>(mapit_first(iter)); mapit_exists(iter); sd = reinterpret_cast<map_session_data*>(mapit_next(iter))) {
		if (sd == nullptr || !sd->state.active)
			continue;
		bool wears = false;
		for (int32 e = 0; e < EQI_MAX && !wears; ++e) {
			const int16 i = sd->equip_index[e];
			wears = i >= 0 && sd->inventory_data[i] != nullptr && sd->inventory_data[i]->nameid == nameid;
		}
		if (!wears)
			continue;
		pc_set_costume_view(sd);
		pc_equiplookall(sd);
	}
	mapit_free(iter);
}

/// Troca o View do item_data pelo editado (ou devolve o original). true se mudou alguma coisa.
bool apply_look(uint32 id, const s_row* r) {
	const std::shared_ptr<item_data> data = item_db.find(id);
	if (data == nullptr)
		return false;
	const uint32 before = data->look;
	const auto orig = g_look0.find(id);
	if (r != nullptr && r->has[5]) {
		if (orig == g_look0.end())
			g_look0[id] = data->look;
		data->look = static_cast<uint32>(std::atoi(r->v[5].c_str()));
	} else if (orig != g_look0.end()) {
		data->look = orig->second;
		g_look0.erase(orig);
	}
	return data->look != before;
}

// ---------------------------------------------------------------- scripts (#934)

/// Texto original dos três scripts de cada item, guardado pelo gancho no itemdb.cpp ao ler o item_db (o rAthena só guarda o
/// script compilado). Base da aba Bônus e da busca "Scripts de outro item".
std::unordered_map<uint32, std::array<std::string, 3>> g_src;
/// Script compilado original de cada item com script editado (o item_data aponta para o nosso; o original volta no "voltar").
struct s_code0 { std::array<script_code*, 3> code{}; std::array<bool, 3> saved{}; };
std::unordered_map<uint32, s_code0> g_code0;
/// Itens com o script do jogo trocado (itemedit_base): o texto e o compilado de verdade.
std::unordered_map<uint32, std::pair<std::string, script_code*>> g_jogo;
/// Último erro do parse_script (gancho no script.cpp); só vale durante compile().
bool g_capture = false, g_failed = false;
int32 g_err_line = 0;
std::string g_err_msg, g_err_text;

std::string unpct(const std::string& s) {
	std::string o;
	for (size_t i = 0; i < s.size(); ++i)
		if (s[i] == '%' && i + 2 < s.size()) {
			o += static_cast<char>(std::strtol(s.substr(i + 1, 2).c_str(), nullptr, 16));
			i += 2;
		} else
			o += s[i];
	return o;
}

/// Compila sem aplicar. ok = compilou (ou vazio); code = o compilado (nullptr se vazio). Quem recebe o code é dono dele.
bool compile(const std::string& text, script_code** code) {
	*code = nullptr;
	g_capture = true;
	g_failed = false;
	g_err_line = 0;
	g_err_msg.clear();
	g_err_text.clear();
	script_code* c = parse_script(text.c_str(), "itemedit", 1, SCRIPT_IGNORE_EXTERNAL_BRACKETS);
	g_capture = false;
	if (g_failed) {
		if (c != nullptr)
			script_free_code(c);
		return false;
	}
	*code = c;
	return true;
}
/// Confere sem gravar. "" = ok; senão "Script, linha 3: <mensagem>|<texto da linha>".
std::string check_script(size_t k, const std::string& encoded) {
	script_code* code = nullptr;
	if (compile(unpct(encoded), &code)) {
		if (code != nullptr)
			script_free_code(code);
		return "";
	}
	return std::string(SCRIPT_NAME[k - K_SCRIPT]) + ", linha " + std::to_string(g_err_line) + ": " + g_err_msg;
}

script_code** slot_of(item_data& d, size_t j) { return j == 0 ? &d.script : j == 1 ? &d.equip_script : &d.unequip_script; }

/// Troca os scripts do item_data pelos editados (ou devolve os originais). true se mudou alguma coisa.
bool apply_scripts(uint32 id, const s_row* r) {
	armario_script(id);   // efeito e pegada saem do texto (#1719)
	const std::shared_ptr<item_data> data = item_db.find(id);
	if (data == nullptr)
		return false;
	bool changed = false;
	for (size_t j = 0; j < 3; ++j) {
		const size_t k = K_SCRIPT + j;
		script_code** slot = slot_of(*data, j);
		auto it = g_code0.find(id);
		const bool saved = it != g_code0.end() && it->second.saved[j];
		if (r != nullptr && r->has[k]) {
			script_code* code = nullptr;
			if (!compile(unpct(r->v[k]), &code)) {
				ShowWarning("Midgard: editor de itens, %s do item %u não compila mais; fica o original.\n", SCRIPT_NAME[j], id);
				continue;
			}
			s_code0& o = g_code0[id];
			if (!o.saved[j]) {
				o.code[j] = *slot;   // o original fica guardado (não é liberado)
				o.saved[j] = true;
			} else if (*slot != nullptr)
				script_free_code(*slot);   // o editado anterior
			*slot = code;
			changed = true;
		} else if (saved) {
			if (*slot != nullptr)
				script_free_code(*slot);
			*slot = it->second.code[j];
			it->second.saved[j] = false;
			it->second.code[j] = nullptr;
			changed = true;
		}
	}
	return changed;
}

/// Quem está com o item (ou com a carta) num equipamento vestido recalcula os bônus. Usável não precisa: o Script roda no uso.
void refresh_bonus(uint32 nameid) {
	s_mapiterator* iter = mapit_geteachpc();
	for (auto* sd = reinterpret_cast<map_session_data*>(mapit_first(iter)); mapit_exists(iter); sd = reinterpret_cast<map_session_data*>(mapit_next(iter))) {
		if (sd == nullptr || !sd->state.active)
			continue;
		bool has = false;
		for (int32 e = 0; e < EQI_MAX && !has; ++e) {
			const int16 i = sd->equip_index[e];
			if (i < 0 || sd->inventory_data[i] == nullptr)
				continue;
			const item& it = sd->inventory.u.items_inventory[i];
			has = it.nameid == nameid;
			for (int32 c = 0; c < MAX_SLOTS && !has; ++c)
				has = it.card[c] == nameid;
		}
		if (has)
			status_calc_pc(sd, SCO_FORCE);
	}
	mapit_free(iter);
}

/// Busca "Scripts de outro item" por bônus: itens cujo script atual (editado ou original) tem a palavra inteira.
std::string uses(const std::string& word, int32 limit) {
	auto is_word = [](char c) { return std::isalnum(static_cast<unsigned char>(c)) || c == '_'; };
	auto has_word = [&](const std::string& s) {
		for (size_t p = s.find(word); p != std::string::npos; p = s.find(word, p + 1))
			if ((p == 0 || !is_word(s[p - 1])) && (p + word.size() >= s.size() || !is_word(s[p + word.size()])))
				return true;
		return false;
	};
	std::vector<uint32> found;
	int32 total = 0;
	for (const auto& [id, src] : item_db) {
		const auto row = g_rows.find(id);
		bool hit = false;
		for (size_t j = 0; j < 3 && !hit; ++j) {
			const size_t k = K_SCRIPT + j;
			hit = row != g_rows.end() && row->second.has[k] ? has_word(unpct(row->second.v[k])) : has_word(g_src.count(id) ? g_src[id][j] : std::string());
		}
		if (hit)
			found.push_back(id);
	}
	std::sort(found.begin(), found.end());
	total = static_cast<int32>(found.size());
	if (found.size() > static_cast<size_t>(limit))
		found.resize(limit);
	std::string d;
	for (uint32 id : found)
		d += (d.empty() ? "" : ",") + std::to_string(id);
	return "ok|{\"n\":" + std::to_string(total) + ",\"d\":[" + d + "]}";
}

/// Os três scripts originais de um item, codificados.
std::string src_json(uint32 id) {
	const auto it = g_src.find(id);
	std::string o = "{";
	for (size_t j = 0; j < 3; ++j)
		o += std::string(j ? ",\"" : "\"") + KEYS[K_SCRIPT + j] + "\":\"" + (it != g_src.end() ? pct(it->second[j]) : "") + "\"";
	return o + "}";
}

/// Conjuntos (combos) em que o item entra: só as peças (edição dos combos: #938).
std::string combos_json(const item_data& d) {
	std::string o = "[";
	for (const auto& c : d.combos) {
		if (c == nullptr)
			continue;
		o += o.size() > 1 ? ",[" : "[";
		for (size_t i = 0; i < c->nameid.size(); ++i)
			o += (i ? "," : "") + std::to_string(c->nameid[i]);
		o += "]";
	}
	return o + "]";
}

// ---------------------------------------------------------------- dados do item_db (#936)

/// Um campo numérico do item_data editável na aba Dados: chave curta, faixa e como ler/gravar.
struct s_dfield {
	const char* key;
	int64 lo, hi;
	int64 (*get)(const item_data&);
	void (*set)(item_data&, int64);
};
uint64 jmask(int64 v) { return v < 0 ? UINT64_MAX : static_cast<uint64>(v); }
int64 jval(uint64 v) { return v == UINT64_MAX ? -1 : static_cast<int64>(v & 0xFFFFFFFFFFFFull); }
bool trade_bit(const item_data& d, int32 b) {
	const auto& t = d.flag.trade_restriction;
	const bool v[9] = { t.drop, t.trade, t.trade_partner, t.sell, t.cart, t.storage, t.guild_storage, t.mail, t.auction };
	return v[b];
}
void set_trade(item_data& d, int64 m) {
	auto& t = d.flag.trade_restriction;
	t.drop = m & 1; t.trade = m & 2; t.trade_partner = m & 4; t.sell = m & 8; t.cart = m & 16;
	t.storage = m & 32; t.guild_storage = m & 64; t.mail = m & 128; t.auction = m & 256;
}
/// Preço de referência no Mercado (#1072): o item_data não tem onde guardar; só vale para item criado no editor.
std::unordered_map<uint32, int64> g_market;
/// Tipo da carta no Álbum (#1699): 0 automático (pelo monstro que derruba), 1 normal, 2 chefe, 3 MVP. Só guarda o que difere do original.
std::unordered_map<uint32, int64> g_card_type;
int64 card_type0(uint32 id) { return std::find(std::begin(CARTAS_MVP), std::end(CARTAS_MVP), id) != std::end(CARTAS_MVP) ? 3 : 0; }
int64 card_type(uint32 id) {
	const auto it = g_card_type.find(id);
	return it != g_card_type.end() ? it->second : card_type0(id);
}
const s_dfield DFIELDS[] = {
	{ "t", 0, 18, [](const item_data& d) -> int64 { return d.type; }, [](item_data& d, int64 v) { d.type = static_cast<item_types>(v); } },
	{ "st", 0, 255, [](const item_data& d) -> int64 { return d.subtype; }, [](item_data& d, int64 v) { d.subtype = static_cast<uint8>(v); } },
	{ "l", 0, 0x7FFFFFFF, [](const item_data& d) -> int64 { return d.equip; }, [](item_data& d, int64 v) { d.equip = static_cast<uint32>(v); } },
	{ "w", 0, 1000000, [](const item_data& d) -> int64 { return d.weight; }, [](item_data& d, int64 v) { d.weight = static_cast<uint32>(v); } },
	{ "b", 0, 1000000000, [](const item_data& d) -> int64 { return d.value_buy; }, [](item_data& d, int64 v) { d.value_buy = static_cast<uint32>(v); } },
	{ "s", 0, 1000000000, [](const item_data& d) -> int64 { return d.value_sell; }, [](item_data& d, int64 v) { d.value_sell = static_cast<uint32>(v); } },
	{ "a", 0, 1000000, [](const item_data& d) -> int64 { return d.atk; }, [](item_data& d, int64 v) { d.atk = static_cast<uint32>(v); } },
#ifdef RENEWAL
	{ "m", 0, 1000000, [](const item_data& d) -> int64 { return d.matk; }, [](item_data& d, int64 v) { d.matk = static_cast<uint32>(v); } },
#endif
	{ "d", 0, 1000000, [](const item_data& d) -> int64 { return d.def; }, [](item_data& d, int64 v) { d.def = static_cast<uint32>(v); } },
	{ "r", 0, 30, [](const item_data& d) -> int64 { return d.range; }, [](item_data& d, int64 v) { d.range = static_cast<uint16>(v); } },
	{ "sl", 0, MAX_SLOTS, [](const item_data& d) -> int64 { return d.slots; }, [](item_data& d, int64 v) { d.slots = static_cast<uint16>(v); } },
	{ "el", 0, 1000, [](const item_data& d) -> int64 { return d.elv; }, [](item_data& d, int64 v) { d.elv = static_cast<uint16>(v); } },
	{ "ex", 0, 1000, [](const item_data& d) -> int64 { return d.elvmax; }, [](item_data& d, int64 v) { d.elvmax = static_cast<uint16>(v); } },
	{ "wl", 0, 5, [](const item_data& d) -> int64 { return d.weapon_level; }, [](item_data& d, int64 v) { d.weapon_level = static_cast<uint16>(v); } },
	{ "al", 0, 5, [](const item_data& d) -> int64 { return d.armor_level; }, [](item_data& d, int64 v) { d.armor_level = static_cast<uint16>(v); } },
	{ "sx", 0, 2, [](const item_data& d) -> int64 { return d.sex; }, [](item_data& d, int64 v) { d.sex = static_cast<uint8>(v); } },
	{ "rf", 0, 1, [](const item_data& d) -> int64 { return d.flag.no_refine ? 0 : 1; }, [](item_data& d, int64 v) { d.flag.no_refine = v ? 0 : 1; } },
	{ "gr", 0, 1, [](const item_data& d) -> int64 { return d.flag.gradable; }, [](item_data& d, int64 v) { d.flag.gradable = v ? 1 : 0; } },
	{ "tr", 0, 511, [](const item_data& d) -> int64 { int64 m = 0; for (int32 b = 0; b < 9; ++b) m |= trade_bit(d, b) ? (1LL << b) : 0; return m; }, set_trade },
	{ "j0", -1, 0xFFFFFFFFFFFFll, [](const item_data& d) -> int64 { return jval(d.class_base[0]); }, [](item_data& d, int64 v) { d.class_base[0] = jmask(v); } },
	{ "j1", -1, 0xFFFFFFFFFFFFll, [](const item_data& d) -> int64 { return jval(d.class_base[1]); }, [](item_data& d, int64 v) { d.class_base[1] = jmask(v); } },
	{ "j2", -1, 0xFFFFFFFFFFFFll, [](const item_data& d) -> int64 { return jval(d.class_base[2]); }, [](item_data& d, int64 v) { d.class_base[2] = jmask(v); } },
	{ "cu", 0, 0xFFFF, [](const item_data& d) -> int64 { return d.class_upper; }, [](item_data& d, int64 v) { d.class_upper = static_cast<uint16>(v); } },
	{ "mk", 0, 2000000000, [](const item_data& d) -> int64 { const auto it = g_market.find(d.nameid); return it != g_market.end() ? it->second : 0; },
		[](item_data& d, int64 v) { if (v > 0) g_market[d.nameid] = v; else g_market.erase(d.nameid); } },
	{ "ct", 0, 3, [](const item_data& d) -> int64 { return card_type(d.nameid); },
		[](item_data& d, int64 v) { if (v != card_type0(d.nameid)) g_card_type[d.nameid] = v; else g_card_type.erase(d.nameid); } },
};
constexpr size_t ND = sizeof(DFIELDS) / sizeof(DFIELDS[0]);
using s_dvals = std::array<int64, ND>;
/// Valores originais (do item_db) dos itens com Dados editados.
std::unordered_map<uint32, s_dvals> g_data0;

s_dvals read_data(const item_data& d) {
	s_dvals v{};
	for (size_t i = 0; i < ND; ++i)
		v[i] = DFIELDS[i].get(d);
	return v;
}
void write_data(item_data& d, const s_dvals& v) {
	for (size_t i = 0; i < ND; ++i)
		DFIELDS[i].set(d, v[i]);
}
/// "t.5_l.256_j0.-1" -> pares (índice do campo, valor). false se tem chave ou valor inválido.
bool parse_data(const std::string& x, std::vector<std::pair<size_t, int64>>& out) {
	out.clear();
	size_t p = 0;
	while (p < x.size()) {
		size_t e = x.find('_', p);
		if (e == std::string::npos)
			e = x.size();
		const std::string tok = x.substr(p, e - p);
		p = e + 1;
		const size_t dot = tok.find('.');
		if (dot == std::string::npos || dot == 0 || dot + 1 >= tok.size())
			return false;
		const std::string key = tok.substr(0, dot), val = tok.substr(dot + 1);
		size_t i = ND;
		for (size_t j = 0; j < ND; ++j)
			if (key == DFIELDS[j].key)
				i = j;
		if (i == ND || val.size() > 16 || val.find_first_not_of("-0123456789") != std::string::npos || val.find('-', 1) != std::string::npos)
			return false;
		const int64 v = std::atoll(val.c_str());
		if (v < DFIELDS[i].lo || v > DFIELDS[i].hi)
			return false;
		out.emplace_back(i, v);
	}
	return true;
}
std::string data_json(const s_dvals& v) {
	std::string o = "{";
	for (size_t i = 0; i < ND; ++i)
		o += std::string(i ? ",\"" : "\"") + DFIELDS[i].key + "\":" + std::to_string(v[i]);
	return o + "}";
}

/// Troca os Dados do item_data pelos editados (ou devolve os originais). true se mudou alguma coisa.
bool apply_data(uint32 id, const s_row* r) {
	const std::shared_ptr<item_data> data = item_db.find(id);
	if (data == nullptr)
		return false;
	const s_dvals before = read_data(*data);
	const int64 type = card_type(id);
	auto orig = g_data0.find(id);
	std::vector<std::pair<size_t, int64>> list;
	if (r != nullptr && r->has[K_DATA] && parse_data(r->v[K_DATA], list) && !list.empty()) {
		if (orig == g_data0.end())
			orig = g_data0.emplace(id, before).first;
		s_dvals v = orig->second;
		for (const auto& [i, val] : list)
			v[i] = val;
		write_data(*data, v);
	} else if (orig != g_data0.end()) {
		write_data(*data, orig->second);
		g_data0.erase(orig);
	}
	if (card_type(id) != type)
		album_chefes_changed();   // #1699: o tipo das cartas de novo, para todos
	return read_data(*data) != before;
}

/// Quem tem o item: peso de novo, a lista da mochila de novo (tipo, posição) e, se veste, confere se ainda pode e recalcula.
void refresh_holders(uint32 nameid) {
	s_mapiterator* iter = mapit_geteachpc();
	for (auto* sd = reinterpret_cast<map_session_data*>(mapit_first(iter)); mapit_exists(iter); sd = reinterpret_cast<map_session_data*>(mapit_next(iter))) {
		if (sd == nullptr || !sd->state.active)
			continue;
		bool has = false, worn = false;
		uint32 weight = 0;
		for (int32 i = 0; i < MAX_INVENTORY; ++i) {
			const item& it = sd->inventory.u.items_inventory[i];
			if (it.nameid == 0 || sd->inventory_data[i] == nullptr)
				continue;
			weight += sd->inventory_data[i]->weight * it.amount;
			if (it.nameid != nameid)
				continue;
			has = true;
			if (it.equip == 0)
				continue;
			worn = true;
			if ((it.equip & ~pc_equippoint(sd, i)) != 0 || pc_isequip(sd, i) != ITEM_EQUIP_ACK_OK)
				pc_unequipitem(sd, i, 2);   // a posição ou quem equipa mudou: tira (o jogador veste de novo)
		}
		if (!has)
			continue;
		if (sd->weight != weight) {
			sd->weight = weight;
			clif_updatestatus(*sd, SP_WEIGHT);
		}
		if (worn)
			status_calc_pc(sd, SCO_FORCE);
		if (sd->fd > 0 && !population_engine_is_population_pc(sd->id))
			clif_inventorylist(sd);
	}
	mapit_free(iter);
}

void broadcast(uint32 id) {
	const std::string line = "@@event itemedit " + std::to_string(id) + " " + std::to_string(g_versao);
	s_mapiterator* iter = mapit_geteachpc();
	for (auto* sd = reinterpret_cast<map_session_data*>(mapit_first(iter)); mapit_exists(iter); sd = reinterpret_cast<map_session_data*>(mapit_next(iter)))
		if (sd != nullptr && sd->fd > 0 && !population_engine_is_population_pc(sd->id))
			clif_displaymessage(sd->fd, line.c_str());
	mapit_free(iter);
}

// ---------------------------------------------------------------- banco

s_row row_of(const std::vector<std::pair<bool, std::string>>& r, size_t first) {
	s_row out;
	for (size_t k = 0; k < NF; ++k) {
		out.has[k] = r[first + k].first;
		out.v[k] = r[first + k].second;
		if (out.has[k] && !valid(k, out.v[k]))   // nunca devolve ao client algo que não passaria na entrada
			out.has[k] = false, out.v[k].clear();
	}
	return out;
}

/// Nome que o launcher dá: ro_<id>_<8 hex>.
bool sprite_name(const std::string& s) {
	if (s.size() < 13 || s.size() > 19 || s.compare(0, 3, "ro_") != 0 || s[s.size() - 9] != '_')
		return false;
	return s.find_first_not_of("0123456789", 3) == s.size() - 9 && s.find_first_not_of("0123456789abcdef", s.size() - 8) == std::string::npos;
}
/// View do item, se for um desenho próprio (0 = não é).
uint32 own_view(const s_row& r) {
	const uint32 v = r.has[5] ? static_cast<uint32>(std::atoi(r.v[5].c_str())) : 0;
	return g_views.count(v) ? v : 0;
}

bool load() {
	g_rows.clear();
	g_views.clear();
	g_versao = 0;
	for (const auto& r : rows("SELECT `view`, `peca`, `arquivo`, `versao`, `camada` FROM `midgard_itemedit_view`", 5)) {
		const uint32 view = static_cast<uint32>(std::strtoul(r[0].second.c_str(), nullptr, 10));
		if (view < VIEW_MIN || view > VIEW_MAX || !sprite_name(r[2].second))
			continue;
		s_view v;
		v.peca = peca_ok(r[1].second) ? r[1].second[0] : 'h';
		v.file = r[2].second;
		v.versao = static_cast<uint32>(std::strtoul(r[3].second.c_str(), nullptr, 10));
		v.cam = cam_ok(r[4].second) ? r[4].second[0] : 'a';
		g_versao = std::max(g_versao, v.versao);
		g_views[view] = std::move(v);
	}
	for (const auto& r : rows("SELECT `item_id`, " + cols() + ", `versao`, DATE_FORMAT(`at`, '%Y-%m-%d %H:%i'), `por` FROM `midgard_itemedit_item`", 4 + static_cast<int32>(NF))) {
		s_row row = row_of(r, 1);
		row.versao = static_cast<uint32>(std::strtoul(r[1 + NF].second.c_str(), nullptr, 10));
		row.at = r[2 + NF].second;
		row.por = safe(r[3 + NF].second, 80) ? r[3 + NF].second : "";
		g_versao = std::max(g_versao, row.versao);
		g_rows[static_cast<uint32>(std::strtoul(r[0].second.c_str(), nullptr, 10))] = std::move(row);
	}
	for (const auto& r : rows("SELECT GREATEST(IFNULL(MAX(`versao`), 0), IFNULL(MAX(`op`), 0), (SELECT IFNULL(MAX(`op`), 0) FROM `midgard_mobedit_hist`),"
			" (SELECT IFNULL(MAX(`op`), 0) FROM `midgard_mobedit_attr_hist`), (SELECT IFNULL(MAX(`op`), 0) FROM `midgard_mobedit_extra_hist`),"
			" (SELECT IFNULL(MAX(`op`), 0) FROM `midgard_mobedit_luta_hist`))"
			" FROM `midgard_itemedit_hist`", 1))
		g_versao = std::max(g_versao, static_cast<uint32>(std::strtoul(r[0].second.c_str(), nullptr, 10)));
	return true;
}

/// Número do salvamento que começa agora: o mesmo no histórico do item e no dos drops (#942), para o Desfazer saber qual é o último.
uint32 next_op() {
	banco_changed();   // toda edição de item, drop ou monstro pede um número aqui (#1310)
	return g_versao + 1;
}

/// Guarda o estado atual (ou "original", se o item nunca foi editado) no histórico.
bool snapshot(uint32 id, uint32 op) {
	const auto it = g_rows.find(id);
	const s_row empty;
	const s_row& r = it != g_rows.end() ? it->second : empty;
	std::string sql = "INSERT INTO `midgard_itemedit_hist` (`item_id`, `versao`, " + cols() + ", `f`, `fc`, `op`, `por`, `at`) VALUES ("
		+ std::to_string(id) + "," + std::to_string(r.versao);
	for (size_t k = 0; k < NF; ++k)
		sql += "," + sqlv(r.has[k], r.v[k]);
	const uint32 view = own_view(r);   // #941: o arquivo que o View próprio usava nesta versão (o número não muda na troca)
	sql += "," + sqlv(view != 0, view ? g_views[view].file : "") + "," + sqlv(view != 0, view ? std::string(1, g_views[view].cam) : "");
	sql += "," + std::to_string(op) + ",'" + r.por + "'," + (r.at.empty() ? "UTC_TIMESTAMP()" : "'" + r.at + ":00'") + ")";
	if (!run(sql))
		return false;
	// histórico limitado por item
	return run("DELETE FROM `midgard_itemedit_hist` WHERE `item_id` = " + std::to_string(id) + " AND `hid` NOT IN (SELECT `hid` FROM (SELECT `hid` FROM"
		" `midgard_itemedit_hist` WHERE `item_id` = " + std::to_string(id) + " ORDER BY `hid` DESC LIMIT " + std::to_string(HIST_MAX) + ") AS t)");
}

/// Grava o estado novo do item, aplica e avisa os clients.
bool write(uint32 id, s_row row, map_session_data* sd) {
	row.versao = ++g_versao;
	row.por = sd != nullptr ? pct(sd->status.name) : "";
	std::string sql = "INSERT INTO `midgard_itemedit_item` (`item_id`, " + cols() + ", `versao`, `por`, `at`) VALUES (" + std::to_string(id);
	for (size_t k = 0; k < NF; ++k)
		sql += "," + sqlv(row.has[k], row.v[k]);
	sql += "," + std::to_string(row.versao) + ",'" + row.por + "',UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE";
	for (size_t k = 0; k < NF; ++k)
		sql += " `" + std::string(KEYS[k]) + "` = VALUES(`" + KEYS[k] + "`),";
	sql += " `versao` = VALUES(`versao`), `por` = VALUES(`por`), `at` = VALUES(`at`)";
	if (!run(sql))
		return false;
	for (const auto& r : rows("SELECT DATE_FORMAT(UTC_TIMESTAMP(), '%Y-%m-%d %H:%i')", 1))
		row.at = r[0].second;
	g_rows[id] = row;
	const bool look = apply_look(id, &g_rows[id]);
	if (look)
		refresh_wearers(id);
	if (apply_scripts(id, &g_rows[id]))
		refresh_bonus(id);
	if (apply_data(id, &g_rows[id]))
		refresh_holders(id);
	if (look)
		armario_desenhos();   // #1329: depois do lugar novo e antes do aviso, para o client reler a coleção já certa
	broadcast(id);
	return true;
}

// ---------------------------------------------------------------- desenho próprio (#941, DEC-38)

/// Tira o token "sp=<h|r|a|e>.<arquivo>.<view|0>[.<a|f|t>]" do pedido; o resto continua em `in`. "" = ok; senão o erro.
std::string take_sprite(std::istringstream& in, s_sprite& sp) {
	std::string tok, rest, err;
	while (in >> tok) {
		if (tok.compare(0, 3, "sp=") != 0) {
			rest += tok + " ";
			continue;
		}
		std::istringstream p(tok.substr(3));
		std::string peca, view, cam;
		if (!std::getline(p, peca, '.') || !std::getline(p, sp.file, '.') || !std::getline(p, view, '.') || !peca_ok(peca)
				|| !sprite_name(sp.file) || !number(view, 0, VIEW_MAX) || (std::getline(p, cam) && !cam_ok(cam))) {
			err = "Desenho inválido.";
			continue;
		}
		sp.on = true;
		sp.peca = peca[0];
		sp.cam = cam.empty() ? 0 : cam[0];
		sp.view = static_cast<uint32>(std::atoi(view.c_str()));
		const auto v = g_views.find(sp.view);
		if (sp.view && v == g_views.end())
			err = "O View " + view + " não é de um desenho próprio.";
		else if (sp.view && v->second.peca != sp.peca)
			err = "O View " + view + " é de " + peca_nome(v->second.peca) + ".";
	}
	in.clear();
	in.str(rest);
	return err;
}
bool save_view(uint32 view, char peca, const std::string& file, char cam, map_session_data* sd) {
	s_view v;
	v.peca = peca;
	v.file = file;
	v.cam = cam;
	v.versao = ++g_versao;
	const std::string por = sd != nullptr ? pct(sd->status.name) : "";
	if (!run("INSERT INTO `midgard_itemedit_view` (`view`, `peca`, `arquivo`, `camada`, `versao`, `por`, `at`) VALUES (" + std::to_string(view) + ",'" + peca + "','"
			+ file + "','" + cam + "'," + std::to_string(v.versao) + ",'" + por + "',UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE `peca` = VALUES(`peca`),"
			" `arquivo` = VALUES(`arquivo`), `camada` = VALUES(`camada`), `versao` = VALUES(`versao`), `por` = VALUES(`por`), `at` = VALUES(`at`)"))
		return false;
	g_views[view] = std::move(v);
	return true;
}
/// Grava o desenho (View novo ou o arquivo do que já existe) e aponta o item para ele. "" = ok; senão o erro.
std::string put_sprite(const s_sprite& sp, map_session_data* sd, s_row& row) {
	if (!sp.on)
		return "";
	uint32 view = sp.view;
	if (!view) {
		view = g_views.empty() ? VIEW_FIRST : std::max(VIEW_FIRST, g_views.rbegin()->first + 1);
		if (view > VIEW_MAX)
			for (view = VIEW_MIN; view <= VIEW_MAX && g_views.count(view);)
				++view;
		if (view > VIEW_MAX)
			return "A faixa de Views dos desenhos próprios acabou.";
	}
	const auto cur = g_views.find(view);
	const char cam = sp.cam ? sp.cam : cur != g_views.end() ? cur->second.cam : 'a';   // trocar o arquivo sem dizer a camada mantém a do desenho
	if ((cur == g_views.end() || cur->second.file != sp.file || cur->second.cam != cam) && !save_view(view, sp.peca, sp.file, cam, sd))
		return "Não consegui gravar; veja o log do servidor.";
	row.has[5] = true;
	row.v[5] = std::to_string(view);
	return "";
}
/// Desfazer e Voltar a esta versão: o View próprio volta ao arquivo e à camada que usava naquela versão.
bool back_sprite(const s_row& row, const std::string& file, const std::string& fc, map_session_data* sd) {
	const uint32 view = own_view(row);
	if (!view || !sprite_name(file))
		return true;
	const s_view v = g_views[view];
	const char cam = cam_ok(fc) ? fc[0] : 'a';
	return (v.file == file && v.cam == cam) || save_view(view, v.peca, file, cam, sd);
}

// ---------------------------------------------------------------- itens criados (#940, DEC-37)
//
// O item criado mora em midgard_itemedit_novo (estado, base, tipo, AegisName; os campos do rascunho em `rasc`) e, depois de
// criado, os campos vivem em midgard_itemedit_item como os de qualquer item editado: since, histórico e desfazer valem igual.
// Na memória ele é um item_data novo feito do modelo (o item_db original da base ou o do tipo), e os campos vão por cima
// pelos mesmos apply_look/apply_scripts/apply_data. Refeito no boot e dentro do itemdb_reload (itemedit_created).

constexpr uint32 NEW_MIN = 2900000, NEW_MAX = 2999999;   // faixa reservada (DEC-37)
constexpr uint32 NEW_FIRST = 2912345;   // 1º ID dado: mais fácil de ler que 2900000 (pedido do usuário)
enum e_novo : uint8 { NV_RASC = 0, NV_ATIVO = 1, NV_OFF = 2, NV_FORA = 3 };
struct s_novo {
	uint8 st = NV_RASC;
	uint32 base = 0;
	std::string kind, aegis;
	s_row rasc;   // campos do rascunho (só no estado 0)
	std::string at, por;
};
std::map<uint32, s_novo> g_novos;
constexpr const char* KINDS[] = { "usavel", "etc", "carta", "arma", "armadura", "costume", "shadow", "caixa" };

bool kind_ok(const std::string& k) { return std::find(std::begin(KINDS), std::end(KINDS), k) != std::end(KINDS); }
std::string kind_of(const item_data& d) {
	switch (d.type) {
		case IT_WEAPON: return "arma";
		case IT_ARMOR: return (d.equip & EQP_COSTUME) ? "costume" : "armadura";
		case IT_SHADOWGEAR: return "shadow";
		case IT_CARD: return "carta";
		case IT_ETC: case IT_PETEGG: case IT_PETARMOR: case IT_AMMO: return "etc";
		default: return "usavel";
	}
}
const s_novo* created(uint32 id) {
	const auto it = g_novos.find(id);
	return it != g_novos.end() && (it->second.st == NV_ATIVO || it->second.st == NV_OFF) ? &it->second : nullptr;
}
s_novo* draft_of(uint32 id) {
	const auto it = g_novos.find(id);
	return it != g_novos.end() && it->second.st == NV_RASC ? &it->second : nullptr;
}

/// Script que faz o item abrir a própria lista do módulo `caixas`.
std::string box_text(uint32 id) { return "caixas_abrir \"" + std::to_string(id) + "\", " + std::to_string(id) + ";"; }
bool opens_own_list(uint32 id) {
	const auto r = g_rows.find(id);
	return r != g_rows.end() && r->second.has[K_SCRIPT] && unpct(r->second.v[K_SCRIPT]) == box_text(id);
}

/// item_data novo do modelo: a base como veio do item_db (sem as correções do editor nem os scripts) ou o modelo do tipo.
std::shared_ptr<item_data> make_item(uint32 id, const s_novo& n) {
	auto d = std::make_shared<item_data>();
	g_market.erase(id);   // refeito: o preço e o tipo da carta voltam pelos Dados do item
	g_card_type.erase(id);
	const std::shared_ptr<item_data> b = n.base ? item_db.find(n.base) : nullptr;
	if (b != nullptr) {
		*d = *b;
		d->nameid = id;   // antes do write_data: o preço do Mercado é guardado pelo ID
		d->script = d->equip_script = d->unequip_script = nullptr;   // cada item_data é dono dos seus; os daqui vêm dos campos
		d->combos.clear();
		if (const auto l = g_look0.find(n.base); l != g_look0.end())
			d->look = l->second;
		if (const auto o = g_data0.find(n.base); o != g_data0.end())
			write_data(*d, o->second);
	} else {
		if (n.base)
			ShowWarning("Midgard: editor de itens, a base %u do item criado %u sumiu do item_db; usa o modelo de %s.\n", n.base, id, n.kind.c_str());
		const std::string& k = n.kind;
		const bool arma = k == "arma", armad = k == "armadura", cost = k == "costume", shad = k == "shadow", carta = k == "carta";
		d->type = arma ? IT_WEAPON : armad || cost ? IT_ARMOR : shad ? IT_SHADOWGEAR : carta ? IT_CARD : k == "etc" ? IT_ETC : IT_USABLE;
		d->subtype = arma ? static_cast<uint8>(W_DAGGER) : 0;
		d->equip = arma ? EQP_HAND_R : armad || carta ? EQP_ARMOR : cost ? EQP_COSTUME_HEAD_TOP : shad ? EQP_SHADOW_ARMOR : 0;
		d->weight = arma ? 500 : armad ? 300 : 10;
		d->value_buy = 20;
		d->value_sell = 10;
		d->atk = arma ? 10 : 0;
		d->def = armad ? 1 : 0;
		d->range = arma ? 1 : 0;
		d->weapon_level = arma ? 1 : 0;
		d->armor_level = armad || cost || shad ? 1 : 0;
		d->elvmax = MAX_LEVEL;
		d->class_base[0] = d->class_base[1] = d->class_base[2] = UINT64_MAX;
		d->class_upper = ITEMJ_ALL;
		d->sex = SEX_BOTH;
		d->flag.no_refine = !(arma || armad || shad);
		d->flag.dropEffect = DROPEFFECT_NONE;
		d->gm_lv_trade_override = 100;
		d->item_usage.override = 100;
		d->delay.sc = SC_NONE;
	}
	std::memset(d->mob, 0, sizeof(d->mob));
	d->maxchance = 0;
	d->nameid = id;
	d->name = n.aegis;
	d->ename = n.aegis;
	d->flag.available = true;
	return d;
}
void put_item(uint32 id, const s_novo& n) {
	const std::shared_ptr<item_data> d = make_item(id, n);
	// direto no mapa: o put do item_db esticaria o cache dele até 2,9 milhões de lugares (o find cai no mapa acima do cache)
	item_db.TypesafeYamlDatabase<t_itemid, item_data>::put(id, d);
	item_db.midgard_name(d, true);
}
/// Item recém-posto no item_db: esquece os "originais" guardados do anterior e põe os campos por cima.
void apply_created(uint32 id) {
	g_look0.erase(id);
	g_data0.erase(id);
	g_code0.erase(id);   // o modelo não tem script e o compilado anterior morreu com o item_data anterior
	const auto r = g_rows.find(id);
	if (r == g_rows.end())
		return;
	apply_look(id, &r->second);
	apply_scripts(id, &r->second);
	apply_data(id, &r->second);
}
int32 build_created() {
	int32 c = 0;
	for (const auto& [id, n] : g_novos)
		if (created(id) != nullptr && item_db.find(id) == nullptr) {
			put_item(id, n);
			apply_created(id);
			++c;
		}
	return c;
}

/// Campos "k=v k=v" (o mesmo formato do set). ae = AegisName, só quando `ae` não é nulo. "" = ok; senão o erro.
std::string parse_fields(std::istringstream& in, s_row& row, std::string* ae) {
	std::string tok;
	while (in >> tok) {
		const bool clear = tok[0] == '-';
		const size_t eq = tok.find('=');
		const std::string key = clear ? tok.substr(1) : tok.substr(0, eq);
		if (!clear && eq == std::string::npos)
			return "Campo desconhecido: " + jstr(key);
		const std::string v = clear ? "" : tok.substr(eq + 1);
		if (ae != nullptr && key == "ae") {
			if (v.size() > 49 || v.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_") != std::string::npos)
				return "AegisName inválido (letras, números e _, até 49).";
			*ae = v;
			continue;
		}
		size_t k = NF;
		for (size_t j = 0; j < NF; ++j)
			if (key == KEYS[j])
				k = j;
		if (k == NF)
			return "Campo desconhecido: " + jstr(key);
		if (clear) {
			row.has[k] = false;
			row.v[k].clear();
			continue;
		}
		std::vector<std::pair<size_t, int64>> dl;
		if (!valid(k, v) || (k == K_DATA && !parse_data(v, dl)))
			return std::string("Valor inválido ou longo demais no campo ") + KEYS[k] + ".";
		row.has[k] = true;
		row.v[k] = v;
	}
	return "";
}
std::string fields_text(const s_row& r) {
	std::string o;
	for (size_t k = 0; k < NF; ++k)
		if (r.has[k])
			o += (o.empty() ? "" : " ") + std::string(KEYS[k]) + "=" + r.v[k];
	return o;
}

bool load_novos() {
	g_novos.clear();
	for (const auto& r : rows("SELECT `item_id`, `estado`, `base`, `tipo`, `aegis`, `rasc`, DATE_FORMAT(`at`, '%Y-%m-%d %H:%i'), `por` FROM `midgard_itemedit_novo`", 8)) {
		const uint32 id = static_cast<uint32>(std::strtoul(r[0].second.c_str(), nullptr, 10));
		s_novo n;
		n.st = static_cast<uint8>(std::min(3, std::atoi(r[1].second.c_str())));
		n.base = static_cast<uint32>(std::strtoul(r[2].second.c_str(), nullptr, 10));
		n.kind = kind_ok(r[3].second) ? r[3].second : "etc";
		n.aegis = r[4].second;
		std::istringstream in(r[5].second);
		if (n.st == NV_RASC && !parse_fields(in, n.rasc, nullptr).empty())
			ShowWarning("Midgard: editor de itens, rascunho %u com campo inválido no banco.\n", id);
		n.at = r[6].second;
		n.por = safe(r[7].second, 80) ? r[7].second : "";
		if (id >= NEW_MIN && id <= NEW_MAX)
			g_novos[id] = std::move(n);
	}
	return true;
}
bool save_novo(uint32 id, s_novo& n, map_session_data* sd) {
	if (sd != nullptr)
		n.por = pct(sd->status.name);
	const std::string text = n.st == NV_RASC ? "'" + fields_text(n.rasc) + "'" : std::string("NULL");
	if (!run("INSERT INTO `midgard_itemedit_novo` (`item_id`, `estado`, `base`, `tipo`, `aegis`, `rasc`, `por`, `at`) VALUES (" + std::to_string(id)
			+ "," + std::to_string(n.st) + "," + std::to_string(n.base) + ",'" + n.kind + "','" + n.aegis + "'," + text + ",'" + n.por + "',UTC_TIMESTAMP())"
			" ON DUPLICATE KEY UPDATE `estado` = VALUES(`estado`), `base` = VALUES(`base`), `tipo` = VALUES(`tipo`), `aegis` = VALUES(`aegis`),"
			" `rasc` = VALUES(`rasc`), `por` = VALUES(`por`), `at` = VALUES(`at`)"))
		return false;
	for (const auto& r : rows("SELECT DATE_FORMAT(UTC_TIMESTAMP(), '%Y-%m-%d %H:%i')", 1))
		n.at = r[0].second;
	return true;
}

std::string data_text(const s_dvals& v) {
	std::string o;
	for (size_t i = 0; i < ND; ++i)
		o += std::string(i ? "_" : "") + DFIELDS[i].key + "." + std::to_string(v[i]);
	return o;
}
std::string novo_json(uint32 id) {
	const auto it = g_novos.find(id);
	if (it == g_novos.end())
		return "";
	return ",\"novo\":{\"st\":" + std::to_string(it->second.st) + ",\"base\":" + std::to_string(it->second.base) + ",\"k\":" + jstr(it->second.kind)
		+ ",\"aegis\":" + jstr(it->second.aegis) + "}";
}
/// Campos do since: os do item e, se foi criado aqui, o estado (z) e os Dados completos (k) para o client criar a entrada.
std::string since_json(uint32 id, const s_row& r) {
	std::string o = fields_json(r, false);
	const auto it = g_novos.find(id);
	if (it == g_novos.end() || it->second.st == NV_RASC)
		return o;
	o.pop_back();
	o += (o.size() > 1 ? ",\"z\":" : "\"z\":") + std::to_string(it->second.st);
	const std::shared_ptr<item_data> d = item_db.find(id);
	if (d != nullptr && it->second.st != NV_FORA)
		o += ",\"k\":\"" + data_text(read_data(*d)) + "\"";
	return o + "}";
}
/// Desenho próprio de um View para a ficha: [view,"peça","arquivo",quantos itens e rascunhos usam,"camada"]. "" = não é próprio.
std::string view_json(uint32 view) {
	const auto v = g_views.find(view);
	if (v == g_views.end())
		return "";
	const std::string sv = std::to_string(view);
	int32 n = 0;
	for (const auto& [id, r] : g_rows)
		n += r.has[5] && r.v[5] == sv;
	for (const auto& [id, nv] : g_novos)
		n += nv.st == NV_RASC && nv.rasc.has[5] && nv.rasc.v[5] == sv;
	return ",\"vw\":[" + sv + ",\"" + v->second.peca + "\",\"" + v->second.file + "\"," + std::to_string(n) + ",\"" + v->second.cam + "\"]";
}
/// Nomes ro_<id>_* em uso por qualquer item, versão do histórico, rascunho ou desenho próprio (Limpar versões antigas, #941).
/// false = a consulta falhou: não dá para saber.
bool in_use(uint32 id, std::set<std::string>& out) {
	const std::string pre = "ro_" + std::to_string(id) + "_";
	auto add = [&](const std::string& s) { if (s.compare(0, pre.size(), pre) == 0 && sprite_name(s)) out.insert(s); };
	auto add_row = [&](const s_row& r) { if (r.has[2]) add(r.v[2]); if (r.has[3]) add(r.v[3]); };
	for (const auto& [rid, r] : g_rows)
		add_row(r);
	for (const auto& [nid, n] : g_novos)
		add_row(n.rasc);
	for (const auto& [view, v] : g_views)
		add(v.file);
	const std::string like = " LIKE '" + pre + "%'";
	const auto h = rows("SELECT '-', NULL, NULL UNION ALL SELECT `i`, `a`, `f` FROM `midgard_itemedit_hist` WHERE `i`" + like + " OR `a`" + like + " OR `f`" + like, 3);
	for (const auto& r : h)
		for (const auto& c : r)
			if (c.first)
				add(c.second);
	return !h.empty();
}
/// Ficha do rascunho, no mesmo formato da ficha de um item do jogo (o item ainda não existe no item_db).
std::string draft_ficha(uint32 id) {
	const s_novo* n = draft_of(id);
	if (n == nullptr)
		return "err|Esse rascunho não existe mais.";
	const std::shared_ptr<item_data> d = make_item(id, *n);
	const s_dvals dt0 = read_data(*d);
	s_dvals dt = dt0;
	std::vector<std::pair<size_t, int64>> list;
	if (n->rasc.has[K_DATA] && parse_data(n->rasc.v[K_DATA], list))
		for (const auto& [i, v] : list)
			dt[i] = v;
	return "ok|{\"id\":" + std::to_string(id) + ",\"aegis\":" + jstr(n->aegis) + ",\"nome\":\"\",\"tipo\":" + std::to_string(dt[0])
		+ ",\"sub\":" + std::to_string(dt[1]) + ",\"loc\":" + std::to_string(dt[2])
		+ ",\"look\":" + (n->rasc.has[5] ? n->rasc.v[5] : std::to_string(d->look)) + ",\"look0\":" + std::to_string(d->look)
		+ ",\"ed\":" + fields_json(n->rasc) + ",\"h\":0,\"src\":{\"s\":\"\",\"e\":\"\",\"u\":\"\"},\"cb\":[]"
		+ ",\"dt\":" + data_json(dt) + ",\"dt0\":" + data_json(dt0) + ",\"v\":0,\"at\":" + jstr(n->at) + ",\"por\":" + jstr(n->por)
		+ view_json(n->rasc.has[5] ? static_cast<uint32>(std::atoi(n->rasc.v[5].c_str())) : d->look) + novo_json(id) + "}";
}

bool aegis_taken(uint32 id, const std::string& a) {
	const std::shared_ptr<item_data> d = item_db.search_aegisname(a.c_str());
	if (d != nullptr && d->nameid != id)
		return true;
	for (const auto& [oid, n] : g_novos)
		if (oid != id && n.st != NV_FORA && strcasecmp(n.aegis.c_str(), a.c_str()) == 0)
			return true;
	return false;
}
/// AegisName a partir do nome ("Elmo do Dragão" -> "Elmo_do_Drago"), único.
std::string make_aegis(uint32 id, const std::string& encoded) {
	std::string a;
	for (const char c : unpct(encoded)) {
		if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9'))
			a += c;
		else if ((c == ' ' || c == '_' || c == '-') && !a.empty() && a.back() != '_')
			a += '_';
		if (a.size() >= 40)
			break;
	}
	while (!a.empty() && a.back() == '_')
		a.pop_back();
	if (a.empty() || (a[0] >= '0' && a[0] <= '9'))
		a = "Item_" + a;
	if (aegis_taken(id, a))
		a += "_" + std::to_string(id);
	return a;
}

/// Cópias do item no jogo: tabelas de itens do banco (mochila, carrinho, Kafra com as páginas, clã, correio, leilão; também como
/// carta de outro item), os textos que guardam itens (Mercado e Lixeira no mod_store, caixas no midgard_box) e a mochila, o carrinho e
/// a Kafra dos jogadores online (o que ainda não foi gravado; vale o maior dos dois). false = uma consulta falhou: não dá para saber.
bool copies(uint32 id, std::vector<std::pair<std::string, int64>>& out) {
	std::map<std::string, int64> db, mem;
	const std::string sid = std::to_string(id);
	std::vector<std::string> tables;
	for (const auto& r : rows("SELECT `table_name` FROM `information_schema`.`columns` WHERE `table_schema` = DATABASE() AND `column_name` = 'card0'"
			" AND `table_name` NOT LIKE '%log%' ORDER BY `table_name`", 1))
		tables.push_back(r[0].second);
	if (tables.empty())
		return false;
	auto count_sql = [&](const std::string& sql, const std::string& label) {
		const auto r = rows(sql, 1);
		if (r.empty())
			return false;
		db[label] += std::atoll(r[0][0].second.c_str());
		return true;
	};
	mod_store::midgard_flush();
	const std::string word = " REGEXP '(^|[^0-9])" + sid + "([^0-9]|$)'";
	// a. anúncios, o. ordens de compra, d. entregas no Armazém (h. é só o histórico)
	if (!count_sql("SELECT COUNT(*) FROM `mod_store` WHERE `mod_name` = 'mercado-central' AND (`path` LIKE 'a.%' OR `path` LIKE 'o.%' OR `path` LIKE 'd.%')"
			" AND `str`" + word, "Mercado")
		|| !count_sql("SELECT COUNT(*) FROM `mod_store` WHERE `mod_name` = 'recycle-bin' AND `str`" + word, "Lixeira")
		|| !count_sql("SELECT COUNT(*) FROM `midgard_box` WHERE `items`" + word, "caixas"))
		return false;
	for (const std::string& tb : tables) {
		const std::string label = tb == "inventory" ? "mochila" : tb == "cart_inventory" ? "carrinho" : tb.rfind("storage", 0) == 0 ? "Kafra"
			: tb == "guild_storage" ? "armazém do clã" : tb == "mail_attachments" ? "correio" : tb == "auction" ? "leilão" : tb;
		if (!count_sql("SELECT COUNT(*) FROM `" + tb + "` WHERE `nameid` = " + sid + " OR `card0` = " + sid + " OR `card1` = " + sid
				+ " OR `card2` = " + sid + " OR `card3` = " + sid, label))
			return false;
	}
	auto count = [&](const struct item* list, int32 max, const char* label) {
		for (int32 i = 0; i < max; ++i) {
			bool hit = list[i].nameid == id;
			for (int32 c = 0; c < MAX_SLOTS && !hit; ++c)
				hit = list[i].nameid != 0 && list[i].card[c] == id;
			if (hit)
				++mem[label];
		}
	};
	s_mapiterator* iter = mapit_geteachpc();
	for (auto* p = reinterpret_cast<map_session_data*>(mapit_first(iter)); mapit_exists(iter); p = reinterpret_cast<map_session_data*>(mapit_next(iter))) {
		if (p == nullptr || population_engine_is_population_pc(p->id))
			continue;
		count(p->inventory.u.items_inventory, MAX_INVENTORY, "mochila");
		count(p->cart.u.items_cart, MAX_CART, "carrinho");
		count(p->storage.u.items_storage, MAX_STORAGE, "Kafra");
	}
	mapit_free(iter);
	out.clear();
	for (auto& [label, n] : mem)
		db[label] = std::max(db[label], n);
	for (const auto& [label, n] : db)
		if (n > 0)
			out.emplace_back(label, n);
	return true;
}

std::string ficha(uint32 id);   // mais abaixo

/// Verbos dos itens criados. "" = não é um deles.
std::string novo_verb(map_session_data* sd, const std::string& verb, std::istringstream& in) {
	constexpr const char* FAIL = "err|Não consegui gravar; veja o log do servidor.";
	if (verb == "novos") {
		std::string d;
		for (const auto& [id, n] : g_novos) {
			if (n.st == NV_FORA)
				continue;
			const auto r = g_rows.find(id);
			const s_row* row = n.st == NV_RASC ? &n.rasc : r != g_rows.end() ? &r->second : nullptr;
			d += (d.empty() ? "[" : ",[") + std::to_string(id) + "," + std::to_string(n.st) + "," + jstr(n.kind) + "," + std::to_string(n.base) + "," + jstr(n.aegis)
				+ ",\"" + (row != nullptr && row->has[0] ? row->v[0] : "") + "\"";
			if (n.st == NV_RASC) {   // o since não leva rascunho: ícone e Dados para a lista da janela
				const std::shared_ptr<item_data> m = make_item(id, n);
				s_dvals dt = read_data(*m);
				std::vector<std::pair<size_t, int64>> list;
				if (n.rasc.has[K_DATA] && parse_data(n.rasc.v[K_DATA], list))
					for (const auto& [i, v] : list)
						dt[i] = v;
				d += ",\"" + (n.rasc.has[2] ? n.rasc.v[2] : "") + "\",\"" + data_text(dt) + "\"";
			}
			d += "]";
		}
		return "ok|{\"d\":[" + d + "]}";
	}
	if (verb == "novo") {
		std::string kind;
		uint32 base = 0;
		if (!(in >> kind >> base))
			return "err|Pedido inválido.";
		s_novo n;
		n.kind = kind;
		if (base) {
			const std::shared_ptr<item_data> b = item_db.find(base);
			if (b == nullptr)
				return "err|O item " + std::to_string(base) + " não existe no servidor.";
			n.base = base;
			if (const s_novo* from = created(base))   // cópia de item criado: parte do mesmo modelo dele
				n.base = from->base, n.kind = from->kind;
			else if (!kind_ok(kind))
				n.kind = kind_of(*b);
			if (opens_own_list(base))   // cópia de caixa, criada ou assumida: outra caixa, com a lista dela
				n.kind = "caixa";
			const auto r = g_rows.find(base);
			if (r != g_rows.end())
				n.rasc = r->second;
			if (n.rasc.has[K_DATA]) {   // a cópia não vai para o Mercado sozinha (#1072)
				std::string& x = n.rasc.v[K_DATA];
				for (size_t p = 0; p < x.size();) {
					size_t e = x.find('_', p);
					e = e == std::string::npos ? x.size() : e + 1;
					if (x.compare(p, 3, "mk.") == 0)
						x.erase(p, e - p);
					else
						p = e;
				}
				if (!x.empty() && x.back() == '_')
					x.pop_back();
				n.rasc.has[K_DATA] = !x.empty();
			}
			if (!n.rasc.has[5] && b->look > 0 && b->look <= 65535) {   // View sempre explícito: o client não conhece o da base
				n.rasc.has[5] = true;
				n.rasc.v[5] = std::to_string(b->look);
			}
			// scripts: o texto (editado ou o do item_db) vira campo do rascunho; compilado é de cada item_data
			const auto src = g_src.find(base);
			for (size_t j = 0; j < 3; ++j)
				if (!n.rasc.has[K_SCRIPT + j] && src != g_src.end() && !src->second[j].empty()) {
					n.rasc.v[K_SCRIPT + j] = pct(src->second[j]);
					n.rasc.has[K_SCRIPT + j] = valid(K_SCRIPT + j, n.rasc.v[K_SCRIPT + j]);
				}
		} else if (!kind_ok(kind))
			return "err|Tipo desconhecido.";
		n.rasc.versao = 0;
		const std::string e = parse_fields(in, n.rasc, &n.aegis);   // o client manda nome, descrição e recursos que o servidor não tem
		if (!e.empty())
			return "err|" + e;
		uint32 id = g_novos.empty() ? NEW_FIRST : std::max(NEW_FIRST, g_novos.rbegin()->first + 1);
		while (id <= NEW_MAX && item_db.find(id) != nullptr)
			++id;
		if (id > NEW_MAX)
			return "err|A faixa de IDs dos itens criados acabou.";
		if (n.kind == "caixa") {   // #943: abre a lista dela mesma (também na cópia de outra caixa)
			n.rasc.has[K_SCRIPT] = true;
			n.rasc.v[K_SCRIPT] = pct(box_text(id));
		}
		if (!n.aegis.empty() && aegis_taken(id, n.aegis))
			return "err|Já existe um item com o AegisName " + n.aegis + ".";
		if (!save_novo(id, n, sd))
			return FAIL;
		g_novos[id] = std::move(n);
		return draft_ficha(id);
	}
	const bool draft_verb = verb == "rasc" || verb == "criar" || verb == "rascdel";
	const bool item_verb = verb == "excluir" || verb == "desativar" || verb == "reativar";
	if (!draft_verb && !item_verb)
		return "";
	uint32 id = 0;
	in >> id;
	if (draft_verb) {
		s_novo* n = draft_of(id);
		if (n == nullptr)
			return "err|Esse rascunho não existe mais.";
		if (verb == "rascdel") {
			if (!run("DELETE FROM `midgard_itemedit_novo` WHERE `item_id` = " + std::to_string(id)))
				return FAIL;
			g_novos.erase(id);
			return "ok|{\"del\":1}";
		}
		if (verb == "rasc") {
			s_novo c = *n;
			s_sprite sp;
			std::string e = take_sprite(in, sp);
			if (e.empty())
				e = parse_fields(in, c.rasc, &c.aegis);
			if (!e.empty())
				return "err|" + e;
			if (!c.aegis.empty() && aegis_taken(id, c.aegis))
				return "err|Já existe um item com o AegisName " + c.aegis + ".";
			if (e = put_sprite(sp, sd, c.rasc); !e.empty())
				return "err|" + e;
			if (!save_novo(id, c, sd))
				return FAIL;
			*n = std::move(c);
			if (sp.on)
				broadcast(id);   // o desenho pode ser de um View que outros itens já usam
			return draft_ficha(id);
		}
		// criar
		if (!n->rasc.has[0] || unpct(n->rasc.v[0]).find_first_not_of(' ') == std::string::npos)
			return "err|Dê um nome ao item (aba Texto).";
		for (size_t k = K_SCRIPT; k < K_SCRIPT + 3; ++k)
			if (n->rasc.has[k]) {
				const std::string e = check_script(k, n->rasc.v[k]);
				if (!e.empty())
					return "err|" + e;
			}
		s_novo c = *n;
		if (c.aegis.empty())
			c.aegis = make_aegis(id, c.rasc.v[0]);
		else if (aegis_taken(id, c.aegis))
			return "err|Já existe um item com o AegisName " + c.aegis + ".";
		const s_row row = c.rasc;
		c.rasc = s_row{};
		c.st = NV_ATIVO;
		if (!save_novo(id, c, sd))
			return FAIL;
		*n = std::move(c);
		put_item(id, *n);
		apply_created(id);
		caixas_boxes_changed();
		return write(id, row, sd) ? ficha(id) : FAIL;
	}
	const s_novo* cur = created(id);
	if (cur == nullptr)
		return "err|Só dá para excluir ou desativar itens criados no editor.";
	s_novo n = *cur;
	const auto r = g_rows.find(id);
	const s_row row = r != g_rows.end() ? r->second : s_row{};
	if (verb != "excluir") {
		n.st = verb == "desativar" ? NV_OFF : NV_ATIVO;
		if (!save_novo(id, n, sd))
			return FAIL;
		g_novos[id] = std::move(n);
		mobedit_item_changed(id);   // #942: desativado não cai
		caixas_boxes_changed();
		mobedit_broadcast(id, g_versao);
		return write(id, row, sd) ? ficha(id) : FAIL;   // versão nova: os clients trocam o nome
	}
	std::vector<std::pair<std::string, int64>> cp;
	if (!copies(id, cp))
		return "err|Não consegui conferir as cópias do item: nada foi excluído. Veja o log do servidor.";
	if (!cp.empty()) {   // decisão do usuário (2026-12-22): com cópias, só desativa
		n.st = NV_OFF;
		if (!save_novo(id, n, sd))
			return FAIL;
		g_novos[id] = std::move(n);
		mobedit_item_changed(id);
		caixas_boxes_changed();
		mobedit_broadcast(id, g_versao);
		if (!write(id, row, sd))
			return FAIL;
		std::string f = ficha(id);
		std::string l;
		for (const auto& [label, q] : cp)
			l += (l.empty() ? "[" : ",[") + jstr(label) + "," + std::to_string(q) + "]";
		f.pop_back();
		return f + ",\"copias\":[" + l + "]}";
	}
	if (!mobedit_item_gone(id) || !caixas_item_gone(id))   // #942, #943: sai dos drops e das caixas antes de sumir
		return FAIL;
	mobedit_broadcast(id, g_versao);
	const std::shared_ptr<item_data> d = item_db.find(id);
	if (d != nullptr) {
		item_db.midgard_name(d, false);
		item_db.erase(id);
	}
	g_look0.erase(id);
	g_data0.erase(id);
	g_market.erase(id);
	g_card_type.erase(id);
	g_code0.erase(id);
	n.st = NV_FORA;
	if (!save_novo(id, n, sd))
		return FAIL;
	g_novos[id] = std::move(n);
	run("DELETE FROM `midgard_itemedit_hist` WHERE `item_id` = " + std::to_string(id));
	return write(id, s_row{}, sd) ? "ok|{\"del\":1}" : FAIL;   // a linha vazia avisa os clients (z 3) e o ID não volta
}

std::string combos_of(t_itemid id);   // #938, mais abaixo

std::string ficha(uint32 id) {
	const std::shared_ptr<item_data> data = item_db.find(id);
	if (data == nullptr)
		return "err|Item " + std::to_string(id) + " não existe no servidor.";
	const auto it = g_rows.find(id);
	const auto orig = g_look0.find(id);
	int32 hist = 0;
	for (const auto& r : rows("SELECT COUNT(*) FROM `midgard_itemedit_hist` WHERE `item_id` = " + std::to_string(id), 1))
		hist = std::atoi(r[0].second.c_str());
	std::string o = "ok|{\"id\":" + std::to_string(id) + ",\"aegis\":" + jstr(data->name) + ",\"nome\":" + jstr(data->ename)
		+ ",\"tipo\":" + std::to_string(static_cast<int32>(data->type)) + ",\"sub\":" + std::to_string(data->subtype)
		+ ",\"loc\":" + std::to_string(data->equip) + ",\"look\":" + std::to_string(data->look)
		+ ",\"look0\":" + std::to_string(orig != g_look0.end() ? orig->second : data->look)
		+ ",\"ed\":" + (it != g_rows.end() ? fields_json(it->second) : "{}") + ",\"h\":" + std::to_string(hist)
		+ ",\"src\":" + src_json(id) + ",\"cb\":" + combos_of(id)
		+ ",\"dt\":" + data_json(read_data(*data)) + ",\"dt0\":" + data_json(g_data0.count(id) ? g_data0[id] : read_data(*data))
		+ ",\"v\":" + std::to_string(it != g_rows.end() ? it->second.versao : 0) + ",\"tier\":" + std::to_string(album_tier(id));   // tier: como conta no Álbum (0 = fora dele)
	if (it != g_rows.end())
		o += ",\"at\":" + jstr(it->second.at) + ",\"por\":" + jstr(it->second.por);
	// #942: dr = drops editados, ds = os do jogo, dm = os do mapa (só leitura), dh = salvamentos de drops no histórico,
	// af = de cada 100 que caem de um monstro, quantos vêm com afixos
	o += ",\"dr\":\"" + mobedit_edits(DROPS_OF_ITEM, id) + "\",\"ds\":" + mobedit_originals(DROPS_OF_ITEM, id)
		+ ",\"dm\":" + mobedit_map_drops(id) + ",\"dh\":" + std::to_string(mobedit_ops(DROPS_OF_ITEM, id))
		+ ",\"af\":" + std::to_string(mobedit_affix_share(id));
	return o + view_json(data->look) + novo_json(id) + "}";
}

// ---------------------------------------------------------------- combos (#938)
//
// O rAthena guarda cada combinação como um s_item_combo (peças em ordem + script compilado próprio) e liga em
// item_data->combos de cada peça; o "conjunto" do YAML (várias combinações com um script) não sobra depois do load.
// O gancho no itemdb.cpp (itemedit_combo_source) guarda o texto do script e o lugar do YAML de cada combo; o editor agrupa
// por esse lugar. Conjunto nativo = gid igual ao menor id de combo do grupo; conjunto criado = gid 100000 + cid do banco.
//
// Ao mudar um conjunto: quem veste uma peça perde os combos ativos (sd->combos guarda o ponteiro do script, que pode ser
// liberado), os s_item_combo antigos saem de item_data->combos (os nativos ficam guardados para voltar) e os novos entram;
// depois pc_load_combo + status_calc_pc de novo.

constexpr uint32 CREATED_BASE = 100000;
struct s_csrc { std::string script, where; };
std::unordered_map<uint16, s_csrc> g_csrc;   // id do combo nativo -> texto do script e lugar no YAML

struct s_cgroup {
	uint32 gid = 0;
	std::string where;                                  // lugar no YAML (nativo) ou "" (criado)
	std::vector<std::shared_ptr<s_item_combo>> orig;    // combos nativos (vivos; fora das peças enquanto há edição)
	std::vector<std::shared_ptr<s_item_combo>> mine;    // combos nossos ligados nas peças agora
	// estado editado (do banco)
	uint32 cid = 0;                                     // linha do banco (0 = sem edição)
	bool has_n = false, has_p = false, has_s = false, off = false;
	std::string nome, p, s;                             // nome e script codificados; p = "a,b;c,d"
	uint32 versao = 0;
	std::string at, por;
};
std::map<uint32, s_cgroup> g_groups;
bool g_groups_built = false;
uint16 g_next_cid = 60000;

std::string combo_key(const std::vector<t_itemid>& ids) {
	std::string o;
	for (size_t i = 0; i < ids.size(); ++i)
		o += (i ? "," : "") + std::to_string(ids[i]);
	return o;
}
/// "a,b;c,d" -> combinações (cada uma em ordem, sem repetir). false se tem peça que não existe ou combinação com menos de 2.
bool parse_pieces(const std::string& p, std::vector<std::vector<t_itemid>>& out, std::string& why) {
	out.clear();
	std::stringstream all(p);
	std::string part;
	while (std::getline(all, part, ';')) {
		std::vector<t_itemid> ids;
		std::stringstream one(part);
		std::string tok;
		while (std::getline(one, tok, ',')) {
			if (tok.empty() || tok.size() > 9 || tok.find_first_not_of("0123456789") != std::string::npos) {
				why = "Peça inválida: " + tok;
				return false;
			}
			const t_itemid id = static_cast<t_itemid>(std::strtoul(tok.c_str(), nullptr, 10));
			if (item_db.find(id) == nullptr) {
				why = "O item " + tok + " não existe no servidor.";
				return false;
			}
			ids.push_back(id);
		}
		if (ids.size() < 2) {
			why = "Cada combinação precisa de pelo menos 2 peças.";
			return false;
		}
		std::sort(ids.begin(), ids.end());
		if (std::find(out.begin(), out.end(), ids) == out.end())
			out.push_back(ids);
	}
	if (out.empty() || out.size() > 64) {
		why = out.empty() ? "Nenhuma combinação." : "Combinações demais (máximo 64).";
		return false;
	}
	return true;
}
std::string pieces_of(const std::vector<std::shared_ptr<s_item_combo>>& v) {
	std::string o;
	for (const auto& c : v)
		o += (o.empty() ? "" : ";") + combo_key(c->nameid);
	return o;
}
std::string orig_script(const s_cgroup& g) {
	if (g.orig.empty())
		return "";
	const auto it = g_csrc.find(g.orig.front()->id);
	return it != g_csrc.end() ? it->second.script : "";
}

/// Monta os grupos dos combos nativos (uma vez por load do item_db).
void build_groups() {
	if (g_groups_built)
		return;
	g_groups_built = true;
	std::map<std::string, std::vector<std::shared_ptr<s_item_combo>>> by;
	for (const auto& [id, combo] : itemdb_combo) {
		const auto src = g_csrc.find(id);
		by[src != g_csrc.end() ? src->second.where : "#" + std::to_string(id)].push_back(combo);
	}
	for (auto& [where, list] : by) {
		std::sort(list.begin(), list.end(), [](const auto& a, const auto& b) { return a->id < b->id; });
		s_cgroup g;
		g.gid = list.front()->id;
		g.where = where;
		g.orig = list;
		g_groups[g.gid] = std::move(g);
	}
}

void unlink(const std::shared_ptr<s_item_combo>& c) {
	for (t_itemid id : c->nameid)
		if (const auto it = item_db.find(id); it != nullptr)
			rathena::util::vector_erase_if_exists(it->combos, c);
}
void link(const std::shared_ptr<s_item_combo>& c) {
	for (t_itemid id : c->nameid)
		if (const auto it = item_db.find(id); it != nullptr && std::find(it->combos.begin(), it->combos.end(), c) == it->combos.end())
			it->combos.push_back(c);
}

/// Quem veste alguma das peças: tira os combos ativos antes de trocar (o ponteiro do script pode morrer) e refaz depois.
std::vector<map_session_data*> combo_players(const std::set<t_itemid>& ids) {
	std::vector<map_session_data*> out;
	s_mapiterator* iter = mapit_geteachpc();
	for (auto* sd = reinterpret_cast<map_session_data*>(mapit_first(iter)); mapit_exists(iter); sd = reinterpret_cast<map_session_data*>(mapit_next(iter))) {
		if (sd == nullptr || !sd->state.active)
			continue;
		bool wears = ids.empty();
		for (int32 e = 0; e < EQI_MAX && !wears; ++e) {
			const int16 i = sd->equip_index[e];
			if (i < 0 || sd->inventory_data[i] == nullptr)
				continue;
			const item& it = sd->inventory.u.items_inventory[i];
			wears = ids.count(it.nameid) > 0;
			for (int32 c = 0; c < MAX_SLOTS && !wears; ++c)
				wears = ids.count(it.card[c]) > 0;
		}
		if (!wears)
			continue;
		sd->combos.clear();
		out.push_back(sd);
	}
	mapit_free(iter);
	return out;
}
void combo_players_done(const std::vector<map_session_data*>& list) {
	for (auto* sd : list) {
		pc_load_combo(sd);
		status_calc_pc(sd, SCO_FORCE);
	}
}

/// Liga no jogo o estado do grupo (editado, criado, desligado ou o original). true se compilou tudo.
bool apply_group(s_cgroup& g, bool refresh) {
	std::set<t_itemid> ids;
	for (const auto* v : { &g.orig, &g.mine })
		for (const auto& c : *v)
			ids.insert(c->nameid.begin(), c->nameid.end());
	std::vector<std::vector<t_itemid>> want;
	std::string why;
	const bool edited = g.cid != 0;
	if (edited && !g.off) {
		if (!parse_pieces(g.has_p ? g.p : pieces_of(g.orig), want, why)) {
			ShowWarning("Midgard: editor de itens, combo %u: %s Fica o original.\n", g.gid, why.c_str());
			want.clear();
		}
		for (const auto& w : want)
			ids.insert(w.begin(), w.end());
	}
	const auto players = refresh ? combo_players(ids) : std::vector<map_session_data*>{};
	for (const auto& c : g.mine)
		unlink(c);
	g.mine.clear();
	const std::string text = g.has_s ? unpct(g.s) : orig_script(g);
	bool ok = true;
	if (!edited) {
		for (const auto& c : g.orig)
			link(c);
	} else {
		for (const auto& c : g.orig)
			unlink(c);
		for (const auto& w : want) {
			script_code* code = nullptr;
			if (!compile(text, &code)) {
				ok = false;
				ShowWarning("Midgard: editor de itens, o script do combo %u não compila mais.\n", g.gid);
				break;
			}
			auto c = std::make_shared<s_item_combo>();
			c->nameid = w;
			c->script = code;
			c->id = g_next_cid++;
			link(c);
			g.mine.push_back(c);
		}
		if (!ok) {   // volta ao original
			for (const auto& c : g.mine)
				unlink(c);
			g.mine.clear();
			for (const auto& c : g.orig)
				link(c);
		}
	}
	combo_players_done(players);
	return ok;
}

void load_combos() {
	for (const auto& r : rows("SELECT `cid`, `chave`, `nome`, `p`, `s`, `off`, `versao`, DATE_FORMAT(`at`, '%Y-%m-%d %H:%i'), `por` FROM `midgard_itemedit_combo`", 9)) {
		const uint32 cid = static_cast<uint32>(std::strtoul(r[0].second.c_str(), nullptr, 10));
		s_cgroup* g = nullptr;
		if (r[1].first) {   // nativo: acha o grupo pela 1ª combinação original
			std::vector<std::vector<t_itemid>> key;
			std::string why;
			if (!parse_pieces(r[1].second, key, why))
				continue;
			for (auto& [gid, grp] : g_groups)
				for (const auto& c : grp.orig)
					if (c->nameid == key.front())
						g = &grp;
			if (g == nullptr) {
				ShowWarning("Midgard: editor de itens, combo editado (%s) não existe mais no item_db.\n", r[1].second.c_str());
				continue;
			}
		} else {
			s_cgroup& ng = g_groups[CREATED_BASE + cid];
			ng.gid = CREATED_BASE + cid;
			g = &ng;
		}
		g->cid = cid;
		g->has_n = r[2].first && safe(r[2].second, 600);
		g->nome = g->has_n ? r[2].second : "";
		g->has_p = r[3].first;
		g->p = r[3].second;
		g->has_s = r[4].first && safe(r[4].second, MAX_LEN[K_SCRIPT]);
		g->s = g->has_s ? r[4].second : "";
		g->off = r[5].second == "1";
		g->versao = static_cast<uint32>(std::strtoul(r[6].second.c_str(), nullptr, 10));
		g->at = r[7].second;
		g->por = safe(r[8].second, 80) ? r[8].second : "";
	}
}

int32 combo_flags(const s_cgroup& g) {
	int32 f = 0;
	if (g.cid && !g.where.empty())
		f |= 1;   // nativo editado
	if (g.where.empty())
		f |= 2;   // criado
	if (g.off)
		f |= 4;   // desligado
	return f;
}
std::string group_pieces(const s_cgroup& g) { return g.cid && g.has_p ? g.p : pieces_of(g.orig); }

std::string combos_list() {
	build_groups();
	std::string o = "ok|{\"d\":[";
	bool first = true;
	for (const auto& [gid, g] : g_groups) {
		o += (first ? "[" : ",[") + std::to_string(gid) + "," + std::to_string(combo_flags(g)) + "," + jstr(group_pieces(g)) + ","
			+ jstr(g.has_n ? g.nome : "") + "]";
		first = false;
	}
	return o + "]}";
}
std::string combo_ficha(uint32 gid) {
	build_groups();
	const auto it = g_groups.find(gid);
	if (it == g_groups.end())
		return "err|Esse combo não existe.";
	const s_cgroup& g = it->second;
	std::string o = "ok|{\"gid\":" + std::to_string(gid) + ",\"f\":" + std::to_string(combo_flags(g)) + ",\"n\":" + jstr(g.has_n ? g.nome : "")
		+ ",\"p\":" + jstr(group_pieces(g)) + ",\"p0\":" + jstr(pieces_of(g.orig)) + ",\"s\":" + jstr(g.has_s ? g.s : pct(orig_script(g)))
		+ ",\"s0\":" + jstr(pct(orig_script(g))) + ",\"v\":" + std::to_string(g.versao);
	if (g.cid)
		o += ",\"at\":" + jstr(g.at) + ",\"por\":" + jstr(g.por);
	return o + "}";
}
/// Conjuntos em que o item entra: [[gid,flags,"a,b;c,d"],...]
std::string combos_of(t_itemid id) {
	build_groups();
	const std::string me = std::to_string(id);
	std::string o = "[";
	for (const auto& [gid, g] : g_groups) {
		const std::string p = group_pieces(g);
		std::stringstream all(p);
		std::string tok;
		bool has = false;
		while (!has && std::getline(all, tok, ';')) {
			std::stringstream one(tok);
			std::string x;
			while (!has && std::getline(one, x, ','))
				has = x == me;
		}
		if (has)
			o += (o.size() > 1 ? ",[" : "[") + std::to_string(gid) + "," + std::to_string(combo_flags(g)) + "," + jstr(p) + "]";
	}
	return o + "]";
}

/// comboset <gid|0> [n=..] [p=a,b;c,d] [s=..] [off=0|1]
std::string combo_set(map_session_data* sd, uint32 gid, std::istringstream& in) {
	build_groups();
	s_cgroup draft;
	const bool create = gid == 0;
	if (!create) {
		const auto it = g_groups.find(gid);
		if (it == g_groups.end())
			return "err|Esse combo não existe.";
		draft = it->second;
	}
	std::string tok;
	while (in >> tok) {
		const size_t eq = tok.find('=');
		if (eq == std::string::npos)
			return "err|Campo desconhecido: " + jstr(tok);
		const std::string k = tok.substr(0, eq), v = tok.substr(eq + 1);
		if (k == "n") {
			if (!safe(v, 600))
				return "err|Nome inválido ou longo demais.";
			draft.has_n = !v.empty();
			draft.nome = v;
		} else if (k == "p") {
			std::vector<std::vector<t_itemid>> list;
			std::string why;
			if (!parse_pieces(v, list, why))
				return "err|" + why;
			std::string canon;
			for (const auto& l : list)
				canon += (canon.empty() ? "" : ";") + combo_key(l);
			draft.has_p = canon != pieces_of(draft.orig) || draft.where.empty();
			draft.p = canon;
		} else if (k == "s") {
			if (!safe(v, MAX_LEN[K_SCRIPT]))
				return "err|Script longo demais.";
			if (!check_script(K_SCRIPT, v).empty())
				return "err|Script do combo, linha " + std::to_string(g_err_line) + ": " + g_err_msg;
			draft.has_s = unpct(v) != orig_script(draft) || draft.where.empty();
			draft.s = v;
		} else if (k == "off") {
			draft.off = v == "1";
		} else
			return "err|Campo desconhecido: " + jstr(k);
	}
	if (create && (!draft.has_p || draft.p.empty()))
		return "err|Ponha as peças do combo.";
	const std::string sqlv_n = draft.has_n ? "'" + draft.nome + "'" : "NULL";
	const std::string sqlv_p = draft.has_p ? "'" + draft.p + "'" : "NULL";
	const std::string sqlv_s = draft.has_s ? "'" + draft.s + "'" : "NULL";
	const std::string por = sd != nullptr ? pct(sd->status.name) : "";
	draft.versao = ++g_versao;
	if (draft.cid == 0) {
		const std::string chave = create ? "NULL" : "'" + combo_key(draft.orig.front()->nameid) + "'";
		if (!run("INSERT INTO `midgard_itemedit_combo` (`chave`, `nome`, `p`, `s`, `off`, `versao`, `por`, `at`) VALUES (" + chave + "," + sqlv_n + ","
				+ sqlv_p + "," + sqlv_s + "," + (draft.off ? "1" : "0") + "," + std::to_string(draft.versao) + ",'" + por + "',UTC_TIMESTAMP())"))
			return "err|Não consegui gravar; veja o log do servidor.";
		for (const auto& r : rows("SELECT LAST_INSERT_ID()", 1))
			draft.cid = static_cast<uint32>(std::strtoul(r[0].second.c_str(), nullptr, 10));
	} else if (!run("UPDATE `midgard_itemedit_combo` SET `nome` = " + sqlv_n + ", `p` = " + sqlv_p + ", `s` = " + sqlv_s + ", `off` = "
			+ (draft.off ? "1" : "0") + ", `versao` = " + std::to_string(draft.versao) + ", `por` = '" + por + "', `at` = UTC_TIMESTAMP() WHERE `cid` = "
			+ std::to_string(draft.cid)))
		return "err|Não consegui gravar; veja o log do servidor.";
	draft.por = por;
	for (const auto& r : rows("SELECT DATE_FORMAT(UTC_TIMESTAMP(), '%Y-%m-%d %H:%i')", 1))
		draft.at = r[0].second;
	if (create) {
		draft.gid = CREATED_BASE + draft.cid;
		draft.where.clear();
	}
	s_cgroup& g = g_groups[draft.gid];
	std::vector<std::shared_ptr<s_item_combo>> mine = std::move(g.mine);
	g = draft;
	g.mine = std::move(mine);
	apply_group(g, true);
	return combo_ficha(g.gid);
}

/// combodel <gid>: criado sai de vez; nativo volta ao original.
std::string combo_del(uint32 gid) {
	build_groups();
	const auto it = g_groups.find(gid);
	if (it == g_groups.end())
		return "err|Esse combo não existe.";
	s_cgroup& g = it->second;
	if (g.cid == 0)
		return combo_ficha(gid);
	if (!run("DELETE FROM `midgard_itemedit_combo` WHERE `cid` = " + std::to_string(g.cid)))
		return "err|Não consegui apagar; veja o log do servidor.";
	++g_versao;
	g.cid = 0;
	g.has_n = g.has_p = g.has_s = g.off = false;
	g.nome.clear(); g.p.clear(); g.s.clear();
	apply_group(g, true);
	if (g.where.empty()) {
		g_groups.erase(it);
		return "ok|{\"gid\":0}";
	}
	return combo_ficha(gid);
}

/// Boot e @reloaditemdb: grupos de novo, edições do banco ligadas. Quem está no jogo refaz os combos.
void combos_reset(bool players) {
	const auto list = players ? combo_players({}) : std::vector<map_session_data*>{};   // vazio = todos (o item_db foi recriado)
	g_groups.clear();
	g_groups_built = false;
	g_next_cid = 60000;
	build_groups();
	load_combos();
	int32 n = 0;
	for (auto& [gid, g] : g_groups)
		if (g.cid && apply_group(g, false))
			++n;
	if (n)
		ShowStatus("Midgard: editor de itens com %d combo(s) editado(s) ou criado(s).\n", n);
	combo_players_done(list);
}

std::string handle(map_session_data* sd, const std::string& verb, std::istringstream& in) {
	if (verb == "since") {
		uint32 since = 0;
		in >> since;
		std::string d;
		for (const auto& [id, r] : g_rows)
			if (r.versao > since)
				d += (d.empty() ? "[" : ",[") + std::to_string(id) + "," + since_json(id, r) + "]";
		std::string w;
		for (const auto& [view, v] : g_views)
			if (v.versao > since)
				w += (w.empty() ? "[" : ",[") + std::to_string(view) + ",\"" + v.peca + "\",\"" + v.file + "\",\"" + v.cam + "\"]";
		return "ok|{\"v\":" + std::to_string(g_versao) + ",\"gm\":" + (is_gm(sd) ? "1,\"dd\":" + mobedit_items() : "0") + ",\"vw\":[" + w + "],\"d\":[" + d + "]}";
	}
	if (!is_gm(sd))
		return "err|Só GM 99 usa o editor de itens.";
	if (const std::string nv = novo_verb(sd, verb, in); !nv.empty())   // #940: rascunhos e itens criados
		return nv;
	if (verb == "list") {
		std::string d;
		for (const auto& [id, r] : g_rows)
			if (!r.empty()) {
				std::string ks;
				for (size_t k = 0; k < NF; ++k)
					if (r.has[k])
						ks += KEYS[k];
				d += (d.empty() ? "[" : ",[") + std::to_string(id) + "," + std::to_string(r.versao) + "," + jstr(r.at) + "," + jstr(r.por) + "," + jstr(ks) + "]";
			}
		return "ok|{\"d\":[" + d + "]}";
	}
	if (verb == "mercado") {   // #1072: sugestão de preço e a situação no Mercado; rascunho usa o modelo com os campos dele
		uint32 id = 0;
		in >> id;
		std::shared_ptr<item_data> d = item_db.find(id);
		if (const s_novo* n = draft_of(id); n != nullptr) {
			d = make_item(id, *n);
			s_dvals v = read_data(*d);
			std::vector<std::pair<size_t, int64>> l;
			if (n->rasc.has[K_DATA] && parse_data(n->rasc.v[K_DATA], l))
				for (const auto& [k, val] : l)
					v[k] = val;
			write_data(*d, v);
			g_market.erase(id);   // rascunho não tem preço no jogo
			g_card_type.erase(id);
		} else if (created(id) == nullptr)
			return "err|Só item criado no editor escolhe se vai ao Mercado.";
		return d == nullptr ? "err|Item desconhecido." : "ok|" + mercado_ficha(*d);
	}
	if (verb == "monstros")   // #942: todos os monstros, para o "Adicionar monstro"
		return "ok|" + mobedit_mobs();
	if (verb == "combos")   // #938: todos os conjuntos [[gid,flags,"a,b;c,d","nome"],...]
		return combos_list();
	if (verb == "combo" || verb == "comboset" || verb == "combodel") {
		uint32 gid = 0;
		in >> gid;
		if (verb == "combo")
			return combo_ficha(gid);
		if (verb == "combodel")
			return combo_del(gid);
		return combo_set(sd, gid, in);
	}
	if (verb == "uses") {   // #934: itens que usam um bônus/comando (palavra inteira), até 200
		std::string w;
		in >> w;
		if (w.empty() || w.size() > 40 || w.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_") != std::string::npos)
			return "err|Palavra inválida.";
		return uses(w, 200);
	}
	if (verb == "check") {   // #934: compila sem gravar; s=.. e=.. u=.. (codificados) -> {"e":[[campo,linha,"msg","linha"],...]}
		std::string tok, errs;
		while (in >> tok) {
			const std::string key = tok.substr(0, tok.find('='));
			size_t k = NF;
			for (size_t j = K_SCRIPT; j < K_SCRIPT + 3; ++j)
				if (key == KEYS[j])
					k = j;
			if (k == NF || tok.find('=') == std::string::npos)
				return "err|Campo desconhecido: " + jstr(key);
			const std::string v = tok.substr(tok.find('=') + 1);
			if (!valid(k, v))
				return std::string("err|Script longo demais em ") + SCRIPT_NAME[k - K_SCRIPT] + ".";
			if (!check_script(k, v).empty())
				errs += std::string(errs.empty() ? "[" : ",[") + jstr(KEYS[k]) + "," + std::to_string(g_err_line) + "," + jstr(g_err_msg) + "," + jstr(g_err_text) + "]";
		}
		return "ok|{\"e\":" + (errs.empty() ? std::string("[]") : errs + "]") + "}";
	}
	uint32 id = 0;
	if (!(in >> id) || id == 0)
		return "err|Item inválido.";
	if (verb == "usados") {   // #941: o que o launcher não pode apagar em "Limpar versões antigas"
		std::set<std::string> used;
		if (!in_use(id, used))
			return "err|Não consegui conferir o que está em uso: nada foi apagado. Veja o log do servidor.";
		std::string d;
		for (const std::string& s : used)
			d += (d.empty() ? "\"" : ",\"") + s + "\"";
		return "ok|{\"m\":[" + d + "]}";
	}
	if (draft_of(id) != nullptr) {
		if (verb == "get")
			return draft_ficha(id);
		if (verb == "hist")
			return "ok|{\"d\":[]}";
		return "err|Este item ainda é um rascunho: crie o item primeiro.";
	}
	if (verb == "get")
		return ficha(id);
	if (verb == "src") {   // #934: os três scripts de outro item (originais e, se houver, os editados)
		if (item_db.find(id) == nullptr)
			return "err|Item " + std::to_string(id) + " não existe no servidor.";
		const auto r = g_rows.find(id);
		return "ok|{\"id\":" + std::to_string(id) + ",\"src\":" + src_json(id) + ",\"ed\":" + (r != g_rows.end() ? fields_json(r->second) : "{}") + "}";
	}
	if (item_db.find(id) == nullptr)
		return "err|Item " + std::to_string(id) + " não existe no servidor.";
	if (verb == "dar") {   // botão "Pegar um": uma cópia para quem pediu, como o @item
		if (!pet_create_egg(sd, id)) {
			struct item it = {};
			it.nameid = id;
			it.identify = 1;
			const e_additem_result r = pc_additem(sd, &it, 1, LOG_TYPE_COMMAND);
			if (r != ADDITEM_SUCCESS)
				return r == ADDITEM_OVERWEIGHT ? "err|Sem peso livre para mais este item." : r == ADDITEM_OVERITEM ? "err|A mochila está cheia."
					: r == ADDITEM_OVERAMOUNT || r == ADDITEM_STACKLIMIT ? "err|Você já tem o máximo deste item." : "err|Não consegui pôr o item na mochila.";
		}
		return "ok|{\"id\":" + std::to_string(id) + "}";
	}
	if (verb == "hist") {
		std::string d;
		for (const auto& r : rows("SELECT `hid`, `versao`, DATE_FORMAT(`at`, '%Y-%m-%d %H:%i'), `por`, " + cols() + ", `f`, `fc` FROM `midgard_itemedit_hist`"
				" WHERE `item_id` = " + std::to_string(id) + " ORDER BY `hid` DESC LIMIT " + std::to_string(HIST_MAX), 6 + static_cast<int32>(NF))) {
			const s_row h = row_of(r, 4);
			std::string fj = fields_json(h);
			if (const auto& f = r[4 + NF]; f.first && sprite_name(f.second)) {   // #941: desenho próprio daquela versão
				fj.pop_back();
				const std::string& c = r[5 + NF].second;
				fj += ",\"f\":\"" + f.second + "\"" + (cam_ok(c) && c != "a" ? ",\"fc\":\"" + c + "\"" : "") + "}";   // nunca é o único campo: vem junto do View
			}
			d += (d.empty() ? "[" : ",[") + r[0].second + "," + r[1].second + "," + jstr(r[2].second) + "," + jstr(safe(r[3].second, 80) ? r[3].second : "")
				+ "," + fj + "]";
		}
		return "ok|{\"d\":[" + d + "],\"dr\":" + mobedit_hist(DROPS_OF_ITEM, id) + "}";
	}
	constexpr const char* FAIL = "err|Não consegui gravar; veja o log do servidor.";
	const uint32 op = next_op();
	const std::string por = pct(sd->status.name);
	// drops de um salvamento: a versão sobe junto e os clients refazem o que guardam deles
	auto drops_done = [&]() { g_versao = std::max(g_versao, op); mobedit_broadcast(id, g_versao); };
	const auto cur = g_rows.find(id);
	s_row row = cur != g_rows.end() ? cur->second : s_row{};
	if (verb == "set") {
		std::string tok;
		s_sprite sp;
		if (const std::string e = take_sprite(in, sp); !e.empty())
			return "err|" + e;
		bool any = sp.on, has_dr = false;
		std::string dr;
		while (in >> tok) {
			if (tok.compare(0, 3, "dr=") == 0) {   // #942: a lista inteira de drops editados (vazia = os do jogo)
				has_dr = true;
				dr = tok.substr(3);
				if (const std::string e = mobedit_check(DROPS_OF_ITEM, id, dr); !e.empty())
					return "err|" + e;
				continue;
			}
			const bool clear = tok[0] == '-';
			const std::string key = clear ? tok.substr(1) : tok.substr(0, tok.find('='));
			size_t k = NF;
			for (size_t j = 0; j < NF; ++j)
				if (key == KEYS[j])
					k = j;
			if (k == NF || (!clear && tok.find('=') == std::string::npos))
				return "err|Campo desconhecido: " + jstr(key);
			if (clear) {
				row.has[k] = false;
				row.v[k].clear();
			} else {
				const std::string v = tok.substr(tok.find('=') + 1);
				if (!valid(k, v))
					return std::string("err|Valor inválido ou longo demais no campo ") + KEYS[k] + ".";
				row.has[k] = true;
				row.v[k] = v;
			}
			any = true;
		}
		if (!any && !has_dr)
			return "err|Nada para gravar.";
		std::vector<std::pair<size_t, int64>> dl;
		if (row.has[K_DATA] && !parse_data(row.v[K_DATA], dl))
			return "err|Dados inválidos (campo ou valor fora da faixa).";
		for (size_t k = K_SCRIPT; k < K_SCRIPT + 3; ++k)   // #934: script que não compila nunca é gravado
			if (row.has[k] && (cur == g_rows.end() || !cur->second.has[k] || cur->second.v[k] != row.v[k])) {
				const std::string e = check_script(k, row.v[k]);
				if (!e.empty())
					return "err|" + e;
			}
		bool same = cur != g_rows.end();
		for (size_t k = 0; same && k < NF; ++k)
			same = row.has[k] == cur->second.has[k] && row.v[k] == cur->second.v[k];
		if (same && (!sp.on || (sp.view && own_view(row) == sp.view && g_views[sp.view].file == sp.file && (!sp.cam || g_views[sp.view].cam == sp.cam))))
			any = false;
		if (has_dr) {   // antes dos campos: se o banco recusar, nada foi gravado
			const int32 n = mobedit_set(DROPS_OF_ITEM, id, dr, op, por);
			if (n < 0)
				return FAIL;
			if (n > 0)
				drops_done();
		}
		if (!any)
			return ficha(id);
		if (!snapshot(id, op))
			return FAIL;
		if (const std::string e = put_sprite(sp, sd, row); !e.empty())
			return "err|" + e;
		return write(id, row, sd) ? ficha(id) : FAIL;
	}
	if (verb == "undo") {
		const auto last = rows("SELECT `hid`, `versao`, DATE_FORMAT(`at`, '%Y-%m-%d %H:%i'), `por`, " + cols() + ", `f`, `fc`, `op` FROM `midgard_itemedit_hist`"
			" WHERE `item_id` = " + std::to_string(id) + " ORDER BY `hid` DESC LIMIT 1", 7 + static_cast<int32>(NF));
		// #942: desfaz o último salvamento, seja da ficha, dos drops ou dos dois juntos (mesmo op)
		const uint32 op_d = mobedit_last_op(DROPS_OF_ITEM, id);
		const uint32 op_i = last.empty() ? 0 : static_cast<uint32>(std::strtoul(last[0][6 + NF].second.c_str(), nullptr, 10));
		if (last.empty() && op_d == 0)
			return "err|Nada para desfazer.";
		if (op_d > 0 && op_d >= op_i) {
			if (!mobedit_undo(DROPS_OF_ITEM, id))
				return FAIL;
			drops_done();
			if (last.empty() || op_d > op_i)
				return ficha(id);
		}
		if (!run("DELETE FROM `midgard_itemedit_hist` WHERE `hid` = " + last[0][0].second))
			return FAIL;
		const s_row prev = row_of(last[0], 4);
		return back_sprite(prev, last[0][4 + NF].second, last[0][5 + NF].second, sd) && write(id, prev, sd) ? ficha(id) : FAIL;
	}
	if (verb == "restore") {
		std::string hid;
		in >> hid;
		if (!number(hid, 1, 99999999))
			return "err|Versão inválida.";
		const auto h = rows("SELECT `hid`, `versao`, `at`, `por`, " + cols() + ", `f`, `fc` FROM `midgard_itemedit_hist` WHERE `hid` = " + hid
			+ " AND `item_id` = " + std::to_string(id), 6 + static_cast<int32>(NF));
		if (h.empty())
			return "err|Essa versão não está no histórico.";
		const s_row prev = row_of(h[0], 4);
		return snapshot(id, op) && back_sprite(prev, h[0][4 + NF].second, h[0][5 + NF].second, sd) && write(id, prev, sd) ? ficha(id) : FAIL;
	}
	if (verb == "drestore") {   // #942: os drops voltam ao que eram antes daquele salvamento
		std::string old;
		in >> old;
		if (!number(old, 1, 99999999))
			return "err|Versão inválida.";
		const int32 n = mobedit_restore(DROPS_OF_ITEM, id, static_cast<uint32>(std::atoi(old.c_str())), op, por);
		if (n < 0)
			return FAIL;
		if (n > 0)
			drops_done();
		return ficha(id);
	}
	if (verb == "histdel") {   // #983: tira uma versão do histórico; a do original do jogo (sem campos) nunca sai
		std::string hid;
		in >> hid;
		if (!number(hid, 1, 99999999))
			return "err|Versão inválida.";
		const auto h = rows("SELECT `hid`, `versao`, `at`, `por`, " + cols() + " FROM `midgard_itemedit_hist` WHERE `hid` = " + hid
			+ " AND `item_id` = " + std::to_string(id), 4 + static_cast<int32>(NF));
		if (h.empty())
			return "err|Essa versão não está no histórico.";
		if (row_of(h[0], 4).empty())
			return "err|A versão do original do jogo não pode ser excluída.";
		return run("DELETE FROM `midgard_itemedit_hist` WHERE `hid` = " + hid) ? ficha(id) : FAIL;
	}
	if (verb == "reset") {
		if (created(id) != nullptr)
			return "err|Item criado no editor não tem original do jogo: use o Histórico.";
		if (!mobedit_edits(DROPS_OF_ITEM, id).empty()) {   // #942: os drops também voltam
			if (mobedit_set(DROPS_OF_ITEM, id, "", op, por) < 0)
				return FAIL;
			drops_done();
		}
		if (cur == g_rows.end() || cur->second.empty())
			return ficha(id);
		return snapshot(id, op) && write(id, s_row{}, sd) ? ficha(id) : FAIL;
	}
	return "err|Pedido desconhecido.";
}

}  // namespace

void itemedit_init() {
	g_look0.clear();
	if (!ready())
		return;
	if (g_jogo.empty())   // no boot as caixas já aplicaram; aqui é quem reiniciou só o editor
		caixas_fora_aplica();
	load();
	load_novos();
	const int32 nc = build_created();   // #940: antes das correções (a base ainda é a do item_db)
	if (nc)
		ShowStatus("Midgard: editor de itens com %d item(ns) criado(s).\n", nc);
	int32 n = 0, ns = 0;
	for (const auto& [id, r] : g_rows) {
		if (created(id) != nullptr)
			continue;
		if (r.has[5] && apply_look(id, &r))
			++n;
		if (apply_scripts(id, &r))
			++ns;
		apply_data(id, &r);
	}
	if (!g_rows.empty())
		ShowStatus("Midgard: editor de itens com %u item(ns) corrigido(s), %d View e %d script(s) aplicado(s).\n", static_cast<uint32>(g_rows.size()), n, ns);
	combos_reset(false);   // #938
}

void itemedit_final() {
	while (!g_jogo.empty()) {   // o texto e o compilado de verdade voltam ao item, que é quem os libera
		const auto j = g_jogo.begin();
		if (const uint32 id = j->first; item_db.find(id) != nullptr)
			itemedit_base(id, nullptr);
		else {
			if (j->second.second != nullptr)
				script_free_code(j->second.second);
			g_jogo.erase(j);
		}
	}
	g_groups.clear();
	g_data0.clear();
	g_card_type.clear();
	g_rows.clear();
	g_look0.clear();
	g_novos.clear();
	g_views.clear();
}

bool itemedit_off(uint32 id) {
	const auto it = g_novos.find(id);
	return it != g_novos.end() && it->second.st == NV_OFF;
}

std::string itemedit_script(uint32 id) {
	const auto r = g_rows.find(id);
	if (r != g_rows.end() && r->second.has[K_SCRIPT])
		return unpct(r->second.v[K_SCRIPT]);
	const auto s = g_src.find(id);
	return s != g_src.end() ? s->second[0] : std::string();
}

bool itemedit_is_box(uint32 id) {
	const s_novo* n = created(id);
	return n != nullptr ? n->kind == "caixa" : opens_own_list(id);
}
std::string itemedit_scripts(uint32 id) {
	const auto r = g_rows.find(id);
	const auto s = g_src.find(id);
	std::string out;
	for (size_t j = 0; j < 2; ++j)
		out += (r != g_rows.end() && r->second.has[K_SCRIPT + j] ? unpct(r->second.v[K_SCRIPT + j]) : s != g_src.end() ? s->second[j] : std::string()) + "\n";
	return out;
}
std::string itemedit_script_original(uint32 id) {
	const auto s = g_src.find(id);
	return s != g_src.end() ? s->second[0] : std::string();
}
std::string itemedit_script_jogo(uint32 id) {
	const auto j = g_jogo.find(id);
	return j != g_jogo.end() ? j->second.first : itemedit_script_original(id);
}
std::string itemedit_base(uint32 id, const std::string* text) {
	const std::shared_ptr<item_data> data = item_db.find(id);
	if (data == nullptr)
		return "O item não existe.";
	const auto j = g_jogo.find(id);
	if (text == nullptr && j == g_jogo.end())
		return "";
	script_code* code = nullptr;
	if (text != nullptr && !compile(*text, &code))
		return "linha " + std::to_string(g_err_line) + ": " + g_err_msg;
	const auto o = g_code0.find(id);   // com edição do GM, o do jogo está guardado; o que roda é o dela
	script_code** slot = o != g_code0.end() && o->second.saved[0] ? &o->second.code[0] : slot_of(*data, 0);
	if (j == g_jogo.end())
		g_jogo[id] = { g_src[id][0], *slot };
	else if (*slot != nullptr)
		script_free_code(*slot);
	if (text != nullptr) {
		*slot = code;
		g_src[id][0] = *text;
	} else {
		*slot = j->second.second;
		g_src[id][0] = j->second.first;
		g_jogo.erase(j);
	}
	armario_script(id);
	return "";
}
bool itemedit_script_edited(uint32 id) {
	const auto r = g_rows.find(id);
	return r != g_rows.end() && r->second.has[K_SCRIPT];
}
std::string itemedit_box_script(uint32 id, bool on, map_session_data* sd) {
	std::istringstream in(std::to_string(id) + (on ? " s=" + pct(box_text(id)) : std::string(" -s")));
	const std::string out = handle(sd, "set", in);
	if (out.compare(0, 3, "ok|") != 0)
		return out.compare(0, 4, "err|") == 0 ? out.substr(4) : "Não consegui gravar o script do item.";
	caixas_jogo_changed(id);
	return "";
}
std::vector<s_own_box> itemedit_boxes() {
	std::vector<s_own_box> out;
	for (const auto& [id, n] : g_novos)
		if (n.kind == "caixa" && (n.st == NV_ATIVO || n.st == NV_OFF))
			out.push_back({ id, n.st == NV_ATIVO, false });
	for (const auto& [id, r] : g_rows)
		if (r.has[K_SCRIPT] && g_novos.count(id) == 0 && opens_own_list(id))
			out.push_back({ id, true, true });
	return out;
}

uint32 itemedit_next_op() { return next_op(); }
void itemedit_saved(uint32 op) { g_versao = std::max(g_versao, op); }

void itemedit_created() {
	build_created();   // o item_db acabou de ser recriado: os itens criados voltam antes de a mochila ser conferida
}

void itemedit_reapply() {
	// o item_db foi recriado com os originais; os itens criados já voltaram dentro do itemdb_reload (itemedit_created)
	build_created();
	// os originais guardados não são mais de nenhum item_data (o reload liberou os editados e criou outros)
	for (auto it = g_code0.begin(); it != g_code0.end();) {
		if (created(it->first) != nullptr) {
			++it;
			continue;
		}
		for (size_t j = 0; j < 3; ++j)
			if (it->second.saved[j] && it->second.code[j] != nullptr)
				script_free_code(it->second.code[j]);
		it = g_code0.erase(it);
	}
	for (const auto& [id, j] : g_jogo)   // o texto novo já veio do item_db; o compilado guardado ficou sem dono
		if (j.second != nullptr)
			script_free_code(j.second);
	g_jogo.clear();
	caixas_fora_aplica();
	for (auto it = g_look0.begin(); it != g_look0.end();)
		it = created(it->first) != nullptr ? std::next(it) : g_look0.erase(it);
	for (auto it = g_data0.begin(); it != g_data0.end();)
		it = created(it->first) != nullptr ? std::next(it) : g_data0.erase(it);
	for (auto it = g_card_type.begin(); it != g_card_type.end();)   // não mora no item_data: sem isto, o editado viraria o original
		it = created(it->first) != nullptr ? std::next(it) : g_card_type.erase(it);
	for (const auto& [id, r] : g_rows) {
		if (created(id) != nullptr)
			continue;
		if (r.has[5] && apply_look(id, &r))
			refresh_wearers(id);
		if (apply_scripts(id, &r))
			refresh_bonus(id);
		if (apply_data(id, &r))
			refresh_holders(id);
	}
	combos_reset(true);   // #938: os combos do item_db foram recriados
}

void itemedit_combo_source(uint16 id, const char* script, const char* where) {
	g_csrc[id] = { script != nullptr ? script : "", where != nullptr ? where : "" };
	g_groups_built = false;
}

void itemedit_source(uint32 nameid, int32 which, const char* text) {
	armario_script(nameid);   // o efeito dele pode ter mudado (#1719)
	if (which >= 0 && which <= 2)
		g_src[nameid][which] = text != nullptr ? text : "";
}

std::string itemedit_script_why(const std::string& text, const char* file) {
	g_capture = true;
	g_failed = false;
	g_err_line = 0;
	g_err_msg.clear();
	script_code* code = parse_script(text.c_str(), file, 1, 0);
	g_capture = false;
	if (code != nullptr)
		script_free_code(code);
	return !g_failed && code != nullptr ? "" : "Linha " + std::to_string(g_err_line) + ": " + g_err_msg;
}

void itemedit_parse_error(const char* src, const char* msg, const char* pos) {
	if (!g_capture)
		return;
	g_failed = true;
	g_err_msg = msg != nullptr ? msg : "erro";
	g_err_line = 1;
	if (src == nullptr || pos == nullptr || pos < src)
		return;
	const char* line_start = src;
	for (const char* p = src; p < pos && *p; ++p)
		if (*p == '\n') {
			++g_err_line;
			line_start = p + 1;
		}
	const char* end = std::strchr(line_start, '\n');
	g_err_text = end != nullptr ? std::string(line_start, end) : std::string(line_start);
	if (g_err_text.size() > 200)
		g_err_text.resize(200);
}

int32 itemedit_card_type(uint32 id) { return static_cast<int32>(card_type(id)); }

std::vector<s_market_item> itemedit_market() {
	std::vector<s_market_item> out;
	for (const auto& [id, n] : g_novos) {
		if (n.st != NV_ATIVO && n.st != NV_OFF)
			continue;
		const std::shared_ptr<item_data> d = item_db.find(id);
		const auto p = g_market.find(id);
		out.push_back({ id, n.st == NV_ATIVO && d != nullptr && p != g_market.end() && !d->flag.trade_restriction.trade ? p->second : 0 });
	}
	return out;
}

int32 itemedit_ui(int32 fd, map_session_data* sd, const char* message) {
	if (sd == nullptr || message == nullptr)
		return -1;
	std::istringstream in(message);
	std::string req, verb;
	in >> req >> verb;
	if (in.fail() || req.size() > 15 || req.find_first_not_of("0123456789") != std::string::npos)
		return -1;
	const std::string out = !ready() || population_engine_is_population_pc(sd->id) ? "err|Editor indisponível agora." : handle(sd, verb, in);
	if (out.compare(0, 3, "ok|") == 0)
		for (const char* w : { "set", "undo", "restore", "drestore", "reset", "criar", "excluir", "desativar", "reativar" })
			if (verb == w) {
				mercado_sync();   // #1072: preço, estado ou drops do item criado mudaram
				std::istringstream again(message);   // #1162: o script pode dar outros itens
				std::string skip;
				uint32 id = 0;
				again >> skip >> skip >> id;
				caixas_jogo_changed(id);
				break;
			}
	ui_reply(fd, req.c_str(), out);
	return 0;
}

}  // namespace midgard
