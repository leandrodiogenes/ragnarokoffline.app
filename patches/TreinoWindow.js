/**
 * Campo de Treino (épico 35, #502): até 10 dummies numa instância só sua do guild_vs2. Servidor: @treinoui (midgard/treino.cpp),
 * que valida tudo e guarda as vagas na conta.
 *   state | live | set <vaga> <21 números> | clear <vaga> | respawn <vaga> | enter | leave | heal | buff
 * Vaga (21 números): monstro, ativo, revida, skills, vida (0 real, 1 ×N, 2 imortal), ×N, elemento (-1 ou ele×10+nível), formação,
 * raio, seguem, escolta, renascer (0 individual, 1 onda), comportamento (0 igual, 1 próprio), grupo revida, vida do grupo, 3 × (id, qtd).
 * Prévia aprovada: docs/treino/preview.html.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import DB from 'DB/DBManager.js';
import { bounds, drawMob, loadMob } from 'UI/Components/BestiarioWindow/MobSprite.js';
import { ELEMENTS, RACES, SIZES, el, fmt, mobName } from 'UI/Components/CacadasWindow/CacadasShared.js';
import { mountHotkeyControl } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import MobTooltip from 'UI/Components/Tooltips/MobTooltip.js';
import SkillTooltip from 'UI/Components/Tooltips/SkillTooltip.js';
import html from './TreinoWindow.html?raw';
import css from './TreinoWindow.css?raw';

const SLOTS = 10, RANK = ['—', 'C', 'B', 'A', 'S'], TYPE = ['Comum', 'Chefe', 'MVP'];
const [MOB, ON, REV, SKILLS, HP, MULT, ELE, FORM, RAIO, FOLLOW, ESCORT, RESP, BEH, GREV, GHP, C1] = Array.from({ length: 16 }, (_, i) => i);
/** Posição de cada vaga no desenho do mapa (as células do servidor estão em treino.cpp, POS). */
const POS = [[250, 140, 'Centro'], [192, 172, 'Praça O'], [308, 172, 'Praça L'], [192, 112, 'Praça NO'], [308, 112, 'Praça NE'], [250, 222, 'Praça S'],
	[70, 140, 'Braço O'], [430, 140, 'Braço L'], [250, 62, 'Braço N'], [250, 290, 'Entrada S']];
const MULT_MAX = 10000, HP_CAP = 2e9;   // acima de 2 bi a vida fica numa reserva que enche a barra (treino.cpp)
/** Passo do − / + do multiplicador: 1 até 10, 10 até 100, 100 até 1.000, depois 1.000. */
const multStep = (v, d) => { const s = (d > 0 ? v : v - 1) < 10 ? 1 : (d > 0 ? v : v - 1) < 100 ? 10 : (d > 0 ? v : v - 1) < 1000 ? 100 : 1000; return Math.max(2, Math.min(MULT_MAX, v + d * s)); };
const fresh = mob => [mob, 1, 0, 0, 0, 10, -1, 0, 3, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

const win = new GUIComponent('TreinoWindow', css);
win.render = () => html;
const icon = new GUIComponent('TreinoIcon', ':host{--ui-mod:#c98a4b;right:3px;top:380px;width:48px;height:48px}button{width:43px;height:43px;padding:0;cursor:pointer;display:flex;align-items:center;justify-content:center}svg{width:28px;height:28px;pointer-events:none}');
icon.render = () => '<button class="ui-hudbtn" title="Campo de Treino"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle style="fill:var(--ui-gold);stroke:var(--ui-gold)" cx="12" cy="12" r="1.5"/></svg></button>';
icon.needFocus = false;
icon.mouseMode = GUIComponent.MouseMode.CROSS;

const prefs = Preferences.get('TreinoWindow', { x: 120, y: 60, hotkey: null, sets: {} }, 1.0);
let ask = null, keepOpen = false, keyControl = null, busy = false, poll = null;
let data = null, live = [], draft = [], sel = 0, tab = 'all', near = false, addMode = false, detTab = 'main';
/** Filtros da lista (salvos): elemento, nível do elemento, raça, tamanho, faixa de DEF/MDEF e só com dano reduzido. */
const filt = Object.assign({ ele: -1, elv: -1, race: -1, size: -1, def: '', taken: false, sort: 'lv' }, prefs.filt || {});
const DEF_BANDS = [['', 'DEF/MDEF: todos'], ['dlo', 'DEF baixa (até 50)'], ['dhi', 'DEF alta (200+)'], ['mlo', 'MDEF baixa (até 30)'], ['mhi', 'MDEF alta (100+)']];
const filtering = () => filt.ele >= 0 || filt.elv >= 0 || filt.race >= 0 || filt.size >= 0 || !!filt.def || filt.taken;
function defOk(r) {
	switch (filt.def) {
		case 'dlo': return r[4] <= 50;
		case 'dhi': return r[4] >= 200;
		case 'mlo': return r[5] <= 30;
		case 'mhi': return r[5] >= 100;
		default: return true;
	}
}
const dirty = new Set();

const root = () => win.getRoot();
const $ = s => root().querySelector(s);
const MOBS = () => data?.mobsById || new Map();
const name = id => mobName(id);
const eleText = (e, l) => `${ELEMENTS[e] ?? '?'} ${l}`;
/** Acompanhantes ligados (quantidade negativa = desligado, guardado na vaga). */
const grpN = c => c?.[MOB] ? Math.max(0, c[C1 + 1]) + Math.max(0, c[C1 + 3]) + Math.max(0, c[C1 + 5]) : 0;
const grpAll = c => c?.[MOB] ? Math.abs(c[C1 + 1]) + Math.abs(c[C1 + 3]) + Math.abs(c[C1 + 5]) : 0;
const fieldN = () => draft.reduce((n, c) => n + (c?.[MOB] && c[ON] ? 1 + grpN(c) : 0), 0);
/** Rodapé e, se for resultado de ação (tom), aviso no alto da janela (#782, UI-PADROES: "Aviso de resultado na janela"). `result = false`: estado da tela, só no rodapé. */
function msg(text, tone = '', result = true) { const b = $('.tr-msg'); if (b) { b.textContent = text; b.className = `grow tr-msg ${tone}`; } if (result) UiTheme.winResult(win, text, tone); }

// ---------------------------------------------------------------- servidor
async function request(line) {
	if (!ask) throw Error('Servidor indisponível.');
	const text = String(await ask('treinoui', line, 15000)), cut = text.indexOf('|');
	if (text.slice(0, cut) !== 'ok') throw Error(text.slice(cut + 1) || 'Resposta inválida do servidor.');
	return JSON.parse(text.slice(cut + 1) || '0');
}
function take(next) {
	if (!next || typeof next !== 'object' || Array.isArray(next)) return;
	data = next;
	data.mobsById = new Map(data.mobs.map(r => [r[0], r]));
	draft = data.slots.map((s, i) => dirty.has(i) ? draft[i] : (s.length ? s.slice() : null));
}
async function refresh(quiet = false) {
	if (!quiet) msg('Carregando…');
	try { take(await request('state')); } catch (e) { if (win.__active && !quiet) msg(e.message, 'error'); return; }
	if (!win.__active) return;
	if (!quiet) msg(data.best ? '' : 'O Bestiário está desligado: nenhum monstro liberado.', data.best ? '' : 'error', false);
	draw();
	tickLive();
}
async function act(work) {
	if (busy) return;
	busy = true;
	try { await work(); } catch (e) { if (win.__active) msg(e.message, 'error'); }
	busy = false;
	if (win.__active) draw();
}
async function tickLive() {
	if (!win.__active || !data?.in || busy) return;
	try { live = await request('live'); } catch (_e) { return; }
	if (win.__active) liveSlots();
}

// ---------------------------------------------------------------- sprites
const pics = new Map();   // id -> dataURL | null | Promise
/** Canvas com o monstro parado, de frente; desenha quando o sprite carregar. */
function sprite(id, cls = 'mob') {
	const box = el('div', cls), canvas = el('canvas');
	canvas.width = canvas.height = 96;
	box.append(canvas);
	loadMob(id).then(mob => { if (mob) drawMob(canvas, mob, { box: bounds(mob, 0), time: 0 }); });
	return box;
}
/** Mesmo desenho como imagem, para o SVG do mapa. */
function spriteURL(id) {
	if (pics.has(id)) { const v = pics.get(id); return typeof v === 'string' ? v : null; }
	pics.set(id, loadMob(id).then(mob => {
		if (!mob) { pics.set(id, null); return; }
		const c = document.createElement('canvas');
		c.width = c.height = 96;
		drawMob(c, mob, { box: bounds(mob, 0), time: 0 });
		pics.set(id, c.toDataURL());
		if (win.__active) drawPins();
	}));
	return null;
}

// ---------------------------------------------------------------- lista
function listRows() {
	const q = $('.tr-q').value.trim().toLowerCase();
	const rows = data.mobs.filter(r => (tab === 'all' || r[1] === Number(tab))
		&& (filt.ele < 0 || r[6] === filt.ele) && (filt.elv < 0 || r[7] === filt.elv) && (filt.race < 0 || r[8] === filt.race)
		&& (filt.size < 0 || r[9] === filt.size) && defOk(r) && (!filt.taken || (r[11] > 0 && r[11] < 100))
		&& (!q || `${name(r[0])} ${ELEMENTS[r[6]]} ${RACES[r[8]]} ${SIZES[r[9]]} ${r[0]}`.toLowerCase().includes(q)));
	const by = { lv: (a, b) => b[2] - a[2], name: (a, b) => name(a[0]).localeCompare(name(b[0])), rank: (a, b) => b[10] - a[10] || b[2] - a[2],
		hp: (a, b) => b[3] - a[3], def: (a, b) => b[4] - a[4], mdef: (a, b) => b[5] - a[5] };
	return rows.sort(by[filt.sort] || by.lv);
}
function drawList() {
	const list = $('.tr-list .ui-list');
	const rows = listRows().map(r => {
		const li = el('div', 'ui-li');
		li.dataset.mob = r[0];
		li.draggable = true;
		const mi = el('div', 'mi'), s = el('div', 's', `Lv ${r[2]} · ${eleText(r[6], r[7])} · ${RACES[r[8]] ?? '?'} · ${SIZES[r[9]] ?? '?'}`);
		if (filt.sort === 'def' || filt.sort === 'mdef' || filt.def) s.append(` · DEF ${fmt(r[4])} · MDEF ${fmt(r[5])}`);
		if (r[1]) s.append(' · ', el('b', '', TYPE[r[1]]));
		mi.append(el('div', 'n', name(r[0])), s);
		const add = el('button', 'ui-iconbtn add', '+');
		add.title = addMode ? `Adicionar como acompanhante da vaga ${sel + 1}` : `Pôr na vaga ${sel + 1}`;
		li.append(sprite(r[0]), mi, add, el('span', `rank r${r[10]}`, RANK[r[10]]));
		return li;
	});
	if (near && data.near.length) {
		rows.push(el('div', 'ui-li lock', 'Ainda em C (faltam abates para o B)'));
		for (const [id, kills, next] of data.near) {
			const li = el('div', 'ui-li lock'), mi = el('div', 'mi'), bar = el('div', 'ui-progress prog');
			li.title = `Faltam ${fmt(next - kills)} abates para liberar`;
			li.dataset.tipMob = id;
			bar.style.setProperty('--v', `${Math.round(kills / Math.max(1, next) * 100)}%`);
			bar.append(el('i'));
			mi.append(el('div', 'n', name(id)), el('div', 's', `faltam ${fmt(next - kills)} abates`));
			li.append(sprite(id), mi, bar, el('span', 'rank r1', 'C'));
			rows.push(li);
		}
	}
	if (!rows.length) rows.push(el('div', 'ui-empty', data.mobs.length ? 'Nada com esses filtros.' : 'Nenhum monstro com rank B ainda. Cace mais para liberar.'));
	$('.tr-fclear').hidden = !filtering();
	root().querySelectorAll('.tr-f').forEach(s => s.classList.toggle('on', String(filt[s.dataset.f]) !== String(s.dataset.f === 'def' ? '' : -1)));
	list.replaceChildren(...rows);
	root().querySelectorAll('.tr-tabs button[data-k]').forEach(b => {
		const c = b.querySelector('.c');
		if (c) c.textContent = fmt(data.mobs.filter(r => r[1] === Number(b.dataset.k)).length);
	});
	$('.tr-near .n').textContent = fmt(data.near.length);
	$('.tr-addbar').classList.toggle('on', addMode);
	$('.tr-addbar b').textContent = `vaga ${sel + 1}`;
}

// ---------------------------------------------------------------- mapa e vagas
function ring(c) {
	const n = Math.min(grpN(c), 20), r = 14 + c[RAIO] * 5;
	let h = `<circle class="grp" r="${r}"/>`;
	for (let k = 0; k < n; k++) {
		let x, y;
		if (c[FORM] === 2) { x = (k - (n - 1) / 2) * 7; y = -r; }
		else {
			const a = k / n * Math.PI * 2, f = c[FORM] === 1 ? 0.55 + (k * 37 % 10) / 22 : 1;
			x = Math.cos(a) * r * f; y = Math.sin(a) * r * f;
		}
		h += `<circle class="gdot" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3"/>`;
	}
	return h;
}
function drawPins() {
	$('.tr-pins').innerHTML = POS.map(([x, y], i) => {
		const c = draft[i], full = !!c?.[MOB], url = full ? spriteURL(c[MOB]) : null;
		return `<g class="pin ${full ? 'full' : ''} ${i === sel ? 'sel' : ''} ${full && !c[ON] ? 'off' : ''}" data-i="${i}" ${full ? `data-tip-mob="${c[MOB]}"` : ''} transform="translate(${x} ${y})">
			${full && grpN(c) ? ring(c) : ''}${url ? `<image href="${url}" x="-24" y="-52" width="48" height="48" preserveAspectRatio="xMidYMax meet"/>` : ''}
			<circle class="c" r="11"/><text>${i + 1}</text>${full ? `<text class="lbl" y="22">${name(c[MOB]).replace(/[<&]/g, '')}</text>` : ''}</g>`;
	}).join('');
}
/** Barra de HP e ícones da vaga; o "live" de cada segundo só mexe aqui, sem recriar o cartão (o tooltip não pisca). */
function status(bar, ico, c, i) {
	const [up, pct] = live[i] || [1, 100];
	bar.className = `ui-progress ${c[HP] === 2 ? 'exp' : pct < 30 ? 'bad' : 'ok'}`;
	bar.style.setProperty('--v', `${c[ON] && data?.in ? pct : c[ON] ? 100 : 0}%`);
	const parts = [];
	if (!c[ON]) parts.push(el('span', 'ui-dim', 'pausado'));
	else if (data?.in && !up) parts.push(el('span', 'ui-dim', 'volta em 2 s'));
	else {
		if (c[REV]) parts.push(el('span', '', '⚔'));
		if (c[HP] === 2) parts.push(el('span', '', '∞'));
		if (c[HP] === 1) parts.push(el('span', '', `×${c[MULT]}`));
		if (c[ELE] >= 0) parts.push(el('span', '', '◆'));
		if (grpN(c)) parts.push(el('span', 'ui-tag ac', data?.in && live[i] ? `+${live[i][2]}/${grpN(c)}` : `+${grpN(c)}`));
	}
	ico.replaceChildren(...parts);
}
function liveSlots() {
	root().querySelectorAll('.tr-slots .slot[data-i]').forEach(b => {
		const i = +b.dataset.i, c = draft[i], bar = b.querySelector('.ui-progress'), ico = b.querySelector('.ico');
		if (c?.[MOB] && bar && ico) status(bar, ico, c, i);
	});
}
function drawSlots() {
	const box = $('.tr-slots');
	box.replaceChildren(...draft.map((c, i) => {
		const b = el('button', `slot${i === sel ? ' sel' : ''}${dirty.has(i) ? ' dirty' : ''}`);
		b.dataset.i = i;
		const nm = el('span', 'nm'), ico = el('span', 'ico');
		nm.append(el('b', '', String(i + 1)));
		if (!c?.[MOB]) {
			b.classList.add('empty');
			const m = el('div', 'mob', '+');
			nm.append('vazia');
			b.append(m, nm, el('span'), ico);
			return b;
		}
		b.dataset.tipMob = c[MOB];
		nm.append(name(c[MOB]));
		const bar = el('div', 'ui-progress');
		bar.append(el('i'));
		status(bar, ico, c, i);
		b.append(sprite(c[MOB]), nm, bar, ico);
		return b;
	}));
	$('.tr-n-slots').textContent = draft.filter(c => c?.[MOB] && c[ON]).length;
	$('.tr-n-field').textContent = fieldN();
	$('.tr-n-max').textContent = data?.max?.[1] ?? 100;
}

// ---------------------------------------------------------------- detalhe da vaga
const seg = (key, opts, value) => `<div class="ui-seg" data-k="${key}">${opts.map(([v, t]) => `<button data-v="${v}" class="${value === v ? 'on' : ''}">${t}</button>`).join('')}</div>`;
const sw = (key, on) => `<label class="ui-switch"><input type="checkbox" data-k="${key}" ${on ? 'checked' : ''}><i></i></label>`;
const row = (lab, small, ctl) => `<div class="ui-row"><div class="lab">${lab}${small ? `<small>${small}</small>` : ''}</div>${ctl}</div>`;
function drawDet() {
	const box = $('.tr-det'), c = draft[sel], m = c?.[MOB] ? MOBS().get(c[MOB]) : null;
	const head = `<h3 class="ui-sec">Vaga ${sel + 1} · ${POS[sel][2]}</h3>`;
	if (!c?.[MOB]) { box.innerHTML = `${head}<div class="ui-empty">Vaga vazia.<br>Escolha um monstro na lista à esquerda<br>ou arraste para cá.</div>`; return; }
	if (!m) { box.innerHTML = `${head}<div class="ui-empty">${name(c[MOB])} não tem mais rank B.<br><button class="ui-btn sm danger ghost" data-act="clear">Esvaziar</button></div>`; return; }
	const hp = c[HP] === 2 ? '∞' : fmt(c[HP] === 1 ? m[3] * c[MULT] : m[3]);
	const taken = m[11] && m[11] < 100 ? `<span class="ui-tag warn">−${100 - m[11]}% dano recebido</span>` : '';
	const ele = c[ELE] >= 0 ? eleText(Math.floor(c[ELE] / 10), c[ELE] % 10) : eleText(m[6], m[7]);
	box.innerHTML = `${head}
		<div class="det-head"><div class="tr-bigpic" data-tip-mob="${m[0]}"></div><div><div class="n">${name(m[0])}</div>
			<div class="s">Lv ${m[2]} · ${TYPE[m[1]]} · rank <b class="rank r${m[10]}">${RANK[m[10]]}</b></div>
			<div class="tags"><span class="ui-tag">${ele}</span><span class="ui-tag">${RACES[m[8]] ?? '?'}</span><span class="ui-tag">${SIZES[m[9]] ?? '?'}</span>${taken}</div></div></div>
		<div class="stats"><div class="ui-stat"><span>HP</span><b>${hp}</b></div><div class="ui-stat"><span>DEF</span><b>${fmt(m[4])}</b></div><div class="ui-stat"><span>MDEF</span><b>${fmt(m[5])}</b></div></div>
		<div class="ui-tabs tr-dtabs"><button data-dt="main" class="${detTab === 'main' ? 'on' : ''}">Principal</button><button data-dt="grp" class="${detTab === 'grp' ? 'on' : ''}">Acompanhantes <span class="c">${grpN(c)}</span></button></div>
		<div class="opts">${detTab === 'grp' ? grpPanel(c, m) : mainPanel(c, m)}</div>
		<div class="acts-row">
			<button class="ui-btn sm ghost" data-act="copy" title="Revidar, vida e elemento desta vaga em todas as outras">Copiar opções para todas</button>
			<button class="ui-btn sm ghost" data-act="respawn" ${data.in ? '' : 'disabled title="Só dentro do campo"'}>Renascer agora</button>
			<button class="ui-btn sm" data-act="measure" title="Teste cronometrado do Medidor de DPS contra este dummy">Medir DPS</button>
			<button class="ui-btn sm" data-act="rot" ${data.in ? 'title="O Auto Caça bate neste dummy com cada skill e mede"' : 'disabled title="Só dentro do campo"'}>Testar rotação</button>
			<button class="ui-btn sm danger ghost" data-act="clear">Esvaziar</button></div>`;
	$('.tr-bigpic').replaceWith(Object.assign(sprite(m[0], 'mob big'), { title: '' }));
}
function mainPanel(c, m) {
	const eleOpts = [`<option value="-1">Original (${eleText(m[6], m[7])})</option>`, ...ELEMENTS.map((e, i) => `<option value="${i}" ${c[ELE] >= 0 && Math.floor(c[ELE] / 10) === i ? 'selected' : ''}>${e}</option>`)].join('');
	const lvOpts = [1, 2, 3, 4].map(l => `<option ${c[ELE] >= 0 && c[ELE] % 10 === l ? 'selected' : ''}>${l}</option>`).join('');
	return `<div class="ui-card">
		${row('Ativo', 'Desligado: a vaga fica guardada, sem monstro no mapa', sw(ON, c[ON]))}
		${row('Revidar', 'Anda, ataca e persegue como no mapa', sw(REV, c[REV]))}
		${c[REV] ? `<div class="sub">${row('Usar skills', 'Desligado: só ataque básico', sw(SKILLS, c[SKILLS]))}</div>` : ''}
		${row('Vida', c[HP] === 2 ? 'Volta a 100% ao chegar a 0: só mede dano' : c[HP] === 1 ? 'HP do monstro multiplicado' : 'HP do monstro original', seg(HP, [[0, 'Real'], [1, '×N'], [2, 'Imortal']], c[HP]))}
		${c[HP] === 1 ? `<div class="sub">${row('Multiplicador', m[3] * c[MULT] > HP_CAP ? 'Acima de 2 bi a barra enche de novo até o total; o dano é o real' : '2 a 10.000', `<span class="ui-num"><button data-n="${MULT}" data-d="-1">−</button><input value="${c[MULT]}" data-num="${MULT}"><button data-n="${MULT}" data-d="1">+</button><span class="suf">×</span></span>`)}</div>` : ''}
		${row('Elemento', 'Testar conversor e cartas de elemento', `<span class="ele-pick"><span class="ui-select"><select data-ele="e">${eleOpts}</select></span>${c[ELE] >= 0 ? `<span class="ui-select"><select data-ele="l">${lvOpts}</select></span>` : ''}</span>`)}
	</div>`;
}
function grpPanel(c, m) {
	const n = grpN(c), max = data.max[0], big = m[1] > 0, rows = [];
	for (let k = 0; k < 3; k++) {
		const id = c[C1 + k * 2], q = c[C1 + k * 2 + 1];
		if (!id) continue;
		const g = MOBS().get(id);
		rows.push(`<div class="g-row${q < 0 ? ' off' : ''}" data-tip-mob="${id}"><label class="ui-switch" title="${q < 0 ? 'Ligar' : 'Desligar'} sem tirar da vaga"><input type="checkbox" data-gon="${k}" ${q > 0 ? 'checked' : ''}><i></i></label><div class="g-pic" data-id="${id}"></div><div class="mi"><div class="n">${name(id)}</div>
			<div class="s">Lv ${g?.[2] ?? '?'} · ${g ? eleText(g[6], g[7]) : ''} · <b class="rank r${g?.[10] ?? 0}">${RANK[g?.[10] ?? 0]}</b></div></div>
			<span class="ui-num"><button data-q="${k}" data-d="-1">−</button><input value="${Math.abs(q)}" readonly><button data-q="${k}" data-d="1">+</button></span>
			<button class="ui-iconbtn" data-rm="${k}" title="Tirar">×</button></div>`);
	}
	const own = c[BEH] === 1;
	return `<div class="ui-card">
		${rows.length ? row('Acompanhantes ativos', n < grpAll(c) ? `${n} de ${grpAll(c)} ligados` : 'Desligar todos guarda o grupo na vaga', `<label class="ui-switch"><input type="checkbox" data-gall ${n > 0 ? 'checked' : ''}><i></i></label>`) : ''}
		<div class="tr-gbox"><div class="gcount"><span><b>${n}</b> de ${max} nesta vaga</span><span class="ui-muted">${fieldN()} de ${data.max[1]} no campo</span></div>
		<div class="ui-progress ${n >= max ? 'bad' : ''}" style="--v:${n / max * 100}%;height:4px"><i></i></div>
		<div class="glist">${rows.join('') || '<div class="ui-empty">Nenhum acompanhante.</div>'}</div>
		<button class="ui-btn sm ${addMode ? 'on' : ''}" data-act="addon" ${rows.length >= 3 ? 'disabled title="Até 3 tipos por vaga"' : ''}>+ Adicionar da lista</button></div>
	</div>
	<div class="ui-card">
		${row('Formação', '', seg(FORM, [[0, 'Anel'], [1, 'Espalhado'], [2, 'Fila']], c[FORM]))}
		${row('Raio', 'células em volta do principal', `<span class="ui-num"><button data-n="${RAIO}" data-d="-1">−</button><input value="${c[RAIO]}" readonly><button data-n="${RAIO}" data-d="1">+</button></span>`)}
		${row('Seguem o principal', 'Andam junto, como escravos de MVP', sw(FOLLOW, c[FOLLOW]))}
		${big ? row('Escolta própria', `Deixar o ${name(m[0])} invocar os escravos dele`, sw(ESCORT, c[ESCORT])) : ''}
		${row('Renascer', c[RESP] ? 'O grupo volta junto quando o último morre' : 'Cada um volta 2 s depois de morrer', seg(RESP, [[0, 'Individual'], [1, 'Em onda']], c[RESP]))}
		${row('Comportamento', '', seg(BEH, [[0, 'Igual à vaga'], [1, 'Próprio']], c[BEH]))}
		${own ? `<div class="sub">${row('Revidar', '', sw(GREV, c[GREV]))}${row('Vida', '', seg(GHP, [[0, 'Real'], [1, 'Imortal']], c[GHP]))}</div>` : ''}
	</div>
	<div class="ui-muted tr-hint">Acompanhantes seguem a regra do campo: rank B ou mais, sem exp, drop ou contagem.</div>`;
}
function fillGroupPics() { root().querySelectorAll('.g-pic[data-id]').forEach(n => n.replaceWith(sprite(Number(n.dataset.id)))); }

// ---------------------------------------------------------------- edição
function touch(i) { dirty.add(i); drawSlots(); drawPins(); drawDet(); fillGroupPics(); drawFoot(); }
function put(i, mob) {
	const c = draft[i];
	draft[i] = c?.[MOB] ? Object.assign(c.slice(), { [MOB]: mob }) : fresh(mob);
	sel = i;
	touch(i);
}
function addCompanion(mob) {
	const c = draft[sel];
	if (!c?.[MOB]) { msg('Escolha o monstro principal da vaga antes.', 'error'); return; }
	const room = data.max[0] - grpN(c);
	if (room <= 0) { msg(`No máximo ${data.max[0]} acompanhantes por vaga.`, 'error'); return; }
	if (fieldN() >= data.max[1]) { msg(`O campo inteiro aceita até ${data.max[1]} monstros.`, 'error'); return; }
	for (let k = 0; k < 3; k++) if (c[C1 + k * 2] === mob) { const q = c[C1 + k * 2 + 1]; c[C1 + k * 2 + 1] = Math.min(10, Math.abs(q) + 1); touch(sel); drawList(); return; }
	const k = [0, 1, 2].find(k => !c[C1 + k * 2]);
	if (k === undefined) { msg('Até 3 tipos de acompanhante por vaga.', 'error'); return; }
	c[C1 + k * 2] = mob; c[C1 + k * 2 + 1] = Math.min(4, room);
	if ([0, 1, 2].every(k => c[C1 + k * 2])) addMode = false;
	touch(sel); drawList();
}
function drawFoot() {
	$('.tr-apply').disabled = !dirty.size;
	$('.tr-undo').disabled = !dirty.size;
	$('.tr-apply').textContent = dirty.size ? `Aplicar mudanças (${dirty.size})` : 'Aplicar mudanças';
	const where = $('.tr-where');
	where.textContent = data?.in ? 'Dentro do campo' : 'Fora do campo';
	where.className = `tr-where ui-tag ${data?.in ? 'ok' : ''}`;
	$('.tr-go').textContent = data?.in ? 'Sair do campo' : 'Entrar no campo';
	$('.tr-heal').disabled = !data?.in;
	$('.tr-buff').disabled = !data?.in || !data?.buffer;
	$('.tr-buff').title = data?.buffer ? 'Os buffs do Master Buffer (arpg_hub), só dentro do campo' : 'O Master Buffer não está no jogo: um GM pode trazê-lo de volta no Editor de NPCs';
	const sets = $('.tr-sets'), names = Object.keys(prefs.sets || {});
	sets.innerHTML = `<option value="">Conjuntos…</option>${names.map(n => `<option value="l:${encodeURIComponent(n)}">Carregar: ${n.replace(/[<&]/g, '')}</option>`).join('')}`
		+ `<option value="s">+ Salvar as vagas como conjunto…</option>${names.map(n => `<option value="d:${encodeURIComponent(n)}">Apagar: ${n.replace(/[<&]/g, '')}</option>`).join('')}`;
}
const apply = () => act(async () => {
	for (const i of [...dirty].sort((a, b) => a - b)) {
		const c = draft[i];
		msg(`Salvando a vaga ${i + 1}…`);
		take(await request(c?.[MOB] ? `set ${i} ${c.join(' ')}` : `clear ${i}`).catch(e => { throw Error(`Vaga ${i + 1}: ${e.message}`); }));
		dirty.delete(i);
		draft[i] = data.slots[i].length ? data.slots[i].slice() : null;
	}
	msg(data.in ? 'Pronto: os dummies já mudaram no campo.' : 'Salvo. Entre no campo para lutar.', 'good');
});

function draw() {
	if (!win.__active || !data) return;
	drawList(); drawPins(); drawSlots(); drawDet(); fillGroupPics(); drawFoot();
}

// ---------------------------------------------------------------- janela
win.setTransport = fn => { ask = fn; };
/** Tela de morte (#1096): está num Campo de Treino? E renascer de graça onde caiu (rejeita com o motivo). */
win.dentro = async () => await request('dentro') === 1;
win.renascer = () => request('renascer');
win.open = function () { keepOpen = true; if (!this.__active) this.append(); refresh(); };
win.close = function () { keepOpen = false; this.remove(); };
win.toggle = function () { if (this.__active) this.close(); else this.open(); };
/** "@@event treino abrir": o Instrutor de Prontera. */
win.serverEvent = function (text) { if (text.trim() === 'abrir') this.open(); };
win.init = function () {
	const r = this.getRoot();
	SkillTooltip.delegate(r, '[data-tip-skill]', n => +n.dataset.tipSkill || null);
	MobTooltip.delegate(r, '[data-mob], [data-tip-mob]', n => +(n.dataset.mob || n.dataset.tipMob), n => {
		const i = n.closest('[data-i]')?.dataset.i;
		return { treino: i !== undefined ? draft[+i] : null, foot: n.dataset.mob ? [addMode ? 'Clique: acompanhante' : `Clique: pôr na vaga ${sel + 1}`] : [] };
	});
	this._host.style.left = `${prefs.x}px`; this._host.style.top = `${prefs.y}px`;
	this.draggable('.tr-title');
	const opts = (all, list) => `<option value="-1">${all}</option>${list.map((t, i) => `<option value="${i}">${t}</option>`).join('')}`;
	const sel4 = f => root().querySelector(`.tr-f[data-f=${f}]`);
	sel4('ele').innerHTML = opts('Elemento: todos', ELEMENTS);
	sel4('elv').innerHTML = `<option value="-1">Nível: todos</option>${[1, 2, 3, 4].map(l => `<option value="${l}">Nível ${l}</option>`).join('')}`;
	sel4('race').innerHTML = opts('Raça: todas', RACES);
	sel4('size').innerHTML = opts('Tamanho: todos', SIZES);
	sel4('def').innerHTML = DEF_BANDS.map(([v, t]) => `<option value="${v}">${t}</option>`).join('');
	const saveFilt = () => { prefs.filt = { ...filt }; prefs.save?.(); };
	const showFilt = () => {
		root().querySelectorAll('.tr-f').forEach(s => { s.value = String(filt[s.dataset.f]); });
		$('.tr-sort').value = filt.sort;
		$('.tr-chip[data-c=taken]').classList.toggle('on', filt.taken);
	};
	showFilt();
	root().querySelectorAll('.tr-f').forEach(s => s.addEventListener('change', () => {
		filt[s.dataset.f] = s.dataset.f === 'def' ? s.value : Number(s.value);
		saveFilt(); if (data) drawList();
	}));
	$('.tr-chip[data-c=taken]').addEventListener('click', () => { filt.taken = !filt.taken; showFilt(); saveFilt(); if (data) drawList(); });
	$('.tr-fclear').addEventListener('click', () => {
		Object.assign(filt, { ele: -1, elv: -1, race: -1, size: -1, def: '', taken: false });
		showFilt(); saveFilt(); if (data) drawList();
	});
	$('.tr-close').addEventListener('click', () => this.close());
	$('.tr-help').addEventListener('click', () => { $('.tr-helpbox').hidden = false; });
	$('.tr-help-done').addEventListener('click', () => { $('.tr-helpbox').hidden = true; });
	bindRot();
	$('.tr-q').addEventListener('input', () => data && drawList());
	$('.clr').addEventListener('click', () => { $('.tr-q').value = ''; if (data) drawList(); });
	$('.tr-sort').addEventListener('change', e => { filt.sort = e.target.value; prefs.filt = { ...filt }; prefs.save?.(); if (data) drawList(); });
	$('.tr-near').addEventListener('click', () => { near = !near; $('.tr-near').classList.toggle('on', near); if (data) drawList(); });
	$('.tr-addoff').addEventListener('click', () => { addMode = false; draw(); });
	$('.tr-apply').addEventListener('click', apply);
	$('.tr-undo').addEventListener('click', () => {
		if (!data || !dirty.size) return;
		dirty.clear();
		addMode = false;
		draft = data.slots.map(s => s.length ? s.slice() : null);
		draw();
		msg('Mudanças desfeitas: as vagas voltaram ao que está salvo.', 'good');
	});
	$('.tr-go').addEventListener('click', () => act(async () => {
		if (data?.in) { msg('Saindo…'); await request('leave'); }
		else {
			if (dirty.size) await apply();
			msg('Entrando no campo…');
			await request('enter');
		}
		setTimeout(() => { if (win.__active) refresh(true).then(() => msg('')); }, 2500);   // o teleporte costuma reabrir a janela; se não, relê aqui
	}));
	$('.tr-heal').addEventListener('click', () => act(async () => { await request('heal'); msg('Vida, SP e AP cheios; recargas zeradas.', 'good'); }));
	$('.tr-buff').addEventListener('click', () => act(async () => { await request('buff'); msg('Buffs do Master Buffer aplicados.', 'good'); }));
	$('.tr-clearall').addEventListener('click', e => {
		const b = e.currentTarget;
		if (!b.classList.contains('armed')) { b.classList.add('armed'); b.textContent = 'Clique de novo para esvaziar'; setTimeout(() => { b.classList.remove('armed'); b.textContent = 'Esvaziar todas'; }, 3000); return; }
		b.classList.remove('armed'); b.textContent = 'Esvaziar todas';
		draft.forEach((c, i) => { if (c) { draft[i] = null; dirty.add(i); } });
		draw();
	});
	$('.tr-sets').addEventListener('change', e => {
		const v = e.target.value; e.target.value = '';
		if (v === 's') { $('.tr-savebox').hidden = false; $('.tr-setname').value = ''; $('.tr-setname').focus(); return; }
		const n = decodeURIComponent(v.slice(2));
		if (v.startsWith('l:') && prefs.sets[n]) {
			prefs.sets[n].forEach((c, i) => { const now = JSON.stringify(draft[i] || null); if (JSON.stringify(c) !== now) { draft[i] = c ? c.slice() : null; dirty.add(i); } });
			msg(`"${n}" carregado. Clique em Aplicar mudanças.`, 'good');
			draw();
		} else if (v.startsWith('d:')) { delete prefs.sets[n]; prefs.save?.(); drawFoot(); msg(`"${n}" apagado.`, 'good'); }
	});
	$('.tr-save-no').addEventListener('click', () => { $('.tr-savebox').hidden = true; });
	$('.tr-save-yes').addEventListener('click', () => {
		const n = $('.tr-setname').value.trim();
		if (!n) return;
		prefs.sets = { ...(prefs.sets || {}), [n]: draft.map(c => c ? c.slice() : null) };
		prefs.save?.();
		$('.tr-savebox').hidden = true;
		drawFoot();
		msg(`Conjunto "${n}" salvo.`, 'good');
	});
	r.addEventListener('click', e => {
		if (!data) return;
		const t = e.target;
		const tb = t.closest('.tr-tabs button'); if (tb) { tab = tb.dataset.k; r.querySelectorAll('.tr-tabs button').forEach(b => b.classList.toggle('on', b === tb)); drawList(); return; }
		const dt = t.closest('.tr-dtabs button'); if (dt) { detTab = dt.dataset.dt; addMode = false; drawDet(); fillGroupPics(); drawList(); return; }
		const pick = t.closest('[data-i]'); if (pick && !t.closest('.tr-det')) { sel = +pick.dataset.i; addMode = false; draw(); return; }
		const li = t.closest('.ui-li[data-mob]'); if (li) { const id = +li.dataset.mob; if (addMode) addCompanion(id); else put(sel, id); return; }
		const c = draft[sel];
		const a = t.closest('[data-act]')?.dataset.act;
		if (a === 'addon') { addMode = !addMode; drawDet(); fillGroupPics(); drawList(); return; }
		if (a === 'clear') { draft[sel] = null; touch(sel); return; }
		if (a === 'copy' && c) { draft.forEach((o, i) => { if (o && i !== sel) { [REV, SKILLS, HP, MULT, ELE].forEach(k => { o[k] = c[k]; }); dirty.add(i); } }); draw(); msg('Opções copiadas. Clique em Aplicar mudanças.', 'good'); return; }
		if (a === 'respawn') { act(async () => { await request(`respawn ${sel}`); msg(`Vaga ${sel + 1} renasceu.`, 'good'); }); return; }
		if (a === 'measure' && c?.[MOB]) { globalThis.__dpsWindow?.measure?.(dummyOf(sel)); return; }
		if (a === 'rot' && c?.[MOB]) { openRot(); return; }
		if (!c) return;
		const s = t.closest('.ui-seg[data-k] > button'); if (s) { c[+s.parentElement.dataset.k] = +s.dataset.v; touch(sel); return; }
		const nb = t.closest('[data-n]'); if (nb) { const k = +nb.dataset.n, lim = [1, 5]; c[k] = k === MULT ? multStep(c[k], +nb.dataset.d) : Math.max(lim[0], Math.min(lim[1], c[k] + +nb.dataset.d)); touch(sel); return; }
		const qb = t.closest('[data-q]'); if (qb) {
			const k = C1 + +qb.dataset.q * 2 + 1, d = +qb.dataset.d;
			if (d > 0 && c[k] > 0 && (grpN(c) >= data.max[0] || fieldN() >= data.max[1])) { msg('Chegou no limite de acompanhantes.', 'error'); return; }
			const v = Math.max(1, Math.min(10, Math.abs(c[k]) + d));
			c[k] = c[k] < 0 ? -v : v; touch(sel); return;
		}
		const rm = t.closest('[data-rm]'); if (rm) { const k = C1 + +rm.dataset.rm * 2; c[k] = 0; c[k + 1] = 0; touch(sel); return; }
	});
	r.addEventListener('change', e => {
		const c = draft[sel], t = e.target;
		if (!c) return;
		if (t.matches('input[type=checkbox][data-k]')) { c[+t.dataset.k] = t.checked ? 1 : 0; touch(sel); }
		else if (t.matches('[data-gon], [data-gall]')) {
			const ks = t.dataset.gall !== undefined ? [0, 1, 2] : [+t.dataset.gon], next = c.slice();
			for (const k of ks) if (next[C1 + k * 2]) next[C1 + k * 2 + 1] = t.checked ? Math.abs(next[C1 + k * 2 + 1]) : -Math.abs(next[C1 + k * 2 + 1]);
			const field = fieldN() - grpN(c) + grpN(next);
			if (t.checked && (grpN(next) > data.max[0] || field > data.max[1])) { t.checked = false; msg(`Passaria do limite (${data.max[0]} por vaga, ${data.max[1]} no campo).`, 'error'); return; }
			draft[sel] = next; touch(sel);
		}
		else if (t.matches('[data-num]')) { const v = Math.round(+t.value); c[+t.dataset.num] = Math.max(2, Math.min(MULT_MAX, v || 10)); touch(sel); }
		else if (t.matches('[data-ele]')) {
			const e2 = +(r.querySelector('[data-ele=e]').value), l = +(r.querySelector('[data-ele=l]')?.value || 1);
			c[ELE] = e2 < 0 ? -1 : e2 * 10 + l; touch(sel);
		}
	});
	r.addEventListener('dragstart', e => { const li = e.target.closest?.('[data-mob]'); if (li) e.dataTransfer.setData('text/plain', li.dataset.mob); });
	r.addEventListener('dragover', e => { if (e.target.closest?.('[data-i], .tr-det')) e.preventDefault(); });
	r.addEventListener('drop', e => {
		const id = +e.dataTransfer.getData('text/plain'); if (!id || !data) return;
		const p = e.target.closest?.('[data-i]');
		e.preventDefault();
		if (p) put(+p.dataset.i, id); else if (e.target.closest?.('.tr-det')) put(sel, id);
	});
	keyControl = mountHotkeyControl({
		root: r, record: $('.tr-key'), clear: $('.tr-key-clear'), theme: 'dark',
		get: hotkey.key, set: hotkey.set
	});
};
win.onAppend = function () { clearInterval(poll); poll = setInterval(tickLive, 1000); if (data) draw(); };
// ---------------------------------------------------------------- Medir DPS e Testar a rotação (#604, #606)
/** Dados do dummy da vaga para o Medidor de DPS (aparecem no resultado do teste). */
function dummyOf(i) {
	const c = draft[i], m = MOBS().get(c?.[MOB]);
	if (!m) return { name: name(c?.[MOB]), mobId: c?.[MOB], slot: i, desc: '' };
	const ele = c[ELE] >= 0 ? eleText(Math.floor(c[ELE] / 10), c[ELE] % 10) : eleText(m[6], m[7]);
	const hp = c[HP] === 2 ? 'imortal' : c[HP] === 1 ? `vida ×${c[MULT]}` : 'vida real';
	return { name: name(m[0]), mobId: m[0], slot: i, desc: `${ele} · ${SIZES[m[9]] ?? '?'} · ${RACES[m[8]] ?? '?'} · DEF ${fmt(m[4])} · MDEF ${fmt(m[5])} · ${hp}` };
}
const skName = id => (id ? DB.getSkillName?.(id) || `Skill #${id}` : 'Só ataque básico');
let rotIds = [], rotPoll = 0, rotLast = null;
async function openRot() {
	const box = $('.tr-rotbox');
	$('.tr-rot-cfg').hidden = false; $('.tr-rot-run').hidden = true;
	$('.tr-rot-dummy').textContent = `Vaga ${sel + 1} · ${dummyOf(sel).name}`;
	box.hidden = false;
	$('.tr-rot-steps').innerHTML = '<span class="ui-muted">Lendo o rodízio do Auto Caça…</span>';
	try { rotIds = await request('rotinfo'); } catch (e) { $('.tr-rot-steps').innerHTML = `<span class="ui-bad-tx">${e.message}</span>`; return; }
	$('.tr-rot-steps').innerHTML = `<label class="ui-check"><input type="checkbox" checked disabled><i></i><b>Rotação inteira</b> <span class="ui-muted">(${rotIds.length} skills do Auto Caça + ataque básico)</span></label>`
		+ rotIds.map(id => `<label class="ui-check"><input type="checkbox" checked data-rs="${id}"><i></i>${skName(id)} sozinha</label>`).join('')
		+ '<label class="ui-check"><input type="checkbox" checked data-rs="0"><i></i>Só ataque básico</label>'
		+ (rotIds.length ? '' : '<span class="ui-warn-tx">O rodízio do Auto Caça está vazio: monte na aba Ataque (Sugerir pela classe) para medir as skills.</span>');
	rotTotal();
}
function rotTotal() {
	const d = +$('.tr-rot-dur .on').dataset.d, n = 1 + root().querySelectorAll('[data-rs]:checked').length;
	$('.tr-rot-total').textContent = `${n} etapas de ${d} s: uns ${Math.ceil(n * (d + 6) / 60)} min no total, com a preparação entre elas.`;
}
async function startRot() {
	const d = +$('.tr-rot-dur .on').dataset.d;
	const ids = [...root().querySelectorAll('[data-rs]:checked')].map(i => +i.dataset.rs);
	const skills = ids.filter(Boolean), basic = ids.includes(0) ? 1 : 0;
	await globalThis.__dpsWindow?.power?.(true);   // #614: desligado, o servidor não soma os golpes do teste
	try { rotLast = await request(`rotacao ${sel} ${d} ${skills.join(',') || '-'} ${basic}`); } catch (e) { msg(e.message, 'error'); $('.tr-rotbox').hidden = true; return; }
	$('.tr-rot-cfg').hidden = true; $('.tr-rot-run').hidden = false;
	root().querySelectorAll('.tr-rot-run .tr-rot-x, .tr-rot-use').forEach(b => { b.hidden = true; });
	$('.tr-rot-stop').hidden = false;
	$('.tr-rot-res').innerHTML = '';
	drawRot(rotLast);
	clearInterval(rotPoll);
	rotPoll = setInterval(async () => {
		try { rotLast = await request('rotstate'); } catch { return; }
		drawRot(rotLast);
		if (!rotLast.on) { clearInterval(rotPoll); rotPoll = 0; rotDone(rotLast); }
	}, 1000);
}
const stepName = s => (s[1] ? 'Rotação inteira' : s[0] ? `${skName(s[0])} sozinha` : 'Só ataque básico');
function drawRot(r) {
	$('.tr-rot-rows').innerHTML = r.steps.map((s, i) => {
		const now = r.on && i === r.i, done = i < r.i || (!r.on && s[6] > 0);
		const v = done ? `${fmt(s[2] / Math.max(1, s[6]))} DPS` : now ? (r.phase === 1 ? 'indo bater…' : r.phase === 2 ? `faltam ${r.left} s` : 'preparando…') : 'na fila';
		const pct = done ? 100 : now && r.phase === 2 ? Math.round((r.secs - r.left) * 100 / r.secs) : 0;
		return `<div class="r"><span>${stepName(s)}</span><div class="ui-progress" style="--v:${pct}%"><i></i></div><span class="v ${done ? '' : 'ui-muted'}">${v}</span></div>`;
	}).join('');
}
function rotDone(r) {
	$('.tr-rot-stop').hidden = true;
	root().querySelectorAll('.tr-rot-run .tr-rot-x').forEach(b => { b.hidden = false; });
	if (r.err) { $('.tr-rot-res').innerHTML = `<div class="ui-note warn"><span>${r.err}</span></div>`; return; }
	const full = r.steps.find(s => s[1]), rot = full && full[6] ? full[2] / full[6] : 0;
	const rows = r.steps.filter(s => !s[1] && s[6] > 0).map(s => ({ id: s[0], dps: s[2] / s[6], use: s[3] ? s[2] / s[3] : 0, perSp: s[4] ? s[2] / s[4] : 0 })).sort((a, b) => b.dps - a.dps);
	const basic = rows.find(x => !x.id), sk = rows.filter(x => x.id);
	const worse = basic ? sk.filter(x => x.dps < basic.dps) : [];
	const low = sk.filter(x => x.perSp).reduce((m, x) => (!m || x.perSp < m.perSp ? x : m), null);
	const tip = worse.length ? `${worse.map(x => skName(x.id)).join(', ')} sozinha rende menos que só o ataque básico: tirar do rodízio deixa mais SP para as outras.`
		: low ? `${skName(low.id)} tem o pior dano por SP (${fmt(low.perSp)}): fica por último.` : '';
	const m = dummyOf(r.slot);
	$('.tr-rot-res').innerHTML = `<h3 class="ui-sec">Ranking real (contra ${m.name})</h3>
		<table class="ui-table"><thead><tr><th>#</th><th>Etapa</th><th class="r">DPS sozinha</th><th class="r">Dano por uso</th><th class="r">Dano por SP/AP</th><th class="r">vs a rotação</th></tr></thead><tbody>
		${rows.map((x, i) => `<tr><td>${i + 1}</td><td data-tip-skill="${x.id || ''}">${skName(x.id)}</td><td class="r">${fmt(x.dps)}</td><td class="r">${x.use ? fmt(x.use) : '—'}</td><td class="r">${x.perSp ? fmt(x.perSp) : '—'}</td><td class="r">${rot ? Math.round(x.dps * 100 / rot) : 0}%</td></tr>`).join('')}
		<tr><td></td><td><b>Rotação inteira</b></td><td class="r"><b>${fmt(rot)}</b></td><td></td><td></td><td class="r">100%</td></tr></tbody></table>
		${sk.length ? `<div class="ui-note info"><span>Ordem sugerida para o rodízio: <b>${sk.map(x => skName(x.id)).join(' → ')}</b>. ${tip}</span></div>` : ''}`;
	$('.tr-rot-use').hidden = !sk.length;
	globalThis.__dpsMeter?.addRotation?.({ dummy: m, secs: r.secs, rot, rows: rows.map(x => [x.id, Math.round(x.dps)]) });
}
function bindRot() {
	$('.tr-rot-dur').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; b.parentElement.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); rotTotal(); });
	$('.tr-rot-steps').addEventListener('change', rotTotal);
	$('.tr-rot-go').addEventListener('click', startRot);
	$('.tr-rot-stop').addEventListener('click', async () => { try { await request('rotstop'); } catch { /* o poll mostra */ } });
	root().querySelectorAll('.tr-rot-x').forEach(b => b.addEventListener('click', () => { $('.tr-rotbox').hidden = true; }));
	$('.tr-rot-use').addEventListener('click', () => {
		const p = Preferences.get('BotSugerir', { by: 'm' }, 1.0);
		p.by = 'm'; p.save();
		$('.tr-rotbox').hidden = true;
		msg('Pronto: o Sugerir pela classe do Auto Caça vai ordenar pelo dano medido (o teste já entrou na medida).', 'good');
	});
}

win.onRemove = function () {
	clearInterval(rotPoll); rotPoll = 0;
	clearInterval(poll);
	keyControl?.cancel?.();
	prefs.x = this._host.offsetLeft; prefs.y = this._host.offsetTop; prefs.save?.();
};
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	const over = [...root().querySelectorAll('.ui-dialog')].find(n => !n.hidden);
	if (over) over.hidden = true;
	else if (addMode) { addMode = false; draw(); }
	else this.close();
	return false;
};
icon.init = function () {
	const b = this.getRoot().querySelector('button');
	b.addEventListener('mousedown', event => event.stopImmediatePropagation());
	b.addEventListener('click', () => win.toggle());
};
// Teleporte desmonta as janelas: ao voltar (entrar ou sair do campo), reabre e relê.
icon.onAppend = function () { if (keepOpen && !win.__active) { win.append(); setTimeout(() => { if (win.__active) refresh(true); }, 2500); } };

// Tooltip de monstro: o que a vaga muda nele (#502).
MobTooltip.addSection({ id: 'treino', order: 5, label: 'No Campo de Treino', provider: 'Campo de Treino', render(id, ctx) {
	const c = ctx.opts?.treino;
	if (!c?.[MOB] || c[MOB] !== id) return null;
	const s = el('div', 's'), h = el('div', 'sh'), g = el('div', 'grid');
	h.append(el('span', '', 'No Campo de Treino'));
	s.append(h);
	const rows = [['Vida', c[HP] === 2 ? 'Imortal' : c[HP] === 1 ? `×${c[MULT]}` : 'Real'], ['Revida', c[REV] ? (c[SKILLS] ? 'Sim, com skills' : 'Sim, sem skills') : 'Não']];
	if (c[ELE] >= 0) rows.push(['Elemento', eleText(Math.floor(c[ELE] / 10), c[ELE] % 10)]);
	if (grpN(c)) rows.push(['Acompanhantes', String(grpN(c))]);
	if (!c[ON]) rows.push(['Estado', 'Pausado']);
	for (const [k, v] of rows) g.append(el('span', '', k), el('b', '', v));
	s.append(g);
	return s;
} });

export const treinoIcon = UIManager.addComponent(icon);
// Atalho pelo hub (épico 40): abre/fecha no mapa; a HUD lê a tecla do hub (icon.hotkey). prefs.hotkey segue como cópia.
const hotkey = Hotkeys.register({
	id: 'treino.open', label: 'Abrir o Campo de Treino', module: 'Campo de Treino', group: 'caca', icon: treinoIcon,
	legacy: { prefs: prefs, field: 'hotkey' }, when: () => icon.__active, run: () => win.toggle(),
});
export default UIManager.addComponent(win);
