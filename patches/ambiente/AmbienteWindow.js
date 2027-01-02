/**
 * UI/Components/Ambiente/AmbienteWindow.js — a janela do Ambiente (épico 108): perfil, grama, vento, clima, hora do dia e quanto pesa neste mapa.
 * Tudo vale na hora e fica guardado neste computador (Preferences 'Ambiente'), porque depende da placa e da tela. O motor é o Renderer/Ambiente/Ambiente.js.
 * Instalado por scripts/mochila/ambiente.py. Prévia: ro-source/docs/ambiente/preview.html.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import WinResize from 'UI/Components/UiTheme/WinResize.js';
import { makeHudIcon } from 'UI/Components/AutoSellWindow/HudIcon.js';
import Ambiente from 'Renderer/Ambiente/Ambiente.js';
import css from './AmbienteWindow.css?raw';

const prefs = Preferences.get('AmbienteWindow', { x: 120, y: 60, w: 0, h: 0 }, 1.0), O = Ambiente.O;
const win = new GUIComponent('AmbienteWindow', css);
const linha = (t, d, c) => `<div class="ui-row"><div class="lab">${t}${d ? `<small>${d}</small>` : ''}</div>${c}</div>`;
const faixa = (k, a, b, p) => `<label class="ui-range"><input type="range" data-n="${k}" min="${a}" max="${b}" step="${p}"><output></output></label>`;
const seg = (k, v) => `<span class="ui-seg">${v.map(([id, t]) => `<button data-op="${k}" data-v="${id}">${t}</button>`).join('')}</span>`;
const chave = k => `<label class="ui-switch"><input type="checkbox" data-k="${k}"><i></i></label>`;
const lista = (k, v) => `<span class="ui-select"><select data-s="${k}">${v.map(([id, t]) => `<option value="${id}">${t}</option>`).join('')}</select></span>`;
const CLIMA = { sol: 'Sol', nublado: 'Nublado', chuva: 'Chuva', tempestade: 'Tempestade', neve: 'Neve', neblina: 'Neblina' };
const DICAS = {
	// até duas linhas no lugar mais estreito, para a janela não mudar de altura ao trocar de perfil
	max: 'Tudo ligado, grama cheia.', equi: 'Tudo ligado, com menos grama.', eco: 'Menos grama, sem nuvens nem reflexo.', longe: 'Grama rala, para deixar caçando.', nada: 'O jogo como era.', seu: 'Os seus ajustes, guardados.'
};
win.render = () => `<div id="AmbienteWindow" class="ui-win">
	<div class="ui-win-title"><span class="ui-title-text">Ambiente</span><button class="ui-titlebtn ui-x" data-a="x" title="Fechar (Esc)">×</button></div>
	<div class="ui-win-body"><div class="am-caixa"><div class="am-quadros">
		<div class="ui-card am-topo"><div class="am-perfil">${seg('perfil', [['max', 'Máximo'], ['equi', 'Equilibrado'], ['eco', 'Econômico'], ['longe', 'Longe do PC'], ['seu', 'Personalizado'], ['nada', 'Desligado']])}</div><p class="am-dica"></p>
			<button class="ui-btn sm am-volta" data-a="volta" title="Troca o Personalizado pelo que ele era antes do último ajuste feito em cima de outro perfil. Clique de novo para desfazer.">Personalizado anterior</button>
			<div class="am-ia" title="Volta ao seu perfil quando ela para"><span>Com a IA desenhando</span>${lista('ia', [['igual', 'Não mexer'], ['equi', 'Equilibrado'], ['eco', 'Econômico'], ['nada', 'Sem nossos efeitos']])}</div></div>
		<div class="ui-card"><h3 class="ui-sec">Clima e hora</h3>
			${linha('Clima', '', lista('clima', [['auto', 'Automático'], ...Object.entries(CLIMA)]))}${linha('Intensidade', '', faixa('inten', 30, 130, 5))}
			${linha('Luz', '', lista('luz', [['dia', 'Sempre dia'], ['pc', 'Hora do PC'], ['ciclo', 'Um dia a cada 48 min'], ['hora', 'Hora fixa']]))}${linha('Hora fixa', '', faixa('hora', 0, 23.5, .5))}
			${linha('Reflexo nas poças', '', chave('ref'))}</div>
		<div class="ui-card"><h3 class="ui-sec">Vento e vida</h3>
			${linha('Vento', '', seg('vento', [['calmo', 'Calmo'], ['brisa', 'Brisa'], ['forte', 'Forte']]))}${linha('Direção', '', faixa('dir', 0, 355, 5))}
			${linha('Folhas e insetos', '', faixa('vida', 0, 100, 5))}${linha('Árvores balançam', '', chave('arv'))}${linha('Sombra de nuvens', '', chave('nuv'))}</div>
		<div class="ui-card"><h3 class="ui-sec">Grama</h3>
			${linha('Quantidade', '', faixa('qtd', 0, 100, 5))}${linha('Altura', '', faixa('alt', 60, 200, 5))}${linha('Flores', '', faixa('flor', 0, 100, 1))}
			${linha('Abre quando alguém passa', '', chave('abre'))}${linha('Abaixa em volta do loot', '', chave('loot'))}${linha('Cobre um pouco os pés', '', chave('pes'))}</div>
		<div class="ui-card"><h3 class="ui-sec">Sons</h3>
			${linha('Chuva', '', faixa('som', 0, 100, 5))}${linha('Tempestade', '', faixa('somT', 0, 100, 5))}${linha('Trovões', '', faixa('somR', 0, 100, 5))}${linha('Passos', '', faixa('somP', 0, 100, 5))}</div>
		<div class="ui-card am-pe"><div class="am-medir"><b>Clima automático</b><span>Quanto aparece de cada um. Muda a cada 12 minutos. Neve só em mapa gelado; no deserto não chove.</span><button class="ui-btn sm" data-a="freq" title="Volta às frequências de fábrica">Padrão</button></div>
			<div class="am-freq">${['sol', 'nublado', 'chuva', 'tempestade', 'neblina', 'neve'].map(c => `<label><span>${CLIMA[c]}<output></output></span><input type="range" data-f="${c}" min="0" max="100" step="1"></label>`).join('')}</div></div>
		<div class="ui-card am-pe"><div class="am-medir"><b>Quanto pesa neste mapa</b><span class="am-ms">Leva uns 5 segundos.</span><button class="ui-btn sm" data-a="mede">Medir</button></div>
			<dl class="am-peso">${['Grama e vento', 'Chão molhado e sombras', 'Reflexo das poças', 'Casas e árvores', 'O que cai e voa'].map(n => `<div><dt>${n}</dt><dd>–</dd></div>`).join('')}</dl></div>
	</div></div></div>
	<div class="ui-win-foot"><span class="am-agora"></span><span class="grow"></span></div></div>`;
const $ = s => win.getRoot()?.querySelector(s), $$ = s => [...(win.getRoot()?.querySelectorAll(s) || [])];
const mostra = (k, v) => (k === 'hora' ? `${v | 0}:${v % 1 ? '30' : '00'}` : k === 'dir' ? `${v}°` : k.startsWith('som') && !v ? 'mudo' : `${v}%`);
function agora() {
	const a = Ambiente.agora(), t = $('.am-agora');
	if (!t) return;
	const e = Ambiente.emUso() !== O.perfil ? 'Perfil trocado pela IA de itens' : !a.mapa ? '' : !a.livre ? 'Lugar fechado: sem clima nem hora' : `${CLIMA[a.clima]}${O.luz === 'dia' ? '' : `, ${a.hora | 0}:${String((a.hora % 1) * 60 | 0).padStart(2, '0')}`}${a.grama ? '' : ', sem grama neste mapa'}`;
	if (t.textContent !== e) t.textContent = e;
}
win.desenha = function () {
	if (!this.__active) return;
	for (const b of $$('[data-op]')) b.classList.toggle('on', String(O[b.dataset.op]) === b.dataset.v);
	for (const s of $$('[data-s]')) s.value = O[s.dataset.s];
	for (const i of $$('[data-k]')) i.checked = !!O[i.dataset.k];
	for (const i of $$('[data-n]')) { const v = O[i.dataset.n]; if (Number(i.value) !== v) i.value = v; i.nextElementSibling.textContent = mostra(i.dataset.n, v); }
	// a barra é o peso que você dá; o número é quanto do tempo isso dá, contando as outras. A neve conta nos mapas gelados
	const comum = new Map(Ambiente.frequencias('')), frio = new Map(Ambiente.frequencias('xmas'));
	for (const i of $$('[data-f]')) {
		const c = i.dataset.f, v = O[`f_${c}`];
		if (Number(i.value) !== v) i.value = v;
		i.parentElement.querySelector('output').textContent = `${Math.round(((c === 'neve' ? frio : comum).get(c) || 0) * 100)}%`;
	}
	const nada = O.perfil === 'nada';
	for (const i of $$('.ui-card:not(:first-child) :is(input, select, button)')) i.disabled = nada || (i.dataset.n === 'hora' && O.luz !== 'hora') || (i.dataset.a === 'mede' && win.medindo);
	$('.am-dica').textContent = DICAS[O.perfil] || DICAS.seu;
	$('.am-volta').disabled = !O.seuAntes;
	agora();
};
let resizer = null, relogio = 0;
win.init = function () {
	const r = this.getRoot();
	this._host.style.left = `${prefs.x}px`; this._host.style.top = `${prefs.y}px`;
	this.draggable('.ui-win-title');
	resizer = WinResize.attach(this, { box: () => r.querySelector('#AmbienteWindow'), prefs, min: { w: 400, h: 320 } });
	r.addEventListener('click', event => {
		const b = event.target.closest('button');
		if (!b) return;
		if (b.dataset.a === 'x') this.close();
		else if (b.dataset.a === 'mede') medir();
		else if (b.dataset.a === 'volta') Ambiente.voltaSeu();
		else if (b.dataset.a === 'freq') Ambiente.muda(Object.fromEntries(Object.entries(Ambiente.FREQ).map(([c, v]) => [`f_${c}`, v])));
		else if (b.dataset.op === 'perfil') Ambiente.perfil(b.dataset.v);
		else if (b.dataset.op) Ambiente.muda({ [b.dataset.op]: b.dataset.v });
	});
	r.addEventListener('input', event => { const t = event.target, k = t.dataset.f ? `f_${t.dataset.f}` : t.dataset.n; if (k) Ambiente.muda({ [k]: Number(t.value) }); });
	r.addEventListener('change', event => { const t = event.target; if (t.dataset.k) Ambiente.muda({ [t.dataset.k]: t.checked }); else if (t.dataset.s) Ambiente.muda({ [t.dataset.s]: t.value }); });
	Ambiente.onMuda(() => this.desenha());
};
function medir() {
	win.medindo = true;
	$('.am-ms').textContent = 'Medindo…';
	win.desenha();
	Ambiente.mede(r => {
		win.medindo = false;
		if (!win.__active) return;
		win.desenha();
		if (!r) { $('.am-ms').textContent = 'Este computador não deixa medir.'; return; }
		const soma = r.reduce((a, q) => a + q[1], 0);
		$$('.am-peso > div').forEach((q, i) => { q.lastElementChild.textContent = r[i][1] ? `${r[i][1].toFixed(2).replace('.', ',')} ms` : 'nada agora'; });
		$('.am-ms').textContent = `Total: ${soma.toFixed(2).replace('.', ',')} ms de 8,3 ms por quadro a 120 FPS`;
	});
}
win.open = function () { if (!this.__active) this.append(); else this.focus?.(); };
win.toggle = function () { if (this.__active) this.close(); else this.open(); };
win.close = function () { win.aberta = false; if (this.__active) this.remove(); };
win.onAppend = function () { win.aberta = true; resizer?.apply(); this.desenha(); relogio = setInterval(agora, 1000); };
win.onRemove = function () { clearInterval(relogio); prefs.x = parseInt(this._host.style.left, 10) || 0; prefs.y = parseInt(this._host.style.top, 10) || 0; prefs.save?.(); };
win.onKeyDown = function (event) { if (event.key !== 'Escape') return true; this.close(); return false; };
globalThis.__ambienteWindow = win;

export const ambienteIcon = makeHudIcon({
	name: 'AmbienteIcon', right: 0, title: 'Ambiente: grama, vento, clima e hora do dia',
	svg: '<svg viewBox="0 0 32 32" fill="none" stroke-linecap="round"><path d="M16 27C15 20 11 15 6 13c1 6 4 11 10 14zM16 27c1-9 5-15 11-18-1 8-4 14-11 18z" fill="#7fb069" stroke="#33552a" stroke-width="1.2" stroke-linejoin="round"/><path d="M16 27V17" stroke="#33552a" stroke-width="1.4"/><path d="M5 6h9a2.4 2.4 0 1 0-2.4-2.4M5 9.5h5" stroke="#bfe0f2" stroke-width="1.8"/></svg>',
	onClick: () => win.toggle(),
	onAppend: () => { ambienteIcon.update(Ambiente.emUso() !== 'nada'); if (win.aberta && !win.__active) win.append(); },
});
Ambiente.onMuda(() => ambienteIcon.update(Ambiente.emUso() !== 'nada'));
export default UIManager.addComponent(win);
