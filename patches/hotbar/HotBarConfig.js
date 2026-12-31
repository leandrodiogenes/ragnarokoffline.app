/**
 * UI/Components/ShortCut/HotBarConfig.js — "Barra de atalhos e buffs" (#1759 a #1761): Esc → Barra de atalhos, botão direito na barra ou nos buffs.
 * Muda na hora, e a escolha vale para o tamanho de tela de agora (HotBar.js → configura). Opção que não vale com as outras fica desligada no mesmo
 * lugar: nada anda na janela.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import WindowPlace from 'UI/WindowPlace.js';
import WidgetSize from 'UI/WidgetSize.js';
import { centraliza, config, configura, copia, igual, padrao, poeIgual } from './HotBar.js';
import { COLUNAS, MODELOS, POR } from './HotBarMath.js';

const { min, max, step } = WidgetSize.SCALE;
const CSS = `
:host{width:900px;--ui-mod:#d3a94e}
.hc-title{touch-action:none}
.hc-2{display:grid;grid-template-columns:1fr 1fr;gap:10px;align-items:start}
.hc-2>div{display:flex;flex-direction:column;gap:10px;min-width:0}
.hc-m{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;padding:4px 12px 12px}
.hc-m .ui-btn{justify-content:center;padding:0 4px;white-space:nowrap}
.hc-2 .ui-row{padding-block:6px}
.hc-2 .ui-row .lab{flex:0 0 112px}
.hc-2 .ui-row .ui-range{flex:1}
.hc-2 .ui-row.nao .lab{opacity:.45}
.hc-2 .ui-seg button:disabled,.hc-2 input:disabled{opacity:.45;cursor:default}
.hc-2 .ui-seg button{padding:0 9px}
.hc-g{display:grid;grid-template-columns:1fr 1fr;gap:6px 14px;padding:8px 12px 12px;border-top:1px solid var(--ui-line)}
.hc-g .ui-switch{min-width:0}
.hc-c{display:flex;gap:6px}
.hc-t{display:flex;gap:8px;padding:8px 12px 12px}
.hc-t .ui-btn{flex:1;justify-content:center}
.hc-pe{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 1px)}
`;
const win = new GUIComponent('HotBarConfig', CSS);
const seg = (k, v) => `<span class="ui-seg">${v.map(([x, t]) => `<button data-k="${k}" data-v="${x}">${t}</button>`).join('')}</span>`;
const faixa = (k, a, b, p) => `<span class="ui-range"><input type="range" data-r="${k}" min="${a}" max="${b}" step="${p}"><output></output></span>`;
const linha = (nome, x, dica = '') => `<div class="ui-row"${dica ? ` title="${dica}"` : ''}><div class="lab">${nome}</div>${x}</div>`;
const liga = (k, nome, dica) => `<label class="ui-switch" title="${dica}"><input type="checkbox" data-o="${k}"><i></i>${nome}</label>`;
win.render = () => `<div id="HotBarConfig" class="ui-win">
	<div class="ui-win-title hc-title"><span class="ui-title-text">Barra de atalhos e buffs</span><button class="ui-titlebtn ui-x" data-a="x" title="Fechar (Esc)">×</button></div>
	<div class="ui-win-body"><div class="hc-2"><div>
		<div class="ui-card"><h3 class="ui-sec">Modelo pronto</h3><div class="hc-m">${Object.entries(MODELOS).map(([k, [nome]]) => `<button class="ui-btn" data-m="${k}">${nome}</button>`).join('')}</div></div>
		<div class="ui-card"><h3 class="ui-sec">Barra de atalhos</h3>
			${linha('Colunas', faixa('cols', ...COLUNAS, 1), 'As colunas 10 a 18 são espaços novos, guardados no personagem')}
			${linha('Linhas', seg('rows', [[1, '1'], [2, '2'], [3, '3'], [4, '4'], [0, 'Esconder']]))}
			${linha('Linhas novas', seg('cresce', [['up', 'Para cima'], ['down', 'Para baixo']]))}
			${linha('Linha principal', seg('linha', [['num', '1 a 9'], ['f', 'F1 a F9']]), 'A que fica junto da borda; as outras vêm depois dela')}
			${linha('No meio', seg('meio', [['auto', 'Auto Caça'], ['ap', 'Atalho com AP'], ['nada', 'Nada']]), 'Auto Caça: mostra ligado, pausado ou caído, e liga com um clique. Atalho com AP: um espaço grande, com o seu AP em volta')}
			${linha('Tecla', seg('tecla', [['canto', 'No canto'], ['baixo', 'Embaixo'], ['off', 'Esconder']]))}
			${linha('Enfeite', seg('enf', [['asas', 'Asas'], ['fio', 'Fio'], ['nada', 'Nenhum']]))}
			${linha('Cor', seg('cor', [['ouro', 'Dourado'], ['tema', 'Destaque do tema']]))}
			${linha('Tamanho', faixa('tam', min, max, step))}
			${linha('Centralizar', '<span class="hc-c"><button class="ui-btn sm" data-a="centro">Nesta tela</button><button class="ui-btn sm" data-a="centros">Em todas as telas</button></span>', 'Põe a barra no centro da base da tela, mesmo travada')}
			<div class="hc-g">${liga('trava', 'Travada', 'Nem a barra nem os ícones saem do lugar. Soltar uma habilidade ou um item nela continua valendo')}
			${liga('clique', 'Usar com um clique', 'Desligado, é com dois cliques, como sempre foi')}
			${liga('lado', 'Botões ao lado', 'Cura e poções do Auto Caça e, sem o losango dele no meio, o próprio Auto Caça')}
			${liga('brilho', 'Brilho animado', 'O anel e a seta giram com o Auto Caça ligado')}
			${liga('fps', 'FPS', 'Quadros por segundo, à esquerda do cadeado. O menor do mapa aparece com o mouse em cima')}</div></div>
		</div><div>
		<div class="ui-card"><h3 class="ui-sec">Barra de buffs</h3>
			${linha('Lugar', seg('b.lugar', [['cima', 'Na barra'], ['solta', 'Solta'], ['lado', 'Lateral']]), 'Solta: destrave a barra e arraste por qualquer ícone')}
			${linha('Sentido', seg('b.dir', [['h', 'Deitada'], ['v', 'Em pé']]))}
			${linha('Por linha', faixa('b.por', ...POR, 2))}
			${linha('Linhas novas', seg('b.novas', [['up', 'Cima / esquerda'], ['down', 'Baixo / direita']]))}
			${linha('Começa', seg('b.ini', [['meio', 'Do meio'], ['inicio', 'Início'], ['fim', 'Fim']]), 'Do meio: o buff novo entra na ponta e os outros não saem do lugar')}
			${linha('Comida e poção', seg('b.com', [['junto', 'Junto'], ['linha', 'Linha própria'], ['off', 'Esconder']]))}
			${linha('Tamanho', faixa('b.tam', min, max, step))}
			<div class="hc-g">${liga('b.tempo', 'Tempo embaixo', 'Quanto falta de cada efeito, embaixo do ícone')}</div></div>
		<div class="ui-card"><h3 class="ui-sec">Telas</h3>
			<div class="hc-g" style="border-top:0;grid-template-columns:1fr">${liga('igual', 'Igual em todas as telas', 'Desligado, cada tamanho de tela guarda a sua barra: troque de monitor e ela volta como você deixou nele')}</div>
			<div class="hc-t"><button class="ui-btn" data-a="copia">Copiar para as outras telas</button><button class="ui-btn" data-a="padrao" title="Volta tudo ao padrão, nesta tela. O que há nos espaços não muda">Voltar ao padrão</button></div></div>
	</div></div></div>
	<div class="ui-win-foot"><span class="hc-pe"></span></div></div>`;
win.needFocus = true;
const $$ = s => [...(win.getRoot()?.querySelectorAll(s) || [])];
const TAM = { tam: 'ShortCut', 'b.tam': 'StatusIcons' };
const le = (c, k) => (TAM[k] ? WidgetSize.get(TAM[k]) : k === 'igual' ? igual() : k.startsWith('b.') ? c.b[k.slice(2)] : c[k]);
/** Muda uma opção; o valor chega como texto (botão), número (faixa) ou verdadeiro/falso. */
function poe(k, v) {
	if (TAM[k]) { WidgetSize.set(TAM[k], v); if (igual()) copia(); } else if (k === 'igual') poeIgual(v);
	else if (k.startsWith('b.')) configura(k === 'b.lugar' && v === 'solta' ? { trava: false } : {}, { [k.slice(2)]: v });
	else configura({ [k]: v });
	desenha();
}
const outras = () => (WindowPlace.state.on && WindowPlace.state.porTela && WindowPlace.currentScreen() ? WindowPlace.screens().length - 1 : 0);
function desenha() {
	if (!win.__active) return;
	const c = config(), { lugar } = c.b, nao = k => (k === 'b.dir' || k === 'b.novas' ? lugar !== 'solta' : k === 'b.por' || k === 'b.ini' || k === 'b.tempo' ? lugar === 'lado' : k === 'brilho' ? c.meio !== 'auto' && !c.lado : false);
	for (const b of $$('[data-k]')) { const { k, v } = b.dataset; b.classList.toggle('on', String(le(c, k)) === v); b.disabled = nao(k); b.closest('.ui-row').classList.toggle('nao', nao(k)); }
	for (const i of $$('[data-r]')) { const k = i.dataset.r, v = le(c, k); i.value = v; i.nextElementSibling.textContent = TAM[k] ? `${v}%` : v; i.disabled = nao(k); i.closest('.ui-row').classList.toggle('nao', nao(k)); }
	for (const i of $$('[data-o]')) { i.checked = !!le(c, i.dataset.o); i.disabled = nao(i.dataset.o); }
	const n = outras(), b = $$('[data-a="copia"]')[0], [w, h] = WindowPlace.screen();
	b.disabled = !n || igual();
	b.title = igual() ? 'As telas já são iguais' : n ? `Vale para as outras ${n} telas lembradas; o lugar da barra em cada uma fica` : 'Nenhuma outra tela lembrada ainda';
	$$('.hc-pe')[0].textContent = igual() || !WindowPlace.state.on || !WindowPlace.state.porTela ? 'Vale em todas as telas' : `Vale nesta tela: ${w} × ${h}`;
}
win.init = function () {
	this._host.style.left = `${Math.max(0, (innerWidth - 900) / 2)}px`;
	this._host.style.top = '60px';
	this.draggable('.hc-title');
	const r = this.getRoot();
	r.addEventListener('click', e => {
		const b = e.target.closest('button');
		if (!b || b.disabled) return;
		const { a, k, v, m } = b.dataset;
		if (a === 'x') return this.close();
		if (a === 'copia') { const n = copia(); UiTheme.winToast(this, `Copiado para ${n} ${n === 1 ? 'tela' : 'telas'}.`, 'ok'); }
		if (a === 'centro') { centraliza(); UiTheme.winToast(this, 'No centro da base, nesta tela.', 'ok'); }
		if (a === 'centros') { const n = centraliza(true); UiTheme.winToast(this, `No centro da base, aqui e em mais ${n} ${n === 1 ? 'tela' : 'telas'}.`, 'ok'); }
		if (a === 'padrao') { padrao(); UiTheme.winToast(this, 'De volta ao padrão nesta tela.', 'ok'); }
		if (m) configura(MODELOS[m][1]);
		if (k) return poe(k, k === 'rows' ? Number(v) : v);
		desenha();
	});
	r.addEventListener('input', e => { if (e.target.dataset.r) poe(e.target.dataset.r, Number(e.target.value)); });
	r.addEventListener('change', e => { if (e.target.dataset.o) { poe(e.target.dataset.o, e.target.checked); e.target.blur(); } });
};
win.onAppend = desenha;
/** A tela mudou de tamanho, ou algo mudou por fora (cadeado, F12, botão direito): a janela acompanha. */
WindowPlace.onChange(desenha);
win.open = function () { if (!this.__active) this.append(); else this.focus?.(); };
win.close = function () { this.remove(); };
win.onKeyDown = function (e) { if (e.key !== 'Escape') return true; this.close(); return false; };
export default UIManager.addComponent(win);
