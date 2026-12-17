// Midgard -- Mercado Central: motor da economia (#720). Protocolo: mercado.hpp. Modelo: mercado_core.hpp.
#include "mercado.hpp"

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <ctime>
#include <iomanip>
#include <map>
#include <set>
#include <sstream>
#include <string>
#include <unordered_map>
#include <vector>

#include <common/showmsg.hpp>
#include <common/sql.hpp>
#include <common/timer.hpp>

#include "../battle.hpp"
#include "../map.hpp"
#include "mercado_core.hpp"
#include "midgard.hpp"

namespace midgard {
namespace {

mercado::Motor* g = nullptr;
bool g_timer = false;
std::vector<int32> g_vend, g_comp;   ///< pessoas da rua abertas (o script manda a cada tick)
size_t g_varre = 0;                  ///< próximo item da varredura de fundo
std::unordered_map<int32, std::string> g_pend;   ///< estado gravado de item registrado pelo script (volta quando ele registrar)
constexpr t_tick TICK_MS = 60 * 1000;
constexpr t_tick FLUSH_MS = 30 * 1000;     // #754: grava aos poucos (antes: tudo a cada 5 min)
constexpr size_t FLUSH_LOTE = 150;         // livros por vez (~1 a 4 MB de SQL); o resto fica para os próximos
constexpr size_t VARRE_POR_TICK = 120;   // ~3.400 itens em ~30 min

/// Hora do mercado = hora real + as horas que o Admin adiantou ("Avançar horas", #779), gravadas na config do Midgard
/// (`mercado.relogio_h`, sem schema). Antes do motor em C++ o botão andava a economia pelo relógio do NPC.
double agora() {
	return mercado::horas(static_cast<int64_t>(std::time(nullptr))) + static_cast<double>(config_int("mercado", "relogio_h", 0));
}

bool run(const std::string& sql) {
	if (SQL_ERROR != Sql_QueryStr(mmysql_handle, sql.c_str())) return true;
	Sql_ShowDebug(mmysql_handle);
	return false;
}

std::string hex(const std::string& s) {
	static const char* H = "0123456789ABCDEF";
	std::string o;
	o.reserve(s.size() * 2);
	for (unsigned char c : s) { o += H[c >> 4]; o += H[c & 15]; }
	return o;
}

// ------------------------------------------------------------------ números do Admin -> motor (chave, campo, divisor)
struct Chave { const char* admin; const char* campo; double div; };
const Chave CHAVES[] = {
	{"mundo_cacadores", "cacadores", 1}, {"mundo_abates", "abates_dia", 1}, {"farm_pct", "farm", 100}, {"farm_abates", "farm_abates", 1},
	{"farm_peso_pct", "farm_peso", 100}, {"album_dia", "album_dia", 1}, {"album_mvp_pct", "album_mvp", 100}, {"mvp_mortes_dia", "mvp_dia", 10},
	{"vend_guarda_carta_pct", "guarda_carta", 100}, {"vend_guarda_pct", "guarda", 100}, {"vend_pressa_pct", "pressa", 100},
	{"vend_ganancia_pct", "ganancia", 100}, {"vend_pedida_pct", "pedida", 100}, {"vend_resist", "aceita_exp", 10},
	{"min_carta_de", "reserva_unico_min", 100}, {"min_carta_ate", "reserva_unico_max", 100},
	{"min_pilha_de", "reserva_pilha_min", 100}, {"min_pilha_ate", "reserva_pilha_max", 100},
	{"demanda_pct", "demanda", 100}, {"com_variacao_pct", "teto_sigma", 100}, {"com_navega_pct", "navega", 100},
	{"com_ordem_pct", "deixa_ordem", 100}, {"com_barato_pct", "elasticidade", 100},
	{"lote_k_pct", "lote_k", 100}, {"lote_valor_base", "lote_valor_base", 1},
	{"lote_max", "lote_max", 1}, {"atacado_pct", "atacado", 100},
	{"carta_preco_pct", "carta_mult", 100}, {"carta_mvp_preco_pct", "carta_mvp_mult", 100},
	{"costume_preco_pct", "costume_mult", 100}, {"shadow_preco_pct", "shadow_mult", 100},
};

/// Rates do servidor (battle_config, ×100): o mundo fake dropa com eles. Muda só se o app mudou e o map reiniciou.
void sincroniza_rates() {
	const std::pair<const char*, int32> r[] = {
		{"rate_item", battle_config.item_rate_common}, {"rate_equip", battle_config.item_rate_equip},
		{"rate_card", battle_config.item_rate_card}, {"rate_card_mvp", battle_config.item_rate_card_mvp},
	};
	for (auto& [k, v] : r) {
		double atual = 0;
		if (g->P.get(k, atual) && v > 0 && std::fabs(atual - v / 100.0) > 1e-9) g->set(k, v / 100.0);
	}
}

// ------------------------------------------------------------------ banco
void grava_meta() {
	std::ostringstream pago, av;
	for (auto& [dia, v] : g->pago) pago << dia << ':' << std::llround(v) << ';';
	for (const auto& a : g->avisos) av << a.tipo << ':' << a.n << ':' << a.item << ':' << a.q << ':' << a.preco << ';';
	run("REPLACE INTO `midgard_mercado_meta` (`id`, `mundo`, `nivel`, `pago`, `avisos`) VALUES (1, " + std::to_string(g->mundo) + ", "
		+ std::to_string(g->nivel) + ", '" + pago.str() + "', '" + av.str() + "')");
}

size_t grava(bool tudo, size_t max_livros = SIZE_MAX) {
	if (!g) return 0;
	const t_tick t0 = gettick();
	size_t n = 0, bytes = 0;
	std::string sql;
	auto despeja = [&]() {
		if (sql.empty()) return;
		run("REPLACE INTO `midgard_mercado_item` (`item_id`, `estado`) VALUES " + sql);
		sql.clear();
	};
	std::vector<mercado::Livro*> lote;
	auto despeja2 = [&]() {
		if (sql.empty()) return;
		if (run("REPLACE INTO `midgard_mercado_item` (`item_id`, `estado`) VALUES " + sql))
			for (auto* l : lote) l->sujo = false;   // só depois de gravar: se falhar, tenta de novo no próximo
		sql.clear();
		lote.clear();
	};
	for (auto& [id, l] : g->livros) {
		if (!l.sujo && !tudo) continue;
		if (n >= max_livros) break;
		if (!sql.empty()) sql += ',';
		sql += "(" + std::to_string(id) + ",UNHEX('" + hex(l.serializa()) + "'))";
		lote.push_back(&l);
		n++;
		if (sql.size() > 2 * 1024 * 1024) { bytes += sql.size(); despeja2(); }
	}
	bytes += sql.size();
	despeja2();
	(void)despeja;
	grava_meta();
	// #754: medida de cada gravação que pesou (DESEMPENHO.md: nada longo no thread do map-server)
	const t_tick ms = DIFF_TICK(gettick(), t0);
	if (ms >= 50) ShowStatus("Mercado: gravou %u itens (%u KB de SQL) em %d ms.\n", static_cast<uint32>(n),
		static_cast<uint32>(bytes / 1024), static_cast<int32>(ms));
	return n;
}

/// Grava agora os livros de uns itens (ação do jogador, avisos entregues): uma queda não refaz o que já foi pago.
void grava_itens(const std::set<int32>& ids) {
	if (!g || ids.empty()) return;
	std::string sql;
	std::vector<mercado::Livro*> lote;
	for (int32 id : ids) {
		auto it = g->livros.find(id);
		if (it == g->livros.end()) continue;
		if (!sql.empty()) sql += ',';
		sql += "(" + std::to_string(id) + ",UNHEX('" + hex(it->second.serializa()) + "'))";
		lote.push_back(&it->second);
	}
	if (!sql.empty() && run("REPLACE INTO `midgard_mercado_item` (`item_id`, `estado`) VALUES " + sql))
		for (auto* l : lote) l->sujo = false;
	grava_meta();
}

void carrega() {
	if (SQL_ERROR == Sql_Query(mmysql_handle, "SELECT `mundo`, `nivel`, `pago`, `avisos` FROM `midgard_mercado_meta` WHERE `id` = 1")) {
		Sql_ShowDebug(mmysql_handle);
	} else if (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		char* d = nullptr;
		Sql_GetData(mmysql_handle, 0, &d, nullptr); g->mundo = static_cast<uint32>(std::strtoul(d, nullptr, 10));
		Sql_GetData(mmysql_handle, 1, &d, nullptr); g->nivel = std::atoi(d);
		Sql_GetData(mmysql_handle, 2, &d, nullptr);
		{
			std::stringstream ss(d ? d : ""); std::string t;
			while (std::getline(ss, t, ';')) { const size_t c = t.find(':'); if (c != std::string::npos) g->pago[std::atoi(t.c_str())] = std::atof(t.c_str() + c + 1); }
		}
		Sql_GetData(mmysql_handle, 3, &d, nullptr);
		{
			// avisos que o motor gerou e o script ainda não tinha pegado quando o servidor desligou
			std::stringstream ss(d ? d : ""); std::string t;
			while (std::getline(ss, t, ';')) {
				if (t.size() < 3) continue;
				mercado::Aviso a{t[0], 0, 0, 0, 0};
				std::sscanf(t.c_str() + 2, "%lld:%d:%d:%lld", reinterpret_cast<long long*>(&a.n), &a.item, &a.q, reinterpret_cast<long long*>(&a.preco));
				g->avisos.push_back(a);
			}
		}
	} else {
		g->mundo = static_cast<uint32>(std::time(nullptr)) * 2654435761u ^ 0x5EED1234u;   // primeira vez: mundo novo
	}
	Sql_FreeResult(mmysql_handle);
	if (SQL_ERROR == Sql_Query(mmysql_handle, "SELECT `item_id`, `estado` FROM `midgard_mercado_item`")) { Sql_ShowDebug(mmysql_handle); return; }
	size_t ok = 0, ruim = 0;
	std::vector<std::pair<int32, std::string>> rows;
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		char* d = nullptr; size_t len = 0;
		Sql_GetData(mmysql_handle, 0, &d, nullptr);
		const int32 id = std::atoi(d);
		Sql_GetData(mmysql_handle, 1, &d, &len);
		rows.emplace_back(id, std::string(d, len));
	}
	Sql_FreeResult(mmysql_handle);
	for (auto& [id, st] : rows) {
		auto ix = g->D->idx.find(id);
		if (ix == g->D->idx.end()) { g_pend[id] = st; continue; }   // item registrado pelo script: volta quando ele registrar de novo
		mercado::Livro& l = g->livros[id];
		l.init(*g, ix->second);
		if (l.carrega(st)) { l.restaura(*g); l.sem_duplicatas(); ok++; } else { g->livros.erase(id); ruim++; }
	}
	ShowStatus("Mercado: %u itens carregados, %u esperando o script registrar, %u ignorados.\n", static_cast<uint32>(ok),
		static_cast<uint32>(g_pend.size()), static_cast<uint32>(ruim));
}

// ------------------------------------------------------------------ relógio
TIMER_FUNC(tick_timer) {
	if (!g) return 0;
	sincroniza_rates();
	const double h = agora();
	// itens em que o jogador tem anúncio ou ordem: andam a cada minuto (avisos chegam rápido)
	for (auto& [id, l] : g->livros) {
		bool jog = false;
		for (const auto& a : l.asks) if (a.dono) { jog = true; break; }
		if (!jog) for (const auto& b : l.fbids) if (b.dono) { jog = true; break; }
		if (jog) l.avanca(*g, h);
	}
	// varredura de fundo: os outros andam aos poucos (lista, rua, tooltip veem o mercado vivo)
	const size_t n = g->D->itens.size();
	for (size_t k = 0; k < VARRE_POR_TICK && n; k++) {
		g->livro(g->D->itens[g_varre % n].id, h);
		g_varre = (g_varre + 1) % n;
	}
	return 0;
}

TIMER_FUNC(flush_timer) {
	grava(false, FLUSH_LOTE);
	return 0;
}

// ------------------------------------------------------------------ respostas
uint32 mistura(int32 item, uint32 cid) { uint32 z = static_cast<uint32>(item) * 0x9E3779B1u ^ cid * 0x85EBCA77u; z ^= z >> 15; z *= 0x2C1B3C6Du; return z ^ (z >> 12); }
int32 pessoa_venda(int32 item, uint32 cid) { return g_vend.empty() ? 0 : g_vend[mistura(item, cid) % g_vend.size()]; }
int32 pessoa_compra(int32 item, uint32 bid) { return g_comp.empty() ? 0 : g_comp[mistura(item, bid) % g_comp.size()]; }
int64 r(double v) { return std::llround(v); }
int32 var_mil(const mercado::Livro& l) {
	const double m = l.media_dias(7, static_cast<int32>(std::floor(agora() / 24)));
	return m > 0 ? static_cast<int32>(std::lround(l.P / m * 1000)) : 1000;
}
std::vector<int32> ints(const std::string& s) {
	std::vector<int32> v;
	std::stringstream ss(s);
	std::string t;
	while (std::getline(ss, t, ',')) if (!t.empty()) v.push_back(std::atoi(t.c_str()));
	return v;
}
double lam(int32 id) {
	auto ix = g->D->idx.find(id);
	g->garante_fontes();
	return ix == g->D->idx.end() || static_cast<size_t>(ix->second) >= g->fs.size() ? 0 : mercado::lam_fontes(g->fs[ix->second]);
}

std::string json_item(mercado::Livro& l, int32 pagina) {
	const double h = agora();
	std::ostringstream o;
	o << std::fixed << std::setprecision(3);
	o << "{\"P\":" << r(l.P) << ",\"V\":" << r(l.V) << ",\"npc\":" << l.npc << ",\"piso\":" << l.piso
	  << ",\"lam\":" << lam(l.id) << ",\"D\":" << l.D << ",\"t\":" << h << ",\"a\":[";
	size_t k = 0;
	for (const auto& a : l.asks) {
		if (a.dono) continue;
		if (k++) o << ',';
		o << '[' << r(a.p) << ',' << a.q << ',' << r(a.desde) << ',' << a.cid << ',' << pessoa_venda(l.id, a.cid) << ']';
		if (k >= 60) break;
	}
	o << "],\"b\":[";
	std::vector<const mercado::Ordem*> bs;
	for (const auto& b : l.fbids) if (!b.dono && b.exp > h && b.q > 0) bs.push_back(&b);
	std::sort(bs.begin(), bs.end(), [](auto* x, auto* y) { return x->p > y->p; });
	k = 0;
	for (const auto* b : bs) { if (k++) o << ','; o << '[' << r(b->p) << ',' << b->q << ',' << r(b->desde) << ',' << r(b->exp) << ']'; if (k >= 60) break; }
	o << "],\"d\":[";
	k = 0;
	for (const auto& d : l.dias) {
		if (k++) o << ',';
		o << '[' << d.dia << ',' << (d.q ? r(d.soma / d.q) : 0) << ',' << d.min << ',' << d.max << ',' << d.q << ',' << d.anun << ']';
	}
	o << "],\"e\":[";
	const size_t por = 100, ini = static_cast<size_t>(std::max(0, pagina)) * por;
	k = 0;
	for (size_t i = ini; i < l.eventos.size() && k < por; i++, k++) {
		const auto& e = l.eventos[l.eventos.size() - 1 - i];   // mais novo primeiro
		if (k) o << ',';
		o << '[' << e.h << ',' << static_cast<int>(e.tipo) << ',' << e.preco << ',' << e.q << ',' << static_cast<int>(e.quem) << ']';
	}
	o << "],\"en\":" << l.eventos.size() << '}';
	return o.str();
}

std::string arg(const std::vector<std::string>& a, size_t i) { return i < a.size() ? a[i] : std::string(); }
int32 iarg(const std::vector<std::string>& a, size_t i) { return std::atoi(arg(a, i).c_str()); }
int64 larg(const std::vector<std::string>& a, size_t i) { return std::atoll(arg(a, i).c_str()); }

}  // namespace

void mercado_init() {
	if (!ready()) return;
	delete g;
	g = new mercado::Motor();
	g_pend.clear();
	sincroniza_rates();
	g->recalcula_fontes();   // antes de carregar: restaurar o dia em andamento refaz os vendedores dele
	carrega();
	// todos os itens acordam já no boot (~1 s para os ~3.600 com 14 dias de mercado), em vez de esperar a varredura de
	// 30 min: a lista, a rua e as ofertas aparecem cheias logo que o servidor sobe
	{
		const double h = agora();
		for (const auto& x : g->D->itens) g->livro(x.id, h);
		ShowStatus("Mercado: %u itens em andamento.\n", static_cast<uint32>(g->livros.size()));
	}
	if (!g_timer) {
		add_timer_func_list(tick_timer, "mercado_tick_timer");
		add_timer_func_list(flush_timer, "mercado_flush_timer");
		add_timer_interval(gettick() + TICK_MS, tick_timer, 0, 0, TICK_MS);
		add_timer_interval(gettick() + FLUSH_MS, flush_timer, 0, 0, FLUSH_MS);
		g_timer = true;
	}
}

void mercado_final() {
	if (g) {
		const size_t n = grava(false);
		ShowStatus("Mercado: %u itens gravados ao desligar.\n", static_cast<uint32>(n));
	}
	delete g;
	g = nullptr;
}

std::string mercado_api(const std::string& op, const std::vector<std::string>& a) {
	if (!g) return "err|Motor do mercado desligado (Midgard não está pronto).";
	const double h = agora();
	std::ostringstream o;
	if (op == "acompanha") return std::to_string(g->acompanha_valores());   // #769: depois de mandar todos os números
	if (op == "cfg") {
		for (const Chave& c : CHAVES)
			if (arg(a, 0) == c.admin) { g->set(c.campo, larg(a, 1) / c.div); return "ok"; }
		return "err|Ajuste desconhecido: " + arg(a, 0);
	}
	if (op == "nivel") return std::to_string(g->nivel);   // DEC-35: só lê (migração dos números "por nível" no NPC)
	if (op == "avanca") {
		// #779: "Avançar horas" do Admin. Adianta o relógio do mercado de vez e anda todos os livros até a hora nova
		// (sorteio fixo por item e dia: pular N horas dá o mesmo estado que andar hora a hora).
		const int32 n = std::clamp(iarg(a, 0), 1, 168);
		const int64 novo = config_int("mercado", "relogio_h", 0) + n;
		if (!set_config_int("mercado", "relogio_h", novo, "admin"))
			return "err|Não consegui gravar o relógio do mercado.";
		const t_tick t0 = gettick();
		const double ate = agora();
		for (auto& [id, l] : g->livros) l.avanca(*g, ate);
		ShowStatus("Mercado: relógio adiantado %d h (agora %lld h à frente do real); %u livros andaram em %d ms.\n", n,
			static_cast<long long>(novo), static_cast<uint32>(g->livros.size()), static_cast<int32>(DIFF_TICK(gettick(), t0)));
		return "ok|" + std::to_string(novo);
	}
	if (op == "lojas") {
		g_vend = ints(arg(a, 0)); g_comp = ints(arg(a, 1));
		std::sort(g_vend.begin(), g_vend.end()); std::sort(g_comp.begin(), g_comp.end());
		return "ok";
	}
	if (op == "registra") {
		const int32 id = iarg(a, 0);
		g->registra(id, static_cast<double>(larg(a, 1)), iarg(a, 2), iarg(a, 3) != 0, static_cast<uint8>(std::clamp(iarg(a, 4), 0, 2)));
		auto pe = g_pend.find(id);
		if (pe != g_pend.end() && !g->livros.count(id)) {
			mercado::Livro& l = g->livros[id];
			l.init(*g, g->D->idx.at(id));
			if (l.carrega(pe->second)) { l.restaura(*g); l.sem_duplicatas(); g->acompanha_valor(l); } else g->livros.erase(id);
			g_pend.erase(pe);
		}
		return "ok";
	}
	if (op == "ajuste") {
		mercado::Ajuste aj;
		aj.V = static_cast<double>(larg(a, 1)); aj.D = larg(a, 2) < 0 ? -1 : larg(a, 2) / 100.0; aj.extra = std::max<int64>(0, larg(a, 3)) / 100.0;
		g->ajusta(iarg(a, 0), aj);
		return "ok";
	}
	if (op == "p") { auto* l = g->livro(iarg(a, 0), h); return std::to_string(l ? r(l->P) : 0); }
	if (op == "info") {
		auto* l = g->livro(iarg(a, 0), h);
		if (!l) return "0|0|0|1000|0";
		o << r(l->P) << '|' << r(l->menor_anuncio()) << '|' << l->estoque() << '|' << var_mil(*l) << '|' << r(l->D * 100);
		return o.str();
	}
	if (op == "precos") {
		size_t k = 0;
		for (int32 id : ints(arg(a, 0))) {
			auto* l = g->livro(id, h);
			if (!l) continue;
			if (k++) o << ';';
			o << id << ',' << r(l->P);
		}
		return o.str();
	}
	if (op == "ref") {
		auto* l = g->livro(iarg(a, 0), h);
		if (!l) return "0|0|0|0|0|0";
		double bo = 0; int32 bq = 0;
		for (const auto& b : l->fbids) if (!b.dono && b.exp > h && b.p > bo) { bo = b.p; bq = b.q; }
		o << r(l->P) << '|' << r(l->menor_anuncio()) << '|' << r(bo) << '|' << bq << '|' << r(l->D * 100) << '|' << r(lam(l->id) * 1000);
		return o.str();
	}
	if (op == "lista") {
		size_t k = 0;
		for (auto& [id, l] : g->livros) {
			double mn = 0; int32 q = 0, n = 0;
			for (const auto& x : l.asks) if (!x.dono) { if (!n || x.p < mn) mn = x.p; q += x.q; n++; }
			if (!n) continue;
			if (k++) o << ';';
			o << id << ',' << r(mn) << ',' << q << ',' << n << ',' << var_mil(l);
		}
		return o.str();
	}
	if (op == "ofertas") {
		auto* l = g->livro(iarg(a, 0), h);
		if (!l) return "";
		size_t k = 0;
		for (const auto& x : l->asks) {
			if (x.dono) continue;
			if (k++) o << ';';
			o << pessoa_venda(l->id, x.cid) << ':' << x.cid << ':' << x.q << ':' << r(x.p);
			if (k >= 60) break;   // as 60 mais baratas (a lista está em ordem de preço)
		}
		return o.str();
	}
	if (op == "loja") {
		const int32 v = iarg(a, 0);
		size_t k = 0;
		for (auto& [id, l] : g->livros) {
			if (v > 1000) {
				for (const auto& b : l.fbids) if (!b.dono && b.exp > h && b.q > 0 && pessoa_compra(id, b.bid) == v) {
					if (k++) o << ';';
					o << id << ':' << b.bid << ':' << b.q << ':' << r(b.p);
				}
			} else {
				for (const auto& x : l.asks) if (!x.dono && pessoa_venda(id, x.cid) == v) {
					if (k++) o << ';';
					o << id << ':' << x.cid << ':' << x.q << ':' << r(x.p);
				}
			}
		}
		return o.str();
	}
	if (op == "ordens") {
		// ordens <ids da mochila "1,2,3">: as ordens dos itens que o jogador tem vêm TODAS e primeiro; o resto das 400 vagas
		// leva a melhor ordem de cada item, alternando as categorias (antes, as 400 de maior valor eram só cartas).
		struct B { int32 pessoa, item; uint32 bid; int32 q; int64 p; uint8 cat; };
		std::set<int32> tem;
		{ std::istringstream ss(arg(a, 0)); std::string t; while (std::getline(ss, t, ',')) if (!t.empty()) tem.insert(std::atoi(t.c_str())); }
		std::vector<B> bs, deles;
		std::map<uint8, std::vector<B>> porcat;   // melhor ordem de cada item, por categoria
		for (auto& [id, l] : g->livros) {
			const mercado::ItemDef& x = g->D->itens[l.ix];
			const mercado::Ordem* melhor = nullptr;
			for (const auto& b : l.fbids) {
				if (b.dono || b.exp <= h || b.q <= 0) continue;
				if (tem.count(id)) deles.push_back({pessoa_compra(id, b.bid), id, b.bid, b.q, r(b.p), x.cat});
				else if (!melhor || b.p > melhor->p) melhor = &b;
			}
			if (melhor) porcat[x.cat].push_back({pessoa_compra(id, melhor->bid), id, melhor->bid, melhor->q, r(melhor->p), x.cat});
		}
		const auto valor = [](const B& x, const B& y) { return x.p * x.q > y.p * y.q; };
		std::sort(deles.begin(), deles.end(), valor);
		bs = deles;
		if (bs.size() > 600) bs.resize(600);   // mochila cheia de itens com muitas ordens: a resposta não cresce sem fim
		for (auto& [c, v] : porcat) std::sort(v.begin(), v.end(), valor);
		for (size_t i = 0; bs.size() < 400; i++) {
			bool algum = false;
			for (auto& [c, v] : porcat) if (i < v.size() && bs.size() < 400) { bs.push_back(v[i]); algum = true; }
			if (!algum) break;
		}
		size_t k = 0;
		for (const B& b : bs) { if (k++) o << ';'; o << b.pessoa << ':' << b.item << ':' << b.bid << ':' << b.q << ':' << b.p; }
		return o.str();
	}
	if (op == "ver") {   // anúncio fake (sem comprar): "qtd:preço" ou "0:0"
		auto* l = g->livro(iarg(a, 0), h);
		if (l) for (const auto& x : l->asks) if (!x.dono && x.cid == static_cast<uint32>(larg(a, 1))) { o << x.q << ':' << r(x.p); return o.str(); }
		return "0:0";
	}
	if (op == "ver_ordem") {   // ordem fake (sem vender): "qtd:preço" ou "0:0"
		auto* l = g->livro(iarg(a, 0), h);
		if (l) for (const auto& b : l->fbids) if (!b.dono && b.exp > h && b.bid == static_cast<uint32>(larg(a, 1))) { o << b.q << ':' << r(b.p); return o.str(); }
		return "0:0";
	}
	if (op == "pago") return std::to_string(r(g->pago_dia(h)));   // zeny que os comerciantes pagaram hoje (estatística; sem teto, DEC-35)
	if (op == "compra") {
		auto* l = g->livro(iarg(a, 0), h);
		if (!l) return "0:0";
		double preco = 0;
		const int32 q = l->compra(*g, h, static_cast<uint32>(larg(a, 1)), iarg(a, 2), preco);
		grava_itens({l->id});
		o << q << ':' << r(preco);
		return o.str();
	}
	if (op == "vende") {
		auto* l = g->livro(iarg(a, 0), h);
		if (!l) return "0:0";
		int32 feitas = 0;
		const int64 total = l->vende_ordem(*g, h, static_cast<uint32>(larg(a, 1)), iarg(a, 2), feitas);
		grava_itens({l->id});
		o << feitas << ':' << total;
		return o.str();
	}
	if (op == "anuncio") {
		auto* l = g->livro(iarg(a, 1), h);
		if (!l) return "err|item";
		l->anuncio_jogador(*g, h, larg(a, 0), iarg(a, 2), static_cast<double>(larg(a, 3)), iarg(a, 4) != 0);
		grava_itens({l->id});
		return "ok";
	}
	if (op == "ordem") {
		auto* l = g->livro(iarg(a, 1), h);
		if (!l) return "err|item";
		l->ordem_jogador(*g, h, larg(a, 0), iarg(a, 2), static_cast<double>(larg(a, 3)));
		grava_itens({l->id});
		return "ok";
	}
	if (op == "cancela") {
		auto* l = g->livro(iarg(a, 2), h);
		if (!l) return "0";
		const int32 q = l->cancela(arg(a, 0) == "a" ? 'a' : 'o', larg(a, 1));
		grava_itens({l->id});
		return std::to_string(q);
	}
	if (op == "avisos") {
		size_t k = 0;
		std::set<int32> itens;
		for (const auto& v : g->avisos) {
			if (k++) o << ';';
			o << v.tipo << ':' << v.n << ':' << v.item << ':' << v.q << ':' << v.preco;
			itens.insert(v.item);
		}
		g->avisos.clear();
		grava_itens(itens);   // o script vai pagar/entregar isto: o livro tem de ficar gravado sem essas unidades
		return o.str();
	}
	if (op == "item") {
		auto* l = g->livro(iarg(a, 0), h);
		if (!l) return "{}";
		return json_item(*l, iarg(a, 1));
	}
	if (op == "dbg") {
		auto* l = g->livro(iarg(a, 0), h);
		if (!l) return "não negociado";
		o << "P=" << r(l->P) << " V=" << r(l->V) << " D=" << l->D << "/dia aparece=" << lam(l->id) << "/dia anúncios=" << l->asks.size()
		  << " ordens=" << l->fbids.size() << " eventos=" << l->eventos.size() << " t=" << l->t << " livros=" << g->livros.size()
		  << " pago hoje=" << r(g->pago_dia(h));
		return o.str();
	}
	if (op == "salva") return "ok|" + std::to_string(grava(true));
	return "err|Pedido desconhecido do motor: " + op;
}

}  // namespace midgard
