/**
 * UI/Components/EventKit/EventSpeech.js — falas de personagem em cartões (épico 39). Doc: ro-source/docs/eventos/GUIA.md e
 * UI-PADROES.md ("Falas de personagem: EventSpeech").
 *
 * Para qualquer tela que precisa mostrar uma fala sem abrir diálogo de NPC (eventos, guias, história):
 *   sayCard({ who, portrait, text, tone, where }, secs?)   um cartão, sem guardar
 *   createSpeech({ id, max })                              um "Diário" por assunto (sessionStorage) + cartões:
 *       speech.say({ who, portrait, text, tone, where, secs, quiet })   quiet = só no Diário
 *       speech.diary()   speech.clear()   speech.on(fn)
 * Os cartões ficam numa camada própria, um pouco abaixo do centro da tela, longe das notificações do topo (pedido do
 * usuário, 14/12/2026: no topo a fala sumia antes de dar tempo de ler). Uma fala por vez, as outras em fila; falas da mesma
 * pessoa que chegam juntas viram um cartão só (um parágrafo cada). O tempo conta só depois que aparece (6 s + 1 s a cada
 * 15 letras, de 6 a 30 s), pausa com o mouse em cima e o clique fecha (a próxima entra).
 * Posição, largura e letra: arrastar pela alça ⠿ de um cartão; positionMode(exemplos?) mostra a área das falas (tracejado,
 * com falas de exemplo) e, embaixo, a barra de largura e letra (setLook({ w, fs }) por código). Tudo lembrado por
 * tamanho de tela em Preferences 'EventSpeech' (até 8 telas, 64 px de tolerância). Clique duplo na alça: volta ao padrão.
 * portrait: arquivo de data/texture/<interface>/illust/ (o mesmo das cutins).
 */
import Client from 'Core/Client.js';
import Preferences from 'Core/Preferences.js';
import DB from 'DB/DBManager.js';

function el(tag, className, text) {
	const node = document.createElement(tag);
	if (className) node.className = className;
	if (text !== undefined && text !== null) node.textContent = text;
	return node;
}
const portraits = new Map();
export function portrait(file) {
	if (!portraits.has(file)) {
		portraits.set(file, new Promise(resolve => {
			try { Client.loadFile(`${DB.INTERFACE_PATH}illust/${file}`, url => resolve(url || ''), () => resolve('')); } catch { resolve(''); }
		}));
	}
	return portraits.get(file);
}

// Camada própria, um pouco abaixo do centro da tela (pedido do usuário, 14/12/2026): no topo, junto das notificações,
// a fala sumia antes de dar tempo de ler. Uma fila: no máximo SHOW cartões na tela; o resto espera. O tempo de cada um
// conta só depois que ele aparece, pausa com o mouse em cima, e o clique fecha. Não pega clique fora dos cartões.
const SPEECH_CSS = `
:host{position:fixed;left:50%;top:58%;transform:translateX(-50%);z-index:2147482700;pointer-events:none;width:560px;max-width:94vw;--ev-font:calc(var(--ui-fs) + 1px)}
.col{display:flex;flex-direction:column;gap:8px}
.ev-talk{display:flex;align-items:flex-end;pointer-events:auto;cursor:pointer;animation:ev-in .25s ease-out}
.ev-talk.out{animation:ev-out .3s ease-in forwards}
@keyframes ev-in{from{opacity:0;transform:translateY(10px)}}
@keyframes ev-out{to{opacity:0;transform:translateY(-6px)}}
.ev-talk img{height:calc(var(--ev-font) * 8.5);margin-right:-16px;position:relative;z-index:1;filter:drop-shadow(0 6px 10px rgba(0,0,0,.6))}
.ev-talk img[src=""]{display:none}
.bubble{flex:1;padding:11px 14px 9px 24px;background:var(--ui-bg);color:var(--ui-tx);border:1px solid var(--ui-win-line);
	border-radius:var(--ui-r-lg);box-shadow:var(--ui-shadow);font:var(--ev-font)/1.45 var(--ui-font);text-align:left}
.who{font-weight:600;color:var(--ev-tone,var(--ui-ac));margin-bottom:3px;display:flex;justify-content:space-between;gap:8px}
.who small{color:var(--ui-tx-3);font-weight:400;font-size:.85em}
.who .nm{flex:1}
.grip{cursor:move;color:var(--ui-tx-3);font-weight:400;padding:0 4px;margin-left:-6px;border-radius:min(4px, var(--ui-r-max, 99px));opacity:.55;user-select:none}
.ev-talk:hover .grip{opacity:1}.grip:hover{background:var(--ui-well);color:var(--ui-tx)}
:host(.moving) .bubble{outline:2px dashed var(--ui-ac);outline-offset:2px}
:host(.moving) .ph .bubble{outline:none}
.ev-setup{pointer-events:auto}
.ph{position:relative;display:flex;flex-direction:column;gap:8px;cursor:move;border-radius:var(--ui-r-lg);
	outline:2px dashed var(--ui-ac);outline-offset:6px;background:color-mix(in srgb,var(--ui-ac) 8%,transparent)}
.ph .lab{position:absolute;top:-31px;left:-6px;padding:2px 9px;border-radius:var(--ui-r-sm);background:var(--ui-ac);color:var(--ui-on-ac);
	font:600 calc(var(--ui-fs) - 1px) var(--ui-font);white-space:nowrap}
.ev-talk.sample{cursor:move;animation:none}
.bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px;margin-top:14px;padding:8px 10px;background:var(--ui-bg);color:var(--ui-tx);
	border:1px solid var(--ui-win-line);border-radius:var(--ui-r-lg);box-shadow:var(--ui-shadow);font:var(--ui-fs)/1.3 var(--ui-font);cursor:move}
.bar .grow{flex:1}
.bar .fld{display:flex;align-items:center;gap:6px;color:var(--ui-tx-2)}
.bar .ui-range input{width:120px}
p{margin:0}
p + p{margin-top:6px}
.timer{height:3px;border-radius:2px;background:var(--ui-well);margin-top:8px;overflow:hidden}
.timer i{display:block;height:100%;width:100%;background:var(--ev-tone,var(--ui-ac));transform-origin:left;animation:ev-bar var(--ev-secs) linear forwards}
.ev-talk:hover .timer i{animation-play-state:paused}
@keyframes ev-bar{to{transform:scaleX(0)}}
[hidden]{display:none!important}
.more{display:table;margin:6px auto 0;color:var(--ui-tx-2);font:calc(var(--ui-fs) - 1px) var(--ui-font);background:var(--ui-bg);border:1px solid var(--ui-line);border-radius:9px;padding:1px 9px}
`;
// Uma fala por vez (pedido do usuário: duas juntas não deixavam claro qual ler primeiro). Falas da mesma pessoa que chegam
// juntas (até MERGE_MS uma da outra, antes de aparecer) viram um cartão só, com um parágrafo por fala.
const SHOW = 1;
const MERGE_MS = 1500;
// ---- posição, largura e letra: arrastar pela alça (⠿) do cartão; largura e letra no positionMode. Tudo lembrado por
// tamanho de tela, como as janelas (WindowPlace): no FHD e no 5K cada um fica como o jogador deixou.
// Por tela: { x: centro/largura da tela, y: topo/altura da tela, w: largura em px, fs: letra em px (0 = a do jogo + 1) }.
const pos = Preferences.get('EventSpeech', { telas: {} }, 1.0);
if (!pos.telas || typeof pos.telas !== 'object') pos.telas = {};
const DEFAULT = { x: 0.5, y: 0.58, w: 560, fs: 0 };
export const LIMITS = { w: [360, 1000], fs: [11, 28] };
const TOL = 64;
function screenKey() {
	const w = innerWidth, h = innerHeight;
	const near = Object.keys(pos.telas).find(k => { const [a, b] = k.split('x').map(Number); return Math.abs(a - w) <= TOL && Math.abs(b - h) <= TOL; });
	return near || `${w}x${h}`;
}
const spot = () => ({ ...DEFAULT, ...(pos.telas[screenKey()] || {}) });
function place() {
	if (!layer) return;
	const { x, y, w, fs } = spot(), style = layer.host.style, width = Math.min(w, innerWidth * 0.94), half = width / 2;
	style.width = `${width}px`;
	if (fs) style.setProperty('--ev-font', `${fs}px`); else style.removeProperty('--ev-font');
	const cx = Math.max(half, Math.min(innerWidth - half, x * innerWidth));
	style.left = `${cx}px`;
	style.top = `${Math.max(0, Math.min(innerHeight - 80, y * innerHeight))}px`;
}
function savePlace(cx, top) {
	const keys = Object.keys(pos.telas);
	if (!pos.telas[screenKey()] && keys.length >= 8) delete pos.telas[keys[0]];
	pos.telas[screenKey()] = { ...spot(), x: +(cx / innerWidth).toFixed(4), y: +(top / innerHeight).toFixed(4) };
	pos.save?.();
	place();
}
/** Largura (px) e letra (px; 0 = a do jogo) das falas nesta tela. */
export function setLook({ w, fs } = {}) {
	const now = spot();
	if (w !== undefined) now.w = Math.max(LIMITS.w[0], Math.min(LIMITS.w[1], Math.round(+w) || DEFAULT.w));
	if (fs !== undefined) now.fs = +fs ? Math.max(LIMITS.fs[0], Math.min(LIMITS.fs[1], Math.round(+fs))) : 0;
	const keys = Object.keys(pos.telas);
	if (!pos.telas[screenKey()] && keys.length >= 8) delete pos.telas[keys[0]];
	pos.telas[screenKey()] = now;
	pos.save?.();
	place();
}
export const look = () => spot();
/** Volta ao padrão nesta tela: um pouco abaixo do centro, 560 px, a letra do jogo. */
export function resetPlace() { delete pos.telas[screenKey()]; pos.save?.(); place(); }
addEventListener('resize', place);
function dragFrom(event) {
	if (event.button !== 0 || !layer) return;
	event.preventDefault();
	const host = layer.host, start = { x: event.clientX, y: event.clientY, left: host.offsetLeft, top: host.offsetTop };
	host.classList.add('moving');
	const move = e => { host.style.left = `${start.left + e.clientX - start.x}px`; host.style.top = `${start.top + e.clientY - start.y}px`; };
	const up = () => {
		removeEventListener('mousemove', move, true); removeEventListener('mouseup', up, true);
		host.classList.remove('moving');
		savePlace(host.offsetLeft, host.offsetTop);
	};
	addEventListener('mousemove', move, true); addEventListener('mouseup', up, true);
}
function grip() {
	const g = el('span', 'grip', '⠿');
	g.title = 'Arraste para mover as falas (lembrado por tamanho de tela). Clique duplo: volta ao padrão.';
	g.addEventListener('mousedown', e => { e.stopPropagation(); dragFrom(e); });
	g.addEventListener('click', e => e.stopPropagation());
	g.addEventListener('dblclick', e => { e.stopPropagation(); resetPlace(); });
	return g;
}
let layer = null;
const queue = [];
function speechLayer() {
	if (layer?.host.isConnected) return layer;
	const host = document.createElement('div');
	host.dataset.uiTouch = '';
	host.dataset.eventSpeech = '';
	const root = host.attachShadow({ mode: 'open' });
	const style = document.createElement('style');
	style.textContent = SPEECH_CSS;
	const col = el('div', 'col'), more = el('div', 'more');
	more.hidden = true;
	root.append(style, col, more);
	try { globalThis.__uiTheme?.adopt?.(root); } catch { /* sem o kit: os tokens já vêm do <html> */ }
	// clique no cartão não anda nem ataca
	for (const type of ['mousedown', 'mouseup', 'click', 'touchstart', 'touchend']) host.addEventListener(type, e => e.stopPropagation());
	document.body.append(host);
	layer = { host, col, more };
	place();
	return layer;
}
/** O tempo de leitura: 6 s + 1 s a cada 15 letras, de 6 a 30 s (uma fala longa do Casper tem ~200 letras: 19 s). */
const readSecs = text => Math.max(6, Math.min(30, Math.round(6 + String(text).length / 15)));
/** Um cartão de fala na fila (sem Diário). */
let pumpTimer = 0;
export function sayCard(line, secs) {
	const entry = { who: line.who || '', portrait: line.portrait || '', text: line.text || '', tone: line.tone || '', where: line.where || '' };
	const last = queue[queue.length - 1], now = Date.now();
	if (last && last.entry.who === entry.who && last.entry.portrait === entry.portrait && now - last.at <= MERGE_MS) {
		last.entry.text += `\n\n${entry.text}`;
		if (entry.where) last.entry.where = entry.where;
		last.secs = Math.max(last.secs + (Number(secs) || 0), readSecs(last.entry.text));
		last.at = now;
	} else {
		queue.push({ entry, at: now, secs: Math.max(Number(secs) || 0, readSecs(entry.text)) });
	}
	// espera um instante: as falas que o servidor manda no mesmo momento entram juntas antes de o cartão aparecer
	clearTimeout(pumpTimer);
	pumpTimer = setTimeout(pumpSpeech, 150);
}
function pumpSpeech() {
	const { col, more } = speechLayer();
	// durante o ajuste (positionMode) as falas de verdade esperam: a área mostra só os exemplos
	while (queue.length && !col.querySelector('.ev-setup') && col.querySelectorAll('.ev-talk:not(.out):not(.sample)').length < SHOW) showCard(queue.shift());
	more.hidden = !queue.length;
	more.textContent = queue.length === 1 ? 'mais 1 fala' : `mais ${queue.length} falas`;
}
function showCard({ entry, secs }) {
	const { col } = speechLayer();
	const card = el('div', 'ev-talk'), img = el('img'), bubble = el('div', 'bubble'), who = el('div', 'who'), timer = el('div', 'timer');
	img.src = '';
	if (entry.portrait) portrait(entry.portrait).then(url => { img.src = url || ''; });
	if (entry.tone) card.style.setProperty('--ev-tone', entry.tone);
	card.style.setProperty('--ev-secs', `${secs}s`);
	who.append(grip(), el('span', 'nm', entry.who), el('small', '', entry.where));
	timer.append(el('i'));
	bubble.append(who, ...entry.text.split('\n\n').map(t => el('p', '', t)), timer);
	card.append(img, bubble);
	let left = secs * 1000, since = 0, tid = 0, done = false;
	const close = () => {
		if (done) return;
		done = true;
		clearTimeout(tid);
		card.classList.add('out');
		setTimeout(() => { card.remove(); pumpSpeech(); }, 300);
	};
	const run = () => { since = Date.now(); tid = setTimeout(close, left); };
	card.addEventListener('mouseenter', () => { clearTimeout(tid); left -= Date.now() - since; });
	card.addEventListener('mouseleave', () => { if (!done) run(); });
	card.addEventListener('click', close);
	col.append(card);
	run();
}

/**
 * Modo de ajuste: mostra a ÁREA que as falas ocupam (retângulo tracejado com falas de exemplo, iguais às de verdade, no
 * lugar, largura e letra atuais) e, logo abaixo dela, uma barra com Largura, Letra, Padrão e Pronto. Arrastar a área move
 * onde as falas aparecem. A barra fica embaixo para a área começar exatamente onde a 1ª fala vai aparecer.
 * samples: falas de exemplo [{ who, portrait, text, tone, where }] (só a 1ª aparece: é uma fala por vez); sem elas, uma genérica.
 */
const SAMPLES = [
	{ who: 'Personagem', text: 'Exemplo de fala. As falas da história aparecem aqui, uma de cada vez, e somem sozinhas depois de dar tempo de ler.', where: 'exemplo' },
];
export function positionMode(samples) {
	const { col } = speechLayer();
	if (col.querySelector('.ev-setup')) return;
	const setup = el('div', 'ev-setup'), area = el('div', 'ph'), bar = el('div', 'bar'), lab = el('span', 'lab', 'Área das falas · arraste para mover');
	area.append(lab);
	for (const line of (samples?.length ? samples : SAMPLES).slice(0, SHOW)) {
		const card = el('div', 'ev-talk sample'), img = el('img'), bubble = el('div', 'bubble'), who = el('div', 'who');
		img.src = '';
		if (line.portrait) portrait(line.portrait).then(url => { img.src = url || ''; });
		if (line.tone) card.style.setProperty('--ev-tone', line.tone);
		who.append(el('span', 'nm', line.who || ''), el('small', '', line.where || 'exemplo'));
		bubble.append(who, el('p', '', line.text || ''));
		card.append(img, bubble);
		area.append(card);
	}
	const ok = el('button', 'ui-btn sm pri', 'Pronto'), reset = el('button', 'ui-btn sm ghost', 'Padrão');
	const sizes = [];
	const gameFont = () => parseFloat(getComputedStyle(area.querySelector('.bubble') || area).fontSize) || 14;
	const slider = (label, key, [min, max], step, unit) => {
		const wrap = el('label', 'ui-range'), input = el('input'), out = el('output');
		input.type = 'range'; input.min = min; input.max = max; input.step = step;
		const sync = () => { const v = look()[key] || (key === 'fs' ? Math.round(gameFont()) : DEFAULT.w); input.value = v; out.textContent = `${v}${unit}`; };
		input.addEventListener('input', () => { setLook({ [key]: input.value }); out.textContent = `${input.value}${unit}`; });
		wrap.append(input, out);
		const field = el('span', 'fld');
		field.append(el('span', 'k', label), wrap);
		sizes.push(field);
		return sync;
	};
	const syncs = [slider('Largura', 'w', LIMITS.w, 10, ' px'), slider('Letra', 'fs', LIMITS.fs, 1, ' px')];
	ok.addEventListener('click', e => { e.stopPropagation(); setup.remove(); pumpSpeech(); });
	reset.addEventListener('click', e => { e.stopPropagation(); resetPlace(); syncs.forEach(f => f()); });
	const title = el('b', '', 'Ajustar as falas');
	title.title = `Cada tamanho de tela lembra o seu (esta: ${innerWidth}x${innerHeight}).`;
	bar.append(title, ...sizes, el('span', 'grow'), reset, ok);
	setup.append(area, bar);
	area.addEventListener('mousedown', e => dragFrom(e));
	bar.addEventListener('mousedown', e => { if (!e.target.closest('button, input, label')) dragFrom(e); });
	col.prepend(setup);
	requestAnimationFrame(() => syncs.forEach(f => f()));
}

export function createSpeech({ id, max = 200 }) {
	const key = `EventDiary.${id}`;
	let list = [];
	try { list = JSON.parse(sessionStorage.getItem(key) || '[]'); } catch { list = []; }
	const listeners = new Set();
	const save = () => { try { sessionStorage.setItem(key, JSON.stringify(list.slice(-max))); } catch { /* cheio: só a memória */ } };
	const emit = () => { for (const fn of listeners) { try { fn(list); } catch (error) { console.error('[EventKit]', error); } } };
	return {
		say(line) {
			const entry = { at: Date.now(), who: line.who || '', portrait: line.portrait || '', text: line.text || '', tone: line.tone || '', where: line.where || '' };
			list.push(entry);
			if (list.length > max) list = list.slice(-max);
			save();
			emit();
			if (line.quiet) return;
			try {
				sayCard(entry, line.secs);
			} catch (error) { console.error('[EventKit] fala', error); }
		},
		diary: () => list.slice(),
		clear() { list = []; save(); emit(); },
		on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
	};
}

export default { createSpeech, sayCard, portrait, positionMode, resetPlace, setLook, look };
