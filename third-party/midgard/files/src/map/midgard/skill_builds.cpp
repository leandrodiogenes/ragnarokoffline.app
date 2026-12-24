// Midgard -- builds de habilidade e respec parcial (épico 43). Ver skill_builds.hpp.

#include "skill_builds.hpp"

#include <algorithm>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <map>
#include <sstream>
#include <string>
#include <unordered_map>
#include <vector>

#include <dirent.h>
#include <sys/stat.h>
#include <unistd.h>

#include <common/showmsg.hpp>
#include <common/sql.hpp>
#include <common/timer.hpp>

#include "../clif.hpp"
#include "../homunculus.hpp"
#include "../map.hpp"
#include "../pc.hpp"
#include "../population_engine.hpp"
#include "../script.hpp"
#include "../skill.hpp"
#include "../status.hpp"
#include "alquimia.hpp"
#include "grupo.hpp"
#include "midgard.hpp"
#include "observatory.hpp"

namespace midgard {

namespace {

constexpr const char* MODULE = "skillbuild";
constexpr const char* INBOX_DIR = "/tmp/skillbuilds";
constexpr size_t K_BUF = 12000, K_NAME = 120, K_TAGS = 200, K_NOTE = 2400, K_TARGET = 2400, K_STEPS = 4800;
constexpr int32 K_BUILDS = 80;

std::unordered_map<uint32, std::string> g_buf;  // char_id -> texto em partes (begin/part)
bool g_timer = false;

bool run(const std::string& sql) {
	if (SQL_ERROR != Sql_QueryStr(mmysql_handle, sql.c_str()))
		return true;
	Sql_ShowDebug(mmysql_handle);
	return false;
}

/// Só caracteres permitidos (nada de aspas ou espaço: vai direto no SQL e no JSON). "~" sozinho = vazio.
bool only(const std::string& s, size_t max, const char* extra, bool alnum) {
	if (s.empty() || s.size() > max)
		return false;
	if (s == "~")
		return true;
	for (const char c : s) {
		const bool letter = (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z');
		const bool digit = c >= '0' && c <= '9';
		if (!(digit || (alnum && letter) || std::strchr(extra, c) != nullptr) || c == '\0')
			return false;
	}
	return true;
}
bool b64(const std::string& s, size_t max) { return only(s, max, "_-", true); }
bool target_ok(const std::string& s) { return only(s, K_TARGET, ":,", false); }
bool steps_ok(const std::string& s) { return only(s, K_STEPS, ":,/r", false); }
bool num(const std::string& s) { return !s.empty() && s.size() <= 10 && s.find_first_not_of("0123456789") == std::string::npos; }

int64 active_reg() { return reference_uid(add_str("MG_SKBA"), 0); }

int32 count_builds(uint32 account) {
	if (!run("SELECT COUNT(*) FROM `midgard_skill_build` WHERE `account_id` = " + std::to_string(account)))
		return K_BUILDS;
	int32 n = 0;
	if (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		char* d = nullptr;
		Sql_GetData(mmysql_handle, 0, &d, nullptr);
		n = d != nullptr ? std::atoi(d) : 0;
	}
	Sql_FreeResult(mmysql_handle);
	return n;
}

/// Grava (id 0 = nova). Devolve o id, ou 0 com `err` preenchido.
uint32 put(uint32 account, uint32 id, const std::string& line, const char* author, std::string& err) {
	std::istringstream in(line);
	std::string job, autoflag, name, tags, note, target, steps, extra;
	in >> job >> autoflag >> name >> tags >> note >> target >> steps;
	if ((in >> extra) || !num(job) || (autoflag != "0" && autoflag != "1") || !b64(name, K_NAME) || name == "~" || !b64(tags, K_TAGS) || !b64(note, K_NOTE)
		|| !target_ok(target) || !steps_ok(steps)) {
		err = "Build inválida.";
		return 0;
	}
	const std::string acc = std::to_string(account);
	if (id == 0) {
		if (count_builds(account) >= K_BUILDS) {
			err = "Limite de builds da conta atingido.";
			return 0;
		}
		if (!run("INSERT INTO `midgard_skill_build` (`account_id`, `job`, `author`, `auto`, `name`, `tags`, `note`, `target`, `steps`, `created_at`, `updated_at`) VALUES ("
				+ acc + "," + job + ",'" + author + "'," + autoflag + ",'" + name + "','" + tags + "','" + note + "','" + target + "','" + steps
				+ "',UTC_TIMESTAMP(),UTC_TIMESTAMP())")) {
			err = "Não consegui gravar; veja o log do servidor.";
			return 0;
		}
		return static_cast<uint32>(Sql_LastInsertId(mmysql_handle));
	}
	if (!run("UPDATE `midgard_skill_build` SET `job` = " + job + ", `auto` = " + autoflag + ", `name` = '" + name + "', `tags` = '" + tags + "', `note` = '" + note
			+ "', `target` = '" + target + "', `steps` = '" + steps + "', `updated_at` = UTC_TIMESTAMP() WHERE `id` = " + std::to_string(id) + " AND `account_id` = " + acc)) {
		err = "Não consegui gravar; veja o log do servidor.";
		return 0;
	}
	if (Sql_NumRowsAffected(mmysql_handle) == 0 && run("SELECT 1 FROM `midgard_skill_build` WHERE `id` = " + std::to_string(id) + " AND `account_id` = " + acc)) {
		const bool found = SQL_SUCCESS == Sql_NextRow(mmysql_handle);
		Sql_FreeResult(mmysql_handle);
		if (!found) {
			err = "Build não encontrada.";
			return 0;
		}
	}
	return id;
}

bool del(uint32 account, uint32 id) {
	return run("DELETE FROM `midgard_skill_build` WHERE `id` = " + std::to_string(id) + " AND `account_id` = " + std::to_string(account))
		&& Sql_NumRowsAffected(mmysql_handle) > 0;
}

std::string list(map_session_data& sd) {
	if (!run("SELECT `id`, `job`, `author`, `auto`, DATE_FORMAT(`updated_at`, '%Y-%m-%d %H:%i:%s'), `name`, `tags`, `note`, `target`, `steps`"
			" FROM `midgard_skill_build` WHERE `account_id` = " + std::to_string(conta_de(sd)) + " ORDER BY `updated_at` DESC"))
		return "err|Não consegui ler as builds.";
	std::string out;
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		std::string row;
		for (int32 c = 0; c < 10; ++c) {
			char* d = nullptr;
			Sql_GetData(mmysql_handle, c, &d, nullptr);
			const std::string v = d != nullptr ? d : "";
			const bool number = c == 0 || c == 1 || c == 3;
			row += (c ? "," : "") + (number ? (v.empty() ? std::string("0") : v) : "\"" + v + "\"");
		}
		out += (out.empty() ? "[" : ",[") + row + "]";
	}
	Sql_FreeResult(mmysql_handle);
	return "ok|{\"active\":" + std::to_string(pc_readregistry(&sd, active_reg())) + ",\"b\":[" + out + "]}";
}

void notify_account(uint32 account) {
	s_mapiterator* it = mapit_getallusers();
	for (map_session_data* pl = (map_session_data*)mapit_first(it); mapit_exists(it); pl = (map_session_data*)mapit_next(it))
		if (pl != nullptr && conta_de(*pl) == account && pl->fd > 0 && !population_engine_is_population_pc(pl->id))
			clif_displaymessage(pl->fd, "@@event skillb changed");
	mapit_free(it);
}

// ---------------------------------------------------------------- aplicar (respec parcial grátis)

bool removable(uint16 id) {
	if (id == NV_BASIC || id == NV_TRICKDEAD)
		return false;
	return !skill_get_inf2(id, INF2_ISQUEST) && !skill_get_inf2(id, INF2_ISWEDDING) && !skill_get_inf2(id, INF2_ISSPIRIT);
}
std::string skill_label(uint16 id) {
	const char* n = skill_get_desc(id);
	return n != nullptr && *n ? std::string(n) : std::to_string(id);
}

/// Tira montaria/falcão/lobo/carrinho que a skill zerada dava (o mesmo que o pc_resetskill faz).
void drop_options(map_session_data& sd, const std::vector<uint16>& zeroed) {
	auto has = [&](uint16 id) { return std::find(zeroed.begin(), zeroed.end(), id) != zeroed.end(); };
	int32 o = sd.sc.option;
	if ((o & OPTION_RIDING) && has(KN_RIDING)) o &= ~OPTION_RIDING;
	if ((o & OPTION_FALCON) && has(HT_FALCON)) o &= ~OPTION_FALCON;
	if ((o & OPTION_DRAGON) && has(RK_DRAGONTRAINING)) o &= ~OPTION_DRAGON;
	if ((o & OPTION_WUG) && has(RA_WUGMASTERY)) o &= ~OPTION_WUG;
	if ((o & OPTION_WUGRIDER) && has(RA_WUGRIDER)) o &= ~OPTION_WUGRIDER;
	if (o != sd.sc.option)
		pc_setoption(&sd, o);
	if (has(AM_CALLHOMUN) && hom_is_active(sd.hd))
		hom_vaporize(&sd, HOM_ST_ACTIVE);
}

void resend(map_session_data& sd) {
	pc_calc_skilltree(&sd);
	clif_skillinfoblock(sd);
	clif_updatestatus(sd, SP_SKILLPOINT);
	status_calc_pc(&sd, SCO_FORCE);
}

std::string apply_plan(map_session_data& sd, const std::string& plan) {
	std::map<uint16, int32> want;  // skill -> nível final
	std::istringstream in(plan);
	std::string pair;
	while (std::getline(in, pair, ',')) {
		const size_t c = pair.find(':');
		if (c == std::string::npos || !num(pair.substr(0, c)) || !num(pair.substr(c + 1)))
			return "err|Plano inválido.";
		if (alquimia_livre(static_cast<uint16>(std::atoi(pair.substr(0, c).c_str()))))
			continue;  // Twilight vem de graça com a Pharmacy (#893): build antiga pode trazer
		want[static_cast<uint16>(std::atoi(pair.substr(0, c).c_str()))] = std::atoi(pair.substr(c + 1).c_str());
	}
	if (want.empty() || want.size() > 400)
		return "err|Plano vazio.";

	auto lv_now = [&](uint16 id) -> int32 {
		const uint16 idx = skill_get_index(id);
		return idx ? sd.status.skill[idx].lv : 0;
	};
	auto lv_final = [&](uint16 id) -> int32 {
		const auto w = want.find(id);
		return w != want.end() ? w->second : lv_now(id);
	};

	int32 up = 0, down = 0;
	for (const auto& [id, lv] : want) {
		const uint16 idx = skill_get_index(id);
		if (!idx || lv < 0)
			return "err|Habilidade desconhecida (" + std::to_string(id) + ").";
		const s_skill& s = sd.status.skill[idx];
		if (lv < s.lv) {
			if (s.flag != SKILL_FLAG_PERMANENT || !removable(id))
				return "err|" + skill_label(id) + " não pode perder pontos.";
			down += s.lv - lv;
		} else if (lv > s.lv) {
			if (lv > skill_tree_get_max(id, sd.status.class_))
				return "err|" + skill_label(id) + " não chega ao nível " + std::to_string(lv) + " nesta classe.";
			up += lv - s.lv;
		}
	}
	if (up - down > static_cast<int32>(sd.status.skill_point))
		return "err|Faltam " + std::to_string(up - down - sd.status.skill_point) + " pontos de habilidade.";

	// Estado final: toda skill aprendida continua com os pré-requisitos dela.
	for (uint16 idx = 1; idx < MAX_SKILL; ++idx) {
		const s_skill& s = sd.status.skill[idx];
		if (s.id == 0 || s.flag != SKILL_FLAG_PERMANENT || lv_final(s.id) <= 0)
			continue;
		std::shared_ptr<s_skill_tree_entry> entry = skill_tree_db.get_skill_data(sd.status.class_, s.id);
		if (entry == nullptr)
			continue;
		for (const auto& [need, nlv] : entry->need)
			if (lv_final(need) < nlv)
				return "err|" + skill_label(s.id) + " precisa de " + skill_label(need) + " Nv. " + std::to_string(nlv) + ".";
	}

	// Foto para voltar atrás.
	std::vector<s_skill> snap(sd.status.skill, sd.status.skill + MAX_SKILL);
	const uint32 snap_pts = sd.status.skill_point;

	std::vector<uint16> zeroed;
	for (const auto& [id, lv] : want) {
		s_skill& s = sd.status.skill[skill_get_index(id)];
		if (lv < s.lv) {
			sd.status.skill_point += s.lv - lv;
			s.lv = static_cast<uint8>(lv);
			if (lv == 0)
				zeroed.push_back(id);
		}
	}
	pc_calc_skilltree(&sd);

	// Sobe pelo caminho normal do rAthena, em passadas, até não andar mais (pré-requisito antes de quem pede).
	for (int32 pass = 0; pass < 64; ++pass) {
		bool moved = false, missing = false;
		for (const auto& [id, lv] : want) {
			const uint16 idx = skill_get_index(id);
			while (sd.status.skill[idx].lv < lv) {
				const uint8 before = sd.status.skill[idx].lv;
				pc_skillup(&sd, id);
				if (sd.status.skill[idx].lv == before)
					break;
				moved = true;
			}
			if (sd.status.skill[idx].lv < lv)
				missing = true;
		}
		if (!missing)
			break;
		pc_calc_skilltree(&sd);
		if (!moved) {
			uint16 stuck = 0;
			for (const auto& [id, lv] : want)
				if (sd.status.skill[skill_get_index(id)].lv < lv) {
					stuck = id;
					break;
				}
			std::copy(snap.begin(), snap.end(), sd.status.skill);
			sd.status.skill_point = snap_pts;
			resend(sd);
			return "err|Não deu para subir " + skill_label(stuck)
				+ " (nível de classe, pontos da classe anterior ou pré-requisito do servidor). Nada mudou.";
		}
	}

	if (!zeroed.empty())
		drop_options(sd, zeroed);
	resend(sd);

	s_event e;
	e.operation_id = new_operation_id(MODULE, sd.status.char_id);
	e.event_type = "skillbuild.apply";
	e.source = MODULE;
	fill_actor(e, &sd);
	e.payload = "{\"plan\":\"" + plan + "\",\"up\":" + std::to_string(up) + ",\"down\":" + std::to_string(down) + "}";
	value_save(&sd, std::move(e));
	return "ok|{\"up\":" + std::to_string(up) + ",\"down\":" + std::to_string(down) + ",\"pts\":" + std::to_string(sd.status.skill_point) + "}";
}

// ---------------------------------------------------------------- caixa de entrada do Claude

std::string inbox_line(const std::string& line) {
	std::istringstream in(line);
	std::string verb, account, id;
	in >> verb >> account >> id;
	if (!num(account) || !num(id))
		return "err pedido inválido";
	const uint32 acc = static_cast<uint32>(std::strtoul(account.c_str(), nullptr, 10)), bid = static_cast<uint32>(std::strtoul(id.c_str(), nullptr, 10));
	if (verb == "del") {
		if (!del(acc, bid))
			return "err build não encontrada";
		notify_account(acc);
		return "ok " + id;
	}
	if (verb == "put") {
		std::string rest;
		std::getline(in, rest);
		std::string err;
		const uint32 out = put(acc, bid, rest, "claude", err);
		if (out == 0)
			return "err " + err;
		notify_account(acc);
		return "ok " + std::to_string(out);
	}
	return "err verbo desconhecido";
}

TIMER_FUNC(inbox_timer) {
	skill_builds_inbox();
	return 0;
}

}  // namespace

void skill_builds_inbox() {
	if (!ready())
		return;
	DIR* dir = opendir(INBOX_DIR);
	if (dir == nullptr)
		return;
	std::vector<std::string> files;
	while (dirent* e = readdir(dir)) {
		const std::string n = e->d_name;
		if (n.size() > 4 && n.compare(n.size() - 4, 4, ".txt") == 0)
			files.push_back(n);
	}
	closedir(dir);
	std::sort(files.begin(), files.end());
	for (const std::string& n : files) {
		const std::string path = std::string(INBOX_DIR) + "/" + n;
		std::ifstream f(path);
		std::string line, res;
		while (std::getline(f, line))
			if (!line.empty() && line.size() < K_BUF)
				res += inbox_line(line) + "\n";
		f.close();
		std::remove(path.c_str());
		std::ofstream(path.substr(0, path.size() - 4) + ".res") << res;
		ShowInfo("Midgard skillbuild: caixa de entrada %s -> %s", n.c_str(), res.c_str());
	}
}

void skill_builds_init() {
	if (!g_timer) {
		add_timer_func_list(inbox_timer, "skillbuild_inbox_timer");
		add_timer_interval(gettick() + 3000, inbox_timer, 0, 0, 3000);
		g_timer = true;
	}
	mkdir(INBOX_DIR, 0777);
}

int32 skill_builds_ui(int32 fd, map_session_data* sd, const char* message) {
	if (sd == nullptr || message == nullptr)
		return -1;
	std::istringstream in(message);
	std::string req, verb;
	in >> req >> verb;
	if (req.empty() || req.size() > 15 || req.find_first_not_of("0123456789") != std::string::npos)
		return -1;
	std::string out = "err|Pedido desconhecido.";
	const uint32 account = conta_de(*sd);
	std::string a1, a2;
	in >> a1 >> a2;
	const uint32 id = num(a1) ? static_cast<uint32>(std::strtoul(a1.c_str(), nullptr, 10)) : 0;
	if (!ready() || population_engine_is_population_pc(sd->id))
		out = "err|Builds indisponíveis agora.";
	else if (verb == "list")
		out = list(*sd);
	else if (verb == "begin") {
		g_buf[sd->status.char_id].clear();
		out = "ok|1";
	} else if (verb == "part") {
		std::string& b = g_buf[sd->status.char_id];
		const std::string text = std::string(message).substr(std::min(std::strlen(message), std::string(message).find(" part ") + 6));
		if (b.size() + text.size() > K_BUF)
			out = "err|Texto grande demais.";
		else {
			b += text;
			out = "ok|1";
		}
	} else if (verb == "save") {
		std::string err, line = g_buf[sd->status.char_id];
		std::replace(line.begin(), line.end(), '.', ' ');  // o client separa os campos com "." (o chat corta espaço no fim de cada parte)
		const uint32 saved = put(account, id, line, "voce", err);
		g_buf.erase(sd->status.char_id);
		out = saved ? "ok|" + std::to_string(saved) : "err|" + err;
	} else if (verb == "clone") {
		if (!b64(a2, K_NAME) || a2 == "~")
			out = "err|Nome inválido.";
		else if (count_builds(account) >= K_BUILDS)
			out = "err|Limite de builds da conta atingido.";
		else if (run("INSERT INTO `midgard_skill_build` (`account_id`, `job`, `author`, `auto`, `name`, `tags`, `note`, `target`, `steps`, `created_at`, `updated_at`)"
				" SELECT `account_id`, `job`, 'voce', 0, '" + a2 + "', `tags`, `note`, `target`, `steps`, UTC_TIMESTAMP(), UTC_TIMESTAMP() FROM `midgard_skill_build`"
				" WHERE `id` = " + std::to_string(id) + " AND `account_id` = " + std::to_string(account)) && Sql_NumRowsAffected(mmysql_handle) > 0)
			out = "ok|" + std::to_string(Sql_LastInsertId(mmysql_handle));
		else
			out = "err|Build não encontrada.";
	} else if (verb == "rename" || verb == "auto") {
		const bool ren = verb == "rename";
		if (ren ? (!b64(a2, K_NAME) || a2 == "~") : (a2 != "0" && a2 != "1"))
			out = "err|Valor inválido.";
		else if (run("UPDATE `midgard_skill_build` SET " + std::string(ren ? "`name` = '" + a2 + "', `updated_at` = UTC_TIMESTAMP()" : "`auto` = " + a2)
				+ " WHERE `id` = " + std::to_string(id) + " AND `account_id` = " + std::to_string(account)))
			out = "ok|1";
		else
			out = "err|Não consegui gravar.";
	} else if (verb == "active") {
		pc_setregistry(sd, active_reg(), id);
		out = "ok|1";
	} else if (verb == "del")
		out = del(account, id) ? "ok|1" : "err|Build não encontrada.";
	else if (verb == "apply") {
		out = apply_plan(*sd, g_buf[sd->status.char_id]);
		g_buf.erase(sd->status.char_id);
	}
	ui_reply(fd, req.c_str(), out);
	return 0;
}

}  // namespace midgard
