/**
 * UI/Components/MercadoWindow/MercadoItem.js — o mercado de um item (#722), dentro da MercadoWindow.
 *
 * Pedido: `@mercado <id> item <item> <página>` -> "ok|{json}" (motor nativo, midgard/mercado.cpp → json_item):
 *   P, V, npc, piso, lam (aparece/dia), D (comerciantes/dia), t (horas da época, agora)
 *   a  [[preço, qtd, desde(h), anúncio, pessoa]]   anúncios fake (os seus vêm à parte, nas ofertas)
 *   b  [[preço, qtd, desde(h), vale até(h)]]       ordens fake
 *   d  [[dia, média, mín, máx, vendidos, anunciados]]  resumo dos últimos 90 dias
 *   e  [[h, tipo, preço, qtd, quem]]  eventos, mais novo primeiro (100 por página); en = total
 *      tipo 0 venda, 1 anúncio, 2 retirado, 3 ordem aberta; quem 1 comerciante, 2 ordem, 3 sua ordem, 4 você
 *
 * Usado em: Comprar → detalhe (painel embaixo das ofertas, com divisória) e Vender (resumo no quadro do item).
 * Prévia aprovada: ro-source/docs/mercado/admin/preview.html (?item=4320).
 *
 * Memória (#1017): a aba, o período do gráfico (7/30/90) e o filtro do Histórico ficam lembrados POR CONTEXTO
 * (`ctx.contexto`: 'comprar', 'vender', 'gerenciar', 'rapido'...), em Preferences 'MercadoItem'. Assim quem
 * olha vários itens no Vender continua em "Querem comprar" sem trocar a cada item. `ctx.aba` explícito vence.
 */
import Preferences from 'Core/Preferences.js';

const memo = Preferences.get('MercadoItem', { ctx: {} }, 1.0);
if (!memo.ctx || typeof memo.ctx !== 'object') memo.ctx = {};
const ABAS = ['preco', 'ordens', 'd30', 'hist'], DIAS = [7, 30, 90], FILTROS = ['tudo', '0', '1', '3', 'seus'];
/** Memória de um contexto: { aba, dias, filtro } com valores sempre válidos. */
function lembrado(nome) {
	const m = memo.ctx[nome] || {};
	return {
		aba: ABAS.includes(m.aba) ? m.aba : 'preco',
		dias: DIAS.includes(m.dias) ? m.dias : 30,
		filtro: FILTROS.includes(m.filtro) ? m.filtro : 'tudo',
	};
}
function lembra(nome, campo, valor) {
	const m = memo.ctx[nome] || (memo.ctx[nome] = {});
	if (m[campo] === valor) return;
	m[campo] = valor;
	memo.save?.();
}

const fmt = n => Number(n || 0).toLocaleString('pt-BR');
const z = n => `${fmt(Math.round(n))} z`;
const dec = (v, n = 1) => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: n, maximumFractionDigits: n });
const pct = v => `${Math.round(v * 100)}%`;
const curto = v => v >= 1e9 ? `${dec(v / 1e9)} bi` : v >= 1e6 ? `${dec(v / 1e6)} mi` : v >= 1e4 ? `${fmt(Math.round(v / 1e3))} mil` : fmt(Math.round(v));

function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; }

export async function pedeItem(request, id, pagina = 0) {
	const r = String(await request(`item ${id} ${pagina}`, 20000));
	const i = r.indexOf('|');
	if (r.slice(0, i) !== 'ok') throw new Error(r.slice(i + 1) || 'Resposta inválida.');
	const corpo = r.slice(i + 1);
	// motor desligado: "ok|err|..." (o NPC embrulha a resposta do motor)
	if (corpo.startsWith('err|')) throw new Error(corpo.slice(4));
	try { return JSON.parse(corpo || '{}'); } catch (e) { throw new Error('O mercado deste item não respondeu direito. Tente de novo.'); }
}

const hoje = m => Math.floor(m.t / 24);
export function aparece(lam) { return !lam ? 'quase nunca' : lam >= 1 ? `~${dec(lam, lam >= 10 ? 0 : 1)} por dia` : `~${dec(lam * 30)} por mês`; }
function quando(m, h) { const d = m.t - h; return d < 1 ? `há ${Math.max(1, Math.round(d * 60))} min` : d < 24 ? `há ${Math.round(d)} h` : d < 48 ? 'ontem' : `há ${Math.round(d / 24)} dias`; }
const duracao = h => h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : h < 24 ? `${Math.round(h)} h` : `${dec(h / 24)} dias`;

/** Resumo de n dias (vendidos, média, faixa) a partir do resumo diário. */
export function semana(m, n = 7) {
	const h = hoje(m), ds = (m.d || []).filter(d => d[0] > h - n && d[0] <= h);
	const q = ds.reduce((s, d) => s + d[4], 0), soma = ds.reduce((s, d) => s + d[1] * d[4], 0);
	const ant = (m.d || []).filter(d => d[0] > h - 2 * n && d[0] <= h - n);
	const qa = ant.reduce((s, d) => s + d[4], 0), sa = ant.reduce((s, d) => s + d[1] * d[4], 0);
	const com = ds.filter(d => d[4]);
	return { q, media: q ? soma / q : 0, ant: qa ? sa / qa : 0, min: com.length ? Math.min(...com.map(d => d[2])) : 0, max: com.length ? Math.max(...com.map(d => d[3])) : 0 };
}

// ----------------------------------------------------------------- gráfico (preço por dia + volume, dois gráficos, um eixo cada)
export function grafico(m, dias, dica, mini = false) {
	const h = hoje(m), por = new Map((m.d || []).map(d => [d[0], d]));
	const ds = [];
	for (let i = dias - 1; i >= 0; i--) { const d = por.get(h - i); ds.push(d ? { media: d[1], min: d[2], max: d[3], q: d[4], an: d[5] } : { media: 0, min: 0, max: 0, q: 0, an: 0 }); }
	const box = el('div', 'mk-graf');
	const vals = ds.filter(d => d.q).flatMap(d => [d.min, d.max]);
	if (!vals.length) { box.append(el('div', 'mw-empty', 'Nenhuma venda neste período.')); return box; }
	const W = mini ? 280 : 900, H1 = mini ? 70 : 170, H2 = mini ? 24 : 60, ml = mini ? 4 : 58, mr = mini ? 4 : 12, mt = 8, gap = mini ? 6 : 16;
	const lo = Math.min(...vals) * 0.95, hi = Math.max(...vals) * 1.05, bw = (W - ml - mr) / dias;
	const X = i => ml + (i + 0.5) * bw, Y = v => mt + (1 - (v - lo) / (hi - lo || 1)) * (H1 - mt - 10);
	const vmax = Math.max(...ds.map(d => d.q), 1), y2 = H1 + gap, Yv = q => y2 + H2 - q / vmax * H2;
	// linha cheia só entre dias de venda seguidos; a tracejada liga todos os dias com venda (a tendência, sem inventar venda no vazio)
	let path = '', todos = '', ant = false;
	ds.forEach((d, i) => {
		if (!d.q) { ant = false; return; }
		const p = `${X(i).toFixed(1)},${Y(d.media).toFixed(1)}`;
		path += `${ant ? 'L' : 'M'}${p}`; todos += `${todos ? 'L' : 'M'}${p}`; ant = true;
	});
	const comVenda = ds.filter(d => d.q).length, poucos = comVenda <= 12, rPt = poucos ? 4.5 : 3;
	const marcas = dias === 7 ? [0, 3, 6] : dias === 30 ? [0, 9, 19, 29] : [0, 29, 59, 89];
	box.innerHTML = `<svg class="mk-svg" viewBox="0 0 ${W} ${y2 + H2 + (mini ? 2 : 16)}" role="img" aria-label="Preço e vendas por dia">
		${mini ? '' : [lo, (lo + hi) / 2, hi].map(v => `<line class="grade" x1="${ml}" x2="${W - mr}" y1="${Y(v)}" y2="${Y(v)}"/><text class="eixo" x="${ml - 6}" y="${Y(v) + 3}" text-anchor="end">${curto(v)}</text>`).join('')}
		${ds.map((d, i) => d.q && d.max > d.min ? `<rect class="faixa" x="${X(i) - Math.max(1.5, bw * 0.3)}" y="${Y(d.max)}" width="${Math.max(3, bw * 0.6)}" height="${Math.max(2, Y(d.min) - Y(d.max))}" rx="2"/>` : '').join('')}
		<path class="linha-gap" d="${todos}"/><path class="linha" d="${path}"/>${(dias <= 30 || poucos) && !mini ? ds.map((d, i) => d.q ? `<circle class="pt" cx="${X(i)}" cy="${Y(d.media)}" r="${rPt}"/>` : '').join('') : ''}
		<line class="grade" x1="${ml}" x2="${W - mr}" y1="${y2 + H2}" y2="${y2 + H2}"/>
		${mini ? '' : `<text class="eixo" x="${ml - 6}" y="${y2 + 8}" text-anchor="end">${fmt(vmax)}</text><text class="eixo" x="${ml}" y="${y2 - 4}">vendidos por dia</text>`}
		${ds.map((d, i) => d.q ? `<rect class="vol" x="${X(i) - bw * 0.35}" y="${Yv(d.q)}" width="${Math.max(1.5, bw * 0.7)}" height="${Math.max(1, y2 + H2 - Yv(d.q))}" rx="1.5"/>` : '').join('')}
		${mini ? '' : marcas.map(i => `<text class="eixo" x="${X(i)}" y="${y2 + H2 + 12}" text-anchor="middle">${i === dias - 1 ? 'hoje' : `há ${dias - 1 - i} d`}</text>`).join('')}
		<line class="mira" x1="0" x2="0" y1="${mt}" y2="${y2 + H2}" visibility="hidden"/><rect x="${ml}" y="0" width="${W - ml - mr}" height="${y2 + H2}" fill="transparent" data-hit/></svg>`;
	if (dica) {
		const svg = box.firstElementChild, mira = svg.querySelector('.mira'), hit = svg.querySelector('[data-hit]');
		hit.addEventListener('mousemove', ev => {
			const b = svg.getBoundingClientRect(), i = Math.max(0, Math.min(dias - 1, Math.floor(((ev.clientX - b.left) / b.width * W - ml) / bw))), x = ds[i];
			mira.setAttribute('x1', X(i)); mira.setAttribute('x2', X(i)); mira.setAttribute('visibility', 'visible');
			dica.mostra(ev, `<b>${i === dias - 1 ? 'Hoje' : `Há ${dias - 1 - i} dia(s)`}</b><br>${x.q ? `Preço médio <b>${z(x.media)}</b><br>Menor ${z(x.min)} · maior ${z(x.max)}<br>Vendidos <b>${fmt(x.q)}</b>` : 'Nenhuma venda'}<br>Anunciados ${fmt(x.an)}`);
		});
		hit.addEventListener('mouseleave', () => { mira.setAttribute('visibility', 'hidden'); dica.some(); });
	}
	return box;
}

const caixa = (rot, v, s = '') => `<div class="mw-box"><small>${rot}</small><b>${v}</b>${s ? `<span>${s}</span>` : ''}</div>`;

/** Dica que segue o mouse, DENTRO da janela (z-index >= 100: acima das barras de rolagem). */
export function dicaDe(janela) {
	let d = janela.querySelector('.mk-dica');
	if (!d) { d = el('div', 'mk-dica'); d.hidden = true; janela.append(d); }
	return {
		mostra(ev, html) {
			d.innerHTML = html; d.hidden = false;
			const r = janela.getBoundingClientRect(), sc = r.width / janela.offsetWidth || 1;
			let x = (ev.clientX - r.left) / sc + 26, y = (ev.clientY - r.top) / sc + 30;
			if (x + d.offsetWidth > janela.offsetWidth - 6) x = (ev.clientX - r.left) / sc - d.offsetWidth - 12;
			if (y + d.offsetHeight > janela.offsetHeight - 6) y = (ev.clientY - r.top) / sc - d.offsetHeight - 12;
			d.style.left = `${x}px`; d.style.top = `${y}px`;
		},
		some() { d.hidden = true; },
	};
}

// ----------------------------------------------------------------- painel do detalhe (Comprar)
/**
 * Monta (ou remonta) o painel embaixo das ofertas. `ctx` = { request, janela, altura, salvaAltura(h), aba }.
 * `ctx.embutido`: sem divisória própria, ocupa o contêiner inteiro (Vender, #744). `ctx.fechar`: mostra o botão Fechar.
 * `ctx.contexto`: onde a aba/período/filtro ficam lembrados (#1017). `ctx.dados`: o JSON do item já pedido (não pede de novo).
 * Devolve { m, mostra(aba) } quando os dados chegam.
 */
export async function painel(detail, id, ctx) {
	detail.querySelector('.mk')?.remove();
	detail.querySelector('.mk-split')?.remove();
	const split = el('div', 'mw-split mk-split'); split.title = 'Arraste para mudar a altura do mercado do item (clique duplo: padrão)';
	const mk = el('div', ctx.embutido ? 'mk mk-emb' : 'mk');
	if (!ctx.embutido) mk.style.height = `${ctx.altura || 300}px`;
	mk.innerHTML = `<div class="mw-sectitle"><span>Mercado do item <small>o que está acontecendo com ele: os seus negócios e os do mercado</small></span>
		<button class="mw-sub" data-mk="preco">Preço e vendas</button><button class="mw-sub" data-mk="ordens">Querem comprar<em></em></button>
		<button class="mw-sub" data-mk="d30">Últimos 30 dias</button><button class="mw-sub" data-mk="hist">Histórico</button></div>
		<div class="mk-body"><div class="mw-empty">Carregando o mercado do item…</div></div>`;
	if (ctx.titulo) mk.querySelector('.mw-sectitle > span').innerHTML = ctx.titulo;
	if (ctx.fechar) {
		const x = el('button', 'mw-btn mk-fechar', ctx.fecharTexto || 'Fechar ×');
		x.title = 'Fechar o mercado do item';
		x.onclick = () => ctx.fechar();
		mk.querySelector('.mw-sectitle').append(x);
	}
	if (ctx.embutido) { detail.append(mk); return carregaPainel(mk, id, ctx); }
	detail.append(split, mk);
	split.addEventListener('mousedown', e => {
		e.preventDefault(); e.stopImmediatePropagation();
		const sc = ctx.janela.getBoundingClientRect().width / ctx.janela.offsetWidth || 1;
		const sy = e.clientY, sh = mk.offsetHeight, max = detail.offsetHeight - 150;
		const mv = ev => { mk.style.height = `${Math.max(110, Math.min(max, sh - (ev.clientY - sy) / sc))}px`; };
		const up = () => { document.removeEventListener('mousemove', mv, true); document.removeEventListener('mouseup', up, true); ctx.salvaAltura?.(mk.offsetHeight); };
		document.addEventListener('mousemove', mv, true); document.addEventListener('mouseup', up, true);
	});
	split.addEventListener('dblclick', () => { mk.style.height = '300px'; ctx.salvaAltura?.(300); });
	return carregaPainel(mk, id, ctx);
}

async function carregaPainel(mk, id, ctx) {
	const dica = dicaDe(ctx.janela);
	const corpo = mk.querySelector('.mk-body');
	let m;
	// ctx.dados: o JSON já pedido por quem abriu (janela Mercado do item, #1021), sem pedir de novo a cada troca de aba
	try { m = ctx.dados || await pedeItem(ctx.request, id, 0); } catch (e) { corpo.innerHTML = `<div class="mw-empty">${e.message}</div>`; return null; }
	if (!m || !m.P) { corpo.innerHTML = '<div class="mw-empty">O mercado ainda não tem dados deste item.</div>'; return null; }
	mk.querySelector('[data-mk="ordens"] em').textContent = (m.b || []).length;
	let pag = 0;
	const nome = ctx.contexto || 'comprar';
	const mostra = t => {
		mk.querySelectorAll('[data-mk]').forEach(b => b.classList.toggle('on', b.dataset.mk === t));
		corpo.innerHTML = '';
		if (t === 'preco') corpo.append(abaPreco(m, dica, nome));
		else if (t === 'ordens') corpo.innerHTML = abaOrdens(m);
		else if (t === 'd30') corpo.innerHTML = abaD30(m);
		else corpo.append(abaHist(m, async () => { pag++; const mais = await pedeItem(ctx.request, id, pag); const ja = new Set(m.e.map(e => e.join('|'))); m.e = m.e.concat((mais.e || []).filter(e => !ja.has(e.join('|')))); return mais.e?.length || 0; }, nome));
	};
	// #1017: só o clique do jogador grava; abrir numa aba pedida (ctx.aba) não muda a memória
	mk.querySelectorAll('[data-mk]').forEach(b => b.onclick = () => { lembra(nome, 'aba', b.dataset.mk); mostra(b.dataset.mk); });
	mostra(ABAS.includes(ctx.aba) ? ctx.aba : lembrado(nome).aba);
	return { m, mostra };
}

function abaPreco(m, dica, nome) {
	const dias0 = lembrado(nome).dias;
	const d = el('div');
	const s = semana(m), v = s.media && s.ant ? s.media / s.ant - 1 : null;
	const asks = m.a || [], bids = m.b || [];
	d.innerHTML = `<div class="mk-boxes">
		${caixa('Preço de mercado', z(m.P), v == null ? 'sem vendas para comparar' : `<span class="${v >= 0 ? 'up' : 'down'}">${v >= 0 ? '▲' : '▼'} ${pct(Math.abs(v))}</span> na semana`)}
		${caixa('Vendidos em 7 dias', s.q ? fmt(s.q) : 'nenhum', s.media ? `média ${z(s.media)}` : '')}
		${caixa('Faixa em 7 dias', s.min ? `${curto(s.min)} – ${curto(s.max)}` : '—', 'menor e maior venda')}
		${caixa('À venda agora', asks.length ? fmt(asks.reduce((x, a) => x + a[1], 0)) : 'nada', asks.length ? `a partir de ${z(asks[0][0])}` : 'ninguém anunciando')}
		${caixa('Querem comprar', bids.length ? fmt(bids.reduce((x, b) => x + b[1], 0)) : 'ninguém', bids.length ? `até ${z(bids[0][0])}` : 'sem ordens abertas')}
		${caixa('Aparecem no mundo', aparece(m.lam), `${dec(m.D)} comerciantes procuram por dia`)}
	</div>
	<div class="mw-sectitle mk-sub"><span>Preço e vendas por dia</span><span class="mk-per">${DIAS.map(n => `<button class="mw-sub${n === dias0 ? ' on' : ''}" data-d="${n}">${n} dias</button>`).join('')}</span></div>
	<div data-g></div>
	<p class="mk-nota">Ponto: preço médio das vendas do dia · linha cheia: dias seguidos com venda · tracejado: ligação entre vendas com dias vazios no meio · faixa clara: menor e maior venda (quando o dia teve mais de uma) · barras: quantidade vendida (comerciantes, ordens e você). Passe o mouse para ver o dia.</p>`;
	const g = d.querySelector('[data-g]');
	const desenha = n => { g.innerHTML = ''; g.append(grafico(m, n, dica)); };
	d.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { d.querySelectorAll('[data-d]').forEach(x => x.classList.toggle('on', x === b)); lembra(nome, 'dias', +b.dataset.d); desenha(+b.dataset.d); });
	desenha(dias0);
	return d;
}

function abaOrdens(m) {
	const bids = m.b || [];
	if (!bids.length) return '<div class="mw-empty">Ninguém quer comprar agora. Quem dropar este item vai anunciar ou vender para a primeira ordem que aparecer.</div>';
	return `<p class="mk-nota">Quem dropa vende primeiro para a ordem mais alta (empate: a mais antiga). Uma ordem sua acima destas leva a próxima que aparecer.</p>
		<div class="mk-bhead"><span>Paga por unidade</span><span>Qtd</span><span>Aberta</span><span>Vale até</span></div>
		${bids.map(b => `<div class="mk-brow"><span class="mw-price">${z(b[0])}</span><span>${fmt(b[1])}</span><span class="q">${quando(m, b[2])}</span><span class="q">mais ${duracao(b[3] - m.t)}</span></div>`).join('')}`;
}

function abaD30(m) {
	const h = hoje(m), ds = (m.d || []).filter(d => d[0] > h - 30);
	const vend = ds.reduce((s, d) => s + d[4], 0), anun = ds.reduce((s, d) => s + d[5], 0);
	const ini = m.t - 30 * 24, ev = (m.e || []).filter(e => e[0] >= ini);
	const cobre = (m.en || 0) <= (m.e || []).length || (m.e || []).some(e => e[0] < ini);
	const u = f => ev.filter(f).reduce((s, e) => s + e[3], 0);
	const vC = u(e => e[1] === 0 && e[4] === 1), vO = u(e => e[1] === 0 && e[4] === 2), ret = u(e => e[1] === 2);
	if (!cobre) return `<div class="mk-30">${caixa('Anunciados', fmt(anun))}${caixa('Vendidos', fmt(vend), 'comerciantes, ordens e você')}</div>
		<p class="mk-nota">Muito movimento: o detalhe por destino está no Histórico.</p>`;
	return `<div class="mk-30">
		${caixa('Chegaram ao Mercado', fmt(anun + vO), 'anunciados + vendidos direto para ordens')}
		${caixa('Ficaram à venda', fmt(anun))}
		${caixa('Comprados por comerciantes', fmt(vC), vC ? '<b>estes você podia ter comprado</b>' : '')}
		${caixa('Foram direto para ordens', fmt(vO), 'nem chegaram a ser anunciados')}
		${caixa('Anúncios retirados', fmt(ret), 'o vendedor desistiu')}</div>
		<p class="mk-nota">"Comprados por comerciantes" ficaram na lista e você perdeu. Os que "foram direto para ordens" só uma ordem de compra sua (mais alta que as outras) pega.</p>`;
}

function abaHist(m, maisFn, nome) {
	const d = el('div');
	const NOME = ['Vendido', 'Anunciado', 'Anúncio retirado', 'Ordem de compra aberta'];
	const QUEM = ['', 'a um comerciante', 'para uma ordem de compra', 'para a SUA ordem', '(você)'];
	let f = lembrado(nome).filtro;
	d.innerHTML = `<div class="mk-filtro">${[['tudo', 'Tudo'], ['0', 'Vendas'], ['1', 'Anúncios'], ['3', 'Ordens'], ['seus', 'Seus']].map(([k, t]) => `<button class="mw-sub${k === f ? ' on' : ''}" data-f="${k}">${t}</button>`).join('')}</div>
		<div class="mk-hhead"><span>Quando</span><span>O quê</span><span>Qtd</span><span>Preço un.</span><span>Total</span></div><div data-l></div>`;
	const desenha = () => {
		const l = (m.e || []).filter(e => f === 'tudo' || (f === 'seus' ? e[4] >= 3 : String(e[1]) === f));
		const lista = d.querySelector('[data-l]');
		lista.innerHTML = l.length ? l.map(e => `<div class="mk-hrow t${e[1]}"><span class="q">${quando(m, e[0])}</span><span>${NOME[e[1]]}${e[1] === 0 ? ` ${QUEM[e[4]] || ''}` : e[4] === 4 ? ' (seu)' : ''}</span><span>${fmt(e[3])}</span><span class="mw-price">${z(e[2])}</span><span>${e[3] > 1 ? z(e[2] * e[3]) : ''}</span></div>`).join('')
			: `<div class="mw-empty">${f === 'seus' ? 'Nenhum negócio seu com este item nos últimos 90 dias.' : 'Nada nos últimos 90 dias.'}</div>`;
		if ((m.e || []).length < (m.en || 0)) {
			const b = el('button', 'mw-btn mk-mais', 'Mais antigos');
			b.onclick = async () => { b.disabled = true; await maisFn(); desenha(); };
			lista.append(b);
		}
	};
	d.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { f = b.dataset.f; lembra(nome, 'filtro', f); d.querySelectorAll('[data-f]').forEach(x => x.classList.toggle('on', x === b)); desenha(); });
	desenha();
	return d;
}

// ----------------------------------------------------------------- Vender: resumo no quadro do item
/** Resumo para o formulário de venda. `abrir()` abre o mercado do item embaixo (#744). Devolve { fila(preço) }. */
export async function resumoVenda(box, id, ctx) {
	box.querySelector('.mw-sf-mk')?.remove();
	const mk = el('div', 'mw-sf-mk', '<span class="mk-nota">Carregando o mercado do item…</span>');
	box.append(mk);
	let m;
	try { m = await pedeItem(ctx.request, id, 0); } catch (e) { mk.innerHTML = `<span>${e.message}</span>`; return { fila() {} }; }
	if (!m || !m.P) { mk.remove(); return { fila() {} }; }
	const s = semana(m), asks = m.a || [], bids = m.b || [];
	mk.innerHTML = `<span>Vendidos em 7 dias: <b>${s.q ? fmt(s.q) : 'nenhum'}</b>${s.media ? ` · média <b>${z(s.media)}</b>` : ''}</span>
		<span>À venda agora: <b>${asks.length ? `${asks.length} anúncio(s)` : 'nada'}</b>${asks.length ? `, a partir de ${z(asks[0][0])}` : ''}</span>
		<span>Últimos 30 dias:</span><div data-mini></div><span class="mw-sf-fila" data-fila></span>`;
	mk.querySelector('[data-mini]').append(grafico(m, 30, null, true));
	const ver = el('button', 'mw-btn', 'Ver o mercado do item ›');
	ver.title = 'Abre embaixo o mercado do item: preço por dia, quem quer comprar e o histórico de negócios';
	ver.onclick = () => ctx.abrir?.();
	mk.append(ver);
	const fila = (p, refinado) => { mk.querySelector('[data-fila]').innerHTML = filaVenda(m, p, refinado); };
	return { fila, m };
}

/** Onde um anúncio a `p` fica na fila do item (HTML curto). Usado no Vender e na janela Mercado do item (#1020). */
export function filaVenda(m, p, refinado = false) {   // refinado: não vai para ordem de compra
	const asks = m?.a || [], bids = m?.b || [];
	const antes = asks.filter(a => a[0] < p).length;
	return !refinado && bids.length && p <= bids[0][0] ? `Há uma ordem pagando ${z(bids[0][0])}: vender para ela é na hora.` :
		antes ? `<b>${antes}</b> anúncio(s) mais barato(s) na sua frente: os comerciantes levam o mais barato primeiro.` : 'Você fica com o <b>mais barato</b>: o próximo comerciante que puder pagar leva o seu.';
}

export default { pedeItem, painel, resumoVenda, grafico, semana, aparece, dicaDe, filaVenda };
