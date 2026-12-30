/**
 * UI/Components/UiTheme/DragSort.js — escolher a ordem arrastando os cartões de uma grade ou as linhas de uma lista (#1714).
 *
 *   import DragSort from 'UI/Components/UiTheme/DragSort.js';
 *   const ds = DragSort.attach(caixa, {
 *     item: '.pt[data-id]',                       // o que se arrasta; data-id identifica
 *     layer: () => root.querySelector('.ui-win'), // onde ficam o fantasma e a barra (position relativa, por cima da lista)
 *     skip: '.more',                              // partes do cartão que não começam o arrasto (botões)
 *     drop: (id, alvo, depois) => { ... },        // soltou: ponha `id` antes ou depois de `alvo` e redesenhe
 *   });
 *   caixa.addEventListener('click', e => { if (ds.moved()) return; ... });   // o clique que vem depois do arrasto não conta
 *   if (tecla === 'Escape' && ds.cancel()) return;                           // true = havia um arrasto
 *
 * - Nada muda de lugar durante o arrasto: uma barra (`.ui-dropbar`) mostra onde o cartão entra.
 * - Mouse: arrasta depois de 6 px. Dedo e caneta: segurar 0,3 s; antes disso a lista rola. Soltar fora da lista cancela.
 * - Usa eventos de ponteiro, não o `draggable` do navegador: no jogo ele deixava o item cair no mapa e não funciona no toque.
 */
const MOVE = 6, HOLD = 300, EDGE = 24;

export function attach(box, { item, layer, skip = '', drop }) {
	let d = null, moved = false;
	const scaleOf = el => el.getBoundingClientRect().width / el.offsetWidth || 1;
	function end(commit = false) {
		const was = d;
		d = null;
		if (!was) return false;
		clearTimeout(was.wait);
		was.ghost?.remove();
		was.bar?.remove();
		was.card.classList.remove('ui-dragging');
		window.removeEventListener('pointermove', onMove, true);
		window.removeEventListener('pointerup', onUp, true);
		window.removeEventListener('pointercancel', onCancel, true);
		window.removeEventListener('touchmove', noScroll, { capture: true });
		if (commit && was.on && was.to && was.to.id !== was.card.dataset.id) drop(was.card.dataset.id, was.to.id, was.to.after);
		if (was.on) setTimeout(() => { moved = false; }, 300);   // o clique do soltar já passou
		return !!was.on;
	}
	function lift(x, y) {
		const host = layer(), ghost = d.card.cloneNode(true), bar = document.createElement('div');
		ghost.querySelectorAll('canvas').forEach((c, i) => c.getContext('2d').drawImage(d.card.querySelectorAll('canvas')[i], 0, 0));
		ghost.classList.add('ui-dragghost');
		ghost.style.width = `${d.card.offsetWidth}px`;
		ghost.style.height = `${d.card.offsetHeight}px`;
		bar.className = 'ui-dropbar';
		host.append(ghost, bar);
		d.card.classList.add('ui-dragging');
		Object.assign(d, { on: true, ghost, bar, host });
		moved = true;
		place(x, y);
	}
	function place(x, y) {
		const w = d.host.getBoundingClientRect(), s = scaleOf(d.host), b = box.getBoundingClientRect(), { bar } = d;
		d.ghost.style.left = `${(x - d.dx - w.left) / s}px`;
		d.ghost.style.top = `${(y - d.dy - w.top) / s}px`;
		d.to = null;
		bar.style.visibility = 'hidden';
		if (x < b.left - 20 || x > b.right + 20 || y < b.top - 20 || y > b.bottom + 20) return;
		if (y < b.top + EDGE) box.scrollTop -= 12; else if (y > b.bottom - EDGE) box.scrollTop += 12;
		let best = null, far = Infinity;
		const cards = [...box.querySelectorAll(item)], rects = cards.map(c => c.getBoundingClientRect());
		rects.forEach((r, i) => { const q = Math.hypot(x - (r.left + r.width / 2), 2 * (y - (r.top + r.height / 2))); if (q < far) { far = q; best = i; } });
		if (best === null) return;
		const r = rects[best], single = rects.every(o => Math.abs(o.left - rects[0].left) < 2);   // uma coluna só: a barra é deitada
		const after = single ? y > r.top + r.height / 2 : x > r.left + r.width / 2;
		d.to = { id: cards[best].dataset.id, after };
		const px = v => `${v / s}px`, top = Math.max(r.top, b.top), bottom = Math.min(r.bottom, b.bottom);
		if (single) Object.assign(bar.style, { left: px(r.left - w.left), top: px((after ? r.bottom : r.top) - 2 - w.top), width: px(r.width), height: '4px' });
		else Object.assign(bar.style, { left: px((after ? r.right + 2 : r.left - 6) - w.left), top: px(top - w.top), width: '4px', height: px(Math.max(0, bottom - top)) });
		bar.style.visibility = '';
	}
	function onMove(e) {
		if (!d || e.pointerId !== d.id) return;
		if (d.on) { if (!e.buttons) { end(true); return; } place(e.clientX, e.clientY); } else if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > MOVE) { if (d.mouse) lift(e.clientX, e.clientY); else end(); }
	}
	function onUp(e) { if (d && e.pointerId === d.id) end(true); }
	function onCancel(e) { if (d && e.pointerId === d.id) end(); }
	function noScroll(e) { if (d?.on) { e.preventDefault(); e.stopPropagation(); } }
	box.addEventListener('pointerdown', e => {
		moved = false;
		const card = e.target.closest(item);
		if (e.button || !card || (skip && e.target.closest(skip))) return;
		end();
		const r = card.getBoundingClientRect();
		d = { card, id: e.pointerId, x: e.clientX, y: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, on: false, mouse: e.pointerType === 'mouse' };
		if (!d.mouse) d.wait = setTimeout(() => lift(d.x, d.y), HOLD);
		window.addEventListener('pointermove', onMove, true);
		window.addEventListener('pointerup', onUp, true);
		window.addEventListener('pointercancel', onCancel, true);
		window.addEventListener('touchmove', noScroll, { capture: true, passive: false });
	});
	return { cancel: () => end(), moved: () => moved, active: () => !!d?.on };
}
export default { attach };
