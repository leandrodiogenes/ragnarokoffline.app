/** Roteiro de Efeito e Pegada (#1719), no console da página recém-aberta: await (await import('/ragnarokoffline.app/scripts/armario-harness/teste-efeitos.js')).default(). */
export default async function () {
	const R = H.win.getRoot(), $ = s => R.querySelector(s), $$ = s => [...R.querySelectorAll(s)], out = [], wait = (ms = 260) => new Promise(r => setTimeout(r, ms));
	const ok = (name, cond, extra = '') => out.push(`${cond ? 'ok   ' : 'FALHA'} ${name}${cond ? '' : ` ${JSON.stringify(extra)}`}`);
	const click = async s => { const n = typeof s === 'string' ? $(s) : s; if (!n || n.disabled) throw Error(`${n ? 'desligado' : 'não achei'}: ${s}\n${out.join('\n')}`); n.click(); await wait(); };
	const me = () => SV.g[0], last = v => LOG.filter(l => l.startsWith(v)).at(-1), row = i => $(`[data-fxrow="${i}"]`).innerText.replace(/\n/g, ' ');
	const where = () => ['.am-stage', '.am-lay', '.am-two', '[data-fxrow="0"]', '[data-fxrow="1"]', '.am-layfoot', '.am-gridbox', '.am-info', '.am-seg', '.am-show', '.am-foot', '.am-use'].map(s => { const b = $(s).getBoundingClientRect(); return [s, b.x, b.y, b.width, b.height].join(); });
	const stage = () => { const c = $('.am-me'); return c.getContext('2d').getImageData(0, 0, c.width, c.height).data.reduce((a, b) => (a * 31 + b) | 0, 7); };
	const at = where(), firme = name => { const now = where(), n = now.filter((x, i) => x !== at[i]); ok(`nada sai do lugar: ${name}`, !n.length, n); };
	ok('seis lugares', $$('.am-seg button').map(b => b.dataset.place).join('') === '012345');
	await click('[data-place="4"]');
	firme('aba Efeito');
	ok('só efeitos do Armário, sem o +', $$('.am-card').map(c => c.dataset.key).sort().join() === '4.14,4.176,4.243' && $$('.am-card .am-plus').every(b => b.hidden));
	const parado = stage(); await wait(500);
	ok('sem efeito nem pegada, o palco fica parado', stage() === parado);
	await click('[data-key="4.14"]');
	ok('escolher prova na hora', row(0).includes('Angel Blessing') && $('.am-state').textContent === 'Provando' && $('[data-key="4.14"]').classList.contains('sel'));
	const s1 = stage(); await wait(2300);   // painel escondido desenha um quadro por segundo
	ok('o efeito se mexe no palco', stage() !== s1);
	await click('[data-place="5"]'); await click('[data-key="5.259"]');
	firme('efeito e pegada escolhidos');
	await click('.am-use');
	ok('usar manda efeito e pegada no fim', /^vestir 1 3 4 5 6 2,1\.9,1,0,h,b,3 14 259$/.test(last('vestir')) && me().fx.join() === '14,259' && $('.am-state').textContent === 'Em uso', last('vestir'));
	await click('[data-place="0"]');
	const s2 = stage(); await wait(2300);
	ok('com pegada ligada anda em qualquer aba', stage() !== s2);
	await click('[data-fxhide="1"]');
	ok('esconder: continua na lista, apagada', row(1).includes('Blue Butterfly') && row(1).includes('escondido') && $('[data-fxrow="1"]').classList.contains('hid'));
	await click('[data-fxhide="1"]');
	ok('mostrar de novo volta a mesma', row(1).includes('Blue Butterfly') && !row(1).includes('escondido') && $('.am-state').textContent === 'Em uso');
	await click('[data-fxoff="1"]'); await click('[data-fxoff="0"]');
	ok('tirar as duas', row(0).startsWith('Nenhum') && row(1).startsWith('Nenhum'));
	firme('sem efeito');
	await click('.am-undo');
	ok('desfazer traz as duas', row(0).includes('Angel') && row(1).includes('Blue Butterfly'));
	// desenho e efeito no mesmo item
	await click('[data-key="0.1"]');
	ok('chapéu com efeito liga os dois', row(0).includes('Chapéu 1') && $('[data-with]')?.checked === true && !!$('[data-key="0.1"] .am-fxm') && !$('[data-key="0.2"] .am-fxm'));
	$('[data-with]').click(); await wait();
	ok('desligar o efeito dele deixa o chapéu', row(0).startsWith('Nenhum') && $('[data-key="0.1"]').classList.contains('sel') && !$('[data-with]').checked);
	firme('chapéu com efeito');
	await click('.am-undo');
	// equipamento
	$('.am-bare').click(); await wait();
	await click('.am-use').catch(() => {});
	ok('esconder equipamento não mexe no que foi escolhido', me().fx.join() === '14,259', me().fx);
	await click('[data-fxoff="0"]'); await click('.am-use');
	ok('esconder equipamento: efeito vazio vai escondido', me().fx.join() === '-1,259' && row(0).startsWith('Nenhum') && !row(0).includes('escondido'), [me().fx, row(0)]);
	$('.am-bare').click(); await wait(); await click('.am-use');
	ok('voltar a mostrar o equipamento', me().fx.join() === '0,259', me().fx);
	me().eqFx = [54, 226]; H.win.close(); H.win.open(); await wait(700);
	ok('efeito do equipamento aparece como dele', row(0).includes('Curse') && row(0).includes('do equipamento') && $('[data-fxoff="0"]').disabled, row(0));
	// conjunto
	await click('[data-place="4"]'); await click('[data-key="4.243"]');
	await click('.am-keepnew'); $('.am-name').value = 'Com efeito'; $('.am-name').dispatchEvent(new Event('input')); await click('.am-save');
	const c = SV.conj.at(-1);
	ok('conjunto novo guarda os dois, com o dono', c[1] === 'Com efeito' && c[5].join() === '243,259' && c[4].join() === '1', c);
	await click('[data-place="5"]'); await click('[data-key="5.263"]'); await click('.am-keep');
	ok('salvar conjunto mantém o dono e troca a pegada', SV.conj.at(-1)[5].join() === '243,263' && SV.conj.at(-1)[4].join() === '1', [last('salvar'), SV.conj.at(-1)]);
	await click('[data-tab="conjuntos"]');
	ok('o cartão do conjunto existe', !!$(`[data-wear="${c[0]}"]`));
	await click('[data-tab="colecao"]');
	ok('coleção conta os seis lugares', $$('.am-bars .t').length === 6);
	await click('[data-tab="vestir"]'); await click('[data-show="miss"]');
	ok('faltam: pegada que tenho e não registrei aparece para registrar', $('[data-key="5.230"] .mk').textContent === 'Registrar', $('[data-key="5.230"] .mk')?.textContent);
	await click('[data-place="4"]');
	ok('faltam: efeito de dois itens aparece uma vez, com o nome da carta', $$('[data-key="4.98"]').length === 1 && $('[data-key="4.98"] .nm').textContent === 'Rumble Effect', $('[data-key="4.98"] .nm')?.textContent);
	firme('no fim');
	// custo de desenho: palco com efeito e pegada
	const c2 = $('.am-me'), raf = window.requestAnimationFrame, t0 = performance.now();
	let n = 0, busy = 0;
	window.requestAnimationFrame = fn => raf(t => { const a = performance.now(); fn(t); busy += performance.now() - a; n++; });
	await wait(6000);
	window.requestAnimationFrame = raf;
	out.push(`custo: ${n} quadros em ${Math.round(performance.now() - t0)} ms, ${(busy / Math.max(1, n)).toFixed(2)} ms por quadro (palco ${c2.width}x${c2.height})`);
	return out;
}
