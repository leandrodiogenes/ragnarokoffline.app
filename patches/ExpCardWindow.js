/**
 * UI/Components/ExpCardWindow/ExpCardWindow.js — Esc → "Cartões de EXP" (épico 47, #650, #653).
 *
 * Mostra e muda (GM 99), para cada nível de cartão, a chance de drop e quantos abates o cartão vale, com o
 * que cada um dá no rate atual, o bônus médio de exp na faixa ((chance ÷ 2) × abates: metade dos cartões é
 * base, metade de classe) e quantos cartões de base caem, em média, até sair da faixa. Os valores ficam no
 * midgard_config (módulo expcard, chaves chance_N e kills_N) e valem na hora.
 * Servidor: NPC expcard_ctrl (patches/expcard/server/npc/expcard.txt), ponte @expcardui:
 *   get                                -> ok|{"brate","jrate","gm","lv","b","j","tot","ch","k","dch","dk"}
 *   set <N>:<chance>:<abates> [...]    -> igual (só GM 99); chance em 0,001% (200 = 0,2%)
 * Instalado por scripts/mochila/expcard.py. Doc: ro-source/docs/midgard/GUIA.md ("Cartões de EXP").
 */
import GUIComponent from 'UI/GUIComponent.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import UIManager from 'UI/UIManager.js';

const CMD = 'expcardui';
const WIDTH = 900;
const CSS = `
:host{width:${WIDTH}px;max-width:calc(100vw - 20px);--ui-mod:#c9a227}
#ExpCardWindow{display:flex;flex-direction:column;position:relative;max-height:calc(100vh - 40px)}
.ec-title{touch-action:none}
.ui-win-body{display:flex;flex-direction:column;gap:var(--ui-gap);padding:var(--ui-pad);overflow:auto;min-height:0}
.ec-help{margin:0;color:var(--ui-tx-2);line-height:1.45}
.ec-help b{color:var(--ui-tx-1)}
.ec-note{margin:0}
.ec-sub{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 1px);font-weight:400}
.ec-tab{max-height:460px;overflow:auto}
.ec-tab td{white-space:nowrap;vertical-align:middle}
.ec-tab .lvl,.ec-tab .dim{color:var(--ui-tx-3)}
.ec-tab .ui-input{width:74px;text-align:right;padding-top:2px;padding-bottom:2px}
.ec-tab tr.dirty td:first-child{box-shadow:inset 3px 0 0 var(--ui-mod)}
.ec-tab tr.bad .ui-input{border-color:var(--ui-bad)}
.ec-tab .bonus{font-weight:600}
.ec-msg{color:var(--ui-tx-3)}
.ec-msg.bad{color:var(--ui-bad)}
.ec-msg.ok{color:var(--ui-ok)}
`;

const win = new GUIComponent('ExpCardWindow', CSS);
win.render = () => `<div id="ExpCardWindow" class="ui-win">
<div class="ec-title ui-win-title"><span class="ui-title-text">Cartões de EXP</span>
	<button class="ec-close ui-titlebtn ui-x" title="Fechar (Esc)">×</button></div>
<div class="ui-win-body">
	<div class="ui-card"><h3 class="ui-sec">Como balancear</h3>
		<p class="ec-help">Cada nível de cartão tem a sua <b>chance por abate</b> e quantos <b>abates</b> o cartão vale.
		O <b>bônus médio</b> é quanto de exp a mais, em média, os cartões dão na faixa (metade cai como base, metade como classe).
		Chance alta com poucos abates: cai sempre e vale pouco. Chance baixa com muitos abates: raro e grande. O bônus é o mesmo.</p>
		<div class="ui-note ec-note" hidden>Só GM muda estes números. Você vê os valores atuais.</div>
	</div>
	<div class="ui-card"><h3 class="ui-sec">Por nível de cartão<span class="grow"></span><span class="ec-sub ec-rate"></span></h3>
		<div class="ui-panel ec-tab"><table class="ui-table"><thead><tr><th>Cartão</th><th>Monstros</th>
			<th class="r">Chance %</th><th class="r">1 a cada</th><th class="r">Abates</th>
			<th class="r">EXP base</th><th class="r">EXP de classe</th><th class="r" title="(chance ÷ 2) × abates: exp extra média na faixa">Bônus médio</th>
			<th class="r" title="Cartões de base que caem, em média, até atravessar a faixa">Cartões na faixa</th></tr></thead><tbody></tbody></table></div>
	</div>
</div>
<div class="ui-win-foot"><span class="ec-msg">&nbsp;</span><span class="grow"></span>
	<button class="ui-btn ghost ec-def" title="Preenche com os valores padrão (+10% em todas as faixas); grava só ao salvar">Padrões</button>
	<button class="ui-btn ghost ec-undo" title="Volta aos valores gravados">Desfazer</button><button class="ui-btn pri ec-save">Salvar</button></div>
</div>`;
win.needFocus = true;

let ask = null;
let cfg = null;      // última resposta do servidor, com as listas já em números
let busy = false;

const $ = sel => win.getRoot()?.querySelector(sel);
const num = n => Math.floor(n).toLocaleString('pt-BR');
const nums = text => String(text || '').split(',').map(Number);
const rate = r => `${(r / 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}x`;
const pct = (v, d = 3) => v.toLocaleString('pt-BR', { maximumFractionDigits: d });
const rows = () => [...(win.getRoot()?.querySelectorAll('.ec-tab tbody tr') || [])];

function msg(text, kind = '') {
	const el = $('.ec-msg');
	if (!el) return;
	el.textContent = text || ' ';
	el.className = `ec-msg ${kind}`;
	UiTheme.winResult(win, text, kind);   // resultado de ação também no alto da janela (#782, UI-PADROES: "Aviso de resultado na janela")
}

/** Valores de uma linha (chance em 0,001%, abates); null se inválido. */
function rowValues(tr) {
	const p = Number(String(tr.querySelector('.ec-c').value).replace(',', '.'));
	const k = Number(String(tr.querySelector('.ec-k').value).replace(/\./g, ''));
	if (!Number.isFinite(p) || p < 0 || p > 100) return null;
	if (!Number.isInteger(k) || k < 1 || k > 100000) return null;
	return { chance: Math.round(p * 1000), kills: k };
}

/** Recalcula as colunas de uma linha pelos campos (prévia antes de salvar). */
function drawRow(tr) {
	const i = Number(tr.dataset.i);
	const v = rowValues(tr);
	tr.classList.toggle('bad', !v);
	const f = v || { chance: cfg.ch[i], kills: cfg.k[i] };
	const cell = name => tr.querySelector(`.${name}`);
	cell('every').textContent = f.chance > 0 ? `${num(100000 / f.chance)} abates` : 'desligado';
	cell('eb').textContent = num(f.kills * cfg.b[i] * cfg.brate / 100);
	cell('ej').textContent = num(f.kills * cfg.j[i] * cfg.jrate / 100);
	const bonus = f.chance / 100000 / 2 * f.kills * 100;
	cell('bonus').textContent = f.chance > 0 ? `+${pct(bonus, 1)}%` : '—';
	const perKill = cfg.b[i] * cfg.brate / 100;
	const cards = perKill > 0 ? cfg.tot[i] / perKill * f.chance / 100000 / 2 : 0;
	cell('cards').textContent = f.chance > 0 ? (cards >= 100 ? num(cards) : pct(cards, 1)) : '—';
	tr.classList.toggle('dirty', !!v && (v.chance !== cfg.ch[i] || v.kills !== cfg.k[i]));
}

function changes() {
	const out = [];
	for (const tr of rows()) {
		const v = rowValues(tr);
		if (!v) return null;
		const i = Number(tr.dataset.i);
		if (v.chance !== cfg.ch[i] || v.kills !== cfg.k[i]) out.push(`${i + 1}:${v.chance}:${v.kills}`);
	}
	return out;
}

function buttons() {
	const list = cfg ? changes() : null;
	const dirty = rows().some(tr => tr.classList.contains('dirty') || tr.classList.contains('bad'));
	$('.ec-save').disabled = !cfg?.gm || busy || !list || !list.length;
	$('.ec-undo').disabled = busy || !dirty;
	$('.ec-def').disabled = busy || !cfg?.gm;
}

/** Monta a tabela com os valores dados (por padrão, os gravados). */
function fill(ch = cfg.ch, k = cfg.k) {
	const off = cfg.gm ? '' : ' disabled';
	$('.ec-tab tbody').innerHTML = cfg.lv.map((low, i) => {
		const high = i + 1 < cfg.lv.length ? `${low}–${cfg.lv[i + 1] - 1}` : `${low}+`;
		return `<tr data-i="${i}"><td>Nv ${i + 1}</td><td class="lvl">${high}</td>`
			+ `<td class="r"><input class="ui-input ec-c" inputmode="decimal" value="${pct(ch[i] / 1000)}"${off}></td>`
			+ `<td class="r dim every"></td>`
			+ `<td class="r"><input class="ui-input ec-k" inputmode="numeric" value="${k[i]}"${off}></td>`
			+ `<td class="r eb"></td><td class="r ej"></td><td class="r bonus"></td><td class="r dim cards"></td></tr>`;
	}).join('');
	rows().forEach(drawRow);
	$('.ec-rate').textContent = `rate base ${rate(cfg.brate)} · classe ${rate(cfg.jrate)}`;
	$('.ec-note').hidden = !!cfg.gm;
	buttons();
}

async function call(line) {
	if (!ask) throw new Error('Servidor indisponível.');
	const text = await ask(CMD, line, 8000);
	const bar = text.indexOf('|');
	const head = bar < 0 ? text : text.slice(0, bar), body = bar < 0 ? '' : text.slice(bar + 1);
	if (head !== 'ok') throw new Error(body || 'Resposta inesperada do servidor.');
	const r = JSON.parse(body);
	for (const key of ['lv', 'b', 'j', 'tot', 'ch', 'k', 'dch', 'dk']) r[key] = nums(r[key]);
	return r;
}

async function load() {
	msg('Carregando…');
	try {
		cfg = await call('get');
		fill();
		msg('');
	} catch (e) {
		msg(e.message || String(e), 'bad');
	}
}

async function save() {
	const list = changes();
	if (!list?.length || !cfg?.gm || busy) return;
	busy = true;
	buttons();
	msg('Gravando…');
	try {
		// Pelo chat (teto de 254 bytes) no máximo 8 níveis por pedido; pela ponte por pacote (#776), todos juntos.
		const step = (globalThis.__ponte?.limit?.(CMD) ?? 0) > 4000 ? 200 : 8;
		for (let i = 0; i < list.length; i += step) cfg = await call(`set ${list.slice(i, i + step).join(' ')}`);
		busy = false;
		fill();
		msg(`Gravado (${list.length} ${list.length === 1 ? 'nível' : 'níveis'}). Já vale para os próximos abates e cartões.`, 'ok');
	} catch (e) {
		busy = false;
		buttons();
		msg(e.message || String(e), 'bad');
	}
}

win.setTransport = fn => { ask = fn; };
win.open = function () {
	if (!this.__active) this.append();
	else this.focus?.();
	load();
};
win.close = function () { this.remove(); };
win.toggle = function () { if (this.__active) this.close(); else this.open(); };
win.init = function () {
	this._host.style.left = `${Math.max(0, (window.innerWidth - WIDTH) / 2)}px`;
	this._host.style.top = '70px';
	this.draggable('.ec-title');
	const root = this.getRoot();
	$('.ec-close').addEventListener('click', () => this.close());
	$('.ec-save').addEventListener('click', save);
	$('.ec-undo').addEventListener('click', () => { if (cfg) { fill(); msg(''); } });
	$('.ec-def').addEventListener('click', () => {
		if (!cfg) return;
		fill(cfg.dch, cfg.dk);
		msg('Valores padrão na tabela. Salve para valer.', 'warn');
	});
	root.addEventListener('input', e => {
		const tr = e.target.closest('.ec-tab tbody tr');
		if (!tr || !cfg) return;
		drawRow(tr);
		buttons();
		msg(rows().some(r => r.classList.contains('bad')) ? 'Chance de 0 a 100% e de 1 a 100.000 abates.' : '', 'bad');
	});
	root.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input')) save(); });
};
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	this.close();
	return false;
};

export default UIManager.addComponent(win);
