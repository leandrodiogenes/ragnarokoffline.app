/** Roteiro do #1721, no console da página: await (await import('/armario-harness/teste.js')).default(). Devolve o que passou e o que falhou. */
export default async function () {
	const R = H.win.getRoot(), $ = s => R.querySelector(s), $$ = s => [...R.querySelectorAll(s)], out = [], wait = (ms = 260) => new Promise(r => setTimeout(r, ms));
	const ok = (name, cond, extra = '') => out.push(`${cond ? 'ok   ' : 'FALHA'} ${name}${cond ? '' : ` ${JSON.stringify(extra)}`}`);
	const click = async s => { const n = typeof s === 'string' ? $(s) : s; if (!n) throw Error(`não achei ${s}\n${out.join('\n')}`); if (n.disabled) throw Error(`desligado: ${s}\n${out.join('\n')}`); n.click(); await wait(); };
	const pick = async (s, v) => { const n = $(s); n.value = v; n.dispatchEvent(new Event('change', { bubbles: true })); await wait(); };
	const conj = id => SV.conj.find(c => c[0] === id), g = cid => SV.g.find(x => x.cid === cid), confirmBox = () => $$('.ui-dialog').find(d => !d.hidden && !d.matches('.am-savebox,.am-helpbox,.am-gotbox,.am-optbox'));
	const where = () => ['.am-setview', '.am-setsearch', '.am-sets', '.am-auto', '.am-foot'].map(s => { const b = $(s).getBoundingClientRect(); return [b.x, b.y, b.width, b.height].map(Math.round).join(); }).join('|');
	await click('[data-tab="conjuntos"]');
	const at = where();
	// 1. de quem é, no cartão
	await click('[data-own="1"]');
	ok('dono: abre com Toda a conta', $('[data-for="all"]').classList.contains('on') && $('.am-name').value === 'ARPG');
	await click('[data-for="some"]');
	ok('dono: vem marcado o personagem de agora', $$('.am-owners input:checked').map(i => i.value).join() === '1');
	await click('.am-save');
	ok('dono: ARPG agora é só do Dearlord, com as mesmas peças', conj(1)[4].join() === '1' && conj(1)[2].join() === '3,4,5,6' && conj(1)[3] === '2,1.9,1,0,h,b,3' && g(1).conj === 1, conj(1));
	ok('dono: o cartão mostra', $('[data-own="1"]').textContent.includes('Só Dearlord'));
	// 2. outro personagem na aba Conjuntos
	await pick('.am-auto .am-who select', '2');
	ok('Feiticeira: não vê ARPG entre os dela', !$('[data-wear="1"]') && !!$('[data-wear="2"]') && !!$('[data-wear="3"]'));
	ok('Feiticeira: a troca sozinha é a dela', $('[data-auto="city"]').value === '2');
	await click('[data-view="others"]');
	ok('De outros: ARPG e a Tiffa', $$('[data-loan]').map(b => b.dataset.loan).join() === 's1,p3', $$('[data-loan]').map(b => b.dataset.loan));
	ok('nada saiu do lugar', where() === at, [at, where()]);
	// 3. experimentar não grava nada
	const before = JSON.stringify([SV.conj, SV.g]);
	await click('[data-loan="s1"]');
	ok('experimentar: vai para Vestir, provando', $('[data-tab="vestir"]').classList.contains('on') && $('.am-state').textContent === 'Provando' && $('.am-setsel select').value === 's1');
	ok('experimentar: não grava', before === JSON.stringify([SV.conj, SV.g]));
	ok('experimentar: Salvar conjunto desligado', $('.am-keep').disabled && !$('.am-keepnew').disabled);
	// 4. salvar como novo = um conjunto dela, com o mesmo nome, sem tocar no original
	await click('.am-keepnew');
	ok('novo: nome sugerido e só ela marcada', $('.am-name').value === 'ARPG' && $$('.am-owners input:checked').map(i => i.value).join() === '2' && $('[data-for="some"]').classList.contains('on'));
	await click('.am-save');
	ok('novo: criou outro só dela', conj(4)?.[1] === 'ARPG' && conj(4)[4].join() === '2' && conj(1)[4].join() === '1', SV.conj);
	ok('novo: ficou aberto no seletor', $('.am-setsel select').value === '4');
	await click('.am-use');
	ok('usar: ela passa a acompanhar o conjunto dela', g(2).conj === 4 && g(2).look.join() === '3,4,5,6', g(2));
	// 5. visual em uso de outro
	await pick('.am-setsel select', 'p3');
	await click('.am-use');
	ok('visual da Tiffa: escondido continua escondido, e o equipamento dela vem junto', g(2).look.join() === '9,-1,-1,5' && g(2).conj === 0, g(2));
	ok('visual da Tiffa: ela não mudou', g(3).look.join() === '9,-1,0,0');
	// 6. copiar
	await click('[data-tab="conjuntos"]');
	await click('[data-copy="s1"]');
	ok('copiar: nome repetido vira "ARPG 2"', conj(5)?.[1] === 'ARPG 2' && conj(5)[4].join() === '2', SV.conj);
	// 7. salvar conjunto que outro usa
	await pick('.am-auto .am-who select', '1');
	await click('[data-tab="vestir"]');
	g(2).conj = 2; g(2).look = [0, 0, 0, 7];
	H.win.open(); await wait(700);
	await pick('.am-setsel select', '2');
	await click($$('.am-card').find(c => c.dataset.key === '0.2'));
	$('.am-keep').click(); await wait();
	ok('salvar: avisa quem muda junto', confirmBox()?.textContent.includes('Feiticeira'), confirmBox()?.textContent);
	ok('salvar: não gravou antes do sim', conj(2)[2].join() === '0,0,0,7');
	await click([...confirmBox().querySelectorAll('button')].at(-1));
	ok('salvar: depois do sim muda nos dois', conj(2)[2].join() === '2,0,0,7' && g(2).look.join() === '2,0,0,7' && !conj(2)[4].length, conj(2));
	// 8. uniforme com conjunto que tem dono
	await click('[data-tab="grupo"]');
	await pick('.am-uniform', '1');
	await click('.am-dress');
	ok('uniforme: dono acompanha, os outros só a aparência', g(1).conj === 1 && g(2).conj === 0 && g(3).conj === 0 && [1, 2, 3].every(c => g(c).look.join() === '3,4,5,6' && g(c).pilha === '2,1.9,1,0,h,b,3'), SV.g);
	// 9. voltar para a conta, a partir de "De outros"
	await click('[data-tab="conjuntos"]');
	await pick('.am-auto .am-who select', '4');
	ok('De outros continua aberto ao trocar de personagem', !!$('[data-own="1"]') && !!$('[data-copy="s1"]'));
	await click('[data-own="1"]');
	await click('[data-for="all"]');
	await click('.am-save');
	ok('voltou para a conta', conj(1)[4].length === 0);
	await click('[data-view="mine"]');
	ok('e aparece para a Vendedora', !!$('[data-wear="1"]') && where() === at, [at, where()]);
	return out;
}
