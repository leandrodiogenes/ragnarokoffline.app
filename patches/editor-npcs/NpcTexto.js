/**
 * NpcTexto — o texto de um NPC do editor, igual ao do servidor (npcedit.hpp), sem nada da tela: `read(texto)` e `write(npc)`.
 * npc: { on, name, map, x, y, dir, size, sprite, look: null | { sex, head, ... }, kind: 'janela' | 'fala' | 'conversa' | 'enfeite', window, talk,
 *        art: null | { side: 0 esquerda | 1 centro | 2 direita, file }, pages: [página] }
 * página (#1208) = uma fala: { u: número que não muda, talk, art, cost: [coisa], give: [coisa], limit: 0..4, opts: [{ text, cond, go }], go }
 *        `go` da página só vale sem opções. go: { t: '' termina | 'p' outra fala | 'w' janela | 'm' outro mapa, page, window, map, x, y }
 * coisa: { t: 'z' zeny | 'i' item | 'h' cura, id, n };  cond: { t: '' sempre | 'n' nível | 'z' zeny | 'i' item, a, b }
 */
/** Ordem do campo `a` do servidor, com os nomes do CharSprite. */
export const LOOK = ['sex', 'head', 'headpalette', 'bodypalette', 'body', 'accessory2', 'accessory3', 'accessory', 'robe', 'weapon', 'shield', 'sit'];
export const NAME_BYTES = 23, TALK_BYTES = 1500, OPTION_BYTES = 60, PAGES = 40, OPTIONS = 8, THINGS = 10, ZENY = 2000000000, AMOUNT = 30000, TEXT_MAX = 28000;
export const bytes = s => new TextEncoder().encode(s).length;
const encode = s => encodeURIComponent(s).replace(/[!'()*~]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
const decode = s => { try { return decodeURIComponent(s || ''); } catch { return ''; } };
const tidy = s => String(s).replace(/\r/g, '').replace(/\t/g, ' ').trimEnd();
const whole = (v, max) => Math.max(0, Math.min(max, Math.trunc(Number(v) || 0)));

const readArt = s => (s ? { side: Number(s[0]), file: s.slice(2) } : null);
const writeArt = a => `${a.side},${a.file}`;
const readThings = s => (s ? s.split(',').map(x => { const [t, a, b] = x.split(':'); return t === 'z' ? { t, id: 0, n: Number(a) } : t === 'i' ? { t, id: Number(a), n: Number(b) } : { t: 'h', id: 0, n: 0 }; }) : []);
const writeThings = list => list.map(x => (x.t === 'h' ? 'h' : x.t === 'z' ? `z:${whole(x.n, ZENY)}` : `i:${x.id}:${whole(x.n, AMOUNT)}`)).join(',');
const readCond = s => { const [a, b] = s.slice(1).split('x').map(Number); return s === '-' ? { t: '', a: 0, b: 0 } : { t: s[0], a: a || 0, b: b || 0 }; };
const writeCond = c => (c.t ? `${c.t}${whole(c.a, ZENY)}${c.t === 'i' ? `x${whole(c.b, AMOUNT)}` : ''}` : '-');
export const blankGo = (t = '', more = {}) => ({ t, page: 0, window: '', map: '', x: 0, y: 0, ...more });
export const blankOption = (text = '', go = blankGo()) => ({ text, cond: { t: '', a: 0, b: 0 }, go });
export const blankPage = u => ({ u, talk: '', art: null, cost: [], give: [], limit: 0, opts: [], go: blankGo() });
/** `by`: ':' no fim da fala, '.' no destino de uma opção. */
function readGo(s, by) {
	const [t, a, x, y] = String(s || '').split(by);
	return /^\d+$/.test(t) ? blankGo(Number(t) ? 'p' : '', { page: Number(t) }) : t === 'p' ? blankGo('p', { page: Number(a) }) : t === 'w' ? blankGo('w', { window: a }) : t === 'm' ? blankGo('m', { map: a, x: Number(x), y: Number(y) }) : blankGo();
}
const writeTarget = g => (g.t === 'p' ? String(g.page) : g.t === 'w' ? `w.${g.window}` : g.t === 'm' ? `m.${g.map}.${whole(g.x, 9999)}.${whole(g.y, 9999)}` : '0');
function readPage(text) {
	const f = Object.fromEntries(text.split('&').map(p => [p[0], p.slice(2)])), p = blankPage(Number(f.u));
	Object.assign(p, { talk: decode(f.t), art: readArt(f.c), cost: readThings(f.x), give: readThings(f.g), limit: Number(f.l) || 0, go: readGo(f.f, ':') });
	if (f.o) p.opts = f.o.split(',').map(o => { const [to, cond, label] = o.split(':'); return { text: decode(label), cond: readCond(cond), go: readGo(to, '.') }; });
	return p;
}
function writePage(p) {
	const g = p.go, end = p.opts.length ? '' : g.t === 'p' ? `p:${g.page}` : g.t === 'w' ? `w:${g.window}` : g.t === 'm' ? `m:${g.map}:${whole(g.x, 9999)}:${whole(g.y, 9999)}` : '';
	return `u=${p.u}&t=${encode(tidy(p.talk))}${p.art ? `&c=${writeArt(p.art)}` : ''}${p.cost.length ? `&x=${writeThings(p.cost)}` : ''}${p.give.length ? `&g=${writeThings(p.give)}` : ''}${p.limit ? `&l=${p.limit}` : ''}`
		+ (p.opts.length ? `&o=${p.opts.map(o => `${writeTarget(o.go)}:${writeCond(o.cond)}:${encode(o.text.trim())}`).join(',')}` : '') + (end ? `&f=${end}` : '');
}

export function read(text) {
	const f = Object.fromEntries(String(text).split(';').map(p => [p[0], p.slice(2)])), [x, y] = (f.p || '0.0').split('.').map(Number), a = f.a ? f.a.split('.').map(Number) : null;
	return { on: f.e === '1', name: decode(f.n), map: f.m || '', x, y, dir: Number(f.d) || 0, size: Number(f.z) || 0, sprite: Number(f.s) || 0,
		look: a ? Object.fromEntries(LOOK.map((k, i) => [k, a[i] || 0])) : null, kind: f.f || 'enfeite', window: f.w || '', talk: decode(f.t),
		art: readArt(f.c), pages: f.b ? f.b.split('|').map(readPage) : [] };
}
export function write(n) {
	const talk = (n.kind === 'janela' || n.kind === 'fala') && n.talk.trim() ? tidy(n.talk) : '';
	return `e=${n.on ? 1 : 0};n=${encode(n.name.trim())};m=${n.map};p=${n.x}.${n.y};d=${n.dir};z=${n.size};s=${n.sprite}`
		+ (n.look ? `;a=${LOOK.map(k => Math.max(0, Math.trunc(Number(n.look[k]) || 0))).join('.')}` : '')
		+ `;f=${n.kind}${n.kind === 'janela' ? `;w=${n.window}` : ''}${talk ? `;t=${encode(talk)}` : ''}${n.art && n.kind !== 'enfeite' ? `;c=${writeArt(n.art)}` : ''}`
		+ (n.kind === 'conversa' ? `;b=${n.pages.map(writePage).join('|')}` : '');
}
export const clone = n => ({ ...n, look: n.look ? { ...n.look } : null, art: n.art ? { ...n.art } : null, pages: structuredClone(n.pages) });

const goMissing = (g, all) => (g.t === 'w' && !g.window ? 'escolha a janela que abre.' : g.t === 'm' && !(g.map && g.x > 0 && g.y > 0) ? 'escolha o destino.' : g.t === 'p' && !all.some(q => q.u === g.page) ? 'escolha o que vem depois.' : '');
/** O que falta numa fala: null ou { why, opt: número da opção (-1 = a própria fala) }. */
export function pageProblem(p, all) {
	const no = (why, opt = -1) => ({ why, opt });
	if (!p.talk.trim()) return no('escreva o que o NPC fala.');
	if (bytes(p.talk) > TALK_BYTES) return no('a fala está longa demais.');
	if ([...p.cost, ...p.give].some(x => x.t !== 'h' && !(x.n >= 1))) return no('diga quanto cobra ou dá, em Trocas e arte.');
	for (const [i, o] of p.opts.entries()) {
		if (!o.text.trim()) return no('escreva o texto da opção.', i);
		if (o.text.includes(':')) return no('o texto da opção não pode ter dois-pontos.', i);
		if (bytes(o.text.trim()) > OPTION_BYTES) return no('o texto da opção está longo demais.', i);
		if (o.cond.t && (!(o.cond.a >= 1) || (o.cond.t === 'i' && !(o.cond.b >= 1)))) return no('complete quem vê a opção.', i);
		const why = goMissing(o.go, all);
		if (why) return no(why, i);
	}
	if (p.opts.length && p.opts.every(o => o.cond.t)) return no('deixe pelo menos uma opção que todos veem.', 0);
	const why = p.opts.length ? '' : goMissing(p.go, all);
	return why ? no(why) : null;
}
/** O que falta para poder salvar: null ou { why, tab, u, opt }. O servidor confere de novo. */
export function problem(n) {
	const no = (why, tab, more = {}) => ({ why, tab, ...more });
	if (!n.name.trim()) return no('Dê um nome ao NPC.', 'name');
	if (bytes(n.name.trim()) > NAME_BYTES) return no('Nome longo demais: letra com acento conta duas.', 'name');
	if (/[#:"\\]/.test(n.name)) return no('O nome não pode ter # : " nem \\.', 'name');
	if (!n.sprite && !n.look) return no('Escolha a aparência.', 'look');
	if (!n.map) return no('Escolha o lugar.', 'place');
	if (n.kind === 'janela' && !n.window) return no('Escolha a janela que ele abre.', 'does');
	if (n.kind === 'fala' && !n.talk.trim()) return no('Escreva a fala.', 'does');
	if (n.kind !== 'conversa') return bytes(n.talk) > TALK_BYTES ? no('A fala está longa demais.', 'does') : null;
	for (const p of n.pages) { const bad = pageProblem(p, n.pages); if (bad) return no(`Conversa: ${bad.why}`, 'does', { u: p.u, opt: bad.opt }); }
	return write(n).length > TEXT_MAX ? no('A conversa ficou grande demais. Divida em dois NPCs.', 'does') : null;
}
