/**
 * UI/Components/DanoWindow/DanoWindow.js — Esc → Números de dano (#1691).
 *
 * Tamanho, opacidade e o que aparece dos números de dano sobre o mapa. Vale na hora; a amostra no alto usa o mesmo desenho do jogo.
 * Guardado no localStorage (chave "Dano"), e não no banco, porque depende do tamanho da tela; entra nas Configurações salvas.
 * As regras e os limites são do Renderer/Effects/DanoNumeros.js. Instalado por scripts/mochila/dano.py.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import { dano, glifo, LIMITES, PADRAO, Palco, usa } from 'Renderer/Effects/DanoNumeros.js';

const L = 420, AL = 170; // amostra: a largura útil da janela e a altura
const CSS = `
:host{width:${L}px;--ui-mod:#e0806a}
.dn-title{touch-action:none}
#DanoWindow{display:flex;flex-direction:column;max-height:calc(100vh - 40px)}
#DanoWindow .ui-win-body{flex:1;min-height:0;overflow:hidden}
.dn-lista{flex:1;min-height:0;overflow:auto;display:flex;flex-direction:column;gap:var(--ui-gap)}
.dn-lista .ui-card{flex:none}
.dn-mostra{display:block;flex:none;width:100%;height:${AL}px;border-radius:var(--ui-r-md);border:1px solid var(--ui-line)}
.ui-row .ui-range{width:190px;flex:none}
.ui-row .ui-range output{min-width:52px}
.ui-row .ui-seg button{padding:0 9px}
.dn-pe{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 1px)}
`;
const win = new GUIComponent('DanoWindow', CSS);
const linha = (t, d, c) => `<div class="ui-row"><div class="lab">${t}${d ? `<small>${d}</small>` : ''}</div>${c}</div>`;
const faixa = (k, passo) => `<label class="ui-range"><input type="range" data-n="${k}" min="${LIMITES[k][0]}" max="${LIMITES[k][1]}" step="${passo}"><output></output></label>`;
const seg = (k, v) => `<span class="ui-seg">${v.map(([id, t]) => `<button data-op="${k}" data-v="${id}">${t}</button>`).join('')}</span>`;
const chave = k => `<label class="ui-switch"><input type="checkbox" data-k="${k}"><i></i></label>`;
win.render = () => `<div id="DanoWindow" class="ui-win">
	<div class="ui-win-title dn-title"><span class="ui-title-text">Números de dano</span><button class="ui-titlebtn ui-x" data-a="x" title="Fechar (Esc)">×</button></div>
	<div class="ui-win-body"><canvas class="dn-mostra" title="Amostra: os seus golpes no meio e os do grupo à direita"></canvas><div class="dn-lista">
		<div class="ui-card">${linha('Visual', 'Clássico: o do jogo, grande', seg('novo', [['1', 'Novo'], ['0', 'Clássico']]))}</div>
		<div class="ui-card"><h3 class="ui-sec">Aparência</h3>
			${linha('Tamanho', '', faixa('tam', 5))}${linha('Opacidade', '', faixa('opac', 5))}${linha('Tempo na tela', '', faixa('dur', 100))}
			${linha('Encurtar valores', '559K no lugar de 558.754', chave('curto'))}</div>
		<div class="ui-card"><h3 class="ui-sec">Golpes</h3>
			${linha('Juntar golpes seguidos', 'Soma os do mesmo personagem no mesmo alvo', chave('juntar'))}
			${linha('Golpe múltiplo', 'Que acerta várias vezes', seg('multi', [['cada', 'Cada golpe'], ['total', 'Só o total']]))}
			${linha('Curas', '', seg('cura', [['todas', 'Todas'], ['minhas', 'Só as minhas'], ['nao', 'Nenhuma']]))}</div>
		<div class="ui-card"><h3 class="ui-sec">Dano dos outros personagens</h3>
			${linha('Mostrar', '', seg('grupo', [['discreto', 'Discreto'], ['igual', 'Igual ao meu'], ['nao', 'Escondido']]))}
			${linha('Tamanho', 'Em relação ao meu', faixa('gtam', 5))}${linha('Opacidade', 'Em relação à minha', faixa('gopac', 5))}</div>
	</div></div>
	<div class="ui-win-foot"><span class="dn-pe">Vale na hora</span><span class="grow"></span><button class="ui-btn ghost" data-a="padrao">Voltar ao padrão</button></div></div>`;
win.needFocus = true;
const $$ = s => [...(win.getRoot()?.querySelectorAll(s) || [])];
const mostra = (k, v) => (k === 'dur' ? `${(v / 1000).toFixed(1).replace('.', ',')} s` : `${v}%`);
function desenha() {
	const c = dano.cfg;
	for (const i of $$('[data-n]')) {
		i.value = c[i.dataset.n];
		i.nextElementSibling.textContent = mostra(i.dataset.n, c[i.dataset.n]);
		i.disabled = !c.novo || (i.dataset.n[0] === 'g' && c.grupo !== 'discreto');
	}
	for (const i of $$('[data-k]')) { i.checked = c[i.dataset.k]; i.disabled = !c.novo; }
	for (const b of $$('[data-op]')) {
		const k = b.dataset.op;
		b.classList.toggle('on', k === 'novo' ? b.dataset.v === String(+c.novo) : c[k] === b.dataset.v);
		b.disabled = k !== 'novo' && !c.novo;
	}
}
const muda = v => { usa({ ...dano.cfg, ...v }); desenha(); };

// ---------------------------------------------------------------- amostra: golpes de mentira com as colunas de verdade
let quadro = 0, palco = null, meu = 0, dele = 0, conta = 0;
const letras = new Map();
/** O texto na cor pedida (no jogo quem pinta é a placa de vídeo). */
function letra(txt, cor, px) {
	const k = `${px}|${txt}|${cor}`;
	let c = letras.get(k);
	if (!c) {
		c = glifo(txt, px);
		const x = c.getContext('2d');
		x.globalCompositeOperation = 'multiply';
		x.fillStyle = `rgb(${cor.join()})`;
		const forma = document.createElement('canvas');
		forma.width = c.width;
		forma.height = c.height;
		forma.getContext('2d').drawImage(c, 0, 0);
		x.fillRect(0, 0, c.width, c.height);
		x.globalCompositeOperation = 'destination-in';
		x.drawImage(forma, 0, 0);
		if (letras.size > 300) letras.clear();
		letras.set(k, c);
	}
	return c;
}
const FUNDO = ['#3e628f', '#5f9fa8', '#2b2140', '#7f77dd']; // tema:amostra (mapa e monstro de exemplo)
function anima(agora) {
	quadro = requestAnimationFrame(anima);
	const cv = $$('.dn-mostra')[0];
	if (!cv) return;
	const k = devicePixelRatio || 1, W = cv.clientWidth, x = cv.getContext('2d');
	if (!W) return;
	if (cv.width !== Math.round(W * k)) { cv.width = Math.round(W * k); cv.height = Math.round(AL * k); }
	x.setTransform(k, 0, 0, k, 0, 0);
	x.fillStyle = FUNDO[0];
	x.fillRect(0, 0, W, AL);
	const mx = W / 2 - 30, my = AL - 26;
	x.strokeStyle = FUNDO[1];
	x.lineWidth = 3;
	x.beginPath();
	x.ellipse(mx, my + 8, 78, 14, 0, 0, 7);
	x.stroke();
	x.fillStyle = FUNDO[2];
	x.beginPath();
	x.moveTo(mx, my - 22);
	for (const [dx, dy] of [[46, -34], [28, -4], [10, 10], [-10, 10], [-28, -4], [-46, -34]]) x.lineTo(mx + dx, my + dy);
	x.fill();
	x.fillStyle = FUNDO[3];
	x.beginPath();
	x.arc(mx, my - 6, 13, 0, 7);
	x.fill();
	const c = dano.cfg;
	if (!c.novo) {
		x.fillStyle = '#fff'; // tema:amostra
		x.font = '13px Arial, sans-serif';
		x.textAlign = 'center';
		x.fillText('Visual clássico do jogo', W / 2, 40);
		return;
	}
	const golpe = (src, v, crit) => palco.cai({ v, tipo: 'dano', crit, meu: !src, src }, agora);
	if (agora - meu > 145) { meu = agora; const crit = ++conta % 3 === 0; golpe(0, crit ? 558754 : 140935, crit); }
	if (agora - dele > 240) { dele = agora; golpe(1, 281870, false); }
	palco.passo(agora, (txt, cor, px, dx, dy, escala, a) => {
		const g = letra(txt, cor, Math.max(1, Math.round(px * k))), w = g.width / k * escala, h = g.height / k * escala;
		x.globalAlpha = a;
		x.drawImage(g, mx + dx - w / 2, my - 40 - dy - h / 2, w, h);
	});
	x.globalAlpha = 1;
}
win.init = function () {
	this._host.style.left = `${Math.max(0, (innerWidth - L) / 2)}px`;
	this._host.style.top = '20px';
	this.draggable('.dn-title');
	const r = this.getRoot();
	r.addEventListener('click', e => {
		const a = e.target.closest('[data-a]')?.dataset.a, op = e.target.closest('[data-op]')?.dataset;
		if (a === 'x') this.close();
		if (a === 'padrao') muda(PADRAO);
		if (op) muda({ [op.op]: op.op === 'novo' ? op.v === '1' : op.v });
	});
	r.addEventListener('input', e => { const k = e.target.dataset.n; if (k) muda({ [k]: +e.target.value }); });
	r.addEventListener('change', e => { const { k, n } = e.target.dataset; if (k) muda({ [k]: e.target.checked }); if (k || n) e.target.blur(); });
};
win.onAppend = function () {
	desenha();
	palco = new Palco();
	meu = dele = 0;
	cancelAnimationFrame(quadro);
	quadro = requestAnimationFrame(anima);
};
win.onRemove = function () {
	cancelAnimationFrame(quadro);
	letras.clear();
};
win.open = function () { if (!this.__active) this.append(); else this.focus?.(); };
win.close = function () { this.remove(); };
win.onKeyDown = function (e) { if (e.key !== 'Escape') return true; this.close(); return false; };
export default UIManager.addComponent(win);
