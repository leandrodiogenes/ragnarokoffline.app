/**
 * LoteDestinos — os destinos de vários itens (#1629) que são janelas do próprio jogo: o Carrinho (nos dois sentidos).
 * As janelas nossas se registram no arquivo delas (`DragLote.destino`). Instalado por scripts/mochila/inventory_plus.py.
 *
 * Carrinho: puxar um retângulo com o mouse marca (Shift soma, Ctrl tira; clicar no vazio limpa) e arrastar um dos marcados leva todos para a
 * Mochila. O pacote do jogo é um por item: vão com uma pausa, porque o socket do servidor derruba quem manda muito de uma vez.
 */
import CartItems from 'UI/Components/CartItems/CartItems.js';
import Inventory from 'UI/Components/Inventory/Inventory.js';
import Storage from 'UI/Components/Storage/Storage.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import DragLote from 'UI/Components/UiTheme/DragLote.js';
import AreaSelect from 'UI/Components/UiTheme/AreaSelect.js';

const PAUSA = 40;
const espera = ms => new Promise(ok => setTimeout(ok, ms));
const plural = n => `${n.toLocaleString('pt-BR')} ${n === 1 ? 'item' : 'itens'}`;
let ligado = null, indo = false;

/** Manda um por um e confere quantos saíram da origem. */
async function leva(itens, manda, achaItem, onde, para) {
	if (indo) { UiTheme.winToast(onde, 'Ainda estou movendo o lote anterior.', 'warn'); return; }
	indo = true;
	try {
		const antes = itens.map(i => [i.index, i.ITID, i.count || 1]);
		for (const [index, , n] of antes) { manda(index, n); await espera(PAUSA); }
		const ficou = () => antes.filter(([index, id, n]) => { const i = achaItem(index); return i && Number(i.ITID) === Number(id) && (i.count || 1) >= n; }).length;
		for (let t = 0; t < 15 && ficou(); t++) await espera(100);
		const f = ficou(), foi = antes.length - f;
		UiTheme.winToast(onde, `${foi ? `${plural(foi)} para ${para}.` : `Nada foi para ${para}.`}${f ? ` ${plural(f)} não ${f === 1 ? 'coube ou não pode ir' : 'couberam ou não podem ir'}.` : ''}`, f ? 'warn' : 'ok');
	} finally { indo = false; }
}

function attach() {
	const raiz = CartItems.getRoot?.(), grade = raiz?.querySelector('.container .content');
	if (!grade || ligado === raiz) return;
	ligado = raiz;
	const st = document.createElement('style');
	st.textContent = '.item.kl-on{outline:1px solid var(--ui-ac);outline-offset:-1px;background-color:var(--ui-ac-soft)}';
	raiz.append(st);
	const marcas = new Map();
	let base = new Map();
	const pinta = () => grade.querySelectorAll('.item[data-index]').forEach(n => {
		const index = Number(n.dataset.index), item = CartItems.getItemByIndex(index);
		if (marcas.has(index) && Number(item?.ITID) !== marcas.get(index)) marcas.delete(index);
		n.classList.toggle('kl-on', marcas.has(index));
	});
	AreaSelect.attach(grade, {
		item: '.item[data-index]',
		comeca: () => { base = new Map(marcas); },
		muda: (nos, modo) => {
			marcas.clear();
			if (modo !== 'troca') base.forEach((v, k) => marcas.set(k, v));
			for (const n of nos) {
				const index = Number(n.dataset.index), item = CartItems.getItemByIndex(index);
				if (modo === 'tira') marcas.delete(index); else if (item) marcas.set(index, Number(item.ITID));
			}
			pinta();
		},
	});
	grade.addEventListener('click', e => { if (!e.target.closest('.item')) { marcas.clear(); pinta(); } });
	grade.addEventListener('dragstart', e => {
		const n = e.target.closest?.('.item[data-index]');
		if (!n || marcas.size < 2 || !marcas.has(Number(n.dataset.index))) return;
		const itens = [...marcas.keys()].map(i => CartItems.getItemByIndex(i)).filter(Boolean);
		if (itens.length < 2) return;
		e.stopImmediatePropagation();
		DragLote.start(e, { from: 'CartItems', itens, img: n.querySelector('.icon'), dona: CartItems });
	}, true);
	new MutationObserver(() => { if (marcas.size) pinta(); }).observe(grade, { childList: true });

	DragLote.destino(CartItems, { de: ['Inventory', 'Storage'], soltar: l => {
		const st = Storage.getUI?.() || Storage, mochila = l.from === 'Inventory', acha = i => (mochila ? Inventory : st).getItemByIndex(i);
		const v = DragLote.vivos(l, acha).filter(i => !i.WearState && !i.PlaceETCTab);
		if (v.length) leva(v, (index, n) => (mochila ? Inventory : Storage).reqMoveItemToCart(index, n), acha, CartItems, 'o Carrinho');
	} });
}
const aoAbrir = CartItems.onAppend;
CartItems.onAppend = function (...a) { const r = aoAbrir?.apply(this, a); attach(); return r; };

/** Lote do Carrinho solto na Mochila (KafraLote registra a Mochila e repassa). */
export const doCarrinho = (l, onde) => {
	const acha = i => CartItems.getItemByIndex(i), v = DragLote.vivos(l, acha);
	if (v.length) leva(v, (index, n) => CartItems.reqRemoveItem(index, n), acha, onde, 'a Mochila');
};
globalThis.__loteDoCarrinho = doCarrinho;
export default { attach };
