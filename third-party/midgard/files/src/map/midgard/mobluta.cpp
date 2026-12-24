// Habilidades, chefe/MVP e fases por HP (#1050, #1051). Regras e formatos: mobluta.hpp.
#include "mobluta.hpp"

#include <algorithm>
#include <cstdlib>
#include <cstring>
#include <functional>
#include <map>
#include <optional>
#include <set>
#include <sstream>

#include <common/malloc.hpp>
#include <common/showmsg.hpp>
#include <common/sql.hpp>
#include <common/timer.hpp>

#include "../battle.hpp"
#include "../clif.hpp"
#include "../map.hpp"
#include "../mob.hpp"
#include "../pc.hpp"
#include "../population_engine.hpp"
#include "../skill.hpp"
#include "../status.hpp"
#include "midgard.hpp"
#include "mobnovo.hpp"

extern MobChatDatabase mob_chat_db;   // mob.cpp

namespace midgard {
namespace {

constexpr size_t PHASES_MAX = 5, SLAVE_KINDS = 5;
constexpr int32 SLAVES_MAX = 20, CHECK_MS = 3000, HIST_MAX = 50;
constexpr uint16 CHAT_FIRST = 50000, CHAT_LAST = 65000;   // falas próprias no mob_chat_db; o jogo usa números baixos
constexpr size_t TALK_MAX = 120;
constexpr uint32 TALK_COLOR = 0xFFCC66;

struct s_row {
	int32 state = 0, skill = 0, lv = 1, rate = 10000, cast = 0, delay = 0, cancel = 0, target = 0, cond = 0;
	int64 cond2 = 0;
	int32 val[5] = {};
	int32 emotion = -1;
	std::string talk;   // "", "@id" ou o texto (já decodificado)
};
struct s_phase {
	int32 hp = 0, atk = 100, def = 100, walk = 100, aspd = 100, size = 0, amount = 0;
	std::string fx, talk;
	std::vector<int32> slaves;
};
struct s_luta {
	std::optional<std::vector<s_row>> rows;
	std::vector<s_phase> phases;
	int32 type = -1;
	bool empty() const { return !rows && phases.empty() && type < 0; }
};
using t_skills = std::vector<std::shared_ptr<s_mob_skill>>;
struct s_now { int32 at = 0; status_data first{}; };   // fase atual e os atributos de antes da primeira
struct s_try { s_luta luta; std::vector<uint16> chats; };

std::map<uint32, s_luta> g_luta;
std::map<uint32, t_skills> g_native;                // listas do jogo dos monstros mudados
std::map<uint32, std::vector<uint16>> g_chats;      // falas próprias em uso
std::map<int32, s_now> g_now;                       // gid -> fase
std::map<int32, s_try> g_try;                       // gid -> rascunho do Campo de Treino
bool g_any_phase = false, g_timer = false;
uint16 g_chat_next = CHAT_FIRST;

bool run(const std::string& sql) {
	if (SQL_ERROR != Sql_QueryStr(mmysql_handle, sql.c_str()))
		return true;
	Sql_ShowDebug(mmysql_handle);
	return false;
}
std::vector<std::vector<std::string>> rows_of(const std::string& sql, int32 cols) {
	std::vector<std::vector<std::string>> out;
	if (!run(sql))
		return out;
	while (SQL_SUCCESS == Sql_NextRow(mmysql_handle)) {
		std::vector<std::string> r(cols);
		for (int32 i = 0; i < cols; ++i) {
			char* d = nullptr;
			Sql_GetData(mmysql_handle, i, &d, nullptr);
			r[i] = d != nullptr ? d : "";
		}
		out.push_back(std::move(r));
	}
	Sql_FreeResult(mmysql_handle);
	return out;
}
std::vector<std::string> split(const std::string& s, char sep) {   // campo vazio no fim também conta
	std::vector<std::string> out;
	size_t p = 0;
	for (size_t e; (e = s.find(sep, p)) != std::string::npos; p = e + 1)
		out.push_back(s.substr(p, e - p));
	out.push_back(s.substr(p));
	return out;
}
bool number(const std::string& s, int64 lo, int64 hi, int64& out) {
	const size_t from = !s.empty() && s[0] == '-' ? 1 : 0;
	if (s.size() == from || s.size() > 11 || s.find_first_not_of("0123456789", from) != std::string::npos)
		return false;
	out = std::strtoll(s.c_str(), nullptr, 10);
	return out >= lo && out <= hi;
}
template <typename T> bool take(const std::string& s, int64 lo, int64 hi, T& out) {
	int64 v = 0;
	if (!number(s, lo, hi, v))
		return false;
	out = static_cast<T>(v);
	return true;
}
std::string pct(const std::string& s) {
	static const char* HEX = "0123456789ABCDEF";
	std::string o;
	for (const unsigned char c : s)
		if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '-' || c == '_' || c == '.')
			o += static_cast<char>(c);
		else {
			o += '%';
			o += HEX[c >> 4];
			o += HEX[c & 15];
		}
	return o;
}
bool unpct(const std::string& s, std::string& out) {
	auto hex = [](char c) { return c >= '0' && c <= '9' ? c - '0' : c >= 'A' && c <= 'F' ? c - 'A' + 10 : c >= 'a' && c <= 'f' ? c - 'a' + 10 : -1; };
	out.clear();
	for (size_t i = 0; i < s.size(); ++i) {
		if (s[i] != '%') {
			out += s[i];
			continue;
		}
		if (i + 2 >= s.size() || hex(s[i + 1]) < 0 || hex(s[i + 2]) < 0)
			return false;
		out += static_cast<char>(hex(s[i + 1]) * 16 + hex(s[i + 2]));
		i += 2;
	}
	return std::none_of(out.begin(), out.end(), [](unsigned char c) { return c < 0x20 || c == 0x7f; });
}
std::string talk_text(const std::string& t) { return t.empty() || t[0] == '@' ? t : pct(t); }
std::string talk_read(const std::string& in, std::string& out) {
	out = in;
	if (in.empty())
		return "";
	if (in[0] == '@') {
		int64 id = 0;
		return number(in.substr(1), 1, CHAT_FIRST - 1, id) ? "" : "Fala inválida.";
	}
	if (!unpct(in, out))
		return "Fala inválida.";
	if (out.size() > TALK_MAX)
		return "A fala passa de " + std::to_string(TALK_MAX) + " letras.";
	return out[0] == '@' ? "A fala não pode começar com @." : "";
}

bool summons(int32 skill) { return skill == NPC_SUMMONSLAVE || skill == NPC_SUMMONMONSTER || skill == NPC_DEATHSUMMON; }
bool grounded(int32 skill) { return skill_get_casttype(static_cast<uint16>(skill)) == CAST_GROUND; }

// ---------------------------------------------------------------- do jogo

const t_skills& native_ref(const s_mob_db& mob) {
	const auto n = g_native.find(mob.id);
	return n != g_native.end() ? n->second : mob.skill;
}
struct s_use { int32 lv = 0, users = 0; std::map<int32, int32> targets; };
/// Habilidades que algum monstro do jogo usa: maior nível, quantos monstros e em quem. As de personagem que nenhum usa ficam de fora (o rAthena pressupõe um jogador).
const std::map<int32, s_use>& known_skills() {
	static std::map<int32, s_use> all;
	if (!all.empty())
		return all;
	for (const auto& [id, mob] : mob_db) {
		if (mob == nullptr || mob_is_clone(id) || mob_created(id))
			continue;
		std::set<int32> here;
		for (const auto& s : native_ref(*mob))
			if (s != nullptr) {
				auto& k = all[s->skill_id];
				k.lv = std::max<int32>(k.lv, s->skill_lv);
				k.users += here.insert(s->skill_id).second;
				++k.targets[s->target];
			}
	}
	return all;
}

std::string text_of(const s_row& r) {
	std::string o;
	for (const int64 v : { int64{ r.state }, int64{ r.skill }, int64{ r.lv }, int64{ r.rate }, int64{ r.cast }, int64{ r.delay }, int64{ r.cancel }, int64{ r.target }, int64{ r.cond }, r.cond2 })
		o += std::to_string(v) + ",";
	for (int32 i = 0; i < 5; ++i)
		o += (i ? "." : "") + std::to_string(r.val[i]);
	return o + "," + std::to_string(r.emotion) + "," + talk_text(r.talk);
}
std::string text_of(const s_phase& f) {
	std::string slaves;
	for (const int32 id : f.slaves)
		slaves += (slaves.empty() ? "" : ".") + std::to_string(id);
	if (!slaves.empty())
		slaves += ":" + std::to_string(f.amount);
	return std::to_string(f.hp) + "," + std::to_string(f.atk) + "," + std::to_string(f.def) + "," + std::to_string(f.walk) + "," + std::to_string(f.aspd) + "," + f.fx + "," + std::to_string(f.size) + ","
		+ talk_text(f.talk) + "," + slaves;
}
std::string text_of(const s_luta& l) {
	std::string o, k, f;
	if (l.rows) {
		for (const s_row& r : *l.rows)
			k += (k.empty() ? "" : ";") + text_of(r);
		o = "k=" + (k.empty() ? "-" : k);
	}
	for (const s_phase& p : l.phases)
		f += (f.empty() ? "" : ";") + text_of(p);
	if (!f.empty())
		o += (o.empty() ? "" : "|") + ("f=" + f);
	if (l.type >= 0)
		o += (o.empty() ? "" : "|") + ("t=" + std::to_string(l.type));
	return o;
}
s_row row_of(const s_mob_skill& s) {
	s_row r;
	r.state = s.state;
	r.skill = s.skill_id;
	r.lv = s.skill_lv;
	r.rate = s.permillage;
	r.cast = s.casttime;
	r.delay = s.delay;
	r.cancel = s.cancel != 0;
	r.target = s.target;
	r.cond = s.cond1;
	r.cond2 = s.cond2;
	std::copy(std::begin(s.val), std::end(s.val), r.val);
	r.emotion = s.emotion;
	r.talk = s.msg_id != 0 ? "@" + std::to_string(s.msg_id) : "";
	return r;
}

// ---------------------------------------------------------------- ler e conferir

/// Quem `from` chama, direto ou por outro, chega a `goal`? Um chamando o outro ao nascer não teria fim.
bool calls_back(int32 from, int32 goal, std::set<int32>& seen) {
	if (from == goal)
		return true;
	if (!seen.insert(from).second)
		return false;
	const std::shared_ptr<s_mob_db> mob = mob_db.find(static_cast<uint32>(from));
	if (mob == nullptr)
		return false;
	std::vector<int32> next;
	for (const auto& s : mob->skill)
		if (s != nullptr && summons(s->skill_id))
			next.insert(next.end(), std::begin(s->val), std::end(s->val));
	if (const auto l = g_luta.find(static_cast<uint32>(from)); l != g_luta.end())
		for (const s_phase& p : l->second.phases)
			next.insert(next.end(), p.slaves.begin(), p.slaves.end());
	return std::any_of(next.begin(), next.end(), [&](int32 id) { return id > 0 && calls_back(id, goal, seen); });
}
std::string slave_error(uint32 self, int32 id) {
	const std::shared_ptr<s_mob_db> mob = mob_db.find(static_cast<uint32>(id));
	if (mob == nullptr || mob_is_clone(id))
		return "O monstro " + std::to_string(id) + " não existe no servidor.";
	if (mobnovo_state(static_cast<uint32>(id)) == MOB_DRAFT && mobnovo_state(self) != MOB_DRAFT)
		return std::string(mob->jname.c_str()) + " ainda é um rascunho: crie ele antes.";
	std::set<int32> seen;
	if (static_cast<uint32>(id) == self)
		return "Um monstro não pode chamar a si mesmo: ia chamar sem parar.";
	return calls_back(id, static_cast<int32>(self), seen) ? std::string(mob->jname.c_str()) + " também chama este monstro: um ia chamar o outro sem parar." : "";
}
std::string read_row(uint32 self, const std::string& text, s_row& r, bool live) {
	constexpr const char* BAD = "Lista de habilidades inválida.";
	const std::vector<std::string> p = split(text, ',');
	if (p.size() != 13)
		return BAD;
	const std::vector<std::string> v = split(p[10], '.');
	if (!take(p[0], MSS_ANY, MSS_ANYTARGET, r.state) || !take(p[1], 1, UINT16_MAX, r.skill) || !take(p[7], MST_TARGET, MST_AROUND, r.target) || !take(p[8], MSC_ALWAYS, MSC_TRICKCASTING, r.cond)
			|| !take(p[9], INT32_MIN, INT64_C(99999999999), r.cond2) || !take(p[6], 0, 1, r.cancel) || !take(p[11], -1, 200, r.emotion) || v.size() != 5)
		return BAD;
	for (size_t i = 0; i < 5; ++i)
		if (!take(v[i], INT32_MIN, INT32_MAX, r.val[i]))
			return BAD;
	const std::string e = talk_read(p[12], r.talk);
	if (!e.empty())
		return e;
	const std::shared_ptr<s_skill_db> skill = skill_db.find(static_cast<uint16>(r.skill));
	const std::string name = skill != nullptr ? skill->desc : p[1];
	if (!take(p[2], 1, MAX_MOBSKILL_LEVEL, r.lv))
		return name + ": o nível vai de 1 a " + std::to_string(MAX_MOBSKILL_LEVEL) + ".";
	if (!take(p[3], 1, 10000, r.rate))
		return name + ": a chance vai de 0,01% a 100%.";
	if (!take(p[4], 0, 600000, r.cast))
		return name + ": a conjuração vai até 10 minutos.";
	if (!take(p[5], 0, 86400000, r.delay))
		return name + ": a recarga vai até 24 horas.";
	if (!live)
		return "";
	if (skill == nullptr || known_skills().count(r.skill) == 0)
		return "A habilidade " + p[1] + " não é usada por monstros.";
	if (r.target > MST_MASTER && !grounded(r.skill))
		return name + ": só habilidade de chão pode ser usada em volta.";
	if (summons(r.skill)) {
		if (r.lv > SLAVES_MAX)
			return "Dá para chamar até " + std::to_string(SLAVES_MAX) + " de cada vez.";
		if (r.val[0] <= 0)
			return "Escolha quem ele chama.";
		for (const int32 id : r.val)
			if (id != 0)
				if (const std::string why = slave_error(self, id); !why.empty())
					return why;
	}
	return "";
}
std::string read_phase(uint32 self, const std::string& text, s_phase& f, bool live) {
	const std::vector<std::string> p = split(text, ',');
	if (p.size() != 9)
		return "Lista de fases inválida.";
	if (!take(p[0], 1, 99, f.hp))
		return "A fase começa entre 1% e 99% de HP.";
	if (!take(p[1], 1, 1000, f.atk) || !take(p[2], 0, 1000, f.def) || !take(p[3], 25, 400, f.walk) || !take(p[4], 25, 400, f.aspd))
		return "Na fase, ataque e defesa vão até 1000%, e as velocidades de 25% a 400%.";
	if (!take(p[6], 0, 400, f.size) || (f.size != 0 && f.size < 30))
		return "O tamanho da fase vai de 30% a 400%.";
	f.fx = p[5];
	if (!f.fx.empty()) {
		const std::vector<std::string> fx = split(f.fx, '.');
		int64 v = 0;
		if (fx.size() > 5 || !std::all_of(fx.begin(), fx.end(), [&v](const std::string& s) { return number(s, 0, 9999, v); }))
			return "São até 5 efeitos por fase.";
	}
	if (const std::string e = talk_read(p[7], f.talk); !e.empty() || (!f.talk.empty() && f.talk[0] == '@'))
		return e.empty() ? "Fala inválida." : e;
	if (p[8].empty())
		return "";
	const std::vector<std::string> who = split(p[8], ':');
	if (who.size() != 2 || !take(who[1], 1, SLAVES_MAX, f.amount))
		return "Dá para chamar até " + std::to_string(SLAVES_MAX) + " de cada vez.";
	for (const std::string& s : split(who[0], '.')) {
		int32 id = 0;
		if (!take(s, 1, INT32_MAX, id) || f.slaves.size() >= SLAVE_KINDS)
			return "São até " + std::to_string(SLAVE_KINDS) + " tipos de capanga por fase.";
		if (live)
			if (const std::string why = slave_error(self, id); !why.empty())
				return why;
		f.slaves.push_back(id);
	}
	return "";
}
/// `live` = pedido da janela. Do banco basta a forma: o que sumiu do servidor é ignorado ao aplicar.
std::string parse(uint32 id, const std::string& text, s_luta& l, bool live) {
	l = {};
	if (text.empty() || text == "-")
		return "";
	for (const std::string& part : split(text, '|')) {
		const std::string v = part.size() > 2 ? part.substr(2) : "";
		if (part.compare(0, 2, "k=") == 0) {
			l.rows.emplace();
			if (v == "-")
				continue;
			std::set<std::string> game;   // linha que o jogo já tem passa como está
			if (const std::shared_ptr<s_mob_db> mob = live ? mob_db.find(id) : nullptr; mob != nullptr)
				for (const auto& s : native_ref(*mob))
					if (s != nullptr)
						game.insert(text_of(row_of(*s)));
			for (const std::string& row : split(v, ';')) {
				s_row r;
				if (const std::string e = read_row(id, row, r, live && game.count(row) == 0); !e.empty())
					return e;
				l.rows->push_back(std::move(r));
			}
			if (l.rows->size() > MAX_MOBSKILL)
				return "Habilidades demais: cada monstro tem até " + std::to_string(MAX_MOBSKILL) + " linhas, e cada momento marcado conta uma.";
		} else if (part.compare(0, 2, "f=") == 0) {
			for (const std::string& row : split(v, ';')) {
				s_phase f;
				if (const std::string e = read_phase(id, row, f, live); !e.empty())
					return e;
				l.phases.push_back(std::move(f));
			}
			if (l.phases.size() > PHASES_MAX)
				return "São até " + std::to_string(PHASES_MAX) + " fases.";
			std::stable_sort(l.phases.begin(), l.phases.end(), [](const s_phase& a, const s_phase& b) { return a.hp > b.hp; });
			for (size_t i = 1; i < l.phases.size(); ++i)
				if (l.phases[i].hp == l.phases[i - 1].hp)
					return "Duas fases começam em " + std::to_string(l.phases[i].hp) + "% de HP.";
		} else if (part.compare(0, 2, "t=") == 0) {
			if (!mob_created(id))
				return "Só monstro criado aqui pode virar chefe ou MVP.";
			if (!take(v, 0, 2, l.type))
				return "Tipo inválido.";
		} else
			return "Pedido inválido.";
	}
	return "";
}

// ---------------------------------------------------------------- aplicar

uint16 add_chat(const std::string& text, std::vector<uint16>& mine) {
	for (uint32 tries = 0; tries <= CHAT_LAST - CHAT_FIRST; ++tries) {
		const uint16 id = g_chat_next;
		g_chat_next = g_chat_next >= CHAT_LAST ? CHAT_FIRST : static_cast<uint16>(g_chat_next + 1);
		if (mob_chat_db.exists(id))
			continue;
		auto c = std::make_shared<s_mob_chat>();
		c->msg_id = id;
		c->color = TALK_COLOR;
		c->msg = text;
		mob_chat_db.put(id, c);
		mine.push_back(id);
		return id;
	}
	return 0;
}
void drop_chats(std::vector<uint16>& mine) {
	for (const uint16 id : mine)
		mob_chat_db.erase(id);
	mine.clear();
}
t_skills made(const std::vector<s_row>& rows, std::vector<uint16>& chats) {
	t_skills out;
	for (const s_row& r : rows) {
		if (skill_db.find(static_cast<uint16>(r.skill)) == nullptr)
			continue;
		auto s = std::make_shared<s_mob_skill>();
		s->state = static_cast<MobSkillState>(r.state);
		s->skill_id = static_cast<uint16>(r.skill);
		s->skill_lv = static_cast<uint16>(r.lv);
		s->permillage = static_cast<int16>(r.rate);
		s->casttime = r.cast;
		s->delay = r.delay;
		s->cancel = static_cast<int16>(r.cancel);
		s->target = static_cast<int16>(r.target);
		s->cond1 = static_cast<int16>(r.cond);
		s->cond2 = r.cond2;
		std::copy(std::begin(r.val), std::end(r.val), s->val);
		s->emotion = static_cast<int16>(r.emotion);
		s->msg_id = r.talk.empty() ? 0 : r.talk[0] == '@' ? static_cast<uint16>(std::atoi(r.talk.c_str() + 1)) : add_chat(r.talk, chats);
		out.push_back(std::move(s));
	}
	return out;
}
void rested(mob_data& md) {   // as recargas são pela posição na lista, que mudou
	md.skill_idx = -1;
	std::fill(std::begin(md.skilldelay), std::end(md.skilldelay), 0);
}
int32 rested_sub(mob_data* md, va_list ap) {
	const uint32 id = va_arg(ap, uint32);
	if (md != nullptr && static_cast<uint32>(md->mob_id) == id && g_try.count(md->id) == 0)
		rested(*md);
	return 0;
}
void apply_rows(uint32 id) {
	const std::shared_ptr<s_mob_db> mob = mob_db.find(id);
	if (mob == nullptr)
		return;
	const auto l = g_luta.find(id);
	const bool own = l != g_luta.end() && l->second.rows.has_value();
	if (!own && g_native.count(id) == 0)
		return;
	if (g_native.count(id) == 0)
		g_native[id] = mob->skill;
	std::vector<uint16> old = std::move(g_chats[id]);
	g_chats[id].clear();
	mob->skill = own ? made(*l->second.rows, g_chats[id]) : g_native[id];
	drop_chats(old);
	if (!own) {
		g_native.erase(id);
		g_chats.erase(id);
	}
	map_foreachmob(rested_sub, id);
}
void recount() { g_any_phase = std::any_of(g_luta.begin(), g_luta.end(), [](const auto& l) { return !l.second.phases.empty(); }); }

// ---------------------------------------------------------------- fases

const s_luta* luta_of(const mob_data& md) {
	if (const auto t = g_try.find(md.id); t != g_try.end())
		return &t->second.luta;
	const auto l = g_luta.find(static_cast<uint32>(md.mob_id));
	return l != g_luta.end() ? &l->second : nullptr;
}
int32 tell_sub(block_list* bl, va_list ap) {
	const char* line = va_arg(ap, const char*);
	const map_session_data* sd = BL_CAST(BL_PC, bl);
	if (sd != nullptr && sd->fd > 0 && !population_engine_is_population_pc(sd->id))
		clif_displaymessage(sd->fd, line);
	return 0;
}
void show(const mob_data& md, const s_luta& l, int32 at) {   // o efeito e o tamanho de uma fase valem até outra trocar
	std::string fx;
	int32 size = 0;
	for (int32 i = 0; i < at && i < static_cast<int32>(l.phases.size()); ++i) {
		if (!l.phases[i].fx.empty())
			fx = l.phases[i].fx;
		if (l.phases[i].size != 0)
			size = l.phases[i].size;
	}
	if (fx.empty() && size == 0)
		return;
	const std::string line = "@@event mobfase " + std::to_string(md.id) + " " + (fx.empty() ? "-" : fx) + " " + std::to_string(size);
	map_foreachinallrange(tell_sub, const_cast<mob_data*>(&md), AREA_SIZE, BL_PC, line.c_str());
}
template <typename T> T scaled(T v, int32 pct, int64 max) { return static_cast<T>(std::clamp<int64>(static_cast<int64>(v) * pct / 100, 0, max)); }
void enter(mob_data& md, const s_luta& l, s_now& now, int32 at) {
	if (now.at == 0)
		std::memcpy(&now.first, status_get_base_status(&md), sizeof(status_data));
	now.at = at;
	const s_phase& f = l.phases[at - 1];
	if (md.base_status == nullptr) {   // próprio: um debuff recalcula por ele, e não pelo cadastro
		md.base_status = static_cast<status_data*>(aCalloc(1, sizeof(status_data)));
		std::memcpy(md.base_status, &now.first, sizeof(status_data));
	}
	const status_data& a = now.first;
	for (status_data* s : { md.base_status, &md.status }) {
		s->rhw.atk = scaled(a.rhw.atk, f.atk, UINT16_MAX);
		s->rhw.atk2 = scaled(a.rhw.atk2, f.atk, UINT16_MAX);
		s->rhw.matk = scaled(a.rhw.matk, f.atk, UINT16_MAX);
		s->batk = scaled(a.batk, f.atk, INT32_MAX);
		s->matk_min = scaled(a.matk_min, f.atk, UINT16_MAX);
		s->matk_max = scaled(a.matk_max, f.atk, UINT16_MAX);
		s->def = scaled(a.def, f.def, INT16_MAX);
		s->mdef = scaled(a.mdef, f.def, INT16_MAX);
		s->speed = static_cast<uint16>(std::clamp<int32>(a.speed * 100 / f.walk, 20, 1000));
		s->amotion = static_cast<int16>(std::clamp<int32>(a.amotion * 100 / f.aspd, 50, 10000));
		s->adelay = static_cast<int16>(std::clamp<int32>(a.adelay * 100 / f.aspd, std::max<int32>(100, s->amotion), 10000));
	}
	if (!f.talk.empty())
		clif_messagecolor(&md, TALK_COLOR, (std::string(md.name) + " : " + f.talk).c_str(), true, AREA_CHAT_WOC);
	show(md, l, at);
	if (!f.slaves.empty()) {
		int32 who[SLAVE_KINDS + 1] = {};
		std::copy(f.slaves.begin(), f.slaves.end(), who);
		mob_summonslave(&md, who, f.amount, NPC_SUMMONSLAVE);
	}
}
TIMER_FUNC(luta_timer) {
	for (auto it = g_now.begin(); it != g_now.end();) {
		const mob_data* md = map_id2md(it->first);
		const s_luta* l = md != nullptr && md->prev != nullptr && md->status.hp > 0 ? luta_of(*md) : nullptr;
		if (l == nullptr) {
			it = g_now.erase(it);
			continue;
		}
		show(*md, *l, it->second.at);
		++it;
	}
	for (auto it = g_try.begin(); it != g_try.end();)
		if (map_id2md(it->first) == nullptr) {
			drop_chats(it->second.chats);
			it = g_try.erase(it);
		} else
			++it;
	return 0;
}

}  // namespace

void luta_load() {
	g_luta.clear();
	for (const auto& r : rows_of("SELECT `mob_id`, `x` FROM `midgard_mobedit_luta`", 2)) {
		const uint32 id = static_cast<uint32>(std::strtoul(r[0].c_str(), nullptr, 10));
		s_luta l;
		if (const std::string e = parse(id, r[1], l, false); !e.empty())
			ShowWarning("Midgard: habilidades do monstro %u ignoradas: %s\n", id, e.c_str());
		else if (!l.empty())
			g_luta[id] = std::move(l);
	}
	recount();
	if (!g_luta.empty())
		ShowStatus("Midgard: %u monstro(s) com habilidades, fases ou tipo editados no jogo.\n", static_cast<uint32>(g_luta.size()));
}
void luta_apply() {
	g_native.clear();   // as listas guardadas eram do mob_db antigo
	for (auto& [id, chats] : g_chats)
		drop_chats(chats);
	g_chats.clear();
	for (const auto& [id, l] : g_luta)
		apply_rows(id);
	if (!g_timer) {
		add_timer_func_list(luta_timer, "midgard_luta_timer");
		add_timer_interval(gettick() + CHECK_MS, luta_timer, 0, 0, CHECK_MS);
		g_timer = true;
	}
}
void luta_final() {
	std::vector<uint32> ids;
	for (const auto& [id, l] : g_luta)
		ids.push_back(id);
	g_luta.clear();
	for (const uint32 id : ids)   // sem a edição: volta a lista do jogo
		apply_rows(id);
	g_now.clear();
	g_try.clear();
	recount();
}

std::string luta_text(uint32 id) {
	const auto l = g_luta.find(id);
	return l != g_luta.end() ? text_of(l->second) : "";
}
std::string luta_check(uint32 id, const std::string& text, std::string& out) {
	s_luta l;
	const std::string e = parse(id, text, l, true);
	if (e.empty() && l.rows)   // igual ao do jogo não é edição
		if (const std::shared_ptr<s_mob_db> mob = mob_db.find(id); mob != nullptr) {
			s_luta only;
			only.rows = l.rows;
			if (text_of(only) == "k=" + luta_native_text(*mob))
				l.rows.reset();
		}
	out = e.empty() ? text_of(l) : "";
	return e;
}
bool luta_commit(uint32 id, const std::string& text, uint32 op, const std::string& por, const std::string& extra) {
	const std::string before = luta_text(id), key = std::to_string(id);
	if (before == text && extra.empty())
		return true;
	s_luta l;
	if (!parse(id, text, l, false).empty())
		return false;
	bool ok = run("START TRANSACTION");
	if (ok && op != 0)
		ok = run("INSERT INTO `midgard_mobedit_luta_hist` (`op`, `mob_id`, `x0`, `x1`, `por`, `at`) VALUES (" + std::to_string(op) + "," + key + ",'" + before + "','" + text + "','" + por + "',UTC_TIMESTAMP())");
	if (ok)
		ok = run(text.empty() ? "DELETE FROM `midgard_mobedit_luta` WHERE `mob_id` = " + key : "REPLACE INTO `midgard_mobedit_luta` (`mob_id`, `x`) VALUES (" + key + ",'" + text + "')");
	if (ok && !extra.empty())
		ok = run(extra);
	if (!run(ok ? "COMMIT" : "ROLLBACK") || !ok)
		return false;
	if (l.empty())
		g_luta.erase(id);
	else
		g_luta[id] = std::move(l);
	recount();
	apply_rows(id);
	return true;
}
bool luta_before(uint32 id, uint32 op, std::string& out) {
	const auto r = rows_of("SELECT `x0` FROM `midgard_mobedit_luta_hist` WHERE `mob_id` = " + std::to_string(id) + " AND `op` >= " + std::to_string(op) + " ORDER BY `hid` LIMIT 1", 1);
	if (r.empty())
		return false;
	out = r[0][0];
	return true;
}
uint32 luta_last_op(uint32 id) {
	const auto r = rows_of("SELECT IFNULL(MAX(`op`), 0) FROM `midgard_mobedit_luta_hist` WHERE `mob_id` = " + std::to_string(id), 1);
	return r.empty() ? 0 : static_cast<uint32>(std::strtoul(r[0][0].c_str(), nullptr, 10));
}
std::string luta_hist(uint32 id) {
	std::string o;
	for (const auto& c : rows_of("SELECT `op`, DATE_FORMAT(`at`, '%Y-%m-%d %H:%i'), `por`, `x0`, `x1` FROM `midgard_mobedit_luta_hist` WHERE `mob_id` = " + std::to_string(id) + " ORDER BY `hid` DESC LIMIT " + std::to_string(HIST_MAX), 5))
		o += (o.empty() ? "[" : ",[") + c[0] + ",\"" + c[1] + "\",\"" + c[2] + "\",\"" + c[3] + "\",\"" + c[4] + "\"]";
	return "[" + o + "]";
}

std::set<int32> luta_calls(uint32 id) {
	std::set<int32> out;
	const auto l = g_luta.find(id);
	if (l == g_luta.end())
		return out;
	if (l->second.rows)
		for (const s_row& r : *l->second.rows)
			if (summons(r.skill))
				out.insert(std::begin(r.val), std::end(r.val));
	for (const s_phase& p : l->second.phases)
		out.insert(p.slaves.begin(), p.slaves.end());
	out.erase(0);
	return out;
}
uint32 luta_called_by(uint32 id) {
	for (const auto& [other, l] : g_luta)
		if (other != id && luta_calls(other).count(static_cast<int32>(id)) != 0)
			return other;
	return 0;
}
void luta_forget(uint32 id) {
	g_luta.erase(id);
	g_native.erase(id);
	if (const auto c = g_chats.find(id); c != g_chats.end()) {
		drop_chats(c->second);
		g_chats.erase(c);
	}
	recount();
}

int32 luta_type_in(const std::string& text) {
	const size_t at = text.compare(0, 2, "t=") == 0 ? 0 : text.find("|t=");
	return at == std::string::npos ? -1 : text[at + (at == 0 ? 2 : 3)] - '0';
}
int32 luta_type(uint32 id) {
	const auto l = g_luta.find(id);
	return l != g_luta.end() ? l->second.type : -1;
}
void luta_set_type(status_data& s, int32 type) {
	if (type < 0)
		return;
	s.class_ = type == 0 ? CLASS_NORMAL : CLASS_BOSS;
	s.mode = type == 2 ? s.mode | MD_MVP : s.mode & ~MD_MVP;
}

std::vector<std::shared_ptr<s_mob_skill>> luta_native(const s_mob_db& mob) { return native_ref(mob); }
std::string luta_native_text(const s_mob_db& mob) {
	std::string o;
	for (const auto& s : native_ref(mob))
		if (s != nullptr)
			o += (o.empty() ? "" : ";") + text_of(row_of(*s));
	return o.empty() ? "-" : o;
}
std::string luta_native_chats(const s_mob_db& mob) {
	std::string o;
	std::set<uint16> seen;
	for (const auto& s : native_ref(mob))
		if (s != nullptr && s->msg_id != 0 && seen.insert(s->msg_id).second)
			if (const std::shared_ptr<s_mob_chat> c = mob_chat_db.find(s->msg_id); c != nullptr)
				o += (o.empty() ? "\"" : ",\"") + std::to_string(s->msg_id) + "\":\"" + pct(c->msg) + "\"";
	return "{" + o + "}";
}
std::string luta_skills() {
	std::string o;
	for (const auto& [id, use] : known_skills()) {
		const std::shared_ptr<s_skill_db> s = skill_db.find(static_cast<uint16>(id));
		if (s == nullptr)
			continue;
		std::string desc;
		for (const char c : std::string(s->desc))
			desc += static_cast<unsigned char>(c) < 0x20 || static_cast<unsigned char>(c) > 0x7e || c == '"' || c == '\\' ? ' ' : c;
		o += (o.empty() ? "[" : ",[") + std::to_string(id) + ",\"" + std::string(s->name) + "\",\"" + desc + "\"," + std::to_string(use.lv) + "," + std::to_string(use.users) + "," + (grounded(id) ? "1," : "0,")
			+ std::to_string(std::max_element(use.targets.begin(), use.targets.end(), [](const auto& a, const auto& b) { return a.second < b.second; })->first) + "]";
	}
	return "[" + o + "]";
}

void luta_try(mob_data& md, const std::string& text) {
	s_try t;
	if (md.db == nullptr || !parse(static_cast<uint32>(md.mob_id), text, t.luta, false).empty())
		return;
	auto own = std::make_shared<s_mob_db>(*md.db);   // só deste monstro
	own->skill = t.luta.rows ? made(*t.luta.rows, t.chats) : native_ref(*md.db);
	const int32 type = t.luta.type >= 0 ? t.luta.type : mob_created(own->id) ? luta_type(own->id) : -1;
	luta_set_type(own->status, type);
	md.db = own;
	for (status_data* s : { md.base_status, &md.status })
		if (s != nullptr)
			luta_set_type(*s, type);
	rested(md);
	g_try[md.id] = std::move(t);
}
void luta_hit(mob_data& md) {
	if ((!g_any_phase && g_try.empty()) || md.status.hp == 0 || md.status.max_hp == 0)
		return;
	const s_luta* l = luta_of(md);
	if (l == nullptr || l->phases.empty())
		return;
	const auto cur = g_now.find(md.id);
	const int32 was = cur != g_now.end() ? cur->second.at : 0;
	int32 at = was;
	while (at < static_cast<int32>(l->phases.size()) && static_cast<int64>(md.status.hp) * 100 <= static_cast<int64>(md.status.max_hp) * l->phases[at].hp)
		++at;
	if (at > was)
		enter(md, *l, g_now[md.id], at);
}
void luta_on_spawn(mob_data& md) { g_now.erase(md.id); }
int32 luta_phase(const mob_data& md) {
	const auto n = g_now.find(md.id);
	return n != g_now.end() ? n->second.at : 0;
}

}  // namespace midgard
