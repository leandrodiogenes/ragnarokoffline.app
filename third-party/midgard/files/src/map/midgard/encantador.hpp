// Midgard -- Encantador (épico 106, #1826, DEC-101): um Supremo na arma e uma linha em armadura, capa, botas e topo da cabeça, sem repetir, com materiais das dungeons.
// Falhar não quebra, não baixa o nível e soma chance. Trocar não perde nada: o que sai fica em Guardados (por conta), no nível em que estava, e volta de graça.
// Níveis, materiais e skills: encantador_dados.hpp (docs/encantamentos/gerar.mjs). Plano, medição e prévia: docs/encantamentos/. Índices do servidor; o client soma 2.
//   <lugar>: 0 arma, 1 armadura, 2 capa, 3 botas, 4 topo. <fam>: posição em ENC_FAMS. <eq> = "<uid> <item> <c0.c1.c2.c3>": se algo não bater, nada acontece.
//   <tira>: posição do que sai quando os quatro espaços estão ocupados, ou -1. <origem>: como no stock.hpp. <senha>: a última palavra; repetida, não gasta de novo.
//   @encui <req> estado <origem>
//     -> ok|{"cat":versão,"admin":0|1,"npc":como no oficio_npc.hpp,"zeny","dust","classe":posição em ENC_CLASSES ou -1,"trait":[pow,sta,wis,spl,con,crt],
//            "p":[[lugar,idx,"uid",item,refino,grade,slots,[c0..c3],posição do Encantador ou -1,vestida 0|1|2 arma na mão esquerda,"por que não dá" ou ""]] (as vestidas e as da mochila que já têm encantamento daqui),
//            "g":[[id,encantamento,origem 0 Encantador|1 Forja|2 Selo,peça de onde saiu,lugar]],"f":{"fam.nível":falhas},"bag":{item:qtd},"kafra":{item:[[página,qtd]]}}
//   @encui <req> catalogo   -> ok|{"v":versão,"cfg":{chave:[agora,padrão,mínimo,máximo]}}
//   @encui <req> golpe <uid> <fam ou -1>   -> ok|{"de":quanto vale o que está na peça,"n":[golpe no nível 1, 2...]} (em milésimos do golpe sem encantamento daqui);
//        com -1: {"de","t":[[fam,golpe no teto]]} de todas as que cabem na peça. É uma conta: troca a carta na memória, recalcula e desfaz (golpe_de, no .cpp).
//   @encui <req> tentar <eq> <fam> <nível alvo> <chance> <tira> <origem> <senha>   -> ok|{"hit":0|1,"chance":a da próxima}
//   @encui <req> trazer <eq> <g<id guardado> | p<uid da peça em que está>> <tira> <senha>   -> ok|{"card":encantamento}
//   @encui <req> voltar <id guardado> <senha>   -> ok|{"card","item":peça}   (da Forja: só na mesma peça, no mesmo espaço; Selo: na mesma peça)
//   Só GM nível 99: @encui <req> cfgset <chave>=<valor>,...   -> ok|1        @encui <req> dar <fam> <nível>   -> ok|1 (vai para Guardados, para testar)
//   Aviso a todos: @@event encantador catalogo
// Na conta: #ENC_F<fam>_<nível> (falhas) e #ENC_ACH (Achados já ganhos). midgard_config, módulo 'encantador': KEYS no .cpp; por passo de 1 a 13 (peso()): ch, so, mat, esp, dust, zeny (em mil), e teto<fam>.
// Tabelas (schema v68): midgard_encantador_peca (unique_id da peça -> encantamento daqui) e midgard_encantador_guardado.
#ifndef MIDGARD_ENCANTADOR_HPP
#define MIDGARD_ENCANTADOR_HPP

#include <utility>
#include <vector>

#include <common/cbasetypes.hpp>
#include <common/mmo.hpp>

class map_session_data;

namespace midgard {

void encantador_init();
void encantador_final();
int32 encantador_ui(int32 fd, map_session_data* sd, const char* message);

/// A posição do encantamento do Encantador nesta peça; -1 = não tem. A Forja não mexe nela.
int32 encantador_spot(const item& it);
/// status_calc_pc: este encantamento não conta, porque outra peça vestida já tem a mesma linha (ou outro Supremo) mais forte. Só o que saiu do Encantador entra na regra.
bool encantador_cala(const map_session_data& sd, int32 index, uint32 card);
/// Achado do Abismo (#1833): sorteia um, primeiro dos que a conta nunca ganhou (#ENC_ACH, um bit por Achado na ordem de ENC_FAMS), e põe em Guardados. `arma` = os de arma também
/// entram. Devolve o encantamento; 0 = não deu.
uint32 encantador_achado(map_session_data& sd, bool arma);
/// Todos: [encantamento, é de arma].
std::vector<std::pair<uint32, bool>> encantador_achados();
/// Item recriado por NPC (item_inherit): o encantamento passa para o unique_id novo.
void encantador_inherit(uint64 old_uid, uint64 new_uid);

}  // namespace midgard

#endif  // MIDGARD_ENCANTADOR_HPP
