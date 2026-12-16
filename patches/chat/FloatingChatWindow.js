/**
 * Aba destacada do chat novo (#322): janela própria com o mesmo log, título,
 * configurar, encaixar de volta e redimensionar livre. Arraste o título para
 * o cabeçalho do chat para encaixar.
 */

import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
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
			<div class="cb-rz rz-n" data-rz="n"></div><div class="cb-rz rz-s" data-rz="s"></div>
			<div class="cb-rz rz-e" data-rz="e"></div><div class="cb-rz rz-w" data-rz="w"></div>
			<div class="cb-rz rz-ne" data-rz="ne"></div><div class="cb-rz rz-nw" data-rz="nw"></div>
			<div class="cb-rz rz-se" data-rz="se"></div><div class="cb-rz rz-sw" data-rz="sw"></div>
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
	let stopResize = () => {};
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
		for (const element of root.querySelectorAll('.fc-head, .cb-rz')) owner.guardPointer(element);
		const box = root.querySelector('.fc');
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

		root.querySelectorAll('.cb-rz').forEach(handle => {
			handle.addEventListener('mousedown', event => event.stopPropagation());
			handle.addEventListener('pointerdown', event => {
				if (event.button !== 0 || isLocked()) return;
				event.preventDefault();
				event.stopPropagation();
				stopResize();
				try {
					handle.setPointerCapture(event.pointerId);
				} catch (_e) {
					/* ponteiro já solto: segue sem captura */
				}
				const dir = handle.dataset.rz;
				const scale = this.scale || 1;
				const rect = this._host.getBoundingClientRect();
				const sx = rect.width / this._host.offsetWidth || scale;
				const sy = rect.height / this._host.offsetHeight || scale;
				// Mouse e janela separados: geo também tem x/y (posição da janela). A geometria
				// é relida do host: o jogo pode ter reposicionado a janela (mantê-la na tela).
				const mouse = { x: event.clientX, y: event.clientY };
				const host = this._host;
				geo = {
					x: parseFloat(host.style.left) || 0,
					y: parseFloat(host.style.top) || 0,
					width: parseFloat(host.style.width) || host.offsetWidth || geo.width,
					height: parseFloat(host.style.height) || host.offsetHeight || geo.height
				};
				const start = { ...geo };
				fc()?.classList.add('resizing');
				handle.classList.add('on');
				const clamp = (value, key) => Math.max(FLOATING_SIZE.min[key], Math.min(FLOATING_SIZE.max[key], value));
				const resize = move => {
					const dx = (move.clientX - mouse.x) / sx;
					const dy = (move.clientY - mouse.y) / sy;
					const next = { ...start };
					if (dir.includes('e')) next.width = clamp(start.width + dx, 'width');
					if (dir.includes('s')) next.height = clamp(start.height + dy, 'height');
					if (dir.includes('w')) {
						next.width = clamp(start.width - dx, 'width');
						next.x = start.x + (start.width - next.width) * scale;
					}
					if (dir.includes('n')) {
						next.height = clamp(start.height - dy, 'height');
						next.y = start.y + (start.height - next.height) * scale;
					}
					geo = next;
					placeHost();
					log.relayout();
				};
				stopResize = () => {
					fc()?.classList.remove('resizing');
					handle.classList.remove('on');
					window.removeEventListener('pointermove', resize);
					window.removeEventListener('pointerup', stopResize);
					window.removeEventListener('pointercancel', stopResize);
					window.removeEventListener('blur', stopResize);
					stopResize = () => {};
					readGeometry();
				};
				window.addEventListener('pointermove', resize);
				window.addEventListener('pointerup', stopResize);
				window.addEventListener('pointercancel', stopResize);
				window.addEventListener('blur', stopResize);
			});
		});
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
		stopResize();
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
