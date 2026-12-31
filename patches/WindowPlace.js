/**
 * UI/WindowPlace.js — posição das janelas quando a tela muda de tamanho (épico 41, #582-#586, #588).
 *
 * Um módulo para todas as janelas arrastáveis, ligado ao GUIComponent e ao UIManager por scripts/mochila/posicoes.py:
 *   - GUIComponent._fixPositionOverflow (fim do append, show, toggle): place() põe a janela pela âncora, antes do
 *     fitToViewport/ClampToViewport, que continuam pondo dentro da tela o que não couber (sem gravar nada);
 *   - UIManager.fixResizeOverflow (Renderer.resize: trocar de monitor, maximizar, arrastar a borda da janela do jogo): idem;
 *   - laço do arraste: dragging() desenha a guia (linha até a referência e rótulo);
 *   - fim do arraste: dragStop() grava a âncora (geral e da tela atual).
 * Só o jogador grava posição: arrastar, ou redimensionar a janela pela pega (tamanho mudou com o ponteiro apertado nela).
 * Ajuste automático (clamp, encolher, conteúdo que cresce) nunca grava (#583).
 *
 * Tamanho por tela (#1362), só para widget redimensionável, que se oferece com
 *   component.placeSize = { get: () => ({ c, r }), set: size => { ...põe o tamanho e grava na preferência dele... } }
 * e chama WindowPlace.sizeChanged(component) sempre que o jogador muda o tamanho (pega, botão, atalho). O conteúdo é do widget;
 * `get` devolve sempre os mesmos campos na mesma ordem. Janela comum não usa isto: numa tela menor ela só encolhe até caber.
 *
 * Tamanho em % (#1753): `scale(nome)` e `setScale(nome, %)` guardam o que o jogador escolheu para cada widget, por tela, e quem
 * desenha é o UI/UIScale.js (camada `setChosen`, à parte do fator dos mods). Na troca de tela os tamanhos mudam antes de qualquer
 * janela ser medida. A lista de widgets, o menu e os textos são do UI/WidgetSize.js. Vale também com "Posição fixa".
 *
 * As janelas continuam gravando o próprio x/y como antes; com "Posição fixa" (Posicoes.on = false) este módulo não faz nada.
 * Contas e regras: UI/WindowPlaceMath.js e ro-source/POSICOES-PROJECT.md. Guia: UI-PADROES.md → "Posição das janelas".
 */
import Preferences from 'Core/Preferences.js';
import { phoneLayout, geometryKey } from 'Plugins/Ragnarok/LayoutProfile.mjs';
import ClampToViewport from 'UI/ClampToViewport.js';
import UIScale from 'UI/UIScale.js';
import {
	validAnchor, anchorOf, placeOf, anchorFor, recordMove, recordSize, sizeFor, scalesFor, recordScale, rememberScreen, migrateFrom, normalize, screenKey, nearestScreen, anchorText, parseKey
} from 'UI/WindowPlaceMath.js';

/**
 * Janelas que não lembram posição: abrem perto do mouse, no centro ou onde o jogo manda a cada vez (diálogos, NPC,
 * informação de item). Levantadas em 2026-12-14: arrastáveis do src/UI/Components sem posição salva. Uma janela nova pode
 * sair por conta própria com `component.placement = false`.
 */
const SKIP = new Set([
	'CardIllustration', 'CartaConfig', 'CartDecoration', 'ChangeCart', 'Enchant', 'EnchantGrade', 'Escape', 'GuildCompanion',
	'InputBox', 'ItemCompare', 'ItemInfo', 'ItemPreview', 'ItemReform', 'ItemSelection', 'LaphineSys', 'LaphineUpg',
	'MakeArrowSelection', 'MakeModelMessage', 'MakeItemSelection', 'Navigation', 'NpcBox', 'NpcMenu', 'PackageSelection',
	'PartyHelper', 'PartyMemberExternal', 'PincodeWindow', 'Refine', 'RefineWeaponSelection', 'Sense', 'SkillDescription',
	'StoreSearch', 'TooltipConfig', 'Trade', 'VendingModelMessage', 'WinList', 'WinPrompt', 'WinPopup', 'WinError', 'WinMsg',
]);
/** Clones e famílias: cada um abre num lugar (WhisperBox) ou é tela de antes do jogo. */
const SKIP_PREFIX = /^(WhisperBox|ItemInfo|CardIllustration|CharCreate|Win(Popup|Error|Prompt|Msg))/;

/** Onde a posição antiga de cada janela está salva, quando não é `<nome>.x/y` (migração, #584). */
const SAVED = {
	CacadasMvpTracker: ['CacadasMvp', 'x', 'y'],
	GuiaQuestsWidget: ['GuiaQuestsWindow', 'boardX', 'boardY'],
};

const state = normalize(Preferences.get(phoneLayout ? 'ragnarok:phone:Posicoes' : 'Posicoes', {}, 1.0));
const listeners = new Set();
function save() {
	state.save?.();
	for (const fn of listeners) { try { fn(); } catch (e) { console.error('[WindowPlace]', e); } }
}

let screen = [window.innerWidth, window.innerHeight];
const hosts = new WeakMap();   // host → componente, para o ResizeObserver e o ponteiro
const seen = new WeakSet();    // componentes já posicionados nesta sessão (migração lê a tela, não o salvo)
const waiting = new WeakSet(); // na página, mas ainda sem tamanho (conteúdo escondido até o servidor responder): falta pôr (#1509)
const grown = new Set();       // mudaram de tamanho com o ponteiro apertado neles (pega de redimensionar)
let downHost = null;

const visible = host => !!host?.isConnected && host.style.display !== 'none';
/** Janela que se põe sozinha por right/bottom/calc/% (lista de quests da HUD: right 50px; AlvoWidget: calc(50% ...)). */
function selfPlaced(host) {
	const st = host?.style;
	if (!st) return false;
	const set = v => v && v !== 'auto';
	return set(st.right) || set(st.bottom) || /calc|%/.test(`${st.left} ${st.top}`);
}
/**
 * Janela de canto preso (`component.placeCorner = 'tr'`, ex.: Resumo da Caça): a âncora é o canto superior direito (um ponto),
 * não a janela inteira. Trocar de tamanho nunca a move (cresce para a esquerda e para baixo) e o conteúdo que cresce não a
 * reposiciona; o resto (guia, lembrança por tela, posição fixa, esquecer) é igual às outras.
 */
const corner = c => c?.placeCorner === 'tr';
/** Canto preso: a referência pode estar abaixo do topo da janela (`component.placeCornerY()` em px de tela), ex.: a barra do
 * Resumo da Caça quando ele cresce para cima e a barra vira rodapé. A âncora fica sempre no canto direito da barra. */
const cornerY = c => (corner(c) && typeof c.placeCornerY === 'function' ? Number(c.placeCornerY()) || 0 : 0);
const eligible = c => !!c && c._isDraggable && c.placement !== false && !SKIP.has(c.name) && !SKIP_PREFIX.test(c.name || '')
	&& !selfPlaced(c._host);

// ------------------------------------------------------------------ migração (#584)

/** A posição antiga da janela: a salva (antes do clamp da própria janela) ou, já vista nesta sessão, a da tela. */
function savedOf(c, rect) {
	const host = c._host;
	let x, y, magnet = null;
	if (!seen.has(c)) {
		const [key, fx, fy] = SAVED[c.name] || [c.name, 'x', 'y'];
		let data = null;
		try { data = JSON.parse(localStorage.getItem(geometryKey(key, { x: 0, y: 0 })) || 'null'); } catch { /* chave estragada: usa a tela */ }
		if (data && typeof data === 'object') {
			x = data[fx]; y = data[fy];
			if ('magnet_left' in data) magnet = { TOP: !!data.magnet_top, BOTTOM: !!data.magnet_bottom, LEFT: !!data.magnet_left, RIGHT: !!data.magnet_right };
		}
	}
	// x = -1 é "centralizar" em algumas janelas; sem número salvo vale onde a janela se pôs
	if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0) {
		x = parseFloat(host.style.left); y = parseFloat(host.style.top);
		if (!Number.isFinite(x) || !Number.isFinite(y)) { x = rect.left; y = rect.top; }
		magnet = null;
	}
	return { x, y, w: rect.width, h: rect.height, magnet };
}

function migrate(c, rect, W, H) {
	let saved = savedOf(c, rect);
	if (corner(c)) saved = { ...saved, x: saved.x + saved.w, y: saved.y + cornerY(c), w: 0, h: 0, magnet: null };
	const monitor = [window.screen?.availWidth || 0, window.screen?.availHeight || 0];
	const { anchor, screen: from, other } = migrateFrom(saved, [W, H], monitor);
	if (!state.legado[c.name]) state.legado[c.name] = { x: Math.round(saved.x), y: Math.round(saved.y), tela: other ? from : [W, H] };
	if (state.porTela) rememberScreen(state, other ? screenKey(...from) : nearestScreen(state.telas, W, H) || screenKey(W, H), c.name, anchor);
	state.geral[c.name] = anchor;
	save();
	return anchor;
}

// ------------------------------------------------------------------ tamanho por tela (#1362)

const sized = new Set();   // widgets redimensionáveis já vistos nesta sessão

/** Devolve ao widget o tamanho que ele tinha nesta tela. Antes de pôr pela âncora, que mede a janela. */
function restoreSize(c, W, H) {
	if (!c.placeSize || c._cancelDrag || downHost === c._host) return;   // arrastando ou redimensionando: quem manda é o jogador
	sized.add(c);
	const found = sizeFor(state, c.name, c.placeSize.get(), W, H);
	if (found?.stored) save();
	else if (found) c.placeSize.set(found.apply);
}

/** Tela que acabou de nascer: guarda também o tamanho dos outros widgets, senão ela só os teria na próxima vez que aparecessem. */
function rememberSizes(c) {
	const [W, H] = screen;
	if (!state.porTela) return;
	if (c.placeSize) { sized.add(c); recordSize(state, c.name, c.placeSize.get(), W, H); }
	for (const other of sized) if (other !== c && other.__active) sizeFor(state, other.name, other.placeSize.get(), W, H);
}

/** O jogador mudou o tamanho de um widget (pega, botão ou atalho). */
function sizeChanged(c) {
	if (!state.on || !state.porTela || !c?.placeSize || !eligible(c)) return;
	rememberSizes(c);
	save();
}

// ------------------------------------------------------------------ tamanho em % de cada widget (#1753)

/** Desenha os widgets com os tamanhos desta tela. Devolve os componentes na página que mudaram. */
function applyScales() {
	return UIScale.setChosen(Object.fromEntries(Object.entries(scalesFor(state, ...screen)).map(([name, n]) => [name, n / 100])));
}
/** Tela atual; se mudou, os tamanhos dela valem antes de qualquer janela ser medida. */
function setScreen(W, H) {
	if (!(Number.isFinite(W) && Number.isFinite(H) && W > 0 && H > 0) || (W === screen[0] && H === screen[1])) return;
	screen = [W, H];
	applyScales();
}
/** Tamanhos mudaram de uma vez (outra opção, tela esquecida): aplica e põe cada widget no lugar dele. */
function refreshScales() { for (const c of applyScales()) c._fixPositionOverflow?.(); }

/**
 * O jogador escolheu o tamanho de um widget. Ele cresce ou encolhe preso à borda ou ao centro em que está: pela âncora lembrada ou,
 * em quem não tem uma ("Posição fixa", quadros que guardam o próprio lugar), pela referência mais próxima de onde está agora.
 */
function setScale(name, value) {
	const [W, H] = screen, was = scalesFor(state, W, H)[name] ?? 100;
	const list = UIScale.mounted(name).map(c => ({ c, own: c._isDraggable && visible(c._host) && !(state.on && eligible(c)) }));
	for (const m of list) if (m.own) m.at = currentAnchor(m.c, W, H).anchor;
	const now = recordScale(state, name, value, W, H);
	if (now === was) { save(); return now; }
	applyScales();
	for (const { c, own, at } of list) {
		if (own) {
			const r = c._host.getBoundingClientRect(), size = corner(c) ? [0, 0] : [r.width, r.height];
			let [x, y] = placeOf(at, ...size, W, H);
			if (corner(c)) { x -= r.width; y -= cornerY(c); }
			c._host.style.left = `${x}px`;
			c._host.style.top = `${y}px`;
			ClampToViewport(c._host, W, H);
			c.onDragStop?.({}, { moved: true, cancelled: false });   // é assim que ele guarda o próprio lugar
		} else c._fixPositionOverflow?.();
	}
	save();
	return now;
}
applyScales();

// ------------------------------------------------------------------ pôr na tela

/** Põe a janela pela âncora (sem gravar). Devolve a âncora usada, ou null. */
function place(c, W, H) {
	setScreen(W, H);
	[W, H] = screen;
	if (!eligible(c)) return null;
	const host = c._host;
	if (state.on) restoreSize(c, W, H);
	if (!visible(host)) return null;
	watch(c);
	if (!state.on) { seen.add(c); return null; }
	const rect = host.getBoundingClientRect();
	if (!rect.width || !rect.height) { waiting.add(c); return null; }   // o ResizeObserver põe assim que ela aparecer
	waiting.delete(c);
	const found = anchorFor(state, c.name, W, H);
	const anchor = found ? found.anchor : migrate(c, rect, W, H);
	seen.add(c);
	if (!anchor) return null;
	let [x, y] = corner(c) ? placeOf(anchor, 0, 0, W, H) : placeOf(anchor, rect.width, rect.height, W, H);
	if (corner(c)) { x -= rect.width; y -= cornerY(c); }   // o ponto é o canto direito da referência: a janela fica à esquerda dele
	host.style.left = `${x}px`;
	host.style.top = `${y}px`;
	return anchor;
}

/** De novo, já com o clamp (conteúdo mudou de tamanho, opção mudou). */
function reapply(c) {
	const [W, H] = screen;
	const a = place(c, W, H);
	if (a) ClampToViewport(c._host, W, H, c.magnet);
}

// ------------------------------------------------------------------ tamanho que muda (#583)

const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(entries => {
	for (const entry of entries) {
		const host = entry.target, c = hosts.get(host);
		if (!c || !host.isConnected) { ro.unobserve(host); hosts.delete(host); continue; }   // de volta à página, place() observa de novo
		if (waiting.has(c)) {   // apareceu agora (ex.: a barra do Grupo, que nasce escondida): antes de ser desenhada, vai para o lugar dela
			if (!c._cancelDrag) c._fixPositionOverflow();
			continue;
		}
		if (c._cancelDrag || !state.on || corner(c)) continue;   // sendo arrastada, desligado, ou canto preso (cresce sem andar)
		if (downHost === host) { grown.add(c); continue; } // o jogador redimensiona pela pega: grava ao soltar
		const found = anchorFor(state, c.name, ...screen);
		if (found && (found.anchor.h !== 'L' || found.anchor.v !== 'T')) reapply(c); // presa à direita/base/centro: segue a borda
	}
}) : null;

function watch(c) {
	if (hosts.has(c._host)) return;
	hosts.set(c._host, c);
	ro?.observe(c._host);
}

function topHost(path) {
	for (const node of path) if (hosts.has(node)) return node;
	return null;
}
window.addEventListener('pointerdown', ev => { downHost = topHost(ev.composedPath?.() || []); }, true);
function pointerEnd() {
	downHost = null;
	if (!grown.size) return;
	const list = [...grown];
	grown.clear();
	for (const c of list) if (!c._cancelDrag && visible(c._host)) record(c);
}
window.addEventListener('pointerup', pointerEnd, true);
window.addEventListener('pointercancel', pointerEnd, true);

// ------------------------------------------------------------------ arrastar

/** Âncora da janela onde ela está agora (left/top: durante a animação do gridSnap o retângulo ainda anda). */
function currentAnchor(c, W, H) {
	const host = c._host, rect = host.getBoundingClientRect();
	let x = parseFloat(host.style.left), y = parseFloat(host.style.top);
	if (!Number.isFinite(x)) x = rect.left;
	if (!Number.isFinite(y)) y = rect.top;
	const anchor = corner(c) ? anchorOf(x + rect.width, y + cornerY(c), 0, 0, W, H) : anchorOf(x, y, rect.width, rect.height, W, H);
	return { anchor, x, y, w: rect.width, h: rect.height };
}

function record(c) {
	if (!state.on || !eligible(c)) return;
	const [W, H] = screen;
	recordMove(state, c.name, currentAnchor(c, W, H).anchor, W, H);
	rememberSizes(c);
	save();
}

/** Fim do arraste (GUIComponent, depois do onDragStop da janela). */
function dragStop(c, ok, W, H) {
	guide(null);
	setScreen(W, H);
	if (!ok) return;
	seen.add(c);
	watch(c);
	queueMicrotask(() => record(c)); // depois do gridSnap, que acerta left/top logo após o onDragStop
}

// ------------------------------------------------------------------ guia ao arrastar (#588)

let guideHost = null, guideRoot = null;
const GUIDE_CSS = `
:host{position:fixed;inset:0;pointer-events:none;z-index:2147482900}
.l{position:absolute;background:var(--ui-ac);box-shadow:0 0 0 1px color-mix(in srgb,var(--ui-bg) 60%,transparent);opacity:.9}
.t{position:absolute;padding:2px 8px;border-radius:10px;background:var(--ui-ac);color:var(--ui-on-ac);
  font:600 calc(var(--ui-fs) - 2px) var(--ui-font);white-space:nowrap;box-shadow:var(--ui-shadow-sm)}`;
function guide(c) {
	if (!c || !state.on || !state.guia || !eligible(c) || !visible(c._host)) {
		if (guideHost) guideHost.style.display = 'none';
		return;
	}
	if (!guideHost?.isConnected) {
		guideHost = document.createElement('div');
		guideHost.setAttribute('data-window-place-guide', '');
		guideRoot = guideHost.attachShadow({ mode: 'open' });
		document.body.append(guideHost);
	}
	guideHost.style.display = '';
	const [W, H] = screen;
	let { anchor: a, x, y, w, h } = currentAnchor(c, W, H);
	if (corner(c)) { x += w; y += cornerY(c); w = 0; h = 0; }   // as linhas saem do canto da referência
	const cx = x + w / 2, cy = y + h / 2, parts = [];
	const line = (l, t, lw, lh) => parts.push(`<i class="l" style="left:${l}px;top:${t}px;width:${Math.max(2, lw)}px;height:${Math.max(2, lh)}px"></i>`);
	if (a.h === 'L') line(0, cy, x, 2); else if (a.h === 'R') line(x + w, cy, W - x - w, 2); else line(Math.min(cx, W / 2), cy, Math.abs(cx - W / 2), 2);
	if (a.v === 'T') line(cx, 0, 2, y); else if (a.v === 'B') line(cx, y + h, 2, H - y - h); else line(cx, Math.min(cy, H / 2), 2, Math.abs(cy - H / 2));
	const tx = Math.max(4, Math.min(cx - 70, W - 190)), ty = y > 34 ? y - 28 : Math.min(H - 26, y + h + 6);
	parts.push(`<span class="t" style="left:${tx}px;top:${ty}px">${anchorText(a)}</span>`);
	guideRoot.innerHTML = `<style>${GUIDE_CSS}</style>${parts.join('')}`;
}
/** Laço do arraste (GUIComponent, a cada quadro em que a janela andou). */
function dragging(c) { guide(c); }

// ------------------------------------------------------------------ API da janela "Janelas na tela" (#587)

const WindowPlace = {
	state,
	place,
	reapply,
	dragging,
	dragStop,
	sizeChanged,
	eligible,
	setScreen,
	setScale,
	/** O tamanho escolhido para um widget nesta tela, em % (100 = o de fábrica). */
	scale: name => scalesFor(state, ...screen)[name] ?? 100,
	anchorText,
	/** Tamanho da área do jogo da última vez que uma janela foi posta. */
	screen: () => [...screen],
	/** A tela lembrada que vale agora, ou null. */
	currentScreen: () => (state.porTela ? nearestScreen(state.telas, ...screen) : null),
	/** Telas lembradas, da usada há menos tempo para a mais antiga: [{ key, w, h, n, usada }]. */
	screens: () => Object.entries(state.telas)
		.map(([key, t]) => ({ key, w: parseKey(key)[0], h: parseKey(key)[1], n: Object.keys(t.janelas).length, usada: t.usada }))
		.sort((p, q) => q.usada - p.usada),
	/** Liga/desliga uma opção: on (âncora × posição fixa), porTela, guia. */
	set(changes) {
		for (const k of ['on', 'porTela', 'guia']) if (typeof changes?.[k] === 'boolean') state[k] = changes[k];
		refreshScales();
		save();
	},
	/**
	 * Copia o que é de tamanho destes widgets (`placeSize` e o tamanho em %) da tela de agora para as outras lembradas (#1759). A posição de cada
	 * tela fica. Devolve quantas telas mudaram.
	 */
	shareSize(names) {
		const key = state.on && state.porTela ? nearestScreen(state.telas, ...screen) : null, from = key && state.telas[key];
		if (!from) return 0;
		const others = Object.entries(state.telas).filter(([k]) => k !== key);
		for (const name of names) {
			const size = from.tamanhos[name], scale = from.escalas[name];
			for (const [, t] of others) {
				if (size) t.tamanhos[name] = structuredClone(size);
				if (scale) t.escalas[name] = scale; else delete t.escalas[name];
			}
			if (scale) state.escalas[name] = scale; else delete state.escalas[name];
		}
		save();
		return others.length;
	},
	/** A posição de `name` passa a ser esta âncora em todas as telas lembradas e nas novas. Quem chama põe a janela no lugar. Devolve quantas outras telas mudaram. */
	shareAnchor(name, anchor) {
		if (!state.on || !validAnchor(anchor)) return 0;
		const all = Object.values(state.telas);
		for (const t of all) t.janelas[name] = { ...anchor };
		state.geral[name] = { ...anchor };
		save();
		return Math.max(0, all.length - 1);
	},
	/** Esquece uma tela lembrada (a âncora geral fica). */
	forget(key) { delete state.telas[key]; refreshScales(); save(); },
	/**
	 * Esquece tudo o que foi lembrado (âncoras e telas). Cada janela recalcula a âncora a partir de onde está agora
	 * (aberta) ou da posição que ela mesma salvou. O `legado` (posições de antes do épico 41) fica.
	 */
	forgetAll() {
		state.escalas = { ...scalesFor(state, ...screen) };   // os tamanhos não são posição: ficam os que estão na tela
		state.geral = {}; state.telas = {};
		save();
	},
	/** Avisado a cada mudança (para a janela redesenhar). Devolve a função que desliga. */
	onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
};
globalThis.__windowPlace = WindowPlace;   // leitura pelo tools/jogo.mjs e por arquivo nativo sem import
export default WindowPlace;
