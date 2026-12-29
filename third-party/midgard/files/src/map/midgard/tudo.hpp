// Midgard -- Tudo que eu tenho (épico 97): a Kafra e as mochilas de todos os personagens da conta numa janela só, por Uso.
// Plano: ro-source/docs/itens-por-uso/PLANO.md; prévia aprovada: preview.html na mesma pasta. A janela é a TudoWindow (patches/tudo).
//
// Lugar: k<página> (1 = depósito principal), m<char_id> (mochila) e c<char_id> (carrinho). Personagem fora do jogo é lido do banco e é só
// consulta: mexer na mochila dele por ali pode duplicar ou perder item. Quem está no jogo sai da memória.
//   @tudoui <req> lugares
//     -> ok|{"eu":char_id,"u":"versão dos usos","k":[[página,"nome hex",ocupados,vagas ao todo,"versão"],...],
//            "m":[[char_id,"nome hex",classe,nível,"M|F",0 fora do jogo|1 no jogo|2 você,itens na mochila,"versão",itens no carrinho,"versão"],...]}
//        A versão muda quando o conteúdo muda: a janela só pede de novo o lugar que mudou. Depois de um lote, a resposta espera o banco gravar.
//   @tudoui <req> itens <lugar>,<lugar>,...
//     -> ok|{"l":[["lugar","versão",[linha,...]],...],"falta":["lugar",...]}     "falta" = não coube nesta resposta (a ponte recusa acima de 512 KB): peça de novo
//        linha: ["chave",item,qtd] ou ["chave",item,qtd,refino,atributo,[4 cartas],grau,"afixos",marcas,expira em]   chave: "s<slot>" ou "r<linha do banco>"
//        marcas: 1 não identificado, 2 preso (bound), 4 vestido, 8 favorito. Afixos: "id.valor.param/...".
//   @tudoui <req> usos <item>,<item>,...
//     -> ok|{"v":"versão","u":[[item,[seções](,{"c|a|f|t|p|g|s|b":[quantos,[[item feito ou "texto",qtd],...]]})],...]}
//        seções: e_secao, a primeira é a principal pela regra automática. c Cozinha, a Alquimia, f Ferreiro, t Tecelão, p outras produções, g Change Material,
//        s habilidade, b pet. Receitas em vigor, com as mudanças do admin. O que o jogador muda (Mudar uso) fica no @cdata, espaço `usos`.
//   @tudoui <req> mover <destino> <lugar>:<chave>.<item>.<qtd>,...
//     destino: m (a sua mochila), k<página> ou a (a casa de cada item, como o "onde" da Kafra). Vale com a Kafra fechada; origem: k<página>, a sua mochila
//     (m<você>) e, só para a mochila, o seu carrinho (c<você>).
//     -> ok|{"vao":n,"sem":sem casa,"casa":já estão nela,"cheio":casa cheia}; o resultado e o Desfazer vêm em @@event kafralote (lote.cpp).
//        Do carrinho: ok|{"vao":n,"feito":1}, na hora e sem Desfazer.
#pragma once

#include <vector>

#include <common/cbasetypes.hpp>

class map_session_data;

namespace midgard {

/// Seções da visão Uso. Os números também estão no TudoUso.js (SECOES) e no docs/itens-por-uso/gerar_servidor.py.
enum e_secao : uint8 {
	US_COZINHA = 2, US_ALQUIMIA, US_FERREIRO, US_TECELAO, US_REFINO, US_PRODUCAO, US_CHANGE,
	US_CURA = 11, US_BUFF, US_EXP, US_FEITO_COZ, US_FEITO_ALQ, US_PERGAMINHO, US_TELEPORTE, US_MELHORIA, US_INVOCAR, US_SKILL, US_OUTRO_USO,
	US_CX_EQUIP = 31, US_CX_EXP, US_CX_ALJAVA, US_CX_OUTRA,
	US_PET_DOMAR = 41, US_PET_EQUIP, US_PET_COMIDA, US_PET_OVO,
	US_ARMA = 51, US_CABECA, US_ARMADURA, US_ESCUDO, US_CAPA, US_CALCADO, US_ACESSORIO, US_SHADOW, US_COSTUME, US_MUNICAO, US_CARTA, US_EQ_OUTRO,
	US_QUEST = 71, US_MOEDA, US_NPC_COMPRA, US_NPC_NAO
};
/// Seções de um item, a principal primeiro (autoteste e, na etapa 2, as casas da Kafra por uso).
std::vector<uint8> tudo_secoes(uint32 item);
int32 tudo_ui(int32 fd, map_session_data* sd, const char* message);
void tudo_final();

}  // namespace midgard
