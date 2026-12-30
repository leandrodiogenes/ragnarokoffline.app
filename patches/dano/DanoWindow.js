/**
 * UI/Components/DanoWindow/DanoWindow.js — Esc → Números de dano (#1691; Placar e Leque, #1692).
 *
 * Visual, tamanho, opacidade e o que aparece dos números de dano sobre o mapa. Vale na hora; a amostra no alto usa o mesmo desenho do jogo.
 * Guardado no localStorage (chave "Dano"), e não no banco, porque depende do tamanho da tela; entra nas Configurações salvas.
 * Muda de tamanho pelo WinResize: mais larga, os quadros se encaixam lado a lado (colunas do CSS); mais alta, a amostra cresce.
 * As regras e os limites são do Renderer/Effects/DanoNumeros.js. Instalado por scripts/mochila/dano.py.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import WinResize from 'UI/Components/UiTheme/WinResize.js';
import { Cena, dano, glifo, LIMITES, PADRAO, usa } from 'Renderer/Effects/DanoNumeros.js';

const L = 420, AL = 210; // largura da janela e altura da amostra, no tamanho padrão
const prefs = Preferences.get('DanoWindow', { w: 0, h: 0 }, 1.0);
const CSS = `
:host{--ui-mod:#e0806a}
.dn-title{touch-action:none}
#DanoWindow{position:relative;width:${L}px;display:flex;flex-direction:column}
#DanoWindow:not([style*="height"]){max-height:calc(100vh - 40px)}
#DanoWindow .ui-win-body{flex:1;min-height:0;overflow:hidden}
.dn-lista{flex:0 1 auto;min-height:0;overflow:auto}
.dn-quadros{columns:340px;column-gap:var(--ui-gap)}
.dn-quadros .ui-card{break-inside:avoid;margin:0 0 var(--ui-gap)}
.dn-mostra{display:block;flex:1 0 ${AL}px;min-height:0;width:100%;border-radius:var(--ui-r-md);border:1px solid var(--ui-line)}
.dn-alvos{display:flex;align-items:center;gap:8px;flex:none}
.dn-alvos .ui-seg{flex:1;display:flex}
.dn-alvos .ui-seg button{flex:1}
.dn-visual{display:flex;margin:12px 12px 8px}
.dn-visual .ui-seg{flex:1;display:flex}
.dn-visual .ui-seg button{flex:1;padding:0 4px}
.dn-dica{margin:0;padding:0 12px 10px;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 1px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;line-height:1.5}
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
	<div class="ui-win-body"><canvas class="dn-mostra" title="Amostra com golpes de mentira"></canvas>
		<div class="dn-alvos"><span class="ui-seg"><button data-amostra="1">Um monstro</button><button data-amostra="5">Vários, em área</button></span></div><div class="dn-lista"><div class="dn-quadros">
		<div class="ui-card"><h3 class="ui-sec">Visual</h3><div class="dn-visual">${seg('visual', [['colunas', 'Colunas'], ['placar', 'Placar'], ['leque', 'Leque'], ['classico', 'Clássico']])}</div><p class="dn-dica"></p>
			${linha('Adaptar para área', 'Placar e Leque, com 3 ou mais monstros', chave('area'))}${linha('Total em cada monstro', 'Placar em área', chave('pequeno'))}
			${linha('Mostrar o DPS', 'Placar; o mesmo do Medidor de DPS', chave('dps'))}</div>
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
	</div></div></div>
	<div class="ui-win-foot"><span class="dn-pe">Vale na hora</span><span class="grow"></span><button class="ui-btn ghost" data-a="padrao">Voltar ao padrão</button></div></div>`;
win.needFocus = true;
const $$ = s => [...(win.getRoot()?.querySelectorAll(s) || [])];
const mostra = (k, v) => (k === 'dur' ? `${(v / 1000).toFixed(1).replace('.', ',')} s` : `${v}%`);
/** O DPS vem do Medidor de DPS: com ele desligado, a linha explica por que não aparece. */
const medidor = () => globalThis.__dpsMeter?.isOn() !== false;
const DICAS = {
	colunas: 'Cada golpe sobe numa coluna acima do monstro.',
	placar: 'Um total por monstro, que zera quando você para.',
	leque: 'Os golpes saltam em arcos; o crítico sobe pelo meio.',
	classico: 'O do jogo, com números grandes.'
};
/** O que não vale no visual escolhido fica desligado, no mesmo lugar. */
function vale(k, c) {
	if (k === 'visual') return true;
	if (c.visual === 'classico') return false;
	if (k === 'area') return c.visual !== 'colunas';
	if (k === 'pequeno') return c.visual === 'placar' && c.area;
	if (k === 'dps') return c.visual === 'placar';
	if (k === 'juntar') return c.visual !== 'placar';
	return (k !== 'gtam' && k !== 'gopac') || c.grupo === 'discreto';
}
function desenha() {
	const c = dano.cfg;
	for (const i of $$('[data-n]')) {
		i.value = c[i.dataset.n];
		i.nextElementSibling.textContent = mostra(i.dataset.n, c[i.dataset.n]);
		i.disabled = !vale(i.dataset.n, c);
	}
	for (const i of $$('[data-k]')) { i.checked = c[i.dataset.k]; i.disabled = !vale(i.dataset.k, c); }
	for (const b of $$('[data-op]')) { b.classList.toggle('on', c[b.dataset.op] === b.dataset.v); b.disabled = !vale(b.dataset.op, c); }
	for (const b of $$('[data-amostra]')) { b.classList.toggle('on', +b.dataset.amostra === quantos); b.disabled = c.visual === 'classico'; }
	for (const i of $$('[data-k=dps]')) i.closest('.ui-row').querySelector('small').textContent = medidor() ? 'Placar; o mesmo do Medidor de DPS' : 'O Medidor de DPS está desligado';
	for (const d of $$('.dn-dica')) d.textContent = DICAS[c.visual];
}
const muda = v => { usa({ ...dano.cfg, ...v }); desenha(); };

// ---------------------------------------------------------------- amostra: golpes de mentira com as colunas de verdade
let quadro = 0, meu = 0, dele = 0, conta = 0, quantos = 1;
const cena = new Cena();
cena.dps = () => 2350000; // o DPS de exemplo
// lugar de cada monstro de exemplo: x a partir do meio, y a partir de baixo e o tamanho
const UM = [[0, 30, 1]], VARIOS = [[0, 34, 0.55], [-88, 52, 0.55], [88, 50, 0.55], [-46, 18, 0.55], [50, 14, 0.55]];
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
	const k = devicePixelRatio || 1, W = cv.clientWidth, A = cv.clientHeight, x = cv.getContext('2d');
	if (!W || !A) return;
	if (cv.width !== Math.round(W * k) || cv.height !== Math.round(A * k)) { cv.width = Math.round(W * k); cv.height = Math.round(A * k); }
	x.setTransform(k, 0, 0, k, 0, 0);
	x.fillStyle = FUNDO[0];
	x.fillRect(0, 0, W, A);
	const bichos = quantos === 1 ? UM : VARIOS;
	x.strokeStyle = FUNDO[1];
	x.lineWidth = 3;
	x.beginPath();
	x.ellipse(W / 2, A - 26, quantos === 1 ? 78 : 140, quantos === 1 ? 14 : 24, 0, 0, 7);
	x.stroke();
	for (const [dx, dy, e] of [...bichos].sort((a, b) => b[1] - a[1])) {
		x.save();
		x.translate(W / 2 + dx, A - dy);
		x.scale(e, e);
		x.fillStyle = FUNDO[2];
		x.beginPath();
		x.moveTo(0, -22);
		for (const [px, py] of [[46, -34], [28, -4], [10, 10], [-10, 10], [-28, -4], [-46, -34]]) x.lineTo(px, py);
		x.fill();
		x.fillStyle = FUNDO[3];
		x.beginPath();
		x.arc(0, -6, 13, 0, 7);
		x.fill();
		x.restore();
	}
	const c = dano.cfg;
	if (c.visual === 'classico') {
		x.fillStyle = '#fff'; // tema:amostra
		x.font = '13px Arial, sans-serif';
		x.textAlign = 'center';
		x.fillText('Visual clássico do jogo', W / 2, 40);
		return;
	}
	const golpe = (src, v, crit, i) => cena.cai(i, { v, tipo: 'dano', crit, meu: !src, src }, agora);
	if (agora - meu > (quantos === 1 ? 145 : 330)) {
		meu = agora;
		for (let i = 0; i < quantos; i++) {
			const crit = ++conta % 4 === 0;
			golpe(0, crit ? 558754 : 110000 + conta * 37 % 9 * 18000, crit, i);
		}
	}
	if (agora - dele > 240) { dele = agora; golpe(1, 281870, false, conta % quantos); }
	cena.passo(agora, i => (bichos[i] ? { x: W / 2 + bichos[i][0], y: A - bichos[i][1] - 34 * bichos[i][2] - 8 } : null), W, (txt, cor, px, X, Y, escala, a, lado) => {
		const g = letra(txt, cor, Math.max(1, Math.round(px * k))), w = g.width / k * escala, h = g.height / k * escala;
		x.globalAlpha = a;
		x.drawImage(g, X + (lado - 1) * w / 2, Y - h / 2, w, h);
	});
	x.globalAlpha = 1;
}
let rs = null;
win.init = function () {
	this._host.style.left = `${Math.max(0, (innerWidth - L) / 2)}px`;
	this._host.style.top = '20px';
	this.draggable('.dn-title');
	const r = this.getRoot();
	rs = WinResize.attach(this, { box: () => r.querySelector('#DanoWindow'), prefs, min: { w: 400, h: 470 } });
	r.addEventListener('click', e => {
		const a = e.target.closest('[data-a]')?.dataset.a, op = e.target.closest('[data-op]')?.dataset, q = e.target.closest('[data-amostra]')?.dataset.amostra;
		if (a === 'x') this.close();
		if (a === 'padrao') muda(PADRAO);
		if (op) muda({ [op.op]: op.v });
		if (op?.op === 'visual') cena.limpa();
		if (q) { quantos = +q; cena.limpa(); desenha(); }
	});
	r.addEventListener('input', e => { const k = e.target.dataset.n; if (k) muda({ [k]: +e.target.value }); });
	r.addEventListener('change', e => { const { k, n } = e.target.dataset; if (k) muda({ [k]: e.target.checked }); if (k || n) e.target.blur(); });
};
win.onAppend = function () {
	rs.apply();
	desenha();
	cena.limpa();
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
