// Midgard -- o que o grupo.cpp empresta aos outros arquivos do Grupo (épico 95): missao.cpp, lounge.cpp e grupo_extra.cpp.
// Fora do Grupo, use grupo.hpp.

#ifndef MIDGARD_GRUPO_INTERNO_HPP
#define MIDGARD_GRUPO_INTERNO_HPP

#include <string>
#include <vector>

#include <common/cbasetypes.hpp>

class map_session_data;
struct party_data;

namespace midgard {

/// Onde o membro está (#1551), guardado no personagem (MG_GRUPO_LUGAR). O modo (Seguir, Solo, Parado) diz o que ele faz ao seu lado.
enum e_lugar : int32 {
	LUGAR_JUNTO = 0,     ///< com você: vem junto quando você troca de mapa
	LUGAR_DESCANSO = 1,  ///< no ponto de descanso (lounge.cpp)
	LUGAR_MISSAO = 2,    ///< caçando sem você (missao.cpp)
	LUGAR_ESPERA = 3,    ///< ficou onde estava quando você trocou para alguém longe (#1553): guarda, ou caça se está na frente (#1763)
};
int32 grupo_lugar(map_session_data& s);
void grupo_lugar_poe(map_session_data& s, int32 lugar);
/// #1763: continua caçando no mapa em que você o deixou, enquanto você joga com alguém do lounge ou em missão?
bool grupo_frente(const map_session_data& s);
enum e_modo : int32 { MODO_SEGUIR = 0, MODO_SOLO = 1, MODO_PARADO = 2 };
int32 grupo_modo(map_session_data& s);

/// Todos os personagens carregados do grupo de `sd`, na ordem da barra (inclui ele).
std::vector<map_session_data*> grupo_todos(const map_session_data& sd);
map_session_data* grupo_achar(const map_session_data& sd, uint32 cid);
/// Põe um membro sem client num ponto livre perto de x,y (0,0 = qualquer ponto do mapa) e termina a chegada por ele.
/// Termina a chegada de quem não tem client (LoadEndAck). false = ainda não está no mapa.
bool grupo_aparece(map_session_data& s);
bool grupo_por_em(map_session_data& s, int16 m, int16 x, int16 y);
/// Um segundo da vida de um membro sem client perto de `guia`: vem para o mapa dele, não fica longe e caça conforme o modo.
void grupo_cuidar(map_session_data& s, map_session_data& guia, int32 modo);
/// Já está terminando de entrar no jogo (o grupo ainda vai pôr no lugar)?
bool grupo_chegando(const map_session_data& s);

/// `@@event grupoui <texto>` para quem tem a conexão ("mudou", "ok ...", "erro ...").
void grupo_aviso(map_session_data* dono, const std::string& texto);
/// Aviso com assunto (#1555): `@@event grupoui aviso <tipo> <cid> <texto>`. Cada tipo liga e desliga (#MG_GRUPO_AVISOS).
/// Tipos: morte, mochila, parou, buff, pontos, missao.
void grupo_notifica(map_session_data* dono, const char* tipo, uint32 cid, const std::string& texto);
/// O mesmo tipo de aviso do mesmo personagem no máximo uma vez a cada `ms`.
bool grupo_calado(const char* tipo, uint32 cid, int64 ms);
/// Texto seguro dentro de aspas no JSON.
std::string grupo_jesc(const char* s);
std::vector<uint32> grupo_cids(const std::string& txt);
/// Chama para o jogo quem está fora (#1554). `lugar` = onde fica ao chegar.
size_t grupo_entrar(map_session_data& sd, const std::vector<uint32>& cids, int32 lugar);
/// Traz um membro para o seu lado, tirando do descanso, da espera ou da missão.
bool grupo_trazer(map_session_data& dono, map_session_data& s);

// ---- moradores do lounge (morador.cpp, #1598)
/// Joga com um morador, fora do grupo (#1604)?
bool grupo_visita(const map_session_data& sd);
/// É de algum grupo?
bool grupo_tem(const map_session_data& s);
/// Personagens online da conta principal, com e sem client.
std::vector<map_session_data*> grupo_online(uint32 principal);
/// Alguém do grupo ainda está entrando no jogo, ou qualquer personagem carregando sem client.
bool grupo_voltando(map_session_data& dono);
/// Quem a volta do grupo no login traz (vazio com a volta desligada).
std::vector<uint32> grupo_salvos(map_session_data& dono);
/// Pede ao char-server um personagem que vai morar no lounge. "" = pedido; senão o motivo (`passa` = dá para tentar daqui a pouco).
std::string grupo_carregar_morador(map_session_data& dono, uint32 cid, bool& passa);
/// A diferença de nível de quem da party está no jogo cabe no limite para dividir a EXP igual (#1737)?
bool grupo_exp_cabe(const party_data& p);
/// Salva e tira do jogo um personagem sem client.
void grupo_tirar_do_jogo(uint32 cid);

}  // namespace midgard

#endif  // MIDGARD_GRUPO_INTERNO_HPP
