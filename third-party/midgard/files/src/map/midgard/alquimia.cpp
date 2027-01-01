// Midgard -- Alquimia (épico 59). Ver alquimia.hpp.

#include "alquimia.hpp"
#include "efeitos.hpp"

#include <algorithm>
#include <cstdlib>
#include <cstring>
#include <map>
#include <set>
#include <sstream>
#include <string>
#include <vector>

#include <common/random.hpp>
#include <common/showmsg.hpp>
#include <common/timer.hpp>

#include "../battle.hpp"
#include "../clif.hpp"
#include "../homunculus.hpp"
#include "../itemdb.hpp"
#include "../map.hpp"
#include "../pc.hpp"
#include "../population_engine.hpp"
#include "../script.hpp"
#include "../skill.hpp"
#include "../status.hpp"
#include "../storage.hpp"
#include "../unit.hpp"
#include "alquimia_receitas.hpp"
#include "cozinha.hpp"  // s_prato
#include "craft.hpp"
#include "grupo.hpp"
#include "itemedit.hpp"
#include "mesa.hpp"
#include "oficio_npc.hpp"
#include "midgard.hpp"
#include "observatory.hpp"
#include "powers.hpp"
#include "stock.hpp"

/// skill.cpp (apply-midgard.py): chance (0,1%) e quantidades do Change Material; false = item sem linha na tabela.
bool midgard_changematerial(t_itemid nameid, uint16& rate, const uint16*& qty, const uint16*& qty_rate);

namespace midgard {

namespace {

using namespace craft;

constexpr const char* MODULE = "alquimia";
constexpr const char* DIA = "#ALQ_D";   ///< limite por dia de cada receita, na conta
constexpr const char* SALDO = "#ALQ_S";
constexpr const char* EXP = "#ALQ_EXP";
constexpr int32 ADMIN = 99;
constexpr int32 LOTE = 100;        ///< usos por pedido
constexpr t_itemid MEDICINE_BOWL = 7134, EMBRYO = 7142;
constexpr const char* LIVROS_REG = "#ALQ_LIVROS$";
constexpr int32 OWN = 1000, MAX_OWN = 300;   ///< receitas criadas: 1000 a 1299 (as do jogo usam o índice do produce_db, até 299)
constexpr size_t MAX_MATS = MAX_PRODUCE_RESOURCE;

/// Skills de alquimia que têm receitas no produce_db. O Twilight não tem receita própria: é quantidade da Pharmacy.
constexpr uint16 GRUPOS[] = { AM_PHARMACY, GN_S_PHARMACY, BO_BIONIC_PHARMACY, GN_CHANGEMATERIAL, GN_MIX_COOKING, GN_MAKEBOMB };

constexpr struct { const char* key; int32 fallback, low, high; } KEYS[] = {
	{ "livros", 0, 0, 2 },
	{ "tigela", 0, 0, 100 },
	{ "sp", 0, 0, 100 },
	{ "nivel", 200, 1, MAX_LEVEL },
	{ "exp", 100, 10, 2000 },      // EXP de Alquimia, em %
	{ "usar", 60, 0, 90 },         // quanto da EXP vem de usar o que foi feito, em %
	{ "limite", 20, 0, 999 },      // vezes feitas e não usadas que ainda dão EXP; 0 = sem limite
	{ "queda", 5, 0, 999 },        // quanto essa conta cai por dia
	{ "estrela", 10, 0, 100 },     // duração a mais por estrela, em %
	{ "falha", 1, 0, 1 },          // 0 = as receitas próprias nunca falham
	{ "recarga", 20, 0, 600 },     // décimos de segundo entre duas poções de cura da Alquimia
	{ "npc", 1, 0, 1 },            // 1 = só fabrica perto do NPC do ofício (#1437)
	{ "longe", 260, 1, MAX_LEVEL },   // nível do Biolo no Legado que dispensa o NPC para a conta inteira (DEC-106)
};
int32 cfg(const char* key) {
	if (std::strcmp(key, "nivel") == 0)
		return power_alchemy_level();   // sem valor gravado, vale o rank do Legado
	for (const auto& k : KEYS)
		if (std::string(k.key) == key)
			return static_cast<int32>(std::clamp<int64>(config_int(MODULE, key, k.fallback), k.low, k.high));
	return 0;
}
bool active() { return ready() && config_int(MODULE, "enabled", 1) != 0; }

// ------------------------------------------------------------------ produção em andamento (ganchos do skill_produce_mix)

struct s_make {
	bool on = false, legacy = false;
	std::vector<item> out;
} g_make;

/// Guarda e devolve o estado de skill do personagem, que o skill_produce_mix lê para saber o nível.
struct make_scope {
	map_session_data* sd;
	uint16 id, lv, menu;
	make_scope(map_session_data* who, uint16 skill, uint16 level, bool legacy) : sd(who), id(who->skill_id_old), lv(who->skill_lv_old), menu(who->menuskill_id) {
		sd->skill_id_old = skill;
		sd->skill_lv_old = level;
		sd->menuskill_id = 0;
		g_make.on = true;
		g_make.legacy = legacy;
		g_make.out.clear();
	}
	~make_scope() {
		sd->skill_id_old = id;
		sd->skill_lv_old = lv;
		sd->menuskill_id = menu;
		g_make.on = false;
	}
};

// ------------------------------------------------------------------ quem pode e o que sabe

enum e_access : int32 { NOBODY, BY_CLASS, BY_LEGACY };
e_access access_of(const map_session_data& sd) {
	if (power_alchemy(sd))
		return BY_LEGACY;  // vale também para o Alchemist: as skills contam no máximo
	return (sd.class_ & MAPID_SECONDMASK) == MAPID_ALCHEMIST ? BY_CLASS : NOBODY;
}
/// Precisa do NPC alquimista por perto? A linha do Alchemist nunca; os outros, até o Biolo da conta chegar ao nível "longe" (DEC-106).
bool precisa_npc(const map_session_data& sd) {
	return cfg("npc") != 0 && (sd.class_ & MAPID_SECONDMASK) != MAPID_ALCHEMIST && !power_alchemy_far(sd);
}
int32 level_of(const map_session_data& sd, uint16 skill, bool legacy) {
	const int32 lv = pc_checkskill(&sd, skill);
	return legacy ? std::max(lv, skill_get_max(skill)) : lv;
}

/// Livros (Creation Guides) aprendidos na conta: "7144,7133".
std::set<t_itemid> learned(map_session_data* sd) {
	std::set<t_itemid> out;
	const char* text = pc_readaccountregstr(sd, reference_uid(add_str(LIVROS_REG), 0));
	std::istringstream in(text != nullptr ? text : "");
	for (std::string id; std::getline(in, id, ',');)
		if (const t_itemid n = static_cast<t_itemid>(std::strtoul(id.c_str(), nullptr, 10)); n > 0)
			out.insert(n);
	return out;
}
void learn(map_session_data* sd, const std::set<t_itemid>& books) {
	std::string text;
	for (const t_itemid id : books)
		text += (text.empty() ? "" : ",") + std::to_string(id);
	pc_setaccountregstr(sd, reference_uid(add_str(LIVROS_REG), 0), text.c_str());
}

// ------------------------------------------------------------------ nível e técnicas (#1344)

int64 reg_of(const std::string& name) { return reference_uid(add_str(name.c_str()), 0); }
int64 get(const map_session_data* sd, const std::string& name) { return pc_readaccountreg(sd, reg_of(name)); }
void put(map_session_data* sd, const std::string& name, int64 v) { pc_setaccountreg(sd, reg_of(name), v); }
void bump(map_session_data* sd, const std::string& name, int64 n) {
	if (n != 0)
		put(sd, name, get(sd, name) + n);
}
std::string count_reg(int32 recipe) { return "#ALQ_N" + std::to_string(recipe); }

/// Uma técnica a cada 10 níveis; valem nas receitas próprias. AlquimiaConta.js mostra as mesmas.
struct s_tec {
	int32 dose = 0, vezes = 1, dobro = 0, poupa = 0, acerto = 0, tudo = 0, exp = 0;
	explicit s_tec(int32 lv) {
		dose = lv >= 10 ? 2 : 0;                                    // unidades a mais nas poções de cura
		vezes = lv >= 50 ? 2 : 1;                                   // poções de cura em dobro
		dobro = lv >= 100 ? 30 : lv >= 70 ? 20 : lv >= 20 ? 10 : 0; // %: a receita rende o dobro (menos as gemas)
		poupa = lv >= 80 ? 25 : lv >= 30 ? 10 : 0;                  // %: não gasta o reagente raro
		acerto = lv >= 40 ? 100 : 0;                                // ‰
		tudo = lv >= 90 ? 10 : 0;                                   // %: não gasta nada
		exp = lv >= 60 ? 15 : 0;                                    // %
	}
};

// ------------------------------------------------------------------ receitas

bool in_groups(uint16 skill) {
	return std::find(std::begin(GRUPOS), std::end(GRUPOS), skill) != std::end(GRUPOS);
}
/// Uma receita pronta para usar: do jogo, do jogo com mudança do GM, ou criada (#1189).
struct s_rec {
	bool own = false, on = true, edited = false;
	bool nova = false;        ///< receita própria (alquimia_receitas.hpp): chance pelo nível de Alquimia, técnicas e estrelas (#1345)
	bool roll = false;        ///< sorteio próprio (criada, ou do jogo com chance fixa); senão, o skill_produce_mix inteiro
	bool fixed = false;       ///< roll: chance fixa; senão, a conta da Pharmacy com ajuste
	t_itemid nameid = 0, book = 0;
	uint16 req_skill = AM_PHARMACY;
	int32 req_skill_lv = 0;
	std::vector<std::pair<t_itemid, int32>> mats;
	int32 chance = 1000, adj = 0;  ///< décimos de 1%
	int32 lo = 1, hi = 1, zeny = 0, level = 0, day = 0;
	int32 alq = 0;            ///< nível de Alquimia que a receita pede; 0 = nenhum
	int32 exp = 0, exp_lv = 0;  ///< EXP em % de uma receita do nível `exp_lv`
	int32 lot = 1;            ///< quantas unidades valem uma vez na conta da EXP
	std::string family;       ///< família da janela; vazio = a de sempre
	std::string text;         ///< como está gravada; vazio = original do jogo
};
std::map<int32, s_rec> g_recs;
std::map<t_itemid, int32> g_by_item;   ///< item -> receita que dá a EXP dele; a própria ganha da do jogo
std::vector<s_skill_produce_db> g_orig;   ///< produce_db como veio do arquivo
uint32 g_seen = UINT32_MAX;

std::string key_of(int32 id) { return "r" + std::to_string(id); }
/// "on=1;i=504;lo=1;hi=3;c=fix;p=650;a=0;z=5000;l=200;d=20;f=esp;m=504.10,2912361.2" por cima de `rec`. "" = certo; senão o motivo.
std::string parse(const std::string& text, s_rec& rec) {
	std::istringstream in(text);
	std::string mode = rec.own || rec.nova ? "fix" : "jogo";
	int32 item = 0, on = 1;
	for (std::string part; std::getline(in, part, ';');) {
		const size_t cut = part.find('=');
		if (cut == std::string::npos)
			return "Pedido inválido.";
		const std::string k = part.substr(0, cut), v = part.substr(cut + 1);
		bool ok = true;
		if (k == "on") ok = number(v, 0, 1, on);
		else if (k == "i") ok = number(v, 1, INT32_MAX, item);
		else if (k == "lo") ok = number(v, 1, 9999, rec.lo);
		else if (k == "hi") ok = number(v, 1, 9999, rec.hi);
		else if (k == "p") ok = number(v, 1, 1000, rec.chance);
		else if (k == "a") ok = number(v, -600, 600, rec.adj);
		else if (k == "z") ok = number(v, 0, 999999999, rec.zeny);
		else if (k == "l") ok = number(v, 0, MAX_LEVEL, rec.level);
		else if (k == "d") ok = number(v, 0, 9999, rec.day);
		else if (k == "n") ok = number(v, 0, OFICIO_MAX, rec.alq);
		else if (k == "e") ok = number(v, 0, 5000, rec.exp);
		else if (k == "c") ok = v == "fix" || (!rec.nova && v == (rec.own ? "skill" : "jogo")), mode = v;
		else if (k == "f") ok = v.size() <= 8 && v.find_first_not_of("abcdefghijklmnopqrstuvwxyz") == std::string::npos, rec.family = v;
		else if (k == "m") {
			rec.mats.clear();
			std::istringstream list(v);
			for (std::string one; ok && std::getline(list, one, ',');) {
				const size_t dot = one.find('.');
				int32 id = 0, n = 0;
				ok = dot != std::string::npos && number(one.substr(0, dot), 1, INT32_MAX, id) && number(one.substr(dot + 1), 1, 9999, n);
				if (ok && !item_db.exists(static_cast<t_itemid>(id)))
					return "Material desconhecido: " + std::to_string(id) + ".";
				if (ok && !plain_mat(static_cast<t_itemid>(id)))
					return "Arma, armadura e outros itens que não empilham não servem de material.";
				if (ok && std::any_of(rec.mats.begin(), rec.mats.end(), [&](const auto& m) { return m.first == static_cast<t_itemid>(id); }))
					return "O mesmo material está duas vezes.";
				rec.mats.emplace_back(static_cast<t_itemid>(id), n);
			}
		} else
			ok = false;
		if (!ok)
			return "Valor inválido em \"" + k + "\".";
	}
	rec.on = on != 0;
	if (rec.own)
		rec.nameid = static_cast<t_itemid>(item);
	rec.roll = rec.own || mode == "fix";
	rec.fixed = mode == "fix";
	if (!item_db.exists(rec.nameid))
		return "Escolha o item que a receita produz.";
	if (rec.mats.empty() || rec.mats.size() + (rec.book != 0 ? 1 : 0) > MAX_MATS)
		return "Use de 1 a " + std::to_string(MAX_MATS - (rec.book != 0 ? 1 : 0)) + " materiais.";
	if (rec.hi < rec.lo)
		return "A quantidade máxima é menor que a mínima.";
	if (std::any_of(rec.mats.begin(), rec.mats.end(), [&](const auto& m) { return m.first == rec.nameid; }))
		return "O produto está na lista de materiais.";
	if (rec.own || rec.nova) {
		rec.exp_lv = rec.alq;
		rec.lot = std::max(1, (rec.lo + rec.hi + 1) / 2);
	}
	rec.edited = !rec.own;
	rec.text = text;
	return "";
}
/// Que nível de receita vale a EXP de uma do jogo (25% dela). O Change Material fica sem EXP: troca materiais em círculo.
int32 classic_level(const s_skill_produce_db& r) {
	switch (r.req_skill) {
		case GN_S_PHARMACY: return 35;
		case BO_BIONIC_PHARMACY: return 50;
		case GN_MIX_COOKING: case GN_MAKEBOMB: return 25;
		case AM_PHARMACY: break;
		default: return 0;
	}
	for (int32 m = 0; m < MAX_PRODUCE_RESOURCE; ++m)
		if (r.mat_id[m] != 0 && r.mat_amount[m] == 0)   // o livro diz a dificuldade
			return r.mat_id[m] == 7144 ? 5 : r.mat_id[m] == 7133 ? 20 : 15;
	return 5;
}
/// A receita como veio pronta: própria (601 em diante) ou do jogo, sem mudança.
bool original(int32 i, s_rec& rec) {
	for (const s_alquimia_receita& r : ALQUIMIA_RECEITAS) {
		if (r.id != i)
			continue;
		rec = {};
		rec.nova = rec.roll = rec.fixed = true;
		rec.nameid = static_cast<t_itemid>(r.item);
		rec.chance = 800;
		rec.lo = r.lo;
		rec.hi = r.hi;
		rec.day = r.day;
		rec.alq = rec.exp_lv = r.level;
		rec.exp = r.exp;
		rec.lot = std::max(1, (r.lo + r.hi + 1) / 2);
		rec.family = r.family;
		for (const auto& [mat, n] : r.mats)
			rec.mats.emplace_back(static_cast<t_itemid>(mat), n);
		return true;
	}
	if (i < 0 || i >= static_cast<int32>(g_orig.size()))
		return false;
	const s_skill_produce_db& r = g_orig[i];
	if (r.nameid == 0 || !in_groups(r.req_skill))
		return false;
	rec = {};
	rec.nameid = r.nameid;
	rec.req_skill = r.req_skill;
	rec.req_skill_lv = r.req_skill_lv;
	rec.exp = 25;
	rec.exp_lv = classic_level(r);
	rec.lot = 10;   // uma poção por vez: dez contam como uma receita
	for (int32 m = 0; m < MAX_PRODUCE_RESOURCE; ++m) {
		if (r.mat_id[m] == 0)
			continue;
		if (r.mat_amount[m] == 0)
			rec.book = r.mat_id[m];
		else
			rec.mats.emplace_back(r.mat_id[m], r.mat_amount[m]);
	}
	return true;
}
/// Relê as receitas quando a configuração muda. Materiais de receita do jogo mudam também no produce_db: a skill e a janela pedem o mesmo.
void load_recs() {
	if (!ready() || (g_seen == config_version() && !g_orig.empty()))
		return;
	if (g_orig.empty())
		g_orig.assign(std::begin(skill_produce_db), std::end(skill_produce_db));
	g_seen = config_version();
	g_recs.clear();
	for (int32 i = 0; i < MAX_SKILL_PRODUCE_DB; ++i) {
		s_rec rec;
		if (!original(i, rec))
			continue;
		skill_produce_db[i] = g_orig[i];
		if (const std::string text = config_str(MODULE, key_of(i).c_str(), "x"); text != "x") {
			s_rec now = rec;
			if (const std::string why = parse(text, now); why.empty()) {
				rec = now;
				s_skill_produce_db& db = skill_produce_db[i];
				std::fill(std::begin(db.mat_id), std::end(db.mat_id), 0);
				std::fill(std::begin(db.mat_amount), std::end(db.mat_amount), 0);
				size_t at = 0;
				if (rec.book != 0)
					db.mat_id[at++] = rec.book;
				for (const auto& [id, n] : rec.mats) {
					db.mat_id[at] = id;
					db.mat_amount[at++] = static_cast<uint16>(n);
				}
			} else
				ShowWarning("Midgard: alquimia: receita %d do jogo com mudanca invalida (%s); valendo a original.\n", i, why.c_str());
		}
		g_recs.emplace(i, std::move(rec));
	}
	for (const s_alquimia_receita& r : ALQUIMIA_RECEITAS) {
		s_rec rec;
		original(r.id, rec);
		if (const std::string text = config_str(MODULE, key_of(r.id).c_str(), "x"); text != "x") {
			s_rec now = rec;
			if (const std::string why = parse(text, now); why.empty())
				rec = now;
			else
				ShowWarning("Midgard: alquimia: receita %d com mudanca invalida (%s); valendo a original.\n", r.id, why.c_str());
		}
		g_recs.emplace(r.id, std::move(rec));
	}
	for (int32 i = OWN; i < OWN + MAX_OWN; ++i) {
		const std::string text = config_str(MODULE, key_of(i).c_str(), "x");
		if (text == "x")
			continue;
		s_rec rec;
		rec.own = true;
		if (!parse(text, rec).empty())   // item excluído no editor: fica na lista do admin, fora da janela
			rec.on = false;
		rec.text = text;
		g_recs.emplace(i, std::move(rec));
	}
	g_by_item.clear();
	for (const bool nova : { true, false })
		for (const auto& [i, r] : g_recs)
			if (r.nova == nova && r.on && r.nameid != 0 && r.exp > 0 && r.exp_lv > 0)
				g_by_item.emplace(r.nameid, i);
}
const s_rec& rec_of(int32 i) {
	static const s_rec none;
	const auto it = g_recs.find(i);
	return it == g_recs.end() ? none : it->second;
}
/// Receita que o módulo faz. Material que não empilha (arma, escudo) fica só na skill: o jogador escolhe a peça.
bool usable(int32 i) {
	const s_rec& r = rec_of(i);
	if (r.nameid == 0 || !r.on || !item_db.exists(r.nameid) || itemedit_off(static_cast<uint32>(r.nameid)))
		return false;
	return !r.mats.empty() && std::all_of(r.mats.begin(), r.mats.end(), [](const auto& m) { return plain_mat(m.first) && !itemedit_off(static_cast<uint32>(m.first)); });
}
t_itemid book_of(int32 i) { return rec_of(i).book; }

/// Conjuntos de material por uso: o Mix Cooking e o Make Bomb no nível 2 fazem 10 de uma vez.
int32 sets_of(uint16 skill, int32 lv) {
	return (skill == GN_MIX_COOKING || skill == GN_MAKEBOMB) && lv > 1 ? 10 : 1;
}

/// O que a conta do pedido precisa saber do personagem, lido uma vez.
struct s_ctx {
	map_session_data* sd;
	bool legacy;
	int32 books, bowl;
	int32 alq;                    ///< nível de Alquimia da conta
	s_tec tec;
	bool fails;
	std::set<t_itemid> known;     ///< livros que contam agora
	explicit s_ctx(map_session_data* who) : sd(who), legacy(access_of(*who) == BY_LEGACY), books(cfg("livros")), bowl(cfg("tigela")), alq(alquimia_level(who)), tec(alq), fails(cfg("falha") != 0) {}
	int32 stars(int32 i) const { return rec_of(i).nova ? oficio_stars(get(sd, count_reg(i))) : 0; }
	/// Receita própria: a chance dela no nível dela, +2,5% por nível acima, +2% por estrela e a técnica, em ‰.
	int32 chance(int32 i) const {
		const s_rec& r = rec_of(i);
		return fails ? std::clamp(r.chance + 25 * (alq - r.alq) + 20 * stars(i) + tec.acerto, 1, 1000) : 1000;
	}
	bool cura(const s_rec& r) const { return r.family == "cura"; }
	int32 dobro(const s_rec& r) const { return r.family == "gema" ? 0 : tec.dobro; }
	int32 rende(const s_rec& r, int32 n) const { return cura(r) ? (n + tec.dose) * tec.vezes : n; }
	int32 lv(uint16 skill) const { return level_of(*sd, skill, legacy); }
	bool has_book(int32 i) const {
		const t_itemid b = book_of(i);
		return books == 0 || b == 0 || known.count(b) > 0;
	}
	/// Nível da skill e Bio Ethics do Homunculus Supplement, como no skill_can_produce_mix.
	bool has_skill(int32 i) const {
		const s_rec& r = rec_of(i);
		return lv(r.req_skill) >= r.req_skill_lv && (r.own || r.nova || r.nameid != ITEMID_HOMUNCULUS_SUPPLEMENT || lv(AM_BIOETHICS) > 0);
	}
	bool has_level(int32 i) const { return static_cast<int32>(sd->status.base_level) >= rec_of(i).level && alq >= rec_of(i).alq; }
	bool open(int32 i) const { return has_skill(i) && has_book(i) && has_level(i); }
	std::map<t_itemid, int64> mats(int32 i, int64 uses) const {
		const s_rec& r = rec_of(i);
		std::map<t_itemid, int64> out;
		for (const auto& [id, n] : r.mats)
			out[id] += uses * n * (r.roll ? 1 : sets_of(r.req_skill, lv(r.req_skill)));
		if (!r.own && !r.nova && r.req_skill == AM_PHARMACY && bowl > 0)
			out[MEDICINE_BOWL] += (uses * bowl + 99) / 100;
		return out;
	}
};

/// Livros à mão entram na conta (regra 1: ficam aprendidos). `stock` já traz os livros listados.
void read_books(s_ctx& c, const t_stock& stock) {
	std::set<t_itemid> have;
	for (const auto& [i, rec] : g_recs)
		if (usable(i))
			if (const auto s = stock.find(rec.book); s != stock.end() && s->second.bag + s->second.kafra() > 0)
				have.insert(s->first);
	have.erase(0);
	if (c.books != 1) {
		c.known = have;
		return;
	}
	c.known = learned(c.sd);
	const size_t before = c.known.size();
	c.known.insert(have.begin(), have.end());
	if (c.known.size() != before)
		learn(c.sd, c.known);
}
void add_books(t_stock& stock) {
	for (const auto& [i, rec] : g_recs)
		if (usable(i))
			if (const t_itemid b = rec.book; b != 0)
				stock[b];
}

// ------------------------------------------------------------------ chance: a mesma conta do skill_produce_mix, com a média do sorteio

struct s_yield {
	int32 chance = 0;    ///< de sair alguma coisa num uso, em 0,01%
	int64 mean = 0;      ///< unidades por uso, ×100
	int32 low = 0, high = 0;
};
/// Conta da Pharmacy sem o bônus de cada poção, em 0,01%.
int64 pharmacy_of(const s_ctx& c) {
	const status_data& st = *status_get_status_data(*c.sd);
	int64 per = c.lv(AM_LEARNINGPOTION) * 50 + c.lv(AM_PHARMACY) * 300 + c.sd->status.job_level * 20 + (st.int_ / 2) * 10 + st.dex * 10 + st.luk * 10;
	if (hom_is_active(c.sd->hd))
		per += hom_checkskill(c.sd->hd, HVAN_INSTRUCT) * 100;
	return per;
}
s_yield yield_of(const s_ctx& c, int32 i) {
	const s_rec& r = rec_of(i);
	const status_data& st = *status_get_status_data(*c.sd);
	const int32 job = c.sd->status.job_level, base = c.sd->status.base_level;
	s_yield y;
	if (r.nova) {
		y.chance = c.chance(i) * 10;
		y.low = c.rende(r, r.lo);
		y.high = c.rende(r, r.hi);
		y.mean = static_cast<int64>(y.chance) * (y.low + y.high) * (100 + c.dobro(r)) / 20000;
		return y;
	}
	if (r.roll) {
		int64 per = r.chance * 10;
		if (!r.fixed) {
			per = pharmacy_of(c) * battle_config.pp_rate / 100;
			if (c.sd->class_ & JOBL_BABY)
				per = per * 70 / 100;
			per = std::min<int64>(per, 10000) + r.adj * 10;   // o ajuste parte da chance que o jogador vê
		}
		y.chance = static_cast<int32>(std::clamp<int64>(per, 1, 10000));
		y.mean = static_cast<int64>(y.chance) * (r.lo + r.hi) / 200;
		y.low = r.lo;
		y.high = r.hi;
		return y;
	}
	switch (r.req_skill) {
		case AM_PHARMACY: {
			const int64 per = pharmacy_of(c);
			int32 add = 0, dice = 0;   // sorteio de 1 a 100, ×10
			switch (r.nameid) {
				case ITEMID_RED_POTION: case ITEMID_YELLOW_POTION: case ITEMID_WHITE_POTION: add = 2000; dice = 100; break;
				case ITEMID_ALCOHOL: add = 1000; dice = 100; break;
				case ITEMID_FIRE_BOTTLE: case ITEMID_ACID_BOTTLE: case ITEMID_MAN_EATER_BOTTLE: case ITEMID_MINI_BOTTLE: dice = 100; break;
				case ITEMID_YELLOW_SLIM_POTION: dice = -50; break;
				case ITEMID_WHITE_SLIM_POTION: case ITEMID_COATING_BOTTLE: dice = -100; break;
				default: break;
			}
			const int32 faces = std::max(1, std::abs(dice));
			int64 sum = 0;
			for (int32 d = 1; d <= faces; ++d) {
				int64 p = per + add + (dice > 0 ? d * 10 : dice < 0 ? -d * 10 : 0);
				if (battle_config.pp_rate != 100)
					p = p * battle_config.pp_rate / 100;
				if (c.sd->class_ & JOBL_BABY)
					p = p * 70 / 100;
				sum += std::clamp<int64>(p, 1, 10000);
			}
			y.chance = static_cast<int32>(sum / faces);
			y.mean = (sum / faces + 50) / 100;
			y.high = 1;
			return y;
		}
		case GN_CHANGEMATERIAL: {
			uint16 rate = 0;
			const uint16 *qty = nullptr, *qty_rate = nullptr;
			if (!midgard_changematerial(r.nameid, rate, qty, qty_rate))
				return y;
			int64 mean = 0, none = 1000000;
			for (int32 k = 0; k < 3; ++k) {
				if (qty[k] == 0 || qty_rate[k] == 0)
					continue;
				mean += static_cast<int64>(qty[k]) * qty_rate[k];
				none = none * (1000 - std::min<int32>(qty_rate[k], 1000)) / 1000;
				y.high += qty[k];
			}
			y.mean = mean * rate / 10000;   // ‰ × ‰, ×100
			y.chance = static_cast<int32>((1000000 - none) * rate / 100000);
			return y;
		}
		case GN_S_PHARMACY: {
			const int32 lv = std::clamp(c.lv(GN_S_PHARMACY), 1, 10), guard = c.lv(CR_FULLPROTECTION);
			constexpr int32 COUNT[] = { 7, 8, 8, 9, 9, 10, 10, 11, 11, 12 };
			int32 hard = 620 - 20 * lv;
			switch (r.nameid) {
				case ITEMID_HP_INCREASE_POTION_SMALL: case ITEMID_SP_INCREASE_POTION_SMALL: case ITEMID_CONCENTRATED_WHITE_POTION_Z: hard += 10; break;
				case ITEMID_BOMB_MUSHROOM_SPORE: case ITEMID_SP_INCREASE_POTION_MEDIUM: hard += 15; break;
				case ITEMID_HP_INCREASE_POTION_MEDIUM: case ITEMID_SP_INCREASE_POTION_LARGE: case ITEMID_VITATA500: hard += 20; break;
				case ITEMID_SEED_OF_HORNY_PLANT: case ITEMID_BLOODSUCK_PLANT_SEED: case ITEMID_CONCENTRATED_CEROMAIN_SOUP: hard += 30; break;
				case ITEMID_HP_INCREASE_POTION_LARGE: case ITEMID_CURE_FREE: hard += 40; break;
				default: break;
			}
			const int32 fixed = st.int_ + st.dex / 2 + st.luk + job + base + 5 * (c.lv(AM_LEARNINGPOTION) - 20) - hard;
			int64 sum = 0;
			int32 some = 0;
			y.low = INT16_MAX;
			for (int32 d = 0; d < 120; ++d)
				for (int32 g = 0; g < 4; ++g) {
					const int32 per = fixed + 31 + d + guard * (7 + g);
					const int32 n = std::max(0, COUNT[lv - 1] - (per < 1 ? 6 : per < 100 ? 5 : per < 300 ? 4 : per < 400 ? 3 : 0));
					sum += n;
					some += n > 0 ? 1 : 0;
					y.low = std::min(y.low, n);
					y.high = std::max(y.high, n);
				}
			y.mean = sum * 100 / 480;
			y.chance = some * 10000 / 480;
			return y;
		}
		case GN_MIX_COOKING:
		case GN_MAKEBOMB: {
			int32 hard = 0;
			switch (r.nameid) {
				case ITEMID_APPLE_BOMB: hard = 5; break;
				case ITEMID_COCONUT_BOMB: case ITEMID_MELON_BOMB: hard = 10; break;
				case ITEMID_BANANA_BOMB: hard = 20; break;
				default: hard = 15; break;   // Pineapple Bomb e as seis comidas
			}
			const int32 lv = c.lv(r.req_skill), per = job / 4 + st.luk / 2 + st.dex / 3;
			int64 sum = 0;
			int32 some = 0;
			y.low = INT16_MAX;
			for (int32 d = 0; d < 120; ++d) {
				const int32 left = per - (31 + d + hard);
				const int32 twice = lv > 1 ? (left >= 30 ? 21 : left >= 10 ? 20 : left >= -10 ? 16 : left >= -30 ? 10 : 0) : left >= 0 ? 2 : 0;
				sum += twice;
				some += twice > 0 ? 1 : 0;
				y.low = std::min(y.low, twice / 2);
				y.high = std::max(y.high, (twice + 1) / 2);
			}
			y.mean = sum * 100 / 240;
			y.chance = some * 10000 / 120;
			return y;
		}
		case BO_BIONIC_PHARMACY:
			y.low = y.high = 10 + std::max(1, c.lv(BO_BIONIC_PHARMACY));
			y.mean = y.high * 100;
			y.chance = 10000;
			return y;
		default:
			return y;
	}
}

// ------------------------------------------------------------------ plano: o que sai, o que falta e os intermediários

/// Quem faz este material: a primeira receita liberada que não seja conversão (Change Material troca um material por outro em círculo)
/// nem cobre zeny ou tenha limite por dia, que o jogador precisa escolher gastar.
int32 maker_of(const s_ctx& c, t_itemid id) {
	for (const auto& [i, r] : g_recs)
		if (r.nameid == id && r.req_skill != GN_CHANGEMATERIAL && r.zeny == 0 && r.day == 0 && usable(i) && c.open(i))
			return i;
	return -1;
}
/// As receitas deste personagem para o plano comum (craft.hpp). `c` precisa viver mais que o livro.
s_livro livro_of(const s_ctx& c) {
	return {
		[&c](int32 i, int64 uses) { return c.mats(i, uses); },
		[&c](t_itemid id) { return maker_of(c, id); },
		[&c](int32 i) { return yield_of(c, i).mean; },
	};
}

runs g_runs(MODULE);
bool g_making = false;   ///< o que é gasto numa receita sobe o nível dentro do make, que já conta na resposta

/// Unidades sem usar que ainda dão EXP ao fazer.
int64 room_of(const s_rec& r) { return static_cast<int64>(cfg("limite")) * r.lot; }
int32 queda_of(const s_rec& r) { return cfg("queda") * r.lot; }

/// O que aconteceu em `n` usos de uma receita própria. A falha devolve metade do material comum e nunca gasta reagente raro nem item da cadeia.
struct s_roll {
	int64 ok = 0, fail = 0, twice = 0, spared = 0, saved = 0, got = 0;
	t_amounts use;
};
bool keeps(t_itemid id) {
	if (ALQUIMIA_REAGENTES.count(static_cast<uint32>(id)) != 0)
		return true;
	const auto it = g_by_item.find(id);
	return it != g_by_item.end() && rec_of(it->second).nova;
}
s_roll roll(const s_ctx& c, int32 i, int64 n) {
	const s_rec& r = rec_of(i);
	const uint32 chance = c.chance(i);
	const int32 twice = c.dobro(r);
	s_roll x;
	for (int64 k = 0; k < n; ++k) {
		if (rnd() % 1000 >= chance) {
			++x.fail;
			continue;
		}
		++x.ok;
		int32 amount = c.rende(r, rnd_value(r.lo, r.hi));
		if (static_cast<int32>(rnd() % 100) < twice) {
			++x.twice;
			amount *= 2;
		}
		x.got += amount;
		if (static_cast<int32>(rnd() % 100) < c.tec.tudo + efeitos_de(*c.sd).poupa)   // com o combo do Álbum (#1490)
			++x.saved;
		else if (static_cast<int32>(rnd() % 100) < c.tec.poupa)
			++x.spared;
	}
	for (const auto& [id, need] : r.mats) {
		const int64 done = x.ok - x.saved, q = ALQUIMIA_REAGENTES.count(static_cast<uint32>(id)) != 0 ? need * (done - x.spared) : keeps(id) ? need * done : need * done + (need * x.fail + 1) / 2;
		if (q > 0)
			x.use[id] = q;
	}
	return x;
}

// ------------------------------------------------------------------ respostas

std::string list(map_session_data* sd, int32 src) {
	s_ctx c(sd);
	const e_access can = access_of(*sd);
	t_stock stock;
	add_books(stock);
	stock[MEDICINE_BOWL];
	for (const auto& [i, r] : g_recs)
		if (usable(i)) {
			stock[r.nameid];
			for (const auto& [id, n] : c.mats(i, 1))
				stock[id];
		}
	read_stock(sd, stock, src != SRC_BAG);
	read_books(c, stock);
	std::string out;
	for (const auto& [i, r] : g_recs) {
		if (!usable(i))
			continue;
		const s_yield y = yield_of(c, i);
		out += (out.empty() ? "[" : ",[") + std::to_string(i) + "," + std::to_string(r.nameid) + "," + std::to_string(r.req_skill) + "," + std::to_string(r.req_skill_lv) + ","
			+ (can != NOBODY && c.has_skill(i) ? "1," : "0,") + std::to_string(y.chance) + "," + std::to_string(y.mean) + "," + std::to_string(y.low) + "," + std::to_string(y.high) + ","
			+ std::to_string(book_of(i)) + "," + (c.has_book(i) ? "1,[" : "0,[");
		bool first = true;
		for (const auto& [id, n] : c.mats(i, 1)) {
			if (id == MEDICINE_BOWL && c.bowl < 100)
				continue;   // cobrada por lote: a janela mostra a porcentagem
			out += (first ? "[" : ",[") + std::to_string(id) + "," + std::to_string(n) + "]";
			first = false;
		}
		out += "]";
		const s_saldo s = r.exp_lv > 0 && r.exp > 0 ? saldo_of(sd, SALDO, r.nameid, queda_of(r)) : s_saldo{};
		out += ",{\"f\":\"" + r.family + "\",\"o\":" + (r.own ? "1" : "0") + ",\"z\":" + std::to_string(r.zeny) + ",\"l\":" + std::to_string(r.level) + ",\"d\":["
			+ std::to_string(r.day) + "," + std::to_string(r.day > 0 ? used_today(sd, DIA, i) : 0) + "],\"v\":" + (r.nova ? "1" : "0") + ",\"n\":" + std::to_string(r.alq) + ",\"x\":["
			+ std::to_string(r.exp_lv > 0 ? oficio_exp(r.exp_lv) * r.exp / r.lot : 0) + "," + std::to_string(r.nova ? get(sd, count_reg(i)) : 0) + "," + std::to_string(s.pend) + "," + std::to_string(room_of(r)) + ","
			+ std::to_string(s.cred) + "," + std::to_string(r.lot) + "]}";
		out += "]";
	}
	std::map<t_itemid, int64> bag;
	for (const auto& [id, s] : stock)
		if (s.bag > 0)
			bag[id] = s.bag;
	for (auto it = stock.begin(); it != stock.end();)
		it = it->second.kafra() > 0 ? std::next(it) : stock.erase(it);
	std::string skills, books, conf;
	for (const uint16 s : { AM_LEARNINGPOTION, AM_PHARMACY, AM_BIOETHICS, CR_FULLPROTECTION, GN_S_PHARMACY, GN_CHANGEMATERIAL, GN_MIX_COOKING, GN_MAKEBOMB, BO_BIONIC_PHARMACY })
		skills += (skills.empty() ? "\"" : ",\"") + std::to_string(s) + "\":" + std::to_string(c.lv(s));
	for (const t_itemid id : c.known)
		books += (books.empty() ? "" : ",") + std::to_string(id);
	for (const auto& k : KEYS)
		conf += std::string(conf.empty() ? "\"" : ",\"") + k.key + "\":" + std::to_string(cfg(k.key));
	return "ok|{\"can\":" + std::to_string(can) + ",\"cfg\":{" + conf + "},\"admin\":" + (pc_get_group_level(sd) >= ADMIN ? "1" : "0") + ",\"lv\":" + std::to_string(sd->status.base_level) + ",\"zeny\":" + std::to_string(sd->status.zeny)
		+ ",\"sp\":" + std::to_string(sd->battle_status.sp) + ",\"weight\":[" + std::to_string(sd->weight) + "," + std::to_string(sd->max_weight) + "],\"free\":" + std::to_string(pc_inventoryblank(sd))
		+ ",\"al\":{\"exp\":" + std::to_string(get(sd, EXP)) + ",\"lv\":" + std::to_string(c.alq) + ",\"next\":[" + std::to_string(get(sd, EXP) - oficio_total(c.alq)) + ","
		+ std::to_string(c.alq < OFICIO_MAX ? oficio_need(c.alq) : 0) + "],\"tot\":[" + std::to_string(get(sd, "#ALQ_TOT")) + "," + std::to_string(get(sd, "#ALQ_FAL")) + "," + std::to_string(get(sd, "#ALQ_DOB"))
		+ "]},\"npc\":" + oficio_json(*sd, MODULE, precisa_npc(*sd)) + ",\"mesa\":\"" + mesa_text(*sd) + "\",\"sk\":{" + skills + "},\"books\":[" + books + "],\"r\":[" + out + "],\"bag\":" + pairs(bag) + ",\"kafra\":" + stock_json(stock) + "}";
}

/// Motivo de não poder fazer esta receita; vazio = pode.
std::string refusal(const s_ctx& c, int32 i) {
	if (!usable(i))
		return "Receita desconhecida.";
	if (access_of(*c.sd) == NOBODY)
		return "Só Alchemist e superiores, ou com o poder do Biolo no Legado.";
	const s_rec& r = rec_of(i);
	if (!c.has_level(i))
		return c.alq < r.alq ? "Precisa do nível " + std::to_string(r.alq) + " de Alquimia." : "Precisa do nível de base " + std::to_string(r.level) + ".";
	if (!c.has_skill(i))
		return std::string("Precisa de ") + (c.lv(r.req_skill) < r.req_skill_lv ? skill_get_desc(r.req_skill) : skill_get_desc(AM_BIOETHICS)) + ".";
	if (!c.has_book(i)) {
		const std::shared_ptr<item_data> book = item_db.find(book_of(i));
		return "Precisa do livro " + (book != nullptr ? book->ename : std::to_string(book_of(i))) + ".";
	}
	return "";
}

bool read_request(std::istringstream& in, int32& recipe, int64& uses, int32& src, int32& chain) {
	in >> recipe >> uses >> src >> chain;
	src = src == SRC_BAG_FIRST || src == SRC_KAFRA_FIRST ? src : SRC_BAG;
	return !in.fail() && uses >= 1 && uses <= MAX_USOS;
}
void load(s_ctx& c, t_stock& stock, int32 recipe, int32 src, bool chain) {
	t_stock books;
	add_books(books);
	read_stock(c.sd, books, src != SRC_BAG);
	read_books(c, books);
	if (usable(recipe)) {
		closure(livro_of(c), recipe, chain, stock);
		read_stock(c.sd, stock, src != SRC_BAG);
	}
}

std::string plan(map_session_data* sd, std::istringstream& in) {
	int32 recipe = -1, src = SRC_BAG, chain = 0;
	int64 uses = 0;
	if (!read_request(in, recipe, uses, src, chain))
		return "err|Quantidade inválida.";
	s_ctx c(sd);
	t_stock stock;
	load(c, stock, recipe, src, chain != 0);
	if (!usable(recipe))
		return "err|Receita desconhecida.";
	const s_plan p = plan_of(livro_of(c), stock, recipe, uses, chain != 0);
	std::string steps;
	for (const s_step& s : p.steps)
		steps += (steps.empty() ? "[" : ",[") + std::to_string(s.recipe) + "," + std::to_string(s.uses) + "," + std::to_string(s.uses * yield_of(c, s.recipe).mean) + "]";
	return "ok|{\"steps\":[" + steps + "],\"use\":" + pairs(p.use) + ",\"lack\":" + pairs(p.lack) + ",\"max\":" + std::to_string(most(livro_of(c), stock, recipe, chain != 0, MAX_USOS))
		+ ",\"why\":\"" + refusal(c, recipe) + "\"}";
}

/// Última resposta do make por personagem: pedido repetido com a mesma senha não gasta de novo.
std::map<uint32, std::pair<std::string, std::string>> g_last;

std::string make(map_session_data* sd, std::istringstream& in) {
	int32 recipe = -1, src = SRC_BAG, chain = 0;
	int64 uses = 0;
	std::string key;
	if (!read_request(in, recipe, uses, src, chain) || !(in >> key) || key.size() > 24)
		return "err|Pedido inválido.";
	auto& last = g_last[sd->status.char_id];
	if (last.first == key)
		return last.second;
	if (const std::string far = oficio_recusa(*sd, MODULE, precisa_npc(*sd)); !far.empty())
		return "err|" + far + " Nada foi gasto.";
	s_ctx c(sd);
	const int32 was = c.alq;
	const int64 exp_was = get(sd, EXP);
	const bool kafra = src != SRC_BAG;
	t_stock stock;
	load(c, stock, recipe, src, chain != 0);
	if (const std::string why = refusal(c, recipe); !why.empty())
		return "err|" + why + " Nada foi gasto.";
	std::string done, stop, why, first, star;
	std::map<t_itemid, int64> made, spent;
	int64 paid = 0, noexp = 0;
	struct s_flag { s_flag() { g_making = true; } ~s_flag() { g_making = false; } } making;
	t_amounts& mine = g_runs.of(sd->status.char_id, key);
	for (int32 budget = LOTE; stop.empty();) {
		if (kafra && kafra_busy(sd)) {  // as páginas fora da memória não contam agora: esperar, não dizer que falta
			stop = "wait";
			break;
		}
		if (uses <= 0) {
			stop = "done";
			break;
		}
		if (budget <= 0) {
			stop = "batch";
			break;
		}
		if (const int32 now = alquimia_level(sd); now != c.alq) {   // o nível pode subir no meio
			c.alq = now;
			c.tec = s_tec(now);
		}
		// O maior pedaço possível do que falta; sem material nem para um uso, para dizendo o que falta.
		s_plan p = plan_of(livro_of(c), stock, recipe, uses, chain != 0);
		if (!p.lack.empty()) {
			const int64 some = most(livro_of(c), stock, recipe, chain != 0, uses);
			if (some <= 0) {
				p = plan_of(livro_of(c), stock, recipe, 1, chain != 0);
				stop = "lack";
				why = p.lack.empty() ? "" : std::to_string(p.lack.begin()->first);
				break;
			}
			p = plan_of(livro_of(c), stock, recipe, some, chain != 0);
		}
		const s_step step = p.steps.front();
		const s_rec& r = rec_of(step.recipe);
		const s_yield y = yield_of(c, step.recipe);
		int64 n = std::min<int64>(step.uses, budget);
		while (n > 0 && !fits(sd, { { r.nameid, n * y.high * (r.nova && c.dobro(r) > 0 ? 2 : 1) } }, r.nova ? 0 : freed_weight(stock, c.mats(step.recipe, n), src)))
			n /= 2;
		if (n <= 0) {
			stop = "full";
			break;
		}
		if (r.day > 0) {
			n = std::min<int64>(n, r.day - used_today(sd, DIA, step.recipe));
			if (n <= 0) {
				stop = "day";
				break;
			}
		}
		if (r.zeny > 0) {
			n = std::min<int64>(n, sd->status.zeny / r.zeny);
			if (n <= 0) {
				stop = "zeny";
				break;
			}
		}
		const uint16 lv = static_cast<uint16>(std::max(1, c.lv(r.req_skill)));
		if (const int32 pct = r.nova ? 0 : cfg("sp"); pct > 0) {
			const int64 each = (static_cast<int64>(skill_get_sp(r.req_skill, lv)) * pct + 99) / 100;
			if (each > 0) {
				n = std::min<int64>(n, sd->battle_status.sp / each);
				if (n <= 0) {
					stop = "sp";
					break;
				}
				status_zap(sd, 0, each * n);
			}
		}
		std::string from;
		bool ok = true;
		s_roll x;   // sorteado antes de tirar os materiais: a falha e as técnicas mudam quanto se gasta
		if (r.nova)
			x = roll(c, step.recipe, n);
		t_amounts gasto = r.nova ? x.use : c.mats(step.recipe, n);
		// Receita clássica não tem técnica: o combo do Álbum que poupa material entra aqui, se o produto ainda couber com o que ficou na mochila.
		if (const int64 livres = r.nova ? 0 : efeito_poupa(*sd, n); livres > 0) {
			const t_amounts menos = livres < n ? c.mats(step.recipe, n - livres) : t_amounts();
			if (fits(sd, { { r.nameid, n * y.high } }, freed_weight(stock, menos, src)))
				gasto = menos;
		}
		for (const auto& [id, need] : gasto) {
			t_taken taken;
			ok = take_stock(sd, id, need, src, LOG_TYPE_PRODUCE, taken);
			from += (from.empty() ? "[" : ",[") + std::to_string(id) + "," + taken_json(taken) + "]";
			spent[id] += need;
			if (!ok)
				break;
			obs_workshop(*sd, "material", "alchemy", std::to_string(id), 1, -need);
		}
		if (!ok) {  // a Kafra mudou no meio (outro módulo): o log do servidor diz o que saiu
			stop = "busy";
			break;
		}
		if (r.zeny > 0) {
			const zeny_source_scope source("alchemy");
			pc_payzeny(sd, static_cast<int32>(n * r.zeny), LOG_TYPE_CONSUME);   // coube no zeny logo acima
			paid += n * r.zeny;
		}
		if (r.day > 0)
			add_today(sd, DIA, step.recipe, n);
		std::vector<item> out;
		if (r.nova) {
			if (x.got > 0) {
				item it = {};
				it.nameid = r.nameid;
				it.identify = 1;
				it.amount = static_cast<int16>(x.got);
				out.push_back(it);
			}
		} else {
			// A skill vai no pedido: com 0, o skill_produce_mix lê nível 0 e a Special Pharmacy sai do vetor de quantidades.
			make_scope scope(sd, r.req_skill, lv, c.legacy);
			if (r.roll) {
				for (int64 k = 0; k < n; ++k) {
					if (rnd() % 10000 >= static_cast<uint32>(y.chance))
						continue;
					item it = {};
					it.nameid = r.nameid;
					it.identify = 1;
					const int32 amount = rnd_value(r.lo, r.hi), each = itemdb_isstackable(r.nameid) ? amount : 1;
					for (int32 left = amount; left > 0; left -= each)
						alquimia_additem(sd, &it, each);
				}
			} else if (r.req_skill == AM_PHARMACY)
				skill_produce_mix(sd, r.req_skill, r.nameid, 0, 0, 0, static_cast<int32>(n), static_cast<int16>(step.recipe));
			else
				for (int64 k = 0; k < n; ++k)
					skill_produce_mix(sd, r.req_skill, r.nameid, 0, 0, 0, sets_of(r.req_skill, lv), static_cast<int16>(step.recipe));
			out.swap(g_make.out);
		}
		int64 got = 0;
		for (const item& it : out) {
			got += it.nameid == r.nameid ? it.amount : 0;
			made[it.nameid] += it.amount;
			if (step.recipe == recipe)
				mine[it.nameid] += it.amount;
		}
		deliver(sd, out, MODULE);
		if (r.exp > 0 && r.exp_lv > 0 && (got > 0 || r.nova)) {
			// Como na Cozinha: aqui sai só a parte de fazer; a de usar vem no alquimia_usou. Em centésimos até o fim.
			const int32 queda = queda_of(r);
			const int64 each = oficio_exp(r.exp_lv) * r.exp;
			const double times = r.nova ? x.ok + x.fail * 0.25 : static_cast<double>(got) / r.lot;
			int64 xp = static_cast<int64>(each * times * (100 - cfg("usar")) / 100);
			if (const int64 room = room_of(r); room > 0 && got > 0) {
				const int64 count = std::min(got, std::max<int64>(0, room - saldo_of(sd, SALDO, r.nameid, queda).pend));
				xp = xp * count / got;
				noexp += got - count;
			}
			saldo_made(sd, SALDO, r.nameid, got, queda);
			if (r.nova) {
				const int64 before = get(sd, count_reg(step.recipe));
				if (before == 0 && x.ok > 0) {
					xp += each * 5;
					first += (first.empty() ? "" : ",") + std::to_string(step.recipe);
				}
				bump(sd, count_reg(step.recipe), x.ok);
				if (const int32 now = oficio_stars(before + x.ok); now > oficio_stars(before))
					star += (star.empty() ? "[" : ",[") + std::to_string(step.recipe) + "," + std::to_string(now) + "]";
			}
			bump(sd, EXP, oficio_round(xp * (100 + c.tec.exp) / 100 * cfg("exp") / 100));
		}
		if (r.nova) {
			bump(sd, "#ALQ_TOT", x.ok);
			bump(sd, "#ALQ_FAL", x.fail);
			bump(sd, "#ALQ_DOB", x.twice);
		}
		obs_workshop(*sd, "workshop", "alchemy", std::to_string(r.nameid), n, got);
		done += (done.empty() ? "[" : ",[") + std::to_string(step.recipe) + "," + std::to_string(n) + "," + std::to_string(got) + ",[" + from + "]"
			+ (r.nova ? ",[" + std::to_string(x.ok) + "," + std::to_string(x.fail) + "," + std::to_string(x.twice) + "," + std::to_string(x.spared) + "," + std::to_string(x.saved) + "]]" : "]");
		budget -= static_cast<int32>(n);
		if (step.recipe == recipe)
			uses -= n;
		read_stock(sd, stock, kafra);
	}
	const int64 gained = get(sd, EXP) - exp_was;   // com a parte de usar do que virou ingrediente
	if (!done.empty()) {
		s_event e;
		e.operation_id = new_operation_id(MODULE, sd->status.char_id);
		e.event_type = "alchemy.make";
		e.source = MODULE;
		fill_actor(e, sd);
		e.payload = "{\"r\":" + std::to_string(recipe) + ",\"use\":" + pairs(spent) + ",\"zeny\":" + std::to_string(paid) + ",\"made\":" + pairs(made) + ",\"xp\":" + std::to_string(gained) + "}";
		value_save(sd, std::move(e));
	}
	last = { key, "ok|{\"a\":[" + done + "],\"made\":" + pairs(made) + ",\"left\":" + std::to_string(uses) + ",\"stop\":\"" + stop + "\",\"why\":\"" + why + "\",\"noexp\":" + std::to_string(noexp)
		+ ",\"xp\":" + std::to_string(gained) + ",\"al\":[" + std::to_string(was) + "," + std::to_string(alquimia_level(sd)) + "],\"first\":[" + first + "],\"star\":[" + star + "]}" };
	return last.second;
}

/// Fama de alquimista e homúnculo (#901).
std::string fame(map_session_data* sd) {
	std::string top, hom = "null", skills;
	for (const fame_list& f : chemist_fame_list)
		if (f.id != 0 && f.fame > 0)
			top += (top.empty() ? "[\"" : ",[\"") + json_esc(f.name) + "\"," + std::to_string(f.fame) + "," + (f.id == sd->status.char_id ? "1]" : "0]");
	if (sd->status.hom_id != 0 && sd->hd != nullptr) {
		const s_homunculus& h = sd->hd->homunculus;
		hom = "{\"name\":\"" + json_esc(h.name) + "\",\"class\":" + std::to_string(h.class_) + ",\"level\":" + std::to_string(h.level) + ",\"hunger\":" + std::to_string(h.hunger)
			+ ",\"grade\":" + std::to_string(static_cast<int32>(hom_get_intimacy_grade(sd->hd))) + ",\"hp\":[" + std::to_string(sd->hd->battle_status.hp) + "," + std::to_string(sd->hd->battle_status.max_hp)
			+ "],\"state\":" + std::to_string(h.vaporize) + "}";
	}
	for (const uint16 s : { AM_CALLHOMUN, AM_REST, AM_RESURRECTHOMUN })
		skills += (skills.empty() ? "\"" : ",\"") + std::to_string(s) + "\":" + std::to_string(pc_checkskill(sd, s));
	return "ok|{\"class\":" + std::string((sd->class_ & MAPID_SECONDMASK) == MAPID_ALCHEMIST ? "1" : "0") + ",\"points\":" + std::to_string(sd->status.fame) + ",\"rank\":"
		+ std::to_string(pc_famerank(sd->status.char_id, MAPID_ALCHEMIST)) + ",\"streak\":" + std::to_string(sd->potion_success_counter) + ",\"top\":[" + top + "],\"embryo\":"
		+ std::to_string(count_material(sd, EMBRYO)) + ",\"owns\":" + (sd->status.hom_id != 0 ? "1" : "0") + ",\"hom\":" + hom + ",\"sk\":{" + skills + "}}";
}
/// Botões do homúnculo: usam a skill de verdade (SP, Embryo e recarga dela).
std::string homunculus(map_session_data* sd, std::istringstream& in) {
	std::string what;
	in >> what;
	const uint16 skill = what == "call" ? AM_CALLHOMUN : what == "rest" ? AM_REST : what == "revive" ? AM_RESURRECTHOMUN : 0;
	if (skill == 0)
		return "err|Pedido inválido.";
	const uint8 lv = pc_checkskill(sd, skill);
	if (lv == 0)
		return std::string("err|Precisa da skill ") + skill_get_desc(skill) + ".";
	if (sd->ud.skilltimer != INVALID_TIMER || pc_issit(sd))
		return "err|Levante e espere a skill atual terminar.";
	return unit_skilluse_id(sd, sd->id, skill, lv) != 0 ? "ok|1" : "err|A skill não saiu: veja o SP, a recarga e o estado do homúnculo.";
}

std::string settings() {
	std::string now, def, low, high;
	for (const auto& k : KEYS) {
		const std::string name = std::string(now.empty() ? "\"" : ",\"") + k.key + "\":";
		now += name + std::to_string(cfg(k.key));
		def += name + std::to_string(k.fallback);
		low += name + std::to_string(k.low);
		high += name + std::to_string(k.high);
	}
	return "ok|{\"now\":{" + now + "},\"def\":{" + def + "},\"low\":{" + low + "},\"high\":{" + high + "}}";
}
std::string set_level(map_session_data* sd, std::istringstream& in) {
	int32 lv = 0;
	in >> lv;
	if (in.fail() || lv < 1 || lv > OFICIO_MAX)
		return "err|Use um nível de 1 a " + std::to_string(OFICIO_MAX) + ".";
	put(sd, EXP, oficio_total(lv));
	return "ok|1";
}
std::string change_settings(map_session_data* sd, std::istringstream& in) {
	std::string text;
	in >> text;
	std::vector<std::pair<const char*, int32>> list;
	std::istringstream parts(text);
	for (std::string part; std::getline(parts, part, ',');) {
		const size_t cut = part.find('=');
		const std::string key = part.substr(0, cut), value = cut == std::string::npos ? "" : part.substr(cut + 1);
		const auto k = std::find_if(std::begin(KEYS), std::end(KEYS), [&](const auto& it) { return key == it.key; });
		if (k == std::end(KEYS) || value.empty() || value.size() > 6 || value.find_first_not_of("0123456789") != std::string::npos)
			return "err|Ajuste inválido. Nada foi salvo.";
		const int32 n = std::atoi(value.c_str());
		if (n < k->low || n > k->high)
			return "err|" + key + ": use de " + std::to_string(k->low) + " a " + std::to_string(k->high) + ". Nada foi salvo.";
		list.emplace_back(k->key, n);
	}
	if (list.empty())
		return "err|Nenhum ajuste.";
	const std::string by = "gm:" + std::to_string(sd->status.char_id);
	bool ok = true;
	for (const auto& [key, n] : list)
		if (cfg(key) != n)
			ok = set_config_int(MODULE, key, n, by.c_str()) && ok;
	return ok ? settings() : "err|Não consegui gravar todos os valores; veja o log do servidor.";
}

// ------------------------------------------------------------------ admin: criar receitas e mudar as do jogo (#1189)

std::string text_of(const s_rec& r) {
	std::string m;
	for (const auto& [id, n] : r.mats)
		m += (m.empty() ? "" : ",") + std::to_string(id) + "." + std::to_string(n);
	if (r.nova)
		return "on=1;c=fix;p=" + std::to_string(r.chance) + ";lo=" + std::to_string(r.lo) + ";hi=" + std::to_string(r.hi) + ";z=0;l=0;d=" + std::to_string(r.day) + ";n=" + std::to_string(r.alq) + ";e="
			+ std::to_string(r.exp) + ";f=" + r.family + ";m=" + m;
	return "m=" + m;
}
/// rec: todas as receitas para o admin: criadas [id,"texto"] e do jogo [índice,item,skill,livro,"materiais originais","mudança ou nada"].
std::string admin_list() {
	std::string own, game;
	for (const auto& [i, r] : g_recs) {
		if (r.own) {
			own += (own.empty() ? "[" : ",[") + std::to_string(i) + ",\"" + json_esc(r.text.c_str()) + "\"]";
			continue;
		}
		s_rec first;
		original(i, first);
		game += (game.empty() ? "[" : ",[") + std::to_string(i) + "," + std::to_string(first.nameid) + "," + std::to_string(first.nova ? 0 : first.req_skill) + "," + std::to_string(first.book) + ",\""
			+ text_of(first) + "\",\"" + json_esc(r.text.c_str()) + "\"]";
	}
	return "ok|{\"own\":[" + own + "],\"game\":[" + game + "]}";
}
std::string write_rec(map_session_data* sd, int32 id, const std::string& text) {
	if (!set_config_str(MODULE, key_of(id).c_str(), text, ("gm:" + std::to_string(sd->status.char_id)).c_str()))
		return "err|Não consegui gravar; veja o log do servidor.";
	load_recs();
	tell_all("@@event alquimia receitas");
	return "ok|" + std::to_string(id);
}
/// recset <id | 0 = nova> <texto>. A receita inteira vai no texto; nada é gravado se algo estiver errado.
std::string admin_set(map_session_data* sd, std::istringstream& in) {
	int32 id = -1;
	std::string text;
	in >> id >> text;
	if (in.fail() || text.size() > 1000)
		return "err|Pedido inválido.";
	s_rec rec;
	if (id == 0 || id >= OWN) {
		rec.own = true;
		if (id != 0 && (!g_recs.count(id) || !rec_of(id).own))
			return "err|Essa receita não existe mais.";
	} else if (!original(id, rec) || !std::all_of(rec.mats.begin(), rec.mats.end(), [](const auto& m) { return plain_mat(m.first); }))
		return "err|Essa receita do jogo não pode ser mudada.";
	if (const std::string why = parse(text, rec); !why.empty())
		return "err|" + why;
	if (id == 0) {   // o número de uma receita excluída não volta: o limite por dia e o histórico são dela
		for (int32 i = OWN; i < OWN + MAX_OWN && id == 0; ++i)
			if (config_str(MODULE, key_of(i).c_str(), "-") == "-")
				id = i;
		if (id == 0)
			return "err|Já foram criadas " + std::to_string(MAX_OWN) + " receitas, o máximo.";
	}
	return write_rec(sd, id, text);
}
/// recdel <id>: exclui a criada; na do jogo, volta à original. "x" fica no lugar, e o histórico guarda o que havia.
std::string admin_del(map_session_data* sd, std::istringstream& in) {
	int32 id = -1;
	in >> id;
	if (in.fail() || !g_recs.count(id) || rec_of(id).text.empty())
		return "err|Nada para desfazer nessa receita.";
	return write_rec(sd, id, "x");
}
/// rechist <id> -> ok|[["data","autor","texto ou x"]], da mais nova para a mais velha.
std::string admin_hist(std::istringstream& in) {
	int32 id = -1;
	in >> id;
	if (in.fail() || id < 0 || id >= OWN + MAX_OWN)
		return "err|Pedido inválido.";
	return history(MODULE, key_of(id));
}

}  // namespace

void alquimia_init() {
	load_recs();
}
void alquimia_reapply() {
	g_orig.clear();   // o produce_db acabou de ser relido do arquivo
	load_recs();
}

bool alquimia_livre(uint16 skill_id) {
	return skill_id == AM_TWILIGHT1 || skill_id == AM_TWILIGHT2 || skill_id == AM_TWILIGHT3;
}

bool alquimia_fazendo() { return g_make.on; }

uint8 alquimia_checkskill(map_session_data* sd, uint16 skill_id) {
	return g_make.on ? static_cast<uint8>(level_of(*sd, skill_id, g_make.legacy)) : pc_checkskill(sd, skill_id);
}

char alquimia_additem(map_session_data* sd, item* it, int32 amount) {
	if (!g_make.on)
		return pc_additem(sd, it, amount, LOG_TYPE_PRODUCE);
	// Pilhas iguais num item só: uma entrega por pedido, não uma por uso.
	if (itemdb_isstackable(it->nameid))
		for (item& have : g_make.out)
			if (have.nameid == it->nameid && have.amount + amount <= MAX_AMOUNT && std::memcmp(have.card, it->card, sizeof(it->card)) == 0) {
				have.amount += static_cast<int16>(amount);
				return ADDITEM_SUCCESS;
			}
	g_make.out.push_back(*it);
	g_make.out.back().amount = static_cast<int16>(amount);
	return ADDITEM_SUCCESS;
}

bool alquimia_mudo() {
	return g_make.on;   // a janela tem o efeito dela
}

void alquimia_addfame(map_session_data& sd, int32 count) {
	if ((sd.class_ & MAPID_SECONDMASK) == MAPID_ALCHEMIST)   // pelo Legado, outra classe não tem ranking
		pc_addfame(sd, count);
}

int32 alquimia_ui(const int32 fd, map_session_data* sd, const char* message) {
	if (sd == nullptr || message == nullptr)
		return -1;
	std::istringstream in(message);
	std::string req, verb, out;
	in >> req >> verb;
	if (in.fail() || req.size() > 15 || req.find_first_not_of("0123456789") != std::string::npos)
		return -1;
	load_recs();
	if (!active())
		out = "err|A Alquimia está desligada. Ligue com @midgard enable alquimia.";
	else if (!sd->vars_ok || population_engine_is_population_pc(sd->id))
		out = "err|Personagem ainda carregando.";
	else if (verb == "list")
		out = list(sd, read_source(in));
	else if (verb == "plan")
		out = plan(sd, in);
	else if (verb == "cfg" || verb == "cfgset" || verb == "ofnivel")
		out = pc_get_group_level(sd) < ADMIN ? "err|Só para administradores." : verb == "cfg" ? settings() : verb == "ofnivel" ? set_level(sd, in) : change_settings(sd, in);
	else if (verb.rfind("rec", 0) == 0)
		out = pc_get_group_level(sd) < ADMIN ? "err|Só para administradores." : verb == "rec" ? admin_list() : verb == "recset" ? admin_set(sd, in) : verb == "recdel" ? admin_del(sd, in)
			: verb == "rechist" ? admin_hist(in) : "err|Pedido desconhecido.";
	else if (verb == "fame")
		out = fame(sd);
	else if (verb != "make" && verb != "guardar" && verb != "hom")
		out = "err|Pedido desconhecido.";
	else if (pc_cant_act(sd) || pc_isdead(sd) || sd->mail.item[0].nameid != 0)
		out = "err|Feche loja, troca, correio ou conversa com NPC. Nada foi gasto.";
	else
		out = verb == "make" ? make(sd, in) : verb == "guardar" ? g_runs.store(sd, in) : homunculus(sd, in);
	ui_reply(fd, req.c_str(), out);
	return 0;
}

int32 alquimia_level(const map_session_data* sd) { return oficio_level(get(sd, EXP)); }

void alquimia_usou(map_session_data& sd, uint32 item, int64 units) {
	if (units <= 0 || g_recs.empty() || !sd.vars_ok || !active() || population_engine_is_population_pc(sd.id))
		return;
	load_recs();
	const auto hit = g_by_item.find(static_cast<t_itemid>(item));
	if (hit == g_by_item.end())
		return;
	const s_rec& r = rec_of(hit->second);
	const int64 mine = saldo_used(&sd, SALDO, hit->first, units, queda_of(r));
	if (mine <= 0)
		return;
	const int32 was = alquimia_level(&sd);
	// Dez poções de cura valem uma receita: em décimos de milésimo até o fim, para a unidade não virar zero.
	const int64 cents = oficio_exp(r.exp_lv) * r.exp * cfg("usar") * mine * (100 + s_tec(was).exp) / 100 * cfg("exp") / 100 / 100 / r.lot;
	bump(&sd, EXP, oficio_round(cents));
	const int32 now = alquimia_level(&sd);
	if (now == was || g_making)
		return;
	const map_session_data* seen = grupo_conexao_de(sd);
	if (seen == nullptr)
		seen = &sd;
	if (seen->fd > 0)
		clif_displaymessage(seen->fd, ("@@event alquimia nivel " + std::to_string(was) + " " + std::to_string(now)).c_str());
}

int32 alquimia_duracao(const map_session_data& sd, uint32 item) {
	if (g_recs.empty() || !sd.vars_ok || !active())
		return 0;
	load_recs();
	const auto hit = g_by_item.find(static_cast<t_itemid>(item));
	return hit == g_by_item.end() || !rec_of(hit->second).nova ? 0 : oficio_stars(get(&sd, count_reg(hit->second))) * cfg("estrela");
}

namespace {
std::map<uint32, t_tick> g_drank;   ///< char_id -> quando a próxima poção de cura da Alquimia pode sair
/// Poções de cura próprias, pela lista que veio pronta: a recarga vale mesmo com a janela desligada ou a receita mudada.
const std::set<uint32>& curas() {
	static const std::set<uint32> list = [] {
		std::set<uint32> out;
		for (const s_alquimia_receita& r : ALQUIMIA_RECEITAS)
			if (std::string(r.family) == "cura")
				out.insert(static_cast<uint32>(r.item));
		return out;
	}();
	return list;
}
}  // namespace

bool alquimia_cura(uint32 item) { return curas().count(item) != 0; }

bool alquimia_espera(const map_session_data& sd, uint32 item) {
	if (curas().count(item) == 0)
		return false;
	const auto it = g_drank.find(sd.status.char_id);
	return it != g_drank.end() && DIFF_TICK(it->second, gettick()) > 0;
}
void alquimia_bebeu(const map_session_data& sd, uint32 item) {
	if (curas().count(item) != 0)
		g_drank[sd.status.char_id] = gettick() + cfg("recarga") * 100;
}

std::vector<s_prato> alquimia_proprias() {
	std::vector<s_prato> out;
	for (const auto& [id, r] : g_recs) {
		if ((!r.nova && !r.own) || !r.on || r.nameid == 0)
			continue;
		s_prato p{ static_cast<uint32>(r.nameid), {} };
		for (const auto& [mat, qty] : r.mats)
			p.need.emplace_back(static_cast<uint32>(mat), static_cast<uint32>(qty));
		out.push_back(std::move(p));
	}
	return out;
}

void alquimia_final() {
	g_last.clear();
	g_runs.clear();
}

}  // namespace midgard
