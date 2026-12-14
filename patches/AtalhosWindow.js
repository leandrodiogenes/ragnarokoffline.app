/**
 * UI/Components/AtalhosWindow/AtalhosWindow.js — tela única de atalhos de teclado (épico 40, #575/#576).
 *
 * Lista tudo o que está no HotkeyHub: as janelas e ações do client e os atalhos do jogo (janelas, barra de habilidades,
 * macros). Gravar, deixar sem tecla, voltar ao padrão, conflitos e mapa do teclado. Prévia aprovada: docs/atalhos/preview.html.
 * Abre por Esc → Teclas de atalho (no lugar da janela nativa, que fica só para o controle/gamepad) e por atalho próprio.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import NotifyCenter from 'UI/Components/NotifyCenter/NotifyCenter.js';
import { mountHotkeyControl, normalizeHotkey, sameHotkey } from 'Plugins/Ragnarok/HotkeyControl.mjs';

const DEF = { w: 1000, h: 700 }, MIN = { w: 640, h: 440 };
const prefs = Preferences.get('AtalhosWindow', { x: -1, y: -1, w: DEF.w, h: DEF.h, tab: 'all', kb: false, layer: '', warned: '' }, 1.0);

const GROUPS = [
	['midgard', 'Midgard', 'client'], ['caca', 'Caça e bot', 'client'], ['itens', 'Itens e Kafra', 'client'],
	['interface', 'Interface', 'client'], ['personagem', 'Personagem', 'client'],
	['janelas', 'Janelas do jogo', 'jogo'], ['barra', 'Barra de habilidades', 'jogo'], ['macros', 'Macros e bandeiras', 'jogo'],
	['client', 'Client', 'jogo'],
];
const KNOWN = new Set(GROUPS.map(g => g[0]));
const SUB = {
	janelas: 'atalho do jogo', barra: 'atalho do jogo · as linhas 2 a 4 só valem no modo batalha',
	macros: 'atalho do jogo · o texto das macros fica em Atalhos e macros (Alt+M)',
	client: 'ações do próprio client (vale também fora do mapa)',
};
const ROWS = [
	['Backquote', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0', 'Minus', 'Equal'],
	['Tab:w15', 'KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY', 'KeyU', 'KeyI', 'KeyO', 'KeyP', 'BracketLeft', 'BracketRight'],
	['CapsLock:w15', 'KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon', 'Quote', 'Backslash'],
	['ShiftLeft:w2', 'IntlBackslash', 'KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB', 'KeyN', 'KeyM', 'Comma', 'Period', 'Slash', 'IntlRo'],
	['Space:w6', 'Insert', 'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12'],
];
const FIXED = { Tab: 'Tab', CapsLock: 'Caps', ShiftLeft: 'Shift', Space: 'Espaço', Insert: 'Ins' };

const CSS = `
:host{--ui-mod:#4fb3a9}
#Atalhos{display:flex;flex-direction:column;position:relative;box-sizing:border-box;max-width:calc(100vw - 8px);max-height:calc(100vh - 8px)}
#Atalhos *{box-sizing:border-box}
.ak-title{touch-action:none}
.ak-body{flex:1;min-height:0;display:grid;grid-template-columns:190px minmax(0,1fr);gap:var(--ui-gap);padding:var(--ui-pad)}
.ak-side{display:flex;flex-direction:column;gap:8px;min-height:0;overflow:auto}
.ak-side .ui-tabs.vert{border-right:0;padding:0}
.ak-side .ui-tabs.vert > button{display:flex;gap:6px;width:100%}
.ak-side .ui-tabs.vert > button .n{margin-left:auto;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px)}
.ak-side .ui-tabs.vert > button .ui-badge{margin-left:auto}.ak-side .sep{margin:6px 0 0 8px;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px);text-transform:uppercase;letter-spacing:.05em}
.ak-side .ui-note{display:block;margin-top:auto;font-size:calc(var(--ui-fs) - 2px)}
.ak-side .ui-note .ui-btn{margin-top:6px}
.ak-main{display:flex;flex-direction:column;gap:8px;min-height:0;min-width:0;container-type:inline-size}
.ak-tools{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.ak-tools > .ui-search{flex:1;min-width:200px}
.ak-list{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden}
.lr{display:grid;grid-template-columns:minmax(0,1.3fr) 128px 86px minmax(0,1fr) 58px;gap:0 10px;align-items:center;padding:5px 10px;border-bottom:1px solid var(--ui-line)}
.lr[data-id]:hover{background:var(--ui-tile-h)}
.lr.head{position:sticky;top:0;z-index:1;background:var(--ui-bg);border-bottom:1px solid var(--ui-line-2);color:var(--ui-tx-2);font-weight:600;font-size:calc(var(--ui-fs) - 1px);padding-top:7px;padding-bottom:7px}
.lr.grp{display:block;background:var(--ui-tile);color:var(--ui-tx-2);font-weight:600;font-size:calc(var(--ui-fs) - 1px)}
.lr.grp small{font-weight:400;color:var(--ui-tx-3);margin-left:8px}
.act{min-width:0}
.act b{display:block;font-weight:600;color:var(--ui-tx);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.act small{display:block;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.key button.hk-record{width:100%;justify-content:center;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.key button.hk-record.none{color:var(--ui-tx-3);font-family:var(--ui-font)}
.key button.hk-record.chg{border-color:var(--ui-ac-line)}
.def{min-width:0;overflow:hidden}
.tags{display:flex;gap:4px;flex-wrap:wrap;min-width:0}
/* o ui-tag do kit tem altura fixa: aviso que quebra linha cresce com o texto */
.tags .ui-tag{max-width:100%;height:auto;min-height:20px;padding-top:2px;padding-bottom:2px;line-height:1.25;white-space:normal;cursor:default}
.acts{display:flex;gap:2px;justify-content:flex-end}
.acts .ui-iconbtn{width:26px;height:26px}
.acts .ui-iconbtn[disabled]{opacity:.3;cursor:default}
.acts .hk-clear{display:none}
.ak-empty{padding:30px;text-align:center}
@container (max-width: 640px){
	.lr{grid-template-columns:minmax(0,1fr) 120px 58px;grid-template-areas:"a k x" "t t t"}
	.lr > .act{grid-area:a}.lr > .key{grid-area:k}.lr > .acts{grid-area:x}.lr > .tags{grid-area:t}.lr > .def{display:none}
	.lr > .tags:empty{display:none}
	.lr.head > :nth-child(3), .lr.head > :nth-child(4){display:none}
}
.rz{position:absolute;z-index:5}
.rz.e{top:0;right:-3px;width:7px;height:100%;cursor:ew-resize}
.rz.s{left:0;bottom:-3px;height:7px;width:100%;cursor:ns-resize}
.rz.se{right:-3px;bottom:-3px;width:14px;height:14px;cursor:nwse-resize}
.rz.se::after{content:"";position:absolute;right:5px;bottom:5px;width:7px;height:7px;border-right:2px solid var(--ui-line-2);border-bottom:2px solid var(--ui-line-2)}
.kb{border:1px solid var(--ui-line);border-radius:var(--ui-r-md);background:var(--ui-panel);padding:8px 10px;display:flex;flex-direction:column;gap:6px;overflow:hidden}
.kb[hidden]{display:none}
.kb-head{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.kb-head .grow{flex:1}
.kb-leg{display:flex;gap:10px;flex-wrap:wrap;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px)}
.kb-leg i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:4px;vertical-align:-1px;border:1px solid var(--ui-line-2)}
.kb-rows{display:flex;flex-direction:column;gap:3px}
.kb-row{display:flex;gap:3px;flex-wrap:wrap}
.k{flex:none;width:32px;height:26px;border-radius:5px;border:1px solid var(--ui-line-2);background:var(--ui-tile);color:var(--ui-tx-2);
	display:grid;place-items:center;font:600 calc(var(--ui-fs) - 3px) var(--ui-font);cursor:pointer}
.k.w15{width:50px}.k.w2{width:66px}.k.w6{width:200px}
.k.ours, .kb-leg i.ours{background:var(--ui-ac-soft);border-color:var(--ui-ac);color:var(--ui-tx)}
.k.nat, .kb-leg i.nat{background:color-mix(in srgb,var(--ui-info) 22%,var(--ui-tile));border-color:color-mix(in srgb,var(--ui-info) 60%,transparent)}
.k.bar, .kb-leg i.bar{background:color-mix(in srgb,var(--ui-warn) 16%,var(--ui-tile));border-style:dashed}
.k.clash, .kb-leg i.clash{background:color-mix(in srgb,var(--ui-bad) 30%,var(--ui-tile));border-color:var(--ui-bad);color:var(--ui-tx)}
.k.sel{outline:2px solid var(--ui-ac);outline-offset:1px}
.kb-tip{min-height:1.4em;color:var(--ui-tx-2);font-size:calc(var(--ui-fs) - 1px)}
.ui-dialog[hidden]{display:none}
.ui-dialog > .box{width:min(440px,92%)}
.ui-dialog .who{padding:0 14px 10px;display:flex;flex-direction:column;gap:4px}
`;

const win = new GUIComponent('AtalhosWindow', CSS);
win.render = () => `<div id="Atalhos" class="ui-win">
<div class="ak-title ui-win-title"><span class="ui-title-text">Atalhos de teclado</span>
	<button class="ui-titlebtn ak-help" title="Como funciona">?</button>
	<button class="ui-titlebtn ui-x ak-close" title="Fechar (Esc)">×</button></div>
<div class="ui-win-body ak-body">
	<div class="ak-side">
		<div class="ui-tabs vert ak-tabs"></div>
		<div class="ui-note">O <b>controle (gamepad)</b> continua na janela do jogo.<br><button class="ui-btn sm ak-pad">Configurar o controle</button></div>
	</div>
	<div class="ak-main">
		<div class="ak-tools">
			<input class="ak-q" data-ui-search placeholder="Buscar ação ou tecla (ex.: alt+j)" autocomplete="off" spellcheck="false">
			<button class="ui-chip" data-f="clash">Só conflitos</button>
			<button class="ui-chip" data-f="none">Sem tecla</button>
			<button class="ui-chip" data-f="chg">Mudados</button>
			<button class="ui-btn sm ak-kb-btn">Ver teclado</button>
		</div>
		<div class="kb" hidden>
			<div class="kb-head"><div class="ui-seg ak-layer"><button data-l="">Sem modificador</button><button data-l="alt">Alt</button><button data-l="ctrl">Ctrl</button><button data-l="shift">Shift</button></div>
				<span class="grow"></span>
				<div class="kb-leg"><span><i></i>livre</span><span><i class="ours"></i>do client</span><span><i class="nat"></i>do jogo</span><span><i class="bar"></i>só no modo batalha</span><span><i class="clash"></i>repetida</span></div></div>
			<div class="kb-rows"></div>
			<div class="kb-tip">Passe o mouse numa tecla para ver quem a usa; clique para filtrar a lista por ela.</div>
		</div>
		<div class="ui-panel ak-list"></div>
	</div>
</div>
<div class="ui-win-foot"><span class="ui-muted ak-sum"></span><span class="grow"></span>
	<button class="ui-btn ghost ak-reset-all">Restaurar todos os padrões</button>
	<button class="ui-btn pri ak-close2">Fechar</button></div>
<div class="rz e" data-rz="e"></div><div class="rz s" data-rz="s"></div><div class="rz se" data-rz="se" title="Arraste para redimensionar · clique duplo volta ao tamanho padrão"></div>
<div class="ui-dialog ak-dlg" hidden><div class="box"><h3></h3><p></p><div class="who"></div><div class="acts"></div></div></div>
</div>`;
win.needFocus = true;

const $ = sel => win.getRoot().querySelector(sel);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const labelOf = h => { const l = h.entry.label; try { return typeof l === 'function' ? l() : l; } catch { return h.id; } };
const groupOf = h => (KNOWN.has(h.entry.group) ? h.entry.group : 'interface');
const hiddenOf = h => { try { return typeof h.entry.hidden === 'function' ? !!h.entry.hidden() : !!h.entry.hidden; } catch { return false; } };
const moduleOf = h => (h.entry.native ? `Jogo · ${h.entry.sc}` : h.entry.module || '');
const shortOf = h => (h.entry.native ? labelOf(h) : (h.entry.module || labelOf(h)).replace(/ ·.*/, ''));
const keyName = value => Hotkeys.label(value);

let tab = KNOWN.has(prefs.tab) || prefs.tab === 'clash' ? prefs.tab : 'all';
let query = '', keyFilter = null, layer = ['alt', 'ctrl', 'shift'].includes(prefs.layer) ? prefs.layer : '';
const filters = { clash: false, none: false, chg: false };
let controls = [], dialogDone = null, armedReset = 0;

/** Tudo o que aparece: os registros do hub menos os escondidos (vaga de preset vazia). */
const visibleList = () => Hotkeys.list().filter(h => !hiddenOf(h));

/** Por registro: os outros na mesma tecla, e se a disputa é só no modo batalha. */
function clashMap() {
	const map = new Map();
	for (const c of Hotkeys.conflicts()) {
		for (const e of c.entries) {
			const others = c.entries.filter(o => o.id !== e.id && Hotkeys.scopesOverlap(o.scope, e.scope));
			if (!others.length) continue;
			const list = map.get(e.id) || [];
			for (const o of others) list.push({ h: Hotkeys.get(o.id), soft: Hotkeys.battleOnly(o.id) || Hotkeys.battleOnly(e.id) });
			map.set(e.id, list);
		}
	}
	return map;
}

function matches(h, clashes) {
	const key = h.key();
	if (tab === 'clash' && !clashes.has(h.id)) return false;
	if (tab !== 'all' && tab !== 'clash' && groupOf(h) !== tab) return false;
	if (filters.clash && !clashes.has(h.id)) return false;
	if (filters.none && key) return false;
	if (filters.chg && h.isDefault()) return false;
	if (keyFilter && !sameHotkey(key, keyFilter)) return false;
	if (!query) return true;
	const q = query.toLowerCase();
	if (`${labelOf(h)} ${moduleOf(h)}`.toLowerCase().includes(q)) return true;
	const typed = q.replace(/\s+/g, ''), name = keyName(key).toLowerCase();
	return typed.includes('+') ? name === typed || name.startsWith(typed) : name === typed;
}

function drawTabs(all, clashes) {
	const count = g => all.filter(h => groupOf(h) === g).length;
	const btn = (g, l, extra) => `<button data-tab="${g}" class="${tab === g ? 'on' : ''}">${l}${extra}</button>`;
	const n = v => `<span class="n">${v}</span>`;
	let h = btn('all', 'Todos', n(all.length)) + btn('clash', 'Conflitos', clashes.size ? `<span class="ui-badge bad">${clashes.size}</span>` : n(0));
	h += '<div class="sep">Do client</div>' + GROUPS.filter(g => g[2] === 'client').map(([g, l]) => btn(g, l, n(count(g)))).join('');
	h += '<div class="sep">Do jogo</div>' + GROUPS.filter(g => g[2] === 'jogo').map(([g, l]) => btn(g, l, n(count(g)))).join('');
	$('.ak-tabs').innerHTML = h;
}

function rowHtml(h, clashes) {
	const tags = (clashes.get(h.id) || []).map(({ h: o, soft }) => {
		const where = [o.entry.native && !h.entry.native && 'jogo', soft && 'modo batalha'].filter(Boolean).join(', ');
		return `<span class="ui-tag ${soft ? 'warn' : 'bad'}">Também: ${esc(shortOf(o))}${where ? ` (${where})` : ''}</span>`;
	}).join('');
	const def = h.entry.default ? `<span class="ui-kbd">${esc(keyName(h.entry.default))}</span>` : '<span class="ui-dim">—</span>';
	const changed = !h.isDefault();
	return `<div class="lr" data-id="${esc(h.id)}"><div class="act"><b title="${esc(labelOf(h))}">${esc(labelOf(h))}</b><small>${esc(moduleOf(h))}</small></div>`
		+ `<div class="key"><button class="ui-btn sm${changed ? ' chg' : ''}" title="${changed ? 'Mudado por você' : 'Padrão'} · clique e aperte a tecla"></button></div>`
		+ `<div class="def">${def}</div><div class="tags">${tags}</div>`
		+ `<div class="acts"><button class="hk-clear"></button><button class="ui-iconbtn" data-clear title="Deixar sem tecla"${h.key() ? '' : ' disabled'}>×</button>`
		+ `<button class="ui-iconbtn" data-reset title="Voltar ao padrão (${esc(keyName(h.entry.default) || 'sem tecla')})"${changed ? '' : ' disabled'}>↺</button></div></div>`;
}

function draw() {
	if (!win.__active) return;
	controls.forEach(c => c.cancel());
	controls = [];
	const all = visibleList(), clashes = clashMap();
	drawTabs(all, clashes);
	const list = all.filter(h => matches(h, clashes));
	let html = '<div class="lr head"><span>Ação</span><span>Tecla</span><span>Padrão</span><span>Aviso</span><span></span></div>';
	const groups = tab === 'all' || tab === 'clash' ? GROUPS : GROUPS.filter(([g]) => g === tab);
	let any = false;
	for (const [g, l, who] of groups) {
		const part = list.filter(h => groupOf(h) === g);
		if (!part.length) continue;
		any = true;
		html += `<div class="lr grp">${l}<small>${who === 'jogo' ? SUB[g] : 'janelas e ações do client'}</small></div>` + part.map(h => rowHtml(h, clashes)).join('');
	}
	if (!any) html += `<div class="ui-empty ak-empty">Nada encontrado${keyFilter ? ` com ${esc(keyName(keyFilter))}` : ''}.</div>`;
	const box = $('.ak-list'), top = box.scrollTop;
	box.innerHTML = html;
	box.scrollTop = top;
	// Gravar: o HotkeyControl compartilhado (Esc cancela); antes de salvar, a pergunta de tecla repetida.
	for (const row of box.querySelectorAll('.lr[data-id]')) {
		const h = Hotkeys.get(row.dataset.id);
		if (!h) continue;
		const record = row.querySelector('.key button'), clear = row.querySelector('.hk-clear');
		const control = mountHotkeyControl({ root: win.getRoot(), record, clear, emptyLabel: 'sem tecla', get: () => h.key(), set: value => choose(h, value) });
		const paint = control.refresh;
		control.refresh = () => { paint(); if (!record.classList.contains('rec')) { record.textContent = keyName(h.key()) || 'sem tecla'; record.classList.toggle('none', !h.key()); } };
		control.refresh();
		controls.push(control);
	}
	const visible = all.filter(h => h.key()).length;
	$('.ak-sum').textContent = `${visible} de ${all.length} com tecla · ${all.filter(h => !h.isDefault()).length} mudados · `
		+ `${clashes.size ? `${clashes.size} em conflito` : 'nenhum conflito'}${keyFilter ? ` · filtrando ${keyName(keyFilter)}` : ''}`;
	drawKeyboard(all);
}

// ---------------------------------------------------------------- mapa do teclado
const layerKey = code => ({ code, alt: layer === 'alt', ctrl: layer === 'ctrl', shift: layer === 'shift' });
function drawKeyboard(all = visibleList()) {
	const kb = $('.kb');
	kb.hidden = !prefs.kb;
	$('.ak-kb-btn').classList.toggle('on', !!prefs.kb);
	for (const b of win.getRoot().querySelectorAll('.ak-layer button')) b.classList.toggle('on', b.dataset.l === layer);
	if (!prefs.kb) return;
	$('.kb-rows').innerHTML = ROWS.map(row => `<div class="kb-row">${row.map(spec => {
		const [code, w] = spec.split(':');
		const key = layerKey(code), users = FIXED[code] && !['Space', 'Insert'].includes(code) ? [] : all.filter(h => sameHotkey(h.key(), key));
		const hard = users.filter(h => !Hotkeys.battleOnly(h.id, key)), battle = users.some(h => Hotkeys.battleOnly(h.id, key));
		const cls = hard.length > 1 || (battle && hard.some(h => !h.entry.native)) ? 'clash' : hard.some(h => !h.entry.native) ? 'ours' : hard.length ? 'nat' : battle ? 'bar' : '';
		const text = FIXED[code] || keyName({ code, alt: false, ctrl: false, shift: false });
		return `<span class="k ${w || ''} ${cls}${keyFilter && sameHotkey(keyFilter, key) ? ' sel' : ''}" data-k="${code}">${esc(text)}</span>`;
	}).join('')}</div>`).join('');
}

// ---------------------------------------------------------------- diálogo e gravação
function dialog(title, text, people, buttons) {
	const d = $('.ak-dlg');
	d.querySelector('h3').textContent = title;
	d.querySelector('p').textContent = text;
	d.querySelector('.who').innerHTML = people.map(o => `<span><span class="ui-kbd">${esc(keyName(o.key()))}</span> ${esc(labelOf(o))} <span class="ui-muted">· ${esc(moduleOf(o))}</span></span>`).join('');
	d.querySelector('.acts').innerHTML = buttons.map(([t, c], i) => `<button class="ui-btn ${c || ''}" data-b="${i}">${esc(t)}</button>`).join('');
	d.hidden = false;
	return new Promise(done => { dialogDone = i => { d.hidden = true; dialogDone = null; done(i); }; });
}

/** Grava a tecla escolhida; se já é de outro, pergunta antes (Trocar deixa o outro sem tecla). */
async function choose(h, value) {
	const key = normalizeHotkey(value);
	const others = key ? Hotkeys.usedBy(key, { except: h.id, scope: h.entry.scope }).map(e => Hotkeys.get(e.id)) : [];
	if (others.length) {
		const soft = Hotkeys.battleOnly(h.id, key) || others.every(o => Hotkeys.battleOnly(o.id, key));
		const name = keyName(key);
		const b = soft
			? await dialog(`${name} já tem dono`, 'Um dos dois é atalho do jogo sem Ctrl/Alt/Shift, que só vale no modo batalha. Fora dele não há disputa.',
				others, [['Cancelar', 'ghost'], ['Tirar a tecla do outro', ''], ['Usar as duas', 'pri']])
			: await dialog(`${name} já tem dono`, 'Esta tecla já é usada por outra ação. Trocar deixa a outra sem tecla (você grava outra para ela quando quiser).',
				others, [['Cancelar', 'ghost'], ['Trocar', 'pri']]);
		if (b === 0 || b === undefined) { draw(); return; }
		if (!soft || b === 1) others.forEach(o => o.set(null));
	}
	h.set(key);
	draw();
}

// ---------------------------------------------------------------- controle (gamepad): a janela nativa, só na aba dele
function openGamepad() {
	const native = UIManager.getComponent('ShortCutOption');
	if (!native) return;
	if (!native.__active) native.append();
	const r = native.getRoot?.();
	r?.querySelector('button[data-index="t_gamepad"]')?.click();
	r?.querySelectorAll('.tabs button').forEach(b => { b.style.display = b.dataset.index === 't_gamepad' ? '' : 'none'; });
	native.focus?.();
}

// ---------------------------------------------------------------- janela
function applySize() {
	const box = $('#Atalhos');
	box.style.width = `${Math.max(MIN.w, prefs.w || DEF.w)}px`;
	box.style.height = `${Math.max(MIN.h, prefs.h || DEF.h)}px`;
}

win.open = function () { if (!this.__active) this.append(); else this.focus?.(); };
win.close = function () { this.remove(); };
win.toggle = function () { if (this.__active) this.close(); else this.open(); };
win.init = function () {
	const r = this.getRoot();
	this.draggable('.ak-title');
	applySize();
	r.querySelector('.ak-close').addEventListener('click', () => this.close());
	r.querySelector('.ak-close2').addEventListener('click', () => this.close());
	r.querySelector('.ak-pad').addEventListener('click', openGamepad);
	r.querySelector('.ak-q').addEventListener('input', e => { query = e.target.value.trim(); draw(); });
	r.querySelector('.ak-q').addEventListener('keydown', e => { if (e.key !== 'Escape') e.stopPropagation(); });
	r.addEventListener('click', e => {
		const k = e.target.closest('.k');
		if (k) { const key = layerKey(k.dataset.k); keyFilter = keyFilter && sameHotkey(keyFilter, key) ? null : key; tab = 'all'; draw(); return; }
		const b = e.target.closest('button');
		if (!b) return;
		if (b.closest('.ak-dlg') && b.dataset.b !== undefined) { dialogDone?.(Number(b.dataset.b)); return; }
		if (b.dataset.tab) { tab = b.dataset.tab; prefs.tab = tab; prefs.save?.(); draw(); return; }
		if (b.dataset.f) { filters[b.dataset.f] = !filters[b.dataset.f]; b.classList.toggle('on', filters[b.dataset.f]); draw(); return; }
		if (b.dataset.l !== undefined && b.closest('.ak-layer')) { layer = b.dataset.l; prefs.layer = layer; prefs.save?.(); drawKeyboard(); return; }
		if (b.classList.contains('ak-kb-btn')) { prefs.kb = !prefs.kb; prefs.save?.(); if (!prefs.kb) keyFilter = null; draw(); return; }
		const row = b.closest('.lr[data-id]'), h = row && Hotkeys.get(row.dataset.id);
		if (h && b.hasAttribute('data-clear')) { controls.forEach(c => c.cancel()); h.set(null); draw(); return; }
		if (h && b.hasAttribute('data-reset')) { controls.forEach(c => c.cancel()); choose(h, h.entry.default); return; }
		if (b.classList.contains('ak-reset-all')) {
			if (!b.classList.contains('armed')) {
				b.classList.add('armed'); b.textContent = 'Clique de novo: volta TODOS, inclusive os do jogo';
				clearTimeout(armedReset); armedReset = setTimeout(() => { b.classList.remove('armed'); b.textContent = 'Restaurar todos os padrões'; }, 3500);
				return;
			}
			clearTimeout(armedReset);
			b.classList.remove('armed'); b.textContent = 'Restaurar todos os padrões';
			for (const x of Hotkeys.list()) if (!x.isDefault()) x.reset();
			draw();
			return;
		}
		if (b.classList.contains('ak-help')) {
			dialog('Como funciona', 'Todos os atalhos de teclado ficam aqui: os das janelas do client e os do jogo (janelas, barra de habilidades, macros). '
				+ 'Clique na tecla e aperte a combinação nova; Esc cancela. × deixa a ação sem tecla, ↺ volta ao padrão. Se a tecla já for de outra ação, '
				+ 'a tela pergunta antes. Tecla sem Ctrl/Alt/Shift não vale enquanto você digita no chat; a do jogo sem Ctrl/Alt/Shift só vale no modo batalha.',
				[], [['Entendi', 'pri']]);
		}
	});
	r.addEventListener('mouseover', e => {
		const k = e.target.closest('.k');
		if (!k) return;
		const key = layerKey(k.dataset.k);
		const users = visibleList().filter(h => sameHotkey(h.key(), key));
		$('.kb-tip').textContent = `${keyName(key) || k.textContent}: ` + (users.map(h => `${labelOf(h)}${h.entry.native ? ` (jogo${Hotkeys.battleOnly(h.id, key) ? ', modo batalha' : ''})` : ''}`).join(' · ') || 'livre');
	});
	// Redimensionar pelas bordas e pelo canto (como o Atlas, #347); clique duplo volta ao padrão.
	let drag = null;
	r.addEventListener('pointerdown', e => {
		const z = e.target.closest('[data-rz]');
		if (!z) return;
		e.preventDefault(); e.stopPropagation();
		z.setPointerCapture(e.pointerId);
		const box = $('#Atalhos');
		drag = { z: z.dataset.rz, x: e.clientX, y: e.clientY, w: box.offsetWidth, h: box.offsetHeight };
	});
	r.addEventListener('pointermove', e => {
		if (!drag) return;
		if (drag.z !== 's') prefs.w = Math.max(MIN.w, drag.w + e.clientX - drag.x);
		if (drag.z !== 'e') prefs.h = Math.max(MIN.h, drag.h + e.clientY - drag.y);
		applySize();
	});
	r.addEventListener('pointerup', () => { if (drag) { drag = null; prefs.save?.(); } });
	r.addEventListener('dblclick', e => { if (e.target.closest('[data-rz]')) { prefs.w = DEF.w; prefs.h = DEF.h; prefs.save?.(); applySize(); } });
	window.addEventListener('ro-hotkey-changed', () => { if (win.__active && !dialogDone) setTimeout(draw, 0); });
};
win.onAppend = function () {
	const host = this._host;
	if (prefs.x < 0 || prefs.y < 0) {
		host.style.left = `${Math.max(0, (window.innerWidth - (prefs.w || DEF.w)) / 2)}px`;
		host.style.top = `${Math.max(0, (window.innerHeight - (prefs.h || DEF.h)) / 3)}px`;
	} else { host.style.left = `${prefs.x}px`; host.style.top = `${prefs.y}px`; }
	applySize();
	draw();
};
win.onRemove = function () {
	controls.forEach(c => c.cancel());
	dialogDone?.(0);
	if (this._host?.offsetLeft != null) { prefs.x = this._host.offsetLeft; prefs.y = this._host.offsetTop; prefs.save?.(); }
};
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	if (dialogDone) dialogDone(0);
	else if (keyFilter) { keyFilter = null; draw(); }
	else this.close();
	return false;
};

// Aviso único de teclas repetidas (#566): na 1ª vez no mapa, se há disputa de verdade (fora a do modo batalha), um aviso
// no topo leva à aba Conflitos. Só volta a avisar quando aparecer um conflito novo.
function warnConflicts() {
	const hard = Hotkeys.conflicts().filter(c => !c.soft);
	const sig = hard.map(c => c.entries.map(e => e.id).sort().join('+')).sort().join('|');
	if (!sig || sig === prefs.warned) return;
	const known = new Set(String(prefs.warned || '').split('|'));
	prefs.warned = sig; prefs.save?.();
	if (sig.split('|').every(x => known.has(x))) return;   // só sumiu conflito: nada novo a avisar
	NotifyCenter.aviso({ icon: '⌨', title: 'Atalhos repetidos', text: `${hard.length} ${hard.length === 1 ? 'tecla tem' : 'teclas têm'} mais de uma ação. Clique para ver.`,
		click: () => { tab = 'clash'; win.open(); draw(); } });
}
let warnTimer = setInterval(() => {
	if (!UIManager.getComponent('Escape')?.__active) return;
	clearInterval(warnTimer); warnTimer = 0;
	setTimeout(warnConflicts, 4000);   // depois dos avisos de entrada no mapa
}, 2000);

// Recarregar o client sem fechar o app (pedido do usuário, 2026-12-14). Sem tecla de padrão: o jogador escolhe em Do jogo → Client.
// Sem a pergunta "Are you sure to exit roBrowser?": o aviso do App/Online.js sai antes (como o ConfigStore.restore). A posição das
// janelas e a cópia das configurações continuam sendo gravadas na saída da página (persistUI e ConfigStore.flush no pagehide).
Hotkeys.register({ id: 'client.reload', label: 'Recarregar o client (sem perguntar)', module: 'Client', group: 'client', scope: 'always',
	run: () => { globalThis.onbeforeunload = null; window.onbeforeunload = null; location.reload(); } });

// Atalho da própria tela (sem tecla de padrão).
Hotkeys.register({ id: 'atalhos.open', label: 'Abrir a tela Atalhos', module: 'Atalhos', group: 'interface', scope: 'always', run: () => win.toggle() });

export default UIManager.addComponent(win);
