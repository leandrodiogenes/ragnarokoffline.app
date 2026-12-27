// Midgard -- janela Atributos: pontos, presets, buffs e tempos de conjuração (#107 a #110). Verbos do @statui tratados aqui:
//   set <12 valores> [vaga]          -> ok|1 ou err|...   str,agi,vit,int,dex,luk,pow,sta,wis,spl,con,crt. Baixar devolve o custo.
//                                       Com vaga: é um preset sendo usado. Sem vaga: mudança à mão, que grava no preset em uso se ele tem "Salvar sozinho".
//   presets                          -> ok|{"last":vaga em uso ou -1,"list":["<vaga> <nome base64url> <12 valores> <salvar sozinho 0|1>"]}
//   psave <vaga ou -1> <nome> <12 valores> <salvar sozinho> <passa a ser o em uso 0|1> e pdel <vaga> -> a lista nova.
//     Até 20 por personagem: MG_ATRP$ (presets) e MG_ATRL (em uso, vaga + 1).
//   compare <12 valores> <12 valores> -> ok|[retrato A, retrato B] (attributes_snapshot). Aplica um, lê, aplica o outro, lê e devolve tudo, HP e SP inclusive.
//   buffs                            -> ok|{"on":[[sc,ícone EFST,habilidade,pode ser de item 0|1]],"off":[[sc,ícone,habilidade]]}   Só buffs com tempo; off = impedidos de voltar.
//   efeito <ícone EFST>               -> ok|{"skill":habilidade ou 0,"lv":nível ou 0,"deb":0|1 efeito ruim,"speed":[sem,com],"st":[[12 atributos sem],[com]],"s":[retrato sem, com]}
//     Quanto o efeito ativo muda agora: recalcula duas vezes, sem ele e com ele. Usado pelo tooltip da barra de buffs (#1429).
//   bdrop <0|1 impede de voltar> <sc,sc...> -> a lista nova
//   bfree                            -> libera os impedidos, com a lista nova.  keep -> ok|1, renova o impedimento (vale 30 s sem renovar).
//   casts                            -> ok|[[habilidade,nível,variável base,agora,fixa base,agora,pós base,agora,recarga base,agora]] em ms, só habilidades aprendidas

#ifndef MIDGARD_ATTRIBUTES_EDIT_HPP
#define MIDGARD_ATTRIBUTES_EDIT_HPP

#include <iosfwd>
#include <string>

#include <common/cbasetypes.hpp>

class map_session_data;

namespace midgard {

/// Vazio = verbo de outro módulo.
std::string attributes_edit(map_session_data& sd, const std::string& verb, std::istringstream& in);
/// Gancho no começo do status_change_start: true = o jogador tirou este buff e não quer que volte agora.
bool buff_blocked(const map_session_data& sd, int32 type);

}  // namespace midgard

#endif  // MIDGARD_ATTRIBUTES_EDIT_HPP
