// Auto Caca -- bot nativo do servidor (substitui o mod huntcraft).
// Projeto: ro-source/BOT-PROJECT.md. Aplicado por scripts/apply-autocaca.py.
//
// F1 (navegacao): andar para qualquer ponto do mapa por uma rota global (A*) quebrada em
// trechos que o servidor aceita, e explorar o mapa sozinho (areas nao vistas e areas de
// spawn), sem ficar parado.
// Explorar vai primeiro ate os monstros VIVOS que o servidor sabe onde estao (os da lista,
// nunca MVP), o mais perto pelo caminho real; area nao vista/spawn so quando nao ha nenhum. Comandos de teste:
//   @bot ping | ir <x> <y> | explorar | parar | rota | status | mapa
// F2 (cacar): escolhe o alvo (quem te ataca primeiro; depois o da lista com menor caminho
// real; nunca MVP, nunca monstro de outro jogador ou de outro bot, nunca atras da parede)
// e ataca com o ataque basico do servidor. Mexeu no personagem = o bot espera e volta.
//   @bot cacar [id,id...] | semdano on|off
// F4 (ataque): modo basico / habilidades e basico / so habilidades; ate 8 habilidades em
// rodizio (pula a que esta em recarga, sem SP, sem a arma/municao/item ou fora da condicao),
// nivel de uso, condicoes (HP do alvo, inimigos te atacando, so quando o efeito no alvo
// acabou), guardar SP para os buffs, e skill de area nunca e lancada se pegaria monstro
// desmarcado, de outro jogador ou MVP.
// F3 (janela): @botui <id> get|set|on|off|menu -- a BotWindow do cliente (patches/BotWindow.*)
// conversa por aqui (@@reply/@@event, a ponte das janelas nativas). Config por personagem no
// mod store ("autocaca", escopo char): monstros ignorados por mapa, atacar sem dano, rota.
#include "autocaca.hpp"

#include <algorithm>
#include <cstdarg>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <set>
#include <string>
#include <unordered_map>
#include <vector>

#include <common/nullpo.hpp>
#include <common/strlib.hpp>
#include <common/timer.hpp>

#include "../clif.hpp"
#include "../map.hpp"
#include "../mob.hpp"
#include "../mod_store.hpp"
#include "../battle.hpp"
#include "../itemdb.hpp"
#include "../skill.hpp"
#include "../path.hpp"
#include "../pc.hpp"
#include "../status.hpp"
#include "../unit.hpp"
#include "autocaca_nav.hpp"

namespace autocaca {
namespace {

constexpr int32 TICK_MS = 200;
constexpr t_tick STUCK_MS = 2500;      // sem mudar de celula com rota ativa = travado
constexpr int32 MAX_STUCK_PER_GOAL = 3; // depois disso o destino e abandonado
constexpr int32 BUCKET = 16;            // explorar: o mapa em quadrados de 16x16
constexpr int32 SEEN_RADIUS = 12;       // o que conta como "visto" em volta do personagem
constexpr t_tick BAD_BUCKET_MS = 120000;
constexpr uint32 MARK_NPC_ID = 0x0AC0CA;
constexpr int32 MAX_MARKS = 30;
// O minimapa desenha a marca como uma cruz de 8 px que pisca: verde some no campo.
constexpr uint32 MARK_WAYPOINT = 0xFFFF00;  // amarelo
constexpr uint32 MARK_GOAL = 0xFF00FF;      // magenta
constexpr t_tick MARK_REFRESH_MS = 3000;    // reenvia (o minimapa limpa as marcas ao recarregar)
constexpr int32 MOB_CANDIDATES = 6;       // quantos monstros mais perto (linha reta) ganham um A*
constexpr int32 MOB_REACHED = 3;          // chegou: a esta distancia do monstro
constexpr int32 MOB_WARP_GAP = 6;         // monstro colado em warp e ignorado
constexpr t_tick MOB_RECHECK_MS = 1000;   // o monstro anda: confere a posicao dele
constexpr t_tick MOB_VISITED_MS = 30000;  // F1: depois de chegar, vai para outro (a F2 vai atacar)
constexpr t_tick MOB_BAD_MS = 60000;      // sem caminho/travou: esquece esse monstro por 1 min
constexpr int32 ENGAGE_RADIUS = 14;        // cacar: monstros a esta distancia viram candidatos (a tela)
constexpr int32 DEFEND_RADIUS = 20;        // quem esta te atacando conta ate aqui
constexpr int32 HUNT_CANDIDATES = 8;       // quantos candidatos ganham um A*
constexpr t_tick TARGET_STUCK_MS = 6000;   // sem acertar e sem andar: desiste do alvo
constexpr t_tick TARGET_SKIP_MS = 20000;
constexpr t_tick RETARGET_MS = 1000;       // reavalia (alguem comecou a te bater?)
constexpr t_tick MANUAL_PAUSE_MS = 3000;   // voce mexeu: o bot espera isso depois do ultimo comando seu

enum class Mode { None, Goto, Explore, Hunt };

/// Uma habilidade do rodizio de ataque (config da aba Ataque).
struct SkillSlot {
	uint16 id = 0;
	uint16 lv = 0;            // 0 = o nivel aprendido
	bool on = true;
	int16 hpmin = -1, hpmax = -1;  // % de HP do alvo (-1 = sem limite)
	int16 emin = -1, emax = -1;    // monstros te atacando (-1 = sem limite)
	bool efx = false;              // so quando o efeito (status) da skill no alvo acabou
};
constexpr size_t MAX_ATK_SKILLS = 8;
constexpr t_tick SKILL_RETRY_MS = 3000;  // o servidor recusou: tenta essa de novo depois disso

/// Por que nenhuma habilidade saiu agora (o mais util para mostrar).
enum class SkillWhy { None, Casting, Cooldown, NoSp, GuardSp, Range, Cond, Gear, Item, Area, Empty };

struct Bot {
	Mode mode = Mode::None;
	int16 m = -1;
	Cell goal{ 0, 0 };
	std::vector<Cell> wps;     // fins de trecho (so para o minimapa e o status)
	std::vector<int32> wpi;    // indice de cada um em `route`
	size_t wi = 0;
	std::vector<Cell> route;   // a rota inteira, celula por celula
	size_t ri = 0;             // ate onde o personagem ja chegou na rota
	int32 route_cells = 0;
	Cell issued{ -1, -1 };
	Cell last_pos{ -1, -1 };
	t_tick last_move = 0;
	int32 walk_fail = 0;
	int32 stuck_goal = 0;
	// estatisticas
	int32 replans = 0, stucks = 0, goals_done = 0, goals_dropped = 0, steps = 0;
	int64 plan_us_last = 0, plan_us_total = 0;
	int32 plans = 0;
	// explorar
	int32 nbx = 0, nby = 0;
	std::vector<t_tick> seen, bad_until;
	std::vector<uint8_t> spawn_bucket;
	int32 cur_bucket = -1;
	// monstros
	std::vector<int32> want;                     // mob_id da lista; vazia = todos (menos MVP)
	std::vector<int32> ignore;                   // mob_id que voce desmarcou neste mapa (janela)
	t_tick started = 0;
	int32 goal_mob = 0;                          // GID do monstro que e o destino (0 = lugar)
	t_tick mob_check = 0;
	std::unordered_map<int32, t_tick> skip_mob;  // GID -> ignorar ate
	int32 alive = 0;                             // monstros validos no mapa na ultima busca
	int32 mobs_reached = 0;
	// cacar
	int32 target = 0;                 // GID do alvo atual
	bool target_aggro = false;        // o alvo esta te atacando
	t_tick target_since = 0, target_progress = 0, retarget_at = 0;
	uint32 target_hp = 0;
	bool target_hit = false;          // ja tirou HP dele (para contar o abate)
	bool sem_dano = false;            // atacar mesmo sem causar dano (elemento imune)
	int32 kills = 0, targets_dropped = 0, manual_pauses = 0;
	// ataque (F4)
	int32 atk_mode = 0;                          // 0 basico, 1 habilidades e basico, 2 so habilidades
	int32 guard_sp = 0;                          // % de SP guardado para os buffs (0 = desligado)
	std::vector<SkillSlot> skills;
	size_t rot = 0;
	std::unordered_map<uint16, t_tick> skill_retry;
	int32 casts = 0;
	uint16 last_skill = 0;
	SkillWhy skill_why = SkillWhy::None;
	t_tick manual_until = 0;
	const char* state = "procurando alvo";
	// minimapa
	bool show = false;
	int32 marks = 0;
	t_tick marks_at = 0;
};

std::unordered_map<int32, Bot> g_bots;  // char_id -> estado
std::unordered_map<int32, bool> g_show; // char_id -> rota no minimapa (@bot rota)
int32 g_timer = INVALID_TIMER;
std::unordered_map<int32, t_tick> g_menu;  // char_id -> ultimo status enviado (janela aberta)

void push_status(map_session_data* sd);
void load_cfg(map_session_data* sd, Bot& b);

void say(map_session_data* sd, const char* fmt, ...) {
	char out[CHAT_SIZE_MAX];
	va_list ap;
	va_start(ap, fmt);
	vsnprintf(out, sizeof(out), fmt, ap);
	va_end(ap);
	clif_displaymessage(sd->fd, out);
}

int32 cheb(int32 ax, int32 ay, int32 bx, int32 by) {
	return std::max(std::abs(ax - bx), std::abs(ay - by));
}

const char* mode_name(Mode m) {
	return m == Mode::Goto ? "indo" : m == Mode::Explore ? "explorando" : m == Mode::Hunt ? "cacando" : "parado";
}

void clear_marks(map_session_data* sd, Bot& b) {
	for (int32 i = 1; i <= b.marks; ++i)
		clif_viewpoint(*sd, MARK_NPC_ID, 2, 0, 0, i, 0);
	b.marks = 0;
}

void show_marks(map_session_data* sd, Bot& b) {
	clear_marks(sd, b);
	if (!b.show || b.wps.empty())
		return;
	const size_t n = b.wps.size();
	// No maximo MAX_MARKS pontos, espalhados pela rota; o ultimo (destino) em vermelho.
	const size_t step = std::max<size_t>(1, (n + MAX_MARKS - 1) / MAX_MARKS);
	int32 id = 0;
	for (size_t i = b.wi; i < n; i += step) {
		const bool last = (i + step >= n);
		const Cell c = last ? b.wps[n - 1] : b.wps[i];
		clif_viewpoint(*sd, MARK_NPC_ID, 1, c.x, c.y, ++id, last ? MARK_GOAL : MARK_WAYPOINT);
		if (last)
			break;
	}
	b.marks = id;
	b.marks_at = gettick();
}

void reset_route(Bot& b) {
	b.wps.clear();
	b.wpi.clear();
	b.route.clear();
	b.ri = 0;
	b.wi = 0;
	b.route_cells = 0;
	b.issued = { -1, -1 };
	b.walk_fail = 0;
}

/// Guarda a rota (celula por celula) e os fins de trecho que o servidor aceita (minimapa).
void set_route(map_session_data* sd, Bot& b, const NavGrid& g, std::vector<Cell> cells) {
	b.route_cells = static_cast<int32>(cells.size()) - 1;
	b.wpi = nav_legs(g, cells);
	b.wps.clear();
	for (int32 k : b.wpi)
		b.wps.push_back(cells[k]);
	b.route = std::move(cells);
	b.ri = 0;
	b.wi = 0;
	b.last_move = gettick();
	show_marks(sd, b);
}

/// Rota da posicao atual ate b.goal. Falso se nao ha caminho.
bool plan(map_session_data* sd, Bot& b, const NavGrid& g) {
	reset_route(b);
	PathResult r = nav_find_path(g, { sd->x, sd->y }, b.goal);
	b.plan_us_last = r.micros;
	b.plan_us_total += r.micros;
	++b.plans;
	if (!r.ok)
		return false;
	set_route(sd, b, g, std::move(r.cells));
	return !b.wps.empty();
}

// ---------------------------------------------------------------- explorar

void explore_init(Bot& b, const NavGrid& g) {
	b.nbx = (g.xs + BUCKET - 1) / BUCKET;
	b.nby = (g.ys + BUCKET - 1) / BUCKET;
	const size_t n = static_cast<size_t>(b.nbx) * b.nby;
	b.seen.assign(n, 0);
	b.bad_until.assign(n, 0);
	b.spawn_bucket.assign(n, 0);
	b.cur_bucket = -1;
	// Areas de spawn do mapa: onde os monstros aparecem vale mais a pena passar.
	struct map_data* md = map_getmapdata(g.m);
	if (md == nullptr)
		return;
	for (int32 i = 0; i < MAX_MOB_LIST_PER_MAP; ++i) {
		const spawn_data* s = md->moblist[i];
		if (s == nullptr || (s->x == 0 && s->y == 0))
			continue;  // spawn no mapa inteiro: nao marca um lugar
		const int32 x0 = std::max(0, s->x - s->xs), x1 = std::min(g.xs - 1, s->x + s->xs);
		const int32 y0 = std::max(0, s->y - s->ys), y1 = std::min(g.ys - 1, s->y + s->ys);
		for (int32 by = y0 / BUCKET; by <= y1 / BUCKET; ++by)
			for (int32 bx = x0 / BUCKET; bx <= x1 / BUCKET; ++bx)
				b.spawn_bucket[bx + by * b.nbx] = 1;
	}
}

void mark_seen(Bot& b, int32 x, int32 y, t_tick now) {
	if (b.nbx == 0)
		return;
	const int32 bx0 = std::max(0, (x - SEEN_RADIUS) / BUCKET), bx1 = std::min(b.nbx - 1, (x + SEEN_RADIUS) / BUCKET);
	const int32 by0 = std::max(0, (y - SEEN_RADIUS) / BUCKET), by1 = std::min(b.nby - 1, (y + SEEN_RADIUS) / BUCKET);
	for (int32 by = by0; by <= by1; ++by)
		for (int32 bx = bx0; bx <= bx1; ++bx)
			b.seen[bx + by * b.nbx] = now;
}

bool near_warp(const NavGrid& g, int32 x, int32 y, int32 r) {
	for (int32 yy = std::max(0, y - r); yy <= std::min(g.ys - 1, y + r); ++yy)
		for (int32 xx = std::max(0, x - r); xx <= std::min(g.xs - 1, x + r); ++xx)
			if (g.npc[g.idx(xx, yy)])
				return true;
	return false;
}

bool mob_valid(const mob_data* md, int16 m) {
	return md != nullptr && md->m == m && md->status.hp > 0 && md->spawn_timer == INVALID_TIMER
		&& md->master_id == 0 && !md->special_state.ai && md->get_bosstype() != BOSSTYPE_MVP;
}

bool wanted(const Bot& b, int32 mob_id) {
	if (!b.want.empty())
		return std::find(b.want.begin(), b.want.end(), mob_id) != b.want.end();
	return std::find(b.ignore.begin(), b.ignore.end(), mob_id) == b.ignore.end();
}

/// Monstro vivo da lista mais perto pelo caminho real. Falso se nao ha nenhum alcancavel.
bool mob_goal(map_session_data* sd, Bot& b, const NavGrid& g, int32 region, t_tick now) {
	struct Cand { int32 d; int32 gid; Cell c; };
	std::vector<Cand> cands;
	b.alive = 0;
	s_mapiterator* it = mapit_geteachmob();
	for (block_list* bl = mapit_first(it); mapit_exists(it); bl = mapit_next(it)) {
		mob_data* md = reinterpret_cast<mob_data*>(bl);
		if (!mob_valid(md, sd->m) || !wanted(b, md->mob_id))
			continue;
		++b.alive;
		auto sk = b.skip_mob.find(md->id);
		if (sk != b.skip_mob.end() && sk->second > now)
			continue;
		Cell c;
		if (!nav_nearest_walkable(g, md->x, md->y, region, 2, c))
			continue;  // em outra parte do mapa, sem caminho a pe
		if (near_warp(g, md->x, md->y, MOB_WARP_GAP))
			continue;
		cands.push_back({ cheb(sd->x, sd->y, c.x, c.y), md->id, c });
	}
	mapit_free(it);
	if (cands.empty())
		return false;
	std::sort(cands.begin(), cands.end(), [](const Cand& a, const Cand& c) { return a.d < c.d; });
	if (cands.size() > static_cast<size_t>(MOB_CANDIDATES))
		cands.resize(MOB_CANDIDATES);

	int32 best = -1, best_cost = 0;
	std::vector<Cell> best_cells;
	for (size_t i = 0; i < cands.size(); ++i) {
		PathResult r = nav_find_path(g, { sd->x, sd->y }, cands[i].c);
		b.plan_us_last = r.micros;
		b.plan_us_total += r.micros;
		++b.plans;
		if (!r.ok) {
			b.skip_mob[cands[i].gid] = now + MOB_BAD_MS;
			continue;
		}
		if (best < 0 || r.cost < best_cost) {
			best = static_cast<int32>(i);
			best_cost = r.cost;
			best_cells = std::move(r.cells);
		}
	}
	if (best < 0)
		return false;
	reset_route(b);
	b.goal = cands[best].c;
	b.goal_mob = cands[best].gid;
	b.mob_check = now;
	b.cur_bucket = -1;
	b.stuck_goal = 0;
	set_route(sd, b, g, std::move(best_cells));
	return !b.wps.empty();
}

/// Escolhe o proximo destino: monstro vivo da lista; senao, o quadrado a visitar.
bool explore_next(map_session_data* sd, Bot& b, const NavGrid& g, t_tick now) {
	const int32 region = g.region_at(sd->x, sd->y);
	Cell here_ok{ sd->x, sd->y };
	int32 reg = region;
	if (reg < 0 && nav_nearest_walkable(g, sd->x, sd->y, -1, 3, here_ok))
		reg = g.region_at(here_ok.x, here_ok.y);
	if (reg < 0)
		return false;

	b.goal_mob = 0;
	if (mob_goal(sd, b, g, reg, now))
		return true;

	for (int32 attempt = 0; attempt < 6; ++attempt) {
		int32 best = -1;
		double best_score = -1e18;
		Cell best_cell{ 0, 0 };
		for (int32 by = 0; by < b.nby; ++by)
			for (int32 bx = 0; bx < b.nbx; ++bx) {
				const int32 bi = bx + by * b.nbx;
				if (b.bad_until[bi] > now || bi == b.cur_bucket)
					continue;
				Cell c;
				if (!nav_nearest_walkable(g, bx * BUCKET + BUCKET / 2, by * BUCKET + BUCKET / 2, reg, BUCKET / 2, c))
					continue;
				const int32 dist = cheb(sd->x, sd->y, c.x, c.y);
				if (dist < 10)
					continue;
				const double age = b.seen[bi] == 0 ? 300.0 : std::min(300.0, DIFF_TICK(now, b.seen[bi]) / 1000.0);
				const double score = age + (b.spawn_bucket[bi] ? 90.0 : 0.0) - dist * 0.6;
				if (score > best_score) {
					best_score = score;
					best = bi;
					best_cell = c;
				}
			}
		if (best < 0)
			return false;
		b.goal = best_cell;
		b.cur_bucket = best;
		b.stuck_goal = 0;
		if (plan(sd, b, g))
			return true;
		b.bad_until[best] = now + BAD_BUCKET_MS;
	}
	return false;
}

// ---------------------------------------------------------------- habilidades (F4)

/// 0 = mira um alvo, 1 = no chao, 2 = em volta de voce (Magnum Break). -1 = nao e de ataque.
int32 skill_kind(uint16 id) {
	std::shared_ptr<s_skill_db> sk = skill_db.find(id);
	if (sk == nullptr || (sk->inf & INF_TRAP_SKILL))
		return -1;
	if (sk->inf & INF_GROUND_SKILL)
		return 1;
	if (sk->inf & INF_ATTACK_SKILL)
		return 0;
	if ((sk->inf & INF_SELF_SKILL) && !skill_get_nk(id, NK_NODAMAGE) && skill_get_splash(id, 1) > 0)
		return 2;
	return -1;
}

bool skill_damages(uint16 id) {
	return !skill_get_nk(id, NK_NODAMAGE);
}

uint16 slot_level(map_session_data* sd, const SkillSlot& s) {
	const uint16 learned = pc_checkskill(sd, s.id);
	if (learned == 0)
		return 0;
	return s.lv == 0 ? learned : std::min<uint16>(s.lv, learned);
}

/// Alcance da skill contra o alvo (no chao/a distancia: alcance da skill; em volta: a area).
int32 slot_reach(map_session_data* sd, uint16 id, uint16 lv) {
	if (skill_kind(id) == 2)
		return std::max(1, skill_get_splash(id, lv));
	return std::max(1, skill_get_range2(sd, id, lv, true));
}

/// A arma e a municao equipadas servem? E o item que a skill gasta esta na mochila?
SkillWhy slot_gear(map_session_data* sd, uint16 id) {
	std::shared_ptr<s_skill_db> sk = skill_db.find(id);
	if (sk == nullptr)
		return SkillWhy::Gear;
	const s_skill_require& rq = sk->require;
	if (rq.weapon != 0 && !pc_check_weapontype(sd, rq.weapon))
		return SkillWhy::Gear;
	if (rq.ammo != 0) {
		const int16 idx = sd->equip_index[EQI_AMMO];
		if (idx < 0 || sd->inventory_data[idx] == nullptr || !(rq.ammo & (1 << sd->inventory_data[idx]->subtype)))
			return SkillWhy::Gear;
	}
	for (int32 k = 0; k < MAX_SKILL_ITEM_REQUIRE; ++k)
		if (rq.itemid[k] != 0 && pc_search_inventory(sd, rq.itemid[k]) < 0)
			return SkillWhy::Item;
	return SkillWhy::None;
}

int32 enemies_on(map_session_data* sd) {
	int32 n = 0;
	s_mapiterator* it = mapit_geteachmob();
	for (block_list* bl = mapit_first(it); mapit_exists(it); bl = mapit_next(it)) {
		mob_data* md = reinterpret_cast<mob_data*>(bl);
		if (md->m == sd->m && md->target_id == sd->id && md->status.hp > 0)
			++n;
	}
	mapit_free(it);
	return n;
}

bool taken_by_other(map_session_data* sd, mob_data* md);
bool wanted(const Bot& b, int32 mob_id);

/// Skill de area ali pegaria monstro que nao e para tocar (desmarcado, de outro jogador, MVP)?
bool area_vetoed(map_session_data* sd, const Bot& b, int16 cx, int16 cy, int32 r) {
	bool veto = false;
	s_mapiterator* it = mapit_geteachmob();
	for (block_list* bl = mapit_first(it); mapit_exists(it) && !veto; bl = mapit_next(it)) {
		mob_data* md = reinterpret_cast<mob_data*>(bl);
		if (md->m != sd->m || md->status.hp <= 0 || cheb(md->x, md->y, cx, cy) > r)
			continue;
		if (md->get_bosstype() == BOSSTYPE_MVP || taken_by_other(sd, md))
			veto = true;
		else if (!wanted(b, md->mob_id) && md->target_id != sd->id)
			veto = true;
	}
	mapit_free(it);
	return veto;
}

/// Tenta uma habilidade do rodizio no alvo. 1 = lancou, 2 = ocupado conjurando, 0 = nenhuma serve agora
/// (b.skill_why diz por que).
int32 try_skills(map_session_data* sd, Bot& b, mob_data* md, t_tick now) {
	b.skill_why = SkillWhy::Empty;
	if (b.atk_mode == 0 || b.skills.empty())
		return 0;
	unit_data* ud = unit_bl2ud(sd);
	if (ud != nullptr && (ud->skilltimer != INVALID_TIMER || DIFF_TICK(ud->canact_tick, now) > 0)) {
		b.skill_why = SkillWhy::Casting;
		return 2;
	}
	const status_data* st = status_get_status_data(*sd);
	const int32 sp_pct = st && st->max_sp ? static_cast<int32>(static_cast<int64>(st->sp) * 100 / st->max_sp) : 100;
	const int32 hp_pct = md->status.max_hp ? static_cast<int32>(static_cast<int64>(md->status.hp) * 100 / md->status.max_hp) : 100;
	int32 enemies = -1;  // so conta se alguma condicao pedir
	SkillWhy best = SkillWhy::Empty;
	auto note = [&](SkillWhy w) {
		// O motivo mais util: recarga/SP (vai sair sozinho) > alcance > condicao > equipamento.
		auto rank = [](SkillWhy x) {
			switch (x) {
				case SkillWhy::Cooldown: return 6;
				case SkillWhy::NoSp: return 5;
				case SkillWhy::GuardSp: return 5;
				case SkillWhy::Range: return 4;
				case SkillWhy::Area: return 3;
				case SkillWhy::Cond: return 2;
				case SkillWhy::Item: return 1;
				case SkillWhy::Gear: return 1;
				default: return 0;
			}
		};
		if (rank(w) > rank(best))
			best = w;
	};

	const size_t n = b.skills.size();
	for (size_t k = 0; k < n; ++k) {
		const size_t idx = (b.rot + k) % n;
		const SkillSlot& sl = b.skills[idx];
		if (!sl.on)
			continue;
		const uint16 lv = slot_level(sd, sl);
		const int32 kind = skill_kind(sl.id);
		if (lv == 0 || kind < 0)
			continue;
		auto rt = b.skill_retry.find(sl.id);
		if (rt != b.skill_retry.end() && DIFF_TICK(rt->second, now) > 0) {
			note(SkillWhy::Cooldown);
			continue;
		}
		if (sd->scd.find(sl.id) != sd->scd.end()) {
			note(SkillWhy::Cooldown);
			continue;
		}
		if (st != nullptr && static_cast<uint32>(std::max(0, skill_get_sp(sl.id, lv))) > st->sp) {
			note(SkillWhy::NoSp);
			continue;
		}
		if (b.guard_sp > 0 && sp_pct < b.guard_sp) {
			note(SkillWhy::GuardSp);
			continue;
		}
		const SkillWhy gear = slot_gear(sd, sl.id);
		if (gear != SkillWhy::None) {
			note(gear);
			continue;
		}
		if ((sl.hpmin >= 0 && hp_pct < sl.hpmin) || (sl.hpmax >= 0 && hp_pct > sl.hpmax)) {
			note(SkillWhy::Cond);
			continue;
		}
		if (sl.emin >= 0 || sl.emax >= 0) {
			if (enemies < 0)
				enemies = enemies_on(sd);
			if ((sl.emin >= 0 && enemies < sl.emin) || (sl.emax >= 0 && enemies > sl.emax)) {
				note(SkillWhy::Cond);
				continue;
			}
		}
		if (sl.efx) {
			const sc_type sc = skill_get_sc(sl.id);
			if (sc != SC_NONE && md->sc.getSCE(sc) != nullptr) {
				note(SkillWhy::Cond);
				continue;
			}
		}
		const int32 reach = slot_reach(sd, sl.id, lv);
		if (kind == 2 ? cheb(sd->x, sd->y, md->x, md->y) > reach : !battle_check_range(sd, md, reach)) {
			note(SkillWhy::Range);
			continue;
		}
		if (kind != 0) {
			const int32 area = std::max(skill_get_splash(sl.id, lv), 1);
			const int16 cx = kind == 2 ? sd->x : md->x, cy = kind == 2 ? sd->y : md->y;
			if (area_vetoed(sd, b, cx, cy, area)) {
				note(SkillWhy::Area);
				continue;
			}
		}
		const int32 ok = kind == 1 ? unit_skilluse_pos(sd, md->x, md->y, sl.id, lv)
			: kind == 2 ? unit_skilluse_id(sd, sd->id, sl.id, lv)
			: unit_skilluse_id(sd, md->id, sl.id, lv);
		if (!ok) {
			b.skill_retry[sl.id] = now + SKILL_RETRY_MS;
			note(SkillWhy::Cooldown);
			continue;
		}
		b.rot = idx + 1;
		++b.casts;
		b.last_skill = sl.id;
		b.skill_why = SkillWhy::None;
		return 1;
	}
	b.skill_why = best;
	return 0;
}

/// Maior alcance entre as habilidades ligadas (para "so habilidades" se aproximar). 0 = nenhuma.
int32 skills_reach(map_session_data* sd, const Bot& b) {
	int32 r = 0;
	for (const SkillSlot& sl : b.skills) {
		const uint16 lv = slot_level(sd, sl);
		if (!sl.on || lv == 0 || skill_kind(sl.id) < 0 || !skill_damages(sl.id))
			continue;
		r = std::max(r, slot_reach(sd, sl.id, lv));
	}
	return r;
}

const char* why_state(SkillWhy w) {
	switch (w) {
		case SkillWhy::Cooldown: return "habilidade em recarga";
		case SkillWhy::NoSp: return "sem SP para a habilidade";
		case SkillWhy::GuardSp: return "guardando SP para os buffs";
		case SkillWhy::Cond: return "condicao da habilidade nao vale agora";
		case SkillWhy::Area: return "habilidade vetada na area";
		case SkillWhy::Gear: return "habilidades da lista nao servem nesta arma";
		case SkillWhy::Item: return "habilidades puladas por falta de item";
		case SkillWhy::Range: return "indo ate o alvo";
		default: return "nenhuma habilidade serve";
	}
}

// ---------------------------------------------------------------- cacar

/// O servidor aceita andar daqui ate (x,y) num pedido so? (mesma regra do unit_walktoxy)
bool server_can_walk(map_session_data* sd, int32 x, int32 y) {
	const NavGrid* g = nav_grid(sd->m);
	return g != nullptr && nav_server_leg(*g, { sd->x, sd->y }, { static_cast<int16>(x), static_cast<int16>(y) });
}

/// Elemento do seu ataque basico agora (arma, encantamento, flecha).
int32 attack_element(map_session_data* sd) {
	const status_data* st = status_get_status_data(*sd);
	int32 ele = st ? st->rhw.ele : ELE_NEUTRAL;
	if (sd->state.arrow_atk && sd->bonus.arrow_ele)
		ele = sd->bonus.arrow_ele;
	return ele;
}

/// O seu ataque basico tira HP desse monstro? (Neutro contra Fantasma nao tira.)
bool can_damage(map_session_data* sd, mob_data* md) {
	const status_data* ts = status_get_status_data(*md);
	if (ts == nullptr)
		return true;
	return battle_attr_fix(sd, md, 100, attack_element(sd), ts->def_ele, ts->ele_lv) > 0;
}

bool same_party(map_session_data* a, map_session_data* b) {
	return a->status.party_id != 0 && a->status.party_id == b->status.party_id;
}

/// Outro jogador (fora do seu grupo) ja esta nesse monstro?
bool taken_by_other(map_session_data* sd, mob_data* md) {
	if (md->target_id != 0 && md->target_id != sd->id) {
		map_session_data* o = map_id2sd(md->target_id);
		if (o != nullptr && !same_party(sd, o))
			return true;
	}
	for (const s_dmglog& d : md->dmglog) {
		if (d.id == sd->status.char_id || d.dmg <= 0)
			continue;
		map_session_data* o = map_charid2sd(d.id);
		if (o == nullptr || !same_party(sd, o))
			return true;
	}
	return false;
}

/// Outro personagem com o bot ligado ja escolheu esse monstro?
bool taken_by_bot(map_session_data* sd, int32 gid) {
	for (const auto& kv : g_bots)
		if (kv.first != sd->status.char_id && kv.second.mode == Mode::Hunt && kv.second.target == gid)
			return true;
	return false;
}

/// Melhor alvo por perto: quem te ataca primeiro, depois o de menor caminho real. 0 = nenhum.
int32 hunt_pick(map_session_data* sd, Bot& b, const NavGrid& g, t_tick now, bool* aggro_out) {
	const int32 region = g.region_at(sd->x, sd->y);
	struct Cand { int32 d; int32 gid; Cell c; bool aggro; };
	std::vector<Cand> cands;
	s_mapiterator* it = mapit_geteachmob();
	for (block_list* bl = mapit_first(it); mapit_exists(it); bl = mapit_next(it)) {
		mob_data* md = reinterpret_cast<mob_data*>(bl);
		if (!mob_valid(md, sd->m))
			continue;
		const int32 d = cheb(sd->x, sd->y, md->x, md->y);
		const bool aggro = md->target_id == sd->id;
		if (d > (aggro ? DEFEND_RADIUS : ENGAGE_RADIUS))
			continue;
		if (!aggro && !wanted(b, md->mob_id))
			continue;
		auto sk = b.skip_mob.find(md->id);
		if (sk != b.skip_mob.end() && sk->second > now && !aggro)
			continue;
		if (taken_by_other(sd, md) || taken_by_bot(sd, md->id))
			continue;
		if (!b.sem_dano && b.atk_mode != 2 && !can_damage(sd, md))
			continue;
		if (!aggro && near_warp(g, md->x, md->y, MOB_WARP_GAP))
			continue;
		Cell c;
		if (!nav_nearest_walkable(g, md->x, md->y, region, 1, c))
			continue;  // outra sala / atras da parede sem passagem
		cands.push_back({ d, md->id, c, aggro });
	}
	mapit_free(it);
	if (cands.empty())
		return 0;
	std::sort(cands.begin(), cands.end(), [](const Cand& a, const Cand& c) {
		return a.aggro != c.aggro ? a.aggro : a.d < c.d;
	});
	if (cands.size() > static_cast<size_t>(HUNT_CANDIDATES))
		cands.resize(HUNT_CANDIDATES);
	int32 best = -1, best_score = 0;
	for (size_t i = 0; i < cands.size(); ++i) {
		int32 cost;
		if (cands[i].d <= 1) {
			cost = 0;
		} else {
			PathResult r = nav_find_path(g, { sd->x, sd->y }, cands[i].c);
			b.plan_us_total += r.micros;
			++b.plans;
			if (!r.ok) {
				b.skip_mob[cands[i].gid] = now + MOB_BAD_MS;
				continue;
			}
			cost = r.cost;
		}
		const int32 score = cost - (cands[i].aggro ? 100000 : 0);
		if (best < 0 || score < best_score) {
			best = static_cast<int32>(i);
			best_score = score;
		}
	}
	if (best < 0)
		return 0;
	*aggro_out = cands[best].aggro;
	return cands[best].gid;
}

void drop_target(Bot& b, t_tick now, const char* state) {
	if (b.target != 0)
		b.skip_mob[b.target] = now + TARGET_SKIP_MS;
	++b.targets_dropped;
	b.target = 0;
	b.goal_mob = 0;
	b.state = state;
	reset_route(b);
}

void set_target(Bot& b, mob_data* md, bool aggro, t_tick now) {
	b.target = md->id;
	b.target_aggro = aggro;
	b.target_since = b.target_progress = now;
	b.target_hp = md->status.hp;
	b.target_hit = false;
	b.goal_mob = 0;
	reset_route(b);
}

/// Um tick do modo cacar. Verdadeiro = cuidou do tick (o seguidor de rota nao roda).
bool hunt_step(map_session_data* sd, Bot& b, const NavGrid& g, t_tick now) {
	// Alvo atual ainda vale?
	mob_data* md = b.target ? map_id2md(b.target) : nullptr;
	if (b.target != 0 && !mob_valid(md, sd->m)) {
		if (b.target_hit)
			++b.kills;
		b.target = 0;
		b.goal_mob = 0;
		reset_route(b);
		md = nullptr;
	}
	// Reavalia: sem alvo, ou alguem comecou a te bater e o alvo atual nao e ele.
	if (b.target == 0 || (!b.target_aggro && DIFF_TICK(now, b.retarget_at) >= RETARGET_MS)) {
		b.retarget_at = now;
		bool aggro = false;
		const int32 pick = hunt_pick(sd, b, g, now, &aggro);
		if (pick != 0 && (b.target == 0 || (aggro && pick != b.target))) {
			mob_data* nm = map_id2md(pick);
			if (nm != nullptr) {
				set_target(b, nm, aggro, now);
				md = nm;
			}
		}
	}
	if (md == nullptr) {
		b.state = "procurando alvo";
		return false;  // sem alvo por perto: o explorar leva ate o proximo monstro
	}

	// Progresso: tirou HP ou andou.
	if (md->status.hp < b.target_hp) {
		b.target_hit = true;
		b.target_progress = now;
	}
	b.target_hp = md->status.hp;
	if (DIFF_TICK(b.last_move, b.target_progress) > 0)
		b.target_progress = b.last_move;
	if (DIFF_TICK(now, b.target_progress) > TARGET_STUCK_MS) {
		unit_stop_attack(sd);
		drop_target(b, now, "alvo fora de alcance, procurando outro");
		return true;
	}
	if (!b.sem_dano && b.atk_mode != 2 && !can_damage(sd, md)) {
		unit_stop_attack(sd);
		drop_target(b, now, "alvo imune ao seu ataque");
		return true;
	}

	// Habilidades do rodizio (F4) antes do ataque basico.
	const int32 cast = try_skills(sd, b, md, now);
	if (cast != 0) {
		b.goal_mob = 0;
		reset_route(b);
		b.state = "usando habilidade";
		return true;
	}
	if (b.atk_mode == 2) {
		// So habilidades: nunca o ataque basico. No alcance de alguma, espera ela ficar pronta.
		const int32 reach = skills_reach(sd, b);
		if (reach == 0) {
			b.state = "nenhuma habilidade serve";
			b.target_progress = now;
			return true;
		}
		if (battle_check_range(sd, md, reach) && b.skill_why != SkillWhy::Range) {
			b.goal_mob = 0;
			reset_route(b);
			b.state = why_state(b.skill_why);
			// Recarga e SP passam sozinhos: esperar nao e estar travado.
			if (b.skill_why == SkillWhy::Cooldown || b.skill_why == SkillWhy::NoSp || b.skill_why == SkillWhy::GuardSp)
				b.target_progress = now;
			return true;
		}
	}

	// No alcance pela MESMA regra do servidor: para jogador o alcance e circular
	// (check_distance_client_bl) e exige linha livre (CELL_CHKWALL). Com a regra "quadrada"
	// o bot achava que alcancava na diagonal, o servidor tentava perseguir sozinho, falhava,
	// e o personagem ficava parado com o alvo marcado ate desistir.
	const int32 range = std::max<int32>(1, status_get_range(sd));
	const bool in_range = b.atk_mode != 2 && battle_check_range(sd, md, range);
	unit_data* ud = unit_bl2ud(sd);

	if (in_range) {
		b.goal_mob = 0;
		reset_route(b);
		if (ud != nullptr && ud->target == md->id)
			b.target_hit = true;  // o ataque esta nele: se morrer, o abate e seu
		if (ud != nullptr && (ud->target != md->id || ud->attacktimer == INVALID_TIMER) && ud->walktimer == INVALID_TIMER)
			unit_attack(sd, md->id, 1);
		else if (ud != nullptr && ud->target != md->id)
			unit_attack(sd, md->id, 1);
		b.state = "atacando";
		return true;
	}
	// Fora do alcance: quem aproxima e a nossa rota (o seguidor so pede trechos que o servidor
	// aceita), nao a perseguicao do servidor. Assim que entrar no alcance, ataca.

	// Longe ou atras de obstaculo: rota global ate ele (o seguidor cuida; o alvo e rastreado).
	b.state = "indo ate o alvo";
	if (b.goal_mob != md->id || b.wps.empty()) {
		Cell c;
		if (!nav_nearest_walkable(g, md->x, md->y, g.region_at(sd->x, sd->y), 1, c)) {
			drop_target(b, now, "alvo fora de alcance, procurando outro");
			return true;
		}
		b.goal = c;
		b.goal_mob = md->id;
		if (!plan(sd, b, g)) {
			drop_target(b, now, "alvo fora de alcance, procurando outro");
			return true;
		}
		b.goal_mob = md->id;
	}
	return false;
}

// ---------------------------------------------------------------- seguidor

void stop(map_session_data* sd, Bot& b, const char* why) {
	if (sd != nullptr) {
		clear_marks(sd, b);
		unit_stop_walking(sd, USW_FIXPOS);
		if (why != nullptr)
			say(sd, "[Auto Caca] parado: %s", why);
	}
	b.mode = Mode::None;
	reset_route(b);
	if (sd != nullptr)
		push_status(sd);
}

void drop_goal(map_session_data* sd, Bot& b, const NavGrid& g, t_tick now, const char* why) {
	++b.goals_dropped;
	if (b.mode == Mode::Goto) {
		stop(sd, b, why);
		return;
	}
	if (b.goal_mob != 0)
		b.skip_mob[b.goal_mob] = now + MOB_BAD_MS;
	else if (b.cur_bucket >= 0)
		b.bad_until[b.cur_bucket] = now + BAD_BUCKET_MS;
	b.goal_mob = 0;
	reset_route(b);
	(void)g;
}

void step(map_session_data* sd, Bot& b, t_tick now) {
	if (pc_isdead(sd)) {
		stop(sd, b, "personagem caido");
		return;
	}
	const NavGrid* g = nav_grid(sd->m);
	if (g == nullptr) {
		stop(sd, b, "mapa sem grade");
		return;
	}
	if (sd->m != b.m) {
		// Mudou de mapa (teleporte, asa, warp).
		if (b.mode == Mode::Goto) {
			stop(sd, b, "o mapa mudou");
			return;
		}
		struct map_data* nmd = map_getmapdata(sd->m);
		if (nmd != nullptr && nmd->getMapFlag(MF_TOWN)) {
			stop(sd, b, "cidade nao aceita o bot");
			return;
		}
		b.target = 0;
		b.goal_mob = 0;
		load_cfg(sd, b);
		clear_marks(sd, b);
		b.m = sd->m;
		reset_route(b);
		explore_init(b, *g);
	}

	if (sd->x != b.last_pos.x || sd->y != b.last_pos.y) {
		if (b.last_pos.x >= 0)
			++b.steps;
		b.last_pos = { sd->x, sd->y };
		b.last_move = now;
	}
	if (b.mode == Mode::Explore)
		mark_seen(b, sd->x, sd->y, now);

	// Voce mexeu no personagem: o bot espera e volta sozinho.
	if (DIFF_TICK(b.manual_until, now) > 0) {
		b.state = "suspenso pelo controle manual";
		reset_route(b);
		b.goal_mob = 0;
		return;
	}

	if (pc_issit(sd)) {
		pc_setstand(sd, true);
		clif_standing(*sd);
	}

	if (b.mode == Mode::Hunt && hunt_step(sd, b, *g, now))
		return;

	// Sem rota: planeja (ir) ou escolhe o proximo lugar (explorar).
	if (b.wps.empty()) {
		if (b.mode == Mode::Goto) {
			if (cheb(sd->x, sd->y, b.goal.x, b.goal.y) <= 1) {
				++b.goals_done;
				stop(sd, b, nullptr);
				say(sd, "[Auto Caca] cheguei em (%d,%d). %d passos, %d replanejamentos.", b.goal.x, b.goal.y, b.steps, b.replans);
				return;
			}
			if (!plan(sd, b, *g)) {
				stop(sd, b, "sem caminho ate o destino");
				return;
			}
		} else if (b.mode == Mode::Hunt && b.target != 0) {
			return;  // hunt_step ja planeja a rota do alvo
		} else if (!explore_next(sd, b, *g, now)) {
			if (b.mode == Mode::Hunt) {
				b.state = "sem alvo valido";
				return;  // espera nascer monstro (a F5 pode usar a asa aqui)
			}
			stop(sd, b, "nada mais para explorar a partir daqui");
			return;
		}
	}

	// Destino e um monstro: chegou perto? morreu? andou?
	if ((b.mode == Mode::Explore || b.mode == Mode::Hunt) && b.goal_mob != 0) {
		mob_data* md = map_id2md(b.goal_mob);
		if (!mob_valid(md, sd->m)) {
			b.goal_mob = 0;
			reset_route(b);
			return;  // o proximo tick escolhe outro
		}
		if (b.mode == Mode::Explore && cheb(sd->x, sd->y, md->x, md->y) <= MOB_REACHED) {
			++b.mobs_reached;
			++b.goals_done;
			b.skip_mob[b.goal_mob] = now + MOB_VISITED_MS;  // F1: so chega; a F2 vai atacar aqui
			b.goal_mob = 0;
			unit_stop_walking(sd, USW_FIXPOS);
			reset_route(b);
			return;
		}
		if (DIFF_TICK(now, b.mob_check) >= MOB_RECHECK_MS) {
			b.mob_check = now;
			if (cheb(md->x, md->y, b.goal.x, b.goal.y) > 4) {
				Cell c;
				if (nav_nearest_walkable(*g, md->x, md->y, g->region_at(sd->x, sd->y), 2, c)) {
					const int32 gid = b.goal_mob;
					b.goal = c;
					if (!plan(sd, b, *g)) {
						b.goal_mob = gid;
						drop_goal(sd, b, *g, now, nullptr);
						return;
					}
					b.goal_mob = gid;
				}
			}
		}
	}

	// Ate onde chegou na rota: a celula da rota onde o personagem esta (olhando adiante).
	const size_t last = b.route.size() - 1;
	for (size_t k = b.ri; k <= std::min(last, b.ri + 40); ++k)
		if (b.route[k].x == sd->x && b.route[k].y == sd->y)
			b.ri = k;
	while (b.wi < b.wpi.size() && static_cast<size_t>(b.wpi[b.wi]) <= b.ri)
		++b.wi;
	if (b.ri >= last) {
		// Fim da rota.
		if (b.mode == Mode::Explore) {
			++b.goals_done;
			b.stuck_goal = 0;
		}
		reset_route(b);
		return;
	}
	// Saiu da rota (o servidor desviou, empurrao, perseguicao): refaz a partir de onde esta.
	if (cheb(sd->x, sd->y, b.route[b.ri].x, b.route[b.ri].y) > 6) {
		++b.replans;
		if (!plan(sd, b, *g))
			drop_goal(sd, b, *g, now, "sem caminho ate o destino");
		return;
	}

	// Travado: com rota ativa e sem trocar de celula ha STUCK_MS.
	if (DIFF_TICK(now, b.last_move) > STUCK_MS) {
		++b.stucks;
		if (++b.stuck_goal >= MAX_STUCK_PER_GOAL) {
			drop_goal(sd, b, *g, now, "travado varias vezes no caminho");
			return;
		}
		++b.replans;
		if (!plan(sd, b, *g)) {
			drop_goal(sd, b, *g, now, "sem caminho ate o destino");
			return;
		}
	}

	if (b.show && DIFF_TICK(now, b.marks_at) >= MARK_REFRESH_MS)
		show_marks(sd, b);

	// Ja andando para um ponto da rota ainda longe: deixa andar.
	unit_data* ud = unit_bl2ud(sd);
	const bool walking = ud != nullptr && ud->walktimer != INVALID_TIMER;
	if (walking && b.issued.x >= 0 && cheb(sd->x, sd->y, b.issued.x, b.issued.y) > 3)
		return;

	// Proximo pedido: o ponto mais adiante na rota que o PROPRIO servidor aceita daqui.
	const size_t reach = static_cast<size_t>(battle_config.max_walk_path) + 2;
	const int32 j = nav_best_leg(*g, { sd->x, sd->y }, b.route, b.ri + 1, b.ri + reach);
	if (j < 0) {
		// Nem um passo aceito a partir daqui (celula ocupada, status, mapa mudou): refaz a rota.
		if (++b.walk_fail >= 3) {
			b.walk_fail = 0;
			++b.replans;
			if (!plan(sd, b, *g))
				drop_goal(sd, b, *g, now, "o servidor recusou o caminho");
		}
		return;
	}
	const Cell t = b.route[j];
	if (walking && b.issued.x == t.x && b.issued.y == t.y)
		return;  // ja indo para la
	if (unit_walktoxy(sd, t.x, t.y, 4)) {
		b.issued = t;
		b.walk_fail = 0;
		return;
	}
	if (++b.walk_fail >= 3) {
		b.walk_fail = 0;
		++b.replans;
		if (!plan(sd, b, *g))
			drop_goal(sd, b, *g, now, "o servidor recusou o caminho");
	}
}

TIMER_FUNC(autocaca_timer) {
	for (auto it = g_menu.begin(); it != g_menu.end();) {
		map_session_data* sd = map_charid2sd(it->first);
		if (sd == nullptr) {
			it = g_menu.erase(it);
			continue;
		}
		if (DIFF_TICK(tick, it->second) >= 1000)
			push_status(sd);
		++it;
	}
	for (auto it = g_bots.begin(); it != g_bots.end();) {
		map_session_data* sd = map_charid2sd(it->first);
		if (sd == nullptr || it->second.mode == Mode::None) {
			it = g_bots.erase(it);
			continue;
		}
		step(sd, it->second, tick);
		++it;
	}
	return 0;
}

void ensure_timer() {
	if (g_timer != INVALID_TIMER)
		return;
	add_timer_func_list(autocaca_timer, "autocaca_timer");
	g_timer = add_timer_interval(gettick() + TICK_MS, autocaca_timer, 0, 0, TICK_MS);
}

Bot& start(map_session_data* sd, Mode mode) {
	ensure_timer();
	Bot& b = g_bots[sd->status.char_id];
	clear_marks(sd, b);
	b = Bot{};
	b.show = g_show[sd->status.char_id];
	b.mode = mode;
	b.m = sd->m;
	b.last_pos = { sd->x, sd->y };
	b.last_move = gettick();
	b.started = gettick();
	return b;
}

// ---------------------------------------------------------------- config (mod store)

constexpr int32 MAX_IGNORE = 200;

mod_store::s_target cfg_doc(map_session_data* sd) {
	mod_store::s_target t;
	t.mod = "autocaca";
	t.scope = mod_store::SCOPE_CHAR;
	t.owner = sd->status.char_id;
	return t;
}

int64 cfg_int(map_session_data* sd, const std::string& path, int64 def) {
	mod_store::s_value v;
	bool found = false;
	std::string err;
	if (!mod_store::get(cfg_doc(sd), path, v, found, err) || !found || v.is_string)
		return def;
	return v.number;
}

std::string cfg_str(map_session_data* sd, const std::string& path) {
	mod_store::s_value v;
	bool found = false;
	std::string err;
	if (!mod_store::get(cfg_doc(sd), path, v, found, err) || !found || !v.is_string)
		return "";
	return v.text;
}

bool cfg_put_int(map_session_data* sd, const std::string& path, int64 n) {
	mod_store::s_value v;
	v.number = n;
	std::string err;
	return mod_store::set(cfg_doc(sd), path, v, err);
}

bool cfg_put_str(map_session_data* sd, const std::string& path, const std::string& text) {
	std::string err;
	if (text.empty()) {
		int32 removed = 0;
		return mod_store::remove(cfg_doc(sd), path, removed, err);
	}
	mod_store::s_value v;
	v.is_string = true;
	v.text = text;
	return mod_store::set(cfg_doc(sd), path, v, err);
}

/// Segmento de caminho do mod store para o mapa (so letras, digitos e _).
std::string map_key(int16 m) {
	struct map_data* md = map_getmapdata(m);
	std::string k = "ign.";
	for (const char* c = md ? md->name : "x"; *c; ++c)
		k += (ISALNUM(*c) ? *c : '_');
	return k;
}

std::vector<int32> parse_ids(const std::string& text) {
	std::vector<int32> out;
	size_t i = 0;
	while (i < text.size() && out.size() < static_cast<size_t>(MAX_IGNORE)) {
		size_t j = text.find(',', i);
		if (j == std::string::npos)
			j = text.size();
		const int32 id = atoi(text.substr(i, j - i).c_str());
		if (id > 0 && std::find(out.begin(), out.end(), id) == out.end())
			out.push_back(id);
		i = j + 1;
	}
	return out;
}

std::string join_ids(const std::vector<int32>& ids) {
	std::string out;
	for (int32 id : ids) {
		if (!out.empty())
			out += ',';
		out += std::to_string(id);
	}
	return out;
}

std::vector<SkillSlot> parse_skills(const std::string& text) {
	std::vector<SkillSlot> out;
	size_t i = 0;
	while (i < text.size() && out.size() < MAX_ATK_SKILLS) {
		size_t j = text.find('|', i);
		if (j == std::string::npos)
			j = text.size();
		int32 v[8] = { 0, 0, 1, -1, -1, -1, -1, 0 };
		if (sscanf(text.substr(i, j - i).c_str(), "%d:%d:%d:%d:%d:%d:%d:%d", &v[0], &v[1], &v[2], &v[3], &v[4], &v[5], &v[6], &v[7]) >= 1 && v[0] > 0) {
			SkillSlot sl;
			sl.id = static_cast<uint16>(v[0]);
			sl.lv = static_cast<uint16>(std::max(0, v[1]));
			sl.on = v[2] != 0;
			sl.hpmin = static_cast<int16>(v[3]);
			sl.hpmax = static_cast<int16>(v[4]);
			sl.emin = static_cast<int16>(v[5]);
			sl.emax = static_cast<int16>(v[6]);
			sl.efx = v[7] != 0;
			out.push_back(sl);
		}
		i = j + 1;
	}
	return out;
}

std::string skills_text(const std::vector<SkillSlot>& list, char sep, bool json) {
	std::string out;
	for (const SkillSlot& sl : list) {
		if (!out.empty())
			out += sep;
		char buf[96];
		snprintf(buf, sizeof(buf), json ? "[%d,%d,%d,%d,%d,%d,%d,%d]" : "%d:%d:%d:%d:%d:%d:%d:%d",
			sl.id, sl.lv, sl.on ? 1 : 0, sl.hpmin, sl.hpmax, sl.emin, sl.emax, sl.efx ? 1 : 0);
		out += buf;
	}
	return out;
}

/// Carrega a config do personagem no bot (ao ligar e ao trocar de mapa).
void load_cfg(map_session_data* sd, Bot& b) {
	b.atk_mode = static_cast<int32>(std::clamp<int64>(cfg_int(sd, "atk.modo", 0), 0, 2));
	b.guard_sp = static_cast<int32>(std::clamp<int64>(cfg_int(sd, "atk.gsp", 0), 0, 95));
	b.skills = parse_skills(cfg_str(sd, "atk.sk"));
	if (b.rot >= b.skills.size())
		b.rot = 0;
	b.sem_dano = cfg_int(sd, "cfg.semdano", 0) != 0;
	b.show = cfg_int(sd, "cfg.rota", 0) != 0;
	g_show[sd->status.char_id] = b.show;
	b.ignore = parse_ids(cfg_str(sd, map_key(sd->m)));
}

// ---------------------------------------------------------------- janela (@botui)

/// Codigo do estado para a janela (o texto em portugues fica no cliente).
const char* state_code(const Bot* b) {
	if (b == nullptr || b->mode == Mode::None)
		return "desligado";
	if (b->mode == Mode::Goto)
		return "indo-ponto";
	if (b->mode == Mode::Explore)
		return "explorando";
	const std::string s = b->state;
	if (s == "atacando") return "atacando";
	if (s == "indo ate o alvo") return "indo-ate-alvo";
	if (s == "alvo fora de alcance, procurando outro") return "alvo-inalcancavel";
	if (s == "alvo imune ao seu ataque") return "alvo-imune";
	if (s == "suspenso pelo controle manual") return "suspenso-manual";
	if (s == "sem alvo valido") return "sem-alvo-valido";
	if (s == "usando habilidade") return "usando-habilidade";
	if (s == "habilidade em recarga") return "habilidade-em-recarga";
	if (s == "sem SP para a habilidade") return "sem-sp-para-habilidade";
	if (s == "guardando SP para os buffs") return "guardando-sp";
	if (s == "condicao da habilidade nao vale agora") return "condicao-da-habilidade";
	if (s == "habilidade vetada na area") return "habilidade-vetada-na-area";
	if (s == "habilidades da lista nao servem nesta arma") return "habilidade-sem-arma";
	if (s == "habilidades puladas por falta de item") return "habilidade-sem-item";
	if (s == "nenhuma habilidade serve") return "sem-acao-viavel";
	return b->goal_mob != 0 || !b->wps.empty() ? "patrulhando" : "procurando-alvo";
}

/// Status curto (cabe numa linha de @@event).
std::string status_json(map_session_data* sd) {
	auto it = g_bots.find(sd->status.char_id);
	const Bot* b = (it != g_bots.end() && it->second.mode != Mode::None) ? &it->second : nullptr;
	struct map_data* md = map_getmapdata(sd->m);
	char out[320];
	int32 tclass = 0;
	if (b != nullptr && b->target != 0) {
		mob_data* tm = map_id2md(b->target);
		tclass = tm ? tm->mob_id : 0;
	} else if (b != nullptr && b->goal_mob != 0) {
		mob_data* tm = map_id2md(b->goal_mob);
		tclass = tm ? tm->mob_id : 0;
	}
	snprintf(out, sizeof(out),
		"{\"on\":%d,\"mode\":%d,\"s\":\"%s\",\"t\":%d,\"c\":%d,\"sk\":%d,\"k\":%d,\"d\":%d,\"p\":%d,\"up\":%lld,\"r\":%d,\"st\":%d,\"m\":\"%s\",\"x\":%d,\"y\":%d}",
		b ? 1 : 0, b ? static_cast<int32>(b->mode) : 0, state_code(b), tclass, b ? b->casts : 0, b ? b->last_skill : 0,
		b ? b->kills : 0, b ? b->targets_dropped : 0, b ? b->manual_pauses : 0,
		b ? static_cast<long long>(DIFF_TICK(gettick(), b->started)) : 0LL,
		b ? b->replans : 0, b ? b->stucks : 0, md ? md->name : "", sd->x, sd->y);
	return out;
}

void push_status(map_session_data* sd) {
	if (g_menu.find(sd->status.char_id) == g_menu.end())
		return;
	g_menu[sd->status.char_id] = gettick();
	const std::string line = "@@event botui " + status_json(sd);
	clif_displaymessage(sd->fd, line.c_str());
}

/// Resposta de um pedido da janela, em partes que cabem numa linha.
void ui_reply(map_session_data* sd, const char* req, const std::string& payload) {
	constexpr size_t CHUNK = 180;
	const size_t parts = std::max<size_t>(1, (payload.size() + CHUNK - 1) / CHUNK);
	for (size_t i = 0; i < parts; ++i) {
		const std::string line = std::string("@@reply ") + req + " " + std::to_string(i + 1) + "/" + std::to_string(parts)
			+ " " + payload.substr(i * CHUNK, CHUNK);
		clif_displaymessage(sd->fd, line.c_str());
	}
}

/// Tudo que a janela precisa: config, monstros do mapa, status.
std::string state_json(map_session_data* sd) {
	struct map_data* md = map_getmapdata(sd->m);
	const std::vector<int32> ign = parse_ids(cfg_str(sd, map_key(sd->m)));
	// Monstros do mapa: as linhas de spawn + os vivos agora (um evento pode ter posto mais).
	std::vector<int32> ids;
	std::unordered_map<int32, int32> alive;
	if (md != nullptr)
		for (int32 i = 0; i < MAX_MOB_LIST_PER_MAP; ++i) {
			const spawn_data* sp = md->moblist[i];
			if (sp != nullptr && sp->id > 0 && std::find(ids.begin(), ids.end(), sp->id) == ids.end())
				ids.push_back(sp->id);
		}
	s_mapiterator* it = mapit_geteachmob();
	for (block_list* bl = mapit_first(it); mapit_exists(it); bl = mapit_next(it)) {
		mob_data* mb = reinterpret_cast<mob_data*>(bl);
		if (mb->m != sd->m || mb->status.hp <= 0 || mb->spawn_timer != INVALID_TIMER || mb->master_id != 0 || mb->special_state.ai)
			continue;
		++alive[mb->mob_id];
		if (std::find(ids.begin(), ids.end(), mb->mob_id) == ids.end())
			ids.push_back(mb->mob_id);
	}
	mapit_free(it);

	std::string mobs;
	for (int32 id : ids) {
		std::shared_ptr<s_mob_db> db = mob_db.find(id);
		if (db == nullptr)
			continue;
		if (!mobs.empty())
			mobs += ',';
		mobs += "[" + std::to_string(id) + "," + std::to_string(alive[id]) + "," + std::to_string(db->lv) + ","
			+ (db->get_bosstype() == BOSSTYPE_MVP ? "1" : "0") + "]";
	}
	// Habilidades de ataque que o personagem tem: [id, nivel, tipo, causa dano, alcance, arma ok]
	std::string learn;
	for (int32 i = 0; i < MAX_SKILL; ++i) {
		const uint16 id = sd->status.skill[i].id;
		if (id == 0 || sd->status.skill[i].lv == 0)
			continue;
		const int32 kind = skill_kind(id);
		if (kind < 0)
			continue;
		const uint16 lv = pc_checkskill(sd, id);
		if (lv == 0)
			continue;
		const SkillWhy gear = slot_gear(sd, id);
		if (!learn.empty())
			learn += ',';
		learn += "[" + std::to_string(id) + "," + std::to_string(lv) + "," + std::to_string(kind) + ","
			+ (skill_damages(id) ? "1" : "0") + "," + std::to_string(slot_reach(sd, id, lv)) + ","
			+ (gear == SkillWhy::Gear ? "0" : gear == SkillWhy::Item ? "2" : "1") + "]";
	}
	const bool town = md != nullptr && md->getMapFlag(MF_TOWN);
	return std::string("{\"v\":1,\"rev\":") + std::to_string(cfg_int(sd, "cfg.rev", 0))
		+ ",\"town\":" + (town ? "1" : "0")
		+ ",\"cfg\":{\"semdano\":" + std::to_string(cfg_int(sd, "cfg.semdano", 0))
		+ ",\"rota\":" + std::to_string(cfg_int(sd, "cfg.rota", 0))
		+ ",\"ign\":[" + join_ids(ign) + "]}"
		+ ",\"mobs\":[" + mobs + "]"
		+ ",\"atk\":{\"modo\":" + std::to_string(cfg_int(sd, "atk.modo", 0))
		+ ",\"gsp\":" + std::to_string(cfg_int(sd, "atk.gsp", 0))
		+ ",\"sk\":[" + skills_text(parse_skills(cfg_str(sd, "atk.sk")), ',', true) + "]}"
		+ ",\"learn\":[" + learn + "]"
		+ ",\"st\":" + status_json(sd) + "}";
}

/// Valida tudo antes de gravar qualquer coisa. Formato: semdano=0;rota=1;ign=1002,1063
bool ui_set(map_session_data* sd, const char* body, std::string& problem) {
	int32 semdano = -1, rota = -1, modo = -1, gsp = -1;
	std::string ign, sk;
	bool has_ign = false, has_sk = false;
	std::string text = body ? body : "";
	size_t i = 0;
	while (i < text.size()) {
		size_t j = text.find(';', i);
		if (j == std::string::npos)
			j = text.size();
		const std::string kv = text.substr(i, j - i);
		i = j + 1;
		if (kv.empty())
			continue;
		const size_t eq = kv.find('=');
		if (eq == std::string::npos) {
			problem = "campo sem valor: " + kv;
			return false;
		}
		const std::string k = kv.substr(0, eq), v = kv.substr(eq + 1);
		if (k == "semdano" || k == "rota") {
			if (v != "0" && v != "1") {
				problem = k + " tem que ser 0 ou 1";
				return false;
			}
			(k == "semdano" ? semdano : rota) = v == "1";
		} else if (k == "modo") {
			if (v != "0" && v != "1" && v != "2") {
				problem = "modo de ataque invalido";
				return false;
			}
			modo = atoi(v.c_str());
		} else if (k == "gsp") {
			for (char c : v)
				if (!ISDIGIT(c)) {
					problem = "guardar SP tem que ser um numero";
					return false;
				}
			gsp = atoi(v.c_str());
			if (v.empty() || gsp < 0 || gsp > 95) {
				problem = "guardar SP vai de 0 a 95%";
				return false;
			}
		} else if (k == "sk") {
			has_sk = true;
			for (char c : v)
				if (!ISDIGIT(c) && c != ':' && c != '|' && c != '-') {
					problem = "lista de habilidades invalida";
					return false;
				}
			const std::vector<SkillSlot> list = parse_skills(v);
			if (std::count(v.begin(), v.end(), '|') + (v.empty() ? 0 : 1) > static_cast<int64>(MAX_ATK_SKILLS)) {
				problem = "no maximo " + std::to_string(MAX_ATK_SKILLS) + " habilidades";
				return false;
			}
			for (const SkillSlot& sl : list) {
				if (skill_kind(sl.id) < 0) {
					problem = "habilidade " + std::to_string(sl.id) + " nao e de ataque";
					return false;
				}
				if (pc_checkskill(sd, sl.id) == 0) {
					problem = "voce nao tem a habilidade " + std::to_string(sl.id);
					return false;
				}
				if (sl.lv > skill_get_max(sl.id) || sl.hpmin < -1 || sl.hpmin > 100 || sl.hpmax < -1 || sl.hpmax > 100
					|| sl.emin < -1 || sl.emin > 30 || sl.emax < -1 || sl.emax > 30
					|| (sl.hpmin >= 0 && sl.hpmax >= 0 && sl.hpmin > sl.hpmax)
					|| (sl.emin >= 0 && sl.emax >= 0 && sl.emin > sl.emax)) {
					problem = "condicoes invalidas na habilidade " + std::to_string(sl.id);
					return false;
				}
				for (const SkillSlot& o : list)
					if (&o != &sl && o.id == sl.id) {
						problem = "habilidade repetida na lista";
						return false;
					}
			}
			sk = skills_text(list, '|', false);
		} else if (k == "ign") {
			has_ign = true;
			for (char c : v)
				if (!ISDIGIT(c) && c != ',') {
					problem = "lista de monstros invalida";
					return false;
				}
			const std::vector<int32> ids = parse_ids(v);
			for (int32 id : ids)
				if (mob_db.find(id) == nullptr) {
					problem = "monstro " + std::to_string(id) + " nao existe";
					return false;
				}
			if (ids.size() >= static_cast<size_t>(MAX_IGNORE)) {
				problem = "monstros demais na lista";
				return false;
			}
			ign = join_ids(ids);
		} else {
			problem = "campo desconhecido: " + k;
			return false;
		}
	}
	if (semdano >= 0)
		cfg_put_int(sd, "cfg.semdano", semdano);
	if (rota >= 0)
		cfg_put_int(sd, "cfg.rota", rota);
	if (has_ign)
		cfg_put_str(sd, map_key(sd->m), ign);
	if (modo >= 0)
		cfg_put_int(sd, "atk.modo", modo);
	if (gsp >= 0)
		cfg_put_int(sd, "atk.gsp", gsp);
	if (has_sk)
		cfg_put_str(sd, "atk.sk", sk);
	cfg_put_int(sd, "cfg.rev", cfg_int(sd, "cfg.rev", 0) + 1);
	// O bot ligado passa a usar na hora.
	auto it = g_bots.find(sd->status.char_id);
	if (it != g_bots.end() && it->second.mode != Mode::None)
		load_cfg(sd, it->second);
	else
		g_show[sd->status.char_id] = cfg_int(sd, "cfg.rota", 0) != 0;
	return true;
}

// ---------------------------------------------------------------- comandos

bool refuse_town(map_session_data* sd);

void cmd_ping(map_session_data* sd) {
	const NavGrid* g = nav_grid(sd->m);
	struct map_data* md = map_getmapdata(sd->m);
	say(sd, "[Auto Caca] pong v%s | tick %lld | %s (%d,%d) | mapa %dx%d, %d celulas andaveis, %d regioes",
		AUTOCACA_VERSION, static_cast<long long>(gettick()), md ? md->name : "?", sd->x, sd->y,
		g ? g->xs : 0, g ? g->ys : 0, g ? g->walkable : 0, g ? g->regions : 0);
}

void cmd_mapa(map_session_data* sd) {
	const NavGrid* g = nav_grid(sd->m);
	struct map_data* md = map_getmapdata(sd->m);
	if (g == nullptr || md == nullptr) {
		say(sd, "[Auto Caca] mapa sem grade");
		return;
	}
	int32 npc = 0, spawns = 0;
	for (uint8_t v : g->npc)
		npc += v;
	for (int32 i = 0; i < MAX_MOB_LIST_PER_MAP; ++i)
		if (md->moblist[i] != nullptr)
			++spawns;
	say(sd, "[Auto Caca] %s %dx%d: %d andaveis, %d regioes, %d celulas de warp/toque, %d linhas de spawn. Voce esta na regiao %d.",
		md->name, g->xs, g->ys, g->walkable, g->regions, npc, spawns, g->region_at(sd->x, sd->y));
}

void cmd_ir(map_session_data* sd, int32 x, int32 y) {
	const NavGrid* g = nav_grid(sd->m);
	if (g == nullptr) {
		say(sd, "[Auto Caca] mapa sem grade");
		return;
	}
	if (!g->inside(x, y)) {
		say(sd, "[Auto Caca] (%d,%d) fica fora do mapa (%dx%d)", x, y, g->xs, g->ys);
		return;
	}
	Cell here{ sd->x, sd->y };
	int32 reg = g->region_at(here.x, here.y);
	if (reg < 0 && nav_nearest_walkable(*g, here.x, here.y, -1, 3, here))
		reg = g->region_at(here.x, here.y);
	Cell to;
	if (!nav_nearest_walkable(*g, x, y, reg, 6, to)) {
		if (nav_nearest_walkable(*g, x, y, -1, 6, to))
			say(sd, "[Auto Caca] (%d,%d) fica numa parte do mapa sem caminho a pe daqui (regiao %d, voce esta na %d)",
				x, y, g->region_at(to.x, to.y), reg);
		else
			say(sd, "[Auto Caca] nao ha celula andavel perto de (%d,%d)", x, y);
		return;
	}
	Bot& b = start(sd, Mode::Goto);
	b.goal = to;
	if (!plan(sd, b, *g)) {
		stop(sd, b, "sem caminho ate o destino");
		return;
	}
	say(sd, "[Auto Caca] indo para (%d,%d): rota de %d celulas em %d trechos, calculada em %.1f ms",
		to.x, to.y, b.route_cells, static_cast<int32>(b.wps.size()), b.plan_us_last / 1000.0);
}

void cmd_explorar(map_session_data* sd, const char* list) {
	const NavGrid* g = nav_grid(sd->m);
	if (g == nullptr) {
		say(sd, "[Auto Caca] mapa sem grade");
		return;
	}
	if (refuse_town(sd))
		return;
	Bot& b = start(sd, Mode::Explore);
	explore_init(b, *g);
	if (list != nullptr && *list) {
		char buf[256];
		safestrncpy(buf, list, sizeof(buf));
		for (char* tok = strtok(buf, ", "); tok != nullptr; tok = strtok(nullptr, ", ")) {
			const int32 id = atoi(tok);
			if (id > 0)
				b.want.push_back(id);
		}
	}
	int32 spawn = 0;
	for (uint8_t v : b.spawn_bucket)
		spawn += v;
	say(sd, "[Auto Caca] explorando: vai ate os monstros vivos %s (sem MVP); sem nenhum, %d quadrados (%d com spawn). @bot parar para parar.",
		b.want.empty() ? "do mapa" : "da lista", b.nbx * b.nby, spawn);
}

bool refuse_town(map_session_data* sd) {
	struct map_data* md = map_getmapdata(sd->m);
	if (md != nullptr && md->getMapFlag(MF_TOWN)) {
		say(sd, "[Auto Caca] esta cidade nao aceita o bot. Va para um mapa de caca.");
		return true;
	}
	return false;
}

void parse_list(Bot& b, const char* list) {
	if (list == nullptr || !*list)
		return;
	char buf[256];
	safestrncpy(buf, list, sizeof(buf));
	for (char* tok = strtok(buf, ", "); tok != nullptr; tok = strtok(nullptr, ", ")) {
		const int32 id = atoi(tok);
		if (id > 0)
			b.want.push_back(id);
	}
}

void cmd_cacar(map_session_data* sd, const char* list) {
	const NavGrid* g = nav_grid(sd->m);
	if (g == nullptr) {
		say(sd, "[Auto Caca] mapa sem grade");
		return;
	}
	if (refuse_town(sd))
		return;
	Bot& b = start(sd, Mode::Hunt);
	load_cfg(sd, b);
	explore_init(b, *g);
	parse_list(b, list);
	push_status(sd);
	say(sd, "[Auto Caca] cacando %s (nunca MVP; quem te ataca vem primeiro). Mexer no personagem pausa o bot por 3 s. @bot parar para parar.",
		b.want.empty() ? "todos os monstros do mapa" : "os monstros da lista");
}

void cmd_status(map_session_data* sd) {
	auto it = g_bots.find(sd->status.char_id);
	if (it == g_bots.end() || it->second.mode == Mode::None) {
		say(sd, "[Auto Caca] parado.");
		return;
	}
	const Bot& b = it->second;
	if (b.mode == Mode::Hunt) {
		mob_data* tm = b.target ? map_id2md(b.target) : nullptr;
		say(sd, "[Auto Caca] estado: %s%s%s | abates %d | alvos largados %d | pausas manuais %d | atacar sem dano: %s",
			b.state, tm ? " - " : "", tm ? tm->name : "", b.kills, b.targets_dropped, b.manual_pauses, b.sem_dano ? "sim" : "nao");
	}
	say(sd, "[Auto Caca] %s | destino (%d,%d) | trecho %d/%d (rota %d celulas) | passos %d",
		mode_name(b.mode), b.goal.x, b.goal.y, static_cast<int32>(b.wi), static_cast<int32>(b.wps.size()), b.route_cells, b.steps);
	if (b.goal_mob != 0) {
		mob_data* md = map_id2md(b.goal_mob);
		say(sd, "[Auto Caca] alvo: %s (%d,%d) | monstros alcancados %d | validos no mapa %d",
			md ? md->name : "?", md ? md->x : 0, md ? md->y : 0, b.mobs_reached, b.alive);
	} else {
		say(sd, "[Auto Caca] destino e um lugar (sem monstro valido alcancavel) | monstros alcancados %d | validos no mapa %d",
			b.mobs_reached, b.alive);
	}
	say(sd, "[Auto Caca] destinos ok %d, abandonados %d | travadas %d, replanejamentos %d | %d rotas, ultima %.1f ms, media %.1f ms",
		b.goals_done, b.goals_dropped, b.stucks, b.replans, b.plans, b.plan_us_last / 1000.0,
		b.plans ? b.plan_us_total / 1000.0 / b.plans : 0.0);
}

} // namespace
} // namespace autocaca

int32 autocaca_atcommand(const int32 fd, map_session_data* sd, const char* message) {
	using namespace autocaca;
	nullpo_retr(-1, sd);

	char sub[32] = "";
	int32 x = -1, y = -1;
	if (message != nullptr)
		sscanf(message, "%31s %d %d", sub, &x, &y);

	if (sub[0] == '\0' || strcmp(sub, "ping") == 0) {
		cmd_ping(sd);
	} else if (strcmp(sub, "mapa") == 0) {
		cmd_mapa(sd);
	} else if (strcmp(sub, "ir") == 0) {
		if (x < 0 || y < 0) {
			say(sd, "[Auto Caca] uso: @bot ir <x> <y>");
			return -1;
		}
		cmd_ir(sd, x, y);
	} else if (strcmp(sub, "cacar") == 0) {
		const char* rest = message ? strstr(message, "cacar") : nullptr;
		cmd_cacar(sd, rest ? rest + 5 : nullptr);
	} else if (strcmp(sub, "semdano") == 0) {
		char arg[8] = "";
		if (message != nullptr)
			sscanf(message, "%*s %7s", arg);
		Bot& b = g_bots[sd->status.char_id];
		b.sem_dano = (strcmp(arg, "on") == 0 || strcmp(arg, "sim") == 0);
		cfg_put_int(sd, "cfg.semdano", b.sem_dano ? 1 : 0);
		say(sd, "[Auto Caca] atacar mesmo sem causar dano: %s", b.sem_dano ? "ligado (segura o monstro para o grupo)" : "desligado (pula monstro que seu ataque nao fere)");
	} else if (strcmp(sub, "explorar") == 0) {
		const char* rest = message ? strstr(message, "explorar") : nullptr;
		cmd_explorar(sd, rest ? rest + 8 : nullptr);
	} else if (strcmp(sub, "parar") == 0) {
		auto it = g_bots.find(sd->status.char_id);
		if (it != g_bots.end())
			stop(sd, it->second, "pedido seu");
		else
			say(sd, "[Auto Caca] ja estava parado.");
	} else if (strcmp(sub, "rota") == 0) {
		const bool on = !g_show[sd->status.char_id];
		g_show[sd->status.char_id] = on;
		cfg_put_int(sd, "cfg.rota", on ? 1 : 0);
		auto it = g_bots.find(sd->status.char_id);
		if (it != g_bots.end()) {
			it->second.show = on;
			if (on)
				show_marks(sd, it->second);
			else
				clear_marks(sd, it->second);
		}
		if (on) {
			// Marca de teste de 15 s em cima de voce: se ela nao aparecer, o minimapa nao recebe marcas.
			clif_viewpoint(*sd, MARK_NPC_ID, 0, sd->x, sd->y, MAX_MARKS + 1, MARK_GOAL);
			say(sd, "[Auto Caca] rota no minimapa: ligada. Trechos em amarelo, destino em magenta (piscam). Marca de teste em voce por 15 s.");
		} else {
			say(sd, "[Auto Caca] rota no minimapa: desligada");
		}
	} else if (strcmp(sub, "janela") == 0) {
		clif_displaymessage(sd->fd, "@@event botui {\"open\":1}");
	} else if (strcmp(sub, "status") == 0) {
		cmd_status(sd);
	} else if (strcmp(sub, "recarregar") == 0) {
		nav_clear();
		say(sd, "[Auto Caca] grades dos mapas descartadas; serao montadas de novo.");
	} else {
		say(sd, "[Auto Caca] uso: @bot cacar [id,id...] | semdano on|off | ping | ir <x> <y> | explorar [id,id...] | parar | rota | status | mapa | recarregar");
		return -1;
	}
	(void)fd;
	return 0;
}

void autocaca_on_manual(map_session_data* sd) {
	if (sd == nullptr)
		return;
	auto it = autocaca::g_bots.find(sd->status.char_id);
	if (it == autocaca::g_bots.end() || it->second.mode == autocaca::Mode::None)
		return;
	const t_tick now = gettick();
	if (DIFF_TICK(it->second.manual_until, now) <= 0)
		++it->second.manual_pauses;
	it->second.manual_until = now + autocaca::MANUAL_PAUSE_MS;
}

int32 autocaca_ui_atcommand(const int32 fd, map_session_data* sd, const char* message) {
	using namespace autocaca;
	nullpo_retr(-1, sd);
	(void)fd;
	char req[16] = "", verb[16] = "";
	int32 consumed = 0;
	if (message == nullptr || sscanf(message, "%15s %15s %n", req, verb, &consumed) < 2)
		return -1;
	for (const char* c = req; *c; ++c)
		if (!ISDIGIT(*c))
			return -1;
	const char* rest = message + consumed;

	if (strcmp(verb, "get") == 0) {
		ui_reply(sd, req, "ok|" + state_json(sd));
	} else if (strcmp(verb, "set") == 0) {
		int32 rev = -1, used = 0;
		if (sscanf(rest, "%d %n", &rev, &used) < 1) {
			ui_reply(sd, req, "erro|pedido sem revisao");
			return 0;
		}
		if (rev != cfg_int(sd, "cfg.rev", 0)) {
			ui_reply(sd, req, "conflito|" + state_json(sd));
			return 0;
		}
		std::string problem;
		if (!ui_set(sd, rest + used, problem)) {
			ui_reply(sd, req, "erro|" + problem + ". Nada foi alterado.");
			return 0;
		}
		ui_reply(sd, req, "ok|" + state_json(sd));
	} else if (strcmp(verb, "on") == 0) {
		struct map_data* md = map_getmapdata(sd->m);
		if (md != nullptr && md->getMapFlag(MF_TOWN)) {
			ui_reply(sd, req, "erro|Esta cidade nao aceita o bot. Va para um mapa de caca.");
			return 0;
		}
		if (pc_isdead(sd)) {
			ui_reply(sd, req, "erro|O personagem esta caido.");
			return 0;
		}
		cmd_cacar(sd, nullptr);
		ui_reply(sd, req, "ok|" + state_json(sd));
	} else if (strcmp(verb, "off") == 0) {
		auto it = g_bots.find(sd->status.char_id);
		if (it != g_bots.end() && it->second.mode != Mode::None)
			stop(sd, it->second, "pedido seu");
		ui_reply(sd, req, "ok|" + state_json(sd));
	} else if (strcmp(verb, "menu") == 0) {
		if (atoi(rest) != 0) {
			g_menu[sd->status.char_id] = 0;
			ensure_timer();
		} else {
			g_menu.erase(sd->status.char_id);
		}
		ui_reply(sd, req, "ok");
	} else {
		ui_reply(sd, req, std::string("erro|verbo desconhecido: ") + verb);
	}
	return 0;
}
