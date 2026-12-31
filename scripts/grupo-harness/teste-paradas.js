// Quando a missão para (#1819). Na página de teste, com o localStorage limpo e a página recarregada: await (await import('/teste-paradas.js')).default('gl_knt01') -> lista de OK/FALHA (o mapa precisa ter drops).
const zz = ms => new Promise(r => setTimeout(r, ms));
export default async function teste(mapa) {
	const R = [], ok = (n, c) => R.push(`${c ? 'OK' : 'FALHA'} ${n}`), S = H.S.srv, G = () => document.getElementById('GameConfirmHost')?.shadowRoot;
	const cl = el => el.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, clientX: 300, clientY: 300 }));
	const liga = (root, k) => root.querySelector(`[data-g-liga="${k}"]`).click();
	const poe = (root, k, v) => { const i = root.querySelector(`[data-g-campo="${k}"]`); i.value = v; i.dispatchEvent(new Event('change', { bubbles: true })); };
	const camada = () => __escapeLayers.find(l => l.isOpen()), tam = b => { const r = b.getBoundingClientRect(); return `${r.x},${r.y},${r.width},${r.height}`; };
	const visita = () => { S.mora = [150013, 150014]; S.la = [150013]; S.me = 150013; S.sair = `ok|1|12000|${mapa}`; H.barra.serverEvent('mudou'); return zz(400); };
	const q = s => G()?.querySelector(s);

	// ------------------------------------------------ pergunta ao sair
	await visita();
	LOG.length = 0;
	H.barra.trocarPara(150001, 'Dearlord');
	await zz(900);
	ok('abre com as três desligadas', [...G().querySelectorAll('[data-g-liga]')].every(x => !x.checked) && [...G().querySelectorAll('.ui-num input')].every(x => x.disabled));
	const antes = tam(q('.box'));
	liga(G(), 'seg'); poe(G(), 'seg', '90'); cl(q('[data-g-num="seg"][data-d="1"]'));
	ok('digitar 90 e + dá 100', q('[data-g-campo="seg"]').value === '100');
	poe(G(), 'seg', '99999999'); ok('o tempo tem teto', q('[data-g-campo="seg"]').value === '14400'); poe(G(), 'seg', '100');
	liga(G(), 'item'); cl(q('.ui-btn.pri')); await zz(50);
	ok('sem escolher o item, recusa e fica aberta', !!G() && q('.nota').classList.contains('ruim') && !LOG.some(x => x.includes('trocar')));
	ok('o motivo não muda nada de lugar', tam(q('.box')) === antes);
	cl(q('[data-g="item"]')); await zz(100);
	const it = MENU.filter(x => x.item);
	ok(`drops do mapa no menu (${it.length})`, it.length > 0);
	ok('com o menu aberto, o Esc é do menu', !camada());
	__popupMenu.close(); it[0].action(); await zz(50);
	ok('item escolhido: ícone, sem o motivo, sem mover nada', !!q('.mi-item .islot') && !q('.nota').classList.contains('ruim') && tam(q('.box')) === antes);
	cl(q('[data-g="item"]')); await zz(50); __popupMenu.close(); MENU.at(-1).action(); await zz(50);
	const id = q('input[type=number]');
	ok('pelo ID abre por cima da pergunta', !!id);
	id.value = '99999999'; id.closest('.box').querySelector('.pri').click();
	ok('ID errado avisa ali mesmo', id.isConnected && id.closest('.box').querySelector('.nota').classList.contains('ruim'));
	camada()?.close();
	ok('Esc fecha só o pedido do ID', !id.isConnected && !!G());
	cl(q('.ui-btn.pri')); await zz(700);
	ok('a troca leva as paradas', LOG.includes(`grupoui trocar 150001 missao 6000;-1;${it[0].item};100`) && !G());

	await visita();
	LOG.length = 0;
	H.barra.trocarPara(150001, 'Dearlord'); await zz(500);
	ok('lembra o tempo da última vez, e o item não', q('[data-g-liga="seg"]').checked && q('[data-g-campo="seg"]').value === '100' && !q('[data-g-liga="item"]').checked);
	cl([...G().querySelectorAll('.acts button')][1]); await zz(700);
	ok('Voltar para o lounge troca sem missão', LOG.includes('grupoui trocar 150001'));
	await visita();
	LOG.length = 0;
	H.barra.trocarPara(150001, 'Dearlord'); await zz(500);
	camada().close(); await zz(300);
	ok('Esc desiste da troca', !G() && !LOG.some(x => x.includes('trocar')));
	S.o.para = 0; H.barra.serverEvent('mudou'); await zz(400);
	H.barra.trocarPara(150001, 'Dearlord'); await zz(500);
	const velho = !q('.mp'); cl(q('.ui-btn.pri')); await zz(700);
	ok('servidor antigo: sem as opções e com o pedido antigo', velho && LOG.includes('grupoui trocar 150001 missao'));
	S.o.para = 1; H.barra.serverEvent('mudou'); await zz(400);

	// ------------------------------------------------ mudar com a missão em andamento
	const W = H.win.getRoot(), w = s => W.querySelector(s), tela = '[data-tela-de="m"] ';
	H.win.mandarCacar({ quem: [150010], mapa }); await zz(500);
	ok('formulário com as mesmas três linhas', W.querySelectorAll(`${tela}[data-g-liga]`).length === 3);
	liga(w(tela), 'item'); await zz(50); cl(w(`${tela}[data-g="item"]`)); await zz(50); __popupMenu.close(); MENU.find(x => x.item).action(); await zz(50);
	ok('formulário: item escolhido', !w(`${tela}[data-g="mandar"]`).disabled);
	liga(w(tela), 'item'); poe(w(tela), 'seg', '150'); cl(w(`${tela}[data-g-num="seg"][data-d="-1"]`));
	LOG.length = 0;
	cl(w(`${tela}[data-g="mandar"]`)); await zz(700);
	ok('formulário manda a especificação', LOG.some(x => x.startsWith(`grupoui missao nova 150010:0 0;${mapa};2;0;8400;5;0;0`)));
	const abre = async () => { cl(w('[data-g="ms-para"]')); await zz(200); return w('.mp')?.closest('.ui-dialog'); };
	let d = await abre();
	ok('abre com as paradas de agora', d.querySelector('[data-g-campo="seg"]').value === '140' && d.querySelector('[data-g-liga="qd"]').checked && !d.querySelector('[data-g-liga="item"]').checked);
	const tamD = tam(d.querySelector('.box'));
	liga(d, 'item'); cl(d.querySelector('[data-g="item"]')); await zz(50);
	ok('o menu mostra o que a equipe já juntou', MENU.some(x => /^já tem/.test(x.note || '')));
	__popupMenu.close(); liga(d, 'item');
	poe(d, 'seg', '10'); cl(d.querySelector('.ui-btn.pri')); await zz(300);
	ok('limite que já passou: fica aberta com o motivo, sem mover nada', d.isConnected && d.querySelector('.nota').classList.contains('ruim') && tam(d.querySelector('.box')) === tamD);
	poe(d, 'seg', '200'); liga(d, 'qd'); LOG.length = 0; cl(d.querySelector('.ui-btn.pri')); await zz(700);
	ok('muda e fecha', !d.isConnected && LOG.some(x => /^grupoui missao para \d+ 12000;-1;0;0$/.test(x)));
	ok('o rodapé mostra o limite novo', /3 h 20/.test(w('.mi-pe .t').textContent) && !/queda/.test(w('.mi-pe .t').textContent));
	cl(w('[data-g="ms-fim"]')); await zz(100); cl([...W.querySelectorAll('.ui-dialog .pri')].at(-1)); await zz(700);
	ok('terminada não tem o botão', !w('[data-g="ms-para"]'));

	// ------------------------------------------------ #1821: uma vaga só
	S.o.max = 1; H.barra.serverEvent('mudou'); await zz(400);
	H.win.mandarCacar({ quem: [150010], mapa }); await zz(500);
	const pes = c => w(`${tela}.mi-quem [data-g-quem="${c}"]`), alturas = () => [...W.querySelectorAll('.mi-p')].map(x => tam(x)).join(' ');
	const h0 = alturas();
	ok('uma vaga: o outro diz com quem troca', /trocar com TiffaCura/.test(pes(150008)?.textContent));
	cl(pes(150008)); await zz(100);
	ok('clicar troca quem vai, sem mover nada', pes(150008).classList.contains('on') && !pes(150010).classList.contains('on') && alturas() === h0);
	cl(w(`${tela}[data-g="mandar"]`)); await zz(700);
	cl(w('[data-g="nova"]')); await zz(200);
	ok('lotado diz que já são 1 em missão', !w(`${tela}[data-g-quem]`) && /já são 1 em missão/.test(w('.mi-quem').textContent));
	S.o.max = 4; H.barra.serverEvent('mudou');
	return R;
}
