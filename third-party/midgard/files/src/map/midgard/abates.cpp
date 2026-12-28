// MVPs por abates (épico 96, #1589). Regras e protocolo: abates.hpp.
#include "abates.hpp"

#include <algorithm>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <ctime>
#include <map>
#include <sstream>
#include <unordered_map>
#include <vector>

#include <common/random.hpp>
#include <common/showmsg.hpp>
#include <common/sql.hpp>
#include <common/timer.hpp>

#include "../battle.hpp"
#include "../clif.hpp"
#include "../itemdb.hpp"
#include "../map.hpp"
#include "../mapreg.hpp"
#include "../mob.hpp"
#include "../npc.hpp"
#include "../pc.hpp"
#include "../population_engine.hpp"
#include "../script.hpp"
#include "grupo_interno.hpp"  // grupo_jesc
#include "midgard.hpp"
#include "observatory.hpp"

namespace midgard {
namespace {

constexpr const char* MODULO = "abates";
constexpr const char* EVENTO = "abates::OnMorto";   // só para o chefe ter evento: o Bestiário conta MVP de script por ele (DEC-28)
constexpr t_tick PASSO_MS = 1000;
constexpr int64 GRAVA_S = 10;
constexpr int32 GM_LEVEL = 99;

struct s_regra {
	const char* mapa;
	std::vector<std::vector<int32>> tipos;    // o que conta; com duas listas, uma por vez (Luanda)
	std::vector<std::vector<int32>> chefes;   // quem nasce, na mesma ordem; mais de um na lista = sorteado
	bool cada;          // a meta é de cada tipo (senão, da soma)
	int32 meta;
	int32 espera;       // minutos depois da morte do chefe
	int32 rodadas = 1;  // lhz_dun_n: cada rodada completa solta o mini-chefe do tipo, que também precisa morrer
	int32 chance = 0;   // com a meta completa, % por abate (0 = nasce na hora)
	int16 x = 0, y = 0; // lugar fixo; 0,0 = onde caiu o último que contou
};
// Metas das Ilusões: 5% das do rAthena, as que o mod solo-community-goals já deixava em uso. Todas mudam por configuração.
const std::vector<s_regra> REGRAS = {
	{ "lhz_dun_n", { { 3208, 3209, 3210, 3211, 3212, 3213, 3226, 3227, 3228, 3229, 3230, 3231, 3232 } },
		{ { 3220, 3221, 3222, 3223, 3224, 3225, 3240, 3241, 3242, 3243, 3244, 3245, 3246 } }, true, 110, 100, 4, 0, 140, 230 },
	{ "tur_d04_i", { { 3799, 3800, 3801, 3802, 3803 } }, { { 3804 } }, true, 125, 120 },
	{ "ant_d02_i", { { 21386, 21387, 21388, 21389, 21390, 21391, 21392, 21393, 21394 } }, { { 21395 } }, false, 150, 120 },
	{ "iz_d04_i", { { 20801, 20802, 20803, 20804, 20805 } }, { { 20811 } }, false, 75, 120 },
	{ "iz_d05_i", { { 20806, 20807, 20808, 20809, 20810 } }, { { 20843 } }, false, 75, 120 },
	{ "com_d02_i", { { 20270, 20271, 20272 }, { 20274, 20275, 20276 } }, { { 20273 }, { 20277 } }, false, 75, 120 },
	{ "ein_d02_i", { { 20255, 20256, 20257, 20258, 20259 } }, { { 20260 } }, false, 125, 120 },
	{ "pay_d03_i", { { 3759 } }, { { 3758 } }, false, 50, 0, 1, 10, -1, -1 },
	{ "prt_mz03_i", { { 20521, 20522, 20523, 20524 } }, { { 20520 } }, true, 1, 120 },
};
/// O que o jogo pede para entrar (os NPCs do quests_illusion_dungeons.txt). O bot e o Ir caçar pedem só o nível; a quest, só com a chave
/// `quest` ligada (#1597). Entrar sem ela não atrapalha: os NPCs de dentro só avançam quem está no passo certo.
struct s_acesso { const char* mapa; const char* var; int32 min; int32 nivel; const char* texto; };
const std::vector<s_acesso> ACESSOS = {
	{ "tur_d04_i", "ill_turtle", 1, 150, "quest do Knight Aylvar, em alberta 211,28" },
	{ "ant_d02_i", "ill_anthell", 3, 160, "quest do Mirko, em anthell02 177,190" },
	{ "iz_d04_i", "ill_underwater", 5, 140, "quest do Jerrymon, em izlude 132,54" },
	{ "iz_d05_i", "ill_underwater", 5, 180, "quest do Jerrymon, em izlude 132,54" },
	{ "com_d02_i", "", 0, 160, "" },
	{ "ein_d02_i", "ill_teddy", 3, 150, "quest do Coughing young man, em einbroch 149,242; a entrada é em ein_dun01 189,87" },
	{ "pay_d03_i", "illusion_moonlight", 6, 100, "quest da Moonlight em Payon; a entrada é em pay_dun03 140,46" },
	{ "prt_mz03_i", "ill_laby", 2, 170, "quest do labirinto; a entrada é em prt_maze01 99,23" },
};
/// Chefes que nascem pelo script deles (entrega e orbes): só não podem sumir.
struct s_guarda { const char* mapa; int32 mob; const char* evento; };
const std::vector<s_guarda> GUARDAS = {
	{ "gef_d01_i", 3757, "ill_vampire_spawn_dracula::OnMobDead" },
	{ "ice_d03_i", 3796, "bosseff#frozen::OnBossDead" },
};
/// lhz_dun_n: o mini-chefe de cada tipo.
int32 mini_de(int32 tipo) { return tipo + 6 + (tipo > 3219 ? 1 : 0); }

struct s_bicho {
	int32 mob = 0;            // 0 = não há
	int16 x = 0, y = 0;       // onde nasceu, e onde volta
	int32 gid = 0;            // 0 = precisa nascer (de novo)
	bool avisar = false;      // está no mapa, mas o NPC ainda não sabe (@reloadscript)
};
struct s_estado {
	const s_regra* r = nullptr;    // um dos dois
	const s_guarda* g = nullptr;
	int16 m = -1;
	int32 meta = 0, espera_min = 0;
	// gravado
	int32 vez = 0, ciclos = 0;
	int64 espera = 0;              // hora em que o próximo chefe pode nascer
	int64 nasceu = 0, fim = 0;     // o chefe vivo nasceu em; o último morreu em
	int16 x = 0, y = 0;            // último abate que contou
	std::map<int32, int32> n;      // tipo -> abates da rodada (meta da soma: tudo no tipo 0)
	std::map<int32, int32> feitas; // tipo -> rodadas completas
	std::map<int32, s_bicho> minis;
	s_bicho chefe;
	//
	bool sujo = false, ja = false; // gravar; gravar agora
	bool tela = false;             // contar a quem está no mapa
	bool sorte = false;            // Moonlight: o abate acertou a chance
	int64 tenta = 0;               // o monstro não pôde nascer: só tenta de novo depois disto
};
std::map<std::string, s_estado> g_mapas;
std::unordered_map<int16, s_estado*> g_por_m;
bool g_ligado = false, g_timer = false, g_marcado = false;
uint32 g_cfg = UINT32_MAX;
int64 g_gravado = 0;

struct s_aviso { bool nasceu; std::string mapa; int32 mob, gid; bool volta; std::string quem; };
std::vector<s_aviso> g_avisos;

// ---------------------------------------------------------------- contas

const std::vector<int32>& tipos(const s_estado& e) { return e.r->tipos[static_cast<size_t>(e.vez) % e.r->tipos.size()]; }
const std::vector<int32>& chefes(const s_estado& e) { return e.r->chefes[static_cast<size_t>(e.vez) % e.r->chefes.size()]; }
int32 le(const std::map<int32, int32>& l, int32 k) {
	const auto it = l.find(k);
	return it == l.end() ? 0 : it->second;
}
/// O tipo ainda nasce no mapa? O Editor de mapas pode ter tirado: a meta não pode ficar impossível.
bool existe(const s_estado& e, int32 tipo) {
	const auto it = mob_spawn_data.find(static_cast<uint16>(tipo));
	if (it == mob_spawn_data.end())
		return false;
	const uint16 idx = map_getmapdata(e.m)->index;
	return std::any_of(it->second.begin(), it->second.end(), [idx](const spawn_info& s) { return s.mapindex == idx && s.qty > 0; });
}
bool tipo_pronto(const s_estado& e, int32 tipo) {
	return e.r->rodadas > 1 ? le(e.feitas, tipo) >= e.r->rodadas : le(e.n, tipo) >= e.meta;
}
bool completo(const s_estado& e) {
	if (!e.r->cada)
		return le(e.n, 0) >= e.meta;
	bool algum = false;
	for (const int32 t : tipos(e)) {
		if (tipo_pronto(e, t))
			algum = true;
		else if (existe(e, t) || e.minis.count(mini_de(t)) != 0)
			return false;
	}
	return algum;
}
int64 total(const s_estado& e) {
	return e.r == nullptr ? 0 : e.r->cada ? static_cast<int64>(tipos(e).size()) * e.r->rodadas * e.meta : e.meta;
}
int64 feitos(const s_estado& e) {
	if (e.r == nullptr)
		return 0;
	if (!e.r->cada)
		return std::min(le(e.n, 0), e.meta);
	int64 s = 0;
	for (const int32 t : tipos(e)) {
		const int32 f = std::min(le(e.feitas, t), e.r->rodadas);
		s += static_cast<int64>(f) * e.meta + (f < e.r->rodadas ? std::min(le(e.n, t), e.meta) : 0);
	}
	return s;
}

// ---------------------------------------------------------------- banco
// v1|vez|ciclos|espera|nasceu|x,y|tipo=n,...|tipo=rodadas,...|mini:x:y,...|chefe:x:y|última morte (desde a #1593)

std::string junta(const std::map<int32, int32>& l) {
	std::string o;
	for (const auto& [k, v] : l)
		if (v > 0)
			o += (o.empty() ? "" : ",") + std::to_string(k) + "=" + std::to_string(v);
	return o;
}
std::string junta(const s_bicho& b) { return std::to_string(b.mob) + ":" + std::to_string(b.x) + ":" + std::to_string(b.y); }
std::string texto(const s_estado& e) {
	std::string minis;
	for (const auto& [mob, b] : e.minis)
		minis += (minis.empty() ? "" : ",") + junta(b);
	return "v1|" + std::to_string(e.vez) + "|" + std::to_string(e.ciclos) + "|" + std::to_string(e.espera) + "|" + std::to_string(e.nasceu) + "|"
		+ std::to_string(e.x) + "," + std::to_string(e.y) + "|" + junta(e.n) + "|" + junta(e.feitas) + "|" + minis + "|" + (e.chefe.mob > 0 ? junta(e.chefe) : "") + "|" + std::to_string(e.fim);
}
std::vector<std::string> parte(const std::string& s, char sep) {
	std::vector<std::string> out(1);
	for (const char c : s) {
		if (c == sep)
			out.emplace_back();
		else
			out.back() += c;
	}
	return out;
}
s_bicho bicho(const std::string& s) {
	int32 mob = 0, x = 0, y = 0;
	s_bicho b;
	if (std::sscanf(s.c_str(), "%d:%d:%d", &mob, &x, &y) == 3 && mob > 0) {
		b.mob = mob;
		b.x = static_cast<int16>(x);
		b.y = static_cast<int16>(y);
	}
	return b;
}
void le_texto(s_estado& e, const std::string& s) {
	const std::vector<std::string> f = parte(s, '|');
	if (f.size() < 10 || f[0] != "v1") {
		ShowError("Midgard abates: estado ilegivel em '%s'; a contagem recomeca.\n", e.r != nullptr ? e.r->mapa : e.g->mapa);
		return;
	}
	e.vez = std::atoi(f[1].c_str());
	e.ciclos = std::atoi(f[2].c_str());
	e.espera = std::atoll(f[3].c_str());
	e.nasceu = std::atoll(f[4].c_str());
	int32 x = 0, y = 0;
	if (std::sscanf(f[5].c_str(), "%d,%d", &x, &y) == 2) {
		e.x = static_cast<int16>(x);
		e.y = static_cast<int16>(y);
	}
	for (int32 i = 6; i <= 7; ++i)
		for (const std::string& p : parte(f[i], ',')) {
			int32 k = 0, v = 0;
			if (std::sscanf(p.c_str(), "%d=%d", &k, &v) == 2 && k >= 0 && v > 0)
				(i == 6 ? e.n : e.feitas)[k] = v;
		}
	for (const std::string& p : parte(f[8], ','))
		if (const s_bicho b = bicho(p); b.mob > 0)
			e.minis[b.mob] = b;
	e.chefe = bicho(f[9]);
	if (f.size() > 10)
		e.fim = std::atoll(f[10].c_str());
}
void le_banco() {
	if (SQL_ERROR == Sql_Query(mmysql_handle, "SELECT `mapa`, `estado` FROM `midgard_abates`")) {
		Sql_ShowDebug(mmysql_handle);
		return;
	}
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		char *mapa = nullptr, *est = nullptr;
		Sql_GetData(mmysql_handle, 0, &mapa, nullptr);
		Sql_GetData(mmysql_handle, 1, &est, nullptr);
		if (mapa == nullptr || est == nullptr)
			continue;
		if (const auto it = g_mapas.find(mapa); it != g_mapas.end())
			le_texto(it->second, est);
	}
	Sql_FreeResult(mmysql_handle);
}
void grava(const std::string& mapa, s_estado& e) {
	// Só números e separadores: nada a escapar. Se falhar, continua sujo e tenta de novo.
	if (SQL_ERROR == Sql_Query(mmysql_handle, "REPLACE INTO `midgard_abates` (`mapa`, `estado`, `at`) VALUES ('%s', '%s', UTC_TIMESTAMP())", mapa.c_str(), texto(e).c_str())) {
		Sql_ShowDebug(mmysql_handle);
		e.ja = false;   // a próxima tentativa é a de 10 s
		return;
	}
	e.sujo = e.ja = false;
}

// ---------------------------------------------------------------- monstros

const char* evento(const s_estado& e) { return e.g != nullptr ? e.g->evento : EVENTO; }

mob_data* vivo(const s_estado& e, const s_bicho& b) {
	mob_data* md = b.gid > 0 ? map_id2md(b.gid) : nullptr;
	return md != nullptr && md->m == e.m && std::strcmp(md->npc_event, evento(e)) == 0 ? md : nullptr;
}
/// Põe no mapa. x ou y fora do mapa = lugar sorteado, que passa a ser o dele.
bool cria(s_estado& e, s_bicho& b) {
	mob_data* md = mob_once_spawn_sub(nullptr, e.m, b.x, b.y, "--ja--", b.mob, evento(e), SZ_SMALL, AI_NONE);
	if (md == nullptr)
		return false;
	b.gid = md->id;   // antes do mob_spawn: a skill de nascimento já roda dentro dele
	b.x = md->x;
	b.y = md->y;
	mob_spawn(md);
	return true;
}

void agenda();

void avisa(const s_estado& e, bool nasceu, const s_bicho& b, bool volta, const std::string& quem = "") {
	g_avisos.push_back({ nasceu, e.r != nullptr ? e.r->mapa : e.g->mapa, b.mob, b.gid, volta, quem });
}
void entrega_avisos() {
	std::vector<s_aviso> l;
	l.swap(g_avisos);   // o NPC pode criar monstro e gerar outro aviso
	for (const s_aviso& a : l) {
		mapreg_setregstr(add_str("$@ab_map$"), a.mapa.c_str());
		mapreg_setregstr(add_str("$@ab_quem$"), a.quem.c_str());
		mapreg_setreg(add_str("$@ab_mob"), a.mob);
		mapreg_setreg(add_str("$@ab_gid"), a.gid);
		mapreg_setreg(add_str("$@ab_volta"), a.volta ? 1 : 0);
		npc_event_do(a.nasceu ? "abates::OnNasceu" : "abates::OnMorreu");
	}
}

/// Personagem de verdade, membro do grupo sem client ou companion recrutado. Os figurantes da população não contam.
bool gente(const block_list* bl) {
	if (bl == nullptr)
		return false;
	if (bl->type != BL_PC)
		bl = battle_get_master(bl);
	const map_session_data* sd = BL_CAST(BL_PC, bl);
	return sd != nullptr && (!population_engine_is_population_pc(sd->id) || population_engine_is_recruited_companion(sd));
}
bool por_gente(const mob_data& md, const map_session_data* first, const block_list* src, bool por_script) {
	if (por_script || kill_ignored())
		return false;
	if (gente(first) || gente(src))
		return true;
	// Quem bateu pode ter morrido antes do chefe (veneno, chamas no chão): o mob_dead não dá o direito a ele, mas o ciclo é dele.
	return std::any_of(md.dmglog.begin(), md.dmglog.end(), [](const s_dmglog& d) { return d.dmg > 0 && gente(map_charid2sd(d.id)); });
}

void encerra(s_estado& e, int64 agora) {
	e.n.clear();
	e.feitas.clear();
	e.minis.clear();
	e.chefe = s_bicho();
	e.nasceu = 0;
	e.fim = agora;
	e.sorte = false;
	if (e.r != nullptr) {
		e.espera = agora + static_cast<int64>(e.espera_min) * 60;
		e.vez = (e.vez + 1) % static_cast<int32>(e.r->chefes.size());
	}
	e.sujo = e.ja = e.tela = true;
}

void manda_aviso(const char* qual, const s_estado& e, int32 mob);

void conta(s_estado& e, int32 tipo, int16 x, int16 y) {
	if (e.chefe.mob > 0)
		return;
	const std::vector<int32>& l = tipos(e);
	if (std::find(l.begin(), l.end(), tipo) == l.end())
		return;
	int32& n = e.n[e.r->cada ? tipo : 0];
	if (n < e.meta && !(e.r->rodadas > 1 && le(e.feitas, tipo) >= e.r->rodadas)) {
		const int64 t = total(e), quase = t - t / 10;   // faltam 10% (os 4 guardiões do labirinto não avisam: cada um é visível)
		const int64 antes = feitos(e);
		++n;
		e.x = x;
		e.y = y;
		e.sujo = e.tela = true;
		if (t >= 20 && antes < quase && feitos(e) >= quase)
			manda_aviso("quase", e, chefes(e)[0]);
	}
	if (e.r->chance > 0 && n >= e.meta && rnd() % 100 < e.r->chance)
		e.sorte = true;
	if (n >= e.meta)
		agenda();
}

/// Falta de lugar ou monstro que não existe mais: não tenta (nem reclama) a cada segundo.
void falhou(s_estado& e, int32 mob, int64 agora) {
	ShowWarning("Midgard abates: o monstro %d nao pode nascer em %s; tento de novo em 1 min.\n", mob, e.r != nullptr ? e.r->mapa : e.g->mapa);
	e.tenta = agora + 60;
}

void cuida(s_estado& e, int64 agora) {
	if (e.tenta > agora)
		return;
	if (e.chefe.mob > 0) {
		if (vivo(e, e.chefe) == nullptr) {
			if (!cria(e, e.chefe)) {
				falhou(e, e.chefe.mob, agora);
				return;
			}
			e.sujo = e.tela = true;
			avisa(e, true, e.chefe, true);
		} else if (e.chefe.avisar)
			avisa(e, true, e.chefe, true);
		e.chefe.avisar = false;
		return;
	}
	if (e.r == nullptr)
		return;
	if (e.r->rodadas > 1)
		for (const int32 t : tipos(e)) {
			const int32 mini = mini_de(t);
			auto it = e.minis.find(mini);
			if (it == e.minis.end()) {
				if (le(e.n, t) < e.meta || le(e.feitas, t) >= e.r->rodadas)
					continue;
				it = e.minis.emplace(mini, s_bicho()).first;
				it->second.mob = mini;
				e.sujo = e.ja = e.tela = true;
			}
			if (vivo(e, it->second) == nullptr && !cria(e, it->second)) {
				falhou(e, mini, agora);
				return;
			}
		}
	if (e.espera > 0 && e.espera <= agora) {   // acabou a espera
		e.espera = 0;
		e.sujo = e.tela = true;
	}
	if (e.espera > agora || !(e.r->chance > 0 ? e.sorte : completo(e)))
		return;
	const std::vector<int32>& l = chefes(e);
	s_bicho b;
	b.mob = l[rnd() % l.size()];
	b.x = e.r->x != 0 ? e.r->x : e.x;
	b.y = e.r->y != 0 ? e.r->y : e.y;
	if (!cria(e, b)) {
		falhou(e, b.mob, agora);
		return;
	}
	e.chefe = b;
	e.nasceu = agora;
	e.espera = 0;
	e.sorte = false;
	e.sujo = e.ja = e.tela = true;
	avisa(e, true, b, false);
	if (e.r->cada && e.r->rodadas > 1)
		return;   // lhz_dun_n: o relógio das Caçadas já anuncia (F_CCM_Born)
	manda_aviso("nasceu", e, b.mob);
}

void le_config() {
	if (g_cfg == config_version())
		return;
	g_cfg = config_version();
	for (auto& [mapa, e] : g_mapas) {
		if (e.r == nullptr)
			continue;
		e.meta = static_cast<int32>(std::clamp<int64>(config_int(MODULO, ("meta_" + mapa).c_str(), e.r->meta), 1, 100000));
		e.espera_min = static_cast<int32>(std::clamp<int64>(config_int(MODULO, ("espera_" + mapa).c_str(), e.r->espera), 0, 100000));
		for (auto& [tipo, n] : e.n)   // meta menor que o que já foi feito: fica completo, sem passar
			n = std::min(n, e.meta);
		e.tela = true;
	}
}

void monta() {
	g_por_m.clear();
	g_mapas.clear();
	g_avisos.clear();
	g_cfg = UINT32_MAX;
	for (const s_regra& r : REGRAS)
		g_mapas[r.mapa].r = &r;
	for (const s_guarda& g : GUARDAS)
		g_mapas[g.mapa].g = &g;
	le_banco();
	le_config();
}
/// O NPC avisou que está pronto (boot ou @reloadscript): os mapas já existem.
void liga() {
	g_cfg = UINT32_MAX;   // no init a config ainda não respondia
	le_config();
	g_por_m.clear();
	for (auto& [mapa, e] : g_mapas) {
		e.m = map_mapname2mapid(mapa.c_str());
		if (e.m < 0)
			continue;
		g_por_m[e.m] = &e;
		e.chefe.avisar = e.chefe.mob > 0;
	}
	g_ligado = !g_por_m.empty();
	agenda();
}

TIMER_FUNC(abates_timer) {
	if (id != 0)
		g_marcado = false;   // o avulso do agenda()
	abates_passo(static_cast<int64>(time(nullptr)));
	return 0;
}
/// Já, mas fora do mob_dead: criar monstro e rodar script no meio de uma morte não é seguro.
void agenda() {
	if (g_marcado || !g_timer)
		return;
	g_marcado = true;
	add_timer(gettick() + 1, abates_timer, 1, 0);
}

// ---------------------------------------------------------------- janela

std::string falta_acesso(const map_session_data& sd, const std::string& mapa) {
	for (const s_acesso& a : ACESSOS)
		if (mapa == a.mapa)
			return static_cast<int32>(sd.status.base_level) < a.nivel ? "nível " + std::to_string(a.nivel)
				: a.var[0] != '\0' && config_int(MODULO, "quest", 0) != 0 && pc_readregistry(&sd, add_str(a.var)) < a.min ? a.texto : "";
	return "";
}
std::string json(const std::string& mapa, const s_estado& e, const map_session_data* sd) {
	std::string t, bs;
	for (const int32 id : tipos(e)) {
		const auto mini = e.minis.find(mini_de(id));
		t += (t.empty() ? "[" : ",[") + std::to_string(id) + "," + std::to_string(e.r->cada ? std::min(le(e.n, id), e.meta) : 0) + ","
			+ std::to_string(le(e.feitas, id)) + (e.r->rodadas > 1 && mini != e.minis.end() ? ",1]" : ",0]");
	}
	for (const int32 id : chefes(e))
		bs += (bs.empty() ? "" : ",") + std::to_string(id);
	const mob_data* md = e.chefe.mob > 0 ? vivo(e, e.chefe) : nullptr;
	std::string s = "{\"m\":\"" + mapa + "\",\"c\":" + (e.r->cada ? "1" : "0") + ",\"meta\":" + std::to_string(e.meta) + ",\"rod\":" + std::to_string(e.r->rodadas)
		+ ",\"ch\":" + std::to_string(e.r->chance) + ",\"t\":[" + t + "],\"f\":" + std::to_string(feitos(e)) + ",\"n\":" + std::to_string(total(e))
		+ ",\"e\":" + std::to_string(e.espera > static_cast<int64>(time(nullptr)) ? e.espera : 0) + ",\"em\":" + std::to_string(e.espera_min)
		+ ",\"b\":" + (e.chefe.mob > 0 ? "[" + std::to_string(e.chefe.mob) + "," + std::to_string(md != nullptr ? md->x : e.chefe.x) + "," + std::to_string(md != nullptr ? md->y : e.chefe.y) + "]" : "0")
		+ ",\"bs\":[" + bs + "],\"u\":" + std::to_string(e.fim) + ",\"z\":" + std::to_string(e.ciclos)
		+ ",\"pm\":" + std::to_string(e.r->meta) + ",\"pe\":" + std::to_string(e.r->espera);
	if (sd != nullptr)
		s += ",\"a\":\"" + falta_acesso(*sd, mapa) + "\"";
	return s + "}";
}
/// Manda a linha a todo client ligado (m < 0) ou aos que estão no mapa. Membro do grupo sem client tem fd 0.
void manda(int16 m, const std::string& linha) {
	s_mapiterator* it = mapit_getallusers();
	for (block_list* bl = mapit_first(it); mapit_exists(it); bl = mapit_next(it))
		if (const map_session_data* sd = BL_CAST(BL_PC, bl); sd != nullptr && sd->fd > 0 && (m < 0 || sd->m == m) && !population_engine_is_population_pc(sd->id))
			clif_displaymessage(sd->fd, linha.c_str());
	mapit_free(it);
}
void manda_aviso(const char* qual, const s_estado& e, int32 mob) {
	manda(-1, std::string("@@event cacadas abaviso ") + qual + " " + e.r->mapa + " " + std::to_string(mob));
}

std::string resumo(const std::string& mapa, const s_estado& e, int64 agora) {
	std::string s = mapa + ": ";
	if (e.r != nullptr)
		s += std::to_string(feitos(e)) + "/" + std::to_string(total(e));
	if (e.chefe.mob > 0) {
		const std::shared_ptr<s_mob_db> db = mob_db.find(static_cast<uint32>(e.chefe.mob));
		s += std::string(e.r != nullptr ? ", " : "") + (db != nullptr ? db->jname : std::to_string(e.chefe.mob)) + " vivo em " + std::to_string(e.chefe.x) + "," + std::to_string(e.chefe.y);
	} else if (e.r == nullptr)
		s += "sem chefe";
	else if (e.espera > agora)
		s += ", espera de " + std::to_string((e.espera - agora + 59) / 60) + " min";
	if (!e.minis.empty())
		s += ", " + std::to_string(e.minis.size()) + " mini-chefe(s) vivo(s)";
	return s;
}

}  // namespace

// ------------------------------------------------------------------ ciclo de vida

void abates_init() {
	monta();
	if (!g_timer) {
		add_timer_func_list(abates_timer, "midgard_abates_timer");
		add_timer_interval(gettick() + PASSO_MS, abates_timer, 0, 0, PASSO_MS);
		g_timer = true;
	}
}
void abates_final() {
	for (auto& [mapa, e] : g_mapas)
		if (e.sujo)
			grava(mapa, e);
	g_ligado = false;
	g_por_m.clear();
	g_mapas.clear();
	g_avisos.clear();
}

void abates_passo(int64 agora) {
	if (!g_ligado)
		return;
	le_config();
	for (auto& [m, e] : g_por_m)
		cuida(*e, agora);
	const bool hora = agora - g_gravado >= GRAVA_S || agora < g_gravado;
	if (hora)
		g_gravado = agora;
	for (auto& [mapa, e] : g_mapas)
		if (e.ja || (hora && e.sujo))
			grava(mapa, e);
	for (auto& [mapa, e] : g_mapas)
		if (e.tela) {
			e.tela = false;
			if (e.r != nullptr && e.m >= 0 && map_getmapdata(e.m)->users > 0)
				manda(e.m, "@@event cacadas abates " + json(mapa, e, nullptr));
		}
	entrega_avisos();
}

// ------------------------------------------------------------------ ganchos

void abates_nasceu(const mob_data& md) {
	if (!g_ligado || md.master_id != 0 || md.npc_event[0] == '\0')
		return;
	const auto it = g_por_m.find(md.m);
	if (it == g_por_m.end() || it->second->g == nullptr || it->second->g->mob != md.mob_id || std::strcmp(it->second->g->evento, md.npc_event) != 0)
		return;
	s_estado& e = *it->second;
	if (e.chefe.gid == md.id)
		return;
	e.chefe.mob = md.mob_id;
	e.chefe.gid = md.id;
	e.chefe.x = md.x;
	e.chefe.y = md.y;
	e.nasceu = static_cast<int64>(time(nullptr));
	e.sujo = e.ja = true;
	agenda();
}

void abates_morte(const mob_data& md, const map_session_data* first, const block_list* src, bool por_script) {
	if (!g_ligado)
		return;
	const auto it = g_por_m.find(md.m);
	if (it == g_por_m.end())
		return;
	s_estado& e = *it->second;
	const bool valeu = por_gente(md, first, src, por_script);
	if (e.chefe.mob > 0 && e.chefe.gid == md.id) {
		if (valeu) {
			const s_bicho b = e.chefe;
			++e.ciclos;
			encerra(e, static_cast<int64>(time(nullptr)));
			avisa(e, false, b, false, first != nullptr ? first->status.name : "");
		} else
			e.chefe.gid = 0;   // sumiu sem ninguém matar: volta
		agenda();
		return;
	}
	if (e.r == nullptr)
		return;
	if (const auto mini = e.minis.find(md.mob_id); mini != e.minis.end() && mini->second.gid == md.id) {
		if (valeu) {
			e.minis.erase(mini);
			for (const int32 t : tipos(e))
				if (mini_de(t) == md.mob_id) {
					++e.feitas[t];
					e.n.erase(t);
				}
			e.x = md.x;
			e.y = md.y;
			e.sujo = e.ja = e.tela = true;
		} else
			mini->second.gid = 0;
		agenda();
		return;
	}
	// Só quem nasce no mapa: escravo do chefe, Bloody Branch e @summon não contam. Os da Luanda nascem pelo script dela.
	if (!valeu || md.master_id != 0 || (md.spawn == nullptr && std::strncmp(md.npc_event, "illusion_luanda::OnMob", 22) != 0))
		return;
	conta(e, md.mob_id, md.x, md.y);
}

// ------------------------------------------------------------------ script e GM

int64 abates_api(const std::string& op, const std::string& mapa, const map_session_data* sd) {
	if (op == "liga") {
		if (!ready()) {
			ShowError("Midgard abates: nucleo desligado; os MVPs por abates nao vao nascer.\n");
			return 0;
		}
		liga();
		return static_cast<int64>(g_por_m.size());
	}
	const auto it = g_mapas.find(mapa);
	if (it == g_mapas.end())
		return 0;
	s_estado& e = it->second;
	if (op == "vez")
		return e.vez;
	if (op == "feitos")
		return feitos(e);
	if (op == "total")
		return total(e);
	if (op == "espera")
		return std::max<int64>(0, e.espera - static_cast<int64>(time(nullptr)));
	if (op == "vivo")
		return e.chefe.mob;
	if (op == "acesso")
		return sd != nullptr && e.r != nullptr && falta_acesso(*sd, mapa).empty() ? 1 : 0;
	if (op == "x" || op == "y") {
		const mob_data* md = e.chefe.mob > 0 ? vivo(e, e.chefe) : nullptr;
		return md == nullptr ? 0 : op == "x" ? md->x : md->y;
	}
	if (op == "tira" && e.chefe.mob > 0) {
		encerra(e, static_cast<int64>(time(nullptr)));
		agenda();
		return 1;
	}
	return 0;
}

std::vector<std::string> abates_mapas() {
	std::vector<std::string> l;
	for (const s_regra& r : REGRAS)
		l.push_back(r.mapa);
	return l;
}
bool abates_bot(const map_session_data& sd, const std::string& mapa, s_abates_bot& o) {
	const auto it = g_mapas.find(mapa);
	if (!g_ligado || it == g_mapas.end() || it->second.r == nullptr || it->second.m < 0)
		return false;
	const s_estado& e = it->second;
	o = s_abates_bot();
	o.m = e.m;
	o.vivo = e.chefe.mob > 0;
	o.chefe = o.vivo ? e.chefe.mob : chefes(e)[0];
	o.ciclos = e.ciclos;
	o.espera = std::max<int64>(0, e.espera - static_cast<int64>(time(nullptr)));
	o.sem_espera = e.espera_min == 0;
	o.fim = e.fim;
	o.falta = std::max<int64>(0, total(e) - feitos(e));
	o.acesso = falta_acesso(sd, mapa);
	if (o.vivo)
		o.alvos = { e.chefe.mob };
	else {
		for (const auto& [mob, b] : e.minis)
			o.alvos.push_back(mob);
		for (const int32 t : tipos(e))   // na soma (e na Moonlight, que depende da sorte) todos contam até o chefe nascer
			if (!e.r->cada || (!tipo_pronto(e, t) && e.minis.count(mini_de(t)) == 0 && existe(e, t)))
				o.alvos.push_back(t);
	}
	return true;
}

bool abates_chefe(const std::string& mapa, int32 mob) {
	for (const s_regra& r : REGRAS)
		if (mapa == r.mapa)
			for (const std::vector<int32>& v : r.chefes)
				if (std::find(v.begin(), v.end(), mob) != v.end())
					return true;
	return false;
}

int32 abates_ui(int32 fd, map_session_data* sd, const char* message) {
	if (sd == nullptr || message == nullptr)
		return -1;
	std::istringstream in(message);
	std::string req, op, mapa;
	in >> req >> op >> mapa;
	std::string out = "err|Pedido desconhecido.";
	const auto it = g_mapas.find(mapa);
	const bool acha = it != g_mapas.end() && it->second.r != nullptr && it->second.m >= 0;
	if (!g_ligado)
		out = "err|Os MVPs por abates estão desligados neste servidor.";
	else if (op == "quest" && pc_get_group_level(sd) < GM_LEVEL)
		out = "err|Só para GM.";
	else if (op == "quest" && !set_config_int(MODULO, "quest", mapa == "1" ? 1 : 0, sd->status.name))
		out = "err|Não consegui gravar.";
	else if (op == "lista" || op == "quest") {
		out.clear();
		for (const s_regra& r : REGRAS)
			if (const s_estado& e = g_mapas[r.mapa]; e.m >= 0)
				out += (out.empty() ? "" : ",") + json(r.mapa, e, sd);
		// nome e carta de cada chefe: a tabela de nomes do client e a lista de MVPs das Caçadas não têm todos
		std::string nomes;
		const auto carta = [](const s_mob_db& db) {
			for (const std::shared_ptr<s_mob_drop>& d : db.dropitem)
				if (const std::shared_ptr<item_data> it = d != nullptr ? item_db.find(d->nameid) : nullptr; it != nullptr && it->type == IT_CARD)
					return static_cast<int64>(it->nameid);
			return static_cast<int64>(0);
		};
		for (const s_regra& r : REGRAS)
			for (const std::vector<int32>& v : r.chefes)
				for (const int32 id : v)
					if (const std::shared_ptr<s_mob_db> db = mob_db.find(id); db != nullptr)
						nomes += (nomes.empty() ? "[" : ",[") + std::to_string(id) + ",\"" + grupo_jesc(db->jname.c_str()) + "\"," + std::to_string(carta(*db)) + "]";
		out = "ok|{\"now\":" + std::to_string(static_cast<int64>(time(nullptr))) + ",\"gm\":" + (pc_get_group_level(sd) >= GM_LEVEL ? "1" : "0") + ",\"q\":" + (config_int(MODULO, "quest", 0) != 0 ? "1" : "0") + ",\"nm\":[" + nomes + "],\"l\":[" + out + "]}";
	} else if (!acha)
		out = "err|Mapa desconhecido.";
	else if (op == "mapa")
		out = "ok|" + json(mapa, it->second, sd);
	else if (op == "cfg") {
		int64 meta = 0, espera = 0;
		in >> meta >> espera;
		const s_regra& r = *it->second.r;
		if (pc_get_group_level(sd) < GM_LEVEL)
			out = "err|Só para GM.";
		else if (in.fail() || meta < -1 || meta == 0 || meta > 100000 || espera < -1 || espera > 100000)
			out = "err|Meta de 1 a 100.000 e espera de 0 a 100.000 minutos.";
		else if (!set_config_int(MODULO, ("meta_" + mapa).c_str(), meta < 0 ? r.meta : meta, sd->status.name)
			|| !set_config_int(MODULO, ("espera_" + mapa).c_str(), espera < 0 ? r.espera : espera, sd->status.name))
			out = "err|Não consegui gravar.";
		else {
			le_config();
			agenda();
			out = "ok|" + json(mapa, it->second, sd);
		}
	}
	ui_reply(fd, req.c_str(), out);
	return 0;
}

int32 abates_cmd(int32 fd, map_session_data* sd, const char* message) {
	if (sd == nullptr)
		return -1;
	if (pc_get_group_level(sd) < GM_LEVEL) {
		clif_displaymessage(fd, "Abates: so para GM.");
		return -1;
	}
	std::istringstream in(message != nullptr ? message : "");
	std::string op, mapa;
	int64 n = 0;
	in >> op >> mapa >> n;
	const int64 agora = static_cast<int64>(time(nullptr));
	if (op.empty()) {
		if (!g_ligado)
			clif_displaymessage(fd, "Abates: desligado (o NPC das Cacadas nao carregou).");
		for (const auto& [nome, e] : g_mapas)
			clif_displaymessage(fd, resumo(nome, e, agora).c_str());
		return 0;
	}
	const auto it = g_mapas.find(mapa);
	if (it == g_mapas.end() || it->second.r == nullptr || it->second.m < 0 || (op != "soma" && op != "zera" && op != "espera")) {
		clif_displaymessage(fd, "Abates: @abates | @abates soma <mapa> <n> | zera <mapa> | espera <mapa> <min>");
		return -1;
	}
	s_estado& e = it->second;
	if (op != "espera" && e.chefe.mob > 0) {
		clif_displaymessage(fd, "Abates: o chefe esta vivo; mate-o primeiro.");
		return -1;
	}
	if (op == "soma") {
		for (const int32 t : e.r->cada ? tipos(e) : std::vector<int32>{ 0 })
			if (e.r->rodadas <= 1 || le(e.feitas, t) < e.r->rodadas)
				e.n[t] = static_cast<int32>(std::clamp<int64>(le(e.n, t) + n, 0, e.meta));
	} else if (op == "zera") {
		for (auto& [mob, b] : e.minis)
			if (mob_data* md = vivo(e, b); md != nullptr)
				unit_free(md, CLR_OUTSIGHT);
		e.minis.clear();
		e.n.clear();
		e.feitas.clear();
		e.sorte = false;
	} else
		e.espera = n > 0 ? agora + n * 60 : 0;
	e.sujo = e.ja = e.tela = true;
	agenda();
	clif_displaymessage(fd, resumo(mapa, e, agora).c_str());
	return 0;
}

// ------------------------------------------------------------------ selftest

std::string abates_texto(const std::string& mapa) {
	const auto it = g_mapas.find(mapa);
	return it == g_mapas.end() ? "" : texto(it->second);
}
void abates_rele() {
	monta();
	liga();
}

}  // namespace midgard
