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
 * Opções a mais (#1016), para janelas nativas do roBrowser:
 *   target: () => win._host        // quem recebe width/height, se não for o `box` (ex.: Kafra, cujo #Storage ocupa 100% do host).
 *                                   // As pegas continuam no `box`.
 *   size: (w, h) => { ... }         // a janela põe o tamanho ela mesma (ex.: Inventário em passos de slot de 40 px).
 *                                   // Recebe o tamanho pedido já dentro de min e da tela; 0 = voltar ao padrão.
 *                                   // O WinResize mede o resultado no `target` (o lado oposto continua parado).
 *   dirs: ['n', 's']                // só estas pegas (ex.: janela nativa que só muda a altura). Padrão: as 8.
 *   onEnd: () => salvar()           // ao soltar a pega e no clique duplo; útil quando o tamanho não mora em prefs.w/h.
 *   Sem `prefs`, o apply() não mexe no tamanho (a janela já pôs o seu); só chama o onResize.
 *
 * WinResize.height(win, {...}): só a altura de um widget da HUD que normalmente cresce com o conteúdo (#1511, rastreadores das Caçadas).
 *   box, prefs, min                  // como no attach (min é um número, a menor altura)
 *   body: () => root.querySelector('.lista')   // a parte que rola: com altura escolhida, ela ocupa o que sobra
 *   keys: ['h', 'hr'], key: () => (prefs.collapsed ? 'hr' : 'h')   // uma altura por modo; sem isto, só prefs.h
 *   → { apply() }                    // chamar no onAppend e quando o modo muda
 *   0 = automática (a do conteúdo, com o teto do CSS da janela). Clique duplo numa pega volta a ela. A altura é lembrada por
 *   tela (define win.placeSize, ver UI/WindowPlace.js).
 *
 * - O cursor do jogo é desenhado pela página (CursorManager) e não vira a seta de redimensionar: por isso cada pega tem uma
 *   faixa que acende no hover (classe `ui-rs` do UiKit.css). As pegas ficam por cima da borda, sem ocupar lugar no conteúdo.
 * - Puxar pela esquerda ou por cima move a janela junto (o lado oposto fica parado). Clique duplo numa pega volta ao padrão.
 * - Ponteiro (mouse, dedo, caneta) com `touch-action: none` e a escala da interface (UIScale) descontada.
 * - O WindowPlace grava a posição sozinho (tamanho mudou com o ponteiro apertado na janela).
 */
const DIRS = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'];

export function attach(win, { box, target, prefs, min = { w: 320, h: 200 }, keyW = 'w', keyH = 'h', dirs = DIRS, size, onEnd = () => {}, onResize = () => {} }) {
	const el = () => (typeof box === 'function' ? box() : box);
	const tg = () => (typeof target === 'function' ? target() : target) || el();
	// w/h = null: aquele eixo fica como está (puxar só a borda direita não fixa a altura de quem cresce com o conteúdo)
	const fit = (w, h) => {
		const t = tg();
		if (!t) return;
		if (size) { w ??= t.offsetWidth; h ??= t.offsetHeight; }
		const k = win.scale || 1, maxW = Math.max(min.w, (window.innerWidth - 10) / k), maxH = Math.max(min.h, (window.innerHeight - 10) / k);
		const cw = w ? Math.max(min.w, Math.min(maxW, w)) : 0, ch = h ? Math.max(min.h, Math.min(maxH, h)) : 0;
		if (size) { size(cw, ch); return; }
		if (w !== null) t.style.width = cw ? `${cw}px` : '';
		if (h !== null) t.style.height = ch ? `${ch}px` : '';
	};
	const api = {
		/** Põe o tamanho guardado (chamar no onAppend e quando a tela muda). */
		apply() {
			if (!prefs) { onResize(); return; }
			fit(Number(prefs?.[keyW]) || 0, Number(prefs?.[keyH]) || 0);
			onResize();
		},
		/** Volta ao tamanho do CSS. */
		reset() {
			if (prefs) { prefs[keyW] = 0; prefs[keyH] = 0; prefs.save?.(); }
			fit(0, 0);
			onResize();
			onEnd();
		},
	};
	const b = el();
	if (!b) return api;
	for (const d of dirs) {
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
			const t = tg();
			const ax = /[ew]/.test(d), ay = /[ns]/.test(d);   // eixos que esta pega muda
			const w0 = t.offsetWidth, h0 = t.offsetHeight, l0 = host.offsetLeft, t0 = host.offsetTop;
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
				// pela esquerda/por cima: a janela não passa da borda da tela (nem com o arredondamento do `size`)
				if (d.includes('w')) w = Math.min(w, Math.max(w0, w0 + l0 / scale));
				if (d.includes('n')) hh = Math.min(hh, Math.max(h0, h0 + t0 / scale));
				// eixo não puxado: com `size`, o tamanho do começo do arraste (medir de novo a cada passo somava bordas e a
				// janela crescia sozinha, até para fora da tela); sem `size`, fica como está
				fit(ax ? w : (size ? w0 : null), ay ? hh : (size ? h0 : null));
				// pela esquerda/por cima: o lado oposto fica parado (o host é escalado pelo UIScale a partir do canto de cima)
				if (d.includes('w')) host.style.left = `${Math.round(l0 + (w0 - t.offsetWidth) * scale)}px`;
				if (d.includes('n')) host.style.top = `${Math.round(t0 + (h0 - t.offsetHeight) * scale)}px`;
				onResize();
			};
			const up = () => {
				h.removeEventListener('pointermove', move);
				h.removeEventListener('pointerup', up);
				h.removeEventListener('pointercancel', up);
				b.classList.remove('ui-resizing');
				h.classList.remove('on');
				if (prefs) {
					if (ax) prefs[keyW] = t.offsetWidth;
					if (ay) prefs[keyH] = t.offsetHeight;
					prefs.save?.();
				}
				onEnd();
			};
			h.addEventListener('pointermove', move);
			h.addEventListener('pointerup', up);
			h.addEventListener('pointercancel', up);
		});
	}
	return api;
}

/** Altura escolhida pelo jogador num widget de altura automática (ver o cabeçalho). */
export function height(win, { box, body, prefs, min = 90, keys = ['h'], key = () => keys[0] }) {
	const el = () => (typeof box === 'function' ? box() : box);
	const put = () => {
		const b = el();
		if (!b) return;
		const h = Number(prefs[key()]) || 0;
		b.classList.toggle('ui-fixh', h > 0);
		b.style.height = h > 0 ? `${Math.max(min, Math.min((window.innerHeight - 10) / (win.scale || 1), h))}px` : '';
	};
	body?.()?.classList.add('ui-fixh-body');
	attach(win, {
		box, dirs: ['n', 's'], min: { w: 0, h: min },
		size: (_w, h) => { prefs[key()] = h; put(); },
		onEnd: () => { prefs.save?.(); globalThis.__windowPlace?.sizeChanged(win); },
	});
	win.placeSize = {   // #1362: a altura de cada tela
		get: () => Object.fromEntries(keys.map(k => [k, Number(prefs[k]) || 0])),
		set: s => { for (const k of keys) prefs[k] = Number(s[k]) || 0; put(); prefs.save?.(); },
	};
	return { apply: put };
}

const WinResize = { attach, height };
export default WinResize;
