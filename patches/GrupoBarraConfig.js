/**
 * UI/Components/GrupoWidget/GrupoBarraConfig.js — "Configurar a barra" do Grupo (#1749): ⚙ da barra, botão direito nela, ou janela do Grupo →
 * Opções do grupo. Muda a barra na hora, e a escolha vale para o tamanho de tela de agora (WindowPlace.placeSize, no GrupoWidget.js).
 * As opções de cada desenho vêm do GrupoDesenhos.js: a que ele não tem fica desligada no mesmo lugar, e nada anda na janela.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import WindowPlace from 'UI/WindowPlace.js';
import WidgetSize from 'UI/WidgetSize.js';
import { SCALE } from 'UI/WindowPlaceMath.js';
import { config, configura, configuraPadrao } from './GrupoWidget.js';
import { DESENHOS, OPCOES, ONDE, PESO, DESTAQUE, LUGAR_BOTOES, QUAIS, opcoesDe } from './GrupoDesenhos.js';

// miniaturas dos desenhos: b = cartão, r = retrato, v = vida, s = SP
const M = {
	classico: '<path class="b" d="M4 6h40v28H4zM48 6h40v28H48z"/><path class="v" d="M8 19h26M52 19h32"/><path class="s" d="M8 25h30M52 25h20"/>',
	a: '<path class="b" d="M12 4h20v32H12zM36 4h20v32H36zM60 4h20v32H60z"/><path class="r" d="M22 9a5 5 0 1 1 0 10 5 5 0 0 1 0-10zM46 9a5 5 0 1 1 0 10 5 5 0 0 1 0-10zM70 9a5 5 0 1 1 0 10 5 5 0 0 1 0-10z"/><path class="v" d="M15 26h14M39 26h9M63 26h14"/><path class="s" d="M15 31h10M39 31h14M63 31h8"/>',
	b: '<path class="b" d="M6 5h80v13H6zM6 22h80v13H6z"/><path class="vc" d="M6 5h66v13H6zM6 22h44v13H6z"/>',
	c: '<path class="r" d="M12 7a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM12 24a4 4 0 1 1 0 8 4 4 0 0 1 0-8z"/><path class="v" d="M22 9h60M22 26h44"/><path class="s" d="M22 15h48M22 32h58"/>',
	d: '<path class="b" d="M6 9h80v25H6z"/><path class="r" d="M20 4a7 7 0 0 1 4 13c5 2 7 8 7 17H9c0-9 2-15 7-17a7 7 0 0 1 4-13z"/><path class="v" d="M38 18h42"/><path class="s" d="M38 25h30"/>',
	e: '<path class="b" d="M4 9h46v25H4zM54 17h9v17h-9zM66 17h9v17h-9zM78 17h9v17h-9z"/><path class="r" d="M15 4a6 6 0 0 1 3 11c4 2 6 8 6 19H6c0-11 2-17 6-19a6 6 0 0 1 3-11zM58.500 20a2.500 2.500 0 1 1 0 5 2.500 2.500 0 0 1 0-5zM70.500 20a2.500 2.500 0 1 1 0 5 2.500 2.500 0 0 1 0-5zM82.500 20a2.500 2.500 0 1 1 0 5 2.500 2.500 0 0 1 0-5z"/><path class="v" d="M28 19h18M56 30h5M68 30h5M80 30h5"/><path class="s" d="M28 25h13"/>',
};

const CSS = `
:host{width:900px;--ui-mod:#6f9bd1}
.gc-title{touch-action:none}
.gc-d{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;padding:4px 12px 12px}
.gc-d button{display:flex;flex-direction:column;align-items:center;gap:4px;padding:7px 4px 6px;border:1px solid var(--ui-line-2);border-radius:var(--ui-r-md);background:var(--ui-tile);color:var(--ui-tx-2);cursor:pointer;font:inherit}
.gc-d button:hover{border-color:var(--ui-ac-line);color:var(--ui-tx)}
.gc-d button.on{border-color:var(--ui-ac);box-shadow:0 0 0 1px var(--ui-ac);background:var(--ui-ac-soft);color:var(--ui-tx);font-weight:600}
.gc-d svg{width:92px;height:40px;fill:none;stroke-width:3;stroke-linecap:round}
.gc-d .b{fill:var(--ui-well);stroke:var(--ui-line-2);stroke-width:1}
.gc-d .r{fill:var(--ui-tx-3);stroke:none}
.gc-d .v{stroke:var(--ui-hp)}
.gc-d .vc{fill:var(--ui-hp);opacity:.5}
.gc-d .s{stroke:var(--ui-sp)}
.gc-g{display:grid;grid-template-columns:1fr 1fr;gap:5px 14px;padding:4px 12px 12px}
.gc-g .ui-switch{min-width:0}
.gc-g .ui-switch:has(:disabled){opacity:.45;cursor:default}
.gc-pe{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 1px)}
.gc-num{width:120px}
.gc-2{display:grid;grid-template-columns:1fr 1fr;gap:10px;align-items:start}
.gc-2>div{display:flex;flex-direction:column;gap:10px;min-width:0}
.gc-q{display:flex;gap:4px}
.gc-q button{width:30px;height:28px;padding:0;border:1px solid var(--ui-line-2);border-radius:var(--ui-r-sm);background:var(--ui-tile);color:var(--ui-tx-3);font:14px/1 var(--ui-font);cursor:pointer}
.gc-q button:hover:enabled{border-color:var(--ui-ac)}
.gc-q button.on{border-color:var(--ui-ac);background:var(--ui-ac-soft);color:var(--ui-ac)}
.gc-q button:disabled{opacity:.45;cursor:default}
`;
const win = new GUIComponent('GrupoBarraConfig', CSS);
const seg = (k, v) => `<span class="ui-seg">${v.map(([x, t]) => `<button data-k="${k}" data-v="${x}">${t}</button>`).join('')}</span>`;
const numero = (k, suf, dica) => `<span class="ui-num gc-num" title="${dica}"><button data-n="${k}" data-d="-1">−</button><input type="text" inputmode="numeric" data-i="${k}"><span class="suf">${suf}</span><button data-n="${k}" data-d="1">+</button></span>`;
win.render = () => `<div id="GrupoBarraConfig" class="ui-win">
	<div class="ui-win-title gc-title"><span class="ui-title-text">Configurar a barra do Grupo</span><button class="ui-titlebtn ui-x" data-a="x" title="Fechar (Esc)">×</button></div>
	<div class="ui-win-body"><div class="gc-2"><div>
		<div class="ui-card"><h3 class="ui-sec">Desenho</h3><div class="gc-d">${Object.entries(DESENHOS).map(([k, d]) => `<button data-k="d" data-v="${k}" title="${d.dica}"><svg viewBox="0 0 92 40">${M[k]}</svg>${d.nome}</button>`).join('')}</div></div>
		<div class="ui-card"><h3 class="ui-sec">Como fica</h3>
			<div class="ui-row"><div class="lab">Posição</div>${seg('horiz', [['1', 'Deitada'], ['', 'Em pé']])}</div>
			<div class="ui-row"><div class="lab">Tamanho</div>${numero('zoom', '%', `De ${SCALE.min}% a ${SCALE.max}%`)}</div>
			<div class="ui-row"><div class="lab">Por linha<small>0 = automático</small></div>${numero('cols', '', 'Quantos personagens em cada linha')}</div>
			<div class="ui-row"><div class="lab">Tema</div><span class="ui-select"><select data-tema>${WidgetSize.TEMAS.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></span></div></div>
		</div><div>
		<div class="ui-card"><h3 class="ui-sec">O que aparece</h3>
			<div class="gc-g">${Object.entries(OPCOES).map(([k, [t, d]]) => `<label class="ui-switch" title="${d || t}"><input type="checkbox" data-o="${k}"><i></i>${t}</label>`).join('')}</div>
			<div class="ui-row"><div class="lab" title="Onde ficam os seis espaços de comida nos retratos">Lugar da comida</div>${seg('onde', ONDE)}</div></div>
		<div class="ui-card"><h3 class="ui-sec">Destaque e peso</h3>
			<div class="ui-row"><div class="lab">Quem você joga</div>${seg('destaque', DESTAQUE)}</div>
			<div class="ui-row"><div class="lab" title="Com 70% ele para de regenerar; com 90%, para de atacar">Peso</div>${seg('peso', PESO)}</div></div>
		<div class="ui-card"><h3 class="ui-sec">Botões</h3>
			<div class="ui-row"><div class="lab">Lugar</div>${seg('bts', LUGAR_BOTOES)}</div>
			<div class="ui-row"><div class="lab">Quais aparecem</div><span class="gc-q">${QUAIS.map(([a, ic, t]) => `<button data-q="${a}" title="${t}">${ic}</button>`).join('')}</span></div></div>
	</div></div></div>
	<div class="ui-win-foot"><span class="gc-pe"></span><span class="grow"></span><button class="ui-btn ghost" data-a="padrao" title="Volta este desenho ao padrão, nesta tela">Voltar ao padrão</button></div></div>`;
win.needFocus = true;
const $$ = s => [...(win.getRoot()?.querySelectorAll(s) || [])];
const LIMITE = { zoom: [SCALE.min, SCALE.max, SCALE.step], cols: [0, 12, 1] };
const valor = (c, k) => (k === 'cols' ? c.cols?.[c.horiz ? 'h' : 'v'] || 0 : c.zoom);
function desenha() {
	const c = config(), op = opcoesDe(c.d, c.op?.[c.d]), velho = c.d === 'classico';
	for (const b of $$('[data-k]')) {
		const { k, v } = b.dataset;
		b.classList.toggle('on', k === 'd' ? c.d === v : k === 'horiz' ? !!c.horiz === !!v : op[k] === v);
		b.disabled = k === 'onde' ? op.onde === undefined || !(c.d === 'e' ? op.mini : op.comida) : k === 'bts' ? velho || !op.botoes : k === 'destaque' || k === 'peso' ? velho : false;
	}
	for (const t of $$('[data-tema]')) { t.value = WidgetSize.theme('GrupoWidget'); t.title = c.d === 'c' ? 'Sem painel, o texto fica direto no jogo: dos temas claros só muda a família' : ''; }
	for (const b of $$('[data-q]')) { b.classList.toggle('on', !velho && op.quais.split(',').includes(b.dataset.q)); b.disabled = velho || !op.botoes; }
	for (const i of $$('[data-i]')) { if (win.getRoot().activeElement !== i) i.value = String(valor(c, i.dataset.i)); i.disabled = velho; }
	for (const b of $$('[data-n]')) b.disabled = velho;
	for (const i of $$('[data-o]')) { i.checked = !!op[i.dataset.o]; i.disabled = op[i.dataset.o] === undefined; }
	const p = win.getRoot().querySelector('.gc-pe'), [w, h] = WindowPlace.screen?.() || [innerWidth, innerHeight], porTela = WindowPlace.state?.on !== false && WindowPlace.state?.porTela !== false;
	p.textContent = porTela ? `Vale nesta tela: ${w} × ${h}` : 'Vale em todas as telas';
	p.title = porTela ? 'Cada tamanho de tela guarda a sua barra: troque de monitor e ela volta como você deixou nele.' : 'Ligue "lembrar cada tela" em Esc → Janelas na tela para ter uma barra por monitor.';
}
function poe(k, v) {
	const [min, max] = LIMITE[k], n = Math.max(min, Math.min(max, Math.round(Number(v)) || 0)), c = config();
	configura(k === 'cols' ? { cols: { ...c.cols, [c.horiz ? 'h' : 'v']: n } } : { zoom: n || 100 });
	desenha();
}
win.init = function () {
	this._host.style.left = `${Math.max(0, (innerWidth - 900) / 2)}px`;
	this._host.style.top = '80px';
	this.draggable('.gc-title');
	const r = this.getRoot();
	r.addEventListener('click', e => {
		const b = e.target.closest('button');
		if (!b || b.disabled) return;
		const { a, k, v, n, d, q } = b.dataset;
		if (a === 'x') return this.close();
		if (a === 'padrao') { configuraPadrao(); WidgetSize.setTheme('GrupoWidget', null); }
		if (k === 'd') configura({ d: v });
		if (k === 'horiz') configura({ horiz: !!v });
		if (['onde', 'destaque', 'peso', 'bts'].includes(k)) configura({}, [k, v]);
		if (q) {   // na ordem de sempre
			const c = config(), tem = new Set(opcoesDe(c.d, c.op?.[c.d]).quais.split(','));
			if (tem.has(q)) tem.delete(q); else tem.add(q);
			configura({}, ['quais', QUAIS.map(x => x[0]).filter(x => tem.has(x)).join(',')]);
		}
		if (n) return poe(n, valor(config(), n) + Number(d) * LIMITE[n][2]);
		desenha();
	});
	r.addEventListener('change', e => {
		const { o, i, tema } = e.target.dataset;
		if (tema !== undefined) { WidgetSize.setTheme('GrupoWidget', e.target.value); e.target.blur(); desenha(); return; }
		if (o) { configura({}, [o, e.target.checked]); e.target.blur(); desenha(); }
		if (i) { e.target.blur(); poe(i, e.target.value); }
	});
	r.addEventListener('keydown', e => { if (e.target.dataset?.i) { e.stopPropagation(); if (e.key === 'Enter') e.target.blur(); } });
};
win.onAppend = desenha;
/** A tela mudou de tamanho (outro monitor): a janela mostra a configuração dela. */
WindowPlace.onChange?.(() => { if (win.__active) desenha(); });
win.open = function () { if (!this.__active) this.append(); else this.focus?.(); };
win.close = function () { this.remove(); };
win.onKeyDown = function (e) { if (e.key !== 'Escape') return true; this.close(); return false; };
export default UIManager.addComponent(win);
