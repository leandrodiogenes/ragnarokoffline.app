/**
 * UI/Components/Tooltips/HoverCard.js — caixa comum dos tooltips de monstro e de mapa (#371, #375).
 *
 * Duas caixas num shadow root no <body>, acima de todas as janelas (o ItemTooltip fica ainda acima):
 *  - a "viva": não pega o mouse; segue o cursor (ou fica ao lado do elemento, pela opção do Esc → Tooltips);
 *  - a "fixada" (só uma): pega o mouse. Passar o mouse dentro dela abre a viva por cima (monstro, mapa) ou o
 *    tooltip de item ao lado do ícone. Fixar lá dentro troca o conteúdo e guarda o anterior no "← Voltar".
 * Fixar: atalho do Esc → Tooltips (vazio por padrão), clique do meio ou toque longo. Fecha com Esc, ×, clique fora
 * ou o mesmo atalho sem nada embaixo do mouse. Shift mostra o completo (TooltipPrefs).
 *
 * Um tooltip novo (MobTooltip, MapTooltip) nasce com createTip(kind, { selector, idOf }) e cada módulo acrescenta
 * as suas seções (addSection) e etiquetas (addChip). Quem mostra liga com tip.delegate(root, seletor, getId, opts)
 * ou tip.attach(elemento, id, opts). Posição: HoverPlace.placeBoxes, a mesma do ItemTooltip.
 */
import TooltipPrefs from 'UI/Components/Tooltips/TooltipPrefs.js';
import { placeBoxes, arrasto } from 'UI/Components/Tooltips/HoverPlace.js';
import ItemTooltip from 'UI/Components/ItemTooltip/ItemTooltip.js';
import { hotkeyLabel, normalizeHotkey } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';

const TWO_COLUMNS_AT = 650;   // como o ItemTooltip (#307): mais alto que isso vira 2 colunas
const LONG_PRESS = 450;
// O cursor do RO é um <div class="cursor"> de 50x50 desenhado pelo jogo (CursorManager), ponta no canto de cima à esquerda:
// a caixa que segue o mouse abre depois da seta (CURSOR_W à direita, CURSOR_H abaixo), não por cima dela.
const CURSOR_W = 26, CURSOR_H = 30;

export const CSS = `
:host{all:initial}
.hc{position:fixed;left:0;top:0;display:none;width:340px;padding:9px 10px 8px;background:var(--ui-menu-bg);color:var(--ui-tx);border:1px solid var(--ui-line-2);border-radius:min(6px, var(--ui-r-max, 99px));
	box-shadow:0 6px 18px #000a;font:calc(var(--ui-fs) - 1px)/1.35 var(--ui-font);pointer-events:none;box-sizing:border-box;text-align:left}
.hc *{box-sizing:border-box}
.hc.on{display:block}
.hc.wide{width:690px;column-count:2;column-gap:14px;column-rule:1px solid var(--ui-line)}
.hc.wide>.s{break-inside:avoid}.hc.wide>.h,.hc.wide>.chips,.hc.wide>.pbar,.hc.wide>.acts,.hc.wide>.foot{column-span:all}
.h{display:flex;gap:10px;align-items:center}
.pic{flex:none;width:72px;height:72px;border-radius:min(5px, var(--ui-r-max, 99px));background:radial-gradient(circle at 50% 70%,var(--ui-field),var(--ui-panel) 75%);border:1px solid var(--ui-line);display:flex;align-items:center;justify-content:center;overflow:hidden}
.pic canvas{max-width:100%;max-height:100%}.pic img{max-width:100%;max-height:100%;image-rendering:pixelated}.pic.map img{width:100%;height:100%;object-fit:cover}
.pic.none{background:var(--ui-panel)}
.h .n{min-width:0;flex:1}.h b{display:block;font-size:calc(var(--ui-fs) + 0.5px);color:var(--ui-tx)}.h em{display:block;font-style:normal;font-weight:bold;color:var(--ui-gold);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.h .l1{color:var(--ui-gold)}.h .l2{color:var(--ui-tx-2);font-size:calc(var(--ui-fs) - 2px);margin-top:1px}
.badge{display:inline-block;margin-left:6px;padding:0 6px;border-radius:min(8px, var(--ui-r-max, 99px));font:bold calc(var(--ui-fs) - 3px)/15px var(--ui-font);vertical-align:2px}
.badge.mvp{background:var(--ui-ac);color:var(--ui-on-ac);border:1px solid var(--ui-ac)}.badge.boss{background:var(--ui-well);color:var(--ui-gold);border:1px solid var(--ui-line-2)}
.chips{display:flex;flex-wrap:wrap;gap:4px;margin-top:7px}
.chips span{padding:1px 7px;border-radius:9px;border:1px solid var(--ui-line-2);font-size:calc(var(--ui-fs) - 2.5px);color:var(--ui-tx);background:color-mix(in srgb,currentColor 12%,var(--ui-menu-bg));white-space:nowrap}
.chips .here{border-color:var(--ui-line-2);color:var(--ui-ok)}.chips .no{border-color:var(--ui-bad);color:var(--ui-bad)}.chips .mvp{border-color:var(--ui-bad);color:var(--ui-bad)}
.chips .k0{color:var(--ui-info);border-color:var(--ui-line-2)}.chips .k1{color:var(--ui-ok);border-color:var(--ui-line)}.chips .k2{color:var(--ui-warn);border-color:var(--ui-line)}
.chips .tg{border-color:var(--ui-line-2);color:var(--ui-info)}.chips .hunt{border-color:var(--ui-line-2);color:var(--ui-gold)}
.s{margin-top:7px;padding-top:6px;border-top:1px solid var(--ui-line)}
.shi{font-weight:bold;color:var(--ui-gold);margin-right:2px}
.sh{display:flex;justify-content:space-between;align-items:baseline;gap:8px;font-weight:bold;color:var(--ui-gold);margin-bottom:2px}.sh small{font-weight:normal;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2.5px)}
.grid{display:grid;grid-template-columns:auto 1fr auto 1fr;gap:1px 8px;font-size:calc(var(--ui-fs) - 1.5px)}.grid span{color:var(--ui-tx-2)}.grid b{color:var(--ui-tx);font-weight:normal}
.you{display:grid;grid-template-columns:1fr auto;gap:2px 8px;font-size:calc(var(--ui-fs) - 1.5px)}.you span{color:var(--ui-tx)}.you b{font-weight:normal}
.ok{color:var(--ui-ok)!important}.warn{color:var(--ui-gold)!important}.bad{color:var(--ui-bad)!important}
.el{display:inline-block;padding:0 6px;margin:1px 3px 1px 0;border-radius:min(8px, var(--ui-r-max, 99px));font-size:calc(var(--ui-fs) - 2.5px);border:1px solid;background:color-mix(in srgb,currentColor 12%,var(--ui-menu-bg))}
.rk{display:inline-block;min-width:16px;padding:0 4px;border-radius:min(4px, var(--ui-r-max, 99px));font:bold calc(var(--ui-fs) - 2.5px)/15px var(--ui-font);text-align:center;flex:none}
.bar{height:5px;border-radius:3px;background:var(--ui-well);overflow:hidden;margin:3px 0 1px}.bar i{display:block;height:100%;background:var(--ui-ac)}
.row{display:flex;align-items:center;gap:6px;min-height:20px}.row .t{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.row .r{color:var(--ui-gold);white-space:nowrap;font-size:calc(var(--ui-fs) - 1.5px)}.row .m{color:var(--ui-tx-2);font-size:calc(var(--ui-fs) - 2.5px);white-space:nowrap}
.row img.ic,.row canvas.ic{width:22px;height:22px;flex:none;image-rendering:pixelated;object-fit:contain}
.row.card .t{color:var(--ui-tx)}.miss{margin-left:5px;padding:0 5px;border-radius:min(7px, var(--ui-r-max, 99px));font-size:calc(var(--ui-fs) - 3.5px);border:1px solid var(--ui-line-2);color:var(--ui-trait)}.miss.done{border-color:var(--ui-line-2);color:var(--ui-ok)}
.row .star{color:var(--ui-gold)}.row .here,.here{color:var(--ui-ok)}
.mvpst{display:flex;align-items:center;gap:6px;min-height:18px}.dot{display:inline-block;width:8px;height:8px;border-radius:50%;flex:none}
.note{padding:5px 7px;border-left:2px solid var(--ui-line-2);background:var(--ui-panel);color:var(--ui-gold);font-size:calc(var(--ui-fs) - 2px);white-space:pre-wrap}
.more{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2.5px);margin-top:1px}
.wait{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2.5px);font-style:italic}
.foot{margin-top:7px;font-size:calc(var(--ui-fs) - 2.5px);color:var(--ui-tx-3);display:flex;flex-wrap:wrap;gap:4px 10px}
kbd{font:calc(var(--ui-fs) - 3px) var(--ui-font);padding:0 4px;border:1px solid var(--ui-line-2);border-bottom-width:2px;border-radius:min(3px, var(--ui-r-max, 99px));color:var(--ui-tx)}
.icons{display:flex;flex-wrap:wrap;gap:3px;padding-top:4px}.icons div{position:relative;width:30px;height:30px;border:1px solid var(--ui-line);border-radius:min(4px, var(--ui-r-max, 99px));background:var(--ui-tile);display:flex;align-items:center;justify-content:center}
.icons div.card{border-color:var(--ui-line-2)}.icons div.done{opacity:.55}
.icons img{width:24px;height:24px;image-rendering:pixelated}.icons small{position:absolute;right:1px;bottom:-1px;font:bold calc(var(--ui-fs) - 4px) var(--ui-font);color:#fff;text-shadow:0 0 2px #000,0 0 2px #000}
.icons i{position:absolute;left:-2px;top:-5px;padding:0 3px;border-radius:min(6px, var(--ui-r-max, 99px));font:bold calc(var(--ui-fs) - 4.5px)/11px var(--ui-font);font-style:normal;background:var(--ui-ac);color:var(--ui-on-ac);border:1px solid var(--ui-line)}
.icons i.ok{background:var(--ui-ac);color:var(--ui-on-ac)}
.pin [data-tip-mob]:hover,.pin [data-tip-map]:hover,.pin [data-tip-item]:hover{background:var(--ui-tile-h);border-radius:min(3px, var(--ui-r-max, 99px))}
.hc.pin{pointer-events:auto;border-color:var(--ui-line-2);box-shadow:0 0 0 1px var(--ui-ac-line),0 10px 28px #000d;padding-top:0;max-height:calc(100vh - 8px);overflow:auto}
.pbar{display:flex;align-items:center;gap:6px;margin:0 -10px 6px;padding:3px 6px;background:var(--ui-field);border-bottom:1px solid var(--ui-line-2);border-radius:min(6px, var(--ui-r-max, 99px)) min(6px, var(--ui-r-max, 99px)) 0 0;font-size:calc(var(--ui-fs) - 2.5px);color:var(--ui-tx-2);cursor:move;touch-action:none;position:sticky;top:0;z-index:1}
.pbar b{flex:1;font-weight:normal}.pbar button{font:bold calc(var(--ui-fs) - 2px) var(--ui-font);color:var(--ui-tx);background:var(--ui-btn-bg);border:1px solid var(--ui-line-2);border-radius:min(4px, var(--ui-r-max, 99px));padding:1px 7px;cursor:pointer}
.pbar button:hover{background:var(--ui-sel)}
.acts{display:flex;flex-wrap:wrap;gap:4px;margin-top:8px}.acts button{font:calc(var(--ui-fs) - 2px) var(--ui-font);color:var(--ui-tx);background:var(--ui-btn-bg);border:1px solid var(--ui-line-2);border-radius:min(4px, var(--ui-r-max, 99px));padding:3px 8px;cursor:pointer}
.acts button:hover{background:var(--ui-sel)}.acts button:disabled{opacity:.45;cursor:default}
.toast{margin-top:5px;color:var(--ui-ok);font-size:calc(var(--ui-fs) - 2.5px)}.toast.bad{color:var(--ui-bad)}
/* skeleton: o lugar do que ainda está chegando, do mesmo tamanho (nada pula quando o dado chega) */
.sk{display:inline-block;height:9px;width:60%;border-radius:min(3px, var(--ui-r-max, 99px));vertical-align:middle;background:linear-gradient(90deg,var(--ui-field) 25%,var(--ui-tile-h) 37%,var(--ui-field) 63%);background-size:400% 100%;animation:hcsk 1.3s ease infinite}
@keyframes hcsk{0%{background-position:100% 50%}100%{background-position:0 50%}}
.row .sk.ic{width:22px;height:22px;border-radius:min(4px, var(--ui-r-max, 99px))}
.chips span.sk{width:130px;height:17px;border-radius:9px;border:0;padding:0}
.icons .sk{display:block;width:30px;height:30px;border-radius:min(4px, var(--ui-r-max, 99px))}
.rk.sk{width:16px;height:15px;min-width:0;padding:0}
`;

const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

let host = null, live = null, pinBox = null;
let owner = null;   // tip da caixa viva
let cur = null;     // { id, opts, el, rect, root }
let at = null;      // { x, y } do cursor
let pinned = null;  // { tip, id, opts, history: [{ tip, id, opts }] }
let pinAnchor = null;   // { x, y, rect }: onde a fixada nasceu; sai quando o jogador a arrasta ou entra nela
let mouse = { x: 0, y: 0 };
let pinMsg = null;  // { text, bad }
/** Conteúdo de um tooltip dentro de uma janela (embed): sem a caixa flutuante. */
const EMBED_CSS = `
:host{container-type:inline-size;color-scheme:var(--ui-scheme)}
.hc.painel{position:static;width:100%;height:100%;overflow-y:auto;border:0;border-radius:0;box-shadow:none;background:none;pointer-events:auto;scrollbar-width:thin;scrollbar-color:var(--ui-line-2) transparent}
.painel .pic{width:52px;height:52px}
@container (min-width:460px){.painel .cols{column-count:2;column-gap:16px;column-rule:1px solid var(--ui-line)}.painel .s{break-inside:avoid}.painel .h,.painel .chips{column-span:all}}`;
const tips = new Map();   // kind -> tip
const extraCss = [];      // CSS próprio de cada tooltip (addCss), além do comum

function ensure() {
	if (live && host?.isConnected) return;
	host = document.createElement('div');
	host.id = 'HoverCard';
	host.setAttribute('data-ui-touch', '');   // a fixada é interface: o toque nela não anda o personagem
	host.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;z-index:2147482900;pointer-events:none';
	globalThis.__uiTheme?.surface(host);   // tema: segue a opção "Tooltips e avisos" (épico 33)
	const sh = host.attachShadow({ mode: 'open' }), st = el('style');
	st.textContent = CSS + extraCss.join('\n');
	pinBox = el('div', 'hc pin');
	live = el('div', 'hc');
	sh.append(st, pinBox, live);   // a viva por cima da fixada
	document.body.append(host);
	// o cursor do jogo (z-index 9999) fica acima de qualquer tooltip, inclusive o de item
	if (!document.getElementById('hovercard-cursor-css')) {
		const top = document.createElement('style');
		top.id = 'hovercard-cursor-css';
		top.textContent = 'body > .cursor { z-index: 2147483646 !important; }';
		document.head.append(top);
	}
	wirePinBox();
}

/** keepWide: dado chegou no mesmo tooltip; a escolha de 2 colunas não volta atrás (nada pula de lugar). */
function fill(box, nodes, base, keepWide = false) {
	const wasWide = keepWide && (box.dataset.base || '').split(' ').includes('wide');
	box.className = base;
	box.replaceChildren(...nodes);
	box.classList.add('on');
	if (wasWide || box.offsetHeight > Math.min(TWO_COLUMNS_AT, window.innerHeight * 0.6) + (base.includes('pin') ? 30 : 0)) box.classList.add('wide');
	box.dataset.base = box.className;
}
/** Segue o cursor (sem rect) ou fica ao lado do elemento (rect), sem sair da tela. */
function place(box, x, y, rect) {
	if (rect) placeBoxes([box], rect.right, rect.top, 0, rect);
	else placeBoxes([box], x, y, CURSOR_H, { left: x - 8, right: x + CURSOR_W, top: y, width: 0, height: CURSOR_H });
}
function clampPin() {
	const r = pinBox.getBoundingClientRect(), M = 4;
	let left = r.left, top = r.top;
	if (left + r.width > innerWidth - M) left = innerWidth - r.width - M;
	if (top + r.height > innerHeight - M) top = innerHeight - r.height - M;
	pinBox.style.left = `${Math.round(Math.max(M, left))}px`;
	pinBox.style.top = `${Math.round(Math.max(M, top))}px`;
}

function showLive(tip, id, x, y, info) {
	if (arrasto.ativo()) return;   // #1794
	ensure();
	owner = tip; cur = { id, ...info }; at = { x, y };
	fill(live, tip.render(id, info.opts || {}, false), 'hc');
	place(live, x, y, cur.rect);
}
function moveLive(x, y) {
	if (!owner || cur?.rect) return;
	at = { x, y };
	place(live, x, y, null);
}
function hideLive(tip = null) {
	if (!live || (tip && tip !== owner)) return;
	live.classList.remove('on');
	owner = null; cur = null;
}

/** Fixa o que está na viva (ou `what`). Fixar de dentro da fixada troca o conteúdo e guarda o anterior no Voltar. */
function pin(what = owner && cur ? { tip: owner, id: cur.id, opts: cur.opts, el: cur.el, rect: cur.rect } : null) {
	if (!what) return false;
	ensure();
	const fromInside = !!pinned && !!what.el && pinBox.contains(what.el);
	const keep = fromInside ? { left: pinBox.style.left, top: pinBox.style.top } : null;
	const history = fromInside ? [...pinned.history, { tip: pinned.tip, id: pinned.id, opts: pinned.opts }] : [];
	pinned = { tip: what.tip, id: what.id, opts: what.opts || {}, history };
	pinMsg = null;
	hideLive();
	ItemTooltip.hide();
	redrawPin();
	if (keep) { pinAnchor = null; pinBox.style.left = keep.left; pinBox.style.top = keep.top; clampPin(); }
	else {
		// a mesma regra do tooltip (HoverPlace): ao lado do cursor ou do elemento, nunca por cima deles
		pinAnchor = what.rect ? { rect: what.rect } : { x: what.x ?? mouse.x, y: what.y ?? mouse.y };
		placePin();
	}
	return true;
}
/** Fixada recém-criada cresceu (dado chegou, Shift): volta a ficar ao lado do cursor. Arrastada ou com o mouse dentro: só cabe na tela. */
function placePin() {
	if (pinAnchor) place(pinBox, pinAnchor.x || 0, pinAnchor.y || 0, pinAnchor.rect || null);
	else clampPin();
}
function redrawPin(keepWide = false) {
	if (!pinned || !pinBox) return;
	const bar = el('div', 'pbar');
	if (pinned.history.length) {
		const back = el('button', '', '← Voltar');
		back.addEventListener('click', () => { Object.assign(pinned, pinned.history.pop()); pinMsg = null; redrawPin(); placePin(); });
		bar.append(back);
	}
	bar.append(el('b', '', `📌 Fixado${pinned.history.length ? ` · ${pinned.history.length + 1}º nível` : ''}`));
	const close = el('button', '', '×');
	close.title = 'Fechar (Esc)';
	close.addEventListener('click', unpin);
	bar.append(close);
	dragBy(bar);
	const nodes = pinned.tip.render(pinned.id, pinned.opts, true);
	if (pinMsg) nodes.push(el('div', `toast${pinMsg.bad ? ' bad' : ''}`, pinMsg.text));
	const scroll = pinBox.scrollTop;
	fill(pinBox, [bar, ...nodes], 'hc pin', keepWide);
	pinBox.scrollTop = scroll;
}
function unpin() {
	if (!pinned) return;
	pinned = null; pinMsg = null;
	pinBox.classList.remove('on');
	pinBox.replaceChildren();
	hideLive();
	ItemTooltip.hide();
}
function dragBy(bar) {
	bar.addEventListener('pointerdown', e => {
		if (e.target.closest('button') || e.button > 0) return;
		e.preventDefault();
		pinAnchor = null;
		const sx = e.clientX - pinBox.offsetLeft, sy = e.clientY - pinBox.offsetTop;
		try { bar.setPointerCapture(e.pointerId); } catch (_e) { /* ponteiro sintético ou já solto */ }
		const mv = ev => { pinBox.style.left = `${ev.clientX - sx}px`; pinBox.style.top = `${ev.clientY - sy}px`; };
		const up = () => { bar.removeEventListener('pointermove', mv); bar.removeEventListener('pointerup', up); bar.removeEventListener('pointercancel', up); clampPin(); };
		bar.addEventListener('pointermove', mv); bar.addEventListener('pointerup', up); bar.addEventListener('pointercancel', up);
	});
}

/** Dentro da fixada: monstro e mapa abrem a viva por cima; item, o tooltip de item ao lado do ícone. */
function wirePinBox() {
	for (const { tip, selector, idOf } of tips.values()) tip.delegate(pinBox, selector, idOf);
	pinBox.addEventListener('pointerenter', () => { pinAnchor = null; });
	pinBox.addEventListener('pointerover', e => {
		if (e.pointerType !== 'mouse') return;
		const t = e.target.closest?.('[data-tip-item]');
		if (t && pinBox.contains(t)) ItemTooltip.showAt(Number(t.dataset.tipItem), t);
	});
}

arrasto.comeca(() => hideLive());   // #1794: arrastar uma skill ou um item esconde a dica dele
// Viva: some quando o mouse sai do elemento dela (lista redesenhada some com ele, sem mouseleave).
document.addEventListener('mousemove', e => {
	mouse = { x: e.clientX, y: e.clientY };
	if (owner && cur?.el && (!cur.el.isConnected || !e.composedPath().includes(cur.el))) hideLive();
}, true);
// Clique fora fecha a fixada (opção). O clique do meio é o de fixar: não fecha.
document.addEventListener('pointerdown', e => {
	if (!pinned || !TooltipPrefs.prefs.closeOutside || e.button === 1) return;
	if (!e.composedPath().includes(pinBox)) unpin();
}, true);
// Atalho de fixar (Esc → Tooltips; vazio = sem atalho): fixa o que está embaixo do mouse, ou fecha a fixada.
// Pelo hub (#572): a tecla continua por conta (TooltipPrefs → @cdata tips). Sem tooltip, devolve false e a tecla segue
// (para outro atalho na mesma tecla, como o do Menu Esc, ou para o jogo); por isso a prioridade maior.
Hotkeys.register({
	id: 'tooltip.pin', label: 'Fixar o tooltip embaixo do mouse', module: 'Tooltips · por conta', group: 'interface',
	scope: 'always', priority: 5,
	store: { get: () => TooltipPrefs.prefs.pinKey, set: value => TooltipPrefs.set({ pinKey: normalizeHotkey(value) }) },
	run: () => {
		if (owner) pin();
		else if (pinned) unpin();
		else return false;
	},
});
// Esc fecha a fixada antes de qualquer janela (EscapeRouter).
(globalThis.__escapeLayers ||= []).push({ isOpen: () => !!pinned, close: unpin });
// Shift (completo) ou opção mudou: redesenha o que está na tela.
TooltipPrefs.onChange(() => { for (const tip of tips.values()) tip.tip.redraw(undefined, false); });

/** CSS próprio de um tooltip (ex.: SkillTooltip), na mesma caixa. Pode vir antes ou depois de a caixa existir. */
export function addCss(text) {
	if (extraCss.includes(text)) return;
	extraCss.push(text);
	const st = host?.shadowRoot?.querySelector('style');
	if (st) st.textContent += '\n' + text;
}
/** "Clique: …  ·  Shift ver tudo  ·  F prender na tela" (opção "Linha de atalhos no rodapé"). more: false = não há versão completa a mostrar. */
export function footer(kind, parts = [], { more = true } = {}) {
	if (!TooltipPrefs.prefs.hint) return null;
	const f = el('div', 'foot');
	const add = (key, text) => { const s = el('span'); if (key) s.append(el('kbd', '', key), ' '); s.append(text); f.append(s); };
	for (const p of parts) add('', p);
	if (more && TooltipPrefs.prefs[kind]?.mode !== 'full') add('Shift', 'ver tudo');
	const key = normalizeHotkey(TooltipPrefs.prefs.pinKey);
	if (key) add(hotkeyLabel(key), 'prender na tela');
	else if (TooltipPrefs.prefs.pinMiddle) add('', 'clique do meio: prender na tela');
	return f.childElementCount ? f : null;
}
/** Na fixada, o rodapé vira botões. list: [[texto, ação, desligado?, dica?]]; a ação pode devolver uma mensagem (ou Promise). */
export function actions(list) {
	const box = el('div', 'acts');
	for (const [label, run, disabled, title] of list) {
		const b = el('button', '', label);
		if (disabled) b.disabled = true;
		if (title) b.title = title;
		b.addEventListener('click', async () => {
			try {
				const msg = await run();
				if (msg === false) { unpin(); return; }
				if (msg) { pinMsg = { text: msg }; redrawPin(); }
			} catch (error) { pinMsg = { text: error.message || String(error), bad: true }; redrawPin(); }
		});
		box.append(b);
	}
	return box;
}
/** Skeleton: barra animada (w = px ou %). */
export function sk(w = '60%', cls = '') {
	const i = el('i', `sk${cls ? ` ${cls}` : ''}`);
	i.style.width = typeof w === 'number' ? `${w}px` : w;
	return i;
}
/** Skeleton de uma grade "rótulo valor rótulo valor" com os rótulos reais. */
export function skGrid(labels, cls = 'grid') {
	const g = el('div', cls);
	labels.forEach((label, i) => { const b = el('b'); b.append(sk(`${55 + (i * 17) % 35}%`)); g.append(el('span', '', label), b); });
	return g;
}
/** Skeleton de n linhas com ícone, texto e valor (drops, mapas). */
export function skRows(n) {
	const out = [];
	for (let i = 0; i < n; i++) {
		const r = el('div', 'row'), t = el('span', 't');
		t.append(sk(`${45 + (i * 23) % 40}%`));
		r.append(sk(22, 'ic'), t, sk(34));
		out.push(r);
	}
	return out;
}

/** Título de seção: "Drops ........ 12 itens". */
export function section(title, right = '') {
	const s = el('div', 's'), h = el('div', 'sh');
	h.append(el('span', '', title));
	if (right) h.append(el('small', '', right));
	s.append(h);
	return s;
}

/**
 * Tooltip novo. selector/idOf: como achar o id dentro da fixada (ex.: '[data-tip-mob]', n => +n.dataset.tipMob).
 * follow: segue o cursor (use em linha ou bloco largo); sem ele, abre ao lado do elemento (ícone). Tipo com opção no Esc → Tooltips: vale a opção.
 * Seções: addSection({ id, order, label, provider, render(id, ctx) -> Node|null }); ctx = { full, pinned, opts, kind }.
 * Etiquetas: addChip({ id, order, label, provider, render(id, ctx) -> [[texto, classe, cor?]]|null }) na seção id 'chips'.
 */
export function createTip(kind, { selector, idOf, follow = false }) {
	const follows = () => TooltipPrefs.prefs[kind]?.follow ?? follow;
	const sections = [], chips = [], embeds = [];
	const tip = {
		kind, sections, chips,
		addSection(s) { if (sections.some(x => x.id === s.id)) return; sections.push({ order: 50, ...s }); sections.sort((a, b) => a.order - b.order); tip.redraw(); },
		addChip(c) { if (chips.some(x => x.id === c.id)) return; chips.push({ order: 50, ...c }); chips.sort((a, b) => a.order - b.order); tip.redraw(); },
		render(id, opts = {}, isPinned = false) {
			const ctx = { full: opts.embed || TooltipPrefs.full(kind), pinned: isPinned, opts, kind };
			const out = [];
			for (const s of sections) {
				if (opts.embed ? s.id === 'foot' : s.id !== 'head' && TooltipPrefs.isOff(`${kind}.${s.id}`)) continue;
				let node = null;
				try {
					if (s.id === 'chips') {
						node = el('div', 'chips');
						for (const c of chips) {
							if (TooltipPrefs.isOff(`${kind}.chip.${c.id}`)) continue;
							let list = null;
							try { list = c.render(id, ctx); } catch (error) { console.error(`[${kind}Tooltip] ${c.id}`, error); }
							for (const [text, cls, color] of list || []) {
								const x = el('span', cls || '', text);
								if (color) { const ink = globalThis.__uiTheme?.ink?.(color, { tip: true }) ?? color; x.style.borderColor = ink; x.style.color = ink; }
								node.append(x);
							}
						}
						if (!node.childElementCount) node = null;
					} else node = s.render(id, ctx);
				} catch (error) { console.error(`[${kind}Tooltip] ${s.id}`, error); node = null; }
				if (node) out.push(node);
			}
			return out;
		},
		/** Mostra na posição do mouse. how: { el, rect, root } (el: some quando o mouse sai dele). */
		show(id, x, y, opts = {}, how = {}) {
			const rect = how.rect || (!follows() && how.el ? how.el.getBoundingClientRect() : null);
			showLive(tip, id, x, y, { opts, el: how.el || null, root: how.root || null, rect });
		},
		move: moveLive,
		hide() { hideLive(tip); },
		/** Dado novo chegou (id opcional): redesenha a viva e a fixada deste tipo. sticky = mantém 2 colunas (false: Shift/opção mudou). */
		redraw(id, sticky = true) {
			if (owner === tip && cur && (id === undefined || cur.id === id) && live.classList.contains('on')) {
				fill(live, tip.render(cur.id, cur.opts || {}, false), 'hc', sticky);
				place(live, at?.x || 0, at?.y || 0, cur.rect);
			}
			if (pinned?.tip === tip && (id === undefined || pinned.id === id)) { redrawPin(sticky); placePin(); }
			for (const e of embeds) if (e.host.isConnected && (id === undefined || e.id === id)) e.draw();
		},
		/**
		 * O mesmo conteúdo dentro de uma janela (#1564), sempre no completo e sem o rodapé. Devolve { host, show(id, opts) }: ponha o `host`
		 * num contêiner com altura; ele rola por dentro e, com 460 px ou mais de largura, usa 2 colunas. Redesenha sozinho quando o dado chega.
		 */
		embed() {
			const box = el('div'), sh = box.attachShadow({ mode: 'open' }), st = el('style'), hc = el('div', 'hc on painel'), cols = el('div', 'cols');
			box.style.cssText = 'display:block;min-height:0;height:100%';
			st.textContent = CSS + extraCss.join('\n') + EMBED_CSS;
			hc.append(cols);
			sh.append(st, hc);
			const e = { host: box, id: null, opts: {}, draw() {
				if (e.id == null) return;
				const y = hc.scrollTop;
				cols.replaceChildren(...tip.render(e.id, { ...e.opts, embed: true }, false));
				hc.scrollTop = y;
			}, show(id, opts = {}) {
				const novo = id !== e.id;
				e.id = id; e.opts = opts;
				e.draw();
				if (novo) hc.scrollTop = 0;
			} };
			for (const t of tips.values()) t.tip.delegate(hc, t.selector, t.idOf);
			hc.addEventListener('pointerover', ev => {
				const t = ev.pointerType === 'mouse' ? ev.target.closest?.('[data-tip-item]') : null;
				if (t) ItemTooltip.showAt(Number(t.dataset.tipItem), t);
			});
			hc.addEventListener('pointerout', ev => { if (ev.target.closest?.('[data-tip-item]')) ItemTooltip.hide(); });
			embeds.push(e);
			return e;
		},
		/** Mostrando este id agora (viva, fixada ou numa janela)? Para pedir dado ao servidor só do que ainda está na tela. */
		showing(id) { return embeds.some(e => e.host.isConnected && e.id === id) || (owner === tip && cur?.id === id) || (pinned?.tip === tip && pinned.id === id); },
		pin(id, opts = {}, el = null) { return pin({ tip, id, opts, el, rect: el?.getBoundingClientRect?.() || null }); },
		/**
		 * Liga o tooltip a todos os `selector` dentro de `root` (delegação: aguenta lista que se redesenha).
		 * selector null = o próprio root. getId(elemento) -> id; opts: objeto ou função(elemento).
		 * Mouse mostra; clique do meio e toque longo fixam. Devolve a função que desliga.
		 */
		delegate(root, sel, getId, opts = {}) {
			let timer = 0, fired = false, start = null;
			const optsOf = t => (typeof opts === 'function' ? opts(t) : opts);
			const find = e => {
				const t = sel ? e.composedPath()[0]?.closest?.(sel) : root;
				return t && (t === root || root === document || root.contains(t)) ? t : null;
			};
			const idOf2 = t => { const id = getId(t); return id === '' || id == null || Number.isNaN(id) ? null : id; };
			const onMove = e => {
				if (e.pointerType !== 'mouse' || e.buttons & 1) return;   // com o botão apertado pode ser o começo de um arrasto: não reabre
				// em cima de um ícone de item (ItemSlot) dentro do cartão: vale o tooltip de item, não este
				if (e.composedPath().some(n => n.classList?.contains('islot'))) { if (owner === tip && cur?.root === root) hideLive(); return; }
				const t = find(e);
				if (!t) return;   // fora: o mousemove global esconde
				const id = idOf2(t);
				if (id == null) return;
				// elementos aninhados de tooltips diferentes (cartão com mapa e monstro dentro): o mais de dentro ganha
				if (owner && owner !== tip && cur?.el && cur.el !== t && t.contains(cur.el) && cur.el.isConnected) { moveLive(e.clientX, e.clientY); return; }
				if (owner === tip && cur?.el === t && cur.id === id) moveLive(e.clientX, e.clientY);
				else tip.show(id, e.clientX, e.clientY, optsOf(t), { el: t, root });
			};
			const onDown = e => {
				const t = find(e);
				if (!t) return;
				if (e.pointerType === 'mouse') {
					if (e.button === 1 && TooltipPrefs.prefs.pinMiddle) {
						const id = idOf2(t);
						if (id == null) return;
						e.preventDefault(); e.stopPropagation();
						pin({ tip, id, opts: optsOf(t), el: t, rect: follows() ? null : t.getBoundingClientRect(), x: e.clientX, y: e.clientY });
					} else if (e.button === 0 && owner === tip && cur?.el === t) hideLive();
					return;
				}
				// toque: segurar fixa (o toque comum continua sendo o clique do elemento)
				clearTimeout(timer); fired = false; start = { x: e.clientX, y: e.clientY };
				timer = setTimeout(() => {
					const id = idOf2(t);
					if (id == null || !t.isConnected) return;
					fired = true;
					pin({ tip, id, opts: optsOf(t), el: t, rect: t.getBoundingClientRect() });
				}, LONG_PRESS);
			};
			const onTouchMove = e => { if (e.pointerType !== 'mouse' && start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) clearTimeout(timer); };
			const cancel = () => clearTimeout(timer);
			// o clique que vem depois do toque longo não abre nada
			const swallow = e => { if (fired) { fired = false; e.stopPropagation(); e.preventDefault(); } };
			// o botão do meio não rola a página (auto-scroll do navegador)
			const noAuto = e => { if (e.button === 1 && find(e)) e.preventDefault(); };
			root.addEventListener('pointermove', onMove);
			root.addEventListener('pointermove', onTouchMove);
			root.addEventListener('pointerdown', onDown);
			root.addEventListener('mousedown', noAuto);
			root.addEventListener('pointerup', cancel);
			root.addEventListener('pointercancel', cancel);
			root.addEventListener('click', swallow, true);
			return () => {
				root.removeEventListener('pointermove', onMove);
				root.removeEventListener('pointermove', onTouchMove);
				root.removeEventListener('pointerdown', onDown);
				root.removeEventListener('mousedown', noAuto);
				root.removeEventListener('pointerup', cancel);
				root.removeEventListener('pointercancel', cancel);
				root.removeEventListener('click', swallow, true);
				if (owner === tip && cur?.root === root) hideLive();
			};
		},
		/** Um elemento só: tip.attach(canvas, 1039) ou tip.attach(el, () => idAtual). */
		attach(target, id, opts = {}) { return tip.delegate(target, null, () => (typeof id === 'function' ? id() : id), opts); },
	};
	tips.set(kind, { tip, selector, idOf });
	if (pinBox) tip.delegate(pinBox, selector, idOf);
	return tip;
}

export default {
	createTip, footer, actions, section, addCss, CSS,
	get pinned() { return pinned; },
	unpin,
	hide() { hideLive(); },
};
