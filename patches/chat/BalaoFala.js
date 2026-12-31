/**
 * Balão em cima do seu personagem: só o que você falou (#1754, pedido do usuário em 2026-12-31).
 *
 * A fala e os avisos do servidor (resposta de @comando, módulos, NPC, EXP do @showexp) chegam pelos mesmos pacotes (0x8e e 0x2c1), e o jogo desenhava
 * balão para todos. É fala quando o texto começa com o nome do personagem, a mesma regra do ChatChannels.js; aviso fica só no chat. O nome da
 * habilidade ao conjurar e os balões de NPC, morador, pet e outros jogadores não passam por aqui.
 * Usado pelo Engine/MapEngine/Main.js e Entity.js; instalado por scripts/mochila/chat.py.
 */
import Session from 'Engine/SessionStorage.js';

const CANAL = /^\[?\s*#[^\]\s]+\s*\]?\s+/;   // "[ #main ] Nome : oi", canal de conversa do rAthena

export default function minhaFala(text) {
	const nome = Session.Entity?.display?.name || Session.character?.name || '';
	return !!nome && String(text || '').replace(CANAL, '').startsWith(`${nome} : `);
}
