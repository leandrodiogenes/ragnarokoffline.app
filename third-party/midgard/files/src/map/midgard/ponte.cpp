// Midgard -- Ponte por pacote (épico 53, #773). Protocolo e aperto de mão em ponte.hpp.

#include "ponte.hpp"

#include <algorithm>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <deque>
#include <string>
#include <unordered_map>
#include <vector>

#include <common/socket.hpp>
#include <common/strlib.hpp>

#include "../atcommand.hpp"
#include "../clif.hpp"
#include "../map.hpp"
#include "../pc.hpp"
#include "midgard.hpp"
#include "observatory.hpp"

/// custom/atcommand.inc (apply-midgard.py): roda o comando com o texto inteiro, com as checagens do is_atcommand (#775).
bool midgard_ponte_exec(const int32 fd, map_session_data* sd, const char* command, const char* params);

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

constexpr size_t MAX_PARTS = 4096;       ///< pedaços de @@reply guardados por pedido (Kafra no Mercado: ~1.600)

struct s_session {
	uint32 account = 0, chr = 0, login = 0;
	std::deque<uint32> pending;
	/// Pedido por pacote respondido em linhas @@reply (NPC ou C++ montado à mão): pedaços até chegar o último.
	struct s_parts { std::vector<std::string> text; std::vector<bool> got; size_t left = 0; };
	std::unordered_map<uint32, s_parts> parts;
	/// Corpo do último pedido por pacote, para o uibody(<req>) do NPC (#775).
	uint32 body_req = 0;
	std::string body;
};

std::unordered_map<int32, s_session> g_sessions;

/// Todo comando de janela vai pelo pacote (#774); `@midgard set ponte <comando> 0` tira um, `ponte todos 0` tira todos.
bool allowed(const char* cmd) {
	if (cmd[0] == '\0' || std::strcmp(cmd, "ponteui") == 0)
		return false;
	for (const char* c = cmd; *c != '\0'; ++c)
		if (!ISALNUM(*c) && *c != '_')
			return false;
	const int64 one = config_int("ponte", cmd, -1);
	return one >= 0 ? one != 0 : config_int("ponte", "todos", 1) != 0;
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

}  // namespace

void ponte_rebind(const int32 fd, const map_session_data& sd) {
	auto it = g_sessions.find(fd);
	if (it == g_sessions.end())
		return;
	it->second.account = sd.status.account_id;
	it->second.chr = sd.status.char_id;
	it->second.login = sd.login_id1;
}

namespace {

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

/// Resposta inteira, em pacotes de até CHUNK com a marca "continua".
void send_reply(const int32 fd, uint32 req, const std::string& payload) {
	if (payload.size() > MAX_REPLY) {
		fail(fd, req, CODE_TOO_BIG, "Resposta grande demais para a ponte.");
		return;
	}
	size_t at = 0;
	do {
		const size_t n = std::min(CHUNK, payload.size() - at);
		const bool more = at + n < payload.size();
		send_packet(fd, req, more ? FLAG_MORE : 0, CODE_OK, payload.data() + at, n);
		at += n;
	} while (at < payload.size());
}

/// 0x0CF2: W id, W len, char cmd[24], corpo.
void send_event(const int32 fd, const char* cmd, size_t cmd_len, const char* body, size_t n) {
	const size_t len = 4 + CMD_LEN + n;
	WFIFOHEAD(fd, len);
	WFIFOW(fd, 0) = PONTE_ZC_EVENT;
	WFIFOW(fd, 2) = static_cast<uint16>(len);
	std::memset(WFIFOP(fd, 4), 0, CMD_LEN);
	std::memcpy(WFIFOP(fd, 4), cmd, std::min(cmd_len, CMD_LEN - 1));
	if (n > 0)
		std::memcpy(WFIFOP(fd, 4 + CMD_LEN), body, n);
	WFIFOSET(fd, len);
}

void forget(s_session& s, uint32 req) {
	s.pending.erase(std::remove(s.pending.begin(), s.pending.end(), req), s.pending.end());
	s.parts.erase(req);
}

/// Tira o pedido da fila; false se ele não veio por pacote (ou já saiu da fila).
bool take(s_session& s, uint32 req) {
	auto it = std::find(s.pending.begin(), s.pending.end(), req);
	if (it == s.pending.end())
		return false;
	s.pending.erase(it);
	return true;
}

/// `@@reply <req> <parte>/<total> <texto>` de um pedido que veio por pacote: guarda o pedaço e, com todos, manda a resposta.
bool reply_line(const int32 fd, s_session& s, const char* line) {
	char* end = nullptr;
	const unsigned long req = std::strtoul(line, &end, 10);
	if (end == line || *end != ' ')
		return false;
	const char* p = end + 1;
	const unsigned long part = std::strtoul(p, &end, 10);
	if (end == p || *end != '/')
		return false;
	p = end + 1;
	const unsigned long total = std::strtoul(p, &end, 10);
	if (end == p || (*end != ' ' && *end != '\0') || part < 1 || part > total || total > MAX_PARTS)
		return false;
	const uint32 id = static_cast<uint32>(req);
	if (std::find(s.pending.begin(), s.pending.end(), id) == s.pending.end())
		return false;  // pedido do chat: a linha segue pelo chat
	s_session::s_parts& got = s.parts[id];
	if (got.text.size() != total) {
		got.text.assign(total, std::string());
		got.got.assign(total, false);
		got.left = total;
	}
	got.text[part - 1] = *end == ' ' ? std::string(end + 1) : std::string();
	if (!got.got[part - 1]) {
		got.got[part - 1] = true;
		--got.left;
	}
	if (got.left > 0)
		return true;
	std::string payload;
	for (const std::string& g : got.text)
		payload += g;
	take(s, id);
	s.parts.erase(id);
	send_reply(fd, id, payload);
	return true;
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
		// "*" = todo comando (#774); um desligado com `@midgard set ponte <cmd> 0` responde "não liberado" e o client volta ao chat.
		out = std::string(VERSION) + "|" + (config_int("ponte", "todos", 1) != 0 ? "*" : "");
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
	s->pending.push_back(req);
	if (s->pending.size() > MAX_PENDING) {
		s->parts.erase(s->pending.front());
		s->pending.pop_front();
	}
	s->body_req = req;
	s->body = body;
	// Pedido que cabe no chat: is_atcommand, o mesmo caminho do comando digitado. Maior (#775): o texto inteiro,
	// com as mesmas checagens, pelo midgard_ponte_exec (o is_atcommand tem buffers de CHAT_SIZE_MAX).
	const std::string command = "@" + std::string(cmd);
	const std::string params = std::to_string(req) + (body.empty() ? "" : " " + body);
	const std::string text = command + " " + params;
	const bool done = text.size() < CHAT_SIZE_MAX - 1 ? is_atcommand(fd, sd, text.c_str(), 1)
		: midgard_ponte_exec(fd, sd, command.c_str(), params.c_str());
	if (!done) {
		forget(*s, req);
		fail(fd, req, CODE_UNKNOWN, "Comando desconhecido ou sem permissão.");
	}
}

std::string ponte_body(map_session_data* sd, uint32 req) {
	if (sd == nullptr)
		return "";
	s_session* s = session_of(sd->fd, *sd, false);
	return s != nullptr && s->body_req == req ? s->body : "";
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
	if (end == req || *end != '\0' || !take(*s, static_cast<uint32>(id)))
		return false;
	s->parts.erase(static_cast<uint32>(id));
	send_reply(fd, static_cast<uint32>(id), payload);
	return true;
}

bool ponte_line(const int32 fd, const char* line) {
	if (line == nullptr || line[0] != '@' || line[1] != '@')
		return false;
	const bool is_reply = std::strncmp(line, "@@reply ", 8) == 0, is_event = std::strncmp(line, "@@event ", 8) == 0;
	if (!is_reply && !is_event)
		return false;
	map_session_data* sd = player_of(fd);
	if (sd == nullptr)
		return false;
	s_session* s = session_of(fd, *sd, false);
	if (s == nullptr)
		return false;  // sem aperto de mão: client antigo, tudo pelo chat
	if (is_reply)
		return reply_line(fd, *s, line + 8);
	if (config_int("ponte", "eventos", 1) == 0)
		return false;
	const char* name = line + 8;
	size_t n = 0;
	while (name[n] != '\0' && name[n] != ' ')
		++n;
	if (n == 0 || n >= CMD_LEN)
		return false;
	const char* body = name[n] == ' ' ? name + n + 1 : name + n;
	send_event(fd, name, n, body, std::strlen(body));
	return true;
}

}  // namespace midgard
