// Midgard -- Monstros criados no jogo (#1048) e aparência de qualquer monstro (#1049), épico 66. Regra: DEC-43.
// Plano: ro-source/docs/editor-monstros/PLANO.md. Quem atende a janela é o mobedit (@mobedui); aqui moram o cadastro e o que ele muda no mundo.
//
// Monstro criado: IDs 31.000 a 31.999, dados em sequência a partir de 31234. Na memória é um s_mob_db copiado da base **como o jogo a trazia**
// (atributos, drops, habilidades); o que muda vai por cima, nas mesmas tabelas de qualquer monstro editado (midgard_mobedit_drop, _attr, _extra).
// Refeito no boot e no mob_reload, antes das edições. Base 0 = do zero (corpo de Poring, sem drops nem habilidades).
//   - Nasce rascunho (#1216, DEC-53): dá para editar tudo e testar no Campo de Treino, mas não nasce em mapa, não é invocado e não conta em lugar
//     nenhum. `publicar` o põe no jogo; `descartar` o apaga de vez, com o histórico. Só rascunho pode ser apagado, e o ID dele volta a ficar livre.
//   - Depois de criado nunca some do banco: "excluir" é só desativar (decisão do usuário): sai dos mapas e não pode ser invocado; volta com tudo.
//   - No progresso, só onde o GM ligar (`c`, #1139): quem conta abates ou monta metas pergunta mobnovo_counts(). Arsenal nunca conta.
//     Desativado não conta em lugar nenhum; os abates e as cartas ficam guardados e voltam com ele. Na lista de Chefões aparece todo o que nasce em mapa.
//
// Aparência e mapas (`ex`), texto "chave=valor;..." em midgard_mobedit_extra (histórico em _extra_hist, com o mesmo `op` dos drops e atributos):
//   n nome em encodeURIComponent, até 23 bytes (só criado) · s desenho: ID de outro monstro ou arquivo próprio `ro_m<id>_<8 hex>` ·
//   z tamanho em % (30 a 400) · e efeitos visuais que ficam ligados, "678.679" (EF_*, até 5) ou "-" (tira os do jogo) ·
//   c onde conta (só criado), letras em ordem: a Álbum, b Bestiário, c Caçadas com Pedra da Alma e Arena, o Bossnia (as duas últimas só valem para MVP) · w onde nasce, "mapa:quantos:segundos,..." (só criado)
// O client recebe a lista inteira por `@mobedui visual` (todo jogador) e o aviso `@@event mobvisual` a cada mudança.
//
// Nascimento: um timer confere as listas dinâmicas dos mapas (moblist) com o que o cadastro pede, e só mexe na diferença. Assim o boot, um
// salvamento e o @reloadscript (que esvazia as listas) usam o mesmo caminho. As nossas linhas têm SPAWN_MARK no `filepath`.
// MVP (#1139): quem faz nascer é o relógio das Caçadas (cacadas_mvp.txt), que sobrevive ao reinício. Aqui só vai a lista, em $@mgo_row$[]
// ("monstro|mapa|segundos|quantos|onde conta|carta", total em $@mgo_n), e o NPC refaz o fim da tabela dele em cacadas_mvp::OnOwn.
// Mais de MVP_CLOCK_MAX no mesmo mapa, ou servidor sem as Caçadas: nasce pela lista do mapa, como os outros.
#pragma once

#include <memory>
#include <string>
#include <vector>

#include <common/cbasetypes.hpp>

struct s_mob_db;
class map_session_data;

namespace midgard {

/// Situação de um criado, a mesma do banco (`estado`) e do client.
enum e_mob_state : int32 { MOB_ACTIVE = 1, MOB_OFF = 2, MOB_DRAFT = 3 };
constexpr uint32 MOB_NEW_MIN = 31000, MOB_NEW_MAX = 31999, MOB_NEW_FIRST = 31234;
/// Monstro criado no editor. Barato: o jogo não usa a faixa.
constexpr bool mob_created(uint32 id) { return id >= MOB_NEW_MIN && id <= MOB_NEW_MAX; }

/// Conta em `where` ('a' Álbum, 'b' Bestiário, 'c' Caçadas, 'o' Bossnia)? Monstro do jogo: sempre true.
bool mobnovo_counts(uint32 id, char where);
/// Os criados e ativos que contam em `where`; 'c' e 'o' só trazem MVPs.
std::vector<uint32> mobnovo_counting(char where);
/// O texto `ex` com `where` ligado ou desligado, para gravar com mobnovo_commit.
std::string mobnovo_count_text(uint32 id, char where, bool on);

/// Lê as tabelas e põe os criados no mob_db. Antes de qualquer edição.
void mobnovo_load();
/// mob_reload: o mob_db foi refeito; põe os criados de volta.
void mobnovo_rebuild();
/// Nome, aparência e nascimento por cima do mob_db (depois do load/rebuild).
void mobnovo_apply();
void mobnovo_final();

/// 0 = do jogo, 1 = criado e ativo, 2 = criado e desativado, 3 = rascunho (e_mob_state).
int32 mobnovo_state(uint32 id);
uint32 mobnovo_base(uint32 id);
/// Cria um rascunho a partir da base (0 = do zero). Devolve o ID; 0 = `err` diz por quê. Não copia as edições da base: quem chama faz.
uint32 mobnovo_create(uint32 base, const std::string& name, const std::string& por, std::string& err);
/// Mudou alguma coisa num criado (tipo, mapas, drops, onde conta): nascimento, Bestiário e Álbum refazem a parte deles.
void mobnovo_refresh();
/// Desativa (sai dos mapas, inclusive os vivos) ou ativa: reativar e pôr um rascunho no jogo. false = erro no banco.
bool mobnovo_enable(uint32 id, bool on, const std::string& por);
/// Quem usa o desenho deste monstro (o nome de um deles). "" = ninguém.
std::string mobnovo_worn_by(uint32 id);
/// Rascunho descartado: tira da memória, inclusive o que estiver no Campo de Treino. As linhas do banco já saíram (mobedit).
void mobnovo_forget(uint32 id);

/// Põe um do lado do GM, com as edições salvas, sem renascer. "" = ok.
std::string mobnovo_summon(map_session_data& sd, uint32 id);
/// Tira os que foram invocados por mobnovo_summon. Devolve quantos.
int32 mobnovo_dismiss(uint32 id);
/// Invocados daquele monstro que ainda estão vivos.
int32 mobnovo_summoned(uint32 id);

std::string mobnovo_extra(uint32 id);
/// Confere e normaliza. "" = ok; senão o erro.
std::string mobnovo_check(uint32 id, const std::string& text, std::string& out);
/// Grava e aplica (`text` já normalizado). op 0 = sem histórico; `extra` = SQL na mesma transação.
bool mobnovo_commit(uint32 id, const std::string& text, uint32 op, const std::string& por, const std::string& extra = "");
/// "Voltar ao original": o criado mantém o nome e os mapas.
std::string mobnovo_reset_text(uint32 id);
/// Como era antes daquele salvamento; false = nada mudou desde então.
bool mobnovo_before(uint32 id, uint32 op, std::string& out);
uint32 mobnovo_last_op(uint32 id);
std::string mobnovo_hist(uint32 id);
/// Onde um criado e ativo nasce de verdade, com o tempo do admin das Caçadas por cima (#1072). per_day: quantos podem morrer lá num dia.
struct s_mob_place { std::string map; int32 qty; double per_day; };
std::vector<s_mob_place> mobnovo_places(uint32 id);
/// A primeira carta entre os drops, que é a que as Caçadas usam. 0 = nenhuma.
int32 mobnovo_card(uint32 id);
/// O que o admin das Caçadas pôs por cima do tempo do editor: [["mapa",minutos,quantos desligados],...]; mapa sem nada por cima não vem.
std::string mobnovo_clock(uint32 id);
/// [[id,"nome","desenho",tamanho,base,estado,"efeitos","onde conta"],...]
std::string mobnovo_visual();
/// Arquivos próprios em uso por qualquer monstro ou versão do histórico: ["ro_m31234_...",...]. "" = erro no banco.
std::string mobnovo_files();
/// Confere os nascimentos agora (o timer faz a cada 3 s). Devolve quantas linhas mudou.
int32 mobnovo_spawns_step();

/// mobedit.cpp: o monstro como o jogo o trazia (atributos e drops sem edição).
s_mob_db mobedit_pristine(const s_mob_db& mob);

}  // namespace midgard
