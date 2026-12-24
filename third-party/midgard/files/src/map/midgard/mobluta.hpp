// Midgard -- Como o monstro luta: habilidades (#1050), chefe/MVP e fases por HP (#1051), épico 66. Regra: DEC-44.
// Plano: ro-source/docs/editor-monstros/PLANO.md. Quem atende a janela é o mobedit (@mobedui).
//
// Texto `lu`, em midgard_mobedit_luta (histórico em _luta_hist, com o mesmo `op` das outras edições): "k=<linhas>|f=<fases>|t=<tipo>". Só o que muda.
//   k  a lista inteira de habilidades (sem o k = a do jogo; "k=-" = nenhuma). Linhas separadas por ";", 13 campos separados por ",":
//        momento, habilidade, nível, chance (0,01%), conjuração (ms), recarga (ms), interrompível (0|1), alvo, condição, valor da condição,
//        v0.v1.v2.v3.v4 (o que cada habilidade usa; nas de chamar monstros são os IDs), emoção (-1 = nenhuma), fala
//      momento, alvo e condição são os números do rAthena (MobSkillState, e_mob_skill_target, e_mob_skill_condition).
//      fala: vazio, "@<id>" (uma do jogo, mob_chat_db) ou o texto em encodeURIComponent.
//   f  fases, da maior % de HP para a menor, separadas por ";", 9 campos:
//        HP %, ataque %, defesa %, velocidade %, velocidade de ataque % (100 = como no início; ataque físico e mágico, DEF e MDEF juntos),
//        efeitos ("678.679", "" = não muda), tamanho % (0 = não muda), fala (texto), capangas ("id.id:quantos" ou "")
//      Uma fase vale até a próxima; curar-se não volta de fase; renascer volta ao começo.
//   t  0 comum, 1 chefe, 2 MVP. Só monstro criado: nos do jogo o progresso depende disso (DEC-42). As imunidades são da aba Atributos.
//
// Aplicado no s_mob_db em memória (a lista do jogo fica guardada), então quem já está no mapa luta do jeito novo na hora.
// Campo de Treino: o rascunho vai num s_mob_db próprio daquele monstro (luta_try); o cadastro não muda.
// Fase com efeito ou tamanho: "@@event mobfase <gid> <efeitos|-> <tamanho>" a quem está perto, repetido a cada 3 s para quem chega depois.
#pragma once

#include <memory>
#include <set>
#include <string>
#include <vector>

#include <common/cbasetypes.hpp>

struct mob_data;
struct s_mob_db;
struct s_mob_skill;
struct status_data;

namespace midgard {

void luta_load();
/// Depois do mob_reload (e do load): as listas do jogo são outras; aplica tudo de novo.
void luta_apply();
void luta_final();

std::string luta_text(uint32 id);
/// Confere e normaliza. "" = ok; senão o erro.
std::string luta_check(uint32 id, const std::string& text, std::string& out);
/// Grava e aplica (`text` já normalizado). op 0 = sem histórico; `extra` = SQL na mesma transação.
bool luta_commit(uint32 id, const std::string& text, uint32 op, const std::string& por, const std::string& extra = "");
bool luta_before(uint32 id, uint32 op, std::string& out);
uint32 luta_last_op(uint32 id);
std::string luta_hist(uint32 id);

/// Quem ele chama (habilidades mudadas e fases).
std::set<int32> luta_calls(uint32 id);
/// O primeiro monstro com luta editada que chama `id`. 0 = nenhum.
uint32 luta_called_by(uint32 id);
/// Rascunho descartado: esquece as edições dele. Antes de sair do mob_db.
void luta_forget(uint32 id);

/// Tipo escolhido no texto: -1 = o da base.
int32 luta_type_in(const std::string& text);
int32 luta_type(uint32 id);
/// Põe o tipo nos atributos (classe e modo MVP). -1 não mexe.
void luta_set_type(status_data& s, int32 type);

/// Habilidades do jogo, sem a edição.
std::vector<std::shared_ptr<s_mob_skill>> luta_native(const s_mob_db& mob);
/// As do jogo no formato do `k`, e as falas do jogo citadas: {"123":"texto",...}.
std::string luta_native_text(const s_mob_db& mob);
std::string luta_native_chats(const s_mob_db& mob);
/// Habilidades que dá para escolher: [[id,"NOME","descrição",nível máximo que o jogo usa,quantos monstros usam,1 = no chão,alvo mais comum],...]
std::string luta_skills();

/// Rascunho num monstro só (Campo de Treino). Chamar depois dos atributos; `text` já conferido.
void luta_try(mob_data& md, const std::string& text);
/// Ganchos: mob_damage (o HP já desceu) e mob_spawn.
void luta_hit(mob_data& md);
void luta_on_spawn(mob_data& md);
/// Fase em que o monstro está (0 = antes da primeira). Para os testes.
int32 luta_phase(const mob_data& md);

}  // namespace midgard
