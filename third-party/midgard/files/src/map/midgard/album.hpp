// Midgard -- Álbum de Cartas (DEC-29): coleção de cartas da conta, no lugar do mod item-collection-ui.
// Catálogo: toda carta de monstro do item_db (Type Card, não encantamento, "Card" no nome), 1.548 no renewal.
// Tier pelo monstro que derruba (o de mapa primeiro): 1 normal, 2 chefe, 3 MVP. Sem monstro: MVP se "(MVP)" no nome, senão normal.
// Onde vai (equip da carta): 0 arma, 1 armadura, 2 escudo, 3 capa, 4 calçado, 5 cabeça, 6 acessório, 7 outra.
// Origem (bits): 1 monstro de mapa, 2 monstro fora de mapa (instância/evento/script), 4 caixa (item_group), 8 barracas da população.
//   Natural = 1, 2 ou 4. Só 8 ou nada = "sem fonte natural" (a janela mostra à parte).
//   @albui <req> cat          -> ok|[[carta,tier,onde vai,origem]]
//   @albui <req> here         -> ok|{"map":"mapa atual","cards":[ids das cartas dos monstros locais, inclusive MVPs das Caçadas]}
//   @albui <req> cfg          -> ok|{"need":[0,n,c,m],"fee":[depósito,saque],"extras":0|1,"max":n,"mult":[0,1,2,3],"per":[...],"marks":[...],"mvp":[...],"gm":0|1}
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
//   Só GM (nível 99). Toda mudança vale na hora para quem está no jogo.
// Migração (#156): o passo 18 do schema traz o álbum do item-collection-ui na primeira subida. Só GM:
//   @albui <req> migrate_check | migrate -> ok|{"accounts","cards","copies","complete","kept","raised","outside":[fora do catálogo],"combos":ativos no mod,"written":0|1}
//   migrate grava o maior valor entre mod e Álbum (nunca baixa). Combos do mod não migram (ids diferentes).
// Combos (#155): ativo e completo soma a lista de bônus e roda o script avançado (como o de um item).
//   @albui <req> combo on|off <id>                              -> ok|{"active":[combo]}   (on só com as cartas no álbum)
//   @albui <req> combo save <id|0> <cópias> <cartas> <pares|-> <nome> -> ok|{"id":n}       (só GM; 0 cria, id >= 1000)
//   @albui <req> combo script <id> <parte> <total> <hex|->       -> ok|...                  (só GM; até 440 letras; com erro não muda)
//   @albui <req> combo del <id>                                  -> ok|{"id":n}             (só GM; some para todas as contas) Módulo 'album', ligado por padrão. Chaves: need_1..3, mult_1..3, fee_dep, fee_wd, extras, max, per_0..7, marks, mvp.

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

}  // namespace midgard

#endif  // MIDGARD_ALBUM_HPP
