import D from '../../../docs/protecoes/dados.json';
import META from 'PATCHES/AffixMetadata.json';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import ItemGuard from 'UI/Components/ItemGuard/ItemGuard.js';
import win from 'UI/Components/Protecoes/ProtecoesWindow.js';
import loot from 'UI/Components/LootFiltro/LootFiltroWindow.js';
import { conta, afixos, secoes } from 'UI/Components/Protecoes/ProtecoesAfixos.js';

// ---- servidor de mentira: as mesmas recusas e respostas do @guardui. Começa com as regras de hoje da conta do usuário.
const inicio = () => ({ kafra: 3, any: [1, 3, 100], combo: [0, 3, 70, 2], fav: new Set(), card: 1, affix: new Map([[13, [15, 7]], [17, [60, 7]], [500, [0, 3]], [505, [0, 3]]]) });
// peças de mentira no formato das caixas T5: quatro afixos, valores dentro da faixa da T5
const CAIXAS = (() => {
	let s = 7;
	const r = n => (s = (s * 48271) % 2147483647) % n, ids = Object.keys(META).filter(i => META[i].T5 && META[i].T5[1] > 0);
	return Array.from({ length: 1500 }, () => { const u = new Set(); while (u.size < 4) u.add(ids[r(ids.length)]); return [...u].map(i => `${i}:${META[i].T5[0] + r(META[i].T5[1] - META[i].T5[0] + 1)}`).join(','); }).join(';');
})();
let g = inicio();
const srv = window.SRV = { lento: 30, falha: '', antigo: false, pedidos: [], zera() { g = inicio(); }, get g() { return g; } };
const estado = () => `ok|${JSON.stringify({ kafra: g.kafra, perfect: g.any[0] ? g.any[1] : 0, card: g.card, affix: [...g.affix].sort((a, b) => a[0] - b[0]).map(([o, r]) => [o, ...r]), inv: [], ...(srv.antigo ? {} : { geral: g.any, combo: g.combo, fav: [...g.fav].sort((a, b) => a - b) }) })}`;
async function servidor(cmd, line) {
	srv.pedidos.push(line);
	await new Promise(r => setTimeout(r, srv.lento));
	if (srv.falha) throw Error(srv.falha);
	const [v, ...a] = line.split(' '), n = a.map(Number), bits = b => b >= 0 && b <= 7;
	if (srv.antigo && ['geral', 'combo', 'fav', 'lote', 'caiu'].includes(v)) return 'err|Pedido desconhecido.';
	const poe = (o, min, b) => (b ? g.affix.set(o, [min, b]) : g.affix.delete(o));
	if (v === 'caiu') return `ok|${JSON.stringify({ dias: D.dias, itens: D.itens, dcaixas: 9, caixas: CAIXAS, uso: Object.entries(D.uso).map(([o, q]) => [+o, q]) })}`;
	if (v === 'inv') return 'ok|[]';
	if (v === 'set') poe(n[0], n[1], n[2]);
	else if (v === 'kafra') g.kafra = n[0] & 3;
	else if (v === 'card') g.card = n[0];
	else if (v === 'geral') { if (!bits(n[1]) || n[2] < 50 || n[2] > 100) return 'err|Ajuste inválido.'; g.any = n; }
	else if (v === 'combo') { if (!bits(n[1]) || n[2] < 30 || n[2] > 100 || n[3] < 2 || n[3] > 4) return 'err|Ajuste inválido.'; g.combo = n; }
	else if (v === 'fav') for (const o of a[1].split(',').map(Number)) n[0] ? g.fav.add(o) : g.fav.delete(o);
	else if (v === 'lote') { const p = a[0].split(',').map(x => x.split(':').map(Number)); if (p.some(x => x.length !== 3 || x.some(y => !(y >= 0)))) return 'err|Afixo inválido.'; p.forEach(x => poe(...x)); }
	else if (v !== 'get') return 'err|Pedido desconhecido.';
	return estado();
}
ItemGuard.setTransport(servidor);
UiTheme.set?.({ theme: 'light' });
window.TEMA = (t, skin = 'ouro', title = 'serif') => { const d = document.documentElement.dataset; d.uiTheme = t; d.uiSkin = skin; d.uiTitle = title; };
TEMA('light');
Object.assign(window, { WIN: win, IG: ItemGuard, LOOT: loot });

// ---- conferência
const dorme = ms => new Promise(r => setTimeout(r, ms));
window.TESTE = async () => {
	const out = [], ok = (nome, v, x) => out.push(`${v ? 'ok  ' : 'FALHA'} ${nome}${v ? '' : ` → ${JSON.stringify(x)}`}`);
	const R = () => win.getRoot(), $ = s => R().querySelector(s), $$ = s => [...R().querySelectorAll(s)];
	const espera = () => dorme(srv.lento + 60), clica = async s => { (typeof s === 'string' ? $(s) : s).click(); await espera(); };
	const busca = async t => { const q = $('.q'); q.value = t; q.dispatchEvent(new Event('input', { bubbles: true, composed: true })); await dorme(180); return $$('.rw b').map(x => x.textContent); };
	const muda = async (el, v) => { if (v !== undefined) el.value = v; el.dispatchEvent(new Event('input', { bubbles: true, composed: true })); el.dispatchEvent(new Event('change', { bubbles: true, composed: true })); await espera(); };
	srv.zera(); srv.falha = ''; srv.antigo = false; win.close(); await dorme(20); win.open(2); await dorme(200);
	await clica('[data-fonte="monstros"]');
	const fixos = () => ['.gen[data-g="combo"]', '.tools', '#fonte', '#chips', '#dobras', '.hd', '.lote', '#det', '.ui-win-foot', '#sum b'].map(s => { const b = $(s).getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top)]; }).join(' ');
	const lugar = fixos();
	ok('abre com as quatro regras', $$('.rw').length === 4, $$('.rw').length);
	ok('conta pelo módulo que abriu', $('#from .on').textContent === 'Auto Sell' && /guardaria 46 dos/.test($('#sum').textContent), $('#sum').textContent);
	ok('220 afixos, um grupo para cada', afixos().length === 220 && afixos().every(a => a.g), afixos().length);

	// % geral
	const faixa = $('.gen[data-g="geral"] [data-gp]');
	await muda(faixa, 90);
	ok('geral em 90% gravada', g.any.join() === '1,3,90' && $('.gen[data-g="geral"] output').textContent === '90%', g.any);
	ok('geral em 90% dá uns 7 por dia', /≈ 7 por dia/.test($('.gen[data-g="geral"] [data-gd]').textContent), $('.gen[data-g="geral"] [data-gd]').textContent);
	await clica('.gen[data-g="geral"] [data-gm="2"]');
	ok('geral no Filtro de Loot', g.any.join() === '1,7,90', g.any);
	await clica('.gen[data-g="geral"] [data-gon]');
	ok('desligada guarda os módulos', g.any.join() === '0,7,90' && $('.gen[data-g="geral"] [data-gd]').textContent === 'desligada', g.any);
	await clica('.gen[data-g="geral"] [data-gon]');

	// favoritos e combinação
	await clica('[data-v="all"]');
	ok('Todos mostra 220', $$('.rw').length === 220, $$('.rw').length);
	for (const id of [17, 13, 166]) await clica(`.rw[data-id="${id}"] [data-star]`);
	ok('três favoritos', [...g.fav].sort().join() === '13,166,17' && /Favoritos 3/.test($('[data-v="fav"]').textContent), [...g.fav]);
	await clica('.gen[data-g="combo"] [data-gon]');
	await clica('.gen[data-g="combo"] [data-st="1"]');
	ok('combinação ligada com 3', g.combo.join() === '1,3,70,3', g.combo);
	await clica('.gen[data-g="combo"] [data-st="-1"]');

	// busca em português
	for (const [t, v] of [['delay', 'After Skill Delay'], ['critico', 'Critical'], ['atk chefe', 'Boss'], ['atk contra demonio', 'Demon'], ['nivel exigido', 'Required Base Level']]) { const r = await busca(t); ok(`busca "${t}"`, r.length > 0 && r.some(x => x.includes(v)), r.slice(0, 4)); }
	await busca('');

	// valor, módulo, régua
	await clica('[data-v="mine"]');
	await muda($('.rw[data-id="17"] [data-val]'), '42');
	ok('valor digitado', g.affix.get(17).join() === '42,7', g.affix.get(17));
	await muda($('.rw[data-id="17"] [data-val]'), '999');
	ok('valor acima do perfeito vira o perfeito', g.affix.get(17)[0] === 70, g.affix.get(17));
	const rul = $('.rw[data-id="17"] [data-rul]'), b = rul.getBoundingClientRect(), pt = (t, x) => new PointerEvent(t, { bubbles: true, composed: true, clientX: b.left + b.width * x, clientY: b.top + 8 });
	rul.dispatchEvent(pt('pointerdown', .9)); window.dispatchEvent(pt('pointermove', .5)); const pedidos = srv.pedidos.length, meio = $('.rw[data-id="17"] [data-val]').value;
	window.dispatchEvent(pt('pointerup', .5)); await espera();
	ok('arrastar mostra na hora e só grava ao soltar', meio === '35' && g.affix.get(17)[0] === 35 && srv.pedidos.length === pedidos + 1, [meio, g.affix.get(17)]);
	await clica('.rw[data-id="505"] [data-md="0"]'); await clica('.rw[data-id="505"] [data-md="1"]');
	ok('sem nenhum módulo sai da regra, e a linha fica no lugar até trocar de lista', !g.affix.has(505) && !!$('.rw[data-id="505"]') && /Protegidos 3/.test($('[data-v="mine"]').textContent), [...g.affix]);
	await clica('[data-v="mine"]');
	ok('ao trocar de lista a linha some', !$('.rw[data-id="505"]'));

	// seções
	await clica('[data-v="all"]');
	ok('toda seção tem afixo, nenhum afixo de fora', secoes().every(s => s.a.length) && secoes().reduce((n, s) => n + s.a.length, 0) === 220 && !secoes().some(s => s.t === 'Outros'), secoes().map(s => [s.t, s.a.length]));
	const sec = t => `.sc[data-sc="${secoes().find(s => s.t === t).s}"]`;
	ok('seção de máximos parecidos aceita número, a de máximos distantes só %', !$(`${sec('Atributos')} [data-sval]`).disabled && $(`${sec('HIT, FLEE e Perfect Dodge')} [data-sval]`).disabled, secoes().filter(s => s.misto).map(s => [s.t, s.lo, s.hi]));
	await muda($(`${sec('Atributos')} [data-sval]`), '17');
	ok('17 em todos os atributos de uma vez', [3, 4, 5, 6, 7, 8].every(i => g.affix.get(i)?.join() === '17,3') && $(`${sec('Atributos')} [data-sval]`).value === '17', [...g.affix]);
	await muda($('.rw[data-id="8"] [data-val]'), '25');
	ok('ajustar um não mexe nos outros, e a seção mostra "vários"', g.affix.get(8)[0] === 25 && g.affix.get(7)[0] === 17 && $(`${sec('Atributos')} [data-sval]`).placeholder === 'vários' && !$(`${sec('Atributos')} [data-sval]`).value, g.affix.get(8));
	await clica('.rw[data-id="8"] [data-md="0"]');
	ok('módulo só em parte da seção fica pela metade', $(`${sec('Atributos')} [data-smd="0"]`).indeterminate && !$(`${sec('Atributos')} [data-smd="1"]`).indeterminate);
	await clica(`${sec('Atributos')} [data-smd="0"]`);
	ok('marcar na seção completa todos', [3, 8].every(i => g.affix.get(i)[1] === 3), g.affix.get(8));
	await clica(`${sec('ATK, MATK e dano físico, em %')} [data-spc="90"]`);
	ok('90% na seção: cada um pelo seu máximo, e quem tinha módulos fica com eles', g.affix.get(13).join() === '18,7' && g.affix.get(14).join() === '18,3' && g.affix.get(219).join() === '20,3', [13, 14, 219].map(i => g.affix.get(i)));
	await clica('.ui-wtoast button');
	ok('desfazer da seção', g.affix.get(13).join() === '15,7' && !g.affix.has(14), g.affix.get(13));
	const alto = $('#rows').scrollHeight;
	await clica(`${sec('Atributos')} .dobra`);
	ok('recolher esconde só as linhas da seção', $('#rows').scrollHeight < alto && !$('.rw[data-id="3"]') && !!$('.rw[data-id="17"]'));
	await busca('agi');
	ok('a busca acha mesmo na seção recolhida', !!$('.rw[data-id="4"]'));
	await busca('');
	await clica('#dobras');
	ok('recolher todas deixa só os títulos', $$('.rw').length === 0 && $$('.sc').length === secoes().length, $$('.rw').length);
	await clica('#dobras');
	ok('abrir todas', $$('.rw').length === 220, $$('.rw').length);
	for (const i of [3, 4, 5, 6, 7, 8]) g.affix.delete(i);
	await ItemGuard.load();

	// caixas e monstros
	const mon = $('#sum').textContent;
	await clica('[data-fonte="caixas"]');
	ok('caixas contam separado', /das 1\.500 peças que saíram de caixas em 9 dias/.test($('#sum').textContent) && $('#sum').textContent !== mon && /de 1\.500/.test($('.gen[data-g="geral"] [data-gd]').textContent), $('#sum').textContent);
	await clica('.rw[data-id="17"] .nm');
	const nos = $$('.his em').map(x => +x.textContent || 0), faixas = $$('.his small').map(x => x.textContent);
	ok('gráfico com faixa e quantidade à vista', faixas[0] === '1–9' && faixas.at(-1) === '64–70' && nos.reduce((a, b) => a + b, 0) === +$('.sayt').textContent.match(/^\d+/)[0], [faixas, nos]);
	await clica('[data-from="2"]');
	ok('Filtro de Loot só conta monstro', $('#fonte .on').textContent === 'Monstros' && $('[data-fonte="caixas"]').disabled);
	await clica('[data-from="1"]');
	await clica('[data-fonte="monstros"]');
	const trilho = $('[data-arr] .b'), tb = trilho.getBoundingClientRect(), tp = (t, x) => new PointerEvent(t, { bubbles: true, composed: true, clientX: tb.left + tb.width * x, clientY: tb.top + 3 });
	trilho.dispatchEvent(tp('pointerdown', .5));
	window.dispatchEvent(tp('pointermove', .6));
	window.dispatchEvent(tp('pointerup', .6));
	await espera();
	ok('arrastar a linha do painel muda o valor', g.affix.get(17)[0] === 42, g.affix.get(17));

	// lote com desfazer
	await clica('[data-v="all"]'); await clica('[data-gr="esp"]');
	await busca('element');
	const fx = $$('.rw').length; $('#all').checked = true; $('#all').dispatchEvent(new Event('change', { bubbles: true, composed: true }));
	await clica('#lgo');
	ok('efeito fixo não entra no lote', fx === 20 && !srv.pedidos.at(-1).startsWith('lote'), srv.pedidos.at(-1));
	await busca('');
	await clica('[data-gr="atr"]'); $('#all').checked = true; $('#all').dispatchEvent(new Event('change', { bubbles: true, composed: true }));
	const antes = g.affix.size; await clica('#lgo');
	ok('lote em 90% nos seis atributos', [3, 4, 5, 6, 7, 8].every(i => g.affix.get(i)?.join() === '27,3'), [...g.affix]);
	ok('botão Desfazer no aviso', !!$('.ui-wtoast button'), R().querySelector('.ui-wtoast')?.outerHTML);
	await clica('.ui-wtoast button');
	ok('desfazer volta como estava', g.affix.size === antes, [...g.affix]);
	await clica('[data-gr="todos"]');

	// item inteiro
	await clica('[data-tab="it"]'); await clica('[data-kafra="1"]'); await clica('[data-carta]');
	ok('item inteiro grava', g.kafra === 1 && g.card === 0, [g.kafra, g.card]);
	await clica('[data-tab="af"]');
	ok('nada saiu do lugar', fixos() === lugar, [lugar, fixos()]);

	// falhas
	srv.falha = 'Sem resposta do servidor.'; await clica('.gen[data-g="geral"] [data-gon]');
	ok('falha avisa e a tela volta', $('.ui-wtoast.bad') && $('.gen[data-g="geral"] [data-gon]').checked, $('.ui-wtoast')?.textContent);
	srv.falha = '';

	// motivos: a mesma conta do servidor, item por item
	const r = { any: ItemGuard.anyRule(), combo: ItemGuard.comboRule(), favs: ItemGuard.favs(), lista: new Map(ItemGuard.affixRules().map(x => [x.opt, x])) }, H = await ItemGuard.history();
	const item = it => ({ type: 4, index: 5, Options: [null, ...it.map(([index, value]) => ({ index, value }))] });
	for (const f of ['monstros', 'caixas']) for (const mod of [1, 2, 4]) { const a = conta(H[f].itens, r, mod).todos, c = H[f].itens.filter(it => ItemGuard.reasons(item(it), mod).length).length; ok(`a conta da janela bate com os motivos do item (${f}, módulo ${mod})`, a === c && a > 0, [a, c]); }
	ok('corte do servidor: 90% de 20 = 18; 90% de 26 = 24', ItemGuard.affixAt(166, 90) === 18 && ItemGuard.affixAt(41, 90) === 24 && ItemGuard.affixAt(185, 90) === 0);
	ok('máximo nunca passa do perfeito', Object.values(META).every(x => !x.top || x.top < x.ceil));

	// servidor de antes
	srv.antigo = true; await ItemGuard.load(); await espera();
	ok('servidor antigo: vale como só o perfeito', ItemGuard.anyRule().pct === 100, ItemGuard.anyRule());
	await ItemGuard.setAny({ on: true, mods: 3, pct: 90 }).then(() => ok('servidor antigo recusa com aviso', false), e => ok('servidor antigo recusa com aviso', /atualizado/.test(e.message), e.message));
	srv.antigo = false; await ItemGuard.load();
	R().ownerDocument.defaultView.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); await dorme(20);
	ok('Esc fecha', !win.__active);
	srv.zera(); await ItemGuard.load(); win.open(1); await dorme(200);
	return out.join('\n') + `\n${out.filter(x => x.startsWith('FALHA')).length} falha(s) em ${out.length}`;
};
win.open(1);
