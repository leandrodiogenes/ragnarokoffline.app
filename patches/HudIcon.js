/**
 * UI/Components/AutoSellWindow/HudIcon.js — botão fixo da HUD para as janelas com um automático que liga e
 * desliga (Auto Sell, Auto Store e Central de Reciclagem), no mesmo visual do ícone do Auto Caça (BotIcon), com uma bolinha de estado
 * (verde = automático ligado).
 *
 * As coordenadas abaixo servem como fallback. HudButtonDock registra e posiciona
 * os atalhos compilados conforme a grade configurada pelo jogador no menu ESC.
 */
import UIManager from 'UI/UIManager.js';
import GUIComponent from 'UI/GUIComponent.js';

export const HUD_ROW2_TOP = 69;

/** `host` = CSS a mais do host (a cor do módulo: '--ui-mod:…;'); `icon.update(true | false | null)` acende a bolinha, que o Menu Esc e a HUD leem. */
export function makeHudIcon({ name, right, top = HUD_ROW2_TOP, title, svg, host = '', onClick, onAppend }) {
	const css = `:host{${host}right:${right}px;top:${top}px;width:48px;height:48px;z-index:60}
#${name}{position:relative;width:48px;height:48px}
#${name} button{width:43px;height:43px;padding:0;cursor:pointer;display:flex;align-items:center;justify-content:center}
#${name} svg{width:30px;height:30px;pointer-events:none;filter:drop-shadow(0 1px 1px #000)}
#${name} i{position:absolute;right:3px;bottom:3px;width:11px;height:11px;border-radius:50%;background:var(--ui-tx-3);border:1px solid rgba(0,0,0,.85);pointer-events:none}
#${name} i.on{background:var(--ui-ok);box-shadow:0 0 6px var(--ui-ok)}`;
	const icon = new GUIComponent(name, css);
	icon.render = () => `<div id="${name}"><button class="ui-hudbtn" title="${title}">${svg}</button><i></i></div>`;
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
