// Cópia do essencial de Core/Mobile.js e Controls/MouseEventHandler.js: quem atualiza
// Mouse.screen (o arrastar de janela lê dele) e o toque que vira "toque no chão".
// Mantenha o seletor igual ao que o chat.py deixa no Mobile.js do jogo.
import Mouse from './Mouse.js';

export const UI_TOUCH_SELECTOR =
	'input, textarea, select, button, a, label, [contenteditable], ui-button, [data-background], [data-hover], [data-down], .event_add_cursor, td.tab, .draggable, [data-ui-touch]';

window.__mapTouches = 0;
let uiTouch = false;

function isUITouch(event) {
	for (const node of event.composedPath()) {
		if (!(node instanceof Element)) continue;
		if (node.matches(UI_TOUCH_SELECTOR)) return true;
	}
	return false;
}

window.addEventListener('mousemove', event => {
	Mouse.screen.x = event.pageX;
	Mouse.screen.y = event.pageY;
});
window.addEventListener('touchstart', event => {
	if (event.touches.length === 1) uiTouch = isUITouch(event);
	if (uiTouch) return;
	event.preventDefault();
	event.stopImmediatePropagation();
	Mouse.screen.x = event.touches[0].pageX;
	Mouse.screen.y = event.touches[0].pageY;
	window.__mapTouches++; // no jogo: o personagem anda
}, { passive: false });
window.addEventListener('touchend', event => {
	if (uiTouch && event.touches.length === 0) uiTouch = false;
});
window.addEventListener('touchmove', event => {
	event.stopImmediatePropagation();
	Mouse.screen.x = event.touches[0].pageX;
	Mouse.screen.y = event.touches[0].pageY;
});
