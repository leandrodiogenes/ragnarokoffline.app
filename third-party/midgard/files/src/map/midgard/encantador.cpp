// Midgard -- Encantador (#1826). Ver encantador.hpp.
#include "encantador.hpp"

#include <algorithm>
#include <cmath>
#include <functional>
#include <map>
#include <set>
#include <sstream>
#include <unordered_map>

#include <common/random.hpp>
#include <common/showmsg.hpp>
#include <common/sql.hpp>

#include "../battle.hpp"
#include "../clif.hpp"
#include "../itemdb.hpp"
#include "../log.hpp"
#include "../npc.hpp"
#include "../pc.hpp"
#include "../population_engine.hpp"
#include "../script.hpp"
#include "../skill.hpp"
#include "../status.hpp"
#include "attributes.hpp"
#include "cards.hpp"
#include "craft.hpp"
#include "dpsmeter.hpp"
#include "dungeon_motor.hpp"
#include "dungeon_premio_dados.hpp"
#include "encantador_dados.hpp"
#include "grupo.hpp"
#include "midgard.hpp"
#include "npcedit.hpp"
#include "observatory.hpp"
#include "oficio_npc.hpp"
#include "stock.hpp"

namespace midgard {
namespace {

using namespace craft;

constexpr const char* MODULE = "encantador";
constexpr int32 ADMIN = 99, PASSOS = 13, LUGARES = 5;

/// Por passo, de 1 a 13 (ver peso): chance %, quanto cada falha soma, cada material, o especial, Dust e zeny em mil.
constexpr struct { const char* key; int32 v[PASSOS], low, high; } POR_PASSO[] = {
	{ "ch", { 100, 90, 80, 60, 50, 45, 40, 35, 30, 25, 25, 20, 15 }, 1, 100 },
	{ "so", { 0, 10, 10, 10, 9, 8, 7, 7, 5, 5, 4, 4, 4 }, 0, 100 },
	{ "mat", { 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 7, 8 }, 0, 999 },
	{ "esp", { 0, 0, 0, 1, 1, 2, 2, 3, 2, 3, 1, 2, 3 }, 0, 999 },
	{ "dust", { 100, 200, 300, 500, 700, 900, 1200, 1500, 2000, 2500, 3000, 4000, 5000 }, 0, 1000000 },
	{ "zeny", { 1000, 2000, 3000, 5000, 7000, 9000, 12000, 15000, 20000, 25000, 30000, 40000, 50000 }, 0, 999999 },
};
struct s_key {
	int32 fallback = 0, low = 0, high = 0;
};
/// Toda configuração editável e os limites dela.
const std::map<std::string, s_key>& keys() {
	static const std::map<std::string, s_key> out = []() {
		std::map<std::string, s_key> k{ { "npc", { 1, 0, 1 } }, { "marca", { 12, 0, 999 } } };   // 1 = só perto do encantador; Marcas da Provação por skill
		for (const auto& p : POR_PASSO)
			for (int32 i = 0; i < PASSOS; ++i)
				k[p.key + std::to_string(i + 1)] = { p.v[i], p.low, p.high };
		for (int32 f = 0; f < ENC_LINHAS; ++f)
			k["teto" + std::to_string(f)] = { ENC_FAMS[f].teto, 1, static_cast<int32>(ENC_FAMS[f].ids.size()) };
		return k;
	}();
	return out;
}
int32 cfg(const std::string& key) {
	const auto k = keys().find(key);
	return k == keys().end() ? 0 : static_cast<int32>(std::clamp<int64>(config_int(MODULE, key.c_str(), k->second.fallback), k->second.low, k->second.high));
}
int32 passo(const char* key, int32 p) { return cfg(key + std::to_string(p)); }
bool active() { return ready() && config_int(MODULE, "enabled", 1) != 0; }

bool run(const std::string& sql) {
	if (SQL_ERROR != Sql_QueryStr(mmysql_handle, sql.c_str()))
		return true;
	Sql_ShowDebug(mmysql_handle);
	return false;
}

// ------------------------------------------------------------------ famílias e peças

struct s_nivel {
	int32 fam = -1, lv = 0;
};
/// Que família e nível é este encantamento; fam -1 = não é do Encantador.
s_nivel nivel_of(uint32 card) {
	static const std::unordered_map<uint32, s_nivel> todos = []() {
		std::unordered_map<uint32, s_nivel> out;
		for (size_t f = 0; f < ENC_FAMS.size(); ++f)
			for (size_t n = 0; n < ENC_FAMS[f].ids.size(); ++n)
				out[ENC_FAMS[f].ids[n]] = { static_cast<int32>(f), static_cast<int32>(n) + 1 };
		return out;
	}();
	const auto it = todos.find(card);
	return it != todos.end() ? it->second : s_nivel{};
}
/// Achado (#1833): cai pronto no Abismo; 1 vai na arma, no lugar do Supremo; 2 vai numa peça, no lugar da linha.
int32 achado(int32 fam) { return fam >= 0 ? ENC_FAMS[fam].achado : 0; }
bool na_arma(int32 fam) { return fam >= ENC_LINHAS && achado(fam) != 2; }
int32 teto(int32 fam) { return fam < ENC_LINHAS ? cfg("teto" + std::to_string(fam)) : ENC_FAMS[fam].teto; }
/// Em que passo de custo cai um nível: a linha usa o próprio nível; o Supremo começa no 7 e termina no 13.
int32 peso(int32 fam, int32 lv) {
	return fam < ENC_LINHAS ? std::min(lv, PASSOS) : std::min<int32>(PASSOS, 7 + static_cast<int32>(std::lround((lv - 1) * 6. / std::max(1, teto(fam) - 1))));
}
/// 0 arma, 1 armadura, 2 capa, 3 botas, 4 topo; -1 = o Encantador não mexe (escudo, acessório, shadow e visual).
int32 lugar_of(const item_data& d) {
	if (d.type == IT_WEAPON)
		return 0;
	if (d.type != IT_ARMOR || (d.equip & EQP_COSTUME))
		return -1;
	return d.equip & EQP_ARMOR ? 1 : d.equip & EQP_GARMENT ? 2 : d.equip & EQP_SHOES ? 3 : d.equip & EQP_HEAD_TOP ? 4 : -1;
}
const char* const LUGAR[LUGARES] = { "na arma", "na armadura", "na capa", "nas botas", "no topo da cabeça" };
bool cabe(int32 fam, int32 lugar) { return fam >= 0 && fam < static_cast<int32>(ENC_FAMS.size()) && lugar >= 0 && na_arma(fam) == (lugar == 0); }
int32 first_spot(const item_data& d) { return std::max<int32>(1, d.slots); }   // a posição 0 marca itens forjados
bool selo(uint32 card) { return card >= 59901 && card <= 59906; }

/// Por que esta peça não pode ser encantada; "" = pode. `agora` = falso não olha o que passa em um instante (acabou de vestir, buff que prende a peça).
std::string recusa(map_session_data* sd, int32 i, bool agora = true) {
	const item& it = sd->inventory.u.items_inventory[i];
	return it.unique_id == 0 || it.amount != 1 ? "Esta peça não tem número próprio." : it.identify == 0 ? "Identifique a peça antes." : it.attribute != 0 ? "A peça está quebrada."
		: it.expire_time != 0 ? "Peça com prazo não recebe encantamento." : itemdb_isspecial(it.card[0]) ? "Peça forjada à mão ou criada não recebe encantamento."
		: it.equipSwitch != 0 ? "Tire a peça da troca de equipamento antes." : agora && !can_reequip(sd, i) ? "A peça não pode ser tirada do corpo agora." : "";
}

std::unordered_map<uint64, uint32> g_pecas;   ///< unique_id -> o encantamento que o Encantador pôs
struct s_guardado {
	uint32 conta = 0, card = 0, peca = 0;
	int32 origem = 0, spot = -1;   ///< 0 Encantador, 1 Forja, 2 Selo; espaço em que estava
	uint64 uid = 0;
};
std::map<uint32, s_guardado> g_guardados;
uint32 g_prox = 1;   ///< próximo id: nunca reaproveita, porque o SQL de dois personagens da conta pode rodar fora de ordem
uint32 g_cat = 1;

int32 spot_of(const item& it) {
	if (it.unique_id == 0 || g_pecas.empty())
		return -1;
	const auto p = g_pecas.find(it.unique_id);
	if (p == g_pecas.end())
		return -1;
	for (int32 k = MAX_SLOTS - 1; k >= 1; --k)
		if (it.card[k] == p->second)
			return k;
	return -1;
}
/// Espaço livre que menos atrapalha a Forja: fora da ordem dos encantamentos oficiais da peça ou, sem nenhum, o último dela.
int32 livre_of(const item& it, const item_data& d) {
	int32 best = -1, nota = -1;
	for (int32 k = first_spot(d); k < MAX_SLOTS; ++k) {
		if (it.card[k] != 0)
			continue;
		int32 n = 100;
		for (const auto& [key, g] : item_enchant_db)
			if (std::find(g->target_item_ids.begin(), g->target_item_ids.end(), it.nameid) != g->target_item_ids.end())
				if (const auto at = std::find(g->order.begin(), g->order.end(), static_cast<uint16>(k)); at != g->order.end())
					n = std::min<int32>(n, static_cast<int32>(at - g->order.begin()));
		if (n >= nota) {
			nota = n;
			best = k;
		}
	}
	return best;
}
/// O que sai por padrão da peça cheia, na conta do golpe: o primeiro da Forja, ou o Selo.
int32 padrao_tira(const item& it, const item_data& d) {
	int32 s = -1;
	for (int32 k = first_spot(d); k < MAX_SLOTS; ++k)
		if (it.card[k] != 0) {
			if (!selo(it.card[k]))
				return k;
			s = k;
		}
	return s;
}

// ------------------------------------------------------------------ banco

void load() {
	g_pecas.clear();
	g_guardados.clear();
	auto cada = [](const std::string& sql, size_t cols, const std::function<void(const std::vector<std::string>&)>& fn) {
		if (!run(sql))
			return;
		while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
			std::vector<std::string> v;
			for (size_t i = 0; i < cols; ++i) {
				char* d = nullptr;
				Sql_GetData(mmysql_handle, i, &d, nullptr);
				v.emplace_back(d != nullptr ? d : "0");
			}
			fn(v);
		}
		Sql_FreeResult(mmysql_handle);
	};
	const auto n = [](const std::string& s) { return static_cast<uint32>(std::strtoul(s.c_str(), nullptr, 10)); };
	cada("SELECT `unique_id`, `card` FROM `midgard_encantador_peca`", 2, [&](const auto& v) { g_pecas[std::strtoull(v[0].c_str(), nullptr, 10)] = n(v[1]); });
	cada("SELECT `id`, `account_id`, `card`, `item_id`, `origem`, `spot`, `unique_id` FROM `midgard_encantador_guardado`", 7, [&](const auto& v) {
		g_guardados[n(v[0])] = { n(v[1]), n(v[2]), n(v[3]), std::atoi(v[4].c_str()), std::atoi(v[5].c_str()), std::strtoull(v[6].c_str(), nullptr, 10) };
	});
	g_prox = std::max(g_prox, g_guardados.empty() ? 1 : g_guardados.rbegin()->first + 1);
}
using t_sql = std::vector<std::string>;
/// Tira da peça na memória e anota o SQL, que só roda depois de o personagem ser salvo.
void solta_peca(uint64 uid, t_sql& sql) {
	g_pecas.erase(uid);
	sql.push_back("DELETE FROM `midgard_encantador_peca` WHERE `unique_id` = " + std::to_string(uid));
}
void poe_peca(const map_session_data* sd, uint64 uid, uint32 card, t_sql& sql) {
	g_pecas[uid] = card;
	sql.push_back("REPLACE INTO `midgard_encantador_peca` (`unique_id`, `card`, `char_id`, `at`) VALUES (" + std::to_string(uid) + "," + std::to_string(card) + "," + std::to_string(sd->status.char_id) + ",UTC_TIMESTAMP())");
}
void guarda(const map_session_data* sd, uint32 card, const item& it, int32 spot, int32 origem, t_sql& sql) {
	const uint32 id = g_prox++;
	const s_guardado g{ conta_de(*sd), card, static_cast<uint32>(it.nameid), origem, spot, it.unique_id };
	g_guardados[id] = g;
	sql.push_back("REPLACE INTO `midgard_encantador_guardado` (`id`, `account_id`, `card`, `item_id`, `origem`, `spot`, `unique_id`, `at`) VALUES (" + std::to_string(id) + "," + std::to_string(g.conta) + "," + std::to_string(card)
		+ "," + std::to_string(g.peca) + "," + std::to_string(origem) + "," + std::to_string(spot) + "," + std::to_string(g.uid) + ",UTC_TIMESTAMP())");
}
void solta_guardado(uint32 id, t_sql& sql) {
	g_guardados.erase(id);
	sql.push_back("DELETE FROM `midgard_encantador_guardado` WHERE `id` = " + std::to_string(id));
}
void journal(map_session_data* sd, const char* type, const std::string& payload, t_sql sql) {
	s_event e;
	e.operation_id = new_operation_id(MODULE, sd->status.char_id);
	e.event_type = type;
	e.source = MODULE;
	fill_actor(e, sd);
	e.payload = payload;
	e.more_sql = std::move(sql);
	value_save(sd, std::move(e));
}

/// O que sai de um espaço: o do Encantador ou o de fora, sempre guardado.
void tira_para_guardar(map_session_data* sd, const item& it, int32 spot, t_sql& sql) {
	const uint32 card = static_cast<uint32>(it.card[spot]);
	if (card == 0)
		return;
	const bool meu = spot_of(it) == spot;
	guarda(sd, card, it, spot, meu ? 0 : selo(card) ? 2 : 1, sql);
	if (meu)
		solta_peca(it.unique_id, sql);
}
/// Encantamento daqui que sumiu da peça por outro caminho (NPC do jogo que limpa os espaços): volta para Guardados.
void confere(map_session_data* sd) {
	t_sql sql;
	for (const item& it : sd->inventory.u.items_inventory)
		if (it.nameid != 0 && it.unique_id != 0)
			if (const auto p = g_pecas.find(it.unique_id); p != g_pecas.end() && spot_of(it) < 0) {
				guarda(sd, p->second, it, -1, 0, sql);
				solta_peca(it.unique_id, sql);
			}
	if (!sql.empty())
		journal(sd, "encantador.achado", "", std::move(sql));
}

// ------------------------------------------------------------------ conta

int64 reg_of(const std::string& name) { return reference_uid(add_str(name.c_str()), 0); }
std::string falha_reg(int32 fam, int32 lv) { return "#ENC_F" + std::to_string(fam) + "_" + std::to_string(lv); }
int32 falhas(const map_session_data* sd, int32 fam, int32 lv) { return static_cast<int32>(pc_readaccountreg(sd, reg_of(falha_reg(fam, lv)))); }

struct s_custo {
	t_amounts mats;
	int64 dust = 0, zeny = 0;
	int32 chance = 0;
};
s_custo custo_of(const map_session_data* sd, int32 fam, int32 lv) {
	const s_enc_fam& f = ENC_FAMS[fam];
	const int32 p = peso(fam, lv), esp = passo("esp", p);
	s_custo c;
	if (fam < ENC_LINHAS)
		for (const uint32 m : f.mat)
			c.mats[m] += passo("mat", p);
	else
		for (const uint32 m : ENC_SUPREMO)
			c.mats[m] += passo("mat", p);
	if (f.classe >= 0)
		c.mats[ENC_CLASSES[f.classe].marca] += cfg("marca");   // a skill é paga com a Marca, não com o material do Abismo
	else
		c.mats[p >= 11 ? ENC_CROWN : p >= 9 ? ENC_HEART : p >= 7 ? ENC_SIGIL : ENC_CORACAO] += esp;
	for (auto it = c.mats.begin(); it != c.mats.end();)
		it = it->second > 0 ? std::next(it) : c.mats.erase(it);
	c.dust = passo("dust", p);
	c.zeny = static_cast<int64>(passo("zeny", p)) * 1000;
	c.chance = std::min<int32>(100, passo("ch", p) + falhas(sd, fam, lv) * passo("so", p));
	return c;
}
int32 classe_de(const map_session_data& sd) {
	for (size_t i = 0; i < std::size(ENC_CLASSES); ++i)
		for (const s_prova& p : PROVAS)
			if (p.marca == ENC_CLASSES[i].marca && dungeon_classe(sd, p.classe))
				return static_cast<int32>(i);
	return -1;
}
std::string nome_de(int32 fam, int32 lv) { return std::string(ENC_FAMS[fam].nome) + (ENC_FAMS[fam].classe >= 0 || achado(fam) != 0 ? "" : fam < ENC_LINHAS && lv > 10 ? ", Joia " + std::to_string(lv - 3) : ", nível " + std::to_string(lv)); }

// ------------------------------------------------------------------ quanto o golpe muda

/// O fator do golpe de uma skill (0 = ataque normal) com os bônus de agora: as mesmas contas do battle.cpp, contra um chefe grande e neutro. Só a proporção
/// entre dois equipamentos interessa. Não entram: buff do alvo, DEF, velocidade e conjuração.
double golpe_de(map_session_data& sd, uint16 skill) {
	const status_data& st = sd.battle_status;
	const auto& x = sd.indexed_bonus;
	const auto soma = [](int64 v) { return std::max(0., 1. + v / 100.); };
	const int32 bonus = skill != 0 ? pc_skillatk_bonus(&sd, skill) : 0;
	if (skill != 0 && skill_get_type(skill) == BF_MAGIC) {
		int32 ele = skill_get_ele(skill, std::max<int32>(1, pc_checkskill(&sd, skill)));
		if (ele < 0 || ele >= ELE_ALL)
			ele = st.rhw.ele < ELE_ALL ? st.rhw.ele : ELE_NEUTRAL;
		return (st.matk_min + st.matk_max) / 2. * soma(x.magic_addrace[RC_ALL]) * soma(x.magic_addele[ELE_NEUTRAL] + x.magic_addele[ELE_ALL] + x.magic_addele_script[ELE_NEUTRAL] + x.magic_addele_script[ELE_ALL])
			* soma(x.magic_addsize[SZ_BIG] + x.magic_addsize[SZ_ALL]) * soma(x.magic_addclass[CLASS_BOSS] + x.magic_addclass[CLASS_ALL]) * soma(x.magic_atk_ele[ele] + x.magic_atk_ele[ELE_ALL])
			* soma(st.smatk) * soma(bonus);
	}
	const weapon_data& w = sd.right_weapon;
	const double arma = (st.rhw.atk + st.rhw.atk2 + sd.bonus.eatk) * soma(w.addrace[RC_ALL]) * soma(w.addele[ELE_NEUTRAL] + w.addele[ELE_ALL]) * soma(w.addsize[SZ_BIG] + w.addsize[SZ_ALL])
		* soma(w.addclass[CLASS_BOSS] + w.addclass[CLASS_ALL]);
	double d = (st.batk * 2. + arma * soma(sd.bonus.atk_rate)) * soma(st.patk) * soma(bonus);
	double cri = 0;
	if (skill == 0 || skill_get_nk(skill, NK_CRITICAL)) {
		cri = st.cri - 140.;   // os chefes das dungeons têm uns 70 de LUK, e cada ponto tira 2
		if (skill == GC_CROSSIMPACT || skill == SHC_SAVAGE_IMPACT || skill == SHC_ETERNAL_SLASH || skill == SHC_CROSS_SLASH || skill == SHC_IMPACT_CRATER)
			cri /= 2;
		cri = std::clamp(cri / 1000., 0., 1.);
	}
	d *= cri * (1. + sd.bonus.crit_atk_rate / (skill != 0 ? 200. : 100.)) * (1.4 + .01 * st.crate) + (1. - cri) * soma(sd.bonus.non_crit_atk_rate);
	const int32 alcance = skill != 0 ? skill_get_range2(&sd, skill, std::max<uint16>(1, pc_checkskill(&sd, skill)), true) : st.rhw.range;
	return d * soma(alcance > 4 ? sd.bonus.long_attack_atk_rate : sd.bonus.short_attack_atk_rate);
}
/// As habilidades com que o personagem bate, pelo que o Medidor de DPS já mediu dele: [skill, peso]. Sem medida, o ataque normal ou, para quem tem mais MATK, a magia.
std::vector<std::pair<uint16, double>> perfil_de(map_session_data& sd) {
	std::vector<std::pair<uint16, double>> out;
	double total = 0;
	for (const auto& [id, dano] : dps_uso(sd.status.char_id))
		if (const int32 t = skill_get_type(id); dano > 0 && (t == BF_WEAPON || t == BF_MAGIC) && pc_checkskill(&sd, id) > 0) {
			out.emplace_back(id, static_cast<double>(dano));
			total += static_cast<double>(dano);
		}
	std::sort(out.begin(), out.end(), [](const auto& a, const auto& b) { return a.second > b.second; });
	if (out.size() > 8)
		out.resize(8);
	if (out.empty())
		out.emplace_back(sd.battle_status.matk_max > sd.battle_status.rhw.atk + sd.battle_status.batk ? static_cast<uint16>(MG_SOULSTRIKE) : static_cast<uint16>(0), total = 1);
	for (auto& [id, p] : out)
		p /= total;
	return out;
}
/// Troca cartas só na memória, recalcula em silêncio e desfaz no fim: nada é gravado, e o client só recebe o recálculo final, igual ao de antes.
class ensaio {
public:
	explicit ensaio(map_session_data& s) : sd(s), hp(s.battle_status.hp), sp(s.battle_status.sp), ap(s.battle_status.ap), fd(s.fd), perfil(perfil_de(s)) {
		attributes_quiet(true);
		sd.fd = 0;
		for (size_t k = 0; k < 3; ++k)   // o efeito de chance das peças sai da conta, e volta como estava no fim
			chances[k].swap(*lista(k));
		status_calc_pc(&sd, SCO_FORCE);
		limpa();
		for (const auto& [id, p] : perfil)
			antes.push_back(std::max(1e-9, golpe_de(sd, id)));
	}
	~ensaio() {
		for (const auto& [at, card] : orig)
			sd.inventory.u.items_inventory[at.first].card[at.second] = card;
		sd.fd = fd;
		limpa();
		for (size_t k = 0; k < 3; ++k)
			chances[k].swap(*lista(k));
		status_calc_pc(&sd, SCO_FORCE);
		attributes_quiet(false);
		sd.battle_status.hp = std::min(hp, sd.battle_status.max_hp);
		sd.battle_status.sp = std::min(sp, sd.battle_status.max_sp);
		sd.battle_status.ap = std::min(ap, sd.battle_status.max_ap);
		if (fd > 0) {
			clif_updatestatus(sd, SP_HP);
			clif_updatestatus(sd, SP_SP);
			clif_updatestatus(sd, SP_AP);
		}
	}
	void poe(int32 i, int32 spot, uint32 card) {
		item& it = sd.inventory.u.items_inventory[i];
		orig.emplace(std::pair{ i, spot }, static_cast<t_itemid>(it.card[spot]));
		it.card[spot] = card;
	}
	/// O golpe de agora em relação ao de antes do ensaio, pesado pelas habilidades. `base`: a peça está sem o encantamento, e os efeitos de chance que existem agora são
	/// das outras coisas: ficam desligados. O que aparecer depois é do Achado (#1833), e a conta é com ele ligado.
	double mede(bool base = false) {
		limpa();
		status_calc_pc(&sd, SCO_FORCE);
		bool liga = false;
		for (size_t k = 0; k < 3; ++k)
			for (const auto& b : *lista(k))
				if (base)
					outros.insert(b->bonus_script);
				else if (outros.count(b->bonus_script) == 0) {
					b->active = 0;   // só marca: o status_calc_pc aplica o que está ligado, e o limpa() desmarca
					liga = true;
				}
		if (liga)
			status_calc_pc(&sd, SCO_FORCE);
		double v = 0;
		for (size_t k = 0; k < perfil.size(); ++k)
			v += perfil[k].second * golpe_de(sd, perfil[k].first) / antes[k];
		return v;
	}

private:
	using t_chances = std::vector<std::shared_ptr<s_autobonus>>;
	t_chances* lista(size_t k) { return k == 0 ? &sd.autobonus : k == 1 ? &sd.autobonus2 : &sd.autobonus3; }
	void limpa() {
		for (size_t k = 0; k < 3; ++k) {
			for (const auto& b : *lista(k))
				b->active = INVALID_TIMER;
			lista(k)->clear();
		}
	}
	t_chances chances[3];
	std::set<std::string> outros;
	map_session_data& sd;
	uint32 hp, sp, ap;
	int32 fd;
	std::vector<std::pair<uint16, double>> perfil;
	std::vector<double> antes;
	std::map<std::pair<int32, int32>, t_itemid> orig;
};

std::string golpe(map_session_data* sd, std::istringstream& in) {
	uint64 uid = 0;
	int32 fam = -1;
	in >> uid >> fam;
	const int32 i = in.fail() ? -1 : item_index_by_uid(sd, uid);
	const int32 lugar = i >= 0 && sd->inventory_data[i] != nullptr ? lugar_of(*sd->inventory_data[i]) : -1;
	if (lugar < 0 || (fam != -1 && !cabe(fam, lugar)))
		return "err|Esta peça mudou.";
	if (!sd->state.active || sd->prev == nullptr || pc_isdead(sd) || sd->inventory.u.items_inventory[i].equip == 0)
		return "err|Vista a peça para ver o golpe.";
	const item& it = sd->inventory.u.items_inventory[i];
	const int32 meu = spot_of(it);
	int32 spot = meu >= 0 ? meu : livre_of(it, *sd->inventory_data[i]);
	if (spot < 0)
		spot = padrao_tira(it, *sd->inventory_data[i]);
	if (spot < 0)
		return "err|Esta peça não tem espaço para encantamento.";
	const s_nivel aqui = meu >= 0 ? nivel_of(static_cast<uint32>(it.card[meu])) : s_nivel{};
	const int32 cls = classe_de(*sd);
	const auto mil = [](double v) { return std::to_string(std::lround(v * 1000)); };
	ensaio e(*sd);
	const uint32 tinha = meu >= 0 ? static_cast<uint32>(it.card[meu]) : 0;
	if (meu >= 0)
		e.poe(i, meu, 0);
	const double nada = std::max(1e-9, e.mede(true));
	if (meu >= 0)
		e.poe(i, meu, tinha);
	const double agora = meu >= 0 ? e.mede() : nada;
	if (meu >= 0)
		e.poe(i, meu, 0);
	/// A mesma linha em outra peça vestida sai dela na conta: no jogo ela também sai.
	const auto fora = [&](int32 f) {
		for (int32 j = 0; j < MAX_INVENTORY; ++j)
			if (const item& o = sd->inventory.u.items_inventory[j]; j != i && o.nameid != 0 && o.equip != 0)
				if (const int32 k = spot_of(o); k >= 0 && nivel_of(static_cast<uint32>(o.card[k])).fam == f) {
					const uint32 card = static_cast<uint32>(o.card[k]);
					e.poe(j, k, 0);
					return std::tuple<int32, int32, uint32>{ j, k, card };
				}
		return std::tuple<int32, int32, uint32>{ -1, -1, 0 };
	};
	const auto ver = [&](int32 f, int32 lv) {
		e.poe(i, spot, ENC_FAMS[f].ids[lv - 1]);
		return e.mede() / nada;
	};
	std::string out;
	if (fam >= 0) {
		const auto [j, k, card] = fora(fam);
		for (int32 n = 1; n <= static_cast<int32>(teto(fam)); ++n)
			out += (out.empty() ? "" : ",") + mil(ver(fam, n));
		if (j >= 0)
			e.poe(j, k, card);
		return "ok|{\"de\":" + mil(aqui.fam >= 0 ? agora / nada : 1) + ",\"n\":[" + out + "]}";
	}
	for (int32 f = 0; f < static_cast<int32>(ENC_FAMS.size()); ++f) {
		if (!cabe(f, lugar) || (ENC_FAMS[f].classe >= 0 && ENC_FAMS[f].classe != cls))
			continue;
		const auto [j, k, card] = fora(f);
		out += (out.empty() ? "[" : ",[") + std::to_string(f) + "," + mil(ver(f, teto(f))) + "]";
		if (j >= 0)
			e.poe(j, k, card);
	}
	return "ok|{\"de\":" + mil(aqui.fam >= 0 ? agora / nada : 1) + ",\"t\":[" + out + "]}";
}

// ------------------------------------------------------------------ encantar, trazer e devolver

const char* const CHANGED = "err|O item mudou ou não pode ser tirado do corpo agora. Nada foi gasto.";

/// A peça do pedido, conferida por número, item e as quatro cartas. -1 = mudou (`why` diz o motivo).
int32 peca(map_session_data* sd, std::istringstream& in, std::string& why) {
	uint64 uid = 0;
	t_itemid id = 0;
	std::string cards, now;
	in >> uid >> id >> cards;
	const int32 i = in.fail() ? -1 : item_index_by_uid(sd, uid);
	why = CHANGED;
	if (i < 0 || sd->inventory_data[i] == nullptr || lugar_of(*sd->inventory_data[i]) < 0)
		return -1;
	const item& it = sd->inventory.u.items_inventory[i];
	for (int32 k = 0; k < MAX_SLOTS; ++k)
		now += (k ? "." : "") + std::to_string(it.card[k]);
	if (it.nameid != id || now != cards)
		return -1;
	if (const std::string no = recusa(sd, i); !no.empty()) {
		why = "err|" + no + " Nada foi gasto.";
		return -1;
	}
	return i;
}
/// Em que espaço o novo entra: o do Encantador, um livre ou o que o jogador mandou sair. -1 = falta escolher.
int32 destino(const item& it, const item_data& d, int32 tira) {
	if (const int32 k = spot_of(it); k >= 0)
		return k;
	if (const int32 k = livre_of(it, d); k >= 0)
		return k;
	return tira >= first_spot(d) && tira < MAX_SLOTS && it.card[tira] != 0 ? tira : -1;
}
const char* const CHEIA = "err|Os quatro espaços estão ocupados. Escolha o que sai. Nada foi gasto.";

/// Onde a conta já tem esta família, fora a peça `menos`: em texto, para a recusa. "" = em lugar nenhum à mão.
std::string outro_lugar(map_session_data* sd, int32 fam, int32 menos) {
	for (int32 j = 0; j < MAX_INVENTORY; ++j)
		if (const item& o = sd->inventory.u.items_inventory[j]; j != menos && o.nameid != 0)
			if (const int32 k = spot_of(o); k >= 0 && nivel_of(static_cast<uint32>(o.card[k])).fam == fam)
				return o.equip != 0 && sd->inventory_data[j] != nullptr ? LUGAR[std::max(0, lugar_of(*sd->inventory_data[j]))] : "numa peça da mochila";
	const uint32 conta = conta_de(*sd);
	for (const auto& [id, g] : g_guardados)
		if (g.conta == conta && g.origem == 0 && nivel_of(g.card).fam == fam)
			return "em Guardados";
	return "";
}

std::string tentar(map_session_data* sd, std::istringstream& in) {
	std::string why;
	const int32 i = peca(sd, in, why);
	if (i < 0)
		return why;
	int32 fam = -1, lv = 0, chance = 0, tira = -1, src = SRC_BAG;
	in >> fam >> lv >> chance >> tira >> src;
	const item& it = sd->inventory.u.items_inventory[i];
	const item_data& d = *sd->inventory_data[i];
	if (in.fail() || !cabe(fam, lugar_of(d)))
		return "err|Esse encantamento não vai nesta peça. Nada foi gasto.";
	const s_enc_fam& f = ENC_FAMS[fam];
	if (f.achado != 0)
		return "err|Achado não se faz aqui: ele cai no Abismo. Nada foi gasto.";
	if (f.classe >= 0 && f.classe != classe_de(*sd))
		return "err|Essa skill é de outra classe. Nada foi gasto.";
	const int32 meu = spot_of(it);
	const s_nivel aqui = meu >= 0 ? nivel_of(static_cast<uint32>(it.card[meu])) : s_nivel{};
	const int32 tem = aqui.fam == fam ? aqui.lv : 0;
	if (lv != tem + 1)
		return CHANGED;
	if (lv > teto(fam))
		return "err|Este encantamento já está completo. Nada foi gasto.";
	if (tem == 0)
		if (const std::string la = outro_lugar(sd, fam, i); !la.empty())
			return "err|Você já tem " + std::string(f.nome) + " " + la + ": traga para esta peça, é de graça. Nada foi gasto.";
	const int32 spot = destino(it, d, tira);
	if (spot < 0)
		return CHEIA;
	const s_custo c = custo_of(sd, fam, lv);
	if (c.chance != chance)
		return CHANGED;
	const int64 dust = pc_readaccountreg(sd, reg_of("#MG_DUST"));
	if (dust < c.dust)
		return "err|Falta Essence Dust. Nada foi gasto.";
	if (sd->status.zeny < c.zeny)
		return "err|Falta zeny. Nada foi gasto.";
	if (!spend(sd, c.mats, src, MODULE, why))
		return "err|" + why;
	if (c.dust > 0) {
		pc_setaccountreg(sd, reg_of("#MG_DUST"), dust - c.dust);
		obs_workshop(*sd, "dust", MODULE, "", 1, -c.dust);
	}
	if (c.zeny > 0) {
		const zeny_source_scope source(MODULE);
		pc_payzeny(sd, static_cast<int32>(c.zeny), LOG_TYPE_ENCHANT);
	}
	const bool hit = rnd_value(1, 100) <= c.chance;
	const uint64 uid = it.unique_id;
	const t_itemid nameid = it.nameid, before = it.card[spot], after = f.ids[lv - 1];
	t_sql sql;
	if (hit) {
		if (aqui.fam != fam)
			tira_para_guardar(sd, it, spot, sql);
		poe_peca(sd, uid, static_cast<uint32>(after), sql);
		write_cards(sd, i, { { spot, after } });
	}
	pc_setaccountreg(sd, reg_of(falha_reg(fam, lv)), hit ? 0 : falhas(sd, fam, lv) + 1);
	obs_workshop(*sd, "workshop", MODULE, std::to_string(after), 1, hit ? 1 : 0);
	clif_misceffect(*sd, hit ? NOTIFYEFFECT_REFINE_SUCCESS : NOTIFYEFFECT_REFINE_FAILURE);
	journal(sd, "encantador.tentar", "{\"uid\":\"" + std::to_string(uid) + "\",\"id\":" + std::to_string(nameid) + ",\"spot\":" + std::to_string(spot) + ",\"before\":" + std::to_string(before) + ",\"after\":" + std::to_string(after)
		+ ",\"chance\":" + std::to_string(c.chance) + ",\"hit\":" + (hit ? "1" : "0") + ",\"use\":" + pairs(c.mats) + ",\"dust\":" + std::to_string(c.dust) + ",\"zeny\":" + std::to_string(c.zeny) + "}", std::move(sql));
	return std::string("ok|{\"hit\":") + (hit ? "1" : "0") + ",\"chance\":" + std::to_string(hit ? 0 : custo_of(sd, fam, lv).chance) + "}";
}

std::string trazer(map_session_data* sd, std::istringstream& in) {
	std::string why, de;
	const int32 i = peca(sd, in, why);
	if (i < 0)
		return why;
	int32 tira = -1;
	in >> de >> tira;
	if (in.fail() || de.size() < 2 || (de[0] != 'g' && de[0] != 'p') || de.find_first_not_of("0123456789", 1) != std::string::npos)
		return "err|Pedido inválido.";
	const uint64 n = std::strtoull(de.c_str() + 1, nullptr, 10);
	const item& it = sd->inventory.u.items_inventory[i];
	const item_data& d = *sd->inventory_data[i];
	uint32 card = 0;
	int32 j = -1, k = -1;
	if (de[0] == 'g') {
		const auto g = g_guardados.find(static_cast<uint32>(n));
		if (g == g_guardados.end() || g->second.conta != conta_de(*sd) || g->second.origem != 0)
			return "err|Esse encantamento não está mais guardado.";
		card = g->second.card;
	} else {
		j = item_index_by_uid(sd, n);
		k = j >= 0 && j != i ? spot_of(sd->inventory.u.items_inventory[j]) : -1;
		if (k < 0)
			return "err|Essa peça não tem mais o encantamento.";
		if (const std::string no = recusa(sd, j); !no.empty())
			return "err|" + no;
		card = static_cast<uint32>(sd->inventory.u.items_inventory[j].card[k]);
	}
	const s_nivel que = nivel_of(card);
	if (!cabe(que.fam, lugar_of(d)))
		return achado(que.fam) == 1 ? "err|Este Achado só vai na arma." : na_arma(que.fam) ? "err|Supremo só vai na arma." : "err|Linha vai na armadura, na capa, nas botas ou no topo da cabeça.";
	const int32 spot = destino(it, d, tira);
	if (spot < 0)
		return CHEIA;
	// a mesma linha em outra peça vestida não contaria duas vezes: ela continua lá, e a mais forte vale (encantador_cala)
	const uint64 uid = it.unique_id;
	t_sql sql;
	tira_para_guardar(sd, it, spot, sql);
	if (j >= 0) {
		solta_peca(n, sql);
		write_cards(sd, j, { { k, 0 } });
	} else
		solta_guardado(static_cast<uint32>(n), sql);
	poe_peca(sd, uid, card, sql);
	write_cards(sd, i, { { spot, card } });
	journal(sd, "encantador.trazer", "{\"uid\":\"" + std::to_string(uid) + "\",\"de\":\"" + de + "\",\"card\":" + std::to_string(card) + ",\"spot\":" + std::to_string(spot) + "}", std::move(sql));
	return "ok|{\"card\":" + std::to_string(card) + "}";
}

std::string voltar(map_session_data* sd, std::istringstream& in) {
	uint32 id = 0;
	in >> id;
	const auto it_g = in.fail() ? g_guardados.end() : g_guardados.find(id);
	if (it_g == g_guardados.end() || it_g->second.conta != conta_de(*sd) || it_g->second.origem == 0)
		return "err|Esse encantamento não está mais guardado.";
	const s_guardado g = it_g->second;
	int32 i = item_index_by_uid(sd, g.uid);
	if (i < 0 && g.origem == 2)   // o Selo serve em outra cópia da mesma peça; o da Forja, só na peça em que foi feito
		for (int32 j = 0; j < MAX_INVENTORY && i < 0; ++j)
			if (sd->inventory.u.items_inventory[j].nameid == g.peca && recusa(sd, j).empty())
				i = j;
	if (i < 0 || sd->inventory_data[i] == nullptr)
		return "err|Deixe a peça de onde ele saiu na mochila ou vestida.";
	if (const std::string no = recusa(sd, i); !no.empty())
		return "err|" + no;
	const item& it = sd->inventory.u.items_inventory[i];
	const item_data& d = *sd->inventory_data[i];
	std::map<int32, t_itemid> muda;
	if (g.origem == 2) {
		for (int32 k = 1; k < MAX_SLOTS; ++k)
			if (selo(static_cast<uint32>(it.card[k])))
				return "err|Essa peça já tem um Selo.";
		const int32 k = livre_of(it, d);
		if (k < 0)
			return "err|Essa peça não tem espaço livre.";
		muda[k] = g.card;
	} else {
		if (g.spot < first_spot(d) || g.spot >= MAX_SLOTS)
			return "err|A peça mudou e não aceita mais esse encantamento.";
		if (it.card[g.spot] != 0) {   // o lugar dele foi ocupado: quem está lá muda de espaço, se houver um livre
			if (!selo(static_cast<uint32>(it.card[g.spot])) && spot_of(it) != g.spot)
				return "err|A Forja já pôs outro encantamento nesse espaço da peça.";
			const int32 k = livre_of(it, d);
			if (k < 0)
				return "err|Essa peça não tem espaço livre.";
			muda[k] = it.card[g.spot];
		}
		muda[g.spot] = g.card;
	}
	const uint64 uid = it.unique_id;
	const t_itemid nameid = it.nameid;
	t_sql sql;
	solta_guardado(id, sql);
	write_cards(sd, i, muda);
	journal(sd, "encantador.voltar", "{\"uid\":\"" + std::to_string(uid) + "\",\"card\":" + std::to_string(g.card) + "}", std::move(sql));
	return "ok|{\"card\":" + std::to_string(g.card) + ",\"item\":" + std::to_string(nameid) + "}";
}

// ------------------------------------------------------------------ respostas

std::string estado(map_session_data* sd, int32 src) {
	confere(sd);
	t_stock stock;
	for (int32 f = 0; f < ENC_LINHAS; ++f)
		for (const uint32 m : ENC_FAMS[f].mat)
			stock[m];
	for (const uint32 m : ENC_SUPREMO)
		stock[m];
	for (const uint32 m : { ENC_CORACAO, ENC_SIGIL, ENC_HEART, ENC_CROWN })
		stock[m];
	const int32 cls = classe_de(*sd);
	if (cls >= 0)
		stock[ENC_CLASSES[cls].marca];
	read_stock(sd, stock, src != SRC_BAG);
	t_amounts bag;
	for (const auto& [id, s] : stock)
		if (s.bag > 0)
			bag[id] = s.bag;
	for (auto it = stock.begin(); it != stock.end();)
		it = it->second.kafra() > 0 ? std::next(it) : stock.erase(it);
	std::string p, g, fa;
	for (int32 i = 0; i < MAX_INVENTORY; ++i) {
		const item& it = sd->inventory.u.items_inventory[i];
		const int32 lugar = it.nameid != 0 && sd->inventory_data[i] != nullptr ? lugar_of(*sd->inventory_data[i]) : -1;
		if (lugar < 0 || (it.equip == 0 && spot_of(it) < 0))
			continue;
		p += (p.empty() ? "[" : ",[") + std::to_string(lugar) + "," + std::to_string(i) + ",\"" + std::to_string(it.unique_id) + "\"," + std::to_string(it.nameid) + "," + std::to_string(it.refine) + "," + std::to_string(it.enchantgrade) + ","
			+ std::to_string(sd->inventory_data[i]->slots) + ",[" + std::to_string(it.card[0]) + "," + std::to_string(it.card[1]) + "," + std::to_string(it.card[2]) + "," + std::to_string(it.card[3]) + "]," + std::to_string(spot_of(it)) + ","
			+ (it.equip == EQP_HAND_L ? "2" : it.equip != 0 ? "1" : "0") + ",\"" + json_esc(recusa(sd, i, false).c_str()) + "\"]";
	}
	const uint32 conta = conta_de(*sd);
	for (const auto& [id, x] : g_guardados)
		if (x.conta == conta) {
			const std::shared_ptr<item_data> d = item_db.find(x.peca);
			g += (g.empty() ? "[" : ",[") + std::to_string(id) + "," + std::to_string(x.card) + "," + std::to_string(x.origem) + "," + std::to_string(x.peca) + "," + std::to_string(d != nullptr ? lugar_of(*d) : -1) + "]";
		}
	for (int32 f = 0; f < static_cast<int32>(ENC_FAMS.size()); ++f)
		if (ENC_FAMS[f].achado == 0 && (ENC_FAMS[f].classe < 0 || ENC_FAMS[f].classe == cls))
			for (int32 n = 1; n <= teto(f); ++n)
				if (const int32 x = falhas(sd, f, n); x > 0)
					fa += (fa.empty() ? "\"" : ",\"") + std::to_string(f) + "." + std::to_string(n) + "\":" + std::to_string(x);
	const status_data& st = sd->battle_status;
	return "ok|{\"cat\":" + std::to_string(g_cat) + ",\"admin\":" + (pc_get_group_level(sd) >= ADMIN ? "1" : "0") + ",\"npc\":" + oficio_json(*sd, MODULE, cfg("npc") != 0) + ",\"zeny\":" + std::to_string(sd->status.zeny) + ",\"dust\":"
		+ std::to_string(pc_readaccountreg(sd, reg_of("#MG_DUST"))) + ",\"classe\":" + std::to_string(cls) + ",\"trait\":[" + std::to_string(st.pow) + "," + std::to_string(st.sta) + "," + std::to_string(st.wis) + "," + std::to_string(st.spl)
		+ "," + std::to_string(st.con) + "," + std::to_string(st.crt) + "],\"ach\":" + std::to_string(pc_readaccountreg(sd, reg_of("#ENC_ACH"))) + ",\"p\":[" + p + "],\"g\":[" + g + "],\"f\":{" + fa + "},\"bag\":" + pairs(bag) + ",\"kafra\":" + stock_json(stock) + "}";
}
std::string catalogo() {
	std::string conf;
	for (const auto& [key, k] : keys())
		conf += (conf.empty() ? "\"" : ",\"") + key + "\":[" + std::to_string(cfg(key)) + "," + std::to_string(k.fallback) + "," + std::to_string(k.low) + "," + std::to_string(k.high) + "]";
	return "ok|{\"v\":" + std::to_string(g_cat) + ",\"cfg\":{" + conf + "}}";
}

std::string admin(const std::string& verb, map_session_data* sd, std::istringstream& in) {
	if (verb == "dar") {
		int32 fam = -1, lv = 0;
		in >> fam >> lv;
		if (in.fail() || fam < 0 || fam >= static_cast<int32>(ENC_FAMS.size()) || lv < 1 || lv > static_cast<int32>(ENC_FAMS[fam].ids.size()))
			return "err|Escolha um encantamento e um nível que existem.";
		t_sql sql;
		guarda(sd, ENC_FAMS[fam].ids[lv - 1], item{}, -1, 0, sql);
		journal(sd, "encantador.dar", "{\"card\":" + std::to_string(ENC_FAMS[fam].ids[lv - 1]) + "}", std::move(sql));
		return "ok|1";
	}
	std::string text;
	in >> text;
	std::vector<std::pair<std::string, int32>> list;
	std::istringstream parts(text);
	for (std::string part; std::getline(parts, part, ',');) {
		const size_t cut = part.find('=');
		const auto k = keys().find(part.substr(0, cut));
		int32 n = 0;
		if (k == keys().end() || cut == std::string::npos || !number(part.substr(cut + 1), k->second.low, k->second.high, n))
			return "err|" + (k == keys().end() ? std::string("Ajuste desconhecido") : "Use de " + std::to_string(k->second.low) + " a " + std::to_string(k->second.high)) + ". Nada foi salvo.";
		list.emplace_back(k->first, n);
	}
	const std::string by = "gm:" + std::to_string(sd->status.char_id);
	for (const auto& [key, n] : list)
		if (cfg(key) != n && !set_config_int(MODULE, key.c_str(), n, by.c_str()))
			return "err|Não consegui gravar; veja o log do servidor.";
	++g_cat;
	tell_all("@@event encantador catalogo");
	return "ok|1";
}

std::map<uint32, std::pair<std::string, std::string>> g_last;   ///< pedido repetido com a mesma senha não gasta de novo

}  // namespace

void encantador_init() {
	g_last.clear();
	if (!ready())
		return;
	load();
	npcedit_garante(MODULE, "Encantador", JT_4_F_SHAMAN, "O que você traz do fundo das dungeons, eu prendo na sua peça. Nada se perde comigo.");
}
void encantador_final() {
	g_last.clear();
	g_pecas.clear();
	g_guardados.clear();
}

int32 encantador_spot(const item& it) { return spot_of(it); }

uint32 encantador_achado(map_session_data& sd, bool arma) {
	if (!active())
		return 0;
	const int64 tem = pc_readaccountreg(&sd, reg_of("#ENC_ACH"));
	std::vector<std::pair<int32, uint32>> novos, todos;   // [bit, encantamento]
	int32 bit = 0;
	for (const s_enc_fam& f : ENC_FAMS)
		if (f.achado != 0) {
			const int32 b = bit++;
			if ((f.achado == 1 && !arma) || !item_db.exists(f.ids[0]))
				continue;
			todos.emplace_back(b, f.ids[0]);
			if ((tem >> b & 1) == 0)
				novos.emplace_back(b, f.ids[0]);
		}
	const auto& l = novos.empty() ? todos : novos;
	if (l.empty())
		return 0;
	const auto [b, card] = l[rnd_value<size_t>(0, l.size() - 1)];
	pc_setaccountreg(&sd, reg_of("#ENC_ACH"), tem | int64{ 1 } << b);
	t_sql sql;
	guarda(&sd, card, item{}, -1, 0, sql);
	journal(&sd, "encantador.abismo", "{\"card\":" + std::to_string(card) + "}", std::move(sql));
	return card;
}
std::vector<std::pair<uint32, bool>> encantador_achados() {
	std::vector<std::pair<uint32, bool>> o;
	for (const s_enc_fam& f : ENC_FAMS)
		if (f.achado != 0)
			o.emplace_back(f.ids[0], f.achado == 1);
	return o;
}

bool encantador_cala(const map_session_data& sd, int32 index, uint32 card) {
	if (g_pecas.empty() || index < 0 || index >= MAX_INVENTORY)
		return false;
	const item& it = sd.inventory.u.items_inventory[index];
	const auto p = g_pecas.find(it.unique_id);
	if (it.unique_id == 0 || p == g_pecas.end() || p->second != card)
		return false;
	const s_nivel eu = nivel_of(card);
	const bool sup = na_arma(eu.fam);
	for (int32 e = 0; e < EQI_MAX; ++e) {
		const int16 j = sd.equip_index[e];
		if (j < 0 || j == index || e == EQI_AMMO)
			continue;
		const item& o = sd.inventory.u.items_inventory[j];
		const int32 k = spot_of(o);
		const s_nivel ele = k >= 0 ? nivel_of(static_cast<uint32>(o.card[k])) : s_nivel{};
		if (ele.fam < 0 || (sup ? !na_arma(ele.fam) : ele.fam != eu.fam))
			continue;
		if (sup ? sd.equip_index[EQI_HAND_R] == j : ele.lv > eu.lv || (ele.lv == eu.lv && j < index))   // dois Supremos: vale o da mão direita
			return true;
	}
	return false;
}

void encantador_inherit(uint64 old_uid, uint64 new_uid) {
	const auto p = g_pecas.find(old_uid);
	if (p == g_pecas.end() || old_uid == new_uid || new_uid == 0)
		return;
	g_pecas[new_uid] = p->second;
	g_pecas.erase(old_uid);
	run("UPDATE IGNORE `midgard_encantador_peca` SET `unique_id` = " + std::to_string(new_uid) + " WHERE `unique_id` = " + std::to_string(old_uid));
}

int32 encantador_ui(const int32 fd, map_session_data* sd, const char* message) {
	if (sd == nullptr || message == nullptr)
		return -1;
	std::istringstream in(message);
	std::string req, verb, out;
	in >> req >> verb;
	if (in.fail() || req.size() > 15 || req.find_first_not_of("0123456789") != std::string::npos)
		return -1;
	if (!active())
		out = "err|O Encantador está desligado. Ligue com @midgard enable encantador.";
	else if (!sd->vars_ok || population_engine_is_population_pc(sd->id))
		out = "err|Personagem ainda carregando.";
	else if (verb == "estado")
		out = estado(sd, read_source(in));
	else if (verb == "catalogo")
		out = catalogo();
	else if (verb == "golpe")
		out = golpe(sd, in);
	else if (verb == "cfgset" || verb == "dar")
		out = pc_get_group_level(sd) < ADMIN ? "err|Só para administradores." : admin(verb, sd, in);
	else if (verb != "tentar" && verb != "trazer" && verb != "voltar")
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
			out = verb == "tentar" ? tentar(sd, in) : verb == "trazer" ? trazer(sd, in) : voltar(sd, in);
			if (out.rfind("ok", 0) == 0)
				last = { key, out };
		}
	}
	ui_reply(fd, req.c_str(), out);
	return 0;
}

}  // namespace midgard
