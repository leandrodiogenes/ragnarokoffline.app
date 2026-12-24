// Midgard -- Alquimia (épico 59). Ver alquimia.hpp.

#include "alquimia.hpp"

#include <algorithm>
#include <cstdlib>
#include <cstring>
#include <map>
#include <set>
#include <sstream>
#include <string>
#include <vector>

#include <common/random.hpp>
#include <common/showmsg.hpp>

#include "../battle.hpp"
#include "../clif.hpp"
#include "../homunculus.hpp"
#include "../inventario/lote.hpp"
#include "../itemdb.hpp"
#include "../map.hpp"
#include "../pc.hpp"
#include "../population_engine.hpp"
#include "../script.hpp"
#include "../skill.hpp"
#include "../status.hpp"
#include "../storage.hpp"
#include "../unit.hpp"
#include "grupo.hpp"
#include "midgard.hpp"
#include "observatory.hpp"
#include "powers.hpp"
#include "stock.hpp"

/// skill.cpp (apply-midgard.py): chance (0,1%) e quantidades do Change Material; false = item sem linha na tabela.
bool midgard_changematerial(t_itemid nameid, uint16& rate, const uint16*& qty, const uint16*& qty_rate);

namespace midgard {

namespace {

constexpr const char* MODULE = "alquimia";
constexpr int32 ADMIN = 99;
constexpr int32 LOTE = 100;        ///< usos por pedido
constexpr int32 MAX_USOS = 30000;
constexpr int32 FUNDO = 4;         ///< níveis de intermediário
constexpr t_itemid MEDICINE_BOWL = 7134, EMBRYO = 7142;
constexpr const char* LIVROS_REG = "#ALQ_LIVROS$";

/// Skills de alquimia que têm receitas no produce_db. O Twilight não tem receita própria: é quantidade da Pharmacy.
constexpr uint16 GRUPOS[] = { AM_PHARMACY, GN_S_PHARMACY, BO_BIONIC_PHARMACY, GN_CHANGEMATERIAL, GN_MIX_COOKING, GN_MAKEBOMB };

constexpr struct { const char* key; int32 fallback, low, high; } KEYS[] = {
	{ "livros", 0, 0, 2 },
	{ "tigela", 0, 0, 100 },
	{ "sp", 0, 0, 100 },
};
int32 cfg(const char* key) {
	for (const auto& k : KEYS)
		if (std::string(k.key) == key)
			return static_cast<int32>(std::clamp<int64>(config_int(MODULE, key, k.fallback), k.low, k.high));
	return 0;
}
bool active() { return ready() && config_int(MODULE, "enabled", 1) != 0; }

// ------------------------------------------------------------------ produção em andamento (ganchos do skill_produce_mix)

struct s_make {
	bool on = false, legacy = false;
	std::vector<item> out;
} g_make;

/// Guarda e devolve o estado de skill do personagem, que o skill_produce_mix lê para saber o nível.
struct make_scope {
	map_session_data* sd;
	uint16 id, lv, menu;
	make_scope(map_session_data* who, uint16 skill, uint16 level, bool legacy) : sd(who), id(who->skill_id_old), lv(who->skill_lv_old), menu(who->menuskill_id) {
		sd->skill_id_old = skill;
		sd->skill_lv_old = level;
		sd->menuskill_id = 0;
		g_make.on = true;
		g_make.legacy = legacy;
		g_make.out.clear();
	}
	~make_scope() {
		sd->skill_id_old = id;
		sd->skill_lv_old = lv;
		sd->menuskill_id = menu;
		g_make.on = false;
	}
};

// ------------------------------------------------------------------ quem pode e o que sabe

enum e_access : int32 { NOBODY, BY_CLASS, BY_LEGACY };
e_access access_of(const map_session_data& sd) {
	if (power_alchemy(sd))
		return BY_LEGACY;  // vale também para o Alchemist: as skills contam no máximo
	return (sd.class_ & MAPID_SECONDMASK) == MAPID_ALCHEMIST ? BY_CLASS : NOBODY;
}
int32 level_of(const map_session_data& sd, uint16 skill, bool legacy) {
	const int32 lv = pc_checkskill(&sd, skill);
	return legacy ? std::max(lv, skill_get_max(skill)) : lv;
}

/// Livros (Creation Guides) aprendidos na conta: "7144,7133".
std::set<t_itemid> learned(map_session_data* sd) {
	std::set<t_itemid> out;
	const char* text = pc_readaccountregstr(sd, reference_uid(add_str(LIVROS_REG), 0));
	std::istringstream in(text != nullptr ? text : "");
	for (std::string id; std::getline(in, id, ',');)
		if (const t_itemid n = static_cast<t_itemid>(std::strtoul(id.c_str(), nullptr, 10)); n > 0)
			out.insert(n);
	return out;
}
void learn(map_session_data* sd, const std::set<t_itemid>& books) {
	std::string text;
	for (const t_itemid id : books)
		text += (text.empty() ? "" : ",") + std::to_string(id);
	pc_setaccountregstr(sd, reference_uid(add_str(LIVROS_REG), 0), text.c_str());
}

// ------------------------------------------------------------------ receitas

bool in_groups(uint16 skill) {
	return std::find(std::begin(GRUPOS), std::end(GRUPOS), skill) != std::end(GRUPOS);
}
/// Receita que o módulo faz. Material que não empilha (arma, escudo) fica só na skill: o jogador escolhe a peça.
bool usable(int32 i) {
	if (i < 0 || i >= MAX_SKILL_PRODUCE_DB)
		return false;
	const s_skill_produce_db& r = skill_produce_db[i];
	if (r.nameid == 0 || !in_groups(r.req_skill) || !item_db.exists(r.nameid))
		return false;
	for (int32 m = 0; m < MAX_PRODUCE_RESOURCE; ++m)
		if (r.mat_id[m] != 0 && r.mat_amount[m] > 0) {
			const std::shared_ptr<item_data> data = item_db.find(r.mat_id[m]);
			if (data == nullptr || !itemdb_isstackable2(data.get()))
				return false;
		}
	return true;
}
t_itemid book_of(int32 i) {
	const s_skill_produce_db& r = skill_produce_db[i];
	for (int32 m = 0; m < MAX_PRODUCE_RESOURCE; ++m)
		if (r.mat_id[m] != 0 && r.mat_amount[m] == 0)
			return r.mat_id[m];
	return 0;
}
/// Conjuntos de material por uso: o Mix Cooking e o Make Bomb no nível 2 fazem 10 de uma vez.
int32 sets_of(uint16 skill, int32 lv) {
	return (skill == GN_MIX_COOKING || skill == GN_MAKEBOMB) && lv > 1 ? 10 : 1;
}

/// O que a conta do pedido precisa saber do personagem, lido uma vez.
struct s_ctx {
	map_session_data* sd;
	bool legacy;
	int32 books, bowl;
	std::set<t_itemid> known;     ///< livros que contam agora
	explicit s_ctx(map_session_data* who) : sd(who), legacy(access_of(*who) == BY_LEGACY), books(cfg("livros")), bowl(cfg("tigela")) {}
	int32 lv(uint16 skill) const { return level_of(*sd, skill, legacy); }
	bool has_book(int32 i) const {
		const t_itemid b = book_of(i);
		return books == 0 || b == 0 || known.count(b) > 0;
	}
	/// Nível da skill e Bio Ethics do Homunculus Supplement, como no skill_can_produce_mix.
	bool has_skill(int32 i) const {
		const s_skill_produce_db& r = skill_produce_db[i];
		return lv(r.req_skill) >= r.req_skill_lv && (r.nameid != ITEMID_HOMUNCULUS_SUPPLEMENT || lv(AM_BIOETHICS) > 0);
	}
	bool open(int32 i) const { return has_skill(i) && has_book(i); }
	std::map<t_itemid, int64> mats(int32 i, int64 uses) const {
		const s_skill_produce_db& r = skill_produce_db[i];
		std::map<t_itemid, int64> out;
		for (int32 m = 0; m < MAX_PRODUCE_RESOURCE; ++m)
			if (r.mat_id[m] != 0 && r.mat_amount[m] > 0)
				out[r.mat_id[m]] += uses * r.mat_amount[m] * sets_of(r.req_skill, lv(r.req_skill));
		if (r.req_skill == AM_PHARMACY && bowl > 0)
			out[MEDICINE_BOWL] += (uses * bowl + 99) / 100;
		return out;
	}
};

/// Livros à mão entram na conta (regra 1: ficam aprendidos). `stock` já traz os livros listados.
void read_books(s_ctx& c, const t_stock& stock) {
	std::set<t_itemid> have;
	for (int32 i = 0; i < MAX_SKILL_PRODUCE_DB; ++i)
		if (usable(i))
			if (const auto s = stock.find(book_of(i)); s != stock.end() && s->second.bag + s->second.kafra() > 0)
				have.insert(s->first);
	have.erase(0);
	if (c.books != 1) {
		c.known = have;
		return;
	}
	c.known = learned(c.sd);
	const size_t before = c.known.size();
	c.known.insert(have.begin(), have.end());
	if (c.known.size() != before)
		learn(c.sd, c.known);
}
void add_books(t_stock& stock) {
	for (int32 i = 0; i < MAX_SKILL_PRODUCE_DB; ++i)
		if (usable(i))
			if (const t_itemid b = book_of(i); b != 0)
				stock[b];
}

// ------------------------------------------------------------------ chance: a mesma conta do skill_produce_mix, com a média do sorteio

struct s_yield {
	int32 chance = 0;    ///< de sair alguma coisa num uso, em 0,01%
	int64 mean = 0;      ///< unidades por uso, ×100
	int32 low = 0, high = 0;
};
s_yield yield_of(const s_ctx& c, int32 i) {
	const s_skill_produce_db& r = skill_produce_db[i];
	const status_data& st = *status_get_status_data(*c.sd);
	const int32 job = c.sd->status.job_level, base = c.sd->status.base_level;
	s_yield y;
	switch (r.req_skill) {
		case AM_PHARMACY: {
			int32 per = c.lv(AM_LEARNINGPOTION) * 50 + c.lv(AM_PHARMACY) * 300 + job * 20 + (st.int_ / 2) * 10 + st.dex * 10 + st.luk * 10;
			if (hom_is_active(c.sd->hd))
				per += hom_checkskill(c.sd->hd, HVAN_INSTRUCT) * 100;
			int32 add = 0, dice = 0;   // sorteio de 1 a 100, ×10
			switch (r.nameid) {
				case ITEMID_RED_POTION: case ITEMID_YELLOW_POTION: case ITEMID_WHITE_POTION: add = 2000; dice = 100; break;
				case ITEMID_ALCOHOL: add = 1000; dice = 100; break;
				case ITEMID_FIRE_BOTTLE: case ITEMID_ACID_BOTTLE: case ITEMID_MAN_EATER_BOTTLE: case ITEMID_MINI_BOTTLE: dice = 100; break;
				case ITEMID_YELLOW_SLIM_POTION: dice = -50; break;
				case ITEMID_WHITE_SLIM_POTION: case ITEMID_COATING_BOTTLE: dice = -100; break;
				default: break;
			}
			const int32 faces = std::max(1, std::abs(dice));
			int64 sum = 0;
			for (int32 d = 1; d <= faces; ++d) {
				int64 p = per + add + (dice > 0 ? d * 10 : dice < 0 ? -d * 10 : 0);
				if (battle_config.pp_rate != 100)
					p = p * battle_config.pp_rate / 100;
				if (c.sd->class_ & JOBL_BABY)
					p = p * 70 / 100;
				sum += std::clamp<int64>(p, 1, 10000);
			}
			y.chance = static_cast<int32>(sum / faces);
			y.mean = (sum / faces + 50) / 100;
			y.high = 1;
			return y;
		}
		case GN_CHANGEMATERIAL: {
			uint16 rate = 0;
			const uint16 *qty = nullptr, *qty_rate = nullptr;
			if (!midgard_changematerial(r.nameid, rate, qty, qty_rate))
				return y;
			int64 mean = 0, none = 1000000;
			for (int32 k = 0; k < 3; ++k) {
				if (qty[k] == 0 || qty_rate[k] == 0)
					continue;
				mean += static_cast<int64>(qty[k]) * qty_rate[k];
				none = none * (1000 - std::min<int32>(qty_rate[k], 1000)) / 1000;
				y.high += qty[k];
			}
			y.mean = mean * rate / 10000;   // ‰ × ‰, ×100
			y.chance = static_cast<int32>((1000000 - none) * rate / 100000);
			return y;
		}
		case GN_S_PHARMACY: {
			const int32 lv = std::clamp(c.lv(GN_S_PHARMACY), 1, 10), guard = c.lv(CR_FULLPROTECTION);
			constexpr int32 COUNT[] = { 7, 8, 8, 9, 9, 10, 10, 11, 11, 12 };
			int32 hard = 620 - 20 * lv;
			switch (r.nameid) {
				case ITEMID_HP_INCREASE_POTION_SMALL: case ITEMID_SP_INCREASE_POTION_SMALL: case ITEMID_CONCENTRATED_WHITE_POTION_Z: hard += 10; break;
				case ITEMID_BOMB_MUSHROOM_SPORE: case ITEMID_SP_INCREASE_POTION_MEDIUM: hard += 15; break;
				case ITEMID_HP_INCREASE_POTION_MEDIUM: case ITEMID_SP_INCREASE_POTION_LARGE: case ITEMID_VITATA500: hard += 20; break;
				case ITEMID_SEED_OF_HORNY_PLANT: case ITEMID_BLOODSUCK_PLANT_SEED: case ITEMID_CONCENTRATED_CEROMAIN_SOUP: hard += 30; break;
				case ITEMID_HP_INCREASE_POTION_LARGE: case ITEMID_CURE_FREE: hard += 40; break;
				default: break;
			}
			const int32 fixed = st.int_ + st.dex / 2 + st.luk + job + base + 5 * (c.lv(AM_LEARNINGPOTION) - 20) - hard;
			int64 sum = 0;
			int32 some = 0;
			y.low = INT16_MAX;
			for (int32 d = 0; d < 120; ++d)
				for (int32 g = 0; g < 4; ++g) {
					const int32 per = fixed + 31 + d + guard * (7 + g);
					const int32 n = std::max(0, COUNT[lv - 1] - (per < 1 ? 6 : per < 100 ? 5 : per < 300 ? 4 : per < 400 ? 3 : 0));
					sum += n;
					some += n > 0 ? 1 : 0;
					y.low = std::min(y.low, n);
					y.high = std::max(y.high, n);
				}
			y.mean = sum * 100 / 480;
			y.chance = some * 10000 / 480;
			return y;
		}
		case GN_MIX_COOKING:
		case GN_MAKEBOMB: {
			int32 hard = 0;
			switch (r.nameid) {
				case ITEMID_APPLE_BOMB: hard = 5; break;
				case ITEMID_COCONUT_BOMB: case ITEMID_MELON_BOMB: hard = 10; break;
				case ITEMID_BANANA_BOMB: hard = 20; break;
				default: hard = 15; break;   // Pineapple Bomb e as seis comidas
			}
			const int32 lv = c.lv(r.req_skill), per = job / 4 + st.luk / 2 + st.dex / 3;
			int64 sum = 0;
			int32 some = 0;
			y.low = INT16_MAX;
			for (int32 d = 0; d < 120; ++d) {
				const int32 left = per - (31 + d + hard);
				const int32 twice = lv > 1 ? (left >= 30 ? 21 : left >= 10 ? 20 : left >= -10 ? 16 : left >= -30 ? 10 : 0) : left >= 0 ? 2 : 0;
				sum += twice;
				some += twice > 0 ? 1 : 0;
				y.low = std::min(y.low, twice / 2);
				y.high = std::max(y.high, (twice + 1) / 2);
			}
			y.mean = sum * 100 / 240;
			y.chance = some * 10000 / 120;
			return y;
		}
		case BO_BIONIC_PHARMACY:
			y.low = y.high = 10 + std::max(1, c.lv(BO_BIONIC_PHARMACY));
			y.mean = y.high * 100;
			y.chance = 10000;
			return y;
		default:
			return y;
	}
}

// ------------------------------------------------------------------ plano: o que sai, o que falta e os intermediários

/// Quem faz este material: a primeira receita liberada que não seja conversão (Change Material troca um material por outro em círculo).
int32 maker_of(const s_ctx& c, t_itemid id) {
	for (int32 i = 0; i < MAX_SKILL_PRODUCE_DB; ++i)
		if (skill_produce_db[i].nameid == id && usable(i) && skill_produce_db[i].req_skill != GN_CHANGEMATERIAL && c.open(i))
			return i;
	return -1;
}
/// Todos os materiais que a receita (e os intermediários) pode pedir.
void closure(const s_ctx& c, int32 i, bool chain, t_stock& stock, int32 depth = 0) {
	for (const auto& [id, n] : c.mats(i, 1)) {
		const bool seen = stock.count(id) > 0;
		stock[id];
		if (chain && !seen && depth < FUNDO)
			if (const int32 sub = maker_of(c, id); sub >= 0)
				closure(c, sub, chain, stock, depth + 1);
	}
}

struct s_step {
	int32 recipe;
	int64 uses;
};
struct s_plan {
	std::map<t_itemid, int64> have, use, lack;
	std::vector<s_step> steps;
};
void resolve(const s_ctx& c, s_plan& p, int32 i, int64 uses, bool chain, std::set<int32>& path) {
	path.insert(i);
	for (const auto& [id, n] : c.mats(i, uses)) {
		const int64 take = std::min(p.have[id], n);
		p.have[id] -= take;
		if (take > 0)
			p.use[id] += take;
		const int64 rest = n - take;
		if (rest <= 0)
			continue;
		const int32 sub = chain && static_cast<int32>(path.size()) <= FUNDO ? maker_of(c, id) : -1;
		const int64 mean = sub >= 0 && !path.count(sub) ? yield_of(c, sub).mean : 0;
		if (mean > 0)
			resolve(c, p, sub, (rest * 100 + mean - 1) / mean, chain, path);
		else
			p.lack[id] += rest;
	}
	path.erase(i);
	p.steps.push_back({ i, uses });
}
s_plan plan_of(const s_ctx& c, const t_stock& stock, int32 i, int64 uses, bool chain) {
	s_plan p;
	for (const auto& [id, s] : stock)
		p.have[id] = s.bag + s.kafra();
	std::set<int32> path;
	resolve(c, p, i, uses, chain, path);
	return p;
}
/// Maior número de usos com o estoque de agora, até `top`.
int64 most(const s_ctx& c, const t_stock& stock, int32 i, bool chain, int64 top) {
	int64 low = 0, high = top;
	while (low < high) {
		const int64 mid = (low + high + 1) / 2;
		if (plan_of(c, stock, i, mid, chain).lack.empty())
			low = mid;
		else
			high = mid - 1;
	}
	return low;
}

// ------------------------------------------------------------------ onde o resultado cabe

/// Cabe tudo? `freed` = peso que sai da mochila junto com os materiais.
bool fits(map_session_data* sd, t_itemid id, int64 amount, int64 freed) {
	if (amount <= 0)
		return true;
	const std::shared_ptr<item_data> data = item_db.find(id);
	if (data == nullptr || amount > MAX_AMOUNT)
		return false;
	const char add = pc_checkadditem(sd, id, static_cast<int32>(amount));
	const bool slots = add != CHKADDITEM_OVERAMOUNT && (add != CHKADDITEM_NEW || pc_inventoryblank(sd) >= data->inventorySlotNeeded(static_cast<int32>(amount)));
	return slots && static_cast<int64>(sd->weight) - freed + static_cast<int64>(data->weight) * amount <= static_cast<int64>(sd->max_weight);
}
/// Entrega na mochila. O fits() já conferiu; se mesmo assim não couber, cai no chão como na skill.
void deliver(map_session_data* sd, const std::vector<item>& made) {
	for (item it : made)
		if (pc_additem(sd, &it, it.amount, LOG_TYPE_PRODUCE) != ADDITEM_SUCCESS) {
			map_addflooritem(&it, it.amount, sd->m, sd->x, sd->y, 0, 0, 0, 4, 0);
			ShowWarning("Midgard: alquimia: %d de %u sem lugar na mochila, no chao (CID %u).\n", it.amount, it.nameid, sd->status.char_id);
		}
}

/// O que a produção em curso pôs na mochila e ainda não guardou: o `guardar` nunca leva o que o jogador já tinha.
struct s_run {
	std::string id;                    ///< senha até o ponto: muda a cada produção
	std::map<t_itemid, int64> made;
};
std::map<uint32, s_run> g_runs;

// ------------------------------------------------------------------ respostas

std::string pairs(const std::map<t_itemid, int64>& list) {
	std::string out;
	for (const auto& [id, n] : list)
		out += (out.empty() ? "\"" : ",\"") + std::to_string(id) + "\":" + std::to_string(n);
	return "{" + out + "}";
}

std::string json_esc(const char* in) {
	std::string out;
	for (; *in != '\0'; ++in)
		if (static_cast<unsigned char>(*in) >= 0x20)
			out += *in == '"' || *in == '\\' ? std::string("\\") + *in : std::string(1, *in);
	return out;
}

std::string list(map_session_data* sd, int32 src) {
	s_ctx c(sd);
	const e_access can = access_of(*sd);
	t_stock stock;
	add_books(stock);
	stock[MEDICINE_BOWL];
	for (int32 i = 0; i < MAX_SKILL_PRODUCE_DB; ++i)
		if (usable(i)) {
			stock[skill_produce_db[i].nameid];
			for (const auto& [id, n] : c.mats(i, 1))
				stock[id];
		}
	read_stock(sd, stock, src != SRC_BAG);
	read_books(c, stock);
	std::string out;
	for (int32 i = 0; i < MAX_SKILL_PRODUCE_DB; ++i) {
		if (!usable(i))
			continue;
		const s_skill_produce_db& r = skill_produce_db[i];
		const s_yield y = yield_of(c, i);
		out += (out.empty() ? "[" : ",[") + std::to_string(i) + "," + std::to_string(r.nameid) + "," + std::to_string(r.req_skill) + "," + std::to_string(r.req_skill_lv) + ","
			+ (can != NOBODY && c.has_skill(i) ? "1," : "0,") + std::to_string(y.chance) + "," + std::to_string(y.mean) + "," + std::to_string(y.low) + "," + std::to_string(y.high) + ","
			+ std::to_string(book_of(i)) + "," + (c.has_book(i) ? "1,[" : "0,[");
		bool first = true;
		for (const auto& [id, n] : c.mats(i, 1)) {
			if (id == MEDICINE_BOWL && c.bowl < 100)
				continue;   // cobrada por lote: a janela mostra a porcentagem
			out += (first ? "[" : ",[") + std::to_string(id) + "," + std::to_string(n) + "]";
			first = false;
		}
		out += "]]";
	}
	std::map<t_itemid, int64> bag;
	for (const auto& [id, s] : stock)
		if (s.bag > 0)
			bag[id] = s.bag;
	for (auto it = stock.begin(); it != stock.end();)
		it = it->second.kafra() > 0 ? std::next(it) : stock.erase(it);
	std::string skills, books, conf;
	for (const uint16 s : { AM_LEARNINGPOTION, AM_PHARMACY, AM_BIOETHICS, CR_FULLPROTECTION, GN_S_PHARMACY, GN_CHANGEMATERIAL, GN_MIX_COOKING, GN_MAKEBOMB, BO_BIONIC_PHARMACY })
		skills += (skills.empty() ? "\"" : ",\"") + std::to_string(s) + "\":" + std::to_string(c.lv(s));
	for (const t_itemid id : c.known)
		books += (books.empty() ? "" : ",") + std::to_string(id);
	for (const auto& k : KEYS)
		conf += std::string(conf.empty() ? "\"" : ",\"") + k.key + "\":" + std::to_string(cfg(k.key));
	return "ok|{\"can\":" + std::to_string(can) + ",\"cfg\":{" + conf + "},\"admin\":" + (pc_get_group_level(sd) >= ADMIN ? "1" : "0") + ",\"zeny\":" + std::to_string(sd->status.zeny)
		+ ",\"sp\":" + std::to_string(sd->battle_status.sp) + ",\"weight\":[" + std::to_string(sd->weight) + "," + std::to_string(sd->max_weight) + "],\"free\":" + std::to_string(pc_inventoryblank(sd))
		+ ",\"sk\":{" + skills + "},\"books\":[" + books + "],\"r\":[" + out + "],\"bag\":" + pairs(bag) + ",\"kafra\":" + stock_json(stock) + "}";
}

/// Motivo de não poder fazer esta receita; vazio = pode.
std::string refusal(const s_ctx& c, int32 i) {
	if (!usable(i))
		return "Receita desconhecida.";
	if (access_of(*c.sd) == NOBODY)
		return "Só Alchemist e superiores, ou com o poder do Biolo no Legado.";
	const s_skill_produce_db& r = skill_produce_db[i];
	if (!c.has_skill(i))
		return std::string("Precisa de ") + (c.lv(r.req_skill) < r.req_skill_lv ? skill_get_desc(r.req_skill) : skill_get_desc(AM_BIOETHICS)) + ".";
	if (!c.has_book(i)) {
		const std::shared_ptr<item_data> book = item_db.find(book_of(i));
		return "Precisa do livro " + (book != nullptr ? book->ename : std::to_string(book_of(i))) + ".";
	}
	return "";
}

bool read_request(std::istringstream& in, int32& recipe, int64& uses, int32& src, int32& chain) {
	in >> recipe >> uses >> src >> chain;
	src = src == SRC_BAG_FIRST || src == SRC_KAFRA_FIRST ? src : SRC_BAG;
	return !in.fail() && uses >= 1 && uses <= MAX_USOS;
}
void load(s_ctx& c, t_stock& stock, int32 recipe, int32 src, bool chain) {
	t_stock books;
	add_books(books);
	read_stock(c.sd, books, src != SRC_BAG);
	read_books(c, books);
	if (usable(recipe)) {
		closure(c, recipe, chain, stock);
		read_stock(c.sd, stock, src != SRC_BAG);
	}
}

std::string plan(map_session_data* sd, std::istringstream& in) {
	int32 recipe = -1, src = SRC_BAG, chain = 0;
	int64 uses = 0;
	if (!read_request(in, recipe, uses, src, chain))
		return "err|Quantidade inválida.";
	s_ctx c(sd);
	t_stock stock;
	load(c, stock, recipe, src, chain != 0);
	if (!usable(recipe))
		return "err|Receita desconhecida.";
	const s_plan p = plan_of(c, stock, recipe, uses, chain != 0);
	std::string steps;
	for (const s_step& s : p.steps)
		steps += (steps.empty() ? "[" : ",[") + std::to_string(s.recipe) + "," + std::to_string(s.uses) + "," + std::to_string(s.uses * yield_of(c, s.recipe).mean) + "]";
	return "ok|{\"steps\":[" + steps + "],\"use\":" + pairs(p.use) + ",\"lack\":" + pairs(p.lack) + ",\"max\":" + std::to_string(most(c, stock, recipe, chain != 0, MAX_USOS))
		+ ",\"why\":\"" + refusal(c, recipe) + "\"}";
}

/// Última resposta do make por personagem: pedido repetido com a mesma senha não gasta de novo.
std::map<uint32, std::pair<std::string, std::string>> g_last;

std::string make(map_session_data* sd, std::istringstream& in) {
	int32 recipe = -1, src = SRC_BAG, chain = 0;
	int64 uses = 0;
	std::string key;
	if (!read_request(in, recipe, uses, src, chain) || !(in >> key) || key.size() > 24)
		return "err|Pedido inválido.";
	auto& last = g_last[sd->status.char_id];
	if (last.first == key)
		return last.second;
	s_ctx c(sd);
	const bool kafra = src != SRC_BAG;
	t_stock stock;
	load(c, stock, recipe, src, chain != 0);
	if (const std::string why = refusal(c, recipe); !why.empty())
		return "err|" + why + " Nada foi gasto.";
	std::string done, stop, why;
	std::map<t_itemid, int64> made, spent;
	s_run& run = g_runs[sd->status.char_id];
	if (const std::string id = key.substr(0, key.find('.')); run.id != id)
		run = { id, {} };
	for (int32 budget = LOTE; stop.empty();) {
		if (kafra && kafra_busy(sd)) {  // as páginas fora da memória não contam agora: esperar, não dizer que falta
			stop = "wait";
			break;
		}
		if (uses <= 0) {
			stop = "done";
			break;
		}
		if (budget <= 0) {
			stop = "batch";
			break;
		}
		// O maior pedaço possível do que falta; sem material nem para um uso, para dizendo o que falta.
		s_plan p = plan_of(c, stock, recipe, uses, chain != 0);
		if (!p.lack.empty()) {
			const int64 some = most(c, stock, recipe, chain != 0, uses);
			if (some <= 0) {
				p = plan_of(c, stock, recipe, 1, chain != 0);
				stop = "lack";
				why = p.lack.empty() ? "" : std::to_string(p.lack.begin()->first);
				break;
			}
			p = plan_of(c, stock, recipe, some, chain != 0);
		}
		const s_step step = p.steps.front();
		const s_skill_produce_db& r = skill_produce_db[step.recipe];
		const s_yield y = yield_of(c, step.recipe);
		int64 n = std::min<int64>(step.uses, budget);
		auto freed = [&](int64 k) {
			int64 w = 0;
			for (const auto& [id, need] : c.mats(step.recipe, k)) {
				const s_stock& s = stock[id];
				const int64 bag = src == SRC_KAFRA_FIRST ? std::max<int64>(0, need - s.kafra()) : std::min(need, s.bag);
				if (const std::shared_ptr<item_data> data = item_db.find(id); data != nullptr)
					w += bag * data->weight;
			}
			return w;
		};
		while (n > 0 && !fits(sd, r.nameid, n * y.high, freed(n)))
			n /= 2;
		if (n <= 0) {
			stop = "full";
			break;
		}
		const uint16 lv = static_cast<uint16>(std::max(1, c.lv(r.req_skill)));
		if (const int32 pct = cfg("sp"); pct > 0) {
			const int64 each = (static_cast<int64>(skill_get_sp(r.req_skill, lv)) * pct + 99) / 100;
			if (each > 0) {
				n = std::min<int64>(n, sd->battle_status.sp / each);
				if (n <= 0) {
					stop = "sp";
					break;
				}
				status_zap(sd, 0, each * n);
			}
		}
		std::string from;
		bool ok = true;
		for (const auto& [id, need] : c.mats(step.recipe, n)) {
			t_taken taken;
			ok = take_stock(sd, id, need, src, LOG_TYPE_PRODUCE, taken);
			from += (from.empty() ? "[" : ",[") + std::to_string(id) + "," + taken_json(taken) + "]";
			spent[id] += need;
			if (!ok)
				break;
			obs_workshop(*sd, "material", "alchemy", std::to_string(id), 1, -need);
		}
		if (!ok) {  // a Kafra mudou no meio (outro módulo): o log do servidor diz o que saiu
			stop = "busy";
			break;
		}
		std::vector<item> out;
		{
			// A skill vai no pedido: com 0, o skill_produce_mix lê nível 0 e a Special Pharmacy sai do vetor de quantidades.
			make_scope scope(sd, r.req_skill, lv, c.legacy);
			if (r.req_skill == AM_PHARMACY)
				skill_produce_mix(sd, r.req_skill, r.nameid, 0, 0, 0, static_cast<int32>(n), static_cast<int16>(step.recipe));
			else
				for (int64 k = 0; k < n; ++k)
					skill_produce_mix(sd, r.req_skill, r.nameid, 0, 0, 0, sets_of(r.req_skill, lv), static_cast<int16>(step.recipe));
			out.swap(g_make.out);
		}
		int64 got = 0;
		for (const item& it : out) {
			got += it.nameid == r.nameid ? it.amount : 0;
			made[it.nameid] += it.amount;
			if (step.recipe == recipe)
				run.made[it.nameid] += it.amount;
		}
		deliver(sd, out);
		obs_workshop(*sd, "workshop", "alchemy", std::to_string(r.nameid), n, got);
		done += (done.empty() ? "[" : ",[") + std::to_string(step.recipe) + "," + std::to_string(n) + "," + std::to_string(got) + ",[" + from + "]]";
		budget -= static_cast<int32>(n);
		if (step.recipe == recipe)
			uses -= n;
		read_stock(sd, stock, kafra);
	}
	if (!done.empty()) {
		s_event e;
		e.operation_id = new_operation_id(MODULE, sd->status.char_id);
		e.event_type = "alchemy.make";
		e.source = MODULE;
		fill_actor(e, sd);
		e.payload = "{\"r\":" + std::to_string(recipe) + ",\"use\":" + pairs(spent) + ",\"made\":" + pairs(made) + "}";
		value_save(sd, std::move(e));
	}
	last = { key, "ok|{\"a\":[" + done + "],\"made\":" + pairs(made) + ",\"left\":" + std::to_string(uses) + ",\"stop\":\"" + stop + "\",\"why\":\"" + why + "\"}" };
	return last.second;
}

/// guardar <senha da produção> <página>: o que ela pôs na mochila vai para o depósito. O resultado chega em @@event alquimia guardou.
std::string store(map_session_data* sd, std::istringstream& in) {
	std::string id;
	int32 page = 0;
	in >> id >> page;
	const auto run = g_runs.find(sd->status.char_id);
	if (in.fail() || page < 1 || page > UINT8_MAX + 1 || run == g_runs.end() || run->second.id != id)
		return "err|Pedido inválido.";
	std::vector<inventario::LotePedido> picks;
	std::map<t_itemid, int64> want = run->second.made;
	for (int32 i = MAX_INVENTORY - 1; i >= 0; --i) {
		const item& it = sd->inventory.u.items_inventory[i];
		const auto w = want.find(it.nameid);
		if (it.nameid == 0 || w == want.end() || w->second <= 0 || !inventario::lote_pode_guardar(sd, i))
			continue;
		const int32 n = static_cast<int32>(std::min<int64>(w->second, it.amount));
		picks.push_back({ i, n, it.nameid });
		w->second -= n;
	}
	if (picks.empty())
		return "err|Nada desta produção na mochila.";
	const char* why = inventario::lote_guardar_em(sd, page - 1, std::move(picks), [id, page](map_session_data* who, const inventario::LoteResultado& r, const char* error) {
		if (const auto hit = g_runs.find(who->status.char_id); hit != g_runs.end() && hit->second.id == id)
			for (const inventario::LoteMovido& m : r.moved)
				hit->second.made[m.it.nameid] -= m.it.amount;
		if (who->fd > 0)
			clif_displaymessage(who->fd, ("@@event alquimia guardou " + id + " " + std::to_string(page) + " " + std::to_string(r.units) + " " + (error != nullptr ? error : "")).c_str());
	});
	return why != nullptr ? std::string("err|") + why : "ok|1";
}

/// Fama de alquimista e homúnculo (#901).
std::string fame(map_session_data* sd) {
	std::string top, hom = "null", skills;
	for (const fame_list& f : chemist_fame_list)
		if (f.id != 0 && f.fame > 0)
			top += (top.empty() ? "[\"" : ",[\"") + json_esc(f.name) + "\"," + std::to_string(f.fame) + "," + (f.id == sd->status.char_id ? "1]" : "0]");
	if (sd->status.hom_id != 0 && sd->hd != nullptr) {
		const s_homunculus& h = sd->hd->homunculus;
		hom = "{\"name\":\"" + json_esc(h.name) + "\",\"class\":" + std::to_string(h.class_) + ",\"level\":" + std::to_string(h.level) + ",\"hunger\":" + std::to_string(h.hunger)
			+ ",\"grade\":" + std::to_string(static_cast<int32>(hom_get_intimacy_grade(sd->hd))) + ",\"hp\":[" + std::to_string(sd->hd->battle_status.hp) + "," + std::to_string(sd->hd->battle_status.max_hp)
			+ "],\"state\":" + std::to_string(h.vaporize) + "}";
	}
	for (const uint16 s : { AM_CALLHOMUN, AM_REST, AM_RESURRECTHOMUN })
		skills += (skills.empty() ? "\"" : ",\"") + std::to_string(s) + "\":" + std::to_string(pc_checkskill(sd, s));
	return "ok|{\"class\":" + std::string((sd->class_ & MAPID_SECONDMASK) == MAPID_ALCHEMIST ? "1" : "0") + ",\"points\":" + std::to_string(sd->status.fame) + ",\"rank\":"
		+ std::to_string(pc_famerank(sd->status.char_id, MAPID_ALCHEMIST)) + ",\"streak\":" + std::to_string(sd->potion_success_counter) + ",\"top\":[" + top + "],\"embryo\":"
		+ std::to_string(count_material(sd, EMBRYO)) + ",\"owns\":" + (sd->status.hom_id != 0 ? "1" : "0") + ",\"hom\":" + hom + ",\"sk\":{" + skills + "}}";
}
/// Botões do homúnculo: usam a skill de verdade (SP, Embryo e recarga dela).
std::string homunculus(map_session_data* sd, std::istringstream& in) {
	std::string what;
	in >> what;
	const uint16 skill = what == "call" ? AM_CALLHOMUN : what == "rest" ? AM_REST : what == "revive" ? AM_RESURRECTHOMUN : 0;
	if (skill == 0)
		return "err|Pedido inválido.";
	const uint8 lv = pc_checkskill(sd, skill);
	if (lv == 0)
		return std::string("err|Precisa da skill ") + skill_get_desc(skill) + ".";
	if (sd->ud.skilltimer != INVALID_TIMER || pc_issit(sd))
		return "err|Levante e espere a skill atual terminar.";
	return unit_skilluse_id(sd, sd->id, skill, lv) != 0 ? "ok|1" : "err|A skill não saiu: veja o SP, a recarga e o estado do homúnculo.";
}

std::string settings() {
	std::string now, def, low, high;
	for (const auto& k : KEYS) {
		const std::string name = std::string(now.empty() ? "\"" : ",\"") + k.key + "\":";
		now += name + std::to_string(cfg(k.key));
		def += name + std::to_string(k.fallback);
		low += name + std::to_string(k.low);
		high += name + std::to_string(k.high);
	}
	return "ok|{\"now\":{" + now + "},\"def\":{" + def + "},\"low\":{" + low + "},\"high\":{" + high + "}}";
}
std::string change_settings(map_session_data* sd, std::istringstream& in) {
	std::string text;
	in >> text;
	std::vector<std::pair<const char*, int32>> list;
	std::istringstream parts(text);
	for (std::string part; std::getline(parts, part, ',');) {
		const size_t cut = part.find('=');
		const std::string key = part.substr(0, cut), value = cut == std::string::npos ? "" : part.substr(cut + 1);
		const auto k = std::find_if(std::begin(KEYS), std::end(KEYS), [&](const auto& it) { return key == it.key; });
		if (k == std::end(KEYS) || value.empty() || value.size() > 6 || value.find_first_not_of("0123456789") != std::string::npos)
			return "err|Ajuste inválido. Nada foi salvo.";
		const int32 n = std::atoi(value.c_str());
		if (n < k->low || n > k->high)
			return "err|" + key + ": use de " + std::to_string(k->low) + " a " + std::to_string(k->high) + ". Nada foi salvo.";
		list.emplace_back(k->key, n);
	}
	if (list.empty())
		return "err|Nenhum ajuste.";
	const std::string by = "gm:" + std::to_string(sd->status.char_id);
	bool ok = true;
	for (const auto& [key, n] : list)
		if (cfg(key) != n)
			ok = set_config_int(MODULE, key, n, by.c_str()) && ok;
	return ok ? settings() : "err|Não consegui gravar todos os valores; veja o log do servidor.";
}

}  // namespace

bool alquimia_livre(uint16 skill_id) {
	return skill_id == AM_TWILIGHT1 || skill_id == AM_TWILIGHT2 || skill_id == AM_TWILIGHT3;
}

bool alquimia_fazendo() { return g_make.on; }

uint8 alquimia_checkskill(map_session_data* sd, uint16 skill_id) {
	return g_make.on ? static_cast<uint8>(level_of(*sd, skill_id, g_make.legacy)) : pc_checkskill(sd, skill_id);
}

char alquimia_additem(map_session_data* sd, item* it, int32 amount) {
	if (!g_make.on)
		return pc_additem(sd, it, amount, LOG_TYPE_PRODUCE);
	// Pilhas iguais num item só: uma entrega por pedido, não uma por uso.
	if (itemdb_isstackable(it->nameid))
		for (item& have : g_make.out)
			if (have.nameid == it->nameid && have.amount + amount <= MAX_AMOUNT && std::memcmp(have.card, it->card, sizeof(it->card)) == 0) {
				have.amount += static_cast<int16>(amount);
				return ADDITEM_SUCCESS;
			}
	g_make.out.push_back(*it);
	g_make.out.back().amount = static_cast<int16>(amount);
	return ADDITEM_SUCCESS;
}

bool alquimia_mudo() {
	return g_make.on;   // a janela tem o efeito dela
}

void alquimia_addfame(map_session_data& sd, int32 count) {
	if ((sd.class_ & MAPID_SECONDMASK) == MAPID_ALCHEMIST)   // pelo Legado, outra classe não tem ranking
		pc_addfame(sd, count);
}

int32 alquimia_ui(const int32 fd, map_session_data* sd, const char* message) {
	if (sd == nullptr || message == nullptr)
		return -1;
	std::istringstream in(message);
	std::string req, verb, out;
	in >> req >> verb;
	if (in.fail() || req.size() > 15 || req.find_first_not_of("0123456789") != std::string::npos)
		return -1;
	if (!active())
		out = "err|A Alquimia está desligada. Ligue com @midgard enable alquimia.";
	else if (!sd->vars_ok || population_engine_is_population_pc(sd->id))
		out = "err|Personagem ainda carregando.";
	else if (verb == "list")
		out = list(sd, read_source(in));
	else if (verb == "plan")
		out = plan(sd, in);
	else if (verb == "cfg" || verb == "cfgset")
		out = pc_get_group_level(sd) < ADMIN ? "err|Só para administradores." : verb == "cfg" ? settings() : change_settings(sd, in);
	else if (verb == "fame")
		out = fame(sd);
	else if (verb != "make" && verb != "guardar" && verb != "hom")
		out = "err|Pedido desconhecido.";
	else if (pc_cant_act(sd) || pc_isdead(sd) || sd->mail.item[0].nameid != 0)
		out = "err|Feche loja, troca, correio ou conversa com NPC. Nada foi gasto.";
	else
		out = verb == "make" ? make(sd, in) : verb == "guardar" ? store(sd, in) : homunculus(sd, in);
	ui_reply(fd, req.c_str(), out);
	return 0;
}

void alquimia_final() {
	g_last.clear();
	g_runs.clear();
}

}  // namespace midgard
