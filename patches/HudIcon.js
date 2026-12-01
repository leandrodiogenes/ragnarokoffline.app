/**
 * UI/Components/AutoSellWindow/HudIcon.js — botão fixo da HUD para as janelas do Auto Sell e do
 * Auto Store, no mesmo visual do ícone do Auto Caça (BotIcon), com uma bolinha de estado
 * (verde = automático ligado).
 *
 * Os ícones dos módulos ficam numa fila no topo (top 17): 145 Cash, 195 Bounty, 247 Caçadas,
 * 299 Afixos, 351 Mercado, 403 Selo, 455 Auto Caça. Estes dois abrem uma SEGUNDA fila logo
 * abaixo (top 69): 455 Auto Sell e 403 Auto Store.
 */
import UIManager from 'UI/UIManager.js';
import GUIComponent from 'UI/GUIComponent.js';

export const HUD_ROW2_TOP = 69;

export function makeHudIcon({ name, right, top = HUD_ROW2_TOP, title, svg, onClick, onAppend }) {
	const css = `:host{right:${right}px;top:${top}px;width:48px;height:48px;z-index:60}
#${name}{position:relative;width:48px;height:48px}
#${name} button{width:43px;height:43px;padding:0;border:1px solid #b89149;border-radius:8px;background:linear-gradient(#2c3f5a,#22262d);cursor:pointer;box-shadow:0 2px 6px #0008;display:flex;align-items:center;justify-content:center}
#${name} button:hover{border-color:#ffe1a0;background:linear-gradient(#3b5578,#2b3038)}
#${name} svg{width:30px;height:30px;pointer-events:none;filter:drop-shadow(0 1px 1px #000)}
#${name} i{position:absolute;right:3px;bottom:3px;width:11px;height:11px;border-radius:50%;background:#5b5f66;border:1px solid #111;pointer-events:none}
#${name} i.on{background:#43b05c;box-shadow:0 0 6px #5fe07a}`;
	const icon = new GUIComponent(name, css);
	icon.render = () => `<div id="${name}"><button title="${title}">${svg}</button><i></i></div>`;
	icon.needFocus = false;
	icon.mouseMode = GUIComponent.MouseMode.CROSS;
	let state = null;  // null = ainda não sabe
	icon.init = function () {
		const button = this.getRoot().querySelector('button');
		button.addEventListener('mousedown', event => event.stopImmediatePropagation());
		button.addEventListener('click', () => onClick());
	};
	/** on: true/false (automático ligado/desligado) ou null (ainda não sabe). */
	icon.update = function (on) {
		if (on !== undefined) state = on;
		const root = this.getRoot?.();
		const dot = root?.querySelector('i');
		if (!dot) return;
		dot.className = state ? 'on' : '';
		root.querySelector('button').title = state === null ? title : `${title} (${state ? 'ligado' : 'desligado'})`;
	};
	icon.onAppend = function () {
		this.update();
		onAppend?.();
	};
	return UIManager.addComponent(icon);
}
