// Midgard -- Tecelão (épico 91, DEC-75): faz os visuais que não se consegue, com tecidos de fios raros de monstros. Nada falha. Nível da CONTA.
// Fios, tecidos e primeira seleção: tecelao_dados.hpp (gerado por docs/tecelao/gerar.py). Prévia aprovada: docs/tecelao/preview.html.
//   @tecui <req> estado <origem>
//     -> ok|{"exp","lv","next":[dentro do nível, o que ele pede],"max":100,"admin":0|1,"zeny","dust","weight":[atual,máximo],"free":slots livres,"npc":como no oficio_npc.hpp,
//            "extra":chance de um tecido a mais em ‰,"cat":versão do catálogo,"feitos":[tecidos,visuais],"bag":{item:qtd},"kafra":{item:[[página,qtd]]}}
//   @tecui <req> catalogo
//     -> ok|{"v":versão,"cfg":{chave:[agora,padrão,mínimo,máximo]},"f":[[fio,tecido 0 a 2,[[monstro,"melhor mapa"]]]],"t":[tecidos],"b":[brocado,[[material,qtd],...]],"i":[[item,raro 0 comum|1 raro|2 lendário,ligado]]}
//        O lendário (#1521) pede só o brocado, tecido 3 no tecer.
//        Que tecido o visual comum pede: o de número item % 3. O raro reparte a conta entre os três, começando pelo primeiro. A janela faz a mesma conta.
//   @tecui <req> tecer <tecido 0 a 3> <quantos> <origem> <senha>   -> ok|{"item","n":quantos saíram,"extra":n,"xp","lv":[antes,depois]}
//   @tecui <req> fazer <item> <origem> <senha>   -> ok|{"item","xp","lv":[antes,depois],"reg":1 se entrou no Armário agora}
//   Só GM nível 99 (cada mudança avisa todos com @@event tecelao catalogo):
//   @tecui <req> incluir <raro 0 a 2> <item,...>   | muda <raro|on> <0 a 2|0|1> <item,...>   | tira <item,...>   -> ok|quantos
//   @tecui <req> cfgset <chave>=<valor>,...   -> ok|1        @tecui <req> nivel <1 a 100>   -> ok|1
// Na conta principal: #TEC_EXP, #TEC_PAN (tecidos), #TEC_VIS (visuais). midgard_config, módulo 'tecelao': KEYS no .cpp. Tabela midgard_tecelao_visual (schema v57).
#ifndef MIDGARD_TECELAO_HPP
#define MIDGARD_TECELAO_HPP

#include <string>
#include <vector>

#include <common/cbasetypes.hpp>

#include "cozinha.hpp"

class map_session_data;

namespace midgard {

void tecelao_init();
void tecelao_final();
int32 tecelao_ui(int32 fd, map_session_data* sd, const char* message);
/// O que o Tecelão faz e o que cada um gasta (Banco de itens). Os fios caem de monstro: já estão no map_drops.
std::vector<s_prato> tecelao_pratos();
/// O Tecelão faz este item, ou é um material dele? O Mercado Central não negocia.
bool tecelao_faz(uint32 id);

}  // namespace midgard

#endif  // MIDGARD_TECELAO_HPP
