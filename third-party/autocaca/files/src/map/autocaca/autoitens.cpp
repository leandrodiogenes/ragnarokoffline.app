// Itens automaticos no source. Ver autoitens.hpp e ro-source/AUTOITENS-PROJECT.md.
//
// A1 -- Auto Sell: porte 1:1 do NPC npc/mods/auto-sell/auto_sell.txt (mesmas chaves no mod store
// "auto-sell", mesmas respostas @@reply), para a AutoSellWindow continuar igual e o bot poder
// vender na hora (autosell_run). Regras: por ID (gatilho:manter:ativa) vendem copias sem refino,
// carta, encanto, vinculo, aluguel e favorito; por ASSINATURA (refino + 4 cartas + 5 runas) so a
// versao exata. Travas da mochila (autosell.lock/lslot) nunca sao tocadas. Sem preco = descarta.
// Protecoes do Midgard (item_guard.hpp, #284/#285) valem para as duas: equipamento que ja saiu da Kafra e afixo protegido.
// Overcharge como na loja de verdade (o NPC ja aplicava).
//
// A0 -- Armazem sem a Kafra: o armazem do personagem fica em memoria desde o login
// (pc.cpp: intif_storage_request) e e salvo pelo save periodico/logout quando `dirty`.
// Guardar replica o storage_additem (static no storage.cpp) SEM os pacotes de armazem: com a
// janela fechada o cliente nao tem o que desenhar; ao abrir a Kafra ele recebe a lista inteira.
#include "autoitens.hpp"
#include "autocaca.hpp"  // #1340: comida que o bot repõe

#include "../inventario/lote.hpp"  // #240
#include "../inventario/casas.hpp"  // #1030: Auto Store pela receita do Organizar

#include <algorithm>
#include <cctype>
#include <cstdarg>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <map>
#include <set>
#include <unordered_map>
#include <string>
#include <vector>

#include <common/nullpo.hpp>
#include <common/showmsg.hpp>
#include <common/sql.hpp>
#include <common/strlib.hpp>
#include <common/timer.hpp>
#include <common/utilities.hpp>

#include "../clif.hpp"
#include "../midgard/grupo.hpp"
#include "../midgard/item_guard.hpp"
#include "../midgard/powers.hpp"
#include "../intif.hpp"
#include "../itemdb.hpp"
#include "../log.hpp"
#include "../map.hpp"
#include "../mod_store.hpp"
#include "../npc.hpp"
#include "../pc.hpp"
#include "../skill.hpp"
#include "../storage.hpp"

namespace {

// ---------------------------------------------------------------- mod store do mod "auto-sell"

const char* MOD = "auto-sell";
const char* MOD_STORE = "auto-store";
const char* g_mod = MOD;  // qual mod o helper do mod store usa agora
const char* SCOPES[3] = { "char", "account", "global" };
const int32 CODES[3] = { 2, 1, 0 };

mod_store::s_target doc(map_session_data* sd, int32 sc) {
	mod_store::s_target t;
	t.mod = g_mod;
	t.scope = sc == 0 ? mod_store::SCOPE_CHAR : sc == 1 ? mod_store::SCOPE_ACCOUNT : mod_store::SCOPE_GLOBAL;
	// #827: "Toda a conta" é a conta principal: o membro do grupo mora numa conta ligada (grp<cid>) e não achava as regras dela.
	t.owner = sc == 0 ? sd->status.char_id : sc == 1 ? midgard::conta_de(*sd) : 0;
	return t;
}

/// Codigo do cliente (2 char, 1 conta, 0 global) -> indice em SCOPES.
int32 scope_of_code(const std::string& c) {
	return c == "2" ? 0 : c == "1" ? 1 : 2;
}

std::string ms_str(map_session_data* sd, int32 sc, const std::string& path) {
	mod_store::s_value v;
	bool found = false;
	std::string err;
	if (!mod_store::get(doc(sd, sc), path, v, found, err) || !found)
		return "";
	return v.is_string ? v.text : std::to_string(v.number);
}

int64 ms_int(map_session_data* sd, int32 sc, const std::string& path) {
	const std::string s = ms_str(sd, sc, path);
	return s.empty() ? 0 : atoll(s.c_str());
}

bool ms_exists(map_session_data* sd, int32 sc, const std::string& path) {
	bool out = false;
	std::string err;
	return mod_store::exists(doc(sd, sc), path, out, err) && out;
}

// Teto de regras por escopo. O limite real e o espaco do mod store (64 KB por personagem/conta,
// 1 MB global): ~1500 regras do Auto Store ou ~400 por assinatura do Auto Sell cabem no personagem.
constexpr int32 MAX_RULES = 2000;

bool ms_set_str(map_session_data* sd, int32 sc, const std::string& path, const std::string& text) {
	mod_store::s_value v;
	v.is_string = true;
	v.text = text;
	std::string err;
	return mod_store::set(doc(sd, sc), path, v, err);
}

bool ms_set_int(map_session_data* sd, int32 sc, const std::string& path, int64 n) {
	mod_store::s_value v;
	v.number = n;
	std::string err;
	return mod_store::set(doc(sd, sc), path, v, err);
}

void ms_del(map_session_data* sd, int32 sc, const std::string& path) {
	int32 removed = 0;
	std::string err;
	mod_store::remove(doc(sd, sc), path, removed, err);
}

std::vector<std::string> ms_keys(map_session_data* sd, int32 sc, const std::string& path) {
	std::vector<std::string> out;
	std::string err;
	mod_store::keys(doc(sd, sc), path, out, err);
	return out;
}

// ---------------------------------------------------------------- respostas

/// Como o S_Reply do NPC, em partes que cabem numa linha (o cliente junta as partes).
void reply(map_session_data* sd, const std::string& req, const std::string& payload) {
	constexpr size_t CHUNK = 180;
	const size_t parts = std::max<size_t>(1, (payload.size() + CHUNK - 1) / CHUNK);
	for (size_t i = 0; i < parts; ++i) {
		const std::string line = "@@reply " + req + " " + std::to_string(i + 1) + "/" + std::to_string(parts) + " "
			+ payload.substr(i * CHUNK, CHUNK);
		clif_displaymessage(sd->fd, line.c_str());
	}
}

bool is_number(const std::string& s, int64& out) {
	if (s.empty() || s.size() > 11)
		return false;
	size_t i = (s[0] == '-') ? 1 : 0;
	if (i == s.size())
		return false;
	for (; i < s.size(); ++i)
		if (!ISDIGIT(s[i]))
			return false;
	out = atoll(s.c_str());
	return std::to_string(out) == s;  // como o `x$ != "" + x` do NPC: sem zeros a esquerda
}

std::shared_ptr<item_data> item_of(int64 id) {
	if (id < 1 || id > 2000000000)
		return nullptr;
	return item_db.find(static_cast<t_itemid>(id));
}

bool protected_type(const item_data* id) {
	return id->type == IT_PETEGG || id->type == IT_CASH;
}

// ---------------------------------------------------------------- mochila

item& inv(map_session_data* sd, int32 i) {
	return sd->inventory.u.items_inventory[i];
}

/// Nunca consome copia equipada, vinculada, alugada, favorita, refinada, encantada, quebrada ou com carta.
bool safe_slot(const item& it) {
	if (it.equip || it.bound || it.expire_time || it.refine || it.enchantgrade || it.attribute || it.favorite)
		return false;
	for (int32 k = 0; k < MAX_SLOTS; ++k)
		if (it.card[k])
			return false;
	return true;
}

/// refino:c1:c2:c3:c4:o1:v1:p1:...:o5:v5:p5 (o "nucleo" da assinatura).
std::string core_of(const item& it) {
	std::string c = std::to_string(it.refine);
	for (int32 k = 0; k < 4; ++k)
		c += ":" + std::to_string(k < MAX_SLOTS ? static_cast<int64>(it.card[k]) : 0);
	for (int32 k = 0; k < 5; ++k) {
		const bool has = k < MAX_ITEM_RDM_OPT;
		c += ":" + std::to_string(has ? it.option[k].id : 0) + ":" + std::to_string(has ? it.option[k].value : 0) + ":"
			+ std::to_string(has ? static_cast<int32>(it.option[k].param) : 0);
	}
	return c;
}

// ---------------------------------------------------------------- operacoes

void op_list(map_session_data* sd, const std::string& req) {
	std::vector<std::string> entries;
	std::set<std::string> seen, sseen;
	for (int32 sc = 0; sc < 3; ++sc)
		for (const std::string& k : ms_keys(sd, sc, "autosell.rule")) {
			const int64 id = atoll(k.c_str());
			if (id < 1 || !seen.insert(std::to_string(id)).second)
				continue;
			entries.push_back(std::to_string(id) + ":" + ms_str(sd, sc, "autosell.rule." + k) + ":" + std::to_string(CODES[sc]));
		}
	for (int32 sc = 0; sc < 3; ++sc)
		for (const std::string& k : ms_keys(sd, sc, "autosell.srule")) {
			if (!sseen.insert(k).second)
				continue;
			entries.push_back("S" + k + ":" + ms_str(sd, sc, "autosell.srule." + k) + ":" + std::to_string(CODES[sc]));
		}
	std::string out = "ok|" + std::to_string(ms_int(sd, 0, "autosell.enabled")) + "|";
	for (const std::string& e : entries)
		out += e + ",";
	reply(sd, req, out);
}

void op_inventory(map_session_data* sd, const std::string& req) {
	std::string out = "ok|";
	for (int32 i = 0; i < MAX_INVENTORY; ++i) {
		const item& it = inv(sd, i);
		if (it.nameid == 0 || it.amount <= 0 || !safe_slot(it))
			continue;
		const item_data* id = sd->inventory_data[i];
		out += std::to_string(it.nameid) + ":" + std::to_string(it.amount) + ":" + std::to_string(id ? static_cast<int32>(id->type) : 0) + ",";
	}
	reply(sd, req, out);
}

void op_info(map_session_data* sd, const std::string& req, const std::vector<std::string>& a) {
	std::string out = "ok|";
	for (size_t i = 2; i < a.size() && i < 9; ++i) {
		std::shared_ptr<item_data> id = item_of(atoll(a[i].c_str()));
		if (id != nullptr)
			out += std::to_string(id->nameid) + ":" + std::to_string(static_cast<int32>(id->type)) + ":" + std::to_string(id->value_sell) + ",";
	}
	reply(sd, req, out);
}

int32 rules_in(map_session_data* sd, int32 sc) {
	return static_cast<int32>(ms_keys(sd, sc, "autosell.rule").size() + ms_keys(sd, sc, "autosell.srule").size());
}

/// Grava uma regra por ID do Auto Sell. "" = gravou; senao o motivo.
std::string sell_set(map_session_data* sd, const std::string& ids, const std::string& trigs, const std::string& keeps, const std::string& flag, const std::string& scin) {
	int64 id = 0, trig = 0, keep = 0;
	if (!is_number(ids, id) || item_of(id) == nullptr || !is_number(trigs, trig) || trig < 0 || trig > 100000
		|| !is_number(keeps, keep) || keep < 0 || keep > 100000 || (flag != "0" && flag != "1")
		|| (scin != "0" && scin != "1" && scin != "2"))
		return "ID ou quantidades invalidas.";
	if (protected_type(item_of(id).get()))
		return "O Auto Sell protege ovos de pet e itens de cash.";
	const int32 sc = scope_of_code(scin);
	const std::string key = "autosell.rule." + std::to_string(id);
	if (!ms_exists(sd, sc, key) && rules_in(sd, sc) >= MAX_RULES)
		return "Limite de " + std::to_string(MAX_RULES) + " regras neste escopo.";
	for (int32 o = 0; o < 3; ++o)
		if (o != sc)
			ms_del(sd, o, key);
	if (!ms_set_str(sd, sc, key, std::to_string(trig) + ":" + std::to_string(keep) + ":" + flag))
		return "Nao foi possivel salvar a regra: o espaco de regras deste escopo encheu (use outro escopo ou apague regras antigas).";
	return "";
}

/// #1789: a mesma regra para varios itens. `ids` separados por virgula; `grava` devolve "" ou o motivo.
/// Resposta: ok|<gravadas>|<recusadas>|<motivo da primeira recusa>|<ids recusados>
template <typename F> std::string varios(const std::string& ids, F grava) {
	int32 ok = 0, nao = 0;
	std::string por, quais;
	for (size_t at = 0; at <= ids.size() && !ids.empty();) {
		const size_t v = std::min(ids.find(',', at), ids.size());
		const std::string um = ids.substr(at, v - at);
		at = v + 1;
		if (um.empty())
			continue;
		if (const std::string r = grava(um); r.empty())
			++ok;
		else {
			++nao;
			quais += (quais.empty() ? "" : ",") + um.substr(0, um.find(':'));
			if (por.empty())
				por = r;
		}
	}
	return ok + nao == 0 ? "err|Nenhum item no pedido." : "ok|" + std::to_string(ok) + "|" + std::to_string(nao) + "|" + por + "|" + quais;
}

}  // namespace

// ---------------------------------------------------------------- vender (tick)

bool autosell_run(map_session_data* sd, int32& sold, int64& earned, int32& discarded) {
	g_mod = MOD;
	sold = 0;
	earned = 0;
	discarded = 0;
	if (sd == nullptr || ms_int(sd, 0, "autosell.enabled") == 0)
		return false;
	if (sd->state.storage_flag)
		return true;  // #770: ligado, mas espera a Kafra fechar (o mesmo da Reciclagem)

	struct Rule { int32 id, trig, keep; };
	struct SRule { int32 id, trig, keep; bool on; std::string core; };
	std::vector<Rule> rules;
	std::vector<SRule> srules;
	std::set<int32> seen;
	std::set<std::string> sseen;
	for (int32 sc = 0; sc < 3; ++sc)
		for (const std::string& k : ms_keys(sd, sc, "autosell.rule")) {
			const int32 id = atoi(k.c_str());
			if (id < 1 || seen.count(id))
				continue;
			int32 t = 0, kp = 0;
			char on[8] = "";
			const std::string v = ms_str(sd, sc, "autosell.rule." + k);
			if (sscanf(v.c_str(), "%d:%d:%7s", &t, &kp, on) != 3)
				continue;
			seen.insert(id);
			if (strcmp(on, "1") == 0)
				rules.push_back({ id, t, kp });
		}
	for (int32 sc = 0; sc < 3; ++sc)
		for (const std::string& k : ms_keys(sd, sc, "autosell.srule")) {
			if (sseen.count(k))
				continue;
			const std::string v = ms_str(sd, sc, "autosell.srule." + k);
			if (std::count(v.begin(), v.end(), ':') != 22)
				continue;
			sseen.insert(k);
			SRule r;
			r.id = atoi(k.c_str());
			int32 on = 0;
			sscanf(v.c_str(), "%d:%d:%d", &r.trig, &r.keep, &on);
			r.on = on == 1;
			size_t p = 0;
			for (int32 n = 0; n < 3; ++n)
				p = v.find(':', p) + 1;
			r.core = v.substr(p);
			srules.push_back(r);
		}
	if (rules.empty() && srules.empty())
		return true;

	static const int32 OC[11] = { 0, 7, 9, 11, 13, 15, 17, 19, 21, 23, 24 };
	const int32 oc = OC[std::clamp<int32>(std::max<int32>(pc_checkskill(sd, MC_OVERCHARGE), midgard::power_skill(sd, MC_OVERCHARGE)), 0, 10)];

	// #467: uma passada pela mochila por tick (slots agrupados por item, em ordem) e as travas de slot lidas uma vez.
	// Antes: os 600 slots por regra, de novo a cada pilha vendida, e uma consulta ao mod store por slot casado.
	std::unordered_map<int32, std::vector<int32>> slots_of;
	for (int32 i = 0; i < MAX_INVENTORY; ++i)
		if (inv(sd, i).nameid != 0)
			slots_of[static_cast<int32>(inv(sd, i).nameid)].push_back(i);
	std::set<int32> locked_slots;
	for (const std::string& k : ms_keys(sd, 0, "autosell.lslot"))
		if (sd->fd != 0 && ms_int(sd, 0, "autosell.lslot." + k) != 0)
			locked_slots.insert(atoi(k.c_str()));
	// #1762: sem client ninguem atualiza o lslot, e as posicoes mudam ao entrar no jogo: as travas vem da marca guardada no banco.
	if (sd->fd == 0 && !midgard::locked_copies(*sd, locked_slots))
		return true;
	const auto slot_free = [&](int32 i) {
		const item& it = inv(sd, i);
		return !it.equip && !it.bound && !it.expire_time && !it.attribute && !it.favorite && !locked_slots.count(i);
	};
	static const std::vector<int32> no_slots;
	const auto slots = [&](int32 id) -> const std::vector<int32>& { const auto f = slots_of.find(id); return f != slots_of.end() ? f->second : no_slots; };

	// Copias cobertas por regra de assinatura (ativa ou pausada): a regra por ID nao mexe nelas.
	std::set<int32> covered;
	for (const SRule& r : srules)
		for (const int32 i : slots(r.id))
			if (!covered.count(i) && core_of(inv(sd, i)) == r.core)
				covered.insert(i);

	auto sell_from = [&](int32 id, int32 trig, int32 keep, auto match) {
		std::shared_ptr<item_data> data = item_of(id);
		if (data == nullptr || protected_type(data.get()))
			return;
		const std::vector<int32>& mine = slots(id);
		int32 have = 0;
		for (const int32 i : mine)
			if (static_cast<int32>(inv(sd, i).nameid) == id && match(i))
				have += inv(sd, i).amount;
		if (have <= trig || have <= keep)
			return;
		int32 left = have - keep;
		const bool discard = data->value_sell <= 0;
		// Travas do item_db (#188): NoSell nunca vende (o NPC do rAthena também recusa) e NoDrop nunca
		// descarta. Ex.: a Caixa de Itens (59910) tem as duas e guarda outros itens.
		if (discard ? data->flag.trade_restriction.drop : data->flag.trade_restriction.sell)
			return;
		const int64 unit = discard ? 0 : static_cast<int64>(data->value_sell) * (100 + oc) / 100;
		if (!discard && unit <= 0)
			return;
		size_t at = mine.size();   // do último slot para o primeiro, como antes
		while (left > 0) {
			int32 slot = -1;
			while (at > 0 && slot < 0) {
				const int32 i = mine[--at];
				if (static_cast<int32>(inv(sd, i).nameid) == id && match(i))
					slot = i;
			}
			if (slot < 0)
				break;
			int32 amount = std::min(left, static_cast<int32>(inv(sd, slot).amount));
			if (discard) {
				pc_delitem(sd, slot, amount, 0, 0, LOG_TYPE_NPC);
				discarded += amount;
			} else {
				amount = static_cast<int32>(std::min<int64>(amount, (1000000000LL - sd->status.zeny) / unit));
				if (amount <= 0)
					break;
				pc_delitem(sd, slot, amount, 0, 0, LOG_TYPE_NPC);
				pc_getzeny(sd, static_cast<int32>(unit * amount), LOG_TYPE_NPC);
				sold += amount;
				earned += unit * amount;
			}
			left -= amount;
		}
	};

	for (const SRule& r : srules) {
		if (!r.on)
			continue;
		sell_from(r.id, r.trig, r.keep, [&](int32 i) {
			return slot_free(i) && core_of(inv(sd, i)) == r.core && !midgard::guarded(sd, inv(sd, i), midgard::GUARD_SELL);
		});
	}
	for (const Rule& r : rules) {
		if (ms_int(sd, 0, "autosell.lock." + std::to_string(r.id)) != 0)
			continue;  // travado na mochila: nunca vende nem descarta
		sell_from(r.id, r.trig, r.keep, [&](int32 i) {
			return safe_slot(inv(sd, i)) && !covered.count(i) && !locked_slots.count(i)
				&& !midgard::guarded(sd, inv(sd, i), midgard::GUARD_SELL);  // passou pela Kafra, afixo protegido (#284, #285)
		});
	}
	return true;
}

// ---------------------------------------------------------------- comando

int32 autosell_atcommand(const int32 fd, map_session_data* sd, const char* message) {
	nullpo_retr(-1, sd);
	g_mod = MOD;
	(void)fd;
	std::vector<std::string> a;  // a[0] = id do pedido, a[1] = operacao, depois os argumentos
	{
		std::string tok;
		for (const char* c = message ? message : ""; ; ++c) {
			if (*c == '\0' || *c == ' ') {
				if (!tok.empty())
					a.push_back(tok);
				tok.clear();
				if (*c == '\0')
					break;
			} else {
				tok += *c;
			}
		}
	}
	if (a.empty())
		return 0;
	const std::string req = a[0];
	int64 dummy = 0;
	if (!is_number(req, dummy))
		return 0;
	const std::string op = a.size() > 1 ? a[1] : "";
	auto arg = [&](size_t i) { return i < a.size() ? a[i] : std::string(); };

	if (op == "list") {
		op_list(sd, req);
	} else if (op == "inventory") {
		op_inventory(sd, req);
	} else if (op == "info") {
		op_info(sd, req, a);
	} else if (op == "enabled") {
		if (arg(2) != "0" && arg(2) != "1") {
			reply(sd, req, "err|Escolha ligado ou desligado.");
			return 0;
		}
		ms_set_int(sd, 0, "autosell.enabled", atoi(arg(2).c_str()));
		reply(sd, req, "ok|" + std::to_string(ms_int(sd, 0, "autosell.enabled")));
	} else if (op == "set") {
		const std::string why = sell_set(sd, arg(2), arg(3), arg(4), arg(5), arg(6));
		reply(sd, req, why.empty() ? "ok|" + arg(2) + ":" + arg(3) + ":" + arg(4) + ":" + arg(5) + ":" + arg(6) : "err|" + why);
	} else if (op == "setm") {
		// setm <gatilho> <manter> <ativa> <escopo> <id,id,...>   (#1789: a mesma regra para varios itens, num pedido so)
		reply(sd, req, varios(arg(6), [&](const std::string& id) { return sell_set(sd, id, arg(2), arg(3), arg(4), arg(5)); }));
	} else if (op == "remove") {
		int64 id = 0;
		if (!is_number(arg(2), id) || id < 1 || id > 2000000000) {
			reply(sd, req, "err|ID invalido.");
			return 0;
		}
		for (int32 sc = 0; sc < 3; ++sc)
			ms_del(sd, sc, "autosell.rule." + std::to_string(id));
		reply(sd, req, "ok|" + std::to_string(id));
	} else if (op == "sset") {
		// sset <id> <gatilho> <manter> <ativa> <escopo> <refino> <c1> <c2> <c3> <c4> <15 numeros das runas>
		if (a.size() != 27) {
			reply(sd, req, "err|Regra por assinatura incompleta.");
			return 0;
		}
		int64 v[27] = { 0 };
		for (size_t j = 2; j < 27; ++j)
			if (!is_number(a[j], v[j])) {
				reply(sd, req, "err|Numero invalido na regra.");
				return 0;
			}
		const int64 id = v[2];
		if (item_of(id) == nullptr || v[3] < 0 || v[3] > 100000 || v[4] < 0 || v[4] > 100000 || v[5] < 0 || v[5] > 1 || v[6] < 0 || v[6] > 2) {
			reply(sd, req, "err|ID ou quantidades invalidas.");
			return 0;
		}
		if (protected_type(item_of(id).get())) {
			reply(sd, req, "err|O Auto Sell protege ovos de pet e itens de cash.");
			return 0;
		}
		const int32 sc = scope_of_code(std::to_string(v[6]));
		std::string core;
		int64 h = id % 1000000007;
		for (size_t j = 7; j < 27; ++j) {
			core += (j > 7 ? ":" : "") + std::to_string(v[j]);
			h = (h * 31 + v[j]) % 1000000007;
		}
		if (h < 0)
			h += 1000000007;
		const std::string skey = std::to_string(id) + "_" + std::to_string(h);
		const std::string key = "autosell.srule." + skey;
		if (!ms_exists(sd, sc, key) && rules_in(sd, sc) >= MAX_RULES) {
			reply(sd, req, "err|Limite de " + std::to_string(MAX_RULES) + " regras neste escopo.");
			return 0;
		}
		for (int32 o = 0; o < 3; ++o)
			if (o != sc)
				ms_del(sd, o, key);
		if (!ms_set_str(sd, sc, key, std::to_string(v[3]) + ":" + std::to_string(v[4]) + ":" + std::to_string(v[5]) + ":" + core)) {
			reply(sd, req, "err|Nao foi possivel salvar a regra: o espaco de regras deste escopo encheu (use outro escopo ou apague regras antigas).");
			return 0;
		}
		reply(sd, req, "ok|" + skey);
	} else if (op == "sremove") {
		const std::string k = arg(2);
		const size_t us = k.find('_');
		int64 x = 0, y = 0;
		if (us == std::string::npos || !is_number(k.substr(0, us), x) || !is_number(k.substr(us + 1), y)) {
			reply(sd, req, "err|Regra invalida.");
			return 0;
		}
		for (int32 sc = 0; sc < 3; ++sc)
			ms_del(sd, sc, "autosell.srule." + k);
		reply(sd, req, "ok|" + k);
	} else if (op == "tick") {
		int32 sold = 0, discarded = 0;
		int64 earned = 0;
		autosell_run(sd, sold, earned, discarded);
		reply(sd, req, "ok|" + std::to_string(sold) + "|" + std::to_string(earned) + "|" + std::to_string(discarded));
	} else if (op == "lockclear") {
		int32 n = 0;
		for (const std::string& k : ms_keys(sd, 0, "autosell.lock")) {
			ms_del(sd, 0, "autosell.lock." + k);
			++n;
		}
		for (const std::string& k : ms_keys(sd, 0, "autosell.lslot")) {
			ms_del(sd, 0, "autosell.lslot." + k);
			++n;
		}
		reply(sd, req, "ok|" + std::to_string(n));
	} else if (op == "lockadd") {
		int32 c = 0;
		for (size_t j = 2; j < a.size(); ++j) {
			const std::string& tok = a[j];
			int64 n = 0;
			if (!tok.empty() && tok[0] == 's') {
				if (!is_number(tok.substr(1), n) || n < 2)
					continue;
				ms_set_int(sd, 0, "autosell.lslot." + std::to_string(n - 2), 1);  // indice do CLIENTE = servidor + 2
				++c;
				continue;
			}
			if (!is_number(tok, n) || n < 1 || n > 2000000000)
				continue;
			ms_set_int(sd, 0, "autosell.lock." + std::to_string(n), 1);
			++c;
		}
		reply(sd, req, "ok|" + std::to_string(c));
	} else if (op == "ignores") {
		std::string out = "ok|";
		for (const std::string& k : ms_keys(sd, 0, "autosell.ignore"))
			if (atoi(k.c_str()) > 0)
				out += k + ",";
		reply(sd, req, out);
	} else if (op == "ignore") {
		int64 id = 0;
		const std::string flag = arg(3);
		if (!is_number(arg(2), id) || id < 1 || id > 2000000000 || (flag != "0" && flag != "1")) {
			reply(sd, req, "err|ID invalido.");
			return 0;
		}
		const std::string key = "autosell.ignore." + std::to_string(id);
		if (flag == "1") {
			if (!ms_exists(sd, 0, key) && ms_keys(sd, 0, "autosell.ignore").size() >= 300) {
				reply(sd, req, "err|Limite de 300 itens ignorados.");
				return 0;
			}
			ms_set_int(sd, 0, key, 1);
		} else {
			ms_del(sd, 0, key);
		}
		reply(sd, req, "ok|" + std::to_string(id) + ":" + flag);
	} else {
		reply(sd, req, "err|Operacao desconhecida.");
	}
	return 0;
}

// ---------------------------------------------------------------- armazem sem Kafra (A0)
// Valem para o armazem principal (sd->storage, sempre em memoria) e para a pagina extra
// carregada em sd->premiumStorage (paginas da Kafra, mod storage-pages). Pacote de armazem so
// vai para o cliente se ESTE armazem e o que esta na tela (Kafra aberta nele).

namespace {

bool shown(map_session_data* sd, const s_storage* stor) {
	return (stor == &sd->storage && sd->state.storage_flag == 1)
		|| (stor == &sd->premiumStorage && sd->state.storage_flag == 3);
}

/// `cofre` = de quem e o armazem (#1559): o membro sem client guarda na Kafra de quem tem a conexao. nullptr = dele mesmo.
int32 put_into(map_session_data* sd, s_storage* stor, int32 idx, int32 amount, map_session_data* cofre = nullptr) {
	if (cofre == nullptr)
		cofre = sd;
	if (sd == nullptr || stor == nullptr || idx < 0 || idx >= MAX_INVENTORY)
		return 1;
	item* it = &sd->inventory.u.items_inventory[idx];
	if (it->nameid == 0 || amount < 1 || amount > it->amount || it->equip || itemdb_ishatched_egg(it))
		return 1;
	item_data* data = itemdb_search(it->nameid);
	if (data == nullptr)
		return 1;
	if (data->stack.storage && amount > data->stack.amount)
		return 2;
	if (!itemdb_canstore(it, pc_get_group_level(sd)))
		return 1;
	if (it->bound > BOUND_ACCOUNT && !pc_can_give_bounded_items(sd))
		return 1;
	const int32 max = std::min<int32>(stor->max_amount, MAX_STORAGE);
	int32 slot = -1;
	if (itemdb_isstackable2(data))
		for (int32 i = 0; i < max; ++i)
			if (compare_item(&stor->u.items_storage[i], it)) {
				if (amount > MAX_AMOUNT - stor->u.items_storage[i].amount
					|| (data->stack.storage && amount > data->stack.amount - stor->u.items_storage[i].amount))
					return 2;
				stor->u.items_storage[i].amount += amount;
				slot = i;
				break;
			}
	if (slot < 0) {
		if (stor->amount >= max)
			return 2;
		for (int32 i = 0; i < max; ++i)
			if (stor->u.items_storage[i].nameid == 0) {
				slot = i;
				break;
			}
		if (slot < 0)
			return 2;
		memcpy(&stor->u.items_storage[slot], it, sizeof(stor->u.items_storage[0]));
		stor->u.items_storage[slot].amount = amount;
		stor->amount++;
	}
	stor->dirty = true;
	if (shown(cofre, stor)) {
		clif_storageitemadded(cofre, &stor->u.items_storage[slot], slot, amount);
		clif_updatestorageamount(*cofre, stor->amount, stor->max_amount);
	}
	pc_delitem(sd, idx, amount, 0, 4, LOG_TYPE_STORAGE);
	return 0;
}

int32 take_from(map_session_data* sd, s_storage* stor, int32 sidx, int32 amount, map_session_data* cofre = nullptr) {
	if (cofre == nullptr)
		cofre = sd;
	if (sd == nullptr || stor == nullptr)
		return 1;
	if (sidx < 0 || sidx >= std::min<int32>(stor->max_amount, MAX_STORAGE) || stor->u.items_storage[sidx].nameid == 0
		|| amount < 1 || amount > stor->u.items_storage[sidx].amount)
		return 1;
	item copy = stor->u.items_storage[sidx];
	if (pc_additem(sd, &copy, amount, LOG_TYPE_STORAGE) != ADDITEM_SUCCESS)
		return 2;
	// O storage_delitem do rAthena, mas so manda pacote se ESTE armazem e o da tela (o original
	// mandava "removido" para a janela aberta mesmo quando ela mostrava outro armazem).
	item& s = stor->u.items_storage[sidx];
	s.amount -= amount;
	stor->dirty = true;
	const bool vis = shown(cofre, stor);
	if (s.amount <= 0) {
		memset(&s, 0, sizeof(s));
		stor->amount--;
		if (vis)
			clif_updatestorageamount(*cofre, stor->amount, stor->max_amount);
	}
	if (vis)
		clif_storageitemremoved(*cofre, sidx, amount);
	return 0;
}

}  // namespace

int32 autoitens_storage_put(map_session_data* sd, int32 idx, int32 amount) {
	return sd ? put_into(sd, &sd->storage, idx, amount) : 1;
}

int32 autoitens_storage_take(map_session_data* sd, int32 sidx, int32 amount) {
	return sd ? take_from(sd, &sd->storage, sidx, amount) : 1;
}

// ---------------------------------------------------------------- Auto Store (A2)
// Regras no mod store "auto-store" (as mesmas do mod antigo): autostore.rule.<id> =
// "gatilho:manter:ativa:modo[:repor[:pagina]]" (modo 0 = guardar o que passar do gatilho deixando
// "manter"; modo 1 = repor do armazem ate o gatilho; modo 2 = os dois no mesmo item: guarda como o
// modo 0 e, com menos que "repor" na mochila, tira do armazem ate "repor"), autostore.enabled,
// autostore.ignore.<id> (so esconde da lista), e autostore.kafra (1 = so perto de uma Kafra).
//
// Paginas (mod storage-pages): pagina 1 = armazem principal; pagina n = armazem premium n-1
// (openstorage2). autostore.pages (conta) = ordem das paginas visiveis na janela da Kafra; a
// regra guarda na pagina dela e, cheia, TRANSBORDA para as paginas seguintes dessa ordem; repor
// procura na mesma sequencia. As paginas extras nao ficam em memoria: o servidor pede uma por vez
// ao char-server (intif_storage_request) e o gancho no intif (autoitens_premium_received) trata a
// resposta SEM abrir a janela, guarda/repoe e salva.

namespace {

const int32 MAX_PAGES = 20;

int32 kafra_cb(block_list* bl, va_list ap) {
	bool* found = va_arg(ap, bool*);
	const npc_data* nd = reinterpret_cast<const npc_data*>(bl);
	std::string n = nd->name;
	std::string e = nd->exname;
	std::transform(n.begin(), n.end(), n.begin(), [](unsigned char c) { return static_cast<char>(TOLOWER(c)); });
	std::transform(e.begin(), e.end(), e.begin(), [](unsigned char c) { return static_cast<char>(TOLOWER(c)); });
	if (n.find("kafra") != std::string::npos || e.find("kafra") != std::string::npos)
		*found = true;
	return 0;
}

bool near_kafra(map_session_data* sd) {
	bool found = false;
	map_foreachinallrange(kafra_cb, sd, 14, BL_NPC, &found);
	return found;
}

struct StoreRule { int32 id, trig, keep, mode, scope; bool on; int32 rmin, page; };

std::vector<StoreRule> store_rules(map_session_data* sd) {
	std::vector<StoreRule> out;
	std::set<int32> seen;
	for (int32 sc = 0; sc < 3; ++sc)
		for (const std::string& k : ms_keys(sd, sc, "autostore.rule")) {
			const int32 id = atoi(k.c_str());
			if (id < 1 || seen.count(id))
				continue;
			int32 t = 0, kp = 0, on = 0, md = 0, rm = 0, pg = 1;
			const std::string v = ms_str(sd, sc, "autostore.rule." + k);
			if (sscanf(v.c_str(), "%d:%d:%d:%d:%d:%d", &t, &kp, &on, &md, &rm, &pg) < 3)
				continue;
			seen.insert(id);
			md = (md == 1 || md == 2) ? md : 0;
			pg = std::min(std::max(pg, 1), MAX_PAGES);
			out.push_back({ id, t, kp, md, CODES[sc], on == 1, md == 2 ? std::max(rm, 0) : 0, pg });
		}
	return out;
}

/// Ordem das paginas visiveis (autostore.pages, conta). Sem nada salvo: so a pagina 1.
std::vector<int32> page_order(map_session_data* sd) {
	std::vector<int32> out;
	const std::string v = ms_str(sd, 1, "autostore.pages");
	const char* c = v.c_str();
	while (*c) {
		const int32 n = atoi(c);
		if (n >= 1 && n <= MAX_PAGES && std::find(out.begin(), out.end(), n) == out.end())
			out.push_back(n);
		while (*c && *c != ',')
			++c;
		if (*c == ',')
			++c;
	}
	if (out.empty())
		out.push_back(1);
	return out;
}

/// A pagina da regra e, depois dela, as que vem em seguida na ordem da janela (transbordo).
std::vector<int32> chain_of(const std::vector<int32>& order, int32 page) {
	std::vector<int32> out{ page };
	auto at = std::find(order.begin(), order.end(), page);
	if (at != order.end())
		for (++at; at != order.end(); ++at)
			out.push_back(*at);
	return out;
}

int32 inv_have(map_session_data* sd, int32 id) {
	int32 n = 0;
	for (int32 i = 0; i < MAX_INVENTORY; ++i) {
		const item& it = inv(sd, i);
		if (static_cast<int32>(it.nameid) == id && !it.equip)
			n += it.amount;
	}
	return n;
}

/// Uma regra em andamento: em que pagina da sequencia ela esta.
struct Task { StoreRule r; std::vector<int32> chain; size_t at; bool store, restock; };

/// Trabalho de uma conta que espera uma pagina chegar do char-server.
struct Job { std::vector<Task> tasks; int32 waiting; t_tick since; int32 stored, restocked; uint32 quem = 0; };   // quem: char_id de quem guarda
std::map<uint32, Job> g_jobs;  // por account_id do cofre

/// Paginas pedidas de que o Auto Store desistiu (15 s sem resposta) e que ainda podem chegar: conta e pagina -> quantas, desde quando.
/// Sem isto a resposta atrasada nao tinha dono, e o rAthena abria a janela da Kafra com ela.
struct Late { int32 n; t_tick since; };
std::map<std::pair<uint32, int32>, Late> g_late;
const int32 LATE_MAX = 5 * 60 * 1000;  // o char-server reiniciou e nao vai responder: esquece

bool late_take(uint32 account_id, int32 page) {
	auto l = g_late.find({ account_id, page });
	if (l == g_late.end())
		return false;
	const bool valid = DIFF_TICK(gettick(), l->second.since) < LATE_MAX;
	if (!valid || --l->second.n <= 0)
		g_late.erase(l);
	return valid;
}

/// O armazem da pagina, se ja esta em memoria (principal, ou a extra carregada agora).
s_storage* page_storage(map_session_data* sd, int32 page) {
	if (page == 1)
		return &sd->storage;
	s_storage* p = &sd->premiumStorage;
	if (p->stor_id == page - 1 && p->max_amount > 0)
		return p;
	return nullptr;
}

/// Aplica as tarefas que estao nesta pagina. Avanca as que precisam da pagina seguinte.
void run_page(map_session_data* sd, map_session_data* cofre, s_storage* stor, int32 page, std::vector<Task>& tasks, int32& stored, int32& restocked) {
	const int32 max = std::min<int32>(stor->max_amount, MAX_STORAGE);
	for (Task& t : tasks) {
		if (t.at >= t.chain.size() || t.chain[t.at] != page)
			continue;
		const StoreRule& r = t.r;
		bool next = false;
		if (t.store) {
			const int32 floor = r.mode == 2 ? std::max(r.keep, r.rmin) : r.keep;
			int32 left = inv_have(sd, r.id) - floor;
			bool full = false;
			for (int32 i = MAX_INVENTORY - 1; i >= 0 && left > 0; --i) {
				const item& it = inv(sd, i);
				if (static_cast<int32>(it.nameid) != r.id || it.equip || it.amount <= 0)
					continue;
				const int32 n = std::min(left, static_cast<int32>(it.amount));
				const int32 res = put_into(sd, stor, i, n, cofre);
				if (res == 2) {
					full = true;  // pagina cheia / pilha no limite: tenta a proxima
					break;
				}
				if (res == 0) {
					stored += n;
					left -= n;
				}
			}
			if (left > 0 && full)
				next = true;
			else
				t.store = false;
		}
		if (t.restock) {
			const int32 target = r.mode == 2 ? r.rmin : r.trig;
			int32 need = target - inv_have(sd, r.id);
			bool bagfull = false;
			for (int32 i = 0; i < max && need > 0; ++i) {
				const item& it = stor->u.items_storage[i];
				if (static_cast<int32>(it.nameid) != r.id || it.amount <= 0)
					continue;
				const int32 n = std::min(need, static_cast<int32>(it.amount));
				if (take_from(sd, stor, i, n, cofre) != 0) {
					bagfull = true;  // mochila sem espaco/peso: para de vez
					break;
				}
				restocked += n;
				need -= n;
			}
			if (need > 0 && !bagfull)
				next = true;
			else
				t.restock = false;
		}
		if (next && (t.store || t.restock))
			++t.at;
		else
			t.at = t.chain.size();
	}
	if (stor == &cofre->premiumStorage && stor->dirty)
		storage_premiumStorage_save(cofre);
}

/// Segue o trabalho: tudo que esta em memoria roda agora; a primeira pagina que falta e pedida
/// ao char-server (o resto continua quando ela chegar). Devolve a pagina pedida (0 = terminou).
int32 continue_job(map_session_data* sd, map_session_data* cofre, std::vector<Task>& tasks, int32& stored, int32& restocked) {
	for (int32 guard = 0; guard < MAX_PAGES * 4; ++guard) {
		int32 page = 0;
		for (const Task& t : tasks)
			if (t.at < t.chain.size()) {
				page = t.chain[t.at];
				break;
			}
		if (page == 0)
			return 0;
		if (s_storage* stor = page_storage(cofre, page)) {
			run_page(sd, cofre, stor, page, tasks, stored, restocked);
			continue;
		}
		// Com uma pagina extra aberta na tela, o espaco dela esta ocupado: tenta no proximo ciclo.
		if (cofre->state.storage_flag == 3)
			return 0;
		if (!intif_storage_request(cofre, TABLE_STORAGE, static_cast<uint8>(page - 1), STOR_MODE_ALL))
			return 0;
		return page;
	}
	return 0;
}

}  // namespace

bool autoitens_waiting(uint32 account_id) {
	auto j = g_jobs.find(account_id);
	return j != g_jobs.end() && DIFF_TICK(gettick(), j->second.since) < 15000;
}

void autoitens_late(uint32 account_id, int32 page) {
	Late& l = g_late[{ account_id, page }];
	l.n++;
	l.since = gettick();
	ShowInfo("Auto Store: a pagina %d da conta %u passou de 15 s sem resposta; a que chegar atrasada nao abre a Kafra.\n", page, account_id);
}

bool autoitens_premium_received(map_session_data* sd, const s_storage* p) {
	if (sd == nullptr || p == nullptr)
		return false;
	auto j = g_jobs.find(sd->status.account_id);
	if (j == g_jobs.end() || j->second.waiting != p->stor_id + 1)
		return late_take(sd->status.account_id, p->stor_id + 1);  // true = resposta atrasada, descarta; false = nao foi o Auto Store que pediu: o rAthena abre normalmente
	Job job = std::move(j->second);
	g_jobs.erase(j);
	map_session_data* quem = job.quem == 0 || job.quem == sd->status.char_id ? sd : map_charid2sd(static_cast<int32>(job.quem));
	// O jogador abriu outra pagina enquanto isto vinha: nao pisa nela (tenta no proximo ciclo).
	if (sd->state.storage_flag == 3)
		return true;
	s_storage* ps = &sd->premiumStorage;
	// Em memoria e mais novo que o banco (alterado e ainda nao salvo): fica com o de memoria.
	if (!(ps->stor_id == p->stor_id && ps->dirty))
		memcpy(ps, p, sizeof(*ps));
	ps->state.put = 1;
	ps->state.get = 1;
	const char* prev = g_mod;
	g_mod = MOD_STORE;
	const int32 st0 = job.stored, rs0 = job.restocked;
	if (quem == nullptr || (quem != sd && !midgard::grupo_cuida(*sd, *quem))) {   // saiu do jogo enquanto a pagina vinha (#1738: morador em missao tambem guarda)
		g_mod = prev;
		return true;
	}
	run_page(quem, sd, ps, p->stor_id + 1, job.tasks, job.stored, job.restocked);
	const int32 wait = continue_job(quem, sd, job.tasks, job.stored, job.restocked);
	g_mod = prev;
	if (quem == sd && (job.stored > st0 || job.restocked > rs0)) {
		char msg[CHAT_SIZE_MAX];
		safesnprintf(msg, sizeof(msg), "Auto Store: guardou %d, repos %d (paginas extras).", job.stored - st0, job.restocked - rs0);
		clif_displaymessage(sd->fd, msg);
	}
	if (wait) {
		job.waiting = wait;
		job.since = gettick();
		g_jobs[sd->status.account_id] = std::move(job);
	}
	return true;
}

bool autostore_run(map_session_data* sd, int32& stored, int32& restocked, const char** why) {
	g_mod = MOD_STORE;
	stored = 0;
	restocked = 0;
	if (why)
		*why = "";
	if (sd == nullptr || ms_int(sd, 0, "autostore.enabled") == 0) {
		if (why)
			*why = "desligado";
		g_mod = MOD;
		return false;
	}
	if (ms_int(sd, 0, "autostore.kafra") != 0 && !near_kafra(sd)) {
		if (why)
			*why = "longe de uma Kafra";
		g_mod = MOD;
		return false;
	}
	// #796, #1559: a Kafra da conta principal e de quem tem a conexao; o membro sem client guarda nela.
	map_session_data* cofre = midgard::grupo_kafra_livre(*sd) ? sd : midgard::grupo_conexao_de(*sd);
	if (cofre == nullptr || cofre->prev == nullptr || (cofre != sd && cofre->state.storage_flag == 3)) {
		if (why)
			*why = "a Kafra esta com o personagem que voce controla";
		g_mod = MOD;
		return false;
	}
	if (inventario::lote_ocupado(cofre->status.account_id)) {  // #240: as paginas sao do lote agora
		g_mod = MOD;
		return true;
	}
	auto j = g_jobs.find(cofre->status.account_id);
	if (j != g_jobs.end()) {
		if (DIFF_TICK(gettick(), j->second.since) < 15000) {
			g_mod = MOD;
			return true;  // esperando uma pagina extra chegar
		}
		autoitens_late(cofre->status.account_id, j->second.waiting);
		g_jobs.erase(j);  // o char-server nao respondeu: recomeca
	}
	const std::vector<int32> order = page_order(sd);
	std::vector<StoreRule> rules = store_rules(sd);
	std::vector<Task> tasks;
	for (StoreRule& r : rules) {
		if (!r.on)
			continue;
		if (r.mode != 1)  // #1340: guardar a comida que o bot acabou de tirar da Kafra seria um vaivém sem fim
			r.keep = std::max(r.keep, autocaca_piso(sd, r.id));
		const int32 have = inv_have(sd, r.id);
		bool st = false, rs = false;
		if (r.mode == 0 || r.mode == 2) {
			// Guardar e repor: guardar nunca deixa menos que o "repor ate" (senao repunha logo depois)
			const int32 floor = r.mode == 2 ? std::max(r.keep, r.rmin) : r.keep;
			if (have > r.trig && have > floor)
				st = true;
			else if (r.mode == 2 && have < r.rmin)
				rs = true;
		} else if (have < r.trig) {
			rs = true;
		}
		if (st || rs)
			tasks.push_back({ r, chain_of(order, r.page), 0, st, rs });
	}
	const int32 wait = continue_job(sd, cofre, tasks, stored, restocked);
	if (wait)
		g_jobs[cofre->status.account_id] = { std::move(tasks), wait, gettick(), 0, 0, sd->status.char_id };
	else if (cofre == sd)
		inventario::casas_auto_receita(sd);  // #1030: depois das regras; a opcao fica na Receita do Organizar
	g_mod = MOD;
	return true;
}

/// Grava uma regra do Auto Store: { id, gatilho, manter, ativa, escopo, modo, repor, pagina }. "" = gravou (`val` = o valor); senao o motivo.
static std::string store_set(map_session_data* sd, const std::vector<std::string>& a, std::string& val) {
	int64 id = 0, trig = 0, keep = 0, rmin = 0, page = 1;
	const std::string flag = a[3], scin = a[4], md = a[5].empty() ? "0" : a[5];
	if (!is_number(a[0], id) || item_of(id) == nullptr || !is_number(a[1], trig) || trig < 0 || trig > 100000
		|| !is_number(a[2], keep) || keep < 0 || keep > 100000 || (flag != "0" && flag != "1")
		|| (scin != "0" && scin != "1" && scin != "2") || (md != "0" && md != "1" && md != "2"))
		return "ID ou quantidades invalidas.";
	if (!a[7].empty() && (!is_number(a[7], page) || page < 1 || page > 20))
		return "Pagina do armazem invalida (1 a 20).";
	if (md == "2" && (!is_number(a[6], rmin) || rmin < 1 || rmin > trig))
		return "Guardar e repor: \"repor ate\" precisa ser de 1 ate o \"guardar quando tiver mais que\" (senao guarda e repoe sem parar).";
	const int32 sc = scope_of_code(scin);
	const std::string key = "autostore.rule." + std::to_string(id);
	if (!ms_exists(sd, sc, key) && ms_keys(sd, sc, "autostore.rule").size() >= static_cast<size_t>(MAX_RULES))
		return "Limite de " + std::to_string(MAX_RULES) + " regras neste escopo.";
	for (int32 o = 0; o < 3; ++o)
		if (o != sc)
			ms_del(sd, o, key);
	val = std::to_string(trig) + ":" + std::to_string(keep) + ":" + flag + ":" + md + ":" + std::to_string(md == "2" ? rmin : 0) + ":" + std::to_string(page);
	return ms_set_str(sd, sc, key, val) ? "" : "Nao foi possivel salvar a regra: o espaco de regras deste escopo encheu (use outro escopo ou apague regras antigas).";
}

int32 autostore_atcommand(const int32 fd, map_session_data* sd, const char* message) {
	nullpo_retr(-1, sd);
	(void)fd;
	g_mod = MOD_STORE;
	std::vector<std::string> a;
	{
		std::string tok;
		for (const char* c = message ? message : ""; ; ++c) {
			if (*c == '\0' || *c == ' ') {
				if (!tok.empty())
					a.push_back(tok);
				tok.clear();
				if (*c == '\0')
					break;
			} else {
				tok += *c;
			}
		}
	}
	int64 dummy = 0;
	if (a.empty() || !is_number(a[0], dummy)) {
		g_mod = MOD;
		return 0;
	}
	const std::string req = a[0];
	const std::string op = a.size() > 1 ? a[1] : "";
	auto arg = [&](size_t i) { return i < a.size() ? a[i] : std::string(); };

	if (op == "list") {
		// ok|<ligado>|<so perto de Kafra>|<perto de uma Kafra agora>|id:gatilho:manter:ativa:modo:escopo:repor:pagina,...
		std::string out = "ok|" + std::to_string(ms_int(sd, 0, "autostore.enabled")) + "|" + std::to_string(ms_int(sd, 0, "autostore.kafra"))
			+ "|" + (near_kafra(sd) ? "1" : "0") + "|";
		for (const StoreRule& r : store_rules(sd))
			out += std::to_string(r.id) + ":" + std::to_string(r.trig) + ":" + std::to_string(r.keep) + ":" + (r.on ? "1" : "0") + ":"
				+ std::to_string(r.mode) + ":" + std::to_string(r.scope) + ":" + std::to_string(r.rmin) + ":" + std::to_string(r.page) + ",";
		reply(sd, req, out);
	} else if (op == "inventory") {
		// id:quantidade:tipo (somado por item; equipados fora)
		// #676: uma passada (antes, std::find por slot e inv_have, outra volta nos 600, por item diferente). Mesma ordem.
		std::string out = "ok|";
		std::vector<int32> ids;
		std::unordered_map<int32, std::pair<int32, int32>> tot;   // id -> quantidade, tipo
		for (int32 i = 0; i < MAX_INVENTORY; ++i) {
			const item& it = inv(sd, i);
			if (it.nameid == 0 || it.equip)
				continue;
			const int32 id = static_cast<int32>(it.nameid);
			auto [e, fresh] = tot.try_emplace(id, 0, 0);
			if (fresh) {
				ids.push_back(id);
				const item_data* d = sd->inventory_data[i];
				e->second.second = d ? static_cast<int32>(d->type) : 0;
			}
			e->second.first += it.amount;
		}
		for (const int32 id : ids)
			out += std::to_string(id) + ":" + std::to_string(tot[id].first) + ":" + std::to_string(tot[id].second) + ",";
		reply(sd, req, out);
	} else if (op == "storage") {
		// storage [pagina] -> ok|usados|maximo|id:quantidade:tipo,... (somado por item). Sem a Kafra (#378): a principal e a
		// extra em memoria vem de la; as outras paginas, do banco (o servidor grava a pagina a cada mudanca).
		int64 page = 1;
		if (!arg(2).empty() && (!is_number(arg(2), page) || page < 1 || page > 20 || (page > 1 && !storage_exists(static_cast<uint8>(page - 1))))) {
			reply(sd, req, "err|Esse armazem nao existe.");
			g_mod = MOD;
			return 0;
		}
		// #676: índice por item (antes find_if no vetor a cada slot: página de até 5.000 slots com muitos itens diferentes).
		std::vector<std::pair<int32, int32>> sum;
		std::unordered_map<int32, size_t> where;
		auto add = [&](int32 id, int32 n) {
			const auto [f, fresh] = where.try_emplace(id, sum.size());
			if (fresh)
				sum.emplace_back(id, n);
			else
				sum[f->second].second += n;
		};
		int32 used = 0, max = 0;
		if (s_storage* stor = page_storage(sd, static_cast<int32>(page))) {
			max = std::min<int32>(stor->max_amount, MAX_STORAGE);
			for (int32 i = 0; i < max; ++i) {
				const item& it = stor->u.items_storage[i];
				if (it.nameid == 0)
					continue;
				used++;
				add(static_cast<int32>(it.nameid), it.amount);
			}
		} else {
			const std::shared_ptr<s_storage_table> table = rathena::util::umap_find(storage_db, static_cast<uint16>(page - 1));
			if (!table || SQL_SUCCESS != Sql_Query(mmysql_handle, "SELECT `nameid`, SUM(`amount`), COUNT(*) FROM `%s` WHERE `account_id` = %u GROUP BY `nameid`",
					table->table, midgard::conta_de(*sd))) {   // #827: a Kafra é a da conta principal (#796)
				if (table)
					Sql_ShowDebug(mmysql_handle);
				reply(sd, req, "err|Nao consegui ler esse armazem.");
				g_mod = MOD;
				return 0;
			}
			max = std::min<int32>(table->max_num, MAX_STORAGE);
			char* d = nullptr;
			while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
				int32 v[3] = {};
				for (int32 c = 0; c < 3; ++c) {
					Sql_GetData(mmysql_handle, c, &d, nullptr);
					v[c] = d ? std::atoi(d) : 0;
				}
				used += v[2];
				if (v[0] > 0)
					add(v[0], v[1]);
			}
			Sql_FreeResult(mmysql_handle);
		}
		std::string out = "ok|" + std::to_string(used) + "|" + std::to_string(max) + "|";
		for (const auto& x : sum) {
			std::shared_ptr<item_data> d = item_db.find(static_cast<t_itemid>(x.first));
			out += std::to_string(x.first) + ":" + std::to_string(x.second) + ":" + std::to_string(d ? static_cast<int32>(d->type) : 0) + ",";
		}
		reply(sd, req, out);
	} else if (op == "info") {
		std::string out = "ok|";
		for (size_t i = 2; i < a.size() && i < 9; ++i) {
			std::shared_ptr<item_data> id = item_of(atoll(a[i].c_str()));
			if (id != nullptr)
				out += std::to_string(id->nameid) + ":" + std::to_string(static_cast<int32>(id->type)) + ",";
		}
		reply(sd, req, out);
	} else if (op == "enabled" || op == "kafra") {
		if (arg(2) != "0" && arg(2) != "1") {
			reply(sd, req, "err|Escolha ligado ou desligado.");
		} else {
			ms_set_int(sd, 0, "autostore." + op, atoi(arg(2).c_str()));
			reply(sd, req, "ok|" + arg(2));
		}
	} else if (op == "set") {
		// set <id> <gatilho> <manter> <ativa> <escopo> <modo> [<repor> [<pagina>]]   (repor: so vale no modo 2)
		std::string val;
		const std::string why = store_set(sd, { arg(2), arg(3), arg(4), arg(5), arg(6), arg(7), arg(8), arg(9) }, val);
		reply(sd, req, why.empty() ? "ok|" + arg(2) + ":" + val + ":" + arg(6) : "err|" + why);
	} else if (op == "setm") {
		// setm <gatilho> <manter> <ativa> <escopo> <modo> <repor> <id:pagina,id:pagina,...>   (#1789)
		reply(sd, req, varios(arg(8), [&](const std::string& um) {
			std::string val;
			const size_t p = um.find(':');
			return store_set(sd, { um.substr(0, p), arg(2), arg(3), arg(4), arg(5), arg(6), arg(7), p == std::string::npos ? "" : um.substr(p + 1) }, val);
		}));
	} else if (op == "remove") {
		int64 id = 0;
		if (!is_number(arg(2), id) || id < 1 || id > 2000000000) {
			reply(sd, req, "err|ID invalido.");
		} else {
			for (int32 sc = 0; sc < 3; ++sc)
				ms_del(sd, sc, "autostore.rule." + std::to_string(id));
			reply(sd, req, "ok|" + std::to_string(id));
		}
	} else if (op == "tick") {
		int32 st = 0, rs = 0;
		const char* why = "";
		const bool ran = autostore_run(sd, st, rs, &why);
		g_mod = MOD_STORE;
		reply(sd, req, "ok|" + std::to_string(st) + "|" + std::to_string(rs) + "|" + (ran ? "" : why));
	} else if (op == "pages") {
		// pages <1,2,5,...>: ordem das paginas visiveis na janela da Kafra (transbordo do Guardar)
		const std::string v = arg(2);
		bool okv = !v.empty() && v.size() < 80;
		for (char ch : v)
			if (!((ch >= '0' && ch <= '9') || ch == ','))
				okv = false;
		if (!okv) {
			reply(sd, req, "err|Lista de paginas invalida.");
		} else {
			ms_set_str(sd, 1, "autostore.pages", v);
			reply(sd, req, "ok|" + v);
		}
	} else if (op == "ignores") {
		std::string out = "ok|";
		for (const std::string& k : ms_keys(sd, 0, "autostore.ignore"))
			if (atoi(k.c_str()) > 0)
				out += k + ",";
		reply(sd, req, out);
	} else if (op == "ignore") {
		int64 id = 0;
		const std::string flag = arg(3);
		if (!is_number(arg(2), id) || id < 1 || id > 2000000000 || (flag != "0" && flag != "1")) {
			reply(sd, req, "err|ID invalido.");
		} else {
			const std::string key = "autostore.ignore." + std::to_string(id);
			if (flag == "1")
				ms_set_int(sd, 0, key, 1);
			else
				ms_del(sd, 0, key);
			reply(sd, req, "ok|" + std::to_string(id) + ":" + flag);
		}
	} else {
		reply(sd, req, "err|Operacao desconhecida.");
	}
	g_mod = MOD;
	return 0;
}

std::vector<std::pair<int32, int32>> autostore_pisos(map_session_data* sd) {
	std::vector<std::pair<int32, int32>> out;
	if (sd == nullptr)
		return out;
	const char* prev = g_mod;
	g_mod = MOD_STORE;
	for (const StoreRule& r : store_rules(sd))
		if (r.on)
			out.push_back({ r.id, r.mode == 1 ? r.trig : r.mode == 2 ? std::max(r.keep, r.rmin) : r.keep });
	for (const auto& [id, n] : autocaca_pisos(sd)) {  // #1340: comida do bot
		auto hit = std::find_if(out.begin(), out.end(), [&](const auto& x) { return x.first == id; });
		if (hit == out.end())
			out.push_back({ id, n });
		else
			hit->second = std::max(hit->second, n);
	}
	g_mod = prev;
	return out;
}

bool autoitens_has_rule(map_session_data* sd, uint32 nameid) {
	const std::string id = std::to_string(nameid);
	const char* prev = g_mod;
	bool found = false;
	for (int32 sc = 0; sc < 3 && !found; ++sc) {
		g_mod = MOD;
		found = ms_exists(sd, sc, "autosell.rule." + id);
		if (!found)
			for (const std::string& k : ms_keys(sd, sc, "autosell.srule"))
				if (k.compare(0, id.size() + 1, id + "_") == 0) {
					found = true;
					break;
				}
		g_mod = MOD_STORE;
		found = found || ms_exists(sd, sc, "autostore.rule." + id);
	}
	g_mod = prev;
	return found;
}

// ---------------------------------------------------------------- Auto-ID nativo (#143)
// Antes era o NPC do mod auto-identify: addtimer de 2 s que so se rearmava ao disparar. Com um dialogo de
// NPC aberto o evento entra na fila do personagem (MAX_EVENTQUEUE vagas); fila cheia = evento descartado e
// a cadeia parava ate relogar. Aqui um timer do servidor passa pelos jogadores sem usar essa fila.
// Config no mod store do mod antigo (namespace "auto-identify", escopo char): autoid.enabled e autoid.msg,
// os dois ligados por padrao, entao a escolha de cada personagem continua valendo.

namespace {

constexpr t_tick AUTOID_MS = 2000;
int32 g_autoid_timer = INVALID_TIMER;

mod_store::s_target autoid_doc(map_session_data* sd) {
	mod_store::s_target t;
	t.mod = "auto-identify";
	t.scope = mod_store::SCOPE_CHAR;
	t.owner = sd->status.char_id;
	return t;
}

bool autoid_flag(map_session_data* sd, const char* key) {
	mod_store::s_value v;
	bool found = false;
	std::string err;
	if (!mod_store::get(autoid_doc(sd), key, v, found, err) || !found)
		return true;
	return v.is_string ? atoi(v.text.c_str()) != 0 : v.number != 0;
}

void autoid_set(map_session_data* sd, const char* key, bool on) {
	mod_store::s_value v;
	v.number = on ? 1 : 0;
	std::string err;
	mod_store::set(autoid_doc(sd), key, v, err);
}

void autoid_say(map_session_data* sd, unsigned long rgb, const std::string& text) {
	clif_messagecolor(sd, rgb, text.c_str(), true, SELF);
}

/// Identifica tudo da mochila (o identifyall do script). Quantos itens.
int32 autoid_run(map_session_data* sd) {
	if (pc_identifyall(sd, false) <= 0)
		return 0;
	const int32 n = pc_identifyall(sd, true);
	if (n > 0 && autoid_flag(sd, "autoid.msg"))
		autoid_say(sd, 0x99CCFF, "[Auto-ID] " + std::to_string(n) + " item(ns) identificado(s).");
	return n;
}

int32 autoid_each(map_session_data* sd, va_list) {
	// Bots do population-engine nao tem mochila de verdade nem documento no mod store: nem carrega.
	if (sd == nullptr || !sd->state.active || sd->state.autotrade || IS_POPULATION_ENGINE_ACCOUNT_ID(sd->status.account_id))
		return 0;
	if (autoid_flag(sd, "autoid.enabled"))
		autoid_run(sd);
	return 0;
}

TIMER_FUNC(autoid_timer) {
	map_foreachpc(autoid_each);
	return 0;
}

}  // namespace

void autoitens_init() {
	if (g_autoid_timer != INVALID_TIMER)
		return;
	add_timer_func_list(autoid_timer, "autoid_timer");
	g_autoid_timer = add_timer_interval(gettick() + AUTOID_MS, autoid_timer, 0, 0, AUTOID_MS);
}

int32 autoid_atcommand(const int32 fd, map_session_data* sd, const char* message) {
	nullpo_retr(-1, sd);
	char arg[16] = "";
	if (message != nullptr)
		sscanf(message, "%15s", arg);
	for (char* c = arg; *c; ++c)
		*c = static_cast<char>(tolower(static_cast<unsigned char>(*c)));
	const std::string a = arg;
	if (a == "msg") {
		const bool m = !autoid_flag(sd, "autoid.msg");
		autoid_set(sd, "autoid.msg", m);
		autoid_say(sd, 0x99CCFF, m ? "[Auto-ID] Aviso no chat: ligado." : "[Auto-ID] Aviso no chat: desligado.");
		return 0;
	}
	const bool on = a == "on" ? true : a == "off" ? false : !autoid_flag(sd, "autoid.enabled");
	autoid_set(sd, "autoid.enabled", on);
	if (on) {
		autoid_say(sd, 0x99FF99, "[Auto-ID] Identificacao automatica LIGADA.");
		autoid_run(sd);
	} else {
		autoid_say(sd, 0xFFCC66, "[Auto-ID] Identificacao automatica DESLIGADA.");
	}
	return 0;
}
