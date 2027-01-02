/** UI/Components/Descanso/DescansoResumo.js — a janela "Enquanto você descansava" (#1915): o que cada um caçou. A tabela é do ResumoGrupo.js. */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import { tabela, duracao, CSS } from './ResumoGrupo.js';

const win = new GUIComponent('DescansoResumo', `:host{width:720px;left:max(8px,calc(50vw - 360px));top:22vh}
.ui-win-body{max-height:56vh;overflow:auto;padding:10px 14px 12px}.tempo{color:var(--ui-tx-2);margin:0 0 6px}${CSS}`);
win.render = () => '<div class="ui-win" id="DescansoResumo"><div class="ui-win-title"><span class="ui-title-text">Enquanto você descansava</span>'
	+ '<button class="ui-titlebtn ui-x" title="Fechar (Esc)">×</button></div><div class="ui-win-body"><p class="tempo"></p><div class="t"></div></div></div>';
let dados = null;
win.init = function () {
	this.draggable('.ui-win-title');
	this.getRoot().querySelector('.ui-x').addEventListener('click', () => this.close());
};
win.abre = function (linhas, segundos) { dados = { linhas, segundos }; if (this.__active) this.desenha(); else this.append(); };
win.desenha = function () {
	if (!dados) return;
	const r = this.getRoot();
	r.querySelector('.tempo').textContent = `${duracao(dados.segundos)} de descanso`;
	r.querySelector('.t').replaceChildren(tabela(dados.linhas));
};
win.onAppend = function () { this.desenha(); };
win.close = function () { dados = null; if (this.__active) this.remove(); };
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	this.close();
	return false;
};
/** Teleporte desmonta as janelas: quem estava aberta volta (MapEngine, a cada mapa pronto). */
win.volta = function () { if (dados && !this.__active) this.append(); };
export default UIManager.addComponent(win);
