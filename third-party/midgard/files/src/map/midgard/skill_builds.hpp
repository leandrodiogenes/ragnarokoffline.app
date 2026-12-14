// Midgard -- janela de habilidades nova e builds salvas (épico 43, ro-source/HABILIDADES-PROJECT.md).
//
// Builds ficam no banco (`midgard_skill_build`, schema v26), por CONTA: valem em qualquer PC e em qualquer personagem da conta
// (a janela mostra primeiro as da classe atual). Textos livres (nome, etiquetas, nota) vão em base64url; "~" = vazio.
//
// Protocolo (@skillui <req> ...; resposta pelo ui_reply):
//   list                              -> ok|{"active":<id da build no quadro deste personagem ou 0>,"b":[[id,job,"autor",auto,"editada UTC",
//                                         "nome64","tags64","nota64","alvo","passos"],...]}
//       alvo   = "skill:nível,skill:nível"          (só o que a build quer; skill fora dele fica como está)
//       passos = "skill:nível,r:skill:nível/skill:nível,..."   (ordem do caminho; "r:" = trocar pontos, sem gastar)
//   begin                             -> ok|1   zera o buffer do personagem (comando de chat cabe 254 bytes: texto grande vai em partes)
//   part <texto>                      -> ok|1   acrescenta ao buffer (até K_BUF)
//   save <id ou 0>                    -> ok|<id>  buffer = "<job>.<auto 0|1>.<nome64>.<tags64>.<nota64>.<alvo>.<passos>" (campos por "."). 0 = nova (autor "voce").
//   clone <id> <nome64>               -> ok|<id novo>
//   rename <id> <nome64>              -> ok|1
//   auto <id> <0|1>                   -> ok|1   "Aplicar sozinho" (quem aplica é o client, ao ganhar ponto)
//   active <id ou 0>                  -> ok|1   build carregada no quadro deste personagem (MG_SKBA)
//   del <id>                          -> ok|1
//   apply                             -> ok|{"up":n,"down":n,"pts":livres}  buffer = "skill:nível,..." (nível final de cada skill que muda)
//       Tirar pontos é grátis (decisão do usuário, 2026-12-14). Confere o estado final inteiro antes de mexer: pré-requisitos de toda skill
//       aprendida, nível máximo, pontos. Baixa direto (devolve os pontos), recalcula a árvore e sobe com o pc_skillup do rAthena (que confere
//       nível de classe e os pontos da classe anterior). Se algo não sobe, volta tudo como estava (foto das skills e dos pontos).
//       Não mexe em Basic Skill, skill de quest, casamento, link nem em skill emprestada (flag diferente de PERMANENT).
//
// Caixa de entrada do Claude (tools/builds.py): arquivos "*.txt" em INBOX_DIR dentro do container ragnarok-map, lidos a cada 3 s.
//   put <conta> <id ou 0> <job> <auto> <nome64> <tags64> <nota64> <alvo> <passos>     (autor "claude")
//   del <conta> <id>
// Cada arquivo ganha a resposta em "<nome>.res" ("ok <id>" ou "err <motivo>", uma linha por pedido) e o personagem online da conta
// recebe "@@event skillb changed" (a janela relê a lista).
#pragma once

#include <common/cbasetypes.hpp>

class map_session_data;

namespace midgard {

void skill_builds_init();
int32 skill_builds_ui(int32 fd, map_session_data* sd, const char* message);
/// Processa a caixa de entrada agora (o timer chama; o selftest também).
void skill_builds_inbox();

}  // namespace midgard
