// Midgard -- Ranking das dungeons próprias. Ver dungeon_rank.hpp.
#include "dungeon_rank.hpp"

#include <algorithm>
#include <array>
#include <cstdlib>
#include <ctime>
#include <map>
#include <sstream>

#include <common/showmsg.hpp>
#include <common/sql.hpp>

#include "../map.hpp"

namespace midgard {
namespace {

using t_linha = std::vector<std::string>;
bool roda(const std::string& q) {
	if (SQL_ERROR != Sql_QueryStr(mmysql_handle, q.c_str()))
		return true;
	Sql_ShowDebug(mmysql_handle);
	return false;
}
std::vector<t_linha> le(const std::string& q, size_t colunas) {
	std::vector<t_linha> out;
	if (!roda(q))
		return out;
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		t_linha l(colunas);
		for (size_t i = 0; i < colunas; ++i) {
			char* d = nullptr;
			Sql_GetData(mmysql_handle, i, &d, nullptr);
			l[i] = d != nullptr ? d : "";
		}
		out.push_back(std::move(l));
	}
	Sql_FreeResult(mmysql_handle);
	return out;
}
std::string aspas(const std::string& s) {   // nome de personagem: em SQL
	std::string b(s.size() * 2 + 1, '\0');
	b.resize(Sql_EscapeStringLen(mmysql_handle, b.data(), s.c_str(), s.size()));
	return "'" + b + "'";
}
std::string texto(const std::string& s) {   // em JSON
	std::string o;
	for (const char ch : s) {
		if (ch == '"' || ch == '\\')
			o += '\\';
		if (static_cast<unsigned char>(ch) >= 0x20)
			o += ch;
	}
	return "\"" + o + "\"";
}
std::string N(int64 v) { return std::to_string(v); }
std::string num(const std::string& s) { return s.empty() ? "0" : s; }
const char* PJ = "`midgard_dungeon_vitoria_pj`";
const char* VI = "`midgard_dungeon_vitoria`";

std::string quadro() {
	std::string l;
	int64 total = 0;
	// a melhor de cada dungeon, dificuldade e tipo; quem: o grupo inteiro, do que mais bateu ao que menos bateu
	std::map<std::pair<int32, int32>, std::array<std::string, 6>> q;
	for (const t_linha& r : le(std::string("SELECT v.`dungeon`, v.`dif`, v.`gente` = 1, COUNT(*), MIN(v.`ms`), SUBSTRING_INDEX(GROUP_CONCAT(v.`id` ORDER BY v.`ms`, v.`id`), ',', 1) FROM ") + VI + " v GROUP BY 1, 2, 3", 6)) {
		auto& x = q[{ std::atoi(r[0].c_str()), std::atoi(r[1].c_str()) }];
		const size_t k = r[2] == "1" ? 3 : 0;
		x[k] = r[3];
		x[k + 1] = r[4];
		x[k + 2] = r[5];
		total += std::atoll(r[3].c_str());
	}
	std::string ids;
	for (const auto& [k, x] : q)
		for (const size_t i : { 2, 5 })
			if (!x[i].empty())
				ids += (ids.empty() ? "" : ",") + x[i];
	std::map<std::string, std::string> quem;
	if (!ids.empty())
		for (const t_linha& r : le(std::string("SELECT `vitoria`, GROUP_CONCAT(`nome` ORDER BY `dano` DESC SEPARATOR ', ') FROM ") + PJ + " WHERE `vitoria` IN (" + ids + ") GROUP BY `vitoria`", 2))
			quem[r[0]] = r[1];
	for (const auto& [k, x] : q)
		l += (l.empty() ? "[" : ",[") + N(k.first) + "," + N(k.second) + "," + num(x[0]) + "," + num(x[1]) + "," + texto(quem[x[2]]) + "," + num(x[3]) + "," + num(x[4]) + "," + texto(quem[x[5]]) + "]";
	return "ok|{\"q\":[" + l + "],\"n\":" + N(total) + "}";
}
std::string lista(std::istringstream& in) {
	std::string tipo, ordem;
	int32 dungeon = 0, dif = -1;
	in >> tipo >> dungeon >> dif >> ordem;
	static const std::map<std::string, const char*> ORDENS = { { "tempo", "`ms`" }, { "dps", "`dano` / `ms` DESC" }, { "dano", "`dano` DESC" }, { "golpe", "`maior` DESC" }, { "nova", "`id` DESC" } };
	const auto o = ORDENS.find(ordem);
	if (in.fail() || (tipo != "g" && tipo != "s") || o == ORDENS.end())
		return "err|Pedido inválido.";
	const std::string onde = std::string(tipo == "s" ? "`gente` = 1" : "`gente` > 1") + (dungeon > 0 ? " AND `dungeon` = " + N(dungeon) : "") + (dif >= 0 ? " AND `dif` = " + N(dif) : "");
	const auto v = le(std::string("SELECT `id`, `dungeon`, `dif`, `prova`, `mao`, `gente`, `ms`, `dano`, `mortes`, `maior`, `sofreu`, `at` FROM ") + VI + " WHERE " + onde + " ORDER BY " + o->second + ", `id` LIMIT 40", 12);
	std::string ids, l;
	for (const t_linha& r : v)
		ids += (ids.empty() ? "" : ",") + r[0];
	std::map<std::string, std::string> gente;
	if (!ids.empty())
		for (const t_linha& r : le(std::string("SELECT `vitoria`, `nome`, `classe`, `nivel`, `dano`, `mortes`, `maior`, `sofreu` FROM ") + PJ + " WHERE `vitoria` IN (" + ids + ") ORDER BY `vitoria`, `dano` DESC", 8)) {
			std::string& g = gente[r[0]];
			g += (g.empty() ? "[" : ",[") + texto(r[1]) + "," + r[2] + "," + r[3] + "," + r[4] + "," + r[5] + "," + r[6] + "," + r[7] + "]";
		}
	for (const t_linha& r : v) {
		l += l.empty() ? "[" : ",[";
		for (size_t i = 0; i < r.size(); ++i)
			l += (i > 0 ? "," : "") + num(r[i]);
		l += ",[" + gente[r[0]] + "]]";
	}
	return "ok|{\"l\":[" + l + "]}";
}
std::string pessoas() {
	std::string l;
	// nome, classe e nível são os da última vitória
	for (const t_linha& r : le(std::string("SELECT p.`char_id`, SUBSTRING_INDEX(GROUP_CONCAT(p.`nome` ORDER BY p.`vitoria` DESC SEPARATOR '\\n'), '\\n', 1), SUBSTRING_INDEX(GROUP_CONCAT(p.`classe` ORDER BY p.`vitoria` DESC), ',', 1), MAX(p.`nivel`),"
			" COUNT(*), SUM(v.`gente` = 1), SUM(p.`mvp`), SUM(p.`dano`), MAX(ROUND(p.`dano` * 1000 / v.`ms`)), MAX(p.`maior`), SUM(p.`mortes`), SUM(p.`mortes` = 0) FROM ") + PJ + " p JOIN " + VI + " v ON v.`id` = p.`vitoria` GROUP BY p.`char_id` ORDER BY 5 DESC, 8 DESC LIMIT 60", 12)) {
		l += l.empty() ? "[" : ",[";
		for (size_t i = 0; i < r.size(); ++i)
			l += (i > 0 ? "," : "") + (i == 1 ? texto(r[i]) : num(r[i]));
		l += "]";
	}
	return "ok|{\"l\":[" + l + "]}";
}

}  // namespace

std::pair<int32, int32> rank_grava(int32 dungeon, int32 dif, bool prova, bool mao, int64 ms, const std::vector<s_rank_pj>& gente) {
	if (gente.empty())
		return { 0, 0 };
	int64 dano = 0, maior = 0;
	int32 mortes = 0, sofreu = 0;
	for (const s_rank_pj& p : gente) {
		dano += p.dano;
		maior = std::max(maior, p.maior);
		mortes += p.mortes;
		sofreu += p.sofreu;
	}
	ms = std::max<int64>(1, ms);
	if (!roda(std::string("INSERT INTO ") + VI + " (`dungeon`, `dif`, `prova`, `mao`, `gente`, `ms`, `dano`, `mortes`, `maior`, `sofreu`, `at`) VALUES (" + N(dungeon) + "," + N(dif) + "," + (prova ? "1" : "0") + "," + (mao ? "1" : "0") + "," + N(static_cast<int64>(gente.size())) + "," + N(ms) + "," + N(dano)
			+ "," + N(mortes) + "," + N(maior) + "," + N(sofreu) + "," + N(static_cast<int64>(time(nullptr))) + ")"))
		return { 0, 0 };
	const uint64 id = Sql_LastInsertId(mmysql_handle);
	const auto melhor = std::max_element(gente.begin(), gente.end(), [](const s_rank_pj& a, const s_rank_pj& b) { return a.dano < b.dano; });
	std::string v;
	for (const s_rank_pj& p : gente)
		v += (v.empty() ? "(" : ",(") + std::to_string(id) + "," + std::to_string(p.cid) + "," + aspas(p.nome) + "," + N(p.classe) + "," + N(p.nivel) + "," + N(p.dano) + "," + N(p.mortes) + "," + N(p.maior) + "," + N(p.sofreu) + "," + (gente.size() > 1 && &p == &*melhor ? "1" : "0") + ")";
	roda(std::string("INSERT INTO ") + PJ + " (`vitoria`, `char_id`, `nome`, `classe`, `nivel`, `dano`, `mortes`, `maior`, `sofreu`, `mvp`) VALUES " + v);
	const auto r = le(std::string("SELECT COUNT(*), SUM(`ms` < ") + N(ms) + ") FROM " + VI + " WHERE `dungeon` = " + N(dungeon) + " AND `dif` = " + N(dif) + " AND `mao` = " + (mao ? "1" : "0") + " AND (`gente` = 1) = " + (gente.size() == 1 ? "1" : "0"), 2);
	return r.empty() ? std::pair<int32, int32>{ 0, 0 } : std::pair<int32, int32>{ std::atoi(r[0][1].c_str()) + 1, std::atoi(r[0][0].c_str()) };
}

std::string rank_ui(const std::string& resto) {
	std::istringstream in(resto);
	std::string o;
	in >> o;
	return o == "quadro" ? quadro() : o == "lista" ? lista(in) : o == "pessoas" ? pessoas() : "err|Pedido inválido.";
}

}  // namespace midgard
