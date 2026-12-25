// Núcleo do Mercado Central (#720). C++ puro, sem rAthena: compilado no map-server (módulo Midgard `mercado`),
// no teste nativo (teste.cpp) e, com emscripten, em WebAssembly para o Simulador. Especificação: docs/mercado/MOTOR.md.
// Modelo de referência: docs/mercado/simulador/modelo.js (mudou aqui, muda lá).
#pragma once
#include <cstdint>
#include <functional>
#include <deque>
#include <map>
#include <string>
#include <unordered_map>
#include <vector>

namespace mercado {

// ------------------------------------------------------------------ números (os mesmos do PADRAO do modelo.js)
struct Params {
	// mundo
	double cacadores = 1000, abates_dia = 1000, farm = 0.25, farm_abates = 600, farm_peso = 0.5;
	double album_dia = 20, album_mvp = 0.10, mvp_dia = 3;
	double nivel_min = 10, nivel_moda = 110, nivel_max = 175;
	// rates do servidor (item_rate_* / 100)
	double rate_item = 5, rate_equip = 5, rate_card = 5, rate_card_mvp = 20;
	// preço de referência
	double drop_ref = 5, escassez = 0.5, carta_mult = 5, carta_mvp_mult = 10;
	// costumes e shadow gear (#769): a tabela kRO é de item de cash (costume mediana 23 mi); multiplica o valor
	double costume_mult = 0.02, shadow_mult = 0.20;
	// vendedores
	double guarda_carta = 0.20, guarda = 0.10, pressa = 0.30, ganancia = 0.12, pedida = 0.06, aceita_exp = 1.5;
	double reserva_unico_min = 0.30, reserva_unico_max = 0.60, reserva_pilha_min = 0.10, reserva_pilha_max = 0.30;
	// comerciantes
	double demanda = 1, teto_sigma = 0.35, navega = 0.30, deixa_ordem = 0.40, elasticidade = 0.5, elastico_max = 4;
	double peso_negocio = 0.10;
	// compras dos anúncios do jogador (#214). Sem teto diário e sem nível do personagem (DEC-35): o limite é a demanda
	// #1281: peça refinada do jogador vale o item limpo + esta parte do custo do refino na Forja (abaixo de 1: refinar para vender não dá lucro)
	double refino_pct = 0.80;
	double lote_k = 0.5, lote_valor_base = 75000, lote_max = 50, atacado = 0.10;
	// catch-up: no máximo tantos dias simulados de uma vez por item (servidor parado muito tempo)
	double catchup_dias = 14;
	/// true se a oferta (fontes) depende do campo que mudou
	static bool do_mundo(const std::string& chave);
	bool set(const std::string& chave, double v);
	bool get(const std::string& chave, double& v) const;
};

// ------------------------------------------------------------------ gerador (mulberry32, igual ao modelo.js)
struct Rng {
	uint32_t a = 0;
	explicit Rng(uint32_t s = 0) : a(s) {}
	double operator()();
	double uniform(double x, double y) { return x + (y - x) * (*this)(); }
	double gauss(double mu, double s);
	int32_t inteiro(int32_t n) { return static_cast<int32_t>((*this)() * n); }
	int32_t poisson(double lam);
};
uint32_t semente(uint32_t mundo, int32_t item, int32_t dia);

// ------------------------------------------------------------------ dados do mundo
enum Cat : uint8_t { ARMA, EQUIP, ACESSORIO, VISUAL, CARTA, PET, CONSUMIVEL, MATERIAL, MUNICAO };
struct ItemDef { int32_t id; double kro; int32_t npc; double d; uint8_t cat; uint8_t cls; bool mvp; bool unitario; double vfix = 0; uint8_t grupo = 0;
	bool criado = false, fora = false; };  // vfix: valor dado pelo script (item fora da tabela) ou no editor (criado, #1072); fora: saiu de venda
enum Grupo : uint8_t { G_NORMAL, G_COSTUME, G_SHADOW };   // #769: multiplicador de preço próprio
struct Dados {
	std::vector<ItemDef> itens;
	std::unordered_map<int32_t, int32_t> idx;       // id -> índice em itens
	const ItemDef* item(int32_t id) const { auto it = idx.find(id); return it == idx.end() ? nullptr : &itens[it->second]; }
	static const Dados& padrao();                   // os do mercado_dados.hpp
};
struct Fonte { double r; double mu; };              // vendedores/dia; lote = Poisson(mu) >= 1 (mu 0: lote 1)
/// Oferta de cada item (índice como em Dados::itens), esperado do mundo calculado direto (#735).
/// O que mudou no mundo depois da tabela (#1072): drops editados de monstro do jogo e monstros criados no editor. Vazio = só a tabela.
struct DropVivo { int32_t item; double p; };        // chance final (0 a 1), já com as rates do servidor
struct Nasce { std::string mapa; int32_t q; double por_dia; };   // por_dia: quantos podem morrer lá num dia (quantidade × 24 h ÷ tempo para renascer)
struct MobVivo { int32_t lv = 1; bool mvp = false; std::vector<DropVivo> drops; std::vector<Nasce> nasce; };   // do jogo: só `drops` vale (a lista inteira)
using Mundo = std::map<int32_t, MobVivo>;           // id do monstro
std::vector<std::vector<Fonte>> fontes(const Dados& D, const Params& P, const Mundo& vivo = {});
double lam_fontes(const std::vector<Fonte>& fs);   // unidades/dia

// ------------------------------------------------------------------ livro
enum TipoVend : uint8_t { PRESSA, GANANCIOSO, PACIENTE, JOGADOR };
struct Anuncio { double p; int32_t q; double min, queda, dias, hora, desde; uint8_t tipo; int64_t dono; uint8_t refino; uint32_t cid; int32_t ch = -1; };  // ch: índice em `chegadas` (Simulador) ou -1
struct Ordem { double p; int32_t q; double exp, desde; int64_t dono; uint32_t bid = 0; };  // dono 0 = fake; senão ordem o.<n> do jogador; bid = número
enum TipoEv : uint8_t { EV_VENDA, EV_ANUNCIO, EV_RETIRADO, EV_ORDEM };
enum Quem : uint8_t { Q_NADA, Q_COMERCIANTE, Q_ORDEM, Q_SUA_ORDEM, Q_VOCE };
struct Evento { double h; uint8_t tipo; int64_t preco; int32_t q; uint8_t quem; };
struct Dia { int32_t dia; double soma; int64_t q, min, max, anun; };
/// Aviso para o script: 'a' anúncio vendeu, 'o' ordem encheu, 'c' ordem comprou da lista na criação.
struct Aviso { char tipo; int64_t n; int32_t item; int32_t q; int64_t preco; };
/// Destino de uma unidade que apareceu (Simulador): o que aconteceu com ela.
enum Destino : uint8_t { D_NENHUM, D_NPC, D_GUARDOU, D_ORDEM_FAKE, D_ORDEM_JOG, D_COMERCIANTE, D_DESISTIU };
struct Chegada { double hora; uint8_t destino; double desde; double vida; };

class Motor;

class Livro {
public:
	int32_t id = 0, ix = 0;
	double V = 0, P = 0, D = 0;
	int64_t npc = 0, piso = 1;
	double t = -1;                          // simulado até (horas da época)
	int32_t dia_ev = -1;                    // dia cujos eventos estão em `pend`
	Rng rng;
	std::vector<std::pair<double, std::pair<uint8_t, int32_t>>> pend;  // (hora, (tipo 0 vendedor/1 comprador/2 revisão, lote))
	size_t pend_i = 0;
	bool pend_lido = false;                 // a lista do dia veio da gravação (v2)
	std::vector<Anuncio> asks;              // em ordem de preço
	std::vector<Ordem> fbids;               // fake e do jogador
	std::deque<Evento> eventos;             // últimos 90 dias (no máximo MAX_EVENTOS)
	static const size_t MAX_EVENTOS = 1500;
	std::deque<Dia> dias;                   // resumo diário, últimos 90
	std::vector<Chegada> chegadas;          // só com `registrar_chegadas` (Simulador)
	bool registrar_chegadas = false;
	bool sujo = false;
	double vol_dia = 0;
	uint32_t prox_cid = 1;                  // número do próximo anúncio deste item (vai na gravação)

	void init(Motor& m, int32_t ix);
	void avanca(Motor& m, double ate);
	// ações do jogador (o tempo já andou até `agora`)
	void anuncio_jogador(Motor& m, double agora, int64_t n, int32_t q, double preco, int32_t refino);
	void ordem_jogador(Motor& m, double agora, int64_t n, int32_t q, double preco);
	int32_t cancela(char tipo, int64_t n);                 // devolve o que sobrou
	void sem_duplicatas();                                 // uma entrada por anúncio/ordem do jogador (a mais recente)
	int32_t compra(Motor& m, double agora, uint32_t cid, int32_t q, double& preco);  // compra um anúncio fake
	int64_t vende(Motor& m, double agora, int32_t q, double minimo, int32_t& feitas); // vende para ordens fake
	int64_t vende_ordem(Motor& m, double agora, uint32_t bid, int32_t q, int32_t& feitas); // vende para UMA ordem fake (loja de compra da rua)
	// leitura
	double menor_anuncio() const;
	int32_t estoque() const;
	double media_dias(int32_t n, int32_t hoje) const;      // média dos negócios nos últimos n dias (0 = sem)
	std::string serializa() const;
	bool carrega(const std::string& s);
	/// Depois de carregar: refaz os eventos do dia em andamento e volta o sorteio para onde estava.
	void restaura(Motor& m);

	// eventos internos (públicos para o teste)
	void chega_vendedor(Motor& m, double hora, int32_t q);
	void chega_comprador(Motor& m, double hora);
	void revisa(Motor& m, double hora);
	void fim_do_dia(int32_t dia);
private:
	void gera_dia(Motor& m, int32_t dia);
	void negocio(Motor& m, double preco, int32_t q);
	void ev(double h, uint8_t tipo, double preco, int32_t q, uint8_t quem = Q_NADA);
	bool aceita(const Motor& m, double bid, const Anuncio& a);
	void vende_para_ordens(Motor& m, Anuncio& a, double hora);
	void fim(Anuncio& a, double hora, uint8_t destino);
	void insere(const Anuncio& a);
};

/// Ajuste do Admin para um item (Preço de itens): valor, comerciantes/dia e oferta de fora do drop (vendedores/dia, lote 1). -1 = da tabela.
struct Ajuste { double V = -1, D = -1, extra = 0; };

class Motor {
public:
	Dados dados = Dados::padrao();          // cópia: o script registra itens que a tabela não tem
	const Dados* D = &dados;
	Motor() = default;
	Motor(const Motor&) = delete;
	Motor& operator=(const Motor&) = delete;
	std::unordered_map<int32_t, Ajuste> ajustes;
	Params P;
	uint32_t mundo = 0x5EED1234;
	int32_t nivel = 50;                     // só para a migração dos números antigos "por nível" (DEC-35); o motor não usa
	std::vector<std::vector<Fonte>> fs;
	std::unordered_map<int32_t, Livro> livros;
	std::vector<Aviso> avisos;
	std::map<int32_t, double> pago;         // zeny pago ao jogador por dia (só estatística); os últimos 15 dias

	/// Custo médio (zeny + minério) de levar o item de +0 a +refino. Quem sabe é a Forja; sem ela (teste nativo), refino não vale nada.
	std::function<double(int32_t id, int32_t refino)> custo_refino;
	double extra_refino(int32_t id, int32_t refino) const { return refino > 0 && custo_refino ? P.refino_pct * custo_refino(id, refino) : 0; }

	bool fontes_velhas = false;             // #754: um número do mundo mudou; refaz as fontes só quando alguém as usar
	void recalcula_fontes();
	void garante_fontes() { if (fontes_velhas || fs.size() < D->itens.size()) recalcula_fontes(); }
	/// Item que a tabela não tem (ninguém dropa): o script dá o valor, o que o NPC paga e se é de 1 em 1.
	void registra(int32_t id, double V, int32_t npc, bool unitario, uint8_t grupo = G_NORMAL);
	/// Item criado no editor (#1072): entra ou muda. `d` = comerciantes por dia. Fica em 1 em 1 se `unitario`.
	void criado(int32_t id, double V, int32_t npc, double d, uint8_t cat, bool mvp, bool unitario);
	/// Sai de venda: ninguém mais anuncia nem compra; o que o jogador anunciou ou pediu continua no livro até ele cancelar.
	void desliga(int32_t id);
	/// O livro de novo, com os dias de mercado que um item novo ganha. Com anúncio ou ordem do jogador, só troca o valor.
	void recomeca(int32_t id, double agora);
	Mundo mundo_vivo;                       // #1072; mudou: fontes_velhas = true
	/// Itens da tabela parecidos (mesma categoria, carta de MVP ou não) com a oferta mais perto de `lam` por dia: valor e comerciantes medianos.
	/// lam <= 0: a categoria inteira. false = nenhum para comparar.
	bool parecidos(uint8_t cat, bool mvp, double lam, double& V, double& d);
	/// #769: o valor mudou muito (multiplicador do Admin): o preço e os anúncios/ordens fake vão junto. Devolve se mexeu.
	bool acompanha_valor(Livro& l);
	int32_t acompanha_valores();                         // todos os livros carregados; devolve quantos mexeu
	void ajusta(int32_t id, const Ajuste& a);
	double valor(int32_t ix) const;                      // V do item
	Livro* livro(int32_t id, double agora);              // cria/anda até agora (nullptr se o mercado não negocia)
	bool set(const std::string& chave, double v);        // número do Admin; refaz as fontes se for do mundo
	void pagou(double h, double total);
	double pago_dia(double h) const;
	double lote_medio(const Livro& l, double preco) const;
	int32_t lote_sorteia(Rng& r, double m) const;
};

/// Horas da época do mercado (2026-01-01 00:00 UTC) a partir de segundos unix.
inline double horas(int64_t unix_s) { return (unix_s - 1767225600LL) / 3600.0; }

} // namespace mercado
