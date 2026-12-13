/** Shared layout for the compiled module shortcuts at the top of the HUD. */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import { hotkeyLabel } from 'Plugins/Ragnarok/HotkeyControl.mjs';

const CORNERS = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];
const STEP = 52;            // grade antiga (só para migrar preferências velhas)
// Opção A (#561): cada botão é um tile com o nome embaixo; tecla no canto de cima à esquerda, selo/estado à direita.
const TILE_W = 70, TILE_H = 68, GAP = 6;
const MAX_GRID = 30;        // colunas ou linhas da grade (Esc → Atalhos da HUD)
const STEP_X = TILE_W + GAP, STEP_Y = TILE_H + GAP;
// Nome curto no tile (o nome completo, o "label" do register, fica na dica e na configuração).
const SHORT = {
	BotIcon: 'Auto Caça', SeloWindowIcon: 'Selos', MercadoIcon: 'Mercado', AffixWorkshopIcon: 'Afixos', CacadasIcon: 'Caçadas',
	BountyIcon: 'Bounty', AutoSellIcon: 'Auto Sell', AutoStoreIcon: 'Auto Store', WarehouseManagerIcon: 'Kafra',
	ObservatorioIcon: 'Observatório', ReciclagemIcon: 'Reciclagem', CartasIcon: 'Cartas', ForjaIcon: 'Forja',
	BestiarioIcon: 'Bestiário', LegadoIcon: 'Legado', ArsenalIcon: 'Arsenal', CompendioIcon: 'Compêndio',
	GuiaQuestsIcon: 'Guia', AlbumIcon: 'Álbum', BossniaIcon: 'Bossnia', AtlasIcon: 'Atlas', TreinoIcon: 'Treino',
};
// Vence a CSS de cada ícone (que desenha o botão de 43 px): só tamanho e posição; cor e borda continuam do kit (.ui-hudbtn).
const TILE_CSS = `:host{width:${TILE_W}px!important;height:${TILE_H}px!important}
[id$="Icon"]{position:relative!important;width:${TILE_W}px!important;height:${TILE_H}px!important}
button.ui-hudbtn{width:${TILE_W}px!important;height:${TILE_H}px!important;padding:17px 3px 5px!important;display:flex!important;flex-direction:column!important;align-items:center!important;justify-content:flex-start!important;gap:4px!important;border-radius:9px!important}
button.ui-hudbtn>svg,button.ui-hudbtn>img{width:26px!important;height:26px!important;flex:none;object-fit:contain}
.ui-hudglyph{height:26px;font-size:22px;line-height:26px;color:var(--ui-gold);flex:none}
.ui-hudname{display:block;width:100%;text-align:center;font:600 10.5px/1.15 var(--ui-font);color:var(--ui-tx);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none}
.ui-hudkey{left:3px!important;top:3px!important;font-size:9.5px!important;box-shadow:none!important}
[id$="Icon"]>small{top:4px!important;right:4px!important;bottom:auto!important;min-width:17px!important;height:17px!important;line-height:15px!important;padding:0 4px!important;box-shadow:0 0 0 2px var(--ui-title-bg)!important}
[id$="Icon"]>small:empty{display:none!important}
.ui-hudname.long{font-size:9.5px;letter-spacing:-.2px}
[id$="Icon"]>i{top:6px!important;right:6px!important;bottom:auto!important;width:9px!important;height:9px!important;border:0!important;box-shadow:0 0 0 2px var(--ui-title-bg)!important}`;

/** Põe o ícone no formato tile (uma vez por montagem da janela do ícone): estilo, nome curto e caractere embrulhado. */
function tile(entry) {
	const root = entry.icon.getRoot?.();
	const button = root?.querySelector?.('button.ui-hudbtn');
	if (!button) return;
	if (!root.querySelector('style[data-hud-tile]')) {
		const st = document.createElement('style');
		st.dataset.hudTile = '';
		st.textContent = TILE_CSS;
		root.appendChild(st);
	}
	if (!button.querySelector('svg, img, .ui-hudglyph')) {
		const glyph = document.createElement('span');
		glyph.className = 'ui-hudglyph';
		glyph.textContent = button.textContent.trim();
		button.replaceChildren(glyph);
	}
	let name = button.querySelector('.ui-hudname');
	if (!name) {
		name = document.createElement('span');
		name.className = 'ui-hudname';
		button.append(name);
	}
	name.textContent = SHORT[entry.id] || entry.label;
	name.classList.toggle('long', name.textContent.length > 10);
}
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
		const rows = number(active.rows, 2, 1, MAX_GRID);
		return { rows, columns: Math.ceil(count / rows) };
	}
	const columns = number(active.columns, 6, 1, MAX_GRID);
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
	list.forEach((entry, index) => {
		const { icon } = entry;
		if (!icon._host) return;
		tile(entry);
		const col = active.flow === 'columns' ? Math.floor(index / rows) : index % columns;
		const row = active.flow === 'columns' ? index % rows : Math.floor(index / columns);
		icon._host.style.left = left ? `${x + col * STEP_X}px` : 'auto';
		icon._host.style.right = left ? 'auto' : `${x + (columns - 1 - col) * STEP_X}px`;
		icon._host.style.top = top ? `${y + row * STEP_Y}px` : 'auto';
		icon._host.style.bottom = top ? 'auto' : `${y + (rows - 1 - row) * STEP_Y}px`;
		icon._host.style.width = `${TILE_W}px`;
		icon._host.style.height = `${TILE_H}px`;
	});
	paintKeys();
	return { columns, rows };
}

/**
 * Tecla de cada janela no próprio botão (selinho .ui-hudkey no canto de cima à esquerda) e na dica do mouse.
 * A janela informa a tecla com icon.hotkey = () => tecla; a HUD redesenha quando o HotkeyControl avisa 'ro-hotkey-changed'.
 */
function paintKeys() {
	for (const { icon } of entries.values()) {
		const button = icon.getRoot?.()?.querySelector?.('button.ui-hudbtn');
		if (!button) continue;
		const label = typeof icon.hotkey === 'function' ? hotkeyLabel(icon.hotkey(), '') : '';
		let chip = button.parentElement.querySelector(':scope > .ui-hudkey');
		if (!label) { chip?.remove(); button.removeAttribute('aria-keyshortcuts'); continue; }
		if (!chip) {
			chip = document.createElement('b');
			chip.className = 'ui-hudkey';
			button.after(chip);
		}
		chip.textContent = label;
		button.setAttribute('aria-keyshortcuts', label);
		const base = (button.title || '').replace(/ \[[^\]]*\]$/, '');
		button.title = base ? `${base} [${label}]` : label;
	}
}
window.addEventListener('ro-hotkey-changed', () => setTimeout(paintKeys, 0));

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

const css = `:host{width:460px;height:560px;left:220px;top:90px;--ui-mod:#7d8fb8}
#HudButtonSettings{height:100%;display:flex;flex-direction:column}
.tabs{padding:0 var(--ui-pad)}.tabs:empty{display:none}
.body{flex:1;min-height:0;overflow:auto;padding:var(--ui-pad);display:flex;flex-direction:column;gap:10px}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:9px 12px}
.grid .ui-select,.grid .ui-input{width:100%}
.hint{margin:0;color:var(--ui-tx-2);font-size:calc(var(--ui-fs) - 1px);line-height:1.35}
.order{flex:1;min-height:140px;overflow:auto;padding:2px 0}
.entry{display:flex;align-items:center;gap:6px;min-height:34px;padding:2px 6px 2px 10px;border-bottom:1px solid var(--ui-line)}
.entry:last-child{border-bottom:0}.entry:hover{background:var(--ui-tile-h)}
.entry .ui-check{flex:1;min-width:0}
.entry .ui-iconbtn{width:26px;height:26px;font-size:13px}
.entry .key{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px)}
.count{color:var(--ui-tx-2);font-size:calc(var(--ui-fs) - 1px)}
[hidden]{display:none!important}
.check{display:flex;flex-direction:row;align-items:center;gap:7px;margin-bottom:12px}`;
const settings = new GUIComponent('HudButtonSettings', css);
settings.render = () => `<section id="HudButtonSettings" class="ui-win ui-scope">
<div class="ui-win-title"><span class="ui-title-text">Atalhos da HUD</span><button class="close ui-titlebtn ui-x" title="Fechar (Esc)">×</button></div>
<div class="tabs ui-tabs"></div>
<div class="body"><div class="grid">
<label class="ui-field"><span>Canto da tela</span><span class="ui-select"><select name="corner"><option value="top-left">Superior esquerdo</option><option value="top-right">Superior direito</option><option value="bottom-left">Inferior esquerdo</option><option value="bottom-right">Inferior direito</option></select></span></label>
<label class="ui-field"><span>Preenchimento</span><span class="ui-select"><select name="flow"><option value="rows">Por linhas</option><option value="columns">Por colunas</option></select></span></label>
<label class="ui-field"><span>Colunas</span><input class="ui-input" name="columns" type="number" min="1" max="${MAX_GRID}"></label>
<label class="ui-field"><span>Linhas</span><input class="ui-input" name="rows" type="number" min="1" max="${MAX_GRID}"></label>
<label class="ui-field"><span class="x-label">Margem direita (px)</span><input class="ui-input" name="anchorX" type="number" min="0" max="2400"></label>
<label class="ui-field"><span class="y-label">Margem superior (px)</span><input class="ui-input" name="anchorY" type="number" min="0" max="1600"></label></div>
<p class="hint">Desmarque um botão para escondê-lo; a janela dele ainda abre pelo atalho de teclado e pelo menu Esc. Ajuste as margens para afastá-lo de outras janelas.</p>
<div class="order ui-panel"></div></div>
<div class="foot ui-win-foot"><span class="count"></span><span class="grow"></span><button class="reset ui-btn">Restaurar este canto</button></div></section>`;
/** Com abas extras, o corpo original vira a aba "Atalhos". */
function drawPanels(root) {
	if (!panels.length) return;
	const tabs = root.querySelector('.tabs'), list = [['Atalhos', root.querySelector('.body')]];
	for (const { label, build } of panels) {
		const body = document.createElement('div');
		body.className = 'body';
		body.append(build());
		root.querySelector('.foot').before(body);
		list.push([label, body]);
	}
	const pick = index => {
		list.forEach(([, body], i) => { body.hidden = i !== index; tabs.children[i].className = i === index ? 'on' : ''; });
		root.querySelector('.foot').hidden = index !== 0;
	};
	list.forEach(([label], i) => {
		const button = document.createElement('button');
		button.textContent = label;
		button.addEventListener('click', () => pick(i));
		tabs.append(button);
	});
	pick(0);
}
settings.init = function () {
	this.draggable('.ui-win-title');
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
		const check = document.createElement('label');
		check.className = 'ui-check';
		check.title = 'Mostrar este botão na tela';
		const show = document.createElement('input');
		show.type = 'checkbox';
		show.checked = !isHidden(entry.id);
		show.addEventListener('change', () => { setHidden(entry.id, !show.checked); this.refresh(); });
		check.append(show, document.createElement('i'), document.createTextNode(entry.label));
		line.append(check);
		const key = typeof entry.icon.hotkey === 'function' ? hotkeyLabel(entry.icon.hotkey(), '') : '';
		if (key) { const k = document.createElement('span'); k.className = 'key'; k.textContent = key; line.append(k); }
		for (const [move, symbol, title] of [[-1, '↑', 'Subir'], [1, '↓', 'Descer']]) {
			const button = document.createElement('button');
			button.className = 'ui-iconbtn';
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
