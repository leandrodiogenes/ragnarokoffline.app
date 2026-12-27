// Midgard -- janela Atributos: pontos, presets, buffs e tempos. Ver attributes_edit.hpp.

#include "attributes_edit.hpp"

#include <algorithm>
#include <array>
#include <cstdlib>
#include <set>
#include <sstream>
#include <unordered_map>
#include <vector>

#include <common/timer.hpp>

#include "../battle.hpp"
#include "../clif.hpp"
#include "../map.hpp"
#include "../pc.hpp"
#include "../script.hpp"
#include "../skill.hpp"
#include "../status.hpp"
#include "attributes.hpp"

#ifdef RENEWAL_CAST
int32 skill_get_fixed_cast(uint16 skill_id, uint16 skill_lv);  // skill.cpp; o skill.hpp não declara
#endif

namespace midgard {

namespace {

constexpr int32 PRESETS = 20;
constexpr t_tick BLOCK_MS = 30000;

using Stats = std::array<int32, PARAM_MAX>;

struct s_block {
	std::set<int32> types;
	t_tick until;
};
std::unordered_map<uint32, s_block> g_blocks;  ///< por personagem

int32 sp_of(int32 param) { return param < PARAM_POW ? SP_STR + param : SP_POW + param - PARAM_POW; }

bool parse(const std::string& text, Stats& out) {
	if (text.empty() || text.size() > 60 || text.find_first_not_of("0123456789,") != std::string::npos)
		return false;
	std::istringstream in(text);
	size_t n = 0;
	for (std::string part; std::getline(in, part, ',');) {
		if (n == out.size() || part.empty() || part.size() > 4)
			return false;
		out[n++] = std::atoi(part.c_str());
	}
	return n == out.size();
}

/// Custo de sair do mínimo até o valor (PC_STATUS_POINT_COST, pc.cpp). Traits custam 1 por ponto.
int64 cost(int32 param, int32 value) {
	if (param >= PARAM_POW)
		return value;
	int64 sum = 0;
	for (int32 low = 1; low < value; ++low)
#ifdef RENEWAL
		sum += low < 100 ? 2 + (low - 1) / 10 : 16 + 4 * ((low - 100) / 5);
#else
		sum += 1 + (low + 9) / 10;
#endif
	return sum;
}

// ---------------------------------------------------------------- presets

struct s_preset {
	std::string name, values;
	bool self_save = false;
};

int64 preset_reg(int32 slot) { return reference_uid(add_str("MG_ATRP$"), slot); }
int64 last_reg() { return reference_uid(add_str("MG_ATRL"), 0); }
int32 last_preset(map_session_data& sd) { return static_cast<int32>(pc_readregistry(&sd, last_reg())) - 1; }
void use_preset(map_session_data& sd, int32 slot) { pc_setregistry(&sd, last_reg(), slot + 1); }

/// Falso = vaga livre. Preset da primeira versão não tem a marca de salvar sozinho.
bool read_preset(map_session_data& sd, int32 slot, s_preset& out) {
	const char* text = slot >= 0 && slot < PRESETS ? pc_readregistry_str(&sd, preset_reg(slot)) : nullptr;
	if (text == nullptr || *text == '\0')
		return false;
	std::istringstream in(text);
	int32 self_save = 0;
	in >> out.name >> out.values >> self_save;
	out.self_save = self_save != 0;
	return true;
}
void write_preset(map_session_data& sd, int32 slot, const s_preset& p) { pc_setregistry_str(&sd, preset_reg(slot), (p.name + " " + p.values + (p.self_save ? " 1" : " 0")).c_str()); }

std::string presets(map_session_data& sd) {
	std::string out;
	s_preset p;
	for (int32 i = 0; i < PRESETS; ++i)
		if (read_preset(sd, i, p))
			out += (out.empty() ? "\"" : ",\"") + std::to_string(i) + " " + p.name + " " + p.values + (p.self_save ? " 1\"" : " 0\"");
	return "ok|{\"last\":" + std::to_string(read_preset(sd, last_preset(sd), p) ? last_preset(sd) : -1) + ",\"list\":[" + out + "]}";
}

std::string save_preset(map_session_data& sd, std::istringstream& in) {
	int32 slot = -1, self_save = 0, use = 0;
	s_preset p, old;
	in >> slot >> p.name >> p.values >> self_save >> use;
	Stats stats;
	if (in.fail() || p.name.size() > 140 || p.name.find_first_not_of("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_") != std::string::npos || !parse(p.values, stats) || slot < -1 || slot >= PRESETS)
		return "err|Pedido inválido.";
	for (int32 i = 0; slot < 0 && i < PRESETS; ++i)
		if (!read_preset(sd, i, old))
			slot = i;
	if (slot < 0)
		return "err|Limite de " + std::to_string(PRESETS) + " presets. Exclua um para salvar outro.";
	p.self_save = self_save != 0;
	write_preset(sd, slot, p);
	if (use != 0)
		use_preset(sd, slot);
	return presets(sd);
}

// ---------------------------------------------------------------- pontos

void write_stats(map_session_data& sd, const Stats& want) {
	for (int32 i = 0; i < PARAM_MAX; ++i)
		pc_setstat(&sd, sp_of(i), want[i]);
}
void send_stats(map_session_data& sd) {
	for (int32 i = 0; i < PARAM_MAX; ++i) {
#ifndef RENEWAL
		if (i >= PARAM_POW)
			break;
#endif
		clif_updatestatus(sd, static_cast<_sp>(sp_of(i)));
		clif_updatestatus(sd, static_cast<_sp>(i < PARAM_POW ? SP_USTR + i : SP_UPOW + i - PARAM_POW));
	}
	clif_updatestatus(sd, SP_STATUSPOINT);
#ifdef RENEWAL
	clif_updatestatus(sd, SP_TRAITPOINT);
#endif
}

std::string set_stats(map_session_data& sd, const std::string& text, int32 slot) {
	Stats want;
	if (!parse(text, want))
		return "err|Pedido inválido.";
	int64 left[2] = { sd.status.status_point, sd.status.trait_point };
	for (int32 i = 0; i < PARAM_MAX; ++i) {
		const int32 now = pc_getstat(&sd, sp_of(i));
		if (want[i] == now)
			continue;
		if (want[i] < (i < PARAM_POW ? 1 : 0) || (want[i] > now && want[i] > pc_maxparameter(&sd, static_cast<e_params>(i))))
			return "err|Valor fora do limite do personagem.";
		left[i >= PARAM_POW] += cost(i, now) - cost(i, want[i]);
	}
	if (left[0] < 0)
		return "err|Faltam " + std::to_string(-left[0]) + " pontos de atributo.";
	if (left[1] < 0)
		return "err|Faltam " + std::to_string(-left[1]) + " pontos de talento.";
	write_stats(sd, want);
	sd.status.status_point = static_cast<uint32>(left[0]);
	sd.status.trait_point = static_cast<uint32>(left[1]);
	status_calc_pc(&sd, SCO_FORCE);
	send_stats(sd);
	if (sd.vars_ok) {
		s_preset p;
		if (slot >= 0) {
			if (read_preset(sd, slot, p))
				use_preset(sd, slot);
		} else if (const int32 last = last_preset(sd); read_preset(sd, last, p) && p.self_save) {
			p.values = text;
			write_preset(sd, last, p);
		}
	}
	return "ok|1";
}

std::string compare(map_session_data& sd, std::istringstream& in) {
	std::string text[2];
	in >> text[0] >> text[1];
	Stats mine, want[2];
	if (!parse(text[0], want[0]) || !parse(text[1], want[1]))
		return "err|Pedido inválido.";
	if (!sd.state.active || sd.prev == nullptr || status_isdead(sd))
		return "err|Espere o personagem estar vivo e no mapa.";
	for (int32 i = 0; i < PARAM_MAX; ++i) {
		mine[i] = pc_getstat(&sd, sp_of(i));
		const int32 top = std::max<int32>(mine[i], pc_maxparameter(&sd, static_cast<e_params>(i)));
		if (std::max(want[0][i], want[1][i]) > top || std::min(want[0][i], want[1][i]) < (i < PARAM_POW ? 1 : 0))
			return "err|Preset com valor fora do limite do personagem.";
	}
	// Menos VIT ou INT baixa o máximo e cortaria o HP e o SP atuais: guarda e devolve.
	const uint32 hp = sd.battle_status.hp, sp = sd.battle_status.sp, ap = sd.battle_status.ap;
	std::string out[2];
	attributes_quiet(true);
	for (int32 i = 0; i < 2; ++i) {
		write_stats(sd, want[i]);
		status_calc_pc(&sd, SCO_FORCE);
		out[i] = attributes_snapshot(sd);
	}
	write_stats(sd, mine);
	status_calc_pc(&sd, SCO_FORCE);
	attributes_quiet(false);
	sd.battle_status.hp = std::min(hp, sd.battle_status.max_hp);
	sd.battle_status.sp = std::min(sp, sd.battle_status.max_sp);
	sd.battle_status.ap = std::min(ap, sd.battle_status.max_ap);
	send_stats(sd);
	clif_updatestatus(sd, SP_HP);
	clif_updatestatus(sd, SP_SP);
#ifdef RENEWAL
	clif_updatestatus(sd, SP_AP);
#endif
	return "ok|[" + out[0] + "," + out[1] + "]";
}

// ---------------------------------------------------------------- buffs

std::string buff_row(int32 type, const s_status_change_db& db) { return "[" + std::to_string(type) + "," + std::to_string(db.icon) + "," + std::to_string(db.skill_id); }

/// Buff com tempo e ícone, que pode ser tirado sem quebrar nada. Efeito ruim não entra: isto não é cura.
bool removable(const s_status_change_db& db, const status_change_entry& sce) {
	return sce.timer != INVALID_TIMER && db.icon != EFST_BLANK && !db.flag[SCF_DEBUFF] && !db.flag[SCF_NOFORCEDEND];
}

std::string buffs(map_session_data& sd) {
	std::string on, off;
	for (const auto& it : sd.sc)
		if (const std::shared_ptr<s_status_change_db> db = status_db.find(it.first); db != nullptr && removable(*db, it.second))
			on += (on.empty() ? "" : ",") + buff_row(it.first, *db) + (db->flag[SCF_NOCLEARBUFF] || db->skill_id == 0 ? ",1]" : ",0]");
	if (const auto block = g_blocks.find(sd.status.char_id); block != g_blocks.end() && DIFF_TICK(block->second.until, gettick()) > 0)
		for (const int32 type : block->second.types)
			if (const std::shared_ptr<s_status_change_db> db = status_db.find(type); db != nullptr)
				off += (off.empty() ? "" : ",") + buff_row(type, *db) + "]";
	return "ok|{\"on\":[" + on + "],\"off\":[" + off + "]}";
}

std::string drop_buffs(map_session_data& sd, std::istringstream& in) {
	int32 block = 0;
	std::string list;
	in >> block >> list;
	if (in.fail() || list.find_first_not_of("0123456789,") != std::string::npos)
		return "err|Pedido inválido.";
	std::istringstream types(list);
	for (std::string part; std::getline(types, part, ',');) {
		const sc_type type = static_cast<sc_type>(std::atoi(part.c_str()));
		const std::shared_ptr<s_status_change_db> db = status_db.find(type);
		const status_change_entry* sce = db != nullptr ? sd.sc.getSCE(type) : nullptr;
		if (sce == nullptr || !removable(*db, *sce))
			continue;
		if (block != 0) {  // antes de tirar: nada o refaz no meio do caminho
			s_block& mine = g_blocks[sd.status.char_id];
			if (DIFF_TICK(mine.until, gettick()) <= 0)
				mine.types.clear();
			mine.types.insert(type);
			mine.until = gettick() + BLOCK_MS;
		}
		status_change_end(&sd, type);
	}
	return buffs(sd);
}

/// Quanto um efeito ativo muda no personagem: calcula sem ele e com ele. O efeito só sai da lista durante a conta; tempo e valores voltam iguais.
std::string effect(map_session_data& sd, std::istringstream& in) {
	int32 icon = 0;
	in >> icon;
	if (in.fail() || icon <= EFST_BLANK)
		return "err|Pedido inválido.";
	if (!sd.state.active || sd.prev == nullptr || status_isdead(sd))
		return "err|Espere o personagem estar vivo e no mapa.";
	std::vector<std::pair<sc_type, status_change_entry>> mine;   // mais de um efeito pode ter o mesmo ícone
	std::shared_ptr<s_status_change_db> info;
	for (const auto& it : sd.sc)
		if (const std::shared_ptr<s_status_change_db> db = status_db.find(it.first); db != nullptr && db->icon == icon) {
			mine.emplace_back(it.first, it.second);
			if (info == nullptr || (info->skill_id == 0 && db->skill_id != 0))
				info = db;
		}
	if (mine.empty())
		return "err|Esse efeito já acabou.";
	const uint32 hp = sd.battle_status.hp, sp = sd.battle_status.sp, ap = sd.battle_status.ap;
	std::string shot[2], stats[2];
	int32 speed[2] = {};
	attributes_quiet(true);
	for (int32 i = 0; i < 2; ++i) {
		for (const auto& [type, entry] : mine) {
			if (i == 0)
				sd.sc.deleteSCE(type);
			else
				*sd.sc.createSCE(type) = entry;
		}
		status_calc_pc(&sd, SCO_FORCE);
		shot[i] = attributes_snapshot(sd);
		speed[i] = sd.battle_status.speed;
		const status_data& st = sd.battle_status;
		for (const int32 v : { st.str, st.agi, st.vit, st.int_, st.dex, st.luk, st.pow, st.sta, st.wis, st.spl, st.con, st.crt })
			stats[i] += (stats[i].empty() ? "" : ",") + std::to_string(v);
	}
	attributes_quiet(false);
	sd.battle_status.hp = std::min(hp, sd.battle_status.max_hp);
	sd.battle_status.sp = std::min(sp, sd.battle_status.max_sp);
	sd.battle_status.ap = std::min(ap, sd.battle_status.max_ap);
	clif_updatestatus(sd, SP_HP);
	clif_updatestatus(sd, SP_SP);
#ifdef RENEWAL
	clif_updatestatus(sd, SP_AP);
#endif
	const uint16 skill = info->skill_id;
	int32 lv = 0;
	for (const auto& [type, entry] : mine)   // val1 é o nível só quando o efeito vem de uma habilidade
		if (const std::shared_ptr<s_status_change_db> db = status_db.find(type); skill != 0 && db->skill_id == skill && entry.val1 > 0 && entry.val1 <= skill_get_max(skill))
			lv = entry.val1;
	return "ok|{\"skill\":" + std::to_string(skill) + ",\"lv\":" + std::to_string(lv) + ",\"deb\":" + (info->flag[SCF_DEBUFF] ? "1" : "0") + ",\"speed\":[" + std::to_string(speed[0]) + "," + std::to_string(speed[1])
		+ "],\"st\":[[" + stats[0] + "],[" + stats[1] + "]],\"s\":[" + shot[0] + "," + shot[1] + "]}";
}

// ---------------------------------------------------------------- tempos

std::string casts(map_session_data& sd) {
	// Foresight perde uma carga a cada conta de conjuração: devolve no fim.
	status_change_entry* memorize = sd.sc.getSCE(SC_MEMORIZE);
	const int32 charges = memorize != nullptr ? memorize->val2 : 0;
	if (memorize != nullptr)
		memorize->val2 = 100000;
	std::string out;
	for (const s_skill& skill : sd.status.skill) {
		const uint16 id = skill.id, lv = skill.lv;
		if (id == 0 || lv == 0 || skill_get_inf(id) == INF_PASSIVE_SKILL)
			continue;
		int32 var = std::max(0, skill_get_cast(id, lv)), fixed = 0, fixed_now = 0;
#ifdef RENEWAL_CAST
		const int32 total = var;
		fixed = skill_get_fixed_cast(id, lv);
		const int32 now = skill_vfcastfix(&sd, total, id, lv);
		const int32 extra = sd.bonus.add_varcast;
		sd.bonus.add_varcast = 0;
		if (fixed < 0) {  // habilidade sem conjuração fixa própria: uma parte do tempo é fixa
			fixed = total * battle_config.default_fixed_castrate / 100;
			var = total - fixed;
			fixed_now = fixed > 0 ? std::min(now, fixed) : 0;
		} else
			fixed_now = std::min(now, skill_vfcastfix(&sd, 0, id, lv));
		sd.bonus.add_varcast = extra;
#else
		const int32 now = skill_castfix_sc(&sd, skill_castfix(&sd, id, lv), skill_get_castnodex(id));
#endif
		const int32 delay = std::max(0, skill_get_delay(id, lv)), cool = skill_get_cooldown(id, lv);
		if (var + fixed + delay + cool <= 0)
			continue;
		out += out.empty() ? "[" : ",[";
		bool first = true;
		for (const int32 x : { static_cast<int32>(id), static_cast<int32>(lv), var, now - fixed_now, fixed, fixed_now, delay, skill_delayfix(&sd, id, lv), cool, pc_get_skillcooldown(&sd, id, lv) }) {
			out += (first ? "" : ",") + std::to_string(x);
			first = false;
		}
		out += "]";
	}
	if (memorize != nullptr)
		memorize->val2 = charges;
	return "ok|[" + out + "]";
}

}  // namespace

bool buff_blocked(const map_session_data& sd, int32 type) {
	if (g_blocks.empty())
		return false;
	const auto mine = g_blocks.find(sd.status.char_id);
	if (mine == g_blocks.end())
		return false;
	if (DIFF_TICK(mine->second.until, gettick()) <= 0) {
		g_blocks.erase(mine);
		return false;
	}
	return mine->second.types.count(type) > 0;
}

std::string attributes_edit(map_session_data& sd, const std::string& verb, std::istringstream& in) {
	std::string arg;
	if (verb == "set") {
		int32 slot = -1;
		in >> arg;
		if (!(in >> slot))
			slot = -1;
		return set_stats(sd, arg, slot);
	}
	if (verb == "compare")
		return compare(sd, in);
	if (verb == "buffs")
		return buffs(sd);
	if (verb == "efeito")
		return effect(sd, in);
	if (verb == "bdrop")
		return drop_buffs(sd, in);
	if (verb == "bfree") {
		g_blocks.erase(sd.status.char_id);
		return buffs(sd);
	}
	if (verb == "keep") {
		if (const auto mine = g_blocks.find(sd.status.char_id); mine != g_blocks.end() && DIFF_TICK(mine->second.until, gettick()) > 0)
			mine->second.until = gettick() + BLOCK_MS;
		return "ok|1";
	}
	if (verb == "casts")
		return casts(sd);
	if (verb != "presets" && verb != "psave" && verb != "pdel")
		return "";
	if (!sd.vars_ok)
		return "err|Personagem ainda carregando.";
	if (verb == "psave")
		return save_preset(sd, in);
	if (verb == "pdel") {
		int32 slot = -1;
		in >> slot;
		if (in.fail() || slot < 0 || slot >= PRESETS)
			return "err|Pedido inválido.";
		pc_setregistry_str(&sd, preset_reg(slot), "");
		if (last_preset(sd) == slot)
			use_preset(sd, -1);
	}
	return presets(sd);
}

}  // namespace midgard
