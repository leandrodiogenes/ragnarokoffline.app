/**
 * UI/Components/CacadasWindow/CacadasArena.js — widget da Arena de MVPs (épico 57, #858 e #861).
 *
 * Aparece sozinho enquanto o mapa é o `cell_game` (some ao sair). Mostra as Pedras da Alma da CONTA, invoca 1 na hora ou
 * os marcados, guarda ondas (a próxima nasce quando a anterior morre toda; o Auto Caça pode limpar a arena) e lista os MVPs
 * invocados vivos só com nome e barra de HP (sem radar nem coordenadas: decisão do usuário, por desempenho).
 *
 * Servidor: NPC `cacadas_ctrl` (`@cacadasui <id> stones|summon|arenaclear|arena`), avisos `@@event cacadas arena ...`
 * repassados pela CacadasWindow. Prévia aprovada: docs/cacadas/arena/preview.html (ro-source).
 *
 * Desempenho (DESEMPENHO.md): linhas presas ao MVP e ao GID, atualizadas no lugar comparando antes de gravar; sprites
 * parados pelo MobSprite (animam só com o mouse em cima); o HP vem do que o client já recebe dos monstros à vista
 * (EntityManager), num relógio de 500 ms que só roda com invocados vivos e o widget na tela. Nada pergunta ao servidor em
 * ciclo: o servidor avisa nas mortes e nas pedras novas.
 */
import UIManager from 'UI/UIManager.js';
import GUIComponent from 'UI/GUIComponent.js';
import Preferences from 'Core/Preferences.js';
import MapRenderer from 'Renderer/MapRenderer.js';
import EntityManager from 'Renderer/EntityManager.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import { bounds, drawMob, loadMob } from 'UI/Components/BestiarioWindow/MobSprite.js';
import { el, mobName } from './CacadasShared.js';
import loadRetry, { RETRY_TEXT } from 'UI/Components/UiTheme/LoadRetry.js';

const CMD = 'cacadasui';
const ARENA = 'cell_game';
const prefs = Preferences.get('CacadasArena', { x: -1, y: 180, waves: [], bot: true, tab: 'inv', collapsed: false, wmode: 'auto', per: 5 }, 1.0);
if (prefs.wmode !== 'manual') prefs.wmode = 'auto';   // #866: 'auto' = o que tiver de pedras, N por vez; 'manual' = ondas montadas
if (!Array.isArray(prefs.waves)) prefs.waves = [];
const save = () => prefs.save?.();
const here = () => String(MapRenderer.currentMap || '').replace(/\.(gat|rsw)$/i, '').toLowerCase();

let ask = null;              // (command, text, timeout) => Promise<string>; sempre de quem tem a conexão (pedras são da conta)
let data = { loaded: false, need: 50, max: 10, stones: new Map(), live: [] };   // stones: mob -> { p, f }; live: [{ gid, mob, hp }]
const marked = new Map();    // mob -> quantidade marcada
let waveAt = -1;             // onda em andamento (-1 = nenhuma)
let waveBot = false;         // as ondas ligaram o bot
let hpTimer = 0;
let closedHere = false;      // fechado pelo × nesta visita à arena (volta na próxima)

const css = `:host{width:330px}
#ArenaWidget{position:relative;font:calc(var(--ui-fs) - 1px) var(--ui-font);color:var(--ui-tx);background:color-mix(in srgb,var(--ui-bg) 94%,transparent);border:1px solid var(--ui-win-line);border-radius:var(--ui-r-lg);box-shadow:var(--ui-shadow-sm),inset 0 var(--ui-strip) 0 var(--ui-mod,transparent);overflow:hidden;--ui-mod:#c96a5c} /* tema:dado (cor do módulo Caçadas) */
#ArenaWidget *{box-sizing:border-box}
.aw-head{display:flex;align-items:center;gap:7px;height:30px;padding:0 6px 0 10px;cursor:move;background:var(--ui-title-bg);border-bottom:1px solid var(--ui-line-2)}
.aw-title{flex:1;font:bold calc(var(--ui-fs) - 1px) var(--ui-font);color:var(--ui-gold);text-shadow:var(--ui-tx-shadow)}
.aw-live{font-size:calc(var(--ui-fs) - 2px);color:var(--ui-tx-2)}
.aw-live b{color:var(--ui-tx)}
.aw-body{display:flex;flex-direction:column;gap:8px;padding:8px}
#ArenaWidget.collapsed .aw-body{display:none}
.aw-body .ui-seg{align-self:stretch;display:flex}
.aw-body .ui-seg button{flex:1}
.aw-list{display:flex;flex-direction:column;gap:3px;max-height:300px;overflow-y:auto;padding-right:2px}
.aw-row{display:grid;grid-template-columns:40px minmax(0,1fr) auto;gap:7px;align-items:center;padding:3px 5px;border-radius:min(5px, var(--ui-r-max, 99px));border:1px solid transparent}
.aw-row:hover{border-color:var(--ui-line-2);background:var(--ui-tile-h)}
.aw-row.marked{border-color:var(--ui-ac-line);background:var(--ui-ac-soft)}
.aw-row canvas{width:40px;height:40px;image-rendering:pixelated}
.aw-row .nm{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.aw-row .sub{font-size:calc(var(--ui-fs) - 3px);color:var(--ui-tx-3);display:flex;gap:6px}
.aw-row .sub .st{color:var(--ui-gold);font-weight:700}
.aw-row .ctl{display:flex;gap:4px;align-items:center}
.aw-row .ui-num{height:24px}
.aw-row .ui-num button{width:20px}
.aw-row .ui-num output{display:grid;place-items:center;width:24px;font-variant-numeric:tabular-nums}
.aw-foot{display:flex;align-items:center;gap:6px}
.aw-foot .info{flex:1;font-size:calc(var(--ui-fs) - 2px);color:var(--ui-tx-2)}
.aw-sec{display:flex;align-items:center;gap:6px;margin-top:2px;color:var(--ui-tx-2);font-size:calc(var(--ui-fs) - 2px);font-weight:600;text-transform:uppercase;letter-spacing:.5px}
.aw-sec .grow{flex:1}
.aw-alive{display:flex;flex-direction:column;gap:5px;max-height:160px;overflow-y:auto}
.aw-al{display:flex;flex-direction:column;gap:2px;font-size:calc(var(--ui-fs) - 2px)}
.aw-al span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.aw-al .ui-progress{height:5px}
.aw-empty{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px);padding:6px 0}
.aw-waves{display:flex;flex-direction:column;gap:4px}
.aw-wave{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:6px;align-items:center;padding:5px 7px;border-radius:min(5px, var(--ui-r-max, 99px));border:1px solid var(--ui-line-2)}
.aw-wave b{color:var(--ui-ac)}
.aw-wave.now{border-color:var(--ui-ok)}
.aw-wave.now b{color:var(--ui-ok)}
.aw-wave.done{opacity:.5}
.aw-wave span{font-size:calc(var(--ui-fs) - 2px);color:var(--ui-tx-2)}
.aw-auto{display:flex;flex-direction:column;gap:8px;padding:8px;border-radius:min(5px, var(--ui-r-max, 99px));border:1px solid var(--ui-line-2)}
.aw-auto .row{display:flex;align-items:center;gap:8px}
.aw-auto .row .lab{flex:1;color:var(--ui-tx-2)}
.aw-auto .ui-num{height:24px}
.aw-auto .ui-num button{width:22px}
.aw-auto .ui-num output{display:grid;place-items:center;width:28px;font-variant-numeric:tabular-nums}
.aw-auto small{color:var(--ui-tx-3)}
.aw-hide{display:none !important}`;

const CacadasArena = new GUIComponent('CacadasArena', css);
CacadasArena.render = () => `<div id="ArenaWidget" class="ui-widget">
	<div class="aw-head" data-ui-toast-barra><span class="aw-title">⬢ Arena de MVPs</span><span class="aw-live">Vivos <b class="a-live">0</b>/<span class="a-max">10</span></span>
		<button class="ui-iconbtn a-min" title="Recolher">▾</button><button class="ui-iconbtn a-x" title="Fechar (volta na próxima vez que entrar na arena)">×</button></div>
	<div class="aw-body">
		<div class="ui-seg a-tab"><button data-v="inv">Invocar</button><button data-v="wave">Ondas <span class="a-wn"></span></button></div>
		<div class="p-inv"><div class="aw-list a-list"></div></div>
		<div class="p-wave aw-hide">
			<div class="aw-waves a-waves"></div>
			<label class="ui-switch" style="margin-top:8px"><input type="checkbox" class="a-bot"><i></i>Auto Caça limpa a arena (só os invocados)</label>
		</div>
		<div class="aw-foot a-foot"></div>
		<div class="aw-sec"><span class="grow">Na arena agora</span><button class="ui-btn sm ghost a-clear" title="Os MVPs vivos somem (sem loot) e as pedras voltam">Limpar arena</button></div>
		<div class="aw-alive a-alive"></div>
		<button class="ui-btn sm ghost a-back" title="Volta para onde você estava antes de entrar na arena">Voltar de onde vim</button>
	</div>
</div>`;
CacadasArena.needFocus = false;

const $ = s => CacadasArena.getRoot().querySelector(s);
const toast = (text, tone = 'ok') => UiTheme.winToast(CacadasArena, text, tone);
const W = () => CacadasArena.getRoot().querySelector('#ArenaWidget');

CacadasArena.init = function () {
	const x = prefs.x >= 0 ? prefs.x : Math.max(10, window.innerWidth - 360);
	this._host.style.left = `${x}px`;
	this._host.style.top = `${prefs.y}px`;
	this.draggable('.aw-head');
	$('.a-min').addEventListener('click', () => { prefs.collapsed = !prefs.collapsed; save(); drawCollapsed(); });
	$('.a-x').addEventListener('click', () => { closedHere = true; this.remove(); });
	$('.a-tab').addEventListener('click', e => {
		const b = e.target.closest('button');
		if (!b) return;
		prefs.tab = b.dataset.v; save();
		drawTab();
	});
	$('.a-bot').checked = !!prefs.bot;
	$('.a-bot').addEventListener('change', e => { prefs.bot = e.target.checked; save(); });
	$('.a-clear').addEventListener('click', onClear);
	$('.a-back').addEventListener('click', async () => {
		if (!ask) return;
		try {
			const p = String(await ask(CMD, 'arena back', 8000)).split('|');
			if (p[0] !== 'ok') throw Error(p[1] || 'Não foi possível voltar.');
		} catch (error) { toast(error.message, 'bad'); }
	});
};

// ---------------------------------------------------------------- dados
function parseStones(text) {
	const p = String(text).split('|');
	if (p[0] !== 'ok') throw Error(p[1] || 'Resposta inválida do servidor.');
	const stones = new Map();
	for (const t of (p[5] || '').split(',').filter(Boolean)) {
		const [mob, pd, f] = t.split(':').map(Number);
		if (mob) stones.set(mob, { p: pd || 0, f: f || 0 });
	}
	const old = new Map(data.live.map(l => [l.gid, l]));
	const live = (p[6] || '').split(',').filter(Boolean).map(t => {
		const [gid, mob, hp] = t.split(':').map(Number);
		return { gid, mob, hp: old.get(gid)?.hp ?? (Number.isFinite(hp) ? hp : 100) };
	}).filter(l => l.gid);
	data = { loaded: true, need: +p[1] || 50, max: +p[2] || 10, stones, live };
	for (const [mob, q] of marked) if (!stones.get(mob)?.p || q > stones.get(mob).p) { if (stones.get(mob)?.p) marked.set(mob, stones.get(mob).p); else marked.delete(mob); }
	return p;
}
let stonesErr = false, stonesAsk = 0;
/** Falhou: tenta de novo sozinho e, se não vier, o widget diz e deixa clicar (#947). Com as pedras já lidas, a falha de uma
 * releitura não mexe na tela. */
async function refresh() {
	if (!ask || !CacadasArena.__active) return;
	const turn = ++stonesAsk;
	const first = !data.loaded;
	if (first && stonesErr) { stonesErr = false; draw(); }
	const got = await loadRetry(async () => parseStones(await ask(CMD, 'stones', 8000)), { tries: first ? 3 : 1, wait: 3000,
		alive: () => turn === stonesAsk && CacadasArena.__active, onFail: () => { if (first) { stonesErr = true; draw(); } } });
	if (!got || turn !== stonesAsk) return;
	stonesErr = false;
	draw();
	globalThis.__cacadasStones?.(data);   // a aba Fragmentos aproveita a mesma resposta
}

// ---------------------------------------------------------------- desenho
function draw() {
	if (!CacadasArena.__active) return;
	const set = (s, v) => { const e = $(s); if (e && e.textContent !== String(v)) e.textContent = v; };
	set('.a-live', data.live.length);
	set('.a-max', data.max);
	drawCollapsed();
	drawTab();
	drawList();
	drawWaves();
	drawAlive();
	drawFoot();
	hpClock();
}
function drawCollapsed() {
	W()?.classList.toggle('collapsed', !!prefs.collapsed);
	const b = $('.a-min');
	if (b) b.textContent = prefs.collapsed ? '▸' : '▾';
}
function drawTab() {
	for (const b of $('.a-tab').children) b.classList.toggle('on', b.dataset.v === prefs.tab);
	$('.p-inv').classList.toggle('aw-hide', prefs.tab !== 'inv');
	$('.p-wave').classList.toggle('aw-hide', prefs.tab !== 'wave');
	drawFoot();
}

const rows = new Map();   // mob -> linha
function drawList() {
	const list = $('.a-list');
	const have = [...data.stones].filter(([mob, s]) => s.p > 0 || marked.has(mob)).map(([mob, s]) => ({ mob, ...s }))
		.sort((a, b) => mobName(a.mob).localeCompare(mobName(b.mob)));
	for (const [mob, r] of rows) if (!have.some(m => m.mob === mob)) { r.remove(); rows.delete(mob); }
	let empty = list.querySelector('.aw-empty');
	const emptyText = data.loaded ? 'Sem Pedras da Alma. Entregue caçadas de MVP para ganhar.' : stonesErr ? RETRY_TEXT : 'Lendo as pedras...';
	if (!have.length && !empty) { empty = el('div', 'aw-empty', emptyText); empty.addEventListener('click', () => { if (stonesErr) refresh(); }); list.append(empty); }
	else if (have.length && empty) empty.remove();
	if (empty?.isConnected) { if (empty.textContent !== emptyText) empty.textContent = emptyText; empty.style.cursor = stonesErr ? 'pointer' : ''; }
	let prev = null;
	for (const m of have) {
		let r = rows.get(m.mob);
		if (!r) { r = makeRow(m.mob); rows.set(m.mob, r); }
		const sub = r.querySelector('.sub'), k = `${m.p}|${m.f}|${data.need}`;
		if (sub.dataset.k !== k) {
			sub.dataset.k = k;
			sub.replaceChildren(el('span', 'st', `⬢ ${m.p}`), el('span', '', `frag ${m.f}/${data.need}`));
		}
		const q = marked.get(m.mob) || 0, out = r.querySelector('output');
		if (out.textContent !== String(q)) out.textContent = String(q);
		r.classList.toggle('marked', q > 0);
		r.querySelector('.one').disabled = !m.p;
		if ((prev ? prev.nextSibling : list.firstChild) !== r) list.insertBefore(r, prev ? prev.nextSibling : list.firstChild);
		prev = r;
	}
}
function makeRow(mob) {
	const r = el('div', 'aw-row');
	const cv = el('canvas');
	cv.width = 40; cv.height = 40;
	paintSprite(cv, mob, 0);
	let anim = 0;
	r.addEventListener('mouseenter', () => { clearInterval(anim); const t0 = Date.now(); anim = setInterval(() => paintSprite(cv, mob, Date.now() - t0), 100); });
	r.addEventListener('mouseleave', () => { clearInterval(anim); anim = 0; paintSprite(cv, mob, 0); });
	const info = el('div');
	info.append(el('div', 'nm', mobName(mob)), el('div', 'sub'));
	const ctl = el('div', 'ctl'), num = el('span', 'ui-num'), mi = el('button', '', '−'), out = el('output', '', '0'), pl = el('button', '', '+');
	num.append(mi, out, pl);
	const setQ = v => {
		v = Math.max(0, Math.min(data.stones.get(mob)?.p || 0, v | 0));
		if (v) marked.set(mob, v); else marked.delete(mob);
		drawList(); drawFoot();
	};
	mi.addEventListener('click', () => setQ((marked.get(mob) || 0) - 1));
	pl.addEventListener('click', () => setQ((marked.get(mob) || 0) + 1));
	const one = el('button', 'ui-btn sm one', '1');
	one.title = `Invocar 1 ${mobName(mob)} agora`;
	one.addEventListener('click', () => summon([[mob, 1]]));
	ctl.append(num, one);
	r.append(cv, info, ctl);
	return r;
}
function paintSprite(cv, mob, time) {
	loadMob(mob).then(m => {
		if (!m) return;
		const ctx = cv.getContext('2d');
		ctx.clearRect(0, 0, cv.width, cv.height);
		drawMob(cv, m, { time, box: bounds(m, 0, [0]) });
	});
}

const aliveRows = new Map();   // gid -> linha (só nome e barra de HP)
function drawAlive() {
	const box = $('.a-alive');
	for (const [gid, row] of aliveRows) if (!data.live.some(l => l.gid === gid)) { row.remove(); aliveRows.delete(gid); }
	const empty = box.querySelector('.aw-empty');
	if (!data.live.length && !empty) box.append(el('div', 'aw-empty', 'Nenhum MVP invocado.'));
	else if (data.live.length && empty) empty.remove();
	for (const l of data.live) {
		if (aliveRows.has(l.gid)) continue;
		const row = el('div', 'aw-al'), pb = el('div', 'ui-progress bad');
		pb.style.setProperty('--v', `${l.hp}%`);
		pb.append(el('i'));
		row.append(el('span', '', mobName(l.mob)), pb);
		aliveRows.set(l.gid, row);
		box.append(row);
	}
	const c = $('.a-clear'), n = data.live.length;
	c.disabled = !n;
	const txt = n ? `Limpar arena (${n} pedra${n > 1 ? 's' : ''} volta${n > 1 ? 'm' : ''})` : 'Limpar arena';
	if (c.textContent !== txt && !c.classList.contains('armed')) c.textContent = txt;
	$('.a-back').hidden = here() !== ARENA;
}
/** HP dos vivos à vista (o client recebe o HP dos monstros que apanham). Só roda com vivos e o widget na tela. */
function hpClock() {
	const need = CacadasArena.__active && data.live.length > 0;
	if (need && !hpTimer) hpTimer = setInterval(hpTick, 500);
	if (!need && hpTimer) { clearInterval(hpTimer); hpTimer = 0; }
}
function hpTick() {
	if (!CacadasArena.__active || !data.live.length) { hpClock(); return; }
	for (const l of data.live) {
		const life = EntityManager.get(l.gid)?.life;
		if (!life || !(life.hp_max > 0) || life.hp < 0) continue;
		const pct = Math.max(0, Math.min(100, Math.round(life.hp / life.hp_max * 100)));
		if (pct === l.hp) continue;
		l.hp = pct;
		aliveRows.get(l.gid)?.querySelector('.ui-progress').style.setProperty('--v', `${pct}%`);
	}
}

function drawFoot() {
	const foot = $('.a-foot');
	if (!foot) return;
	foot.replaceChildren();
	const tot = [...marked.values()].reduce((s, n) => s + n, 0);
	if (prefs.tab !== 'wave') {
		const go = el('button', 'ui-btn pri sm', 'Invocar marcados');
		go.disabled = !tot;
		go.addEventListener('click', async () => { if (await summon([...marked])) { marked.clear(); drawList(); drawFoot(); } });
		const wv = el('button', 'ui-btn sm ghost', '+ Onda');
		wv.title = 'Guarda os marcados como uma onda (aba Ondas)';
		wv.disabled = !tot;
		wv.addEventListener('click', () => {
			prefs.waves.push([...marked]); save();
			marked.clear();
			drawList(); drawWaves(); drawFoot();
			toast(`Onda ${prefs.waves.length} criada.`);
		});
		foot.append(el('span', 'info', tot ? `${marked.size} MVP(s), ${tot} pedra(s) marcadas` : 'Marque com + ou invoque 1'), wv, go);
		return;
	}
	const going = waveAt >= 0, auto = prefs.wmode === 'auto', left = stonesLeft();
	const go = el('button', 'ui-btn pri sm', going ? 'Parar ondas' : 'Começar ondas');
	go.disabled = !going && (auto ? !left : !prefs.waves.length);
	go.addEventListener('click', () => (going ? stopWaves('Ondas paradas. As pedras das que não nasceram continuam com você.') : startWaves()));
	const info = auto
		? (going ? `Onda ${waveAt + 1} · restam ${left} pedra(s)` : `${left} pedra(s) · ${Math.ceil(left / perWave()) || 0} onda(s) de até ${perWave()}`)
		: (going ? `Onda ${waveAt + 1} de ${prefs.waves.length}` : `${prefs.waves.length} onda(s) na fila`);
	foot.append(el('span', 'info', info), go);
}
/** #866: pedras da conta que sobram para as ondas automáticas. */
function stonesLeft() { let n = 0; for (const s of data.stones.values()) n += Math.max(0, s.p); return n; }
/** MVPs por onda automática: o escolhido, sem passar do limite de vivos. */
function perWave() { return Math.max(1, Math.min(prefs.per | 0 || 1, data.max || 10)); }
/** Próxima leva automática: N MVPs, um de cada MVP com pedra em rodízio (a onda sai variada), até acabar. */
function autoPick(n) {
	const pool = [...data.stones].filter(([, s]) => s.p > 0).map(([mob, s]) => ({ mob, p: s.p }))
		.sort((a, b) => b.p - a.p || a.mob - b.mob);
	const take = new Map();
	for (let got = 0, i = 0; got < n && pool.some(x => x.p > 0); i = (i + 1) % pool.length) {
		const x = pool[i];
		if (x.p <= 0) continue;
		x.p--; got++;
		take.set(x.mob, (take.get(x.mob) || 0) + 1);
	}
	return [...take];
}
function drawWaves() {
	const box = $('.a-waves');
	box.replaceChildren();
	const seg = el('div', 'ui-seg');
	for (const [v, label] of [['auto', 'Com as pedras que tenho'], ['manual', 'Ondas montadas']]) {
		const b = el('button', prefs.wmode === v ? 'on' : '', label);
		b.disabled = waveAt >= 0;
		b.addEventListener('click', () => { prefs.wmode = v; save(); drawWaves(); drawFoot(); });
		seg.append(b);
	}
	box.append(seg);
	const wn = $('.a-wn'), wt = prefs.wmode === 'auto' ? '' : prefs.waves.length ? `(${prefs.waves.length})` : '';
	if (wn.textContent !== wt) wn.textContent = wt;
	if (prefs.wmode === 'auto') {
		const panel = el('div', 'aw-auto'), row = el('div', 'row');
		const num = el('span', 'ui-num'), mi = el('button', '', '−'), out = el('output', '', String(perWave())), pl = el('button', '', '+');
		num.append(mi, out, pl);
		const setPer = v => { prefs.per = Math.max(1, Math.min(data.max || 10, v | 0)); save(); out.textContent = String(prefs.per); drawFoot(); };
		mi.addEventListener('click', () => setPer(perWave() - 1));
		pl.addEventListener('click', () => setPer(perWave() + 1));
		mi.disabled = pl.disabled = waveAt >= 0;
		row.append(el('span', 'lab', 'MVPs por onda'), num);
		panel.append(row, el('small', '', `Invoca ${perWave()} por vez (máximo ${data.max || 10} vivos) com todas as pedras que você tem, variando os MVPs. Quando todos morrem, vem a próxima leva, até acabarem as pedras.`));
		box.append(panel);
		return;
	}
	if (!prefs.waves.length) { box.append(el('div', 'aw-empty', 'Nenhuma onda. Marque MVPs na aba Invocar e toque em + Onda.')); return; }
	prefs.waves.forEach((w, i) => {
		const row = el('div', 'aw-wave' + (i === waveAt ? ' now' : waveAt >= 0 && i < waveAt ? ' done' : ''));
		const txt = el('span', '', w.map(([mob, n]) => `${mobName(mob)} ×${n}`).join(', '));
		if (i > waveAt && w.some(([mob, n]) => (data.stones.get(mob)?.p || 0) < n)) txt.append(' ', el('span', 'ui-tag warn', 'faltam pedras'));
		const x = el('button', 'ui-iconbtn', '×');
		x.title = 'Tirar esta onda';
		x.disabled = waveAt >= 0;
		x.addEventListener('click', () => { prefs.waves.splice(i, 1); save(); drawWaves(); drawFoot(); });
		row.append(el('b', '', `Onda ${i + 1}`), txt, x);
		box.append(row);
	});
}

// ---------------------------------------------------------------- ações
async function summon(list) {
	if (!ask) return false;
	const want = list.filter(([, n]) => n > 0);
	if (!want.length) { toast('Marque pelo menos um MVP.', 'warn'); return false; }
	try {
		parseStones(await ask(CMD, `summon ${want.map(([mob, n]) => `${mob}:${n}`).join(',')}`, 8000));
		const tot = want.reduce((s, [, n]) => s + n, 0);
		toast(tot === 1 ? `${mobName(want[0][0])} apareceu!` : `${tot} MVPs apareceram!`);
		draw();
		globalThis.__cacadasStones?.(data);
		return true;
	} catch (error) {
		toast(error.message, 'bad');
		return false;
	}
}
let clearArmed = 0;
async function onClear() {
	const btn = $('.a-clear');
	if (!btn.classList.contains('armed')) {
		btn.classList.add('armed');
		btn.textContent = 'Clique de novo para limpar';
		clearTimeout(clearArmed);
		clearArmed = setTimeout(() => { btn.classList.remove('armed'); drawAlive(); }, 3000);
		return;
	}
	btn.classList.remove('armed');
	clearTimeout(clearArmed);
	if (!ask) return;
	try {
		const p = parseStones(await ask(CMD, 'arenaclear', 8000));
		if (waveAt >= 0) stopWaves('');
		toast(`Arena limpa: ${+p[7] || 0} pedra(s) devolvida(s).`, 'warn');
		draw();
		globalThis.__cacadasStones?.(data);
	} catch (error) { toast(error.message, 'bad'); }
}
async function startWaves() {
	const auto = prefs.wmode === 'auto';
	if (auto ? !stonesLeft() : !prefs.waves.length) return;
	waveAt = -1;
	if (prefs.bot && ask) {
		const mobs = (auto ? [...data.stones].filter(([, s]) => s.p > 0).map(([mob]) => mob)
			: [...new Set(prefs.waves.flat().map(([mob]) => mob))]).join(',');
		try {
			const r = String(await ask('botui', `cacada 2 ${here() || ARENA} -1 ${mobs}`, 6000));
			if (!r.startsWith('ok')) throw Error(r.split('|')[1] || 'o bot não aceitou o pedido');
			waveBot = true;
		} catch (error) { toast(`Auto Caça: ${error.message}`, 'warn'); }
	}
	nextWave();
}
async function nextWave() {
	waveAt++;
	if (prefs.wmode === 'auto') {
		const room = Math.max(0, (data.max || 10) - data.live.length);
		const pick = autoPick(Math.min(perWave(), room));
		drawWaves(); drawFoot();
		if (!pick.length) { stopWaves(stonesLeft() ? 'Ondas paradas: a arena está no limite de vivos.' : 'Ondas concluídas: acabaram as pedras!', stonesLeft() ? 'warn' : 'ok'); return; }
		if (!(await summon(pick))) { stopWaves(''); return; }
		drawWaves(); drawFoot();
		return;
	}
	if (waveAt >= prefs.waves.length) { stopWaves('Ondas concluídas!', 'ok'); return; }
	// Onda com pedras a menos: invoca o que der e avisa; sem nenhuma, pula para a próxima.
	const w = prefs.waves[waveAt];
	const ok = w.map(([mob, n]) => [mob, Math.min(n, data.stones.get(mob)?.p || 0)]).filter(([, n]) => n > 0);
	const falta = w.reduce((s, [, n]) => s + n, 0) - ok.reduce((s, [, n]) => s + n, 0);
	drawWaves(); drawFoot();
	if (!ok.length) { toast(`Onda ${waveAt + 1} pulada: sem pedras.`, 'warn'); nextWave(); return; }
	if (!(await summon(ok))) { stopWaves(''); return; }
	if (falta) toast(`Onda ${waveAt + 1}: ${falta} pedra(s) a menos, invoquei o resto.`, 'warn');
	drawWaves(); drawFoot();
}
function stopWaves(text, tone = 'warn') {
	waveAt = -1;
	if (waveBot && ask) ask('botui', 'off', 6000).catch(() => {});
	waveBot = false;
	if (text) toast(text, tone);
	drawWaves(); drawFoot();
}

// ---------------------------------------------------------------- ciclo e API
let refreshLater = 0;
CacadasArena.onAppend = function () {
	drawCollapsed();
	draw();
	// na hora: a ponte segura o pedido feito no meio da troca de mapa (#947)
	clearTimeout(refreshLater);
	refresh();
};
CacadasArena.onRemove = function () {
	clearInterval(hpTimer); hpTimer = 0;
	prefs.x = this._host.offsetLeft;
	prefs.y = this._host.offsetTop;
	save();
};
/** A cada mapa pronto (MapEngine): aparece só na arena. Sair da arena para as ondas (as pedras não gastas ficam). */
CacadasArena.mapReady = function () {
	if (here() === ARENA) {
		if (!closedHere) this.append();
		return;
	}
	closedHere = false;
	if (waveAt >= 0) stopWaves('');
	if (this.__active) this.remove();
};
CacadasArena.setTransport = fn => { ask = fn; };
/** `@@event cacadas arena ...` (repassado pela CacadasWindow): "arena" = pedras mudaram; "arena dead <gid> <mob> <frags>". */
CacadasArena.serverEvent = function (parts) {
	if (parts[0] === 'dead') {
		const gid = +parts[1], mob = +parts[2], f = +parts[3];
		data.live = data.live.filter(l => l.gid !== gid);
		const s = data.stones.get(mob) || { p: 0, f: 0 };
		if (Number.isFinite(f)) s.f = f;
		data.stones.set(mob, s);
		if (this.__active) {
			toast(s.f >= data.need ? `${mobName(mob)}: ${s.f}/${data.need}, pronto para trocar!` : `${mobName(mob)} derrotado: fragmento ${s.f}/${data.need}`);
			draw();
			if (waveAt >= 0 && !data.live.length) nextWave();
		}
		globalThis.__cacadasStones?.(data);
		return;
	}
	refresh();
};
CacadasArena.isArena = () => here() === ARENA;

export default UIManager.addComponent(CacadasArena);
