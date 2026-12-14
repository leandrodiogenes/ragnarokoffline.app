/** Shared layout for the compiled module shortcuts at the top of the HUD. */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import { hotkeyLabel } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';

const CORNERS = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];
const STEP = 52;            // grade antiga (só para migrar preferências velhas)
// Opção A (#561): cada botão é um tile com o nome embaixo; tecla no canto de cima à esquerda, selo/estado à direita.
const TILE_W = 70, TILE_H = 68, GAP = 6, ROUND = 56;
const MAX_GRID = 30;        // colunas ou linhas da grade (Esc → Atalhos da HUD)
const STEP_X = TILE_W + GAP, STEP_Y = TILE_H + GAP;
// Nome curto no tile (o nome completo, o "label" do register, fica na dica e na configuração).
const SHORT = {
	BotIcon: 'Auto Caça', SeloWindowIcon: 'Selos', MercadoIcon: 'Mercado', AffixWorkshopIcon: 'Afixos', CacadasIcon: 'Caçadas',
	BountyIcon: 'Bounty', AutoSellIcon: 'Auto Sell', AutoStoreIcon: 'Auto Store', WarehouseManagerIcon: 'Kafra',
	ObservatorioIcon: 'Observatório', ReciclagemIcon: 'Reciclagem', CartasIcon: 'Cartas', ForjaIcon: 'Forja',
	BestiarioIcon: 'Bestiário', LegadoIcon: 'Legado', ArsenalIcon: 'Arsenal', CompendioIcon: 'Compêndio',
	GuiaQuestsIcon: 'Guia', AlbumIcon: 'Álbum', BossniaIcon: 'Bossnia', AtlasIcon: 'Atlas', TreinoIcon: 'Treino',
	AtalhosIcon: 'Atalhos', MenuEscIcon: 'Menu',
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
[id$="Icon"]>i{top:6px!important;right:6px!important;bottom:auto!important;width:9px!important;height:9px!important;border:0!important;box-shadow:0 0 0 2px var(--ui-title-bg)!important}
:host([data-hud-round]){width:${ROUND}px!important;height:${ROUND}px!important}
:host([data-hud-round]) [id$="Icon"]{width:${ROUND}px!important;height:${ROUND}px!important}
:host([data-hud-round]) button.ui-hudbtn{width:${ROUND}px!important;height:${ROUND}px!important;border-radius:50%!important;padding:0!important;justify-content:center!important}
:host([data-hud-round]) .ui-hudname{position:absolute;top:${ROUND + 3}px;left:50%;width:84px;transform:translateX(-50%);padding:1px 4px;border-radius:6px;background:color-mix(in srgb,var(--ui-title-bg) 88%,transparent)}
:host([data-hud-round]) .ui-hudkey{left:-6px!important;top:-6px!important}
:host([data-hud-round]) [id$="Icon"]>small{right:-5px!important;top:-5px!important}
:host([data-hud-round]) [id$="Icon"]>i{right:2px!important;top:2px!important}`;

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
	const short = SHORT[entry.id] || entry.label;
	if (name.textContent !== short) name.textContent = short;
	name.classList.toggle('long', name.textContent.length > 10);
	// o botão Atalhos não é atalho da lista: o clique nele abre/fecha (toggleList), não pode também fechar
	if (entry.icon !== launcher && !button.dataset.hudPick) {
		button.dataset.hudPick = '1';
		// escolher um atalho com a lista aberta fecha a lista (menos com "Fixar aberta")
		button.addEventListener('click', () => { if (mode() !== 'open' && expanded && !prefs.pinOpen) setTimeout(() => collapse(), 0); });
		// soma dos selos no botão Atalhos (o próprio botão fica de fora: ele grava a soma, observá-lo seria um laço infinito)
		new MutationObserver(() => launcherBadge()).observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class'] });
	}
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

// Modos (#579): "open" = sempre aberta (a grade fica na tela); "grid" e "radial" = só o botão Atalhos no canto, e a lista
// abre a partir dele (grade nas colunas/linhas configuradas, ou ¼ de roda). Botão fechado acima das janelas (1300, abaixo dos
// controles de toque); lista aberta na camada dos menus flutuantes (a do PopupMenu). Dica e cursor continuam por cima.
const MODES = ['open', 'grid', 'radial'];
const mode = () => (MODES.includes(prefs.mode) ? prefs.mode : 'grid');
const LAUNCH_Z = '1300', MENU_Z = '2147483100';
let expanded = !!prefs.pinOpen;

function place(host, corner, h, v, w, hgt) {
	const left = corner.endsWith('left'), top = corner.startsWith('top');
	host.style.left = left ? `${h}px` : 'auto';
	host.style.right = left ? 'auto' : `${h}px`;
	host.style.top = top ? `${v}px` : 'auto';
	host.style.bottom = top ? 'auto' : `${v}px`;
	host.style.width = `${w}px`;
	host.style.height = `${hgt}px`;
}

function layout() {
	const m = mode();
	ensureExtras();
	const list = ordered().filter(entry => !isHidden(entry.id));
	const showList = m === 'open' || expanded;
	// O atalho de teclado da janela continua valendo: o botão só não aparece.
	for (const { id, icon } of entries.values()) if (icon._host) icon._host.style.display = isHidden(id) || !showList ? 'none' : '';
	const corner = prefs.corner;
	const active = profile();
	const x = number(active.anchorX, defaultProfile(corner).anchorX, 0, 2400);
	const y = number(active.anchorY, defaultProfile(corner).anchorY, 0, 1600);
	if (m === 'open') {
		if (launcher.__active) launcher.remove();
		const { columns, rows } = shape(list.length);
		const left = corner.endsWith('left'), top = corner.startsWith('top');
		list.forEach((entry, index) => {
			const { icon } = entry;
			if (!icon._host) return;
			tile(entry);
			icon._host.removeAttribute('data-hud-round');
			icon._host.style.removeProperty('z-index');
			const col = active.flow === 'columns' ? Math.floor(index / rows) : index % columns;
			const row = active.flow === 'columns' ? index % rows : Math.floor(index / columns);
			place(icon._host, corner, x + (left ? col : columns - 1 - col) * STEP_X, y + (top ? row : rows - 1 - row) * STEP_Y, TILE_W, TILE_H);
		});
		paintKeys();
		return { columns, rows };
	}
	// botão no canto (célula 0)
	if (launcher._host) {
		place(launcher._host, corner, x, y, TILE_W, TILE_H);
		launcher._host.style.setProperty('z-index', LAUNCH_Z, 'important');
		launcher._host.toggleAttribute('data-open', expanded);
		tile({ icon: launcher, id: 'AtalhosIcon', label: 'Atalhos' });
	}
	const cols = Math.max(1, number(active.columns, 6, 1, MAX_GRID)), rws = Math.max(1, number(active.rows, 2, 1, MAX_GRID));
	let fanR = 0;
	const radial = [];
	if (m === 'radial') {
		// anel k cabe floor(arco ÷ passo) + 1 atalhos; do centro para fora, na ordem configurada
		const R0 = 118, DR = 100, PASSO = 88;
		let i = 0, ring = 0;
		while (i < list.length) {
			const r = R0 + ring * DR;
			const n = Math.min(Math.max(2, Math.floor((Math.PI / 2 * r) / PASSO) + 1), list.length - i);
			for (let j = 0; j < n; j++, i++) radial.push({ r, a: n === 1 ? Math.PI / 4 : (Math.PI / 2) * (0.06 + 0.88 * j / (n - 1)), ring });
			ring++;
		}
		fanR = R0 + (ring - 1) * DR + 72;
	}
	list.forEach((entry, index) => {
		const { icon } = entry;
		if (!icon._host) return;
		tile(entry);
		if (expanded) icon._host.style.setProperty('z-index', MENU_Z, 'important'); else icon._host.style.removeProperty('z-index');
		if (m === 'radial') {
			const { r, a } = radial[index];
			icon._host.setAttribute('data-hud-round', '');
			place(icon._host, corner, x + TILE_W / 2 + r * Math.cos(a) - ROUND / 2, y + TILE_H / 2 + r * Math.sin(a) - ROUND / 2, ROUND, ROUND);
			icon._host.dataset.hudDelay = String(radial[index].ring * 45);
		} else {
			icon._host.removeAttribute('data-hud-round');
			const k = index + 1;
			const col = active.flow === 'columns' ? Math.floor(k / rws) : k % cols;
			const row = active.flow === 'columns' ? k % rws : Math.floor(k / cols);
			place(icon._host, corner, x + col * STEP_X, y + row * STEP_Y, TILE_W, TILE_H);
			icon._host.dataset.hudDelay = String((col + row) * 18);
		}
	});
	const fan = launcher.getRoot?.()?.querySelector?.('.fan');
	if (fan) {
		fan.hidden = !(m === 'radial' && expanded);
		const left = corner.endsWith('left'), top = corner.startsWith('top');
		Object.assign(fan.style, { width: `${fanR * 2}px`, height: `${fanR * 2}px`,
			left: `${TILE_W / 2 - fanR}px`, top: `${TILE_H / 2 - fanR}px` });
		fan.dataset.corner = `${top ? 't' : 'b'}${left ? 'l' : 'r'}`;
	}
	paintKeys();
	launcherBadge();
	return shape(list.length);
}

/** Abre a lista a partir do botão, com cada atalho saindo do centro dele. */
function cursorOnTop() {
	if (document.getElementById('hovercard-cursor-css')) return;
	const top = document.createElement('style');
	top.id = 'hovercard-cursor-css';
	top.textContent = 'body > .cursor { z-index: 2147483646 !important; }';
	document.head.append(top);
}

function expand() {
	if (mode() === 'open' || expanded) return;
	expanded = true;
	cursorOnTop(); // a lista fica na camada dos menus (2147483100): o cursor do jogo (z 9999) sobe acima dela
	layout();
	const from = launcher._host?.getBoundingClientRect();
	if (!from) return;
	const cx = from.left + from.width / 2, cy = from.top + from.height / 2;
	for (const { icon } of entries.values()) {
		const h = icon._host;
		if (!h || h.style.display === 'none') continue;
		const r = h.getBoundingClientRect();
		h.style.transition = 'none';
		h.style.transform = `translate(${cx - (r.left + r.width / 2)}px, ${cy - (r.top + r.height / 2)}px) scale(.3)`;
		h.style.opacity = '0';
		void h.offsetWidth;
		const d = `${h.dataset.hudDelay || 0}ms`;
		h.style.transition = `transform .26s cubic-bezier(.2, .9, .3, 1.25) ${d}, opacity .18s ease ${d}`;
		h.style.transform = '';
		h.style.opacity = '';
	}
}

/** Fecha a lista (volta para o botão). */
function collapse() {
	if (!expanded) return;
	expanded = false;
	const from = launcher._host?.getBoundingClientRect();
	const hosts = [...entries.values()].map(e => e.icon._host).filter(h => h && h.style.display !== 'none');
	if (from && mode() !== 'open') {
		const cx = from.left + from.width / 2, cy = from.top + from.height / 2;
		for (const h of hosts) {
			const r = h.getBoundingClientRect();
			h.style.transition = 'transform .16s ease-in, opacity .14s ease-in';
			h.style.transform = `translate(${cx - (r.left + r.width / 2)}px, ${cy - (r.top + r.height / 2)}px) scale(.3)`;
			h.style.opacity = '0';
		}
	}
	setTimeout(() => {
		for (const h of hosts) { h.style.transition = ''; h.style.transform = ''; h.style.opacity = ''; }
		layout();
	}, 170);
	launcher._host?.toggleAttribute('data-open', false);
}

function toggleList() { if (expanded) collapse(); else expand(); }

// Clique ou toque fora da lista fecha a lista e segue para onde foi (andar, atacar, outra janela continuam funcionando).
const mine = event => event.composedPath().some(n => n === launcher._host || [...entries.values()].some(e => e.icon._host === n));
window.addEventListener('pointerdown', event => {
	if (!expanded || mode() === 'open' || prefs.pinOpen || mine(event)) return;
	collapse();
}, true);
// Esc fecha a lista antes de qualquer janela (mesmo caminho do tooltip fixado).
(globalThis.__escapeLayers ||= []).push({ isOpen: () => expanded && mode() !== 'open', close: () => collapse() });

/** Soma dos selos numéricos dos atalhos (ex.: Caçadas prontas) no botão fechado. */
function launcherBadge() {
	const badge = launcher.getRoot?.()?.querySelector?.('small');
	if (!badge) return;
	let sum = 0, ready = false;
	for (const { id, icon } of entries.values()) {
		if (isHidden(id)) continue;
		const sm = icon.getRoot?.()?.querySelector?.('[id$="Icon"] > small');
		const n = Number.parseInt(sm?.textContent || '', 10);
		if (!sm || !Number.isFinite(n) || getComputedStyle(sm).display === 'none') continue;
		sum += n;
		if (sm.classList.contains('ready')) ready = true;
	}
	const text = sum ? String(sum) : '', cls = ready ? 'ready' : '';
	if (badge.textContent !== text) badge.textContent = text;   // só grava se mudou (sem mutação à toa)
	if (badge.className !== cls) badge.className = cls;
}

/**
 * Tecla de cada janela no próprio botão (selinho .ui-hudkey no canto de cima à esquerda) e na dica do mouse.
 * A janela informa a tecla com icon.hotkey = () => tecla; a HUD redesenha quando o HotkeyControl avisa 'ro-hotkey-changed'.
 */
function paintKeys() {
	for (const { icon } of [...entries.values(), { icon: launcher }]) {
		const button = icon.getRoot?.()?.querySelector?.('button.ui-hudbtn');
		if (!button) continue;
		const label = icon.hotkeyText || (typeof icon.hotkey === 'function' ? hotkeyLabel(icon.hotkey(), '') : '');
		let chip = button.parentElement.querySelector(':scope > .ui-hudkey');
		if (!label) { chip?.remove(); button.removeAttribute('aria-keyshortcuts'); continue; }
		if (!chip) {
			chip = document.createElement('b');
			chip.className = 'ui-hudkey';
			button.after(chip);
		}
		if (chip.textContent !== label) chip.textContent = label;
		button.setAttribute('aria-keyshortcuts', label);
		const base = (button.title || '').replace(/ \[[^\]]*\]$/, '');
		button.title = base ? `${base} [${label}]` : label;
	}
}
window.addEventListener('ro-hotkey-changed', () => setTimeout(paintKeys, 0));

// Botão "Atalhos" (abre a lista) e o atalho do Menu Esc (#579).
const LAUNCH_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true">' + [4, 12, 20].flatMap(cy => [4, 12, 20].map(cx =>
	`<rect x="${cx - 3}" y="${cy - 3}" width="6" height="6" rx="1.6" fill="var(--ui-ac)"/>`)).join('') + '</svg>';
const launcher = new GUIComponent('AtalhosIcon', `:host{--ui-mod:var(--ui-ac);width:${TILE_W}px;height:${TILE_H}px}
#AtalhosIcon svg{transition:transform .25s}
:host([data-open]) #AtalhosIcon svg{transform:rotate(45deg)}
:host([data-open]) button.ui-hudbtn{border-color:var(--ui-ac);box-shadow:var(--ui-shadow-sm),0 0 0 3px var(--ui-ac-soft)}
#AtalhosIcon>small{position:absolute;display:block;border-radius:9px;background:var(--ui-ac);color:var(--ui-on-ac);font:700 10px var(--ui-font);text-align:center;pointer-events:none}
#AtalhosIcon>small.ready{background:var(--ui-ok);color:var(--ui-on-mod)}
.fan{position:absolute;z-index:-1;border-radius:50%;pointer-events:none;background:radial-gradient(circle,color-mix(in srgb,var(--ui-bg) 70%,transparent) 0%,color-mix(in srgb,var(--ui-bg) 45%,transparent) 70.5%,transparent 71%);backdrop-filter:blur(2px);-webkit-mask:radial-gradient(circle,#000 70.5%,transparent 71%);mask:radial-gradient(circle,#000 70.5%,transparent 71%)}`);
launcher.render = () => `<div id="AtalhosIcon"><div class="fan" hidden></div><button class="ui-hudbtn" title="Atalhos da HUD">${LAUNCH_SVG}</button><small></small></div>`;
launcher.needFocus = false;
launcher.escapeManaged = false;
launcher.mouseMode = GUIComponent.MouseMode.STOP;
launcher.init = function () {
	const button = this.getRoot().querySelector('button');
	button.addEventListener('mousedown', event => event.stopImmediatePropagation());
	button.addEventListener('click', () => toggleList());
};
launcher.onAppend = function () { layout(); };
UIManager.addComponent(launcher);
// Sem tecla padrão (Alt+Q já é o Equipamento nativo): o jogador define na tela Atalhos.
Hotkeys.register({
	id: 'hud.atalhos', label: 'Abrir ou fechar os atalhos da HUD', module: 'Atalhos da HUD', group: 'interface', default: null,
	icon: launcher, when: () => !!launcher.__active && mode() !== 'open', run: () => toggleList(),
});

const MENU_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>';
const menuIcon = new GUIComponent('MenuEscIcon', `:host{--ui-mod:#8a9ec6;width:${TILE_W}px;height:${TILE_H}px}`);
menuIcon.render = () => `<div id="MenuEscIcon"><button class="ui-hudbtn" title="Menu Esc">${MENU_SVG}</button></div>`;
menuIcon.needFocus = false;
menuIcon.escapeManaged = false;
menuIcon.mouseMode = GUIComponent.MouseMode.STOP;
menuIcon.hotkeyText = 'Esc';
menuIcon.init = function () {
	const button = this.getRoot().querySelector('button');
	button.addEventListener('mousedown', event => event.stopImmediatePropagation());
	button.addEventListener('click', () => {
		const esc = UIManager.getComponent('Escape');
		if (esc?._host && esc._host.style.display === 'none') { esc._host.style.display = ''; esc.focus?.(); }
	});
};
UIManager.addComponent(menuIcon);

/** Botão e Menu entram junto com os atalhos (no mapa); o Menu é um atalho comum da lista. */
let mounting = false;
function ensureExtras() {
	if (mounting || ![...entries.values()].some(e => e.icon !== menuIcon && e.icon.__active)) return; // só no mapa, com a HUD montada
	mounting = true;
	try {
		if (!entries.has('MenuEscIcon')) entries.set('MenuEscIcon', { id: 'MenuEscIcon', icon: menuIcon, label: 'Menu Esc', rank: 999 });
		if (!menuIcon.__active) menuIcon.append();
		if (mode() !== 'open' && !launcher.__active) launcher.append();
	} catch { /* sem UI ainda */ } finally { mounting = false; }
}

/**
 * Botão da HUD em modo STOP: com o mouse em cima, o mapa deixa de ser o alvo e o cursor do jogo vira a "mão" dos botões.
 * Em CROSS (como os ícones nasciam) o jogo continuava lendo o chão por baixo e reescrevia o cursor a cada quadro.
 * O GUIComponent só lê o modo ao preparar o componente: se já foi preparado, aplica de novo.
 */
function stopMouse(icon) {
	if (icon.mouseMode === GUIComponent.MouseMode.STOP) return;
	icon.mouseMode = GUIComponent.MouseMode.STOP;
	if (icon._host && typeof icon._setupMouseMode === 'function' && !icon.__hudStop) {
		icon.__hudStop = true;
		icon._setupMouseMode();
	}
}

function register({ icon, label, rank = 100 }) {
	if (!icon?.name || entries.has(icon.name)) return;
	stopMouse(icon);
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
		if (key === 'mode' || key === 'pinOpen') prefs[key] = value;
		else if (key !== 'corner') profile()[key] = value;
	}
	if ('mode' in values || 'pinOpen' in values) { expanded = !!prefs.pinOpen && mode() !== 'open'; launcher._host?.style.removeProperty('display'); }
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
.check{display:flex;flex-direction:row;align-items:center;gap:7px;margin-bottom:12px}
.pin-open{align-self:end;height:var(--ui-h)}`;
const settings = new GUIComponent('HudButtonSettings', css);
settings.render = () => `<section id="HudButtonSettings" class="ui-win ui-scope">
<div class="ui-win-title"><span class="ui-title-text">Atalhos da HUD</span><button class="close ui-titlebtn ui-x" title="Fechar (Esc)">×</button></div>
<div class="tabs ui-tabs"></div>
<div class="body"><div class="grid">
<label class="ui-field"><span>Modo</span><span class="ui-select"><select name="mode"><option value="open">Sempre aberta</option><option value="grid">Botão Atalhos com grade</option><option value="radial">Botão Atalhos radial (¼ de roda)</option></select></span></label>
<label class="ui-check pin-open" title="A lista fica aberta até fechar no botão ou no Esc"><input type="checkbox" name="pinOpen"><i></i>Fixar aberta</label>
<label class="ui-field"><span>Canto da tela</span><span class="ui-select"><select name="corner"><option value="top-left">Superior esquerdo</option><option value="top-right">Superior direito</option><option value="bottom-left">Inferior esquerdo</option><option value="bottom-right">Inferior direito</option></select></span></label>
<label class="ui-field"><span>Preenchimento</span><span class="ui-select"><select name="flow"><option value="rows">Por linhas</option><option value="columns">Por colunas</option></select></span></label>
<label class="ui-field"><span>Colunas</span><input class="ui-input" name="columns" type="number" min="1" max="${MAX_GRID}"></label>
<label class="ui-field"><span>Linhas</span><input class="ui-input" name="rows" type="number" min="1" max="${MAX_GRID}"></label>
<label class="ui-field"><span class="x-label">Margem direita (px)</span><input class="ui-input" name="anchorX" type="number" min="0" max="2400"></label>
<label class="ui-field"><span class="y-label">Margem superior (px)</span><input class="ui-input" name="anchorY" type="number" min="0" max="1600"></label></div>
<p class="hint">Com o botão Atalhos, a lista abre a partir do canto: clique fora ou Esc fecha. Desmarque um atalho para escondê-lo; a janela dele ainda abre pela tecla e pelo menu Esc. Margens afastam a HUD de outras janelas.</p>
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
	for (const key of ['mode', 'pinOpen', 'corner', 'flow', 'columns', 'rows', 'anchorX', 'anchorY']) {
		root.querySelector(`[name="${key}"]`).addEventListener('change', event => {
			const value = key === 'pinOpen' ? event.target.checked : ['flow', 'corner', 'mode'].includes(key) ? event.target.value : Number(event.target.value);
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
	root.querySelector('[name="mode"]').value = mode();
	root.querySelector('[name="pinOpen"]').checked = !!prefs.pinOpen;
	root.querySelector('.pin-open').hidden = mode() === 'open';
	for (const k of ['flow', 'columns', 'rows']) root.querySelector(`[name="${k}"]`).closest('label').hidden = mode() === 'radial';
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
