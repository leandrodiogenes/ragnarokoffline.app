// Midgard -- Álbum de Cartas (DEC-29): coleção de cartas da conta, no lugar do mod item-collection-ui.
// Catálogo: toda carta de monstro do item_db (Type Card, não encantamento, "Card" no nome), 1.548 no renewal.
// Tier pelo monstro que derruba (o de mapa primeiro): 1 normal, 2 chefe, 3 MVP. Sem monstro: MVP se "(MVP)" no nome, senão normal.
// Onde vai (equip da carta): 0 arma, 1 armadura, 2 escudo, 3 capa, 4 calçado, 5 cabeça, 6 acessório, 7 outra.
// Origem (bits): 1 monstro de mapa, 2 monstro fora de mapa (instância/evento/script), 4 caixa (item_group), 8 barracas da população.
//   Natural = 1, 2 ou 4. Só 8 ou nada = "sem fonte natural" (a janela mostra à parte).
//   @albui <req> cat          -> ok|[[carta,tier,onde vai,origem]]
//   @albui <req> here         -> ok|{"map":"mapa atual","cards":[ids das cartas dos monstros locais, inclusive MVPs das Caçadas]}
//   @albui <req> cfg          -> ok|{"need":[0,n,c,m],"fee":[depósito,saque],"extras":0|1,"max":n,"combos":limite de ativos,"mult":[0,1,2,3],"per":[...],"marks":[...],"mvp":[...],"gm":0|1}
//   @albui <req> list         -> ok|{"have":{carta:cópias},"bag":{carta:qtd},"zeny":z,"active":[combo],"now":[[bônus,valor]]}
//   @albui <req> get <carta>  -> ok|{"mobs":[[monstro,nível,MVP 0|1,chance em 0,01%,[["mapa",qtd,dá para teleportar]],chance com os bônus do personagem]],"src":origem,"boxes":n,"shop":[menor,maior]}
//   @albui <req> combos       -> ok|[[combo,"nome",[cartas],cópias,[[bônus,valor]],"script"]]
//   @albui <req> dep <carta> <n>          -> ok|{"have":n,"bag":n,"zeny":z,"text":"..."}   cobra fee_dep por cópia
//   @albui <req> depm <carta>:<n>,...     -> ok|{"zeny":z,"text":"..."}                     tudo ou nada
//   @albui <req> wd <carta> <n>           -> ok|{"have":n,"bag":n,"zeny":z,"text":"..."}   cobra fee_wd por cópia; a carta vai para a mochila
//   Só entram cartas da mochila não vinculadas, não alugadas e não favoritas. Teto: a meta, ou `max` com `extras` ligado.
//   Cada operação salva o personagem e só então grava `midgard_album` (evento album.deposit, album.deposit_many ou album.withdraw).
// Bônus (#154): cada carta completa dá per_<onde vai> × mult_<tier>; marks por cartas completas; mvp por cartas de MVP completas (drop fica aqui).
//   Listas em value_str, por índice de tipo (KINDS no .cpp = KINDS da janela): "tipo:valor,..." e "n=tipo:valor,...;n=...".
//   @albui <req> cfg base <n> <c> <m> <xn> <xc> <xm> <taxa dep> <taxa saque> <extras 0|1> <max> | cfg per <0..7> <pares|-> | cfg marks|mvp <texto|-> | cfg reset
//   @albui <req> cfg combos <n>   -> limite de combos ativos por conta (#1478; padrão 4; combo pausado também ocupa vaga)
//   @albui <req> cfg extra <evo_2> <evo_3> <dia_ini> <dia_fim> <fuso> <dust_1..4>   -> (#1490) % do combo nível 2 e 3; hora em que o dia começa e acaba,
//     com o fuso do jogador (o servidor é UTC); Dust que o MVP dá pelo nível (até 99, 149, 199 e daí em diante). Vem no cfg como "extra":[9 números]
//   Só GM (nível 99). Toda mudança vale na hora para quem está no jogo.
// Migração (#156): o passo 18 do schema traz o álbum do item-collection-ui na primeira subida. Só GM:
//   @albui <req> migrate_check | migrate -> ok|{"accounts","cards","copies","complete","kept","raised","outside":[fora do catálogo],"combos":ativos no mod,"written":0|1}
//   migrate grava o maior valor entre mod e Álbum (nunca baixa). Combos do mod não migram (ids diferentes).
// Nível do combo (#1490, DEC-76): 2 com toda carta comum e de chefe completa, 3 com o dobro; os bônus de atributo e de dano (`grows`) sobem evo_2 e evo_3 %.
// Combos (#155): ativo e completo soma a lista de bônus e roda o script avançado (como o de um item).
//   @albui <req> combo on|off <id>                              -> ok|{"active":[combo]}   (on só com as cartas no álbum e com vaga no limite `combos`)
//   @albui <req> combo save <id|0> <cópias> <cartas> <pares|-> <nome> -> ok|{"id":n}       (só GM; 0 cria, id >= 1000)
//   @albui <req> combo script <id> <parte> <total> <hex|->       -> ok|...                  (só GM; até 440 letras; com erro não muda)
//   @albui <req> combo del <id>                                  -> ok|{"id":n}             (só GM; some para todas as contas) Módulo 'album', ligado por padrão. Chaves: need_1..3, mult_1..3, fee_dep, fee_wd, extras, max, combos, per_0..7, marks, mvp.

#ifndef MIDGARD_ALBUM_HPP
#define MIDGARD_ALBUM_HPP

#include <common/cbasetypes.hpp>
#include <common/mmo.hpp>

#include <map>
#include <string>

class map_session_data;

namespace midgard {

enum e_album_source : int32 { ALBUM_MAP = 1, ALBUM_MOB = 2, ALBUM_BOX = 4, ALBUM_SHOP = 8, ALBUM_NATURAL = ALBUM_MAP | ALBUM_MOB | ALBUM_BOX };

void album_init();
void album_final();
/// 0 = não é carta do álbum; 1 a 3 = tier. Usado pela Oficina de Cartas e pela Reciclagem.
int32 album_tier(t_itemid id);
/// Nomes dos combos que ainda pedem esta carta (já escapados para JSON), separados por ", "; vazio se nenhum.
std::string album_combo_need(map_session_data* sd, t_itemid id);
/// Cópias para completar uma carta do tier (1 a 3).
int32 album_need(int32 tier);
/// Cópias guardadas no Álbum pela conta do personagem. false se o Álbum está desligado.
bool album_copies(map_session_data* sd, std::map<t_itemid, int32>& out);
/// Bits de origem da carta (0 = sem fonte); -1 se não está no catálogo.
int32 album_source(t_itemid id);
/// Soma os bônus da conta. Chamado pelo status_calc_pc_sub (e pelo Compêndio); não acessa SQL.
void album_bonus(map_session_data& sd);
int32 album_ui(const int32 fd, map_session_data* sd, const char* message);
/// A base de chefes mudou (#411, chefes.hpp): refaz o tier das cartas e recalcula quem está no jogo.
void album_chefes_changed();
/// É dia para o jogador nesta hora? Combos de dia e de noite (#1490).
bool album_dia(int64 unix_time);
/// Um drop foi editado no jogo (#942): refaz de onde cada carta vem. O tier continua o dos drops do jogo (DEC-40).
void album_drops_changed();
/// Mudou quais monstros criados no editor contam no Álbum, ou o que eles derrubam (#1139, #1052).
void album_created_changed();

// ------------------------------------------------------------------ celebração de carta (épico 29, #413)
// Toda carta do Álbum que entra na mochila passa pelo pc_additem; só as de fonte permitida avisam o client, que mostra a celebração
// (patches/CartaCelebra.js). Lista de fontes PERMITIDAS, não de exceções: sistema novo que mova carta fica em silêncio.
//   drop   origin_scope "mob_drop" (autoloot, chão com monstro, Auto Caça, party)  ref = monstro
//   mvp    origin_scope "mvp" (prêmio de MVP direto na mochila)                    ref = monstro
//   steal  origin_scope "steal"                                                     ref = monstro
//   box    script de item (caixa, álbum de cartas: getgroupitem)                    ref = item usado
//   bounty NPC BountyUIController (meta do Bounty Marker)
//   frag   NPC cacadas_ctrl (fragmentos das Caçadas; hoje de MVP, de chefe já sai certo: o tier vem da carta)
//   group  loot achado pelos companions (CompanionLife com @mg_loot)
//   market loja de rua (LOG_TYPE_VENDING: Mercado Central)
// Fica de fora: Kafra e Caixa de Itens (STORAGE), retirar do Álbum, Card Remover e Oficina (NPC/OTHER), troca, correio, GM,
// carta largada e pega de volta ("ground"). Mensagem:
//   @@event carta <carta> <tier 1-3> <fonte> <ref> <chance base> <chance com bônus> <abates> <no Álbum> <meta> <nova 0|1> <qtd>
//   chances em 0,01% (0 = sem chance a mostrar); abates do monstro pela conta (Bestiário), já com o abate atual.

/// Fonte da carta pela origem do item, ou nullptr (não celebra). `npc` = exname do NPC do script ("" se não há); `item_script` =
/// o script é de um item usado; `group_loot` = @mg_loot ligado (companions). Sem estado: o autoteste chama direto.
const char* album_card_source(uint32 log_type, const char* scope, const char* npc, bool item_script, bool group_loot);
/// Linha do @@event para a carta que acabou de entrar na posição `idx` (vazio = não celebra). O pc_additem chama album_card_gained.
std::string album_card_event(map_session_data* sd, int32 idx, int32 amount, uint32 log_type);
void album_card_gained(map_session_data* sd, int32 idx, int32 amount, uint32 log_type);
/// Abate ainda não contado (mob_dead antes do bestiary_kill): o número do abate mostrado soma 1.
class album_kill_pending {
public:
	album_kill_pending();
	~album_kill_pending();
	album_kill_pending(const album_kill_pending&) = delete;
	album_kill_pending& operator=(const album_kill_pending&) = delete;
};

}  // namespace midgard

#endif  // MIDGARD_ALBUM_HPP
