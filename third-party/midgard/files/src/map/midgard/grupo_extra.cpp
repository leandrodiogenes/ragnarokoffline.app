// Midgard -- o dia a dia do Grupo. Ver grupo_extra.hpp.

#include "grupo_extra.hpp"

#include <algorithm>
#include <cstdlib>
#include <cstring>
#include <memory>
#include <sstream>
#include <unordered_map>
#include <vector>

#include <common/mmo.hpp>
#include <common/strlib.hpp>
#include <common/timer.hpp>

#include "../autocaca/autocaca.hpp"
#include "../autocaca/autoitens.hpp"
#include "../chrif.hpp"
#include "../clif.hpp"
#include "../inventario/casas.hpp"
#include "../itemdb.hpp"
#include "../map.hpp"
#include "../mob.hpp"
#include "../pc.hpp"
#include "../skill.hpp"
#include "../status.hpp"
#include "../unit.hpp"
#include "dungeon_motor.hpp"
#include "grupo.hpp"
#include "grupo_interno.hpp"
#include "mesa.hpp"
#include "midgard.hpp"
#include "missao.hpp"
#include "recycling.hpp"
#include "stock.hpp"

namespace midgard {

namespace {

int64 falta_ms(const map_session_data& s, sc_type t) {
	const status_change_entry* e = s.sc.getSCE(t);
	if (e == nullptr)
		return 0;
	const TimerData* td = e->timer != INVALID_TIMER ? get_timer(e->timer) : nullptr;
	return td != nullptr ? std::max<int64>(1, DIFF_TICK(td->tick, gettick())) : 24 * 3600000;
}
int32 comidas(const map_session_data& s) {
	int32 n = 0;
	for (int32 k = 1; k <= MESA_SLOTS; ++k)
		n += mesa_active(s, k) != 0 ? 1 : 0;
	return n;
}

// ---------------------------------------------------------------- levantar (#1556)

std::string levantar(map_session_data& sd, map_session_data& s) {
	if (!pc_isdead(&s))
		return "err|" + std::string(s.status.name) + " não está caído.";
	if (dungeon_aqui(s.m))
		return "err|Nesta dungeon quem levanta é ela, e gasta um reviver do grupo.";
	if (map_getmapflag(s.m, MF_PVP) || map_getmapflag(s.m, MF_GVG))
		return "err|Neste mapa não dá para levantar assim.";
	const uint16 RES = ALL_RESURRECTION;
	map_session_data* quem = nullptr;
	for (map_session_data* o : grupo_todos(sd)) {
		if (o == &s || o->fd != 0 || o->m != s.m || o->prev == nullptr || pc_isdead(o))
			continue;
		const uint16 lv = pc_checkskill(o, RES);
		if (lv > 0 && skill_check_condition_castbegin(*o, RES, lv) && (quem == nullptr || distance_bl(o, &s) < distance_bl(quem, &s)))
			quem = o;
	}
	if (quem != nullptr) {
		unit_stop_attack(quem);
		unit_stop_walking(quem, USW_FIXPOS);
		if (distance_bl(quem, &s) > 7)
			grupo_por_em(*quem, s.m, s.x, s.y);   // longe demais para conjurar: vai até lá
		if (unit_skilluse_id(quem, s.id, RES, pc_checkskill(quem, RES)))
			return "ok|" + std::string(quem->status.name) + " está levantando " + s.status.name + ".";
	}
	if (pc_revive_item(&s))
		return "ok|" + std::string(s.status.name) + " levantou com o Token of Siegfried dele.";
	const int16 idx = itemdb_group.item_exists_pc(&sd, IG_TOKEN_OF_SIEGFRIED);
	if (idx < 0)
		return "err|Ninguém no mapa tem Ressurreição pronta, e nem vocês dois têm Token of Siegfried.";
	if (!status_revive(&s, 100, 100, 0))
		return "err|Não deu para levantar agora.";
	pc_delitem(&sd, idx, 1, 0, 1, LOG_TYPE_CONSUME);
	clif_skill_nodamage(&s, s, ALL_RESURRECTION, 4);
	return "ok|" + std::string(s.status.name) + " levantou com um Token of Siegfried seu.";
}

// ---------------------------------------------------------------- mandar item (#1557)

std::string mandar(map_session_data& sd, map_session_data& s, int32 idx, int32 n) {
	if (&s == &sd || s.fd != 0 || !s.state.active || !s.state.pc_loaded)
		return "err|Escolha outro personagem do grupo que esteja no jogo.";
	if (sd.npc_id != 0 || sd.state.trading || sd.state.vending || sd.state.buyingstore || pc_isdead(&sd))
		return "err|Termine o que está fazendo (NPC, troca ou loja) antes de mandar itens.";
	if (idx < 0 || idx >= MAX_INVENTORY || sd.inventory.u.items_inventory[idx].nameid == 0 || sd.inventory_data[idx] == nullptr)
		return "err|Esse item não está mais na sua mochila.";
	item& it = sd.inventory.u.items_inventory[idx];
	const std::string nome = sd.inventory_data[idx]->ename;
	if (n < 1 || n > it.amount)
		return "err|Quantidade inválida.";
	if (it.equip != 0 || it.equipSwitch != 0)
		return "err|Tire " + nome + " do corpo antes de mandar.";
	if (itemdb_ishatched_egg(&it))
		return "err|O pet está fora do ovo.";
	if (it.bound > BOUND_ACCOUNT || !itemdb_canstore(&it, pc_get_group_level(&sd)))
		return "err|" + nome + " é preso a este personagem.";
	const char cabe = pc_checkadditem(&s, it.nameid, n);
	if (cabe == CHKADDITEM_OVERAMOUNT || (cabe == CHKADDITEM_NEW && pc_inventoryblank(&s) == 0))
		return "err|A mochila de " + std::string(s.status.name) + " não tem espaço.";
	if (static_cast<int64>(sd.inventory_data[idx]->weight) * n + s.weight > s.max_weight)
		return "err|" + std::string(s.status.name) + " não aguenta o peso.";
	item copia = it;
	copia.equip = 0;
	copia.favorite = 0;
	// Como na troca entre jogadores: entra num e só então sai do outro, no mesmo instante. O unique_id, as cartas, o refino e os afixos vão juntos.
	if (pc_additem(&s, &copia, n, LOG_TYPE_TRADE) != ADDITEM_SUCCESS)
		return "err|" + std::string(s.status.name) + " não conseguiu receber " + nome + ".";
	pc_delitem(&sd, idx, n, 0, 6, LOG_TYPE_TRADE);
	chrif_save(&sd, CSAVE_INVENTORY);   // os dois lados no banco agora: uma queda do servidor não duplica nem some
	chrif_save(&s, CSAVE_INVENTORY);
	return "ok|" + nome + (n > 1 ? " ×" + std::to_string(n) : "") + " foi para " + s.status.name + ".";
}

// ---------------------------------------------------------------- usar em todos (#1558)

int32 na_mochila(map_session_data& s, t_itemid id) {
	for (int32 i = 0; i < MAX_INVENTORY; ++i)
		if (s.inventory.u.items_inventory[i].nameid == id && s.inventory.u.items_inventory[i].amount > 0 && s.inventory.u.items_inventory[i].equip == 0)
			return i;
	return -1;
}
std::string usar(map_session_data& sd, t_itemid id, bool sempre) {
	const std::shared_ptr<item_data> d = item_db.find(id);
	if (d == nullptr || (d->type != IT_HEALING && d->type != IT_USABLE && d->type != IT_DELAYCONSUME))
		return "err|Só dá para usar em todos o que se usa da mochila.";
	std::string usou, tinha, sem;
	auto poe = [](std::string& l, const map_session_data& s) { l += (l.empty() ? "" : ", ") + std::string(s.status.name); };
	for (map_session_data* s : grupo_todos(sd)) {
		if ((s != &sd && grupo_lugar(*s) != LUGAR_JUNTO) || s->prev == nullptr || pc_isdead(s))
			continue;   // quem descansa ou está em missão fica de fora
		if (!sempre && d->type != IT_HEALING && !autocaca_food_free(s, id)) {
			poe(tinha, *s);
			continue;
		}
		int32 i = na_mochila(*s, id);
		if (i < 0 && kafra_para(&sd, s, id, 1) > 0)
			i = na_mochila(*s, id);
		if (i >= 0 && pc_useitem(s, i))
			poe(usou, *s);
		else
			poe(sem, *s);
	}
	std::string t = usou.empty() ? "Ninguém usou " + d->ename + "." : d->ename + ": " + usou + ".";
	if (!tinha.empty())
		t += " Já com o efeito: " + tinha + ".";
	if (!sem.empty())
		t += " Sem o item, ou não podia usar: " + sem + ".";
	return (usou.empty() && tinha.empty() ? "err|" : "ok|") + t;
}

// ---------------------------------------------------------------- comida de um membro, pela barra (#1749)

std::string comida(map_session_data& sd, std::istringstream& in) {
	uint32 cid = 0;
	std::string faz, ids;
	in >> cid >> faz >> ids;
	map_session_data* s = grupo_achar(sd, cid);
	if (s == nullptr || s == &sd)
		return "err|Esse personagem não está no grupo agora.";
	if (faz == "estoque") {
		const std::string kafra = mesa_estoque(sd, ids);   // ok|{"k":...}: a Kafra é a mesma para todos
		if (kafra.rfind("ok|{", 0) != 0)
			return kafra;
		auto conta = [&](const map_session_data& p) {
			std::string t;
			std::istringstream l(ids);
			for (std::string um; std::getline(l, um, ',');)
				if (const t_itemid id = static_cast<t_itemid>(std::strtoul(um.c_str(), nullptr, 10)); mesa_slot_of(id) != 0)
					if (const int64 n = count_material(&p, id); n > 0)
						t += (t.empty() ? "\"" : ",\"") + std::to_string(id) + "\":" + std::to_string(n);
			return "{" + t + "}";
		};
		return "ok|{\"m\":" + conta(*s) + ",\"s\":" + conta(sd) + "," + kafra.substr(4);
	}
	if (faz != "usar")
		return "err|Pedido inválido.";
	const std::string nome = s->status.name;
	if (s->prev == nullptr || !s->state.pc_loaded)
		return "err|" + nome + " ainda está entrando no mapa.";
	if (pc_isdead(s))
		return "err|" + nome + " está caído.";
	if (pc_cant_act(&sd) || sd.mail.item[0].nameid != 0)
		return "err|Feche loja, troca, correio ou conversa com NPC. Nada foi gasto.";
	return mesa_usar(*s, static_cast<t_itemid>(std::strtoul(ids.c_str(), nullptr, 10)), &sd);
}

// ---------------------------------------------------------------- arrumar (#1559)

/// Um por vez: as páginas extras da Kafra chegam do char-server uma de cada vez, e o cofre é o mesmo para todos.
struct s_arruma {
	std::vector<uint32> fila;
	uint32 agora = 0;          // esperando as páginas deste
	int64 antes = 0;           // itens na mochila dele antes de guardar
	int64 vendidos = 0, zeny = 0, guardados = 0, reciclados = 0;
	int64 cheio = 0;           // itens que o Guardar não levou: depósito cheio
	std::string falha;         // o primeiro que o Guardar não conseguiu, e por quê
};
std::unordered_map<uint32, s_arruma> g_arruma;   // char_id de quem pediu

int64 quantos(const map_session_data& s) {
	int64 n = 0;
	for (int32 i = 0; i < MAX_INVENTORY; ++i)
		if (s.inventory.u.items_inventory[i].nameid != 0)
			n += s.inventory.u.items_inventory[i].amount;
	return n;
}
bool arruma_espera(const map_session_data& sd) { return autoitens_waiting(sd.status.account_id) || inventario::lote_ocupado(sd.status.account_id); }
/// #1791: o Auto Store dele acabou. Soma e aciona o Guardar da Mochila (a parte Automática da receita do Organizar).
void arruma_guardar(map_session_data& sd, s_arruma& a) {
	map_session_data* s = grupo_achar(sd, a.agora);
	a.agora = 0;
	if (s == nullptr)
		return;
	a.guardados += std::max<int64>(0, a.antes - quantos(*s));
	const std::string nome = s->status.name;
	auto falhou = [nome](s_arruma& x, const char* why) {
		if (x.falha.empty())
			x.falha = nome + ": " + why;
	};
	const char* why = inventario::casas_guardar_de(&sd, s, [cid = sd.status.char_id, falhou](int32 unidades, int32 cheio, const char* error) {
		const auto at = g_arruma.find(cid);
		if (at == g_arruma.end())
			return;
		at->second.guardados += unidades;
		at->second.cheio += cheio;
		if (error != nullptr)
			falhou(at->second, error);
	});
	if (why != nullptr)
		falhou(a, why);
}
void arruma_passo(map_session_data& sd) {
	const auto it = g_arruma.find(sd.status.char_id);
	if (it == g_arruma.end() || arruma_espera(sd))
		return;
	s_arruma& a = it->second;
	if (a.agora != 0) {
		arruma_guardar(sd, a);
		if (arruma_espera(sd))
			return;
	}
	while (!a.fila.empty()) {
		map_session_data* s = grupo_achar(sd, a.fila.front());
		a.fila.erase(a.fila.begin());
		if (s == nullptr || s->prev == nullptr || pc_isdead(s))
			continue;
		int32 v = 0, fora = 0, g = 0, r = 0;
		int64 z = 0;
		const char* why = "";
		autosell_run(s, v, z, fora);
		a.vendidos += v + fora;
		a.zeny += z;
		a.reciclados += recycling_auto_run(*s).units;   // #1762: quem você controla recicla pela janela, em até 8 s
		a.antes = quantos(*s);
		autostore_run(s, g, r, &why);
		a.agora = s->status.char_id;
		if (arruma_espera(sd))
			return;   // o resto quando as páginas dele chegarem
		arruma_guardar(sd, a);
		if (arruma_espera(sd))
			return;   // o Guardar dele está gravando
	}
	std::string zt = std::to_string(a.zeny);
	for (int32 i = static_cast<int32>(zt.size()) - 3; i > 0; i -= 3)
		zt.insert(static_cast<size_t>(i), ".");
	grupo_aviso(&sd, "ok Mochilas arrumadas: " + std::to_string(a.vendidos) + " vendidos por " + zt + " z, " + std::to_string(a.reciclados) + " reciclados e " + std::to_string(a.guardados) + " guardados."
		+ (a.cheio > 0 ? " " + std::to_string(a.cheio) + (a.cheio == 1 ? " item não coube" : " itens não couberam") + " no depósito." : "")
		+ (a.falha.empty() ? "" : " Guardar não rodou em " + a.falha));
	g_arruma.erase(it);
}
std::string arrumar(map_session_data& sd) {
	if (g_arruma.count(sd.status.char_id))
		return "err|Ainda estou arrumando: espere alguns segundos.";
	s_arruma& a = g_arruma[sd.status.char_id];
	for (const map_session_data* s : grupo_todos(sd))
		a.fila.push_back(s->status.char_id);
	return "ok|Arrumando as mochilas de " + std::to_string(a.fila.size()) + "...";
}

std::string geral(map_session_data& sd) {
	std::string o;
	for (map_session_data* s : grupo_todos(sd)) {
		int64 poc = 0;
		for (int32 i = 0; i < MAX_INVENTORY; ++i)
			if (const item_data* d = s->inventory_data[i]; d != nullptr && d->type == IT_HEALING && s->inventory.u.items_inventory[i].nameid != 0)
				poc += s->inventory.u.items_inventory[i].amount;
		o += (o.empty() ? "\"" : ",\"") + std::to_string(s->status.char_id) + "\":[" + std::to_string(falta_ms(*s, SC_ITEMBOOST) / 1000) + "," + std::to_string(comidas(*s)) + ","
			+ std::to_string(poc) + "," + std::to_string(ritmo_exp(s->status.char_id)) + "]";
	}
	return "ok|{" + o + "}";
}

/// O que cada membro tinha na última olhada (avisos).
struct s_visto {
	bool morto = false, gum = false, primeiro = true;
	int32 pontos = 0, skill = 0, comida = 0;
	t_tick parado = 0, cacou = 0;
};
std::unordered_map<uint32, s_visto> g_visto;

}  // namespace

void extra_tique(map_session_data& dono) {
	arruma_passo(dono);
	const map_data* md = map_getmapdata(dono.m);
	const bool cidade = md != nullptr && md->getMapFlag(MF_TOWN);
	for (map_session_data* s : grupo_todos(dono)) {
		if (s == &dono || s->fd != 0 || s->prev == nullptr || !s->state.pc_loaded)
			continue;
		const uint32 cid = s->status.char_id;
		const std::string nome = s->status.name;
		const int32 lugar = grupo_lugar(*s);
		s_visto& v = g_visto[cid];
		const bool morto = pc_isdead(s) != 0;
		if (morto && !v.morto && !v.primeiro && lugar != LUGAR_MISSAO)   // na missão quem avisa é ela
			grupo_notifica(&dono, "morte", cid, nome + " caiu" + (s->m == dono.m ? "." : std::string(" em ") + map_getmapdata(s->m)->name + "."));
		v.morto = morto;
		recycling_auto_tick(*s);   // #1762: sem client, a reciclagem automática dele roda aqui
		if (const int32 cheia = lugar == LUGAR_JUNTO || grupo_frente(*s) ? autocaca_cheia(s) : 0; cheia != 0 && !grupo_calado("mochila", cid, 600000))
			grupo_notifica(&dono, "mochila", cid, nome + ": mochila cheia. " + ((cheia & 4) != 0 ? "Auto Sell, Auto Store e reciclagem estão desligados nele. " : "As regras dele não bastaram para esvaziar. ")
				+ ((cheia & 2) != 0 ? "Com 90% do peso ele não ataca, só acompanha." : "O loot dele vai para quem do grupo está mais leve."));
		// Parou de caçar: caçava há pouco, devia estar caçando e está parado há 30 s.
		if (autocaca_is_hunting(cid))
			v.cacou = gettick(), v.parado = 0;
		else if (lugar == LUGAR_JUNTO && !cidade && !morto && grupo_modo(*s) != MODO_PARADO && v.cacou != 0 && s->m == dono.m) {
			if (v.parado == 0)
				v.parado = gettick();
			else if (DIFF_TICK(gettick(), v.parado) > 30000 && !grupo_calado("parou", cid, 600000))
				grupo_notifica(&dono, "parou", cid, nome + " parou de caçar.");
		} else {
			v.parado = 0;
		}
		const int64 gum = falta_ms(*s, SC_ITEMBOOST);
		const int32 com = comidas(*s);
		if (!v.primeiro && lugar != LUGAR_DESCANSO && !morto) {
			if (v.gum && gum < 60000 && !grupo_calado("buff", cid, 300000))
				grupo_notifica(&dono, "buff", cid, nome + (gum > 0 ? ": o Gum acaba em menos de 1 minuto." : ": o Gum acabou."));
			else if (com < v.comida && !grupo_calado("buff", cid, 300000))
				grupo_notifica(&dono, "buff", cid, nome + ": uma comida acabou.");
		}
		v.gum = gum >= 60000;
		v.comida = com;
		const int32 pontos = s->status.status_point, sk = static_cast<int32>(s->status.skill_point);
		if (!v.primeiro && (pontos > v.pontos || sk > v.skill) && !grupo_calado("pontos", cid, 3600000))
			grupo_notifica(&dono, "pontos", cid, nome + " tem " + (sk > 0 ? std::to_string(sk) + (sk == 1 ? " ponto de skill" : " pontos de skill") : std::to_string(pontos) + " pontos de atributo")
				+ " para distribuir.");
		v.pontos = pontos;
		v.skill = sk;
		v.primeiro = false;
	}
}

bool extra_verbo(map_session_data& sd, const std::string& verbo, const std::string& alvo, std::string& out) {
	std::istringstream in(alvo);
	if (verbo == "levantar" || verbo == "mandar") {
		uint32 cid = 0;
		int32 idx = -1, n = 0;
		in >> cid >> idx >> n;
		map_session_data* s = grupo_achar(sd, cid);
		out = s == nullptr ? "err|Esse personagem não está no grupo agora." : verbo == "levantar" ? levantar(sd, *s) : mandar(sd, *s, idx, n);
	} else if (verbo == "usar") {
		int64 id = 0, sempre = 0;
		in >> id >> sempre;
		out = usar(sd, static_cast<t_itemid>(id), sempre != 0);
	} else if (verbo == "comida") {
		out = comida(sd, in);
	} else if (verbo == "arrumar") {
		out = arrumar(sd);
	} else if (verbo == "geral") {
		out = geral(sd);
	} else if (verbo == "avisos") {
		pc_setaccountreg(&sd, add_str("#MG_GRUPO_AVISOS"), std::clamp<int64>(std::strtoll(alvo.c_str(), nullptr, 10), 0, 63));
		out = "ok|Avisos salvos.";
	} else if (verbo == "alvo") {
		const int32 gid = autocaca_alvo(&sd);
		const mob_data* md = map_id2md(gid);
		if (md == nullptr || md->status.hp == 0) {
			out = "err|Ataque um monstro primeiro: a ordem é para o seu alvo.";
			return true;
		}
		int32 n = 0;
		for (map_session_data* s : grupo_todos(sd))
			if (s != &sd && s->fd == 0 && s->m == sd.m && grupo_lugar(*s) == LUGAR_JUNTO && autocaca_grupo_alvo(s, gid))
				++n;
		out = n > 0 ? "ok|" + std::to_string(n) + " no seu alvo: " + md->name + "." : "err|Ninguém caçando ao seu lado para receber a ordem.";
	} else {
		return false;
	}
	return true;
}

}  // namespace midgard
