/**
 * UI/Components/PosicoesWindow/PosicoesWindow.js — Esc → "Janelas na tela" (épico 41, #587).
 *
 * Opções do UI/WindowPlace.js: posição fixa (como antes) ou presa à borda/centro mais próximo, lembrar a disposição de cada
 * tamanho de tela, guia ao arrastar; tamanho em % de cada widget (#1753, UI/WidgetSize.js); lista das telas lembradas (Esquecer) e de onde cada janela aberta está presa.
 * Preferência no localStorage ('Posicoes'), entra nas cópias do launcher (grupo Janelas). Plano: ro-source/POSICOES-PROJECT.md.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Renderer from 'Renderer/Renderer.js';
import WindowPlace from 'UI/WindowPlace.js';
import WidgetSize from 'UI/WidgetSize.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import { anchorFor } from 'UI/WindowPlaceMath.js';

const CSS = `
:host{width:640px;max-width:calc(100vw - 20px);--ui-mod:#6a9fd8}
#PosicoesWindow{display:flex;flex-direction:column;position:relative;max-height:calc(100vh - 40px)}
.pw-title{touch-action:none}
.ui-win-body{display:flex;flex-direction:column;gap:var(--ui-gap);padding:var(--ui-pad);overflow:auto;min-height:0}
.pw-modes{display:flex;flex-direction:column;gap:9px;padding:4px 12px 12px}
.pw-modes .ui-radio{align-items:flex-start}
.pw-modes .ui-radio i{margin-top:1px}
.pw-modes small{display:block;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 1px);margin-top:2px}
.pw-list .ui-li{cursor:default;gap:10px}
.pw-list .grow{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pw-list .n{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 1px);white-space:nowrap}
.pw-list .ui-li:last-child{border-bottom:0}
.pw-wins{max-height:180px;overflow:auto}
.pw-sizes{display:grid;grid-template-columns:1fr 1fr;gap:2px 22px;padding:2px 12px 10px}
.pw-sz{display:flex;align-items:center;gap:5px;min-width:0;min-height:32px}
.pw-sz .nm{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pw-sz.set .nm{color:var(--ui-ac);font-weight:600}
.pw-sz .ui-num{flex:none}
.pw-sz .ui-num input{width:34px}
.pw-sz .ui-iconbtn{flex:none}
.pw-th{display:flex;align-items:center;gap:8px;min-width:0;min-height:34px}
.pw-th .nm{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pw-th .ui-select{flex:none;width:136px}
.pw-th select{width:100%}
.pw-hint{padding:0 12px 8px;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 1px)}
.pw-wins .a{color:var(--ui-tx-2);font-size:calc(var(--ui-fs) - 1px);white-space:nowrap}
.pw-empty{padding:10px 12px;color:var(--ui-tx-3)}
.pw-dis{opacity:.5;pointer-events:none}
.ui-dialog{z-index:110}
.ui-dialog[hidden]{display:none}
`;

/** Nome que o jogador reconhece; o resto aparece pelo nome do componente. */
const NAMES = {
	...WidgetSize.WIDGETS, CacadasTracker: 'Rastreador de Caçadas', CacadasMvpTracker: 'Rastreador de MVPs', GuiaQuestsWidget: 'Quadro do Guia de Quests',
	ShortCut: 'Barra de atalhos', ShortCuts: 'Barras de atalhos extras', ChatBox: 'Chat', BasicInfo: 'Informações básicas',
	BasicInfoV5: 'Informações básicas', BasicInfoV4: 'Informações básicas', InventoryV3: 'Mochila', EquipmentV4: 'Equipamento', StorageV3: 'Kafra', SkillListV2: 'Habilidades',
	PosicoesWindow: 'Janelas na tela', FPS: 'FPS',
};
const nameOf = c => NAMES[c.name] || c.name;

const win = new GUIComponent('PosicoesWindow', CSS);
win.render = () => `<div id="PosicoesWindow" class="ui-win">
<div class="pw-title ui-win-title"><span class="ui-title-text">Janelas na tela</span>
	<button class="pw-close ui-titlebtn ui-x" title="Fechar (Esc)">×</button></div>
<div class="ui-win-body">
	<div class="ui-card"><h3 class="ui-sec">Quando o tamanho da tela muda</h3>
		<div class="pw-modes">
			<label class="ui-radio"><input type="radio" name="pw-mode" value="fixo"><i></i><span>Posição fixa (como antes)
				<small>Cada janela guarda x e y. Numa tela maior fica no mesmo número de pixels.</small></span></label>
			<label class="ui-radio"><input type="radio" name="pw-mode" value="ancora"><i></i><span>Manter a distância até a borda ou o centro mais próximo
				<small>Recomendado. Colada à direita continua à direita; no centro continua no centro.</small></span></label>
		</div>
		<div class="ui-row pw-opt"><div class="lab">Lembrar a disposição de cada tamanho de tela<small>Onde fica cada janela, e o tamanho dos widgets, do chat e da barra de atalhos.</small></div>
			<label class="ui-switch"><input type="checkbox" data-k="porTela"><i></i></label></div>
		<div class="ui-row pw-opt"><div class="lab">Mostrar a guia ao arrastar<small>Linha até a borda ou o centro que a janela vai lembrar.</small></div>
			<label class="ui-switch"><input type="checkbox" data-k="guia"><i></i></label></div>
	</div>
	<div class="ui-card"><h3 class="ui-sec">Tamanho dos widgets<span class="grow"></span><button class="ui-btn sm ghost pw-size-all" title="Volta todos os widgets a 100% nesta tela">Todos a 100%</button></h3>
		<div class="pw-hint">Também pelo botão direito no próprio widget. <span class="pw-size-where"></span></div>
		<div class="pw-sizes">${Object.entries(WidgetSize.WIDGETS).map(([name, label]) => `<div class="pw-sz" data-w="${name}"><span class="nm" title="${label}">${label}</span>
			<span class="ui-num"><button data-s="-1" title="Menor">−</button><input type="text" inputmode="numeric" aria-label="Tamanho: ${label}"><span class="suf">%</span><button data-s="1" title="Maior">+</button></span>
			<button class="ui-iconbtn" data-s="0" title="Voltar a 100%">↺</button></div>`).join('')}</div></div>
	<div class="ui-card"><h3 class="ui-sec">Tema dos widgets<span class="grow"></span><button class="ui-btn sm ghost pw-theme-all" title="Todos os widgets passam a seguir o tema de Esc → Aparência">Todos iguais às janelas</button></h3>
		<div class="pw-hint">Também pelo botão direito no próprio widget. Vale em todas as telas.</div>
		<div class="pw-sizes pw-themes">${Object.entries(WidgetSize.WIDGETS).map(([name, label]) => `<label class="pw-th"><span class="nm" title="${label}">${label}</span>
			<span class="ui-select"><select data-tema="${name}">${WidgetSize.TEMAS.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></span></label>`).join('')}</div></div>
	<div class="ui-card pw-opt"><h3 class="ui-sec">Telas lembradas<span class="grow"></span><span class="n pw-ntelas"></span></h3>
		<div class="pw-list pw-telas ui-list"></div></div>
	<div class="ui-card pw-opt"><h3 class="ui-sec">Janelas abertas<span class="grow"></span><span class="n pw-tela"></span></h3>
		<div class="pw-list pw-wins ui-list"></div></div>
</div>
<div class="ui-win-foot"><button class="ui-btn pw-bring" title="Põe cada janela aberta no lugar dela nesta tela, dentro da tela">Trazer todas para a tela</button>
	<span class="grow"></span><button class="ui-btn ghost pw-forget-all">Esquecer as posições lembradas</button></div>
<div class="ui-dialog pw-dlg" hidden><div class="box"><h3>Esquecer as posições lembradas?</h3>
	<p>As telas lembradas são apagadas. Cada janela passa a se prender à borda ou ao centro mais próximo de onde está agora.</p>
	<div class="acts"><button class="ui-btn ghost" data-dlg="0">Cancelar</button><button class="ui-btn pri" data-dlg="1">Esquecer</button></div></div></div>
</div>`;
win.needFocus = true;

const r = () => win.getRoot();
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const size = () => [Renderer.width || window.innerWidth, Renderer.height || window.innerHeight];
const sizeText = (w, h) => `${w} × ${h}`;
function when(t) {
	if (!t) return '';
	const min = Math.round((Date.now() - t) / 60000);
	if (min < 2) return 'agora';
	if (min < 60) return `há ${min} min`;
	const d = new Date(t), today = new Date();
	const hm = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
	if (d.toDateString() === today.toDateString()) return `hoje ${hm}`;
	return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}
/** Põe todas as janelas abertas no lugar (âncora + dentro da tela), como numa mudança de tamanho. */
const bring = () => UIManager.fixResizeOverflow(...size());

/** Só os números e o que está desligado mudam: a lista é sempre a mesma, no mesmo lugar. */
function syncSizes() {
	const { min, max } = WidgetSize.SCALE, s = WindowPlace.state;
	r().querySelector('.pw-size-where').textContent = s.on && s.porTela ? 'Cada tamanho de tela lembra o seu.' : 'Vale em todas as telas.';
	for (const row of r().querySelectorAll('.pw-sz')) {
		const name = row.dataset.w, n = WidgetSize.get(name), why = WidgetSize.off(name), input = row.querySelector('input'), [less, more, back] = row.querySelectorAll('[data-s]');
		if (r().activeElement !== input) input.value = String(n);
		row.classList.toggle('set', n !== 100);
		row.title = why;
		input.disabled = !!why;
		less.disabled = !!why || n <= min;
		more.disabled = !!why || n >= max;
		back.disabled = !!why || n === 100;
	}
}

function syncThemes() { for (const s of r().querySelectorAll('[data-tema]')) s.value = WidgetSize.theme(s.dataset.tema); }

function sync() {
	if (!win.__active) return;
	syncSizes();
	syncThemes();
	const s = WindowPlace.state, root = r();
	for (const radio of root.querySelectorAll('input[name="pw-mode"]')) radio.checked = radio.value === (s.on ? 'ancora' : 'fixo');
	for (const box of root.querySelectorAll('[data-k]')) box.checked = !!s[box.dataset.k];
	for (const part of root.querySelectorAll('.pw-opt')) part.classList.toggle('pw-dis', !s.on);

	const [W, H] = size(), cur = WindowPlace.currentScreen(), screens = WindowPlace.screens();
	root.querySelector('.pw-ntelas').textContent = s.porTela ? `${screens.length} de 8` : 'desligado';
	const telas = root.querySelector('.pw-telas');
	telas.replaceChildren();
	if (!s.porTela || !screens.length) telas.append(el('div', 'pw-empty', s.porTela ? 'Nenhuma ainda. Arraste uma janela para lembrar esta tela.' : 'Ligue "Lembrar a disposição" para cada tela ter a sua.'));
	for (const t of screens) {
		const row = el('div', 'ui-li' + (t.key === cur ? ' on' : ''));
		const name = el('span', 'grow', sizeText(t.w, t.h));
		if (t.key === cur) name.append(' ', el('span', 'ui-tag ok', 'agora'));
		const forget = el('button', 'ui-btn sm ghost', 'Esquecer');
		forget.title = 'Apaga só a lembrança desta tela; a posição geral de cada janela fica';
		forget.addEventListener('click', () => { WindowPlace.forget(t.key); bring(); });
		row.append(name, el('span', 'n', t.n === 1 ? '1 janela' : `${t.n} janelas`), el('span', 'n', when(t.usada)), forget);
		telas.append(row);
	}

	root.querySelector('.pw-tela').textContent = `tela ${sizeText(W, H)}`;
	const wins = root.querySelector('.pw-wins');
	wins.replaceChildren();
	const open = Object.values(UIManager.components || {})
		.filter(c => c?.__active && WindowPlace.eligible(c) && c._host?.isConnected && c._host.style.display !== 'none')
		.sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'pt-BR'));
	if (!open.length) wins.append(el('div', 'pw-empty', 'Nenhuma janela arrastável aberta.'));
	for (const c of open) {
		const found = anchorFor(s, c.name, W, H);
		const row = el('div', 'ui-li');
		row.title = found?.screen ? `Lembrança da tela ${found.screen.replace('x', ' × ')}` : 'Posição geral (a do último arraste)';
		row.append(el('span', 'grow', nameOf(c)), el('span', 'a', found ? WindowPlace.anchorText(found.anchor) : 'ainda não movida'));
		wins.append(row);
	}
}

win.open = function () {
	if (!this.__active) this.append();
	else this.focus?.();
};
win.close = function () { this.remove(); };
win.toggle = function () { if (this.__active) this.close(); else this.open(); };
win.init = function () {
	this._host.style.left = `${Math.max(0, (window.innerWidth - 640) / 2)}px`;
	this._host.style.top = '90px';
	this.draggable('.pw-title');
	const root = this.getRoot(), dlg = root.querySelector('.pw-dlg');
	root.querySelector('.pw-close').addEventListener('click', () => this.close());
	root.querySelector('.pw-bring').addEventListener('click', () => { bring(); sync(); });
	root.querySelector('.pw-forget-all').addEventListener('click', () => { dlg.hidden = false; });
	dlg.addEventListener('click', e => {
		const b = e.target.closest('[data-dlg]');
		if (!b) return;
		dlg.hidden = true;
		if (b.dataset.dlg === '1') { WindowPlace.forgetAll(); bring(); }
	});
	const sizes = root.querySelector('.pw-sizes');
	const put = (name, n) => { WidgetSize.set(name, n); syncSizes(); };
	sizes.addEventListener('click', e => {
		const b = e.target.closest('[data-s]'), name = b?.closest('.pw-sz').dataset.w;
		if (b) put(name, +b.dataset.s ? WidgetSize.get(name) + b.dataset.s * WidgetSize.SCALE.step : 100);
	});
	sizes.addEventListener('keydown', e => { if (e.target.matches('input')) { if (e.key !== 'Escape') e.stopPropagation(); if (e.key === 'Enter') e.target.blur(); } });
	root.querySelector('.pw-theme-all').addEventListener('click', () => { for (const name of Object.keys(WidgetSize.WIDGETS)) if (WidgetSize.theme(name) !== 'app') WidgetSize.setTheme(name, 'app'); });
	UiTheme.on(() => { if (win.__active) syncThemes(); });
	root.querySelector('.pw-size-all').addEventListener('click', () => { WidgetSize.resetAll(); syncSizes(); });
	root.addEventListener('change', e => {
		const t = e.target, row = t.closest('.pw-sz');
		if (t.dataset.tema) { WidgetSize.setTheme(t.dataset.tema, t.value); t.blur(); return; }
		if (row) { const n = parseInt(t.value, 10); t.blur(); put(row.dataset.w, Number.isFinite(n) ? n : WidgetSize.get(row.dataset.w)); return; }
		if (t.name === 'pw-mode') WindowPlace.set({ on: t.value === 'ancora' });
		else if (t.dataset.k) WindowPlace.set({ [t.dataset.k]: t.checked });
		bring();
	});
	WindowPlace.onChange(() => sync());
};
win.onAppend = function () { sync(); };
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	const dlg = this.getRoot().querySelector('.pw-dlg');
	if (!dlg.hidden) dlg.hidden = true;
	else this.close();
	return false;
};

export default UIManager.addComponent(win);
