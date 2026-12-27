// Motor das dungeons próprias. Contrato e formato do texto: dungeon_motor.hpp.

#include "dungeon_motor.hpp"

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdarg>
#include <cstdlib>
#include <cstring>
#include <map>
#include <functional>
#include <memory>
#include <queue>
#include <set>
#include <sstream>
#include <vector>

#include <common/malloc.hpp>
#include <common/nullpo.hpp>
#include <common/random.hpp>
#include <common/showmsg.hpp>
#include <common/strlib.hpp>
#include <common/timer.hpp>

#include "../battle.hpp"
#include "../clif.hpp"
#include "../instance.hpp"
#include "../map.hpp"
#include "../mob.hpp"
#include "../path.hpp"
#include "../pc.hpp"
#include "../status.hpp"
#include "../unit.hpp"
#include "dungeon_proprias.hpp"
#include "grupo.hpp"
#include "midgard.hpp"
#include "observatory.hpp"

namespace midgard {
namespace {

constexpr int64 BARRA = 2000000000, MILHAO = 1000000;
constexpr t_tick TIQUE = 200, LEVANTA = 4000, GRACA = 3000, CONTAGEM = 8000, VAZIO = 30000, COROA_CADA = 13000, COROA_FOLGA = 700, FUGIR_ECLIPSE = 7000;
constexpr int32 PCT_AREA = 80;                         // % da vida máxima
constexpr int32 CURA_AJUDA[3] = { 10, 15, 20 };        // milésimos da vida do chefe que cada ajudante devolve, por dificuldade
constexpr int32 COROA_PERTO = 6, COROA_DENTRO = 4, COROA_FORA = 15;   // coroa: o círculo; depois o anel, com o miolo livre
constexpr int32 AJUDA_ALCANCE = 14;                    // o Auto Caça larga o chefe por um ajudante a até tantas células
constexpr int32 AJUDANTE = 30907, AJUDANTE_VIDA = 600;               // milhões

using t_xy = std::array<int16, 2>;
struct Etapa { std::string tipo; std::map<std::string, std::string> p; };
struct Def {
	int32 id = 0, nivel = 1, chefe = 0;
	std::string nome, mapa;
	t_xy entra{}, centro{};
	std::map<std::string, std::string> p;
	std::vector<Etapa> et;
};
std::map<int32, Def> g_defs;

std::vector<std::string> parte(const std::string& t, char c) {
	std::vector<std::string> out;
	std::istringstream in(t);
	for (std::string s; std::getline(in, s, c);)
		out.push_back(s);
	return out;
}
bool numero(const std::string& s) { return !s.empty() && s.size() < 10 && s.find_first_not_of("0123456789") == std::string::npos; }
/// Valor da dificuldade: "a,b,c" ou um só.
int32 val(const std::map<std::string, std::string>& p, const char* k, int32 dif, int32 padrao = 0) {
	const auto it = p.find(k);
	if (it == p.end())
		return padrao;
	const auto v = parte(it->second, ',');
	const std::string& s = v.empty() ? it->second : v[std::min<size_t>(dif, v.size() - 1)];
	return numero(s) ? std::atoi(s.c_str()) : padrao;
}
std::string txt(const std::map<std::string, std::string>& p, const char* k) { const auto it = p.find(k); return it == p.end() ? "" : it->second; }
bool ponto(const std::string& s, char c, t_xy& out, int32* mais = nullptr) {
	const auto v = parte(s, c);
	if (v.size() != (mais != nullptr ? 3 : 2) || !std::all_of(v.begin(), v.end(), numero))
		return false;
	out = { static_cast<int16>(std::atoi(v[0].c_str())), static_cast<int16>(std::atoi(v[1].c_str())) };
	if (mais != nullptr)
		*mais = std::atoi(v[2].c_str());
	return true;
}
std::vector<t_xy> pontos(const std::string& s) {
	std::vector<t_xy> out;
	for (const auto& x : parte(s, ','))
		if (t_xy p; ponto(x, '.', p))
			out.push_back(p);
	return out;
}

/// "" = certo. Confere os números e, com o servidor no ar, que os monstros e o mapa existem.
std::string le(const std::string& texto, Def& d) {
	std::istringstream in(texto);
	for (std::string l; std::getline(in, l);) {
		if (!l.empty() && l.back() == '\r')
			l.pop_back();
		if (l.empty())
			continue;
		const size_t i = l.find('=');
		if (i == std::string::npos)
			return "linha sem '=': " + l;
		if (l.compare(0, i, "etapa") != 0) {
			d.p[l.substr(0, i)] = l.substr(i + 1);
			continue;
		}
		Etapa e;
		for (const auto& x : parte(l.substr(i + 1), ';')) {
			if (e.tipo.empty())
				e.tipo = x;
			else if (const size_t j = x.find('='); j != std::string::npos)
				e.p[x.substr(0, j)] = x.substr(j + 1);
			else
				return "etapa com pedaço sem '=': " + x;
		}
		d.et.push_back(std::move(e));
	}
	d.nome = txt(d.p, "nome");
	d.mapa = txt(d.p, "mapa");
	d.nivel = val(d.p, "nivel", 0, 1);
	d.chefe = val(d.p, "chefe", 0);
	if (d.nome.empty() || !ponto(txt(d.p, "entra"), ',', d.entra) || !ponto(txt(d.p, "centro"), ',', d.centro))
		return "faltam nome, entra ou centro";
	if (mob_db.find(d.chefe) == nullptr)
		return "o chefe " + std::to_string(d.chefe) + " não existe";
	for (int32 k = 0; k < 3; ++k)
		if (val(d.p, "vida", k) <= 0 || val(d.p, "tempo", k) <= 0 || val(d.p, "reacao", k) < 500)
			return "faltam vida, tempo ou reacao";
	const int16 m = map_mapname2mapid(d.mapa.c_str());
	if (m < 0)
		return "o mapa " + d.mapa + " não está no servidor";
	const auto livre = [m](const t_xy& p) { return map_getcell(m, p[0], p[1], CELL_CHKPASS) != 0; };
	if (!livre(d.entra) || !livre(d.centro))
		return "entra ou centro em célula fechada";
	if (d.et.empty())
		return "nenhuma etapa";
	int32 antes = 100;
	for (const Etapa& e : d.et) {
		if (e.tipo == "ondas") {
			const auto p = pontos(txt(e.p, "em"));
			if (val(e.p, "n", 0) <= 0 || val(e.p, "qtd", 0) <= 0 || val(e.p, "vida", 0) <= 0 || mob_db.find(val(e.p, "mob", 0)) == nullptr || p.empty() || !std::all_of(p.begin(), p.end(), livre))
				return "ondas: confira n, mob, qtd, vida e em";
		} else if (e.tipo == "chefe") {
			const int32 ate = val(e.p, "ate", 0, -1);
			if (ate < 0 || ate >= antes)
				return "chefe: ate precisa descer a cada etapa";
			antes = ate;
			for (const auto& u : parte(txt(e.p, "usa"), ','))
				if (u != "brasa" && u != "chuva" && u != "ajudantes" && u != "coroa")
					return "chefe: golpe desconhecido: " + u;
		} else if (e.tipo == "selos") {
			const auto l = parte(txt(e.p, "m"), ',');
			if (l.empty() || val(e.p, "prazo", 0) < 5000 || val(e.p, "vida", 0) <= 0)
				return "selos: confira m, prazo e vida";
			for (const auto& s : l) {
				const size_t a = s.find('@');
				t_xy p;
				if (a == std::string::npos || !numero(s.substr(0, a)) || mob_db.find(std::atoi(s.c_str())) == nullptr || !ponto(s.substr(a + 1), '.', p) || !livre(p))
					return "selos: guardião inválido: " + s;
			}
		} else if (e.tipo == "escudo") {
			t_xy p;
			int32 r = 0;
			if (!ponto(txt(e.p, "segura"), '.', p, &r) || r < 1 || !livre(p) || val(e.p, "prazo", 0) < 8000 || val(e.p, "vida", 0) <= 0)
				return "escudo: confira segura, prazo e vida";
		} else
			return "tipo de etapa desconhecido: " + e.tipo;
	}
	return antes == 0 ? "" : "o chefe não morre: falta uma etapa com ate=0";
}

// ------------------------------------------------------------------ corrida

enum e_papel : uint8 { CHEFE, ONDA, SELO, AJUDA };
enum e_estado : int32 { CHEGANDO, CONTANDO, LUTA, VENCEU, PERDEU };

struct Unid {
	e_papel papel = ONDA;
	int64 vida = 0, max = 1, piso = 0;
	bool imune = false;
	uint32 modo = 0;   ///< o modo dele antes de ser parado
};
struct Area { int32 n; bool segura; int16 x, y, r; t_tick nasceu, estoura; int16 r0 = -1; };   ///< r0: anel, o miolo até r0 fica livre (-1 = círculo cheio)
struct Pessoa {
	std::string nome;
	int32 mortes = 0;
	int64 dano = 0;
	bool morto = false, nosso = false;   ///< nosso: foi o motor que levantou
	t_tick caiu = 0, graca = 0;
};
struct Corrida {
	const Def* d = nullptr;
	int32 dif = 0, inst = 0;
	int16 m = -1;
	uint32 dono = 0;
	uint16 volta = 0;
	int16 vx = 0, vy = 0;
	e_estado st = CHEGANDO;
	int32 et = 0, vidas = 0, onda = 0, seq = 0, aceso = 0;
	t_tick criada = 0, entrou = 0, desde = 0, inicio = 0, fim = 0, vazio = 0, envio = 0;
	t_tick prazo = 0, brasa = 0, ajuda = 0, coroa = 0;   ///< quando vem o próximo de cada golpe
	int32 coroa_fase = 0;   ///< 0 = nenhuma, 1 = o círculo enche (fuja), 2 = o anel enche (volte)
	int16 cx = 0, cy = 0;
	bool saindo = false, dentro = false;
	int32 chefe = 0;
	int64 escudo = 0, escudo_max = 0;
	std::map<int32, Unid> u;
	std::vector<int32> selos;
	std::vector<Area> areas;
	std::map<uint32, Pessoa> gente;
	std::string visto;
};
std::map<int16, std::unique_ptr<Corrida>> g_corridas;   // mapa da instância -> corrida
bool g_timer = false;
t_tick g_teste = 0;   ///< relógio do autoteste (motor_passo); 0 = o do servidor
t_tick relogio() { return g_teste != 0 ? g_teste : gettick(); }

Corrida* corrida(int16 m) {
	if (g_corridas.empty())
		return nullptr;
	const auto it = g_corridas.find(m);
	return it == g_corridas.end() ? nullptr : it->second.get();
}
const Etapa& etapa(const Corrida& c) { return c.d->et[std::min<size_t>(c.et, c.d->et.size() - 1)]; }
int64 vida_chefe(const Corrida& c) { return std::max<int64>(1, val(c.d->p, "vida", c.dif) * MILHAO * std::clamp<int64>(config_int("dungeon", "vida_pct", 100), 1, 10000) / 100); }
mob_data* vivo(int32 gid) {
	mob_data* md = gid != 0 ? map_id2md(gid) : nullptr;
	return md != nullptr && md->prev != nullptr && !status_isdead(*md) ? md : nullptr;
}
int32 junta_pc(block_list* bl, va_list ap) {
	auto* out = va_arg(ap, std::vector<map_session_data*>*);
	if (auto* sd = BL_CAST(BL_PC, bl); sd != nullptr)
		out->push_back(sd);
	return 0;
}
/// Quem está no mapa, com quem tem o client primeiro.
std::vector<map_session_data*> dentro(const Corrida& c) {
	std::vector<map_session_data*> v;
	map_foreachinmap(junta_pc, c.m, BL_PC, &v);
	std::stable_sort(v.begin(), v.end(), [](const auto* a, const auto* b) { return (a->fd > 0) > (b->fd > 0); });
	return v;
}
std::string jtxt(const std::string& s) {
	std::string o;
	for (const char ch : s) {
		if (ch == '"' || ch == '\\')
			o += '\\';
		if (static_cast<unsigned char>(ch) >= 0x20)
			o += ch;
	}
	return "\"" + o + "\"";
}
void avisa(const Corrida& c, const std::string& json) {
	const std::string l = "@@event dungeon " + json;
	for (map_session_data* sd : dentro(c))
		if (sd->fd > 0)
			clif_displaymessage(sd->fd, l.c_str());
}
void manda_areas(const Corrida& c, t_tick now) {
	std::string l;
	for (const Area& a : c.areas)
		l += (l.empty() ? "[" : ",[") + std::to_string(a.n) + "," + (a.segura ? "1" : "0") + "," + std::to_string(a.x) + "," + std::to_string(a.y) + "," + std::to_string(a.r) + ","
			+ std::to_string(a.estoura - a.nasceu) + "," + std::to_string(std::max<t_tick>(0, a.estoura - now)) + "," + std::to_string(a.r0) + "]";
	avisa(c, "{\"k\":\"area\",\"l\":[" + l + "]}");
}

// ---- monstros

status_data& base(mob_data& md) {   // sem base_status próprio, um debuff recalcularia tudo do banco (como no treino.cpp)
	if (md.base_status == nullptr) {
		md.base_status = static_cast<status_data*>(aCalloc(1, sizeof(status_data)));
		memcpy(md.base_status, &md.db->status, sizeof(status_data));
	}
	return *md.base_status;
}
void modo(mob_data& md, uint32 v) { base(md).mode = md.status.mode = static_cast<e_mode>(v); }
int32 nasce(Corrida& c, int32 mob, t_xy p, int64 vida, e_papel papel) {
	if (papel == ONDA || papel == AJUDA)
		for (int32 n = 0; n < 12; ++n) {
			const int16 x = static_cast<int16>(p[0] + rnd() % 5 - 2), y = static_cast<int16>(p[1] + rnd() % 5 - 2);
			if (map_getcell(c.m, x, y, CELL_CHKPASS)) {
				p = { x, y };
				break;
			}
		}
	mob_data* md = mob_once_spawn_sub(nullptr, c.m, p[0], p[1], "--ja--", mob, "", 0, AI_NONE);
	if (md == nullptr)
		return 0;
	mob_spawn(md);
	const uint32 barra = static_cast<uint32>(std::clamp<int64>(vida, 1, BARRA));
	status_data& b = base(*md);
	b.hp = b.max_hp = barra;
	status_set_maxhp(md, barra, 0);
	status_set_hp(md, barra, 0);
	unit_setdir(md, DIR_SOUTH);
	Unid u;
	u.papel = papel;
	u.vida = u.max = std::max<int64>(1, vida);
	u.modo = b.mode;
	c.u[md->id] = u;
	return md->id;
}
void tira(Corrida& c, int32 gid) {
	c.u.erase(gid);   // antes do status_kill: o golpe não pode passar pelo motor
	if (mob_data* md = vivo(gid); md != nullptr) {
		md->state.npc_killmonster = 1;
		status_kill(md);
	}
}
void tira_papel(Corrida& c, e_papel papel) {
	std::vector<int32> l;
	for (const auto& [gid, u] : c.u)
		if (u.papel == papel)
			l.push_back(gid);
	for (const int32 gid : l)
		tira(c, gid);
}
int32 vivos(const Corrida& c, e_papel papel) {
	return static_cast<int32>(std::count_if(c.u.begin(), c.u.end(), [papel](const auto& x) { return x.second.papel == papel && vivo(x.first) != nullptr; }));
}
/// Chefe parado no centro (selos e eclipse) ou solto.
void para_chefe(Corrida& c, bool parado) {
	mob_data* md = vivo(c.chefe);
	const auto it = c.u.find(c.chefe);
	if (md == nullptr || it == c.u.end())
		return;
	if (parado) {
		unit_stop_attack(md);
		unit_stop_walking(md, USW_FIXPOS);
		modo(*md, it->second.modo & ~(MD_CANMOVE | MD_CANATTACK | MD_AGGRESSIVE));
		unit_warp(md, c.m, c.d->centro[0], c.d->centro[1], CLR_TELEPORT);
	} else
		modo(*md, it->second.modo);
}

// ---- pessoas

void fere(Corrida& c, map_session_data& sd, int32 pct, t_tick now) {
	if (pc_isdead(&sd))
		return;
	if (const auto it = c.gente.find(sd.status.char_id); it != c.gente.end() && now < it->second.graca)
		return;
	const int64 max = sd.battle_status.max_hp, mult = pct >= 100 ? 100 : std::clamp<int64>(config_int("dungeon", "dano_pct", 100), 1, 1000);
	const int64 dano = std::max<int64>(1, pct >= 100 ? max : max * pct / 100 * mult / 100);
	mob_data* md = vivo(c.chefe);
	block_list* de = md != nullptr ? static_cast<block_list*>(md) : static_cast<block_list*>(&sd);
	clif_damage(*de, sd, now, 0, 0, dano, 1, DMG_ENDURE, 0, false);
	status_fix_damage(md, &sd, dano, 0, 0);
}
bool cobre(const Area& a, int32 x, int32 y) { const int32 dx = x - a.x, dy = y - a.y, d = dx * dx + dy * dy; return d <= a.r * a.r + a.r && (a.r0 < 0 || d > a.r0 * a.r0 + a.r0); }
void area(Corrida& c, bool segura, int32 x, int32 y, int32 r, t_tick now, t_tick ms, int32 r0 = -1) {
	c.areas.push_back({ ++c.seq, segura, static_cast<int16>(x), static_cast<int16>(y), static_cast<int16>(r), now, now + ms, static_cast<int16>(r0) });
}
map_session_data* alvo_vivo(const Corrida& c) {
	auto v = dentro(c);
	v.erase(std::remove_if(v.begin(), v.end(), [](map_session_data* s) { return pc_isdead(s); }), v.end());
	return v.empty() ? nullptr : v[rnd() % v.size()];
}

void acaba(Corrida& c, bool ok, const char* por, t_tick now);

/// Quem caiu levanta em 4 s e gasta um do grupo. Levantar por skill ou item gasta igual; sem nenhum, cai de novo.
void cuida_mortos(Corrida& c, t_tick now) {
	bool todos = true;
	const auto v = dentro(c);
	for (map_session_data* sd : v) {
		Pessoa& p = c.gente[sd->status.char_id];
		p.nome = sd->status.name;
		if (pc_isdead(sd)) {
			if (!p.morto) {
				p.morto = true;
				p.caiu = now;
				++p.mortes;
			} else if (c.vidas > 0 && DIFF_TICK(now, p.caiu) >= LEVANTA) {
				p.graca = now + GRACA;
				if (status_revive(sd, 80, 80, 0) != 0) {
					clif_skill_nodamage(sd, *sd, ALL_RESURRECTION, 4);
					--c.vidas;
					p.morto = false;
				}
			}
		} else if (p.morto) {
			p.morto = false;
			if (c.vidas > 0) {
				--c.vidas;
				p.graca = now + GRACA;
			} else {
				status_kill(sd);
				p.morto = true;
			}
		}
		todos = todos && pc_isdead(sd);
	}
	if (!v.empty() && todos && c.vidas <= 0)
		acaba(c, false, "O grupo caiu e não há mais quem levante.", now);
}

// ---- etapas

void solta_onda(Corrida& c, const Etapa& e, t_tick now) {
	const auto em = pontos(txt(e.p, "em"));
	const int32 mob = val(e.p, "mob", c.dif), n = val(e.p, "qtd", c.dif);
	for (int32 i = 0; i < n; ++i)
		nasce(c, mob, em[i % em.size()], val(e.p, "vida", c.dif) * MILHAO, ONDA);
	++c.onda;
	c.prazo = now;
}
void solta_selos(Corrida& c, const Etapa& e, t_tick now) {
	tira_papel(c, SELO);
	c.selos.clear();
	c.aceso = 0;
	for (const auto& s : parte(txt(e.p, "m"), ',')) {
		t_xy p;
		ponto(s.substr(s.find('@') + 1), '.', p);
		if (const int32 gid = nasce(c, std::atoi(s.c_str()), p, vida_chefe(c) / 1000 * val(e.p, "vida", c.dif), SELO); gid != 0) {
			mob_data* md = map_id2md(gid);
			modo(*md, c.u[gid].modo & ~MD_CANMOVE);
			c.selos.push_back(gid);
		}
	}
	if (c.dif > 0)   // Difícil e Pesadelo: ordem sorteada
		for (size_t i = c.selos.size(); i > 1; --i)
			std::swap(c.selos[i - 1], c.selos[rnd() % i]);
	c.prazo = now + val(e.p, "prazo", c.dif);
}
void comeca(Corrida& c, t_tick now) {
	const Etapa& e = etapa(c);
	c.desde = now;
	c.prazo = 0;
	c.areas.clear();
	c.coroa = 0;
	c.coroa_fase = 0;
	c.escudo = c.escudo_max = 0;
	if (const std::string f = txt(e.p, "fala"); !f.empty())
		if (const auto mob = mob_db.find(c.d->chefe); mob != nullptr)
			avisa(c, "{\"k\":\"fala\",\"q\":" + jtxt(mob->jname) + ",\"t\":" + jtxt(f) + "}");
	if (e.tipo == "ondas") {
		c.onda = 0;
		solta_onda(c, e, now);
	} else if (e.tipo == "chefe") {
		if (vivo(c.chefe) == nullptr)
			c.chefe = nasce(c, c.d->chefe, c.d->centro, vida_chefe(c), CHEFE);
		Unid& u = c.u[c.chefe];
		u.piso = u.max / 100 * val(e.p, "ate", c.dif);
		para_chefe(c, false);
		c.brasa = now + 3000;
		c.ajuda = now + 9000;
		if (txt(e.p, "usa").find("coroa") != std::string::npos)
			c.coroa = now + 8000;
	} else if (e.tipo == "selos") {
		para_chefe(c, true);
		solta_selos(c, e, now);
	} else if (e.tipo == "escudo") {
		para_chefe(c, true);
		c.escudo = c.escudo_max = std::max<int64>(1, vida_chefe(c) / 1000 * val(e.p, "vida", c.dif));
		c.prazo = now + val(e.p, "prazo", c.dif);
		t_xy p;
		int32 r = 0;
		ponto(txt(e.p, "segura"), '.', p, &r);
		area(c, true, p[0], p[1], r, now, val(e.p, "prazo", c.dif));
	}
	manda_areas(c, now);
}
void golpes(Corrida& c, const Etapa& e, t_tick now) {
	const std::string usa = txt(e.p, "usa");
	const auto tem = [&usa](const char* g) { return usa.find(g) != std::string::npos; };
	const t_tick enche = val(c.d->p, "reacao", c.dif, 2000);
	if ((tem("brasa") || tem("chuva")) && now >= c.brasa) {
		const int32 n = tem("chuva") ? 3 + c.dif : 1 + c.dif;
		std::set<int32> usados;
		for (int32 i = 0; i < n; ++i)
			if (const map_session_data* sd = alvo_vivo(c); sd != nullptr) {
				// a 1ª em cima de alguém; as seguintes em quem ainda não foi mirado, ou por perto
				const bool perto = !usados.insert(sd->id).second;
				area(c, false, sd->x + (perto ? rnd() % 13 - 6 : 0), sd->y + (perto ? rnd() % 13 - 6 : 0), 3, now + i * (c.dif > 0 ? 350 : 0), enche);
			}
		c.brasa = now + enche + (tem("chuva") ? 3200 : 4200) - c.dif * 500;
		manda_areas(c, now);
	}
	if (tem("ajudantes") && now >= c.ajuda) {
		const t_xy& o = c.d->centro;
		const t_xy cantos[4] = { { static_cast<int16>(o[0] - 18), static_cast<int16>(o[1] + 18) }, { static_cast<int16>(o[0] + 18), static_cast<int16>(o[1] + 18) },
			{ static_cast<int16>(o[0] - 18), static_cast<int16>(o[1] - 18) }, { static_cast<int16>(o[0] + 18), static_cast<int16>(o[1] - 18) } };
		for (int32 i = 0; i < 2 + c.dif; ++i)
			if (const int32 gid = nasce(c, AJUDANTE, cantos[rnd() % 4], AJUDANTE_VIDA * MILHAO * (2 + c.dif) / 2, AJUDA); gid != 0)
				modo(*map_id2md(gid), c.u[gid].modo & ~(MD_AGGRESSIVE | MD_CANATTACK));
		c.ajuda = now + 18000;
	}
	// ajudante corre até o chefe; encostou, cura parte da vida e some. A cura não passa do começo da etapa.
	mob_data* chefe = vivo(c.chefe);
	if (chefe != nullptr) {
		std::vector<int32> chegou;
		for (const auto& [gid, u] : c.u)
			if (u.papel == AJUDA)
				if (mob_data* md = vivo(gid); md != nullptr) {
					if (distance_bl(md, chefe) <= 2)
						chegou.push_back(gid);
					else if (md->ud.walktimer == INVALID_TIMER)
						unit_walktobl(md, chefe, 1, 0);
				}
		for (const int32 gid : chegou) {
			tira(c, gid);
			Unid& u = c.u[c.chefe];
			int64 teto = u.max;
			for (int32 i = 0; i < c.et; ++i)
				if (c.d->et[i].tipo == "chefe")
					teto = u.max / 100 * val(c.d->et[i].p, "ate", c.dif);
			u.vida = std::min(teto, u.vida + u.max / 1000 * CURA_AJUDA[c.dif]);
			status_set_hp(chefe, static_cast<uint32>(std::clamp<int64>(static_cast<int64>(static_cast<double>(u.vida) / u.max * chefe->status.max_hp), 1, chefe->status.max_hp)), 0);
			clif_skill_nodamage(chefe, *chefe, AL_HEAL, static_cast<int32>(std::min<int64>(INT32_MAX, u.max / 1000 * CURA_AJUDA[c.dif])));
		}
	}
	// Coroa de fogo: um círculo cheio em volta dele e, quando explode, o anel em volta do mesmo lugar. Sair e voltar.
	if (c.coroa != 0 && now >= c.coroa && chefe != nullptr && (c.coroa_fase != 0 || c.areas.empty())) {   // nunca começa com outra área no chão
		const t_tick dura = enche + COROA_FOLGA;
		if (c.coroa_fase == 0) {
			c.cx = chefe->x;
			c.cy = chefe->y;
			area(c, false, c.cx, c.cy, COROA_PERTO, now, dura);
			c.coroa_fase = 1;
			c.coroa = now + dura;
			c.brasa = std::max(c.brasa, now + 2 * dura + 800);   // sem brasa por cima: a saída tem de existir
		} else if (c.coroa_fase == 1) {
			area(c, false, c.cx, c.cy, COROA_FORA, now, dura, COROA_DENTRO);
			c.coroa_fase = 2;
			c.coroa = now + dura;
		} else {
			c.coroa_fase = 0;
			c.coroa = now + COROA_CADA;
			return;
		}
		manda_areas(c, now);
	}
}
/// true = a etapa acabou.
bool anda(Corrida& c, t_tick now) {
	const Etapa& e = etapa(c);
	if (e.tipo == "ondas") {
		const bool limpo = vivos(c, ONDA) == 0;
		if (c.onda < val(e.p, "n", c.dif)) {
			if (limpo || DIFF_TICK(now, c.prazo) >= 45000)
				solta_onda(c, e, now);
			return false;
		}
		return limpo;
	}
	if (e.tipo == "chefe") {
		golpes(c, e, now);
		const auto it = c.u.find(c.chefe);
		if (it == c.u.end())
			return true;
		if (it->second.vida <= 0) {
			if (mob_data* md = vivo(c.chefe); md != nullptr)   // o golpe final não podia matar (veneno): termina aqui
				tira(c, md->id);
			return true;
		}
		return it->second.vida <= it->second.piso;
	}
	if (e.tipo == "selos") {
		while (c.aceso < static_cast<int32>(c.selos.size()) && vivo(c.selos[c.aceso]) == nullptr)
			++c.aceso;
		if (c.aceso >= static_cast<int32>(c.selos.size()))
			return true;
		if (now >= c.prazo) {   // a sala explode e os guardiões voltam
			for (map_session_data* sd : dentro(c))
				fere(c, *sd, 100, now);
			solta_selos(c, e, now);
		}
		return false;
	}
	return c.escudo <= 0 || now >= c.prazo;   // escudo: o golpe da área segura sai no estoura()
}
void estoura(Corrida& c, t_tick now) {
	bool mudou = false;
	for (size_t i = 0; i < c.areas.size();) {
		const Area a = c.areas[i];
		if (now < a.estoura) {
			++i;
			continue;
		}
		c.areas.erase(c.areas.begin() + static_cast<std::ptrdiff_t>(i));
		mudou = true;
		if (a.segura && c.escudo <= 0)
			continue;
		for (map_session_data* sd : dentro(c))
			if (cobre(a, sd->x, sd->y) != a.segura)
				fere(c, *sd, a.segura ? 100 : PCT_AREA, now);
	}
	if (mudou)
		manda_areas(c, now);
}
void limpa(Corrida& c) {
	std::vector<int32> l;
	for (const auto& [gid, u] : c.u)
		l.push_back(gid);
	for (const int32 gid : l)
		tira(c, gid);
	c.areas.clear();
	c.selos.clear();
	c.chefe = 0;
	c.coroa = 0;
	c.coroa_fase = 0;
	c.escudo = c.escudo_max = 0;
}
void acaba(Corrida& c, bool ok, const char* por, t_tick now) {
	if (c.st != LUTA)
		return;
	c.st = ok ? VENCEU : PERDEU;
	c.fim = now;
	limpa(c);
	manda_areas(c, now);
	std::string g;
	int32 mortes = 0;
	for (const auto& [cid, p] : c.gente) {
		mortes += p.mortes;
		g += (g.empty() ? "[" : ",[") + jtxt(p.nome) + "," + std::to_string(p.mortes) + "," + std::to_string(p.dano) + "]";
	}
	avisa(c, std::string("{\"k\":\"fim\",\"ok\":") + (ok ? "1" : "0") + ",\"por\":" + jtxt(por) + ",\"id\":" + std::to_string(c.d->id) + ",\"d\":" + std::to_string(c.dif) + ",\"e\":" + std::to_string(c.et)
		+ ",\"ms\":" + std::to_string(now - c.inicio) + ",\"mortes\":" + std::to_string(mortes) + ",\"g\":[" + g + "]}");
	ShowInfo("Midgard dungeon: %s %d %s em %d s, %d morte(s).\n", c.d->nome.c_str(), c.dif, ok ? "vencida" : "perdida", static_cast<int32>((now - c.inicio) / 1000), mortes);
}

std::string estado(const Corrida& c, t_tick now) {
	const auto u = c.u.find(c.chefe);
	const bool ch = u != c.u.end() && c.chefe != 0;
	const auto mil = [](int64 a, int64 b) { return std::to_string(b > 0 ? static_cast<int64>(std::ceil(static_cast<double>(std::max<int64>(0, a)) * 1000 / b)) : 0); };
	const Etapa& e = etapa(c);
	int32 feito = 0, total = 0;
	if (e.tipo == "ondas") {
		const int32 q = val(e.p, "qtd", c.dif);
		total = q * val(e.p, "n", c.dif);
		feito = c.st == LUTA ? std::max(0, q * c.onda - vivos(c, ONDA)) : 0;
	} else if (e.tipo == "selos") {
		total = static_cast<int32>(c.selos.size());
		feito = c.aceso;
	}
	std::string marcas;   // quem precisa ser derrubado agora: o guardião aceso ou os ajudantes
	if (e.tipo == "selos" && c.aceso < static_cast<int32>(c.selos.size()))
		marcas = std::to_string(c.selos[c.aceso]);
	for (const auto& [gid, x] : c.u)
		if (x.papel == AJUDA && vivo(gid) != nullptr)
			marcas += (marcas.empty() ? "" : ",") + std::to_string(gid);
	std::string g;
	for (map_session_data* sd : dentro(c))
		g += (g.empty() ? "[" : ",[") + jtxt(sd->status.name) + "," + std::to_string(sd->battle_status.max_hp > 0 ? static_cast<int64>(sd->battle_status.hp) * 100 / sd->battle_status.max_hp : 0) + "," + (pc_isdead(sd) ? "1" : "0") + "]";
	const bool luta = c.st == LUTA;
	const int64 corre = luta ? now - c.inicio : c.st == CONTANDO ? std::max<t_tick>(0, c.entrou + CONTAGEM - now) : c.fim - c.inicio;
	return "{\"k\":\"luta\",\"id\":" + std::to_string(c.d->id) + ",\"d\":" + std::to_string(c.dif) + ",\"st\":" + std::to_string(c.st) + ",\"e\":" + std::to_string(c.et) + ",\"s\":" + std::to_string((corre + 999) / 1000)
		+ ",\"lim\":" + std::to_string(luta ? std::max<int64>(0, val(c.d->p, "tempo", c.dif) - corre / 1000) : 0) + ",\"v\":" + std::to_string(c.vidas) + ",\"hp\":" + (ch ? mil(u->second.vida, u->second.max) : "-1")
		+ ",\"piso\":" + (ch ? mil(u->second.piso, u->second.max) : "0") + ",\"x\":[" + std::to_string(feito) + "," + std::to_string(total) + "],\"pz\":"
		+ std::to_string(luta && (e.tipo == "selos" || e.tipo == "escudo") ? std::max<t_tick>(0, c.prazo - now) : 0) + ",\"esc\":" + mil(c.escudo, c.escudo_max)
		+ ",\"co\":" + std::to_string(luta ? c.coroa_fase : 0) + ",\"mk\":[" + marcas + "],\"g\":[" + g + "]}";
}

/// Uma passada. false = a corrida acabou e sai da lista.
bool passo(Corrida& c, t_tick now) {
	const auto v = dentro(c);
	map_session_data* com = !v.empty() && v.front()->fd > 0 ? v.front() : nullptr;
	if (c.saindo || instances.find(c.inst) == instances.end())
		return !v.empty() && DIFF_TICK(now, c.vazio) < VAZIO && instances.find(c.inst) != instances.end();
	if (com != nullptr) {
		c.vazio = now;
		c.dono = com->status.char_id;
	} else if (DIFF_TICK(now, c.vazio) >= VAZIO)
		return false;   // ninguém com client há 30 s (caiu, saiu ou o carregamento não terminou)
	if (c.st == CHEGANDO) {
		if (com == nullptr || com->state.warping || com->state.connect_new)
			return true;
		grupo_chamar(*com);
		c.st = CONTANDO;
		c.entrou = now;
	}
	if (c.st == CONTANDO && DIFF_TICK(now, c.entrou) >= CONTAGEM) {
		c.st = LUTA;
		c.inicio = now;
		c.et = 0;
		c.vidas = val(c.d->p, "reviver", c.dif);
		c.gente.clear();
		comeca(c, now);
	}
	if (c.st == LUTA) {
		cuida_mortos(c, now);
		if (c.st == LUTA)
			estoura(c, now);
		if (c.st == LUTA && now - c.inicio >= val(c.d->p, "tempo", c.dif) * 1000)
			acaba(c, false, "O tempo acabou.", now);
		if (c.st == LUTA && anda(c, now)) {
			tira_papel(c, AJUDA);
			tira_papel(c, SELO);
			ShowInfo("Midgard dungeon: %s %d, etapa %d em %d s.\n", c.d->nome.c_str(), c.dif, c.et + 1, static_cast<int32>((now - c.desde) / 1000));   // para acertar os números
			if (++c.et >= static_cast<int32>(c.d->et.size())) {
				--c.et;
				acaba(c, true, "", now);
			} else
				comeca(c, now);
		}
	} else if (c.st == VENCEU || c.st == PERDEU)
		for (map_session_data* sd : v)   // acabou: todo mundo de pé, sem contar
			if (pc_isdead(sd) && DIFF_TICK(now, c.fim) >= 1500)
				status_revive(sd, 100, 100, 0);
	if (DIFF_TICK(now, c.envio) >= 400) {
		c.envio = now;
		if (std::string e = estado(c, now); e != c.visto) {
			avisa(c, e);
			c.visto = std::move(e);
		}
	}
	return true;
}
void desfaz(int16 m) {
	const auto it = g_corridas.find(m);
	if (it == g_corridas.end())
		return;
	limpa(*it->second);
	const int32 inst = it->second->inst;
	// quem jogava saiu (morreu e voltou para a cidade): os sem client vão até ele. Só o instance_destroy os deixaria sem mapa.
	if (map_session_data* dono = map_charid2sd(it->second->dono); dono != nullptr && dono->fd > 0 && dono->prev != nullptr && dono->m != m && !dentro(*it->second).empty())
		grupo_chamar(*dono);
	g_corridas.erase(it);
	if (instances.find(inst) != instances.end())
		instance_destroy(inst);
}
TIMER_FUNC(motor_timer) {
	if (g_corridas.empty())
		return 0;
	std::vector<int16> fora;
	for (const auto& [m, c] : g_corridas)
		if (!passo(*c, tick))
			fora.push_back(m);
	for (const int16 m : fora)
		desfaz(m);
	return 0;
}

// ---- entrar e sair

std::string abre(map_session_data& sd, const Def& d, int32 dif, Corrida*& out) {
	const int16 b = map_mapname2mapid(d.mapa.c_str());
	const int32 inst = b >= 0 ? instance_create(sd.status.char_id, d.nome.c_str(), IM_NONE) : 0;
	if (inst <= 0)
		return "Não foi possível abrir a dungeon.";
	int16 m = instance_mapid(b, inst);
	if (m < 0 && instance_addmap(inst) > 0)
		m = instance_mapid(b, inst);
	if (m < 0) {
		instance_destroy(inst);
		return "O servidor está sem vaga para mais um mapa.";
	}
	map_getmapdata(m)->initMapFlags();   // como no Campo de Treino: o mapa da instância nasce sem a tabela de flags
	for (const e_mapflag f : { MF_NOBASEEXP, MF_NOJOBEXP, MF_NOMOBLOOT, MF_NOMVPLOOT, MF_NOPENALTY, MF_NOMEMO, MF_NOBRANCH, MF_NOTELEPORT, MF_NORETURN, MF_NOICEWALL, MF_NOWARPTO })
		map_setmapflag(m, f, true);
	auto c = std::make_unique<Corrida>();
	c->d = &d;
	c->dif = dif;
	c->inst = inst;
	c->m = m;
	c->dono = sd.status.char_id;
	c->volta = sd.mapindex;
	c->vx = sd.x;
	c->vy = sd.y;
	c->criada = c->vazio = gettick();
	c->vidas = val(d.p, "reviver", dif);
	out = c.get();
	g_corridas[m] = std::move(c);
	return "";
}
std::string entrar(int32 fd, const std::string& req, map_session_data& sd, const std::string& resto) {
	std::istringstream in(resto);
	int32 id = 0, dif = 0;
	in >> id >> dif;
	const auto d = g_defs.find(id);
	if (in.fail() || d == g_defs.end() || dif < 0 || dif > 2)
		return "err|Essa dungeon não existe neste servidor.";
	if (pc_isdead(&sd) || pc_cant_act(&sd))
		return "err|Feche loja, troca ou conversa com NPC antes de entrar.";
	if (corrida(sd.m) != nullptr)
		return "err|Você já está numa dungeon.";
	if (const map_data* md = map_getmapdata(sd.m); md == nullptr || md->instance_id > 0)
		return "err|Saia da instância atual antes.";
	for (const map_session_data* s : grupo_membros(sd))
		if (static_cast<int32>(s->status.base_level) < d->second.nivel)
			return "err|" + std::string(s->status.name) + " precisa do nível " + std::to_string(d->second.nivel) + ".";
	Corrida* c = nullptr;
	if (const std::string por = abre(sd, d->second, dif, c); !por.empty())
		return "err|" + por;
	union u_mapflag_args back = {};   // desconectar aqui dentro: volta para onde estava (o mapa da cópia não existe no client)
	back.nosave.map = c->volta;
	back.nosave.x = c->vx;
	back.nosave.y = c->vy;
	map_setmapflag_sub(c->m, MF_NOSAVE, true, &back);
	ui_reply(fd, req.c_str(), "ok|1");
	if (instance_enter(&sd, c->inst, d->second.nome.c_str(), d->second.entra[0], d->second.entra[1]) != IE_OK) {
		clif_displaymessage(fd, "Dungeons: não foi possível entrar.");
		desfaz(c->m);
	}
	return "";
}
/// Volta para onde o grupo estava; os sem client são trazidos quando quem tem o client terminar de carregar.
TIMER_FUNC(motor_saida_timer) {
	map_session_data* sd = map_charid2sd(id);
	if (sd == nullptr || sd->fd <= 0)
		return 0;
	if (sd->prev == nullptr || sd->state.warping) {
		if (data < 50)
			add_timer(tick + 300, motor_saida_timer, id, data + 1);
		return 0;
	}
	if (corrida(sd->m) == nullptr)
		grupo_chamar(*sd);
	return 0;
}
std::string sair(int32 fd, const std::string& req, map_session_data& sd) {
	Corrida* c = corrida(sd.m);
	if (c == nullptr)
		return "err|Você não está numa dungeon.";
	for (map_session_data* s : dentro(*c))   // ninguém sai caído: o grupo não busca membro morto
		if (pc_isdead(s))
			status_revive(s, 100, 100, 0);
	limpa(*c);
	c->saindo = true;
	c->vazio = gettick();
	avisa(*c, "{\"k\":\"saiu\"}");
	ui_reply(fd, req.c_str(), "ok|1");
	if (pc_setpos(&sd, c->volta, c->vx, c->vy, CLR_TELEPORT) != SETPOS_OK)
		pc_setpos(&sd, mapindex_name2id(sd.status.save_point.map), sd.status.save_point.x, sd.status.save_point.y, CLR_TELEPORT);
	add_timer(gettick() + 500, motor_saida_timer, static_cast<int32>(sd.status.char_id), 0);
	return "";
}
std::string repetir(map_session_data& sd) {
	Corrida* c = corrida(sd.m);
	if (c == nullptr || c->saindo)
		return "err|Você não está numa dungeon.";
	if (c->st == CHEGANDO || c->st == CONTANDO)
		return "err|A luta já vai começar.";
	limpa(*c);
	const t_tick now = gettick();
	manda_areas(*c, now);
	for (map_session_data* s : dentro(*c)) {
		if (pc_isdead(s))
			status_revive(s, 100, 100, 0);
		status_percent_heal(s, 100, 100);
	}
	unit_warp(&sd, c->m, c->d->entra[0], c->d->entra[1], CLR_TELEPORT);
	c->et = 0;
	c->vidas = val(c->d->p, "reviver", c->dif);
	c->gente.clear();
	c->st = CHEGANDO;   // chama o grupo e conta de novo
	return "ok|1";
}
std::string nossas(map_session_data& sd) {
	const auto trio = [](const Def& d, const char* k) { return "[" + std::to_string(val(d.p, k, 0)) + "," + std::to_string(val(d.p, k, 1)) + "," + std::to_string(val(d.p, k, 2)) + "]"; };
	std::string l, g;
	for (const auto& [id, d] : g_defs)
		l += (l.empty() ? "[" : ",[") + std::to_string(id) + "," + jtxt(d.nome) + "," + jtxt(d.mapa) + "," + std::to_string(d.nivel) + "," + std::to_string(d.et.size()) + "," + trio(d, "vida") + "," + trio(d, "reviver") + "," + trio(d, "tempo") + "]";
	for (const map_session_data* s : grupo_membros(sd))
		g += (g.empty() ? "[" : ",[") + jtxt(s->status.name) + "," + std::to_string(s->status.base_level) + "]";
	const Corrida* c = corrida(sd.m);
	return "ok|{\"l\":[" + l + "],\"g\":[" + g + "],\"in\":" + std::to_string(c != nullptr && !c->saindo ? c->d->id : 0) + "}";
}

/// Perigo na célula que o bot já "viu": área comum depois do atraso; eclipse, só no fim do prazo.
bool perigo(const Corrida& c, int32 x, int32 y, t_tick now, t_tick atraso) {
	for (const Area& a : c.areas)
		if (a.segura ? a.estoura - now <= FUGIR_ECLIPSE && !cobre(a, x, y) : now >= a.nasceu + atraso && cobre(a, x, y))
			return true;
	return false;
}

/// O caminho, a partir do passo `i`, pisa numa área que já está no chão?
bool pisa(const Corrida& c, const walkpath_data& w, int32 i, int32 x, int32 y, t_tick now) {
	for (; i < w.path_len; ++i) {
		x += dirx[w.path[i]];
		y += diry[w.path[i]];
		if (perigo(c, x, y, now, 0))
			return true;
	}
	return false;
}
/// De x,y um jogador acerta `p`? Mesma regra do battle_check_range.
bool alcanca(int16 m, int32 x, int32 y, const t_xy& p, int32 alcance) {
	const int32 d = std::max(std::abs(x - p[0]), std::abs(y - p[1]));
	return check_distance_client(x - p[0], y - p[1], alcance) && (d < 2 || (d <= AREA_SIZE && path_search_long(nullptr, m, static_cast<int16>(x), static_cast<int16>(y), p[0], p[1], CELL_CHKWALL)));
}

/// Menor caminho em volta do personagem (8 direções, sem cortar quina, como o do servidor).
/// Fugindo, pisa em área para sair dela: a saída mais perto, ou outra um pouco adiante de onde ainda alcança o alvo, se der tempo.
/// Senão, nunca pisa em área: a primeira célula de onde alcança `alvo`.
bool busca(const Corrida& c, const map_session_data& sd, const t_xy& alvo, int32 alcance, bool fuga, t_tick now, t_tick atraso, t_caminho& cam) {
	constexpr int32 DESVIO = 60;   // até 6 células a mais para sair do lado certo
	cam.clear();
	if (!fuga && perigo(c, sd.x, sd.y, now, 0))
		return false;
	const int32 raio = fuga && c.escudo_max > 0 ? 45 : 24, lado = raio * 2 + 1;
	t_tick resta = INT32_MAX;
	for (const Area& a : c.areas)
		if (a.segura != cobre(a, sd.x, sd.y))
			resta = std::min(resta, a.estoura - now);
	std::vector<int32> custo(static_cast<size_t>(lado) * lado, INT32_MAX), de(custo.size(), -1);
	std::priority_queue<std::pair<int32, int32>, std::vector<std::pair<int32, int32>>, std::greater<>> fila;
	const auto passa = [&](int32 i, int32 j) { return map_getcell(sd.m, static_cast<int16>(sd.x + i - raio), static_cast<int16>(sd.y + j - raio), CELL_CHKPASS) != 0; };
	const int32 aqui = raio * lado + raio;
	custo[aqui] = 0;
	fila.push({ 0, aqui });
	int32 fim = -1, fim_custo = 0;
	while (!fila.empty()) {
		const auto [k, n] = fila.top();
		fila.pop();
		if (k > custo[n])
			continue;
		if (fim >= 0 && k > fim_custo + DESVIO)
			break;
		const int32 i = n % lado, j = n / lado, x = sd.x + i - raio, y = sd.y + j - raio;
		if (n != aqui && (!fuga || !perigo(c, x, y, now, atraso))) {
			const bool acerta = alvo[0] >= 0 && alcanca(sd.m, x, y, alvo, alcance);
			if (acerta && (fim < 0 || static_cast<t_tick>(k) * sd.battle_status.speed / 10 + 500 <= resta)) {
				fim = n;
				break;
			}
			if (fuga && fim < 0) {
				fim = n;
				fim_custo = k;
				if (alvo[0] < 0)
					break;
			}
		}
		for (int32 d = 0; d < 8; ++d) {
			const int32 a = i + dirx[d], b = j + diry[d];
			if (a < 0 || b < 0 || a >= lado || b >= lado || !passa(a, b) || (dirx[d] != 0 && diry[d] != 0 && (!passa(a, j) || !passa(i, b))))
				continue;
			if (!fuga && perigo(c, sd.x + a - raio, sd.y + b - raio, now, 0))
				continue;
			const int32 o = b * lado + a, v = k + (dirx[d] != 0 && diry[d] != 0 ? 14 : 10);
			if (v < custo[o]) {
				custo[o] = v;
				de[o] = n;
				fila.push({ v, o });
			}
		}
	}
	for (int32 n = fim; n >= 0 && n != aqui; n = de[n])
		cam.emplace_back(static_cast<int16>(sd.x + n % lado - raio), static_cast<int16>(sd.y + n / lado - raio));
	std::reverse(cam.begin(), cam.end());
	return fim >= 0;
}

}  // namespace

void motor_init() {
	g_defs.clear();
	for (const auto& s : DUNGEON_PROPRIAS) {
		Def d;
		d.id = s.id;
		if (const std::string por = le(s.texto, d); !por.empty()) {
			ShowError("Midgard dungeon %d desligada: %s.\n", s.id, por.c_str());
			continue;
		}
		auto db = std::make_shared<s_instance_db>();   // como no treino.cpp
		db->id = s.id;
		db->name = d.nome;
		db->limit = 7200;
		db->timeout = 300;
		db->nonpc = true;
		db->nomapflag = true;
		db->destroyable = false;
		db->infinite_limit = true;
		db->infinite_timeout = false;
		db->enter.map = map_mapname2mapid(d.mapa.c_str());
		db->enter.x = d.entra[0];
		db->enter.y = d.entra[1];
		instance_db.put(s.id, db);
		g_defs[s.id] = std::move(d);
	}
	if (!g_timer) {
		add_timer_func_list(motor_timer, "motor_timer");
		add_timer_func_list(motor_saida_timer, "motor_saida_timer");
		add_timer_interval(gettick() + 1000, motor_timer, 0, 0, TIQUE);
		g_timer = true;
	}
}
void motor_final() {
	g_corridas.clear();
	g_defs.clear();
}

bool motor_ui(int32 fd, map_session_data& sd, const std::string& req, const std::string& verbo, const std::string& resto, std::string& out) {
	if (verbo == "nossas")
		out = nossas(sd);
	else if (verbo == "entrar")
		out = entrar(fd, req, sd, resto);
	else if (verbo == "sair")
		out = sair(fd, req, sd);
	else if (verbo == "repetir")
		out = repetir(sd);
	else if (verbo == "vivo") {
		if (Corrida* c = corrida(sd.m); c != nullptr && !c->saindo) {
			c->visto.clear();
			manda_areas(*c, gettick());
		}
		out = "ok|1";
	} else
		return false;
	return true;
}

bool dungeon_aqui(int16 m) { return corrida(m) != nullptr; }

int32 dungeon_golpe(block_list* src, mob_data& md, int32 hp) {
	Corrida* c = hp > 0 ? corrida(md.m) : nullptr;
	if (c == nullptr)
		return hp;
	const auto it = c->u.find(md.id);
	if (it == c->u.end())
		return hp;
	Unid& u = it->second;
	block_list* dono = src != nullptr ? battle_get_master(src) : nullptr;
	const map_session_data* sd = dono != nullptr ? BL_CAST(BL_PC, dono) : nullptr;
	int64 vale = c->st == LUTA && !u.imune ? hp : 0;
	const auto conta = [&](int64 n) { if (sd != nullptr && n > 0) c->gente[sd->status.char_id].dano += n; };
	if (u.papel == CHEFE && vale > 0) {
		if (c->escudo_max > 0) {   // eclipse: só o escudo recebe
			const int64 n = std::min<int64>(vale, c->escudo);
			c->escudo -= n;
			conta(n);
			vale = 0;
		}
	} else if (u.papel == SELO && (c->aceso >= static_cast<int32>(c->selos.size()) || c->selos[c->aceso] != md.id))
		vale = 0;
	vale = std::clamp<int64>(vale, 0, std::max<int64>(0, u.vida - u.piso));
	u.vida -= vale;
	conta(vale);
	// A barra vira a proporção da vida de verdade; o golpe inteiro segue, e o status_damage desconta exatamente ele.
	const uint32 barra = u.vida <= 0 ? 0 : static_cast<uint32>(std::max(1.0, static_cast<double>(u.vida) / static_cast<double>(u.max) * md.status.max_hp));
	md.status.hp = barra + static_cast<uint32>(hp);
	return hp;
}

int32 dungeon_prioridade(const map_session_data& sd) {
	const Corrida* c = corrida(sd.m);
	int32 melhor = 0, perto = AJUDA_ALCANCE + 1;
	if (c != nullptr && c->st == LUTA)
		for (const auto& [gid, u] : c->u)
			if (u.papel == AJUDA)
				if (const mob_data* md = vivo(gid); md != nullptr && distance_bl(&sd, md) < perto) {
					perto = distance_bl(&sd, md);
					melhor = gid;
				}
	return melhor;
}

bool dungeon_alvo(const mob_data& md) {
	const Corrida* c = corrida(md.m);
	const auto it = c != nullptr ? c->u.find(md.id) : decltype(c->u.find(0)){};
	if (c == nullptr || it == c->u.end())
		return true;
	if (it->second.papel == SELO)
		return c->aceso < static_cast<int32>(c->selos.size()) && c->selos[c->aceso] == md.id;
	return it->second.papel != CHEFE || (c->st == LUTA && (c->escudo > 0 || (c->escudo_max == 0 && it->second.vida > it->second.piso)));
}

e_dungeon_bot dungeon_bot(const map_session_data& sd, int16& x, int16& y, const block_list* alvo, int32 alcance, t_caminho* cam) {
	const Corrida* c = corrida(sd.m);
	if (c == nullptr || c->st != LUTA || c->areas.empty())
		return DBOT_LIVRE;
	const t_tick now = relogio(), atraso = std::clamp<t_tick>(config_int("dungeon", "bot_ms", 600), 0, 5000);
	if (!perigo(*c, sd.x, sd.y, now, atraso))
		return DBOT_LIVRE;
	if (sd.ud.walktimer != INVALID_TIMER && !perigo(*c, sd.ud.to_x, sd.ud.to_y, now, atraso))
		return DBOT_FICAR;   // já está saindo
	t_caminho meu;
	t_caminho& v = cam != nullptr ? *cam : meu;
	const t_xy a = alvo != nullptr && alvo->m == sd.m ? t_xy{ alvo->x, alvo->y } : t_xy{ -1, -1 };
	if (!busca(*c, sd, a, alcance, true, now, atraso, v) || v.empty())
		return DBOT_LIVRE;
	x = v.back().first;
	y = v.back().second;
	return DBOT_ANDAR;
}
bool dungeon_areas(const map_session_data& sd) {
	const Corrida* c = corrida(sd.m);
	return c != nullptr && c->st == LUTA && !c->areas.empty();
}
bool dungeon_livre(const map_session_data& sd, int16 x, int16 y) {
	const Corrida* c = corrida(sd.m);
	if (c == nullptr || c->st != LUTA || c->areas.empty())
		return true;
	walkpath_data w{};
	return path_search(&w, sd.m, sd.x, sd.y, x, y, 0, CELL_CHKNOPASS) && !pisa(*c, w, 0, sd.x, sd.y, relogio());
}
bool dungeon_cruza(const map_session_data& sd) {
	const Corrida* c = corrida(sd.m);
	if (c == nullptr || c->st != LUTA || c->areas.empty() || sd.ud.walktimer == INVALID_TIMER || perigo(*c, sd.x, sd.y, relogio(), 0))
		return false;   // já dentro de uma: andar é sair
	// destino trocado no meio do passo: o servidor só refaz o caminho na próxima célula
	return sd.ud.state.change_walk_target ? !dungeon_livre(sd, sd.ud.to_x, sd.ud.to_y) : pisa(*c, sd.ud.walkpath, sd.ud.walkpath.path_pos, sd.x, sd.y, relogio());
}
bool dungeon_caminho(const map_session_data& sd, int16 x, int16 y, int32 alcance, t_caminho& cam) {
	cam.clear();
	if (alcanca(sd.m, sd.x, sd.y, { x, y }, alcance))
		return true;
	const Corrida* c = corrida(sd.m);
	return c != nullptr && busca(*c, sd, { x, y }, alcance, false, relogio(), 0, cam);
}

std::string motor_confere(const std::string& texto) {
	Def d;
	return le(texto, d);
}
s_motor_visto motor_ver(int16 m) {
	s_motor_visto v;
	if (const Corrida* c = corrida(m); c != nullptr) {
		v.estado = c->st;
		v.etapa = c->et;
		v.vidas = c->vidas;
		v.areas = static_cast<int32>(c->areas.size());
		v.chefe = c->chefe;
		v.coroa = c->coroa_fase;
		if (etapa(*c).tipo == "selos" && c->aceso < static_cast<int32>(c->selos.size()))
			v.alvo = c->selos[c->aceso];
		if (const auto it = c->u.find(c->chefe); it != c->u.end())
			v.total = it->second.vida;
		v.escudo = c->escudo;
	}
	return v;
}
int16 motor_teste(map_session_data& sd, int32 id, int32 dif) {
	const auto d = g_defs.find(id);
	Corrida* c = nullptr;
	return d != g_defs.end() && abre(sd, d->second, dif, c).empty() ? c->m : -1;
}
void motor_passo(int16 m, int64 agora) {
	g_teste = agora;
	if (Corrida* c = corrida(m); c != nullptr) {
		if (c->st == CHEGANDO) {   // sem jogador com client no teste
			c->st = CONTANDO;
			c->entrou = agora - CONTAGEM;
		}
		c->vazio = agora;
		passo(*c, agora);
	}
}
void motor_area(int16 m, int16 x, int16 y, int16 r, int32 ms) {
	if (Corrida* c = corrida(m); c != nullptr) {
		c->areas.clear();
		area(*c, false, x, y, r, relogio(), ms);
	}
}
void motor_fecha(int16 m) {
	g_teste = 0;
	desfaz(m);
}

}  // namespace midgard
