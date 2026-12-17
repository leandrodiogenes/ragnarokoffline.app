/**
 * UI/Components/MercadoWindow/MercadoAdmin.js — Admin > Ajustes em seções (#725). Prévia aprovada:
 * ro-source/docs/mercado/admin/preview.html?aba=admin. Definições (textos, faixas, padrões): MercadoAdminCfg.js.
 *
 * Um rascunho: mexer não salva; a barra de baixo mostra as mudanças, "Ver mudanças", "Descartar" e "Salvar no servidor"
 * (um `adminset <chave> <valor>` por mudança, na fila da janela). O servidor manda o valor em uso, mín, máx e padrão.
 */
import { SECOES, SAEM } from './MercadoAdminCfg.js';

const fmt = n => Number(n || 0).toLocaleString('pt-BR');
function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; }

const ITENS = SECOES.flatMap(s => s.itens.map(i => ({ ...i, sec: s.id })));
const fmtV = (it, v) => it.tipo === 'switch' ? (v ? 'ligado' : 'desligado') : it.fmt ? it.fmt(v) : `${fmt(v)} ${it.un || ''}`.trim();

let agora = {}, rasc = {}, pads = {}, faixas = {};
let raiz = null, ctx = null;

/**
 * linhas: [{ key, val, lo, hi, custom, pad }] do pedido `admin`; rates: [comum, equip, carta, carta MVP] ×100.
 * ctx: { request, message, salvo() }
 */
export function desenha(container, linhas, rates, c) {
	ctx = c;
	agora = {}; pads = {}; faixas = {};
	for (const l of linhas) { agora[l.key] = l.val; pads[l.key] = l.pad; faixas[l.key] = [l.lo, l.hi]; }
	rasc = { ...agora };
	raiz = container;
	container.textContent = '';
	container.classList.add('adm2');
	const nav = el('div', 'mw-cats adm2-nav');
	const secs = el('div', 'adm2-secs');
	const pe = el('div', 'adm2-pe', '<span class="txt"></span><button class="mw-btn" data-pe="ver">Ver mudanças</button><button class="mw-btn" data-pe="desc">Descartar</button><button class="mw-btn buy" data-pe="salvar">Salvar no servidor</button>');
	const corpo = el('div', 'adm2-corpo');
	corpo.append(nav, secs);
	container.append(corpo, pe);
	const todas = [...SECOES, { id: 'saem', titulo: 'O que saiu' }];
	for (const s of todas) {
		const b = el('button', 'mw-cat', `<span>${s.titulo.split(':')[0]}</span><em class="n" hidden></em>`);
		b.dataset.sec = s.id;
		b.addEventListener('click', () => {
			// rola só a lista de seções: scrollIntoView rolava também a página do jogo (barra preta, UI fora da tela)
			const alvo = secs.querySelector(`[data-s="${s.id}"]`);
			if (alvo) secs.scrollTop += alvo.getBoundingClientRect().top - secs.getBoundingClientRect().top;
		});
		nav.append(b);
	}
	for (const s of SECOES) {
		const d = el('div', 'adm2-sec');
		d.dataset.s = s.id;
		d.append(el('div', 'mw-sectitle', `<span>${s.titulo}</span><em data-cont></em>`), el('p', 'adm2-intro', s.intro));
		if (s.leitura && rates) {
			const nomes = [['Item drops', 'etc., cura e usáveis'], ['Equipment drops', 'armas, armaduras, shadow'], ['Card drops', 'carta de monstro comum e chefe'], ['MVP card drops', 'carta que cai de MVP']];
			d.append(el('p', 'adm2-intro adm2-leve', '<b>Rates de drop do servidor</b> (só leitura; mudam em Configurações do app → Rates). O mundo fake usa estes:'),
				el('div', 'adm2-rates', nomes.map(([n, x], i) => `<div class="mw-box"><small>${n}</small><b>${(rates[i] || 0) / 100}x</b><span>${x}</span></div>`).join('')));
		}
		for (const it of s.itens) if (it.k in agora) d.append(linha(it));
		secs.append(d);
	}
	const sa = el('div', 'adm2-sec');
	sa.dataset.s = 'saem';
	sa.append(el('div', 'mw-sectitle', '<span>O que saiu nesta versão</span>'),
		el('p', 'adm2-intro', 'Estes ajustes deixaram de existir: agora quem vende é quem dropa no mundo fake. Os valores antigos ficam guardados, mas não são mais lidos.'),
		el('ul', 'adm2-saem', SAEM.map(([, n, p]) => `<li><b>${n}</b>: ${p}.</li>`).join('')));
	secs.append(sa);
	// a seção visível fica marcada no menu
	secs.addEventListener('scroll', () => {
		const topo = secs.getBoundingClientRect().top + 30;
		let atual = null;
		for (const x of secs.querySelectorAll('.adm2-sec')) if (x.getBoundingClientRect().top <= topo) atual = x.dataset.s;
		nav.querySelectorAll('[data-sec]').forEach(b => b.classList.toggle('on', b.dataset.sec === (atual || 'mundo')));
	}, { passive: true });
	pe.querySelector('[data-pe="ver"]').addEventListener('click', () => dialogo('Mudanças não salvas', lista(), [['Fechar', '']]));
	pe.querySelector('[data-pe="desc"]').addEventListener('click', () => dialogo('Descartar as mudanças?', '<p>O rascunho volta a ser o que está valendo no servidor.</p>', [['Cancelar', ''], ['Descartar', 'buy', () => { rasc = { ...agora }; ITENS.forEach(i => pinta(i.k)); rodape(); }]]));
	pe.querySelector('[data-pe="salvar"]').addEventListener('click', () => dialogo('Salvar no servidor?', lista(), [['Cancelar', ''], ['Salvar', 'buy', salva]]));
	ITENS.forEach(i => pinta(i.k));
	rodape();
	nav.querySelector('[data-sec]')?.classList.add('on');
}

function linha(it) {
	const r = el('div', 'adm2-row');
	r.dataset.k = it.k;
	const [lo, hi] = faixas[it.k] || [it.min, it.max];
	const ctl = it.tipo === 'switch' ? '<label class="mw-check"><input type="checkbox"> <span data-sw></span></label>'
		: `<input class="v" type="number" min="${lo}" max="${hi}" step="${it.passo || 1}"><span class="un">${it.un || ''}</span>`;
	r.innerHTML = `<div><span class="nome">${it.nome}<span data-tags></span></span>${it.curto ? `<span class="curto">${it.curto}</span>` : ''}${it.longo ? `<span class="longo">${it.longo}</span>` : ''}</div>
		<div class="adm2-ctl"><span class="in">${ctl}</span><span class="meta" data-meta></span></div>`;
	const inp = r.querySelector('input');
	inp.addEventListener('keydown', e => e.stopPropagation());
	if (it.tipo === 'switch') inp.addEventListener('change', () => set(it.k, inp.checked ? 1 : 0));
	else inp.addEventListener('change', () => { const v = Math.round(+inp.value); set(it.k, Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : rasc[it.k]); });
	r.addEventListener('click', e => { const a = e.target.closest('[data-acao]'); if (a) set(it.k, a.dataset.acao === 'agora' ? agora[it.k] : pads[it.k] ?? it.pad); });
	return r;
}

function pinta(k) {
	const it = ITENS.find(i => i.k === k);
	const r = raiz?.querySelector(`.adm2-row[data-k="${k}"]`);
	if (!it || !r) return;
	const v = rasc[k], pad = pads[k] ?? it.pad;
	const inp = r.querySelector('input');
	if (it.tipo === 'switch') { inp.checked = !!v; r.querySelector('[data-sw]').textContent = v ? 'ligado' : 'desligado'; }
	else if (r.ownerDocument.activeElement !== inp && raiz.getRootNode().activeElement !== inp) inp.value = String(v);
	r.classList.toggle('mudou', v !== agora[k]);
	r.querySelector('[data-tags]').innerHTML = (agora[k] !== pad ? '<em class="aj">ajustado</em>' : '') + (v !== agora[k] ? '<em class="ms">mudança não salva</em>' : '');
	r.querySelector('[data-meta]').innerHTML = `valendo agora: <b>${fmtV(it, agora[k])}</b><br>padrão: ${fmtV(it, pad)}`
		+ (v !== agora[k] ? ' <button class="mw-btn" data-acao="agora">Desfazer</button>' : '') + (v !== pad ? ' <button class="mw-btn" data-acao="pad">Padrão</button>' : '');
}

function set(k, v) { rasc[k] = v; pinta(k); rodape(); }
const mudancas = () => ITENS.filter(i => i.k in agora && rasc[i.k] !== agora[i.k]);

function rodape() {
	const m = mudancas();
	const pe = raiz.querySelector('.adm2-pe');
	pe.querySelector('.txt').innerHTML = m.length ? `<b>${m.length} mudança${m.length > 1 ? 's' : ''} não salva${m.length > 1 ? 's' : ''}</b>` : 'Nenhuma mudança: tudo igual ao que está valendo no servidor.';
	pe.querySelectorAll('[data-pe]').forEach(b => { b.disabled = !m.length; });
	for (const s of SECOES) {
		const n = s.itens.filter(i => i.k in agora && rasc[i.k] !== agora[i.k]).length;
		const b = raiz.querySelector(`.adm2-nav [data-sec="${s.id}"] em`);
		if (b) { b.hidden = !n; b.textContent = n; }
		const c = raiz.querySelector(`[data-s="${s.id}"] [data-cont]`);
		if (c) c.textContent = n ? `${n} mudança${n > 1 ? 's' : ''}` : '';
	}
}

const lista = () => `<p>Cada linha vira um ajuste no servidor e vale na hora, sem reiniciar.</p><div class="dl-lista">${mudancas().map(i => `<div class="dl-row"><span>${i.nome}</span><span class="de">${fmtV(i, agora[i.k])}</span><span class="para">${fmtV(i, rasc[i.k])}</span></div>`).join('')}</div>`;

function dialogo(titulo, html, botoes) {
	const janela = raiz.closest('#MercadoWindow') || raiz;
	let d = janela.querySelector('.adm2-dlg');
	if (!d) { d = el('div', 'ui-dialog adm2-dlg', '<div class="box"><h3></h3><div class="c"></div><div class="acts"></div></div>'); janela.append(d); }
	d.querySelector('h3').textContent = titulo;
	d.querySelector('.c').innerHTML = html;
	const a = d.querySelector('.acts');
	a.textContent = '';
	for (const [t, cls, fn] of botoes) { const b = el('button', `mw-btn ${cls}`, t); b.addEventListener('click', () => { d.hidden = true; fn?.(); }); a.append(b); }
	d.hidden = false;
}

/** #725: todos os ajustes num pedido (`adminsetm`), quando cabe no pedido de agora (ponte por pacote, #775). */
async function salvaJunto(m) {
	const corpo = m.map(it => `${it.k}=${Math.round(rasc[it.k])}`).join(';');
	const linha = `adminsetm ${corpo}`;
	const limite = globalThis.__ponte?.limit?.('mercado') ?? 0;
	if (new TextEncoder().encode(linha).length > limite) return null;   // pelo chat não cabe: um por vez
	const r = String(await ctx.request(linha)).split('|');
	if (r[0] !== 'ok') throw new Error(r.slice(1).join('|') || 'resposta inválida');
	const erros = new Map((r[2] || '').split(';').filter(Boolean).map(e => { const i = e.indexOf('='); return [e.slice(0, i), e.slice(i + 1)]; }));
	let ok = 0;
	for (const it of m) {
		if (erros.has(it.k)) ctx.message(`${it.nome}: ${erros.get(it.k)}`, 'error');
		else { agora[it.k] = rasc[it.k]; ok++; }
	}
	return ok;
}

async function salva() {
	const m = mudancas();
	let ok = 0;
	try {
		const junto = m.length > 1 ? await salvaJunto(m) : null;
		if (junto !== null) {
			ITENS.forEach(i => pinta(i.k));
			rodape();
			if (junto) ctx.message(`${junto} ajuste(s) salvo(s) num pedido; já valem.`, 'ok');
			ctx.salvo?.();
			return;
		}
	} catch (e) { ctx.message(e.message, 'error'); return; }
	for (const it of m) {
		try {
			const r = String(await ctx.request(`adminset ${it.k} ${Math.round(rasc[it.k])}`)).split('|');
			if (r[0] === 'ok') { agora[it.k] = rasc[it.k]; ok++; } else ctx.message(`${it.nome}: ${r.slice(1).join('|')}`, 'error');
		} catch (e) { ctx.message(e.message, 'error'); }
	}
	ITENS.forEach(i => pinta(i.k));
	rodape();
	if (ok) ctx.message(`${ok} ajuste(s) salvo(s); já valem.`, 'ok');
	ctx.salvo?.();
}

export default { desenha };
