/**
 * UI/Components/EventKit/EventKit.js — peças comuns dos eventos nativos (épico 39). Doc: ro-source/docs/eventos/GUIA.md.
 *
 * Todo evento com mapa próprio (Halloween Town é o primeiro) usa estas peças em vez de criar as suas:
 *
 *   createTracker(nome, { mod, onClose })   rastreador fixo na tela (quadro arrastável, atrás das janelas, minimizável).
 *       tracker.show(modelo) / tracker.hide() / tracker.autoRoute(true|false)  modelo = { head, time, goal, goalTone, sub, bars, note, chips, tiles, tags,
 *       progress, boss, callout, next, buttons }  (ver drawModel). Componente do UIManager: prepare() e append() no MapEngine.
 *       Botão ⌖ no topo = "Seguir a história": com ele ligado, cada callout novo abre a Navegação até ele (rota automática).
 *   createSpeech / sayCard / portrait       falas em cartões: componente EventSpeech.js (reexportado aqui)
 *       speech.say({ who, portrait, text, tone, where, secs })   speech.diary()   speech.clear()   speech.on(fn)
 *   portrait(arquivo)                       Promise da imagem de data/texture/<interface>/illust/<arquivo> (cache)
 *   setMarks(prefixo, [{ x, y, color }])    marcas piscando no minimapa nativo (troca as do mesmo prefixo)
 *   navTo(x, y, rótulo)                     abre a Navegação nativa com o caminho até x,y no mapa atual
 *   where(x, y)                             { dist, angle, text } do personagem até x,y ("38 células a nordeste")
 *   clock(seg) "m:ss"   el(tag, classe, texto)   hereMap()   myPos()
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import Session from 'Engine/SessionStorage.js';
import MapRenderer from 'Renderer/MapRenderer.js';
import MiniMap from 'UI/Components/MiniMap/MiniMap.js';
import Navigation from 'UI/Components/Navigation/Navigation.js';
import trackerCss from './EventTracker.css?raw';

export const clock = s => { s = Math.max(0, s | 0); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
export function el(tag, className, text) {
	const node = document.createElement(tag);
	if (className) node.className = className;
	if (text !== undefined && text !== null) node.textContent = text;
	return node;
}
export const hereMap = () => String(MapRenderer.currentMap || '').replace(/\.(gat|rsw)$/i, '').toLowerCase();
export function myPos() { const p = Session.Entity?.position; return p ? [Math.round(p[0]), Math.round(p[1])] : null; }

// ---------------------------------------------------------------- minimapa e caminho
const markCount = new Map();
export function setMarks(prefix, list) {
	const mini = MiniMap.getUI?.() || MiniMap;
	if (!mini?.addNpcMark) return;
	list.forEach((p, i) => mini.addNpcMark(`${prefix}${i}`, p.x, p.y, p.color ?? 0xffcc00, Infinity));
	for (let i = list.length; i < (markCount.get(prefix) || 0); ++i) mini.removeNpcMark(`${prefix}${i}`);
	markCount.set(prefix, list.length);
}
export function navTo(x, y, label) {
	const pos = myPos();
	if (!pos) return;
	const map = hereMap();
	Navigation.append?.();
	Navigation.show?.();
	Navigation.navigateTo({ startMap: map, startX: pos[0], startY: pos[1], endMap: map, endX: x, endY: y, displayName: label || `${map} (${x}, ${y})` });
}
const DIRS = ['leste', 'nordeste', 'norte', 'noroeste', 'oeste', 'sudoeste', 'sul', 'sudeste'];
/** Do personagem até x,y. angle: graus na tela (0 = direita, cresce no sentido horário), para girar uma seta. */
export function where(x, y) {
	const pos = myPos();
	if (!pos) return null;
	const dx = x - pos[0], dy = y - pos[1], dist = Math.round(Math.hypot(dx, dy));
	const deg = Math.atan2(dy, dx) * 180 / Math.PI;   // y do mapa cresce para o norte
	const dir = DIRS[((Math.round(deg / 45) % 8) + 8) % 8];
	return { dist, angle: -deg, text: dist <= 3 ? 'aqui' : `${dist} células a ${dir}` };
}

// ---------------------------------------------------------------- falas: componente EventSpeech (reexportado)
export { createSpeech, sayCard, portrait, positionMode, setLook } from './EventSpeech.js';
import { createSpeech, sayCard, portrait } from './EventSpeech.js';

// ---------------------------------------------------------------- rastreador fixo
/**
 * Rastreador de um evento: um quadro fixo na tela, atrás das janelas (z-index 49, como o do Guia de Quests),
 * arrastável pelo corpo, minimizável. Não pega foco: as teclas continuam no jogo.
 * mod: cor do módulo (--ui-mod, faixa no topo). Posição e minimizado ficam em Preferences(nome).
 */
export function createTracker(name, { mod = 'var(--ui-ac)', width = 300 } = {}) {
	const comp = new GUIComponent(name, `:host{width:${width}px;--ui-mod:${mod}}${trackerCss}`);
	comp.render = () => '<div class="ev-trk" hidden></div>';
	comp.needFocus = false;
	comp.placement = false;   // a posição é a do jogador, guardada aqui (como o quadro do Guia de Quests)
	const prefs = Preferences.get(name, { x: null, y: 180, min: false, auto: false }, 1.0);
	// Rota automática ("Seguir a história"): a cada destino novo do modelo (callout), abre a Navegação até ele.
	// Destino que anda (chefe, criança) só refaz a rota se mudou de nome ou se afastou mais de 8 células.
	let routed = null;
	function autoRoute() {
		const c = model?.callout;
		if (!prefs.auto || !c || !hereMap()) return;
		const same = routed && routed.title === c.title && Math.hypot(routed.x - c.x, routed.y - c.y) <= 8;
		if (same) return;
		routed = { title: c.title, x: c.x, y: c.y };
		try { navTo(c.x, c.y, c.title); } catch (error) { console.error('[EventKit] rota', error); }
	}
	let model = null, timer = 0;
	const box = () => comp.getRoot()?.querySelector('.ev-trk');

	function drawModel() {
		const root = box();
		if (!root) return;
		root.hidden = !model;
		if (!model) return;
		root.classList.toggle('min', !!prefs.min);
		root.classList.toggle('open', model.tone === 'ok');
		root.replaceChildren();
		const head = el('div', 'hd'), toggle = el('button', 'x', prefs.min ? '+' : '–');
		toggle.title = prefs.min ? 'Mostrar' : 'Minimizar';
		toggle.addEventListener('click', () => { prefs.min = !prefs.min; prefs.save?.(); drawModel(); });
		const auto = el('button', `x auto${prefs.auto ? ' on' : ''}`, '⌖');
		auto.title = prefs.auto ? 'Seguir a história: ligado. A rota da Navegação troca sozinha a cada destino novo. Clique para desligar.'
			: 'Seguir a história: desligado. Clique para a rota da Navegação trocar sozinha a cada destino novo.';
		auto.addEventListener('click', () => { prefs.auto = !prefs.auto; prefs.save?.(); routed = null; drawModel(); autoRoute(); });
		head.append(el('span', 'h', model.head || ''), el('span', 't', model.time || ''), auto, toggle);
		root.append(head);
		if (model.goal) { const g = el('div', `goal ${model.goalTone || ''}`.trim(), model.goal); root.append(g); }
		if (prefs.min) return;
		if (model.sub) root.append(el('p', 'sub', model.sub));
		if (model.progress) root.append(bar(null, model.progress));
		for (const b of model.bars || []) root.append(bar(b.label, b));
		if (model.note) root.append(el('p', 'note', model.note));
		if (model.tiles?.length) {
			const row = el('div', 'tiles');
			for (const t of model.tiles) { const c = el('div', `tile${t.on ? ' on' : ''}`); c.append(el('span', 'ic', t.icon || '●'), el('span', '', t.label)); row.append(c); }
			root.append(row);
		}
		for (const t of model.tags || []) { const r = el('div', 'tagrow'); r.append(el('span', `ui-tag ${t.tone || ''}`.trim(), t.text)); if (t.extra) r.append(el('span', 'ui-muted', t.extra)); root.append(r); }
		if (model.boss) {
			const b = el('div', 'boss'), nm = el('div', 'l');
			nm.append(el('span', '', model.boss.name), el('span', '', `${Math.round(model.boss.pct)}%`));
			const p = el('div', 'ui-progress bad'); p.style.setProperty('--v', `${model.boss.pct}%`); p.append(el('i'));
			b.append(nm, p);
			root.append(b);
		}
		if (model.chips) {
			const row = el('div', 'chips');
			row.append(el('span', 'lab', model.chips.label));
			for (const c of model.chips.items) { const k = el('span', `chip ${c.state || ''}`.trim(), c.text); if (c.title) k.title = c.title; row.append(k); }
			root.append(row);
		}
		if (model.callout) root.append(el('div', 'callout'));
		if (model.next?.length) { const ul = el('ul', 'next'); for (const n of model.next) ul.append(el('li', '', n)); root.append(ul); }
		if (model.buttons?.length) {
			const foot = el('div', 'foot');
			for (const b of model.buttons) {
				const btn = el('button', `ui-btn sm ${b.pri ? 'pri' : 'ghost'}`, b.text);
				if (b.title) btn.title = b.title;
				btn.addEventListener('click', () => { try { b.click?.(); } catch (error) { console.error('[EventKit]', error); } });
				foot.append(btn);
			}
			root.append(foot);
		}
		drawCallout();
	}
	function bar(label, b) {
		const wrap = el('div', 'bar');
		if (label !== null) { const l = el('div', 'l'); l.append(el('span', '', label), el('span', '', b.text ?? `${b.value}/${b.max}`)); wrap.append(l); }
		const p = el('div', `ui-progress ${b.tone || ''}`.trim());
		p.style.setProperty('--v', `${b.max ? Math.min(100, b.value * 100 / b.max) : 0}%`);
		p.append(el('i'));
		wrap.append(p);
		return wrap;
	}
	/** A seta e a distância mudam com o personagem andando: redesenhadas a cada tick sem refazer o resto. */
	function drawCallout() {
		const node = box()?.querySelector('.callout'), c = model?.callout;
		if (!node || !c) return;
		const w = where(c.x, c.y);
		const arrow = el('span', 'arrow', '➜');
		if (w) arrow.style.transform = `rotate(${w.angle}deg)`;
		const text = el('div', '', c.title);
		text.append(el('small', '', [w?.text, c.extra].filter(Boolean).join(' · ')));
		node.replaceChildren(arrow, text);
	}

	comp.canStartDrag = event => !event.composedPath().some(n => n.tagName === 'BUTTON');
	comp.init = function () { this.draggable('.ev-trk'); };
	/** Dentro da tela, mesmo depois de a janela do jogo mudar de tamanho (o lugar salvo não muda). */
	function place() {
		const style = comp._host?.style, w = width * comp.scale;
		if (!style) return;
		style.left = `${Math.max(0, Math.min(innerWidth - w, prefs.x ?? innerWidth - w - 16))}px`;
		style.top = `${Math.max(0, Math.min(innerHeight - 120, prefs.y))}px`;
	}
	addEventListener('resize', () => { if (comp.__active) place(); });
	comp.onScale = place;   // #1753: o tamanho desta tela
	comp.onAppend = function () {
		this._host.style.zIndex = '49';   // atrás de qualquer janela (elas começam em 50)
		place();
		clearInterval(timer);
		timer = setInterval(drawCallout, 500);
		drawModel();
	};
	comp.onRemove = () => clearInterval(timer);
	comp.onDragStop = function () { prefs.x = this._host.offsetLeft; prefs.y = this._host.offsetTop; prefs.save?.(); };
	comp.show = m => { model = m; if (comp.__active) { drawModel(); autoRoute(); } };
	comp.autoRoute = on => { prefs.auto = !!on; prefs.save?.(); routed = null; if (comp.__active) { drawModel(); autoRoute(); } };
	comp.hide = () => { model = null; if (comp.__active) drawModel(); };
	return UIManager.addComponent(comp);
}

export default { createTracker, createSpeech, sayCard, portrait, setMarks, navTo, where, clock, el, hereMap, myPos };
