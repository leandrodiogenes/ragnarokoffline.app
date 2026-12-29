// Teste da página: abra http://127.0.0.1:9006/ e rode `await import('/teste.js').then(m => m.default())`.
// Usa os itens reais do dados.js; nada sai da página.
export default async function () {
	const { win, Tudo, ui, KafraLote, P } = window.H, r = win.getRoot(), $ = s => r.querySelector(s), $$ = s => [...r.querySelectorAll(s)];
	const W = ms => new Promise(ok => setTimeout(ok, ms)), out = [];
	const ok = (name, v, info = '') => out.push(`${v ? 'OK  ' : 'ERRO'} ${name}${v ? '' : ` ${JSON.stringify(info)}`}`);
	const tab = async k => { $(`[data-tab="${k}"]`).click(); await W(60); }, on = () => $('.td-tabs .on').dataset.tab, me = `m${Tudo.me}`;
	const pref = () => JSON.parse(localStorage.getItem('TudoWindow'));
	const fire = (el, type) => el.dispatchEvent(new MouseEvent(type, { bubbles: true, composed: true, cancelable: true }));
	const box = s => { const b = $(s).getBoundingClientRect(); return [b.x, b.y, b.width, b.height].map(Math.round).join(); };
	const boxes = () => ['.td-bag', '.td-rail', '.td-tabs', '.td-who', '.td-secs', '.td-grid', '.td-acts', '.td-foot'].map(box).join(' ');
	const total = () => Number($('.td-count').textContent.split(' ')[0].replaceAll('.', ''));
	win.openAt('*'); await W(500);
	if (pref()?.join) { $('.td-join').click(); await W(60); }
	const at0 = boxes();

	// Todos fica em Todos, e cada visão lembra a aba dela
	await tab('*');
	$('[data-mode="tipo"]').click(); ok('Todos: de Uso para Tipo continua em Todos', on() === '*', on());
	$('[data-mode="uso"]').click(); ok('Todos: de Tipo para Uso continua em Todos', on() === '*', on());
	await tab('eq');
	$('[data-mode="tipo"]').click(); $('[data-mode="uso"]').click(); ok('Uso lembra a aba em que estava', on() === 'eq', on());

	// respiro
	const g1 = $('.td-grid .ui-vgroup').getBoundingClientRect(), c1 = $('.td-grid .td-it').getBoundingClientRect();
	ok('respiro depois do título', c1.top - g1.bottom >= 5, c1.top - g1.bottom);

	// slot de 48 em tudo, sem nada por cima do ícone
	const sizes = new Set($$('.td-grid .td-it, .td-bag-grid .td-it').map(c => `${c.offsetWidth}x${c.offsetHeight}`));
	ok('todo slot tem 48x48', [...sizes].join() === '48x48', [...sizes]);
	const hits = (a, b) => b.right > a.left + 1 && b.left < a.right - 1 && b.bottom > a.top + 1 && b.top < a.bottom - 1;
	const over = $$('.td-grid .td-it').filter(c => {
		const icon = c.querySelector('img').getBoundingClientRect();
		return [...c.querySelectorAll('.it-lv, .it-x, .it-n, .it-side, .ib-ref, .ib-aff, .it-cr')].some(m => hits(icon, m.getBoundingClientRect()));
	});
	ok('nada por cima do ícone', !over.length, over.map(c => c.dataset.key).slice(0, 5));

	// refinado é sempre protegido: canto laranja + refino + nível (#1635: apareciam colados, "+10200")
	const badges = globalThis.__itemBadges;
	badges.addFlag('teste', { color: '#ff8a1f', rank: 1, test: i => i.RefiningLevel > 0 });
	const at = (c, q) => c.querySelector(`:scope > ${q}`)?.getBoundingClientRect(), full = $$('.td-grid .td-it').filter(c => at(c, '.ib-ref') && at(c, '.it-lv') && at(c, '.ib-flag'));
	const gaps = full.map(c => at(c, '.it-lv').left - at(c, '.ib-ref').right);
	ok('refino e nível com respiro, mesmo com o canto laranja', full.length > 0 && Math.min(...gaps) >= 4, [full.length, Math.min(...gaps)]);
	const low = $$('.td-grid .td-it').filter(c => at(c, '.ib-aff') && at(c, '.it-x') && at(c, '.ib-aff').right > at(c, '.it-x').left);
	ok('bolinhas e ×N não se encostam', !low.length, low.length);
	badges.removeFlag('teste');

	// juntar cópias
	const src = [...Tudo.places.values()].filter(p => p.kind === 'k').sort((a, b) => b.used - a.used)[0].key;
	win.openAt(src); await W(300); await tab('eq');
	const n0 = total(), pieces = es => es.reduce((n, e) => n + e.at.get(src).n, 0), cells = () => $$('.td-grid .td-it');
	if (!pref().join) $('.td-join').click();
	await W(80);
	const n1 = total();
	ok('juntar diminui a grade', n1 < n0, [n0, n1]);
	const cell = cells().find(c => c.__e.copies?.length > 2), f = cell.__e;
	ok('o ×N é a soma das peças', cell.querySelector('.it-x').textContent === `×${pieces(f.copies)}`, [cell.querySelector('.it-x').textContent, pieces(f.copies)]);
	ok('quadrinho junto sem bolinhas de afixo', !cell.querySelector('.ib-aff'));
	const reqs = window.PEDIDOS.length, bag0 = ui.list.length, there = P[src].length, tiles = () => $$('.td-pickgrid .td-it');
	fire(cell, 'dblclick'); await W(80);
	ok('pergunta qual', !$('.td-pickbox').hidden);
	ok('na escolha, um quadrinho por peça', $('.td-pick-n').textContent === `0 de ${pieces(f.copies).toLocaleString('pt-BR')} cópias`, [$('.td-pick-n').textContent, pieces(f.copies)]);
	const high = $('.td-pickbox .box').getBoundingClientRect().height;
	ok('Mover desligado sem escolha', $('.td-pick-ok').disabled);
	fire(tiles()[1], 'click');
	ok('marcou uma', $('.td-pick-n').textContent.startsWith('1 de') && !$('.td-pick-ok').disabled, $('.td-pick-n').textContent);
	ok('a janelinha não muda de tamanho', $('.td-pickbox .box').getBoundingClientRect().height === high);
	const chosen = tiles()[1].__t;
	$('.td-pick-ok').click(); await W(1300);
	ok('moveu só a escolhida', ui.list.length === bag0 + 1 && P[src].length === there - 1 && !P[src].some(l => l[0] === chosen.row.key), [ui.list.length - bag0, there - P[src].length]);
	ok('um pedido de mover', window.PEDIDOS.slice(reqs).filter(p => p.startsWith('mover')).length === 1);
	fire(cells().find(c => c.__e.copies), 'dblclick'); await W(60);
	win.onKeyDown({ key: 'Escape' });
	ok('Esc fecha a escolha e não a janela', $('.td-pickbox').hidden && win.__active);
	ok('a escolha de visão fica guardada', pref().join === true);
	$('.td-join').click(); await W(60);

	// Ctrl+clique da Mochila
	win.openAt('k3'); await W(300);
	const some = ui.list.filter(i => !i.PlaceETCTab && !i.WearState).slice(0, 3), len = ui.list.length;
	ok('a janela aceita o item da Mochila', some.every(i => win.receiveInventoryItemStack(i) === true));
	await W(1500);
	ok('três Ctrl+cliques seguidos vão para o depósito aberto', ui.list.length === len - 3 && window.PEDIDOS.some(p => p.startsWith('mover k3')), len - ui.list.length);

	// guardado por fora: a Mochila perde os itens e o servidor avisa pelo lote
	win.openAt(me); await W(300);
	const mineNow = () => Tudo.entries.reduce((n, e) => n + (e.at.get(me)?.rows.filter(x => !(x.marks & 4)).length || 0), 0);
	ui.list.slice(0, 3).forEach(i => window.H.gone(i.index, i.count || 1));
	KafraLote.serverEvent('ok|{"n":3,"q":3,"para":3,"undo":1}'); await W(700);
	ok('guardado por fora some da janela', mineNow() === ui.list.length, [mineNow(), ui.list.length]);

	// parado: confere sem redesenhar
	let draws = 0;
	const stop = Tudo.onChange(() => { draws++; }), p0 = window.PEDIDOS.length;
	await W(5600);
	ok('parado: confere e não redesenha', draws === 0 && window.PEDIDOS.length > p0 && window.PEDIDOS.length - p0 <= 2, [draws, window.PEDIDOS.slice(p0)]);
	const other = Object.keys(P).find(k => k[0] === 'm' && k !== me && P[k].length > 3);
	P[other].pop(); window.H.bump(other); await W(5600);
	ok('mudança que ninguém avisou aparece em até 5 s', Tudo.places.get(other).rows.length === P[other].length && draws === 1, draws);

	// bot caçando: 40 mudanças em 4 s
	draws = 0;
	const it = ui.list.find(i => i.count > 1);
	for (let i = 0; i < 40; i++) { ui.updateItem(it.index, it.count + 1); await W(100); }
	ok('caçando: poucos desenhos', draws >= 1 && draws <= 3, draws);
	stop();
	win.openAt('*'); await W(300);
	ok('nada saiu do lugar', boxes() === at0, [at0, boxes()]);
	return out.join('\n');
}
