// Midgard -- a prosa do lounge (épico 95, #1612): quem descansa conversa, reage a você e lembra do que aconteceu.
//
// Um "diretor" por conta escolhe uma cena de cada vez entre as do prosa_falas.hpp, só com alguém olhando o mapa. O que ele leva em conta:
//   - jeito (personalidade), sorteado uma vez por personagem; humor (-100 a 100), que muda com o que acontece e volta aos poucos ao normal
//     dele; a relação de cada par (afeto, dívida, placar, quantas vezes conversaram);
//   - fatos: missão, queda, carta, MVP, nível, roupa, refino, cozinha; e os "fios", lembranças que uma cena deixa para outra continuar;
//   - o que já foi dito: uma cena usada há pouco quase não volta.
// Tudo fica no banco (schema 63: midgard_prosa_pj, _par, _fato, _usada) e continua depois de reiniciar o servidor.
// Nada aqui mexe em item, zeny, EXP ou posição fora do lounge. As dívidas são só de conversa.
//
// O formato das cenas está no topo do prosa_falas.hpp. O autoteste lê todas e confere tamanho, nomes e condições.

#ifndef MIDGARD_PROSA_HPP
#define MIDGARD_PROSA_HPP

#include <string>
#include <vector>

#include <common/cbasetypes.hpp>

class map_session_data;
struct item;
struct mob_data;

namespace midgard {

void prosa_init();
/// Um segundo do lounge da conta de `dono` (chamar várias vezes no mesmo segundo não faz mal).
void prosa_tique(map_session_data& dono);
/// Está numa cena, ou com placa na cabeça: o lounge não o move agora.
bool prosa_ocupado(uint32 cid);
/// Saiu do lounge ou vai ser assumido: sai da cena e tira a placa.
void prosa_solta(uint32 cid);
/// O que ele responde quando você fala com ele.
std::string prosa_resposta(map_session_data& dono, map_session_data& s);
/// O humor de agora em palavras ("" = ainda não se sabe).
std::string prosa_humor(uint32 cid);

// ganchos do que acontece no jogo
void prosa_item(const map_session_data& sd, uint32 item, int32 n);
void prosa_morte(const map_session_data& sd, const mob_data* md);
void prosa_abate(const map_session_data& sd, const mob_data& md);
void prosa_oficio(const map_session_data& sd, const std::string& tipo, const std::string& detalhe, int64 n, int64 valor);
void prosa_missao(uint32 principal, const std::vector<uint32>& quem, int32 segundos, int32 quedas);

// só o autoteste
/// Lê todas as cenas; devolve os problemas, um por linha ("" = nenhum), e quantas são de cada tipo.
std::string prosa_confere(std::string& resumo);
/// Toca `n` cenas até o fim, sem esperar. Devolve quantas terminaram.
int32 prosa_test_cenas(map_session_data& dono, int32 n);
std::string prosa_test_estado(uint32 principal);

}  // namespace midgard

#endif  // MIDGARD_PROSA_HPP
