// Mover itens em lote (#240) e desfazer o último lote (#242). Contrato em lote.hpp.
//
// Pacote (CZ_PC_SELL_ITEMLIST, pares {uint16, uint16}; NUNCA como comando de chat: 254 bytes):
//   {0xFFFE, flags}              1 = último pacote do lote; 2 = só o que já existe no destino; 4 = desfazer
//   {origem + 1, destino}        0 = mochila; 1 = depósito principal; N + 1 = página storage_N
//   {índice, qtd} {id & 0xFFFF, id >> 16}     um par por item; índice do cliente (mochila + 2, Kafra + 1)
// O socket do cliente derruba pacote acima de 2 KB: a janela divide a lista em vários pacotes.
//   {0xFFFE, 8 | último} {plano, 0} {linha recusada, 0}...   executa a prévia do Organizar (casas.cpp)
//        {linha, página} no lugar de {linha, 0}: essa linha vai para outra página só desta vez (#1026)
// Resposta: @@event kafralote ok|{"n","q","fora","cheio","recusado","de","para","undo","volta","lotes","parou"} ou err|<texto>; antes dela,
// vagas|<página>:<ocupadas>,... dos depósitos tocados.
//
// Com a Kafra fechada (#1025): a prévia (lote_ler), o lote da prévia (FLAG_PLAN), o desfazer e o Auto Store pela receita
// (#1030) valem em qualquer lugar, como o Auto Store e o "tirar" do Mercado. O lote "solto" (índices da tela) continua
// pedindo a Kafra aberta.
//
// O rAthena só tem UMA página extra em memória (sd->premiumStorage). Se a origem ou o destino não é o
// depósito principal nem essa página, o lote pede a página ao char-server e a guarda num buffer próprio.
// Com tudo em mãos, a troca acontece na memória de uma vez; grava-se o DESTINO e, só depois de o
// char-server confirmar, a origem. Uma queda nesse meio duplica itens, nunca os perde.
#include "lote.hpp"
#include "casas.hpp"

#include <algorithm>
#include <cstring>
#include <map>
#include <memory>
#include <set>
#include <string>
#include <unordered_map>

#include <common/showmsg.hpp>
#include <common/strlib.hpp>
#include <common/timer.hpp>
#include "../autocaca/autoitens.hpp"
#include "../chrif.hpp"
#include "../clif.hpp"
#include "../intif.hpp"
#include "../itemdb.hpp"
#include "../log.hpp"
#include "../map.hpp"
#include "../packets.hpp"
#include "../pc.hpp"
#include "../storage.hpp"
#include "../midgard/grupo.hpp"  // #1025: Kafra da conta principal

namespace inventario {
namespace {

constexpr uint16 MARK = 0xFFFE;
constexpr int32 FLAG_LAST = 1, FLAG_EXISTING = 2, FLAG_UNDO = 4, FLAG_PLAN = 8;
constexpr int32 BAG = -1, NONE = -2;
constexpr int32 WAIT_FREE = 16000, WAIT_LOAD = 10000, WAIT_SAVE = 15000, STEP = 250;
constexpr int32 RELIST = 20;  // mais que isso de item novo na página aberta: reenvia a página inteira

struct Job {
	enum e_phase { QUEUE, LOAD, SAVE } phase = QUEUE;
	uint32 char_id = 0;
	int32 screen = NONE;
	std::vector<int32> need;                            // páginas que precisam estar em mãos
	std::map<int32, std::unique_ptr<s_storage>> pages;  // as que não estavam em memória
	int32 waiting = NONE;                               // página pedida ao char-server
	t_tick since = 0;
	LoteLeitor reader;        // só ler as páginas (prévia)
	std::vector<Lote> lots;   // ou mover, um lote por vez
	size_t at = 0;
	bool undo = false;
	bool multi = false;       // vários lotes: a página aberta é reenviada só no fim
	bool sem_tela = false;    // pedido de outra janela (Mercado, #751): vale com a Kafra fechada
	bool livre = false;       // prévia, Guardar e desfazer (#1025): vale com a Kafra fechada e entra no Desfazer
	LoteAviso aviso;          // Alquimia (#896): o resultado é só de quem pediu
	uint32 mochila = 0;       // #1791: a mochila é deste membro do grupo, não de quem tem a conexão (0 = a dele mesmo)
	bool auto_store = false;  // Auto Store pela receita (#1030): sem Desfazer; o aviso vai no chat, não na janela
	LoteResultado cur, total;
	std::vector<Lote> done;   // já feitos, prontos para o desfazer
};
struct Draft {
	int32 src = NONE, dst = NONE;
	bool only_existing = false;
	std::vector<LotePedido> picks;
};
std::unordered_map<uint32, Job> jobs;      // conta -> lote em andamento
std::unordered_map<uint32, Draft> drafts;  // personagem -> lote chegando em vários pacotes
std::unordered_map<uint32, std::vector<Lote>> undos;  // personagem -> como voltar o último pedido
std::unordered_map<uint32, std::map<int32, int32>> refused;  // personagem -> linha da prévia -> 0 (desmarcou) ou outra página (#1026)
std::set<std::pair<uint32, int32>> late;   // páginas pedidas que estouraram o tempo: não podem abrir a janela

std::map<std::pair<uint32, int32>, t_tick> saving;  // conta e página mandadas gravar, sem confirmação ainda (#1613)
constexpr int32 SAVING_MAX = 5000;

void save_page(map_session_data* sd, const s_storage* stor) {
	if (intif_storage_save(sd, stor))
		saving[{ sd->status.account_id, stor->stor_id }] = gettick();
}

void answer(map_session_data* sd, const std::string& text) {
	if (sd->fd)
		clif_displaymessage(sd->fd, ("@@event kafralote " + text).c_str());
	ShowInfo("kafralote: AID %d: %s\n", sd->status.account_id, text.c_str());
}

int32 open_sid(map_session_data* sd) {
	if (sd->state.storage_flag == 1)
		return 0;
	if (sd->state.storage_flag == 3)
		return sd->premiumStorage.stor_id;
	return NONE;
}

int32 stack_cap(const item_data* data) {
	return data->stack.storage ? std::min<int32>(MAX_AMOUNT, data->stack.amount) : MAX_AMOUNT;
}

bool same_copy(const item& a, const item& b) {
	return compare_item(const_cast<item*>(&a), const_cast<item*>(&b)) && a.enchantgrade == b.enchantgrade
		&& std::memcmp(a.option, b.option, sizeof(a.option)) == 0;
}

/// A página, se está em memória (principal, extra carregada ou buffer do lote).
s_storage* page_of(map_session_data* sd, Job& j, int32 sid) {
	if (sid == 0)
		return &sd->storage;
	if (sd->premiumStorage.stor_id == sid && sd->premiumStorage.max_amount > 0)
		return &sd->premiumStorage;  // mais nova que o buffer
	auto hit = j.pages.find(sid);
	return hit == j.pages.end() ? nullptr : hit->second.get();
}

const char* busy(map_session_data* sd) {
	if (sd->state.trading)
		return "Termine a troca antes de mover itens.";
	if (sd->state.mail_writing)  // #770: o anexo guarda o índice do item
		return "Feche o correio antes de mover itens.";
	if (sd->state.vending || sd->state.buyingstore)
		return "Feche a sua loja antes de mover itens.";
	if (!pc_can_give_items(sd))
		return "O seu grupo não pode mexer na Kafra.";
	return nullptr;
}

/// O item da mochila pode ir para a Kafra?
bool can_store(map_session_data* sd, int32 idx) {
	const item& it = sd->inventory.u.items_inventory[idx];
	if (it.equip || it.equipSwitch || it.favorite || itemdb_ishatched_egg(&it))
		return false;
	if (!itemdb_canstore(&it, pc_get_group_level(sd)))
		return false;
	return it.bound <= BOUND_ACCOUNT || pc_can_give_bounded_items(sd);
}

void tally(LoteResultado& r, int32 wanted, int32 placed) {
	if (placed > 0) {
		r.items++;
		r.units += placed;
	}
	if (placed < wanted)
		r.full++;
}

/// De quem é a mochila do lote. nullptr = o membro saiu do jogo ou do grupo, ou você trocou de personagem.
map_session_data* bag_owner(map_session_data* sd, const Job& j) {
	if (j.mochila == 0)
		return sd;
	map_session_data* quem = map_charid2sd(static_cast<int32>(j.mochila));
	return quem != nullptr && quem->state.active && midgard::grupo_kafra_livre(*sd) && midgard::grupo_cuida(*sd, *quem) ? quem : nullptr;
}

std::set<t_itemid> ids_of(const s_storage& stor) {
	std::set<t_itemid> out;
	for (const item& it : stor.u.items_storage)
		if (it.nameid)
			out.insert(it.nameid);
	return out;
}

void take_slot(s_storage& stor, int32 idx, int32 amount) {
	item& it = stor.u.items_storage[idx];
	it.amount -= amount;
	if (it.amount <= 0) {
		std::memset(&it, 0, sizeof(it));
		stor.amount--;
	}
	stor.dirty = true;
}

LoteResultado bag_to_storage(map_session_data* sd, s_storage& dst, const std::vector<LotePedido>& picks, bool only_existing) {
	LoteResultado r;
	const std::set<t_itemid> had = only_existing ? ids_of(dst) : std::set<t_itemid>();
	for (const LotePedido& p : picks) {
		if (p.idx < 0 || p.idx >= MAX_INVENTORY || sd->inventory.u.items_inventory[p.idx].nameid != p.nameid
			|| p.amount < 1 || !can_store(sd, p.idx)) {
			r.refused++;
			continue;
		}
		if (only_existing && !had.count(p.nameid)) {
			r.absent++;
			continue;
		}
		item copy = sd->inventory.u.items_inventory[p.idx];
		const int32 want = std::min<int32>(p.amount, copy.amount);
		const int32 done = lote_guardar(dst, copy, want, p.idx, r.moved);
		if (done > 0)
			pc_delitem(sd, p.idx, done, 0, 4, LOG_TYPE_STORAGE);
		tally(r, want, done);
	}
	return r;
}

/// Itens da mochila pela identidade: de preferência no mesmo slot.
std::vector<LotePedido> bag_picks(map_session_data* sd, const std::vector<LoteMovido>& keys, int32& missing) {
	std::vector<LotePedido> out;
	std::set<int32> used;
	for (const LoteMovido& k : keys) {
		auto fits = [&](int32 i) {
			const item& it = sd->inventory.u.items_inventory[i];
			return it.nameid == k.it.nameid && !used.count(i) && same_copy(it, k.it);
		};
		int32 at = k.from >= 0 && k.from < MAX_INVENTORY && fits(k.from) ? k.from : -1;
		for (int32 i = 0; i < MAX_INVENTORY && at < 0; ++i)
			if (fits(i))
				at = i;
		if (at < 0) {
			missing++;
			continue;
		}
		used.insert(at);
		out.push_back({ at, k.it.amount, k.it.nameid });
	}
	return out;
}

/// Cada item pela identidade (o slot pode ter mudado): desfazer e organizar.
LoteResultado key_move(map_session_data* sd, s_storage& src, s_storage* dst, const std::vector<LoteMovido>& keys) {
	LoteResultado r;
	for (const LoteMovido& k : keys) {
		const item& key = k.it;
		int32 left = key.amount, placed = 0;
		bool full = false;
		for (int32 i = 0; i < MAX_STORAGE && left > 0 && !full; ++i) {
			const item& it = src.u.items_storage[i];
			if (it.nameid != key.nameid || !same_copy(it, key))
				continue;
			item copy = it;
			const int32 want = std::min<int32>(left, copy.amount);
			int32 done;
			if (dst)
				done = lote_guardar(*dst, copy, want, i, r.moved);
			else {
				copy.favorite = 0;
				copy.equip = copy.equipSwitch = 0;
				done = pc_additem(sd, &copy, want, LOG_TYPE_STORAGE) == ADDITEM_SUCCESS ? want : 0;
				if (done) {
					copy.amount = static_cast<int16>(done);
					r.moved.push_back({ copy, i, -1 });
				}
			}
			if (done > 0)
				take_slot(src, i, done);
			left -= done;
			placed += done;
			full = done < want;
		}
		if (placed > 0) {
			r.items++;
			r.units += placed;
		}
		if (full)
			r.full++;
		else if (left > 0)
			r.refused++;  // usado, vendido ou movido depois
	}
	return r;
}

/// A página na tela.
s_storage* screen_storage(map_session_data* sd, const Job& j) {
	return j.screen == 0 ? &sd->storage : &sd->premiumStorage;
}

void resend(map_session_data* sd, const s_storage& stor) {
	clif_storagelist(sd, stor.u.items_storage, ARRAYLENGTH(stor.u.items_storage), storage_getName(stor.stor_id));
	clif_updatestorageamount(*sd, stor.amount, stor.max_amount);
}

/// Mostra o lote na janela da Kafra aberta.
void show(map_session_data* sd, const Job& j, const Lote& l) {
	const s_storage& stor = *screen_storage(sd, j);
	if (l.src != j.screen && l.dst != j.screen)
		return;
	if (l.dst == j.screen && j.cur.moved.size() > static_cast<size_t>(RELIST))
		return resend(sd, stor);
	for (const LoteMovido& m : j.cur.moved) {
		if (l.src == j.screen)
			clif_storageitemremoved(*sd, static_cast<uint16>(m.from), m.it.amount);
		else
			clif_storageitemadded(sd, &m.it, m.to, m.it.amount);
	}
	clif_updatestorageamount(*sd, stor.amount, stor.max_amount);
}

void fail(map_session_data* sd, uint32 aid, const char* text) {
	Job j = std::move(jobs[aid]);
	jobs.erase(aid);
	if (sd == nullptr)
		return;
	if (j.reader)
		j.reader(sd, nullptr, text);
	else if (j.aviso)
		j.aviso(sd, j.total, text);
	else if (j.auto_store)  // #1030: ninguém esperando; tenta no próximo ciclo
		ShowInfo("kafralote: AID %d: Auto Store pela receita: %s\n", sd->status.account_id, text);
	else
		answer(sd, std::string("err|") + text);
}

/// Fim: guarda o desfazer e responde. `stopped` = parou no meio (a Kafra mudou de página...).
void finish(map_session_data* sd, uint32 aid, bool stopped) {
	Job j = std::move(jobs[aid]);
	jobs.erase(aid);
	const bool moved = !j.done.empty();
	if (j.multi && moved && j.screen != NONE && open_sid(sd) == j.screen)
		resend(sd, *screen_storage(sd, j));
	// #759: o "tirar" do Mercado (sem_tela) não entra no Desfazer da Kafra: o item vai ser anunciado, e o
	// desfazer que o jogador já tinha continua valendo
	const bool keeps_undo = j.sem_tela || j.auto_store;
	const bool can_undo = moved && !keeps_undo ? !j.undo : undos.count(sd->status.char_id) > 0;
	if (moved && !keeps_undo) {
		if (j.undo)
			undos.erase(sd->status.char_id);
		else {
			std::reverse(j.done.begin(), j.done.end());
			undos[sd->status.char_id] = j.done;
		}
	}
	std::set<int32> touched;
	for (const Lote& l : j.done)
		touched.insert({ l.src, l.dst });
	std::string used;
	for (const int32 sid : touched)
		if (const s_storage* st = sid == BAG ? nullptr : page_of(sd, j, sid))
			used += (used.empty() ? "vagas|" : ",") + std::to_string(sid + 1) + ":" + std::to_string(st->amount);
	if (!used.empty())
		answer(sd, used);
	if (j.aviso)
		return j.aviso(sd, j.total, nullptr);
	const LoteResultado& r = j.total;
	const Lote& l = j.lots.front();
	if (j.auto_store) {  // #1030: só avisa se guardou; o resultado não é de nenhuma janela
		if (r.items > 0 && sd->fd) {
			char msg[CHAT_SIZE_MAX];
			safesnprintf(msg, sizeof(msg), "Auto Store: guardou %d %s pela receita do Organizar.", r.items, r.items == 1 ? "item" : "itens");
			clif_displaymessage(sd->fd, msg);
		}
		return;
	}
	answer(sd, "ok|{\"n\":" + std::to_string(r.items) + ",\"q\":" + std::to_string(r.units)
		+ ",\"fora\":" + std::to_string(r.absent) + ",\"cheio\":" + std::to_string(r.full) + ",\"recusado\":" + std::to_string(r.refused)
		+ ",\"de\":" + std::to_string(l.src + 1) + ",\"para\":" + std::to_string(l.dst + 1)
		+ ",\"undo\":" + (can_undo ? "1" : "0") + ",\"volta\":" + (j.undo ? "1" : "0") + ",\"lotes\":" + std::to_string(j.done.size())
		+ ",\"parou\":" + (stopped ? "1" : "0") + "}");
}

/// Faz o próximo lote: troca tudo na memória de uma vez e manda gravar o destino.
void run(map_session_data* sd, uint32 aid) {
	Job& j = jobs[aid];
	for (; j.at < j.lots.size(); ++j.at) {
		const Lote& l = j.lots[j.at];
		const char* why = open_sid(sd) != j.screen ? "A Kafra mudou de página; nada foi movido." : busy(sd);
		s_storage* src = why || l.src == BAG ? nullptr : page_of(sd, j, l.src);
		s_storage* dst = why || l.dst == BAG ? nullptr : page_of(sd, j, l.dst);
		if (why == nullptr && ((l.src != BAG && src == nullptr) || (l.dst != BAG && dst == nullptr)))
			why = "Um dos depósitos não abriu; nada foi movido.";
		map_session_data* bag = bag_owner(sd, j);
		if (why == nullptr && bag == nullptr)
			why = "O personagem saiu do grupo ou você trocou de personagem.";
		if (why) {
			if (j.done.empty())
				return fail(sd, aid, why);
			return finish(sd, aid, true);
		}
		if (src == nullptr) {
			int32 missing = 0;
			const std::vector<LotePedido> picks = l.keys.empty() ? l.picks : bag_picks(bag, l.keys, missing);
			j.cur = bag_to_storage(bag, *dst, picks, l.only_existing);
			j.cur.refused += missing;
		} else if (!l.keys.empty())
			j.cur = key_move(sd, *src, dst, l.keys);
		else
			j.cur = lote_mover(*src, *dst, l.picks, l.only_existing);
		j.total.items += j.cur.items;
		j.total.units += j.cur.units;
		j.total.absent += j.cur.absent;
		j.total.full += j.cur.full;
		j.total.refused += j.cur.refused;
		if (j.cur.moved.empty())
			continue;
		if (!j.multi)
			show(sd, j, l);
		j.done.push_back({ l.dst, l.src, false, {}, j.cur.moved });
		if (dst == nullptr) {  // desfazer para a mochila: ela primeiro, o depósito depois (mesma conexão, na ordem)
			chrif_save(sd, CSAVE_INVENTORY | CSAVE_CART);
			save_page(sd, src);
			continue;
		}
		j.phase = Job::SAVE;
		j.since = gettick();
		save_page(sd, dst);
		return;  // continua em lote_gravado
	}
	finish(sd, aid, false);
}

/// Pede a próxima página que falta; com todas, segue.
void advance(map_session_data* sd, uint32 aid) {
	Job& j = jobs[aid];
	for (const int32 sid : j.need) {
		if (page_of(sd, j, sid))
			continue;
		j.phase = Job::LOAD;
		j.waiting = sid;
		j.since = gettick();
		if (!intif_storage_request(sd, TABLE_STORAGE, static_cast<uint8>(sid), STOR_MODE_ALL))
			fail(sd, aid, "O servidor de personagens não respondeu; nada foi movido.");
		return;
	}
	if (!j.reader)
		return run(sd, aid);
	Job done = std::move(j);
	jobs.erase(aid);
	done.reader(sd, [&](int32 sid) { return page_of(sd, done, sid); }, nullptr);
}

TIMER_FUNC(lote_timer) {
	const uint32 aid = static_cast<uint32>(id);
	auto hit = jobs.find(aid);
	if (hit == jobs.end())
		return 0;
	Job& j = hit->second;
	map_session_data* sd = map_id2sd(aid);
	if (sd == nullptr || sd->status.char_id != j.char_id) {
		jobs.erase(hit);  // saiu do jogo: o destino já foi gravado; a origem, na saída
		return 0;
	}
	const int32 age = static_cast<int32>(DIFF_TICK(gettick(), j.since));
	if (j.phase == Job::QUEUE) {
		if (!autoitens_waiting(aid))
			advance(sd, aid);
		else if (age > WAIT_FREE)
			fail(sd, aid, "O Auto Store está usando a Kafra; tente de novo.");
	} else if (j.phase == Job::LOAD && age > WAIT_LOAD) {
		late.insert({ aid, j.waiting });  // se ainda chegar, não pode abrir por cima da página atual
		fail(sd, aid, "O depósito não respondeu; nada foi movido.");
	} else if (j.phase == Job::SAVE && age > WAIT_SAVE) {
		if (s_storage* dst = page_of(sd, j, j.lots[j.at].dst)) {  // sem confirmação: grava de novo (é a página inteira)
			j.since = gettick();
			save_page(sd, dst);
		}
	}
	if (jobs.count(aid))
		add_timer(gettick() + STEP, lote_timer, id, 0);
	return 0;
}

/// Confere e põe na fila. nullptr = começou; senão o motivo.
const char* start(map_session_data* sd, Job j) {
	const uint32 aid = sd->status.account_id;
	if (jobs.count(aid))
		return "Ainda estou movendo o lote anterior.";
	j.char_id = sd->status.char_id;
	j.screen = open_sid(sd);
	if (j.screen == NONE && !j.sem_tela && !j.livre && !j.auto_store)
		return "Abra a Kafra antes.";
	if (j.screen == NONE && !midgard::grupo_kafra_livre(*sd))  // #796: a Kafra da conta é de quem tem a conexão
		return "A Kafra está com o personagem que você controla.";
	if (const char* why = busy(sd))
		return why;
	std::set<int32> need(j.need.begin(), j.need.end());
	for (const Lote& l : j.lots) {
		if (l.src == l.dst)
			return "A origem e o destino são o mesmo depósito.";
		for (const int32 sid : { l.src, l.dst })
			if (sid != BAG)
				need.insert(sid);
	}
	for (const int32 sid : need)
		if (sid != 0 && (sid < 0 || sid > UINT8_MAX || !storage_exists(static_cast<uint8>(sid))))
			return "Esse depósito não existe.";
	j.need.assign(need.begin(), need.end());
	j.multi = j.lots.size() > 1;
	j.since = gettick();
	jobs[aid] = std::move(j);
	lote_timer(0, gettick(), static_cast<int32>(aid), 0);
	return nullptr;
}

void start_or_tell(map_session_data* sd, Job j) {
	if (const char* why = start(sd, std::move(j)))
		answer(sd, std::string("err|") + why);
}

}  // namespace

int32 lote_guardar(s_storage& dst, const item& it, int32 amount, int32 from, std::vector<LoteMovido>& out) {
	const item_data* data = itemdb_search(it.nameid);
	if (it.nameid == 0 || amount < 1 || data == nullptr)
		return 0;
	const int32 max = std::min<int32>(dst.max_amount, MAX_STORAGE);
	const bool stack = itemdb_isstackable2(data);
	const int32 cap = stack ? stack_cap(data) : 1;
	int32 left = amount;
	auto note = [&](int32 slot, int32 n) {
		LoteMovido m{ dst.u.items_storage[slot], from, slot };
		m.it.amount = static_cast<int16>(n);
		out.push_back(m);
		left -= n;
		dst.dirty = true;
	};
	if (stack)
		for (int32 i = 0; i < max && left > 0; ++i) {
			item& have = dst.u.items_storage[i];
			if (have.nameid != it.nameid || !same_copy(have, it) || have.amount >= cap)
				continue;
			const int32 n = std::min(left, cap - have.amount);
			have.amount += n;
			note(i, n);
		}
	for (int32 i = 0; i < max && left > 0; ++i) {
		item& free = dst.u.items_storage[i];
		if (free.nameid != 0)
			continue;
		const int32 n = std::min(left, cap);
		free = it;
		free.id = 0;
		free.favorite = 0;
		free.equip = free.equipSwitch = 0;
		free.amount = static_cast<int16>(n);
		dst.amount++;
		note(i, n);
	}
	return amount - left;
}

LoteResultado lote_mover(s_storage& src, s_storage& dst, const std::vector<LotePedido>& picks, bool only_existing) {
	LoteResultado r;
	const std::set<t_itemid> had = only_existing ? ids_of(dst) : std::set<t_itemid>();
	for (const LotePedido& p : picks) {
		if (p.idx < 0 || p.idx >= MAX_STORAGE || p.amount < 1 || p.nameid == 0 || src.u.items_storage[p.idx].nameid != p.nameid) {
			r.refused++;
			continue;
		}
		if (only_existing && !had.count(p.nameid)) {
			r.absent++;
			continue;
		}
		const item copy = src.u.items_storage[p.idx];
		const int32 want = std::min<int32>(p.amount, copy.amount);
		const int32 done = lote_guardar(dst, copy, want, p.idx, r.moved);
		if (done > 0)
			take_slot(src, p.idx, done);
		tally(r, want, done);
	}
	return r;
}

bool lote_pacote(map_session_data* sd, int32 n, const PACKET_CZ_PC_SELL_ITEMLIST_sub* list) {
	if (sd == nullptr || n < 2 || list[0].index != MARK)
		return false;
	if (!sd->state.active || !sd->vars_ok) {
		answer(sd, "err|Personagem ainda carregando.");
		return true;
	}
	const int32 flags = list[0].amount;
	const uint32 cid = sd->status.char_id;
	if (flags & FLAG_PLAN) {
		std::map<int32, int32>& no = refused[cid];
		for (int32 i = 2; i < n; ++i)
			no[list[i].index] = list[i].amount;
		if (flags & FLAG_LAST) {
			const std::map<int32, int32> skip = std::move(no);
			refused.erase(cid);
			std::vector<Lote> lots;
			if (const char* why = casas_lotes(sd, list[1].index, skip, lots))
				answer(sd, std::string("err|") + why);
			else
				lote_iniciar(sd, std::move(lots));
		}
		return true;
	}
	if (flags & FLAG_UNDO) {
		drafts.erase(cid);
		auto u = undos.find(cid);
		if (u == undos.end()) {
			answer(sd, "err|Não há lote para desfazer.");
			return true;
		}
		Job j;
		j.undo = true;
		j.livre = true;  // #1025: desfaz com a Kafra fechada
		j.lots = u->second;
		start_or_tell(sd, std::move(j));
		return true;
	}
	const int32 src = static_cast<int32>(list[1].index) - 1, dst = list[1].amount;
	Draft& d = drafts[cid];
	if (d.src != src || d.dst != dst || d.only_existing != ((flags & FLAG_EXISTING) != 0))
		d = { src, dst, (flags & FLAG_EXISTING) != 0, {} };
	for (int32 i = 2; i + 1 < n; i += 2) {
		const int32 idx = static_cast<int32>(list[i].index) - (src == BAG ? 2 : 1);
		const t_itemid id = static_cast<t_itemid>(list[i + 1].index) | (static_cast<t_itemid>(list[i + 1].amount) << 16);
		if (d.picks.size() < static_cast<size_t>(MAX_STORAGE))
			d.picks.push_back({ idx, list[i].amount, id });
	}
	if (!(flags & FLAG_LAST))
		return true;
	Draft ready = std::move(d);
	drafts.erase(cid);
	if (ready.picks.empty()) {
		answer(sd, "err|Nenhum item marcado.");
		return true;
	}
	// a origem é a mochila ou a página na tela: o cliente só conhece os índices dela
	if (ready.src != BAG && ready.src != open_sid(sd)) {
		answer(sd, "err|A Kafra mudou de página; nada foi movido.");
		return true;
	}
	Job j;
	j.lots.push_back({ ready.src, ready.dst, ready.only_existing, std::move(ready.picks), {} });
	start_or_tell(sd, std::move(j));
	return true;
}

bool lote_recebida(map_session_data* sd, const s_storage* p) {
	if (sd == nullptr || p == nullptr)
		return false;
	const uint32 aid = sd->status.account_id;
	auto hit = jobs.find(aid);
	if (hit == jobs.end() || hit->second.phase != Job::LOAD || hit->second.waiting != p->stor_id || hit->second.char_id != sd->status.char_id)
		return late.erase({ aid, p->stor_id }) > 0;
	Job& j = hit->second;
	auto page = std::make_unique<s_storage>();
	std::memcpy(static_cast<void*>(page.get()), p, sizeof(s_storage));
	j.pages[p->stor_id] = std::move(page);
	j.waiting = NONE;
	if (open_sid(sd) != j.screen)
		fail(sd, aid, "A Kafra mudou de página; nada foi movido.");
	else
		advance(sd, aid);
	return true;
}

void lote_gravado(uint32 account_id, uint8 stor_id, bool ok) {
	saving.erase({ account_id, stor_id });
	auto hit = jobs.find(account_id);
	if (hit == jobs.end() || hit->second.phase != Job::SAVE || hit->second.lots[hit->second.at].dst != stor_id)
		return;
	map_session_data* sd = map_id2sd(account_id);
	if (sd == nullptr)
		return;
	if (ok) {
		Job& j = hit->second;
		const Lote& l = j.lots[j.at];
		if (l.src == BAG) {
			// #1791: a mochila pode ser de um membro; se ele saiu do jogo no meio, a saída já a gravou
			if (map_session_data* bag = j.mochila == 0 ? sd : map_charid2sd(static_cast<int32>(j.mochila)))
				chrif_save(bag, CSAVE_INVENTORY | CSAVE_CART);
		} else if (s_storage* src = page_of(sd, j, l.src))
			save_page(sd, src);
		j.phase = Job::QUEUE;
		j.since = gettick();
		j.at++;
		run(sd, account_id);
	}
	else  // continua em SAVE: o timer grava de novo; a origem só é gravada depois
		ShowError("kafralote: o char-server nao gravou a pagina %d da conta %u; tentando de novo.\n", stor_id, account_id);
}

void lote_iniciar(map_session_data* sd, std::vector<Lote> lots) {
	if (lots.empty())
		return answer(sd, "err|Nada para mover.");
	Job j;
	j.livre = true;  // #1025: a prévia vale com a Kafra fechada
	j.lots = std::move(lots);
	start_or_tell(sd, std::move(j));
}

const char* lote_iniciar_auto(map_session_data* sd, std::vector<Lote> lots) {
	if (lots.empty())
		return "Nada para mover.";
	Job j;
	j.auto_store = true;
	j.lots = std::move(lots);
	return start(sd, std::move(j));
}

const char* lote_tirar(map_session_data* sd, int32 sid, const item& key, int32 amount) {
	if (amount < 1 || key.nameid == 0)
		return "Nada para tirar.";
	Job j;
	j.sem_tela = true;
	LoteMovido k{};
	k.it = key;
	k.it.amount = static_cast<int16>(std::min<int32>(amount, MAX_AMOUNT));
	k.from = k.to = -1;
	j.lots.push_back({ sid, BAG, false, {}, { k } });
	return start(sd, std::move(j));
}

const char* lote_guardar_em(map_session_data* sd, int32 sid, std::vector<LotePedido> picks, LoteAviso aviso) {
	if (picks.empty())
		return "Nada para guardar.";
	Job j;
	j.sem_tela = true;
	j.aviso = std::move(aviso);
	j.lots.push_back({ BAG, sid, false, std::move(picks), {} });
	return start(sd, std::move(j));
}

const char* lote_guardar_de(map_session_data* dono, const map_session_data& quem, std::vector<Lote> lots, LoteAviso aviso) {
	if (lots.empty())
		return "Nada para guardar.";
	Job j;
	j.sem_tela = true;
	j.mochila = &quem == dono ? 0 : quem.status.char_id;
	j.aviso = std::move(aviso);
	j.lots = std::move(lots);
	return start(dono, std::move(j));
}

const char* lote_ler(map_session_data* sd, LoteLeitor reader) {
	Job j;
	j.livre = true;  // #1025
	j.reader = std::move(reader);
	j.need.push_back(0);
	for (int32 sid = 1; sid <= UINT8_MAX; ++sid)
		if (storage_exists(static_cast<uint8>(sid)))
			j.need.push_back(sid);
	return start(sd, std::move(j));
}

bool lote_pode_guardar(map_session_data* sd, int32 idx) {
	return can_store(sd, idx);
}

bool lote_gravando(uint32 account_id) {
	for (auto it = saving.lower_bound({ account_id, INT32_MIN }); it != saving.end() && it->first.first == account_id;) {
		if (DIFF_TICK(gettick(), it->second) < SAVING_MAX)
			return true;
		it = saving.erase(it);
	}
	return false;
}

int32 lote_aberta(map_session_data* sd) {
	return open_sid(sd);
}

bool lote_ocupado(uint32 account_id) {
	return jobs.count(account_id) > 0;
}

}  // namespace inventario
