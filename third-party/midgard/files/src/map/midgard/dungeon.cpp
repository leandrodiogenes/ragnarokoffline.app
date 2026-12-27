// Dungeons: janela das instâncias oficiais. Ver dungeon.hpp.

#include "dungeon.hpp"

#include <algorithm>
#include <ctime>
#include <sstream>
#include <string>
#include <vector>

#include <common/timer.hpp>
#include <common/utilities.hpp>

#include "../clif.hpp"
#include "../instance.hpp"
#include "../map.hpp"
#include "../party.hpp"
#include "../pc.hpp"
#include "../population_engine.hpp"
#include "../quest.hpp"
#include "dungeon_dados.hpp"
#include "dungeon_motor.hpp"
#include "grupo.hpp"
#include "midgard.hpp"
#include "observatory.hpp"
#include "quest_guide.hpp"

using namespace rathena;

namespace midgard {

namespace {

constexpr size_t LISTA_MAX = 200;

const s_dungeon_porta* porta(int32 id, int32 n = 0) {
	for (const auto& p : DUNGEON_PORTAS)
		if (p.id == id && p.n == n)
			return &p;
	return nullptr;
}

/// "a,b,c" -> pedaços. "-" ou vazio = nada. Só letras, números e _.
bool lista(const std::string& texto, std::vector<std::string>& out) {
	if (texto.empty() || texto == "-")
		return true;
	std::istringstream in(texto);
	std::string p;
	while (std::getline(in, p, ',')) {
		if (p.empty() || p.size() > 32 || out.size() >= LISTA_MAX || p.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_") != std::string::npos)
			return false;
		out.push_back(p);
	}
	return true;
}

bool numeros(const std::string& texto, std::vector<int32>& out) {
	std::vector<std::string> v;
	if (!lista(texto, v))
		return false;
	for (const auto& s : v) {
		if (s.size() > 9 || s.find_first_not_of("0123456789") != std::string::npos)
			return false;
		out.push_back(std::stoi(s));
	}
	return true;
}

/// A instância oficial do personagem: a do mapa em que ele está; senão, a do grupo ou a dele. 0 = nenhuma.
int32 atual(const map_session_data& sd) {
	const map_data* md = map_getmapdata(sd.m);
	int32 ids[3] = { md != nullptr ? md->instance_id : 0, 0, sd.instance_id };
	if (const party_data* pd = sd.status.party_id > 0 ? party_search(sd.status.party_id) : nullptr; pd != nullptr)
		ids[1] = pd->instance_id;
	for (int32 id : ids)
		if (id > 0)
			if (auto idata = util::umap_find(instances, id); idata != nullptr && porta(idata->id) != nullptr)
				return id;
	return 0;
}

bool lider(const map_session_data& sd) {
	const party_data* pd = sd.status.party_id > 0 ? party_search(sd.status.party_id) : nullptr;
	if (pd != nullptr)
		for (int32 i = 0; i < MAX_PARTY; ++i)
			if (pd->party.member[i].char_id == sd.status.char_id)
				return pd->party.member[i].leader != 0;
	return false;
}

/// Só o que o botão do jogo aceitaria (instance_destroy_command): líder do grupo, ou o dono da individual.
bool pode_encerrar(const map_session_data& sd, const s_instance_data& idata) {
	const auto db = instance_db.find(idata.id);
	return db != nullptr && db->destroyable && (idata.mode == IM_PARTY ? idata.owner_id == sd.status.party_id && lider(sd) : idata.mode == IM_CHAR && idata.owner_id == static_cast<int32>(sd.status.char_id));
}

std::string aberta(const map_session_data& sd) {
	const int32 id = atual(sd);
	const auto idata = util::umap_find(instances, id);
	if (idata == nullptr)
		return "null";
	const int64 agora = time(nullptr);
	const map_data* md = map_getmapdata(sd.m);
	const auto falta = [agora](int64 t) { return std::to_string(t > agora ? t - agora : 0); };
	return "{\"id\":" + std::to_string(idata->id) + ",\"in\":" + (md != nullptr && md->instance_id == id ? "1" : "0") + ",\"keep\":" + falta(idata->keep_limit) + ",\"idle\":" + falta(idata->idle_limit)
		+ ",\"wait\":" + (idata->state == INSTANCE_IDLE ? "1" : "0") + ",\"end\":" + (pode_encerrar(sd, *idata) ? "1" : "0") + "}";
}

std::string estado(map_session_data& sd, std::istringstream& in) {
	std::string tq, tv, ti;
	in >> tq >> tv >> ti;
	std::vector<int32> quests, itens;
	std::vector<std::string> vars;
	if (!numeros(tq, quests) || !lista(tv, vars) || !numeros(ti, itens))
		return "err|Pedido inválido.";
	const int64 agora = time(nullptr);
	std::string q, v, i;
	for (int32 n = 0; n < sd.num_quests; ++n) {
		const quest& e = sd.quest_log[n];
		if (std::find(quests.begin(), quests.end(), e.quest_id) == quests.end())
			continue;
		q += (q.empty() ? "[" : ",[") + std::to_string(e.quest_id) + "," + std::to_string(static_cast<int32>(e.state)) + "," + std::to_string(e.time > agora ? e.time - agora : 0) + "]";
	}
	for (const auto& nome : vars)
		if (const int64 valor = pc_readreg2(&sd, nome.c_str()); valor != 0)
			v += (v.empty() ? "\"" : ",\"") + nome + "\":" + std::to_string(valor);
	for (int32 id : itens) {
		int32 n = 0;
		for (const item& it : sd.inventory.u.items_inventory)
			if (it.nameid == static_cast<t_itemid>(id))
				n += it.amount;
		if (n > 0)
			i += (i.empty() ? "\"" : ",\"") + std::to_string(id) + "\":" + std::to_string(n);
	}
	const time_t t = static_cast<time_t>(agora);
	const party_data* pd = sd.status.party_id > 0 ? party_search(sd.status.party_id) : nullptr;
	return "ok|{\"lv\":" + std::to_string(sd.status.base_level) + ",\"jb\":" + std::to_string(sd.status.job_level) + ",\"cls\":" + std::to_string(sd.status.class_) + ",\"now\":" + std::to_string(agora)
		+ ",\"wd\":" + std::to_string(localtime(&t)->tm_wday) + ",\"pt\":[" + std::to_string(pd != nullptr ? pd->party.count : 0) + "," + (lider(sd) ? "1" : "0") + "],\"q\":[" + q + "],\"v\":{" + v + "},\"i\":{" + i
		+ "},\"in\":" + aberta(sd) + "}";
}

/// "" = teleportou (a resposta já saiu).
std::string ir(int32 fd, const std::string& req, map_session_data& sd, std::istringstream& in) {
	int32 id = 0, n = 0;
	in >> id;
	if (in.fail())
		return "err|Pedido inválido.";
	in >> n;
	const s_dungeon_porta* p = porta(id, in.fail() ? 0 : n);
	const int16 m = p != nullptr ? map_mapname2mapid(p->mapa) : -1;
	if (m < 0)
		return "err|Essa entrada não existe neste servidor.";
	if (pc_cant_act(&sd) || pc_isdead(&sd))
		return "err|Feche loja, troca ou conversa com NPC antes de viajar.";
	if (map_getmapflag(sd.m, MF_NOWARP) && !pc_has_permission(&sd, PC_PERM_WARP_ANYWHERE))
		return "err|Não é possível se teleportar deste mapa.";
	int16 x = p->x, y = p->y;
	celula_ao_lado(m, x, y);
	ui_reply(fd, req.c_str(), "ok|1");
	if (pc_setpos(&sd, map_id2index(m), x, y, CLR_TELEPORT) != SETPOS_OK && fd > 0)
		clif_displaymessage(fd, "Dungeons: não foi possível teleportar.");
	return "";
}

/// Quem do grupo sem client segue junto: chamado quando o líder termina de carregar o mapa da instância.
TIMER_FUNC(direto_timer) {
	map_session_data* sd = map_charid2sd(id);
	if (sd == nullptr || sd->fd <= 0)
		return 0;
	if (sd->prev == nullptr || sd->state.warping) {
		if (data < 50)
			add_timer(tick + 300, direto_timer, id, data + 1);
	} else if (const map_data* md = map_getmapdata(sd->m); md != nullptr && md->instance_id > 0)
		grupo_chamar(*sd);
	return 0;
}

/// Entrar direto (#1423): faz o que o NPC da porta faria, sem pedir a história. Nível, grupo e espera continuam valendo; a variável da história não muda.
std::string direto(int32 fd, const std::string& req, map_session_data& sd, std::istringstream& in) {
	int32 id = 0;
	in >> id;
	const auto* d = std::find_if(std::begin(DUNGEON_DIRETAS), std::end(DUNGEON_DIRETAS), [id](const auto& x) { return x.id == id; });
	if (in.fail() || d == std::end(DUNGEON_DIRETAS))
		return "err|Esta dungeon só abre pelo NPC da entrada.";
	if (pc_cant_act(&sd) || pc_isdead(&sd))
		return "err|Feche loja, troca ou conversa com NPC antes de entrar.";
	if (const map_data* md = map_getmapdata(sd.m); md == nullptr || md->instance_id > 0)
		return "err|Saia da instância atual antes.";
	if (map_getmapflag(sd.m, MF_NOWARP) && !pc_has_permission(&sd, PC_PERM_WARP_ANYWHERE))
		return "err|Não é possível se teleportar deste mapa.";
	const party_data* pd = sd.status.party_id > 0 ? party_search(sd.status.party_id) : nullptr;
	if (pd == nullptr || !lider(sd))
		return "err|Crie um grupo: quem abre a dungeon é o líder.";
	if (pd->party.count < d->gente)
		return "err|Pede " + std::to_string(d->gente) + " personagens no grupo.";
	if (static_cast<int32>(sd.status.base_level) < d->nivel)
		return "err|Pede o nível " + std::to_string(d->nivel) + ".";
	std::vector<int32> cd;
	std::vector<std::string> da;
	numeros(d->cd, cd);
	const int64 agora = time(nullptr);
	for (int32 n = 0; n < sd.num_quests; ++n)
		if (const quest& e = sd.quest_log[n]; e.time > agora && std::find(cd.begin(), cd.end(), e.quest_id) != cd.end())
			return "err|Você já fez esta dungeon: espere liberar de novo.";
	if (pd->instance_id > 0) {
		const auto aberta = util::umap_find(instances, pd->instance_id);
		if (aberta == nullptr || aberta->id != d->id)
			return "err|O grupo já tem outra dungeon aberta.";
	} else if (instance_create(sd.status.party_id, d->nome, IM_PARTY) <= 0)
		return "err|Não foi possível abrir a dungeon.";
	const auto idata = util::umap_find(instances, pd->instance_id);
	if (idata == nullptr || idata->state != INSTANCE_BUSY)
		return "err|A dungeon ainda está abrindo. Tente de novo em alguns segundos.";
	if (fd > 0)
		ui_reply(fd, req.c_str(), "ok|1");   // antes: a troca de mapa pode engolir a resposta
	if (instance_enter(&sd, pd->instance_id, d->nome, -1, -1) != IE_OK) {
		if (fd > 0)
			clif_displaymessage(fd, "Dungeons: não foi possível entrar.");
		return fd > 0 ? "" : "err|Não foi possível entrar.";
	}
	// só depois de entrar, como o NPC: entrada que falhou não gasta a vez. Espera vencida sai antes de dar outra.
	for (const int32 q : cd)
		if (quest_check(&sd, q, HAVEQUEST) >= 0)
			quest_delete(&sd, q);
	std::istringstream lista_da(d->da);
	for (std::string q; std::getline(lista_da, q, ',');) {
		const bool nova = q[0] == '=';
		const int32 quest_id = std::atoi(q.c_str() + (nova ? 1 : 0));
		if (quest_check(&sd, quest_id, HAVEQUEST) >= 0) {
			if (!nova)
				continue;
			quest_delete(&sd, quest_id);
		}
		quest_add(&sd, quest_id);
	}
	add_timer(gettick() + 500, direto_timer, static_cast<int32>(sd.status.char_id), 0);
	return fd > 0 ? "" : "ok|1";
}

std::string encerrar(map_session_data& sd) {
	const int32 id = atual(sd);
	const auto idata = util::umap_find(instances, id);
	if (idata == nullptr)
		return "err|Nenhuma dungeon aberta.";
	if (!pode_encerrar(sd, *idata))
		return "err|Só o líder do grupo pode encerrar esta dungeon.";
	sd.instance_mode = idata->mode;   // o comando do jogo decide por aqui qual das instâncias fechar
	instance_destroy_command(&sd);
	return util::umap_find(instances, id) == nullptr ? "ok|1" : "err|O servidor não encerrou a dungeon.";
}

}  // namespace

int32 dungeon_ui(int32 fd, map_session_data* sd, const char* message) {
	if (sd == nullptr || message == nullptr)
		return -1;
	std::istringstream in(message);
	std::string req, verbo;
	in >> req >> verbo;
	if (in.fail() || req.size() > 15 || req.find_first_not_of("0123456789") != std::string::npos)
		return -1;
	std::string out = "err|Pedido desconhecido.";
	if (!sd->vars_ok || population_engine_is_population_pc(sd->id))
		out = "err|Personagem ainda carregando.";
	else if (verbo == "estado")
		out = estado(*sd, in);
	else if (verbo == "ir")
		out = ir(fd, req, *sd, in);
	else if (verbo == "direto")
		out = direto(fd, req, *sd, in);
	else if (verbo == "encerrar")
		out = encerrar(*sd);
	else {   // as nossas (#1415)
		std::string resto;
		std::getline(in, resto);
		motor_ui(fd, *sd, req, verbo, resto, out);
	}
	if (!out.empty())
		ui_reply(fd, req.c_str(), out);
	return 0;
}

}  // namespace midgard
