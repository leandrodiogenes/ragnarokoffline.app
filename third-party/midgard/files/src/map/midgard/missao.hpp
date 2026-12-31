// Midgard -- missões do Grupo (épico 95: #1562, #1563, #1585, #1586, #1595) e composições salvas (#1554).
//
// Missão = um ou mais membros sem client caçando longe de você. O 1º da equipe é o capitão: ele decide o caminho e os outros o tratam
// como hoje tratam você (Seguir, Solo ou Parado). Tipos: 0 um mapa, com a configuração de membro do Auto Caça dele; 1 MVPs, 2 Chefes e
// 3 Por abates, com as caças do bot (HuntKind no autocaca.cpp) e a lista da própria missão.
//
// Regras:
//   - Quem você controla não gasta tempo e a missão não manda nele; ao trocar para outro, ele volta à missão.
//   - Tempo por dia (#1595): na hora marcada, cada um ganha 1 h por `missao_niveis` níveis completos e guarda até `missao_horas`. Conta os
//     dias perdidos com o servidor desligado. Quem fica sem vai descansar; os outros continuam. Baixar o limite não tira o já guardado.
//   - Queda: 20 s para alguém da equipe levantar. Depois, a equipe do capitão caído descansa 30 s e volta; um membro volta sozinho.
//     Passou do limite de quedas: a missão acaba.
//   - Mochila: o bot vende e guarda (Auto Sell e Auto Store dele, na Kafra da conta). Continuou cheia: ele vai descansar, com aviso.
//   - Um MVP ou chefe que outro personagem do grupo já caça fica reservado (autocaca.cpp, mvph_step).
//   - Morador do lounge também vai (#1738), sozinho ou misturado com membros, sem entrar no grupo e sem o limite de nível dele. Com 2 ou mais
//     e algum morador, a equipe tem party própria ("Equipe em missao <id>"), com a EXP dividida igual se a diferença couber em `exp_dif`.
//     No fim, cada um volta para a party de antes, e o morador, para o lounge.
//   - Você saiu do jogo: todos saem e a missão para; continua no próximo login.
//
// Schema 62: `midgard_missao` (uma linha por missão), `midgard_missao_tempo` (por personagem), `midgard_grupo_comp` e `midgard_lounge`.
// Config (`grupo.*`, só GM): missao_max 4, missao_hora 240 (minutos do dia), missao_niveis 80, missao_horas 12.
//
// @grupoui <req> missao nova <cid[:modo],...> <especificação>   | missao ver <id> | missao encerrar <id> | missao apagar <id>
//               missao aqui <cid,...>      -> ok|<id>: começa já, no mapa em que o primeiro está; os outros vão no Seguir (#1809)
//               missao sair                -> ok|0 nada a perguntar | ok|1|<segundos que ele tem>|<mapa> pode ficar em missão | ok|2|<motivo>
//               trocar <cid> missao [paradas] -> troca, e o morador que você deixa fica em missão no mapa em que está
//               missao para <id> <paradas> -> muda quando uma missão em andamento para (#1819); recusa o limite que já passou
//               paradas = <segundos>;<quedas|-1>;<item>;<n>, os mesmos campos da especificação, contados desde o começo da missão
//               tempo                      -> ok|{"cid":[segundos,por dia em segundos],...} de todos da conta
//               cfg <missao_max|missao_hora|missao_niveis|missao_horas> <n>
//               comp salva <id|0> <nome em hex> <dados> | comp apaga <id> | comp usa <id> | comp ordem <id,...>
// Especificação: <tipo>;<alvo>;<bot 1|2>;<reserva 0|1>;<segundos>;<quedas|-1>;<item>;<n>  [;<monstro,...>]  (alvo: mapa; ids; mapas por abates; monstros: só no tipo 0, caça só estes, #1780)
// No estado (`ms`), `eq` = quem está nela agora: [cid,modo,% de EXP de base,% de classe], em centésimos (-1 = nível máximo); os níveis vêm na linha dele (`g`/`mm`).
// Dados da composição: <cid:lugar:modo:segue:k,...>|<especificação 0>|<especificação 1>...  (k = qual especificação, no lugar 2)

#ifndef MIDGARD_MISSAO_HPP
#define MIDGARD_MISSAO_HPP

#include <string>
#include <vector>

#include <common/cbasetypes.hpp>

class map_session_data;
struct mob_data;

namespace midgard {

void missao_init();
void missao_final();

/// Missão em que o personagem está (0 = nenhuma) e o capitão dela agora (o 1º da equipe que está no jogo), ou nullptr.
int32 missao_id(const map_session_data& s);
map_session_data* missao_capitao(const map_session_data& s);
/// Modo e seguido que a barra mostra: os da missão para quem está nela, senão os dele.
int32 missao_modo(const map_session_data& s, int32 dele);
uint32 missao_guia(const map_session_data& s, uint32 dele);
/// Segundos de missão que o personagem ainda tem (credita os dias que faltam).
int64 tempo_saldo(const map_session_data& s);
/// Está, ou deve ficar, na party própria de uma missão (#1738)? Então a party do grupo não mexe nele.
bool missao_party(const map_session_data& s);
/// #1809: o mapa em que ele está serve para missão? 0 serve, 1 cidade, 2 dungeon.
int32 missao_mapa(const map_session_data& s);
/// Por que `s` não pode ficar em missão onde está, sem olhar se você o controla ("" = pode); e deixá-lo lá ("" = começou).
/// `paradas` (#1819): quando ela para; vazio = só com o tempo dele ou quando você chamar.
std::string missao_deixa_nao(const map_session_data& s, const std::string& paradas = "");
std::string missao_deixa(map_session_data& dono, map_session_data& s, const std::string& paradas = "");
/// Sai da missão, sem parar os outros. Não mexe no lugar dele.
void missao_tira(map_session_data& s, const std::string& porque);

/// Uma vez por segundo, para o grupo de `dono` (quem tem a conexão).
void missao_tique(map_session_data& dono);
/// Pedidos `missao`, `tempo`, `cfg` e `comp`. false = não é daqui.
bool missao_verbo(map_session_data& sd, const std::string& verbo, const std::string& alvo, std::string& out);
std::string missao_opcoes_json();
std::string missao_resumo_json(map_session_data& sd);
std::string comp_json(map_session_data& sd);

/// Contagem do relatório e da EXP por hora (ganchos no observatory.cpp, com o Observatório ligado ou não).
void missao_exp(const map_session_data& s, uint64 base, uint64 job);
void missao_zeny(const map_session_data& s, int64 n);
void missao_item(const map_session_data& s, uint32 item, int32 n);
void missao_abate(const map_session_data& s, const mob_data& md);
/// O bot não conseguiu esvaziar a mochila: true = estava em missão e foi descansar.
bool missao_mochila(map_session_data& s);

/// EXP de base por hora, pelos últimos 10 minutos (Visão geral, #1560).
int64 ritmo_exp(uint32 cid);

/// Quantos créditos cabem entre dois dias, e o saldo novo (puro, para o autoteste).
int64 tempo_credito(int64 saldo, int64 dias, int32 nivel, int32 niveis, int32 horas);

/// Só o autoteste: adianta o relógio das esperas (quedas, descanso).
void missao_test_adianta(int64 ms);

}  // namespace midgard

#endif  // MIDGARD_MISSAO_HPP
