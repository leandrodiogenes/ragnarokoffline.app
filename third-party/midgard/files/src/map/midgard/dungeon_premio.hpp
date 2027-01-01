// Midgard -- Prêmios das dungeons próprias (#1418 em diante): baú, limites, dias da semana, loja, baú da semana e recordes. A luta é o dungeon_motor.cpp.
// Baú padrão, consumíveis e Provações: dungeon_premio_dados.hpp (gerado por ro-source/docs/dungeons/premios.py). Plano e números: docs/dungeons/PREMIOS.md.
//
// O sorteio é na vitória e fica guardado até o jogador abrir: mochila cheia, queda do client e "De novo" não perdem nada. Só a vitória gasta baú.
// O dia vira à meia-noite do servidor; a semana, na segunda. Quem já está dentro termina a luta.
//
// Protocolo (@dungui <req> <verbo>, ao lado dos do dungeon_motor.hpp):
//   premios   -> ok|{"hoje":0 segunda a 6,"vira":segundos até a meia-noite,"seg":segundos até a segunda,"gm":0|1,"c":{chave:[números]},"seals":n,"passes":n,"coracao":[hoje,limite],
//                    "d":[[id,dias em bits,[hoje,por dia],[na semana,por semana],[ms do recorde por dificuldade e, depois, por nível do Abismo, 0 = não venceu],baú guardado 0|1,
//                          {"mat","carta","eq":[[],[],[]],"ca":[[],[]],"vis":[],"raro"}],...],
//                    "uso":[[item,n,peso,dif]],
//                    "p":[[id,"classe",Marca,[hoje,por dia],[semana,por semana],graus vencidos,[ms com bot],[ms sem bot],a classe é a deste personagem 0|1,baú guardado 0|1,[[peça,Marcas]],carta da classe],...],
//                    "sem":{"v":[ids vencidas],"n":quantas pede,"pego":0|1},"loja":{"eq":compras da semana,"mat"},"vit":[visuais da vitrine da semana],"of":[peças em oferta na semana],"ut":[[item,quantos,preço,por semana,comprados],...],"bar":{"f":[[[carta,raridade 1 a 4] x 3],...] vitórias esperando escolha,"q":[[pegas,ao todo] por raridade]},"arm":[visuais que o Armário já tem],"tem":{item:quantos}}
//   bau <id>                -> ok|{"it":[[item,quantos,brilho 0 a 2,"reg" se entrou no Armário],...],"cheio":0|1}   entrega o que está guardado
//   carta <item> <senha>    -> ok|{"item","n","bar"}   Baralho do Abismo (#1831): uma das três da primeira vitória da fila
//   compra <item> <senha>   -> ok|{"item"}        semana <item> <senha>   -> ok|{"item","n"}
//   pcfg                    -> ok|{"c":{chave:[números]},"p":{padrão},"l":{chave:[mín,máx]},"d":[[id,dias,por dia,por semana,dias padrão]],"it":{id:"eq0=..;..."}}   (GM 99)
//             "v":[[id da Provação,"classe",% da vida]]
//   pcfgset <chave>=<números por vírgula>;...   -> ok|1. Chaves: NUMEROS no .cpp, dia_<id>, lim_<id>, vida_<id da Provação> e it_<id> (o baú inteiro; vazio volta ao padrão)
// Chances em décimos de %: 125 = 12,5%.
//
// Na conta: #DG_S$ (dia, semana, contas e máscara das vencidas), #DG_R<n>$ (recordes), #DG_B<n>$ (baú guardado); do Abismo, #DG_ABISMO (nível), #DG_ARC, #DG_ARCM, #DG_ARCI e #DG_ARCD (Arcanos), #DG_BAR$ (cartas na mesa) e #DG_BARM$ (as que já pegou). No personagem: DGP_S$, DGP_R$, DGP_B$ e DGP_G (graus vencidos).
#ifndef MIDGARD_DUNGEON_PREMIO_HPP
#define MIDGARD_DUNGEON_PREMIO_HPP

#include <string>
#include <vector>

#include <common/cbasetypes.hpp>

class map_session_data;

namespace midgard {

/// Materiais do Abismo, do Encantador (premios.py faz os itens).
constexpr uint32 ABISMO_SIGIL = 59778, ABISMO_HEART = 59779, ABISMO_CROWN = 59780;
/// Arcanos (#1829), na ordem do e_arcano: The Tower, World, Moon, Star, Chariot, Emperor, Hierophant e Devil (#1829); Lovers, Hermit, High Priestess, Hanged Man, Wheel Of Fortune, Strength, Temperance, Justice, Death e Fool (#1830). O número guardado é o lugar na lista + 1.
constexpr uint32 ARCANOS[] = { 300288, 27367, 27136, 27130, 27132, 27135, 27138, 27139, 27137, 27134, 300286, 27366, 27365, 27140, 27131, 27129, 27133, 27364 };
/// As invertidas, na mesma ordem: é a que se ganha do Abismo VI em diante.
constexpr uint32 ARCANOS_INV[] = { 300289, 300168, 300166, 300132, 300134, 300163, 300284, 300165, 300136, 300282, 300287, 300285, 300167, 300164, 300133, 300131, 300135, 300283 };

bool premio_ui(int32 fd, map_session_data& sd, const std::string& req, const std::string& verbo, const std::string& resto, std::string& out);

/// Dias desde 1970, na hora do servidor (o do autoteste, se houver).
int32 premio_hoje();
/// "" = aberta hoje; senão, quando abre ("Abre quinta.").
std::string premio_fechada(int32 id);
/// Gasta um Dungeon Pass.
bool premio_passe(map_session_data& sd);
/// Venceu: conta, guarda o baú e o recorde. dif: 0 a 2, 11 a 20 (Abismo I a X), ou o grau (0 a 4) nas Provações. Devolve {"bau":0|1,"rec":0|1,"antes":ms,"cartas":há três na mesa 0|1} para o aviso de fim.
std::string premio_venceu(map_session_data& sd, int32 id, int32 dif, bool prova, bool mao, int64 ms, int32 arcano = 0);
/// Maior nível do Abismo que a conta já venceu (0 a 10), em qualquer dungeon (#DG_ABISMO). E: a conta já venceu esta dungeon no Pesadelo (ou acima)?
int32 premio_abismo(const map_session_data& sd);
bool premio_pesadelo(const map_session_data& sd, int32 id);
/// O Arcano da próxima luta no Abismo (#DG_ARC); sorteia se ainda não há. Primeiro os que a conta não ganhou (#DG_ARCM, máscara; #DG_ARCI, a das invertidas, que só contam para quem já venceu o V).
int32 premio_arcano(map_session_data& sd);
int32 premio_arcanos(const map_session_data& sd, bool invertidas = false);
bool premio_pode_virar(const map_session_data& sd);
std::string premio_virar(map_session_data& sd);
/// Graus que este personagem já venceu na Provação da classe dele.
int32 premio_grau(const map_session_data& sd);
/// Número do Configurar (o primeiro da chave, ou o `k`-ésimo).
int32 premio_cfg(const char* chave, int32 k = 0);
/// Provação: % da vida só desta (#1571), por cima do `p_vida`, que vale para todas.
int32 premio_vida(int32 id);

/// O que sai dos baús, para o Banco de itens: (item, "de onde").
std::vector<std::pair<uint32, std::string>> premio_origens();

/// Para o autoteste: finge que hoje é outro dia (0 = o de verdade), e sorteia um baú sem gravar nada.
void premio_dia_teste(int32 dia);
std::string premio_sorteio(const map_session_data& sd, int32 id, int32 dif);

}  // namespace midgard

#endif  // MIDGARD_DUNGEON_PREMIO_HPP
