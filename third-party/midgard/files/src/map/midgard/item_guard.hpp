// Midgard -- proteções de item contra a reciclagem automática e o Auto Sell (#284, #285).
//
// Duas proteções, da conta inteira, valendo para cada módulo à parte (bits: 1 Reciclagem, 2 Auto Sell, 4 Filtro de Loot):
//  - Kafra: equipamento que já saiu da Kafra pelo menos uma vez (pc_additem com LOG_TYPE_STORAGE/GSTORAGE;
//    a Caixa de Itens também usa esse tipo e não conta). Marca em `midgard_item_kafra`, só daqui para a frente.
//    Liga/desliga por módulo; nasce ligada nos dois. A mesma marca pode ser posta ou tirada à mão pelo menu do item (#290).
//  - Afixos protegidos: lista de afixos (id da opção aleatória) com valor mínimo opcional (0 = qualquer valor).
//    Cada linha diz em quais módulos vale.
//  - Afixo perfeito (#319): item com algum afixo no teto do valor (affix_ceiling.hpp, gerado; o mesmo teto da cor
//    laranja do client). Liga/desliga por módulo; nasce desligada.
// A reciclagem manual continua liberada: a janela só avisa. O refino já era proteção da automática
// (recycling.cpp: auto_list) e do Auto Sell por ID (autoitens.cpp: safe_slot).
//
// Dados em `midgard_client_data`, espaço 'guard' da conta (o @cdata não escreve nele):
//   kafra = <bits>    perfect = <bits>    a<opção> = <mínimo>_<bits>
// Protocolo da janela:
//   @guardui <req> get                         -> ok|{"kafra":3,"perfect":0,"affix":[[opção,mínimo,bits],...],"inv":[idx da mochila marcados]}
//   @guardui <req> inv                         -> ok|[idx,...]   (índices do servidor; o client soma 2)
//   @guardui <req> mark <idx> <0|1>            -> ok|[idx,...]   põe/tira a marca à mão (menu do item, #290); só equipamento
//   @guardui <req> set <opção> <mínimo> <bits> -> como o get; bits 0 apaga a linha
//   @guardui <req> kafra <bits>                -> como o get
//   @guardui <req> perfect <bits>              -> como o get

#ifndef MIDGARD_ITEM_GUARD_HPP
#define MIDGARD_ITEM_GUARD_HPP

#include <string>

#include <common/cbasetypes.hpp>
#include <common/mmo.hpp>

class map_session_data;

namespace midgard {

enum e_guard_module : int32 {
	GUARD_RECYCLE = 1,
	GUARD_SELL = 2,
	GUARD_LOOT = 4,  ///< Filtro de Loot (épico 48): afixos protegidos e afixo perfeito passam pelo filtro (a marca da Kafra não vale)
};

int32 item_guard_ui(const int32 fd, map_session_data* sd, const char* message);

/// Motivo de o módulo não mexer no item: "" (pode), "kafra", "affix:<opção>" ou "perfect:<opção>".
std::string guard_why(map_session_data* sd, const item& it, int32 module);
/// Mesmo teste, só sim ou não (Auto Sell, a cada 8 s).
bool guarded(map_session_data* sd, const item& it, int32 module);

/// O equipamento já saiu da Kafra alguma vez?
bool item_kafra(uint64 uid);
/// pc_additem: o item da posição `idx` acabou de entrar na mochila vindo do armazém.
void item_from_storage(map_session_data* sd, int32 idx);
/// Item recriado por NPC (item_inherit): a marca passa para o unique_id novo.
void item_kafra_inherit(uint64 old_uid, uint64 new_uid);

void item_guard_init();
void item_guard_final();

}  // namespace midgard

#endif  // MIDGARD_ITEM_GUARD_HPP
