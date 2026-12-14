/**
 * Medidor de DPS nativo (épico 36, #598-#604): janela, faixa compacta e ícone da HUD. A conta mora no DpsMeter.js.
 * Prévia aprovada: docs/dps/preview.html. Substitui o mod dps-meter (Alt+N).
 *
 * Desempenho: a janela e a faixa redesenham no máximo 2x/s e só quando estão na tela; o gráfico guarda um ponto por segundo.
 * Servidor (#603): ao abrir a janela, um `@dpsui on` (uma vez) liga o resumo do servidor (uso real das skills, SP/AP e os
 * detalhes do golpe), que o servidor empurra sozinho 1x/s enquanto há luta; ao fechar, `@dpsui off`. Nada vai por golpe.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Session from 'Engine/SessionStorage.js';
import Client from 'Core/Client.js';
import DB from 'DB/DBManager.js';
import SkillInfo from 'DB/Skills/SkillInfo.js';
import EntityManager from 'Renderer/EntityManager.js';
import ChatBox from 'UI/Components/ChatBox/ChatBox.js';
import MobTooltip from 'UI/Components/Tooltips/MobTooltip.js';
import SkillTooltip from 'UI/Components/Tooltips/SkillTooltip.js';
import { createTip, section, footer } from 'UI/Components/Tooltips/HoverCard.js';
import { mountHotkeyControl } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import DpsMeter, { prefs, isOn, active, fightSecs, dpsNow, basicStats, costRows, topSkill, skillName, equipNow } from './DpsMeter.js';
import { basicIcon } from './DpsIcons.js';
import html from './DpsWindow.html?raw';
import css from './DpsWindow.css?raw';

// cores das séries: tokens do tema (nada à mão); "você" usa a cor do módulo
const PAL = ['--ui-info', '--ui-ok', '--ui-warn', '--ui-trait', '--ui-gold', '--ui-bad', '--ui-exp', '--ui-sp'];
const ME_COLOR = 'var(--ui-mod)';

const win = new GUIComponent('DpsWindow', css);
win.render = () => html;
const strip = new GUIComponent('DpsStrip', `
:host{--ui-mod:#e0675c;left:20px;top:200px}
.ds{display:flex;align-items:center;gap:10px;padding:6px 8px 6px 10px;border-radius:var(--ui-r-lg);background:var(--ui-bg);border:1px solid var(--ui-win-line);box-shadow:var(--ui-shadow);color:var(--ui-tx);cursor:move;font:var(--ui-fs) var(--ui-font)}
.ds .v{font-size:calc(var(--ui-fs) + 7px);font-weight:700;font-variant-numeric:tabular-nums;min-width:84px;white-space:nowrap}
.ds .v small{font-size:calc(var(--ui-fs) - 2px);font-weight:400;color:var(--ui-tx-3);margin-left:3px}
.ds .meta{display:flex;flex-direction:column;font-size:calc(var(--ui-fs) - 2px);color:var(--ui-tx-2);line-height:1.25;min-width:74px;white-space:nowrap}
.ds svg{width:70px;height:26px;flex:none}
.ds polyline{fill:none;stroke:var(--ui-mod);stroke-width:1.6}
.ds.idle .v{color:var(--ui-tx-3)}
.ds .test{color:var(--ui-mod);font-weight:600}
.ds button{cursor:pointer}`);
strip.render = () => '<div class="ds idle"><div class="v">0<small>DPS</small></div><div class="meta"><span class="t">0:00</span><span class="s">parado</span></div>'
	+ '<svg viewBox="0 0 70 26" preserveAspectRatio="none"><polyline points=""/></svg><button class="ui-iconbtn ds-open" title="Abrir o Medidor de DPS">⤢</button></div>';
strip.needFocus = false;

const icon = new GUIComponent('DpsIcon', ':host{--ui-mod:#e0675c;right:3px;top:430px;width:48px;height:48px}button{width:43px;height:43px;padding:0;cursor:pointer;display:flex;align-items:center;justify-content:center}svg{width:28px;height:28px;pointer-events:none}button.off svg{opacity:.4}');
icon.render = () => '<button class="ui-hudbtn" title="Medidor de DPS"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 18a8 8 0 1 1 16 0"/><path d="M12 18l4.5-6"/><circle style="fill:var(--ui-mod);stroke:var(--ui-mod)" cx="12" cy="18" r="1.6"/></svg></button>';
icon.needFocus = false;
icon.mouseMode = GUIComponent.MouseMode.CROSS;

let ask = null, keepOpen = false, keyControl = null, loop = 0;
let pane = prefs.tab || 'geral', chartMode = 'all', skWho = 'me', skScope = 'fight', hFilter = 'all', chatLen = 'short', chatCh = 'party';
let testDummy = null, lastResult = null;
const sel = new Set();
const colorOf = new Map();

const root = () => win.getRoot();
const $ = s => root().querySelector(s);
const nf = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const fmt = n => nf.format(Math.round(n || 0));
const num1 = v => (v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
const short = n => n >= 1e9 ? `${(n / 1e9).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} bi` : n >= 1e6 ? `${(n / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} mi` : n >= 1e4 ? `${(n / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : fmt(n);
const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const pct = (a, b) => (b ? (a * 100 / b).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) : '0') + '%';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const when = ms => { const d = new Date(ms), t = new Date(); const hm = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); return d.toDateString() === t.toDateString() ? `hoje ${hm}` : `${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} ${hm}`; };

// ---------------------------------------------------------------- servidor (#603)
async function serverSwitch(on) {
	if (!ask) return;
	try { await ask('dpsui', on ? `on ${prefs.idle}` : 'off', 8000); } catch { /* sem o módulo no servidor: só os números do client */ }
}
/** #614: o servidor também para de medir este personagem. Mandado ao mudar e, desligado, a cada mapa (o servidor pode ter reiniciado). */
let pendingPower = false;
function sendPower() {
	if (!ask) { pendingPower = true; return Promise.resolve(); }
	return ask('dpsui', `power ${isOn() ? 1 : 0}`, 8000).catch(() => {});
}
/** Tamanho escolhido pelo jogador (prefs.w/h; 0 = o do CSS, 1040 x 720). */
const SIZE = { minW: 760, minH: 420 };
function applySize(w, h) {
	const box = win.getRoot?.()?.querySelector('#DpsWindow');
	if (!win._host || !box) return;
	win._host.style.width = w ? `${Math.max(SIZE.minW, Math.min(window.innerWidth - 20, w))}px` : '';
	box.style.height = h ? `${Math.max(SIZE.minH, Math.min(window.innerHeight - 20, h))}px` : '';
}
/** Pegas na borda direita, na de baixo e no canto; ponteiro vale para mouse, dedo e caneta. Clique duplo volta ao padrão. */
function initResize() {
	const box = $('#DpsWindow');
	box.querySelectorAll('.dp-rs').forEach(handle => {
		const dx = handle.dataset.d.includes('e'), dy = handle.dataset.d.includes('s');
		handle.addEventListener('pointerdown', event => {
			if (event.button !== 0) return;
			event.preventDefault(); event.stopPropagation();
			const host = win._host, scale = host.getBoundingClientRect().width / host.offsetWidth || 1;   // escala da HUD
			const sx = event.clientX, sy = event.clientY, sw = host.offsetWidth, sh = box.offsetHeight;
			try { handle.setPointerCapture(event.pointerId); } catch (_e) { /* ponteiro sintético */ }
			box.classList.add('resizing');
			const move = ev => applySize(dx ? sw + (ev.clientX - sx) / scale : (prefs.w ? sw : 0), dy ? sh + (ev.clientY - sy) / scale : (prefs.h ? sh : 0));
			const up = () => {
				handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', up); handle.removeEventListener('pointercancel', up);
				box.classList.remove('resizing');
				if (dx) prefs.w = host.offsetWidth;
				if (dy) prefs.h = box.offsetHeight;
				prefs.save();
				draw();
			};
			handle.addEventListener('pointermove', move); handle.addEventListener('pointerup', up); handle.addEventListener('pointercancel', up);
		});
		handle.addEventListener('dblclick', () => { prefs.w = 0; prefs.h = 0; prefs.save(); applySize(0, 0); draw(); });
	});
}
/** Liga ou desliga o Medidor inteiro (botão ⏻, "Ligar o Medidor" e o Campo de Treino). */
async function power(on) {
	if (!!on === isOn()) return;
	DpsMeter.setPower(on);
	syncPower();
	await sendPower();
	if (on && win.__active) { serverSwitch(true); startLoop(); draw(); }
	if (!on && !win.__active) stopLoop();
}
function syncPower() {
	const off = !isOn();
	win.getRoot?.()?.querySelector('#DpsWindow')?.classList.toggle('off', off);
	if (win._host) { if (off) win._host.style.width = '480px'; else applySize(prefs.w || 0, prefs.h || 0); }   // desligado: só o aviso, janela pequena
	const b = icon.getRoot?.()?.querySelector('button');
	if (b) { b.classList.toggle('off', off); b.title = off ? 'Medidor de DPS (desligado)' : 'Medidor de DPS'; }
	syncStrip();
	if (off) { stopLoop(); if (win.getRoot?.()) openDlg(''); }
}
/** Luta nova do lado da janela (Reset, teste armado): a soma do servidor recomeça junto. */
function serverReset() { if (ask) ask('dpsui', 'reset', 8000).catch(() => {}); }
/**
 * Resumo do servidor, empurrado 1x/s pelo `@@event dps d <seq> <i>/<n> <parte>` (cada mensagem cabe nos 255 bytes do chat;
 * a ponte esconde do chat). Partes: "s id usos sp ap elemento mult% cortado erros além antes;…", "w ondas total", "t mob def mdef ele".
 */
let srvSeq = -1, srvParts = [];
function serverChunk(text) {
	const m = /^(\d+) (\d+)\/(\d+) ?([\s\S]*)$/.exec(text);
	if (!m) return;
	if (+m[1] !== srvSeq) { srvSeq = +m[1]; srvParts = []; }
	srvParts[+m[2] - 1] = m[4];
	if (srvParts.filter(x => x !== undefined).length === +m[3]) serverEvent(srvParts.join(';'));
}
function serverEvent(text) {
	const out = { skills: {}, waves: null, at: Date.now() };
	for (const part of String(text).split(';')) {
		const f = part.trim().split(/\s+/);
		if (f[0] === 's' && f.length >= 11) {
			const [id, casts, sp, ap, ele, mult, cut, miss, over, pre] = f.slice(1).map(Number);
			out.skills[id] = { casts, sp, ap, ele, mult, cut, miss, over, pre };
		} else if (f[0] === 'w' && f.length >= 3) out.waves = { done: +f[1], total: +f[2] };
		else if (f[0] === 't' && f.length >= 5) out.target = { mob: +f[1], def: +f[2], mdef: +f[3], ele: +f[4] };
	}
	DpsMeter.setServer(out);
}

// ---------------------------------------------------------------- ícones e nomes
const icons = new Map();
function skillIcon(id, key) {
	if (!id) {
		const ent = key === 'me' || !key ? Session.Entity : EntityManager.get(+key);
		return basicIcon(ent?.weapon);
	}
	const hit = icons.get(id);
	if (hit !== undefined) return hit === 'loading' ? '' : hit || '';
	const file = SkillInfo[id]?.Name;
	if (!file) { icons.set(id, null); return ''; }
	icons.set(id, 'loading');
	Client.loadFile(`${DB.INTERFACE_PATH}item/${file}.bmp`, url => icons.set(id, typeof url === 'string' ? url : null), () => icons.set(id, null));
	const now = icons.get(id);
	return now === 'loading' ? '' : now || '';
}
function skillCell(id, key, extra = '') {
	const url = skillIcon(id, key), tip = id ? `data-tip-skill="${id}"` : `data-tip-basic="${esc(key || 'me')}"`;
	return `<span class="dp-sk" ${tip}>${url ? `<img class="dp-ico" src="${url}" alt="">` : '<i class="dp-ico"></i>'}<span>${esc(skillName(id))}${extra}</span></span>`;
}
function colorFor(key) {
	if (key === 'me') return ME_COLOR;
	if (!colorOf.has(key)) colorOf.set(key, PAL[colorOf.size % PAL.length]);
	return `var(${colorOf.get(key)})`;
}
const skColors = new Map();
function skColor(id) { if (!skColors.has(id)) skColors.set(id, PAL[skColors.size % PAL.length]); return `var(${skColors.get(id)})`; }

// ---------------------------------------------------------------- topo e faixa
function drawTop() {
	const f = DpsMeter.fight, s = fightSecs(), act = active(), test = DpsMeter.testState();
	const me = f?.src.get('me');
	$('.dp-big').classList.toggle('idle', !act);
	const st = $('.dp-state');
	st.className = 'ui-tag dp-state ' + (test?.armed ? 'warn' : test ? 'info' : act ? 'ok' : '');
	st.textContent = test?.armed ? 'Teste armado' : test ? 'Testando' : act ? 'Em luta' : 'Parado';
	$('.dp-v-now').textContent = fmt(dpsNow());
	$('.dp-v-dps').textContent = fmt(f ? f.dmg / s : 0);
	$('.dp-v-dmg').textContent = short(f?.dmg || 0);
	$('.dp-v-hits').textContent = `${fmt(f?.hits || 0)} golpes`;
	$('.dp-v-time').textContent = clock(f ? s : 0);
	$('.dp-v-timehint').textContent = test?.armed ? 'começa no 1º golpe' : test ? `faltam ${clock(test.left)}` : `acaba ${prefs.idle} s sem golpe`;
	const mh = f?.maxHit;
	$('.dp-v-max').textContent = fmt(mh?.amt || 0);
	$('.dp-v-maxs').textContent = mh?.amt ? `${skillName(mh.skill)}${mh.crit ? ' · crítico' : ''}` : '—';
	let n = 0, c = 0;
	for (const k of me?.skills.values() || []) { n += k.n; c += k.crit; }
	$('.dp-v-crit').textContent = pct(c, n);
	$('.dp-v-recv').textContent = short(f?.recv.dmg || 0);
	$('.dp-v-heal').textContent = `cura ${short(f?.heal.amt || 0)}`;
	$('.dp-n-hist').textContent = DpsMeter.history().length;
}
function drawStrip() {
	const r = strip.getRoot?.(); if (!r) return;
	const f = DpsMeter.fight, s = fightSecs(), act = active(), test = DpsMeter.testState();
	const box = r.querySelector('.ds');
	box.classList.toggle('idle', !act);
	r.querySelector('.v').innerHTML = `${short(act ? dpsNow() : f ? f.dmg / s : 0)}<small>DPS</small>`;
	const t = r.querySelector('.t');
	t.textContent = test && !test.armed ? `Teste ${clock(test.left)}` : test?.armed ? 'Teste armado' : clock(f ? s : 0);
	t.className = 't' + (test ? ' test' : '');
	r.querySelector('.s').textContent = act ? `luta ${short(f.dmg)}` : 'parado';
	const sec = f?.sec || [], last = sec.slice(-20), mx = Math.max(1, ...last.map(v => v || 0));
	r.querySelector('polyline').setAttribute('points', last.map((v, i) => `${(i * 70 / Math.max(1, last.length - 1)).toFixed(1)},${(25 - (v || 0) * 23 / mx).toFixed(1)}`).join(' '));
}

// ---------------------------------------------------------------- gráfico (#598)
function smooth(arr, n) {
	const out = new Array(n).fill(0);
	for (let i = 0; i < n; i++) { const a = arr[i] || 0, b = arr[i - 1] || 0, c = arr[i - 2] || 0; out[i] = (a + b + c) / Math.min(3, i + 1); }
	return out;
}
let chartData = null;
function drawChart() {
	const f = DpsMeter.fight, W = 640, H = 210, top = 10, bot = 30;
	const n = f ? Math.max(1, Math.ceil(fightSecs(f))) : 1;
	const all = smooth(f?.sec || [], n), me = smooth(f?.secMe || [], n);
	const mx = Math.max(1, ...(chartMode === 'all' ? all : me)) * 1.1;
	const x = i => (n <= 1 ? 0 : i * W / (n - 1)), y = v => top + (H - top - bot) * (1 - v / mx);
	const line = (arr, color, fill) => {
		const pts = arr.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
		return (fill ? `<polygon points="0,${H - bot} ${pts} ${W},${H - bot}" style="fill:${color}" opacity=".14"/>` : '')
			+ `<polyline points="${pts}" style="fill:none;stroke:${color}" stroke-width="2" vector-effect="non-scaling-stroke"/>`;
	};
	let g = '';
	for (let k = 0; k <= 3; k++) {
		const yy = top + (H - top - bot) * k / 3;
		g += `<line x1="0" x2="${W}" y1="${yy}" y2="${yy}" style="stroke:var(--ui-line)" vector-effect="non-scaling-stroke"/><text x="4" y="${yy + 12}" font-size="10" style="fill:var(--ui-tx-3)">${short(mx * (1 - k / 3))}</text>`;
	}
	if (chartMode === 'all') g += line(all, 'var(--ui-tx-3)', true);
	g += line(me, ME_COLOR, chartMode === 'me');
	// marcas: as 3 skills suas que mais renderam, uma linha cada
	const meSrc = f?.src.get('me');
	const big = meSrc ? [...meSrc.skills].filter(([id, k]) => id && k.dmg > 0).sort((a, b) => b[1].dmg - a[1].dmg).slice(0, 3).map(([id]) => id) : [];
	const row = new Map(big.map((id, i) => [id, i]));
	for (const [t, id] of f?.marks || []) {
		const r = row.get(id);
		if (r === undefined) continue;
		g += `<rect x="${(t / 1000 * W / Math.max(1, n - 1)).toFixed(1)}" y="${H - bot + 6 + r * 7}" width="2" height="5" style="fill:${skColor(id)}"/>`;
	}
	$('.dp-chart-svg').innerHTML = g;
	$('.dp-chart-legend').innerHTML = (chartMode === 'all' ? '<span><i style="--c:var(--ui-tx-3)"></i>Grupo todo</span>' : '') + `<span><i style="--c:${ME_COLOR}"></i>Você</span>`
		+ big.map(id => `<span><i class="thin" style="--c:${skColor(id)}"></i>${esc(skillName(id))} usado</span>`).join('');
	chartData = { all, me, n };
}

// ---------------------------------------------------------------- abas
function barRow(color, name, v, of, extra = '') {
	return `<div class="dp-brow" ${extra}><span class="nm">${name}</span><span class="track"><i style="width:${of ? (v * 100 / of).toFixed(1) : 0}%;--c:${color}"></i></span><span class="v">${short(v)}</span><span class="p">${pct(v, of)}</span></div>`;
}
function skillBars(src) {
	if (!src) return '';
	return [...src.skills].filter(([, k]) => k.dmg > 0).sort((a, b) => b[1].dmg - a[1].dmg).map(([id, k]) => barRow(skColor(id), skillCell(id, src.key), k.dmg, src.dmg)).join('');
}
function basicMini(src, secs) {
	const st = basicStats(src, secs);
	if (!st || !(st.n || st.miss)) return '';
	return `<span>Ataque básico</span><span><b>${num1(st.rate)}</b> golpes/s</span><span>média <b>${fmt(st.avg)}</b></span><span>crítico <b>${pct(st.critPct, 1)}</b></span>`
		+ `<span>duplo <b>${pct(st.dblPct, 1)}</b></span><span>erros <b>${pct(st.missPct, 1)}</b></span><span><b>${pct(st.share, 1)}</b> do dano</span>`;
}
function drawGeral() {
	const f = DpsMeter.fight;
	drawChart();
	const srcs = f ? [...f.src.values()].filter(s => s.dmg > 0).sort((a, b) => b.dmg - a.dmg) : [];
	$('.dp-ov-part').innerHTML = srcs.map(s => barRow(colorFor(s.key), `${esc(s.label)}${s.by !== 'me' ? ` <small>${esc(kindLabel(s.by))}</small>` : ''}`, s.dmg, f.dmg, `data-who="${esc(s.key)}"`)).join('')
		|| '<p class="dp-note">Nenhum golpe ainda. A luta começa no seu primeiro golpe.</p>';
	const me = f?.src.get('me');
	$('.dp-ov-skills').innerHTML = skillBars(me) || '<p class="dp-note">—</p>';
	$('.dp-ov-basic').innerHTML = basicMini(me, fightSecs());
	const tg = f ? [...f.tgt.values()].sort((a, b) => b.dmg - a.dmg)[0] : null;
	if (!tg) { $('.dp-ov-target').innerHTML = '<p class="dp-note">—</p>'; return; }
	const hp = hpOf(tg.gid);
	$('.dp-ov-target').innerHTML = `<div class="dp-dummy" data-tip-mob="${tg.job}"><div><b>${esc(tg.name)}</b>
		${hp != null ? `<div class="ui-progress" style="--v:${hp.toFixed(1)}%;margin:5px 0"><i></i></div>` : ''}
		<span class="dp-note">${short(tg.dmg)} de dano · ${fmt(tg.dmg / fightSecs())} DPS nele${hp != null ? ` · ${pct(hp, 100)} da vida` : ''}${tg.kills ? ` · ${tg.kills} abate(s)` : ''}</span></div></div>`;
}
const KIND = { me: 'Você', homun: 'homúnculo', merc: 'mercenário', party: 'grupo', 'companion-pet': 'pet do companheiro' };
const kindLabel = by => KIND[by] || '';
function hpOf(gid) {
	const e = EntityManager.get(gid);
	const l = e?.life;
	return l && l.hp_max > 0 && l.hp >= 0 ? Math.max(0, Math.min(100, l.hp * 100 / l.hp_max)) : null;
}
function drawSkills() {
	const f = skScope === 'fight' ? DpsMeter.fight : DpsMeter.totals, secs = skScope === 'fight' ? fightSecs() : Math.max(1, (performance.now() - DpsMeter.totals.start) / 1000);
	const srcs = f ? [...f.src.values()] : [];
	if (skWho !== 'all' && !srcs.some(s => s.key === skWho)) skWho = 'me';
	$('.dp-skwho').innerHTML = [['all', 'Todos'], ['me', 'Você'], ...srcs.filter(s => s.key !== 'me').map(s => [s.key, s.label])]
		.map(([k, l]) => `<button class="${k === skWho ? 'on' : ''}" data-w="${esc(k)}">${esc(l)}</button>`).join('');
	const list = srcs.filter(s => skWho === 'all' || s.key === skWho);
	const tot = list.reduce((n, s) => n + s.dmg, 0);
	// ataque básico
	const bsrc = srcs.find(s => s.key === (skWho === 'all' ? 'me' : skWho));
	const st = basicStats(bsrc, secs);
	const seg = (a, c, l) => (a.dmg ? `<i style="width:${(a.dmg * 100 / st.dmg).toFixed(1)}%;--c:${c}" title="${l}"></i>` : '');
	$('.dp-basic').innerHTML = `<h4>${skillCell(0, bsrc?.key || 'me', ` · ${esc(bsrc?.label || 'Você')}`)}<span class="grow"></span><span class="dp-note">${skScope === 'fight' ? 'esta luta' : 'desde o Reset'}</span></h4>`
		+ (st && (st.n || st.miss) ? `<div class="dp-basic-grid">
			<div class="dp-st"><span class="k">Dano do básico</span><span class="n">${short(st.dmg)}</span><span class="s">${pct(st.share, 1)} do dano</span></div>
			<div class="dp-st"><span class="k">Golpes por segundo</span><span class="n">${num1(st.rate)}</span><span class="s">${fmt(st.n)} golpes certos</span></div>
			<div class="dp-st"><span class="k">Média por golpe</span><span class="n">${fmt(st.avg)}</span><span class="s">normal ${fmt(st.normal.n ? st.normal.dmg / st.normal.n : 0)}</span></div>
			<div class="dp-st"><span class="k">Maior golpe</span><span class="n">${fmt(st.max)}</span><span class="s">DPS do básico ${fmt(st.dps)}</span></div>
			<div class="dp-st"><span class="k">Crítico</span><span class="n">${pct(st.critPct, 1)}</span><span class="s">média ${fmt(st.crit.n ? st.crit.dmg / st.crit.n : 0)}</span></div>
			<div class="dp-st"><span class="k">Erros</span><span class="n">${pct(st.missPct, 1)}</span><span class="s">${st.miss} de ${st.tries} tentativas</span></div></div>
			<div class="dp-stack">${seg(st.normal, 'var(--ui-tx-3)', 'Normal')}${seg(st.crit, ME_COLOR, 'Crítico')}${seg(st.dbl, 'var(--ui-gold)', 'Duplo')}</div>
			<div class="dp-legend"><span><i style="--c:var(--ui-tx-3)"></i>Normal ${fmt(st.normal.n)} golpes · ${pct(st.normal.dmg, st.dmg)} do dano</span><span><i style="--c:${ME_COLOR}"></i>Crítico ${fmt(st.crit.n)} · ${pct(st.crit.dmg, st.dmg)}</span><span><i style="--c:var(--ui-gold)"></i>Duplo ${fmt(st.dbl.n)} · ${pct(st.dbl.dmg, st.dmg)}</span>${st.left.n ? `<span>Mão esquerda ${fmt(st.left.n)} · ${short(st.left.dmg)}</span>` : ''}</div>`
			: `<p class="dp-note">${esc(bsrc?.label || 'Você')} não deu ataque básico ${skScope === 'fight' ? 'nesta luta' : 'desde o Reset'}.</p>`);
	// tabela
	const sv = DpsMeter.serverData()?.skills || {};
	const meCost = costRows(srcs.find(s => s.key === 'me'));
	const rows = [];
	for (const s of list) for (const [id, k] of s.skills) if (k.n) rows.push({ s, id, k });
	rows.sort((a, b) => b.k.dmg - a.k.dmg);
	$('.dp-sk-body').innerHTML = rows.map(({ s, id, k }) => {
		const srv = s.key === 'me' && id ? sv[id] : null, use = srv?.casts ? (srv.sp + srv.ap) / srv.casts : 0;
		const c = s.key === 'me' ? meCost.rows.find(r => r.id === id) : null;
		const crit = id === 0 || k.crit ? pct(k.crit, k.n) : '<span class="ui-muted">—</span>';
		return `<tr><td>${skillCell(id, s.key, skWho === 'all' ? ` <span class="ui-muted">· ${esc(s.label)}</span>` : '')}</td>
			<td class="r">${fmt(k.dmg)}</td><td class="r dp-cellbar" style="--w:${tot ? (k.dmg * 100 / tot).toFixed(1) : 0}%;--c:${skColor(id)}">${pct(k.dmg, tot)}</td>
			<td class="r">${fmt(k.n)}</td><td class="r">${fmt(k.dmg / k.n)}</td><td class="r">${fmt(k.max)}</td><td class="r">${crit}</td><td class="r">${fmt(k.dmg / secs)}</td>
			<td class="r">${use ? fmt(use) : '<span class="ui-muted">—</span>'}</td>
			<td class="r">${c ? `${c.bad ? '<span class="ui-tag warn">não paga</span> ' : c.opens ? `<span class="ui-tag info" title="Abre o ${esc(skillName(c.opens))}: sem ela a outra não sai">abre ${esc(skillName(c.opens))}</span> ` : ''}${fmt(c.perSp)}` : '<span class="ui-muted">—</span>'}</td></tr>`;
	}).join('') || '<tr><td colspan="10" class="ui-muted">Nenhum golpe ainda.</td></tr>';
}
function drawPart() {
	const f = DpsMeter.fight, secs = fightSecs();
	const srcs = f ? [...f.src.values()].filter(s => s.dmg > 0).sort((a, b) => b.dmg - a.dmg) : [];
	$('.dp-pt-body').innerHTML = srcs.map(s => {
		const best = topSkill(s), b = basicStats(s, secs);
		return `<tr class="dp-click" data-who="${esc(s.key)}"><td><span class="dp-sk"><i class="dp-dot" style="--c:${colorFor(s.key)}"></i><span>${esc(s.label)}${s.by !== 'me' ? ` <span class="ui-muted">· ${esc(kindLabel(s.by))}</span>` : ''}</span></span></td>
			<td class="r dp-cellbar" style="--w:${(s.dmg * 100 / f.dmg).toFixed(1)}%;--c:${colorFor(s.key)}">${pct(s.dmg, f.dmg)}</td><td class="r">${fmt(s.dmg)}</td><td class="r">${fmt(s.dmg / secs)}</td><td class="r">${fmt(s.hits)}</td>
			<td class="r">${fmt(s.max)}</td><td class="r">${b?.n ? num1(b.rate) : '<span class="ui-muted">—</span>'}</td><td class="r">${b?.n ? fmt(b.avg) : '<span class="ui-muted">—</span>'}</td>
			<td>${best ? skillCell(best.id, s.key) : '—'}</td></tr>`;
	}).join('') || '<tr><td colspan="9" class="ui-muted">Nenhum golpe ainda.</td></tr>';
}
function drawAlvos() {
	const f = DpsMeter.fight, secs = fightSecs();
	const tgs = f ? [...f.tgt.values()].sort((a, b) => b.dmg - a.dmg) : [];
	$('.dp-tg-body').innerHTML = tgs.map(g => {
		const hp = hpOf(g.gid), ttk = g.ttk.length ? clock(g.ttk.reduce((a, b) => a + b, 0) / g.ttk.length / 1000) : '<span class="ui-muted">—</span>';
		return `<tr><td data-tip-mob="${g.job}">${esc(g.name)}</td><td class="r">${fmt(g.dmg)}</td><td class="r">${fmt(g.hits)}</td><td class="r">${fmt(g.dmg / secs)}</td>
			<td class="r">${g.kills}</td><td class="r">${ttk}</td><td class="r" style="width:150px">${hp != null ? `<div class="ui-progress" style="--v:${hp.toFixed(1)}%"><i></i></div>` : '<span class="ui-muted">—</span>'}</td></tr>`;
	}).join('') || '<tr><td colspan="7" class="ui-muted">Nenhum alvo ainda.</td></tr>';
}
function drawRecv() {
	const f = DpsMeter.fight, secs = fightSecs(), r = f?.recv, h = f?.heal;
	$('.dp-r-tot').textContent = short(r?.dmg || 0);
	$('.dp-r-dtps').textContent = `${fmt((r?.dmg || 0) / secs)} por segundo`;
	$('.dp-r-max').textContent = fmt(r?.max || 0);
	$('.dp-r-maxs').textContent = r?.maxSrc || '—';
	$('.dp-r-miss').textContent = pct(r?.miss || 0, r?.n || 0);
	$('.dp-r-misss').textContent = `${r?.miss || 0} de ${r?.n || 0} golpes`;
	$('.dp-h-tot').textContent = short(h?.amt || 0);
	$('.dp-h-hps').textContent = `${fmt((h?.amt || 0) / secs)} por segundo`;
	$('.dp-r-deaths').textContent = f?.deaths || 0;
	$('.dp-r-body').innerHTML = r ? [...r.by].sort((a, b) => b[1].dmg - a[1].dmg).map(([k, v]) => `<tr><td>${esc(k)}</td><td class="r">${fmt(v.dmg)}</td><td class="r">${v.n}</td><td class="r">${fmt(v.max)}</td></tr>`).join('') : '';
	$('.dp-h-body').innerHTML = h ? [...h.by].sort((a, b) => b[1].amt - a[1].amt).map(([k, v]) => `<tr><td>${esc(k)}</td><td class="r">${fmt(v.amt)}</td><td class="r">${v.n}</td><td class="r">${pct(v.amt, h.amt)}</td></tr>`).join('') : '';
}
function drawHist() {
	const all = DpsMeter.history(), list = all.filter(h => hFilter === 'all' || h.test);
	for (const id of [...sel]) if (!all.some(h => h.id === id)) sel.delete(id);
	const box = $('.dp-hist');
	if (root().activeElement?.matches?.('[data-n]')) return;   // renomeando: não redesenha por cima
	box.innerHTML = list.map(h => `<div class="ui-li"><label class="ui-check"><input type="checkbox" data-h="${h.id}" ${sel.has(h.id) ? 'checked' : ''}><i></i></label>
		<span class="when">${when(h.when)}</span>
		<span class="nm"><input value="${esc(h.name)}" data-n="${h.id}" maxlength="60" title="Clique para renomear"><small>${esc(h.map)} · ${short(h.dmg)} · ${esc(h.top)}${h.solo ? ' · só você' : ''}</small></span>
		${h.test ? `<span class="ui-tag info">Teste ${esc(h.test)}</span>` : ''}
		<span class="tm">${clock(h.secs)}</span><span class="dps">${fmt(h.dmg / Math.max(1, h.secs))}</span></div>`).join('')
		|| '<div class="ui-empty">Nenhuma luta ainda. Toda luta que acabar entra aqui.</div>';
	const pick = all.filter(h => sel.has(h.id));
	if (pick.length < 2) { $('.dp-cmp').innerHTML = '<p class="dp-note">Marque duas lutas na lista.</p>'; return; }
	const [a, b] = pick[0].when >= pick[1].when ? pick : [pick[1], pick[0]];   // a = mais nova, b = mais velha
	const rows = [['DPS', a.dmg / a.secs, b.dmg / b.secs, fmt], ['Dano', a.dmg, b.dmg, short], ['Tempo', a.secs, b.secs, clock, true], ['Golpes', a.hits, b.hits, fmt],
		['Crítico', a.crit, b.crit, v => `${v}%`], ['Ataque básico: média', a.bAvg, b.bAvg, fmt], ['Ataque básico: golpes/s', a.bRate, b.bRate, num1],
		['Ataque básico: fatia do dano', a.bShare, b.bShare, v => `${v}%`, true]];
	const ch = Object.keys({ ...a.eq, ...b.eq }).filter(k => (a.eq || {})[k] !== (b.eq || {})[k]);
	$('.dp-cmp').innerHTML = `<table class="ui-table dp-cmp"><thead><tr><th></th><th class="r">${esc(b.name)}</th><th class="r">${esc(a.name)}</th><th class="r">Diferença</th></tr></thead><tbody>${rows.map(([k, va, vb, fm, neutral]) => {
		const d = vb ? (va - vb) * 100 / vb : 0;
		return `<tr><td>${k}</td><td class="r">${fm(vb)}</td><td class="r">${fm(va)}</td><td class="r ${neutral ? '' : d >= 0 ? 'up' : 'down'}">${d >= 0 ? '+' : ''}${d.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%</td></tr>`;
	}).join('')}<tr><td>Skill que mais rendeu</td><td class="r">${esc(b.top)}</td><td class="r">${esc(a.top)}</td><td></td></tr></tbody></table>
		<h5>O que mudou no equipamento</h5>${ch.length ? `<div class="dp-diff">${ch.map(k => `<b>${esc(k)}</b><span class="old">${esc(b.eq?.[k] || '—')}</span><span>→</span><span>${esc(a.eq?.[k] || '—')}</span>`).join('')}</div>` : '<p class="dp-note">Mesmo equipamento nas duas lutas.</p>'}`;
}
const ELE = ['Neutro', 'Água', 'Terra', 'Fogo', 'Vento', 'Veneno', 'Sagrado', 'Sombra', 'Fantasma', 'Morto-vivo'];
function drawSrv() {
	const sv = DpsMeter.serverData(), me = DpsMeter.fight?.src.get('me');
	if (!sv) {
		$('.dp-srvsum').innerHTML = '';
		$('.dp-srv-body').innerHTML = '<tr><td colspan="7" class="ui-muted">Esperando o servidor (chega 1x/s com a janela aberta).</td></tr>';
		return;
	}
	const rows = Object.entries(sv.skills).map(([id, s]) => ({ id: +id, s, k: me?.skills.get(+id) })).filter(r => r.s.pre > 0 || r.s.miss > 0).sort((a, b) => b.s.pre - a.s.pre);
	const main = rows[0], phys = rows.reduce((n, r) => n + r.s.pre, 0), cut = rows.reduce((n, r) => n + r.s.cut, 0);
	const t = sv.target;
	$('.dp-srvsum').innerHTML = `
		<div class="dp-card"><div class="dp-note">Seu golpe sai como</div><b>${main ? ELE[main.s.ele] || '?' : '—'}</b>${main ? `<div class="dp-note">multiplicador elemental <b class="${main.s.mult >= 100 ? 'ui-ok-tx' : 'ui-bad-tx'}">×${main.s.mult}%</b></div>` : ''}</div>
		<div class="dp-card"><div class="dp-note">A defesa do alvo tirou</div><b>${pct(cut, phys)}</b> <span class="ui-muted">do seu dano</span>${t ? `<div class="dp-note">DEF ${t.def} · MDEF ${t.mdef}</div>` : ''}</div>
		<div class="dp-card"><div class="dp-note">Ondas de vida do dummy</div><b>${sv.waves ? `${sv.waves.done} de ${sv.waves.total}` : '—'}</b><div class="dp-note">só no Campo de Treino com vida ×N</div></div>`;
	$('.dp-srv-body').innerHTML = rows.map(({ id, s }) => `<tr><td>${skillCell(id, 'me')}</td><td>${ELE[s.ele] || '?'}</td><td class="r ${s.mult >= 100 ? 'ui-ok-tx' : 'ui-bad-tx'}">×${s.mult}%</td>
		<td class="r">${pct(s.cut, s.pre)} <span class="ui-muted">(${short(s.cut)})</span></td><td class="r">${s.miss}</td><td class="r">${short(s.over)}</td><td class="r">${short(s.pre)}</td></tr>`).join('')
		|| '<tr><td colspan="7" class="ui-muted">Nenhum golpe seu desde que a janela abriu.</td></tr>';
}
function draw() {
	if (!win.__active) return;
	try {
		drawTop();
		({ geral: drawGeral, skills: drawSkills, part: drawPart, alvos: drawAlvos, recv: drawRecv, hist: drawHist, srv: drawSrv }[pane] || drawGeral)();
	} catch (e) { console.error('[DpsWindow]', e); }
}
function showPane(p) {
	pane = p; prefs.tab = p; prefs.save();
	root().querySelectorAll('.dp-tabs > button').forEach(b => b.classList.toggle('on', b.dataset.p === p));
	root().querySelectorAll('.dp-pane').forEach(x => x.classList.toggle('on', x.dataset.p === p));
	draw();
}

// ---------------------------------------------------------------- teste, resultado, chat
function dummyHtml(d) {
	return d ? `<div><b>${esc(d.name)}</b>${d.slot != null ? ` · vaga ${d.slot + 1} do Campo de Treino` : ''}<span class="dp-note">${esc(d.desc || '')}</span></div>` : '';
}
function openDlg(cls) { root().querySelectorAll('.ui-dialog').forEach(d => { d.hidden = !d.classList.contains(cls); }); }
function openTest(dummy = null) {
	testDummy = dummy;
	const box = $('.dp-test-dummy');
	box.hidden = !dummy; box.innerHTML = dummyHtml(dummy);
	openDlg('dp-dlg-test');
}
function showResult(s) {
	lastResult = s;
	const prev = DpsMeter.history().find(h => h.id !== s.id && h.test === s.test);
	$('.dp-res-dur').textContent = s.test;
	const d = $('.dp-res-dummy'); d.hidden = !s.dummy; d.innerHTML = dummyHtml(s.dummy);
	$('.dp-res-dps').textContent = fmt(s.dmg / s.secs);
	$('.dp-res-dmg').textContent = short(s.dmg);
	$('.dp-res-hits').textContent = `${fmt(s.hits)} golpes`;
	const dl = prev ? (s.dmg / s.secs - prev.dmg / prev.secs) * 100 / (prev.dmg / prev.secs) : null;
	$('.dp-res-cmp').innerHTML = prev ? `<b class="${dl >= 0 ? 'ui-ok-tx' : 'ui-bad-tx'}">${dl >= 0 ? '+' : ''}${dl.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%</b> contra "${esc(prev.name)}"` : 'primeiro teste com essa duração';
	const f = DpsMeter.fight, me = f?.src.get('me');
	$('.dp-res-skills').innerHTML = skillBars(me);
	$('.dp-res-basic').innerHTML = basicMini(me, s.secs);
	const c = costRows(me), bad = c.rows.filter(r => r.bad);
	$('.dp-res-cost').innerHTML = !c.rows.length ? '' : bad.length
		? bad.map(r => `<div class="ui-note warn"><span><b>${esc(skillName(r.id))} não paga:</b> deu ${pct(r.share, 1)} do seu dano e gastou ${pct(r.spShare, 1)} do SP/AP. Cada ponto rendeu ${fmt(r.perSp)} de dano, menos da metade do ${esc(skillName(c.best.id))} (${fmt(c.best.perSp)}).</span></div>`).join('')
		: '<div class="ui-note ok"><span>Todas as skills pagam o SP/AP que gastam.</span></div>';
	const old = prev?.eq;
	$('.dp-res-eq').innerHTML = `<div class="dp-eq">${Object.entries(s.eq || {}).map(([k, v]) => `<b>${esc(k)}</b><span class="${old && old[k] !== v ? 'chg' : ''}">${esc(v)}</span>`).join('')}</div>`
		+ (old ? '<p class="dp-note">Em amarelo: o que mudou desde o último teste de mesma duração.</p>' : '');
	openDlg('dp-dlg-res');
}
function chatLines() {
	const f = DpsMeter.fight, s = lastResult && !$('.dp-dlg-res').hidden ? lastResult : null;
	const secs = s ? s.secs : fightSecs(), me = f?.src.get('me');
	const who = Session.Character?.name || 'Eu';
	const myDmg = s ? s.my : me?.dmg || 0, grp = s ? s.dmg : f?.dmg || 0;
	const top = topSkill(me);
	const lines = [`[DPS] ${who}: ${fmt(myDmg / Math.max(1, secs))} DPS em ${clock(secs)} (${short(myDmg)})${grp > myDmg ? ` · grupo ${fmt(grp / Math.max(1, secs))}` : ''} · maior ${short(f?.maxHit.amt || 0)}${top ? ` · top ${top.name} ${top.pct}%` : ''}`];
	if (chatLen === 'long' && me) {
		lines.push(`[DPS] skills: ${[...me.skills].filter(([, k]) => k.dmg > 0).sort((a, b) => b[1].dmg - a[1].dmg).slice(0, 4).map(([id, k]) => `${skillName(id)} ${pct(k.dmg, me.dmg)}`).join(' · ')}`);
		const b = basicStats(me, secs);
		if (b?.n) lines.push(`[DPS] básico: ${num1(b.rate)}/s · média ${fmt(b.avg)} · crít ${pct(b.critPct, 1)} · duplo ${pct(b.dblPct, 1)}`);
	}
	// 254 bytes por linha no chat (acento = 2 bytes): corta com folga
	const enc = new TextEncoder();
	return lines.map(l => { let x = l; while (enc.encode(x).length > 220) x = x.slice(0, -2); return x; });
}
function sendChat() {
	const pre = chatCh === 'party' ? '%' : chatCh === 'guild' ? '$' : '';
	for (const line of chatLines()) ChatBox.onRequestTalk?.('', pre + line, ChatBox.sendTo);
	openDlg('');
}

// ---------------------------------------------------------------- ciclo de vida
win.setTransport = fn => { ask = fn; if (pendingPower) { pendingPower = false; sendPower(); } };
win.serverEvent = function (text) {
	const t = String(text || '').trim();
	if (t === 'abrir') this.open();
	else if (t.startsWith('d ')) serverChunk(t.slice(2));
};
win.open = function () { keepOpen = true; if (!this.__active) this.append(); };
win.close = function () { keepOpen = false; this.remove(); };
win.toggle = function () { if (this.__active) this.close(); else this.open(); };
/** Campo de Treino (#604): abre o teste já apontando para o dummy da vaga. */
win.measure = async function (dummy) { await power(true); this.open(); openTest(dummy); };
/** Testar rotação do Campo de Treino (#606/#614): o servidor só soma com o Medidor ligado. */
win.power = power;
win.init = function () {
	const r = this.getRoot();
	this._host.style.left = '160px'; this._host.style.top = '80px';
	this.draggable('.dp-title');
	MobTooltip.delegate(r, '[data-tip-mob]', n => +n.dataset.tipMob);
	SkillTooltip.delegate(r, '[data-tip-skill]', n => +n.dataset.tipSkill);
	basicTip.delegate(r, '[data-tip-basic]', n => n.dataset.tipBasic);
	r.querySelector('.dp-close').addEventListener('click', () => this.close());
	r.querySelector('.dp-help').addEventListener('click', () => openDlg('dp-dlg-help'));
	r.querySelector('.dp-power').addEventListener('click', () => power(false));
	r.querySelector('.dp-on').addEventListener('click', () => power(true));
	r.querySelector('.dp-strip-btn').addEventListener('click', () => { prefs.strip = !prefs.strip; prefs.save(); syncStrip(); });
	r.querySelector('.dp-chart').addEventListener('mousemove', e => {
		const c = chartData; if (!c?.n) return;
		const box = e.currentTarget.getBoundingClientRect(), i = Math.max(0, Math.min(c.n - 1, Math.round((e.clientX - box.left) / box.width * (c.n - 1))));
		const tip = $('.dp-chart-tip'); tip.style.display = 'block';
		tip.style.left = `${Math.min(box.width - 170, e.clientX - box.left + 12)}px`; tip.style.top = '8px';
		tip.innerHTML = `<b>${clock(i)}</b> · você ${short(c.me[i])}/s${chartMode === 'all' ? ` · grupo ${short(c.all[i])}/s` : ''}`;
	});
	r.querySelector('.dp-chart').addEventListener('mouseleave', () => { $('.dp-chart-tip').style.display = 'none'; });
	r.addEventListener('click', e => {
		const t = e.target;
		const tab = t.closest('.dp-tabs > button'); if (tab) { showPane(tab.dataset.p); return; }
		const seg = t.closest('.ui-seg > button');
		if (seg) {
			seg.parentElement.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === seg));
			if (seg.dataset.m) chartMode = seg.dataset.m;
			if (seg.dataset.w) skWho = seg.dataset.w;
			if (seg.dataset.s) skScope = seg.dataset.s;
			if (seg.dataset.f) hFilter = seg.dataset.f;
			if (seg.dataset.l) { chatLen = seg.dataset.l; $('.dp-chatmsg').textContent = chatLines().join('\n'); }
			if (seg.dataset.c) chatCh = seg.dataset.c;
			if (seg.dataset.i) { prefs.idle = +seg.dataset.i; prefs.save(); serverSwitch(true); }
			draw(); return;
		}
		const who = t.closest('[data-who]');
		if (who) { skWho = who.dataset.who; showPane('skills'); return; }
		if (t.closest('.dp-x')) { t.closest('.ui-dialog').hidden = true; return; }
		if (t.closest('.dp-reset')) { DpsMeter.reset(); colorOf.clear(); serverReset(); draw(); return; }
		if (t.closest('.dp-test')) { openTest(null); return; }
		if (t.closest('.dp-chat')) { openDlg('dp-dlg-chat'); $('.dp-chatmsg').textContent = chatLines().join('\n'); return; }
		if (t.closest('.dp-send')) { sendChat(); return; }
		if (t.closest('.dp-gohist')) { openDlg(''); showPane('hist'); return; }
		if (t.closest('.dp-arm')) {
			DpsMeter.armTest({ dur: +$('.dp-testdur .on').dataset.d, solo: $('.dp-testsolo').checked, dummy: testDummy });
			serverReset();
			openDlg(''); draw();
		}
	});
	r.addEventListener('change', e => {
		const c = e.target.closest('[data-h]');
		if (c) {
			const id = +c.dataset.h;
			if (c.checked) { sel.add(id); while (sel.size > 2) sel.delete([...sel][0]); } else sel.delete(id);
			drawHist();
		}
		const n = e.target.closest('[data-n]');
		if (n) { DpsMeter.renameFight(+n.dataset.n, n.value); n.blur(); drawHist(); }
		if (e.target.matches('.dp-opt-party')) { prefs.party = e.target.checked; prefs.save(); }
	});
	r.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('[data-n]')) e.target.blur(); }, true);
	r.querySelector('.dp-opt-party').checked = prefs.party !== false;
	r.querySelectorAll('.dp-opt-idle button').forEach(b => b.classList.toggle('on', +b.dataset.i === prefs.idle));
	initResize();
	keyControl = mountHotkeyControl({ root: r, record: r.querySelector('.dp-key'), clear: r.querySelector('.dp-key-clear'), theme: 'dark', get: hotkey.key, set: hotkey.set });
	showPane(pane);
};
win.onAppend = function () {
	applySize(prefs.w || 0, prefs.h || 0);
	syncPower();
	if (!isOn()) return;
	serverSwitch(true);
	startLoop();
	draw();
};
win.onRemove = function () {
	if (isOn()) serverSwitch(false);
	keyControl?.cancel?.();
	if (!strip.__active) stopLoop();
};
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	const over = [...root().querySelectorAll('.ui-dialog')].find(n => !n.hidden);
	if (over) over.hidden = true;
	else this.close();
	return false;
};

function startLoop() { if (!loop) loop = setInterval(() => { draw(); if (strip.__active) drawStrip(); }, 500); }
function stopLoop() { clearInterval(loop); loop = 0; }
function syncStrip() {
	const want = prefs.strip && isOn();
	if (want && icon.__active && !strip.__active) strip.append();
	else if (!want && strip.__active) strip.remove();
}
strip.init = function () {
	this.draggable('.ds');
	const b = this.getRoot().querySelector('.ds-open');
	b.addEventListener('mousedown', e => e.stopImmediatePropagation());
	b.addEventListener('click', () => win.toggle());
};
strip.onAppend = function () { startLoop(); drawStrip(); };
strip.onRemove = function () { if (!win.__active) stopLoop(); };

DpsMeter.on(kind => {
	if (kind === 'testEnd') return;
	if (kind === 'fightEnd' && win.__active && pane === 'hist') drawHist();
});
DpsMeter.on((kind, s) => { if (kind === 'testEnd') { win.open(); showResult(s); } });

// ---------------------------------------------------------------- tooltip de ataque básico e seção no tooltip de skill (#602)
const basicTip = createTip('dpsbasic', { selector: '[data-tip-basic]', idOf: n => n.dataset.tipBasic });
basicTip.addSection({ id: 'head', order: 0, label: 'Ícone e nome', render(key) {
	const d = document.createElement('div');
	const ent = key === 'me' ? Session.Entity : EntityManager.get(+key);
	d.className = 'h';
	d.innerHTML = `<div class="sk-ico" style="flex:none;width:44px;height:44px;border-radius:6px;background:var(--ui-slot-bg);border:1px solid var(--ui-slot-line);display:flex;align-items:center;justify-content:center"><img style="width:32px;height:32px;image-rendering:pixelated" src="${basicIcon(ent?.weapon)}" alt=""></div>`
		+ `<div class="n"><b>Ataque básico</b><div class="l1">${esc(key === 'me' ? 'Você' : ent?.display?.name || '')}</div><div class="l2">Golpe comum da arma</div></div>`;
	return d;
} });
basicTip.addSection({ id: 'meter', order: 20, label: 'No Medidor de DPS', render(key) {
	const src = DpsMeter.fight?.src.get(key), st = basicStats(src, fightSecs());
	const s = section('No Medidor de DPS'), g = document.createElement('div');
	g.className = 'kv';
	g.innerHTML = st?.n ? `<b>Golpes por segundo</b><span>${num1(st.rate)}</span><b>Média por golpe</b><span>${fmt(st.avg)}</span><b>Crítico</b><span>${pct(st.critPct, 1)}</span>`
		+ `<b>Golpe duplo</b><span>${pct(st.dblPct, 1)}</span><b>Erros</b><span>${pct(st.missPct, 1)}</span><b>Fatia do dano</b><span>${pct(st.share, 1)}</span>` : '<span>Sem ataque básico nesta luta.</span>';
	s.append(g);
	return s;
} });
basicTip.addSection({ id: 'foot', order: 99, label: 'Linha de atalhos', render: () => footer('skill') });
SkillTooltip.addSection({ id: 'dps', order: 45, label: 'No Medidor de DPS', provider: 'Medidor de DPS', render(id) {
	const me = DpsMeter.fight?.src.get('me'), k = me?.skills.get(+id);
	if (!k?.n) return null;
	const c = costRows(me).rows.find(r => r.id === +id);
	const s = section('No Medidor de DPS'), g = document.createElement('div');
	g.className = 'kv';
	g.innerHTML = `<b>Dano nesta luta</b><span>${fmt(k.dmg)}</span><b>Fatia do seu dano</b><span>${pct(k.dmg, me.dmg)}</span><b>Golpes</b><span>${fmt(k.n)}</span>`
		+ `<b>Média</b><span>${fmt(k.dmg / k.n)}</span><b>DPS</b><span>${fmt(k.dmg / fightSecs())}</span>`
		+ (c ? `<b>Dano por SP</b><span>${fmt(c.perSp)}${c.bad ? ' · não paga' : ''}</span>` : '');
	s.append(g);
	return s;
} });

// ---------------------------------------------------------------- HUD e atalho
icon.init = function () {
	const b = this.getRoot().querySelector('button');
	b.addEventListener('mousedown', event => event.stopImmediatePropagation());
	b.addEventListener('click', () => win.toggle());
};
// Teleporte desmonta as janelas: ao voltar, reabre a janela (se estava aberta) e a faixa.
icon.onAppend = function () { if (keepOpen && !win.__active) win.append(); syncPower(); if (!isOn()) sendPower(); };

export const dpsIcon = UIManager.addComponent(icon);
export const dpsStrip = UIManager.addComponent(strip);
const hotkey = Hotkeys.register({
	id: 'dps.open', label: 'Abrir o Medidor de DPS', module: 'Medidor de DPS', group: 'caca', icon: dpsIcon,
	default: { code: 'KeyN', alt: true }, when: () => icon.__active, run: () => win.toggle(),
});
globalThis.__dpsWindow = win;
export default UIManager.addComponent(win);
