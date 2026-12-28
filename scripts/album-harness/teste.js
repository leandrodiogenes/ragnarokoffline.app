// Roteiro da aba Combos na janela.html (colar no console, ou fetch + eval). Devolve [[nome, passou, detalhe]].
globalThis.testeCombos = async () => {
	const R = Album.getRoot(), $ = s => R.querySelector(s), $$ = s => [...R.querySelectorAll(s)], W = ms => new Promise(r => setTimeout(r, ms)), out = [], ck = (n, ok, x = '') => out.push([n, !!ok, ok ? '' : x]);
	const card = n => $$('.al-kcard').find(c => c.querySelector('.al-khead b').textContent === n), state = n => card(n)?.querySelector('.al-kstate').textContent, main = n => card(n).querySelector('.al-kacts .main');
	const pos = () => [$('.al-kscroll').getBoundingClientRect().top, ...$$('.al-kcard').map(c => [c.offsetLeft, c.offsetTop, c.offsetWidth, c.offsetHeight].join())].join('|');
	const slots = () => $$('.al-slot > span').map(s => s.textContent), key = k => dispatchEvent(new KeyboardEvent('keydown', { key: k, cancelable: true })), prefs = () => JSON.parse(localStorage['h.AlbumWindow'] || '{}');
	const pick = async (sel, v) => { $(sel).value = v; $(sel).dispatchEvent(new Event('change')); await W(30); };
	$('.al-kviews [data-view=grid]').click(); await W(50);
	const all = sim.active.size, node = card('Campos de Prontera'), other = card('Torre do Relógio'), p0 = pos();
	ck('começa com 77 cards e 4 vagas', $$('.al-kcard').length === 77 && $$('.al-slot').length === 4 && all === 4);
	// cheio: Ativar pede quem sai, sem mandar pedido
	const n0 = sim.pedidos.length;
	main('Campos de Prontera').click(); await W(30);
	ck('cheio: escolhe nas vagas, sem pedido ao servidor', sim.pedidos.length === n0 && $('.al-slots').classList.contains('troca') && $$('.al-slot button')[0].textContent === 'Trocar' && main('Campos de Prontera').textContent === 'Cancelar');
	ck('modo de troca não move nada', pos() === p0);
	key('Escape'); await W(30);
	ck('Esc desiste da troca e não fecha a janela', Album.__active && !$('.al-slots').classList.contains('troca'));
	main('Campos de Prontera').click(); await W(30); $$('.al-slot button')[0].click(); await W(250);
	ck('troca: um sai e o outro entra', state('Campos de Prontera') === 'Ativo' && state('Glast Heim') === 'Pronto' && sim.active.size === 4, [...sim.active]);
	const sec = n => card(n)?.closest('.al-sec').classList[1], barra = () => $('.al-kscroll').getBoundingClientRect().top, b0 = barra();
	ck('o ativado vai para Ativos e o tirado para Prontos', sec('Campos de Prontera') === 'on' && sec('Glast Heim') === 'ready');
	ck('só o card que mudou é refeito', card('Torre do Relógio') === other && card('Campos de Prontera') !== node);
	// falha no meio: o que saiu volta
	sim.falha = 1; const before = [...sim.active].sort().join();
	main('Abadia').click(); await W(30); $$('.al-slot button')[1].click(); await W(300);
	ck('falha no meio da troca: quem saiu volta', [...sim.active].sort().join() === before && slots().length === 4 && !slots().includes('Vaga livre'), slots());
	$$('.al-slot button')[0].click(); await W(250);
	ck('Tirar deixa a vaga livre no lugar', slots().filter(s => s === 'Vaga livre').length === 1 && barra() === b0 && $('.al-sec.on em').textContent === '3 de 4');
	main('Glast Heim').click(); await W(250);
	ck('com vaga, Ativar vale direto', state('Glast Heim') === 'Ativo' && sec('Glast Heim') === 'on');
	ck('seções na ordem: ativos, favoritos, prontos, faltam', $$('.al-sec').map(s => s.classList[1]).join() === 'on,fav,ready,miss' && $$('.al-kcard').length === 77);
	// busca, filtros, ordem
	const q = $('.al-ctool input'); q.focus(); q.value = 'baphomet'; q.dispatchEvent(new Event('input')); await W(30);
	const few = $$('.al-kcard').length, chip = $('.al-cchips [data-tipo=""] em').textContent;
	ck('busca filtra os cards e os números', few > 0 && few < 77 && +chip === few, [few, chip]);
	q.value = ''; q.dispatchEvent(new Event('input')); await W(30);
	const top0 = $('.al-kscroll').getBoundingClientRect().top;
	$('.al-cchips [data-tipo=caca]').click(); await W(30);
	ck('filtro por assunto', $$('.al-kcard').length === +$('.al-cchips [data-tipo=caca] em').textContent && $('.al-kscroll').getBoundingClientRect().top === top0);
	await pick('.al-kshow', 'done'); ck('assunto e situação juntos', $$('.al-kcard').every(c => !c.querySelector('.al-kstate').textContent.startsWith('Falta')));
	$$('.al-slot > span')[1].click(); await W(50); ck('vaga de um card que já está na lista: os filtros ficam', $('.al-kshow').value === 'done');
	await pick('.al-kshow', 'none'); $$('.al-slot > span')[1].click(); await W(50);
	ck('clicar numa vaga leva até o card, tirando os filtros', $('.al-kcard.found')?.querySelector('b').textContent === slots()[1] && $$('.al-kcard').length === 77);
	await pick('.al-ksort', 'name'); const names = $$('.al-khead b').map(b => b.textContent);
	ck('ordem por nome dentro de cada seção', names.length === 77 && $$('.al-sec').every(s => { const n = [...s.querySelectorAll('.al-khead b')].map(b => b.textContent); return n.join() === [...n].sort((a, b) => a.localeCompare(b)).join(); })); await pick('.al-ksort', 'close');
	// rolagem continua depois de uma ação
	$('.al-kscroll').scrollTop = 2600; await W(50);
	const olho = $$('.al-sec.miss .al-kcard').find(c => c.getBoundingClientRect().top > barra() + 60), y0 = olho.getBoundingClientRect().top, favorito = olho.querySelector('.al-khead b').textContent;
	$$('.al-slot button')[3].click(); await W(250);
	ck('tirar um ativo com a lista rolada não move o que está na tela', Math.abs(olho.getBoundingClientRect().top - y0) < 1.5, [y0, olho.getBoundingClientRect().top]);
	// favoritos
	const estrela = n => card(n).querySelector('.al-fav');
	estrela(favorito).click(); await W(50);
	ck('a estrela leva para Favoritos e fica salva', sec(favorito) === 'fav' && prefs().comboFavs.length === 1);
	estrela('Glast Heim').click(); await W(50);
	ck('favorito ativo continua em Ativos', sec('Glast Heim') === 'on' && estrela('Glast Heim').textContent === '★');
	$('.al-favchip').click(); await W(50);
	ck('filtro: só os favoritos', $$('.al-kcard').length === 2 && $('.al-favchip em').textContent === '2');
	$('.al-favchip').click(); estrela('Glast Heim').click(); await W(30); estrela(favorito).click(); await W(50);
	ck('tirar a estrela devolve à seção de antes', sec(favorito) === 'miss' && !prefs().comboFavs.length);
	$('.al-favchip').click(); await W(30); ck('sem favoritos, a lista explica', /estrela/.test($('.al-empty').textContent)); $('.al-favchip').click(); await W(30);
	$('.al-sec.ready h4').click(); await W(50); ck('recolher uma seção fica salvo', $('.al-sec.ready .al-kcards').offsetHeight === 0 && prefs().comboClosed.join() === 'ready');
	$('.al-sec.ready h4').click(); await W(50);
	// um a um
	$('.al-kscroll').scrollTop = 0; $$('.al-khead b')[0].click(); await W(50); const n1 = $('.al-um-head b').textContent; key('ArrowRight'); await W(30); const n2 = $('.al-um-head b').textContent; key('ArrowLeft'); key('ArrowLeft'); await W(30);
	ck('um a um: setas andam e dão a volta', n1 !== n2 && $('.al-um-head .n').textContent === '77 de 77', $('.al-um-head .n').textContent);
	const big = $('.al-um .al-mini .al-art').getBoundingClientRect(); key('Escape'); await W(50);
	ck('um a um: Esc volta aos cards e a janela fica aberta', Album.__active && !$('.al-wide').classList.contains('um') && $('.al-kcard.found') && big.width === 132);
	// formatos, larguras e a escolha salva
	const card0 = $('.al-mini .al-art').getBoundingClientRect(); ck('carta com o tamanho de sempre (66 x 92)', card0.width === 66 && card0.height === 92);
	// o ResizeObserver só roda quando a página desenha: em segundo plano são poucos quadros por segundo
	const quadro = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 0))));
	const host = $('#AlbumWindow'), cols = {}, wide = {}, tortas = [];
	/** Partes de cada fileira que não estão na mesma altura. */
	const conferir = onde => { for (const s of $$('.al-sec')) { const rows = new Map(); for (const x of s.querySelectorAll('.al-kcard')) { const t = Math.round(x.getBoundingClientRect().top); rows.set(t, [...(rows.get(t) || []), x]); }
		for (const r of rows.values()) for (const part of ['', '.al-kbonus', '.al-kline', '.al-row', '.al-kacts']) { const y = r.map(x => (part ? x.querySelector(part).getBoundingClientRect().top : x.getBoundingClientRect().bottom)); if (Math.max(...y) - Math.min(...y) > 1) tortas.push(onde + part); } } };
	for (const v of ['grid', 'cols']) {
		$(`.al-kviews [data-view=${v}]`).click();
		for (const w of [900, 1240, 1700, 2600, 5000]) { host.style.width = `${w}px`; await quadro(); const c = $$('.al-kcard'); cols[`${v}${w}`] = new Set($$('.al-sec.miss .al-kcard').map(x => x.getBoundingClientRect().left)).size; conferir(v + w); wide[`${v}${w}`] = c.filter(x => x.scrollWidth > x.clientWidth + 1 || x.getBoundingClientRect().right > $('.al-kcards').getBoundingClientRect().right + 1).length; if (c.length !== 77) wide.perdeu = c.length; }
	}
	ck('colunas acompanham a largura nos dois formatos', cols.grid900 === 2 && cols.grid1240 === 3 && cols.grid2600 === 8 && cols.cols900 === 2 && cols.cols1240 === 3 && cols.cols2600 === 8 && cols.cols5000 > 12, JSON.stringify(cols));
	ck('toda fileira alinhada: bônus, nível, cartas, botões e fim do card', !tortas.length, tortas.slice(0, 6).join(' / '));
	ck('nenhum card vaza nem some', Object.values(wide).every(n => !n), JSON.stringify(wide));
	host.style.width = '1240px'; await quadro(); ck('formato escolhido fica salvo', prefs().comboView === 'cols', prefs().comboView);
	Album.close(); Album.open(); await W(300); ck('reabrir mantém o formato', $('.al-kviews .on').dataset.view === 'cols' && !$('.al-sec.miss .al-kcards').classList.contains('two') && $$('.al-kcard').length === 77);
	// carta na mochila: o Depositar entra no lugar do texto das cópias
	const pb = pos(), falta = sim.combos.find(k => k.cards.some(c => !sim.have[c])), qual = falta.cards.find(c => !sim.have[c]);
	sim.bag[qual] = 1; $('.al-refresh').click(); await W(300);
	ck('carta na mochila mostra Depositar sem mover nada', [...card(falta.name).querySelectorAll('.al-kacts button')].some(b => b.textContent === 'Depositar') && pos() === pb);
	delete sim.bag[qual];
	// caminho para o próximo nível (#1587): Reflexos Verdadeiros no nível 2, com 3 cartas de chefe em 5 de 6
	const nome = 'Reflexos Verdadeiros', combo = sim.combos.find(k => k.name === nome), antes = { ...sim.have }, [mvp, ...chefes] = combo.cards, conta = () => [...card(nome).querySelectorAll('.al-mini > div:last-child')].map(d => d.textContent), linha = () => card(nome).querySelector('.al-kline').textContent;
	const nivel = async n => { sim.have[mvp] = 1; chefes.forEach((c, i) => { sim.have[c] = i < 3 ? n : n + 1; }); $('.al-refresh').click(); await W(300); }, dep = () => [...card(nome).querySelectorAll('.al-kacts button')].find(b => b.textContent === 'Depositar');
	await nivel(5); const pn = pos();
	ck('nível 2: conta até a meta do 3 e diz quantas faltam', conta().join() === ['1/1', '5/6', '5/6', '5/6', ...Array(10).fill('6/6')].join() && linha() === 'Nível 2 de 3 (+25%)faltam 3 cartas para o nível 3', [conta(), linha()]);
	ck('só as que faltam em destaque', card(nome).querySelectorAll('.al-next').length === 3 && !card(nome).querySelector('.al-mini:not(.full)') && !dep());
	ck('a linha do nível cabe em todo card', $$('.al-kline').every(l => l.scrollWidth <= l.clientWidth));
	sim.bag[chefes[0]] = 4; $('.al-refresh').click(); await W(300);
	ck('Depositar aparece para subir de nível, sem mover nada', !!dep() && pos() === pn);
	dep().click(); await W(50);
	ck('deposita só o que falta para o nível', $('.al-over').textContent.includes('nível 3') && $$('.al-over .al-list label').length === 1 && $('.al-over .al-list b').textContent === '+1', $('.al-over').textContent);
	key('Escape'); await W(50);
	const alvo = card(nome).querySelector('.al-kline'), rolo = $('.al-kscroll'); rolo.scrollTop += alvo.getBoundingClientRect().top - rolo.getBoundingClientRect().top - 120; await W(50);
	const cx = alvo.getBoundingClientRect(); alvo.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, composed: true, pointerType: 'mouse', clientX: cx.left + 20, clientY: cx.top + 5 })); await W(50);
	const dica = document.getElementById('HoverCard')?.shadowRoot.querySelector('.hc:not(.pin).on');
	ck('dica do tema, sem title nativo', !!dica && !card(nome).querySelector('.al-kline [title], .al-kline[title]') && dica.querySelectorAll('.s')[0].querySelectorAll('.row').length === 3 && /\+19 → \+23/.test(dica.textContent) && /na mochila: 4/.test(dica.textContent), dica?.innerText);
	const perto = (x, y) => { alvo.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, composed: true, pointerType: 'mouse', clientX: x, clientY: y })); const b = dica.getBoundingClientRect(), dx = Math.max(b.left - x, x - b.right), dy = b.top - y; return [dx > 0 && dx <= 40, dy <= 32, dx, dy]; };
	const pontos = [cx.left + 5, cx.left + cx.width / 2, Math.min(cx.right, innerWidth) - 5].map(x => perto(x, cx.top + 5));
	ck('a dica abre colada no cursor, em qualquer ponto da linha', pontos.every(p => p[0] && p[1]), pontos);
	delete sim.bag[chefes[0]]; await nivel(6);
	ck('nível 3: sem próximo passo', linha() === 'Nível 3 de 3 (+50%)nível máximo' && !card(nome).querySelector('.al-next') && card(nome).querySelector('.al-kbonus').textContent.includes('+23'), linha());
	await nivel(2); ck('incompleto: conta até o que o combo pede', conta().slice(0, 5).join() === '1/1,2/3,2/3,2/3,3/3' && /11 de 14 cartas$/.test(linha()), [conta(), linha()]);
	const lg = host.style.width; host.style.width = '900px'; await nivel(5); ck('a linha do nível cabe no card mais estreito', $$('.al-kline').every(l => l.scrollWidth <= l.clientWidth), $$('.al-kline').filter(l => l.scrollWidth > l.clientWidth).map(l => [l.textContent, l.clientWidth])); host.style.width = lg;
	for (const c of combo.cards) { if (antes[c] === undefined) delete sim.have[c]; else sim.have[c] = antes[c]; } $('.al-refresh').click(); await W(300);
	// outras abas e limites
	$('[data-tab=bonus]').click(); await W(50); const bonus = !$('.al-kscroll') && !!$('.al-wide h4') && !$('.al-wide').classList.contains('combos'); $('[data-tab=cards]').click(); await W(50); const cards = !$('.al-grid').parentNode.hidden; $('[data-tab=combos]').click(); await W(50);
	ck('ir e voltar das outras abas', bonus && cards && $$('.al-kcard').length === 77);
	sim.limite = 9; sim.gm = 0; $('.al-refresh').click(); await W(300); ck('limite 9: nove vagas em linhas de seis', $$('.al-slot').length === 9 && new Set($$('.al-slot').map(s => s.offsetTop)).size === 2);
	ck('jogador comum não vê Editar', !$$('.al-kacts button').some(b => b.textContent === 'Editar') && !$$('.al-ctool button').some(b => b.textContent.startsWith('+')) || 'GM fixo na montagem', '');
	sim.limite = 4; sim.gm = 1; $('.al-refresh').click(); await W(300); $('.al-kviews [data-view=grid]').click();
	return out;
};
