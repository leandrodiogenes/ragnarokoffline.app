import Configs from 'Core/Configs.js';
import PACKETVER from 'Network/PacketVerManager.js';
import Client from 'Core/Client.js';
import DB from 'DB/DBManager.js';
import Session from 'Engine/SessionStorage.js';
import Renderer from 'Renderer/Renderer.js';
import MapRenderer from 'Renderer/MapRenderer.js';
import Mouse from 'Controls/MouseEventHandler.js';
import Cursor from 'UI/CursorManager.js';
import UIManager from 'UI/UIManager.js';
import GUIComponent from 'UI/GUIComponent.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import Escape from 'UI/Components/Escape/Escape.js';
import MenuEsc, { P } from 'UI/Components/MenuEsc/MenuEsc.js';
import HudButtonDock from 'UI/Components/HudButtonDock/HudButtonDock.js';
import { ensureDeps } from 'UI/GUI/GUIDeps.js';
import 'UI/Components/JanelaHub/JanelaHub.js';
import ReciclagemWindow, { reciclagemIcon } from 'UI/Components/ReciclagemWindow/ReciclagemWindow.js';
import ClientData from 'Plugins/Ragnarok/ClientData.mjs';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';
import { installHotkeyCapture } from 'Plugins/Ragnarok/HotkeyControl.mjs';
import PopupMenu from 'UI/Components/PopupMenu/PopupMenu.js';

Hotkeys.install(); installHotkeyCapture();   // a ordem do ExtensionBridge

Configs.set?.('packetver', 20221005); PACKETVER.value = 20221005;
for (const k of ['enableBank', 'enableAchievements', 'enableCheckAttendance']) Configs.set?.(k, true);
Client.loadFile = (n, ok, nao) => { nao?.('sem arquivo'); return null; };
DB.getMapName = () => 'Prontera';
MapRenderer.currentMap = 'prontera.gat';
Session.Entity = { job: 4257, clevel: 275, joblevel: 60, position: [157, 193, 0], display: { name: 'Aventureiro' }, money: 1234567, life: {} };
const tela = () => { Renderer.width = Mouse.screen.width = innerWidth; Renderer.height = Mouse.screen.height = innerHeight; };
tela(); addEventListener('resize', tela);
const T = window.T = { UiTheme, MenuEsc, Escape, Hotkeys, PopupMenu, HudButtonDock, erros: [], abriu: [] };
addEventListener('error', e => T.erros.push(String(e.message)));
ensureDeps();

for (const n of ['Equipment', 'Inventory', 'TrocaPersonagem', 'WorldMap', 'PartyFriends', 'Guild', 'Emoticons', 'ChatRoomCreate', 'Navigation', 'Bank', 'Rodex', 'Achievement', 'CheckAttendance', 'Reputation', 'AdventureGuide', 'WinStats', 'SkillList', 'Quest']) (UIManager.components[n] ||= { name: n }).onShortCut = () => { T.abriu.push(n); };
const MODULOS = { 'Auto Caça': 'cross', Selos: 'seal', 'Mercado Central': 'scale', 'Oficina de afixos': 'gem', 'Caçadas': 'flag', Bounty: 'skull', 'Auto Sell': 'coin', 'Auto Store': 'inbox', 'Warehouse Manager · Kafra': 'box', 'Observatório': 'eye',
	'Oficina de Cartas': 'cards', Forja: 'hammer', 'Bestiário': 'paw', 'Legado de classes': 'crown', Arsenal: 'swords', 'Compêndio': 'book', 'Guia de Quests': 'compass', 'Álbum de Cartas': 'album', Bossnia: 'flame', 'Atlas de mapas': 'map', 'Campo de Treino': 'swords', 'Medidor de DPS': 'bolt',
	Alquimia: 'flask', Cozinha: 'pot', 'Armário de visuais': 'hanger', 'Banco de itens': 'search', Dungeons: 'castle', Viagem: 'go', 'Halloween Town': 'pumpkin', 'Guia da classe': 'book' };
Object.entries(MODULOS).forEach(([label, i], k) => {
	const n = `Mod${k}Icon`, c = new GUIComponent(n, ':host{width:48px;height:48px;visibility:hidden}');
	c.render = () => `<div id="${n}"><button class="ui-hudbtn" title="${label}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${P[i]}</svg></button>${label === 'Caçadas' ? '<small class="on">3</small>' : ''}${label === 'Auto Caça' || label === 'Auto Store' ? '<i class="on"></i>' : ''}</div>`;
	c.needFocus = false;
	UIManager.addComponent(c);
	HudButtonDock.register({ icon: c, label, rank: k + 1 });
	c.append();
});
// a Reciclagem é a de verdade: a luz do automático vem da resposta do servidor
T.auto = 1; ClientData.ready = () => 1;   // as travas chegaram: a automática já pode perguntar
Session.GID = 150000;
ReciclagemWindow.setTransport(async (_, linha) => 'ok|' + (/^auto (get|on)/.test(linha) ? (T.auto = /^auto on/.test(linha) ? Number(linha.split(' ')[2]) : T.auto, JSON.stringify({ on: T.auto, rules: [], log: [] })) : '{"items":[],"touched":[]}'));
HudButtonDock.register({ icon: reciclagemIcon, label: 'Central de Reciclagem', rank: 40 });
reciclagemIcon.append();
for (const id of ['HudButtonDock']) HudButtonDock.update?.({ mode: 'full' });
Escape.prepare(); Escape.append();
document.querySelectorAll('#AtalhosIcon, #MenuEscIcon').forEach(n => { n.style.visibility = 'hidden'; });

// ---------------------------------------------------------------- o que no jogo vem do servidor e do client: níveis, retrato e emblema
const raiz = Escape.getRoot(), mx = raiz.querySelector('.mx'), $ = s => mx.querySelector(s), ART = '../../../docs/hud-nova/arte/';
globalThis.__dadosBasicos = { dados: () => ({ base: 275, classe: 60, bexp: [250, 1000], jexp: [1, 1] }), milExp: ([v, m]) => (m > 1 && v < m ? Math.floor(v * 1000 / m) : null), aparencia: () => null };
$('.avatar').style.background = `center 22%/150% no-repeat url(${ART}retrato.png)`;
MenuEsc.onToggle(on => { if (on) { $('.avatar span').textContent = ''; $('.gema img').dataset.emblema = 'x'; $('.gema img').src = `${ART}classes/icon_4_5.png`; } else if (!T.quieto) setTimeout(() => MenuEsc.show(), 450); });   // na página o menu volta sozinho

// ---------------------------------------------------------------- opções da prévia
const o = T.o = { forma: 'quadro', tema: 'dark ouro', layout: 'central', dens: 'normal' };
const GRUPOS = [['forma', 'Ícones', [['quadro', 'Quadrados'], ['los', 'Losangos']]], ['tema', 'Tema', [['dark ouro', 'Obsidiana'], ['light ouro', 'Marfim'], ['dark padrao', 'Escuro'], ['light padrao', 'Claro']]],
	['layout', 'Layout', [['central', 'Central'], ['lateral', 'Gaveta']]], ['dens', 'Cartões', [['normal', 'Normal'], ['compact', 'Compacto']]]];
T.poe = (mais = {}) => {
	Object.assign(o, mais);
	document.body.classList.toggle('gaveta', o.layout === 'lateral');
	const [theme, skin] = o.tema.split(' '); UiTheme.set({ theme, skin });
	MenuEsc.prefs.layout = o.layout; MenuEsc.prefs.dens = o.dens; MenuEsc.prefs.forma = o.forma; MenuEsc.prefs.save?.();
	Escape._host.style.display = 'none'; setTimeout(() => { Escape._host.style.display = ''; }, 30);
	const b = document.getElementById('opcoes');
	b.innerHTML = GRUPOS.map(([k, nome, v]) => `<span>${nome ? `<i>${nome}</i>` : ''}${v.map(([x, l]) => `<button data-k="${k}" data-v="${x}" class="${o[k] === x ? 'on' : ''}">${l}</button>`).join('')}</span>`).join('');
};
document.getElementById('opcoes').addEventListener('click', e => { const b = e.target.closest('button'); if (b) T.poe({ [b.dataset.k]: b.dataset.v }); });
MenuEsc.prefs.pins = null; MenuEsc.prefs.used = [];
T.poe();
document.title = 'Menu Esc: prévia';

// ---------------------------------------------------------------- testes: await T.testa() → [] = tudo certo
T.testa = async () => {
	const ruins = []; let n = 0;
	const ck = (nome, ok) => { n++; if (!ok) ruins.push(nome); }, espera = (ms = 60) => new Promise(r => setTimeout(r, ms));
	const tecla = (code, mais = {}) => window.dispatchEvent(new KeyboardEvent('keydown', { code, key: mais.key || code.replace(/^Key|^Digit/, '').toLowerCase(), bubbles: true, cancelable: true, ...mais }));
	const tile = id => $(`.tile[data-id="${CSS.escape(id)}"]`), direito = id => tile(id).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, composed: true, clientX: 700, clientY: 400 }));
	const pop = () => document.getElementById('PopupMenuHost').shadowRoot, linha = () => pop().querySelector('.mi.hk');
	T.quieto = true; T.poe({ forma: 'quadro', layout: 'central', dens: 'normal' }); await espera(150);
	const tiles = [...mx.querySelectorAll('.tile')];
	ck('cada item uma vez', tiles.length > 55 && new Set(tiles.map(x => x.dataset.id)).size === tiles.length);
	ck('o próprio botão do menu fica fora', !tile('hud:MenuEscIcon'));
	for (const el of tiles) { direito(el.dataset.id); ck(`${el.dataset.id}: menu com a tecla`, PopupMenu.isOpen() && !!linha()); PopupMenu.close(); }
	// um registro por item
	const donos = Hotkeys.list().filter(h => h.id.startsWith('esc.')).map(h => h.id);
	ck('janela do jogo usa o atalho do jogo', !donos.includes('esc.nat:Inventory:TOGGLE') && Hotkeys.get('nat.Inventory'));
	ck('sem registro: ganha o dele', donos.includes('esc.gfx') && donos.includes('esc.look'));
	// gravar
	direito('hud:' + HudButtonDock.ordered().find(e => e.label === 'Forja').id); const id = tiles.find(x => x.textContent.includes('Forja')).dataset.id;
	const y0 = $('.body').scrollTop = 60;
	linha().querySelector('.hk-record').click(); ck('grava', /Aperte/.test(linha().textContent));
	tecla('KeyJ', { ctrlKey: true, shiftKey: true }); await espera();
	ck('a tecla aparece na linha', /Ctrl\+Shift\+J/.test(linha().textContent)); ck('o menu de contexto continua', PopupMenu.isOpen()); ck('e no cartão', tile(id).querySelector('kbd')?.textContent === 'C+S+J' && /Ctrl\+Shift\+J/.test(tile(id).title));
	ck('a rolagem fica', Math.abs($('.body').scrollTop - y0) < 1); ck('o Menu Esc continua aberto', MenuEsc.isOpen());
	// repetida
	PopupMenu.close(); direito('gfx'); linha().querySelector('.hk-record').click(); tecla('KeyJ', { ctrlKey: true, shiftKey: true }); await espera();
	ck('repetida: diz de quem é', /Forja/.test(linha().textContent) && !Hotkeys.get('esc.gfx').key());
	linha().querySelector('.hk-record').click(); await espera(); ck('2º clique troca', Hotkeys.get('esc.gfx').key()?.code === 'KeyJ' && !tile(id).querySelector('kbd'));
	tecla('Escape', { key: 'Escape' }); await espera(); ck('Esc fecha só o menu de contexto', !PopupMenu.isOpen() && MenuEsc.isOpen());
	// usar com o menu fechado
	Hotkeys.get('esc.nat:Rodex:TOGGLE').set({ code: 'KeyK', ctrl: true, alt: false, shift: true }); MenuEsc.hide(); await espera(); T.abriu.length = 0;
	const mapa = globalThis.__hotkeys; tecla('KeyK', { ctrlKey: true, shiftKey: true }); await espera(); ck('a tecla abre a janela', T.abriu.includes('Rodex')); ck('sem abrir o menu', !MenuEsc.isOpen());
	Hotkeys.get('esc.look').set({ code: 'KeyL', ctrl: true, alt: false, shift: true }); tecla('KeyL', { ctrlKey: true, shiftKey: true }); await espera(120); ck('Aparência abre dentro do menu', MenuEsc.isOpen() && /Aparência/.test($('.cfg-top')?.textContent || ''));
	ck('gravadas ficam guardadas', ['esc.gfx', 'esc.look', 'esc.nat:Rodex:TOGGLE'].every(x => Hotkeys.saved().includes(x)));
	for (const x of ['esc.gfx', 'esc.look', 'esc.nat:Rodex:TOGGLE']) Hotkeys.get(x).set(null);
	for (const [k, cod] of [['Forja', 'KeyJ'], ['Alquimia', 'Numpad7']]) Hotkeys.get('esc.' + tiles.find(x => x.textContent.includes(k)).dataset.id).set({ code: cod, ctrl: true, alt: true, shift: true });
	// a luz do automático da Reciclagem, no menu e no botão da HUD
	const luz = () => ({ menu: tile('hud:ReciclagemIcon').classList.contains('has-note'), hud: !!reciclagemIcon.getRoot().querySelector('#ReciclagemIcon > i.on'), dica: reciclagemIcon.getRoot().querySelector('button').title });
	T.poe({}); await espera(150);
	for (let k = 0; k < 40 && !luz().hud; k++) await espera(250);
	ck('a resposta do servidor acende sozinha', luz().hud && !document.getElementById('ReciclagemWindow')?.isConnected);
	for (const [on, texto] of [[true, 'ligado'], [false, 'desligado'], [null, 'Central de Reciclagem']]) { reciclagemIcon.update(on); T.poe({}); await espera(120); const l = luz(); ck(`Reciclagem ${texto}: menu e HUD`, l.menu === !!on && l.hud === !!on && l.dica.includes(texto)); }
	// usados há pouco: os mesmos espaços da grade, numa fileira só
	MenuEsc.prefs.used = ['gfx', 'hud:ReciclagemIcon', 'nat:Inventory:TOGGLE', 'look', 'nat:Rodex:TOGGLE', 'snd'].filter(id => tile(id)); const nu = MenuEsc.prefs.used.length;
	for (const layout of ['central', 'lateral']) for (const dens of ['normal', 'compact']) { T.poe({ layout, dens, forma: 'los' }); await espera(120); const r = [...mx.querySelectorAll('.recent .tile')].map(e => e.getBoundingClientRect()); ck(`${layout}/${dens}: usados numa fileira`, nu > 4 && r.length === nu && r.every(q => q.top === r[0].top)); ck(`${layout}/${dens}: igual aos da grade`, mx.querySelector('.recent .ic').offsetWidth === mx.querySelector('.group:not(:first-child) .tile .ic').offsetWidth); }
	// caber: nada vaza dos lados e nenhum nome por cima do de baixo
	for (const forma of ['quadro', 'los']) for (const layout of ['central', 'lateral']) for (const dens of ['normal', 'compact']) {
		T.poe({ forma, layout, dens }); await espera(120);
		const nome = `${forma}/${layout}/${dens}`, m = $('.menu').getBoundingClientRect();
		ck(`${nome}: cabe`, [...mx.querySelectorAll('.pin, .tab, .foot .btn, .hbtn, .avatar')].every(e => { const r = e.getBoundingClientRect(); return r.left >= m.left - 1 && r.right <= m.right + 1; }) && $('.body').scrollWidth <= $('.body').clientWidth + 1);
		ck(`${nome}: nome dentro do cartão`, [...mx.querySelectorAll('.tile')].every(e => e.querySelector('.l').getBoundingClientRect().bottom <= e.getBoundingClientRect().bottom + 1));
		ck(`${nome}: tecla comprida não estoura`, [...mx.querySelectorAll('.tile kbd')].every(e => { const r = e.getBoundingClientRect(), c = e.parentElement.getBoundingClientRect(); return r.right <= c.right && r.height < 18; }));
		// a marca de ligado (a pontinha acesa) longe do número, da tecla, da estrela e da contagem
		for (const el of mx.querySelectorAll('.has-note')) { const s = el.querySelector('.pi, .ic'), b = s.getBoundingClientRect(), c = getComputedStyle(s, '::after'), d = { right: b.right - parseFloat(c.right), top: b.top + parseFloat(c.top) }; d.left = d.right - 7; d.bottom = d.top + 7; for (const x of el.querySelectorAll('.k, kbd, .star, .badge')) { const q = x.getBoundingClientRect(); if (q.width) ck(`${nome}: marca longe de ${x.className || 'kbd'} em ${el.title}`, !(d.left < q.right && q.left < d.right && d.top < q.bottom && q.top < d.bottom)); } }
		if (layout === 'central') { const g = $('.gema svg .cx').getBoundingClientRect(); ck(`${nome}: losango sem encostar nos fixados`, [...mx.querySelectorAll('.pin')].every(e => { const r = (e.querySelector('.pi') || e).getBoundingClientRect(); return r.right <= g.left || r.left >= g.right; })); ck(`${nome}: losango clicável`, raiz.elementFromPoint(g.left + g.width / 2, g.top + g.height / 2)?.closest('.gema')); }
	}
	// a mão do jogo em tudo o que se clica, e a seta de volta fora e ao fechar
	const mao = Cursor.ACTION.CLICK, sobre = (e, de) => { e.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, composed: true })); const v = Cursor.getActualType(); e.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, composed: true, relatedTarget: de || null })); return v; };
	for (const s of ['.gema', '.tile', '.tile .l', '.pin[data-id] .pi', '.tab', '.hbtn', '.foot .btn', '.gema svg .cx']) ck(`mão em ${s}`, sobre($(s)) === mao && Cursor.getActualType() !== mao);
	for (const s of ['.pin.empty', '.body', '.head']) ck(`seta em ${s}`, sobre($(s)) !== mao);
	$('.gema').dispatchEvent(new MouseEvent('mouseover', { bubbles: true, composed: true }));
	$('.gema').click(); await espera(); ck('fechou: a seta volta', Cursor.getActualType() !== mao); ck('o losango volta ao jogo', !MenuEsc.isOpen());
	T.quieto = false; T.poe({ forma: 'quadro', layout: 'central', dens: 'normal' });
	return { n, ruins, erros: T.erros };
};
