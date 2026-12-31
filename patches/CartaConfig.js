/**
 * UI/Components/CartaCelebra/CartaConfig.js — janela Esc → Notificações (épico 30, #426; antes "Celebração de cartas", #416).
 *
 * Edita as preferências da central de notificações (NotifyCenter.prefs, por conta no @cdata, espaço "carta"): quanto tempo cada
 * notificação fica, quantos avisos ao mesmo tempo, o loot, e a celebração de carta (modo, som, luta). Os botões de prévia mostram
 * cada tipo com dados de exemplo, sem gravar nada.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import CartaCelebra from 'UI/Components/CartaCelebra/CartaCelebra.js';
import Notify from 'UI/Components/NotifyCenter/NotifyCenter.js';

const CSS = `
#CartaConfig{--ui-mod:#d6a2f9;width:640px;max-width:calc(100vw - 20px);overflow:hidden;font-size:calc(var(--ui-fs) - 1px)}
#CartaConfig *{box-sizing:border-box}
.cc-title{touch-action:none}
.cc-title b{flex:1}.cc-title small{font:calc(var(--ui-fs) - 2px) var(--ui-font);color:var(--ui-tx-2);font-weight:normal;margin-left:8px}
.cc-body{display:grid;grid-template-columns:1fr 1fr;gap:12px 16px;padding:10px 12px;max-height:calc(100vh - 120px);overflow:auto}
h3{margin:0 0 6px;font:bold calc(var(--ui-fs) - 1px) var(--ui-font);color:var(--ui-gold)}
label{display:flex;gap:6px;align-items:flex-start;padding:2px 0;cursor:pointer;line-height:1.35}label small{color:var(--ui-tx-2)}
label input{margin:2px 0 0;flex:none}
.rg{display:grid;grid-template-columns:118px 1fr 40px;align-items:center;gap:6px;padding:2px 0}
.rg span:last-child{text-align:right;color:var(--ui-tx)}
select{background:var(--ui-panel);color:var(--ui-tx);border:1px solid var(--ui-line-2);border-radius:min(4px, var(--ui-r-max, 99px));font:calc(var(--ui-fs) - 2px) var(--ui-font);padding:1px 2px}
.prev{display:flex;flex-wrap:wrap;gap:5px;margin-top:4px}
.prev button{height:24px;padding:0 9px;border:1px solid var(--ui-line-2);border-radius:min(4px, var(--ui-r-max, 99px));background:var(--ui-btn-bg);color:var(--ui-tx);font:calc(var(--ui-fs) - 2px) var(--ui-font);cursor:pointer}
.prev button.s{border-color:var(--ui-line-2)}.prev button.e{border-color:var(--ui-line-2);color:var(--ui-tx)}.prev button.g{border-color:var(--ui-line-2);color:var(--ui-gold)}.prev button.p{border-color:var(--ui-line-2);color:var(--ui-tx)}
.rule{grid-column:1/3;padding:6px 8px;background:var(--ui-panel);border-left:2px solid var(--ui-line-2);color:var(--ui-tx);line-height:1.5;font-size:calc(var(--ui-fs) - 1.5px)}
kbd{font:calc(var(--ui-fs) - 2px) var(--ui-font);padding:0 5px;border:1px solid var(--ui-line-2);border-bottom-width:2px;border-radius:min(4px, var(--ui-r-max, 99px));background:var(--ui-tile)}
.cc-foot{display:flex;justify-content:space-between;align-items:center;padding:7px 12px;border-top:1px solid var(--ui-line);color:var(--ui-tx-2);font-size:calc(var(--ui-fs) - 2px)}
.cc-foot button{height:24px;padding:0 10px;border:1px solid var(--ui-line-2);border-radius:min(4px, var(--ui-r-max, 99px));background:var(--ui-btn-bg);color:var(--ui-tx);font:calc(var(--ui-fs) - 2px) var(--ui-font);cursor:pointer}
`;

const RANGES = [
	['dLoot', 'Loot', 's'], ['dAviso', 'Avisos', 's'], ['dFaixa', 'Faixa de carta', 's'], ['dLeg', 'Lendária (MVP)', 's'], ['dMini', 'Aviso pequeno', 's'],
];
const win = new GUIComponent('CartaConfig', CSS);
win.render = () => `<div id="CartaConfig" class="ui-win ui-scope">
<div class="cc-title ui-win-title"><b>Notificações<small>avisos, loot e celebração de carta</small></b><button class="cc-close ui-titlebtn ui-x" title="Fechar (Esc)">×</button></div>
<div class="cc-body">
	<div><h3>Quanto tempo ficam na tela</h3>
		${RANGES.map(([k, label]) => `<div class="rg"><span>${label}</span><input type="range" step="1" data-k="${k}" min="${Notify.LIMITS[k][0]}" max="${Notify.LIMITS[k][1]}"><span data-v="${k}"></span></div>`).join('')}
		<h3 style="margin-top:8px">Avisos</h3>
		<div class="rg"><span>Ao mesmo tempo</span><input type="range" step="1" data-k="maxAviso" min="1" max="5"><span data-v="maxAviso"></span></div>
		<label><input type="checkbox" data-b="hold"> Mouse em cima segura o aviso</label>
		<h3 style="margin-top:8px">Loot</h3>
		<label><input type="radio" name="cc-loot" value="on"> No topo, em cartão <small>(no lugar do balão branco)</small></label>
		<label><input type="radio" name="cc-loot" value="chat"> Só a linha no chat</label>
		<label><input type="checkbox" data-b="merge"> Juntar o mesmo item (×N)</label>
	</div>
	<div><h3>Celebração de carta</h3>
		<label><input type="radio" name="cc-mode" value="full"> Completa <small>(toda carta)</small></label>
		<label><input type="radio" name="cc-mode" value="new"> Só cartas que o Álbum ainda pede</label>
		<label><input type="radio" name="cc-mode" value="chat"> Só a linha no chat</label>
		<label><input type="checkbox" data-b="wait"> A lendária (MVP) espera o fim da luta <small>(com o Auto Caça ligado ela não espera)</small></label>
		<div class="rg"><span>Som</span><input type="range" step="5" data-k="volume" min="0" max="100"><span data-v="volume"></span></div>
		<h3 style="margin-top:8px">Ver como fica</h3>
		<div class="prev">
			<button class="s" data-test="normal">Carta comum</button><button class="e" data-test="boss">Chefe</button><button class="g" data-test="mvp">MVP</button>
			<button data-test="multi">3 de uma vez</button><button data-test="box">Abrindo caixas</button><button class="g" data-test="combo">Combo completo</button>
			<button class="p" data-test="aviso">Aviso</button><button data-test="loot">Loot</button>
		</div>
	</div>
	<div class="rule">Tudo numa coluna no topo, de cima para baixo: <b>faixa de carta</b>, <b>avisos</b> (MVP nasceu, Bestiário, Álbum...) e <b>loot</b>; nada fica
	por cima de nada. Avisos além do limite esperam na fila. Durante a lendária a coluna some e o tempo dela para. <kbd>Esc</kbd> fecha a celebração grande na hora.</div>
</div>
<div class="cc-foot"><span>Vale na hora, em qualquer computador da conta.</span><button class="cc-reset">Restaurar o padrão</button></div>
</div>`;
win.needFocus = true;

const r = () => win.getRoot();
function label(k, v) { return k === 'volume' ? (+v ? `${v}%` : 'mudo') : k === 'maxAviso' ? String(v) : `${v} s`; }
function sync() {
	const p = Notify.prefs;
	for (const radio of r().querySelectorAll('input[name="cc-mode"]')) radio.checked = radio.value === p.mode;
	for (const radio of r().querySelectorAll('input[name="cc-loot"]')) radio.checked = radio.value === p.loot;
	for (const box of r().querySelectorAll('[data-b]')) box.checked = !!p[box.dataset.b];
	for (const range of r().querySelectorAll('[data-k]')) { range.value = p[range.dataset.k]; r().querySelector(`[data-v="${range.dataset.k}"]`).textContent = label(range.dataset.k, p[range.dataset.k]); }
}
/** Prévias que não são da celebração: um aviso e alguns itens no cartão de Loot. */
let sampleN = 0;
function testAviso() {
	sampleN++;
	Notify.aviso({ icon: '☠', title: `Exemplo de aviso ${sampleN}`, text: 'Assim chegam "MVP nasceu", rank do Bestiário e os avisos do Álbum · clique para fechar' });
}
function testLoot() {
	[[501, 1], [909, 3], [501, 1], [985, 1], [909, 2]].forEach(([ITID, count], i) => setTimeout(() => Notify.loot({ ITID, count, IsIdentified: 1 }), i * 250));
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
	this.draggable('.cc-title');
	const root = this.getRoot();
	root.querySelector('.cc-close').addEventListener('click', () => this.close());
	root.querySelector('.cc-reset').addEventListener('click', () => { Notify.setPrefs({ ...Notify.DEFAULTS }); sync(); });
	root.addEventListener('change', e => {
		const t = e.target;
		if (t.name === 'cc-mode') Notify.setPrefs({ mode: t.value });
		else if (t.name === 'cc-loot') Notify.setPrefs({ loot: t.value });
		else if (t.dataset.b) Notify.setPrefs({ [t.dataset.b]: t.checked });
		else if (t.dataset.k) Notify.setPrefs({ [t.dataset.k]: +t.value });
		sync();
	});
	root.addEventListener('input', e => {
		const k = e.target.dataset?.k;
		if (k) root.querySelector(`[data-v="${k}"]`).textContent = label(k, e.target.value);
	});
	root.querySelector('.prev').addEventListener('click', e => {
		const kind = e.target.closest('[data-test]')?.dataset.test;
		if (kind === 'aviso') testAviso();
		else if (kind === 'loot') testLoot();
		else if (kind) CartaCelebra.test(kind);
	});
	Notify.onPrefs(() => { if (this.__active) sync(); });
};
win.onAppend = function () { sync(); };
win.onKeyDown = function (event) {
	if (event.key !== 'Escape') return true;
	this.close();
	return false;
};

export default UIManager.addComponent(win);
