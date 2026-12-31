/**
 * UI/Components/DadosBasicos/DadosBasicos.js — dados básicos no canto, com o retrato do personagem (#1768, épico 105).
 *
 * Mostra o que a janela "Basic Information" do jogo mostra: nível com o percentual de EXP em casas pequenas (59 e 25% = 59.25), HP, SP, AP, peso e
 * zeny. A janela do jogo continua viva por baixo (é ela que o jogo atualiza, e outros módulos leem a EXP dela), só some da tela; volta pelo botão
 * direito → "Usar a janela do jogo".
 *
 * Lugar, um por tela (`modo`): 'canto' (este widget, com o retrato), 'barra' (peça presa à barra de atalhos, DadosBarra.js, #1769), 'dois' (canto e barra) e 'jogo'.
 *
 *   DadosBasicos.dados()       // { nome, job, base, classe, bexp: [tem, falta p/ subir], jexp, peso: [tem, limite], zeny, hp: [v, max], sp, ap }: fonte única, também da
 *                              // versão na barra de atalhos (#1769)
 *   DadosBasicos.onDados(fn)   // avisado no quadro seguinte a cada mudança; devolve a função que desliga
 *   DadosBasicos.config() / configura({ nome: false })   // uma configuração por tamanho de tela (placeSize)
 *
 * De onde vêm os números: `BasicInfoCommon.update` chama `globalThis.__dados(tipo, v1, v2)` (scripts/mochila/dados.py). HP, SP e AP são lidos do
 * Session.Entity na hora, para não sobrar valor do personagem anterior na troca do Grupo. EXP em 64 bits, a do pacote.
 * O host não pega o mouse: entre as peças o clique é do jogo. Os botões da janela do jogo estão no Menu Esc e nos atalhos da HUD (#1767).
 */
import Client from 'Core/Client.js';
import Preferences from 'Core/Preferences.js';
import DB from 'DB/DBManager.js';
import MonsterTable from 'DB/Monsters/MonsterTable.js';
import Session from 'Engine/SessionStorage.js';
import Camadas from 'Renderer/Entity/Camadas.js';
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import WindowPlace from 'UI/WindowPlace.js';
import WidgetSize from 'UI/WidgetSize.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import { pinta } from 'UI/Components/CharRetrato/CharRetrato.js';
import { emblema } from './DadosClasse.js';
import HotBar from 'UI/Components/ShortCut/HotBar.js';
import PopupMenu from 'UI/Components/PopupMenu/PopupMenu.js';
import { cria } from './DadosBarra.js';
import css from './DadosBasicos.css?raw';

// ---------------------------------------------------------------- dados
const D = { nome: '', job: 0, base: 0, classe: 0, bexp: [0, 0], jexp: [0, 0], peso: [0, 0], zeny: 0 };
const ouvintes = new Set();
let marcado = 0;
const num = v => Number(v) || 0;
const par = (v, m) => [Math.max(0, num(v)), Math.max(0, num(m))];
export function dados() {
	const l = Session.Entity?.life || {};
	return { ...D, hp: par(l.hp, l.hp_max), sp: par(l.sp, l.sp_max), ap: par(l.ap, l.ap_max) };
}
export function onDados(fn) { ouvintes.add(fn); return () => ouvintes.delete(fn); }
function avisa() {
	if (marcado) return;
	marcado = requestAnimationFrame(() => {
		marcado = 0;
		const d = dados();
		for (const fn of ouvintes) { try { fn(d); } catch (e) { console.error('[DadosBasicos]', e); } }
	});
}
globalThis.__dados = (tipo, a, b) => {
	if (tipo === 'name') D.nome = String(a ?? '');
	else if (tipo === 'blvl') D.base = num(a);
	else if (tipo === 'jlvl') D.classe = num(a);
	else if (tipo === 'job') D.job = num(a);
	else if (tipo === 'bexp' || tipo === 'jexp') D[tipo] = par(a, b);
	else if (tipo === 'weight') D.peso = [Math.floor(num(a) / 10), Math.floor(num(b) / 10)];
	else if (tipo === 'zeny') D.zeny = num(a);
	avisa();
};
/** Quanto do nível já andou, em milésimos (0 a 999, as 3 casas do nível, #1793); null = nível máximo ou ainda sem dado. */
export const milExp = ([v, m]) => (m > 1 && v < m ? Math.min(999, Math.floor(v * 1000 / m)) : null);
export const milhar = n => String(Math.floor(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
export const nomeClasse = job => String(MonsterTable[job] || '');

// ---------------------------------------------------------------- configuração, uma por tela
export const PADRAO = { modo: 'canto', nome: true, fundo: true, extra: true, icone: 'novo', num: 'max' };
const VALE = { modo: ['canto', 'barra', 'dois', 'jogo'], icone: ['novo', 'jogo', 'nada'], num: ['max', 'valor', 'pct'] };
export function limpa(c = {}) {
	const o = {};
	for (const [k, v] of Object.entries(PADRAO)) o[k] = VALE[k] ? (VALE[k].includes(c?.[k]) ? c[k] : v) : typeof c?.[k] === 'boolean' ? c[k] : v;
	return o;
}
const prefs = Preferences.get('DadosBasicos', { c: null }, 1.0);
let c = limpa(prefs.c);
export const config = () => ({ ...c });
const guarda = () => { prefs.c = c; prefs.save(); };
export function configura(novo) {
	c = limpa({ ...c, ...novo });
	guarda();
	aplica();
	WindowPlace.sizeChanged(win);
}

// ---------------------------------------------------------------- desenho
const svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const BALANCA = svg('<path d="M12 4v16M7 20h10M5 7h14M5 7l-3 7h6zM19 7l-3 7h6z"/>'), MOEDA = svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 7v10M14.500 9.500c-.5-1-1.500-1.500-2.500-1.500-1.400 0-2.500.8-2.500 2s1.100 1.700 2.500 2 2.500.8 2.500 2-1.100 2-2.500 2c-1 0-2-.5-2.500-1.500"/>');
const PESO = `<span class="peso">${BALANCA}<b></b><small></small></span>`, ZENY = `<span class="zeny">${MOEDA}<b></b></span>`;
const ARO = 2 * Math.PI * 58, L = 452, A = 200, TOPO = 48;   // o retrato passa 48 px do alto da moldura
const nivel = k => `<span class="niv" data-n="${k}">${k === 'base' ? 'BASE' : 'JOB'} <b><i></i><small></small></b></span>`;
const barra = k => `<div class="vida ${k} peca" data-b="${k}"><i><s></s><em></em></i></div>`;
const win = new GUIComponent('DadosBasicos', css);
win.render = () => `<div id="DadosBasicos"><svg class="fundo" viewBox="0 0 540 200" aria-hidden="true"><defs>
	<linearGradient id="g" x1="0" x2="1"><stop offset="0" stop-color="var(--escuro)" stop-opacity=".84"/><stop offset=".55" stop-color="var(--escuro)" stop-opacity=".74"/><stop offset="1" stop-color="var(--escuro)" stop-opacity="0"/></linearGradient>
	<filter id="t" x="-10%" y="-20%" width="120%" height="140%"><feTurbulence type="fractalNoise" baseFrequency=".011 .045" numOctaves="4" seed="7" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="46" xChannelSelector="R" yChannelSelector="G"/></filter></defs>
	<g filter="url(#t)"><rect x="40" y="30" width="470" height="140" rx="40" fill="url(#g)"/></g></svg>
<svg class="fio" viewBox="0 0 540 200" aria-hidden="true"><g fill="none" stroke="var(--g)" stroke-linecap="round"><path d="M104 158C150 176 230 164 300 160S430 152 486 158" stroke-width="1.4" opacity=".75"/><path d="M150 166c26 12 58 8 74-4 9-7 4-17-5-14-8 3-5 12 3 11" stroke-width="1.6"/><path d="M96 154c22 20 50 24 74 18" stroke-width="2.200" opacity=".9"/></g></svg>
${barra('hp')}${barra('sp')}${barra('ap')}
<svg class="aro" viewBox="0 0 138 138" aria-hidden="true"><defs><linearGradient id="o" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="color-mix(in srgb, var(--g) 35%, white)"/><stop offset=".45" stop-color="var(--g)"/><stop offset="1" stop-color="var(--gd)"/></linearGradient><radialGradient id="c" cy=".35"><stop offset="0" stop-color="color-mix(in srgb, var(--ui-sp) 32%, var(--ceu))"/><stop offset="1" stop-color="var(--ceu)"/></radialGradient></defs>
	<circle cx="69" cy="70" r="52" fill="url(#c)"/><circle cx="69" cy="70" r="58" fill="none" stroke="var(--escuro)" stroke-width="7"/><circle cx="69" cy="70" r="62" fill="none" stroke="url(#o)" stroke-width="1.6"/><circle cx="69" cy="70" r="53.5" fill="none" stroke="url(#o)" stroke-width="2.4"/>
	<circle class="exp" cx="69" cy="70" r="58" fill="none" stroke="var(--ui-exp)" stroke-width="4.5" stroke-linecap="round" transform="rotate(90 69 70)"/></svg>
<div class="rosto"><canvas></canvas></div>
<svg class="aro frente" viewBox="0 0 138 138" aria-hidden="true"><path d="M15.500 70A53.500 53.500 0 0 0 122.500 70" fill="none" stroke="url(#o)" stroke-width="2.8"/><polygon points="69,126 75,132 69,138 63,132" fill="url(#o)" stroke="black" stroke-width=".8"/></svg>
<div class="pega peca"></div><div class="emblema peca"><img alt="" draggable="false"></div>
<div class="nome peca"><b></b><i></i></div><div class="niveis peca">${nivel('base')}${nivel('classe')}</div>
<span class="apn"></span>
<div class="extra peca">${PESO}${ZENY}</div></div>`;
win.needFocus = false;
win.escapeManaged = false;
win.mouseMode = GUIComponent.MouseMode.STOP;
win.placeSize = { get: config, set: s => { c = limpa({ ...c, ...s }); guarda(); aplica(); } };

const raiz = () => win.getRoot?.(), $ = s => raiz()?.querySelector(s);
const poe = (n, t) => { if (n.textContent !== t) n.textContent = t; };
const dica = (n, t) => { if (n.title !== t) n.title = t; };
const estilo = (n, k, v) => { if (n.style.getPropertyValue(k) !== v) n.style.setProperty(k, v); };
const noCanto = () => c.modo === 'canto' || c.modo === 'dois', presoNaBarra = () => c.modo === 'barra' || c.modo === 'dois';
const mostrando = () => win.__active && noCanto();

/** A janela do jogo some pela folha da página, e não por ela mesma: o jogo a remonta a cada mapa e a cada troca de classe. */
function aplica() {
	document.documentElement.dataset.dados = c.modo;
	naBarra();
	if (!win._host || !raiz()) return;
	win._host.style.display = noCanto() ? '' : 'none';
	const b = $('#DadosBasicos');
	for (const [k, on] of [['sem-nome', !c.nome], ['sem-fundo', !c.fundo], ['sem-extra', !c.extra], ['sem-emblema', c.icone === 'nada']]) b.classList.toggle(k, on);
	veste = classeVista = '';
	desenha(dados());
	retrato();
}
const folha = document.createElement('style');
folha.id = 'dados-basicos-jogo';
folha.textContent = 'html:is([data-dados="canto"], [data-dados="barra"], [data-dados="dois"]) > body > :is(#BasicInfoV0, #BasicInfoV1, #BasicInfoV3, #BasicInfoV4, #BasicInfoV5) { display: none !important; }';
document.head.append(folha);

const texto = ([v, m]) => (c.num === 'pct' ? `${m ? Math.floor(v * 100 / m) : 0}%` : c.num === 'valor' ? milhar(v) : `${milhar(v)} / ${milhar(m)}`);
// ---------------------------------------------------------------- na barra de atalhos (#1769)
let peca = null;
function naBarra() {
	if (presoNaBarra() && !peca) peca = cria({ nivel, peso: PESO, zeny: ZENY, menu: (x, y) => PopupMenu.open(x, y, () => [{ title: 'Dados básicos' }, ...WidgetSize.extras.DadosBasicos()]) });
	HotBar.prende(presoNaBarra() ? peca : null);
	if (!presoNaBarra()) return;
	peca.no.classList.toggle('sem-extra', !c.extra);
	numeros(s => peca.no.querySelector(s), dados());
}

function desenha(d) {
	if (presoNaBarra() && peca) numeros(s => peca.no.querySelector(s), d);
	if (!mostrando()) return;
	poe($('.nome b'), d.nome);
	poe($('.nome i'), nomeClasse(d.job));
	const pb = d.bexp[1] > 1 ? Math.min(1, d.bexp[0] / d.bexp[1]) : d.base ? 1 : 0;
	estilo($('.exp'), 'stroke-dasharray', `${(ARO * pb).toFixed(1)} ${ARO.toFixed(1)}`);
	estilo($('.exp'), 'opacity', pb < .005 ? '0' : '1');
	numeros($, d);
	classe(d.job);
}
/** Níveis, vida, peso e zeny: os mesmos números no canto e na barra. `$` procura dentro da versão que está na tela. */
function numeros($, d) {
	for (const [k, n, e, rot] of [['base', d.base, d.bexp, 'EXP de base'], ['classe', d.classe, d.jexp, 'EXP de classe']]) {
		const p = milExp(e), s = $(`[data-n="${k}"]`);
		poe(s.querySelector('i'), String(n || ''));
		poe(s.querySelector('small'), p === null ? '' : `.${String(p).padStart(3, '0')}`);
		dica(s, p === null ? `${rot}: nível máximo` : `${rot}: ${milhar(e[0])} de ${milhar(e[1])}`);
	}
	for (const k of ['hp', 'sp', 'ap']) {
		const [v, m] = d[k], b = $(`[data-b="${k}"]`), p = m ? Math.min(100, v * 100 / m) : 0;
		estilo(b, '--v', (p / 100).toFixed(3));
		b.classList.toggle('pouco', k === 'hp' && m > 0 && p < 25);
		b.classList.toggle('cheio', k === 'ap' && m > 0 && v >= m);
		if (k !== 'ap' || b.classList.contains('texto')) poe(b.querySelector('em'), texto(d[k]));   // no canto o AP é fino e o número fica ao lado
		dica(b, `${k.toUpperCase()}: ${milhar(v)} / ${milhar(m)}`);
	}
	// AP é só da quarta classe; sem ele a linha fica vazia e nada muda de lugar
	const temAp = d.ap[1] > 0;
	$('[data-b="ap"]').classList.toggle('some', !temAp);
	if ($('.apn')) poe($('.apn'), temAp ? String(d.ap[0]) : '');
	const [w, wm] = d.peso, pp = wm ? Math.floor(w * 100 / wm) : 0, pn = $('.peso');
	poe(pn.querySelector('b'), `${pp}%`);
	poe(pn.querySelector('small'), `${milhar(w)} / ${milhar(wm)}`);
	pn.classList.toggle('alto', pp >= 70 && pp < 90);
	pn.classList.toggle('ruim', pp >= 90);
	dica(pn, `Peso: ${milhar(w)} / ${milhar(wm)}${pp >= 90 ? '. Com 90% não dá para atacar nem usar habilidades' : pp >= 70 ? '. Com 70% o HP e o SP param de se recuperar sozinhos' : ''}`);
	poe($('.zeny b'), milhar(d.zeny));
}

// ---------------------------------------------------------------- emblema da classe
let classeVista = '';
function classe(job) {
	const chave = `${job}/${c.icone}`;
	if (!job || chave === classeVista || c.icone === 'nada') return;
	classeVista = chave;
	const img = $('.emblema img'), nosso = c.icone === 'novo' ? emblema(job) : '';
	dica($('.emblema'), nomeClasse(job));
	const doJogo = () => {
		if (classeVista !== chave) return;
		Client.loadFile(`${DB.INTERFACE_PATH}renewalparty/icon_jobs_${job}.bmp`, url => { if (classeVista !== chave) return; img.classList.add('px'); img.src = url; });
	};
	if (!nosso) return doJogo();
	const teste = new Image();
	teste.onload = () => { if (classeVista !== chave) return; img.classList.remove('px'); img.src = teste.src; };
	teste.onerror = doJogo;
	teste.src = `/data/hud/classes/${nosso}`;
}

// ---------------------------------------------------------------- retrato: a aparência de agora, com as camadas do Armário
const PARTES = ['sex', 'head', 'headpalette', 'bodypalette', 'accessory', 'accessory2', 'accessory3', 'robe'];
let veste = '';
function aparencia() {
	const e = Session.Entity;
	if (!e) return null;
	const o = { job: num(e._job || e.job) };
	for (const k of PARTES) o[k] = num(e[`_${k}`] ?? e[k]);
	o.body = num(e._body ?? 0);
	o.pile = Camadas.textOf(e.GID) || '';
	return o;
}
function retrato() {
	if (!mostrando()) return;
	const look = aparencia(), nitidez = (win.scale || 1) * (window.devicePixelRatio || 1);
	if (!look?.job || !look.head) return;
	const chave = JSON.stringify([look, nitidez]);
	if (chave === veste) return;
	veste = chave;
	pinta($('.rosto canvas'), look, { w: 138, h: 186, zoom: 2.1, y: .5, nitidez });
}

// ---------------------------------------------------------------- vida do widget
let relogio = 0;
win.init = function () {
	this._host.style.width = `${L}px`;
	this._host.style.height = `${A}px`;
	this._host.style.left = '14px';   // só a 1ª vez: depois vale a âncora do WindowPlace
	this._host.style.top = '4px';
	UiTheme.widget('DadosBasicos', this._host, 'escuro');   // sobre o jogo: nasce escuro, como a barra de atalhos
	this.draggable('#DadosBasicos');
};
win.onAppend = function () {
	aplica();
	avisa();
	clearInterval(relogio);
	relogio = setInterval(retrato, 1000);   // trocou de chapéu, roupa ou visual: só compara um texto curto
};
win.onRemove = () => { clearInterval(relogio); relogio = 0; };
win.onScale = () => retrato();
onDados(desenha);

const marca = (k, label) => ({ label, stay: true, checked: c[k], action: () => configura({ [k]: !c[k] }) });
const escolhe = (k, op) => op.map(([v, label]) => ({ label, stay: k !== 'modo', checked: c[k] === v, action: () => configura({ [k]: v }) }));
const LUGARES = [['canto', 'No canto, com o retrato'], ['barra', 'Na barra de atalhos'], ['dois', 'No canto e na barra'], ['jogo', 'A janela do jogo']];
const lugares = () => ({ label: 'Lugar', icon: '⇲', submenu: escolhe('modo', LUGARES) });
WidgetSize.extras.DadosBasicos = () => [
	lugares(),
	noCanto() && marca('nome', 'Nome e classe'), marca('extra', 'Peso e zeny'), noCanto() && marca('fundo', 'Fundo atrás do texto'),
	{ label: 'Números da vida', icon: '#', submenu: () => escolhe('num', [['max', 'Atual e máximo'], ['valor', 'Só o atual'], ['pct', 'Percentual']]) },
	noCanto() && { label: 'Ícone da classe', icon: '◈', submenu: () => escolhe('icone', [['novo', 'Emblema'], ['jogo', 'O do jogo'], ['nada', 'Esconder']]) },
].filter(Boolean);
WidgetSize.extras.BasicInfo = () => [{ ...lugares(), label: 'Dados básicos' }];
const daBarra = WidgetSize.extras.ShortCut;   // o menu da barra também leva os dados para ela
WidgetSize.extras.ShortCut = () => [...(daBarra?.() || []), { ...lugares(), label: 'Dados básicos' }];

document.documentElement.dataset.dados = c.modo;
win.dados = dados; win.onDados = onDados; win.config = config; win.configura = configura;
export default UIManager.addComponent(win);
