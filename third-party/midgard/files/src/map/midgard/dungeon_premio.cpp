// Midgard -- Prêmios das dungeons próprias. Ver dungeon_premio.hpp.
#include "dungeon_premio.hpp"

#include <algorithm>
#include <array>
#include <ctime>
#include <map>
#include <set>
#include <sstream>

#include <common/random.hpp>
#include <common/showmsg.hpp>

#include "../clif.hpp"
#include "../itemdb.hpp"
#include "../log.hpp"
#include "../pc.hpp"
#include "../pc_groups.hpp"
#include "../script.hpp"
#include "armario.hpp"
#include "banco.hpp"
#include "caixas.hpp"
#include "craft.hpp"
#include "dungeon_motor.hpp"
#include "dungeon_baralho_dados.hpp"
#include "dungeon_premio_dados.hpp"
#include "efeitos.hpp"
#include "encantador.hpp"
#include "encantador_dados.hpp"
#include "ferreiro_dados.hpp"
#include "itemedit.hpp"
#include "item_guard.hpp"
#include "midgard.hpp"
#include "observatory.hpp"
#include "stock.hpp"

namespace midgard {
namespace {

constexpr const char* MODULE = "dungeon";
constexpr int32 GM = 99, DIFS = 3, GRAUS = 5, ABISMOS = 10;
using t_nums = std::vector<int32>;

/// Tudo o que a tela Configurar muda, além dos dias, dos limites e do que vem em cada baú.
struct s_numero { const char* chave; t_nums padrao; int32 min, max; };
const std::vector<s_numero> NUMEROS = {
	{ "mat", { 1, 2, 4 }, 0, 99 }, { "seal", { 1, 2, 4 }, 0, 99 }, { "uso", { 1, 2, 3 }, 0, 10 },
	{ "estrela", { 1, 2, 3 }, 0, 99 },   // Starfall Ore, do Ferreiro (#1703): só nas dungeons a partir da 90008
	{ "vis", { 100, 150, 200 }, 0, 1000 }, { "rara", { 200 }, 0, 1000 },          // rara: do visual do Pesadelo, quantos são o raro
	{ "eq0", { 120, 100, 70 }, 0, 1000 }, { "eq1", { 0, 80, 80 }, 0, 1000 }, { "eq2", { 0, 0, 100 }, 0, 1000 },   // a peça de cada nível, por dificuldade
	{ "carta1", { 0, 20, 20 }, 0, 1000 }, { "carta2", { 0, 0, 20 }, 0, 1000 }, { "propria", { 0, 0, 20 }, 0, 1000 },
	{ "coracao", { 2 }, 0, 99 }, { "afixo", { 6 }, 0, 6 },
	// Abismo I a X (#1828): para o Encantador; cada nível dá também os de baixo
	{ "ab_sigil", { 1, 1, 2, 2, 3, 3, 3, 3, 3, 3 }, 0, 99 }, { "ab_heart", { 0, 0, 0, 0, 0, 2, 3, 3, 3, 3 }, 0, 99 }, { "ab_crown", { 0, 0, 0, 0, 0, 0, 0, 1, 2, 3 }, 0, 99 },
	{ "ab_rara", { 300, 50, 10 }, 0, 1000 },     // Baralho (#1831): chance de cada uma das três ser rara (do IV em diante), lendária (do VIII) e proibida (só no X)
	{ "ab_achado", { 20, 20, 30, 30, 40, 50, 60, 80, 100, 120 }, 0, 1000 },   // Achados do Encantador (#1833), por nível do Abismo: só nas vitórias que dão baú
	{ "p_carta", { 0, 0, 0, 100, 200 }, 0, 1000 },   // Provações (#1832): a carta da classe, por grau
	{ "preco", { 30, 60, 160 }, 1, 9999 }, { "preco_vis", { 25, 75 }, 1, 9999 }, { "preco_mat", { 10 }, 1, 9999 }, { "preco_passe", { 40 }, 1, 9999 },
	{ "preco_vit", { 60 }, 1, 9999 }, { "oferta", { 30 }, 0, 90 },   // oferta: % de desconto nas três peças da semana
	{ "loja_eq", { 2 }, 0, 99 }, { "loja_mat", { 5 }, 0, 99 }, { "semana", { 4 }, 1, 7 }, { "semana_mat", { 5 }, 1, 99 },
	{ "p_dia", { 1 }, 0, 9 }, { "p_sem", { 4 }, 0, 50 }, { "marcas", { 1, 2, 3, 5, 8 }, 0, 99 }, { "p_vida", { 100 }, 10, 1000 },
	{ "mao", { 50 }, 0, 500 }, { "mao_vida", { 50 }, 10, 100 }, { "mao_tempo", { 150 }, 100, 300 }, { "mao_aviso", { 130 }, 100, 300 },
};
bool le_nums(const std::string& t, size_t n, int32 min, int32 max, t_nums& out) {
	out.clear();
	std::istringstream in(t);
	for (std::string s; std::getline(in, s, ',');) {
		int32 v = 0;
		if (!craft::number(s, min, max, v))
			return false;
		out.push_back(v);
	}
	return out.size() == n;
}
std::string junta(const t_nums& v) {
	std::string o;
	for (const int32 x : v)
		o += (o.empty() ? "" : ",") + std::to_string(x);
	return o;
}
std::string junta(const std::vector<uint32>& v) {
	std::string o;
	for (const uint32 x : v)
		o += (o.empty() ? "" : ",") + std::to_string(x);
	return o;
}
t_nums nums(const std::string& chave) {
	for (const s_numero& n : NUMEROS)
		if (chave == n.chave) {
			t_nums v;
			const std::string t = config_str(MODULE, ("pr_" + chave).c_str(), "");
			return !t.empty() && le_nums(t, n.padrao.size(), n.min, n.max, v) ? v : n.padrao;
		}
	return { 0 };
}
int32 um(const std::string& chave, int32 k = 0) { const t_nums v = nums(chave); return v[std::clamp<size_t>(static_cast<size_t>(std::max(0, k)), 0, v.size() - 1)]; }

// ------------------------------------------------------------------ calendário

int32 g_dia_teste = 0;
/// Dias desde 1970, na hora do servidor.
int32 dia() {
	if (g_dia_teste != 0)
		return g_dia_teste;
	time_t t = time(nullptr);
	struct tm lt = *localtime(&t);
	lt.tm_hour = 12;
	lt.tm_min = lt.tm_sec = 0;
	lt.tm_isdst = 0;
	// dias civis: a mesma conta em qualquer fuso
	const int32 m = lt.tm_mon + 1, y = lt.tm_year + 1900 - (m <= 2 ? 1 : 0), era = y / 400, yoe = y - era * 400, doy = (153 * (m + (m > 2 ? -3 : 9)) + 2) / 5 + lt.tm_mday - 1;
	return era * 146097 + yoe * 365 + yoe / 4 - yoe / 100 + doy - 719468;
}
int32 semana_de(int32 d) { return (d + 3) / 7; }     // 1970-01-01 foi quinta
int32 dia_da_semana(int32 d) { return (d + 3) % 7; }   // 0 = segunda
int32 ate_meia_noite() {
	time_t t = time(nullptr);
	const struct tm lt = *localtime(&t);
	return 86400 - lt.tm_hour * 3600 - lt.tm_min * 60 - lt.tm_sec;
}

// ------------------------------------------------------------------ o baú de cada dungeon

const s_bau_padrao* padrao_de(int32 id) {
	const auto it = std::find_if(BAUS.begin(), BAUS.end(), [id](const s_bau_padrao& b) { return b.id == id; });
	return it != BAUS.end() ? &*it : nullptr;
}
const s_prova* prova_de(int32 id) {
	const auto it = std::find_if(PROVAS.begin(), PROVAS.end(), [id](const s_prova& p) { return p.id == id; });
	return it != PROVAS.end() ? &*it : nullptr;
}
/// A carta da 4ª classe de cada Provação (#1832): Tris, Tan, Nadoyo...
uint32 prova_carta(int32 id) {
	static const std::map<int32, uint32> C = { { 91001, 300595 }, { 91002, 300597 }, { 91003, 300588 }, { 91004, 300593 }, { 91005, 300598 }, { 91006, 300599 }, { 91007, 300590 }, { 91008, 300596 }, { 91009, 300591 }, { 91010, 300587 },
		{ 91011, 300585 }, { 91012, 300586 }, { 91013, 300589 }, { 91014, 300592 }, { 91015, 300594 }, { 91016, 300600 }, { 91017, 300602 }, { 91018, 300601 } };
	const auto it = C.find(id);
	return it != C.end() ? it->second : 0;
}
int32 lugar(int32 id) { return id - 90000; }   ///< número curto da dungeon nos registros da conta
bool existe(uint32 id) { return item_db.find(id) != nullptr && !itemedit_off(id); }

/// "eq0=1,2;eq1=;eq2=3;ca0=;ca1=;vis=4;raro=5" sobre o padrão. Item que não existe fica de fora.
bool le_baus(const std::string& t, s_bau_padrao& b, std::string* erro) {
	std::istringstream in(t);
	for (std::string x; std::getline(in, x, ';');) {
		const size_t i = x.find('=');
		if (i == std::string::npos)
			return false;
		const std::string k = x.substr(0, i);
		std::vector<uint32> l;
		std::istringstream ids(x.substr(i + 1));
		for (std::string one; std::getline(ids, one, ',');) {
			int32 n = 0;
			if (!craft::number(one, 1, INT32_MAX, n) || l.size() >= 40)
				return false;
			if (!existe(static_cast<uint32>(n))) {
				if (erro != nullptr) {
					*erro = "O item " + one + " não existe neste servidor.";
					return false;
				}
				continue;
			}
			l.push_back(static_cast<uint32>(n));
		}
		if (k == "eq0" || k == "eq1" || k == "eq2")
			b.eq[k[2] - '0'] = l;
		else if (k == "ca0" || k == "ca1")
			b.cartas[k[2] - '0'] = l;
		else if (k == "vis")
			b.visuais = l;
		else if (k == "raro")
			b.raro = l.empty() ? 0 : l[0];
		else
			return false;
	}
	return true;
}
std::string texto_bau(const s_bau_padrao& b) {
	return "eq0=" + junta(b.eq[0]) + ";eq1=" + junta(b.eq[1]) + ";eq2=" + junta(b.eq[2]) + ";ca0=" + junta(b.cartas[0]) + ";ca1=" + junta(b.cartas[1]) + ";vis=" + junta(b.visuais) + ";raro=" + (b.raro != 0 ? std::to_string(b.raro) : "");
}
s_bau_padrao bau_de(const s_bau_padrao& base) {
	s_bau_padrao b = base;
	if (const std::string t = config_str(MODULE, ("pr_it_" + std::to_string(base.id)).c_str(), ""); !t.empty() && !le_baus(t, b, nullptr))
		b = base;
	const auto limpa = [](std::vector<uint32>& l) { l.erase(std::remove_if(l.begin(), l.end(), [](uint32 i) { return !existe(i); }), l.end()); };
	for (auto& l : b.eq)
		limpa(l);
	for (auto& l : b.cartas)
		limpa(l);
	limpa(b.visuais);
	if (b.raro != 0 && !existe(b.raro))
		b.raro = 0;
	return b;
}
/// Dias em que ela abre, em bits. Na estreia (#1648), as novas abrem todos os dias, a não ser que o Configurar diga outra coisa.
int32 dias_de(const s_bau_padrao& b) { return static_cast<int32>(std::clamp<int64>(config_int(MODULE, ("pr_dia_" + std::to_string(b.id)).c_str(), b.id >= ESTREIA_ID && dia() <= ESTREIA_FIM ? 127 : b.dias), 0, 127)); }
std::pair<int32, int32> limites_de(const s_bau_padrao& b) {
	t_nums v;
	const std::string t = config_str(MODULE, ("pr_lim_" + std::to_string(b.id)).c_str(), "");
	if (!t.empty() && le_nums(t, 2, 0, 99, v))
		return { v[0], v[1] };
	return { 2, b.dias == 127 ? 14 : 4 };
}

// ------------------------------------------------------------------ registros

std::string texto(const map_session_data& sd, const std::string& nome) {
	const int64 r = reference_uid(add_str(nome.c_str()), 0);
	const char* t = nome[0] == '#' ? pc_readaccountregstr(&sd, r) : pc_readregistry_str(&sd, r);
	return t != nullptr ? t : "";
}
void grava(map_session_data& sd, const std::string& nome, const std::string& v) {
	const int64 r = reference_uid(add_str(nome.c_str()), 0);
	if (nome[0] == '#')
		pc_setaccountregstr(&sd, r, v.c_str());
	else
		pc_setregistry_str(&sd, r, v.c_str());
}
/// O que a conta já fez hoje e nesta semana. O que é de outro dia, ou de outra semana, volta a zero ao ler.
struct s_conta {
	int32 coracao = 0, eq = 0, mat = 0, pego = 0, venceu = 0;   ///< venceu: máscara pelo número curto
	std::map<int32, std::pair<int32, int32>> usou;               ///< número curto -> baús de hoje, da semana
};
s_conta conta_de(const map_session_data& sd) {
	s_conta c;
	std::istringstream in(texto(sd, "#DG_S$"));
	int32 d = 0, w = 0;
	in >> d >> w >> c.coracao >> c.eq >> c.mat >> c.pego >> c.venceu;
	if (in.fail())
		return {};
	for (int32 k = 0, a = 0, b = 0; in >> k >> a >> b;)
		c.usou[k] = { a, b };
	const int32 hoje = dia();
	if (d != hoje) {
		c.coracao = 0;
		for (auto& [k, u] : c.usou)
			u.first = 0;
	}
	if (w != semana_de(hoje)) {
		c.eq = c.mat = c.pego = c.venceu = 0;
		for (auto& [k, u] : c.usou)
			u.second = 0;
	}
	return c;
}
void grava_conta(map_session_data& sd, const s_conta& c) {
	const int32 hoje = dia();
	std::string t = std::to_string(hoje) + " " + std::to_string(semana_de(hoje)) + " " + std::to_string(c.coracao) + " " + std::to_string(c.eq) + " " + std::to_string(c.mat) + " " + std::to_string(c.pego) + " " + std::to_string(c.venceu);
	for (const auto& [k, u] : c.usou)
		if (u.first != 0 || u.second != 0)
			t += " " + std::to_string(k) + " " + std::to_string(u.first) + " " + std::to_string(u.second);
	grava(sd, "#DG_S$", t);
}
/// Provação: baús de hoje e da semana, deste personagem.
std::pair<int32, int32> usou_prova(const map_session_data& sd) {
	std::istringstream in(texto(sd, "DGP_S$"));
	int32 d = 0, w = 0, a = 0, b = 0;
	in >> d >> w >> a >> b;
	if (in.fail())
		return { 0, 0 };
	return { d == dia() ? a : 0, w == semana_de(dia()) ? b : 0 };
}
std::string reg_bau(int32 id) { return prova_de(id) != nullptr ? "DGP_B$" : "#DG_B" + std::to_string(lugar(id)) + "$"; }
std::string reg_rec(int32 id) { return prova_de(id) != nullptr ? "DGP_R$" : "#DG_R" + std::to_string(lugar(id)) + "$"; }
/// Recordes em ms, 0 = nunca venceu. Dungeon: um por dificuldade e, depois, um por nível do Abismo. Provação: 5 com o bot e 5 sem.
std::vector<int64> recordes(const map_session_data& sd, int32 id) {
	std::vector<int64> v(prova_de(id) != nullptr ? GRAUS * 2 : DIFS + ABISMOS, 0);
	std::istringstream in(texto(sd, reg_rec(id)));
	for (int64& x : v)
		if (!(in >> x)) {
			x = 0;
			break;
		}
	return v;
}
using t_loot = std::vector<std::pair<uint32, int32>>;
t_loot guardado(const map_session_data& sd, int32 id) {
	t_loot l;
	std::istringstream in(texto(sd, reg_bau(id)));
	char p = 0;
	for (uint32 i = 0, n = 0; in >> i >> p >> n;)
		if (n > 0)
			l.emplace_back(i, static_cast<int32>(n));
	return l;
}
void guarda(map_session_data& sd, int32 id, const t_loot& l) {
	std::string t;
	for (const auto& [i, n] : l)
		t += (t.empty() ? "" : " ") + std::to_string(i) + "." + std::to_string(n);
	grava(sd, reg_bau(id), t);
}

// ------------------------------------------------------------------ sorteio e entrega

bool sai(int64 decimos) { return decimos > 0 && rnd_value<int64>(0, 999) < decimos; }
uint32 qualquer(const std::vector<uint32>& l) { return l[rnd_value<size_t>(0, l.size() - 1)]; }
t_loot sorteia(const map_session_data& sd, const s_bau_padrao& b, int32 dif, s_conta& c) {
	t_loot l;
	const auto poe = [&l](uint32 id, int32 n) {
		if (id == 0 || n <= 0 || !existe(id))
			return;
		const auto it = std::find_if(l.begin(), l.end(), [id](const auto& x) { return x.first == id; });
		if (it != l.end())
			it->second += n;
		else
			l.emplace_back(id, n);
	};
	poe(b.material, um("mat", dif));
	poe(DG_SEAL, um("seal", dif));
	if (b.id >= 90008)
		poe(FER_ESTRELA, um("estrela", dif));
	if (dif == 2 && c.coracao < um("coracao")) {
		++c.coracao;
		poe(DG_CORACAO, 1);
	}
	int32 total = 0;
	for (const s_uso& u : USOS)
		total += u.dif <= dif && existe(u.item) ? u.peso : 0;
	for (int32 k = 0; k < um("uso", dif) && total > 0; ++k) {
		int32 r = rnd_value(0, total - 1);
		for (const s_uso& u : USOS)
			if (u.dif <= dif && existe(u.item) && (r -= u.peso) < 0) {
				poe(u.item == 59901 ? 59901 + rnd_value(0, 5) : u.item, u.n);   // o Selo é de uma das seis partes
				break;
			}
	}
	const int64 mais = 100 + std::clamp(efeitos_de(sd).bau, 0, 400);   // Frostbloom Parfait
	// Uma peça no máximo: a chance de cada nível é a dela, e um nível sem peça não passa a vez.
	int64 r = rnd_value<int64>(0, 999);
	for (int32 t = 2; t >= 0; --t) {
		const int64 p = um("eq" + std::to_string(t), dif) * mais / 100;
		if (r < p) {
			if (!b.eq[t].empty())
				poe(qualquer(b.eq[t]), 1);
			break;
		}
		r -= p;
	}
	if (sai(um("vis", dif) * mais / 100)) {
		if (dif == 2 && b.raro != 0 && sai(um("rara")))
			poe(b.raro, 1);
		else if (!b.visuais.empty()) {
			std::vector<uint32> falta;   // primeiro os que o Armário não tem
			std::copy_if(b.visuais.begin(), b.visuais.end(), std::back_inserter(falta), [&sd](uint32 i) { return !armario_tem(sd, i); });
			poe(qualquer(falta.empty() ? b.visuais : falta), 1);
		}
	}
	for (int32 t = 0; t < 2; ++t)
		if (!b.cartas[t].empty() && sai(um("carta" + std::to_string(t + 1), dif)))
			poe(qualquer(b.cartas[t]), 1);
	if (sai(um("propria", dif)))
		poe(b.carta, 1);
	return l;
}
/// 0 comum, 1 bom, 2 raro: o brilho do cartão na tela.
int32 brilho(const s_bau_padrao* b, uint32 id) {
	if (b == nullptr)   // Provação: a Marca é o prêmio
		return std::any_of(PROVAS.begin(), PROVAS.end(), [id](const s_prova& p) { return prova_carta(p.id) == id; }) ? 2 : std::any_of(PROVAS.begin(), PROVAS.end(), [id](const s_prova& p) { return p.marca == id; }) ? 1 : 0;
	const auto tem = [id](const std::vector<uint32>& l) { return std::find(l.begin(), l.end(), id) != l.end(); };
	if (id == b->carta || id == b->raro || tem(b->eq[2]) || tem(b->cartas[0]) || tem(b->cartas[1]))
		return 2;
	if (id == ABISMO_CROWN || std::find(std::begin(ARCANOS), std::end(ARCANOS), id) != std::end(ARCANOS) || std::find(std::begin(ARCANOS_INV), std::end(ARCANOS_INV), id) != std::end(ARCANOS_INV))
		return 2;
	return id == DG_CORACAO || id == ABISMO_SIGIL || id == ABISMO_HEART || tem(b->eq[0]) || tem(b->eq[1]) || tem(b->visuais) ? 1 : 0;
}
bool da(map_session_data& sd, uint32 id, int32 n, bool afixos, bool& reg) {
	const std::shared_ptr<item_data> d = item_db.find(id);
	if (d == nullptr || !craft::fits(&sd, { { id, n } }, 0))
		return false;
	item it = {};
	it.nameid = id;
	it.identify = 1;
	if (afixos && (d->type == IT_WEAPON || d->type == IT_ARMOR))
		caixas_afixos(it, um("afixo"));
	const origin_scope scope("dungeon", 0);
	const bool junto = itemdb_isstackable2(d.get());
	for (int32 k = 0; k < (junto ? 1 : n); ++k) {
		if (pc_additem(&sd, &it, junto ? n : 1, LOG_TYPE_PICKDROP_PLAYER) != ADDITEM_SUCCESS)
			return k > 0;
		affix_seen(&sd, it, true);   // histórico das Proteções (#1885); sem afixo, não anota
	}
	reg = (d->equip & EQP_COSTUME) != 0 && armario_registra(sd, id);   // só visual: peça comum segue o "registrar sozinho" do jogador
	return true;
}
std::string abre_bau(map_session_data& sd, int32 id) {
	const s_bau_padrao* p = padrao_de(id);
	t_loot l = guardado(sd, id), resta;
	if (l.empty())
		return "err|Não há baú guardado aqui.";
	const s_bau_padrao b = p != nullptr ? bau_de(*p) : s_bau_padrao{};
	std::string it;
	for (const auto& [i, n] : l) {
		bool reg = false;
		if (!da(sd, i, n, true, reg)) {
			if (item_db.find(i) != nullptr)
				resta.emplace_back(i, n);
			continue;
		}
		it += (it.empty() ? "[" : ",[") + std::to_string(i) + "," + std::to_string(n) + "," + std::to_string(brilho(p != nullptr ? &b : nullptr, i)) + (reg ? ",\"reg\"]" : "]");
	}
	guarda(sd, id, resta);
	if (it.empty())
		return "err|Sem espaço ou peso livre na mochila. O baú continua guardado.";
	return "ok|{\"it\":[" + it + "],\"cheio\":" + (resta.empty() ? "0" : "1") + "}";
}

// ------------------------------------------------------------------ loja e baú da semana

/// O maior nível já vencido nesta dungeon (-1 = nenhum).
int32 vencida(const map_session_data& sd, int32 id) {
	const auto r = recordes(sd, id);
	for (int32 k = DIFS - 1; k >= 0; --k)
		if (r[k] > 0)
			return k;
	return -1;
}
enum e_tipo { T_NADA, T_EQ, T_VIS, T_RARO, T_MAT, T_VITRINE, T_UTIL };
struct s_oferta { e_tipo tipo = T_NADA; int32 id = 0, nivel = 0; };   ///< id: a dungeon, ou a linha em UTEIS
/// A vitrine muda toda segunda: cinco visuais que só a loja tem, em roda.
std::vector<uint32> vitrine() {
	std::vector<uint32> v;
	constexpr int32 n = static_cast<int32>(std::size(VITRINE));
	for (int32 i = 0; i < 5; ++i)
		if (const uint32 id = VITRINE[(semana_de(dia()) * 5 + i) % n]; existe(id))
			v.push_back(id);
	return v;
}
/// Três peças com desconto na semana, as mesmas para todos.
std::vector<uint32> em_oferta() {
	std::vector<uint32> todas, v;
	for (const s_bau_padrao& p : BAUS) {
		const s_bau_padrao b = bau_de(p);
		for (const auto& l : b.eq)
			todas.insert(todas.end(), l.begin(), l.end());
	}
	uint32 x = static_cast<uint32>(semana_de(dia())) * 2654435761u;
	while (v.size() < 3 && v.size() < todas.size()) {
		x = x * 1664525u + 1013904223u;
		if (const uint32 id = todas[(x >> 8) % todas.size()]; std::find(v.begin(), v.end(), id) == v.end())
			v.push_back(id);
	}
	return v;
}
/// Quantas compras de cada útil nesta semana ("#DG_U$": semana e um número por linha de UTEIS).
std::vector<int32> uteis_de(const map_session_data& sd) {
	std::vector<int32> v(std::size(UTEIS), 0);
	std::istringstream in(texto(sd, "#DG_U$"));
	int32 w = 0;
	if (in >> w && w == semana_de(dia()))
		for (int32& x : v)
			if (!(in >> x)) {
				x = 0;
				break;
			}
	return v;
}
int32 preco_util(size_t k) { return UTEIS[k].item == DG_PASSE ? um("preco_passe") : UTEIS[k].preco; }
s_oferta oferta_de(uint32 item) {
	for (size_t k = 0; k < std::size(UTEIS); ++k)
		if (item == UTEIS[k].item)
			return { T_UTIL, static_cast<int32>(k), 0 };
	if (const auto v = vitrine(); std::find(v.begin(), v.end(), item) != v.end())
		return { T_VITRINE, 0, 0 };
	for (const s_bau_padrao& p : BAUS) {
		const s_bau_padrao b = bau_de(p);
		if (item == b.material)
			return { T_MAT, b.id, 0 };
		for (int32 t = 0; t < DIFS; ++t)
			if (std::find(b.eq[t].begin(), b.eq[t].end(), item) != b.eq[t].end())
				return { T_EQ, b.id, t };
		if (std::find(b.visuais.begin(), b.visuais.end(), item) != b.visuais.end())
			return { T_VIS, b.id, 0 };
		if (item == b.raro)
			return { T_RARO, b.id, 2 };
	}
	return {};
}
std::map<uint32, std::pair<std::string, std::string>> g_last;   ///< pedido repetido com a mesma senha não gasta de novo

std::string compra(map_session_data& sd, uint32 item) {
	const s_oferta o = oferta_de(item);
	if (o.tipo == T_NADA || !existe(item))
		return "err|A loja não tem isso.";
	if ((o.tipo == T_EQ || o.tipo == T_RARO) && vencida(sd, o.id) < o.nivel)
		return "err|Vença essa dungeon nesta dificuldade primeiro.";
	s_conta c = conta_de(sd);
	if (o.tipo == T_EQ && c.eq >= um("loja_eq"))
		return "err|Você já comprou o equipamento desta semana.";
	if (o.tipo == T_MAT && c.mat >= um("loja_mat"))
		return "err|Você já comprou os materiais desta semana.";
	auto ut = uteis_de(sd);
	if (o.tipo == T_UTIL && ut[o.id] >= UTEIS[o.id].semana)
		return "err|O limite desta semana para este item acabou.";
	const int32 n = o.tipo == T_UTIL ? UTEIS[o.id].n : 1;
	if (!craft::fits(&sd, { { item, n } }, 0))
		return "err|Sem espaço ou peso livre na mochila. Nada foi gasto.";
	int32 preco = o.tipo == T_EQ ? um("preco", o.nivel) : o.tipo == T_VIS ? um("preco_vis") : o.tipo == T_RARO ? um("preco_vis", 1) : o.tipo == T_MAT ? um("preco_mat") : o.tipo == T_VITRINE ? um("preco_vit") : preco_util(o.id);
	if (const auto of = em_oferta(); o.tipo == T_EQ && std::find(of.begin(), of.end(), item) != of.end())
		preco = std::max(1, preco * (100 - um("oferta")) / 100);
	if (std::string why; !craft::spend(&sd, { { DG_SEAL, preco } }, SRC_BAG_FIRST, MODULE, why))
		return "err|" + why;
	c.eq += o.tipo == T_EQ ? 1 : 0;
	c.mat += o.tipo == T_MAT ? 1 : 0;
	grava_conta(sd, c);
	if (o.tipo == T_UTIL) {
		++ut[o.id];
		std::string t = std::to_string(semana_de(dia()));
		for (const int32 x : ut)
			t += " " + std::to_string(x);
		grava(sd, "#DG_U$", t);
	}
	bool reg = false;
	da(sd, item, n, false, reg);
	return "ok|{\"item\":" + std::to_string(item) + ",\"n\":" + std::to_string(n) + ",\"reg\":" + (reg ? "1" : "0") + "}";
}
std::string semana(map_session_data& sd, uint32 item) {
	s_conta c = conta_de(sd);
	if (c.pego != 0)
		return "err|O baú desta semana já foi escolhido. O próximo abre na segunda.";
	if (__builtin_popcount(static_cast<uint32>(c.venceu)) < um("semana"))
		return "err|Vença " + std::to_string(um("semana")) + " dungeons diferentes nesta semana.";
	const s_oferta o = oferta_de(item);
	if (o.tipo != T_EQ && o.tipo != T_VIS && o.tipo != T_MAT)
		return "err|Isso não está no baú da semana.";
	if (o.tipo == T_EQ && vencida(sd, o.id) < o.nivel)
		return "err|Vença essa dungeon nesta dificuldade primeiro.";
	const int32 n = o.tipo == T_MAT ? um("semana_mat") : 1;
	if (!craft::fits(&sd, { { item, n }, { DG_PASSE, 1 } }, 0))
		return "err|Sem espaço ou peso livre na mochila.";
	c.pego = 1;
	grava_conta(sd, c);
	bool reg = false, nada = false;
	da(sd, item, n, true, reg);
	da(sd, DG_PASSE, 1, false, nada);
	return "ok|{\"item\":" + std::to_string(item) + ",\"n\":" + std::to_string(n) + "}";
}

// ------------------------------------------------------------------ respostas

template <class T> std::string lista(const std::vector<T>& v) {
	std::string o;
	for (const T x : v)
		o += (o.empty() ? "" : ",") + std::to_string(x);
	return "[" + o + "]";
}
std::string json_bau(const s_bau_padrao& b) {
	return "{\"mat\":" + std::to_string(b.material) + ",\"carta\":" + std::to_string(b.carta) + ",\"eq\":[" + lista(b.eq[0]) + "," + lista(b.eq[1]) + "," + lista(b.eq[2]) + "],\"ca\":[" + lista(b.cartas[0]) + "," + lista(b.cartas[1])
		+ "],\"vis\":" + lista(b.visuais) + ",\"raro\":" + std::to_string(b.raro) + "}";
}
std::string par(int32 a, int32 b) { return "[" + std::to_string(a) + "," + std::to_string(b) + "]"; }
std::string json_nums(bool padrao) {
	std::string o;
	for (const s_numero& n : NUMEROS)
		o += (o.empty() ? "\"" : ",\"") + std::string(n.chave) + "\":[" + junta(padrao ? n.padrao : nums(n.chave)) + "]";
	return "{" + o + "}";
}
std::string baralho_json(const map_session_data& sd);
std::string premios(map_session_data& sd) {
	const s_conta c = conta_de(sd);
	const int32 hoje = dia(), wd = dia_da_semana(hoje);
	std::string d, p, v, arm, uso, tem;
	t_stock stock;
	stock[DG_SEAL];
	stock[DG_PASSE];
	for (const s_bau_padrao& q : BAUS) {
		const s_bau_padrao b = bau_de(q);
		const auto u = c.usou.count(lugar(b.id)) != 0 ? c.usou.at(lugar(b.id)) : std::pair<int32, int32>{ 0, 0 };
		const auto lim = limites_de(q);
		d += (d.empty() ? "[" : ",[") + std::to_string(b.id) + "," + std::to_string(dias_de(q)) + "," + par(u.first, lim.first) + "," + par(u.second, lim.second) + "," + lista(recordes(sd, b.id)) + "," + (guardado(sd, b.id).empty() ? "0" : "1")
			+ "," + json_bau(b) + "]";
		if ((c.venceu >> lugar(b.id)) & 1)
			v += (v.empty() ? "" : ",") + std::to_string(b.id);
		std::vector<uint32> vis = b.visuais;
		if (b.raro != 0)
			vis.push_back(b.raro);
		for (const uint32 i : vis)
			if (armario_tem(sd, i))
				arm += (arm.empty() ? "" : ",") + std::to_string(i);
		for (const auto& l : b.eq)
			for (const uint32 i : l)
				stock[i];
		for (const auto& l : b.cartas)
			for (const uint32 i : l)
				stock[i];
		stock[b.carta];
		stock[b.material];
	}
	for (const s_prova& x : PROVAS)
		stock[x.marca];
	read_stock(&sd, stock, true);
	for (const item& it : sd.inventory.u.items_inventory)   // o vestido também é seu
		if (it.nameid != 0 && it.equip != 0 && stock.count(it.nameid) != 0)
			++stock[it.nameid].bag;
	for (const auto& [i, s] : stock)
		if (const int64 n = s.bag + s.kafra(); n > 0 && i != DG_SEAL && i != DG_PASSE)
			tem += (tem.empty() ? "\"" : ",\"") + std::to_string(i) + "\":" + std::to_string(n);
	for (const s_uso& u : USOS)
		if (existe(u.item))
			uso += (uso.empty() ? "[" : ",[") + std::to_string(u.item) + "," + std::to_string(u.n) + "," + std::to_string(u.peso) + "," + std::to_string(u.dif) + "]";
	for (const s_prova& x : PROVAS) {
		const bool eu = dungeon_classe(sd, x.classe);
		const auto u = eu ? usou_prova(sd) : std::pair<int32, int32>{ 0, 0 };
		const auto r = eu ? recordes(sd, x.id) : std::vector<int64>(GRAUS * 2, 0);
		std::string pecas;
		for (const auto& [i, n] : x.pecas)
			if (existe(i))
				pecas += (pecas.empty() ? "" : ",") + par(static_cast<int32>(i), n);
		p += (p.empty() ? "[" : ",[") + std::to_string(x.id) + ",\"" + x.classe + "\"," + std::to_string(x.marca) + "," + par(u.first, um("p_dia")) + "," + par(u.second, um("p_sem")) + "," + std::to_string(eu ? premio_grau(sd) : 0) + ","
			+ lista(std::vector<int64>(r.begin(), r.begin() + GRAUS)) + "," + lista(std::vector<int64>(r.begin() + GRAUS, r.end())) + "," + (eu ? "1" : "0") + "," + (eu && !guardado(sd, x.id).empty() ? "1" : "0") + ",[" + pecas + "]," + std::to_string(prova_carta(x.id)) + "]";
	}
	const auto vit = vitrine();
	for (const uint32 i : vit)
		if (armario_tem(sd, i))
			arm += (arm.empty() ? "" : ",") + std::to_string(i);
	std::string ut;
	const auto comprou = uteis_de(sd);
	for (size_t k = 0; k < std::size(UTEIS); ++k)
		if (existe(UTEIS[k].item))
			ut += (ut.empty() ? "[" : ",[") + std::to_string(UTEIS[k].item) + "," + std::to_string(UTEIS[k].n) + "," + std::to_string(preco_util(k)) + "," + std::to_string(UTEIS[k].semana) + "," + std::to_string(comprou[k]) + "]";
	const auto quanto = [&stock](uint32 i) { return std::to_string(stock[i].bag + stock[i].kafra()); };
	return "ok|{\"hoje\":" + std::to_string(wd) + ",\"vira\":" + std::to_string(ate_meia_noite()) + ",\"seg\":" + std::to_string(ate_meia_noite() + (6 - wd) * 86400) + ",\"gm\":" + (pc_get_group_level(&sd) >= GM ? "1" : "0") + ",\"c\":" + json_nums(false)
		+ ",\"seals\":" + quanto(DG_SEAL) + ",\"passes\":" + quanto(DG_PASSE) + ",\"coracao\":" + par(c.coracao, um("coracao")) + ",\"d\":[" + d + "],\"uso\":[" + uso + "],\"p\":[" + p + "],\"sem\":{\"v\":[" + v + "],\"n\":" + std::to_string(um("semana"))
		+ ",\"pego\":" + std::to_string(c.pego) + "},\"loja\":{\"eq\":" + std::to_string(c.eq) + ",\"mat\":" + std::to_string(c.mat) + "},\"vit\":" + lista(vit) + ",\"of\":" + lista(em_oferta()) + ",\"ut\":[" + ut + "],\"bar\":" + baralho_json(sd) + ",\"arm\":[" + arm + "],\"tem\":{" + tem + "}}";
}
std::string pcfg() {
	std::string l, d, it, pad;
	for (const s_numero& n : NUMEROS)
		l += (l.empty() ? "\"" : ",\"") + std::string(n.chave) + "\":" + par(n.min, n.max);
	for (const s_bau_padrao& b : BAUS) {
		const auto lim = limites_de(b);
		d += (d.empty() ? "[" : ",[") + std::to_string(b.id) + "," + std::to_string(dias_de(b)) + "," + std::to_string(lim.first) + "," + std::to_string(lim.second) + "," + std::to_string(b.dias) + "]";
		it += (it.empty() ? "\"" : ",\"") + std::to_string(b.id) + "\":" + json_bau(bau_de(b));
		pad += (pad.empty() ? "\"" : ",\"") + std::to_string(b.id) + "\":" + json_bau(b);
	}
	std::string vi;
	for (const s_prova& p : PROVAS)
		vi += (vi.empty() ? "[" : ",[") + std::to_string(p.id) + ",\"" + p.classe + "\"," + std::to_string(premio_vida(p.id)) + "]";
	return "ok|{\"c\":" + json_nums(false) + ",\"p\":" + json_nums(true) + ",\"v\":[" + vi + "],\"l\":{" + l + "},\"d\":[" + d + "],\"it\":{" + it + "},\"ip\":{" + pad + "}}";
}
std::string pcfgset(const map_session_data& sd, const std::string& resto) {
	const std::string by = "gm:" + std::to_string(sd.status.char_id);
	std::vector<std::pair<std::string, std::string>> muda;
	// it_<id> tem ';' e '=' dentro do valor: vem sozinho no pedido
	const size_t ini = resto.find_first_not_of(' ');
	const std::string t = ini == std::string::npos ? "" : resto.substr(ini);
	if (t.compare(0, 3, "it_") == 0) {
		const size_t i = t.find('=');
		int32 id = 0;
		if (i == std::string::npos || !craft::number(t.substr(3, i - 3), 1, 99999, id) || padrao_de(id) == nullptr)
			return "err|Pedido inválido.";
		const std::string v = t.substr(i + 1);
		if (!v.empty()) {
			s_bau_padrao b = *padrao_de(id);
			std::string erro;
			if (!le_baus(v, b, &erro))
				return "err|" + (erro.empty() ? std::string("Pedido inválido.") : erro);
			muda.emplace_back("pr_" + t.substr(0, i), texto_bau(b) == texto_bau(*padrao_de(id)) ? "" : texto_bau(b));
		} else
			muda.emplace_back("pr_" + t.substr(0, i), "");
	} else {
		std::istringstream in(t);
		for (std::string x; std::getline(in, x, ';');) {
			const size_t i = x.find('=');
			if (i == std::string::npos)
				return "err|Pedido inválido.";
			const std::string k = x.substr(0, i), v = x.substr(i + 1);
			t_nums n;
			int32 id = 0;
			if (const auto a = std::find_if(NUMEROS.begin(), NUMEROS.end(), [&k](const s_numero& q) { return k == q.chave; }); a != NUMEROS.end()) {
				if (!le_nums(v, a->padrao.size(), a->min, a->max, n))
					return "err|Fora do limite: " + k + " vai de " + std::to_string(a->min) + " a " + std::to_string(a->max) + ".";
			} else if (k.compare(0, 5, "vida_") == 0 && craft::number(k.substr(5), 1, 99999, id) && prova_de(id) != nullptr) {
				if (!le_nums(v, 1, 10, 1000, n))
					return "err|A vida de uma Provação vai de 10% a 1000%.";
			} else if ((k.compare(0, 4, "dia_") == 0 || k.compare(0, 4, "lim_") == 0) && craft::number(k.substr(4), 1, 99999, id) && padrao_de(id) != nullptr) {
				if (!le_nums(v, k[0] == 'd' ? 1 : 2, 0, k[0] == 'd' ? 127 : 99, n))
					return "err|Número inválido em " + k + ".";
			} else
				return "err|Ajuste desconhecido: " + k + ".";
			muda.emplace_back("pr_" + k, junta(n));
		}
	}
	for (const auto& [k, v] : muda) {
		const bool num = k.compare(0, 7, "pr_dia_") == 0 || k.compare(0, 8, "pr_vida_") == 0;
		if (!(num ? set_config_int(MODULE, k.c_str(), std::atoi(v.c_str()), by.c_str()) : set_config_str(MODULE, k.c_str(), v, by.c_str())))
			return "err|O banco não gravou; veja o log do servidor.";
	}
	banco_changed();
	return "ok|1";
}

}  // namespace

int32 premio_cfg(const char* chave, int32 k) { return um(chave, k); }
int32 premio_vida(int32 id) { return static_cast<int32>(std::clamp<int64>(config_int(MODULE, ("pr_vida_" + std::to_string(id)).c_str(), 100), 10, 1000)); }
void premio_dia_teste(int32 d) { g_dia_teste = d; }
int32 premio_hoje() { return dia(); }
std::string premio_sorteio(const map_session_data& sd, int32 id, int32 dif) {
	const s_bau_padrao* p = padrao_de(id);
	s_conta c;
	std::string o;
	if (p != nullptr)
		for (const auto& [i, n] : sorteia(sd, bau_de(*p), dif, c))
			o += (o.empty() ? "" : " ") + std::to_string(i) + "." + std::to_string(n);
	return o;
}

std::string premio_fechada(int32 id) {
	static const char* NOMES[] = { "segunda", "terça", "quarta", "quinta", "sexta", "sábado", "domingo" };
	const s_bau_padrao* p = padrao_de(id);
	const int32 wd = dia_da_semana(dia()), mask = p != nullptr ? dias_de(*p) : 127;
	if ((mask >> wd) & 1)
		return "";
	for (int32 k = 1; k < 7; ++k)
		if ((mask >> ((wd + k) % 7)) & 1)
			return k == 1 ? "Abre amanhã." : "Abre " + std::string(NOMES[(wd + k) % 7]) + ".";
	return "Está fechada em todos os dias.";
}
bool premio_passe(map_session_data& sd) {
	std::string why;
	return craft::spend(&sd, { { DG_PASSE, 1 } }, SRC_BAG_FIRST, MODULE, why);
}
int32 premio_grau(const map_session_data& sd) { return static_cast<int32>(std::clamp<int64>(pc_readregistry(&sd, reference_uid(add_str("DGP_G"), 0)), 0, GRAUS)); }

int32 premio_abismo(const map_session_data& sd) { return static_cast<int32>(std::clamp<int64>(pc_readaccountreg(&sd, reference_uid(add_str("#DG_ABISMO"), 0)), 0, ABISMOS)); }
bool premio_pesadelo(const map_session_data& sd, int32 id) { return vencida(sd, id) >= 2; }

namespace {
constexpr int32 N_ARCANOS = static_cast<int32>(std::size(ARCANOS));
static_assert(std::size(ARCANOS) == std::size(ARCANOS_INV));
int64 conta_reg(const map_session_data& sd, const char* k) { return pc_readaccountreg(&sd, reference_uid(add_str(k), 0)); }
void conta_poe(map_session_data& sd, const char* k, int64 v) { pc_setaccountreg(&sd, reference_uid(add_str(k), 0), v); }
int32 sorteia_arcano(map_session_data& sd) {
	const int32 era = static_cast<int32>(conta_reg(sd, "#DG_ARC")), tem = premio_arcanos(sd) & (premio_abismo(sd) >= 5 ? premio_arcanos(sd, true) : ~0);
	std::vector<int32> l;
	for (int32 i = 1; i <= N_ARCANOS; ++i)
		if (i != era && ((tem >> (i - 1)) & 1) == 0)
			l.push_back(i);
	for (int32 i = 1; l.empty() && i <= N_ARCANOS; ++i)   // ganhou todos (ou só falta o que acabou de sair): qualquer outro
		if (i != era)
			l.push_back(i);
	const int32 novo = l[rnd_value<size_t>(0, l.size() - 1)];
	conta_poe(sd, "#DG_ARC", novo);
	return novo;
}
}  // namespace
int32 premio_arcanos(const map_session_data& sd, bool invertidas) { return static_cast<int32>(conta_reg(sd, invertidas ? "#DG_ARCI" : "#DG_ARCM")); }
int32 premio_arcano(map_session_data& sd) {
	const int32 a = static_cast<int32>(conta_reg(sd, "#DG_ARC"));
	return a >= 1 && a <= N_ARCANOS ? a : sorteia_arcano(sd);
}
bool premio_pode_virar(const map_session_data& sd) { return conta_reg(sd, "#DG_ARCD") != dia(); }
std::string premio_virar(map_session_data& sd) {
	if (!premio_pode_virar(sd))
		return "err|Você já trocou o Arcano hoje. Dá para trocar de novo depois da meia-noite, ou vencer com este.";
	conta_poe(sd, "#DG_ARCD", dia());
	return "ok|" + std::to_string(sorteia_arcano(sd));
}

// ------------------------------------------------------------------ Baralho do Abismo (#1831)

namespace {
constexpr size_t N_BARALHO = std::size(BARALHO), BARALHO_FILA = 8;   // vitórias esperando escolha (o registro tem 254 letras)
/// As que a conta já pegou, em hexadecimal: quatro posições do BARALHO por letra.
std::vector<bool> baralho_tem(const map_session_data& sd) {
	std::vector<bool> v(N_BARALHO, false);
	const std::string t = texto(sd, "#DG_BARM$");
	for (size_t i = 0; i < N_BARALHO && i / 4 < t.size(); ++i) {
		const char c = t[i / 4];
		v[i] = ((c >= 'a' ? c - 'a' + 10 : c >= '0' ? c - '0' : 0) >> (i % 4)) & 1;
	}
	return v;
}
void baralho_marca(map_session_data& sd, size_t k) {
	auto v = baralho_tem(sd);
	v[k] = true;
	std::string t;
	for (size_t i = 0; i < N_BARALHO; i += 4) {
		int32 n = 0;
		for (size_t j = i; j < std::min(N_BARALHO, i + 4); ++j)
			n |= v[j] ? 1 << (j - i) : 0;
		t += "0123456789abcdef"[n];
	}
	grava(sd, "#DG_BARM$", t);
}
/// As vitórias que ainda esperam escolha: três posições do BARALHO em cada.
std::vector<std::array<int32, 3>> baralho_fila(const map_session_data& sd) {
	std::vector<std::array<int32, 3>> v;
	std::istringstream in(texto(sd, "#DG_BAR$"));
	for (std::array<int32, 3> a{}; in >> a[0] >> a[1] >> a[2];)
		if (std::all_of(a.begin(), a.end(), [](int32 i) { return i >= 0 && i < static_cast<int32>(N_BARALHO); }))
			v.push_back(a);
	return v;
}
void baralho_grava(map_session_data& sd, const std::vector<std::array<int32, 3>>& v) {
	std::string t;
	for (const auto& a : v)
		for (const int32 i : a)
			t += (t.empty() ? "" : " ") + std::to_string(i);
	grava(sd, "#DG_BAR$", t);
}
/// Três cartas diferentes. Uma que a conta já pegou só volta quando acabam as novas. A proibida só sai no próprio sorteio: nunca entra no lugar de outra que acabou.
bool baralho_sorteia(const map_session_data& sd, int32 abismo, std::array<int32, 3>& out) {
	const auto tem = baralho_tem(sd);
	std::set<int32> usadas;
	for (const auto& a : baralho_fila(sd))   // não oferece de novo o que já está na mesa
		usadas.insert(a.begin(), a.end());
	const int32 teto = abismo >= 8 ? 3 : abismo >= 4 ? 2 : 1, proibida = abismo >= 10 ? um("ab_rara", 2) : 0;
	for (int32& x : out) {
		const int32 dado = rnd_value<int32>(0, 999);
		const int32 lend = proibida + (teto >= 3 ? um("ab_rara", 1) : 0), rara = lend + (teto >= 2 ? um("ab_rara") : 0);
		const int32 r = dado < proibida ? 4 : dado < lend ? 3 : dado < rara ? 2 : 1;
		std::vector<int32> l;
		const auto junta = [&](int32 rar, bool repete) {
			for (size_t i = 0; i < N_BARALHO; ++i)
				if (BARALHO[i].raridade == rar && (repete || !tem[i]) && usadas.count(static_cast<int32>(i)) == 0 && existe(BARALHO[i].item))
					l.push_back(static_cast<int32>(i));
		};
		if (r == 4)
			junta(4, false);
		for (const bool repete : { false, true })
			for (int32 k = 0; k < teto && l.empty(); ++k)   // a raridade sorteada; se acabou, as outras que este nível abre
				junta((std::min(r, teto) - 1 + teto - k) % teto + 1, repete);
		if (l.empty())
			return false;
		x = l[rnd_value<size_t>(0, l.size() - 1)];
		usadas.insert(x);
	}
	return true;
}
std::string baralho_json(const map_session_data& sd) {
	const auto tem = baralho_tem(sd);
	std::string f, q;
	for (const auto& a : baralho_fila(sd)) {
		f += f.empty() ? "[" : ",[";
		for (size_t k = 0; k < 3; ++k)
			f += (k > 0 ? "," : "") + par(static_cast<int32>(BARALHO[a[k]].item), BARALHO[a[k]].raridade);
		f += "]";
	}
	for (int32 r = 1; r <= 4; ++r) {
		int32 n = 0, todas = 0;
		for (size_t i = 0; i < N_BARALHO; ++i)
			if (BARALHO[i].raridade == r) {
				++todas;
				n += tem[i] ? 1 : 0;
			}
		q += (q.empty() ? "" : ",") + par(n, todas);
	}
	return "{\"f\":[" + f + "],\"q\":[" + q + "]}";
}
/// Escolhe uma das três da primeira vitória da fila. As outras duas voltam ao baralho.
std::string baralho_escolhe(map_session_data& sd, uint32 item) {
	auto f = baralho_fila(sd);
	if (f.empty())
		return "err|Não há carta para escolher.";
	const auto a = std::find_if(f[0].begin(), f[0].end(), [item](int32 i) { return BARALHO[i].item == item; });
	if (a == f[0].end())
		return "err|Essa carta não está na mesa.";
	const int32 k = *a;
	bool reg = false;
	if (!da(sd, item, 1, false, reg))
		return "err|Sem espaço ou peso livre na mochila. As cartas continuam na mesa.";
	f.erase(f.begin());
	baralho_grava(sd, f);
	baralho_marca(sd, static_cast<size_t>(k));
	return "ok|{\"item\":" + std::to_string(item) + ",\"n\":1,\"bar\":" + baralho_json(sd) + "}";
}
}  // namespace

std::string premio_venceu(map_session_data& sd, int32 id, int32 dif, bool prova, bool mao, int64 ms, int32 arcano) {
	const int32 abismo = !prova && dif > 10 ? std::min(ABISMOS, dif - 10) : 0;
	if (abismo != 0) {
		dif = 2;
		if (abismo > premio_abismo(sd))
			pc_setaccountreg(&sd, reference_uid(add_str("#DG_ABISMO"), 0), abismo);
	}
	auto rec = recordes(sd, id);
	const size_t k = static_cast<size_t>(abismo != 0 ? DIFS + abismo - 1 : dif + (prova && mao ? GRAUS : 0));
	const int64 antes = k < rec.size() ? rec[k] : 0;
	const bool novo = k < rec.size() && (antes == 0 || ms < antes);
	if (novo) {
		rec[k] = std::max<int64>(1, ms);
		std::string t;
		for (const int64 x : rec)
			t += (t.empty() ? "" : " ") + std::to_string(x);
		grava(sd, reg_rec(id), t);
	}
	bool bau = false, cartas = false;
	uint32 achado = 0;
	t_loot l = guardado(sd, id);
	if (l.size() >= 12) {   // o registro tem tamanho certo: entrega o que couber antes de guardar outro
		abre_bau(sd, id);
		l = guardado(sd, id);
	}
	if (prova) {
		const s_prova* p = prova_de(id);
		if (dif >= premio_grau(sd))
			pc_setregistry(&sd, reference_uid(add_str("DGP_G"), 0), std::min(GRAUS, dif + 1));
		auto u = usou_prova(sd);
		if (p != nullptr && u.first < um("p_dia") && u.second < um("p_sem") && l.size() < 12) {
			bau = true;
			const int32 n = um("marcas", dif), dado = mao ? (n * (100 + um("mao")) + 99) / 100 : n;
			l.emplace_back(p->marca, dado);
			l.emplace_back(DG_SEAL, 1);
			l.emplace_back(607, 5);
			if (const uint32 carta = prova_carta(id); carta != 0 && existe(carta) && sai(um("p_carta", dif)))
				l.emplace_back(carta, 1);
			grava(sd, "DGP_S$", std::to_string(dia()) + " " + std::to_string(semana_de(dia())) + " " + std::to_string(u.first + 1) + " " + std::to_string(u.second + 1));
		}
	} else if (const s_bau_padrao* p = padrao_de(id); p != nullptr) {
		s_conta c = conta_de(sd);
		auto& u = c.usou[lugar(id)];
		const auto lim = limites_de(*p);
		c.venceu |= 1 << lugar(id);
		if (u.first < lim.first && u.second < lim.second && l.size() < 12) {
			bau = true;
			++u.first;
			++u.second;
			for (const auto& x : sorteia(sd, bau_de(*p), dif, c))
				l.push_back(x);
			if (abismo != 0)
				for (const auto& [item, chave] : { std::pair<uint32, const char*>{ ABISMO_SIGIL, "ab_sigil" }, { ABISMO_HEART, "ab_heart" }, { ABISMO_CROWN, "ab_crown" } })
					if (const int32 n = um(chave, abismo - 1); n > 0 && existe(item))
						l.emplace_back(item, n);
			if (abismo != 0 && arcano >= 1 && arcano <= N_ARCANOS) {   // quem vence fica com a carta, e sai outra
				const bool inv = abismo >= 6;
				if (const uint32 carta = (inv ? ARCANOS_INV : ARCANOS)[arcano - 1]; existe(carta))
					l.emplace_back(carta, 1);
				conta_poe(sd, inv ? "#DG_ARCI" : "#DG_ARCM", premio_arcanos(sd, inv) | 1 << (arcano - 1));
				if (premio_arcano(sd) == arcano)
					sorteia_arcano(sd);
			}
			if (abismo != 0 && sai(um("ab_achado", abismo - 1)))
				achado = encantador_achado(sd, abismo >= ENC_ACHADO_ARMA);
			if (std::array<int32, 3> tres{}; abismo != 0)   // três cartas na mesa, para escolher uma
				if (auto f = baralho_fila(sd); f.size() < BARALHO_FILA && baralho_sorteia(sd, abismo, tres)) {
					f.push_back(tres);
					baralho_grava(sd, f);
					cartas = true;
				}
		}
		grava_conta(sd, c);
	}
	if (bau)
		guarda(sd, id, l);
	return "{\"bau\":" + std::string(l.empty() ? "0" : "1") + ",\"novo\":" + (bau ? "1" : "0") + ",\"rec\":" + (novo ? "1" : "0") + ",\"antes\":" + std::to_string(antes) + ",\"cartas\":" + (cartas ? "1" : "0") + ",\"achado\":" + std::to_string(achado) + "}";
}

std::vector<std::pair<uint32, std::string>> premio_origens() {
	std::vector<std::pair<uint32, std::string>> o;
	for (const s_bau_padrao& p : BAUS) {
		const s_bau_padrao b = bau_de(p);
		const std::string de = "Dungeons: " + dungeon_nome(b.id);
		for (const uint32 i : { b.material, b.carta, b.raro })
			if (i != 0)
				o.emplace_back(i, de);
		for (const auto& l : b.eq)
			for (const uint32 i : l)
				o.emplace_back(i, de);
		for (const auto& l : b.cartas)
			for (const uint32 i : l)
				o.emplace_back(i, de);
		for (const uint32 i : b.visuais)
			o.emplace_back(i, de);
	}
	for (const s_uso& u : USOS)
		o.emplace_back(u.item, "Baú das dungeons");
	for (const s_util& u : UTEIS)
		o.emplace_back(u.item, "Loja de Dungeon Seals");
	for (const uint32 i : VITRINE)
		o.emplace_back(i, "Vitrine da loja de Dungeon Seals");
	for (const uint32 i : { DG_CORACAO, DG_SEAL, DG_PASSE, FER_ESTRELA })
		o.emplace_back(i, "Baú das dungeons");
	for (const uint32 i : ARCANOS)
		o.emplace_back(i, "Abismo I a V: vencer com este Arcano");
	for (const uint32 i : ARCANOS_INV)
		o.emplace_back(i, "Abismo VI em diante: vencer com este Arcano");
	for (const auto& [i, de] : { std::pair<uint32, const char*>{ ABISMO_SIGIL, "Abismo I em diante" }, { ABISMO_HEART, "Abismo VI em diante" }, { ABISMO_CROWN, "Abismo VIII em diante" } })
		o.emplace_back(i, std::string("Dungeons: ") + de);
	for (const auto& [i, arma] : encantador_achados())
		o.emplace_back(i, arma ? "Achado do Abismo, do IV em diante" : "Achado do Abismo");
	for (const s_baralho& b : BARALHO)
		if (b.raridade != 0)
			o.emplace_back(b.item, b.raridade == 1 ? "Baralho do Abismo" : b.raridade == 2 ? "Baralho do Abismo, do IV em diante" : b.raridade == 3 ? "Baralho do Abismo, do VIII em diante" : "Baralho do Abismo, só no X");
	for (const s_prova& p : PROVAS)
		if (prova_carta(p.id) != 0)
			o.emplace_back(prova_carta(p.id), "Provação: " + std::string(p.classe) + ", graus IV e V");
	for (const s_prova& p : PROVAS)
		o.emplace_back(p.marca, "Provação: " + std::string(p.classe));
	return o;
}

bool premio_ui(int32 fd, map_session_data& sd, const std::string& req, const std::string& verbo, const std::string& resto, std::string& out) {
	std::istringstream in(resto);
	if (verbo == "premios")
		out = premios(sd);
	else if (verbo == "pcfg" || verbo == "pcfgset")
		out = pc_get_group_level(&sd) < GM ? "err|Só para administradores." : verbo == "pcfg" ? pcfg() : pcfgset(sd, resto);
	else if (verbo == "bau" || verbo == "compra" || verbo == "semana" || verbo == "carta") {
		uint32 id = 0;
		std::string senha;
		in >> id >> senha;
		auto& last = g_last[sd.status.char_id];
		const std::string key = verbo + " " + std::to_string(id) + " " + senha;
		if (id == 0)
			out = "err|Pedido inválido.";
		else if (!senha.empty() && last.first == key)
			out = last.second;
		else if (pc_cant_act(&sd) || pc_isdead(&sd))
			out = "err|Feche loja, troca ou conversa com NPC antes.";
		else {
			out = verbo == "bau" ? abre_bau(sd, static_cast<int32>(id)) : verbo == "compra" ? compra(sd, id) : verbo == "carta" ? baralho_escolhe(sd, id) : semana(sd, id);
			if (!senha.empty() && out.rfind("ok", 0) == 0)
				last = { key, out };
		}
	} else
		return false;
	return true;
}

}  // namespace midgard
