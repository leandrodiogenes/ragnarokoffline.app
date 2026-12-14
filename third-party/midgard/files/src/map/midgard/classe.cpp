// Guia de Classe (épico 46): ver classe.hpp.
#include "classe.hpp"

#include <sstream>
#include <string>

#include <common/mapindex.hpp>

#include "../date.hpp"
#include "../mob.hpp"
#include "../pc.hpp"
#include "../status.hpp"
#include "observatory.hpp"

namespace midgard {

namespace {

std::string quote(const std::string& s) {
	std::string out = "\"";
	for (const char c : s) {
		if (c == '"' || c == '\\')
			out += '\\';
		if (static_cast<unsigned char>(c) >= 0x20)
			out += c;
	}
	return out + "\"";
}

std::string state(map_session_data* sd) {
	std::string feel, hate;
	for (int32 i = 0; i < MAX_PC_FEELHATE; ++i) {
		const char* m = sd->feel_map[i].index != 0 ? mapindex_id2name(sd->feel_map[i].index) : "";
		feel += std::string(i ? "," : "") + quote(m != nullptr ? m : "");
		const int32 id = sd->hate_mob[i];
		std::string name;
		if (id > 0) {
			std::shared_ptr<s_mob_db> db = mob_db.find(id);
			name = db != nullptr ? db->name : "";
		}
		hate += std::string(i ? "," : "") + "[" + std::to_string(id > 0 ? id : -1) + "," + quote(name) + "]";
	}
	const bool day[3] = { is_day_of_sun(), is_day_of_moon(), is_day_of_star() };
	return "ok|{\"feel\":[" + feel + "],\"hate\":[" + hate + "],\"day\":[" + (day[0] ? "1" : "0") + "," + (day[1] ? "1" : "0") + ","
		+ (day[2] ? "1" : "0") + "],\"miracle\":" + (sd->sc.getSCE(SC_MIRACLE) != nullptr ? "1" : "0") + "}";
}

}  // namespace

int32 classe_ui(int32 fd, map_session_data* sd, const char* message) {
	if (sd == nullptr || message == nullptr)
		return -1;
	std::istringstream in(message);
	std::string req, verb;
	in >> req >> verb;
	if (req.empty() || req.size() > 15 || req.find_first_not_of("0123456789") != std::string::npos)
		return -1;
	ui_reply(fd, req.c_str(), verb == "state" ? state(sd) : "err|Pedido inválido.");
	return 0;
}

}  // namespace midgard
