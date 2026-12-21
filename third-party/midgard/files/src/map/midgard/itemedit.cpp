// Editor de itens no jogo, fase 1 (épico 61, #928). Protocolo e regras: itemedit.hpp.
#include "itemedit.hpp"

#include <algorithm>
#include <array>
#include <cctype>
#include <memory>
#include <cstdlib>
#include <cstring>
#include <map>
#include <sstream>
#include <string>
#include <unordered_map>
#include <vector>

#include <common/showmsg.hpp>
#include <common/sql.hpp>

#include "../clif.hpp"
#include "../itemdb.hpp"
#include "../map.hpp"
#include "../pc.hpp"
#include "../population_engine.hpp"
#include "midgard.hpp"
#include "observatory.hpp"

namespace midgard {
namespace {

constexpr int32 GM_LEVEL = 99;
constexpr size_t NF = 6;
constexpr const char* KEYS[NF] = { "n", "d", "i", "a", "c", "w" };
constexpr size_t MAX_LEN[NF] = { 600, 30000, 400, 400, 8, 8 };   // texto codificado (encodeURIComponent)
constexpr int32 HIST_MAX = 50;

struct s_row {
	std::array<bool, NF> has{};
	std::array<std::string, NF> v;
	uint32 versao = 0;
	std::string at, por;
	bool empty() const { for (bool h : has) if (h) return false; return true; }
};

std::map<uint32, s_row> g_rows;                 // estado atual de cada item editado (inclusive os que voltaram ao original)
std::unordered_map<uint32, uint32> g_look0;     // View original dos itens com View editado
uint32 g_versao = 0;

bool run(const std::string& sql) {
	if (SQL_ERROR != Sql_QueryStr(mmysql_handle, sql.c_str()))
		return true;
	Sql_ShowDebug(mmysql_handle);
	return false;
}
std::vector<std::vector<std::pair<bool, std::string>>> rows(const std::string& sql, int32 cols) {
	std::vector<std::vector<std::pair<bool, std::string>>> out;
	if (!run(sql))
		return out;
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		std::vector<std::pair<bool, std::string>> r(cols);
		for (int32 i = 0; i < cols; ++i) {
			char* d = nullptr;
			size_t len = 0;
			Sql_GetData(mmysql_handle, i, &d, &len);
			r[i] = d != nullptr ? std::make_pair(true, std::string(d, len)) : std::make_pair(false, std::string());
		}
		out.push_back(std::move(r));
	}
	Sql_FreeResult(mmysql_handle);
	return out;
}

/// Só o alfabeto do encodeURIComponent (sem '), com %XX bem formados.
bool safe(const std::string& s, size_t max) {
	if (s.size() > max)
		return false;
	for (size_t i = 0; i < s.size(); ++i) {
		const char c = s[i];
		if (c == '%') {
			if (i + 2 >= s.size() || !std::isxdigit(static_cast<unsigned char>(s[i + 1])) || !std::isxdigit(static_cast<unsigned char>(s[i + 2])))
				return false;
			i += 2;
			continue;
		}
		if (!((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || std::strchr("-_.!~*()", c) != nullptr))
			return false;
	}
	return true;
}
bool number(const std::string& s, int64 lo, int64 hi) {
	if (s.empty() || s.size() > 8 || s.find_first_not_of("0123456789") != std::string::npos)
		return false;
	const int64 v = std::atoll(s.c_str());
	return v >= lo && v <= hi;
}
/// Valor válido para o campo k? (c = ClassNum, w = View: números)
bool valid(size_t k, const std::string& s) {
	if (k == 4)
		return number(s, 0, 99999);
	if (k == 5)
		return number(s, 0, 65535);
	return safe(s, MAX_LEN[k]);
}
std::string pct(const std::string& s) {
	static const char* HEX = "0123456789ABCDEF";
	std::string o;
	for (unsigned char c : s)
		if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '-' || c == '_' || c == '.')
			o += static_cast<char>(c);
		else {
			o += '%';
			o += HEX[c >> 4];
			o += HEX[c & 15];
		}
	return o;
}
std::string jstr(const std::string& s) {
	std::string o = "\"";
	for (char c : s)
		o += (c == '"' || c == '\\' || static_cast<unsigned char>(c) < 32) ? ' ' : c;
	return o + "\"";
}
std::string sqlv(bool has, const std::string& v) { return has ? "'" + v + "'" : "NULL"; }

std::string fields_json(const s_row& r) {
	std::string o = "{";
	for (size_t k = 0; k < NF; ++k)
		if (r.has[k])
			o += (o.size() > 1 ? ",\"" : "\"") + std::string(KEYS[k]) + "\":" + (k >= 4 ? r.v[k] : "\"" + r.v[k] + "\"");
	return o + "}";
}

bool is_gm(map_session_data* sd) { return pc_get_group_level(sd) >= GM_LEVEL; }

// ---------------------------------------------------------------- aplicar ao vivo

/// Quem está vestindo o item recebe a aparência de novo (chapéu, capa, arma e escudo).
void refresh_wearers(uint32 nameid) {
	s_mapiterator* iter = mapit_geteachpc();
	for (auto* sd = reinterpret_cast<map_session_data*>(mapit_first(iter)); mapit_exists(iter); sd = reinterpret_cast<map_session_data*>(mapit_next(iter))) {
		if (sd == nullptr || !sd->state.active)
			continue;
		bool wears = false;
		for (int32 e = 0; e < EQI_MAX && !wears; ++e) {
			const int16 i = sd->equip_index[e];
			wears = i >= 0 && sd->inventory_data[i] != nullptr && sd->inventory_data[i]->nameid == nameid;
		}
		if (!wears)
			continue;
		pc_set_costume_view(sd);
		pc_equiplookall(sd);
	}
	mapit_free(iter);
}

/// Troca o View do item_data pelo editado (ou devolve o original). true se mudou alguma coisa.
bool apply_look(uint32 id, const s_row* r) {
	const std::shared_ptr<item_data> data = item_db.find(id);
	if (data == nullptr)
		return false;
	const uint32 before = data->look;
	const auto orig = g_look0.find(id);
	if (r != nullptr && r->has[5]) {
		if (orig == g_look0.end())
			g_look0[id] = data->look;
		data->look = static_cast<uint32>(std::atoi(r->v[5].c_str()));
	} else if (orig != g_look0.end()) {
		data->look = orig->second;
		g_look0.erase(orig);
	}
	return data->look != before;
}

void broadcast(uint32 id) {
	const std::string line = "@@event itemedit " + std::to_string(id) + " " + std::to_string(g_versao);
	s_mapiterator* iter = mapit_geteachpc();
	for (auto* sd = reinterpret_cast<map_session_data*>(mapit_first(iter)); mapit_exists(iter); sd = reinterpret_cast<map_session_data*>(mapit_next(iter)))
		if (sd != nullptr && sd->fd > 0 && !population_engine_is_population_pc(sd->id))
			clif_displaymessage(sd->fd, line.c_str());
	mapit_free(iter);
}

// ---------------------------------------------------------------- banco

s_row row_of(const std::vector<std::pair<bool, std::string>>& r, size_t first) {
	s_row out;
	for (size_t k = 0; k < NF; ++k) {
		out.has[k] = r[first + k].first;
		out.v[k] = r[first + k].second;
		if (out.has[k] && !valid(k, out.v[k]))   // nunca devolve ao client algo que não passaria na entrada
			out.has[k] = false, out.v[k].clear();
	}
	return out;
}

bool load() {
	g_rows.clear();
	g_versao = 0;
	for (const auto& r : rows("SELECT `item_id`, `n`, `d`, `i`, `a`, `c`, `w`, `versao`, DATE_FORMAT(`at`, '%Y-%m-%d %H:%i'), `por` FROM `midgard_itemedit_item`", 10)) {
		s_row row = row_of(r, 1);
		row.versao = static_cast<uint32>(std::strtoul(r[7].second.c_str(), nullptr, 10));
		row.at = r[8].second;
		row.por = safe(r[9].second, 80) ? r[9].second : "";
		g_versao = std::max(g_versao, row.versao);
		g_rows[static_cast<uint32>(std::strtoul(r[0].second.c_str(), nullptr, 10))] = std::move(row);
	}
	for (const auto& r : rows("SELECT MAX(`versao`) FROM `midgard_itemedit_hist`", 1))
		if (r[0].first)
			g_versao = std::max(g_versao, static_cast<uint32>(std::strtoul(r[0].second.c_str(), nullptr, 10)));
	return true;
}

/// Guarda o estado atual (ou "original", se o item nunca foi editado) no histórico.
bool snapshot(uint32 id) {
	const auto it = g_rows.find(id);
	const s_row empty;
	const s_row& r = it != g_rows.end() ? it->second : empty;
	std::string sql = "INSERT INTO `midgard_itemedit_hist` (`item_id`, `versao`, `n`, `d`, `i`, `a`, `c`, `w`, `por`, `at`) VALUES ("
		+ std::to_string(id) + "," + std::to_string(r.versao);
	for (size_t k = 0; k < NF; ++k)
		sql += "," + sqlv(r.has[k], r.v[k]);
	sql += ",'" + r.por + "'," + (r.at.empty() ? "UTC_TIMESTAMP()" : "'" + r.at + ":00'") + ")";
	if (!run(sql))
		return false;
	// histórico limitado por item
	return run("DELETE FROM `midgard_itemedit_hist` WHERE `item_id` = " + std::to_string(id) + " AND `hid` NOT IN (SELECT `hid` FROM (SELECT `hid` FROM"
		" `midgard_itemedit_hist` WHERE `item_id` = " + std::to_string(id) + " ORDER BY `hid` DESC LIMIT " + std::to_string(HIST_MAX) + ") AS t)");
}

/// Grava o estado novo do item, aplica e avisa os clients.
bool write(uint32 id, s_row row, map_session_data* sd) {
	row.versao = ++g_versao;
	row.por = sd != nullptr ? pct(sd->status.name) : "";
	std::string sql = "INSERT INTO `midgard_itemedit_item` (`item_id`, `n`, `d`, `i`, `a`, `c`, `w`, `versao`, `por`, `at`) VALUES (" + std::to_string(id);
	for (size_t k = 0; k < NF; ++k)
		sql += "," + sqlv(row.has[k], row.v[k]);
	sql += "," + std::to_string(row.versao) + ",'" + row.por + "',UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE `n` = VALUES(`n`), `d` = VALUES(`d`), `i` = VALUES(`i`),"
		" `a` = VALUES(`a`), `c` = VALUES(`c`), `w` = VALUES(`w`), `versao` = VALUES(`versao`), `por` = VALUES(`por`), `at` = VALUES(`at`)";
	if (!run(sql))
		return false;
	for (const auto& r : rows("SELECT DATE_FORMAT(UTC_TIMESTAMP(), '%Y-%m-%d %H:%i')", 1))
		row.at = r[0].second;
	g_rows[id] = row;
	if (apply_look(id, &g_rows[id]))
		refresh_wearers(id);
	broadcast(id);
	return true;
}

std::string ficha(uint32 id) {
	const std::shared_ptr<item_data> data = item_db.find(id);
	if (data == nullptr)
		return "err|Item " + std::to_string(id) + " não existe no servidor.";
	const auto it = g_rows.find(id);
	const auto orig = g_look0.find(id);
	int32 hist = 0;
	for (const auto& r : rows("SELECT COUNT(*) FROM `midgard_itemedit_hist` WHERE `item_id` = " + std::to_string(id), 1))
		hist = std::atoi(r[0].second.c_str());
	std::string o = "ok|{\"id\":" + std::to_string(id) + ",\"aegis\":" + jstr(data->name) + ",\"nome\":" + jstr(data->ename)
		+ ",\"tipo\":" + std::to_string(static_cast<int32>(data->type)) + ",\"sub\":" + std::to_string(data->subtype)
		+ ",\"loc\":" + std::to_string(data->equip) + ",\"look\":" + std::to_string(data->look)
		+ ",\"look0\":" + std::to_string(orig != g_look0.end() ? orig->second : data->look)
		+ ",\"ed\":" + (it != g_rows.end() ? fields_json(it->second) : "{}") + ",\"h\":" + std::to_string(hist)
		+ ",\"v\":" + std::to_string(it != g_rows.end() ? it->second.versao : 0);
	if (it != g_rows.end())
		o += ",\"at\":" + jstr(it->second.at) + ",\"por\":" + jstr(it->second.por);
	return o + "}";
}

std::string handle(map_session_data* sd, const std::string& verb, std::istringstream& in) {
	if (verb == "since") {
		uint32 since = 0;
		in >> since;
		std::string d;
		for (const auto& [id, r] : g_rows)
			if (r.versao > since)
				d += (d.empty() ? "[" : ",[") + std::to_string(id) + "," + fields_json(r) + "]";
		return "ok|{\"v\":" + std::to_string(g_versao) + ",\"gm\":" + (is_gm(sd) ? "1" : "0") + ",\"d\":[" + d + "]}";
	}
	if (!is_gm(sd))
		return "err|Só GM 99 usa o editor de itens.";
	if (verb == "list") {
		std::string d;
		for (const auto& [id, r] : g_rows)
			if (!r.empty()) {
				std::string ks;
				for (size_t k = 0; k < NF; ++k)
					if (r.has[k])
						ks += KEYS[k];
				d += (d.empty() ? "[" : ",[") + std::to_string(id) + "," + std::to_string(r.versao) + "," + jstr(r.at) + "," + jstr(r.por) + "," + jstr(ks) + "]";
			}
		return "ok|{\"d\":[" + d + "]}";
	}
	uint32 id = 0;
	if (!(in >> id) || id == 0)
		return "err|Item inválido.";
	if (verb == "get")
		return ficha(id);
	if (item_db.find(id) == nullptr)
		return "err|Item " + std::to_string(id) + " não existe no servidor.";
	if (verb == "hist") {
		std::string d;
		for (const auto& r : rows("SELECT `hid`, `versao`, DATE_FORMAT(`at`, '%Y-%m-%d %H:%i'), `por`, `n`, `d`, `i`, `a`, `c`, `w` FROM `midgard_itemedit_hist`"
				" WHERE `item_id` = " + std::to_string(id) + " ORDER BY `hid` DESC LIMIT " + std::to_string(HIST_MAX), 10)) {
			const s_row h = row_of(r, 4);
			d += (d.empty() ? "[" : ",[") + r[0].second + "," + r[1].second + "," + jstr(r[2].second) + "," + jstr(safe(r[3].second, 80) ? r[3].second : "")
				+ "," + fields_json(h) + "]";
		}
		return "ok|{\"d\":[" + d + "]}";
	}
	constexpr const char* FAIL = "err|Não consegui gravar; veja o log do servidor.";
	const auto cur = g_rows.find(id);
	s_row row = cur != g_rows.end() ? cur->second : s_row{};
	if (verb == "set") {
		std::string tok;
		bool any = false;
		while (in >> tok) {
			const bool clear = tok[0] == '-';
			const std::string key = clear ? tok.substr(1) : tok.substr(0, tok.find('='));
			size_t k = NF;
			for (size_t j = 0; j < NF; ++j)
				if (key == KEYS[j])
					k = j;
			if (k == NF || (!clear && tok.find('=') == std::string::npos))
				return "err|Campo desconhecido: " + jstr(key);
			if (clear) {
				row.has[k] = false;
				row.v[k].clear();
			} else {
				const std::string v = tok.substr(tok.find('=') + 1);
				if (!valid(k, v))
					return std::string("err|Valor inválido ou longo demais no campo ") + KEYS[k] + ".";
				row.has[k] = true;
				row.v[k] = v;
			}
			any = true;
		}
		if (!any)
			return "err|Nada para gravar.";
		bool same = cur != g_rows.end();
		for (size_t k = 0; same && k < NF; ++k)
			same = row.has[k] == cur->second.has[k] && row.v[k] == cur->second.v[k];
		if (same)
			return ficha(id);
		return snapshot(id) && write(id, row, sd) ? ficha(id) : FAIL;
	}
	if (verb == "undo") {
		const auto last = rows("SELECT `hid`, `versao`, DATE_FORMAT(`at`, '%Y-%m-%d %H:%i'), `por`, `n`, `d`, `i`, `a`, `c`, `w` FROM `midgard_itemedit_hist`"
			" WHERE `item_id` = " + std::to_string(id) + " ORDER BY `hid` DESC LIMIT 1", 10);
		if (last.empty())
			return "err|Nada para desfazer.";
		if (!run("DELETE FROM `midgard_itemedit_hist` WHERE `hid` = " + last[0][0].second))
			return FAIL;
		return write(id, row_of(last[0], 4), sd) ? ficha(id) : FAIL;
	}
	if (verb == "restore") {
		std::string hid;
		in >> hid;
		if (!number(hid, 1, 99999999))
			return "err|Versão inválida.";
		const auto h = rows("SELECT `hid`, `versao`, `at`, `por`, `n`, `d`, `i`, `a`, `c`, `w` FROM `midgard_itemedit_hist` WHERE `hid` = " + hid
			+ " AND `item_id` = " + std::to_string(id), 10);
		if (h.empty())
			return "err|Essa versão não está no histórico.";
		return snapshot(id) && write(id, row_of(h[0], 4), sd) ? ficha(id) : FAIL;
	}
	if (verb == "histdel") {   // #983: tira uma versão do histórico; a do original do jogo (sem campos) nunca sai
		std::string hid;
		in >> hid;
		if (!number(hid, 1, 99999999))
			return "err|Versão inválida.";
		const auto h = rows("SELECT `hid`, `versao`, `at`, `por`, `n`, `d`, `i`, `a`, `c`, `w` FROM `midgard_itemedit_hist` WHERE `hid` = " + hid
			+ " AND `item_id` = " + std::to_string(id), 10);
		if (h.empty())
			return "err|Essa versão não está no histórico.";
		if (row_of(h[0], 4).empty())
			return "err|A versão do original do jogo não pode ser excluída.";
		return run("DELETE FROM `midgard_itemedit_hist` WHERE `hid` = " + hid) ? ficha(id) : FAIL;
	}
	if (verb == "reset") {
		if (cur == g_rows.end() || cur->second.empty())
			return ficha(id);
		return snapshot(id) && write(id, s_row{}, sd) ? ficha(id) : FAIL;
	}
	return "err|Pedido desconhecido.";
}

}  // namespace

void itemedit_init() {
	g_look0.clear();
	if (!ready())
		return;
	load();
	int32 n = 0;
	for (const auto& [id, r] : g_rows)
		if (r.has[5] && apply_look(id, &r))
			++n;
	if (!g_rows.empty())
		ShowStatus("Midgard: editor de itens com %u item(ns) corrigido(s), %d View aplicado(s).\n", static_cast<uint32>(g_rows.size()), n);
}

void itemedit_final() {
	g_rows.clear();
	g_look0.clear();
}

void itemedit_reapply() {
	g_look0.clear();   // o item_db foi recriado com os originais
	for (const auto& [id, r] : g_rows)
		if (r.has[5] && apply_look(id, &r))
			refresh_wearers(id);
}

int32 itemedit_ui(int32 fd, map_session_data* sd, const char* message) {
	if (sd == nullptr || message == nullptr)
		return -1;
	std::istringstream in(message);
	std::string req, verb;
	in >> req >> verb;
	if (in.fail() || req.size() > 15 || req.find_first_not_of("0123456789") != std::string::npos)
		return -1;
	const std::string out = !ready() || population_engine_is_population_pc(sd->id) ? "err|Editor indisponível agora." : handle(sd, verb, in);
	ui_reply(fd, req.c_str(), out);
	return 0;
}

}  // namespace midgard
