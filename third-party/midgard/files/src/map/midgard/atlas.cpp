// Midgard -- Atlas de mapas. Ver atlas.hpp.

#include "atlas.hpp"

#include <algorithm>
#include <cstdlib>
#include <cstring>
#include <map>
#include <set>
#include <unordered_map>
#include <sstream>
#include <string>
#include <utility>
#include <vector>

#include <common/showmsg.hpp>
#include <common/sql.hpp>
#include <common/timer.hpp>

#include "../clif.hpp"
#include "../itemdb.hpp"
#include "../map.hpp"
#include "../mob.hpp"
#include "../pc.hpp"
#include "../pc_groups.hpp"
#include "../population_engine.hpp"
#include "../status.hpp"
#include "album.hpp"
#include "banco.hpp"
#include "bestiary.hpp"
#include "chefes.hpp"
#include "grupo.hpp"
#include "midgard.hpp"
#include "observatory.hpp"

namespace midgard {

namespace {

constexpr const char* MODULE = "atlas";
constexpr size_t TITLE_CHARS = 40, NOTE_CHARS = 180, GROUP_CHARS = 20;
constexpr int32 MAX_GROUPS = 20, MAX_TARGETS = 12, NOTE_PARTS = 8;
/// Recentes por origem (#356): 0 = todo mapa em que entrou, 1 = teleportes pelo Atlas. Limites separados para a caça
/// de MVP em MVP não empurrar os teleportes do Atlas para fora.
constexpr int32 MAX_RECENT[2] = { 60, 30 };
constexpr int32 NEAR_BELOW = 15, NEAR_ABOVE = 10;  ///< "perto do meu nível" pelo nível médio do mapa
constexpr const char* FAIL = "err|Não consegui ler ou gravar; veja o log do servidor.";

/// Cidades do jogo que não têm o mapflag town no rAthena. Niflheim fica de fora: é cheia de monstros, e cidade aqui quer dizer que o bot não caça (#1817).
const std::set<std::string> TOWNS = { "prontera", "geffen", "payon", "morocc", "alberta", "aldebaran", "izlude", "comodo", "yuno", "lighthalzen",
	"einbroch", "einbech", "hugel", "rachel", "veins", "amatsu", "gonryun", "louyang", "ayothaya", "umbala", "jawaii", "xmas", "moscovia",
	"brasilis", "dewata", "malangdo", "malaya", "eclage", "mid_camp", "splendide", "manuk", "dicastes01", "mora", "lasagna", "rockridge", "harboro1" };
/// Pedaços de nome que indicam dungeon (o rAthena não marca).
const char* const DUNGEON[] = { "dun", "maze", "tower", "sewb", "pryd", "sphinx", "prison", "abyss", "anthell", "gl_", "_cas", "thor_v", "odin_tem", "kh_",
	"jupe", "juperos", "tha_t", "abbey", "treasure", "ra_san", "lhz_", "ecl_t", "nyd_", "iz_d", "man_", "que_", "verus", "clock_", "uknw", "1@", "ba_",
	"lab", "cave", "ice_", "in_", "_in" };

bool active() { return ready() && config_int(MODULE, "enabled", 1) != 0; }

std::string sql_esc(const std::string& in) {
	std::string out(in.size() * 2 + 1, '\0');
	out.resize(Sql_EscapeStringLen(mmysql_handle, &out[0], in.c_str(), in.size()));
	return out;
}
std::string json_esc(const std::string& in) {
	std::string out;
	for (const char c : in) {
		if (c == '"' || c == '\\')
			out += '\\';
		if (static_cast<unsigned char>(c) >= 0x20)
			out += c;
	}
	return out;
}
bool run(const std::string& sql) {
	if (SQL_ERROR != Sql_QueryStr(mmysql_handle, sql.c_str()))
		return true;
	Sql_ShowDebug(mmysql_handle);
	return false;
}
/// Linhas da última consulta, como texto.
std::vector<std::vector<std::string>> rows(size_t cols) {
	std::vector<std::vector<std::string>> out;
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		std::vector<std::string> row;
		for (size_t c = 0; c < cols; ++c) {
			char* d = nullptr;
			Sql_GetData(mmysql_handle, static_cast<int32>(c), &d, nullptr);
			row.emplace_back(d != nullptr ? d : "");
		}
		out.push_back(std::move(row));
	}
	Sql_FreeResult(mmysql_handle);
	return out;
}
bool query(const std::string& sql, size_t cols, std::vector<std::vector<std::string>>& out) {
	if (!run(sql))
		return false;
	out = rows(cols);
	return true;
}

bool valid_map(const std::string& s) {
	if (s.empty() || s.size() > 15)
		return false;
	for (const char c : s)
		if (!((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '_' || c == '-'))
			return false;
	return true;
}
/// Mapa carregado neste servidor, fora instâncias e a arena da Bossnia.
int16 map_of(const std::string& name) {
	if (!valid_map(name) || name == "bossnia_01")
		return -1;
	return map_mapname2mapid(name.c_str());
}
/// Letras (não bytes) de um texto UTF-8.
size_t chars(const std::string& s) {
	size_t n = 0;
	for (const char c : s)
		n += (static_cast<unsigned char>(c) & 0xC0) != 0x80;
	return n;
}
/// "-" = vazio. Tira controles e espaços das pontas; false se não é hex, não é UTF-8 ou passa de `max` letras.
bool from_hex(const std::string& hex, size_t max, std::string& out) {
	out.clear();
	if (hex == "-")
		return true;
	if (hex.size() % 2 != 0 || hex.find_first_not_of("0123456789abcdefABCDEF") != std::string::npos)
		return false;
	std::string raw;
	for (size_t i = 0; i < hex.size(); i += 2)
		raw += static_cast<char>(std::strtol(hex.substr(i, 2).c_str(), nullptr, 16));
	for (size_t i = 0; i < raw.size();) {
		const unsigned char c = static_cast<unsigned char>(raw[i]);
		const size_t len = c < 0x80 ? 1 : (c >> 5) == 6 ? 2 : (c >> 4) == 14 ? 3 : (c >> 3) == 30 ? 4 : 0;
		if (len == 0 || i + len > raw.size())
			return false;
		for (size_t k = 1; k < len; ++k)
			if ((static_cast<unsigned char>(raw[i + k]) & 0xC0) != 0x80)
				return false;
		if (len > 1 || (c >= 0x20 && c != 0x7f))
			out.append(raw, i, len);
		i += len;
	}
	const size_t a = out.find_first_not_of(' '), b = out.find_last_not_of(' ');
	out = a == std::string::npos ? "" : out.substr(a, b - a + 1);
	return chars(out) <= max;
}
/// Minúsculas e sem acento (latim comum em UTF-8), para comparar o que o jogador digita.
std::string fold(const std::string& s) {
	static const std::pair<const char*, char> ACCENTS[] = { { "áàâãä", 'a' }, { "éèêë", 'e' }, { "íìîï", 'i' }, { "óòôõö", 'o' }, { "úùûü", 'u' }, { "ç", 'c' }, { "ñ", 'n' },
		{ "ÁÀÂÃÄ", 'a' }, { "ÉÈÊË", 'e' }, { "ÍÌÎÏ", 'i' }, { "ÓÒÔÕÖ", 'o' }, { "ÚÙÛÜ", 'u' }, { "Ç", 'c' }, { "Ñ", 'n' } };
	std::string out;
	for (size_t i = 0; i < s.size();) {
		const unsigned char c = static_cast<unsigned char>(s[i]);
		if (c < 0x80) {
			out += static_cast<char>(c >= 'A' && c <= 'Z' ? c + 32 : c);
			++i;
			continue;
		}
		const size_t len = (c >> 5) == 6 ? 2 : (c >> 4) == 14 ? 3 : 4;
		const std::string ch = s.substr(i, len);
		char plain = 0;
		for (const auto& [set, to] : ACCENTS)
			if (std::strstr(set, ch.c_str()) != nullptr)
				plain = to;
		if (plain)
			out += plain;
		else
			out += ch;
		i += len;
	}
	return out;
}
std::string list_json(const std::vector<int64>& v) {
	std::string out;
	for (const int64 n : v)
		out += (out.empty() ? "" : ",") + std::to_string(n);
	return "[" + out + "]";
}

// ------------------------------------------------------------------ catálogo

struct s_map_info {
	std::string name;
	uint16 index = 0;
	int32 kind = 3, flags = 0, lv_avg = 0, lv_min = 0, lv_max = 0, race = 0, race_pct = 0, ele = -1, ele_lv = 0, ele_pct = 0, mvps = 0;
	bool warp = false;
	uint32 tot = 0;
	int64 exp_hp = 0;  ///< EXP base por ponto de dano ×100: EXP somada / HP somado dos monstros comuns (#386)
	std::vector<std::pair<uint32, uint32>> mobs;  ///< monstro, quantidade (maior primeiro)
};

bool is_mvp(const s_mob_db& mob) { return mob.get_bosstype() == BOSSTYPE_MVP; }
/// Leva só 1 de dano por golpe (plantas, ovos): o HP conta golpes, não dano, e fica fora do EXP por HP.
bool one_damage(const s_mob_db& mob) {
	return status_has_mode(&mob.status, MD_IGNOREMELEE) || status_has_mode(&mob.status, MD_IGNORERANGED)
		|| status_has_mode(&mob.status, MD_IGNOREMAGIC) || status_has_mode(&mob.status, MD_IGNOREMISC);
}

int32 kind_of(const std::string& name, int16 m, bool mobs) {
	if (map_getmapflag(m, MF_TOWN) || TOWNS.count(name))
		return 0;
	if (!mobs)
		return 3;
	if (name != "glast_01")
		for (const char* part : DUNGEON)
			if (name.find(part) != std::string::npos)
				return 2;
	return 1;
}
int32 flags_of(int16 m) {
	const std::pair<e_mapflag, int32> FLAGS[] = { { MF_NOTELEPORT, 1 }, { MF_NOMEMO, 2 }, { MF_PVP, 4 }, { MF_GVG, 8 }, { MF_NOBRANCH, 16 }, { MF_NOSAVE, 32 }, { MF_NOWARP, 64 } };
	int32 out = 0;
	for (const auto& [flag, bit] : FLAGS)
		if (map_getmapflag(m, flag))
			out |= bit;
	return out;
}

// #679: o mapa de spawns inteiro (mob_spawns) era remontado a cada pedido (catálogo, ficha, "onde cai" do tooltip de item).
// Guardado por SPAWN_TTL: os MVPs das Caçadas ($@ccm) e a Bossnia entram com até 30 s de atraso no Atlas.
constexpr t_tick SPAWN_TTL = 30000;
using t_spawns = std::map<uint16, std::map<uint32, uint32>>;
t_spawns g_spawns;
t_tick g_spawns_at = 0;
uint32 g_spawns_gen = 0;
const t_spawns& spawns_now() {
	const t_tick now = gettick();
	if (g_spawns_gen == 0 || DIFF_TICK(now, g_spawns_at) >= SPAWN_TTL) {
		g_spawns = mob_spawns(true);
		g_spawns_at = now;
		++g_spawns_gen;
	}
	return g_spawns;
}
/// item -> mapas (mapindex) onde algum monstro que nasce ali o derruba, ou o map_drops.yml do mapa o dá. Sem chance:
/// a chance depende do personagem (bônus de drop) e é calculada só para esses mapas, na hora (item_sum).
std::unordered_map<t_itemid, std::vector<uint16>> g_drop_index;
uint32 g_drop_index_gen = 0;
const std::unordered_map<t_itemid, std::vector<uint16>>& drop_index() {
	const t_spawns& spawns = spawns_now();
	if (g_drop_index_gen == g_spawns_gen)
		return g_drop_index;
	g_drop_index.clear();
	const auto add = [](t_itemid item, uint16 index) {
		std::vector<uint16>& v = g_drop_index[item];
		if (v.empty() || v.back() != index)
			v.push_back(index);
	};
	for (const auto& [index, here] : spawns) {
		const int16 m = map_mapindex2mapid(index);
		const std::shared_ptr<s_map_drops> extra = m >= 0 ? map_drop_db.find(m) : nullptr;
		for (const auto& [id, qty] : here) {
			if (const std::shared_ptr<s_mob_db> mob = mob_db.find(id); mob != nullptr)
				for (const auto& d : mob->dropitem)
					if (d != nullptr && d->nameid != 0 && d->rate > 0)
						add(d->nameid, index);
			if (extra != nullptr)
				if (const auto sp = extra->specific.find(id); sp != extra->specific.end())
					for (const auto& [k, d] : sp->second)
						if (d != nullptr && d->nameid != 0)
							add(d->nameid, index);
		}
		if (extra != nullptr)
			for (const auto& [k, d] : extra->globals)
				if (d != nullptr && d->nameid != 0)
					add(d->nameid, index);
	}
	g_drop_index_gen = g_spawns_gen;
	return g_drop_index;
}

std::vector<s_map_info> catalog(map_session_data* sd) {
	const t_spawns& spawns = spawns_now();
	std::vector<s_map_info> out;
	for (int16 m = 0; m < map_num; ++m) {
		const map_data* md = map_getmapdata(m);
		if (md == nullptr || md->name[0] == '\0' || std::strchr(md->name, '@') != nullptr || std::strcmp(md->name, "bossnia_01") == 0)
			continue;
		s_map_info info;
		info.name = md->name;
		info.index = map_id2index(m);
		const auto here = spawns.find(info.index);
		info.kind = kind_of(info.name, m, here != spawns.end() && !here->second.empty());
		info.flags = flags_of(m);
		info.warp = can_warp(info.index);
		if (here != spawns.end()) {
			uint64 levels = 0, count = 0;
			double exp_sum = 0, hp_sum = 0;
			std::map<int32, uint64> races, eles;
			info.lv_min = 9999;
			for (const auto& [id, qty] : here->second) {
				const std::shared_ptr<s_mob_db> mob = mob_db.find(id);
				if (mob == nullptr)
					continue;
				info.mobs.emplace_back(id, qty);
				info.tot += qty;
				if (is_mvp(*mob)) {
					++info.mvps;
					continue;
				}
				levels += static_cast<uint64>(mob->lv) * qty;
				count += qty;
				info.lv_min = std::min<int32>(info.lv_min, mob->lv);
				info.lv_max = std::max<int32>(info.lv_max, mob->lv);
				races[mob->status.race] += qty;
				eles[mob->status.def_ele * 10 + mob->status.ele_lv] += qty;
				// Razão das somas, não média das razões: um monstro de HP minúsculo não domina o mapa (#386).
				if (!one_damage(*mob)) {
					exp_sum += static_cast<double>(mob->base_exp) * qty;
					hp_sum += static_cast<double>(std::max<int64>(1, mob->status.max_hp)) * qty;
				}
			}
			std::sort(info.mobs.begin(), info.mobs.end(), [](const auto& a, const auto& b) { return a.second != b.second ? a.second > b.second : a.first < b.first; });
			if (count > 0) {
				info.lv_avg = static_cast<int32>(levels / count);
				const auto r = std::max_element(races.begin(), races.end(), [](const auto& a, const auto& b) { return a.second < b.second; });
				const auto e = std::max_element(eles.begin(), eles.end(), [](const auto& a, const auto& b) { return a.second < b.second; });
				info.race = r->first;
				info.race_pct = static_cast<int32>(r->second * 100 / count);
				info.ele = e->first / 10;
				info.ele_lv = e->first % 10;
				info.ele_pct = static_cast<int32>(e->second * 100 / count);
				info.exp_hp = hp_sum > 0 ? static_cast<int64>(exp_sum / hp_sum * 100 + 0.5) : 0;
			} else
				info.lv_min = 0;
		}
		out.push_back(std::move(info));
	}
	return out;
}

std::string cat(map_session_data* sd) {
	const std::vector<s_map_info> maps = catalog(sd);
	std::set<uint32> mobs;
	std::set<t_itemid> items;
	std::string list;
	for (const s_map_info& i : maps) {
		std::string row;
		for (const auto& [id, qty] : i.mobs) {
			row += (row.empty() ? "[" : ",[") + std::to_string(id) + "," + std::to_string(qty) + "]";
			mobs.insert(id);
		}
		list += (list.empty() ? "[\"" : ",[\"") + i.name + "\"," + list_json({ i.kind, i.warp, i.flags, i.lv_avg, i.lv_min, i.lv_max, i.tot, i.race, i.race_pct, i.ele, i.ele_lv,
			i.ele_pct, i.exp_hp, i.mvps }).substr(1);
		list.pop_back();
		list += ",[" + row + "]]";
	}
	std::string mob_list;
	for (const uint32 id : mobs) {
		const std::shared_ptr<s_mob_db> mob = mob_db.find(id);
		if (mob == nullptr)
			continue;
		for (const auto& d : mob->dropitem)
			if (d != nullptr && d->nameid != 0 && d->rate > 0)
				items.insert(d->nameid);
		mob_list += (mob_list.empty() ? "[" : ",[") + std::to_string(id) + ",\"" + json_esc(mob->jname) + "\"," + std::to_string(mob->lv) + "," + std::to_string(mob->status.race) + ","
			+ std::to_string(mob->status.def_ele) + "," + std::to_string(mob->status.ele_lv) + "," + std::to_string(mob->status.size) + (is_mvp(*mob) ? ",1]" : ",0]");
	}
	std::string item_list;
	for (const t_itemid id : items)
		item_list += (item_list.empty() ? "" : ",") + std::to_string(id);
	const map_data* here = map_getmapdata(sd->m);
	return "ok|{\"lv\":" + std::to_string(sd->status.base_level) + ",\"cur\":\"" + (here != nullptr ? here->name : "") + "\",\"maps\":[" + list + "],\"mobs\":[" + mob_list
		+ "],\"items\":[" + item_list + "]}";
}

// ------------------------------------------------------------------ ficha do mapa

/// Chance de cada item (0,001%, com os bônus do personagem) por monstro do mapa, mais os drops do próprio mapa (map_drops.yml).
struct s_drop {
	uint64 sum = 0;  ///< chance × quantidade
	std::vector<std::pair<uint32, uint32>> from;  ///< monstro (0 = o mapa), chance
};
std::map<t_itemid, s_drop> map_drops(map_session_data* sd, int16 m, const std::map<uint32, uint32>& here, uint32 tot) {
	std::map<t_itemid, s_drop> out;
	const std::shared_ptr<s_map_drops> extra = map_drop_db.find(m);
	for (const auto& [id, qty] : here) {
		const std::shared_ptr<s_mob_db> mob = mob_db.find(id);
		if (mob == nullptr)
			continue;
		std::map<t_itemid, uint32> own;
		for (const auto& d : mob->dropitem)
			if (d != nullptr && d->nameid != 0 && d->rate > 0)
				own[d->nameid] = std::max<uint32>(own[d->nameid], static_cast<uint32>(drop_with_bonus(sd, mob, d->rate)) * 10);
		if (extra != nullptr)
			if (const auto s = extra->specific.find(id); s != extra->specific.end())
				for (const auto& [k, d] : s->second)
					if (d != nullptr && d->nameid != 0)
						own[d->nameid] += d->rate;
		for (auto& [item, rate] : own) {
			rate = std::min<uint32>(rate, 100000);
			s_drop& e = out[item];
			e.sum += static_cast<uint64>(rate) * qty;
			e.from.emplace_back(id, rate);
		}
	}
	if (extra != nullptr)
		for (const auto& [k, d] : extra->globals)
			if (d != nullptr && d->nameid != 0) {
				s_drop& e = out[d->nameid];
				e.sum += static_cast<uint64>(std::min<uint32>(d->rate, 100000)) * tot;
				e.from.emplace_back(0, std::min<uint32>(d->rate, 100000));
			}
	return out;
}

/// A soma de map_drops(...)[item].sum para um item só (mesmas regras: maior chance do monstro com bônus, + map_drops.yml do
/// monstro, teto 100%, + drops gerais do mapa por monstro do mapa). #679: o "onde cai" calculava todos os itens de todos os mapas.
uint64 item_sum(map_session_data* sd, int16 m, const std::map<uint32, uint32>& here, uint32 tot, t_itemid item) {
	uint64 sum = 0;
	const std::shared_ptr<s_map_drops> extra = map_drop_db.find(m);
	for (const auto& [id, qty] : here) {
		const std::shared_ptr<s_mob_db> mob = mob_db.find(id);
		if (mob == nullptr)
			continue;
		uint32 rate = 0;
		bool has = false;
		for (const auto& d : mob->dropitem)
			if (d != nullptr && d->nameid == item && d->rate > 0) {
				rate = std::max<uint32>(rate, static_cast<uint32>(drop_with_bonus(sd, mob, d->rate)) * 10);
				has = true;
			}
		if (extra != nullptr)
			if (const auto s = extra->specific.find(id); s != extra->specific.end())
				for (const auto& [k, d] : s->second)
					if (d != nullptr && d->nameid == item) {
						rate += d->rate;
						has = true;
					}
		if (has)
			sum += static_cast<uint64>(std::min<uint32>(rate, 100000)) * qty;
	}
	if (extra != nullptr)
		for (const auto& [k, d] : extra->globals)
			if (d != nullptr && d->nameid == item)
				sum += static_cast<uint64>(std::min<uint32>(d->rate, 100000)) * tot;
	return sum;
}

std::string history(map_session_data* sd, const std::string& name) {
	observatory_flush();
	const std::string where = " FROM `midgard_metric_hour` WHERE `account_id` = " + std::to_string(conta_de(*sd)) + " AND `map` = '" + name + "'";
	std::vector<std::vector<std::string>> r;
	if (!query("SELECT `metric`, SUM(`qty`), SUM(`amount_in`), TIMESTAMPDIFF(SECOND, MAX(`hour`), UTC_TIMESTAMP())" + where
			+ " AND (`metric` = 'online' OR `metric` = 'loot' OR (`metric` = 'exp' AND `kind` = 'base') OR (`metric` = 'kill' AND `kind` IN ('mob', 'mvp'))) GROUP BY `metric`", 4, r))
		return "null";
	int64 minutes = 0, kills = 0, exp = 0, loot = 0, last = -1;
	for (const auto& row : r) {
		const int64 qty = std::atoll(row[1].c_str()), in = std::atoll(row[2].c_str());
		if (row[0] == "online") {
			minutes = qty;
			last = std::atoll(row[3].c_str());
		} else if (row[0] == "kill")
			kills = qty;
		else if (row[0] == "exp")
			exp = in;
		else if (row[0] == "loot")
			loot = in;
	}
	if (minutes == 0 && kills == 0)
		return "null";
	std::vector<int64> days(14, 0);
	if (query("SELECT DATEDIFF(UTC_DATE(), DATE(`hour`)), SUM(`qty`)" + where + " AND `metric` = 'online' AND `hour` >= UTC_DATE() - INTERVAL 13 DAY GROUP BY 1", 2, r))
		for (const auto& row : r)
			if (const int32 ago = std::atoi(row[0].c_str()); ago >= 0 && ago < 14)
				days[13 - ago] = std::atoll(row[1].c_str());
	return "{\"min\":" + std::to_string(minutes) + ",\"kills\":" + std::to_string(kills) + ",\"exp\":" + std::to_string(exp) + ",\"loot\":" + std::to_string(loot)
		+ ",\"last\":" + std::to_string(last) + ",\"days\":" + list_json(days) + "}";
}

std::string map_detail(map_session_data* sd, const std::string& name) {
	const int16 m = map_of(name);
	if (m < 0)
		return "err|Mapa desconhecido.";
	const t_spawns& spawns = spawns_now();
	const auto found = spawns.find(map_id2index(m));
	const std::map<uint32, uint32> here = found != spawns.end() ? found->second : std::map<uint32, uint32>{};
	uint32 tot = 0;
	for (const auto& [id, qty] : here)
		tot += qty;
	std::string mobs, mvp;
	for (const auto& [id, qty] : here) {
		const std::shared_ptr<s_mob_db> mob = mob_db.find(id);
		if (mob == nullptr)
			continue;
		const s_bestiary_rank rank = bestiary_rank(conta_de(*sd), id);
		const int32 boss = is_mvp(*mob) ? 2 : is_chefe(*mob) ? 1 : 0;
		mobs += (mobs.empty() ? "" : ",") + list_json({ id, qty, mob->status.max_hp, static_cast<int64>(mob->base_exp), static_cast<int64>(mob->job_exp), boss,
			status_has_mode(&mob->status, MD_AGGRESSIVE) ? 1 : 0, rank.rank, rank.kills, rank.next });
		for (const auto& d : mob->mvpitem)
			if (d != nullptr && d->nameid != 0 && d->rate > 0)
				mvp += (mvp.empty() ? "" : ",") + list_json({ d->nameid, d->rate * 10, id });
	}
	const auto drops = map_drops(sd, m, here, tot);
	std::map<t_itemid, int32> copies;
	const bool album = album_copies(sd, copies);
	std::string list, cards;
	for (const auto& [item, e] : drops) {
		std::string from;
		for (const auto& [id, rate] : e.from)
			from += (from.empty() ? "" : ",") + list_json({ id, rate });
		const std::shared_ptr<item_data> data = item_db.find(item);
		list += (list.empty() ? "[" : ",[") + std::to_string(item) + "," + std::to_string(tot ? e.sum / tot : 0) + ",[" + from + "],"
			+ std::to_string(data != nullptr ? static_cast<int32>(data->type) : 3) + "]";
		if (const int32 tier = album ? album_tier(item) : 0; tier > 0)
			cards += (cards.empty() ? "" : ",") + list_json({ item, copies.count(item) ? copies[item] : 0, album_need(tier) });
	}
	return "ok|{\"mobs\":[" + mobs + "],\"drops\":[" + list + "],\"mvp\":[" + mvp + "],\"album\":[" + cards + "],\"hist\":" + history(sd, name) + "}";
}

std::string item_maps(map_session_data* sd, std::istringstream& in) {
	t_itemid id = 0;
	in >> id;
	if (in.fail() || !item_db.exists(id))
		return "err|Item desconhecido.";
	std::vector<std::pair<uint64, std::string>> out;
	const t_spawns& spawns = spawns_now();
	const auto& index_of = drop_index();
	const auto hit = index_of.find(id);
	if (hit != index_of.end())
		for (const uint16 index : hit->second) {
			const auto here = spawns.find(index);
			if (here == spawns.end())
				continue;
			const char* name = mapindex_id2name(index);
			const int16 m = map_of(name);
			if (m < 0)
				continue;
			uint32 tot = 0;
			for (const auto& [mob, qty] : here->second)
				tot += qty;
			if (const uint64 sum = tot > 0 ? item_sum(sd, m, here->second, tot, id) : 0; sum > 0)
				out.emplace_back(sum / tot, name);
		}
	std::sort(out.begin(), out.end(), [](const auto& a, const auto& b) { return a.first != b.first ? a.first > b.first : a.second < b.second; });
	std::string list;
	for (const auto& [per, name] : out)
		list += (list.empty() ? "[\"" : ",[\"") + name + "\"," + std::to_string(std::max<uint64>(per, 1)) + "]";
	return "ok|[" + list + "]";
}

/// `todos` (#1746): cartas e Bestiário de todos os mapas, na ordem de sempre; o client filtra e mostra os primeiros. Sem ele, só os 8 melhores.
std::string suggestions(map_session_data* sd, bool todos) {
	const int32 lv = sd->status.base_level;
	const size_t max = todos ? SIZE_MAX : 8;
	const std::vector<s_map_info> maps = catalog(sd);
	auto near = [lv](const s_map_info& i) { return i.warp && i.kind != 0 && i.lv_avg > 0 && i.lv_avg >= lv - NEAR_BELOW && i.lv_avg <= lv + NEAR_ABOVE; };
	std::vector<const s_map_info*> level;
	for (const s_map_info& i : maps)
		if (near(i) && i.tot >= 30)
			level.push_back(&i);
	std::sort(level.begin(), level.end(), [](const auto* a, const auto* b) { return a->exp_hp > b->exp_hp; });
	std::string a;
	for (size_t k = 0; k < level.size() && k < 8; ++k)
		a += (a.empty() ? "[\"" : ",[\"") + level[k]->name + "\"," + std::to_string(level[k]->lv_avg) + "," + std::to_string(level[k]->exp_hp) + "]";
	// Cartas de monstros comuns que a conta ainda não completou no Álbum.
	std::map<t_itemid, int32> copies;
	std::string b;
	if (album_copies(sd, copies)) {
		std::vector<std::pair<size_t, std::pair<const s_map_info*, std::vector<int64>>>> found;
		for (const s_map_info& i : maps) {
			if (!i.warp || i.tot < 10)
				continue;
			std::set<int64> want;
			for (const auto& [id, qty] : i.mobs)
				if (const std::shared_ptr<s_mob_db> mob = mob_db.find(id); mob != nullptr && !is_mvp(*mob))
					for (const auto& d : mob->dropitem)
						if (const int32 tier = d != nullptr ? album_tier(d->nameid) : 0; tier > 0 && (copies.count(d->nameid) ? copies[d->nameid] : 0) < album_need(tier))
							want.insert(d->nameid);
			if (!want.empty())
				found.push_back({ want.size(), { &i, std::vector<int64>(want.begin(), want.end()) } });
		}
		std::sort(found.begin(), found.end(), [](const auto& x, const auto& y) { return x.first > y.first; });
		for (size_t k = 0; k < found.size() && k < max; ++k)
			b += (b.empty() ? "[\"" : ",[\"") + found[k].second.first->name + "\"," + list_json(found[k].second.second) + "]";
	}
	// Monstros do mapa perto do próximo rank do Bestiário (os que mais rendem pontos por abate no mapa).
	std::vector<std::pair<double, std::pair<const s_map_info*, std::string>>> ranks;
	for (const s_map_info& i : maps) {
		if (!(todos ? i.warp && i.kind != 0 && i.lv_avg > 0 : near(i)) || i.tot < 20)
			continue;
		double score = 0;
		std::string list;
		int32 n = 0;
		for (const auto& [id, qty] : i.mobs) {
			const std::shared_ptr<s_mob_db> mob = mob_db.find(id);
			if (mob == nullptr || is_mvp(*mob) || qty < 5)
				continue;
			const s_bestiary_rank r = bestiary_rank(conta_de(*sd), id);
			if (r.next <= 0)
				continue;
			score += static_cast<double>(qty) / i.tot / std::max<int64>(10, r.next - r.kills);
			if (n++ < 4)
				list += (list.empty() ? "" : ",") + list_json({ id, r.rank, r.next - r.kills });
		}
		if (n > 0)
			ranks.push_back({ score, { &i, list } });
	}
	std::sort(ranks.begin(), ranks.end(), [](const auto& x, const auto& y) { return x.first > y.first; });
	std::string c;
	for (size_t k = 0; k < ranks.size() && k < max; ++k)
		c += (c.empty() ? "[\"" : ",[\"") + ranks[k].second.first->name + "\",[" + ranks[k].second.second + "]]";
	return "ok|{\"level\":[" + a + "],\"cards\":[" + b + "],\"rank\":[" + c + "]}";
}

// ------------------------------------------------------------------ dados da conta

std::string account(map_session_data* sd) { return std::to_string(conta_de(*sd)); }
std::string mine(map_session_data* sd) { return "`account_id` = " + account(sd) + " AND `char_id` IN (0, " + std::to_string(sd->status.char_id) + ")"; }

std::string data(map_session_data* sd) {
	const std::string acc = account(sd);
	std::vector<std::vector<std::string>> titles, favs, groups, recent;
	if (!query("SELECT `map`, `title`, `note` FROM `midgard_atlas_note` WHERE `account_id` = " + acc, 3, titles)
		|| !query("SELECT `map`, `char_id`, `grp`, `ord`, `targets` FROM `midgard_atlas_fav` WHERE " + mine(sd) + " ORDER BY `grp`, `ord`", 5, favs)
		|| !query("SELECT `id`, `name`, `color` FROM `midgard_atlas_group` WHERE `account_id` = " + acc + " ORDER BY `id`", 3, groups))
		return FAIL;
	// Conta nova no Atlas: três grupos para começar. A linha 0 marca que a conta já ganhou os grupos (apagar todos não os traz de volta).
	if (groups.empty()) {
		run("INSERT IGNORE INTO `midgard_atlas_group` VALUES (" + acc + ", 0, '', '#000000'), (" + acc + ", 1, 'Farm', '#e0a33a'), (" + acc + ", 2, 'Upar', '#3cb5a0'), ("
			+ acc + ", 3, 'MVP', '#e05a5a')");
		groups = { { "0", "", "" }, { "1", "Farm", "#e0a33a" }, { "2", "Upar", "#3cb5a0" }, { "3", "MVP", "#e05a5a" } };
	}
	groups.erase(std::remove_if(groups.begin(), groups.end(), [](const auto& row) { return row[0] == "0"; }), groups.end());
	for (int32 src = 0; src < 2; ++src) {
		std::vector<std::vector<std::string>> part;
		if (!query("SELECT `map`, TIMESTAMPDIFF(SECOND, `at`, UTC_TIMESTAMP()), `src` FROM `midgard_atlas_recent` WHERE `char_id` = "
				+ std::to_string(sd->status.char_id) + " AND `src` = " + std::to_string(src) + " ORDER BY `at` DESC LIMIT " + std::to_string(MAX_RECENT[src]), 3, part))
			return FAIL;
		recent.insert(recent.end(), part.begin(), part.end());
	}
	std::string t, f, g, r;
	for (const auto& row : titles)
		t += (t.empty() ? "[\"" : ",[\"") + row[0] + "\",\"" + json_esc(row[1]) + "\",\"" + json_esc(row[2]) + "\"]";
	for (const auto& row : favs) {
		std::string targets = row[4];
		if (targets.find_first_not_of("0123456789,") != std::string::npos)
			targets.clear();
		f += (f.empty() ? "[\"" : ",[\"") + row[0] + "\"," + (row[1] == "0" ? "0" : "1") + "," + std::to_string(std::atoi(row[2].c_str())) + "," + std::to_string(std::atoi(row[3].c_str())) + ",[" + targets + "]]";
	}
	for (const auto& row : groups)
		g += (g.empty() ? "[" : ",[") + std::to_string(std::atoi(row[0].c_str())) + ",\"" + json_esc(row[1]) + "\",\"" + json_esc(row[2]) + "\"]";
	for (const auto& row : recent)
		r += (r.empty() ? "[\"" : ",[\"") + row[0] + "\"," + std::to_string(std::max(0, std::atoi(row[1].c_str()))) + "," + (row[2] == "1" ? "1" : "0") + "]";
	return "ok|{\"titles\":[" + t + "],\"favs\":[" + f + "],\"groups\":[" + g + "],\"recent\":[" + r + "]}";
}

/// Grava título e/ou nota; a linha some quando os dois ficam vazios.
std::string save_note(map_session_data* sd, const std::string& name, const std::string* title, const std::string* note) {
	const std::string key = account(sd) + ", '" + name + "'";
	if (!run("INSERT INTO `midgard_atlas_note` (`account_id`, `map`, `title`, `note`, `updated_at`) VALUES (" + key + ", '" + sql_esc(title ? *title : "") + "', '"
			+ sql_esc(note ? *note : "") + "', UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE " + (title ? "`title` = VALUES(`title`), " : "") + (note ? "`note` = VALUES(`note`), " : "")
			+ "`updated_at` = VALUES(`updated_at`)"))
		return FAIL;
	run("DELETE FROM `midgard_atlas_note` WHERE `account_id` = " + account(sd) + " AND `map` = '" + name + "' AND `title` = '' AND `note` = ''");
	return "ok|1";
}

struct s_parts {
	std::string map;
	std::vector<std::string> parts;
};
std::map<uint32, s_parts> g_notes;  ///< nota chegando em partes, por personagem

std::string fav(map_session_data* sd, const std::string& name, int32 scope, int32 group) {
	std::vector<std::vector<std::string>> r;
	if (!query("SELECT `grp`, `ord`, `targets` FROM `midgard_atlas_fav` WHERE " + mine(sd) + " AND `map` = '" + name + "'", 3, r))
		return FAIL;
	std::string ord, targets = r.empty() ? "" : sql_esc(r[0][2]);
	if (!r.empty() && std::atoi(r[0][0].c_str()) == group)
		ord = r[0][1];
	else {
		std::vector<std::vector<std::string>> last;
		if (!query("SELECT COALESCE(MAX(`ord`) + 1, 0) FROM `midgard_atlas_fav` WHERE " + mine(sd) + " AND `grp` = " + std::to_string(group), 1, last))
			return FAIL;
		ord = last.empty() ? "0" : last[0][0];
	}
	const std::string owner = scope ? std::to_string(sd->status.char_id) : "0";
	if (!run("DELETE FROM `midgard_atlas_fav` WHERE " + mine(sd) + " AND `map` = '" + name + "'")
		|| !run("INSERT INTO `midgard_atlas_fav` VALUES (" + account(sd) + ", " + owner + ", '" + name + "', " + std::to_string(group) + ", " + ord + ", '" + targets + "', UTC_TIMESTAMP())"))
		return FAIL;
	return "ok|1";
}

std::string move(map_session_data* sd, const std::string& name, int32 group, int32 pos) {
	std::vector<std::vector<std::string>> r;
	if (!query("SELECT `map` FROM `midgard_atlas_fav` WHERE " + mine(sd) + " AND `grp` = " + std::to_string(group) + " AND `map` <> '" + name + "' ORDER BY `ord`, `map`", 1, r))
		return FAIL;
	std::vector<std::string> order;
	for (const auto& row : r)
		order.push_back(row[0]);
	order.insert(order.begin() + std::clamp<int32>(pos, 0, static_cast<int32>(order.size())), name);
	for (size_t i = 0; i < order.size(); ++i)
		if (!run("UPDATE `midgard_atlas_fav` SET `grp` = " + std::to_string(group) + ", `ord` = " + std::to_string(i) + " WHERE " + mine(sd) + " AND `map` = '" + order[i] + "'"))
			return FAIL;
	return "ok|1";
}

/// Personagem -> mapa para onde o Atlas acabou de teleportar (vira recente de origem 1 quando o mapa carrega).
std::map<uint32, std::string> g_went;
/// #466: último mapa carregado por personagem. Asa/warp no mesmo mapa (Auto Caça usa a cada poucos segundos) não grava recente.
std::unordered_map<uint32, std::string> g_last_map;

/// Grava o mapa atual nos recentes da origem `src` e corta o que passou do limite dela.
bool record(map_session_data* sd, const int32 src) {
	const map_data* md = map_getmapdata(sd->m);
	if (md == nullptr || map_of(md->name) < 0)
		return true;
	const std::string c = std::to_string(sd->status.char_id), s = std::to_string(src);
	if (!run("REPLACE INTO `midgard_atlas_recent` (`char_id`, `src`, `map`, `at`) VALUES (" + c + ", " + s + ", '" + md->name + "', UTC_TIMESTAMP())"))
		return false;
	std::vector<std::vector<std::string>> old;
	if (query("SELECT `map` FROM `midgard_atlas_recent` WHERE `char_id` = " + c + " AND `src` = " + s + " ORDER BY `at` DESC LIMIT 1000 OFFSET "
			+ std::to_string(MAX_RECENT[src]), 1, old))
		for (const auto& row : old)
			if (valid_map(row[0]))
				run("DELETE FROM `midgard_atlas_recent` WHERE `char_id` = " + c + " AND `src` = " + s + " AND `map` = '" + row[0] + "'");
	return true;
}

std::string go(map_session_data* sd, const int32 fd, const char* req, const std::string& name, const std::string& label) {
	const int16 m = map_of(name);
	if (pc_cant_act(sd) || pc_isdead(sd) || sd->mail.item[0].nameid != 0)
		return "err|Feche loja, troca, correio ou conversa com NPC antes de teleportar.";
	if (m < 0 || !can_warp(map_id2index(m)))
		return "err|Esse mapa não existe neste servidor.";
	if (req != nullptr)
		ui_reply(fd, req, "ok|1");  // antes: a troca de mapa pode engolir a resposta
	else
		clif_displaymessage(fd, ("Atlas: indo para " + label + ".").c_str());
	g_went[sd->status.char_id] = name;  // o recente deste mapa entra também na lista do Atlas
	if (pc_setpos(sd, map_id2index(m), 0, 0, CLR_TELEPORT) != SETPOS_OK) {
		g_went.erase(sd->status.char_id);
		clif_displaymessage(fd, "Atlas: não foi possível teleportar.");
	}
	return "";
}

std::string handle(const int32 fd, map_session_data* sd, const std::string& req, const std::string& verb, std::istringstream& in) {
	if (verb == "cat")
		return cat(sd);
	if (verb == "data")
		return data(sd);
	if (verb == "sugg") {
		std::string quais;
		in >> quais;
		return suggestions(sd, quais == "todos");
	}
	if (verb == "item")
		return item_maps(sd, in);
	if (verb == "visit")  // o servidor já grava sozinho ao carregar o mapa (#356); fica para client antigo
		return record(sd, 0) ? "ok|1" : FAIL;
	if (verb == "clearrecent") {  // clearrecent [0|1]: uma origem, ou as duas
		int32 src = -1;
		in >> src;
		return run("DELETE FROM `midgard_atlas_recent` WHERE `char_id` = " + std::to_string(sd->status.char_id)
				   + (src == 0 || src == 1 ? " AND `src` = " + std::to_string(src) : std::string())) ? "ok|1" : FAIL;
	}
	if (verb == "ungroup") {
		int32 id = 0;
		in >> id;
		if (in.fail() || id <= 0)
			return "err|Grupo inválido.";
		return run("DELETE FROM `midgard_atlas_group` WHERE `account_id` = " + account(sd) + " AND `id` = " + std::to_string(id))
			&& run("UPDATE `midgard_atlas_fav` SET `grp` = 0 WHERE `account_id` = " + account(sd) + " AND `grp` = " + std::to_string(id)) ? "ok|1" : FAIL;
	}
	if (verb == "group") {
		int32 id = -1;
		std::string color, hex, text;
		in >> id >> color >> hex;
		const bool color_ok = color.size() == 7 && color[0] == '#' && color.find_first_not_of("0123456789abcdefABCDEF", 1) == std::string::npos;
		if (in.fail() || id < 0 || !color_ok || !from_hex(hex, GROUP_CHARS, text) || text.empty())
			return "err|Grupo inválido (nome de 1 a 20 letras).";
		std::vector<std::vector<std::string>> r;
		if (!query("SELECT COUNT(*), COALESCE(MAX(`id`), 0) + 1 FROM `midgard_atlas_group` WHERE `account_id` = " + account(sd) + " AND `id` > 0", 2, r) || r.empty())
			return FAIL;
		if (id == 0) {
			if (std::atoi(r[0][0].c_str()) >= MAX_GROUPS)
				return "err|Limite de 20 grupos.";
			id = std::atoi(r[0][1].c_str());
		}
		return run("REPLACE INTO `midgard_atlas_group` VALUES (" + account(sd) + ", " + std::to_string(id) + ", '" + sql_esc(text) + "', '" + color + "')")
			? "ok|" + std::to_string(id) : FAIL;
	}
	std::string name;
	in >> name;
	if (in.fail() || map_of(name) < 0)
		return "err|Mapa desconhecido.";
	if (verb == "map")
		return map_detail(sd, name);
	if (verb == "go")
		return go(sd, fd, req.c_str(), name, name);
	if (verb == "title") {
		std::string hex, text;
		in >> hex;
		if (in.fail() || !from_hex(hex, TITLE_CHARS, text))
			return "err|Título inválido (até 40 letras).";
		return save_note(sd, name, &text, nullptr);
	}
	if (verb == "note") {
		int32 part = 0, total = 0;
		std::string hex, text;
		in >> part >> total >> hex;
		if (in.fail() || total < 1 || total > NOTE_PARTS || part < 1 || part > total || (hex != "-" && (hex.size() % 2 != 0 || hex.size() > 400)))
			return "err|Nota inválida.";
		s_parts& p = g_notes[sd->status.char_id];
		if (part == 1 || p.map != name)
			p = { name, {} };
		if (static_cast<int32>(p.parts.size()) != part - 1)
			return "err|A nota chegou fora de ordem; tente de novo.";
		p.parts.push_back(hex == "-" ? "" : hex);
		if (part < total)
			return "ok|0";
		std::string all;
		for (const std::string& s : p.parts)
			all += s;
		g_notes.erase(sd->status.char_id);
		if (!from_hex(all.empty() ? "-" : all, NOTE_CHARS, text))
			return "err|Nota inválida (até 180 letras).";
		return save_note(sd, name, nullptr, &text);
	}
	if (verb == "fav") {
		int32 scope = -1, group = -1;
		in >> scope >> group;
		if (in.fail() || (scope != 0 && scope != 1) || group < 0 || group > 1000)
			return "err|Favorito inválido.";
		return fav(sd, name, scope, group);
	}
	if (verb == "unfav")
		return run("DELETE FROM `midgard_atlas_fav` WHERE " + mine(sd) + " AND `map` = '" + name + "'") ? "ok|1" : FAIL;
	if (verb == "move") {
		int32 group = -1, pos = -1;
		in >> group >> pos;
		if (in.fail() || group < 0 || pos < 0)
			return "err|Posição inválida.";
		return move(sd, name, group, pos);
	}
	if (verb == "targets") {
		std::string list, clean;
		in >> list;
		int32 n = 0;
		if (!in.fail() && list != "0") {
			std::istringstream ids(list);
			std::string id;
			while (std::getline(ids, id, ',')) {
				const int32 mob = std::atoi(id.c_str());
				if (id.empty() || id.find_first_not_of("0123456789") != std::string::npos || !mob_db.exists(mob) || ++n > MAX_TARGETS)
					return "err|Alvos inválidos (até 12).";
				clean += (clean.empty() ? "" : ",") + std::to_string(mob);
			}
		}
		return run("UPDATE `midgard_atlas_fav` SET `targets` = '" + clean + "' WHERE " + mine(sd) + " AND `map` = '" + name + "'") ? "ok|1" : FAIL;
	}
	return "err|Pedido desconhecido.";
}

}  // namespace

int32 atlas_ui(const int32 fd, map_session_data* sd, const char* message) {
	if (sd == nullptr || message == nullptr)
		return -1;
	std::istringstream in(message);
	std::string req, verb;
	in >> req >> verb;
	if (in.fail() || req.size() > 15 || req.find_first_not_of("0123456789") != std::string::npos)
		return -1;
	std::string out;
	if (!active())
		out = "err|O Atlas está desligado. Ligue com @midgard enable atlas.";
	else if (!sd->vars_ok || population_engine_is_population_pc(sd->id))
		out = "err|Personagem ainda carregando.";
	else
		out = handle(fd, sd, req, verb, in);
	if (!out.empty())
		ui_reply(fd, req.c_str(), out);
	return 0;
}

void atlas_drops_changed() {
	g_drop_index_gen = 0;
	banco_changed();
}

const std::map<uint16, std::map<uint32, uint32>>& atlas_spawns() { return spawns_now(); }

bool atlas_caca(int16 m) {
	constexpr t_tick TTL = 300000;
	static std::set<uint16> maps;
	static t_tick at = 0;
	if (const t_tick now = gettick(); maps.empty() || DIFF_TICK(now, at) >= TTL) {
		maps.clear();
		for (const auto& [index, mobs] : spawns_now())
			if (!mobs.empty())
				maps.insert(index);
		at = now;
	}
	const map_data* md = m >= 0 ? map_getmapdata(m) : nullptr;
	return md != nullptr && maps.count(map_id2index(m)) && kind_of(md->name, m, true) != 0;
}

void atlas_map_loaded(map_session_data& sd) {
	const auto went = g_went.find(sd.status.char_id);
	bool by_atlas = false;
	if (went != g_went.end()) {
		const map_data* md = map_getmapdata(sd.m);
		by_atlas = md != nullptr && went->second == md->name;
		g_went.erase(went);
	}
	if (!active() || sd.state.autotrade || population_engine_is_population_pc(sd.id))
		return;
	// #466: o LoadEndAck chega também no teleporte dentro do mesmo mapa; gravar (REPLACE + SELECT + DELETEs) só quando o
	// mapa muda. Na aba Recentes, o "há X" do mapa atual fica sendo o da entrada no mapa, não o da última asa.
	if (const map_data* cur = map_getmapdata(sd.m); cur != nullptr) {
		std::string& last = g_last_map[sd.status.char_id];
		if (last == cur->name)
			return;
		last = cur->name;
	}
	record(&sd, 0);
	if (by_atlas)
		record(&sd, 1);
}

int32 atlas_go(const int32 fd, map_session_data* sd, const char* message) {
	if (sd == nullptr)
		return -1;
	const std::string q = fold(message != nullptr ? message : "");
	const size_t a = q.find_first_not_of(' '), b = q.find_last_not_of(' ');
	const std::string text = a == std::string::npos ? "" : q.substr(a, b - a + 1);
	if (!active()) {
		clif_displaymessage(fd, "O Atlas está desligado.");
		return 0;
	}
	if (text.empty()) {
		clif_displaymessage(fd, "Use: @ir <título, favorito ou mapa>. Ex.: @ir farm de ori");
		return 0;
	}
	// Melhor nota: título igual, título que começa com o texto, título que contém, mapa favorito, mapa com esse nome.
	std::vector<std::vector<std::string>> titles, favs;
	query("SELECT `map`, `title` FROM `midgard_atlas_note` WHERE `account_id` = " + account(sd) + " AND `title` <> ''", 2, titles);
	query("SELECT `map` FROM `midgard_atlas_fav` WHERE " + mine(sd), 1, favs);
	int32 best = 0;
	size_t best_len = 0;
	std::string target, label;
	auto offer = [&](int32 score, const std::string& map, const std::string& name) {
		if (score > best || (score == best && score > 0 && name.size() < best_len)) {
			best = score;
			best_len = name.size();
			target = map;
			label = name;
		}
	};
	for (const auto& row : titles) {
		const std::string t = fold(row[1]);
		offer(t == text ? 6 : t.rfind(text, 0) == 0 ? 5 : t.find(text) != std::string::npos ? 4 : 0, row[0], row[1] + " (" + row[0] + ")");
	}
	for (const auto& row : favs)
		offer(row[0] == text ? 6 : row[0].rfind(text, 0) == 0 ? 3 : row[0].find(text) != std::string::npos ? 2 : 0, row[0], row[0]);
	if (best == 0 && map_of(text) >= 0)
		offer(1, text, text);
	if (best == 0) {
		clif_displaymessage(fd, ("Atlas: nenhum título, favorito ou mapa com \"" + std::string(message) + "\".").c_str());
		return 0;
	}
	if (const std::string err = go(sd, fd, nullptr, target, label); !err.empty())
		clif_displaymessage(fd, ("Atlas: " + err.substr(4)).c_str());
	return 0;
}

}  // namespace midgard
