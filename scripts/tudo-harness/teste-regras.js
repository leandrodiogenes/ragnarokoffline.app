// Teste das regras em lote, da reciclagem de vários, da Caixa e dos Descartes (#1789, #1629): janelas de verdade, servidor de mentira do entry.js.
// `await import('/teste-regras.js').then(m => m.default())`
export default async function () {
	const { win, ui, AutoSell, AutoStore, Recicla, Caixa } = window.H, R = window.REGRAS, D = globalThis.__dragLote, W = ms => new Promise(ok => setTimeout(ok, ms)), out = [];
	const ok = (nome, v, info = '') => out.push(`${v ? 'OK  ' : 'ERRO'} ${nome}${v ? '' : ` ${JSON.stringify(info)}`}`);
	const $ = (w, s) => w.getRoot().querySelector(s), ped = (de, p) => window.PEDIDOS.slice(de).filter(x => x.startsWith(p));
	const toast = w => [...w.getRoot().querySelectorAll('.ui-wtoast-tx')].pop()?.textContent || '';
	win.close?.(); if (win.__active) win.remove();
	ui.append(); ui._host.style.display = ''; await W(200);
	const todos = ui.list.map(i => ({ ...i, PlaceETCTab: 0, WearState: 0 }));
	ui.list.length = 0; ui.setItems(todos); await W(300);
	/** Solta um lote em cima de um elemento, como o DragLote faria no arrasto. */
	const solta = async (alvo, itens, from = 'Inventory') => {
		const dt = new DataTransfer(), r = alvo.getBoundingClientRect(), ev = t => alvo.dispatchEvent(new DragEvent(t, { bubbles: true, composed: true, cancelable: true, dataTransfer: dt, clientX: r.x + 9, clientY: r.y + 9 }));
		D.start(null, { from, itens }); ev('dragover'); ev('drop'); await W(350);
	};
	const gear = ui.list.filter(i => [4, 5, 6, 12].includes(i.type)).slice(0, 8), etc = ui.list.filter(i => ![4, 5, 6, 12].includes(i.type)).slice(0, 4), mist = [...gear, ...etc], tipos = v => [...new Set(v.map(i => i.ITID))];

	// ------------------------------------------------ Auto Sell
	await AutoSell.open(); await W(200);
	const alt = () => $(AutoSell, '#AutoSellWindow').getBoundingClientRect().height, h0 = alt();
	const p0 = solta($(AutoSell, '.aw-list'), mist); for (let i = 0; i < 90 && $(AutoSell, '.aw-editor').hidden; i++) await W(4); const hEd = $(AutoSell, '.aw-editor').getBoundingClientRect().height; await p0; await W(900);
	ok('Auto Sell: soltar o lote abre o editor de todos', !$(AutoSell, '.aw-editor').hidden && $(AutoSell, '.aw-ed-name').textContent.includes(`${mist.length} itens`), $(AutoSell, '.aw-ed-name').textContent);
	ok('Auto Sell: o aviso de preço não muda a altura do editor', $(AutoSell, '.aw-editor').getBoundingClientRect().height === hEd && hEd > 0 && alt() === h0 && !$(AutoSell, '.aw-ed-warn').hidden && /DESCARTAR/.test($(AutoSell, '.aw-ed-warn').textContent), [hEd, $(AutoSell, '.aw-editor').getBoundingClientRect().height]);
	$(AutoSell, '.aw-trigger').value = '5'; $(AutoSell, '.aw-keep').value = '2'; $(AutoSell, '.aw-scope').value = '1';
	let at = window.PEDIDOS.length; $(AutoSell, '.aw-ed-save').click(); await W(700);
	const nao = tipos(mist).filter(id => id % 11 === 0).length;
	ok('Auto Sell: um pedido só, com os valores', ped(at, 'autosell setm').length === 1 && !ped(at, 'autosell set ').length && R.sell.size === tipos(mist).length - nao && [...R.sell.values()].every(v => v === '5:2:1:1'), [ped(at, 'autosell'), [...R.sell]]);
	ok('Auto Sell: diz quantas entraram', toast(AutoSell).includes(`${R.sell.size} regra`), toast(AutoSell));
	R.velho = 1; at = window.PEDIDOS.length; await AutoSell.editMany(etc); await W(200); $(AutoSell, '.aw-ed-save').click(); await W(900);
	ok('Auto Sell: servidor antigo, um por item', ped(at, 'autosell set ').length === tipos(etc).length, ped(at, 'autosell')); R.velho = 0;
	await AutoSell.editFor(etc[0]); await W(150);
	ok('Auto Sell: o editor de um item volta ao normal', !$(AutoSell, '.aw-editor').classList.contains('lote') && !$(AutoSell, '.aw-ed-name').textContent.includes('Regra para')); $(AutoSell, '.aw-ed-cancel').click(); AutoSell.remove();

	// ------------------------------------------------ Auto Store
	AutoStore.open?.(); if (!AutoStore.__active) AutoStore.append(); await W(500);
	await solta($(AutoStore, '#AutoStoreWindow'), etc); await W(300);
	ok('Auto Store: soltar o lote abre o editor em lote', !$(AutoStore, '.st-editor').hidden && /Regra para/.test($(AutoStore, '.st-ed-name').textContent), $(AutoStore, '.st-ed-name').textContent);
	at = window.PEDIDOS.length; $(AutoStore, '.st-ed-save')?.click(); await W(900);
	ok('Auto Store: um pedido, cada item no seu depósito', ped(at, 'autostore setm').length === 1 && [...R.store].every(([id, v]) => v.endsWith(`:${id % 5 + 1}`)) && R.store.size === tipos(etc).length, [ped(at, 'autostore'), [...R.store]]);
	AutoStore.remove();

	// ------------------------------------------------ pelo menu dos marcados, com as três janelas fechadas (caso do usuário, 2026-12-31)
	const { ItemMenu } = window.H, marcados = gear.slice(0, 5).concat(etc.slice(0, 3));
	const pelo = async rotulo => {
		ItemMenu.openMany(new MouseEvent('contextmenu', { clientX: 5, clientY: 5 }), { items: marcados, host: ui, vivos: () => marcados }, 'inventory');
		const linha = [...document.querySelector('#PopupMenuHost').shadowRoot.querySelectorAll('.mi')].find(m => m.querySelector('.lb').firstChild.textContent === rotulo);
		linha?.click(); await W(1500); return !!linha;
	};
	const slots = (w, s) => [...$(w, s).querySelectorAll('.itile')];
	for (const [w, rotulo, ed, g, salva] of [[AutoStore, 'Regra de Auto Store…', '.st-editor', '.st-ed-grade', '.st-ed-cancel'], [AutoSell, 'Regra de Auto Sell…', '.aw-editor', '.aw-ed-grade', '.aw-ed-cancel'],
		[Recicla, 'Regra de Reciclagem…', '.rc-editor', '.rc-ed-grade', '.rc-ed-cancel']]) {
		if (w.__active) w.remove(); await W(100);
		const achou = await pelo(rotulo), quer = tipos(w === Recicla ? gear.slice(0, 5) : marcados).length;
		ok(`${rotulo} com a janela fechada: abre já no editor, com a grade`, achou && w.__active && !$(w, ed).hidden && slots(w, g).length === quer, [achou, w.__active, $(w, ed)?.hidden, slots(w, g).length, quer]);
		const h = $(w, ed).getBoundingClientRect().height, t0 = slots(w, g).length;
		slots(w, g)[0].click(); await W(60);
		ok(`${rotulo}: clicar tira da lista (o último fica), sem mudar a altura`, slots(w, g).length === Math.max(1, t0 - 1) && $(w, ed).getBoundingClientRect().height === h, [t0, slots(w, g).length, h, $(w, ed).getBoundingClientRect().height]);
		$(w, salva).click(); await W(100); (w.close || w.remove).call(w);
	}

	// ------------------------------------------------ as cópias de verdade na grade: afixos, refino e tooltip (retorno do usuário)
	const base = ui.list.find(i => [4, 5].includes(i.type)), solto = etc[0], liso = { RefiningLevel: 0, enchantgrade: 0, slot: { card1: 0, card2: 0, card3: 0, card4: 0 }, Options: [] };
	const af = [{ index: 1, value: 20, param: 0 }, { index: 3, value: 5, param: 0 }], novos = [{ ...base, ...liso, index: 901, Options: af, RefiningLevel: 7 }, { ...base, ...liso, index: 902 }, { ...base, ...liso, index: 903 }]; const outro = { ...base, ...liso, ITID: 1201, type: 5, index: 904 };
	const mochilaDeAntes = [...ui.list]; ui.list.push(...novos, outro);
	const conj = [...novos, solto, outro], bol = s => s.querySelectorAll('.ib-aff > i').length;
	for (const [w, nome, g, ed, sai] of [[AutoSell, 'Auto Sell', '.aw-ed-grade', '.aw-editor', '.aw-ed-cancel'], [AutoStore, 'Auto Store', '.st-ed-grade', '.st-editor', '.st-ed-cancel'], [Recicla, 'Reciclagem', '.rc-ed-grade', '.rc-editor', '.rc-ed-cancel']]) {
		for (const como of w === Recicla ? ['menu'] : ['menu', 'arrasto']) {
			if (!w.__active) w.open(); await W(300);
			if (como === 'arrasto') { await solta($(w, w === AutoSell ? '.aw-list' : '.st-list'), conj); await W(900); }
			else { if (w === Recicla) await w.openMany(conj, true); else await w.editMany(conj, 'Inventory'); await W(1200); }
			const v = slots(w, g), a = v.filter(s => bol(s) === 2), par = v.find(s => s.querySelector('.it-x')?.textContent === '×2');
			ok(`${nome} (${como}): a cópia com afixo aparece com as bolinhas e o +7`, !$(w, ed).hidden && a.length === 1 && /7/.test(a[0].querySelector('.ib-ref')?.textContent || ''), [$(w, ed)?.hidden, v.length, v.map(bol)]);
			ok(`${nome} (${como}): as duas cópias lisas somam ×2, separadas da outra`, !!par && bol(par) === 0 && v.length === (w === Recicla ? 3 : 4), [v.length, v.map(s => s.textContent)]);
			ok(`${nome} (${como}): o tooltip recebe os afixos`, a[0]?.__isItem?.Options?.length === 2, a[0]?.__isItem);
			a[0]?.click(); await W(60);
			ok(`${nome} (${como}): tirar uma cópia tira o item inteiro`, slots(w, g).length === v.length - 2 && !slots(w, g).some(s => s.__isItem.ITID === base.ITID), slots(w, g).length);
			$(w, sai).click(); await W(150);
		}
		(w.close || w.remove).call(w);
	}
	ui.list.length = 0; ui.list.push(...mochilaDeAntes);

	// ------------------------------------------------ Reciclagem
	Recicla.open(); await W(500);
	await solta($(Recicla, '.rc-body'), mist); await W(300);
	const cx = $(Recicla, '.rc-lote .rc-box'), t = s => $(Recicla, s).textContent;
	ok('Reciclagem: pergunta com o total', !$(Recicla, '.rc-lote').hidden && t('.rc-lt-title').includes(`${mist.length} itens`), t('.rc-lt-title'));
	ok('Reciclagem: diz quem fica de fora', t('.rc-lt-fora').includes(`${etc.length} itens (não é equipamento nem carta)`), t('.rc-lt-fora'));
	const h1 = cx.getBoundingClientRect(), g1 = t('.rc-lt-go'); $(Recicla, '.rc-lt-inc').click(); const h2 = cx.getBoundingClientRect();
	ok('Reciclagem: item com aviso só entra com "Incluir", sem mudar a altura', h1.height === h2.height && h1.top === h2.top && ($(Recicla, '.rc-lt-inc').disabled || g1 !== t('.rc-lt-go')), [g1, t('.rc-lt-go'), h1.height, h2.height]);
	$(Recicla, '.rc-lt-rule').click(); await W(400);
	ok('Reciclagem: criar regra para todos, com o conflito', !$(Recicla, '.rc-editor').hidden && /tipos? de ite/.test(t('.rc-ed-name')) && /Auto Sell ou Auto Store/.test(t('.rc-ed-note')), t('.rc-ed-note'));
	at = window.PEDIDOS.length; $(Recicla, '.rc-ed-save').click(); await W(500);
	ok('Reciclagem: um pedido só', ped(at, 'recui auto setm').length === 1 && R.rec.size === tipos(gear).length, [ped(at, 'recui auto'), R.rec.size]);
	await Recicla.openMany(gear); await W(300); const n = Number(t('.rc-lt-go').replace(/\D/g, '')) || 0; $(Recicla, '.rc-lt-go').click(); await W(500);
	ok('Reciclagem: reciclar agora manda só os sem aviso', R.reciclou.length === n && n > 0 && n < gear.length + 1, [R.reciclou, n]);
	Recicla.close();

	// ------------------------------------------------ Descartes
	const lixo = $(ui, '.rb-toggle'), antes = ui.list.length, tres = ui.list.slice(-3);
	const p = solta(lixo, tres); await W(150); const pergunta = $(ui, '.ui-dialog h3')?.textContent || '';
	$(ui, '.ui-dialog .acts button:last-child')?.click(); await p; await W(600);
	ok('Descartes: pergunta uma vez e guarda os três', /Descartar 3 itens/.test(pergunta) && R.fora.length === 3 && ui.list.length === antes - 3, [pergunta, R.fora, antes, ui.list.length]);

	// ------------------------------------------------ Caixa de Itens (6 espaços)
	Caixa.openBox(2); await W(500);
	if (!$(Caixa, '.cx-grid')) ok('Caixa abriu', false);
	else { const oito = ui.list.filter(i => !i.WearState).slice(1, 9); await solta($(Caixa, '.cx-grid'), oito); await W(500); ok('Caixa: enche até o limite e diz o que ficou', R.caixa.length === 6 && /encheu/.test(toast(Caixa)), [R.caixa.length, toast(Caixa)]); }
	Caixa.close?.(); if (Caixa.__active) Caixa.remove();

	// ------------------------------------------------ venda no NPC (de bolso)
	const { Loja, Mercado, CartItems, toClient, P } = window.H;
	const cinco = ui.list.slice(0, 5);
	await Loja.openPocket('inv'); await W(400);
	await solta($(Loja, '.lw-list') || $(Loja, '#LojaWindow'), cinco); await W(200);
	const entra = cinco.filter(i => i.index % 5).length;
	ok('Venda: marca todos e diz quem ficou de fora, sem vender', toast(Loja).startsWith(`${entra} ite`) && (entra === 5 || /fora/.test(toast(Loja))) && !ped(0, 'vendaui vender').length, toast(Loja));
	Loja.remove();

	// ------------------------------------------------ Carrinho
	CartItems.prepare?.(); CartItems.append(); CartItems._host.style.display = ''; await W(200);
	const enviado = [], manda = (i, n) => { enviado.push([i, n]); };   // no jogo, quem preenche estes dois é o MapEngine/Item.js
	window.H.Inventory.reqMoveItemToCart = manda; CartItems.reqRemoveItem = manda;
	await solta(CartItems.getRoot().querySelector('.container .content'), ui.list.slice(0, 4)); await W(2200);
	ok('Mochila -> Carrinho: um pacote por item, e avisa o que não foi', enviado.length === 4 && /não/.test(toast(CartItems)), [enviado, toast(CartItems)]);
	const chave = Object.keys(P).find(k => P[k].length > 6);
	CartItems.setItems(P[chave].slice(0, 6).map((r, i) => ({ ...toClient(r, i), index: i + 2, type: 3 }))); await W(400);
	const g = CartItems.getRoot().querySelector('.container .content'), cs = [...g.querySelectorAll('.item[data-index]')], a = cs[0]?.getBoundingClientRect(), b = cs[2]?.getBoundingClientRect();
	if (!a?.width) ok('Carrinho mostra os itens', false, cs.length);
	else {
		const pt = (n, tipo, x, y) => n.dispatchEvent(new PointerEvent(tipo, { bubbles: true, composed: true, cancelable: true, pointerType: 'mouse', button: 0, clientX: x, clientY: y }));
		const vazio = g.getBoundingClientRect(); pt(g, 'pointerdown', vazio.right - 24, a.bottom + 1); for (const x of [b.right, a.left + 2]) { pt(window, 'pointermove', x, a.top + 3); await W(30); } pt(window, 'pointerup', a.left + 2, a.top + 3); await W(80);
		const n = g.querySelectorAll('.kl-on').length;
		enviado.length = 0; const alvo = ui.getRoot().querySelector('.container .content'), dt = new DataTransfer(), ev = (no, tp) => no.dispatchEvent(new DragEvent(tp, { bubbles: true, composed: true, cancelable: true, dataTransfer: dt }));
		ev(cs[0], 'dragstart'); ev(alvo, 'dragover'); ev(alvo, 'drop'); ev(cs[0], 'dragend'); await W(2200);
		ok('Carrinho: marca por área e leva todos para a Mochila', n >= 3 && enviado.length === n, [n, enviado]);
	}
	CartItems.remove();

	// ------------------------------------------------ Armazém do Mercado
	try {
		Mercado.append(); await W(500);
		const gw = Mercado.getRoot().querySelector('.mw-whgrid'), v = ui.list.slice(0, 4), de = window.PEDIDOS.length, nega = v.filter(i => i.index % 7 === 0).length;
		await solta(gw, v); await W(900);
		ok('Mercado: guarda todos no Armazém, com um aviso no fim', ped(de, 'mercado depositar').length === 4 && ui.list.filter(i => v.includes(i)).length === nega, [ped(de, 'mercado'), toast(Mercado)]);
		Mercado.remove();
	} catch (e) { ok('Mercado', false, String(e.stack).slice(0, 300)); }
	return out;
}
