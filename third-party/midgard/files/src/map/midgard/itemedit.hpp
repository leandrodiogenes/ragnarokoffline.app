// Editor de itens no jogo, fase 1 (épico 61, #928). Plano: ro-source/docs/editor-itens/PLANO.md.
// Client: patches/ItemEditorWindow.js (janela, só GM 99) e patches/ItemEditLive.js (camada ao vivo, todo jogador).
//
// Nenhum arquivo do jogo é editado: as correções moram em midgard_itemedit_item (estado atual de cada item editado) e
// midgard_itemedit_hist (versão anterior de cada salvamento) e são aplicadas por cima do original, na memória:
//   - servidor: o View (item_data->look) muda na hora, e quem está vestindo o item recebe a aparência nova;
//   - client: nome, descrição, recurso do ícone, recurso da arte, ClassNum e View chegam pela ficha (`since`) e trocam o
//     ItemTable/ItemMeta/HatTable do client.
// O View é reaplicado no boot e depois do @reloaditemdb (gancho no atcommand.cpp, itemedit_reapply).
//
// Campos (chave de uma letra): n nome, d descrição, i recurso (ícone, arte e sprite no chão), a recurso da ilustração da carta
// (cardbmp, #992), c ClassNum, w View.
// Texto vai e volta como encodeURIComponent (com ' também em %27): só [A-Za-z0-9%-_.!~*()] no banco e no JSON.
// Campo ausente = original do jogo. Item com todos os campos ausentes = original (a linha fica, com versão nova, para os
// clients saberem que voltou).
//
// Protocolo (@itemedui <req> <verbo> ...; resposta inteira pela ponte por pacote):
//   since <versão>          -> ok|{"v":N,"gm":0|1,"d":[[id,{"n":"..","w":123,...}],...]}   todo jogador; o client guarda a versão
//   get <id>                -> ok|{"id":..,"aegis":"..","nome":"..","tipo":..,"loc":..,"look":..,"look0":..,"ed":{..},"h":N,"v":N,"at":"..","por":".."}
//   set <id> <k>=<valor> ... -k ...   (GM 99) grava (-k volta o campo ao original)  -> como o get
//   hist <id>               (GM 99) -> ok|{"d":[[hid,versão,"data","autor",{campos}],...]}   (50 mais novas primeiro)
//   undo <id>               (GM 99) volta à versão anterior (tira do histórico)        -> como o get
//   restore <id> <hid>      (GM 99) volta a uma versão do histórico (a atual vai para ele) -> como o get
//   reset <id>              (GM 99) volta ao original (a atual vai para o histórico)   -> como o get
//   histdel <id> <hid>      (GM 99) exclui uma versão do histórico; a do original do jogo (sem campos) nunca  -> como o get
//   list                    (GM 99) -> ok|{"d":[[id,versão,"data","autor","campos"],...]}  itens com alguma correção
// Aviso a todos os clients depois de cada mudança: @@event itemedit <id> <versão>
#pragma once

#include <common/cbasetypes.hpp>

class map_session_data;

namespace midgard {

void itemedit_init();
void itemedit_final();
int32 itemedit_ui(int32 fd, map_session_data* sd, const char* message);
/// Depois do @reloaditemdb: o item_db foi recriado; volta o View editado.
void itemedit_reapply();

}  // namespace midgard
