// Midgard -- a prosa do lounge (#1612). Ver prosa.hpp; as cenas ficam no prosa_falas.hpp.

#include "prosa.hpp"

#include <algorithm>
#include <cmath>
#include <cstdlib>
#include <ctime>
#include <map>
#include <set>
#include <sstream>
#include <unordered_map>

#include <common/mmo.hpp>
#include <common/random.hpp>
#include <common/showmsg.hpp>
#include <common/socket.hpp>  // last_tick
#include <common/sql.hpp>
#include <common/strlib.hpp>
#include <common/timer.hpp>

#include "../chat.hpp"
#include "../clif.hpp"
#include "../itemdb.hpp"
#include "../map.hpp"
#include "../mob.hpp"
#include "../pc.hpp"
#include "../population_engine.hpp"
#include "../status.hpp"
#include "../unit.hpp"
#include "grupo.hpp"
#include "grupo_interno.hpp"
#include "lounge.hpp"
#include "midgard.hpp"
#include "morador.hpp"
#include "prosa_falas.hpp"

namespace midgard {

namespace {

// ---------------------------------------------------------------- cenas (lidas uma vez)

const char* const JEITOS[] = { "pao", "conv", "dorm", "cole", "dram", "zoe", "certo", "com", "desc", "mole" };
/// Humor para o qual cada jeito volta.
constexpr int32 HUMOR_BASE[] = { 0, 20, 10, 5, -10, 25, 0, 15, -5, 20 };
const char* const CLASSES[] = { "sword", "mage", "archer", "aco", "merch", "thief", "tk", "gun", "ninja", "doram", "nov" };
const char* const FATOS[] = { "missao", "queda", "carta", "mvp", "nivel", "roupa", "refino", "quebrou", "prato" };
const std::map<std::string, int32> EMOTES = { { "surprise", ET_SURPRISE }, { "question", ET_QUESTION }, { "delight", ET_DELIGHT }, { "throb", ET_THROB }, { "sweat", ET_SWEAT }, { "aha", ET_AHA },
	{ "fret", ET_FRET }, { "anger", ET_ANGER }, { "money", ET_MONEY }, { "think", ET_THINK }, { "bigthrob", ET_BIGTHROB }, { "thanks", ET_THANKS }, { "kek", ET_KEK }, { "sorry", ET_SORRY },
	{ "smile", ET_SMILE }, { "scratch", ET_SCRATCH }, { "best", ET_BEST }, { "huk", ET_HUK }, { "help", ET_HELP }, { "go", ET_GO }, { "cry", ET_CRY }, { "kik", ET_KIK }, { "chup", ET_CHUP }, { "hng", ET_HNG },
	{ "ok", ET_OK }, { "stare", ET_STARE }, { "hungry", ET_HUNGRY }, { "cool", ET_COOL }, { "merong", ET_MERONG }, { "shy", ET_SHY }, { "goodboy", ET_GOODBOY }, { "comeon", ET_COMEON },
	{ "sleepy", ET_SLEEPY }, { "grat", ET_CONGRATULATION }, { "spark", ET_SPARK }, { "confuse", ET_CONFUSE }, { "ohno", ET_OHNO }, { "hum", ET_HUM }, { "blabla", ET_BLABLA }, { "otl", ET_OTL },
	{ "luv", ET_LUV }, { "oops", ET_OOPS }, { "panic", ET_PANIC }, { "whisp", ET_WHISP } };
const char* const ACOES[] = { "senta", "levanta", "volta", "jokenpo", "emote" };

enum e_tipo : int32 { T_CONVERSA, T_SOLO, T_PLACA, T_AFK, T_CHEGADA, T_EMOTE, T_PARADO, T_RESPOSTA, T_MAX };
const char* const TIPOS[] = { "conversa", "solo", "placa", "afk", "chegada", "emote", "parado", "resposta" };

struct s_linha {
	char quem = 'A';
	std::string texto, acao;
	int32 emote = -1, pausa = 0;
};
struct s_cena {
	std::string chave;
	int32 tipo = T_CONVERSA, peso = 3, elenco = 1;
	std::map<std::string, std::string> op;   // ja, ha, par, div, fato...
	std::vector<std::string> ef;
	std::vector<s_linha> linhas;
	uint32 jeitos[3] = {}, classes[2] = {};  // máscaras
	std::string fato;                        // tipo do fato
	char fato_de = 0;                        // A, B, C, F, V
};
std::vector<s_cena> g_cenas;
std::string g_problemas;

template <size_t N>
int32 acha(const char* const (&v)[N], const std::string& s) {
	for (size_t i = 0; i < N; ++i)
		if (s == v[i])
			return static_cast<int32>(i);
	return -1;
}
std::vector<std::string> parte(const std::string& t, char c) {
	std::vector<std::string> v;
	std::istringstream in(t);
	for (std::string x; std::getline(in, x, c);)
		if (!x.empty())
			v.push_back(x);
	return v;
}
std::string apara(std::string s) {
	while (!s.empty() && (s.back() == ' ' || s.back() == '\r' || s.back() == '\t'))
		s.pop_back();
	size_t i = 0;
	while (i < s.size() && (s[i] == ' ' || s[i] == '\t'))
		++i;
	return s.substr(i);
}
template <size_t N>
uint32 mascara(const char* const (&v)[N], const std::string& lista, const std::string& onde) {
	uint32 m = 0;
	for (const std::string& x : parte(lista, ',')) {
		const int32 i = acha(v, x);
		if (i < 0)
			g_problemas += onde + ": não conheço '" + x + "'\n";
		else
			m |= 1u << i;
	}
	return m;
}

void le_cenas() {
	if (!g_cenas.empty())
		return;
	std::set<std::string> chaves;
	static const std::set<std::string> OPCOES = { "t", "ja", "jb", "jc", "ha", "hb", "par", "div", "min", "fato", "max", "fio", "dias", "semfio", "hora", "ca", "cb", "fora", "nv", "rico", "pesado", "peso", "ef" };
	for (const char* bloco : PROSA_FALAS) {
		std::istringstream in(bloco);
		for (std::string l; std::getline(in, l);) {
			l = apara(l);
			if (l.empty())
				continue;
			if (l[0] == '@') {
				s_cena c;
				const std::vector<std::string> v = parte(l.substr(1), ' ');
				c.chave = v[0];
				if (!chaves.insert(c.chave).second || c.chave.size() > 20)
					g_problemas += c.chave + ": chave repetida ou longa\n";
				for (size_t i = 1; i < v.size(); ++i) {
					const size_t p = v[i].find('=');
					const std::string k = v[i].substr(0, p), x = p == std::string::npos ? "" : v[i].substr(p + 1);
					if (!OPCOES.count(k) || x.empty())
						g_problemas += c.chave + ": opção '" + v[i] + "'\n";
					c.op[k] = x;
				}
				if (c.op.count("t") && (c.tipo = acha(TIPOS, c.op["t"])) < 0) {
					g_problemas += c.chave + ": tipo\n";
					c.tipo = T_CONVERSA;
				}
				if (c.op.count("peso"))
					c.peso = std::max(1, std::atoi(c.op["peso"].c_str()));
				c.ef = parte(c.op["ef"], ',');
				const char* const J[] = { "ja", "jb", "jc" };
				for (int32 i = 0; i < 3; ++i)
					c.jeitos[i] = mascara(JEITOS, c.op[J[i]], c.chave);
				c.classes[0] = mascara(CLASSES, c.op["ca"], c.chave);
				c.classes[1] = mascara(CLASSES, c.op["cb"], c.chave);
				if (const std::string f = c.op["fato"]; !f.empty()) {
					const size_t p = f.find(':');
					c.fato = f.substr(0, p);
					c.fato_de = p == std::string::npos ? 'A' : f[p + 1];
					if (acha(FATOS, c.fato) < 0)
						g_problemas += c.chave + ": fato\n";
				}
				for (auto it = c.op.begin(); it != c.op.end();)   // o c.op[...] acima cria as que a cena não pede
					it = it->second.empty() ? c.op.erase(it) : std::next(it);
				g_cenas.push_back(c);
				continue;
			}
			if (g_cenas.empty())
				continue;
			s_cena& c = g_cenas.back();
			s_linha x;
			if (l[0] == '-') {
				x.quem = '-';
				x.pausa = std::max(1, std::atoi(l.c_str() + 1));
				c.linhas.push_back(x);
				continue;
			}
			x.quem = l[0];
			if (l.size() < 2 || (l[1] != ':' && l[1] != '*') || std::string("ABCDGP").find(x.quem) == std::string::npos) {
				g_problemas += c.chave + ": linha '" + l + "'\n";
				continue;
			}
			std::string t = apara(l.substr(2));
			if (l[1] == '*') {
				x.acao = t;
				if (acha(ACOES, t) < 0)
					g_problemas += c.chave + ": ação '" + t + "'\n";
			} else {
				if (const size_t p = t.rfind('~'); p != std::string::npos) {
					const auto e = EMOTES.find(t.substr(p + 1));
					if (e == EMOTES.end())
						g_problemas += c.chave + ": emote '" + t.substr(p + 1) + "'\n";
					else
						x.emote = e->second;
					t = apara(t.substr(0, p));
				}
				x.texto = t;
			}
			if (x.quem >= 'A' && x.quem <= 'D')
				c.elenco = std::max(c.elenco, x.quem - 'A' + 1);
			c.linhas.push_back(x);
		}
	}
}

// ---------------------------------------------------------------- memória (banco)

struct s_pj { int32 jeito = 0; double humor = 0; int64 at = 0; int32 nivel = 0; int64 roupa = 0; };
struct s_par { int32 afeto = 0, divida = 0, pa = 0, pb = 0, vezes = 0; };   // sempre do ponto de vista de a < b; divida > 0 = a deve a b
struct s_fato { int32 id = 0; std::string tipo; uint32 a = 0, b = 0; int64 n = 0; std::string txt; int64 at = 0; int32 usos = 0; };
struct s_acao {   // a cena em andamento
	int32 cena = -1;
	std::vector<uint32> quem;
	size_t linha = 0;
	t_tick prox = 0, limite = 0;
	bool perto = false;               // já se juntaram
	uint32 ganhou = 0, perdeu = 0;
	int32 fato = 0;                   // id
	uint32 ausente = 0;
	std::string nome_ausente;
};
struct s_placa { t_tick ate = 0; int32 cena = -1; };
struct s_conta {
	std::map<uint32, s_pj> pj;
	std::map<std::pair<uint32, uint32>, s_par> par;
	std::vector<s_fato> fatos;
	std::map<std::string, int64> usada;
	s_acao cena;
	std::map<uint32, s_placa> placas;
	t_tick ult = 0, prox = 0;
	// você
	uint32 dono = 0;
	int16 mapa = -1;
	t_tick chegou = 0, emote_em = 0, parado_em = 0;
	time_t emote = 0;
	int32 saudar = 0;
};
std::unordered_map<uint32, s_conta> g_contas;   // conta principal
std::unordered_map<uint32, uint32> g_onde;      // char_id -> conta principal, de quem já apareceu aqui

int64 agora_s() { return static_cast<int64>(time(nullptr)); }
void sql(const std::string& q) {
	if (SQL_ERROR == Sql_QueryStr(mmysql_handle, q.c_str()))
		Sql_ShowDebug(mmysql_handle);
}
std::string esc(const std::string& s) {
	std::string o(s.size() * 2 + 1, '\0');
	o.resize(Sql_EscapeStringLen(mmysql_handle, o.data(), s.c_str(), s.size()));
	return o;
}
std::vector<std::vector<std::string>> linhas_de(const std::string& q, int32 cols) {
	std::vector<std::vector<std::string>> v;
	if (SQL_ERROR == Sql_QueryStr(mmysql_handle, q.c_str())) {
		Sql_ShowDebug(mmysql_handle);
		return v;
	}
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		std::vector<std::string> r;
		for (int32 i = 0; i < cols; ++i) {
			char* d = nullptr;
			Sql_GetData(mmysql_handle, i, &d, nullptr);
			r.push_back(d != nullptr ? d : "");
		}
		v.push_back(r);
	}
	Sql_FreeResult(mmysql_handle);
	return v;
}
int64 num(const std::string& s) { return std::strtoll(s.c_str(), nullptr, 10); }

constexpr int64 DIA = 86400;
constexpr size_t MAX_FATOS = 80;

s_conta& conta(uint32 p) {
	const auto it = g_contas.find(p);
	if (it != g_contas.end())
		return it->second;
	s_conta& c = g_contas[p];
	const std::string onde = " WHERE `principal` = " + std::to_string(p);
	for (const auto& r : linhas_de("SELECT `char_id`, `jeito`, `humor`, `at`, `nivel`, `roupa` FROM `midgard_prosa_pj`" + onde, 6)) {
		c.pj[static_cast<uint32>(num(r[0]))] = { std::clamp<int32>(static_cast<int32>(num(r[1])), 0, ARRAYLENGTH(JEITOS) - 1), static_cast<double>(num(r[2])), num(r[3]), static_cast<int32>(num(r[4])), num(r[5]) };
		g_onde[static_cast<uint32>(num(r[0]))] = p;
	}
	for (const auto& r : linhas_de("SELECT `a`, `b`, `afeto`, `divida`, `pa`, `pb`, `vezes` FROM `midgard_prosa_par`" + onde, 7))
		c.par[{ static_cast<uint32>(num(r[0])), static_cast<uint32>(num(r[1])) }] = { static_cast<int32>(num(r[2])), static_cast<int32>(num(r[3])), static_cast<int32>(num(r[4])), static_cast<int32>(num(r[5])), static_cast<int32>(num(r[6])) };
	for (const auto& r : linhas_de("SELECT `id`, `tipo`, `a`, `b`, `n`, `txt`, `at`, `usos` FROM `midgard_prosa_fato`" + onde + " ORDER BY `at`", 8))
		c.fatos.push_back({ static_cast<int32>(num(r[0])), r[1], static_cast<uint32>(num(r[2])), static_cast<uint32>(num(r[3])), num(r[4]), r[5], num(r[6]), static_cast<int32>(num(r[7])) });
	for (const auto& r : linhas_de("SELECT `chave`, `at` FROM `midgard_prosa_usada`" + onde, 2))
		c.usada[r[0]] = num(r[1]);
	return c;
}

/// Humor de agora: volta à metade do caminho para o normal do jeito dele a cada 12 h.
int32 humor_de(const s_pj& x) {
	const double base = HUMOR_BASE[x.jeito], dt = static_cast<double>(std::max<int64>(0, agora_s() - x.at));
	return static_cast<int32>(std::lround(base + (x.humor - base) * std::pow(0.5, dt / (12 * 3600.0))));
}
void grava_pj(uint32 p, uint32 cid, const s_pj& x) {
	sql("REPLACE INTO `midgard_prosa_pj` (`char_id`, `principal`, `jeito`, `humor`, `at`, `nivel`, `roupa`) VALUES (" + std::to_string(cid) + "," + std::to_string(p) + "," + std::to_string(x.jeito) + ","
		+ std::to_string(static_cast<int32>(x.humor)) + "," + std::to_string(x.at) + "," + std::to_string(x.nivel) + "," + std::to_string(x.roupa) + ")");
}
/// O personagem na memória da conta; na primeira vez sorteia o jeito, de preferência um que ninguém tem.
s_pj& pj_de(uint32 p, uint32 cid) {
	s_conta& c = conta(p);
	const auto it = c.pj.find(cid);
	if (it != c.pj.end())
		return it->second;
	int32 tem[ARRAYLENGTH(JEITOS)] = {};
	for (const auto& [_, x] : c.pj)
		++tem[x.jeito];
	const int32 menos = *std::min_element(std::begin(tem), std::end(tem));
	std::vector<int32> pode;
	for (int32 i = 0; i < static_cast<int32>(ARRAYLENGTH(JEITOS)); ++i)
		if (tem[i] == menos)
			pode.push_back(i);
	s_pj x;
	x.jeito = pode[rnd() % pode.size()];
	x.humor = HUMOR_BASE[x.jeito];
	x.at = agora_s();
	g_onde[cid] = p;
	s_pj& r = c.pj[cid] = x;
	grava_pj(p, cid, r);
	return r;
}
void muda_humor(uint32 p, uint32 cid, int32 n) {
	s_pj& x = pj_de(p, cid);
	x.humor = std::clamp(humor_de(x) + n, -100, 100);
	x.at = agora_s();
	grava_pj(p, cid, x);
}
struct s_vista { s_par* par; bool troca; };   // troca = quem pergunta é o `b`
s_vista par_de(s_conta& c, uint32 x, uint32 y) { return { &c.par[{ std::min(x, y), std::max(x, y) }], x > y }; }
int32 deve(const s_vista& v) { return v.troca ? -v.par->divida : v.par->divida; }   // > 0: x deve a y
void grava_par(uint32 p, uint32 x, uint32 y, const s_par& r) {
	sql("REPLACE INTO `midgard_prosa_par` (`a`, `b`, `principal`, `afeto`, `divida`, `pa`, `pb`, `vezes`) VALUES (" + std::to_string(std::min(x, y)) + "," + std::to_string(std::max(x, y)) + "," + std::to_string(p) + ","
		+ std::to_string(r.afeto) + "," + std::to_string(r.divida) + "," + std::to_string(r.pa) + "," + std::to_string(r.pb) + "," + std::to_string(r.vezes) + ")");
}
void apaga_fato(s_conta& c, int32 id) {
	sql("DELETE FROM `midgard_prosa_fato` WHERE `id` = " + std::to_string(id));
	c.fatos.erase(std::remove_if(c.fatos.begin(), c.fatos.end(), [id](const s_fato& f) { return f.id == id; }), c.fatos.end());
}
bool fio(const std::string& tipo) { return tipo.rfind("f:", 0) == 0; }
/// Guarda um fato. O mesmo tipo do mesmo personagem em 10 min vira um só (`n` soma com `junta`, senão vale o novo).
void lembra(uint32 p, const std::string& tipo, uint32 a, uint32 b, int64 n, const std::string& txt, bool junta = false) {
	s_conta& c = conta(p);
	for (s_fato& f : c.fatos)
		if (!fio(tipo) && f.tipo == tipo && f.a == a && agora_s() - f.at < 600) {
			f.n = junta ? f.n + n : n;
			f.txt = txt;
			f.at = agora_s();
			sql("UPDATE `midgard_prosa_fato` SET `n` = " + std::to_string(f.n) + ", `txt` = '" + esc(txt) + "', `at` = " + std::to_string(f.at) + " WHERE `id` = " + std::to_string(f.id));
			return;
		}
	sql("INSERT INTO `midgard_prosa_fato` (`principal`, `tipo`, `a`, `b`, `n`, `txt`, `at`, `usos`) VALUES (" + std::to_string(p) + ",'" + tipo + "'," + std::to_string(a) + "," + std::to_string(b) + ","
		+ std::to_string(n) + ",'" + esc(txt) + "'," + std::to_string(agora_s()) + ",0)");
	c.fatos.push_back({ static_cast<int32>(Sql_LastInsertId(mmysql_handle)), tipo, a, b, n, txt, agora_s(), 0 });
	// os fios só saem quando a história acaba; dos fatos, os mais velhos
	while (std::count_if(c.fatos.begin(), c.fatos.end(), [](const s_fato& f) { return !fio(f.tipo); }) > static_cast<int64>(MAX_FATOS))
		apaga_fato(c, std::find_if(c.fatos.begin(), c.fatos.end(), [](const s_fato& f) { return !fio(f.tipo); })->id);
}

// ---------------------------------------------------------------- quem é quem

int32 classe_de(const map_session_data& s) {
	switch (static_cast<uint64>(s.class_) & MAPID_FIRSTMASK) {
		case MAPID_SWORDMAN: return 0;
		case MAPID_MAGE: return 1;
		case MAPID_ARCHER: return 2;
		case MAPID_ACOLYTE: return 3;
		case MAPID_MERCHANT: return 4;
		case MAPID_THIEF: return 5;
		case MAPID_TAEKWON: return 6;
		case MAPID_GUNSLINGER: return 7;
		case MAPID_NINJA: return 8;
		case MAPID_SUMMONER: return 9;
		case MAPID_NOVICE: return 10;
		default: return -1;
	}
}
std::string hora_de() {
	const time_t t = time(nullptr);
	struct tm lt {};
#ifdef _WIN32
	localtime_s(&lt, &t);
#else
	localtime_r(&t, &lt);
#endif
	return lt.tm_hour < 6 ? "madrugada" : lt.tm_hour < 12 ? "manha" : lt.tm_hour < 18 ? "tarde" : "noite";
}
std::string faz_tempo(int64 s) {
	if (s < 600)
		return "agora há pouco";
	if (s < 3600)
		return "há " + std::to_string(s / 60) + " minutos";
	if (s < 7200)
		return "há uma hora";
	if (s < DIA)
		return "há " + std::to_string(s / 3600) + " horas";
	return s < 2 * DIA ? "ontem" : "há " + std::to_string(s / DIA) + " dias";
}
int64 roupa_de(const map_session_data& s) {
	int64 h = 17;
	for (const int32 l : { LOOK_HEAD_TOP, LOOK_HEAD_MID, LOOK_HEAD_BOTTOM, LOOK_ROBE })
		h = h * 1000003 + s.vd.look[l];
	return h & 0x7fffffffffffLL;
}
map_session_data* sd_de(uint32 cid) { return map_charid2sd(static_cast<int32>(cid)); }

// ---------------------------------------------------------------- escolher a cena

struct s_elenco {
	std::vector<map_session_data*> quem;
	const s_fato* fato = nullptr;
	map_session_data* ausente = nullptr;
	map_session_data* voce = nullptr;
};
/// Serve com este elenco? Preenche o fato e o ausente.
bool serve(s_conta& c, uint32 p, const s_cena& e, s_elenco& k, const std::string& hora) {
	const auto op = [&](const char* n) { const auto it = e.op.find(n); return it != e.op.end() ? it->second : std::string(); };
	map_session_data& a = *k.quem[0];
	map_session_data* b = k.quem.size() > 1 ? k.quem[1] : nullptr;
	const uint32 ca = a.status.char_id, cb = b != nullptr ? b->status.char_id : 0;
	for (size_t i = 0; i < 3 && i < k.quem.size(); ++i)
		if (e.jeitos[i] != 0 && !(e.jeitos[i] >> pj_de(p, k.quem[i]->status.char_id).jeito & 1))
			return false;
	for (size_t i = 0; i < 2 && i < k.quem.size(); ++i)
		if (e.classes[i] != 0) {
			const int32 cl = classe_de(*k.quem[i]);
			if (cl < 0 || !(e.classes[i] >> cl & 1))
				return false;
		}
	for (size_t i = 0; i < 2 && i < k.quem.size(); ++i)
		if (const std::string h = op(i == 0 ? "ha" : "hb"); !h.empty()) {
			const int32 n = humor_de(pj_de(p, k.quem[i]->status.char_id));
			if (h == "ruim" ? n > -20 : n < 30)
				return false;
		}
	if (const std::string h = op("hora"); !h.empty() && h != hora)
		return false;
	if (b != nullptr) {
		const s_vista v = par_de(c, ca, cb);
		if (const std::string x = op("par"); !x.empty() && (x == "amigos" ? v.par->afeto < 12 : x == "rixa" ? v.par->afeto > -6 : v.par->vezes > 3))
			return false;
		if (const std::string x = op("div"); !x.empty()) {
			const int32 d = deve(v), min = std::max(1, std::atoi(op("min").c_str()));
			if (x == "0" ? d != 0 : x == "A" ? d < min : -d < min)
				return false;
		}
		if (const std::string x = op("nv"); !x.empty() && (x == "A" ? a.status.base_level - b->status.base_level : b->status.base_level - a.status.base_level) < 60)
			return false;
		if (e.op.count("rico") && (a.status.zeny < 50000000 || a.status.zeny < b->status.zeny * 3LL))
			return false;
		const std::string f1 = op("fio"), f0 = op("semfio");
		if (!f1.empty()) {   // a história continua com os mesmos dois, nos mesmos papéis
			const int64 dias = std::atoi(op("dias").c_str());
			if (std::none_of(c.fatos.begin(), c.fatos.end(), [&](const s_fato& x) { return x.tipo == "f:" + f1 && x.a == ca && x.b == cb && agora_s() - x.at >= dias * DIA * 3 / 4; }))
				return false;
		}
		if (!f0.empty() && std::any_of(c.fatos.begin(), c.fatos.end(), [&](const s_fato& x) { return x.tipo == "f:" + f0 || x.tipo.rfind("f:" + f0 + "_", 0) == 0; }))
			return false;   // uma história de cada por conta
	}
	if (e.op.count("pesado") && (a.max_weight == 0 || a.weight * 100LL / a.max_weight < 70))
		return false;
	if (e.op.count("fora") || e.fato_de == 'F') {
		std::vector<map_session_data*> v;
		if (k.voce != nullptr)
			for (map_session_data* s : grupo_todos(*k.voce))
				if (s != k.voce && s->fd == 0 && grupo_lugar(*s) == LUGAR_MISSAO)
					v.push_back(s);
		if (v.empty())
			return false;
		k.ausente = v[rnd() % v.size()];
	}
	if (!e.fato.empty()) {
		const uint32 de = e.fato_de == 'A' ? ca : e.fato_de == 'B' ? cb : e.fato_de == 'F' ? k.ausente->status.char_id : k.voce != nullptr ? k.voce->status.char_id : 0;
		const int64 max = (e.op.count("max") ? std::atoi(op("max").c_str()) : 72) * 3600LL;
		k.fato = nullptr;
		for (const s_fato& f : c.fatos)
			if (f.tipo == e.fato && f.a == de && de != 0 && agora_s() - f.at <= max && f.usos < 4)
				k.fato = &f;   // o mais novo
		if (k.fato == nullptr)
			return false;
	}
	return true;
}
/// Quanto esta cena vale agora: menos se foi usada há pouco, mais se fala de algo que acabou de acontecer.
double nota(const s_conta& c, const s_cena& e, const s_fato* f) {
	double n = e.peso;
	if (const auto u = c.usada.find(e.chave); u != c.usada.end()) {
		const double dias = static_cast<double>(agora_s() - u->second) / DIA;
		n *= std::clamp(dias / 6, 0.004, 1.0);
	}
	if (f != nullptr)
		n *= agora_s() - f->at < 900 && f->usos == 0 ? 6 : f->usos == 0 ? 2 : 0.5;
	return n;
}
/// Sorteia uma cena do tipo entre as que servem, com `base` abrindo (nullptr = qualquer um).
int32 sorteia(s_conta& c, uint32 p, int32 tipo, const std::vector<map_session_data*>& gente, map_session_data* voce, map_session_data* base, s_elenco& melhor) {
	le_cenas();
	const std::string hora = hora_de();
	std::vector<std::pair<int32, s_elenco>> pode;
	std::vector<double> notas;
	double soma = 0;
	for (size_t i = 0; i < g_cenas.size(); ++i) {
		const s_cena& e = g_cenas[i];
		if (e.tipo != tipo || gente.size() < static_cast<size_t>(e.elenco))
			continue;
		for (int32 vez = 0; vez < (e.elenco == 1 && base != nullptr ? 1 : 8); ++vez) {
			s_elenco k;
			k.voce = voce;
			std::vector<map_session_data*> resto = gente;
			if (base != nullptr) {
				k.quem.push_back(base);
				resto.erase(std::remove(resto.begin(), resto.end(), base), resto.end());
			}
			while (k.quem.size() < static_cast<size_t>(e.elenco) && !resto.empty()) {
				const size_t j = rnd() % resto.size();
				k.quem.push_back(resto[j]);
				resto.erase(resto.begin() + j);
			}
			if (k.quem.size() < static_cast<size_t>(e.elenco) || !serve(c, p, e, k, hora))
				continue;
			const double n = nota(c, e, k.fato);
			pode.push_back({ static_cast<int32>(i), k });
			notas.push_back(n);
			soma += n;
			break;
		}
	}
	if (pode.empty())
		return -1;
	double r = soma * (rnd() % 100000) / 100000.0;
	size_t i = 0;
	for (; i + 1 < pode.size() && r >= notas[i]; ++i)
		r -= notas[i];
	melhor = pode[i].second;
	return pode[i].first;
}

// ---------------------------------------------------------------- tocar a cena

struct s_troca { const s_fato* fato = nullptr; const map_session_data* voce = nullptr; std::string ausente; char sexo_ausente = 'M'; };
std::string preenche(const std::string& t, const std::vector<map_session_data*>& quem, const map_session_data& fala, s_conta& c, const s_acao* cena, const s_troca& x) {
	const auto pessoa = [&](char l) -> const map_session_data* {
		if (l >= 'A' && l <= 'D')
			return static_cast<size_t>(l - 'A') < quem.size() ? quem[l - 'A'] : nullptr;
		if (l == 'V')
			return x.voce;
		if ((l == 'G' || l == 'P') && cena != nullptr)
			return sd_de(l == 'G' ? cena->ganhou : cena->perdeu);
		return nullptr;
	};
	const auto mulher = [&](char l) { return l == 'F' ? x.sexo_ausente == 'F' : [&]() { const map_session_data* s = l == 0 ? &fala : pessoa(l); return s != nullptr && s->status.sex == SEX_FEMALE; }(); };
	std::string o;
	for (size_t i = 0; i < t.size(); ++i) {
		const size_t f = t[i] == '{' ? t.find('}', i) : std::string::npos;
		if (f == std::string::npos) {
			o += t[i];
			continue;
		}
		std::string k = t.substr(i + 1, f - i - 1);
		i = f;
		if (const size_t barra = k.find('|'); barra != std::string::npos) {
			char l = 0;
			if (k.size() > 2 && k[1] == ':') {
				l = k[0];
				k = k.substr(2);
			}
			const size_t b = k.find('|');
			o += mulher(l) ? k.substr(b + 1) : k.substr(0, b);
		} else if (k.size() == 1) {
			const map_session_data* s = pessoa(k[0]);
			o += k == "F" ? x.ausente : s != nullptr ? std::string(s->status.name) : "alguém";
		} else if (k == "n") {
			o += std::to_string(x.fato != nullptr ? x.fato->n : 0);
		} else if (k == "txt") {
			o += x.fato != nullptr ? x.fato->txt : "";
		} else if (k == "t") {
			o += x.fato != nullptr ? faz_tempo(agora_s() - x.fato->at) : "";
		} else if (quem.size() > 1) {
			const s_vista v = par_de(c, quem[0]->status.char_id, quem[1]->status.char_id);
			if (k == "nd")
				o += std::to_string(std::abs(v.par->divida));
			else if (k == "pa" || k == "pb") {
				const int32 g = std::max(v.par->pa, v.par->pb), m = std::min(v.par->pa, v.par->pb);
				o += std::to_string(k == "pa" ? g : m);
			}
		}
	}
	return o;
}
void balao(const map_session_data& s, const std::string& t) { clif_showscript(&s, (std::string(s.status.name) + " : " + t).c_str(), AREA); }
void levanta(map_session_data& s) {
	if (s.state.dead_sit == 2 && pc_setstand(&s, true))
		clif_standing(s);
}
void tira_placa(s_conta& c, uint32 cid) {
	if (c.placas.erase(cid) > 0)
		if (map_session_data* s = sd_de(cid); s != nullptr && s->chatID != 0)
			chat_leavechat(s, false);
}
const s_fato* fato_id(const s_conta& c, int32 id) {
	for (const s_fato& f : c.fatos)
		if (f.id == id)
			return &f;
	return nullptr;
}
/// Tempo para ler a fala antes da próxima.
int32 leitura(const std::string& t) { return 1500 + static_cast<int32>(std::min<size_t>(t.size(), 110)) * 38; }

void efeitos(s_conta& c, uint32 p, const s_cena& e, const s_acao& a) {
	c.usada[e.chave] = agora_s();
	sql("REPLACE INTO `midgard_prosa_usada` (`principal`, `chave`, `at`) VALUES (" + std::to_string(p) + ",'" + e.chave + "'," + std::to_string(agora_s()) + ")");
	if (a.fato != 0)
		for (s_fato& f : c.fatos)
			if (f.id == a.fato) {
				++f.usos;
				sql("UPDATE `midgard_prosa_fato` SET `usos` = " + std::to_string(f.usos) + " WHERE `id` = " + std::to_string(f.id));
			}
	const uint32 x = a.quem[0], y = a.quem.size() > 1 ? a.quem[1] : 0;
	for (const std::string& ef : e.ef) {
		const int32 n = std::atoi(ef.substr(ef.find_first_of("+-") == std::string::npos ? ef.size() : ef.find_first_of("+-")).c_str());
		if (ef.rfind("ha", 0) == 0)
			muda_humor(p, x, n);
		else if (ef.rfind("hb", 0) == 0 && y != 0)
			muda_humor(p, y, n);
		else if (y != 0 && ef.rfind("lembra:", 0) == 0)
			lembra(p, "f:" + ef.substr(7), x, y, 0, "");
		else if (y != 0 && ef.rfind("esquece:", 0) == 0) {
			for (const s_fato& f : std::vector<s_fato>(c.fatos))
				if (f.tipo == "f:" + ef.substr(8) && f.a == x && f.b == y)
					apaga_fato(c, f.id);
		} else if (y != 0) {
			s_vista v = par_de(c, x, y);
			int32 d = deve(v);
			if (ef.rfind("afeto", 0) == 0)
				v.par->afeto = std::clamp(v.par->afeto + n, -50, 50);
			else if (ef == "div=0")
				d = 0;
			else if (ef == "juros")
				d += std::max(1, d / 10);
			else if (ef.rfind("div", 0) == 0)
				d = n < 0 && d > 0 ? std::max(0, d + n) : d + n;
			v.par->divida = std::clamp(v.troca ? -d : d, -9999, 9999);
		}
	}
	if (y != 0) {
		s_vista v = par_de(c, x, y);
		++v.par->vezes;
		grava_par(p, x, y, *v.par);
	}
}

/// Os dois jogam até alguém ganhar; o placar do par fica guardado.
void jokenpo(s_conta& c, uint32 p, s_acao& a, map_session_data& x, map_session_data& y) {
	static const emotion_type MAO[] = { ET_ROCK, ET_WRAP, ET_SCISSOR };   // papel ganha de pedra, tesoura de papel, pedra de tesoura
	const int32 i = static_cast<int32>(rnd() % 3), j = (i + 1 + static_cast<int32>(rnd() % 2)) % 3;
	clif_emotion(x, MAO[i]);
	clif_emotion(y, MAO[j]);
	const bool ganhou_x = (i - j + 3) % 3 == 1;
	a.ganhou = ganhou_x ? x.status.char_id : y.status.char_id;
	a.perdeu = ganhou_x ? y.status.char_id : x.status.char_id;
	s_vista v = par_de(c, x.status.char_id, y.status.char_id);
	++(ganhou_x != v.troca ? v.par->pa : v.par->pb);
	grava_par(p, x.status.char_id, y.status.char_id, *v.par);
}

/// Uma linha da cena. Devolve quantos ms esperar antes da próxima.
int32 toca(s_conta& c, uint32 p, const s_cena& e, s_acao& a, const std::vector<map_session_data*>& quem, const map_session_data* voce) {
	const s_linha& l = e.linhas[a.linha++];
	if (l.quem == '-')
		return l.pausa * 1000;
	map_session_data* s = l.quem == 'G' ? sd_de(a.ganhou) : l.quem == 'P' ? sd_de(a.perdeu) : quem[std::min<size_t>(l.quem - 'A', quem.size() - 1)];
	if (s == nullptr)
		return 0;
	if (!l.acao.empty()) {
		if (l.acao == "senta" && s->state.dead_sit == 0) {
			pc_setsit(s);
			clif_sitting(*s);
		} else if (l.acao == "levanta") {
			levanta(*s);
		} else if (l.acao == "volta") {
			levanta(*s);
			int16 x = s->x, y = s->y;
			if (map_search_freecell(s, s->m, &x, &y, 3, 3, 1))
				unit_walktoxy(s, x, y, 0);
		} else if (l.acao == "jokenpo" && quem.size() > 1) {
			jokenpo(c, p, a, *quem[0], *quem[1]);
		} else if (l.acao == "emote") {
			static const emotion_type R[] = { ET_SMILE, ET_DELIGHT, ET_KEK, ET_THROB, ET_OK, ET_MERONG, ET_SHY, ET_BEST };
			clif_emotion(*s, R[rnd() % ARRAYLENGTH(R)]);
		}
		return l.acao == "volta" ? 2200 : 1300;
	}
	const s_troca x{ fato_id(c, a.fato), voce, a.nome_ausente, sd_de(a.ausente) != nullptr && sd_de(a.ausente)->status.sex == SEX_FEMALE ? 'F' : 'M' };
	const std::string t = preenche(l.texto, quem, *s, c, &a, x);
	if (lounge_pose(s->status.char_id) != 2)   // olha para quem ouve
		for (map_session_data* o : quem)
			if (o != s) {
				unit_setdir(s, map_calc_dir(s, o->x, o->y));
				break;
			}
	if (quem.size() == 1 && voce != nullptr && e.tipo >= T_CHEGADA && voce->m == s->m && lounge_pose(s->status.char_id) != 2)
		unit_setdir(s, map_calc_dir(s, voce->x, voce->y));
	if (!t.empty())
		balao(*s, t);
	if (l.emote >= 0)
		clif_emotion(*s, static_cast<emotion_type>(l.emote));
	return leitura(t);
}

void comeca(s_conta& c, int32 cena, const s_elenco& k) {
	s_acao a;
	a.cena = cena;
	for (const map_session_data* s : k.quem)
		a.quem.push_back(s->status.char_id);
	a.fato = k.fato != nullptr ? k.fato->id : 0;
	if (k.ausente != nullptr) {
		a.ausente = k.ausente->status.char_id;
		a.nome_ausente = k.ausente->status.name;
	}
	a.prox = gettick();
	a.limite = gettick() + 9000;   // para chegarem perto um do outro
	c.cena = a;
}

/// Um passo da cena. true = ainda está em andamento. `ja` = sem esperar (autoteste).
bool passo(s_conta& c, uint32 p, const map_session_data* voce, bool ja, bool& inteira) {
	s_acao& a = c.cena;
	inteira = false;
	if (a.cena < 0)
		return false;
	const s_cena& e = g_cenas[a.cena];
	std::vector<map_session_data*> quem;
	for (const uint32 cid : a.quem) {
		map_session_data* s = sd_de(cid);
		if (s == nullptr || s->fd != 0 || s->prev == nullptr || pc_isdead(s) || !lounge_la(cid)) {
			a = {};   // alguém saiu no meio
			return false;
		}
		quem.push_back(s);
	}
	if (!ja && DIFF_TICK(a.prox, gettick()) > 0)
		return true;
	if (!a.perto) {   // quem está longe vai até quem começa
		bool todos = true;
		for (size_t i = 1; i < quem.size(); ++i)
			if (distance_bl(quem[0], quem[i]) > 3) {
				todos = false;
				if (quem[i]->ud.walktimer == INVALID_TIMER) {
					levanta(*quem[i]);
					int16 x = quem[0]->x, y = quem[0]->y;
					if (map_search_freecell(quem[0], quem[0]->m, &x, &y, 2, 2, 1))
						unit_walktoxy(quem[i], x, y, 0);
				}
			}
		if (!todos && !ja && DIFF_TICK(a.limite, gettick()) > 0) {
			a.prox = gettick() + 500;
			return true;
		}
		a.perto = true;
	}
	a.prox = gettick() + toca(c, p, e, a, quem, voce);
	if (a.linha < e.linhas.size())
		return true;
	const s_acao fim = a;
	a = {};
	efeitos(c, p, e, fim);
	inteira = true;
	return false;
}

/// Põe a placa (sala de conversa do rAthena, só com ele dentro).
bool poe_placa(s_conta& c, int32 cena, map_session_data& s) {
	const std::string t = g_cenas[cena].linhas[0].texto;
	if (s.chatID != 0 || s.ud.walktimer != INVALID_TIMER)
		return false;
	chat_createpcchat(&s, t.c_str(), "", 1, true);
	if (s.chatID == 0)
		return false;
	c.placas[s.status.char_id] = { gettick() + (g_cenas[cena].tipo == T_AFK ? 60000 + rnd() % 120000 : 120000 + rnd() % 240000), cena };
	return true;
}

/// Nível e roupa novos desde a última olhada viram assunto.
void olha(uint32 p, const map_session_data& s) {
	const uint32 cid = s.status.char_id;
	s_pj& x = pj_de(p, cid);
	const int64 r = roupa_de(s);
	const int32 nv = static_cast<int32>(s.status.base_level);
	if (x.nivel == nv && x.roupa == r)
		return;
	const bool subiu = x.nivel > 0 && nv > x.nivel, trocou = x.roupa != 0 && x.roupa != r;
	x.nivel = nv;
	x.roupa = r;
	grava_pj(p, cid, x);
	if (subiu) {
		lembra(p, "nivel", cid, 0, nv, "");
		muda_humor(p, cid, 12);
	}
	if (trocou) {
		lembra(p, "roupa", cid, 0, 0, "");
		muda_humor(p, cid, 4);
	}
}

/// De quem é este personagem na prosa: só os seus, com client, no grupo ou no lounge.
uint32 principal_de(const map_session_data& sd) {
	if (population_engine_is_population_pc(sd.id) || (sd.fd <= 0 && !grupo_tem(sd) && !morador_e(sd.status.char_id)))
		return 0;
	const uint32 p = conta_de(sd);
	return g_contas.count(p) ? p : 0;   // só depois de alguém ter usado o lounge nesta conta
}

}  // namespace

// ---------------------------------------------------------------- interface

void prosa_init() {
	g_contas.clear();
	g_onde.clear();
	le_cenas();
	if (!g_problemas.empty())
		ShowWarning("Midgard prosa: cenas com problema:\n%s", g_problemas.c_str());
}

bool prosa_ocupado(uint32 cid) {
	const auto o = g_onde.find(cid);
	const auto c = o != g_onde.end() ? g_contas.find(o->second) : g_contas.end();
	return c != g_contas.end() && (c->second.placas.count(cid) || std::find(c->second.cena.quem.begin(), c->second.cena.quem.end(), cid) != c->second.cena.quem.end());
}

void prosa_solta(uint32 cid) {
	const auto o = g_onde.find(cid);
	const auto c = o != g_onde.end() ? g_contas.find(o->second) : g_contas.end();
	if (c == g_contas.end())
		return;
	tira_placa(c->second, cid);
	if (std::find(c->second.cena.quem.begin(), c->second.cena.quem.end(), cid) != c->second.cena.quem.end())
		c->second.cena = {};
}

void prosa_tique(map_session_data& dono) {
	const uint32 p = conta_de(dono);
	s_conta& c = conta(p);
	const t_tick agora = gettick();
	if (c.ult != 0 && DIFF_TICK(agora, c.ult) < 900)
		return;
	c.ult = agora;
	const std::vector<map_session_data*> todos = lounge_gente(dono);
	for (const map_session_data* s : todos)
		olha(p, *s);
	olha(p, dono);
	const int16 m = lounge_mapa(dono);
	const map_data* md = m >= 0 ? map_getmapdata(m) : nullptr;
	for (auto it = c.placas.begin(); it != c.placas.end();) {   // a hora da placa acabou, ou ela sumiu sozinha
		const uint32 cid = it->first;
		const s_placa pl = it->second;
		map_session_data* s = sd_de(cid);
		if (s != nullptr && s->chatID != 0 && DIFF_TICK(pl.ate, agora) > 0) {
			++it;
			continue;
		}
		it = c.placas.erase(it);
		if (s == nullptr)
			continue;
		if (s->chatID != 0)
			chat_leavechat(s, false);
		if (g_cenas[pl.cena].tipo == T_AFK && g_cenas[pl.cena].linhas.size() > 1 && lounge_la(cid)) {
			const s_linha& l = g_cenas[pl.cena].linhas[1];
			balao(*s, preenche(l.texto, { s }, *s, c, nullptr, {}));
			if (l.emote >= 0)
				clif_emotion(*s, static_cast<emotion_type>(l.emote));
		}
	}
	if (md == nullptr || md->users == 0) {
		c.cena = {};
		c.mapa = -1;
		return;   // ninguém olhando
	}
	const bool aqui = dono.m == m && dono.prev != nullptr;
	map_session_data* voce = &dono;
	if (!aqui) {
		c.mapa = -1;
	} else if (c.mapa != m || c.dono != dono.status.char_id) {   // você chegou, ou trocou de personagem
		const bool nova = c.mapa != m;
		c.mapa = m;
		c.dono = dono.status.char_id;
		c.emote = dono.emotionlasttime;
		if (nova && (c.chegou == 0 || DIFF_TICK(agora, c.chegou) > 600000)) {
			c.saudar = 1 + static_cast<int32>(rnd() % 2);
			c.prox = agora + 2500;
		}
		c.chegou = agora;
	}
	bool inteira = false;
	if (c.cena.cena >= 0) {
		if (!passo(c, p, voce, false, inteira))
			c.prox = agora + 9000 + rnd() % 11000;
		return;
	}
	// quem pode entrar numa cena agora; de preferência perto de você
	std::vector<map_session_data*> livres, perto;
	for (map_session_data* s : todos)
		if (s->ud.walktimer == INVALID_TIMER && !c.placas.count(s->status.char_id)) {
			livres.push_back(s);
			if (aqui && distance_bl(&dono, s) <= 14)
				perto.push_back(s);
		}
	if (livres.empty())
		return;
	const auto um = [](const std::vector<map_session_data*>& v) { return v[rnd() % v.size()]; };
	const auto tenta = [&](int32 tipo, map_session_data* base, const std::vector<map_session_data*>& v) {
		s_elenco k;
		const int32 i = sorteia(c, p, tipo, v, voce, base, k);
		if (i < 0)
			return false;
		if (tipo == T_PLACA || tipo == T_AFK) {
			if (!poe_placa(c, i, *k.quem[0]))
				return false;
			s_acao a;
			a.quem = { k.quem[0]->status.char_id };
			efeitos(c, p, g_cenas[i], a);
			return true;
		}
		comeca(c, i, k);
		return true;
	};
	if (aqui && dono.emotionlasttime != c.emote) {   // você mandou um emote
		c.emote = dono.emotionlasttime;
		if (!perto.empty() && (c.emote_em == 0 || DIFF_TICK(agora, c.emote_em) > 12000)) {
			c.emote_em = agora;
			if (tenta(T_EMOTE, um(perto), perto))
				return;
		}
	}
	if (DIFF_TICK(c.prox, agora) > 0)
		return;
	if (c.saudar > 0 && aqui && !perto.empty()) {
		--c.saudar;
		c.prox = agora + 6000;
		tenta(T_CHEGADA, um(perto), perto);
		return;
	}
	if (aqui && !perto.empty() && DIFF_TICK(last_tick, dono.idletime) > 240 && (c.parado_em == 0 || DIFF_TICK(agora, c.parado_em) > 900000)) {
		c.parado_em = agora;
		if (tenta(T_PARADO, um(perto), perto))
			return;
	}
	const std::vector<map_session_data*>& v = perto.size() >= 2 ? perto : livres;
	const int32 d = static_cast<int32>(rnd() % 100);
	bool foi = false;
	if (d < 12 && c.placas.size() < std::max<size_t>(1, todos.size() / 4))
		foi = tenta(d < 4 ? T_AFK : T_PLACA, nullptr, v);
	else if (d < 34)
		foi = tenta(T_SOLO, um(v), v);
	if (!foi)
		foi = tenta(T_CONVERSA, nullptr, v);
	c.prox = agora + (foi ? 1000 : 8000) + (aqui ? 0 : 10000);
}

std::string prosa_resposta(map_session_data& dono, map_session_data& s) {
	const uint32 p = conta_de(dono), cid = s.status.char_id;
	s_conta& c = conta(p);
	olha(p, s);
	s_elenco k;
	const int32 i = sorteia(c, p, T_RESPOSTA, { &s }, &dono, &s, k);
	if (i < 0)
		return "Oi!";
	const s_cena& e = g_cenas[i];
	const s_linha& l = e.linhas[0];
	const std::string t = preenche(l.texto, { &s }, s, c, nullptr, { k.fato, &dono, "", 'M' });
	s_acao a;
	a.quem = { cid };
	a.fato = k.fato != nullptr ? k.fato->id : 0;
	efeitos(c, p, e, a);
	static std::unordered_map<uint32, t_tick> agrado;   // gosta de atenção, mas não a cada clique
	if (t_tick& q = agrado[cid]; q == 0 || DIFF_TICK(gettick(), q) > 600000) {
		q = gettick();
		muda_humor(p, cid, 4);
	}
	return t;
}

std::string prosa_humor(uint32 cid) {
	const auto o = g_onde.find(cid);
	if (o == g_onde.end())
		return "";
	const s_conta& c = conta(o->second);
	const auto x = c.pj.find(cid);
	if (x == c.pj.end())
		return "";
	const int32 h = humor_de(x->second);
	return h <= -50 ? "de péssimo humor" : h <= -20 ? "de mau humor" : h < 30 ? "de boa" : h < 60 ? "de bom humor" : "nas nuvens";
}

// ---------------------------------------------------------------- ganchos

void prosa_item(const map_session_data& sd, uint32 item, int32 n) {
	const std::shared_ptr<item_data> d = n > 0 ? item_db.find(item) : nullptr;
	if (d == nullptr || d->type != IT_CARD)
		return;
	if (const uint32 p = principal_de(sd); p != 0) {
		lembra(p, "carta", sd.status.char_id, 0, 1, d->ename);
		muda_humor(p, sd.status.char_id, 30);
	}
}
void prosa_morte(const map_session_data& sd, const mob_data* md) {
	if (const uint32 p = principal_de(sd); p != 0) {
		lembra(p, "queda", sd.status.char_id, 0, 1, md != nullptr ? md->name : "o destino", true);
		muda_humor(p, sd.status.char_id, -12);
	}
}
void prosa_abate(const map_session_data& sd, const mob_data& md) {
	if (md.get_bosstype() != BOSSTYPE_MVP)
		return;
	if (const uint32 p = principal_de(sd); p != 0) {
		lembra(p, "mvp", sd.status.char_id, 0, 1, md.name, true);
		muda_humor(p, sd.status.char_id, 5);
	}
}
void prosa_oficio(const map_session_data& sd, const std::string& tipo, const std::string& detalhe, int64, int64 valor) {
	const uint32 p = tipo == "refine" || tipo == "cooking" ? principal_de(sd) : 0, cid = sd.status.char_id;
	if (p == 0)
		return;
	if (tipo == "refine") {
		const int64 alvo = num(detalhe);
		if (alvo < 7)
			return;   // refino baixo não vira conversa
		lembra(p, valor > 0 ? "refino" : "quebrou", cid, 0, alvo, "");
		muda_humor(p, cid, valor > 0 ? 6 : -8);
	} else if (const std::shared_ptr<item_data> d = item_db.find(static_cast<t_itemid>(num(detalhe))); d != nullptr && valor > 0) {
		lembra(p, "prato", cid, 0, valor, d->ename);
	}
}
void prosa_missao(uint32 principal, const std::vector<uint32>& quem, int32 segundos, int32 quedas) {
	if (segundos < 300 || !g_contas.count(principal))
		return;
	for (const uint32 cid : quem) {
		lembra(principal, "missao", cid, 0, segundos / 60, "");
		muda_humor(principal, cid, quedas == 0 ? 8 : 2);
	}
}

// ---------------------------------------------------------------- autoteste

std::string prosa_confere(std::string& resumo) {
	le_cenas();
	std::string o = g_problemas;
	int32 n[T_MAX] = {};
	static const std::set<std::string> CHAVES = { "A", "B", "C", "D", "F", "V", "G", "P", "nd", "n", "txt", "t", "pa", "pb" };
	for (const s_cena& c : g_cenas) {
		++n[c.tipo];
		const bool joga = std::any_of(c.linhas.begin(), c.linhas.end(), [](const s_linha& l) { return l.acao == "jokenpo"; });
		if (c.linhas.empty() || (c.tipo == T_CONVERSA) != (c.elenco > 1) || (c.tipo == T_AFK && c.linhas.size() != 2))
			o += c.chave + ": elenco ou linhas não combinam com o tipo\n";
		const bool dois = c.op.count("div") || c.op.count("par") || c.op.count("fio") || c.op.count("semfio") || c.op.count("jb") || c.op.count("nv");
		if (dois && c.elenco < 2)
			o += c.chave + ": condição de par numa cena de um só\n";
		if (c.op.count("fio") && std::none_of(g_cenas.begin(), g_cenas.end(), [&](const s_cena& x) { return std::find(x.ef.begin(), x.ef.end(), "lembra:" + c.op.at("fio")) != x.ef.end(); }))
			o += c.chave + ": ninguém começa o fio " + c.op.at("fio") + "\n";
		for (const std::string& ef : c.ef)
			if (ef != "div=0" && ef != "juros" && ef.rfind("lembra:", 0) != 0 && ef.rfind("esquece:", 0) != 0 && ef.rfind("afeto", 0) != 0 && ef.rfind("ha", 0) != 0 && ef.rfind("hb", 0) != 0 && ef.rfind("div", 0) != 0)
				o += c.chave + ": efeito '" + ef + "'\n";
		for (size_t i = 0; i < c.linhas.size(); ++i) {
			const s_linha& l = c.linhas[i];
			if ((c.tipo == T_PLACA || c.tipo == T_AFK) && i == 0 && (l.texto.empty() || l.texto.size() >= CHATROOM_TITLE_SIZE))
				o += c.chave + ": placa vazia ou longa\n";
			if (l.texto.size() > 150)
				o += c.chave + ": fala longa\n";
			if ((l.quem == 'G' || l.quem == 'P') && !joga)
				o += c.chave + ": G ou P sem jokenpô\n";
			for (size_t a = l.texto.find('{'); a != std::string::npos; a = l.texto.find('{', a + 1)) {
				const size_t f = l.texto.find('}', a);
				const std::string k = f == std::string::npos ? "?" : l.texto.substr(a + 1, f - a - 1);
				if (k.find('|') == std::string::npos && !CHAVES.count(k))
					o += c.chave + ": troca '" + k + "'\n";
				if ((k == "txt" || k == "n" || k == "t") && c.fato.empty())
					o += c.chave + ": usa fato sem pedir\n";
				if (k[0] == 'F' && !c.op.count("fora") && c.fato_de != 'F')
					o += c.chave + ": usa ausente sem pedir\n";
				if (k.size() == 1 && k[0] >= 'B' && k[0] <= 'D' && k[0] - 'A' >= c.elenco)
					o += c.chave + ": cita quem não está\n";
			}
		}
	}
	resumo.clear();
	for (int32 i = 0; i < T_MAX; ++i)
		resumo += (i ? ", " : "") + std::to_string(n[i]) + " " + TIPOS[i];
	return o;
}

int32 prosa_test_cenas(map_session_data& dono, int32 n) {
	const uint32 p = conta_de(dono);
	s_conta& c = conta(p);
	int32 fim = 0;
	for (int32 i = 0; i < n; ++i) {
		const std::vector<map_session_data*> v = lounge_gente(dono);
		if (v.empty())
			break;
		s_elenco k;
		const int32 tipo = v.size() > 1 && i % 3 != 0 ? T_CONVERSA : i % 2 ? T_SOLO : T_CHEGADA, e = sorteia(c, p, tipo, v, &dono, nullptr, k);
		if (e < 0)
			continue;
		comeca(c, e, k);
		bool inteira = false;
		for (int32 j = 0; j < 40 && passo(c, p, &dono, true, inteira); ++j) {}
		fim += inteira ? 1 : 0;
	}
	return fim;
}

std::string prosa_test_estado(uint32 principal) {
	const s_conta& c = conta(principal);
	std::string o = "pj";
	for (const auto& [cid, x] : c.pj)
		o += " " + std::to_string(cid) + ":" + JEITOS[x.jeito] + ":" + std::to_string(humor_de(x));
	o += " | par";
	for (const auto& [k, x] : c.par)
		o += " " + std::to_string(k.first) + "-" + std::to_string(k.second) + ":" + std::to_string(x.afeto) + ":" + std::to_string(x.divida) + ":" + std::to_string(x.pa) + ":" + std::to_string(x.pb) + ":" + std::to_string(x.vezes);
	o += " | fatos " + std::to_string(c.fatos.size()) + " | usadas " + std::to_string(c.usada.size());
	return o;
}

}  // namespace midgard
