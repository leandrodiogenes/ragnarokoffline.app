// Itens automaticos no source. Ver autoitens.hpp e ro-source/AUTOITENS-PROJECT.md.
//
// A1 -- Auto Sell: porte 1:1 do NPC npc/mods/auto-sell/auto_sell.txt (mesmas chaves no mod store
// "auto-sell", mesmas respostas @@reply), para a AutoSellWindow continuar igual e o bot poder
// vender na hora (autosell_run). Regras: por ID (gatilho:manter:ativa) vendem copias sem refino,
// carta, encanto, vinculo, aluguel e favorito; por ASSINATURA (refino + 4 cartas + 5 runas) so a
// versao exata. Travas da mochila (autosell.lock/lslot) nunca sao tocadas. Sem preco = descarta.
// Overcharge como na loja de verdade (o NPC ja aplicava).
//
// A0 -- Armazem sem a Kafra: o armazem do personagem fica em memoria desde o login
// (pc.cpp: intif_storage_request) e e salvo pelo save periodico/logout quando `dirty`.
// Guardar replica o storage_additem (static no storage.cpp) SEM os pacotes de armazem: com a
// janela fechada o cliente nao tem o que desenhar; ao abrir a Kafra ele recebe a lista inteira.
#include "autoitens.hpp"

#include <algorithm>
#include <cstdarg>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <set>
#include <string>
#include <vector>

#include <common/nullpo.hpp>
#include <common/strlib.hpp>

#include "../clif.hpp"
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
	t.owner = sc == 0 ? sd->status.char_id : sc == 1 ? sd->status.account_id : 0;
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

bool sig_sellable(map_session_data* sd, int32 i) {
	const item& it = inv(sd, i);
	if (it.equip || it.bound || it.expire_time || it.attribute || it.favorite)
		return false;
	return ms_int(sd, 0, "autosell.lslot." + std::to_string(i)) == 0;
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

}  // namespace

// ---------------------------------------------------------------- vender (tick)

bool autosell_run(map_session_data* sd, int32& sold, int64& earned, int32& discarded) {
	g_mod = MOD;
	sold = 0;
	earned = 0;
	discarded = 0;
	if (sd == nullptr || ms_int(sd, 0, "autosell.enabled") == 0)
		return false;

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
	const int32 oc = OC[std::clamp<int32>(pc_checkskill(sd, MC_OVERCHARGE), 0, 10)];

	// Copias cobertas por regra de assinatura (ativa ou pausada): a regra por ID nao mexe nelas.
	std::set<int32> covered;
	for (int32 i = 0; i < MAX_INVENTORY; ++i) {
		const item& it = inv(sd, i);
		if (it.nameid == 0)
			continue;
		std::string core;
		for (const SRule& r : srules) {
			if (static_cast<int32>(it.nameid) != r.id)
				continue;
			if (core.empty())
				core = core_of(it);
			if (core == r.core) {
				covered.insert(i);
				break;
			}
		}
	}

	auto sell_from = [&](int32 id, int32 trig, int32 keep, auto match) {
		std::shared_ptr<item_data> data = item_of(id);
		if (data == nullptr || protected_type(data.get()))
			return;
		int32 have = 0;
		for (int32 i = 0; i < MAX_INVENTORY; ++i)
			if (static_cast<int32>(inv(sd, i).nameid) == id && match(i))
				have += inv(sd, i).amount;
		if (have <= trig || have <= keep)
			return;
		int32 left = have - keep;
		const bool discard = data->value_sell <= 0;
		const int64 unit = discard ? 0 : static_cast<int64>(data->value_sell) * (100 + oc) / 100;
		if (!discard && unit <= 0)
			return;
		while (left > 0) {
			int32 slot = -1;
			for (int32 i = MAX_INVENTORY - 1; i >= 0; --i)
				if (static_cast<int32>(inv(sd, i).nameid) == id && match(i)) {
					slot = i;
					break;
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
		sell_from(r.id, r.trig, r.keep, [&](int32 i) { return sig_sellable(sd, i) && core_of(inv(sd, i)) == r.core; });
	}
	for (const Rule& r : rules) {
		if (ms_int(sd, 0, "autosell.lock." + std::to_string(r.id)) != 0)
			continue;  // travado na mochila: nunca vende nem descarta
		sell_from(r.id, r.trig, r.keep, [&](int32 i) {
			return safe_slot(inv(sd, i)) && !covered.count(i) && ms_int(sd, 0, "autosell.lslot." + std::to_string(i)) == 0;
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
		int64 id = 0, trig = 0, keep = 0;
		const std::string flag = arg(5), scin = arg(6);
		if (!is_number(arg(2), id) || item_of(id) == nullptr || !is_number(arg(3), trig) || trig < 0 || trig > 100000
			|| !is_number(arg(4), keep) || keep < 0 || keep > 100000 || (flag != "0" && flag != "1")
			|| (scin != "0" && scin != "1" && scin != "2")) {
			reply(sd, req, "err|ID ou quantidades invalidas.");
			return 0;
		}
		if (protected_type(item_of(id).get())) {
			reply(sd, req, "err|O Auto Sell protege ovos de pet e itens de cash.");
			return 0;
		}
		const int32 sc = scope_of_code(scin);
		const std::string key = "autosell.rule." + std::to_string(id);
		if (!ms_exists(sd, sc, key) && rules_in(sd, sc) >= MAX_RULES) {
			reply(sd, req, "err|Limite de " + std::to_string(MAX_RULES) + " regras neste escopo.");
			return 0;
		}
		for (int32 o = 0; o < 3; ++o)
			if (o != sc)
				ms_del(sd, o, key);
		const std::string val = std::to_string(trig) + ":" + std::to_string(keep) + ":" + flag;
		if (!ms_set_str(sd, sc, key, val)) {
			reply(sd, req, "err|Nao foi possivel salvar a regra: o espaco de regras deste escopo encheu (use outro escopo ou apague regras antigas).");
			return 0;
		}
		reply(sd, req, "ok|" + std::to_string(id) + ":" + val + ":" + scin);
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

int32 autoitens_storage_put(map_session_data* sd, int32 idx, int32 amount) {
	if (sd == nullptr || idx < 0 || idx >= MAX_INVENTORY)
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
	s_storage* stor = &sd->storage;
	const bool open = sd->state.storage_flag == 1;
	int32 slot = -1;
	if (itemdb_isstackable2(data))
		for (int32 i = 0; i < stor->max_amount; ++i)
			if (compare_item(&stor->u.items_storage[i], it)) {
				if (amount > MAX_AMOUNT - stor->u.items_storage[i].amount
					|| (data->stack.storage && amount > data->stack.amount - stor->u.items_storage[i].amount))
					return 2;
				stor->u.items_storage[i].amount += amount;
				slot = i;
				break;
			}
	if (slot < 0) {
		if (stor->amount >= stor->max_amount)
			return 2;
		for (int32 i = 0; i < stor->max_amount; ++i)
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
	if (open) {
		// Kafra aberta: o cliente esta mostrando o armazem, entao avisa como o normal.
		clif_storageitemadded(sd, &stor->u.items_storage[slot], slot, amount);
		clif_updatestorageamount(*sd, stor->amount, stor->max_amount);
	}
	pc_delitem(sd, idx, amount, 0, 4, LOG_TYPE_STORAGE);
	return 0;
}

int32 autoitens_storage_take(map_session_data* sd, int32 sidx, int32 amount) {
	if (sd == nullptr)
		return 1;
	s_storage* stor = &sd->storage;
	if (sidx < 0 || sidx >= stor->max_amount || stor->u.items_storage[sidx].nameid == 0
		|| amount < 1 || amount > stor->u.items_storage[sidx].amount)
		return 1;
	item copy = stor->u.items_storage[sidx];
	if (pc_additem(sd, &copy, amount, LOG_TYPE_STORAGE) != ADDITEM_SUCCESS)
		return 2;
	storage_delitem(sd, stor, sidx, amount);  // so manda pacote se a Kafra estiver aberta
	return 0;
}

// ---------------------------------------------------------------- Auto Store (A2)
// Regras no mod store "auto-store" (as mesmas do mod antigo): autostore.rule.<id> =
// "gatilho:manter:ativa:modo[:repor]" (modo 0 = guardar o que passar do gatilho deixando "manter";
// modo 1 = repor do armazem ate o gatilho; modo 2 = os dois no mesmo item: guarda como o modo 0 e,
// com menos que "repor" na mochila, tira do armazem ate "repor"), autostore.enabled, autostore.ignore.<id>
// (so esconde da lista), e autostore.kafra (1 = so perto de uma Kafra).

namespace {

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

struct StoreRule { int32 id, trig, keep, mode, scope; bool on; int32 rmin; };

std::vector<StoreRule> store_rules(map_session_data* sd) {
	std::vector<StoreRule> out;
	std::set<int32> seen;
	for (int32 sc = 0; sc < 3; ++sc)
		for (const std::string& k : ms_keys(sd, sc, "autostore.rule")) {
			const int32 id = atoi(k.c_str());
			if (id < 1 || seen.count(id))
				continue;
			int32 t = 0, kp = 0, on = 0, md = 0, rm = 0;
			const std::string v = ms_str(sd, sc, "autostore.rule." + k);
			if (sscanf(v.c_str(), "%d:%d:%d:%d:%d", &t, &kp, &on, &md, &rm) < 3)
				continue;
			seen.insert(id);
			md = (md == 1 || md == 2) ? md : 0;
			out.push_back({ id, t, kp, md, CODES[sc], on == 1, md == 2 ? std::max(rm, 0) : 0 });
		}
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

/// Tira ate `need` do item do armazem para a mochila. Devolve quantos tirou.
int32 restock(map_session_data* sd, int32 id, int32 need) {
	int32 got = 0;
	s_storage* stor = &sd->storage;
	for (int32 i = 0; i < stor->max_amount && need > 0; ++i) {
		const item& it = stor->u.items_storage[i];
		if (static_cast<int32>(it.nameid) != id || it.amount <= 0)
			continue;
		const int32 n = std::min(need, static_cast<int32>(it.amount));
		if (autoitens_storage_take(sd, i, n) != 0)
			break;  // mochila sem espaco/peso
		got += n;
		need -= n;
	}
	return got;
}

}  // namespace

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
	for (const StoreRule& r : store_rules(sd)) {
		if (!r.on)
			continue;
		const int32 have = inv_have(sd, r.id);
		if (r.mode == 0 || r.mode == 2) {
			// Guardar e repor: guardar nunca deixa menos que o "repor ate" (senao repunha logo depois)
			const int32 floor = r.mode == 2 ? std::max(r.keep, r.rmin) : r.keep;
			if (have <= r.trig || have <= floor) {
				if (r.mode == 2 && have < r.rmin)
					restocked += restock(sd, r.id, r.rmin - have);
				continue;
			}
			int32 left = have - floor;
			for (int32 i = MAX_INVENTORY - 1; i >= 0 && left > 0; --i) {
				const item& it = inv(sd, i);
				if (static_cast<int32>(it.nameid) != r.id || it.equip || it.amount <= 0)
					continue;
				const int32 n = std::min(left, static_cast<int32>(it.amount));
				const int32 res = autoitens_storage_put(sd, i, n);
				if (res == 2)
					break;  // armazem cheio / pilha no limite
				if (res == 0) {
					stored += n;
					left -= n;
				}
			}
		} else {
			if (have >= r.trig)
				continue;
			restocked += restock(sd, r.id, r.trig - have);
		}
	}
	g_mod = MOD;
	return true;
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
		// ok|<ligado>|<so perto de Kafra>|<perto de uma Kafra agora>|id:gatilho:manter:ativa:modo:escopo:repor,...
		std::string out = "ok|" + std::to_string(ms_int(sd, 0, "autostore.enabled")) + "|" + std::to_string(ms_int(sd, 0, "autostore.kafra"))
			+ "|" + (near_kafra(sd) ? "1" : "0") + "|";
		for (const StoreRule& r : store_rules(sd))
			out += std::to_string(r.id) + ":" + std::to_string(r.trig) + ":" + std::to_string(r.keep) + ":" + (r.on ? "1" : "0") + ":"
				+ std::to_string(r.mode) + ":" + std::to_string(r.scope) + ":" + std::to_string(r.rmin) + ",";
		reply(sd, req, out);
	} else if (op == "inventory") {
		// id:quantidade:tipo (somado por item; equipados fora)
		std::string out = "ok|";
		std::vector<int32> ids;
		for (int32 i = 0; i < MAX_INVENTORY; ++i) {
			const item& it = inv(sd, i);
			if (it.nameid == 0 || it.equip || std::find(ids.begin(), ids.end(), static_cast<int32>(it.nameid)) != ids.end())
				continue;
			ids.push_back(static_cast<int32>(it.nameid));
			const item_data* d = sd->inventory_data[i];
			out += std::to_string(it.nameid) + ":" + std::to_string(inv_have(sd, static_cast<int32>(it.nameid))) + ":"
				+ std::to_string(d ? static_cast<int32>(d->type) : 0) + ",";
		}
		reply(sd, req, out);
	} else if (op == "storage") {
		// ok|usados|maximo|id:quantidade:tipo,... (somado por item)
		s_storage* stor = &sd->storage;
		std::vector<std::pair<int32, int32>> sum;
		for (int32 i = 0; i < stor->max_amount; ++i) {
			const item& it = stor->u.items_storage[i];
			if (it.nameid == 0)
				continue;
			auto f = std::find_if(sum.begin(), sum.end(), [&](const std::pair<int32, int32>& x) { return x.first == static_cast<int32>(it.nameid); });
			if (f == sum.end())
				sum.emplace_back(static_cast<int32>(it.nameid), it.amount);
			else
				f->second += it.amount;
		}
		std::string out = "ok|" + std::to_string(stor->amount) + "|" + std::to_string(stor->max_amount) + "|";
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
		// set <id> <gatilho> <manter> <ativa> <escopo> <modo> [<repor>]   (repor: so no modo 2)
		int64 id = 0, trig = 0, keep = 0, rmin = 0;
		const std::string flag = arg(5), scin = arg(6), md = arg(7).empty() ? "0" : arg(7);
		if (!is_number(arg(2), id) || item_of(id) == nullptr || !is_number(arg(3), trig) || trig < 0 || trig > 100000
			|| !is_number(arg(4), keep) || keep < 0 || keep > 100000 || (flag != "0" && flag != "1")
			|| (scin != "0" && scin != "1" && scin != "2") || (md != "0" && md != "1" && md != "2")) {
			reply(sd, req, "err|ID ou quantidades invalidas.");
		} else if (md == "2" && (!is_number(arg(8), rmin) || rmin < 1 || rmin > trig)) {
			reply(sd, req, "err|Guardar e repor: \"repor ate\" precisa ser de 1 ate o \"guardar quando tiver mais que\" (senao guarda e repoe sem parar).");
		} else {
			const int32 sc = scope_of_code(scin);
			const std::string key = "autostore.rule." + std::to_string(id);
			if (!ms_exists(sd, sc, key) && ms_keys(sd, sc, "autostore.rule").size() >= static_cast<size_t>(MAX_RULES)) {
				reply(sd, req, "err|Limite de " + std::to_string(MAX_RULES) + " regras neste escopo.");
			} else {
				for (int32 o = 0; o < 3; ++o)
					if (o != sc)
						ms_del(sd, o, key);
				const std::string val = std::to_string(trig) + ":" + std::to_string(keep) + ":" + flag + ":" + md
					+ (md == "2" ? ":" + std::to_string(rmin) : std::string());
				if (!ms_set_str(sd, sc, key, val))
					reply(sd, req, "err|Nao foi possivel salvar a regra: o espaco de regras deste escopo encheu (use outro escopo ou apague regras antigas).");
				else
					reply(sd, req, "ok|" + std::to_string(id) + ":" + val + ":" + scin);
			}
		}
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
