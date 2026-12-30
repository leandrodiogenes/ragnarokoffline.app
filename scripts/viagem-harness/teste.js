// Teste de ponta a ponta da página (colar no console, ou fetch + eval): devolve uma linha por caso. Abrir a página com ?novo.
window.TESTE = async (saida = []) => {
	const { win, V, Roda, Pill, Hotkeys } = window.H, out = saida, ok = (name, cond, info = '') => out.push(`${cond ? 'ok   ' : 'FALHA'} ${name}${cond ? '' : ` ${JSON.stringify(info)}`}`), sl = ms => new Promise(r => setTimeout(r, ms));
	const $ = s => win.getRoot().querySelector(s), $$ = s => [...win.getRoot().querySelectorAll(s)], P = s => Pill.getRoot().querySelector(s), roda = s => [...document.querySelector('#ViagemRoda').shadowRoot.querySelectorAll(s)];
	const key = (type, code, m = {}) => document.body.dispatchEvent(new KeyboardEvent(type, { bubbles: true, cancelable: true, code, key: code === 'Escape' ? 'Escape' : code.replace(/^(Key|Digit)/, '').toLowerCase(), ...m }));
	const tap = async (code, m) => { key('keydown', code, m); key('keyup', code, m); await sl(150); };
	const ptr = (type, el, x, y, pt = 'mouse', b = 1) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, cancelable: true, clientX: x, clientY: y, pointerId: 7, pointerType: pt, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : b }));
	const click = (el, x = 0, y = 0) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, cancelable: true, clientX: x, clientY: y }));
	const onde = () => document.querySelector('#onde').textContent, move = (x, y) => { H.Session.Entity.position = [x, y, 0]; };
	const at = (x, y) => ptr('pointermove', document.body, x, y, 'mouse', 0), cx = innerWidth / 2, cy = innerHeight / 2, lit = () => roda('path').findIndex(p => p.classList.contains('on'));
	// ida e volta sem nada gravado
	win.close();
	ok('pílula: sem casa, ponto de save', /ponto de save/.test(P('.tx b').textContent), P('.tx b').textContent);
	move(240, 120);
	await tap('KeyZ'); await sl(200);
	ok('Z no farm vai ao ponto de save', onde() === 'prontera 156,191', onde());
	ok('pílula mostra a volta com a célula', /Farm dinheiro|Abyss/.test(P('.tx b').textContent) && /240, 120/.test(P('.tx small').textContent), P('.go').textContent);
	await tap('KeyZ'); await sl(300);
	ok('Z volta à mesma célula', onde() === 'abyss_04 240,120', onde());
	ok('Auto Caça religado uma vez', window.LIGOU === 1, window.LIGOU);
	// T: tocar abre, tocar fecha
	await tap('KeyT'); ok('T abre a janela', win.__active);
	ok('nenhum diálogo aberto por cima', getComputedStyle($('.vg-dlg')).display === 'none');
	// importar
	click($('.vg-import')); await sl(200);
	const labels = $$('.imp label');
	ok('importar: 2 macros e 4 favoritos, Hub do Atlas já contado', labels.length === 6, labels.map(l => l.textContent));
	ok('importar: botão desligado sem nada marcado', $('.vg-dlg [data-ok]').disabled);
	labels.forEach(l => { const i = l.querySelector('input'); if (!i.disabled) i.click(); });
	click($('.vg-dlg [data-ok]')); await sl(300);
	ok('importar: 4 pontos, o que sumiu ficou de fora', V.pts.map(p => p.map).join() === 'arpg_hub,moc_para01,ch1zero1,ra_san05', V.pts.map(p => p.map));
	ok('importar: tecla do macro passou para o ponto', Hotkeys.label(V.pts[0].key) === 'Alt+3' && !Hotkeys.get('nat.Macro3').key() && Hotkeys.label(V.pts[1].key) === 'Alt+4', V.pts[0].key);
	ok('importar: título e grupo do Atlas', V.pts[2].name === 'XP 260+' && V.groupOf(V.pts[2]).n === 'Upar');
	ok('a primeira cidade virou a casa', V.homePt()?.map === 'arpg_hub');
	ok('favorito sem célula', /sem célula ainda/.test($$('.pt')[2].textContent), $$('.pt')[2]?.textContent);
	// gravar aqui
	click($('.pt.add')); await sl(150);
	ok('gravar aqui abre o editor', !$('.vg-dlg').hidden && /Novo ponto/.test($('.vg-dlg').textContent));
	$('.vg-dlg input').value = 'Farm ~ é bom, ção';
	const cv = $('.vg-dlg canvas').getBoundingClientRect(); click($('.vg-dlg canvas'), cv.left + 130, cv.top + 130); await sl(100);
	const xy = $('.xy').textContent;
	ok('clique no mapa muda a célula', /^\d+, \d+$/.test(xy) && xy !== '240, 120', xy);
	click($('.vg-dlg [data-here]'));
	ok('usar onde estou', $('.xy').textContent === '240, 120', $('.xy').textContent);
	// tecla com conflito: Alt+3 é do Hub
	click($('.vg-dlg .vg-rec')); await tap('Digit3', { altKey: true });
	ok('tecla repetida avisa', /já é de/.test($('.vg-dlg .vg-rec').textContent), $('.vg-dlg .vg-rec').textContent);
	click($('.vg-dlg .vg-clr')); click($('.vg-dlg .vg-rec')); await tap('KeyJ', { ctrlKey: true });
	click($('.vg-dlg [data-ok]')); await sl(900);
	const novo = V.pts[4];
	ok('ponto salvo com nome, tecla e célula', novo?.name === 'Farm ~ é bom, ção' && Hotkeys.label(novo.key) === 'Ctrl+J' && novo.x === 240, novo);
	ok('conta: valores aceitos e iguais aos daqui', JSON.stringify(H.rows.viagem) === JSON.stringify({ ...V.pref.data }) || Object.keys(H.rows.viagem).length === 6, H.rows.viagem);
	// descartar
	move(300, 200); click($('.pt.add')); await sl(100); click($('.vg-dlg [data-del]')); await sl(50);
	ok('descartar não deixa ponto', V.pts.length === 5);
	click($('.pt.add')); await sl(100); key('keydown', 'Escape'); await sl(50);
	ok('Esc no editor: fecha só o editor', win.__active && $('.vg-dlg').hidden && V.pts.length === 5, V.pts.length);
	// número, tecla do ponto e fechar ao viajar
	await tap('Digit1'); await sl(250);
	ok('número 1 viaja e fecha a janela', onde() === 'arpg_hub 159,117' && !win.__active, onde());
	await tap('KeyJ', { ctrlKey: true }); await sl(250);
	ok('tecla do ponto', onde() === 'abyss_04 240,120', onde());
	await tap('Digit1'); await sl(200);
	ok('número sem a janela não viaja', onde() === 'abyss_04 240,120', onde());
	// ordem arrastando
	win.open(); await sl(100);
	const shot = () => $$('.pt:not(.ui-dragghost)').map(c => c.getBoundingClientRect()).map(r => `${r.left | 0},${r.top | 0}`).join(' ');
	const cards = $$('.pt[data-id]'), a = cards[4].getBoundingClientRect(), b = cards[0].getBoundingClientRect(), before = shot();
	ptr('pointerdown', cards[4], a.left + 40, a.top + 40); ptr('pointermove', window, a.left + 60, a.top + 40); ptr('pointermove', window, b.left + 10, b.top + 30);
	ok('arrasto: nada sai do lugar e a barra aparece', shot() === before && $('.ui-dropbar')?.style.visibility === '' && !!$('.ui-dragghost'));
	ptr('pointerup', window, b.left + 10, b.top + 30); click(cards[4], b.left + 10, b.top + 30); await sl(100);
	ok('arrasto muda a ordem e não viaja', V.pts[0].id === novo.id && onde() === 'abyss_04 240,120' && !$('.ui-dragghost'), V.pts.map(p => p.name));
	{ const c = $$('.pt[data-id]')[0], r = c.getBoundingClientRect(); ptr('pointerdown', c, r.left + 30, r.top + 30); ptr('pointermove', window, r.left + 300, r.top + 30); key('keydown', 'Escape'); ptr('pointerup', window, r.left + 300, r.top + 30); await sl(50); ok('Esc cancela o arrasto e a janela fica', win.__active && V.pts[0].id === novo.id && !$('.ui-dragghost')); }
	{ const c = $$('.pt[data-id]')[0], r = c.getBoundingClientRect(); ptr('pointerdown', c, r.left + 30, r.top + 30, 'touch'); ptr('pointermove', window, r.left + 30, r.top + 80, 'touch'); await sl(350); ok('dedo que rola não arrasta', !$('.ui-dragghost')); ptr('pointerup', window, r.left + 30, r.top + 80, 'touch');
		ptr('pointerdown', c, r.left + 30, r.top + 30, 'touch'); await sl(350); ok('dedo segurando arrasta', !!$('.ui-dragghost')); ptr('pointermove', window, r.right + 200, r.top + 30, 'touch'); ptr('pointerup', window, r.right + 200, r.top + 30, 'touch'); await sl(50); ok('dedo solta em outro lugar', V.pts[1].id === novo.id, V.pts.map(p => p.name)); }
	// roda
	win.close(); at(cx, cy);
	key('keydown', 'KeyT'); await sl(260);
	ok('segurar T abre a roda, nada aceso, meio vazio', Roda.shown() && lit() === -1 && roda('path').length === 5 && !roda('circle').length);
	key('keyup', 'KeyT'); await sl(100); ok('soltar parado só fecha', !Roda.shown() && onde() === 'abyss_04 240,120' && !win.__active);
	key('keydown', 'KeyT'); await sl(260); at(cx + 150, cy); const l1 = lit(); at(cx + 10, cy); const l2 = lit(); key('keyup', 'KeyT'); await sl(150);
	ok('voltar ao meio cancela', l1 >= 0 && l2 === -1 && onde() === 'abyss_04 240,120');
	at(innerWidth - 4, innerHeight - 4); key('keydown', 'KeyT'); await sl(260); at(innerWidth - 14, innerHeight - 10); const l3 = lit(); key('keyup', 'KeyT'); await sl(100);
	ok('no canto, tremor não escolhe', l3 === -1 && onde() === 'abyss_04 240,120');
	at(cx, cy); key('keydown', 'KeyT'); await sl(260); at(cx, cy - 150); key('keyup', 'KeyT'); await sl(300);
	ok('T, apontar para cima e soltar: ponto 1', onde().startsWith(V.pts[0].map), onde());
	at(cx, cy); await tap('KeyT', { shiftKey: true }); const s1 = Roda.shown(); await tap('KeyT', { shiftKey: true });
	ok('Shift+T abre e fecha', s1 && !Roda.shown());
	await tap('KeyT', { shiftKey: true }); key('keydown', 'Escape'); ok('Esc fecha a roda', !Roda.shown());
	const shade = () => roda('.shade')[0], hit = (x, y) => { ptr('pointerdown', shade(), x, y, 'touch'); ptr('pointerup', shade(), x, y, 'touch'); click(shade(), x, y); };
	const here = onde(); await tap('KeyT', { shiftKey: true }); hit(cx + 5, cy + 5); await sl(150); ok('toque no meio fecha', !Roda.shown() && onde() === here);
	await tap('KeyT', { shiftKey: true }); hit(cx + 300, cy); await sl(150); ok('toque fora fecha', !Roda.shown() && onde() === here);
	await tap('KeyT', { shiftKey: true }); await tap('Digit2'); await sl(250); ok('número com a roda aberta', onde().startsWith(V.pts[1].map), onde());
	// botão da pílula
	{ const b = P('.op'), r = b.getBoundingClientRect(), x = r.left + 20, y = r.top + 20, was = onde();
		ptr('pointerdown', b, x, y, 'touch'); ptr('pointerup', b, x, y, 'touch'); click(b, x, y); ok('toque no botão abre a janela', win.__active); win.close();
		ptr('pointerdown', b, x, y, 'touch'); await sl(360); ptr('pointerup', b, x + 6, y + 4, 'touch'); click(b, x, y); ok('segurar o botão deixa a roda aberta', Roda.shown() && !win.__active && lit() === -1); hit(2, innerHeight - 2); ok('e fora fecha', !Roda.shown() && onde() === was); }
	// volta na cidade errada: cidade não vira farm
	warp('abyss_04', 111, 122); await sl(200); warp('arpg_hub', 159, 117); await sl(200); warp('moc_para01', 39, 33); await sl(200);
	click(P('.go')); await sl(300); ok('passou por duas cidades: a pílula volta ao farm', onde() === 'abyss_04 111,122', onde());
	window.FALHAR = 1; const w0 = onde(); await tap('KeyZ'); await sl(200); ok('falha do servidor: fica onde está', onde() === w0);
	win.open(); await sl(100); click($('.vg-tabs [data-tab=trail]')); await sl(50);
	ok('por onde passei: linhas com célula', $$('.tr').length >= 3 && $$('.tr .co').every(c => /\d+, \d+/.test(c.textContent)), $$('.tr').length);
	{ const row = $$('.tr').find(r => r.dataset.i && V.trail[r.dataset.i].map === 'prontera'), n = V.pts.length; click(row.querySelector('button')); await sl(100); ok('gravar um lugar da lista', V.pts.length === n + 1 && !$('.vg-dlg').hidden); click($('.vg-dlg [data-ok]')); await sl(100); }
	click($('.vg-tabs [data-tab=pts]')); await sl(50);
	const p = V.pts.at(-1); V.remove(p); await sl(50); ok('remover', !V.pts.includes(p)); $('.ui-wtoast button')?.click(); await sl(50); ok('desfazer', V.pts.includes(p));
	await sl(900); ok('conta igual depois de tudo', JSON.stringify(Object.entries(H.rows.viagem).sort()) === JSON.stringify(Object.entries(V.pref.data).sort()), [H.rows.viagem, V.pref.data]);
	return out.join('\n');
};
