/**
 * UI/Components/ShortCut/HotBar.js — a barra de atalhos do Ragnarok Offline (épico 104, #1759 e #1760).
 *
 * O ShortCut do jogo continua sendo o motor: lista de atalhos do servidor, teclas, arrastar, usar, recarga e pacotes. Este arquivo assume a tela:
 * troca o HTML e a CSS dele antes de a janela ser montada, põe cada espaço no lugar (HotBarMath.js), desenha a moldura (HotBarArte.js), o losango do
 * Auto Caça e os botões, e guarda a configuração.
 *
 * - Configuração: `config()` devolve a de agora, `configura(novo, buffs)` muda e guarda. É uma para cada tamanho de tela: vai no `placeSize` do
 *   WindowPlace, como a da barra do Grupo. "Igual em todas" copia cada mudança para as outras telas lembradas. O tamanho em % é do WidgetSize.
 *   A janela é o HotBarConfig.js. O que há em cada espaço é do personagem e não muda com a tela.
 * - Espaços além dos 36 do jogo: segunda aba de atalhos do servidor (hotbar.py liga a leitura e a gravação em Engine/MapEngine/Skill.js).
 * - Arrastar um atalho para outro espaço move (#1800): sai de onde estava, em qualquer barra; o que havia no destino vai para o lugar dele.
 * - FPS (#1798): número à esquerda do cadeado, no lugar do widget do jogo; muda de cor quando cai.
 * - Item que acabou continua no espaço, esmaecido e com 0 (#1792): o jogo só deixava de desenhar o ícone; o atalho nunca saiu da lista, nem do servidor.
 * - Botão direito num espaço: tecla dele, opções do item ou da skill e Remover (#1795); as da barra ficam no mesmo menu.
 * - Travada (padrão), nem a barra nem os ícones saem do lugar; soltar uma skill ou um item nela continua valendo.
 * - Auto Caça: estado e liga/desliga vêm do `autoCaca` (ResumoCaca.js), o mesmo do selo ao lado da barra de vida.
 * - Peça presa: `prende(peca)` põe um elemento junto da barra, que anda, aumenta e muda de tema com ela (dados básicos, #1769). Ela conta no `ancora()`.
 * - Barra de buffs: o BuffBar.js pergunta por `ancora()` e avisa-se com `onMuda()` para ficar presa nesta barra (#1761).
 * Instalado por scripts/mochila/hotbar.py. Guia: UI-PADROES.md → "Barra de atalhos".
 */
import Preferences from 'Core/Preferences.js';
import Client from 'Core/Client.js';
import DB from 'DB/DBManager.js';
import ItemType from 'DB/Items/ItemType.js';
import Session from 'Engine/SessionStorage.js';
import Equipment from 'UI/Components/Equipment/Equipment.js';
import Inventory from 'UI/Components/Inventory/Inventory.js';
import Renderer from 'Renderer/Renderer.js';
import FramePacer from 'Renderer/FramePacer.js';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import UIManager from 'UI/UIManager.js';
import WindowPlace from 'UI/WindowPlace.js';
import WidgetSize from 'UI/WidgetSize.js';
import PopupMenu from 'UI/Components/PopupMenu/PopupMenu.js';
import HoverCard from 'UI/Components/Tooltips/HoverCard.js';
import SkillInfo from 'DB/Skills/SkillInfo.js';
import SkillDescription from 'UI/Components/SkillDescription/SkillDescription.js';
import ItemTooltip from 'UI/Components/ItemTooltip/ItemTooltip.js';
import { autoCaca } from 'UI/Components/ResumoCaca/ResumoCaca.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import ShortCut from './ShortCut.js';
import { COLUNAS, EXTRA, LINHAS, MEIO, PADRAO, TOTAL, limpa, lugares, medidor, mesmaBarra, tecla } from './HotBarMath.js';
import { cadeado, enfeite, losangoAp, losangoAuto, losangoPequeno } from './HotBarArte.js';
import css from './HotBar.css?raw';

const ESPACOS = [...Array(36).keys(), ...Array.from({ length: TOTAL - EXTRA }, (_, k) => EXTRA + k)];
ShortCut._cssText = css;
ShortCut.render = () => `<div id="ShortCut"><div class="arte"></div>${'<div class="fundo"></div>'.repeat(LINHAS)}
	${ESPACOS.map(i => `<div class="container" data-index="${i}" hidden></div>`).join('')}
	<div class="ap-moldura" hidden></div><button class="ac meio" data-ac hidden></button>
	<button class="d ac" data-ac hidden></button><button class="d pot" title="Cura e poções do Auto Caça" hidden>${losangoPequeno('pot')}</button>
	<button class="trava"></button><div class="fps" hidden><b></b>FPS</div><div class="shortcut-tooltip"></div></div>`;

// ---------------------------------------------------------------- configuração
const prefs = Preferences.get('HotBar', { c: null, igual: false }, 1.0);
let c = limpa(prefs.c || { rows: ShortCut.getSize() });
let nova = !prefs.c;   // primeira vez neste client: a barra de buffs muda de lugar e de tamanho
const BUFFS = 'StatusIcons', NOVO_TAMANHO = 85;
export const config = () => structuredClone(c);
export const igual = () => !!prefs.igual;
const guarda = () => { prefs.c = c; prefs.save(); };

/** A barra de buffs saiu da lateral nesta tela: lembra o tamanho que ela tinha lá, para quem quiser voltar. */
function mudaBuffs() {
	c.b.t.lado = WidgetSize.get(BUFFS);
	guarda();
	// depois de o WindowPlace terminar de pôr a janela: isto grava na tela de agora
	queueMicrotask(() => { if (c.b.lugar === 'cima') WidgetSize.set(BUFFS, NOVO_TAMANHO); WindowPlace.sizeChanged(ShortCut); });
}
const linhasNativas = ShortCut.placeSize;   // { rows }: a preferência do jogo, que a Barra de 2 slots e o F12 também leem
ShortCut.placeSize = {
	get: config,
	set: s => {
		const antiga = !s.b;   // tela guardada antes desta barra: só tem as linhas
		c = limpa({ ...c, ...s });
		aplica();
		if (antiga) { nova = false; mudaBuffs(); }
		guarda();
	},
};
/** Muda o que vier em `novo` (e em `buffs`, a parte da barra de buffs) e guarda para o tamanho de tela de agora. */
export function configura(novo = {}, buffs = null) {
	const antes = c;
	c = limpa({ ...c, ...novo, b: { ...c.b, ...buffs } });
	if (antes.b.lugar !== c.b.lugar) {   // cada lugar tem o seu tamanho
		c.b.t[antes.b.lugar] = WidgetSize.get(BUFFS);
		if (c.b.t[c.b.lugar]) WidgetSize.set(BUFFS, c.b.t[c.b.lugar]);
	}
	guarda();
	aplica();
	WindowPlace.sizeChanged(ShortCut);
	if (prefs.igual) WindowPlace.shareSize(['ShortCut', BUFFS]);
	if (ShortCut.__active) ShortCut._fixPositionOverflow();   // presa à mesma borda com o tamanho novo
}
/** Volta tudo ao padrão nesta tela; as linhas também. Ficam o lugar na tela e o tamanho que os buffs tinham em cada lugar. */
export function padrao() { configura(structuredClone(PADRAO), { ...structuredClone(PADRAO.b), t: { ...c.b.t } }); WidgetSize.set('ShortCut', 100); WidgetSize.set(BUFFS, NOVO_TAMANHO); }
/** Copia esta configuração, com os tamanhos, para as outras telas lembradas. Devolve quantas. */
export const copia = () => WindowPlace.shareSize(['ShortCut', BUFFS]);
export function poeIgual(on) { prefs.igual = !!on; prefs.save(); if (on) copia(); }

// ---------------------------------------------------------------- desenho
const raiz = () => ShortCut.getRoot?.(), $ = s => raiz()?.querySelector(s);
const espaco = new Map();   // índice -> elemento
let L = lugares(c), desenhado = '';
const poe = (n, x, y) => { n.style.left = `${x}px`; n.style.top = `${y}px`; };
const mostra = (n, p) => { if (n.hidden !== !p) n.hidden = !p; if (p) poe(n, p.x, p.y); };
function aplica() {
	linhasNativas.set({ rows: c.rows });
	if (!espaco.size) return;
	L = lugares(c);
	const host = ShortCut._host, box = $('#ShortCut'), onde = new Map(L.slots.map(s => [s.i, s])), m = L.meio;
	host.style.width = `${L.w}px`;
	host.style.height = `${L.h}px`;
	box.classList.toggle('fechada', !c.rows);
	box.classList.toggle('tema', c.cor === 'tema');
	box.classList.toggle('parado', !c.brilho);
	box.classList.toggle('solta', !c.trava);
	box.dataset.tecla = c.tecla;
	const centro = c.meio === 'ap' ? { x: m.x + m.d * .23, y: m.y + m.d * .23 } : null;
	for (const [i, n] of espaco) mostra(n, i === MEIO ? centro : onde.get(i));
	espaco.get(MEIO).style.width = espaco.get(MEIO).style.height = m ? `${m.d * .54}px` : '';
	box.querySelectorAll('.fundo').forEach((n, r) => { const f = L.fundos[r]; mostra(n, f); if (f) { n.style.width = `${f.w}px`; n.style.height = `${f.h}px`; } });
	const auto = $('.ac.meio'), ap = $('.ap-moldura');
	mostra(auto, c.meio === 'auto' ? m : null);
	mostra(ap, c.meio === 'ap' ? m : null);
	if (m) for (const n of [auto, ap]) n.style.width = n.style.height = `${m.d}px`;
	mostra($('.d.ac'), L.auto);
	mostra($('.d.pot'), L.pot);
	poe($('.trava'), L.trava.x, L.trava.y);
	mostra($('.fps'), L.fps);
	ligaFps();
	const como = JSON.stringify([c.enf, L.fio, m]);
	if (como !== desenhado) { desenhado = como; $('.arte').innerHTML = c.enf === 'nada' ? '' : enfeite(L, c.enf === 'asas'); }
	const t = $('.trava');
	t.innerHTML = cadeado(c.trava);
	t.title = c.trava ? 'Travada: nada sai do lugar por engano. Clique para destravar; botão direito abre as opções.' : 'Destravada: arraste a barra e os ícones. Clique para travar; botão direito abre as opções.';
	teclas();
	relogioAp();
	poePresa();
	avisa();
}
// ---------------------------------------------------------------- peça presa (#1769)
let presa = null, sobra = { topo: 0, pe: 0 }, presaEm = '';
/**
 * Prende uma peça na barra: { no, css, poe(L, { embaixo, fechada }) → { topo, pe }, menu(x, y) }, ou null para soltar. `topo`/`pe`: até onde ela vai, em px da barra a
 * 100% (topo negativo = passa para cima). Com a barra na metade de cima da tela ela vai para baixo.
 */
export function prende(peca) {
	if (presa === peca) return;
	presa?.no.remove();
	presa = peca;
	presaEm = '';
	poePresa();
	avisa();
}
function poePresa() {
	if (!presa) { sobra = { topo: 0, pe: L.h }; return; }
	const box = $('#ShortCut');
	if (!box) return;
	if (presa.no.parentNode !== box) {
		box.append(presa.no);
		if (!raiz().querySelector('style[data-presa]')) { const st = document.createElement('style'); st.dataset.presa = ''; st.textContent = presa.css; raiz().append(st); }
	}
	const h = ShortCut._host, em = h?.isConnected ? h.getBoundingClientRect() : null, embaixo = !!em && em.height > 0 && (em.top + em.bottom) / 2 < innerHeight / 2, fechada = !c.rows;
	const como = JSON.stringify([L, embaixo, fechada]);
	if (como === presaEm) return;
	presaEm = como;
	sobra = presa.poe(L, { embaixo, fechada });
}
/** Tecla curta, para caber no espaço: Ctrl+Shift+F1 → C+S+F1. */
const curta = i => { const h = Hotkeys.get(`nat.${tecla(i)}`); return h ? Hotkeys.label(h.key()).replace('Ctrl+', 'C+').replace('Alt+', 'A+').replace('Shift+', 'S+') : ''; };
const teclaAuto = () => { const h = Hotkeys.get('bot.toggle'); return h ? Hotkeys.label(h.key()) : ''; };
let losangos = null;
function teclas() {
	if (!espaco.size) return;
	for (const [i, n] of espaco) { const k = curta(i); if (n.dataset.k !== k) n.dataset.k = k; }
	const k = c.tecla === 'off' ? '' : teclaAuto();
	if (losangos !== k) {
		losangos = k;
		$('.ac.meio').innerHTML = losangoAuto(k);
		const d = $('.d.ac');
		d.innerHTML = `${losangoPequeno('auto')}<span class="tx"></span>`;
		d.dataset.k = k;
		estado();
	}
}

// ---------------------------------------------------------------- FPS (#1798)
let conta = null, fpsNaTela = '';
/** Um quadro desenhado: só mexe na página uma vez por segundo, e quando o número mudou. */
function quadro(t) {
	const r = conta?.(t), n = r && $('.fps');
	if (!n) return;
	const teto = Math.round(FramePacer.targetRate(Renderer.frameLimit)) || r.agora, como = `${r.agora},${r.menor},${teto}`;
	if (como === fpsNaTela) return;
	fpsNaTela = como;
	n.firstChild.textContent = String(r.agora);
	n.dataset.e = r.agora >= teto * .7 ? '' : r.agora >= teto * .4 ? 'baixo' : 'ruim';
	n.title = `${r.agora} quadros por segundo, de ${teto}${r.menor === null ? '' : `\nMenor neste mapa: ${r.menor}`}`;
}
/** Conta só com a barra na página e o número à vista. `zera`: mapa novo, menor novo. */
function ligaFps(zera = false) {
	const on = c.fps && c.rows > 0 && !!ShortCut._host?.isConnected;
	if (!on) { Renderer.stop(quadro); conta = null; return; }
	if (conta && !zera) return;
	conta = medidor();
	fpsNaTela = '';
	$('.fps').firstChild.textContent = '–';
	Renderer.render(quadro);
}

// ---------------------------------------------------------------- Auto Caça (#1760)
const ESTADOS = [['off', 'OFF', 'desligado'], ['on', 'AUTO', 'ligado'], ['pausa', 'PAUSA', 'pausado: você assumiu o controle'], ['caido', 'CAÍDO', 'ligado, com o personagem caído']];
function estado() {
	if (!espaco.size) return;
	const [e, texto, dica] = ESTADOS[autoCaca.estado()] || ESTADOS[0], box = $('#ShortCut');
	for (const n of box.querySelectorAll('[data-ac]')) {
		n.dataset.e = e;
		const t = n.querySelector('.tx');
		if (t) t.textContent = texto;
		n.title = `Auto Caça ${dica}. Clique para ${e === 'off' ? 'ligar' : 'desligar'}; botão direito abre a janela.`;
	}
	box.dataset.auto = c.meio === 'auto' ? e : '';
}
autoCaca.onMuda(estado);
/** Abre o Auto Caça, na aba pedida. */
async function abreBot(aba) {
	const win = UIManager.getComponent('BotWindow');
	if (!win) return;
	if (!win.__active) await win.open();
	if (aba) win.getRoot()?.querySelector(`[data-tab="${aba}"]`)?.click();
}

// ---------------------------------------------------------------- AP do atalho em destaque
let relogio = 0;
function relogioAp() {
	clearInterval(relogio);
	relogio = 0;
	if (c.meio !== 'ap' || !ShortCut.__active) return;
	const n = $('.ap-moldura');
	if (!n.firstChild) n.innerHTML = losangoAp();
	let antes = -1;
	const le = () => {
		const { ap = -1, ap_max: max = -1 } = Session.Entity?.life || {}, v = ap > 0 && max > 0 ? Math.min(100, Math.round(ap / max * 100)) : 0;
		if (v === antes) return;
		antes = v;
		n.style.setProperty('--ap', v);
		n.classList.toggle('cheio', v >= 100);
	};
	le();
	relogio = setInterval(le, 500);
}

// ---------------------------------------------------------------- ícone e recarga (chamados pelo ShortCut.js, hotbar.py)
/** Ícone de 24 px sem borrar em nenhum tamanho: ampliado quatro vezes ponto a ponto, e o navegador só reduz. */
const nitidos = new Map();
function nitido(url, pronto) {
	const tem = nitidos.get(url);
	if (tem?.width) return pronto(tem);
	if (tem) return void tem.push(pronto);
	const espera = [pronto], img = new Image();
	nitidos.set(url, espera);
	img.onload = () => {
		const g = document.createElement('canvas'), k = Math.max(1, Math.floor(96 / Math.max(img.width, img.height)));
		g.width = img.width * k; g.height = img.height * k;
		const x = g.getContext('2d');
		x.imageSmoothingEnabled = false;
		x.drawImage(img, 0, 0, g.width, g.height);
		if (nitidos.size > 300) nitidos.clear();
		nitidos.set(url, g);
		for (const fn of espera) fn(g);
	};
	img.onerror = () => nitidos.delete(url);
	img.src = url;
}
// ---------------------------------------------------------------- item que acabou (#1792)
const EQUIPAVEL = new Set([ItemType.WEAPON, ItemType.ARMOR, ItemType.SHADOWGEAR]);
const vestidos = () => Equipment.getUI?.()?.getEquippedItems?.() || [];
/** Há como usar: na mochila, ou vestido (o equipamento vestido sai da mochila, mas não acabou). */
const tem = ID => { const it = Inventory.getItemById(ID); return it ? EQUIPAVEL.has(it.type) || it.count > 0 : vestidos().some(x => x.ITID === ID); };
/** Esmaece ou acende o ícone. Vestir tira da mochila antes de pôr no corpo: confere de novo logo depois. */
function acabou(icon, ID, denovo = true) {
	const falta = !tem(ID), n = icon.querySelector('.amount');
	icon.classList.toggle('falta', falta);
	if (falta) n.textContent = '0'; else if (n.textContent === '0') n.textContent = '';
	if (falta && denovo) setTimeout(() => { if (icon.isConnected) acabou(icon, ID, false); }, 60);
}
const poeAtalho = ShortCut.addElement;
ShortCut.addElement = function (index, isSkill, ID, count) {
	poeAtalho.call(this, index, isSkill, ID, count);
	if (isSkill || !ID || Inventory.getItemById(ID)?.count > 0 || !espaco.has(index)) return;
	// ao entrar, os atalhos podem chegar antes da mochila: espera um pouco para a barra não piscar esmaecida
	if (Inventory.getUI?.()?.list?.length) semItem(index, ID); else setTimeout(() => semItem(index, ID), 1500);
};
function semItem(index, ID) {
	const vale = () => { const s = ShortCut.getList()[index]; return s && !s.isSkill && s.ID === ID && !espaco.get(index).querySelector('.icon'); }, nome = vale() && DB.getItemInfo(ID)?.identifiedResourceName;
	if (!nome) return;
	Client.loadFile(`${DB.INTERFACE_PATH}item/${nome}.bmp`, url => {
		if (!vale()) return;   // o item chegou, ou o espaço mudou, enquanto a figura carregava
		const ui = espaco.get(index);
		ui.innerHTML = '<div draggable="true" class="icon"><div class="img"></div><div class="amount"></div></div>';
		ui.querySelector('.img').style.backgroundImage = `url(${url})`;   // o arrasto do jogo tira a figura daqui (#1799)
		ShortCut.onIcon(ui, url, false, ID);
	});
}
/** Tentou usar o que acabou: o ícone pisca e nada vai para o servidor. */
function semNada(index) {
	const icon = espaco.get(index)?.querySelector('.icon.falta');
	icon?.querySelector('.art')?.animate([{ opacity: .32 }, { opacity: .9 }, { opacity: .32 }], { duration: 320, easing: 'ease-out' });
	return !!icon;
}

ShortCut.onIcon = (ui, url, isSkill, ID) => {
	const icon = ui.querySelector('.icon');
	icon.classList.toggle('item', !isSkill);
	// a quantidade 1 não diz nada; o nível da skill fica
	if (!isSkill && ui.querySelector('.amount').textContent === '1') ui.querySelector('.amount').textContent = '';
	if (!isSkill) { icon.setAttribute('data-tip-item', ID); acabou(icon, ID); }
	nitido(url, g => {
		if (!icon.isConnected) return;
		const art = document.createElement('canvas');
		art.className = 'art';
		art.width = g.width; art.height = g.height;
		art.getContext('2d').drawImage(g, 0, 0);
		icon.prepend(art);
	});
};
const CONTA = 1000, PISCA = 1500;   // recarga curta (entre um golpe e outro) só escurece: número piscando em todos os espaços atrapalha
/** A cada quadro de uma recarga, e uma vez com `falta` 0 no fim. */
ShortCut.onCool = (ui, capa, falta, total) => {
	if (ui.hidden || total < CONTA) return;
	if (!falta) { if (total >= PISCA) { ui.classList.remove('pronto'); void ui.offsetWidth; ui.classList.add('pronto'); } return; }
	const t = falta < 3000 ? (falta / 1000).toFixed(1).replace('.', ',') : String(Math.ceil(falta / 1000));
	if (capa.dataset.t !== t) capa.dataset.t = t;
};
/** Soltar um atalho tira a cópia dele da mesma barra: também nas três colunas a mais. */
const tira = ShortCut.removeElement;
ShortCut.removeElement = function (isSkill, ID, row, amount, index) {
	if (index === undefined) return tira.call(this, isSkill, ID, row, amount);
	const list = this.getList();
	if (ID) for (const i of mesmaBarra(index)) if (list[i] && list[i].isSkill == isSkill && list[i].ID === ID && (!isSkill || list[i].count == amount)) this.removeAt(i);
};
/** Move um atalho (#1800). As outras cópias dele na barra de chegada saem, como sempre; o que estava no destino troca de lugar com ele. */
function move(de, para) {
	const list = ShortCut.getList(), a = { ...list[de] }, b = { ...list[para] };
	if (de === para || !a.ID) return;
	const outro = b.ID && !(b.ID === a.ID && !!b.isSkill === !!a.isSkill);
	ShortCut.removeElement(a.isSkill, a.ID, Math.floor(para / 9), a.isSkill ? a.count : null, para);
	if (list[de]?.ID) ShortCut.removeAt(de);
	for (const [i, x] of [[para, a], outro && [de, b]].filter(Boolean)) {
		espaco.get(i)?.removeAttribute('data-tip-skill');
		if (list[i]) list[i].Delay = 0;   // a recarga é do atalho, não do espaço
		ShortCut.addElement(i, x.isSkill, x.ID, x.count);
		ShortCut.onChange(i, x.isSkill, x.ID, x.count);
	}
	// o ícone entra na página depois desta chamada: a recarga em andamento volta em cima dele
	setTimeout(() => { for (const x of [a, b]) if (x.isSkill && x.Delay > Renderer.tick) ShortCut.setSkillDelay(x.ID, x.Delay - Renderer.tick); }, 60);
}
/** Espaço vazio não mostra a dica da skill que saiu. */
const vazio = ShortCut.removeAt, limpaTudo = ShortCut.clean;
ShortCut.removeAt = function (index) { espaco.get(index)?.removeAttribute('data-tip-skill'); vazio.call(this, index); };
ShortCut.clean = function () { for (const n of espaco.values()) n.removeAttribute('data-tip-skill'); limpaTudo.call(this); };
/** A segunda aba do servidor. */
ShortCut.setExtra = function (list) {
	const all = this.getList();
	for (let k = 0; k < TOTAL - EXTRA; k++) {
		const i = EXTRA + k, { isSkill, ID, count } = list[k] || {}, ui = espaco.get(i);
		all[i] = { isSkill, ID, count };
		if (ui) ui.innerHTML = '';
		if (!ID) continue;
		if (!isSkill) { this.addElement(i, isSkill, ID, count); continue; }
		const skill = this.getSkillById(ID);
		if (skill?.level) this.addElement(i, true, ID, Math.min(count || skill.level, skill.level));
	}
};

// ---------------------------------------------------------------- mouse
const fundo = () => [
	{ label: 'Configurar a barra e os buffs…', icon: '⚙', action: abre },
	{ label: 'Centralizar embaixo', icon: '⊥', submenu: [{ label: 'Nesta tela', action: () => centraliza() }, { label: 'Em todas as telas', action: () => centraliza(true) }] },
	{ label: 'Travada', stay: true, checked: c.trava, action: () => configura({ trava: !c.trava }) },
	{ label: 'Mostrar o FPS', stay: true, checked: c.fps, action: () => configura({ fps: !c.fps }) },
];
/** Põe a barra no centro da base, travada ou não: nesta tela ou em todas as lembradas. Devolve quantas outras telas mudaram. */
export function centraliza(todas = false) {
	const h = ShortCut._host, r = h.getBoundingClientRect(), W = Renderer.width, H = Renderer.height;
	h.style.left = `${Math.round((W - r.width) / 2)}px`;
	h.style.top = `${Math.round(H - r.height)}px`;
	WindowPlace.dragStop(ShortCut, true, W, H);
	const n = todas ? WindowPlace.shareAnchor('ShortCut', { h: 'C', dx: 0, v: 'B', dy: 0 }) : 0;
	avisa();
	return n;
}
export function abre() { UIManager.getComponent('HotBarConfig')?.open?.(); }
const teclaF12 = () => { const h = Hotkeys.get('nat.SkillBarSize'); return h ? Hotkeys.label(h.key()) : ''; };
const daBarra = () => {
	const k = teclaF12();
	return [{ label: 'Colunas', icon: '↔', stepper: { min: COLUNAS[0], max: COLUNAS[1], step: 1, get: () => c.cols, set: cols => configura({ cols }) } },
		{ label: 'Linhas', icon: '↕', stepper: { min: 1, max: LINHAS, step: 1, get: () => c.rows, set: rows => configura({ rows }) } }, ...WidgetSize.entries('ShortCut'), '-',
		{ label: 'Esconder a barra', icon: '✕', note: k ? `${k} mostra` : '', disabled: !k, hint: k ? '' : 'Grave antes uma tecla em Esc → Atalhos de teclado → Tamanho da barra de habilidades', action: () => configura({ rows: 0 }) }];
};
function menu(x, y) { PopupMenu.open(x, y, () => [{ title: 'Barra de atalhos' }, ...daBarra()]); }
/** O que está no espaço, com o submenu dele. */
function conteudo(i, ID, isSkill) {
	if (isSkill) {
		const nivel = ShortCut.getList()[i]?.count;
		return { label: SkillInfo[ID]?.SkillName || 'Habilidade', icon: '✦', note: nivel ? `Nv ${nivel}` : '', submenu: [
			{ label: 'Usar', icon: '✋', action: () => ShortCut.onShortCut({ cmd: `EXECUTE${i}` }) },
			{ label: 'Ver descrição', icon: '🔍', hint: 'Atalho: Shift+botão direito', action: () => { SkillDescription.append(); SkillDescription.setSkill(ID); } }] };
	}
	const it = Inventory.getItemById(ID), corpo = it ? null : vestidos().find(x => x.ITID === ID), nome = it || corpo ? DB.getItemName(it || corpo) : DB.getItemInfo(ID)?.identifiedDisplayName;
	return { label: nome || 'Item', item: it || corpo || ID, tip: false, note: it ? (EQUIPAVEL.has(it.type) ? '' : `×${milhar(it.count)}`) : corpo ? 'vestido' : 'acabou',
		submenu: () => globalThis.__itemMenu?.barra?.(it || corpo || ID, it ? 'mochila' : corpo ? 'vestido' : 'falta') || [] };
}
const milhar = n => String(n || 0).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
function menuEspaco(i, x, y) {
	const s = ShortCut.getList()[i], ID = s?.ID, isSkill = !!s?.isSkill, h = Hotkeys.get(`nat.${tecla(i)}`);
	HoverCard.hide();
	PopupMenu.open(x, y, () => [{ title: i === MEIO ? 'Atalho do losango' : h?.entry.label || 'Espaço da barra' },
		ID && conteudo(i, ID, isSkill),
		h && { label: 'Tecla', hotkey: h, detail: 'Letra ou número sozinho: só no modo batalha' },
		ID && { label: 'Remover da barra', icon: '✕', hint: 'Só esvazia o espaço; o item ou a skill continua com você', action: () => { const a = ShortCut.getList()[i]; if (a?.ID === ID && !!a.isSkill === isSkill) ShortCut.removeAt(i); } },
		'-', ...(ID ? [{ label: 'Barra de atalhos', icon: '▦', submenu: daBarra }] : daBarra())], y > innerHeight / 2 ? { bottom: y } : {});
}
WidgetSize.extras.ShortCut = fundo;
const LUGARES = [['cima', 'Na barra de atalhos'], ['solta', 'Solta'], ['lado', 'Na lateral direita']];
WidgetSize.extras[BUFFS] = () => [{ label: 'Lugar', icon: '⇲', submenu: () => LUGARES.map(([v, label]) => ({ label, stay: true, checked: c.b.lugar === v, action: () => configura(v === 'solta' ? { trava: false } : {}, { lugar: v }) })) }, ...fundo()];

const init = ShortCut.init;
ShortCut.init = function () {
	const box = $('#ShortCut');
	for (const n of box.querySelectorAll('.container')) espaco.set(Number(n.dataset.index), n);
	UiTheme.widget('ShortCut', this._host, 'escuro');   // fica sobre o jogo: nasce escura; o jogador troca no botão direito → Tema
	this._host.setAttribute('data-ui-touch', '');
	// antes dos ouvintes do jogo
	box.addEventListener('contextmenu', e => {
		const n = e.target.closest('.container');
		if (!n) return;
		const i = Number(n.dataset.index), s = this.getList()[i];
		if (e.shiftKey && s?.ID && (s.isSkill || Inventory.getItemById(s.ID))) return;   // Shift: direto no detalhe do jogo, como nas outras janelas
		e.preventDefault();
		e.stopImmediatePropagation();
		if (!this._cancelDrag) menuEspaco(i, e.clientX, e.clientY);
	}, true);
	box.addEventListener('dragstart', e => {
		if (!c.trava) return;
		e.preventDefault();
		e.stopImmediatePropagation();
		$('.trava').animate([{ transform: 'scale(1)' }, { transform: 'scale(1.5)' }, { transform: 'scale(1)' }], { duration: 420, easing: 'ease-out' });
	}, true);
	let origem = null;   // o espaço de onde saiu o arrasto de agora
	box.addEventListener('drop', e => {
		const n = e.target.closest('.container'), de = origem, s = this.getList()[de];
		origem = null;
		if (!n || de === null || !s?.ID) return;
		let d = null;
		try { d = JSON.parse(e.dataTransfer.getData('Text')); } catch { /* outra coisa: o jogo decide */ }
		if (d?.from !== 'ShortCut' || d.data?.ID !== s.ID || !!d.data.isSkill !== !!s.isSkill) return;
		e.preventDefault();
		e.stopImmediatePropagation();
		move(de, Number(n.dataset.index));
	}, true);
	box.addEventListener('dblclick', e => { if (c.clique) e.stopImmediatePropagation(); }, true);
	init.call(this);
	box.addEventListener('dragstart', e => { const n = e.target.closest('.icon')?.parentNode; origem = n ? Number(n.dataset.index) : null; });
	box.addEventListener('dragend', () => { origem = null; });
	ItemTooltip.delegate(box);
	box.addEventListener('click', e => {
		const b = e.target.closest('button');
		if (b) {
			b.blur();   // sem foco: Espaço e Enter continuam do jogo
			if (b.matches('.trava')) configura({ trava: !c.trava });
			else if (b.matches('[data-ac]')) autoCaca.alterna();
			else if (b.matches('.pot')) abreBot('sobrevivencia');
			return;
		}
		const slot = c.clique && e.target.closest('.icon')?.parentNode;
		if (slot) this.onShortCut({ cmd: `EXECUTE${slot.dataset.index}` });
	});
	box.addEventListener('contextmenu', e => {
		e.preventDefault();
		if (this._cancelDrag) return;
		if (presa && e.target.closest('.presa')) return presa.menu(e.clientX, e.clientY);
		if (e.target.closest('[data-ac], .pot')) abreBot(e.target.closest('.pot') ? 'sobrevivencia' : '');
		else menu(e.clientX, e.clientY);
	});
	addEventListener('ro-hotkey-changed', teclas);
	new MutationObserver(avisa).observe(this._host, { attributes: true, attributeFilter: ['style'] });
};
// Travada não sai do lugar; destravada, arrasta pelo fundo e pelos espaços vazios (o ícone arrasta o atalho).
ShortCut.canStartDrag = e => { const n = e.composedPath?.()[0]; return !c.trava && !n?.closest?.('button'); };
const append = ShortCut.onAppend, remove = ShortCut.onRemove, atalho = ShortCut.onShortCut, dicas = ShortCut.updateAllTooltips;
ShortCut.onAppend = function () {
	append.call(this);
	aplica();
	ligaFps(true);
	estado();
	setTimeout(() => autoCaca.pergunta(), 2500);   // com o mapa já assentado
	if (nova) { nova = false; mudaBuffs(); }
};
ShortCut.onRemove = function () {
	clearInterval(relogio);
	Renderer.stop(quadro);
	conta = null;
	this._host.style.height = `${c.rows * 34}px`;   // o jogo calcula as linhas por esta altura ao guardar
	remove.call(this);
};
ShortCut.onShortCut = function (key) {
	if (/^EXTEND/.test(key.cmd)) return configura({ rows: (c.rows + 1) % (LINHAS + 1) });   // F12: 0 a 4 linhas
	const n = /^EXECUTE(\d+)$/.exec(key.cmd);
	if (n && semNada(Number(n[1]))) return;
	return atalho.call(this, key);
};
ShortCut.updateAllTooltips = function () { dicas.call(this); teclas(); };

// ---------------------------------------------------------------- para a barra de buffs (#1761)
const ouvintes = new Set();
let avisando = false;
function avisa() {
	if (avisando) return;
	avisando = true;
	queueMicrotask(() => { avisando = false; poePresa(); for (const fn of ouvintes) fn(); });
}
/** Avisado quando a barra anda, muda de tamanho ou de configuração. */
export const onMuda = fn => { ouvintes.add(fn); };
let ultima = null;
/** Onde a barra está, em px da tela: { centro, esq, dir, topo, pe }. Fora da página, vale o último lugar. */
export function ancora() {
	const host = ShortCut._host;
	if (host?.isConnected) {
		const r = host.getBoundingClientRect(), k = ShortCut.scale;
		ultima = { centro: r.left + L.centro * k, esq: r.left + L.esq * k, dir: r.left + L.dir * k, topo: r.top + Math.min(0, sobra.topo) * k, pe: presa ? r.top + Math.max(L.h, sobra.pe) * k : r.bottom };
	}
	return ultima || { centro: innerWidth / 2, esq: innerWidth / 2 - 270, dir: innerWidth / 2 + 270, topo: innerHeight - 100, pe: innerHeight };
}

globalThis.__hotbar = { config, configura, ancora };
export default { prende, config, configura, padrao, copia, igual, poeIgual, onMuda, ancora, abre, centraliza };
