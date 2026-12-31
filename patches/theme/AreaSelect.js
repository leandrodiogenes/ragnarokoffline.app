/**
 * AreaSelect — marcar itens de uma grade puxando um retângulo com o mouse, componente do kit (#1629). Guia: UI-PADROES.md → "Seleção por área".
 *
 *   AreaSelect.attach(quadro, { item: '.item[data-index]', pode, comeca, muda, acaba });
 *     quadro   quem rola (overflow auto)
 *     item     seletor dos itens
 *     pode     (event, item | null) => true: o retângulo pode nascer aqui? Padrão: só no vazio
 *     comeca   () => {} no primeiro movimento de verdade (5 px): guarde aqui as marcas de antes
 *     muda     (elementos, 'troca' | 'soma' | 'tira') => {}: os itens dentro do retângulo agora; Shift soma, Ctrl tira
 *     acaba    () => {}
 *     dentro   (l, t, r, b) => [registros]: para a grade virtual (`VirtualList`: passe `list.area`), em que só o que está à vista existe na
 *              página. O `muda` recebe os registros no lugar dos elementos
 *
 * - Só mouse. Dedo e caneta continuam rolando a lista.
 * - Perto da borda de cima ou de baixo a lista rola sozinha, e o retângulo acompanha o conteúdo.
 * - As posições são lidas uma vez, no começo, e de novo se a grade for redesenhada: marcar 600 itens não relê o layout a cada movimento.
 * - O clique que termina o arrasto não chega à grade.
 */
const FOLGA = 5, BORDA = 26;

export function attach(quadro, { item, pode = (_e, alvo) => !alvo, comeca, muda, acaba, dentro = null }) {
	quadro.addEventListener('pointerdown', e => {
		if (e.button !== 0 || e.pointerType !== 'mouse' || e.altKey) return;
		const r0 = quadro.getBoundingClientRect(), k = r0.width / (quadro.offsetWidth || 1) || 1;
		if (e.clientX > r0.left + (quadro.clientLeft + quadro.clientWidth) * k) return;   // barra de rolagem
		const alvo = e.target.closest?.(item);
		if (e.target.closest?.('button, input, select, textarea, a') || !pode(e, alvo)) return;
		const x0 = (e.clientX - r0.left) / k + quadro.scrollLeft, y0 = (e.clientY - r0.top) / k + quadro.scrollTop;   // no conteúdo, para valer rolando
		let on = false, caixa = null, pos = [], mx = e.clientX, my = e.clientY, tecla = e, raf = 0, antes = {};

		const medir = () => {
			const r = quadro.getBoundingClientRect();
			pos = [...quadro.querySelectorAll(item)].map(el => {
				const b = el.getBoundingClientRect();
				return b.width ? { el, l: (b.left - r.left) / k + quadro.scrollLeft, t: (b.top - r.top) / k + quadro.scrollTop, w: b.width / k, h: b.height / k } : null;
			}).filter(Boolean);
		};
		const quadroNovo = () => {
			raf = 0;
			if (!on) return;
			const r = quadro.getBoundingClientRect();
			const vai = my < r.top + BORDA ? my - r.top - BORDA : my > r.bottom - BORDA ? my - r.bottom + BORDA : 0;
			const topo = quadro.scrollTop;
			if (vai) quadro.scrollTop += Math.max(-24, Math.min(24, vai / 2));
			if (!dentro && (!pos.length || !pos[0].el.isConnected)) medir();
			const x1 = (Math.max(r.left, Math.min(r.right, mx)) - r.left) / k + quadro.scrollLeft, y1 = (Math.max(r.top, Math.min(r.bottom, my)) - r.top) / k + quadro.scrollTop;
			const l = Math.min(x0, x1), t = Math.min(y0, y1), dir = Math.max(x0, x1), baixo = Math.max(y0, y1);
			const cx = v => r.left + (v - quadro.scrollLeft) * k, cy = v => Math.max(r.top, Math.min(r.bottom, r.top + (v - quadro.scrollTop) * k));
			Object.assign(caixa.style, { left: `${cx(l)}px`, top: `${cy(t)}px`, width: `${(dir - l) * k}px`, height: `${cy(baixo) - cy(t)}px` });
			const v = dentro ? dentro(l, t, dir, baixo) : pos.filter(p => p.l < dir && p.l + p.w > l && p.t < baixo && p.t + p.h > t).map(p => p.el);
			const modo = tecla.ctrlKey ? 'tira' : tecla.shiftKey ? 'soma' : 'troca';
			if (modo !== antes.modo || v.length !== antes.v?.length || v.some((x, i) => x !== antes.v[i])) { antes = { modo, v }; muda?.(v, modo); }
			if (vai && quadro.scrollTop !== topo) raf = requestAnimationFrame(quadroNovo);
		};
		const pede = () => { if (!raf) raf = requestAnimationFrame(quadroNovo); };
		const move = ev => {
			mx = ev.clientX; my = ev.clientY; tecla = ev;
			if (!on) {
				if (Math.hypot(mx - e.clientX, my - e.clientY) < FOLGA) return;
				on = true;
				caixa = document.createElement('div');
				caixa.style.cssText = 'position:fixed;box-sizing:border-box;pointer-events:none;z-index:2147482600;border:1px solid var(--ui-ac);background:color-mix(in srgb, var(--ui-ac) 18%, transparent);border-radius:2px';
				document.body.append(caixa);
				getSelection()?.removeAllRanges();
				comeca?.();
				if (!dentro) medir();
			}
			ev.preventDefault();
			pede();
		};
		const solta = () => {
			for (const [n, fn] of [['pointermove', move], ['pointerup', solta], ['pointercancel', solta], ['blur', solta]]) window.removeEventListener(n, fn, true);
			quadro.removeEventListener('dragstart', nada, true);
			if (!on) return;
			if (raf) { cancelAnimationFrame(raf); quadroNovo(); cancelAnimationFrame(raf); }
			on = false;
			caixa.remove();
			const come = c => { c.stopPropagation(); c.preventDefault(); };
			window.addEventListener('click', come, { capture: true, once: true });
			setTimeout(() => window.removeEventListener('click', come, { capture: true }), 50);
			acaba?.();
		};
		// o retângulo nasceu em cima de um item arrastável: o arrasto do navegador não começa
		const nada = ev => { ev.preventDefault(); ev.stopImmediatePropagation(); };
		quadro.addEventListener('dragstart', nada, true);
		for (const [n, fn] of [['pointermove', move], ['pointerup', solta], ['pointercancel', solta], ['blur', solta]]) window.addEventListener(n, fn, true);
	});
}
export default { attach };
