/**
 * Pílula da Viagem (#1714): diz para onde a ida e volta leva agora e vai ao clique ou toque. Ao lado, o botão redondo: tocar abre a janela,
 * segurar 0,3 s abre a roda (no tablet pelo Moonlight, segurar uma tecla não chega). Arrasta pela pílula; lugar e tamanho fixos.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import V, { cell } from './Viagem.js';
import Roda from './ViagemRoda.js';
import win, { wheelOrWindow } from './ViagemWindow.js';

const css = `:host{width:324px;height:46px;--ui-mod:#3cb5a0}
#ViagemPilula{display:flex;gap:8px;width:324px;height:46px;font:var(--ui-fs)/1.25 var(--ui-font);color:var(--ui-tx);user-select:none;-webkit-user-select:none;touch-action:none}
#ViagemPilula button{box-sizing:border-box;height:46px;border:1px solid var(--ui-line-2);background:var(--ui-bg);color:var(--ui-tx);box-shadow:var(--ui-shadow-sm);cursor:pointer;font:inherit;padding:0;touch-action:none}
#ViagemPilula button:hover:enabled{border-color:var(--ui-ac)}
#ViagemPilula button:disabled{cursor:default}
.go{width:270px;display:flex;align-items:center;gap:9px;padding:0 14px 0 9px!important;border-radius:23px;text-align:left}
.go .ui-kbd{flex:none;min-width:24px;text-align:center}
.tx{flex:1;min-width:0}
.go:disabled .tx{opacity:.6}
.tx b,.tx small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tx small{color:var(--ui-tx-2);font-size:calc(var(--ui-fs) - 1.5px);font-variant-numeric:tabular-nums}
.op{width:46px;flex:none;display:grid;place-items:center;border-radius:50%}
.op:hover{color:var(--ui-ac)!important}
.op svg{width:24px;height:24px;pointer-events:none}`;
const HOLD = 300, SLIDE = 24;
const pill = new GUIComponent('ViagemPilula', css);
pill.render = () => `<div id="ViagemPilula" class="ui-widget"><button class="go"><span class="ui-kbd"></span><span class="tx"><b></b><small></small></span></button>
<button class="op" title="Viagem: toque abre a janela, segure para a roda"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.4"/></svg></button></div>`;
pill.needFocus = false;
pill.mouseMode = GUIComponent.MouseMode.STOP;

const $ = s => pill.getRoot().querySelector(s);
const set = (node, text) => { if (node.textContent !== text) node.textContent = text; };
function draw() {
	if (!pill.__active) return;
	pill._host.style.display = V.pref.pill ? '' : 'none';
	const to = V.backTo(), key = Hotkeys.label(Hotkeys.get('viagem.volta')?.key()), go = $('.go');
	go.disabled = !to;
	go.title = to ? `${to.home ? 'Ir para casa' : 'Voltar ao farm'}: ${to.name}` : 'Saia de um mapa com monstros e a volta aparece aqui';
	set($('.ui-kbd'), key || '⇄');
	set($('.tx b'), to ? (to.home ? (V.homePt() ? `Ir para ${to.name}` : 'Ir para o ponto de save') : `Voltar para ${to.name}`) : 'Ida e volta');
	set($('.tx small'), to ? `${to.map}${to.x ? `  ${cell(to.x, to.y)}` : ''}` : V.ready ? 'sem lugar para voltar ainda' : V.failed ? 'sem resposta do servidor' : 'lendo…');
}
let onButton = false, swallow = false;
pill.init = function () {
	this.draggable('#ViagemPilula');
	this.dragThreshold = 6;
	this.canStartDrag = () => !onButton;
	this.onDragStop = (_event, { moved }) => { if (moved) { swallow = true; setTimeout(() => { swallow = false; }, 400); } };
	this._host.style.left = `${Math.max(10, Math.round(window.innerWidth / 2) + 210)}px`;   // só a 1ª vez: depois vale a âncora do WindowPlace
	this._host.style.top = '16px';
	const r = this.getRoot(), b = r.querySelector('.op');
	r.addEventListener('pointerdown', e => { onButton = !!e.target.closest('.op'); }, true);
	r.addEventListener('touchstart', e => { onButton = !!e.target.closest('.op'); }, { capture: true, passive: true });
	r.addEventListener('click', e => { if (swallow) { swallow = false; e.preventDefault(); e.stopImmediatePropagation(); } }, true);
	r.querySelector('.go').addEventListener('click', () => V.back());
	let wait = 0, start = null, held = false;
	const stop = () => { clearTimeout(wait); wait = 0; };
	b.addEventListener('pointerdown', e => {
		if (e.button) return;
		held = false;
		start = [e.clientX, e.clientY];
		try { b.setPointerCapture(e.pointerId); } catch { /* ponteiro sintético */ }
		stop();
		wait = setTimeout(() => { held = true; wheelOrWindow(true, start); }, HOLD);
	});
	b.addEventListener('pointerup', e => {   // segurou, arrastou até o destino e soltou: já viaja; só soltou: a roda fica aberta
		stop();
		if (held && start && Roda.shown() && Math.hypot(e.clientX - start[0], e.clientY - start[1]) > SLIDE) Roda.choose(e.clientX, e.clientY);
		start = null;
	});
	b.addEventListener('pointercancel', () => { stop(); start = null; });
	b.addEventListener('contextmenu', e => { if (start || held) e.preventDefault(); });   // segurar no toque é a roda; o botão direito abre o menu do widget
	b.addEventListener('click', () => { if (held) { held = false; return; } win.toggle(); });
};
pill.onAppend = draw;
V.onChange(draw);
window.addEventListener('ro-hotkey-changed', draw);
export default UIManager.addComponent(pill);
