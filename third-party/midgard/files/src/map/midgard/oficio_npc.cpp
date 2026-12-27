// Midgard -- NPC que atende um ofício (#1437). Regras no oficio_npc.hpp.
#include "oficio_npc.hpp"

#include <algorithm>
#include <cstdlib>
#include <map>

#include "../clif.hpp"
#include "../map.hpp"
#include "../npc.hpp"
#include "../pc.hpp"
#include "../population_engine.hpp"
#include "craft.hpp"
#include "npcedit.hpp"

namespace midgard {
namespace {

/// Personagem -> ofício -> NPC que o atendeu. O número de um NPC que saiu do mapa ou foi trocado não vale mais: basta falar de novo.
std::map<uint32, std::map<std::string, int32>> g_open;

bool near(const map_session_data& sd, int32 gid) {
	const npc_data* nd = map_id2nd(gid);
	return nd != nullptr && nd->m >= 0 && nd->m == sd.m && std::abs(nd->x - sd.x) <= OFICIO_PERTO && std::abs(nd->y - sd.y) <= OFICIO_PERTO;
}
void tell(const map_session_data& sd, const std::string& key, bool on) {
	if (sd.fd > 0)
		clif_displaymessage(sd.fd, ("@@event " + key + " npc " + (on ? "1" : "0")).c_str());
}

}  // namespace

const s_oficio* oficio_of(const std::string& key) {
	for (const s_oficio& o : OFICIOS)
		if (key == o.key)
			return &o;
	return nullptr;
}
bool oficio_lista(const std::string& text, std::vector<std::string>& out) {
	for (size_t at = 0; at <= text.size();) {
		const size_t end = std::min(text.find(',', at), text.size());
		const std::string key = text.substr(at, end - at);
		if (oficio_of(key) == nullptr || std::find(out.begin(), out.end(), key) != out.end())
			return false;
		out.push_back(key);
		at = end + 1;
	}
	return true;
}

void oficio_falou(int32 gid, map_session_data* sd, const std::string& text) {
	if (sd == nullptr || population_engine_is_population_pc(sd->id))
		return;
	std::vector<std::string> keys;
	if (text.empty())
		keys = npcedit_oficios(gid);
	else if (!oficio_lista(text, keys))
		return;
	for (const std::string& key : keys) {
		g_open[sd->status.char_id][key] = gid;
		tell(*sd, key, true);
	}
}
bool oficio_liberado(const map_session_data& sd, const std::string& key) {
	const auto who = g_open.find(sd.status.char_id);
	if (who == g_open.end())
		return false;
	const auto npc = who->second.find(key);
	return npc != who->second.end() && near(sd, npc->second);
}
std::string oficio_recusa(const map_session_data& sd, const std::string& key, bool so_npc) {
	const s_oficio* o = oficio_of(key);
	return !so_npc || o == nullptr || oficio_liberado(sd, key) ? "" : std::string("Fale com um ") + o->quem + " e fique perto dele.";
}
std::string oficio_json(const map_session_data& sd, const std::string& key, bool so_npc) {
	std::string rows;
	if (so_npc) {
		const map_data* here = sd.m >= 0 ? map_getmapdata(sd.m) : nullptr;
		const std::string mine = here != nullptr ? here->name : "";
		std::vector<s_oficio_npc> list = npcedit_quem(key);
		std::stable_partition(list.begin(), list.end(), [&](const s_oficio_npc& n) { return n.map == mine; });
		if (list.size() > 5)
			list.resize(5);
		for (const s_oficio_npc& n : list)
			rows += (rows.empty() ? "[\"" : ",[\"") + craft::json_esc(n.name.c_str()) + "\",\"" + n.map + "\"," + std::to_string(n.x) + "," + std::to_string(n.y) + "]";
	}
	return std::string("{\"on\":") + (so_npc ? "1" : "0") + ",\"ok\":" + (!so_npc || oficio_liberado(sd, key) ? "1" : "0") + ",\"l\":[" + rows + "]}";
}
void oficio_tick() {
	for (auto who = g_open.begin(); who != g_open.end();) {
		const map_session_data* sd = map_charid2sd(who->first);
		for (auto npc = who->second.begin(); npc != who->second.end();) {
			if (sd != nullptr && near(*sd, npc->second)) {
				++npc;
				continue;
			}
			if (sd != nullptr)
				tell(*sd, npc->first, false);
			npc = who->second.erase(npc);
		}
		who = who->second.empty() ? g_open.erase(who) : std::next(who);
	}
}
void oficio_clear() { g_open.clear(); }

}  // namespace midgard
