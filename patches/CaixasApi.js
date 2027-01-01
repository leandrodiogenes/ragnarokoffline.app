/**
 * UI/Components/CaixasWindow/CaixasApi.js — a conversa com o módulo `caixas` (#943), usada pela janela Caixas e pela aba Caixas do
 * Editor de itens. As listas moram só no servidor (caixas.hpp); quem muda avisa a outra janela por aqui.
 *
 *   await CaixasApi.call('pool 2912355 0')      // JSON da resposta; lança o erro do servidor
 *   await CaixasApi.load()                      // lê a config (e descobre as caixas criadas); CaixasApi.learn(cfg) se já a tem
 *   CaixasApi.boxes()                           // [{ k: 't6' | 'arsenal' | '2912355'..., t: nome, g: 'ARPG' | 'Novas' | 'Criadas' | 'Jogo', rule?, own?, game? }]
 *                                               // own = a chave é o ID do item (criada, ou do jogo assumida: game, #1163)
 *   CaixasApi.stacks(id)                        // o item empilha? (só então vale a quantidade)
 *   const o = await CaixasApi.origins()         // em que caixas cada item já vem (#1162), nossas e do jogo
 *     o.own(id) -> ['arsenal', '2912355'...]   o.game(id) -> [ids das caixas do jogo, as que dá para conseguir primeiro]   o.reach(caixa)
 *     o.icons(id) -> elemento com os ícones (nossas, do jogo que dá para conseguir, as outras apagadas, +N) ou null
 *   CaixasApi.ORIGIN_FILTERS(() => o)            // filtros prontos para o ItemPicker
 *   await CaixasApi.fora(ids, volta)            // tira da loja de cash e dos pacotes dela (ou devolve)
 *   CaixasApi.onChange(fn)  CaixasApi.changed(quem)   // fn(quem) quando uma lista muda pela outra janela
 *
 * O transporte chega pela ponte (`setTransport` da CaixasWindow, registrada no ExtensionBridge).
 */
import ItemMeta from 'UI/Components/ItemMeta/ItemMeta.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import PopupMenu from 'UI/Components/PopupMenu/PopupMenu.js';
import { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';

export const CMD = 'caixasui';
const FIXED = [
	...[1, 2, 3, 4, 5, 6].map(t => ({ k: `t${t}`, t: `Caixa ARPG T${t}`, g: 'ARPG' })),
	{ k: 'arsenal', t: 'Arsenal', g: 'Novas', rule: 'ars' },
	{ k: 'relicario', t: 'Relicário', g: 'Novas', rule: 'rel' },
	{ k: 'cos_comum', t: 'Costume · comum', g: 'Novas' },
	{ k: 'cos_raro', t: 'Costume · raro', g: 'Novas' },
	{ k: 'shadow', t: 'Caixa de Shadow', g: 'Novas' },
];
let ask = null, own = [];
const listeners = new Set();

export function setTransport(fn) { ask = fn; }
export async function call(line, timeout = 8000) {
	if (!ask) throw new Error('Servidor indisponível.');
	const text = String(await ask(CMD, line, timeout));
	const bar = text.indexOf('|');
	const head = bar < 0 ? text : text.slice(0, bar), body = bar < 0 ? '' : text.slice(bar + 1);
	if (head !== 'ok') throw new Error(body || 'Resposta inesperada do servidor.');
	return body ? JSON.parse(body) : {};
}
/** Acha as caixas criadas numa resposta do `cfg` (chaves n<ID>_on). */
export function learn(cfg) {
	own = Object.keys(cfg?.c || {}).map(k => /^n(\d+)_on$/.exec(k)?.[1]).filter(Boolean).sort((a, b) => a - b);
	return cfg;
}
/** Tira itens da loja de cash e das caixas que só ela dá, ou devolve (#1855, GM) -> { n: itens, c: caixas mudadas, nao: [[caixa, porquê]] }. Avise com `changed`. */
export async function fora(ids, volta = false) {
	const out = { n: 0, c: 0, nao: [] };
	for (let i = 0; i < ids.length; i += 400) { const r = await call(`${volta ? 'volta' : 'fora'} ${ids.slice(i, i + 400).join(',')}`, 30000); out.n += r.n || 0; out.c += r.c || 0; out.nao.push(...r.nao || []); }
	return out;
}
export const load = async () => learn(await call('cfg'));
export const boxes = () => [...FIXED, ...own.map(k => ({ k, t: itemName(Number(k)) || `Caixa #${k}`, g: Number(k) >= 2900000 ? 'Criadas' : 'Jogo', own: true, game: Number(k) < 2900000 }))];
const NO_STACK = new Set(['Weapon', 'Armor', 'Shadowgear', 'Petegg', 'Petarmor']);
export const stacks = id => !NO_STACK.has(ItemMeta.get(id)?.type);
/** Arsenal e Relicário sorteiam pela classe e pelo nível de quem abre: só equipamento. '' = pode entrar. */
export const refuses = (box, id) => (box.k === String(id) ? 'é a própria caixa' : box.rule && !ItemMeta.isEquip(id) ? 'só equipamento' : '');
/** O item que é cada caixa nossa (ícone). Costume comum e raro saem da mesma. */
const ICON = { t1: 55000, t2: 55001, t3: 55002, t4: 55003, t5: 55004, t6: 55005, arsenal: 59921, relicario: 59922, cos_comum: 59923, cos_raro: 59923, shadow: 59925 };
export const iconOf = k => ICON[k] || Number(k);
const undelta = text => { let last = 0; return String(text || '').split('.').filter(Boolean).map(x => (last += parseInt(x, 36))); };
const MAX_ICONS = 7;

/** Lê do servidor, de uma vez, em que caixas cada item já vem. As listas podem ter mudado: peça de novo a cada abertura. */
export async function origins() {
	const got = await call('vem', 20000), own = new Map(), game = new Map(), reach = new Set(undelta(got.r)), names = new Map(boxes().map(b => [b.k, b.t]));
	const put = (map, id, box) => { const l = map.get(id); if (l) l.push(box); else map.set(id, [box]); };
	for (const [k, ids] of Object.entries(got.n || {})) for (const id of undelta(ids)) put(own, id, k);
	const lists = String(got.j || '').split(';').filter(Boolean).map(x => x.split(':').map((t, i) => (i ? undelta(t) : t.split('.').map(b => parseInt(b, 36)))));
	for (const can of [true, false]) for (const [who, ids] of lists) for (const b of who) if (reach.has(b) === can) for (const id of ids) put(game, id, b);
	const o = {
		own: id => own.get(id) || [], game: id => game.get(id) || [], reach: b => reach.has(b),
		icons(id) {
			const all = [...o.own(id).map(k => [iconOf(k), `${names.get(k) || itemName(Number(k))} (nossa)`, 'own']),
				...o.game(id).map(b => [b, `${itemName(b) || 'Caixa'} #${b} (do jogo${reach.has(b) ? '' : ', não achei como conseguir'})`, reach.has(b) ? '' : 'far'])];
			if (!all.length) return null;
			const box = document.createElement('span'), few = all.length > MAX_ICONS ? all.slice(0, MAX_ICONS - 1) : all;
			box.className = 'cx-from';
			for (const [item, title, cls] of few) {
				const s = document.createElement('span');
				s.className = `fi ${cls}`;
				ItemSlot.fill(s, item, { count: 0, badges: false, note: title });   // tooltip e clique direito de item, como em todo lugar
				box.append(s);
			}
			if (few.length < all.length) {
				const more = document.createElement('button'), rest = all.slice(few.length);
				more.type = 'button';
				more.className = 'more';
				more.textContent = `+${rest.length}`;
				more.title = 'Ver as outras caixas';
				const open = e => {   // a linha não é marcada; cada caixa tem ícone e tooltip no menu, e o clique abre o detalhe
					e.preventDefault();
					e.stopPropagation();
					PopupMenu.open(e.clientX, e.clientY, [{ title: `Mais ${rest.length} ${rest.length === 1 ? 'caixa' : 'caixas'}` }, ...rest.map(([item, title]) => ({ label: title, item, action: () => ItemSlot.showInfo(item) }))],
						{ wide: true, search: rest.length > 10, max: 420 });
				};
				more.addEventListener('click', open);
				more.addEventListener('contextmenu', open);
				box.append(more);
			}
			return box;
		},
	};
	return o;
}
export const ORIGIN_CSS = `
.cx-from{display:inline-flex;gap:3px;align-items:center}
.cx-from .fi{width:26px;height:26px;display:grid;place-items:center;flex:none;border:1px solid var(--ui-line);border-radius:var(--ui-r-sm);background:var(--ui-tile)}
.cx-from .fi img{max-width:24px;max-height:24px;image-rendering:pixelated}
.cx-from .fi.own{border-color:var(--ui-ac)}
.cx-from .fi.far{opacity:.38}
.cx-from .more{all:unset;box-sizing:border-box;height:26px;line-height:26px;border-radius:var(--ui-r-sm);cursor:pointer;min-width:26px;text-align:center;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px);font-variant-numeric:tabular-nums}
.cx-from .more:hover{background:var(--ui-tile-h);color:var(--ui-tx)}
`;
/** Filtros do ItemPicker; `get` devolve o resultado do origins() (ou null enquanto não chega). */
export const ORIGIN_FILTERS = get => [
	['', 'Em caixa ou não'],
	['own', 'Fora das nossas caixas', id => !get().own(id).length],
	['can', 'Fora das que dá para conseguir', id => { const o = get(), g = o.game(id); return !o.own(id).length && !(g.length && o.reach(g[0])); }],
	['any', 'Fora de qualquer caixa', id => { const o = get(); return !o.own(id).length && !o.game(id).length; }],
];
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function changed(who) { for (const fn of listeners) { try { fn(who); } catch (e) { console.error('[Caixas]', e); } } }

export default { CMD, setTransport, call, fora, learn, load, boxes, stacks, refuses, iconOf, origins, ORIGIN_CSS, ORIGIN_FILTERS, onChange, changed };
