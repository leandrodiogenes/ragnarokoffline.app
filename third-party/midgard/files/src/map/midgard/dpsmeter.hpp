// Medidor de DPS nativo (épico 36, #603/#605): o que só o servidor sabe de cada golpe do jogador.
//
// A janela (patches/DpsWindow.js) conta golpes, dano, críticos e erros pelos pacotes que o client já recebe. Aqui fica só
// o que o client não vê: o SP/AP gasto de verdade em cada uso de skill, o elemento do golpe e o multiplicador elemental,
// quanto a DEF/MDEF cortou, o dano além da vida e as ondas de vida do Campo de Treino.
//
// Protocolo: @dpsui <req> on [ocioso em s] | off | reset → "ok|1". Ligado, o servidor empurra 1x/s, só quando houve golpe:
//   @@event dps d <seq> <i>/<n> <parte>      (partes juntas por ';', cada mensagem cabe no chat)
//   s <skill> <usos> <sp> <ap> <elemento> <mult%> <cortado> <erros> <além da vida> <antes da defesa>
//   w <ondas vencidas> <ondas>                (dummy do Campo de Treino com vida ×N)
//   t <monstro> <def> <mdef> <elemento>       (último alvo)
// Nada vai por golpe. A soma recomeça depois de <ocioso> s sem golpe (a mesma regra da luta da janela) ou no reset.
//
// Desligado (#614): @dpsui <req> power 0|1. Com 0 o personagem sai de tudo daqui (janela, medida do Sugerir e o Testar
// rotação): os ganchos saem logo no começo. O client manda power 0 a cada mapa enquanto o Medidor estiver desligado.
//
// Medida para o Sugerir do Auto Caça (#605): dps_measured() devolve o dano médio real por uso de cada skill contra um tipo
// de monstro (raça/tamanho), guardado por personagem.
#pragma once

#include <map>

#include <common/cbasetypes.hpp>
#include <string>

class map_session_data;
struct block_list;
struct Damage;

namespace midgard {

void dpsmeter_init();
void dpsmeter_final();
int32 dps_ui(int32 fd, map_session_data* sd, const char* message);

/// Começo e fim de um battle_calc_attack (ganchos no battle.cpp). Fora de luta medida não faz nada.
struct dps_scope {
	dps_scope(block_list* src, block_list* target, uint16 skill_id);
	~dps_scope();
	void done(const Damage& d);
	bool mine = false;
};
/// battle_calc_defense_reduction: guarda o dano antes e soma o que a DEF cortou.
struct dps_def_scope {
	explicit dps_def_scope(Damage* wd);
	~dps_def_scope();
	Damage* wd;
	int64 before;
};
/// MDEF da Renewal (conta feita em linha no battle_calc_magic_attack).
void dps_def_cut(int64 cut);
/// battle_attr_fix: elemento do golpe e o multiplicador da tabela.
void dps_attr(block_list* src, int32 atk_elem, int32 ratio);
/// skill_consume_requirement: um uso de skill e o SP/AP gasto.
void dps_cast(map_session_data& sd, uint16 skill_id, int32 sp, int32 ap);

/// #1730: ensaio de dano do Auto Caça. Ligado, o battle_calc_damage devolve o dano sem gastar os status do alvo.
extern bool g_ensaio;

/// #605: dano médio por uso medido (0 = sem medida suficiente) da skill contra monstros desta raça e tamanho.
int64 dps_measured(uint32 char_id, uint16 skill_id, int32 race, int32 size, int32* uses = nullptr);
/// #605: raça e tamanho do último monstro em que o personagem bateu (o tipo que o Sugerir usa). false = nenhum ainda.
bool dps_last_target(uint32 char_id, int32& race, int32& size);
/// Todo o dano já medido do personagem, por skill usada (o ataque normal não entra).
std::map<uint16, int64> dps_uso(uint32 char_id);

}  // namespace midgard
