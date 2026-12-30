/**
 * DragPan — arrastar um quadro com o botão esquerdo (ou o do meio) para rolar nos dois sentidos, componente do kit (#1578).
 * Para mapa, árvore ou diagrama maior que a janela. Lista comum não precisa: o dedo já rola pelo TouchScroll.
 *
 *   import DragPan from 'UI/Components/UiTheme/DragPan.js';
 *   DragPan.attach(quadro, { skip: 'button, input' });
 *
 * - `quadro` é quem rola (overflow auto). Pode começar em cima do que é clicável: abaixo de 5 px é clique; passou disso, é arrasto e o clique não sai.
 * - `skip`: onde o arrasto não começa (campo de texto, cartão com arrasto próprio).
 * - Dentro do quadro, só começa arrasto do navegador o que tiver `draggable="true"` (e estiver no `skip`, para não rolar junto).
 * - Enquanto arrasta, o quadro tem a classe `panning`. O cursor é o `pointer` do jogo: `grab` não existe nele.
 */
const SLOP = 5;
export function attach(el, { skip = 'button, input, select, textarea' } = {}) {
	el.addEventListener('pointerdown', e => {
		if ((e.button !== 0 && e.button !== 1) || e.target.closest(skip)) return;
		const sx = e.clientX, sy = e.clientY, left = el.scrollLeft, top = el.scrollTop, id = e.pointerId;
		if (e.button === 1) e.preventDefault();   // sem a rolagem automática do navegador
		let on = false;
		const move = ev => {
			if (ev.pointerId !== id) return;
			const dx = ev.clientX - sx, dy = ev.clientY - sy;
			if (!on) {
				if (Math.hypot(dx, dy) < SLOP) return;
				on = true;
				el.classList.add('panning');
				try { el.setPointerCapture(id); } catch { /* evento sintético */ }
			}
			el.scrollLeft = left - dx;
			el.scrollTop = top - dy;
		};
		const up = ev => {
			if (ev.pointerId !== id) return;
			for (const [name, fn] of [['pointermove', move], ['pointerup', up], ['pointercancel', up]]) window.removeEventListener(name, fn, true);
			if (!on) return;
			el.classList.remove('panning');
			const eat = c => { c.stopPropagation(); c.preventDefault(); };   // soltar o arrasto não é clicar
			el.addEventListener('click', eat, { capture: true, once: true });
			setTimeout(() => el.removeEventListener('click', eat, { capture: true }), 50);
		};
		// na janela do navegador, antes de todos: o arrasto não para quando o mouse sai do quadro
		for (const [name, fn] of [['pointermove', move], ['pointerup', up], ['pointercancel', up]]) window.addEventListener(name, fn, true);
	});
	// Imagem e texto soltos não saem voando durante o arrasto; o que se declara arrastável (ícone de skill para a barra) segue livre (#1727).
	el.addEventListener('dragstart', e => { if (!e.target.closest?.('[draggable="true"]')) e.preventDefault(); });
}
export default { attach };
