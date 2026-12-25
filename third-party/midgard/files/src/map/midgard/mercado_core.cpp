// Núcleo do Mercado Central (#720). Ver mercado_core.hpp e docs/mercado/MOTOR.md.
#include "mercado_core.hpp"
#include "mercado_dados.hpp"

#include <algorithm>
#include <cmath>
#include <cstring>

namespace mercado {

static const double PI = 3.14159265358979323846;

// ================================================================== números
namespace {
struct Campo { const char* nome; double Params::*m; bool mundo; };
const Campo CAMPOS[] = {
	{"cacadores", &Params::cacadores, true}, {"abates_dia", &Params::abates_dia, true}, {"farm", &Params::farm, true},
	{"farm_abates", &Params::farm_abates, true}, {"farm_peso", &Params::farm_peso, true}, {"album_dia", &Params::album_dia, true},
	{"album_mvp", &Params::album_mvp, true}, {"mvp_dia", &Params::mvp_dia, true}, {"nivel_min", &Params::nivel_min, true},
	{"nivel_moda", &Params::nivel_moda, true}, {"nivel_max", &Params::nivel_max, true},
	{"rate_item", &Params::rate_item, true}, {"rate_equip", &Params::rate_equip, true}, {"rate_card", &Params::rate_card, true},
	{"rate_card_mvp", &Params::rate_card_mvp, true}, {"drop_ref", &Params::drop_ref, true}, {"escassez", &Params::escassez, true},
	{"carta_mult", &Params::carta_mult, false}, {"carta_mvp_mult", &Params::carta_mvp_mult, false},
	{"costume_mult", &Params::costume_mult, false}, {"shadow_mult", &Params::shadow_mult, false},
	{"guarda_carta", &Params::guarda_carta, false}, {"guarda", &Params::guarda, false}, {"pressa", &Params::pressa, false},
	{"ganancia", &Params::ganancia, false}, {"pedida", &Params::pedida, false}, {"aceita_exp", &Params::aceita_exp, false},
	{"reserva_unico_min", &Params::reserva_unico_min, false}, {"reserva_unico_max", &Params::reserva_unico_max, false},
	{"reserva_pilha_min", &Params::reserva_pilha_min, false}, {"reserva_pilha_max", &Params::reserva_pilha_max, false},
	{"demanda", &Params::demanda, false}, {"teto_sigma", &Params::teto_sigma, false}, {"navega", &Params::navega, false},
	{"deixa_ordem", &Params::deixa_ordem, false}, {"elasticidade", &Params::elasticidade, false},
	{"elastico_max", &Params::elastico_max, false}, {"peso_negocio", &Params::peso_negocio, false},
	{"refino_pct", &Params::refino_pct, false}, {"lote_k", &Params::lote_k, false}, {"lote_valor_base", &Params::lote_valor_base, false},
	{"lote_max", &Params::lote_max, false}, {"atacado", &Params::atacado, false},
	{"catchup_dias", &Params::catchup_dias, false},
};
const Campo* campo(const std::string& c) {
	for (const Campo& x : CAMPOS) if (c == x.nome) return &x;
	return nullptr;
}
} // namespace

bool Params::do_mundo(const std::string& chave) { const Campo* c = campo(chave); return c && c->mundo; }
bool Params::set(const std::string& chave, double v) { const Campo* c = campo(chave); if (!c) return false; this->*(c->m) = v; return true; }
bool Params::get(const std::string& chave, double& v) const { const Campo* c = campo(chave); if (!c) return false; v = this->*(c->m); return true; }

// ================================================================== gerador
double Rng::operator()() {
	a += 0x6D2B79F5u;
	uint32_t t = a;
	t = (t ^ (t >> 15)) * (t | 1u);
	t ^= t + (t ^ (t >> 7)) * (t | 61u);
	return static_cast<double>(t ^ (t >> 14)) / 4294967296.0;
}
double Rng::gauss(double mu, double s) {
	const double u1 = (*this)();   // mesma ordem do modelo.js: primeiro o do log, depois o do cosseno
	const double u2 = (*this)();
	return mu + s * std::sqrt(-2.0 * std::log(1.0 - u1)) * std::cos(2.0 * PI * u2);
}
int32_t Rng::poisson(double lam) {
	if (!(lam > 0)) return 0;   // também NaN
	if (lam > 30) return std::max(0, static_cast<int32_t>(std::lround(gauss(lam, std::sqrt(lam)))));
	const double L = std::exp(-lam);
	int32_t k = 0;
	double p = 1.0;
	for (;;) { p *= (*this)(); if (p <= L) return k; k++; }
}
uint32_t semente(uint32_t mundo, int32_t item, int32_t dia) {
	uint32_t z = mundo ^ (static_cast<uint32_t>(item) * 0x9E3779B1u) ^ (static_cast<uint32_t>(dia) * 0x85EBCA77u);
	z += 0x9E3779B9u;
	z = (z ^ (z >> 16)) * 0x85EBCA6Bu;
	z = (z ^ (z >> 13)) * 0xC2B2AE35u;
	return z ^ (z >> 16);
}

// ================================================================== dados
const Dados& Dados::padrao() {
	static Dados d = [] {
		Dados x;
		x.itens.reserve(dados::N_ITENS);
		for (int i = 0; i < dados::N_ITENS; i++) {
			const auto& s = dados::ITENS[i];
			const bool uni = s.cat <= PET;   // arma, equip, acessório, visual, carta, pet
			x.itens.push_back({s.id, s.kro, s.npc, s.d, s.cat, s.cls, s.mvp != 0, uni});
			if (s.cat == VISUAL) x.itens.back().grupo = G_COSTUME;
			x.idx[s.id] = i;
		}
		return x;
	}();
	return d;
}

// ================================================================== oferta (#735)
namespace {
double dens_tri(double L, double a, double b, double c) {
	if (!(b > a)) return 0;
	c = std::min(std::max(c, a + 1e-6), b - 1e-6);
	if (L < a || L > b) return 0;
	return L <= c ? 2 * (L - a) / ((b - a) * (c - a)) : 2 * (b - L) / ((b - a) * (b - c));
}
double chance(const Dados& D, const Params& P, int32_t iid, int32_t rate, bool mvp) {
	const ItemDef* x = D.item(iid);
	const uint8_t c = x ? x->cls : 0;
	const double mult = c == 2 ? (mvp ? P.rate_card_mvp : P.rate_card) : c == 1 ? P.rate_equip : P.rate_item;
	return std::min(1.0, rate * mult / 10000.0);
}
size_t bisect_l(const std::vector<double>& a, double x) { return std::lower_bound(a.begin(), a.end(), x) - a.begin(); }
size_t bisect_r(const std::vector<double>& a, double x) { return std::upper_bound(a.begin(), a.end(), x) - a.begin(); }
} // namespace

std::vector<std::vector<Fonte>> fontes(const Dados& D, const Params& P, const Mundo& vivo) {
	using namespace dados;
	std::vector<std::vector<Fonte>> out(D.itens.size());
	auto add = [&](int32_t iid, double r, double mu) {
		if (r <= 0) return;
		auto it = D.idx.find(iid);
		if (it != D.idx.end() && !D.itens[it->second].fora) out[it->second].push_back({r, mu});
	};
	const double fator = std::pow(P.drop_ref, -P.escassez);
	// monstros: os da tabela, na ordem dela, com a lista de drops trocada se foi editada; os criados no fim (#1072)
	struct Mb { int32_t lv; bool mvp, criado; std::vector<DropVivo> ds; double por_dia; double mortos; };   // por_dia < 0: sem limite
	std::vector<Mb> mobs;
	mobs.reserve(N_MOBS + vivo.size());
	auto so_negociados = [&](const std::vector<DropVivo>& ds) {
		std::vector<DropVivo> r;
		for (const DropVivo& d : ds) if (d.p > 0 && D.item(d.item)) r.push_back({d.item, std::min(1.0, d.p)});
		return r;
	};
	std::unordered_map<int32_t, int32_t> da_tabela;
	for (int m = 0; m < N_MOBS; m++) {
		const Mob& s = MOBS[m];
		Mb b{s.lv, s.mvp != 0, false, {}, -1, 0};
		if (!vivo.empty()) da_tabela[s.id] = m;
		auto ed = vivo.find(s.id);
		if (ed != vivo.end()) b.ds = so_negociados(ed->second.drops);
		else for (int d = 0; d < s.dn; d++) {
			const Drop& dr = DROPS[s.d0 + d];
			if (D.item(dr.item)) b.ds.push_back({dr.item, chance(D, P, dr.item, dr.rate, b.mvp)});
		}
		mobs.push_back(std::move(b));
	}
	// mapas em ordem de nível (estável: dentro do mesmo nível, a ordem do arquivo = nome)
	struct Sp { int32_t mob, q; double por_dia; };
	struct M { double lv; std::vector<Sp> sp; int32_t tot; bool criados; };
	std::vector<M> mapas;
	std::unordered_map<std::string, size_t> por_nome;
	for (int k = 0; k < N_MAPAS; k++) {
		const Mapa& mp = MAPAS[k];
		M n{0, {}, 0, false};
		double s = 0;
		for (int j = 0; j < mp.sn; j++) { const Spawn& sp = SPAWNS[mp.s0 + j]; s += MOBS[sp.mob].lv * sp.q; n.tot += sp.q; n.sp.push_back({sp.mob, sp.q, -1}); }
		n.lv = s / n.tot;
		if (!vivo.empty()) por_nome[MAPAS_NOME[k]] = mapas.size();
		mapas.push_back(std::move(n));
	}
	for (const auto& [id, v] : vivo) {
		if (v.nasce.empty() || da_tabela.count(id)) continue;
		const int32_t m = static_cast<int32_t>(mobs.size());
		Mb b{v.lv, v.mvp, true, so_negociados(v.drops), 0, 0};
		for (const Nasce& n : v.nasce) b.por_dia += n.por_dia;
		mobs.push_back(std::move(b));
		if (v.mvp) continue;   // MVP não entra na caça comum, como os do jogo
		for (const Nasce& n : v.nasce) {
			auto it = por_nome.find(n.mapa);
			if (it == por_nome.end()) { it = por_nome.emplace(n.mapa, mapas.size()).first; mapas.push_back({static_cast<double>(v.lv), {}, 0, true}); }
			M& mp = mapas[it->second];   // o nível do mapa continua o dos monstros do jogo
			mp.sp.push_back({m, n.q, n.por_dia});
			mp.tot += n.q;
			mp.criados = true;
		}
	}
	std::stable_sort(mapas.begin(), mapas.end(), [](const M& a, const M& b) { return a.lv < b.lv; });
	std::vector<double> chave;
	for (const M& m : mapas) chave.push_back(m.lv);
	const double passo = 0.1, H = P.cacadores;
	std::vector<double> h_mapa(mapas.size(), 0.0);
	for (double L = P.nivel_min; L <= P.nivel_max; L += passo) {
		const double w = dens_tri(L, P.nivel_min, P.nivel_max, P.nivel_moda) * passo;
		if (!w) continue;
		const size_t a = bisect_l(chave, L - 8), b = bisect_r(chave, L + 3);
		if (a >= b) continue;
		for (size_t k = a; k < b; k++) h_mapa[k] += H * (1 - P.farm) * w / (b - a);
	}
	// Caça: primeiro os monstros do jogo, como sempre; depois os criados, com pelo menos a média de caçadores por mapa (num mapa de
	// nível alto demais para o mundo, ou longe da moda, quase ninguém iria, e o que ele derruba nunca apareceria à venda).
	const double media = H * (1 - P.farm) / N_MAPAS;
	for (size_t k = 0; k < mapas.size(); k++) for (const bool criados : {false, true}) {
		const M& mp = mapas[k];
		const double h = criados ? std::max(h_mapa[k], media) : h_mapa[k];
		if (!h || (criados && !mp.criados)) continue;
		std::vector<std::pair<int32_t, double>> e;        // ordem de inserção, como o Map do JS
		std::unordered_map<int32_t, size_t> pos;
		for (const Sp& sp : mp.sp) {
			Mb& mob = mobs[sp.mob];
			if (mob.criado != criados) continue;
			double parte = static_cast<double>(sp.q) / mp.tot;
			if (sp.por_dia >= 0) {   // não morre mais vezes do que renasce
				const double mortes = h * P.abates_dia * parte;
				if (mortes > sp.por_dia) parte *= sp.por_dia / mortes;
				mob.mortos += std::min(mortes, sp.por_dia);
			}
			for (const DropVivo& dr : mob.ds) {
				const double v = parte * dr.p;
				auto it = pos.find(dr.item);
				if (it == pos.end()) { pos[dr.item] = e.size(); e.push_back({dr.item, v}); }
				else e[it->second].second += v;
			}
		}
		for (auto& [iid, ek] : e) { const double mu = ek * P.abates_dia; add(iid, h * (1 - std::exp(-mu)), mu); }
	}
	// farm de carta
	struct A { int32_t lv; int32_t mob; double w; };
	std::vector<A> alvos;
	for (size_t m = 0; m < mobs.size(); m++) {
		const Mb& mob = mobs[m];
		if (mob.mvp || (mob.criado && mob.por_dia <= mob.mortos)) continue;
		for (const DropVivo& dr : mob.ds) {
			const ItemDef* x = D.item(dr.item);
			if (x && x->cat == CARTA && !x->mvp && !x->fora) { alvos.push_back({mob.lv, static_cast<int32_t>(m), std::pow(x->criado ? x->vfix : x->kro * fator, P.farm_peso)}); break; }
		}
	}
	std::stable_sort(alvos.begin(), alvos.end(), [](const A& a, const A& b) { return a.lv < b.lv; });
	std::vector<double> alvo_lv;
	for (const A& a : alvos) alvo_lv.push_back(a.lv);
	std::vector<double> h_alvo(alvos.size(), 0.0);
	if (P.farm > 0) {
		for (double L = P.nivel_min; L <= P.nivel_max; L += passo) {
			const double w = dens_tri(L, P.nivel_min, P.nivel_max, P.nivel_moda) * passo;
			if (!w) continue;
			const size_t a = bisect_l(alvo_lv, L - 15), b = bisect_r(alvo_lv, L + 5);
			if (a >= b) continue;
			double tot = 0;
			for (size_t k = a; k < b; k++) tot += alvos[k].w;
			for (size_t k = a; k < b; k++) h_alvo[k] += H * P.farm * w * alvos[k].w / tot;
		}
	}
	for (size_t k = 0; k < alvos.size(); k++) {
		if (!h_alvo[k]) continue;
		const Mb& mob = mobs[alvos[k].mob];
		double abates = P.farm_abates;
		if (mob.criado) abates = std::min(abates, (mob.por_dia - mob.mortos) / h_alvo[k]);   // o que sobrou do que renasce
		for (const DropVivo& dr : mob.ds) {
			const double mu = dr.p * abates;
			add(dr.item, h_alvo[k] * (1 - std::exp(-mu)), mu);
		}
	}
	// álbuns
	std::vector<int32_t> c_mvp, c_comum;
	for (const ItemDef& x : D.itens) if (x.cat == CARTA && !x.criado) (x.mvp ? c_mvp : c_comum).push_back(x.id);
	for (int32_t c : c_mvp) add(c, P.album_dia * P.album_mvp / c_mvp.size(), 0);
	for (int32_t c : c_comum) add(c, P.album_dia * (1 - P.album_mvp) / c_comum.size(), 0);
	// mortes de MVP
	for (const Mb& mob : mobs) {
		if (!mob.mvp) continue;
		const double mortes = mob.criado ? std::min(P.mvp_dia, mob.por_dia) : P.mvp_dia;
		for (const DropVivo& dr : mob.ds) add(dr.item, mortes * dr.p, 0);
	}
	return out;
}

double lam_fontes(const std::vector<Fonte>& fs) {
	double s = 0;
	for (const Fonte& f : fs) s += f.mu ? f.r * f.mu / (1 - std::exp(-f.mu)) : f.r;
	return s;
}

static int32_t lote_trunc(Rng& r, double mu) {
	if (mu < 1e-6) return 1;
	if (mu > 30) return std::max(1, static_cast<int32_t>(std::lround(r.gauss(mu, std::sqrt(mu)))));
	const double e = std::exp(-mu);
	int32_t k = 1;
	double p = mu * e / (1 - e), acc = p;
	const double u = r();
	while (u > acc && k < 200) { k++; p *= mu / k; acc += p; }
	return k;
}

// ================================================================== motor
void Motor::recalcula_fontes() {
	fontes_velhas = false;
	fs = fontes(*D, P, mundo_vivo);
	for (auto& [id, a] : ajustes) {
		auto it = D->idx.find(id);
		if (it != D->idx.end() && a.extra > 0) fs[it->second].push_back({a.extra, 0});
	}
}

void Motor::registra(int32_t id, double V, int32_t npc, bool unitario, uint8_t grupo) {
	if (D->idx.count(id)) return;
	ItemDef x{id, 0, npc, 0.5, unitario ? EQUIP : MATERIAL, 0, false, unitario};
	x.vfix = V;
	x.grupo = grupo;
	dados.idx[id] = static_cast<int32_t>(dados.itens.size());
	dados.itens.push_back(x);
	fs.resize(dados.itens.size());
}

void Motor::criado(int32_t id, double V, int32_t npc, double d, uint8_t cat, bool mvp, bool unitario) {
	auto it = dados.idx.find(id);
	if (it == dados.idx.end()) {
		dados.idx[id] = static_cast<int32_t>(dados.itens.size());
		dados.itens.push_back(ItemDef{id, 0, npc, d, cat, 0, mvp, unitario});
		it = dados.idx.find(id);
	}
	ItemDef& x = dados.itens[it->second];
	x.npc = npc; x.d = d; x.cat = cat; x.mvp = mvp; x.unitario = unitario;
	x.vfix = std::max(1.0, V);
	x.criado = true;
	x.fora = false;
	fontes_velhas = true;
}

void Motor::desliga(int32_t id) {
	auto it = dados.idx.find(id);
	if (it == dados.idx.end() || !dados.itens[it->second].criado) return;
	dados.itens[it->second].fora = true;
	dados.itens[it->second].d = 0;
	fontes_velhas = true;
	auto l = livros.find(id);
	if (l == livros.end()) return;
	Livro& x = l->second;
	x.D = 0;
	x.asks.erase(std::remove_if(x.asks.begin(), x.asks.end(), [](const Anuncio& a) { return a.dono == 0; }), x.asks.end());
	x.fbids.erase(std::remove_if(x.fbids.begin(), x.fbids.end(), [](const Ordem& b) { return b.dono == 0; }), x.fbids.end());
	x.pend.clear();
	x.pend_i = 0;
	x.sujo = true;
}

void Motor::recomeca(int32_t id, double agora) {
	auto it = livros.find(id);
	if (it != livros.end()) {
		Livro& l = it->second;
		const bool jogador = std::any_of(l.asks.begin(), l.asks.end(), [](const Anuncio& a) { return a.dono != 0; })
			|| std::any_of(l.fbids.begin(), l.fbids.end(), [](const Ordem& b) { return b.dono != 0; });
		if (jogador) {
			const ItemDef& x = D->itens[l.ix];
			auto aj = ajustes.find(id);
			l.V = valor(l.ix);
			l.npc = x.npc;
			l.piso = static_cast<int64_t>(std::floor(x.npc * 1.24)) + 1;
			l.D = (aj != ajustes.end() && aj->second.D >= 0 ? aj->second.D : x.d) * P.demanda;
			acompanha_valor(l);
			return;
		}
		const uint32_t cid = l.prox_cid;
		livros.erase(it);
		if (Livro* n = livro(id, agora)) { n->prox_cid = std::max(n->prox_cid, cid); n->sujo = true; }
		return;
	}
	livro(id, agora);
}

bool Motor::parecidos(uint8_t cat, bool mvp, double lam, double& V, double& d) {
	garante_fontes();
	struct C { double longe, V, d; };
	std::vector<C> cs;
	for (size_t i = 0; i < D->itens.size(); i++) {
		const ItemDef& x = D->itens[i];
		if (x.criado || x.kro <= 0 || x.cat != cat || (cat == CARTA && x.mvp != mvp)) continue;
		const double l = i < fs.size() ? lam_fontes(fs[i]) : 0;
		if (lam > 0 && l <= 0) continue;
		cs.push_back({lam > 0 ? std::fabs(std::log(l / lam)) : 0, valor(static_cast<int32_t>(i)), x.d});
	}
	if (cs.empty()) return false;
	if (lam > 0) {
		std::stable_sort(cs.begin(), cs.end(), [](const C& a, const C& b) { return a.longe < b.longe; });
		if (cs.size() > 21) cs.resize(21);
	}
	auto meio = [&](double C::*campo) {
		std::vector<double> v;
		for (const C& x : cs) v.push_back(x.*campo);
		std::nth_element(v.begin(), v.begin() + v.size() / 2, v.end());
		return v[v.size() / 2];
	};
	V = meio(&C::V);
	d = meio(&C::d);
	return true;
}

void Motor::ajusta(int32_t id, const Ajuste& a) {
	auto ant = ajustes.find(id);
	const double extra_ant = ant != ajustes.end() ? ant->second.extra : 0;
	if (a.V < 0 && a.D < 0 && a.extra <= 0) ajustes.erase(id); else ajustes[id] = a;
	if (std::max(0.0, a.extra) != std::max(0.0, extra_ant)) fontes_velhas = true;   // #754: refaz só quando usar
	auto it = livros.find(id);
	// V e D não vão para o banco (serializa): não marca o livro para gravar (#754)
	if (it != livros.end()) { Livro& l = it->second; l.V = valor(l.ix); l.D = (a.D >= 0 ? a.D : D->itens[l.ix].d) * P.demanda; }
}

double Motor::valor(int32_t ix) const {
	const ItemDef& x = D->itens[ix];
	auto aj = ajustes.find(x.id);
	if (aj != ajustes.end() && aj->second.V > 0) return aj->second.V;   // preço do Admin: sem multiplicador de carta
	double V = x.vfix;
	if (V <= 0) {
		V = x.kro * std::pow(P.drop_ref, -P.escassez);
		if (x.cat == CARTA) V *= x.mvp ? P.carta_mvp_mult : P.carta_mult;
	}
	if (x.grupo == G_COSTUME) V *= P.costume_mult;        // #769 (o script manda a referência crua desses grupos)
	else if (x.grupo == G_SHADOW) V *= P.shadow_mult;
	return std::max(V, 1.0);
}

bool Motor::acompanha_valor(Livro& l) {
	// O preço anda em volta do valor (ordens até 1,5·V, quedas de anúncio): longe assim só por um multiplicador novo.
	if (l.V <= 0 || l.P <= 0 || (l.P <= 3 * l.V && l.P * 4 >= l.V)) return false;
	const double f = l.V / l.P;
	const double piso = static_cast<double>(l.piso);
	l.P = std::max(l.V, piso);
	for (Anuncio& a : l.asks) {
		if (a.dono != 0) continue;   // anúncio do jogador fica como ele pôs
		a.p = std::max(piso, a.p * f);
		a.min = std::max(piso, a.min * f);
	}
	std::stable_sort(l.asks.begin(), l.asks.end(), [](const Anuncio& x, const Anuncio& y) { return x.p < y.p; });
	for (Ordem& o : l.fbids)
		if (o.dono == 0) o.p = std::max(1.0, o.p * f);   // ordem do jogador fica (o zeny dela já saiu)
	l.sujo = true;
	return true;
}

int32_t Motor::acompanha_valores() {
	int32_t n = 0;
	for (auto& [id, l] : livros) if (acompanha_valor(l)) n++;
	return n;
}

bool Motor::set(const std::string& chave, double v) {
	double antes = 0;
	if (!P.get(chave, antes)) return false;
	if (antes == v) return true;   // #754: o script manda todas as chaves a cada ajuste; igual não mexe em nada
	P.set(chave, v);
	if (Params::do_mundo(chave)) fontes_velhas = true;   // refaz uma vez, quando alguém usar (não a cada chave)
	// V e D não vão para o banco (serializa): não marca os livros para gravar (#754)
	for (auto& [id, l] : livros) {
		auto aj = ajustes.find(id);
		l.V = valor(l.ix); l.D = (aj != ajustes.end() && aj->second.D >= 0 ? aj->second.D : D->itens[l.ix].d) * P.demanda;
	}
	return true;
}

Livro* Motor::livro(int32_t id, double agora) {
	auto it = livros.find(id);
	if (it == livros.end()) {
		auto ix = D->idx.find(id);
		if (ix == D->idx.end()) return nullptr;
		garante_fontes();
		Livro& l = livros[id];
		l.init(*this, ix->second);
		l.t = std::floor(agora / 24) * 24 - std::min(14.0, P.catchup_dias) * 24;   // item novo: dias de mercado para o livro ter estado
		l.avanca(*this, agora);
		return &l;
	}
	it->second.avanca(*this, agora);
	return &it->second;
}

double Motor::pago_dia(double h) const {
	auto it = pago.find(static_cast<int32_t>(std::floor(h / 24)));
	return it == pago.end() ? 0 : it->second;
}

void Motor::pagou(double h, double total) {
	const int32_t d = static_cast<int32_t>(std::floor(h / 24));
	pago[d] += total;
	while (!pago.empty() && pago.begin()->first < d - 15) pago.erase(pago.begin());
}

double Motor::lote_medio(const Livro& l, double preco) const {
	const ItemDef& x = D->itens[l.ix];
	if (x.unitario || P.lote_k <= 0) return 0;
	double m = P.lote_k * std::sqrt(l.D);
	m = std::min(m, P.lote_valor_base / std::max(preco, 1.0));   // gasto máximo de um comprador numa compra (fixo, DEC-35)
	return std::min(P.lote_max, std::max(1.0, m));
}

int32_t Motor::lote_sorteia(Rng& r, double m) const {
	if (m <= 0) return 1;
	const double u = r();
	double x;
	if (u < P.atacado) x = r.uniform(2 * m, 4 * m);
	else if (u < P.atacado + 0.35) x = r.uniform(1, 2 * m);
	else x = r.uniform(1, m);
	int32_t q = static_cast<int32_t>(x) + (r() < x - std::floor(x) ? 1 : 0);
	if (q >= 10 && r() < 0.5) { const int32_t p = q >= 50 ? 10 : 5; q = (q + p / 2) / p * p; }
	return std::max(1, q);
}

// ================================================================== livro
void Livro::init(Motor& m, int32_t ix_) {
	ix = ix_;
	const ItemDef& x = m.D->itens[ix];
	id = x.id;
	V = m.valor(ix);
	npc = x.npc;
	piso = static_cast<int64_t>(std::floor(npc * 1.24)) + 1;
	P = std::max(V, static_cast<double>(piso));
	auto aj = m.ajustes.find(id);
	D = (aj != m.ajustes.end() && aj->second.D >= 0 ? aj->second.D : x.d) * m.P.demanda;
}

void Livro::ev(double h, uint8_t tipo, double preco, int32_t q, uint8_t quem) {
	eventos.push_back({h, tipo, std::llround(preco), q, quem});
	const int32_t d = static_cast<int32_t>(std::floor(h / 24));
	if (dias.empty() || dias.back().dia != d) dias.push_back({d, 0, 0, 0, 0, 0});
	Dia& x = dias.back();
	if (tipo == EV_VENDA) {
		x.soma += preco * q; x.q += q;
		const int64_t p = std::llround(preco);
		x.min = x.min ? std::min(x.min, p) : p; x.max = std::max(x.max, p);
	} else if (tipo == EV_ANUNCIO) x.anun += q;
	while (!eventos.empty() && (eventos.front().h < h - 90 * 24 || eventos.size() > MAX_EVENTOS)) eventos.pop_front();
	while (!dias.empty() && dias.front().dia < d - 90) dias.pop_front();
	sujo = true;
}

void Livro::negocio(Motor& m, double preco, int32_t q) {
	sujo = true;
	const double w = std::min(0.5, m.P.peso_negocio * std::sqrt(static_cast<double>(q)));
	P = std::max(static_cast<double>(piso), P + (preco - P) * w);
	vol_dia += q;
}

void Livro::fim_do_dia(int32_t) {
	double menor = -1;
	for (const Anuncio& a : asks) if (a.dono == 0 && (menor < 0 || a.p < menor)) menor = a.p;
	if (menor >= 0) {
		if (menor < P) P = std::max(static_cast<double>(piso), P + (menor - P) * 0.15);
	} else {
		std::vector<double> bs;
		for (const Ordem& b : fbids) if (b.q > 0) bs.push_back(b.p);
		std::sort(bs.begin(), bs.end());
		if (!bs.empty() && bs[bs.size() >> 1] > P) P = std::min(V * 1.5, P + (bs[bs.size() >> 1] - P) * 0.05);
		else if (bs.empty()) P += (V - P) * 0.02;
	}
	vol_dia = 0;
	sujo = true;   // fim do dia: P andou e o dia novo começa
}

bool Livro::aceita(const Motor& m, double bid, const Anuncio& a) {
	if (bid >= a.p) return true;
	if (bid < a.min) return false;
	if (a.tipo == PRESSA) return true;
	return rng() < std::pow((bid - a.min) / std::max(a.p - a.min, 1.0), m.P.aceita_exp);
}

void Livro::fim(Anuncio& a, double hora, uint8_t destino) {
	if (a.ch < 0 || static_cast<size_t>(a.ch) >= chegadas.size()) return;
	Chegada& c = chegadas[a.ch];
	if (c.destino) return;
	c.destino = destino;
	if (a.desde >= 0) c.vida = hora - a.desde;
}

void Livro::insere(const Anuncio& a) {
	auto it = std::upper_bound(asks.begin(), asks.end(), a.p, [](double p, const Anuncio& x) { return p < x.p; });
	asks.insert(it, a);
}

void Livro::vende_para_ordens(Motor& m, Anuncio& a, double hora) {
	// a maior primeiro; empate: a do jogador, depois a mais antiga (o JS junta jogador + fake e ordena estável)
	std::vector<size_t> ord;
	for (size_t i = 0; i < fbids.size(); i++) if (fbids[i].q > 0 && (fbids[i].dono != 0 || fbids[i].exp > hora)) ord.push_back(i);
	std::stable_sort(ord.begin(), ord.end(), [&](size_t x, size_t y) {
		const Ordem& a1 = fbids[x]; const Ordem& b1 = fbids[y];
		if (a1.p != b1.p) return a1.p > b1.p;
		if ((a1.dono != 0) != (b1.dono != 0)) return a1.dono != 0;
		return a1.desde < b1.desde;
	});
	for (size_t i : ord) {
		if (a.q <= 0) break;
		Ordem& b = fbids[i];
		if (!aceita(m, b.p, a)) break;   // as outras pagam menos
		const int32_t q = std::min(a.q, b.q);
		a.q -= q; b.q -= q;
		negocio(m, b.p, q);
		const bool jog = b.dono != 0;
		ev(hora, EV_VENDA, b.p, q, jog ? Q_SUA_ORDEM : Q_ORDEM);
		if (a.q <= 0) fim(a, hora, jog ? D_ORDEM_JOG : D_ORDEM_FAKE);
		if (jog) {
			m.avisos.push_back({'o', b.dono, id, q, std::llround(b.p)});
			// Simulador: uma unidade do lote foi para o jogador = a chegada foi dele (lote de 2 cartas no farm)
			if (a.ch >= 0 && static_cast<size_t>(a.ch) < chegadas.size() && !chegadas[a.ch].destino) chegadas[a.ch].destino = D_ORDEM_JOG;
		}
	}
	fbids.erase(std::remove_if(fbids.begin(), fbids.end(), [](const Ordem& b) { return b.q <= 0; }), fbids.end());
}

void Livro::chega_vendedor(Motor& m, double hora, int32_t qtd) {
	const Params& P_ = m.P;
	const ItemDef& x = m.D->itens[ix];
	uint32_t cid = 0;
	if (registrar_chegadas) { cid = static_cast<uint32_t>(chegadas.size()); chegadas.push_back({hora, D_NENHUM, -1, -1}); }
	if (P * 0.85 < npc * 1.15) { if (registrar_chegadas) chegadas[cid].destino = D_NPC; return; }
	double maior = 0;
	for (const Ordem& b : fbids) if (b.q > 0 && (b.dono != 0 || b.exp > hora)) maior = std::max(maior, b.p);
	const bool tenta = maior >= 1.5 * P;
	if (!tenta && rng() < (x.cat == CARTA ? P_.guarda_carta : P_.guarda)) { if (registrar_chegadas) chegadas[cid].destino = D_GUARDOU; return; }
	const double r = rng();
	Anuncio a{};
	if (r < P_.pressa) {
		a.tipo = PRESSA; a.min = P * rng.uniform(0.70, 0.88); a.p = P * rng.uniform(0.90, 1.00); a.queda = 0.08; a.dias = rng.uniform(3, 6);
	} else if (r < P_.pressa + P_.ganancia) {
		a.tipo = GANANCIOSO; a.min = P * rng.uniform(0.95, 1.10); a.p = P * rng.uniform(1.30, 1.80); a.queda = 0.03; a.dias = rng.uniform(10, 21);
	} else {
		a.tipo = PACIENTE; a.min = P * rng.uniform(0.80, 0.95); a.p = P * std::exp(rng.gauss(P_.pedida, 0.10)); a.queda = rng.uniform(0.02, 0.05); a.dias = rng.uniform(7, 14);
	}
	const double rmin = x.unitario ? P_.reserva_unico_min : P_.reserva_pilha_min, rmax = x.unitario ? P_.reserva_unico_max : P_.reserva_pilha_max;
	a.min = std::max({a.min, static_cast<double>(piso), V * rng.uniform(rmin, rmax)});
	a.p = std::max(a.p, a.min);
	a.q = qtd; a.hora = hora; a.desde = -1; a.dono = 0; a.refino = 0;
	a.cid = prox_cid++;
	a.ch = registrar_chegadas ? static_cast<int32_t>(cid) : -1;
	vende_para_ordens(m, a, hora);
	if (a.q > 0) {
		a.desde = hora;
		if (registrar_chegadas) chegadas[cid].desde = hora;
		ev(hora, EV_ANUNCIO, a.p, a.q);
		insere(a);
	}
}

void Livro::revisa(Motor& m, double hora) {
	std::vector<Anuncio> vivos;
	vivos.reserve(asks.size());
	for (Anuncio& a : asks) {
		if (a.dono != 0) { vivos.push_back(a); continue; }   // anúncio do jogador: não baixa, não desiste
		if ((hora - a.hora) / 24 >= a.dias) { ev(hora, EV_RETIRADO, a.p, a.q); fim(a, hora, D_DESISTIU); continue; }
		a.p = std::max(a.min, a.p * (1 - a.queda));
		vende_para_ordens(m, a, hora);
		if (a.q > 0) vivos.push_back(a);
	}
	std::stable_sort(vivos.begin(), vivos.end(), [](const Anuncio& a, const Anuncio& b) { return a.p < b.p; });
	asks.swap(vivos);
	fbids.erase(std::remove_if(fbids.begin(), fbids.end(), [&](const Ordem& b) { return b.dono == 0 && b.exp <= hora; }), fbids.end());
}

void Livro::chega_comprador(Motor& m, double hora) {
	const Params& P_ = m.P;
	if (rng() * P_.elastico_max > std::min(P_.elastico_max, std::pow(V / std::max(P, 1.0), P_.elasticidade))) return;
	const double teto = V * std::exp(rng.gauss(0, P_.teto_sigma));
	const ItemDef& x = m.D->itens[ix];
	int32_t quer = 1;
	if (!x.unitario) {
		const double ref = asks.empty() ? P : asks.front().p;
		quer = m.lote_sorteia(rng, m.lote_medio(*this, ref));
	}
	while (quer > 0 && !asks.empty()) {
		// quantos cabem no teto. Peça refinada do jogador (#1281): desconta do preço pedido o que o refino vale; o resto é que tem de caber
		// e que diz o lugar dela na fila (uma +7 a "preço do item + refino" concorre com as limpas a preço do item).
		// Antes contava pelo preço de mercado e era paga pelo pedido: uma espada +5 de 10 mil vendia por 500 milhões.
		std::vector<std::pair<double, size_t>> cabem;
		bool refinado = false;
		for (size_t i = 0; i < asks.size(); i++) {
			const Anuncio& a = asks[i];
			const double pe = a.p - m.extra_refino(id, a.refino);
			if (pe > teto) continue;   // a lista está pelo preço pedido: depois de um limpo caro ainda pode vir um refinado que cabe
			cabem.push_back({pe, i});
			refinado = refinado || a.refino > 0;
		}
		if (refinado) std::stable_sort(cabem.begin(), cabem.end(), [](const auto& x, const auto& y) { return x.first < y.first; });
		if (cabem.empty()) break;
		const size_t n = cabem.size();
		const size_t i = (rng() > P_.navega || n == 1) ? cabem[0].second : cabem[rng.inteiro(static_cast<int32_t>(std::max<size_t>(2, n >> 1)))].second;
		Anuncio& a = asks[i];
		const int32_t q = std::min(quer, a.q);
		a.q -= q; quer -= q;
		// o preço do item limpo não sobe pelo refino, nem cai se a peça saiu por menos que o custo dele
		negocio(m, a.refino ? std::max(a.p - m.extra_refino(id, a.refino), std::min(a.p, P)) : a.p, q);
		if (a.dono != 0) {
			m.pagou(hora, a.p * q);
			m.avisos.push_back({'a', a.dono, id, q, std::llround(a.p)});
			ev(hora, EV_VENDA, a.p, q, Q_VOCE);
		} else ev(hora, EV_VENDA, a.p, q, Q_COMERCIANTE);
		if (a.q <= 0) { fim(a, hora, D_COMERCIANTE); asks.erase(asks.begin() + i); }
	}
	if (quer > 0 && rng() < P_.deixa_ordem) {
		Ordem b{teto * rng.uniform(0.80, 0.95), quer, 0, hora, 0};
		b.exp = hora + rng.uniform(24, 72);
		b.bid = prox_cid++;
		fbids.push_back(b);
		ev(hora, EV_ORDEM, b.p, quer);
	}
}

void Livro::gera_dia(Motor& m, int32_t dia) {
	rng = Rng(semente(m.mundo, id, dia));
	pend.clear();
	pend_i = 0;
	const double h0 = dia * 24.0;
	m.garante_fontes();
	if (static_cast<size_t>(ix) < m.fs.size()) {
		for (const Fonte& f : m.fs[ix]) {
			for (int32_t k = rng.poisson(f.r); k > 0; k--) {
				const double h = h0 + rng() * 24;
				pend.push_back({h, {0, f.mu ? lote_trunc(rng, f.mu) : 1}});
			}
		}
	}
	for (int32_t k = rng.poisson(D * m.P.elastico_max); k > 0; k--) pend.push_back({h0 + rng() * 24, {1, 0}});
	pend.push_back({h0 + 23.99, {2, 0}});
	std::stable_sort(pend.begin(), pend.end(), [](const auto& a, const auto& b) {
		return a.first != b.first ? a.first < b.first : a.second.first < b.second.first;
	});
	dia_ev = dia;
}

void Livro::avanca(Motor& m, double ate) {
	if (t < 0) t = ate;
	if (ate - t > m.P.catchup_dias * 24) { t = std::floor((ate - m.P.catchup_dias * 24) / 24) * 24; dia_ev = -1; }
	while (t < ate) {
		const int32_t d = static_cast<int32_t>(std::floor(t / 24));
		if (dia_ev != d) gera_dia(m, d);
		const double fim_dia = (d + 1) * 24.0, lim = std::min(ate, fim_dia);
		while (pend_i < pend.size() && pend[pend_i].first < lim) {
			const auto& e = pend[pend_i++];
			if (e.first < t) continue;
			if (e.second.first == 0) chega_vendedor(m, e.first, e.second.second);
			else if (e.second.first == 1) chega_comprador(m, e.first);
			else { revisa(m, e.first); fim_do_dia(d); }
		}
		t = lim;
	}
}

void Livro::restaura(Motor& m) {
	if (dia_ev < 0 || pend_lido) return;   // v2: a lista do dia veio gravada
	const uint32_t a = rng.a;
	const size_t pi = pend_i;
	gera_dia(m, dia_ev);
	rng.a = a;
	pend_i = pi;
}

// ================================================================== jogador
void Livro::anuncio_jogador(Motor&, double agora, int64_t n, int32_t q, double preco, int32_t refino) {
	cancela('a', n);   // o mesmo anúncio de novo (migração repetida): substitui, não duplica
	Anuncio a{};
	a.p = preco; a.q = q; a.min = preco; a.hora = agora; a.desde = agora; a.tipo = JOGADOR; a.dono = n; a.refino = static_cast<uint8_t>(std::clamp(refino, 0, 20));
	a.dias = 1e9;
	insere(a);
	ev(agora, EV_ANUNCIO, preco, q, Q_VOCE);
}

void Livro::ordem_jogador(Motor& m, double agora, int64_t n, int32_t q, double preco) {
	cancela('o', n);   // a mesma ordem de novo: substitui, não duplica
	for (size_t i = 0; i < asks.size() && q > 0;) {
		Anuncio& a = asks[i];
		if (a.p > preco) break;
		if (a.dono != 0) { i++; continue; }   // nunca compra o próprio anúncio
		const int32_t k = std::min(q, a.q);
		a.q -= k; q -= k;
		negocio(m, a.p, k);
		ev(agora, EV_VENDA, a.p, k, Q_VOCE);
		m.avisos.push_back({'c', n, id, k, std::llround(a.p)});
		if (a.q <= 0) asks.erase(asks.begin() + i); else i++;
	}
	if (q > 0) { Ordem b{preco, q, 1e18, agora, n}; b.bid = prox_cid++; fbids.push_back(b); }
	sujo = true;
}

void Livro::sem_duplicatas() {
	// fica a entrada mais recente de cada anúncio/ordem do jogador (a de "desde" maior)
	std::unordered_map<int64_t, double> ult_a, ult_o;
	for (const Anuncio& a : asks) if (a.dono) ult_a[a.dono] = std::max(ult_a[a.dono], a.desde);
	for (const Ordem& b : fbids) if (b.dono) ult_o[b.dono] = std::max(ult_o[b.dono], b.desde);
	std::unordered_map<int64_t, bool> visto_a, visto_o;
	const size_t na = asks.size(), no = fbids.size();
	asks.erase(std::remove_if(asks.begin(), asks.end(), [&](const Anuncio& a) {
		if (!a.dono) return false;
		if (a.desde < ult_a[a.dono] || visto_a[a.dono]) return true;
		visto_a[a.dono] = true; return false;
	}), asks.end());
	fbids.erase(std::remove_if(fbids.begin(), fbids.end(), [&](const Ordem& b) {
		if (!b.dono) return false;
		if (b.desde < ult_o[b.dono] || visto_o[b.dono]) return true;
		visto_o[b.dono] = true; return false;
	}), fbids.end());
	if (asks.size() != na || fbids.size() != no) sujo = true;
}

int32_t Livro::cancela(char tipo, int64_t n) {
	int32_t q = 0;
	if (tipo == 'a') {
		for (size_t i = 0; i < asks.size(); i++) if (asks[i].dono == n) { q = asks[i].q; asks.erase(asks.begin() + i); break; }
	} else {
		for (size_t i = 0; i < fbids.size(); i++) if (fbids[i].dono == n) { q = fbids[i].q; fbids.erase(fbids.begin() + i); break; }
	}
	sujo = true;
	return q;
}

int32_t Livro::compra(Motor& m, double agora, uint32_t cid, int32_t q, double& preco) {
	for (size_t i = 0; i < asks.size(); i++) {
		Anuncio& a = asks[i];
		if (a.cid != cid || a.dono != 0) continue;
		const int32_t k = std::min(q, a.q);
		preco = a.p;
		a.q -= k;
		negocio(m, a.p, k);
		ev(agora, EV_VENDA, a.p, k, Q_VOCE);
		if (a.q <= 0) asks.erase(asks.begin() + i);
		sujo = true;
		return k;
	}
	return 0;
}

int64_t Livro::vende(Motor& m, double agora, int32_t q, double minimo, int32_t& feitas) {
	int64_t total = 0;
	feitas = 0;
	std::vector<size_t> ord;
	for (size_t i = 0; i < fbids.size(); i++) if (fbids[i].dono == 0 && fbids[i].q > 0 && fbids[i].exp > agora) ord.push_back(i);
	std::stable_sort(ord.begin(), ord.end(), [&](size_t x, size_t y) { return fbids[x].p > fbids[y].p; });
	for (size_t i : ord) {
		if (q <= 0) break;
		Ordem& b = fbids[i];
		if (b.p < minimo) break;
		const int32_t k = std::min(q, b.q);   // a ordem já tem o zeny reservado: paga tudo o que pede (DEC-35)
		if (k <= 0) break;
		b.q -= k; q -= k; feitas += k;
		const int64_t v = std::llround(b.p) * k;
		total += v;
		m.pagou(agora, static_cast<double>(v));
		negocio(m, b.p, k);
		ev(agora, EV_VENDA, b.p, k, Q_VOCE);
	}
	fbids.erase(std::remove_if(fbids.begin(), fbids.end(), [](const Ordem& b) { return b.q <= 0; }), fbids.end());
	sujo = true;
	return total;
}

int64_t Livro::vende_ordem(Motor& m, double agora, uint32_t bid, int32_t q, int32_t& feitas) {
	feitas = 0;
	for (size_t i = 0; i < fbids.size(); i++) {
		Ordem& b = fbids[i];
		if (b.bid != bid || b.dono != 0 || b.exp <= agora) continue;
		const int32_t k = std::min(q, b.q);   // a ordem já tem o zeny reservado (DEC-35)
		if (k <= 0) return 0;
		b.q -= k; feitas = k;
		const int64_t v = std::llround(b.p) * k;
		m.pagou(agora, static_cast<double>(v));
		negocio(m, b.p, k);
		ev(agora, EV_VENDA, b.p, k, Q_VOCE);
		if (b.q <= 0) fbids.erase(fbids.begin() + i);
		sujo = true;
		return v;
	}
	return 0;
}

double Livro::menor_anuncio() const {
	for (const Anuncio& a : asks) if (a.dono == 0) return a.p;
	return 0;
}
int32_t Livro::estoque() const {
	int32_t s = 0;
	for (const Anuncio& a : asks) s += a.q;
	return s;
}
double Livro::media_dias(int32_t n, int32_t hoje) const {
	double s = 0; int64_t q = 0;
	for (const Dia& d : dias) if (d.dia > hoje - n && d.dia <= hoje) { s += d.soma; q += d.q; }
	return q ? s / q : 0;
}

// ================================================================== gravação (binário simples, versão 1)
namespace {
template <class T> void w(std::string& s, const T& v) { s.append(reinterpret_cast<const char*>(&v), sizeof(T)); }
template <class T> bool r(const std::string& s, size_t& i, T& v) {
	if (i + sizeof(T) > s.size()) return false;
	std::memcpy(&v, s.data() + i, sizeof(T)); i += sizeof(T); return true;
}
}

// campo a campo (as structs têm bytes de preenchimento: gravar a struct inteira não é estável)
static void wa(std::string& s, const Anuncio& a) { w(s, a.p); w(s, a.q); w(s, a.min); w(s, a.queda); w(s, a.dias); w(s, a.hora); w(s, a.desde); w(s, a.tipo); w(s, a.dono); w(s, a.refino); w(s, a.cid); w(s, a.ch); }
static bool ra(const std::string& s, size_t& i, Anuncio& a) { return r(s, i, a.p) && r(s, i, a.q) && r(s, i, a.min) && r(s, i, a.queda) && r(s, i, a.dias) && r(s, i, a.hora) && r(s, i, a.desde) && r(s, i, a.tipo) && r(s, i, a.dono) && r(s, i, a.refino) && r(s, i, a.cid) && r(s, i, a.ch); }   // refino era "especial" (0 ou 1): o script manda o certo no boot (anunref, #1281)
static void wo(std::string& s, const Ordem& b) { w(s, b.p); w(s, b.q); w(s, b.exp); w(s, b.desde); w(s, b.dono); w(s, b.bid); }
static bool ro(const std::string& s, size_t& i, Ordem& b) { return r(s, i, b.p) && r(s, i, b.q) && r(s, i, b.exp) && r(s, i, b.desde) && r(s, i, b.dono) && r(s, i, b.bid); }
static void we(std::string& s, const Evento& e) { w(s, e.h); w(s, e.tipo); w(s, e.preco); w(s, e.q); w(s, e.quem); }
static bool re(const std::string& s, size_t& i, Evento& e) { return r(s, i, e.h) && r(s, i, e.tipo) && r(s, i, e.preco) && r(s, i, e.q) && r(s, i, e.quem); }
static void wd(std::string& s, const Dia& d) { w(s, d.dia); w(s, d.soma); w(s, d.q); w(s, d.min); w(s, d.max); w(s, d.anun); }
static bool rd(const std::string& s, size_t& i, Dia& d) { return r(s, i, d.dia) && r(s, i, d.soma) && r(s, i, d.q) && r(s, i, d.min) && r(s, i, d.max) && r(s, i, d.anun); }

std::string Livro::serializa() const {
	std::string s;
	w(s, static_cast<uint8_t>(2));
	w(s, P); w(s, t); w(s, dia_ev); w(s, rng.a); w(s, static_cast<uint32_t>(pend_i)); w(s, vol_dia); w(s, prox_cid);
	w(s, static_cast<uint32_t>(pend.size()));
	for (const auto& e : pend) { w(s, e.first); w(s, e.second.first); w(s, e.second.second); }
	w(s, static_cast<uint32_t>(asks.size())); for (const Anuncio& a : asks) wa(s, a);
	w(s, static_cast<uint32_t>(fbids.size())); for (const Ordem& b : fbids) wo(s, b);
	w(s, static_cast<uint32_t>(eventos.size())); for (const Evento& e : eventos) we(s, e);
	w(s, static_cast<uint32_t>(dias.size())); for (const Dia& d : dias) wd(s, d);
	return s;
}

bool Livro::carrega(const std::string& s) {
	size_t i = 0;
	uint8_t ver = 0; uint32_t n = 0, pi = 0;
	if (!r(s, i, ver) || (ver != 1 && ver != 2)) return false;
	if (!r(s, i, P) || !r(s, i, t) || !r(s, i, dia_ev) || !r(s, i, rng.a) || !r(s, i, pi) || !r(s, i, vol_dia) || !r(s, i, prox_cid)) return false;
	pend_i = pi;
	pend.clear();
	pend_lido = false;
	if (ver >= 2) {
		if (!r(s, i, n)) return false;
		for (uint32_t k = 0; k < n; k++) {
			double hh = 0; uint8_t tp = 0; int32_t q = 0;
			if (!r(s, i, hh) || !r(s, i, tp) || !r(s, i, q)) return false;
			pend.push_back({hh, {tp, q}});
		}
		pend_lido = true;
	}
	asks.clear(); fbids.clear(); eventos.clear(); dias.clear();
	if (!r(s, i, n)) return false;
	for (uint32_t k = 0; k < n; k++) { Anuncio a{}; if (!ra(s, i, a)) return false; asks.push_back(a); }
	if (!r(s, i, n)) return false;
	for (uint32_t k = 0; k < n; k++) { Ordem b{}; if (!ro(s, i, b)) return false; fbids.push_back(b); }
	if (!r(s, i, n)) return false;
	for (uint32_t k = 0; k < n; k++) { Evento e{}; if (!re(s, i, e)) return false; eventos.push_back(e); }
	if (!r(s, i, n)) return false;
	for (uint32_t k = 0; k < n; k++) { Dia d{}; if (!rd(s, i, d)) return false; dias.push_back(d); }
	return i == s.size();
}

} // namespace mercado
