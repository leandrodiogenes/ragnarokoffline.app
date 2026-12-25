// Midgard -- a vida de um NPC do editor (#1213, #1214): gestos (animação, emote e balão), virar para quem fala e andar.
//
// Campos do texto do NPC (npcedit.hpp), todos opcionais, nesta ordem:
//   o=<animação normal: grupo do .act, 1 a 30; sem o campo, parado>      u=1   vira para quem fala com ele e volta depois
//   i=<gesto ao clicar>   x=<gesto quando a conversa acaba>   v=1 sem som nenhum, ou v=<som>,<som>,... só esses calados (#1255; nomes do .act em encodeURIComponent)
//   j=<distância 1 a 14>.<para por quantos segundos, 0 a 60>.<1 olha para a pessoa>.<de novo com a mesma pessoa depois de s longe>,<gesto>,...
//     alguém chegou perto (#1238): ele para, olha e faz um dos gestos, sorteado. O formato antigo, j=<distância>.<gesto>, ainda é lido.
//   r=<a cada quantos segundos, 5 a 3600>.<0 em ordem | 1 sorteia>,<gesto>,<gesto>...   de tempos em tempos, só com gente perto
//   y=a.<ms por célula>.<pausa>,<x1>.<y1>,<x2>.<y2>                    anda sorteando pontos nesse retângulo
//   y=r.<ms por célula>.<pausa>.<c em círculo | v vai e volta>,<x>.<y>[.<pausa deste ponto>],...   anda de ponto em ponto
//     pausa: segundos, ou <mínimo>-<máximo> para sortear a cada parada (#1237). 0 = passa direto, sem parar.
// Gesto: <animação ou ->.<segundos: 0 toca uma vez, 1 a 60 repete, 99 enquanto conversa>.<emote ou ->.<texto do balão em encodeURIComponent, ou vazio>
//
// A animação é do client: "@@event npcpose <gid> <animação> <ms> <balão>" para quem está perto. ms 0 = uma vez, -1 = passa a ser a normal;
// animação -1 = volta à normal, -2 = só o balão, -3 = sem som (ms 1), com som (0) ou calado em parte (2: o client pergunta "vida"). Quem chega no mapa pergunta as normais com "@npcedui vida".
// No script: npcchamou; (vira, para de andar e faz o gesto de clicar) e npcpose(<animação>{,<segundos>{,<emote>{,"<balão>"}}}).
#pragma once

#include <map>
#include <string>
#include <utility>
#include <vector>

#include <common/cbasetypes.hpp>

class map_session_data;
struct npc_data;

namespace midgard {

struct s_gesture {
	int32 pose = -1, secs = 0, emote = -1;
	std::string text;                      // já decodificado
	bool any() const { return pose >= 0 || emote >= 0 || !text.empty(); }
};
struct s_span { int32 lo = 0, hi = 0; };   // segundos; lo -1 = o da rota
struct s_life {
	int32 base = 0, range = 0, stop = 0, again = 30, every = 0, speed = 200;
	bool turn = false, shuffle = false, circle = false, look = false, mute = false;
	std::string hush;                      // sons calados um a um, já no formato do campo v
	s_gesture click, bye;
	std::vector<s_gesture> moments, greets;
	s_span pause;
	std::vector<s_span> stops;             // rota: a pausa de cada ponto, na ordem de points
	char walk = '-';                       // a área, r rota
	std::vector<std::pair<int32, int32>> points;   // área: dois cantos
	bool any() const { return base != 0 || turn || click.any() || bye.any() || range != 0 || !moments.empty() || walk != '-'; }
};

bool gesture_parse(const std::string& s, s_gesture& o);
std::string gesture_text(const s_gesture& g);
/// "" = entendido. `f`: letra do campo -> valor.
std::string life_parse(std::map<std::string, std::string>& f, s_life& o);
std::string life_text(const s_life& o);
/// Dá para andar por ali? "" = sim.
std::string life_check(const s_life& o, int16 m, int32 x, int32 y);

/// O NPC `id` entrou no mundo com esta vida; `drop` antes de sair.
void npcvida_put(int32 id, npc_data& nd, const s_life& life);
void npcvida_drop(int32 id, npc_data* nd);
void npcvida_clear();
/// Um passo de todos (o timer chama a cada 500 ms).
void npcvida_tick();
/// Emenda o próximo trecho de quem passa direto pelo ponto (a cada 60 ms; só olha quem está andando assim).
void npcvida_flow();
/// npcchamou e npcpose.
void npcvida_click(int32 gid, map_session_data* sd);
void npcvida_gesture(int32 gid, const s_gesture& g);
/// [[gid,animação,som],...] dos NPCs do mapa com animação normal própria ou calados; som: 0 com, 1 sem nenhum, ou "a.wav,b.wav" os calados.
std::string npcvida_bases(int16 m);
/// Para o autoteste: "<conversando>.<andando>.<x>.<y>.<gestos feitos>".
std::string npcvida_debug(int32 id);
/// Só no autoteste: conta personagem sem conexão como gente por perto e guarda aqui o aviso, em vez de enviar.
extern bool npcvida_testing;
extern std::string npcvida_last;

}  // namespace midgard
