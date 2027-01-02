/**
 * Janela Proteções (#1885): o que nunca é reciclado, vendido ou filtrado sozinho. Prévia aprovada: ro-source/docs/protecoes/preview.html.
 * Uma só para a Reciclagem, o Auto Sell e o Filtro de Loot: `ItemGuard.openPanel(RECYCLE | SELL | LOOT)` abre contando para quem chamou.
 * As regras moram no ItemGuard.js (cópia da conta) e no item_guard.cpp (quem decide); a tabela de afixos e a conta, no ProtecoesAfixos.js.
 *
 * - O que caiu (`ItemGuard.history`) chega depois das regras: os números já têm lugar e mostram "…" até lá.
 * - A lista é dividida em seções (ProtecoesAfixos.js). A linha de título da seção usa as mesmas colunas e vale para todos os afixos dela que
 *   estão na tela; depois dá para ajustar um por um. Seção recolhida continua valendo.
 * - Os números contam peças de caixa (e baú de dungeon) ou de monstro, conforme o botão. O Filtro de Loot só vê monstro.
 * - Arrastar a régua só redesenha a linha e o detalhe; o servidor é avisado ao soltar.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import WinResize from 'UI/Components/UiTheme/WinResize.js';
import WinMax from 'UI/Components/UiTheme/WinMax.js';
import loadRetry from 'UI/Components/UiTheme/LoadRetry.js';
import ItemGuard, { RECYCLE, SELL, LOOT, ALL } from 'UI/Components/ItemGuard/ItemGuard.js';
import { afixos, afixo, secoes, conta, flat, GRUPOS } from './ProtecoesAfixos.js';
import html from './ProtecoesWindow.html?raw';
import css from './ProtecoesWindow.css?raw';

const win = new GUIComponent('ProtecoesWindow', css);
win.render = () => html;
const prefs = Preferences.get('ProtecoesWindow', { x: 120, y: 50, w: 0, h: 0, max: false, lp: 90, fonte: 'caixas', fechadas: [] }, 1.0);
const save = () => prefs.save?.();

const MODS = [RECYCLE, SELL, LOOT], NOME = ['Reciclagem', 'Auto Sell', 'Filtro de Loot'];
const PCTS = [70, 80, 90, 100];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const at = (a, pct) => ItemGuard.affixAt(a.id, pct);
const limita = (a, v) => Math.min(a.b, Math.max(0, Math.round(v) || 0));

/**
 * Da tela: nada disto é regra. any, combo e min = porcentagem ou valor sendo arrastado, ainda não gravado. fica = linhas que saíram da lista
 * pelo clique nelas mesmas: continuam no lugar até trocar de lista, para as de baixo não subirem para debaixo do mouse.
 */
const E = { from: 0, view: 'mine', g: 'todos', q: '', sel: 0, mark: new Set(), fica: new Set(), any: null, combo: null, min: null };
let keepOpen = false, resizer = null, maxer = null, H = null, hErro = false, hLido = 0, regras = new Map(), favs = new Set();

const $ = s => win.getRoot().querySelector(s);
const $$ = s => [...win.getRoot().querySelectorAll(s)];
const diz = (texto, tipo = 'ok', acao) => UiTheme.winToast(win, texto, tipo, undefined, acao);

// ---------------------------------------------------------------- dados
const geral = () => E.any || ItemGuard.anyRule();
const combo = () => E.combo || ItemGuard.comboRule();
const regra = id => (E.min?.id === id ? { mods: novos(), ...regras.get(id), min: E.min.v } : regras.get(id));
/** Módulos de uma regra nova: a do Filtro de Loot vale nos três; as outras, na Reciclagem e no Auto Sell. */
const novos = () => (MODS[E.from] === LOOT ? ALL : RECYCLE | SELL);
const todas = () => ({ any: geral(), combo: combo(), favs, lista: regras });
function copia() {
	regras = new Map(ItemGuard.affixRules().map(r => [r.opt, { min: r.min, mods: r.mods }]));
	favs = ItemGuard.favs();
}
/** O que caiu para a conta. Lido ao abrir, no máximo uma vez por minuto. */
async function lerHistorico() {
	if (H && Date.now() - hLido < 60000) return;
	hErro = false;
	const r = await loadRetry(() => ItemGuard.history(), { alive: () => win.__active, onFail: () => { hErro = true; } });
	if (r) {
		H = r; hLido = Date.now();
		for (const f of [H.monstros, H.caixas]) {
			f.por = new Map();
			for (const it of f.itens) for (const [o, v] of it) { if (!f.por.has(o)) f.por.set(o, []); f.por.get(o).push(v); }
			for (const v of f.por.values()) v.sort((a, b) => a - b);
		}
	}
	if (win.__active) draw();
}
/** De onde contar: 'caixas' ou 'monstros'. Caixa não passa pelo Filtro de Loot. */
const fonte = () => (MODS[E.from] === LOOT ? 'monstros' : prefs.fonte);
const veio = () => H?.[fonte()] || { dias: 0, itens: [], por: new Map() };
const caiu = id => veio().por.get(id) || [];
const uso = id => H?.uso.get(id) || 0;
/** Monstro: quantos por dia. Caixa: quantas das que saíram, porque quem abre decide o dia. */
function quanto(n) {
	if (!H) return hErro ? 'sem dados' : '…';
	const { dias, itens } = veio();
	if (fonte() === 'caixas') return `${n.toLocaleString('pt-BR')} de ${itens.length.toLocaleString('pt-BR')}`;
	const d = dias ? n / dias : 0;
	return d === 0 ? '0 por dia' : d < 1 ? '< 1 por dia' : `≈ ${Math.round(d)} por dia`;
}

/** Manda para o servidor e mostra o resultado no título. Falhou: a tela volta ao que está gravado. */
async function grava(fazer, texto, desfaz) {
	try { await fazer(); if (texto) diz(texto, 'ok', desfaz && { label: 'Desfazer', run: () => grava(desfaz, 'Desfeito.') }); return true; }
	catch (error) { diz(error.message, 'bad'); return false; }
	finally { E.any = E.combo = E.min = null; if (win.__active) { copia(); draw(); } }
}
const gravaMin = (a, min, texto) => { const r = regras.get(a.id); return grava(() => ItemGuard.setAffix(a.id, min, r?.mods || novos()), texto); };

// ---------------------------------------------------------------- desenho
function regua(a, r) {
	if (!a.c) return '<span class="fx">Efeito fixo, sem valor</span>';
	const p = v => Math.min(100, v / a.c * 100), min = r ? Math.min(r.min, a.c) : 0;
	return `<div class="rul${r ? '' : ' off'}" data-rul title="${a.b < a.c ? `O perfeito é ${a.c}, mas nada no jogo passa de ${a.b}` : `Perfeito: ${a.c}`}. Arraste para escolher o valor">
		<div class="tr"></div>${a.m ? `<div class="mo" style="width:${p(a.m)}%"></div>` : ''}${a.b < a.c ? `<div class="no" style="width:${100 - p(a.b)}%"></div>` : ''}
		${r ? `<div class="ok" style="left:${p(min)}%;right:${Math.min(100 - p(min), 100 - p(a.b))}%"></div><div class="kn" style="left:${p(min)}%"></div>` : ''}
		<span class="tx">${r ? (min ? `${Math.round(min / a.b * 100)}% do máximo` : 'qualquer valor') : !a.m ? 'monstro não dá' : a.m >= a.c ? 'monstro dá até o perfeito' : `monstro até ${a.m}`}</span><span class="tx r">${a.b < a.c ? `máx. ${a.b}` : a.c}</span></div>`;
}
function linha(a) {
	const r = regra(a.id), n = caiu(a.id).length, u = uso(a.id);
	return `<div class="rw${E.sel === a.id ? ' sel' : ''}" data-id="${a.id}"><label class="ui-check"><input type="checkbox" data-mk ${E.mark.has(a.id) ? 'checked' : ''}><i></i></label>
		<button class="star${favs.has(a.id) ? ' on' : ''}" data-star title="Favorito: entra na lista ★ e na Combinação">★</button>
		<div class="nm" title="${esc(a.n)}"><b><i class="dot" style="background:var(--affix-t${a.t})"></i>${esc(a.n)}</b><small>${H ? `${n} ${fonte() === 'caixas' ? 'das caixas' : 'de monstros'}` : '…'}${u ? ` · ${u} vestido${u > 1 ? 's' : ''}` : ''}</small></div>
		${regua(a, r)}${a.c ? `<input class="val" data-val inputmode="numeric" value="${r ? r.min || '' : ''}" placeholder="${r ? 'qualquer' : '–'}" title="Guardar a partir deste valor (até ${a.b}); vazio = qualquer valor">` : '<span class="cen fx">–</span>'}
		${MODS.map((m, i) => `<span class="cen"><label class="ui-check" title="${NOME[i]}"><input type="checkbox" data-md="${i}" ${r && r.mods & m ? 'checked' : ''}><i></i></label></span>`).join('')}</div>`;
}
function visiveis() {
	const palavras = flat(E.q).split(/\s+/).filter(Boolean);
	const lista = afixos().filter(a => (palavras.length || E.view === 'all' || (E.fica.has(a.id) || (E.view === 'mine' ? regras.has(a.id) : E.view === 'fav' ? favs.has(a.id) : uso(a.id))))
		&& (E.g === 'todos' || a.g === E.g) && palavras.every(w => a.k.includes(w)));
	return lista;
}
/** As seções com algum afixo na tela: [{ sec, a: afixos visíveis, aberta }]. Na busca, todas abertas. */
function emSecoes(lista) {
	const fechadas = new Set(prefs.fechadas), busca = !!E.q.trim();
	return secoes().map(sec => ({ sec, a: lista.filter(a => a.s === sec.s), aberta: busca || !fechadas.has(sec.t) })).filter(x => x.a.length);
}
const daSecao = s => visiveis().filter(a => a.s === s);
const iguais = v => v.length > 0 && v.every(x => x === v[0]);
/** Linha de título da seção: nas mesmas colunas das linhas, com os controles que valem para todos dela. */
function titulo({ sec, a, aberta }) {
	const com = a.filter(x => x.c), rs = a.map(x => regras.get(x.id)), prot = rs.filter(Boolean).length, mins = com.map(x => regras.get(x.id)?.min), um = iguais(mins) ? mins[0] : undefined;
	const pct = com.length && PCTS.find(p => com.every(x => regras.get(x.id)?.min === at(x, p)));
	const vai = !com.length ? 'efeito fixo' : sec.lo === sec.hi ? `vai até ${sec.hi}` : `vão até ${sec.lo} a ${sec.hi}`;
	return `<div class="sc" data-sc="${sec.s}"><label class="ui-check" title="Marcar os afixos desta seção"><input type="checkbox" data-smk ${a.every(x => E.mark.has(x.id)) ? 'checked' : ''}><i></i></label>
		<button class="dobra" data-dobra title="${aberta ? 'Recolher' : 'Abrir'}">${aberta ? '▾' : '▸'}</button>
		<button class="nm" data-dobra title="${aberta ? 'Recolher' : 'Abrir'}"><b>${esc(sec.t)}</b><small>${vai} · ${prot} de ${a.length} protegido${a.length === 1 ? '' : 's'}</small></button>
		${com.length ? `<span class="pcs">${PCTS.map(p => `<button data-spc="${p}" class="${pct === p ? 'on' : ''}" title="Todos desta seção a partir de ${p}% do máximo de cada um">${p}%</button>`).join('')}</span>
		<input class="val" data-sval inputmode="numeric" value="${um || ''}" ${sec.misto ? 'disabled' : ''} placeholder="${sec.misto ? 'use a %' : prot && um === undefined ? 'vários' : 'todos'}" title="${sec.misto ? 'O máximo de cada um é muito diferente: use a porcentagem' : 'Guardar todos desta seção a partir deste valor'}">` : '<span></span><span></span>'}
		${MODS.map((m, i) => { const n = rs.filter(r => r && r.mods & m).length; return `<span class="cen"><label class="ui-check" title="${NOME[i]}: ${n} de ${a.length}. Vale para todos da seção"><input type="checkbox" data-smd="${i}" ${n === a.length ? 'checked' : n ? 'data-parte' : ''}><i></i></label></span>`; }).join('')}</div>`;
}
function vazio() {
	if (E.q.trim()) return 'Nenhum afixo com esse nome.';
	if (E.view === 'fav') return 'Clique na ★ de um afixo para juntar aqui os que interessam a você.';
	if (E.view === 'uso') return H ? 'Nenhum afixo nos equipamentos vestidos.' : hErro ? 'Sem resposta do servidor. Feche e abra a janela para tentar de novo.' : 'Lendo os equipamentos…';
	return E.view === 'mine' ? 'Nenhum afixo na lista. Procure um pelo nome ou abra Todos.' : 'Nada neste grupo.';
}
function desenhaLinhas(topo = false) {
	const box = $('#rows'), rola = box.scrollTop, lista = visiveis(), foco = win.getRoot().activeElement;
	// quem digita um valor não perde o campo quando a resposta de outro pedido chega
	const digitando = foco?.matches?.('[data-val]') ? { s: `.rw[data-id="${foco.closest('.rw').dataset.id}"] [data-val]`, v: foco.value } : foco?.matches?.('[data-sval]') ? { s: `.sc[data-sc="${foco.closest('.sc').dataset.sc}"] [data-sval]`, v: foco.value } : null;
	box.innerHTML = emSecoes(lista).map(x => titulo(x) + (x.aberta ? x.a.map(linha).join('') : '')).join('') || `<div class="ui-empty">${vazio()}</div>`;
	box.querySelectorAll('[data-parte]').forEach(c => { c.indeterminate = true; });   // só alguns da seção
	box.scrollTop = topo ? 0 : rola;
	if (digitando) { const campo = $(digitando.s); if (campo) { campo.value = digitando.v; campo.focus({ preventScroll: true }); } }
	desenhaLote(lista);
}
function desenhaLote(lista = visiveis()) {
	$('#all').checked = !!lista.length && lista.every(a => E.mark.has(a.id));
	$('#cnt').textContent = `${E.mark.size} marcado${E.mark.size === 1 ? '' : 's'}`;
	for (const id of ['#lgo', '#lst', '#lrm']) $(id).disabled = !E.mark.size;
	$('#lst').textContent = E.mark.size && [...E.mark].every(id => favs.has(id)) ? '★ Desfavoritar' : '★ Favoritar';
}
const umaLinha = id => { const el = $(`.rw[data-id="${id}"]`); if (el) el.outerHTML = linha(afixo(id)); };
function desenhaFiltros() {
	const busca = !!E.q.trim();
	$('#view').innerHTML = [['mine', `Protegidos ${regras.size}`], ['fav', `★ Favoritos ${favs.size}`], ['uso', `Que eu uso ${H ? afixos().filter(a => uso(a.id)).length : '…'}`], ['all', `Todos ${afixos().length}`]]
		.map(([k, t]) => `<button data-v="${k}" class="${E.view === k && !busca ? 'on' : ''}">${t}</button>`).join('');
	$('#chips').innerHTML = GRUPOS.map(([k, t]) => `<button class="ui-chip${E.g === k ? ' on' : ''}" data-gr="${k}">${t}</button>`).join('');
	$('#lp').innerHTML = PCTS.map(p => `<button data-p="${p}" class="${prefs.lp === p ? 'on' : ''}">${p}%</button>`).join('');
	$('#from').innerHTML = NOME.map((t, i) => `<button data-from="${i}" class="${E.from === i ? 'on' : ''}">${t}</button>`).join('');
	$('#fonte').innerHTML = [['caixas', 'Caixas'], ['monstros', 'Monstros']].map(([k, t]) => `<button data-fonte="${k}" class="${fonte() === k ? 'on' : ''}" ${k === 'caixas' && MODS[E.from] === LOOT ? 'disabled title="O que sai de caixa não passa pelo Filtro de Loot"' : ''}>${t}</button>`).join('');
	const fecha = secoes().some(s => !prefs.fechadas.includes(s.t));
	$('#dobras').textContent = fecha ? 'Recolher seções' : 'Abrir seções';
	$$('[data-h]').forEach(h => h.classList.toggle('hot', +h.dataset.h === E.from));
}
function desenhaContas() {
	const r = conta(veio().itens, todas(), MODS[E.from]), { dias, itens } = veio(), cx = fonte() === 'caixas';
	for (const [k, s] of [['geral', geral()], ['combo', combo()]]) {
		const row = $(`.gen[data-g="${k}"]`);
		row.classList.toggle('off', !s.on);
		row.querySelector('[data-gon]').checked = s.on;
		const faixa = row.querySelector('[data-gp]');
		if (+faixa.value !== s.pct) faixa.value = s.pct;
		row.querySelector('output').textContent = `${s.pct}%`;
		row.querySelectorAll('[data-gm]').forEach(c => { c.checked = !!(s.mods & MODS[+c.dataset.gm]); c.disabled = !s.on; c.closest('label').classList.toggle('hot', +c.dataset.gm === E.from); });
		if (k === 'combo') row.querySelector('.step b').textContent = s.n;
		row.querySelector('[data-gd]').textContent = s.on ? quanto(r[k]) : 'desligada';
	}
	$('#sum').innerHTML = H ? `<span>guardaria <b>${r.todos.toLocaleString('pt-BR')}</b> ${cx ? 'das' : 'dos'} ${itens.length.toLocaleString('pt-BR')} ${cx ? 'peças que saíram de caixas' : 'itens com afixo que caíram de monstros'} em ${dias} dia${dias === 1 ? '' : 's'}${cx ? '' : ` (${quanto(r.todos)})`}</span><span class="mut sm">Qualquer afixo: ${r.geral} · Combinação: ${r.combo} · Lista: ${r.lista}</span>`
		: `<span class="mut">${hErro ? 'Não consegui ler o que veio para você. As proteções continuam valendo.' : 'Lendo o que veio para você…'}</span>`;
}
function desenhaDetalhe() {
	const a = afixo(E.sel);
	if (!a) { $('#det').innerHTML = '<div class="ui-empty">Clique num afixo para ver as faixas dele.</div>'; return; }
	const r = regra(a.id), v = caiu(a.id), min = r?.min || 0, dias = `${veio().dias} dia${veio().dias === 1 ? '' : 's'}`, cx = fonte() === 'caixas';
	const nome = `<h3><i class="dot" style="background:var(--affix-t${a.t})"></i>${esc(a.n)}</h3>`;
	if (!a.c) { $('#det').innerHTML = `${nome}<div class="mut">Este afixo não tem valor: ou o item tem, ou não tem. Protegido, guarda qualquer item com ele.</div><div class="mut">${H ? `${v.length} ${cx ? 'das suas caixas' : 'de monstros'} em ${dias}.` : '…'}</div>`; return; }
	const p = x => Math.min(100, x / a.c * 100), fontes = [['Monstro', a.m ? [1, a.m] : null], ...a.x.map((x, i) => [`Caixa T${i + 1}`, x])];
	// barras largas o bastante para a faixa embaixo e a quantidade em cima caberem
	const passo = Math.ceil(a.c / (a.c > 100 ? 5 : 8)), h = Array.from({ length: Math.ceil(a.c / passo) }, (_, i) => ({ de: i * passo + 1, ate: Math.min(a.c, (i + 1) * passo), n: 0, in: 0 }));
	for (const x of v) { const b = h[Math.min(h.length - 1, Math.max(0, Math.ceil(x / passo) - 1))]; b.n++; if (r && x >= min) b.in++; }
	const maior = Math.max(1, ...h.map(b => b.n)), n = v.filter(x => x >= min).length, melhor = f => Math.min(a.b, v[Math.min(v.length - 1, Math.floor(v.length * (1 - f)))]);
	$('#det').innerHTML = `${nome}
		<div class="num">Perfeito: <b>${a.c}</b>${a.b < a.c ? ` <span style="color:var(--ui-warn)">· nada no jogo passa de ${a.b}</span>` : ''}</div>
		<div class="fts" data-arr title="Arraste a linha para escolher o valor">${fontes.map(([t, x]) => `<div class="src"><span>${t}</span><span class="b">${x ? `<i style="left:${x[0] <= 1 ? 0 : p(x[0])}%;right:${100 - p(x[1])}%"></i>` : ''}${r ? `<u style="left:${p(min)}%"></u>` : ''}</span><span>${x ? (t === 'Monstro' ? `até ${x[1]}` : `${x[0]}–${x[1]}`) : '–'}</span></div>`).join('')}</div>
		<div class="leg">${r ? `<u></u>você guarda a partir de <b>${min || 1}</b>` : 'ainda sem proteção'}</div>
		<div class="quick">${PCTS.map(pc => `<button class="ui-btn${r && min === at(a, pc) ? ' on' : ''}" data-poe="${at(a, pc)}"><b>${at(a, pc)}</b><small>${pc}%</small></button>`).join('')}</div>
		<div class="ui-sec" style="padding:2px 0 0">${cx ? 'O que saiu das suas caixas' : 'O que caiu de monstros para você'}</div>
		<div class="his">${h.map(b => `<span><em>${b.n || ''}</em><s style="height:${b.n ? Math.max(2, Math.round(b.n / maior * 40)) : 0}px"><i style="height:${b.n ? b.in / b.n * 100 : 0}%"></i></s><small>${b.de === b.ate ? b.de : `${b.de}–${b.ate}`}</small></span>`).join('')}</div>
		<div class="sayt">${!H ? (hErro ? 'Sem resposta do servidor.' : '…') : v.length ? `${v.length} em ${dias}, o maior foi <b>${v[v.length - 1]}</b>. ${r ? `A partir de <b>${min || 1}</b> você guardaria <b>${n}</b>.` : 'Ainda sem proteção.'}` : `Nenhum em ${dias}.`}</div>
		<div class="quick dois">${[[.1, 'melhores 10%'], [.03, 'melhores 3%']].map(([f, t]) => `<button class="ui-btn" ${v.length < 20 ? 'disabled title="Precisa de pelo menos 20 para dizer"' : `data-poe="${melhor(f)}"`}><b>${v.length < 20 ? '–' : melhor(f)}</b><small>${t}</small></button>`).join('')}</div>`;
}
function desenhaItens() {
	const marca = (i, on) => `<span class="cen"><label class="ui-check" title="${NOME[i]}"><input type="checkbox" data-kafra="${i}" ${on ? 'checked' : ''}><i></i></label></span>`, k = ItemGuard.kafraBits();
	$('#itens').innerHTML = `<div class="opt cab"><span></span>${NOME.map((t, i) => `<span class="cen sm ${i === E.from ? 'hot' : 'mut'}">${i === 2 ? 'Loot' : t}</span>`).join('')}</div>
		<div class="opt so"><div><h4>Carta equipada</h4><p>Equipamento com carta, encantamento ou Selo: não deixa vender, anunciar, descartar, jogar no chão nem extrair os afixos, nem à mão. A reciclagem nunca aceita item com carta, mesmo com esta opção desligada.</p></div><span class="cen"><label class="ui-switch"><input type="checkbox" data-carta ${ItemGuard.cardOn() ? 'checked' : ''}><i></i>Proteger sempre</label></span></div>
		<div class="opt"><div><h4>Equipamento marcado</h4><p>Saiu da Kafra ou foi marcado no clique direito do item.</p></div>${marca(0, k & RECYCLE)}${marca(1, k & SELL)}<span class="cen low">não se aplica</span></div>
		<div class="opt so"><div><h4>Refinado (+1 ou mais)</h4><p>Já fica de fora da reciclagem automática e do Auto Sell.</p></div><span class="cen low">sempre ligado</span></div>
		<div class="opt so"><div><p>Item protegido ganha a marca laranja no canto do ícone. Tudo aqui vale para a conta inteira; reciclar à mão continua liberado, com aviso.</p></div><span></span></div>`;
}
function draw() { desenhaContas(); desenhaFiltros(); desenhaLinhas(); desenhaDetalhe(); desenhaItens(); }

// ---------------------------------------------------------------- ações
function verLista(v, g) {
	if (v) { E.view = v; E.q = ''; $('.q').value = ''; }
	if (g) { E.g = g; if (E.view === 'mine' && !E.q && g !== 'todos') E.view = 'all'; }
	E.mark.clear(); E.fica.clear(); desenhaFiltros(); desenhaLinhas(true);
}
/** Um pedido só para todos os marcados, com Desfazer. Afixo de efeito fixo não tem porcentagem: fica de fora e o aviso conta. */
function aplicaLote() {
	const ids = [...E.mark], com = ids.filter(id => afixo(id).c), fixos = ids.length - com.length, pct = prefs.lp;
	if (!com.length) { diz('Os marcados são de efeito fixo, sem valor: marque o módulo na linha deles.', 'warn'); return; }
	E.mark.clear();
	muitos(com.map(id => ({ opt: id, min: at(afixo(id), pct), mods: regras.get(id)?.mods || novos() })), `${com.length} afixo${com.length > 1 ? 's' : ''} a partir de ${pct}%.${fixos ? ` ${fixos} de efeito fixo fora.` : ''}`);
}
/** O valor de uma seção inteira: `quanto` diz o mínimo de cada afixo. Quem já tinha módulos escolhidos fica com eles. */
function aplicaSecao(s, valor, texto) {
	const nome = secoes().find(x => x.s === s).t, a = daSecao(s).filter(x => x.c);
	muitos(a.map(x => ({ opt: x.id, min: valor(x), mods: regras.get(x.id)?.mods || novos() })), `${nome}: ${a.length} ${texto}.`);
}
/** Marca ou desmarca um módulo na seção inteira. Afixo que entra agora começa em 90%; o que fica sem módulo sai da regra e a linha continua no lugar. */
function moduloSecao(s, i, on) {
	const bit = MODS[i], nome = secoes().find(x => x.s === s).t;
	const novas = daSecao(s).filter(a => on || regras.has(a.id)).map(a => { const r = regras.get(a.id); return { opt: a.id, min: r ? r.min : a.c ? at(a, 90) : 0, mods: on ? (r?.mods || 0) | bit : r.mods & ~bit }; });
	if (E.view === 'mine') for (const r of novas) if (!r.mods) E.fica.add(r.opt);
	muitos(novas, `${nome}: ${NOME[i]} ${on ? 'ligado' : 'desligado'}.`);
}
/** Grava várias regras num pedido só, com Desfazer. */
function muitos(novas, texto) {
	const antes = novas.map(r => ({ opt: r.opt, min: regras.get(r.opt)?.min || 0, mods: regras.get(r.opt)?.mods || 0 }));
	return grava(() => ItemGuard.setBatch(novas), texto, () => ItemGuard.setBatch(antes));
}
function tiraLote() {
	const antes = [...E.mark].filter(id => regras.has(id)).map(id => ({ opt: id, ...regras.get(id) }));
	if (!antes.length) { diz('Nenhum dos marcados está protegido.', 'warn'); return; }
	E.mark.clear();
	grava(() => ItemGuard.setBatch(antes.map(r => ({ ...r, mods: 0 }))), `${antes.length} saí${antes.length > 1 ? 'ram' : 'u'} da lista.`, () => ItemGuard.setBatch(antes));
}
function clique(event) {
	const t = event.target, b = t.closest('button'), d = b?.dataset || {};
	if (b?.classList.contains('ui-x') && b.closest('.ui-win-title')) { win.close(); return; }
	if (d.tab) { $$('[data-tab]').forEach(x => x.classList.toggle('on', x === b)); $$('[data-pane]').forEach(p => { p.hidden = p.dataset.pane !== d.tab; }); return; }
	if (d.v) { verLista(d.v); return; }
	if (d.gr) { verLista('', d.gr); return; }
	if (d.p) { prefs.lp = +d.p; save(); desenhaFiltros(); return; }
	if (d.from) { E.from = +d.from; draw(); return; }
	if (d.fonte) { prefs.fonte = d.fonte; save(); draw(); return; }
	if (b?.id === 'dobras') { prefs.fechadas = secoes().some(s => !prefs.fechadas.includes(s.t)) ? secoes().map(s => s.t) : []; save(); desenhaFiltros(); desenhaLinhas(true); return; }
	const sc = t.closest('.sc');
	if (sc && 'dobra' in d) { const nome = secoes().find(s => s.s === +sc.dataset.sc).t, f = new Set(prefs.fechadas); f.has(nome) ? f.delete(nome) : f.add(nome); prefs.fechadas = [...f]; save(); desenhaFiltros(); desenhaLinhas(); return; }
	if (sc && d.spc) { aplicaSecao(+sc.dataset.sc, a => at(a, +d.spc), `a partir de ${d.spc}%`); return; }
	if (d.st) { const c = combo(), n = Math.min(4, Math.max(2, c.n + +d.st)); if (n !== c.n) { E.combo = { ...c, n }; desenhaContas(); grava(() => ItemGuard.setCombo({ ...c, n })); } return; }
	if (d.poe) { const a = afixo(E.sel); gravaMin(a, +d.poe, `${a.n.replace(/\bN\b/, d.poe)} ou mais: guardado.`); return; }
	if (b?.id === 'lgo') { aplicaLote(); return; }
	if (b?.id === 'lrm') { tiraLote(); return; }
	if (b?.id === 'lst') { const ids = [...E.mark], on = !ids.every(id => favs.has(id)); E.mark.clear(); grava(() => ItemGuard.setFav(ids, on), on ? 'Nos favoritos.' : 'Fora dos favoritos.'); return; }
	const id = +t.closest('.rw')?.dataset.id;
	if (!id) return;
	if (b?.matches('.star')) { if (E.view === 'fav') E.fica.add(id); grava(() => ItemGuard.setFav([id], !favs.has(id))); return; }
	if (t.closest('label, input') || E.sel === id) return;
	$('.rw.sel')?.classList.remove('sel');
	E.sel = id; t.closest('.rw').classList.add('sel'); desenhaDetalhe();
}
function mudou(event) {
	const t = event.target, d = t.dataset, row = t.closest('.rw'), g = t.closest('.gen');
	if (t.id === 'all') { for (const a of visiveis()) t.checked ? E.mark.add(a.id) : E.mark.delete(a.id); desenhaLinhas(); return; }
	if ('carta' in d) { grava(() => ItemGuard.setCard(t.checked), 'Ajuste salvo.'); return; }
	if (d.kafra) { const bit = MODS[+d.kafra], k = ItemGuard.kafraBits(); grava(() => ItemGuard.setKafra(t.checked ? k | bit : k & ~bit), 'Ajuste salvo.'); return; }
	if (g) {
		const so = g.dataset.g === 'geral', s = { ...(so ? geral() : combo()) };
		if ('gon' in d) { s.on = t.checked; if (s.on && !s.mods) s.mods = novos(); }
		else if (d.gm) { const bit = MODS[+d.gm]; s.mods = t.checked ? s.mods | bit : s.mods & ~bit; if (!s.mods) { s.on = false; s.mods = bit; } }
		else if ('gp' in d) s.pct = +t.value;
		else return;
		if (!so && s.on && !combo().on && favs.size < s.n) diz(`Ligada, mas você tem ${favs.size} favorito${favs.size === 1 ? '' : 's'}: marque com ★ pelo menos ${s.n}.`, 'warn');
		grava(() => (so ? ItemGuard.setAny(s) : ItemGuard.setCombo(s)));
		return;
	}
	const sc = t.closest('.sc');
	if (sc) {
		const s = +sc.dataset.sc;
		if ('smk' in d) { for (const a of daSecao(s)) t.checked ? E.mark.add(a.id) : E.mark.delete(a.id); desenhaLinhas(); }
		else if (d.smd) moduloSecao(s, +d.smd, t.checked);
		else if ('sval' in d) { const v = Math.round(Number(t.value)) || 0; if (v > 0) aplicaSecao(s, a => limita(a, v), `a partir de ${v}`); else desenhaLinhas(); }
		return;
	}
	if (!row) return;
	const a = afixo(+row.dataset.id), r = regras.get(a.id);
	if ('mk' in d) { t.checked ? E.mark.add(a.id) : E.mark.delete(a.id); desenhaLote(); return; }
	E.sel = a.id;
	if ('val' in d) { const v = limita(a, Number(t.value)); gravaMin(a, v, v ? `${a.n.replace(/\bN\b/, v)} ou mais: guardado.` : `${a.n}: qualquer valor.`); return; }
	if (d.md) { const bit = MODS[+d.md], mods = t.checked ? (r?.mods || 0) | bit : (r?.mods || 0) & ~bit; if (!mods && E.view === 'mine') E.fica.add(a.id); grava(() => ItemGuard.setAffix(a.id, r ? r.min : a.c ? at(a, 90) : 0, mods), mods ? '' : `${a.n}: fora da lista.`, mods ? null : () => ItemGuard.setAffix(a.id, r.min, r.mods)); }
}
/** Arrastar a régua da linha ou a linha vertical das faixas, no painel. O valor só vai ao servidor ao soltar. */
function pegaRegua(event) {
	const painel = event.target.closest('[data-arr]'), el = painel ? event.target.closest('.src')?.querySelector('.b') : event.target.closest('[data-rul]');
	if (!el || event.button > 0) return;
	if (painel && event.clientX < el.getBoundingClientRect().left - 6) return;   // o nome da fonte não é a barra
	const a = afixo(painel ? E.sel : +el.closest('.rw').dataset.id), box = el.getBoundingClientRect(), antes = E.sel;
	const anda = e => { E.min = { id: a.id, v: limita(a, (e.clientX - box.left) / box.width * a.c) }; E.sel = a.id; umaLinha(a.id); desenhaDetalhe(); };
	const solta = e => {
		window.removeEventListener('pointermove', anda); window.removeEventListener('pointerup', solta); window.removeEventListener('pointercancel', solta);
		const v = E.min?.v || 0;
		if (e.type === 'pointerup') gravaMin(a, v, v ? `${a.n.replace(/\bN\b/, v)} ou mais: guardado.` : `${a.n}: qualquer valor.`);
		else { E.min = null; draw(); }
	};
	event.preventDefault();
	window.addEventListener('pointermove', anda); window.addEventListener('pointerup', solta); window.addEventListener('pointercancel', solta);
	if (antes && antes !== a.id) $(`.rw[data-id="${antes}"]`)?.classList.remove('sel');
	anda(event);
}

// ---------------------------------------------------------------- janela
win.init = function () {
	const r = this.getRoot(), box = () => r.querySelector('#ProtecoesWindow');
	this._host.style.left = `${prefs.x}px`; this._host.style.top = `${prefs.y}px`;
	this.draggable('.ui-win-title');
	r.addEventListener('click', clique);
	r.addEventListener('change', mudou);
	r.addEventListener('pointerdown', pegaRegua);
	let digita = 0, conta1 = 0;
	r.addEventListener('input', event => {
		const t = event.target;
		if (t.classList.contains('q')) { clearTimeout(digita); digita = setTimeout(() => { if (!win.__active) return; E.q = t.value; E.mark.clear(); desenhaFiltros(); desenhaLinhas(true); }, 120); }
		else if ('gp' in t.dataset) {   // a porcentagem anda na hora; a conta junta os passos
			const so = t.closest('.gen').dataset.g === 'geral', s = { ...(so ? geral() : combo()), pct: +t.value };
			if (so) E.any = s; else E.combo = s;
			t.closest('.gen').querySelector('output').textContent = `${s.pct}%`;
			cancelAnimationFrame(conta1); conta1 = requestAnimationFrame(() => { if (win.__active) desenhaContas(); });
		}
	});
	r.addEventListener('keydown', event => { if (event.target.matches('input') && event.key !== 'Escape') { event.stopPropagation(); if (event.key === 'Enter') event.target.blur(); } });
	resizer = WinResize.attach(this, { box, prefs, min: { w: 1120, h: 640 } });
	maxer = WinMax.attach(this, { box, prefs, restore: () => resizer.apply() });
	ItemGuard.onChange(what => { if (what !== 'rules' || !win.__active || E.min || E.any || E.combo) return; copia(); draw(); });
};
/** Abre contando para um módulo (RECYCLE, SELL ou LOOT). */
win.open = function (from) {
	keepOpen = true;
	if (MODS.includes(from)) E.from = MODS.indexOf(from);
	if (!this.__active) this.append(); else { this.focus?.(); draw(); }
	ItemGuard.load().catch(error => diz(error.message, 'bad'));
	lerHistorico();
};
win.close = function () { keepOpen = false; if (this.__active) this.remove(); };
win.onAppend = function () {
	resizer?.apply(); maxer?.apply();
	copia();
	if (!E.sel || !afixo(E.sel)) E.sel = [...regras.keys()].find(id => afixo(id)?.c) || 17;
	draw();
	if (keepOpen) lerHistorico();
};
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	this.close();
	return false;
};
win.onRemove = function () {
	E.any = E.combo = E.min = null; E.fica.clear();
	if (!maxer?.on()) { prefs.x = parseInt(this._host.style.left, 10) || 0; prefs.y = parseInt(this._host.style.top, 10) || 0; }
	save();
};
/** Depois da troca de mapa as janelas são desmontadas; quem estava aberta volta (chamado a cada mapa pronto, MapEngine). */
win.volta = function () { if (keepOpen && !this.__active) this.append(); };
globalThis.__protecoesWindow = win;
export default UIManager.addComponent(win);
