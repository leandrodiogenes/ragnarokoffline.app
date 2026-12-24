/**
 * UI/Components/MapaMonstros/MapaMonstrosWindow.js — Monstros do mapa (#1055, épico 67): ver, mudar, pôr e tirar onde nasce cada monstro, no
 * mapa em que o GM está. Só GM 99. Servidor: módulo Midgard `mapmobs` (@mapmobui, formatos no mapmobs.hpp). Prévia: docs/mapas/spawns-preview.html.
 *
 * - Nada vale até Salvar; depois vale na hora, sem reiniciar. O rascunho é por mapa: teleportar ou trocar de mapa não perde o que não foi salvo.
 * - Linha do jogo tirada continua na lista (Tirado), para poder voltar. MVP segue o relógio das Caçadas e o monstro que o Editor de monstros põe
 *   no mapa segue a aba Onde nasce dele: os dois só aparecem aqui, com o botão que leva ao lugar certo.
 * - Áreas no chão e no minimapa, e o clique que marca o lugar: AreasNoChao. Escolher monstro: MobPicker.
 * - Abrir de fora: globalThis.__mapaMonstros.open(). Cartão no Esc e atalho (sem tecla de fábrica).
 * Instalado por scripts/mochila/mapa_monstros.py.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import WinResize from 'UI/Components/UiTheme/WinResize.js';
import NotifyCenter from 'UI/Components/NotifyCenter/NotifyCenter.js';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import ItemEditLive from 'UI/Components/ItemEditor/ItemEditLive.js';
import MobPicker, { lower } from 'UI/Components/ItemEditor/MobPicker.js';
import MobTooltip, { mapDisplay } from 'UI/Components/Tooltips/MobTooltip.js';
import AreasNoChao from './AreasNoChao.js';

const prefs = Preferences.get('MapaMonstrosWindow', { w: 0, h: 0, ground: true }, 1.0);
const SIZE = { minW: 620, minH: 620, defW: 660, defH: 800 };
const QTY = 500, RADIUS = 60, PICK = 30, NEW = { q: 10, s: 5, r: 10 };
const COLORS = ['#ffd35c', '#6ec6ff', '#ff9f6b', '#b79cff', '#7fe0a0', '#ff8fb5', '#e6e67a', '#8fe3e0'];   // tema: dado (cor de cada área no chão)
const UNITS = [[1, 'segundos'], [60, 'minutos'], [3600, 'horas']];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const num = n => Math.round(n).toLocaleString('pt-BR');
const dec = n => String(+n.toFixed(1)).replace('.', ',');
const span = s => (s >= 3600 ? `${dec(s / 3600)} h` : s >= 60 ? `${dec(s / 60)} min` : `${s} s`);
const side = r => r * 2 + 1;

const CSS = `
:host{--ui-mod:#7fae5a}
#MapaMonstrosWindow{position:relative;width:${SIZE.defW}px;height:${SIZE.defH}px;max-width:calc(100vw - 10px);max-height:calc(100vh - 10px);display:flex;flex-direction:column}
.mz-title{touch-action:none}
.mz-title small{color:var(--ui-tx-3);font-weight:400;margin-left:6px}
.hint{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 1px)}
.mz-st{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:var(--ui-gap);flex:none}
.mz-st b{overflow:hidden;text-overflow:ellipsis}
.mz-bar{display:flex;gap:10px;align-items:center;flex:none}
.mz-bar .ui-search{flex:1;min-width:0}.mz-bar label,.mz-bar .ui-btn{flex:none}
.mz-tab{flex:1;min-height:0;overflow:hidden scroll;position:relative}
.mz-tab table{table-layout:fixed}
.mz-tab th:nth-child(1){width:46px}.mz-tab th:nth-child(3){width:70px}.mz-tab th:nth-child(4){width:168px}.mz-tab th:nth-child(5){width:78px}.mz-tab th:nth-child(6){width:92px}
.mz-tab tr[data-k]{cursor:pointer}.mz-tab td{height:42px}.mz-tab td:first-child{padding-right:0}
.mz-tab canvas{width:36px;height:36px;display:block}
.mz-tab .nm b,.mz-tab .wh{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.mz-tab .nm b{font-weight:600}
.mz-tab small{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px)}
.mz-tab .off td:not(:last-child){opacity:.45}.mz-tab .off b{text-decoration:line-through}
.mz-tab .ui-tag{min-width:60px;box-sizing:border-box;justify-content:center;text-align:center}
.mz-none{position:absolute;left:0;right:0;top:34px;padding:34px 20px;text-align:center;color:var(--ui-tx-3);pointer-events:none}
.mz-ed{flex:none}.mz-ed .ui-card-body{gap:4px}
.mz-ed .ln{display:grid;grid-template-columns:92px minmax(0,1fr);gap:10px;align-items:center;min-height:34px}
.mz-ed .ln>span{color:var(--ui-tx-2)}.mz-ed .ln>div{display:flex;gap:8px;align-items:center;min-width:0}
.mz-ed .ui-seg button{min-width:88px}   /* o negrito do escolhido não empurra o vizinho */
.mz-ed .ui-input{width:74px;text-align:right}
.mz-ed .ui-range{flex:1;min-width:0}.mz-ed output{width:92px;flex:none;font-variant-numeric:tabular-nums}
.mz-pick{min-width:122px}.mz-note{min-height:36px;display:flex;align-items:center;gap:8px}.mz-note .hint{flex:1;min-width:0}
.mz-note .ui-btn{min-width:130px}
.mz-foot .st{min-width:112px;text-align:right;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 1px);font-variant-numeric:tabular-nums}
.mz-foot .grow{flex:1}.mz-foot .mz-save,.mz-foot .mz-discard{min-width:96px}.mz-foot .mz-reset{min-width:190px}
.ui-dialog{z-index:110}.ui-dialog[hidden]{display:none}
.ui-dialog .box{width:min(600px,96%);max-height:92%;display:flex;flex-direction:column;gap:8px;overflow:hidden}
.ui-dialog .box.wide{height:92%}
.ui-dialog .box>:not(h3):not(p):not(.acts){margin:0 14px}
.ui-dialog .acts .grow{flex:1}
`;

const win = new GUIComponent('MapaMonstrosWindow', CSS + MobPicker.CSS);
win.render = () => `<div id="MapaMonstrosWindow" class="ui-win ui-scope">
<div class="mz-title ui-win-title"><span class="ui-title-text">Monstros do mapa<small class="mz-map">&nbsp;</small></span>
	<button class="ui-titlebtn mz-help" title="Como funciona">?</button><button class="ui-titlebtn ui-x mz-close" title="Fechar (Esc)">×</button></div>
<div class="ui-win-body">
	<div class="mz-st"><div class="ui-stat" data-s="n"><span>Monstros</span><b>–</b></div><div class="ui-stat" data-s="lv" title="Média de quem dá EXP, sem MVP"><span>Nível médio</span><b>–</b></div><div class="ui-stat" data-s="xp"><span>EXP se matar todos</span><b>–</b></div><div class="ui-stat" data-s="sp"><span>Espaço</span><b>–</b></div></div>
	<div class="mz-bar"><input class="mz-q" data-ui-search placeholder="Procurar monstro"><label class="ui-switch" title="Desenha as áreas no chão e no minimapa"><input type="checkbox" class="mz-ground"><i></i>Áreas no chão</label><button class="ui-btn pri mz-add" disabled>Adicionar monstro…</button></div>
	<div class="ui-panel mz-tab"><table class="ui-table"><thead><tr><th></th><th>Monstro</th><th class="r">Quantos</th><th>Onde</th><th>Volta em</th><th></th></tr></thead><tbody></tbody></table><div class="mz-none">Lendo o mapa…</div></div>
	<div class="ui-card mz-ed"><h3 class="ui-sec mz-name">Nenhum monstro escolhido</h3><div class="ui-card-body">
		<div class="ln"><span>Quantos</span><div><button class="ui-iconbtn" data-d="-10" title="Menos 10 (abaixo de 10, menos 1)">−</button><input class="ui-input" data-f="q" inputmode="numeric" maxlength="3"><button class="ui-iconbtn" data-d="10" title="Mais 10 (abaixo de 10, mais 1)">+</button><span class="hint">de 1 a ${QTY}</span></div></div>
		<div class="ln"><span>Volta em</span><div><input class="ui-input" data-f="s" inputmode="decimal" maxlength="6"><span class="ui-select"><select data-f="u">${UNITS.map(([n, t]) => `<option value="${n}">${t}</option>`).join('')}</select></span><span class="hint">depois que morre</span></div></div>
		<div class="ln"><span>Onde nasce</span><div><span class="ui-seg"><button data-o="all">Mapa todo</button><button data-o="area">Uma área</button></span><button class="ui-btn sm mz-pick">Marcar no chão</button><button class="ui-btn sm mz-go" title="Leva seu personagem até o centro da área">Ir até lá</button></div></div>
		<div class="ln"><span>Tamanho</span><div><input type="range" class="ui-range" data-f="r" min="0" max="${RADIUS}"><output>–</output></div></div>
		<div class="mz-note"><button class="ui-btn sm mz-back">Voltar ao original</button><span class="hint">&nbsp;</span><button class="ui-btn sm danger mz-out">Tirar do mapa</button></div>
	</div></div>
</div>
<div class="ui-win-foot mz-foot"><button class="ui-btn ghost mz-reset" disabled title="Tira todas as mudanças deste mapa. Só vale quando você salvar">Voltar o mapa ao original</button><span class="grow"></span><span class="st">&nbsp;</span>
	<button class="ui-btn ghost mz-discard" disabled title="Descarta o que não foi salvo">Descartar</button><button class="ui-btn pri mz-save" disabled>Salvar</button></div>
<div class="ui-dialog mz-dlg" hidden><div class="box"></div></div>
</div>`;
win.needFocus = true;
win.keepOpen = false;

const $ = sel => win.getRoot()?.querySelector(sel);
const $$ = sel => [...(win.getRoot()?.querySelectorAll(sel) || [])];
const toast = (text, kind = 'ok') => UiTheme.winToast(win, text, kind);

// ---------------------------------------------------------------- servidor
let ask = null;
async function call(line, timeout = 15000) {
	if (!ask) throw new Error('Servidor indisponível.');
	const text = String(await ask('mapmobui', line, timeout)), bar = text.indexOf('|'), body = bar < 0 ? '' : text.slice(bar + 1);
	if (text.slice(0, bar) !== 'ok') throw new Error(body || 'Resposta inesperada do servidor.');
	return JSON.parse(body || '{}');
}

// ---------------------------------------------------------------- estado
// Linha: { k chave, id, q, x, y, rx, ry, s, off, kind: 'game' | 'new' | 'mvp' | 'editor', o: original { q, x, y, rx, ry, s } ou null }; x = -1: mapa todo
let page = null;              // { map, rev, walk, w, h, x, y, base: [linhas salvas] }
let rows = [], sel = null, busy = false, loading = 0, resizer = null;
const info = new Map();       // monstro -> { lv, b, j, type, plant, made }
const drafts = new Map();     // mapa -> { rev, rows }: o que não foi salvo, ao trocar de mapa
const units = new Map();      // chave -> unidade de tempo escolhida na tela
const clone = list => list.map(r => ({ ...r }));
const rowOf = k => rows.find(r => r.k === k) || null;
const free = r => !!r && (r.kind === 'game' || r.kind === 'new');
const samePlace = (a, b) => (a.x < 0 && b.x < 0) || (a.x === b.x && a.y === b.y && a.rx === b.rx && a.ry === b.ry);
const place = r => (r.x < 0 ? 'm' : `${r.x}.${r.y}.${r.rx}`);
const isNative = r => r.kind !== 'game' || (!r.off && r.q === r.o.q && r.s === r.o.s && samePlace(r, r.o));
/** O texto que o servidor grava (mapmobs.hpp). */
function textOf(list) {
	const out = [];
	for (const r of list) {
		if (r.kind === 'new') out.push(`${r.k}=${r.id},${r.q},${place(r)},${r.s}`);
		else if (r.kind === 'game' && r.off) out.push(`r${r.k}`);
		else if (!isNative(r)) out.push(`e${r.k}=${r.q === r.o.q ? '-' : r.q},${samePlace(r, r.o) ? '-' : place(r)},${r.s === r.o.s ? '-' : r.s}`);
	}
	return out.sort().join(';');
}
const dirty = () => !!page && textOf(rows) !== textOf(page.base);
function changes() {
	const base = new Map(page.base.map(r => [r.k, r])), now = new Set(rows.map(r => r.k));
	return rows.filter(r => { const b = base.get(r.k); return !b || textOf([r]) !== textOf([b]); }).length + page.base.filter(r => !now.has(r.k)).length;
}
const KIND = ['game', 'game', 'game', 'new', 'mvp', 'editor'];
function take(p) {
	for (const [id, [lv, b, j, type, plant, made]] of Object.entries(p.mobs)) info.set(Number(id), { lv, b, j, type, plant: !!plant, made: !!made });
	const base = p.rows.map(([k, id, q, x, y, rx, ry, s, st, o]) => ({ k, id, q, x, y, rx, ry, s, off: st === 2, kind: KIND[st], o: o ? { q: o[0], x: o[1], y: o[2], rx: o[3], ry: o[4], s: o[5] } : null }));
	const lv = r => info.get(r.id)?.lv || 0, rank = r => (r.kind === 'new' ? 0 : info.get(r.id)?.plant ? 2 : 1);
	base.sort((a, b) => rank(a) - rank(b) || b.q - a.q || lv(b) - lv(a) || a.id - b.id);
	page = { map: p.map, rev: p.rev, walk: p.walk, w: p.w, h: p.h, x: p.x, y: p.y, max: p.max, base };
	rows = clone(base);
}
async function load() {
	const turn = ++loading;
	keep();
	AreasNoChao.cancel();
	try {
		const p = await call('aqui');
		if (turn !== loading) return;
		take(p);
		const d = drafts.get(p.map);
		drafts.delete(p.map);
		if (d && d.rev === p.rev) { rows = d.rows; toast('O que você ainda não tinha salvado neste mapa continua aqui.', ''); }
		else if (d) toast('Este mapa foi mudado enquanto você estava fora: o rascunho antigo foi descartado.', 'warn');
		if (!rowOf(sel)) sel = rows[0]?.k ?? null;
		paint();
	} catch (error) {
		if (turn !== loading) return;
		page = null;
		rows = [];
		sel = null;
		paint(error.message || String(error));
	}
}
/** Guarda o rascunho do mapa que está na tela. */
function keep() { if (page && dirty()) drafts.set(page.map, { rev: page.rev, rows }); }

// ---------------------------------------------------------------- desenho
const nameOf = id => MobPicker.nameOf(id);
const colorOf = r => COLORS[rows.filter(x => x.x >= 0).indexOf(r) % COLORS.length] || COLORS[0];
function tagOf(r) {
	if (r.off) return ['bad', 'Tirado', 'Não nasce mais aqui. Voltar ao original traz de volta'];
	if (r.kind === 'mvp') return ['warn', 'MVP', 'O tempo dele é o das Caçadas'];
	if (r.kind === 'editor') return ['ok', 'Criado', 'Posto pelo Editor de monstros, aba Onde nasce'];
	if (r.kind === 'new') return ['ac', 'Seu', 'Posto por você neste mapa'];
	return isNative(r) ? ['', 'Do jogo', 'Como o jogo traz'] : ['info', 'Mudado', `No jogo: ${r.o.q}, ${where(r.o).toLowerCase()}, volta em ${span(r.o.s)}`];
}
const where = r => (r.x < 0 ? 'Mapa todo' : `Área ${side(r.rx)} × ${side(r.ry)}`);
const lines = new Map();   // chave -> <tr>: a lista muda no lugar, sem redesenhar os monstros
function paintList() {
	const body = $('.mz-tab tbody'), q = lower($('.mz-q').value.trim()), shown = rows.filter(r => !q || lower(nameOf(r.id)).includes(q) || String(r.id).startsWith(q));
	const set = (el, text) => { if (el.textContent !== text) el.textContent = text; };
	for (const [k, tr] of lines) if (!shown.some(r => r.k === k && r.id === Number(tr.dataset.id))) { tr.remove(); lines.delete(k); }
	shown.forEach((r, i) => {
		let tr = lines.get(r.k);
		if (!tr) {
			tr = document.createElement('tr');
			tr.dataset.k = r.k;
			tr.dataset.id = r.id;
			tr.innerHTML = `<td>${MobPicker.canvasHtml(r.id)}</td><td class="nm"><b></b><small></small></td><td class="r"></td><td><span class="wh"><span></span> <small></small></span></td><td></td><td class="r"><span class="ui-tag"></span></td>`;
			lines.set(r.k, tr);
			MobPicker.watch(tr);
		}
		if (body.children[i] !== tr) body.insertBefore(tr, body.children[i] || null);
		const td = tr.children, m = info.get(r.id), [cls, text, tip] = tagOf(r), t = td[5].firstChild;
		tr.className = `${r.k === sel ? 'sel ' : ''}${r.off ? 'off' : ''}`;
		set(td[1].firstChild, nameOf(r.id));
		td[1].firstChild.title = nameOf(r.id);
		set(td[1].lastChild, `Nível ${m?.lv ?? '?'}`);
		set(td[2], num(r.q));
		set(td[3].querySelector('.wh > span'), where(r));
		set(td[3].querySelector('small'), r.x < 0 ? '' : `em ${r.x}, ${r.y}`);
		set(td[4], r.kind === 'mvp' ? 'Caçadas' : span(r.s));
		t.className = `ui-tag ${cls}`;
		t.title = tip;
		set(t, text);
	});
	return shown.length;
}
function paintStats() {
	const live = rows.filter(r => !r.off), total = live.reduce((a, r) => a + r.q, 0), fight = live.filter(r => { const m = info.get(r.id); return m && m.type < 2 && m.b > 0; });
	const n = fight.reduce((a, r) => a + r.q, 0), sum = f => fight.reduce((a, r) => a + r.q * info.get(r.id)[f], 0), cells = total ? page.walk / total : 0;
	const set = (k, text, tip) => { const box = $(`[data-s=${k}]`); box.querySelector('b').textContent = text; if (tip) box.title = tip; };
	if (!page) { for (const k of ['n', 'lv', 'xp', 'sp']) set(k, '–'); return; }
	set('n', num(total), `${rows.length} ${rows.length === 1 ? 'linha' : 'linhas'}; até ${num(page.max)} monstros por mapa`);
	set('lv', n ? num(sum('lv') / n) : '–');
	set('xp', n ? num(sum('b')) : '–', n ? `Base ${num(sum('b'))} e classe ${num(sum('j'))}, com a taxa do servidor. Sem os MVPs e sem o bônus do seu personagem` : 'Nenhum monstro daqui dá EXP');
	set('sp', !total ? 'vazio' : cells < 12 ? 'lotado' : cells < 60 ? 'cheio' : cells < 400 ? 'normal' : 'espaçado', total ? `1 monstro a cada ${num(cells)} células onde dá para andar` : 'Nenhum monstro neste mapa');
}
const unitOf = r => units.get(r.k) || (r.s >= 3600 && r.s % 1800 === 0 ? 3600 : r.s >= 60 && r.s % 30 === 0 ? 60 : 1);
/** `typing`: o campo com o cursor não é reescrito. */
function paintEditor(typing = null) {
	const r = rowOf(sel), on = free(r) && !r.off && !busy, area = !!r && r.x >= 0, f = n => $(`[data-f=${n}]`), put = (n, v) => { if (f(n) !== typing) f(n).value = v; };
	$('.mz-name').textContent = r ? nameOf(r.id) : 'Nenhum monstro escolhido';
	for (const n of ['q', 's', 'u']) f(n).disabled = !on;
	for (const b of $$('[data-d]')) b.disabled = !on;
	put('q', r ? r.q : '');
	put('u', r ? unitOf(r) : 1);
	put('s', r && r.kind !== 'mvp' ? dec(r.s / unitOf(r)) : '');
	for (const b of $$('[data-o]')) { b.disabled = !on; b.classList.toggle('on', !!r && (b.dataset.o === 'area') === area); }
	const pick = $('.mz-pick');
	pick.disabled = !on || !area;
	pick.textContent = AreasNoChao.picking() ? 'Cancelar' : 'Marcar no chão';
	pick.classList.toggle('on', AreasNoChao.picking());
	$('.mz-go').disabled = !area || busy;
	f('r').disabled = !on || !area;
	put('r', area ? Math.max(r.rx, r.ry) : 0);
	$('.mz-ed output').textContent = area ? `${side(r.rx)} × ${side(r.ry)}` : '–';
	const back = $('.mz-back'), out = $('.mz-out'), jump = r?.kind === 'mvp' ? 'Abrir nas Caçadas' : r?.kind === 'editor' ? 'Abrir no Editor' : '';
	back.disabled = busy || !r || r.kind !== 'game' || isNative(r);
	out.textContent = jump || 'Tirar do mapa';
	out.classList.toggle('danger', !jump);
	out.disabled = busy || !r || (!jump && r.off);
	$('.mz-note .hint').textContent = AreasNoChao.picking() ? 'Clique no chão, no centro da área. Esc cancela.' : r?.kind === 'mvp' ? 'MVP segue o relógio das Caçadas, que conta o tempo mesmo com o servidor desligado.'
		: r?.kind === 'editor' ? 'Este nasce pelo Editor de monstros, na aba Onde nasce.' : r?.off ? 'Tirado: não nasce mais neste mapa.' : '\u00a0';
}
function paintFoot() {
	const d = dirty(), n = d ? changes() : 0, key = Hotkeys.label(saveKey.key());
	$('.mz-foot .st').textContent = busy ? 'Salvando…' : !page ? '\u00a0' : d ? `${n} ${n === 1 ? 'mudança' : 'mudanças'}` : 'Tudo salvo';
	$('.mz-save').disabled = $('.mz-discard').disabled = !d || busy;
	$('.mz-save').title = `Vale na hora para todos, sem reiniciar${key ? ` (${key})` : ''}`;
	$('.mz-reset').disabled = busy || !page || !rows.some(r => r.kind === 'new' || !isNative(r));
	$('.mz-add').disabled = busy || !page;
}
function paintGround() {
	const list = !win.__active || !page || !prefs.ground ? [] : rows.filter(r => r.x >= 0 && !r.off).map(r => ({ x: r.x, y: r.y, rx: r.rx, ry: r.ry, color: colorOf(r), label: `${nameOf(r.id)} × ${r.q}`, strong: r.k === sel }));
	list.sort((a, b) => b.strong - a.strong);
	AreasNoChao.show(list);
}
function paint(error = '') {
	if (!$('.mz-tab')) return;
	$('.mz-map').textContent = page ? `${mapDisplay(page.map)}${mapDisplay(page.map) === page.map ? '' : ` (${page.map})`}` : '\u00a0';
	const n = paintList();
	$('.mz-none').textContent = error || (n || !page ? '' : rows.length ? 'Nenhum monstro com esse nome.' : 'Este mapa está vazio. Clique em Adicionar monstro.');
	paintStats();
	paintEditor();
	paintFoot();
	paintGround();
}
/** Mudou um campo: tudo menos o campo que está sendo digitado. */
function changed(typing = null) { paintList(); paintStats(); paintEditor(typing); paintFoot(); paintGround(); }

// ---------------------------------------------------------------- ações
function startPick() {
	const r = rowOf(sel);
	if (!free(r) || r.off || r.x < 0) return;
	AreasNoChao.pick({ rx: r.rx, ry: r.ry, color: colorOf(r), label: `${nameOf(r.id)}: clique para marcar`, done: (x, y) => {
		if (rowOf(sel) === r) { r.x = x; r.y = y; }
		changed();
	} });
	paintEditor();
}
function stopPick() { if (!AreasNoChao.picking()) return false; AreasNoChao.cancel(); paintEditor(); return true; }
function choose(k) {
	stopPick();
	sel = k;
	changed();
}
async function save() {
	if (!page || busy || !dirty()) return;
	const count = list => list.reduce((a, r) => a + (r.off ? 0 : r.q), 0), was = count(page.base);
	stopPick();
	busy = true;
	paintEditor();
	paintFoot();
	try {
		const p = await call(`salvar ${page.map} ${page.rev} ${textOf(rows) || '-'}`, 30000), chosen = sel;
		take(p);
		sel = rowOf(chosen) ? chosen : rows[0]?.k ?? null;
		const diff = count(rows) - was;
		toast(`Salvo, já está valendo.${diff ? ` ${num(Math.abs(diff))} ${Math.abs(diff) === 1 ? 'monstro' : 'monstros'} a ${diff > 0 ? 'mais' : 'menos'} no mapa.` : ''}`, 'ok');
	} catch (error) { toast(error.message || String(error), 'bad'); }
	busy = false;
	paint();
}
async function add(ids) {
	const missing = ids.filter(id => !info.has(id));
	try {
		for (const id of missing) {
			const got = await call(`mob ${id}`);
			for (const [k, [lv, b, j, type, plant, made]] of Object.entries(got)) info.set(Number(k), { lv, b, j, type, plant: !!plant, made: !!made });
		}
	} catch (error) { toast(error.message || String(error), 'bad'); return; }
	const used = new Set([...rows, ...page.base].map(r => r.k));
	let n = 1;
	for (const id of ids) {
		while (used.has(`a${n}`)) ++n;
		used.add(`a${n}`);
		rows.unshift({ k: `a${n}`, id, q: NEW.q, x: -1, y: -1, rx: 0, ry: 0, s: NEW.s, off: false, kind: 'new', o: null });
	}
	sel = rows[0].k;
	$('.mz-q').value = '';
	paint();
	$('.mz-tab').scrollTop = 0;
}

// ---------------------------------------------------------------- diálogos
function dialog(html, cls = '') {
	const dlg = $('.mz-dlg'), prev = dlg.querySelector('.box'), box = prev.cloneNode(false);
	prev.replaceWith(box);
	box.className = `box ${cls}`;
	box.innerHTML = html;
	UiTheme.searchAll?.(box);
	dlg.hidden = false;
	return box;
}
function closeDialog() {
	const dlg = $('.mz-dlg');
	if (!dlg || dlg.hidden) return false;
	dlg.hidden = true;
	dlg.querySelector('.box').replaceChildren();
	return true;
}
async function openPicker() {
	if (!page || busy) return;
	stopPick();
	const box = dialog(`<h3>Adicionar monstro</h3>${MobPicker.HTML}<div class="acts"><span class="hint">Entram com ${NEW.q} cada, no mapa todo. Depois você muda.</span><span class="grow"></span><button class="ui-btn ghost" data-a="no">Cancelar</button><button class="ui-btn pri" data-a="ok" disabled>Adicionar</button></div>`, 'wide');
	const pick = MobPicker.attach(box, { prefs, taken: id => { const m = MobPicker.mobOf(id); return m?.boss === 2 ? 'MVP: nas Caçadas' : m?.made === 2 ? 'desativado' : m?.made === MobPicker.DRAFT ? 'rascunho' : ''; }, changed: chosen => { box.querySelector('[data-a=ok]').disabled = !chosen.size; } });
	pick.focus();
	box.addEventListener('click', e => {
		const a = e.target.closest('[data-a]')?.dataset.a;
		if (!a) return;
		const ids = [...pick.chosen];
		if (a === 'ok' && ids.length > PICK) { toast(`Escolha até ${PICK} monstros por vez (${ids.length} marcados).`, 'warn'); return; }
		closeDialog();
		if (a === 'ok') add(ids);
	});
}
const help = () => dialog(`<h3>Monstros do mapa</h3>
	<p>Mostra tudo o que nasce no mapa em que você está. Escolha um monstro na lista e mude embaixo a quantidade, o tempo para voltar e o lugar.</p>
	<p><b>Nada muda até Salvar.</b> Depois de salvar vale na hora, para todos, sem reiniciar. Se só a quantidade mudou, os que já estão no mapa ficam onde estão.</p>
	<p><b>Uma área:</b> clique em Marcar no chão e depois no centro do lugar. O tamanho é em células do mapa.</p>
	<p><b>Voltar ao original</b> desfaz só aquele monstro. Embaixo da janela, o botão desfaz o mapa inteiro. O que veio com o jogo nunca se perde.</p>
	<p><b>MVP</b> continua na administração das Caçadas, que guarda o tempo dele. Monstro criado por você pode entrar aqui também, com área.</p>
	<p><b>Caçadas:</b> as novas já seguem os monstros de agora. Uma caçada já aceita que pede um monstro que você tirou precisa ser abandonada.</p>
	<div class="acts"><span class="grow"></span><button class="ui-btn" data-a="no">Fechar</button></div>`).addEventListener('click', e => { if (e.target.closest('[data-a]')) closeDialog(); });

// ---------------------------------------------------------------- abrir, fechar, Esc
win.setTransport = fn => { ask = fn; };
/** MapEngine, a cada mapa pronto: o teleporte desmonta tudo; a janela volta, já no mapa novo. */
win.mapReady = function () {
	if (!this.keepOpen || !ItemEditLive.isGM()) return;
	if (!this.__active) this.append(); else load();
};
win.open = function () {
	if (!ItemEditLive.isGM()) { NotifyCenter.aviso({ title: 'Monstros do mapa', text: 'Só GM 99 muda os monstros do mapa.' }); return; }
	this.keepOpen = true;
	if (!this.__active) this.append(); else this.focus?.();
};
win.close = function () { this.keepOpen = false; if (this.__active) this.remove(); };
win.toggle = function () { if (this.__active) this.close(); else this.open(); };
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	if (!stopPick() && !closeDialog()) this.close();
	return false;
};
win.onRemove = function () { keep(); ++loading; page = null; rows = []; AreasNoChao.cancel(); AreasNoChao.show([]); lines.clear(); $('.mz-tab tbody')?.replaceChildren(); };
win.onAppend = function () {
	resizer?.apply();
	paint('Lendo o mapa…');
	MobPicker.load((line, ms) => ItemEditLive.call(line, ms)).catch(error => toast(error.message || String(error), 'bad')).finally(() => { if (win.__active) load(); });
};
win.init = function () {
	this._host.style.left = `${Math.max(0, window.innerWidth - SIZE.defW - 30)}px`;
	this._host.style.top = '60px';
	this.draggable('.mz-title');
	resizer = WinResize.attach(this, { box: () => $('#MapaMonstrosWindow'), prefs, min: { w: SIZE.minW, h: SIZE.minH } });
	$('.mz-close').addEventListener('click', () => this.close());
	$('.mz-help').addEventListener('click', help);
	$('.mz-ground').checked = !!prefs.ground;
	$('.mz-ground').addEventListener('change', e => { prefs.ground = e.target.checked; prefs.save?.(); paintGround(); });
	$('.mz-q').addEventListener('input', () => { const n = paintList(); $('.mz-none').textContent = n || !page ? '' : rows.length ? 'Nenhum monstro com esse nome.' : 'Este mapa está vazio. Clique em Adicionar monstro.'; });
	$('.mz-add').addEventListener('click', openPicker);
	$('.mz-tab').addEventListener('click', e => { const tr = e.target.closest('tr[data-k]'); if (tr && !busy) choose(tr.dataset.k); });
	MobTooltip.delegate($('.mz-tab'), 'tbody canvas', el => Number(el.dataset.id));
	const field = (n, ev, fn) => $(`[data-f=${n}]`).addEventListener(ev, e => { const r = rowOf(sel); if (free(r) && !r.off) fn(r, e.target); });
	field('q', 'input', (r, el) => { const n = Number(el.value); if (Number.isInteger(n) && n >= 1 && n <= Math.max(QTY, r.o?.q || 0)) { r.q = n; changed(el); } });
	field('q', 'change', () => paintEditor());
	const time = (r, el) => { const n = parseFloat($('[data-f=s]').value.replace(',', '.')) * Number($('[data-f=u]').value); units.set(r.k, Number($('[data-f=u]').value)); if (n >= 1 && n <= 604800) { r.s = Math.round(n); changed(el); } };
	field('s', 'input', time);
	field('s', 'change', () => paintEditor());
	field('u', 'change', time);
	field('r', 'input', (r, el) => { r.rx = r.ry = Number(el.value); stopPick(); changed(el); });
	for (const b of $$('[data-d]')) b.addEventListener('click', () => { const r = rowOf(sel), up = Number(b.dataset.d) > 0; if (!free(r)) return; r.q = Math.max(1, Math.min(Math.max(QTY, r.o?.q || 0), r.q + (up ? (r.q < 10 ? 1 : 10) : r.q <= 10 ? -1 : -10))); changed(); });
	for (const b of $$('[data-o]')) b.addEventListener('click', () => {
		const r = rowOf(sel);
		if (!free(r)) return;
		stopPick();
		if (b.dataset.o === 'all') { if (r.x >= 0) r.was = { x: r.x, y: r.y, rx: r.rx, ry: r.ry }; r.x = r.y = -1; r.rx = r.ry = 0; }
		else if (r.x < 0) { Object.assign(r, r.was || (r.o && r.o.x >= 0 ? { x: r.o.x, y: r.o.y, rx: r.o.rx, ry: r.o.ry } : { x: page.x, y: page.y, rx: NEW.r, ry: NEW.r })); startPick(); }
		changed();
	});
	$('.mz-pick').addEventListener('click', () => { if (!stopPick()) startPick(); });
	$('.mz-go').addEventListener('click', async () => { const r = rowOf(sel); if (r?.x >= 0) try { await call(`ir ${r.x} ${r.y}`); } catch (error) { toast(error.message || String(error), 'bad'); } });
	$('.mz-back').addEventListener('click', () => { const r = rowOf(sel); if (!r?.o) return; stopPick(); Object.assign(r, r.o, { off: false }); units.delete(r.k); changed(); });
	$('.mz-out').addEventListener('click', () => {
		const r = rowOf(sel);
		if (!r) return;
		if (r.kind === 'mvp') { UIManager.components.CacadasAdmin?.open?.(); return; }
		if (r.kind === 'editor') { globalThis.__mobEditor?.open(r.id, 'mapas'); return; }
		stopPick();
		if (r.kind === 'game') r.off = true;
		else { const i = rows.indexOf(r); rows.splice(i, 1); sel = (rows[i] || rows[i - 1])?.k ?? null; }
		paint();
	});
	$('.mz-discard').addEventListener('click', () => { stopPick(); rows = clone(page.base); units.clear(); if (!rowOf(sel)) sel = rows[0]?.k ?? null; paint(); });
	$('.mz-reset').addEventListener('click', () => {
		stopPick();
		rows = clone(page.base).filter(r => r.kind !== 'new').map(r => (r.kind === 'game' ? { ...r, ...r.o, off: false } : r));
		units.clear();
		if (!rowOf(sel)) sel = rows[0]?.k ?? null;
		paint();
		toast(dirty() ? 'O mapa está como no jogo. Clique em Salvar para valer.' : 'Este mapa já está como no jogo.', '');
	});
	$('.mz-save').addEventListener('click', save);
};

const saveKey = Hotkeys.register({
	id: 'mapmobs.save', label: 'Monstros do mapa: salvar', module: 'Monstros do mapa', group: 'itens', default: { code: 'KeyS', ctrl: true },
	scope: 'window:MapaMonstrosWindow', typing: true, priority: 10,
	run: () => {
		if (busy || ($('.mz-dlg') && !$('.mz-dlg').hidden)) return true;
		const back = UiTheme.commitField(win.getRoot());
		if (!dirty()) toast('Nada mudou neste mapa.', 'warn');
		else save().finally(back);
		return true;
	},
});
Hotkeys.register({ id: 'mapmobs.open', label: 'Abrir Monstros do mapa (só GM)', module: 'Monstros do mapa', group: 'itens', default: null, when: () => ItemEditLive.isGM(), run: () => { win.toggle(); return true; } });
(globalThis.__escTiles = globalThis.__escTiles || []).push(() => (ItemEditLive.isGM()
	? { id: 'mapmobs', c: 'hunt', l: 'Monstros do mapa', i: 'map', kw: 'spawn respawn nascer nasce quantidade area mapa monstro mob gm editor importar', note: 'Só GM', run: () => win.open() }
	: null));

globalThis.__mapaMonstros = { open: () => win.open() };
export default UIManager.addComponent(win);
