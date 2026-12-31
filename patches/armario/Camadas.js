/**
 * Renderer/Entity/Camadas.js — camadas do Armário (épico 69, #1295): vários visuais no mesmo lugar, na ordem que o jogador escolheu.
 *
 * O pacote do jogo leva um desenho por lugar (accessory*, robe). A pilha chega por "@@event armario pilha <GID> <lista>" (armario.hpp) e fica
 * guardada por GID; o EntityRender chama `draw` no lugar do laço das peças só em quem tem pilha: os outros seguem o caminho do jogo.
 *
 * Lista da frente para trás: '0' topo, '1' meio, '2' baixo, '3' capa (o visual de cada lugar), 'h' cabelo, 'b' corpo, '<lugar>.<view>' camada
 * a mais, '-' na frente = escondida.
 *
 *   Camadas.receive('2000001 0.1690,0,2,1,h,b,3')   // aviso do servidor ('-' = sem pilha)
 *   Camadas.parse(texto)            // para o CharSprite: makeChar({ ..., pile: texto })
 *   Camadas.of(entity)              // pilha deste personagem ou null; serve também para a janela de Equipamento (GID "<id>_EQUIP")
 *   Camadas.remember([[cid, texto], ...], completa)   Camadas.recall(cid)   // última pilha vista de cada personagem: a seleção de personagem
 *                                   // acontece antes do servidor do mapa, então usa esta cópia (#1297)
 *   Camadas.redraw(views)           // Set de Views cujo arquivo mudou (Editor de itens, #1329): quem tem camada com um deles carrega de novo
 *   Camadas.ready(entity)           // os desenhos das camadas já chegaram (ou não existem)?
 *
 * Regra de costas: o que está depois do corpo passa para a frente, na ordem inversa. Capa continua obedecendo à tabela do jogo daquele desenho
 * (robePlacement), que é quem sabe de que lado ela fica em cada pose; a posição na lista decide a ordem entre as capas e, antes do corpo, a frente.
 */
import Client from 'Core/Client.js';
import Preferences from 'Core/Preferences.js';
import DB from 'DB/DBManager.js';
import RobeLayer from 'DB/Items/RobeLayer.js';
import { LAYER } from './EntityLayerOrder.js';

const CAPE = 3;
const PART = ['accessory2', 'accessory3', 'accessory', 'robe'];
const piles = new Map();   // GID -> pilha lida
const texts = new Map();   // GID -> a mesma pilha em texto, para copiar a aparência (retrato dos dados básicos, #1768)
export const textOf = gid => texts.get(Number(gid)) || '';

/** Texto -> [{ kind: 'hair' | 'body' | 'base' | 'extra', p, v, hidden }], da frente para trás; null = sem pilha. */
export function parse(text) {
	if (!text || text === '-') return null;
	return String(text).split(',').map(t => {
		if (t === 'h') return { kind: 'hair', p: -1 };
		if (t === 'b') return { kind: 'body', p: -1 };
		if (t.length === 1) return { kind: 'base', p: +t };
		const hidden = t[0] === '-', [p, v] = (hidden ? t.slice(1) : t).split('.').map(Number);
		return { kind: 'extra', p, v, hidden };
	});
}
export function receive(text) {
	const [gid, list] = String(text).trim().split(' ');
	const pile = parse(list);
	if (pile) { piles.set(+gid, pile); texts.set(+gid, list); } else { piles.delete(+gid); texts.delete(+gid); }
}
// ---------------------------------------------------------------- seleção de personagem (#1297)
const kept = Preferences.get('ArmarioPilhas', { p: {} }, 1.0);
/** Guarda a pilha destes personagens; `all`: a lista é a conta inteira, então quem não veio não tem mais. */
export function remember(list, all = false) {
	const next = all ? {} : { ...kept.p };
	for (const [cid, text] of list) if (text && text !== '-') next[cid] = text; else delete next[cid];
	if (JSON.stringify(next) === JSON.stringify(kept.p)) return;
	kept.p = next;
	kept.save?.();
}
export const recall = cid => kept.p?.[cid] || '';
/** Alguma camada usa um desenho que as tabelas carregadas ainda não conhecem? (seleção logo ao abrir o client) */
export const lacksTable = (text, job, sex) => (parse(text) || []).some(x => x.kind === 'extra' && !(x.p === CAPE && !RobeLayer.isHelmRobe(x.v) ? DB.getRobePath(x.v, job, sex) : DB.getHatPath(x.v, sex)));

const pileOf = entity => entity._pile !== undefined ? entity._pile : piles.size ? piles.get(typeof entity.GID === 'number' ? entity.GID : parseInt(entity.GID, 10)) : null;

/** A camada a mais é o próprio personagem com outra peça no lugar: assim a âncora, as cores, os efeitos e as regras da capa são as dele. */
function extra(entity, { p, v }) {
	const cape = p === CAPE, helm = cape && RobeLayer.isHelmRobe(v), files = { spr: null, act: null, pal: null, size: 1 };
	const actor = Object.create(entity), part = PART[p];
	Object.defineProperty(actor, part, { value: v, writable: true });
	Object.defineProperty(actor, 'files', { value: Object.create(entity.files, { [part]: { value: files } }) });
	if (cape) {
		Object.defineProperty(actor, '_robeIsHelm', { value: helm, writable: true });
		Object.defineProperty(actor, '_robeLayer', { value: undefined, writable: true });   // a camada do rascunho do editor é da peça de verdade
	}
	const out = { p, v, actor, files, type: cape && !helm ? 'robe' : 'head', settled: false };
	const path = cape && !helm ? DB.getRobePath(v, entity.job, entity._sex) : DB.getHatPath(v, entity._sex);
	const done = (spr, act) => { files.spr = `${spr}.spr`; files.act = `${act}.act`; out.settled = true; };
	const none = () => { out.settled = true; };
	if (!path) { none(); return out; }
	Client.loadFile(`${path}.act`);
	Client.loadFile(`${path}.spr`, () => done(path, path), () => {
		const other = cape && !helm && DB.getRobePathNoSex(v, entity.job, entity._sex);
		if (other) Client.loadFile(`${other}.spr`, () => done(other, path), none, { to_rgba: true }); else none();
	}, { to_rgba: true });
	return out;
}
const redrawn = new Map();   // View -> número da última troca de arquivo
let swaps = 0;
export function redraw(views) {
	swaps++;
	for (const v of views) redrawn.set(Number(v), swaps);
}

/** Pilha pronta para desenhar; refeita quando a pilha, a classe (montaria, transformação), o sexo ou o arquivo de uma camada muda. */
export function of(entity) {
	const pile = pileOf(entity);
	if (!pile) return null;
	const c = entity._pileView;
	if (c && c.pile === pile && c.job === entity.job && c.sex === entity._sex && c.files === entity.files) {
		if (c.swaps === swaps) return c;
		if (!c.items.some(i => redrawn.get(i.v) > c.swaps)) { c.swaps = swaps; return c; }
	}
	const base = [0, 1, 2, 3].map(p => ({ p, base: true, actor: entity, type: p === CAPE ? 'robe' : 'head' }));
	const items = [];
	let front = 0;
	pile.forEach((x, n) => {
		if (x.kind === 'body') front = items.length;
		else if (x.kind === 'hair') items.push({ p: -1, hair: true });
		else if (x.kind === 'base') items.push(Object.assign(base[x.p], { n }));
		else if (!x.hidden) items.push(Object.assign(extra(entity, x), { n }));
	});
	return entity._pileView = { pile, job: entity.job, sex: entity._sex, files: entity.files, items, front, swaps };
}
export const ready = entity => !of(entity)?.items.some(i => i.settled === false);

/** Peça de um lugar: as mesmas condições do laço do jogo (o mesmo desenho em dois lugares aparece uma vez). */
function shown(entity, i) {
	if (!i.base) return i.type === 'robe' || i.p === CAPE || !!entity.files.head.spr;   // transformado, sem cabeça: sem chapéus
	const a = entity.accessory, b = entity.accessory2, c = entity.accessory3;
	if (i.p === 0) return b > 0 && b !== a && b !== c;
	if (i.p === 1) return c > 0 && c !== a;
	if (i.p === 2) return a > 0;
	return entity.robe > 0;
}
const SIDE = { first: 0, helmFirst: 0, afterBody: 1, helmBody: 1, afterHats: 2, last: 2, helm: 2 };
const seqs = [[], [], [], []];   // atrás do corpo | logo depois do corpo | corpo para a frente | por cima de tudo; reaproveitadas a cada quadro
/** Peças de trás para a frente neste quadro. `headFirst`: poses em que o jogo desenha a cabeça antes do corpo. */
function plan(entity, view, direction, headFirst, placement) {
	const back = direction > 2 && direction < 6, [behind, mid, over, top] = seqs, { items, front } = view;
	for (const s of seqs) s.length = 0;
	for (let n = items.length - 1; n >= front; n--) {   // depois do corpo, do mais longe para o mais perto
		const i = items[n];
		if (!shown(entity, i)) continue;
		if (i.p !== CAPE) { if (back) top.unshift(i); else behind.push(i); continue; }
		const side = SIDE[placement(i.actor, direction)];
		if (side === 0) behind.push(i); else if (side === 1) mid.push(i); else if (side === 2) top.unshift(i);
	}
	const far = behind.length;
	for (let n = front - 1; n >= 0; n--) {
		const i = items[n];
		if (i.hair) over.push(i);
		else if (!shown(entity, i) || (i.p === CAPE && placement(i.actor, direction) === 'none')) continue;
		else if (i.p === CAPE && back) behind.splice(far, 0, i);   // de costas, a da frente é a mais longe
		else over.push(i);
	}
	const out = [...behind], body = { body: true };
	if (!headFirst) out.push(body, ...mid);
	for (const i of over) { out.push(i); if (headFirst && i.hair) out.push(body, ...mid); }
	out.push(...top);
	return out;
}

/** Desenha o personagem inteiro com a pilha. `order` = ordem das peças do jogo neste quadro; `paint` = renderElement do EntityRender. */
export function draw(entity, view, order, direction, position, paint, placement) {
	const files = entity.files, body = order.indexOf(LAYER.BODY), head = order.indexOf(LAYER.HEAD), first = Math.min(...[body, head].filter(n => n >= 0));
	const gear = layer => {
		if (layer === LAYER.SHIELD) { if (entity.shield > 0) paint(entity, files.shield, 'shield', position, true); }
		else if (layer === LAYER.WEAPON) { if (entity.weapon > 0) paint(entity, files.weapon, 'weapon', position, true); }
		else if (layer === LAYER.WEAPON_EFFECT) {
			paint(entity, files.weapon_effect, 'weapon_effect', position, true);
			if (entity.weapon > 0) paint(entity, files.weapon_trail, 'weapon_trail', position, true);
		}
	};
	const hot = entity._pileHot >= 0 ? entity._pileHot : -1, color = entity.effectColor, alpha = color[3];   // janela do Armário: só esta camada fica forte
	if (hot >= 0) color[3] = alpha * .22;
	for (let n = 0; n < first; n++) gear(order[n]);
	for (const i of plan(entity, view, direction, head >= 0 && head < body, placement)) {
		if (i.body) paint(entity, files.body, 'body', position, true);
		else if (i.hair) paint(entity, files.head, 'head', position, false);
		else {
			const f = i.base ? files[PART[i.p]] : i.files, type = i.base && i.p === CAPE && entity._robeIsHelm ? 'head' : i.type;
			if (type === 'head' && !entity._bodyAnchor) continue;   // antes do primeiro corpo desenhado não há onde prender
			if (i.n === hot) color[3] = alpha;
			paint(i.actor, f, type, position, type === 'robe');
			if (i.n === hot) color[3] = alpha * .22;
		}
	}
	for (let n = first; n < order.length; n++) gear(order[n]);
	color[3] = alpha;
}

const Camadas = { parse, receive, textOf, of, redraw, ready, draw, remember, recall, lacksTable };
export default Camadas;
