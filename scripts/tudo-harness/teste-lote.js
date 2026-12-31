// Teste de marcar por área e arrastar vários (#1629): Mochila, Kafra e Tudo que eu tenho de verdade, servidor de mentira do entry.js.
// Abra a página e rode `await import('/teste-lote.js').then(m => m.default())`. Os eventos são sintéticos; o arrasto do navegador se confere à mão.
export default async function () {
	const { win, ui, Storage, P, toClient, TYPE, Network, KafraLote } = window.H, W = ms => new Promise(ok => setTimeout(ok, ms)), out = [];
	const ok = (nome, v, info = '') => out.push(`${v ? 'OK  ' : 'ERRO'} ${nome}${v ? '' : ` ${JSON.stringify(info)}`}`);
	const ponteiro = (alvo, tipo, x, y, mais = {}) => alvo.dispatchEvent(new PointerEvent(tipo, { bubbles: true, composed: true, cancelable: true, pointerType: 'mouse', button: 0, buttons: 1, clientX: x, clientY: y, ...mais }));
	/** Puxa o retângulo de (x0,y0) a (x1,y1), começando no elemento que está ali. */
	const puxa = async (alvo, x0, y0, x1, y1, mais = {}, clica = null) => {
		ponteiro(alvo, 'pointerdown', x0, y0, mais);
		for (let i = 1; i <= 4; i++) { ponteiro(window, 'pointermove', x0 + (x1 - x0) * i / 4, y0 + (y1 - y0) * i / 4, mais); await W(25); }
		ponteiro(window, 'pointerup', x1, y1, mais);
		clica?.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));   // o clique que termina o arrasto não marca nem desmarca
		await W(60);
	};
	/** Arrasta de um elemento e solta em outro, com o mesmo pacote que o navegador levaria. */
	const arrasta = async (de, para) => {
		const dt = new DataTransfer(), ev = (n, t) => { const r = n.getBoundingClientRect(); const e = new DragEvent(t, { bubbles: true, composed: true, cancelable: true, dataTransfer: dt, clientX: r.x + 5, clientY: r.y + 5 }); n.dispatchEvent(e); return e; };
		ev(de, 'dragstart'); const pacote = window._OBJ_DRAG_ ? JSON.parse(JSON.stringify(window._OBJ_DRAG_)) : null;
		ev(para, 'dragover'); ev(para, 'drop'); ev(de, 'dragend');
		await W(500);
		return pacote;
	};
	const st = Storage.getUI?.() || Storage, raiz = ui.getRoot(), cont = raiz.querySelector('.container .content');
	win.close?.(); if (win.__active) win.remove(); await W(100);
	ui.append(); ui._host.style.display = ''; await W(200);   // na página de teste a Mochila nasce escondida
	const todos = ui.list.map(i => ({ ...i, PlaceETCTab: 0, WearState: 0 }));
	ui.list.length = 0; ui.setItems(todos); await W(400);
	ui._host.style.left = '330px'; ui._host.style.top = '20px';
	const cels = r => [...r.querySelectorAll('.item[data-index]')].filter(n => n.getBoundingClientRect().width);
	const on = r => cels(r).filter(n => n.classList.contains('kl-on')).length;
	const caixa = n => n.getBoundingClientRect(), H0 = caixa(raiz.querySelector('#InventoryV3')).height;
	const topo0 = caixa(cont).top;
	const v = cels(cont), a = caixa(v[0]), b = caixa(v[3]);
	// do vazio: o modo Selecionar liga sozinho, e a grade não anda
	await puxa(cont, a.left - 1, a.top - 1, b.right - 2, a.bottom - 2);
	const n1 = on(cont);
	ok('Mochila: puxar do vazio marca a linha', n1 >= 2 && raiz.querySelector('.kl-toggle').classList.contains('on'), n1);
	ok('Mochila: a barra não empurra a grade', caixa(cont).top === topo0 && caixa(raiz.querySelector('#InventoryV3')).height === H0, [topo0, caixa(cont).top]);
	const livre = cels(cont).find(n => !n.classList.contains('kl-on') && !n.classList.contains('kl-no')), l = caixa(livre);
	await puxa(livre, l.left + 5, l.top + 5, l.right + 10, l.bottom - 4, { shiftKey: true });
	const n2 = on(cont);
	ok('Shift soma, começando num item não marcado', n2 > n1, [n1, n2]);
	await puxa(cont, a.left - 1, a.top - 1, a.right - 4, a.bottom - 4, { ctrlKey: true });
	ok('Ctrl tira', on(cont) === n2 - 1, [n2, on(cont)]);

	await puxa(cont, a.left - 1, a.top - 1, b.right - 2, a.bottom - 2, {}, v[1]);

	ok('sem Shift troca a seleção, e o clique do fim não conta', on(cont) === n1, on(cont));
	// largar no mapa ou numa janela que não aceita: nada sai da Mochila
	const antes = ui.list.length, m1 = cels(cont).find(n => n.classList.contains('kl-on'));
	const avisos = []; const D = globalThis.__dragLote; D.avisar(t => avisos.push(t));
	const chao = document.createElement('canvas'); chao.style.cssText = 'position:fixed;left:0;bottom:0;width:20px;height:20px'; document.body.append(chao);
	let caiu = 0; chao.addEventListener('drop', () => caiu++);
	const p1 = await arrasta(m1, chao);
	ok('o pacote é um lote', p1?.type === 'lote' && p1.itens.length === n1 && p1.from === 'Inventory', p1);
	ok('no chão: nada cai e avisa', !caiu && ui.list.length === antes && /chão/.test(avisos[0] || ''), [caiu, avisos]);
	ok('o pacote some no fim', !window._OBJ_DRAG_);
	// ------------------------------------------------ Kafra
	st.prepare?.(); st.append(); await W(300);
	const key = `k${st.stCurrentPage?.() || 1}`, rs = st.getRoot();
	st.setItems(P[key].slice(0, 60).map((r, i) => { const x = { ...toClient(r, i), index: i + 1 }, m = globalThis.__itemMeta.get(x.ITID); x.type = TYPE[m?.type] ?? 3; return x; })); await W(500);
	const sent = [], send = Network.sendPacket;
	Network.sendPacket = p => { sent.push(p); };
	const cs = rs.querySelector('.container .content');
	await arrasta(m1, cs);
	ok('Mochila -> grade da Kafra: o lote no depósito aberto', sent.length === 1 && sent[0].itemList?.length === 2 + 2 * n1 && sent[0].itemList[1].count === +key.slice(1) - 1, sent.map(p => p.itemList));
	KafraLote.serverEvent(`ok|{"n":${n1},"q":${n1},"para":1,"undo":1}`); await W(200);
	const outro = [...rs.querySelectorAll('.sp-pg')].find(n => +n.dataset.id !== +key.slice(1));
	if (outro) {
		sent.length = 0; await arrasta(m1, outro);
		ok('Mochila -> depósito da barra lateral', sent.length === 1 && sent[0].itemList[1].count === +outro.dataset.id - 1, sent.map(p => p.itemList));
		KafraLote.serverEvent(`ok|{"n":${n1},"q":${n1},"para":${outro.dataset.id},"undo":1}`); await W(200);
	} else ok('barra lateral da Kafra existe', false);
	const sv = cels(cs), s0 = caixa(sv[0]), s3 = caixa(sv[3]), tk = caixa(cs).top;
	await puxa(cs, s0.left - 1, s0.top - 1, s3.right - 2, s0.bottom - 2);
	const ns = on(cs);
	ok('Kafra: puxar do vazio marca, sem empurrar a grade', ns >= 2 && caixa(cs).top === tk, [ns, tk, caixa(cs).top]);
	let ped = window.PEDIDOS.length;
	await arrasta(cels(cs).find(n => n.classList.contains('kl-on')), cont);
	const tira = window.PEDIDOS.slice(ped).filter(x => x.startsWith('mover m'));
	ok('Kafra -> Mochila: um pedido com todos', tira.length === 1 && tira[0].split(',').length === ns, tira);
	sent.length = 0; await arrasta(cels(cs).find(n => n.classList.contains('kl-on')) || sv[0], cs);
	ok('largar na própria janela não faz nada', !sent.length);
	Network.sendPacket = send;
	st.remove(); await W(200);

	// Mochila -> Tudo que eu tenho (depósito da lista)
	win.openAt?.('k:3'); await W(600);
	const t = win.getRoot(), pl = t.querySelector('.td-pl[data-src="k5"]') || [...t.querySelectorAll('.td-pl')].find(n => /^k\d/.test(n.dataset.src));
	let at = window.PEDIDOS.length;
	const nm = on(cont), m2 = cels(cont).find(n => n.classList.contains('kl-on'));
	await arrasta(m2, pl);
	let mov = window.PEDIDOS.slice(at).filter(x => x.startsWith('mover'));
	ok('Mochila -> depósito da Tudo: um pedido com todos', mov.length === 1 && mov[0].split(' ')[1] === pl.dataset.src && mov[0].split(',').length === nm, [nm, mov]);
	// Tudo: retângulo na grade virtual
	win.openAt?.('k:3'); await W(400);
	const g = t.querySelector('.td-grid'), it = () => [...g.querySelectorAll('.td-it')], i0 = caixa(it()[0]), i5 = caixa(it()[Math.min(5, it().length - 1)]);
	await puxa(g, i0.left - 2, i0.top - 1, i5.right - 5, i0.bottom - 5);
	ok('Tudo: puxar do vazio marca', /^[2-9]\d* marcados/.test(t.querySelector('.td-marked').textContent), t.querySelector('.td-marked').textContent);
	document.querySelector('canvas') && chao.remove();
	return out;
}
