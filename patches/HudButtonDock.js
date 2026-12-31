/** Shared layout for the compiled module shortcuts at the top of the HUD. */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import { hotkeyLabel } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import NotifyCenter from 'UI/Components/NotifyCenter/NotifyCenter.js';
import { RINGS, NSLOTS, HALF, usedRing, placeFull, slotXY, isOff, createLayer } from 'UI/Components/HudButtonDock/HudRadial.js';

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
	GuiaQuestsIcon: 'Guia', AlbumIcon: 'Álbum', BossniaIcon: 'Bossnia', AtlasIcon: 'Atlas', ViagemIcon: 'Viagem', TreinoIcon: 'Treino',
	AlquimiaIcon: 'Alquimia', CozinhaIcon: 'Cozinha', ArmarioIcon: 'Armário', TudoIcon: 'Tudo', DungeonIcon: 'Dungeons', AtalhosIcon: 'Atalhos', MenuEscIcon: 'Menu', GuiaClasseIcon: 'Classe',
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
:host([data-hud-round]) [id$="Icon"]>i{right:2px!important;top:2px!important}
:host([data-hud-round]) button.ui-hudbtn{transition:transform .2s cubic-bezier(.2,.9,.3,1.2),box-shadow .2s,border-color .15s,filter .15s}
:host([data-hud-hot]) button.ui-hudbtn{transform:scale(1.16);border-color:var(--ui-ac)!important;box-shadow:var(--ui-shadow),0 0 0 4px var(--ui-ac-soft)!important}
:host([data-hud-press]) button.ui-hudbtn{border-color:var(--ui-ac)!important;box-shadow:var(--ui-shadow-sm),0 0 0 9px var(--ui-ac-soft)!important;transition:box-shadow .6s linear,border-color .15s}
:host([data-hud-saved]) button.ui-hudbtn{animation:hud-saved .6s ease-out var(--hud-d,0ms) both}
@keyframes hud-saved{0%{box-shadow:var(--ui-shadow-sm),0 0 0 0 var(--ui-ok)}100%{box-shadow:var(--ui-shadow-sm),0 0 0 14px transparent}}`;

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
		button.addEventListener('click', () => {
			if (full) setTimeout(() => closeFull(), 0);
			else if (mode() !== 'open' && expanded && !prefs.pinOpen) setTimeout(() => collapse(), 0);
		});
		wireRound(entry);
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

// when(): módulo que só vale para alguns personagens (guia de classe, épico 46). Falso = sem botão e sem cartão no Esc.
const isHidden = id => (Array.isArray(prefs.hidden) && prefs.hidden.includes(id)) || entries.get(id)?.when?.() === false;
function setHidden(id, hidden) {
	prefs.hidden = (prefs.hidden || []).filter(other => other !== id);
	if (hidden) prefs.hidden.push(id);
	prefs.save();
	layout();
}

function ordered() {
	const saved = Array.isArray(profile().order) ? profile().order : [];
	return [...entries.values()].filter(e => !e.when || e.when()).sort((a, b) => {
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

// Modos (#579): "open" = sempre aberta (a grade fica na tela); "grid", "radial" (¼) e "full" (radial inteiro, épico 42) = só o
// botão Atalhos no canto, e a lista abre a partir dele. Botão fechado acima das janelas (1300, abaixo dos controles de toque);
// lista aberta na camada dos menus flutuantes (a do PopupMenu). Dica e cursor continuam por cima.
// O radial inteiro também abre no cursor em qualquer modo (tecla hud.radial, botão do meio, toque longo no botão Atalhos).
const MODES = ['open', 'grid', 'radial', 'full'];
const mode = () => (MODES.includes(prefs.mode) ? prefs.mode : 'grid');
const LAUNCH_Z = '1300', MENU_Z = '2147483100';
let expanded = !!prefs.pinOpen && mode() !== 'full';
let full = null;        // radial inteiro aberto: { req, center, hold, fromLauncher }
let editing = false;    // modo de edição dos radiais (a camada desenha cópias; os botões de verdade somem)
let closeToken = 0;

function place(host, corner, h, v, w, hgt) {
	const left = corner.endsWith('left'), top = corner.startsWith('top');
	host.style.left = left ? `${h}px` : 'auto';
	host.style.right = left ? 'auto' : `${h}px`;
	host.style.top = top ? `${v}px` : 'auto';
	host.style.bottom = top ? 'auto' : `${v}px`;
	host.style.width = `${w}px`;
	host.style.height = `${hgt}px`;
}

// ---------- vagas dos radiais (épico 42): prefs.radial = { v, full[42], quarter[31], known, fresh } ----------
function defaultSlots(kind) {
	const arr = Array(NSLOTS[kind]).fill(null);
	ordered().filter(entry => !isHidden(entry.id)).slice(0, arr.length).forEach((entry, i) => { arr[i] = entry.id; });
	return arr;
}
/** Monta na 1ª vez (pela ordem/ocultar de hoje) e põe módulo novo em Disponíveis (nunca numa vaga). Só com a HUD montada. */
function radialData() {
	const ids = [...entries.keys()];
	let r = prefs.radial, changed = false;
	if (!r || r.v !== 1 || r.full?.length !== NSLOTS.full || r.quarter?.length !== NSLOTS.quarter) {
		r = prefs.radial = { v: 1, full: defaultSlots('full'), quarter: defaultSlots('quarter'), known: ids, fresh: [] };
		changed = true;
	} else {
		r.known = Array.isArray(r.known) ? r.known : [];
		r.fresh = Array.isArray(r.fresh) ? r.fresh : [];
		for (const id of ids) {
			if (r.known.includes(id)) continue;
			r.known.push(id);
			if (!r.full.includes(id) && !r.quarter.includes(id)) r.fresh.push(id);
			changed = true;
		}
	}
	if (changed) prefs.save();
	return r;
}
const slotsOf = kind => radialData()[kind].map(id => (id && entries.has(id) ? id : null));
const shortOf = entry => SHORT[entry.id] || entry.label;
const keyOf = entry => entry.icon.hotkeyText || (typeof entry.icon.hotkey === 'function' ? hotkeyLabel(entry.icon.hotkey(), '') : '');

/** Centro do botão Atalhos na tela, pelas margens do canto (vale mesmo sem o botão, no modo "Sempre aberta"). */
function launcherBox() {
	const corner = prefs.corner, active = profile();
	const x = number(active.anchorX, defaultProfile(corner).anchorX, 0, 2400);
	const y = number(active.anchorY, defaultProfile(corner).anchorY, 0, 1600);
	const left = corner.endsWith('left'), top = corner.startsWith('top');
	const lx = left ? x : window.innerWidth - x - TILE_W, ly = top ? y : window.innerHeight - y - TILE_H;
	return { cx: lx + TILE_W / 2, cy: ly + TILE_H / 2, sx: left ? 1 : -1, sy: top ? 1 : -1, left, top };
}

function roundAt(host, p, delay) {
	host.setAttribute('data-hud-round', '');
	place(host, 'top-left', p.x - ROUND / 2, p.y - ROUND / 2, ROUND, ROUND);
	host.style.setProperty('z-index', MENU_Z, 'important');
	host.dataset.hudDelay = String(delay);
}

const listeners = new Set();
/** Avisado depois de cada arrumação da HUD (modo, canto, margens, atalho novo). Devolve a função que desliga. */
function onLayout(fn) { listeners.add(fn); return () => listeners.delete(fn); }
/**
 * A área da tela que a HUD ocupa o tempo todo, em px: { left, top, right, bottom }: o botão Atalhos ou, em "Sempre aberta", a grade
 * inteira. A lista que abre e fecha não conta. null = nada na tela. Para quem precisa desviar (barra de buffs, #1757).
 */
function area() {
	const open = mode() === 'open', n = open ? ordered().filter(e => e.icon.__active && !isHidden(e.id)).length : 1;
	if (!n || (!open && !launcher.__active)) return null;
	const { columns, rows } = open ? shape(n) : { columns: 1, rows: 1 }, { corner } = prefs, active = profile();
	const x = number(active.anchorX, defaultProfile(corner).anchorX, 0, 2400), y = number(active.anchorY, defaultProfile(corner).anchorY, 0, 1600);
	const w = (Math.min(columns, n) - 1) * STEP_X + TILE_W, h = (Math.min(rows, n) - 1) * STEP_Y + TILE_H;
	const left = corner.endsWith('left') ? x : innerWidth - x - w, top = corner.startsWith('top') ? y : innerHeight - y - h;
	return { left, top, right: left + w, bottom: top + h };
}

function layout() {
	const out = arrange();
	for (const fn of listeners) { try { fn(); } catch (error) { console.error('[HudButtonDock]', error); } }
	return out;
}
function arrange() {
	const m = mode();
	ensureExtras();
	const corner = prefs.corner;
	const active = profile();
	const x = number(active.anchorX, defaultProfile(corner).anchorX, 0, 2400);
	const y = number(active.anchorY, defaultProfile(corner).anchorY, 0, 1600);
	const fan = launcher.getRoot?.()?.querySelector?.('.fan');
	if (fan) fan.hidden = true;
	// botão no canto (célula 0)
	if (m === 'open') {
		if (launcher.__active) launcher.remove();
	} else if (launcher._host) {
		place(launcher._host, corner, x, y, TILE_W, TILE_H);
		launcher._host.style.setProperty('z-index', LAUNCH_Z, 'important');
		launcher._host.toggleAttribute('data-open', expanded || !!full?.fromLauncher);
		tile({ icon: launcher, id: 'AtalhosIcon', label: 'Atalhos' });
	}
	const hosts = [...entries.values()].filter(entry => entry.icon._host);
	// edição: a camada desenha cópias; os botões de verdade saem da tela
	if (editing) {
		for (const { icon } of hosts) icon._host.style.display = 'none';
		layer.showUse(null);
		return shape(0);
	}
	// radial inteiro aberto (em qualquer modo): os atalhos vão para as vagas em volta do centro
	if (full) {
		const arr = slotsOf('full');
		const R = RINGS.full[usedRing('full', arr, id => entries.has(id))].r;
		full.center = placeFull(full.req, R);
		for (const entry of hosts) {
			const i = arr.indexOf(entry.id);
			entry.icon._host.style.display = i < 0 ? 'none' : '';
			if (i < 0) continue;
			tile(entry);
			const g = RINGS.full;
			const p = slotXY('full', i, full.center);
			roundAt(entry.icon._host, p, (i < g[0].n ? 0 : i < g[0].n + g[1].n ? 1 : 2) * 45);
		}
		layer.showUse({ kind: 'full', center: full.center, req: full.req, R, label: id => {
			const entry = entries.get(id);
			return entry ? { full: entry.label, key: keyOf(entry) } : null;
		} });
		paintKeys();
		launcherBadge();
		return shape(arr.filter(Boolean).length);
	}
	if (m === 'open') {
		layer.showUse(null);
		const list = ordered().filter(entry => !isHidden(entry.id));
		for (const { id, icon } of entries.values()) if (icon._host) icon._host.style.display = isHidden(id) ? 'none' : '';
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
	// radial ¼ (vagas fixas salvas): só calcula com a lista aberta (a HUD já está montada)
	if (m === 'radial') {
		if (!expanded) {
			for (const { icon } of hosts) icon._host.style.display = 'none';
			layer.showUse(null);
			launcherBadge();
			return shape(0);
		}
		const arr = slotsOf('quarter'), L = launcherBox();
		const ring = usedRing('quarter', arr, id => entries.has(id));
		for (const entry of hosts) {
			const i = arr.indexOf(entry.id);
			const p = i < 0 ? null : slotXY('quarter', i, null, L);
			const show = p && !isOff('quarter', p);
			entry.icon._host.style.display = show ? '' : 'none';
			if (!show) continue;
			tile(entry);
			let k = 0, n = i;
			while (n >= RINGS.quarter[k].n) { n -= RINGS.quarter[k].n; k++; }
			roundAt(entry.icon._host, p, k * 45);
		}
		const fanR = RINGS.quarter[ring].r + 72;
		if (fan) {
			fan.hidden = false;
			Object.assign(fan.style, { width: `${fanR * 2}px`, height: `${fanR * 2}px`, left: `${TILE_W / 2 - fanR}px`, top: `${TILE_H / 2 - fanR}px` });
		}
		layer.showUse({ kind: 'quarter', L, R: RINGS.quarter[ring].r });
		paintKeys();
		launcherBadge();
		return shape(arr.filter(Boolean).length);
	}
	// grade a partir do botão
	layer.showUse(null);
	const list = ordered().filter(entry => !isHidden(entry.id));
	for (const { id, icon } of entries.values()) if (icon._host) icon._host.style.display = isHidden(id) || !expanded ? 'none' : '';
	const cols = Math.max(1, number(active.columns, 6, 1, MAX_GRID)), rws = Math.max(1, number(active.rows, 2, 1, MAX_GRID));
	list.forEach((entry, index) => {
		const { icon } = entry;
		if (!icon._host) return;
		tile(entry);
		if (expanded) icon._host.style.setProperty('z-index', MENU_Z, 'important'); else icon._host.style.removeProperty('z-index');
		icon._host.removeAttribute('data-hud-round');
		const k = index + 1;
		const col = active.flow === 'columns' ? Math.floor(k / rws) : k % cols;
		const row = active.flow === 'columns' ? k % rws : Math.floor(k / cols);
		place(icon._host, corner, x + col * STEP_X, y + row * STEP_Y, TILE_W, TILE_H);
		icon._host.dataset.hudDelay = String((col + row) * 18);
	});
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

const visibleHosts = () => [...entries.values()].map(e => e.icon._host).filter(h => h && h.style.display !== 'none');
function flyOut(cx, cy) {
	for (const h of visibleHosts()) {
		const r = h.getBoundingClientRect();
		h.style.transition = 'none';
		h.style.transform = `translate(${cx - (r.left + r.width / 2)}px, ${cy - (r.top + r.height / 2)}px) scale(.3)`;
		h.style.opacity = '0';
		void h.offsetWidth;
		const d = `${h.dataset.hudDelay || 0}ms`;
		h.style.transition = `transform .22s cubic-bezier(.2, .8, .3, 1) ${d}, opacity .16s ease ${d}`;   // sem passar do ponto (o quique dava tontura)
		h.style.transform = '';
		h.style.opacity = '';
	}
}
function flyIn(cx, cy, done) {
	const hosts = visibleHosts();
	for (const h of hosts) {
		const r = h.getBoundingClientRect();
		h.style.transition = 'transform .16s ease-in, opacity .14s ease-in';
		h.style.transform = `translate(${cx - (r.left + r.width / 2)}px, ${cy - (r.top + r.height / 2)}px) scale(.3)`;
		h.style.opacity = '0';
	}
	const token = ++closeToken;
	setTimeout(() => {
		const reopened = token !== closeToken;   // reabriu antes de fechar: não corta a animação nova
		for (const h of hosts) if (!reopened || h.style.display === 'none') { h.style.transition = ''; h.style.transform = ''; h.style.opacity = ''; }
		if (reopened) return;
		done();
	}, 170);
}

function expand() {
	if (mode() === 'open' || expanded || editing) return;
	if (full) dropFull();
	expanded = true;
	closeToken++;
	cursorOnTop(); // a lista fica na camada dos menus (2147483100): o cursor do jogo (z 9999) sobe acima dela
	layout();
	const from = launcher._host?.getBoundingClientRect();
	if (from) flyOut(from.left + from.width / 2, from.top + from.height / 2);
}

/** Fecha a lista (volta para o botão). */
function collapse() {
	if (!expanded || editing) return;
	expanded = false;
	const from = launcher._host?.getBoundingClientRect();
	launcher._host?.toggleAttribute('data-open', false);
	if (from && mode() !== 'open') flyIn(from.left + from.width / 2, from.top + from.height / 2, () => layout());
	else layout();
}

function toggleList() {
	if (full) { closeFull(); return; }
	if (mode() === 'full') { openFull(launcherCenter(), { fromLauncher: true }); return; }
	if (expanded) collapse(); else expand();
}
function launcherCenter() {
	const r = launcher._host?.getBoundingClientRect();
	if (r && r.width) return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
	const L = launcherBox();
	return { x: L.cx, y: L.cy };
}

// ---------- radial inteiro ----------
const inMap = () => [...entries.values()].some(e => e.icon !== menuIcon && e.icon.__active);
/** Abre no ponto pedido (cursor, dedo ou botão); hold = segurar e soltar em cima de um atalho escolhe. */
function openFull(req, { hold = false, code = null, fromLauncher = false } = {}) {
	if (editing || !inMap()) return;
	ensureExtras();
	if (expanded) { expanded = false; launcher._host?.toggleAttribute('data-open', false); }
	clearHot();
	full = { req: { x: req.x, y: req.y }, center: null, hold: hold ? { t: Date.now(), code } : null, fromLauncher };
	closeToken++;
	cursorOnTop();
	layout();
	flyOut(full.center.x, full.center.y);
}
/** Fecha sem animação (outro radial vai abrir no lugar). */
function dropFull() {
	full = null;
	clearHot();
	layer.showUse(null);
}
function closeFull() {
	if (!full || editing) return;
	const c = full.center;
	full = null;
	clearHot();
	layer.showUse(null);
	launcher._host?.toggleAttribute('data-open', false);
	flyIn(c.x, c.y, () => layout());
}
function closeAny() { if (full) closeFull(); else collapse(); }
/** Esc → Atalhos da HUD → "Editar o radial": abre já em edição (o inteiro no meio da tela, o ¼ no canto). */
function openEdit(kind) {
	if (editing || !inMap()) return;
	if (full) dropFull();
	if (expanded) { expanded = false; layout(); }
	cursorOnTop();
	layer.enterEdit(kind, null, { x: window.innerWidth / 2, y: window.innerHeight / 2 });
}

// segurar e soltar (tecla, botão do meio, toque longo): o atalho sob o ponteiro acende e é escolhido ao soltar
const pointer = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
const hostAt = (x, y) => {
	const el = document.elementFromPoint(x, y);
	return [...entries.values()].find(e => e.icon._host && e.icon._host === el && el.style.display !== 'none') || null;
};
function clearHot() { for (const e of entries.values()) e.icon._host?.removeAttribute('data-hud-hot'); }
function hotAt(x, y) {
	const entry = hostAt(x, y);
	for (const e of entries.values()) e.icon._host?.toggleAttribute('data-hud-hot', e === entry);
	layer.hover(entry?.id || null);
	return entry;
}
function activate(entry) {
	const button = entry?.icon.getRoot?.()?.querySelector?.('button.ui-hudbtn');
	if (button) button.click();   // o clique do próprio botão abre a janela e fecha o radial
}
function releaseHold(x, y) {
	if (!full?.hold) return;
	const long = Date.now() - full.hold.t > 280;
	const entry = x == null ? [...entries.values()].find(e => e.icon._host?.hasAttribute('data-hud-hot')) : hotAt(x, y);
	full.hold = null;
	clearHot();
	if (long && entry) activate(entry);   // segurou e soltou em cima: escolhe; tocou rápido: fica aberto
}
window.addEventListener('pointermove', event => {
	pointer.x = event.clientX;
	pointer.y = event.clientY;
	if (full?.hold && !editing) hotAt(event.clientX, event.clientY);
}, { capture: true, passive: true });
window.addEventListener('pointerup', event => { if (full?.hold) releaseHold(event.clientX, event.clientY); }, true);
window.addEventListener('keyup', event => { if (full?.hold?.code && event.code === full.hold.code) releaseHold(); }, true);
// botão do meio no mapa: abre (ou reabre) no cursor; segurar e soltar escolhe
window.addEventListener('mousedown', event => {
	if (event.button !== 1 || prefs.middle === false || editing) return;
	const target = event.composedPath()[0];
	// só o mapa: canvas dentro de janela (shadow root: visualizador de sprite, gráficos) não abre o radial (#919)
	if (target?.tagName !== 'CANVAS' || target.getRootNode() !== document) return;
	event.preventDefault();   // sem a rolagem automática do navegador
	openFull({ x: event.clientX, y: event.clientY }, { hold: true });
}, true);
window.addEventListener('resize', () => { if (full || expanded) layout(); });

// ---------- segurar um atalho 0,6 s entra na edição com ele selecionado (mouse ou dedo) ----------
function wireRound(entry) {
	const host = entry.icon._host;
	if (!host || host.dataset.hudRound) return;
	host.dataset.hudRound = '1';
	let timer = 0;
	const stop = () => { clearTimeout(timer); timer = 0; host.removeAttribute('data-hud-press'); };
	host.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse' && full && !editing) layer.hover(entry.id); });
	host.addEventListener('pointerleave', () => { stop(); if (full) layer.hover(null); });
	host.addEventListener('pointerup', stop);
	host.addEventListener('pointercancel', stop);
	host.addEventListener('pointerdown', event => {
		const kind = full ? 'full' : (expanded && (mode() === 'radial' || mode() === 'full')) ? 'quarter' : null;
		if (!kind || editing || event.button > 0 || full?.hold) return;
		host.setAttribute('data-hud-press', '');
		timer = setTimeout(() => {
			stop();
			host.dataset.hudLp = '1';
			setTimeout(() => { delete host.dataset.hudLp; }, 1200);   // o soltar pode cair na cópia da edição, e o clique não vem
			layer.enterEdit(kind, entry.id);
		}, 600);
	});
	// o clique de soltar depois do "segurar" não abre a janela
	host.addEventListener('click', event => {
		if (!host.dataset.hudLp) return;
		delete host.dataset.hudLp;
		event.stopImmediatePropagation();
		event.preventDefault();
	}, true);
}

// Clique ou toque fora da lista fecha a lista e segue para onde foi (andar, atacar, outra janela continuam funcionando).
const mine = event => event.composedPath().some(n => n === launcher._host || n === layerHost() || [...entries.values()].some(e => e.icon._host === n));
window.addEventListener('pointerdown', event => {
	if (editing || mine(event)) return;
	if (full) { if (!(event.button === 1 && prefs.middle !== false)) closeFull(); return; }   // botão do meio reabre no novo ponto
	if (!expanded || mode() === 'open' || prefs.pinOpen) return;
	collapse();
}, true);
// Esc fecha a lista antes de qualquer janela (mesmo caminho do tooltip fixado); na edição, Esc = Cancelar.
(globalThis.__escapeLayers ||= []).push({ isOpen: () => editing || !!full || (expanded && mode() !== 'open'),
	close: () => { if (editing) layer.cancel(); else closeAny(); } });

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
:host([data-hud-press]) button.ui-hudbtn{border-color:var(--ui-ac);box-shadow:var(--ui-shadow-sm),0 0 0 12px var(--ui-ac-soft);transition:box-shadow .45s linear,border-color .15s}
#AtalhosIcon button{touch-action:none}
#AtalhosIcon>small{position:absolute;display:block;border-radius:9px;background:var(--ui-ac);color:var(--ui-on-ac);font:700 10px var(--ui-font);text-align:center;pointer-events:none}
#AtalhosIcon>small.ready{background:var(--ui-ok);color:var(--ui-on-mod)}
.fan{position:absolute;z-index:-1;border-radius:50%;pointer-events:none;background:radial-gradient(circle,color-mix(in srgb,var(--ui-bg) 70%,transparent) 0%,color-mix(in srgb,var(--ui-bg) 45%,transparent) 70.5%,transparent 71%);backdrop-filter:blur(2px);-webkit-mask:radial-gradient(circle,#000 70.5%,transparent 71%);mask:radial-gradient(circle,#000 70.5%,transparent 71%)}`);
launcher.render = () => `<div id="AtalhosIcon"><div class="fan" hidden></div><button class="ui-hudbtn" title="Atalhos da HUD · segure (ou toque longo) para abrir o radial inteiro no ponteiro">${LAUNCH_SVG}</button><small></small></div>`;
launcher.needFocus = false;
launcher.escapeManaged = false;
launcher.mouseMode = GUIComponent.MouseMode.STOP;
launcher.init = function () {
	const button = this.getRoot().querySelector('button');
	button.addEventListener('mousedown', event => event.stopImmediatePropagation());
	// clique: abre a lista do modo; segurar 0,45 s (mouse ou dedo): abre o radial inteiro no ponteiro (#593)
	let lp = null;
	const host = this._host;
	const clear = () => { if (lp) clearTimeout(lp.t); host.removeAttribute('data-hud-press'); };
	button.addEventListener('pointerdown', event => {
		if (editing || event.button > 0) return;
		const at = { x: event.clientX, y: event.clientY };
		host.setAttribute('data-hud-press', '');
		lp = { fired: false, t: setTimeout(() => { lp.fired = true; host.removeAttribute('data-hud-press'); openFull(at, { hold: true }); }, 450) };
	});
	button.addEventListener('pointerleave', () => { if (lp && !lp.fired) { clear(); lp = null; } });
	button.addEventListener('pointercancel', () => { clear(); lp = null; });
	button.addEventListener('pointerup', () => clear());
	button.addEventListener('contextmenu', event => event.preventDefault());
	button.addEventListener('click', () => {
		const fired = lp?.fired;
		lp = null;
		if (!fired && !editing) toggleList();
	});
};
launcher.onAppend = function () { layout(); };
UIManager.addComponent(launcher);
// Sem tecla padrão (Alt+Q já é o Equipamento nativo): o jogador define na tela Atalhos.
Hotkeys.register({
	id: 'hud.atalhos', label: 'Abrir ou fechar os atalhos da HUD', module: 'Atalhos da HUD', group: 'interface', default: null,
	icon: launcher, when: () => !!launcher.__active && mode() !== 'open',
	run: event => {
		// modo radial inteiro: a tecla abre no cursor (só o clique no botão abre no botão); segurar e soltar também escolhe
		if (mode() === 'full' && !full) { openFull(pointer, { hold: true, code: event?.code || null }); return true; }
		toggleList();
		return true;
	},
});
// Radial inteiro no cursor (#593): sem tecla padrão. Tocar abre e deixa aberto; segurar, levar até o atalho e soltar já escolhe.
Hotkeys.register({
	id: 'hud.radial', label: 'Abrir o radial no cursor', module: 'Atalhos da HUD', group: 'interface', default: null,
	when: () => inMap() && !editing,
	run: event => {
		if (full) { closeFull(); return true; }
		openFull(pointer, { hold: true, code: event?.code || null });
		return true;
	},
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

// Camada do radial inteiro e da edição das vagas (HudRadial.js, épico 42)
const layer = createLayer({
	items: () => ordered().map(entry => {
		const button = entry.icon.getRoot?.()?.querySelector?.('button.ui-hudbtn');
		const art = button?.querySelector?.('svg, img, .ui-hudglyph');
		let mod = '';
		try { mod = entry.icon._host ? getComputedStyle(entry.icon._host).getPropertyValue('--ui-mod').trim() : ''; } catch { mod = ''; }
		return { id: entry.id, short: shortOf(entry), full: entry.label, key: keyOf(entry), mod, art: art ? art.cloneNode(true) : null };
	}),
	slots: kind => [...radialData()[kind]],
	defaults: kind => defaultSlots(kind),
	fresh: () => [...(prefs.radial?.fresh || [])],
	save: (kind, arr) => {
		const r = radialData();
		r[kind] = arr.map(id => id || null);
		r.fresh = [];
		prefs.save();
	},
	launcherBox,
	onEdit: (on, saved) => {
		editing = on;
		if (on) {
			if (full) full.hold = null;
			clearHot();
			for (const e of entries.values()) e.icon._host?.removeAttribute('data-hud-press');
			settings.__active && settings.remove();
			editGuard ||= Hotkeys.guard('hudRadialEdit', () => editing);
		} else {
			editGuard?.();
			editGuard = null;
		}
		layout();
		if (!on && saved) {
			for (const h of visibleHosts()) {
				h.style.setProperty('--hud-d', `${h.dataset.hudDelay || 0}ms`);
				h.removeAttribute('data-hud-saved');
				void h.offsetWidth;
				h.setAttribute('data-hud-saved', '');
			}
			setTimeout(() => { for (const e of entries.values()) e.icon._host?.removeAttribute('data-hud-saved'); }, 1300);
		}
	},
	toast: text => { try { NotifyCenter.aviso({ icon: '✓', title: 'Atalhos da HUD', text, cls: 'rank' }); } catch { /* sem central */ } },
	closeUse: () => closeAny(),
	removed: () => { full = null; clearHot(); },
});
let editGuard = null;
const layerHost = () => UIManager.getComponent?.('HudRadial')?._host || null;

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

function register({ icon, label, rank = 100, when = null }) {
	if (!icon?.name || entries.has(icon.name)) return;
	stopMouse(icon);
	entries.set(icon.name, { id: icon.name, icon, label: label || icon.name, rank, when });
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
		if (key === 'mode' || key === 'pinOpen' || key === 'middle') prefs[key] = value;
		else if (key !== 'corner') profile()[key] = value;
	}
	if ('mode' in values || 'pinOpen' in values) {
		if (full) dropFull();
		expanded = !!prefs.pinOpen && mode() !== 'open' && mode() !== 'full';
		launcher._host?.style.removeProperty('display');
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
.check{display:flex;flex-direction:row;align-items:center;gap:7px;margin-bottom:12px}
.pin-open{align-self:end;height:var(--ui-h)}
.radial{display:flex;flex-direction:column;gap:6px;padding:8px 10px}
.radial .ui-row{display:flex;align-items:center;gap:10px}
.radial .lab{flex:1;min-width:0}
.radial .lab small{display:block;color:var(--ui-tx-2);font-size:calc(var(--ui-fs) - 1px)}`;
const settings = new GUIComponent('HudButtonSettings', css);
settings.render = () => `<section id="HudButtonSettings" class="ui-win ui-scope">
<div class="ui-win-title"><span class="ui-title-text">Atalhos da HUD</span><button class="close ui-titlebtn ui-x" title="Fechar (Esc)">×</button></div>
<div class="tabs ui-tabs"></div>
<div class="body"><div class="grid">
<label class="ui-field"><span>Modo</span><span class="ui-select"><select name="mode"><option value="open">Sempre aberta</option><option value="grid">Botão Atalhos com grade</option><option value="radial">Botão Atalhos radial (¼ de roda)</option><option value="full">Botão Atalhos radial inteiro</option></select></span></label>
<label class="ui-check pin-open" title="A lista fica aberta até fechar no botão ou no Esc"><input type="checkbox" name="pinOpen"><i></i>Fixar aberta</label>
<label class="ui-field"><span>Canto da tela</span><span class="ui-select"><select name="corner"><option value="top-left">Superior esquerdo</option><option value="top-right">Superior direito</option><option value="bottom-left">Inferior esquerdo</option><option value="bottom-right">Inferior direito</option></select></span></label>
<label class="ui-field"><span>Preenchimento</span><span class="ui-select"><select name="flow"><option value="rows">Por linhas</option><option value="columns">Por colunas</option></select></span></label>
<label class="ui-field"><span>Colunas</span><input class="ui-input" name="columns" type="number" min="1" max="${MAX_GRID}"></label>
<label class="ui-field"><span>Linhas</span><input class="ui-input" name="rows" type="number" min="1" max="${MAX_GRID}"></label>
<label class="ui-field"><span class="x-label">Margem direita (px)</span><input class="ui-input" name="anchorX" type="number" min="0" max="2400"></label>
<label class="ui-field"><span class="y-label">Margem superior (px)</span><input class="ui-input" name="anchorY" type="number" min="0" max="1600"></label></div>
<div class="radial ui-card">
<div class="ui-row"><div class="lab">Radial ¼ (canto)<small class="sum-quarter"></small></div><button class="ui-btn sm edit-quarter" title="Abre o radial ¼ já em edição">Editar o radial ¼</button></div>
<div class="ui-row"><div class="lab">Radial inteiro (no cursor)<small class="sum-full"></small></div><button class="ui-btn sm edit-full" title="Abre o radial inteiro já em edição">Editar o radial inteiro</button></div>
<label class="ui-switch" title="Clique da roda do mouse no mapa abre o radial inteiro no cursor; segurar e soltar em cima de um atalho escolhe"><input type="checkbox" name="middle"><i></i>Botão do meio do mouse abre o radial inteiro</label></div>
<p class="hint grid-hint">Com o botão Atalhos, a lista abre a partir do canto: clique fora ou Esc fecha. Desmarque um atalho para escondê-lo; a janela dele ainda abre pela tecla e pelo menu Esc. Margens afastam a HUD de outras janelas.</p>
<p class="hint radial-hint">Nos radiais valem as vagas escolhidas na edição (lápis no radial, ou segure um atalho). A ordem e o ocultar abaixo valem para a grade e para "Sempre aberta"; nos radiais só montam o padrão. A tecla do radial inteiro fica em Esc → Atalhos de teclado.</p>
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
	root.querySelector('.edit-quarter').addEventListener('click', () => { this.remove(); openEdit('quarter'); });
	root.querySelector('.edit-full').addEventListener('click', () => { this.remove(); openEdit('full'); });
	for (const key of ['mode', 'pinOpen', 'middle', 'corner', 'flow', 'columns', 'rows', 'anchorX', 'anchorY']) {
		root.querySelector(`[name="${key}"]`).addEventListener('change', event => {
			const value = key === 'pinOpen' || key === 'middle' ? event.target.checked : ['flow', 'corner', 'mode'].includes(key) ? event.target.value : Number(event.target.value);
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
	const radialMode = mode() === 'radial' || mode() === 'full';
	root.querySelector('.pin-open').hidden = mode() === 'open' || mode() === 'full';
	for (const k of ['flow', 'columns', 'rows']) root.querySelector(`[name="${k}"]`).closest('label').hidden = radialMode;
	root.querySelector('[name="middle"]').checked = prefs.middle !== false;
	root.querySelector('.grid-hint').hidden = radialMode;
	root.querySelector('.radial-hint').hidden = !radialMode;
	if (inMap()) {
		for (const kind of ['quarter', 'full']) {
			const used = slotsOf(kind).filter(Boolean).length, fresh = (prefs.radial?.fresh || []).length;
			root.querySelector(`.sum-${kind}`).textContent = `${used} de ${NSLOTS[kind]} vagas` + (fresh ? ` · ${fresh} ${fresh === 1 ? 'novo' : 'novos'} em Disponíveis` : '');
		}
	}
	for (const key of ['flow', 'anchorX', 'anchorY']) root.querySelector(`[name="${key}"]`).value = active[key];
	root.querySelector('.x-label').textContent = `Margem ${prefs.corner.endsWith('left') ? 'esquerda' : 'direita'} (px)`;
	root.querySelector('.y-label').textContent = `Margem ${prefs.corner.startsWith('top') ? 'superior' : 'inferior'} (px)`;
	root.querySelector('[name="columns"]').value = size.columns;
	root.querySelector('[name="rows"]').value = size.rows;
	root.querySelector('.count').textContent = `${list.filter(entry => !isHidden(entry.id)).length} de ${list.length} atalhos · ${size.columns} colunas × ${size.rows} linhas`;
	if (radialMode && inMap()) {
		const kind = mode() === 'full' ? 'full' : 'quarter';
		root.querySelector('.count').textContent = `Radial ${kind === 'full' ? 'inteiro' : '¼'}: ${slotsOf(kind).filter(Boolean).length} de ${NSLOTS[kind]} vagas`;
	}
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
export default { register, addPanel, layout, update, ordered, area, onLayout };
