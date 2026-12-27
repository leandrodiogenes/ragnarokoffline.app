// Campo de Treino (épico 35). Protocolo e regras: treino.hpp. O client só mostra; o map-server valida tudo.
#include "treino.hpp"
#include "grupo.hpp"  // conta principal (contas ligadas, #797)

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdlib>
#include <cstring>
#include <map>
#include <memory>
#include <random>
#include <set>
#include <sstream>
#include <string>
#include <vector>

#include <common/malloc.hpp>
#include <common/mapindex.hpp>
#include <common/strlib.hpp>
#include <common/timer.hpp>
#include "../clif.hpp"
#include "../instance.hpp"
#include "../map.hpp"
#include "../mob.hpp"
#include "../npc.hpp"
#include "../pc.hpp"
#include "../population_engine.hpp"
#include "../script.hpp"
#include "../skill.hpp"
#include "../status.hpp"
#include "../autocaca/autocaca.hpp"
#include "../unit.hpp"
#include "../path.hpp"
#include "bestiary.hpp"
#include "chefes.hpp"
#include "midgard.hpp"
#include "mobedit.hpp"
#include "npcedit.hpp"  // Master Buffer (#1506)
#include "observatory.hpp"

namespace midgard {
namespace {
constexpr const char* INSTANCE = "Campo de Treino";
constexpr int32 INSTANCE_DB_ID = 11019;
constexpr const char* BASE_MAP = "guild_vs2";
constexpr const char* EVENT = "treino_ctrl::OnDummy";
constexpr int32 SLOTS = 10, FIELDS = 21, GROUP_MAX = 20, FIELD_MAX = 100, MIN_RANK = 2, NEAR_MAX = 40;
constexpr int16 ENTER_X = 50, ENTER_Y = 10;
constexpr t_tick RESPAWN = 2000, EMPTY_CLOSE = 120000;
constexpr uint64 HP_MAX = 2000000000;
/// ×N da vida (pedido do usuário: ×10.000). Acima de HP_MAX o resto vira redução de dano, até 1%: teto de 200 bi efetivos.
constexpr int32 MULT_MAX = 10000;
/// Células do guild_vs2 (centro, praça O/L/NO/NE/S, braços O/L/N, entrada S), na ordem das vagas da janela.
const int16 POS[SLOTS][2] = {{50, 50}, {41, 45}, {59, 45}, {41, 57}, {59, 57}, {50, 38}, {16, 50}, {84, 50}, {50, 84}, {50, 20}};
enum Field_ : int32 { MOB, ON, REV, SKILLS, HP, MULT, ELE, FORM, RAIO, FOLLOW, ESCORT, RESP, BEH, GREV, GHP, C1, Q1, C2, Q2, C3, Q3 };

using Cfg = std::array<int32, FIELDS>;
struct Unit {
	int32 mob = 0, gid = 0;
	t_tick dead = 0;
};
struct Slot {
	Cfg cfg{};
	Unit main;
	std::vector<Unit> grp;
	t_tick wave = 0;
};
/// Testar a rotação (#606): uma etapa = o Auto Caça batendo no dummy por `secs` com um rodízio.
struct RotStep {
	uint16 skill = 0;      // 0 = só ataque básico (com full = false)
	bool full = false;     // o rodízio salvo inteiro
	int64 dmg = 0, cost = 0;
	int32 uses = 0, hits = 0;
	double secs = 0;
};
struct Rot {
	bool on = false;
	int32 slot = -1, secs = 15, phase = 0;   // 0 preparar, 1 esperando o 1º golpe, 2 batendo, 3 pausa entre etapas
	size_t i = 0;
	t_tick at = 0;
	std::vector<RotStep> steps;
	std::string err;
};
/// Alvo do "Testar" do Editor de monstros (#1047).
struct Trial {
	Unit u;
	bool skills = true;
	bool fights = true;   // false = parado: não ataca, não anda, sem habilidade
	bool again = false;   // renasce ao morrer; sem isso, morreu, acabou (pedido do usuário, 2026-12-22)
	std::string attrs;
	bool immortal = false;   // o golpe que mataria enche a vida (treino_immortal); segue lutando
	std::string luta;   // habilidades e fases do rascunho (mobluta.hpp); "" = as salvas
};
constexpr int16 TRIAL_X = 50, TRIAL_Y = 28;
struct Field {
	Trial trial;
	int32 inst = 0;
	int16 m = -1;
	uint32 aid = 0;
	std::array<Slot, SLOTS> s;
	t_tick empty = 0;
	Rot rot;
};
std::map<uint32, Field> g_fields;  ///< por personagem
std::set<int16> g_maps;
std::set<int32> g_immortal, g_nosummon, g_noskill;
/// Vida ×N acima do teto da barra (HP_MAX): o resto fica aqui e enche a barra quando um golpe a zeraria.
/// O dano de cada golpe continua o real (antes virava redução de dano e escondia o número; pedido do usuário).
struct Pool {
	int64 left = 0, total = 0;
};
std::map<int32, Pool> g_pool;
bool g_timer = false;

std::string key(int32 i) { return "#TRN_" + std::to_string(i) + "$"; }
Cfg read_cfg(map_session_data* sd, int32 i) {
	Cfg c{};
	const char* raw = pc_readaccountregstr(sd, add_str(key(i).c_str()));
	if (raw == nullptr || *raw == '\0')
		return c;
	std::istringstream in(raw);
	std::string part;
	for (int32 k = 0; k < FIELDS && std::getline(in, part, ','); ++k)
		c[k] = std::atoi(part.c_str());
	return c;
}
void save_cfg(map_session_data* sd, int32 i, const Cfg& c) {
	std::string out;
	if (c[MOB] != 0)
		for (int32 k = 0; k < FIELDS; ++k)
			out += (k ? "," : "") + std::to_string(c[k]);
	pc_setaccountregstr(sd, add_str(key(i).c_str()), out.c_str());
}
/// Quantidade negativa = acompanhante desligado (guardado na vaga, não nasce nem conta no teto).
int32 group_size(const Cfg& c) { return c[MOB] ? std::max(0, c[Q1]) + std::max(0, c[Q2]) + std::max(0, c[Q3]) : 0; }
int32 eligible_rank(uint32 aid, int32 mob) { return mob_db.find(mob) ? bestiary_rank(aid, mob).rank : -1; }
bool bit(int32 v) { return v == 0 || v == 1; }

/// Mensagem do problema ou vazio. Confere cada número e o rank B de todos os monstros.
std::string check(map_session_data* sd, int32 slot, const Cfg& c) {
	if (c[MOB] == 0)
		return "";
	if (eligible_rank(conta_de(*sd), c[MOB]) < MIN_RANK)
		return "Esse monstro ainda não tem rank B no seu Bestiário.";
	if (!bit(c[ON]) || !bit(c[REV]) || !bit(c[SKILLS]) || c[HP] < 0 || c[HP] > 2 || c[MULT] < 2 || c[MULT] > MULT_MAX)
		return "Opção inválida.";
	if (c[ELE] != -1 && (c[ELE] / 10 < ELE_NEUTRAL || c[ELE] / 10 > ELE_UNDEAD || c[ELE] % 10 < 1 || c[ELE] % 10 > 4))
		return "Elemento inválido.";
	if (c[FORM] < 0 || c[FORM] > 2 || c[RAIO] < 1 || c[RAIO] > 5 || !bit(c[FOLLOW]) || !bit(c[ESCORT]) || !bit(c[RESP]) || !bit(c[BEH]) || !bit(c[GREV]) || !bit(c[GHP]))
		return "Opção do grupo inválida.";
	for (int32 k = C1; k <= C3; k += 2) {
		if (c[k] == 0 && c[k + 1] == 0)
			continue;
		if (std::abs(c[k + 1]) < 1 || std::abs(c[k + 1]) > 10)
			return "Cada acompanhante vai de 1 a 10.";
		if (eligible_rank(conta_de(*sd), c[k]) < MIN_RANK)
			return "Acompanhante sem rank B no seu Bestiário.";
	}
	if (group_size(c) > GROUP_MAX)
		return "No máximo " + std::to_string(GROUP_MAX) + " acompanhantes por vaga.";
	int32 total = 0;
	for (int32 i = 0; i < SLOTS; ++i) {
		const Cfg other = i == slot ? c : read_cfg(sd, i);
		if (other[MOB] && other[ON])
			total += 1 + group_size(other);
	}
	if (total > FIELD_MAX)
		return "O campo inteiro aceita até " + std::to_string(FIELD_MAX) + " monstros.";
	return "";
}

Field* field_of(map_session_data* sd) {
	const auto it = g_fields.find(sd->status.char_id);
	if (it == g_fields.end())
		return nullptr;
	if (instances.find(it->second.inst) == instances.end()) {  // a instância acabou sozinha: os monstros já não existem
		for (const Slot& s : it->second.s) {
			g_immortal.erase(s.main.gid);
			g_pool.erase(s.main.gid);
			g_nosummon.erase(s.main.gid);
			g_noskill.erase(s.main.gid);
			for (const Unit& u : s.grp) {
				g_immortal.erase(u.gid);
				g_pool.erase(u.gid);
				g_nosummon.erase(u.gid);
				g_noskill.erase(u.gid);
			}
		}
		g_maps.erase(it->second.m);
		g_fields.erase(it);
		return nullptr;
	}
	return &it->second;
}
bool inside(map_session_data* sd) {
	const Field* f = field_of(sd);
	return f != nullptr && sd->m == f->m;
}
bool alive(int32 gid) {
	const mob_data* md = gid ? map_id2md(gid) : nullptr;
	return md != nullptr && md->prev != nullptr && !status_isdead(*md);
}
void remove_unit(Unit& u) {
	g_immortal.erase(u.gid);
	g_pool.erase(u.gid);
	g_nosummon.erase(u.gid);
	g_noskill.erase(u.gid);
	if (mob_data* md = u.gid ? map_id2md(u.gid) : nullptr; md != nullptr && !status_isdead(*md)) {
		md->state.npc_killmonster = 1;  // sem evento, sem abate contado
		status_kill(md);
	}
	u.gid = 0;
	u.dead = 0;
}
void clear_slot(Slot& s) {
	for (Unit& u : s.grp)
		remove_unit(u);
	remove_unit(s.main);
	s.grp.clear();
	s.wave = 0;
}

/// Monstro comum não tem base_status próprio; sem ele, um debuff recalcularia tudo do banco (como na Bossnia).
status_data& own_status(mob_data& md) {
	if (md.base_status == nullptr) {
		md.base_status = static_cast<status_data*>(aCalloc(1, sizeof(status_data)));
		memcpy(md.base_status, &md.db->status, sizeof(status_data));
	}
	return *md.base_status;
}
void set_hp(mob_data& md, uint32 hp) {
	status_data& base = own_status(md);
	base.hp = base.max_hp = hp;
	status_set_maxhp(&md, hp, 0);
	status_set_hp(&md, hp, 0);
}
/// Revidar, skills, vida (0 real, 1 ×mult, 2 imortal) e elemento só neste monstro: o banco não muda.
void tune(mob_data& md, bool rev, bool skills, int32 hp, int32 mult, int32 ele) {
	status_data& base = own_status(md);
	uint32 mode = base.mode;
	if (!rev)
		mode = (mode & ~(MD_CANMOVE | MD_LOOTER | MD_AGGRESSIVE | MD_ASSIST | MD_CASTSENSORIDLE | MD_CANATTACK | MD_CASTSENSORCHASE |
			MD_CHANGECHASE | MD_ANGRY | MD_CHANGETARGETMELEE | MD_CHANGETARGETCHASE | MD_TARGETWEAK | MD_RANDOMTARGET))
			| MD_NOCAST | MD_KNOCKBACKIMMUNE | MD_TELEPORTBLOCK;
	else if (!skills)
		mode |= MD_NOCAST;
	base.mode = static_cast<e_mode>(mode);
	md.status.mode = static_cast<e_mode>(mode);
	if (ele >= 0) {
		base.def_ele = md.status.def_ele = static_cast<uint8>(ele / 10);
		base.ele_lv = md.status.ele_lv = static_cast<uint8>(ele % 10);
	}
	if (hp == 1 && mult > 1) {
		const uint64 total = static_cast<uint64>(md.status.max_hp) * mult;
		if (total > HP_MAX) {  // a barra fica no teto e o resto vai para a reserva (treino_reserve)
			set_hp(md, static_cast<uint32>(HP_MAX));
			g_pool[md.id] = Pool{static_cast<int64>(total - HP_MAX), static_cast<int64>(total)};
		} else
			set_hp(md, static_cast<uint32>(total));
	}
	if (hp == 2)
		g_immortal.insert(md.id);
}
/// noskill/nosummon entram antes do mob_spawn: a skill de nascimento (MSC_SPAWN) roda dentro dele e passava pela trava
/// (Hallucination do Nightmare Baphomet parado, 2026-12-13).
mob_data* spawn_one(int16 m, int16 x, int16 y, int32 mob, bool noskill, bool nosummon) {
	mob_data* md = mob_once_spawn_sub(nullptr, m, x, y, "--ja--", mob, EVENT, 0, AI_NONE);
	if (md == nullptr)
		return nullptr;
	if (noskill)
		g_noskill.insert(md->id);
	if (nosummon)
		g_nosummon.insert(md->id);
	mob_spawn(md);
	unit_setdir(md, DIR_SOUTH);  // de frente para quem entra pelo sul (o padrão é o norte)
	return md;
}
/// Célula livre perto de (x, y); senão, a própria posição da vaga.
void walkable(int16 m, int16& x, int16& y, int16 fx, int16 fy) {
	for (int32 r = 0; r <= 3; ++r)
		for (int32 dx = -r; dx <= r; ++dx)
			for (int32 dy = -r; dy <= r; ++dy)
				if (map_getcell(m, x + dx, y + dy, CELL_CHKPASS)) {
					x = static_cast<int16>(x + dx);
					y = static_cast<int16>(y + dy);
					return;
				}
	x = fx;
	y = fy;
}
void spawn_main(Field& f, int32 i) {
	Slot& s = f.s[i];
	const Cfg& c = s.cfg;
	g_immortal.erase(s.main.gid);
	g_pool.erase(s.main.gid);
	g_nosummon.erase(s.main.gid);
	g_noskill.erase(s.main.gid);
	mob_data* md = spawn_one(f.m, POS[i][0], POS[i][1], c[MOB], !c[REV] || !c[SKILLS], !c[ESCORT]);
	s.main.mob = c[MOB];
	s.main.gid = md ? md->id : 0;
	s.main.dead = 0;
	if (md == nullptr)
		return;
	tune(*md, c[REV], c[SKILLS], c[HP], c[MULT], c[ELE]);
	for (Unit& u : s.grp)  // acompanhantes que seguem o principal passam a seguir o novo
		if (mob_data* g = c[FOLLOW] && alive(u.gid) ? map_id2md(u.gid) : nullptr; g != nullptr)
			g->master_id = md->id;
}
void spawn_unit(Field& f, int32 i, int32 k, int32 n) {
	Slot& s = f.s[i];
	const Cfg& c = s.cfg;
	Unit& u = s.grp[k];
	g_immortal.erase(u.gid);
	g_pool.erase(u.gid);
	g_nosummon.erase(u.gid);
	g_noskill.erase(u.gid);
	const int16 cx = POS[i][0], cy = POS[i][1], r = static_cast<int16>(c[RAIO]);
	int16 x = cx, y = cy;
	if (c[FORM] == 0) {
		const double a = 6.283185307 * k / std::max(1, n);
		x = static_cast<int16>(cx + std::lround(std::cos(a) * r));
		y = static_cast<int16>(cy + std::lround(std::sin(a) * r));
	} else if (c[FORM] == 1) {
		static std::mt19937 rng(std::random_device{}());
		std::uniform_int_distribution<int32> d(-r, r);
		x = static_cast<int16>(cx + d(rng));
		y = static_cast<int16>(cy + d(rng));
	} else {
		x = static_cast<int16>(cx - n / 2 + k);
		y = static_cast<int16>(cy - r);
	}
	walkable(f.m, x, y, cx, cy);
	const bool own = c[BEH] == 1, rev = own ? c[GREV] : c[REV], skills = own ? c[GREV] : c[SKILLS];
	mob_data* md = spawn_one(f.m, x, y, u.mob, !rev || !skills, !c[ESCORT]);
	u.gid = md ? md->id : 0;
	u.dead = 0;
	if (md == nullptr)
		return;
	tune(*md, own ? c[GREV] : c[REV], own ? c[GREV] : c[SKILLS], own ? (c[GHP] ? 2 : 0) : c[HP], c[MULT], own ? -1 : c[ELE]);
	if (c[FOLLOW] && alive(s.main.gid))
		md->master_id = s.main.gid;
}
/// Esvazia e monta a vaga de novo com a configuração atual.
void build(Field& f, int32 i) {
	Slot& s = f.s[i];
	clear_slot(s);
	const Cfg& c = s.cfg;
	if (c[MOB] == 0 || !c[ON])
		return;
	for (int32 k = C1; k <= C3; k += 2)
		for (int32 q = 0; q < c[k + 1]; ++q)
			s.grp.push_back(Unit{c[k], 0, 0});
	spawn_main(f, i);
	for (size_t k = 0; k < s.grp.size(); ++k)
		spawn_unit(f, i, static_cast<int32>(k), static_cast<int32>(s.grp.size()));
}
void spawn_trial(Field& f) {
	Trial& t = f.trial;
	remove_unit(t.u);
	if (t.u.mob == 0)
		return;
	int16 x = TRIAL_X, y = TRIAL_Y;
	walkable(f.m, x, y, TRIAL_X, TRIAL_Y);
	mob_data* md = spawn_one(f.m, x, y, t.u.mob, !t.skills || !t.fights, false);
	if (md == nullptr)
		return;
	t.u.gid = md->id;
	mobedit_try(*md, t.attrs, t.luta);
	if (!t.skills || !t.fights)
		tune(*md, t.fights, t.skills, 0, 1, -1);
	if (t.immortal)
		g_immortal.insert(md->id);
	clif_clearunit_area(*md, CLR_OUTSIGHT);   // o client viu o monstro do cadastro: manda de novo com nível, HP e velocidade do rascunho
	clif_spawn(md);
}
void destroy(uint32 cid) {
	const auto it = g_fields.find(cid);
	if (it == g_fields.end())
		return;
	remove_unit(it->second.trial.u);
	for (Slot& s : it->second.s)
		clear_slot(s);
	g_maps.erase(it->second.m);
	if (instances.find(it->second.inst) != instances.end())
		instance_destroy(it->second.inst);
	g_fields.erase(it);
}
Field* ensure(map_session_data* sd) {
	if (Field* f = field_of(sd))
		return f;
	const int16 base = map_mapname2mapid(BASE_MAP);
	if (base < 0)
		return nullptr;
	const int32 inst = instance_create(sd->status.char_id, INSTANCE, IM_NONE);
	if (inst <= 0)
		return nullptr;
	int16 m = instance_mapid(base, inst);
	if (m < 0 && instance_addmap(inst) > 0)
		m = instance_mapid(base, inst);
	if (m < 0) {
		instance_destroy(inst);
		return nullptr;
	}
	// nomapflag: o rAthena cria o mapa da instância SEM a tabela de flags (vetor vazio) e qualquer setMapFlag escrevia fora
	// da memória (derrubava o map-server). Cria a tabela zerada (sem gvg, pvp, noteleport, armadilhas com 400%...) e só
	// então liga as regras do campo. Nunca map_setmapflag(..., false) de PvP/GvG aqui: ele avisa os jogadores do mapa.
	map_getmapdata(m)->initMapFlags();
	for (e_mapflag flag : {MF_NOBASEEXP, MF_NOJOBEXP, MF_NOMOBLOOT, MF_NOMVPLOOT, MF_NOPENALTY, MF_NOMEMO, MF_NOBRANCH})
		map_setmapflag(m, flag, true);
	Field& f = g_fields[sd->status.char_id];
	f = Field{};
	f.inst = inst;
	f.m = m;
	f.aid = sd->status.account_id;
	g_maps.insert(m);
	for (int32 i = 0; i < SLOTS; ++i) {
		f.s[i].cfg = read_cfg(sd, i);
		if (!check(sd, i, f.s[i].cfg).empty())
			f.s[i].cfg = Cfg{};  // monstro que deixou de valer não nasce
		build(f, i);
	}
	return &f;
}

void step(Field& f, t_tick now) {
	if (Unit& u = f.trial.u; u.mob != 0 && !alive(u.gid)) {
		if (!f.trial.again) {
			remove_unit(u);
			f.trial = Trial{};
		} else if (u.dead == 0)
			u.dead = now;
		else if (DIFF_TICK(now, u.dead) >= RESPAWN)
			spawn_trial(f);
	}
	for (int32 i = 0; i < SLOTS; ++i) {
		Slot& s = f.s[i];
		const Cfg& c = s.cfg;
		if (c[MOB] == 0 || !c[ON])
			continue;
		if (!alive(s.main.gid)) {
			if (s.main.dead == 0)
				s.main.dead = now;
			else if (DIFF_TICK(now, s.main.dead) >= RESPAWN)
				spawn_main(f, i);
		}
		const bool main_up = alive(s.main.gid);
		const int32 n = static_cast<int32>(s.grp.size());
		if (c[RESP] == 1) {  // em onda: o grupo volta junto quando o último morre
			const bool any = std::any_of(s.grp.begin(), s.grp.end(), [](const Unit& u) { return alive(u.gid); });
			if (any || n == 0)
				s.wave = 0;
			else if (s.wave == 0)
				s.wave = now;
			else if (DIFF_TICK(now, s.wave) >= RESPAWN && (!c[FOLLOW] || main_up)) {
				for (int32 k = 0; k < n; ++k)
					spawn_unit(f, i, k, n);
				s.wave = 0;
			}
			continue;
		}
		for (int32 k = 0; k < n; ++k) {
			Unit& u = s.grp[k];
			if (alive(u.gid))
				continue;
			if (u.dead == 0)
				u.dead = now;
			else if (DIFF_TICK(now, u.dead) >= RESPAWN && (!c[FOLLOW] || main_up))
				spawn_unit(f, i, k, n);
		}
	}
}

std::string state(map_session_data* sd) {
	const Field* f = field_of(sd);
	std::ostringstream out;
	out << "ok|{\"in\":" << (f != nullptr && sd->m == f->m ? 1 : 0) << ",\"best\":" << (bestiary_on() ? 1 : 0)
		<< ",\"buffer\":" << (npcedit_acha(NPC_BUFFER) != nullptr ? 1 : 0) << ",\"max\":[" << GROUP_MAX << ',' << FIELD_MAX << "],\"slots\":[";
	for (int32 i = 0; i < SLOTS; ++i) {
		const Cfg c = read_cfg(sd, i);
		out << (i ? "," : "") << '[';
		if (c[MOB])
			for (int32 k = 0; k < FIELDS; ++k)
				out << (k ? "," : "") << c[k];
		out << ']';
	}
	out << "],\"mobs\":[";
	std::vector<s_bestiary_owned> near;
	bool first = true;
	for (const s_bestiary_owned& o : bestiary_owned(conta_de(*sd))) {
		if (o.rank < MIN_RANK) {
			if (o.rank == MIN_RANK - 1)
				near.push_back(o);
			continue;
		}
		const std::shared_ptr<s_mob_db> db = mob_db.find(o.mob_id);
		const int32 type = db->get_bosstype() == BOSSTYPE_MVP ? 2 : is_chefe(*db) ? 1 : 0;
		out << (first ? "" : ",") << '[' << o.mob_id << ',' << type << ',' << db->lv << ',' << db->status.max_hp << ',' << db->status.def << ','
			<< db->status.mdef << ',' << static_cast<int32>(db->status.def_ele) << ',' << static_cast<int32>(db->status.ele_lv) << ','
			<< static_cast<int32>(db->status.race) << ',' << static_cast<int32>(db->status.size) << ',' << o.rank << ',' << db->damagetaken << ',' << o.kills << ']';
		first = false;
	}
	std::sort(near.begin(), near.end(), [](const s_bestiary_owned& a, const s_bestiary_owned& b) { return a.next - a.kills < b.next - b.kills; });
	if (near.size() > NEAR_MAX)
		near.resize(NEAR_MAX);
	out << "],\"near\":[";
	for (size_t i = 0; i < near.size(); ++i)
		out << (i ? "," : "") << '[' << near[i].mob_id << ',' << near[i].kills << ',' << near[i].next << ']';
	out << "]}";
	return out.str();
}
std::string live(map_session_data* sd) {
	const Field* f = field_of(sd);
	if (f == nullptr)
		return "ok|[]";
	std::ostringstream out;
	out << "ok|[";
	for (int32 i = 0; i < SLOTS; ++i) {
		const Slot& s = f->s[i];
		const mob_data* md = alive(s.main.gid) ? map_id2md(s.main.gid) : nullptr;
		int32 pct = md && md->status.max_hp ? static_cast<int32>(static_cast<uint64>(md->status.hp) * 100 / md->status.max_hp) : 0;
		if (const auto p = md ? g_pool.find(md->id) : g_pool.end(); p != g_pool.end() && p->second.total > 0)
			pct = static_cast<int32>((static_cast<int64>(md->status.hp) + p->second.left) * 100 / p->second.total);
		const int32 up = static_cast<int32>(std::count_if(s.grp.begin(), s.grp.end(), [](const Unit& u) { return alive(u.gid); }));
		out << (i ? "," : "") << '[' << (md ? 1 : 0) << ',' << pct << ',' << up << ',' << s.grp.size() << ']';
	}
	return out.str() + "]";
}
constexpr t_tick ROT_FIRST_HIT = 15000, ROT_GAP = 1500;
void rot_stop(map_session_data* sd, Field& f, const char* err) {
	autocaca_test_end(sd);
	f.rot.on = false;
	if (err != nullptr)
		f.rot.err = err;
}
/// Uma volta do timer: prepara a etapa (cura, zera recargas, renasce o dummy, liga o bot), espera o 1º golpe e conta o tempo.
void rot_step(map_session_data* sd, Field& f, t_tick now) {
	Rot& r = f.rot;
	if (!r.on)
		return;
	if (pc_isdead(sd)) {
		rot_stop(sd, f, "Você caiu no meio do teste.");
		return;
	}
	RotStep& st = r.steps[r.i];
	switch (r.phase) {
		case 0: {
			status_percent_heal(sd, 100, 100, 100);
			skill_blockpc_clear(*sd);
			build(f, r.slot);
			const Slot& s = f.s[r.slot];
			std::vector<uint16> one;
			if (!st.full && st.skill)
				one.push_back(st.skill);
			if (s.cfg[MOB] == 0 || !autocaca_test_begin(sd, s.cfg[MOB], one, st.full)) {
				rot_stop(sd, f, "O Auto Caça não conseguiu começar aqui.");
				return;
			}
			r.phase = 1;
			r.at = now;
			break;
		}
		case 1:
			if (DIFF_TICK(now, r.at) > ROT_FIRST_HIT)
				rot_stop(sd, f, "O Auto Caça não chegou a bater no dummy (15 s). Confira o alcance e o rodízio na aba Ataque.");
			break;
		case 2:
			if (DIFF_TICK(now, r.at) >= static_cast<t_tick>(r.secs) * 1000) {
				st.secs = r.secs;
				autocaca_test_end(sd);
				r.phase = 3;
				r.at = now;
			}
			break;
		case 3:
			if (DIFF_TICK(now, r.at) >= ROT_GAP) {
				if (++r.i >= r.steps.size()) {
					r.on = false;
					status_percent_heal(sd, 100, 100, 100);
					skill_blockpc_clear(*sd);
					build(f, r.slot);
				} else
					r.phase = 0;
			}
			break;
	}
}
std::string rot_json(const Field& f) {
	const Rot& r = f.rot;
	std::ostringstream o;
	const t_tick now = gettick();
	const int32 left = r.on && r.phase == 2 ? std::max<int32>(0, r.secs - static_cast<int32>(DIFF_TICK(now, r.at) / 1000)) : r.secs;
	o << "{\"on\":" << (r.on ? 1 : 0) << ",\"i\":" << r.i << ",\"n\":" << r.steps.size() << ",\"phase\":" << r.phase << ",\"left\":" << left
	  << ",\"secs\":" << r.secs << ",\"slot\":" << r.slot << ",\"err\":\"" << r.err << "\",\"steps\":[";
	for (size_t k = 0; k < r.steps.size(); ++k) {
		const RotStep& s = r.steps[k];
		o << (k ? "," : "") << '[' << s.skill << ',' << (s.full ? 1 : 0) << ',' << s.dmg << ',' << s.uses << ',' << s.cost << ',' << s.hits << ',' << s.secs << ']';
	}
	return o.str() + "]}";
}
std::string busy(map_session_data* sd) {
	if (pc_isdead(sd))
		return "Reviva antes.";
	if (sd->state.trading || sd->state.vending || sd->state.buyingstore)
		return "Feche a loja ou a troca antes.";
	return "";
}
}  // namespace

TIMER_FUNC(treino_timer) {
	std::vector<uint32> gone;
	for (auto& [cid, f] : g_fields) {
		if (instances.find(f.inst) == instances.end()) {
			gone.push_back(cid);
			continue;
		}
		map_session_data* sd = map_charid2sd(cid);
		if (f.rot.on && (sd == nullptr || sd->m != f.m)) {  // saiu do campo no meio do teste
			if (sd != nullptr)
				autocaca_test_end(sd);
			f.rot.on = false;
			f.rot.err = "Você saiu do campo no meio do teste.";
		}
		if (sd == nullptr || sd->m != f.m) {  // sem ninguém: nada renasce e, passado um tempo, o campo fecha
			if (f.empty == 0)
				f.empty = tick;
			else if (DIFF_TICK(tick, f.empty) >= EMPTY_CLOSE)
				gone.push_back(cid);
			continue;
		}
		f.empty = 0;
		step(f, tick);
		rot_step(sd, f, tick);
	}
	for (uint32 cid : gone)
		destroy(cid);
	return 0;
}

void treino_init() {
	auto db = std::make_shared<s_instance_db>();
	db->id = INSTANCE_DB_ID;
	db->name = INSTANCE;
	db->limit = 86400;
	db->timeout = 300;
	db->nonpc = true;
	db->nomapflag = true;  // sem as regras de GvG do guild_vs2 (gvg reduz o dano); as do campo entram no ensure()
	db->destroyable = false;
	db->infinite_limit = true;
	db->infinite_timeout = false;
	db->enter.map = map_mapname2mapid(BASE_MAP);
	db->enter.x = ENTER_X;
	db->enter.y = ENTER_Y;
	if (db->enter.map >= 0)
		instance_db.put(INSTANCE_DB_ID, db);
	if (!g_timer) {
		add_timer_func_list(treino_timer, "treino_timer");
		add_timer_interval(gettick() + 1000, treino_timer, 0, 0, 500);
		g_timer = true;
	}
}
void treino_final() {
	g_fields.clear();
	g_maps.clear();
	g_immortal.clear();
	g_nosummon.clear();
	g_noskill.clear();
	g_pool.clear();
}
bool treino_spawn(const mob_data& md) { return md.m >= 0 && g_maps.count(md.m) > 0; }
void treino_on_spawn(mob_data& md) {
	if (treino_spawn(md) && md.npc_event[0] == '\0')
		safestrncpy(md.npc_event, EVENT, sizeof(md.npc_event));
}
void treino_reserve(mob_data& md, int64 hit) {
	const auto it = g_pool.find(md.id);
	if (it == g_pool.end() || !treino_spawn(md))
		return;
	while (it->second.left > 0 && hit >= md.status.hp && md.status.hp < md.status.max_hp) {
		const int64 take = std::min<int64>(it->second.left, md.status.max_hp - md.status.hp);
		md.status.hp += static_cast<uint32>(take);
		it->second.left -= take;
	}
}
bool treino_waves(const mob_data& md, int32& done, int32& total) {
	const auto it = g_pool.find(md.id);
	if (it == g_pool.end() || !treino_spawn(md) || md.status.max_hp == 0 || it->second.total <= 0)
		return false;
	const int64 mx = md.status.max_hp;
	total = static_cast<int32>((it->second.total + mx - 1) / mx);
	done = std::max<int32>(0, total - static_cast<int32>((it->second.left + md.status.hp + mx - 1) / mx));
	return true;
}
void treino_dps_hit(map_session_data& sd, const mob_data& md, uint16 skill_id, int64 dmg) {
	const auto it = g_fields.find(sd.status.char_id);
	if (it == g_fields.end() || !it->second.rot.on || md.m != it->second.m)
		return;
	Rot& r = it->second.rot;
	if (r.phase == 1) {   // 1º golpe: a etapa começa a contar
		r.phase = 2;
		r.at = gettick();
	}
	if (r.phase != 2 || dmg <= 0)
		return;
	RotStep& s = r.steps[r.i];
	s.dmg += dmg;
	++s.hits;
	(void)skill_id;
}
void treino_dps_cast(map_session_data& sd, uint16 skill_id, int32 cost) {
	const auto it = g_fields.find(sd.status.char_id);
	if (it == g_fields.end() || !it->second.rot.on || it->second.rot.phase != 2)
		return;
	RotStep& s = it->second.rot.steps[it->second.rot.i];
	++s.uses;
	s.cost += std::max(0, cost);
	(void)skill_id;
}
bool treino_immortal(const mob_data& md) { return g_immortal.count(md.id) > 0 && treino_spawn(md); }
bool treino_block_summon(const mob_data& md) { return g_nosummon.count(md.id) > 0 && treino_spawn(md); }
bool treino_no_skill(const mob_data& md) { return g_noskill.count(md.id) > 0 && treino_spawn(md); }

bool treino_here(const map_session_data& sd) { return g_maps.count(sd.m) > 0; }
bool treino_revive(map_session_data& sd) {
	if (!treino_here(sd) || !pc_isdead(&sd) || sd.respawn_tid != INVALID_TIMER || !status_revive(&sd, 100, 100, 100))
		return false;
	clif_skill_nodamage(&sd, sd, ALL_RESURRECTION, 4);
	return true;
}

/// Entra no campo. "" = entrou e já respondeu; senão, a resposta de erro.
static std::string enter_field(int32 fd, map_session_data* sd, const std::string& req) {
	if (std::string why = busy(sd); !why.empty())
		return "err|" + why;
	if (inside(sd))
		return "err|Você já está no Campo de Treino.";
	if (sd->m >= 0 && map[sd->m].instance_id > 0)
		return "err|Saia da instância atual antes.";
	Field* f = ensure(sd);
	if (f == nullptr)
		return "err|Não foi possível abrir o Campo de Treino.";
	pc_setglobalreg_str(sd, add_str("TRN_FM$"), map_getmapdata(sd->m)->name);
	pc_setglobalreg(sd, add_str("TRN_FX"), sd->x);
	pc_setglobalreg(sd, add_str("TRN_FY"), sd->y);
	// Desconectar dentro do campo: o rAthena salvaria a posição "na instância" e, no login, mandaria ao client o
	// nome da cópia (0336#000001), que ele não carrega (mapa preto). nosave com o ponto de origem volta para lá.
	union u_mapflag_args back = {};
	back.nosave.map = sd->mapindex;
	back.nosave.x = sd->x;
	back.nosave.y = sd->y;
	map_setmapflag_sub(f->m, MF_NOSAVE, true, &back);
	ui_reply(fd, req.c_str(), "ok|1");
	if (instance_enter(sd, f->inst, INSTANCE, ENTER_X, ENTER_Y) != IE_OK)
		clif_displaymessage(fd, "Campo de Treino: não foi possível entrar.");
	return "";
}

int32 treino_ui(int32 fd, map_session_data* sd, const char* message) {
	if (sd == nullptr || message == nullptr)
		return -1;
	std::istringstream in(message);
	std::string req, verb, out;
	in >> req >> verb;
	if (req.empty() || req.size() > 15 || req.find_first_not_of("0123456789") != std::string::npos)
		return -1;
	if (!ready() || !sd->vars_ok || population_engine_is_population_pc(sd->id))
		out = "err|Personagem ainda carregando.";
	else if (verb == "state")
		out = state(sd);
	else if (verb == "live")
		out = live(sd);
	else if (verb == "set" || verb == "clear" || verb == "respawn") {
		int32 slot = -1;
		in >> slot;
		Cfg c{};
		if (verb == "set")
			for (int32 k = 0; k < FIELDS; ++k)
				in >> c[k];
		if (in.fail() || slot < 0 || slot >= SLOTS)
			out = "err|Pedido inválido.";
		else if (verb == "respawn") {
			Field* f = field_of(sd);
			if (f == nullptr)
				out = "err|Entre no Campo de Treino antes.";
			else {
				build(*f, slot);
				out = "ok|1";
			}
		} else if (std::string why = check(sd, slot, c); !why.empty())
			out = "err|" + why;
		else {
			if (c[HP] != 1)
				c[MULT] = std::clamp(c[MULT], 2, MULT_MAX);
			save_cfg(sd, slot, c);
			if (Field* f = field_of(sd)) {
				f->s[slot].cfg = c;
				build(*f, slot);
			}
			out = state(sd);
		}
	} else if (verb == "enter") {
		out = enter_field(fd, sd, req);
		if (out.empty())
			return 0;
	} else if (verb == "prova") {
		int32 mob = 0, opts = 1;
		std::string attrs;
		in >> mob;
		if (mob != 0)
			in >> opts;
		const bool bad = in.fail();
		std::string luta;
		in >> attrs >> luta;   // "-" no lugar dos atributos = sem mudança
		if (attrs == "-")
			attrs.clear();
		if (pc_get_group_level(sd) < 99)
			out = "err|Só GM 99 usa o editor de monstros.";
		else if (bad || mob < 0 || opts < 0 || opts > 15)
			out = "err|Pedido inválido.";
		else if (mob == 0) {
			if (Field* f = field_of(sd)) {
				remove_unit(f->trial.u);
				f->trial = Trial{};
			}
			out = "ok|0";
		} else if (std::string why = mobedit_try_check(mob, attrs, luta); !why.empty())
			out = "err|" + why;
		else {
			const bool here = inside(sd);
			if (!here && !(out = enter_field(fd, sd, req)).empty()) {
				ui_reply(fd, req.c_str(), out);
				return 0;
			}
			if (Field* f = field_of(sd)) {
				remove_unit(f->trial.u);
				f->trial = Trial{ Unit{ mob, 0, 0 }, (opts & 1) != 0, (opts & 4) == 0, (opts & 2) != 0, attrs, (opts & 8) != 0, luta };
				spawn_trial(*f);
			}
			if (!here)
				return 0;   // o enter_field já respondeu
			out = "ok|1";
		}
	} else if (verb == "opcoes") {
		int32 opts = 0;
		in >> opts;
		if (pc_get_group_level(sd) < 99)
			out = "err|Só GM 99 usa o editor de monstros.";
		else if (in.fail() || opts < 0 || opts > 15)
			out = "err|Pedido inválido.";
		else {
			if (Field* f = field_of(sd)) {
				Trial& t = f->trial;
				const bool skills = (opts & 1) != 0, fights = (opts & 4) == 0, other = t.skills != skills || t.fights != fights;
				t.skills = skills;
				t.fights = fights;
				t.again = (opts & 2) != 0;
				t.immortal = (opts & 8) != 0;
				if (t.immortal && alive(t.u.gid))   // vale na hora, com a vida que ele tem
					g_immortal.insert(t.u.gid);
				else
					g_immortal.erase(t.u.gid);
				if (other && alive(t.u.gid))
					spawn_trial(*f);
			}
			out = "ok|1";
		}
	} else if (verb == "leave") {
		if (!inside(sd))
			out = "err|Você não está no Campo de Treino.";
		else {
			const char* from = pc_readglobalreg_str(sd, add_str("TRN_FM$"));
			const int16 x = static_cast<int16>(pc_readglobalreg(sd, add_str("TRN_FX")));
			const int16 y = static_cast<int16>(pc_readglobalreg(sd, add_str("TRN_FY")));
			const uint16 index = from && *from ? mapindex_name2id(from) : 0;
			ui_reply(fd, req.c_str(), "ok|1");
			if (index == 0 || pc_setpos(sd, index, x, y, CLR_TELEPORT) != SETPOS_OK)
				pc_setpos(sd, mapindex_name2id("prontera"), 150, 180, CLR_TELEPORT);
			return 0;
		}
	} else if (verb == "rotinfo") {  // #606: habilidades do rodízio salvo do Auto Caça
		std::string ids;
		for (uint16 id : autocaca_rotation(sd))
			ids += (ids.empty() ? "" : ",") + std::to_string(id);
		out = "ok|[" + ids + "]";
	} else if (verb == "rotacao") {  // rotacao <vaga> <segundos> <skills separadas por vírgula ou -> <básico 0/1>
		int32 slot = -1, secs = 15, basic = 1;
		std::string list;
		in >> slot >> secs >> list >> basic;
		Field* f = field_of(sd);
		if (!inside(sd) || f == nullptr)
			out = "err|Entre no Campo de Treino antes.";
		else if (in.fail() || slot < 0 || slot >= SLOTS || f->s[slot].cfg[MOB] == 0 || !f->s[slot].cfg[ON])
			out = "err|Escolha uma vaga ligada, com dummy.";
		else if (f->rot.on)
			out = "err|Já tem um teste rodando.";
		else if (std::string why = busy(sd); !why.empty())
			out = "err|" + why;
		else {
			Rot r;
			r.on = true;
			r.slot = slot;
			r.secs = std::clamp(secs, 10, 120);
			r.steps.push_back(RotStep{ 0, true });
			std::istringstream ls(list == "-" ? "" : list);
			std::string part;
			while (std::getline(ls, part, ',') && r.steps.size() < 12)
				if (const int32 id = std::atoi(part.c_str()); id > 0)
					r.steps.push_back(RotStep{ static_cast<uint16>(id), false });
			if (basic)
				r.steps.push_back(RotStep{ 0, false });
			f->rot = std::move(r);
			out = "ok|" + rot_json(*f);
		}
	} else if (verb == "rotstate") {
		const Field* f = field_of(sd);
		out = f == nullptr ? "ok|{\"on\":0,\"steps\":[]}" : "ok|" + rot_json(*f);
	} else if (verb == "rotstop") {
		if (Field* f = field_of(sd); f != nullptr && f->rot.on)
			rot_stop(sd, *f, "Teste interrompido.");
		out = "ok|1";
	} else if (verb == "dentro") {
		out = treino_here(*sd) ? "ok|1" : "ok|0";
	} else if (verb == "renascer") {   // #1096
		if (!treino_here(*sd))
			out = "err|Só dentro do Campo de Treino.";
		else if (!pc_isdead(sd))
			out = "err|Você não está morto.";
		else
			out = treino_revive(*sd) ? "ok|1" : "err|Não deu para renascer agora. Tente de novo.";
	} else if (verb == "heal") {
		if (!inside(sd))
			out = "err|Só dentro do Campo de Treino.";
		else {
			status_percent_heal(sd, 100, 100, 100);
			skill_blockpc_clear(*sd);
			out = "ok|1";
		}
	} else if (verb == "buff") {
		npc_data* nd = npcedit_acha(NPC_BUFFER);
		if (!inside(sd))
			out = "err|Só dentro do Campo de Treino.";
		else if (nd == nullptr || nd->subtype != NPCTYPE_SCRIPT || nd->u.scr.script == nullptr)
			out = "err|O Master Buffer não está no jogo. Um GM pode trazê-lo de volta no Editor de NPCs.";
		else {
			run_script(nd->u.scr.script, 0, sd->id, nd->id);
			out = "ok|1";
		}
	} else
		out = "err|Pedido desconhecido.";
	ui_reply(fd, req.c_str(), out);
	return 0;
}
#if __has_include("selftest.cpp")
/// Renascer de graça (#1096): só morto e só num mapa do Campo; volta com a vida e o SP cheios.
std::string treino_revive_test(map_session_data& sd) {
	std::string out;
	auto add = [&out](bool ok) { out += ok ? '1' : '0'; };
	const int32 tid = sd.respawn_tid;
	const status_data was = sd.battle_status;
	auto kill = [&sd]() { sd.battle_status.hp = 0; sd.battle_status.sp = 0; pc_setdead(&sd); };
	sd.respawn_tid = INVALID_TIMER;
	sd.battle_status.max_hp = 1000;
	sd.battle_status.max_sp = 100;
	kill();
	add(!treino_here(sd) && !treino_revive(sd) && pc_isdead(&sd));   // fora do Campo: não
	const bool added = g_maps.insert(sd.m).second;
	add(treino_here(sd) && treino_revive(sd) && !pc_isdead(&sd) && sd.battle_status.hp == 1000 && sd.battle_status.sp == 100);
	add(!treino_revive(sd));   // vivo: não
	kill();
	sd.respawn_tid = 1;   // já está voltando ao ponto de retorno: não
	add(!treino_revive(sd) && pc_isdead(&sd));
	sd.respawn_tid = tid;
	if (added)
		g_maps.erase(sd.m);
	pc_setstand(&sd, true);
	pc_delinvincibletimer(&sd);
	sd.battle_status = was;
	return out;
}
/// O alvo do "Testar" sem jogador nem instância: morreu, acabou; com renascer, volta; parado não ataca; tirar não deixa voltar.
std::string treino_trial_test() {
	std::string out;
	auto add = [&out](bool ok) { out += ok ? '1' : '0'; };
	auto md_of = [](const Field& f) { return f.trial.u.gid ? map_id2md(f.trial.u.gid) : nullptr; };
	auto kill = [&md_of](Field& f) { if (mob_data* md = md_of(f)) { md->state.npc_killmonster = 1; status_kill(md); } };
	Field f;
	f.m = map_mapname2mapid("prt_fild08");
	const t_tick t0 = gettick();
	f.trial = Trial{ Unit{ 1002, 0, 0 }, true, true, false, "hp.5000" };
	spawn_trial(f);
	add(alive(f.trial.u.gid) && md_of(f)->status.max_hp == 5000 && !treino_no_skill(*md_of(f)));
	step(f, t0);
	add(alive(f.trial.u.gid));   // vivo: ninguém mexe
	kill(f);
	step(f, t0 + 100);
	step(f, t0 + 60000);
	add(f.trial.u.mob == 0 && f.trial.u.gid == 0);   // morreu, acabou
	f.trial = Trial{ Unit{ 1002, 0, 0 }, true, true, true, "hp.5000" };
	spawn_trial(f);
	const int32 first = f.trial.u.gid;
	kill(f);
	step(f, t0 + 100);
	add(!alive(f.trial.u.gid));
	step(f, t0 + 100 + RESPAWN);
	add(alive(f.trial.u.gid) && f.trial.u.gid != first && md_of(f)->status.max_hp == 5000);
	f.trial.fights = false;   // parado
	spawn_trial(f);
	const int32 mode = md_of(f)->status.mode;
	add((mode & (MD_CANATTACK | MD_CANMOVE | MD_AGGRESSIVE)) == 0 && (mode & MD_NOCAST) != 0 && g_noskill.count(f.trial.u.gid) == 1);
	f.trial.fights = true;
	f.trial.skills = false;   // só golpes
	spawn_trial(f);
	add((md_of(f)->status.mode & MD_CANATTACK) != 0 && (md_of(f)->status.mode & MD_NOCAST) != 0 && g_noskill.count(f.trial.u.gid) == 1);
	const bool added = g_maps.insert(f.m).second;   // imortal só vale em mapa do Campo
	f.trial.skills = f.trial.immortal = true;
	spawn_trial(f);
	const int32 tough = f.trial.u.gid;
	status_fix_damage(nullptr, md_of(f), 1000000, 0, 0);
	add(alive(tough) && treino_immortal(*md_of(f)) && (md_of(f)->status.mode & MD_CANATTACK) != 0 && !treino_no_skill(*md_of(f)));
	md_of(f)->state.npc_killmonster = 1;   // sem evento de abate no teste
	g_immortal.erase(tough);   // desligou: morre como os outros
	status_fix_damage(nullptr, md_of(f), 1000000, 0, 0);
	add(!alive(tough));
	if (added)
		g_maps.erase(f.m);
	remove_unit(f.trial.u);   // tirar
	f.trial = Trial{};
	step(f, t0 + 200000);
	add(f.trial.u.gid == 0);
	return out;
}
#endif
}  // namespace midgard
