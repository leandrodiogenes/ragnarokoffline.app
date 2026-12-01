/**
 * ItemBadges — selos de canto nos slots de item, iguais em toda janela.
 *
 *   - "+N" (nível de refino) no canto de cima à esquerda, como no Mercado;
 *   - quantidade escondida em item que não empilha (equipamento, ovo de
 *     mascote, roupa de mascote, shadow) — o "1" ali não diz nada.
 *
 * Uso (atalho global, sem import, para não criar dependência circular):
 *   globalThis.__itemBadges?.decorate(slotEl, item);           // um slot
 *   globalThis.__itemBadges?.decorateAll(root, i => item(i));  // todos .item[data-index]
 *
 * `slotEl` é o elemento do slot (o `.amount`, se houver, é filho direto dele);
 * o selo entra como `<i class="ib-ref">` dentro de `slotEl`. O CSS entra uma
 * vez no shadow root da janela. Janelas nossas podem usar `refineText(item)` e
 * `stackable(item)` e desenhar do jeito delas.
 *
 * Instalado por scripts/mochila/badges.py. Doc: ro-source/MOCHILA-PROJECT.md.
 */

// ItemType: ARMOR 4, WEAPON 5, PETEGG 7, PETARMOR 8, SHADOWGEAR 12
const NON_STACK = new Set([4, 5, 7, 8, 12]);

export function stackable(item) {
	return !!item && !NON_STACK.has(Number(item.type));
}

export function refineText(item) {
	const r = Number(item?.RefiningLevel) || 0;
	return r > 0 ? `+${r}` : '';
}

const CSS = `
.ib-host { position: relative; }
i.ib-ref {
	position: absolute; left: 2px; top: 0; z-index: 2; pointer-events: none;
	background: none; color: #fff; font: bold 9px/11px Arial, sans-serif; font-style: normal;
	/* contorno de 1px preto: lê bem em tema claro e escuro sem cobrir o ícone */
	text-shadow: -1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000,
		0 -1px 0 #000, 0 1px 0 #000, -1px 0 0 #000, 1px 0 0 #000;
}
.ib-nostack > .amount { display: none !important; }
`;

function ensureStyle(el, tries = 0) {
	// slot ainda fora da página (janela nossa monta antes de anexar): tenta de novo
	if (!el.isConnected) {
		if (tries < 20) requestAnimationFrame(() => ensureStyle(el, tries + 1));
		return;
	}
	const rootNode = el.getRootNode?.();
	if (!(rootNode instanceof ShadowRoot) && rootNode !== document) return;
	if (rootNode.querySelector('style[data-item-badges]')) return;
	const style = document.createElement('style');
	style.dataset.itemBadges = '1';
	style.textContent = CSS;
	if (rootNode === document) document.head.appendChild(style);
	else rootNode.appendChild(style);
}

/** Selos de um slot. `item` pode ser null (slot vazio: limpa). */
export function decorate(el, item) {
	if (!el) return;
	ensureStyle(el);
	const nostack = !!item && !stackable(item);
	el.classList.toggle('ib-nostack', nostack);
	// inline !important: os temas das janelas estilizam .amount com !important
	const amount = el.querySelector(':scope > .amount');
	if (amount) {
		if (nostack) amount.style.setProperty('display', 'none', 'important');
		else amount.style.removeProperty('display');
	}
	const text = refineText(item);
	let badge = el.querySelector(':scope > i.ib-ref');
	if (!text) { badge?.remove(); return; }
	if (!badge) {
		badge = document.createElement('i');
		badge.className = 'ib-ref';
		el.append(badge);
	}
	const pos = getComputedStyle(el).position;
	if (!pos || pos === 'static') el.classList.add('ib-host');
	badge.textContent = text;
}

/** Todos os `.item[data-index]` de uma raiz. */
export function decorateAll(root, getItem) {
	root?.querySelectorAll?.('.item[data-index]').forEach(el => {
		let item = null;
		try { item = getItem(Number(el.getAttribute('data-index'))); } catch (e) { /* sem item */ }
		decorate(el, item);
	});
}

const ItemBadges = { decorate, decorateAll, stackable, refineText };
globalThis.__itemBadges = ItemBadges;
export default ItemBadges;
