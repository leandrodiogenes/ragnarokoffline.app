// Midgard -- janela Atributos: pontos, presets, buffs e tempos de conjuração (#107 a #110). Verbos do @statui tratados aqui:
//   set <12 valores>                 -> ok|1 ou err|...   str,agi,vit,int,dex,luk,pow,sta,wis,spl,con,crt. Baixar devolve o custo.
//   presets                          -> ok|["<slot> <nome base64url> <12 valores>"]
//   psave <slot ou -1> <nome> <12 valores> e pdel <slot> -> a lista nova. Até 20 por personagem, em MG_ATRP$ (variável do personagem).
//   buffs                            -> ok|{"on":[[sc,ícone EFST,habilidade,pode ser de item 0|1]],"off":[[sc,ícone,habilidade]]}   Só buffs com tempo; off = impedidos de voltar.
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
