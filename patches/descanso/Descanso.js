/**
 * UI/Components/Descanso/Descanso.js — Modo descanso (#1915): tela preta com o relógio enquanto o Auto Caça joga.
 * Prévia aprovada e plano: ro-source/docs/descanso/. Instalado por scripts/mochila/descanso.py.
 *
 *   Descanso.entra()  Descanso.sai('motivo')  Descanso.alterna()  Descanso.ligado()
 *
 * O jogo não para, só o que se vê:
 * - O mapa passa a 1 quadro a cada 2 s (Ritmo.js): os monstros mortos continuam saindo da memória e as filas do jogo continuam andando.
 * - As janelas ficam com `visibility:hidden` no lugar e no tamanho de antes (nunca `display:none`: o WindowPlace mediria 0). Teleporte segue inteiro
 *   por baixo da capa, que mora no <body>, fora do UIManager. O Auto Caça e a venda automática não dependem do desenho.
 * - Sair tem três passos com a capa ainda na tela: passo normal, sprites de quem está à vista prontos (no máximo meio segundo), capa esmaece.
 *
 * Sai só com Esc, o botão ou a tecla de entrar. Mouse livre. As outras teclas são engolidas: o ouvinte entra na captura da janela antes do hub.
 * Os volumes são só do descanso: nunca passam por `setVolume` (que grava a preferência do jogador).
 * Dados: `@grupoui estado g` e `@grupoui caca` a cada 5 s, só descansando. Sem grupo, os dois respondem só por você.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import Thread from 'Core/Thread.js';
import Session from 'Engine/SessionStorage.js';
import BGM from 'Audio/BGM.js';
import SoundManager from 'Audio/SoundManager.js';
import Audio from 'Preferences/Audio.js';
import Ritmo from 'Renderer/Ritmo.js';
import EntityManager from 'Renderer/EntityManager.js';
import Hotkeys, { label as nomeDaTecla } from 'Plugins/Ragnarok/HotkeyHub.mjs';
import { matchesHotkey } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import { makeHudIcon } from 'UI/Components/AutoSellWindow/HudIcon.js';
import NotifyCenter from 'UI/Components/NotifyCenter/NotifyCenter.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import ItemTooltip, { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import { pinta as retrato, anda, lookDe } from 'UI/Components/CharRetrato/CharRetrato.js';
import { perguntar, nomeMapa, missaoDe } from 'UI/Components/GrupoWidget/GrupoWidget.js';
import { escolhas } from 'UI/Components/LootCounter/LootCounter.js';
import MarketPrices from 'UI/Components/MarketPrices/MarketPrices.js';
import ItemMeta from 'UI/Components/ItemMeta/ItemMeta.js';
import { ContaDaCaca, curto, duracao } from './ResumoGrupo.js';
import Resumo from './DescansoResumo.js';
import css from './Descanso.css?raw';

const PASSO = 2000, PEDE = 5000, ANDA = 125;   // ms entre quadros do mapa, pedidos ao servidor e quadros do grupo
const PADRAO = { mostra: 'tudo', grupo: true, pose: 'sentado', anima: true, brilho: 80, vBgm: 0, vLuta: 0, vClima: 50, vSav: 60, mudo: false, auto: true, min: 5, resumo: true, morreu: 'avisa', cheia: 'avisa', carta: 'avisa' };
const O = Preferences.get('Descanso', { ...PADRAO }, 1.0);
for (const [k, v] of Object.entries(PADRAO)) if (O[k] === undefined) O[k] = v;
const guarda = () => O.save?.();

const E = { ligado: false, voltando: false, desde: 0, conta: null, g: [], falhas: 0, avisos: new Map(), ultimoMexe: performance.now(), avisou: 0, parado: new Map() };
const d = ms => new Promise(r => setTimeout(r, ms));
const $ = s => R.querySelector(s);
const nomeItem = id => itemName(id) || 'Um item raro';
const txt = (e, v) => { if (e && e.textContent !== v) e.textContent = v; };

// ---------------------------------------------------------------- tela
const SOM = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10v4h3l5 4V6L7 10z"/><path class="o" d="M15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/><path class="x" d="M16 9.5l5 5M21 9.5l-5 5"/></svg>';
const AJUSTES = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M4 8h9M17 8h3M4 16h3M11 16h9"/><circle cx="15" cy="8" r="2"/><circle cx="9" cy="16" r="2"/></svg>';
const FECHA = '<svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const escolhe = (k, lista) => `<span class="op" data-k="${k}">${lista.map(([v, n]) => `<button data-v="${v}">${n}</button>`).join('')}</span>`;
const regua = (k, n, min = 0) => `<label class="a"><span>${n}</span><span class="vol"><input type="range" min="${min}" max="100" step="5" data-o="${k}"><output></output></span></label>`;
const QUANDO = [['acende', 'Acende'], ['avisa', 'Avisa'], ['nada', 'Nada']];
const HTML = `<div id="capa" role="dialog" aria-label="Modo descanso" tabindex="-1"><div id="tx">
	<div id="rel"></div><div id="data"></div><div id="est"><b></b><span></span></div>
	<div id="num"><div><b id="n0"></b>de descanso</div><div><b id="n1"></b>abates</div><div><b id="n2"></b>de EXP por hora</div><div><b id="n3"></b>de zeny</div></div>
	<div id="gru"></div><div id="av" aria-live="polite"></div>
	<div id="pes"><button class="ico" id="mudo" aria-label="Silenciar tudo">${SOM}</button><button id="volta"><span>Voltar ao jogo <kbd>Esc</kbd></span></button><button class="ico" id="abre" aria-label="Ajustes do descanso" aria-expanded="false" title="Ajustes">${AJUSTES}</button></div></div>
	<div id="aj" role="group" aria-label="Ajustes do descanso"><button class="ico x1" id="afecha" aria-label="Fechar os ajustes">${FECHA}</button><div class="col">
		<div><h3 title="Só valem com a tela preta. Os volumes do jogo não mudam.">Som do descanso</h3>${regua('vBgm', 'Música')}${regua('vLuta', 'Luta')}${regua('vClima', 'Clima')}${regua('vSav', 'Avisos')}</div>
		<div><h3>Tela</h3><div class="a">${escolhe('mostra', [['tudo', 'Essencial'], ['so-relogio', 'Relógio'], ['nada', 'Nada']])}</div><div class="a"><span>Grupo</span><button class="lig" data-b="grupo"></button></div><div class="a"><span>Personagens</span>${escolhe('pose', [['sentado', 'Sentados'], ['pe', 'Em pé']])}</div><div class="a"><span>Animados</span><button class="lig" data-b="anima" title="Asas, chapéus e efeitos do visual se mexem"></button></div>${regua('brilho', 'Brilho', 20)}</div>
		<div><h3>Quando acontecer</h3><div class="a"><span>Morte ou parada</span>${escolhe('morreu', QUANDO)}</div><div class="a"><span>Mochila cheia</span>${escolhe('cheia', QUANDO)}</div><div class="a"><span>Carta ou MVP</span>${escolhe('carta', QUANDO)}</div></div>
		<div><h3>Entrar e voltar</h3><div class="a"><span>Entrar sozinho</span><button class="lig" data-b="auto" title="Sem mouse, teclado, toque nem controle, com o Auto Caça ligado ou não. Avisa 10 segundos antes."></button></div><div class="a pas"><span>Depois de</span><span class="op"><button data-m="-1" aria-label="Menos um minuto">−</button><output id="mn"></output><button data-m="1" aria-label="Mais um minuto">+</button></span></div><div class="a"><span>Resumo ao voltar</span><button class="lig" data-b="resumo"></button></div><div class="a"><span>Tecla</span><span id="tecla" title="Troque em Esc → Atalhos de teclado"></span></div></div>
	</div></div></div>`;

let host = null, R = null, relogio = 0, pedidos = 0, bonecos = 0, mexeu = 0;
function monta() {
	if (host) return;
	const st = document.createElement('style');
	// A dica de item é a única coisa de fora que continua aparecendo: o espólio tem o mesmo tooltip do jogo.
	st.textContent = 'html.ro-descanso body > :not(#Descanso):not(#ItemTooltip){visibility:hidden!important}';
	document.head.append(st);
	host = document.createElement('div');
	host.id = 'Descanso';
	host.setAttribute('data-ui-touch', '');
	host.style.cssText = 'position:fixed;inset:0;z-index:2147480000;visibility:visible';
	R = host.attachShadow({ mode: 'open' });
	R.innerHTML = `<style>${css}</style>${HTML}`;
	// nada do que se faz aqui chega ao jogo que está por baixo
	for (const t of ['mousedown', 'mouseup', 'click', 'dblclick', 'contextmenu', 'wheel', 'touchstart', 'touchmove', 'touchend', 'pointerdown', 'pointerup']) {
		host.addEventListener(t, event => { event.stopPropagation(); if (t === 'contextmenu') event.preventDefault(); });
	}
	const capa = $('#capa');
	capa.addEventListener('pointermove', () => mexe());
	capa.addEventListener('pointerdown', () => mexe());
	$('#volta').addEventListener('click', () => sai());
	$('#abre').addEventListener('click', () => ajustes(!capa.classList.contains('aj')));
	$('#afecha').addEventListener('click', () => ajustes(false));
	$('#mudo').addEventListener('click', () => { O.mudo = !O.mudo; muda(); });
	$('#aj').addEventListener('click', event => {
		const b = event.target.closest('button'), k = b?.parentElement.dataset.k;
		if (!b) return;
		if (k) O[k] = b.dataset.v;
		else if (b.dataset.b) O[b.dataset.b] = !O[b.dataset.b];
		else if (b.dataset.m) O.min = Math.min(60, Math.max(1, O.min + Number(b.dataset.m)));
		else return;
		muda();
	});
	$('#aj').addEventListener('input', event => {
		const k = event.target.dataset.o;
		if (!k) return;
		O[k] = Number(event.target.value);
		if (k[0] === 'v') O.mudo = false;
		muda();
		if (k === 'vSav') { clearTimeout(monta.t); monta.t = setTimeout(toca, 250); }
	});
}
const ajustes = on => { $('#capa').classList.toggle('aj', on); $('#abre').setAttribute('aria-expanded', on); };
/** O mouse parado some depois de 3 s; em "Nada", é ele que traz o botão de volta. */
function mexe() {
	const c = $('#capa').classList;
	c.add('mexe'); c.remove('parado');
	clearTimeout(mexeu);
	mexeu = setTimeout(() => { c.remove('mexe'); c.add('parado'); }, 3000);
}
function muda() { guarda(); som(); opcoes(); desenha(); }
function opcoes() {
	const c = $('#capa').classList;
	c.toggle('so-relogio', O.mostra === 'so-relogio'); c.toggle('nada', O.mostra === 'nada'); c.toggle('sem-grupo', !O.grupo);
	$('#tx').style.opacity = O.brilho / 100;
	for (const i of R.querySelectorAll('[data-o]')) {
		const v = O[i.dataset.o], a = Number(i.min);
		if (Number(i.value) !== v) i.value = v;
		i.style.setProperty('--p', `${(v - a) / (100 - a) * 100}%`);
		txt(i.nextElementSibling, v ? `${v}%` : 'mudo');
	}
	for (const g of R.querySelectorAll('[data-k]')) for (const b of g.children) b.setAttribute('aria-pressed', O[g.dataset.k] === b.dataset.v);
	for (const b of R.querySelectorAll('[data-b]')) { b.setAttribute('aria-pressed', !!O[b.dataset.b]); txt(b, O[b.dataset.b] ? 'Ligado' : 'Desligado'); }
	txt($('#mn'), `${O.min} min`);
	txt($('#tecla'), nomeDaTecla(hotkey.key()) || 'nenhuma');
	$('#mudo').setAttribute('aria-pressed', !!O.mudo);
	$('#mudo').title = O.mudo ? 'Ligar o som' : 'Silenciar tudo';
}
const DIA = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
function hora() {
	const a = new Date(), dia = DIA.format(a);
	txt($('#rel'), `${a.getHours()}:${String(a.getMinutes()).padStart(2, '0')}`);
	txt($('#data'), dia[0].toUpperCase() + dia.slice(1));
	txt($('#n0'), duracao((Date.now() - E.desde) / 1000));
}

// ---------------------------------------------------------------- som
// Os volumes daqui são outros que os do jogo e funcionam mesmo com a música ou os efeitos desligados lá: `Audio.*.play` muda só na memória (nunca
// `save`) e volta ao sair.
let antes = null, AC = null;
function som() {
	if (!antes) return;
	const nivel = v => (O.mudo ? 0 : v / 100);
	BGM.volume = nivel(O.vBgm);
	if (BGM.audio) BGM.audio.volume = BGM.volume;
	if (!antes.temBgm) {   // desligada no jogo: toca só enquanto o volume daqui está acima de zero
		const quer = BGM.volume > 0;
		if (quer !== Audio.BGM.play) { Audio.BGM.play = quer; if (quer) BGM.play(BGM.filename); else BGM.stop(); }
	}
	SoundManager.volume = nivel(O.vLuta);
	Audio.Sound.play = antes.temLuta || SoundManager.volume > 0 || nivel(O.vClima) > 0;
	// a chuva, a tempestade e os trovões tocam fora do SoundManager (Ambiente e RainWeather.js). `ouve`: na hora, sem esperar o próximo quadro
	globalThis.__descansoClima = nivel(O.vClima);
	globalThis.__ambiente?.ouve?.();
}
function somDoDescanso() { antes = { bgm: BGM.volume, luta: SoundManager.volume, temBgm: Audio.BGM.play, temLuta: Audio.Sound.play }; som(); }
function somDoJogo() {
	if (!antes) return;
	BGM.volume = antes.bgm;
	if (BGM.audio) BGM.audio.volume = antes.bgm;
	SoundManager.volume = antes.luta;
	if (!antes.temBgm) { Audio.BGM.play = false; BGM.stop(); }
	if (!antes.temLuta) { Audio.Sound.play = false; SoundManager.stop(); }
	antes = null;
	delete globalThis.__descansoClima;
	globalThis.__ambiente?.ouve?.();
}
/** Duas notas curtas. */
function toca() {
	const v = O.mudo ? 0 : O.vSav / 100;
	if (!v) return;
	try {
		AC ||= new AudioContext();
		if (AC.state !== 'running') AC.resume().catch(() => {});
		[[660, 0], [880, .16]].forEach(([f, t]) => {
			const o = AC.createOscillator(), g = AC.createGain(), a = AC.currentTime + t;
			o.type = 'sine'; o.frequency.value = f;
			g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(v * .28, a + .02); g.gain.exponentialRampToValueAtTime(.0005, a + .7);
			o.connect(g).connect(AC.destination); o.start(a); o.stop(a + .75);
		});
	} catch { /* sem áudio: o aviso continua na tela */ }
}

// ---------------------------------------------------------------- avisos
let avisoAte = 0;
function avisa(tipo, texto, mal = false) {
	const modo = O[tipo];
	if (modo === 'nada' || !E.ligado) return;
	const av = $('#av');
	av.textContent = texto; av.className = mal ? 'mal' : '';
	avisoAte = Date.now() + (mal ? 120000 : 30000);
	toca();
	if (modo === 'acende') sai(texto);
}
/** Avisa uma vez quando `vale` passa a valer; volta a poder avisar quando deixa de valer. */
function umaVez(chave, vale, fn) {
	if (!vale) { E.avisos.delete(chave); return; }
	if (!E.avisos.has(chave)) { E.avisos.set(chave, 1); fn(); }
}

// ---------------------------------------------------------------- dados
const le = async linha => { const r = String(await perguntar(linha, 4500)); return r.startsWith('ok|') ? JSON.parse(r.slice(3)) : null; };
const preco = id => MarketPrices.price(id) || ItemMeta.sellPrice({ ITID: id });
async function busca() {
	if (!E.ligado) return;
	try {
		const [st, caca] = await Promise.all([le('estado g'), le('caca')]);
		if (!E.ligado) return;
		if (!st) throw new Error('sem resposta');
		E.falhas = 0;
		// quem está no grupo, quem você está jogando fora dele e os moradores em missão
		const linhas = [...(st.g || [])];
		if (Array.isArray(st.v)) linhas.push(st.v);
		for (const m of st.mm || []) if (m[23]) linhas.push(m);
		E.g = linhas.filter((m, i) => linhas.findIndex(x => x[0] === m[0]) === i);
		const novos = caca ? E.conta.recebe(caca) : [];
		// a ordem dos itens: os fixados no Contador de Loot, cartas, os de MVP e o resto pelo valor (Mercado; sem preço lá, o do NPC)
		Object.assign(E.conta, escolhas(), { valor: preco });
		MarketPrices.want([...E.conta.quem.values()].flatMap(q => [...q.itens.keys()]));
		const nome = cid => E.g.find(m => m[0] === cid)?.[1] || 'você';
		for (const n of novos) avisa('carta', n.marca === 1 ? `${nomeItem(n.id)} para ${nome(n.cid)}` : `${nomeItem(n.id)} do MVP, para ${nome(n.cid)}`);
		for (const m of E.g) {
			umaVez(`m${m[0]}`, m[11] === 1, () => avisa('morreu', `${m[1]} morreu`, true));
			umaVez(`c${m[0]}`, m[19] > 0 && (m[18] >= m[19] - 1 || m[20] >= m[21] * .9), () => avisa('cheia', `A mochila de ${m[1]} está ${m[18] >= m[19] - 1 ? 'cheia' : 'pesada'}`));
			// parou de caçar: só quem caçava quando o descanso começou, e só depois de três leituras seguidas (ir à cidade não conta)
			const e = E.conta.estado(m[0]), p = E.parado.get(m[0]) || { cacava: false, n: 0 };
			if (e === 1) { p.cacava = true; p.n = 0; } else if (e === 0 && p.cacava && m[11] !== 1) p.n++;
			E.parado.set(m[0], p);
			umaVez(`p${m[0]}`, p.n >= 3, () => avisa('morreu', `O Auto Caça de ${m[1]} parou`, true));
		}
		desenha();
	} catch {
		if (++E.falhas === 4) avisa('morreu', 'O servidor não responde', true);
		desenha();
	}
}
function cartao(m) {
	let c = $(`.mb[data-c="${m[0]}"]`);
	if (!c) {
		c = document.createElement('div');
		c.className = 'mb'; c.dataset.c = m[0];
		c.innerHTML = '<div class="tp"><canvas></canvas><div><strong></strong><small></small></div></div>'
			+ '<div class="bar" style="--c:#6fae7c"><span>HP</span><i></i><span></span></div><div class="bar" style="--c:#5d86c4"><span>SP</span><i></i><span></span></div>' // tema:amostra (tela preta, igual em todos os temas)
			+ '<dl><dt>Abates</dt><dd></dd><dt>EXP por hora</dt><dd></dd></dl><div class="lo"></div>';
	}
	const s = E.conta.de(m[0]), horas = s.t / 3600, mi = m[23] ? missaoDe(m[23]) : null, lugar = m[22] || 0;
	txt(c.querySelector('strong'), m[1]);
	txt(c.querySelector('small'), m[11] === 1 ? 'Caído' : lugar === 1 ? 'Descansando' : (mi || m[23] ? 'Missão: ' : '') + nomeMapa(m[9]));
	c.classList.toggle('mal', m[11] === 1);
	[[m[5], m[6]], [m[7], m[8]]].forEach(([a, b], i) => {
		const p = b > 0 ? Math.round(Math.min(1, a / b) * 100) : 0, bar = c.querySelectorAll('.bar')[i];
		bar.style.setProperty('--v', `${p}%`); txt(bar.lastElementChild, `${p}%`);
	});
	const dd = c.querySelectorAll('dd');
	txt(dd[0], curto(s.abates)); txt(dd[1], horas > .01 ? curto(s.exp / horas) : '–');
	const lo = c.querySelector('.lo'), chave = JSON.stringify(s.itens.slice(0, 5));
	if (lo.dataset.i !== chave) {
		lo.dataset.i = chave;
		ItemTooltip.hide();
		lo.replaceChildren(...s.itens.slice(0, 5).map(([id, n]) => ItemSlot.create({ ITID: id, IsIdentified: 1 }, { count: n, info: false })));
	}
	return c;
}
function desenha() {
	if (!R) return;
	hora();
	const t = E.conta.total(), horas = Math.max(0, ...E.g.map(m => E.conta.de(m[0]).t)) / 3600;
	txt($('#n1'), curto(t.abates)); txt($('#n2'), horas > .01 ? curto(t.exp / horas) : '–'); txt($('#n3'), curto(t.zeny));
	const mal = E.falhas >= 4 || E.g.some(m => m[11] === 1), caca = E.g.some(m => E.conta.estado(m[0]) === 1);
	$('#est').className = mal ? 'mal' : caca ? '' : 'nao';
	txt($('#est span'), E.falhas >= 4 ? 'O servidor não responde' : mal ? `${E.g.find(m => m[11] === 1)[1]} precisa de você` : caca ? (E.g.length > 1 ? 'Grupo caçando' : 'Caçando') : 'Auto Caça desligado');
	if (avisoAte && Date.now() > avisoAte) { avisoAte = 0; txt($('#av'), ''); }
	const gru = $('#gru'), n = E.g.length, cols = Math.min(6, Math.max(1, n > 6 ? Math.ceil(n / 2) : n));
	gru.style.setProperty('--n', cols);
	$('#capa').classList.toggle('largo', cols > 4);
	const cartoes = E.g.slice(0, 12).map(cartao);
	if (cartoes.length !== gru.children.length || cartoes.some((c, i) => gru.children[i] !== c)) gru.replaceChildren(...cartoes);
	cartoes.forEach((c, i) => {
		c.classList.toggle('pri', i % cols === 0);
		const m = E.g[i];
		// de corpo inteiro, como na prévia que o usuário aprovou (sentado, ou em pé pelos ajustes); quem caiu fica deitado
		if (m[14]) retrato(c.querySelector('canvas'), lookDe(m[2], m[14]), { w: 96, h: 104, nitidez: window.devicePixelRatio || 1, pose: m[11] === 1 ? 8 : O.pose === 'pe' ? 0 : 2 });
	});
}

// ---------------------------------------------------------------- entrar e sair
const noMapa = () => Boolean(Session.Playing && Session.Entity && UIManager.components?.Escape?.__active);
function entra(comAjustes = false) {
	if (E.ligado || E.voltando || !noMapa()) return false;
	monta();
	Object.assign(E, { ligado: true, desde: Date.now(), conta: new ContaDaCaca(), g: [], falhas: 0, avisos: new Map(), parado: new Map() });
	$('#gru').replaceChildren();
	txt($('#av'), ''); avisoAte = 0;
	document.activeElement?.blur?.();
	document.body.append(host);
	opcoes(); desenha(); ajustes(comAjustes); mexe(); somDoDescanso();
	const capa = $('#capa');
	void capa.offsetWidth;
	capa.classList.add('on');
	capa.focus({ preventScroll: true });
	setTimeout(() => {   // a capa já cobriu tudo
		if (!E.ligado || E.voltando) return;
		document.documentElement.classList.add('ro-descanso');
		Thread.setBudgeted(false);
		Ritmo.muda(PASSO);
	}, 380);
	relogio = setInterval(hora, 1000);
	clearInterval(bonecos);
	bonecos = setInterval(() => { if (O.anima && O.grupo && O.mostra === 'tudo' && !document.hidden) for (const c of R.querySelectorAll('#gru canvas')) anda(c); }, ANDA);
	pedidos = setInterval(busca, PEDE);
	busca();
	icon.update(true);
	return true;
}
/** Quem está à vista ainda sem sprite: o corpo é pedido quando a pessoa ou o monstro chega, e `files.body.spr` só existe depois de carregado. */
function faltam() {
	let n = 0;
	const meu = Session.Entity?.position;
	EntityManager.forEach(e => {
		const C = e.constructor;
		if (!meu || ![C.TYPE_MOB, C.TYPE_PC, C.TYPE_NPC_ABR, C.TYPE_MERC, C.TYPE_HOM].includes(e.objecttype) || e.remove_tick) return;
		if (Math.hypot(e.position[0] - meu[0], e.position[1] - meu[1]) > 30) return;
		if (e._job > 0 && !e.files?.body?.spr) n++;
	});
	return n;
}
async function sai(motivo = '') {
	if (!E.ligado || E.voltando) return;
	E.voltando = true;
	clearInterval(relogio); clearInterval(pedidos); clearInterval(bonecos);
	const segundos = (Date.now() - E.desde) / 1000;
	// 1. passo normal, com a capa ainda na tela
	document.documentElement.classList.remove('ro-descanso');
	Ritmo.muda(0);
	const q = Ritmo.quadros, fim = performance.now() + 500;
	// 2. alguns quadros desenhados e os sprites de quem está perto
	try { while (performance.now() < fim && (Ritmo.quadros < q + 4 || faltam())) await d(16); } catch (erro) { console.error('[Descanso]', erro); }   // nada pode prender a tela preta
	if (Ritmo.quadros > q) Thread.setBudgeted(true);
	// 3. a capa some
	ItemTooltip.hide();
	somDoJogo();
	E.ligado = false; E.voltando = false; E.ultimoMexe = performance.now(); E.avisou = 0;
	icon.update(false);
	const capa = $('#capa');
	capa.classList.remove('on');
	host.style.pointerEvents = 'none';
	if (motivo) NotifyCenter.aviso({ icon: '☾', title: 'Modo descanso', text: motivo });
	const rendeu = E.conta.total();
	if (O.resumo && segundos >= 60 && noMapa() && (rendeu.abates || rendeu.mortes || E.g.some(m => E.conta.de(m[0]).itens.length))) {   // ninguém caçou: seriam só zeros
		const linhas = E.g.map(m => ({ nome: m[1], ...E.conta.de(m[0]) }));
		if (linhas.length > 1) linhas.push({ nome: 'Grupo', todos: true, ...E.conta.total() });
		Resumo.abre(linhas, segundos);
	}
	await d(380);
	if (!E.ligado) host.remove();
	host.style.pointerEvents = '';
}
const alterna = () => (E.ligado ? sai() : entra());

// ---------------------------------------------------------------- teclas: este módulo carrega antes de o hub instalar o ouvinte dele
const DEIXA = new Set(['Tab', 'Enter', ' ', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End']);
function tecla(event) {
	E.ultimoMexe = performance.now();
	if (!E.ligado) return;
	event.stopImmediatePropagation();
	if (DEIXA.has(event.key) && !event.altKey && !event.ctrlKey) return;   // navegar pelos botões da própria tela
	event.preventDefault();
	if (event.type !== 'keydown' || event.repeat) return;
	if (event.key === 'Escape') { if ($('#capa').classList.contains('aj')) ajustes(false); else sai(); } else if (matchesHotkey(hotkey.key(), event)) sai();
}
for (const t of ['keydown', 'keyup', 'keypress']) window.addEventListener(t, tecla, true);
for (const t of ['pointermove', 'pointerdown', 'wheel', 'touchstart']) window.addEventListener(t, () => { E.ultimoMexe = performance.now(); }, { capture: true, passive: true });

// ---------------------------------------------------------------- entrar sozinho
// Vale com o Auto Caça ligado ou não, e com qualquer janela aberta: o descanso só esconde, nada se perde ao voltar. Cada exigência a mais aqui já
// deixou a tela acesa por horas (2027-01-02: o Auto Caça do personagem estava desligado).
/** O controle não manda evento de página: botão apertado ou alavanca fora do centro conta como alguém jogando. */
function controle() {
	for (const g of navigator.getGamepads?.() || []) if (g && (g.buttons.some(b => b.pressed) || g.axes.slice(0, 4).some(v => Math.abs(v) > .35))) return true;
	return false;
}
// Voltou a olhar para o jogo (estava coberto ou a tela estava apagada): o tempo recomeça.
document.addEventListener('visibilitychange', () => { E.ultimoMexe = performance.now(); E.avisou = 0; });
setInterval(() => {
	if (E.ligado) { if (!Session.Playing && !E.voltando) sai('Você saiu do jogo'); return; }
	if (controle()) E.ultimoMexe = performance.now();
	const parado = performance.now() - E.ultimoMexe, limite = O.min * 60000;
	if (!O.auto || parado < limite - 10000 || !noMapa() || document.hidden) { E.avisou = 0; return; }
	if (!E.avisou) {
		E.avisou = performance.now();
		NotifyCenter.aviso({ icon: '☾', title: 'Modo descanso em 10 segundos', text: 'Mexa o mouse para continuar vendo o jogo.', secs: 9 });
	} else if (performance.now() - E.avisou > 9500) entra();
}, 1000);

// ---------------------------------------------------------------- HUD e atalho
const icon = makeHudIcon({
	name: 'DescansoIcon', right: 0, title: 'Modo descanso: apaga a tela e deixa o jogo andando',
	svg: '<svg viewBox="0 0 32 32"><path d="M21.5 20.6A10 10 0 0 1 12.2 6.8a10.2 10.2 0 1 0 13 13 10 10 0 0 1-3.7.8z" fill="#f5d38b" stroke="#6b4f1c" stroke-width="1.2" stroke-linejoin="round"/><path d="M22.5 6.5l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z" fill="#fff3cf"/></svg>', // tema:amostra (arte do ícone)
	onClick: () => entra(),
	onAppend: () => { icon.getRoot()?.querySelector('i')?.remove(); Resumo.volta(); },   // sem bolinha de ligado: descansar é um momento, não um automático
});
const hotkey = Hotkeys.register({ id: 'descanso.entrar', label: 'Entrar no Modo descanso', module: 'Modo descanso', group: 'caca', icon, default: { code: 'Pause' }, when: () => noMapa(), run: () => { entra(); } });

export const descansoIcon = icon;
const Descanso = { entra, sai, alterna, ligado: () => E.ligado, opcoes: O, estado: E };
globalThis.__descanso = Descanso;
export default Descanso;
