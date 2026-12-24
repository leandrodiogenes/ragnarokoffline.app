/**
 * NpcTexto — o texto de um NPC do editor, igual ao do servidor (npcedit.hpp), sem nada da tela: `read(texto)` e `write(npc)`.
 * npc: { on, name, map, x, y, dir, size, sprite, look: null | { sex, head, ... }, kind: 'janela' | 'fala' | 'enfeite', window, talk }
 */
/** Ordem do campo `a` do servidor, com os nomes do CharSprite. */
export const LOOK = ['sex', 'head', 'headpalette', 'bodypalette', 'body', 'accessory2', 'accessory3', 'accessory', 'robe', 'weapon', 'shield', 'sit'];
export const NAME_BYTES = 23, TALK_BYTES = 1500;
export const bytes = s => new TextEncoder().encode(s).length;
const encode = s => encodeURIComponent(s).replace(/[!'()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
const decode = s => { try { return decodeURIComponent(s || ''); } catch { return ''; } };

export function read(text) {
	const f = Object.fromEntries(String(text).split(';').map(p => [p[0], p.slice(2)])), [x, y] = (f.p || '0.0').split('.').map(Number), a = f.a ? f.a.split('.').map(Number) : null;
	return { on: f.e === '1', name: decode(f.n), map: f.m || '', x, y, dir: Number(f.d) || 0, size: Number(f.z) || 0, sprite: Number(f.s) || 0,
		look: a ? Object.fromEntries(LOOK.map((k, i) => [k, a[i] || 0])) : null, kind: f.f || 'enfeite', window: f.w || '', talk: decode(f.t) };
}
export function write(n) {
	const talk = n.kind !== 'enfeite' && n.talk.trim() ? n.talk.replace(/\r/g, '').replace(/\t/g, ' ').trimEnd() : '';
	return `e=${n.on ? 1 : 0};n=${encode(n.name.trim())};m=${n.map};p=${n.x}.${n.y};d=${n.dir};z=${n.size};s=${n.sprite}`
		+ (n.look ? `;a=${LOOK.map(k => Math.max(0, Math.trunc(Number(n.look[k]) || 0))).join('.')}` : '')
		+ `;f=${n.kind}${n.kind === 'janela' ? `;w=${n.window}` : ''}${talk ? `;t=${encode(talk)}` : ''}`;
}
/** O que falta para poder salvar ('' = nada). O servidor confere de novo. */
export function missing(n) {
	if (!n.name.trim()) return 'Dê um nome ao NPC.';
	if (bytes(n.name.trim()) > NAME_BYTES) return 'Nome longo demais: letra com acento conta duas.';
	if (/[#:"\\]/.test(n.name)) return 'O nome não pode ter # : " nem \\.';
	if (!n.sprite && !n.look) return 'Escolha a aparência.';
	if (!n.map) return 'Escolha o lugar.';
	if (n.kind === 'janela' && !n.window) return 'Escolha a janela que ele abre.';
	if (n.kind === 'fala' && !n.talk.trim()) return 'Escreva a fala.';
	if (bytes(n.talk) > TALK_BYTES) return 'A fala está longa demais.';
	return '';
}
