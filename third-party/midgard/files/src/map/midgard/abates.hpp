// MVPs por abates (épico 96, #1589): a contagem, a espera e o chefe vivo dos mapas em que o MVP só aparece depois de matar
// monstros. Antes cada script do rAthena guardava isso em variável de NPC e reiniciar o servidor zerava tudo.
//
// Regras (DEC-81):
//  - A contagem só volta a zero quando o chefe morre. Com ele vivo, nada conta; na espera, conta.
//  - Meta completa e espera vencida: o chefe nasce onde caiu o último monstro que contou.
//  - Só a morte por jogador, membro do grupo, companion ou bot encerra o ciclo. Sumiu de outro jeito (reinício do servidor,
//    @killmonster, @reloadscript, morte sem jogador): volta ao mesmo lugar, com o HP cheio. Vale para os mini-chefes do lhz_dun_n.
//  - Dracula of Rage e Awakened Ktullanux nascem pelos scripts deles; aqui só se garante que fiquem vivos até alguém matar.
//
// Um estado por mapa em `midgard_abates` (texto), gravado a cada 10 s quando muda e na hora quando um chefe nasce ou morre.
// Metas e esperas: tabela REGRAS do abates.cpp; `@midgard set abates meta_<mapa> <n>` e `espera_<mapa> <min>` mudam sem recompilar.
//
// O módulo só trabalha depois do abates_api("liga") do NPC `abates` (patches/cacadas/server/npc/cacadas_mvp.txt): é o mesmo mod que
// tira a contagem dos scripts (tools/gen_mvp.py). Sem ele valem os scripts do rAthena, e os dois nunca contam juntos.
//
// Script: abates_api("<op>"{, "<mapa>"}) -> número
//   liga | vez (com_d02_i: 0 Tao Gunka, 1 Wootan Defender) | feitos | total | espera (segundos que faltam) | vivo (id do chefe)
//   tira (o admin removeu o chefe: encerra o ciclo sem recompensa)
// Avisos ao NPC, sempre fora do mob_dead: abates::OnNasceu e abates::OnMorreu, com $@ab_map$, $@ab_mob, $@ab_gid,
//   $@ab_volta (1 = voltou depois de sumir ou de reiniciar) e $@ab_quem$ (quem matou).
//   acesso (de quem está no script: 1 = pode entrar) | x, y (onde o chefe está agora)
// Janela: @abatesui <req> lista -> ok|{"now":unix,"gm":0|1,"q":0|1,"l":[<mapa>,...]}   @abatesui <req> mapa <mapa> -> ok|<mapa>
//   A lista leva também "nm":[[chefe,"nome",carta (0 = sem)],...] de todos os que podem nascer.
//   @abatesui <req> quest <0|1> -> como a lista   só GM; 1 = o bot e o Ir caçar também pedem a quest do mapa (padrão 0: só o nível)
//   @abatesui <req> cfg <mapa> <meta> <espera em min> -> ok|<mapa>   só GM; -1 volta ao padrão
//   <mapa> = {"m":nome,"c":1 se a meta é por tipo,"meta":n,"rod":rodadas,"ch":% por abate com a meta completa,"t":[[tipo,abates,rodadas
//   completas,mini-chefe vivo],...],"f":feitos,"n":total,"e":fim da espera (unix, 0 = sem),"em":espera em min,"b":[chefe,x,y] ou 0,
//   "bs":[quem pode nascer agora],"u":última morte (unix),"z":vezes que o chefe caiu,"pm" e "pe":meta e espera padrão,"a":"por que não entra"}
// Avisos: @@event cacadas abates <mapa> a quem está no mapa, no máximo 1 por segundo e só quando muda;
//   @@event cacadas abaviso <quase|nasceu> <mapa> <chefe> a todos (faltam 10%, ou o chefe nasceu; o do lhz_dun_n sai pelas Caçadas).
// GM: @abates | @abates soma <mapa> <n> | zera <mapa> | espera <mapa> <min>
#pragma once

#include <string>
#include <vector>

#include <common/cbasetypes.hpp>

struct block_list;
struct mob_data;
class map_session_data;

namespace midgard {

void abates_init();
void abates_final();

/// mob_dead, na morte de verdade: `first` é quem tem o direito ao loot, `src` quem deu o golpe.
void abates_morte(const mob_data& md, const map_session_data* first, const block_list* src, bool por_script);
/// mob_spawn: guarda o Dracula e o Ktullanux que os scripts deles criam.
void abates_nasceu(const mob_data& md);

int64 abates_api(const std::string& op, const std::string& mapa, const map_session_data* sd = nullptr);
int32 abates_ui(int32 fd, map_session_data* sd, const char* message);

/// O que o Auto Caça precisa saber de um mapa (#1593).
struct s_abates_bot {
	int16 m = -1;
	bool vivo = false;             // o chefe está no mapa
	int32 chefe = 0;               // ele, ou o primeiro que pode nascer
	int32 ciclos = 0;              // sobe a cada chefe morto
	int64 espera = 0;              // segundos que faltam
	bool sem_espera = false;       // o mapa não tem espera (Moonlight)
	int64 fim = 0;                 // última morte (unix)
	int64 falta = 0;               // abates que faltam
	std::vector<int32> alvos;      // o chefe vivo; senão os mini-chefes e os tipos que ainda contam
	std::string acesso;            // por que o personagem não pode entrar ("" = pode)
};
bool abates_bot(const map_session_data& sd, const std::string& mapa, s_abates_bot& o);
std::vector<std::string> abates_mapas();
/// `mob` é um dos chefes por abates de `mapa`?
bool abates_chefe(const std::string& mapa, int32 mob);
int32 abates_cmd(int32 fd, map_session_data* sd, const char* message);

// ---- só para o selftest
/// O que o relógio faz a cada segundo, com a hora dada (unix).
void abates_passo(int64 agora);
/// Estado gravável do mapa, como vai para o banco.
std::string abates_texto(const std::string& mapa);
/// Esquece o que está na memória e lê o banco de novo, como num reinício.
void abates_rele();

}  // namespace midgard
