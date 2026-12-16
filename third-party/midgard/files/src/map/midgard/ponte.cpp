// Midgard -- Ponte por pacote (épico 53, #773). Protocolo e aperto de mão em ponte.hpp.

#include "ponte.hpp"

#include <algorithm>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <deque>
#include <string>
#include <unordered_map>

#include <common/socket.hpp>
#include <common/strlib.hpp>

#include "../atcommand.hpp"
#include "../clif.hpp"
#include "../map.hpp"
#include "../pc.hpp"
#include "midgard.hpp"
#include "observatory.hpp"

namespace midgard {

namespace {

constexpr const char* VERSION = "1";
constexpr size_t HEAD = 10;              ///< cabeçalho do ZC_UI_REPLY
constexpr size_t CHUNK = 60000;          ///< corpo por pacote: socket_max_client_packet é 65535 nesta packetver
constexpr size_t MAX_REPLY = 512 * 1024; ///< acima disso, erro (o servidor guarda até 1 MB pendente por sessão)
constexpr uint32 READ_BUFFER = 32 * 1024;///< leitura da sessão depois do aperto de mão (rAthena: pacote do client até 32 KB)
constexpr size_t MAX_PENDING = 64;       ///< pedidos por pacote ainda sem resposta (NPC e @@reply à mão respondem pelo chat)
constexpr size_t CMD_LEN = 24;

enum e_code : uint8 { CODE_OK = 0, CODE_UNKNOWN = 1, CODE_NOT_ALLOWED = 2, CODE_TOO_BIG = 3, CODE_OFF = 4 };
enum e_flag : uint8 { FLAG_MORE = 1, FLAG_ERROR = 2 };

/// Comandos de janela que podem ir pelo pacote; cada um liga com `@midgard set ponte <comando> 1`.
/// Padrão: só o Atlas (POC). Os outros entram na #774.
const char* const COMMANDS[] = { "atlasui", "albui", "arsui", "bestui", "bossui", "caixa", "caixasui", "cardui", "cdata", "classeui",
	"compui", "dpsui", "forgeui", "guardui", "legui", "lootui", "obsui", "questui", "recui", "skillui", "statui", "treinoui" };

struct s_session {
	uint32 account = 0, chr = 0, login = 0;
	std::deque<uint32> pending;
};

std::unordered_map<int32, s_session> g_sessions;

bool allowed(const char* cmd) {
	for (const char* c : COMMANDS)
		if (std::strcmp(c, cmd) == 0)
			return config_int("ponte", c, std::strcmp(c, "atlasui") == 0 ? 1 : 0) != 0;
	return false;
}

bool same(const s_session& s, const map_session_data& sd) {
	return s.account == sd.status.account_id && s.chr == sd.status.char_id && s.login == sd.login_id1;
}

/// Sessão da ponte deste fd; cria (ou recomeça, se o fd agora é de outro login) quando `open`.
s_session* session_of(const int32 fd, const map_session_data& sd, bool open) {
	auto it = g_sessions.find(fd);
	if (it != g_sessions.end() && same(it->second, sd))
		return &it->second;
	if (!open) {
		if (it != g_sessions.end())
			g_sessions.erase(it);
		return nullptr;
	}
	s_session& s = g_sessions[fd];
	s = s_session{ sd.status.account_id, sd.status.char_id, sd.login_id1, {} };
	if (session_isActive(fd))  // pedido grande vira erro explícito em vez de derrubar a conexão (RFIFO de 2 KB)
		realloc_fifo(fd, READ_BUFFER, static_cast<uint32>(session[fd]->max_wdata));
	return &s;
}

map_session_data* player_of(const int32 fd) {
	if (fd <= 0 || !session_isActive(fd))
		return nullptr;
	return static_cast<map_session_data*>(session[fd]->session_data);
}

void send_packet(const int32 fd, uint32 req, uint8 flags, uint8 code, const char* data, size_t n) {
	const size_t len = HEAD + n;
	WFIFOHEAD(fd, len);
	WFIFOW(fd, 0) = PONTE_ZC_REPLY;
	WFIFOW(fd, 2) = static_cast<uint16>(len);
	WFIFOL(fd, 4) = req;
	WFIFOB(fd, 8) = flags;
	WFIFOB(fd, 9) = code;
	if (n > 0)
		std::memcpy(WFIFOP(fd, HEAD), data, n);
	WFIFOSET(fd, len);
}

void fail(const int32 fd, uint32 req, e_code code, const char* text) {
	send_packet(fd, req, FLAG_ERROR, code, text, std::strlen(text));
}

void forget(s_session& s, uint32 req) {
	s.pending.erase(std::remove(s.pending.begin(), s.pending.end(), req), s.pending.end());
}

}  // namespace

int32 ponte_ui(const int32 fd, map_session_data* sd, const char* message) {
	char req[16] = "", verb[16] = "";
	if (sd == nullptr || message == nullptr || std::sscanf(message, "%15[0-9] %15s", req, verb) != 2)
		return -1;
	if (std::strcmp(verb, "hello") != 0) {
		ui_reply(fd, req, "err|Pedido desconhecido.");
		return 0;
	}
	std::string out;
	if (!ready() || config_int("ponte", "enabled", 1) == 0) {
		session_of(fd, *sd, false);
		out = "off";
	} else {
		session_of(fd, *sd, true);
		out = std::string(VERSION) + "|";
		bool first = true;
		for (const char* c : COMMANDS)
			if (allowed(c)) {
				out += (first ? "" : ",") + std::string(c);
				first = false;
			}
	}
	ui_reply(fd, req, out);  // pelo chat: o pedido do aperto de mão veio por ele
	return 0;
}

void ponte_request(const int32 fd, map_session_data* sd) {
	if (sd == nullptr)
		return;
	const uint16 len = RFIFOW(fd, 2);
	if (len < 8 + CMD_LEN)
		return;
	const uint32 req = RFIFOL(fd, 4);
	char cmd[CMD_LEN + 1];
	safestrncpy(cmd, RFIFOCP(fd, 8), sizeof(cmd));
	std::string body(RFIFOCP(fd, 8 + CMD_LEN), len - 8 - CMD_LEN);
	body.erase(std::find(body.begin(), body.end(), '\0'), body.end());

	s_session* s = session_of(fd, *sd, true);
	if (!ready() || config_int("ponte", "enabled", 1) == 0) {
		fail(fd, req, CODE_OFF, "A ponte por pacote está desligada no servidor.");
		return;
	}
	if (!allowed(cmd)) {
		fail(fd, req, CODE_NOT_ALLOWED, "Este comando não está liberado para a ponte por pacote.");
		return;
	}
	// Até a #775 o pedido passa pelo is_atcommand, que tem buffers de CHAT_SIZE_MAX.
	const std::string text = "@" + std::string(cmd) + " " + std::to_string(req) + (body.empty() ? "" : " " + body);
	if (text.size() >= CHAT_SIZE_MAX - 1) {
		fail(fd, req, CODE_TOO_BIG, "Pedido grande demais para este comando.");
		return;
	}
	s->pending.push_back(req);
	if (s->pending.size() > MAX_PENDING)
		s->pending.pop_front();
	if (!is_atcommand(fd, sd, text.c_str(), 1)) {
		forget(*s, req);
		fail(fd, req, CODE_UNKNOWN, "Comando desconhecido ou sem permissão.");
	}
}

bool ponte_reply(const int32 fd, const char* req, const std::string& payload) {
	map_session_data* sd = player_of(fd);
	if (sd == nullptr || req == nullptr)
		return false;
	s_session* s = session_of(fd, *sd, false);
	if (s == nullptr)
		return false;
	char* end = nullptr;
	const unsigned long id = std::strtoul(req, &end, 10);
	if (end == req || *end != '\0')
		return false;
	auto it = std::find(s->pending.begin(), s->pending.end(), static_cast<uint32>(id));
	if (it == s->pending.end())
		return false;
	s->pending.erase(it);
	if (payload.size() > MAX_REPLY) {
		fail(fd, static_cast<uint32>(id), CODE_TOO_BIG, "Resposta grande demais para a ponte.");
		return true;
	}
	size_t at = 0;
	do {
		const size_t n = std::min(CHUNK, payload.size() - at);
		const bool more = at + n < payload.size();
		send_packet(fd, static_cast<uint32>(id), more ? FLAG_MORE : 0, CODE_OK, payload.data() + at, n);
		at += n;
	} while (at < payload.size());
	return true;
}

}  // namespace midgard
