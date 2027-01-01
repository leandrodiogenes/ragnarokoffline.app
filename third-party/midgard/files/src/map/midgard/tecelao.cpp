// Midgard -- Tecelão (épico 91). Ver tecelao.hpp.
#include "tecelao.hpp"

#include <algorithm>
#include <cmath>
#include <cstring>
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
#include "grupo.hpp"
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
	{ "coltec", 1, 0, 50 }, { "coldust", 300, 0, 1000000 }, { "colbroc", 1, 0, 20 },    // prêmio da coleção (#1782): tecidos de cada tipo, Dust e, na lendária, brocados
	// técnicas (#1711), cada uma no nível de TEC; 0 = desligada
	{ "linha", 50, 0, 100 },         // % a menos de Dust nos três tecidos comuns
	{ "troca", 3, 0, 50 },           // fios iguais por um de outro tipo
	{ "retalho", 20, 0, 100 },       // % de chance de o visual devolver um tecido
	{ "fregues", 25, 0, 90 },        // % a menos de Dust e zeny nos visuais
	{ "olho", 25, 0, 500 },          // % a mais na chance dos fios
	{ "desfia", 2, 0, 20 },          // visuais por tecido ao desfiar
};
constexpr struct { const char* key; int32 nv; } TEC[] = { { "linha", 10 }, { "troca", 30 }, { "retalho", 40 }, { "fregues", 50 }, { "olho", 60 }, { "desfia", 80 } };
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
/// Aparece na cabeça ou na capa, ou é uma carta de efeito ou pegada (#1719).
bool veste(uint32 id) {
	if (armario_carta(id))
		return true;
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

/// Efeitos e pegadas (#1719): entram uma vez só; depois a lista é do admin.
void semear_efeitos() {
	if (config_int(MODULE, "efeitos", 0) != 0)
		return;
	std::map<uint32, s_visual> list;
	for (const auto& [id, raro] : SEED_EFEITOS)
		if (g_visuais.count(id) == 0 && veste(id))
			list[id] = { raro, true };
	if (!save(list, MODULE))
		return;
	g_visuais.insert(list.begin(), list.end());
	set_config_int(MODULE, "efeitos", 1, MODULE);
	ShowStatus("Midgard: tecelao: %u efeitos e pegadas na lista.\n", static_cast<uint32>(list.size()));
}

/// Os que só a loja de cash tinha (#1856): mais uma leva, também uma vez só.
void semear_loja() {
	if (config_int(MODULE, "da_loja", 0) != 0)
		return;
	std::map<uint32, s_visual> list;
	for (const auto& [id, raro] : SEED_LOJA)
		if (g_visuais.count(id) == 0 && veste(id))
			list[id] = { raro, true };
	if (!save(list, MODULE))
		return;
	g_visuais.insert(list.begin(), list.end());
	set_config_int(MODULE, "da_loja", 1, MODULE);
	ShowStatus("Midgard: tecelao: %u visuais da loja de cash na lista.\n", static_cast<uint32>(list.size()));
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
/// `lv` só muda o Dust e o zeny (técnicas do 10 e do 50); 0 = o preço cheio.
s_custo custo_tecido(int32 k, int64 n, int32 lv = 0) {
	s_custo c;
	if (k == 3) {
		c.mats = { { FIO_ECLIPSE, cfg("bfio") * n }, { TECIDOS[0], n }, { TECIDOS[2], n } };
		c.dust = static_cast<int64>(cfg("bdust")) * n;
		return c;
	}
	for (const s_fio& f : FIOS)
		if (f.tecido == k)
			c.mats[f.item] += static_cast<int64>(cfg("fio")) * n;
	c.dust = static_cast<int64>(cfg("tdust")) * (100 - tec("linha", lv)) / 100 * n;
	return c;
}
uint32 item_tecido(int32 k) { return k == 3 ? BROCADO : TECIDOS[k]; }
s_custo custo_visual(uint32 id, int32 raro, int32 lv = 0) {
	s_custo c;
	const int32 paga = 100 - tec("fregues", lv);
	if (raro == 2) {
		c.mats[BROCADO] = cfg("lend");
		c.dust = static_cast<int64>(cfg("ldust")) * paga / 100;
		c.zeny = static_cast<int64>(cfg("lzeny")) * paga / 100;
		return c;
	}
	const int32 n = cfg(raro ? "raro" : "comum");
	for (int32 k = 0; k < 3; ++k)
		if (const int32 q = raro ? n / 3 + (k < n % 3 ? 1 : 0) : static_cast<int32>(id % 3) == k ? n : 0; q > 0)
			c.mats[TECIDOS[k]] = q;
	c.dust = static_cast<int64>(cfg(raro ? "rdust" : "cdust")) * paga / 100;
	c.zeny = static_cast<int64>(cfg(raro ? "rzeny" : "czeny")) * paga / 100;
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
	const int32 was = level_of(sd);
	const s_custo c = custo_tecido(k, n, was);
	if (const std::string why = paga(sd, c, src); !why.empty())
		return "err|" + why;
	const int32 chance = chance_extra(was);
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

/// Quantos deste visual a conta fez e ainda não desfiou: só o que saiu daqui vira tecido.
std::string feito_reg(uint32 id) { return "#TEC_R" + std::to_string(id); }
/// O tecido que o Retalhos devolve: o do visual. O lendário devolve um dos dois comuns do brocado, nunca o brocado.
uint32 retalho_de(uint32 id, int32 raro) { return TECIDOS[raro == 2 ? (rnd() % 2) * 2 : raro == 1 ? rnd() % 3 : id % 3]; }

std::string trocar(map_session_data* sd, std::istringstream& in) {
	uint32 de = 0, para = 0;
	int32 n = 0, src = SRC_BAG;
	in >> de >> para >> n >> src;
	const int32 cada = tec("troca", level_of(sd));
	if (in.fail() || n < 1 || n > MAX_TECER || de == para || fio_of(de) == nullptr || fio_of(para) == nullptr)
		return "err|Escolha dois fios diferentes. O Eclipse Thread não entra na troca.";
	if (cada <= 0)
		return "err|A Troca de fios é a técnica do nível 30 de Tecelão.";
	if (!fits(sd, { { para, n } }, 0))
		return "err|Sem espaço ou peso livre na mochila. Nada foi gasto.";
	const int64 gasta = static_cast<int64>(cada) * n;
	if (std::string why; !spend(sd, { { de, gasta } }, src, MODULE, why))
		return "err|" + why;
	deliver(sd, { novo(para, n) }, MODULE);
	journal(sd, "tecelao.trocar", "{\"de\":" + std::to_string(de) + ",\"gastou\":" + std::to_string(gasta) + ",\"para\":" + std::to_string(para) + ",\"n\":" + std::to_string(n) + "}");
	return "ok|{\"item\":" + std::to_string(para) + ",\"n\":" + std::to_string(n) + ",\"gastou\":" + std::to_string(gasta) + "}";
}

/// Pode desfiar este visual? Feito por esta conta, já no Armário e sem fio do Eclipse. O item em si passa pelo nao_limpa.
bool desfiavel(const map_session_data* sd, uint32 id) {
	const auto it = g_visuais.find(id);
	return it != g_visuais.end() && it->second.raro != 2 && get(sd, feito_reg(id).c_str()) > 0 && armario_tem(*sd, id);
}
/// O que está na mochila e dá para desfiar.
t_amounts desfiaveis(const map_session_data* sd) {
	t_amounts out;
	for (const item& x : sd->inventory.u.items_inventory)
		if (x.nameid != 0 && x.amount > 0 && desfiavel(sd, static_cast<uint32>(x.nameid)) && nao_limpa(x) == nullptr)
			if (int64& n = out[x.nameid]; n < get(sd, feito_reg(static_cast<uint32>(x.nameid)).c_str()))
				++n;
	return out;
}
std::string desfiar(map_session_data* sd, std::istringstream& in) {
	int32 k = -1;
	std::string ids;
	in >> k >> ids;
	const int32 cada = tec("desfia", level_of(sd));
	if (in.fail() || k < 0 || k > 2)
		return "err|Pedido inválido.";
	if (cada <= 0)
		return "err|Desfiar é a técnica do nível 80 de Tecelão.";
	std::map<uint32, int32> pede;
	int32 total = 0;
	std::istringstream parts(ids);
	for (std::string one; std::getline(parts, one, ',');) {
		int32 id = 0;
		if (!number(one, 1, INT32_MAX, id) || ++total > 100)
			return "err|Pedido inválido.";
		++pede[static_cast<uint32>(id)];
	}
	if (total < cada || total % cada != 0)
		return "err|Marque de " + std::to_string(cada) + " em " + std::to_string(cada) + " visuais.";
	const t_amounts tem = desfiaveis(sd);
	for (const auto& [id, n] : pede)
		if (const auto it = tem.find(id); it == tem.end() || it->second < n)
			return "err|Só dá para desfiar visual que você fez, já no Armário, na mochila e sem uso. Nada foi desfiado.";
	const uint32 sai = TECIDOS[k];
	const int32 n = total / cada;
	if (!fits(sd, { { sai, n } }, 0))
		return "err|Sem espaço ou peso livre na mochila. Nada foi desfiado.";
	for (const auto& [id, q] : pede) {
		int32 left = q;
		for (int32 i = 0; i < MAX_INVENTORY && left > 0; ++i)
			if (const item& x = sd->inventory.u.items_inventory[i]; x.nameid == id && x.amount > 0 && nao_limpa(x) == nullptr && pc_delitem(sd, i, 1, 0, 0, LOG_TYPE_CONSUME) == 0)
				--left;
		put(sd, feito_reg(id).c_str(), get(sd, feito_reg(id).c_str()) - q);
	}
	deliver(sd, { novo(sai, n) }, MODULE);
	journal(sd, "tecelao.desfiar", "{\"visuais\":[" + ids + "],\"item\":" + std::to_string(sai) + ",\"n\":" + std::to_string(n) + "}");
	return "ok|{\"item\":" + std::to_string(sai) + ",\"n\":" + std::to_string(n) + "}";
}

/// Troca, na conta, os tecidos que faltam pelos fios e pelo Dust que os fazem. `teceu` = quantos de cada, o brocado no fim.
void tece_o_que_falta(map_session_data* sd, s_custo& c, int32 src, int32 lv, int64 (&teceu)[4]) {
	for (const int32 k : { 3, 0, 1, 2 }) {   // o brocado primeiro: ele também pede tecido
		const auto it = c.mats.find(item_tecido(k));
		const int64 falta = it != c.mats.end() ? it->second - std::min(it->second, have_material(sd, item_tecido(k), src)) : 0;
		if (falta <= 0)
			continue;
		if ((it->second -= falta) == 0)
			c.mats.erase(it);
		const s_custo t = custo_tecido(k, falta, lv);
		for (const auto& [m, n] : t.mats)
			c.mats[m] += n;
		c.dust += t.dust;
		teceu[k] = falta;
	}
}

std::string fazer(map_session_data* sd, std::istringstream& in, bool direto) {
	uint32 id = 0;
	int32 src = SRC_BAG;
	in >> id >> src;
	const s_visual* v = in.fail() ? nullptr : visual_of(id);
	if (v == nullptr)
		return "err|O Tecelão não faz este visual.";
	const int32 was = level_of(sd), sorte = tec("retalho", was);
	const uint32 pano = retalho_de(id, v->raro);
	t_amounts cabe{ { id, 1 } };
	if (sorte > 0)
		cabe[pano] = 1;
	s_custo c = custo_visual(id, v->raro, was);
	int64 teceu[4] = {};
	if (direto)
		tece_o_que_falta(sd, c, src, was, teceu);
	for (int32 k = 0; k < 4; ++k)
		if (teceu[k] > 0)
			cabe[item_tecido(k)] += teceu[k];   // com folga para os que saírem a mais
	if (!fits(sd, cabe, 0))
		return "err|Sem espaço ou peso livre na mochila. Nada foi gasto.";
	if (const std::string why = paga(sd, c, src); !why.empty())
		return "err|" + why;
	const bool volta = static_cast<int32>(rnd() % 100) < sorte;
	std::vector<item> sai{ novo(id, 1) };
	if (volta)
		sai.push_back(novo(pano, 1));
	t_amounts mais;
	int64 feitos = 0, xp_pano = 0;
	for (int32 k = 0; k < 4; ++k) {
		if (teceu[k] <= 0)
			continue;
		int64 extra = 0;
		for (int64 i = 0; i < teceu[k]; ++i)
			extra += static_cast<int32>(rnd() % 1000) < chance_extra(was) ? 1 : 0;
		if (extra > 0) {
			mais[item_tecido(k)] = extra;
			sai.push_back(novo(item_tecido(k), extra));
		}
		feitos += teceu[k];
		xp_pano += (k == 3 ? EXP_BROCADO : EXP_TECIDO) * teceu[k];
		obs_workshop(*sd, "workshop", MODULE, std::to_string(item_tecido(k)), static_cast<int32>(teceu[k]), static_cast<int32>(teceu[k] + extra));
	}
	deliver(sd, sai, MODULE);
	if (feitos > 0)
		put(sd, "#TEC_PAN", get(sd, "#TEC_PAN") + feitos);
	put(sd, feito_reg(id).c_str(), get(sd, feito_reg(id).c_str()) + 1);
	const bool reg = armario_registra(*sd, id);
	const int64 xp = give_exp(sd, EXP_VISUAL[v->raro] + xp_pano);
	put(sd, "#TEC_VIS", get(sd, "#TEC_VIS") + 1);
	obs_workshop(*sd, "workshop", MODULE, std::to_string(id), 1, 1);
	const std::string panos = "[" + std::to_string(teceu[0]) + "," + std::to_string(teceu[1]) + "," + std::to_string(teceu[2]) + "," + std::to_string(teceu[3]) + "]";
	journal(sd, "tecelao.fazer", "{\"item\":" + std::to_string(id) + ",\"teceu\":" + panos + ",\"use\":" + pairs(c.mats) + ",\"dust\":" + std::to_string(c.dust) + ",\"zeny\":" + std::to_string(c.zeny) + "}");
	return "ok|{\"item\":" + std::to_string(id) + ",\"xp\":" + std::to_string(xp) + ",\"lv\":[" + std::to_string(was) + "," + std::to_string(level_of(sd)) + "],\"reg\":" + (reg ? "1" : "0") + ",\"volta\":" + std::to_string(volta ? pano : 0) + ",\"teceu\":" + panos + ",\"extra\":" + pairs(mais) + "}";
}

// ------------------------------------------------------------------ coleções (#1782)

/// Os visuais da coleção que o Tecelão ainda faz: o que o admin tirou ou desligou não é cobrado de ninguém.
std::vector<uint32> da_colecao(const s_colecao& c) {
	std::vector<uint32> out;
	for (const uint32 id : c.itens)
		if (visual_of(id) != nullptr)
			out.push_back(id);
	return out;
}
std::string receber(map_session_data* sd, std::istringstream& in) {
	int32 n = -1;
	in >> n;
	if (in.fail() || n < 0 || n >= static_cast<int32>(COLECOES.size()))
		return "err|Essa coleção não existe.";
	const s_colecao& c = COLECOES[n];
	const int64 ja = get(sd, "#TEC_COL"), bit = static_cast<int64>(1) << n;
	if ((ja & bit) != 0)
		return "err|Você já recebeu o prêmio desta coleção.";
	const std::vector<uint32> pede = da_colecao(c);
	const auto tem = std::count_if(pede.begin(), pede.end(), [&](uint32 id) { return armario_tem(*sd, id); });
	if (pede.empty() || tem < static_cast<int64>(pede.size()))
		return "err|Faltam " + std::to_string(pede.size() - tem) + " visuais desta coleção no seu Armário.";
	t_amounts mats;
	if (cfg("coltec") > 0)
		for (const uint32 id : TECIDOS)
			mats[id] = cfg("coltec");
	if (c.lendaria && cfg("colbroc") > 0)
		mats[BROCADO] = cfg("colbroc");
	if (!fits(sd, mats, 0))
		return "err|Sem espaço ou peso livre na mochila. O prêmio continua guardado.";
	put(sd, "#TEC_COL", ja | bit);
	std::vector<item> sai;
	for (const auto& [id, q] : mats)
		sai.push_back(novo(static_cast<uint32>(id), q));
	if (!sai.empty())
		deliver(sd, sai, MODULE);
	const int64 dust = cfg("coldust");
	if (dust > 0) {
		pc_setaccountreg(sd, reg_of("#MG_DUST"), pc_readaccountreg(sd, reg_of("#MG_DUST")) + dust);
		obs_workshop(*sd, "dust", MODULE, "", 1, dust);
	}
	journal(sd, "tecelao.colecao", "{\"colecao\":" + std::to_string(n) + ",\"mats\":" + pairs(mats) + ",\"dust\":" + std::to_string(dust) + "}");
	return "ok|{\"mats\":" + pairs(mats) + ",\"dust\":" + std::to_string(dust) + "}";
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
	const int64 exp = get(sd, "#TEC_EXP"), recebeu = get(sd, "#TEC_COL");
	const int32 lv = oficio_level(exp);
	std::string col;
	for (size_t i = 0; i < COLECOES.size(); ++i)
		if ((recebeu >> i & 1) != 0)
			col += (col.empty() ? "" : ",") + std::to_string(i);
	return "ok|{\"exp\":" + std::to_string(exp) + ",\"lv\":" + std::to_string(lv) + ",\"next\":[" + std::to_string(exp - oficio_total(lv)) + "," + std::to_string(lv < OFICIO_MAX ? oficio_need(lv) : 0) + "],\"max\":"
		+ std::to_string(OFICIO_MAX) + ",\"admin\":" + (pc_get_group_level(sd) >= ADMIN ? "1" : "0") + ",\"zeny\":" + std::to_string(sd->status.zeny) + ",\"dust\":" + std::to_string(pc_readaccountreg(sd, reg_of("#MG_DUST")))
		+ ",\"weight\":[" + std::to_string(sd->weight) + "," + std::to_string(sd->max_weight) + "],\"free\":" + std::to_string(pc_inventoryblank(sd)) + ",\"npc\":" + oficio_json(*sd, MODULE, cfg("npc") != 0)
		+ ",\"desfia\":" + pairs(tec("desfia", lv) > 0 ? desfiaveis(sd) : t_amounts{})
		+ ",\"extra\":" + std::to_string(chance_extra(lv)) + ",\"cat\":" + std::to_string(g_cat) + ",\"feitos\":[" + std::to_string(get(sd, "#TEC_PAN")) + "," + std::to_string(get(sd, "#TEC_VIS")) + "],\"col\":[" + col + "],\"bag\":" + pairs(bag)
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
	std::string te;
	for (const auto& x : TEC)
		te += (te.empty() ? "[" : ",[") + std::to_string(x.nv) + ",\"" + x.key + "\"," + std::to_string(cfg(x.key)) + "]";
	std::string col;
	for (const s_colecao& x : COLECOES) {
		std::string l;
		for (const uint32 id : da_colecao(x))
			l += (l.empty() ? "" : ",") + std::to_string(id);
		col += (col.empty() ? "[\"" : ",[\"") + std::string(x.nome) + "\"," + (x.lendaria ? "1" : "0") + ",[" + l + "]]";
	}
	return "ok|{\"v\":" + std::to_string(g_cat) + ",\"c\":[" + col + "],\"tec\":[" + te + "],\"cfg\":{" + conf + "},\"f\":[" + f + "],\"t\":[" + t + "],\"b\":[" + std::to_string(BROCADO) + ",[" + b + "]],\"i\":[" + i + "]}";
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
	semear_efeitos();
	semear_loja();
	aplica_chance();
	npcedit_garante(MODULE, "Mestre Tecelão", JT_4_F_CHNDRESS1, "Traga os fios certos, e eu faço o resto. Que visual vai ser?");
}
void tecelao_final() {
	g_last.clear();
	g_visuais.clear();
}

bool tecelao_faz(uint32 id) { return active() && (visual_of(id) != nullptr || tecido(id) || fio_of(id) != nullptr); }

uint32 tecelao_fio(const map_session_data* sd, uint32 nameid, uint32 rate) {
	if (sd == nullptr || fio_of(nameid) == nullptr || !active() || !sd->vars_ok || population_engine_is_population_pc(sd->id))
		return rate;
	return rate * (100 + tec("olho", level_of(sd))) / 100;
}

void tecelao_caiu(const map_session_data& sd, uint32 item, int32 n) {
	if (n < 1 || (fio_of(item) == nullptr && item != FIO_ECLIPSE) || !active() || population_engine_is_population_pc(sd.id))
		return;
	const map_session_data* quem = sd.fd > 0 ? &sd : grupo_conexao_de(sd);   // membro ou morador em missão: quem lê é você
	if (quem != nullptr && quem->fd > 0)
		clif_displaymessage(quem->fd, ("@@event tecelao fio " + std::to_string(item) + " " + std::to_string(n) + (quem == &sd ? " 1 " : " 0 ") + sd.status.name).c_str());
}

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
	else if (verb != "tecer" && verb != "fazer" && verb != "trocar" && verb != "desfiar" && verb != "direto" && verb != "receber")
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
		else if (const std::string far = verb == "receber" ? std::string() : oficio_recusa(*sd, MODULE, cfg("npc") != 0); !far.empty())
			out = "err|" + far + " Nada foi gasto.";
		else {
			out = verb == "tecer" ? tecer(sd, in) : verb == "trocar" ? trocar(sd, in) : verb == "desfiar" ? desfiar(sd, in) : verb == "receber" ? receber(sd, in) : fazer(sd, in, verb == "direto");
			if (out.rfind("ok", 0) == 0)
				last = { key, out };
		}
	}
	ui_reply(fd, req.c_str(), out);
	return 0;
}

}  // namespace midgard
