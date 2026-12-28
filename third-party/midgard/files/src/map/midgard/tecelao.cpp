// Midgard -- Tecelão (épico 91). Ver tecelao.hpp.
#include "tecelao.hpp"

#include <algorithm>
#include <cmath>
#include <map>
#include <set>
#include <sstream>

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
#include "armario.hpp"
#include "atlas.hpp"
#include "banco.hpp"
#include "craft.hpp"
#include "itemedit.hpp"
#include "midgard.hpp"
#include "npcedit.hpp"
#include "observatory.hpp"
#include "oficio_npc.hpp"
#include "stock.hpp"
#include "tecelao_dados.hpp"

namespace midgard {
namespace {

using namespace craft;

constexpr const char* MODULE = "tecelao";
constexpr int32 ADMIN = 99, MAX_TECER = 999;
constexpr int32 EXP_TECIDO = 1500, EXP_BROCADO = 4000, EXP_VISUAL[3] = { 1000, 1800, 6000 };

constexpr struct { const char* key; int32 fallback, low, high; } KEYS[] = {
	{ "npc", 1, 0, 1 },              // 1 = só perto do tecelão
	{ "exp", 100, 10, 2000 },        // EXP de Tecelão, em %
	{ "chance", 300, 1, 100000 },    // fio: 1 em N mortes do monstro certo
	{ "fio", 2, 1, 20 },             // fios de cada tipo por tecido (dois tipos)
	{ "tdust", 50, 0, 100000 },      // Essence Dust por tecido
	{ "extra", 50, 0, 1000 },        // chance de um tecido a mais, em ‰
	{ "extra_nv", 2, 0, 100 },       // e quanto ela cresce por nível
	{ "comum", 2, 1, 30 }, { "cdust", 100, 0, 1000000 }, { "czeny", 500000, 0, 999999999 },    // visual comum: tecidos, Dust, zeny
	{ "raro", 3, 1, 30 }, { "rdust", 200, 0, 1000000 }, { "rzeny", 1000000, 0, 999999999 },    // visual raro
	{ "bfio", 2, 1, 20 }, { "bdust", 200, 0, 100000 },    // brocado: Eclipse Thread (mais um Angel Silk e um Phantom Velvet) e Dust
	{ "lend", 3, 1, 30 }, { "ldust", 400, 0, 1000000 }, { "lzeny", 3000000, 0, 999999999 },    // visual lendário
};
int32 cfg(const std::string& key) {
	for (const auto& k : KEYS)
		if (key == k.key)
			return static_cast<int32>(std::clamp<int64>(config_int(MODULE, k.key, k.fallback), k.low, k.high));
	return 0;
}
bool active() { return ready() && config_int(MODULE, "enabled", 1) != 0; }

// ------------------------------------------------------------------ catálogo

struct s_visual {
	int32 raro = 0;   ///< 0 comum, 1 raro, 2 lendário
	bool on = true;
};
std::map<uint32, s_visual> g_visuais;
uint32 g_cat = 1;

bool run(const std::string& sql) {
	if (SQL_ERROR != Sql_QueryStr(mmysql_handle, sql.c_str()))
		return true;
	Sql_ShowDebug(mmysql_handle);
	return false;
}
/// Aparece na cabeça ou na capa.
bool veste(uint32 id) {
	const std::shared_ptr<item_data> d = item_db.find(id);
	constexpr uint32 LUGARES = EQP_HEAD_TOP | EQP_HEAD_MID | EQP_HEAD_LOW | EQP_GARMENT | EQP_COSTUME_HEAD_TOP | EQP_COSTUME_HEAD_MID | EQP_COSTUME_HEAD_LOW | EQP_COSTUME_GARMENT;
	return d != nullptr && d->type == IT_ARMOR && (d->equip & LUGARES) != 0;
}
const s_visual* visual_of(uint32 id) {
	const auto it = g_visuais.find(id);
	return it != g_visuais.end() && it->second.on && veste(id) && !itemedit_off(id) ? &it->second : nullptr;
}
std::string row_sql(uint32 id, const s_visual& v, const std::string& by) {
	return "(" + std::to_string(id) + "," + std::to_string(v.raro) + "," + (v.on ? "1" : "0") + ",'" + by + "',UTC_TIMESTAMP())";
}
bool save(const std::map<uint32, s_visual>& list, const std::string& by) {
	std::string values;
	for (const auto& [id, v] : list)
		values += (values.empty() ? "" : ",") + row_sql(id, v, by);
	return values.empty() || run("INSERT INTO `midgard_tecelao_visual` (`item_id`, `raro`, `ativo`, `por`, `at`) VALUES " + values
		+ " ON DUPLICATE KEY UPDATE `raro` = VALUES(`raro`), `ativo` = VALUES(`ativo`), `por` = VALUES(`por`), `at` = VALUES(`at`)");
}
void changed() {
	++g_cat;
	banco_changed();
	tell_all("@@event tecelao catalogo");
}
void load() {
	g_visuais.clear();
	if (!run("SELECT `item_id`, `raro`, `ativo` FROM `midgard_tecelao_visual`"))
		return;
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		char* d[3] = {};
		for (size_t i = 0; i < 3; ++i)
			Sql_GetData(mmysql_handle, i, &d[i], nullptr);
		g_visuais[static_cast<uint32>(std::strtoul(d[0] != nullptr ? d[0] : "0", nullptr, 10))] = { d[1] != nullptr ? std::clamp(std::atoi(d[1]), 0, 2) : 0, d[2] != nullptr && *d[2] == '1' };
	}
	Sql_FreeResult(mmysql_handle);
}
/// O schema v57 já trouxe os visuais que o Ferreiro fazia. Banco novo: entra a primeira seleção, uma vez só.
void semear() {
	if (config_int(MODULE, "semeado", 0) != 0)
		return;
	if (g_visuais.empty()) {
		std::map<uint32, s_visual> list;
		for (const auto& [id, raro] : SEED_VISUAIS)
			list[id] = { raro, true };
		if (!save(list, MODULE))
			return;
		g_visuais = list;
	}
	set_config_int(MODULE, "semeado", 1, MODULE);
	ShowStatus("Midgard: tecelao: %u visuais na lista.\n", static_cast<uint32>(g_visuais.size()));
}

/// A faixa lendária (#1521) entra uma vez só; depois a lista é do admin.
void semear_lendarios() {
	if (config_int(MODULE, "lendarios", 0) != 0)
		return;
	std::map<uint32, s_visual> list;
	for (const uint32 id : SEED_LENDARIOS)
		if (g_visuais.count(id) == 0 && veste(id))
			list[id] = { 2, true };
	if (!save(list, MODULE))
		return;
	g_visuais.insert(list.begin(), list.end());
	set_config_int(MODULE, "lendarios", 1, MODULE);
}

const s_fio* fio_of(uint32 id) {
	for (const s_fio& f : FIOS)
		if (f.item == id)
			return &f;
	return nullptr;
}
bool tecido(uint32 id) { return id == BROCADO || std::find(std::begin(TECIDOS), std::end(TECIDOS), id) != std::end(TECIDOS); }
/// A chance do fio mora no map_drops (é o que o monstro, o Atlas e o Bestiário leem); a configuração manda nela.
void aplica_chance() {
	const uint32 rate = std::max<uint32>(1, static_cast<uint32>(std::lround(100000. / cfg("chance"))));
	bool mudou = false;
	for (const auto& [m, extra] : map_drop_db)
		for (auto& [mob, drops] : extra->specific)
			for (auto& [k, d] : drops)
				if (d != nullptr && d->rate != rate && fio_of(static_cast<uint32>(d->nameid)) != nullptr) {
					d->rate = rate;
					mudou = true;
				}
	if (mudou) {
		atlas_drops_changed();
		banco_changed();
	}
}

// ------------------------------------------------------------------ conta

int64 reg_of(const char* name) { return reference_uid(add_str(name), 0); }
int64 get(const map_session_data* sd, const char* name) { return pc_readaccountreg(sd, reg_of(name)); }
void put(map_session_data* sd, const char* name, int64 v) { pc_setaccountreg(sd, reg_of(name), v); }
int32 level_of(const map_session_data* sd) { return oficio_level(get(sd, "#TEC_EXP")); }
int64 give_exp(map_session_data* sd, int64 n) {
	n = n * cfg("exp") / 100;
	put(sd, "#TEC_EXP", get(sd, "#TEC_EXP") + n);
	return n;
}
int32 chance_extra(int32 lv) { return std::min(1000, cfg("extra") + cfg("extra_nv") * lv); }

struct s_custo {
	t_amounts mats;
	int64 dust = 0, zeny = 0;
};
s_custo custo_tecido(int32 k, int64 n) {
	s_custo c;
	if (k == 3) {
		c.mats = { { FIO_ECLIPSE, cfg("bfio") * n }, { TECIDOS[0], n }, { TECIDOS[2], n } };
		c.dust = static_cast<int64>(cfg("bdust")) * n;
		return c;
	}
	for (const s_fio& f : FIOS)
		if (f.tecido == k)
			c.mats[f.item] += static_cast<int64>(cfg("fio")) * n;
	c.dust = static_cast<int64>(cfg("tdust")) * n;
	return c;
}
uint32 item_tecido(int32 k) { return k == 3 ? BROCADO : TECIDOS[k]; }
s_custo custo_visual(uint32 id, int32 raro) {
	s_custo c;
	if (raro == 2) {
		c.mats[BROCADO] = cfg("lend");
		c.dust = cfg("ldust");
		c.zeny = cfg("lzeny");
		return c;
	}
	const int32 n = cfg(raro ? "raro" : "comum");
	for (int32 k = 0; k < 3; ++k)
		if (const int32 q = raro ? n / 3 + (k < n % 3 ? 1 : 0) : static_cast<int32>(id % 3) == k ? n : 0; q > 0)
			c.mats[TECIDOS[k]] = q;
	c.dust = cfg(raro ? "rdust" : "cdust");
	c.zeny = cfg(raro ? "rzeny" : "czeny");
	return c;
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
/// Confere e tira tudo; faltando alguma coisa, nada sai. "" = pago.
std::string paga(map_session_data* sd, const s_custo& c, int32 src) {
	const int64 dust = pc_readaccountreg(sd, reg_of("#MG_DUST"));
	if (dust < c.dust)
		return "Falta Essence Dust. Nada foi gasto.";
	if (sd->status.zeny < c.zeny)
		return "Falta zeny. Nada foi gasto.";
	if (std::string why; !spend(sd, c.mats, src, MODULE, why))
		return why;
	if (c.dust > 0) {
		pc_setaccountreg(sd, reg_of("#MG_DUST"), dust - c.dust);
		obs_workshop(*sd, "dust", MODULE, "", 1, -c.dust);
	}
	if (c.zeny > 0) {
		const zeny_source_scope source(MODULE);
		pc_payzeny(sd, static_cast<int32>(c.zeny), LOG_TYPE_CONSUME);
	}
	return "";
}

std::string tecer(map_session_data* sd, std::istringstream& in) {
	int32 k = -1, n = 0, src = SRC_BAG;
	in >> k >> n >> src;
	if (in.fail() || k < 0 || k > 3 || n < 1 || n > MAX_TECER)
		return "err|Pedido inválido.";
	if (!fits(sd, { { item_tecido(k), n * 2 } }, 0))   // com folga para os que saírem a mais
		return "err|Sem espaço ou peso livre na mochila. Nada foi gasto.";
	const s_custo c = custo_tecido(k, n);
	if (const std::string why = paga(sd, c, src); !why.empty())
		return "err|" + why;
	const int32 was = level_of(sd), chance = chance_extra(was);
	int32 mais = 0;
	for (int32 i = 0; i < n; ++i)
		mais += static_cast<int32>(rnd() % 1000) < chance ? 1 : 0;
	deliver(sd, { novo(item_tecido(k), n + mais) }, MODULE);
	const int64 xp = give_exp(sd, static_cast<int64>(k == 3 ? EXP_BROCADO : EXP_TECIDO) * n);
	put(sd, "#TEC_PAN", get(sd, "#TEC_PAN") + n);
	obs_workshop(*sd, "workshop", MODULE, std::to_string(item_tecido(k)), n, n + mais);
	journal(sd, "tecelao.tecer", "{\"item\":" + std::to_string(item_tecido(k)) + ",\"n\":" + std::to_string(n) + ",\"extra\":" + std::to_string(mais) + ",\"use\":" + pairs(c.mats) + ",\"dust\":" + std::to_string(c.dust) + "}");
	return "ok|{\"item\":" + std::to_string(item_tecido(k)) + ",\"n\":" + std::to_string(n + mais) + ",\"extra\":" + std::to_string(mais) + ",\"xp\":" + std::to_string(xp) + ",\"lv\":[" + std::to_string(was) + "," + std::to_string(level_of(sd)) + "]}";
}

std::string fazer(map_session_data* sd, std::istringstream& in) {
	uint32 id = 0;
	int32 src = SRC_BAG;
	in >> id >> src;
	const s_visual* v = in.fail() ? nullptr : visual_of(id);
	if (v == nullptr)
		return "err|O Tecelão não faz este visual.";
	if (!fits(sd, { { id, 1 } }, 0))
		return "err|Sem espaço ou peso livre na mochila. Nada foi gasto.";
	const s_custo c = custo_visual(id, v->raro);
	if (const std::string why = paga(sd, c, src); !why.empty())
		return "err|" + why;
	const int32 was = level_of(sd);
	deliver(sd, { novo(id, 1) }, MODULE);
	const bool reg = armario_registra(*sd, id);
	const int64 xp = give_exp(sd, EXP_VISUAL[v->raro]);
	put(sd, "#TEC_VIS", get(sd, "#TEC_VIS") + 1);
	obs_workshop(*sd, "workshop", MODULE, std::to_string(id), 1, 1);
	journal(sd, "tecelao.fazer", "{\"item\":" + std::to_string(id) + ",\"use\":" + pairs(c.mats) + ",\"dust\":" + std::to_string(c.dust) + ",\"zeny\":" + std::to_string(c.zeny) + "}");
	return "ok|{\"item\":" + std::to_string(id) + ",\"xp\":" + std::to_string(xp) + ",\"lv\":[" + std::to_string(was) + "," + std::to_string(level_of(sd)) + "],\"reg\":" + (reg ? "1" : "0") + "}";
}

// ------------------------------------------------------------------ respostas

std::string estado(map_session_data* sd, int32 src) {
	t_stock stock;
	for (const s_fio& f : FIOS)
		stock[f.item];
	for (const uint32 id : TECIDOS)
		stock[id];
	stock[BROCADO];
	stock[FIO_ECLIPSE];
	read_stock(sd, stock, src != SRC_BAG);
	t_amounts bag;
	for (const auto& [id, s] : stock)
		if (s.bag > 0)
			bag[id] = s.bag;
	for (auto it = stock.begin(); it != stock.end();)
		it = it->second.kafra() > 0 ? std::next(it) : stock.erase(it);
	const int64 exp = get(sd, "#TEC_EXP");
	const int32 lv = oficio_level(exp);
	return "ok|{\"exp\":" + std::to_string(exp) + ",\"lv\":" + std::to_string(lv) + ",\"next\":[" + std::to_string(exp - oficio_total(lv)) + "," + std::to_string(lv < OFICIO_MAX ? oficio_need(lv) : 0) + "],\"max\":"
		+ std::to_string(OFICIO_MAX) + ",\"admin\":" + (pc_get_group_level(sd) >= ADMIN ? "1" : "0") + ",\"zeny\":" + std::to_string(sd->status.zeny) + ",\"dust\":" + std::to_string(pc_readaccountreg(sd, reg_of("#MG_DUST")))
		+ ",\"weight\":[" + std::to_string(sd->weight) + "," + std::to_string(sd->max_weight) + "],\"free\":" + std::to_string(pc_inventoryblank(sd)) + ",\"npc\":" + oficio_json(*sd, MODULE, cfg("npc") != 0)
		+ ",\"extra\":" + std::to_string(chance_extra(lv)) + ",\"cat\":" + std::to_string(g_cat) + ",\"feitos\":[" + std::to_string(get(sd, "#TEC_PAN")) + "," + std::to_string(get(sd, "#TEC_VIS")) + "],\"bag\":" + pairs(bag)
		+ ",\"kafra\":" + stock_json(stock) + "}";
}
std::string catalogo() {
	std::string conf, f, t, i;
	for (const auto& k : KEYS)
		conf += std::string(conf.empty() ? "\"" : ",\"") + k.key + "\":[" + std::to_string(cfg(k.key)) + "," + std::to_string(k.fallback) + "," + std::to_string(k.low) + "," + std::to_string(k.high) + "]";
	for (const s_fio& x : FIOS) {
		std::string m;
		for (const auto& [mob, map] : x.mobs)
			m += (m.empty() ? "[" : ",[") + std::to_string(mob) + ",\"" + map + "\"]";
		f += (f.empty() ? "[" : ",[") + std::to_string(x.item) + "," + std::to_string(x.tecido) + ",[" + m + "]]";
	}
	std::string b;
	for (const auto& [m, n] : custo_tecido(3, 1).mats)
		b += (b.empty() ? "[" : ",[") + std::to_string(m) + "," + std::to_string(n) + "]";
	for (const uint32 id : TECIDOS)
		t += (t.empty() ? "" : ",") + std::to_string(id);
	for (const auto& [id, v] : g_visuais)
		if (veste(id))
			i += (i.empty() ? "[" : ",[") + std::to_string(id) + "," + std::to_string(v.raro) + "," + (v.on && !itemedit_off(id) ? "1" : "0") + "]";
	return "ok|{\"v\":" + std::to_string(g_cat) + ",\"cfg\":{" + conf + "},\"f\":[" + f + "],\"t\":[" + t + "],\"b\":[" + std::to_string(BROCADO) + ",[" + b + "]],\"i\":[" + i + "]}";
}

// ------------------------------------------------------------------ administração

std::string admin(const std::string& verb, map_session_data* sd, std::istringstream& in) {
	const std::string by = "gm:" + std::to_string(sd->status.char_id);
	if (verb == "nivel") {
		int32 lv = 0;
		in >> lv;
		if (in.fail() || lv < 1 || lv > OFICIO_MAX)
			return "err|Use um nível de 1 a " + std::to_string(OFICIO_MAX) + ".";
		put(sd, "#TEC_EXP", oficio_total(lv));
		return "ok|1";
	}
	if (verb == "cfgset") {
		std::string text;
		in >> text;
		std::vector<std::pair<const char*, int32>> list;
		std::istringstream parts(text);
		for (std::string part; std::getline(parts, part, ',');) {
			const size_t cut = part.find('=');
			const auto k = std::find_if(std::begin(KEYS), std::end(KEYS), [&](const auto& it) { return part.substr(0, cut) == it.key; });
			int32 n = 0;
			if (k == std::end(KEYS) || cut == std::string::npos || !number(part.substr(cut + 1), k->low, k->high, n))
				return "err|" + (k == std::end(KEYS) ? std::string("Ajuste desconhecido") : "Use de " + std::to_string(k->low) + " a " + std::to_string(k->high)) + ". Nada foi salvo.";
			list.emplace_back(k->key, n);
		}
		for (const auto& [key, n] : list)
			if (cfg(key) != n && !set_config_int(MODULE, key, n, by.c_str()))
				return "err|Não consegui gravar; veja o log do servidor.";
		aplica_chance();
		changed();
		return "ok|1";
	}
	std::string field, ids;
	int32 v = 0;
	if (verb == "muda")
		in >> field;
	if (verb != "tira")
		in >> v;
	in >> ids;
	if (in.fail() || v < 0 || v > (field == "on" ? 1 : 2) || (verb == "muda" && field != "raro" && field != "on"))
		return "err|Pedido inválido.";
	std::map<uint32, s_visual> list;
	std::istringstream parts(ids);
	for (std::string one; std::getline(parts, one, ',') && list.size() < 5000;) {
		int32 id = 0;
		if (!number(one, 1, INT32_MAX, id))
			continue;
		const auto it = g_visuais.find(static_cast<uint32>(id));
		if (verb == "incluir" ? it != g_visuais.end() || !veste(static_cast<uint32>(id)) : it == g_visuais.end())
			continue;
		s_visual now = verb == "incluir" ? s_visual{ v, true } : it->second;
		if (verb == "muda")
			field == "raro" ? static_cast<void>(now.raro = v) : static_cast<void>(now.on = v != 0);
		list[static_cast<uint32>(id)] = now;
	}
	if (verb == "tira" && !list.empty()) {
		std::string in_list;
		for (const auto& [id, x] : list)
			in_list += (in_list.empty() ? "" : ",") + std::to_string(id);
		if (!run("DELETE FROM `midgard_tecelao_visual` WHERE `item_id` IN (" + in_list + ")"))
			return "err|Não consegui gravar; veja o log do servidor.";
		for (const auto& [id, x] : list)
			g_visuais.erase(id);
	} else {
		if (!save(list, by))
			return "err|Não consegui gravar; veja o log do servidor.";
		for (const auto& [id, x] : list)
			g_visuais[id] = x;
	}
	if (!list.empty())
		changed();
	return "ok|" + std::to_string(list.size());
}

}  // namespace

void tecelao_init() {
	g_last.clear();
	g_visuais.clear();
	if (!ready())
		return;
	load();
	semear();
	semear_lendarios();
	aplica_chance();
	npcedit_garante(MODULE, "Mestre Tecelão", JT_4_F_CHNDRESS1, "Traga os fios certos, e eu faço o resto. Que visual vai ser?");
}
void tecelao_final() {
	g_last.clear();
	g_visuais.clear();
}

bool tecelao_faz(uint32 id) { return active() && (visual_of(id) != nullptr || tecido(id) || fio_of(id) != nullptr); }

std::vector<s_prato> tecelao_pratos() {
	std::vector<s_prato> out;
	if (!active())
		return out;
	auto of = [&](uint32 id, const t_amounts& mats) {
		s_prato p{ id, {} };
		for (const auto& [m, n] : mats)
			p.need.emplace_back(static_cast<uint32>(m), static_cast<uint32>(n));
		out.push_back(std::move(p));
	};
	for (int32 k = 0; k < 4; ++k)
		of(item_tecido(k), custo_tecido(k, 1).mats);
	for (const auto& [id, v] : g_visuais)
		if (visual_of(id) != nullptr)
			of(id, custo_visual(id, v.raro).mats);
	return out;
}

int32 tecelao_ui(const int32 fd, map_session_data* sd, const char* message) {
	if (sd == nullptr || message == nullptr)
		return -1;
	std::istringstream in(message);
	std::string req, verb, out;
	in >> req >> verb;
	if (in.fail() || req.size() > 15 || req.find_first_not_of("0123456789") != std::string::npos)
		return -1;
	static const std::set<std::string> ADM = { "incluir", "muda", "tira", "cfgset", "nivel" };
	if (!active())
		out = "err|O Tecelão está desligado. Ligue com @midgard enable tecelao.";
	else if (!sd->vars_ok || population_engine_is_population_pc(sd->id))
		out = "err|Personagem ainda carregando.";
	else if (verb == "estado")
		out = estado(sd, read_source(in));
	else if (verb == "catalogo")
		out = catalogo();
	else if (ADM.count(verb) != 0)
		out = pc_get_group_level(sd) < ADMIN ? "err|Só para administradores." : admin(verb, sd, in);
	else if (verb != "tecer" && verb != "fazer")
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
			out = verb == "tecer" ? tecer(sd, in) : fazer(sd, in);
			if (out.rfind("ok", 0) == 0)
				last = { key, out };
		}
	}
	ui_reply(fd, req.c_str(), out);
	return 0;
}

}  // namespace midgard
