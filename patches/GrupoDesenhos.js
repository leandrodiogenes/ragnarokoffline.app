/**
 * Desenhos da barra do Grupo (#1749), sem nada do jogo: o GrupoWidget.js e a prévia docs/grupo-personagens/alternativas usam este mesmo
 * arquivo e o GrupoDesenhos.css. O "Clássico" continua no GrupoWidgetCard.js.
 *
 *   DESENHOS                   { id: { nome, dica, op: { opção: padrão } } }: só as opções que o desenho tem
 *   OPCOES                     { opção: [rótulo, dica] }, na ordem da janela de configuração
 *   opcoesDe(d, op)            as opções do desenho `d`, com o que o jogador mudou por cima do padrão
 *   barra(d, ctx)              o HTML da barra inteira
 *
 * ctx = { me, g (linhas do @grupoui estado, na ordem das teclas; com `falta` e `visita` como no GrupoWidgetCard), op (opcoesDe), pe (em pé),
 *   classe(job), icone(job) -> url, tecla(i), missao(id), item(id) -> url, mesa(cid) -> { espaço: { item, falta (ms), total (ms) } }, cols }
 *
 * Retrato: <canvas data-r="cid" data-w data-h data-z data-y>; quem usa pinta (CharRetrato.js) depois de pôr o HTML na página.
 * Espaço de comida: <button data-mesa="cid:espaço">, sempre os seis, vazios ou não: ninguém muda de tamanho quando um efeito começa ou acaba.
 */
import { esc, pct, curto, MODOS, LUGARES, lugarDe, ordemComSub, faltaTexto } from './GrupoWidgetCard.js';

/** Os seis espaços na ordem da barra de buffs, com a figura de cada um vazio. */
export const ORDEM = [1, 2, 3, 5, 6, 4];
export const FIGURA = {
	1: '<path d="M4 14h16a8 5 0 0 1-16 0zM7 10c0-2 2-2 2-4M12 10c0-2 2-2 2-4"/>',
	2: '<path d="M7 5h10l-1.5 14h-7zM8 10h8M14 5l2-3"/>',
	3: '<path d="M5 12h14l-2 8H7zM6 12a6 6 0 0 1 12 0M12 6V3"/>',
	4: '<path d="M10 3h4M11 3v6l-5 9a2 2 0 0 0 2 3h8a2 2 0 0 0 2-3l-5-9V3M8 15h8"/>',
	5: '<path d="M4 10c0-7 16-7 16 0zM4 14h16M5 14v3a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-3"/>',
	6: '<path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z"/>',
};
const POUCO = 5 * 60000;   // falta pouco: a cor muda, como na barra de buffs

export const DESENHOS = {
	classico: { nome: 'Clássico', dica: 'Os cartões de antes, com zeny, mochila e peso à vista', op: {} },
	a: { nome: 'Retratos', dica: 'O rosto de cada um, com a vida embaixo', op: { comida: true, onde: 'baixo', segue: true, nome: true, tecla: true, sp: true, botoes: true } },
	b: { nome: 'Barra cheia', dica: 'O cartão inteiro é a barra de vida', op: { comida: true, segue: true, tecla: false, sp: true, num: true, botoes: true } },
	c: { nome: 'Sem painel', dica: 'Texto e barras direto no jogo, sem fundo', op: { comida: true, segue: true, tecla: true, sp: true, num: false, botoes: true } },
	d: { nome: 'Placas', dica: 'Retrato, números e classe de cada um', op: { comida: true, segue: true, classe: true, tecla: true, sp: true, num: true, botoes: true } },
	e: { nome: 'Você em destaque', dica: 'Quem você joga fica grande; os outros, em retratos pequenos', op: { comida: true, mini: true, onde: 'baixo', segue: true, classe: true, nome: false, tecla: true, sp: true, num: true, botoes: true } },
};
export const OPCOES = {
	comida: ['Espaços de comida', 'Os seis espaços de Cozinha e Alquimia, mesmo vazios. Clique num deles para escolher o que dar ao personagem'],
	mini: ['Comida nos pequenos', 'Os seis espaços também em quem você não está jogando'],
	segue: ['Quem segue quem', 'O rosto ou o nome de quem ele segue'],
	nome: ['Nome', 'O nome no retrato'],
	classe: ['Classe e nível', ''],
	num: ['Números', 'HP e SP em número; na Barra cheia, a porcentagem'],
	sp: ['Barra de SP', ''],
	tecla: ['Tecla de atalho', 'Definida em Esc → Atalhos de teclado'],
	botoes: ['Botões do grupo', 'Composições, ir sozinho, chamar todos, janela do Grupo e configurar'],
};
/** Onde os espaços de comida ficam nos retratos. Embaixo e ao lado, os cartões se alinham pelo topo; em cima, pelo pé. */
export const ONDE = [['baixo', 'Embaixo'], ['cima', 'Em cima'], ['lado', 'Ao lado']];
export const opcoesDe = (d, op) => {
	const base = DESENHOS[d]?.op || {}, out = { ...base };
	for (const k of Object.keys(base)) if (op?.[k] !== undefined && typeof op[k] === typeof base[k]) out[k] = op[k];
	return out;
};

// ---------------------------------------------------------------- peças
const svg = (d, cls = '') => `<svg viewBox="0 0 24 24"${cls ? ` class="${cls}"` : ''}>${d}</svg>`;
const ELO = '<path d="M9 15l6-6M8 11l-3 3a3.500 3.500 0 0 0 5 5l3-3M16 13l3-3a3.500 3.500 0 0 0-5-5l-3 3"/>';
const MODO = [[ELO, ''], ['<path d="M4 4l13 13M20 4L7 17M14 20l6-6M4 14l6 6"/>', 'solo'], ['<path d="M8 5v14M16 5v14"/>', 'parado']];
const LUGAR = [null, ['<path d="M20 14A8.500 8.500 0 1 1 10 4a7 7 0 0 0 10 10z"/>', 'descanso'], ['<path d="M5 21V4h13l-3 4.500 3 4.500H5"/>', 'missao'], ['<path d="M7 3h10M7 21h10M8 3c0 5 8 5 8 9s-8 4-8 9M16 3c0 5-8 5-8 9s8 4 8 9"/>', 'espera']];
/** O símbolo do canto: o que ele faz. Clicar muda o modo, chama de volta ou mostra a missão (os mesmos data- do Clássico). */
function estado(m, ctx) {
	const cid = m[0], lug = lugarDe(m);
	if (m[11]) return `<span class="est caido" title="Caído">${svg('<path d="M6 6l12 12M18 6L6 18"/>')}</span>`;
	if (cid === ctx.me) return `<span class="est eu" title="Você está com este personagem">${svg('<path d="M7 4l12 8-12 8z" fill="currentColor"/>')}</span>`;
	if (lug) return `<button class="est ${LUGAR[lug][1]}" data-lugar="${cid}" data-l="${lug}" title="${esc(LUGARES[lug][3])}">${svg(LUGAR[lug][0])}</button>`;
	const v = MODO[m[12] || 0] ? m[12] || 0 : 0;
	return `<button class="est ${MODO[v][1]}" data-modo="${cid}" data-v="${v}" title="${esc(MODOS[v][0])}: ${esc(MODOS[v][1])}\nClique para mudar.">${svg(MODO[v][0])}</button>`;
}
/** Quem ele segue: o escolhido, o capitão da missão ou você (com você e no modo Seguir). null = ninguém. */
export function guiaDe(m, ctx) {
	const lug = lugarDe(m);
	if (m.falta || m[0] === ctx.me && !m[16] || m[11] || lug === 1 || lug === 3 || (m[12] || 0) !== 0) return null;
	const cid = m[16] && m[16] !== m[0] ? m[16] : lug === 2 ? 0 : ctx.me;
	return cid && cid !== m[0] ? ctx.g.find(x => x[0] === cid) || null : null;
}
const retrato = (cid, w, h, z, y, cls = '') => `<canvas class="rosto ${cls}" data-r="${cid}" data-w="${w}" data-h="${h}" data-z="${z}" data-y="${y}"></canvas>`;
const segueRosto = (m, ctx) => { const q = ctx.op.segue && guiaDe(m, ctx); return q ? `<span class="segue" title="Segue ${esc(q[1])}">${retrato(q[0], 20, 20, .62, .52)}</span>` : ''; };
const segueTexto = (m, ctx) => { const q = ctx.op.segue && guiaDe(m, ctx); return q ? `<span class="segue-t" title="Segue ${esc(q[1])}">↳ ${esc(q[1])}</span>` : ''; };
const vida = m => { const p = pct(m[5], m[6]); return m[11] ? 'morto' : p < 30 ? 'baixo' : p < 50 ? 'meio' : ''; };
const classes = (m, ctx) => `gw-m ${m[0] === ctx.me ? 'me' : ''} ${m[0] !== ctx.me && lugarDe(m) ? LUGAR[lugarDe(m)][1] : ''} ${vida(m)}`;
const hp = (m, num) => `<span class="hp" style="--v:${pct(m[5], m[6])}%"><i></i>${num ? `<span class="num">${curto(m[5])} / ${curto(m[6])}</span>` : ''}</span>`;
const sp = (m, ctx, num) => (ctx.op.sp ? `<span class="sp" style="--v:${pct(m[7], m[8])}%"><i></i>${num ? `<span class="num">${curto(m[7])} / ${curto(m[8])}</span>` : ''}</span>` : '');
const tecla = (i, ctx) => { const k = ctx.op.tecla ? ctx.tecla(i) : ''; return ctx.op.tecla ? `<span class="tec">${k ? esc(k) : i + 1}</span>` : ''; };
/** Mochila quase no limite: perto de 90% do peso ele para de atacar; sem espaço, não pega mais nada. */
function bolsa(m) {
	const p = pct(m[20], m[21]), cheia = m[19] > 0 && m[18] >= m[19];
	return p >= 85 || cheia ? `<span class="est bolsa" title="${cheia ? 'Mochila sem espaço' : `Mochila pesada: ${p}% (com 90% ele não ataca)`}">${svg('<path d="M6 8h12l1 12H5zM9 8a3 3 0 0 1 6 0"/>')}</span>` : '';
}
const minutos = ms => (ms >= 60000 ? `${Math.ceil(ms / 60000)}m` : `${Math.max(1, Math.ceil(ms / 1000))}s`);
/** Os seis espaços de comida, sempre os seis. */
function mesa(m, ctx, tempo = false) {
	const v = ctx.mesa(m[0]) || {};
	return `<span class="mesa">${ORDEM.map(k => {
		const x = v[k], url = x ? ctx.item(x.item) : '';
		return `<button class="lug${x ? ` on${x.falta < POUCO ? ' pouco' : ''}` : ''}" data-mesa="${m[0]}:${k}"${x ? ` style="--t:${pct(x.falta, x.total)}%"` : ''}>${x ? (url ? `<img alt="" draggable="false" src="${esc(url)}">` : '') : svg(FIGURA[k])}${x && tempo ? `<span>${minutos(x.falta)}</span>` : ''}</button>`;
	}).join('')}</span>`;
}
/** Quem ainda está entrando no grupo, do tamanho do cartão de verdade. */
function falta(m, d, ctx) {
	const [cid, nome, job, nv] = m, f = m.falta, tx = f.desistiu ? f.motivo || 'não conseguiu entrar' : faltaTexto(f);
	return `<div class="gw-m falta${f.desistiu ? ' parou' : ''}" data-falta="${cid}" title="${esc(nome)}: ${esc(tx)}">${d === 'a' || d === 'd' || d === 'e' ? '<span class="busto"></span>' : ''}<div class="dir"><b>${esc(nome)}</b><span class="sub">${esc(f.desistiu ? 'não voltou' : tx)}</span>${
		f.desistiu ? `<span class="acoes"><button class="est" data-retentar="${cid}" title="Tentar de novo">↻</button><button class="est" data-esquecer="${cid}" title="Tirar do grupo: ele não volta no próximo login">✕</button></span>` : ''}</div></div>`;
}

// ---------------------------------------------------------------- os cartões
const CARTAO = {
	a(m, i, ctx) {
		const o = ctx.op.onde, c = ctx.op.comida ? mesa(m, ctx) : '';
		return `<div class="${classes(m, ctx)} o-${o}" data-cid="${m[0]}">${o === 'cima' ? c : ''}<div class="pc"><span class="busto">${retrato(m[0], 68, 56, 1.15, .52)}</span>${tecla(i, ctx)}${estado(m, ctx)}${segueRosto(m, ctx)}${bolsa(m)}
			${ctx.op.nome ? `<b>${esc(m[1])}</b>` : ''}${hp(m)}${sp(m, ctx)}</div>${o === 'cima' ? '' : c}</div>`;
	},
	b(m, i, ctx) {
		return `<div class="${classes(m, ctx)}" data-cid="${m[0]}"><div class="cor">${hp(m)}<img class="cls" alt="" draggable="false" src="${esc(ctx.icone(m[2]))}"><span class="qm"><b>${esc(m[1])}</b>${ctx.op.segue ? segueTexto(m, ctx) : ''}</span>${bolsa(m)}${tecla(i, ctx)}${ctx.op.num ? `<span class="num">${m[11] ? 'caído' : `${pct(m[5], m[6])}%`}</span>` : ''}${estado(m, ctx)}</div>${sp(m, ctx)}${ctx.op.comida ? mesa(m, ctx) : ''}</div>`;
	},
	c(m, i, ctx) {
		return `<div class="${classes(m, ctx)}" data-cid="${m[0]}"><img class="cls" alt="" draggable="false" src="${esc(ctx.icone(m[2]))}"><div class="dir"><div class="l1"><b>${esc(m[1])}</b>${segueTexto(m, ctx)}<span class="vao"></span>${bolsa(m)}${tecla(i, ctx)}${estado(m, ctx)}</div>${hp(m, ctx.op.num)}${sp(m, ctx)}${ctx.op.comida ? mesa(m, ctx) : ''}</div></div>`;
	},
	d(m, i, ctx) {
		return `<div class="${classes(m, ctx)}" data-cid="${m[0]}"><span class="busto">${retrato(m[0], 66, 112, 1.4, .36)}</span><div class="dir"><div class="l1"><b>${esc(m[1])}</b>${bolsa(m)}${tecla(i, ctx)}${estado(m, ctx)}</div>
			${ctx.op.classe || ctx.op.segue ? `<span class="sub"><span>${ctx.op.classe ? `${esc(ctx.classe(m[2]))} · ${m[3]}` : ''}</span>${segueTexto(m, ctx)}</span>` : ''}${hp(m, ctx.op.num)}${sp(m, ctx)}${ctx.op.comida ? mesa(m, ctx) : ''}</div></div>`;
	},
	e(m, i, ctx) {
		const o = ctx.op.onde, c = ctx.op.mini ? mesa(m, ctx) : '';
		return `<div class="${classes(m, ctx)} o-${o}" data-cid="${m[0]}">${o === 'cima' ? c : ''}<div class="pc"><span class="busto">${retrato(m[0], 62, 46, 1.05, .56)}</span>${estado(m, ctx)}${segueRosto(m, ctx)}${bolsa(m)}
			${ctx.op.nome ? `<b>${esc(m[1])}</b>` : ''}${tecla(i, ctx)}${hp(m)}${sp(m, ctx)}</div>${o === 'cima' ? '' : c}</div>`;
	},
};
/** O painel grande do "Você em destaque": sempre no mesmo lugar e do mesmo tamanho, seja quem for. */
function grande(m, ctx) {
	const q = guiaDe(m, ctx);
	return `<div class="gr ${vida(m)}" data-cid="${m[0]}"><span class="busto">${retrato(m[0], 90, 136, 1.7, .36)}</span><div class="l1"><b>${esc(m[1])}</b>${bolsa(m)}</div>
		${ctx.op.classe ? `<span class="sub"><span>${esc(ctx.classe(m[2]))} · ${m[3]}/${m[4]}</span>${q ? segueTexto(m, ctx) : ''}</span>` : ''}${hp(m, ctx.op.num)}${sp(m, ctx, ctx.op.num)}${ctx.op.comida ? mesa(m, ctx, true) : ''}</div>`;
}
const BOTOES = [['comps', '▤', 'Composições'], ['solo', '☾', 'Ir sozinho: quem está com você vai descansar. Quem está em missão continua.'], ['call', '⤓', 'Chamar todos: quem descansa ou espera vem para o seu lado. Quem está em missão continua.'],
	['win', '☰', 'Janela do Grupo (Alt+Y)'], ['cfg', '⚙', 'Configurar esta barra']];

/** Colunas da lista. `cols` 0 = automático: em pé, uma (quatro nos retratos pequenos); deitada, até seis por linha. */
export function colunas(d, ctx) {
	const n = Math.max(1, ctx.g.length);
	if (ctx.cols > 0) return Math.min(ctx.cols, n);
	if (!ctx.pe) return Math.min(n, 6);
	return d === 'e' ? Math.min(n, ctx.op.onde === 'lado' && ctx.op.mini ? 2 : 4) : Math.ceil(n / 6);
}
export function barra(d, ctx) {
	const eu = d === 'e' && ctx.g.find(m => m[0] === ctx.me);
	const cartoes = ordemComSub(ctx.g).map(([m, i]) => (m.falta ? falta(m, d, ctx) : CARTAO[d](m, i, ctx))).join('');
	return `<div class="gn gn-${d} ${ctx.pe ? 'pe' : 'dt'}${ctx.op.onde === 'cima' ? ' no-pe' : ''}">${eu ? grande(eu, ctx) : ''}<div class="lst" style="--col:${colunas(d, ctx)}">${cartoes}</div>${
		ctx.op.botoes ? `<div class="bts">${BOTOES.map(([a, ic, t]) => `<button data-a="${a}" title="${esc(t)}"${(a === 'solo' && ctx.semSozinho) || (a === 'call' && ctx.semChamar) ? ' disabled' : ''}>${ic}</button>`).join('')}</div>` : ''}</div>`;
}

/**
 * Põe `html` em `box` mexendo só no que mudou: o cartão embaixo do mouse, o retrato já pintado e a transição das barras continuam.
 * O <canvas> nunca é esvaziado aqui.
 */
export function aplicar(box, html) {
	const t = document.createElement('template');
	t.innerHTML = html;
	junta(box, t.content);
}
function junta(a, b) {
	const novos = [...b.childNodes];
	for (let i = 0; i < novos.length; i++) {
		const n = novos[i], o = a.childNodes[i];
		if (!o) { a.append(n); continue; }
		if (o.nodeType !== n.nodeType || o.nodeName !== n.nodeName) { o.replaceWith(n); continue; }
		if (n.nodeType !== 1) { if (o.nodeValue !== n.nodeValue) o.nodeValue = n.nodeValue; continue; }
		for (const { name } of [...o.attributes]) if (!n.hasAttribute(name) && !(o.nodeName === 'CANVAS' && (name === 'width' || name === 'height' || name === 'style'))) o.removeAttribute(name);
		for (const { name, value } of n.attributes) if (o.getAttribute(name) !== value) o.setAttribute(name, value);
		if (o.nodeName !== 'CANVAS') junta(o, n);
	}
	while (a.childNodes.length > novos.length) a.lastChild.remove();
}
