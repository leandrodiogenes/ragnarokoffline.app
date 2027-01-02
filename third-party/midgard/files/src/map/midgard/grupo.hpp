// Midgard -- Grupo de personagens da conta (épico 55), F0 (#786): teste técnico da troca ao vivo.
// Estudo e fases: ro-source/docs/grupo-personagens/ESTUDO.md.
//
// O que a F0 prova, só no servidor e só para GM (nível de grupo 99):
//   @grupo carregar <nome|char_id>  põe no mapa, ao seu lado, um personagem de OUTRA conta, sem client
//                                   (mesmo caminho do rAthena para religar as lojas do @autotrade: chrif_authreq(sd, true)).
//   @grupo trocar <nome|char_id>    passa a sua conexão para esse personagem. O que você controlava fica no mapa, sem client.
//   @grupo chamar                   traz para o seu lado todo membro sem client (de qualquer mapa).
//   @grupo soltar <nome|char_id|todos>  tira do jogo (salva e sai) membro sem client.
//   @grupo lista                    quem está no grupo, onde e quem tem a conexão.
//
// Por que outra conta: no rAthena o id do jogador no mapa é o id da conta (pc_setnewpc: sd->id = account_id) e o
// char-server guarda um personagem online por conta (online_char_db). Dois personagens da mesma conta não ficam no
// mapa juntos. A F1 (#787) cria as contas ligadas; a F0 usa contas que já existem.
//
// A troca (timer, fora do clif_parse: o laço de pacotes do clif_parse guarda o sd do começo):
//   1. confere os dois (mesmo mapa, sem NPC, troca, loja, Kafra, conjuração; o novo vivo e carregado);
//   2. cur.fd = 0, nxt.fd = fd, session[fd]->session_data = &nxt; a chave de ofuscação, a língua e o grupo de GM
//      seguem a conexão (o membro sem client fica no grupo 0, que é o que o char-server dá a quem entra sem client);
//   3. manda ao client ZC_AID (0x283, o client troca Session.AID) e `@@event grupo troca <visual>` (GrupoTroca.js
//      troca o "eu" da tela); depois pc_setpos no mesmo lugar com connect_new = 1: o client recarrega o mapa e o
//      LoadEndAck manda a ficha inteira do novo (mochila, equipamento, skills, atalhos, status) e roda o OnPCLoginEvent.
//
// Ganchos (scripts/apply-midgard.py): intif.cpp (TABLE_CART do personagem sem client: grupo_loaded antes do timer de
// loja do autotrade) e map.cpp (map_quit: grupo_on_quit). Sair do jogo com a conexão tira o grupo inteiro junto.
//
// Config (`@midgard set grupo <chave> <valor>` ou a janela do Grupo):
//   nivel_dif  (#864) diferença máxima de nível base no grupo para alguém NOVO entrar (carregar); 0 = sem limite.
//              Quem já está no grupo continua, mesmo passando, e a volta do grupo no login não confere o limite.
//              `@grupoui nivel <n>` grava; o estado manda em o.nivel.
//   exp_dif    (#1737) diferença máxima de nível base, entre quem da party está no jogo, para dividir a EXP igual; padrão 15, 0 = sem limite.
//              Quem confere é o char-server (`party_share_level`): o valor vai para ele ao mudar e a cada conexão (grupo_exp_limite).
//              `@grupoui expnivel <n>` grava; o estado manda em o.expnivel.

#ifndef MIDGARD_GRUPO_HPP
#define MIDGARD_GRUPO_HPP

#include <string>
#include <vector>

#include <common/cbasetypes.hpp>

class map_session_data;
struct item;
struct mob_data;

namespace midgard {

/// Contas ligadas (F1, #787): a conta principal de uma conta de login. Conta sem ligação (a principal, ou uma conta real de
/// outra pessoa) devolve ela mesma. Tudo que é "da conta" (Kafra, variáveis #, Legado, Álbum...) deve usar isto, não o
/// `sd->status.account_id` (F1b-F1d, #795-#797). Tabela `midgard_grupo_conta` (schema v32), gravada só por tools/grupo_contas.py.
uint32 conta_principal(uint32 account_id);
uint32 conta_de(const map_session_data& sd);
/// Contas de login de uma conta principal, para `account_id IN (...)` (a própria principal primeiro). Ex.: "2000000,2000009".
std::string contas_sql(uint32 principal);
/// #816: "FIELD(...) = 0, FIELD(...), " para pôr no ORDER BY a ordem dos personagens da conta (#MG_ORDEM$), ou "".
std::string ordem_sql(map_session_data& sd);

/// Variável de conta `#` mudou num personagem (pc_setregistry / pc_setregistry_str, #795): o mesmo valor vai para a
/// memória dos outros personagens online da mesma conta principal (o cash e os pontos Kafra também nos campos do sd).
/// Sem isso, cada um salvaria a sua cópia e o último apagaria o que o outro fez.
void grupo_reg_changed(map_session_data& sd, int64 reg, int64 val);
void grupo_reg_changed_str(map_session_data& sd, int64 reg, const char* val);

/// Pode mexer na Kafra fechada (Auto Store, #796)? Só quem tem a conexão, ou quem está sozinho na conta principal.
/// O char-server grava e lê a Kafra das contas ligadas na principal (src/char/grupo_contas.hpp); com dois personagens
/// mexendo, cada um salvaria a sua cópia.
bool grupo_kafra_livre(const map_session_data& sd);

/// Outro personagem da mesma conta principal está online (a Kafra e as páginas têm mais de uma cópia na memória).
/// storage_premiumStorage_load usa para sempre ler a página do banco: o rAthena reabria a última página da memória, e a cópia
/// velha gravada por cima desfez a retirada de outro personagem (item duplicou no teste de 2026-12-17).
bool grupo_kafra_compartilhada(const map_session_data& sd);

/// storage_storageopen: com outro personagem da mesma principal online, a Kafra é lida do banco antes de abrir (#796).
/// true = pediu ao char-server; quem chamou não abre agora (grupo_kafra_chegou abre quando a cópia chegar).
bool grupo_kafra_abrir(map_session_data& sd);
/// intif, Kafra principal recebida do char-server: abre se foi pedida pelo grupo_kafra_abrir.
void grupo_kafra_chegou(map_session_data& sd);

/// Auto Caça (#789): o "líder" de um membro sem client no modo Seguir = quem tem a conexão do grupo, no mesmo mapa.
/// nullptr fora do grupo, com a conexão ou em outro mapa. Não precisa de party.
map_session_data* grupo_lider_de(const map_session_data& sd);

/// Os dois estão no mesmo grupo de personagens, ou na mesma missão (#1738: com moradores do lounge) (#792: o Auto Caça configura um membro pela sua conexão).
bool grupo_mesmo(const map_session_data& a, const map_session_data& b);
/// #1604: `dono` cuida do grupo de `s`: é dele, ou joga com um morador do lounge enquanto o grupo descansa (a visita). Para configurar
/// e tocar as missões, também dos moradores (#1738); para lutar junto (loot, buffs, caçadas, dungeon) vale o `grupo_mesmo`, que a visita não passa.
bool grupo_cuida(const map_session_data& dono, const map_session_data& s);
/// Dungeons próprias (#1415): todos os personagens carregados do grupo, com `sd` primeiro (sozinho = só ele).
std::vector<map_session_data*> grupo_membros(map_session_data& sd);
/// Traz para o lado de `sd` os membros sem client, como o Chamar da janela. Quantos vieram.
int32 grupo_chamar(map_session_data& sd);
/// Épico 56 (#830): quem do grupo de `sd` tem a conexão agora (você), ou nullptr sem grupo. Vale também para o morador em missão (#1738).
map_session_data* grupo_conexao_de(const map_session_data& sd);

/// @grupoui <req> desligar <cid> (saída de emergência: volta à conta principal na próxima seleção; também `@grupo desligar <nome>`) |
/// @grupoui <req> ligar <cid> (#811: liga um personagem da conta principal a uma conta interna, na próxima seleção) |
/// @grupoui <req> ir <cid> (#810: quem você controla vai até o membro) |
/// @grupoui <req> ficha <cid> (#792: atributos, equipamento e skills do membro para a janela do Grupo) |
/// @grupoui <req> estado | trocar <cid> | carregar <cid> | modo <cid> <0 seguir|1 solo|2 parado> | chamar | soltar <cid|todos>
/// -- widget de troca (#799), pela ponte.
/// estado: ok|{"me":cid,"g":[[cid,"nome",classe,base,job,hp,hpmax,sp,spmax,"mapa",controlado,morto],...],
///                     "c":[[cid,"nome",classe,base,online,pode],...]}  (c = personagens da conta principal fora do grupo).
/// Membro tem mais dois campos no fim: modo (0 seguir, 1 solo, 2 parado; MG_GRUPO_MODO do personagem) e o que o bot faz.
/// "cm":{"cid":"<espaço>:<item>:<ms que faltam>:<ms ao todo>,..."} no fim (#1749): os seis espaços de comida de cada um (mesa_text), só de quem tem algo.
/// Avisos `@@event grupoui mudou` (alguém entrou ou saiu) e `ok|erro <texto>` (resultado de carregar, depois de pôr ao lado). Só GM 99.
int32 grupo_ui(const int32 fd, map_session_data* sd, const char* message);

/// #1547/#1549: `adicionar <cid,cid,...>` (vários, pela fila) | `desfazer <cid,cid,...>` (quem saiu há menos de 2 min volta ao
/// mesmo lugar) | `cancelar <cid,cid,...>` (desfaz um adicionar, mesmo no meio da entrada) | `retentar <cid|todos>` e `esquecer <cid>` (quem não conseguiu voltar). O estado traz a fila em
/// "f":[[cid,"nome",classe,base,"motivo",desistiu,novo,lugar],...]. #1548: `loot <0|1>` e `lootchefe <0|1>` (o.loot, o.lootc).
/// caca (#1915): ok|[[cid,estado,segundos,exp,jexp,abates,mortes,zeny,[[item,ganhos,marca],...]],...], membros e moradores no mundo (autocaca::resumo_curto).

/// #1604: `trocar <cid>` também aceita um morador do lounge. Você joga com ele fora do grupo (a visita): quem estava com você vai
/// descansar, as missões continuam e "v" do estado traz a linha dele. `trocar` para alguém do grupo volta; `entrar` põe a visita no
/// grupo, se o nível deixar. Chamar, sozinho, segurar, alvo, usar, adicionar e usar composição são recusados com o motivo.

/// #1547: lista guardada nova. Os presentes ocupam os lugares deles na ordem de agora, os ausentes ficam onde estavam, quem
/// não estava na lista vai para o fim e `tirar` sai.
std::vector<uint32> grupo_lista_juntar(const std::vector<uint32>& salva, const std::vector<uint32>& grupo, uint32 tirar);

/// #1548: quem recebe o loot de `md` no lugar de `quem` (o maior dano, ou o MVP): quem você controla, se for do mesmo grupo e
/// estiver vivo no mapa. nullptr = regra normal. Só MVP; chefões com a opção ligada. Não muda EXP nem crédito de abate.
map_session_data* grupo_loot(const mob_data& md, map_session_data* quem);

/// #1739: membro sem client com a mochila cheia (autocaca_cheia)?
bool grupo_cheio(const map_session_data* sd);
/// #1739: quem fica com o loot que seria de `sd` (party.cpp, party_share_loot). Ele mesmo, se não está cheio; senão quem do grupo, ao lado de
/// vocês no mapa, está mais leve e fica abaixo de 85% do peso. Sem ninguém, ele mesmo até 89% (carta sempre); nullptr = cai no chão.
map_session_data* grupo_loot_livre(map_session_data* sd, const item& it);

/// #1737: manda ao char-server o limite de nível da EXP dividida (`grupo.exp_dif`), se mudou desde o último envio. O midgard.cpp chama a
/// cada leitura da config; o chrif_on_ready (`conectou`) manda sempre, porque o char-server volta com o valor do inter_athena.conf.
void grupo_exp_limite(bool conectou = false);

/// Só o autoteste: a troca na hora, sem o temporizador.
void grupo_test_troca(map_session_data& cur, map_session_data& nxt, bool missao = false, const std::string& paradas = "");
void grupo_test_sair(map_session_data& sd);
void grupo_test_tique();

/// @grupo (só GM nível 99 na F0).
int32 grupo_cmd(const int32 fd, map_session_data* sd, const char* message);

/// Personagem sem client terminou de carregar (TABLE_CART). true = é membro do grupo pedido pelo @grupo carregar:
/// já foi posto ao lado de quem pediu e o timer de loja do autotrade não deve ser ligado.
bool grupo_loaded(map_session_data& sd);
/// Está carregando sem client para o grupo ou o lounge? Então ainda não aparece no mapa: falta a mochila, e a aparência sai dela (#1623).
bool grupo_espera(const map_session_data& sd);

/// LoadEndAck (clif.cpp, junto do atlas_map_loaded): logo depois de uma troca, manda o que o LoadEndAck não manda
/// (HP, SP, zeny, velocidade, ASPD, alcance, buffs, direção). Sem troca pendente não faz nada.
void grupo_map_loaded(map_session_data& sd);

/// map_quit: quem tem a conexão saiu leva os membros sem client junto; membro sem client sai do grupo.
void grupo_on_quit(map_session_data& sd);

}  // namespace midgard

#endif  // MIDGARD_GRUPO_HPP
