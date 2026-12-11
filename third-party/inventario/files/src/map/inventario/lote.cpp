// Mover itens em lote (#240) e desfazer o último lote (#242). Contrato em lote.hpp.
//
// Pacote (CZ_PC_SELL_ITEMLIST, pares {uint16, uint16}; NUNCA como comando de chat: 254 bytes):
//   {0xFFFE, flags}              1 = último pacote do lote; 2 = só o que já existe no destino; 4 = desfazer
//   {origem + 1, destino}        0 = mochila; 1 = depósito principal; N + 1 = página storage_N
//   {índice, qtd} {id & 0xFFFF, id >> 16}     um par por item; índice do cliente (mochila + 2, Kafra + 1)
// O socket do cliente derruba pacote acima de 2 KB: a janela divide a lista em vários pacotes.
// Resposta: @@event kafralote ok|{"n","q","fora","cheio","recusado","de","para","undo","volta","total"} ou err|<texto>.
//
// O rAthena só tem UMA página extra em memória (sd->premiumStorage). Se a origem ou o destino não é o
// depósito principal nem essa página, o lote pede a página ao char-server e a guarda num buffer próprio.
// Com tudo em mãos, a troca acontece na memória de uma vez; grava-se o DESTINO e, só depois de o
// char-server confirmar, a origem. Uma queda nesse meio duplica itens, nunca os perde.
#include "lote.hpp"

#include <algorithm>
#include <cstring>
#include <map>
#include <memory>
#include <set>
#include <string>
#include <unordered_map>

#include <common/showmsg.hpp>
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

namespace inventario {
namespace {

constexpr uint16 MARK = 0xFFFE;
constexpr int32 FLAG_LAST = 1, FLAG_EXISTING = 2, FLAG_UNDO = 4;
constexpr int32 BAG = -1, NONE = -2;
constexpr int32 WAIT_FREE = 16000, WAIT_LOAD = 10000, WAIT_SAVE = 15000, STEP = 250;
constexpr int32 RELIST = 20;  // mais que isso de item novo na página aberta: reenvia a página inteira

struct Job {
	enum e_phase { QUEUE, LOAD, SAVE } phase = QUEUE;
	uint32 char_id = 0;
	int32 src = NONE, dst = NONE, screen = NONE;
	bool only_existing = false, undo = false;
	std::vector<LotePedido> picks;   // lote
	std::vector<item> keys;          // desfazer: o item e a quantidade
	std::map<int32, std::unique_ptr<s_storage>> pages;  // páginas que não estavam em memória
	int32 waiting = NONE;            // página pedida ao char-server
	t_tick since = 0;
	LoteResultado res;
};
struct Undo {
	int32 src, dst;
	std::vector<LoteMovido> moved;
};
struct Draft {
	int32 src = NONE, dst = NONE;
	bool only_existing = false;
	std::vector<LotePedido> picks;
};
std::unordered_map<uint32, Job> jobs;      // conta -> lote em andamento
std::unordered_map<uint32, Draft> drafts;  // personagem -> lote chegando em vários pacotes
std::unordered_map<uint32, Undo> undos;    // personagem -> último lote
std::set<std::pair<uint32, int32>> late;   // páginas pedidas que estouraram o tempo: não podem abrir a janela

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

/// Desfazer: cada item pela identidade (o slot pode ter mudado).
LoteResultado undo_move(map_session_data* sd, s_storage& src, s_storage* dst, const std::vector<item>& keys) {
	LoteResultado r;
	for (const item& key : keys) {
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

/// Atualiza a janela da Kafra aberta.
void show(map_session_data* sd, const Job& j, const s_storage* stor) {
	if (stor == nullptr)
		return;
	if (j.dst == j.screen && j.res.moved.size() > static_cast<size_t>(RELIST)) {
		clif_storagelist(sd, stor->u.items_storage, ARRAYLENGTH(stor->u.items_storage), storage_getName(stor->stor_id));
	} else
		for (const LoteMovido& m : j.res.moved) {
			if (j.src == j.screen)
				clif_storageitemremoved(*sd, static_cast<uint16>(m.from), m.it.amount);
			else if (j.dst == j.screen)
				clif_storageitemadded(sd, &m.it, m.to, m.it.amount);
		}
	clif_updatestorageamount(*sd, stor->amount, stor->max_amount);
}

void fail(map_session_data* sd, uint32 aid, const char* text) {
	jobs.erase(aid);
	if (sd)
		answer(sd, std::string("err|") + text);
}

void save_source(map_session_data* sd, const Job& j) {
	if (j.src == BAG)
		return;  // já foi junto (chrif_save)
	if (j.src == 0)
		intif_storage_save(sd, &sd->storage);
	else if (sd->premiumStorage.stor_id == j.src && sd->premiumStorage.max_amount > 0)
		intif_storage_save(sd, &sd->premiumStorage);
	else if (auto hit = j.pages.find(j.src); hit != j.pages.end())
		intif_storage_save(sd, hit->second.get());
}

/// O destino está gravado: grava a origem, guarda o desfazer e responde.
void finish(map_session_data* sd, uint32 aid) {
	Job j = std::move(jobs[aid]);
	jobs.erase(aid);
	if (j.src == BAG)
		chrif_save(sd, CSAVE_INVENTORY | CSAVE_CART);
	else
		save_source(sd, j);
	const LoteResultado& r = j.res;
	const bool can_undo = !j.undo && !r.moved.empty();
	if (can_undo)
		undos[sd->status.char_id] = { j.src, j.dst, r.moved };
	else
		undos.erase(sd->status.char_id);
	const s_storage* dst = j.dst == BAG ? nullptr : page_of(sd, j, j.dst);
	const std::string total = dst ? ",\"total\":" + std::to_string(dst->amount) : "";
	answer(sd, "ok|{\"n\":" + std::to_string(r.items) + total + ",\"q\":" + std::to_string(r.units) + ",\"fora\":" + std::to_string(r.absent)
		+ ",\"cheio\":" + std::to_string(r.full) + ",\"recusado\":" + std::to_string(r.refused) + ",\"de\":" + std::to_string(j.src + 1)
		+ ",\"para\":" + std::to_string(j.dst + 1) + ",\"undo\":" + (can_undo ? "1" : "0") + ",\"volta\":" + (j.undo ? "1" : "0") + "}");
}

/// Com as duas pontas em memória, troca tudo de uma vez e manda gravar o destino.
void execute(map_session_data* sd, uint32 aid) {
	Job& j = jobs[aid];
	if (open_sid(sd) != j.screen)
		return fail(sd, aid, "A Kafra mudou de página; nada foi movido.");
	if (const char* why = busy(sd))
		return fail(sd, aid, why);
	s_storage* src = j.src == BAG ? nullptr : page_of(sd, j, j.src);
	s_storage* dst = j.dst == BAG ? nullptr : page_of(sd, j, j.dst);
	if ((j.src != BAG && src == nullptr) || (j.dst != BAG && dst == nullptr))
		return fail(sd, aid, "Um dos depósitos não abriu; nada foi movido.");

	if (j.undo)
		j.res = undo_move(sd, *src, dst, j.keys);
	else if (src == nullptr)
		j.res = bag_to_storage(sd, *dst, j.picks, j.only_existing);
	else
		j.res = lote_mover(*src, *dst, j.picks, j.only_existing);

	if (j.res.moved.empty()) {  // nada mudou: não mexe no desfazer anterior, salvo se era ele
		const LoteResultado r = j.res;
		const std::string ends = ",\"de\":" + std::to_string(j.src + 1) + ",\"para\":" + std::to_string(j.dst + 1);
		const bool undo = j.undo;
		jobs.erase(aid);
		answer(sd, "ok|{\"n\":0,\"q\":0,\"fora\":" + std::to_string(r.absent) + ",\"cheio\":" + std::to_string(r.full)
			+ ",\"recusado\":" + std::to_string(r.refused) + ends + ",\"undo\":" + (undos.count(sd->status.char_id) ? "1" : "0")
			+ ",\"volta\":" + (undo ? "1" : "0") + "}");
		return;
	}
	show(sd, j, j.screen == 0 ? &sd->storage : &sd->premiumStorage);
	if (dst == nullptr) {  // desfazer para a mochila: ela primeiro, o depósito depois (mesma conexão, na ordem)
		chrif_save(sd, CSAVE_INVENTORY | CSAVE_CART);
		return finish(sd, aid);
	}
	j.phase = Job::SAVE;
	j.since = gettick();
	intif_storage_save(sd, dst);
}

/// Pede a próxima página que falta; com todas, executa.
void advance(map_session_data* sd, uint32 aid) {
	Job& j = jobs[aid];
	for (const int32 sid : { j.src, j.dst }) {
		if (sid == BAG || page_of(sd, j, sid))
			continue;
		j.phase = Job::LOAD;
		j.waiting = sid;
		j.since = gettick();
		if (!intif_storage_request(sd, TABLE_STORAGE, static_cast<uint8>(sid), STOR_MODE_ALL))
			fail(sd, aid, "O servidor de personagens não respondeu; nada foi movido.");
		return;
	}
	execute(sd, aid);
}

TIMER_FUNC(lote_timer) {
	const uint32 aid = static_cast<uint32>(id);
	auto hit = jobs.find(aid);
	if (hit == jobs.end())
		return 0;
	Job& j = hit->second;
	map_session_data* sd = map_id2sd(aid);
	if (sd == nullptr || sd->status.char_id != j.char_id) {
		ShowInfo("kafralote: AID %u saiu no meio do lote.\n", aid);
		// saiu do jogo: o que já estava trocado foi salvo na saída (origem) e na hora (destino)
		if (j.phase == Job::LOAD)
			late.erase({ aid, j.waiting });
		jobs.erase(hit);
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
		if (s_storage* dst = page_of(sd, j, j.dst)) {  // sem confirmação: grava de novo (é a página inteira)
			j.since = gettick();
			intif_storage_save(sd, dst);
		}
	}
	if (jobs.count(aid))
		add_timer(gettick() + STEP, lote_timer, id, 0);
	return 0;
}

void start(map_session_data* sd, Job j) {
	const uint32 aid = sd->status.account_id;
	if (jobs.count(aid))
		return answer(sd, "err|Ainda estou movendo o lote anterior.");
	j.char_id = sd->status.char_id;
	j.screen = open_sid(sd);
	if (j.screen == NONE)
		return answer(sd, "err|Abra a Kafra antes.");
	if (const char* why = busy(sd))
		return answer(sd, std::string("err|") + why);
	for (const int32 sid : { j.src, j.dst })
		if (sid != BAG && sid != 0 && (sid < 0 || sid > UINT8_MAX || !storage_exists(static_cast<uint8>(sid))))
			return answer(sd, "err|Esse depósito não existe.");
	if (j.src == j.dst)
		return answer(sd, "err|A origem e o destino são o mesmo depósito.");
	j.since = gettick();
	jobs[aid] = std::move(j);
	lote_timer(0, gettick(), static_cast<int32>(aid), 0);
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
	if (flags & FLAG_UNDO) {
		drafts.erase(cid);
		auto u = undos.find(cid);
		if (u == undos.end()) {
			answer(sd, "err|Não há lote para desfazer.");
			return true;
		}
		Job j;
		j.undo = true;
		j.src = u->second.dst;
		j.dst = u->second.src;
		for (const LoteMovido& m : u->second.moved)
			j.keys.push_back(m.it);
		start(sd, std::move(j));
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
	j.src = ready.src;
	j.dst = ready.dst;
	j.only_existing = ready.only_existing;
	j.picks = std::move(ready.picks);
	start(sd, std::move(j));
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
	auto hit = jobs.find(account_id);
	if (hit == jobs.end() || hit->second.phase != Job::SAVE || hit->second.dst != stor_id)
		return;
	map_session_data* sd = map_id2sd(account_id);
	if (sd == nullptr)
		return;
	if (ok)
		finish(sd, account_id);
	else  // continua em SAVE: o timer grava de novo; a origem só é gravada depois
		ShowError("kafralote: o char-server nao gravou a pagina %d da conta %u; tentando de novo.\n", stor_id, account_id);
}

bool lote_ocupado(uint32 account_id) {
	return jobs.count(account_id) > 0;
}

}  // namespace inventario
