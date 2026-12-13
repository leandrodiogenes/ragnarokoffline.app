/**
 * Menu Esc novo (épico 31: #427 janela, #428 layout e tema).
 *
 * Desenha o menu dentro do próprio componente `Escape`, que continua sendo o mesmo para o EscapeRouter, para o botão Opção da HUD
 * e para o MapEngine: abrir e fechar é o `display` do host, como antes. A janela antiga (`#Escape`) fica escondida e os botões dela
 * viram cartões; um clique no cartão clica no botão antigo. Assim todo botão que outro script acrescentar ao Esc (Notificações,
 * Tooltips, plugins do MenuHooks...) aparece aqui sozinho, na aba Configurações.
 *
 * Cartões: janelas nativas pelos atalhos do jogo (mostra a tecla real), módulos do HudButtonDock (contador `small.on` e luz `i.on`
 * do ícone da HUD) e os botões do Esc antigo. Fixados (até 10, teclas 1–0), abas, busca, usados há pouco, botão direito, arrastar.
 * Preferências no localStorage (`Preferences` 'MenuEsc'): tema, layout, lado, densidade, escurecer, fixados, recentes.
 *
 * Instalado por scripts/mochila/menu_esc.py (último do apply.py). Prévia aprovada: ro-source/docs/menu-esc/prototipo.html.
 */
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import Session from 'Engine/SessionStorage.js';
import MapRenderer from 'Renderer/MapRenderer.js';
import DB from 'DB/DBManager.js';
import MonsterTable from 'DB/Monsters/MonsterTable.js';
import BattleMode from 'Controls/BattleMode.js';
import HudButtonDock from 'UI/Components/HudButtonDock/HudButtonDock.js';
import TouchScroll from 'UI/TouchScroll.js';
import { hotkeyLabel, hotkeyTyping, isRecordingHotkey, matchesHotkey, mountHotkeyControl, normalizeHotkey } from 'Plugins/Ragnarok/HotkeyControl.mjs';

// ---------------------------------------------------------------- ícones (traço simples, 24x24)
export const P = {
	user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-7 8-7s8 3 8 7"/>',
	shield: '<path d="M12 3 5 6v6c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6z"/>',
	bag: '<path d="M6 8h12l-1 13H7z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
	spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18"/>',
	scroll: '<path d="M7 4h11v13a3 3 0 0 1-3 3H6a2 2 0 0 1-2-2v-1h11"/><path d="M7 4a2 2 0 0 0-2 2v11"/><path d="M10 9h5M10 13h5"/>',
	compass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
	crown: '<path d="M3 8l4 4 5-7 5 7 4-4-2 11H5z"/>',
	book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5"/><path d="M9 7h6"/>',
	bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
	box: '<path d="M3 7l9-4 9 4v10l-9 4-9-4z"/><path d="M3 7l9 4 9-4M12 11v10"/>',
	scale: '<path d="M12 3v18M7 21h10"/><path d="M5 7h14"/><path d="m5 7-3 6a3 3 0 0 0 6 0zM19 7l-3 6a3 3 0 0 0 6 0z"/>',
	coin: '<circle cx="12" cy="12" r="8"/><path d="M14.5 9.5c-.5-1-1.5-1.5-2.5-1.5-1.5 0-2.5.8-2.5 2s1 1.7 2.5 2 2.5.8 2.5 2-1 2-2.5 2c-1 0-2-.5-2.5-1.5M12 6.5v1.5M12 16v1.5"/>',
	inbox: '<path d="M3 13h5l1 3h6l1-3h5"/><path d="M5 5h14l2 8v6H3v-6z"/><path d="M12 3v7m-3-3 3 3 3-3"/>',
	seal: '<circle cx="12" cy="9" r="6"/><path d="m9 14-2 7 5-3 5 3-2-7"/>',
	gift: '<rect x="3" y="8" width="18" height="5" rx="1"/><path d="M5 13v8h14v-8M12 8v13"/><path d="M12 8c-2-4-6-4-6-1.5S10 8 12 8zM12 8c2-4 6-4 6-1.5S14 8 12 8z"/>',
	recycle: '<path d="M7 19H4l3.5-6M17 19h3l-3.5-6M9 6l3-3 3 3"/><path d="M8 19h8M5.5 13 9 7M18.5 13 15 7"/>',
	gem: '<path d="M6 3h12l4 6-10 12L2 9z"/><path d="M2 9h20M9 3 7.5 9 12 21l4.5-12L15 3"/>',
	cards: '<rect x="3" y="6" width="12" height="15" rx="2"/><path d="M8 3h11a2 2 0 0 1 2 2v13"/>',
	hammer: '<path d="M14 4l6 6-3 3-6-6z"/><path d="M11 7 3 15l3 3 8-8"/>',
	swords: '<path d="M4 4l9 9M4 4v4M4 4h4M20 4l-9 9M20 4v4M20 4h-4"/><path d="M8 16l-3 3M16 16l3 3M7 13l4 4M17 13l-4 4"/>',
	album: '<rect x="4" y="3" width="16" height="18" rx="2"/><rect x="7" y="6" width="4" height="5"/><rect x="13" y="6" width="4" height="5"/><rect x="7" y="13" width="4" height="5"/><rect x="13" y="13" width="4" height="5"/>',
	cross: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',
	flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
	skull: '<path d="M12 3a7 7 0 0 0-7 7v4l2 2v3h10v-3l2-2v-4a7 7 0 0 0-7-7z"/><circle cx="9.5" cy="11" r="1.4"/><circle cx="14.5" cy="11" r="1.4"/>',
	paw: '<circle cx="7" cy="10" r="2"/><circle cx="17" cy="10" r="2"/><circle cx="10" cy="6" r="2"/><circle cx="14" cy="6" r="2"/><path d="M8 17c0-3 2-5 4-5s4 2 4 5c0 2-2 3-4 2-2 1-4 0-4-2z"/>',
	flame: '<path d="M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-3 2-4 2-7 2 1 3 3 3 5 1-2 1-6 1-9z"/>',
	eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
	map: '<path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z"/><path d="M9 3v15M15 6v15"/>',
	globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
	dice: '<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9" cy="9" r="1.2"/><circle cx="15" cy="15" r="1.2"/><circle cx="15" cy="9" r="1.2"/><circle cx="9" cy="15" r="1.2"/>',
	users: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20c0-3.5 3-6 7-6s7 2.5 7 6"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14c2.5.5 4 2.5 4 6"/>',
	banner: '<path d="M6 3h12v17l-6-4-6 4z"/><path d="M9 8h6"/>',
	heart: '<path d="M12 20s-8-5-8-11a4.5 4.5 0 0 1 8-2.5A4.5 4.5 0 0 1 20 9c0 6-8 11-8 11z"/>',
	chat: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12h5"/>',
	smile: '<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5c1 1.3 2.2 2 3.5 2s2.5-.7 3.5-2"/><path d="M9 10h.01M15 10h.01"/>',
	monitor: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
	sound: '<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>',
	keyboard: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
	layout: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
	info: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21l4-4 4 4"/><path d="M12 8v.01M12 11v3"/>',
	cloud: '<path d="M7 18a4 4 0 0 1-.5-8A6 6 0 0 1 18 9a4.5 4.5 0 0 1-.5 9z"/><path d="M12 11v5m-2.5-2.5L12 16l2.5-2.5"/>',
	tag: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.5"/>',
	bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
	gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/>',
	star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
	open: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v6H4V6h6"/>',
	first: '<path d="M12 19V5M5 12l7-7 7 7"/>',
	all: '<path d="M4 6h16M4 12h16M4 18h16"/>',
	go: '<path d="M5 12h14M13 6l6 6-6 6"/>',
	left: '<path d="M15 6l-6 6 6 6"/>',
	revive: '<path d="M12 21V9"/><path d="m7 13 5-5 5 5"/><path d="M5 4h14"/>',
	hourglass: '<path d="M6 3h12M6 21h12M7 3c0 5 10 5 10 9s-10 4-10 9M17 3c0 5-10 5-10 9s10 4 10 9"/>',
	shieldok: '<path d="M12 3 5 6v6c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6z"/><path d="m9 12 2 2 4-4"/>',
	down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
	power: '<path d="M12 3v8"/><path d="M6.3 7.3a8 8 0 1 0 11.4 0"/>',
	swap: '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3 3-5 6-5s6 2 6 5"/><path d="m17 8 3 3-3 3M20 11h-6"/>',
	x: '<path d="M6 6l12 12M18 6 6 18"/>',
	search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
};
export const svg = (n, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ${extra}>${P[n] || P.layout}</svg>`;
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// ---------------------------------------------------------------- catálogo
const CATS = [
	{ id: 'all', label: 'Tudo', icon: 'all' },
	{ id: 'char', label: 'Personagem', icon: 'user' },
	{ id: 'item', label: 'Itens', icon: 'bag' },
	{ id: 'hunt', label: 'Caça e mundo', icon: 'cross' },
	{ id: 'social', label: 'Social', icon: 'users' },
	{ id: 'cfg', label: 'Configurações', icon: 'layout' },
];
const CAT = Object.fromEntries(CATS.map(c => [c.id, c]));

// Janelas nativas: abrem pelo mesmo caminho do atalho de teclado (onShortCut), e a tecla mostrada é a gravada no jogo.
const NATIVE = [
	['WinStats', 'TOGGLE', 'char', 'Atributos', 'user', 'status stats'],
	['Equipment', 'TOGGLE', 'char', 'Equipamento', 'shield', 'equip'],
	['Inventory', 'TOGGLE', 'char', 'Mochila', 'bag', 'inventario inventory itens'],
	['SkillList', 'TOGGLE', 'char', 'Habilidades', 'spark', 'skills habilidade'],
	['Quest', 'TOGGLE', 'char', 'Quests', 'scroll', 'missoes'],
	['TrocaPersonagem', 'TOGGLE', 'char', 'Personagens', 'swap', 'trocar personagem char conta alt troca'],
	['WorldMap', 'TOGGLE', 'hunt', 'Mapa-múndi', 'globe', 'world map mundo'],
	['PartyFriends', 'PARTY', 'social', 'Grupo', 'users', 'party'],
	['PartyFriends', 'FRIEND', 'social', 'Amigos', 'heart', 'friends'],
	['Guild', 'TOGGLE', 'social', 'Clã', 'banner', 'guild cla'],
	['Emoticons', 'TOGGLE', 'social', 'Emotes', 'smile', 'emocoes emote'],
	['ChatRoomCreate', 'TOGGLE', 'social', 'Sala de chat', 'chat', 'chat room sala'],
];

// Módulos do HudButtonDock, pelo rótulo: categoria, ícone e palavras de busca. Módulo novo sem linha aqui cai em Itens com o
// ícone da própria HUD.
const MODULES = {
	'Auto Caça': ['hunt', 'cross', 'bot'],
	'Selos': ['item', 'seal', 'indestrutivel selo'],
	'Mercado Central': ['item', 'scale', 'leilao vender comprar'],
	'Oficina de afixos': ['item', 'gem', 'afixo'],
	'Caçadas': ['hunt', 'flag', 'mvp chefes'],
	'Bounty': ['hunt', 'skull', 'recompensa'],
	'Auto Sell': ['item', 'coin', 'vender venda'],
	'Auto Store': ['item', 'inbox', 'guardar'],
	'Warehouse Manager · Kafra': ['item', 'box', 'kafra storage armazem'],
	'Observatório': ['hunt', 'eye', ''],
	'Central de Reciclagem': ['item', 'recycle', 'reciclar'],
	'Oficina de Cartas': ['item', 'cards', 'carta'],
	'Forja': ['item', 'hammer', 'refino'],
	'Bestiário': ['hunt', 'paw', 'monstros'],
	'Legado de classes': ['char', 'crown', 'legado'],
	'Arsenal': ['item', 'swords', ''],
	'Compêndio': ['char', 'book', ''],
	'Guia de Quests': ['char', 'compass', 'episodios'],
	'Álbum de Cartas': ['item', 'album', 'cartas'],
	'Bossnia': ['hunt', 'flame', 'chefes'],
	'Atlas de mapas': ['hunt', 'map', 'teleporte mapa'],
};

// Botões do Esc antigo, pela classe. Classe sem linha aqui vira cartão em Configurações com o texto do botão.
const LEGACY = {
	graphics: ['gfx', 'Gráficos', 'monitor', 'video resolucao fps'],
	sound: ['snd', 'Som', 'sound', 'musica volume'],
	hotkey: ['keys', 'Teclas de atalho', 'keyboard', 'hotkey'],
	'hud-layout': ['hud', 'Atalhos da HUD', 'layout', 'icones'],
	'caixa-cfg': ['cxpre', 'Preço da Caixa', 'tag', 'caixa de itens'],
	'config-salvas': ['saves', 'Configurações salvas', 'cloud', 'backup copias'],
	'tooltips-cfg': ['tips', 'Tooltips', 'info', 'dicas'],
	'carta-cfg': ['notif', 'Notificações', 'bell', 'avisos loot carta celebracao som'],
};
const NOT_TILES = new Set(['node', 'resurection', 'savepoint', 'charselect', 'exit', 'cancel']);
const DEF_PIN_LABELS = ['Auto Caça', 'Mercado Central', 'Warehouse Manager · Kafra', 'Caçadas', 'Atlas de mapas', 'Mochila'];

// ---------------------------------------------------------------- preferências
const prefs = Preferences.get('MenuEsc', {
	theme: 'dark', layout: 'central', side: 'dir', dens: 'normal', dim: 'dim', recent: true, search: true,
	tab: 'all', pins: null, used: [], hotkey: null
}, 1.0);
const save = () => prefs.save();

// ---------------------------------------------------------------- estado
let Esc = null;          // o componente Escape
let mx = null;           // raiz do menu (dentro do shadow root do Escape)
let $ = () => null;
let ITEMS = [], BY = {};
let view = 'grid';       // grid | cfg
let sel = 0;             // resultado escolhido na busca
let visible = false;
let hkControl = null;     // Gravar/Limpar do atalho secundário (#431), remontado a cada desenho da configuração
const listeners = [];    // avisados ao abrir/fechar (tela de morte)

function shown(c) {
	return Boolean(c?.__active && c._host?.isConnected && c._host.style.display !== 'none');
}
function comp(name) {
	try { return UIManager.getComponent(name); } catch { return null; }
}
function keyLabel(component, cmd) {
	try {
		const s = BattleMode.shortcutToKeyString(component, cmd);
		if (!s || s === 'None') return '';
		return s.split(' + ').map(p => (p.length > 1 && /^[A-Z]+$/.test(p) ? p[0] + p.slice(1).toLowerCase() : p)).join('+');
	} catch { return ''; }
}

// Monta a lista a cada abertura: módulo novo, contador do ícone e botão novo no Esc entram sem reiniciar.
function collect() {
	const list = [];
	for (const [name, cmd, c, l, i, kw] of NATIVE) {
		const component = comp(name);
		if (!component) continue;
		list.push({ id: `nat:${name}:${cmd}`, c, l, i, kw, k: keyLabel(name, cmd), run() {
			if (cmd === 'TOGGLE' && shown(component)) return component.focus?.();
			if (typeof component.onShortCut === 'function') component.onShortCut({ cmd });
			else component.toggle?.();
		} });
	}
	let entries = [];
	try { entries = HudButtonDock.ordered(); } catch { /* sem dock */ }
	for (const e of entries) {
		const [c, i, kw] = MODULES[e.label] || ['item', null, ''];
		const iroot = e.icon?.getRoot?.();
		const small = iroot?.querySelector('small.on');
		const badge = small ? small.textContent.trim() : '';
		const note = iroot?.querySelector('i.on') ? 'Ligado' : '';
		const art = i ? '' : (iroot?.querySelector('button')?.innerHTML || '');
		list.push({ id: `hud:${e.id}`, c, l: e.label, i, art, kw, badge, note, run() {
			const base = String(e.id).replace(/Icon$/, '');
			const win = [base, `${base}Window`].map(comp).find(shown);
			if (win) return win.focus?.();
			iroot?.querySelector('button')?.click();
		} });
	}
	const eroot = Esc.getRoot();
	eroot.querySelectorAll('#Escape .container button').forEach(btn => {
		const cls = [...btn.classList].find(x => x !== 'hooked') || '';
		if (NOT_TILES.has(cls)) return;
		const known = LEGACY[cls];
		const label = known ? known[1] : (btn.title || btn.textContent || '').trim();
		if (!label) return;
		const id = known ? known[0] : (btn.classList.contains('hooked') ? `hook:${label}` : `esc:${cls}`);
		list.push({ id, c: 'cfg', l: label, i: known ? known[2] : 'gear', kw: known ? known[3] : '', run() { btn.click(); } });
	});
	list.push({ id: 'escm', c: 'cfg', l: 'Menu Esc', i: 'gear', kw: 'layout fixados gaveta painel tema claro escuro', self: true });
	ITEMS = list;
	BY = Object.fromEntries(list.map(x => [x.id, x]));
	if (!Array.isArray(prefs.pins)) {
		prefs.pins = DEF_PIN_LABELS.map(l => list.find(x => x.l === l)?.id).filter(Boolean);
		save();
	}
}
const pins = () => prefs.pins.filter(id => BY[id]).slice(0, 10);

// ---------------------------------------------------------------- desenho
function icon(it) {
	return it.i ? svg(it.i) : `<span class="art">${it.art || svg('layout')}</span>`;
}
function tileHtml(it) {
	const pinned = prefs.pins.includes(it.id);
	return `<button class="tile c-${it.c}${pinned ? ' pinned' : ''}${it.note ? ' has-note' : ''}" data-id="${esc(it.id)}" draggable="true" title="${esc(it.l)}">
		<span class="star" data-star="${esc(it.id)}" title="${pinned ? 'Desafixar' : 'Fixar no topo'}">${svg('star', pinned ? 'fill="currentColor"' : '')}</span>
		${it.k ? `<kbd>${esc(it.k)}</kbd>` : ''}
		<span class="ic">${icon(it)}</span><span class="l">${esc(it.l)}</span>
		${it.badge ? `<span class="badge">${esc(it.badge)}</span>` : ''}
		${it.note ? `<span class="note">● ${esc(it.note)}</span>` : ''}
	</button>`;
}
function renderPins() {
	const list = pins();
	let h = '';
	for (let n = 0; n < 10; n++) {
		const it = BY[list[n]];
		const key = n === 9 ? '0' : String(n + 1);
		if (it) {
			h += `<div class="pin${it.note ? ' has-note' : ''}" data-pin="${n}" data-id="${esc(it.id)}" draggable="true" title="${esc(it.l)} (tecla ${key} com o menu aberto${it.k ? `; ${esc(it.k)} no jogo` : ''})">
				<span class="k">${key}</span>${it.k ? `<kbd>${esc(it.k)}</kbd>` : ''}
				<span class="pi">${icon(it)}${it.badge ? `<span class="badge">${esc(it.badge)}</span>` : ''}</span><span class="l">${esc(it.l)}</span>
				${it.note ? `<span class="note">● ${esc(it.note)}</span>` : ''}</div>`;
		} else {
			h += `<div class="pin empty" data-pin="${n}"><span class="k">${key}</span><span class="l">vazio</span></div>`;
		}
	}
	$('.pinrow').innerHTML = h;
	$('.pin-n').textContent = `${list.length} de 10`;
}
function renderTabs() {
	$('.tabs').innerHTML = CATS.map(c => {
		const n = c.id === 'all' ? ITEMS.length : ITEMS.filter(x => x.c === c.id).length;
		return `<button class="tab${prefs.tab === c.id ? ' on' : ''}" data-tab="${c.id}">${svg(c.icon)}${c.label}<span class="c">${n}</span></button>`;
	}).join('');
}
function renderBody() {
	const q = $('.q'), term = q.value.trim(), body = $('.body');
	mx.classList.toggle('searching', !!term);
	mx.classList.toggle('incfg', view === 'cfg' && !term);
	$('.b-cfg').classList.toggle('on', view === 'cfg');
	if (term) return renderSearch(term);
	if (view === 'cfg') return renderCfg();
	let h = '';
	if (prefs.tab === 'all' || !CAT[prefs.tab]) {
		const rec = (prefs.used || []).map(id => BY[id]).filter(Boolean);
		if (prefs.recent && rec.length) {
			h += `<div class="sec">Usados há pouco</div><div class="recent">${rec.map(it =>
				`<button class="chip c-${it.c}" data-open="${esc(it.id)}">${icon(it)}${esc(it.l)}</button>`).join('')}</div>`;
		}
		for (const c of CATS.slice(1)) {
			const items = ITEMS.filter(x => x.c === c.id);
			if (items.length) h += `<div class="group"><div class="sec">${c.label}</div><div class="grid">${items.map(tileHtml).join('')}</div></div>`;
		}
	} else {
		h = `<div class="grid">${ITEMS.filter(x => x.c === prefs.tab).map(tileHtml).join('')}</div>`;
	}
	body.innerHTML = h;
}
const norm = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
function hl(text, term) {
	const i = norm(text).indexOf(norm(term));
	return i < 0 ? esc(text) : esc(text.slice(0, i)) + '<mark>' + esc(text.slice(i, i + term.length)) + '</mark>' + esc(text.slice(i + term.length));
}
const SYS_ACTIONS = [
	{ sys: 'char', l: 'Trocar personagem', s: 'Sistema', i: 'swap', kw: 'char select personagem trocar' },
	{ sys: 'exit', l: 'Sair do jogo', s: 'Sistema', i: 'power', kw: 'sair exit fechar logout' },
];
function renderSearch(term) {
	const t = norm(term), body = $('.body');
	const win = ITEMS.filter(x => norm(`${x.l} ${x.kw || ''} ${CAT[x.c].label}`).includes(t))
		.sort((a, b) => (norm(a.l).startsWith(t) ? 0 : 1) - (norm(b.l).startsWith(t) ? 0 : 1));
	const act = SYS_ACTIONS.filter(x => norm(`${x.l} ${x.kw}`).includes(t));
	if (!win.length && !act.length) {
		body.innerHTML = `<div class="empty-s">Nada encontrado para “${esc(term)}”.</div>`;
		return;
	}
	let h = '', idx = 0;
	if (win.length) {
		h += '<div class="sec">Janelas e ajustes</div>' + win.map(it =>
			`<button class="res c-${it.c}${idx++ === sel ? ' sel' : ''}" data-open="${esc(it.id)}"><span class="ic">${icon(it)}</span>
			<span class="t"><b>${hl(it.l, term)}</b><small>${CAT[it.c].label}${prefs.pins.includes(it.id) ? ' · fixado' : ''}</small></span>${it.k ? `<kbd>${esc(it.k)}</kbd>` : ''}<span class="go">Abrir ↵</span></button>`).join('');
	}
	if (act.length) {
		h += '<div class="sec" style="margin-top:14px">Sistema</div>' + act.map(a =>
			`<button class="res act${idx++ === sel ? ' sel' : ''}" data-sysres="${a.sys}"><span class="ic">${svg(a.i)}</span>
			<span class="t"><b>${hl(a.l, term)}</b><small>${a.sys === 'char' && comp('TrocaPersonagem') ? 'Abre a janela Personagens' : 'Pede confirmação no rodapé'}</small></span><span class="go">↵</span></button>`).join('');
	}
	body.innerHTML = h;
}

// Configuração do próprio menu (#428). O mesmo desenho serve de base para as telas de configuração do jogo (#421).
function renderCfg() {
	const seg = (key, opts) => `<span class="seg2">${opts.map(([v, l]) => `<button data-set="${key}" data-v="${v}" class="${prefs[key] === v ? 'on' : ''}">${l}</button>`).join('')}</span>`;
	const sw = key => `<button class="sw${prefs[key] ? ' on' : ''}" data-sw="${key}" aria-label="${key}"></button>`;
	const side = prefs.side === 'esq';
	$('.body').innerHTML = `
	<div class="cfg-top"><button class="back" data-back>${svg('left')}Voltar</button><div><h2>Menu Esc</h2><div class="sub">Fica salvo neste computador e muda na hora.</div></div></div>
	<div class="card"><h3>Tema</h3>
		<div class="theme-pick">
			<button class="th dark${prefs.theme === 'dark' ? ' on' : ''}" data-set="theme" data-v="dark">
				<div class="sw8"><div class="tb"></div><div class="ct"><i></i><i></i><i></i><i></i><i></i><i></i></div></div><b>Escuro</b><small>Vidro escuro sobre o jogo.</small></button>
			<button class="th light${prefs.theme === 'light' ? ' on' : ''}" data-set="theme" data-v="light">
				<div class="sw8"><div class="tb"></div><div class="ct"><i></i><i></i><i></i><i></i><i></i><i></i></div></div><b>Claro</b><small>As cores da janela da Mochila.</small></button>
		</div>
	</div>
	<div class="card"><h3>Layout</h3>
		<div class="lay-pick">
			<button class="lay${prefs.layout === 'central' ? ' on' : ''}" data-set="layout" data-v="central">
				<div class="mini"><i style="left:22%;right:22%;top:14%;bottom:14%"></i></div><b>Painel central</b><small>Abas em linha, grade larga.</small></button>
			<button class="lay${prefs.layout === 'lateral' ? ' on' : ''}" data-set="layout" data-v="lateral">
				<div class="mini"><i style="${side ? 'left' : 'right'}:0;width:38%;top:0;bottom:0;border-radius:${side ? '0 4px 4px 0' : '4px 0 0 4px'}"></i></div><b>Gaveta lateral</b><small>Abas na vertical, o jogo continua visível.</small></button>
		</div>
		<div class="row" style="${prefs.layout === 'lateral' ? '' : 'opacity:.4;pointer-events:none'}"><div class="lab"><b>Lado da gaveta</b><small>Só para a gaveta lateral.</small></div>${seg('side', [['esq', 'Esquerda'], ['dir', 'Direita']])}</div>
	</div>
	<div class="card"><h3>Aparência</h3>
		<div class="row"><div class="lab"><b>Tamanho dos cartões</b></div>${seg('dens', [['normal', 'Normal'], ['compact', 'Compacto']])}</div>
		<div class="row"><div class="lab"><b>Escurecer o jogo atrás do menu</b></div>${seg('dim', [['dim', 'Escurecer'], ['nodim', 'Transparente']])}</div>
		<div class="row"><div class="lab"><b>Mostrar "Usados há pouco"</b><small>Na aba Tudo.</small></div>${sw('recent')}</div>
		<div class="row"><div class="lab"><b>Mostrar a busca</b><small>Digitar com o menu aberto busca mesmo assim.</small></div>${sw('search')}</div>
	</div>
	<div class="card"><h3>Atalho</h3>
		<div class="row"><div class="lab"><b>Atalho secundário</b><small>Abre o menu no mapa, além do Esc, e fecha quando ele está aberto.</small></div><span class="hk"><button class="hk-rec"></button><button class="hk-clr">Limpar</button></span></div>
	</div>
	<div class="card"><h3>Fixados</h3>
		<div class="row"><div class="lab"><b>Restaurar fixados</b><small>Volta aos fixados iniciais.</small></div><button class="btn" data-resetpins>Restaurar</button></div>
	</div>`;
	hkControl?.cancel();
	hkControl = mountHotkeyControl({
		root: Esc.getRoot(), record: $('.hk-rec'), clear: $('.hk-clr'), theme: prefs.theme === 'light' ? 'light' : 'dark', emptyLabel: 'Nenhum',
		get: () => normalizeHotkey(prefs.hotkey),
		set: value => { prefs.hotkey = normalizeHotkey(value); save(); },
	});
}

// Atalho secundário (#431): abre no mapa e fecha com o menu aberto. Digitando no chat ou gravando outro atalho, não é com ele.
// Uma tecla sem Ctrl/Alt/Shift com texto na busca é digitação: vai para a busca.
function onHotkey(event) {
	const key = normalizeHotkey(prefs.hotkey);
	if (!key || !Esc?.__active || isRecordingHotkey() || !matchesHotkey(key, event)) return false;
	if (visible) {
		if (!key.alt && !key.ctrl && !key.shift && $('.q').value) return false;
		hide();
	} else {
		if (hotkeyTyping(event)) return false;
		show();
	}
	event.preventDefault();
	event.stopImmediatePropagation();
	return true;
}

function renderHead() {
	const e = Session.Entity;
	const job = e ? String(MonsterTable[e.job] || '') : '';
	const map = String(MapRenderer.currentMap || '').replace(/\.gat$/i, '');
	let mapName = map;
	try { mapName = DB.getMapName(`${map}.rsw`, '') || map; } catch { /* nome cru */ }
	const pos = e?.position ? ` ${Math.round(e.position[0])}, ${Math.round(e.position[1])}` : '';
	const initials = job.split(/\s+/).filter(Boolean).map(w => w[0]).join('').slice(0, 2).toUpperCase() || '?';
	$('.avatar').textContent = initials;
	$('.nm').textContent = e?.display?.name || '';
	$('.sub').innerHTML = `${esc(job)}${e ? ` · Nv ${e.clevel ?? '?'} / ${e.joblevel ?? '?'}` : ''}<span class="map"><i>·</i>${esc(mapName)}${esc(pos)}</span>`
		+ (e && Number.isFinite(Number(e.money)) ? `<i>·</i>${Number(e.money).toLocaleString('pt-BR')} z` : '');
}

function applyLook() {
	$('.menu').className = `menu ${prefs.layout === 'lateral' ? 'lateral' : 'central'} ${prefs.side === 'esq' ? 'esq' : 'dir'}`;
	mx.classList.toggle('light', prefs.theme === 'light');
	mx.classList.toggle('compact', prefs.dens === 'compact');
	mx.classList.toggle('nodim', prefs.dim === 'nodim');
	mx.classList.toggle('nosearch', !prefs.search);
}
function renderAll() {
	applyLook();
	const hk = $('.hk-help'), key = normalizeHotkey(prefs.hotkey);
	hk.hidden = !key;
	hk.textContent = key ? hotkeyLabel(key) : '';
	renderHead();
	renderPins();
	renderTabs();
	renderBody();
}

// ---------------------------------------------------------------- ações
let toastTimer = 0;
function toast(msg) {
	const t = $('.toast');
	t.innerHTML = msg;
	t.classList.add('on');
	clearTimeout(toastTimer);
	toastTimer = setTimeout(() => t.classList.remove('on'), 2200);
}
function hide() {
	if (Esc?.ui?.hide) Esc.ui.hide();
	else if (Esc?._host) Esc._host.style.display = 'none';
}
function show() {
	if (Esc?.ui?.show) Esc.ui.show();
	else if (Esc?._host) Esc._host.style.display = '';
	Esc?.focus?.();
}
function openItem(id) {
	const it = BY[id];
	if (!it) return;
	if (it.self) {
		view = 'cfg';
		$('.q').value = '';
		renderBody();
		return;
	}
	prefs.used = [id, ...(prefs.used || []).filter(x => x !== id)].slice(0, 6);
	save();
	hide();
	try { it.run(); } catch (error) { console.error('[MenuEsc] não abriu', it.l, error); }
}
function togglePin(id) {
	const i = prefs.pins.indexOf(id);
	if (i >= 0) prefs.pins.splice(i, 1);
	else if (pins().length >= 10) return toast('Já há 10 fixados. Tire um antes.');
	else prefs.pins.push(id);
	prefs.pins = prefs.pins.filter(x => BY[x] || !ITEMS.length);
	save();
	renderPins();
	renderBody();
}

// Sair (e Trocar personagem sem a janela Personagens): o segundo clique confirma (sem window.confirm). Clica no botão antigo, que avisa os ExitHooks.
const SYS = { char: 'Trocar personagem', exit: 'Sair do jogo' };
function sysAction(btn) {
	const k = btn.dataset.sys;
	const label = btn.querySelector('span');
	// Trocar personagem abre a janela Personagens (épico 32), que já pergunta antes de sair; sem ela, o caminho antigo.
	const troca = k === 'char' ? comp('TrocaPersonagem') : null;
	if (troca?.open) { hide(); troca.open(); return; }
	if (btn.classList.contains('confirm')) {
		btn.classList.remove('confirm');
		label.textContent = SYS[k];
		hide();
		Esc.getRoot().querySelector(k === 'char' ? '#Escape .charselect' : '#Escape .exit')?.click();
		return;
	}
	mx.querySelectorAll('.btn.confirm').forEach(b => { b.classList.remove('confirm'); b.querySelector('span').textContent = SYS[b.dataset.sys]; });
	btn.classList.add('confirm');
	label.textContent = 'Clique de novo para confirmar';
	setTimeout(() => {
		if (btn.classList.contains('confirm')) { btn.classList.remove('confirm'); label.textContent = SYS[k]; }
	}, 3000);
}

// ---------------------------------------------------------------- menu de contexto
function hideCtx() { const c = $('.ctx'); if (c) c.style.display = 'none'; }
function openCtx(event, id) {
	const it = BY[id];
	if (!it) return;
	const pinned = prefs.pins.includes(id);
	const c = $('.ctx');
	c.innerHTML = `<button data-c="open">${svg('open')}Abrir</button>
		<button data-c="pin">${svg('star')}${pinned ? 'Desafixar' : 'Fixar no topo'}</button>
		${pinned ? `<button data-c="first">${svg('first')}Mover para o primeiro</button>` : ''}`;
	c.style.display = 'block';
	const box = mx.getBoundingClientRect();
	c.style.left = `${Math.min(event.clientX - box.left, box.width - 210)}px`;
	c.style.top = `${Math.min(event.clientY - box.top, box.height - c.offsetHeight - 8)}px`;
	c.onclick = ev => {
		const b = ev.target.closest('button');
		if (!b) return;
		hideCtx();
		if (b.dataset.c === 'open') openItem(id);
		if (b.dataset.c === 'pin') togglePin(id);
		if (b.dataset.c === 'first') { prefs.pins = [id, ...prefs.pins.filter(x => x !== id)]; save(); renderPins(); }
	};
}

// ---------------------------------------------------------------- teclado (só com o menu aberto)
function moveFocus(key) {
	const root = Esc.getRoot();
	const tiles = [...$('.body').querySelectorAll('.tile')];
	if (!tiles.length) return;
	const cur = root.activeElement;
	if (!tiles.includes(cur)) { tiles[0].focus(); return; }
	const a = cur.getBoundingClientRect(), cx = a.left + a.width / 2, cy = a.top + a.height / 2;
	let best = null, bd = 1e9;
	for (const t of tiles) {
		if (t === cur) continue;
		const b = t.getBoundingClientRect(), dx = b.left + b.width / 2 - cx, dy = b.top + b.height / 2 - cy;
		const ok = key === 'ArrowLeft' ? dx < -4 && Math.abs(dy) < a.height / 2
			: key === 'ArrowRight' ? dx > 4 && Math.abs(dy) < a.height / 2
				: key === 'ArrowUp' ? dy < -4 : dy > 4;
		if (!ok) continue;
		const d = Math.abs(dx) + Math.abs(dy) * (key === 'ArrowUp' || key === 'ArrowDown' ? 1 : 3);
		if (d < bd) { bd = d; best = t; }
	}
	if (best) { best.focus(); best.scrollIntoView({ block: 'nearest' }); }
}
function onKey(event) {
	if (event.isComposing || onHotkey(event)) return;
	if (!visible || event.key === 'Escape') return;
	const root = Esc.getRoot();
	const active = document.activeElement;
	const ours = active === Esc._host;
	// Outro campo de texto fora do menu (chat): não é com o menu.
	if (!ours && active && (active.matches?.('input, textarea') || active.isContentEditable)) return;
	const q = $('.q');
	const inSearch = root.activeElement === q;
	if (event.altKey || event.ctrlKey || event.metaKey) {
		if (inSearch && event.ctrlKey) { event.stopImmediatePropagation(); return; } // Ctrl+A/C/V no campo de busca
		if (event.altKey && event.key !== 'Alt') hide(); // atalho do jogo (Alt+E...) segue para o jogo e o menu sai da frente
		return;
	}
	// Com o menu aberto o teclado é dele: números, letras e Enter não chegam à barra de atalhos nem ao chat.
	event.stopImmediatePropagation();
	const body = $('.body');
	if (q.value && ['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key)) {
		const rows = [...body.querySelectorAll('.res')];
		if (!rows.length) return;
		event.preventDefault();
		if (event.key === 'Enter') { rows[Math.min(sel, rows.length - 1)].click(); return; }
		sel = (sel + (event.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length;
		rows.forEach((r, i) => r.classList.toggle('sel', i === sel));
		rows[sel].scrollIntoView({ block: 'nearest' });
		return;
	}
	if (!q.value && /^[0-9]$/.test(event.key)) {
		event.preventDefault();
		const n = event.key === '0' ? 9 : Number(event.key) - 1;
		const id = pins()[n];
		if (id) openItem(id);
		return;
	}
	if (!q.value && view !== 'cfg' && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) {
		event.preventDefault();
		moveFocus(event.key);
		return;
	}
	if (event.key === 'Enter') {
		const a = root.activeElement;
		if (a && a.matches('.tile, .pin[data-id], .chip, .res, button')) { event.preventDefault(); a.click(); }
		return;
	}
	if (event.key.length === 1 && !inSearch && view !== 'cfg') q.focus();
}

// ---------------------------------------------------------------- Esc dentro do menu: uma camada por tecla
function onEscape() {
	if (!visible) return false;
	if ($('.ctx').style.display === 'block') { hideCtx(); return true; }
	const q = $('.q');
	if (q.value) { q.value = ''; sel = 0; renderBody(); return true; }
	if (view === 'cfg') { view = 'grid'; renderBody(); return true; }
	return false;
}

// ---------------------------------------------------------------- montagem
const HTML = `
<div class="mx">
	<div class="dim"></div>
	<div class="menu central dir" role="dialog" aria-label="Menu">
		<div class="head">
			<div class="char"><div class="avatar"></div><div><div class="nm"></div><div class="sub"></div></div></div>
			<label class="search">${svg('search')}<input class="q" placeholder="Buscar janela ou ajuste…" autocomplete="off" spellcheck="false"><kbd>digite</kbd></label>
			<button class="hbtn b-cfg" title="Configurar este menu">${svg('gear')}</button>
			<button class="hbtn b-close" title="Fechar (Esc)">${svg('x')}</button>
		</div>
		<div class="pins">
			<div class="sec">Fixados <span class="n pin-n"></span><span class="grow"></span><span class="lnk">Para tirar: botão direito → Desafixar, ou arraste para a grade</span></div>
			<div class="pinrow"></div>
		</div>
		<nav class="tabs"></nav>
		<div class="body"></div>
		<div class="foot">
			<div class="help"><span><kbd>Esc</kbd><kbd class="hk-help" hidden></kbd>fecha</span><span><kbd>1–0</kbd>abre fixado</span><span><kbd>←↑→↓</kbd><kbd>Enter</kbd>navegar</span><span><kbd>Botão direito</kbd>opções</span></div>
			<button class="btn" data-sys="char">${svg('swap')}<span>Trocar personagem</span></button>
			<button class="btn red" data-sys="exit">${svg('power')}<span>Sair do jogo</span></button>
			<button class="btn pri b-resume">Continuar</button>
		</div>
	</div>
	<div class="ctx"></div>
	<div class="toast"></div>
</div>`;

function bind() {
	const body = $('.body');
	mx.addEventListener('mousedown', event => { if (!event.target.closest('.ctx')) hideCtx(); });
	mx.addEventListener('click', event => {
		const el = event.target.closest('[data-star],[data-open],[data-set],[data-sw],[data-back],[data-resetpins],[data-sysres],.tile,.pin[data-id],.tab,[data-sys]');
		if (!el) return;
		if (el.dataset.star) { event.stopPropagation(); togglePin(el.dataset.star); return; }
		if (el.dataset.open) { openItem(el.dataset.open); return; }
		if (el.dataset.set) { prefs[el.dataset.set] = el.dataset.v; save(); applyLook(); renderPins(); renderBody(); return; }
		if (el.dataset.sw) { prefs[el.dataset.sw] = !prefs[el.dataset.sw]; save(); applyLook(); renderBody(); return; }
		if ('back' in el.dataset) { view = 'grid'; renderBody(); return; }
		if ('resetpins' in el.dataset) {
			prefs.pins = null;
			collect();
			toast('Fixados restaurados');
			renderPins();
			return;
		}
		if (el.dataset.sysres) { $('.q').value = ''; renderBody(); sysAction(mx.querySelector(`.foot [data-sys="${el.dataset.sysres}"]`)); return; }
		if (el.classList.contains('tile') || el.classList.contains('pin')) { openItem(el.dataset.id); return; }
		if (el.classList.contains('tab')) { prefs.tab = el.dataset.tab; view = 'grid'; save(); renderTabs(); renderBody(); body.scrollTop = 0; return; }
		if (el.dataset.sys) sysAction(el);
	});
	mx.addEventListener('contextmenu', event => {
		event.preventDefault();
		const el = event.target.closest('.tile,.pin[data-id],.res[data-open],.chip[data-open]');
		if (el) openCtx(event, el.dataset.id || el.dataset.open);
	});
	$('.dim').addEventListener('click', hide);
	$('.b-close').addEventListener('click', hide);
	$('.b-resume').addEventListener('click', hide);
	$('.b-cfg').addEventListener('click', () => { view = view === 'cfg' ? 'grid' : 'cfg'; $('.q').value = ''; renderBody(); });
	$('.q').addEventListener('input', () => { sel = 0; renderBody(); });

	// Arrastar: da grade para os fixados, reordenar fixados e tirar arrastando para a grade.
	let drag = null;
	mx.addEventListener('dragstart', event => {
		const el = event.target.closest?.('.tile,.pin[data-id]');
		if (!el) return;
		drag = { id: el.dataset.id, from: el.classList.contains('pin') ? Number(el.dataset.pin) : -1 };
		el.classList.add(el.classList.contains('pin') ? 'dragging' : 'drag');
		event.dataTransfer.effectAllowed = 'move';
		event.dataTransfer.setData('text/plain', drag.id);
	});
	mx.addEventListener('dragend', () => {
		mx.querySelectorAll('.dragging,.drag,.drop').forEach(x => x.classList.remove('dragging', 'drag', 'drop'));
		drag = null;
	});
	const row = $('.pinrow');
	row.addEventListener('dragover', event => {
		const slot = event.target.closest('.pin');
		if (!slot || !drag) return;
		event.preventDefault();
		row.querySelectorAll('.drop').forEach(x => x.classList.remove('drop'));
		slot.classList.add('drop');
	});
	row.addEventListener('drop', event => {
		const slot = event.target.closest('.pin');
		if (!slot || !drag) return;
		event.preventDefault();
		const cur = pins();
		if (drag.from < 0 && !cur.includes(drag.id) && cur.length >= 10) { toast('Já há 10 fixados. Tire um antes.'); return; }
		const list = cur.filter(x => x !== drag.id);
		list.splice(Math.min(Number(slot.dataset.pin), list.length), 0, drag.id);
		prefs.pins = list.slice(0, 10);
		save();
		renderPins();
		renderBody();
	});
	body.addEventListener('dragover', event => { if (drag && drag.from >= 0) event.preventDefault(); });
	body.addEventListener('drop', event => { if (drag && drag.from >= 0) { event.preventDefault(); togglePin(drag.id); } });
	try { TouchScroll.attach(body); } catch { /* sem toque */ }
}

function onShow() {
	visible = true;
	try { collect(); } catch (error) { console.error('[MenuEsc] lista', error); }
	view = 'grid'; // abre sempre na grade; a configuração do menu é só uma passagem
	$('.q').value = '';
	sel = 0;
	hideCtx();
	renderAll();
	setTimeout(() => { if (visible && prefs.search) $('.q').focus(); }, 30);
	listeners.forEach(fn => { try { fn(true); } catch { /* */ } });
}
function onHide() {
	visible = false;
	hideCtx();
	hkControl?.cancel();
	mx.querySelectorAll('.btn.confirm').forEach(b => { b.classList.remove('confirm'); b.querySelector('span').textContent = SYS[b.dataset.sys]; });
	listeners.forEach(fn => { try { fn(false); } catch { /* */ } });
}

/**
 * Liga o menu ao componente Escape. Chamado no fim do Escape.init().
 */
function attach(escape) {
	Esc = escape;
	const root = escape.getRoot();
	if (root.querySelector('.mx')) return;
	const style = document.createElement('style');
	style.textContent = CSS;
	root.appendChild(style);
	const holder = document.createElement('div');
	holder.innerHTML = HTML;
	mx = holder.firstElementChild;
	root.appendChild(mx);
	$ = s => mx.querySelector(s);
	escape.canStartDrag = () => false;
	escape._host.setAttribute('data-ui-touch', '');
	bind();
	window.addEventListener('keydown', onKey, true);
	let was = escape._host.style.display !== 'none';
	new MutationObserver(() => {
		const now = escape._host.style.display !== 'none';
		if (now === was) return;
		was = now;
		if (now) onShow(); else onHide();
	}).observe(escape._host, { attributes: true, attributeFilter: ['style'] });
	if (was) onShow();
}

const MenuEsc = {
	attach,
	onEscape,
	show,
	hide,
	isOpen: () => visible,
	prefs,
	onToggle(fn) { listeners.push(fn); },
};
export default MenuEsc;

// ---------------------------------------------------------------- estilo (prévia aprovada, docs/menu-esc/prototipo.html)
const CSS = `
:host{left:0!important;top:0!important;width:100%!important;height:100%!important;scale:none!important;transform:none!important}
#Escape{display:none!important}
.mx{--bg:rgba(13,17,26,.94);--bg2:rgba(22,28,41,.92);--tile:rgba(255,255,255,.035);--tile-h:rgba(255,255,255,.075);--line:rgba(255,255,255,.08);--line2:rgba(255,255,255,.14);
	--tx:#e7ebf3;--tx2:#9aa5b8;--tx3:#6b7588;--ac:#e9b75c;--ac2:rgba(233,183,92,.16);--ok:#5fd38d;--bad:#ef6a6a;--blue:#6aa7ff;--lock:#dca23a;
	position:absolute;inset:0;font:14px/1.35 "Segoe UI",system-ui,sans-serif;color:var(--tx);text-align:left;user-select:none}
.mx *{box-sizing:border-box}
.mx button{font:inherit;color:inherit}
.mx kbd{font:600 10px/1 "Segoe UI",system-ui;letter-spacing:.02em}
.dim{position:absolute;inset:0;background:rgba(5,8,14,.45);backdrop-filter:blur(2px)}
.mx.nodim .dim{background:transparent;backdrop-filter:none}
.menu{position:absolute;display:grid;color:var(--tx);background:linear-gradient(180deg,var(--bg2),var(--bg));border:1px solid var(--line2);
	box-shadow:0 30px 80px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.06);backdrop-filter:blur(14px);animation:mIn .16s ease-out}
@keyframes mIn{from{opacity:0}to{opacity:1}}
.menu.central{left:50%;top:50%;width:min(1060px,94%);height:min(720px,86%);border-radius:16px;transform:translate(-50%,-50%);
	grid-template-columns:1fr;grid-template-rows:auto auto auto 1fr auto;grid-template-areas:"head" "pins" "tabs" "body" "foot"}
.menu.lateral{top:0;bottom:0;width:min(660px,96%);grid-template-columns:172px 1fr;grid-template-rows:auto auto 1fr auto;
	grid-template-areas:"head head" "pins pins" "tabs body" "foot foot"}
.menu.lateral.dir{right:0;border-radius:16px 0 0 16px;border-right:0}
.menu.lateral.esq{left:0;border-radius:0 16px 16px 0;border-left:0}
.head{grid-area:head;display:flex;align-items:center;gap:10px;padding:16px 18px 12px;border-bottom:1px solid var(--line)}
.char{display:flex;align-items:center;gap:11px;min-width:0;margin-right:4px}
.avatar{width:44px;height:44px;border-radius:12px;flex:none;display:grid;place-items:center;font-weight:700;font-size:15px;background:linear-gradient(135deg,#3b4d78,#2a3552);border:1px solid var(--line2);color:#cfe0ff}
.char .nm{font-weight:600;font-size:15px;white-space:nowrap}
.char .sub{color:var(--tx2);font-size:12px;white-space:nowrap}
.char .sub i{font-style:normal;color:var(--tx3);margin:0 5px}
.menu.lateral .char .sub .map{display:none}
.search{flex:1;display:flex;align-items:center;gap:8px;min-width:120px;height:38px;padding:0 12px;border-radius:10px;background:rgba(0,0,0,.28);border:1px solid var(--line)}
.search:focus-within{border-color:rgba(233,183,92,.55);box-shadow:0 0 0 3px rgba(233,183,92,.12)}
.search svg{width:16px;height:16px;color:var(--tx3);flex:none}
.search input{flex:1;min-width:0;background:none;border:0;outline:0;color:var(--tx);font:inherit;user-select:text}
.search input::placeholder{color:var(--tx3)}
.search kbd{color:var(--tx3);border:1px solid var(--line2);border-radius:4px;padding:3px 5px}
.mx.nosearch .search{visibility:hidden}
.hbtn{width:36px;height:36px;border-radius:9px;border:1px solid var(--line);background:var(--tile);cursor:pointer;display:grid;place-items:center;color:var(--tx2);flex:none;padding:0}
.hbtn:hover{background:var(--tile-h);color:var(--tx)}
.hbtn.on{color:var(--ac);border-color:rgba(233,183,92,.4);background:var(--ac2)}
.hbtn svg{width:18px;height:18px}
.btn{height:34px;padding:0 14px;border-radius:9px;border:1px solid var(--line2);background:var(--tile);cursor:pointer;display:inline-flex;align-items:center;gap:8px;white-space:nowrap}
.btn:hover{background:var(--tile-h)}
.btn svg{width:16px;height:16px}
.btn.pri{background:var(--ac);border-color:var(--ac);color:#231a08;font-weight:600}
.btn.pri:hover{filter:brightness(1.08)}
.btn.red{background:rgba(239,106,106,.16);border-color:rgba(239,106,106,.5);color:#ffc2c2}
.btn.confirm{background:rgba(239,106,106,.85);border-color:var(--bad);color:#fff}
.pins{grid-area:pins;padding:12px 18px 14px;border-bottom:1px solid var(--line)}
.sec{display:flex;align-items:center;gap:8px;margin-bottom:9px;color:var(--tx2);font-size:11px;font-weight:600;letter-spacing:.08em;text-transform:uppercase}
.sec .n{color:var(--tx3);font-weight:500;letter-spacing:0;text-transform:none}
.sec .grow{flex:1}
.sec .lnk{color:var(--tx3);font-weight:500;letter-spacing:0;text-transform:none}
.pinrow{display:grid;grid-template-columns:repeat(10,1fr);gap:8px}
.menu.lateral .pinrow{grid-template-columns:repeat(5,1fr)}
.pin{position:relative;height:80px;border-radius:12px;border:1px solid var(--line);background:linear-gradient(180deg,rgba(233,183,92,.10),rgba(233,183,92,.03));
	display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;cursor:pointer;padding:6px 4px;transition:transform .08s,background .12s,border-color .12s}
.pin:hover{border-color:rgba(233,183,92,.45);background:linear-gradient(180deg,rgba(233,183,92,.18),rgba(233,183,92,.05))}
.pin:active{transform:scale(.97)}
.pin svg{width:24px;height:24px;color:#f3d295}
.pin .l{font-size:11.5px;text-align:center;line-height:1.15;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pin .k{position:absolute;left:6px;top:5px;color:var(--tx3);font-size:10px;font-weight:700}
.pin kbd{position:absolute;right:5px;top:5px;color:var(--tx3);background:rgba(0,0,0,.25);border:1px solid var(--line);border-radius:4px;padding:2px 3px;font-size:9px}
.pin.empty{background:none;border:1px dashed var(--line2);color:var(--tx3);cursor:default}
.pin.empty .l{font-size:11px}
.pin.drop{border-color:var(--ac);border-style:solid;background:var(--ac2)}
.pin.dragging{opacity:.35}
.badge{position:absolute;right:6px;bottom:6px;min-width:18px;height:18px;padding:0 5px;border-radius:9px;background:var(--blue);color:#06142b;font-size:11px;font-weight:700;display:grid;place-items:center}
.pin .pi{position:relative;display:grid;place-items:center}
.pin .badge{right:-12px;top:-7px;bottom:auto;min-width:16px;height:16px;font-size:10px;padding:0 4px;box-shadow:0 0 0 2px #1a1f2c}
.note{position:absolute;left:0;right:0;bottom:5px;text-align:center;font-size:10px;color:var(--ok)}
.pin.has-note .l{margin-bottom:8px}
.pin.has-note svg{margin-top:-4px}
.art{display:grid;place-items:center;width:30px;height:30px;border-radius:7px;background:linear-gradient(#34405e,#1a2030);border:1px solid #8a9ec6;color:#e8eefc;font-size:16px;overflow:hidden}
.art svg,.art img{width:22px!important;height:22px!important;color:#e8eefc}
.tabs{grid-area:tabs;display:flex;gap:4px;padding:10px 18px 0;border-bottom:1px solid var(--line)}
.tab{position:relative;display:flex;align-items:center;gap:7px;border:0;background:none;padding:9px 12px 11px;cursor:pointer;color:var(--tx2);border-radius:8px 8px 0 0;white-space:nowrap}
.tab svg{width:16px;height:16px;opacity:.8;flex:none}
.tab .c{font-size:11px;color:var(--tx3);background:rgba(255,255,255,.05);border-radius:10px;padding:1px 6px}
.tab:hover{color:var(--tx);background:rgba(255,255,255,.03)}
.tab.on{color:var(--tx)}
.tab.on::after{content:"";position:absolute;left:10px;right:10px;bottom:-1px;height:2px;border-radius:2px;background:var(--ac)}
.tab.on svg{color:var(--ac);opacity:1}
.menu.lateral .tabs{flex-direction:column;padding:12px 8px;border-bottom:0;border-right:1px solid var(--line);gap:2px}
.menu.lateral .tab{border-radius:8px;padding:9px 10px}
.menu.lateral .tab .c{margin-left:auto}
.menu.lateral .tab.on{background:var(--ac2)}
.menu.lateral .tab.on::after{left:-8px;right:auto;top:8px;bottom:8px;width:3px;height:auto}
.mx.searching .tabs,.mx.incfg .tabs{opacity:.35;pointer-events:none}
.body{grid-area:body;overflow:auto;padding:14px 18px 18px;scrollbar-width:thin;scrollbar-color:rgba(255,255,255,.15) transparent;min-height:0}
.group+.group{margin-top:18px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(128px,1fr));gap:8px}
.mx.compact .grid{grid-template-columns:repeat(auto-fill,minmax(104px,1fr))}
.tile{position:relative;height:92px;border-radius:12px;border:1px solid var(--line);background:var(--tile);cursor:pointer;
	display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:8px 6px;outline:0;transition:background .12s,border-color .12s,transform .08s}
.mx.compact .tile{height:76px;gap:6px}
.tile:hover,.tile:focus-visible{background:var(--tile-h);border-color:var(--line2)}
.tile:focus-visible{box-shadow:0 0 0 2px rgba(233,183,92,.55)}
.tile:active{transform:scale(.97)}
.tile .ic{width:38px;height:38px;border-radius:10px;display:grid;place-items:center;background:rgba(255,255,255,.04)}
.mx.compact .tile .ic{width:30px;height:30px}
.tile .ic>svg{width:22px;height:22px}
.mx.compact .tile .ic>svg{width:19px;height:19px}
.tile .l{font-size:12.5px;text-align:center;line-height:1.15;max-width:100%}
.tile kbd{position:absolute;right:6px;top:6px;color:var(--tx3);background:rgba(0,0,0,.25);border:1px solid var(--line);border-radius:4px;padding:2px 4px}
.tile .star{position:absolute;left:5px;top:5px;width:22px;height:22px;border-radius:6px;display:none;place-items:center;color:var(--tx3);cursor:pointer}
.tile:hover .star,.tile.pinned .star{display:grid}
.tile.pinned .star{color:var(--ac)}
.tile .star:hover{background:rgba(255,255,255,.08);color:var(--ac)}
.tile .star svg{width:14px;height:14px}
.tile.has-note .l{margin-bottom:6px}
.tile.drag{opacity:.4}
.c-char .ic{color:#9cc3ff;background:rgba(106,167,255,.10)}
.c-item .ic{color:#f3d295;background:rgba(233,183,92,.10)}
.c-hunt .ic{color:#8fe0a9;background:rgba(95,211,141,.10)}
.c-social .ic{color:#f0a6d4;background:rgba(240,166,212,.10)}
.c-cfg .ic{color:#c1c8d6;background:rgba(193,200,214,.08)}
.recent{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:16px}
.chip{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 10px 0 8px;border-radius:14px;border:1px solid var(--line);background:var(--tile);cursor:pointer;font-size:12px;color:var(--tx2)}
.chip:hover{background:var(--tile-h);color:var(--tx)}
.chip>svg{width:14px;height:14px}
.chip .art{width:18px;height:18px;border-radius:4px}
.chip .art svg,.chip .art img{width:13px!important;height:13px!important}
.res{display:flex;align-items:center;gap:12px;width:100%;padding:9px 10px;border-radius:9px;border:1px solid transparent;background:none;cursor:pointer;text-align:left}
.res:hover,.res.sel{background:var(--tile-h);border-color:var(--line)}
.res .ic{width:32px;height:32px;border-radius:8px;display:grid;place-items:center;flex:none}
.res .ic>svg{width:18px;height:18px}
.res .t{flex:1;min-width:0}
.res .t b{font-weight:600}
.res .t mark{background:none;color:var(--ac)}
.res .t small{display:block;color:var(--tx3);font-size:11.5px}
.res kbd{color:var(--tx3);border:1px solid var(--line);border-radius:4px;padding:3px 5px}
.res .go{color:var(--tx3);font-size:11px}
.res.act .ic{color:#c9b6ff;background:rgba(170,140,255,.12)}
.empty-s{color:var(--tx3);padding:30px;text-align:center}
.cfg-top{display:flex;align-items:center;gap:10px;margin-bottom:14px}
.hk{display:inline-flex;gap:6px;flex:none}
.hk .hk-record{min-width:120px}
.cfg-top h2{margin:0;font-size:16px;font-weight:600}
.cfg-top .sub{color:var(--tx3);font-size:12px}
.back{height:30px;padding:0 10px;border-radius:8px;border:1px solid var(--line);background:var(--tile);cursor:pointer;display:inline-flex;align-items:center;gap:6px;color:var(--tx2)}
.back:hover{background:var(--tile-h);color:var(--tx)}
.back svg{width:14px;height:14px}
.card{border:1px solid var(--line);border-radius:12px;background:rgba(255,255,255,.02);margin-bottom:12px}
.card h3{margin:0;padding:11px 14px 0;font-size:11px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--tx2)}
.row{display:flex;align-items:center;gap:16px;padding:11px 14px;border-top:1px solid var(--line)}
.card h3+.row{border-top:0}
.row .lab{flex:1;min-width:0}
.row .lab b{display:block;font-weight:500}
.row .lab small{color:var(--tx3);font-size:12px}
.seg2{display:inline-flex;padding:3px;gap:3px;border-radius:9px;background:rgba(0,0,0,.3);border:1px solid var(--line)}
.seg2 button{border:0;background:none;padding:5px 11px;border-radius:6px;cursor:pointer;color:var(--tx2);font-size:12.5px}
.seg2 button:hover{color:var(--tx)}
.seg2 button.on{background:var(--ac);color:#231a08;font-weight:600}
.sw{position:relative;width:38px;height:22px;border-radius:11px;border:0;background:rgba(255,255,255,.12);cursor:pointer;flex:none;transition:background .15s;padding:0}
.sw::after{content:"";position:absolute;left:3px;top:3px;width:16px;height:16px;border-radius:50%;background:#cfd6e3;transition:left .15s}
.sw.on{background:var(--ac)}
.sw.on::after{left:19px;background:#fff}
.lay-pick,.theme-pick{display:grid;grid-template-columns:1fr 1fr;gap:10px;padding:4px 14px 14px}
.lay,.th{border:1px solid var(--line);border-radius:10px;background:rgba(0,0,0,.2);padding:10px;cursor:pointer;text-align:left}
.lay:hover,.th:hover{border-color:var(--line2)}
.lay.on,.th.on{border-color:var(--ac);box-shadow:0 0 0 1px var(--ac) inset}
.lay b,.th b{display:block;font-weight:600;margin-top:8px}
.lay small,.th small{color:var(--tx3);font-size:12px}
.lay .mini{position:relative;height:78px;border-radius:6px;background:linear-gradient(160deg,#3f6337,#2c4528);overflow:hidden}
.lay .mini i{position:absolute;background:rgba(18,24,36,.92);border:1px solid rgba(255,255,255,.18);border-radius:4px}
.th .sw8{height:58px;border-radius:6px;overflow:hidden;display:grid;grid-template-rows:14px 1fr;border:1px solid rgba(0,0,0,.2)}
.th .sw8 .ct{display:grid;grid-template-columns:repeat(6,1fr);gap:4px;padding:6px}
.th .sw8 .ct i{border-radius:3px;height:14px}
.th.dark .sw8 .tb{background:#1a2030}.th.dark .sw8 .ct{background:#121722}.th.dark .sw8 .ct i{background:#262d3d}.th.dark .sw8 .ct i:first-child{background:#5b4a28}
.th.light .sw8 .tb{background:linear-gradient(#f7f9fc,#dde3ee)}.th.light .sw8 .ct{background:#fff}.th.light .sw8 .ct i{background:linear-gradient(#fff,#e9eef6);border:1px solid #b7c0d0}.th.light .sw8 .ct i:first-child{border-color:#dca23a}
.foot{grid-area:foot;display:flex;align-items:center;gap:8px;padding:12px 18px;border-top:1px solid var(--line);background:rgba(0,0,0,.15);border-radius:0 0 16px 16px}
.menu.lateral .foot{border-radius:0 0 0 16px}
.menu.lateral.esq .foot{border-radius:0 0 16px 0}
.foot .help{flex:1;color:var(--tx3);font-size:11.5px;display:flex;gap:14px;flex-wrap:wrap;min-width:0}
.foot .help kbd{color:var(--tx2);border:1px solid var(--line2);border-radius:4px;padding:2px 5px;margin-right:4px}
.menu.lateral .foot .help{visibility:hidden}
.ctx{position:absolute;z-index:150;min-width:190px;padding:5px;border-radius:10px;background:#161c29;border:1px solid var(--line2);box-shadow:0 14px 40px rgba(0,0,0,.5);display:none}
.ctx button{display:flex;width:100%;align-items:center;gap:9px;padding:7px 10px;border:0;background:none;border-radius:7px;cursor:pointer;text-align:left;font-size:13px}
.ctx button:hover{background:var(--tile-h)}
.ctx button svg{width:15px;height:15px;color:var(--tx2)}
.toast{position:absolute;left:50%;bottom:84px;transform:translate(-50%,20px);z-index:160;background:#1d2434;border:1px solid var(--line2);color:var(--tx);
	padding:9px 16px;border-radius:10px;box-shadow:0 10px 30px rgba(0,0,0,.4);opacity:0;transition:.18s;pointer-events:none}
.toast.on{opacity:1;transform:translate(-50%,0)}

.mx.light{--bg:#e9ecf2;--bg2:#e9ecf2;--tile:#fff;--tile-h:#f4f7fc;--line:#c7cfdc;--line2:#b7c0d0;--tx:#2b3140;--tx2:#4a5578;--tx3:#8a94a8;--ac:#2f66c8;--ac2:rgba(47,102,200,.10);--ok:#2e9a5a;--bad:#d04848;--blue:#2f66c8}
.mx.light .menu{background:#e9ecf2;border:1px solid #9aa5b8;border-radius:10px;box-shadow:0 10px 36px rgba(0,0,0,.4);backdrop-filter:none;font-family:Tahoma,Arial,sans-serif;font-size:12px}
.mx.light .menu.lateral.dir{border-radius:10px 0 0 10px}
.mx.light .menu.lateral.esq{border-radius:0 10px 10px 0}
.mx.light .head{background:linear-gradient(#f7f9fc,#dde3ee);border-bottom:1px solid #a7b0c2;border-radius:10px 10px 0 0;padding:12px 14px 10px}
.mx.light .menu.lateral .head{border-radius:10px 0 0 0}
.mx.light .avatar{background:linear-gradient(#ffffff,#e9eef6);border-color:#b7c0d0;color:#2f66c8}
.mx.light .char .nm{color:#7a5a1e;font-size:14px}
.mx.light .search{background:#fff;border:1px solid #b7c0d0;border-radius:12px;box-shadow:inset 0 1px 2px rgba(40,50,70,.08)}
.mx.light .search:focus-within{border-color:#5f84c8;box-shadow:inset 0 1px 2px rgba(40,50,70,.08),0 0 0 2px rgba(95,132,200,.2)}
.mx.light .search input::placeholder{color:#9aa5b8}
.mx.light .search kbd{background:#eef1f6;border-color:#c7cfdc}
.mx.light .hbtn,.mx.light .btn,.mx.light .back{background:linear-gradient(#ffffff,#e9eef6);border:1px solid #b7c0d0;color:#3a455c;border-radius:6px;box-shadow:inset 0 1px 0 #fff,0 1px 2px rgba(40,50,70,.1)}
.mx.light .hbtn:hover,.mx.light .btn:hover,.mx.light .back:hover{border-color:#5f84c8;color:#2b3140}
.mx.light .hbtn.on{background:#fff;border-color:#5f84c8;color:#2f66c8}
.mx.light .btn.pri{background:linear-gradient(#4a80dc,#2f66c8);border-color:#2a5bb3;color:#fff;font-weight:bold}
.mx.light .btn.red{background:linear-gradient(#fff,#fbecec);border-color:#e2a3a3;color:#b33a3a}
.mx.light .btn.confirm{background:#d04848;border-color:#b73a3a;color:#fff}
.mx.light .pins{background:#eef1f6;border-bottom:1px solid #c7cfdc}
.mx.light .pin{background:linear-gradient(#ffffff,#e9eef6);border:1.5px solid var(--lock);border-radius:6px;box-shadow:inset 0 1px 0 #fff,0 1px 2px rgba(40,50,70,.1)}
.mx.light .pin:hover{border-color:#c48a1f;background:linear-gradient(#fffdf7,#f3ead8);box-shadow:0 2px 6px rgba(150,100,20,.25)}
.mx.light .pin>.pi>svg{color:#a86f10}
.mx.light .pin .k{color:#8a94a8}
.mx.light .pin kbd,.mx.light .tile kbd{background:#eef1f6;border-color:#c7cfdc;color:#6b7588}
.mx.light .pin.empty{background:linear-gradient(#ffffff,#eef1f6);border:1px solid #c7cfdc}
.mx.light .pin.drop{border-color:#2f66c8;background:#eaf1fd}
.mx.light .pin .badge{box-shadow:0 0 0 2px #fff}
.mx.light .badge{color:#fff}
.mx.light .tabs{background:#e9ecf2;padding:8px 10px 0;gap:4px;border-bottom:1px solid #b7c0d0}
.mx.light .tab{background:#dde3ee;border:1px solid #b7c0d0;border-bottom:none;border-radius:6px 6px 0 0;color:#4a5578;padding:6px 12px;margin-bottom:-1px}
.mx.light .tab:hover{background:#e8ecf4;color:#2b3140}
.mx.light .tab.on{background:#fff;color:#2f66c8;font-weight:bold;position:relative;z-index:1}
.mx.light .tab.on::after{display:none}
.mx.light .tab .c{background:rgba(74,85,120,.1);color:#6b7588}
.mx.light .tab.on .c{background:rgba(47,102,200,.1);color:#2f66c8}
.mx.light .menu.lateral .tabs{background:#e9ecf2;border-right:1px solid #b7c0d0;border-bottom:0;padding:10px 8px}
.mx.light .menu.lateral .tab{border:1px solid transparent;border-radius:6px;margin:0;background:none}
.mx.light .menu.lateral .tab:hover{background:#dde3ee}
.mx.light .menu.lateral .tab.on{background:#fff;border-color:#b7c0d0}
.mx.light .body{background:#fff;scrollbar-color:#b7c0d0 transparent}
.mx.light .sec{color:#4a5578}
.mx.light .tile{background:linear-gradient(#ffffff,#e9eef6);border:1px solid #b7c0d0;border-radius:6px;box-shadow:inset 0 1px 0 #fff,0 1px 2px rgba(40,50,70,.1)}
.mx.light .tile:hover,.mx.light .tile:focus-visible{border-color:#5f84c8;box-shadow:inset 0 0 0 1px #bcd3f5,0 2px 6px rgba(40,70,140,.28)}
.mx.light .tile.pinned{border-color:var(--lock)}
.mx.light .tile.pinned .star{color:#c48a1f}
.mx.light .tile .star:hover{background:#eef1f6;color:#c48a1f}
.mx.light .c-char .ic{color:#2f66c8;background:#e3ecfb}
.mx.light .c-item .ic{color:#a86f10;background:#fbf1dc}
.mx.light .c-hunt .ic{color:#2e8a50;background:#e1f4e8}
.mx.light .c-social .ic{color:#b0457f;background:#f8e4ef}
.mx.light .c-cfg .ic{color:#4a5578;background:#e7eaf0}
.mx.light .chip{background:linear-gradient(#fff,#eef1f6);border-color:#c7cfdc;color:#4a5578}
.mx.light .chip:hover{border-color:#5f84c8;color:#2b3140}
.mx.light .res:hover,.mx.light .res.sel{background:#eef3fc;border-color:#bcd3f5}
.mx.light .res .t mark{color:#2f66c8}
.mx.light .res kbd{background:#eef1f6;border-color:#c7cfdc}
.mx.light .res.act .ic{color:#6a4fc8;background:#ece6fb}
.mx.light .foot{background:#e2e7ef;border-top:1px solid #b9c1d0;border-radius:0 0 10px 10px}
.mx.light .menu.lateral.dir .foot{border-radius:0 0 0 10px}
.mx.light .menu.lateral.esq .foot{border-radius:0 0 10px 0}
.mx.light .foot .help kbd{background:#fff;border-color:#c7cfdc;color:#4a5578}
.mx.light .card{background:#fff;border-color:#c7cfdc}
.mx.light .card h3{color:#7a5a1e}
.mx.light .seg2{background:#dde3ee;border-color:#b7c0d0}
.mx.light .seg2 button{color:#4a5578}
.mx.light .seg2 button.on{background:#fff;color:#2f66c8;font-weight:bold;box-shadow:0 1px 2px rgba(40,50,70,.18)}
.mx.light .sw{background:#c7cfdc}
.mx.light .sw.on{background:#2f66c8}
.mx.light .lay,.mx.light .th{background:#f4f6fa;border-color:#c7cfdc}
.mx.light .lay.on,.mx.light .th.on{border-color:#2f66c8;box-shadow:0 0 0 1px #2f66c8 inset}
.mx.light .ctx{background:#fff;border-color:#9aa5b8;color:#2b3140;font-family:Tahoma,Arial,sans-serif}
.mx.light .ctx button:hover{background:#eef3fc}
.mx.light .toast{background:#fff;color:#2b3140;border-color:#9aa5b8}
`;
