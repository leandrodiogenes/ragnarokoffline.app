/**
 * UI/TouchScroll.js (épico Toque #399; caneta #1710)
 *
 * Rolar com o dedo ou a caneta uma div que não tem rolagem nativa. A barra de rolagem do jogo
 * (UI/Scrollbar.js) põe `overflow-y: hidden` em toda div que rola e só trata a roda do
 * mouse; sem isto, nenhuma lista rola com o dedo. O log do chat usa o mesmo helper.
 *
 * - Até MOVE_PX de arraste é toque comum (clique em item, nome, link); passou disso, rola.
 * - Lista dentro de lista: rola a de dentro, se ela tiver o que rolar.
 * - Item segurado e arrastado (UI/TouchDrag.js, window._OBJ_DRAG_) não rola a lista.
 * - `owns(event)`: o toque começou numa lista que rola (o arrastar de janela pelo corpo
 *   não começa nesse caso).
 *
 * Regras de toque do projeto: ro-source/UI-PADROES.md, seção "Toque".
 */

const MOVE_PX = 8;
const _owners = new WeakSet();

function canScroll(element) {
	return element.scrollHeight - element.clientHeight > 1;
}

/**
 * O toque deste evento começou numa lista que rola com o dedo?
 *
 * @param {Event} event touchstart / pointerdown
 * @return {boolean}
 */
function owns(event) {
	const path = event.composedPath ? event.composedPath() : [event.target];
	return path.some(node => node instanceof Element && _owners.has(node) && canScroll(node));
}

/**
 * Liga a rolagem com o dedo em `element` (uma vez por elemento).
 *
 * @param {HTMLElement} element quem rola (scrollTop)
 * @param {object} [options]
 * @param {Function} [options.onScroll] chamado depois de cada passo da rolagem
 */
function attach(element, { onScroll } = {}) {
	if (!element || _owners.has(element)) {
		return;
	}
	_owners.add(element);
	// O gesto vertical é nosso: sem isto o navegador toma o gesto e cancela o ponteiro.
	element.style.touchAction = 'none';

	let drag = null;

	element.addEventListener('pointerdown', event => {
		if (event.pointerType === 'mouse' || event._roTouchScroll || !canScroll(element)) {
			return;
		}
		event._roTouchScroll = element; // a lista de dentro já pegou este toque
		const rect = element.getBoundingClientRect();
		drag = {
			id: event.pointerId,
			y: event.clientY,
			top: element.scrollTop,
			scale: rect.height / element.offsetHeight || 1, // janela com UIScale
			moved: false
		};
	});

	const move = event => {
		if (!drag || event.pointerId !== drag.id) {
			return;
		}
		if (event.buttons === 0) {
			drag = null; // caneta: soltou fora da lista e agora só paira (o ponteiro é o mesmo)
			return;
		}
		if (window._OBJ_DRAG_) {
			drag = null; // virou arraste de item
			return;
		}
		const dy = event.clientY - drag.y;
		if (!drag.moved && Math.abs(dy) < MOVE_PX) {
			return;
		}
		if (!drag.moved && event.pointerType === 'pen') {
			// O dedo já fica preso onde encostou; a caneta não: sem isto a rolagem para ao sair da lista.
			try { element.setPointerCapture(drag.id); } catch { /* ponteiro sintético ou já solto */ }
		}
		drag.moved = true;
		element.scrollTop = drag.top - dy / drag.scale;
		onScroll?.();
	};

	const end = event => {
		if (!drag || event.pointerId !== drag.id) {
			return;
		}
		if (drag.moved) {
			// Soltar o dedo depois de rolar não é clique no que estava embaixo.
			const swallow = click => {
				click.preventDefault();
				click.stopPropagation();
			};
			element.addEventListener('click', swallow, { capture: true, once: true });
			setTimeout(() => element.removeEventListener('click', swallow, { capture: true }), 400);
		}
		drag = null;
	};

	element.addEventListener('pointermove', move);
	element.addEventListener('pointerup', end);
	element.addEventListener('pointercancel', end);
}

export default { attach, owns, MOVE_PX };
