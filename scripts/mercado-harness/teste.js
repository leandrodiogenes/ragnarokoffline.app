// Testes das ordens do Mercado (#1628). Abra http://127.0.0.1:9008/ e rode `await import('/teste.js').then(m => m.fora())` com o mouse FORA da lista.
// `dentro(id)`: com o mouse de verdade parado em cima da linha do item (o :hover não se simula por script). `depois()`: já com o mouse fora.
const { win, pega, gasta, tem, VENDAS, wait: W } = window.H, r = win.getRoot(), $ = s => r.querySelector(s), $$ = s => [...r.querySelectorAll(s)];
const box = $('.mw-orders');
export const linhas = () => $$('.mw-ogrow:not(.mw-oghead)').filter(x => x.getClientRects().length);
const nome = x => +x.querySelector('.mw-name').textContent.slice(5);
export const linha = id => linhas().find(x => nome(x) === id);
const botao = id => linha(id)?.querySelector('.mw-buy button');
const ids = () => linhas().map(nome), junto = () => ids().join();
const crescente = l => [...l].sort((a, b) => a - b).join();
const filtro = async (s, v) => {
	const c = $(s);
	if (c.type === 'checkbox') { c.checked = v; c.dispatchEvent(new Event('change')); } else { c.value = v; c.dispatchEvent(new Event('input')); }
	await W(30);
};
const coluna = async t => { $$('.mw-oghead .ord').find(x => x.textContent === t && x.getClientRects().length).click(); await W(30); };
/** Loot do bot: `n` mudanças de itens com ordem, uma a cada 200 ms (mais que os 150 ms da espera). Nunca os `fora`. */
async function loot(n, fora = []) {
	for (let i = 0; i < n; i++) {
		let id = 7001 + (i * 7) % 30;
		while (fora.includes(id)) id++;
		if (i % 3 === 2) gasta(id, 50); else pega(id);
		await W(200);
	}
}
/** Põe o item na mochila (10) e deixa a lista arrumada. */
async function prepara(id) { if (tem(id) < 10) pega(id, 10 - tem(id)); await W(220); await filtro('.mw-ordmine', true); }
const novoTeste = () => { const out = []; return [out, (t, v, info = '') => out.push(`${v ? 'OK  ' : 'ERRO'} ${t}${v ? '' : ` ${JSON.stringify(info)}`}`)]; };
const zeny = v => `+${v.reduce((s, x) => s + x[2], 0).toLocaleString('pt-BR')} z?`;

export async function fora() {
	const [out, ok] = novoTeste();
	await filtro('.mw-ordmine', true);
	if (box.matches(':hover')) return ['ERRO tire o mouse de cima da lista'];
	// 1. armado aguenta o loot e vende o que mostrou
	for (const [col, id] of [['', 7009], ['Você tem', 7013]]) {
		await prepara(id);
		if (col) await coluna(col);
		const b = botao(id), n0 = tem(id), v0 = VENDAS.length;
		b.click();
		const txt = b.textContent, antes = junto(), pos = linha(id).offsetTop;
		ok(`${id}: armou e a linha ficou destacada`, /z\?$/.test(txt) && linha(id).classList.contains('armada'), txt);
		await loot(12, [id]);
		ok(`${id}: mesmo botão, ainda armado, depois de 12 loots`, botao(id) === b && b.textContent === txt, b.textContent);
		ok(`${id}: armado, nenhuma linha entrou, saiu ou andou`, junto() === antes && linha(id).offsetTop === pos, [antes, junto()]);
		b.click(); await W(900);
		const v = VENDAS.slice(v0);
		ok(`${id}: vendeu só o item certo, pelo valor mostrado`, v.length && v.every(x => x[0] === id) && zeny(v) === txt, [v, txt]);
		ok(`${id}: a mochila bate`, tem(id) === n0 - v.reduce((s, x) => s + x[1], 0));
		ok(`${id}: destaque apagou`, !$('.armada'));
	}
	await coluna('Maior oferta');
	// 2. loot do próprio item armado: vende só o que mostrou
	{
		const id = 7015; await prepara(id);
		const b = botao(id); b.click();
		const txt = b.textContent, v0 = VENDAS.length;
		pega(id, 1); await W(200); pega(id, 1); await W(200);
		ok('loot do próprio item não desarma', b.textContent === txt && botao(id) === b, b.textContent);
		b.click(); await W(900);
		ok('2º clique vende a quantidade mostrada', zeny(VENDAS.slice(v0)) === txt, VENDAS.slice(v0));
	}
	// 3. o item some entre os dois cliques
	{
		const id = 7017; await prepara(id);
		const b = botao(id), v0 = VENDAS.length; b.click(); gasta(id, 99); await W(250);
		ok('item sumiu: a linha continua no lugar', !!linha(id));
		b.click(); await W(400);
		ok('item sumiu: não vende nada e avisa', VENDAS.length === v0 && /não está mais/.test($('.mw-status').textContent), $('.mw-status').textContent);
	}
	// 4. expira em 3,5 s e volta com o número de agora
	{
		const id = 7019; await prepara(id);
		const b = botao(id); b.click(); pega(id, 1); await W(3800);
		ok('expirou: desarma e atualiza o texto', b.textContent === `Vender ${Math.min(12, tem(id))}` && !$('.armada'), [b.textContent, tem(id)]);
	}
	// 5. sem mouse e sem armado: o novo entra no fim, sem mexer nas de cima; ordenar arruma
	{
		const novo = 7002; gasta(novo, 999); await W(250); await filtro('.mw-ordmine', true);
		const antes = ids(); pega(novo); await W(250); const d = ids();
		ok('loot novo vai para o fim', d.length === antes.length + 1 && d.at(-1) === novo && d.slice(0, -1).join() === antes.join(), [antes, d]);
		await coluna('Maior oferta'); await coluna('Maior oferta'); const e = ids();
		ok('ordenar pelo título arruma', e.join() === crescente(e) && e.includes(novo), e);
	}
	// 6. busca e filtro na hora; lista vazia
	await filtro('.mw-ordsearch', 'nada disso'); ok('busca sem resultado', box.textContent.includes('Nada com esse nome'), box.textContent);
	await filtro('.mw-ordsearch', ''); await filtro('.mw-ordmine', false); ok('sem o filtro, todos os itens com ordem', ids().length >= 26, ids().length);
	await prepara(7021); await filtro('.mw-ordmine', false);
	{ const b = botao(7021); b.click(); await loot(4, [7021]); ok('sem o filtro também não desarma', b.classList.contains('confirm') && botao(7021) === b); b.solta(); }
	// 7. teleporte: a janela sai e volta com o botão armado
	await filtro('.mw-ordmine', true);
	{
		const b = botao(7021), antes = junto(); b.click(); win.remove(); await W(100); win.open(); await W(500);
		ok('teleporte não desarma nem muda a lista', b.classList.contains('confirm') && botao(7021) === b && junto() === antes, [b.textContent, antes, junto()]);
		b.solta();
	}
	// 8. detalhe do item
	{
		const id = 7023; await prepara(id); linha(id).click(); await W(50);
		const od = () => $$('.mw-odrow:not(.mw-oghead)'), bt = () => $$('.mw-odbar button').find(x => /tudo|z\?/.test(x.textContent));
		ok('abre as ofertas', od().length === 3 && !linhas().length, od().length);
		const t = bt(); t.click();
		const txt = t.textContent, el0 = od();
		pega(id); await W(200); pega(id); await W(200);
		ok('detalhe: loot do item não desarma nem recria', bt() === t && t.textContent === txt && od().every((x, i) => x === el0[i]), t.textContent);
		ok('detalhe: linhas que vão vender ficam destacadas', $$('.mw-odrow.armada').length === 3, $$('.mw-odrow.armada').length);
		ok('detalhe: "você tem" atualiza', $('.mw-odbar .mw-cmp').textContent.includes(`você tem ${tem(id)}`), $('.mw-odbar .mw-cmp').textContent);
		const v0 = VENDAS.length; t.click(); await W(1200);
		ok('detalhe: vendeu só este item', VENDAS.length > v0 && VENDAS.slice(v0).every(x => x[0] === id), VENDAS.slice(v0));
		$$('.mw-odbar button')[0].click(); await W(50);
		ok('Voltar', linhas().length > 0 && !od().some(x => x.getClientRects().length));
	}
	return out;
}

/** Mouse parado em cima da linha: 6 s de loot e o que está embaixo dele tem de ser sempre a mesma linha. */
export async function dentro(id) {
	const [out, ok] = novoTeste();
	if (!box.matches(':hover') || !linha(id)?.matches(':hover')) return [`ERRO ponha o mouse na linha ${id}`];
	const el = linha(id), antes = junto(), top = el.getBoundingClientRect().top;
	let saiu = 0, n = 0;
	const t = setInterval(() => { n++; if (!el.matches(':hover') || el.getBoundingClientRect().top !== top) saiu++; }, 30);
	await loot(30, [id]);
	clearInterval(t);
	ok(`mouse parado: a mesma linha em ${n} leituras`, !saiu && n > 100, [saiu, n]);
	ok('mouse em cima: ninguém entrou, saiu ou andou', junto() === antes, [antes, junto()]);
	ok('há o que arrumar quando o mouse sair', ids().some(i => !tem(i)));
	return out;
}
export function depois() {
	const [out, ok] = novoTeste(), e = ids();
	ok('mouse saiu: só o que tem na mochila, em ordem', e.length > 0 && e.every(i => tem(i) > 0) && e.join() === crescente(e), e);
	return out;
}
