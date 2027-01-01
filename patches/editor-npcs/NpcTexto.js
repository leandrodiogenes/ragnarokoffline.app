/**
 * NpcTexto — o texto de um NPC do editor, igual ao do servidor (npcedit.hpp), sem nada da tela: `read(texto)` e `write(npc)`.
 * npc: { on, name, map, x, y, dir, places: [{ map, x, y, dir }] os outros lugares dele (#1505), size, sprite, look: null | { sex, head, ... }, kind: 'janela' | 'fala' | 'conversa' | 'loja' | 'teleporte' | 'curandeiro' |
 *        'placa' | 'script' | 'enfeite', window, talk, art: null | { side: 0 esquerda | 1 centro | 2 direita, file }, pages: [página],
 *        shop: { only, items: [{ id, price }] }, goes: [{ price, map, x, y, name }], heal: { fee, heals, minutes, buffs: [] }, script, scene, life,
 *        see: [condição] quem vê (vazio = todos), icon: null | { n: desenho, conds }, touch: null | { range, again, page } a conversa começa sozinha,
 *        swaps: [nome interno] NPCs do jogo que ele substitui (#1514), crafts: null = os das janelas que ele abre | [ofício] marcado à mão (#1437) }
 * life (#1213, #1214, #1237, #1238): { base, turn, mute: todos os sons calados, quiet: [nome do som calado], click, bye, range, stop, look, again, greets: [gesto], every, shuffle, moments: [gesto],
 *        walk: '' | 'a' área | 'r' rota, speed, pause: [mín, máx] em s, circle, points: [[x, y, mín, máx]] (mín -1 = a pausa da rota) }
 * gesto: { pose: -1 nenhuma | grupo do .act, secs: 0 uma vez | 1..60 | 99 enquanto conversa, emote: -1 | número, text: balão }
 * página (#1208) = uma fala: { u: número que não muda, talk (vazio: só faz as ações), art, gesture, detours: [{ conds: [peça], page }] (o primeiro que valer leva a outra fala), acts: [peça], limit: 0..4, opts: [{ text, conds: [peça], go }], go }
 *        peça (épico 94): { k, v }, no NpcPecas
 *        `go` da página só vale sem opções. go: { t: '' termina | 'p' outra fala | 'w' janela | 'm' outro mapa, page, window, map, x, y }
 */
import { ACT, COND, cloneList, missing, readList, titleOf, writeList } from './NpcPecas.js';

/** Ordem do campo `a` do servidor, com os nomes do CharSprite. */
export const LOOK = ['sex', 'head', 'headpalette', 'bodypalette', 'body', 'accessory2', 'accessory3', 'accessory', 'robe', 'weapon', 'shield', 'sit'];
export const NAME_BYTES = 23, TALK_BYTES = 1500, OPTION_BYTES = 60, BALLOON_BYTES = 120, SHOP = 100, GOES = 20, GO_BYTES = 40, SCENE_BYTES = 40, MOMENTS = 12, POINTS = 30, PLACES = 60, PAGES = 40, OPTIONS = 8, THINGS = 10, ZENY = 2000000000, AMOUNT = 30000, TEXT_MAX = 130000;
export const bytes = s => new TextEncoder().encode(s).length;
const encode = s => encodeURIComponent(s).replace(/[!'()*~]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
const decode = s => { try { return decodeURIComponent(s || ''); } catch { return ''; } };
const tidy = s => String(s).replace(/\r/g, '').replace(/\t/g, ' ').trimEnd();
const whole = (v, max) => Math.max(0, Math.min(max, Math.trunc(Number(v) || 0)));

const readArt = s => (s ? { side: Number(s[0]), file: s.slice(2) } : null);
const writeArt = a => `${a.side},${a.file}`;
/** De antes do épico 94: x=cobra, g=dá, e uma condição só por opção. */
const oldThings = (s, pay) => (s ? s.split(',').map(x => { const [t, a, b] = x.split(':'); return t === 'h' ? { k: 'cura', v: [] } : t === 'z' ? { k: pay ? 'cobraz' : 'daz', v: [a] } : { k: pay ? 'cobra' : 'da', v: [a, b] }; }) : []);
const readConds = s => (s === '-' ? [] : s.includes('~') ? readList(s, false) : [s[0] === 'n' ? { k: 'nivel', v: [s.slice(1)] } : s[0] === 'z' ? { k: 'zeny', v: [s.slice(1)] } : { k: 'item', v: s.slice(1).split('x') }]);
export const blankGo = (t = '', more = {}) => ({ t, page: 0, window: '', map: '', x: 0, y: 0, ...more });
export const blankOption = (text = '', go = blankGo(), conds = []) => ({ text, conds, go });
export const blankGesture = (more = {}) => ({ pose: -1, secs: 0, emote: -1, text: '', ...more });
export const hasGesture = g => g.pose >= 0 || g.emote >= 0 || !!g.text.trim();
export const blankPage = u => ({ u, talk: '', art: null, gesture: blankGesture(), detours: [], acts: [], limit: 0, opts: [], go: blankGo() });
export const blankLife = () => ({ base: 0, turn: false, mute: false, quiet: [], click: blankGesture(), bye: blankGesture(), range: 5, stop: 0, look: true, again: 30, greets: [], every: 20, shuffle: false, moments: [], walk: '', speed: 200, pause: [3, 3], circle: true, points: [] });
/** Os lugares do NPC (#1505). O primeiro é ele mesmo; só esse anda. */
export const placeAt = (n, i) => (i > 0 ? n.places[i - 1] : n);
export const allPlaces = n => [n, ...n.places];
/** Ofícios (#1437), como o OFICIOS do servidor (oficio_npc.hpp): quem fala com o NPC pode fabricar enquanto estiver perto dele. Ofício novo: uma linha aqui e uma lá. */
export const OFICIOS = [
	{ key: 'alquimia', nome: 'Alquimista', janela: 'Alquimia', faz: 'fazer alquimia' },
	{ key: 'cozinha', nome: 'Cozinheiro', janela: 'Cozinha', faz: 'cozinhar' },
	{ key: 'ferreiro', nome: 'Ferreiro', janela: 'Ferreiro', faz: 'usar a fornalha e fazer peças' },
	{ key: 'tecelao', nome: 'Tecelão', janela: 'Tecelao', faz: 'tecer e fazer visuais' },
	{ key: 'encantador', nome: 'Encantador', janela: 'Encantador', faz: 'encantar e trocar encantamentos' },
];
/** Ele abre esta janela, direto, pela conversa ou pelo script? */
export const opens = (n, janela) => (n.kind === 'janela' ? n.window === janela : n.kind === 'conversa' ? n.pages.some(p => (p.opts.length ? p.opts.map(o => o.go) : [p.go]).some(g => g.t === 'w' && g.window === janela) || p.acts.some(a => a.k === 'janela' && a.v[0] === janela))
	: n.kind === 'script' && new RegExp(`@@event janela ${janela}(?!\\w)`).test(n.script));
export const autoCrafts = n => OFICIOS.filter(o => opens(n, o.janela)).map(o => o.key);
export const craftsOf = n => n.crafts ?? autoCrafts(n);
/** O que só alguns tipos usam; todo NPC tem, para trocar de tipo sem perder o que já foi feito. */
export const blankMore = () => ({ shop: { only: false, items: [] }, goes: [], heal: { fee: 0, heals: true, minutes: 10, buffs: [] }, script: '', scene: '', places: [], see: [], icon: null, touch: null, swaps: [], crafts: null, life: blankLife() });
function readGesture(s) {
	const [pose, secs, emote, ...text] = String(s || '-.0.-.').split('.');
	return { pose: pose === '-' ? -1 : Number(pose), secs: Number(secs) || 0, emote: emote === '-' ? -1 : Number(emote), text: decode(text.join('.')) };
}
const writeGesture = g => `${g.pose < 0 ? '-' : g.pose}.${g.pose < 0 ? 0 : g.secs}.${g.emote < 0 ? '-' : g.emote}.${encode(g.text.trim())}`;
const readSpan = s => { const [a, b = a] = String(s).split('-').map(Number); return [a || 0, b || 0]; };
const writeSpan = (a, b) => { const lo = whole(Math.min(a, b), 600), hi = whole(Math.max(a, b), 600); return hi > lo ? `${lo}-${hi}` : String(lo); };
function readLife(f) {
	const l = blankLife();
	Object.assign(l, { base: Number(f.o) || 0, turn: f.u === '1', mute: f.v === '1', quiet: f.v && f.v !== '1' ? f.v.split(',').map(decode) : [], click: readGesture(f.i), bye: readGesture(f.x) });
	if (f.j) {
		const [h, ...list] = f.j.split(','), parts = h.split('.');
		if (parts.length > 4) Object.assign(l, { range: Number(parts[0]), look: false, greets: [readGesture(f.j.slice(parts[0].length + 1))] });   // formato de antes da #1238
		else Object.assign(l, { range: Number(parts[0]), stop: Number(parts[1]), look: parts[2] === '1', again: Number(parts[3]), greets: list.map(readGesture) });
	}
	if (f.r) { const [h, ...list] = f.r.split(','), [every, mix] = h.split('.'); Object.assign(l, { every: Number(every), shuffle: mix === '1', moments: list.map(readGesture) }); }
	if (f.y) { const [h, ...pts] = f.y.split(','), [walk, speed, pause, loop] = h.split('.'); Object.assign(l, { walk, speed: Number(speed), pause: readSpan(pause), circle: loop !== 'v', points: pts.map(p => { const [x, y, own] = p.split('.'); return [Number(x), Number(y), ...(own === undefined ? [-1, -1] : readSpan(own))]; }) }); }
	return l;
}
function writeLife(l) {
	const moments = l.moments.filter(hasGesture), greets = l.greets.filter(hasGesture);
	return `${l.base ? `;o=${l.base}` : ''}${l.turn ? ';u=1' : ''}${hasGesture(l.click) ? `;i=${writeGesture(l.click)}` : ''}${hasGesture(l.bye) ? `;x=${writeGesture(l.bye)}` : ''}${l.mute ? ';v=1' : l.quiet.length ? `;v=${l.quiet.map(encode).join(',')}` : ''}${greets.length || l.stop ? `;j=${whole(l.range, 14) || 1}.${whole(l.stop, 60)}.${l.look ? 1 : 0}.${whole(l.again, 3600)}${greets.map(g => `,${writeGesture(g)}`).join('')}` : ''}`
		+ (moments.length ? `;r=${whole(l.every, 3600)}.${l.shuffle ? 1 : 0},${moments.map(writeGesture).join(',')}` : '')
		+ (l.walk ? `;y=${l.walk}.${whole(l.speed, 1000)}.${writeSpan(...l.pause)}${l.walk === 'r' ? (l.circle ? '.c' : '.v') : ''},${l.points.map(([x, y, lo, hi]) => `${x}.${y}${l.walk === 'r' && lo >= 0 ? `.${writeSpan(lo, hi)}` : ''}`).join(',')}` : '');
}
function readMore(f) {
	const m = blankMore();
	if (f.l) { const [only, ...items] = f.l.split(','); m.shop = { only: only === '1', items: items.map(x => { const [id, price] = x.split(':').map(Number); return { id, price }; }) }; }
	if (f.g) m.goes = f.g.split(',').map(x => { const [price, map, px, py, ...name] = x.split('.'); return { price: Number(price), map, x: Number(px), y: Number(py), name: decode(name.join('.')) }; });
	if (f.h) { const [h, ...buffs] = f.h.split(','), [fee, heals, minutes] = h.split('.'); m.heal = { fee: Number(fee), heals: heals === '1', minutes: Number(minutes), buffs }; }
	return Object.assign(m, { script: decode(f.k), scene: decode(f.q), see: readList(f.V, false), icon: f.H ? { n: Number(f.H[0]), conds: readList(f.H.slice(2), false) } : null, swaps: f.X ? f.X.split(',').map(decode) : [],
		touch: f.T ? (([range, again, page]) => ({ range, again, page }))(f.T.split('.').map(Number)) : null, places: f.P ? f.P.split(',').map(p => { const [map, px, py, dir] = p.split('.'); return { map, x: Number(px), y: Number(py), dir: Number(dir) }; }) : [], crafts: f.O ? (f.O === '-' ? [] : f.O.split(',')) : null, life: readLife(f) });
}
const MODEL = {
	loja: n => `;l=${n.shop.only ? 1 : 0}${n.shop.items.map(x => `,${x.id}:${whole(x.price, ZENY)}`).join('')}`,
	teleporte: n => `;g=${n.goes.map(g => `${whole(g.price, ZENY)}.${g.map}.${whole(g.x, 9999)}.${whole(g.y, 9999)}.${encode(g.name.trim())}`).join(',')}`,
	curandeiro: n => `;h=${whole(n.heal.fee, ZENY)}.${n.heal.heals ? 1 : 0}.${whole(n.heal.minutes, 240)}${n.heal.buffs.map(b => `,${b}`).join('')}`,
	script: n => `;k=${encode(tidy(n.script))}`,
};
/** Tipos que falam o texto de `talk`; nos outros ele fica guardado no rascunho, mas não é salvo. */
export const TALKS = new Set(['janela', 'fala', 'placa', 'loja', 'teleporte', 'curandeiro']);
/** `by`: ':' no fim da fala, '.' no destino de uma opção. */
function readGo(s, by) {
	const [t, a, x, y] = String(s || '').split(by);
	return /^\d+$/.test(t) ? blankGo(Number(t) ? 'p' : '', { page: Number(t) }) : t === 'p' ? blankGo('p', { page: Number(a) }) : t === 'w' ? blankGo('w', { window: a }) : t === 'm' ? blankGo('m', { map: a, x: Number(x), y: Number(y) }) : blankGo();
}
const writeTarget = g => (g.t === 'p' ? String(g.page) : g.t === 'w' ? `w.${g.window}` : g.t === 'm' ? `m.${g.map}.${whole(g.x, 9999)}.${whole(g.y, 9999)}` : '0');
function readPage(text) {
	const f = Object.fromEntries(text.split('&').map(p => [p[0], p.slice(2)])), p = blankPage(Number(f.u));
	Object.assign(p, { talk: decode(f.t), art: readArt(f.c), gesture: readGesture(f.a), detours: f.D ? f.D.split(',').map(x => { const at = x.indexOf(':'); return { page: Number(x.slice(0, at)), conds: readList(x.slice(at + 1), false) }; }) : [], acts: [...oldThings(f.x, true), ...oldThings(f.g, false), ...readList(f.A, true)], limit: Number(f.l) || 0, go: readGo(f.f, ':') });
	if (f.o) p.opts = f.o.split(',').map(o => { const [to, cond, label] = o.split(':'); return { text: decode(label), conds: readConds(cond), go: readGo(to, '.') }; });
	return p;
}
function writePage(p) {
	const g = p.go, end = p.opts.length ? '' : g.t === 'p' ? `p:${g.page}` : g.t === 'w' ? `w:${g.window}` : g.t === 'm' ? `m:${g.map}:${whole(g.x, 9999)}:${whole(g.y, 9999)}` : '';
	return `u=${p.u}&t=${encode(tidy(p.talk))}${p.art ? `&c=${writeArt(p.art)}` : ''}${hasGesture(p.gesture) ? `&a=${writeGesture({ ...p.gesture, text: '' })}` : ''}${p.detours.length ? `&D=${p.detours.map(d => `${d.page}:${writeList(d.conds, false)}`).join(',')}` : ''}${p.acts.length ? `&A=${writeList(p.acts, true)}` : ''}${p.limit ? `&l=${p.limit}` : ''}`
		+ (p.opts.length ? `&o=${p.opts.map(o => `${writeTarget(o.go)}:${writeList(o.conds, false) || '-'}:${encode(o.text.trim())}`).join(',')}` : '') + (end ? `&f=${end}` : '');
}

export function read(text) {
	const f = Object.fromEntries(String(text).split(';').map(p => [p[0], p.slice(2)])), [x, y] = (f.p || '0.0').split('.').map(Number), a = f.a ? f.a.split('.').map(Number) : null;
	return { on: f.e === '1', name: decode(f.n), map: f.m || '', x, y, dir: Number(f.d) || 0, size: Number(f.z) || 0, sprite: Number(f.s) || 0,
		look: a ? Object.fromEntries(LOOK.map((k, i) => [k, a[i] || 0])) : null, kind: f.f || 'enfeite', window: f.w || '', talk: decode(f.t),
		art: readArt(f.c), pages: f.b ? f.b.split('|').map(readPage) : [], ...readMore(f) };
}
export function write(n) {
	const talk = TALKS.has(n.kind) && n.talk.trim() ? tidy(n.talk) : '';
	return `e=${n.on ? 1 : 0};n=${encode(n.name.trim())};m=${n.map};p=${n.x}.${n.y};d=${n.dir};z=${n.size};s=${n.sprite}`
		+ (n.look ? `;a=${LOOK.map(k => Math.max(0, Math.trunc(Number(n.look[k]) || 0))).join('.')}` : '')
		+ `;f=${n.kind}${n.kind === 'janela' ? `;w=${n.window}` : ''}${talk ? `;t=${encode(talk)}` : ''}${n.art && n.kind !== 'enfeite' && n.kind !== 'script' ? `;c=${writeArt(n.art)}` : ''}`
		+ (n.kind === 'conversa' ? `;b=${n.pages.map(writePage).join('|')}` : '') + (MODEL[n.kind]?.(n) || '') + (n.scene.trim() ? `;q=${encode(n.scene.trim())}` : '') + (n.places.length ? `;P=${n.places.map(p => `${p.map}.${p.x}.${p.y}.${p.dir}`).join(',')}` : '') + (n.crafts ? `;O=${n.crafts.join(',') || '-'}` : '') + (n.see.length ? `;V=${writeList(n.see, false)}` : '') + (n.icon ? `;H=${n.icon.n}!${writeList(n.icon.conds, false)}` : '')
		+ (n.touch && n.kind === 'conversa' ? `;T=${n.touch.range}.${n.touch.again}.${n.touch.page}` : '') + (n.swaps.length ? `;X=${n.swaps.map(encode).join(',')}` : '') + writeLife(n.life);
}
export const clone = n => ({ ...n, look: n.look ? { ...n.look } : null, art: n.art ? { ...n.art } : null, pages: structuredClone(n.pages), places: structuredClone(n.places), see: cloneList(n.see), icon: n.icon && { n: n.icon.n, conds: cloneList(n.icon.conds) }, touch: n.touch && { ...n.touch }, swaps: [...n.swaps], shop: structuredClone(n.shop), goes: structuredClone(n.goes), heal: structuredClone(n.heal), crafts: n.crafts && [...n.crafts], life: structuredClone(n.life) });

const goMissing = (g, all) => (g.t === 'w' && !g.window ? 'escolha a janela que abre.' : g.t === 'm' && !(g.map && g.x > 0 && g.y > 0) ? 'escolha o destino.' : g.t === 'p' && !all.some(q => q.u === g.page) ? 'escolha o que vem depois.' : '');
/** O que falta numa fala: null ou { why, opt: número da opção (-1 = a própria fala) }. */
export function pageProblem(p, all) {
	const no = (why, opt = -1) => ({ why, opt });
	if (!p.talk.trim() && (p.opts.length || (!p.acts.length && !p.detours.length && !p.go.t))) return no('escreva o que o NPC fala.');
	if (bytes(p.talk) > TALK_BYTES) return no('a fala está longa demais.');
	for (const d of p.detours) {
		if (!d.conds.length) return no('diga quando o desvio vale, ou tire-o.');
		if (!all.some(q => q.u === d.page) || d.page === p.u) return no('escolha para onde o desvio leva.');
		for (const c of d.conds) { const why = missing(COND, c); if (why) return no(`desvio, ${titleOf(COND, c)}: ${why}.`); }
	}
	for (const a of p.acts) { const why = missing(ACT, a); if (why) return no(`${titleOf(ACT, a)}: ${why}.`); }
	const end = p.acts.find(a => ACT[a.k]?.ends);
	if (end && (p.opts.length || p.go.t)) return no(`${titleOf(ACT, end)} termina a conversa: tire as opções e o que vem depois.`);
	if (p.acts.filter(a => ACT[a.k]?.ends).length > 1) return no('só uma janela pode abrir no fim da conversa.');
	for (const [i, o] of p.opts.entries()) {
		if (!o.text.trim()) return no('escreva o texto da opção.', i);
		if (o.text.includes(':')) return no('o texto da opção não pode ter dois-pontos.', i);
		if (bytes(o.text.trim()) > OPTION_BYTES) return no('o texto da opção está longo demais.', i);
		for (const c of o.conds) { const why = missing(COND, c); if (why) return no(`condição ${titleOf(COND, c)}: ${why}.`, i); }
		const why = goMissing(o.go, all);
		if (why) return no(why, i);
	}
	const why = p.opts.length ? '' : goMissing(p.go, all);
	return why ? no(why) : null;
}
export const inArea = n => { const [[a, b], [c, d]] = n.life.points; return n.x >= Math.min(a, c) && n.x <= Math.max(a, c) && n.y >= Math.min(b, d) && n.y <= Math.max(b, d); };
/** O que falta para poder salvar: null ou { why, tab, u, opt }. O servidor confere de novo. */
export function problem(n) {
	const no = (why, tab, more = {}) => ({ why, tab, ...more });
	if (!n.name.trim()) return no('Dê um nome ao NPC.', 'name');
	if (bytes(n.name.trim()) > NAME_BYTES) return no('Nome longo demais: letra com acento conta duas.', 'name');
	if (/[#:"\\]/.test(n.name)) return no('O nome não pode ter # : " nem \\.', 'name');
	if (!n.sprite && !n.look) return no('Escolha a aparência.', 'look');
	if (!n.map) return no('Escolha o lugar.', 'place');
	if (new Set(allPlaces(n).map(p => `${p.map} ${p.x} ${p.y}`)).size <= n.places.length) return no('Dois lugares estão na mesma célula.', 'place');
	if (n.kind === 'janela' && !n.window) return no('Escolha a janela que ele abre.', 'does');
	if (n.kind === 'fala' && !n.talk.trim()) return no('Escreva a fala.', 'does');
	if (n.kind === 'placa' && !n.talk.trim()) return no('Escreva o texto da placa.', 'does');
	if (n.kind === 'script' && !n.script.trim()) return no('Escreva o script.', 'does');
	if (n.kind === 'loja' && !n.shop.items.length) return no('Escolha o que a loja vende.', 'does');
	if (n.kind === 'loja' && n.shop.items.some(x => !(x.price >= 1))) return no('Dê um preço a cada item da loja.', 'does');
	if (n.kind === 'teleporte') {
		if (!n.goes.length) return no('Escolha pelo menos um destino.', 'does');
		if (n.goes.some(g => !g.name.trim())) return no('Dê um nome a cada destino.', 'does');
		if (n.goes.some(g => g.name.includes(':') || bytes(g.name.trim()) > GO_BYTES)) return no('Nome de destino: até 40 letras, sem dois-pontos.', 'does');
		if (n.goes.some(g => !g.map || !(g.x > 0) || !(g.y > 0))) return no('Diga o mapa e a posição de cada destino.', 'does');
	}
	if (n.kind === 'curandeiro' && !n.heal.heals && !n.heal.buffs.length) return no('Escolha a cura ou pelo menos uma bênção.', 'does');
	if (n.kind === 'curandeiro' && !(n.heal.minutes >= 1)) return no('Diga quanto as bênçãos duram.', 'does');
	const l = n.life;
	if (bytes(n.scene.trim()) > SCENE_BYTES) return no('O nome da cena está longo demais.', 'place');
	if ([l.click, l.bye, ...l.greets, ...l.moments].some(g => bytes(g.text.trim()) > BALLOON_BYTES)) return no('Um balão passou de 120 letras.', 'life');
	if (l.moments.some(hasGesture) && !(l.every >= 5)) return no('De tempos em tempos: use pelo menos 5 segundos.', 'life');
	if (l.walk === 'a' && l.points.length !== 2) return no('Marque a área onde ele anda.', 'life');
	if (l.walk === 'a' && !inArea(n)) return no('Ele está fora da área onde anda.', 'place');
	if (l.walk === 'r' && l.points.length < 2) return no('Marque pelo menos dois pontos da rota.', 'life');
	for (const c of [...n.see, ...(n.icon?.conds || [])]) { const why = missing(COND, c); if (why) return no(`Condição ${titleOf(COND, c)}: ${why}.`, 'life'); }
	if (n.touch && n.kind === 'conversa' && !n.pages.some(p => p.u === n.touch.page)) return no('Começar sozinho: escolha uma fala.', 'life');
	if (n.kind !== 'conversa') return TALKS.has(n.kind) && bytes(n.talk) > TALK_BYTES ? no('A fala está longa demais.', 'does') : write(n).length > TEXT_MAX ? no('O script ficou grande demais.', 'does') : null;
	for (const p of n.pages) { const bad = pageProblem(p, n.pages); if (bad) return no(`Conversa: ${bad.why}`, 'does', { u: p.u, opt: bad.opt }); }
	return write(n).length > TEXT_MAX ? no('A conversa ficou grande demais. Divida em dois NPCs.', 'does') : null;
}
