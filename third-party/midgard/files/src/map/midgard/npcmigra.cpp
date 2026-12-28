// Midgard -- lê um NPC do jogo para o Editor de NPCs (#1514). Formato no npcmigra.hpp.
#include "npcmigra.hpp"

#include <algorithm>
#include <fstream>
#include <iterator>
#include <vector>

#include "../map.hpp"
#include "../npc.hpp"
#include "npctexto.hpp"

namespace midgard {
namespace {

using namespace npctexto;

/// "2_15_157_195": o rAthena montou este nome com o número do mapa, que muda quando a lista de mapas muda.
bool made_up(const std::string& s) {
	return std::count(s.begin(), s.end(), '_') == 3 && s.find_first_not_of("0123456789_-") == std::string::npos;
}

struct s_twin { std::string ex, map; int32 x, y, dir, sprite; };
std::vector<s_twin>* g_twins = nullptr;
int32 g_source = 0, g_self = 0;
int32 twin_sub(npc_data* nd, va_list) {
	if (nd->subtype == NPCTYPE_SCRIPT && nd->m >= 0 && nd->instance_id == 0 && nd->id != g_self && (nd->src_id == g_source || nd->id == g_source))
		g_twins->push_back({ npcmigra_nome(*nd), map_getmapdata(nd->m)->name, nd->x, nd->y, nd->ud.dir, nd->class_ });
	return 0;
}
/// Fim do bloco que começa na chave em `at`, sem se enganar com texto entre aspas nem comentário.
size_t block_end(const std::string& s, size_t at) {
	int32 depth = 0;
	for (size_t i = at; i < s.size(); ++i) {
		if (s[i] == '/' && i + 1 < s.size() && s[i + 1] == '/') {
			i = s.find('\n', i);
			if (i == std::string::npos)
				return i;
		} else if (s[i] == '/' && i + 1 < s.size() && s[i + 1] == '*') {
			i = s.find("*/", i + 2);
			if (i == std::string::npos)
				return i;
			++i;
		} else if (s[i] == '"') {
			while (++i < s.size() && s[i] != '"')
				i += s[i] == '\\';
		} else if (s[i] == '{')
			++depth;
		else if (s[i] == '}' && --depth == 0)
			return i;
	}
	return std::string::npos;
}

}  // namespace

std::string npcmigra_nome(const npc_data& nd) {
	return made_up(nd.exname) && nd.m >= 0 ? std::string("=") + map_getmapdata(nd.m)->name + "," + std::to_string(nd.x) + "," + std::to_string(nd.y) : nd.exname;
}
npc_data* npcmigra_acha(const std::string& name) {
	if (name.empty() || name[0] != '=')
		return npc_name2id(name.c_str());
	const std::vector<std::string> w = split(name.substr(1), ',');
	const int16 m = w.size() == 3 ? map_mapname2mapid(w[0].c_str()) : -1;
	if (m < 0)
		return nullptr;
	const map_data* mapdata = map_getmapdata(m);
	for (int32 i = 0; i < mapdata->npc_num; ++i)
		if (npc_data* nd = mapdata->npc[i]; nd != nullptr && nd->x == num(w[1]) && nd->y == num(w[2]) && made_up(nd->exname))
			return nd;
	return nullptr;
}
bool npcmigra_corpo(const std::string& text, const std::string& exname, std::string& out, const std::string& where) {
	bool found = false;
	for (size_t at = 0; at < text.size();) {
		size_t end = text.find('\n', at);
		if (end == std::string::npos)
			end = text.size();
		const std::vector<std::string> w = split(text.substr(at, end - at), '\t', 4);
		if (w.size() == 4 && w[1] == "script") {
			const size_t both = w[2].find("::");
			const size_t open = text.find('{', at + w[0].size() + w[1].size() + w[2].size() + 3);
			const size_t close = open != std::string::npos ? block_end(text, open) : open;
			if (close != std::string::npos) {
				const bool named = (both == std::string::npos ? w[2] : w[2].substr(both + 2)).substr(0, NPC_NAME_LENGTH) == exname;
				if (named || (!found && !where.empty() && w[0].compare(0, where.size() + 1, where + ",") == 0)) {
					out = text.substr(open + 1, close - open - 1);
					out.erase(std::remove(out.begin(), out.end(), '\r'), out.end());
					found = true;
					if (named)
						return true;
				}
				end = std::max(end, close);
			}
		}
		at = end + 1;
	}
	return found;
}
std::string npcmigra_origem(int32 gid) {
	npc_data* nd = map_id2nd(gid);
	if (nd == nullptr || nd->m < 0)
		return "err|Esse NPC não está mais no mapa.";
	if (std::string(nd->exname).compare(0, 12, "midgard_npc_") == 0)
		return "err|Esse NPC já é do editor.";
	if (map_getmapdata(nd->m)->instance_id > 0)
		return "err|Este mapa é de instância: os NPCs dele vêm do evento.";
	std::string kind = "outro", body, shop, twins, file;
	if (nd->subtype == NPCTYPE_SHOP) {
		kind = "loja";
		for (uint16 i = 0; i < nd->u.shop.count; ++i)
			shop += (i == 0 ? "[" : ",[") + std::to_string(nd->u.shop.shop_item[i].nameid) + "," + std::to_string(nd->u.shop.shop_item[i].value) + "]";
	} else if (nd->subtype == NPCTYPE_SCRIPT) {
		npc_data* src = nd->src_id != 0 ? map_id2nd(nd->src_id) : nd;
		if (src == nullptr)
			src = nd;
		file = src->path != nullptr ? src->path : "";
		std::ifstream in(file, std::ios::binary);
		const std::string text((std::istreambuf_iterator<char>(in)), std::istreambuf_iterator<char>());
		if (!npcmigra_corpo(text, src->exname, body, src->m >= 0 && made_up(src->exname) ? std::string(map_getmapdata(src->m)->name) + "," + std::to_string(src->x) + "," + std::to_string(src->y) : ""))
			return "err|Não achei o script deste NPC no servidor.";
		if (body.size() > 200000)
			return "err|O script deste NPC é grande demais para o editor.";
		kind = "script";
		std::vector<s_twin> list;
		g_twins = &list;
		g_source = src->id;
		g_self = nd->id;
		map_foreachnpc(twin_sub);
		g_twins = nullptr;
		for (const s_twin& t : list)
			twins += (twins.empty() ? "[\"" : ",[\"") + pct(t.ex) + "\",\"" + t.map + "\"," + std::to_string(t.x) + "," + std::to_string(t.y) + "," + std::to_string(t.dir) + "," + std::to_string(t.sprite) + "]";
	}
	const std::string shown = std::string(nd->name).substr(0, std::string(nd->name).find('#'));
	return "ok|{\"ex\":\"" + pct(npcmigra_nome(*nd)) + "\",\"n\":\"" + pct(shown) + "\",\"k\":\"" + kind + "\",\"m\":\"" + map_getmapdata(nd->m)->name + "\",\"x\":" + std::to_string(nd->x) + ",\"y\":" + std::to_string(nd->y)
		+ ",\"d\":" + std::to_string(nd->ud.dir) + ",\"s\":" + std::to_string(nd->class_) + ",\"z\":" + std::to_string(nd->size) + ",\"f\":\"" + pct(file) + "\",\"t\":\"" + pct(body) + "\",\"l\":[" + shop + "],\"i\":[" + twins + "]}";
}

}  // namespace midgard
