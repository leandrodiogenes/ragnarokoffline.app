// Depósito (s_storage) em partes entre char-server e map-server. Doc: ro-source/MOCHILA-PROJECT.md.
//
// Um pacote leva no máximo 65.535 bytes e o s_storage pode passar disso. Quem envia manda as partes
// (CMD_MAP_TO_CHAR / CMD_CHAR_TO_MAP) e LOGO DEPOIS o pacote original (0x308b, 0x388a, 0x3019, 0x3818)
// só com o cabeçalho. Quem recebe junta as partes por conexão e o pacote original pega o resultado com
// take(). O TCP mantém a ordem. Os slots vazios do fim não viajam.
//   <cmd>.W <len>.W <início>.L <total>.L <bytes>.?B
#pragma once

#include <algorithm>
#include <cstddef>
#include <cstring>
#include <unordered_map>
#include <vector>

#include "cbasetypes.hpp"
#include "mmo.hpp"
#include "showmsg.hpp"
#include "socket.hpp"

namespace storage_stage {

constexpr uint16 CMD_MAP_TO_CHAR = 0x308d;
constexpr uint16 CMD_CHAR_TO_MAP = 0x388d;
constexpr size_t HEADER = 12, CHUNK = 32000;

static_assert(sizeof(s_storage::u) == sizeof(s_storage::u.items_storage), "a Kafra tem de ser o maior membro da união");

struct s_buffer {
	std::vector<uint8> data;
	size_t total = 0;
};

inline std::unordered_map<int32, s_buffer> g_in;

inline void send(int32 fd, uint16 cmd, const s_storage& stor) {
	size_t n = MAX_STORAGE;
	while (n > 0 && stor.u.items_storage[n - 1].nameid == 0)
		--n;
	const size_t total = offsetof(s_storage, u) + n * sizeof(struct item);
	const uint8* src = reinterpret_cast<const uint8*>(&stor);
	for (size_t at = 0; at < total; at += CHUNK) {
		const size_t len = std::min(CHUNK, total - at);
		WFIFOHEAD(fd, HEADER + len);
		WFIFOW(fd, 0) = cmd;
		WFIFOW(fd, 2) = static_cast<uint16>(HEADER + len);
		WFIFOL(fd, 4) = static_cast<uint32>(at);
		WFIFOL(fd, 8) = static_cast<uint32>(total);
		std::memcpy(WFIFOP(fd, HEADER), src + at, len);
		WFIFOSET(fd, HEADER + len);
	}
}

inline void receive(int32 fd) {
	const size_t len = RFIFOW(fd, 2), at = RFIFOL(fd, 4), total = RFIFOL(fd, 8);
	s_buffer& b = g_in[fd];
	if (at == 0) {
		b.data.clear();
		b.total = total;
	}
	if (len < HEADER || total > sizeof(s_storage) || total != b.total || at != b.data.size() || at + (len - HEADER) > total) {
		ShowError("storage_stage: parte fora de ordem ou grande demais (inicio %zu, total %zu, recebido %zu).\n", at, total, b.data.size());
		b.data.clear();
		b.total = 0;
		return;
	}
	b.data.insert(b.data.end(), RFIFOP(fd, HEADER), RFIFOP(fd, HEADER) + (len - HEADER));
}

/// Entrega o depósito completo. false = faltou parte; `out` fica zerado e o chamador não pode usá-lo.
inline bool take(int32 fd, s_storage& out) {
	s_buffer& b = g_in[fd];
	const bool ok = b.total >= offsetof(s_storage, u) && b.data.size() == b.total;
	std::memset(static_cast<void*>(&out), 0, sizeof(out));
	if (ok)
		std::memcpy(static_cast<void*>(&out), b.data.data(), b.total);
	else
		ShowError("storage_stage: deposito incompleto (%zu de %zu bytes).\n", b.data.size(), b.total);
	b.data.clear();
	b.total = 0;
	return ok;
}

}  // namespace storage_stage
