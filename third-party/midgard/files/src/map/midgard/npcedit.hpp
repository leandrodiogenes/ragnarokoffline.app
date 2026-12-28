// Midgard -- Editor de NPCs (épico 80, #1204): criar, mudar, esconder e apagar NPCs com o jogo aberto. Regra: DEC-52.
//
// Comando da janela: @npcedui <req> <verbo> ..., só GM 99. Resposta "ok|{json}" ou "err|motivo".
//   lista                      todos os NPCs do editor
//   salvar <id> <rev> <texto>  grava e aplica na hora; id 0 = novo (rev 0). `rev` = o que a janela tinha lido
//   apagar <id> <rev>          tira do jogo; volta por "apagados"
//   hist <id>                  versões gravadas, da mais nova para a mais velha
//   apagados                   os últimos apagados
//   ir <id> [n]                leva o GM para a frente do NPC; n = qual dos lugares (0, o primeiro)
//   quem <gid>                 {"id","k"}: que NPC do editor é este do mapa, e em qual dos lugares; id 0 = não é do editor (menu do botão direito, #1513)
//   origem <gid>               NPC do jogo, para trazer ao editor (npcmigra.hpp)
//   marcas, marca, tiramarca, pecas, peca, tirapeca, missoes, missao, tiramissao   catálogo das peças (npcpecas.hpp): "<verbo> <id> <nome> ..."
//       missoes é de qualquer jogador; mudança avisa todos com "@@event npcmissao"
//   levar <id> <rev> <mapa> <x> <y>   muda de lugar; com cena (q), leva todos dela, com a mesma distância entre eles
//   parte <n> <texto>          pedaço de um texto grande (n 0 recomeça); depois, `salvar` e `script` recebem "*" no lugar do texto
//   script <id> <texto>        {"s": o script que esse texto gera, em encodeURIComponent}, sem gravar nada
//   vida                       qualquer jogador: animação normal e som dos NPCs do mapa (npcvida.hpp). {"v":[[gid,animação,0 com som | 1 sem nenhum | "sons calados"]]}
//   artes                      artes de canto enviadas (#1240): {"n","a":[[arquivo,nome,fora 0|1]]}; fora = apagada da galeria
//   arte <arquivo> <nome>      dá ou muda o nome.   tirararte <arquivo>   sai da galeria e de todo NPC que a usa ("n" = quantos)
//   trocararte <arquivo> <novo>   põe a nova no lugar, em todo NPC que usava a antiga, com o mesmo nome
//   desenho <id> <arquivo> <nome> <anda 0|1>   desenho próprio (#1210): id 0 = novo; senão troca o arquivo e o nome em todo NPC que o usa
//   tirardesenho <id>          só se nenhum NPC usa
//   desenhos                   qualquer jogador: o client precisa saber que arquivo é cada número. {"d":[[id,arquivo,nome,anda]]}
//      desenho e tirardesenho devolvem {"id","d"} e avisam todos com "@@event npcvisual"
//   -> lista: {"map","x","y","rows":[[id,estado,rev,quem,texto,estados dos outros lugares]]}; salvar devolve o mesmo com "id" e "warn" (aviso em encodeURIComponent, ou vazio)
//      estados dos outros lugares: um algarismo por lugar do campo P, na ordem dele
//      estado: 0 escondido, 1 no mapa, 2 o mapa não existe, 3 o desenho não existe, 4 o mapa está cheio de NPCs
//      hist e apagados: {"rows":[[id,quando (UTC),quem,texto]]}
//
// Texto de um NPC, campos separados por ";" sempre nesta ordem (nome e fala em encodeURIComponent; o resto é número ou letra simples):
//   e=<0 escondido|1 no mapa>;n=<nome>;m=<mapa>;p=<x>.<y>;d=<direção 0 norte, 2 oeste, 4 sul, 6 leste>;z=<tamanho 0 normal|1 pequeno|2 grande>;
//   s=<desenho: ID de NPC, monstro, homúnculo ou classe>[;a=<aparência, só quando s é classe>];f=<janela|fala|conversa|loja|teleporte|curandeiro|placa|script|enfeite>[;w=<janela>][;t=<fala>]
//   [;c=<lado 0 esquerda|1 centro|2 direita>,<arquivo de illust/>][;b=<páginas>][;<campo do modelo>][;q=<cena>][;P=<outros lugares>][;O=<ofícios>][;<vida: o u i x v j r y, no npcvida.hpp>]
//   Modelos (#1211, #1212), um campo cada:
//     loja        l=<0 compra e vende|1 só vende ao jogador>,<item>:<preço>,...            até 100 itens
//     teleporte   g=<preço>.<mapa>.<x>.<y>.<nome>,...                                       até 20 destinos
//     curandeiro  h=<preço>.<1 cura HP e SP>.<minutos>,<bênção>,...                         bênçãos: BUFFS no npcedit.cpp
//     script      k=<script livre, sem as chaves de fora>
//   O = ofícios que ele atende (#1437, oficio_npc.hpp): "alquimia,cozinha", ou "-" para nenhum. Sem o campo, vale o que ele abre: quem abre a janela
//       Alquimia é alquimista. Quem fala com ele pode fabricar enquanto estiver perto.
//   P = os outros lugares do mesmo NPC (#1505): <mapa>.<x>.<y>.<direção>,... até 60. É um NPC só: tudo o mais vale para todos, inclusive os limites da
//       conversa. Só o do primeiro lugar (m, p, d) anda; os gestos valem em todos.
//   V = quem vê o NPC: lista de condições. Quem não cumpre não vê e não clica (o jogo confere a cada segundo).
//   H = <ícone 0 a 9>!<condições>: ícone de missão em cima da cabeça, para quem cumpre
//   T = <distância 1 a 14>.<de novo com a mesma pessoa só depois de tantos segundos>.<página>: chegou perto, a conversa começa sozinha nesta fala
//   X = <nome interno>,...: NPCs do jogo que este substitui (#1514). Ficam escondidos enquanto ele está no mapa, e voltam se ele sair ou for apagado
//   placa = como fala, sem o nome dele em cima.   q = nome da cena: NPCs com a mesma cena mudam de lugar juntos
//   s de 19123 a 19998 = desenho próprio, arquivo ro_n_<hash> em data/sprite/npc/ (o launcher grava). O número nunca é reusado.
//   a = sexo.cabelo.cor do cabelo.cor da roupa.roupa alternativa.topo.meio.baixo.capa.arma.escudo.sentado
//   c = arte de canto: aparece com a fala; numa conversa, é a de toda página que não tem a sua
//   b = páginas da conversa (#1208), separadas por "|"; a primeira é a do começo. Uma página: campos separados por "&", nesta ordem
//     u=<número da página, 1 a 999, não muda ao reordenar>  t=<fala>  c=<arte, como acima>  a=<gesto, sem balão>
//     A=<ações: o que acontece quando o jogador chega nela, npcpecas.hpp>   (até o épico 94: x=<cobra>, g=<dá>; ainda são lidos e viram ações)
//     t vazio só com ações: ela não mostra nada, só faz. Em t e no texto das opções, {nome}, {nivel}, {classe} e {zeny} viram os do jogador, e {=conta} o valor da conta
//     D=<desvios>  lista por ",": <página>:<condições>. Antes de tudo, o primeiro que valer leva o jogador para aquela página
//     l=<limite do que ela dá: 1 uma vez por personagem, 2 por dia por personagem, 3 uma vez por conta, 4 por dia por conta>
//     o=<opções>  lista por ",": <destino>:<condição>:<texto>; destino = página, 0 = fim, w.<janela> ou m.<mapa>.<x>.<y>; condição "-" ou uma lista de condições
//        (npcpecas.hpp); as antigas n<nível>, z<zeny> e i<item>x<quantos> ainda são lidas. Se nenhuma opção aparecer para o jogador, entra "Até mais"
//     f=<sem opções, o que vem depois: p:<página> | w:<janela> | m:<mapa>:<x>:<y>>; sem f, termina
//   w = nome do registro de janelas do client (patches/JanelaHub.js); o NPC manda "@@event janela <w>"
//
// Aplicar: o texto vira um script de NPC do rAthena ("midgard_npc_<id>"), compilado antes de tirar o antigo do mapa: se não compilar, o antigo
// fica. Um timer confere o que está no mundo: depois do boot, do @reloadscript e de um @unloadnpc os NPCs voltam sozinhos.
#pragma once

#include <string>
#include <vector>

#include <common/cbasetypes.hpp>

class map_session_data;
struct npc_data;

/// Em npc.cpp (apply-midgard.py): npc_parse_script é interno de lá.
const char* npc_midgard_parse(char* w1, char* w2, char* w3, char* w4, const char* text);
const char* npc_midgard_shop(char* w1, char* w2, char* w3, char* w4, const char* text);

namespace midgard {

void npcedit_init();
void npcedit_final();
/// @npcedui (janela Editor de NPCs).
int32 npcedit_ui(int32 fd, map_session_data* sd, const char* message);
/// Deixa o mundo como está gravado. Devolve quantos NPCs entraram, saíram ou foram trocados (o timer chama a cada 3 s).
int32 npcedit_step();

/// Ofícios (#1437): os que o NPC do editor de número `gid` atende, e quem está no mapa atendendo `key`.
struct s_oficio_npc { std::string name, map; int32 x = 0, y = 0; };
std::vector<std::string> npcedit_oficios(int32 gid);
std::vector<s_oficio_npc> npcedit_quem(const std::string& key);
/// Ofício novo (épico 88): na primeira subida, põe um NPC dele perto do que já atende outro ofício, para a janela não nascer sem ninguém.
/// Uma vez só: apagado ou mudado pelo GM, não volta.
void npcedit_garante(const std::string& key, const std::string& name, int32 sprite, const std::string& talk);
/// NPC pelo nome interno do rAthena ou, sendo do editor, pelo nome que aparece no jogo ("Master Buffer"). O nome antigo "Master Buffer#hub", gravado nos
/// perfis do Auto Caça, leva ao que veio dele (#1506), mesmo que o GM o renomeie. Com vários lugares, o primeiro. nullptr = não está no jogo.
npc_data* npcedit_acha(const char* name);
constexpr const char* NPC_BUFFER = "Master Buffer#hub";
/// Efeitos (números SC_*) que o script desse NPC dá, lidos do sc_start/sc_start4 dele (#1610). Vazio = não é do editor ou não dá nenhum.
std::vector<int32> npcedit_efeitos(const char* name);
/// De quem é a loja escondida `shop` (midgard_shop_<id>)? false = não é do editor.
bool npcedit_loja(const std::string& shop, s_oficio_npc& out);

/// Para o npcpecas: quem usa uma marca, ação guardada ou missão ("" = ninguém); põe de novo os que a usam; e avisa que as missões mudaram.
std::string npcedit_quem_usa(const char* key, int32 id);
void npcedit_refaz(const char* key, int32 id);
void npcedit_missoes_mudaram();
/// Confere quem vê cada NPC, os ícones e as conversas que começam sozinhas (o timer chama a cada segundo).
void npcedit_visto();

}  // namespace midgard
