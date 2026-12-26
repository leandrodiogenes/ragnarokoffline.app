/**
 * Aba destacada do chat novo (#322): janela própria com o mesmo log, título,
 * configurar, encaixar de volta e redimensionar livre. Arraste o título para
 * o cabeçalho do chat para encaixar.
 * Redimensionar: WinResize do kit (#1016), 4 bordas e 4 cantos; o tamanho mora no host
 * (geo.width/height, gravado pelo onGeometry na aba), não em Preferences.
 */

import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import WinResize from 'UI/Components/UiTheme/WinResize.js';   // #1016: bordas e cantos
import cssText from './FloatingChatWindow.css?raw';
import logCss from './ChatLogView.css?raw';
import { FLOATING_SIZE } from './ChatTabStore.js';

const IDLE_MS = 4000;
const TOUCH_IDLE_MS = 9000;

export default function createFloatingChatWindow({ owner, tab, log, geometry, onDock, onSettings, onCopy, onClear, onLock, onMenu, onGeometry, onDrop, isLocked }) {
	const component = new GUIComponent(`ChatBox:tab:${tab.id}`, cssText + logCss);
	component.scaleName = 'ChatBox';
	component.needFocus = true;
	component.mouseMode = GUIComponent.MouseMode.CROSS;
	component.dragThreshold = 4;
	component.dragOpacity = 0.75;
	component.canStartDrag = event => !isLocked() && !event.target?.closest('button, input');
	component.render = () => `
		<div class="fc">
			<div class="fc-head">
				<span class="fc-title"></span>
				<span class="fc-badge"></span>
				<div class="fc-drag"></div>
				<button class="fc-btn fc-copy" type="button" title="Copiar as mensagens desta aba"></button>
				<button class="fc-btn fc-clear" type="button" title="Limpar esta aba (clique duas vezes para confirmar)"></button>
				<button class="fc-btn fc-gear" type="button" title="Configurar aba"></button>
				<button class="fc-btn fc-lock" type="button" title="Travar posição e tamanho do chat"></button>
				<button class="fc-btn fc-dock" type="button" title="Encaixar no chat"></button>
			</div>
			<div class="fc-body"></div>
		</div>`;

	let geo = { ...geometry };
	let idleTimer = null;
	let hovered = false;

	const fc = () => component.getRoot().querySelector('.fc');
	const resetIdle = (ms = IDLE_MS) => {
		clearTimeout(idleTimer);
		fc()?.classList.remove('idle');
		if (!owner.tabSettings(tab.id).idleFade) return;
		idleTimer = setTimeout(() => {
			if (hovered) return;
			// Com as configurações do chat abertas a aba não apaga: o "Fundo" mexido ali
			// precisa aparecer na hora (antes ela ficava no fundo de ocioso, #768).
			if (owner.settingsOpen?.()) return resetIdle(ms);
			fc()?.classList.add('idle');
			fc()?.classList.remove('touched');
		}, ms);
	};

	const placeHost = () => {
		Object.assign(component._host.style, {
			left: `${geo.x}px`,
			top: `${geo.y}px`,
			width: `${geo.width}px`,
			height: `${geo.height}px`
		});
	};
	const readGeometry = () => {
		geo = {
			x: parseFloat(component._host.style.left) || 0,
			y: parseFloat(component._host.style.top) || 0,
			width: parseFloat(component._host.style.width) || geo.width,
			height: parseFloat(component._host.style.height) || geo.height
		};
		onGeometry(geo);
	};

	component.init = function init() {
		const root = this.getRoot();
		root.querySelector('.fc-title').textContent = tab.name;
		root.querySelector('.fc-body').appendChild(log.element);
		this.draggable(root.querySelector('.fc-drag'));
		this.draggable(root.querySelector('.fc-title'));
		root.querySelector('.fc-dock').addEventListener('click', () => onDock());
		root.querySelector('.fc-gear').addEventListener('click', () => onSettings());
		root.querySelector('.fc-copy').addEventListener('click', () => onCopy?.());
		root.querySelector('.fc-clear').addEventListener('click', event => onClear?.(event.currentTarget));
		root.querySelector('.fc-lock').addEventListener('click', () => onLock?.());
		root.querySelector('.fc-head').addEventListener('contextmenu', event => {
			event.preventDefault();
			event.stopPropagation();
			onMenu(event);
		});
		const box = root.querySelector('.fc');
		// Redimensionar pelo WinResize (#1016). Travado, as pegas somem (.fc.locked > .ui-rs no CSS).
		// size(): o tamanho vai no host, com o teto da aba; 0 (clique duplo) = tamanho inicial da aba.
		const host = this._host;
		const fit = (value, key) => (value ? Math.min(FLOATING_SIZE.max[key], value) : FLOATING_SIZE.initial[key]);
		WinResize.attach(this, {
			box,
			target: () => host,
			min: { w: FLOATING_SIZE.min.width, h: FLOATING_SIZE.min.height },
			size: (w, h) => {
				geo.width = fit(w, 'width');
				geo.height = fit(h, 'height');
				host.style.width = `${geo.width}px`;
				host.style.height = `${geo.height}px`;
			},
			// puxando pela esquerda/por cima, o WinResize já desconta a escala do UIScale ao mover a janela
			onResize: () => log.relayout(),
			onEnd: () => { readGeometry(); globalThis.__windowPlace?.sizeChanged(component); },
		});
		component.placeSize = {   // #1362: tamanho de cada tela
			get: () => ({ w: Math.round(geo.width), h: Math.round(geo.height) }),
			set: s => {
				geo.width = fit(s.w, 'width');
				geo.height = fit(s.h, 'height');
				host.style.width = `${geo.width}px`;
				host.style.height = `${geo.height}px`;
				log.relayout();
			},
		};
		for (const handle of root.querySelectorAll('.fc > .ui-rs')) handle.addEventListener('mousedown', event => event.stopPropagation());
		for (const element of root.querySelectorAll('.fc-head, .fc > .ui-rs')) owner.guardPointer(element);
		box.addEventListener('pointerenter', event => {
			if (event.pointerType && event.pointerType !== 'mouse') return;
			hovered = true;
			resetIdle();
		});
		box.addEventListener('pointerleave', event => {
			if (event.pointerType && event.pointerType !== 'mouse') return;
			hovered = false;
			resetIdle();
		});
		owner.bindTouchWake(box, () => resetIdle(TOUCH_IDLE_MS));
		owner.keepTouches(this._host);
		box.addEventListener('mousedown', event => {
			if (event.button === 2) event.stopPropagation();
			this.focus();
		}, true);
	};

	component.onAppend = () => {
		placeHost();
		log.relayout();
		resetIdle();
	};
	component.onDragStop = (event, { moved, cancelled }) => {
		readGeometry();
		if (moved && !cancelled) onDrop(event);
	};
	component.cancelInteraction = () => {
		component.cancelDrag?.();
	};
	component.onRemove = () => {
		component.cancelInteraction();
		clearTimeout(idleTimer);
	};
	component.onScale = () => log.relayout();
	/** Acende a janela (saiu do ocioso) e recomeça a contagem; chamado ao mudar as configurações. */
	component.wake = () => resetIdle();
	component.setTitle = name => {
		const title = component.getRoot()?.querySelector('.fc-title');
		if (title) title.textContent = name;
	};
	component.setLocked = locked => {
		fc()?.classList.toggle('locked', !!locked);
		const button = component.getRoot()?.querySelector('.fc-lock');
		if (button) {
			button.classList.toggle('on', !!locked);
			button.title = locked ? 'Destravar posição e tamanho do chat' : 'Travar posição e tamanho do chat';
		}
	};
	component.restoreGeometry = () => {
		placeHost();
		component._fixPositionOverflow();
		log.relayout();
	};

	UIManager.addComponent(component);
	component.append();
	placeHost();
	component._fixPositionOverflow();
	component.setLocked(isLocked());
	return component;
}
