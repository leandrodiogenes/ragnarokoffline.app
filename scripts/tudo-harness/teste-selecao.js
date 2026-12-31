// Teste do menu com vários itens marcados (#1693): Tudo que eu tenho, Mochila e Kafra de verdade, servidor de mentira do entry.js.
// Abra http://127.0.0.1:9006/ e rode `await import('/teste-selecao.js').then(m => m.default())`.
export default async function () {
	const { win, ui, Storage, K, P, toClient, TYPE, Network, KafraLote } = window.H, W = ms => new Promise(ok => setTimeout(ok, ms)), out = [];
	const ok = (name, v, info = '') => out.push(`${v ? 'OK  ' : 'ERRO'} ${name}${v ? '' : ` ${JSON.stringify(info)}`}`);
	const fire = (el, type, more = {}) => { const b = el.getBoundingClientRect(); el.dispatchEvent(new MouseEvent(type, { bubbles: true, composed: true, cancelable: true, clientX: b.x + 5, clientY: b.y + 5, ...more })); };
	const boxes = () => [...(document.querySelector('#PopupMenuHost')?.shadowRoot.querySelectorAll('.cm') || [])];
	const label = m => m.querySelector('.lb').firstChild.textContent, rows = (n = 0) => [...(boxes()[n]?.querySelectorAll('.mi') || [])], labels = n => rows(n).map(label);
	const title = () => boxes()[0]?.querySelector('.t')?.textContent || '', item = (text, n = 0) => rows(n).find(m => label(m) === text);
	const sub = text => { fire(item(text), 'mouseenter'); return labels(1); };
	const close = () => globalThis.__popupMenu.close();
	const toast = w => [...w.getRoot().querySelectorAll('.ui-wtoast-tx')].pop()?.textContent || '';
	const asked = from => window.PEDIDOS.slice(from);
	const SO_UM = ['Ver detalhe', 'Mudar uso…', 'Mercado', 'Armário', 'Onde conseguir…', 'Abrir o lugar', 'Forja', 'Equipar', 'Usar', 'Filtro de Loot', 'Favoritar'];
	const none = name => ok(`${name}: nada de um item só`, !labels(0).some(l => SO_UM.includes(l)), labels(0));

	// ------------------------------------------------ Tudo que eu tenho
	win.openAt('k:*'); await W(500);
	const cells = () => [...win.getRoot().querySelectorAll('.td-grid .td-it')];
	const pick = cells().filter(c => !c.__e.copies).slice(0, 4), ids = [...new Set(pick.slice(0, 3).map(c => c.__e.id))];
	fire(pick[0], 'contextmenu'); const single = labels(0);
	ok('Tudo, sem marcar: menu do item', title() === pick[0].__e.name && single.includes('Ver detalhe') && single.includes('Sempre guardar em') && single.includes('Mudar uso…'), [title(), single]);
	close();
	fire(pick[0], 'click'); fire(pick[0], 'contextmenu');
	ok('Tudo, um marcado: menu do item igual', JSON.stringify(labels(0)) === JSON.stringify(single) && title() === pick[0].__e.name, labels(0)); close();
	fire(pick[1], 'click'); fire(pick[2], 'click'); fire(pick[1], 'contextmenu');
	ok('Tudo, três marcados: título', title() === '3 marcados', title());
	ok('Tudo: opções da seleção', JSON.stringify(labels(0)) === JSON.stringify(['Tirar para a Mochila', 'Levar para a casa', 'Mandar para', 'Sempre guardar em', 'Copiar']), labels(0));
	none('Tudo');
	K.pins.clear(); K.pins.set(ids[0], 5);
	let at = window.PEDIDOS.length;
	const stores = sub('Sempre guardar em');
	ok('Tudo: depósitos no submenu', stores.length > 5 && stores.includes('Não fixar'), stores);
	const k3 = rows(1)[2]; const nome = label(k3);
	fire(k3, 'click'); await W(500);
	const pins = asked(at).filter(p => p.startsWith('fixar'));
	ok('Sempre guardar em: um pedido só, com os três', pins.length === 1 && pins[0].split(' ')[2].split(',').sort().join() === ids.map(String).sort().join(), pins);
	ok('Sempre guardar em: gravou para todos', ids.every(id => K.pins.get(id) === K.pins.get(ids[1])), [...K.pins]);
	ok('Sempre guardar em: aviso na Tudo', toast(win).startsWith(`3 itens`) && toast(win).includes(`sempre em ${nome}`), toast(win));
	ok('as marcas continuam', win.getRoot().querySelector('.td-marked').textContent === '3 marcados');
	K.pins.set(ids[0], 1);
	fire(pick[3], 'contextmenu');
	ok('Tudo, fora da seleção: menu só do item clicado', title() === pick[3].__e.name && labels(0).includes('Ver detalhe'), [title(), labels(0)]); close();
	ok('fora da seleção: as marcas ficam', win.getRoot().querySelector('.td-marked').textContent === '3 marcados');
	at = window.PEDIDOS.length;
	fire(pick[0], 'contextmenu'); fire(item('Tirar para a Mochila'), 'click'); await W(1300);
	const mv = asked(at).filter(p => p.startsWith('mover m'));
	ok('Tudo: tirar os três num pedido', mv.length === 1 && mv[0].split(',').length >= 3, mv);
	win.close?.(); if (win.__active) win.remove(); await W(100);

	// ------------------------------------------------ Mochila
	ui.append(); ui._host.style.display = ''; await W(200);   // na página de teste a Mochila nasce escondida
	const all = ui.list.map(i => ({ ...i, PlaceETCTab: 0, WearState: 0 }));
	ui.list.length = 0; ui.setItems(all); await W(400);
	const bar = (c, text) => [...c.getRoot().querySelectorAll('.kl-toggle, .kl-bar button')].find(b => b.textContent.includes(text));
	const grid = c => [...c.getRoot().querySelectorAll('.container .content .item[data-index]')].filter(n => n.style.display !== 'none');
	const bySome = c => { const seen = new Set(); return grid(c).filter(n => { const id = c.getItemByIndex(+n.dataset.index)?.ITID; return id && !seen.has(id) && seen.add(id); }); };
	bar(ui, 'Selecionar').click(); await W(60);
	let g = bySome(ui).map(n => +n.dataset.index);
	const cell = (c, index) => grid(c).find(n => +n.dataset.index === index);
	ok('Mochila: há o que marcar', g.length >= 4, g.length);
	fire(cell(ui, g[0]), 'contextmenu'); ok('Mochila, sem marcar: menu do item', labels(0).includes('Ver detalhe') && labels(0).includes('Descartar…'), labels(0)); close();
	for (const i of g.slice(0, 3)) fire(cell(ui, i), 'click');
	await W(60);
	fire(cell(ui, g[1]), 'contextmenu');
	ok('Mochila: título e opções da seleção', title() === '3 marcados' && ['Guardar na Kafra', 'Guardar em', 'Travar todos', 'Marcar todos como lixo', 'Sempre guardar em', 'Deixar na mochila', 'Regra de Auto Store…', 'Regra de Auto Sell…', 'Regra de Reciclagem…', 'Reciclar…', 'Copiar', 'Descartar…'].every(l => labels(0).includes(l)) && labels(0).length === 12, labels(0));
	none('Mochila');
	ok('Mochila: com a Kafra fechada, guardar fica esmaecido', item('Guardar na Kafra').classList.contains('off'));
	at = window.PEDIDOS.length;
	sub('Deixar na mochila'); fire(item('Sempre (nunca guardar)', 1), 'click'); await W(400);
	ok('Deixar na mochila: um pedido para todos', asked(at).filter(p => p.startsWith('fica 0')).length === 1 && K.fica.size === 3, [asked(at), [...K.fica]]);
	ok('Deixar na mochila: aviso', toast(ui) === '3 itens: sempre ficam na mochila.', toast(ui));
	fire(cell(ui, g[3]), 'contextmenu'); ok('Mochila, fora da seleção: menu do item', labels(0).includes('Ver detalhe') && title() !== '3 marcados', labels(0)); close();
	const marks = globalThis.__itemMarks, it = i => ui.getItemByIndex(i);
	fire(cell(ui, g[0]), 'contextmenu'); fire(item('Travar todos'), 'click'); await W(200);
	ok('Travar todos: só os três', g.slice(0, 3).every(i => marks.isLocked(it(i))) && !marks.isLocked(it(g[3])), g.map(i => marks.get(it(i))));
	ok('Travar todos: aviso e saem da seleção', toast(ui) === '3 itens travados.' && bar(ui, 'Mover').textContent === 'Mover visíveis', [toast(ui), bar(ui, 'Mover').textContent]);
	ui.getRoot().querySelector('.ui-wtoast-act').click(); await W(200);
	ok('Desfazer destrava os três', g.slice(0, 3).every(i => !marks.get(it(i))));
	// item que sai da mochila com o menu aberto
	for (const i of g.slice(0, 3)) fire(cell(ui, i), 'click');
	fire(cell(ui, g[0]), 'contextmenu');
	const trash = item('Marcar todos como lixo');
	ui.removeItem(g[2], it(g[2]).count || 1); fire(trash, 'click'); await W(200);
	ok('item que saiu com o menu aberto não entra na conta', toast(ui).startsWith('2 itens marcados como lixo. 1 já não estava'), toast(ui));
	ui.getRoot().querySelector('.ui-wtoast-act').click(); await W(100);
	// busca esconde um marcado
	for (const i of g.slice(0, 2)) if (!cell(ui, i).classList.contains('kl-on')) fire(cell(ui, i), 'click');
	await W(60);
	const hidden = cell(ui, g[1]);
	hidden.style.display = 'none';
	fire(cell(ui, g[0]), 'contextmenu'); ok('título conta o que está fora da tela', title() === '2 marcados · 1 fora da tela', title()); close();
	hidden.style.display = '';

	// ------------------------------------------------ Kafra
	const st = Storage.getUI?.() || Storage;
	st.prepare?.(); st.append(); await W(300);
	const key = `k${st.stCurrentPage?.() || 1}`;
	st.setItems(P[key].slice(0, 60).map((r, i) => { const x = { ...toClient(r, i), index: i + 1 }, m = globalThis.__itemMeta.get(x.ITID); x.type = TYPE[m?.type] ?? 3; return x; })); await W(500);
	const sent = [], send = Network.sendPacket;
	Network.sendPacket = p => { sent.push(p); };
	fire(cell(ui, g[0]), 'contextmenu'); ok('Mochila com a Kafra aberta: guardar aceso', !item('Guardar na Kafra').classList.contains('off'), item('Guardar na Kafra')?.title);
	fire(item('Guardar na Kafra'), 'click'); await W(200);
	ok('Mochila: guardar os marcados num lote', sent.length === 1 && sent[0].itemList?.length === 2 + 2 * 2, sent.map(p => p.itemList));
	KafraLote.serverEvent('ok|{"n":2,"q":2,"para":1,"undo":1}'); await W(200);
	bar(st, 'Selecionar').click(); await W(60);
	const s = bySome(st).map(n => +n.dataset.index);
	ok('Kafra: há o que marcar', s.length >= 3, s.length);
	for (const i of s.slice(0, 3)) fire(cell(st, i), 'click');
	fire(cell(st, s[0]), 'contextmenu');
	ok('Kafra: título e opções da seleção', title() === '3 marcados' && JSON.stringify(labels(0)) === JSON.stringify(['Retirar para a Mochila', 'Mover para a página', 'Sempre guardar em', 'Deixar na mochila', 'Regra de Auto Store…', 'Regra de Auto Sell…', 'Copiar']), [title(), labels(0)]);
	none('Kafra');
	at = window.PEDIDOS.length;
	fire(item('Retirar para a Mochila'), 'click'); await W(100);
	const take = asked(at).filter(p => p.startsWith('mover m'));
	ok('Kafra: retirar num pedido, com a posição certa', take.length === 1 && s.slice(0, 3).every(i => take[0].includes(`${key}:s${i - 1}.`)), take);
	Network.sendPacket = send;
	await W(400);
	return out.join('\n');
}
