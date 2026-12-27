// Tamanho da janela (#1508): bordas, cantos, maximizar, abas e tela pequena. Mesmo uso do teste.js.
globalThis.testeTamanho = async () => {
	const R = Album.getRoot(), $ = s => R.querySelector(s), W = ms => new Promise(r => setTimeout(r, ms)), out = [], ck = (n, ok, x = '') => out.push([n, !!ok, ok ? '' : JSON.stringify(x)]);
	const b = $('#AlbumWindow'), host = Album._host, box = () => { const r = b.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; }, near = (x, y) => Math.abs(x - y) < 1.5;
	const prefs = () => JSON.parse(localStorage['h.AlbumWindow'] || '{}'), tab = async t => { $(`[data-tab=${t}]`).click(); await W(60); };
	const drag = async (d, dx, dy) => {
		const h = $(`.ui-rs[data-d=${d}]`), r = h.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, ev = (type, X, Y) => new PointerEvent(type, { bubbles: true, composed: true, cancelable: true, pointerId: 1, button: 0, buttons: 1, clientX: X, clientY: Y });
		h.setPointerCapture = h.releasePointerCapture = () => {}; h.hasPointerCapture = () => true;
		h.dispatchEvent(ev('pointerdown', x, y)); h.dispatchEvent(ev('pointermove', x + dx, y + dy)); h.dispatchEvent(ev('pointerup', x + dx, y + dy)); await W(60);
	};
	host.style.left = '120px'; host.style.top = '60px'; $('.ui-rs[data-d=se]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); await W(60);
	ck('oito pegas e nenhum canto antigo', R.querySelectorAll('.ui-rs').length === 8 && !$('.al-grip'));
	const base = box(); ck('tamanho padrão', base.w === 1240 && base.h > 700, base);
	for (const [d, dx, dy] of [['e', 60, 0], ['w', 40, 0], ['s', 0, -50], ['n', 0, 30], ['se', -50, -40], ['nw', 30, 20], ['ne', -30, 25], ['sw', 25, -30]]) {
		const a = box(); await drag(d, dx, dy); const z = box();
		const E = d.includes('e'), O = d.includes('w'), N = d.includes('n'), S = d.includes('s');
		ck(`puxar ${d}: só o lado puxado anda`, near(z.r - a.r, E ? dx : 0) && near(z.l - a.l, O ? dx : 0) && near(z.t - a.t, N ? dy : 0) && near(z.b - a.b, S ? dy : 0), { a, z });
	}
	const saved = prefs(), now = box(); ck('tamanho guardado nas preferências', near(saved.w, now.w) && near(saved.h, now.h), [saved.w, saved.h, now]);
	const sizes = [], inside = [];
	for (const t of ['cards', 'combos', 'bonus']) { await tab(t); const z = box(); sizes.push(`${z.w}x${z.h}`); const f = $('.al-footer').getBoundingClientRect(), m = $('.al-main').getBoundingClientRect(); inside.push(f.bottom <= z.b + 1 && m.bottom <= f.top + 1 && m.height > 100); }
	ck('trocar de aba não muda o tamanho da janela', new Set(sizes).size === 1, sizes); ck('rodapé e miolo dentro da janela nas três abas', inside.every(Boolean), inside);
	await drag('se', -3000, -3000); const min = box(); ck('mínimo de 900 x 560', near(min.w, 900) && near(min.h, 560), min);
	await tab('cards'); const list = $('.al-left').getBoundingClientRect(), det = $('.al-detail').getBoundingClientRect(); ck('no mínimo, lista e detalhe cabem', list.width >= 350 && det.right <= box().r, [list.width, det.width]);
	await tab('combos'); ck('no mínimo, a aba Combos mostra os cards', $('.al-kscroll').clientHeight > 120 && R.querySelectorAll('.al-kcard').length === 77, $('.al-kscroll').clientHeight);
	const small = box(); $('.al-title').dispatchEvent(new MouseEvent('dblclick', { bubbles: true, composed: true, cancelable: true })); await W(120);
	const max = box(); ck('duplo clique no título maximiza', near(max.w, innerWidth) && near(max.h, innerHeight) && near(max.l, 0), max);
	$('.al-title').dispatchEvent(new MouseEvent('dblclick', { bubbles: true, composed: true, cancelable: true })); await W(120); const back = box(); ck('de novo, volta ao tamanho de antes', near(back.w, small.w) && near(back.h, small.h), back);
	Album.close(); Album.openCombos(); await W(200); ck('fechar e abrir mantém o tamanho', near(box().w, small.w) && near(box().h, small.h), box());
	$('.ui-rs[data-d=e]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); await W(60); ck('duplo clique na borda volta ao padrão', near(box().w, 1240) && near(box().h, base.h), box());
	return out;
};
