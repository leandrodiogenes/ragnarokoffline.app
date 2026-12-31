// Midgard -- missões, tempo por dia e composições do Grupo. Ver missao.hpp.

#include "missao.hpp"

#include <algorithm>
#include <array>
#include <cstdlib>
#include <cstring>
#include <ctime>
#include <map>
#include <sstream>
#include <unordered_map>

#include <common/mmo.hpp>
#include <common/showmsg.hpp>
#include <common/sql.hpp>
#include <common/strlib.hpp>
#include <common/timer.hpp>
#include <common/utils.hpp>

#include "../autocaca/autocaca.hpp"
#include "../clif.hpp"
#include "../itemdb.hpp"
#include "../map.hpp"
#include "../mob.hpp"
#include "../party.hpp"
#include "../pc.hpp"
#include "../status.hpp"
#include "abates.hpp"
#include "bestiary.hpp"
#include "grupo.hpp"
#include "grupo_interno.hpp"
#include "lounge.hpp"
#include "midgard.hpp"
#include "morador.hpp"
#include "prosa.hpp"
#include "recycling.hpp"

namespace midgard {

namespace {

t_tick g_adianta = 0;   ///< só o autoteste adianta
t_tick agora_ms() { return gettick() + g_adianta; }
constexpr t_tick LEVANTA_MS = 20000;   ///< espera alguém levantar o caído
constexpr t_tick DESCANSA_MS = 30000;  ///< pausa da equipe depois de uma queda
constexpr size_t MAX_LOG = 60, MAX_ITENS = 200, GUARDA_TERMINADAS = 20;
constexpr t_tick SALVA_MS = 60000;

struct s_membro {
	uint32 cid = 0;
	int32 modo = MODO_SEGUIR;
	std::string nome;
};
struct s_spec {
	int32 tipo = 0;                    // 0 mapa, 1 MVPs, 2 Chefes, 3 Por abates
	std::string alvo;                  // mapa; ids; mapas
	int32 bot = 2;                     // 1 o alvo e os marcados do mapa, 2 só o alvo
	bool reserva = false;              // sem alvo vivo: caça no mapa reserva do capitão (senão descansa)
	int32 segundos = 0, quedas = -1;   // 0 e -1: sem limite
	uint32 item = 0;
	int32 item_n = 0;
	std::string mobs;                  // tipo 0: só estes monstros (#1780); vazio = os que cada um marcou no mapa
};
struct s_caido { int32 mob = 0, tipo = 0, seg = 0; };
struct s_missao {
	int32 id = 0;
	uint32 principal = 0;
	std::vector<s_membro> equipe;      // quem está nela agora; o 1º é o capitão
	std::string nomes;                 // quem começou (o relatório usa)
	std::string cids;                  // idem, para "Mandar de novo"
	s_spec spec;
	int64 inicio = 0, fim = 0;
	std::string motivo;
	int32 seg = 0, quedas = 0;
	int64 zeny = 0, base = 0, job = 0, abates = 0;
	std::map<uint32, int64> itens;
	std::vector<s_caido> caidos;
	std::vector<std::pair<int32, std::string>> log;   // [segundo, texto], o mais novo no fim
	// só na memória
	std::unordered_map<uint32, t_tick> morto;         // cid -> desde quando
	t_tick volta = 0, salvo = 0, parado = 0;
	t_tick party = 0;                                 // próximo pedido de criar a party própria ou de dividir a EXP (#1738)
	int16 onde = -1;                                  // último mapa de alvo que foi para o relatório
	bool suja = false;
};
std::map<int32, s_missao> g_missoes;                 // ativas e as últimas terminadas
std::unordered_map<uint32, int32> g_de;              // char_id -> missão

struct s_tempo { int64 saldo = 0, dia = 0; bool suja = false; };
std::unordered_map<uint32, s_tempo> g_tempo;

/// EXP de base por minuto, últimos 10 minutos (Visão geral): cid -> [minuto, EXP].
struct s_ritmo { int64 minuto = 0; int64 v[10] = {}; int64 desde = 0; };
std::unordered_map<uint32, s_ritmo> g_ritmo;

struct s_comp { int32 id = 0, ord = 0; uint32 principal = 0; std::string nome, dados; };
std::vector<s_comp> g_comps;

int64 cfg(const char* k) {
	static const std::map<std::string, std::array<int64, 3>> P = { { "missao_max", { 4, 1, 11 } }, { "missao_hora", { 240, 0, 1439 } },
		{ "missao_niveis", { 80, 1, 1000 } }, { "missao_horas", { 12, 1, 240 } } };
	const auto& [padrao, menor, maior] = P.at(k);
	return std::clamp(config_int("grupo", k, padrao), menor, maior);
}

std::vector<std::string> parte(const std::string& t, char sep) {
	std::vector<std::string> v;
	std::string cur;
	for (const char c : t) {
		if (c == sep) {
			v.push_back(cur);
			cur.clear();
		} else {
			cur += c;
		}
	}
	v.push_back(cur);
	return v;
}
int64 num(const std::string& t) { return std::strtoll(t.c_str(), nullptr, 10); }
std::string dur(int64 seg) {
	const int64 m = seg / 60;
	return m >= 60 ? std::to_string(m / 60) + " h" + (m % 60 ? " " + std::string(m % 60 < 10 ? "0" : "") + std::to_string(m % 60) : "") : std::to_string(m) + " min";
}
std::string esc(const std::string& t) {
	std::string b(t.size() * 2 + 1, '\0');
	b.resize(Sql_EscapeStringLen(mmysql_handle, b.data(), t.c_str(), t.size()));
	return b;
}
std::string item_nome(uint32 id) {
	const std::shared_ptr<item_data> d = item_db.find(id);
	return d != nullptr ? d->ename : "Item #" + std::to_string(id);
}
std::string mob_nome(int32 id) {
	const std::shared_ptr<s_mob_db> d = mob_db.find(id);
	return d != nullptr ? d->jname : "Monstro #" + std::to_string(id);
}

// ---------------------------------------------------------------- especificação

std::string spec_txt(const s_spec& s) {
	return std::to_string(s.tipo) + ";" + s.alvo + ";" + std::to_string(s.bot) + ";" + (s.reserva ? "1" : "0") + ";" + std::to_string(s.segundos) + ";"
		+ std::to_string(s.quedas) + ";" + std::to_string(s.item) + ";" + std::to_string(s.item_n) + (s.mobs.empty() ? "" : ";" + s.mobs);
}
/// Quando para: `f` a partir de `i` = segundos, quedas, item, quantidade. "" = boas, senão o motivo.
std::string paradas_campos(const std::vector<std::string>& f, size_t i, s_spec& s) {
	if (f.size() < i + 4)
		return "Pedido de missão incompleto.";
	s.segundos = static_cast<int32>(std::clamp<int64>(num(f[i]), 0, 30 * 86400));
	s.quedas = static_cast<int32>(std::clamp<int64>(num(f[i + 1]), -1, 50));
	s.item = static_cast<uint32>(std::max<int64>(0, num(f[i + 2])));
	s.item_n = static_cast<int32>(std::clamp<int64>(num(f[i + 3]), 0, 1000000));
	return s.item != 0 && (s.item_n < 1 || item_db.find(s.item) == nullptr) ? "Item inválido para parar a missão." : "";
}
/// #1819: só as paradas, "<segundos>;<quedas|-1>;<item>;<n>"; vazio = sem limite.
std::string paradas_le(const std::string& t, s_spec& s) { return t.empty() ? "" : paradas_campos(parte(t, ';'), 0, s); }
std::string paradas_txt(const s_spec& s) {
	std::string o;
	const auto mais = [&o](const std::string& t) { o += (o.empty() ? "" : ", ") + t; };
	if (s.segundos > 0)
		mais("depois de " + dur(s.segundos));
	if (s.item != 0)
		mais("ao juntar " + std::to_string(s.item_n) + " " + item_nome(s.item));
	if (s.quedas >= 0)
		mais("se passar de " + std::to_string(s.quedas) + (s.quedas == 1 ? " queda" : " quedas"));
	return o.empty() ? "só quando você chamar" : o;
}
/// Lê e confere. "" = boa, senão o motivo.
std::string spec_le(const std::string& t, s_spec& s) {
	const std::vector<std::string> f = parte(t, ';');
	if (f.size() < 8)
		return "Pedido de missão incompleto.";
	s.tipo = static_cast<int32>(num(f[0]));
	s.alvo = f[1];
	s.bot = num(f[2]) == 1 ? 1 : 2;
	s.reserva = num(f[3]) != 0;
	if (const std::string por = paradas_campos(f, 4, s); !por.empty())
		return por;
	if (s.tipo < 0 || s.tipo > 3 || s.alvo.empty() || s.alvo.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-@,") != std::string::npos)
		return "Escolha o que a equipe vai caçar.";
	s.mobs = s.tipo == 0 && f.size() > 8 ? f[8] : "";
	if (s.mobs.size() > 120 || s.mobs.find_first_not_of("0123456789,") != std::string::npos)
		return "Lista de monstros inválida.";
	if (s.tipo == 0) {
		const int16 m = map_mapname2mapid(s.alvo.c_str());
		if (!mapa_aberto(m))
			return "Este mapa não existe agora.";
		if (map_getmapflag(m, MF_TOWN))
			return "Cidade não serve para missão: o bot não caça ali.";
		if (!autocaca_mapa_ok(m))
			return "O Auto Caça não consegue andar neste mapa.";
	}
	return "";
}
std::string alvo_txt(const s_spec& s) {
	if (s.tipo == 0)
		return s.alvo;
	const size_t n = parte(s.alvo, ',').size();
	return std::to_string(n) + (s.tipo == 1 ? (n == 1 ? " MVP" : " MVPs") : s.tipo == 2 ? (n == 1 ? " chefe" : " chefes") : (n == 1 ? " mapa por abates" : " mapas por abates"));
}

// ---------------------------------------------------------------- tempo por dia (#1595)

/// Dia do jogo: vira na hora do crédito, no relógio local do servidor.
int64 dia_agora() {
	const time_t t = time(nullptr);
	const struct tm lt = *localtime(&t);
#ifdef WIN32
	const int64 fora = 0;
#else
	const int64 fora = lt.tm_gmtoff;
#endif
	return (static_cast<int64>(t) + fora - cfg("missao_hora") * 60) / 86400;
}
void tempo_grava(uint32 cid, s_tempo& t) {
	t.suja = false;
	if (SQL_ERROR == Sql_Query(mmysql_handle, "REPLACE INTO `midgard_missao_tempo` (`char_id`, `saldo`, `dia`) VALUES (%u, %lld, %lld)", cid,
			static_cast<long long>(t.saldo), static_cast<long long>(t.dia)))
		Sql_ShowDebug(mmysql_handle);
}
s_tempo& tempo_de(uint32 cid, int32 nivel) {
	auto it = g_tempo.find(cid);
	const int64 hoje = dia_agora();
	if (it == g_tempo.end()) {
		s_tempo t;
		t.dia = hoje - 1;   // primeira vez: ganha o crédito de hoje
		if (ready() && SQL_SUCCESS == Sql_Query(mmysql_handle, "SELECT `saldo`, `dia` FROM `midgard_missao_tempo` WHERE `char_id` = %u", cid)) {
			if (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
				char* d[2] = {};
				Sql_GetData(mmysql_handle, 0, &d[0], nullptr);
				Sql_GetData(mmysql_handle, 1, &d[1], nullptr);
				t.saldo = d[0] != nullptr ? std::strtoll(d[0], nullptr, 10) : 0;
				t.dia = d[1] != nullptr ? std::strtoll(d[1], nullptr, 10) : hoje;
			}
			Sql_FreeResult(mmysql_handle);
		}
		it = g_tempo.emplace(cid, t).first;
	}
	s_tempo& t = it->second;
	if (t.dia < hoje) {
		t.saldo = tempo_credito(t.saldo, hoje - t.dia, nivel, static_cast<int32>(cfg("missao_niveis")), static_cast<int32>(cfg("missao_horas")));
		t.dia = hoje;
		tempo_grava(cid, t);
	}
	return t;
}
int64 por_dia(int32 nivel) { return nivel / cfg("missao_niveis") * 3600; }

// ---------------------------------------------------------------- banco

std::string equipe_txt(const s_missao& m) {
	std::string t;
	for (const s_membro& x : m.equipe)
		t += (t.empty() ? "" : ",") + std::to_string(x.cid) + ":" + std::to_string(x.modo) + ":" + x.nome;
	return t;
}
std::string dados_txt(const s_missao& m) {
	std::string t = std::to_string(m.seg) + "|" + std::to_string(m.quedas) + "|" + std::to_string(m.zeny) + "|" + std::to_string(m.base) + "|" + std::to_string(m.job) + "|"
		+ std::to_string(m.abates) + "\n";
	std::string l;
	for (const auto& [id, n] : m.itens)
		l += (l.empty() ? "" : ",") + std::to_string(id) + ":" + std::to_string(n);
	t += l + "\n";
	l.clear();
	for (const s_caido& c : m.caidos)
		l += (l.empty() ? "" : ",") + std::to_string(c.mob) + ":" + std::to_string(c.tipo) + ":" + std::to_string(c.seg);
	t += l + "\n";
	for (const auto& [seg, txt] : m.log)
		t += std::to_string(seg) + " " + txt + "\n";
	return t;
}
void dados_le(s_missao& m, const std::string& t) {
	const std::vector<std::string> l = parte(t, '\n');
	if (const std::vector<std::string> f = parte(l[0], '|'); f.size() >= 6) {
		m.seg = static_cast<int32>(num(f[0]));
		m.quedas = static_cast<int32>(num(f[1]));
		m.zeny = num(f[2]);
		m.base = num(f[3]);
		m.job = num(f[4]);
		m.abates = num(f[5]);
	}
	if (l.size() > 1)
		for (const std::string& x : parte(l[1], ','))
			if (const size_t p = x.find(':'); p != std::string::npos)
				m.itens[static_cast<uint32>(num(x))] = num(x.substr(p + 1));
	if (l.size() > 2)
		for (const std::string& x : parte(l[2], ','))
			if (const std::vector<std::string> f = parte(x, ':'); f.size() == 3)
				m.caidos.push_back({ static_cast<int32>(num(f[0])), static_cast<int32>(num(f[1])), static_cast<int32>(num(f[2])) });
	for (size_t i = 3; i < l.size(); ++i)
		if (const size_t p = l[i].find(' '); p != std::string::npos)
			m.log.push_back({ static_cast<int32>(num(l[i])), l[i].substr(p + 1) });
}
void salva(s_missao& m) {
	m.suja = false;
	m.salvo = agora_ms();
	const std::string q = "REPLACE INTO `midgard_missao` (`id`, `principal`, `equipe`, `nomes`, `cids`, `spec`, `inicio`, `fim`, `motivo`, `dados`) VALUES (" + std::to_string(m.id) + ","
		+ std::to_string(m.principal) + ",'" + esc(equipe_txt(m)) + "','" + esc(m.nomes) + "','" + esc(m.cids) + "','" + esc(spec_txt(m.spec)) + "'," + std::to_string(m.inicio) + ","
		+ std::to_string(m.fim) + ",'" + esc(m.motivo) + "','" + esc(dados_txt(m)) + "')";
	if (SQL_ERROR == Sql_QueryStr(mmysql_handle, q.c_str()))
		Sql_ShowDebug(mmysql_handle);
}
void apaga(int32 id) {
	g_missoes.erase(id);
	if (SQL_ERROR == Sql_Query(mmysql_handle, "DELETE FROM `midgard_missao` WHERE `id` = %d", id))
		Sql_ShowDebug(mmysql_handle);
}

// ---------------------------------------------------------------- missão

s_missao* missao_de(uint32 cid) {
	const auto it = g_de.find(cid);
	if (it == g_de.end())
		return nullptr;
	const auto m = g_missoes.find(it->second);
	return m != g_missoes.end() && m->second.fim == 0 ? &m->second : nullptr;
}
void diz(s_missao& m, const std::string& t) {
	m.log.push_back({ m.seg, t });
	if (m.log.size() > MAX_LOG)
		m.log.erase(m.log.begin());
	m.suja = true;
}
map_session_data* no_jogo(const s_membro& x) {
	map_session_data* s = map_charid2sd(static_cast<int32>(x.cid));
	return s != nullptr && s->state.active && !grupo_chegando(*s) ? s : nullptr;
}
map_session_data* capitao(const s_missao& m) {
	for (const s_membro& x : m.equipe)
		if (map_session_data* s = no_jogo(x); s != nullptr)
			return s;
	return nullptr;
}
/// Para o que ele fazia e manda descansar (quem você controla fica onde está).
void solta(map_session_data& dono, map_session_data& s) {
	autocaca_missao_parar(&s);
	if (s.fd == 0)
		lounge_descansar(dono, s);
	else
		grupo_lugar_poe(s, LUGAR_JUNTO);
}
void encerra(map_session_data& dono, s_missao& m, const std::string& motivo) {
	if (m.fim != 0)
		return;
	m.fim = time(nullptr);
	m.motivo = motivo;
	diz(m, "Fim: " + motivo);
	const std::vector<s_membro> equipe = m.equipe;
	std::vector<uint32> quem;
	for (const s_membro& x : equipe)
		quem.push_back(x.cid);
	prosa_missao(m.principal, quem, m.seg, m.quedas);   // #1612: vira assunto no lounge
	for (const s_membro& x : equipe) {
		g_de.erase(x.cid);
		if (map_session_data* s = no_jogo(x); s != nullptr)
			solta(dono, *s);
	}
	m.equipe.clear();
	salva(m);
	grupo_notifica(&dono, "missao", static_cast<uint32>(m.id), m.nomes + ": missão terminada. " + motivo + ".");
	grupo_aviso(&dono, "mudou");
	// guarda só as últimas terminadas da conta
	std::vector<int32> velhas;
	for (const auto& [id, x] : g_missoes)
		if (x.principal == m.principal && x.fim != 0)
			velhas.push_back(id);
	for (size_t i = 0; i + GUARDA_TERMINADAS < velhas.size(); ++i)
		apaga(velhas[i]);
}
/// Tira um da equipe (o próximo assume se era o capitão). `parar` = false: quem chamou cuida do personagem.
void sai(s_missao& m, uint32 cid, const std::string& porque) {
	const auto it = std::find_if(m.equipe.begin(), m.equipe.end(), [cid](const s_membro& x) { return x.cid == cid; });
	if (it == m.equipe.end())
		return;
	const bool era = it == m.equipe.begin();
	diz(m, it->nome + " " + porque);
	m.equipe.erase(it);
	m.morto.erase(cid);
	g_de.erase(cid);
	if (!m.equipe.empty() && era)
		diz(m, m.equipe.front().nome + " assumiu como capitão");
}

size_t em_missao(uint32 principal) {
	size_t n = 0;
	for (const auto& [id, m] : g_missoes)
		if (m.principal == principal && m.fim == 0)
			n += m.equipe.size();
	return n;
}

// ---------------------------------------------------------------- party própria (#1738)
// Morador na party do grupo derrubaria a EXP dividida dele, e sem party a equipe não se cura, não se protege nem divide a EXP. Então a equipe
// com algum morador tem a sua. Criar, entrar e sair são pedidos ao char-server: um passo por segundo, conferido no seguinte.

constexpr const char* PARTY_NOME = "Equipe em missao ";   // só letras, números e espaço: o char-server recusa o resto
std::unordered_map<uint32, int32> g_party_antes;          // cid -> party de antes, para voltar no fim

/// Missão dona da party em que ele está (0 = não é party de missão).
int32 party_missao(const map_session_data& s) {
	const party_data* p = s.status.party_id != 0 ? party_search(s.status.party_id) : nullptr;
	const size_t n = strlen(PARTY_NOME);
	return p != nullptr && strncmp(p->party.name, PARTY_NOME, n) == 0 ? std::atoi(p->party.name + n) : 0;
}
/// A equipe precisa de party própria: dois ou mais, com alguém de fora do grupo.
bool party_propria(const s_missao& m) {
	if (m.fim != 0 || m.equipe.size() < 2)
		return false;
	bool falta = false, nela = false;
	for (const s_membro& x : m.equipe) {
		const map_session_data* s = no_jogo(x);
		if (s == nullptr || grupo_espera(*s)) {
			falta = true;   // ainda entrando no jogo: não dá para saber
			continue;
		}
		if (!grupo_tem(*s))
			return true;
		nela = nela || party_missao(*s) == m.id;
	}
	return falta && nela;
}
/// Sai da party em que está. Líder que sai acaba com a party (char-server): antes passa a liderança a alguém que vai ficar nela.
void larga_party(map_session_data& s) {
	if (s.party_creating || s.party_joining)
		return;
	party_data* p = party_search(s.status.party_id);
	if (p == nullptr)
		return;
	const int32 id = party_missao(s);
	auto fica = [id](const map_session_data& o) {   // só quem não está de saída também: senão um passaria para o outro sem fim
		const s_missao* m = missao_de(o.status.char_id);
		const bool propria = m != nullptr && party_propria(*m);
		return id != 0 ? propria && m->id == id : !propria;
	};
	for (int32 i = 0; i < MAX_PARTY; ++i)
		if (p->party.member[i].leader && p->data[i].sd == &s)
			for (int32 k = 0; k < MAX_PARTY; ++k)
				if (map_session_data* o = p->data[k].sd; o != nullptr && o != &s && fica(*o)) {
					party_changeleader(nullptr, o, p);
					return;   // sai no próximo segundo
				}
	party_leave(s, false);
}
/// Um segundo da party da equipe `aqui`.
void cuida_party(s_missao& m, const std::vector<map_session_data*>& aqui) {
	if (!party_propria(m))
		return;
	party_data* p = nullptr;
	for (map_session_data* s : aqui)
		if (party_missao(*s) == m.id)
			p = party_search(s->status.party_id);
	auto sai_da_outra = [](map_session_data& s) {
		if (party_missao(s) == 0)
			g_party_antes[s.status.char_id] = s.status.party_id;
		larga_party(s);
	};
	const t_tick agora = gettick();
	if (p == nullptr) {
		map_session_data& cap = *aqui.front();
		if (cap.party_creating || cap.party_joining || DIFF_TICK(m.party, agora) > 0)
			return;
		if (cap.status.party_id != 0) {
			sai_da_outra(cap);
			return;
		}
		char nome[NAME_LENGTH];
		safesnprintf(nome, sizeof(nome), "%s%d", PARTY_NOME, m.id);
		m.party = agora + 10000;
		party_create(cap, nome, 0, 0);
		return;
	}
	bool todos = true;
	for (map_session_data* s : aqui) {
		if (s->status.party_id == p->party.party_id)
			continue;
		todos = false;
		if (s->party_creating || s->party_joining)
			continue;
		if (s->status.party_id != 0)
			sai_da_outra(*s);
		else
			party_join(*s, p->party.party_id);
	}
	if (todos && !p->party.exp && DIFF_TICK(m.party, agora) <= 0 && grupo_exp_cabe(*p)) {
		m.party = agora + 10000;
		party_changeoption(aqui.front(), 1, p->party.item);
	}
}
/// Quem saiu da missão (ou ela já não precisa de party) volta para a party de antes.
void arruma_party(uint32 principal) {
	for (map_session_data* s : grupo_online(principal)) {
		if (missao_party(*s)) {
			const s_missao* m = missao_de(s->status.char_id);
			if (const int32 id = party_missao(*s); id != 0 && (m == nullptr || m->id != id || !party_propria(*m)))
				larga_party(*s);
			continue;
		}
		const auto it = g_party_antes.find(s->status.char_id);
		if (it == g_party_antes.end() || s->party_creating || s->party_joining)
			continue;
		if (s->status.party_id == 0 && party_search(it->second) != nullptr)
			party_join(*s, it->second);
		g_party_antes.erase(it);
	}
}

/// Quem pode ir: do grupo, ou morador do lounge (#1738).
map_session_data* quem_vai(const map_session_data& sd, uint32 cid) {
	map_session_data* s = grupo_achar(sd, cid);
	return s != nullptr ? s : morador_achar(sd, cid);
}

std::string cheio(uint32 principal, size_t mais) {
	return em_missao(principal) + mais > static_cast<size_t>(cfg("missao_max"))
		? "O limite é de " + std::to_string(cfg("missao_max")) + " personagens em missão ao mesmo tempo." : "";
}
std::string sem_tempo(const map_session_data& s) {
	return tempo_de(s.status.char_id, s.status.base_level).saldo <= 0 ? std::string(s.status.name) + " está sem tempo de missão hoje." : "";
}

/// Começa uma missão. "" = começou.
std::string nova(map_session_data& sd, const std::vector<s_membro>& quem, const s_spec& spec) {
	const uint32 p = conta_de(sd);
	if (quem.empty())
		return "Escolha quem vai.";
	if (const std::string por = cheio(p, quem.size()); !por.empty())
		return por;
	s_missao m;
	for (const s_membro& x : quem) {
		map_session_data* s = quem_vai(sd, x.cid);
		if (s == nullptr || s == &sd || s->fd != 0)
			return s != nullptr ? std::string(s->status.name) + ": você está com este personagem." : "Só vai quem está no grupo ou mora no lounge, e já entrou no jogo.";
		if (!s->state.active || grupo_espera(*s) || grupo_chegando(*s))
			return std::string(s->status.name) + " ainda está entrando no jogo.";
		if (missao_de(x.cid) != nullptr)
			return std::string(s->status.name) + " já está em missão.";
		if (const std::string por = sem_tempo(*s); !por.empty())
			return por;
		m.equipe.push_back({ x.cid, std::clamp(x.modo, 0, 2), s->status.name });
		m.nomes += (m.nomes.empty() ? "" : ", ") + std::string(s->status.name);
		m.cids += (m.cids.empty() ? "" : ",") + std::to_string(x.cid) + ":" + std::to_string(x.modo);
	}
	if (SQL_ERROR == Sql_Query(mmysql_handle, "INSERT INTO `midgard_missao` (`principal`, `equipe`, `nomes`, `cids`, `spec`, `inicio`, `fim`, `motivo`, `dados`) VALUES (%u, '', '', '', '', 0, 0, '', '')", p)) {
		Sql_ShowDebug(mmysql_handle);
		return "Não consegui gravar a missão.";
	}
	m.id = static_cast<int32>(Sql_LastInsertId(mmysql_handle));
	m.principal = p;
	m.spec = spec;
	m.inicio = time(nullptr);
	s_missao& g = g_missoes[m.id] = m;
	for (const s_membro& x : g.equipe) {
		g_de[x.cid] = g.id;
		if (map_session_data* s = quem_vai(sd, x.cid); s != nullptr) {
			autocaca_missao_parar(s);
			lounge_solta(x.cid);
			if (pc_isdead(s))
				status_revive(s, 100, 100, 0);
			grupo_lugar_poe(*s, LUGAR_MISSAO);
		}
	}
	diz(g, "Saíram para " + alvo_txt(spec));
	salva(g);
	ShowInfo("Midgard missão %d: %s (%s).\n", g.id, g.nomes.c_str(), spec_txt(spec).c_str());
	return "";
}

/// #1819: muda quando uma missão em andamento para. O que já passou do limite novo é recusado: ela acabaria na hora. "" = mudou.
std::string muda_paradas(s_missao& m, const std::string& t) {
	if (m.fim != 0)
		return "Essa missão já terminou.";
	if (t.empty())
		return "Pedido de missão incompleto.";
	s_spec s = m.spec;
	if (const std::string por = paradas_le(t, s); !por.empty())
		return por;
	if (s.segundos > 0 && m.seg >= s.segundos)
		return "A missão já dura " + dur(m.seg) + ": ponha um tempo maior, contado desde o começo.";
	if (s.quedas >= 0 && m.quedas > s.quedas)
		return "A equipe já teve " + std::to_string(m.quedas) + (m.quedas == 1 ? " queda" : " quedas") + ": ponha " + std::to_string(m.quedas) + " ou mais.";
	if (const auto it = m.itens.find(s.item); s.item != 0 && it != m.itens.end() && it->second >= s.item_n)
		return "A equipe já juntou " + std::to_string(it->second) + " " + item_nome(s.item) + ": ponha um número maior.";
	if (spec_txt(s) == spec_txt(m.spec))
		return "";
	m.spec = s;
	diz(m, "Você mudou quando para: " + paradas_txt(s));
	salva(m);
	return "";
}

/// #1809: a missão "aqui": o mapa em que ele está, até você encerrar, o tempo acabar ou uma das `paradas` (#1819). "" = serve.
std::string spec_aqui(const map_session_data& s, s_spec& spec, const std::string& paradas = "") {
	const map_data* md = map_getmapdata(s.m);
	if (md == nullptr || !mapa_aberto(s.m))
		return "Dungeon não serve para missão.";
	if (s.m == lounge_mapa(s))
		return "O lounge não serve para missão.";
	spec = s_spec();
	spec.alvo = md->name;
	if (const std::string por = paradas_le(paradas, spec); !por.empty())
		return por;
	return spec_le(spec_txt(spec), spec);
}

/// O capitão sem client vai ao lugar e caça.
void dirige(map_session_data& dono, s_missao& m, map_session_data& cap) {
	const uint32 cid = cap.status.char_id;
	if (m.spec.tipo == 0) {
		const int16 alvo = map_mapname2mapid(m.spec.alvo.c_str());
		if (alvo < 0) {
			encerra(dono, m, "O mapa não existe mais");
			return;
		}
		if (cap.m != alvo) {
			autocaca_grupo_parar(&cap);
			if (!grupo_por_em(cap, alvo, 0, 0))
				encerra(dono, m, "Não deu para chegar em " + m.spec.alvo);
			return;
		}
		if (!autocaca_is_hunting(cid) && !autocaca_grupo_cacar(&cap, false))
			encerra(dono, m, "O Auto Caça não funciona em " + m.spec.alvo);
		return;
	}
	const int32 fase = autocaca_missao_fase(cid);   // -1 desligada, 0 esperando um alvo, 1 a caminho ou caçando
	if (fase < 0) {
		if (!autocaca_missao_cacar(&cap, m.spec.tipo, m.spec.alvo, m.spec.bot, m.spec.reserva))
			encerra(dono, m, "Nada na lista para caçar");
		m.parado = 0;
		return;
	}
	if (fase == 1 || autocaca_em_movimento(cid)) {
		m.parado = 0;
		if (fase == 1 && cap.m != m.onde && cap.m != lounge_mapa(dono)) {
			m.onde = cap.m;
			diz(m, std::string("Caçando em ") + map_getmapdata(cap.m)->name);
		}
		return;
	}
	if (m.parado == 0)
		m.parado = agora_ms();
	if (DIFF_TICK(agora_ms(), m.parado) > 5000 && cap.m != lounge_mapa(dono)) {
		diz(m, "Nenhum alvo vivo: esperando no descanso");
		lounge_por(dono, cap);
	}
}

/// Quedas: conta, espera alguém levantar e, se ninguém levanta, descansa e volta. true = a equipe está fora de ação agora.
bool quedas(map_session_data& dono, s_missao& m, map_session_data& cap) {
	const t_tick agora = agora_ms();
	if (m.volta != 0) {
		if (DIFF_TICK(m.volta, agora) > 0)
			return true;
		m.volta = 0;
		diz(m, "Voltaram à missão");
	}
	for (const s_membro& x : std::vector<s_membro>(m.equipe)) {
		map_session_data* s = no_jogo(x);
		if (s == nullptr || s->fd != 0)
			continue;   // quem você controla: a queda é sua
		if (!pc_isdead(s)) {
			if (m.morto.erase(x.cid) > 0)
				diz(m, x.nome + " foi levantado");
			continue;
		}
		const auto [it, novo] = m.morto.try_emplace(x.cid, agora);
		if (novo) {
			++m.quedas;
			diz(m, x.nome + " caiu em " + map_getmapdata(s->m)->name);
			grupo_notifica(&dono, "morte", x.cid, x.nome + " caiu na missão.");
			if (m.spec.quedas >= 0 && m.quedas > m.spec.quedas) {
				encerra(dono, m, "Passou de " + std::to_string(m.spec.quedas) + (m.spec.quedas == 1 ? " queda" : " quedas"));
				return true;
			}
			continue;
		}
		if (DIFF_TICK(agora, it->second) < LEVANTA_MS)
			continue;
		if (s == &cap) {   // o capitão caiu de vez: a equipe toda descansa um pouco
			for (const s_membro& y : m.equipe)
				if (map_session_data* o = no_jogo(y); o != nullptr && o->fd == 0) {
					autocaca_missao_parar(o);
					if (pc_isdead(o))
						status_revive(o, 100, 100, 0);
					lounge_por(dono, *o);
				}
			m.morto.clear();
			m.volta = agora + DESCANSA_MS;
			diz(m, "A equipe voltou ao descanso para se recuperar");
			return true;
		}
		autocaca_grupo_parar(s);
		status_revive(s, 100, 100, 0);
		m.morto.erase(x.cid);
		diz(m, x.nome + " se recuperou e voltou para a equipe");
		if (cap.m == s->m)
			grupo_por_em(*s, cap.m, cap.x, cap.y);   // noutro mapa, o cuidar traz
	}
	return false;
}

void uma(map_session_data& dono, s_missao& m) {
	// quem saiu do grupo ou ainda está entrando não conta agora
	std::vector<map_session_data*> aqui;
	for (const s_membro& x : m.equipe)
		if (map_session_data* s = no_jogo(x); s != nullptr && (s == &dono || grupo_cuida(dono, *s)))
			aqui.push_back(s);
	if (aqui.empty())
		return;
	cuida_party(m, aqui);
	++m.seg;
	m.suja = true;
	for (map_session_data* s : aqui) {
		if (s->fd != 0)
			continue;
		recycling_auto_tick(*s);   // #1762: aqui também pelos moradores, que o tique do grupo não vê
		if (grupo_lugar(*s) != LUGAR_MISSAO)
			grupo_lugar_poe(*s, LUGAR_MISSAO);
		s_tempo& t = tempo_de(s->status.char_id, s->status.base_level);
		t.suja = true;
		if (--t.saldo > 0)
			continue;
		t.saldo = 0;
		tempo_grava(s->status.char_id, t);
		sai(m, s->status.char_id, "ficou sem tempo de missão e foi descansar");
		if (m.equipe.empty()) {
			m.equipe.push_back({ s->status.char_id, 0, s->status.name });   // o encerra manda descansar
			encerra(dono, m, "Acabou o tempo de missão");
			return;
		}
		grupo_notifica(&dono, "missao", static_cast<uint32>(m.id), std::string(s->status.name) + " ficou sem tempo de missão e foi descansar.");
		solta(dono, *s);
		return;   // o resto no próximo segundo, já com a equipe nova
	}
	if (m.spec.segundos > 0 && m.seg >= m.spec.segundos) {
		encerra(dono, m, "Deu " + dur(m.spec.segundos));
		return;
	}
	if (m.spec.item != 0 && m.itens.count(m.spec.item) && m.itens[m.spec.item] >= m.spec.item_n) {
		encerra(dono, m, "Juntou " + std::to_string(m.spec.item_n) + " " + item_nome(m.spec.item));
		return;
	}
	map_session_data& cap = *aqui.front();
	if (quedas(dono, m, cap))
		return;
	if (cap.fd == 0 && !pc_isdead(&cap)) {
		if (cap.prev == nullptr)
			return;
		dirige(dono, m, cap);
		if (m.fim != 0)
			return;
	}
	for (const s_membro& x : std::vector<s_membro>(m.equipe)) {
		map_session_data* s = no_jogo(x);
		if (s == nullptr || s == &cap || s->fd != 0 || pc_isdead(s) || s->prev == nullptr)
			continue;
		if (pc_isdead(&cap) && s->m == cap.m) {   // guarda o corpo enquanto espera
			if (!autocaca_is_hunting(x.cid))
				autocaca_grupo_guardar(s);
			continue;
		}
		if (cap.prev != nullptr)
			grupo_cuidar(*s, cap, x.modo);
	}
	if (m.spec.mobs.empty())
		return;
	std::vector<int32> so;   // #1780: a lista vale só enquanto o bot da missão estiver ligado; a do mapa, salva, não muda
	for (const std::string& t : parte(m.spec.mobs, ','))
		if (const int32 id = static_cast<int32>(num(t)); id > 0)
			so.push_back(id);
	for (const s_membro& x : m.equipe)
		if (map_session_data* s = no_jogo(x); s != nullptr && s->fd == 0)
			autocaca_grupo_foco(s, so);
}

/// Nome do monstro para o client que não tem todos na tabela dele (o Chaos Baphomet aparecia como "Monstro #20520").
std::string nome_mob(int32 id) {
	const std::shared_ptr<s_mob_db> db = id > 0 ? mob_db.find(id) : nullptr;
	return db != nullptr ? grupo_jesc(db->jname.c_str()) : "";
}
/// Centésimos de % até o próximo nível; -1 = nível máximo (#1748).
int32 exp_pct(uint64 tem, uint64 precisa, bool maximo) {
	return maximo || precisa == 0 ? -1 : static_cast<int32>(std::min(9999.0, static_cast<double>(tem) * 10000.0 / static_cast<double>(precisa)));
}
std::string missao_json(const s_missao& m, bool tudo) {
	const s_spec& s = m.spec;
	int32 n_itens = 0;
	for (const auto& [id, n] : m.itens)
		n_itens += static_cast<int32>(std::min<int64>(n, 1000000));
	std::string eq;
	for (const s_membro& x : m.equipe) {
		eq += (eq.empty() ? "[" : ",[") + std::to_string(x.cid) + "," + std::to_string(x.modo);
		if (const map_session_data* s = no_jogo(x); s != nullptr)
			eq += "," + std::to_string(exp_pct(s->status.base_exp, pc_nextbaseexp(s), pc_is_maxbaselv(s))) + "," + std::to_string(exp_pct(s->status.job_exp, pc_nextjobexp(s), pc_is_maxjoblv(s)));
		eq += "]";
	}
	int32 mob = 0;
	std::string onde;
	if (const map_session_data* cap = m.fim == 0 ? capitao(m) : nullptr; cap != nullptr) {
		onde = map_getmapdata(cap->m)->name;
		mob = autocaca_missao_alvo(cap->status.char_id);
	}
	std::string o = "{\"id\":" + std::to_string(m.id) + ",\"eq\":[" + eq + "],\"nm\":\"" + grupo_jesc(m.nomes.c_str()) + "\",\"q\":\"" + m.cids + "\",\"sp\":\"" + spec_txt(s) + "\",\"in\":"
		+ std::to_string(m.inicio) + ",\"fim\":" + std::to_string(m.fim) + ",\"mo\":\"" + grupo_jesc(m.motivo.c_str()) + "\",\"s\":" + std::to_string(m.seg) + ",\"qd\":" + std::to_string(m.quedas)
		+ ",\"z\":" + std::to_string(m.zeny) + ",\"b\":" + std::to_string(m.base) + ",\"j\":" + std::to_string(m.job) + ",\"ab\":" + std::to_string(m.abates) + ",\"ni\":" + std::to_string(n_itens)
		+ ",\"nc\":" + std::to_string(m.caidos.size()) + ",\"mob\":" + std::to_string(mob) + ",\"mn\":\"" + nome_mob(mob) + "\",\"mp\":\"" + onde + "\"";
	if (tudo) {
		std::string it, ca, lg;
		for (const auto& [id, n] : m.itens)
			it += (it.empty() ? "[" : ",[") + std::to_string(id) + "," + std::to_string(n) + "]";
		for (const s_caido& c : m.caidos)
			ca += (ca.empty() ? "[" : ",[") + std::to_string(c.mob) + "," + std::to_string(c.tipo) + "," + std::to_string(c.seg) + ",\"" + nome_mob(c.mob) + "\"]";
		for (const auto& [seg, t] : m.log)
			lg += (lg.empty() ? "[" : ",[") + std::to_string(seg) + ",\"" + grupo_jesc(t.c_str()) + "\"]";
		o += ",\"it\":[" + it + "],\"ca\":[" + ca + "],\"lg\":[" + lg + "]";
	}
	return o + "}";
}

// ---------------------------------------------------------------- composições (#1554)

std::string de_hex(const std::string& h) {
	std::string o;
	for (size_t i = 0; i + 1 < h.size(); i += 2)
		o += static_cast<char>(std::strtoul(h.substr(i, 2).c_str(), nullptr, 16));
	return o;
}
s_comp* comp_acha(uint32 p, int32 id) {
	for (s_comp& c : g_comps)
		if (c.principal == p && c.id == id)
			return &c;
	return nullptr;
}
void comps_ordena() {
	std::stable_sort(g_comps.begin(), g_comps.end(), [](const s_comp& a, const s_comp& b) { return a.ord != b.ord ? a.ord < b.ord : a.id < b.id; });
}

std::string comp_usa(map_session_data& sd, const s_comp& c) {
	const std::vector<std::string> f = parte(c.dados, '|');
	struct s_quer { int32 lugar = LUGAR_DESCANSO, modo = 0, k = 0; uint32 segue = 0; };
	std::unordered_map<uint32, s_quer> quer;
	std::vector<uint32> ordem;
	for (const std::string& x : parte(f[0], ',')) {
		const std::vector<std::string> v = parte(x, ':');
		if (v.size() < 5)
			continue;
		const uint32 cid = static_cast<uint32>(num(v[0]));
		quer[cid] = { static_cast<int32>(num(v[1])), static_cast<int32>(num(v[2])), static_cast<int32>(num(v[4])), static_cast<uint32>(num(v[3])) };
		ordem.push_back(cid);
	}
	std::vector<uint32> dentro, junto, descanso;
	std::map<int32, std::vector<s_membro>> equipes;
	std::string sem;
	for (map_session_data* s : grupo_todos(sd)) {
		const uint32 cid = s->status.char_id;
		dentro.push_back(cid);
		if (s == &sd || s->fd != 0)
			continue;   // quem você controla fica como está
		const auto it = quer.find(cid);
		const s_quer q = it != quer.end() ? it->second : s_quer{};
		if (q.lugar == LUGAR_JUNTO) {
			pc_setglobalreg(s, add_str("MG_GRUPO_MODO"), std::clamp(q.modo, 0, 2));
			pc_setglobalreg(s, add_str("MG_GRUPO_SEGUE"), static_cast<int64>(q.segue));
			if (grupo_lugar(*s) != LUGAR_JUNTO || s->m != sd.m)
				grupo_trazer(sd, *s);
			else
				autocaca_grupo_parar(s);   // o tique religa no modo novo
		} else if (missao_de(cid) != nullptr) {
			continue;   // quem já está em missão termina a missão
		} else if (q.lugar == LUGAR_MISSAO && q.k >= 0 && static_cast<size_t>(q.k) + 1 < f.size()) {
			if (tempo_de(cid, s->status.base_level).saldo > 0) {
				equipes[q.k].push_back({ cid, q.modo, "" });
			} else {
				sem += (sem.empty() ? "" : ", ") + std::string(s->status.name);
				lounge_descansar(sd, *s);
			}
		} else if (grupo_lugar(*s) != LUGAR_DESCANSO) {
			lounge_descansar(sd, *s);
		}
	}
	std::string erro;
	for (auto& [k, v] : equipes) {
		std::stable_sort(v.begin(), v.end(), [&](const s_membro& a, const s_membro& b) { return std::find(ordem.begin(), ordem.end(), a.cid) < std::find(ordem.begin(), ordem.end(), b.cid); });
		s_spec sp;
		std::string r = spec_le(f[k + 1], sp);
		if (r.empty())
			r = nova(sd, v, sp);
		if (!r.empty()) {
			erro = r;
			for (const s_membro& x : v)
				if (map_session_data* s = grupo_achar(sd, x.cid); s != nullptr)
					lounge_descansar(sd, *s);
		}
	}
	// quem está fora do jogo e faz parte entra sozinho; missão de quem chega depois fica para o próximo uso
	for (const uint32 cid : ordem)
		if (std::find(dentro.begin(), dentro.end(), cid) == dentro.end())
			(quer[cid].lugar == LUGAR_JUNTO ? junto : descanso).push_back(cid);
	const size_t vem = (junto.empty() ? 0 : grupo_entrar(sd, junto, LUGAR_JUNTO)) + (descanso.empty() ? 0 : grupo_entrar(sd, descanso, LUGAR_DESCANSO));
	if (!erro.empty())
		return "err|" + c.nome + ": " + erro;
	return "ok|Composição " + c.nome + "." + (sem.empty() ? "" : " Sem tempo de missão: " + sem + ".") + (vem > 0 ? " Entrando no jogo: " + std::to_string(vem) + "." : "");
}

}  // namespace

// ---------------------------------------------------------------- interface

void missao_test_adianta(int64 ms) { g_adianta += ms; }

int64 tempo_credito(int64 saldo, int64 dias, int32 nivel, int32 niveis, int32 horas) {
	const int64 teto = static_cast<int64>(horas) * 3600, dia = static_cast<int64>(nivel / std::max(niveis, 1)) * 3600;
	return std::max(saldo, std::min(teto, saldo + std::max<int64>(dias, 0) * dia));   // no limite, o que passa se perde; nunca tira
}

void missao_init() {
	g_missoes.clear();
	g_de.clear();
	g_party_antes.clear();
	g_tempo.clear();
	g_comps.clear();
	if (SQL_SUCCESS == Sql_QueryStr(mmysql_handle, "SELECT `id`, `principal`, `equipe`, `nomes`, `cids`, `spec`, `inicio`, `fim`, `motivo`, `dados` FROM `midgard_missao` ORDER BY `id`")) {
		while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
			std::string d[10];
			for (int32 i = 0; i < 10; ++i) {
				char* v = nullptr;
				size_t n = 0;
				Sql_GetData(mmysql_handle, i, &v, &n);
				if (v != nullptr)
					d[i].assign(v, n);
			}
			s_missao m;
			m.id = static_cast<int32>(num(d[0]));
			m.principal = static_cast<uint32>(num(d[1]));
			for (const std::string& x : parte(d[2], ','))
				if (const std::vector<std::string> f = parte(x, ':'); f.size() >= 3)
					m.equipe.push_back({ static_cast<uint32>(num(f[0])), static_cast<int32>(num(f[1])), f[2] });
			m.nomes = d[3];
			m.cids = d[4];
			spec_le(d[5], m.spec);   // mapa que sumiu: a missão acaba no primeiro tique
			m.inicio = num(d[6]);
			m.fim = num(d[7]);
			m.motivo = d[8];
			dados_le(m, d[9]);
			if (m.inicio == 0)
				continue;   // linha de uma criação que não terminou
			if (m.fim == 0)
				for (const s_membro& x : m.equipe)
					g_de[x.cid] = m.id;
			g_missoes[m.id] = m;
		}
		Sql_FreeResult(mmysql_handle);
	} else {
		Sql_ShowDebug(mmysql_handle);
	}
	if (SQL_SUCCESS == Sql_QueryStr(mmysql_handle, "SELECT `id`, `principal`, `ord`, `nome`, `dados` FROM `midgard_grupo_comp`")) {
		while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
			char* d[5] = {};
			for (int32 i = 0; i < 5; ++i)
				Sql_GetData(mmysql_handle, i, &d[i], nullptr);
			g_comps.push_back({ static_cast<int32>(num(d[0])), static_cast<int32>(num(d[2])), static_cast<uint32>(num(d[1])), d[3] != nullptr ? d[3] : "", d[4] != nullptr ? d[4] : "" });
		}
		Sql_FreeResult(mmysql_handle);
	} else {
		Sql_ShowDebug(mmysql_handle);
	}
	comps_ordena();
}
void missao_final() {
	for (auto& [id, m] : g_missoes)
		if (m.suja)
			salva(m);
	for (auto& [cid, t] : g_tempo)
		if (t.suja)
			tempo_grava(cid, t);
}

int32 missao_id(const map_session_data& s) {
	const s_missao* m = missao_de(s.status.char_id);
	return m != nullptr ? m->id : 0;
}
map_session_data* missao_capitao(const map_session_data& s) {
	const s_missao* m = missao_de(s.status.char_id);
	return m != nullptr ? capitao(*m) : nullptr;
}
int32 missao_modo(const map_session_data& s, int32 dele) {
	const s_missao* m = missao_de(s.status.char_id);
	if (m == nullptr)
		return dele;
	for (size_t i = 0; i < m->equipe.size(); ++i)
		if (m->equipe[i].cid == s.status.char_id)
			return i == 0 ? static_cast<int32>(MODO_SOLO) : m->equipe[i].modo;
	return dele;
}
uint32 missao_guia(const map_session_data& s, uint32 dele) {
	const s_missao* m = missao_de(s.status.char_id);
	if (m == nullptr)
		return dele;
	const map_session_data* cap = capitao(*m);
	return cap != nullptr && cap != &s && missao_modo(s, 0) == MODO_SEGUIR ? cap->status.char_id : 0;
}
int64 tempo_saldo(const map_session_data& s) { return ready() ? tempo_de(s.status.char_id, s.status.base_level).saldo : 0; }

bool missao_party(const map_session_data& s) {
	if (party_missao(s) != 0)
		return true;
	const s_missao* m = missao_de(s.status.char_id);
	return m != nullptr && party_propria(*m);
}

int32 missao_mapa(const map_session_data& s) {
	const map_data* md = map_getmapdata(s.m);
	return md == nullptr || !mapa_aberto(s.m) ? 2 : md->getMapFlag(MF_TOWN) || s.m == lounge_mapa(s) ? 1 : 0;
}

std::string missao_deixa_nao(const map_session_data& s, const std::string& paradas) {
	if (missao_de(s.status.char_id) != nullptr)
		return std::string(s.status.name) + " já está em missão.";
	s_spec spec;
	if (const std::string por = spec_aqui(s, spec, paradas); !por.empty())
		return por;
	if (const std::string por = cheio(conta_de(s), 1); !por.empty())
		return por;
	return sem_tempo(s);
}

std::string missao_deixa(map_session_data& dono, map_session_data& s, const std::string& paradas) {
	s_spec spec;
	const std::string por = spec_aqui(s, spec, paradas);
	return !por.empty() ? por : nova(dono, { { s.status.char_id, MODO_SEGUIR, "" } }, spec);
}

void missao_tira(map_session_data& s, const std::string& porque) {
	s_missao* m = missao_de(s.status.char_id);
	if (m == nullptr)
		return;
	map_session_data* dono = grupo_conexao_de(s);
	autocaca_missao_parar(&s);
	sai(*m, s.status.char_id, porque);
	if (m->equipe.empty() && dono != nullptr)
		encerra(*dono, *m, "Você chamou a equipe");
	else
		salva(*m);
}

void missao_tique(map_session_data& dono) {
	const uint32 p = conta_de(dono);
	std::vector<int32> ids;
	for (const auto& [id, m] : g_missoes)
		if (m.principal == p && m.fim == 0)
			ids.push_back(id);
	for (const int32 id : ids)
		if (const auto it = g_missoes.find(id); it != g_missoes.end()) {
			uma(dono, it->second);
			if (it->second.suja && DIFF_TICK(agora_ms(), it->second.salvo) >= SALVA_MS) {
				salva(it->second);
				for (auto& [cid, t] : g_tempo)
					if (t.suja)
						tempo_grava(cid, t);
			}
		}
	arruma_party(p);
}

bool missao_mochila(map_session_data& s) {
	s_missao* m = missao_de(s.status.char_id);
	map_session_data* dono = m != nullptr ? grupo_conexao_de(s) : nullptr;
	if (dono == nullptr || s.fd != 0)
		return false;
	grupo_notifica(dono, "mochila", s.status.char_id, std::string(s.status.name) + ": mochila cheia, saiu da missão e foi descansar.");
	sai(*m, s.status.char_id, "ficou com a mochila cheia e foi descansar");
	if (m->equipe.empty()) {
		m->equipe.push_back({ s.status.char_id, 0, s.status.name });
		encerra(*dono, *m, "Mochila cheia");
	} else {
		solta(*dono, s);
	}
	return true;
}

void missao_exp(const map_session_data& s, uint64 base, uint64 job) {
	const uint32 cid = s.status.char_id;
	if (s_missao* m = missao_de(cid); m != nullptr) {
		m->base += static_cast<int64>(base);
		m->job += static_cast<int64>(job);
	}
	if (base == 0)
		return;
	const int64 agora = agora_ms() / 60000;
	s_ritmo& r = g_ritmo[cid];
	if (r.minuto == 0 || agora - r.minuto >= 10) {
		r = {};
		r.minuto = r.desde = agora;
	}
	while (r.minuto < agora)
		r.v[++r.minuto % 10] = 0;
	r.v[agora % 10] += static_cast<int64>(base);
}
int64 ritmo_exp(uint32 cid) {
	const auto it = g_ritmo.find(cid);
	const int64 agora = agora_ms() / 60000;
	if (it == g_ritmo.end() || agora - it->second.minuto >= 10)
		return 0;
	int64 soma = 0;
	for (int64 k = 0; k < 10; ++k)
		if (agora - k <= it->second.minuto && agora - k >= it->second.minuto - 9)
			soma += it->second.v[(agora - k) % 10];
	return soma * 60 / std::clamp<int64>(agora - it->second.desde + 1, 1, 10);
}
void missao_zeny(const map_session_data& s, int64 n) {
	if (s_missao* m = n > 0 ? missao_de(s.status.char_id) : nullptr; m != nullptr)
		m->zeny += n;
}
void missao_item(const map_session_data& s, uint32 item, int32 n) {
	s_missao* m = n > 0 ? missao_de(s.status.char_id) : nullptr;
	if (m == nullptr || (m->itens.size() >= MAX_ITENS && !m->itens.count(item)))
		return;
	m->itens[item] += n;
}
void missao_abate(const map_session_data& s, const mob_data& md) {
	s_missao* m = missao_de(s.status.char_id);
	if (m == nullptr)
		return;
	++m->abates;
	int32 tipo = md.get_bosstype() == BOSSTYPE_MVP ? 2 : md.get_bosstype() == BOSSTYPE_MINIBOSS ? 1 : 0;
	if (m->spec.tipo == 3)   // por abates só interessa o chefe do mapa: no Tomb of the Fallen todo monstro comum é da classe Boss
		tipo = md.m >= 0 && abates_chefe(map_getmapdata(md.m)->name, md.mob_id) ? 2 : 0;
	if (tipo == 0 || (m->spec.tipo == 0 && tipo == 1) || m->caidos.size() >= 200)
		return;   // num mapa comum só interessam os MVPs
	m->caidos.push_back({ md.mob_id, tipo, m->seg });
	diz(*m, mob_nome(md.mob_id) + " caiu");
}

std::string missao_opcoes_json() {
	return ",\"max\":" + std::to_string(cfg("missao_max")) + ",\"hora\":" + std::to_string(cfg("missao_hora")) + ",\"niveis\":" + std::to_string(cfg("missao_niveis"))
		+ ",\"horas\":" + std::to_string(cfg("missao_horas")) + ",\"para\":1";   // para: aceita escolher e mudar as paradas (#1819)
}
std::string missao_resumo_json(map_session_data& sd) {
	const uint32 p = conta_de(sd);
	std::string o;
	for (auto it = g_missoes.rbegin(); it != g_missoes.rend(); ++it)
		if (it->second.principal == p)
			o += (o.empty() ? "" : ",") + missao_json(it->second, false);
	return "[" + o + "]";
}
std::string comp_json(map_session_data& sd) {
	const uint32 p = conta_de(sd);
	std::string o;
	for (const s_comp& c : g_comps)
		if (c.principal == p)
			o += (o.empty() ? "[" : ",[") + std::to_string(c.id) + ",\"" + grupo_jesc(c.nome.c_str()) + "\",\"" + c.dados + "\"]";
	return "[" + o + "]";
}

bool missao_verbo(map_session_data& sd, const std::string& verbo, const std::string& alvo, std::string& out) {
	const uint32 p = conta_de(sd);
	std::istringstream in(alvo);
	if (verbo == "missao") {
		std::string acao, quem, spec;
		in >> acao >> quem;
		std::getline(in >> std::ws, spec);
		const int32 id = static_cast<int32>(num(quem));
		const auto it = g_missoes.find(id);
		const bool minha = it != g_missoes.end() && it->second.principal == p;
		if (acao == "sair") {   // #1809: você vai trocar de um morador que está caçando: ele pode ficar em missão?
			if (!grupo_visita(sd) || !autocaca_em_ciclo(static_cast<int32>(sd.status.char_id)) || missao_id(sd) != 0 || missao_mapa(sd) != 0 || pc_isdead(&sd)) {
				out = "ok|0";
				return true;
			}
			const std::string por = missao_deixa_nao(sd);
			out = por.empty() ? "ok|1|" + std::to_string(tempo_saldo(sd)) + "|" + map_getmapdata(sd.m)->name : "ok|2|" + por;
			return true;
		}
		if (acao == "aqui") {   // #1809: começa já, no mapa do primeiro; os outros vão no Seguir
			std::vector<s_membro> v;
			for (const uint32 cid : grupo_cids(quem))
				v.push_back({ cid, MODO_SEGUIR, "" });
			const map_session_data* cap = v.empty() ? nullptr : quem_vai(sd, v.front().cid);
			s_spec s;
			std::string r = cap == nullptr ? "Só vai quem está no grupo ou mora no lounge, e já entrou no jogo." : spec_aqui(*cap, s);
			if (r.empty())
				r = nova(sd, v, s);
			out = r.empty() ? "ok|" + std::to_string(g_missoes.rbegin()->first) : "err|" + r;
			return true;
		}
		if (acao == "nova") {
			std::vector<s_membro> v;
			for (const std::string& x : parte(quem, ','))
				if (const std::vector<std::string> f = parte(x, ':'); num(f[0]) > 0)
					v.push_back({ static_cast<uint32>(num(f[0])), f.size() > 1 ? static_cast<int32>(num(f[1])) : 0, "" });
			s_spec s;
			std::string r = spec_le(spec, s);
			if (r.empty())
				r = nova(sd, v, s);
			out = r.empty() ? "ok|" + std::to_string(g_missoes.rbegin()->first) : "err|" + r;
		} else if (!minha) {
			out = "err|Essa missão não existe mais.";
		} else if (acao == "ver") {
			out = "ok|" + missao_json(it->second, true);
		} else if (acao == "para") {   // #1819
			const std::string r = muda_paradas(it->second, spec);
			out = r.empty() ? "ok|Mudou quando a missão para." : "err|" + r;
		} else if (acao == "encerrar") {
			if (it->second.fim == 0)
				encerra(sd, it->second, "Você encerrou");
			out = "ok|Missão encerrada: todos foram descansar.";
		} else if (acao == "apagar" && it->second.fim != 0) {
			apaga(id);
			out = "ok|Relatório apagado.";
		} else {
			out = "err|Pedido inválido.";
		}
		return true;
	}
	if (verbo == "tempo") {   // todos da conta, também os de fora do jogo
		std::string o;
		std::vector<std::pair<uint32, int32>> v;
		if (SQL_SUCCESS == Sql_Query(mmysql_handle, "SELECT `char_id`, `base_level` FROM `char` WHERE `account_id` IN (%s)", contas_sql(p).c_str())) {
			while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
				char* d[2] = {};
				Sql_GetData(mmysql_handle, 0, &d[0], nullptr);
				Sql_GetData(mmysql_handle, 1, &d[1], nullptr);
				v.push_back({ static_cast<uint32>(num(d[0])), static_cast<int32>(num(d[1])) });
			}
			Sql_FreeResult(mmysql_handle);
		}
		for (auto& [cid, lv] : v) {
			if (const map_session_data* s = map_charid2sd(static_cast<int32>(cid)); s != nullptr)
				lv = s->status.base_level;
			o += (o.empty() ? "" : ",") + std::string("\"") + std::to_string(cid) + "\":[" + std::to_string(tempo_de(cid, lv).saldo) + "," + std::to_string(por_dia(lv)) + "]";
		}
		out = "ok|{" + o + "}";
		return true;
	}
	if (verbo == "cfg") {
		std::string k;
		int64 n = 0;
		in >> k >> n;
		static const std::map<std::string, std::pair<int64, int64>> FAIXA = { { "missao_max", { 1, 11 } }, { "missao_hora", { 0, 1439 } }, { "missao_niveis", { 1, 1000 } }, { "missao_horas", { 1, 240 } } };
		const auto f = FAIXA.find(k);
		if (f == FAIXA.end()) {
			out = "err|Opção desconhecida.";
			return true;
		}
		// Mudar a hora mudaria o dia do jogo e daria (ou tiraria) um crédito: quem já recebeu hoje continua recebido hoje.
		const int64 antes = dia_agora();
		out = set_config_int("grupo", k.c_str(), std::clamp(n, f->second.first, f->second.second), sd.status.name) ? "ok|Opção salva." : "err|Não consegui gravar.";
		if (const int64 muda = dia_agora() - antes; muda != 0) {
			for (auto& [cid, t] : g_tempo) {
				t.dia += muda;
				t.suja = true;
			}
			if (SQL_ERROR == Sql_Query(mmysql_handle, "UPDATE `midgard_missao_tempo` SET `dia` = `dia` + %lld", static_cast<long long>(muda)))
				Sql_ShowDebug(mmysql_handle);
		}
		return true;
	}
	if (verbo == "comp") {
		std::string acao, a, b, dados;
		in >> acao >> a >> b;
		std::getline(in >> std::ws, dados);
		if (acao == "ordem") {
			int32 k = 0;
			for (const uint32 id : grupo_cids(a))
				if (s_comp* c = comp_acha(p, static_cast<int32>(id)); c != nullptr) {
					c->ord = ++k;
					if (SQL_ERROR == Sql_Query(mmysql_handle, "UPDATE `midgard_grupo_comp` SET `ord` = %d WHERE `id` = %d", c->ord, c->id))
						Sql_ShowDebug(mmysql_handle);
				}
			comps_ordena();
			out = "ok|Ordem salva.";
			return true;
		}
		const int32 id = static_cast<int32>(num(a));
		s_comp* c = comp_acha(p, id);
		if (acao == "salva") {
			std::string nome = de_hex(b);
			if (nome.empty() || nome.size() > 60 || dados.empty() || dados.size() > 6000 || dados.find_first_of("\"\\'<>\n") != std::string::npos) {
				out = "err|Dê um nome à composição.";
				return true;
			}
			if (c == nullptr) {
				if (std::count_if(g_comps.begin(), g_comps.end(), [p](const s_comp& x) { return x.principal == p; }) >= 12) {
					out = "err|O limite é de 12 composições.";
					return true;
				}
				if (SQL_ERROR == Sql_Query(mmysql_handle, "INSERT INTO `midgard_grupo_comp` (`principal`, `ord`, `nome`, `dados`) VALUES (%u, 99, '', '')", p)) {
					Sql_ShowDebug(mmysql_handle);
					out = "err|Não consegui gravar.";
					return true;
				}
				g_comps.push_back({ static_cast<int32>(Sql_LastInsertId(mmysql_handle)), 99, p, "", "" });
				c = &g_comps.back();
			}
			c->nome = nome;
			c->dados = dados;
			const std::string q = "UPDATE `midgard_grupo_comp` SET `nome` = '" + esc(nome) + "', `dados` = '" + esc(dados) + "' WHERE `id` = " + std::to_string(c->id);
			if (SQL_ERROR == Sql_QueryStr(mmysql_handle, q.c_str()))
				Sql_ShowDebug(mmysql_handle);
			out = "ok|" + std::to_string(c->id);
		} else if (c == nullptr) {
			out = "err|Essa composição não existe mais.";
		} else if (acao == "apaga") {
			if (SQL_ERROR == Sql_Query(mmysql_handle, "DELETE FROM `midgard_grupo_comp` WHERE `id` = %d", id))
				Sql_ShowDebug(mmysql_handle);
			out = "ok|Composição " + c->nome + " apagada.";
			g_comps.erase(g_comps.begin() + (c - g_comps.data()));
		} else if (acao == "usa") {
			out = comp_usa(sd, s_comp(*c));
		} else {
			out = "err|Pedido inválido.";
		}
		return true;
	}
	return false;
}

}  // namespace midgard
