/**
 * UI/Components/CacadasWindow/CacadasAbates.js — MVPs por abates (épico 96): os dados que a aba Chefões usa (#1590) e o widget
 * que aparece no mapa (#1594).
 *
 * Servidor: módulo `abates` do Midgard (`@abatesui <req> lista|mapa|cfg`, formato em midgard/abates.hpp), avisos
 * `@@event cacadas abates {...}` (o mapa onde você está, no máximo 1 por segundo) e `abaviso <quase|nasceu> <mapa> <chefe>`,
 * repassados pela CacadasWindow. O teleporte é o `@cacadasui abwarp <mapa> [chefe]`.
 *
 * Widget: aparece ao entrar num dos mapas e some ao sair. Cada linha tem lugar fixo: um tipo que completa apaga onde está, e a ordem
 * (o que falta primeiro) só é refeita ao entrar no mapa e quando o chefe morre. Nada pergunta em ciclo; o relógio de 1 s só anda
 * na espera. Linhas atualizadas no lugar (DESEMPENHO.md).
 */
import UIManager from 'UI/UIManager.js';
import GUIComponent from 'UI/GUIComponent.js';
import Preferences from 'Core/Preferences.js';
import MapRenderer from 'Renderer/MapRenderer.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import WinResize from 'UI/Components/UiTheme/WinResize.js';
import MobTooltip from 'UI/Components/Tooltips/MobTooltip.js';
import { el, fmt, mobName, mapName, nomeDoServidor } from './CacadasShared.js';

/** Os mapas, na ordem de nível, e quem pode nascer em cada um (o mesmo da tabela REGRAS do abates.cpp). */
export const AB = {
	pay_d03_i: { lv: 118, mobs: [3758] },
	ein_d02_i: { lv: 160, mobs: [20260] },
	tur_d04_i: { lv: 165, mobs: [3804] },
	com_d02_i: { lv: 169, mobs: [20273, 20277] },
	ant_d02_i: { lv: 175, mobs: [21395] },
	prt_mz03_i: { lv: 178, mobs: [20520] },
	lhz_dun_n: { lv: 189, mobs: [3220, 3221, 3222, 3223, 3224, 3225, 3240, 3241, 3242, 3243, 3244, 3245, 3246] },
	iz_d04_i: { lv: 204, mobs: [20811] },
	iz_d05_i: { lv: 205, mobs: [20843] }
};
export const AB_MOBS = new Map(Object.entries(AB).flatMap(([map, d]) => d.mobs.map(mob => [mob, map])));

let ask = null;
export const abData = { at: 0, offset: 0, gm: false, quest: false, erro: '', maps: new Map() };   // mapa -> o objeto do servidor
export const abCartas = new Map();   // chefe por abates -> carta dele (0 = sem)
const ouvintes = new Set();
/** Chama `fn(mapa ou '' para todos)` quando os dados mudam. */
export function abAoMudar(fn) { ouvintes.add(fn); }
const avisa = map => { for (const fn of ouvintes) fn(map); };
export const abNow = () => Date.now() / 1000 + abData.offset;

function resposta(text) {
	const s = String(text), cut = s.indexOf('|');
	if (s.slice(0, cut) !== 'ok') throw Error(s.slice(cut + 1) || 'Resposta inválida do servidor.');
	return JSON.parse(s.slice(cut + 1));
}
function guarda(d) {
	const old = abData.maps.get(d.m);
	if (d.a === undefined) d.a = old?.a ?? '';   // o aviso vale para todos no mapa: não diz o acesso de cada um
	abData.maps.set(d.m, d);
}
function guardaLista(r) {
	abData.at = Date.now();
	abData.offset = r.now - Date.now() / 1000;
	abData.gm = !!r.gm;
	abData.quest = !!r.q;
	abData.erro = '';
	for (const [id, nome, carta] of r.nm || []) { nomeDoServidor(id, nome); abCartas.set(id, carta || 0); }
	r.l.forEach(guarda);
	avisa('');
}
/** O bot e o Ir caçar pedem a quest do mapa, ou só o nível (#1597). Só GM. */
export async function abQuest(on) { guardaLista(resposta(await ask('abatesui', `quest ${on ? 1 : 0}`, 8000))); }
let lendo = null;
export function loadAbates(force = false) {
	if (!ask || lendo) return lendo || Promise.resolve();
	if (!force && abData.at && Date.now() - abData.at < 20000) return Promise.resolve();
	lendo = Promise.resolve(ask('abatesui', 'lista', 8000)).then(text => {
		guardaLista(resposta(text));
	}).catch(error => { abData.erro = error.message; avisa(''); }).finally(() => { lendo = null; });
	return lendo;
}
export async function abConfig(map, meta, espera) {
	guarda(resposta(await ask('abatesui', `cfg ${map} ${meta} ${espera}`, 8000)));
	avisa(map);
}
/** `@@event cacadas abates {...}` */
export function abEvento(text) {
	try { const d = JSON.parse(text); guarda(d); avisa(d.m); } catch (e) { loadAbates(true); }   // chegou cortado (ponte desligada)
}

// ---------------------------------------------------------------- textos
const min = s => Math.max(1, Math.round(s / 60));
/** Tempo total, curto: "45 s", "60 min", "2 h", "2h 30min". */
export function durTotal(sec) {
	if (sec < 60) return `${Math.round(sec)} s`;
	const m = min(sec);
	if (m < 120) return `${m} min`;
	const h = Math.floor(m / 60), r = m % 60;
	return r ? `${h}h ${String(r).padStart(2, '0')}min` : `${h} h`;
}
/** Faixa de tempo: "60 min" ou "100 a 130 min". */
export function durFaixa(a, b) {
	if (!b || Math.abs(b - a) < (b < 120 ? 1 : 30)) return durTotal(a || b);
	if (a >= 60 && min(b) < 180) return `${min(a)} a ${min(b)} min`;
	return `${durTotal(a)} a ${durTotal(b)}`;
}
function falta(sec) {
	sec = Math.max(0, Math.ceil(sec));
	if (sec < 60) return `${sec} s`;
	const m = Math.round(sec / 60);
	return m < 60 ? `${m} min` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}min`;
}
/** Estado do mapa para um selo: { cls: alive|dead|soon|off, text }. */
export function abState(d) {
	if (!d) return { cls: 'off', text: '...' };
	if (d.b) return { cls: 'alive', text: 'Vivo' };
	const left = d.e ? d.e - abNow() : 0;
	if (left > 0) return { cls: 'dead', text: d.f >= d.n && !d.ch ? `Pronto · nasce em ${falta(left)}` : `Volta em ${falta(left)}` };
	if (d.a) return { cls: 'off', text: /^nível/.test(d.a) ? `Pede ${d.a}` : 'Falta a quest' };
	return { cls: 'soon', text: d.ch && d.f >= d.n ? `${d.ch}% por abate` : `${fmt(d.f)}/${fmt(d.n)}` };
}
export function abTotal(d) { return !d ? '' : d.em ? `espera de ${durTotal(d.em * 60)}` : 'sem espera'; }
export const abPct = d => (!d || !d.n ? 0 : d.b ? 100 : Math.min(100, Math.floor(d.f / d.n * 100)));
/** Um tipo: { id, pronto, pct, text, mini }. */
export function abTipo(d, [id, n, rodadas, mini]) {
	const pronto = d.rod > 1 ? rodadas >= d.rod : n >= d.meta;
	const feito = d.rod > 1 ? Math.min(rodadas, d.rod) * d.meta + (pronto ? 0 : n) : n;
	return { id, pronto, mini: !!mini, pct: Math.floor(feito / (d.meta * d.rod) * 100), text: d.rod > 1 && !pronto ? `${rodadas + 1}ª de ${d.rod} · ${n}/${d.meta}` : pronto ? 'pronto' : `${n}/${d.meta}` };
}
/** Tipos do mapa, os que faltam primeiro. */
export const abOrdem = d => d.t.map(t => abTipo(d, t)).sort((a, b) => a.pronto - b.pronto);
/** Quem está vivo, ou quem vai nascer; 0 = sorteado entre vários. */
export function abChefe(d) { return d?.b ? d.b[0] : d?.bs?.length === 1 ? d.bs[0] : 0; }

// ---------------------------------------------------------------- widget
const prefs = Preferences.get('CacadasAbates', { x: -1, y: 220, h: 0, hr: 0, collapsed: false, off: false }, 1.0);
const save = () => prefs.save?.();
const here = () => String(MapRenderer.currentMap || '').replace(/\.(gat|rsw)$/i, '').toLowerCase();
let fechado = false;   // fechado pelo × nesta visita (volta na próxima)
let relogio = 0;
let altura = null;
let montado = '';      // o que as linhas de agora mostram: mapa, tipos e ciclo
const linhas = new Map();

const css = `:host{width:270px}
#AbatesWidget{position:relative;display:flex;flex-direction:column;font:calc(var(--ui-fs) - 1px) var(--ui-font);color:var(--ui-tx);background:color-mix(in srgb,var(--ui-bg) 94%,transparent);border:1px solid var(--ui-win-line);border-radius:var(--ui-r-lg);box-shadow:var(--ui-shadow-sm);overflow:hidden}
#AbatesWidget *{box-sizing:border-box}
.ab-head{flex:none;display:flex;align-items:center;gap:6px;height:28px;padding:0 6px 0 10px;cursor:move;background:var(--ui-title-bg);border-bottom:1px solid var(--ui-line-2)}
.ab-title{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:bold calc(var(--ui-fs) - 1px) var(--ui-font);color:var(--ui-gold);text-shadow:var(--ui-tx-shadow)}
.ab-head .ui-iconbtn{flex:none;width:20px;height:20px;min-width:0;padding:0;font-size:11px}
.ab-body{flex:1;min-height:0;display:flex;flex-direction:column;gap:6px;padding:7px 8px 8px}
.ab-st{flex:none;height:18px;line-height:18px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600;font-variant-numeric:tabular-nums}
.ab-st.alive{color:var(--ui-ok)}
.ab-st.dead{color:var(--ui-warn)}
.ab-body>.ui-progress{flex:none}
.ab-list{flex:1 1 auto;min-height:0;max-height:420px;overflow-y:auto;display:flex;flex-direction:column;gap:5px;padding-right:2px}
.ab-row{flex:none;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:1px 8px;font-size:calc(var(--ui-fs) - 2px);transition:opacity .2s}
.ab-row .nm{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ab-row .ct{color:var(--ui-tx-2);font-variant-numeric:tabular-nums;white-space:nowrap}
.ab-row .ui-progress{grid-column:1/-1;height:5px}
.ab-row.ok{opacity:.45}
.ab-row.ok .ct{color:var(--ui-ok)}
.ab-row .mi{color:var(--ui-gold);visibility:hidden}
.ab-row.mini .mi{visibility:visible}
.ab-row.mini .nm{color:var(--ui-gold)}
.ab-info{flex:none;color:var(--ui-tx-2);font-size:calc(var(--ui-fs) - 2px);line-height:1.35}
.ab-go{flex:none;width:100%}
#AbatesWidget.collapsed .ab-list,#AbatesWidget.collapsed .ab-go{display:none}`;

const CacadasAbates = new GUIComponent('CacadasAbates', css);
CacadasAbates.render = () => `<div id="AbatesWidget" class="ui-widget">
	<div class="ab-head" data-ui-toast-barra><span class="ab-title"></span>
		<button class="ui-iconbtn ab-min" title="Recolher">▾</button><button class="ui-iconbtn ab-x" title="Fechar (volta na próxima vez que entrar no mapa)">×</button></div>
	<div class="ab-body"><div class="ab-st"></div><div class="ui-progress lg"><i></i><span></span></div><div class="ab-list"></div>
		<button class="ui-btn sm ab-go" disabled>Ir até o chefe</button></div>
</div>`;
CacadasAbates.needFocus = false;
const $ = s => CacadasAbates.getRoot().querySelector(s);
const toast = (text, tone = 'ok') => UiTheme.winToast(CacadasAbates, text, tone);
const poe = (node, text) => { if (node.textContent !== text) node.textContent = text; };

CacadasAbates.init = function () {
	this._host.style.left = `${prefs.x >= 0 ? prefs.x : Math.max(10, window.innerWidth - 300)}px`;
	this._host.style.top = `${prefs.y}px`;
	this.draggable('.ab-head');
	$('.ab-min').addEventListener('click', () => { prefs.collapsed = !prefs.collapsed; save(); draw(); });
	$('.ab-x').addEventListener('click', () => { fechado = true; this.remove(); });
	$('.ab-go').addEventListener('click', async () => {
		if (!ask) return;
		try {
			const p = String(await ask('cacadasui', `abwarp ${here()} chefe`, 8000)).split('|');
			if (p[0] !== 'ok') throw Error(p[1] || 'Não foi possível teleportar.');
		} catch (error) { toast(error.message, 'bad'); }
	});
	const box = $('#AbatesWidget');
	MobTooltip.delegate(box, '[data-mob]', n => +n.dataset.mob);
	altura = WinResize.height(this, { box: () => box, body: () => $('.ab-list'), min: 100, prefs, keys: ['h', 'hr'], key: () => (prefs.collapsed ? 'hr' : 'h') });
};

function monta(d) {
	const list = $('.ab-list');
	linhas.clear();
	list.replaceChildren();
	if (!d.c) {
		list.append(el('div', 'ab-info', `Contam: ${d.t.map(t => mobName(t[0])).join(', ')}.`));
		return;
	}
	for (const t of abOrdem(d)) {
		const row = el('div', 'ab-row'), nm = el('span', 'nm', mobName(t.id)), ct = el('span', 'ct'), pb = el('div', 'ui-progress');
		nm.dataset.mob = t.id;
		pb.append(el('i'));
		if (d.rod > 1) { const m = el('b', 'mi', ' ⚔'); m.title = 'Mini-chefe vivo no mapa: derrote-o para a próxima rodada'; nm.append(m); }
		row.append(nm, ct, pb);
		linhas.set(t.id, { row, ct, pb });
		list.append(row);
	}
}
function draw() {
	const d = abData.maps.get(here());
	if (!CacadasAbates.__active || !d) return;
	const box = $('#AbatesWidget');
	box.classList.toggle('collapsed', !!prefs.collapsed);
	poe($('.ab-min'), prefs.collapsed ? '▸' : '▾');
	const chave = `${d.m}|${d.t.map(t => t[0]).join()}|${d.z}`;
	if (chave !== montado) { montado = chave; monta(d); }
	const chefe = abChefe(d), st = abState(d), esperando = d.e > abNow();
	poe($('.ab-title'), chefe ? mobName(chefe) : `MVP de ${mapName(d.m).replace(/ \(.*/, '')}`);
	const s = $('.ab-st');
	s.className = `ab-st ${st.cls}`;
	poe(s, d.b ? 'O chefe está vivo!' : esperando ? st.text : d.ch && d.f >= d.n ? `Pode nascer: ${d.ch}% por abate` : `Faltam ${fmt(Math.max(0, d.n - d.f))} abates`);
	s.title = abTotal(d);
	const pb = $('.ab-body>.ui-progress');
	pb.classList.toggle('ok', !!d.b || d.f >= d.n);
	pb.style.setProperty('--v', `${abPct(d)}%`);
	poe(pb.querySelector('span'), `${fmt(d.f)} / ${fmt(d.n)}`);
	for (const raw of d.c ? d.t : []) {
		const t = abTipo(d, raw), l = linhas.get(t.id);
		if (!l) continue;
		l.row.classList.toggle('ok', t.pronto);
		l.row.classList.toggle('mini', t.mini);
		poe(l.ct, t.text);
		l.pb.classList.toggle('ok', t.pronto);
		l.pb.style.setProperty('--v', `${t.pct}%`);
	}
	const go = $('.ab-go');
	go.disabled = !d.b;
	go.title = d.b ? 'Teleporta para perto dele (custo do teleporte das caçadas)' : 'Só com o chefe vivo';
	altura?.apply();
	if (esperando && !relogio) relogio = setInterval(draw, 1000);
	if (!esperando && relogio) { clearInterval(relogio); relogio = 0; }
}
abAoMudar(map => { if (!map || map === here()) draw(); });

CacadasAbates.onAppend = function () { montado = ''; draw(); };
CacadasAbates.onRemove = function () {
	clearInterval(relogio); relogio = 0;
	prefs.x = this._host.offsetLeft;
	prefs.y = this._host.offsetTop;
	save();
};
/** Mostra se o mapa é um deles. Só entra na tela com os dados na mão: nasce do tamanho final. */
async function mostra() {
	const map = here();
	if (!AB[map] || prefs.off || fechado) return;
	const velho = abData.maps.has(map);
	if (velho) CacadasAbates.append();
	await loadAbates(true);
	if (!velho && here() === map && abData.maps.has(map) && !prefs.off && !fechado) CacadasAbates.append();
}
/** A cada mapa pronto (MapEngine). */
CacadasAbates.mapReady = function () {
	if (AB[here()]) { mostra(); return; }
	fechado = false;
	if (this.__active) this.remove();
};
CacadasAbates.setTransport = fn => { ask = fn; };
CacadasAbates.isOff = () => !!prefs.off;
CacadasAbates.setOff = function (off) {
	prefs.off = !!off;
	save();
	fechado = false;
	if (off) { if (this.__active) this.remove(); } else mostra();
};
(globalThis.__escTiles ||= []).push(() => ({
	id: 'abates', c: 'hunt', l: 'MVPs por abates no mapa', i: 'skull', kw: 'abates mvp contagem widget ilusao biolab chefe matar',
	note: prefs.off ? '' : 'Ligado', run: () => CacadasAbates.setOff(!prefs.off)
}));

export default UIManager.addComponent(CacadasAbates);
