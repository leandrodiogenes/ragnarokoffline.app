/**
 * UI/Components/UiTheme/WinResize.js — redimensionar janela pelas 4 bordas e pelos 4 cantos (#993). Padrão de toda janela nova.
 *
 *   import WinResize from 'UI/Components/UiTheme/WinResize.js';
 *   const rs = WinResize.attach(win, {
 *     box: () => root.querySelector('#MinhaJanela'),   // o elemento que tem a largura e a altura (position relativa)
 *     prefs,                                            // Preferences da janela: grava prefs.w / prefs.h (0 = tamanho do CSS)
 *     min: { w: 600, h: 400 },
 *     onResize: () => ajustarDivisorias(),              // opcional: a cada passo do arraste e ao voltar ao padrão
 *   });
 *   win.onAppend = () => { rs.apply(); ... };           // devolve o tamanho guardado, sem passar da tela
 *
 * - O cursor do jogo é desenhado pela página (CursorManager) e não vira a seta de redimensionar: por isso cada pega tem uma
 *   faixa que acende no hover (classe `ui-rs` do UiKit.css). As pegas ficam por cima da borda, sem ocupar lugar no conteúdo.
 * - Puxar pela esquerda ou por cima move a janela junto (o lado oposto fica parado). Clique duplo numa pega volta ao padrão.
 * - Ponteiro (mouse, dedo, caneta) com `touch-action: none` e a escala da interface (UIScale) descontada.
 * - O WindowPlace grava a posição sozinho (tamanho mudou com o ponteiro apertado na janela).
 */
const DIRS = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'];

export function attach(win, { box, prefs, min = { w: 320, h: 200 }, keyW = 'w', keyH = 'h', onResize = () => {} }) {
	const el = () => (typeof box === 'function' ? box() : box);
	const fit = (w, h) => {
		const b = el();
		if (!b) return;
		const maxW = Math.max(min.w, window.innerWidth - 10), maxH = Math.max(min.h, window.innerHeight - 10);
		b.style.width = w ? `${Math.max(min.w, Math.min(maxW, w))}px` : '';
		b.style.height = h ? `${Math.max(min.h, Math.min(maxH, h))}px` : '';
	};
	const api = {
		/** Põe o tamanho guardado (chamar no onAppend e quando a tela muda). */
		apply() {
			fit(Number(prefs?.[keyW]) || 0, Number(prefs?.[keyH]) || 0);
			onResize();
		},
		/** Volta ao tamanho do CSS. */
		reset() {
			if (prefs) { prefs[keyW] = 0; prefs[keyH] = 0; prefs.save?.(); }
			fit(0, 0);
			onResize();
		},
	};
	const b = el();
	if (!b) return api;
	for (const d of DIRS) {
		const h = document.createElement('div');
		h.className = 'ui-rs';
		h.dataset.d = d;
		h.title = 'Arraste para mudar o tamanho (clique duplo volta ao padrão)';
		b.append(h);
		h.addEventListener('dblclick', () => api.reset());
		h.addEventListener('pointerdown', event => {
			if (event.button !== 0) return;
			event.preventDefault();
			event.stopPropagation();
			const host = win._host;
			const scale = host.getBoundingClientRect().width / host.offsetWidth || 1;
			const sx = event.clientX, sy = event.clientY;
			const w0 = b.offsetWidth, h0 = b.offsetHeight, l0 = host.offsetLeft, t0 = host.offsetTop;
			try { h.setPointerCapture(event.pointerId); } catch { /* ponteiro sintético */ }
			b.classList.add('ui-resizing');
			h.classList.add('on');
			const move = ev => {
				const dx = (ev.clientX - sx) / scale, dy = (ev.clientY - sy) / scale;
				let w = w0, hh = h0;
				if (d.includes('e')) w = w0 + dx;
				if (d.includes('s')) hh = h0 + dy;
				if (d.includes('w')) w = w0 - dx;
				if (d.includes('n')) hh = h0 - dy;
				w = Math.max(min.w, Math.round(w));
				hh = Math.max(min.h, Math.round(hh));
				fit(w, hh);
				// pela esquerda/por cima: o lado oposto fica parado
				if (d.includes('w')) host.style.left = `${l0 + (w0 - b.offsetWidth)}px`;
				if (d.includes('n')) host.style.top = `${t0 + (h0 - b.offsetHeight)}px`;
				onResize();
			};
			const up = () => {
				h.removeEventListener('pointermove', move);
				h.removeEventListener('pointerup', up);
				h.removeEventListener('pointercancel', up);
				b.classList.remove('ui-resizing');
				h.classList.remove('on');
				if (prefs) {
					prefs[keyW] = b.offsetWidth;
					prefs[keyH] = b.offsetHeight;
					prefs.save?.();
				}
			};
			h.addEventListener('pointermove', move);
			h.addEventListener('pointerup', up);
			h.addEventListener('pointercancel', up);
		});
	}
	return api;
}

const WinResize = { attach };
export default WinResize;
