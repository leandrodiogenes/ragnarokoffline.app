// Resumo da Caça (épico 2, #661/#662). Ver resumo.hpp e ro-source/BOT-PROJECT.md ("Resumo da Caça").
//
// Protocolo (pela ponte do @botui, mesma da BotWindow):
//   @botui <id> res-sub 1|0      -> ok      liga/desliga o envio ao vivo (@@event botres, a cada 2 s)
//   @botui <id> res-get [0|1|2]  -> ok|{...} a sessão inteira (0 atual, 1 última, 2 penúltima)
//   @botui <id> res-zerar        -> ok|{...} recomeça agora (a atual vira "Última"); não para o bot
//   @botui <id> res-opt zerar 0|1 -> ok     "Ao ligar de novo: zerar" (padrão: continuar)
// Eventos: @@event botres {"on":1,...} ao ligar/desligar e, inscrito, o estado ao vivo em linhas de até 240 letras.
#include "resumo.hpp"

#include <algorithm>
#include <ctime>
#include <cstdio>
#include <map>
#include <unordered_map>
#include <vector>

#include <common/strlib.hpp>

#include "../clif.hpp"
#include "../itemdb.hpp"
#include "../log.hpp"
#include "../map.hpp"
#include "../mob.hpp"
#include "../mod_store.hpp"
#include "../npc.hpp"
#include "../pc.hpp"
#include "../script.hpp"
#include "../midgard/midgard.hpp"
#include "../midgard/powers.hpp"

namespace autocaca {
namespace {

constexpr t_tick PUSH_MS = 2000;       // envio ao vivo ao widget inscrito
constexpr t_tick SAVE_MS = 60000;      // gravação da sessão atual no mod store (se mudou)
constexpr t_tick GRACE_MS = 20000;     // depois de parar: recompensa da caçada entregue ainda conta
constexpr size_t LINE = 230;           // cabe no clif_displaymessage (CHAT_SIZE_MAX) com o "@@event botres "
constexpr int32 KEEP_ITEMS = 60, KEEP_MOBS = 30, KEEP_CONS = 30;   // o que vai para o mod store (cota por conta)

enum Src : uint8 { SRC_DROP = 1, SRC_MVP = 2, SRC_STEAL = 4, SRC_REWARD = 8 };

struct ResItem { int32 got = 0, gone = 0, mob = 0; uint8 src = 0; };

struct ResSession {
	int64 t_ms = 0, exp = 0, jexp = 0;
	int32 kills = 0, deaths = 0, stucks = 0;
	int64 z_sell = 0, z_mob = 0, z_reward = 0, z_buy = 0, z_skill = 0;
	int64 start = 0;                       // unix, quando começou
	std::map<int32, int32> mobs;           // mob_id -> abates
	std::map<int32, ResItem> items;           // nameid -> ganho na caça
	std::map<int32, int32> cons;           // nameid -> gastos (LOG_TYPE_CONSUME)
	bool empty() const { return t_ms == 0 && exp == 0 && kills == 0 && items.empty() && cons.empty(); }
};

struct ResChar {
	bool loaded = false;
	ResSession cur, h1, h2;
	bool sub = false;          // widget inscrito
	bool zerar = false;        // "Ao ligar de novo: zerar"
	bool dirty = false;
	int32 rev = 0;             // muda quando listas mudam (o widget pede o detalhe de novo)
	t_tick pushed = 0, saved = 0, last_tick = 0, last_cycle = 0;
	int32 coarse = 0;          // último estado avisado: 0 desligado, 1 ligado, 2 pausado, 3 caído
	// EXP: base que já foi contada (atravessa subida de nível)
	bool exp_init = false;
	uint32 lv = 0, jlv = 0;
	t_exp bexp = 0, jexp = 0, bnext = 0, jnext = 0;
};

std::unordered_map<int32, ResChar> g_res;  // char_id

// ---------------------------------------------------------------- mod store (mod "autocaca", escopo do personagem)

mod_store::s_target doc(int32 char_id) {
	mod_store::s_target t;
	t.mod = "autocaca";
	t.scope = mod_store::SCOPE_CHAR;
	t.owner = char_id;
	return t;
}
mod_store::s_target doc(map_session_data* sd) { return doc(sd->status.char_id); }
std::string get_str(map_session_data* sd, const std::string& path) {
	mod_store::s_value v;
	bool found = false;
	std::string err;
	if (!mod_store::get(doc(sd), path, v, found, err) || !found || !v.is_string)
		return "";
	return v.text;
}
void put_str(int32 cid, const std::string& path, const std::string& text) {
	std::string err;
	if (text.empty()) {
		int32 removed = 0;
		mod_store::remove(doc(cid), path, removed, err);
		return;
	}
	mod_store::s_value v;
	v.is_string = true;
	v.text = text;
	mod_store::set(doc(cid), path, v, err);
}

/// Valor de venda ao NPC de uma unidade (com Overcharge da skill ou do Legado, como a loja).
int32 npc_unit(map_session_data* sd, int32 nameid) {
	std::shared_ptr<item_data> id = item_db.find(nameid);
	if (!id)
		return 0;
	return sd != nullptr ? pc_modifysellvalue(sd, static_cast<int32>(id->value_sell)) : static_cast<int32>(id->value_sell);
}
int32 pending(const ResItem& it) { return std::max(0, it.got - it.gone); }

// Texto compacto: v1|t|exp|jexp|k|d|s|zs|zm|zr|zb|zk|start|id:k,...|id:got:gone:mob:src,...|id:n,...
std::string pack(map_session_data* sd, const ResSession& s) {
	if (s.empty())
		return "";
	char head[256];
	snprintf(head, sizeof(head), "v1|%lld|%lld|%lld|%d|%d|%d|%lld|%lld|%lld|%lld|%lld|%lld|",
		static_cast<long long>(s.t_ms), static_cast<long long>(s.exp), static_cast<long long>(s.jexp), s.kills, s.deaths, s.stucks,
		static_cast<long long>(s.z_sell), static_cast<long long>(s.z_mob), static_cast<long long>(s.z_reward),
		static_cast<long long>(s.z_buy), static_cast<long long>(s.z_skill), static_cast<long long>(s.start));
	std::string out = head;
	std::vector<std::pair<int32, int32>> mobs(s.mobs.begin(), s.mobs.end());
	std::sort(mobs.begin(), mobs.end(), [](auto& a, auto& b) { return a.second > b.second; });
	if (mobs.size() > KEEP_MOBS)
		mobs.resize(KEEP_MOBS);
	for (size_t i = 0; i < mobs.size(); ++i)
		out += (i ? "," : "") + std::to_string(mobs[i].first) + ":" + std::to_string(mobs[i].second);
	out += "|";
	// Itens: as cartas sempre; o resto pelo valor no NPC do que foi ganho.
	std::vector<std::pair<int32, ResItem>> items(s.items.begin(), s.items.end());
	auto card = [](int32 id) { std::shared_ptr<item_data> d = item_db.find(id); return d && d->type == IT_CARD; };
	std::sort(items.begin(), items.end(), [&](auto& a, auto& b) {
		const bool ca = card(a.first), cb = card(b.first);
		if (ca != cb)
			return ca;
		return static_cast<int64>(a.second.got) * npc_unit(sd, a.first) > static_cast<int64>(b.second.got) * npc_unit(sd, b.first);
	});
	if (items.size() > KEEP_ITEMS)
		items.resize(KEEP_ITEMS);
	for (size_t i = 0; i < items.size(); ++i) {
		const ResItem& it = items[i].second;
		out += (i ? "," : "") + std::to_string(items[i].first) + ":" + std::to_string(it.got) + ":" + std::to_string(it.gone) + ":"
			+ std::to_string(it.mob) + ":" + std::to_string(it.src);
	}
	out += "|";
	std::vector<std::pair<int32, int32>> cons(s.cons.begin(), s.cons.end());
	std::sort(cons.begin(), cons.end(), [](auto& a, auto& b) { return a.second > b.second; });
	if (cons.size() > KEEP_CONS)
		cons.resize(KEEP_CONS);
	for (size_t i = 0; i < cons.size(); ++i)
		out += (i ? "," : "") + std::to_string(cons[i].first) + ":" + std::to_string(cons[i].second);
	return out;
}

std::vector<std::string> split(const std::string& s, char sep) {
	std::vector<std::string> out;
	std::string cur;
	for (char c : s) {
		if (c == sep) {
			out.push_back(cur);
			cur.clear();
		} else {
			cur += c;
		}
	}
	out.push_back(cur);
	return out;
}

ResSession unpack(const std::string& text) {
	ResSession s;
	const std::vector<std::string> f = split(text, '|');
	if (f.size() < 16 || f[0] != "v1")
		return s;
	auto ll = [](const std::string& x) { return static_cast<int64>(strtoll(x.c_str(), nullptr, 10)); };
	s.t_ms = ll(f[1]); s.exp = ll(f[2]); s.jexp = ll(f[3]);
	s.kills = static_cast<int32>(ll(f[4])); s.deaths = static_cast<int32>(ll(f[5])); s.stucks = static_cast<int32>(ll(f[6]));
	s.z_sell = ll(f[7]); s.z_mob = ll(f[8]); s.z_reward = ll(f[9]); s.z_buy = ll(f[10]); s.z_skill = ll(f[11]); s.start = ll(f[12]);
	for (const std::string& e : split(f[13], ',')) {
		int32 id = 0, k = 0;
		if (sscanf(e.c_str(), "%d:%d", &id, &k) == 2 && id > 0)
			s.mobs[id] = k;
	}
	for (const std::string& e : split(f[14], ',')) {
		int32 id = 0, got = 0, gone = 0, mob = 0, src = 0;
		if (sscanf(e.c_str(), "%d:%d:%d:%d:%d", &id, &got, &gone, &mob, &src) == 5 && id > 0)
			s.items[id] = { got, gone, mob, static_cast<uint8>(src) };
	}
	for (const std::string& e : split(f[15], ',')) {
		int32 id = 0, n = 0;
		if (sscanf(e.c_str(), "%d:%d", &id, &n) == 2 && id > 0)
			s.cons[id] = n;
	}
	return s;
}

ResChar& ch(map_session_data* sd) {
	ResChar& c = g_res[sd->status.char_id];
	if (!c.loaded) {
		c.loaded = true;
		c.cur = unpack(get_str(sd, "res.cur"));
		c.h1 = unpack(get_str(sd, "res.h1"));
		c.h2 = unpack(get_str(sd, "res.h2"));
		mod_store::s_value v;
		bool found = false;
		std::string err;
		c.zerar = mod_store::get(doc(sd), "res.zerar", v, found, err) && found && !v.is_string && v.number != 0;
	}
	return c;
}

void save(int32 cid, ResChar& c, bool all) {
	put_str(cid, "res.cur", pack(nullptr, c.cur));
	if (all) {
		put_str(cid, "res.h1", pack(nullptr, c.h1));
		put_str(cid, "res.h2", pack(nullptr, c.h2));
	}
	c.dirty = false;
	c.saved = gettick();
}

/// A atual vira "Última" (se tiver algo) e começa outra vazia.
void archive(map_session_data* sd, ResChar& c) {
	if (!c.cur.empty()) {
		c.h2 = std::move(c.h1);
		c.h1 = std::move(c.cur);
	}
	c.cur = ResSession{};
	c.cur.start = static_cast<int64>(time(nullptr));
	c.exp_init = false;
	++c.rev;
	save(sd->status.char_id, c, true);
}

bool counting(map_session_data* sd, ResChar& c) {
	if (resumo_in_cycle(sd->status.char_id)) {
		c.last_cycle = gettick();
		return true;
	}
	return c.last_cycle != 0 && DIFF_TICK(gettick(), c.last_cycle) < GRACE_MS;
}

/// #673: só quem está (ou acabou de estar, GRACE_MS) num ciclo de caça ganha estado. Antes, todo personagem que pegava item ou
/// zeny (população, companheiros, quem nem usa o bot) entrava no g_res e no resumo_tick a cada 200 ms, para sempre.
ResChar* counting_char(map_session_data* sd) {
	const int32 cid = sd->status.char_id;
	if (resumo_in_cycle(cid)) {
		ResChar& c = ch(sd);
		c.last_cycle = gettick();
		return &c;
	}
	auto it = g_res.find(cid);
	if (it == g_res.end() || it->second.last_cycle == 0 || DIFF_TICK(gettick(), it->second.last_cycle) >= GRACE_MS)
		return nullptr;
	return &it->second;
}

void touch(ResChar& c, bool lists) {
	c.dirty = true;
	if (lists)
		++c.rev;
	if (c.cur.start == 0)
		c.cur.start = static_cast<int64>(time(nullptr));
}

/// EXP ganha desde a última amostra (atravessa subida de nível, como o session_step do bot).
void sample_exp(map_session_data* sd, ResChar& c, bool count) {
	const uint32 lv = sd->status.base_level, jlv = sd->status.job_level;
	if (!c.exp_init || !count) {
		c.exp_init = true;
		c.lv = lv; c.jlv = jlv;
		c.bexp = sd->status.base_exp; c.jexp = sd->status.job_exp;
		c.bnext = pc_nextbaseexp(sd); c.jnext = pc_nextjobexp(sd);
		return;
	}
	int64 gain = 0, jgain = 0;
	if (lv > c.lv) { gain += static_cast<int64>(c.bnext) - static_cast<int64>(c.bexp); c.bexp = 0; }
	else if (lv < c.lv) c.bexp = sd->status.base_exp;
	if (jlv > c.jlv) { jgain += static_cast<int64>(c.jnext) - static_cast<int64>(c.jexp); c.jexp = 0; }
	else if (jlv < c.jlv) c.jexp = sd->status.job_exp;
	if (sd->status.base_exp > c.bexp) gain += static_cast<int64>(sd->status.base_exp - c.bexp);
	if (sd->status.job_exp > c.jexp) jgain += static_cast<int64>(sd->status.job_exp - c.jexp);
	c.lv = lv; c.jlv = jlv;
	c.bexp = sd->status.base_exp; c.jexp = sd->status.job_exp;
	c.bnext = pc_nextbaseexp(sd); c.jnext = pc_nextjobexp(sd);
	if (gain > 0 || jgain > 0) {
		c.cur.exp += std::max<int64>(0, gain);
		c.cur.jexp += std::max<int64>(0, jgain);
		touch(c, false);
	}
}

/// Overcharge em uso agora: [porcentagem, de onde vem ("skill" | "legado" | "")].
std::pair<int32, const char*> overcharge(map_session_data* sd) {
	static const int32 OC[11] = { 0, 7, 9, 11, 13, 15, 17, 19, 21, 23, 24 };
	const int32 skill = pc_checkskill(sd, MC_OVERCHARGE), leg = midgard::power_skill(sd, MC_OVERCHARGE);
	const int32 lv = std::clamp<int32>(std::max(skill, leg), 0, 10);
	return { OC[lv], lv == 0 ? "" : leg > skill ? "legado" : "skill" };
}

int64 drops_value(map_session_data* sd, const ResSession& s) {
	int64 v = 0;
	for (const auto& [id, it] : s.items)
		v += static_cast<int64>(pending(it)) * npc_unit(sd, id);
	return v;
}
int64 net(const ResSession& s) { return s.z_sell + s.z_mob + s.z_reward - s.z_buy - s.z_skill; }

/// Manda `@@event botres {..}` em linhas que cabem no chat (cada linha é um objeto com parte dos campos).
void push_fields(map_session_data* sd, const std::string& fields) {
	const std::string head = "@@event botres {";
	std::string line = head;
	size_t from = 0;
	while (from < fields.size()) {
		size_t comma = fields.find(',', from);
		if (comma == std::string::npos)
			comma = fields.size();
		const std::string f = fields.substr(from, comma - from);
		if (line.size() > head.size() && line.size() + f.size() + 2 > LINE) {
			clif_displaymessage(sd->fd, (line + "}").c_str());
			line = head;
		}
		line += (line.size() > head.size() ? "," : "") + f;
		from = comma + 1;
	}
	clif_displaymessage(sd->fd, (line + "}").c_str());
}

void push(map_session_data* sd, ResChar& c) {
	const ResSession& s = c.cur;
	char buf[320];
	snprintf(buf, sizeof(buf), ",\"t\":%lld,\"x\":%lld,\"j\":%lld,\"k\":%d,\"d\":%d,\"z\":%lld,\"dv\":%lld,\"rev\":%d,\"zr\":%d",
		static_cast<long long>(s.t_ms / 1000), static_cast<long long>(s.exp), static_cast<long long>(s.jexp), s.kills, s.deaths,
		static_cast<long long>(net(s)), static_cast<long long>(drops_value(sd, s)), c.rev, c.zerar ? 1 : 0);
	push_fields(sd, resumo_live(sd) + buf);
	c.pushed = gettick();
}

std::string json_session(map_session_data* sd, const ResSession& s) {
	const auto [oc, from] = overcharge(sd);
	char head[512];
	snprintf(head, sizeof(head),
		"{\"t\":%lld,\"x\":%lld,\"j\":%lld,\"k\":%d,\"d\":%d,\"st\":%d,\"zs\":%lld,\"zm\":%lld,\"zr\":%lld,\"zb\":%lld,\"zk\":%lld,\"t0\":%lld,\"oc\":%d,\"ocf\":\"%s\"",
		static_cast<long long>(s.t_ms / 1000), static_cast<long long>(s.exp), static_cast<long long>(s.jexp), s.kills, s.deaths, s.stucks,
		static_cast<long long>(s.z_sell), static_cast<long long>(s.z_mob), static_cast<long long>(s.z_reward),
		static_cast<long long>(s.z_buy), static_cast<long long>(s.z_skill), static_cast<long long>(s.start), oc, from);
	std::string out = head;
	out += ",\"mobs\":[";
	bool first = true;
	for (const auto& [id, k] : s.mobs) {
		out += (first ? "" : ",") + std::string("[") + std::to_string(id) + "," + std::to_string(k) + "]";
		first = false;
	}
	// it: [id, ganho, saiu, monstro, origem, NPC un., carta]
	out += "],\"it\":[";
	first = true;
	for (const auto& [id, it] : s.items) {
		std::shared_ptr<item_data> d = item_db.find(id);
		out += (first ? "" : ",") + std::string("[") + std::to_string(id) + "," + std::to_string(it.got) + "," + std::to_string(it.gone) + ","
			+ std::to_string(it.mob) + "," + std::to_string(it.src) + "," + std::to_string(npc_unit(sd, id)) + "," + (d && d->type == IT_CARD ? "1" : "0") + "]";
		first = false;
	}
	// cs: [id, gastos, na mochila agora, NPC un. (custo de referência)]
	out += "],\"cs\":[";
	first = true;
	for (const auto& [id, n] : s.cons) {
		int32 have = 0;
		for (int32 i = 0; i < MAX_INVENTORY; ++i)
			if (sd->inventory.u.items_inventory[i].nameid == static_cast<t_itemid>(id))
				have += sd->inventory.u.items_inventory[i].amount;
		std::shared_ptr<item_data> d = item_db.find(id);
		out += (first ? "" : ",") + std::string("[") + std::to_string(id) + "," + std::to_string(n) + "," + std::to_string(have) + ","
			+ std::to_string(d ? d->value_buy : 0) + "]";
		first = false;
	}
	// mn: nome de cada monstro citado (monstro novo não está na tabela do client e aparecia como "Monstro #id")
	std::vector<int32> ids;
	for (const auto& [id, k] : s.mobs) ids.push_back(id);
	for (const auto& [id, it] : s.items) if (it.mob > 0) ids.push_back(it.mob);
	const std::string fila = resumo_fila(sd);
	for (size_t p = 0; p < fila.size(); ) {   // [[mob,"mapa",...],...]: o primeiro número de cada linha
		const size_t at = fila.find("[", p + 1);
		if (at == std::string::npos) break;
		ids.push_back(atoi(fila.c_str() + at + 1));
		p = fila.find("]", at);
		if (p == std::string::npos) break;
	}
	std::sort(ids.begin(), ids.end());
	ids.erase(std::unique(ids.begin(), ids.end()), ids.end());
	out += "],\"mn\":{";
	first = true;
	for (int32 id : ids) {
		std::shared_ptr<s_mob_db> db = id > 0 ? mob_db.find(id) : nullptr;
		if (db == nullptr)
			continue;
		std::string nm;
		for (char ch : db->jname)
			nm += (ch == '"' || ch == '\\' || static_cast<unsigned char>(ch) < 32) ? ' ' : ch;
		out += (first ? "" : ",") + std::string("\"") + std::to_string(id) + "\":\"" + nm + "\"";
		first = false;
	}
	out += "},\"fila\":" + fila + "}";
	return out;
}

/// De onde veio o item (regra do album_card_source; caixa e álbum abertos não contam, decisão do usuário).
uint8 source_of(map_session_data* sd, uint32 log_type) {
	if (log_type == LOG_TYPE_PICKDROP_PLAYER || log_type == LOG_TYPE_PICKDROP_MONSTER) {
		const char* scope = midgard::current_origin_scope();
		if (scope == nullptr)
			return 0;
		if (strcmp(scope, "mob_drop") == 0) return SRC_DROP;
		if (strcmp(scope, "mvp") == 0) return SRC_MVP;
		if (strcmp(scope, "steal") == 0) return SRC_STEAL;
		return 0;   // "ground" (largou e pegou de volta), "caixa" (Caixa de Itens), "album"...
	}
	if (log_type == LOG_TYPE_SCRIPT && sd->st != nullptr) {
		if (fake_nd != nullptr && sd->st->oid == fake_nd->id)
			return 0;   // script do item: caixa, álbum de cartas
		const npc_data* nd = map_id2nd(sd->st->oid);
		if (nd == nullptr)
			return 0;
		if (strcmp(nd->exname, "cacadas_ctrl") == 0 || strcmp(nd->exname, "BountyUIController") == 0)
			return SRC_REWARD;
		if (strcmp(nd->exname, "CompanionLife") == 0 && pc_readreg(sd, reference_uid(add_str("@mg_loot"), 0)) != 0)
			return SRC_DROP;   // saque do grupo
	}
	return 0;
}

}  // namespace

// ---------------------------------------------------------------- eventos do bot

void resumo_user_on(map_session_data* sd) {
	if (sd == nullptr)
		return;
	ResChar& c = ch(sd);
	if (c.zerar && !resumo_in_cycle(sd->status.char_id))
		archive(sd, c);
}

void resumo_notify(map_session_data* sd) {
	if (sd != nullptr)
		ch(sd);   // passa a ser acompanhado pelo resumo_tick, que avisa o widget quando liga/desliga
}

void resumo_kill(map_session_data* sd, int32 mob_id) {
	if (sd == nullptr || mob_id <= 0)
		return;
	ResChar& c = ch(sd);
	++c.cur.kills;
	++c.cur.mobs[mob_id];
	touch(c, true);
}

void resumo_death(map_session_data* sd) {
	if (sd == nullptr)
		return;
	ResChar& c = ch(sd);
	++c.cur.deaths;
	touch(c, false);
}

void resumo_stuck(map_session_data* sd) {
	if (sd == nullptr)
		return;
	ResChar& c = ch(sd);
	++c.cur.stucks;
	touch(c, false);
}

void resumo_tick(t_tick now) {
	for (auto entry = g_res.begin(); entry != g_res.end();) {
		const int32 cid = entry->first;
		ResChar& c = entry->second;
		map_session_data* sd = map_charid2sd(cid);
		if (sd == nullptr) {   // saiu do jogo: grava o que faltava e sai da lista (#673); ao voltar, o ch() relê do mod store
			if (c.dirty)
				save(cid, c, false);
			entry = g_res.erase(entry);
			continue;
		}
		++entry;
		const bool count = counting(sd, c);
		if (resumo_hunting(cid) && c.last_tick != 0) {
			c.cur.t_ms += std::clamp<t_tick>(DIFF_TICK(now, c.last_tick), 0, 1000);
			c.dirty = true;
		}
		c.last_tick = now;
		sample_exp(sd, c, count);
		// Ligou/desligou: avisa sempre (o widget abre sozinho). No fim do tick: stop() + próxima caçada da fila acontecem
		// no mesmo tick e não aparecem como "desligou".
		// #672: também pausado (você no controle) e caído, para o indicador embaixo do personagem, com ou sem o widget aberto.
		const int32 coarse = resumo_coarse(sd);
		const bool changed = coarse != c.coarse;
		if (c.sub && (DIFF_TICK(now, c.pushed) >= PUSH_MS || changed))
			push(sd, c);
		else if (changed)
			push_fields(sd, resumo_live(sd));
		c.coarse = coarse;
		if (c.dirty && DIFF_TICK(now, c.saved) >= SAVE_MS)
			save(cid, c, false);
	}
}

std::string resumo_curto(map_session_data* sd) {
	const int32 cid = sd->status.char_id;
	const auto found = g_res.find(cid);
	const ResSession vazia, &s = found != g_res.end() ? found->second.cur : vazia;
	struct Linha { int32 id, got, marca; int64 valor; };
	std::vector<Linha> itens;
	itens.reserve(s.items.size());
	for (const auto& [id, it] : s.items) {
		const std::shared_ptr<item_data> d = item_db.find(id);
		itens.push_back({ id, it.got, d && d->type == IT_CARD ? 1 : (it.src & SRC_MVP) != 0 ? 2 : 0, static_cast<int64>(it.got) * npc_unit(sd, id) });
	}
	std::sort(itens.begin(), itens.end(), [](const Linha& a, const Linha& b) {
		const int32 ma = a.marca == 1 ? 2 : a.marca == 2 ? 1 : 0, mb = b.marca == 1 ? 2 : b.marca == 2 ? 1 : 0;
		return ma != mb ? ma > mb : a.valor != b.valor ? a.valor > b.valor : a.id < b.id;
	});
	if (itens.size() > 40)
		itens.resize(40);
	std::string out = "[" + std::to_string(cid) + "," + std::to_string(resumo_coarse(sd)) + "," + std::to_string(s.t_ms / 1000) + "," + std::to_string(s.exp)
		+ "," + std::to_string(s.jexp) + "," + std::to_string(s.kills) + "," + std::to_string(s.deaths) + "," + std::to_string(net(s)) + ",[";
	for (size_t i = 0; i < itens.size(); ++i)
		out += (i ? ",[" : "[") + std::to_string(itens[i].id) + "," + std::to_string(itens[i].got) + "," + std::to_string(itens[i].marca) + "]";
	return out + "]]";
}

bool resumo_ui(map_session_data* sd, const char* req, const char* verb, const char* rest) {
	if (strncmp(verb, "res-", 4) != 0)
		return false;
	ResChar& c = ch(sd);
	auto reply = [&](const std::string& payload) {
		constexpr size_t CHUNK = 180;
		const size_t parts = std::max<size_t>(1, (payload.size() + CHUNK - 1) / CHUNK);
		for (size_t i = 0; i < parts; ++i) {
			const std::string line = std::string("@@reply ") + req + " " + std::to_string(i + 1) + "/" + std::to_string(parts)
				+ " " + payload.substr(i * CHUNK, CHUNK);
			clif_displaymessage(sd->fd, line.c_str());
		}
	};
	const std::string v = verb + 4;
	if (v == "sub") {
		c.sub = rest != nullptr && atoi(rest) != 0;
		reply("ok");
		if (c.sub)
			push(sd, c);
	} else if (v == "get") {
		const int32 h = rest != nullptr ? atoi(rest) : 0;
		reply("ok|" + json_session(sd, h == 1 ? c.h1 : h == 2 ? c.h2 : c.cur));
	} else if (v == "zerar") {
		archive(sd, c);
		reply("ok|" + json_session(sd, c.cur));
		if (c.sub)
			push(sd, c);
	} else if (v == "opt") {
		char key[16] = "";
		int32 val = 0;
		if (rest == nullptr || sscanf(rest, "%15s %d", key, &val) != 2 || strcmp(key, "zerar") != 0) {
			reply("erro|opção desconhecida");
			return true;
		}
		c.zerar = val != 0;
		mod_store::s_value mv;
		mv.number = c.zerar ? 1 : 0;
		std::string err;
		mod_store::set(doc(sd), "res.zerar", mv, err);
		reply("ok");
	} else {
		reply("erro|verbo desconhecido: " + std::string(verb));
	}
	return true;
}

}  // namespace autocaca

// ---------------------------------------------------------------- ganchos do rAthena

void autocaca_resumo_item(map_session_data* sd, int32 idx, int32 amount, uint32 log_type) {
	using namespace autocaca;
	if (sd == nullptr || idx < 0 || idx >= MAX_INVENTORY || amount <= 0)
		return;
	ResChar* const p = counting_char(sd);   // #673: sem criar estado para quem não caça
	if (p == nullptr)
		return;
	ResChar& c = *p;
	const uint8 src = source_of(sd, log_type);
	if (src == 0)
		return;
	ResItem& it = c.cur.items[static_cast<int32>(sd->inventory.u.items_inventory[idx].nameid)];
	it.got += amount;
	it.src |= src;
	if (src != SRC_REWARD) {
		const int32 mob = midgard::current_origin_ref();
		if (mob > 0)
			it.mob = mob;
	}
	touch(c, true);
}

void autocaca_resumo_delitem(map_session_data* sd, int32 idx, int32 amount, uint32 log_type) {
	using namespace autocaca;
	if (sd == nullptr || idx < 0 || idx >= MAX_INVENTORY || amount <= 0)
		return;
	// Guardar na Kafra não tira o item da conta (continua seu, a vender); o resto sai.
	if (log_type == LOG_TYPE_STORAGE || log_type == LOG_TYPE_GSTORAGE)
		return;
	ResChar* const p = counting_char(sd);   // #673: sem criar estado para quem não caça
	if (p == nullptr)
		return;
	ResChar& c = *p;
	const int32 id = static_cast<int32>(sd->inventory.u.items_inventory[idx].nameid);
	bool lists = false;
	if (log_type == LOG_TYPE_CONSUME) {
		c.cur.cons[id] += amount;
		lists = true;
	}
	auto it = c.cur.items.find(id);
	if (it != c.cur.items.end()) {
		it->second.gone = std::min(it->second.got, it->second.gone + amount);
		lists = true;
	}
	if (lists)
		touch(c, true);
}

void autocaca_resumo_zeny(map_session_data* sd, int32 delta, uint32 log_type) {
	using namespace autocaca;
	if (sd == nullptr || delta == 0)
		return;
	ResChar* const p = counting_char(sd);   // #673: sem criar estado para quem não caça
	if (p == nullptr)
		return;
	ResChar& c = *p;
	ResSession& s = c.cur;
	if (delta > 0) {
		if (log_type == LOG_TYPE_NPC) s.z_sell += delta;
		else if (log_type == LOG_TYPE_PICKDROP_PLAYER || log_type == LOG_TYPE_PICKDROP_MONSTER || log_type == LOG_TYPE_MVP || log_type == LOG_TYPE_STEAL) s.z_mob += delta;
		else if (log_type == LOG_TYPE_SCRIPT && source_of(sd, log_type) == SRC_REWARD) s.z_reward += delta;
		else return;   // Mercado, troca, correio, banco, GM, NPC de script: fora da caça
	} else {
		if (log_type == LOG_TYPE_NPC) s.z_buy -= delta;
		else if (log_type == LOG_TYPE_CONSUME) s.z_skill -= delta;
		else return;
	}
	touch(c, false);
}
