/**
 * UI/Components/ItemTile/ItemTile.js — o slot de item das GRADES: 48x48, ícone de 24 px no meio e, em volta dele, um lugar fixo para cada marca.
 * Nada fica por cima do ícone. Mudou algo aqui? Atualize no mesmo commit o guia (marcas, medidas, janelas que ainda
 * usam o de 36), a prévia e as imagens: ro-source/docs/slot-grande/GUIA.md (épico 98).
 *
 *   import ItemTile from 'UI/Components/ItemTile/ItemTile.js';
 *   grade.append(ItemTile.create(item, { count: 12, worn: true }, { menu, note }));   // slot nosso: 3º parâmetro = opções do ItemSlot
 *   ItemTile.dress(slot, item, { count: 13 });     // o mesmo elemento de novo: só muda o que mudou. Serve também para o .item das janelas nativas
 *   ItemTile.SIZE = 48, ItemTile.STEP = 52         // passo da grade (VirtualList h/w, grid-template-columns); ItemTile.empty() = casa vazia
 *
 *   +N ........... nível (ou ofícios)      em cima: refino à esquerda; nível, ou os ofícios em item que não é equipamento, à direita
 *   grau  ícone   lado                     no meio: grau de encantamento à esquerda; à direita até 2 marcas (LADO, na ordem de importância)
 *   afixos ....... ×N, N                   embaixo: bolinhas de afixo ou a quantidade à esquerda; cópias iguais e o N do Armário à direita
 *
 * O que sai sozinho do item: refino, grau, afixos, faixa laranja (protegido) e N do Armário (ItemBadges); nível, com a redução da cópia (ItemMeta);
 * trava e lixo (ItemMarks, só em item da Mochila, que tem `index`).
 * O que a janela informa em `s`:
 *   count  quantidade (padrão item.count)       copies  cópias iguais de equipamento (×N)      level, less  nível já pronto e quanto foi reduzido
 *   worn   vestido (E)                          where   elemento do lado: ícone do depósito    crafts  [[letra, cor]] ofícios em que também serve
 *   star   favorito (★)                         swap    está na troca de equipamento (⇄)       pin     fixado (alfinete)
 *   fate   'sell' | 'drop' destino do loot      goal    0 a 1: barra da meta                   dot     bolinha de "mudado por você"
 *   on     marcado   far  só consulta   dim  fora do filtro   fresh  chegou agora   gold  destaque (carta)   mark  'lock' | 'trash' à mão
 */
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import ItemBadges from 'UI/Components/ItemBadges/ItemBadges.js';
import ItemMeta from 'UI/Components/ItemMeta/ItemMeta.js';

export const SIZE = 48, STEP = 52;
const AMMO = 10, MAX_SIDE = 2;

const CSS = `
.itile { position: relative; display: inline-flex; align-items: center; justify-content: center; flex: none; box-sizing: border-box !important;
	width: ${SIZE}px !important; height: ${SIZE}px !important; border: 1px solid var(--ui-slot-line); border-radius: min(7px, var(--ui-r-max, 99px)); background: var(--ui-slot-bg); }
.itile > .icon { position: absolute; left: 11px !important; top: 11px !important; }   /* .icon e .amount: os das janelas nativas */
.itile > b, .itile > i, .itile > span, .itile > .amount { text-shadow: none !important; }
.itile > .it-n, .itile > .amount, .itile > .it-lv, .itile > .it-x, .itile > i.ib-ref { position: absolute; z-index: 2; pointer-events: none; color: var(--ui-tx); font: 700 10px/12px Arial, sans-serif !important; white-space: nowrap; }
.itile > .it-n, .itile > .amount { left: 3px !important; right: auto !important; top: auto !important; bottom: 0 !important; }
.itile > i.ib-ref { left: 2px; top: 0; color: var(--ui-gold); }
.itile > .it-lv { right: 4px; top: 0; }   /* o mesmo lugar com ou sem a faixa laranja: "+11" e "200" precisam de respiro entre eles */
.itile > .it-lv.less { color: var(--ui-warn); }
.itile > .it-lv.less.can { color: var(--ui-ok); }
.itile > .it-x { right: 3px; bottom: 0; }
.itile > i.ib-lv, .itile > i.mk { display: none !important; }   /* o nível já diz a redução; trava e lixo vão para o lado */
.itile > i.ib-grade { left: -1px; top: calc(50% - 6px); }
.itile > span.ib-aff { left: 3px; bottom: 2px; }
.itile:has(> .it-x) > span.ib-aff > i + i { margin-left: -2px; }   /* 5 bolinhas e o ×12 cabem juntos */
.itile > i.ib-novo { right: 1px; bottom: 1px; }
.itile:has(> .it-x) > i.ib-novo { right: 20px; }
.itile > i.ib-flag { width: 8px !important; height: 8px !important; border-top-right-radius: 6px; }
.itile.ib-flagged > .it-cr { right: 8px; }
.itile > .igrid-plus { right: auto; left: 1px; }
/* o lado direito: marcas de 12 px, uma embaixo da outra */
.itile > .it-side { position: absolute; right: -1px; top: 11px; z-index: 3; display: flex; flex-direction: column; align-items: flex-end; pointer-events: none; }
.itile > .it-side > * { flex: none; }
.it-side > i { width: 12px; height: 12px; font: 700 9px/12px Arial, sans-serif; font-style: normal; text-align: center; background: center / contain no-repeat; }
.it-side > i.eq { border-radius: min(3px, var(--ui-r-max, 99px)) 0 0 min(3px, var(--ui-r-max, 99px)); background: var(--ui-ac); color: var(--ui-on-ac); }
.it-side > i.st { color: var(--ui-gold); font-size: 12px; }
.it-side > i.sw { color: var(--ui-ac); font-size: 11px; }
.it-side > i.pn { color: var(--ui-ac); font-size: 12px; }
.it-side > i.sell::before, .it-side > i.drop::before { content: ""; display: inline-block; width: 8px; height: 8px; margin-top: 2px; border-radius: 50%; background: var(--ui-zeny); }
.it-side > i.drop::before { border-radius: 2px; background: var(--ui-bad); }
.itile > .it-cr { position: absolute; right: 1px; top: 0; z-index: 2; display: flex; pointer-events: none; }
.it-cr > i { width: 11px; height: 11px; border-radius: min(3px, var(--ui-r-max, 99px)); font: 700 9px/11px Arial, sans-serif; font-style: normal; text-align: center; color: #fff; } /* tema: letra sobre a cor do ofício */
.itile > .it-dot { position: absolute; right: 3px; bottom: 3px; width: 6px; height: 6px; border-radius: 50%; background: var(--ui-ac); pointer-events: none; }
.itile > .it-goal { position: absolute; left: 3px; right: 3px; bottom: 1px; height: 3px; border-radius: 2px; overflow: hidden; background: var(--ui-well); pointer-events: none; }
.itile > .it-goal > i { display: block; height: 100%; background: var(--ui-ac); }
.itile > .it-goal.done > i { background: var(--ui-ok); }
.itile:has(> .it-goal) > :is(.it-n, .it-x, .amount) { bottom: 4px !important; }
/* estados: só cor, borda e transparência; o tamanho não muda */
.itile:hover { border-color: var(--ui-ac); }
.itile.it-gold { border-color: var(--ui-gold); box-shadow: 0 0 6px color-mix(in srgb, var(--ui-gold) 45%, transparent); }
.itile.it-fresh { background: radial-gradient(circle, color-mix(in srgb, var(--ui-gold) 38%, transparent), transparent 72%), var(--ui-slot-bg); }
.itile.it-lock { border-color: var(--ui-gold) !important; box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--ui-gold) 45%, transparent) !important; }
.itile.it-trash { border-color: var(--ui-bad) !important; box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--ui-bad) 45%, transparent) !important; }
.itile.it-trash > :is(img, .icon) { opacity: .6; }
.itile.it-on { border-color: var(--ui-ac) !important; background: var(--ui-ac-soft) !important; box-shadow: inset 0 0 0 1px var(--ui-ac) !important; }
.itile.it-far { opacity: .72; }
.itile.it-zero > img { opacity: .32; filter: grayscale(1); }
.itile.it-zero > .it-n { color: var(--ui-bad); }
.itile.it-dim { opacity: .3; filter: grayscale(1); }
.itile.it-empty { background: color-mix(in srgb, var(--ui-slot-bg) 55%, transparent); border-color: color-mix(in srgb, var(--ui-slot-line) 60%, transparent); }
`;
function ensureStyle(el, tries = 0) {
	if (!el.isConnected) { if (tries < 20) requestAnimationFrame(() => ensureStyle(el, tries + 1)); return; }
	const root = el.getRootNode();
	if (root.querySelector('style[data-item-tile]')) return;
	const style = document.createElement('style');
	style.dataset.itemTile = '1';
	style.textContent = CSS;
	(root === document ? document.head : root).append(style);
}

/** 1.234.567 não cabe: de um milhão em diante, "1,2 mi". */
export const short = n => (n >= 1e6 ? `${(Math.floor(n / 1e5) / 10).toLocaleString('pt-BR')} mi` : Number(n || 0).toLocaleString('pt-BR'));
const isGear = (item, meta) => !!meta?.equip && Number(item?.type) !== AMMO;

/** Um filho por classe; sem texto, sai. */
function put(box, cls, text, tag = 'b') {
	let n = box.querySelector(`:scope > .${cls}`);
	if (!text) { n?.remove(); return null; }
	if (!n) { n = document.createElement(tag); n.className = cls; box.append(n); }
	if (n.textContent !== text) n.textContent = text;
	return n;
}
const mk = (cls, text = '') => { const i = document.createElement('i'); i.className = cls; i.textContent = text; return i; };
function icon(kind) {
	const i = mk(kind);
	i.style.backgroundImage = `url("${globalThis.__itemMarks?.ICONS?.[kind] || ''}")`;
	return i;
}
/** As marcas do lado, da mais importante para a menos; cabem MAX_SIDE. */
const LADO = [
	(s, mark) => mark && icon(mark),
	s => s.worn && mk('eq', 'E'),
	s => s.where,
	s => s.fate && mk(s.fate),
	s => s.pin && mk('pn', '⚑'),
	s => s.star && mk('st', '★'),
	s => s.swap && mk('sw', '⇄'),
];

/** Veste (ou atualiza) um slot que já existe, nosso ou de janela nativa. Chamar de novo com o mesmo estado não mexe na página. */
export function dress(box, item, s = {}) {
	if (!box) return box;
	const bagItem = item && item.index !== undefined && !item.WearState;
	const mark = s.mark ?? (bagItem ? globalThis.__itemMarks?.get?.(item) || '' : '');
	const meta = item ? ItemMeta.get(item) : null, gear = isGear(item, meta);
	const n = s.count ?? item?.count ?? 0, lv = s.level ?? (gear ? ItemMeta.requiredLevel(item) || 0 : 0), less = s.less ?? (gear ? ItemMeta.levelReduction(item) : 0);
	const sig = [item?.ITID, n, s.copies, lv, less, mark, s.worn, s.where?.dataset?.k ?? s.where, s.fate, s.pin, s.star, s.swap, s.goal, s.dot, s.crafts].join('|');
	const flip = { 'it-on': s.on, 'it-far': s.far, 'it-dim': s.dim, 'it-fresh': s.fresh, 'it-gold': s.gold, 'it-zero': s.zero, 'it-lock': mark === 'lock', 'it-trash': mark === 'trash' };
	for (const k in flip) box.classList.toggle(k, !!flip[k]);
	if (box.__itSig === sig) return box;
	if (!box.__itSig) { box.classList.add('itile'); ensureStyle(box); }
	box.__itSig = sig;
	if (!box.querySelector(':scope > .amount')) put(box, 'it-n', !gear && (n > 1 || s.zero) ? short(n) : '');
	put(box, 'it-x', s.copies > 1 ? `×${short(s.copies)}` : '');
	const level = put(box, 'it-lv', lv ? String(lv) : '');
	level?.classList.toggle('less', less > 0);
	level?.classList.toggle('can', less > 0 && ItemMeta.canEquipNow(item) === true);
	box.querySelector(':scope > .it-cr')?.remove();
	if (s.crafts?.length && !lv) {
		const cr = document.createElement('span');
		cr.className = 'it-cr';
		for (const [letter, color] of s.crafts) { const i = mk('', letter); i.style.background = color; cr.append(i); }
		box.append(cr);
	}
	box.querySelector(':scope > .it-side')?.remove();
	const side = LADO.map(fn => fn(s, mark)).filter(Boolean).slice(0, MAX_SIDE);
	if (side.length) { const d = document.createElement('span'); d.className = 'it-side'; d.append(...side); box.append(d); }
	box.querySelector(':scope > .it-goal')?.remove();
	if (s.goal !== undefined) { const g = document.createElement('span'); g.className = `it-goal${s.goal >= 1 ? ' done' : ''}`; g.append(mk('')); g.firstChild.style.width = `${Math.min(1, s.goal) * 100}%`; box.append(g); }
	put(box, 'it-dot', s.dot && !(s.copies > 1) ? ' ' : '', 'span');
	return box;
}

/** Slot nosso completo. `opts` = opções do ItemSlot (tooltip, info, menu, note, badges). */
export function create(item, s = {}, opts = {}) {
	return dress(ItemSlot.create(item, { ...opts, count: 0 }), typeof item === 'object' ? item : { ITID: Number(item), IsIdentified: 1 }, s);
}
/** Casa vazia da grade. */
export function empty() {
	const box = document.createElement('span');
	box.className = 'itile it-empty';
	ensureStyle(box);
	return box;
}

const ItemTile = { SIZE, STEP, create, dress, empty, short, decorate: ItemBadges.decorate };
globalThis.__itemTile = ItemTile;   // janelas nativas
export default ItemTile;
