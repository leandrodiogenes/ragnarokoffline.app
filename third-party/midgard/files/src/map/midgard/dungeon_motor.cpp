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

#include "../autocaca/autocaca.hpp"
#include "../battle.hpp"
#include "../clif.hpp"
#include "../instance.hpp"
#include "../map.hpp"
#include "../mob.hpp"
#include "../path.hpp"
#include "../pc.hpp"
#include "../status.hpp"
#include "../unit.hpp"
#include "dungeon_premio.hpp"
#include "dungeon_premio_dados.hpp"
#include "dungeon_proprias.hpp"
#include "dungeon_rank.hpp"
#include "craft.hpp"
#include "efeitos.hpp"
#include "grupo.hpp"
#include "midgard.hpp"
#include "observatory.hpp"

namespace midgard {
namespace {

constexpr int64 BARRA = 2000000000, MILHAO = 1000000;
constexpr t_tick TIQUE = 200, LEVANTA = 4000, GRACA = 3000, CONTAGEM = 8000, VAZIO = 30000, COROA_CADA = 13000, COROA_FOLGA = 700, FUGIR_ECLIPSE = 7000, GOLPE_CADA = 3000, CALOR_CADA = 12000;
constexpr int32 PCT_AREA = 80;                         // % da vida máxima
constexpr int32 CURA_AJUDA[3] = { 10, 15, 20 };        // milésimos da vida do chefe que cada ajudante devolve, por dificuldade
constexpr int32 COROA_PERTO = 6, COROA_DENTRO = 4, COROA_FORA = 15;   // coroa: o círculo; depois o anel, com o miolo livre
constexpr int32 GOLPE_PERTO = 4;                       // mais longe que isso, a lança de fogo, com metade do dano
constexpr int32 REDUZ_MAX = 60, REDUZ_TUDO = 70;       // o equipamento corta até tantos % do golpe e do calor; com comida e revestimento, até o segundo
constexpr int32 AJUDA_ALCANCE = 14;                    // o Auto Caça larga o chefe por um ajudante a até tantas células
constexpr int32 CORACAO_PERTO = 18;                    // o Auto Caça só busca invasor a até tantas células do coração: atrás deles, acabava parado na ponta da ponte
constexpr int32 AJUDANTE = 30907, AJUDANTE_VIDA = 600;               // milhões; ajudante= e ajudante_vida= trocam
// Mecânicas das seis dungeons de 27/12 (#1471). Trios: Normal, Difícil, Pesadelo.
constexpr t_tick SEMPRE = 3600000, FOGO_CADA = 24000, FRIO_CADA[3] = { 2600, 2200, 1800 }, JUNTAS[3] = { 14000, 12000, 10000 };
constexpr t_tick MAO_ENCHE[3] = { 1300, 1150, 950 }, MAO_CADA[3] = { 780, 680, 520 };
constexpr int32 FRIO_MAX = 10, FRIO_VAI = 6, FRIO_CORRE = 8, FRIO_VOLTA = 1, PCT_FRIO = 12, PCT_AGUA = 20, MAO_PASSOS[3] = { 9, 9, 12 }, MAO_MEIA[3] = { 20, 20, 15 };   // o Pesadelo tem três ponteiros, mais finos
constexpr int32 FOLGA_IRMAS[3] = { 100, 80, 60 };      // milésimos de diferença até a mais ferida ficar protegida
// Provações (#1533): trios por dificuldade; o grau (0 a 4) usa a de GRAU_DIF.
constexpr int32 ABISMOS = 10;
constexpr int32 GRAUS = 5, GRAU_DIF[GRAUS] = { 0, 0, 1, 1, 2 }, PCT_AURA = 60, PCT_ASTRO[3] = { 35, 50, 65 }, REZA_PERTO = 5;
constexpr t_tick SALTA_CADA[3] = { 9000, 7500, 6000 }, ASTRO_CADA[3] = { 13000, 11000, 9000 }, ELEM_CADA[3] = { 15000, 13000, 11000 };
// Mecânicas de 29/12 (as 14 Provações, #1572 a #1575, e as dez dungeons novas). Trios por dificuldade.
constexpr int32 PCT_ESCURO[3] = { 8, 10, 12 }, PCT_ABISMO = 25, PCT_CARGA = 3, PCT_RAIO = 55, PCT_PLACA = 75, PCT_MURO = 75, PCT_ENGANO = 8, PCT_COBRE = 40;
constexpr int32 PERTO_R = 3, TERRA_R = 6, ORBE_R = 2, PLACA_R = 3, MURO_VAO[3] = { 4, 3, 3 }, CHAO_MIN = 11, COPIAS = 4;
constexpr t_tick VOLTA_CADA[3] = { 14000, 12000, 10000 }, TERRA_CADA[3] = { 16000, 14000, 12000 }, PLACA_PASSO[3] = { 3800, 3400, 3200 }, RAIO_MS[3] = { 5600, 5000, 4400 }, ALMA_MS[3] = { 9000, 8000, 7000 };
// Arcanos do Abismo (#1829): a ordem é a de ARCANOS, no dungeon_premio.hpp.
enum e_arcano : int32 { ARC_NADA, ARC_TOWER, ARC_WORLD, ARC_MOON, ARC_STAR, ARC_CHARIOT, ARC_EMPEROR, ARC_HIEROPHANT, ARC_DEVIL,
	ARC_LOVERS, ARC_HERMIT, ARC_PRIESTESS, ARC_HANGED, ARC_WHEEL, ARC_STRENGTH, ARC_TEMPERANCE, ARC_JUSTICE, ARC_DEATH, ARC_FOOL };   // #1830. Do Abismo VI em diante a carta sai invertida: a mesma regra, mais dura (`forte`)
constexpr int32 ARC_DEVIL_TETO = 95, BURACO_R = 3, GUARDA_VIDA = 35;   // GUARDA_VIDA: décimos de milésimo da vida do chefe
constexpr int32 LACO_R = 5, PCT_LACO = 10;
constexpr int32 CICATRIZ_PCT = 40, CICATRIZ_TETO = 60;  // Abismo: golpe de área que deixa cicatriz, e até quanto da vida máxima elas tiram juntas
constexpr int32 FUGA_NO = 7;                           // a maré avança de nó em nó, um a cada tantas células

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
	const auto todos = [&](const std::vector<t_xy>& p, size_t min) { return p.size() >= min && std::all_of(p.begin(), p.end(), livre); };
	const auto mobs = [](const std::map<std::string, std::string>& p, const char* k) { for (int32 i = 0; i < 3; ++i) if (mob_db.find(val(p, k, i)) == nullptr) return false; return true; };
	const auto tab = parte(txt(d.p, "tab"), ',');
	const bool tem_tab = tab.size() == 4 && std::all_of(tab.begin(), tab.end(), numero) && std::atoi(tab[2].c_str()) > 1 && std::atoi(tab[3].c_str()) > 1;
	if (d.p.count("chefe2") != 0 && !mobs(d.p, "chefe2"))
		return "a segunda chefe não existe";
	if (d.p.count("ajudante") != 0 && !mobs(d.p, "ajudante"))
		return "o ajudante não existe";
	if (d.p.count("ajuda_em") != 0 && !todos(pontos(txt(d.p, "ajuda_em")), 1))
		return "ajuda_em em célula fechada";
	if (const std::string q = txt(d.p, "coracao"); !q.empty())
		if (t_xy p; q.find('@') == std::string::npos || mob_db.find(std::atoi(q.c_str())) == nullptr || !ponto(q.substr(q.find('@') + 1), '.', p) || !livre(p) || val(d.p, "coracao_vida", 0) <= 0)
			return "coracao: confira o monstro, o lugar e coracao_vida";
	int32 antes = 100;
	for (const Etapa& e : d.et) {
		if (t_xy p; e.p.count("sala") != 0 && (!ponto(txt(e.p, "sala"), '.', p) || !livre(p)))
			return "sala= em célula fechada";
		static const std::set<std::string> GOLPES = { "luz", "raio", "sequencia", "muralha", "terreno", "ampulheta", "copias", "perto", "investida", "cobrir", "almas", "couraca", "salta", "aura", "astros", "elementos", "brasa", "chuva", "ajudantes", "coroa", "golpe", "calor", "linha", "grade", "frio", "ponteiro", "polar", "partilha", "bomba", "xadrez", "puxao", "salvos" };
		for (const auto& u : parte(txt(e.p, "usa"), ',')) {
			if (GOLPES.count(u) == 0)
				return "golpe desconhecido: " + u;
			if (u == "golpe" || u == "calor")
				for (int32 k = 0; k < 3; ++k)
					if (const int32 pct = val(d.p, u.c_str(), k); pct < 1 || pct > 60)
						return "falta " + u + "=<% da vida máxima, de 1 a 60>";
			if (u == "frio" && !todos(pontos(txt(d.p, "fogo")), 2))
				return "frio pede fogo= com dois lugares ou mais";
			if (u == "astros" && !todos(pontos(txt(d.p, "astros")), 3))
				return "astros pede astros= com três lugares";
			if (u == "xadrez" && !tem_tab)
				return "xadrez pede tab=x,y,casa,quantas";
			// golpe -> o campo com os lugares dele no alto do texto, e quantos no mínimo
			static const std::map<std::string, std::pair<const char*, size_t>> LUGARES = { { "raio", { "pararaio", 2 } }, { "sequencia", { "placas", 4 } }, { "terreno", { "terreno", 3 } }, { "ampulheta", { "ampulheta", 2 } }, { "couraca", { "minerio", 3 } } };
			if (const auto l = LUGARES.find(u); l != LUGARES.end() && !todos(pontos(txt(d.p, l->second.first)), l->second.second))
				return u + " pede " + l->second.first + "= com lugares livres";
			if ((u == "luz" && !mobs(d.p, "lanterna")) || (u == "ampulheta" && !mobs(d.p, "relogio_mob")) || (u == "cobrir" && txt(d.p, "coracao").empty()))
				return u + ": falta lanterna=, relogio_mob= ou coracao=";
			if (t_xy f; u == "couraca" && (!ponto(txt(d.p, "forja"), '.', f) || !livre(f)))
				return "couraca pede forja=x.y";
		}
		if (e.tipo == "salvos" || txt(e.p, "usa").find("salvos") != std::string::npos) {
			const std::string t = txt(e.p, "tipo");
			if (t != "horas" && t != "casas" && t != "ilhas")
				return "salvos: tipo é horas, casas ou ilhas";
			if ((t == "casas" && !tem_tab) || (t == "ilhas" && !todos(pontos(txt(e.p, "em")), static_cast<size_t>(std::max(1, val(e.p, "ilhas", 0, 1))))) || val(e.p, "prazo", 2, 8000) < 3000)
				return "salvos: confira tab, em, ilhas e prazo";
			if (e.tipo == "salvos" && val(e.p, "n", 0) <= 0)
				return "salvos: falta n";
			if (t == "horas") {
				const int32 r = val(d.p, "relogio", 0, 13);
				for (int32 h = 0; h < 12; ++h)
					if (!livre({ static_cast<int16>(std::round(d.centro[0] + r * std::sin(h * 3.14159265f / 6))), static_cast<int16>(std::round(d.centro[1] + r * std::cos(h * 3.14159265f / 6))) }))
						return "salvos: a hora " + std::to_string(h) + " cai em célula fechada";
			}
			if (e.tipo == "salvos")
				continue;
		}
		if (e.tipo == "ondas") {
			const auto p = pontos(txt(e.p, "em"));
			if (val(e.p, "n", 0) <= 0 || val(e.p, "qtd", 0) <= 0 || val(e.p, "vida", 0) <= 0 || mob_db.find(val(e.p, "mob", 0)) == nullptr || p.empty() || !std::all_of(p.begin(), p.end(), livre))
				return "ondas: confira n, mob, qtd, vida e em";
		} else if (e.tipo == "chefe") {
			const int32 ate = val(e.p, "ate", 0, -1);
			if (e.p.count("novo") != 0) {   // outro chefe, com a parte dele da vida
				if (!mobs(e.p, "novo") || val(e.p, "vida", 0) <= 0 || antes != (antes == 100 ? 100 : 0))
					return "chefe: novo= pede o monstro, a vida e o anterior morto (ate=0)";
				antes = 100;
			}
			if (ate < 0 || ate >= antes)
				return "chefe: ate precisa descer a cada etapa";
			antes = ate;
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
		} else if (e.tipo == "defender") {
			const auto para = pontos(txt(e.p, "para"));
			if (!mobs(e.p, "mob") || (e.p.count("mob2") != 0 && !mobs(e.p, "mob2")) || val(e.p, "n", 0) <= 0 || val(e.p, "qtd", 0) <= 0 || val(e.p, "vida", 0) <= 0 || !todos(pontos(txt(e.p, "em")), 1))
				return "defender: confira n, mob, qtd, vida e em";
			if (txt(d.p, "coracao").empty() && (!todos(para, 1) || para.size() != pontos(txt(e.p, "em")).size()))
				return "defender: sem coracao, para= tem um destino para cada em=";
		} else if (e.tipo == "fuga") {
			t_xy p;
			int32 r = 0;
			for (const std::string& q : parte(txt(e.p, "portoes"), ','))
				if (!ponto(q, '.', p, &r) || !livre(p) || r < 3 || r > 20)
					return "fuga: portão inválido: " + q;
			if (!ponto(txt(e.p, "ate"), '.', p) || !livre(p) || !mobs(e.p, "mob") || val(e.p, "qtd", 0) <= 0 || val(e.p, "vida", 0) <= 0 || txt(e.p, "portoes").empty() || val(e.p, "passo", 2) < 400)
				return "fuga: confira ate, portoes, mob, qtd, vida e passo";
		} else if (e.tipo == "escolta") {
			if (!todos(pontos(txt(e.p, "por")), 1) || !mobs(d.p, "lanterna") || !mobs(e.p, "mob") || val(e.p, "qtd", 0) <= 0 || val(e.p, "vida", 0) <= 0)
				return "escolta: confira por, lanterna, mob, qtd e vida";
		} else if (e.tipo == "dominar") {
			const auto em = pontos(txt(e.p, "em"));
			if (!todos(em, 1) || !todos(pontos(txt(e.p, "de")), em.size()) || !mobs(e.p, "mob") || val(e.p, "qtd", 0) <= 0 || val(e.p, "vida", 0) <= 0 || val(e.p, "precisa", 0) < 2000)
				return "dominar: confira em, de (um para cada em), mob, qtd, vida e precisa";
		} else if (e.tipo == "entrega") {
			t_xy f;
			if (val(e.p, "n", 0) <= 0 || !todos(pontos(txt(d.p, "minerio")), 3) || !ponto(txt(d.p, "forja"), '.', f) || !livre(f) || !mobs(e.p, "mob") || !todos(pontos(txt(e.p, "em")), 1) || val(e.p, "qtd", 0) <= 0 || val(e.p, "vida", 0) <= 0)
				return "entrega: confira n, minerio, forja, mob, qtd, vida e em";
		} else if (e.tipo == "raios") {
			if (!todos(pontos(txt(d.p, "pararaio")), 2))
				return "raios pede pararaio= com lugares livres";
		} else
			return "tipo de etapa desconhecido: " + e.tipo;
	}
	return antes == 0 ? "" : "o chefe não morre: falta uma etapa com ate=0";
}

// ------------------------------------------------------------------ Configurar (#1486)

/// O que a tela muda, por dungeon e dificuldade. base 0: o número do texto da dungeon; base 100: % sobre o que ela traz.
struct Ajuste { const char* chave; int32 min, max, base; };
constexpr Ajuste AJUSTES[] = {
	{ "vida", 1000, 5000000, 0 }, { "tempo", 60, 3600, 0 }, { "reviver", 0, 20, 0 }, { "coracao_vida", 1, 99, 0 },
	{ "reacao", 800, 5000, 0 }, { "golpe", 1, 60, 0 }, { "calor", 1, 60, 0 }, { "dano", 10, 500, 100 },
	{ "ondas_vida", 10, 1000, 100 }, { "ondas_qtd", 25, 300, 100 }, { "guarda", 10, 1000, 100 }, { "prazo", 60, 300, 100 },
};
constexpr Ajuste GERAIS[] = { { "vida_pct", 10, 1000, 100 }, { "dano_pct", 10, 500, 100 }, { "bot_ms", 0, 5000, 600 },
	// O Abismo (#1828): a vida do I em % do Pesadelo e quanto sobe por nível; o tempo em % do Pesadelo; % da vida máxima que cada erro tira; atraso a mais do Auto Caça por nível; de que nível em diante há duas mecânicas; e Arcano (#1829)
	{ "ab_vida", 50, 1000, 180 }, { "ab_sobe", 0, 100, 18 }, { "ab_tempo", 10, 200, 40 }, { "ab_cica", 0, 30, 10 }, { "ab_bot", 0, 300, 40 }, { "ab_dupla", 1, 11, 3 }, { "ab_reviver", 0, 10, 5 }, { "ab_arcano", 1, 11, 1 } };
int32 geral(const char* k) {
	const auto a = std::find_if(std::begin(GERAIS), std::end(GERAIS), [k](const Ajuste& q) { return strcmp(q.chave, k) == 0; });
	return static_cast<int32>(std::clamp<int64>(config_int("dungeon", k, a->base), a->min, a->max));
}
constexpr int32 GM = 99;
using t_ajustes = std::map<std::string, int32>;   // "<dificuldade>.<chave>" -> valor; "off" -> 1. Só o que saiu do padrão

std::string chave_aj(int32 id) { return "aj_" + std::to_string(id); }
std::string por_dif(int32 dif, const char* k) { return std::to_string(dif) + "." + k; }
bool com_ondas(const Etapa& e) { return e.tipo == "ondas" || e.tipo == "defender" || e.tipo == "fuga" || e.tipo == "escolta" || e.tipo == "dominar" || e.tipo == "entrega"; }
bool com_guarda(const Etapa& e) { return e.tipo == "selos" || e.tipo == "escudo"; }
/// O padrão desta dungeon; -1 = ela não tem isso.
int32 padrao_aj(const Def& d, const Ajuste& a, int32 dif) {
	const std::string k = a.chave;
	const auto tem = [&d](auto f) { return std::any_of(d.et.begin(), d.et.end(), f); };
	if (a.base == 0)
		return d.p.count(k) != 0 ? val(d.p, a.chave, dif) : -1;
	if ((k == "ondas_qtd" && !tem(com_ondas)) || (k == "guarda" && !tem(com_guarda))
			|| (k == "prazo" && !tem([](const Etapa& e) { return e.p.count("prazo") != 0 || e.p.count("passo") != 0 || e.p.count("cada") != 0; })))
		return -1;
	return a.base;
}
/// "off=1;0.vida=90000;2.dano=80" -> ajustes, sem o que é igual ao padrão. "" = certo.
std::string le_ajustes(const Def& d, const std::string& texto, t_ajustes& out) {
	out.clear();
	for (const auto& x : parte(texto, ';')) {
		const size_t i = x.find('=');
		if (i == std::string::npos || !numero(x.substr(i + 1)))
			return "Pedido inválido: " + x;
		const std::string k = x.substr(0, i);
		const int32 v = std::atoi(x.c_str() + i + 1);
		if (k == "off") {
			if (v != 0)
				out[k] = 1;
			continue;
		}
		const int32 dif = k.size() > 2 && k[1] == '.' ? k[0] - '0' : -1;
		const auto a = std::find_if(std::begin(AJUSTES), std::end(AJUSTES), [&k, dif](const Ajuste& q) { return dif >= 0 && k.compare(2, std::string::npos, q.chave) == 0; });
		if (dif < 0 || dif > 2 || a == std::end(AJUSTES))
			return "Número desconhecido: " + k;
		const int32 antes = padrao_aj(d, *a, dif);
		if (antes < 0)
			return "Esta dungeon não tem isso: " + k;
		if (v == antes)
			continue;
		if (v < a->min || v > a->max)
			return "Fora do limite: " + k + " vai de " + std::to_string(a->min) + " a " + std::to_string(a->max) + ".";
		out[k] = v;
	}
	return "";
}
t_ajustes ajustes(const Def& d) {
	t_ajustes a;
	if (const std::string por = le_ajustes(d, config_str("dungeon", chave_aj(d.id).c_str(), ""), a); !por.empty())
		ShowWarning("Midgard dungeon %d: ajuste ignorado a partir daqui. %s\n", d.id, por.c_str());
	return a;
}
bool desligada(const Def& d) { return ajustes(d).count("off") != 0; }
/// Cópia da dungeon com os números do Configurar nesta dificuldade.
Def ajustada(const Def& base, int32 dif) {
	const t_ajustes aj = ajustes(base);
	Def d = base;
	const auto pct = [&](const char* k) { const auto it = aj.find(por_dif(dif, k)); return it == aj.end() ? 100 : it->second; };
	const auto escala = [dif](std::map<std::string, std::string>& p, const char* k, int32 q) {
		if (q != 100 && p.count(k) != 0)
			p[k] = std::to_string(std::clamp<int64>((static_cast<int64>(val(p, k, dif)) * q + 50) / 100, 1, 999999999));
	};
	for (const Ajuste& a : AJUSTES)
		if (const auto it = aj.find(por_dif(dif, a.chave)); a.base == 0 && it != aj.end())
			d.p[a.chave] = std::to_string(it->second);
	d.p["dano"] = std::to_string(pct("dano"));
	if (d.p.count("ajudante_vida") == 0)
		d.p["ajudante_vida"] = std::to_string(AJUDANTE_VIDA);
	escala(d.p, "ajudante_vida", pct("ondas_vida"));
	for (Etapa& e : d.et) {
		if (com_ondas(e)) {
			escala(e.p, "vida", pct("ondas_vida"));
			escala(e.p, "qtd", pct("ondas_qtd"));
		} else if (com_guarda(e))
			escala(e.p, "vida", pct("guarda"));
		for (const char* k : { "prazo", "folga", "passo", "cada" })
			escala(e.p, k, pct("prazo"));
	}
	return d;
}

/// Vida do Abismo `n` (1 a 10), em décimos de % da do Pesadelo.
int64 abismo_vida(int32 n) { return static_cast<int64>(std::llround(geral("ab_vida") * 10 * std::pow(1 + geral("ab_sobe") / 100.0, n - 1))); }
/// O Abismo: o Pesadelo com mais vida e menos tempo. Guardiões e escudo são partes da vida do chefe e sobem sozinhos.
Def no_abismo(const Def& base, int32 n) {
	Def d = ajustada(base, 2);
	const auto vezes = [](std::map<std::string, std::string>& p, const char* k, int64 mil) {
		if (p.count(k) != 0)
			p[k] = std::to_string(std::clamp<int64>((val(p, k, 2) * mil + 500) / 1000, 1, 999999999));
	};
	const int64 v = abismo_vida(n);
	vezes(d.p, "vida", v);
	vezes(d.p, "ajudante_vida", v);
	vezes(d.p, "coracao_vida", 1500);   // o que o grupo defende aguenta metade a mais: com duas mecânicas, às vezes ninguém chega a tempo
	vezes(d.p, "tempo", geral("ab_tempo") * 10);
	d.p["tempo"] = std::to_string(val(d.p, "tempo", 2) + val(d.p, "ab_mais", 0));   // etapa de duração fixa não encurta com o dano
	d.p["reviver"] = n <= geral("ab_reviver") ? "1" : "0";
	for (Etapa& e : d.et)
		if (com_ondas(e))
			vezes(e.p, "vida", v);
	return d;
}

/// Uma Provação num grau (0 a 4): cada lista de cinco números vira o do grau. `mao`: sem Auto Caça, com o chefe mais fraco e mais tempo para reagir.
Def no_grau(const Def& base, int32 grau, bool mao) {
	Def d = base;
	const auto escolhe = [grau](std::map<std::string, std::string>& p) {
		for (auto& [k, v] : p)
			if (const auto l = parte(v, ','); l.size() == GRAUS && std::all_of(l.begin(), l.end(), numero))
				v = l[grau];
	};
	const auto vezes = [](std::map<std::string, std::string>& p, const char* k, int64 pct) {
		if (pct != 100 && p.count(k) != 0)
			p[k] = std::to_string(std::clamp<int64>((val(p, k, 0) * pct + 50) / 100, 1, 999999999));
	};
	escolhe(d.p);
	vezes(d.p, "vida", static_cast<int64>(premio_cfg("p_vida")) * premio_vida(d.id) / 100 * (mao ? premio_cfg("mao_vida") : 100) / 100);
	for (Etapa& e : d.et) {
		escolhe(e.p);
		if (mao) {
			if (e.p.count("novo") == 0)   // ali é a parte da vida que já foi reduzida
				vezes(e.p, "vida", premio_cfg("mao_vida"));
			vezes(e.p, "cada", premio_cfg("mao_aviso"));
		}
	}
	if (mao) {
		vezes(d.p, "ajudante_vida", premio_cfg("mao_vida"));
		vezes(d.p, "tempo", premio_cfg("mao_tempo"));
		vezes(d.p, "reacao", premio_cfg("mao_aviso"));
	}
	return d;
}

// ------------------------------------------------------------------ corrida

enum e_papel : uint8 { CHEFE, ONDA, SELO, AJUDA, CORACAO, LANTERNA, RELOGIO, COPIA, GUARDA /* do The Emperor e do The Hierophant */ };
enum e_estado : int32 { CHEGANDO, CONTANDO, LUTA, VENCEU, PERDEU };

struct Unid {
	e_papel papel = ONDA;
	int64 vida = 0, max = 1, piso = 0;
	bool imune = false;
	uint32 modo = 0;   ///< o modo dele antes de ser parado
	t_tick caiu = 0;   ///< gêmeas: quando chegou ao piso
	int32 rumo = 0;    ///< que campo ele desce (ondas da etapa defender)
};
/// O número é o do protocolo (o 2 é a marca que o client desenha sozinho).
enum e_area : int32 { A_PERIGO, A_SEGURA, A_FOGO = 3, A_DIVIDE, A_BOMBA, A_HORA, A_SOL, A_LUA, A_AGUA, A_BARREIRA, A_REDEMOINHO,
	A_LUZ, A_ABISMO, A_PONTO, A_ORBE, A_FORJA, A_PARARAIO, A_RAIO, A_PLACA, A_MOSTRA, A_TERRA /* + 1 água, 2 terra, 3 fogo, 4 vento */, A_PERTO = 25, A_COBRE, A_LACO /* The Lovers: o dono tem de ficar dentro */ };
struct Area {
	int32 n = 0, tipo = A_PERIGO;
	float x = 0, y = 0, r = 0;
	t_tick nasceu = 0, estoura = 0;
	float r0 = -1;                 ///< anel: o miolo até r0 fica livre (-1 = cheio)
	int32 forma = 0;               ///< 0 círculo; 1 retângulo (r e w = metades, menos a célula do meio); 2 fatia (w = metade da abertura, em graus)
	float ang = 0, w = 0;
	int32 grupo = 0, pct = PCT_AREA, some = 0;   ///< grupo: basta estar numa; some: o client esconde depois de tantos ms
	uint32 dono = 0;               ///< bomba: personagem que a carrega
	int32 gid = 0;
	bool fundo = false;            ///< estrela do The Star: cai o tempo todo e não segura as outras mecânicas
	bool eclipse = false, cedo = false;   ///< cedo: o Auto Caça já conta com ela antes de aparecer (a muralha que vem vindo)
};
struct Pessoa {
	std::string nome;
	int32 mortes = 0, classe = 0, nivel = 0, sofreu = 0;   ///< sofreu: golpes de área que o acertaram
	int64 julgado = 0;                                     ///< The Justice: o dano que já tinha no último julgamento
	int64 dano = 0, maior = 0;                             ///< maior: o golpe mais forte
	int32 cicatriz = 0;                                    ///< Abismo: erros que já tiraram vida máxima
	bool morto = false, aquece = false;   ///< aquece: o bot vai para a fogueira
	int32 frio = 0, polo = 0;             ///< polo: 1 Sol, 2 Lua
	bool carga = false, errou = false;    ///< leva um minério; bateu numa cópia
	t_tick caiu = 0, graca = 0, frio_em = 0, queima_em = 0;
};
struct Corrida {
	const Def* d = nullptr;
	std::unique_ptr<Def> copia;   ///< a dungeon já com os números do Configurar; `d` aponta para ela
	int32 dif = 0, inst = 0, abismo = 0;   ///< abismo: 1 a 10 (com dif = 2)
	int32 arcano = 0;                      ///< a carta de Tarô desta luta (e_arcano), só no Abismo
	std::string emprestado;                ///< The World: o golpe de outro chefe nesta etapa
	std::vector<t_xy> buracos;             ///< The Tower: o chão que já caiu
	t_tick dor_de = 0, dor_ate = 0;        ///< The Hanged Man: entre um e outro, curar machuca
	uint32 reu = 0;                        ///< The Justice: quem vai ser julgado
	int32 veu = 0;                         ///< The High Priestess: 1 corta o físico, 2 o mágico
	int16 m = -1;
	uint32 dono = 0;
	uint16 volta = 0;
	int16 vx = 0, vy = 0;
	e_estado st = CHEGANDO;
	int32 et = 0, vidas = 0, onda = 0, seq = 0, aceso = 0;
	t_tick criada = 0, entrou = 0, desde = 0, inicio = 0, fim = 0, vazio = 0, envio = 0;
	t_tick prazo = 0, brasa = 0, ajuda = 0, coroa = 0, golpe = 0, calor = 0;   ///< quando vem o próximo de cada golpe
	int32 coroa_fase = 0;   ///< 0 = nenhuma, 1 = o círculo enche (fuja), 2 = o anel enche (volte)
	int16 cx = 0, cy = 0;
	bool saindo = false, dentro = false;
	int32 chefe = 0, chefe2 = 0;
	int64 escudo = 0, escudo_max = 0;
	std::map<std::string, t_tick> prox;   ///< quando vem cada mecânica
	t_tick ocupado = 0;                   ///< até quando uma mecânica grande está em andamento
	struct { std::string nome, quem; int32 n = 0; t_tick ate = 0; } av;   ///< o aviso da vez, para o painel
	int32 coracao = 0, cor_vida = 0, cor_max = 0;
	std::vector<std::vector<uint16>> campos;   ///< distância (x10) de cada célula até um destino
	std::vector<uint16> meio;   ///< o mesmo, até o centro da sala: por ele a onda desce e o bot volta quando se afasta demais
	std::vector<t_xy> rota, selo_xy;           ///< rota: nós da fuga, do começo ao fim
	struct Portao { int32 dist = 0, area = 0; std::vector<int32> guardas; };
	std::vector<Portao> portoes;
	size_t portao = 0, agua = 0;
	bool prova = false, mao = false, minuto = false;   ///< Provação: solo, de uma classe; mao: sem Auto Caça; minuto: já gastou o Borrowed Minute
	int32 grau = 0, astro = -1, elem = 0;              ///< elem: 1 água, 2 terra, 3 fogo, 4 vento (e_element)
	t_tick reza = 0;
	int32 dia = 0;   ///< em que dia entrou
	t_tick agua_em = 0, puxa_em = 0, salvo_ate = 0;
	int32 puxoes = 0, grupo_seq = 1, duplas = 0;   ///< duplas: quantas vezes o Abismo juntou duas mecânicas
	// 29/12
	int32 luz = 0, ponto = 0, entregue = 0, relogio = 0, terra = 0, chao = 0;   ///< lanterna; ponto da vez; minérios na forja; ampulheta; elemento do terreno; raio do chão que sobrou
	size_t luz_no = 0;
	bool luz_para = false, couraca = false, disputa = false;
	int64 ponto_ms = 0, relogio_vida = 0;
	t_tick relogio_fim = 0, aberto = 0, investe = 0, chao_em = 0, mostra_ate = 0;
	t_xy bate{};                            ///< onde a investida termina
	std::vector<t_xy> almas;
	std::vector<int32> fogos;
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
/// Dificuldade para o ranking, o baú e a tela: 0 a 2, 11 a 20 (Abismo I a X) ou o grau da Provação.
int32 nivel_de(const Corrida& c) { return c.prova ? c.grau : c.abismo != 0 ? 10 + c.abismo : c.dif; }
const Etapa& etapa(const Corrida& c) { return c.d->et[std::min<size_t>(c.et, c.d->et.size() - 1)]; }
int32 sala(const Corrida& c) { return val(c.d->p, "sala", c.dif, 26); }   ///< raio que cobre a sala inteira, a partir do centro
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
	const auto num = [](float v) { char b[24]; safesnprintf(b, sizeof(b), std::fabs(v - std::round(v)) < .05f ? "%.0f" : "%.1f", v); return std::string(b); };
	for (const Area& a : c.areas)
		l += (l.empty() ? "[" : ",[") + std::to_string(a.n) + "," + std::to_string(a.tipo) + "," + num(a.x) + "," + num(a.y) + "," + num(a.r) + ","
			+ std::to_string(a.estoura - a.nasceu) + "," + std::to_string(std::max<t_tick>(0, a.estoura - now)) + "," + num(a.r0) + "," + std::to_string(a.forma) + "," + num(a.ang) + "," + num(a.w)
			+ "," + std::to_string(a.some) + "," + std::to_string(a.gid) + "]";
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
/// As gêmeas ficam uma de cada lado do centro.
int32 lado(const Corrida& c, int32 gid) { return c.chefe2 == 0 ? 0 : gid == c.chefe2 ? 5 : -5; }
void barra(mob_data& md, const Unid& u) {
	status_set_hp(&md, static_cast<uint32>(std::clamp<int64>(static_cast<int64>(static_cast<double>(u.vida) / u.max * md.status.max_hp), 1, md.status.max_hp)), 0);
}
/// Chefe parado no centro (selos e eclipse) ou solto.
void para_chefe(Corrida& c, int32 gid, bool parado) {
	mob_data* md = vivo(gid);
	const auto it = c.u.find(gid);
	if (md == nullptr || it == c.u.end())
		return;
	if (parado) {
		unit_stop_attack(md);
		unit_stop_walking(md, USW_FIXPOS);
		modo(*md, it->second.modo & ~(MD_CANMOVE | MD_CANATTACK | MD_AGGRESSIVE));
		unit_warp(md, c.m, static_cast<int16>(c.d->centro[0] + lado(c, gid)), c.d->centro[1], CLR_TELEPORT);
	} else
		modo(*md, val(c.d->p, "parado", 0) != 0 ? it->second.modo & ~MD_CANMOVE : it->second.modo);
}
void para_chefe(Corrida& c, bool parado) {
	para_chefe(c, c.chefe, parado);
	if (c.chefe2 != 0)
		para_chefe(c, c.chefe2, parado);
}

// ---- pessoas

/// Refaz a vida máxima com as cicatrizes de agora. No autoteste, só em quem entrou no jogo de verdade.
void refaz_vida(map_session_data& sd) {
	if (sd.state.active)
		status_calc_bl(&sd, { SCB_MAXHP });
}
/// Abismo: errar uma mecânica deixa uma cicatriz até o fim da luta.
void marca_cicatriz(Corrida& c, map_session_data& sd) {
	Pessoa& p = c.gente[sd.status.char_id];
	const int32 q = geral("ab_cica");
	if (c.abismo == 0 || c.st != LUTA || q == 0 || (p.cicatriz + 1) * q > CICATRIZ_TETO)
		return;
	++p.cicatriz;
	refaz_vida(sd);
}
void tira_cicatrizes(Corrida& c) {
	std::vector<uint32> l;
	for (auto& [cid, p] : c.gente)
		if (p.cicatriz != 0) {
			p.cicatriz = 0;
			l.push_back(cid);
		}
	for (const uint32 cid : l)
		if (map_session_data* sd = map_charid2sd(cid); sd != nullptr && sd->prev != nullptr)
			refaz_vida(*sd);
}

/// `reduz`: % que o equipamento corta; -1 = golpe de que se desvia, nada corta. Golpe que mata (pct >= 100) também não aceita.
void fere(Corrida& c, map_session_data& sd, int32 pct, t_tick now, int32 reduz = -1, bool erro = true) {
	if (pc_isdead(&sd))
		return;
	if (const auto it = c.gente.find(sd.status.char_id); it != c.gente.end()) {
		if (now < it->second.graca)
			return;
		it->second.sofreu += reduz < 0 && pct >= 25 ? 1 : 0;
	}
	const int64 max = sd.battle_status.max_hp, mult = pct >= 100 ? 100 : std::clamp<int64>(config_int("dungeon", "dano_pct", 100), 1, 1000);
	if (c.arcano == ARC_DEVIL && pct < 100)   // recebe 50% mais (75% na invertida); de vida cheia, um golpe só não mata
		pct = std::max(pct, std::min(ARC_DEVIL_TETO, pct * (c.abismo >= 6 ? 175 : 150) / 100));
	const int64 dano = std::max<int64>(1, pct >= 100 ? max : max * pct / 100 * mult / 100 * val(c.d->p, "dano", c.dif, 100) / 100 * (100 - (reduz < 0 ? 0 : std::min(REDUZ_TUDO, std::min(reduz, REDUZ_MAX) + efeitos_de(sd).guarda))) / 100);
	mob_data* md = vivo(c.chefe);
	block_list* de = md != nullptr ? static_cast<block_list*>(md) : static_cast<block_list*>(&sd);
	clif_damage(*de, sd, now, 0, 0, dano, 1, DMG_ENDURE, 0, false);
	status_fix_damage(md, &sd, dano, 0, 0);
	if (erro && reduz < 0 && pct >= CICATRIZ_PCT && !pc_isdead(&sd))
		marca_cicatriz(c, sd);
}
bool cobre(const Area& a, int32 x, int32 y) {
	const float dx = x - a.x, dy = y - a.y, d = dx * dx + dy * dy;
	if (a.forma == 1) {
		const float t = a.ang * 3.14159265f / 180, co = std::cos(t), se = std::sin(t);
		return std::fabs(dx * co + dy * se) <= a.r + .501f && std::fabs(dy * co - dx * se) <= a.w + .501f;
	}
	if (d > a.r * a.r + a.r || (a.r0 >= 0 && d <= a.r0 * a.r0 + a.r0))
		return false;
	if (a.forma == 2 && d > 0) {
		const float g = std::fmod(std::atan2(dy, dx) * 180 / 3.14159265f - a.ang + 1080, 360.f);
		return g <= a.w + .01f || g >= 360 - a.w - .01f;
	}
	return true;
}
Area& area(Corrida& c, int32 tipo, float x, float y, float r, t_tick now, t_tick ms, float r0 = -1) {
	Area a;
	a.n = ++c.seq;
	a.tipo = tipo;
	a.x = x; a.y = y; a.r = r; a.r0 = r0;
	a.nasceu = now;
	a.estoura = now + ms;
	c.areas.push_back(a);
	return c.areas.back();
}
/// Nada no chão que vá explodir?
bool limpo(const Corrida& c) { return std::none_of(c.areas.begin(), c.areas.end(), [](const Area& a) { return !a.fundo && a.estoura - a.nasceu < SEMPRE && a.tipo != A_ORBE; }); }
bool ha(const Corrida& c, int32 tipo) { return std::any_of(c.areas.begin(), c.areas.end(), [tipo](const Area& a) { return a.tipo == tipo; }); }
void apaga(Corrida& c, int32 tipo) { c.areas.erase(std::remove_if(c.areas.begin(), c.areas.end(), [tipo](const Area& a) { return a.tipo == tipo; }), c.areas.end()); }
bool de_terra(const Area& a) { return a.tipo > A_TERRA && a.tipo < A_PERTO; }
/// Redução do equipamento contra o golpe do chefe (raça e classe dele) e contra o elemento da dungeon (resistência e elemento da armadura).
int32 reduz_golpe(const map_session_data& sd, const mob_data& md) {
	const auto& b = sd.indexed_bonus;
	return b.subrace[md.status.race] + b.subrace[RC_ALL] + b.subclass[CLASS_BOSS] + b.subclass[CLASS_ALL];
}
struct Tema { const char* nome; e_element el; int32 perto, sala; };
/// elem= da dungeon: o elemento da lança e da onda, e o efeito de cada uma.
const Tema& tema(const Def& d) {
	static const Tema T[] = { { "fogo", ELE_FIRE, EF_FIREHIT, EF_FIREPILLARBOMB }, { "gelo", ELE_WATER, EF_COLDHIT, EF_STORMGUST }, { "mar", ELE_WATER, EF_WATERBALL2, EF_ICECRASH },
		{ "luz", ELE_HOLY, EF_HOLYHIT, EF_GRANDCROSS }, { "trevas", ELE_DARK, EF_HITDARK, EF_GRANDCROSS2 }, { "tempo", ELE_GHOST, EF_NAPALMBEAT, EF_NAPALMVALCAN },
		{ "vento", ELE_WIND, EF_LIGHTBOLT, EF_THUNDERSTORM }, { "terra", ELE_EARTH, EF_STONECURSE, EF_EARTHSPIKE } };
	const auto it = d.p.find("elem");
	for (const Tema& t : T)
		if (it != d.p.end() && it->second == t.nome)
			return t;
	return T[0];
}
int32 reduz_elem(const map_session_data& sd, e_element el) {
	const auto& b = sd.indexed_bonus;
	const status_data& s = sd.battle_status;
	const int32 v = s.def_ele < ELE_ALL && s.ele_lv >= 1 && s.ele_lv <= MAX_ELE_LEVEL ? std::max(0, 100 - elemental_attribute_db.getAttribute(s.ele_lv, el, s.def_ele)) : 0;
	return v + b.subele[el] + b.subele[ELE_ALL] + b.subele_script[el] + b.subele_script[ELE_ALL];
}
/// Leva alguém a outro ponto do mesmo mapa sem recarregar nada, com ou sem client (o unit_warp num personagem é troca de mapa).
void leva(map_session_data& sd, int16 x, int16 y) {
	unit_stop_attack(&sd);
	unit_stop_walking(&sd, USW_FIXPOS);
	if (unit_movepos(&sd, x, y, 0, false))
		clif_blown(&sd);
}
map_session_data* alvo_vivo(const Corrida& c) {
	auto v = dentro(c);
	v.erase(std::remove_if(v.begin(), v.end(), [](map_session_data* s) { return pc_isdead(s); }), v.end());
	return v.empty() ? nullptr : v[rnd() % v.size()];
}

void acaba(Corrida& c, bool ok, const char* por, t_tick now);
void poe_buracos(Corrida& c, t_tick now);

/// Gasta um reviver do grupo; na primeira queda, o Borrowed Minute de alguém (Alquimia, #1518) paga no lugar.
void gasta_vida(Corrida& c, const std::vector<map_session_data*>& gente) {
	if (!c.prova && !c.minuto)
		for (map_session_data* sd : gente)
			if (const int16 i = pc_search_inventory(sd, DG_MINUTO); i >= 0) {
				c.minuto = true;
				pc_delitem(sd, i, 1, 0, 0, LOG_TYPE_CONSUME);
				avisa(c, "{\"k\":\"minuto\",\"q\":" + jtxt(sd->status.name) + "}");
				return;
			}
	--c.vidas;
}

/// Quem caiu levanta em 4 s e gasta um do grupo. Levantar por skill ou item gasta igual; sem nenhum, cai de novo.
void cuida_mortos(Corrida& c, t_tick now) {
	bool todos = true;
	const auto v = dentro(c);
	for (map_session_data* sd : v) {
		Pessoa& p = c.gente[sd->status.char_id];
		p.nome = sd->status.name;
		p.classe = sd->status.class_;
		p.nivel = static_cast<int32>(sd->status.base_level);
		if (pc_isdead(sd)) {
			if (!p.morto) {
				p.morto = true;
				p.caiu = now;
				++p.mortes;
			} else if (c.vidas > 0 && DIFF_TICK(now, p.caiu) >= LEVANTA) {
				p.graca = now + GRACA;
				if (status_revive(sd, 80, 80, 0) != 0) {
					if (etapa(c).tipo != "fuga" && std::max(std::abs(sd->x - c.d->centro[0]), std::abs(sd->y - c.d->centro[1])) > 45)
						leva(*sd, c.d->centro[0], c.d->centro[1]);
					clif_skill_nodamage(sd, *sd, ALL_RESURRECTION, 4);
					gasta_vida(c, v);
					p.morto = false;
				}
			}
		} else if (p.morto) {
			p.morto = false;
			if (c.vidas > 0) {
				gasta_vida(c, v);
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

// ---- campos de distância

/// Distância (x10, 8 direções) de cada célula até `alvo`. 65535 = não chega.
std::vector<uint16> campo(int16 m, const t_xy& alvo) {
	const map_data* md = map_getmapdata(m);
	const int32 xs = md->xs, ys = md->ys;
	std::vector<uint16> d(static_cast<size_t>(xs) * ys, UINT16_MAX);
	std::vector<uint8> anda(d.size());
	for (int32 y = 0; y < ys; ++y)
		for (int32 x = 0; x < xs; ++x)
			anda[x + y * xs] = map_getcell(m, static_cast<int16>(x), static_cast<int16>(y), CELL_CHKPASS) != 0;
	std::priority_queue<std::pair<int32, int32>, std::vector<std::pair<int32, int32>>, std::greater<>> fila;
	d[alvo[0] + alvo[1] * xs] = 0;
	fila.push({ 0, alvo[0] + alvo[1] * xs });
	while (!fila.empty()) {
		const auto [k, n] = fila.top();
		fila.pop();
		if (k > d[n])
			continue;
		const int32 x = n % xs, y = n / xs;
		for (int32 i = 0; i < 8; ++i) {
			const int32 a = x + dirx[i], b = y + diry[i];
			if (a < 0 || b < 0 || a >= xs || b >= ys || !anda[a + b * xs] || (dirx[i] != 0 && diry[i] != 0 && (!anda[a + y * xs] || !anda[x + b * xs])))
				continue;
			const int32 v = k + (dirx[i] != 0 && diry[i] != 0 ? 14 : 10);
			if (v < d[a + b * xs] && v < UINT16_MAX) {
				d[a + b * xs] = static_cast<uint16>(v);
				fila.push({ v, a + b * xs });
			}
		}
	}
	return d;
}
int32 falta(const Corrida& c, const std::vector<uint16>& f, int32 x, int32 y) {
	const int32 xs = map_getmapdata(c.m)->xs, i = x + y * xs;
	return x < 0 || x >= xs || i < 0 || i >= static_cast<int32>(f.size()) ? UINT16_MAX : f[i];
}
/// Desce o campo até `passos` células.
t_xy desce(const Corrida& c, const std::vector<uint16>& f, t_xy p, int32 passos) {
	while (passos-- > 0) {
		t_xy melhor = p;
		int32 v = falta(c, f, p[0], p[1]);
		for (int32 i = 0; i < 8; ++i) {
			const int32 a = p[0] + dirx[i], b = p[1] + diry[i], k = falta(c, f, a, b);
			if (k < v && (dirx[i] == 0 || diry[i] == 0 || (falta(c, f, a, p[1]) != UINT16_MAX && falta(c, f, p[0], b) != UINT16_MAX))) {
				v = k;
				melhor = { static_cast<int16>(a), static_cast<int16>(b) };
			}
		}
		if (melhor == p)
			break;
		p = melhor;
	}
	return p;
}

// ---- mecânicas

using t_usa = std::set<std::string>;
t_usa usa_de(const Etapa& e) { const auto v = parte(txt(e.p, "usa"), ','); return { v.begin(), v.end() }; }
/// Os golpes da etapa com os que o Arcano acrescenta.
t_usa usa_com(const Corrida& c, const Etapa& e) {
	t_usa u = usa_de(e);
	if (e.tipo == "chefe") {
		if (c.arcano == ARC_MOON)
			u.insert("copias");
		if (c.arcano == ARC_CHARIOT)
			u.insert("investida");
		if (!c.emprestado.empty())
			u.insert(c.emprestado);
	}
	return u;
}
std::vector<map_session_data*> de_pe(const Corrida& c) {
	auto v = dentro(c);
	v.erase(std::remove_if(v.begin(), v.end(), [](map_session_data* s) { return pc_isdead(s); }), v.end());
	return v;
}
void avisar(Corrida& c, const char* nome, int32 n, t_tick ate, const std::string& quem = "") { c.av = { nome, quem, n, ate }; }
/// Já é a vez da mecânica? A primeira vem `primeiro` ms depois do começo da etapa. Só entra com o chão limpo e sem outra em andamento.
bool vez(Corrida& c, const char* k, t_tick primeiro, t_tick now) {
	const auto it = c.prox.try_emplace(k, c.desde + primeiro).first;
	return now >= it->second && now >= c.ocupado && limpo(c);
}
/// The Strength: da metade da vida para baixo, tudo nele vem mais rápido. Devolve o intervalo já encurtado.
t_tick pressa(const Corrida& c, t_tick ms) {
	if (c.arcano != ARC_STRENGTH)
		return ms;
	const auto u = c.u.find(c.chefe);
	return u != c.u.end() && u->second.vida * 2 <= u->second.max ? ms * (c.abismo >= 6 ? 50 : 65) / 100 : ms;
}
void feita(Corrida& c, const char* k, t_tick now, t_tick cada, t_tick dura) {
	c.prox[k] = now + std::max(dura + 1500, pressa(c, cada));
	if (c.arcano == ARC_HANGED) {   // logo depois do golpe grande, curar machuca
		c.dor_de = now + dura;
		c.dor_ate = c.dor_de + (c.abismo >= 6 ? 7000 : 5000);
	}
	c.ocupado = now + dura + 600;
	c.brasa = std::max(c.brasa, c.ocupado);   // sem brasa por cima: a saída tem de existir
	c.coroa = c.coroa != 0 ? std::max(c.coroa, c.ocupado) : 0;
}

/// Fogueiras: duas acesas por vez; as outras esperam.
void acende(Corrida& c, t_tick now) {
	auto v = pontos(txt(c.d->p, "fogo"));
	c.areas.erase(std::remove_if(c.areas.begin(), c.areas.end(), [](const Area& a) { return a.tipo == A_FOGO; }), c.areas.end());
	std::vector<int32> livres, novos;
	for (int32 i = 0; i < static_cast<int32>(v.size()); ++i)
		if (v.size() < 4 || std::find(c.fogos.begin(), c.fogos.end(), i) == c.fogos.end())
			livres.push_back(i);
	while (novos.size() < 2 && !livres.empty()) {
		const size_t k = rnd() % livres.size();
		novos.push_back(livres[k]);
		livres.erase(livres.begin() + static_cast<std::ptrdiff_t>(k));
	}
	for (const int32 i : novos)
		area(c, A_FOGO, v[i][0], v[i][1], 3, now, SEMPRE);
	c.fogos = novos;
	c.prox["fogo"] = now + FOGO_CADA;
}

/// Casas seguras: `tipo` ilhas (pontos do mapa), casas (do tabuleiro) ou horas (do relógio). Quem não estiver numa perde `pct`.
void salvos(Corrida& c, const Etapa& e, t_tick now) {
	const std::string tipo = txt(e.p, "tipo");
	const t_tick prazo = val(e.p, "prazo", c.dif, 8000);
	const int32 some = val(e.p, "some", c.dif), g = ++c.grupo_seq, n = std::max(1, val(e.p, "ilhas", c.dif, 1));
	const auto seg = [&](Area& a) {
		a.grupo = g;
		a.pct = val(e.p, "pct", c.dif, 90);
		a.some = some;
	};
	if (tipo == "horas") {
		const int32 r = val(c.d->p, "relogio", 0, 13), h = 1 + rnd() % 12;
		for (int32 i = 1; i <= 12; ++i) {
			const float t = i * 3.14159265f / 6, x = std::round(c.d->centro[0] + r * std::sin(t)), y = std::round(c.d->centro[1] + r * std::cos(t));
			area(c, A_HORA, x, y, 2, now, prazo).grupo = g;
			if (i == h)
				seg(area(c, A_SEGURA, x, y, 2, now, prazo));
		}
		avisar(c, "hora", h, now + prazo);
	} else {
		std::vector<Area> l;
		if (tipo == "casas") {
			const auto t = parte(txt(c.d->p, "tab"), ',');
			const int32 x0 = std::atoi(t[0].c_str()), y0 = std::atoi(t[1].c_str()), lado = std::atoi(t[2].c_str()), q = std::atoi(t[3].c_str());
			std::set<int32> ja;
			while (static_cast<int32>(ja.size()) < std::min(n, q * q))
				ja.insert(rnd() % (q * q));
			for (const int32 i : ja) {
				Area& a = area(c, A_SEGURA, x0 + (i % q) * lado + (lado - 1) / 2.f, y0 + (i / q) * lado + (lado - 1) / 2.f, (lado - 1) / 2.f, now, prazo);
				a.forma = 1;
				a.w = a.r;
				seg(a);
			}
		} else {
			auto v = pontos(txt(e.p, "em"));
			for (int32 i = 0; i < n && !v.empty(); ++i) {
				const size_t k = rnd() % v.size();
				seg(area(c, A_SEGURA, v[k][0], v[k][1], static_cast<float>(val(e.p, "raio", c.dif, 3)), now, prazo));
				v.erase(v.begin() + static_cast<std::ptrdiff_t>(k));
			}
		}
		avisar(c, "salvos", n, now + prazo);
	}
	c.salvo_ate = now + prazo;
}

/// O golpe de uma peça de xadrez na casa de alguém. 1 torre, 2 bispo, 3 cavalo, 4 dama.
void xadrez(Corrida& c, const map_session_data& sd, int32 peca, t_tick now, t_tick ms) {
	const auto t = parte(txt(c.d->p, "tab"), ',');
	const int32 x0 = std::atoi(t[0].c_str()), y0 = std::atoi(t[1].c_str()), lado = std::atoi(t[2].c_str()), q = std::atoi(t[3].c_str());
	const int32 i = std::clamp((sd.x - x0) / lado, 0, q - 1), j = std::clamp((sd.y - y0) / lado, 0, q - 1);
	const float m = (lado - 1) / 2.f, todo = (lado * q - 1) / 2.f;
	const auto ret = [&](float x, float y, float r, float w) {
		Area& a = area(c, A_PERIGO, x, y, r, now, ms);
		a.forma = 1;
		a.w = w;
		a.pct = 70;
	};
	const auto casa = [&](int32 a, int32 b) {
		if (a >= 0 && b >= 0 && a < q && b < q)
			ret(x0 + a * lado + m, y0 + b * lado + m, m, m);
	};
	if (peca == 1 || peca == 4) {
		ret(x0 + todo, y0 + j * lado + m, todo, m);
		ret(x0 + i * lado + m, y0 + todo, m, todo);
	}
	if (peca == 2 || peca == 4)
		for (int32 k = 1; k < q; ++k) {
			casa(i + k, j + k);
			casa(i - k, j - k);
			casa(i + k, j - k);
			casa(i - k, j + k);
		}
	if (peca == 2 || peca == 3)
		casa(i, j);
	if (peca == 3)
		for (int32 a = -2; a <= 2; ++a)
			for (int32 b = -2; b <= 2; ++b)
				if (std::abs(a) + std::abs(b) == 3)
					casa(i + a, j + b);
	avisar(c, "xadrez", peca, now + ms);
}

/// Placas que acendem numa ordem; depois a sala explode uma vez para cada uma, e só a da vez é segura. No Normal, a da vez acende.
t_tick sequencia(Corrida& c, t_tick now) {
	const auto v = pontos(txt(c.d->p, "placas"));
	const int32 n = 3 + c.dif;
	const t_tick mostra = 900, passo = PLACA_PASSO[c.dif], ini = n * mostra + 900, dura = ini + n * passo;
	for (const t_xy& p : v)
		area(c, A_PLACA, p[0], p[1], PLACA_R, now, dura);
	int32 antes = -1;
	for (int32 k = 0; k < n; ++k) {
		int32 i = antes;
		while (i == antes)
			i = rnd() % static_cast<int32>(v.size());
		antes = i;
		area(c, A_MOSTRA, v[i][0], v[i][1], PLACA_R, now + k * mostra, mostra - 150);
		Area& a = area(c, A_SEGURA, v[i][0], v[i][1], PLACA_R, now + ini + k * passo, passo);
		a.grupo = ++c.grupo_seq;
		a.pct = PCT_PLACA;
		a.some = c.dif > 0 ? 1 : 0;   // do Difícil em diante, é de memória
	}
	avisar(c, "sequencia", n, now + dura);
	return dura;
}
/// Uma parede de explosões atravessa a sala, com um vão só.
t_tick muralha(Corrida& c, t_tick now) {
	const int32 r = sala(c), vao = MURO_VAO[c.dif], n = r * 2 / 5 + 1, g = rnd() % (r + 1) - r / 2, sentido = rnd() % 2 != 0 ? 1 : -1;
	const bool deitada = rnd() % 2 != 0;   // anda de norte a sul
	const t_tick passo = 380 - c.dif * 30, enche = 1500;
	for (int32 i = 0; i < n; ++i)
		for (int32 l = 0; l < 2; ++l) {
			const float a0 = l == 0 ? static_cast<float>(-r) : static_cast<float>(g + vao + 1), a1 = l == 0 ? static_cast<float>(g - vao - 1) : static_cast<float>(r);
			if (a1 <= a0)
				continue;
			const float meio = (a0 + a1) / 2, onde = static_cast<float>(sentido * (-r + i * 5));
			Area& a = area(c, A_PERIGO, c.d->centro[0] + (deitada ? meio : onde), c.d->centro[1] + (deitada ? onde : meio), (a1 - a0) / 2, now + i * passo, enche);
			a.forma = 1;
			a.ang = deitada ? 0.f : 90.f;
			a.w = 2;
			a.pct = PCT_MURO;
			a.cedo = true;
		}
	const t_tick dura = (n - 1) * passo + enche;
	avisar(c, "muralha", 0, now + dura);
	return dura;
}
/// Um raio marca alguém, que o leva até um para-raios apagado.
bool marca_raio(Corrida& c, t_tick now) {
	const map_session_data* sd = alvo_vivo(c);
	if (sd == nullptr || ha(c, A_RAIO))
		return false;
	if (std::none_of(c.areas.begin(), c.areas.end(), [](const Area& a) { return a.tipo == A_PARARAIO && a.w == 0; }))
		for (Area& a : c.areas)
			if (a.tipo == A_PARARAIO)
				a.w = 0;
	Area& a = area(c, A_RAIO, sd->x, sd->y, 3, now, RAIO_MS[c.dif]);
	a.dono = sd->status.char_id;
	a.gid = sd->id;
	avisar(c, "raio", 0, now + RAIO_MS[c.dif], sd->status.name);
	manda_areas(c, now);
	return true;
}
/// Minérios à vista: um para cada um que falta entregar, no máximo um por pessoa e mais um.
void minerios(Corrida& c, int32 faltam, t_tick now) {
	const auto v = pontos(txt(c.d->p, "minerio"));
	int32 ja = 0, gente = 0;
	for (const map_session_data* sd : de_pe(c)) {
		++gente;
		ja += c.gente[sd->status.char_id].carga ? 1 : 0;
	}
	std::vector<t_xy> livres;
	for (const t_xy& p : v)
		if (std::any_of(c.areas.begin(), c.areas.end(), [&p](const Area& a) { return a.tipo == A_ORBE && a.x == p[0] && a.y == p[1]; }))
			++ja;
		else
			livres.push_back(p);
	bool pos = false;
	for (faltam = std::min(faltam, gente + 1); ja < faltam && !livres.empty(); ++ja) {
		const size_t k = rnd() % livres.size();
		area(c, A_ORBE, livres[k][0], livres[k][1], ORBE_R, now, SEMPRE);
		livres.erase(livres.begin() + static_cast<std::ptrdiff_t>(k));
		pos = true;
	}
	if (!ha(c, A_FORJA)) {
		t_xy f;
		ponto(txt(c.d->p, "forja"), '.', f);
		area(c, A_FORJA, f[0], f[1], 3, now, SEMPRE);
		pos = true;
	}
	if (pos)
		manda_areas(c, now);
}
void larga_tudo(Corrida& c) {
	for (auto& [cid, p] : c.gente)
		p.carga = p.errou = false;
	apaga(c, A_ORBE);
	apaga(c, A_FORJA);
}
/// Célula livre mais perto de x,y.
t_xy perto_de(const Corrida& c, int32 x, int32 y) {
	for (int32 r = 0; r < 12; ++r)
		for (int32 a = -r; a <= r; ++a)
			for (int32 b = -r; b <= r; ++b)
				if (std::max(std::abs(a), std::abs(b)) == r && map_getcell(c.m, static_cast<int16>(x + a), static_cast<int16>(y + b), CELL_CHKPASS))
					return { static_cast<int16>(x + a), static_cast<int16>(y + b) };
	return c.d->centro;
}
/// Cinco iguais: todos trocam de lugar, e o verdadeiro aparece marcado por um instante.
void embaralha(Corrida& c, t_tick now) {
	std::vector<int32> l = { c.chefe };
	for (const auto& [gid, u] : c.u)
		if (u.papel == COPIA && vivo(gid) != nullptr)
			l.push_back(gid);
	while (static_cast<int32>(l.size()) <= COPIAS) {
		const int32 gid = nasce(c, c.d->chefe, c.d->centro, MILHAO, COPIA);
		if (gid == 0)
			break;
		c.u[gid].imune = true;
		modo(*map_id2md(gid), c.u[gid].modo & ~(MD_CANMOVE | MD_CANATTACK | MD_AGGRESSIVE));
		l.push_back(gid);
	}
	const int32 ini = rnd() % 360, r = std::min(11, sala(c) / 2);
	for (size_t i = l.size(); i > 1; --i)
		std::swap(l[i - 1], l[rnd() % i]);
	for (size_t i = 0; i < l.size(); ++i) {
		const float t = (ini + static_cast<int32>(i) * 360 / static_cast<int32>(l.size())) * 3.14159265f / 180;
		const t_xy p = perto_de(c, static_cast<int32>(std::round(c.d->centro[0] + r * std::cos(t))), static_cast<int32>(std::round(c.d->centro[1] + r * std::sin(t))));
		if (mob_data* md = vivo(l[i]); md != nullptr) {
			unit_stop_walking(md, USW_FIXPOS);
			unit_warp(md, c.m, p[0], p[1], CLR_TELEPORT);
		}
	}
	c.mostra_ate = now + 2600 - c.dif * 400;
	avisar(c, "copias", 0, c.mostra_ate);
}

/// Dá para sair de tudo o que está no chão? Anda com a pessoa, explosão a explosão: em cada uma, sobra alguma célula livre aonde ela já pode ter chegado?
bool tem_saida(const Corrida& c, const map_session_data& sd, t_tick now, t_tick atraso) {
	constexpr int32 R = 22, L = R * 2 + 1;
	const auto p = c.gente.find(sd.status.char_id);
	const int32 polo = p != c.gente.end() ? p->second.polo : 0;
	std::vector<const Area*> l;
	for (const Area& a : c.areas)
		if (a.tipo == A_PERIGO || a.tipo == A_REDEMOINHO || a.tipo == A_SEGURA || a.tipo == A_DIVIDE || a.tipo == (polo == 1 ? A_SOL : A_LUA) || (a.tipo == A_BOMBA && a.gid != sd.id))
			l.push_back(&a);
	std::stable_sort(l.begin(), l.end(), [](const Area* a, const Area* b) { return a->estoura < b->estoura; });
	std::vector<uint8> esta(static_cast<size_t>(L) * L, 0), anda(esta.size());
	for (int32 i = 0; i < L * L; ++i) {
		const int16 x = static_cast<int16>(sd.x + i % L - R), y = static_cast<int16>(sd.y + i / L - R);
		anda[i] = map_getcell(c.m, x, y, CELL_CHKPASS) != 0 && std::none_of(c.areas.begin(), c.areas.end(), [x, y](const Area& a) { return (a.tipo == A_ABISMO || a.tipo == A_AGUA || a.tipo == A_BARREIRA) && cobre(a, x, y); });
	}
	esta[R * L + R] = 1;
	t_tick t = now + atraso;
	const t_tick celula = std::max<t_tick>(60, sd.battle_status.speed) * 12 / 10;   // folga de 20%: nem todo passo é reto
	for (size_t i = 0; i < l.size();) {
		const t_tick quando = l[i]->estoura;
		for (; t + celula <= quando; t += celula) {
			std::vector<uint8> nova = esta;
			for (int32 y = 1; y < L - 1; ++y)
				for (int32 x = 1; x < L - 1; ++x)
					if (esta[y * L + x] != 0)
						for (int32 d = 0; d < 8; ++d)
							if (const int32 q = (y + diry[d]) * L + x + dirx[d]; anda[q] != 0)
								nova[q] = 1;
			if (nova == esta) {
				t = std::max(t, quando - (quando - t) % celula);
				break;
			}
			esta = std::move(nova);
		}
		std::vector<const Area*> agora;
		for (; i < l.size() && l[i]->estoura < quando + 120; ++i)
			agora.push_back(l[i]);
		bool alguma = false;
		for (int32 k = 0; k < L * L; ++k) {
			if (esta[k] == 0)
				continue;
			const int32 x = sd.x + k % L - R, y = sd.y + k / L - R;
			bool pede = false, certo = false, ruim = false;
			for (const Area* a : agora) {
				const bool em = cobre(*a, x, y);
				if (a->tipo == A_PERIGO || a->tipo == A_REDEMOINHO || a->tipo == A_BOMBA)
					ruim = ruim || em;
				else {
					pede = true;
					certo = certo || em;
				}
			}
			esta[k] = !ruim && (!pede || certo);
			alguma = alguma || esta[k] != 0;
		}
		if (!alguma)
			return false;
	}
	return true;
}
/// Agora é preciso ficar num lugar pequeno (ponto, terreno, lanterna, colado nele), defender alguém ou correr atrás de alvos com prazo: o Abismo pega mais leve aqui.
bool preso(const Corrida& c, const Etapa& e) {
	return c.cor_max > 0 || e.tipo == "dominar" || e.tipo == "escolta" || e.tipo == "selos" || std::any_of(c.areas.begin(), c.areas.end(), [](const Area& a) { return a.tipo == A_PERTO || a.tipo == A_LUZ || de_terra(a); });
}
/// Abismo (III em diante): uma segunda mecânica por cima do que já está no chão. Só fica se todo mundo ainda tiver para onde ir.
void dupla(Corrida& c, const Etapa& e, t_tick now) {
	if (c.abismo < geral("ab_dupla") || (e.tipo != "chefe" && e.tipo != "selos") || c.coroa_fase != 0 || ha(c, A_PLACA) || now < c.prox.try_emplace("dupla", c.desde + 6000).first->second)
		return;
	const t_tick enche = val(c.d->p, "reacao", c.dif, 2000), atraso = std::clamp<t_tick>(config_int("dungeon", "bot_ms", 600) + c.abismo * geral("ab_bot"), 0, 5000);
	// precisa haver algo de que fugir, ainda com tempo: é isso que faz duas
	if (std::none_of(c.areas.begin(), c.areas.end(), [now, enche](const Area& a) { return !a.fundo && a.estoura - a.nasceu < SEMPRE && a.tipo != A_ORBE && a.tipo != A_MOSTRA && a.estoura - now >= enche - 400; }))
		return;
	const auto gente = de_pe(c);
	if (gente.empty())
		return;
	const bool leve = preso(c, e);
	const bool livre = std::none_of(c.areas.begin(), c.areas.end(), [](const Area& a) { return a.tipo == A_SEGURA || a.tipo == A_DIVIDE || a.tipo == A_SOL || a.tipo == A_LUA || a.tipo == A_BOMBA || a.tipo == A_RAIO || a.tipo == A_REDEMOINHO || a.tipo == A_LUZ || a.tipo == A_COBRE; });
	for (int32 vezes = 0; vezes < 6; ++vezes) {
		const size_t antes = c.areas.size();
		const int32 qual = rnd() % (c.abismo >= 6 && !leve ? 4 : 2);
		t_tick dura = enche;
		if (qual == 0)
			for (int32 i = 0; i < (leve ? 2 : std::min(5, 2 + c.abismo / 3)); ++i) {
				const map_session_data* sd = gente[rnd() % gente.size()];
				area(c, A_PERIGO, sd->x + (i == 0 ? 0 : rnd() % 13 - 6), sd->y + (i == 0 ? 0 : rnd() % 13 - 6), 3.f, now + i * 250, enche);
				dura = enche + i * 250;
			}
		else if (qual == 1)
			for (int32 i = 0; i < (leve ? 1 : 2 + c.abismo / 5); ++i) {
				const map_session_data* sd = gente[rnd() % gente.size()];
				Area& a = area(c, A_PERIGO, sd->x, sd->y, sala(c) * 2, now + i * 300, enche);
				a.forma = 1;
				a.ang = static_cast<float>(rnd() % 12 * 15);
				a.w = 1;
				a.pct = 70;
				dura = enche + i * 300;
			}
		else if (qual == 2) {   // uma grade só, sem a segunda metade
			const bool deitada = rnd() % 2 != 0;
			for (int32 k = -sala(c) / 6; k <= sala(c) / 6; ++k) {
				Area& a = area(c, A_PERIGO, c.d->centro[0] + (deitada ? 0.f : k * 6.f), c.d->centro[1] + (deitada ? k * 6.f : 0.f), sala(c), now, enche + 300);
				a.forma = 1;
				a.ang = deitada ? 0.f : 90.f;
				a.w = 1;
				a.pct = 70;
			}
			dura = enche + 300;
		} else if (livre) {
			const map_session_data* sd = gente[rnd() % gente.size()];
			dura = 5500;
			area(c, A_DIVIDE, sd->x, sd->y, 3, now, dura);
		} else
			continue;
		if (std::all_of(gente.begin(), gente.end(), [&](const map_session_data* s) { return tem_saida(c, *s, now, atraso); })) {
			++c.duplas;
			c.prox["dupla"] = now + std::max(5000, 12000 - c.abismo * 500) * (leve ? 2 : 1);
			c.ocupado = std::max(c.ocupado, now + dura + 400);
			c.brasa = std::max(c.brasa, now + dura + 400);
			if (now >= c.av.ate && qual == 3)
				avisar(c, "partilha", 0, now + dura);
			else if (now >= c.av.ate)
				avisar(c, "dupla", 0, now + dura);
			manda_areas(c, now);
			return;
		}
		c.areas.resize(antes);
	}
	c.prox["dupla"] = now + 1500;   // sem lugar para mais nada agora
}

/// As mecânicas grandes, uma de cada vez.
void grandes(Corrida& c, const Etapa& e, const t_usa& usa, t_tick now) {
	const auto tem = [&usa](const char* g) { return usa.count(g) != 0; };
	const t_tick enche = val(c.d->p, "reacao", c.dif, 2000);
	const float cx = c.d->centro[0], cy = c.d->centro[1];
	const auto gente = de_pe(c);
	if (gente.empty())
		return;
	map_session_data* sd = gente[rnd() % gente.size()];
	if (tem("ponteiro") && vez(c, "ponteiro", 5000, now)) {
		const int32 maos = c.dif == 2 ? 3 : 2, sentido = rnd() % 2 != 0 ? 1 : -1, ini = rnd() % 360;
		for (int32 i = 0; i < MAO_PASSOS[c.dif]; ++i)
			for (int32 k = 0; k < maos; ++k) {
				Area& a = area(c, A_PERIGO, cx, cy, sala(c), now + i * MAO_CADA[c.dif], MAO_ENCHE[c.dif]);
				a.forma = 2;
				a.ang = static_cast<float>(((ini + sentido * i * 2 * MAO_MEIA[c.dif] + k * 360 / maos) % 360 + 360) % 360);
				a.w = static_cast<float>(MAO_MEIA[c.dif]);
				a.pct = 55;
			}
		const t_tick dura = (MAO_PASSOS[c.dif] - 1) * MAO_CADA[c.dif] + MAO_ENCHE[c.dif];
		avisar(c, "ponteiro", sentido, now + dura);
		feita(c, "ponteiro", now, 17000 - c.dif * 1500, dura);
		manda_areas(c, now);
	}
	if (tem("grade") && vez(c, "grade", 7000, now)) {
		const float ang = rnd() % 2 != 0 ? 0.f : 90.f;
		for (int32 v = 0; v < 2; ++v)
			for (int32 k = -sala(c) / 6; k <= sala(c) / 6; ++k) {
				const float d = k * 6 + v * 3.f;
				Area& a = area(c, A_PERIGO, ang == 0 ? cx : cx + d, ang == 0 ? cy + d : cy, sala(c), now + v * enche, enche);
				a.forma = 1;
				a.ang = ang;
				a.w = 1;
				a.pct = 70;
			}
		avisar(c, "grade", 0, now + 2 * enche);
		feita(c, "grade", now, 15000, 2 * enche);
		manda_areas(c, now);
	}
	if (tem("xadrez") && vez(c, "xadrez", 3500, now)) {
		const t_tick ms = enche + 500;
		xadrez(c, *sd, 1 + rnd() % (c.dif > 0 || val(e.p, "ate", c.dif) == 0 ? 4 : 3), now, ms);
		feita(c, "xadrez", now, ms + 3600 - c.dif * 600, ms);
		manda_areas(c, now);
	}
	if (tem("polar") && vez(c, "polar", 9000, now)) {
		const t_tick ms = enche + 3400;
		const float ang = static_cast<float>(rnd() % 4 * 90);
		int32 p = rnd() % 2;
		for (map_session_data* s : gente)
			c.gente[s->status.char_id].polo = 1 + (p++ % 2);
		for (int32 k = 0; k < 2; ++k) {
			Area& a = area(c, k == 0 ? A_SOL : A_LUA, cx, cy, sala(c), now, ms);
			a.forma = 2;
			a.ang = std::fmod(ang + k * 180, 360.f);
			a.w = 90;
		}
		avisar(c, "polar", 0, now + ms);
		feita(c, "polar", now, 19000, ms);
		manda_areas(c, now);
	}
	if (tem("partilha") && vez(c, "partilha", 8000, now)) {
		area(c, A_DIVIDE, sd->x, sd->y, 3, now, 5500);
		avisar(c, "partilha", 0, now + 5500);
		feita(c, "partilha", now, 20000, 5500);
		manda_areas(c, now);
	}
	if (tem("bomba") && vez(c, "bomba", 13000, now)) {
		Area& a = area(c, A_BOMBA, sd->x, sd->y, 4, now, 5500);
		a.dono = sd->status.char_id;
		a.gid = sd->id;
		avisar(c, "bomba", 0, now + 5500, sd->status.name);
		feita(c, "bomba", now, 17000, 5500);
		manda_areas(c, now);
	}
	if (tem("puxao") && vez(c, "puxao", 6000, now)) {
		area(c, A_REDEMOINHO, cx, cy, 5, now, 5200);
		c.puxoes = 3;
		c.puxa_em = now + 1000;
		avisar(c, "puxao", 0, now + 5200);
		feita(c, "puxao", now, 17000 - c.dif * 1500, 5200);
		manda_areas(c, now);
	}
	if (tem("sequencia") && vez(c, "sequencia", 7000, now)) {
		const t_tick dura = sequencia(c, now);
		feita(c, "sequencia", now, dura + 11000 - c.dif * 1500, dura);
		manda_areas(c, now);
	}
	if (tem("muralha") && vez(c, "muralha", 5000, now)) {
		const t_tick dura = muralha(c, now);
		feita(c, "muralha", now, dura + 7000 - c.dif * 1200, dura);
		manda_areas(c, now);
	}
	if (tem("salvos") && vez(c, "salvos", 12000, now)) {
		salvos(c, e, now);
		feita(c, "salvos", now, 24000 - c.dif * 2000, c.salvo_ate - now);
		manda_areas(c, now);
	}
}

/// O que corre o tempo todo: frio, bomba que anda com a pessoa, puxões, água e barreiras.
void clima(Corrida& c, const Etapa& e, t_tick now) {
	const t_usa usa = usa_de(e);
	const auto gente = de_pe(c);
	if (usa.count("frio") != 0) {
		if (e.tipo != "selos" && now >= c.prox.try_emplace("fogo", 0).first->second) {
			acende(c, now);
			manda_areas(c, now);
		}
		for (map_session_data* sd : gente) {
			Pessoa& p = c.gente[sd->status.char_id];
			const bool perto = std::any_of(c.areas.begin(), c.areas.end(), [sd](const Area& a) { return a.tipo == A_FOGO && cobre(a, sd->x, sd->y); });
			if (p.frio_em == 0)
				p.frio_em = now + FRIO_CADA[c.dif];
			if (perto) {
				if (now >= p.frio_em || p.frio_em > now + 400) {
					p.frio = std::max(0, p.frio - 1);
					p.frio_em = now + 400;
				}
				if (p.frio == 0)
					p.frio_em = now + 400;
			} else if (now >= p.frio_em) {
				if (p.frio >= FRIO_MAX) {
					fere(c, *sd, PCT_FRIO, now, reduz_elem(*sd, ELE_WATER));
					p.frio_em = now + 1000;
				} else {
					++p.frio;
					p.frio_em = now + FRIO_CADA[c.dif];
				}
			}
			p.aquece = p.frio >= FRIO_VAI || (p.aquece && p.frio > FRIO_VOLTA);
		}
	}
	if (const int32 cada = val(c.d->p, "coracao_cura", c.dif); cada > 0 && c.coracao != 0 && now >= c.reza) {   // quem fica perto o mantém de pé
		const mob_data* md = vivo(c.coracao);
		if (md != nullptr && c.cor_vida > 0 && c.cor_vida < c.cor_max && std::any_of(gente.begin(), gente.end(), [md](const map_session_data* s) { return distance_bl(s, md) <= REZA_PERTO; })) {
			++c.cor_vida;
			clif_skill_nodamage(md, *md, AL_HEAL, 1);
		}
		c.reza = now + cada;
	}
	for (Area& a : c.areas)
		if (a.gid != 0)
			if (const block_list* bl = map_id2bl(a.gid); bl != nullptr && bl->m == c.m) {
				a.x = bl->x;
				a.y = bl->y;
			}
	if (c.chao_em != 0 && now >= c.chao_em) {   // o chão que caiu não volta; com encolhe=, ele continua caindo
		apaga(c, A_ABISMO);
		poe_buracos(c, now);
		area(c, A_ABISMO, c.d->centro[0], c.d->centro[1], static_cast<float>(sala(c) + 6), now, SEMPRE, static_cast<float>(c.chao));
		const t_tick cada = val(e.p, "encolhe", c.dif);
		c.chao_em = 0;
		if (cada > 0 && c.chao > CHAO_MIN) {
			--c.chao;
			c.chao_em = now + cada;
		}
		manda_areas(c, now);
	}
	const bool escuro = ha(c, A_LUZ) && now >= c.desde + 4000;
	bool pegou = false;
	for (map_session_data* sd : gente) {   // pegar e entregar é só passar por cima
		Pessoa& p = c.gente[sd->status.char_id];
		if (p.carga) {
			if (std::any_of(c.areas.begin(), c.areas.end(), [sd](const Area& a) { return a.tipo == A_FORJA && cobre(a, sd->x, sd->y); })) {
				p.carga = false;
				++c.entregue;
				clif_specialeffect(sd, EF_REFINEOK, AREA);
				pegou = true;
			}
			continue;
		}
		const auto o = std::find_if(c.areas.begin(), c.areas.end(), [sd](const Area& a) { return a.tipo == A_ORBE && cobre(a, sd->x, sd->y); });
		if (o == c.areas.end())
			continue;
		if (o->estoura - o->nasceu < SEMPRE)   // alma: cura quem a recolhe
			status_percent_heal(sd, 6, 6);
		else
			p.carga = true;
		clif_specialeffect(sd, EF_ABSORBSPIRITS, AREA);
		c.areas.erase(o);
		pegou = true;
	}
	if (pegou)
		manda_areas(c, now);
	if (c.puxoes > 0 && now >= c.puxa_em) {
		--c.puxoes;
		c.puxa_em = now + 1200;
		for (map_session_data* sd : gente) {   // cada puxão arrasta até 4 células para o centro, sem atravessar parede
			t_xy p = { sd->x, sd->y };
			for (int32 i = 0; i < 4; ++i) {
				const int32 dx = c.d->centro[0] - p[0], dy = c.d->centro[1] - p[1];
				if (std::max(std::abs(dx), std::abs(dy)) <= 2)
					break;
				const t_xy q = { static_cast<int16>(p[0] + (dx > 0) - (dx < 0)), static_cast<int16>(p[1] + (dy > 0) - (dy < 0)) };
				if (!map_getcell(c.m, q[0], q[1], CELL_CHKPASS))
					break;
				p = q;
			}
			if (p != t_xy{ sd->x, sd->y } && unit_movepos(sd, p[0], p[1], 0, false))
				clif_blown(sd);
		}
	}
	for (map_session_data* sd : gente) {
		Pessoa& p = c.gente[sd->status.char_id];
		if (now >= p.queima_em && std::any_of(c.areas.begin(), c.areas.end(), [sd](const Area& a) { return (a.tipo == A_AGUA || a.tipo == A_BARREIRA) && cobre(a, sd->x, sd->y); })) {
			fere(c, *sd, PCT_AGUA, now);
			p.queima_em = now + 1000;
		}
		if (now < p.queima_em)
			continue;
		int32 pct = p.carga ? PCT_CARGA : 0;
		if (std::any_of(c.areas.begin(), c.areas.end(), [sd](const Area& a) { return a.tipo == A_ABISMO && cobre(a, sd->x, sd->y); }))
			pct += PCT_ABISMO;
		if (escuro && std::none_of(c.areas.begin(), c.areas.end(), [sd](const Area& a) { return a.tipo == A_LUZ && cobre(a, sd->x, sd->y); }))
			pct += PCT_ESCURO[c.dif];
		if (p.errou)
			pct += PCT_ENGANO;
		p.errou = false;
		if (pct > 0) {
			fere(c, *sd, pct, now);
			p.queima_em = now + 1000;
		}
	}
}

/// As gêmeas: quem está mais ferida fica protegida até a outra alcançar; no fim, as duas têm de cair juntas.
void irmas(Corrida& c, const Etapa& e, t_tick now) {
	mob_data* a = vivo(c.chefe);
	mob_data* b = vivo(c.chefe2);
	if (a == nullptr || b == nullptr)
		return;
	Unid& ua = c.u[c.chefe];
	Unid& ub = c.u[c.chefe2];
	const int64 dif = ua.vida * 1000 / ua.max - ub.vida * 1000 / ub.max;   // > 0: b está mais ferida
	const auto cuida = [&](Unid& u, int64 atras) { u.imune = atras >= FOLGA_IRMAS[c.dif] || (u.imune && atras > 10); };
	cuida(ub, dif);
	cuida(ua, -dif);
	if (val(e.p, "ate", c.dif) != 0)
		return;
	const auto levanta = [&](mob_data* md, Unid& u, const Unid& outra) {
		if (u.vida > u.piso || outra.vida <= outra.piso) {
			u.caiu = 0;
			return;
		}
		if (u.caiu == 0)
			u.caiu = now;
		avisar(c, "juntas", md->id == c.chefe ? 2 : 1, u.caiu + JUNTAS[c.dif]);   // n: qual ainda falta
		if (now - u.caiu >= JUNTAS[c.dif]) {
			u.vida = u.max / 100 * 12;
			u.caiu = 0;
			barra(*md, u);
			clif_skill_nodamage(md, *md, ALL_RESURRECTION, 4);
		}
	};
	levanta(a, ua, ub);
	levanta(b, ub, ua);
}

// ---- etapas

void solta_onda(Corrida& c, const Etapa& e, t_tick now) {
	const auto em = pontos(txt(e.p, "em"));
	const int32 mob = val(e.p, "mob", c.dif), n = val(e.p, "qtd", c.dif);
	for (int32 i = 0; i < n; ++i)
		if (const int32 gid = nasce(c, i % 2 != 0 ? val(e.p, "mob2", c.dif, mob) : mob, em[i % em.size()], val(e.p, "vida", c.dif) * MILHAO, ONDA); gid != 0 && e.tipo == "defender") {
			Unid& u = c.u[gid];   // só anda: quem chega faz o estrago
			u.rumo = static_cast<int32>(i % em.size()) % static_cast<int32>(c.campos.size());
			modo(*map_id2md(gid), u.modo & ~(MD_AGGRESSIVE | MD_CANATTACK | MD_ASSIST | MD_CHANGECHASE));
		}
	++c.onda;
	c.prazo = now;
}
void solta_selos(Corrida& c, const Etapa& e, t_tick now) {
	tira_papel(c, SELO);
	c.selos.clear();
	c.selo_xy.clear();
	c.aceso = 0;
	c.areas.erase(std::remove_if(c.areas.begin(), c.areas.end(), [](const Area& a) { return a.tipo == A_FOGO; }), c.areas.end());
	for (const auto& s : parte(txt(e.p, "m"), ',')) {
		t_xy p;
		ponto(s.substr(s.find('@') + 1), '.', p);
		if (const int32 gid = nasce(c, std::atoi(s.c_str()), p, vida_chefe(c) / 1000 * val(e.p, "vida", c.dif), SELO); gid != 0) {
			mob_data* md = map_id2md(gid);
			modo(*md, c.u[gid].modo & ~MD_CANMOVE);
			c.selos.push_back(gid);
			c.selo_xy.push_back(p);
		}
	}
	if (c.dif > 0 && val(e.p, "livre", 0) == 0)   // Difícil e Pesadelo: ordem sorteada
		for (size_t i = c.selos.size(); i > 1; --i)
			std::swap(c.selos[i - 1], c.selos[rnd() % i]);
	c.prazo = now + val(e.p, "prazo", c.dif);
}
/// Fuga: a maré vem do começo do corredor, de nó em nó. Cada portão tem guardas do lado de cá; a barreira cai com eles.
void prepara_fuga(Corrida& c, const Etapa& e, t_tick now) {
	t_xy fim;
	ponto(txt(e.p, "ate"), '.', fim);
	c.campos = { campo(c.m, fim) };
	const auto& f = c.campos[0];
	c.rota = { c.d->entra };
	while (true) {
		const t_xy p = desce(c, f, c.rota.back(), FUGA_NO);
		if (p == c.rota.back())
			break;
		c.rota.push_back(p);
	}
	c.portoes.clear();
	c.portao = c.agua = 0;
	c.agua_em = now + val(e.p, "folga", c.dif, 9000);
	for (const std::string& q : parte(txt(e.p, "portoes"), ',')) {   // x.y.raio
		t_xy p;
		int32 r = 0;
		if (!ponto(q, '.', p, &r))
			continue;
		Corrida::Portao g;
		g.dist = falta(c, f, p[0], p[1]);
		t_xy onde = c.rota.front();
		for (const t_xy& r : c.rota)
			if (std::abs(falta(c, f, r[0], r[1]) - g.dist - 140) < std::abs(falta(c, f, onde[0], onde[1]) - g.dist - 140))
				onde = r;
		for (int32 i = 0; i < val(e.p, "qtd", c.dif); ++i)
			if (const int32 gid = nasce(c, i % 2 != 0 ? val(e.p, "mob2", c.dif, val(e.p, "mob", c.dif)) : val(e.p, "mob", c.dif), onde, val(e.p, "vida", c.dif) * MILHAO, ONDA); gid != 0)
				g.guardas.push_back(gid);
		g.area = area(c, A_BARREIRA, p[0], p[1], static_cast<float>(r), now, SEMPRE).n;
		c.portoes.push_back(std::move(g));
	}
}
bool foge(Corrida& c, const Etapa& e, t_tick now) {
	const auto& f = c.campos[0];
	bool mudou = false;
	if (c.portao < c.portoes.size() && std::none_of(c.portoes[c.portao].guardas.begin(), c.portoes[c.portao].guardas.end(), [](int32 g) { return vivo(g) != nullptr; })) {
		const int32 n = c.portoes[c.portao++].area;
		c.areas.erase(std::remove_if(c.areas.begin(), c.areas.end(), [n](const Area& a) { return a.n == n; }), c.areas.end());
		mudou = true;
	}
	if (now >= c.agua_em && c.agua < c.rota.size()) {
		const t_xy& p = c.rota[c.agua++];
		area(c, A_AGUA, p[0], p[1], static_cast<float>(val(e.p, "largura", 0, 11)), now, SEMPRE);
		c.agua_em = now + val(e.p, "passo", c.dif, 1500) * (c.portao < c.portoes.size() ? 2 : 1);   // com portão fechado, vem mais devagar
		int32 quantas = 0;
		for (size_t i = c.areas.size(); i-- > 0;)
			if (c.areas[i].tipo == A_AGUA && ++quantas > 7)
				c.areas.erase(c.areas.begin() + static_cast<std::ptrdiff_t>(i));
		mudou = true;
	}
	const auto gente = de_pe(c);
	const int32 frente = c.agua > 0 ? falta(c, f, c.rota[c.agua - 1][0], c.rota[c.agua - 1][1]) : UINT16_MAX;
	map_session_data* chegou = nullptr;
	for (map_session_data* sd : gente) {
		Pessoa& p = c.gente[sd->status.char_id];
		const int32 d = falta(c, f, sd->x, sd->y);
		if (d <= 60 && c.portao >= c.portoes.size())
			chegou = sd;
		if (d > frente + 200 && now >= p.queima_em) {   // ficou para trás da água desenhada
			fere(c, *sd, PCT_AGUA, now);
			p.queima_em = now + 1000;
		}
	}
	if (mudou)
		manda_areas(c, now);
	if (chegou == nullptr)
		return false;
	for (map_session_data* sd : gente)   // o grupo chega junto
		if (falta(c, f, sd->x, sd->y) > 100)
			leva(*sd, chegou->x, chegou->y);
	c.areas.clear();
	return true;
}
/// A lanterna, com a luz presa nela. `onde`: onde nasce, se ainda não existe.
void acende_luz(Corrida& c, const t_xy& onde, t_tick now) {
	if (vivo(c.luz) == nullptr) {
		if ((c.luz = nasce(c, val(c.d->p, "lanterna", c.dif), onde, MILHAO, LANTERNA)) == 0)
			return;
		c.u[c.luz].imune = true;
		mob_data* md = map_id2md(c.luz);
		modo(*md, c.u[c.luz].modo & ~(MD_CANATTACK | MD_AGGRESSIVE));
	}
	const mob_data* md = map_id2md(c.luz);
	if (!ha(c, A_LUZ))
		area(c, A_LUZ, md->x, md->y, static_cast<float>(val(c.d->p, "luz", c.dif, 7)), now, SEMPRE).gid = c.luz;
}
/// Escolta: a lanterna anda de nó em nó enquanto houver alguém na luz e nenhum inimigo dentro dela.
bool escolta(Corrida& c, const Etapa& e, t_tick now) {
	mob_data* md = vivo(c.luz);
	if (md == nullptr || c.rota.empty())
		return true;
	const int32 r = val(c.d->p, "luz", c.dif, 7);
	const auto gente = de_pe(c);
	bool inimigo = false;
	for (const auto& [gid, u] : c.u)
		if (const mob_data* m = u.papel == ONDA ? vivo(gid) : nullptr; m != nullptr)
			inimigo = inimigo || distance_bl(m, md) <= r;
	c.disputa = inimigo;
	c.luz_para = inimigo || std::none_of(gente.begin(), gente.end(), [md, r](const map_session_data* s) { return distance_bl(s, md) <= r; });
	while (c.luz_no + 1 < c.rota.size() && std::max(std::abs(md->x - c.rota[c.luz_no][0]), std::abs(md->y - c.rota[c.luz_no][1])) <= 1)
		++c.luz_no;
	if (c.luz_para)
		unit_stop_walking(md, USW_FIXPOS);
	else if (md->ud.walktimer == INVALID_TIMER)
		unit_walktoxy(md, c.rota[c.luz_no][0], c.rota[c.luz_no][1], 0);
	if (now >= c.prazo && c.luz_no + 3 < c.rota.size()) {   // quem mora no escuro vem de frente, e às vezes por trás
		const int32 n = val(e.p, "qtd", c.dif);
		for (int32 i = 0; i < n; ++i) {
			const bool tras = i % 3 == 2 && c.luz_no >= 2;
			nasce(c, i % 2 != 0 ? val(e.p, "mob2", c.dif, val(e.p, "mob", c.dif)) : val(e.p, "mob", c.dif), c.rota[tras ? c.luz_no - 2 : std::min(c.rota.size() - 1, c.luz_no + 2)], val(e.p, "vida", c.dif) * MILHAO, ONDA);
		}
		c.prazo = now + val(e.p, "cada", c.dif, 15000);
	}
	return c.luz_no + 1 >= c.rota.size() && std::max(std::abs(md->x - c.rota.back()[0]), std::abs(md->y - c.rota.back()[1])) <= 2 && !inimigo;
}
/// Dominar: um ponto aceso por vez; ele enche com alguém dentro e nenhum inimigo por perto.
bool domina(Corrida& c, const Etapa& e, t_tick now) {
	const auto em = pontos(txt(e.p, "em")), de = pontos(txt(e.p, "de"));
	if (c.ponto >= static_cast<int32>(em.size()))
		return true;
	const t_xy p = em[c.ponto];
	const int32 r = val(e.p, "raio", c.dif, 4);
	const auto dista = [&p](const block_list* b) { return std::max(std::abs(b->x - p[0]), std::abs(b->y - p[1])); };
	const auto gente = de_pe(c);
	bool inimigo = false;
	for (const auto& [gid, u] : c.u)
		if (const mob_data* m = u.papel == ONDA ? vivo(gid) : nullptr; m != nullptr)
			inimigo = inimigo || dista(m) <= r + 1;
	const bool dentro_dele = std::any_of(gente.begin(), gente.end(), [&](const map_session_data* s) { return dista(s) <= r; });
	c.disputa = inimigo;
	c.luz_para = !dentro_dele;
	const int64 precisa = val(e.p, "precisa", c.dif, 10000), antes = c.ponto_ms * 25 / precisa;
	if (dentro_dele && !inimigo)
		c.ponto_ms += TIQUE;
	else if (!dentro_dele)
		c.ponto_ms = std::max<int64>(0, c.ponto_ms - TIQUE / 2);
	bool mudou = c.ponto_ms * 25 / precisa != antes;
	for (Area& a : c.areas)
		if (a.tipo == A_PONTO && a.grupo == c.ponto + 1)
			a.w = static_cast<float>(std::min<int64>(1000, c.ponto_ms * 1000 / precisa));
	if (c.ponto_ms >= precisa) {
		++c.ponto;
		c.ponto_ms = 0;
		c.prazo = now + 1500;
		mudou = true;
		if (c.ponto < static_cast<int32>(em.size()))
			area(c, A_PONTO, em[c.ponto][0], em[c.ponto][1], static_cast<float>(r), now, SEMPRE).grupo = c.ponto + 1;
	} else if (now >= c.prazo) {
		for (int32 i = 0; i < val(e.p, "qtd", c.dif); ++i)
			nasce(c, i % 2 != 0 ? val(e.p, "mob2", c.dif, val(e.p, "mob", c.dif)) : val(e.p, "mob", c.dif), de[c.ponto], val(e.p, "vida", c.dif) * MILHAO, ONDA);
		c.prazo = now + val(e.p, "cada", c.dif, 14000);
	}
	if (mudou)
		manda_areas(c, now);
	return c.ponto >= static_cast<int32>(em.size());
}
/// Até onde uma cura pode levar a vida do chefe: o começo da etapa.
int64 teto_da_etapa(Corrida& c) {
	const int64 max = c.u[c.chefe].max;
	int64 teto = max;
	for (int32 i = 0; i <= c.et; ++i)
		if (c.d->et[i].p.count("novo") != 0)
			teto = max;
		else if (i < c.et && c.d->et[i].tipo == "chefe")
			teto = max / 100 * val(c.d->et[i].p, "ate", c.dif);
	return teto;
}
/// The World e Wheel Of Fortune: um golpe grande que esta luta não tem, diferente do que estava emprestado.
void empresta(Corrida& c, const Etapa& e) {
	const t_usa dele = usa_de(e);
	std::vector<std::string> l;
	for (const char* k : { "ponteiro", "grade", "muralha", "polar", "partilha", "bomba", "puxao" })
		if (dele.count(k) == 0 && c.emprestado != k && (c.coracao == 0 || (k != std::string("puxao") && k != std::string("ponteiro"))))   // quem defende alguma coisa não pode passar o tempo correndo
			l.push_back(k);
	c.emprestado = l[rnd() % l.size()];
}
/// The Lovers: a ligação vale agora? Descansa quando a luta já pede um lugar a alguém.
bool laco_vale(const Corrida& c) {
	return c.arcano == ARC_LOVERS && etapa(c).tipo == "chefe" && (c.coracao == 0 || vivos(c, ONDA) + vivos(c, AJUDA) == 0) && std::none_of(c.areas.begin(), c.areas.end(), [](const Area& a) {
		return a.tipo == A_SEGURA || a.tipo == A_DIVIDE || a.tipo == A_BOMBA || a.tipo == A_SOL || a.tipo == A_LUA || a.tipo == A_RAIO || a.tipo == A_COBRE || a.tipo == A_PERTO || a.tipo == A_LUZ || a.tipo == A_ORBE || a.tipo == A_PONTO || de_terra(a); });
}
/// The Tower: os buracos passam de uma etapa para a outra.
void poe_buracos(Corrida& c, t_tick now) {
	for (const t_xy& p : c.buracos)
		area(c, A_ABISMO, p[0], p[1], BURACO_R, now, SEMPRE);
}
void comeca(Corrida& c, t_tick now) {
	const Etapa& e = etapa(c);
	c.desde = now;
	c.prazo = 0;
	c.areas.clear();
	larga_tudo(c);
	c.almas.clear();
	c.ponto = c.entregue = c.terra = 0;
	c.ponto_ms = 0;
	c.luz_no = 0;
	c.luz_para = c.disputa = c.couraca = false;
	c.aberto = c.investe = c.chao_em = c.mostra_ate = c.relogio_fim = 0;
	for (const e_papel p : { RELOGIO, COPIA, GUARDA })
		tira_papel(c, p);
	if (e.tipo == "chefe" && txt(c.d->p, "coracao").empty())   // os invasores que sobraram se retiram: do outro lado do mapa, o Auto Caça ia atrás deles e largava o chefe
		tira_papel(c, ONDA);
	c.relogio = 0;
	if (t_xy p; ponto(txt(e.p, "sala"), '.', p) && p != c.d->centro) {   // outra sala: o grupo inteiro vai junto
		c.copia->centro = p;
		c.chao = 0;
		c.buracos.clear();
		for (map_session_data* sd : dentro(c)) {
			const t_xy q = perto_de(c, p[0] + rnd() % 5 - 2, p[1] - std::min(9, sala(c) / 2));
			if (!pc_isdead(sd))
				leva(*sd, q[0], q[1]);
		}
		if (mob_data* md = vivo(c.chefe); md != nullptr)
			unit_warp(md, c.m, p[0], p[1], CLR_TELEPORT);
	}
	if (const int32 novo = val(e.p, "novo", c.dif); novo != 0) {
		tira(c, c.chefe);
		c.chefe = 0;
		c.copia->chefe = novo;
	}
	c.av = {};
	if (const int32 r = val(e.p, "chao", c.dif); r > 0) {   // a borda da sala cai: 5 s de aviso, e depois é só o vazio
		if (c.chao > 0)
			area(c, A_ABISMO, c.d->centro[0], c.d->centro[1], static_cast<float>(sala(c) + 6), now, SEMPRE, static_cast<float>(c.chao));
		if (c.chao == 0 || r < c.chao)
			area(c, A_PERIGO, c.d->centro[0], c.d->centro[1], static_cast<float>(sala(c)), now, 5000, static_cast<float>(r)).pct = 40;
		c.chao = r;
		c.chao_em = now + 5000;
		avisar(c, "chao", 0, now + 5000);
	}
	c.coroa = 0;
	c.coroa_fase = 0;
	c.escudo = c.escudo_max = 0;
	c.prox.clear();
	c.ocupado = c.salvo_ate = 0;
	c.brasa = now + 3000;
	c.puxoes = 0;
	c.fogos.clear();
	c.campos.clear();
	c.meio = e.tipo == "ondas" || e.tipo == "chefe" || e.tipo == "selos" ? campo(c.m, c.d->centro) : std::vector<uint16>{};
	c.rota.clear();
	c.portoes.clear();
	c.portao = c.agua = 0;
	c.astro = -1;
	c.reza = now + 5000;
	c.emprestado.clear();
	c.dor_de = c.dor_ate = 0;
	c.reu = 0;
	c.veu = 0;
	if ((c.arcano == ARC_WORLD || c.arcano == ARC_WHEEL) && e.tipo == "chefe")
		empresta(c, e);
	const t_usa usa = usa_com(c, e);
	if (usa.count("luz") != 0)
		acende_luz(c, perto_de(c, c.d->centro[0], c.d->centro[1] - sala(c) / 3), now);
	else if (e.tipo != "escolta") {
		tira_papel(c, LANTERNA);
		c.luz = 0;
	}
	if (usa.count("raio") != 0 || e.tipo == "raios")
		for (const t_xy& p : pontos(txt(c.d->p, "pararaio")))
			area(c, A_PARARAIO, p[0], p[1], 3, now, SEMPRE);
	for (auto& [cid, p] : c.gente) {
		p.polo = 0;
		if (usa.count("frio") == 0) {
			p.frio = 0;
			p.aquece = false;
			p.frio_em = 0;
		}
	}
	if (const std::string q = txt(c.d->p, "coracao"); !q.empty()) {   // o que o grupo defende a dungeon inteira
		t_xy p;
		ponto(q.substr(q.find('@') + 1), '.', p);
		c.campos.push_back(campo(c.m, p));
		if (vivo(c.coracao) == nullptr && (c.coracao = nasce(c, std::atoi(q.c_str()), p, MILHAO, CORACAO)) != 0) {
			c.u[c.coracao].imune = true;
			modo(*map_id2md(c.coracao), c.u[c.coracao].modo & ~(MD_CANMOVE | MD_CANATTACK | MD_AGGRESSIVE));
			c.cor_vida = c.cor_max = val(c.d->p, "coracao_vida", c.dif, 10);
		}
	}
	if (const std::string f = txt(e.p, "fala"); !f.empty())
		if (const auto mob = mob_db.find(c.d->chefe); mob != nullptr)
			avisa(c, "{\"k\":\"fala\",\"q\":" + jtxt(mob->jname) + ",\"t\":" + jtxt(f) + "}");
	if (e.tipo == "ondas" || e.tipo == "defender" || e.tipo == "escolta" || e.tipo == "dominar" || e.tipo == "entrega" || e.tipo == "raios")
		para_chefe(c, true);
	if (e.tipo == "ondas") {
		c.onda = 0;
		solta_onda(c, e, now);
	} else if (e.tipo == "chefe") {
		const int32 outra = val(c.d->p, "chefe2", c.dif);
		if (vivo(c.chefe) == nullptr) {
			const t_xy& o = c.d->centro;
			c.chefe2 = 0;
			const int64 toda = e.p.count("novo") != 0 ? vida_chefe(c) / 1000 * val(e.p, "vida", c.dif) : vida_chefe(c);
			c.chefe = nasce(c, c.d->chefe, outra != 0 ? t_xy{ static_cast<int16>(o[0] - 5), o[1] } : o, toda / (outra != 0 ? 2 : 1), CHEFE);
			if (outra != 0)
				c.chefe2 = nasce(c, outra, { static_cast<int16>(o[0] + 5), o[1] }, vida_chefe(c) / 2, CHEFE);
		}
		for (const int32 gid : { c.chefe, c.chefe2 })
			if (gid != 0) {
				Unid& u = c.u[gid];
				const int32 ate = val(e.p, "ate", c.dif);
				u.piso = ate == 0 && c.chefe2 != 0 ? u.max / 1000 : u.max / 100 * ate;   // gêmeas não morrem sozinhas
				u.caiu = 0;
				u.imune = false;
			}
		para_chefe(c, false);
		if (usa.count("ajudantes") != 0 && c.campos.empty())
			c.campos.push_back(campo(c.m, c.d->centro));
		if (usa_de(e).count("copias") != 0)   // no The Moon ele continua andando: há luta em que precisa estar num lugar
			if (mob_data* md = vivo(c.chefe); md != nullptr)
				modo(*md, c.u[c.chefe].modo & ~MD_CANMOVE);
		c.brasa = now + 3000;
		c.ajuda = now + 9000;
		c.golpe = now + 2500;
		c.calor = now + 10000;
		if (usa.count("coroa") != 0)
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
		Area& a = area(c, A_SEGURA, p[0], p[1], static_cast<float>(r), now, val(e.p, "prazo", c.dif));
		a.eclipse = true;
		a.pct = 100;
	} else if (e.tipo == "salvos") {
		para_chefe(c, true);
		c.onda = 0;
	} else if (e.tipo == "defender") {
		if (const auto para = pontos(txt(e.p, "para")); !para.empty()) {
			c.campos.clear();
			for (const t_xy& p : para)
				c.campos.push_back(campo(c.m, p));
		}
		c.onda = 0;
		solta_onda(c, e, now);
	} else if (e.tipo == "fuga")
		prepara_fuga(c, e, now);
	else if (e.tipo == "escolta") {
		c.rota.clear();
		t_xy aqui = c.d->entra;
		if (const mob_data* md = vivo(c.luz); md != nullptr)
			aqui = { md->x, md->y };
		c.rota.push_back(aqui);
		for (const t_xy& p : pontos(txt(e.p, "por"))) {   // de parada em parada, em pedaços que a caminhada do servidor aceita
			const auto f = campo(c.m, p);
			for (t_xy q = desce(c, f, c.rota.back(), FUGA_NO); q != c.rota.back(); q = desce(c, f, c.rota.back(), FUGA_NO))
				c.rota.push_back(q);
		}
		acende_luz(c, aqui, now);
		c.prazo = now + 5000;
	} else if (e.tipo == "dominar") {
		const auto em = pontos(txt(e.p, "em"));
		c.campos.clear();
		for (const t_xy& p : em)
			c.campos.push_back(campo(c.m, p));
		area(c, A_PONTO, em[0][0], em[0][1], static_cast<float>(val(e.p, "raio", c.dif, 4)), now, SEMPRE).grupo = 1;
		c.prazo = now + 4000;
	} else if (e.tipo == "entrega")
		c.prazo = now + 3000;
	poe_buracos(c, now);
	manda_areas(c, now);
}
/// Uma célula no meio de chão livre, longe do que a dungeon precisa: o buraco nunca fecha uma passagem.
bool cabe_buraco(const Corrida& c, int32 x, int32 y) {
	for (int32 a = -BURACO_R - 3; a <= BURACO_R + 3; ++a)
		for (int32 b = -BURACO_R - 3; b <= BURACO_R + 3; ++b)
			if (!map_getcell(c.m, static_cast<int16>(x + a), static_cast<int16>(y + b), CELL_CHKPASS))
				return false;
	const auto longe_de = [x, y](const t_xy& p, int32 d) { return std::max(std::abs(p[0] - x), std::abs(p[1] - y)) >= d; };
	if (!longe_de(c.d->centro, BURACO_R + 3) || !std::all_of(c.buracos.begin(), c.buracos.end(), [&](const t_xy& p) { return longe_de(p, BURACO_R * 2 + 4); }))
		return false;
	// todo "x.y" do texto (fogueira, ilha, guardião, para-raios...) fica de pé, em qualquer etapa
	const auto toca = [&](const std::map<std::string, std::string>& m) {
		for (const auto& [k, v] : m)
			if (v.find('.') != std::string::npos && k != "fala")
				for (const std::string& s : parte(v, ',')) {
					const auto n = parte(s.substr(s.find('@') == std::string::npos ? 0 : s.find('@') + 1), '.');
					if (n.size() >= 2 && numero(n[0]) && numero(n[1]) && !longe_de({ static_cast<int16>(std::atoi(n[0].c_str())), static_cast<int16>(std::atoi(n[1].c_str())) }, BURACO_R + 5))
						return true;
				}
		return false;
	};
	return !toca(c.d->p) && std::none_of(c.d->et.begin(), c.d->et.end(), [&](const Etapa& e) { return toca(e.p); });
}
/// O que o Arcano faz por conta própria. Os golpes que ele empresta à etapa estão em usa_com().
void arcano(Corrida& c, const Etapa& e, t_tick now) {
	const bool forte = c.abismo >= 6;
	const t_tick enche = val(c.d->p, "reacao", c.dif, 2000), atraso = std::clamp<t_tick>(config_int("dungeon", "bot_ms", 600) + c.abismo * geral("ab_bot"), 0, 5000);
	const auto gente = de_pe(c);
	if (gente.empty())
		return;
	const auto todos_saem = [&]() { return std::all_of(gente.begin(), gente.end(), [&](const map_session_data* s) { return tem_saida(c, *s, now, atraso); }); };
	const auto hora = [&](const char* k, t_tick primeiro) { return now >= c.prox.try_emplace(k, c.desde + primeiro).first->second; };
	const map_session_data* sd = gente[rnd() % gente.size()];
	if (c.arcano == ARC_LOVERS && e.tipo == "chefe") {   // selos e invasores espalhados pedem gente espalhada
		if (hora("laco", 4000)) {   // outro par a cada vez; sozinho, a ligação é com um lugar no chão
			c.prox["laco"] = now + (gente.size() > 1 ? 30000 : 14000);
			apaga(c, A_LACO);
			if (gente.size() > 1) {
				const map_session_data* par = sd;
				while (par == sd)
					par = gente[rnd() % gente.size()];
				for (const auto& [de, em] : { std::pair{ sd, par }, { par, sd } }) {
					Area& a = area(c, A_LACO, em->x, em->y, LACO_R, now, SEMPRE);
					a.dono = de->status.char_id;
					a.gid = em->id;
				}
				avisar(c, "laco", 2, now + 5000, std::string(sd->status.name) + " e " + par->status.name);
			} else {
				const t_xy p = perto_de(c, sd->x + rnd() % 13 - 6, sd->y + rnd() % 13 - 6);
				area(c, A_LACO, p[0], p[1], LACO_R, now, SEMPRE).dono = sd->status.char_id;
				avisar(c, "laco", 1, now + 4000, sd->status.name);
			}
			c.prox["lacerto"] = now + 3500;   // tempo de chegar
			manda_areas(c, now);
		}
		if (laco_vale(c) && hora("lacerto", 8000)) {
			c.prox["lacerto"] = now + 1000;
			for (const Area& a : std::vector<Area>(c.areas))
				if (a.tipo == A_LACO)
					for (map_session_data* s : gente)
						if (s->status.char_id == a.dono && !cobre(a, s->x, s->y))
							fere(c, *s, forte ? PCT_LACO * 3 / 2 : PCT_LACO, now, -1, false);
		}
	}
	if (c.arcano == ARC_PRIESTESS && hora("veu", 3000)) {
		c.veu = c.veu == 1 ? 2 : 1;
		c.prox["veu"] = now + 15000;
		avisar(c, "veu", c.veu, now + 4000);
	}
	if (c.arcano == ARC_JUSTICE && e.tipo == "chefe") {   // quem mais bateu desde o último julgamento responde por isso
		if (c.reu == 0 && hora("juiz", 9000)) {
			int64 mais = 0;
			for (const map_session_data* s : gente)
				if (const Pessoa& p = c.gente[s->status.char_id]; p.dano - p.julgado > mais) {
					mais = p.dano - p.julgado;
					c.reu = s->status.char_id;
					avisar(c, "juizo", forte ? 45 : 30, now + 3000, s->status.name);
				}
			c.prox["pena"] = now + 3000;
			if (c.reu == 0)
				c.prox["juiz"] = now + 2000;
		} else if (c.reu != 0 && hora("pena", 0)) {
			for (map_session_data* s : gente)
				if (s->status.char_id == c.reu) {
					clif_specialeffect(s, EF_GRANDCROSS, AREA);
					fere(c, *s, forte ? 45 : 30, now, -1, false);
				}
			for (auto& [cid, p] : c.gente)
				p.julgado = p.dano;
			c.reu = 0;
			c.prox["juiz"] = now + (forte ? 7000 : 9000);
		}
	}
	if (c.arcano == ARC_DEATH) {   // a foice: quem não se curar a tempo cai, e ninguém levanta
		const int32 limite = forte ? 50 : 40;
		if (hora("foice", 15000)) {
			c.prox["foice"] = now + (forte ? 18000 : 22000);
			c.prox["ceifa"] = now + 4000;
			avisar(c, "foice", limite, now + 4000);
		} else if (const auto k = c.prox.find("ceifa"); k != c.prox.end() && now >= k->second) {
			c.prox.erase(k);
			for (map_session_data* s : gente)
				if (static_cast<int64>(s->battle_status.hp) * 100 < static_cast<int64>(s->battle_status.max_hp) * limite) {
					clif_specialeffect(s, EF_HITDARK, AREA);
					fere(c, *s, 100, now);
				}
		}
	}
	if (c.arcano == ARC_FOOL && hora("varre", 12000)) {
		c.prox["varre"] = now + (forte ? 30000 : 45000);
		for (map_session_data* s : dentro(c))
			if (s->state.active && !pc_isdead(s))
				status_change_clear_buffs(s, SCCB_BUFFS);
		avisar(c, "varre", 0, now + 4000);
	}
	if (c.arcano == ARC_TOWER && hora("torre", 6000)) {   // um pedaço do chão cai perto da luta, e não volta mais
		c.prox["torre"] = now + (forte ? 11000 : 14000);
		for (Area& a : c.areas)
			if (a.tipo == A_PERIGO && a.grupo < 0) {   // o aviso do anterior ainda está no chão
				c.prox["torre"] = now + 1000;
				return;
			}
		if (static_cast<int32>(c.buracos.size()) < (forte ? 16 : 12))
			for (int32 i = 0; i < 40; ++i) {
				const int32 x = sd->x + rnd() % 21 - 10, y = sd->y + rnd() % 21 - 10;
				if (!cabe_buraco(c, x, y))
					continue;
				Area& a = area(c, A_PERIGO, static_cast<float>(x), static_cast<float>(y), BURACO_R, now, 3500);
				a.pct = 35;
				a.grupo = -1;
				a.fundo = true;
				manda_areas(c, now);
				break;
			}
	}
	if (c.arcano == ARC_STAR && e.tipo != "escudo" && hora("estrela", 3000)) {
		c.prox["estrela"] = now + (forte ? 800 : 1100) * (c.cor_max > 0 ? 8 : preso(c, e) ? 5 : 2) / 2;
		const size_t antes = c.areas.size();
		const int32 solta = c.cor_max == 0 && rnd() % 2 != 0 ? 0 : 7;   // metade cai em cima de alguém; com algo a defender, só em volta: quem sai do lugar deixa o inimigo passar
		Area& a = area(c, A_PERIGO, static_cast<float>(sd->x + (solta != 0 ? rnd() % 15 - solta : 0)), static_cast<float>(sd->y + (solta != 0 ? rnd() % 15 - solta : 0)), 2, now, enche);
		a.pct = 40;
		a.fundo = true;
		if (todos_saem())
			manda_areas(c, now);
		else
			c.areas.resize(antes);
	}
	if (e.tipo != "chefe")
		return;
	mob_data* md = vivo(c.chefe);
	if (md == nullptr)
		return;
	if (c.arcano == ARC_WORLD && forte && now >= c.ocupado && hora("troca", 40000)) {
		c.prox["troca"] = now + 40000;
		empresta(c, e);
	}
	if (c.arcano == ARC_WHEEL && now >= c.ocupado && hora("roda", 18000)) {   // a roda gira: outro elemento e outro golpe emprestado
		c.prox["roda"] = now + (forte ? 20000 : 30000);
		empresta(c, e);
		if (const t_usa usa = usa_de(e); usa.count("elementos") == 0 && usa.count("terreno") == 0) {
			const int32 e2 = 1 + rnd() % 4;
			for (status_data* st : { &base(*md), &md->status }) {
				st->def_ele = static_cast<uint8>(e2);
				st->ele_lv = 2;
			}
			avisar(c, "roda", e2, now + 5000);
		}
	}
	if (c.arcano == ARC_MOON && hora("luas", 6000) && now >= c.ocupado) {   // cada lua queima em volta de si
		c.prox["luas"] = now + (forte ? 4500 : 6000);
		const size_t antes = c.areas.size();
		int32 n = forte ? 3 : 2;
		for (const auto& [gid, u] : c.u)
			if (const mob_data* m = u.papel == COPIA && n > 0 && rnd() % 2 != 0 ? vivo(gid) : nullptr; m != nullptr) {
				area(c, A_PERIGO, m->x, m->y, 4, now, enche).pct = 60;
				--n;
			}
		if (todos_saem())
			manda_areas(c, now);
		else
			c.areas.resize(antes);
	}
	if ((c.arcano == ARC_EMPEROR || c.arcano == ARC_HIEROPHANT) && hora("corte", 5000)) {
		const int32 ja = vivos(c, GUARDA);
		c.prox["corte"] = now + (ja > 0 ? 3000 : forte ? 20000 : 24000);
		if (ja == 0) {
			int32 mob = val(c.d->p, "ajudante", c.dif, AJUDANTE);
			for (const Etapa& x : c.d->et)
				if (com_ondas(x)) {
					mob = val(x.p, "mob", c.dif, mob);
					break;
				}
			const int32 n = (c.arcano == ARC_EMPEROR ? 2 : 3) + (forte ? 1 : 0);
			for (int32 i = 0; i < n; ++i) {
				const float t = static_cast<float>(rnd() % 360) * 3.14159265f / 180, r = c.arcano == ARC_EMPEROR ? 4.f : 8.f;
				const t_xy p = perto_de(c, static_cast<int32>(std::round(md->x + r * std::cos(t))), static_cast<int32>(std::round(md->y + r * std::sin(t))));
				if (const int32 gid = nasce(c, mob, p, vida_chefe(c) / 10000 * GUARDA_VIDA * 2 / n, GUARDA); gid != 0)
					modo(*map_id2md(gid), c.u[gid].modo & ~(MD_CANMOVE | MD_AGGRESSIVE | (c.arcano == ARC_HIEROPHANT ? MD_CANATTACK : 0)));
			}
			c.prox["cura"] = now + 3000;
		}
	}
	if (c.arcano == ARC_HIEROPHANT && hora("cura", 0)) {   // cada sacerdote de pé devolve vida; nunca acima do começo da etapa
		c.prox["cura"] = now + 2000;
		if (const int32 n = vivos(c, GUARDA); n > 0) {
			Unid& u = c.u[c.chefe];
			const int64 cura = u.max / 10000 * (forte ? 25 : 18) * n;
			u.vida = std::min(teto_da_etapa(c), u.vida + cura);
			barra(*md, u);
			clif_skill_nodamage(md, *md, AL_HEAL, static_cast<int32>(std::min<int64>(INT32_MAX, cura)));
		}
	}
}
void golpes(Corrida& c, const Etapa& e, t_tick now) {
	t_usa usa = usa_com(c, e);
	if (const auto liga = parte(txt(e.p, "liga"), ','); !liga.empty())   // peças: cada uma que cai desliga o golpe dela
		for (size_t i = 0; i < liga.size() && i < c.selos.size(); ++i)
			if (vivo(c.selos[i]) == nullptr)
				usa.erase(liga[i]);
	const auto tem = [&usa](const char* g) { return usa.count(g) != 0; };
	const t_tick enche = val(c.d->p, "reacao", c.dif, 2000);
	const Tema& tm = tema(*c.d);
	// O chefe revida (#1463): golpe em quem ele mira, ou a lança de fogo se está longe; e a onda de calor, na sala toda.
	if (mob_data* md = vivo(c.chefe); md != nullptr) {
		if (tem("golpe") && now >= c.golpe) {
			for (mob_data* m : { md, vivo(c.chefe2) }) {
				if (m == nullptr)
					continue;
				map_session_data* sd = map_id2sd(m->target_id);
				if (sd == nullptr || sd->m != c.m || pc_isdead(sd))
					sd = alvo_vivo(c);
				if (sd != nullptr) {
					const bool perto = distance_bl(m, sd) <= GOLPE_PERTO;
					if (!perto)
						clif_specialeffect(sd, tm.perto, AREA);
					fere(c, *sd, std::max(1, val(c.d->p, "golpe", c.dif) / (perto ? 1 : 2)), now, perto ? reduz_golpe(*sd, *m) : reduz_elem(*sd, tm.el));
				}
			}
			c.golpe = now + pressa(c, GOLPE_CADA);
		}
		if (tem("calor") && now >= c.calor) {
			clif_specialeffect(md, tm.sala, AREA);
			for (map_session_data* sd : dentro(c))
				fere(c, *sd, val(c.d->p, "calor", c.dif), now, reduz_elem(*sd, tm.el));
			c.calor = now + pressa(c, CALOR_CADA);
		}
	}
	if (mob_data* md = vivo(c.chefe); md != nullptr) {
		if (tem("salta") && now >= c.prox.try_emplace("salta", c.desde + 5000).first->second) {   // a caça não para: some e aparece longe de quem o persegue
			const map_session_data* sd = alvo_vivo(c);
			const auto livre = sd != nullptr ? campo(c.m, { sd->x, sd->y }) : std::vector<uint16>{};
			for (int32 i = 0; i < 40 && sd != nullptr; ++i) {
				const t_xy p = { static_cast<int16>(c.d->centro[0] + rnd() % 29 - 14), static_cast<int16>(c.d->centro[1] + rnd() % 29 - 14) };
				const int32 d = std::max(std::abs(p[0] - sd->x), std::abs(p[1] - sd->y));
				if (d < 8 || d > 13 || !map_getcell(c.m, p[0], p[1], CELL_CHKPASS) || falta(c, livre, p[0], p[1]) > 260)
					continue;
				unit_warp(md, c.m, p[0], p[1], CLR_TELEPORT);
				break;
			}
			c.prox["salta"] = now + SALTA_CADA[c.dif];
		}
		if (tem("aura") && now >= c.prox.try_emplace("aura", c.desde + 3000).first->second) {   // de perto ele mata
			area(c, A_PERIGO, md->x, md->y, 4, now, enche).pct = PCT_AURA;
			c.prox["aura"] = now + enche + 1800;
			manda_areas(c, now);
		}
		if (tem("elementos") && now >= c.prox.try_emplace("elem", c.desde + 500).first->second) {   // o escudo troca de elemento: o oposto dói em dobro, o dele não faz nada
			int32 e2 = c.elem;
			while (e2 == c.elem)
				e2 = 1 + rnd() % 4;
			c.elem = e2;
			for (status_data* st : { &base(*md), &md->status }) {
				st->def_ele = static_cast<uint8>(e2);
				st->ele_lv = 4;
			}
			c.prox["elem"] = now + ELEM_CADA[c.dif];
			avisar(c, "elemento", e2, now + ELEM_CADA[c.dif]);
		}
	}
	if (mob_data* md = vivo(c.chefe); md != nullptr) {
		Unid& u = c.u[c.chefe];
		if (tem("perto") && !ha(c, A_PERTO)) {   // só vale golpe de dentro do círculo azul, que anda com ele
			area(c, A_PERTO, md->x, md->y, PERTO_R, now, SEMPRE).gid = md->id;
			manda_areas(c, now);
		}
		if (tem("terreno") && now >= c.prox.try_emplace("terreno", c.desde + 500).first->second) {   // fora do terreno aceso, quase nada o fere
			const auto v = pontos(txt(c.d->p, "terreno"));
			const auto era = std::find_if(c.areas.begin(), c.areas.end(), de_terra);
			t_xy p = v[rnd() % v.size()];
			while (era != c.areas.end() && p[0] == era->x && p[1] == era->y)
				p = v[rnd() % v.size()];
			int32 e2 = c.terra;
			while (e2 == c.terra)
				e2 = 1 + rnd() % 4;
			c.terra = e2;
			c.areas.erase(std::remove_if(c.areas.begin(), c.areas.end(), de_terra), c.areas.end());
			area(c, A_TERRA + e2, p[0], p[1], TERRA_R, now, SEMPRE);
			for (status_data* st : { &base(*md), &md->status }) {
				st->def_ele = static_cast<uint8>(e2);
				st->ele_lv = 2;
			}
			c.prox["terreno"] = now + TERRA_CADA[c.dif];
			avisar(c, "terreno", e2, now + 3500);
			manda_areas(c, now);
		}
		if (tem("copias") && now >= c.prox.try_emplace("copias", c.desde + 3000).first->second) {
			embaralha(c, now);
			c.prox["copias"] = now + 16000 - c.dif * 2000;
		}
		if (const auto volta = c.prox.find("volta"); volta != c.prox.end() && now >= volta->second) {   // chefe que não anda volta ao lugar dele
			c.prox.erase(volta);
			unit_warp(md, c.m, c.d->centro[0], c.d->centro[1], CLR_TELEPORT);
		}
		if (tem("investida")) {
			if (c.investe != 0 && now >= c.investe) {   // bateu na parede: fica aberto
				unit_stop_walking(md, USW_NONE);
				if (unit_movepos(md, c.bate[0], c.bate[1], 0, false))
					clif_blown(md);
				c.investe = 0;
				if (c.arcano == ARC_CHARIOT && val(c.d->p, "parado", 0) != 0)
					c.prox["volta"] = now + 2500;
				c.aberto = now + 4200 - c.dif * 500;
				avisar(c, "aberto", usa_de(e).count("investida") != 0 ? 0 : 1, c.aberto);   // 1: The Chariot, sem dano em dobro
				clif_specialeffect(md, EF_EARTHSPIKE, AREA);
			} else if (c.investe == 0 && now >= c.prox.try_emplace("investida", c.desde + 4000).first->second && now >= c.ocupado) {
				if (const map_session_data* sd = alvo_vivo(c); sd != nullptr) {
					float dx = static_cast<float>(sd->x - md->x), dy = static_cast<float>(sd->y - md->y);
					if (dx == 0 && dy == 0)
						dx = 1;
					const float len = std::hypot(dx, dy);
					t_xy fim = { md->x, md->y };
					int32 n = 0;
					for (int32 k = 1; k <= sala(c); ++k) {
						const t_xy p = { static_cast<int16>(std::round(md->x + dx / len * k)), static_cast<int16>(std::round(md->y + dy / len * k)) };
						if (!map_getcell(c.m, p[0], p[1], CELL_CHKPASS) || (k > 2 && std::any_of(c.areas.begin(), c.areas.end(), [&p](const Area& a) { return a.tipo == A_ABISMO && cobre(a, p[0], p[1]); })))
							break;
						fim = p;
						n = k;
					}
					Area& a = area(c, A_PERIGO, (md->x + fim[0]) / 2.f, (md->y + fim[1]) / 2.f, n / 2.f + 1, now, enche);
					a.forma = 1;
					a.ang = std::atan2(dy, dx) * 180 / 3.14159265f;
					a.w = c.arcano == ARC_CHARIOT && c.abismo >= 6 ? 3.f : 2.f;
					a.pct = c.arcano == ARC_CHARIOT && c.abismo >= 6 ? 85 : 70;
					c.bate = fim;
					c.investe = now + enche;
					c.prox["investida"] = now + enche + 8500 - c.dif * 1000 + (c.arcano == ARC_CHARIOT && tem("ajudantes") ? 9000 : 0);   // com ajudantes em campo, correr atrás dele o tempo todo deixava o resto passar
					c.brasa = std::max(c.brasa, now + enche + 600);
					avisar(c, "investida", 0, c.investe);
					manda_areas(c, now);
				}
			}
		}
		if (tem("cobrir") && now >= c.prox.try_emplace("cobrir", c.desde + 6000).first->second) {   // o golpe vai no portão: alguém fica no caminho
			if (const mob_data* g = vivo(c.coracao); g != nullptr && distance_bl(g, md) >= 3) {
				const float dx = static_cast<float>(g->x - md->x), dy = static_cast<float>(g->y - md->y);
				Area& a = area(c, A_COBRE, (md->x + g->x) / 2.f, (md->y + g->y) / 2.f, std::hypot(dx, dy) / 2, now, enche + 2400);
				a.forma = 1;
				a.ang = std::atan2(dy, dx) * 180 / 3.14159265f;
				a.w = 2;
				avisar(c, "cobrir", 0, now + enche + 2400);
				manda_areas(c, now);
			}
			c.prox["cobrir"] = now + 13000 - c.dif * 1500;
		}
		if (tem("ampulheta")) {
			if (c.relogio != 0 && vivo(c.relogio) == nullptr) {
				c.relogio = 0;
				c.av = {};
				c.prox["ampulheta"] = now + 21000;
			} else if (c.relogio != 0 && now >= c.relogio_fim) {   // o tempo volta: a vida dele também
				tira(c, c.relogio);
				c.relogio = 0;
				u.vida = std::max(u.vida, c.relogio_vida);
				barra(*md, u);
				clif_specialeffect(md, EF_ANGEL2, AREA);
				avisar(c, "voltou", 0, now + 3000);
				c.prox["ampulheta"] = now + 16000;
			} else if (c.relogio == 0 && now >= c.prox.try_emplace("ampulheta", c.desde + 9000).first->second) {
				const auto v = pontos(txt(c.d->p, "ampulheta"));
				c.relogio = nasce(c, val(c.d->p, "relogio_mob", c.dif), v[rnd() % v.size()], vida_chefe(c) / 1000 * val(c.d->p, "relogio_vida", c.dif, 8), RELOGIO);
				if (c.relogio != 0)
					modo(*map_id2md(c.relogio), c.u[c.relogio].modo & ~(MD_CANMOVE | MD_CANATTACK | MD_AGGRESSIVE));
				c.relogio_vida = c.u[c.chefe].vida;
				c.relogio_fim = now + VOLTA_CADA[c.dif];
				avisar(c, "ampulheta", 0, c.relogio_fim);
			}
		}
		if (tem("couraca")) {
			if (!c.couraca && now >= c.prox.try_emplace("couraca", c.desde + 14000).first->second) {
				c.couraca = true;
				c.entregue = 0;
			}
			if (c.couraca) {
				const int32 pede = val(c.d->p, "couraca", c.dif, 2);
				if (c.entregue >= pede) {
					c.couraca = false;
					larga_tudo(c);
					c.prox["couraca"] = now + 26000 - c.dif * 3000;
					clif_specialeffect(md, EF_EARTHSPIKE, AREA);
					manda_areas(c, now);
				} else
					minerios(c, pede - c.entregue, now);
			}
		}
		for (const t_xy& p : c.almas)
			area(c, A_ORBE, p[0], p[1], ORBE_R, now, ALMA_MS[c.dif]);
		if (!c.almas.empty()) {
			c.almas.clear();
			manda_areas(c, now);
		}
	}
	if (tem("raio") && now >= c.prox.try_emplace("raio", c.desde + 4000).first->second && marca_raio(c, now))
		c.prox["raio"] = now + RAIO_MS[c.dif] + 7000 - c.dif * 1000;
	if (tem("luz"))
		if (mob_data* md = vivo(c.luz); md != nullptr && md->ud.walktimer == INVALID_TIMER) {   // na luta, a lanterna dá voltas na sala
			const int32 r = sala(c) / 3, g = static_cast<int32>(++c.luz_no) * 25 % 360;
			const float t = g * 3.14159265f / 180;
			const t_xy p = perto_de(c, static_cast<int32>(std::round(c.d->centro[0] + r * std::sin(t))), static_cast<int32>(std::round(c.d->centro[1] - r * std::cos(t))));
			unit_walktoxy(md, p[0], p[1], 0);
		}
	if (tem("astros") && now >= c.prox.try_emplace("astro", c.desde + 500).first->second) {   // um astro aceso por vez: só de dentro dele o golpe vale
		const auto v = pontos(txt(c.d->p, "astros"));
		int32 k = c.astro;
		while (k == c.astro)
			k = rnd() % static_cast<int32>(v.size());
		c.astro = k;
		Area& a = area(c, A_SEGURA, v[k][0], v[k][1], 5, now, ASTRO_CADA[c.dif]);
		a.pct = PCT_ASTRO[c.dif];
		c.prox["astro"] = now + ASTRO_CADA[c.dif];
		avisar(c, "astro", k + 1, now + ASTRO_CADA[c.dif]);
		manda_areas(c, now);
	}
	if (tem("linha") && now >= c.brasa && now >= c.ocupado) {   // lanças: riscos que atravessam a sala por cima de alguém
		for (int32 i = 0; i < 2 + c.dif; ++i)
			if (const map_session_data* sd = alvo_vivo(c); sd != nullptr) {
				Area& a = area(c, A_PERIGO, sd->x, sd->y, sala(c) * 2, now + i * 300, enche);
				a.forma = 1;
				a.ang = static_cast<float>(rnd() % 12 * 15);
				a.w = 1;
				a.pct = 70;
			}
		c.brasa = now + enche + 4200 - c.dif * 500;
		manda_areas(c, now);
	}
	if ((tem("brasa") || tem("chuva")) && now >= c.brasa && now >= c.ocupado) {
		const int32 n = tem("chuva") ? 3 + c.dif : 1 + c.dif;
		std::set<int32> usados;
		for (int32 i = 0; i < n; ++i)
			if (const map_session_data* sd = alvo_vivo(c); sd != nullptr) {
				// a 1ª em cima de alguém; as seguintes em quem ainda não foi mirado, ou por perto
				const bool perto = !usados.insert(sd->id).second;
				area(c, A_PERIGO, sd->x + (perto ? rnd() % 13 - 6 : 0), sd->y + (perto ? rnd() % 13 - 6 : 0), 3.f, now + i * (c.dif > 0 ? 350 : 0), enche);
			}
		c.brasa = now + enche + (tem("chuva") ? 3200 : 4200) - c.dif * 500;
		manda_areas(c, now);
	}
	if (tem("ajudantes") && now >= c.ajuda) {
		const t_xy& o = c.d->centro;
		const t_xy cantos[4] = { { static_cast<int16>(o[0] - 18), static_cast<int16>(o[1] + 18) }, { static_cast<int16>(o[0] + 18), static_cast<int16>(o[1] + 18) },
			{ static_cast<int16>(o[0] - 18), static_cast<int16>(o[1] - 18) }, { static_cast<int16>(o[0] + 18), static_cast<int16>(o[1] - 18) } };
		const auto em = pontos(txt(c.d->p, "ajuda_em"));
		for (int32 i = 0; i < 2 + c.dif; ++i)
			if (const int32 gid = nasce(c, val(c.d->p, "ajudante", c.dif, AJUDANTE), em.empty() ? cantos[rnd() % 4] : em[rnd() % em.size()], val(c.d->p, "ajudante_vida", c.dif, AJUDANTE_VIDA) * MILHAO * (2 + c.dif) / 2, AJUDA); gid != 0)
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
					if (c.coracao != 0) {   // aqui os ajudantes vão ao coração, não ao chefe
						if (falta(c, c.campos[0], md->x, md->y) <= 20)
							chegou.push_back(gid);
						else if (md->ud.walktimer == INVALID_TIMER) {
							const t_xy p = desce(c, c.campos[0], { md->x, md->y }, 9);
							unit_walktoxy(md, p[0], p[1], 0);
						}
					} else if (distance_bl(md, chefe) <= 2)
						chegou.push_back(gid);
					else if (md->ud.walktimer == INVALID_TIMER) {
						if (distance_bl(md, chefe) > 14 && !c.campos.empty()) {   // de longe, o servidor não acha o caminho inteiro
							const t_xy p = desce(c, c.campos[0], { md->x, md->y }, 9);
							if (p != t_xy{ md->x, md->y })
								unit_walktoxy(md, p[0], p[1], 0);
						} else
							unit_walktobl(md, chefe, 1, 0);
					}
				}
		for (const int32 gid : chegou) {
			tira(c, gid);
			if (c.coracao != 0) {
				--c.cor_vida;
				continue;
			}
			Unid& u = c.u[c.chefe];
			u.vida = std::min(teto_da_etapa(c), u.vida + u.max / 1000 * CURA_AJUDA[c.dif]);
			barra(*chefe, u);
			clif_skill_nodamage(chefe, *chefe, AL_HEAL, static_cast<int32>(std::min<int64>(INT32_MAX, u.max / 1000 * CURA_AJUDA[c.dif])));
		}
	}
	// Coroa de fogo: um círculo cheio em volta dele e, quando explode, o anel em volta do mesmo lugar. Sair e voltar.
	if (c.coroa != 0 && now >= c.coroa && chefe != nullptr && (c.coroa_fase != 0 || (limpo(c) && now >= c.ocupado))) {   // nunca começa com outra área no chão
		const t_tick dura = enche + COROA_FOLGA;
		if (c.coroa_fase == 0) {
			c.cx = chefe->x;
			c.cy = chefe->y;
			area(c, A_PERIGO, c.cx, c.cy, COROA_PERTO, now, dura);
			c.coroa_fase = 1;
			c.coroa = now + dura;
			c.brasa = std::max(c.brasa, now + 2 * dura + 800);   // sem brasa por cima: a saída tem de existir
		} else if (c.coroa_fase == 1) {
			area(c, A_PERIGO, c.cx, c.cy, COROA_FORA, now, dura, COROA_DENTRO);
			c.coroa_fase = 2;
			c.coroa = now + dura;
		} else {
			c.coroa_fase = 0;
			c.coroa = now + COROA_CADA;
			return;
		}
		manda_areas(c, now);
	}
	if (c.coroa_fase == 0)
		grandes(c, e, usa, now);
	if (c.abismo != 0)
		dupla(c, e, now);
}
/// true = a etapa acabou.
bool anda(Corrida& c, t_tick now) {
	const Etapa& e = etapa(c);
	if (e.tipo == "ondas") {
		for (const auto& [gid, u] : c.u)   // quem ainda não viu ninguém vem descendo até o meio da sala: a onda procura o grupo, não o contrário
			if (u.papel == ONDA)
				if (mob_data* md = vivo(gid); md != nullptr && md->target_id == 0 && md->ud.walktimer == INVALID_TIMER && falta(c, c.meio, md->x, md->y) > 40) {
					const t_xy p = desce(c, c.meio, { md->x, md->y }, 9);
					if (p != t_xy{ md->x, md->y })
						unit_walktoxy(md, p[0], p[1], 0);
				}
		const bool limpo = vivos(c, ONDA) == 0;
		if (c.onda < val(e.p, "n", c.dif)) {
			if (limpo || DIFF_TICK(now, c.prazo) >= 45000)
				solta_onda(c, e, now);
			return false;
		}
		return limpo;
	}
	if (e.tipo == "chefe" && c.chefe2 != 0) {
		golpes(c, e, now);
		irmas(c, e, now);
		const Unid& a = c.u[c.chefe];
		const Unid& b = c.u[c.chefe2];
		if (a.vida > a.piso || b.vida > b.piso)
			return false;
		if (val(e.p, "ate", c.dif) == 0) {
			tira(c, c.chefe);
			tira(c, c.chefe2);
		}
		return true;
	}
	if (e.tipo == "salvos") {   // rodadas de casas seguras, uma depois da outra
		if (c.salvo_ate != 0 && now >= c.salvo_ate + 1400) {
			++c.onda;
			c.salvo_ate = 0;
		}
		if (c.onda >= val(e.p, "n", c.dif))
			return true;
		if (c.salvo_ate == 0 && now - c.desde >= 2500) {
			salvos(c, e, now);
			manda_areas(c, now);
		}
		return false;
	}
	if (e.tipo == "defender") {
		golpes(c, e, now);
		std::vector<int32> chegou;
		for (const auto& [gid, u] : c.u)
			if (u.papel == ONDA)
				if (mob_data* md = vivo(gid); md != nullptr) {
					if (const auto& f = c.campos[u.rumo]; falta(c, f, md->x, md->y) <= 20)
						chegou.push_back(gid);
					else if (md->ud.walktimer == INVALID_TIMER) {
						const t_xy p = desce(c, f, { md->x, md->y }, 9);
						unit_walktoxy(md, p[0], p[1], 0);
					}
				}
		for (const int32 gid : chegou) {
			tira(c, gid);
			if (c.coracao != 0)
				--c.cor_vida;
			avisar(c, "chegou", 0, now + 2500);
		}
		if (!chegou.empty() && c.coracao == 0)   // juntos, somam pouco: uma fileira inteira não mata quem está de vida cheia
			for (map_session_data* sd : dentro(c))
				fere(c, *sd, std::min(85, val(e.p, "chega", c.dif, 40) + 8 * (static_cast<int32>(chegou.size()) - 1)), now, -1, false);
		if (!chegou.empty() && c.abismo != 0)   // o que explodir no mesmo instante não soma: seriam dois golpes sem resposta
			for (map_session_data* sd : dentro(c)) {
				Pessoa& p = c.gente[sd->status.char_id];
				p.graca = std::max(p.graca, now + 700);
			}
		const bool todas = c.onda >= val(e.p, "n", c.dif);
		if (!todas && (vivos(c, ONDA) == 0 || DIFF_TICK(now, c.prazo) >= val(e.p, "cada", c.dif, 16000)))
			solta_onda(c, e, now);
		return todas && vivos(c, ONDA) == 0;
	}
	if (e.tipo == "fuga")
		return foge(c, e, now);
	if (e.tipo == "escolta")
		return escolta(c, e, now);
	if (e.tipo == "dominar")
		return domina(c, e, now);
	if (e.tipo == "raios") {   // cada raio levado até um para-raios apagado o acende; todos acesos, acabou
		golpes(c, e, now);
		if (std::none_of(c.areas.begin(), c.areas.end(), [](const Area& a) { return a.tipo == A_PARARAIO && a.w == 0; }))
			return true;
		if (now >= c.prox.try_emplace("raio", c.desde + 2500).first->second && marca_raio(c, now))
			c.prox["raio"] = now + RAIO_MS[c.dif] + 900;
		return false;
	}
	if (e.tipo == "entrega") {
		golpes(c, e, now);
		const int32 n = val(e.p, "n", c.dif);
		if (c.entregue >= n) {
			tira_papel(c, ONDA);
			return true;
		}
		minerios(c, n - c.entregue, now);
		if (now >= c.prazo) {
			const auto em = pontos(txt(e.p, "em"));
			for (int32 i = 0; i < val(e.p, "qtd", c.dif); ++i)
				nasce(c, i % 2 != 0 ? val(e.p, "mob2", c.dif, val(e.p, "mob", c.dif)) : val(e.p, "mob", c.dif), em[i % em.size()], val(e.p, "vida", c.dif) * MILHAO, ONDA);
			c.prazo = now + val(e.p, "cada", c.dif, 15000);
		}
		return false;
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
		golpes(c, e, now);
		if (val(e.p, "livre", 0) != 0) {   // em qualquer ordem; cada um que cai pode acender uma fogueira
			int32 caidos = 0;
			for (size_t i = 0; i < c.selos.size(); ++i) {
				if (vivo(c.selos[i]) != nullptr)
					continue;
				++caidos;
				if (val(e.p, "acende", 0) != 0 && c.selo_xy[i][0] >= 0) {
					area(c, A_FOGO, c.selo_xy[i][0], c.selo_xy[i][1], 3, now, SEMPRE);
					c.selo_xy[i][0] = -1;
					manda_areas(c, now);
				}
			}
			c.aceso = caidos;
		} else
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
		if (a.eclipse && c.escudo <= 0)
			continue;
		const auto gente = de_pe(c);
		const auto fora = [&](const Area& x) { return a.grupo > 0 && x.grupo == a.grupo; };
		switch (a.tipo) {
		case A_PERIGO:
		case A_REDEMOINHO:
			for (map_session_data* sd : gente)
				if (cobre(a, sd->x, sd->y))
					fere(c, *sd, a.pct, now);
			if (a.grupo < 0) {   // The Tower: o pedaço caiu
				c.buracos.push_back({ static_cast<int16>(a.x), static_cast<int16>(a.y) });
				area(c, A_ABISMO, a.x, a.y, a.r, now, SEMPRE);
			}
			break;
		case A_SEGURA: {
			std::vector<Area> g = { a };
			std::copy_if(c.areas.begin(), c.areas.end(), std::back_inserter(g), [&](const Area& x) { return fora(x) && x.tipo == A_SEGURA; });
			c.areas.erase(std::remove_if(c.areas.begin(), c.areas.end(), fora), c.areas.end());
			for (map_session_data* sd : gente)
				if (std::none_of(g.begin(), g.end(), [sd](const Area& x) { return cobre(x, sd->x, sd->y); }))
					fere(c, *sd, a.pct, now);
			i = 0;
			break;
		}
		case A_DIVIDE: {   // o dano é fixo e se divide entre quem está dentro; ninguém dentro, a sala inteira paga
			const int32 n = static_cast<int32>(std::count_if(gente.begin(), gente.end(), [&](map_session_data* s) { return cobre(a, s->x, s->y); }));
			for (map_session_data* sd : gente)
				if (n == 0)
					fere(c, *sd, 80, now);
				else if (cobre(a, sd->x, sd->y))
					fere(c, *sd, std::min(95, 25 * static_cast<int32>(gente.size()) / n), now, -1, false);
			break;
		}
		case A_RAIO: {
			const auto dono = std::find_if(gente.begin(), gente.end(), [&a](const map_session_data* s) { return s->status.char_id == a.dono; });
			Area* pr = nullptr;
			if (dono != gente.end())
				for (Area& x : c.areas)
					if (x.tipo == A_PARARAIO && x.w == 0 && cobre(x, (*dono)->x, (*dono)->y))
						pr = &x;
			if (dono != gente.end())
				clif_specialeffect(*dono, EF_LIGHTBOLT, AREA);
			for (map_session_data* sd : gente)
				if (sd->status.char_id != a.dono && cobre(a, sd->x, sd->y))
					fere(c, *sd, PCT_AREA, now);
				else if (sd->status.char_id == a.dono && pr == nullptr)
					fere(c, *sd, PCT_RAIO, now);
			if (pr != nullptr) {
				pr->w = 1;
				if (mob_data* md = vivo(c.chefe); md != nullptr && etapa(c).tipo == "chefe") {   // o raio volta para o chefe
					Unid& u = c.u[c.chefe];
					u.vida = std::max(u.piso, u.vida - u.max / 1000 * 15);
					barra(*md, u);
					clif_specialeffect(md, EF_THUNDERSTORM, AREA);
				}
			}
			break;
		}
		case A_COBRE: {
			std::vector<map_session_data*> no;
			std::copy_if(gente.begin(), gente.end(), std::back_inserter(no), [&a](const map_session_data* s) { return cobre(a, s->x, s->y); });
			const mob_data* md = vivo(c.chefe);
			for (map_session_data* sd : no)
				fere(c, *sd, std::max(1, PCT_COBRE / static_cast<int32>(no.size())), now, md != nullptr ? reduz_golpe(*sd, *md) : 0);
			if (no.empty()) {
				c.cor_vida -= 2;
				avisar(c, "chegou", 0, now + 2500);
			}
			break;
		}
		case A_ORBE:   // a alma volta para ele
			if (mob_data* md = vivo(c.chefe); md != nullptr && etapa(c).tipo == "chefe") {
				Unid& u = c.u[c.chefe];
				u.vida = std::min(u.max, u.vida + u.max / 1000 * CURA_AJUDA[c.dif] / 2);
				barra(*md, u);
				clif_skill_nodamage(md, *md, AL_HEAL, 1);
			}
			break;
		case A_BOMBA:
			for (map_session_data* sd : gente)
				if (sd->status.char_id == a.dono)
					fere(c, *sd, 25, now);
				else if (cobre(a, sd->x, sd->y))
					fere(c, *sd, PCT_AREA, now);
			break;
		case A_SOL:
		case A_LUA: {
			const auto b = std::find_if(c.areas.begin(), c.areas.end(), [](const Area& x) { return x.tipo == A_SOL || x.tipo == A_LUA; });
			const Area o = b != c.areas.end() ? *b : a;
			if (b != c.areas.end())
				c.areas.erase(b);
			for (map_session_data* sd : gente) {
				Pessoa& p = c.gente[sd->status.char_id];
				const Area& meu = (p.polo == 1) == (a.tipo == A_SOL) ? a : o;
				if (p.polo != 0 && !cobre(meu, sd->x, sd->y))
					fere(c, *sd, a.pct, now);
				p.polo = 0;
			}
			i = 0;
			break;
		}
		default:
			break;
		}
	}
	if (mudou)
		manda_areas(c, now);
}
void limpa(Corrida& c) {
	tira_cicatrizes(c);
	std::vector<int32> l;
	for (const auto& [gid, u] : c.u)
		l.push_back(gid);
	for (const int32 gid : l)
		tira(c, gid);
	c.areas.clear();
	c.selos.clear();
	c.chefe = c.chefe2 = c.coracao = 0;
	c.selo_xy.clear();
	c.portoes.clear();
	c.av = {};
	c.puxoes = 0;
	c.coroa = 0;
	c.coroa_fase = 0;
	c.escudo = c.escudo_max = 0;
	c.elem = 0;
	c.luz = c.relogio = c.terra = c.chao = 0;
	c.couraca = false;
	c.chao_em = c.investe = c.aberto = c.mostra_ate = 0;
	c.almas.clear();
	c.buracos.clear();
	c.dor_de = c.dor_ate = 0;
	c.reu = 0;
	c.veu = 0;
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
		g += (g.empty() ? "[" : ",[") + jtxt(p.nome) + "," + std::to_string(p.mortes) + "," + std::to_string(p.dano) + "," + std::to_string(p.maior) + "," + std::to_string(p.sofreu) + "," + std::to_string(p.classe) + "]";
	}
	std::pair<int32, int32> pos{ 0, 0 };
	if (ok && g_teste == 0) {   // o autoteste chama o rank_grava direto
		std::vector<s_rank_pj> l;
		for (const auto& [cid, p] : c.gente)
			l.push_back({ cid, p.nome, p.classe, p.nivel, p.mortes, p.sofreu, p.dano, p.maior });
		pos = rank_grava(c.d->id, nivel_de(c), c.prova, c.mao, now - c.inicio, l);
	}
	avisa(c, std::string("{\"k\":\"fim\",\"ok\":") + (ok ? "1" : "0") + ",\"por\":" + jtxt(por) + ",\"id\":" + std::to_string(c.d->id) + ",\"d\":" + std::to_string(nivel_de(c)) + ",\"mao\":" + (c.mao ? "1" : "0") + ",\"e\":" + std::to_string(c.et)
		+ ",\"ms\":" + std::to_string(now - c.inicio) + ",\"mortes\":" + std::to_string(mortes) + ",\"pos\":[" + std::to_string(pos.first) + "," + std::to_string(pos.second) + "],\"g\":[" + g + "]}");
	for (map_session_data* sd : dentro(c))   // #1883: o Auto Caça de quem joga para aqui; o dos membros sem client é do modo do grupo
		if (sd->fd > 0 || g_teste != 0)
			autocaca_fim_dungeon(sd);
	if (ok) {   // um baú por conta, para quem tem o client; na Provação, para o personagem
		std::set<uint32> contas;
		for (map_session_data* sd : dentro(c))
			if (sd->fd > 0 && contas.insert(sd->status.account_id).second)
				clif_displaymessage(sd->fd, ("@@event dungeon {\"k\":\"premio\",\"id\":" + std::to_string(c.d->id) + ",\"p\":" + premio_venceu(*sd, c.d->id, nivel_de(c), c.prova, c.mao, now - c.inicio, c.arcano) + "}").c_str());
	}
	ShowInfo("Midgard dungeon: %s %d %s em %d s, %d morte(s).\n", c.d->nome.c_str(), nivel_de(c), ok ? "vencida" : "perdida", static_cast<int32>((now - c.inicio) / 1000), mortes);
}

std::string estado(const Corrida& c, t_tick now) {
	const auto u = c.u.find(c.chefe);
	const bool ch = u != c.u.end() && c.chefe != 0;
	const auto mil = [](int64 a, int64 b) { return std::to_string(b > 0 ? static_cast<int64>(std::ceil(static_cast<double>(std::max<int64>(0, a)) * 1000 / b)) : 0); };
	const Etapa& e = etapa(c);
	int32 feito = 0, total = 0;
	if (e.tipo == "ondas" || e.tipo == "defender") {
		const int32 q = val(e.p, "qtd", c.dif);
		total = q * val(e.p, "n", c.dif);
		feito = c.st == LUTA ? std::max(0, q * c.onda - vivos(c, ONDA)) : 0;
	} else if (e.tipo == "selos") {
		total = static_cast<int32>(c.selos.size());
		feito = c.aceso;
	} else if (e.tipo == "salvos") {
		total = val(e.p, "n", c.dif);
		feito = std::min(c.onda, total);
	} else if (e.tipo == "fuga") {
		total = static_cast<int32>(c.portoes.size());
		feito = static_cast<int32>(c.portao);
	} else if (e.tipo == "escolta") {   // % do caminho
		total = 100;
		feito = c.rota.size() > 1 ? static_cast<int32>(c.luz_no * 100 / (c.rota.size() - 1)) : 0;
	} else if (e.tipo == "dominar") {
		total = static_cast<int32>(pontos(txt(e.p, "em")).size());
		feito = c.ponto;
	} else if (e.tipo == "entrega") {
		total = val(e.p, "n", c.dif);
		feito = std::min(c.entregue, total);
	} else if (e.tipo == "raios") {
		for (const Area& a : c.areas)
			if (a.tipo == A_PARARAIO) {
				++total;
				feito += a.w != 0 ? 1 : 0;
			}
	}
	// O aviso da vez: o da mecânica em andamento; sem ela, o que mais importa agora.
	std::string aviso = c.av.ate > now ? c.av.nome : "", quem = aviso.empty() ? "" : c.av.quem;
	int32 av_n = aviso.empty() ? 0 : c.av.n;
	int64 av_ms = aviso.empty() ? 0 : (c.av.ate - now) / 100 * 100;
	if (aviso.empty() && c.st == LUTA) {
		const auto i2 = c.u.find(c.chefe2);
		if (e.tipo == "fuga" && !c.campos.empty()) {
			const auto& f = c.campos[0];
			int32 longe = 0;
			for (const map_session_data* sd : de_pe(c))
				longe = std::max(longe, falta(c, f, sd->x, sd->y));
			const int32 frente = c.agua > 0 ? falta(c, f, c.rota[c.agua - 1][0], c.rota[c.agua - 1][1]) : falta(c, f, c.rota[0][0], c.rota[0][1]) + 100;
			aviso = c.portao < c.portoes.size() && longe <= c.portoes[c.portao].dist + 260 ? "portao" : "mare";
			av_n = std::clamp((frente - longe) / 10 - 11, 0, 99);
		} else if (ch && c.chefe2 != 0 && i2 != c.u.end() && (u->second.imune || i2->second.imune)) {
			aviso = "irma";
			av_n = u->second.imune ? 1 : 2;
		} else if (e.tipo == "escolta") {
			aviso = "lanterna";
			av_n = c.disputa ? 2 : c.luz_para ? 1 : 0;
		} else if (e.tipo == "dominar") {
			aviso = "ponto";
			av_n = c.disputa ? 2 : c.luz_para ? 1 : 0;
		} else if (e.tipo == "entrega" || c.couraca) {
			aviso = "minerio";
			av_n = e.tipo == "entrega" ? val(e.p, "n", c.dif) - c.entregue : val(c.d->p, "couraca", c.dif, 2) - c.entregue;
		} else if (const int32 corte = vivos(c, GUARDA); corte > 0) {
			aviso = "guardas";
			if (c.arcano == ARC_HIEROPHANT)
				aviso = "sacerdotes";
			av_n = corte;
		} else if (c.veu != 0) {
			aviso = "veu";
			av_n = c.veu;
		} else if (c.terra != 0) {
			aviso = "terreno";
			av_n = c.terra;
		} else if (ha(c, A_ORBE))
			aviso = "alma";
		else if (ha(c, A_PERTO))
			aviso = "perto";
		else if (c.elem != 0) {
			aviso = "elemento";
			av_n = c.elem;
		} else if (c.astro >= 0) {
			aviso = "astro";
			av_n = c.astro + 1;
		} else
			for (const auto& [cid, p] : c.gente)
				if (p.frio >= FRIO_VAI && !p.morto) {
					aviso = "frio";
					av_n = std::max(av_n, p.frio);
				}
	}
	std::string marcas;   // quem precisa ser derrubado agora: o guardião aceso ou os ajudantes
	if (e.tipo == "selos" && c.aceso < static_cast<int32>(c.selos.size()))
		marcas = std::to_string(c.selos[c.aceso]);
	for (const auto& [gid, x] : c.u)
		if ((x.papel == AJUDA || x.papel == RELOGIO || x.papel == GUARDA || (gid == c.chefe && now < c.mostra_ate) || (e.tipo == "selos" && x.papel == SELO && val(e.p, "livre", 0) != 0 && c.selos.size() > static_cast<size_t>(c.aceso) && gid != c.selos[c.aceso])
			|| (x.papel == CHEFE && c.chefe2 != 0 && !x.imune && c.u.count(c.chefe) != 0 && c.u.count(c.chefe2) != 0 && (c.u.at(c.chefe).imune || c.u.at(c.chefe2).imune))) && vivo(gid) != nullptr)
			marcas += (marcas.empty() ? "" : ",") + std::to_string(gid);
	const auto tag = [&c](const map_session_data* sd) {   // o que cada um carrega: frio 1 a 10, 11 Sol, 12 Lua, 13 bomba, 14 minério, 15 raio
		const auto p = c.gente.find(sd->status.char_id);
		const bool bomba = std::any_of(c.areas.begin(), c.areas.end(), [sd](const Area& a) { return a.tipo == A_BOMBA && a.gid == sd->id; });
		const bool raio = std::any_of(c.areas.begin(), c.areas.end(), [sd](const Area& a) { return a.tipo == A_RAIO && a.gid == sd->id; });
		const int32 n = bomba ? 13 : raio ? 15 : p == c.gente.end() ? 0 : p->second.carga ? 14 : p->second.polo != 0 ? 10 + p->second.polo : p->second.frio;
		return "," + std::to_string(n) + "," + std::to_string(p != c.gente.end() ? p->second.cicatriz * geral("ab_cica") : 0);
	};
	std::string g;
	for (map_session_data* sd : dentro(c))
		g += (g.empty() ? "[" : ",[") + jtxt(sd->status.name) + "," + std::to_string(sd->battle_status.max_hp > 0 ? static_cast<int64>(sd->battle_status.hp) * 100 / sd->battle_status.max_hp : 0) + "," + (pc_isdead(sd) ? "1" : "0") + tag(sd) + "]";
	const bool luta = c.st == LUTA;
	const int64 corre = luta ? now - c.inicio : c.st == CONTANDO ? std::max<t_tick>(0, c.entrou + CONTAGEM - now) : c.fim - c.inicio;
	return "{\"k\":\"luta\",\"id\":" + std::to_string(c.d->id) + ",\"mao\":" + (c.mao ? "1" : "0") + ",\"arc\":" + std::to_string(c.arcano) + ",\"d\":" + std::to_string(nivel_de(c)) + ",\"st\":" + std::to_string(c.st) + ",\"e\":" + std::to_string(c.et) + ",\"s\":" + std::to_string((corre + 999) / 1000)
		+ ",\"lim\":" + std::to_string(luta ? std::max<int64>(0, val(c.d->p, "tempo", c.dif) - corre / 1000) : 0) + ",\"v\":" + std::to_string(c.vidas) + ",\"hp\":" + (ch ? mil(u->second.vida, u->second.max) : "-1")
		+ ",\"piso\":" + (ch ? mil(u->second.piso, u->second.max) : "0") + ",\"x\":[" + std::to_string(feito) + "," + std::to_string(total) + "],\"pz\":"
		+ std::to_string(luta && (e.tipo == "selos" || e.tipo == "escudo") ? std::max<t_tick>(0, c.prazo - now) : 0) + ",\"esc\":" + mil(c.escudo, c.escudo_max)
		+ ",\"co\":" + std::to_string(luta ? c.coroa_fase : 0) + ",\"ca\":" + std::to_string(luta && e.tipo == "chefe" && usa_de(e).count("calor") != 0 && c.calor - now <= 3000 ? std::max<int64>(0, (c.calor - now + 999) / 1000) : 0) + ",\"mk\":[" + marcas + "],\"hp2\":" + (c.chefe2 != 0 && c.u.count(c.chefe2) != 0 ? mil(c.u.at(c.chefe2).vida, c.u.at(c.chefe2).max) : "-1")
		+ ",\"ch\":" + std::to_string(ch ? c.d->chefe : 0) + ",\"cor\":[" + std::to_string(std::max(0, c.cor_vida)) + "," + std::to_string(c.cor_max) + "],\"av\":[" + jtxt(aviso) + "," + std::to_string(av_n) + "," + std::to_string(av_ms) + "," + jtxt(quem) + "],\"g\":[" + g + "]}";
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
		if (c.prova)   // solo: o que os outros puseram nele sai; comida, poção e o que ele mesmo refizer valem
			status_change_clear_buffs(com, SCCB_BUFFS);
		else
			grupo_chamar(*com);
		c.st = CONTANDO;
		c.entrou = now;
	}
	if (c.st == CONTANDO && DIFF_TICK(now, c.entrou) >= CONTAGEM) {
		c.st = LUTA;
		c.inicio = now;
		c.et = 0;
		c.vidas = c.arcano == ARC_DEATH ? 0 : val(c.d->p, "reviver", c.dif);
		c.gente.clear();
		c.minuto = false;
		comeca(c, now);
	}
	if (c.prova)   // ninguém mais entra na Provação
		for (map_session_data* sd : v)
			if (sd->status.char_id != c.dono)
				pc_setpos(sd, c.volta, c.vx, c.vy, CLR_TELEPORT);
	if (c.abismo != 0)
		for (auto& [cid, p] : c.gente)
			if (p.cicatriz != 0)
				if (map_session_data* sd = map_charid2sd(cid); sd != nullptr && sd->prev != nullptr && sd->m != c.m) {   // saiu da dungeon: a cicatriz fica lá dentro
					p.cicatriz = 0;
					refaz_vida(*sd);
				}
	if (c.st == LUTA) {
		cuida_mortos(c, now);
		if (c.st == LUTA)
			estoura(c, now);
		if (c.st == LUTA && now - c.inicio >= val(c.d->p, "tempo", c.dif) * 1000)
			acaba(c, false, "O tempo acabou.", now);
		if (c.st == LUTA)
			clima(c, etapa(c), now);
		if (c.st == LUTA && c.arcano != 0)
			arcano(c, etapa(c), now);
		if (c.st == LUTA && c.cor_max > 0 && c.cor_vida <= 0)
			acaba(c, false, txt(c.d->p, "coracao_fim").c_str(), now);
		if (c.st == LUTA && anda(c, now)) {
			tira_papel(c, AJUDA);
			tira_papel(c, SELO);
			ShowInfo("Midgard dungeon: %s %d, etapa %d em %d s.\n", c.d->nome.c_str(), nivel_de(c), c.et + 1, static_cast<int32>((now - c.desde) / 1000));   // para acertar os números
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

std::string abre(map_session_data& sd, const Def& d, int32 dif, Corrida*& out, bool mao = false, int32 arcano = 0) {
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
	c->prova = d.p.count("classe") != 0;
	c->mao = c->prova && mao;
	c->grau = c->prova ? dif : 0;
	c->abismo = !c->prova && dif > 10 ? dif - 10 : 0;
	c->arcano = c->abismo != 0 ? arcano : 0;
	c->dif = c->prova ? GRAU_DIF[dif] : c->abismo != 0 ? 2 : dif;
	c->copia = std::make_unique<Def>(c->prova ? no_grau(d, dif, mao) : c->abismo != 0 ? no_abismo(d, c->abismo) : ajustada(d, dif));
	c->d = c->copia.get();
	c->inst = inst;
	c->m = m;
	c->dono = sd.status.char_id;
	c->volta = sd.mapindex;
	c->vx = sd.x;
	c->vy = sd.y;
	c->criada = c->vazio = gettick();
	c->dia = premio_hoje();
	c->vidas = val(c->d->p, "reviver", c->dif);
	out = c.get();
	g_corridas[m] = std::move(c);
	return "";
}
std::string entrar(int32 fd, const std::string& req, map_session_data& sd, const std::string& resto) {
	std::istringstream in(resto);
	int32 id = 0, dif = 0;
	in >> id >> dif;
	const bool falhou = in.fail();
	std::set<std::string> op;
	for (std::string x; in >> x;)
		op.insert(x);
	const auto d = g_defs.find(id);
	const bool prova = d != g_defs.end() && d->second.p.count("classe") != 0;
	const int32 abismo = !prova && dif > 10 && dif <= 10 + ABISMOS ? dif - 10 : 0;
	if (falhou || d == g_defs.end() || dif < 0 || (dif >= (prova ? GRAUS : 3) && abismo == 0))
		return "err|Essa dungeon não existe neste servidor.";
	if (desligada(d->second))
		return "err|Esta dungeon está desligada no Configurar.";
	if (pc_isdead(&sd) || pc_cant_act(&sd))
		return "err|Feche loja, troca ou conversa com NPC antes de entrar.";
	if (corrida(sd.m) != nullptr)
		return "err|Você já está numa dungeon.";
	if (const map_data* md = map_getmapdata(sd.m); md == nullptr || md->instance_id > 0)
		return "err|Saia da instância atual antes.";
	if (prova) {
		if (!dungeon_classe(sd, txt(d->second.p, "classe")))
			return "err|Só " + txt(d->second.p, "classe") + " entra nesta Provação.";
		if (static_cast<int32>(sd.status.base_level) < d->second.nivel)
			return "err|" + std::string(sd.status.name) + " precisa do nível " + std::to_string(d->second.nivel) + ".";
		if (dif > premio_grau(sd))
			return "err|Vença o grau anterior primeiro.";
	} else
		for (const map_session_data* s : grupo_membros(sd))
			if (static_cast<int32>(s->status.base_level) < d->second.nivel)
				return "err|" + std::string(s->status.name) + " precisa do nível " + std::to_string(d->second.nivel) + ".";
	if (abismo != 0 && pc_get_group_level(&sd) < GM) {
		if (!premio_pesadelo(sd, id))
			return "err|Vença " + d->second.nome + " no Pesadelo primeiro.";
		if (abismo > premio_abismo(sd) + 1)
			return "err|Vença o nível anterior do Abismo primeiro, em qualquer dungeon.";
	}
	const std::string fechada = prova || pc_get_group_level(&sd) >= GM ? "" : premio_fechada(id);
	if (!fechada.empty() && op.count("passe") == 0)
		return "err|" + d->second.nome + " está fechada hoje. " + fechada;
	Corrida* c = nullptr;
	if (const std::string por = abre(sd, d->second, dif, c, op.count("mao") != 0, abismo >= geral("ab_arcano") ? premio_arcano(sd) : 0); !por.empty())
		return "err|" + por;
	if (!fechada.empty() && !premio_passe(sd)) {
		desfaz(c->m);
		return "err|Falta um Dungeon Pass.";
	}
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
	if (const std::string fechada = c->prova || pc_get_group_level(&sd) >= GM ? "" : premio_fechada(c->d->id); !fechada.empty() && c->dia != premio_hoje())   // o Dungeon Pass vale até a meia-noite
		return "err|Esta dungeon fechou à meia-noite. " + fechada;
	limpa(*c);
	const t_tick now = gettick();
	manda_areas(*c, now);
	for (map_session_data* s : dentro(*c)) {
		if (pc_isdead(s))
			status_revive(s, 100, 100, 0);
		status_percent_heal(s, 100, 100);
	}
	unit_warp(&sd, c->m, c->d->entra[0], c->d->entra[1], CLR_TELEPORT);
	if (const auto d = g_defs.find(c->d->id); d != g_defs.end()) {   // o que o Configurar mudou já vale aqui
		c->copia = std::make_unique<Def>(c->prova ? no_grau(d->second, c->grau, c->mao) : c->abismo != 0 ? no_abismo(d->second, c->abismo) : ajustada(d->second, c->dif));
		c->d = c->copia.get();
	}
	if (c->abismo != 0)   // quem venceu leva a carta: a próxima luta já é com outra
		c->arcano = c->abismo >= geral("ab_arcano") ? premio_arcano(sd) : 0;
	c->et = 0;
	c->cor_vida = c->cor_max = 0;
	c->vidas = val(c->d->p, "reviver", c->dif);
	c->gente.clear();
	c->st = CHEGANDO;   // chama o grupo e conta de novo
	return "ok|1";
}
std::string nossas(map_session_data& sd) {
	std::string l, g, off, pv;
	const int64 pct = std::clamp<int64>(config_int("dungeon", "vida_pct", 100), 1, 10000);
	for (const auto& [id, d] : g_defs) {
		if (d.p.count("classe") != 0) {   // Provação: a vida, o reviver e o tempo de cada grau, com o bot e sem
			std::string t[2][3];
			for (int32 m = 0; m < 2; ++m)
				for (int32 k = 0; k < GRAUS; ++k) {
					const Def a = no_grau(d, k, m != 0);
					const char* v = k > 0 ? "," : "";
					t[m][0] += v + std::to_string(val(a.p, "vida", 0));
					t[m][1] += v + std::to_string(val(a.p, "reviver", 0));
					t[m][2] += v + std::to_string(val(a.p, "tempo", 0));
				}
			pv += (pv.empty() ? "[" : ",[") + std::to_string(id) + "," + jtxt(d.nome) + "," + jtxt(d.mapa) + "," + std::to_string(d.nivel) + "," + jtxt(txt(d.p, "classe")) + ",[" + t[0][0] + "],[" + t[0][1] + "],[" + t[0][2] + "],[" + t[1][0] + "],[" + t[1][2] + "]]";
			continue;
		}
		if (desligada(d)) {
			off += (off.empty() ? "" : ",") + std::to_string(id);
			continue;
		}
		std::string t[3];   // vida, reviver e tempo como vão valer na próxima entrada
		for (int32 k = 0; k < 3; ++k) {
			const Def a = ajustada(d, k);
			const std::string v = k > 0 ? "," : "";
			t[0] += v + std::to_string(val(a.p, "vida", k) * pct / 100);
			t[1] += v + std::to_string(val(a.p, "reviver", k));
			t[2] += v + std::to_string(val(a.p, "tempo", k));
		}
		l += (l.empty() ? "[" : ",[") + std::to_string(id) + "," + jtxt(d.nome) + "," + jtxt(d.mapa) + "," + std::to_string(d.nivel) + "," + std::to_string(d.et.size()) + ",[" + t[0] + "],[" + t[1] + "],[" + t[2] + "]]";
	}
	for (const map_session_data* s : grupo_membros(sd))
		g += (g.empty() ? "[" : ",[") + jtxt(s->status.name) + "," + std::to_string(s->status.base_level) + "]";
	std::string ab, mais;
	for (const auto& [id, d] : g_defs)
		if (const int32 s = val(d.p, "ab_mais", 0); s > 0)
			mais += (mais.empty() ? "[" : ",[") + std::to_string(id) + "," + std::to_string(s) + "]";
	for (int32 n = 1; n <= ABISMOS; ++n)
		ab += (n > 1 ? "," : "") + std::to_string(abismo_vida(n));
	const Corrida* c = corrida(sd.m);
	return "ok|{\"l\":[" + l + "],\"pv\":[" + pv + "],\"off\":[" + off + "],\"gm\":" + (pc_get_group_level(&sd) >= GM ? "1" : "0") + ",\"g\":[" + g + "],\"ab\":{\"ate\":" + std::to_string(premio_abismo(sd)) + ",\"vida\":[" + ab + "],\"tempo\":" + std::to_string(geral("ab_tempo")) + ",\"mais\":[" + mais + "],\"cica\":" + std::to_string(geral("ab_cica"))
		+ ",\"bot\":[" + std::to_string(config_int("dungeon", "bot_ms", 600)) + "," + std::to_string(geral("ab_bot")) + "],\"dupla\":" + std::to_string(geral("ab_dupla")) + ",\"rev\":" + std::to_string(geral("ab_reviver")) + ",\"arc\":[" + std::to_string(premio_arcano(sd)) + "," + (premio_pode_virar(sd) ? "1" : "0") + "," + std::to_string(premio_arcanos(sd)) + "," + std::to_string(geral("ab_arcano")) + "," + std::to_string(premio_arcanos(sd, true)) + "]},\"in\":" + std::to_string(c != nullptr && !c->saindo ? c->d->id : 0) + "}";
}
/// Tela Configurar: o padrão e o que vale agora, para as três dificuldades.
std::string cfg() {
	std::string g, k, l;
	for (const Ajuste& a : GERAIS)
		g += (g.empty() ? "\"" : ",\"") + std::string(a.chave) + "\":[" + std::to_string(a.base) + "," + std::to_string(config_int("dungeon", a.chave, a.base)) + "]";
	const auto limites = [&k](const Ajuste& a) { k += (k.empty() ? "\"" : ",\"") + std::string(a.chave) + "\":[" + std::to_string(a.min) + "," + std::to_string(a.max) + "]"; };
	std::for_each(std::begin(GERAIS), std::end(GERAIS), limites);
	std::for_each(std::begin(AJUSTES), std::end(AJUSTES), limites);
	for (const auto& [id, d] : g_defs) {
		if (d.p.count("classe") != 0)   // as Provações têm os números delas nos prêmios (dungeon_premio.hpp)
			continue;
		const t_ajustes aj = ajustes(d);
		std::string v;
		for (const Ajuste& a : AJUSTES) {
			if (padrao_aj(d, a, 0) < 0)
				continue;
			std::string antes, agora;
			for (int32 dif = 0; dif < 3; ++dif) {
				const int32 p = padrao_aj(d, a, dif);
				const auto it = aj.find(por_dif(dif, a.chave));
				antes += (dif > 0 ? "," : "") + std::to_string(p);
				agora += "," + std::to_string(it == aj.end() ? p : it->second);
			}
			v += (v.empty() ? "\"" : ",\"") + std::string(a.chave) + "\":[" + antes + agora + "]";
		}
		l += (l.empty() ? "[" : ",[") + std::to_string(id) + "," + jtxt(d.nome) + "," + (aj.count("off") != 0 ? "1" : "0") + ",{" + v + "}]";
	}
	return "ok|{\"g\":{" + g + "},\"k\":{" + k + "},\"l\":[" + l + "]}";
}
std::string cfgset(const map_session_data& sd, const std::string& resto) {
	std::istringstream in(resto);
	int32 id = -1;
	std::string texto;
	in >> id >> texto;   // sem texto: tudo no padrão
	const std::string by = "gm:" + std::to_string(sd.status.char_id);
	if (id == 0) {
		std::vector<std::pair<const char*, int32>> muda;
		for (const auto& x : parte(texto, ';')) {
			const size_t i = x.find('=');
			const auto a = std::find_if(std::begin(GERAIS), std::end(GERAIS), [&](const Ajuste& q) { return x.compare(0, i, q.chave) == 0; });
			if (i == std::string::npos || a == std::end(GERAIS) || !numero(x.substr(i + 1)))
				return "err|Pedido inválido.";
			const int32 v = std::atoi(x.c_str() + i + 1);
			if (v < a->min || v > a->max)
				return "err|Fora do limite: " + std::string(a->chave) + " vai de " + std::to_string(a->min) + " a " + std::to_string(a->max) + ".";
			muda.emplace_back(a->chave, v);
		}
		for (const auto& [k, v] : muda)
			if (config_int("dungeon", k, -1) != v && !set_config_int("dungeon", k, v, by.c_str()))
				return "err|O banco não gravou; veja o log do servidor.";
		return "ok|1";
	}
	const auto d = g_defs.find(id);
	if (d == g_defs.end() || d->second.p.count("classe") != 0)
		return "err|Essa dungeon não existe neste servidor.";
	t_ajustes aj;
	if (const std::string por = le_ajustes(d->second, texto, aj); !por.empty())
		return "err|" + por;
	std::string novo;
	for (const auto& [k, v] : aj)
		novo += (novo.empty() ? "" : ";") + k + "=" + std::to_string(v);
	if (novo != config_str("dungeon", chave_aj(id).c_str(), "") && !set_config_str("dungeon", chave_aj(id).c_str(), novo, by.c_str()))
		return "err|O banco não gravou; veja o log do servidor.";
	return "ok|1";
}

/// O que este personagem precisa cumprir agora. Só a ordem mais urgente vale: casa segura, meteoro, lado, fogueira.
struct Olho {
	uint32 cid = 0;
	int32 polo = 0, meta = 0, campo = 0;   ///< meta: fuga ou ponto a dominar, tem de estar a até tanto dele, neste campo
	int32 grupo = 0;            ///< a casa segura que vale agora, quando elas vêm em sequência
	bool segura = false, divide = false, lado = false, aquece = false;
	std::vector<t_xy> outros;   ///< quem carrega a bomba foge deles
	std::vector<Area> vai;      ///< tem de estar dentro de uma destas
	bool exige() const { return segura || divide || lado || aquece || meta != 0 || !outros.empty() || !vai.empty(); }
};
/// O minério (ou a alma) que cabe a este personagem: cada um vai no que está mais perto, sem dois no mesmo.
const Area* meu_orbe(const Corrida& c, const map_session_data& sd) {
	std::vector<const Area*> l;
	for (const Area& a : c.areas)
		if (a.tipo == A_ORBE)
			l.push_back(&a);
	if (l.empty())
		return nullptr;
	std::vector<const map_session_data*> v;
	for (const map_session_data* s : de_pe(c))
		if (const auto p = c.gente.find(s->status.char_id); p == c.gente.end() || !p->second.carga)
			v.push_back(s);
	while (!l.empty() && !v.empty()) {
		size_t mi = 0, mj = 0;
		float menos = 1e9f;
		for (size_t i = 0; i < l.size(); ++i)
			for (size_t j = 0; j < v.size(); ++j)
				if (const float d = std::hypot(l[i]->x - v[j]->x, l[i]->y - v[j]->y); d < menos) {
					menos = d;
					mi = i;
					mj = j;
				}
		if (v[mj] == &sd)
			return l[mi];
		l.erase(l.begin() + static_cast<std::ptrdiff_t>(mi));
		v.erase(v.begin() + static_cast<std::ptrdiff_t>(mj));
	}
	return nullptr;
}
/// Quanto falta até o meio, se este personagem saiu da sala. 0 = está nela.
int32 longe(const Corrida& c, const map_session_data& sd) {
	const int32 aqui = c.meio.empty() || c.coracao != 0 ? UINT16_MAX : falta(c, c.meio, sd.x, sd.y);
	return aqui != UINT16_MAX && aqui > sala(c) * 14 + 40 ? aqui : 0;
}
Olho olho(const Corrida& c, const map_session_data& sd, t_tick now) {
	Olho o;
	o.cid = sd.status.char_id;
	const auto eu = c.gente.find(o.cid);
	if (eu != c.gente.end())
		o.polo = eu->second.polo;
	t_tick antes = INT64_MAX;
	for (const Area& a : c.areas) {
		if (a.tipo == A_SEGURA && (!a.eclipse || a.estoura - now <= FUGIR_ECLIPSE) && a.nasceu - now <= 1000 && a.estoura < antes) {
			antes = a.estoura;
			o.segura = true;
			o.grupo = a.grupo;
		}
		o.divide = o.divide || a.tipo == A_DIVIDE;
		o.lado = o.lado || (o.polo != 0 && (a.tipo == A_SOL || a.tipo == A_LUA));
		o.aquece = o.aquece || (a.tipo == A_FOGO && eu != c.gente.end() && eu->second.aquece);
		if (a.tipo == A_BOMBA && a.dono == o.cid)
			for (const map_session_data* s : de_pe(c))
				if (s != &sd)
					o.outros.push_back({ s->x, s->y });
	}
	o.divide = o.divide && !o.segura;
	o.lado = o.lado && !o.segura && !o.divide;
	o.aquece = o.aquece && !o.segura && !o.divide && !o.lado;
	if (o.aquece && eu->second.frio < FRIO_CORRE)   // ainda dá para esperar: não atravessa as lanças até a fogueira
		o.aquece = std::none_of(c.areas.begin(), c.areas.end(), [](const Area& a) { return a.tipo == A_PERIGO; });
	if (!o.segura && !o.divide && !o.lado) {   // onde ele tem de estar, do mais urgente para o menos
		const auto todas = [&](auto serve, float raio = 0) {
			for (const Area& a : c.areas)
				if (serve(a)) {
					o.vai.push_back(a);
					if (raio > 0)
						o.vai.back().r = raio;
				}
			return !o.vai.empty();
		};
		const auto tipo = [](int32 t) { return [t](const Area& a) { return a.tipo == t; }; };
		const bool raio = std::any_of(c.areas.begin(), c.areas.end(), [&o](const Area& a) { return a.tipo == A_RAIO && a.dono == o.cid; });
		if (raio && todas([](const Area& a) { return a.tipo == A_PARARAIO && a.w == 0; }, 2)) {
		} else if (eu != c.gente.end() && eu->second.carga && todas(tipo(A_FORJA), 2)) {
		} else if (const Area* q = meu_orbe(c, sd); q != nullptr) {
			o.vai.push_back(*q);
			o.vai.back().r = 1;
		} else if (todas(tipo(A_COBRE))) {
		} else if (todas(de_terra, 2)) {
		} else if (todas(tipo(A_PERTO), PERTO_R - 1)) {
		} else if (todas(tipo(A_LUZ), static_cast<float>(val(c.d->p, "luz", c.dif, 7) - 2))) {
		} else if (laco_vale(c) && todas([&o](const Area& a) { return a.tipo == A_LACO && a.dono == o.cid; }, LACO_R - 1)) {
		}
	}
	if (etapa(c).tipo == "dominar" && c.ponto < static_cast<int32>(c.campos.size())) {
		if (const int32 aqui = falta(c, c.campos[c.ponto], sd.x, sd.y); aqui != UINT16_MAX) {
			o.meta = std::max((val(etapa(c).p, "raio", c.dif, 4) - 1) * 10, aqui - 160);
			o.campo = c.ponto;
		}
	} else if (etapa(c).tipo == "fuga" && !c.rota.empty() && !c.campos.empty()) {   // fuga: até o próximo portão, ou até o fim; de pedaço em pedaço, que a busca não vê o mapa inteiro
		const int32 aqui = falta(c, c.campos[0], sd.x, sd.y), alvo = c.portao < c.portoes.size() ? c.portoes[c.portao].dist + 190 : 40;
		if (aqui != UINT16_MAX)
			o.meta = std::max(alvo, aqui - 160);
	} else if (const int32 aqui = longe(c, sd); aqui != 0) {   // fugindo de área em área, foi parar no corredor: volta para a sala
		o.meta = std::max(sala(c) * 14, aqui - 160);
		o.campo = -1;
	}
	return o;
}
/// Perigo na célula que o bot já "viu": área comum depois do atraso; o ponteiro, um pouco antes de aparecer; e o que ele precisa cumprir.
bool perigo(const Corrida& c, const Olho& o, int32 x, int32 y, t_tick now, t_tick atraso) {
	bool segura = !o.segura, divide = !o.divide, lado = !o.lado, fogo = !o.aquece;
	for (const Area& a : c.areas)
		switch (a.tipo) {
		case A_PERIGO:
		case A_REDEMOINHO:
			if ((a.cedo || now >= a.nasceu + (a.forma == 2 ? -MAO_CADA[c.dif] : atraso)) && cobre(a, x, y))
				return true;
			break;
		case A_AGUA:
		case A_BARREIRA:
		case A_ABISMO:
			if (cobre(a, x, y))
				return true;
			break;
		case A_SEGURA: segura = segura || (a.grupo == o.grupo && cobre(a, x, y)); break;
		case A_DIVIDE: divide = divide || cobre(a, x, y); break;
		case A_SOL: lado = lado || (o.polo == 1 && cobre(a, x, y)); break;
		case A_LUA: lado = lado || (o.polo == 2 && cobre(a, x, y)); break;
		case A_FOGO: fogo = fogo || cobre(a, x, y); break;
		case A_BOMBA:
		case A_RAIO:
			if (a.dono != o.cid && a.estoura - now <= 1500 && cobre(a, x, y))
				return true;
			break;
		default: break;
		}
	for (const t_xy& p : o.outros)
		if (std::max(std::abs(p[0] - x), std::abs(p[1] - y)) <= 5)
			return true;
	if (!o.vai.empty() && std::none_of(o.vai.begin(), o.vai.end(), [x, y](const Area& a) { return cobre(a, x, y); }))
		return true;
	return !(segura && divide && lado && fogo) || (o.meta != 0 && falta(c, o.campo < 0 ? c.meio : c.campos[o.campo], x, y) > o.meta);
}
/// A célula já está em cima de algo que fere? (custa mais atravessar)
bool ferve(const Corrida& c, int32 x, int32 y, t_tick now) {
	return std::any_of(c.areas.begin(), c.areas.end(), [&](const Area& a) { return (a.tipo == A_PERIGO || a.tipo == A_REDEMOINHO || a.tipo == A_AGUA || a.tipo == A_BARREIRA || a.tipo == A_ABISMO) && now >= a.nasceu && cobre(a, x, y); });
}
/// Há algo que mude o jeito de andar?
bool cuidado(const Corrida& c) { return !c.areas.empty() || !c.rota.empty(); }

/// O caminho, a partir do passo `i`, pisa numa área que já está no chão?
bool pisa(const Corrida& c, const Olho& o, const walkpath_data& w, int32 i, int32 x, int32 y, t_tick now) {
	for (; i < w.path_len; ++i) {
		x += dirx[w.path[i]];
		y += diry[w.path[i]];
		if (perigo(c, o, x, y, now, 0))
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
bool busca(const Corrida& c, const Olho& o, const map_session_data& sd, const t_xy& alvo, int32 alcance, bool fuga, t_tick now, t_tick atraso, t_caminho& cam) {
	constexpr int32 DESVIO = 60;   // até 6 células a mais para sair do lado certo
	cam.clear();
	if (!fuga && perigo(c, o, sd.x, sd.y, now, 0))
		return false;
	const int32 raio = fuga && o.exige() ? 45 : 24, lado = raio * 2 + 1;
	const bool frio = fuga && !ferve(c, sd.x, sd.y, now);   // de fora das áreas, atravessar uma custa caro
	t_tick resta = INT32_MAX;
	for (const Area& a : c.areas)
		if ((a.tipo == A_PERIGO || a.tipo == A_REDEMOINHO) ? cobre(a, sd.x, sd.y) : (a.tipo == A_SEGURA || a.tipo == A_DIVIDE) && !cobre(a, sd.x, sd.y))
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
		if (n != aqui && (!fuga || !perigo(c, o, x, y, now, atraso))) {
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
			if (!fuga && perigo(c, o, sd.x + a - raio, sd.y + b - raio, now, 0))
				continue;
			const int32 q = b * lado + a, v = k + (dirx[d] != 0 && diry[d] != 0 ? 14 : 10) + (frio && ferve(c, sd.x + a - raio, sd.y + b - raio, now) ? 40 : 0);
			if (v < custo[q]) {
				custo[q] = v;
				de[q] = n;
				fila.push({ v, q });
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
	else if (verbo == "virar")
		out = corrida(sd.m) != nullptr ? "err|Saia da dungeon antes." : premio_virar(sd);
	else if (verbo == "rank")
		out = rank_ui(resto);
	else if (verbo == "cfg" || verbo == "cfgset")
		out = pc_get_group_level(&sd) < GM ? "err|Só para administradores." : verbo == "cfg" ? cfg() : cfgset(sd, resto);
	else if (verbo == "vivo") {
		if (Corrida* c = corrida(sd.m); c != nullptr && !c->saindo) {
			c->visto.clear();
			manda_areas(*c, gettick());
		}
		out = "ok|1";
	} else
		return premio_ui(fd, sd, req, verbo, resto, out);
	return true;
}

bool dungeon_aqui(int16 m) { return corrida(m) != nullptr; }
bool dungeon_sem_bot(const map_session_data& sd) {
	const Corrida* c = corrida(sd.m);
	return c != nullptr && c->mao && !c->saindo;
}
bool dungeon_classe(const map_session_data& sd, const std::string& classe) {
	static const std::map<std::string, uint64> QUAIS = { { "Windhawk", MAPID_WINDHAWK }, { "Sky Emperor", MAPID_SKY_EMPEROR }, { "Cardinal", MAPID_CARDINAL }, { "Arch Mage", MAPID_ARCH_MAGE },
		{ "Night Watch", MAPID_NIGHT_WATCH }, { "Shinkiro / Shiranui", MAPID_SHINKIROSHIRANUI }, { "Biolo", MAPID_BIOLO }, { "Troubadour / Trouvere", MAPID_TROUBADOURTROUVERE }, { "Shadow Cross", MAPID_SHADOW_CROSS },
		{ "Inquisitor", MAPID_INQUISITOR }, { "Dragon Knight", MAPID_DRAGON_KNIGHT }, { "Imperial Guard", MAPID_IMPERIAL_GUARD }, { "Meister", MAPID_MEISTER }, { "Abyss Chaser", MAPID_ABYSS_CHASER },
		{ "Elemental Master", MAPID_ELEMENTAL_MASTER }, { "Soul Ascetic", MAPID_SOUL_ASCETIC }, { "Spirit Handler", MAPID_SPIRIT_HANDLER }, { "Hyper Novice", MAPID_HYPER_NOVICE } };
	const auto it = QUAIS.find(classe);
	return it != QUAIS.end() && (sd.class_ & MAPID_FOURTHMASK) == it->second;
}
std::string dungeon_nome(int32 id) { const auto d = g_defs.find(id); return d != g_defs.end() ? d->second.nome : std::to_string(id); }

int32 dungeon_cicatriz(const map_session_data& sd) {
	const Corrida* c = corrida(sd.m);
	const auto p = c != nullptr && c->abismo != 0 ? c->gente.find(sd.status.char_id) : decltype(c->gente.find(0)){};
	return c == nullptr || c->abismo == 0 || p == c->gente.end() ? 0 : std::min(CICATRIZ_TETO, p->second.cicatriz * geral("ab_cica"));
}

int64 dungeon_cura(const block_list& bl, int64 hp) {
	const Corrida* c = hp > 0 && bl.type == BL_PC ? corrida(bl.m) : nullptr;
	if (c == nullptr || c->arcano == 0 || c->st != LUTA)
		return hp;
	const bool forte = c->abismo >= 6;
	if (c->arcano == ARC_TEMPERANCE)
		return std::max<int64>(1, forte ? hp / 3 : hp / 2);
	if (c->arcano == ARC_HERMIT && forte)
		return std::max<int64>(1, hp * 7 / 10);
	if (const t_tick now = relogio(); c->arcano == ARC_HANGED && now >= c->dor_de && now < c->dor_ate) {   // machuca, mas não mata: para em 30% da vida
		const status_data* st = status_get_status_data(const_cast<block_list&>(bl));
		return -std::clamp<int64>(hp / 2, 0, std::max<int64>(0, static_cast<int64>(st->hp) - st->max_hp * int64{ 3 } / 10));
	}
	return hp;
}
bool dungeon_isolado(const map_session_data& de, const map_session_data& em, uint16 skill_id) {
	const Corrida* c = corrida(em.m);
	return c != nullptr && c->arcano == ARC_HERMIT && c->st == LUTA && de.status.char_id != em.status.char_id && skill_id != ALL_RESURRECTION;
}

int32 dungeon_golpe(block_list* src, mob_data& md, int32 hp, int64 inteiro, uint16 skill_id) {
	Corrida* c = hp > 0 ? corrida(md.m) : nullptr;
	if (c == nullptr)
		return hp;
	const auto it = c->u.find(md.id);
	if (it == c->u.end())
		return hp;
	Unid& u = it->second;
	block_list* dono = src != nullptr ? battle_get_master(src) : nullptr;
	const map_session_data* sd = dono != nullptr ? BL_CAST(BL_PC, dono) : nullptr;
	int64 vale = c->st == LUTA && !u.imune ? std::max<int64>(hp, inteiro) : 0;
	if (c->arcano == ARC_DEVIL)
		vale += vale * 3 / 10;
	const auto conta = [&](int64 n) {
		if (sd == nullptr || n <= 0)
			return;
		Pessoa& p = c->gente[sd->status.char_id];
		p.dano += n;
		p.maior = std::max(p.maior, n);
	};
	if (u.papel == CHEFE && vale > 0) {
		if (c->astro >= 0 && (sd == nullptr || std::none_of(c->areas.begin(), c->areas.end(), [sd](const Area& a) { return a.tipo == A_SEGURA && cobre(a, sd->x, sd->y); })))
			vale = 0;   // fora do astro aceso
		if (c->veu != 0 && (skill_id != 0 && skill_get_type(skill_id) == BF_MAGIC) == (c->veu == 2))   // The High Priestess: o véu
			vale = std::max<int64>(1, vale * (c->abismo >= 6 ? 55 : 65) / 100);
		if (c->arcano == ARC_EMPEROR && vivos(*c, GUARDA) > 0)   // os guardas ficam na frente
			vale = std::max<int64>(1, vale * 3 / 10);
		if (c->couraca || (ha(*c, A_PERTO) && (sd == nullptr || distance_bl(sd, &md) > PERTO_R)))
			vale = 0;
		if (std::any_of(c->areas.begin(), c->areas.end(), [&md](const Area& a) { return de_terra(a) && !cobre(a, md.x, md.y); }))
			vale = std::max<int64>(1, vale / 5);
		if (usa_de(etapa(*c)).count("investida") != 0)   // parado na parede, dói o dobro; em pé, a metade
			vale = relogio() < c->aberto ? vale * 2 : std::max<int64>(1, vale / 2);
		if (c->escudo_max > 0) {   // eclipse: só o escudo recebe
			const int64 n = std::min<int64>(vale, c->escudo);
			c->escudo -= n;
			conta(n);
			vale = 0;
		}
	} else if (u.papel == SELO && val(etapa(*c).p, "livre", 0) == 0 && (c->aceso >= static_cast<int32>(c->selos.size()) || c->selos[c->aceso] != md.id))
		vale = 0;
	if (u.papel == COPIA && sd != nullptr)
		c->gente[sd->status.char_id].errou = true;
	vale = std::clamp<int64>(vale, 0, std::max<int64>(0, u.vida - u.piso));
	u.vida -= vale;
	if (u.vida <= 0 && vale > 0 && (u.papel == ONDA || u.papel == AJUDA) && usa_de(etapa(*c)).count("almas") != 0)
		c->almas.push_back({ md.x, md.y });
	conta(vale);
	// A barra vira a proporção da vida de verdade; o golpe inteiro segue, e o status_damage desconta exatamente ele.
	const uint32 barra = u.vida <= 0 ? 0 : static_cast<uint32>(std::max(1.0, static_cast<double>(u.vida) / static_cast<double>(u.max) * md.status.max_hp));
	md.status.hp = barra + static_cast<uint32>(hp);
	return hp;
}

/// Quanto falta (x10) para este invasor chegar ao coração.
static int32 ate_coracao(const Corrida& c, const Unid& u, const mob_data& md) { return falta(c, c.campos[u.papel == ONDA ? u.rumo : 0], md.x, md.y); }
int32 dungeon_prioridade(const map_session_data& sd) {
	const Corrida* c = corrida(sd.m);
	int32 melhor = 0, perto = AJUDA_ALCANCE + 1;
	if (c == nullptr || c->st != LUTA)
		return 0;
	if (const mob_data* md = vivo(c->relogio); md != nullptr)   // a ampulheta vem antes de tudo
		return md->id;
	const auto guarda = [&]() {   // The Emperor e The Hierophant: o guarda ou o sacerdote mais perto
		int32 gid = 0, menos = 25;
		for (const auto& [g, u] : c->u)
			if (const mob_data* md = u.papel == GUARDA ? vivo(g) : nullptr; md != nullptr && distance_bl(&sd, md) < menos) {
				menos = distance_bl(&sd, md);
				gid = g;
			}
		return gid;
	};
	if (c->coracao != 0) {   // quem está mais perto do coração, e não do personagem
		int32 menos = CORACAO_PERTO * 10 + 1;
		for (const auto& [gid, u] : c->u)
			if (u.papel == AJUDA || u.papel == ONDA)
				if (const mob_data* md = vivo(gid); md != nullptr)
					if (const int32 d = ate_coracao(*c, u, *md); d < menos) {
						menos = d;
						melhor = gid;
					}
		return melhor != 0 ? melhor : guarda();
	}
	for (const auto& [gid, u] : c->u)
		if (u.papel == AJUDA)
			if (const mob_data* md = vivo(gid); md != nullptr && distance_bl(&sd, md) < perto) {
				perto = distance_bl(&sd, md);
				melhor = gid;
			}
	if (melhor == 0)
		melhor = guarda();
	if (melhor == 0 && etapa(*c).tipo == "defender") {   // o mais perto de chegar
		int32 menos = UINT16_MAX;
		for (const auto& [gid, u] : c->u)
			if (u.papel == ONDA)
				if (const mob_data* md = vivo(gid); md != nullptr && distance_bl(&sd, md) <= AJUDA_ALCANCE)
					if (const int32 d = falta(*c, c->campos[u.rumo], md->x, md->y); d < menos) {
						menos = d;
						melhor = gid;
					}
	}
	if (melhor == 0 && c->chefe2 != 0 && etapa(*c).tipo == "chefe") {   // gêmeas: a que tem mais vida, antes de a outra se fechar
		const auto a = c->u.find(c->chefe), b = c->u.find(c->chefe2);
		if (a != c->u.end() && b != c->u.end()) {
			const int64 dif = a->second.vida * 1000 / a->second.max - b->second.vida * 1000 / b->second.max;
			if (a->second.imune || b->second.imune || std::abs(dif) > FOLGA_IRMAS[c->dif] / 2)
				melhor = dif > 0 ? c->chefe : c->chefe2;
		}
	}
	return melhor;
}

bool dungeon_alvo(const mob_data& md) {
	const Corrida* c = corrida(md.m);
	const auto it = c != nullptr ? c->u.find(md.id) : decltype(c->u.find(0)){};
	if (c == nullptr || it == c->u.end())
		return true;
	if (it->second.papel == CORACAO || it->second.papel == LANTERNA || it->second.papel == COPIA || it->second.imune || (it->second.papel == CHEFE && c->couraca))
		return false;
	if (c->coracao != 0 && (it->second.papel == ONDA || it->second.papel == AJUDA) && ate_coracao(*c, it->second, md) > CORACAO_PERTO * 10)
		return false;   // ainda longe: ele que venha
	if (it->second.papel == SELO && val(etapa(*c).p, "livre", 0) != 0)
		return true;
	if (it->second.papel == SELO)
		return c->aceso < static_cast<int32>(c->selos.size()) && c->selos[c->aceso] == md.id;
	return it->second.papel != CHEFE || (c->st == LUTA && (c->escudo > 0 || (c->escudo_max == 0 && it->second.vida > it->second.piso)));
}

e_dungeon_bot dungeon_bot(const map_session_data& sd, int16& x, int16& y, const block_list* alvo, int32 alcance, t_caminho* cam) {
	const Corrida* c = corrida(sd.m);
	if (c == nullptr || c->st != LUTA || (!cuidado(*c) && longe(*c, sd) == 0))
		return DBOT_LIVRE;
	const t_tick now = relogio(), atraso = std::clamp<t_tick>(config_int("dungeon", "bot_ms", 600) + c->abismo * geral("ab_bot"), 0, 5000);
	const Olho o = olho(*c, sd, now);
	if (!perigo(*c, o, sd.x, sd.y, now, atraso))
		return DBOT_LIVRE;
	if (sd.ud.walktimer != INVALID_TIMER && !perigo(*c, o, sd.ud.to_x, sd.ud.to_y, now, atraso))
		return DBOT_FICAR;   // já está saindo
	t_caminho meu;
	t_caminho& v = cam != nullptr ? *cam : meu;
	const t_xy a = alvo != nullptr && alvo->m == sd.m ? t_xy{ alvo->x, alvo->y } : t_xy{ -1, -1 };
	if (!busca(*c, o, sd, a, alcance, true, now, atraso, v) || v.empty()) {
		if (o.vai.empty() && !o.divide && !o.aquece)
			return DBOT_LIVRE;
		Olho so = o;   // onde ele devia estar está coberto de perigo: primeiro sair vivo, depois voltar
		so.vai.clear();
		so.divide = so.aquece = false;
		if (!perigo(*c, so, sd.x, sd.y, now, atraso) || !busca(*c, so, sd, a, alcance, true, now, atraso, v) || v.empty())
			return DBOT_LIVRE;
	}
	x = v.back().first;
	y = v.back().second;
	return DBOT_ANDAR;
}
bool dungeon_defende(const map_session_data& sd) {
	const Corrida* c = corrida(sd.m);
	return c != nullptr && c->st == LUTA && c->coracao != 0;
}
bool dungeon_areas(const map_session_data& sd) {
	const Corrida* c = corrida(sd.m);
	return c != nullptr && c->st == LUTA && cuidado(*c);
}
bool dungeon_livre(const map_session_data& sd, int16 x, int16 y) {
	const Corrida* c = corrida(sd.m);
	if (c == nullptr || c->st != LUTA || !cuidado(*c))
		return true;
	walkpath_data w{};
	return path_search(&w, sd.m, sd.x, sd.y, x, y, 0, CELL_CHKNOPASS) && !pisa(*c, olho(*c, sd, relogio()), w, 0, sd.x, sd.y, relogio());
}
bool dungeon_cruza(const map_session_data& sd) {
	const Corrida* c = corrida(sd.m);
	if (c == nullptr || c->st != LUTA || !cuidado(*c) || sd.ud.walktimer == INVALID_TIMER)
		return false;
	const Olho o = olho(*c, sd, relogio());
	if (perigo(*c, o, sd.x, sd.y, relogio(), 0))
		return false;   // já dentro de uma: andar é sair
	// destino trocado no meio do passo: o servidor só refaz o caminho na próxima célula
	return sd.ud.state.change_walk_target ? !dungeon_livre(sd, sd.ud.to_x, sd.ud.to_y) : pisa(*c, o, sd.ud.walkpath, sd.ud.walkpath.path_pos, sd.x, sd.y, relogio());
}
bool dungeon_caminho(const map_session_data& sd, int16 x, int16 y, int32 alcance, t_caminho& cam) {
	cam.clear();
	if (alcanca(sd.m, sd.x, sd.y, { x, y }, alcance))
		return true;
	const Corrida* c = corrida(sd.m);
	return c != nullptr && busca(*c, olho(*c, sd, relogio()), sd, { x, y }, alcance, false, relogio(), 0, cam);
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
		v.chefe2 = c->chefe2;
		v.coracao = c->cor_vida;
		v.portao = static_cast<int32>(c->portao);
		v.aviso = c->av.ate > relogio() ? c->av.nome : "";
		for (const auto& [cid, p] : c->gente) {
			v.frio = std::max(v.frio, p.frio);
			v.cicatrizes += p.cicatriz;
		}
		v.duplas = c->duplas;
		v.lim = val(c->d->p, "tempo", c->dif);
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
	return d != g_defs.end() && abre(sd, d->second, dif % 100, c, false, dif / 100).empty() ? c->m : -1;   // dif + 100 x Arcano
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
		area(*c, A_PERIGO, x, y, r, relogio(), ms);
	}
}
void motor_fecha(int16 m) {
	g_teste = 0;
	desfaz(m);
}

}  // namespace midgard
