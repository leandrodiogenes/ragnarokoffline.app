// Midgard -- Ferreiro (épico 88). Ver ferreiro.hpp.
#include "ferreiro.hpp"

#include <algorithm>
#include <array>
#include <cstring>
#include <ctime>
#include <map>
#include <set>
#include <sstream>
#include <string>

#include <common/random.hpp>
#include <common/showmsg.hpp>
#include <common/sql.hpp>

#include "../clif.hpp"
#include "../itemdb.hpp"
#include "../map.hpp"
#include "../mob.hpp"
#include "../npc.hpp"
#include "../pc.hpp"
#include "../population_engine.hpp"
#include "../script.hpp"
#include "banco.hpp"
#include "caixas.hpp"
#include "craft.hpp"
#include "dungeon_premio_dados.hpp"
#include "ferreiro_dados.hpp"
#include "itemedit.hpp"
#include "midgard.hpp"
#include "npcedit.hpp"
#include "observatory.hpp"
#include "oficio_npc.hpp"
#include "stock.hpp"

namespace midgard {
namespace {

using namespace craft;

constexpr const char* MODULE = "ferreiro";
constexpr int32 ADMIN = 99, FAIXAS = 6, FORNOS_MAX = 5;
constexpr uint32 SO_CAIXAS = 2;
constexpr const char* CAIXAS_DE[SO_CAIXAS] = { "relicario", "arsenal" };   ///< de onde "só no Ferreiro" tira a peça

constexpr struct { const char* key; int32 fallback, low, high; } KEYS[] = {
	{ "npc", 1, 0, 1 },              // 1 = só perto do ferreiro
	{ "exp", 100, 10, 2000 },        // EXP de Ferreiro, em %
	{ "fornos", 3, 1, 5 },           // fornalhas no começo; mais uma no nível 30 e outra no 60
	{ "fila", 20, 1, 99 },           // lingotes por fornalha
	{ "t_comum", 10, 0, 1440 },      // minutos por lingote; 0 = na hora
	{ "t_fino", 30, 0, 1440 },
	{ "t_raro", 60, 0, 1440 },
	{ "extra", 50, 0, 1000 },        // chance de um lingote a mais, em ‰
	{ "extra_nv", 2, 0, 100 },       // e quanto ela cresce por nível
	{ "nv1", 1, 1, 100 }, { "nv2", 40, 1, 100 }, { "nv3", 70, 1, 100 }, { "nv4", 1, 1, 100 }, { "nv5", 20, 1, 100 },   // nível que cada faixa pede; a 4 é a das Provações (#1533) e a 5, a das Relíquias (#1658)
	{ "titan", 4, 0, 1000 },         // 1 Titan Core em cada N MVPs; 0 = não cai
	{ "titan_nv", 150, 1, 999 },     // nível mínimo do MVP
	{ "dung", 59871, 0, 99999999 },  // material de dungeon de quem não tem um próprio (Ashen Throne)
	{ "pes", 59870, 0, 99999999 },   // raro do Pesadelo
	// técnicas (#1700), cada uma no nível de TEC; 0 = desligada
	{ "funda", 10, 0, 79 },          // lingotes a mais por fornalha
	{ "leve", 15, 0, 100 },          // % de chance de cada matéria-prima da Alquimia voltar ao fazer uma peça
	{ "desconto", 25, 0, 90 },       // % a menos de Dust e zeny nas peças
	{ "refundir", 50, 0, 100 },      // % dos lingotes que voltam ao refundir
	{ "obra", 25, 0, 100 },          // % de chance de os Titan Cores voltarem
};
constexpr struct { const char* key; int32 nv; } TEC[] = { { "funda", 10 }, { "leve", 50 }, { "desconto", 80 }, { "refundir", 90 }, { "obra", 100 } };
int32 cfg(const std::string& key) {
	for (const auto& k : KEYS)
		if (key == k.key)
			return static_cast<int32>(std::clamp<int64>(config_int(MODULE, k.key, k.fallback), k.low, k.high));
	return 0;
}
/// Quanto vale a técnica neste nível; 0 = ainda não aprendeu.
int32 tec(const char* key, int32 lv) {
	for (const auto& t : TEC)
		if (std::strcmp(t.key, key) == 0)
			return lv >= t.nv ? cfg(key) : 0;
	return 0;
}
bool active() { return ready() && config_int(MODULE, "enabled", 1) != 0; }

// ------------------------------------------------------------------ receitas de cada faixa

/// A ordem é a do protocolo (rec) e a da janela.
enum e_rec { R_COMUM, R_FINO, R_RARO, R_FLUX, R_ACIDO, R_RESINA, R_OLEO, R_TITAN, R_DUNG, R_PES, R_REL, R_T3, R_T4, R_T5, R_IRON, R_HARPY, R_DUST, R_ZENY, REC_N };
using t_rec = std::array<int32, REC_N>;
constexpr uint32 REC_ITEM[REC_N] = { 0, 0, 0, FER_FLUX, FER_ACID, FER_RESIN, FER_OIL, FER_TITAN, 0, 0, 59922, 55002, 55003, 55004, 59810, 59812, 0, 0 };
constexpr int32 REC_PADRAO[FAIXAS][REC_N] = {
	//  com fin rar flu aci res ole tit dun pes rel  t3  t4   t5  iro har  dust      zeny
	{},   // 0 e 4 eram os visuais, que foram para o Tecelão (DEC-75)
	{ 1, 1, 0, 0, 1, 0, 0, 2, 0, 0, 0, 0, 60, 0, 0, 0, 400, 5000000 },
	{ 0, 1, 1, 0, 0, 2, 0, 4, 3, 0, 1, 0, 0, 100, 1, 0, 1000, 15000000 },
	{ 0, 0, 2, 0, 0, 0, 2, 8, 10, 2, 2, 0, 0, 200, 0, 1, 3000, 40000000 },
	{ 1, 0, 0, 0, 1, 0, 0, 0, 10, 0, 0, 0, 0, 0, 0, 0, 300, 3000000 },   // Provações: a Marca da classe; quantas, em cada peça (dungq)
	{ 0, 2, 0, 0, 0, 0, 0, 2, 24, 0, 0, 0, 0, 0, 0, 0, 1500, 20000000 },   // Relíquias: só o material da dungeon delas
};
/// EXP: dois sets da faixa Médio abrem a Forte, e dois da Forte abrem a Apelão (docs/ferreiro/PLANO.md).
constexpr int32 EXP_LINGOTE[3] = { 450, 1200, 6500 }, EXP_PECA[FAIXAS] = { 0, 850, 5000, 8000, 1500, 6000 };

t_rec g_rec[FAIXAS];
uint32 g_seen = UINT32_MAX;
bool parse_rec(const std::string& text, t_rec& out) {
	std::istringstream in(text);
	size_t n = 0;
	for (std::string one; std::getline(in, one, ','); ++n)
		if (n >= REC_N || !number(one, 0, n == R_ZENY ? 999999999 : n == R_DUST ? 1000000 : n < R_FLUX ? 10 : 9999, out[n]))
			return false;
	return n == REC_N;
}
std::string rec_text(const t_rec& r) {
	std::string out;
	for (const int32 v : r)
		out += (out.empty() ? "" : ",") + std::to_string(v);
	return out;
}
void load_rec() {
	if (!ready() || g_seen == config_version())
		return;
	g_seen = config_version();
	for (int32 f = 1; f < FAIXAS; ++f) {
		std::copy(std::begin(REC_PADRAO[f]), std::end(REC_PADRAO[f]), g_rec[f].begin());
		const std::string text = config_str(MODULE, ("rec" + std::to_string(f)).c_str(), "");
		if (t_rec now{}; !text.empty()) {
			if (parse_rec(text, now))
				g_rec[f] = now;
			else
				ShowWarning("Midgard: ferreiro: receita da faixa %d invalida; valendo a original.\n", f);
		}
	}
}

// ------------------------------------------------------------------ catálogo

struct s_peca {
	int32 faixa = 1;
	bool on = true, so = false;
	uint32 dung = 0;
	int32 dungq = 0;     ///< quantos do material de dungeon; 0 = o da receita
	std::string grupo;   ///< em encodeURIComponent
	int32 nivel = 0;     ///< nível de Ferreiro que esta peça pede; 0 = o da faixa
	uint32 ling = 0;     ///< lingote de família, no lugar do lingote do mesmo tipo; 0 = o rodízio
	bool merc = false;   ///< o Mercado Central continua negociando (já caía de caixa ou monstro antes de o Ferreiro fazer)
};
struct s_set {
	std::string nome, texto, vars;   ///< em encodeURIComponent
	int32 faixa = 1, nivel = 1, ordem = 0;
	bool on = true;
	std::string armas;   ///< as que combinam com o set, "id.id.id" (#1702)
};
std::map<uint32, s_peca> g_pecas;
std::map<std::string, s_set> g_sets;
uint32 g_cat = 1;

bool run(const std::string& sql) {
	if (SQL_ERROR != Sql_QueryStr(mmysql_handle, sql.c_str()))
		return true;
	Sql_ShowDebug(mmysql_handle);
	return false;
}
std::vector<std::vector<std::string>> rows_of(const std::string& sql, size_t cols) {
	std::vector<std::vector<std::string>> out;
	if (!run(sql))
		return out;
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		std::vector<std::string> row(cols);
		for (size_t i = 0; i < cols; ++i) {
			char* d = nullptr;
			Sql_GetData(mmysql_handle, i, &d, nullptr);
			row[i] = d != nullptr ? d : "";
		}
		out.push_back(std::move(row));
	}
	Sql_FreeResult(mmysql_handle);
	return out;
}
int32 num(const std::string& s) { return static_cast<int32>(std::strtol(s.c_str(), nullptr, 10)); }
/// Texto que entra no SQL e no JSON: só o que o encodeURIComponent deixa passar, sem o '.
bool safe(const std::string& s, size_t max, const char* more = "") {
	return s.size() <= max && s.find_first_not_of(std::string("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789%-_.!~*()") + more) == std::string::npos;
}
std::string enc(const char* text) {
	std::string out;
	for (const unsigned char* c = reinterpret_cast<const unsigned char*>(text); *c != 0; ++c)
		if (std::isalnum(*c) != 0 && *c < 128)
			out += static_cast<char>(*c);
		else {
			char hex[4];
			std::snprintf(hex, sizeof hex, "%%%02X", *c);
			out += hex;
		}
	return out;
}
bool gear(uint32 id) {
	const std::shared_ptr<item_data> d = item_db.find(id);
	return d != nullptr && (d->type == IT_ARMOR || d->type == IT_WEAPON);
}
/// Peça que o Ferreiro faz agora.
const s_peca* peca_of(uint32 id) {
	const auto it = g_pecas.find(id);
	return it != g_pecas.end() && it->second.on && gear(id) && !itemedit_off(id) ? &it->second : nullptr;
}
/// Nível de Ferreiro que a peça pede.
int32 pede_de(const s_peca& p) { return p.nivel > 0 ? p.nivel : cfg("nv" + std::to_string(p.faixa)); }
bool save_peca(uint32 id, const s_peca& p, const std::string& by) {
	return run("INSERT INTO `midgard_ferreiro_item` (`item_id`, `faixa`, `ativo`, `so`, `dung`, `dungq`, `nivel`, `ling`, `merc`, `grupo`, `por`, `at`) VALUES (" + std::to_string(id) + "," + std::to_string(p.faixa) + "," + (p.on ? "1" : "0") + ","
		+ (p.so ? "1" : "0") + "," + std::to_string(p.dung) + "," + std::to_string(p.dungq) + "," + std::to_string(p.nivel) + "," + std::to_string(p.ling) + "," + (p.merc ? "1" : "0") + ",'" + p.grupo + "','" + by + "',UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE `faixa` = VALUES(`faixa`), `ativo` = VALUES(`ativo`), `so` = VALUES(`so`), "
		"`dung` = VALUES(`dung`), `dungq` = VALUES(`dungq`), `nivel` = VALUES(`nivel`), `ling` = VALUES(`ling`), `merc` = VALUES(`merc`), `grupo` = VALUES(`grupo`), `por` = VALUES(`por`), `at` = VALUES(`at`)");
}
bool save_set(const std::string& id, const s_set& s, const std::string& by) {
	return run("INSERT INTO `midgard_ferreiro_set` (`id`, `nome`, `faixa`, `nivel`, `texto`, `vars`, `armas`, `ativo`, `ordem`, `por`, `at`) VALUES ('" + id + "','" + s.nome + "'," + std::to_string(s.faixa) + ","
		+ std::to_string(s.nivel) + ",'" + s.texto + "','" + s.vars + "','" + s.armas + "'," + (s.on ? "1" : "0") + "," + std::to_string(s.ordem) + ",'" + by + "',UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE `nome` = VALUES(`nome`), "
		"`faixa` = VALUES(`faixa`), `nivel` = VALUES(`nivel`), `texto` = VALUES(`texto`), `vars` = VALUES(`vars`), `armas` = VALUES(`armas`), `ativo` = VALUES(`ativo`), `ordem` = VALUES(`ordem`), `por` = VALUES(`por`), `at` = VALUES(`at`)");
}
/// "Só no Ferreiro": a peça sai do sorteio das caixas; ao desligar, volta.
void nas_caixas(uint32 id, bool on) {
	for (const char* box : CAIXAS_DE)
		caixas_liga(box, static_cast<int32>(id), on);
}
void changed() {
	++g_cat;
	banco_changed();
	tell_all("@@event ferreiro catalogo");
}
void load_catalogo() {
	g_pecas.clear();
	g_sets.clear();
	for (const auto& r : rows_of("SELECT `item_id`, `faixa`, `ativo`, `so`, `dung`, `grupo`, `dungq`, `nivel`, `ling`, `merc` FROM `midgard_ferreiro_item`", 10))
		g_pecas[static_cast<uint32>(std::strtoul(r[0].c_str(), nullptr, 10))] = { std::clamp(num(r[1]), 1, FAIXAS - 1), r[2] == "1", r[3] == "1", static_cast<uint32>(std::strtoul(r[4].c_str(), nullptr, 10)), num(r[6]), r[5],
			std::clamp(num(r[7]), 0, 100), static_cast<uint32>(std::strtoul(r[8].c_str(), nullptr, 10)), r[9] == "1" };
	for (const auto& r : rows_of("SELECT `id`, `nome`, `texto`, `vars`, `faixa`, `nivel`, `ordem`, `ativo`, `armas` FROM `midgard_ferreiro_set`", 9))
		g_sets[r[0]] = { r[1], r[2], r[3], std::clamp(num(r[4]), 1, FAIXAS - 1), num(r[5]), num(r[6]), r[7] == "1", r[8] };
}
/// A primeira seleção entra uma vez só; depois a lista é do admin.
void semear() {
	if (config_int(MODULE, "semeado", 0) != 0)
		return;
	const std::set<uint32> so(std::begin(SEED_SO_FERREIRO), std::end(SEED_SO_FERREIRO));
	std::map<uint32, std::string> grupo;
	int32 ordem = 0;
	bool ok = run("START TRANSACTION");
	for (const s_seed_set& s : SEED_SETS) {
		s_set now{ enc(s.nome), enc(s.texto), s.vars, s.faixa, s.nivel, ++ordem, true };
		ok = ok && save_set(s.id, now, MODULE);
		for (const char* c = s.vars; *c != 0;) {   // cada número da lista é um item daquele set
			char* end = nullptr;
			const unsigned long id = std::strtoul(c, &end, 10);
			if (end != c && id > 1000)
				grupo.emplace(static_cast<uint32>(id), now.nome);
			c = end != c ? end : c + 1;
		}
	}
	for (const auto& [id, faixa] : SEED_ITENS) {
		s_peca p;
		p.faixa = faixa;
		p.so = so.count(id) != 0;
		if (const auto g = grupo.find(id); g != grupo.end())
			p.grupo = g->second;
		ok = ok && save_peca(id, p, MODULE);
	}
	if (!ok || !run("COMMIT")) {
		run("ROLLBACK");
		ShowError("Midgard: ferreiro: nao consegui gravar a primeira selecao; tento de novo na proxima subida.\n");
		return;
	}
	for (const uint32 id : so)
		nas_caixas(id, false);
	set_config_int(MODULE, "semeado", 1, MODULE);
	ShowStatus("Midgard: ferreiro: primeira selecao com %d sets gravada.\n", ordem);
}

/// O que chegou com os prêmios das dungeons (#1518, #1533), uma vez só: Gaebolg e Dim Glacier pedem o material da Bone Gambit, e entram as peças das Provações.
void semear_dungeons() {
	if (config_int(MODULE, "dungeons", 0) != 0)
		return;
	bool ok = run("START TRANSACTION");
	std::map<uint32, s_peca> novas;
	for (const auto& [id, p] : g_pecas)
		if (p.dung == 0 && (p.grupo.rfind("Gaebolg", 0) == 0 || p.grupo.rfind("Dim%20Glacier", 0) == 0)) {
			novas[id] = p;
			novas[id].dung = DG_OSSO;
		}
	for (const s_prova& x : PROVAS)
		for (const auto& [id, n] : x.pecas)
			if (gear(id) && g_pecas.count(id) == 0)
				novas[id] = { 4, true, false, x.marca, n, enc(("Provação: " + std::string(x.classe)).c_str()) };
	for (const auto& [id, p] : novas)
		ok = ok && save_peca(id, p, MODULE);
	if (!ok || !run("COMMIT")) {
		run("ROLLBACK");
		return;
	}
	for (const auto& [id, p] : novas)
		g_pecas[id] = p;
	set_config_int(MODULE, "dungeons", 1, MODULE);
	ShowStatus("Midgard: ferreiro: %u pecas com material das dungeons.\n", static_cast<uint32>(novas.size()));
}
/// 29/12 (#1572 a #1575, #1658): as peças das 14 Provações novas e as dez relíquias. O que o admin já pôs ou mudou fica como está.
void semear_reliquias() {
	if (config_int(MODULE, "reliquias", 0) != 0)
		return;
	std::map<uint32, s_peca> novas;
	for (const s_prova& x : PROVAS)
		for (const auto& [id, n] : x.pecas)
			if (gear(id) && g_pecas.count(id) == 0)
				novas[id] = { 4, true, false, x.marca, n, enc(("Provação: " + std::string(x.classe)).c_str()) };
	for (const s_reliquia& x : RELIQUIAS)
		if (gear(x.item) && g_pecas.count(x.item) == 0)
			novas[x.item] = { 5, true, false, x.material, x.n, enc("Relíquias das dungeons") };
	bool ok = run("START TRANSACTION");
	for (const auto& [id, p] : novas)
		ok = ok && save_peca(id, p, MODULE);
	if (!ok || !run("COMMIT")) {
		run("ROLLBACK");
		return;
	}
	for (const auto& [id, p] : novas)
		g_pecas[id] = p;
	set_config_int(MODULE, "reliquias", 1, MODULE);
	ShowStatus("Midgard: ferreiro: %u pecas das Provacoes novas e reliquias.\n", static_cast<uint32>(novas.size()));
}

/// 30/12 (#1702): a segunda seleção de sets e peças, as armas dos sets antigos e as versões que faltavam. O que já está nas tabelas fica como está.
void semear_sets() {
	if (config_int(MODULE, "sets2", 0) != 0)
		return;
	std::map<uint32, s_peca> novas;
	int32 fora = 0;
	for (const s_seed_item2& x : SEED_ITENS2)
		if (!gear(x.item))
			++fora;
		else if (g_pecas.count(x.item) == 0)
			novas[x.item] = { x.faixa, true, false, x.dung, 0, enc(SEED_GRUPOS2[x.set]), x.nivel, x.ling, true };
	std::map<std::string, s_set> sets;
	int32 ordem = 0;
	for (const auto& [id, x] : g_sets)
		ordem = std::max(ordem, x.ordem);
	for (const s_seed_mais& x : SEED_MAIS)
		if (const auto it = g_sets.find(x.id); it != g_sets.end()) {
			s_set now = it->second;
			if (now.armas.empty())
				now.armas = x.armas;
			if (now.vars == x.antes)
				now.vars = x.vars;
			sets[x.id] = now;
		}
	for (const s_seed_set2& x : SEED_SETS2)
		if (g_sets.count(x.id) == 0)
			sets[x.id] = { enc(x.nome), enc(x.texto), x.vars, x.faixa, x.nivel, ++ordem, true, x.armas };
	bool ok = run("START TRANSACTION");
	for (const auto& [id, p] : novas)
		ok = ok && save_peca(id, p, MODULE);
	for (const auto& [id, x] : sets)
		ok = ok && save_set(id, x, MODULE);
	if (!ok || !run("COMMIT")) {
		run("ROLLBACK");
		ShowError("Midgard: ferreiro: nao consegui gravar a segunda selecao; tento de novo na proxima subida.\n");
		return;
	}
	for (const auto& [id, p] : novas)
		g_pecas[id] = p;
	for (const auto& [id, x] : sets)
		g_sets[id] = x;
	set_config_int(MODULE, "sets2", 1, MODULE);
	ShowStatus("Midgard: ferreiro: segunda selecao com %u pecas e %u sets (%d itens que este servidor nao tem).\n", static_cast<uint32>(novas.size()), static_cast<uint32>(sets.size()), fora);
}

// ------------------------------------------------------------------ conta

int64 reg_of(const std::string& name) { return reference_uid(add_str(name.c_str()), 0); }
int64 get(const map_session_data* sd, const std::string& name) { return pc_readaccountreg(sd, reg_of(name)); }
void put(map_session_data* sd, const std::string& name, int64 v) { pc_setaccountreg(sd, reg_of(name), v); }
int32 level_of(const map_session_data* sd) { return oficio_level(get(sd, "#FER_EXP")); }
int64 give_exp(map_session_data* sd, int64 n) {
	n = n * cfg("exp") / 100;
	put(sd, "#FER_EXP", get(sd, "#FER_EXP") + n);
	return n;
}
const s_lingote* lingote_of(uint32 id) {
	for (const s_lingote& l : LINGOTES)
		if (l.item == id)
			return &l;
	return nullptr;
}
std::vector<uint32> por_tipo(int32 tipo) {
	std::vector<uint32> out;
	for (const s_lingote& l : LINGOTES)
		if (l.tipo == tipo && !l.familia)
			out.push_back(l.item);
	return out;
}
int32 fornos_de(int32 lv) { return std::min(FORNOS_MAX, cfg("fornos") + (lv >= 30 ? 1 : 0) + (lv >= 60 ? 1 : 0)); }
/// Segundos por lingote: o nível tira até 25%.
int32 segundos(int32 tipo, int32 lv) { return cfg(tipo == 0 ? "t_comum" : tipo == 1 ? "t_fino" : "t_raro") * 60 * (400 - lv) / 400; }
int32 fila_de(int32 lv) { return cfg("fila") + tec("funda", lv); }
int32 chance_extra(int32 lv) { return std::min(1000, cfg("extra") + cfg("extra_nv") * lv); }

struct s_custo {
	t_amounts mats;
	int64 dust = 0, zeny = 0;
	uint32 falta = 0;   ///< material que este servidor não tem (a dungeon dele ainda não existe)
};
/// `lv` só muda o Dust e o zeny (técnica do 80); 0 = o preço cheio.
s_custo custo_de(uint32 id, const s_peca& p, int32 lv) {
	const t_rec& r = g_rec[p.faixa];
	const s_lingote* da_familia = p.ling != 0 ? lingote_of(p.ling) : nullptr;
	s_custo c;
	auto add = [&](uint32 item, int32 n) {
		if (n <= 0)
			return;
		if (!plain_mat(item) && c.falta == 0)
			c.falta = item != 0 ? item : 1;
		c.mats[item] += n;
	};
	for (int32 t = 0; t < 3; ++t) {
		if (da_familia != nullptr && da_familia->tipo == t) {
			add(da_familia->item, r[t]);
			continue;
		}
		const std::vector<uint32> list = por_tipo(t);
		for (int32 k = 0; k < r[t]; ++k)
			add(list[(id + k) % list.size()], 1);
	}
	for (int32 k = R_FLUX; k < R_DUST; ++k)
		add(k == R_DUNG ? (p.dung != 0 ? p.dung : static_cast<uint32>(cfg("dung"))) : k == R_PES ? static_cast<uint32>(cfg("pes")) : REC_ITEM[k], k == R_DUNG && r[k] > 0 && p.dungq > 0 ? p.dungq : r[k]);
	const int32 menos = tec("desconto", lv);
	c.dust = static_cast<int64>(r[R_DUST]) * (100 - menos) / 100;
	c.zeny = static_cast<int64>(r[R_ZENY]) * (100 - menos) / 100;
	return c;
}

// ------------------------------------------------------------------ fornalhas

struct s_forno {
	uint32 item = 0;
	int32 n = 0, cada = 0, tirados = 0;
	int64 inicio = 0;
	/// Prontos e ainda não tirados.
	int32 prontos(int64 agora) const {
		if (item == 0)
			return 0;
		const int64 done = cada <= 0 ? n : std::max<int64>(0, agora - inicio) / cada;
		return static_cast<int32>(std::min<int64>(n, done)) - tirados;
	}
	int32 restam(int64 agora) const { return n - tirados - prontos(agora); }
};
std::string forno_reg(int32 k) { return "#FER_F" + std::to_string(k) + "$"; }
s_forno forno_of(const map_session_data* sd, int32 k) {
	s_forno f;
	const char* text = pc_readaccountregstr(sd, reg_of(forno_reg(k)));
	std::istringstream in(text != nullptr ? text : "");
	in >> f.item >> f.n >> f.inicio >> f.cada >> f.tirados;
	if (in.fail() || lingote_of(f.item) == nullptr || f.n <= 0 || f.tirados < 0 || f.tirados >= f.n)
		return {};
	return f;
}
void save_forno(map_session_data* sd, int32 k, const s_forno& f) {
	const std::string text = f.item == 0 || f.tirados >= f.n ? "" : std::to_string(f.item) + " " + std::to_string(f.n) + " " + std::to_string(f.inicio) + " " + std::to_string(f.cada) + " " + std::to_string(f.tirados);
	pc_setaccountregstr(sd, reg_of(forno_reg(k)), text.c_str());
}

std::map<uint32, std::pair<std::string, std::string>> g_last;   ///< pedido repetido com a mesma senha não gasta de novo

item novo(uint32 id, int64 n) {
	item it = {};
	it.nameid = id;
	it.identify = 1;
	it.amount = static_cast<int16>(n);
	return it;
}
void journal(map_session_data* sd, const char* type, const std::string& payload) {
	s_event e;
	e.operation_id = new_operation_id(MODULE, sd->status.char_id);
	e.event_type = type;
	e.source = MODULE;
	fill_actor(e, sd);
	e.payload = payload;
	value_save(sd, std::move(e));
}

std::string acende(map_session_data* sd, std::istringstream& in) {
	int32 k = 0, n = 0, src = SRC_BAG;
	uint32 id = 0;
	in >> k >> id >> n >> src;
	const s_lingote* l = lingote_of(id);
	const int32 lv = level_of(sd), tem = fornos_de(lv);
	if (in.fail() || l == nullptr || n < 1 || k < 1 || k > FORNOS_MAX)
		return "err|Pedido inválido.";
	if (k > tem)
		return "err|Essa fornalha ainda não abriu.";
	const int64 agora = time(nullptr);
	s_forno f = forno_of(sd, k);
	if (f.item != 0 && f.item != id)
		return "err|Essa fornalha está com outro lingote. Colete ou apague antes.";
	if (f.item != 0 && f.restam(agora) == 0)
		return "err|Colete o que está pronto antes de pôr mais.";
	if (f.item != 0 ? f.restam(agora) + n > fila_de(lv) : n > fila_de(lv))
		return "err|Cabem até " + std::to_string(fila_de(lv)) + " lingotes por fornalha.";
	t_amounts mats;
	for (const auto& [m, q] : l->mats) {
		if (!plain_mat(m))
			return "err|Este servidor ainda não tem um dos materiais (" + std::to_string(m) + "). Nada foi gasto.";
		mats[m] += static_cast<int64>(q) * n;
	}
	std::string why;
	if (!spend(sd, mats, src, MODULE, why))
		return "err|" + why;
	if (f.item == 0)
		f = { id, n, segundos(l->tipo, lv), 0, agora };
	else
		f.n += n;
	save_forno(sd, k, f);
	journal(sd, "ferreiro.acende", "{\"f\":" + std::to_string(k) + ",\"l\":" + std::to_string(id) + ",\"n\":" + std::to_string(n) + ",\"use\":" + pairs(mats) + "}");
	return "ok|1";
}

std::string coleta(map_session_data* sd, std::istringstream& in) {
	int32 only = 0;
	in >> only;
	if (in.fail() || only < 0 || only > FORNOS_MAX)
		return "err|Pedido inválido.";
	const int64 agora = time(nullptr);
	const int32 was = level_of(sd);
	t_amounts made;
	int64 extras = 0, xp = 0, feitos = 0;
	std::string stop;
	for (int32 k = 1; k <= FORNOS_MAX; ++k) {
		if (only != 0 && k != only)
			continue;
		s_forno f = forno_of(sd, k);
		int32 n = f.prontos(agora);
		if (n <= 0)
			continue;
		while (n > 0 && !fits(sd, { { f.item, n * 2 } }, 0))   // com folga para os lingotes a mais
			n /= 2;
		if (n <= 0) {
			stop = "full";
			break;
		}
		int32 mais = 0;
		for (int32 i = 0; i < n; ++i)
			mais += static_cast<int32>(rnd() % 1000) < chance_extra(was) ? 1 : 0;
		f.tirados += n;
		save_forno(sd, k, f);   // antes de entregar: um pedido repetido não acha o mesmo lingote
		deliver(sd, { novo(f.item, n + mais) }, MODULE);
		made[f.item] += n + mais;
		extras += mais;
		feitos += n;
		xp += static_cast<int64>(EXP_LINGOTE[lingote_of(f.item)->tipo]) * n;
		obs_workshop(*sd, "workshop", MODULE, std::to_string(f.item), n, n + mais);
	}
	if (made.empty())
		return stop == "full" ? "err|Sem espaço ou peso livre na mochila." : "err|Nada pronto ainda.";
	xp = give_exp(sd, xp);
	put(sd, "#FER_LIN", get(sd, "#FER_LIN") + feitos);
	journal(sd, "ferreiro.coleta", "{\"made\":" + pairs(made) + ",\"extra\":" + std::to_string(extras) + ",\"xp\":" + std::to_string(xp) + "}");
	return "ok|{\"made\":" + pairs(made) + ",\"extra\":" + std::to_string(extras) + ",\"xp\":" + std::to_string(xp) + ",\"lv\":[" + std::to_string(was) + "," + std::to_string(level_of(sd)) + "],\"stop\":\"" + stop + "\"}";
}

std::string apaga(map_session_data* sd, std::istringstream& in) {
	int32 k = 0;
	in >> k;
	if (in.fail() || k < 1 || k > FORNOS_MAX)
		return "err|Pedido inválido.";
	const int64 agora = time(nullptr);
	const s_forno f = forno_of(sd, k);
	if (f.item == 0)
		return "err|Essa fornalha está vazia.";
	if (f.prontos(agora) > 0)
		return "err|Colete o que está pronto antes de apagar.";
	t_amounts volta;
	for (const auto& [m, q] : lingote_of(f.item)->mats)
		volta[m] += static_cast<int64>(q) * f.restam(agora);
	if (!fits(sd, volta, 0))
		return "err|Sem espaço ou peso para o material voltar. A fornalha continua acesa.";
	save_forno(sd, k, {});
	std::vector<item> list;
	for (const auto& [m, q] : volta)
		list.push_back(novo(static_cast<uint32>(m), q));
	deliver(sd, list, MODULE);
	journal(sd, "ferreiro.apaga", "{\"f\":" + std::to_string(k) + ",\"volta\":" + pairs(volta) + "}");
	return "ok|{\"volta\":" + pairs(volta) + "}";
}

int64 dust_reg() { return reference_uid(add_str("#MG_DUST"), 0); }

/// Quantas desta peça a conta fez e ainda não refundiu: só o que saiu daqui volta para a fornalha.
std::string feita_reg(uint32 id) { return "#FER_R" + std::to_string(id); }
/// Os lingotes que voltam: a parte da técnica, do mais raro para o mais comum.
t_amounts lingotes_de_volta(uint32 id, const s_peca& p, int32 pct) {
	std::vector<const s_lingote*> todos;
	for (const auto& [m, n] : custo_de(id, p, 0).mats)
		if (const s_lingote* l = lingote_of(static_cast<uint32>(m)); l != nullptr)
			todos.insert(todos.end(), static_cast<size_t>(n), l);
	std::stable_sort(todos.begin(), todos.end(), [](const s_lingote* a, const s_lingote* b) { return a->tipo > b->tipo; });
	t_amounts out;
	for (size_t i = 0; i < todos.size() * static_cast<size_t>(pct) / 100; ++i)
		++out[todos[i]->item];
	return out;
}
/// Desmancha uma cópia limpa, feita por esta conta: sem refino, carta, afixo, grau ou vínculo, e fora dos favoritos.
std::string refundir(map_session_data* sd, std::istringstream& in) {
	uint32 id = 0;
	in >> id;
	const auto it = g_pecas.find(id);
	const int32 lv = level_of(sd), pct = tec("refundir", lv);
	if (in.fail() || it == g_pecas.end())
		return "err|O Ferreiro não faz esta peça.";
	if (pct <= 0)
		return "err|Refundir é a técnica do nível 90 de Ferreiro.";
	if (get(sd, feita_reg(id)) <= 0)
		return "err|Só dá para refundir peça que você fez aqui.";
	int32 at = -1;
	std::string why;   // a última cópia que não serviu
	for (int32 i = 0; i < MAX_INVENTORY && at < 0; ++i) {
		const item& x = sd->inventory.u.items_inventory[i];
		if (x.nameid != id || x.amount < 1)
			continue;
		const char* no = x.equip != 0 || x.equipSwitch != 0 ? "está equipada" : x.refine != 0 ? "tem refino" : x.enchantgrade != 0 ? "tem grau" : x.favorite != 0 ? "está nos favoritos" : x.bound != 0 ? "está vinculada"
			: x.expire_time != 0 ? "tem prazo" : x.attribute != 0 ? "está quebrada" : nullptr;
		for (int32 k = 0; k < MAX_SLOTS && no == nullptr; ++k)
			no = x.card[k] != 0 ? "tem carta" : nullptr;
		for (int32 k = 0; k < MAX_ITEM_RDM_OPT && no == nullptr; ++k)
			no = x.option[k].id != 0 ? "tem afixo" : nullptr;
		if (no == nullptr)
			at = i;
		else
			why = no;
	}
	if (at < 0)
		return why.empty() ? "err|Você não tem esta peça na mochila." : "err|A sua cópia " + why + ". Só dá para refundir peça limpa.";
	const t_amounts volta = lingotes_de_volta(id, it->second, pct);
	if (volta.empty())
		return "err|Esta peça não devolveria nenhum lingote. Nada foi desmanchado.";
	if (!fits(sd, volta, 0))
		return "err|Sem espaço ou peso livre na mochila. Nada foi desmanchado.";
	if (pc_delitem(sd, at, 1, 0, 0, LOG_TYPE_CONSUME) != 0)
		return "err|Não consegui tirar a peça da mochila. Nada foi desmanchado.";
	put(sd, feita_reg(id), get(sd, feita_reg(id)) - 1);
	std::vector<item> list;
	for (const auto& [m, n] : volta)
		list.push_back(novo(static_cast<uint32>(m), n));
	deliver(sd, list, MODULE);
	journal(sd, "ferreiro.refundir", "{\"item\":" + std::to_string(id) + ",\"volta\":" + pairs(volta) + "}");
	return "ok|{\"item\":" + std::to_string(id) + ",\"volta\":" + pairs(volta) + "}";
}

std::string fazer(map_session_data* sd, std::istringstream& in) {
	uint32 id = 0;
	int32 src = SRC_BAG;
	in >> id >> src;
	const s_peca* p = in.fail() ? nullptr : peca_of(id);
	if (p == nullptr)
		return "err|O Ferreiro não faz esta peça.";
	const int32 was = level_of(sd), pede = pede_de(*p);
	if (was < pede)
		return "err|Precisa do nível " + std::to_string(pede) + " de Ferreiro.";
	const s_custo c = custo_de(id, *p, was);
	const t_rec& r = g_rec[p->faixa];
	const int32 leve = tec("leve", was), obra = tec("obra", was);
	if (c.falta != 0)
		return "err|Um dos materiais ainda não existe neste servidor (" + std::to_string(c.falta) + "). Nada foi gasto.";
	t_amounts cabe{ { id, 1 } };   // com o que pode voltar pelas técnicas
	for (int32 k = R_FLUX; k <= R_OLEO; ++k)
		if (leve > 0 && r[k] > 0)
			cabe[REC_ITEM[k]] += r[k];
	if (obra > 0 && r[R_TITAN] > 0)
		cabe[FER_TITAN] += r[R_TITAN];
	if (!fits(sd, cabe, 0))
		return "err|Sem espaço ou peso livre na mochila. Nada foi gasto.";
	const int64 dust = pc_readaccountreg(sd, dust_reg());
	if (dust < c.dust)
		return "err|Falta Essence Dust. Nada foi gasto.";
	if (sd->status.zeny < c.zeny)
		return "err|Falta zeny. Nada foi gasto.";
	std::string why;
	if (!spend(sd, c.mats, src, MODULE, why))
		return "err|" + why;
	if (c.dust > 0) {
		pc_setaccountreg(sd, dust_reg(), dust - c.dust);
		obs_workshop(*sd, "dust", MODULE, "", 1, -c.dust);
	}
	if (c.zeny > 0) {
		const zeny_source_scope source(MODULE);
		pc_payzeny(sd, static_cast<int32>(c.zeny), LOG_TYPE_CONSUME);
	}
	t_amounts volta;
	for (int32 k = R_FLUX; k <= R_OLEO; ++k)
		for (int32 i = 0; i < r[k]; ++i)
			if (static_cast<int32>(rnd() % 100) < leve)
				++volta[REC_ITEM[k]];
	if (r[R_TITAN] > 0 && static_cast<int32>(rnd() % 100) < obra)
		volta[FER_TITAN] += r[R_TITAN];
	std::vector<item> sai{ novo(id, 1) };
	for (const auto& [m, n] : volta)
		sai.push_back(novo(static_cast<uint32>(m), n));
	deliver(sd, sai, MODULE);
	put(sd, feita_reg(id), get(sd, feita_reg(id)) + 1);
	const int64 xp = give_exp(sd, EXP_PECA[p->faixa]);
	put(sd, "#FER_PEC", get(sd, "#FER_PEC") + 1);
	obs_workshop(*sd, "workshop", MODULE, std::to_string(id), 1, 1);
	journal(sd, "ferreiro.fazer", "{\"item\":" + std::to_string(id) + ",\"use\":" + pairs(c.mats) + ",\"dust\":" + std::to_string(c.dust) + ",\"zeny\":" + std::to_string(c.zeny) + ",\"volta\":" + pairs(volta) + "}");
	return "ok|{\"item\":" + std::to_string(id) + ",\"volta\":" + pairs(volta) + ",\"xp\":" + std::to_string(xp) + ",\"lv\":[" + std::to_string(was) + "," + std::to_string(level_of(sd)) + "]}";
}

// ------------------------------------------------------------------ respostas

std::string estado(map_session_data* sd, int32 src) {
	t_stock stock;
	for (const s_lingote& l : LINGOTES) {
		stock[l.item];
		for (const auto& [m, n] : l.mats)
			stock[m];
	}
	for (int32 k = R_FLUX; k < R_DUST; ++k)
		if (REC_ITEM[k] != 0)
			stock[REC_ITEM[k]];
	for (const int32 id : { cfg("dung"), cfg("pes") })
		if (id > 0)
			stock[id];
	for (const auto& [id, p] : g_pecas)
		if (p.dung != 0)
			stock[p.dung];
	read_stock(sd, stock, src != SRC_BAG);
	t_amounts bag;
	for (const auto& [id, s] : stock)
		if (s.bag > 0)
			bag[id] = s.bag;
	for (auto it = stock.begin(); it != stock.end();)
		it = it->second.kafra() > 0 ? std::next(it) : stock.erase(it);
	const int64 exp = get(sd, "#FER_EXP");
	const int32 lv = oficio_level(exp);
	std::string fornos;
	for (int32 k = 1; k <= FORNOS_MAX; ++k)
		if (const s_forno f = forno_of(sd, k); f.item != 0)
			fornos += (fornos.empty() ? "[" : ",[") + std::to_string(k) + "," + std::to_string(f.item) + "," + std::to_string(f.n) + "," + std::to_string(f.inicio) + "," + std::to_string(f.cada) + "," + std::to_string(f.tirados) + "]";
	t_amounts feitas;   // só quando dá para refundir
	if (tec("refundir", lv) > 0)
		for (const auto& [id, p] : g_pecas)
			if (const int64 n = get(sd, feita_reg(id)); n > 0)
				feitas[id] = n;
	return "ok|{\"exp\":" + std::to_string(exp) + ",\"lv\":" + std::to_string(lv) + ",\"next\":[" + std::to_string(exp - oficio_total(lv)) + "," + std::to_string(lv < OFICIO_MAX ? oficio_need(lv) : 0) + "],\"max\":"
		+ std::to_string(OFICIO_MAX) + ",\"admin\":" + (pc_get_group_level(sd) >= ADMIN ? "1" : "0") + ",\"zeny\":" + std::to_string(sd->status.zeny) + ",\"dust\":" + std::to_string(pc_readaccountreg(sd, dust_reg()))
		+ ",\"weight\":[" + std::to_string(sd->weight) + "," + std::to_string(sd->max_weight) + "],\"free\":" + std::to_string(pc_inventoryblank(sd)) + ",\"npc\":" + oficio_json(*sd, MODULE, cfg("npc") != 0)
		+ ",\"agora\":" + std::to_string(time(nullptr)) + ",\"fornos\":" + std::to_string(fornos_de(lv)) + ",\"fila\":" + std::to_string(fila_de(lv)) + ",\"tempo\":[" + std::to_string(segundos(0, lv)) + ","
		+ std::to_string(segundos(1, lv)) + "," + std::to_string(segundos(2, lv)) + "],\"extra\":" + std::to_string(chance_extra(lv)) + ",\"f\":[" + fornos + "],\"cat\":" + std::to_string(g_cat) + ",\"feitos\":["
		+ std::to_string(get(sd, "#FER_LIN")) + "," + std::to_string(get(sd, "#FER_PEC")) + "],\"feitas\":" + pairs(feitas) + ",\"bag\":" + pairs(bag) + ",\"kafra\":" + stock_json(stock) + "}";
}
std::string catalogo() {
	std::string l, rec, nv, conf, i, s;
	for (const s_lingote& x : LINGOTES) {
		std::string m;
		for (const auto& [id, n] : x.mats)
			m += (m.empty() ? "[" : ",[") + std::to_string(id) + "," + std::to_string(n) + "]";
		l += (l.empty() ? "[" : ",[") + std::to_string(x.item) + "," + std::to_string(x.tipo) + "," + std::to_string(x.abates) + ",[" + m + "]," + (x.familia ? "1" : "0") + "]";
	}
	for (int32 f = 0; f < FAIXAS; ++f) {
		rec += (f > 0 ? ",[" : "[") + rec_text(g_rec[f]) + "]";
		nv += (f > 0 ? "," : "") + std::to_string(cfg("nv" + std::to_string(f)));
	}
	for (const auto& k : KEYS)
		conf += std::string(conf.empty() ? "\"" : ",\"") + k.key + "\":[" + std::to_string(cfg(k.key)) + "," + std::to_string(k.fallback) + "," + std::to_string(k.low) + "," + std::to_string(k.high) + "]";
	for (const auto& [id, p] : g_pecas)
		if (gear(id))
			i += (i.empty() ? "[" : ",[") + std::to_string(id) + "," + std::to_string(p.faixa) + "," + (p.on && !itemedit_off(id) ? "1" : "0") + "," + (p.so ? "1" : "0") + "," + std::to_string(p.dung) + ",\"" + p.grupo + "\"," + std::to_string(p.dungq)
				+ "," + std::to_string(p.nivel) + "," + std::to_string(p.ling) + "," + (p.merc ? "1" : "0") + "]";
	std::vector<std::pair<int32, std::string>> ordem;
	for (const auto& [id, x] : g_sets)
		ordem.emplace_back(x.ordem, id);
	std::sort(ordem.begin(), ordem.end());
	for (const auto& [n, id] : ordem) {
		const s_set& x = g_sets[id];
		s += (s.empty() ? "[\"" : ",[\"") + id + "\",\"" + x.nome + "\"," + std::to_string(x.faixa) + "," + std::to_string(x.nivel) + ",\"" + x.texto + "\",\"" + x.vars + "\"," + (x.on ? "1" : "0") + ",\"" + x.armas + "\"]";
	}
	std::string t;
	for (const auto& x : TEC)
		t += (t.empty() ? "[" : ",[") + std::to_string(x.nv) + ",\"" + x.key + "\"," + std::to_string(cfg(x.key)) + "]";
	return "ok|{\"v\":" + std::to_string(g_cat) + ",\"l\":[" + l + "],\"rec\":[" + rec + "],\"nv\":[" + nv + "],\"cfg\":{" + conf + "},\"dung\":" + std::to_string(cfg("dung")) + ",\"pes\":" + std::to_string(cfg("pes"))
		+ ",\"tec\":[" + t + "],\"i\":[" + i + "],\"s\":[" + s + "]}";
}
std::string tenho(map_session_data* sd) {
	t_stock stock;
	for (const auto& [id, p] : g_pecas)
		stock[id];
	for (const auto& [id, x] : g_sets) {   // as armas de set podem vir do Arsenal, mas contam como peça do set
		const std::string text = x.vars + "." + x.armas;
		for (const char* c = text.c_str(); *c != 0;) {
			char* end = nullptr;
			const unsigned long n = std::strtoul(c, &end, 10);
			if (end != c && n > 1000 && gear(static_cast<uint32>(n)))
				stock[static_cast<t_itemid>(n)];
			c = end != c ? end : c + 1;
		}
	}
	read_stock(sd, stock, true);
	t_amounts out;
	for (const auto& [id, s] : stock)
		if (s.bag + s.kafra() > 0)
			out[id] = s.bag + s.kafra();
	for (const item& it : sd->inventory.u.items_inventory)   // o vestido não é material, mas é seu
		if (it.nameid != 0 && it.equip != 0 && stock.count(it.nameid) != 0)
			++out[it.nameid];
	return "ok|" + pairs(out);
}

// ------------------------------------------------------------------ administração

std::vector<uint32> ids_of(const std::string& text) {
	std::vector<uint32> out;
	std::istringstream in(text);
	for (std::string one; std::getline(in, one, ',') && out.size() < 5000;)
		if (int32 n = 0; number(one, 1, INT32_MAX, n))
			out.push_back(static_cast<uint32>(n));
	return out;
}
std::string incluir(std::istringstream& in, const std::string& by) {
	int32 faixa = 0, so = 0;
	uint32 dung = 0;
	std::string grupo, ids;
	in >> faixa >> so >> dung >> grupo >> ids;
	if (in.fail() || faixa < 1 || faixa >= FAIXAS || !safe(grupo, 200))
		return "err|Pedido inválido.";
	int32 n = 0;
	for (const uint32 id : ids_of(ids)) {
		if (!gear(id) || g_pecas.count(id) != 0)
			continue;
		s_peca p{ faixa, true, so != 0, dung, 0, grupo == "-" ? "" : grupo };
		if (!save_peca(id, p, by))
			return "err|Não consegui gravar; veja o log do servidor.";
		g_pecas[id] = p;
		if (p.so)
			nas_caixas(id, false);
		++n;
	}
	if (n > 0)
		changed();
	return "ok|" + std::to_string(n);
}
std::string muda(std::istringstream& in, const std::string& by) {
	static const std::set<std::string> CAMPOS = { "faixa", "on", "so", "dung", "dungq", "nivel", "ling", "merc" };
	std::string field, ids;
	uint32 v = 0;
	in >> field >> v >> ids;
	if (in.fail() || !CAMPOS.count(field) || (field == "faixa" && (v < 1 || v >= FAIXAS)))
		return "err|Pedido inválido.";
	if (field == "dungq" && v > 999)
		return "err|Use de 0 a 999.";
	if (field == "nivel" && v > OFICIO_MAX)
		return "err|Use de 0 (o da faixa) a " + std::to_string(OFICIO_MAX) + ".";
	if (const s_lingote* l = lingote_of(v); field == "ling" && v != 0 && (l == nullptr || !l->familia))
		return "err|Escolha um lingote de família, ou 0 para o rodízio.";
	if (field == "dung" && v != 0 && !plain_mat(v))
		return "err|Esse material não existe ou não empilha.";
	int32 n = 0;
	for (const uint32 id : ids_of(ids)) {
		const auto it = g_pecas.find(id);
		if (it == g_pecas.end())
			continue;
		s_peca p = it->second;
		if (field == "faixa") p.faixa = static_cast<int32>(v);
		else if (field == "on") p.on = v != 0;
		else if (field == "so") p.so = v != 0;
		else if (field == "dungq") p.dungq = static_cast<int32>(v);
		else if (field == "nivel") p.nivel = static_cast<int32>(v);
		else if (field == "ling") p.ling = v;
		else if (field == "merc") p.merc = v != 0;
		else p.dung = v;
		if (!save_peca(id, p, by))
			return "err|Não consegui gravar; veja o log do servidor.";
		if (p.so != it->second.so)
			nas_caixas(id, !p.so);
		it->second = p;
		++n;
	}
	if (n > 0)
		changed();
	return "ok|" + std::to_string(n);
}
std::string tira(std::istringstream& in) {
	std::string ids;
	in >> ids;
	int32 n = 0;
	for (const uint32 id : ids_of(ids)) {
		const auto it = g_pecas.find(id);
		if (it == g_pecas.end())
			continue;
		if (!run("DELETE FROM `midgard_ferreiro_item` WHERE `item_id` = " + std::to_string(id)))
			return "err|Não consegui gravar; veja o log do servidor.";
		if (it->second.so)
			nas_caixas(id, true);
		g_pecas.erase(it);
		++n;
	}
	if (n > 0)
		changed();
	return "ok|" + std::to_string(n);
}
std::string sets(const std::string& verb, std::istringstream& in, const std::string& by) {
	if (verb == "setnovo") {
		s_set s;
		in >> s.faixa >> s.nivel >> s.nome >> s.vars;
		if (in.fail() || s.faixa < 1 || s.faixa >= FAIXAS || s.nivel < 0 || s.nivel > 999 || !safe(s.nome, 240) || !safe(s.vars, 8000, ":|"))
			return "err|Pedido inválido.";
		std::string id;
		for (int32 k = 1; id.empty(); ++k)
			if (g_sets.count("x" + std::to_string(k)) == 0)
				id = "x" + std::to_string(k);
		for (const auto& [i, x] : g_sets)
			s.ordem = std::max(s.ordem, x.ordem + 1);
		if (!save_set(id, s, by))
			return "err|Não consegui gravar; veja o log do servidor.";
		g_sets[id] = s;
		changed();
		return "ok|\"" + id + "\"";
	}
	std::string id, field;
	int32 v = 0;
	in >> id;
	const auto it = g_sets.find(id);
	if (in.fail() || it == g_sets.end())
		return "err|Esse set não existe mais.";
	if (verb == "settira") {
		if (!run("DELETE FROM `midgard_ferreiro_set` WHERE `id` = '" + it->first + "'"))
			return "err|Não consegui gravar; veja o log do servidor.";
		g_sets.erase(it);
	} else {
		in >> field >> v;
		if (in.fail() || (field != "on" && field != "faixa") || v < 0 || v >= FAIXAS || (field == "faixa" && v < 1))
			return "err|Pedido inválido.";
		s_set s = it->second;
		if (field == "on") s.on = v != 0;
		else s.faixa = v;
		if (!save_set(id, s, by))
			return "err|Não consegui gravar; veja o log do servidor.";
		it->second = s;
	}
	changed();
	return "ok|1";
}
std::string ajustes(const std::string& verb, map_session_data* sd, std::istringstream& in, const std::string& by) {
	if (verb == "nivel") {
		int32 lv = 0;
		in >> lv;
		if (in.fail() || lv < 1 || lv > OFICIO_MAX)
			return "err|Use um nível de 1 a " + std::to_string(OFICIO_MAX) + ".";
		put(sd, "#FER_EXP", oficio_total(lv));
		return "ok|1";
	}
	if (verb == "rec") {
		int32 f = -1;
		std::string text;
		t_rec now{};
		in >> f >> text;
		if (in.fail() || f < 1 || f >= FAIXAS || !parse_rec(text, now))
			return "err|Receita inválida.";
		if (!set_config_str(MODULE, ("rec" + std::to_string(f)).c_str(), rec_text(now), by.c_str()))
			return "err|Não consegui gravar; veja o log do servidor.";
	} else {
		std::string text;
		in >> text;
		std::vector<std::pair<const char*, int32>> list;
		std::istringstream parts(text);
		for (std::string part; std::getline(parts, part, ',');) {
			const size_t cut = part.find('=');
			const auto k = std::find_if(std::begin(KEYS), std::end(KEYS), [&](const auto& it) { return part.substr(0, cut) == it.key; });
			int32 n = 0;
			if (k == std::end(KEYS) || cut == std::string::npos || !number(part.substr(cut + 1), k->low, k->high, n))
				return "err|" + (k == std::end(KEYS) ? std::string("Ajuste desconhecido") : std::string(k->key) + ": use de " + std::to_string(k->low) + " a " + std::to_string(k->high)) + ". Nada foi salvo.";
			list.emplace_back(k->key, n);
		}
		for (const auto& [key, n] : list)
			if (cfg(key) != n && !set_config_int(MODULE, key, n, by.c_str()))
				return "err|Não consegui gravar; veja o log do servidor.";
	}
	load_rec();
	changed();
	return "ok|1";
}

}  // namespace

void ferreiro_init() {
	g_last.clear();
	if (!ready())
		return;
	load_rec();
	semear();
	load_catalogo();
	semear_dungeons();
	semear_reliquias();
	semear_sets();
	npcedit_garante(MODULE, "Mestre Ferreiro", JT_4_M_JOB_BLACKSMITH, "A fornalha está acesa. O que vamos fazer hoje?");
}
void ferreiro_final() {
	g_last.clear();
	g_pecas.clear();
	g_sets.clear();
}

void ferreiro_kill(const mob_data& md, map_session_data* sd) {
	if (!active() || md.get_bosstype() != BOSSTYPE_MVP || md.level < cfg("titan_nv"))
		return;
	const int32 one = cfg("titan");
	if (one <= 0 || rnd_value(1, one) != 1 || item_db.find(FER_TITAN) == nullptr)
		return;
	item it = novo(FER_TITAN, 1);
	origin_scope scope("mob_drop", md.mob_id);
	if (pc_additem(sd, &it, 1, LOG_TYPE_PICKDROP_PLAYER) != ADDITEM_SUCCESS)
		map_addflooritem(&it, 1, sd->m, sd->x, sd->y, sd->status.char_id, 0, 0, 4, 0);
}

bool ferreiro_faz(uint32 id) {
	const s_peca* p = active() ? peca_of(id) : nullptr;
	return p != nullptr ? !p->merc : active() && lingote_of(id) != nullptr;
}

std::vector<s_prato> ferreiro_pratos() {
	std::vector<s_prato> out;
	if (!active())
		return out;
	load_rec();
	auto of = [&](uint32 id, const t_amounts& mats) {
		s_prato p{ id, {} };
		for (const auto& [m, n] : mats)
			p.need.emplace_back(static_cast<uint32>(m), static_cast<uint32>(n));
		out.push_back(std::move(p));
	};
	if (cfg("titan") > 0)
		of(FER_TITAN, {});
	for (const s_lingote& l : LINGOTES) {
		t_amounts mats;
		for (const auto& [m, n] : l.mats)
			mats[m] += n;
		of(l.item, mats);
	}
	for (const auto& [id, p] : g_pecas)
		if (peca_of(id) != nullptr)
			if (const s_custo c = custo_de(id, p, 0); c.falta == 0)
				of(id, c.mats);
	return out;
}

int32 ferreiro_ui(const int32 fd, map_session_data* sd, const char* message) {
	if (sd == nullptr || message == nullptr)
		return -1;
	std::istringstream in(message);
	std::string req, verb, out;
	in >> req >> verb;
	if (in.fail() || req.size() > 15 || req.find_first_not_of("0123456789") != std::string::npos)
		return -1;
	load_rec();
	static const std::set<std::string> ADM = { "incluir", "muda", "tira", "setnovo", "setmuda", "settira", "rec", "cfgset", "nivel" }, FAZ = { "acende", "coleta", "apaga", "fazer", "refundir" };
	if (!active())
		out = "err|O Ferreiro está desligado. Ligue com @midgard enable ferreiro.";
	else if (!sd->vars_ok || population_engine_is_population_pc(sd->id))
		out = "err|Personagem ainda carregando.";
	else if (verb == "estado")
		out = estado(sd, read_source(in));
	else if (verb == "catalogo")
		out = catalogo();
	else if (verb == "tenho")
		out = tenho(sd);
	else if (ADM.count(verb) != 0) {
		const std::string by = "gm:" + std::to_string(sd->status.char_id);
		out = pc_get_group_level(sd) < ADMIN ? "err|Só para administradores." : verb == "incluir" ? incluir(in, by) : verb == "muda" ? muda(in, by) : verb == "tira" ? tira(in)
			: verb.rfind("set", 0) == 0 ? sets(verb, in, by) : ajustes(verb, sd, in, by);
	} else if (FAZ.count(verb) == 0)
		out = "err|Pedido desconhecido.";
	else {
		const std::string text = message;   // a senha é a última palavra
		const size_t cut = text.find_last_not_of(' '), at = text.find_last_of(' ', cut);
		const std::string key = verb + " " + text.substr(at + 1, cut - at);
		auto& last = g_last[sd->status.char_id];
		if (last.first == key)
			out = last.second;
		else if (pc_cant_act(sd) || pc_isdead(sd) || sd->mail.item[0].nameid != 0)
			out = "err|Feche loja, troca, correio ou conversa com NPC. Nada foi gasto.";
		else if (const std::string far = oficio_recusa(*sd, MODULE, cfg("npc") != 0); !far.empty())
			out = "err|" + far + " Nada foi gasto.";
		else {
			out = verb == "acende" ? acende(sd, in) : verb == "coleta" ? coleta(sd, in) : verb == "apaga" ? apaga(sd, in) : verb == "refundir" ? refundir(sd, in) : fazer(sd, in);
			if (out.rfind("ok", 0) == 0)
				last = { key, out };
		}
	}
	ui_reply(fd, req.c_str(), out);
	return 0;
}

}  // namespace midgard
