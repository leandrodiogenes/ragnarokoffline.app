// Midgard -- Editor de NPCs (épico 80, #1204): criar, mudar, esconder e apagar NPCs com o jogo aberto. Regra: DEC-52.
//
// Comando da janela: @npcedui <req> <verbo> ..., só GM 99. Resposta "ok|{json}" ou "err|motivo".
//   lista                      todos os NPCs do editor
//   salvar <id> <rev> <texto>  grava e aplica na hora; id 0 = novo (rev 0). `rev` = o que a janela tinha lido
//   apagar <id> <rev>          tira do jogo; volta por "apagados"
//   hist <id>                  versões gravadas, da mais nova para a mais velha
//   apagados                   os últimos apagados
//   ir <id>                    leva o GM para a frente do NPC
//   -> lista: {"map","x","y","rows":[[id,estado,rev,quem,texto]]}; salvar devolve o mesmo com "id"
//      estado: 0 escondido, 1 no mapa, 2 o mapa não existe, 3 o desenho não existe, 4 o mapa está cheio de NPCs
//      hist e apagados: {"rows":[[id,quando (UTC),quem,texto]]}
//
// Texto de um NPC, campos separados por ";" sempre nesta ordem (nome e fala em encodeURIComponent; o resto é número ou letra simples):
//   e=<0 escondido|1 no mapa>;n=<nome>;m=<mapa>;p=<x>.<y>;d=<direção 0 norte, 2 oeste, 4 sul, 6 leste>;z=<tamanho 0 normal|1 pequeno|2 grande>;
//   s=<desenho: ID de NPC, monstro, homúnculo ou classe>[;a=<aparência, só quando s é classe>];f=<janela|fala|enfeite>[;w=<janela>][;t=<fala>]
//   a = sexo.cabelo.cor do cabelo.cor da roupa.roupa alternativa.topo.meio.baixo.capa.arma.escudo.sentado
//   w = nome do registro de janelas do client (patches/JanelaHub.js); o NPC manda "@@event janela <w>"
//
// Aplicar: o texto vira um script de NPC do rAthena ("midgard_npc_<id>"), compilado antes de tirar o antigo do mapa: se não compilar, o antigo
// fica. Um timer confere o que está no mundo: depois do boot, do @reloadscript e de um @unloadnpc os NPCs voltam sozinhos.
#pragma once

#include <string>

#include <common/cbasetypes.hpp>

class map_session_data;
struct npc_data;

/// Em npc.cpp (apply-midgard.py): npc_parse_script é interno de lá.
const char* npc_midgard_parse(char* w1, char* w2, char* w3, char* w4, const char* text);

namespace midgard {

void npcedit_init();
void npcedit_final();
/// @npcedui (janela Editor de NPCs).
int32 npcedit_ui(int32 fd, map_session_data* sd, const char* message);
/// Deixa o mundo como está gravado. Devolve quantos NPCs entraram, saíram ou foram trocados (o timer chama a cada 3 s).
int32 npcedit_step();

}  // namespace midgard
