// Midgard -- NPC que atende um ofício (#1437): com "Fazer só com o NPC" ligado, a Alquimia, a Cozinha e o Ferreiro só fabricam depois de falar com ele e enquanto
// o personagem está por perto. As janelas continuam abrindo de qualquer lugar. O ofício é marcado no Editor de NPCs (campo O, npcedit.hpp).
//
// Ofício novo: uma linha em OFICIOS (aqui) e uma em OFICIOS (NpcTexto.js); no módulo dele, a chave de configuração "npc", oficio_recusa() antes de
// fabricar e oficio_json() na resposta da janela. No client, OficioKit.npc() desenha o resto.
//
// No script: npcoficio; (o NPC do editor atende o que está marcado nele) ou npcoficio "alquimia,cozinha"; (qualquer outro NPC).
// Avisos à janela: "@@event <ofício> npc 1" ao falar com ele, "@@event <ofício> npc 0" ao sair de perto.
#pragma once

#include <string>
#include <vector>

#include <common/cbasetypes.hpp>

class map_session_data;

namespace midgard {

struct s_oficio {
	const char* key;      ///< também é o nome do módulo e do evento da janela
	const char* quem;     ///< como o jogador o chama
	const char* janela;   ///< registro do JanelaHub: o NPC que abre esta janela já nasce com o ofício
};
constexpr s_oficio OFICIOS[] = { { "alquimia", "alquimista", "Alquimia" }, { "cozinha", "cozinheiro", "Cozinha" }, { "ferreiro", "ferreiro", "Ferreiro" }, { "tecelao", "tecelão", "Tecelao" }, { "encantador", "encantador", "Encantador" } };
constexpr int32 OFICIO_PERTO = 15;   ///< células entre o personagem e o NPC

const s_oficio* oficio_of(const std::string& key);
/// "alquimia,cozinha" -> lista. false = ofício desconhecido ou repetido.
bool oficio_lista(const std::string& text, std::vector<std::string>& out);

/// npcoficio: o NPC `gid` passou a atender este personagem. `text` vazio = os ofícios marcados no editor.
void oficio_falou(int32 gid, map_session_data* sd, const std::string& text);
bool oficio_liberado(const map_session_data& sd, const std::string& key);
/// "" = pode fabricar. `so_npc` = a configuração do módulo.
std::string oficio_recusa(const map_session_data& sd, const std::string& key, bool so_npc);
/// {"on":0|1,"ok":0|1,"l":[["nome","mapa",x,y],...]}: até 5 NPCs do editor que atendem, os deste mapa primeiro.
std::string oficio_json(const map_session_data& sd, const std::string& key, bool so_npc);
/// Avisa quem se afastou do NPC (o timer do npcedit chama a cada 3 s).
void oficio_tick();
void oficio_clear();

}  // namespace midgard
