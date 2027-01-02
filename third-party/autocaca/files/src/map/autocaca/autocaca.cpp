// Auto Caca -- bot nativo do servidor (substitui o mod huntcraft).
// Projeto: ro-source/BOT-PROJECT.md. Aplicado por scripts/apply-autocaca.py.
//
// F1 (navegacao): andar para qualquer ponto do mapa por uma rota global (A*) quebrada em
// trechos que o servidor aceita, e explorar o mapa sozinho (areas nao vistas e areas de
// spawn), sem ficar parado.
// Explorar vai primeiro ate os monstros VIVOS que o servidor sabe onde estao (os da lista,
// nunca MVP), o mais perto pelo caminho real; area nao vista/spawn so quando nao ha nenhum. Comandos de teste:
//   @bot ping | ir <x> <y> | explorar | parar | rota | status | mapa
// F2 (cacar): escolhe o alvo (quem te ataca primeiro; depois o da lista com menor caminho
// real; nunca MVP, nunca monstro de outro jogador ou de outro bot, nunca atras da parede)
// e ataca com o ataque basico do servidor. Mexeu no personagem = o bot espera e volta.
//   @bot cacar [id,id...] | semdano on|off
// F4 (ataque): modo basico / habilidades e basico / so habilidades; ate 8 habilidades em
// rodizio (pula a que esta em recarga, sem SP, sem a arma/municao/item ou fora da condicao),
// nivel de uso, condicoes (HP do alvo, inimigos te atacando, so quando o efeito no alvo
// acabou), guardar SP para os buffs, e skill de area nunca e lancada se pegaria monstro
// desmarcado, de outro jogador ou MVP.
// F5 (sobrevivencia/consumiveis): pocao de HP/SP por limiar (a escolhida ou qualquer compativel),
// sentar para descansar e levantar no limiar (ou se atacado), Token de Siegfried ao cair,
// pocoes de velocidade sempre ativas, itens que tiram status, bonus de EXP em cadeia e a Asa de
// Mosca (fugir de MVP, vida baixa, cercado, sem monstro; guardando N asas). Itens reconhecidos
// pelo nome (Aegis/ingles), como o huntcraft fazia, entao vale para itens de outros mods.
// Trocar de mapa desliga o bot (a asa no mesmo mapa nao).
// F6 (suporte e grupo): buffs mantidos, curas por limiar, limpeza de status e ressurreicao, em
// voce, no grupo, no lider, em voce + lider ou no homunculo, na ordem da lista; posturas (tanque
// defende o grupo, distancia recua do corpo a corpo, suporte e ataque, so suporte) e seguir o
// lider fora da luta. Membros do grupo (companheiros inclusos) nunca tem o alvo roubado.
// F7 (municao): troca para a flecha/bala/esfera/kunai que mais fere o alvo (elemento x ataque),
// ou fixa; permitidas; regra por monstro; trocar a mao pausa ate "Retomar automatico".
// F8 (coleta): fora da luta (sem alvo e ninguem te atacando), pega os itens do chao no raio,
// menos os ignorados. F9 (perfis): configuracoes nomeadas do personagem; e os numeros da
// sessao (EXP/h, zeny/h, tempo parado, mortes).
// F3 (janela): @botui <id> get|set|on|off|menu -- a BotWindow do cliente (patches/BotWindow.*)
// conversa por aqui (@@reply/@@event, a ponte das janelas nativas). Config por personagem no
// mod store ("autocaca", escopo char): monstros ignorados por mapa, atacar sem dano, rota.
// Classes (#480-#491): catalogo de papeis (autocaca_classes.hpp), "Sugerir pela classe", cura como ataque, debuffs e Lex,
// combos, recursos, encanto da arma, perigosas, cancoes, homunculo/invocacoes, furtividade, posturas e diagnostico.
// Guia por classe: ro-source/docs/classes/. #492: preso sem caminho ate o alvo vivo -> Asa de Mosca (ou portal de script).
#include "autocaca_classes.hpp"
#include "autocaca_itens.hpp"
#include "autocaca.hpp"
#include "resumo.hpp"

#include <algorithm>
#include <cstdarg>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <ctime>
#include <map>
#include <memory>
#include <set>
#include <sstream>
#include <string>
#include <unordered_map>
#include <unordered_set>
#include <vector>

#include <common/nullpo.hpp>
#include <common/random.hpp>
#include <common/showmsg.hpp>
#include <common/strlib.hpp>
#include <common/timer.hpp>

#include "../atcommand.hpp"
#include "../clif.hpp"
#include "../map.hpp"
#include "../mapreg.hpp"
#include "../midgard/abates.hpp"  // #1593: MVPs por abates
#include "../midgard/alquimia.hpp"  // #1347: pocoes de cura em %
#include "../midgard/bestiary.hpp"
#include "../midgard/chefes.hpp"
#include "../midgard/dpsmeter.hpp"
#include "../midgard/grupo.hpp"
#include "../midgard/missao.hpp"
#include "../midgard/lootfiltro.hpp"
#include "../midgard/mesa.hpp"
#include "../midgard/recycling.hpp"  // #1762: a automatica do membro sem client
#include "../midgard/npcedit.hpp"  // #1506: o NPC de preparo mora no Editor de NPCs
#include "../midgard/stock.hpp"
#include "../midgard/treino.hpp"
#include "../midgard/dungeon_motor.hpp"
#include "../mob.hpp"
#include "../mod_store.hpp"
#include "../battle.hpp"
#include "../skills/skill_impl.hpp"
#include "../homunculus.hpp"
#include "../itemdb.hpp"
#include "../mercenary.hpp"
#include "../elemental.hpp"
#include "../party.hpp"
#include "../log.hpp"
#include "../skill.hpp"
#include "../path.hpp"
#include "../npc.hpp"
#include "../pc.hpp"
#include "../script.hpp"
#include "../status.hpp"
#include "../unit.hpp"
#include "autocaca_nav.hpp"
#include "autoitens.hpp"

/// battle.cpp (nao esta no battle.hpp): o calculo da magia, para o ensaio (#1730).
struct Damage battle_calc_magic_attack(block_list* src, block_list* target, uint16 skill_id, uint16 skill_lv, int32 mflag);

namespace autocaca {
namespace {

constexpr int32 TICK_MS = 200;
// #789/#871: no Seguir, so monstros ate `grp_raio` celulas de quem ele segue (aba Grupo, padrao 9); mais longe que
// `grp_raio` + 1 de quem segue, larga o alvo e vai atras (a coleira).
constexpr t_tick STUCK_MS = 2500;      // sem mudar de celula com rota ativa = travado
constexpr int32 MAX_STUCK_PER_GOAL = 3; // depois disso o destino e abandonado
constexpr int32 BUCKET = 16;            // explorar: o mapa em quadrados de 16x16
constexpr int32 SEEN_RADIUS = 12;       // o que conta como "visto" em volta do personagem
constexpr t_tick BAD_BUCKET_MS = 120000;
constexpr uint32 MARK_NPC_ID = 0x0AC0CA;
constexpr int32 MAX_MARKS = 30;
// O minimapa desenha a marca como uma cruz de 8 px que pisca: verde some no campo.
constexpr uint32 MARK_WAYPOINT = 0xFFFF00;  // amarelo
constexpr uint32 MARK_GOAL = 0xFF00FF;      // magenta
constexpr t_tick MARK_REFRESH_MS = 3000;    // reenvia (o minimapa limpa as marcas ao recarregar)
constexpr int32 MOB_CANDIDATES = 6;       // quantos monstros mais perto (linha reta) ganham um A*
constexpr int32 MOB_REACHED = 3;          // chegou: a esta distancia do monstro
constexpr t_tick MOB_RECHECK_MS = 1000;   // o monstro anda: confere a posicao dele
constexpr t_tick MOB_VISITED_MS = 30000;  // F1: depois de chegar, vai para outro (a F2 vai atacar)
constexpr t_tick MOB_BAD_MS = 60000;      // sem caminho/travou: esquece esse monstro por 1 min
constexpr int32 ENGAGE_RADIUS = 14;        // cacar: monstros a esta distancia viram candidatos (a tela)
constexpr int32 DEFEND_RADIUS = 20;        // quem esta te atacando conta ate aqui
constexpr int32 HUNT_CANDIDATES = 8;       // quantos candidatos ganham um A*
constexpr t_tick TARGET_STUCK_MS = 6000;   // sem acertar e sem andar: desiste do alvo
constexpr t_tick TARGET_SKIP_MS = 20000;
constexpr int32 TARGET_NEAR = 3;             // perto do alvo, mas sem conseguir atacar...
constexpr t_tick TARGET_NEAR_MS = 8000;      // ...por este tempo: desiste (andar em volta nao e progresso)
constexpr t_tick TARGET_RECHECK_MS = 400;    // o alvo da luta anda: refaz a rota mais cedo que a do explorar
constexpr t_tick RETARGET_MS = 1000;       // reavalia (alguem comecou a te bater?)
constexpr t_tick MANUAL_PAUSE_MS = 3000;   // voce mexeu: o bot espera isso depois do ultimo comando seu

enum class Mode { None, Goto, Explore, Hunt };

/// Uma habilidade do rodizio de ataque (config da aba Ataque).
struct SkillSlot {
	uint16 id = 0;
	uint16 lv = 0;            // 0 = o nivel aprendido
	bool on = true;
	int16 hpmin = -1, hpmax = -1;  // % de HP do alvo (-1 = sem limite)
	int16 emin = -1, emax = -1;    // monstros te atacando (-1 = sem limite)
	bool efx = false;              // so quando o efeito (status) da skill no alvo acabou
	bool noele = false;            // ignora o elemento: fica sempre na ordem da lista (#129)
};
constexpr size_t MAX_ATK_SKILLS = 8;
constexpr t_tick SKILL_RETRY_MS = 3000;  // o servidor recusou: tenta essa de novo depois disso
// #380: o intervalo dobra a cada recusa seguida ate este teto. Era 60 s: os requisitos agora sao conferidos antes
// (AP, montaria, esferas, status), entao a recusa que sobra costuma ser passageira.
constexpr t_tick SKILL_RETRY_MAX_MS = 12000;
constexpr t_tick COMBAT_BUFF_GAP_MS = 3000;  // #479: no meio da luta, no maximo um buff a cada 3 s

/// Uma habilidade de suporte (aba Suporte).
struct SupSlot {
	uint16 id = 0;
	uint16 lv = 0;     // 0 = o aprendido
	bool on = true;
	int16 dest = 0;    // 0 eu, 1 grupo, 2 lider, 3 eu + lider, 4 homunculo
	int16 lim = 60;    // cura: HP abaixo de (%)
	bool boss = false; // buff so lutando contra chefe/MVP (Calamity Gale e outros de muito AP)
	bool fill = false; // #1745: junta AP para este buff (quem da AP passa na frente; quem gasta AP espera)
};
constexpr size_t MAX_SUP_SKILLS = 12;

/// Por que nenhuma habilidade saiu agora (o mais util para mostrar).
// #380: NoAp (AP volta lutando), Mount (falcao, warg, dragao, Madogear, Peco, carrinho, elemental), Resource (esferas, zeny).
// #480-#486: Target (o alvo nao serve: so morto-vivo/chefe), Danger (protecao da perigosa), Combo (fora da janela do combo ou
// sem o status que ela pede), Zeny (limite de zeny por hora). #1607: Refused (o servidor recusou; antes aparecia como recarga).
// Os numeros vao para a janela (diagnostico, #491): nao reordenar, so acrescentar no fim.
enum class SkillWhy { None, Casting, Cooldown, NoSp, GuardSp, Range, Cond, Gear, Item, Area, Element, Empty, NoAp, Mount, Resource,
	Target, Danger, Combo, Zeny, Refused, Count };
constexpr int32 WHY_COUNT = static_cast<int32>(SkillWhy::Count);
constexpr t_tick CAST_LAND_MS = 800;       // #1608: o golpe da ultima habilidade ainda pode estar no ar
constexpr int32 REFUSED_SKILLS = 2;        // #1607: "So habilidades": tantas habilidades recusadas neste alvo, sem nenhuma sair -> larga
constexpr int32 REFUSED_TARGETS = 3;       // #1607: tantos alvos largados assim em seguida -> o problema e a habilidade, nao o alvo
constexpr int32 QUICK_CD_MS = 1000;         // #1729: recarga curta, para o Sugerir nunca montar uma lista so de recargas longas
constexpr int32 CLOSER_WAIT_MS = 1500;      // #1742: espera maior que isto pela habilidade que ja alcanca: chega perto para usar a pronta
constexpr t_tick AP_AHEAD_MS = 180000;      // #1745: com o buff ativo, volta a juntar AP quando faltar isto (a Mystery Illusion da ~47 AP por minuto)
constexpr t_tick DEBUFF_GAP_MS = 5000;     // #482: o mesmo debuff no mesmo alvo no maximo a cada 5 s
constexpr t_tick DIAG_ALERT_MS = 60000;    // #491: habilidade do rodizio sem sair por 1 min (sem ser recarga) -> aviso
constexpr t_tick NOPATH_WING_MS = 4000;    // #492: alvo vivo no mapa sem caminho ate ele por 4 s -> Asa
constexpr int32 NOPATH_MAX_WINGS = 6;      // #492: Asas seguidas sem achar caminho antes de desistir e avisar

/// #491: o que aconteceu com cada habilidade do rodizio (vezes que saiu e por que ficou de fora).
struct SkillDiag {
	int32 casts = 0;
	int32 why[WHY_COUNT] = {};
	t_tick last_cast = 0;   // 0 = ainda nao saiu nesta sessao
	t_tick first_seen = 0;  // primeira vez que o rodizio a olhou lutando
	t_tick warned = 0;
	SkillWhy last = SkillWhy::None;
};

struct Bot {
	Mode mode = Mode::None;
	int16 m = -1;
	Cell goal{ 0, 0 };
	std::vector<Cell> wps;     // fins de trecho (so para o minimapa e o status)
	std::vector<int32> wpi;    // indice de cada um em `route`
	size_t wi = 0;
	std::vector<Cell> route;   // a rota inteira, celula por celula
	size_t ri = 0;             // ate onde o personagem ja chegou na rota
	int32 route_cells = 0;
	Cell issued{ -1, -1 };
	Cell last_pos{ -1, -1 };
	t_tick last_move = 0;
	int32 walk_fail = 0;
	int32 stuck_goal = 0;
	// estatisticas
	int32 replans = 0, stucks = 0, goals_done = 0, goals_dropped = 0, steps = 0;
	int64 plan_us_last = 0, plan_us_total = 0;
	int32 plans = 0;
	// explorar
	int32 nbx = 0, nby = 0;
	std::vector<t_tick> seen, bad_until;
	std::vector<uint8_t> spawn_bucket;
	int32 cur_bucket = -1;
	// monstros
	std::vector<int32> want;                     // mob_id da lista; vazia = todos (menos MVP)
	std::vector<int32> ignore;                   // mob_id que voce desmarcou neste mapa (janela)
	/// #1626: o que a cacada pediu, so enquanto o bot estiver ligado (a lista salva do mapa nunca muda sozinha). "So o alvo" = `want`.
	struct Foco {
		std::vector<int32> extra;                // modo automatico: alvos que valem mesmo desmarcados
		bool todos = false;                      // "so os alvos" de uma cacada de qualquer monstro
		int32 mvp = 0;                           // 1 = o alvo e MVP: caca MVPs, mesmo com a opcao desligada; 2 = e passa na frente
	};
	Foco foco;
	t_tick started = 0;
	int32 goal_mob = 0;                          // GID do monstro que e o destino (0 = lugar)
	t_tick mob_check = 0;
	std::unordered_map<int32, t_tick> skip_mob;  // GID -> ignorar ate
	int32 alive = 0;                             // monstros validos no mapa na ultima busca
	int32 mobs_reached = 0;
	// cacar
	int32 target = 0;                 // GID do alvo atual
	int32 attacked = 0;               // GID do ultimo monstro que o bot comecou a atacar (widget do alvo)
	bool target_aggro = false;        // o alvo esta te atacando
	t_tick target_since = 0, target_progress = 0, retarget_at = 0;
	int32 refused = 0;                // ultimo monstro perto que a luta recusou (so para o @bot status)
	const char* refused_why = "";
	t_tick target_near = 0;           // desde quando esta perto do alvo sem atacar (0 = nao esta)
	uint32 target_hp = 0;
	bool target_hit = false;          // ja tirou HP dele (para contar o abate)
	int32 target_mob = 0;             // mob_id do alvo (o abate conta por monstro no Resumo da Caça, #661)
	bool treino = false;              // teste do Campo de Treino (#606): fora do Resumo da Caça
	bool sem_dano = false;            // atacar mesmo sem causar dano (elemento imune)
	bool hunt_mvp = false;            // cacar MVP (desligado: MVP nunca e alvo)
	bool mvp_first = false;           // #267: com hunt_mvp, MVP marcado no mapa passa na frente dos outros
	bool chefe_first = false;         // #388: chefe marcado passa na frente dos comuns (abaixo do MVP priorizado)
	int32 volta_ms = 2000;  // parado em "sem alvo valido" com alvo deixado de lado: tenta de novo depois disto (cfg.volta)
	t_tick noval_since = 0, noval_last = 0;
	int32 portal = -1;                // #130: a rota atual termina neste portal (g.portals)
	int32 portal_go = -1;             // ...e o bot ja pisou nele: espera chegar do outro lado
	t_tick portal_at = 0;
	std::unordered_map<int32, t_tick> portal_bad;  // portal -> nao usar ate
	bool defend = true;               // enfrentar monstro desmarcado que te ataca
	std::unordered_map<uint16, int32> skill_fails;  // recusas seguidas por habilidade (o intervalo dobra)
	std::set<uint16> refused_now;                   // #1607: habilidades que o servidor recusou neste alvo desde a ultima que saiu
	int32 refused_targets = 0;                      // #1607: alvos seguidos largados por recusa
	int32 kills = 0, targets_dropped = 0, manual_pauses = 0;
	// ataque (F4)
	int32 atk_mode = 0;                          // 0 basico, 1 habilidades e basico, 2 so habilidades
	int32 guard_sp = 0;                          // % de SP guardado para os buffs (0 = desligado)
	int32 ele_thr = 50;                          // #129: eficacia abaixo disto = Fraca (0 = sem prioridade por elemento)
	std::vector<SkillSlot> skills;
	bool by_dmg = false;                         // #1730: escolhe pelo dano por segundo, nao pela ordem da lista
	size_t rot = 0;
	bool ap_turn = false;             // #1745: a ultima habilidade saiu para juntar AP: a proxima e de dano
	std::unordered_map<uint16, t_tick> skill_retry;
	int32 casts = 0;
	uint16 last_skill = 0;
	SkillWhy skill_why = SkillWhy::None;
	int32 skill_need_reach = 0;  // #380: alcance da 1a habilidade pronta que so falhou por estar longe (0 = nenhuma)
	int32 no_approach = 0;       // #380: alvo ate o qual nao deu para chegar mais perto (bate de onde esta)
	t_tick buff_at = 0;          // #479: ultimo buff lancado no meio da luta
	std::unordered_map<uint16, std::pair<int32, t_tick>> debuffed;  // #482: debuff -> (alvo, quando saiu)
	int32 zeny_limit = 50000;    // #486: zeny por hora que as habilidades podem gastar (0 = sem limite)
	std::vector<std::pair<t_tick, int32>> zeny_log;  // #486: zeny gasto por habilidade na ultima hora
	bool endow_on = false, endow_conv = false;      // #485: encantar a arma pelo elemento do alvo (habilidade / conversor)
	t_tick endow_at = 0;
	int32 endow_ele = -1;        // #485: o ultimo elemento que o bot pos na arma
	bool hide_on = false;        // #489: furtividade entre alvos
	bool hom_on = false;         // #488: cuidar do homunculo (chamar, reviver, alimentar, atacar, habilidades)
	bool hate_on = false;        // #612: trocar o Hatred pelos alvos do mapa (Star Gladiator / Star Emperor / Sky Emperor)
	int16 hate_m = -1;           // #612: mapa do ultimo plano de Hatred
	int32 hate_want[3] = { 0, 0, 0 };  // #612: monstro desejado por vaga (0 Sol, 1 Lua, 2 Estrela; 0 = nenhum)
	bool feel_on = false;        // #612: trocar tambem o Feeling para o mapa atual (os 3 astros no mapa onde caca)
	int32 doc_lv = 0;            // #612: Document que falta (1 mapas, 2 monstros, 3 os dois); 0 = nenhum
	int32 feel_need = 0;         // #612: astros (bits 0-2) que ainda vao para este mapa
	t_tick hate_try[3] = { 0, 0, 0 };
	t_tick hom_feed_at = 0, hom_call_at = 0;
	std::unordered_map<uint16, t_tick> hom_retry;
	int32 el_ctrl = 0;           // #488: elemental que ja recebeu o modo "ajudar"
	t_tick fight_end = 0;        // #490: quando o ultimo alvo saiu (alternancias desligam sem luta)
	std::unordered_map<uint16, SkillDiag> diag;      // #491
	int64 ticks_basic = 0, ticks_skill = 0;          // #491: ticks lutando no ataque basico / com habilidade
	int32 missing_item = 0;      // #484: item que uma habilidade da lista gasta e acabou (aviso na janela)
	// #492: alvo vivo no mapa, mas sem caminho ate nenhum
	t_tick nopath_since = 0, nopath_check = 0;
	bool nopath = false;
	int32 nopath_wings = 0;
	bool nopath_warned = false;
	int32 sportal = 0;           // NPC de script com cara de portal que o bot vai pisar (so sem Asa / mapa sem teleporte)
	bool sportal_go = false;
	t_tick sportal_at = 0;
	int32 sportal_from = -1;
	std::unordered_map<int32, t_tick> sportal_bad;
	std::unordered_map<uint16, t_tick> buff_cast;  // #479: quando cada buff em voce saiu (efeito que nao pega)
	std::unordered_map<uint16, int32> buff_noeff;  // #479: vezes seguidas que o buff saiu e o efeito nao ficou
	// sobrevivencia / consumiveis (F5)
	struct Pot { bool on = true, any = true; int32 pct = 50; int32 item = 0; };
	Pot pot_hp, pot_sp;
	std::vector<int32> pot_never;                // "Nunca usar": itens de cura que o bot nao bebe
	std::unordered_map<int32, t_tick> item_skip; // item recusado ou sem efeito: tenta de novo depois disso
	// Itens que restauram HP e SP por completo têm limites próprios, separados das poções.
	bool full_on = false;
	int32 full_hp = 20, full_sp = 20, full_item = 607;
	int32 sit_hp = 0, sit_sp = 0, stand_at = 100;
	bool use_token = true;
	bool vel_on = false, cura_on = false, exp_on = false, buf_on = false;
	std::vector<int32> vel, cura, exp, buf;
	bool buf_kafra = true;                       // #1340: comida que acabou volta da Kafra
	int32 buf_min = 3;                           // quantas de cada vez
	std::unordered_map<int32, t_tick> kafra_skip; // sem estoque ou sem espaco: tenta de novo depois disso
	std::unordered_set<int32> kafra_falta;       // ja avisou que acabou
	int32 asa_mvp = 0, asa_dist = 14, asa_hp = 0, asa_cercado = 0, asa_semalvo = 0, asa_reserva = 0;
	bool resting = false;
	t_tick item_at = 0, wing_at = 0, no_target_since = 0;
	int32 potions = 0, wings = 0, items_used = 0;
	// suporte e grupo (F6)
	std::vector<SupSlot> sups;
	int32 posture = 1;          // 0 tanque, 1 corpo a corpo, 2 distancia, 3 suporte e ataque, 4 so suporte
	int32 grp_raio = 9;         // #871: no Seguir, distancia de quem segue em que ainda caca (3 a 30)
	bool grp_ajuda = false;     // #871: no Seguir, o alvo de quem segue passa na frente de tudo
	int32 grp_luta = 0;         // #872: no Seguir, 0 = caca perto de quem segue, 1 = defensor
	bool grp_protege = false;   // #872: defensor tambem entra quando outro do grupo e atacado
	bool follow = false;        // seguir o lider fora da luta
	bool grupo_seguir = false;  // #789: membro do grupo de personagens em "Seguir": segue quem voce controla (sem party)
	bool grupo = false;         // #789: membro do grupo de personagens (Seguir ou Solo), sem client
	bool guarda = false;        // #1553/#1561: fica onde esta e so se defende (e a quem estiver por perto, se for o caso)
	bool following = false;
	t_tick kite_at = 0;
	int32 supports = 0;
	// municao (F7)
	bool mun_on = false;
	int32 mun_mode = 0;                        // 0 a que mais fere, 1 fixa
	int32 mun_fixed = 0;
	std::vector<int32> mun_perm;
	std::unordered_map<int32, int32> mun_rule; // mob_id -> item
	int32 ammo_set = 0;                        // a ultima que o bot equipou
	int32 ammo_manual = 0;                     // voce equipou esta a mao: automatico pausado
	t_tick ammo_at = 0;
	int32 ammo_swaps = 0;
	// coleta (F8)
	bool col_on = false;
	int32 col_radius = 10;
	std::vector<int32> col_ign;
	int32 loot_gid = 0;
	std::unordered_map<int32, t_tick> loot_skip;
	int32 looted = 0;
	// mochila (A3): vender/guardar com o peso alto; ultimo recurso @go + desliga
	bool moc_on = true;
	int32 moc_x = 70, moc_y = 85;             // % de peso: vender/guardar; desistir
	int32 moc_acao = 0;                        // 0 vai para a cidade e desliga, 1 so desliga
	int32 moc_cidade = 0;                      // 0 ponto de save, N = @go N-1
	bool moc_repor = true;                     // repor do armazem (regras "Repor") fora da luta
	t_tick moc_at = 0, moc_restock_at = 0;
	bool cheia = false;                        // #1739: membro com a mochila cheia mesmo depois de esvaziar; so sai com folga
	bool sem_saida = false;                    // cheio e sem Auto Sell, Auto Store nem reciclagem ligados
	int32 moc_sold = 0, moc_stored = 0, moc_restocked = 0;
	int64 moc_zeny = 0;
	// Cacadas (F9b-1): caçada ativa que o bot esta cumprindo (para ao completar)
	int32 cc_slot = -1;
	bool cc_fila = false;          // F9b-3: cumprindo a fila de caçadas (ao completar, vai para a próxima)
	t_tick cc_at = 0;
	// preparo (F9b-2): ir ao NPC de buff e voltar (ao morrer, ao ligar, buffs acabando, a cada N min, HP baixo)
	int32 prep_death = 0;          // ao morrer: 0 parar, 1 preparo e voltar
	int32 prep_max = 3;            // quantas vezes pode voltar depois de morrer
	bool prep_start = false;       // ao ligar, se os buffs nao estiverem ativos
	bool prep_keep = false;        // refazer quando os buffs estiverem acabando
	int32 prep_every = 0;          // a cada N minutos (0 = nao)
	int32 prep_retreat = 0;        // recuar com HP abaixo de X% (0 = nao)
	std::string prep_map = "arpg_hub", prep_npc = "Master Buffer#hub";
	bool in_fallback = false;         // ligado no mapa de fallback (sem alvo vivo por 10 s: vai descansar e para)
	bool prep_checked = false;
	t_tick prep_last = 0;
	// mapa de fallback (F9b-4): grindar aqui quando a fila acabar / passar do limite de mortes
	std::string fb_map;            // vazio = sem fallback
	bool fb_fila = true, fb_morte = false;
	// sessao (F9)
	t_exp exp0 = 0, jexp0 = 0, exp_gain = 0, jexp_gain = 0, next_base = 0, next_job = 0;
	int32 lv0 = 0, jlv0 = 0;
	int64 zeny0 = 0;
	bool session_init = false, was_dead = false;
	int64 idle_ms = 0;
	int32 deaths = 0;
	t_tick manual_until = 0;
	bool player_walk = false;         // #331: a andada atual foi pedida por voce (clique): o portal vale
	bool player_attack = false;       // #330: nesta pausa manual voce mandou atacar: o cliente pode perseguir
	t_tick touch_warn = 0;            // #331: ultimo aviso de portal bloqueado
	const char* state = "procurando alvo";
	// minimapa
	bool show = false;
	int32 marks = 0;
	t_tick marks_at = 0;
};

std::unordered_map<int32, Bot> g_bots;  // char_id -> estado
std::unordered_map<int32, bool> g_show; // char_id -> rota no minimapa (@bot rota)
int32 g_timer = INVALID_TIMER;
std::unordered_map<int32, t_tick> g_menu;  // char_id -> ultimo status enviado (janela aberta)

/// Alvo mostrado na tela (AlvoWidget, #116): char_id -> GID e a ultima linha enviada.
struct TargetLine { int32 gid = 0; std::string line; };
std::unordered_map<int32, TargetLine> g_target;

void push_status(map_session_data* sd);
bool named(const item_data* id, std::initializer_list<const char*> parts);
int32 inv_find(map_session_data* sd, int32 nameid);
bool same_party(map_session_data* a, map_session_data* b);
bool attacks_ally(map_session_data* sd, const mob_data* md);
int32 best_ammo(map_session_data* sd, const Bot& b, mob_data* md);
int32 ammo_element(const item_data* id);
void ammo_step(map_session_data* sd, Bot& b, mob_data* md, t_tick now);
bool kite_away(map_session_data* sd, Bot& b, const mob_data* md, t_tick now);
void load_cfg(map_session_data* sd, Bot& b);
bool mvph_active(int32 char_id);

void say(map_session_data* sd, const char* fmt, ...) {
	char out[CHAT_SIZE_MAX];
	va_list ap;
	va_start(ap, fmt);
	vsnprintf(out, sizeof(out), fmt, ap);
	va_end(ap);
	clif_displaymessage(sd->fd, out);
}

int32 cheb(int32 ax, int32 ay, int32 bx, int32 by) {
	return std::max(std::abs(ax - bx), std::abs(ay - by));
}

const char* mode_name(Mode m) {
	return m == Mode::Goto ? "indo" : m == Mode::Explore ? "explorando" : m == Mode::Hunt ? "cacando" : "parado";
}

void clear_marks(map_session_data* sd, Bot& b) {
	for (int32 i = 1; i <= b.marks; ++i)
		clif_viewpoint(*sd, MARK_NPC_ID, 2, 0, 0, i, 0);
	b.marks = 0;
}

void show_marks(map_session_data* sd, Bot& b) {
	clear_marks(sd, b);
	if (!b.show || b.wps.empty())
		return;
	const size_t n = b.wps.size();
	// No maximo MAX_MARKS pontos, espalhados pela rota; o ultimo (destino) em vermelho.
	const size_t step = std::max<size_t>(1, (n + MAX_MARKS - 1) / MAX_MARKS);
	int32 id = 0;
	for (size_t i = b.wi; i < n; i += step) {
		const bool last = (i + step >= n);
		const Cell c = last ? b.wps[n - 1] : b.wps[i];
		clif_viewpoint(*sd, MARK_NPC_ID, 1, c.x, c.y, ++id, last ? MARK_GOAL : MARK_WAYPOINT);
		if (last)
			break;
	}
	b.marks = id;
	b.marks_at = gettick();
}

/// Andada pedida pelo bot. Tira a marca de "andada sua": daqui em diante o portal volta a ficar bloqueado (#331).
int32 bot_walk(map_session_data* sd, Bot& b, int16 x, int16 y) {
	b.player_walk = false;
	return unit_walktoxy(sd, x, y, 4);
}

/// #1454: andada comum, que nunca entra numa área da dungeon nem passa por cima dela.
int32 bot_walk_livre(map_session_data* sd, Bot& b, int16 x, int16 y) {
	return midgard::dungeon_livre(*sd, x, y) ? bot_walk(sd, b, x, y) : 0;
}

void reset_route(Bot& b) {
	b.wps.clear();
	b.wpi.clear();
	b.route.clear();
	b.ri = 0;
	b.wi = 0;
	b.route_cells = 0;
	b.issued = { -1, -1 };
	b.walk_fail = 0;
	b.portal = -1;
}

/// Guarda a rota (celula por celula) e os fins de trecho que o servidor aceita (minimapa).
void set_route(map_session_data* sd, Bot& b, const NavGrid& g, std::vector<Cell> cells) {
	b.route_cells = static_cast<int32>(cells.size()) - 1;
	b.wpi = nav_legs(g, cells);
	b.wps.clear();
	for (int32 k : b.wpi)
		b.wps.push_back(cells[k]);
	b.route = std::move(cells);
	b.ri = 0;
	b.wi = 0;
	b.last_move = gettick();
	show_marks(sd, b);
}

/// Rota da posicao atual ate b.goal. Falso se nao ha caminho.
bool plan(map_session_data* sd, Bot& b, const NavGrid& g) {
	reset_route(b);
	PathResult r = nav_find_path(g, { sd->x, sd->y }, b.goal);
	b.plan_us_last = r.micros;
	b.plan_us_total += r.micros;
	++b.plans;
	if (!r.ok)
		return false;
	set_route(sd, b, g, std::move(r.cells));
	return !b.wps.empty();
}

// ---------------------------------------------------------------- explorar

void explore_init(Bot& b, const NavGrid& g) {
	b.nbx = (g.xs + BUCKET - 1) / BUCKET;
	b.nby = (g.ys + BUCKET - 1) / BUCKET;
	const size_t n = static_cast<size_t>(b.nbx) * b.nby;
	b.seen.assign(n, 0);
	b.bad_until.assign(n, 0);
	b.spawn_bucket.assign(n, 0);
	b.cur_bucket = -1;
	// Areas de spawn do mapa: onde os monstros aparecem vale mais a pena passar.
	struct map_data* md = map_getmapdata(g.m);
	if (md == nullptr)
		return;
	for (int32 i = 0; i < MAX_MOB_LIST_PER_MAP; ++i) {
		const spawn_data* s = md->moblist[i];
		if (s == nullptr || (s->x == 0 && s->y == 0))
			continue;  // spawn no mapa inteiro: nao marca um lugar
		const int32 x0 = std::max(0, s->x - s->xs), x1 = std::min(g.xs - 1, s->x + s->xs);
		const int32 y0 = std::max(0, s->y - s->ys), y1 = std::min(g.ys - 1, s->y + s->ys);
		for (int32 by = y0 / BUCKET; by <= y1 / BUCKET; ++by)
			for (int32 bx = x0 / BUCKET; bx <= x1 / BUCKET; ++bx)
				b.spawn_bucket[bx + by * b.nbx] = 1;
	}
}

void mark_seen(Bot& b, int32 x, int32 y, t_tick now) {
	if (b.nbx == 0)
		return;
	const int32 bx0 = std::max(0, (x - SEEN_RADIUS) / BUCKET), bx1 = std::min(b.nbx - 1, (x + SEEN_RADIUS) / BUCKET);
	const int32 by0 = std::max(0, (y - SEEN_RADIUS) / BUCKET), by1 = std::min(b.nby - 1, (y + SEEN_RADIUS) / BUCKET);
	for (int32 by = by0; by <= by1; ++by)
		for (int32 bx = bx0; bx <= bx1; ++bx)
			b.seen[bx + by * b.nbx] = now;
}


/// #465: monstros de UM mapa, sem varrer o servidor inteiro a cada pergunta. Uma passada do mapit monta a lista de todos os
/// mapas e vale no mesmo milissegundo (o timer do bot faz várias perguntas por personagem na mesma volta). Guarda o ID, não o
/// ponteiro: cada próximo relê com map_id2md, então monstro removido no meio some sozinho. Quem usa continua conferindo o mapa,
/// o HP e o resto como antes. Mesma interface do mapit (first/exists/next) para não mexer no corpo dos laços.
std::unordered_map<int16, std::vector<int32>> g_map_mobs;
t_tick g_map_mobs_at = -1;
const std::vector<int32>& scan_ids_on(int16 m) {
	static const std::vector<int32> none;
	const t_tick now = gettick();
	if (now != g_map_mobs_at) {
		for (auto& [k, v] : g_map_mobs)
			v.clear();
		s_mapiterator* it = mapit_geteachmob();
		for (block_list* bl = mapit_first(it); mapit_exists(it); bl = mapit_next(it))
			g_map_mobs[bl->m].push_back(bl->id);
		mapit_free(it);
		g_map_mobs_at = now;
	}
	const auto found = g_map_mobs.find(m);
	return found != g_map_mobs.end() ? found->second : none;
}
struct MobScan {
	const std::vector<int32>& ids;
	size_t i = 0;
	block_list* cur = nullptr;
	explicit MobScan(int16 m) : ids(scan_ids_on(m)) {}
	block_list* seek() {
		for (cur = nullptr; i < ids.size() && cur == nullptr; ++i)
			cur = map_id2md(ids[i]);
		return cur;
	}
	block_list* first() { i = 0; return seek(); }
	bool exists() const { return cur != nullptr; }
	block_list* next() { return seek(); }
};

bool mob_valid(const mob_data* md, int16 m, bool mvp_ok = false) {
	return md != nullptr && md->m == m && md->status.hp > 0 && md->spawn_timer == INVALID_TIMER
		&& md->master_id == 0 && !md->special_state.ai && (mvp_ok || md->get_bosstype() != BOSSTYPE_MVP) && midgard::dungeon_alvo(*md);   // #1416: guardião apagado, chefe imune
}

/// #1607: escondido (Hiding, Cloaking, Chase Walk)? O servidor recusa habilidade e ataque nele, a menos que voce detecte
/// escondidos (mesma regra do status_check_skilluse).
bool mob_hidden(const map_session_data* sd, const mob_data* md) {
	return (md->sc.option & (OPTION_HIDE | OPTION_CLOAK | OPTION_CHASEWALK)) != 0 && !status_has_mode(&sd->battle_status, MD_DETECTOR);
}

bool wanted(const Bot& b, int32 mob_id) {
	if (midgard::dungeon_mob(mob_id))   // #1415: monstro de dungeon nossa é sempre alvo
		return true;
	if (!b.want.empty())
		return std::find(b.want.begin(), b.want.end(), mob_id) != b.want.end();
	if (b.foco.todos || std::find(b.foco.extra.begin(), b.foco.extra.end(), mob_id) != b.foco.extra.end())
		return true;
	return std::find(b.ignore.begin(), b.ignore.end(), mob_id) == b.ignore.end();
}

/// Prioridade do monstro marcado: 2 = MVP com "Priorizar MVPs" (#267, so com "Cacar MVPs"), 1 = chefe com "Priorizar chefes"
/// (#388; chefe = base unica do midgard/chefes.hpp, a mesma do Album), 0 = o resto. Desmarcado e sempre 0.
int32 prio_rank(const Bot& b, const mob_data* md) {
	if (!wanted(b, md->mob_id))
		return 0;
	if (md->get_bosstype() == BOSSTYPE_MVP)
		return b.hunt_mvp && b.mvp_first ? 2 : 0;
	return b.chefe_first && md->db != nullptr && midgard::is_chefe(*md->db) ? 1 : 0;
}

bool prio_any(const Bot& b) {
	return (b.hunt_mvp && b.mvp_first) || b.chefe_first;
}

// Monstro perto de warp e candidato como qualquer outro (#332). A regra antiga (6 celulas) existia porque o client,
// perseguindo no ataque, podia pisar no warp; isso acabou com #330/#331, e ela deixava MVP e chefe parados num canto
// para sempre em "sem alvo valido" (#329). A rota do bot nao pisa em warp (g.ok, nav_server_leg): ataca da celula ao lado.

/// Monstro vivo da lista mais perto pelo caminho real. Falso se nao ha nenhum alcancavel.
const char* refuse_reason(map_session_data* sd, Bot& b, mob_data* md);

/// #490: monstro que a classe prefere: o da Taekwon Mission e os odiados do Star Gladiator (Hatred). Na mesma prioridade,
/// passa na frente dos outros a ate 6 celulas a mais de caminho.
bool favored(const map_session_data* sd, const mob_data* md) {
	if (sd->mission_mobid != 0 && sd->mission_mobid == md->mob_id)
		return true;
	for (int32 i = 0; i < MAX_PC_FEELHATE; ++i)
		if (sd->hate_mob[i] != 0 && sd->hate_mob[i] == md->mob_id)
			return true;
	return false;
}

bool mob_goal(map_session_data* sd, Bot& b, const NavGrid& g, int32 region, t_tick now) {
	struct Cand { int32 d; int32 gid; Cell c; int32 rank; };
	std::vector<Cand> cands;
	b.alive = 0;
	MobScan it(sd->m);   // #465: só os monstros deste mapa
	for (block_list* bl = it.first(); it.exists(); bl = it.next()) {
		mob_data* md = reinterpret_cast<mob_data*>(bl);
		if (!mob_valid(md, sd->m, b.hunt_mvp) || !wanted(b, md->mob_id))
			continue;
		++b.alive;
		// A luta ja olhou tudo que esta na tela e nao quis nada: ir ate um desses era chegar, ser recusado e
		// escolher o mesmo de novo (parado ou num vai e volta ao lado dele).
		if (b.mode == Mode::Hunt && (cheb(sd->x, sd->y, md->x, md->y) <= ENGAGE_RADIUS || refuse_reason(sd, b, md) != nullptr))
			continue;
		auto sk = b.skip_mob.find(md->id);
		if (sk != b.skip_mob.end() && sk->second > now)
			continue;
		Cell c;
		if (!nav_nearest_walkable(g, md->x, md->y, region, 2, c))
			continue;  // em outra parte do mapa, sem caminho a pe
		cands.push_back({ cheb(sd->x, sd->y, c.x, c.y) - (favored(sd, md) ? 6 : 0), md->id, c, prio_rank(b, md) });
	}
	// #267/#388: com um alvo priorizado alcancavel, so os de maior prioridade contam (MVP > chefe). Se o caminho falhar, ele fica
	// de fora por MOB_BAD_MS.
	int32 top = 0;
	for (const Cand& c : cands)
		top = std::max(top, c.rank);
	if (top > 0)
		cands.erase(std::remove_if(cands.begin(), cands.end(), [top](const Cand& c) { return c.rank < top; }), cands.end());
	if (cands.empty())
		return false;
	std::sort(cands.begin(), cands.end(), [](const Cand& a, const Cand& c) { return a.d < c.d; });
	if (cands.size() > static_cast<size_t>(MOB_CANDIDATES))
		cands.resize(MOB_CANDIDATES);

	int32 best = -1, best_cost = 0;
	std::vector<Cell> best_cells;
	for (size_t i = 0; i < cands.size(); ++i) {
		PathResult r = nav_find_path(g, { sd->x, sd->y }, cands[i].c);
		b.plan_us_last = r.micros;
		b.plan_us_total += r.micros;
		++b.plans;
		if (!r.ok) {
			b.skip_mob[cands[i].gid] = now + MOB_BAD_MS;
			continue;
		}
		if (best < 0 || r.cost < best_cost) {
			best = static_cast<int32>(i);
			best_cost = r.cost;
			best_cells = std::move(r.cells);
		}
	}
	if (best < 0)
		return false;
	reset_route(b);
	b.goal = cands[best].c;
	b.goal_mob = cands[best].gid;
	b.mob_check = now;
	b.cur_bucket = -1;
	b.stuck_goal = 0;
	set_route(sd, b, g, std::move(best_cells));
	return !b.wps.empty();
}

/// Alvo em outra sala ligada por portal (#130): vai ate o primeiro portal do caminho. Falso se nao ha.
bool portal_goal(map_session_data* sd, Bot& b, const NavGrid& g, int32 region, t_tick now) {
	if (g.portals.empty() || b.mode != Mode::Hunt)
		return false;
	std::vector<uint8_t> skip(g.portals.size(), 0);
	for (const auto& kv : b.portal_bad)
		if (kv.first >= 0 && kv.first < static_cast<int32>(skip.size()) && DIFF_TICK(kv.second, now) > 0)
			skip[kv.first] = 1;
	std::vector<int32> best;
	int32 best_rank = 0;  // #267/#388: sala com alvo priorizado ganha das outras (MVP > chefe)
	MobScan it(sd->m);   // #465: só os monstros deste mapa
	for (block_list* bl = it.first(); it.exists(); bl = it.next()) {
		mob_data* md = reinterpret_cast<mob_data*>(bl);
		if (!mob_valid(md, sd->m, b.hunt_mvp) || !wanted(b, md->mob_id))
			continue;
		const int32 rank = prio_rank(b, md);
		if (rank < best_rank)
			continue;
		auto sk = b.skip_mob.find(md->id);
		if (sk != b.skip_mob.end() && sk->second > now)
			continue;
		Cell c;
		if (!nav_nearest_walkable(g, md->x, md->y, -1, 2, c))
			continue;
		const int32 r = g.region_at(c.x, c.y);
		if (r == region)
			continue;
		std::vector<int32> path = nav_region_path(g, region, r, &skip);
		if (!path.empty() && (best.empty() || rank > best_rank || path.size() < best.size())) {
			best = std::move(path);
			best_rank = rank;
		}
	}
	if (best.empty())
		return false;
	const Portal& p = g.portals[best[0]];
	reset_route(b);
	b.goal = p.stand;
	b.goal_mob = 0;
	b.cur_bucket = -1;
	b.stuck_goal = 0;
	if (!plan(sd, b, g) && !(sd->x == p.stand.x && sd->y == p.stand.y)) {
		b.portal_bad[best[0]] = now + 60000;
		return false;
	}
	b.portal = best[0];
	b.state = "indo ao portal";
	return true;
}

/// Escolhe o proximo destino: monstro vivo da lista; senao, o quadrado a visitar.
bool explore_next(map_session_data* sd, Bot& b, const NavGrid& g, t_tick now) {
	const int32 region = g.region_at(sd->x, sd->y);
	Cell here_ok{ sd->x, sd->y };
	int32 reg = region;
	if (reg < 0 && nav_nearest_walkable(g, sd->x, sd->y, -1, 3, here_ok))
		reg = g.region_at(here_ok.x, here_ok.y);
	if (reg < 0)
		return false;

	b.goal_mob = 0;
	if (mob_goal(sd, b, g, reg, now))
		return true;
	if (portal_goal(sd, b, g, reg, now))
		return true;
	// Caçando, o servidor ja sabe onde esta cada monstro vivo: sem alvo alcancavel, patrulhar nao acha nada. E a
	// patrulha sem "visto" (so o modo explorar marca) ia e voltava entre os dois quadrados mais perto (mag_dun03
	// so com o MVP marcado e ele morto). Espera parado; a Asa por "sem monstro por N s" continua valendo.
	if (b.mode == Mode::Hunt)
		return false;

	for (int32 attempt = 0; attempt < 6; ++attempt) {
		int32 best = -1;
		double best_score = -1e18;
		Cell best_cell{ 0, 0 };
		for (int32 by = 0; by < b.nby; ++by)
			for (int32 bx = 0; bx < b.nbx; ++bx) {
				const int32 bi = bx + by * b.nbx;
				if (b.bad_until[bi] > now || bi == b.cur_bucket)
					continue;
				Cell c;
				if (!nav_nearest_walkable(g, bx * BUCKET + BUCKET / 2, by * BUCKET + BUCKET / 2, reg, BUCKET / 2, c))
					continue;
				const int32 dist = cheb(sd->x, sd->y, c.x, c.y);
				if (dist < 10)
					continue;
				const double age = b.seen[bi] == 0 ? 300.0 : std::min(300.0, DIFF_TICK(now, b.seen[bi]) / 1000.0);
				const double score = age + (b.spawn_bucket[bi] ? 90.0 : 0.0) - dist * 0.6;
				if (score > best_score) {
					best_score = score;
					best = bi;
					best_cell = c;
				}
			}
		if (best < 0)
			return false;
		b.goal = best_cell;
		b.cur_bucket = best;
		b.stuck_goal = 0;
		if (plan(sd, b, g))
			return true;
		b.bad_until[best] = now + BAD_BUCKET_MS;
	}
	return false;
}

// ---------------------------------------------------------------- habilidades (F4)

/// Habilidade de chao que protege ou fortalece quem esta em cima: sai onde voce esta (aba Suporte), nao no monstro.
/// O numero e a familia: campos da mesma familia se anulam ou nao cabem juntos. 0 = nao e desse tipo.
int32 feet_family(uint16 id) {
	switch (id) {
		case MG_SAFETYWALL: case AL_PNEUMA: return 1;
		case SA_VOLCANO: case SA_DELUGE: case SA_VIOLENTGALE: return 2;
		case SO_FIRE_INSIGNIA: case SO_WATER_INSIGNIA: case SO_WIND_INSIGNIA: case SO_EARTH_INSIGNIA: return 3;
		case PR_SANCTUARY: return 4;
		case AB_EPICLESIS: return 5;
		case SO_WARMER: return 6;
		case PF_FOGWALL: return 7;
		case SOA_TOTEM_OF_TUTELARY: return 8;
		case CR_SLIMPITCHER: return 9;  // cura na hora, nao deixa campo
		default: return 0;
	}
}

/// Habilidade de chao que move voce, so serve com outro jogador ou atrapalha a luta: o bot nao usa.
bool ground_unused(uint16 id) {
	switch (id) {
		case AL_WARP: case PR_BENEDICTIO: case WZ_ICEWALL: case HT_TALKIEBOX: case HT_DETECTING: case RG_GRAFFITI:
		case RG_FLAGGRAFFITI: case RG_CLEANER: case MO_BODYRELOCATION: case SA_LANDPROTECTOR: case WS_SYSTEMCREATE:
		case HW_GANBANTEIN: case NJ_SHADOWJUMP: case SC_MANHOLE: case SC_DIMENSIONDOOR: case RL_FALLEN_ANGEL:
		case SU_LOPE: case SS_SHINKIROU:
			return true;
		default:
			return false;
	}
}

/// 0 = mira um alvo, 1 = no chao, 2 = em volta de voce (Magnum Break), 3 = em voce (amplificador: Mystical Amplification).
/// -1 = nao e de ataque.
int32 skill_kind(uint16 id) {
	std::shared_ptr<s_skill_db> sk = skill_db.find(id);
	if (sk == nullptr)
		return -1;
	// #481/#482: o catalogo poe no Ataque o que o banco marca como cura/suporte (Heal contra morto-vivo, Sanctuary como campo
	// de dano, Signum Crucis) e o amplificador que sai em voce.
	if (const ClassRule* r = class_rule(id)) {
		if (r->roles & ROLE_HEALATK)
			return (sk->inf & INF_GROUND_SKILL) || id == PR_SANCTUARY ? 1 : 0;
		if ((r->roles & ROLE_AMP) && (sk->inf & INF_SELF_SKILL))
			return 3;
		if ((r->roles & ROLE_DEBUFF) && (sk->inf & INF_SELF_SKILL) && skill_get_splash(id, 1) > 0)
			return 2;
	}
	if ((sk->inf & INF_TRAP_SKILL) || feet_family(id) != 0 || ground_unused(id))
		return -1;
	if (sk->inf & INF_GROUND_SKILL)
		return 1;
	if (sk->inf & INF_ATTACK_SKILL)
		return 0;
	if ((sk->inf & INF_SELF_SKILL) && !skill_get_nk(id, NK_NODAMAGE) && skill_get_splash(id, 1) > 0)
		return 2;
	return -1;
}

bool skill_damages(uint16 id) {
	return !skill_get_nk(id, NK_NODAMAGE);
}

uint16 slot_level(map_session_data* sd, const SkillSlot& s) {
	const uint16 learned = pc_checkskill(sd, s.id);
	if (learned == 0)
		return 0;
	return s.lv == 0 ? learned : std::min<uint16>(s.lv, learned);
}

/// Alcance da skill contra o alvo (no chao/a distancia: alcance da skill; em volta: a area).
int32 slot_reach(map_session_data* sd, uint16 id, uint16 lv) {
	const int32 kind = skill_kind(id);
	if (kind == 3)
		return 99;  // em voce: nao depende de onde o alvo esta
	if (kind == 2)
		return std::max(1, skill_get_splash(id, lv));
	return std::max(1, skill_get_range2(sd, id, lv, true));
}

int32 g_missing_item = 0;  // #484: o ultimo item que faltou no slot_gear (o try_skills copia para o Bot)

/// A arma e a municao equipadas servem? E o item que a skill gasta esta na mochila?
SkillWhy slot_gear(map_session_data* sd, uint16 id, uint16 lv) {
	std::shared_ptr<s_skill_db> sk = skill_db.find(id);
	if (sk == nullptr)
		return SkillWhy::Gear;
	const s_skill_require& rq = sk->require;
	if (rq.weapon != 0 && !pc_check_weapontype(sd, rq.weapon))
		return SkillWhy::Gear;
	if (rq.ammo != 0) {
		const int16 idx = sd->equip_index[EQI_AMMO];
		if (idx < 0 || sd->inventory_data[idx] == nullptr || !(rq.ammo & (1 << sd->inventory_data[idx]->subtype)))
			return SkillWhy::Gear;
	}
	// #380: o que a habilidade pede montado/acompanhado (mesma regra do skill_check_condition_castbegin).
	// Sem isto o servidor recusava (Hawk Rush sem falcao) e a habilidade ia para o castigo.
	switch (rq.state) {
		case ST_SHIELD:
			if (sd->status.shield <= 0)
				return SkillWhy::Gear;
			break;
		case ST_RIDING:
			if (!pc_isriding(sd) && !pc_isridingdragon(sd))
				return SkillWhy::Mount;
			break;
		case ST_PECO:
			if (!pc_isriding(sd))
				return SkillWhy::Mount;
			break;
		case ST_FALCON:
			if (!pc_isfalcon(sd))
				return SkillWhy::Mount;
			break;
		case ST_CART:
			if (!pc_iscarton(sd))
				return SkillWhy::Mount;
			break;
		case ST_RIDINGDRAGON:
			if (!pc_isridingdragon(sd))
				return SkillWhy::Mount;
			break;
		case ST_WUG:
			if (!pc_iswug(sd))
				return SkillWhy::Mount;
			break;
		case ST_RIDINGWUG:
			if (!pc_isridingwug(sd))
				return SkillWhy::Mount;
			break;
		case ST_MADO:
			if (!pc_ismadogear(sd))
				return SkillWhy::Mount;
			break;
		case ST_ELEMENTALSPIRIT:
		case ST_ELEMENTALSPIRIT2:
			if (sd->ed == nullptr)
				return SkillWhy::Mount;
			break;
		default:
			break;  // escondido, posturas e agua sao passageiros: ver slot_ready
	}
	// O que o servidor vai cobrar neste nivel (Aid Potion pede so a pocao do nivel; equipamento pode dispensar a gema).
	const s_skill_condition need = skill_get_requirement(sd, id, lv);
	for (int32 k = 0; k < MAX_SKILL_ITEM_REQUIRE; ++k) {
		if (need.itemid[k] == 0)
			continue;
		const int32 idx = pc_search_inventory(sd, need.itemid[k]);
		if (idx < 0 || sd->inventory.u.items_inventory[idx].amount < need.amount[k]) {
			g_missing_item = static_cast<int32>(need.itemid[k]);  // #484: aviso "acabou X" na janela
			return SkillWhy::Item;
		}
	}
	return SkillWhy::None;
}

/// #380: o que muda durante a luta e o servidor tambem cobra: AP, esferas, zeny, status exigido
/// (combo, postura do Star Emperor, escondido). Ver skill_check_condition_castbegin.
SkillWhy slot_ready(map_session_data* sd, uint16 id, uint16 lv) {
	std::shared_ptr<s_skill_db> sk = skill_db.find(id);
	if (sk == nullptr)
		return SkillWhy::Gear;
	const s_skill_condition need = skill_get_requirement(sd, id, lv);
	const status_data* st = status_get_status_data(*sd);
	if (st != nullptr) {
		int64 ap = std::max(0, need.ap);
		if (need.ap_rate > 0)
			ap += static_cast<int64>(st->max_ap) * need.ap_rate / 100;
		if (ap > static_cast<int64>(st->ap))
			return SkillWhy::NoAp;
	}
	// #484: as habilidades de alma (Soul Reaper) e de servo (Dragon Knight) contam outro contador, nao as esferas
	// (skill_check_condition_castbegin). Antes o bot conferia sempre as esferas: a habilidade ficava como "faltam esferas".
	if (need.spiritball != 0) {
		const int32 want = need.spiritball < 0 ? 1 : need.spiritball;
		int32 have = sd->spiritball;
		switch (id) {
			case SP_SOULGOLEM: case SP_SOULSHADOW: case SP_SOULFALCON: case SP_SOULFAIRY: case SP_SOULCURSE: case SP_SPA:
			case SP_SHA: case SP_SWHOO: case SP_SOULUNITY: case SP_SOULDIVISION: case SP_SOULREAPER: case SP_SOULEXPLOSION:
			case SP_KAUTE: case SOA_EXORCISM_OF_MALICIOUS_SOUL:
				have = sd->soulball;
				break;
			case DK_SERVANT_W_SIGN: case DK_SERVANT_W_DEMOL:
				have = sd->servantball;
				break;
			case DK_SERVANT_W_PHANTOM:
				have = want;  // sai sem servo (gasta se tiver)
				break;
			default:
				break;
		}
		if (have < want)
			return SkillWhy::Resource;
	}
	// #484: amuletos do Kagerou/Oboro (KO_KAIHOU/KO_ZENKAI soltam os que voce tem; Four Charm pede os 10)
	if ((id == KO_KAIHOU || id == KO_ZENKAI) && (sd->spiritcharm_type == CHARM_TYPE_NONE || sd->spiritcharm <= 0))
		return SkillWhy::Resource;
	if (id == SS_FOUR_CHARM && (sd->spiritcharm_type == CHARM_TYPE_NONE || sd->spiritcharm < MAX_SPIRITCHARM))
		return SkillWhy::Resource;
	// #490: Warmth e Comfort do Star Gladiator so valem no mapa registrado (Feeling); Miracle libera.
	if (id == SG_SUN_WARM || id == SG_MOON_WARM || id == SG_STAR_WARM || id == SG_SUN_COMFORT || id == SG_MOON_COMFORT || id == SG_STAR_COMFORT) {
		const int32 k = id >= SG_SUN_COMFORT && id <= SG_STAR_COMFORT ? id - SG_SUN_COMFORT : id - SG_SUN_WARM;
		if (sd->sc.getSCE(SC_MIRACLE) == nullptr && (k < 0 || k > 2 || sd->m != sd->feel_map[k].m))
			return SkillWhy::Cond;
		// #611: o Comfort tambem pede o dia do astro (skill.cpp: sg_info[k].day_func, allow_skill_without_day). Warmth nao.
		if (id >= SG_SUN_COMFORT && id <= SG_STAR_COMFORT && sd->sc.getSCE(SC_MIRACLE) == nullptr
			&& !battle_config.allow_skill_without_day && !sg_info[k].day_func())
			return SkillWhy::Cond;
	}
	// #634: Star Burst / Star Cannon so dentro do seu Twinkling Galaxy (mesma conta do skill.cpp, USESKILL_FAIL_NEED_TWINKLING_GALAXY).
	if (id == SKE_STAR_BURST || id == SKE_STAR_CANNON) {
		bool inside = false;
		if (unit_data* ud = unit_bl2ud(sd))
			for (const std::shared_ptr<s_skill_unit_group>& g : ud->skillunits)
				if (g != nullptr && g->skill_id == SKE_TWINKLING_GALAXY && g->unit != nullptr
					&& distance_xy(sd->x, sd->y, g->unit->x, g->unit->y) <= skill_get_unit_range(g->skill_id, g->skill_lv)) {
					inside = true;
					break;
				}
		if (!inside)
			return SkillWhy::Cond;
	}
	// #634: All In The Sky (70 AP) nao gasta o AP do Enchanting Sky (120): so com 190 ou mais quando voce o tem.
	if (id == SKE_ALL_IN_THE_SKY && pc_checkskill(sd, SKE_ENCHANTING_SKY) > 0 && st != nullptr && st->ap < 190)
		return SkillWhy::NoAp;
	if (need.zeny > 0 && sd->status.zeny < need.zeny)
		return SkillWhy::Resource;
	for (const sc_type sc : need.status)
		if (sc != SC_NONE && sd->sc.getSCE(sc) == nullptr)
			return SkillWhy::Cond;
	status_change* sc = &sd->sc;
	switch (sk->require.state) {
		case ST_HIDDEN:
			if (!pc_ishiding(sd))
				return SkillWhy::Cond;
			break;
		case ST_SUNSTANCE:
			if (!sc->getSCE(SC_SUNSTANCE) && !sc->getSCE(SC_UNIVERSESTANCE))
				return SkillWhy::Cond;
			break;
		case ST_MOONSTANCE:
			if (!sc->getSCE(SC_LUNARSTANCE) && !sc->getSCE(SC_UNIVERSESTANCE))
				return SkillWhy::Cond;
			break;
		case ST_STARSTANCE:
			if (!sc->getSCE(SC_STARSTANCE) && !sc->getSCE(SC_UNIVERSESTANCE))
				return SkillWhy::Cond;
			break;
		case ST_UNIVERSESTANCE:
			if (!sc->getSCE(SC_UNIVERSESTANCE))
				return SkillWhy::Cond;
			break;
		default:
			break;
	}
	return SkillWhy::None;
}

/// #1745: AP que a habilidade gasta.
int32 ap_cost(map_session_data* sd, uint16 id, uint16 lv) {
	const s_skill_condition need = skill_get_requirement(sd, id, lv);
	const status_data* st = status_get_status_data(*sd);
	return std::max(0, need.ap) + (need.ap_rate > 0 && st != nullptr ? static_cast<int32>(static_cast<int64>(st->max_ap) * need.ap_rate / 100) : 0);
}

/// #1745: o AP que o bot guarda para o buff com "Juntar AP" (o primeiro da lista de suporte que esta em falta ou perto de acabar).
/// need = 0: nada a guardar. fill = ainda falta AP: quem da AP passa na frente.
struct ApGoal { uint16 id = 0; int32 need = 0; bool fill = false; };
ApGoal ap_goal(map_session_data* sd, const Bot& b, t_tick now) {
	const status_data* st = status_get_status_data(*sd);
	if (st == nullptr)
		return {};
	for (const SupSlot& sl : b.sups) {
		const uint16 learned = pc_checkskill(sd, sl.id);
		if (!sl.on || !sl.fill || learned == 0)
			continue;
		const int32 need = ap_cost(sd, sl.id, sl.lv == 0 ? learned : std::min<uint16>(sl.lv, learned));
		if (need <= 0 || need > static_cast<int32>(st->max_ap))
			continue;
		if (const sc_type sc = skill_get_sc(sl.id); sc != SC_NONE)
			if (const status_change_entry* e = sd->sc.getSCE(sc); e != nullptr) {
				const TimerData* t = e->timer != INVALID_TIMER ? get_timer(e->timer) : nullptr;
				if (t == nullptr || DIFF_TICK(t->tick, now) > AP_AHEAD_MS)
					continue;   // ativo e longe de acabar: AP livre
			}
		return { sl.id, need, static_cast<int32>(st->ap) < need };
	}
	return {};
}

/// O monstro esta batendo no seu mercenario, homunculo ou elemental?
bool attacks_my_unit(const map_session_data* sd, const mob_data* md) {
	if (md->target_id == 0)
		return false;
	return (sd->md != nullptr && md->target_id == sd->md->id) || (sd->hd != nullptr && md->target_id == sd->hd->id)
		|| (sd->ed != nullptr && md->target_id == sd->ed->id);
}

int32 enemies_on(map_session_data* sd, bool units = false) {  // units: conta tambem quem ataca o seu mercenario
	int32 n = 0;
	MobScan it(sd->m);   // #465: só os monstros deste mapa
	for (block_list* bl = it.first(); it.exists(); bl = it.next()) {
		mob_data* md = reinterpret_cast<mob_data*>(bl);
		if (md->m == sd->m && md->status.hp > 0 && (md->target_id == sd->id || (units && attacks_my_unit(sd, md))))
			++n;
	}
	return n;
}

bool wanted(const Bot& b, int32 mob_id);

/// Skill de area ali pegaria monstro que nao e para tocar (desmarcado, MVP)?
bool area_vetoed(map_session_data* sd, const Bot& b, int16 cx, int16 cy, int32 r) {
	bool veto = false;
	MobScan it(sd->m);   // #465: só os monstros deste mapa
	for (block_list* bl = it.first(); it.exists() && !veto; bl = it.next()) {
		mob_data* md = reinterpret_cast<mob_data*>(bl);
		if (md->m != sd->m || md->status.hp <= 0 || cheb(md->x, md->y, cx, cy) > r)
			continue;
		if (md->get_bosstype() == BOSSTYPE_MVP && !(b.hunt_mvp && wanted(b, md->mob_id)))
			veto = true;
		else if (!wanted(b, md->mob_id) && md->target_id != sd->id && !attacks_my_unit(sd, md))
			veto = true;
	}
	return veto;
}

int32 attack_element(map_session_data* sd);
int32 pct(uint32 a, uint32 b);

/// Chefe ou MVP (para as regras "so em chefe" do catalogo).
bool is_boss(const mob_data* md) {
	return md != nullptr && md->get_bosstype() != BOSSTYPE_NONE;
}

bool is_undead(mob_data* md) {
	const status_data* ts = md ? status_get_status_data(*md) : nullptr;
	return ts != nullptr && battle_check_undead(ts->race, ts->def_ele);
}

bool is_demon(mob_data* md) {
	const status_data* ts = md ? status_get_status_data(*md) : nullptr;
	return ts != nullptr && ts->race == RC_DEMON;
}

/// #481/#482: o alvo serve para esta habilidade? (cura so fere morto-vivo; Turn Undead falha fora dele; Divest so em chefe)
bool target_fits(uint16 id, mob_data* md) {
	const ClassRule* r = class_rule(id);
	if (r == nullptr)
		return true;
	if ((r->roles & ROLE_UNDEAD) && !is_undead(md) && !((r->roles & ROLE_DEMON) && is_demon(md)))
		return false;
	if ((r->roles & ROLE_BOSS) && !is_boss(md))
		return false;
	return true;
}

/// #1850: linha do Alchemist (Alchemist, Creator, Genetic, Biolo). As habilidades dela sao fisicas e o dano sai do ensaio, sem precisar do Medidor.
bool alchemist_line(const map_session_data* sd) {
	return (sd->class_ & MAPID_SECONDMASK) == MAPID_ALCHEMIST;
}

/// #1850: o elemento do Cart Cannon e do Arm Cannon e o da bola de canhao, nao o da arma. Com a municao no automatico, o da bola que o bot vai por:
/// sem isto ele largava um Fantasma que a Soul Cannon Ball da mochila feria.
int32 ball_element(map_session_data* sd, mob_data* md) {
	int32 idx = sd->equip_index[EQI_AMMO];
	const auto it = g_bots.find(sd->status.char_id);
	if (it != g_bots.end() && it->second.mun_on && it->second.ammo_manual == 0)
		if (const int32 want = best_ammo(sd, it->second, md); want >= 0)
			idx = want;
	return idx >= 0 ? ammo_element(sd->inventory_data[idx]) : ELE_NEUTRAL;
}

/// Eficacia do elemento da habilidade contra o alvo, em % (100 = normal, 0 = nao fere, negativo = cura). #129
int32 skill_eff(map_session_data* sd, uint16 id, uint16 lv, mob_data* md) {
	const ClassRule* r = class_rule(id);
	const bool heal_atk = r != nullptr && (r->roles & ROLE_HEALATK);
	if (!heal_atk && (!skill_damages(id) || skill_get_nk(id, NK_IGNOREELEMENT)))
		return 100;
	int32 ele = heal_atk ? ELE_HOLY : skill_get_ele(id, lv);  // #481: a cura fere como Sagrado
	if (skill_get_ammotype(id) & (1 << AMMO_CANNONBALL))
		ele = ball_element(sd, md);
	else if (ele == ELE_WEAPON || ele == ELE_ENDOWED)
		ele = attack_element(sd);
	else if (ele < ELE_NEUTRAL || ele >= ELE_ALL)
		return 100;  // aleatorio
	const status_data* ts = status_get_status_data(*md);
	if (ts == nullptr)
		return 100;
	return static_cast<int32>(battle_attr_fix(sd, md, 100, ele, ts->def_ele, ts->ele_lv));
}

/// Faixa da habilidade contra o alvo: 0 Forte (>100%), 1 Normal, 2 Fraca (abaixo do limite), 3 nula (nao fere ou cura).
int32 skill_tier(map_session_data* sd, const Bot& b, const SkillSlot& sl, uint16 lv, mob_data* md) {
	if (b.ele_thr <= 0 || sl.noele)
		return 1;
	const int32 eff = skill_eff(sd, sl.id, lv, md);
	return eff <= 0 ? 3 : eff > 100 ? 0 : eff >= b.ele_thr ? 1 : 2;
}

/// #482: debuff = o catalogo diz, ou o banco: habilidade de ataque sem dano que deixa um status no alvo (Decrease AGI, Provoke).
bool is_debuff(uint16 id) {
	const ClassRule* r = class_rule(id);
	if (r != nullptr && (r->roles & (ROLE_AMP | ROLE_HEALATK)))
		return false;
	if (r != nullptr && (r->roles & ROLE_DEBUFF))
		return true;
	const int32 kind = skill_kind(id);
	return (kind == 0 || kind == 1) && !skill_damages(id) && skill_get_sc(id) != SC_NONE;
}

/// #486: a protecao padrao da habilidade perigosa deixa usar agora?
bool danger_ok(map_session_data* sd, uint16 id, mob_data* md) {
	const ClassRule* r = class_rule(id);
	if (r == nullptr || r->danger == Danger::None)
		return true;
	const status_data* st = status_get_status_data(*sd);
	const int32 my_hp = st != nullptr ? pct(st->hp, st->max_hp) : 100;
	switch (r->danger) {
		case Danger::Never:
			return false;
		case Danger::HpCost:
		case Danger::Root:
			return my_hp >= r->hp_min;
		case Danger::Berserk:
			return my_hp >= r->hp_min && is_boss(md);
		case Danger::Finisher:
			// Asura zera o SP: so num chefe/MVP ou para acabar com um monstro que ja esta pela metade.
			return md != nullptr && (is_boss(md) || pct(md->status.hp, md->status.max_hp) <= 50);
		default:
			return true;
	}
}

/// #486: zeny que as habilidades gastaram na ultima hora cabe mais este custo? (Mammonite, Cart Termination...)
bool zeny_ok(Bot& b, int32 cost, t_tick now) {
	if (cost <= 0 || b.zeny_limit <= 0)
		return true;
	b.zeny_log.erase(std::remove_if(b.zeny_log.begin(), b.zeny_log.end(),
		[now](const std::pair<t_tick, int32>& e) { return DIFF_TICK(now, e.first) > 3600000; }), b.zeny_log.end());
	int64 spent = 0;
	for (const auto& e : b.zeny_log)
		spent += e.second;
	return spent + cost <= b.zeny_limit;
}

/// Pode lancar esta habilidade agora? (recarga, SP, arma/item/montaria, AP/esferas/status) Geradores e amplificadores.
bool castable(map_session_data* sd, const Bot& b, uint16 id, uint16 lv, t_tick now) {
	if (lv == 0)
		return false;
	auto rt = b.skill_retry.find(id);
	if (rt != b.skill_retry.end() && DIFF_TICK(rt->second, now) > 0)
		return false;
	if (sd->scd.find(id) != sd->scd.end())
		return false;
	const status_data* st = status_get_status_data(*sd);
	if (st != nullptr && static_cast<uint32>(std::max(0, skill_get_sp(id, lv))) > st->sp)
		return false;
	return slot_gear(sd, id, lv) == SkillWhy::None && slot_ready(sd, id, lv) == SkillWhy::None;
}

/// #1607: andando na ultima celula do alcance, o servidor guarda o pedido para o proximo passo e devolve "nao saiu"
/// (stepaction, unit_skilluse_id2): o bot lia isso como recusa. Para antes de conjurar.
void stop_to_cast(map_session_data* sd, const block_list* target, uint16 id, uint16 lv) {
	const unit_data* ud = unit_bl2ud(sd);
	if (ud != nullptr && ud->walktimer != INVALID_TIMER && target->id != sd->id
		&& !battle_check_range(sd, target, skill_get_range2(sd, id, lv, true) - 1))
		unit_stop_walking(sd, USW_FIXPOS);
}

/// Lanca `id` em `target` (ou no chao dele) com a mesma regra de recarga/castigo do rodizio.
/// 1 lancou, 2 esperando o atraso de acao (o ataque basico foi parado), 0 o servidor recusou.
int32 cast_now(map_session_data* sd, Bot& b, uint16 id, uint16 lv, block_list* target, bool ground, t_tick now, bool combo = false) {
	unit_data* ud = unit_bl2ud(sd);
	if (ud != nullptr && ud->skilltimer != INVALID_TIMER)
		return 2;
	// Na janela do combo o servidor aceita a continuacao durante o atraso (unit_skilluse_id2 trata como combo).
	if (!combo && ud != nullptr && DIFF_TICK(ud->canact_tick, now) > 0) {
		if (ud->attacktimer != INVALID_TIMER)
			unit_stop_attack(sd);
		return 2;
	}
	stop_to_cast(sd, target, id, lv);
	const int32 ok = ground ? unit_skilluse_pos(sd, target->x, target->y, id, lv) : unit_skilluse_id(sd, target->id, id, lv);
	if (!ok) {
		int32& f = b.skill_fails[id];
		f = std::min(f + 1, 5);
		b.skill_retry[id] = now + std::min<t_tick>(SKILL_RETRY_MS << (f - 1), SKILL_RETRY_MAX_MS);
		return 0;
	}
	b.skill_fails[id] = 0;
	const int32 cd = pc_get_skillcooldown(sd, id, lv);
	b.skill_retry[id] = now + std::max(cd, 300);  // um respiro: o efeito (esfera, status) chega depois
	return 1;
}

/// Lanca uma habilidade que nao esta no rodizio (gerador, amplificador): em voce, no alvo ou no chao dele, pelo tipo.
int32 cast_helper(map_session_data* sd, Bot& b, uint16 id, uint16 lv, mob_data* md, bool on_target, t_tick now) {
	std::shared_ptr<s_skill_db> sk = skill_db.find(id);
	if (sk == nullptr)
		return 0;
	const bool ground = (sk->inf & INF_GROUND_SKILL) != 0;
	const bool at_target = md != nullptr && (on_target || ground || (sk->inf & INF_ATTACK_SKILL));
	if (at_target && !battle_check_range(sd, md, std::max(1, skill_get_range2(sd, id, lv, true))))
		return 0;
	const int32 res = cast_now(sd, b, id, lv, at_target ? static_cast<block_list*>(md) : static_cast<block_list*>(sd), ground, now);
	if (res == 1) {
		++b.casts;
		b.last_skill = id;
		SkillDiag& d = b.diag[id];
		++d.casts;
		d.last_cast = now;
	}
	return res;
}

/// #483/#484: a habilidade espera um status ou recurso que outra cria (Sight, Estin, Rolling Cutter, Crimson Marker, a
/// postura do Inquisitor): lanca o gerador agora. 1 lancou, 2 esperando, 0 nao deu.
int32 try_gen(map_session_data* sd, Bot& b, const ClassRule* r, mob_data* md, t_tick now) {
	if (r == nullptr || r->gen == 0)
		return 0;
	const uint16 lv = pc_checkskill(sd, r->gen);
	if (!castable(sd, b, r->gen, lv, now))
		return 0;
	return cast_helper(sd, b, r->gen, lv, md, r->gen_on_target, now);
}

/// #482: logo antes do golpe forte, o amplificador da lista (Lex Aeterna no alvo, Spider Web antes de fogo, Mystical
/// Amplification antes de magia). Nunca sozinho. 1 lancou, 2 esperando, 0 nenhum.
int32 try_amp(map_session_data* sd, Bot& b, mob_data* md, uint16 heavy, uint16 hlv, t_tick now) {
	for (const SkillSlot& a : b.skills) {
		const ClassRule* r = class_rule(a.id);
		if (!a.on || r == nullptr || !(r->roles & ROLE_AMP))
			continue;
		const uint16 lv = slot_level(sd, a);
		if (!castable(sd, b, a.id, lv, now))
			continue;
		if (a.id == HW_MAGICPOWER) {
			if (skill_get_type(heavy) != BF_MAGIC || sd->sc.getSCE(SC_MAGICPOWER) != nullptr)
				continue;
		} else {
			if (r->amp_ele >= 0 && skill_get_ele(heavy, hlv) != r->amp_ele)
				continue;
			const sc_type asc = r->debuff_sc != SC_NONE ? r->debuff_sc : skill_get_sc(a.id);
			if (asc != SC_NONE && md->sc.getSCE(asc) != nullptr)
				continue;
		}
		const int32 res = cast_helper(sd, b, a.id, lv, md, a.id != HW_MAGICPOWER, now);
		if (res != 0)
			return res;
	}
	return 0;
}

/// #1610: quanto um uso prende o personagem (conjuracao + atraso), em ms, com o equipamento e os buffs de agora.
int32 skill_busy_ms(map_session_data* sd, uint16 id, uint16 lv) {
	int32 t = skill_castfix(sd, id, lv);
#ifdef RENEWAL_CAST
	t = skill_vfcastfix(sd, t, id, lv);
#endif
	return std::max(0, t) + std::max(0, skill_delayfix(sd, id, lv));
}

/// #1729: o que as magias que pulsam no chao dao alem do golpe da propria skill. A formula via um golpe so e punha a Astral Strike e a
/// All Bloom atras de magia bem mais fraca. `filha` = o golpe interno de cada pulso (0 = a propria skill); `pct` = quantos pulsos pegam
/// um alvo parado (os botoes da All Bloom e as pedras da Violent Quake caem em celulas sorteadas da area).
struct Pulso { uint16 id; uint16 filha; int32 pct; };
constexpr Pulso PULSOS[] = {
	{ WZ_STORMGUST, 0, 100 }, { WZ_METEOR, 0, 50 }, { AG_RAIN_OF_CRYSTAL, 0, 100 }, { AG_MYSTERY_ILLUSION, 0, 100 }, { AG_STRANTUM_TREMOR, 0, 100 }, { AG_TORNADO_STORM, 0, 100 },
	{ AG_FLORAL_FLARE_ROAD, 0, 100 }, { AG_ASTRAL_STRIKE, AG_ASTRAL_STRIKE_ATK, 100 }, { AG_ALL_BLOOM, AG_ALL_BLOOM_ATK, 60 }, { AG_VIOLENT_QUAKE, AG_VIOLENT_QUAKE_ATK, 60 },
};
/// #1730: quanto falta (ms) para a habilidade sair da recarga. 0 = pronta.
t_tick cooldown_left(const map_session_data* sd, const Bot& b, uint16 id, t_tick now) {
	t_tick left = 0;
	if (const auto rt = b.skill_retry.find(id); rt != b.skill_retry.end())
		left = std::max<t_tick>(left, DIFF_TICK(rt->second, now));
	if (const auto cd = sd->scd.find(id); cd != sd->scd.end())
		if (const TimerData* t = get_timer(cd->second); t != nullptr)
			left = std::max<t_tick>(left, DIFF_TICK(t->tick, now));
	return left;
}

/// #1730: um golpe da magia neste alvo, com o equipamento, os buffs, o elemento e a MDEF de agora. E um ensaio: com g_ensaio ligado, o
/// battle_calc_damage volta antes de mexer nos status do alvo (Lex Aeterna, sono, Kyrie), e o Medidor de DPS nao conta.
/// Fisica (#1850): a media de tres golpes, porque ela erra e tem dano variavel.
int64 rehearse(map_session_data* sd, mob_data* md, uint16 id, uint16 lv, int32 targets) {
	const auto arrow = sd->state.arrow_atk;
	midgard::g_ensaio = true;
	if (skill_get_type(id) == BF_WEAPON) {
		int64 sum = 0;
		for (int32 k = 0; k < 3; ++k) {
			sd->state.arrow_atk = skill_get_ammotype(id) != 0;   // a conta zera depois de cada golpe
			const Damage d = battle_calc_attack(BF_WEAPON, sd, md, id, lv, std::max(1, targets));
			sum += std::max<int64>(0, d.damage + d.damage2);
		}
		midgard::g_ensaio = false;
		sd->state.arrow_atk = arrow;
		return sum / 3;
	}
	const Damage d = battle_calc_magic_attack(sd, md, id, lv, std::max(1, targets));
	midgard::g_ensaio = false;
	sd->state.arrow_atk = arrow;
	return std::max<int64>(0, d.damage);
}

/// #1730: o que cada habilidade da lista vale contra este alvo.
struct Worth {
	int64 dmg = 0;      // dano de um uso no alvo
	int64 val = 0;      // o que esse uso aproveita: no maximo a vida de cada monstro na area
	int32 busy = 1;     // quanto prende o personagem (ms), mais o que falta para o golpe matar
	int32 cd = 0;
	bool known = false; // tem dano calculado
	/// Tempo que ela cobra na comparacao. A de recarga curta e a que preenche: conta a recarga junto. Sem isto a Soul Vulcan Strike (0,5 s
	/// presa, 0,7 s de recarga) passava na frente da All Bloom e da Violent Quake sem a Climax, e as fortes saiam menos.
	int64 price() const { return busy + (cd <= QUICK_CD_MS ? cd : 0); }
};
/// Debuff que aumenta o dano das outras: a Comet deixa o Magic Poison (+50% em toda magia por 20 s).
struct Mark { uint16 id; sc_type sc; int32 pct; int32 ms; };
constexpr Mark MARKS[] = { { WL_COMET, SC_MAGIC_POISON, 50, 20000 } };
constexpr int32 WORTH_TICK_MS = 200;   // o passo do bot: nenhum uso custa menos que isto

void weigh(map_session_data* sd, const Bot& b, mob_data* md, size_t n, Worth* w) {
	// Os monstros em volta do alvo (e de voce, para as que saem em volta), de uma vez.
	struct Near { int32 at, me; int64 hp; };
	std::vector<Near> near;
	MobScan it(sd->m);
	for (block_list* bl = it.first(); it.exists(); bl = it.next()) {
		const mob_data* o = reinterpret_cast<const mob_data*>(bl);
		if (o->m == sd->m && o->status.hp > 0 && o != md && o->master_id != sd->id && cheb(o->x, o->y, md->x, md->y) <= 10)
			near.push_back({ cheb(o->x, o->y, md->x, md->y), cheb(o->x, o->y, sd->x, sd->y), static_cast<int64>(o->status.hp) });
	}
	int64 hp = std::max<int64>(1, md->status.hp);
	if (int32 done = 0, total = 0; midgard::treino_waves(*md, done, total) && total > done)   // dummy com vida xN: conta as ondas que faltam
		hp *= total - done;
	const status_change_entry* climax = sd->sc.getSCE(SC_CLIMAX);
	const int32 clv = climax != nullptr ? climax->val1 : 0;
	int64 per_s = 0;   // dano por segundo das outras, para saber quanto vale um debuff
	for (size_t k = 0; k < n; ++k) {
		const SkillSlot& sl = b.skills[k];
		const uint16 lv = slot_level(sd, sl);
		Worth& x = w[k];
		if (!sl.on || lv == 0)
			continue;
		x.busy = std::max(WORTH_TICK_MS, skill_busy_ms(sd, sl.id, lv));
		if (!skill_damages(sl.id))
			continue;
		const int32 kind = skill_kind(sl.id), splash = skill_get_splash(sl.id, lv);
		const int32 area = kind == 1 ? std::max(splash, 2) : splash;
		int32 hits = 1;
		for (const Near& o : near)
			hits += (kind == 2 ? o.me : o.at) <= area;
		int32 lasts = 0;
		if (skill_get_type(sl.id) == BF_WEAPON && alchemist_line(sd)) {   // #1850
			x.dmg = rehearse(sd, md, sl.id, lv, hits);
			x.busy = std::max<int32>(x.busy, sd->battle_status.amotion) + WORTH_TICK_MS;   // o golpe prende pela velocidade de ataque, e o bot so repara no passo seguinte
		} else if (skill_get_type(sl.id) != BF_MAGIC) {
			x.dmg = midgard::dps_measured(sd->status.char_id, sl.id, md->status.race, md->status.size);
			if (x.dmg <= 0)
				continue;
		} else {
			const auto p = std::find_if(std::begin(PULSOS), std::end(PULSOS), [&](const Pulso& q) { return q.id == sl.id; });
			const int32 every = p != std::end(PULSOS) ? skill_get_unit_interval(sl.id) : 0;
			const int32 n_pulse = every > 0 ? skill_get_time(sl.id, lv) / every : 0;
			if (n_pulse <= 0)
				x.dmg = rehearse(sd, md, sl.id, lv, hits);
			else {
				lasts = skill_get_time(sl.id, lv);
				x.dmg = rehearse(sd, md, p->filha != 0 ? p->filha : sl.id, lv, hits) * n_pulse * p->pct / 100;
				if (sl.id == AG_ASTRAL_STRIKE)
					x.dmg += rehearse(sd, md, sl.id, lv, hits);
				// A Climax muda quantos golpes caem (battle.cpp ja conta o que muda no dano): no 4 nao ferem, so deixam o status.
				if ((sl.id == AG_ALL_BLOOM && clv == 2) || (sl.id == AG_VIOLENT_QUAKE && clv == 1))
					x.dmg *= 2;
				else if ((sl.id == AG_ALL_BLOOM || sl.id == AG_VIOLENT_QUAKE) && clv == 4)
					x.dmg = 0;
				else if (sl.id == AG_ALL_BLOOM && clv == 5)
					x.dmg += rehearse(sd, md, AG_ALL_BLOOM_ATK2, lv, hits);
			}
		}
		x.known = true;
		x.val = std::min(x.dmg, hp);
		for (const Near& o : near)
			if ((kind == 2 ? o.me : o.at) <= area)
				x.val += std::min(x.dmg, o.hp);
		x.cd = std::max(0, pc_get_skillcooldown(sd, sl.id, lv));
		per_s += x.dmg * 1000 / (x.busy + x.cd);
		if (lasts > 0 && x.dmg >= hp)   // so a parte do efeito que ele precisa para morrer
			x.busy += static_cast<int32>(lasts * hp / x.dmg);
	}
	for (const Mark& m : MARKS)
		for (size_t k = 0; k < n; ++k) {
			Worth& x = w[k];
			if (b.skills[k].id != m.id || !x.known)
				continue;
			const status_change_entry* e = md->sc.getSCE(m.sc);
			const TimerData* t = e != nullptr && e->timer != INVALID_TIMER ? get_timer(e->timer) : nullptr;
			if (e != nullptr && (t == nullptr || DIFF_TICK(t->tick, gettick()) > 1500))
				continue;   // ja tem
			x.val += std::min(per_s * m.ms / 1000, hp) * m.pct / 100;
		}
	// O AP vale o que a habilidade que o gasta tira com ele, menos o que a de recarga curta tiraria no tempo dela. Sem isto a Mystery
	// Illusion (0 contra Dark, 5 AP) nao saia mais depois da Climax, e a Astral Strike (15 AP) ficava sem AP.
	const status_data* st = status_get_status_data(*sd);
	int64 fill_val = 0, fill_ms = 1;   // quem quase nao tem recarga: o que aproveita e em quanto tempo
	for (size_t k = 0; k < n; ++k)
		if (w[k].known && w[k].cd <= QUICK_CD_MS && w[k].val * fill_ms > fill_val * w[k].price()) {
			fill_val = w[k].val;
			fill_ms = w[k].price();
		}
	int64 per_ap = 0;
	for (size_t k = 0; k < n; ++k) {
		const int32 cost = w[k].known ? ap_cost(sd, b.skills[k].id, slot_level(sd, b.skills[k])) : 0;
		if (cost > 0)
			per_ap = std::max(per_ap, (w[k].val - fill_val * w[k].busy / fill_ms) / cost);
	}
	if (per_ap <= 0 || st == nullptr)
		return;
	for (size_t k = 0; k < n; ++k) {
		const SkillSlot& sl = b.skills[k];
		const uint16 lv = slot_level(sd, sl);
		const int32 give = w[k].known ? skill_get_giveap(sl.id, lv) : 0;
		if (give > 0 && st->ap + give <= st->max_ap && skill_eff(sd, sl.id, lv, md) >= 0)
			w[k].val += per_ap * give;
	}
}

/// Tenta uma habilidade do rodizio no alvo. 1 = lancou, 2 = ocupado conjurando, 0 = nenhuma serve agora
/// (b.skill_why diz por que).
int32 try_skills(map_session_data* sd, Bot& b, mob_data* md, t_tick now) {
	b.skill_why = SkillWhy::Empty;
	b.skill_need_reach = 0;
	b.missing_item = 0;
	if (b.atk_mode == 0 || b.skills.empty())
		return 0;
	unit_data* ud = unit_bl2ud(sd);
	if (ud != nullptr && ud->skilltimer != INVALID_TIMER) {
		b.skill_why = SkillWhy::Casting;
		return 2;
	}
	// #1607: silenciado, congelado...: nada sai e a culpa nao e da habilidade nem do alvo. Espera passar, sem castigo.
	if (sd->sc.cant.cast) {
		b.skill_why = SkillWhy::Refused;
		return 0;
	}
	const status_data* st = status_get_status_data(*sd);
	const int32 sp_pct = st && st->max_sp ? static_cast<int32>(static_cast<int64>(st->sp) * 100 / st->max_sp) : 100;
	const int32 hp_pct = md->status.max_hp ? static_cast<int32>(static_cast<int64>(md->status.hp) * 100 / md->status.max_hp) : 100;
	int32 enemies = -1;  // so conta se alguma condicao pedir
	SkillWhy best = SkillWhy::Empty;
	auto note = [&](SkillWhy w) {
		// O motivo mais util: recarga/SP (vai sair sozinho) > alcance > condicao > equipamento.
		auto rank = [](SkillWhy x) {
			switch (x) {
				case SkillWhy::Cooldown: return 6;
				case SkillWhy::NoSp: return 5;
				case SkillWhy::GuardSp: return 5;
				case SkillWhy::NoAp: return 5;
				case SkillWhy::Range: return 4;
				case SkillWhy::Refused: return 4;
				case SkillWhy::Area: return 3;
				case SkillWhy::Combo: return 3;
				case SkillWhy::Element: return 2;
				case SkillWhy::Cond: return 2;
				case SkillWhy::Resource: return 2;
				case SkillWhy::Target: return 2;
				case SkillWhy::Danger: return 2;
				case SkillWhy::Zeny: return 2;
				case SkillWhy::Item: return 1;
				case SkillWhy::Gear: return 1;
				case SkillWhy::Mount: return 1;
				default: return 0;
			}
		};
		if (rank(w) > rank(best))
			best = w;
	};
	// #491: o motivo de cada habilidade, para o diagnostico da aba Avancado.
	bool quiet = false;
	auto mark = [&](uint16 id, SkillWhy w) {
		if (quiet)
			return;
		note(w);
		SkillDiag& d = b.diag[id];
		if (d.first_seen == 0)
			d.first_seen = now;
		const int32 wi = static_cast<int32>(w);
		if (wi >= 0 && wi < WHY_COUNT)
			++d.why[wi];
		d.last = w;
	};

	const size_t n = std::min(b.skills.size(), MAX_ATK_SKILLS);
	// #483: janela do combo aberta (SC_COMBO.val1 = a habilidade anterior): a continuacao passa na frente do rodizio.
	const status_change_entry* combo = sd->sc.getSCE(SC_COMBO);
	const int32 combo_from = combo != nullptr ? combo->val1 : 0;
	auto in_combo = [&](const ClassRule* r) {
		return combo_from != 0 && r != nullptr && (r->after[0] == combo_from || r->after[1] == combo_from || r->after[2] == combo_from);
	};
	bool has_amp = false;
	for (size_t k = 0; k < n; ++k) {
		const ClassRule* r = class_rule(b.skills[k].id);
		has_amp = has_amp || (b.skills[k].on && r != nullptr && (r->roles & ROLE_AMP));
	}

	// Prioridade por elemento (#129): primeiro as Fortes, depois as Normais e, so se nenhuma servir, as Fracas.
	// Dentro de cada faixa vale a ordem da lista (rodizio). Nula (nao fere ou cura o alvo) nunca sai.
	// 4 = o alvo nao serve para ela (#481: cura so em morto-vivo; Divest so em chefe).
	int32 tiers[MAX_ATK_SKILLS];
	for (size_t k = 0; k < n; ++k) {
		const SkillSlot& sl = b.skills[k];
		const uint16 lv = slot_level(sd, sl);
		if (lv > 0 && !target_fits(sl.id, md)) {
			tiers[k] = 4;
			if (sl.on)
				mark(sl.id, SkillWhy::Target);
			continue;
		}
		tiers[k] = lv == 0 ? 1 : skill_tier(sd, b, sl, lv, md);
		if (sl.on && tiers[k] == 3)
			mark(sl.id, SkillWhy::Element);
	}
	// #1730: pelo dano: a ordem e o que cada uma aproveita por ms preso. Elemento, MDEF, buffs e area ja entram na conta; a faixa vira
	// so "fere" (1) ou "nao fere" (3).
	Worth worth[MAX_ATK_SKILLS];
	size_t by_worth[MAX_ATK_SKILLS];
	int64 top_dmg = 0;
	if (b.by_dmg) {
		weigh(sd, b, md, n, worth);
		for (size_t k = 0; k < n; ++k) {
			by_worth[k] = k;
			top_dmg = std::max(top_dmg, worth[k].dmg);
			if (worth[k].known && tiers[k] != 4)
				tiers[k] = worth[k].val <= 0 && !b.skills[k].noele ? 3 : 1;   // "ignorar o elemento": sai mesmo sem ferir
			else if (tiers[k] < 3)
				tiers[k] = 1;
		}
		std::stable_sort(by_worth, by_worth + n, [&](size_t x, size_t y) { return worth[x].val * worth[y].price() > worth[y].val * worth[x].price(); });
	}
	// #482: a habilidade de dano mais cara da lista e a "forte" (o amplificador sai logo antes dela). So conta a
	// que pode sair neste alvo (#1728): a cara que nao fere, sem AP ou em volta de voce com o alvo longe prendia o amplificador para sempre.
	int32 heavy_sp = 0;
	for (size_t k = 0; k < n; ++k) {
		const SkillSlot& sl = b.skills[k];
		const ClassRule* r = class_rule(sl.id);
		const uint16 lv = slot_level(sd, sl);
		if (sl.on && lv > 0 && !(r && (r->roles & ROLE_AMP)) && (skill_damages(sl.id) || (r && (r->roles & ROLE_HEALATK)))
			&& tiers[k] < 3 && slot_ready(sd, sl.id, lv) != SkillWhy::NoAp
			&& (skill_kind(sl.id) != 2 || cheb(sd->x, sd->y, md->x, md->y) <= slot_reach(sd, sl.id, lv)))
			heavy_sp = std::max(heavy_sp, skill_get_sp(sl.id, lv));
	}
	// #1745: juntando AP para um buff. Quem gasta AP espera, a menos que seja a unica habilidade que fere este alvo; quem da AP
	// passa na frente, uma sim, outra nao, para o dano nao parar (a Storm Cannon tem recarga de 0,3 s).
	const ApGoal goal = ap_goal(sd, b, now);
	size_t by_ap[MAX_ATK_SKILLS];
	bool spare = false;   // ha dano sem gastar AP contra este alvo
	if (goal.need > 0) {
		for (size_t k = 0; k < n; ++k) {
			const SkillSlot& sl = b.skills[k];
			const ClassRule* r = class_rule(sl.id);
			const uint16 lv = slot_level(sd, sl);
			by_ap[k] = k;
			spare = spare || (sl.on && lv > 0 && tiers[k] < 3 && skill_damages(sl.id) && ap_cost(sd, sl.id, lv) <= 0
				&& (r == nullptr || (r->danger != Danger::Never && !(r->roles & ROLE_AMP))));
		}
		std::stable_sort(by_ap, by_ap + n, [&](size_t x, size_t y) {
			return skill_get_giveap(b.skills[x].id, std::max<uint16>(1, slot_level(sd, b.skills[x]))) > skill_get_giveap(b.skills[y].id, std::max<uint16>(1, slot_level(sd, b.skills[y])));
		});
	}
	// Passe 0: continuacao do combo aberto; FILL: quem da AP (#1745); 1..3: faixas Forte, Normal, Fraca; no fim, FILL de novo: se nada
	// mais saiu, vale repetir quem da AP.
	constexpr int32 FILL = 9;
	constexpr int32 PASSES[] = { 0, FILL, 1, 2, 3, FILL };
	bool filled = false;
	for (const int32 pass : PASSES) {
	quiet = pass == FILL;   // o motivo de cada habilidade ja e contado no rodizio
	if (pass == FILL) {
		const bool vez = goal.fill && (filled || !b.ap_turn);
		filled = true;
		if (!vez)
			continue;
	}
	for (size_t k = 0; k < n; ++k) {
		const size_t idx = pass == 0 ? k : pass == FILL ? by_ap[k] : b.by_dmg ? by_worth[k] : (b.rot + k) % n;
		const SkillSlot& sl = b.skills[idx];
		if (!sl.on)
			continue;
		const ClassRule* r = class_rule(sl.id);
		const bool combo_now = in_combo(r);
		if (pass == FILL) {
			// O AP entra quando a habilidade sai, mesmo sem ferir (Mystery Illusion contra Dark). So nao vale curar o alvo.
			const uint16 glv = slot_level(sd, sl);
			if (combo_now || glv == 0 || skill_get_giveap(sl.id, glv) <= 0 || tiers[idx] == 4 || (tiers[idx] == 3 && skill_eff(sd, sl.id, glv, md) < 0))
				continue;
		} else if (pass == 0 ? !combo_now : (combo_now || tiers[idx] != pass - 1))
			continue;
		if (pass == 0 && tiers[idx] >= 3)
			continue;
		const uint16 lv = slot_level(sd, sl);
		const int32 kind = skill_kind(sl.id);
		if (lv == 0 || kind < 0)
			continue;
		if (r != nullptr) {
			if (r->danger == Danger::Never) {
				mark(sl.id, SkillWhy::Danger);
				continue;
			}
			if (r->roles & ROLE_AMP)
				continue;  // #482: so sai colada no golpe forte (try_amp)
			if ((r->roles & ROLE_COMBO) && r->after[0] != 0 && !combo_now) {
				mark(sl.id, SkillWhy::Combo);  // #483: fora da janela do combo
				continue;
			}
		}
		auto rt = b.skill_retry.find(sl.id);
		if (rt != b.skill_retry.end() && DIFF_TICK(rt->second, now) > 0) {
			// #1607: o mesmo relogio guarda a recarga de verdade e o castigo de quem foi recusada.
			auto fl = b.skill_fails.find(sl.id);
			mark(sl.id, fl != b.skill_fails.end() && fl->second > 0 ? SkillWhy::Refused : SkillWhy::Cooldown);
			continue;
		}
		if (sd->scd.find(sl.id) != sd->scd.end()) {
			mark(sl.id, SkillWhy::Cooldown);
			continue;
		}
		if (st != nullptr && static_cast<uint32>(std::max(0, skill_get_sp(sl.id, lv))) > st->sp) {
			mark(sl.id, SkillWhy::NoSp);
			continue;
		}
		if (b.guard_sp > 0 && sp_pct < b.guard_sp) {
			mark(sl.id, SkillWhy::GuardSp);
			continue;
		}
		const SkillWhy gear = slot_gear(sd, sl.id, lv);
		if (gear != SkillWhy::None) {
			if (gear == SkillWhy::Item)
				b.missing_item = g_missing_item;
			mark(sl.id, gear);
			continue;
		}
		const SkillWhy ready = slot_ready(sd, sl.id, lv);
		if (ready != SkillWhy::None) {
			// #483: falta o status que outra habilidade cria (Sight antes do Sight Rasher, pilhas do Rolling Cutter).
			if (ready == SkillWhy::Cond && r != nullptr && r->gen != 0) {
				if (const int32 g = try_gen(sd, b, r, md, now))
					return g;
			}
			mark(sl.id, ready == SkillWhy::Cond && r != nullptr && r->gen != 0 ? SkillWhy::Combo : ready);
			continue;
		}
		if (goal.need > 0 && spare && st != nullptr) {   // #1745: o AP guardado e do buff
			if (const int32 cost = ap_cost(sd, sl.id, lv); cost > 0 && static_cast<int32>(st->ap) - cost < goal.need) {
				mark(sl.id, SkillWhy::NoAp);
				continue;
			}
		}
		if (r != nullptr && r->self_sc[0] != SC_NONE) {
			bool has = false;
			for (sc_type s : r->self_sc)
				has = has || (s != SC_NONE && sd->sc.getSCE(s) != nullptr);
			if (!has) {
				if (const int32 g = try_gen(sd, b, r, md, now))
					return g;
				mark(sl.id, SkillWhy::Combo);
				continue;
			}
		}
		if (r != nullptr && r->tgt_sc != SC_NONE && md->sc.getSCE(r->tgt_sc) == nullptr) {
			if (const int32 g = try_gen(sd, b, r, md, now))
				return g;
			mark(sl.id, SkillWhy::Combo);
			continue;
		}
		if ((sl.hpmin >= 0 && hp_pct < sl.hpmin) || (sl.hpmax >= 0 && hp_pct > sl.hpmax)) {
			mark(sl.id, SkillWhy::Cond);
			continue;
		}
		if (sl.emin >= 0 || sl.emax >= 0) {
			if (enemies < 0)
				enemies = enemies_on(sd);
			if ((sl.emin >= 0 && enemies < sl.emin) || (sl.emax >= 0 && enemies > sl.emax)) {
				mark(sl.id, SkillWhy::Cond);
				continue;
			}
		}
		if (sl.efx) {
			const sc_type sc = skill_get_sc(sl.id);
			if (sc != SC_NONE && md->sc.getSCE(sc) != nullptr) {
				mark(sl.id, SkillWhy::Cond);
				continue;
			}
		}
		// #482: debuff sai uma vez por alvo e so renova quando o efeito acaba (nunca a cada tick). Com o alvo quase morto
		// (abaixo de 30%) nao vale a pena, a menos que voce tenha posto a sua propria faixa de HP.
		if (is_debuff(sl.id)) {
			const sc_type dsc = r != nullptr && r->debuff_sc != SC_NONE ? r->debuff_sc : skill_get_sc(sl.id);
			if (dsc != SC_NONE && md->sc.getSCE(dsc) != nullptr) {
				mark(sl.id, SkillWhy::Cond);
				continue;
			}
			auto d = b.debuffed.find(sl.id);
			if (d != b.debuffed.end() && d->second.first == md->id && (dsc == SC_NONE || DIFF_TICK(now, d->second.second) < DEBUFF_GAP_MS)) {
				mark(sl.id, SkillWhy::Cond);
				continue;
			}
			if (sl.hpmin < 0 && sl.hpmax < 0 && hp_pct < 30) {
				mark(sl.id, SkillWhy::Cond);
				continue;
			}
		}
		// #1730: a fraca so entra se couber na recarga das fortes. Atrasar uma forte custa a parte dela que se perde nesse tempo.
		// Sem dano (debuff): so se nao atrasar nenhuma. Marcada para ignorar o elemento: voce mandou sair, entao nao espera.
		if (b.by_dmg && pass != 0 && pass != FILL && !(sl.noele && worth[idx].dmg <= 0) && (worth[idx].known || !skill_damages(sl.id))) {
			int64 loss = 0;
			for (size_t j = 0; j < n; ++j) {
				const SkillSlot& o = b.skills[j];
				if (j == idx || !o.on || !worth[j].known || worth[j].val * worth[idx].price() <= worth[idx].val * worth[j].price())
					continue;
				const uint16 olv = slot_level(sd, o);
				const t_tick left = cooldown_left(sd, b, o.id, now);
				if (left <= 0 || left >= worth[idx].busy || slot_ready(sd, o.id, olv) != SkillWhy::None
					|| (goal.need > 0 && spare && ap_cost(sd, o.id, olv) > 0))
					continue;
				loss += worth[j].val * (worth[idx].busy - left) / (worth[j].cd + worth[j].busy);
			}
			if (loss > worth[idx].val) {
				mark(sl.id, SkillWhy::Cooldown);
				continue;
			}
		}
		if (!danger_ok(sd, sl.id, md)) {
			mark(sl.id, SkillWhy::Danger);  // #486: Grand Cross com HP baixo, Asura fora de chefe...
			continue;
		}
		const int32 zeny = skill_get_requirement(sd, sl.id, lv).zeny;
		if (!zeny_ok(b, zeny, now)) {
			mark(sl.id, SkillWhy::Zeny);
			continue;
		}
		const int32 reach = slot_reach(sd, sl.id, lv);
		if (kind == 2 ? cheb(sd->x, sd->y, md->x, md->y) > reach : kind != 3 && !battle_check_range(sd, md, reach)) {
			mark(sl.id, SkillWhy::Range);
			// #380: pronta e so longe. O hunt_step chega ate este alcance em vez de bater de onde esta
			// (Gale Storm e Crescive Bolt alcancam 9; o arco do Windhawk, ~14). "Em volta de voce" nao puxa
			// o personagem para o meio dos monstros.
			if (kind != 2 && b.skill_need_reach == 0 && !quiet)
				b.skill_need_reach = reach;
			continue;
		}
		if (kind == 1 || kind == 2) {
			const int32 area = std::max(skill_get_splash(sl.id, lv), 1);
			const int16 cx = kind == 2 ? sd->x : md->x, cy = kind == 2 ? sd->y : md->y;
			if (area_vetoed(sd, b, cx, cy, area)) {
				mark(sl.id, SkillWhy::Area);
				continue;
			}
		}
		// Ainda no atraso de acao. Com ASPD alto, cada golpe do ataque basico empurra o canact_tick e a
		// habilidade nunca achava a brecha (o jogador resolve parando o ataque): para o ataque basico e
		// solta a habilidade no proximo tick do bot, quando o atraso do ultimo golpe acabar.
		// #483: a continuacao do combo nao espera (o servidor aceita dentro da janela).
		if (!combo_now && ud != nullptr && DIFF_TICK(ud->canact_tick, now) > 0) {
			if (ud->attacktimer != INVALID_TIMER)
				unit_stop_attack(sd);
			b.skill_why = SkillWhy::Casting;
			return 2;
		}
		// #482: o amplificador (Lex Aeterna...) sai logo antes da habilidade de dano mais cara da lista.
		if (has_amp && !quiet && (b.by_dmg && top_dmg > 0 ? worth[idx].dmg * 10 >= top_dmg * 8 : heavy_sp > 0 && skill_get_sp(sl.id, lv) >= heavy_sp) && (skill_damages(sl.id) || (r && (r->roles & ROLE_HEALATK)))) {
			if (const int32 a = try_amp(sd, b, md, sl.id, lv, now)) {
				b.skill_why = a == 1 ? SkillWhy::None : SkillWhy::Casting;
				return a;
			}
		}
		if (kind == 0 || kind == 1)
			stop_to_cast(sd, md, sl.id, lv);
		const int32 ok = kind == 1 ? unit_skilluse_pos(sd, md->x, md->y, sl.id, lv)
			: kind == 2 || kind == 3 ? unit_skilluse_id(sd, sd->id, sl.id, lv)
			: unit_skilluse_id(sd, md->id, sl.id, lv);
		if (!ok) {
			// Recusada (requisito: combo, falcao, alvo...): 3, 6, 12 s, para nao repetir a falha.
			int32& f = b.skill_fails[sl.id];
			f = std::min(f + 1, 5);
			b.skill_retry[sl.id] = now + std::min<t_tick>(SKILL_RETRY_MS << (f - 1), SKILL_RETRY_MAX_MS);
			b.refused_now.insert(sl.id);
			mark(sl.id, SkillWhy::Refused);
			continue;
		}
		b.skill_fails[sl.id] = 0;
		b.refused_now.clear();
		b.refused_targets = 0;
		// #1609: quem morre no primeiro golpe nunca aparece com menos HP: o abate conta pela habilidade de dano que saiu nele.
		if (tiers[idx] < 3 && !(b.by_dmg && worth[idx].known && worth[idx].dmg <= 0) && (skill_damages(sl.id) || (r != nullptr && (r->roles & ROLE_HEALATK))))
			b.target_hit = true;
		{
			// A recarga so e registrada no fim da conjuracao: ja conta ela aqui.
			const int32 cd = pc_get_skillcooldown(sd, sl.id, lv);
			if (cd > 0)
				b.skill_retry[sl.id] = now + cd;
		}
		if (pass > 0 && pass != FILL)
			b.rot = idx + 1;  // a continuacao do combo e a vez do AP nao mexem no rodizio
		b.ap_turn = goal.fill && skill_get_giveap(sl.id, lv) > 0;
		++b.casts;
		b.last_skill = sl.id;
		if (zeny > 0)
			b.zeny_log.emplace_back(now, zeny);
		if (is_debuff(sl.id))
			b.debuffed[sl.id] = { md->id, now };
		SkillDiag& dg = b.diag[sl.id];
		if (dg.first_seen == 0)
			dg.first_seen = now;
		++dg.casts;
		dg.last_cast = now;
		dg.last = SkillWhy::None;
		b.skill_why = SkillWhy::None;
		return 1;
	}
	}
	b.skill_why = best;
	return 0;
}

/// Maior alcance entre as habilidades ligadas (para "so habilidades" se aproximar). 0 = nenhuma.
int32 skills_reach(map_session_data* sd, const Bot& b) {
	int32 r = 0;
	for (const SkillSlot& sl : b.skills) {
		const uint16 lv = slot_level(sd, sl);
		const int32 kind = skill_kind(sl.id);
		if (!sl.on || lv == 0 || kind < 0 || kind == 3 || !skill_damages(sl.id))
			continue;
		r = std::max(r, slot_reach(sd, sl.id, lv));
	}
	return r;
}

/// #1742: quanto falta (ms) para a primeira habilidade em recarga que ja alcanca o alvo daqui. INT32_MAX = nenhuma.
int32 wait_in_reach(map_session_data* sd, const Bot& b, const mob_data* md, t_tick now) {
	int32 least = INT32_MAX;
	for (const SkillSlot& sl : b.skills) {
		const auto d = b.diag.find(sl.id);
		if (!sl.on || d == b.diag.end() || d->second.last != SkillWhy::Cooldown || !battle_check_range(sd, md, slot_reach(sd, sl.id, slot_level(sd, sl))))
			continue;
		least = std::min(least, static_cast<int32>(cooldown_left(sd, b, sl.id, now)));
	}
	return least;
}

const char* why_state(SkillWhy w) {
	switch (w) {
		case SkillWhy::Cooldown: return "habilidade em recarga";
		case SkillWhy::NoSp: return "sem SP para a habilidade";
		case SkillWhy::GuardSp: return "guardando SP para os buffs";
		case SkillWhy::Cond: return "condicao da habilidade nao vale agora";
		case SkillWhy::Area: return "habilidade vetada na area";
		case SkillWhy::Element: return "habilidades sem efeito neste elemento";
		case SkillWhy::Gear: return "habilidades da lista nao servem nesta arma";
		case SkillWhy::Item: return "habilidades puladas por falta de item";
		case SkillWhy::Range: return "indo ate o alvo";
		case SkillWhy::NoAp: return "sem AP para a habilidade";
		case SkillWhy::Mount: return "habilidades pedem falcao, montaria ou carrinho";
		case SkillWhy::Resource: return "faltam esferas ou zeny para a habilidade";
		case SkillWhy::Target: return "habilidades nao servem neste alvo";
		case SkillWhy::Danger: return "habilidade perigosa esperando a hora certa";
		case SkillWhy::Combo: return "esperando o combo";
		case SkillWhy::Zeny: return "limite de zeny por hora";
		case SkillWhy::Refused: return "o servidor recusou a habilidade";
		default: return "nenhuma habilidade serve";
	}
}

// ---------------------------------------------------------------- cacar

/// O servidor aceita andar daqui ate (x,y) num pedido so? (mesma regra do unit_walktoxy)
bool server_can_walk(map_session_data* sd, int32 x, int32 y) {
	const NavGrid* g = nav_grid(sd->m);
	return g != nullptr && nav_server_leg(*g, { sd->x, sd->y }, { static_cast<int16>(x), static_cast<int16>(y) });
}

/// Elemento do seu ataque basico agora (arma, encantamento, flecha).
int32 attack_element(map_session_data* sd) {
	const status_data* st = status_get_status_data(*sd);
	int32 ele = st ? st->rhw.ele : ELE_NEUTRAL;
	if (sd->state.arrow_atk && sd->bonus.arrow_ele)
		ele = sd->bonus.arrow_ele;
	return ele;
}

/// O seu ataque basico tira HP desse monstro? (Neutro contra Fantasma nao tira.)
bool can_damage(map_session_data* sd, mob_data* md) {
	const status_data* ts = status_get_status_data(*md);
	if (ts == nullptr || midgard::dungeon_mob(md->mob_id))   // #1570: na dungeon nossa a etapa so anda com ele morto, e as habilidades podem ferir
		return true;
	return battle_attr_fix(sd, md, 100, attack_element(sd), ts->def_ele, ts->ele_lv) > 0;
}

bool same_party(map_session_data* a, map_session_data* b) {
	return a->status.party_id != 0 && a->status.party_id == b->status.party_id;
}
/// #870: o bot nao deixa mais de lado monstro "de outro jogador" ou "de outro personagem com o bot". O usuario joga sozinho
/// (com os personagens do grupo) e essas regras so atrapalhavam: o membro em Seguir ficava parado sem poder ajudar, o MVP de
/// caçada de um membro era largado. Qualquer monstro marcado serve para qualquer bot.

/// #1608: em "So habilidades", alguma habilidade de dano da lista fere este monstro agora? Sem isso o bot ficava parado na
/// frente de um Sagrado esperando AP para a unica que feria. Conta o elemento, o tipo de alvo e o AP; recarga, SP e item sao
/// passageiros ou ja tem aviso proprio. nullptr = fere (ou nao da para julgar: lista sem dano, dungeon nossa).
const char* skills_refuse(map_session_data* sd, const Bot& b, mob_data* md) {
	if (b.atk_mode != 2 || midgard::dungeon_mob(md->mob_id))   // chefe de dungeon troca de elemento: espera por ele
		return nullptr;
	bool any = false, no_ap = false;
	for (const SkillSlot& sl : b.skills) {
		const ClassRule* r = class_rule(sl.id);
		const uint16 lv = sl.on ? slot_level(sd, sl) : 0;
		if (lv == 0 || skill_kind(sl.id) < 0 || (r != nullptr && (r->danger == Danger::Never || (r->roles & ROLE_AMP)))
			|| !(skill_damages(sl.id) || (r != nullptr && (r->roles & ROLE_HEALATK))))
			continue;
		any = true;
		if (!target_fits(sl.id, md) || skill_tier(sd, b, sl, lv, md) == 3)
			continue;
		if (b.treino || slot_ready(sd, sl.id, lv) != SkillWhy::NoAp)
			return nullptr;
		no_ap = true;
	}
	return !any ? nullptr : no_ap ? "sem AP para a unica habilidade que o fere" : "suas habilidades nao ferem";
}

/// Por que a luta nao aceita esse monstro (nullptr = aceita). Vale para lutar e para escolher aonde ir.
const char* refuse_reason(map_session_data* sd, Bot& b, mob_data* md) {
	if (mob_hidden(sd, md))
		return "escondido";
	if (const char* why = skills_refuse(sd, b, md))
		return why;
	if (!b.sem_dano && b.atk_mode != 2 && !can_damage(sd, md) && !(b.mun_on && b.ammo_manual == 0 && best_ammo(sd, b, md) >= 0))
		return "imune ao seu ataque";
	return nullptr;
}

/// Melhor alvo por perto: quem te ataca primeiro, depois o de menor caminho real. 0 = nenhum.
mob_data* alvo_do_lider(map_session_data* sd, Bot& b);
bool alvo_da_fila(map_session_data* sd, int32 mob_id);
bool alvo_dos_abates(map_session_data* sd, int32 mob_id);

/**
 * #872: o Defensor (no Seguir) so entra na luta por causa deste monstro? Quando ele esta batendo em quem ele segue, nele
 * mesmo (ou no homunculo/mercenario), ou, com "Proteger o grupo", em alguem do grupo. O alvo de quem ele segue tambem conta
 * (vem do hunt_step, como no "Ajudar no alvo").
 */
bool ameaca_defensor(map_session_data* sd, const Bot& b, const mob_data* md, const map_session_data* lider) {
	if (md->target_id == 0)
		return false;
	if (md->target_id == sd->id || attacks_my_unit(sd, const_cast<mob_data*>(md)))
		return true;
	if (lider != nullptr && md->target_id == lider->id)
		return true;
	if (b.grp_protege) {
		map_session_data* o = map_id2sd(md->target_id);
		if (o != nullptr && o != sd && midgard::grupo_mesmo(*sd, *o))
			return true;
	}
	return false;
}

int32 hunt_pick(map_session_data* sd, Bot& b, const NavGrid& g, t_tick now, bool* aggro_out) {
	const int32 region = g.region_at(sd->x, sd->y);
	struct Cand { int32 d; int32 gid; Cell c; bool aggro; int32 rank; bool fav; };
	std::vector<Cand> cands;
	int32 out_rank = 0;  // #267/#388: alvo priorizado no mapa, fora da tela: largar o resto e ir ate ele
	map_session_data* lider = b.grupo_seguir ? midgard::grupo_lider_de(*sd) : nullptr;  // #789
	if (lider != nullptr && lider->m != sd->m)
		lider = nullptr;
	// #1626: nenhum alvo vivo no mapa (so o MVP marcado, esperando nascer): ficar apanhando parado nao serve a ninguem. Defende-se
	// mesmo com "Defender-se" desligado.
	bool defende = b.defend;
	if (!defende && !b.treino) {
		defende = true;
		MobScan vivos(sd->m);
		for (block_list* bl = vivos.first(); vivos.exists() && defende; bl = vivos.next()) {
			mob_data* md = reinterpret_cast<mob_data*>(bl);
			defende = !mob_valid(md, sd->m, b.hunt_mvp) || !wanted(b, md->mob_id);
		}
	}
	MobScan it(sd->m);   // #465: só os monstros deste mapa
	for (block_list* bl = it.first(); it.exists(); bl = it.next()) {
		mob_data* md = reinterpret_cast<mob_data*>(bl);
		if (!mob_valid(md, sd->m, b.hunt_mvp))
			continue;
		// #789: no Seguir, longe de quem voce controla nao interessa (a nao ser que esteja batendo nele mesmo)
		if (lider != nullptr && cheb(lider->x, lider->y, md->x, md->y) > b.grp_raio && md->target_id != sd->id)
			continue;
		// #872: o Defensor no Seguir nao procura monstro: so os que ameacam (quem segue, ele, o grupo)
		const bool ameaca = b.grupo_seguir && b.grp_luta == 1 && ameaca_defensor(sd, b, md, lider);
		if (b.grupo_seguir && b.grp_luta == 1 && !ameaca)
			continue;
		const int32 d = cheb(sd->x, sd->y, md->x, md->y);
		const int32 rank = prio_rank(b, md);
		// Tanque: quem ataca alguem do grupo conta como se atacasse voce.
		const bool on_unit = attacks_my_unit(sd, md);
		const bool aggro = md->target_id == sd->id || on_unit || (b.posture == 0 && attacks_ally(sd, md)) || ameaca;
		if (d > (aggro ? DEFEND_RADIUS : ENGAGE_RADIUS)) {
			if (rank > out_rank) {
				auto sk = b.skip_mob.find(md->id);
				if ((sk == b.skip_mob.end() || sk->second <= now) && refuse_reason(sd, b, md) == nullptr)
					out_rank = rank;
			}
			continue;
		}
		// Desmarcado so entra se estiver te atacando E a defesa estiver ligada. #872: no Defensor, a ameaca vale mesmo
		// desmarcada. #873: alvo da parada da fila do grupo neste mapa vale para todo membro do grupo.
		if (!wanted(b, md->mob_id) && !(aggro && defende) && !ameaca && !alvo_da_fila(sd, md->mob_id) && !alvo_dos_abates(sd, md->mob_id))
			continue;
		auto sk = b.skip_mob.find(md->id);
		if (sk != b.skip_mob.end() && sk->second > now && (!aggro || on_unit))
			continue;
		if (const char* why = refuse_reason(sd, b, md)) {
			b.refused = md->mob_id;
			b.refused_why = why;
			continue;
		}
		Cell c;
		if (!nav_nearest_walkable(g, md->x, md->y, region, 1, c))
			continue;  // outra sala / atras da parede sem passagem
		cands.push_back({ d, md->id, c, aggro, rank, favored(sd, md) });
	}
	// #267/#388: alvo priorizado na tela vem antes de tudo (MVP > chefe), ate de quem te ataca. Com um de prioridade maior fora da
	// tela, so se defende (o resto fica para depois): sem alvo aqui, o explorar (mob_goal) leva ate ele.
	int32 here_rank = 0;
	for (const Cand& c : cands)
		here_rank = std::max(here_rank, c.rank);
	if (out_rank > here_rank)
		cands.erase(std::remove_if(cands.begin(), cands.end(), [](const Cand& c) { return !c.aggro; }), cands.end());
	else if (here_rank > 0)
		cands.erase(std::remove_if(cands.begin(), cands.end(), [here_rank](const Cand& c) { return c.rank < here_rank; }), cands.end());
	if (cands.empty())
		return 0;
	std::sort(cands.begin(), cands.end(), [](const Cand& a, const Cand& c) {
		return a.aggro != c.aggro ? a.aggro : a.d < c.d;
	});
	if (cands.size() > static_cast<size_t>(HUNT_CANDIDATES))
		cands.resize(HUNT_CANDIDATES);
	int32 best = -1, best_score = 0;
	for (size_t i = 0; i < cands.size(); ++i) {
		int32 cost;
		if (cands[i].d <= 1) {
			cost = 0;
		} else {
			PathResult r = nav_find_path(g, { sd->x, sd->y }, cands[i].c);
			b.plan_us_total += r.micros;
			++b.plans;
			if (!r.ok) {
				b.skip_mob[cands[i].gid] = now + MOB_BAD_MS;
				continue;
			}
			cost = r.cost;
		}
		const int32 score = cost - (cands[i].aggro ? 100000 : 0) - (cands[i].fav ? 60 : 0);  // #490: 6 passos de vantagem
		if (best < 0 || score < best_score) {
			best = static_cast<int32>(i);
			best_score = score;
		}
	}
	if (best < 0)
		return 0;
	*aggro_out = cands[best].aggro;
	return cands[best].gid;
}

void drop_target(Bot& b, t_tick now, const char* state) {
	if (b.target != 0)
		b.skip_mob[b.target] = now + TARGET_SKIP_MS;
	++b.targets_dropped;
	b.target = 0;
	b.goal_mob = 0;
	b.state = state;
	reset_route(b);
}

void set_target(Bot& b, mob_data* md, bool aggro, t_tick now) {
	b.target = md->id;
	b.target_mob = md->mob_id;
	b.target_aggro = aggro;
	b.target_since = b.target_progress = now;
	b.target_hp = md->status.hp;
	b.target_hit = false;
	b.target_near = 0;
	b.refused_now.clear();
	b.goal_mob = 0;
	reset_route(b);
}

/// #1607: sem outro alvo por perto, mas com um monstro da lista escondido ao lado: revela com Ruwach ou Sight, se voce tem.
/// Com o efeito ja ligado nao insiste (quem ele nao revela fica para depois). Verdadeiro = cuidou do tick.
bool reveal_step(map_session_data* sd, Bot& b, t_tick now) {
	if (sd->sc.getSCE(SC_RUWACH) != nullptr || sd->sc.getSCE(SC_SIGHT) != nullptr)
		return false;
	uint16 id = 0, lv = 0;
	for (const uint16 s : { static_cast<uint16>(AL_RUWACH), static_cast<uint16>(MG_SIGHT) })
		if (const uint16 l = pc_checkskill(sd, s); id == 0 && l > 0 && castable(sd, b, s, l, now)) {
			id = s;
			lv = l;
		}
	if (id == 0)
		return false;
	const int32 area = std::max(1, skill_get_splash(id, lv));
	bool near = false;
	MobScan it(sd->m);   // #465: só os monstros deste mapa
	for (block_list* bl = it.first(); it.exists() && !near; bl = it.next()) {
		const mob_data* md = reinterpret_cast<mob_data*>(bl);
		near = cheb(sd->x, sd->y, md->x, md->y) <= area && mob_valid(md, sd->m, b.hunt_mvp) && wanted(b, md->mob_id) && mob_hidden(sd, md);
	}
	if (!near || cast_now(sd, b, id, lv, sd, false, now) == 0)
		return false;
	b.state = "revelando monstro escondido";
	return true;
}

/**
 * #871: o monstro em que quem ele segue esta batendo: o alvo do bot dele ou, jogando a mao, o alvo do ataque (ou da
 * habilidade) em andamento. So vale se for monstro valido no mapa, a ate `grp_raio` de quem segue e que ele possa ferir.
 */
mob_data* alvo_do_lider(map_session_data* sd, Bot& b) {
	map_session_data* l = midgard::grupo_lider_de(*sd);
	if (l == nullptr || l == sd || l->m != sd->m)
		return nullptr;
	int32 gid = 0;
	if (auto it = g_bots.find(l->status.char_id); it != g_bots.end() && it->second.mode == Mode::Hunt)
		gid = it->second.target;
	if (gid == 0) {
		const unit_data* ud = unit_bl2ud(l);
		if (ud != nullptr && ud->attacktimer != INVALID_TIMER)
			gid = ud->target;
		else if (ud != nullptr && ud->skilltimer != INVALID_TIMER)
			gid = ud->skilltarget;
	}
	mob_data* md = gid != 0 ? map_id2md(gid) : nullptr;
	if (!mob_valid(md, sd->m, true) || cheb(l->x, l->y, md->x, md->y) > b.grp_raio || refuse_reason(sd, b, md) != nullptr)
		return nullptr;
	return md;
}

/// Ainda preso na animacao do golpe (ou do dano)? Pedir para andar agora NAO e recusado: o
/// unit_walktoxy agenda o passo para depois. Um pedido por tick empilhava passos velhos, que
/// disparavam com o alvo ja no alcance, cancelavam o ataque e puxavam o personagem de volta.
bool walk_delayed(map_session_data* sd, t_tick now) {
	const unit_data* ud = unit_bl2ud(sd);
	return ud != nullptr && DIFF_TICK(ud->canmove_tick, now) > 0;
}

/// #489: sai da furtividade ao chegar no alvo. Chase Walk e Camouflage nao deixam atacar; Cloaking cai sozinho no golpe.
void leave_stealth(map_session_data* sd) {
	for (sc_type sc : { SC_CHASEWALK, SC_CAMOUFLAGE, SC_CLOAKING, SC_CLOAKINGEXCEED })
		if (sd->sc.getSCE(sc) != nullptr)
			status_change_end(sd, sc);
}

/// #1454: anda pelo caminho que o motor da dungeon achou, no trecho mais longo que o servidor aceita. `fuga`: pode pisar em área.
void dungeon_anda(map_session_data* sd, Bot& b, const midgard::t_caminho& cam, bool fuga, t_tick now) {
	const NavGrid* g = nav_grid(sd->m);
	if (g == nullptr || cam.empty() || walk_delayed(sd, now))
		return;
	b.issued = { -1, -1 };
	const unit_data* ud = unit_bl2ud(sd);
	for (size_t k = std::min<size_t>(cam.size(), battle_config.max_walk_path); k-- > 0;) {
		const auto [x, y] = cam[k];
		if (!nav_server_leg(*g, { sd->x, sd->y }, { x, y }) || (!fuga && !midgard::dungeon_livre(*sd, x, y)))
			continue;
		if (ud == nullptr || ud->walktimer == INVALID_TIMER || ud->to_x != x || ud->to_y != y)
			bot_walk(sd, b, x, y);
		return;
	}
}

/// #1454: com área no chão, chega ao alvo dando a volta. Tenta cada alcance, na ordem; sem volta possível, espera onde está.
void dungeon_volta(map_session_data* sd, Bot& b, const mob_data* md, std::initializer_list<int32> alcances, t_tick now) {
	midgard::t_caminho cam;
	b.goal_mob = 0;
	reset_route(b);
	b.target_progress = now;   // esperar o círculo não é estar travado
	b.target_near = 0;
	for (const int32 r : alcances)
		if (r > 0 && midgard::dungeon_caminho(*sd, md->x, md->y, r, cam) && !cam.empty()) {
			b.state = "dando a volta na area";
			dungeon_anda(sd, b, cam, false, now);
			return;
		}
	b.state = "esperando a area explodir";
}

/// Um tick do modo cacar. Verdadeiro = cuidou do tick (o seguidor de rota nao roda).
bool hunt_step(map_session_data* sd, Bot& b, const NavGrid& g, t_tick now) {
	// Alvo atual ainda vale?
	mob_data* md = b.target ? map_id2md(b.target) : nullptr;
	if (b.target != 0 && !mob_valid(md, sd->m, b.hunt_mvp)) {
		if (b.target_hit && (md == nullptr || md->status.hp == 0 || !midgard::dungeon_aqui(sd->m))) {   // chefe que ficou imune não é abate
			++b.kills;
			if (!b.treino)
				resumo_kill(sd, b.target_mob);
		}
		b.target = 0;
		b.goal_mob = 0;
		reset_route(b);
		md = nullptr;
	}
	// #1416: ajudante que cura o chefe passa na frente de tudo, até do alvo de quem ele segue.
	int32 primeiro = midgard::dungeon_prioridade(*sd);
	if (mob_data* aj = primeiro != 0 ? map_id2md(primeiro) : nullptr; aj != nullptr && mob_hidden(sd, aj))
		primeiro = 0;
	if (primeiro != 0 && primeiro != b.target)
		if (mob_data* aj = map_id2md(primeiro); aj != nullptr) {
			set_target(b, aj, true, now);
			md = aj;
		}
	// #871: "Ajudar no alvo de quem eu sigo": o alvo de quem ele segue passa na frente de tudo, mesmo no meio de outra luta.
	if (primeiro == 0 && b.grupo_seguir && (b.grp_ajuda || b.grp_luta == 1)) {   // #872: o Defensor sempre ajuda quem ele segue
		if (mob_data* lm = alvo_do_lider(sd, b); lm != nullptr && lm->id != b.target) {
			set_target(b, lm, false, now);
			md = lm;
		}
	}
	// #1607/#1608: o alvo se escondeu, ou nada da lista o fere agora: vai para outro na hora. Sem deixar de lado por 20 s: quando
	// ele reaparecer (ou o AP voltar), a escolha normal o pega de novo.
	// Conjurando, ou com o golpe ainda no ar, espera: se o alvo morrer dele, o abate conta.
	const unit_data* me = unit_bl2ud(sd);
	const bool casting = me != nullptr && me->skilltimer != INVALID_TIMER;
	const bool landing = b.target_hit && me != nullptr && DIFF_TICK(now, me->canact_tick) < CAST_LAND_MS;
	if (md != nullptr && !casting && (mob_hidden(sd, md) || (!landing && skills_refuse(sd, b, md) != nullptr))) {
		unit_stop_attack(sd);
		++b.targets_dropped;
		b.target = 0;
		b.goal_mob = 0;
		reset_route(b);
		md = nullptr;
	}
	// Reavalia: sem alvo, ou alguem comecou a te bater e o alvo atual nao e ele.
	// #267/#388: com prioridade ligada, quem esta abaixo do topo tambem e reavaliado (um MVP ou chefe que apareceu toma o lugar).
	const int32 cur_rank = md != nullptr ? prio_rank(b, md) : 0;
	const bool prio = prio_any(b);
	const int32 max_rank = b.hunt_mvp && b.mvp_first ? 2 : 1;
	if (primeiro == 0 && (b.target == 0 || ((!b.target_aggro || (prio && cur_rank < max_rank)) && DIFF_TICK(now, b.retarget_at) >= RETARGET_MS))) {
		b.retarget_at = now;
		bool aggro = false;
		const int32 pick = hunt_pick(sd, b, g, now, &aggro);
		mob_data* pm = pick != 0 ? map_id2md(pick) : nullptr;
		const int32 pick_rank = pm != nullptr ? prio_rank(b, pm) : 0;
		if (pick != 0 && (b.target == 0 || (pick != b.target && (prio ? pick_rank > cur_rank || (cur_rank == 0 && aggro && !b.target_aggro) : aggro)))) {
			mob_data* nm = map_id2md(pick);
			if (nm != nullptr) {
				set_target(b, nm, aggro, now);
				md = nm;
			}
		}
	}
	if (md == nullptr) {
		if (reveal_step(sd, b, now))
			return true;
		b.state = "procurando alvo";
		return false;  // sem alvo por perto: o explorar leva ate o proximo monstro
	}

	// Progresso: tirou HP ou andou.
	if (md->status.hp < b.target_hp) {
		b.target_hit = true;
		b.target_progress = now;
	}
	b.target_hp = md->status.hp;
	if (DIFF_TICK(b.last_move, b.target_progress) > 0)
		b.target_progress = b.last_move;
	if (DIFF_TICK(now, b.target_progress) > TARGET_STUCK_MS) {
		unit_stop_attack(sd);
		drop_target(b, now, "alvo fora de alcance, procurando outro");
		return true;
	}
	ammo_step(sd, b, md, now);
	if (!b.sem_dano && b.atk_mode != 2 && !can_damage(sd, md)) {
		if (b.mun_on && b.ammo_manual == 0 && best_ammo(sd, b, md) >= 0)
			return true;  // a municao certa esta sendo equipada
		unit_stop_attack(sd);
		drop_target(b, now, b.mun_on ? "sem municao que fira o alvo" : "alvo imune ao seu ataque");
		return true;
	}

	// Habilidades do rodizio (F4) antes do ataque basico.
	const int32 cast = try_skills(sd, b, md, now);
	if (cast != 0) {
		++b.ticks_skill;  // #491
		b.goal_mob = 0;
		reset_route(b);
		b.attacked = b.target;
		b.state = "usando habilidade";
		return true;
	}
	// #1742: em "So habilidades", uma habilidade pronta que so falhou pelo alcance puxa o personagem ate ela. A Comet (14) alcancava e estava
	// em recarga, e o bot esperava parado com a All Bloom e a Soul Vulcan (9) prontas. Sem caminho ate la (no_approach), fica onde esta.
	// Recarga curta: espera a que ja alcanca. Onde ha alguem para defender (Provacao da Cardinal), sair de perto dele perde a luta.
	const bool closer = b.atk_mode == 2 && b.skill_need_reach > 0 && b.no_approach != md->id && wait_in_reach(sd, b, md, now) > CLOSER_WAIT_MS
		&& !midgard::dungeon_defende(*sd);
	if (b.atk_mode == 2) {
		// So habilidades: nunca o ataque basico. No alcance de alguma, espera ela ficar pronta.
		const int32 reach = skills_reach(sd, b);
		if (reach == 0) {
			b.state = "nenhuma habilidade serve";
			b.target_progress = now;
			return true;
		}
		// #1607: varias habilidades recusadas neste alvo e nenhuma saiu: o problema e ele. Larga e tira o castigo delas, para o
		// proximo alvo nao comecar parado. Se acontecer com varios alvos seguidos, o castigo fica (a culpa e das habilidades).
		if (b.refused_now.size() >= static_cast<size_t>(REFUSED_SKILLS) && b.refused_targets < REFUSED_TARGETS && !sd->sc.cant.cast) {
			for (const uint16 id : b.refused_now) {
				b.skill_retry.erase(id);
				b.skill_fails[id] = 0;
			}
			b.refused_now.clear();
			++b.refused_targets;
			drop_target(b, now, "o servidor recusou a habilidade");
			return true;
		}
		if (battle_check_range(sd, md, reach) && !closer && (b.skill_why != SkillWhy::Range || b.no_approach == md->id)) {
			b.goal_mob = 0;
			reset_route(b);
			b.state = why_state(b.skill_why);
			// Recarga e SP passam sozinhos: esperar nao e estar travado.
			if (b.skill_why == SkillWhy::Cooldown || b.skill_why == SkillWhy::NoSp || b.skill_why == SkillWhy::GuardSp || sd->sc.cant.cast)
				b.target_progress = now;
			return true;
		}
	}

	// No alcance pela MESMA regra do servidor: para jogador o alcance e circular
	// (check_distance_client_bl) e exige linha livre (CELL_CHKWALL). Com a regra "quadrada"
	// o bot achava que alcancava na diagonal, o servidor tentava perseguir sozinho, falhava,
	// e o personagem ficava parado com o alvo marcado ate desistir.
	int32 range = std::max<int32>(1, status_get_range(sd));
	// #380: em "Habilidades e basico", uma habilidade pronta que so falhou pelo alcance puxa o personagem ate o
	// alcance dela. Antes o arco (~14) alcancava, o bot batia de longe e a habilidade de alcance 9 nunca saia.
	// Se nao der para chegar mais perto deste alvo (rio, desnivel), bate de onde esta (no_approach).
	const bool areas = midgard::dungeon_areas(*sd) && cheb(sd->x, sd->y, md->x, md->y) <= 22;   // #1454
	midgard::t_caminho cam;
	bool for_skill = b.atk_mode == 1 && b.skill_need_reach > 0 && b.skill_need_reach < range && b.no_approach != md->id;
	if (for_skill && areas && !midgard::dungeon_caminho(*sd, md->x, md->y, b.skill_need_reach, cam))
		for_skill = false;   // há área no meio: bate de onde está
	if (for_skill)
		range = b.skill_need_reach;
	unit_data* ud = unit_bl2ud(sd);
	const bool attacking = ud != nullptr && ud->target == md->id && ud->attacktimer != INVALID_TIMER;
	// Contra alvo andando o servidor da 1 celula a mais: com o ataque ja correndo, nao o cancela por isso.
	const bool in_range = b.atk_mode != 2 && (battle_check_range(sd, md, range)
		|| (attacking && unit_is_walking(md) && battle_check_range(sd, md, range + 1)));

	if (in_range && b.posture == 2 && range >= 4 && cheb(sd->x, sd->y, md->x, md->y) <= 1 && kite_away(sd, b, md, now))
		return true;
	if (in_range) {
		b.attacked = md->id;
		b.goal_mob = 0;
		reset_route(b);
		++b.ticks_basic;  // #491
		leave_stealth(sd);  // #489: Chase Walk/Camouflage nao deixam atacar: sai ao chegar no alvo
		if (ud != nullptr && ud->target == md->id)
			b.target_hit = true;  // o ataque esta nele: se morrer, o abate e seu
		if (attacking)
			b.target_near = 0;
		// #487: tocando cancao/danca o servidor nao deixa o ataque basico (SCS_NOATTACK). Fica ali tocando para o grupo;
		// a cancao acaba sozinha (ou pelo Adaptation sem luta) e o ataque volta.
		if (sd->sc.getSCE(SC_DANCING) != nullptr) {
			b.target_progress = now;
			b.state = "cantando";
			return true;
		}
		if (ud != nullptr && !attacking) {
			// Chegou: para aqui. Atacar andando so guarda o pedido, e o personagem seguia ate a celula do
			// monstro, de onde o servidor o empurra (official_cell_stack_limit).
			if (ud->walktimer != INVALID_TIMER)
				unit_stop_walking(sd, USW_FIXPOS);
			b.player_attack = false;
			unit_attack(sd, md->id, 1);
		}
		b.state = "atacando";
		return true;
	}
	// Fora do alcance: quem aproxima e a nossa rota (o seguidor so pede trechos que o servidor
	// aceita), nao a perseguicao do servidor. Assim que entrar no alcance, ataca.

	// #380: chegando ao alcance da habilidade e nao deu (sem rota, rodando em volta): desiste so da aproximacao.
	auto give_up = [&](const char* why) {
		if (for_skill || (closer && battle_check_range(sd, md, skills_reach(sd, b)))) {
			b.no_approach = md->id;
			b.target_near = 0;
			b.goal_mob = 0;
			reset_route(b);
			return true;  // no proximo tick bate de onde esta
		}
		drop_target(b, now, why);
		return true;
	};

	if (areas) {
		if (for_skill && attacking)
			unit_stop_attack(sd);
		if (b.atk_mode == 2)
			dungeon_volta(sd, b, md, { b.skill_need_reach > 0 ? b.skill_need_reach : 1, skills_reach(sd, b) }, now);
		else
			dungeon_volta(sd, b, md, { range, b.skill_need_reach > range ? b.skill_need_reach : 0 }, now);
		return true;
	}

	// Andando em volta do alvo sem nunca atacar: cada passo contava como progresso e nao desistia nunca.
	if (cheb(sd->x, sd->y, md->x, md->y) > TARGET_NEAR) {
		b.target_near = 0;
	} else if (b.target_near == 0) {
		b.target_near = now;
	} else if (DIFF_TICK(now, b.target_near) > TARGET_NEAR_MS) {
		return give_up("alvo fora de alcance, procurando outro");
	}

	// O ataque basico continua correndo de longe enquanto o bot anda: para, senao a rota briga com ele.
	if (for_skill && attacking)
		unit_stop_attack(sd);

	// Longe ou atras de obstaculo: rota global ate ele (o seguidor cuida; o alvo e rastreado).
	b.state = for_skill || (closer && battle_check_range(sd, md, skills_reach(sd, b))) ? "chegando ao alcance da habilidade" : "indo ate o alvo";
	if (b.goal_mob != md->id || b.wps.empty()) {
		Cell c;
		if (!nav_nearest_walkable(g, md->x, md->y, g.region_at(sd->x, sd->y), 1, c))
			return give_up("alvo fora de alcance, procurando outro");
		b.goal = c;
		b.goal_mob = md->id;
		if (!plan(sd, b, g))
			return give_up("alvo fora de alcance, procurando outro");
		b.goal_mob = md->id;
	}
	return false;
}

int32 pct(uint32 a, uint32 b) {
	return b ? static_cast<int32>(static_cast<int64>(a) * 100 / b) : 100;
}

// ---------------------------------------------------------------- suporte e grupo (F6)

/// Os status que cada habilidade de limpeza tira (conferido em src/map/skills). Vazio = nao e de limpeza.
std::vector<sc_type> skill_cures(uint16 id) {
	switch (id) {
		case AL_CURE: return { SC_SILENCE, SC_BLIND, SC_CONFUSION };
		case PR_STRECOVERY: return { SC_STONE, SC_STONEWAIT, SC_FREEZE, SC_STUN, SC_SLEEP, SC_BURNING };
		case PR_SLOWPOISON: return { SC_POISON, SC_DPOISON };
		case AB_LAUDAAGNUS: return { SC_FREEZE, SC_STONE, SC_BLIND, SC_BURNING, SC_FREEZING, SC_CRYSTALIZE };
		case AB_LAUDARAMUS: return { SC_SLEEP, SC_STUN, SC_MANDRAGORA, SC_SILENCE, SC_DEEPSLEEP };
		case AB_CLEARANCE: return { SC_POISON, SC_SILENCE, SC_BLIND, SC_CONFUSION, SC_CURSE, SC_HALLUCINATION, SC_STONE, SC_FREEZE, SC_STUN, SC_SLEEP };
		case TF_DETOXIFY: return { SC_POISON, SC_DPOISON };
		case GC_ANTIDOTE: return { SC_PARALYSE, SC_PYREXIA, SC_DEATHHURT, SC_LEECHESEND, SC_VENOMBLEED, SC_MAGICMUSHROOM, SC_TOXIN, SC_OBLIVIONCURSE };
		case SR_GENTLETOUCH_CURE: return { SC_STONE, SC_FREEZE, SC_STUN, SC_POISON, SC_SILENCE, SC_BLIND, SC_HALLUCINATION };
		case ECL_SNOWFLIP: return { SC_SLEEP, SC_BLEEDING, SC_BURNING, SC_DEEPSLEEP };
		case ECL_PEONYMAMY: return { SC_FREEZE, SC_FREEZING, SC_CRYSTALIZE };
		case ECL_SADAGUI: return { SC_STUN, SC_CONFUSION, SC_HALLUCINATION, SC_FEAR };
		case ECL_SEQUOIADUST: return { SC_STONE, SC_POISON, SC_CURSE, SC_BLIND, SC_ORCISH, SC_DECREASEAGI };
		default: return {};
	}
}

/// 0 buff, 1 cura, 2 limpeza de status, 3 ressurreicao, 4 campo no chao onde voce esta, 5 cancao/danca (#487),
/// 6 invocacao (#488). -1 = nao e de suporte.
int32 support_cat(uint16 id) {
	std::shared_ptr<s_skill_db> sk = skill_db.find(id);
	if (sk == nullptr)
		return -1;
	if (const ClassRule* r = class_rule(id)) {
		if (r->roles & ROLE_SUMMON)
			return 6;
		if (r->danger == Danger::Never)
			return -1;
	}
	if (feet_family(id) != 0)
		return id == PR_SANCTUARY || id == CR_SLIMPITCHER ? 1 : 4;
	// #487: cancao e danca que ficam tocando em volta (Bard, Dancer e a linha; a 3a classe virou buff comum)
	if (skill_get_unit_flag_(id, { UF_SONG, UF_DANCE, UF_ENSEMBLE }))
		return 5;
	if (sk->inf & (INF_TRAP_SKILL | INF_GROUND_SKILL))
		return -1;
	if (id == ALL_RESURRECTION)
		return 3;
	if (!skill_cures(id).empty())
		return 2;
	if (id == AL_HEAL || id == AB_HIGHNESSHEAL || id == AB_CHEAL || id == AB_RENOVATIO || id == AM_POTIONPITCHER || id == SU_TUNABELLY
		|| id == CD_DILECTIO_HEAL)
		return 1;
	if (id == CR_FULLPROTECTION || id == AM_BERSERKPITCHER)
		return 0;  // o banco nao diz o status delas: ver needs_buff
	const sc_type sc = skill_get_sc(id);
	if ((sk->inf & (INF_SUPPORT_SKILL | INF_SELF_SKILL)) && skill_get_nk(id, NK_NODAMAGE) && sc != SC_NONE)
		return 0;
	// Buff em voce mesmo que o banco nao marca como "sem dano" (ex.: Fear Breeze, Crush Strike): so em voce, sem area,
	// com duracao, e o efeito nao e um dos que se poe no inimigo.
	if ((sk->inf & INF_SELF_SKILL) && !(sk->inf & INF_SUPPORT_SKILL) && sc != SC_NONE && !skill_get_nk(id, NK_SPLASH)
		&& skill_get_splash(id, 1) <= 0 && skill_get_time(id, 1) > 0
		&& sc != SC_STUN && sc != SC_FREEZE && sc != SC_BLIND && sc != SC_CURSE && sc != SC_SILENCE && sc != SC_COMA
		&& sc != SC_STOP && sc != SC_ANKLE && sc != SC_SLEEP && sc != SC_STONE && sc != SC_POISON && sc != SC_BLEEDING)
		return 0;
	return -1;
}

/// #1570: o efeito deste buff esconde quem usa, ou o impede de andar ou de conjurar?
bool buff_trava(sc_type sc) {
	const auto db = sc != SC_NONE ? status_db.find(sc) : nullptr;
	return db != nullptr && ((db->look & (OPTION_HIDE | OPTION_CLOAK | OPTION_CHASEWALK | OPTION_INVISIBLE)) != 0 || db->state[SCS_NOMOVE] || db->state[SCS_NOMOVECOND] || db->state[SCS_NOCAST]);
}

/// Habilidade que so sai em voce (o alvo e voce mesmo, ou o grupo em volta).
bool support_self(uint16 id) {
	std::shared_ptr<s_skill_db> sk = skill_db.find(id);
	return feet_family(id) != 0 || (sk != nullptr && (sk->inf & INF_SELF_SKILL) && !(sk->inf & INF_SUPPORT_SKILL));
}

party_data* my_party(map_session_data* sd) {
	return sd->status.party_id ? party_search(sd->status.party_id) : nullptr;
}

/// Lider do grupo neste mapa (nullptr: sem grupo, voce e o lider, ou ele esta em outro mapa).
map_session_data* party_leader(map_session_data* sd) {
	party_data* p = my_party(sd);
	if (p == nullptr)
		return nullptr;
	for (int32 i = 0; i < MAX_PARTY; ++i)
		if (p->party.member[i].leader) {
			map_session_data* l = p->data[i].sd;
			return (l != nullptr && l != sd && l->m == sd->m) ? l : nullptr;
		}
	return nullptr;
}

/// Quem recebe a habilidade: os do destino que estao neste mapa.
std::vector<block_list*> support_targets(map_session_data* sd, const SupSlot& sl) {
	std::vector<block_list*> out;
	if (support_self(sl.id) || sl.dest == 0 || sl.dest == 3)
		out.push_back(sd);
	if (support_self(sl.id))
		return out;
	if (sl.dest == 4) {
		if (sd->hd != nullptr && sd->hd->m == sd->m)
			out.push_back(sd->hd);
		return out;
	}
	if (sl.dest == 2 || sl.dest == 3) {
		map_session_data* l = midgard::grupo_lider_de(*sd);  // #789: no grupo de personagens, o "lider" e quem voce controla
		if (l == nullptr)
			l = party_leader(sd);
		if (l != nullptr)
			out.push_back(l);
		return out;
	}
	if (sl.dest == 1) {
		party_data* p = my_party(sd);
		if (p == nullptr) {
			out.push_back(sd);
			return out;
		}
		for (int32 i = 0; i < MAX_PARTY; ++i) {
			map_session_data* m = p->data[i].sd;
			if (m != nullptr && m->m == sd->m)
				out.push_back(m);
		}
	}
	return out;
}

/// Esta com algum status que esta habilidade tira? (Slow Poison ja ativo nao conta.)
bool needs_cure(block_list* bl, uint16 id) {
	status_change* sc = status_get_sc(bl);
	if (sc == nullptr || (id == PR_SLOWPOISON && sc->getSCE(SC_SLOWPOISON) != nullptr))
		return false;
	for (sc_type t : skill_cures(id))
		if (sc->getSCE(t) != nullptr)
			return true;
	return false;
}

/// Falta o buff desta habilidade em quem recebe?
bool needs_buff(map_session_data* sd, block_list* bl, uint16 id) {
	if (id == TK_SEVENWIND && midgard::dungeon_aqui(sd->m)) {   // #1570: no nivel 7 a arma vira Holy, e chefe Holy de dungeon nossa ficava imune
		MobScan it(sd->m);
		for (block_list* mb = it.first(); it.exists(); mb = it.next())
			if (reinterpret_cast<mob_data*>(mb)->status.def_ele == ELE_HOLY)
				return false;
	}
	status_change* sc = status_get_sc(bl);
	if (sc == nullptr)
		return false;
	map_session_data* dst = BL_CAST(BL_PC, bl);
	if (id == CR_FULLPROTECTION) {
		// So protege o que esta equipado: renova quando falta em alguma peca.
		static const int32 SLOT[] = { EQP_WEAPON, EQP_SHIELD, EQP_ARMOR, EQP_HEAD_TOP };
		static const sc_type CP[] = { SC_CP_WEAPON, SC_CP_SHIELD, SC_CP_ARMOR, SC_CP_HELM };
		for (int32 k = 0; dst != nullptr && k < 4; ++k)
			if (pc_checkequip(dst, SLOT[k]) >= 0 && sc->getSCE(CP[k]) == nullptr)
				return true;
		return false;
	}
	if (id == AM_BERSERKPITCHER) {
		// A pocao tem nivel minimo para quem recebe.
		const int32 idx = pc_search_inventory(sd, 657);
		return dst != nullptr && idx >= 0 && sd->inventory_data[idx] != nullptr && dst->status.base_level >= sd->inventory_data[idx]->elv
			&& sc->getSCE(SC_ASPDPOTION2) == nullptr && sc->getSCE(SC_ASPDPOTION3) == nullptr;
	}
	return sc->getSCE(skill_get_sc(id)) == nullptr;
}

/// Um campo seu da mesma familia ja cobre onde voce esta?
bool field_here(map_session_data* sd, uint16 id) {
	unit_data* ud = unit_bl2ud(sd);
	if (ud == nullptr)
		return false;
	for (const std::shared_ptr<s_skill_unit_group>& grp : ud->skillunits) {
		if (grp == nullptr || grp->unit == nullptr || feet_family(grp->skill_id) != feet_family(id))
			continue;
		for (int32 k = 0; k < grp->unit_count; ++k) {
			const skill_unit& u = grp->unit[k];
			if (u.alive && u.m == sd->m && cheb(u.x, u.y, sd->x, sd->y) <= std::max<int32>(0, u.range))
				return true;
		}
	}
	return false;
}

/// Alguem te ataca de perto (ranged = false) ou de longe (true)? Safety Wall so segura golpe de perto; Pneuma, tiro.
bool attacked_from(map_session_data* sd, bool ranged) {
	bool found = false;
	MobScan it(sd->m);   // #465: só os monstros deste mapa
	for (block_list* bl = it.first(); it.exists() && !found; bl = it.next()) {
		mob_data* md = reinterpret_cast<mob_data*>(bl);
		found = md->m == sd->m && md->status.hp > 0 && md->target_id == sd->id && (md->status.rhw.range > 3) == ranged;
	}
	return found;
}

/// Vale por o campo agora? So lutando e parado: andando ele ficaria para tras.
bool wants_field(map_session_data* sd, const Bot& b, uint16 id) {
	if (unit_is_walking(sd) || field_here(sd, id))
		return false;
	const bool fighting = b.posture == 4 ? enemies_on(sd) > 0 : b.target != 0 && b.attacked == b.target;
	if (!fighting)
		return false;
	return id == MG_SAFETYWALL ? attacked_from(sd, false) : id == AL_PNEUMA ? attacked_from(sd, true) : true;
}

bool is_dead(block_list* bl) {
	return bl->type == BL_PC && pc_isdead(reinterpret_cast<map_session_data*>(bl));
}

/// #488: quantos monstros seus (invocados por voce) estao no mapa.
int32 my_summons(map_session_data* sd) {
	int32 n = 0;
	s_mapiterator* it = mapit_geteachmob();
	for (block_list* bl = mapit_first(it); mapit_exists(it); bl = mapit_next(it)) {
		mob_data* md = reinterpret_cast<mob_data*>(bl);
		if (md->m == sd->m && md->master_id == sd->id && md->status.hp > 0)
			++n;
	}
	mapit_free(it);
	return n;
}

/// Usa a primeira habilidade de suporte da lista que alguem precisa agora. Verdadeiro = lancou.
/// buffs_only: so os buffs (categoria 0), sem cura, limpeza, ressurreicao ou campo (preparo, #1).
bool support_step(map_session_data* sd, Bot& b, t_tick now, bool buffs_only) {
	if (b.sups.empty())
		return false;
	unit_data* ud = unit_bl2ud(sd);
	if (ud != nullptr && ud->skilltimer != INVALID_TIMER)
		return false;
	const status_data* st = status_get_status_data(*sd);
	const ApGoal goal = ap_goal(sd, b, now);
	for (const SupSlot& sl : b.sups) {
		if (!sl.on)
			continue;
		const int32 cat = support_cat(sl.id);
		const uint16 learned = pc_checkskill(sd, sl.id);
		if (cat < 0 || learned == 0 || (buffs_only && cat != 0))
			continue;
		uint16 lv = sl.lv == 0 ? learned : std::min<uint16>(sl.lv, learned);
		if (sl.id == AM_POTIONPITCHER)
			lv = std::min<uint16>(lv, 4);  // o nivel 5 joga Pocao Azul: nao cura HP
		const bool feet = feet_family(sl.id) != 0;
		auto rt = b.skill_retry.find(sl.id);
		if ((rt != b.skill_retry.end() && DIFF_TICK(rt->second, now) > 0) || sd->scd.find(sl.id) != sd->scd.end())
			continue;
		if (st != nullptr && static_cast<uint32>(std::max(0, skill_get_sp(sl.id, lv))) > st->sp)
			continue;
		if (slot_gear(sd, sl.id, lv) != SkillWhy::None || slot_ready(sd, sl.id, lv) != SkillWhy::None)
			continue;
		if (cat == 0 && goal.need > 0 && sl.id != goal.id && st != nullptr)   // #1745: outro buff nao gasta o AP guardado
			if (const int32 cost = ap_cost(sd, sl.id, lv); cost > 0 && static_cast<int32>(st->ap) - cost < goal.need)
				continue;
		const ClassRule* rule = class_rule(sl.id);
		mob_data* tmd = b.target != 0 ? map_id2md(b.target) : nullptr;
		const bool in_fight = b.target != 0 || (b.posture == 4 && enemies_on(sd) > 0);
		// #490: alternancia que gasta SP (Maximize Power, Gospel, Force of Vanguard) so lutando; o class_step desliga sem luta.
		if (rule != nullptr && (rule->roles & ROLE_STANCE) && !in_fight)
			continue;
		// "So em chefe/MVP" (buff caro, como o Calamity Gale de 120 AP): so com um chefe/MVP como alvo.
		if (sl.boss && (tmd == nullptr || !is_boss(tmd)))
			continue;
		// #486: Berserk/Frenzy, Sacrifice... so com a protecao padrao valendo; e o limite de zeny por hora (Overthrust Max).
		if (rule != nullptr && rule->danger != Danger::None && !danger_ok(sd, sl.id, tmd))
			continue;
		const int32 zeny_cost = skill_get_requirement(sd, sl.id, lv).zeny;
		if (!zeny_ok(b, zeny_cost, now))
			continue;
		if (buffs_only && (rule != nullptr && (rule->roles & ROLE_STANCE)))
			continue;
		// #487: cancao so lutando, uma por vez (SC_DANCING), e o conjunto (Ensemble) so com o parceiro colado.
		if (cat == 5) {
			if (!in_fight || sd->sc.getSCE(SC_DANCING) != nullptr)
				continue;
			if (skill_get_unit_flag(sl.id, UF_ENSEMBLE)) {
				uint16 plv = lv;
				if (skill_check_pc_partner(sd, sl.id, &plv, 1, 0) < 1)
					continue;
			}
		}
		// #488: invocacao: o elemental quando nao ha nenhum; robo/planta/criatura so lutando e quando nao ha nenhuma sua.
		if (cat == 6) {
			const bool el = rule != nullptr && rule->summon == Summon::Elemental;
			if (el ? sd->ed != nullptr : (!in_fight || my_summons(sd) > 0))
				continue;
		}
		// #479: antes o buff so renovava sem alvo ("entre um monstro e outro"), fora das posturas de suporte. Mas o
		// hunt_step escolhe o proximo alvo no mesmo tick em que o anterior morre: em mapa cheio o alvo nunca ficava
		// vazio e o buff caia de vez. Agora renova lutando, no maximo um a cada COMBAT_BUFF_GAP_MS, para o
		// ataque seguir entre um e outro. As posturas de suporte continuam sem esse limite.
		const bool fighting = b.target != 0 && b.posture != 3 && b.posture != 4;
		if (cat == 0 && fighting && b.buff_at != 0 && DIFF_TICK(now, b.buff_at) < COMBAT_BUFF_GAP_MS)
			continue;
		const int32 reach = std::max(1, skill_get_range2(sd, sl.id, lv, true));
		block_list* pick = nullptr;
		int32 pick_hp = 101;
		for (block_list* t : support_targets(sd, sl)) {
			if (t != sd && !support_self(sl.id) && !battle_check_range(sd, t, reach))
				continue;
			const status_data* ts = status_get_status_data(*t);
			if (ts == nullptr)
				continue;
			if (cat == 3) {
				if (is_dead(t)) { pick = t; break; }
				continue;
			}
			if (cat == 5 || cat == 6) {
				pick = sd;  // as condicoes ja foram vistas acima
				break;
			}
			if (is_dead(t) || ts->hp == 0)
				continue;
			if (cat == 1) {
				const int32 hp = pct(ts->hp, ts->max_hp);
				if (hp < sl.lim && hp < pick_hp && !(feet && field_here(sd, sl.id))) { pick = t; pick_hp = hp; }
			} else if (cat == 2) {
				if (needs_cure(t, sl.id)) { pick = t; break; }
			} else if (cat == 4) {
				if (wants_field(sd, b, sl.id)) { pick = t; break; }
			} else if (needs_buff(sd, t, sl.id)) {
				pick = t;
				break;
			}
		}
		if (pick == nullptr)
			continue;
		// #479: buff em voce que saiu ha pouco e o efeito nao esta ai (outro mais forte ativo, status de outro nome):
		// com a renovacao na luta ele seria lancado a cada 3 s. Na 1a vez espera 10 s (a conjuracao pode ter sido
		// interrompida); se repetir, 1 min. Um buff que pegou e durou zera a conta.
		if (cat == 0 && pick == sd) {
			auto lc = b.buff_cast.find(sl.id);
			if (lc != b.buff_cast.end()) {
				const bool quick = DIFF_TICK(now, lc->second) < 10000 + skill_castfix(sd, sl.id, lv);
				b.buff_cast.erase(lc);
				if (quick) {
					int32& nf = b.buff_noeff[sl.id];
					nf = std::min(nf + 1, 2);
					b.skill_retry[sl.id] = now + (nf >= 2 ? 60000 : 10000);
					continue;
				}
				b.buff_noeff.erase(sl.id);
			}
		}
		// Atraso de acao (o ataque basico com ASPD alto o renova a cada golpe): para o ataque e usa no proximo tick.
		if (ud != nullptr && DIFF_TICK(ud->canact_tick, now) > 0) {
			if (ud->attacktimer == INVALID_TIMER)
				return false;  // atraso de outra habilidade: so esperar, sem travar o resto do tick
			unit_stop_attack(sd);
			b.state = cat == 1 ? "curando" : cat == 2 ? "limpando status" : cat == 3 ? "ressuscitando" : "mantendo buffs";
			return true;
		}
		// Invocacao no chao (planta, criatura): perto do alvo da luta, senao onde voce esta.
		const bool ground6 = cat == 6 && (skill_get_inf(sl.id) & INF_GROUND_SKILL) != 0;
		const int16 gx = ground6 && tmd != nullptr && battle_check_range(sd, tmd, reach) ? tmd->x : sd->x;
		const int16 gy = ground6 && tmd != nullptr && battle_check_range(sd, tmd, reach) ? tmd->y : sd->y;
		const int32 ok = feet ? unit_skilluse_pos(sd, sd->x, sd->y, sl.id, lv)
			: ground6 ? unit_skilluse_pos(sd, gx, gy, sl.id, lv)
			: unit_skilluse_id(sd, support_self(sl.id) || cat == 5 || cat == 6 ? sd->id : pick->id, sl.id, lv);
		if (!ok) {
			int32& f = b.skill_fails[sl.id];
			f = std::min(f + 1, 5);
			b.skill_retry[sl.id] = now + std::min<t_tick>(SKILL_RETRY_MS << (f - 1), SKILL_RETRY_MAX_MS);
			continue;
		}
		b.skill_fails[sl.id] = 0;
		{
			int32 cd = pc_get_skillcooldown(sd, sl.id, lv);
			// Campo e pocao arremessada: um respiro, para nao gastar em dobro se o efeito demorar ou falhar.
			if (feet || sl.id == AM_BERSERKPITCHER || sl.id == CR_FULLPROTECTION || cat == 5 || cat == 6)
				cd = std::max(cd, skill_castfix(sd, sl.id, lv) + 2000);
			if (cd > 0)
				b.skill_retry[sl.id] = now + cd;
		}
		++b.supports;
		if (zeny_cost > 0)
			b.zeny_log.emplace_back(now, zeny_cost);
		if (cat == 0 && fighting)
			b.buff_at = now;
		if (cat == 0 && pick == sd)
			b.buff_cast[sl.id] = now;
		b.state = cat == 1 ? "curando" : cat == 2 ? "limpando status" : cat == 3 ? "ressuscitando" : cat == 5 ? "cantando"
			: cat == 6 ? "invocando" : "mantendo buffs";
		return true;
	}
	return false;
}

// ---------------------------------------------------------------- classes (#484-#490)

bool use_item(map_session_data* sd, Bot& b, int32 idx, t_tick now, sc_type keep);

/// #484: que recurso a habilidade gasta (esferas e moedas sao o mesmo contador do servidor; almas e servos, outro).
Res spend_res(map_session_data* sd, uint16 id, uint16 lv) {
	switch (id) {
		case SP_SOULGOLEM: case SP_SOULSHADOW: case SP_SOULFALCON: case SP_SOULFAIRY: case SP_SOULCURSE: case SP_SPA:
		case SP_SHA: case SP_SWHOO: case SP_SOULUNITY: case SP_SOULDIVISION: case SP_SOULREAPER: case SP_SOULEXPLOSION:
		case SP_KAUTE: case SOA_EXORCISM_OF_MALICIOUS_SOUL:
			return Res::Soul;
		case DK_SERVANT_W_SIGN: case DK_SERVANT_W_DEMOL: case DK_SERVANT_W_PHANTOM:
			return Res::Servant;
		case KO_KAIHOU: case KO_ZENKAI: case SS_FOUR_CHARM:
			return Res::Charm;
		default:
			break;
	}
	if (skill_get_requirement(sd, id, lv).spiritball == 0)
		return Res::None;
	const bool gun = (sd->class_ & MAPID_FIRSTMASK) == MAPID_GUNSLINGER || (sd->class_ & MAPID_SECONDMASK) == MAPID_REBELLION;
	return gun ? Res::Coin : Res::Sphere;
}

/// #484: repoe o recurso que o rodizio gasta com o gerador que voce tem: esferas (Call Spirits, Zen), moedas (Flip Coin) e
/// amuletos do elemento que mais fere o alvo (Kagerou/Oboro). Almas e servos vem de buffs (Soul Collect, Servant Weapon) no
/// Suporte. Fora da luta enche; lutando, so quando falta para alguma habilidade da lista. Verdadeiro = usou o tick.
bool resource_step(map_session_data* sd, Bot& b, mob_data* md, t_tick now) {
	int32 need_sphere = 0, need_coin = 0;
	bool want_charm = false;
	for (const SkillSlot& sl : b.skills) {
		const uint16 lv = slot_level(sd, sl);
		if (!sl.on || lv == 0)
			continue;
		const Res r = spend_res(sd, sl.id, lv);
		const int32 n = std::max(1, skill_get_requirement(sd, sl.id, lv).spiritball);
		if (r == Res::Sphere)
			need_sphere = std::max(need_sphere, sl.id == MO_FINGEROFFENSIVE ? static_cast<int32>(lv) : n);
		else if (r == Res::Coin)
			need_coin = std::max(need_coin, n);
		else if (r == Res::Charm)
			want_charm = true;
	}
	// Buff do Suporte que gasta recurso (Four Colors Charm pede os 10 amuletos; Maximum Over Thrust...).
	for (const SupSlot& sl : b.sups) {
		const uint16 lv = pc_checkskill(sd, sl.id);
		if (!sl.on || lv == 0)
			continue;
		const Res r = spend_res(sd, sl.id, lv);
		if (r == Res::Charm)
			want_charm = true;
		else if (r == Res::Coin)  // Madness Canceller, Adjustment, Increasing Accuracy gastam moeda
			need_coin = std::max(need_coin, std::max(1, skill_get_requirement(sd, sl.id, lv).spiritball));
	}
	// Na janela do combo, nao gasta o tick com gerador (quebraria a sequencia, #483).
	if (sd->sc.getSCE(SC_COMBO) != nullptr)
		return false;
	auto gen = [&](uint16 id, int32 have, int32 want) {
		const uint16 lv = pc_checkskill(sd, id);
		if (lv == 0 || have >= want || !castable(sd, b, id, lv, now))
			return false;
		if (cast_now(sd, b, id, lv, sd, false, now) != 1)
			return false;
		b.state = "gerando recurso";
		return true;
	};
	const bool fighting = b.target != 0;
	if (need_sphere > 0) {
		// Call Spirits cria uma por vez, ate o nivel (mais o Raising Dragon); Zen (Soul Collect do Champion) enche de uma vez.
		int32 cap = pc_checkskill(sd, MO_CALLSPIRITS);
		if (const status_change_entry* rd = sd->sc.getSCE(SC_RAISINGDRAGON))
			cap += rd->val1;
		const int32 want = fighting ? need_sphere : std::max(need_sphere, cap);
		if (sd->spiritball < need_sphere && pc_checkskill(sd, CH_SOULCOLLECT) > 0 && gen(CH_SOULCOLLECT, sd->spiritball, need_sphere))
			return true;
		if (cap > 0 && gen(MO_CALLSPIRITS, sd->spiritball, std::min(want, cap)))
			return true;
	}
	if (need_coin > 0) {
		const int32 want = fighting ? need_coin : std::max(need_coin, 10);
		if (gen(GS_GLITTERING, sd->spiritball, want))
			return true;
	}
	if (want_charm) {
		// O amuleto do elemento que mais fere o alvo (sem alvo: mantem o que ja tem).
		static const uint16 CHARMS[] = { KO_KAHU_ENTEN, KO_HYOUHU_HUBUKI, KO_KAZEHU_SEIRAN, KO_DOHU_KOUKAI };
		uint16 pick = 0;
		int32 best = -1;
		const status_data* ts = md != nullptr ? status_get_status_data(*md) : nullptr;
		for (uint16 id : CHARMS) {
			if (pc_checkskill(sd, id) == 0)
				continue;
			const int32 ele = skill_get_ele(id, 1);
			const int32 eff = ts != nullptr ? static_cast<int32>(battle_attr_fix(sd, md, 100, ele, ts->def_ele, ts->ele_lv))
				: (sd->spiritcharm_type == ele ? 1000 : 100);
			if (eff > best) {
				best = eff;
				pick = id;
			}
		}
		if (pick != 0) {
			const int32 ele = skill_get_ele(pick, 1);
			const int32 have = sd->spiritcharm_type == ele ? sd->spiritcharm : 0;
			// Trocar de elemento joga fora os que tem: so com poucos (menos da metade).
			if ((sd->spiritcharm_type == CHARM_TYPE_NONE || sd->spiritcharm_type == ele || sd->spiritcharm < MAX_SPIRITCHARM / 2)
				&& gen(pick, have, MAX_SPIRITCHARM))
				return true;
		}
	}
	return false;
}

/// #485: elemento que o encanto (habilidade ou conversor) poria na arma; -1 = nao e encanto.
int32 converter_element(const item_data* id) {
	if (id == nullptr)
		return -1;
	switch (id->nameid) {
		case 12114: return ELE_FIRE;   // Elemental_Fire
		case 12115: return ELE_WATER;  // Elemental_Water
		case 12116: return ELE_EARTH;  // Elemental_Earth
		case 12117: return ELE_WIND;   // Elemental_Wind
		default: return -1;
	}
}

/// #485: encanta a arma com o elemento que mais fere o alvo: Endow do Sage (fogo/agua/vento/terra), Aspersio (sagrado),
/// Mild Wind do Taekwon (o nivel escolhe) e, se permitido, os conversores elementais. So quando o ganho e de 25 pontos ou
/// mais sobre o elemento atual (nao gasta SP/item a cada monstro). Arco e arma de fogo ficam com a municao (F7).
bool endow_step(map_session_data* sd, Bot& b, mob_data* md, t_tick now) {
	if (!b.endow_on || md == nullptr || sd->state.arrow_atk || sd->status.weapon == W_FIST || DIFF_TICK(now, b.endow_at) < 3000)
		return false;
	const status_data* ts = status_get_status_data(*md);
	if (ts == nullptr)
		return false;
	auto eff = [&](int32 ele) { return static_cast<int32>(battle_attr_fix(sd, md, 100, ele, ts->def_ele, ts->ele_lv)); };
	const int32 cur = eff(attack_element(sd));
	int32 best = cur + 24, best_ele = -1, best_idx = -1;
	uint16 best_id = 0, best_lv = 0;
	auto consider_skill = [&](uint16 id, int32 ele, uint16 lv) {
		if (ele < 0 || lv == 0 || !castable(sd, b, id, lv, now))
			return;
		const int32 e = eff(ele);
		if (e > best) {
			best = e;
			best_ele = ele;
			best_id = id;
			best_lv = lv;
			best_idx = -1;
		}
	};
	for (uint16 id : { SA_FLAMELAUNCHER, SA_FROSTWEAPON, SA_LIGHTNINGLOADER, SA_SEISMICWEAPON, PR_ASPERSIO }) {
		const ClassRule* r = class_rule(id);
		consider_skill(id, r != nullptr ? r->endow_ele : -1, pc_checkskill(sd, id));
	}
	if (const uint16 tk = pc_checkskill(sd, TK_SEVENWIND))
		for (int32 ele : { ELE_EARTH, ELE_WIND, ELE_WATER, ELE_FIRE, ELE_GHOST, ELE_DARK, ELE_HOLY }) {
			const uint16 need = sevenwind_level(ele);
			if (need > 0 && need <= tk)
				consider_skill(TK_SEVENWIND, ele, need);
		}
	if (b.endow_conv)
		for (int32 i = 0; i < MAX_INVENTORY; ++i) {
			const item& it = sd->inventory.u.items_inventory[i];
			const int32 ele = it.nameid != 0 && it.amount > 0 ? converter_element(sd->inventory_data[i]) : -1;
			if (ele >= 0 && eff(ele) > best) {
				best = eff(ele);
				best_ele = ele;
				best_idx = i;
				best_id = 0;
			}
		}
	if (best_ele < 0)
		return false;
	b.endow_at = now;
	if (best_idx >= 0) {
		if (!use_item(sd, b, best_idx, now, SC_NONE))
			return false;
	} else if (cast_now(sd, b, best_id, best_lv, sd, false, now) != 1) {
		return false;
	}
	b.endow_ele = best_ele;
	b.state = "encantando a arma";
	return true;
}

/// #490: sem luta ha 4 s, desliga a alternancia que gasta SP (Maximize Power, Gospel, Force of Vanguard, posturas do
/// Imperial Guard) que esta no Suporte. #487: e para a cancao (Adaptation) sem luta ou com o SP no fim.
bool stance_off_step(map_session_data* sd, Bot& b, t_tick now) {
	const status_data* st = status_get_status_data(*sd);
	const int32 sp = st != nullptr ? pct(st->sp, st->max_sp) : 100;
	const bool idle = b.target == 0 && b.fight_end != 0 && DIFF_TICK(now, b.fight_end) >= 4000;
	if (idle)
		for (const SupSlot& sl : b.sups) {
			const ClassRule* r = class_rule(sl.id);
			if (!sl.on || r == nullptr || !(r->roles & ROLE_STANCE))
				continue;
			const sc_type sc = skill_get_sc(sl.id);
			if (sc == SC_NONE || sd->sc.getSCE(sc) == nullptr)
				continue;
			status_change_end(sd, sc);  // o mesmo que clicar de novo na alternancia
			b.state = "desligando postura";
			return true;
		}
	if (sd->sc.getSCE(SC_DANCING) != nullptr && (idle || sp < 10)) {
		const uint16 lv = pc_checkskill(sd, BD_ADAPTATION);
		if (castable(sd, b, BD_ADAPTATION, lv, now) && cast_now(sd, b, BD_ADAPTATION, lv, sd, false, now) == 1) {
			b.state = "desligando postura";
			return true;
		}
	}
	return false;
}

/// #489: anda escondido ate o proximo alvo (Cloaking Exceed, Cloaking, Camouflage, Chase Walk). Sai ao chegar no alvo
/// (leave_stealth no hunt_step) ou quando acaba o SP. Hiding fica de fora: com ele o personagem nao anda.
bool stealth_step(map_session_data* sd, Bot& b, t_tick now) {
	if (!b.hide_on)
		return false;
	const status_data* st = status_get_status_data(*sd);
	if (st == nullptr || pct(st->sp, st->max_sp) < 30)
		return false;
	static const uint16 HIDE[] = { GC_CLOAKINGEXCEED, AS_CLOAKING, RA_CAMOUFLAGE, ST_CHASEWALK };
	for (uint16 id : HIDE) {
		const sc_type sc = skill_get_sc(id);
		if (sc != SC_NONE && sd->sc.getSCE(sc) != nullptr)
			return false;  // ja escondido
	}
	// So andando ate alguem que ainda esta longe, e sem ninguem te batendo (esconder ali nao adianta).
	const bool going = b.goal_mob != 0 || !b.wps.empty();
	if (!going)
		return false;
	if (b.target != 0) {
		mob_data* md = map_id2md(b.target);
		if (md != nullptr && cheb(sd->x, sd->y, md->x, md->y) <= 6)
			return false;
	}
	if (enemies_on(sd) > 0)
		return false;
	for (uint16 id : HIDE) {
		const uint16 lv = pc_checkskill(sd, id);
		if (!castable(sd, b, id, lv, now))
			continue;
		if (cast_now(sd, b, id, lv, sd, false, now) == 1) {
			b.state = "andando escondido";
			return true;
		}
		return false;
	}
	return false;
}

/// #488: o elemental do Sorcerer/Elemental Master entra no modo "ajudar" (Elemental Control nivel 2: ataca o que voce
/// ataca). Uma vez por elemental invocado.
bool elemental_step(map_session_data* sd, Bot& b, t_tick now) {
	if (sd->ed == nullptr || b.el_ctrl == sd->ed->id)
		return false;
	const uint16 lv = pc_checkskill(sd, SO_EL_CONTROL);
	if (lv < 2) {
		b.el_ctrl = sd->ed->id;  // sem o nivel 2, fica no modo padrao
		return false;
	}
	if (!castable(sd, b, SO_EL_CONTROL, 2, now))
		return false;
	if (cast_now(sd, b, SO_EL_CONTROL, 2, sd, false, now) == 1) {
		b.el_ctrl = sd->ed->id;
		b.state = "invocando";
		return true;
	}
	return false;
}

/// #488: habilidade do homunculo que o bot nunca usa: se mata (Bio Explosion), troca de lugar com voce (Castling), gasta
/// intimidade (S.B.R.44) ou troca os atributos (Mental Change).
bool hom_skill_unused(uint16 id) {
	switch (id) {
		case HVAN_EXPLOSION: case HAMI_CASTLE: case HFLI_SBR44: case HLIF_CHANGE:
			return true;
		default:
			return false;
	}
}

/// #488: o homunculo: chamar de volta (Call Homunculus), reviver (Resurrect Homunculus), alimentar (com fome), atacar o
/// alvo do bot e usar as habilidades dele (Lif cura voce, buffs dele, ataques no alvo). Verdadeiro = usou o tick do
/// personagem (so chamar/reviver; o resto e o homunculo que faz).
bool hom_step(map_session_data* sd, Bot& b, t_tick now) {
	homun_data* hd = sd->hd;
	if (!b.hom_on || hd == nullptr)
		return false;
	if (hd->homunculus.vaporize == HOM_ST_REST) {
		const uint16 lv = pc_checkskill(sd, AM_CALLHOMUN);
		if (DIFF_TICK(now, b.hom_call_at) > 5000 && castable(sd, b, AM_CALLHOMUN, lv, now)) {
			b.hom_call_at = now;
			if (cast_now(sd, b, AM_CALLHOMUN, lv, sd, false, now) == 1) {
				b.state = "cuidando do homunculo";
				return true;
			}
		}
		return false;
	}
	if (status_isdead(*hd)) {
		const uint16 lv = pc_checkskill(sd, AM_RESURRECTHOMUN);
		if (DIFF_TICK(now, b.hom_call_at) > 5000 && castable(sd, b, AM_RESURRECTHOMUN, lv, now)) {
			b.hom_call_at = now;
			if (cast_now(sd, b, AM_RESURRECTHOMUN, lv, sd, false, now) == 1) {
				b.state = "cuidando do homunculo";
				return true;
			}
		}
		return false;
	}
	if (!hom_is_active(hd) || hd->m != sd->m)
		return false;
	// Com fome (abaixo de 26 o homunculo perde intimidade): a comida dele, da mochila. hom_food confere o item.
	if (hd->homunculus.hunger < 26 && DIFF_TICK(now, b.hom_feed_at) > 60000) {
		b.hom_feed_at = now;
		hom_food(sd, hd);
	}
	mob_data* md = b.target != 0 ? map_id2md(b.target) : nullptr;
	if (md != nullptr && (md->status.hp <= 0 || md->m != hd->m))
		md = nullptr;
	if (md != nullptr && hd->ud.target != md->id && cheb(hd->x, hd->y, md->x, md->y) <= 14)
		unit_attack(hd, md->id, 1);
	if (hd->ud.skilltimer != INVALID_TIMER || DIFF_TICK(hd->ud.canact_tick, now) > 0)
		return false;
	const status_data* hs = status_get_status_data(*hd);
	const status_data* ms = status_get_status_data(*sd);
	for (int32 i = 0; i < MAX_HOMUNSKILL; ++i) {
		const uint16 id = hd->homunculus.hskill[i].id, lv = hd->homunculus.hskill[i].lv;
		if (id == 0 || lv == 0 || hom_skill_unused(id))
			continue;
		std::shared_ptr<s_skill_db> sk = skill_db.find(id);
		if (sk == nullptr || sk->inf == INF_PASSIVE_SKILL)
			continue;
		auto rt = b.hom_retry.find(id);
		if (rt != b.hom_retry.end() && DIFF_TICK(rt->second, now) > 0)
			continue;
		if (hs != nullptr && static_cast<uint32>(std::max(0, skill_get_sp(id, lv))) > hs->sp)
			continue;
		block_list* tgt = nullptr;
		bool ground = false;
		if (id == HLIF_HEAL) {
			if (ms != nullptr && pct(ms->hp, ms->max_hp) < 60)
				tgt = sd;
		} else if (sk->inf & INF_ATTACK_SKILL) {
			if (md != nullptr && battle_check_range(hd, md, std::max(1, skill_get_range2(hd, id, lv, true))))
				tgt = md;
		} else if (sk->inf & INF_GROUND_SKILL) {
			if (md != nullptr && battle_check_range(hd, md, std::max(1, skill_get_range2(hd, id, lv, true)))) {
				tgt = md;
				ground = true;
			}
		} else {
			const sc_type sc = skill_get_sc(id);
			if (md != nullptr && sc != SC_NONE && hd->sc.getSCE(sc) == nullptr && sd->sc.getSCE(sc) == nullptr)
				tgt = hd;  // buff dele (o unit_skilluse_id2 manda para voce os que sao seus)
		}
		if (tgt == nullptr)
			continue;
		const int32 ok = ground ? unit_skilluse_pos(hd, tgt->x, tgt->y, id, lv) : unit_skilluse_id(hd, tgt->id, id, lv);
		b.hom_retry[id] = now + (ok ? std::max(3000, skill_get_cooldown(id, lv)) : 10000);
		if (ok)
			break;
	}
	return false;
}

/// Os passos de classe antes do suporte e da luta. Verdadeiro = usou o tick.
/// #612: o Hatred certo para este mapa. Alvos: a lista do mapa (desmarcados nunca), os mais comuns primeiro (linhas de
/// spawn). Com MVP/chefe priorizado, o chefe do mapa ganha a vaga do tamanho dele; as outras vagas ficam com os comuns. Uma vaga por tamanho, com a regra do pc_set_hate_mob (Sol pequeno;
/// Lua medio com 6.000+ HP; Estrela grande com 20.000+ HP). Vaga com outro monstro: Document Nv 2 apaga as 3 antes.
void hate_plan(map_session_data* sd, Bot& b) {
	b.hate_m = sd->m;
	b.doc_lv = 0;
	b.feel_need = 0;
	for (int32 k = 0; k < 3; ++k) {
		b.hate_want[k] = 0;
		b.hate_try[k] = 0;
	}
	struct map_data* mapd = map_getmapdata(sd->m);
	if (mapd == nullptr)
		return;
	const int32 doc_have = pc_checkskill(sd, SJ_DOCUMENT);
	bool hate_doc = false, feel_doc = false;
	// Feeling: os astros que voce tem (Nv 1 Sol, 2 Lua, 3 Estrela) vao todos para este mapa. Instancia nao (o indice e da copia).
	std::string feel_txt;
	if (b.feel_on && mapd->instance_id <= 0)
		for (int32 k = 0; k < std::min<int32>(3, pc_checkskill(sd, SG_FEEL)); ++k) {
			if (sd->feel_map[k].m == sd->m)
				continue;
			if (sd->feel_map[k].index != 0) {
				if (doc_have < 1)
					continue;  // Star Gladiator sem Document: so preenche vaga vazia
				feel_doc = true;
			}
			b.feel_need |= 1 << k;
		}
	if (b.hate_on) {
	const bool boss_only = prio_any(b);
	std::unordered_map<int32, int64> count;
	for (int32 i = 0; i < MAX_MOB_LIST_PER_MAP; ++i) {
		const spawn_data* sp = mapd->moblist[i];
		if (sp != nullptr && sp->id > 0)
			count[sp->id] += std::max<int32>(1, sp->num);
	}
	int64 best[3] = { 0, 0, 0 };
	uint32 best_hp[3] = { 0, 0, 0 };
	bool boss_slot[3] = { false, false, false };
	for (const auto& [id, n] : count) {
		std::shared_ptr<s_mob_db> db = mob_db.find(id);
		if (db == nullptr || !wanted(b, id))
			continue;
		const bool mvp = db->get_bosstype() == BOSSTYPE_MVP;
		const bool chefe = !mvp && midgard::is_chefe(*db);
		if (mvp && !b.hunt_mvp)
			continue;
		const bool boss = boss_only && ((mvp && b.mvp_first) || (chefe && b.chefe_first));
		const int32 k = db->status.size;
		const uint32 hp = db->status.max_hp;
		if (k < 0 || k > 2 || (k == 1 && hp < 6000) || (k == 2 && hp < 20000))
			continue;
		if (boss_slot[k] && !boss)
			continue;  // a vaga ja e do chefe priorizado
		if ((boss && !boss_slot[k]) || n > best[k] || (n == best[k] && hp > best_hp[k])) {
			best[k] = n;
			best_hp[k] = hp;
			b.hate_want[k] = id;
			boss_slot[k] = boss_slot[k] || boss;
		}
	}
	const bool doc = doc_have >= 2;
	std::string what;
	static const char* ASTRO[3] = { "Sol", "Lua", "Estrela" };
	for (int32 k = 0; k < 3; ++k) {
		const int32 w = b.hate_want[k];
		if (w == 0 || sd->hate_mob[k] == w)
			continue;
		if (sd->hate_mob[k] != -1) {
			if (!doc) {
				b.hate_want[k] = 0;  // Star Gladiator sem Document: nao troca, so preenche vaga vazia
				continue;
			}
			hate_doc = true;
		}
		std::shared_ptr<s_mob_db> db = mob_db.find(w);
		what += std::string(what.empty() ? "" : ", ") + ASTRO[k] + ": " + (db != nullptr ? db->name : std::to_string(w));
	}
	if (what.empty() && b.hate_want[0] == 0 && b.hate_want[1] == 0 && b.hate_want[2] == 0)
		say(sd, "Auto Caça: nenhum monstro deste mapa cabe numa vaga do Hatred (Sol pequeno; Lua médio 6.000+ HP; Estrela grande 20.000+ HP).");
	else if (what.empty())
		say(sd, "Auto Caça: o Hatred já está certo para este mapa.");
	else
		say(sd, "Auto Caça: Hatred deste mapa → %s.", what.c_str());
	}
	// Um Document so: Nv 1 e Nv 2 dividem a recarga de 60 s, entao mapas e monstros juntos vao no Nv 3.
	b.doc_lv = hate_doc && feel_doc ? (doc_have >= 3 ? 3 : 2) : hate_doc ? 2 : feel_doc ? 1 : 0;
	if (b.doc_lv == 2 && feel_doc)
		b.feel_need = 0;  // sem o Nv 3: o Feeling fica para o proximo mapa (a recarga do Document)
	if (b.feel_need != 0)
		say(sd, "Auto Caça: Feeling dos astros → %s.", mapd->name);
	if (b.doc_lv != 0)
		say(sd, "Auto Caça: antes, o Document Nv %d apaga %s.", b.doc_lv, b.doc_lv == 3 ? "mapas e monstros" : b.doc_lv == 2 ? "os 3 monstros" : "os 3 mapas");
}

/// #612: Document Nv 2 (se preciso) e Hatred no alvo atual quando ele e o monstro desejado de uma vaga vazia.
bool hate_step(map_session_data* sd, Bot& b, mob_data* md, t_tick now) {
	if ((!b.hate_on || pc_checkskill(sd, SG_HATE) == 0) && (!b.feel_on || pc_checkskill(sd, SG_FEEL) == 0))
		return false;
	if (b.hate_m != sd->m)
		hate_plan(sd, b);
	if (b.doc_lv != 0) {
		const uint16 lv = static_cast<uint16>(b.doc_lv);
		if (!castable(sd, b, SJ_DOCUMENT, lv, now))
			return false;
		const int32 r = cast_now(sd, b, SJ_DOCUMENT, lv, sd, false, now);
		if (r == 1) {
			b.doc_lv = 0;
			b.state = "apagando os registros (Document)";
		}
		return r != 0;
	}
	// Feeling: o jogo pergunta ao jogador (0x253) antes de gravar, e o bot nao responde a janela do client. Grava direto, como o
	// clif_parse_FeelSaveOk faz depois do "sim", cobrando o SP do Feeling (100). Um astro por tick.
	for (int32 k = 0; k < 3; ++k) {
		if (!(b.feel_need & (1 << k)))
			continue;
		if (sd->feel_map[k].index != 0) {
			if (sd->feel_map[k].m == sd->m)
				b.feel_need &= ~(1 << k);
			return false;  // o Document ainda nao apagou: espera
		}
		const status_data* st = status_get_status_data(*sd);
		const int32 sp = std::max(0, skill_get_sp(SG_FEEL, static_cast<uint16>(k + 1)));
		if (st == nullptr || st->sp < static_cast<uint32>(sp))
			return false;
		sd->feel_map[k].index = map_id2index(sd->m);
		sd->feel_map[k].m = sd->m;
		pc_setglobalreg(sd, add_str(sg_info[k].feel_var), sd->feel_map[k].index);
		status_zap(sd, 0, sp);
		clif_feel_info(sd, static_cast<uint8>(k), 0);
		b.feel_need &= ~(1 << k);
		b.state = "registrando o Feeling";
		return true;
	}
	if (!b.hate_on || md == nullptr)
		return false;
	for (int32 k = 0; k < 3; ++k) {
		if (b.hate_want[k] != md->mob_id || sd->hate_mob[k] != -1 || DIFF_TICK(b.hate_try[k], now) > 0)
			continue;
		const uint16 lv = static_cast<uint16>(k + 1);
		if (pc_checkskill(sd, SG_HATE) < lv || !castable(sd, b, SG_HATE, lv, now))
			return false;
		const int32 r = cast_now(sd, b, SG_HATE, lv, md, false, now);
		if (r == 1) {
			b.hate_try[k] = now + 15000;  // o servidor pode recusar (tamanho/HP): nao insiste
			b.state = "registrando o Hatred";
		}
		return r != 0;
	}
	return false;
}

bool class_step(map_session_data* sd, Bot& b, t_tick now) {
	if (stance_off_step(sd, b, now))
		return true;
	if (elemental_step(sd, b, now))
		return true;
	mob_data* md = b.target != 0 ? map_id2md(b.target) : nullptr;
	if (md != nullptr && (md->status.hp <= 0 || md->m != sd->m))
		md = nullptr;
	if (hate_step(sd, b, md, now))
		return true;
	if (b.posture != 4 && resource_step(sd, b, md, now))
		return true;
	if (b.posture != 4 && endow_step(sd, b, md, now))
		return true;
	if (stealth_step(sd, b, now))
		return true;
	return false;
}

/// Seguir o lider: anda ate perto dele quando ele se afasta. Verdadeiro = esta indo (o seguidor de rota anda).
bool follow_leader(map_session_data* sd, Bot& b, const NavGrid& g) {
	// #789: no grupo de personagens o "lider" e quem voce controla, mesmo sem party.
	map_session_data* l = b.grupo_seguir ? midgard::grupo_lider_de(*sd) : nullptr;
	if (l == nullptr)
		l = party_leader(sd);
	if (l == nullptr || pc_isdead(l)) {
		b.following = false;
		return false;
	}
	if (cheb(sd->x, sd->y, l->x, l->y) <= 5) {
		if (b.following) {
			b.following = false;
			reset_route(b);
		}
		return false;
	}
	if (!b.following || b.wps.empty() || cheb(l->x, l->y, b.goal.x, b.goal.y) > 4) {
		Cell c;
		if (!nav_nearest_walkable(g, l->x, l->y, g.region_at(sd->x, sd->y), 3, c))
			return false;
		b.goal = c;
		b.goal_mob = 0;
		if (!plan(sd, b, g))
			return false;
	}
	b.following = true;
	b.state = "seguindo o lider";
	return true;
}

/// O monstro esta atacando alguem do seu grupo (ou o seu homunculo)?
bool attacks_ally(map_session_data* sd, const mob_data* md) {
	if (md->target_id == 0 || md->target_id == sd->id)
		return false;
	if (sd->hd != nullptr && md->target_id == sd->hd->id)
		return true;
	map_session_data* o = map_id2sd(md->target_id);
	return o != nullptr && sd->status.party_id != 0 && o->status.party_id == sd->status.party_id;
}

/// Postura "a distancia": monstro colado em voce -> recua uns passos (o servidor tem que aceitar).
bool kite_away(map_session_data* sd, Bot& b, const mob_data* md, t_tick now) {
	if (DIFF_TICK(now, b.kite_at) < 1500 || walk_delayed(sd, now))
		return false;
	const NavGrid* g = nav_grid(sd->m);
	if (g == nullptr)
		return false;
	const int32 dx = sd->x - md->x, dy = sd->y - md->y;
	for (int32 dist = 5; dist >= 3; --dist)
		for (int32 spread = 0; spread <= 2; ++spread)
			for (int32 sgn = -1; sgn <= 1; sgn += 2) {
				const int32 bx = (dx == 0 && dy == 0) ? 1 : dx, by = dy;
				const int32 tx = sd->x + (bx > 0 ? dist : bx < 0 ? -dist : sgn * spread);
				const int32 ty = sd->y + (by > 0 ? dist : by < 0 ? -dist : sgn * spread) + (bx != 0 ? sgn * spread : 0);
				const Cell to{ static_cast<int16>(tx), static_cast<int16>(ty) };
				if (!g->ok(tx, ty) || !nav_server_leg(*g, { sd->x, sd->y }, to))
					continue;
				if (bot_walk_livre(sd, b, to.x, to.y)) {
					b.kite_at = now;
					b.state = "recuando";
					return true;
				}
			}
	b.kite_at = now;
	return false;
}

// ---------------------------------------------------------------- municao (F7)

bool ammo_fits(map_session_data* sd, const item_data* id) {
	if (id == nullptr || id->type != IT_AMMO)
		return false;
	switch (sd->status.weapon) {
		case W_BOW: return id->subtype == AMMO_ARROW;
		case W_REVOLVER: case W_RIFLE: case W_GATLING: return id->subtype == AMMO_BULLET;
		case W_SHOTGUN: return id->subtype == AMMO_SHELL;
		case W_GRENADE: return id->subtype == AMMO_GRENADE;
		default: {
			// Ninja: shuriken/kunai, a familia da que esta equipada.
			const int16 idx = sd->equip_index[EQI_AMMO];
			const item_data* cur = idx >= 0 ? sd->inventory_data[idx] : nullptr;
			// #1850: bola de canhao (Genetic com carrinho, Mechanic de Madogear), com qualquer arma.
			if (id->subtype == AMMO_CANNONBALL)
				return (cur == nullptr || cur->subtype == AMMO_CANNONBALL)
					&& ((pc_checkskill(sd, GN_CARTCANNON) > 0 && pc_iscarton(sd)) || (pc_checkskill(sd, NC_ARMSCANNON) > 0 && pc_ismadogear(sd)));
			const bool throwing = cur != nullptr && (cur->subtype == AMMO_SHURIKEN || cur->subtype == AMMO_KUNAI);
			return throwing && (id->subtype == AMMO_SHURIKEN || id->subtype == AMMO_KUNAI);
		}
	}
}

/// Quanto a municao fere o monstro: modificador de elemento x (100 + ataque da municao). 0 = nao fere.
int32 ammo_score(map_session_data* sd, const item_data* id, mob_data* md) {
	const status_data* ts = status_get_status_data(*md);
	const status_data* st = status_get_status_data(*sd);
	int32 ele = ammo_element(id);
	// #1850: bola de canhao: o elemento e sempre o dela, e o ataque dela pesa pouco (a Iron, de 250, rendeu 6% a mais que as de 120).
	if (id->subtype == AMMO_CANNONBALL) {
		const int64 a = ts ? battle_attr_fix(sd, md, 100, ele, ts->def_ele, ts->ele_lv) : 100;
		return a <= 0 ? 0 : static_cast<int32>(a * (2000 + static_cast<int64>(id->atk)) / 100);
	}
	if (ele == ELE_NEUTRAL && st != nullptr) {
		// Com arco, a flecha elemental equipada altera rhw.ele. Nao atribua esse
		// elemento a uma candidata neutra: a pontuacao mudaria a cada troca.
		const int16 cur = sd->equip_index[EQI_AMMO];
		const item_data* equipped = cur >= 0 ? sd->inventory_data[cur] : nullptr;
		if (equipped == nullptr || ammo_element(equipped) == ELE_NEUTRAL)
			ele = st->rhw.ele;  // arma/encantamento sem flecha elemental
		else
			ele = status_get_attack_sc_element(sd, status_get_sc(sd));  // encantamento ativo, ou neutro
	}
	const int64 attr = ts ? battle_attr_fix(sd, md, 100, ele, ts->def_ele, ts->ele_lv) : 100;
	if (attr <= 0)
		return 0;
	return static_cast<int32>(attr * (100 + static_cast<int64>(id->atk)) / 100);
}

/// Indice da municao que o bot quer equipada contra este monstro. -1 = nenhuma serve.
int32 best_ammo(map_session_data* sd, const Bot& b, mob_data* md) {
	if (b.mun_mode == 1)
		return inv_find(sd, b.mun_fixed);
	auto rule = b.mun_rule.find(md->mob_id);
	if (rule != b.mun_rule.end()) {
		const int32 idx = inv_find(sd, rule->second);
		if (idx >= 0)
			return idx;
	}
	const int16 cur = sd->equip_index[EQI_AMMO];
	int32 best = -1, best_score = 0;
	for (int32 i = 0; i < MAX_INVENTORY; ++i) {
		const item& it = sd->inventory.u.items_inventory[i];
		const item_data* idata = sd->inventory_data[i];
		if (it.nameid == 0 || it.amount <= 0 || !ammo_fits(sd, idata))
			continue;
		if (!b.mun_perm.empty() && std::find(b.mun_perm.begin(), b.mun_perm.end(), static_cast<int32>(it.nameid)) == b.mun_perm.end())
			continue;
		const int32 sc = ammo_score(sd, idata, md);
		if (sc > best_score || (sc == best_score && sc > 0 && i == cur)) {
			best = i;
			best_score = sc;
		}
	}
	return best;
}

/// Equipa a municao certa para o alvo. Voce trocou a mao = pausa ate "Retomar automatico".
void ammo_step(map_session_data* sd, Bot& b, mob_data* md, t_tick now) {
	if (!b.mun_on)
		return;
	const int16 cur = sd->equip_index[EQI_AMMO];
	const int32 cur_id = cur >= 0 ? static_cast<int32>(sd->inventory.u.items_inventory[cur].nameid) : 0;
	if (b.ammo_manual != 0) {
		if (cur_id == b.ammo_manual)
			return;
		b.ammo_manual = 0;  // a escolhida a mao acabou (ou voce voltou): retoma
	}
	if (b.ammo_set != 0 && cur_id != 0 && cur_id != b.ammo_set) {
		b.ammo_manual = cur_id;
		return;
	}
	if (DIFF_TICK(now, b.ammo_at) < 1000)
		return;
	const int32 want = best_ammo(sd, b, md);
	if (want < 0) {
		if (b.mun_mode == 1)
			b.state = "municao fixa acabou";
		return;
	}
	if (want == cur) {
		b.ammo_set = cur_id;
		return;
	}
	b.ammo_at = now;
	if (pc_equipitem(sd, static_cast<int16>(want), EQP_AMMO)) {
		b.ammo_set = static_cast<int32>(sd->inventory.u.items_inventory[want].nameid);
		++b.ammo_swaps;
		b.state = "trocando de municao";
	}
}

int32 ammo_element(const item_data* id) {
	if (named(id, { "fire", "flare", "flame" })) return ELE_FIRE;
	if (named(id, { "crystal", "frozen", "freezing", "icicle", "ice_arrow", "ice_cannon" })) return ELE_WATER;
	if (named(id, { "wind", "lighting", "lightning", "thunder" })) return ELE_WIND;
	if (named(id, { "stone", "black_soil", "earth" })) return ELE_EARTH;
	if (named(id, { "poison", "rusty", "venom" })) return ELE_POISON;
	if (named(id, { "silver", "holy", "counter_evil", "sacred" })) return ELE_HOLY;
	if (named(id, { "shadow", "blind_sphere", "cursed", "dark" })) return ELE_DARK;
	if (named(id, { "immaterial", "ghost", "soul_cannon" })) return ELE_GHOST;
	return ELE_NEUTRAL;
}

// ---------------------------------------------------------------- coleta (F8)

int32 floor_cb(block_list* bl, va_list ap) {
	auto* out = va_arg(ap, std::vector<flooritem_data*>*);
	out->push_back(reinterpret_cast<flooritem_data*>(bl));
	return 0;
}

/// Fora da luta: vai ate o item do chao mais perto no raio e pega. Verdadeiro = esta coletando
/// (o seguidor de rota anda; nao procura monstro agora).
bool collect_step(map_session_data* sd, Bot& b, const NavGrid& g, t_tick now) {
	if (!b.col_on || b.target != 0 || (b.grupo && b.cheia) || (sd->max_weight > 0 && static_cast<uint64>(sd->weight) * 100 >= static_cast<uint64>(sd->max_weight) * 90)) {
		b.loot_gid = 0;
		return false;
	}
	if (enemies_on(sd, true) > 0) {
		b.loot_gid = 0;
		return false;
	}
	flooritem_data* fit = nullptr;
	if (b.loot_gid != 0) {
		block_list* bl = map_id2bl(b.loot_gid);
		fit = (bl != nullptr && bl->type == BL_ITEM && bl->m == sd->m) ? reinterpret_cast<flooritem_data*>(bl) : nullptr;
		if (fit == nullptr) {
			b.loot_gid = 0;
			reset_route(b);
		}
	}
	if (fit == nullptr) {
		std::vector<flooritem_data*> items;
		map_foreachinallrange(floor_cb, sd, static_cast<int16>(b.col_radius), BL_ITEM, &items);
		const int32 region = g.region_at(sd->x, sd->y);
		int32 best_d = 1 << 30;
		for (flooritem_data* f : items) {
			auto sk = b.loot_skip.find(f->id);
			if (sk != b.loot_skip.end() && DIFF_TICK(sk->second, now) > 0)
				continue;
			if (std::find(b.col_ign.begin(), b.col_ign.end(), static_cast<int32>(f->item.nameid)) != b.col_ign.end())
				continue;
			if (midgard::lootf_blocks(sd, f->item, sd->m))   // Filtro de Loot (épico 48, #886): o filtro tiraria este item
				continue;
			// De outro jogador e ainda no tempo dele: nao e seu.
			if (f->first_get_charid > 0 && f->first_get_charid != sd->status.char_id && DIFF_TICK(f->first_get_tick, now) > 0) {
				map_session_data* o = map_charid2sd(f->first_get_charid);
				if (o == nullptr || !same_party(sd, o))
					continue;
			}
			Cell c;
			if (!nav_nearest_walkable(g, f->x, f->y, region, 1, c))
				continue;
			const int32 d = cheb(sd->x, sd->y, f->x, f->y);
			if (d < best_d) {
				best_d = d;
				fit = f;
			}
		}
		if (fit == nullptr)
			return false;
		b.loot_gid = fit->id;
		reset_route(b);
	}
	if (cheb(sd->x, sd->y, fit->x, fit->y) <= 1) {
		if (pc_takeitem(sd, fit))
			++b.looted;
		else
			b.loot_skip[fit->id] = now + 60000;
		b.loot_gid = 0;
		reset_route(b);
		b.state = "coletando";
		return true;
	}
	if (b.wps.empty() || b.goal.x != fit->x || b.goal.y != fit->y) {
		Cell c;
		if (!nav_nearest_walkable(g, fit->x, fit->y, g.region_at(sd->x, sd->y), 1, c)) {
			b.loot_skip[fit->id] = now + 60000;
			b.loot_gid = 0;
			return false;
		}
		b.goal = c;
		b.goal_mob = 0;
		if (!plan(sd, b, g)) {
			b.loot_skip[fit->id] = now + 60000;
			b.loot_gid = 0;
			return false;
		}
	}
	b.state = "coletando";
	return true;
}

// ---------------------------------------------------------------- mochila (A3)

int32 weight_pct(map_session_data* sd) {
	return sd->max_weight > 0 ? static_cast<int32>(static_cast<int64>(sd->weight) * 100 / sd->max_weight) : 0;
}

void stop(map_session_data* sd, Bot& b, const char* why);

/// Com este peso o jogo nao deixa atacar nem usar habilidade.
constexpr int32 PESO_TRAVA = 90;
/// Vagas livres: com ate VAGAS_ESVAZIA, vende e guarda mesmo leve; com ate VAGAS_CHEIA, o membro do grupo conta como cheio (#1739).
constexpr int32 VAGAS_ESVAZIA = 20, VAGAS_CHEIA = 3;

/// Ultimo recurso: desliga o bot e (se pedido) vai para a cidade escolhida.
void mochila_full(map_session_data* sd, Bot& b, int32 pct, bool sell_on, bool store_on) {
	char why[200];
	const char* hint = (!sell_on && !store_on) ? " (Auto Sell e Auto Store desligados)"
		: sell_on && sd->state.storage_flag ? " (Auto Sell pausado: Kafra aberta)" : "";
	if (b.moc_acao == 1) {
		snprintf(why, sizeof(why), "mochila cheia (%d%%)%s", pct, hint);
		stop(sd, b, why);
		return;
	}
	if (b.moc_cidade <= 0)
		snprintf(why, sizeof(why), "mochila cheia (%d%%)%s: indo para o ponto de save (%s)", pct, hint, sd->status.save_point.map);
	else
		snprintf(why, sizeof(why), "mochila cheia (%d%%)%s: indo para a cidade (@go %d)", pct, hint, b.moc_cidade - 1);
	stop(sd, b, why);
	if (b.moc_cidade <= 0) {
		pc_setpos_savepoint(*sd, CLR_TELEPORT);
	} else {
		char cmd[32];
		snprintf(cmd, sizeof(cmd), "@go %d", b.moc_cidade - 1);
		is_atcommand(sd->fd, sd, cmd, 1);
	}
}

/// A cada 5 s: peso >= X% -> Auto Sell e Auto Store agora; ainda >= Y% -> mochila_full. Fora da luta,
/// a cada 30 s, roda o Auto Store para repor (regras "Repor"). Verdadeiro = o bot desligou.
bool cacada_step(map_session_data* sd, Bot& b, t_tick now);
int64 cfg_int(map_session_data* sd, const std::string& path, int64 def);
void start_prep(map_session_data* sd, Bot& b, const char* why);
bool go_fallback(map_session_data* sd, const std::string& fmap, const char* why);
void go_rest(map_session_data* sd, Bot& b);
bool fila_next(map_session_data* sd, const char* why);
bool mvph_on_death(map_session_data* sd, Bot& b);
bool mvph_active(int32 char_id);
bool prep_check(map_session_data* sd, Bot& b, t_tick now);

/// #1739: membro do grupo que continua cheio depois de vender, reciclar e guardar. Em missao, vai descansar e avisa (#1563): verdadeiro.
/// Junto de voce, continua lutando, e o loot dele vai para quem tem espaco (midgard::grupo_loot_livre); ir para a cidade so o separava (#789).
bool membro_cheio(map_session_data* sd, Bot& b, int32 pct) {
	const int32 vagas = pc_inventoryblank(sd);
	const int32 teto = std::min(b.moc_y, PESO_TRAVA - 2);   // com 90% ele ja nao ataca
	if (pct >= teto || vagas <= VAGAS_CHEIA) {
		if (b.moc_on && midgard::missao_mochila(*sd))
			return true;
		b.cheia = true;
	} else if (pct < teto - 5 && vagas > VAGAS_CHEIA + 5) {
		b.cheia = false;
	}
	return false;
}

bool mochila_step(map_session_data* sd, Bot& b, t_tick now) {
	if ((!b.moc_on && !b.grupo) || DIFF_TICK(now, b.moc_at) < 5000)
		return false;
	b.moc_at = now;
	int32 pct = weight_pct(sd);
	if (b.moc_on && (pct >= b.moc_x || pc_inventoryblank(sd) <= VAGAS_ESVAZIA)) {
		int32 sold = 0, discarded = 0, stored = 0, restocked = 0;
		int64 earned = 0;
		const char* why = "";
		const bool sell_on = autosell_run(sd, sold, earned, discarded);
		if (sold > 0 || discarded > 0) {
			b.moc_sold += sold + discarded;
			b.moc_zeny += earned;
			b.state = "vendendo";
			say(sd, "[Auto Caca] mochila em %d%%: vendeu %d item(ns) por %lld z%s.", pct, sold, static_cast<long long>(earned),
				discarded > 0 ? " (e descartou os sem valor)" : "");
		}
		if (b.grupo)   // #1762: membro sem client; o seu quem recicla e a janela
			midgard::recycling_auto_run(*sd);
		const bool store_on = autostore_run(sd, stored, restocked, &why);
		b.sem_saida = !sell_on && !store_on && !midgard::recycling_auto_on(sd);
		b.moc_restock_at = now;
		if (stored > 0 || restocked > 0) {
			b.moc_stored += stored;
			b.moc_restocked += restocked;
			b.state = "guardando itens";
			say(sd, "[Auto Caca] mochila: guardou %d, repos %d.", stored, restocked);
		}
		pct = weight_pct(sd);
		if (b.grupo)
			return membro_cheio(sd, b, pct);
		if (pct >= b.moc_y) {
			mochila_full(sd, b, pct, sell_on, store_on);
			return true;
		}
		return false;
	}
	if (b.grupo && membro_cheio(sd, b, pct))
		return true;
	if (!b.moc_on)
		return false;
	if (b.moc_repor && b.target == 0 && DIFF_TICK(now, b.moc_restock_at) >= 30000 && enemies_on(sd, true) == 0) {
		b.moc_restock_at = now;
		int32 stored = 0, restocked = 0;
		const char* why = "";
		if (autostore_run(sd, stored, restocked, &why) && (stored > 0 || restocked > 0)) {
			b.moc_stored += stored;
			b.moc_restocked += restocked;
			b.state = restocked > 0 ? "repondo" : "guardando itens";
		}
	}
	return false;
}

// ---------------------------------------------------------------- Cacadas (F9b-1)

/// Le a caçada ativa no espaço `slot` (variaveis do NPC cacadas_ctrl: cc_ac$[] = registro, cc_pg$[] = progresso).
/// 0 = em andamento, 1 = completa (todos os objetivos), 2 = nao existe mais (entregue/abandonada),
/// 3 = objetivos feitos mas falta o chefe final (invocado pela janela; so o campeao, epico 57).
int32 cacada_state(map_session_data* sd, int32 slot) {
	const bool weekly = slot >= 50 && slot < 60;
	const int32 index = weekly ? slot - 50 : slot;
	const char* rec = pc_readregistry_str(sd, reference_uid(add_str(weekly ? "cc_wr$" : "cc_ac$"), index));
	if (rec == nullptr || *rec == '\0')
		return 2;
	const int32 ws = weekly ? pc_readregistry(sd, reference_uid(add_str("cc_ws"), index)) : 0;
	if (weekly && (ws == 0 || ws == 4))
		return 2;
	if (weekly && ws == 3)
		return 1;
	std::vector<std::string> f;
	{
		std::string cur;
		for (const char* c = rec; ; ++c) {
			if (*c == '/' || *c == '\0') {
				f.push_back(cur);
				cur.clear();
				if (*c == '\0')
					break;
			} else {
				cur += *c;
			}
		}
	}
	if (f.size() < 7)
		return 0;
	std::vector<int32> pg;
	{
		const char* prog = pc_readregistry_str(sd, reference_uid(add_str(weekly ? "cc_wp$" : "cc_pg$"), index));
		std::string cur;
		for (const char* c = prog ? prog : ""; ; ++c) {
			if (*c == ',' || *c == '\0') {
				pg.push_back(atoi(cur.c_str()));
				cur.clear();
				if (*c == '\0')
					break;
			} else {
				cur += *c;
			}
		}
	}
	auto done_at = [&](size_t i) { return i < pg.size() ? pg[i] : 0; };
	// Epico 57 (#856): cacada de MVP ("m<mob>:<n>") termina nos abates e da Pedra da Alma; so o campeao ("c") e chefe final.
	const bool champ = f.size() > 8 && !f[8].empty() && f[8][0] != 'm';
	const bool boss_left = weekly ? champ
		: champ && pc_readregistry(sd, reference_uid(add_str("cc_as"), slot)) != 3;
	if (f[0] == "2")
		return done_at(0) >= atoi(f[6].c_str()) ? (boss_left ? 3 : 1) : 0;
	size_t i = 0;
	std::string tok;
	bool any = false;
	for (size_t k = 0; k <= f[6].size(); ++k) {
		if (k == f[6].size() || f[6][k] == ',') {
			if (!tok.empty()) {
				int32 id = 0, goal = 0;
				sscanf(tok.c_str(), "%d:%d", &id, &goal);
				any = true;
				if (done_at(i) < goal)
					return 0;
				++i;
			}
			tok.clear();
		} else {
			tok += f[6][k];
		}
	}
	return any ? (boss_left ? 3 : 1) : 0;
}

bool fila_next(map_session_data* sd, const char* why);
bool cacada_claim(map_session_data* sd, int32 slot);
bool gstop_step(map_session_data* sd, Bot& b, t_tick now);
void gfila_pausa_step();
constexpr int32 GRUPO_SLOT = 1000;   // #834: o bot cumpre uma parada da fila do grupo (várias caçadas de vários personagens)

/// A cada 2 s: a caçada que o bot cumpre ficou completa (ou sumiu)? Entao para; na fila, entrega (se pedido)
/// e vai para a proxima.
bool cacada_step(map_session_data* sd, Bot& b, t_tick now) {
	if (DIFF_TICK(now, b.cc_at) < 2000)
		return false;
	b.cc_at = now;
	if (b.cc_slot == GRUPO_SLOT)
		return gstop_step(sd, b, now);
	const int32 st = cacada_state(sd, b.cc_slot);
	if (st == 0)
		return false;
	const int32 slot = b.cc_slot;
	const bool fila = b.cc_fila;
	const char* msg = st == 1 ? "cacada completa! Entregue na janela das Cacadas."
		: st == 3 ? "cacada completa, falta o chefe final: invoque pela janela das Cacadas." : "a cacada nao esta mais ativa";
	if (!fila) {
		stop(sd, b, msg);
		return true;
	}
	stop(sd, b, nullptr);
	if (st == 1 && cfg_int(sd, "cc.ent", 1) != 0 && cacada_claim(sd, slot))
		say(sd, "[Auto Caca] fila: cacada entregue.");
	else if (st == 1)
		say(sd, "[Auto Caca] fila: cacada completa (entregue na janela das Cacadas).");
	else if (st == 3)
		say(sd, "[Auto Caca] fila: %s", msg);
	if (!fila_next(sd, "proxima da fila")) {
		Bot cfgb;
		load_cfg(sd, cfgb);
		if (!(cfgb.fb_fila && go_fallback(sd, cfgb.fb_map, "a fila de cacadas terminou")))
			say(sd, "[Auto Caca] parado: a fila de cacadas terminou.");
	}
	return true;
}

// ---------------------------------------------------------------- sessao (F9)

/// EXP ganha, zeny, tempo parado e quedas desde que o bot ligou (atravessa subida de nivel).
void session_step(map_session_data* sd, Bot& b, t_tick now) {
	if (!b.session_init) {
		b.session_init = true;
		b.exp0 = sd->status.base_exp;
		b.jexp0 = sd->status.job_exp;
		b.lv0 = sd->status.base_level;
		b.jlv0 = sd->status.job_level;
		b.zeny0 = sd->status.zeny;
		b.next_base = pc_nextbaseexp(sd);
		b.next_job = pc_nextjobexp(sd);
		return;
	}
	if (static_cast<int32>(sd->status.base_level) != b.lv0) {
		if (static_cast<int32>(sd->status.base_level) > b.lv0)
			b.exp_gain += b.next_base - b.exp0;  // o que faltava para o nivel; o resto conta de 0
		b.exp0 = 0;
		b.lv0 = sd->status.base_level;
	}
	if (static_cast<int32>(sd->status.job_level) != b.jlv0) {
		if (static_cast<int32>(sd->status.job_level) > b.jlv0)
			b.jexp_gain += b.next_job - b.jexp0;
		b.jexp0 = 0;
		b.jlv0 = sd->status.job_level;
	}
	if (sd->status.base_exp > b.exp0) {
		b.exp_gain += sd->status.base_exp - b.exp0;
		b.exp0 = sd->status.base_exp;
	}
	if (sd->status.job_exp > b.jexp0) {
		b.jexp_gain += sd->status.job_exp - b.jexp0;
		b.jexp0 = sd->status.job_exp;
	}
	b.next_base = pc_nextbaseexp(sd);
	b.next_job = pc_nextjobexp(sd);
	// Parado: sem andar ha mais de 1 s, sem alvo, sem descanso, sem conjurar.
	unit_data* ud = unit_bl2ud(sd);
	const bool busy = ud != nullptr && (ud->skilltimer != INVALID_TIMER || ud->attacktimer != INVALID_TIMER);
	if (DIFF_TICK(now, b.last_move) > 1000 && b.target == 0 && !b.resting && !busy)
		b.idle_ms += TICK_MS;
}

// ---------------------------------------------------------------- sobrevivencia e consumiveis (F5)

constexpr t_tick ITEM_GAP_MS = 400;   // um item por vez (o servidor ainda aplica o atraso do item)
constexpr t_tick WING_GAP_MS = 3000;
constexpr size_t MAX_ITEM_LIST = 16;

/// A linha do item na tabela gerada do item_db (cura, velocidade, buff). nullptr = nao serve para o bot.
const autocaca_itens::Row* cons_row(int32 id) {
	const auto* end = std::end(autocaca_itens::ROWS);
	const auto* r = std::lower_bound(std::begin(autocaca_itens::ROWS), end, id, [](const autocaca_itens::Row& x, int32 v) { return x.id < v; });
	return r != end && r->id == id ? r : nullptr;
}

bool cons_is(int32 id, uint8 flags) {
	const autocaca_itens::Row* r = cons_row(id);
	return r != nullptr && (r->flags & flags) == flags;
}

const int32 FULL_RECOVERY_ITEMS[] = { 607 }; // Yggdrasil Berry; ampliar só com itens que recuperem ambos por completo.

bool full_recovery_item(int32 id) {
	return std::find(std::begin(FULL_RECOVERY_ITEMS), std::end(FULL_RECOVERY_ITEMS), id) != std::end(FULL_RECOVERY_ITEMS);
}

enum class Cat { None, Vel, Cura, Exp, Buf };

std::string lower(std::string t) {
	for (char& ch : t)
		ch = static_cast<char>(TOLOWER(ch));
	return t;
}

bool named(const item_data* id, std::initializer_list<const char*> parts) {
	if (id == nullptr)
		return false;
	const std::string a = lower(id->name), e = lower(id->ename);
	for (const char* part : parts)
		if (a.find(part) != std::string::npos || e.find(part) != std::string::npos)
			return true;
	return false;
}

/// O status que um item de velocidade/EXP mantem (SC_NONE = nao e da categoria).
sc_type item_keep_sc(const item_data* id, Cat cat) {
	const autocaca_itens::Row* r = id != nullptr ? cons_row(static_cast<int32>(id->nameid)) : nullptr;
	if (r != nullptr && (r->flags & (cat == Cat::Vel ? autocaca_itens::VEL : cat == Cat::Buf ? autocaca_itens::BUF
		: cat == Cat::Exp ? autocaca_itens::EXP : 0)))
		return r->sc;
	if (cat == Cat::Vel) {
		if (named(id, { "center_potion", "concentration potion" })) return SC_ASPDPOTION0;
		if (named(id, { "awakening_potion", "awakening potion" })) return SC_ASPDPOTION1;
		if (named(id, { "berserk_potion", "berserk potion" })) return SC_ASPDPOTION2;
		if (named(id, { "speed_up_potion", "speed up potion", "speed potion" })) return SC_SPEEDUP1;
	} else if (cat == Cat::Exp) {  // so item fora do item_db do rAthena; os dele vem da tabela, pelo script
		if (named(id, { "job_manual", "job manual" })) return SC_JEXPBOOST;
		if (named(id, { "battle_manual", "battle manual", "field_manual", "field manual" })) return SC_EXPBOOST;
		if (named(id, { "bubble_gum", "bubble gum" })) return SC_ITEMBOOST;
	}
	return SC_NONE;
}

/// Os status ruins que um item tira (vazio = nao tira nada).
std::vector<sc_type> item_cures(const item_data* id) {
	if (named(id, { "panacea", "royal_jelly", "royal jelly" }))
		return { SC_POISON, SC_SILENCE, SC_BLIND, SC_CONFUSION, SC_CURSE, SC_HALLUCINATION };
	if (named(id, { "green_potion", "green potion" }))
		return { SC_POISON, SC_SILENCE, SC_BLIND, SC_CONFUSION, SC_HALLUCINATION };
	if (named(id, { "holy_water", "holy water" }))
		return { SC_CURSE };
	if (named(id, { "green_herb", "green herb" }))
		return { SC_POISON };
	return {};
}

Cat item_cat(const item_data* id) {
	if (id != nullptr && midgard::mesa_slot_of(id->nameid) > 0) return Cat::Buf;   // comida e pocao com espaco proprio (#1252)
	if (item_keep_sc(id, Cat::Vel) != SC_NONE) return Cat::Vel;
	if (item_keep_sc(id, Cat::Exp) != SC_NONE) return Cat::Exp;
	if (!item_cures(id).empty()) return Cat::Cura;
	if (item_keep_sc(id, Cat::Buf) != SC_NONE) return Cat::Buf;
	return Cat::None;
}

/// Asa de Mosca (ou parecida): nunca a de Borboleta (volta ao ponto de save), a Gigante ou caixa.
bool is_wing(const item_data* id, bool& infinite) {
	if (id == nullptr || (id->type != IT_USABLE && id->type != IT_DELAYCONSUME))
		return false;
	if (!named(id, { "wing_of_fly", "fly_wing", "fly wing", "flywing" }))
		return false;
	if (named(id, { "butterfly", "giant", "box" }))
		return false;
	infinite = named(id, { "infinite", "infinity" });
	return true;
}

int32 inv_find(map_session_data* sd, int32 nameid) {
	return nameid > 0 ? pc_search_inventory(sd, static_cast<t_itemid>(nameid)) : -1;
}

int32 inv_count(map_session_data* sd, int32 nameid) {
	int32 n = 0;
	for (int32 i = 0; i < MAX_INVENTORY; ++i)
		if (sd->inventory.u.items_inventory[i].nameid == static_cast<t_itemid>(nameid))
			n += sd->inventory.u.items_inventory[i].amount;
	return n;
}

constexpr t_tick ITEM_REFUSED_MS = 3000;     // o servidor recusou (nivel, classe, mapa, atraso): usa outro enquanto isso
constexpr t_tick ITEM_NO_EFFECT_MS = 600000; // gastou e o efeito nao pegou (um mais forte ativo): nao insiste

bool item_skipped(const Bot& b, int32 nameid, t_tick now) {
	const auto it = b.item_skip.find(nameid);
	return it != b.item_skip.end() && DIFF_TICK(it->second, now) > 0;
}

/// Indice da pocao a beber: a escolhida; se acabou e "qualquer compativel", a que voce tem mais, com as da Alquimia (em % do HP) na frente
/// (#1347). Nunca as de "Nunca usar", nem uma da Alquimia na recarga: enquanto ela dura, vale outra.
int32 pick_potion(map_session_data* sd, const Bot& b, const Bot::Pot& pot, uint8 kind, t_tick now) {
	auto allowed = [&](int32 id) {
		return std::find(b.pot_never.begin(), b.pot_never.end(), id) == b.pot_never.end() && !item_skipped(b, id, now)
			&& !midgard::alquimia_espera(*sd, static_cast<uint32>(id));
	};
	const int32 idx = allowed(pot.item) ? inv_find(sd, pot.item) : -1;
	if (idx >= 0 || !pot.any)
		return idx;
	int32 best = -1, most = 0;
	for (int32 i = 0; i < MAX_INVENTORY; ++i) {
		const item& it = sd->inventory.u.items_inventory[i];
		if (it.nameid == 0 || it.amount <= 0)
			continue;
		const int32 id = static_cast<int32>(it.nameid);
		const int32 rank = it.amount + (midgard::alquimia_cura(it.nameid) ? MAX_AMOUNT + 1 : 0);
		if (rank > most && cons_is(id, kind | autocaca_itens::AUTO) && allowed(id)) {
			most = rank;
			best = i;
		}
	}
	return best;
}

/// `keep`: o status que o item devia dar.
bool use_item(map_session_data* sd, Bot& b, int32 idx, t_tick now, sc_type keep = SC_NONE) {
	// Conversando com NPC, atordoado: nenhum item sai agora, e o servidor reclamaria no chat. Armazem aberto pode (#770).
	if (idx < 0 || sd->npc_id != 0 || (sd->sc.opt1 > 0 && sd->sc.opt1 != OPT1_STONEWAIT && sd->sc.opt1 != OPT1_BURNING))
		return false;
	const int32 id = static_cast<int32>(sd->inventory.u.items_inventory[idx].nameid);
	if (item_skipped(b, id, now))
		return false;
	b.item_at = now;
	if (pc_useitem(sd, idx) == 0) {
		b.item_skip[id] = now + ITEM_REFUSED_MS;
		return false;
	}
	if (keep != SC_NONE && sd->sc.getSCE(keep) == nullptr)
		b.item_skip[id] = now + ITEM_NO_EFFECT_MS;
	return true;
}

void sit_down(map_session_data* sd) {
	unit_stop_walking(sd, USW_FIXPOS);
	pc_setsit(sd);
	skill_sit(sd, true);
	clif_sitting(*sd);
}

void stand_up(map_session_data* sd) {
	if (pc_setstand(sd, true)) {
		skill_sit(sd, false);
		clif_standing(*sd);
	}
}

/// #789: personagem sem client (membro do grupo) nao manda o "mapa carregado" depois de um teleporte: ficava fora do mapa,
/// invisivel e "entrando no mapa" ate alguem o tirar de la. O servidor termina a chegada por ele.
void chegar_sem_client(map_session_data* sd) {
	if (sd->fd == 0 && sd->state.active && sd->prev == nullptr)
		clif_parse_LoadEndAck(0, sd);
}

/// Asa: a infinita primeiro (nao gasta), senao uma comum se sobrar mais que a reserva.
bool use_wing(map_session_data* sd, Bot& b, t_tick now) {
	if (DIFF_TICK(now, b.wing_at) < WING_GAP_MS || b.grupo_seguir)
		return false;  // #789: no Seguir a Asa o jogava longe de quem voce controla
	struct map_data* md = map_getmapdata(sd->m);
	if (md == nullptr || md->getMapFlag(MF_NOTELEPORT))
		return false;
	int32 inf = -1, com = -1, count = 0;
	for (int32 i = 0; i < MAX_INVENTORY; ++i) {
		const item& it = sd->inventory.u.items_inventory[i];
		bool infinite = false;
		if (it.nameid == 0 || it.amount <= 0 || !is_wing(sd->inventory_data[i], infinite))
			continue;
		if (infinite) {
			if (inf < 0) inf = i;
		} else {
			if (com < 0) com = i;
			count += it.amount;
		}
	}
	if (inf < 0 && (com < 0 || count <= b.asa_reserva))
		return false;
	b.wing_at = now;
	if (inf < 0)
		pc_delitem(sd, com, 1, 0, 0, LOG_TYPE_CONSUME);
	pc_randomwarp(sd, CLR_TELEPORT);
	chegar_sem_client(sd);
	++b.wings;
	b.target = 0;
	b.goal_mob = 0;
	b.resting = false;
	reset_route(b);
	b.state = "usando asa de mosca";
	return true;
}

bool mvp_near(map_session_data* sd, const Bot& b, int32 dist) {
	bool found = false;
	MobScan it(sd->m);   // #465: só os monstros deste mapa
	for (block_list* bl = it.first(); it.exists() && !found; bl = it.next()) {
		mob_data* md = reinterpret_cast<mob_data*>(bl);
		if (md->m == sd->m && md->status.hp > 0 && md->spawn_timer == INVALID_TIMER
			&& md->get_bosstype() == BOSSTYPE_MVP && cheb(sd->x, sd->y, md->x, md->y) <= dist
			&& !(b.hunt_mvp && wanted(b, md->mob_id)))
			found = true;
	}
	return found;
}

/// Efeitos que se apagam um ao outro contam como um so: prato de STR e Bar Cookie de STR (#1252).
sc_type buff_group(sc_type sc) {
	switch (sc) {
		case SC_FOOD_STR_CASH: return SC_STRFOOD;
		case SC_FOOD_AGI_CASH: return SC_AGIFOOD;
		case SC_FOOD_VIT_CASH: return SC_VITFOOD;
		case SC_FOOD_INT_CASH: return SC_INTFOOD;
		case SC_FOOD_DEX_CASH: return SC_DEXFOOD;
		case SC_FOOD_LUK_CASH: return SC_LUKFOOD;
		default: return sc;
	}
}
bool buff_active(const map_session_data* sd, sc_type sc) {
	const sc_type group = buff_group(sc);
	if (sd->sc.getSCE(sc) != nullptr || sd->sc.getSCE(group) != nullptr)
		return true;
	for (sc_type other : { SC_FOOD_STR_CASH, SC_FOOD_AGI_CASH, SC_FOOD_VIT_CASH, SC_FOOD_INT_CASH, SC_FOOD_DEX_CASH, SC_FOOD_LUK_CASH })
		if (buff_group(other) == group && sd->sc.getSCE(other) != nullptr)
			return true;
	// O Ultimate Cook vale pelos seis atributos e pelo Almighty.
	return sd->sc.getSCE(SC_ULTIMATECOOK) != nullptr && (group == SC_ALMIGHTY || group == SC_STRFOOD || group == SC_AGIFOOD || group == SC_VITFOOD
		|| group == SC_INTFOOD || group == SC_DEXFOOD || group == SC_LUKFOOD);
}
/// O bot pode usar este item de buff agora? So com o efeito livre: nunca gasta por cima nem apaga outro prato. Com espaco proprio (mesa),
/// vale o espaco, seja qual for o item que esta nele; no Campo de Treino essas comidas ficam guardadas.
bool buff_free(const map_session_data* sd, const item_data* id) {
	if (id == nullptr)
		return false;
	if (const int32 slot = midgard::mesa_slot_of(id->nameid); slot > 0)
		return midgard::mesa_active(*sd, slot) == 0 && !midgard::treino_here(*sd);
	const sc_type sc = item_keep_sc(id, Cat::Buf);
	if (sc == SC_NONE || buff_active(sd, sc))
		return false;
	for (const autocaca_itens::Multi& m : autocaca_itens::MULTI)
		if (m.id == static_cast<int32>(id->nameid))
			for (const sc_type* s = m.sc; *s != SC_NONE; ++s)
				if (buff_active(sd, *s))
					return false;
	return true;
}

/// Nome do personagem dentro de um JSON.
std::string nome_json(const char* nome) {
	std::string out;
	for (const char* c = nome; *c; ++c) {
		if (*c == '"' || *c == '\\')
			out += '\\';
		out += *c;
	}
	return out;
}

constexpr t_tick KAFRA_VAZIA_MS = 60000;       // nao ha na Kafra
constexpr t_tick KAFRA_OCUPADA_MS = 30000;     // sem espaco ou Kafra ocupada

/// Busca `n` do item para `sd`; anota a falta e avisa uma vez. Membro sem client nao mexe na Kafra: quem tem a conexao do grupo tira por ele.
bool repor_da_kafra(map_session_data* sd, Bot& b, int32 id, int32 n, t_tick now) {
	map_session_data* dono = midgard::grupo_conexao_de(*sd);
	if (dono == nullptr)
		dono = sd;
	const int64 got = midgard::kafra_para(dono, sd, static_cast<t_itemid>(id), n);
	if (got > 0) {
		b.moc_restocked += static_cast<int32>(got);
		b.kafra_falta.erase(id);
		return true;
	}
	b.kafra_skip[id] = now + (got == 0 ? KAFRA_VAZIA_MS : KAFRA_OCUPADA_MS);
	if (got == 0 && b.kafra_falta.insert(id).second && dono->fd > 0) {
		char line[CHAT_SIZE_MAX];
		safesnprintf(line, sizeof(line), "@@event botui {\"falta\":[%u,%d,\"%s\"]}", sd->status.char_id, id, nome_json(sd->status.name).c_str());
		clif_displaymessage(dono->fd, line);
	}
	return false;
}

constexpr int32 POCAO_REPOR = 100;   // pocoes de cura da Alquimia por viagem a Kafra

/// #1347: a pocao da Alquimia escolhida para HP ou SP volta da Kafra quando acaba, na hora de beber.
void repor_pocao(map_session_data* sd, Bot& b, const Bot::Pot& pot, t_tick now) {
	if (!b.buf_kafra || pot.item == 0 || !midgard::alquimia_cura(static_cast<uint32>(pot.item)) || midgard::treino_here(*sd))
		return;
	if (const auto it = b.kafra_skip.find(pot.item); it != b.kafra_skip.end() && DIFF_TICK(it->second, now) > 0)
		return;
	if (inv_find(sd, pot.item) < 0)
		repor_da_kafra(sd, b, pot.item, POCAO_REPOR, now);
}

/// #1340: a comida da lista que acabou volta da Kafra, so quando vai ser usada (efeito livre).
void repor_buffs(map_session_data* sd, Bot& b, t_tick now) {
	if (!b.buf_kafra)
		return;
	for (int32 id : b.buf) {
		// Roda a cada tique: a espera de quem falhou vem primeiro, e a Kafra so e lida quando o efeito esta livre e nao ha o item.
		if (const auto it = b.kafra_skip.find(id); item_skipped(b, id, now) || (it != b.kafra_skip.end() && DIFF_TICK(it->second, now) > 0))
			continue;
		const std::shared_ptr<item_data> food = item_db.find(static_cast<t_itemid>(id));
		if (food == nullptr || !buff_free(sd, food.get()))
			continue;
		if (inv_find(sd, id) >= 0 || midgard::treino_here(*sd))
			return;   // ha uma na mochila para este efeito: usa antes de buscar a reserva
		if (repor_da_kafra(sd, b, id, b.buf_min, now))
			return;
	}
}

/// Um tick de sobrevivencia. Verdadeiro = usou o tick (bebeu, descansa, usou asa): nao caca agora.
bool survive(map_session_data* sd, Bot& b, t_tick now) {
	const status_data* st = status_get_status_data(*sd);
	if (st == nullptr)
		return false;
	const int32 hp = pct(st->hp, st->max_hp), sp = pct(st->sp, st->max_sp);
	const bool item_ok = DIFF_TICK(now, b.item_at) >= ITEM_GAP_MS;
	if (item_ok && b.full_on && ((b.full_hp > 0 && hp <= b.full_hp) || (b.full_sp > 0 && sp <= b.full_sp))
		&& full_recovery_item(b.full_item) && use_item(sd, b, inv_find(sd, b.full_item), now)) {
		++b.potions;
		b.state = "recuperando HP e SP";
		return false;
	}

	// Pocoes de HP e SP.
	if (item_ok && b.pot_hp.on && hp < b.pot_hp.pct)
		repor_pocao(sd, b, b.pot_hp, now);
	if (item_ok && b.pot_sp.on && sp < b.pot_sp.pct)
		repor_pocao(sd, b, b.pot_sp, now);
	if (item_ok && b.pot_hp.on && hp < b.pot_hp.pct
		&& use_item(sd, b, pick_potion(sd, b, b.pot_hp, autocaca_itens::HP, now), now)) {
		++b.potions;
		b.state = "recuperando HP";
		return false;  // beber nao para a luta
	}
	if (item_ok && b.pot_sp.on && sp < b.pot_sp.pct
		&& use_item(sd, b, pick_potion(sd, b, b.pot_sp, autocaca_itens::SP, now), now)) {
		++b.potions;
		b.state = "recuperando SP";
		return false;
	}

	// Itens que tiram status (na ordem da sua lista).
	if (item_ok && b.cura_on)
		for (int32 id : b.cura) {
			const int32 idx = inv_find(sd, id);
			if (idx < 0)
				continue;
			bool need = false;
			for (sc_type sc : item_cures(sd->inventory_data[idx]))
				if (sd->sc.getSCE(sc) != nullptr)
					need = true;
			if (need && use_item(sd, b, idx, now)) {
				++b.items_used;
				return false;
			}
		}
	// Pocoes de velocidade: cada uma ligada de novo quando o efeito acaba.
	if (DIFF_TICK(now, b.item_at) >= ITEM_GAP_MS && b.vel_on && !b.resting)
		for (int32 id : b.vel) {
			const int32 idx = inv_find(sd, id);
			if (idx < 0)
				continue;
			const sc_type sc = item_keep_sc(sd->inventory_data[idx], Cat::Vel);
			if (sc != SC_NONE && sd->sc.getSCE(sc) == nullptr && use_item(sd, b, idx, now, sc)) {
				++b.items_used;
				b.state = "bebendo pocao de velocidade";
				return false;
			}
		}
	// Buffs por item (comidas, ATK/MATK...): do mesmo efeito, vale o primeiro da lista que voce tem.
	if (b.buf_on && !b.resting)
		repor_buffs(sd, b, now);
	if (DIFF_TICK(now, b.item_at) >= ITEM_GAP_MS && b.buf_on && !b.resting)
		for (int32 id : b.buf) {
			const int32 idx = inv_find(sd, id);
			if (idx < 0)
				continue;
			const item_data* food = sd->inventory_data[idx];
			if (!buff_free(sd, food))
				continue;
			const int32 slot = midgard::mesa_slot_of(food->nameid);   // antes de usar: a ultima unidade some da mochila
			if (use_item(sd, b, idx, now, item_keep_sc(food, Cat::Buf))) {
				if (slot > 0 && midgard::mesa_active(*sd, slot) == 0)
					b.item_skip[id] = now + ITEM_NO_EFFECT_MS;
				++b.items_used;
				b.state = "mantendo buffs";
				return false;
			}
		}
	// Bonus de EXP: o proximo da lista so quando o anterior acabou.
	if (DIFF_TICK(now, b.item_at) >= ITEM_GAP_MS && b.exp_on) {
		bool active = false;
		for (sc_type sc : { SC_EXPBOOST, SC_JEXPBOOST, SC_ITEMBOOST })
			if (sd->sc.getSCE(sc) != nullptr)
				active = true;
		if (!active)
			for (int32 id : b.exp) {
				const int32 idx = inv_find(sd, id);
				if (idx >= 0 && use_item(sd, b, idx, now)) {
					++b.items_used;
					break;
				}
			}
	}

	// Asa de Mosca: os gatilhos ligados.
	int32 aggro = -1;
	// Na caça de MVP (F9b-5) o "Fugir de MVP" fica sem efeito: o MVP e o objetivo.
	if (b.asa_mvp && !mvph_active(sd->status.char_id) && mvp_near(sd, b, b.asa_dist) && use_wing(sd, b, now))
		return true;
	if (b.asa_hp > 0 && hp < b.asa_hp && use_wing(sd, b, now))
		return true;
	if (b.asa_cercado > 0) {
		aggro = enemies_on(sd);
		if (aggro >= b.asa_cercado && use_wing(sd, b, now))
			return true;
	}
	// Indo ate um monstro que ja sabe onde esta (ex.: o MVP) conta como ter alvo: senao a Asa "sem monstro por"
	// interrompia a caminhada a cada N s.
	if (b.target != 0 || b.goal_mob != 0)
		b.no_target_since = 0;
	else if (b.no_target_since == 0)
		b.no_target_since = now;
	if (b.asa_semalvo > 0 && b.no_target_since != 0
		&& DIFF_TICK(now, b.no_target_since) >= static_cast<t_tick>(b.asa_semalvo) * 1000 && use_wing(sd, b, now)) {
		b.no_target_since = 0;
		return true;
	}

	// Descanso: sentado ate o limiar de levantar; levanta se alguem atacar.
	if (b.resting) {
		aggro = enemies_on(sd, true);
		const bool hp_ok = b.sit_hp == 0 || hp >= b.stand_at;
		const bool sp_ok = b.sit_sp == 0 || sp >= b.stand_at;
		if (aggro > 0 || (hp_ok && sp_ok)) {
			b.resting = false;
			stand_up(sd);
			return false;
		}
		if (!pc_issit(sd))
			sit_down(sd);
		b.state = "descansando";
		return true;
	}
	const bool low = (b.sit_hp > 0 && hp < b.sit_hp) || (b.sit_sp > 0 && sp < b.sit_sp);
	if (low && b.target == 0) {
		aggro = enemies_on(sd, true);
		if (aggro == 0) {
			b.resting = true;
			b.goal_mob = 0;
			reset_route(b);
			sit_down(sd);
			b.state = "descansando";
			return true;
		}
	}
	return false;
}

// ---------------------------------------------------------------- seguidor

void stop(map_session_data* sd, Bot& b, const char* why) {
	if (sd != nullptr) {
		clear_marks(sd, b);
		unit_stop_walking(sd, USW_FIXPOS);
		if (why != nullptr)
			say(sd, "[Auto Caca] parado: %s", why);
	}
	b.mode = Mode::None;
	b.player_walk = false;
	b.player_attack = false;
	reset_route(b);
	if (sd != nullptr)
		push_status(sd);   // o Resumo da Caça vê o desligar no próprio tick (a troca de caçada da fila não pisca)
}

void drop_goal(map_session_data* sd, Bot& b, const NavGrid& g, t_tick now, const char* why) {
	++b.goals_dropped;
	if (b.mode == Mode::Goto) {
		stop(sd, b, why);
		return;
	}
	if (b.goal_mob != 0)
		b.skip_mob[b.goal_mob] = now + MOB_BAD_MS;
	else if (b.cur_bucket >= 0)
		b.bad_until[b.cur_bucket] = now + BAD_BUCKET_MS;
	b.goal_mob = 0;
	reset_route(b);
	(void)g;
}

/// #491: habilidade ligada do rodizio que passa 1 min lutando sem sair, por um motivo que nao e recarga: avisa no chat
/// (no maximo a cada 5 min por habilidade). Ex.: o caso do #380 (sempre "longe"), falta de falcao, de AP, de item.
void diag_alert(map_session_data* sd, Bot& b, t_tick now) {
	for (const SkillSlot& sl : b.skills) {
		if (!sl.on)
			continue;
		auto it = b.diag.find(sl.id);
		if (it == b.diag.end())
			continue;
		SkillDiag& d = it->second;
		const t_tick since = d.last_cast != 0 ? d.last_cast : d.first_seen;
		if (since == 0 || DIFF_TICK(now, since) < DIAG_ALERT_MS || (d.warned != 0 && DIFF_TICK(now, d.warned) < 5 * DIAG_ALERT_MS))
			continue;
		if (d.last == SkillWhy::None || d.last == SkillWhy::Cooldown || d.last == SkillWhy::Casting)
			continue;
		d.warned = now;
		say(sd, "[Auto Caca] %s nao sai ha %d s: %s.", skill_get_desc(sl.id), static_cast<int32>(DIFF_TICK(now, since) / 1000), why_state(d.last));
	}
}

// ---------------------------------------------------------------- preso sem caminho (#492)

/// Regiao onde voce esta (em cima de NPC/warp a celula nao tem regiao: a andavel mais perto).
int32 my_region(map_session_data* sd, const NavGrid& g) {
	int32 r = g.region_at(sd->x, sd->y);
	Cell c;
	if (r < 0 && nav_nearest_walkable(g, sd->x, sd->y, -1, 3, c))
		r = g.region_at(c.x, c.y);
	return r;
}

/// #492: ha alvo valido vivo no mapa (que a luta aceitaria), mas nenhum e alcancavel a pe nem pelos portais simples?
/// (Ex.: sala No.24 do prt_maze03, cuja unica saida e o portal de script #mazewarp5358.)
bool stuck_without_path(map_session_data* sd, Bot& b, const NavGrid& g) {
	const int32 region = my_region(sd, g);
	if (region < 0)
		return false;
	bool any = false, reach = false;
	MobScan it(sd->m);   // #465: só os monstros deste mapa
	for (block_list* bl = it.first(); it.exists() && !reach; bl = it.next()) {
		mob_data* md = reinterpret_cast<mob_data*>(bl);
		if (!mob_valid(md, sd->m, b.hunt_mvp) || !wanted(b, md->mob_id) || refuse_reason(sd, b, md) != nullptr)
			continue;
		Cell c;
		if (!nav_nearest_walkable(g, md->x, md->y, -1, 2, c))
			continue;
		any = true;
		const int32 r = g.region_at(c.x, c.y);
		reach = r == region || !nav_region_path(g, region, r).empty();
	}
	return any && !reach;
}

/// A Asa de Mosca daria certo agora? (mapa aceita teleporte, infinita ou comum acima da reserva)
bool wing_available(map_session_data* sd, const Bot& b) {
	struct map_data* mapd = map_getmapdata(sd->m);
	if (mapd == nullptr || mapd->getMapFlag(MF_NOTELEPORT))
		return false;
	int32 count = 0;
	for (int32 i = 0; i < MAX_INVENTORY; ++i) {
		const item& it = sd->inventory.u.items_inventory[i];
		bool infinite = false;
		if (it.nameid == 0 || it.amount <= 0 || !is_wing(sd->inventory_data[i], infinite))
			continue;
		if (infinite)
			return true;
		count += it.amount;
	}
	return count > b.asa_reserva;
}

/// #492: sem Asa, a saida da sala e o portal de script: um NPC com cara de portal (WARPNPC/HIDDEN_WARP_NPC) e area de toque
/// nesta regiao. O bot anda ate o lado, pisa (o autocaca_blocks_touch deixa passar com sportal_go) e aceita chegar em
/// qualquer sala. Portal que nao levou fica 60 s fora. Verdadeiro = cuidando disso.
bool script_portal_step(map_session_data* sd, Bot& b, const NavGrid& g, t_tick now) {
	if (b.sportal != 0) {
		npc_data* nd = map_id2nd(b.sportal);
		if (nd == nullptr || nd->m != sd->m) {
			b.sportal = 0;
			b.sportal_go = false;
			return false;
		}
		if (b.sportal_go) {
			if (my_region(sd, g) != b.sportal_from) {
				b.sportal = 0;
				b.sportal_go = false;
				b.nopath_since = 0;
				reset_route(b);
				return true;
			}
			if (DIFF_TICK(now, b.sportal_at) > 4000) {
				b.sportal_bad[nd->id] = now + 60000;
				b.sportal = 0;
				b.sportal_go = false;
				return false;
			}
			b.state = "entrando no portal de script";
			return true;
		}
		if (!b.wps.empty())
			return false;  // ainda andando ate o lado dele (o seguidor de rota anda)
		b.sportal_go = true;
		b.sportal_at = now;
		b.sportal_from = my_region(sd, g);
		bot_walk(sd, b, nd->x, nd->y);
		b.state = "entrando no portal de script";
		return true;
	}
	struct map_data* mapd = map_getmapdata(sd->m);
	const int32 region = my_region(sd, g);
	if (mapd == nullptr || region < 0)
		return false;
	npc_data* best = nullptr;
	Cell best_c{ 0, 0 };
	int32 best_d = 0;
	for (int32 i = 0; i < mapd->npc_num; ++i) {
		npc_data* nd = mapd->npc[i];
		if (nd == nullptr || nd->subtype != NPCTYPE_SCRIPT || (nd->class_ != JT_WARPNPC && nd->class_ != JT_HIDDEN_WARP_NPC))
			continue;
		if (nd->u.scr.xs < 0 || nd->u.scr.ys < 0)
			continue;  // sem area de toque: nao e portal
		auto bad = b.sportal_bad.find(nd->id);
		if (bad != b.sportal_bad.end() && DIFF_TICK(bad->second, now) > 0)
			continue;
		Cell c;
		if (!nav_nearest_walkable(g, nd->x, nd->y, region, std::max<int32>(nd->u.scr.xs, nd->u.scr.ys) + 2, c))
			continue;
		const int32 d = cheb(sd->x, sd->y, c.x, c.y);
		if (best == nullptr || d < best_d) {
			best = nd;
			best_c = c;
			best_d = d;
		}
	}
	if (best == nullptr)
		return false;
	b.sportal = best->id;
	b.sportal_go = false;
	b.goal = best_c;
	b.goal_mob = 0;
	if (best_d > 0 && !plan(sd, b, g)) {
		b.sportal_bad[best->id] = now + 60000;
		b.sportal = 0;
		return false;
	}
	b.state = "indo ao portal de script";
	return true;
}

/// #492: preso numa sala sem caminho ate os alvos vivos. Depois de 4 s, Asa de Mosca (infinita primeiro, respeita a
/// reserva, o intervalo e o mapa sem teleporte), conferindo de novo onde caiu; ate NOPATH_MAX_WINGS seguidas. Sem Asa
/// (acabou, reserva, mapa sem teleporte), o portal de script da sala. Verdadeiro = cuidou do tick.
bool nopath_step(map_session_data* sd, Bot& b, const NavGrid& g, t_tick now) {
	if (b.sportal != 0 && script_portal_step(sd, b, g, now))
		return true;
	if (DIFF_TICK(now, b.nopath_check) >= 1000) {
		b.nopath_check = now;
		b.nopath = stuck_without_path(sd, b, g);
		if (!b.nopath)
			b.nopath_since = 0;
		else if (b.nopath_since == 0)
			b.nopath_since = now;
	}
	if (!b.nopath || b.nopath_since == 0)
		return false;
	b.state = "sem caminho ate o alvo";
	if (DIFF_TICK(now, b.nopath_since) < NOPATH_WING_MS)
		return true;
	if (b.nopath_wings < NOPATH_MAX_WINGS && wing_available(sd, b)) {
		if (use_wing(sd, b, now)) {
			++b.nopath_wings;
			b.nopath_since = now;
			b.nopath = false;
			b.state = "sem caminho ate o alvo: usando asa";
			if (b.nopath_wings == 1)
				say(sd, "[Auto Caca] sem caminho ate os monstros vivos daqui: usando a Asa de Mosca.");
		}
		return true;
	}
	if (b.nopath_wings >= NOPATH_MAX_WINGS && !b.nopath_warned) {
		b.nopath_warned = true;
		say(sd, "[Auto Caca] %d Asas de Mosca seguidas e ainda sem caminho ate os monstros vivos. Tentando o portal da sala.",
			b.nopath_wings);
	}
	if (script_portal_step(sd, b, g, now))
		return true;
	if (!b.nopath_warned) {
		b.nopath_warned = true;
		say(sd, "[Auto Caca] preso: os monstros vivos estao em outra sala sem caminho, sem Asa de Mosca e sem portal. Va ate eles ou use uma Asa.");
	}
	return true;  // espera parado (o estado diz por que)
}

/// #492 (3): chegando ao mapa pela fila ou pela caca de MVP (pc_setpos com 0,0 = celula ao acaso), sorteia so entre as
/// celulas de onde se chega a pe/por portal simples a um dos monstros vivos procurados. Falso = nao achou (vai ao acaso).
bool arrival_cell(int16 m, const std::vector<int32>& mobs, int16& x, int16& y) {
	const NavGrid* g = nav_grid(m);
	if (g == nullptr || mobs.empty())
		return false;
	std::vector<int32> goal;
	MobScan it(m);   // #465: só os monstros deste mapa
	for (block_list* bl = it.first(); it.exists(); bl = it.next()) {
		mob_data* md = reinterpret_cast<mob_data*>(bl);
		if (md->m != m || md->status.hp <= 0 || md->spawn_timer != INVALID_TIMER
			|| std::find(mobs.begin(), mobs.end(), md->mob_id) == mobs.end())
			continue;
		Cell c;
		if (nav_nearest_walkable(*g, md->x, md->y, -1, 2, c)) {
			const int32 r = g->region_at(c.x, c.y);
			if (std::find(goal.begin(), goal.end(), r) == goal.end())
				goal.push_back(r);
		}
	}
	if (goal.empty())
		return false;
	std::vector<uint8_t> ok(static_cast<size_t>(g->regions), 0);
	for (int32 r = 0; r < g->regions; ++r)
		for (int32 t : goal)
			if (r == t || !nav_region_path(*g, r, t).empty()) {
				ok[r] = 1;
				break;
			}
	for (int32 tries = 0; tries < 4000; ++tries) {
		const int32 cx = rnd() % g->xs, cy = rnd() % g->ys;
		const int32 r = g->region_at(cx, cy);
		if (r >= 0 && ok[r] && g->ok(cx, cy) && !map_getcell(m, cx, cy, CELL_CHKNOREACH)) {
			x = static_cast<int16>(cx);
			y = static_cast<int16>(cy);
			return true;
		}
	}
	return false;
}

/// #1416: mecânicas das dungeons nossas. Sai da área que vai explodir, de preferência para onde ainda alcança o alvo (#1454).
bool dungeon_step(map_session_data* sd, Bot& b, t_tick now) {
	if (!midgard::dungeon_areas(*sd))
		return false;
	int16 x = 0, y = 0;
	midgard::t_caminho cam;
	const mob_data* md = b.target != 0 ? map_id2md(b.target) : nullptr;
	int32 alcance = b.atk_mode == 2 ? skills_reach(sd, b) : std::max<int32>(1, status_get_range(sd));
	if (b.skill_need_reach > 0 && b.skill_need_reach < alcance)
		alcance = b.skill_need_reach;
	switch (midgard::dungeon_bot(*sd, x, y, md, alcance, &cam)) {
	case midgard::DBOT_ANDAR:
		unit_stop_attack(sd);
		if (pc_issit(sd))
			stand_up(sd);
		reset_route(b);
		if (const unit_data* ud = unit_bl2ud(sd); ud != nullptr && ud->skilltimer != INVALID_TIMER)
			if (const TimerData* td = get_timer(ud->skilltimer); td != nullptr && DIFF_TICK(td->tick, now) > 500)
				unit_skillcastcancel(sd, 0);   // conjuração longa prende o personagem na área
		dungeon_anda(sd, b, cam, true, now);
		b.state = "saindo da area";
		return true;
	case midgard::DBOT_FICAR:
		b.state = "saindo da area";
		return true;
	default:
		// Lugar seguro: a luta segue. Só a andada de antes, que entraria na área, é refeita.
		if (!b.player_walk && midgard::dungeon_cruza(*sd))
			b.issued = { -1, -1 };
		return false;
	}
}

/// #1454: depois do turno, ninguém fica andando para dentro de uma área.
void dungeon_freio(map_session_data* sd, const Bot& b, t_tick now) {
	if (b.mode != Mode::Hunt || b.player_walk || DIFF_TICK(b.manual_until, now) > 0 || !midgard::dungeon_cruza(*sd))
		return;
	int16 x = 0, y = 0;
	if (midgard::dungeon_bot(*sd, x, y) == midgard::DBOT_LIVRE)
		unit_stop_walking(sd, USW_FIXPOS);
}

void step(map_session_data* sd, Bot& b, t_tick now) {
	if (pc_isdead(sd) && !b.was_dead) {
		++b.deaths;
		if (!b.treino)
			resumo_death(sd);
	}
	b.was_dead = pc_isdead(sd);
	if (b.mode == Mode::Hunt)
		session_step(sd, b, now);
	if (midgard::dungeon_sem_bot(*sd)) {   // #1533: Provação escolhida sem Auto Caça
		b.target = 0;
		b.goal_mob = 0;
		reset_route(b);
		b.state = "desligado nesta Provacao";
		return;
	}
	if (pc_isdead(sd) && midgard::dungeon_aqui(sd->m)) {   // #1415: quem levanta é a dungeon, e isso gasta um do grupo
		b.target = 0;
		b.goal_mob = 0;
		reset_route(b);
		b.state = "caido na dungeon";
		return;
	}
	if (pc_isdead(sd)) {
		// Token de Siegfried: levanta onde caiu e segue (com asa, se tiver, para sair dali).
		// No Campo de Treino é de graça: não gasta o Token nem a asa (#1096).
		const bool campo = midgard::treino_here(*sd);
		if (b.mode == Mode::Hunt && b.use_token && (campo ? midgard::treino_revive(*sd) : pc_revive_item(sd))) {
			b.target = 0;
			b.goal_mob = 0;
			b.resting = false;
			reset_route(b);
			b.state = campo ? "revivido no Campo de Treino" : "revivido pelo token";
			b.wing_at = 0;
			if (!campo)
				use_wing(sd, b, now);
			return;
		}
		if (midgard::missao_id(*sd) != 0 && sd->fd == 0) {   // #1563: a missao conta a queda, espera alguem levantar e decide
			stop(sd, b, nullptr);
			return;
		}
		if (b.mode == Mode::Hunt && mvph_on_death(sd, b))
			return;
		if (b.mode == Mode::Hunt && b.prep_death == 1) {
			if (b.deaths <= b.prep_max) {
				char why[96];
				snprintf(why, sizeof(why), "morreu (%d de %d volta(s))", b.deaths, b.prep_max);
				start_prep(sd, b, why);
			} else {
				char why[96];
				snprintf(why, sizeof(why), "morreu %d vezes (limite de %d volta(s))", b.deaths, b.prep_max);
				const std::string fb = b.fb_map;
				if (!(b.fb_morte && go_fallback(sd, fb, why)))
					stop(sd, b, why);
			}
			return;
		}
		stop(sd, b, "personagem caido");
		return;
	}
	const NavGrid* g = nav_grid(sd->m);
	if (g == nullptr) {
		stop(sd, b, "mapa sem grade");
		return;
	}
	if (sd->m != b.m) {
		// Trocou de mapa (warp, portal, @go): o bot desliga. A Asa de Mosca fica no mesmo mapa e nao desliga.
		stop(sd, b, "o mapa mudou");
		return;
	}
	if (b.mode == Mode::Hunt && dungeon_step(sd, b, now))
		return;

	if (sd->x != b.last_pos.x || sd->y != b.last_pos.y) {
		if (b.last_pos.x >= 0)
			++b.steps;
		b.last_pos = { sd->x, sd->y };
		b.last_move = now;
	}
	if (b.mode == Mode::Explore)
		mark_seen(b, sd->x, sd->y, now);

	// Voce mexeu no personagem: o bot espera e volta sozinho.
	if (DIFF_TICK(b.manual_until, now) > 0) {
		b.state = "suspenso pelo controle manual";
		reset_route(b);
		b.goal_mob = 0;
		return;
	}
	// Voce soltou o controle: o ataque volta a ser do bot (#330). Andada longa sua (clique num portal a 20 celulas)
	// passa dos 3 s da pausa: o bot espera ela acabar em vez de mandar a propria andada por cima (#620).
	b.player_attack = false;
	if (b.player_walk) {
		const unit_data* pud = unit_bl2ud(sd);
		if (pud == nullptr || pud->walktimer == INVALID_TIMER) {
			b.player_walk = false;
		} else {
			b.state = "suspenso pelo controle manual";
			reset_route(b);
			b.goal_mob = 0;
			return;
		}
	}

	if (b.mode == Mode::Hunt && survive(sd, b, now))
		return;

	if (b.mode == Mode::Hunt && !b.grupo && prep_check(sd, b, now))   // membro sem client nao faz a viagem do preparo
		return;

	if (b.mode == Mode::Hunt && mochila_step(sd, b, now))
		return;

	if (b.mode == Mode::Hunt && b.cc_slot >= 0 && cacada_step(sd, b, now))
		return;

	if (pc_issit(sd) && !b.resting)
		stand_up(sd);

	// #492: achou alvo ou caminho: zera a conta das Asas de "sem caminho"
	if (b.target != 0 || b.goal_mob != 0) {
		b.nopath_wings = 0;
		b.nopath_warned = false;
		b.nopath_since = 0;
		b.nopath = false;
	}
	// #490: desde quando esta sem alvo (as alternancias que gastam SP desligam depois de 4 s sem luta)
	if (b.target != 0)
		b.fight_end = 0;
	else if (b.fight_end == 0)
		b.fight_end = now;

	// #789: no Seguir, voce se afastou demais: larga o alvo (ou o item) e vai atras.
	if (b.mode == Mode::Hunt && b.grupo_seguir && !b.following) {
		map_session_data* l = midgard::grupo_lider_de(*sd);
		if (l != nullptr && l->m == sd->m && cheb(sd->x, sd->y, l->x, l->y) > b.grp_raio + 1) {
			b.target = 0;
			b.goal_mob = 0;
			b.loot_gid = 0;
			reset_route(b);
		}
	}

	bool follow_now = false;
	if (b.mode == Mode::Hunt) {
		if (hom_step(sd, b, now))
			return;
		if (class_step(sd, b, now))
			return;
		if (support_step(sd, b, now, false))
			return;
		// So suporte: nunca ataca; segue o lider (ou fica onde esta). Membro com peso que nao deixa atacar tambem so acompanha (#1739).
		const bool trava = b.grupo && b.cheia && weight_pct(sd) >= PESO_TRAVA;
		if (trava) {
			b.target = 0;
			b.goal_mob = 0;
		}
		if (b.posture == 4 || trava) {
			if (!follow_leader(sd, b, *g)) {
				b.state = trava ? "mochila cheia" : "apoiando o grupo";
				return;
			}
			follow_now = true;
		} else if (b.follow && b.target == 0 && follow_leader(sd, b, *g)) {
			follow_now = true;
		} else if (collect_step(sd, b, *g, now)) {
			follow_now = true;
		}
	}

	if (b.mode == Mode::Hunt && b.target != 0)
		diag_alert(sd, b, now);
	if (b.mode == Mode::Hunt && !follow_now && hunt_step(sd, b, *g, now))
		return;

	// Pisou num portal do proprio mapa (#130): espera aparecer do outro lado.
	if (b.portal_go >= 0) {
		const int32 pi = b.portal_go;
		if (pi < static_cast<int32>(g->portals.size()) && g->region_at(sd->x, sd->y) == g->portals[pi].to) {
			b.portal_go = -1;
			reset_route(b);
			return;
		}
		if (DIFF_TICK(now, b.portal_at) < 4000) {
			b.state = "entrando no portal";
			return;
		}
		b.portal_go = -1;
		b.portal_bad[pi] = now + 60000;  // nao levou: tenta outro caminho
		reset_route(b);
		return;
	}

	// Sem rota: planeja (ir) ou escolhe o proximo lugar (explorar).
	// #492: indo ao portal de script: chegou ao lado (rota vazia) -> pisa; ja pisou -> espera a outra sala.
	if (b.mode == Mode::Hunt && b.sportal != 0 && b.target == 0 && (b.wps.empty() || b.sportal_go) && script_portal_step(sd, b, *g, now))
		return;
	if (b.wps.empty() && b.portal >= 0 && b.mode == Mode::Hunt) {
		// ja esta ao lado do portal (rota vazia): pisa nele
		const int32 pi = b.portal;
		reset_route(b);
		b.portal_go = pi;
		b.portal_at = now;
		bot_walk(sd, b, g->portals[pi].in.x, g->portals[pi].in.y);
		return;
	}
	if (b.wps.empty()) {
		if (b.mode == Mode::Goto) {
			if (cheb(sd->x, sd->y, b.goal.x, b.goal.y) <= 1) {
				++b.goals_done;
				stop(sd, b, nullptr);
				say(sd, "[Auto Caca] cheguei em (%d,%d). %d passos, %d replanejamentos.", b.goal.x, b.goal.y, b.steps, b.replans);
				return;
			}
			if (!plan(sd, b, *g)) {
				stop(sd, b, "sem caminho ate o destino");
				return;
			}
		} else if (b.mode == Mode::Hunt && b.target != 0) {
			b.noval_since = 0;
			return;  // hunt_step ja planeja a rota do alvo
		} else if (b.mode == Mode::Hunt && b.grupo_seguir) {
			b.state = "perto de voce";  // #789: no Seguir nao sai explorando o mapa; espera monstro chegar perto
			return;
		} else if (!explore_next(sd, b, *g, now)) {
			if (b.mode == Mode::Hunt) {
				b.state = "sem alvo valido";
				// Monstro que falhou (sem caminho na hora, desistiu da luta) fica de lado 20-60 s. Parado aqui sem mais nada,
				// isso e tempo perdido (o Baphomet do labirinto anda de sala em sala): depois de "volta" segundos (aba Caca,
				// padrao 2) esquece as falhas e tenta de novo. Sem caminho de verdade, o nopath_step (#492) cuida.
				if (b.noval_since == 0 || DIFF_TICK(now, b.noval_last) > 1500) {
					b.noval_since = now;  // comecou a ficar parado agora
				} else if (DIFF_TICK(now, b.noval_since) >= std::max(b.volta_ms, 500) && (!b.skip_mob.empty() || !b.portal_bad.empty())) {
					b.skip_mob.clear();
					b.portal_bad.clear();
					b.noval_since = now;
				}
				b.noval_last = now;
				// No mapa de fallback sem nada vivo para cacar (ex.: so o MVP marcado, e ele morreu): esperar ali nao
				// rende nada. Vai ao ponto de descanso (NPC do preparo) e para; a caca de MVPs continua esperando.
				if (b.in_fallback && b.no_target_since != 0 && DIFF_TICK(now, b.no_target_since) >= 10000) {
					go_rest(sd, b);
					return;
				}
				// #492: tem alvo vivo, mas sem caminho ate ele (sala fechada por portal de script): Asa ou o portal.
				nopath_step(sd, b, *g, now);
				return;  // espera nascer monstro (ou a asa, com "sem monstro por N s")
			}
			stop(sd, b, "nada mais para explorar a partir daqui");
			return;
		}
	}

	// Destino e um monstro: chegou perto? morreu? andou?
	if ((b.mode == Mode::Explore || b.mode == Mode::Hunt) && b.goal_mob != 0) {
		mob_data* md = map_id2md(b.goal_mob);
		if (!mob_valid(md, sd->m, b.hunt_mvp) || (b.mode == Mode::Hunt && mob_hidden(sd, md))) {
			b.goal_mob = 0;
			reset_route(b);
			return;  // o proximo tick escolhe outro
		}
		if (b.mode == Mode::Explore && cheb(sd->x, sd->y, md->x, md->y) <= MOB_REACHED) {
			++b.mobs_reached;
			++b.goals_done;
			b.skip_mob[b.goal_mob] = now + MOB_VISITED_MS;  // F1: so chega; a F2 vai atacar aqui
			b.goal_mob = 0;
			unit_stop_walking(sd, USW_FIXPOS);
			reset_route(b);
			return;
		}
		const bool fighting = b.mode == Mode::Hunt && b.goal_mob == b.target;
		if (DIFF_TICK(now, b.mob_check) >= (fighting ? TARGET_RECHECK_MS : MOB_RECHECK_MS)) {
			b.mob_check = now;
			if (cheb(md->x, md->y, b.goal.x, b.goal.y) > (fighting ? 1 : 4)) {
				Cell c;
				if (nav_nearest_walkable(*g, md->x, md->y, g->region_at(sd->x, sd->y), 2, c)) {
					const int32 gid = b.goal_mob;
					b.goal = c;
					if (!plan(sd, b, *g)) {
						b.goal_mob = gid;
						drop_goal(sd, b, *g, now, nullptr);
						return;
					}
					b.goal_mob = gid;
				}
			}
		}
	}

	// Ate onde chegou na rota: a celula da rota onde o personagem esta (olhando adiante).
	const size_t last = b.route.size() - 1;
	for (size_t k = b.ri; k <= std::min(last, b.ri + 40); ++k)
		if (b.route[k].x == sd->x && b.route[k].y == sd->y)
			b.ri = k;
	while (b.wi < b.wpi.size() && static_cast<size_t>(b.wpi[b.wi]) <= b.ri)
		++b.wi;
	unit_data* ud = unit_bl2ud(sd);
	const bool walking = ud != nullptr && ud->walktimer != INVALID_TIMER;
	// Destino ocupado (monstro, jogador): o servidor empurra quem para ali para a celula do lado.
	// Encostado nele ja e chegar; insistir era um vai e volta sem fim.
	const Cell end = b.route[last];
	const bool beside = !walking && cheb(sd->x, sd->y, end.x, end.y) == 1
		&& map_count_oncell(sd->m, end.x, end.y, BL_CHAR | BL_NPC, 1) > 0;
	if ((b.ri >= last || beside) && b.portal >= 0) {
		// Ao lado do portal (#130): pisa nele de proposito.
		const int32 pi = b.portal;
		reset_route(b);
		b.portal_go = pi;
		b.portal_at = now;
		bot_walk(sd, b, g->portals[pi].in.x, g->portals[pi].in.y);
		return;
	}
	if (b.ri >= last || beside) {
		// Fim da rota.
		if (b.mode == Mode::Explore) {
			++b.goals_done;
			b.stuck_goal = 0;
		}
		reset_route(b);
		return;
	}
	// Saiu da rota (o servidor desviou, empurrao, perseguicao): refaz a partir de onde esta.
	if (cheb(sd->x, sd->y, b.route[b.ri].x, b.route[b.ri].y) > 6) {
		++b.replans;
		if (!plan(sd, b, *g))
			drop_goal(sd, b, *g, now, "sem caminho ate o destino");
		return;
	}

	// Travado: com rota ativa e sem trocar de celula ha STUCK_MS.
	if (DIFF_TICK(now, b.last_move) > STUCK_MS) {
		++b.stucks;
		if (b.mode == Mode::Hunt && !b.treino)
			resumo_stuck(sd);
		if (++b.stuck_goal >= MAX_STUCK_PER_GOAL) {
			drop_goal(sd, b, *g, now, "travado varias vezes no caminho");
			return;
		}
		++b.replans;
		if (!plan(sd, b, *g)) {
			drop_goal(sd, b, *g, now, "sem caminho ate o destino");
			return;
		}
	}

	if (b.show && DIFF_TICK(now, b.marks_at) >= MARK_REFRESH_MS)
		show_marks(sd, b);

	// Ja andando para um ponto da rota ainda longe: deixa andar.
	if (walk_delayed(sd, now))
		return;  // no proximo tick ele anda (ou ataca, se o alvo chegar)
	if (walking && b.issued.x >= 0 && cheb(sd->x, sd->y, b.issued.x, b.issued.y) > 3)
		return;

	// Proximo pedido: o ponto mais adiante na rota que o PROPRIO servidor aceita daqui.
	const size_t reach = static_cast<size_t>(battle_config.max_walk_path) + 2;
	const int32 j = nav_best_leg(*g, { sd->x, sd->y }, b.route, b.ri + 1, b.ri + reach);
	if (j < 0) {
		// Nem um passo aceito a partir daqui (celula ocupada, status, mapa mudou): refaz a rota.
		if (++b.walk_fail >= 3) {
			b.walk_fail = 0;
			++b.replans;
			if (!plan(sd, b, *g))
				drop_goal(sd, b, *g, now, "o servidor recusou o caminho");
		}
		return;
	}
	const Cell t = b.route[j];
	if (!midgard::dungeon_livre(*sd, t.x, t.y)) {   // #1454: há área no caminho: dá a volta, ou espera
		midgard::t_caminho cam;
		if (midgard::dungeon_caminho(*sd, b.goal.x, b.goal.y, 1, cam))
			dungeon_anda(sd, b, cam, false, now);
		b.last_move = now;
		return;
	}
	if (walking && b.issued.x == t.x && b.issued.y == t.y)
		return;  // ja indo para la
	if (bot_walk(sd, b, t.x, t.y)) {
		b.issued = t;
		b.walk_fail = 0;
		return;
	}
	if (++b.walk_fail >= 3) {
		b.walk_fail = 0;
		++b.replans;
		if (!plan(sd, b, *g))
			drop_goal(sd, b, *g, now, "o servidor recusou o caminho");
	}
}

void pending_step(t_tick now);
void prep_step(t_tick now);
void mvph_step(t_tick now);
bool prep_buffs_ok(map_session_data* sd, t_tick min_ms);

/// Manda o alvo para a tela, so quando muda (no maximo uma vez por tick). Sem alvo: "0 <morreu>".
void push_target(map_session_data* sd, const Bot& b, t_tick now) {
	const bool fighting = b.mode == Mode::Hunt && b.target != 0 && b.attacked == b.target && !pc_isdead(sd)
		&& DIFF_TICK(b.manual_until, now) <= 0;
	const mob_data* md = fighting ? map_id2md(b.target) : nullptr;
	auto it = g_target.find(sd->status.char_id);
	if (md != nullptr && md->status.hp > 0) {
		std::string line = "@@event alvo " + midgard::bestiary_target(*sd, *md);
		if (it != g_target.end() && it->second.line == line)
			return;
		clif_displaymessage(sd->fd, line.c_str());
		g_target[sd->status.char_id] = { md->id, std::move(line) };
	} else if (it != g_target.end()) {
		const mob_data* old = map_id2md(it->second.gid);
		clif_displaymessage(sd->fd, old == nullptr || old->status.hp == 0 ? "@@event alvo 0 1" : "@@event alvo 0 0");
		g_target.erase(it);
	}
}

TIMER_FUNC(autocaca_timer) {
	resumo_tick(tick);   // Resumo da Caça (#661)
	for (auto it = g_menu.begin(); it != g_menu.end();) {
		map_session_data* sd = map_charid2sd(it->first);
		if (sd == nullptr) {
			it = g_menu.erase(it);
			continue;
		}
		if (DIFF_TICK(tick, it->second) >= 1000)
			push_status(sd);
		++it;
	}
	pending_step(tick);
	prep_step(tick);
	mvph_step(tick);
	gfila_pausa_step();   // #867
	for (auto it = g_bots.begin(); it != g_bots.end();) {
		map_session_data* sd = map_charid2sd(it->first);
		if (sd == nullptr || it->second.mode == Mode::None) {
			if (sd != nullptr)
				push_target(sd, it->second, tick);
			else
				g_target.erase(it->first);
			it = g_bots.erase(it);
			continue;
		}
		step(sd, it->second, tick);
		dungeon_freio(sd, it->second, tick);
		push_target(sd, it->second, tick);
		++it;
	}
	return 0;
}

void ensure_timer() {
	if (g_timer != INVALID_TIMER)
		return;
	add_timer_func_list(autocaca_timer, "autocaca_timer");
	g_timer = add_timer_interval(gettick() + TICK_MS, autocaca_timer, 0, 0, TICK_MS);
}

Bot& start(map_session_data* sd, Mode mode) {
	ensure_timer();
	Bot& b = g_bots[sd->status.char_id];
	clear_marks(sd, b);
	b = Bot{};
	b.show = g_show[sd->status.char_id];
	b.mode = mode;
	b.m = sd->m;
	b.last_pos = { sd->x, sd->y };
	b.last_move = gettick();
	b.started = gettick();
	return b;
}

// ---------------------------------------------------------------- config (mod store)

constexpr int32 MAX_IGNORE = 200;

mod_store::s_target cfg_doc(map_session_data* sd) {
	mod_store::s_target t;
	t.mod = "autocaca";
	t.scope = mod_store::SCOPE_CHAR;
	t.owner = sd->status.char_id;
	return t;
}

int64 cfg_int(map_session_data* sd, const std::string& path, int64 def) {
	mod_store::s_value v;
	bool found = false;
	std::string err;
	if (!mod_store::get(cfg_doc(sd), path, v, found, err) || !found || v.is_string)
		return def;
	return v.number;
}

std::string cfg_str(map_session_data* sd, const std::string& path) {
	mod_store::s_value v;
	bool found = false;
	std::string err;
	if (!mod_store::get(cfg_doc(sd), path, v, found, err) || !found || !v.is_string)
		return "";
	return v.text;
}

bool cfg_put_int(map_session_data* sd, const std::string& path, int64 n) {
	mod_store::s_value v;
	v.number = n;
	std::string err;
	return mod_store::set(cfg_doc(sd), path, v, err);
}

bool cfg_put_str(map_session_data* sd, const std::string& path, const std::string& text) {
	std::string err;
	if (text.empty()) {
		int32 removed = 0;
		return mod_store::remove(cfg_doc(sd), path, removed, err);
	}
	mod_store::s_value v;
	v.is_string = true;
	v.text = text;
	return mod_store::set(cfg_doc(sd), path, v, err);
}

/// Segmento de caminho do mod store para o mapa (so letras, digitos e _).
std::string map_key(int16 m) {
	struct map_data* md = map_getmapdata(m);
	std::string k = "ign.";
	for (const char* c = md ? md->name : "x"; *c; ++c)
		k += (ISALNUM(*c) ? *c : '_');
	return k;
}

std::vector<int32> parse_ids(const std::string& text) {
	std::vector<int32> out;
	size_t i = 0;
	while (i < text.size() && out.size() < static_cast<size_t>(MAX_IGNORE)) {
		size_t j = text.find(',', i);
		if (j == std::string::npos)
			j = text.size();
		const int32 id = atoi(text.substr(i, j - i).c_str());
		if (id > 0 && std::find(out.begin(), out.end(), id) == out.end())
			out.push_back(id);
		i = j + 1;
	}
	return out;
}

std::string join_ids(const std::vector<int32>& ids) {
	std::string out;
	for (int32 id : ids) {
		if (!out.empty())
			out += ',';
		out += std::to_string(id);
	}
	return out;
}

std::vector<SkillSlot> parse_skills(const std::string& text) {
	std::vector<SkillSlot> out;
	size_t i = 0;
	while (i < text.size() && out.size() < MAX_ATK_SKILLS) {
		size_t j = text.find('|', i);
		if (j == std::string::npos)
			j = text.size();
		int32 v[9] = { 0, 0, 1, -1, -1, -1, -1, 0, 0 };
		if (sscanf(text.substr(i, j - i).c_str(), "%d:%d:%d:%d:%d:%d:%d:%d:%d", &v[0], &v[1], &v[2], &v[3], &v[4], &v[5], &v[6], &v[7], &v[8]) >= 1 && v[0] > 0) {
			SkillSlot sl;
			sl.id = static_cast<uint16>(v[0]);
			sl.lv = static_cast<uint16>(std::max(0, v[1]));
			sl.on = v[2] != 0;
			sl.hpmin = static_cast<int16>(v[3]);
			sl.hpmax = static_cast<int16>(v[4]);
			sl.emin = static_cast<int16>(v[5]);
			sl.emax = static_cast<int16>(v[6]);
			sl.efx = v[7] != 0;
			sl.noele = v[8] != 0;
			out.push_back(sl);
		}
		i = j + 1;
	}
	return out;
}

/// A lista salva, sem o que deixou de ser habilidade de ataque (Safety Wall e parecidas foram para o Suporte).
std::vector<SkillSlot> saved_skills(map_session_data* sd) {
	std::vector<SkillSlot> list = parse_skills(cfg_str(sd, "atk.sk"));
	list.erase(std::remove_if(list.begin(), list.end(), [](const SkillSlot& s) { return skill_kind(s.id) < 0; }), list.end());
	return list;
}

std::string skills_text(const std::vector<SkillSlot>& list, char sep, bool json) {
	std::string out;
	for (const SkillSlot& sl : list) {
		if (!out.empty())
			out += sep;
		char buf[96];
		snprintf(buf, sizeof(buf), json ? "[%d,%d,%d,%d,%d,%d,%d,%d,%d]" : "%d:%d:%d:%d:%d:%d:%d:%d:%d",
			sl.id, sl.lv, sl.on ? 1 : 0, sl.hpmin, sl.hpmax, sl.emin, sl.emax, sl.efx ? 1 : 0, sl.noele ? 1 : 0);
		out += buf;
	}
	return out;
}

/// Carrega a config do personagem no bot (ao ligar e ao trocar de mapa).
void parse_pot(const std::string& t, Bot::Pot& pot) {
	int32 v[4] = { 1, 1, 50, 0 };
	if (!t.empty())
		sscanf(t.c_str(), "%d:%d:%d:%d", &v[0], &v[1], &v[2], &v[3]);
	pot.on = v[0] != 0;
	pot.any = v[1] != 0;
	pot.pct = std::clamp(v[2], 1, 99);
	// Configurações antigas podiam selecionar Berry como poção comum. Não a usar nesse caminho.
	pot.item = full_recovery_item(v[3]) ? 0 : std::max(0, v[3]);
}

void parse_onlist(const std::string& t, bool& on, std::vector<int32>& ids) {
	on = false;
	ids.clear();
	if (t.empty())
		return;
	const size_t colon = t.find(':');
	on = atoi(t.substr(0, colon).c_str()) != 0;
	if (colon != std::string::npos)
		ids = parse_ids(t.substr(colon + 1));
	if (ids.size() > MAX_ITEM_LIST)
		ids.resize(MAX_ITEM_LIST);
}

/// "ligado:quantidade" (con.kafra). Nada salvo: ligado, 3 de cada vez.
void parse_kafra(const std::string& t, bool& on, int32& n) {
	int32 v[2] = { 1, 3 };
	if (!t.empty())
		sscanf(t.c_str(), "%d:%d", &v[0], &v[1]);
	on = v[0] != 0;
	n = std::clamp(v[1], 1, 50);
}

std::vector<SupSlot> parse_sups(const std::string& text) {
	std::vector<SupSlot> out;
	size_t i = 0;
	while (i < text.size() && out.size() < MAX_SUP_SKILLS) {
		size_t j = text.find('|', i);
		if (j == std::string::npos)
			j = text.size();
		int32 v[7] = { 0, 0, 1, 0, 60, 0, 0 };
		if (sscanf(text.substr(i, j - i).c_str(), "%d:%d:%d:%d:%d:%d:%d", &v[0], &v[1], &v[2], &v[3], &v[4], &v[5], &v[6]) >= 1 && v[0] > 0) {
			SupSlot sl;
			sl.id = static_cast<uint16>(v[0]);
			sl.lv = static_cast<uint16>(std::max(0, v[1]));
			sl.on = v[2] != 0;
			sl.dest = static_cast<int16>(std::clamp(v[3], 0, 4));
			sl.lim = static_cast<int16>(std::clamp(v[4], 1, 99));
			sl.boss = v[5] != 0;
			sl.fill = v[6] != 0;
			out.push_back(sl);
		}
		i = j + 1;
	}
	return out;
}

std::string sups_text(const std::vector<SupSlot>& list, char sep, bool json) {
	std::string out;
	for (const SupSlot& sl : list) {
		if (!out.empty())
			out += sep;
		char buf[64];
		snprintf(buf, sizeof(buf), json ? "[%d,%d,%d,%d,%d,%d%s]" : "%d:%d:%d:%d:%d:%d%s", sl.id, sl.lv, sl.on ? 1 : 0, sl.dest, sl.lim,
			sl.boss ? 1 : 0, !sl.fill ? "" : json ? ",1" : ":1");   // #1745: o 7o so existe ligado
		out += buf;
	}
	return out;
}

/// "mob-item,mob-item" -> mapa
std::unordered_map<int32, int32> parse_rules(const std::string& t) {
	std::unordered_map<int32, int32> out;
	size_t i = 0;
	while (i < t.size() && out.size() < 40) {
		size_t j = t.find(',', i);
		if (j == std::string::npos)
			j = t.size();
		int32 mob = 0, it = 0;
		if (sscanf(t.substr(i, j - i).c_str(), "%d-%d", &mob, &it) == 2 && mob > 0 && it > 0)
			out[mob] = it;
		i = j + 1;
	}
	return out;
}

std::string rules_text(const std::unordered_map<int32, int32>& r, bool json) {
	std::vector<std::pair<int32, int32>> v(r.begin(), r.end());
	std::sort(v.begin(), v.end());
	std::string out;
	for (const auto& kv : v) {
		if (!out.empty())
			out += ',';
		out += json ? "[" + std::to_string(kv.first) + "," + std::to_string(kv.second) + "]"
			: std::to_string(kv.first) + "-" + std::to_string(kv.second);
	}
	return out;
}

/// #1626: ate 2026-12-28, "so o alvo" das Cacadas gravava a lista do mapa desmarcando todo o resto, e o personagem ficava preso
/// nela. Uma vez por personagem, limpa a lista em que sobrou marcada a minoria dos monstros comuns (ou so MVP e chefe). O que voce
/// desmarcar daqui em diante fica.
void ign_limpa(map_session_data* sd) {
	if (cfg_int(sd, "cfg.ignv", 0) != 0 || !cfg_put_int(sd, "cfg.ignv", 1))
		return;
	int32 limpas = 0;
	for (const auto& [index, nasce] : midgard::mob_spawns(true)) {   // a lista do Atlas: tem tambem quem nasce por evento (moblist nao tem)
		const int16 m = map_mapindex2mapid(index);
		if (m < 0)
			continue;
		const std::string key = map_key(m);
		const std::vector<int32> ign = parse_ids(cfg_str(sd, key));
		if (ign.empty())
			continue;
		std::set<int32> marcado, fora;
		for (const auto& [id, qtd] : nasce) {
			const std::shared_ptr<s_mob_db> db = mob_db.find(id);
			if (db == nullptr || db->get_bosstype() != BOSSTYPE_NONE)
				continue;
			(std::find(ign.begin(), ign.end(), static_cast<int32>(id)) == ign.end() ? marcado : fora).insert(static_cast<int32>(id));
		}
		if (marcado.size() < fora.size()) {
			cfg_put_str(sd, key, "");
			++limpas;
		}
	}
	if (limpas > 0)
		ShowInfo("autocaca: %s: %d lista(s) de monstros que as cacadas tinham deixado presas voltaram a todos marcados.\n", sd->status.name, limpas);
}

/// Os monstros que voce desmarcou no mapa onde o personagem esta.
std::vector<int32> ign_mapa(map_session_data* sd) {
	ign_limpa(sd);
	return parse_ids(cfg_str(sd, map_key(sd->m)));
}

void load_cfg(map_session_data* sd, Bot& b) {
	{
		int32 v[3] = { 0, 0, 0 };
		const std::string t = cfg_str(sd, "mun.cfg");
		if (!t.empty())
			sscanf(t.c_str(), "%d:%d:%d", &v[0], &v[1], &v[2]);
		b.mun_on = v[0] != 0;
		b.mun_mode = v[1] == 1 ? 1 : 0;
		b.mun_fixed = std::max(0, v[2]);
		b.mun_perm = parse_ids(cfg_str(sd, "mun.perm"));
		b.mun_rule = parse_rules(cfg_str(sd, "mun.pm"));
	}
	{
		int32 v[2] = { 0, 10 };
		const std::string t = cfg_str(sd, "col.cfg");
		if (!t.empty())
			sscanf(t.c_str(), "%d:%d", &v[0], &v[1]);
		b.col_on = v[0] != 0;
		b.col_radius = std::clamp(v[1], 1, 20);
		b.col_ign = parse_ids(cfg_str(sd, "col.ign"));
	}
	{
		int32 v[6] = { 1, 70, 85, 0, 0, 1 };
		const std::string t = cfg_str(sd, "moc.cfg");
		if (!t.empty())
			sscanf(t.c_str(), "%d:%d:%d:%d:%d:%d", &v[0], &v[1], &v[2], &v[3], &v[4], &v[5]);
		b.moc_on = v[0] != 0;
		b.moc_x = std::clamp(v[1], 30, 95);
		b.moc_y = std::clamp(v[2], b.moc_x, 99);
		b.moc_acao = v[3] == 1 ? 1 : 0;
		b.moc_cidade = std::clamp(v[4], 0, 38);
		b.moc_repor = v[5] != 0;
	}
	{
		int32 v[6] = { 0, 3, 0, 0, 0, 0 };
		const std::string t = cfg_str(sd, "prep.cfg");
		if (!t.empty())
			sscanf(t.c_str(), "%d:%d:%d:%d:%d:%d", &v[0], &v[1], &v[2], &v[3], &v[4], &v[5]);
		b.prep_death = v[0] == 1 ? 1 : 0;
		b.prep_max = std::clamp(v[1], 1, 50);
		b.prep_start = v[2] != 0;
		b.prep_keep = v[3] != 0;
		b.prep_every = std::clamp(v[4], 0, 600);
		b.prep_retreat = std::clamp(v[5], 0, 90);
		const std::string pm = cfg_str(sd, "prep.map"), pn = cfg_str(sd, "prep.npc");
		if (!pm.empty())
			b.prep_map = pm;
		if (!pn.empty())
			b.prep_npc = pn;
	}
	{
		b.fb_map = cfg_str(sd, "fb.map");
		int32 v[2] = { 1, 0 };
		const std::string t = cfg_str(sd, "fb.cfg");
		if (!t.empty())
			sscanf(t.c_str(), "%d:%d", &v[0], &v[1]);
		b.fb_fila = v[0] != 0;
		b.fb_morte = v[1] != 0;
	}
	b.sups = parse_sups(cfg_str(sd, "sup.sk"));
	b.posture = static_cast<int32>(std::clamp<int64>(cfg_int(sd, "grp.postura", 1), 0, 4));
	b.grp_raio = static_cast<int32>(std::clamp<int64>(cfg_int(sd, "grp.raio", 9), 3, 30));   // #871
	b.grp_ajuda = cfg_int(sd, "grp.ajuda", 0) != 0;
	b.grp_luta = cfg_int(sd, "grp.luta", 0) == 1 ? 1 : 0;   // #872
	b.grp_protege = cfg_int(sd, "grp.protege", 0) != 0;
	b.follow = b.grupo_seguir || cfg_int(sd, "grp.seguir", 0) != 0;
	if (b.guarda) {
		b.grp_luta = 1;
		b.grp_ajuda = b.follow = false;
	}
	parse_pot(cfg_str(sd, "sob.hp"), b.pot_hp);
	parse_pot(cfg_str(sd, "sob.sp"), b.pot_sp);
	{
		int32 v[4] = { 0, 20, 20, 607 };
		const std::string t = cfg_str(sd, "sob.full");
		if (!t.empty()) sscanf(t.c_str(), "%d:%d:%d:%d", &v[0], &v[1], &v[2], &v[3]);
		b.full_on = v[0] != 0;
		b.full_hp = std::clamp(v[1], 0, 99);
		b.full_sp = std::clamp(v[2], 0, 99);
		b.full_item = full_recovery_item(v[3]) ? v[3] : 607;
	}
	{
		int32 v[3] = { 0, 0, 100 };
		const std::string t = cfg_str(sd, "sob.sit");
		if (!t.empty())
			sscanf(t.c_str(), "%d:%d:%d", &v[0], &v[1], &v[2]);
		b.sit_hp = std::clamp(v[0], 0, 99);
		b.sit_sp = std::clamp(v[1], 0, 99);
		b.stand_at = std::clamp(v[2], 2, 100);
	}
	b.use_token = cfg_int(sd, "sob.token", 1) != 0;
	parse_onlist(cfg_str(sd, "con.vel"), b.vel_on, b.vel);
	parse_onlist(cfg_str(sd, "con.cura"), b.cura_on, b.cura);
	parse_onlist(cfg_str(sd, "con.exp"), b.exp_on, b.exp);
	parse_onlist(cfg_str(sd, "con.buf"), b.buf_on, b.buf);
	parse_kafra(cfg_str(sd, "con.kafra"), b.buf_kafra, b.buf_min);
	b.kafra_skip.clear();
	b.pot_never = parse_ids(cfg_str(sd, "sob.nao"));
	b.item_skip.clear();
	{
		int32 v[6] = { 0, 14, 0, 0, 0, 0 };
		const std::string t = cfg_str(sd, "con.asa");
		if (!t.empty())
			sscanf(t.c_str(), "%d:%d:%d:%d:%d:%d", &v[0], &v[1], &v[2], &v[3], &v[4], &v[5]);
		b.asa_mvp = v[0] != 0;
		b.asa_dist = std::clamp(v[1], 14, 400);
		b.asa_hp = std::clamp(v[2], 0, 80);
		b.asa_cercado = std::clamp(v[3], 0, 10);
		b.asa_semalvo = std::clamp(v[4], 0, 120);
		b.asa_reserva = std::clamp(v[5], 0, 99);
	}
	b.atk_mode = static_cast<int32>(std::clamp<int64>(cfg_int(sd, "atk.modo", 0), 0, 2));
	b.guard_sp = static_cast<int32>(std::clamp<int64>(cfg_int(sd, "atk.gsp", 0), 0, 95));
	b.ele_thr = static_cast<int32>(std::clamp<int64>(cfg_int(sd, "atk.ele", 50), 0, 100));
	b.by_dmg = cfg_int(sd, "atk.dano", 0) != 0;
	b.skills = saved_skills(sd);
	if (b.rot >= b.skills.size())
		b.rot = 0;
	b.sem_dano = cfg_int(sd, "cfg.semdano", 0) != 0;
	b.show = cfg_int(sd, "cfg.rota", 0) != 0;
	b.hunt_mvp = cfg_int(sd, "cfg.mvp", 0) != 0;
	b.mvp_first = cfg_int(sd, "cfg.mvpprio", 0) != 0;
	b.chefe_first = cfg_int(sd, "cfg.chefeprio", 0) != 0;
	b.volta_ms = static_cast<int32>(std::clamp<int64>(cfg_int(sd, "cfg.volta", 2), 0, 60)) * 1000;
	b.defend = cfg_int(sd, "cfg.defender", 1) != 0;
	// Classes (#485, #486, #488, #489)
	b.zeny_limit = static_cast<int32>(std::clamp<int64>(cfg_int(sd, "cls.zeny", 50000), 0, 10000000));
	{
		int32 v[2] = { 0, 0 };
		const std::string t = cfg_str(sd, "cls.endow");
		if (!t.empty())
			sscanf(t.c_str(), "%d:%d", &v[0], &v[1]);
		b.endow_on = v[0] != 0;
		b.endow_conv = v[1] != 0;
	}
	b.hide_on = cfg_int(sd, "cls.hide", 0) != 0;
	b.hom_on = cfg_int(sd, "cls.hom", 0) != 0;
	b.hate_on = cfg_int(sd, "cls.hate", 0) != 0;
	b.feel_on = cfg_int(sd, "cls.feel", 0) != 0;
	g_show[sd->status.char_id] = b.show;
	b.ignore = ign_mapa(sd);
	if (b.foco.mvp > 0)
		b.hunt_mvp = true;
	if (b.foco.mvp > 1)
		b.mvp_first = true;
}

// ---------------------------------------------------------------- perfis (F9)

constexpr size_t MAX_PROFILES = 10;
// O que um perfil guarda (a lista de monstros e por mapa: fica de fora, como no RO Classic).
const char* PROFILE_KEYS[] = { "cfg.semdano", "cfg.rota", "cfg.mvp", "cfg.mvpprio", "cfg.chefeprio", "cfg.volta", "cfg.defender", "atk.modo", "atk.gsp", "atk.ele", "atk.dano", "atk.sk", "sob.hp", "sob.sp", "sob.full", "sob.nao", "sob.sit", "sob.token",
	"con.vel", "con.cura", "con.exp", "con.buf", "con.kafra", "con.asa", "sup.sk", "grp.postura", "grp.seguir", "grp.raio", "grp.ajuda", "grp.luta", "grp.protege", "mun.cfg", "mun.perm", "mun.pm", "col.cfg", "col.ign", "moc.cfg", "prep.cfg", "prep.map", "prep.npc", "fb.map", "fb.cfg", "chf.lista", "chf.max", "chf.modo", "abt.lista", "abt.max", "abt.volta", "mvp.lista", "mvp.max", "mvp.modo",
	"cls.zeny", "cls.endow", "cls.hide", "cls.hom", "cls.hate", "cls.feel" };

std::string prof_path(const std::string& slug, const char* key) {
	std::string k = key;
	std::replace(k.begin(), k.end(), '.', '_');
	return "prof." + slug + "." + k;
}

/// Nome -> segmento do mod store (letras minusculas, digitos e _). Vazio = nome invalido.
std::string prof_slug(const std::string& name) {
	if (name.empty() || name.size() > 24)
		return "";
	std::string out;
	for (char ch : name) {
		if (ISALNUM(ch))
			out += static_cast<char>(TOLOWER(ch));
		else if (ch == ' ' || ch == '-' || ch == '_')
			out += '_';
		else
			return "";
	}
	return out.find_first_not_of('_') == std::string::npos ? "" : out;
}

std::vector<std::string> prof_list(map_session_data* sd) {
	std::vector<std::string> out;
	std::string err;
	mod_store::keys(cfg_doc(sd), "prof", out, err);
	return out;
}

bool copy_value(map_session_data* sd, const std::string& from, const std::string& to) {
	mod_store::s_value v;
	bool found = false;
	std::string err;
	if (!mod_store::get(cfg_doc(sd), from, v, found, err))
		return false;
	if (!found) {
		int32 removed = 0;
		mod_store::remove(cfg_doc(sd), to, removed, err);
		return true;
	}
	return mod_store::set(cfg_doc(sd), to, v, err);
}

std::string prof_json(map_session_data* sd) {
	std::string out;
	for (const std::string& slug : prof_list(sd)) {
		if (!out.empty())
			out += ',';
		std::string nome = cfg_str(sd, "prof." + slug + ".nome");
		if (nome.empty())
			nome = slug;
		out += "[\"" + slug + "\",\"" + nome + "\"]";
	}
	return out;
}

/// salvar | aplicar | renomear | excluir. Vazio = ok; senao o problema.
std::string prof_action(map_session_data* sd, const std::string& verb, const std::string& a, const std::string& b2) {
	const std::vector<std::string> list = prof_list(sd);
	auto has = [&](const std::string& slug) { return std::find(list.begin(), list.end(), slug) != list.end(); };
	if (verb == "salvar") {
		const std::string slug = prof_slug(a);
		if (slug.empty())
			return "Nome de perfil invalido: de 1 a 24 letras, numeros, espaco, - ou _.";
		if (!has(slug) && list.size() >= MAX_PROFILES)
			return "Limite de perfis atingido. Exclua um para salvar outro.";
		for (const char* key : PROFILE_KEYS)
			copy_value(sd, key, prof_path(slug, key));
		cfg_put_str(sd, "prof." + slug + ".nome", a);
		cfg_put_str(sd, "cfg.perfil", slug);
		return "";
	}
	if (!has(a))
		return "Esse perfil nao existe mais.";
	if (verb == "aplicar") {
		for (const char* key : PROFILE_KEYS)
			copy_value(sd, prof_path(a, key), key);
		cfg_put_int(sd, "cfg.rev", cfg_int(sd, "cfg.rev", 0) + 1);
		cfg_put_str(sd, "cfg.perfil", a);
		auto it = g_bots.find(sd->status.char_id);
		if (it != g_bots.end() && it->second.mode != Mode::None)
			load_cfg(sd, it->second);
		return "";
	}
	if (verb == "renomear") {
		const std::string slug = prof_slug(b2);
		if (slug.empty())
			return "Nome de perfil invalido: de 1 a 24 letras, numeros, espaco, - ou _.";
		if (slug != a && has(slug))
			return "Ja existe um perfil com esse nome.";
		if (slug != a) {
			for (const char* key : PROFILE_KEYS)
				copy_value(sd, prof_path(a, key), prof_path(slug, key));
			int32 removed = 0;
			std::string err;
			mod_store::remove(cfg_doc(sd), "prof." + a, removed, err);
			if (cfg_str(sd, "cfg.perfil") == a)
				cfg_put_str(sd, "cfg.perfil", slug);
		}
		cfg_put_str(sd, "prof." + slug + ".nome", b2);
		return "";
	}
	if (verb == "excluir") {
		int32 removed = 0;
		std::string err;
		mod_store::remove(cfg_doc(sd), "prof." + a, removed, err);
		if (cfg_str(sd, "cfg.perfil") == a)
			cfg_put_str(sd, "cfg.perfil", "");
		return "";
	}
	return "Acao de perfil desconhecida.";
}

// ---------------------------------------------------------------- papel no grupo (#806)
// Dois perfis automaticos por personagem: "jogo" (voce joga com ele) e "membro" (bot do grupo de personagens). A
// configuracao ativa fica nas chaves de sempre; a do outro papel fica guardada em papel.<p>.<chave>. Trocar de papel guarda
// a ativa no papel que sai e carrega a do que entra (na 1a vez nao ha o que carregar: os dois comecam iguais).
std::string papel_path(const std::string& p, const char* key) {
	std::string k = key;
	std::replace(k.begin(), k.end(), '.', '_');
	return "papel." + p + "." + k;
}

std::string papel_atual(map_session_data* sd) {
	return cfg_str(sd, "papel.atual") == "membro" ? "membro" : "jogo";
}

/// Copia a configuracao ativa para o papel `de` e carrega o papel `para` (se ja tiver sido guardado). `rev`: conta como
/// mudanca de configuracao (troca de papel de verdade); a edicao do outro papel (PapelEditando) nao conta, senao o `set`
/// da janela sempre via "mudou em outro lugar".
void papel_copiar(map_session_data* sd, const std::string& de, const std::string& para, bool rev = true) {
	for (const char* key : PROFILE_KEYS)
		copy_value(sd, key, papel_path(de, key));
	copy_value(sd, "cfg.perfil", papel_path(de, "cfg.perfil"));
	cfg_put_int(sd, "papel." + de + ".ok", 1);
	if (cfg_int(sd, "papel." + para + ".ok", 0)) {
		for (const char* key : PROFILE_KEYS)
			copy_value(sd, papel_path(para, key), key);
		copy_value(sd, papel_path(para, "cfg.perfil"), "cfg.perfil");
	}
	if (rev)
		cfg_put_int(sd, "cfg.rev", cfg_int(sd, "cfg.rev", 0) + 1);
}

/// Passa o personagem para o papel `novo` ("jogo" ou "membro"). Recarrega o bot dele se estiver ligado.
void papel_usar(map_session_data* sd, const std::string& novo) {
	const std::string atual = papel_atual(sd);
	if (sd == nullptr || atual == novo)
		return;
	papel_copiar(sd, atual, novo);
	cfg_put_str(sd, "papel.atual", novo);
	auto it = g_bots.find(sd->status.char_id);
	if (it != g_bots.end() && it->second.mode != Mode::None)
		load_cfg(sd, it->second);
}

/// Janela editando o papel que nao esta ativo (`como <papel>` no @botui): poe a configuracao dele nas chaves de sempre
/// durante o pedido e devolve tudo no fim. O bot ligado continua com a do papel ativo.
std::string g_editando;
struct PapelEditando {
	map_session_data* sd = nullptr;
	std::string ativo, outro;
	PapelEditando(map_session_data* s, const std::string& papel) {
		const std::string atual = papel_atual(s);
		if (papel == atual || (papel != "jogo" && papel != "membro"))
			return;
		sd = s;
		ativo = atual;
		outro = papel;
		papel_copiar(sd, ativo, outro, false);
		g_editando = outro;
	}
	~PapelEditando() {
		if (sd == nullptr)
			return;
		papel_copiar(sd, outro, ativo, false);
		g_editando.clear();
		auto it = g_bots.find(sd->status.char_id);
		if (it != g_bots.end() && it->second.mode != Mode::None)
			load_cfg(sd, it->second);
	}
};

// ---------------------------------------------------------------- janela (@botui)

/// Codigo do estado para a janela (o texto em portugues fica no cliente).
const char* state_code(const Bot* b) {
	if (b == nullptr || b->mode == Mode::None)
		return "desligado";
	if (b->mode == Mode::Goto)
		return "indo-ponto";
	if (b->mode == Mode::Explore)
		return "explorando";
	const std::string s = b->state;
	if (s == "atacando") return "atacando";
	if (s == "indo ate o alvo") return "indo-ate-alvo";
	if (s == "alvo fora de alcance, procurando outro") return "alvo-inalcancavel";
	if (s == "alvo imune ao seu ataque") return "alvo-imune";
	if (s == "suspenso pelo controle manual") return "suspenso-manual";
	if (s == "sem alvo valido") return "sem-alvo-valido";
	if (s == "usando habilidade") return "usando-habilidade";
	if (s == "habilidade em recarga") return "habilidade-em-recarga";
	if (s == "sem SP para a habilidade") return "sem-sp-para-habilidade";
	if (s == "guardando SP para os buffs") return "guardando-sp";
	if (s == "condicao da habilidade nao vale agora") return "condicao-da-habilidade";
	if (s == "habilidade vetada na area") return "habilidade-vetada-na-area";
	if (s == "habilidades sem efeito neste elemento") return "habilidade-sem-efeito-elemento";
	if (s == "habilidades da lista nao servem nesta arma") return "habilidade-sem-arma";
	if (s == "habilidades puladas por falta de item") return "habilidade-sem-item";
	if (s == "nenhuma habilidade serve") return "sem-acao-viavel";
	if (s == "sem AP para a habilidade") return "sem-ap";
	if (s == "habilidades pedem falcao, montaria ou carrinho") return "habilidade-sem-montaria";
	if (s == "faltam esferas ou zeny para a habilidade") return "sem-recurso";
	if (s == "chegando ao alcance da habilidade") return "chegando-alcance";
	if (s == "habilidades nao servem neste alvo") return "habilidade-alvo";
	if (s == "habilidade perigosa esperando a hora certa") return "habilidade-perigosa";
	if (s == "esperando o combo") return "esperando-combo";
	if (s == "limite de zeny por hora") return "limite-zeny";
	if (s == "o servidor recusou a habilidade") return "habilidade-recusada";
	if (s == "revelando monstro escondido") return "revelando";
	if (s == "gerando recurso") return "gerando-recurso";
	if (s == "encantando a arma") return "encantando-arma";
	if (s == "cuidando do homunculo") return "homunculo";
	if (s == "cantando") return "cantando";
	if (s == "invocando") return "invocando";
	if (s == "andando escondido") return "escondido";
	if (s == "desligando postura") return "desligando-postura";
	if (s == "sem caminho ate o alvo: usando asa") return "preso-asa";
	if (s == "sem caminho ate o alvo") return "preso";
	if (s == "indo ao portal de script" || s == "entrando no portal de script") return "portal-script";
	if (s == "recuperando HP") return "recuperando-hp";
	if (s == "recuperando SP") return "recuperando-sp";
	if (s == "descansando") return "descansando";
	if (s == "usando asa de mosca") return "usando-asa-de-mosca";
	if (s == "bebendo pocao de velocidade") return "mantendo-pocao-de-velocidade";
	if (s == "revivido pelo token") return "revivido-pelo-token";
	if (s == "curando") return "curando";
	if (s == "mantendo buffs") return "mantendo-buffs";
	if (s == "limpando status") return "limpando-status";
	if (s == "ressuscitando") return "ressuscitando";
	if (s == "seguindo o lider") return "seguindo-lider";
	if (s == "apoiando o grupo") return "apoiando";
	if (s == "recuando") return "recuando";
	if (s == "trocando de municao") return "preparando-municao";
	if (s == "sem municao que fira o alvo") return "sem-municao-compativel";
	if (s == "municao fixa acabou") return "municao-fixa-indisponivel";
	if (s == "coletando") return "coletando";
	if (s == "vendendo") return "vendendo";
	if (s == "guardando itens") return "guardando-itens";
	if (s == "repondo") return "repondo";
	if (s == "indo ao portal" || s == "entrando no portal") return "indo-portal";
	return b->goal_mob != 0 || !b->wps.empty() ? "patrulhando" : "procurando-alvo";
}

/// Status curto (cabe numa linha de @@event).
std::string status_json(map_session_data* sd) {
	auto it = g_bots.find(sd->status.char_id);
	const Bot* b = (it != g_bots.end() && it->second.mode != Mode::None) ? &it->second : nullptr;
	struct map_data* md = map_getmapdata(sd->m);
	char out[768];
	int32 tclass = 0;
	if (b != nullptr && b->target != 0) {
		mob_data* tm = map_id2md(b->target);
		tclass = tm ? tm->mob_id : 0;
	} else if (b != nullptr && b->goal_mob != 0) {
		mob_data* tm = map_id2md(b->goal_mob);
		tclass = tm ? tm->mob_id : 0;
	}
	snprintf(out, sizeof(out),
		"{\"on\":%d,\"mode\":%d,\"s\":\"%s\",\"t\":%d,\"c\":%d,\"sk\":%d,\"k\":%d,\"d\":%d,\"p\":%d,\"pt\":%d,\"w\":%d,\"it\":%d,\"su\":%d,\"am\":%d,\"mp\":%d,\"sw\":%d,\"lo\":%d,\"xh\":%lld,\"jh\":%lld,\"zh\":%lld,\"id\":%lld,\"dt\":%d,\"up\":%lld,\"r\":%d,\"st\":%d,\"vn\":%d,\"vz\":%lld,\"gn\":%d,\"rn\":%d,\"pw\":%d,\"mi\":%d,\"tb\":%lld,\"ts\":%lld,\"m\":\"%s\",\"x\":%d,\"y\":%d}",
		b ? 1 : 0, b ? static_cast<int32>(b->mode) : 0, state_code(b), tclass, b ? b->casts : 0, b ? b->last_skill : 0,
		b ? b->kills : 0, b ? b->targets_dropped : 0, b ? b->manual_pauses : 0,
		b ? b->potions : 0, b ? b->wings : 0, b ? b->items_used : 0, b ? b->supports : 0,
		sd->equip_index[EQI_AMMO] >= 0 ? static_cast<int32>(sd->inventory.u.items_inventory[sd->equip_index[EQI_AMMO]].nameid) : 0,
		b ? b->ammo_manual : 0, b ? b->ammo_swaps : 0, b ? b->looted : 0,
		b ? static_cast<long long>(b->exp_gain) : 0LL, b ? static_cast<long long>(b->jexp_gain) : 0LL,
		b ? static_cast<long long>(static_cast<int64>(sd->status.zeny) - b->zeny0) : 0LL,
		b ? static_cast<long long>(b->idle_ms) : 0LL, b ? b->deaths : 0,
		b ? static_cast<long long>(DIFF_TICK(gettick(), b->started)) : 0LL,
		b ? b->replans : 0, b ? b->stucks : 0,
		b ? b->moc_sold : 0, b ? static_cast<long long>(b->moc_zeny) : 0LL, b ? b->moc_stored : 0, b ? b->moc_restocked : 0, weight_pct(sd),
		b ? b->missing_item : 0, b ? static_cast<long long>(b->ticks_basic) : 0LL, b ? static_cast<long long>(b->ticks_skill) : 0LL,
		md ? md->name : "", sd->x, sd->y);
	return out;
}

void push_status(map_session_data* sd) {
	if (g_menu.find(sd->status.char_id) == g_menu.end())
		return;
	g_menu[sd->status.char_id] = gettick();
	// O status inteiro passa de 255 letras com valores reais e o clif_displaymessage corta o resto (o JSON.parse da
	// janela falhava e o painel parava). Vai em varias linhas, cada uma um objeto {..} com parte dos campos, que a
	// janela junta ao ultimo status (#150). Os valores sao numeros ou textos sem virgula (codigo do estado, mapa).
	const std::string full = status_json(sd);
	const std::string head = "@@event botui {";
	constexpr size_t LIMIT = CHAT_SIZE_MAX - 16;
	std::string line = head;
	size_t from = 1;
	while (from < full.size() - 1) {
		size_t comma = full.find(',', from);
		if (comma == std::string::npos)
			comma = full.size() - 1;
		const std::string field = full.substr(from, comma - from);
		if (line.size() > head.size() && line.size() + 1 + field.size() + 1 > LIMIT) {
			clif_displaymessage(sd->fd, (line + "}").c_str());
			line = head;
		}
		line += (line.size() > head.size() ? "," : "") + field;
		from = comma + 1;
	}
	if (line.size() > head.size())
		clif_displaymessage(sd->fd, (line + "}").c_str());
	// Eficacia contra o alvo numa linha propria (a mensagem corta em 255 letras): {"ef":[[id,%],...]} (#129)
	auto it = g_bots.find(sd->status.char_id);
	const Bot* b = (it != g_bots.end() && it->second.mode != Mode::None) ? &it->second : nullptr;
	std::string ef;
	mob_data* tm = (b != nullptr && b->target != 0) ? map_id2md(b->target) : nullptr;
	if (tm != nullptr)
		for (const SkillSlot& sl : b->skills) {
			const uint16 lv = slot_level(sd, sl);
			if (lv == 0 || !skill_damages(sl.id))
				continue;
			ef += (ef.empty() ? "" : ",") + std::string("[") + std::to_string(sl.id) + "," + std::to_string(skill_eff(sd, sl.id, lv, tm)) + "]";
		}
	if (b != nullptr) {
		const std::string efl = "@@event botui {\"ef\":[" + ef + "]}";
		clif_displaymessage(sd->fd, efl.c_str());
		// #491: diagnostico por habilidade do rodizio: [id, vezes que saiu, motivo mais comum de ficar de fora, segundos desde
		// a ultima vez (-1 = nao saiu)]. Linha propria (8 habilidades cabem nos 255).
		std::string dg;
		const t_tick now = gettick();
		for (const SkillSlot& sl : b->skills) {
			int32 casts = 0, top = -1, ago = -1;
			auto d = b->diag.find(sl.id);
			if (d != b->diag.end()) {
				casts = d->second.casts;
				int32 most = 0;
				for (int32 w = 0; w < WHY_COUNT; ++w)
					if (w != static_cast<int32>(SkillWhy::None) && w != static_cast<int32>(SkillWhy::Casting) && d->second.why[w] > most) {
						most = d->second.why[w];
						top = w;
					}
				if (d->second.last_cast != 0)
					ago = static_cast<int32>(DIFF_TICK(now, d->second.last_cast) / 1000);
			}
			dg += (dg.empty() ? "" : ",") + std::string("[") + std::to_string(sl.id) + "," + std::to_string(casts) + ","
				+ std::to_string(top) + "," + std::to_string(ago) + "]";
		}
		const std::string dgl = "@@event botui {\"dg\":[" + dg + "]}";
		clif_displaymessage(sd->fd, dgl.c_str());
	}
}

/// Resposta de um pedido da janela, em partes que cabem numa linha.
/// #792: pedido da janela para um membro do grupo (`para <cid>`): a resposta vai para a conexão de quem pediu.
int32 g_reply_fd = -1;
struct ResponderEm {
	explicit ResponderEm(int32 fd) { g_reply_fd = fd; }
	~ResponderEm() { g_reply_fd = -1; }
};

void ui_reply(map_session_data* sd, const char* req, const std::string& payload) {
	const int32 fd = g_reply_fd >= 0 ? g_reply_fd : sd->fd;
	constexpr size_t CHUNK = 180;
	const size_t parts = std::max<size_t>(1, (payload.size() + CHUNK - 1) / CHUNK);
	for (size_t i = 0; i < parts; ++i) {
		const std::string line = std::string("@@reply ") + req + " " + std::to_string(i + 1) + "/" + std::to_string(parts)
			+ " " + payload.substr(i * CHUNK, CHUNK);
		clif_displaymessage(fd, line.c_str());
	}
}

/// Tudo que a janela precisa: config, monstros do mapa, status.
// ---------------------------------------------------------------- caça de MVPs (F9b-5)
// #1592/#1593: tres cacas separadas (MVPs, Chefes e Por abates): ver HuntKind. mvp.max = mortes ate desistir (padrao 3). O respawn vem do relogio persistente das
// Caçadas (npc/cacadas_mvp.txt): tabela $@ccm_mob/$@ccm_map$/$@ccm_key$ e $ccm_n_<chave> = quando nasce (unix, s),
// $ccm_x_<chave> = 1 desligado pelo admin.
// #407: a lista aceita chefes (base unica do midgard/chefes.hpp). Chefe nao tem relogio: vivo = nao esta esperando o
// timer do spawn nativo. Entre chefes, vai na ordem em que foram marcados.

struct MvpSpawn { int32 mob = 0; std::string map, key; bool chefe = false; };  // chefe: #407, respawn nativo

std::vector<MvpSpawn> mvp_spawns() {
	std::vector<MvpSpawn> out;
	const int64 mob_ref = add_str("$@ccm_mob"), map_ref = add_str("$@ccm_map$"), key_ref = add_str("$@ccm_key$");
	for (int32 i = 0; i < 512; ++i) {
		const int32 mob = static_cast<int32>(mapreg_readreg(reference_uid(mob_ref, i)));
		if (mob <= 0)
			break;
		const char* mp = mapreg_readregstr(reference_uid(map_ref, i));
		const char* ky = mapreg_readregstr(reference_uid(key_ref, i));
		if (mp == nullptr || ky == nullptr || !*mp || !*ky)
			continue;
		out.push_back({ mob, mp, ky });
	}
	return out;
}

int64 mvp_due(const MvpSpawn& sp) {
	return mapreg_readreg(add_str(("$ccm_n_" + sp.key).c_str()));
}

bool mvp_off(const MvpSpawn& sp) {
	return !sp.chefe && mapreg_readreg(add_str(("$ccm_x_" + sp.key).c_str())) != 0;
}

/// #407: os chefes marcados na fila, um por mapa onde nascem (base unica do midgard/chefes.hpp), na ordem em que foram marcados.
/// #1625: vale qualquer mapa (midgard::mapa_aberto); a trava de teleporte do mapa nao conta.
std::vector<MvpSpawn> chefe_spawns(const std::vector<int32>& want) {
	std::vector<std::pair<size_t, MvpSpawn>> found;
	for (const auto& [key, st] : midgard::chefe_states()) {
		const auto w = std::find(want.begin(), want.end(), static_cast<int32>(key.second));
		if (st.total <= 0 || w == want.end())
			continue;
		map_data* mapdata = map_getmapdata(key.first);
		if (mapdata == nullptr || !midgard::mapa_aberto(key.first))
			continue;
		MvpSpawn sp;
		sp.mob = static_cast<int32>(key.second);
		sp.map = mapdata->name;
		sp.key = "chf_" + std::to_string(sp.mob) + "_" + sp.map;
		sp.chefe = true;
		found.push_back({ static_cast<size_t>(w - want.begin()), sp });
	}
	std::stable_sort(found.begin(), found.end(), [](const auto& a, const auto& b) { return a.first < b.first; });
	std::vector<MvpSpawn> out;
	for (auto& f : found)
		out.push_back(std::move(f.second));
	return out;
}

/// Quando nasce (unix, s): MVP pelo relogio das Cacadas; chefe com algum vivo = agora, senao agora + o timer do spawn nativo.
int64 hunt_due(const MvpSpawn& sp, int64 unix) {
	if (!sp.chefe)
		return mvp_due(sp);
	const midgard::s_chefe_state st = midgard::chefe_state(map_mapname2mapid(sp.map.c_str()), static_cast<uint32>(sp.mob));
	return st.alive() > 0 ? unix : unix + std::max<int64>(st.next, 1);
}

const char* hunt_kind(const MvpSpawn& sp) {
	return sp.chefe ? "Chefe" : "MVP";
}

// ---------------------------------------------------------------- catalogo de classes para a janela (#480)

/// Papeis da habilidade: o que o skill_db diz + as regras do catalogo (autocaca_classes.hpp).
uint32 skill_roles(map_session_data* sd, uint16 id, uint16 lv) {
	uint32 r = 0;
	const int32 kind = skill_kind(id);
	const ClassRule* c = class_rule(id);
	if (kind >= 0 && kind != 3 && skill_damages(id))
		r |= kind == 0 && skill_get_splash(id, lv) <= 0 ? ROLE_TARGET : ROLE_AREA;
	if (support_cat(id) == 0)
		r |= support_self(id) ? ROLE_CBUFF : ROLE_OBUFF;
	if (is_debuff(id))
		r |= ROLE_DEBUFF;
	if (c != nullptr)
		r |= c->roles;
	if (skill_get_requirement(sd, id, lv).zeny > 0)
		r |= ROLE_DANGER;
	return r;
}

/// O que a habilidade pede montado/acompanhado, num codigo curto para a janela (dica "pede falcao").
/// 1 escudo, 2 Peco, 3 falcao, 4 carrinho, 5 dragao, 6 warg, 7 montado no warg, 8 Madogear, 9 elemental, 10 escondido,
/// 11 postura do Star Emperor, 12 montaria (Peco ou dragao).
int32 state_hint(uint16 id) {
	std::shared_ptr<s_skill_db> sk = skill_db.find(id);
	if (sk == nullptr)
		return 0;
	switch (sk->require.state) {
		case ST_SHIELD: return 1;
		case ST_PECO: return 2;
		case ST_FALCON: return 3;
		case ST_CART: return 4;
		case ST_RIDINGDRAGON: return 5;
		case ST_WUG: return 6;
		case ST_RIDINGWUG: return 7;
		case ST_MADO: return 8;
		case ST_ELEMENTALSPIRIT: case ST_ELEMENTALSPIRIT2: return 9;
		case ST_HIDDEN: return 10;
		case ST_SUNSTANCE: case ST_MOONSTANCE: case ST_STARSTANCE: case ST_UNIVERSESTANCE: return 11;
		case ST_RIDING: return 12;
		default: return 0;
	}
}

/// Dicas de cada habilidade aprendida (#480): [id, papeis, AP, montaria, zeny, recurso*100+qtd, depois de, perigosa,
/// gerador, HP minimo, item que gasta]. A janela monta o texto ("pede falcao", "gasta 12 AP", "so depois de Estin").
std::string catalog_json(map_session_data* sd) {
	std::string out;
	for (int32 i = 0; i < MAX_SKILL; ++i) {
		const uint16 id = sd->status.skill[i].id;
		if (id == 0 || sd->status.skill[i].lv == 0)
			continue;
		const uint16 lv = pc_checkskill(sd, id);
		if (lv == 0 || (skill_kind(id) < 0 && support_cat(id) < 0 && class_rule(id) == nullptr))
			continue;
		const s_skill_condition need = skill_get_requirement(sd, id, lv);
		const status_data* st = status_get_status_data(*sd);
		const int32 ap = std::max(0, need.ap) + (need.ap_rate > 0 && st != nullptr ? static_cast<int32>(static_cast<int64>(st->max_ap) * need.ap_rate / 100) : 0);
		const Res res = spend_res(sd, id, lv);
		const ClassRule* c = class_rule(id);
		int32 item = 0;
		for (int32 k = 0; k < MAX_SKILL_ITEM_REQUIRE && item == 0; ++k)
			item = static_cast<int32>(need.itemid[k]);
		const int32 after = c != nullptr && c->after[0] != 0 ? c->after[0]
			: c != nullptr && c->gen != 0 ? -static_cast<int32>(c->gen) : 0;  // negativo: precisa do status que o gerador cria
		char buf[160];
		snprintf(buf, sizeof(buf), "[%d,%u,%d,%d,%d,%d,%d,%d,%d,%d,%d,%d]", id, skill_roles(sd, id, lv), ap, state_hint(id), need.zeny,
			res == Res::None ? 0 : static_cast<int32>(res) * 100 + std::max(1, need.spiritball), after,
			c != nullptr ? static_cast<int32>(c->danger) : 0, c != nullptr ? c->gen : 0, c != nullptr ? c->hp_min : 0, item, skill_get_giveap(id, lv));
		out += (out.empty() ? "" : ",") + std::string(buf);
	}
	return out;
}

/// "Sugerir pela classe" (#480): monta o rodizio e o suporte com o que voce aprendeu e a arma equipada. Nao salva: a janela
/// poe no rascunho e voce confere. Perigosas ficam de fora (voce poe a mao, com o aviso).
// Poder de uma habilidade de dano: o multiplicador da propria formula do rAthena (calculateSkillRatio, o mesmo
// que o battle.cpp usa) vezes os golpes quando eles somam. Calculado contra voce mesmo, so serve para comparar as
// habilidades entre si. 0 = sem formula conhecida.
int64 skill_power(map_session_data* sd, uint16 id, uint16 lv);

int64 pulse_power(map_session_data* sd, uint16 id, uint16 lv, int64 one) {
	for (const Pulso& p : PULSOS) {
		if (p.id != id)
			continue;
		const int32 every = skill_get_unit_interval(id);
		const int64 n = every > 0 ? skill_get_time(id, lv) / every : 0;
		if (n <= 0)
			return one;
		if (p.filha == 0)
			return one * n * p.pct / 100;
		// A skill de chao que so desenha a area nao bate; a Astral Strike bate uma vez na hora, alem dos pulsos.
		return (id == AG_ASTRAL_STRIKE ? one : 0) + skill_power(sd, p.filha, lv) * n * p.pct / 100;
	}
	return one;
}

int64 skill_power(map_session_data* sd, uint16 id, uint16 lv) {
	if (id == KO_KAIHOU)
		return 0;  // a formula dele gasta os amuletos
	std::shared_ptr<s_skill_db> db = skill_db.find(id);
	if (db == nullptr || db->impl == nullptr)
		return 0;
	Damage d{};
	const int32 hits = skill_get_num(id, lv);
	d.div_ = static_cast<int16>(hits);
	int32 ratio = 100;
	db->impl->calculateSkillRatio(&d, sd, sd, lv, ratio, 1);
	return pulse_power(sd, id, lv, static_cast<int64>(std::max(ratio, 0)) * (hits > 1 ? hits : 1));
}

/// #1610: HP dos monstros comuns marcados neste mapa (o que cobre 80% deles; chefe e MVP ficam fora). 0 = mapa sem monstro (cidade).
/// `fit` recebe os mob_id, para saber se uma cura que fere morto-vivo tem em quem sair; `types`, quantos nascem de cada (raca, tamanho).
int64 map_mob_hp(map_session_data* sd, std::vector<int32>* fit, std::map<std::pair<int32, int32>, int64>* types) {
	const struct map_data* mapd = map_getmapdata(sd->m);
	const std::vector<int32> ign = ign_mapa(sd);
	std::vector<std::pair<int64, int32>> hp;   // HP, quantos nascem
	int64 total = 0;
	for (int32 i = 0; mapd != nullptr && i < MAX_MOB_LIST_PER_MAP; ++i) {
		const spawn_data* sp = mapd->moblist[i];
		if (sp == nullptr || sp->id <= 0 || std::find(ign.begin(), ign.end(), sp->id) != ign.end())
			continue;
		const std::shared_ptr<s_mob_db> db = mob_db.find(sp->id);
		if (db == nullptr)
			continue;
		if (fit != nullptr)
			fit->push_back(sp->id);
		if (db->get_bosstype() != BOSSTYPE_NONE)
			continue;
		const int32 n = std::max<int32>(1, sp->num);
		hp.emplace_back(static_cast<int64>(db->status.max_hp), n);
		if (types != nullptr)
			(*types)[{ db->status.race, db->status.size }] += n;
		total += n;
	}
	std::sort(hp.begin(), hp.end());
	int64 seen = 0;
	for (const auto& [v, n] : hp) {
		seen += n;
		if (seen * 10 >= total * 8)
			return v;
	}
	return 0;
}

/// measured (#605, Medidor de DPS): ordena o dano pelo dano real medido por uso contra o tipo do último alvo (raça e tamanho).
/// Skill sem medida suficiente (menos de 5 usos) fica na fórmula, convertida para dano pela razão das que têm as duas.
std::string suggest_json(map_session_data* sd, bool measured) {
	struct C { uint16 id; uint16 lv; int32 kind; uint32 roles; int32 sp; int64 pow; bool kills = false; int32 cost = 0; bool ap = false; };
	std::vector<C> combos, debuffs, single, area, amp, heal;
	std::vector<uint16> risky;
	const bool magic_line = (sd->class_ & MAPID_FIRSTMASK) == MAPID_MAGE;   // #1730: linha do Mage: tudo e magia, a escolha pelo dano vale
	// #1850: linha do Alchemist: tambem escolhe pelo dano, entao a lista leva as de alvo unico e as de area sem condicao de quantidade. Com a Dust
	// Explosion ou a Mayhemic Thorns, as de 3a ficam fora: o Cart Cannon alcanca 11 celulas e prendia o Biolo longe do alvo, sem usar a Dust (3) nem a
	// Explosive Powder (em volta). So com a Explosive Powder, nao: no comeco do Biolo o Cart Cannon ainda rende quase o dobro num bando.
	const bool alch = alchemist_line(sd);
	const bool biolo = alch && (pc_checkskill(sd, BO_DUST_EXPLOSION) > 0 || pc_checkskill(sd, BO_MAYHEMIC_THORNS) > 0);
	bool magic = false;
	for (int32 i = 0; i < MAX_SKILL; ++i) {
		const uint16 id = sd->status.skill[i].id;
		if (id == 0 || sd->status.skill[i].lv == 0 || sd->status.skill[i].flag != SKILL_FLAG_PERMANENT)
			continue;
		const uint16 lv = pc_checkskill(sd, id);
		const int32 kind = skill_kind(id);
		if (lv == 0 || kind < 0 || skill_get_inf2(id, INF2_ISNPC))
			continue;
		const SkillWhy gear = slot_gear(sd, id, lv);
		if (gear == SkillWhy::Gear || gear == SkillWhy::Mount)
			continue;
		const uint32 roles = skill_roles(sd, id, lv);
		const Danger dg = skill_danger(id);
		if (dg != Danger::None || (roles & ROLE_DANGER)) {
			risky.push_back(id);
			continue;
		}
		C c{ id, lv, kind, roles, skill_get_sp(id, lv), skill_power(sd, id, lv) };
		const s_skill_condition need = skill_get_requirement(sd, id, lv);
		c.ap = need.ap > 0 || need.ap_rate > 0;
		const ClassRule* r = class_rule(id);
		if (roles & ROLE_AMP)
			amp.push_back(c);
		else if (roles & ROLE_HEALATK)
			heal.push_back(c);
		else if (r != nullptr && (roles & ROLE_COMBO))
			combos.push_back(c);
		else if (roles & ROLE_DEBUFF)
			debuffs.push_back(c);
		else if (roles & ROLE_TARGET)
			single.push_back(c);
		else if (roles & ROLE_AREA)
			area.push_back(c);
		if ((roles & (ROLE_TARGET | ROLE_AREA)) && skill_get_type(id) == BF_MAGIC)
			magic = true;
	}
	auto by_sp = [](const C& a, const C& b) { return a.sp > b.sp; };
	std::sort(debuffs.begin(), debuffs.end(), by_sp);
	// #1610: monstro que morre num uso nao precisa de mais dano, e sim de mais usos.
	std::vector<int32> fauna;
	std::map<std::pair<int32, int32>, int64> types;
	const int64 mob_hp = map_mob_hp(sd, &fauna, &types);
	std::string med;
	int32 mrace = 0, msize = 0;
	// Contra quem: o tipo mais comum do mapa em que ha medida; senao o do ultimo monstro em que voce bateu. So o ultimo nao servia:
	// ele some quando o servidor reinicia, e a sugestao caia na formula ate o primeiro golpe.
	bool has_type = false;
	if (measured) {
		int64 most = 0;
		for (const auto& [t, n] : types) {
			bool any = false;
			for (const std::vector<C>* v : { &single, &area })
				for (const C& c : *v)
					any = any || midgard::dps_measured(sd->status.char_id, c.id, t.first, t.second) > 0;
			if (any && n > most) {
				most = n;
				mrace = t.first;
				msize = t.second;
				has_type = true;
			}
		}
		has_type = has_type || midgard::dps_last_target(sd->status.char_id, mrace, msize);
	}
	if (has_type) {
		int64 sum_m = 0, sum_f = 0;
		std::unordered_map<uint16, int64> got;
		for (std::vector<C>* v : { &single, &area })
			for (const C& c : *v) {
				int32 uses = 0;
				const int64 m = midgard::dps_measured(sd->status.char_id, c.id, mrace, msize, &uses);
				med += (med.empty() ? "" : ",") + std::string("[") + std::to_string(c.id) + "," + std::to_string(m) + "," + std::to_string(uses) + "]";
				if (m > 0 && c.pow > 0) {
					got[c.id] = m;
					sum_m += m;
					sum_f += c.pow;
				}
			}
		if (!got.empty() && sum_f > 0)
			for (std::vector<C>* v : { &single, &area })
				for (C& c : *v) {
					const auto it = got.find(c.id);
					c.pow = it != got.end() ? it->second : c.pow * sum_m / sum_f;
					// So a medida vale (a formula nao e dano), com folga de 2x: o uso medido pode ter pego mais de um monstro.
					c.kills = it != got.end() && mob_hp > 0 && c.pow >= mob_hp * 2;
					if (c.kills)
						c.cost = skill_busy_ms(sd, c.id, c.lv) * 10 / (10 + std::clamp(skill_get_splash(c.id, c.lv), 0, 5));
				}
	}
	// Dano: ordem pelo poder (formula real), empate pelo SP. Area forte entra no rodizio principal mesmo com 1 monstro
	// (Gale Storm, Arrow Storm...); area fraca fica para 2 ou mais. Habilidade com menos de 1/10 do poder da melhor
	// fica fora (Phantasmic Arrow ao lado de Crescive Bolt).
	std::vector<C> dmg(single);
	dmg.insert(dmg.end(), area.begin(), area.end());
	int64 top_single = 0, top = 0;
	for (const C& c : single)
		top_single = std::max(top_single, c.pow);
	for (const C& c : dmg)
		top = std::max(top, c.pow);
	auto is_area = [](const C& c) { return (c.roles & ROLE_AREA) && !(c.roles & ROLE_TARGET); };
	// Area forte vale 25% a mais na ordem: com poder parecido, a que pega varios vem antes (Gale Storm antes de
	// Crescive Bolt).
	auto rank = [&](const C& c) { return is_area(c) && c.pow * 4 >= top_single * 3 ? c.pow * 5 / 4 : c.pow; };
	const bool one_hit = std::any_of(dmg.begin(), dmg.end(), [](const C& c) { return c.kills; });
	std::stable_sort(dmg.begin(), dmg.end(), [&](const C& a, const C& b) {
		// #1610: primeiro as que matam num uso, da que prende menos tempo (area maior desconta) para a que prende mais.
		if (a.kills != b.kills)
			return a.kills;
		if (a.kills && a.cost != b.cost)
			return a.cost < b.cost;
		const int64 ra = rank(a), rb = rank(b);
		return ra != rb ? ra > rb : a.sp > b.sp;
	});
	// Cura como ataque: High Heal e Heal primeiro (Aspersio, Resurrection e Sanctuary sao mais caras ou gastam gema).
	auto heal_rank = [](uint16 id) { return id == AB_HIGHNESSHEAL ? 0 : id == AL_HEAL ? 1 : 2; };
	std::stable_sort(heal.begin(), heal.end(), [&](const C& a, const C& b) { return heal_rank(a.id) < heal_rank(b.id); });
	// #634 Sky Emperor: so Noon Blast + Midnight Kick, os de mais dano por SP (o Rising Sun/Moon sai sozinho como gerador;
	// Sunset e Dawn pedem dois Rising e rendem menos). Fora: Star Burst (apaga o Twinkling Galaxy e joga fora os pulsos dele),
	// All In The Sky (sem RE_LVL_DMOD: menos que um Noon e gasta 70 AP), Sky Sun/Moon e Star Light Kick (menos dano por SP).
	const bool ske = (sd->class_ & MAPID_FOURTHMASK) == MAPID_SKY_EMPEROR;
	if (ske) {
		combos.erase(std::remove_if(combos.begin(), combos.end(), [](const C& c) { return c.id != SKE_NOON_BLAST && c.id != SKE_MIDNIGHT_KICK; }),
			combos.end());
		std::stable_sort(combos.begin(), combos.end(), [](const C& a, const C& b) { return a.pow > b.pow; });
		// Rising e Galaxy sao geradores; os chutes do Star Emperor pedem postura e rendem bem menos que os de 4a (New Moon Kick
		// ainda deixa invisivel). Gravity Control e debuff do Star Emperor: fora.
		auto not_ske = [](const C& c) {
			switch (c.id) {
				case SKE_NOON_BLAST: case SKE_MIDNIGHT_KICK:
					return false;
				default:
					return true;
			}
		};
		dmg.erase(std::remove_if(dmg.begin(), dmg.end(), not_ske), dmg.end());
		debuffs.clear();
	}
	// A mais forte fica sempre na lista, para chefe e MVP.
	if (one_hit && dmg.size() > 5) {
		const auto strongest = std::max_element(dmg.begin(), dmg.end(), [](const C& a, const C& b) { return a.pow < b.pow; });
		if (strongest - dmg.begin() > 4)
			std::rotate(dmg.begin() + 4, strongest, strongest + 1);
	}
	// #1850: a falta do consumivel nao tira a skill da sugestao (a janela diz o que falta), mas quem ja pode sair fica na frente: as quatro
	// Acidified Zone sem garrafa tiravam a Explosive Powder e a Mayhemic da lista do Biolo.
	if (alch)
		std::stable_partition(dmg.begin(), dmg.end(), [&](const C& c) { return slot_gear(sd, c.id, c.lv) != SkillWhy::Item; });
	std::vector<SkillSlot> sk;
	auto put = [&](const std::vector<C>& v, size_t max, int16 emin) {
		for (size_t k = 0; k < v.size() && k < max && sk.size() < MAX_ATK_SKILLS; ++k) {
			SkillSlot s;
			s.id = v[k].id;
			s.emin = emin;
			sk.push_back(s);
		}
	};
	// #1610: debuff que so cala, cega, confunde ou deixa lento nao ajuda a matar (Lex Divina, Decrease AGI); e com tudo morrendo num uso,
	// nenhum ajuda.
	debuffs.erase(std::remove_if(debuffs.begin(), debuffs.end(), [&](const C& c) {
		const sc_type sc = skill_get_sc(c.id);
		// #1730: a White Imprison protege o alvo de tudo que nao e Ghost. E na linha do Mage nenhum debuff sem dano (Quagmire, Marsh of
		// Abyss) aumenta o dano da magia: so tomava o tempo.
		return one_hit || magic_line || sc == SC_SILENCE || sc == SC_BLIND || sc == SC_CONFUSION || sc == SC_DECREASEAGI || sc == SC_WHITEIMPRISON;
	}), debuffs.end());
	// #1570: combo de uma classe de antes, com menos de 1/10 do poder da melhor, so tomava o turno (chutes do Taekwon no Soul Ascetic).
	if (!ske)
		combos.erase(std::remove_if(combos.begin(), combos.end(), [top](const C& c) { return top > 0 && c.pow * 10 < top; }), combos.end());
	put(combos, 4, -1);
	put(debuffs, 1, -1);
	const size_t first_dmg = sk.size();
	size_t taken = 0, weak_area = 0;
	for (const C& c : dmg) {
		if (sk.size() >= MAX_ATK_SKILLS || taken >= (alch ? 7u : one_hit ? 5u : 4u))
			break;
		if (alch) {
			if (c.pow * (is_area(c) ? 20 : 10) < top || (biolo && c.id < BO_BIONIC_PHARMACY)
				|| (c.id == AM_ACIDTERROR && pc_checkskill(sd, CR_ACIDDEMONSTRATION) > 0))   // a Acid Demonstration faz o mesmo, vinte vezes mais forte
				continue;
			SkillSlot s;
			s.id = c.id;
			sk.push_back(s);
			++taken;
			continue;
		}
		if (top > 0 && c.pow * 10 < top && !c.kills)
			continue;
		const bool strong = c.kills || !is_area(c) || c.pow * 4 >= top_single * 3;  // area com 75% ou mais da melhor de alvo unico
		if (!strong && weak_area >= 1)
			continue;
		SkillSlot s;
		s.id = c.id;
		s.emin = strong ? -1 : 2;  // area fraca: com 2 ou mais te atacando
		sk.push_back(s);
		++taken;
		weak_area += strong ? 0 : 1;
	}
	// #1729: so com magia de recarga longa (as de chao da Arch Mage: 4 a 6 s) o personagem ficava parado entre uma e outra. Sempre ha uma
	// de recarga curta na lista, a mais forte delas.
	auto rapida = [&](uint16 id) { return pc_get_skillcooldown(sd, id, pc_checkskill(sd, id)) <= QUICK_CD_MS; };
	if (!ske && sk.size() > first_dmg && sk.size() < MAX_ATK_SKILLS && std::none_of(sk.begin() + first_dmg, sk.end(), [&](const SkillSlot& s) { return rapida(s.id); })) {
		const C* best = nullptr;
		for (const C& c : dmg)
			if (rapida(c.id) && c.pow > 0 && (best == nullptr || c.pow > best->pow))
				best = &c;
		if (best != nullptr) {
			SkillSlot s;
			s.id = best->id;
			sk.push_back(s);
		}
	}
	// #1745: com a Climax aprendida, a lista precisa de quem da AP; senao ela nunca sai. Entra a que da mais.
	if (pc_checkskill(sd, AG_CLIMAX) > 0) {
		auto gives = [&](uint16 id) { return skill_get_giveap(id, std::max<uint16>(1, pc_checkskill(sd, id))); };
		if (std::none_of(sk.begin() + first_dmg, sk.end(), [&](const SkillSlot& s) { return gives(s.id) > 0; })) {
			SkillSlot s;
			for (const uint16 id : { AG_MYSTERY_ILLUSION, AG_STORM_CANNON, AG_CRIMSON_ARROW, AG_ROCK_DOWN, AG_FROZEN_SLASH })
				if (s.id == 0 && pc_checkskill(sd, id) > 0)
					s.id = id;
			if (s.id != 0) {
				if (sk.size() >= MAX_ATK_SKILLS)
					sk.pop_back();
				sk.push_back(s);
			}
		}
	}
	// #1730: pelo dano, a Comet vale os +50% que deixa no alvo, mesmo com golpe fraco: entra sempre.
	if (magic_line && pc_checkskill(sd, WL_COMET) > 0 && slot_gear(sd, WL_COMET, pc_checkskill(sd, WL_COMET)) == SkillWhy::None && sk.size() < MAX_ATK_SKILLS
		&& std::none_of(sk.begin(), sk.end(), [](const SkillSlot& s) { return s.id == WL_COMET; })) {
		SkillSlot s;
		s.id = WL_COMET;
		sk.push_back(s);
	}
	// #1610: quem gasta AP vem depois de quem nao gasta (as outras e que geram). O Sky Emperor tem a ordem dele (#634).
	if (!ske)
		std::stable_partition(sk.begin() + first_dmg, sk.end(), [&](const SkillSlot& s) {
			return std::none_of(dmg.begin(), dmg.end(), [&](const C& c) { return c.id == s.id && c.ap; });
		});
	if (!one_hit)
		put(amp, 1, -1);
	// Cura como ataque: so com morto-vivo no mapa (cidade: nao da para saber, entra). Demonio nao conta: para ele so ha a Sanctuary,
	// lenta e que gasta gema. Com tudo morrendo num uso, nao faz falta.
	heal.erase(std::remove_if(heal.begin(), heal.end(), [&](const C&) {
		return one_hit || (mob_hp > 0 && std::none_of(fauna.begin(), fauna.end(), [&](int32 id) {
			const std::shared_ptr<s_mob_db> db = mob_db.find(id);
			return db != nullptr && battle_check_undead(db->status.race, db->status.def_ele);
		}));
	}), heal.end());
	put(heal, 1, -1);  // so sai contra morto-vivo
	const int32 w = sd->status.weapon;
	const bool caster_weapon = w == W_STAFF || w == W_2HSTAFF || w == W_BOOK;
	const int32 modo = sk.empty() ? 0 : (magic && caster_weapon ? 2 : 1);

	// Suporte: curas, buffs seus, buffs do grupo, limpezas, invocacao, cancao, ressurreicao, campo no chao.
	const bool party = sd->status.party_id != 0;
	std::vector<std::pair<int32, SupSlot>> sup;  // (ordem, slot)
	// #1610: com o preparo ligado, o NPC (Master Buffer) ja da varios buffs por 30 min: ficam fora da lista os que ele da, pelo efeito
	// (Clementia = Blessing). Lido do script do NPC, entao acompanha o que voce editar nele.
	Bot cfg;
	load_cfg(sd, cfg);
	std::vector<int32> given;
	if (cfg.prep_death == 1 || cfg.prep_start || cfg.prep_keep)
		given = midgard::npcedit_efeitos(cfg.prep_npc.c_str());
	auto npc_gives = [&](int32 sc) { return sc != SC_NONE && std::find(given.begin(), given.end(), sc) != given.end(); };
	const bool magnificat = npc_gives(SC_MAGNIFICAT) || pc_checkskill(sd, PR_MAGNIFICAT) > 0;
	std::vector<std::pair<int32, SupSlot>> cures;  // curas: (preferencia, slot); entram as 3 melhores
	std::vector<SupSlot> cleans;                   // limpezas: so as que tiram algo que as anteriores nao tiram
	// #610: as 4 posturas do Star Emperor se desligam (EndOnStart): so uma no Suporte. Star Emperor: Universe se aprendida
	// (as skills SJ_ a contam como as 3), senao Sun. Sky Emperor: Sun (+5% de ATK; a Universe so da +5 nos atributos e as
	// skills de 4a nao pedem postura), Universe so sem a Sun. Sprint (TK_RUN) fica manual: correr sozinho tira o bot do lugar.
	const uint16 stance = ske ? (pc_checkskill(sd, SJ_SUNSTANCE) > 0 ? SJ_SUNSTANCE : SJ_UNIVERSESTANCE)
		: (pc_checkskill(sd, SJ_UNIVERSESTANCE) > 0 ? SJ_UNIVERSESTANCE : SJ_SUNSTANCE);
	for (int32 i = 0; i < MAX_SKILL; ++i) {
		const uint16 id = sd->status.skill[i].id;
		if (id == 0 || sd->status.skill[i].lv == 0 || sd->status.skill[i].flag != SKILL_FLAG_PERMANENT)
			continue;
		if (id == TK_RUN || ((id == SJ_SUNSTANCE || id == SJ_LUNARSTANCE || id == SJ_STARSTANCE || id == SJ_UNIVERSESTANCE) && id != stance))
			continue;
		// #634: as Lights do Star Emperor nao valem para as skills de 4a: o Sky Emperor nao gasta SP com elas.
		if (ske && (id == SJ_LIGHTOFSUN || id == SJ_LIGHTOFMOON || id == SJ_LIGHTOFSTAR))
			continue;
		const int32 cat = support_cat(id);
		const uint16 lv = cat < 0 ? 0 : pc_checkskill(sd, id);
		if (lv == 0 || skill_get_inf2(id, INF2_ISNPC))
			continue;
		const ClassRule* r = class_rule(id);
		if ((r != nullptr && r->danger != Danger::None) || skill_get_requirement(sd, id, lv).zeny > 0) {
			risky.push_back(id);
			continue;
		}
		if (const SkillWhy gear = slot_gear(sd, id, lv); gear != SkillWhy::None && gear != SkillWhy::Item)
			continue;  // arma ou montaria errada: nao sugere. Falta so o consumivel: entra, e a janela diz o que falta (#1850)
		if (cat != 4 && cat != 5 && buff_trava(skill_get_sc(id)))
			continue;  // #1570: esconder-se ou ficar preso no lugar prende o bot (Hiding, Hide do Doram, Gospel...)
		if (npc_gives(skill_get_sc(id)))
			continue;
		if (id == AB_OFFERTORIUM && magnificat)
			continue;  // um desliga o outro
		if (id == AM_CANNIBALIZE && pc_checkskill(sd, GN_HELLS_PLANT) > 0)
			continue;  // #1850: gasta a mesma Plant Bottle da Hell's Plant, e as plantas quase nao ferem nesse nivel
		if (modo == 2 && id == AB_DUPLELIGHT)
			continue;  // so sai no ataque basico
		// Ruwach e Sight o bot ja usa sozinho quando ha escondido por perto (#1607): na lista, sairiam a cada 10 s. O efeito do Oratio fica
		// no monstro, entao como buff seu nunca pega. O Clearance apaga tambem os buffs bons (Blessing, os do NPC...).
		if (id == AL_RUWACH || id == MG_SIGHT || id == AB_ORATIO || id == AB_CLEARANCE)
			continue;
		if (cat == 4 && skill_get_requirement(sd, id, lv).itemid[0] != 0)
			continue;  // Safety Wall: uma gema por luta; quem quiser poe a mao
		if (!party && ((id == CD_RELIGIO && !magic) || (id == CD_BENEDICTUM && magic)))
			continue;  // sozinho: Religio e para magia, Benedictum para dano fisico
		SupSlot s;
		s.id = id;
		const bool self = support_self(id);
		int32 order = 9;
		switch (cat) {
			case 1: {
				s.dest = !self ? 1 : 0;   // "No grupo" sem grupo vale so para voce, e ja serve quando o grupo chegar
				s.lim = party ? 70 : 60;
				// #1610: 3 curas bastam, a mais forte primeiro (o SP que custa). A que so sai em voce vem depois das que servem ao
				// grupo; a que gasta item ou fica no chao, so se faltar outra.
				const bool item = skill_get_requirement(sd, id, lv).itemid[0] != 0 || feet_family(id) != 0;
				cures.emplace_back((item ? 100000 : 0) + (self ? 10000 : 0) - skill_get_sp(id, lv), s);
				continue;
			}
			case 0: {
				order = self ? 2 : 3;
				s.dest = !self ? 1 : 0;
				// Buff de 100 AP ou mais (Calamity Gale 120): so contra chefe/MVP; o AP quase nunca sobra para usar sempre.
				const s_skill_condition need = skill_get_requirement(sd, id, lv);
				const status_data* st = status_get_status_data(*sd);
				const int32 ap = std::max(0, need.ap)
					+ (need.ap_rate > 0 && st != nullptr ? static_cast<int32>(static_cast<int64>(st->max_ap) * need.ap_rate / 100) : 0);
				// #634: o Enchanting Sky (120 AP) e o centro do Sky Emperor: vale sempre, nao so em chefe.
				// #1745: a Climax (125 AP, 5 min) dobra o dano da Arch Mage: junta AP para ela, contra qualquer alvo.
				s.fill = id == AG_CLIMAX;
				// #1850: o Research Report do Biolo (100 AP) se paga: as proprias habilidades enchem o AP em meio minuto, e ele dura 2 min e meio.
				s.boss = ap >= 100 && id != SKE_ENCHANTING_SKY && id != BO_RESEARCHREPORT && !s.fill;
				break;
			}
			case 2: s.dest = !self ? 1 : 0; cleans.push_back(s); continue;
			case 6: order = 5; break;
			case 5: order = 6; break;
			case 3: order = 1; s.dest = 1; break;   // logo depois das curas; sozinho nao faz nada, com grupo levanta quem cair
			case 4: order = 7; break;
			default: break;
		}
		sup.emplace_back(order, s);
	}
	std::stable_sort(cures.begin(), cures.end(), [](const auto& a, const auto& b) { return a.first < b.first; });
	for (size_t k = 0; k < cures.size() && k < 3; ++k)
		sup.emplace_back(0, cures[k].second);
	// Cinco limpezas enchiam a lista repetindo os mesmos status: entra primeiro a que mais tira, e as outras so se somarem algo.
	std::set<sc_type> cleaned;
	for (size_t n = 0; n < 3; ++n) {
		const SupSlot* best = nullptr;
		size_t most = 0;
		for (const SupSlot& s : cleans) {
			size_t add = 0;
			for (const sc_type sc : skill_cures(s.id))
				add += cleaned.count(sc) == 0 ? 1 : 0;
			if (add > most) {
				most = add;
				best = &s;
			}
		}
		if (best == nullptr)
			break;
		for (const sc_type sc : skill_cures(best->id))
			cleaned.insert(sc);
		sup.emplace_back(4, *best);
	}
	std::stable_sort(sup.begin(), sup.end(), [](const auto& a, const auto& b) { return a.first < b.first; });
	if (sup.size() > MAX_SUP_SKILLS)   // nao cabe tudo: sai primeiro o que esta sem o consumivel
		std::stable_partition(sup.begin(), sup.end(), [&](const auto& p) { return slot_gear(sd, p.second.id, pc_checkskill(sd, p.second.id)) != SkillWhy::Item; });
	std::vector<SupSlot> sups;
	for (const auto& p : sup)
		if (sups.size() < MAX_SUP_SKILLS)
			sups.push_back(p.second);
	// #1850: o que falta na mochila para a lista inteira sair: [habilidade, item, quantos por uso, 0 ataque ou 1 suporte]
	std::string falta;
	auto falta_de = [&](uint16 id, int32 onde) {
		const s_skill_condition need = skill_get_requirement(sd, id, pc_checkskill(sd, id));
		for (int32 k = 0; k < MAX_SKILL_ITEM_REQUIRE; ++k) {
			if (need.itemid[k] == 0)
				continue;
			const int32 idx = pc_search_inventory(sd, need.itemid[k]);
			if (idx < 0 || sd->inventory.u.items_inventory[idx].amount < need.amount[k])
				falta += (falta.empty() ? "[" : ",[") + std::to_string(id) + "," + std::to_string(need.itemid[k]) + "," + std::to_string(need.amount[k]) + "," + std::to_string(onde) + "]";
		}
	};
	for (const SkillSlot& s : sk)
		falta_de(s.id, 0);
	for (const SupSlot& s : sups)
		falta_de(s.id, 1);
	std::sort(risky.begin(), risky.end());
	risky.erase(std::unique(risky.begin(), risky.end()), risky.end());
	std::string rk;
	for (uint16 id : risky)
		rk += (rk.empty() ? "" : ",") + std::to_string(id);
	return "{\"modo\":" + std::to_string(modo) + ",\"dano\":" + (magic_line || alch ? "1" : "0") + ",\"sk\":[" + skills_text(sk, ',', true) + "],\"sup\":[" + sups_text(sups, ',', true)
		+ "],\"falta\":[" + falta + "],\"perig\":[" + rk + "],\"cls\":" + std::to_string(sd->status.class_) + ",\"hp1\":" + std::to_string(one_hit ? mob_hp : 0)
		+ ",\"npc\":" + std::to_string(given.size())
		+ (measured ? ",\"med\":{\"race\":" + std::to_string(mrace) + ",\"size\":" + std::to_string(msize) + ",\"sk\":[" + med + "]}" : std::string()) + "}";
}

std::string state_json(map_session_data* sd) {
	struct map_data* md = map_getmapdata(sd->m);
	const std::vector<int32> ign = ign_mapa(sd);
	// Monstros do mapa: as linhas de spawn + os vivos agora (um evento pode ter posto mais).
	std::vector<int32> ids;
	std::unordered_map<int32, int32> alive;
	if (md != nullptr)
		for (int32 i = 0; i < MAX_MOB_LIST_PER_MAP; ++i) {
			const spawn_data* sp = md->moblist[i];
			if (sp != nullptr && sp->id > 0 && std::find(ids.begin(), ids.end(), sp->id) == ids.end())
				ids.push_back(sp->id);
		}
	MobScan it(sd->m);   // #465: só os monstros deste mapa
	for (block_list* bl = it.first(); it.exists(); bl = it.next()) {
		mob_data* mb = reinterpret_cast<mob_data*>(bl);
		if (mb->m != sd->m || mb->master_id != 0 || mb->special_state.ai)
			continue;
		const bool is_alive = mb->status.hp > 0 && mb->spawn_timer == INVALID_TIMER;
		// Monstro de spawn fixo continua aqui esperando renascer: entra na lista mesmo morto.
		if (!is_alive && mb->spawn == nullptr)
			continue;
		if (is_alive)
			++alive[mb->mob_id];
		if (std::find(ids.begin(), ids.end(), mb->mob_id) == ids.end())
			ids.push_back(mb->mob_id);
	}
	// MVPs que as Caçadas fazem nascer (#88): nao tem linha de spawn e somem ao morrer. Entram com a hora de nascer.
	std::unordered_map<int32, int64> due;
	if (md != nullptr)
		for (const MvpSpawn& sp : mvp_spawns()) {
			if (sp.map != md->name || mvp_off(sp))
				continue;
			if (std::find(ids.begin(), ids.end(), sp.mob) == ids.end())
				ids.push_back(sp.mob);
			const int64 n = mvp_due(sp);
			auto d = due.find(sp.mob);
			if (d == due.end() || n < d->second)
				due[sp.mob] = n;
		}
	const int64 unix_now = static_cast<int64>(time(nullptr));

	std::string mobs;
	for (int32 id : ids) {
		std::shared_ptr<s_mob_db> db = mob_db.find(id);
		if (db == nullptr)
			continue;
		if (!mobs.empty())
			mobs += ',';
		mobs += "[" + std::to_string(id) + "," + std::to_string(alive[id]) + "," + std::to_string(db->lv) + ","
			+ (db->get_bosstype() == BOSSTYPE_MVP ? "1" : "0");
		// 5o campo: segundos ate nascer (-1 = sem relogio, -2 = sorteado entre os do grupo)
		auto d = due.find(id);
		const bool chefe = midgard::is_chefe(*db);
		int64 wait = d != due.end() && alive[id] == 0 ? (d->second >= 2147483647 ? -2 : std::max<int64>(0, d->second - unix_now)) : -1;
		if (wait == -1 && chefe && alive[id] == 0) {  // #388: chefe morto mostra quando renasce (timer do spawn nativo)
			const midgard::s_chefe_state st = midgard::chefe_state(sd->m, static_cast<uint32>(id));
			if (st.dead > 0 && st.next > 0)
				wait = st.next;
		}
		mobs += "," + std::to_string(wait);
		// 6o campo: nome do monstro (#266): monstros novos que a tabela do client nao conhece
		mobs += ",\"";
		for (char c : db->jname.empty() ? db->name : db->jname)
			if (c != '"' && c != '\\' && static_cast<unsigned char>(c) >= 0x20)
				mobs += c;
		// 7o campo: chefe (#388, base unica do midgard/chefes.hpp)
		mobs += std::string("\",") + (chefe ? "1" : "0") + "]";
	}
	// Habilidades de ataque que o personagem tem: [id, nivel, tipo, causa dano, alcance, arma ok]
	// arma ok: 1 sim, 0 pede outra arma/municao, 2 falta o item, 3 pede falcao/montaria/carrinho (#380), 4 nunca no automatico (#486)
	std::string learn;
	for (int32 i = 0; i < MAX_SKILL; ++i) {
		const uint16 id = sd->status.skill[i].id;
		if (id == 0 || sd->status.skill[i].lv == 0)
			continue;
		const int32 kind = skill_kind(id);
		if (kind < 0)
			continue;
		const uint16 lv = pc_checkskill(sd, id);
		if (lv == 0)
			continue;
		const SkillWhy gear = slot_gear(sd, id, lv);
		if (!learn.empty())
			learn += ',';
		learn += "[" + std::to_string(id) + "," + std::to_string(lv) + "," + std::to_string(kind) + ","
			+ (skill_damages(id) ? "1" : "0") + "," + std::to_string(slot_reach(sd, id, lv)) + ","
			+ (skill_danger(id) == Danger::Never ? "4" : gear == SkillWhy::Gear ? "0" : gear == SkillWhy::Item ? "2" : gear == SkillWhy::Mount ? "3" : "1") + "]";
	}
	// Mochila: o que serve para cada coisa da F5 ([id, quantidade]).
	std::string inv_hp, inv_sp, inv_full, inv_vel, inv_cura, inv_exp, inv_buf;
	int32 wings = 0, wing_inf = 0, tokens = 0;
	{
		std::vector<int32> seen;
		auto add = [](std::string& out, int32 id, int32 n) {
			if (!out.empty())
				out += ',';
			out += "[" + std::to_string(id) + "," + std::to_string(n) + "]";
		};
		for (int32 i = 0; i < MAX_INVENTORY; ++i) {
			const item& it = sd->inventory.u.items_inventory[i];
			const item_data* idata = sd->inventory_data[i];
			if (it.nameid == 0 || it.amount <= 0 || idata == nullptr)
				continue;
			bool infinite = false;
			if (is_wing(idata, infinite)) {
				if (infinite) wing_inf = 1;
				else wings += it.amount;
				continue;
			}
			if (named(idata, { "siegfried" })) {
				tokens += it.amount;
				continue;
			}
			const int32 id = static_cast<int32>(it.nameid);
			if (std::find(seen.begin(), seen.end(), id) != seen.end())
				continue;
			seen.push_back(id);
			const int32 n = inv_count(sd, id);
			// [id, quantidade, 1 = o automatico pode beber]
			auto add_pot = [&](std::string& out) {
				out += (out.empty() ? "[" : ",[") + std::to_string(id) + "," + std::to_string(n) + "," + (cons_is(id, autocaca_itens::AUTO) ? "1]" : "0]");
			};
			if (cons_is(id, autocaca_itens::HP)) add_pot(inv_hp);
			if (cons_is(id, autocaca_itens::SP)) add_pot(inv_sp);
			if (full_recovery_item(id)) { add(inv_full, id, n); continue; }
			switch (item_cat(idata)) {
				case Cat::Vel: add(inv_vel, id, n); break;
				case Cat::Cura: add(inv_cura, id, n); break;
				case Cat::Exp: add(inv_exp, id, n); break;
				case Cat::Buf: add(inv_buf, id, n); break;
				default: break;
			}
		}
	}
	auto onlist_json = [&](const char* key) {
		bool on = false;
		std::vector<int32> ids;
		parse_onlist(cfg_str(sd, key), on, ids);
		return std::string("[") + (on ? "1" : "0") + ",[" + join_ids(ids) + "]]";
	};
	Bot tmp;
	parse_pot(cfg_str(sd, "sob.hp"), tmp.pot_hp);
	parse_pot(cfg_str(sd, "sob.sp"), tmp.pot_sp);
	load_cfg(sd, tmp);
	auto pot_json = [](const Bot::Pot& p) {
		return "[" + std::to_string(p.on ? 1 : 0) + "," + std::to_string(p.any ? 1 : 0) + "," + std::to_string(p.pct) + "," + std::to_string(p.item) + "]";
	};
	const std::string f5 = std::string(",\"sob\":{\"hp\":") + pot_json(tmp.pot_hp) + ",\"sp\":" + pot_json(tmp.pot_sp)
		+ ",\"full\":[" + (tmp.full_on ? "1" : "0") + "," + std::to_string(tmp.full_hp) + "," + std::to_string(tmp.full_sp) + "," + std::to_string(tmp.full_item) + "]"
		+ ",\"sit\":[" + std::to_string(tmp.sit_hp) + "," + std::to_string(tmp.sit_sp) + "," + std::to_string(tmp.stand_at) + "]"
		+ ",\"nao\":[" + join_ids(tmp.pot_never) + "],\"token\":" + (tmp.use_token ? "1" : "0") + "}"
		+ ",\"con\":{\"vel\":" + onlist_json("con.vel") + ",\"cura\":" + onlist_json("con.cura") + ",\"exp\":" + onlist_json("con.exp") + ",\"buf\":" + onlist_json("con.buf")
		+ ",\"kafra\":[" + (tmp.buf_kafra ? "1" : "0") + "," + std::to_string(tmp.buf_min) + "]"
		+ ",\"asa\":[" + std::to_string(tmp.asa_mvp) + "," + std::to_string(tmp.asa_dist) + "," + std::to_string(tmp.asa_hp) + ","
		+ std::to_string(tmp.asa_cercado) + "," + std::to_string(tmp.asa_semalvo) + "," + std::to_string(tmp.asa_reserva) + "]}"
		+ ",\"inv\":{\"hp\":[" + inv_hp + "],\"sp\":[" + inv_sp + "],\"full\":[" + inv_full + "],\"vel\":[" + inv_vel + "],\"cura\":[" + inv_cura
		+ "],\"exp\":[" + inv_exp + "],\"buf\":[" + inv_buf + "],\"wing\":[" + std::to_string(wings) + "," + std::to_string(wing_inf) + "],\"token\":"
		+ std::to_string(tokens) + "}";
	// Habilidades de suporte que o personagem tem: [id, nivel, categoria, so em voce, alcance, no chao onde voce esta]
	std::string suplearn;
	for (int32 i = 0; i < MAX_SKILL; ++i) {
		const uint16 id = sd->status.skill[i].id;
		if (id == 0 || sd->status.skill[i].lv == 0)
			continue;
		const int32 cat = support_cat(id);
		const uint16 lv = cat < 0 ? 0 : pc_checkskill(sd, id);
		if (lv == 0)
			continue;
		if (!suplearn.empty())
			suplearn += ',';
		suplearn += "[" + std::to_string(id) + "," + std::to_string(lv) + "," + std::to_string(cat) + ","
			+ (support_self(id) ? "1" : "0") + "," + std::to_string(std::max(1, skill_get_range2(sd, id, lv, true))) + "," + (feet_family(id) != 0 ? "1" : "0") + "]";
	}
	int32 here = 0;
	if (party_data* pp = my_party(sd))
		for (int32 i = 0; i < MAX_PARTY; ++i)
			if (pp->data[i].sd != nullptr && pp->data[i].sd->m == sd->m)
				++here;
	bool i_lead = false;
	if (party_data* pp = my_party(sd))
		for (int32 i = 0; i < MAX_PARTY; ++i)
			if (pp->party.member[i].leader && pp->party.member[i].char_id == sd->status.char_id)
				i_lead = true;
	// Municao na mochila que serve na arma: [id, quantidade, elemento]
	std::string invmun;
	for (int32 i = 0; i < MAX_INVENTORY; ++i) {
		const item& it = sd->inventory.u.items_inventory[i];
		const item_data* idata = sd->inventory_data[i];
		if (it.nameid == 0 || it.amount <= 0 || !ammo_fits(sd, idata))
			continue;
		if (!invmun.empty())
			invmun += ',';
		invmun += "[" + std::to_string(it.nameid) + "," + std::to_string(it.amount) + "," + std::to_string(ammo_element(idata)) + "]";
	}
	Bot cfgb;
	load_cfg(sd, cfgb);
	const std::string f789 = ",\"mun\":{\"on\":" + std::to_string(cfgb.mun_on ? 1 : 0) + ",\"modo\":" + std::to_string(cfgb.mun_mode)
		+ ",\"fixa\":" + std::to_string(cfgb.mun_fixed) + ",\"perm\":[" + join_ids(cfgb.mun_perm) + "],\"pm\":[" + rules_text(cfgb.mun_rule, true)
		+ "],\"arma\":" + std::to_string(sd->status.weapon) + "},\"invmun\":[" + invmun + "]"
		+ ",\"col\":{\"on\":" + std::to_string(cfgb.col_on ? 1 : 0) + ",\"raio\":" + std::to_string(cfgb.col_radius)
		+ ",\"ign\":[" + join_ids(cfgb.col_ign) + "]}"
		+ ",\"moc\":{\"on\":" + std::to_string(cfgb.moc_on ? 1 : 0) + ",\"x\":" + std::to_string(cfgb.moc_x)
		+ ",\"y\":" + std::to_string(cfgb.moc_y) + ",\"acao\":" + std::to_string(cfgb.moc_acao)
		+ ",\"cidade\":" + std::to_string(cfgb.moc_cidade) + ",\"repor\":" + std::to_string(cfgb.moc_repor ? 1 : 0)
		+ ",\"save\":\"" + sd->status.save_point.map + "\",\"peso\":" + std::to_string(weight_pct(sd)) + "}"
		+ ",\"prep\":{\"morte\":" + std::to_string(cfgb.prep_death) + ",\"max\":" + std::to_string(cfgb.prep_max)
		+ ",\"inicio\":" + (cfgb.prep_start ? "1" : "0") + ",\"manter\":" + (cfgb.prep_keep ? "1" : "0")
		+ ",\"min\":" + std::to_string(cfgb.prep_every) + ",\"hp\":" + std::to_string(cfgb.prep_retreat)
		+ ",\"mapa\":\"" + cfgb.prep_map + "\",\"npc\":\"" + cfgb.prep_npc + "\""
		+ ",\"buffs\":" + (prep_buffs_ok(sd, 0) ? "1" : "0") + "}"
		+ ",\"fb\":{\"mapa\":\"" + cfgb.fb_map + "\",\"fila\":" + (cfgb.fb_fila ? "1" : "0") + ",\"morte\":" + (cfgb.fb_morte ? "1" : "0") + "}"
		+ ",\"perfis\":[" + prof_json(sd) + "],\"perfil\":\"" + cfg_str(sd, "cfg.perfil") + "\""
		+ ",\"papel\":\"" + papel_atual(sd) + "\",\"editando\":\"" + (g_editando.empty() ? papel_atual(sd) : g_editando) + "\"";
	const std::string f6 = ",\"sup\":{\"sk\":[" + sups_text(parse_sups(cfg_str(sd, "sup.sk")), ',', true) + "]}"
		+ ",\"suplearn\":[" + suplearn + "]"
		+ ",\"grp\":{\"postura\":" + std::to_string(cfg_int(sd, "grp.postura", 1)) + ",\"seguir\":" + std::to_string(cfg_int(sd, "grp.seguir", 0))
		+ ",\"raio\":" + std::to_string(std::clamp<int64>(cfg_int(sd, "grp.raio", 9), 3, 30)) + ",\"ajuda\":" + std::to_string(cfg_int(sd, "grp.ajuda", 0) != 0 ? 1 : 0)
		+ ",\"luta\":" + std::to_string(cfg_int(sd, "grp.luta", 0) == 1 ? 1 : 0) + ",\"protege\":" + std::to_string(cfg_int(sd, "grp.protege", 0) != 0 ? 1 : 0)
		+ ",\"party\":" + std::to_string(sd->status.party_id ? 1 : 0) + ",\"here\":" + std::to_string(here)
		+ ",\"lead\":" + (i_lead ? "1" : "0") + ",\"hom\":" + (sd->hd != nullptr ? "1" : "0") + "}";
	const bool town = md != nullptr && md->getMapFlag(MF_TOWN);
	Bot cfgb_cls;
	load_cfg(sd, cfgb_cls);
	const auto bot_on = g_bots.find(sd->status.char_id);   // #1626: so estes alvos agora (cacada)
	return std::string("{\"v\":1,\"rev\":") + std::to_string(cfg_int(sd, "cfg.rev", 0))
		+ ",\"town\":" + (town ? "1" : "0")
		+ ",\"cfg\":{\"semdano\":" + std::to_string(cfg_int(sd, "cfg.semdano", 0))
		+ ",\"rota\":" + std::to_string(cfg_int(sd, "cfg.rota", 0))
		+ ",\"mvp\":" + std::to_string(cfg_int(sd, "cfg.mvp", 0))
		+ ",\"mvpprio\":" + std::to_string(cfg_int(sd, "cfg.mvpprio", 0))
		+ ",\"chefeprio\":" + std::to_string(cfg_int(sd, "cfg.chefeprio", 0))
		+ ",\"volta\":" + std::to_string(std::clamp<int64>(cfg_int(sd, "cfg.volta", 2), 0, 60))
		+ ",\"defender\":" + std::to_string(cfg_int(sd, "cfg.defender", 1))
		+ ",\"ign\":[" + join_ids(ign) + "]}"
		+ ",\"mobs\":[" + mobs + "]"
		+ ",\"foco\":[" + (bot_on != g_bots.end() && bot_on->second.mode == Mode::Hunt ? join_ids(bot_on->second.want) : std::string()) + "]"
		+ ",\"atk\":{\"modo\":" + std::to_string(cfg_int(sd, "atk.modo", 0))
		+ ",\"gsp\":" + std::to_string(cfg_int(sd, "atk.gsp", 0))
		+ ",\"ele\":" + std::to_string(cfg_int(sd, "atk.ele", 50))
		+ ",\"dano\":" + std::to_string(cfg_int(sd, "atk.dano", 0))
		+ ",\"sk\":[" + skills_text(saved_skills(sd), ',', true) + "]}"
		+ ",\"learn\":[" + learn + "]"
		+ ",\"cat\":[" + catalog_json(sd) + "]"
		+ ",\"cls\":{\"id\":" + std::to_string(sd->status.class_) + ",\"nome\":\"" + job_name(sd->status.class_) + "\",\"sug\":"
		+ std::to_string(cfg_int(sd, "cls.sug", 0)) + ",\"zeny\":" + std::to_string(cfgb_cls.zeny_limit) + ",\"endow\":"
		+ (cfgb_cls.endow_on ? "1" : "0") + ",\"conv\":" + (cfgb_cls.endow_conv ? "1" : "0") + ",\"hide\":" + (cfgb_cls.hide_on ? "1" : "0")
		+ ",\"hom\":" + (cfgb_cls.hom_on ? "1" : "0") + ",\"temhom\":" + (sd->hd != nullptr ? "1" : "0")
		+ ",\"hate\":" + (cfgb_cls.hate_on ? "1" : "0") + ",\"feel\":" + (cfgb_cls.feel_on ? "1" : "0") + ",\"sg\":" + (pc_checkskill(sd, SG_HATE) > 0 ? "1" : "0") + "}"
		+ f5
		+ f6
		+ f789
		+ ",\"st\":" + status_json(sd) + "}";
}

/// Valida tudo antes de gravar qualquer coisa. Formato: semdano=0;rota=1;ign=1002,1063
bool ui_set(map_session_data* sd, const char* body, std::string& problem) {
	int32 semdano = -1, rota = -1, modo = -1, gsp = -1, ele = -1, dano = -1, token = -1;
	std::string ign, sk;
	bool has_ign = false, has_sk = false;
	std::vector<std::pair<std::string, std::string>> f5;  // chave do mod store -> valor ja validado
	auto nums = [](const std::string& v, std::vector<int32>& out) {
		out.clear();
		size_t i = 0;
		while (i <= v.size()) {
			size_t j = v.find(':', i);
			if (j == std::string::npos)
				j = v.size();
			const std::string part = v.substr(i, j - i);
			if (part.empty())
				return false;
			for (char ch : part)
				if (!ISDIGIT(ch))
					return false;
			out.push_back(atoi(part.c_str()));
			i = j + 1;
		}
		return true;
	};
	auto item_list = [&](const std::string& v, std::string& out_ids, std::string& why) {
		for (char ch : v)
			if (!ISDIGIT(ch) && ch != ',') {
				why = "lista de itens invalida";
				return false;
			}
		const std::vector<int32> ids = parse_ids(v);
		if (ids.size() > MAX_ITEM_LIST) {
			why = "itens demais na lista";
			return false;
		}
		for (int32 id : ids)
			if (!item_db.exists(static_cast<t_itemid>(id))) {
				why = "item " + std::to_string(id) + " nao existe";
				return false;
			}
		out_ids = join_ids(ids);
		return true;
	};
	std::string text = body ? body : "";
	size_t i = 0;
	while (i < text.size()) {
		size_t j = text.find(';', i);
		if (j == std::string::npos)
			j = text.size();
		const std::string kv = text.substr(i, j - i);
		i = j + 1;
		if (kv.empty())
			continue;
		const size_t eq = kv.find('=');
		if (eq == std::string::npos) {
			problem = "campo sem valor: " + kv;
			return false;
		}
		const std::string k = kv.substr(0, eq), v = kv.substr(eq + 1);
		if (k == "zeny") {  // #486: zeny por hora que as habilidades podem gastar (0 = sem limite)
			std::vector<int32> v1;
			if (!nums(v, v1) || v1.size() != 1 || v1[0] > 10000000) {
				problem = "limite de zeny por hora de 0 a 10.000.000";
				return false;
			}
			f5.emplace_back("#cls.zeny", v);
		} else if (k == "endow") {  // #485: on:conversores
			std::vector<int32> v2;
			if (!nums(v, v2) || v2.size() != 2 || v2[0] > 1 || v2[1] > 1) {
				problem = "encanto da arma invalido";
				return false;
			}
			f5.emplace_back("cls.endow", v);
		} else if (k == "hide" || k == "hom" || k == "hate" || k == "feel" || k == "sugcls") {  // #489, #488, #612, #480
			std::vector<int32> v1;
			if (!nums(v, v1) || v1.size() != 1 || (k != "sugcls" && v1[0] > 1) || v1[0] > 99999) {
				problem = k + " invalido";
				return false;
			}
			f5.emplace_back(k == "sugcls" ? "#cls.sug" : "#cls." + k, v);
		} else if (k == "mvp" || k == "mvpprio" || k == "chefeprio" || k == "defender") {
			if (v != "0" && v != "1") {
				problem = k + " tem que ser 0 ou 1";
				return false;
			}
			f5.emplace_back("#cfg." + k, v);
		} else if (k == "volta") {
			int32 n = -1;
			if (v.empty() || v.size() > 2 || !std::all_of(v.begin(), v.end(), [](char ch) { return ISDIGIT(ch) != 0; })
				|| (n = atoi(v.c_str())) > 60) {
				problem = "volta tem que ser de 0 a 60 segundos";
				return false;
			}
			f5.emplace_back("#cfg.volta", std::to_string(n));
		} else if (k == "semdano" || k == "rota") {
			if (v != "0" && v != "1") {
				problem = k + " tem que ser 0 ou 1";
				return false;
			}
			(k == "semdano" ? semdano : rota) = v == "1";
		} else if (k == "hp" || k == "sp") {
			std::vector<int32> v4;
			if (!nums(v, v4) || v4.size() != 4 || v4[0] > 1 || v4[1] > 1 || v4[2] < 1 || v4[2] > 99
				|| full_recovery_item(v4[3]) || (v4[3] > 0 && !item_db.exists(static_cast<t_itemid>(v4[3])))) {
				problem = "pocao de " + std::string(k == "hp" ? "HP" : "SP") + " invalida";
				return false;
			}
			f5.emplace_back(k == "hp" ? "sob.hp" : "sob.sp", v);
		} else if (k == "full") {
			std::vector<int32> v4;
			if (!nums(v, v4) || v4.size() != 4 || v4[0] > 1 || v4[1] > 99 || v4[2] > 99
				|| (v4[0] && v4[1] == 0 && v4[2] == 0) || !full_recovery_item(v4[3])) {
				problem = "recuperacao total invalida";
				return false;
			}
			f5.emplace_back("sob.full", v);
		} else if (k == "sit") {
			std::vector<int32> v3;
			if (!nums(v, v3) || v3.size() != 3 || v3[0] > 99 || v3[1] > 99 || v3[2] < 2 || v3[2] > 100) {
				problem = "descanso invalido";
				return false;
			}
			if ((v3[0] > 0 && v3[2] <= v3[0]) || (v3[1] > 0 && v3[2] <= v3[1])) {
				problem = "levantar tem que ser maior que o limiar de sentar";
				return false;
			}
			f5.emplace_back("sob.sit", v);
		} else if (k == "token") {
			if (v != "0" && v != "1") {
				problem = "token tem que ser 0 ou 1";
				return false;
			}
			token = v == "1";
		} else if (k == "vel" || k == "cura" || k == "exp" || k == "buf") {
			const size_t colon = v.find(':');
			const std::string on = v.substr(0, colon);
			if (on != "0" && on != "1") {
				problem = "chave de " + k + " invalida";
				return false;
			}
			std::string ids;
			if (!item_list(colon == std::string::npos ? "" : v.substr(colon + 1), ids, problem))
				return false;
			f5.emplace_back("con." + k, on + ":" + ids);
		} else if (k == "kafra") {
			std::vector<int32> v2;
			if (!nums(v, v2) || v2.size() != 2 || v2[0] > 1 || v2[1] < 1 || v2[1] > 50) {
				problem = "repor da Kafra: de 1 a 50 por vez";
				return false;
			}
			f5.emplace_back("con.kafra", v);
		} else if (k == "asa") {
			std::vector<int32> v6;
			if (!nums(v, v6) || v6.size() != 6 || v6[0] > 1 || v6[1] < 14 || v6[1] > 400 || v6[2] > 80
				|| (v6[2] > 0 && v6[2] < 5) || v6[3] > 10 || v6[3] == 1 || v6[4] > 120 || (v6[4] > 0 && v6[4] < 3) || v6[5] > 99) {
				problem = "Asa de Mosca: valores fora da faixa";
				return false;
			}
			f5.emplace_back("con.asa", v);
		} else if (k == "mun") {
			std::vector<int32> v3;
			if (!nums(v, v3) || v3.size() != 3 || v3[0] > 1 || v3[1] > 1 || (v3[2] > 0 && !item_db.exists(static_cast<t_itemid>(v3[2])))) {
				problem = "municao invalida";
				return false;
			}
			f5.emplace_back("mun.cfg", v);
		} else if (k == "perm" || k == "cign" || k == "nao") {
			std::string ids;
			if (!item_list(v, ids, problem))
				return false;
			f5.emplace_back(k == "perm" ? "mun.perm" : k == "nao" ? "sob.nao" : "col.ign", ids);
		} else if (k == "pm") {
			for (char ch : v)
				if (!ISDIGIT(ch) && ch != ',' && ch != '-') {
					problem = "regra por monstro invalida";
					return false;
				}
			const auto rules = parse_rules(v);
			for (const auto& kv : rules)
				if (mob_db.find(kv.first) == nullptr || !item_db.exists(static_cast<t_itemid>(kv.second))) {
					problem = "regra por monstro com monstro ou item que nao existe";
					return false;
				}
			f5.emplace_back("mun.pm", rules_text(rules, false));
		} else if (k == "col") {
			std::vector<int32> v2;
			if (!nums(v, v2) || v2.size() != 2 || v2[0] > 1 || v2[1] < 1 || v2[1] > 20) {
				problem = "coleta: raio de 1 a 20";
				return false;
			}
			f5.emplace_back("col.cfg", v);
		} else if (k == "moc") {
			std::vector<int32> v6;
			if (!nums(v, v6) || v6.size() != 6 || v6[0] > 1 || v6[1] < 30 || v6[1] > 95 || v6[2] < v6[1] || v6[2] > 99
				|| v6[3] > 1 || v6[4] > 38 || v6[5] > 1) {
				problem = "mochila: vender/guardar de 30 a 95%, desistir entre esse valor e 99%";
				return false;
			}
			f5.emplace_back("moc.cfg", v);
		} else if (k == "prep") {
			std::vector<int32> v6;
			if (!nums(v, v6) || v6.size() != 6 || v6[0] > 1 || v6[1] < 1 || v6[1] > 50 || v6[2] > 1 || v6[3] > 1 || v6[4] > 600 || v6[5] > 90) {
				problem = "preparo: valores fora da faixa";
				return false;
			}
			f5.emplace_back("prep.cfg", v);
		} else if (k == "pmapa") {
			if (v.empty() || v.size() > 15 || map_mapname2mapid(v.c_str()) < 0) {
				problem = "mapa de preparo \"" + v + "\" nao existe";
				return false;
			}
			f5.emplace_back("prep.map", v);
		} else if (k == "pnpc") {
			if (v.empty() || v.size() > 50 || midgard::npcedit_acha(v.c_str()) == nullptr) {
				problem = "NPC de preparo \"" + v + "\" nao existe (use o nome que aparece no jogo, ex. Master Buffer)";
				return false;
			}
			f5.emplace_back("prep.npc", v);
		} else if (k == "fb") {
			std::vector<int32> v2;
			if (!nums(v, v2) || v2.size() != 2 || v2[0] > 1 || v2[1] > 1) {
				problem = "fallback: opcoes invalidas";
				return false;
			}
			f5.emplace_back("fb.cfg", v);
		} else if (k == "fbmapa") {
			if (!v.empty()) {
				const int16 fm = v.size() <= 15 ? map_mapname2mapid(v.c_str()) : -1;
				struct map_data* fmd = fm >= 0 ? map_getmapdata(fm) : nullptr;
				if (fmd == nullptr) {
					problem = "mapa de fallback \"" + v + "\" nao existe";
					return false;
				}
				if (fmd->getMapFlag(MF_TOWN)) {
					problem = "mapa de fallback \"" + v + "\" e uma cidade (o bot nao caca em cidade)";
					return false;
				}
			}
			f5.emplace_back("fb.map", v);
		} else if (k == "sup") {
			for (char ch : v)
				if (!ISDIGIT(ch) && ch != ':' && ch != '|') {
					problem = "lista de suporte invalida";
					return false;
				}
			const std::vector<SupSlot> list = parse_sups(v);
			if (std::count(v.begin(), v.end(), '|') + (v.empty() ? 0 : 1) > static_cast<int64>(MAX_SUP_SKILLS)) {
				problem = "no maximo " + std::to_string(MAX_SUP_SKILLS) + " habilidades de suporte";
				return false;
			}
			for (const SupSlot& sl : list) {
				if (support_cat(sl.id) < 0) {
					problem = "habilidade " + std::to_string(sl.id) + " nao e de suporte";
					return false;
				}
				if (pc_checkskill(sd, sl.id) == 0) {
					problem = "voce nao tem a habilidade " + std::to_string(sl.id);
					return false;
				}
				if (sl.lv > skill_get_max(sl.id) || (support_self(sl.id) && sl.dest != 0)) {
					problem = "nivel ou destino invalido na habilidade " + std::to_string(sl.id);
					return false;
				}
			}
			f5.emplace_back("sup.sk", sups_text(list, '|', false));
		} else if (k == "postura") {
			if (v.size() != 1 || v[0] < '0' || v[0] > '4') {
				problem = "postura invalida";
				return false;
			}
			f5.emplace_back("#grp.postura", v);
		} else if (k == "seguir") {
			if (v != "0" && v != "1") {
				problem = "seguir tem que ser 0 ou 1";
				return false;
			}
			f5.emplace_back("#grp.seguir", v);
		} else if (k == "raio") {   // #871
			const int32 r = atoi(v.c_str());
			if (v.empty() || v.size() > 2 || r < 3 || r > 30) {
				problem = "distancia do Seguir tem que ser de 3 a 30";
				return false;
			}
			f5.emplace_back("#grp.raio", std::to_string(r));
		} else if (k == "ajuda") {   // #871
			if (v != "0" && v != "1") {
				problem = "ajudar no alvo tem que ser 0 ou 1";
				return false;
			}
			f5.emplace_back("#grp.ajuda", v);
		} else if (k == "luta") {   // #872
			if (v != "0" && v != "1") {
				problem = "jeito de lutar no Seguir tem que ser 0 ou 1";
				return false;
			}
			f5.emplace_back("#grp.luta", v);
		} else if (k == "protege") {   // #872
			if (v != "0" && v != "1") {
				problem = "proteger o grupo tem que ser 0 ou 1";
				return false;
			}
			f5.emplace_back("#grp.protege", v);
		} else if (k == "modo") {
			if (v != "0" && v != "1" && v != "2") {
				problem = "modo de ataque invalido";
				return false;
			}
			modo = atoi(v.c_str());
		} else if (k == "dano") {   // #1730
			if (v != "0" && v != "1") {
				problem = "escolher pelo dano tem que ser 0 ou 1";
				return false;
			}
			dano = atoi(v.c_str());
		} else if (k == "ele") {
			for (char c : v)
				if (!ISDIGIT(c)) {
					problem = "limite do elemento tem que ser um numero";
					return false;
				}
			ele = atoi(v.c_str());
			if (v.empty() || ele < 0 || ele > 100) {
				problem = "limite do elemento vai de 0 a 100%";
				return false;
			}
		} else if (k == "gsp") {
			for (char c : v)
				if (!ISDIGIT(c)) {
					problem = "guardar SP tem que ser um numero";
					return false;
				}
			gsp = atoi(v.c_str());
			if (v.empty() || gsp < 0 || gsp > 95) {
				problem = "guardar SP vai de 0 a 95%";
				return false;
			}
		} else if (k == "sk") {
			has_sk = true;
			for (char c : v)
				if (!ISDIGIT(c) && c != ':' && c != '|' && c != '-') {
					problem = "lista de habilidades invalida";
					return false;
				}
			const std::vector<SkillSlot> list = parse_skills(v);
			if (std::count(v.begin(), v.end(), '|') + (v.empty() ? 0 : 1) > static_cast<int64>(MAX_ATK_SKILLS)) {
				problem = "no maximo " + std::to_string(MAX_ATK_SKILLS) + " habilidades";
				return false;
			}
			for (const SkillSlot& sl : list) {
				if (skill_kind(sl.id) < 0) {
					problem = "habilidade " + std::to_string(sl.id) + " nao e de ataque";
					return false;
				}
				if (skill_danger(sl.id) == Danger::Never) {
					problem = "o bot nunca usa a habilidade " + std::to_string(sl.id) + " sozinho (teleporta, se mata ou tira voce do lugar)";
					return false;
				}
				if (pc_checkskill(sd, sl.id) == 0) {
					problem = "voce nao tem a habilidade " + std::to_string(sl.id);
					return false;
				}
				if (sl.lv > skill_get_max(sl.id) || sl.hpmin < -1 || sl.hpmin > 100 || sl.hpmax < -1 || sl.hpmax > 100
					|| sl.emin < -1 || sl.emin > 30 || sl.emax < -1 || sl.emax > 30
					|| (sl.hpmin >= 0 && sl.hpmax >= 0 && sl.hpmin > sl.hpmax)
					|| (sl.emin >= 0 && sl.emax >= 0 && sl.emin > sl.emax)) {
					problem = "condicoes invalidas na habilidade " + std::to_string(sl.id);
					return false;
				}
				for (const SkillSlot& o : list)
					if (&o != &sl && o.id == sl.id) {
						problem = "habilidade repetida na lista";
						return false;
					}
			}
			sk = skills_text(list, '|', false);
		} else if (k == "ign") {
			has_ign = true;
			for (char c : v)
				if (!ISDIGIT(c) && c != ',') {
					problem = "lista de monstros invalida";
					return false;
				}
			const std::vector<int32> ids = parse_ids(v);
			for (int32 id : ids)
				if (mob_db.find(id) == nullptr) {
					problem = "monstro " + std::to_string(id) + " nao existe";
					return false;
				}
			if (ids.size() >= static_cast<size_t>(MAX_IGNORE)) {
				problem = "monstros demais na lista";
				return false;
			}
			ign = join_ids(ids);
		} else {
			problem = "campo desconhecido: " + k;
			return false;
		}
	}
	if (semdano >= 0)
		cfg_put_int(sd, "cfg.semdano", semdano);
	if (rota >= 0)
		cfg_put_int(sd, "cfg.rota", rota);
	if (has_ign && ign != join_ids(ign_mapa(sd))) {
		cfg_put_str(sd, map_key(sd->m), ign);
		if (auto at = g_bots.find(sd->status.char_id); at != g_bots.end() && at->second.mode == Mode::Hunt && !mvph_active(sd->status.char_id)) {
			at->second.want.clear();   // #1626: voce escolheu a lista agora: ela passa na frente do "so o alvo" da cacada
			at->second.foco = {};
		}
	}
	for (const auto& kv : f5) {
		if (kv.first[0] == '#')
			cfg_put_int(sd, kv.first.substr(1), atoi(kv.second.c_str()));
		else
			cfg_put_str(sd, kv.first, kv.second);
	}
	if (token >= 0)
		cfg_put_int(sd, "sob.token", token);
	if (modo >= 0)
		cfg_put_int(sd, "atk.modo", modo);
	if (gsp >= 0)
		cfg_put_int(sd, "atk.gsp", gsp);
	if (ele >= 0)
		cfg_put_int(sd, "atk.ele", ele);
	if (dano >= 0)
		cfg_put_int(sd, "atk.dano", dano);
	if (has_sk)
		cfg_put_str(sd, "atk.sk", sk);
	cfg_put_int(sd, "cfg.rev", cfg_int(sd, "cfg.rev", 0) + 1);
	cfg_put_str(sd, "cfg.perfil", "");  // mudou: nao e mais exatamente o perfil carregado
	// O bot ligado passa a usar na hora.
	auto it = g_bots.find(sd->status.char_id);
	if (it != g_bots.end() && it->second.mode != Mode::None)
		load_cfg(sd, it->second);
	else
		g_show[sd->status.char_id] = cfg_int(sd, "cfg.rota", 0) != 0;
	return true;
}

// ---------------------------------------------------------------- comandos

bool refuse_town(map_session_data* sd);

void cmd_ping(map_session_data* sd) {
	const NavGrid* g = nav_grid(sd->m);
	struct map_data* md = map_getmapdata(sd->m);
	say(sd, "[Auto Caca] pong v%s | tick %lld | %s (%d,%d) | mapa %dx%d, %d celulas andaveis, %d regioes",
		AUTOCACA_VERSION, static_cast<long long>(gettick()), md ? md->name : "?", sd->x, sd->y,
		g ? g->xs : 0, g ? g->ys : 0, g ? g->walkable : 0, g ? g->regions : 0);
}

void cmd_mapa(map_session_data* sd) {
	const NavGrid* g = nav_grid(sd->m);
	struct map_data* md = map_getmapdata(sd->m);
	if (g == nullptr || md == nullptr) {
		say(sd, "[Auto Caca] mapa sem grade");
		return;
	}
	int32 npc = 0, spawns = 0;
	for (uint8_t v : g->npc)
		npc += v;
	for (int32 i = 0; i < MAX_MOB_LIST_PER_MAP; ++i)
		if (md->moblist[i] != nullptr)
			++spawns;
	say(sd, "[Auto Caca] %s %dx%d: %d andaveis, %d regioes, %d celulas de warp/toque, %d linhas de spawn. Voce esta na regiao %d.",
		md->name, g->xs, g->ys, g->walkable, g->regions, npc, spawns, g->region_at(sd->x, sd->y));
}

void cmd_ir(map_session_data* sd, int32 x, int32 y) {
	const NavGrid* g = nav_grid(sd->m);
	if (g == nullptr) {
		say(sd, "[Auto Caca] mapa sem grade");
		return;
	}
	if (!g->inside(x, y)) {
		say(sd, "[Auto Caca] (%d,%d) fica fora do mapa (%dx%d)", x, y, g->xs, g->ys);
		return;
	}
	Cell here{ sd->x, sd->y };
	int32 reg = g->region_at(here.x, here.y);
	if (reg < 0 && nav_nearest_walkable(*g, here.x, here.y, -1, 3, here))
		reg = g->region_at(here.x, here.y);
	Cell to;
	if (!nav_nearest_walkable(*g, x, y, reg, 6, to)) {
		if (nav_nearest_walkable(*g, x, y, -1, 6, to))
			say(sd, "[Auto Caca] (%d,%d) fica numa parte do mapa sem caminho a pe daqui (regiao %d, voce esta na %d)",
				x, y, g->region_at(to.x, to.y), reg);
		else
			say(sd, "[Auto Caca] nao ha celula andavel perto de (%d,%d)", x, y);
		return;
	}
	Bot& b = start(sd, Mode::Goto);
	b.goal = to;
	if (!plan(sd, b, *g)) {
		stop(sd, b, "sem caminho ate o destino");
		return;
	}
	say(sd, "[Auto Caca] indo para (%d,%d): rota de %d celulas em %d trechos, calculada em %.1f ms",
		to.x, to.y, b.route_cells, static_cast<int32>(b.wps.size()), b.plan_us_last / 1000.0);
}

void cmd_explorar(map_session_data* sd, const char* list) {
	const NavGrid* g = nav_grid(sd->m);
	if (g == nullptr) {
		say(sd, "[Auto Caca] mapa sem grade");
		return;
	}
	if (refuse_town(sd))
		return;
	Bot& b = start(sd, Mode::Explore);
	explore_init(b, *g);
	if (list != nullptr && *list) {
		char buf[256];
		safestrncpy(buf, list, sizeof(buf));
		for (char* tok = strtok(buf, ", "); tok != nullptr; tok = strtok(nullptr, ", ")) {
			const int32 id = atoi(tok);
			if (id > 0)
				b.want.push_back(id);
		}
	}
	int32 spawn = 0;
	for (uint8_t v : b.spawn_bucket)
		spawn += v;
	say(sd, "[Auto Caca] explorando: vai ate os monstros vivos %s (sem MVP); sem nenhum, %d quadrados (%d com spawn). @bot parar para parar.",
		b.want.empty() ? "do mapa" : "da lista", b.nbx * b.nby, spawn);
}

bool refuse_town(map_session_data* sd) {
	struct map_data* md = map_getmapdata(sd->m);
	if (md != nullptr && md->getMapFlag(MF_TOWN)) {
		say(sd, "[Auto Caca] esta cidade nao aceita o bot. Va para um mapa de caca.");
		return true;
	}
	return false;
}

void parse_list(Bot& b, const char* list) {
	if (list == nullptr || !*list)
		return;
	char buf[256];
	safestrncpy(buf, list, sizeof(buf));
	for (char* tok = strtok(buf, ", "); tok != nullptr; tok = strtok(nullptr, ", ")) {
		const int32 id = atoi(tok);
		if (id > 0)
			b.want.push_back(id);
	}
}

void cmd_cacar(map_session_data* sd, const char* list) {
	const NavGrid* g = nav_grid(sd->m);
	if (g == nullptr) {
		say(sd, "[Auto Caca] mapa sem grade");
		return;
	}
	if (refuse_town(sd))
		return;
	if (sd->fd == 0)
		papel_usar(sd, "membro");   // #1586: caca de MVPs de um membro em missao
	Bot& b = start(sd, Mode::Hunt);
	b.grupo = sd->fd == 0;
	load_cfg(sd, b);
	explore_init(b, *g);
	parse_list(b, list);
	push_status(sd);
	resumo_notify(sd);   // Resumo da Caça (#662): o widget abre/atualiza na hora
	say(sd, "[Auto Caca] cacando %s (nunca MVP; quem te ataca vem primeiro). Mexer no personagem pausa o bot por 3 s. @bot parar para parar.",
		b.want.empty() ? "todos os monstros do mapa" : "os monstros da lista");
}

/// "Ir caçar" das Caçadas com o bot (F9b-1): o pedido fica guardado ate o personagem chegar no mapa.
struct Pending {
	std::string map;            // nome do mapa de destino
	int32 mode = 1;             // 1 automatico (marca os alvos), 2 so os alvos (desmarca o resto), 0 nao mexe (fallback), 3 so os alvos sem gravar (#1593)
	int32 slot = -1;            // espaço da caçada ativa (-1 = do quadro, ainda nao aceita)
	std::vector<int32> mobs;    // monstros da caçada (vazio = qualquer monstro do mapa)
	bool fila = false;          // veio da fila de caçadas (F9b-3)
	t_tick until = 0;
	t_tick arrived = 0;
};
std::unordered_map<int32, Pending> g_pending;  // char_id -> pedido

void apply_pending(map_session_data* sd, const Pending& p) {
	if (p.mode == 3) {   // MVPs por abates: a lista do mapa fica como voce deixou; o mvph_step troca os alvos conforme a contagem anda
		cmd_cacar(sd, nullptr);
		auto ab = g_bots.find(sd->status.char_id);
		if (ab != g_bots.end() && ab->second.mode == Mode::Hunt) {
			ab->second.want = p.mobs;
			ab->second.hunt_mvp = ab->second.mvp_first = true;
			ab->second.foco.mvp = 2;
		}
		return;
	}
	if (p.mode == 0) {
		cmd_cacar(sd, nullptr);
		auto fb = g_bots.find(sd->status.char_id);
		if (fb != g_bots.end() && fb->second.mode == Mode::Hunt)
			fb->second.in_fallback = true;
		say(sd, "[Auto Caca] mapa de fallback: cacando com a lista salva deste mapa.");
		return;
	}
	// #1626: os alvos valem so enquanto o bot estiver ligado; a lista do mapa e o "Cacar MVPs" salvos ficam como voce deixou.
	cmd_cacar(sd, nullptr);
	auto it = g_bots.find(sd->status.char_id);
	if (it != g_bots.end() && it->second.mode == Mode::Hunt) {
		if (p.mode == 2) {
			it->second.want = p.mobs;
			it->second.foco.todos = p.mobs.empty();
		} else
			it->second.foco.extra = p.mobs;
		for (int32 id : p.mobs)
			if (const std::shared_ptr<s_mob_db> db = mob_db.find(id); db != nullptr && db->get_bosstype() == BOSSTYPE_MVP)
				it->second.foco.mvp = 1;
		load_cfg(sd, it->second);
		it->second.cc_slot = p.slot;
		it->second.cc_fila = p.fila;
		say(sd, "[Auto Caca] cacada: %s%s.", p.mode == 2 ? "so os alvos dela (a lista do mapa nao muda)" : "os alvos dela e os marcados do mapa",
			p.slot >= 0 ? "; o bot para quando ela completar" : " (aceite a cacada para o bot parar ao completar)");
	}
}

// ---------------------------------------------------------------- preparo (F9b-2)

/// Os buffs do NPC estao ativos (e duram mais que `min_ms`)? Marcadores: Blessing e Agi Up (o Master Buffer da os dois).
bool prep_buffs_ok(map_session_data* sd, t_tick min_ms) {
	const t_tick now = gettick();
	for (sc_type type : { SC_BLESSING, SC_INCREASEAGI }) {
		const status_change_entry* sce = sd->sc.getSCE(type);
		if (sce == nullptr)
			return false;
		if (min_ms > 0 && sce->timer != INVALID_TIMER) {
			const TimerData* td = get_timer(sce->timer);
			if (td != nullptr && DIFF_TICK(td->tick, now) < min_ms)
				return false;
		}
	}
	return true;
}

struct Prep {
	int32 phase = 0;            // 0 sair, 1 indo ao NPC, 2 buffado (espera), 4 buffs da aba Suporte, 3 voltando
	std::string back;           // mapa da caça
	std::string npc;
	int32 cc_slot = -1, deaths = 0;
	bool cc_fila = false;
	std::vector<int32> want;     // #1626: os alvos da cacada voltam com ele
	Bot::Foco foco;
	t_tick at = 0, arrived = 0;
	std::shared_ptr<Bot> sup;    // fase 4: a aba Suporte do personagem (#1)
	t_tick sup_last = 0;
	int32 sup_casts = 0;
};
std::unordered_map<int32, Prep> g_prep;  // char_id -> rotina em andamento

void start_prep(map_session_data* sd, Bot& b, const char* why) {
	npc_data* nd = midgard::npcedit_acha(b.prep_npc.c_str());
	struct map_data* md = map_getmapdata(sd->m);
	if (nd == nullptr || nd->m < 0) {
		char out[160];
		snprintf(out, sizeof(out), "%s, mas o NPC de preparo \"%s\" nao existe", why, b.prep_npc.c_str());
		stop(sd, b, out);
		return;
	}
	Prep p;
	p.back = md ? md->name : "";
	p.npc = b.prep_npc;
	p.cc_slot = b.cc_slot;
	p.cc_fila = b.cc_fila;
	p.deaths = b.deaths;
	p.want = b.want;
	p.foco = b.foco;
	p.at = gettick();
	stop(sd, b, nullptr);
	g_prep[sd->status.char_id] = p;
	ensure_timer();
	say(sd, "[Auto Caca] preparo (%s): indo ao %s e depois de volta a %s.", why, b.prep_npc.c_str(), p.back.c_str());
}

/// Gatilhos fora da morte. Verdadeiro = saiu para o preparo.
bool prep_check(map_session_data* sd, Bot& b, t_tick now) {
	if (b.prep_last == 0)
		b.prep_last = b.started;
	if (b.prep_retreat > 0 && sd->battle_status.max_hp > 0
		&& static_cast<int64>(sd->battle_status.hp) * 100 < static_cast<int64>(sd->battle_status.max_hp) * b.prep_retreat) {
		start_prep(sd, b, "HP baixo");
		return true;
	}
	if (!b.prep_checked) {
		b.prep_checked = true;
		// recem-voltou do preparo (menos de 1 min): nao repete, mesmo que o NPC nao de os marcadores
		if (b.prep_start && DIFF_TICK(now, b.prep_last) > 60000 && !prep_buffs_ok(sd, 0)) {
			start_prep(sd, b, "buffs ao ligar");
			return true;
		}
	}
	if (b.target != 0 || DIFF_TICK(now, b.prep_last) < 60000 || enemies_on(sd, true) > 0)
		return false;
	if (b.prep_keep && !prep_buffs_ok(sd, 60000)) {
		start_prep(sd, b, "buffs acabando");
		return true;
	}
	if (b.prep_every > 0 && DIFF_TICK(now, b.prep_last) >= static_cast<t_tick>(b.prep_every) * 60000) {
		start_prep(sd, b, "intervalo");
		return true;
	}
	return false;
}

void prep_fail(map_session_data* sd, const char* why) {
	say(sd, "[Auto Caca] preparo cancelado: %s.", why);
}

/// Chamado pelo timer: anda a rotina de quem esta no preparo.
void prep_step(t_tick now) {
	for (auto it = g_prep.begin(); it != g_prep.end();) {
		map_session_data* sd = map_charid2sd(it->first);
		Prep& p = it->second;
		if (sd == nullptr) {
			it = g_prep.erase(it);
			continue;
		}
		npc_data* nd = midgard::npcedit_acha(p.npc.c_str());
		if (nd == nullptr || nd->m < 0) {
			prep_fail(sd, "o NPC sumiu");
			it = g_prep.erase(it);
			continue;
		}
		if (p.phase == 0) {
			// Celula livre perto do NPC (ate 2 de distancia: npc_click exige estar perto)
			int16 tx = nd->x, ty = nd->y;
			bool found = false;
			for (int32 r = 1; r <= 2 && !found; ++r)
				for (int32 dx = -r; dx <= r && !found; ++dx)
					for (int32 dy = -r; dy <= r && !found; ++dy)
						if ((std::abs(dx) == r || std::abs(dy) == r) && map_getcell(nd->m, nd->x + dx, nd->y + dy, CELL_CHKPASS)) {
							tx = static_cast<int16>(nd->x + dx);
							ty = static_cast<int16>(nd->y + dy);
							found = true;
						}
			if (pc_isdead(sd)) {
				pc_setstand(sd, true);
				pc_setrestartvalue(sd, 3);
			}
			if (pc_setpos(sd, map_id2index(nd->m), tx, ty, CLR_TELEPORT) != SETPOS_OK) {
				if (pc_isdead(sd))
					clif_resurrection(*sd);
				prep_fail(sd, "nao foi possivel ir ao NPC");
				it = g_prep.erase(it);
				continue;
			}
			p.phase = 1;
			p.at = now;
			p.arrived = 0;
			++it;
			continue;
		}
		const bool settled = !sd->state.warping && sd->state.active;
		if (p.phase == 1) {
			if (sd->m == nd->m && settled) {
				if (p.arrived == 0)
					p.arrived = now;
				if (DIFF_TICK(now, p.arrived) >= 1500) {
					if (sd->npc_id == 0)
						npc_click(sd, nd);
					p.phase = 2;
					p.at = now;
				}
			} else if (DIFF_TICK(now, p.at) > 30000) {
				prep_fail(sd, "nao chegou ao NPC");
				it = g_prep.erase(it);
				continue;
			}
			++it;
			continue;
		}
		if (p.phase == 2) {
			if (DIFF_TICK(now, p.at) < 2000) {
				++it;
				continue;
			}
			// Os buffs da aba Suporte saem aqui, depois dos do NPC e antes de voltar (#1).
			p.sup = std::make_shared<Bot>();
			load_cfg(sd, *p.sup);
			p.phase = 4;
			p.at = now;
			p.sup_last = 0;
			p.sup_casts = 0;
		}
		if (p.phase == 4) {
			unit_data* ud = unit_bl2ud(sd);
			const bool busy = (ud != nullptr && (ud->skilltimer != INVALID_TIMER || DIFF_TICK(ud->canact_tick, now) > 0))
				|| (p.sup_last != 0 && DIFF_TICK(now, p.sup_last) < 1000);  // o efeito pega depois da conjuracao
			const bool timeout = DIFF_TICK(now, p.at) > 15000;
			if (!timeout && (busy || support_step(sd, *p.sup, now, true))) {
				if (!busy) {
					p.sup_last = now;
					++p.sup_casts;
				}
				++it;
				continue;
			}
			if (timeout)
				say(sd, "[Auto Caca] preparo: buffs da aba Suporte incompletos depois de 15 s (%d usados); voltando.", p.sup_casts);
			else if (p.sup_casts > 0)
				say(sd, "[Auto Caca] preparo: %d buff(s) da aba Suporte usados.", p.sup_casts);
			p.sup.reset();
			const int16 bm = map_mapname2mapid(p.back.c_str());
			if (bm < 0 || pc_setpos(sd, map_id2index(bm), 0, 0, CLR_TELEPORT) != SETPOS_OK) {
				prep_fail(sd, "nao foi possivel voltar ao mapa de caca");
				it = g_prep.erase(it);
				continue;
			}
			p.phase = 3;
			p.at = now;
			p.arrived = 0;
			++it;
			continue;
		}
		// fase 3: de volta ao mapa de caca -> religa
		struct map_data* md = map_getmapdata(sd->m);
		if (md != nullptr && p.back == md->name && settled) {
			if (p.arrived == 0)
				p.arrived = now;
			if (DIFF_TICK(now, p.arrived) >= 1500) {
				const Prep done = p;
				it = g_prep.erase(it);
				cmd_cacar(sd, nullptr);
				auto bi = g_bots.find(sd->status.char_id);
				if (bi != g_bots.end() && bi->second.mode == Mode::Hunt) {
					bi->second.cc_slot = done.cc_slot;
					bi->second.cc_fila = done.cc_fila;
					bi->second.deaths = done.deaths;
					bi->second.want = done.want;
					bi->second.foco = done.foco;
					load_cfg(sd, bi->second);
					bi->second.prep_last = now;
					bi->second.prep_checked = true;
					say(sd, "[Auto Caca] preparo feito: de volta a caca em %s.", done.back.c_str());
				}
				continue;
			}
		} else if (DIFF_TICK(now, p.at) > 30000) {
			prep_fail(sd, "nao chegou de volta ao mapa de caca");
			it = g_prep.erase(it);
			continue;
		}
		++it;
	}
}

// ---------------------------------------------------------------- mapa de fallback (F9b-4)

/// Vai grindar no mapa de fallback (revive se estiver caido). Verdadeiro = foi.
/// Sem alvo no fallback: vai para perto do NPC do preparo (ou para o mapa dele) e desliga o bot.
void go_rest(map_session_data* sd, Bot& b) {
	npc_data* nd = midgard::npcedit_acha(b.prep_npc.c_str());
	int16 m = nd != nullptr && nd->m >= 0 ? nd->m : map_mapname2mapid(b.prep_map.c_str());
	int16 x = 0, y = 0;
	if (nd != nullptr && nd->m == m)
		for (int32 r = 2; r <= 4 && x == 0; ++r)
			for (int32 dx = -r; dx <= r && x == 0; ++dx)
				for (int32 dy = -r; dy <= r && x == 0; ++dy)
					if (map_getcell(m, nd->x + dx, nd->y + dy, CELL_CHKPASS)) {
						x = static_cast<int16>(nd->x + dx);
						y = static_cast<int16>(nd->y + dy);
					}
	const std::string where = m >= 0 ? map_getmapdata(m)->name : "?";
	stop(sd, b, mvph_active(sd->status.char_id) ? "nada vivo no mapa de fallback; a caca ligada espera o proximo"
		: "nada vivo no mapa de fallback");
	if (m >= 0 && sd->m != m && pc_setpos(sd, map_id2index(m), x, y, CLR_TELEPORT) == SETPOS_OK)
		say(sd, "[Auto Caca] descansando em %s.", where.c_str());
}

bool go_fallback(map_session_data* sd, const std::string& fmap, const char* why) {
	const int16 m = fmap.empty() ? -1 : map_mapname2mapid(fmap.c_str());
	if (m < 0)
		return false;
	auto old = g_bots.find(sd->status.char_id);
	if (old != g_bots.end() && old->second.mode != Mode::None)
		stop(sd, old->second, nullptr);
	g_prep.erase(sd->status.char_id);
	Pending p;
	p.map = fmap;
	p.mode = 0;
	p.until = gettick() + 30000;
	g_pending[sd->status.char_id] = p;
	ensure_timer();
	say(sd, "[Auto Caca] %s: indo grindar no mapa de fallback (%s).", why, fmap.c_str());
	if (sd->m != m) {
		if (pc_isdead(sd)) {
			pc_setstand(sd, true);
			pc_setrestartvalue(sd, 3);
		}
		if (pc_setpos(sd, map_id2index(m), 0, 0, CLR_TELEPORT) != SETPOS_OK) {
			if (pc_isdead(sd))
				clif_resurrection(*sd);
			g_pending.erase(sd->status.char_id);
			say(sd, "[Auto Caca] nao foi possivel ir para o mapa de fallback.");
			return false;
		}
	}
	return true;
}

// ---------------------------------------------------------------- fila de caçadas (F9b-3)
// cc.fila = "slot:hash,..." (na ordem em que voce marcou; o hash e do registro da caçada, para uma caçada nova no
// mesmo espaço nao herdar a marca), cc.ent = entregar ao completar (1), cc.modo = 1 automatico / 2 so os alvos.

uint32 rec_hash(const char* rec) {
	uint32 h = 5381;
	for (const char* c = rec ? rec : ""; *c; ++c)
		h = h * 33u + static_cast<uint8>(*c);
	return h;
}

/// Espaços de caçada ativa (o NPC cacadas usa cc_ac$[0..49]).
constexpr int32 CC_MAX_SLOTS = 60; // 0..49 diárias, 50..59 semanais

const char* cc_rec(map_session_data* sd, int32 slot) {
	return slot >= 50 ? pc_readregistry_str(sd, reference_uid(add_str("cc_wr$"), slot - 50))
		: pc_readregistry_str(sd, reference_uid(add_str("cc_ac$"), slot));
}

bool cc_queueable(map_session_data* sd, int32 slot) {
	if (slot < 0 || slot >= CC_MAX_SLOTS) return false;
	const char* rec = cc_rec(sd, slot);
	if (rec == nullptr || !*rec) return false;
	if (slot < 50) return true;
	const int32 ws = pc_readregistry(sd, reference_uid(add_str("cc_ws"), slot - 50));
	return ws >= 1 && ws <= 3;
}

/// Espaços da fila que ainda valem (limpa os de caçadas entregues/trocadas).
std::vector<int32> fila_slots(map_session_data* sd) {
	std::vector<int32> out;
	std::string keep;
	const std::string t = cfg_str(sd, "cc.fila");
	bool changed = false;
	size_t i = 0;
	while (i < t.size()) {
		size_t j = t.find(',', i);
		if (j == std::string::npos)
			j = t.size();
		int32 slot = -1;
		uint32 h = 0;
		if (sscanf(t.substr(i, j - i).c_str(), "%d:%u", &slot, &h) == 2 && slot >= 0 && slot < CC_MAX_SLOTS) {
			const char* rec = cc_rec(sd, slot);
			if (cc_queueable(sd, slot) && rec_hash(rec) == h && std::find(out.begin(), out.end(), slot) == out.end()) {
				out.push_back(slot);
				keep += (keep.empty() ? "" : ",") + std::to_string(slot) + ":" + std::to_string(h);
			} else {
				changed = true;
			}
		}
		i = j + 1;
	}
	if (changed)
		cfg_put_str(sd, "cc.fila", keep);
	return out;
}

void fila_set(map_session_data* sd, int32 slot, bool on) {
	std::vector<int32> cur = fila_slots(sd);
	cur.erase(std::remove(cur.begin(), cur.end(), slot), cur.end());
	if (on) {
		const char* rec = cc_rec(sd, slot);
		if (cc_queueable(sd, slot))
			cur.push_back(slot);
	}
	std::string out;
	for (int32 sl : cur)
		out += (out.empty() ? "" : ",") + std::to_string(sl) + ":" + std::to_string(rec_hash(cc_rec(sd, sl)));
	cfg_put_str(sd, "cc.fila", out);
}

/// Entrega a caçada pelo proprio comando das Caçadas (como se voce clicasse "Entregar"). Verdadeiro = entregou.
bool cacada_claim(map_session_data* sd, int32 slot) {
	char cmd[48];
	if (slot >= 50) snprintf(cmd, sizeof(cmd), "@cacadasui 0 wclaim %d", slot - 50);
	else snprintf(cmd, sizeof(cmd), "@cacadasui 0 claim %d", slot);
	is_atcommand(sd->fd, sd, cmd, 1);
	const char* rec = cc_rec(sd, slot);
	const bool ok = slot >= 50 ? pc_readregistry(sd, reference_uid(add_str("cc_ws"), slot - 50)) == 4
		: rec == nullptr || *rec == '\0';
	if (ok)
		clif_displaymessage(sd->fd, "@@event cacadas refresh");
	return ok;
}

/// Liga o bot na proxima caçada da fila que ainda esta em andamento (teleporta para o mapa dela).
bool fila_next(map_session_data* sd, const char* why) {
	for (int32 slot : fila_slots(sd)) {
		if (cacada_state(sd, slot) != 0)
			continue;
		const char* rec = cc_rec(sd, slot);
		std::vector<std::string> f;
		{
			std::string cur;
			for (const char* c = rec; ; ++c) {
				if (*c == '/' || *c == '\0') {
					f.push_back(cur);
					cur.clear();
					if (*c == '\0')
						break;
				} else {
					cur += *c;
				}
			}
		}
		if (f.size() < 7)
			continue;
		const int16 m = map_mapname2mapid(f[1].c_str());
		if (m < 0)
			continue;
		Pending p;
		p.map = f[1];
		p.mode = cfg_int(sd, "cc.modo", 2) == 1 ? 1 : 2;
		p.slot = slot;
		p.fila = true;
		if (f[0] != "2") {
			std::string tok;
			for (size_t k = 0; k <= f[6].size(); ++k) {
				if (k == f[6].size() || f[6][k] == ',') {
					const int32 id = atoi(tok.c_str());
					if (id > 0)
						p.mobs.push_back(id);
					tok.clear();
				} else {
					tok += f[6][k];
				}
			}
		}
		p.until = gettick() + 30000;
		auto old = g_bots.find(sd->status.char_id);
		if (old != g_bots.end() && old->second.mode != Mode::None)
			stop(sd, old->second, nullptr);
		g_pending[sd->status.char_id] = p;
		ensure_timer();
		say(sd, "[Auto Caca] fila (%s): indo para %s.", why, p.map.c_str());
		int16 ax = 0, ay = 0;
		arrival_cell(m, p.mobs, ax, ay);  // #492: cair onde da para chegar ao alvo (senao, ao acaso)
		if (sd->m != m && pc_setpos(sd, map_id2index(m), ax, ay, CLR_TELEPORT) != SETPOS_OK) {
			g_pending.erase(sd->status.char_id);
			say(sd, "[Auto Caca] fila: nao foi possivel ir para %s.", p.map.c_str());
			continue;
		}
		return true;
	}
	return false;
}

std::string fila_reply(map_session_data* sd) {
	std::string slots;
	for (int32 sl : fila_slots(sd))
		slots += (slots.empty() ? "" : ",") + std::to_string(sl);
	return "ok|" + slots + "|" + std::to_string(cfg_int(sd, "cc.ent", 1)) + "|" + std::to_string(cfg_int(sd, "cc.modo", 2));
}

// ---------------------------------------------------------------- fila do grupo (épico 56, #834)
// Caçadas ativas de qualquer personagem do grupo de personagens, guardadas na conta principal ("cc.gfila" =
// "char_id:espaço:hash,..."). O bot de quem você controla vai de parada em parada: uma parada é um mapa, com todas as
// caçadas da fila naquele mapa (os abates da party contam para todos no mesmo mapa). Ao completar, entrega para o dono.
struct GEntry { uint32 cid = 0; int32 slot = -1; };
std::unordered_map<int32, std::vector<GEntry>> g_gstop;   // char_id de quem joga -> caçadas da parada atual
/// #873: mapa e monstros da parada atual de quem faz a fila (vazio = qualquer monstro do mapa). Os membros do grupo no mesmo
/// mapa caçam essa lista por cima da lista do mapa deles, só enquanto a parada anda (nada é gravado na configuração deles).
struct GAlvos { int16 m = -1; std::vector<int32> mobs; };
std::unordered_map<int32, GAlvos> g_gstop_alvos;
bool alvo_da_fila(map_session_data* sd, int32 mob_id) {
	for (auto it = g_gstop_alvos.begin(); it != g_gstop_alvos.end(); ++it) {
		if (it->second.m != sd->m || !g_gstop.count(it->first))
			continue;
		map_session_data* quem = map_charid2sd(it->first);
		if (quem == nullptr || (quem != sd && !midgard::grupo_mesmo(*sd, *quem)))
			continue;
		const auto& v = it->second.mobs;
		if (v.empty() || std::find(v.begin(), v.end(), mob_id) != v.end())
			return true;
	}
	return false;
}

mod_store::s_target gdoc(map_session_data* sd) {
	mod_store::s_target t;
	t.mod = "autocaca";
	t.scope = mod_store::SCOPE_ACCOUNT;
	t.owner = midgard::conta_de(*sd);
	return t;
}
std::string gstr(map_session_data* sd, const std::string& path) {
	mod_store::s_value v;
	bool found = false;
	std::string err;
	if (!mod_store::get(gdoc(sd), path, v, found, err) || !found || !v.is_string)
		return "";
	return v.text;
}
void gput(map_session_data* sd, const std::string& path, const std::string& text) {
	std::string err;
	if (text.empty()) {
		int32 removed = 0;
		mod_store::remove(gdoc(sd), path, removed, err);
		return;
	}
	mod_store::s_value v;
	v.is_string = true;
	v.text = text;
	mod_store::set(gdoc(sd), path, v, err);
}
/// O personagem `cid` se ele é quem joga ou está no mundo no mesmo grupo; senão nullptr.
map_session_data* gmembro(map_session_data* sd, uint32 cid) {
	if (cid == sd->status.char_id)
		return sd;
	map_session_data* m = map_charid2sd(static_cast<int32>(cid));
	return m != nullptr && m->state.active && midgard::grupo_mesmo(*sd, *m) ? m : nullptr;
}
/// Entradas que ainda valem. Caçada entregue ou trocada (hash diferente) sai; de quem não está no grupo agora fica guardada.
std::vector<GEntry> gfila_list(map_session_data* sd, bool so_no_grupo = false) {
	std::vector<GEntry> out;
	std::string keep;
	bool changed = false;
	const std::string t = gstr(sd, "cc.gfila");
	size_t i = 0;
	while (i < t.size()) {
		size_t j = t.find(',', i);
		if (j == std::string::npos)
			j = t.size();
		unsigned int cid = 0, h = 0;
		int32 slot = -1;
		if (sscanf(t.substr(i, j - i).c_str(), "%u:%d:%u", &cid, &slot, &h) == 3 && slot >= 0 && slot < CC_MAX_SLOTS) {
			map_session_data* m = gmembro(sd, cid);
			const bool valida = m == nullptr || (cc_queueable(m, slot) && rec_hash(cc_rec(m, slot)) == h);
			const bool repetida = std::any_of(out.begin(), out.end(), [&](const GEntry& e) { return e.cid == cid && e.slot == slot; });
			if (valida && !repetida) {
				keep += (keep.empty() ? "" : ",") + std::to_string(cid) + ":" + std::to_string(slot) + ":" + std::to_string(h);
				if (m != nullptr || !so_no_grupo)
					out.push_back({ cid, slot });
			} else {
				changed = true;
			}
		}
		i = j + 1;
	}
	if (changed)
		gput(sd, "cc.gfila", keep);
	return out;
}
void gfila_set(map_session_data* sd, uint32 cid, int32 slot, bool on) {
	std::vector<GEntry> cur = gfila_list(sd);
	cur.erase(std::remove_if(cur.begin(), cur.end(), [&](const GEntry& e) { return e.cid == cid && e.slot == slot; }), cur.end());
	map_session_data* m = gmembro(sd, cid);
	if (on && m != nullptr && cc_queueable(m, slot))
		cur.push_back({ cid, slot });
	std::string out;
	for (const GEntry& e : cur) {
		map_session_data* em = gmembro(sd, e.cid);
		const std::string t = gstr(sd, "cc.gfila");   // hash guardado de quem está fora do grupo
		uint32 h = em != nullptr ? rec_hash(cc_rec(em, e.slot)) : 0;
		if (em == nullptr) {
			const std::string key = std::to_string(e.cid) + ":" + std::to_string(e.slot) + ":";
			const size_t at = t.find(key);
			if (at != std::string::npos)
				h = static_cast<uint32>(std::strtoul(t.c_str() + at + key.size(), nullptr, 10));
		}
		out += (out.empty() ? "" : ",") + std::to_string(e.cid) + ":" + std::to_string(e.slot) + ":" + std::to_string(h);
	}
	gput(sd, "cc.gfila", out);
}
/// Registro da caçada separado por "/" (campos do NPC cacadas_ctrl).
std::vector<std::string> gcampos(const char* rec) {
	std::vector<std::string> f;
	std::string cur;
	for (const char* c = rec ? rec : ""; ; ++c) {
		if (*c == '/' || *c == '\0') {
			f.push_back(cur);
			cur.clear();
			if (*c == '\0')
				break;
		} else {
			cur += *c;
		}
	}
	return f;
}
/// "ok|cid:espaço,...|entregar|modo|paradas" (paradas = mapa:quantas,... na ordem em que o bot vai).
std::string gfila_reply(map_session_data* sd) {
	std::string lista, paradas;
	std::vector<std::pair<std::string, int32>> mapas;
	for (const GEntry& e : gfila_list(sd)) {
		lista += (lista.empty() ? "" : ",") + std::to_string(e.cid) + ":" + std::to_string(e.slot);
		map_session_data* m = gmembro(sd, e.cid);
		if (m == nullptr || cacada_state(m, e.slot) != 0)
			continue;
		const std::vector<std::string> f = gcampos(cc_rec(m, e.slot));
		if (f.size() < 7)
			continue;
		auto it = std::find_if(mapas.begin(), mapas.end(), [&](const auto& x) { return x.first == f[1]; });
		if (it == mapas.end())
			mapas.push_back({ f[1], 1 });
		else
			++it->second;
	}
	for (const auto& [mp, n] : mapas)
		paradas += (paradas.empty() ? "" : ",") + mp + ":" + std::to_string(n);
	const bool rodando = g_gstop.count(sd->status.char_id) > 0;
	return "ok|" + lista + "|" + std::to_string(cfg_int(sd, "cc.ent", 1)) + "|" + std::to_string(cfg_int(sd, "cc.modo", 2)) + "|" + paradas
		+ "|" + (rodando ? "1" : "0");
}
/// Próxima parada: o mapa da primeira caçada da fila em andamento, com todas as da fila naquele mapa.
bool gfila_next(map_session_data* sd, const char* why) {
	std::vector<GEntry> parada;
	std::string mapa;
	Pending p;
	bool todos = false;   // alguma caçada "qualquer monstro do mapa": o bot caça tudo
	for (const GEntry& e : gfila_list(sd, true)) {
		map_session_data* m = gmembro(sd, e.cid);
		if (m == nullptr || cacada_state(m, e.slot) != 0)
			continue;
		const std::vector<std::string> f = gcampos(cc_rec(m, e.slot));
		if (f.size() < 7 || map_mapname2mapid(f[1].c_str()) < 0)
			continue;
		if (mapa.empty())
			mapa = f[1];
		if (f[1] != mapa)
			continue;
		parada.push_back(e);
		if (f[0] == "2") {
			todos = true;
			continue;
		}
		std::string tok;
		for (size_t k = 0; k <= f[6].size(); ++k) {
			if (k == f[6].size() || f[6][k] == ',') {
				const int32 id = atoi(tok.c_str());
				if (id > 0 && std::find(p.mobs.begin(), p.mobs.end(), id) == p.mobs.end())
					p.mobs.push_back(id);
				tok.clear();
			} else {
				tok += f[6][k];
			}
		}
	}
	g_gstop.erase(sd->status.char_id);
	if (parada.empty())
		return false;
	const int16 m = map_mapname2mapid(mapa.c_str());
	if (todos)
		p.mobs.clear();
	p.map = mapa;
	p.mode = cfg_int(sd, "cc.modo", 2) == 1 ? 1 : 2;
	p.slot = GRUPO_SLOT;
	p.fila = true;
	p.until = gettick() + 30000;
	auto old = g_bots.find(sd->status.char_id);
	if (old != g_bots.end() && old->second.mode != Mode::None)
		stop(sd, old->second, nullptr);
	g_gstop[sd->status.char_id] = parada;
	g_gstop_alvos[sd->status.char_id] = { m, p.mobs };   // #873
	g_pending[sd->status.char_id] = p;
	ensure_timer();
	say(sd, "[Auto Caca] fila do grupo (%s): %s, %d cacada(s).", why, mapa.c_str(), static_cast<int32>(parada.size()));
	int16 ax = 0, ay = 0;
	arrival_cell(m, p.mobs, ax, ay);
	if (sd->m != m && pc_setpos(sd, map_id2index(m), ax, ay, CLR_TELEPORT) != SETPOS_OK) {
		g_pending.erase(sd->status.char_id);
		g_gstop.erase(sd->status.char_id);
		say(sd, "[Auto Caca] fila do grupo: nao foi possivel ir para %s.", mapa.c_str());
		return false;
	}
	clif_displaymessage(sd->fd, "@@event cacadas gfila");
	return true;
}
/// A cada 2 s na parada: quem completou entrega (para o dono) e sai; parada vazia, próxima.
bool gstop_step(map_session_data* sd, Bot& b, t_tick now) {
	(void)now;
	auto it = g_gstop.find(sd->status.char_id);
	if (it == g_gstop.end()) {
		stop(sd, b, "a fila do grupo foi trocada");
		return true;
	}
	std::vector<GEntry>& lista = it->second;
	const bool entregar = cfg_int(sd, "cc.ent", 1) != 0;
	for (auto e = lista.begin(); e != lista.end();) {
		map_session_data* m = gmembro(sd, e->cid);
		const int32 st = m != nullptr ? cacada_state(m, e->slot) : 2;
		if (st == 0) {
			++e;
			continue;
		}
		if (st == 1 && entregar && cacada_claim(m, e->slot)) {
			say(sd, "[Auto Caca] fila do grupo: cacada de %s entregue.", m->status.name);
			if (m != sd)
				clif_displaymessage(sd->fd, ("@@event cacadas m " + std::to_string(e->cid) + " refresh").c_str());
		} else if (st == 1) {
			say(sd, "[Auto Caca] fila do grupo: cacada de %s completa (entregue na janela das Cacadas).", m->status.name);
		} else if (st == 3) {
			say(sd, "[Auto Caca] fila do grupo: cacada de %s completa, falta o chefe final (invoque pela janela das Cacadas).", m->status.name);
		}
		e = lista.erase(e);
	}
	if (!lista.empty())
		return false;
	stop(sd, b, nullptr);
	g_gstop.erase(sd->status.char_id);
	clif_displaymessage(sd->fd, "@@event cacadas gfila");
	if (!gfila_next(sd, "proxima parada")) {
		Bot cfgb;
		load_cfg(sd, cfgb);
		if (!(cfgb.fb_fila && go_fallback(sd, cfgb.fb_map, "a fila do grupo terminou")))
			say(sd, "[Auto Caca] parado: a fila do grupo terminou.");
	}
	return true;
}

/**
 * #867: a fila do grupo está andando para `cid`? O bot dele caça a parada (GRUPO_SLOT) ou está numa viagem do próprio bot
 * para ela: a ida à parada (g_pending) ou ao preparo no meio da fila (g_prep, buffs no arpg_hub).
 */
bool gfila_rodando(int32 cid) {
	auto b = g_bots.find(cid);
	if (b != g_bots.end() && b->second.mode == Mode::Hunt && b->second.cc_slot == GRUPO_SLOT)
		return true;
	auto pe = g_pending.find(cid);
	if (pe != g_pending.end() && pe->second.slot == GRUPO_SLOT)
		return true;
	auto pr = g_prep.find(cid);
	return pr != g_prep.end() && pr->second.cc_slot == GRUPO_SLOT;
}
/**
 * #867: pausa de verdade. Antes a parada ficava guardada depois de o bot parar (você desligou, foi para a cidade, saiu do
 * jogo) e a troca de personagem "continuava" a fila, teleportando o membro para a caçada. Agora, a cada tique, a parada de
 * quem não está mais nela sai; a lista da fila fica (cc.gfila) e volta pelo botão da fila. Viagens do próprio bot (próxima
 * parada, preparo) não pausam: elas estão em g_pending/g_prep.
 */
void gfila_pausa_step() {
	for (auto it = g_gstop.begin(); it != g_gstop.end();) {
		const int32 cid = it->first;
		map_session_data* sd = map_charid2sd(cid);
		if (sd != nullptr && gfila_rodando(cid)) {
			++it;
			continue;
		}
		it = g_gstop.erase(it);
		if (sd != nullptr) {
			say(sd, "[Auto Caca] fila do grupo pausada (a lista fica; continue pelo botao da fila).");
			clif_displaymessage(sd->fd, "@@event cacadas gfila");
		}
	}
}

bool mvp_alive(int16 m, int32 mob) {
	bool found = false;
	MobScan it(m);   // #465: só os monstros deste mapa
	for (block_list* bl = it.first(); it.exists(); bl = it.next()) {
		mob_data* md = reinterpret_cast<mob_data*>(bl);
		if (md->m == m && md->mob_id == mob && md->status.hp > 0 && md->spawn_timer == INVALID_TIMER) {
			found = true;
			break;
		}
	}
	return found;
}

// #1592: tres cacas separadas, cada uma com a sua lista, limite de mortes e modo. So uma roda por vez em cada personagem.
//   1 MVPs: mvp.lista (mob_id,...)   2 Chefes: chf.lista (mob_id,...)   3 Por abates: abt.lista (mapa,...; midgard/abates.hpp)
// abt.volta: minutos para o bot voltar a um mapa sem espera (Moonlight), para nao ficar em laco nele.
enum HuntKind : int32 { HUNT_MVP = 1, HUNT_CHEFE = 2, HUNT_ABATES = 3 };
struct HuntKeys { const char *lista, *max, *modo, *nome, *nenhum; };
const HuntKeys& hunt_keys(int32 tipo) {
	static const HuntKeys K[] = {
		{ "mvp.lista", "mvp.max", "mvp.modo", "caca de MVPs", "Nenhum MVP da lista vivo agora" },
		{ "chf.lista", "chf.max", "chf.modo", "caca de chefes", "Nenhum chefe da lista vivo agora" },
		{ "abt.lista", "abt.max", "abt.volta", "caca dos MVPs por abates", "Todos os mapas por abates marcados estao em espera" },
	};
	return K[std::clamp(tipo, 1, 3) - 1];
}
int32 hunt_max(map_session_data* sd, int32 tipo) {   // sem valor proprio, o da caca antiga
	return static_cast<int32>(std::clamp<int64>(cfg_int(sd, hunt_keys(tipo).max, cfg_int(sd, "mvp.max", 3)), 0, 50));
}
int32 hunt_modo(map_session_data* sd, int32 tipo) {
	return cfg_int(sd, hunt_keys(tipo == HUNT_CHEFE ? HUNT_CHEFE : HUNT_MVP).modo, cfg_int(sd, "mvp.modo", 2)) == 1 ? 1 : 2;
}
int32 abt_volta(map_session_data* sd) { return static_cast<int32>(std::clamp<int64>(cfg_int(sd, "abt.volta", 120), 0, 10000)); }

std::vector<std::string> parse_maps(const std::string& text) {
	const std::vector<std::string> all = midgard::abates_mapas();
	std::vector<std::string> out;
	std::string cur;
	for (size_t i = 0; i <= text.size(); ++i) {
		if (i < text.size() && text[i] != ',') {
			cur += text[i];
			continue;
		}
		if (std::find(all.begin(), all.end(), cur) != all.end() && std::find(out.begin(), out.end(), cur) == out.end())
			out.push_back(cur);
		cur.clear();
	}
	return out;
}
std::string join_maps(const std::vector<std::string>& l) {
	std::string out;
	for (const std::string& m : l)
		out += (out.empty() ? "" : ",") + m;
	return out;
}
/// Ate a #1592 a lista era uma so, com MVPs e chefes. Divide a que houver, tambem a de um perfil antigo que acabou de ser aplicado.
void hunt_separa(map_session_data* sd) {
	const std::vector<int32> ids = parse_ids(cfg_str(sd, "mvp.lista"));
	if (ids.empty())
		return;
	std::vector<int32> mvps, chefes = parse_ids(cfg_str(sd, "chf.lista"));
	std::vector<std::string> mapas = parse_maps(cfg_str(sd, "abt.lista"));
	const std::vector<std::string> abates = midgard::abates_mapas();
	const std::vector<MvpSpawn> spawns = mvp_spawns();
	for (const int32 id : ids) {
		const auto sp = std::find_if(spawns.begin(), spawns.end(), [id](const MvpSpawn& s) { return s.mob == id; });
		if (sp != spawns.end() && std::find(abates.begin(), abates.end(), sp->map) != abates.end()) {
			if (std::find(mapas.begin(), mapas.end(), sp->map) == mapas.end())
				mapas.push_back(sp->map);
		} else if (sp == spawns.end() && midgard::is_chefe(static_cast<uint32>(id))) {
			if (std::find(chefes.begin(), chefes.end(), id) == chefes.end())
				chefes.push_back(id);
		} else
			mvps.push_back(id);
	}
	if (mvps.size() == ids.size())
		return;
	cfg_put_str(sd, "mvp.lista", join_ids(mvps));
	cfg_put_str(sd, "chf.lista", join_ids(chefes));
	cfg_put_str(sd, "abt.lista", join_maps(mapas));
}

struct MvpHunt {
	int32 tipo = HUNT_MVP;
	int32 phase = 0;                  // 0 escolhendo/esperando (ou no fallback), 1 indo/caçando o alvo
	int32 deaths = 0;
	MvpSpawn cur;
	t_tick since = 0, check = 0;
	bool fb_sent = false, wait_said = false;
	std::unordered_map<std::string, t_tick> skip;  // chave -> pular ate
	// por abates (#1593)
	std::string so;                   // "Ir cacar" de um mapa so: acaba quando o chefe dele morre
	int32 ciclos = 0;                 // quantas vezes o chefe tinha caido quando o bot chegou
	bool chefe_vivo = false;
	t_tick vazio = 0;                 // desde quando nao ha nenhum alvo vivo no mapa
	std::vector<int32> mobs;          // alvos de agora
	// missao do Grupo (#1586): a lista, o modo e a espera sao dela, nao os do personagem
	bool missao = false, reserva = false;
	int32 modo = 2;
	std::string lista;
};
std::unordered_map<int32, MvpHunt> g_mvph;  // char_id -> caça ligada

bool mvph_active(int32 char_id) {
	return g_mvph.count(char_id) > 0;
}

/// #1593: o grupo no mesmo mapa ajuda na contagem, mesmo com o monstro desmarcado na lista dele (como na fila do grupo, #873).
bool alvo_dos_abates(map_session_data* sd, int32 mob_id) {
	for (const auto& [cid, h] : g_mvph) {
		if (h.tipo != HUNT_ABATES || h.phase != 1 || std::find(h.mobs.begin(), h.mobs.end(), mob_id) == h.mobs.end())
			continue;
		map_session_data* quem = map_charid2sd(cid);
		if (quem != nullptr && quem != sd && quem->m == sd->m && midgard::grupo_mesmo(*sd, *quem))
			return true;
	}
	return false;
}

/// A janela das Cacadas reflete o fim da caca.
void mvph_avisa(map_session_data* sd) {
	clif_displaymessage(sd->fd, "@@event cacadas refresh");
}

bool mvph_on_death(map_session_data* sd, Bot& b) {
	auto it = g_mvph.find(sd->status.char_id);
	if (it == g_mvph.end())
		return false;
	const int32 lim = hunt_max(sd, it->second.tipo);
	if (++it->second.deaths <= lim)
		return false;  // segue a morte normal (preparo e volta, se ligado)
	char why[96];
	snprintf(why, sizeof(why), "%s encerrada: morreu %d vez(es) (limite %d)", hunt_keys(it->second.tipo).nome, lim + 1, lim);
	g_mvph.erase(it);
	mvph_avisa(sd);
	const std::string fb = b.fb_map;
	if (!(b.fb_morte && go_fallback(sd, fb, why)))
		stop(sd, b, why);
	return true;
}

/// #1586: outro personagem do grupo ja esta atras deste alvo (voce, ou outra equipe)? Entao ele fica reservado.
bool reservado(map_session_data* sd, const std::string& key) {
	for (const auto& [cid, h] : g_mvph) {
		if (h.phase != 1 || h.cur.key != key || cid == static_cast<int32>(sd->status.char_id))
			continue;
		map_session_data* quem = map_charid2sd(cid);
		// Sem missao no meio, cada um caca o que voce mandou, como antes.
		if (quem != nullptr && midgard::grupo_mesmo(*sd, *quem) && (h.missao || midgard::missao_id(*sd) != 0))
			return true;
	}
	return false;
}

/// Vai caçar `sp` (teleporte para um ponto livre do mapa). MVP e chefe: marcado na lista daquele mapa. Por abates: `mobs`, sem gravar nada.
bool mvph_go(map_session_data* sd, MvpHunt& h, const MvpSpawn& sp, t_tick now) {
	const int16 m = map_mapname2mapid(sp.map.c_str());
	if (m < 0)
		return false;
	auto old = g_bots.find(sd->status.char_id);
	if (old != g_bots.end() && old->second.mode != Mode::None)
		stop(sd, old->second, nullptr);
	Pending p;
	p.map = sp.map;
	p.mode = h.tipo == HUNT_ABATES ? 3 : h.missao ? (h.modo == 1 ? 1 : 3) : hunt_modo(sd, h.tipo);   // missao: so o alvo, sem gravar na lista dele
	  // 1 automatico (o alvo + os marcados do mapa), 2 so o alvo
	p.mobs = h.tipo == HUNT_ABATES ? h.mobs : std::vector<int32>{ sp.mob };
	p.until = gettick() + 30000;
	g_pending[sd->status.char_id] = p;
	h.phase = 1;
	h.cur = sp;
	h.since = now;
	h.vazio = 0;
	h.fb_sent = false;
	h.wait_said = false;
	std::shared_ptr<s_mob_db> db = mob_db.find(sp.mob);
	if (h.tipo == HUNT_ABATES)
		say(sd, "[Auto Caca] Por abates: indo para %s (%s).", sp.map.c_str(), h.chefe_vivo ? "o chefe esta vivo" : "completar a contagem");
	else
		say(sd, "[Auto Caca] %s: indo atras de %s em %s.", hunt_kind(sp), db ? db->name.c_str() : "?", sp.map.c_str());
	int16 ax = 0, ay = 0;
	arrival_cell(m, p.mobs, ax, ay);  // #492: cair onde da para chegar ao alvo vivo (senao, ao acaso)
	if (sd->m != m && pc_setpos(sd, map_id2index(m), ax, ay, CLR_TELEPORT) != SETPOS_OK) {
		g_pending.erase(sd->status.char_id);
		h.phase = 0;
		h.skip[sp.key] = now + 600000;
		say(sd, "[Auto Caca] nao foi possivel ir para %s.", sp.map.c_str());
		return false;
	}
	return true;
}

/// Algum dos alvos vivo no mapa? Senao, `volta` = segundos ate o primeiro renascer (0 = nenhum esperando).
bool abt_algum(int16 m, const std::vector<int32>& mobs, int64& volta) {
	volta = 0;
	bool vivo = false;
	MobScan it(m);
	for (block_list* bl = it.first(); it.exists() && !vivo; bl = it.next()) {
		mob_data* md = reinterpret_cast<mob_data*>(bl);
		if (md->m != m || md->master_id != 0 || std::find(mobs.begin(), mobs.end(), md->mob_id) == mobs.end())
			continue;
		if (md->spawn_timer == INVALID_TIMER) {
			vivo = md->status.hp > 0;
			continue;
		}
		if (const TimerData* td = get_timer(md->spawn_timer); td != nullptr) {
			const int64 left = std::max<int64>(1, DIFF_TICK(td->tick, gettick()) / 1000);
			volta = volta == 0 ? left : std::min(volta, left);
		}
	}
	return vivo;
}

/// No mapa por abates: acabou ali (o chefe caiu, ou nao ha o que fazer agora)? `fim` = a caca de um mapa so terminou.
bool abt_acabou(map_session_data* sd, MvpHunt& h, Bot& b, t_tick now, bool& fim) {
	midgard::s_abates_bot e;
	fim = false;
	if (!midgard::abates_bot(*sd, h.cur.map, e)) {
		fim = true;
		return true;
	}
	if (e.ciclos != h.ciclos) {
		say(sd, "[Auto Caca] Por abates: chefe de %s derrotado.", h.cur.map.c_str());
		fim = !h.so.empty();
		return true;
	}
	if (e.vivo != h.chefe_vivo) {
		h.chefe_vivo = e.vivo;
		h.since = now;
	}
	int64 volta = 0;
	if (abt_algum(e.m, e.alvos, volta))
		h.vazio = 0;
	else if (h.vazio == 0)
		h.vazio = now;
	h.mobs = e.alvos;
	b.want = e.alvos;
	b.hunt_mvp = b.mvp_first = true;
	if (!h.so.empty())
		return false;   // voce escolheu este mapa: espera nele o que faltar nascer
	if (e.vivo && DIFF_TICK(now, h.since) > 15 * 60000) {
		say(sd, "[Auto Caca] Por abates: o chefe de %s nao caiu em 15 min, pulando por 10 min.", h.cur.map.c_str());
		h.skip[h.cur.key] = now + 600000;
		return true;
	}
	if (h.vazio != 0 && DIFF_TICK(now, h.vazio) > 60000) {   // os guardioes do labirinto demoram 1 h para renascer
		const int64 s = std::clamp<int64>(volta + 5, 60, 7200);
		say(sd, "[Auto Caca] Por abates: em %s falta esperar renascer (%d min); indo para o proximo.", h.cur.map.c_str(), static_cast<int32>((s + 59) / 60));
		h.skip[h.cur.key] = now + s * 1000;
		return true;
	}
	return false;
}

/// O mapa por abates da vez: chefe vivo primeiro; depois, fora da espera, onde falta menos. `next` = o que libera antes.
bool abt_escolhe(map_session_data* sd, MvpHunt& h, int64 unix, t_tick now, MvpSpawn& best, MvpSpawn& next, int64& next_due) {
	bool achou = false;
	int64 nota = 0;
	const std::vector<std::string> want = h.missao ? parse_maps(h.lista) : h.so.empty() ? parse_maps(cfg_str(sd, "abt.lista")) : std::vector<std::string>{ h.so };
	for (const std::string& mapa : want) {
		midgard::s_abates_bot e;
		if (!midgard::abates_bot(*sd, mapa, e) || !e.acesso.empty() || e.alvos.empty() || reservado(sd, "abt_" + mapa))
			continue;
		MvpSpawn sp;
		sp.mob = e.chefe;
		sp.map = mapa;
		sp.key = "abt_" + mapa;
		int64 falta = 0;   // segundos ate poder ir
		if (h.so.empty()) {
			if (!e.vivo) {
				falta = e.espera;
				if (e.sem_espera && e.fim > 0)
					falta = std::max(falta, e.fim + static_cast<int64>(abt_volta(sd)) * 60 - unix);
			}
			if (const auto sk = h.skip.find(sp.key); sk != h.skip.end())
				falta = std::max<int64>(falta, DIFF_TICK(sk->second, now) / 1000);
		}
		if (falta > 0) {
			if (next.map.empty() || unix + falta < next_due) {
				next = sp;
				next_due = unix + falta;
			}
			continue;
		}
		const int64 n = e.vivo ? -1 : e.falta;
		if (achou && n >= nota)
			continue;
		achou = true;
		nota = n;
		best = sp;
		h.ciclos = e.ciclos;
		h.chefe_vivo = e.vivo;
		h.mobs = e.alvos;
	}
	return achou;
}

void mvph_step(t_tick now) {
	for (auto it = g_mvph.begin(); it != g_mvph.end();) {
		const int32 cid = it->first;
		map_session_data* sd = map_charid2sd(cid);
		MvpHunt& h = it->second;
		if (sd == nullptr) {
			it = g_mvph.erase(it);
			continue;
		}
		if (DIFF_TICK(now, h.check) < 2000 || g_pending.count(cid) || g_prep.count(cid) || pc_isdead(sd)) {
			++it;
			continue;
		}
		h.check = now;
		auto bi = g_bots.find(cid);
		const bool running = bi != g_bots.end() && bi->second.mode == Mode::Hunt;
		const int64 unix = static_cast<int64>(time(nullptr));
		if (h.phase == 1) {
			if (!running && h.missao) {   // caiu, foi chamado ou trocou de maos: a missao escolhe de novo
				h.phase = 0;
				++it;
				continue;
			}
			if (!running) {
				say(sd, "[Auto Caca] %s encerrada (o bot parou).", hunt_keys(h.tipo).nome);
				mvph_avisa(sd);
				it = g_mvph.erase(it);
				continue;
			}
			if (h.tipo == HUNT_ABATES) {
				bool fim = false;
				if (!abt_acabou(sd, h, bi->second, now, fim)) {
					++it;
					continue;
				}
				h.phase = 0;
				stop(sd, bi->second, fim ? "a caca deste mapa terminou" : nullptr);
				if (fim) {
					mvph_avisa(sd);
					it = g_mvph.erase(it);
					continue;
				}
			} else {
				const int16 m = map_mapname2mapid(h.cur.map.c_str());
				std::shared_ptr<s_mob_db> db = mob_db.find(h.cur.mob);
				if (!mvp_alive(m, h.cur.mob) && hunt_due(h.cur, unix) > unix) {
					say(sd, "[Auto Caca] %s: %s derrotado (renasce em %lld min).", hunt_kind(h.cur), db ? db->name.c_str() : "?",
						static_cast<long long>((hunt_due(h.cur, unix) - unix + 59) / 60));
					h.phase = 0;
					stop(sd, bi->second, nullptr);
				} else if (DIFF_TICK(now, h.since) > 15 * 60000) {
					say(sd, "[Auto Caca] %s: %s nao apareceu em 15 min, pulando por 10 min.", hunt_kind(h.cur), db ? db->name.c_str() : "?");
					h.skip[h.cur.key] = now + 600000;
					h.phase = 0;
					stop(sd, bi->second, nullptr);
				} else {
					++it;
					continue;
				}
			}
		}
		// fase 0: alguem da lista vivo (ou, MVP, nascendo em 30 s)?
		MvpSpawn best, next;
		bool achou = false, mesmo = false;
		int64 best_due = 0, next_due = 0;
		if (h.tipo == HUNT_ABATES)
			achou = abt_escolhe(sd, h, unix, now, best, next, next_due);
		else {
			const std::vector<int32> want = parse_ids(h.missao ? h.lista : cfg_str(sd, hunt_keys(h.tipo).lista));
			for (const MvpSpawn& sp : h.tipo == HUNT_MVP ? mvp_spawns() : chefe_spawns(want)) {
				if (std::find(want.begin(), want.end(), sp.mob) == want.end() || mvp_off(sp))
					continue;
				auto sk = h.skip.find(sp.key);
				if ((sk != h.skip.end() && DIFF_TICK(sk->second, now) > 0) || reservado(sd, sp.key))
					continue;
				const int64 due = hunt_due(sp, unix);
				if (due <= unix + (sp.chefe ? 0 : 30)) {
					// continua no que ja estava: o mesmo MVP vivo em outro mapa, ou o chefe do mesmo mapa
					const bool m = due <= unix && (sp.chefe ? sp.key == h.cur.key : sp.mob == h.cur.mob && mvp_alive(map_mapname2mapid(sp.map.c_str()), sp.mob));
					if (!achou || (m && !mesmo) || (!mesmo && !sp.chefe && due < best_due)) {   // chefe: a ordem em que foram marcados
						best = sp;
						best_due = due;
					}
					achou = true;
					mesmo = mesmo || m;
				} else if (next.map.empty() || due < next_due) {
					next = sp;
					next_due = due;
				}
			}
		}
		if (achou) {
			mvph_go(sd, h, best, now);
			++it;
			continue;
		}
		if (!running && !h.fb_sent && (!h.missao || h.reserva)) {
			h.fb_sent = true;
			Bot cfgb;
			load_cfg(sd, cfgb);
			if (!cfgb.fb_map.empty() && go_fallback(sd, cfgb.fb_map, hunt_keys(h.tipo).nenhum)) {
				++it;
				continue;
			}
		}
		if (!running && !h.wait_said) {
			h.wait_said = true;
			if (!next.map.empty()) {
				std::shared_ptr<s_mob_db> db = mob_db.find(next.mob);
				say(sd, "[Auto Caca] %s. Proximo: %s em %s, daqui a %lld min. Esperando.", hunt_keys(h.tipo).nenhum,
					db ? db->name.c_str() : "?", next.map.c_str(), static_cast<long long>((next_due - unix + 59) / 60));
			} else {
				say(sd, "[Auto Caca] %s.", h.tipo == HUNT_ABATES ? "Nenhum mapa por abates marcado aceita este personagem. Esperando"
					: h.tipo == HUNT_CHEFE ? "Nenhum chefe da lista tem spawn conhecido. Esperando" : "Nenhum MVP da lista tem spawn conhecido. Esperando");
			}
		}
		++it;
	}
}

/// ok|<ligada: 0 a 3>|<mapa da caca de um mapa so>|<MVPs>|<max>|<modo>|<chefes>|<max>|<modo>|<mapas>|<max>|<abt.volta>
std::string mvph_reply(map_session_data* sd) {
	hunt_separa(sd);
	const auto it = g_mvph.find(sd->status.char_id);
	std::string out = "ok|" + std::to_string(it != g_mvph.end() ? it->second.tipo : 0) + "|" + (it != g_mvph.end() ? it->second.so : "");
	for (const int32 k : { HUNT_MVP, HUNT_CHEFE })
		out += "|" + join_ids(parse_ids(cfg_str(sd, hunt_keys(k).lista))) + "|" + std::to_string(hunt_max(sd, k)) + "|" + std::to_string(hunt_modo(sd, k));
	return out + "|" + join_maps(parse_maps(cfg_str(sd, "abt.lista"))) + "|" + std::to_string(hunt_max(sd, HUNT_ABATES)) + "|" + std::to_string(abt_volta(sd));
}
/// Poe (on) ou tira da lista do tipo k os itens separados por virgula.
void mvph_marca(map_session_data* sd, int32 k, const std::string& itens, bool on) {
	hunt_separa(sd);
	if (k == HUNT_ABATES) {
		std::vector<std::string> l = parse_maps(cfg_str(sd, "abt.lista"));
		for (const std::string& m : parse_maps(itens)) {
			l.erase(std::remove(l.begin(), l.end(), m), l.end());
			if (on)
				l.push_back(m);
		}
		cfg_put_str(sd, "abt.lista", join_maps(l));
		return;
	}
	std::vector<int32> l = parse_ids(cfg_str(sd, hunt_keys(k).lista));
	for (const int32 id : parse_ids(itens)) {
		const auto at = std::find(l.begin(), l.end(), id);
		if (on && at == l.end() && l.size() < static_cast<size_t>(MAX_IGNORE) && mob_db.find(id) != nullptr)
			l.push_back(id);
		else if (!on && at != l.end())
			l.erase(at);
	}
	cfg_put_str(sd, hunt_keys(k).lista, join_ids(l));
}

/// Chamado pelo timer: quem tem pedido e ja chegou no mapa (ha 1,5 s, com o mapa carregado) liga o bot.
void pending_step(t_tick now) {
	for (auto it = g_pending.begin(); it != g_pending.end();) {
		map_session_data* sd = map_charid2sd(it->first);
		Pending& p = it->second;
		if (sd == nullptr || DIFF_TICK(now, p.until) > 0) {
			if (sd != nullptr)
				say(sd, "[Auto Caca] o teleporte da cacada nao chegou em %s: bot nao foi ligado.", p.map.c_str());
			it = g_pending.erase(it);
			continue;
		}
		struct map_data* md = map_getmapdata(sd->m);
		const bool there = md != nullptr && p.map == md->name && !sd->state.warping && sd->state.active;
		if (!there) {
			p.arrived = 0;
			++it;
			continue;
		}
		if (p.arrived == 0)
			p.arrived = now;
		if (DIFF_TICK(now, p.arrived) < 1500) {
			++it;
			continue;
		}
		const Pending copy = p;
		it = g_pending.erase(it);
		if (!pc_isdead(sd))
			apply_pending(sd, copy);
	}
}

void cmd_status(map_session_data* sd) {
	auto it = g_bots.find(sd->status.char_id);
	if (it == g_bots.end() || it->second.mode == Mode::None) {
		say(sd, "[Auto Caca] parado.");
		return;
	}
	const Bot& b = it->second;
	if (b.mode == Mode::Hunt) {
		mob_data* tm = b.target ? map_id2md(b.target) : nullptr;
		say(sd, "[Auto Caca] estado: %s%s%s | abates %d | alvos largados %d | pausas manuais %d | atacar sem dano: %s",
			b.state, tm ? " - " : "", tm ? tm->name : "", b.kills, b.targets_dropped, b.manual_pauses, b.sem_dano ? "sim" : "nao");
		if (b.refused != 0)
			say(sd, "[Auto Caca] ultimo monstro recusado: %d (%s)", b.refused, b.refused_why);
	}
	say(sd, "[Auto Caca] %s | destino (%d,%d) | trecho %d/%d (rota %d celulas) | passos %d",
		mode_name(b.mode), b.goal.x, b.goal.y, static_cast<int32>(b.wi), static_cast<int32>(b.wps.size()), b.route_cells, b.steps);
	if (b.goal_mob != 0) {
		mob_data* md = map_id2md(b.goal_mob);
		say(sd, "[Auto Caca] alvo: %s (%d,%d) | monstros alcancados %d | validos no mapa %d",
			md ? md->name : "?", md ? md->x : 0, md ? md->y : 0, b.mobs_reached, b.alive);
	} else {
		say(sd, "[Auto Caca] destino e um lugar (sem monstro valido alcancavel) | monstros alcancados %d | validos no mapa %d",
			b.mobs_reached, b.alive);
	}
	say(sd, "[Auto Caca] destinos ok %d, abandonados %d | travadas %d, replanejamentos %d | %d rotas, ultima %.1f ms, media %.1f ms",
		b.goals_done, b.goals_dropped, b.stucks, b.replans, b.plans, b.plan_us_last / 1000.0,
		b.plans ? b.plan_us_total / 1000.0 / b.plans : 0.0);
}

} // namespace

// ---------------------------------------------------------------- Resumo da Caça (#661/#662): o que o resumo pergunta ao bot

namespace {
/// Progresso de uma caçada: primeiro monstro, mapa, feito e meta (somados os objetivos).
bool fila_progress(map_session_data* sd, int32 slot, int32& mob, std::string& map, int32& done, int32& goal) {
	const char* rec = cc_rec(sd, slot);
	if (rec == nullptr || *rec == ' ')
		return false;
	std::vector<std::string> f;
	{
		std::string cur;
		for (const char* c = rec; ; ++c) {
			if (*c == '/' || *c == ' ') {
				f.push_back(cur);
				cur.clear();
				if (*c == ' ')
					break;
			} else {
				cur += *c;
			}
		}
	}
	if (f.size() < 7)
		return false;
	map = f[1];
	const bool weekly = slot >= 50;
	const char* prog = pc_readregistry_str(sd, reference_uid(add_str(weekly ? "cc_wp$" : "cc_pg$"), weekly ? slot - 50 : slot));
	std::vector<int32> pg;
	{
		std::string cur;
		for (const char* c = prog ? prog : ""; ; ++c) {
			if (*c == ',' || *c == ' ') {
				pg.push_back(atoi(cur.c_str()));
				cur.clear();
				if (*c == ' ')
					break;
			} else {
				cur += *c;
			}
		}
	}
	mob = done = goal = 0;
	if (f[0] == "2") {   // caçada por quantidade de qualquer monstro do mapa
		goal = atoi(f[6].c_str());
		done = std::min(goal, pg.empty() ? 0 : pg[0]);
		return true;
	}
	size_t i = 0;
	std::string tok;
	for (size_t k = 0; k <= f[6].size(); ++k) {
		if (k == f[6].size() || f[6][k] == ',') {
			int32 id = 0, g = 0;
			if (!tok.empty() && sscanf(tok.c_str(), "%d:%d", &id, &g) == 2) {
				if (mob == 0)
					mob = id;
				goal += g;
				done += std::min(g, i < pg.size() ? pg[i] : 0);
				++i;
			}
			tok.clear();
		} else {
			tok += f[6][k];
		}
	}
	return true;
}
} // namespace

bool resumo_hunting(int32 char_id) {
	auto it = g_bots.find(char_id);
	return it != g_bots.end() && it->second.mode == Mode::Hunt && !it->second.treino;
}

/// Desliga tudo: a caca, o preparo, a caca de MVP e a cacada a caminho.
void desliga(map_session_data* sd, const char* why) {
	const int32 cid = sd->status.char_id;
	if (g_prep.erase(cid) > 0)
		say(sd, "[Auto Caca] preparo cancelado: %s.", why);
	if (g_mvph.erase(cid) > 0) {
		say(sd, "[Auto Caca] caca desligada: %s.", why);
		clif_displaymessage(sd->fd, "@@event cacadas refresh");  // a janela das Caçadas reflete o fim da caça de MVP
	}
	g_pending.erase(cid);
	if (const auto it = g_bots.find(cid); it != g_bots.end() && it->second.mode != Mode::None)
		stop(sd, it->second, why);
}

bool resumo_in_cycle(int32 char_id) {
	return resumo_hunting(char_id) || g_pending.count(char_id) > 0 || g_prep.count(char_id) > 0 || g_mvph.count(char_id) > 0;
}

std::string resumo_live(map_session_data* sd) {
	const int32 cid = sd->status.char_id;
	auto it = g_bots.find(cid);
	const Bot* b = (it != g_bots.end() && it->second.mode != Mode::None && !it->second.treino) ? &it->second : nullptr;
	const bool on = resumo_in_cycle(cid);
	const char* st = pc_isdead(sd) ? "morto" : b != nullptr ? state_code(b) : g_prep.count(cid) ? "preparando" : g_pending.count(cid) ? "indo-cacada"
		: g_mvph.count(cid) ? "cacando-mvp" : "desligado";
	struct map_data* md = map_getmapdata(sd->m);
	const int32 tg = b != nullptr && b->target != 0 ? b->target_mob : 0;
	char buf[200];
	snprintf(buf, sizeof(buf), "\"on\":%d,\"cs\":%d,\"s\":\"%s\",\"m\":\"%s\",\"tg\":%d", on ? 1 : 0, resumo_coarse(sd), st, md ? md->name : "", tg);
	std::string out = buf;
	if (b != nullptr && b->cc_fila && b->cc_slot == GRUPO_SLOT) {
		// #833: parada da fila do grupo: posição da 1ª caçada da parada na fila, soma do feito/meta e o dono
		const auto gs = g_gstop.find(cid);
		const std::vector<GEntry> todos = gfila_list(sd, true);
		int32 pos = 0, done = 0, goal = 0, mob = 0;
		std::string dono;
		if (gs != g_gstop.end())
			for (const GEntry& e : gs->second) {
				map_session_data* m = gmembro(sd, e.cid);
				int32 mb = 0, d = 0, g = 0;
				std::string mp;
				if (m == nullptr || !fila_progress(m, e.slot, mb, mp, d, g))
					continue;
				done += d;
				goal += g;
				if (!mob) { mob = mb; dono = m->status.name; }
				for (size_t i = 0; i < todos.size() && !pos; ++i)
					if (todos[i].cid == e.cid && todos[i].slot == e.slot)
						pos = static_cast<int32>(i) + 1;
			}
		if (goal > 0) {
			snprintf(buf, sizeof(buf), ",\"fp\":%d,\"fn\":%d,\"fd\":%d,\"fg\":%d,\"fm\":%d,\"fgr\":%d", pos > 0 ? pos : 1,
				static_cast<int32>(todos.size()), done, goal, mob, gs != g_gstop.end() ? static_cast<int32>(gs->second.size()) : 0);
			out += buf;
		}
	} else if (b != nullptr && b->cc_fila && b->cc_slot >= 0) {
		const std::vector<int32> slots = fila_slots(sd);
		int32 pos = 0, mob = 0, done = 0, goal = 0;
		std::string map;
		for (size_t i = 0; i < slots.size(); ++i)
			if (slots[i] == b->cc_slot)
				pos = static_cast<int32>(i) + 1;
		if (pos > 0 && fila_progress(sd, b->cc_slot, mob, map, done, goal)) {
			snprintf(buf, sizeof(buf), ",\"fp\":%d,\"fn\":%d,\"fd\":%d,\"fg\":%d,\"fm\":%d", pos, static_cast<int32>(slots.size()), done, goal, mob);
			out += buf;
		}
	}
	return out;
}

int32 resumo_coarse(map_session_data* sd) {
	const int32 cid = sd->status.char_id;
	if (!resumo_in_cycle(cid))
		return 0;
	if (pc_isdead(sd))
		return 3;
	auto it = g_bots.find(cid);
	if (it != g_bots.end() && it->second.mode != Mode::None && DIFF_TICK(it->second.manual_until, gettick()) > 0)
		return 2;
	return 1;
}

std::string resumo_fila(map_session_data* sd) {
	auto it = g_bots.find(sd->status.char_id);
	// #833: fila do grupo rodando (ou só ela com caçadas): [mob, mapa, feito, meta, estado, "dono"]
	const bool grupo_roda = it != g_bots.end() && it->second.mode == Mode::Hunt && it->second.cc_slot == GRUPO_SLOT;
	if (grupo_roda || (fila_slots(sd).empty() && !gfila_list(sd, true).empty())) {
		const auto gs = g_gstop.find(sd->status.char_id);
		std::string out = "[";
		bool first = true;
		for (const GEntry& e : gfila_list(sd, true)) {
			map_session_data* m = gmembro(sd, e.cid);
			int32 mob = 0, done = 0, goal = 0;
			std::string map;
			if (m == nullptr || !fila_progress(m, e.slot, mob, map, done, goal))
				continue;
			const bool agora = grupo_roda && gs != g_gstop.end() && std::any_of(gs->second.begin(), gs->second.end(),
				[&](const GEntry& x) { return x.cid == e.cid && x.slot == e.slot; });
			const int32 state = agora ? 1 : (goal > 0 && done >= goal ? 2 : 0);
			std::string nome;
			for (const char* c = m->status.name; *c; ++c)
				if (*c != '"' && *c != '\\')
					nome += *c;
			out += (first ? "" : ",") + std::string("[") + std::to_string(mob) + ",\"" + map + "\"," + std::to_string(done) + ","
				+ std::to_string(goal) + "," + std::to_string(state) + ",\"" + nome + "\"]";
			first = false;
		}
		return out + "]";
	}
	const int32 cur = it != g_bots.end() && it->second.mode == Mode::Hunt && it->second.cc_fila ? it->second.cc_slot : -1;
	std::string out = "[";
	bool first = true;
	for (int32 slot : fila_slots(sd)) {
		int32 mob = 0, done = 0, goal = 0;
		std::string map;
		if (!fila_progress(sd, slot, mob, map, done, goal))
			continue;
		const int32 state = slot == cur ? 1 : (goal > 0 && done >= goal ? 2 : 0);
		out += (first ? "" : ",") + std::string("[") + std::to_string(mob) + ",\"" + map + "\"," + std::to_string(done) + ","
			+ std::to_string(goal) + "," + std::to_string(state) + "]";
		first = false;
	}
	return out + "]";
}

} // namespace autocaca

// ---------------------------------------------------------------- Usar na caçada (#1340)

namespace autocaca {

/// Lista do bot onde o item entra ("con.buf"...); nullptr = o bot nao usa este item sozinho.
const char* usar_lista(const item_data* id) {
	switch (item_cat(id)) {
		case Cat::Vel: return "con.vel";
		case Cat::Cura: return "con.cura";
		case Cat::Exp: return "con.exp";
		case Cat::Buf: return "con.buf";
		default: return nullptr;
	}
}

/// #1347: pocao de cura da Alquimia: vira a escolhida para HP, SP ou os dois. `papel` = prefixo do outro papel, ou nada.
constexpr const char* USAR_POCAO = "sob.pocao";
struct s_pote { const char* path; uint8 kind; };
constexpr s_pote POTES[] = { { "sob.hp", autocaca_itens::HP }, { "sob.sp", autocaca_itens::SP } };
void usar_pocao(map_session_data* sd, const std::string& papel, int32 item, bool on) {
	for (const s_pote& p : POTES) {
		if (!cons_is(item, p.kind))
			continue;
		const std::string path = papel.empty() ? p.path : papel_path(papel, p.path);
		Bot::Pot pot;
		parse_pot(cfg_str(sd, path), pot);
		if (on) {
			pot.on = true;
			pot.item = item;
		} else if (pot.item == item)
			pot.item = 0;
		cfg_put_str(sd, path, std::string(pot.on ? "1:" : "0:") + (pot.any ? "1:" : "0:") + std::to_string(pot.pct) + ":" + std::to_string(pot.item));
	}
}
bool usa_pocao(map_session_data* sd, int32 item) {
	for (const s_pote& p : POTES) {
		Bot::Pot pot;
		parse_pot(cfg_str(sd, p.path), pot);
		if (cons_is(item, p.kind) && pot.on && pot.item == item)
			return true;
	}
	return false;
}

/// Liga ou desliga o item na lista gravada em `path`. Comida nova passa na frente da que ocupa o mesmo espaco. false = lista cheia.
bool usar_gravar(map_session_data* sd, const std::string& path, int32 item, bool on) {
	bool ligada = false;
	std::vector<int32> ids;
	parse_onlist(cfg_str(sd, path), ligada, ids);
	const auto at = std::find(ids.begin(), ids.end(), item);
	if (on) {
		if (at == ids.end()) {
			if (ids.size() >= MAX_ITEM_LIST)
				return false;
			const int32 slot = midgard::mesa_slot_of(static_cast<t_itemid>(item));
			ids.insert(slot == 0 ? ids.end() : std::find_if(ids.begin(), ids.end(), [&](int32 x) { return midgard::mesa_slot_of(static_cast<t_itemid>(x)) == slot; }), item);
		}
		ligada = true;
	} else if (at != ids.end())
		ids.erase(at);
	std::string text = ligada && !ids.empty() ? "1:" : "0:";
	for (size_t i = 0; i < ids.size(); ++i)
		text += (i ? "," : "") + std::to_string(ids[i]);
	cfg_put_str(sd, path, text);
	return true;
}

}  // namespace autocaca

std::string autocaca_usar(map_session_data* sd, int32 item, uint32 cid, int32 on) {
	using namespace autocaca;
	const std::shared_ptr<item_data> data = item_db.find(static_cast<t_itemid>(std::max(item, 0)));
	const bool cura = data != nullptr && midgard::alquimia_cura(data->nameid);
	const char* lista = cura ? USAR_POCAO : data != nullptr ? usar_lista(data.get()) : nullptr;
	if (lista == nullptr)
		return "erro|O Auto Caça não usa este item sozinho.";
	std::vector<map_session_data*> grupo{ sd };
	s_mapiterator* iter = mapit_getallusers();
	for (map_session_data* o = reinterpret_cast<map_session_data*>(mapit_first(iter)); mapit_exists(iter); o = reinterpret_cast<map_session_data*>(mapit_next(iter)))
		if (o != sd && midgard::grupo_mesmo(*sd, *o))
			grupo.push_back(o);
	mapit_free(iter);
	if (cid != 0) {
		const auto hit = std::find_if(grupo.begin(), grupo.end(), [&](const map_session_data* o) { return o->status.char_id == cid; });
		if (hit == grupo.end())
			return "erro|Este personagem não está no seu grupo agora.";
		map_session_data* o = *hit;
		if (cura)
			usar_pocao(o, "", item, on != 0);
		else if (!usar_gravar(o, lista, item, on != 0))
			return std::string("erro|A lista de ") + o->status.name + " já tem 16 itens. Tire um na aba Consumíveis do Auto Caça.";
		// O outro papel (jogo ou membro) come igual: senao a comida parava ao trocar de personagem. Ainda nao usado, nasce como copia.
		const std::string outro = papel_atual(o) == "jogo" ? "membro" : "jogo";
		if (cfg_int(o, "papel." + outro + ".ok", 0) != 0) {
			if (cura)
				usar_pocao(o, outro, item, on != 0);
			else
				usar_gravar(o, papel_path(outro, lista), item, on != 0);
		}
		cfg_put_int(o, "cfg.rev", cfg_int(o, "cfg.rev", 0) + 1);
		cfg_put_str(o, "cfg.perfil", "");
		if (auto it = g_bots.find(o->status.char_id); it != g_bots.end() && it->second.mode != Mode::None)
			load_cfg(o, it->second);
	}
	midgard::t_stock stock = { { data->nameid, {} } };
	map_session_data* dono = midgard::grupo_conexao_de(*sd);
	midgard::read_stock(dono != nullptr ? dono : sd, stock, true);
	std::string out = std::string("ok|{\"l\":\"") + (lista + 4) + "\",\"e\":" + std::to_string(midgard::mesa_slot_of(data->nameid))
		+ ",\"kafra\":" + std::to_string(stock[data->nameid].kafra()) + ",\"g\":[";
	for (size_t i = 0; i < grupo.size(); ++i) {
		bool ligada = false, repor = false;
		int32 n = 0;
		std::vector<int32> ids;
		if (!cura)
			parse_onlist(cfg_str(grupo[i], lista), ligada, ids);
		parse_kafra(cfg_str(grupo[i], "con.kafra"), repor, n);
		const bool usa = cura ? usa_pocao(grupo[i], item) : ligada && std::find(ids.begin(), ids.end(), item) != ids.end();
		out += std::string(i ? ",[" : "[") + std::to_string(grupo[i]->status.char_id) + ",\"" + nome_json(grupo[i]->status.name) + "\"," + (usa ? "1" : "0") + ","
			+ std::to_string(inv_count(grupo[i], item)) + "," + (repor && (cura || strcmp(lista, "con.buf") == 0) ? "1" : "0") + "]";
	}
	return out + "]}";
}

std::vector<std::pair<int32, int32>> autocaca_pisos(map_session_data* sd) {
	using namespace autocaca;
	std::vector<std::pair<int32, int32>> out;
	bool on = false, repor = false;
	int32 n = 0;
	std::vector<int32> ids;
	if (sd == nullptr)
		return out;
	parse_onlist(cfg_str(sd, "con.buf"), on, ids);
	parse_kafra(cfg_str(sd, "con.kafra"), repor, n);
	if (on && repor)
		for (int32 id : ids)
			out.push_back({ id, n });
	if (repor)
		for (const s_pote& p : POTES) {   // #1347
			Bot::Pot pot;
			parse_pot(cfg_str(sd, p.path), pot);
			if (pot.on && midgard::alquimia_cura(static_cast<uint32>(pot.item)))
				out.push_back({ pot.item, POCAO_REPOR });
		}
	return out;
}

int32 autocaca_piso(map_session_data* sd, int32 item) {
	for (const auto& [id, n] : autocaca_pisos(sd))
		if (id == item)
			return n;
	return 0;
}

int32 autocaca_atcommand(const int32 fd, map_session_data* sd, const char* message) {
	using namespace autocaca;
	nullpo_retr(-1, sd);

	char sub[32] = "";
	int32 x = -1, y = -1;
	if (message != nullptr)
		sscanf(message, "%31s %d %d", sub, &x, &y);

	if (sub[0] == '\0' || strcmp(sub, "ping") == 0) {
		cmd_ping(sd);
	} else if (strcmp(sub, "mapa") == 0) {
		cmd_mapa(sd);
	} else if (strcmp(sub, "ir") == 0) {
		if (x < 0 || y < 0) {
			say(sd, "[Auto Caca] uso: @bot ir <x> <y>");
			return -1;
		}
		cmd_ir(sd, x, y);
	} else if (strcmp(sub, "cacar") == 0) {
		resumo_user_on(sd);   // Resumo da Caça (#661)
		const char* rest = message ? strstr(message, "cacar") : nullptr;
		cmd_cacar(sd, rest ? rest + 5 : nullptr);
	} else if (strcmp(sub, "semdano") == 0) {
		char arg[8] = "";
		if (message != nullptr)
			sscanf(message, "%*s %7s", arg);
		Bot& b = g_bots[sd->status.char_id];
		b.sem_dano = (strcmp(arg, "on") == 0 || strcmp(arg, "sim") == 0);
		cfg_put_int(sd, "cfg.semdano", b.sem_dano ? 1 : 0);
		say(sd, "[Auto Caca] atacar mesmo sem causar dano: %s", b.sem_dano ? "ligado (segura o monstro para o grupo)" : "desligado (pula monstro que seu ataque nao fere)");
	} else if (strcmp(sub, "explorar") == 0) {
		const char* rest = message ? strstr(message, "explorar") : nullptr;
		cmd_explorar(sd, rest ? rest + 8 : nullptr);
	} else if (strcmp(sub, "parar") == 0) {
		auto it = g_bots.find(sd->status.char_id);
		if (it != g_bots.end())
			stop(sd, it->second, "pedido seu");
		else
			say(sd, "[Auto Caca] ja estava parado.");
	} else if (strcmp(sub, "rota") == 0) {
		const bool on = !g_show[sd->status.char_id];
		g_show[sd->status.char_id] = on;
		cfg_put_int(sd, "cfg.rota", on ? 1 : 0);
		auto it = g_bots.find(sd->status.char_id);
		if (it != g_bots.end()) {
			it->second.show = on;
			if (on)
				show_marks(sd, it->second);
			else
				clear_marks(sd, it->second);
		}
		if (on) {
			// Marca de teste de 15 s em cima de voce: se ela nao aparecer, o minimapa nao recebe marcas.
			clif_viewpoint(*sd, MARK_NPC_ID, 0, sd->x, sd->y, MAX_MARKS + 1, MARK_GOAL);
			say(sd, "[Auto Caca] rota no minimapa: ligada. Trechos em amarelo, destino em magenta (piscam). Marca de teste em voce por 15 s.");
		} else {
			say(sd, "[Auto Caca] rota no minimapa: desligada");
		}
	} else if (strcmp(sub, "guardar") == 0 || strcmp(sub, "sacar") == 0) {
		// Teste da A0 (AUTOITENS-PROJECT.md): mexe no armazem sem a Kafra. @bot guardar|sacar <item> [qtd]
		const bool put = strcmp(sub, "guardar") == 0;
		if (x <= 0) {
			say(sd, "[Auto Caca] uso: @bot %s <id do item> [quantidade]", sub);
			return -1;
		}
		const int32 want = y > 0 ? y : 1;
		int32 slot = -1;
		if (put) {
			for (int32 i = 0; i < MAX_INVENTORY && slot < 0; ++i)
				if (static_cast<int32>(sd->inventory.u.items_inventory[i].nameid) == x && !sd->inventory.u.items_inventory[i].equip)
					slot = i;
		} else {
			for (int32 i = 0; i < sd->storage.max_amount && slot < 0; ++i)
				if (static_cast<int32>(sd->storage.u.items_storage[i].nameid) == x)
					slot = i;
		}
		if (slot < 0) {
			say(sd, "[Auto Caca] item %d nao esta %s.", x, put ? "na mochila (fora os equipados)" : "no armazem");
			return -1;
		}
		const int32 have = put ? sd->inventory.u.items_inventory[slot].amount : sd->storage.u.items_storage[slot].amount;
		const int32 n = std::min(want, have);
		const int32 r = put ? autoitens_storage_put(sd, slot, n) : autoitens_storage_take(sd, slot, n);
		if (r == 0)
			say(sd, "[Auto Caca] %s %d x item %d %s o armazem (sem a Kafra). Armazem: %d/%d.", put ? "guardei" : "tirei", n, x,
				put ? "no" : "do", sd->storage.amount, sd->storage.max_amount);
		else
			say(sd, "[Auto Caca] nao deu (%s).", r == 2 ? (put ? "armazem cheio ou pilha no limite" : "mochila sem espaco/peso") : "item nao pode ir ao armazem");
	} else if (strcmp(sub, "janela") == 0) {
		clif_displaymessage(sd->fd, "@@event botui {\"open\":1}");
	} else if (strcmp(sub, "status") == 0) {
		cmd_status(sd);
	} else if (strcmp(sub, "recarregar") == 0) {
		nav_clear();
		say(sd, "[Auto Caca] grades dos mapas descartadas; serao montadas de novo.");
	} else {
		say(sd, "[Auto Caca] uso: @bot cacar [id,id...] | semdano on|off | ping | ir <x> <y> | explorar [id,id...] | parar | rota | status | mapa | recarregar");
		return -1;
	}
	(void)fd;
	return 0;
}

void autocaca_on_manual(map_session_data* sd) {
	if (sd == nullptr)
		return;
	auto it = autocaca::g_bots.find(sd->status.char_id);
	if (it == autocaca::g_bots.end() || it->second.mode == autocaca::Mode::None)
		return;
	const t_tick now = gettick();
	if (DIFF_TICK(it->second.manual_until, now) <= 0)
		++it->second.manual_pauses;
	it->second.manual_until = now + autocaca::MANUAL_PAUSE_MS;
}

int32 autocaca_ui_atcommand(const int32 fd, map_session_data* sd, const char* message) {
	using namespace autocaca;
	nullpo_retr(-1, sd);
	(void)fd;
	char req[16] = "", verb[24] = "";
	int32 consumed = 0;
	if (message == nullptr || sscanf(message, "%15s %23s %n", req, verb, &consumed) < 2)
		return -1;
	for (const char* c = req; *c; ++c)
		if (!ISDIGIT(*c))
			return -1;
	const char* rest = message + consumed;

	// #792: `para <cid> <verbo> ...` = a configuração de um membro do grupo de personagens, pela sua conexão. Só ler e gravar
	// a configuração (e perfis, sugestão); ligar e desligar o bot dele é o modo do grupo.
	std::unique_ptr<ResponderEm> responder;
	if (strcmp(verb, "para") == 0) {
		unsigned int cid = 0;
		int32 used = 0;
		if (sscanf(rest, "%u %23s %n", &cid, verb, &used) < 2)
			return -1;
		rest += used;
		map_session_data* alvo = map_charid2sd(static_cast<int32>(cid));
		if (alvo != sd) {
			if (alvo == nullptr || !midgard::grupo_cuida(*sd, *alvo)) {
				ui_reply(sd, req, "erro|Este personagem nao esta no seu grupo agora.");
				return 0;
			}
			const bool pode = strcmp(verb, "get") == 0 || strcmp(verb, "set") == 0 || strcmp(verb, "sugerir") == 0
				|| strcmp(verb, "menu") == 0 || strncmp(verb, "perfil-", 7) == 0 || strcmp(verb, "como") == 0;   // #806: o como confere o verbo
			if (!pode) {
				ui_reply(sd, req, "erro|Isso so com o personagem que voce controla. Troque para ele.");
				return 0;
			}
			if (strcmp(verb, "menu") == 0) {   // o status ao vivo vem so do seu; o do membro vem pelo get
				ui_reply(sd, req, "ok");
				return 0;
			}
			responder = std::make_unique<ResponderEm>(sd->fd);
			sd = alvo;
		}
	}

	// #806: `como <jogo|membro> <verbo> ...` = a configuração do outro papel do personagem (get, set, sugerir, perfis).
	std::unique_ptr<PapelEditando> editando;
	if (strcmp(verb, "como") == 0) {
		char papel[16] = "";
		int32 used = 0;
		if (sscanf(rest, "%15s %23s %n", papel, verb, &used) < 2)
			return -1;
		rest += used;
		const bool pode = strcmp(verb, "get") == 0 || strcmp(verb, "set") == 0 || strcmp(verb, "sugerir") == 0 || strncmp(verb, "perfil-", 7) == 0;
		if (!pode) {
			ui_reply(sd, req, "erro|So a configuracao do outro papel pode ser editada.");
			return 0;
		}
		editando = std::make_unique<PapelEditando>(sd, papel);
	} else if (strcmp(verb, "papel") == 0) {
		// #806: troca o papel ativo (a pergunta ao assumir um membro que caçava: "Continuar como membro").
		char papel[16] = "";
		sscanf(rest, "%15s", papel);
		if (strcmp(papel, "jogo") != 0 && strcmp(papel, "membro") != 0) {
			ui_reply(sd, req, "erro|Papel desconhecido.");
			return 0;
		}
		papel_usar(sd, papel);
		ui_reply(sd, req, "ok|" + state_json(sd));
		return 0;
	}

	// Resumo da Caça (#661): ligar pela janela, pelas Caçadas (caçada, fila, MVP) é você ligando.
	if (strcmp(verb, "on") == 0 || strcmp(verb, "cacada") == 0 || strcmp(verb, "fila-iniciar") == 0 || strcmp(verb, "gfila-iniciar") == 0 || strcmp(verb, "mvph-iniciar") == 0)
		resumo_user_on(sd);
	if (resumo_ui(sd, req, verb, rest))
		return 0;

	if (strcmp(verb, "get") == 0) {
		ui_reply(sd, req, "ok|" + state_json(sd));
	} else if (strcmp(verb, "usar") == 0) {   // #1340: Usar na caçada
		int32 item = 0, on = 0;
		unsigned int cid = 0;
		const int32 got = sscanf(rest, "%d %u %d", &item, &cid, &on);
		ui_reply(sd, req, got == 1 || got == 3 ? autocaca_usar(sd, item, cid, on) : "erro|Pedido invalido.");
	} else if (strcmp(verb, "set") == 0) {
		int32 rev = -1, used = 0;
		if (sscanf(rest, "%d %n", &rev, &used) < 1) {
			ui_reply(sd, req, "erro|pedido sem revisao");
			return 0;
		}
		if (rev != cfg_int(sd, "cfg.rev", 0)) {
			ui_reply(sd, req, "conflito|" + state_json(sd));
			return 0;
		}
		std::string problem;
		if (!ui_set(sd, rest + used, problem)) {
			ui_reply(sd, req, "erro|" + problem + ". Nada foi alterado.");
			return 0;
		}
		ui_reply(sd, req, "ok|" + state_json(sd));
	} else if (strcmp(verb, "on") == 0) {
		struct map_data* md = map_getmapdata(sd->m);
		if (md != nullptr && md->getMapFlag(MF_TOWN)) {
			ui_reply(sd, req, "erro|Esta cidade nao aceita o bot. Va para um mapa de caca.");
			return 0;
		}
		if (pc_isdead(sd)) {
			ui_reply(sd, req, "erro|O personagem esta caido.");
			return 0;
		}
		cmd_cacar(sd, nullptr);
		ui_reply(sd, req, "ok|" + state_json(sd));
	} else if (strcmp(verb, "sugerir") == 0) {  // #480: "Sugerir pela classe" (nao salva)
		ui_reply(sd, req, "ok|" + suggest_json(sd, rest != nullptr && rest[0] == 'm'));
	} else if (strcmp(verb, "mvph") == 0) {
		ui_reply(sd, req, mvph_reply(sd));
	} else if (strncmp(verb, "mvph-", 5) == 0) {
		// #1592: k = 1 MVPs, 2 Chefes, 3 Por abates
		//   mvph-set <k> <id ou mapa,...> <0|1> | mvph-limpar <k> | mvph-opt <k> <mortes> <modo; em 3, abt.volta> | mvph-iniciar <k> [mapa] | mvph-parar
		std::istringstream in(rest != nullptr ? rest : "");
		int32 k = 0;
		if (strcmp(verb, "mvph-parar") == 0) {
			const auto at = g_mvph.find(sd->status.char_id);
			if (at != g_mvph.end()) {
				say(sd, "[Auto Caca] %s desligada (o bot continua como esta).", hunt_keys(at->second.tipo).nome);
				g_mvph.erase(at);
			}
			ui_reply(sd, req, mvph_reply(sd));
			return 0;
		}
		if (!(in >> k) || k < 1 || k > 3) {
			ui_reply(sd, req, "erro|Pedido invalido.");
			return 0;
		}
		if (strcmp(verb, "mvph-set") == 0) {
			std::string itens;
			int32 on = 0;
			if (!(in >> itens >> on)) {
				ui_reply(sd, req, "erro|Pedido invalido.");
				return 0;
			}
			mvph_marca(sd, k, itens, on != 0);
		} else if (strcmp(verb, "mvph-limpar") == 0) {
			hunt_separa(sd);
			cfg_put_str(sd, hunt_keys(k).lista, "");
		} else if (strcmp(verb, "mvph-opt") == 0) {
			int32 mx = 3, modo = 0;
			if (!(in >> mx >> modo) || mx < 0 || mx > 50 || (k != HUNT_ABATES && modo != 1 && modo != 2) || (k == HUNT_ABATES && (modo < 0 || modo > 10000))) {
				ui_reply(sd, req, "erro|limite de mortes de 0 a 50");
				return 0;
			}
			cfg_put_int(sd, hunt_keys(k).max, mx);
			cfg_put_int(sd, hunt_keys(k).modo, modo);
		} else if (strcmp(verb, "mvph-iniciar") == 0) {
			std::string mapa;
			in >> mapa;
			hunt_separa(sd);
			midgard::s_abates_bot e;
			const char* erro = nullptr;
			if (pc_isdead(sd))
				erro = "erro|O personagem esta caido.";
			else if (!mapa.empty() && (k != HUNT_ABATES || !midgard::abates_bot(*sd, mapa, e)))
				erro = "erro|Mapa desconhecido.";
			else if (!mapa.empty() && !e.acesso.empty())
				erro = "erro|Este personagem ainda nao pode entrar nesse mapa.";
			else if (mapa.empty() && cfg_str(sd, hunt_keys(k).lista).empty())
				erro = "erro|Marque pelo menos um (botao do robo na lista).";
			if (erro != nullptr) {
				ui_reply(sd, req, erro);
				return 0;
			}
			g_prep.erase(sd->status.char_id);
			g_pending.erase(sd->status.char_id);
			MvpHunt h;
			h.tipo = k;
			h.so = mapa;
			g_mvph[sd->status.char_id] = h;   // so uma por vez: esta toma o lugar da que estivesse ligada
			ensure_timer();
			say(sd, "[Auto Caca] %s ligada.", hunt_keys(k).nome);
		} else {
			ui_reply(sd, req, "erro|Pedido desconhecido.");
			return 0;
		}
		ui_reply(sd, req, mvph_reply(sd));
	} else if (strcmp(verb, "fila") == 0) {
		ui_reply(sd, req, fila_reply(sd));
	} else if (strcmp(verb, "fila-set") == 0) {
		int32 slot = -1, on = 0;
		if (sscanf(rest, "%d %d", &slot, &on) < 2 || slot < 0 || slot >= CC_MAX_SLOTS) {
			ui_reply(sd, req, "erro|espaco invalido");
			return 0;
		}
		fila_set(sd, slot, on != 0);
		ui_reply(sd, req, fila_reply(sd));
	} else if (strcmp(verb, "fila-all") == 0) {
		// Mantém a ordem já marcada e acrescenta as demais ativas.
		for (int32 slot = 0; slot < CC_MAX_SLOTS; ++slot) {
			if (cc_queueable(sd, slot)) {
				const auto cur = fila_slots(sd);
				if (std::find(cur.begin(), cur.end(), slot) == cur.end())
					fila_set(sd, slot, true);
			}
		}
		ui_reply(sd, req, fila_reply(sd));
	} else if (strcmp(verb, "fila-opt") == 0) {
		int32 ent = 1, modo = 2;
		if (sscanf(rest, "%d %d", &ent, &modo) < 2 || ent < 0 || ent > 1 || modo < 1 || modo > 2) {
			ui_reply(sd, req, "erro|opcao invalida");
			return 0;
		}
		cfg_put_int(sd, "cc.ent", ent);
		cfg_put_int(sd, "cc.modo", modo);
		ui_reply(sd, req, fila_reply(sd));
	} else if (strcmp(verb, "gfila") == 0) {
		ui_reply(sd, req, gfila_reply(sd));   // #834: fila do grupo
	} else if (strcmp(verb, "gfila-set") == 0) {
		unsigned int cid = 0;
		int32 slot = -1, on = 0;
		if (sscanf(rest, "%u %d %d", &cid, &slot, &on) < 3 || slot < 0 || slot >= CC_MAX_SLOTS) {
			ui_reply(sd, req, "erro|caçada invalida");
			return 0;
		}
		gfila_set(sd, cid, slot, on != 0);
		ui_reply(sd, req, gfila_reply(sd));
	} else if (strcmp(verb, "gfila-all") == 0) {
		// Todas as ativas (diárias e semanais em andamento) de quem está no grupo, sem mudar a ordem das já marcadas.
		std::vector<map_session_data*> todos{ sd };
		if (map_session_data* d = midgard::grupo_conexao_de(*sd); d != nullptr && d != sd)
			todos.push_back(d);
		s_mapiterator* iter = mapit_getallusers();   // membros do mesmo grupo
		for (map_session_data* x = (map_session_data*)mapit_first(iter); mapit_exists(iter); x = (map_session_data*)mapit_next(iter))
			if (x != sd && x->state.active && midgard::grupo_mesmo(*sd, *x) && std::find(todos.begin(), todos.end(), x) == todos.end())
				todos.push_back(x);
		mapit_free(iter);
		for (map_session_data* x : todos)
			for (int32 slot = 0; slot < CC_MAX_SLOTS; ++slot)
				if (cc_queueable(x, slot)) {
					const auto cur = gfila_list(sd);
					if (std::none_of(cur.begin(), cur.end(), [&](const GEntry& e) { return e.cid == x->status.char_id && e.slot == slot; }))
						gfila_set(sd, x->status.char_id, slot, true);
				}
		ui_reply(sd, req, gfila_reply(sd));
	} else if (strcmp(verb, "gfila-limpar") == 0) {
		gput(sd, "cc.gfila", "");
		ui_reply(sd, req, gfila_reply(sd));
	} else if (strcmp(verb, "gfila-iniciar") == 0) {
		if (pc_isdead(sd)) {
			ui_reply(sd, req, "erro|O personagem esta caido.");
			return 0;
		}
		g_prep.erase(sd->status.char_id);
		if (!gfila_next(sd, "inicio"))
			ui_reply(sd, req, "erro|Nenhuma cacada da fila do grupo esta em andamento (as completas ficam para entregar).");
		else
			ui_reply(sd, req, gfila_reply(sd));
	} else if (strcmp(verb, "fila-iniciar") == 0) {
		if (pc_isdead(sd)) {
			ui_reply(sd, req, "erro|O personagem esta caido.");
			return 0;
		}
		g_prep.erase(sd->status.char_id);
		if (!fila_next(sd, "inicio"))
			ui_reply(sd, req, "erro|Nenhuma cacada da fila esta em andamento (as completas ficam para entregar).");
		else
			ui_reply(sd, req, fila_reply(sd));
	} else if (strcmp(verb, "cacada") == 0) {
		// cacada <modo 1|2> <mapa> <slot|-1> <mob,mob,...|0>: liga o bot quando o teleporte das Caçadas chegar
		int32 mode = 0, slot = -1;
		char map[MAP_NAME_LENGTH_EXT] = "", mobs[200] = "";
		if (sscanf(rest, "%d %15s %d %199s", &mode, map, &slot, mobs) < 4 || (mode != 1 && mode != 2) || slot < -1 || slot >= CC_MAX_SLOTS) {
			ui_reply(sd, req, "erro|pedido de cacada invalido");
			return 0;
		}
		Pending p;
		p.map = map;
		p.mode = mode;
		p.slot = slot;
		p.mobs = parse_ids(mobs);
		p.until = gettick() + 30000;
		auto old = g_bots.find(sd->status.char_id);
		if (old != g_bots.end() && old->second.mode != Mode::None)
			stop(sd, old->second, nullptr);
		g_pending[sd->status.char_id] = p;
		ensure_timer();
		ui_reply(sd, req, "ok");
	} else if (strcmp(verb, "off") == 0) {
		desliga(sd, "pedido seu");
		ui_reply(sd, req, "ok|" + state_json(sd));
	} else if (strcmp(verb, "retomar-municao") == 0) {
		auto it = g_bots.find(sd->status.char_id);
		if (it != g_bots.end()) {
			it->second.ammo_manual = 0;
			it->second.ammo_set = 0;
			it->second.ammo_at = 0;
		}
		ui_reply(sd, req, "ok|" + state_json(sd));
	} else if (strncmp(verb, "perfil-", 7) == 0) {
		// perfil-salvar <nome> | perfil-aplicar <slug> | perfil-renomear <slug> <nome> | perfil-excluir <slug>
		std::string args = rest;
		while (!args.empty() && args.back() == ' ')
			args.pop_back();
		std::string a = args, b2;
		const std::string action = verb + 7;
		if (action == "renomear") {
			const size_t sp = args.find(' ');
			a = args.substr(0, sp);
			b2 = sp == std::string::npos ? "" : args.substr(sp + 1);
		}
		const std::string problem = prof_action(sd, action, a, b2);
		ui_reply(sd, req, problem.empty() ? "ok|" + state_json(sd) : "erro|" + problem);
	} else if (strcmp(verb, "menu") == 0) {
		if (atoi(rest) != 0) {
			g_menu[sd->status.char_id] = 0;
			ensure_timer();
		} else {
			g_menu.erase(sd->status.char_id);
		}
		ui_reply(sd, req, "ok");
	} else {
		ui_reply(sd, req, std::string("erro|verbo desconhecido: ") + verb);
	}
	return 0;
}

bool autocaca_test_begin(map_session_data* sd, int32 mob_id, const std::vector<uint16>& skills, bool full) {
	if (sd == nullptr || pc_isdead(sd))
		return false;
	const autocaca::NavGrid* g = autocaca::nav_grid(sd->m);
	if (g == nullptr)
		return false;
	autocaca::Bot& b = autocaca::start(sd, autocaca::Mode::Hunt);
	b.treino = true;   // fora do Resumo da Caça
	autocaca::load_cfg(sd, b);
	autocaca::explore_init(b, *g);
	b.want = { mob_id };
	b.ignore.clear();
	b.hunt_mvp = true;   // o dummy pode ser MVP
	b.defend = false;
	if (!full) {
		b.skills.clear();
		for (uint16 id : skills) {
			autocaca::SkillSlot s;
			s.id = id;
			b.skills.push_back(s);
		}
		b.atk_mode = skills.empty() ? 0 : 2;   // so a skill da etapa (ou so o basico)
		b.rot = 0;
	}
	autocaca::push_status(sd);
	return true;
}

std::vector<uint16> autocaca_rotation(map_session_data* sd) {
	std::vector<uint16> out;
	if (sd == nullptr)
		return out;
	autocaca::Bot b;
	autocaca::load_cfg(sd, b);
	for (const autocaca::SkillSlot& s : b.skills)
		if (s.on && s.id != 0 && std::find(out.begin(), out.end(), s.id) == out.end())
			out.push_back(s.id);
	return out;
}

std::string autocaca_test_caca(map_session_data* sd, int64 now) {
	using namespace autocaca;
	mvph_step(static_cast<t_tick>(now));
	pending_step(static_cast<t_tick>(now));
	const auto it = g_mvph.find(sd->status.char_id);
	if (it == g_mvph.end())
		return "-|||" + mvph_reply(sd);
	return std::to_string(it->second.phase) + "|" + it->second.cur.map + "|" + join_ids(it->second.mobs) + "|" + mvph_reply(sd);
}

void autocaca_test_want(map_session_data* sd, const std::vector<int32>& want) {
	if (auto it = autocaca::g_bots.find(sd->status.char_id); it != autocaca::g_bots.end()) {
		it->second.want = want;
		it->second.treino = false;
	}
}

std::string autocaca_test_lista(map_session_data* sd, const char* nova) {
	using namespace autocaca;
	if (nova != nullptr) {
		cfg_put_str(sd, map_key(sd->m), nova);
		cfg_put_int(sd, "cfg.ignv", 0);
	}
	const std::string ign = join_ids(ign_mapa(sd));
	const auto it = g_bots.find(sd->status.char_id);
	return ign + "|" + (it != g_bots.end() ? join_ids(it->second.want) : "") + "|" + std::to_string(cfg_int(sd, "cfg.mvp", 0));
}

std::string autocaca_test_placar(map_session_data* sd) {
	const auto it = autocaca::g_bots.find(sd->status.char_id);
	return it == autocaca::g_bots.end() ? "" : std::to_string(it->second.kills) + "|" + std::to_string(it->second.target) + "|" + it->second.state;
}

void autocaca_test_noele(map_session_data* sd, uint16 id) {
	if (const auto it = autocaca::g_bots.find(sd->status.char_id); it != autocaca::g_bots.end())
		for (autocaca::SkillSlot& s : it->second.skills)
			s.noele = s.noele || s.id == id;
}

std::string autocaca_test_peso(map_session_data* sd) {
	const auto it = autocaca::g_bots.find(sd->status.char_id);
	mob_data* md = it != autocaca::g_bots.end() ? map_id2md(it->second.target) : nullptr;
	if (md == nullptr)
		return "sem alvo";
	const autocaca::Bot& b = it->second;
	autocaca::Worth w[autocaca::MAX_ATK_SKILLS];
	const size_t n = std::min(b.skills.size(), autocaca::MAX_ATK_SKILLS);
	autocaca::weigh(sd, b, md, n, w);
	std::string o = b.by_dmg ? "dano" : "lista";
	for (size_t k = 0; k < n; ++k)
		o += " " + std::to_string(b.skills[k].id) + ":" + std::to_string(w[k].dmg) + "/" + std::to_string(w[k].val) + "/" + std::to_string(w[k].busy) + "ms/" + std::to_string(w[k].cd) + (w[k].known ? "" : "?");
	return o;
}

std::string autocaca_test_diag(map_session_data* sd) {
	std::string o;
	if (const auto it = autocaca::g_bots.find(sd->status.char_id); it != autocaca::g_bots.end())
		for (const auto& [id, d] : it->second.diag) {
			o += (o.empty() ? "" : " ") + std::to_string(id) + ":" + std::to_string(d.casts) + "(";
			for (int32 w = 0; w < autocaca::WHY_COUNT; ++w)
				if (d.why[w] > 0)
					o += std::to_string(w) + "x" + std::to_string(d.why[w]) + " ";
			o += ")";
		}
	return o;
}

std::string autocaca_test_sugerir(map_session_data* sd, bool measured, bool prep) {
	autocaca::cfg_put_str(sd, "prep.cfg", prep ? "1:3:1:1:0:0" : "0:3:0:0:0:0");
	return autocaca::suggest_json(sd, measured);
}

std::string autocaca_test_turno(map_session_data* sd, int64 mais) {
	auto it = autocaca::g_bots.find(sd->status.char_id);
	if (it == autocaca::g_bots.end())
		return "";
	const t_tick now = gettick() + mais;
	autocaca::step(sd, it->second, now);
	autocaca::dungeon_freio(sd, it->second, now);
	return it->second.state;
}

void autocaca_test_end(map_session_data* sd) {
	if (sd == nullptr)
		return;
	auto it = autocaca::g_bots.find(sd->status.char_id);
	if (it != autocaca::g_bots.end() && it->second.mode != autocaca::Mode::None)
		autocaca::stop(sd, it->second, nullptr);
}

bool autocaca_grupo_cacar(map_session_data* sd, bool seguir) {
	if (sd == nullptr)
		return false;
	const autocaca::NavGrid* g = autocaca::nav_grid(sd->m);
	struct map_data* md = map_getmapdata(sd->m);
	if (g == nullptr || md == nullptr || md->getMapFlag(MF_TOWN))
		return false;
	autocaca::papel_usar(sd, "membro");   // #806: bot do grupo caça com o perfil de membro
	autocaca::Bot& b = autocaca::start(sd, autocaca::Mode::Hunt);
	b.grupo_seguir = seguir;
	b.grupo = true;
	autocaca::load_cfg(sd, b);
	autocaca::explore_init(b, *g);
	autocaca::push_status(sd);
	return true;
}

void autocaca_grupo_foco(map_session_data* sd, const std::vector<int32>& mobs) {
	const auto it = sd != nullptr ? autocaca::g_bots.find(sd->status.char_id) : autocaca::g_bots.end();
	if (it != autocaca::g_bots.end() && it->second.mode == autocaca::Mode::Hunt && it->second.grupo && it->second.want != mobs)
		it->second.want = mobs;
}

bool autocaca_grupo_assumir(map_session_data* sd, bool seguir) {
	if (sd == nullptr)
		return false;
	auto it = autocaca::g_bots.find(sd->status.char_id);
	if (it == autocaca::g_bots.end() || it->second.mode != autocaca::Mode::Hunt)
		return false;
	// #823: o bot de membro vira o seu, sem desligar: deixa de seguir o líder e de obedecer à coleira do grupo, e continua
	// com a configuração que já usa (o papel "membro") até você escolher no cartão.
	it->second.grupo = false;
	// #835: com um seguido escolhido (subgrupo), continua atrás dele mesmo com você no controle; senão larga o "Seguir"
	it->second.grupo_seguir = seguir;
	it->second.follow = seguir || autocaca::cfg_int(sd, "grp.seguir", 0) != 0;
	autocaca::push_status(sd);
	return true;
}

void autocaca_papel(map_session_data* sd, const char* papel) {
	if (sd != nullptr && papel != nullptr)
		autocaca::papel_usar(sd, papel);
}

/// #842: a fila do grupo é feita pelo bot de quem você controla. Na troca, ela sai de quem você deixa (true = ele a fazia,
/// parado na parada ou a caminho dela) e passa para quem você assume (`autocaca_gfila_continuar`). Antes ficava presa a
/// quem a iniciou: o bot dele voltava como membro comum e a parada terminava sem ir para a próxima.
bool autocaca_gfila_largar(map_session_data* sd) {
	if (sd == nullptr)
		return false;
	const int32 cid = sd->status.char_id;
	const bool fazia = autocaca::g_gstop.count(cid) > 0 && autocaca::gfila_rodando(cid);   // #867: parada velha (pausada) não vai junto
	autocaca::g_gstop.erase(cid);
	auto pend = autocaca::g_pending.find(cid);
	if (pend != autocaca::g_pending.end() && pend->second.slot == autocaca::GRUPO_SLOT)
		autocaca::g_pending.erase(pend);
	auto prep = autocaca::g_prep.find(cid);
	if (prep != autocaca::g_prep.end() && prep->second.cc_slot == autocaca::GRUPO_SLOT)
		autocaca::g_prep.erase(prep);
	return fazia;
}

bool autocaca_gfila_continuar(map_session_data* sd) {
	return sd != nullptr && autocaca::gfila_next(sd, "troca de personagem");
}

bool autocaca_mapa_ok(int16 m) { return autocaca::nav_grid(m) != nullptr; }

bool autocaca_grupo_guardar(map_session_data* sd) {
	if (sd == nullptr)
		return false;
	const autocaca::NavGrid* g = autocaca::nav_grid(sd->m);
	struct map_data* md = map_getmapdata(sd->m);
	if (g == nullptr || md == nullptr || md->getMapFlag(MF_TOWN))
		return false;
	autocaca::papel_usar(sd, "membro");
	autocaca::Bot& b = autocaca::start(sd, autocaca::Mode::Hunt);
	b.grupo_seguir = b.grupo = b.guarda = true;
	autocaca::load_cfg(sd, b);
	autocaca::explore_init(b, *g);
	b.state = "guardando a posicao";
	return true;
}

bool autocaca_grupo_alvo(map_session_data* sd, int32 gid) {
	auto it = sd != nullptr ? autocaca::g_bots.find(sd->status.char_id) : autocaca::g_bots.end();
	mob_data* md = map_id2md(gid);
	if (it == autocaca::g_bots.end() || it->second.mode != autocaca::Mode::Hunt || md == nullptr || md->m != sd->m || md->status.hp == 0)
		return false;
	autocaca::set_target(it->second, md, true, gettick());
	return true;
}

int32 autocaca_alvo(const map_session_data* sd) {
	if (sd == nullptr)
		return 0;
	const auto it = autocaca::g_bots.find(sd->status.char_id);
	if (it != autocaca::g_bots.end() && it->second.mode == autocaca::Mode::Hunt && it->second.target != 0)
		return it->second.target;
	return sd->ud.target;
}

bool autocaca_missao_cacar(map_session_data* sd, int32 tipo, const std::string& lista, int32 modo, bool reserva) {
	using namespace autocaca;
	if (sd == nullptr || tipo < HUNT_MVP || tipo > HUNT_ABATES || (tipo == HUNT_ABATES ? parse_maps(lista).empty() : parse_ids(lista).empty()))
		return false;
	auto old = g_bots.find(sd->status.char_id);
	if (old != g_bots.end() && old->second.mode != Mode::None)
		stop(sd, old->second, nullptr);
	MvpHunt h;
	h.tipo = tipo;
	h.missao = true;
	h.modo = modo == 1 ? 1 : 2;
	h.reserva = reserva;
	h.lista = lista;
	g_mvph[sd->status.char_id] = h;
	ensure_timer();
	return true;
}

int32 autocaca_missao_fase(int32 char_id) {
	const auto it = autocaca::g_mvph.find(char_id);
	return it != autocaca::g_mvph.end() && it->second.missao ? it->second.phase : -1;
}

int32 autocaca_missao_alvo(int32 char_id) {
	const auto it = autocaca::g_mvph.find(char_id);
	return it != autocaca::g_mvph.end() && it->second.missao && it->second.phase == 1 ? it->second.cur.mob : 0;
}

bool autocaca_em_movimento(int32 char_id) {
	return autocaca_is_hunting(char_id) || autocaca::g_pending.count(char_id) > 0 || autocaca::g_prep.count(char_id) > 0;
}

void autocaca_fim_dungeon(map_session_data* sd) {
	if (sd != nullptr)
		autocaca::desliga(sd, "a dungeon terminou");
}

void autocaca_missao_parar(map_session_data* sd) {
	if (sd == nullptr)
		return;
	const int32 cid = sd->status.char_id;
	if (const auto it = autocaca::g_mvph.find(cid); it != autocaca::g_mvph.end() && it->second.missao)
		autocaca::g_mvph.erase(it);
	if (sd->fd != 0)
		return;   // com voce no controle, o bot dele e o seu
	autocaca::g_pending.erase(cid);
	autocaca::g_prep.erase(cid);
	autocaca_grupo_parar(sd);
}

void autocaca_grupo_parar(map_session_data* sd) {
	if (sd == nullptr)
		return;
	auto it = autocaca::g_bots.find(sd->status.char_id);
	if (it != autocaca::g_bots.end() && it->second.mode != autocaca::Mode::None)
		autocaca::stop(sd, it->second, nullptr);
}

/// #867: o Auto Caça de `char_id` está num ciclo (caçando, indo para uma caçada, no preparo ou na caça de MVP)?
bool autocaca_em_ciclo(int32 char_id) {
	return autocaca::resumo_in_cycle(char_id);
}

const char* autocaca_estado(int32 char_id) {
	auto it = autocaca::g_bots.find(char_id);
	if (it == autocaca::g_bots.end() || it->second.mode == autocaca::Mode::None)
		return "";
	return it->second.grupo && it->second.cheia ? "mochila cheia" : it->second.state;
}

int32 autocaca_cheia(const map_session_data* sd) {
	auto it = sd != nullptr ? autocaca::g_bots.find(sd->status.char_id) : autocaca::g_bots.end();
	if (it == autocaca::g_bots.end() || it->second.mode == autocaca::Mode::None || !it->second.grupo || !it->second.cheia)
		return 0;
	const bool trava = sd->max_weight > 0 && static_cast<int64>(sd->weight) * 100 / sd->max_weight >= autocaca::PESO_TRAVA;
	return 1 | (trava ? 2 : 0) | (it->second.sem_saida ? 4 : 0);
}

bool autocaca_food_free(const map_session_data* sd, uint32 item) {
	return autocaca::buff_free(sd, item_db.find(item).get());
}

bool autocaca_is_hunting(int32 char_id) {
	auto it = autocaca::g_bots.find(char_id);
	return it != autocaca::g_bots.end() && it->second.mode == autocaca::Mode::Hunt;
}

void autocaca_on_player_walk(map_session_data* sd) {
	if (sd == nullptr)
		return;
	auto it = autocaca::g_bots.find(sd->status.char_id);
	if (it != autocaca::g_bots.end() && it->second.mode != autocaca::Mode::None)
		it->second.player_walk = true;
}

void autocaca_on_player_action(map_session_data* sd, bool attack) {
	if (sd == nullptr || !attack)
		return;
	auto it = autocaca::g_bots.find(sd->status.char_id);
	if (it != autocaca::g_bots.end() && it->second.mode != autocaca::Mode::None)
		it->second.player_attack = true;
}

bool autocaca_blocks_chase(const map_session_data& sd) {
	auto it = autocaca::g_bots.find(sd.status.char_id);
	if (it == autocaca::g_bots.end() || it->second.mode != autocaca::Mode::Hunt)
		return false;
	const autocaca::Bot& b = it->second;
	// Na pausa manual o ataque que segue correndo e o do bot, a menos que voce tenha mandado atacar.
	return DIFF_TICK(b.manual_until, gettick()) <= 0 || !b.player_attack;
}

bool autocaca_blocks_touch(map_session_data* sd, const npc_data* nd) {
	if (sd == nullptr || nd == nullptr)
		return false;
	auto it = autocaca::g_bots.find(sd->status.char_id);
	if (it == autocaca::g_bots.end() || it->second.mode != autocaca::Mode::Hunt)
		return false;
	autocaca::Bot& b = it->second;
	if (b.player_walk || b.portal_go >= 0 || b.sportal_go)
		return false;  // voce clicou para andar ate ali, ou o bot esta atravessando de proposito (#130, #492 portal de script)
	const t_tick now = gettick();
	if (DIFF_TICK(b.manual_until, now) > 0)
		return false;  // pausa manual: voce no comando (#620)
	// #620: so o portal onde esta o alvo. Atacando o alvo colado no portal, o caminho pisa nele; qualquer outro portal
	// (inclusive os que o bot atravessa para chegar ao alvo, como no labirinto) fica livre.
	const int32 gid = b.target != 0 ? b.target : b.goal_mob;
	if (gid == 0)
		return false;
	const mob_data* md = map_id2md(gid);
	if (md == nullptr || md->m != nd->m || status_isdead(*md))
		return false;
	int32 xs = 0, ys = 0;
	if (nd->subtype == NPCTYPE_WARP) {
		xs = nd->u.warp.xs;
		ys = nd->u.warp.ys;
	} else if (nd->subtype == NPCTYPE_SCRIPT) {
		xs = nd->u.scr.xs;
		ys = nd->u.scr.ys;
	}
	constexpr int32 TOUCH_GAP = 2;
	if (md->x < nd->x - xs - TOUCH_GAP || md->x > nd->x + xs + TOUCH_GAP || md->y < nd->y - ys - TOUCH_GAP || md->y > nd->y + ys + TOUCH_GAP)
		return false;
	const bool warp = nd->subtype == NPCTYPE_WARP;
	if (warp && (b.touch_warn == 0 || DIFF_TICK(now, b.touch_warn) >= 10000)) {
		b.touch_warn = now;
		autocaca::say(sd, "[Auto Caca] portal bloqueado: o alvo esta nele. Clique no portal para entrar.");
	}
	return true;
}

bool autocaca_is_driving(int32 char_id) {
	auto it = autocaca::g_bots.find(char_id);
	return it != autocaca::g_bots.end() && it->second.mode == autocaca::Mode::Hunt
		&& DIFF_TICK(it->second.manual_until, gettick()) <= 0;
}
