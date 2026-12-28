// Midgard -- Chefes (#405). Protocolo e regras no chefes.hpp.

#include "chefes.hpp"

#include <algorithm>
#include <ctime>
#include <set>
#include <vector>

#include <common/timer.hpp>

#include <sstream>

#include "../battle.hpp"
#include "../itemdb.hpp"
#include "../map.hpp"
#include "../mob.hpp"
#include "../pc.hpp"
#include "album.hpp"
#include "bestiary.hpp"
#include "midgard.hpp"
#include "mobnovo.hpp"

namespace midgard {

namespace {

constexpr const char* MODULE = "chefes";

/// Indicações do jogador (#411), relidas quando a configuração muda.
struct s_lists {
	uint32 seen = UINT32_MAX;
	std::set<uint32> add, del;
};
std::set<uint32> parse_ids(const std::string& text) {
	std::set<uint32> out;
	std::istringstream in(text);
	std::string part;
	while (std::getline(in, part, ','))
		if (const uint32 id = static_cast<uint32>(std::strtoul(part.c_str(), nullptr, 10)); id > 0)
			out.insert(id);
	return out;
}
const s_lists& lists() {
	static s_lists l;
	if (l.seen != config_version()) {
		l.seen = config_version();
		l.add = parse_ids(config_str(MODULE, "add", ""));
		l.del = parse_ids(config_str(MODULE, "del", ""));
	}
	return l;
}
std::string join(const std::set<uint32>& ids) {
	std::string out;
	for (const uint32 id : ids)
		out += (out.empty() ? "" : ",") + std::to_string(id);
	return out;
}

}  // namespace

bool is_chefe(const s_mob_db& mob) {
	if (mob.get_bosstype() == BOSSTYPE_MVP)
		return false;
	const s_lists& l = lists();
	if (l.add.count(mob.id))
		return true;
	if (l.del.count(mob.id))
		return false;
	return mob.get_bosstype() == BOSSTYPE_MINIBOSS;
}

bool is_chefe(uint32 mob_id) {
	const std::shared_ptr<s_mob_db> mob = mob_db.find(mob_id);
	return mob != nullptr && is_chefe(*mob);
}

namespace {

/// Uma passada pelas linhas de spawn (listas dinâmicas dos mapas e as dos monstros na memória) e pelos que esperam renascer.
/// `only_m` >= 0 limita a um mapa; `only_mob` > 0, a um monstro.
std::map<std::pair<int16, uint32>, s_chefe_state> collect(int16 only_m, uint32 only_mob) {
	std::map<std::pair<int16, uint32>, s_chefe_state> out;
	std::set<const spawn_data*> seen;
	auto wanted = [&](const spawn_data* s) {
		return s != nullptr && s->id > 0 && (only_m < 0 || static_cast<int16>(s->m) == only_m)
			&& (only_mob == 0 || static_cast<uint32>(s->id) == only_mob) && is_chefe(static_cast<uint32>(s->id));
	};
	auto add_line = [&](const spawn_data* s) {
		if (!wanted(s) || !seen.insert(s).second)
			return;
		s_chefe_state& st = out[{ static_cast<int16>(s->m), static_cast<uint32>(s->id) }];
		const std::shared_ptr<s_mob_db> mob = mob_db.find(s->id);   // a mesma conta do mob_setdelayspawn
		const int64 rate = mob == nullptr ? 100 : status_has_mode(&mob->status, MD_STATUSIMMUNE) ? battle_config.boss_spawn_delay
			: status_has_mode(&mob->status, MD_IGNOREMELEE | MD_IGNOREMAGIC | MD_IGNORERANGED | MD_IGNOREMISC) ? battle_config.plant_spawn_delay : battle_config.mob_spawn_delay;
		const int32 a = static_cast<int32>(std::max<int64>(5, static_cast<int64>(s->delay1) * rate / 100 / 1000));
		const int32 b = static_cast<int32>(std::max<int64>(5, (static_cast<int64>(s->delay1) + s->delay2) * rate / 100 / 1000));
		st.dmin = st.total == 0 ? a : std::min(st.dmin, a);
		st.dmax = std::max(st.dmax, b);
		st.total += s->num;
	};
	for (int32 i = 0; i < map_num; ++i) {
		if (only_m >= 0 && i != only_m)
			continue;
		const map_data* mapdata = map_getmapdata(i);
		if (mapdata != nullptr)
			for (int32 j = 0; j < MAX_MOB_LIST_PER_MAP; ++j)
				add_line(mapdata->moblist[j]);
	}
	const t_tick now = gettick();
	s_mapiterator* it = mapit_geteachmob();
	for (block_list* bl = mapit_first(it); mapit_exists(it); bl = mapit_next(it)) {
		const mob_data* md = reinterpret_cast<const mob_data*>(bl);
		if (md->master_id != 0 || !wanted(md->spawn))
			continue;
		add_line(md->spawn);
		if (md->spawn_timer == INVALID_TIMER)
			continue;
		s_chefe_state& st = out[{ static_cast<int16>(md->spawn->m), static_cast<uint32>(md->spawn->id) }];
		++st.dead;
		if (const TimerData* td = get_timer(md->spawn_timer); td != nullptr) {
			const int64 left = std::max<int64>(1, (DIFF_TICK(td->tick, now) + 999) / 1000);
			if (st.next == 0 || left < st.next)
				st.next = left;
		}
	}
	mapit_free(it);
	for (auto& [key, st] : out)
		st.dead = std::min(st.dead, st.total);
	return out;
}

std::string json_text(const std::string& in) {
	std::string out;
	for (const char c : in)
		if (c == '"' || c == '\\')
			out += ' ';
		else if (static_cast<unsigned char>(c) >= 0x20)
			out += c;
	return out;
}

int32 card_of(const s_mob_db& mob) {
	for (const std::shared_ptr<s_mob_drop>& d : mob.dropitem) {
		if (d == nullptr || d->nameid == 0)
			continue;
		const std::shared_ptr<item_data> item = item_db.find(d->nameid);
		if (item != nullptr && item->type == IT_CARD)
			return static_cast<int32>(d->nameid);
	}
	return 0;
}

}  // namespace

std::map<std::pair<int16, uint32>, s_chefe_state> chefe_states() {
	return collect(-1, 0);
}

s_chefe_state chefe_state(int16 m, uint32 mob_id) {
	if (m < 0 || mob_id == 0)
		return {};
	const auto all = collect(m, mob_id);
	const auto it = all.find({ m, mob_id });
	return it != all.end() ? it->second : s_chefe_state{};
}

std::string chefes_list(map_session_data* sd) {
	std::map<uint32, std::vector<std::pair<int16, s_chefe_state>>> by_mob;
	for (const auto& [key, st] : chefe_states())
		if (st.total > 0)
			by_mob[key.second].push_back({ key.first, st });
	std::string out;
	for (auto& [id, maps] : by_mob) {
		const std::shared_ptr<s_mob_db> mob = mob_db.find(id);
		if (mob == nullptr || (mob->base_exp == 0 && mob->job_exp == 0))
			continue;
		std::sort(maps.begin(), maps.end(), [](const auto& a, const auto& b) { return a.second.total > b.second.total; });
		int32 most = 0;
		bool any_warp = false;
		std::string list;
		for (const auto& [m, st] : maps) {
			const map_data* mapdata = map_getmapdata(m);
			if (mapdata == nullptr)
				continue;
			const bool warp = can_warp(sd, mapdata->index);
			any_warp |= warp;
			most = std::max(most, st.total);
			list += (list.empty() ? "[\"" : ",[\"") + std::string(mapdata->name) + "\"," + std::to_string(st.total) + "," + std::to_string(st.dead) + ","
				+ std::to_string(st.next) + (warp ? ",1," : ",0,") + std::to_string(st.dmin) + "," + std::to_string(st.dmax) + "]";
		}
		if (list.empty())
			continue;
		// indicado pelo jogador (#411) nunca vai para "em bando": ele quis o monstro na lista principal
		const int32 group = !any_warp ? 2 : most >= 6 && !lists().add.count(id) ? 1 : 0;
		out += (out.empty() ? "[" : ",[") + std::to_string(id) + ",\"" + json_text(mob->jname) + "\"," + std::to_string(mob->lv) + ","
			+ std::to_string(card_of(*mob)) + "," + std::to_string(group) + ",[" + list + "]]";
	}
	// Cartas de chefe e de MVP que ainda faltam no Álbum da conta (filtro "Carta faltando" da aba Chefões).
	std::string miss;
	std::map<t_itemid, int32> album;
	if (album_copies(sd, album)) {
		std::set<int32> cards;
		for (const auto& [id, maps] : by_mob)
			if (const auto mob = mob_db.find(id); mob != nullptr)
				cards.insert(card_of(*mob));
		for (const auto& [id, mob] : mob_db)
			if (mob != nullptr && mobnovo_counts(id, 'a') && mob->get_bosstype() == BOSSTYPE_MVP)
				cards.insert(card_of(*mob));
		for (const int32 card : cards) {
			const int32 tier = card > 0 ? album_tier(static_cast<t_itemid>(card)) : 0;
			if (tier > 0 && album[static_cast<t_itemid>(card)] < album_need(tier))
				miss += (miss.empty() ? "" : ",") + std::to_string(card);
		}
	}
	return "ok|{\"now\":" + std::to_string(static_cast<int64>(time(nullptr))) + ",\"list\":[" + out + "],\"miss\":[" + miss + "],\"add\":["
		+ join(lists().add) + "],\"del\":[" + join(lists().del) + "]}";
}

std::vector<uint32> chefes_main() {
	std::map<uint32, int32> most;  // maior quantidade num mapa com teleporte
	for (const auto& [key, st] : chefe_states()) {
		map_data* mapdata = map_getmapdata(key.first);
		if (st.total <= 0 || mapdata == nullptr || mapdata->getMapFlag(MF_NOWARPTO))
			continue;
		most[key.second] = std::max(most[key.second], st.total);
	}
	std::vector<uint32> out;
	for (const auto& [id, n] : most) {
		const std::shared_ptr<s_mob_db> mob = mob_db.find(id);
		if (mob != nullptr && (mob->base_exp > 0 || mob->job_exp > 0) && (n < 6 || lists().add.count(id)))
			out.push_back(id);
	}
	return out;
}

std::string chefe_set(map_session_data* sd, uint32 mob_id, int32 mode) {
	const std::shared_ptr<s_mob_db> mob = mob_db.find(mob_id);
	if (mob == nullptr)
		return "err|Monstro desconhecido.";
	if (mob->get_bosstype() == BOSSTYPE_MVP)
		return "err|MVP não entra na lista de chefes: ele tem a aba MVPs.";
	if (mode < 0 || mode > 2)
		return "err|Pedido inválido.";
	if (!ready())
		return "err|O Midgard não está pronto (banco).";
	std::set<uint32> add = lists().add, del = lists().del;
	add.erase(mob_id);
	del.erase(mob_id);
	const bool boss = mob->get_bosstype() == BOSSTYPE_MINIBOSS;
	if (mode == 1 && !boss)
		add.insert(mob_id);
	else if (mode == 2 && boss)
		del.insert(mob_id);
	const std::string a = join(add), d = join(del);
	if (a.size() > 1024 || d.size() > 1024)
		return "err|A lista de chefes indicados está cheia.";
	const char* by = sd != nullptr ? sd->status.name : "";
	if ((a != join(lists().add) && !set_config_str(MODULE, "add", a, by)) || (d != join(lists().del) && !set_config_str(MODULE, "del", d, by)))
		return "err|Não consegui gravar a lista de chefes.";
	album_chefes_changed();
	return "ok|{\"add\":[" + join(lists().add) + "],\"del\":[" + join(lists().del) + "]}";
}

}  // namespace midgard
