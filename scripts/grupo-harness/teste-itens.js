// Itens da missão em grade (#1848). Na página de teste, com o localStorage limpo e a página recarregada:
//   await (await import('/teste-itens.js')).default()   -> lista de OK/FALHA.   preparar() só deixa a tela pronta, com 90 itens.
const zz = ms => new Promise(r => setTimeout(r, ms)), w = s => H.w(s), ww = s => [...H.win.getRoot().querySelectorAll(s)];
// loot de verdade do print do usuário (equipamentos, drops, caixas) e um pouco de cada aba
const LOOT = [[2256, 352], [2217, 293], [985, 33], [932, 28], [1097, 9], [4133, 1], [4016, 2], [507, 60], [518, 9], [603, 4], [617, 1], [1764, 1500], [1158, 3], [1421, 1], [2303, 7], [2108, 7], [702, 12], [714, 1], [716, 40], [12014, 3]];
export async function preparar({ tipo = 0, mais = 70, spec } = {}) {
	const S = H.S.srv, base = [720, 721, 722, 724, 728, 731, 732, 740, 1119, 1264, 1284, 1290, 1311, 1375, 2109, 2121, 2148, 2161, 2162, 2206, 2266, 2282, 4124, 4136, 4140, 4141, 4147, 4167, 508, 509, 510, 511, 514, 520, 522, 568, 576, 587, 601, 605, 604, 616, 630, 637, 644];
	S.loot = [...LOOT, ...base.slice(0, mais).map((id, i) => [id, 1 + (i * 7) % 90])];
	S.itens = () => S.loot.map(x => [...x]);
	H.win.abrir();
	await zz(200);
	ww('[data-tela]').find(b => b.dataset.tela === 'm')?.click();
	await zz(100);
	await H.S.servidor('grupoui', `missao nova 150010:0 ${spec || (tipo ? '1;20381;2;0;0;-1;0;0' : '0;moc_fild20;2;0;0;-1;0;0')}`);
	await zz(300);
	ww('.mi-c')[0].click();
	await zz(500);
}
export default async function teste() {
	const R = [], ok = (t, c) => R.push(`${c ? 'OK' : 'FALHA'} ${t}`);
	const caixa = s => { const r = w(s).getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round).join(); };
	const fixos = () => ['.ui-igrade > .ui-tabs', '.ui-igrade .ui-search', '.igrid-sort', '.igrid-group', '.igrid-filter', '.ui-igrade-n', '.ui-igrade-box', '.md-lado', '.mi-pe'].map(caixa).join('|') + ww('.ui-igrade [data-aba]').map(b => Math.round(b.getBoundingClientRect().x)).join();
	const ids = () => ww('.ui-igrade-g > .itile').map(x => +x.dataset.igKey), n = () => w('.ui-igrade-n').textContent;
	const aba = k => w(`[data-aba="${k}"]`).click(), escolhe = (s, v) => { const e = w(s); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); };
	const busca = t => { const i = w('.ui-igrade .ui-search input'); i.value = t; i.dispatchEvent(new Event('input', { bubbles: true })); };
	const S = H.S.srv, ler = async () => { H.barra.serverEvent('mudou'); await zz(2700); H.barra.serverEvent('mudou'); await zz(500); };
	await preparar();
	const total = S.loot.length, antes = fixos();
	ok(`todos os itens na grade (${ids().length} de ${total})`, ids().length === total && n() === `${total} itens`);
	ok('a ordem é por quantidade', ids()[0] === 1764 && ids()[1] === 2256);
	ok('equipamento mostra ×352', w('[data-ig-key="2256"] .it-x')?.textContent === '×352' && !w('[data-ig-key="2256"] .it-n'));
	ok('material mostra a quantidade', w('[data-ig-key="985"] .it-n')?.textContent === '33' && !w('[data-ig-key="985"] .it-x'));
	ok('as abas cabem sem cortar', (b => b.scrollWidth <= b.clientWidth + 1)(w('.ui-igrade > .ui-tabs')));
	ok('a barra cabe sem cortar', (b => b.scrollWidth <= b.clientWidth + 1)(w('.ui-igrade-bar')));

	let soma = 0;
	for (const b of ww('.ui-igrade [data-aba]').slice(1)) { b.click(); soma += ids().length; if (fixos() !== antes) ok(`aba ${b.textContent} não muda nada de lugar`, false); }
	ok(`as abas somam o total (${soma})`, soma === total);
	aba('card'); ok('Cartas só tem cartas', ids().length > 0 && ids().every(i => i >= 4000 && i < 5000));
	aba('costume'); ok('aba vazia avisa', !!w('.ui-igrade .igrid-empty') && w('[data-aba="costume"]').classList.contains('on') && fixos() === antes);
	aba('all');
	busca('zzz'); ok('busca sem resultado avisa, sem mover nada', !!w('.ui-igrade .igrid-empty') && fixos() === antes); busca('');
	escolhe('.igrid-sort', 'name'); ok('ordenar por nome', (v => v.join() === [...v].sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true })).join())(ids().map(H.nome)) && ids().length === total && fixos() === antes);
	escolhe('.igrid-sort', 'level'); ok('ordenar por nível', fixos() === antes);
	escolhe('.igrid-sort', 'type'); ok('ordenar por tipo junta os iguais', (v => v.filter((t, i) => i && t !== v[i - 1]).length < 12)(ids().map(i => __itemMeta.get(i).type)));
	escolhe('.igrid-sort', 'default');
	escolhe('.igrid-group', 'level'); ok('agrupar por nível: seções, sem mover a barra', ww('.igrid-gh').length > 1 && fixos() === antes);
	escolhe('.igrid-group', 'none');
	w('.igrid-filter').click();
	ok('Filtros abre dentro da janela, sem afixos', !!w('.mi-r > .igrid-over') && !w('.igrid-afflist') && fixos() === antes);
	w('.igrid-over .igrid-x').click();

	// a lista muda sozinha
	const slot = w('[data-ig-key="985"]');
	S.loot.find(x => x[0] === 985)[1] = 34; await ler();
	ok('quantidade nova no mesmo slot', w('[data-ig-key="985"]') === slot && slot.querySelector('.it-n').textContent === '34');
	w('.ui-igrade .ui-search input').focus();
	S.loot.push([12246, 5]); await ler();
	ok('item novo entra sozinho', ids().includes(12246) && fixos() === antes);
	ok('a busca não perde o foco', H.win.getRoot().activeElement === w('.ui-igrade .ui-search input'));
	w('.ui-igrade-box').scrollTop = 60; S.loot.push([12128, 2]); await ler();
	ok('a rolagem fica onde estava', w('.ui-igrade-box').scrollTop === 60 || w('.ui-igrade-box').scrollHeight <= w('.ui-igrade-box').clientHeight + 60);

	// meta e missão de MVP
	await preparar({ spec: '0;moc_fild20;2;0;0;-1;985;100' });
	ok('a meta tem barra e está no título', !!w('[data-ig-key="985"] .it-goal') && /34 de 100/.test(w('.md-itens .mi-h').textContent));
	await preparar({ tipo: 1 });
	ok('missão de MVP: os que caíram ao lado, itens com abas', ww('.md-lado .ui-panel').length === 2 && ids().length === total);
	w('.igrid-filter').click(); w('[data-g="nova"]').click(); await zz(100);
	ok('Nova missão mostra o formulário e fecha os Filtros', !w('.mi-form').hidden && w('.mi-det').hidden && !w('.igrid-over'));
	ww('.mi-c')[0].click(); await zz(100);
	ok('voltar à missão mostra a grade', w('.mi-form').hidden && ids().length === total);
	return R;
}
