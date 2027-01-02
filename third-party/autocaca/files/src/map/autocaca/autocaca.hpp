// Auto Caca -- bot nativo do servidor (substitui o mod huntcraft).
// Projeto: ro-source/BOT-PROJECT.md. Aplicado por scripts/apply-autocaca.py.
#pragma once

#include <common/cbasetypes.hpp>
#include <string>
#include <utility>
#include <vector>

class map_session_data;
struct npc_data;

/// Versao do modulo, mostrada pelo @bot ping.
#define AUTOCACA_VERSION "0.9.19-f9b5"

/// Corpo do comando @bot (cacar, semdano, ping, ir, explorar, parar, rota, status, mapa).
int32 autocaca_atcommand(const int32 fd, map_session_data* sd, const char* message);

/// Comando @botui <id> get|set|on|off|menu: a ponte da janela BotWindow (respostas @@reply,
/// status em @@event botui).
int32 autocaca_ui_atcommand(const int32 fd, map_session_data* sd, const char* message);

/// O jogador mandou andar/atacar/usar skill pelo cliente: o bot pausa e volta sozinho.
/// Chamado pelos ganchos que o apply-autocaca.py poe no clif.cpp.
void autocaca_on_manual(map_session_data* sd);

/// #606 Testar a rotacao (Campo de Treino + Medidor de DPS): caca so o monstro mob_id no mapa atual. full = o rodizio salvo;
/// senao so as habilidades da lista (vazia = so ataque basico). Nada e salvo: a config volta sozinha no proximo "cacar".
bool autocaca_test_begin(map_session_data* sd, int32 mob_id, const std::vector<uint16>& skills, bool full);
/// Fim de uma etapa do teste: para o bot sem mensagem.
void autocaca_test_end(map_session_data* sd);
/// Autoteste (#1454): roda um turno do bot agora e devolve o que ele está fazendo.
std::string autocaca_test_turno(map_session_data* sd, int64 mais = 0);   // `mais` = ms adiante do relogio
/// Autoteste (#1607 a #1610): a luta de verdade (fora do modo treino) contra estes monstros; "abates|alvo|estado"; e o Sugerir, com
/// ou sem o preparo ligado.
void autocaca_test_want(map_session_data* sd, const std::vector<int32>& want);
std::string autocaca_test_placar(map_session_data* sd);
/// Testes: o diagnostico do rodizio, "skill:vezes(motivo xN ...)" (#1745).
std::string autocaca_test_diag(map_session_data* sd);
/// Testes: o que cada habilidade vale contra o alvo, "skill:dano/aproveitado/preso/recarga" (#1730).
std::string autocaca_test_peso(map_session_data* sd);
/// Testes: liga "ignorar o elemento" numa habilidade do bot (#1730).
void autocaca_test_noele(map_session_data* sd, uint16 id);
/// Autoteste (#1626): grava `nova` na lista do mapa como as cacadas faziam e devolve "desmarcados|alvos da cacada|Cacar MVPs".
std::string autocaca_test_lista(map_session_data* sd, const char* nova = nullptr);
std::string autocaca_test_sugerir(map_session_data* sd, bool measured, bool prep);
/// Autoteste (#1592, #1593): anda a caca de MVPs, chefes e abates ate `now` e devolve "fase|mapa|alvos|" + a resposta do mvph.
std::string autocaca_test_caca(map_session_data* sd, int64 now);
/// Habilidades ligadas do rodizio salvo (aba Ataque), na ordem.
std::vector<uint16> autocaca_rotation(map_session_data* sd);

/// Grupo de personagens (#789): liga a caca num membro sem client com a config dele. seguir = fora da luta fica perto de quem
/// voce controla (midgard::grupo_lider_de, sem precisar de party). Cidade e mapa sem grade recusam (false). Sem mensagem.
bool autocaca_grupo_cacar(map_session_data* sd, bool seguir);
/// #806: papel do personagem no Auto Caça, "jogo" (você joga com ele) ou "membro" (bot do grupo); cada um com a sua configuração.
void autocaca_papel(map_session_data* sd, const char* papel);
/// #823: quem você assume caçando como membro continua caçando, agora como o seu bot (sem desligar). true = estava caçando.
bool autocaca_grupo_assumir(map_session_data* sd, bool seguir);
/// #1780: o bot do membro caca so estes monstros, enquanto estiver ligado (a lista salva do mapa nao muda).
void autocaca_grupo_foco(map_session_data* sd, const std::vector<int32>& mobs);
/// #1553/#1561: fica onde esta e so se defende. false em cidade ou mapa sem grade.
bool autocaca_grupo_guardar(map_session_data* sd);
/// #1561: o alvo do bot passa a ser este monstro (ordem "todos no meu alvo").
bool autocaca_grupo_alvo(map_session_data* sd, int32 gid);
/// Quem `sd` esta atacando (o bot ou voce), ou 0.
int32 autocaca_alvo(const map_session_data* sd);
/// O bot sabe andar neste mapa?
bool autocaca_mapa_ok(int16 m);
/// Missao do Grupo (#1586): caca de MVPs (1), chefes (2) ou por abates (3) com a lista da missao. reserva = sem alvo vivo, vai ao mapa
/// de fallback dele; senao espera parado (quem leva ao descanso e a missao).
bool autocaca_missao_cacar(map_session_data* sd, int32 tipo, const std::string& lista, int32 modo, bool reserva);
/// -1 sem caca de missao, 0 escolhendo ou esperando, 1 a caminho ou cacando; e o monstro da vez.
int32 autocaca_missao_fase(int32 char_id);
int32 autocaca_missao_alvo(int32 char_id);
/// Cacando, com um teleporte da caca pendente ou no preparo.
bool autocaca_em_movimento(int32 char_id);
/// #1883: a dungeon acabou (vitoria ou derrota): desliga o bot de quem joga, para ele nao sair da sala (preparo) com o resultado na tela.
void autocaca_fim_dungeon(map_session_data* sd);
/// Larga a caca da missao; sem client, para tambem o bot.
void autocaca_missao_parar(map_session_data* sd);
/// Para a caca do membro (sem mensagem).
void autocaca_grupo_parar(map_session_data* sd);
/// #842: a fila do grupo passa de quem você deixa para quem você assume na troca.
bool autocaca_gfila_largar(map_session_data* sd);
/// #867: o Auto Caça desse personagem está num ciclo (caçando, a caminho, no preparo, caça de MVP)?
bool autocaca_em_ciclo(int32 char_id);
bool autocaca_gfila_continuar(map_session_data* sd);
/// Texto curto do que o bot esta fazendo ("atacando", "seguindo o lider"...); "" parado.
const char* autocaca_estado(int32 char_id);
/// #1739: membro do grupo com a mochila cheia mesmo depois de vender, reciclar e guardar. 0 = nao; senao bits: 1 cheia, 2 com 90% ou mais do
/// peso (o jogo nao deixa atacar), 4 sem Auto Sell, Auto Store nem reciclagem ligados.
int32 autocaca_cheia(const map_session_data* sd);

/// O personagem esta com a caca automatica ligada? (Midgard: separa automatico de manual.)
bool autocaca_is_hunting(int32 char_id);

/// O bot esta no comando agora (cacando e sem pausa manual)? Nesse caso o clif_movetoattack nao pede
/// ao cliente para perseguir o alvo: o pedido voltava como "controle manual" e pausava o bot.
bool autocaca_is_driving(int32 char_id);

/// O jogador pediu para andar (CZ_REQUEST_MOVE): ate o bot mandar a propria andada, o portal vale (#331).
void autocaca_on_player_walk(map_session_data* sd);

/// O jogador mandou atacar (attack = acao de ataque, nao sentar/levantar): na pausa manual o cliente pode
/// perseguir esse alvo (#330).
void autocaca_on_player_action(map_session_data* sd, bool attack);

/// Gancho do clif_movetoattack: cacando, o cliente nao persegue o alvo do bot (o caminho dele pisa em portal);
/// a rota do bot reaproxima. So passa na pausa manual, quando foi voce que mandou atacar (#330).
bool autocaca_blocks_chase(const map_session_data& sd);

/// Gancho do npc_touch_areanpc: cacando, o portal (warp/OnTouch) so fica bloqueado quando o alvo do bot esta nele
/// (dentro da area de toque, +2 celulas) e voce nao esta no comando (#331, #620). Andada sua, pausa manual e a
/// travessia de proposito do bot passam sempre. So o NPC de warp avisa no chat.
bool autocaca_blocks_touch(map_session_data* sd, const npc_data* nd);

/// O bot poderia usar esta comida ou poção de buff agora (efeito livre, espaço livre)? A mesma conta do bot, para o autoteste (#1252).
bool autocaca_food_free(const map_session_data* sd, uint32 item);

/// #1340: quanto o Auto Caça quer deixar na mochila de cada comida da lista "Comidas e outros buffs" (com "Repor da Kafra" ligado).
std::vector<std::pair<int32, int32>> autocaca_pisos(map_session_data* sd);
int32 autocaca_piso(map_session_data* sd, int32 item);
/// `@botui <id> usar <item> [<cid> 0|1]`: quem do grupo usa o item na caçada; com cid, liga ou desliga. "ok|{...}" ou "erro|motivo".
std::string autocaca_usar(map_session_data* sd, int32 item, uint32 cid, int32 on);
