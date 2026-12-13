/** Shared layout for the compiled module shortcuts at the top of the HUD. */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';

const CORNERS = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];
const STEP = 52;
const defaultCorner = 'top-right';
const defaultProfile = corner => ({
	anchorX: corner === 'top-right' ? 195 : 16,
	anchorY: corner.startsWith('top') ? 17 : 16,
	columns: 6, rows: 2, flow: 'rows', order: []
});
// Keep version 1 and migrate its active corner, including the earlier right/top
// layout, so an update never discards a player's existing settings.
const prefs = Preferences.get('HudButtonDock', { right: 455, top: 17, columns: 6, rows: 2, flow: 'rows', order: [] }, 1.0);

if (!prefs.profiles) {
	const hadCorner = CORNERS.includes(prefs.corner);
	const selected = hadCorner ? prefs.corner : defaultCorner;
	const oldColumns = prefs.flow === 'columns'
		? Math.ceil(9 / number(prefs.rows, 2, 1, 12))
		: number(prefs.columns, 6, 1, 12);
	prefs.profiles = Object.fromEntries(CORNERS.map(corner => [corner, defaultProfile(corner)]));
	prefs.profiles[selected] = {
		anchorX: hadCorner ? number(prefs.anchorX, defaultProfile(selected).anchorX, 0, 2400)
			: number(prefs.right, 455, 0, 2400) - (oldColumns - 1) * STEP,
		anchorY: hadCorner ? number(prefs.anchorY, defaultProfile(selected).anchorY, 0, 1600)
			: number(prefs.top, 17, 0, 1600),
		columns: number(prefs.columns, 6, 1, 12),
		rows: number(prefs.rows, 2, 1, 12),
		flow: prefs.flow === 'columns' ? 'columns' : 'rows',
		order: Array.isArray(prefs.order) ? [...prefs.order] : []
	};
	prefs.corner = selected;
	prefs.save();
}
const entries = new Map();
const panels = [];   // abas extras da janela: { label, build }

function profile() { return prefs.profiles[prefs.corner]; }

function number(value, fallback, min, max) {
	const n = Number(value);
	return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : fallback;
}

const isHidden = id => Array.isArray(prefs.hidden) && prefs.hidden.includes(id);
function setHidden(id, hidden) {
	prefs.hidden = (prefs.hidden || []).filter(other => other !== id);
	if (hidden) prefs.hidden.push(id);
	prefs.save();
	layout();
}

function ordered() {
	const saved = Array.isArray(profile().order) ? profile().order : [];
	return [...entries.values()].sort((a, b) => {
		const ai = saved.indexOf(a.id), bi = saved.indexOf(b.id);
		if (ai !== -1 && bi !== -1) return ai - bi;
		if (ai !== -1) return -1;
		if (bi !== -1) return 1;
		return a.rank - b.rank;
	});
}

function shape(count) {
	const active = profile();
	if (active.flow === 'columns') {
		const rows = number(active.rows, 2, 1, 12);
		return { rows, columns: Math.ceil(count / rows) };
	}
	const columns = number(active.columns, 6, 1, 12);
	return { columns, rows: Math.ceil(count / columns) };
}

function layout() {
	const list = ordered().filter(entry => !isHidden(entry.id));
	// O atalho de teclado da janela continua valendo: o botão só não aparece.
	for (const { id, icon } of entries.values()) if (icon._host) icon._host.style.display = isHidden(id) ? 'none' : '';
	const { columns, rows } = shape(list.length);
	const corner = prefs.corner;
	const active = profile();
	const left = corner.endsWith('left'), top = corner.startsWith('top');
	const x = number(active.anchorX, defaultProfile(corner).anchorX, 0, 2400);
	const y = number(active.anchorY, defaultProfile(corner).anchorY, 0, 1600);
	list.forEach(({ icon }, index) => {
		if (!icon._host) return;
		const col = active.flow === 'columns' ? Math.floor(index / rows) : index % columns;
		const row = active.flow === 'columns' ? index % rows : Math.floor(index / columns);
		icon._host.style.left = left ? `${x + col * STEP}px` : 'auto';
		icon._host.style.right = left ? 'auto' : `${x + (columns - 1 - col) * STEP}px`;
		icon._host.style.top = top ? `${y + row * STEP}px` : 'auto';
		icon._host.style.bottom = top ? 'auto' : `${y + (rows - 1 - row) * STEP}px`;
		icon._host.style.width = '48px';
		icon._host.style.height = '48px';
	});
	return { columns, rows };
}

function register({ icon, label, rank = 100 }) {
	if (!icon?.name || entries.has(icon.name)) return;
	entries.set(icon.name, { id: icon.name, icon, label: label || icon.name, rank });
	const previousAppend = icon.onAppend;
	icon.onAppend = function (...args) {
		previousAppend?.apply(this, args);
		layout();
	};
	layout();
}

function update(values) {
	if (CORNERS.includes(values.corner)) prefs.corner = values.corner;
	for (const [key, value] of Object.entries(values)) {
		if (key !== 'corner') profile()[key] = value;
	}
	prefs.save();
	layout();
}

const css = `:host{width:440px;height:540px;left:220px;top:90px}
#HudButtonSettings{height:100%;box-sizing:border-box;display:flex;flex-direction:column;background:var(--ui-tile);border:1px solid var(--ui-line-2);border-radius:8px;color:var(--ui-tx);font:var(--ui-fs) var(--ui-font);box-shadow:0 10px 30px #000a;overflow:hidden}
.title{height:36px;flex:none;display:flex;align-items:center;justify-content:space-between;padding:0 11px;background:var(--ui-tile);color:var(--ui-gold);font:bold calc(var(--ui-fs) + 3px) var(--ui-font);cursor:move}
.title button{width:24px;height:24px;border:1px solid var(--ui-line-2);border-radius:50%;background:var(--ui-tile);color:var(--ui-gold);cursor:pointer}
.body{padding:12px;overflow:auto;flex:1;min-height:0}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:9px 12px}
label{display:flex;flex-direction:column;gap:4px;color:var(--ui-tx-2)}
input,select{height:27px;box-sizing:border-box;padding:3px 7px;border:1px solid var(--ui-line-2);border-radius:4px;background:var(--ui-tile);color:var(--ui-tx);font:var(--ui-fs) var(--ui-font)}
.hint{margin:10px 0 8px;color:var(--ui-tx-2);font-size:calc(var(--ui-fs) - 1px)}
.order{border:1px solid var(--ui-line);border-radius:5px;background:var(--ui-tile);max-height:240px;overflow:auto}
.entry{display:flex;align-items:center;gap:5px;min-height:30px;padding:2px 7px;border-bottom:1px solid var(--ui-line)}
.entry input{width:16px;height:16px;margin:0 4px 0 0;padding:0}.entry:last-child{border-bottom:0}.entry span{flex:1}.entry button,.footer button{border:1px solid var(--ui-line-2);border-radius:4px;background:var(--ui-btn-bg);color:var(--ui-tx);cursor:pointer}
.entry button{width:27px;height:25px}.entry button:disabled{opacity:.35;cursor:default}
.tabs{display:flex;gap:6px;padding:8px 12px 0;flex:none}.tabs:empty{display:none}.tabs button{padding:6px 12px;border:1px solid var(--ui-line-2);border-radius:4px;background:var(--ui-btn-bg);color:var(--ui-tx);font:var(--ui-fs) var(--ui-font);cursor:pointer}.tabs button.on{background:var(--ui-ac);color:var(--ui-on-ac)}
[hidden]{display:none!important}.check{flex-direction:row;align-items:center;gap:7px;margin-bottom:12px}.check input{width:16px;height:16px;margin:0}.reset-target{padding:6px 10px;border:1px solid var(--ui-line-2);border-radius:4px;background:var(--ui-field);color:var(--ui-tx);cursor:pointer}
.footer{display:flex;align-items:center;justify-content:space-between;margin-top:11px}.footer button{padding:6px 10px}.count{font-size:calc(var(--ui-fs) - 1px);color:var(--ui-tx-2)}`;
const settings = new GUIComponent('HudButtonSettings', css);
settings.render = () => `<section id="HudButtonSettings"><div class="title"><span>Atalhos da HUD</span><button class="close" title="Fechar">×</button></div><div class="tabs"></div><div class="body"><div class="grid">
<label>Canto da tela<select name="corner"><option value="top-left">Superior esquerdo</option><option value="top-right">Superior direito</option><option value="bottom-left">Inferior esquerdo</option><option value="bottom-right">Inferior direito</option></select></label>
<label>Preenchimento<select name="flow"><option value="rows">Por linhas</option><option value="columns">Por colunas</option></select></label>
<label>Colunas<input name="columns" type="number" min="1" max="12"></label><label>Linhas<input name="rows" type="number" min="1" max="12"></label>
<label><span class="x-label">Margem direita (px)</span><input name="anchorX" type="number" min="0" max="2400"></label>
<label><span class="y-label">Margem superior (px)</span><input name="anchorY" type="number" min="0" max="1600"></label></div>
<p class="hint">Desmarque um botão para escondê-lo; a janela dele ainda abre pelo atalho e pelo Compêndio. Ajuste as margens para afastá-la de outras janelas.</p>
<div class="order"></div><div class="footer"><span class="count"></span><button class="reset">Restaurar este canto</button></div></div></section>`;
/** Com abas extras, o corpo original vira a aba "Atalhos". */
function drawPanels(root) {
	if (!panels.length) return;
	const tabs = root.querySelector('.tabs'), list = [['Atalhos', root.querySelector('.body')]];
	for (const { label, build } of panels) {
		const body = document.createElement('div');
		body.className = 'body';
		body.append(build());
		list[0][1].parentNode.append(body);
		list.push([label, body]);
	}
	const pick = index => list.forEach(([, body], i) => { body.hidden = i !== index; tabs.children[i].className = i === index ? 'on' : ''; });
	list.forEach(([label], i) => {
		const button = document.createElement('button');
		button.textContent = label;
		button.addEventListener('click', () => pick(i));
		tabs.append(button);
	});
	pick(0);
}
settings.init = function () {
	this.draggable('.title');
	const root = this.getRoot();
	drawPanels(root);
	root.querySelector('.close').addEventListener('click', () => this.remove());
	for (const key of ['corner', 'flow', 'columns', 'rows', 'anchorX', 'anchorY']) {
		root.querySelector(`[name="${key}"]`).addEventListener('change', event => {
			const value = key === 'flow' || key === 'corner' ? event.target.value : Number(event.target.value);
			const changed = { [key]: value };
			if (key === 'columns') changed.flow = 'rows';
			if (key === 'rows') changed.flow = 'columns';
			update(changed);
			this.refresh();
		});
	}
	root.querySelector('.order').addEventListener('click', event => {
		const button = event.target.closest('button[data-move]');
		if (!button) return;
		const list = ordered().map(entry => entry.id);
		const index = list.indexOf(button.dataset.id);
		const next = index + Number(button.dataset.move);
		if (index < 0 || next < 0 || next >= list.length) return;
		[list[index], list[next]] = [list[next], list[index]];
		update({ order: list });
		this.refresh();
	});
	root.querySelector('.reset').addEventListener('click', () => {
		update(defaultProfile(prefs.corner));
		this.refresh();
	});
};
settings.refresh = function () {
	const root = this.getRoot();
	const list = ordered();
	const size = shape(list.filter(entry => !isHidden(entry.id)).length);
	const active = profile();
	root.querySelector('[name="corner"]').value = prefs.corner;
	for (const key of ['flow', 'anchorX', 'anchorY']) root.querySelector(`[name="${key}"]`).value = active[key];
	root.querySelector('.x-label').textContent = `Margem ${prefs.corner.endsWith('left') ? 'esquerda' : 'direita'} (px)`;
	root.querySelector('.y-label').textContent = `Margem ${prefs.corner.startsWith('top') ? 'superior' : 'inferior'} (px)`;
	root.querySelector('[name="columns"]').value = size.columns;
	root.querySelector('[name="rows"]').value = size.rows;
	root.querySelector('.count').textContent = `${list.filter(entry => !isHidden(entry.id)).length} de ${list.length} atalhos · ${size.columns} colunas × ${size.rows} linhas`;
	const box = root.querySelector('.order');
	box.replaceChildren();
	list.forEach((entry, index) => {
		const line = document.createElement('div');
		line.className = 'entry';
		const label = document.createElement('span');
		label.textContent = entry.label;
		const show = document.createElement('input');
		show.type = 'checkbox';
		show.title = 'Mostrar este botão na tela';
		show.checked = !isHidden(entry.id);
		show.addEventListener('change', () => { setHidden(entry.id, !show.checked); this.refresh(); });
		line.append(show, label);
		for (const [move, symbol, title] of [[-1, '↑', 'Subir'], [1, '↓', 'Descer']]) {
			const button = document.createElement('button');
			button.textContent = symbol;
			button.title = title;
			button.dataset.move = move;
			button.dataset.id = entry.id;
			button.disabled = index + move < 0 || index + move >= list.length;
			line.append(button);
		}
		box.append(line);
	});
};
settings.open = function () { if (!this.__active) this.append(); this.refresh(); this.focus(); };
settings.onKeyDown = function (event) { if (event.key === 'Escape') { this.remove(); return false; } return true; };

UIManager.addComponent(settings);
export { settings };
/** Aba extra na janela Atalhos da HUD; chame ao carregar o módulo, antes do prepare(). */
function addPanel(label, build) { panels.push({ label, build }); }
export default { register, addPanel, layout, update, ordered };
