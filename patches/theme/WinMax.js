/**
 * UI/Components/UiTheme/WinMax.js — maximizar e restaurar uma janela com duplo clique na barra de título (#1318).
 *
 * Fica por cima do WinResize, sem mudar nada nele: só entra na janela que chama o attach. Primeira: Banco de itens.
 *
 *   import WinMax from 'UI/Components/UiTheme/WinMax.js';
 *   const rs = WinResize.attach(win, { box, prefs, min });
 *   const mx = WinMax.attach(win, {
 *     box: () => root.querySelector('#MinhaJanela'),   // o elemento que tem a largura e a altura (o mesmo do WinResize)
 *     prefs,                                            // Preferences da janela: grava prefs.max (true = maximizada)
 *     restore: () => rs.apply(),                        // põe de volta o tamanho guardado
 *     title: '.ui-win-title',                           // onde vale o duplo clique (padrão)
 *     onChange: on => redesenhar(),                     // opcional: maximizou, restaurou ou a tela mudou de tamanho
 *   });
 *   win.onAppend = () => { rs.apply(); mx.apply(); ... };   // reabre no último estado
 *   win.onRemove = () => { if (!mx.on()) { prefs.x = ...; prefs.y = ...; } };   // maximizada, a posição guardada não muda
 *
 *   mx.on()  mx.toggle()  mx.set(true | false)
 *
 * - Maximizada: ocupa toda a área do jogo, não arrasta, não redimensiona e não mexe na posição lembrada (WindowPlace).
 * - Trocar de monitor, de resolução ou o tamanho da janela do jogo ajusta sozinho. Restaurar volta ao tamanho e ao lugar de antes.
 * - A escala da interface (UIScale) é descontada.
 */
import WindowPlace from 'UI/WindowPlace.js';
import ClampToViewport from 'UI/ClampToViewport.js';

export function attach(win, { box, prefs, restore = () => {}, title = '.ui-win-title', key = 'max', onChange = () => {} }) {
	const el = () => (typeof box === 'function' ? box() : box);
	const host = () => win._host;
	const placement = win.placement, start = win.canStartDrag, resized = win.onResize;
	let before = null, last = '';   // lugar de antes de maximizar, para restaurar na mesma tela
	const on = () => !!prefs[key];

	function fill() {
		const h = host(), b = el();
		if (!on() || !h?.isConnected || !b) return;
		const scale = h.getBoundingClientRect().width / h.offsetWidth || 1;
		const w = Math.floor(window.innerWidth / scale), t = Math.floor(window.innerHeight / scale);
		h.style.left = '0px';
		h.style.top = '0px';
		b.style.width = `${w}px`;
		b.style.height = `${t}px`;
		if (last !== `${w}x${t}`) { last = `${w}x${t}`; onChange(true); }
	}
	function mark() {
		const b = el();
		b?.classList.toggle('ui-maxed', on());
		win.placement = on() ? false : placement;   // fora do WindowPlace: nem põe no lugar lembrado, nem grava 0,0
	}
	function set(value) {
		value = !!value;
		if (value === on()) return;
		const h = host();
		if (value) before = { left: h.style.left, top: h.style.top, screen: `${window.innerWidth}x${window.innerHeight}` };
		prefs[key] = value;
		prefs.save?.();
		mark();
		if (value) { fill(); return; }
		last = '';
		restore();
		if (before) { h.style.left = before.left; h.style.top = before.top; }
		if (!before || before.screen !== `${window.innerWidth}x${window.innerHeight}`) WindowPlace.reapply(win);   // outra tela, ou reaberta já maximizada
		ClampToViewport(h, window.innerWidth, window.innerHeight);
		before = null;
		onChange(false);
	}

	win.canStartDrag = event => !on() && (!start || start.call(win, event));
	// o jogo chama onResize em toda janela depois de acertar a posição dela; o evento da página cobre o que ele não vê
	win.onResize = function () { resized?.call(this); fill(); };
	window.addEventListener('resize', () => { if (on()) requestAnimationFrame(fill); });

	const bar = el()?.querySelector(title);
	bar?.addEventListener('dblclick', event => {
		if (event.target.closest('button, input, select, a')) return;
		event.preventDefault();
		set(!on());
	});
	return {
		on, set,
		toggle: () => set(!on()),
		/** Põe o último estado (chamar no onAppend, depois do WinResize). */
		apply() { mark(); last = ''; fill(); },
	};
}

const WinMax = { attach };
export default WinMax;
