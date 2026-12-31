/**
 * UI/Components/NotifyCenter/NotifyCenter.js — central de notificações (épico 30, #423-#426).
 *
 * Uma camada só no <body> com uma coluna no topo central, em faixas fixas de cima para baixo:
 *   carta  (faixa / leque da celebração de carta)   cmini (avisos pequenos e contador de caixas da celebração)
 *   aviso  (screenToast de todas as janelas: MVP nasceu, rank do Bestiário, Álbum...)   loot (o item pego, no lugar do balão nativo)
 * Cada item ocupa o próprio espaço: nada sobrepõe. Avisos além do limite esperam na fila. Durante a lendária (pause) a coluna some
 * e os relógios param. O mouse em cima segura o aviso. A coluna desce para baixo do Alvo do Auto Caça quando ele está no topo.
 * Preferências (Esc → Notificações, CartaConfig.js): por conta no @cdata, espaço "carta" (durações, fila, loot e a celebração).
 *
 *   NotifyCenter.aviso({ icon, title, text, cls, click })   cls: '' (rosa), 'fav' (dourado), 'rank' (verde); icon: texto ou elemento
 *                                   body: elemento no lugar de title/text (CSS dele por addStyle); secs: duração própria (#777)
 *                                   button: 'texto' + action: função = botão à direita do aviso ("Abrir rascunho", "Abrir no Studio", #1300)
 *   NotifyCenter.loot(pkt)          pacote do item pego (ZC_ITEM_PICKUP_ACK); true = tratado (o balão nativo não abre)
 *   NotifyCenter.slot(nome)         contêiner da faixa ('carta', 'cmini', 'aviso', 'loot') para quem desenha a própria peça
 *   NotifyCenter.addStyle(css)      CSS de quem põe peças nos slots (a coluna tem shadow DOM próprio)
 *   NotifyCenter.life(node, s, fim) relógio que respeita a pausa e o mouse em cima; devolve { reset(s), end() }
 *   NotifyCenter.pause(true|false)  a lendária está na tela
 *   NotifyCenter.k()                escala da coluna (zoom): quem anima translate lá dentro divide por ela
 */
import Client from 'Core/Client.js';
import DB from 'DB/DBManager.js';
import Session from 'Engine/SessionStorage.js';
import Preferences from 'Core/Preferences.js';
import UIManager from 'UI/UIManager.js';
import ClientData from 'Plugins/Ragnarok/ClientData.mjs';

// ---------------------------------------------------------------- preferências (por conta)
// mode/volume/wait são da celebração de carta (CartaCelebra). Durações em segundos.
const DEFAULTS = {
	mode: 'full', volume: 70, wait: true,
	dLoot: 4, dAviso: 9, dFaixa: 2, dLeg: 4, dMini: 4,
	maxAviso: 3, loot: 'on', merge: true, hold: true,
};
const LIMITS = { dLoot: [2, 15], dAviso: [3, 30], dFaixa: [1, 10], dLeg: [2, 12], dMini: [2, 15], maxAviso: [1, 5], volume: [0, 100] };
const prefs = Preferences.get('NotifyCenter', { ...DEFAULTS }, 1.0);
for (const [k, v] of Object.entries(DEFAULTS)) if (prefs[k] === undefined) prefs[k] = v;
const clamp = (k, v) => { const [a, b] = LIMITS[k]; return Math.max(a, Math.min(b, Math.round(+v) || DEFAULTS[k])); };
const prefListeners = new Set();
const emitPrefs = () => { for (const fn of prefListeners) { try { fn(); } catch (error) { console.error('[NotifyCenter]', error); } } };
const KEYS = { dLoot: 'dl', dAviso: 'da', dFaixa: 'df', dLeg: 'dg', dMini: 'dm', maxAviso: 'ma' };
ClientData.bind('carta', {
	owner: () => Number(Session.AID) || 0,
	read() {
		const out = { m: prefs.mode === 'new' ? 'n' : prefs.mode === 'chat' ? 'c' : 'f', v: String(prefs.volume | 0), w: prefs.wait ? '1' : '0',
			lo: prefs.loot === 'chat' ? 'c' : 'o', mg: prefs.merge ? '1' : '0', ho: prefs.hold ? '1' : '0' };
		for (const [k, short] of Object.entries(KEYS)) out[short] = String(prefs[k]);
		return out;
	},
	apply(d) {
		if (d.m) prefs.mode = d.m === 'n' ? 'new' : d.m === 'c' ? 'chat' : 'full';
		if (d.v !== undefined && /^\d{1,3}$/.test(d.v)) prefs.volume = clamp('volume', d.v);
		if (d.w !== undefined) prefs.wait = d.w === '1';
		if (d.lo) prefs.loot = d.lo === 'c' ? 'chat' : 'on';
		if (d.mg !== undefined) prefs.merge = d.mg === '1';
		if (d.ho !== undefined) prefs.hold = d.ho === '1';
		for (const [k, short] of Object.entries(KEYS)) if (d[short] !== undefined && /^\d{1,2}$/.test(d[short])) prefs[k] = clamp(k, d[short]);
		prefs.save?.();
		emitPrefs();
	},
});
function setPrefs(values) {
	for (const [k, v] of Object.entries(values)) prefs[k] = LIMITS[k] ? clamp(k, v) : v;
	prefs.save?.();
	ClientData.touch('carta');
	emitPrefs();
	pump();
}

// ---------------------------------------------------------------- camada
const CSS = `
:host{all:initial}
.nc-root{position:fixed;inset:0;pointer-events:none;font:calc(var(--ui-fs) + 1px)/1.45 var(--ui-font);color:var(--ui-tx)}
.nc-col{position:absolute;left:50%;top:var(--top,4vh);transform:translateX(-50%);transition:opacity .3s,top .3s}
.nc-col.paused{opacity:0;visibility:hidden}
.nc-z{zoom:var(--k,1);display:flex;flex-direction:column;align-items:center;gap:8px}
.nc-slot{display:flex;flex-direction:column;align-items:center;gap:8px}
.nc-slot:empty{display:none}
.nc-t{pointer-events:auto;cursor:pointer;position:relative;display:flex;align-items:center;gap:10px;min-width:300px;max-width:560px;padding:9px 16px 9px 12px;overflow:hidden;
 font:var(--ui-fs) var(--ui-font);color:var(--ui-tx);background:var(--ui-menu-bg);border:1px solid var(--ui-line-2);border-radius:min(9px, var(--ui-r-max, 99px));box-shadow:0 0 18px color-mix(in srgb, var(--ui-trait) 40%, transparent),0 6px 18px #000a;animation:nc-in .35s ease-out}
.nc-t.fav{border-color:var(--ui-line-2);box-shadow:0 0 20px color-mix(in srgb, var(--ui-gold) 47%, transparent),0 6px 18px #000a}
.nc-t.rank{border-color:var(--ui-line-2);background:var(--ui-menu-bg);box-shadow:0 0 20px color-mix(in srgb, var(--ui-ok) 40%, transparent),0 6px 18px #000a}
.nc-t .ic{flex:none;font-size:calc(var(--ui-fs) + 9px);color:var(--ui-trait);display:grid;place-items:center}.nc-t.fav .ic{color:var(--ui-gold)}.nc-t.rank .ic{color:var(--ui-ok)}
.nc-t .ic canvas,.nc-t .ic img{width:56px;height:56px}
.nc-t b{display:block;color:var(--ui-gold);font:bold calc(var(--ui-fs) + 1px) var(--ui-font)}
.nc-t small{display:block;color:var(--ui-tx-2);font-size:calc(var(--ui-fs) - 2px);margin-top:1px}
.nc-t .nc-btn{flex:none;margin-left:4px;padding:5px 12px;border:1px solid var(--ui-line-2);border-radius:min(7px, var(--ui-r-max, 99px));background:var(--ui-ac);color:var(--ui-on-ac);font:bold var(--ui-fs) var(--ui-font);cursor:pointer}
.nc-bar{position:absolute;left:0;bottom:0;height:2px;width:100%;background:currentColor;opacity:.3;transform-origin:0 50%;pointer-events:none}
.nc-t .nc-bar{color:var(--ui-trait)}.nc-t.fav .nc-bar{color:var(--ui-gold)}.nc-t.rank .nc-bar{color:var(--ui-ok)}
.nc-out{animation:nc-out .45s ease-in forwards !important}
@keyframes nc-in{from{opacity:0;transform:translateY(-14px) scale(.97)}}
@keyframes nc-out{to{opacity:0;transform:translateY(-10px)}}
.nc-loot{position:relative;display:flex;flex-direction:column;gap:3px;min-width:260px;max-width:420px;padding:7px 12px 9px;border-radius:min(9px, var(--ui-r-max, 99px));overflow:hidden;
 background:var(--ui-menu-bg);border:1px solid var(--ui-line-2);box-shadow:0 6px 18px #000a;color:var(--ui-tx-2);animation:nc-in .3s ease-out;font:var(--ui-fs) var(--ui-font)}
.nc-loot .hd{display:flex;justify-content:space-between;gap:16px;font:bold calc(var(--ui-fs) - 2px) var(--ui-font);letter-spacing:.08em;text-transform:uppercase;color:var(--ui-tx-2)}
.nc-loot .row{display:flex;align-items:center;gap:8px;color:var(--ui-tx);animation:nc-in .25s ease-out;white-space:nowrap}
.nc-loot .row img{width:24px;height:24px;flex:none;image-rendering:pixelated}
.nc-loot .row .nm{overflow:hidden;text-overflow:ellipsis;max-width:300px}
.nc-loot .row .q{margin-left:auto;padding-left:10px;font-weight:bold;color:var(--ui-gold)}
.nc-loot .row.pop .q{animation:nc-pop .35s ease-out}
@keyframes nc-pop{40%{transform:scale(1.5);color:var(--ui-tx)}}
.nc-loot .more{font-size:calc(var(--ui-fs) - 2px);color:var(--ui-tx-2)}
.nc-loot .more:empty{display:none}
`;
const EMPTY = 'data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==';
let host = null, root = null, col = null, zoomer = null;
const slots = {}, styles = [];
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

let K = 1;
function size() {
	K = Math.min(1, window.innerHeight / 700, (window.innerWidth - 40) / 1000);
	root?.style.setProperty('--k', K);
}
function ensure() {
	if (host?.isConnected) return;
	host = document.createElement('div');
	host.id = 'NotifyCenter';
	host.setAttribute('data-ui-touch', '');
	// abaixo da camada da celebração (2147482800: partículas e lendária por cima) e do cursor do jogo
	host.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;z-index:2147482700;pointer-events:none';
	globalThis.__uiTheme?.surface(host);   // tema: segue a opção "Tooltips e avisos" (épico 33)
	const sh = host.attachShadow({ mode: 'open' }), st = el('style');
	st.textContent = CSS + styles.join('\n');
	root = el('div', 'nc-root');
	col = el('div', 'nc-col');
	zoomer = el('div', 'nc-z');
	for (const name of ['carta', 'cmini', 'aviso', 'loot']) zoomer.append(slots[name] = el('div', `nc-slot nc-${name}`));
	col.append(zoomer); root.append(col); sh.append(st, root);
	for (const type of ['mousedown', 'mouseup', 'click', 'contextmenu', 'touchstart', 'touchend']) root.addEventListener(type, e => e.stopPropagation());
	document.body.append(host);
	if (!document.getElementById('hovercard-cursor-css')) {
		const top = document.createElement('style');
		top.id = 'hovercard-cursor-css';
		top.textContent = 'body > .cursor { z-index: 2147483646 !important; }';
		document.head.append(top);
	}
	size();
	place();
}
window.addEventListener('resize', () => { if (host) { size(); place(); } });
function addStyle(css) {
	if (styles.includes(css)) return;
	styles.push(css);
	const st = host?.shadowRoot?.querySelector('style');
	if (st) st.textContent = CSS + styles.join('\n');
}
function slot(name) { ensure(); return slots[name]; }
/** Topo da coluna: abaixo do Alvo do Auto Caça quando ele está visível no topo. */
function place() {
	if (!col) return;
	let top = Math.round(window.innerHeight * 0.04);
	try {
		const alvo = UIManager.getComponent('AlvoWidget');
		const box = alvo?.__active && alvo._host?.isConnected ? alvo._host.getBoundingClientRect() : null;
		const shown = box && box.height > 0 && !alvo.getRoot?.()?.querySelector('#AlvoWidget.off');
		if (shown && box.top < window.innerHeight * 0.3) top = Math.max(top, Math.round(box.bottom + 8));
	} catch { /* sem Alvo */ }
	if (col.style.getPropertyValue('--top') !== `${top}px`) col.style.setProperty('--top', `${top}px`);
}

// ---------------------------------------------------------------- relógios (param na lendária e com o mouse em cima)
const lives = new Set();
let paused = 0, last = performance.now(), ticker = 0;
function tick() {
	const now = performance.now(), dt = now - last;
	last = now;
	place();
	for (const t of [...lives]) {
		if (!t.node.isConnected) { lives.delete(t); continue; }
		if (paused || (t.hover && prefs.hold)) continue;
		t.left -= dt;
		if (t.bar) t.bar.style.transform = `scaleX(${Math.max(0, t.left / t.total)})`;
		if (t.left <= 0) t.end();
	}
	if (!lives.size && !queue.length) { clearInterval(ticker); ticker = 0; }
}
function life(node, secs, done, { bar = true } = {}) {
	const t = { node, total: secs * 1000, left: secs * 1000, hover: false, bar: null, finished: false };
	if (bar) { t.bar = el('i', 'nc-bar'); node.append(t.bar); }
	node.addEventListener('mouseenter', () => { t.hover = true; });
	node.addEventListener('mouseleave', () => { t.hover = false; });
	t.reset = s => { t.total = t.left = s * 1000; };
	t.end = () => {
		if (t.finished) return;
		t.finished = true;
		lives.delete(t);
		node.classList.add('nc-out');
		setTimeout(() => { node.remove(); try { done?.(); } catch (error) { console.error('[NotifyCenter]', error); } pump(); }, 450);
	};
	lives.add(t);
	if (!ticker) { last = performance.now(); ticker = setInterval(tick, 100); }
	return t;
}
function pause(on) {
	paused = Math.max(0, paused + (on ? 1 : -1));
	ensure();
	col.classList.toggle('paused', paused > 0);
	last = performance.now();
	if (!paused) pump();
}

// ---------------------------------------------------------------- avisos (screenToast) com fila
const queue = [];
function aviso(spec) {
	ensure();
	queue.push(spec || {});
	pump();
	if (!ticker) { last = performance.now(); ticker = setInterval(tick, 100); }
}
function pump() {
	if (!slots.aviso || paused) return;
	while (queue.length && slots.aviso.querySelectorAll('.nc-t:not(.nc-out)').length < prefs.maxAviso) {
		const { icon, title = '', text = '', cls = '', click, body: custom, secs, button, action } = queue.shift();
		const t = el('div', `nc-t ${cls}`.trim()), mark = el('span', 'ic'), body = el('div');
		if (icon instanceof Node) mark.append(icon); else mark.textContent = icon ?? '';
		if (custom instanceof Node) body.append(custom); else body.append(el('b', '', esc(title)), el('small', '', esc(text)));
		t.append(mark, body);
		if (button) {   // o clique segue para o aviso, que fecha
			const b = el('button', 'nc-btn', esc(button));
			b.addEventListener('click', () => { try { action?.(); } catch (error) { console.error('[NotifyCenter]', error); } });
			t.append(b);
		}
		const handle = life(t, secs > 0 ? secs : prefs.dAviso);
		t.addEventListener('click', () => { handle.end(); try { click?.(); } catch (error) { console.error('[NotifyCenter]', error); } });
		slots.aviso.append(t);
	}
}

// ---------------------------------------------------------------- loot (no lugar do balão nativo ItemObtain)
let lootCard = null;
const MAX_ROWS = 5;
function itemText(pkt) {
	try {
		const div = document.createElement('div');
		div.innerHTML = DB.getItemName(pkt, { showItemSlots: false, showItemOptions: false });
		return div.textContent || `Item #${pkt.ITID}`;
	} catch { return `Item #${pkt.ITID}`; }
}
function loot(pkt) {
	try {
		if (prefs.loot === 'chat') return true;   // só a linha do chat (o nativo já a escreve)
		ensure();
		const qty = Math.max(1, pkt.count | 0), name = itemText(pkt);
		if (!lootCard?.node.isConnected) {
			const node = el('div', 'nc-loot', '<div class="hd"><span>Loot</span><span class="tot"></span></div><div class="rows"></div><div class="more"></div>');
			slots.loot.append(node);
			lootCard = { node, rows: new Map(), total: 0, life: life(node, prefs.dLoot, () => { if (lootCard?.node === node) lootCard = null; }) };
		}
		const c = lootCard;
		c.total += qty;
		c.life.reset(prefs.dLoot);
		const key = prefs.merge ? `${pkt.ITID}:${pkt.IsIdentified ? 1 : 0}:${pkt.RefiningLevel | 0}` : `${pkt.ITID}:${Math.random()}`;
		let row = c.rows.get(key);
		if (row) {
			row.q += qty;
			row.el.querySelector('.q').textContent = `×${row.q}`;
			row.el.classList.remove('pop'); void row.el.offsetWidth; row.el.classList.add('pop');
		} else {
			const r = el('div', 'row', `<img src="${EMPTY}"><span class="nm">${esc(name)}</span><span class="q">×${qty}</span>`);
			row = { el: r, q: qty };
			c.rows.set(key, row);
			const info = DB.getItemInfo(pkt.ITID), res = pkt.IsIdentified ? info?.identifiedResourceName : info?.unidentifiedResourceName;
			if (res) Client.loadFile(`${DB.INTERFACE_PATH}item/${res}.bmp`, url => { if (url) r.querySelector('img').src = url; });
		}
		c.node.querySelector('.rows').append(row.el);   // o mais recente embaixo
		const rows = [...c.node.querySelectorAll('.row')];
		let hidden = 0;
		rows.forEach((r, i) => { const h = i < rows.length - MAX_ROWS; r.style.display = h ? 'none' : ''; if (h) hidden++; });
		c.node.querySelector('.more').textContent = hidden ? `+${hidden} outros itens` : '';
		c.node.querySelector('.tot').textContent = `${c.total} ${c.total > 1 ? 'itens' : 'item'}`;
		return true;
	} catch (error) {
		console.error('[NotifyCenter] loot', error);
		return false;   // o balão nativo abre
	}
}

/** Saiu do jogo: nada fica pendurado. */
function reset() {
	queue.length = 0; lives.clear(); paused = 0; lootCard = null;
	clearInterval(ticker); ticker = 0;
	if (host) { host.remove(); host = null; root = null; col = null; for (const k of Object.keys(slots)) delete slots[k]; }
}

export default {
	DEFAULTS, LIMITS, prefs, setPrefs,
	onPrefs: fn => { prefListeners.add(fn); return () => prefListeners.delete(fn); },
	ensure, slot, addStyle, life, pause, aviso, loot, reset,
	k: () => K,
	isPaused: () => paused > 0,
};
