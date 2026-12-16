/**
 * UI/Components/ChatBox/ChatBox.js: chat novo (#321-#325, épico 11).
 *
 * Substitui o ChatBox do roBrowser (instalado por scripts/mochila/chat.py).
 * Mantém a API que o resto do client usa:
 *   ChatBox.addText(text, colorType, filterType, color, override[, meta])
 *   ChatBox.TYPE / ChatBox.FILTER, sendTo, PrivateMessageStorage, saveNickName,
 *   onRequestTalk (posto pelo MapEngine), processBattleMode, onKeyDown,
 *   setInputActive, insertText, escapeHTML, messageToHTML.
 * E os seletores que outras janelas leem: `.input .message` (= .input-chatbox),
 * `.username`, `.battlemode` (style.display), `.content > *` (linhas).
 *
 * O que é novo: canal por mensagem (ChatChannels), abas por canal, linhas com
 * horário/tag/item com ícone (ChatLogView), agrupamento de repetidas e loot,
 * regras "esconder mensagens assim", janela que redimensiona livre e fica
 * transparente quando ociosa. Guia: ro-source/CHAT-PROJECT.md.
 */

import DB from 'DB/DBManager.js';
import Renderer from 'Renderer/Renderer.js';
import Client from 'Core/Client.js';
import Events from 'Core/Events.js';
import Preferences from 'Core/Preferences.js';
import KEYS from 'Controls/KeyEventHandler.js';
import Mouse from 'Controls/MouseEventHandler.js';
import Cursor from 'UI/CursorManager.js';
import BattleMode from 'Controls/BattleMode.js';
import History from './History.js';
import ChatTabStore, { FLOATING_SIZE, MAX_TABS, LOOK_KEYS } from './ChatTabStore.js';
import createFloatingChatWindow from './FloatingChatWindow.js';
import logCss from './ChatLogView.css?raw';
import UIManager from 'UI/UIManager.js';
import GUIComponent from 'UI/GUIComponent.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import 'UI/Elements/Elements.js';
import htmlText from './ChatBox.html?raw';
import cssText from './ChatBox.css?raw';
import Commands from 'Controls/ProcessCommand.js';
import ChatBoxSettings from 'UI/Components/ChatBoxSettings/ChatBoxSettings.js';
import Configs from 'Core/Configs.js';
import Session from 'Engine/SessionStorage.js';
import EntityManager from 'Renderer/EntityManager.js';
import { CHANNELS, BY_ID, EXTRA_FILTERS, classify, stripTags } from './ChatChannels.js';
import { ChatLog, setDatabase, plainOf } from './ChatLogView.js';
import ChatCompleter from './ChatCompleter.js';
import COMMANDS from './ChatCommands.json';

setDatabase(DB);

const MAX_MSG = 400;
const MAX_LENGTH = 100;
const IDLE_MS = 4000;
/** Depois de um toque o chat fica aceso mais tempo: no toque não há 'tirar o mouse'. */
const TOUCH_IDLE_MS = 9000;
const SIZE = Object.freeze({ minW: 300, maxW: 2400, minH: 60, maxH: 1300 });

/** Configurações do chat. As chaves de LOOK_KEYS são o padrão de cada aba, que guarda as suas (#768). */
export const DEFAULT_SETTINGS = Object.freeze({
	opacity: 0.72,
	idleOpacity: 0.1,
	idleFade: true,
	fontSize: 13,
	timestamps: true,
	tags: true,
	serverColors: true,
	collapseRepeats: true,
	aggregateLoot: true,
	colors: {},
	hidden: []
});

const _historyMessage = new History();
const _historyNickName = new History(true);
let _completer = null;

const _preferences = Preferences.get(
	'ChatV2',
	{
		x: 0,
		y: Infinity,
		width: 560,
		height: 196,
		mode: 0,
		magnet_top: false,
		magnet_bottom: true,
		magnet_left: true,
		magnet_right: false,
		layout: null,
		settings: {},
		cmdUse: {} // #328: quantas vezes cada @comando / comando foi enviado
	},
	1.0
);

const ChatBox = new GUIComponent('ChatBox', cssText + logCss);
ChatBox.render = () => htmlText;
ChatBox.captureKeyEvents = true;
// O log deixa o mouse passar para o mapa; só cabeçalho, entrada e links bloqueiam.
ChatBox.mouseMode = GUIComponent.MouseMode.CROSS;
// A memória de rolagem das janelas (GUIComponent) devolvia uma posição velha
// ao log depois de trocar de personagem (#99). O log cuida da própria rolagem.
if (GUIComponent.scrollMemory) GUIComponent.scrollMemory.ChatBox = 0;

ChatBox.TYPE = {
	SELF: 1 << 0,
	PUBLIC: 1 << 1,
	PRIVATE: 1 << 2,
	PARTY: 1 << 3,
	GUILD: 1 << 4,
	ANNOUNCE: 1 << 5,
	ERROR: 1 << 6,
	INFO: 1 << 7,
	BLUE: 1 << 8,
	ADMIN: 1 << 9,
	MAIL: 1 << 10,
	CLAN: 1 << 11
};

ChatBox.FILTER = {
	PUBLIC_LOG: 0,
	PUBLIC_CHAT: 1,
	WHISPER: 2,
	PARTY: 3,
	GUILD: 4,
	ITEM: 5,
	EQUIP: 6,
	STATUS: 7,
	PARTY_ITEM: 8,
	PARTY_STATUS: 9,
	SKILL_FAIL: 10,
	PARTY_SETUP: 11,
	EQUIP_DAMAGE: 12,
	WOE: 13,
	PARTY_SEARCH: 14,
	BATTLE: 15,
	PARTY_BATTLE: 16,
	EXP: 17,
	PARTY_EXP: 18,
	QUEST: 19,
	BATTLEFIELD: 20,
	CLAN: 21,
	...EXTRA_FILTERS
};

ChatBox.sendTo = ChatBox.TYPE.PUBLIC;
ChatBox.PrivateMessageStorage = { nick: '', msg: '', blockNicks: [] };
ChatBox.settings = { ...DEFAULT_SETTINGS, ..._preferences.settings, colors: { ...(_preferences.settings?.colors || {}) } };
ChatBox.settings.hidden = Array.isArray(_preferences.settings?.hidden) ? [..._preferences.settings.hidden] : [];
ChatBox.tabStore = ChatTabStore.fromSaved(_preferences.layout);
ChatBox.DEFAULT_SETTINGS = DEFAULT_SETTINGS;

/** id da aba -> { log: ChatLog, caption, floating } */
const views = new Map();
ChatBox.views = views;

let _buffer = [];
let _frame = null;
let _generation = 0;
let _idleTimer = null;
let _mode = Number(_preferences.mode) || 0; // 0 normal, 1 só a entrada, 2 escondido
let _hovered = false;

Object.defineProperties(ChatBox, {
	tabs: { get: () => ChatBox.tabStore.tabs },
	tabCount: { get: () => ChatBox.tabStore.count },
	activeTab: {
		get: () => ChatBox.tabStore.activeDockedId,
		set(id) {
			ChatBox.tabStore.activeDockedId = Number(id);
		}
	}
});

const _root = () => ChatBox._shadow || ChatBox._host;
const $ = selector => _root()?.querySelector(selector);
const myName = () => Session.Entity?.display?.name || Session.character?.name || '';

/* ------------------------------------------------------------------ */
/* Cores e aparência                                                    */
/* ------------------------------------------------------------------ */

/**
 * Configurações efetivas da aba `id` (#768): as gerais com a aparência e o
 * anti-spam dela por cima. Cacheado: o log lê isto a cada linha.
 */
const _tabSettings = new Map();
ChatBox.tabSettings = function tabSettings(id) {
	id = Number(id);
	let merged = _tabSettings.get(id);
	if (!merged) {
		merged = { ...this.settings, ...(this.tabStore.get(id)?.look || {}) };
		_tabSettings.set(id, merged);
	}
	return merged;
};

/** A janela de configurações está aberta? (as abas destacadas não apagam enquanto isso) */
ChatBox.settingsOpen = () => !!ChatBoxSettings.isOpen;

/** Muda uma opção de aparência/anti-spam só da aba `id` e reaplica. */
ChatBox.setTabLook = function setTabLook(id, key, value, { rows = true } = {}) {
	this.tabStore.setLook(id, key, value);
	this.applySettings({ rows });
	this.saveSettings();
};

/** Copia a aparência/anti-spam da aba `id` para todas as outras. */
ChatBox.copyLookToAll = function copyLookToAll(id) {
	const look = { ...this.tabSettings(id) };
	for (const tab of this.tabStore.list()) for (const key of Object.keys(LOOK_KEYS)) this.tabStore.setLook(tab.id, key, look[key]);
	this.applySettings();
	this.saveSettings();
};

/** Cor efetiva da tag e do texto de um canal. */
ChatBox.channelColors = function channelColors(id) {
	const channel = BY_ID[id] || BY_ID.system;
	const tag = this.settings.colors[id] || channel.color;
	const text = channel.group === 'chat' ? tag : channel.text || '#d9d5cb'; // tema: texto padrão do canal (o bloco claro é gerado em colorCss)
	return { tag, text };
};

ChatBox.tagLabel = id => (BY_ID[id] || BY_ID.system).tag;

/** Mesma cor, escura o bastante para ler no fundo claro (tema claro, épico 33). */
function forLight(hex) {
	const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex || '').trim());
	if (!m) return hex;
	let h = m[1].length === 3 ? m[1].replace(/./g, c => c + c) : m[1];
	let [r, g, b] = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
	const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
	const target = (max - min) < 0.12 ? 0.26 : 0.36;   // cinza vira texto escuro; cor vira a mesma cor mais escura
	if (l <= target) return hex;
	const k = target / l;
	[r, g, b] = [r, g, b].map(v => Math.round(Math.min(1, v * k) * 255));
	return '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('');
}

/** CSS das cores dos canais, posto em cada shadow root que mostra um log. Cor escolhida pelo jogador vale nos dois temas. */
function colorCss() {
	return CHANNELS.map(channel => {
		const { tag, text } = ChatBox.channelColors(channel.id);
		const own = Boolean(ChatBox.settings?.colors?.[channel.id]);
		const lt = own ? tag : forLight(tag), lx = own && channel.group === 'chat' ? text : forLight(text);
		return `.cl-row[data-ch="${channel.id}"]{--tag:${tag};--txt:${text}}`
			+ `:host([data-ui-theme="light"]) .cl-row[data-ch="${channel.id}"]{--tag:${lt};--txt:${lx}}`;
	}).join('\n');
}

function applyColorStyle(root) {
	if (!root) return;
	let style = root.querySelector('style[data-chat-colors]');
	if (!style) {
		style = document.createElement('style');
		style.dataset.chatColors = '1';
		root.appendChild(style);
	}
	style.textContent = colorCss();
}

/** `id`: aba cuja aparência vale nesta janela (a principal usa a aba encaixada ativa). */
function applyVars(host, id = ChatBox.activeTab) {
	if (!host) return;
	UiTheme.chatSurface(host); // tema próprio do chat (Esc → Aparência → Chat, #477)
	const s = ChatBox.tabSettings(id);
	host.style.setProperty('--cb-alpha', String(Math.max(0, Math.min(1, s.opacity))));
	host.style.setProperty('--cb-idle', String(Math.max(0, Math.min(1, s.idleOpacity))));
	host.style.setProperty('--chat-fs', `${Math.max(10, Math.min(20, Number(s.fontSize) || 13))}px`);
	host.style.setProperty('--send', sendColor());
}

/** Reaplica tudo que depende das configurações (janela, abas destacadas, linhas). */
ChatBox.applySettings = function applySettings({ rows = true } = {}) {
	_tabSettings.clear();
	applyVars(this._host);
	applyColorStyle(this._shadow);
	for (const [id, view] of views) {
		if (view.floating) {
			applyVars(view.floating._host, id);
			applyColorStyle(view.floating._shadow);
			view.floating.wake?.();
		}
		if (rows) view.log.refreshRows();
	}
	resetIdle();
};

/** Grava as configurações (chamado pela janela de configurações). */
ChatBox.saveSettings = function saveSettings() {
	_preferences.settings = { ...this.settings, colors: { ...this.settings.colors }, hidden: [...this.settings.hidden] };
	_preferences.layout = this.tabStore.toSnapshot();
	_preferences.save();
};

function sendColor() {
	const type = ChatBox.sendTo;
	const channel = type & ChatBox.TYPE.PARTY ? 'party' : type & ChatBox.TYPE.GUILD ? 'guild' : type & ChatBox.TYPE.CLAN ? 'clan' : 'local';
	return ChatBox.channelColors(channel).tag;
}

function sendLabel() {
	const type = ChatBox.sendTo;
	if (type & ChatBox.TYPE.PARTY) return 'Grupo';
	if (type & ChatBox.TYPE.GUILD) return 'Guilda';
	if (type & ChatBox.TYPE.CLAN) return 'Clã';
	return 'Local';
}

/* ------------------------------------------------------------------ */
/* Ocioso: a janela some e fica só o texto                              */
/* ------------------------------------------------------------------ */

function inputActive() {
	const input = $('.input');
	return !!input && input.style.display !== 'none';
}

function setIdle(idle) {
	const box = $('#chatbox');
	if (!box) return;
	box.classList.toggle('idle', idle);
}

function resetIdle(ms = IDLE_MS) {
	clearTimeout(_idleTimer);
	setIdle(false);
	if (!ChatBox.tabSettings(ChatBox.activeTab).idleFade) return;
	_idleTimer = setTimeout(() => {
		const searching = $('#chatbox')?.classList.contains('searching');
		if (!_hovered && !inputActive() && !searching && !ChatBoxSettings.isOpen) {
			setIdle(true);
			$('#chatbox')?.classList.remove('touched');
		} else resetIdle();
	}, ms);
}

/**
 * Toque (monitor touch, caneta): acende o chat como o hover do mouse, por mais tempo,
 * e marca .touched (pega e bordas de redimensionar maiores e visíveis).
 */
function bindTouchWake(box, wake) {
	const onTouch = () => {
		box.classList.add('touched');
		wake();
	};
	box.addEventListener('pointerdown', event => {
		if (event.pointerType && event.pointerType !== 'mouse') onTouch();
	}, true);
	box.addEventListener('touchstart', onTouch, { capture: true, passive: true });
}
ChatBox.bindTouchWake = bindTouchWake;

/**
 * O toque no chat fica no chat. O Core/Mobile.js escuta touchstart na janela e trata
 * como toque no chão (anda e cancela o toque) tudo que não for controle (botão, campo,
 * link...); as linhas do log são texto e o personagem andava. O host ganha
 * [data-ui-touch], que o chat.py põe no seletor de UI do Mobile.js: o toque vira toque
 * de interface (o navegador entrega como mouse, clique em item/nome continua valendo).
 * Não barrar os eventos de toque (#333): o Mobile.js atualiza Mouse.screen no touchmove
 * e o arrastar de janela do GUIComponent só termina no touchend da janela; sem eles a
 * janela não andava com o dedo e ficava presa ao mouse até o próximo clique.
 */
function keepTouches(host) {
	host?.setAttribute('data-ui-touch', '');
}
ChatBox.keepTouches = keepTouches;

/* ------------------------------------------------------------------ */
/* Mouse: partes interativas bloqueiam o mapa, o log deixa passar        */
/* ------------------------------------------------------------------ */

function guardPointer(element) {
	let saved = false;
	let inside = false;
	element.addEventListener('mouseenter', () => {
		if (inside) return;
		inside = true;
		saved = Mouse.intersect;
		if (saved) {
			Mouse.intersect = false;
			Cursor.setType(Cursor.ACTION.DEFAULT);
			EntityManager.setOverEntity(null);
		}
	});
	element.addEventListener('mouseleave', () => {
		if (!inside) return;
		inside = false;
		if (saved && !Session.FreezeUI) {
			Mouse.intersect = true;
			EntityManager.setOverEntity(null);
		}
	});
	element.addEventListener('mousedown', event => event.stopPropagation());
}
ChatBox.guardPointer = guardPointer;

/* ------------------------------------------------------------------ */
/* Init                                                                 */
/* ------------------------------------------------------------------ */

ChatBox.init = function init() {
	const root = _root();
	const box = root.querySelector('#chatbox');

	applyVars(this._host);
	applyColorStyle(this._shadow);
	box.style.width = `${clampW(_preferences.width)}px`;
	root.querySelector('.cb-body').style.height = `${clampH(_preferences.height)}px`;

	const hostRect = this._host.getBoundingClientRect();
	const bottom = Number.isFinite(_preferences.y) ? _preferences.y : Renderer.height;
	this._host.style.top = `${Math.max(0, Math.min(bottom - hostRect.height, Renderer.height - hostRect.height))}px`;
	this._host.style.left = `${Math.max(0, Math.min(_preferences.x, Renderer.width - hostRect.width))}px`;
	this.magnet.TOP = _preferences.magnet_top;
	this.magnet.BOTTOM = _preferences.magnet_bottom;
	this.magnet.LEFT = _preferences.magnet_left;
	this.magnet.RIGHT = _preferences.magnet_right;

	this.canStartDrag = () => !this.tabStore.locked;
	this.draggable('.cb-drag');

	for (const selector of ['.cb-head', '.cb-search', '.cb-foot', '.cb-rz']) root.querySelectorAll(selector).forEach(guardPointer);

	// Hover só do mouse: no toque, o navegador manda um mouseenter de compatibilidade
	// sem o mouseleave, e o chat ficaria aceso para sempre.
	box.addEventListener('pointerenter', event => {
		if (event.pointerType && event.pointerType !== 'mouse') return;
		_hovered = true;
		resetIdle();
	});
	box.addEventListener('pointerleave', event => {
		if (event.pointerType && event.pointerType !== 'mouse') return;
		_hovered = false;
		resetIdle();
	});
	bindTouchWake(box, () => resetIdle(TOUCH_IDLE_MS));
	keepTouches(this._host);
	// Botão direito no chat não gira a câmera.
	box.addEventListener('mousedown', event => {
		if (event.button === 2) event.stopPropagation();
	});

	bindInput(root);
	bindHeader(root);
	bindResize(root);

	restoreTabViews();
	applyMode();

	Commands.add('savechat', 'Saves current chat tab to txt file.', () => ChatBox.saveCurrentTabChat(), ['sc'], false);
};

function clampW(width) {
	return Math.round(Math.max(SIZE.minW, Math.min(SIZE.maxW, Number(width) || 560)));
}
function clampH(height) {
	return Math.round(Math.max(SIZE.minH, Math.min(SIZE.maxH, Number(height) || 196)));
}

/* ------------------------------------------------------------------ */
/* Entrada                                                              */
/* ------------------------------------------------------------------ */

function bindInput(root) {
	const inputChatbox = root.querySelector('.input-chatbox');
	const nickBox = root.querySelector('.input .username');

	nickBox.addEventListener('mousedown', function (event) {
		this.select();
		event.stopImmediatePropagation();
		event.preventDefault();
		this.focus();
	});
	nickBox.addEventListener('input', () => updateWhisperState());

	if (Configs.get('restoreChatFocus', false)) {
		inputChatbox.addEventListener('blur', () => {
			if (inputChatbox.dataset.skipRestoreFocus) {
				delete inputChatbox.dataset.skipRestoreFocus;
				return;
			}
			Events.setTimeout(() => {
				const active = KEYS.getDeepActiveElement();
				const inside = active && root.querySelector('#chatbox').contains(active);
				const isText = active && active.tagName && /input|select|textarea/i.test(active.tagName);
				if (!inside && !isText) inputChatbox.focus();
			}, 1000);
		});
	}

	_completer = new ChatCompleter({
		input: inputChatbox,
		anchor: root.querySelector('.cb-foot'),
		commands: COMMANDS,
		slash: () => Commands.list?.() || [],
		usage: _preferences.cmdUse || (_preferences.cmdUse = {}),
		onUsage: () => _preferences.save()
	});
	ChatBox.completer = _completer; // página de teste e AgentHook

	inputChatbox.addEventListener('click', () => setCaretToEnd(inputChatbox));
	inputChatbox.addEventListener('focus', () => {
		setCaretToEnd(inputChatbox);
		resetIdle();
	});
	inputChatbox.addEventListener('keydown', event => {
		if (extractChatMessage(inputChatbox).length < MAX_LENGTH) return true;
		const allowed = ['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown', 'Backspace', 'Delete', 'Enter', 'Insert', 'Home', 'End'];
		if (allowed.includes(event.key) || event.ctrlKey || event.altKey) return true;
		event.preventDefault();
		return false;
	});
	inputChatbox.addEventListener('paste', event => {
		event.preventDefault();
		const clipboard = event.clipboardData;
		let text = clipboard ? clipboard.getData('text/plain') : '';
		if (!text) return;
		text = text.replace(/ /g, ' ').replace(/[\r\n]+/g, ' ');
		const remaining = MAX_LENGTH - extractChatMessage(inputChatbox).length;
		if (remaining <= 0) return;
		document.execCommand('insertText', false, text.substr(0, remaining));
	});

	root.querySelectorAll('input[type=text]').forEach(input => {
		input.addEventListener('drop', onDropText);
		input.addEventListener('dragover', stopEvent);
	});

	root.querySelector('.cb-recent').addEventListener('click', event => openRecentWhispers(event));
	root.querySelector('.cb-target').addEventListener('click', event => openSendTarget(event));
	root.querySelector('.bmtoggle').addEventListener('click', () => ChatBox.setInputActive(true));
	updateTargetButton();
}

function updateTargetButton() {
	const button = $('.cb-target');
	if (!button) return;
	const whisper = !!$('.username')?.value.trim();
	button.textContent = whisper ? 'Sussurro' : sendLabel();
	const color = whisper ? ChatBox.channelColors('whisper').tag : sendColor();
	ChatBox._host?.style.setProperty('--send', color);
	for (const view of views.values()) view.floating?._host?.style.setProperty('--send', color);
}

function updateWhisperState() {
	updateTargetButton();
}

function openSendTarget(event) {
	const menu = globalThis.__popupMenu;
	if (!menu) return;
	const rect = event.currentTarget.getBoundingClientRect();
	const pick = (type, clearNick = true) => () => {
		if (clearNick) $('.username').value = '';
		ChatBox.sendTo = type;
		updateTargetButton();
		ChatBox.setInputActive(true);
	};
	const T = ChatBox.TYPE;
	const now = ChatBox.sendTo;
	menu.open(rect.left, rect.top - 4, [
		{ title: 'Enviar para' },
		{ label: 'Local', checked: !(now & (T.PARTY | T.GUILD | T.CLAN)), action: pick(T.PUBLIC) },
		{ label: 'Grupo', checked: !!(now & T.PARTY), action: pick(T.PARTY), hint: 'Atalho: escreva % antes da mensagem' },
		{ label: 'Guilda', checked: !!(now & T.GUILD), action: pick(T.GUILD), hint: 'Atalho: escreva $ antes da mensagem' },
		{ label: 'Clã', checked: !!(now & T.CLAN), action: pick(T.CLAN) },
		'-',
		{
			label: 'Sussurro…',
			action: () => {
				const nick = $('.username');
				nick.focus();
				nick.select();
			}
		}
	]);
}

function openRecentWhispers(event) {
	const menu = globalThis.__popupMenu;
	const names = _historyNickName.list;
	if (!menu) return;
	const rect = event.currentTarget.getBoundingClientRect();
	const entries = names.length
		? names.map(name => ({ label: name, action: () => ChatBox.whisperTo(name) }))
		: [{ label: 'Nenhum sussurro recente', disabled: true }];
	entries.push('-', { label: 'Limpar destinatário', action: () => ChatBox.whisperTo('') });
	menu.open(rect.left, rect.top - 4, [{ title: 'Sussurros recentes' }, ...entries]);
}

/** Abre a entrada pronta para sussurrar `name` ('' volta ao canal). */
ChatBox.whisperTo = function whisperTo(name) {
	const nick = $('.username');
	if (!nick) return;
	nick.value = name || '';
	updateTargetButton();
	this.setInputActive(true);
};

/* ------------------------------------------------------------------ */
/* Cabeçalho: abas, busca, botões                                       */
/* ------------------------------------------------------------------ */

function bindHeader(root) {
	root.querySelector('.cb-add').addEventListener('click', () => {
		if (ChatBox.tabStore.locked) return;
		if (ChatBox.tabCount >= MAX_TABS) {
			ChatBox.addText(`Limite de ${MAX_TABS} abas.`, ChatBox.TYPE.ERROR, ChatBox.FILTER.ERROR);
			return;
		}
		const id = ChatBox.addNewTab();
		if (id !== null) ChatBox.openTabSettings(id);
	});
	root.querySelector('.cb-gear').addEventListener('click', () => ChatBox.toggleChatBattleOption());
	root.querySelector('.cb-detach').addEventListener('click', () => ChatBox.detachTab(ChatBox.activeTab));
	root.querySelector('.cb-lock').addEventListener('click', () => ChatBox.setLocked(!ChatBox.tabStore.locked));
	root.querySelector('.cb-find').addEventListener('click', () => ChatBox.toggleSearch());
	root.querySelector('.cb-copy').addEventListener('click', () => ChatBox.copyTab(ChatBox.activeTab));
	root.querySelector('.cb-clear').addEventListener('click', event => ChatBox.clearTab(ChatBox.activeTab, event.currentTarget));
	root.querySelector('.cb-unsearch').addEventListener('click', () => ChatBox.toggleSearch(false));
	const query = root.querySelector('.cb-query');
	UiTheme.search(query, { clear: false }); // campo de busca do kit (#555); fechar a busca é o × ao lado
	query.addEventListener('input', () => runSearch());
	query.addEventListener('keydown', event => {
		if (event.key === 'Escape') {
			event.preventDefault();
			event.stopImmediatePropagation();
			ChatBox.toggleSearch(false);
		}
	});
}

function runSearch() {
	const view = views.get(ChatBox.activeTab);
	const query = $('.cb-query')?.value || '';
	if (!view) return;
	view.log.setQuery(query);
	const hits = query.trim() ? view.log.messages().filter(row => !row.classList.contains('cl-hide')).length : 0;
	$('.cb-hits').textContent = query.trim() ? `${hits} ${hits === 1 ? 'linha' : 'linhas'}` : '';
}

ChatBox.toggleSearch = function toggleSearch(open) {
	const box = $('#chatbox');
	if (!box) return;
	const show = open ?? !box.classList.contains('searching');
	box.classList.toggle('searching', show);
	$('.cb-find')?.classList.toggle('on', show);
	const query = $('.cb-query');
	if (show) {
		resetIdle();
		query.focus();
		query.select();
	} else {
		query.value = '';
		for (const view of views.values()) if (view.log.query) view.log.setQuery('');
		$('.cb-hits').textContent = '';
	}
};

function buildCaption(tab) {
	const caption = document.createElement('div');
	caption.className = 'cb-tab';
	caption.dataset.tab = tab.id;
	const name = document.createElement('span');
	name.className = 'cb-tname';
	name.textContent = tab.name;
	const badge = document.createElement('span');
	badge.className = 'cb-badge';
	caption.append(name, badge);
	caption.title = `${tab.name}: clique direito para opções, duplo clique para renomear`;
	caption.addEventListener('click', () => ChatBox.selectTab(tab.id));
	caption.addEventListener('dblclick', event => {
		event.stopPropagation();
		ChatBox.renameTab(tab.id);
	});
	caption.addEventListener('contextmenu', event => {
		event.preventDefault();
		event.stopPropagation();
		openTabMenu(event, tab.id);
	});
	bindReorder(caption, tab.id);
	return caption;
}

ChatBox.renameTab = function renameTab(id) {
	const view = views.get(id);
	const tab = this.tabStore.get(id);
	if (!view?.caption || !tab) return;
	const label = view.caption.querySelector('.cb-tname');
	const input = document.createElement('input');
	input.className = 'cb-rename';
	input.value = tab.name;
	input.maxLength = 24;
	label.replaceWith(input);
	input.focus();
	input.select();
	let done = false;
	const finish = commit => {
		if (done) return;
		done = true;
		if (commit) this.tabStore.rename(id, input.value);
		label.textContent = this.tabStore.get(id)?.name || label.textContent;
		input.replaceWith(label);
		view.floating?.setTitle?.(label.textContent);
		if (ChatBoxSettings.activeTab === id) ChatBoxSettings.updateTab(id);
		persistLayout();
	};
	input.addEventListener('blur', () => finish(true));
	input.addEventListener('mousedown', event => event.stopPropagation());
	input.addEventListener('keydown', event => {
		if (event.key === 'Enter' || event.key === 'Escape') {
			event.preventDefault();
			event.stopImmediatePropagation();
			finish(event.key === 'Enter');
		}
	});
};

function openTabMenu(event, id) {
	const menu = globalThis.__popupMenu;
	const tab = ChatBox.tabStore.get(id);
	if (!menu || !tab) return;
	const locked = ChatBox.tabStore.locked;
	const view = views.get(id);
	menu.open(event.clientX, event.clientY, [
		{ title: tab.name },
		{ label: 'Configurar aba…', action: () => ChatBox.openTabSettings(id) },
		{ label: 'Renomear', action: () => ChatBox.renameTab(id) },
		tab.location === 'docked'
			? { label: 'Destacar em janela', disabled: locked || ChatBox.tabStore.dockedOrder.length < 2, hint: locked ? 'Destrave o chat' : 'Precisa de outra aba encaixada', action: () => ChatBox.detachTab(id) }
			: { label: 'Encaixar de volta', disabled: locked, action: () => ChatBox.dockTab(id) },
		{ label: 'Limpar mensagens', action: () => view?.log.clear() },
		'-',
		{ label: 'Nova aba', disabled: locked || ChatBox.tabCount >= MAX_TABS, action: () => bindHeaderAdd() },
		{
			label: 'Excluir aba',
			danger: true,
			disabled: locked || (tab.location === 'docked' && ChatBox.tabStore.dockedOrder.length === 1),
			hint: locked ? 'Destrave o chat' : 'Precisa sobrar uma aba',
			action: () => ChatBox.removeTab(id)
		}
	]);
}

function bindHeaderAdd() {
	$('.cb-add')?.click();
}

function bindReorder(caption, id) {
	caption.addEventListener('pointerdown', event => {
		if (event.button !== 0 || ChatBox.tabStore.locked || ChatBox.tabs[id]?.location !== 'docked') return;
		if (event.target.closest('input')) return;
		const startX = event.clientX;
		const startY = event.clientY;
		let moved = false;
		const move = current => {
			if (!moved && Math.hypot(current.clientX - startX, current.clientY - startY) < 5) return;
			moved = true;
			caption.classList.add('dragging');
			// Arrastou para baixo, para fora do cabeçalho: destaca a aba.
			if (current.clientY - startY > 40 && ChatBox.tabStore.dockedOrder.length > 1) {
				stop();
				ChatBox.detachTab(id, { x: current.clientX - 40, y: current.clientY - 10 });
				return;
			}
			for (const other of ChatBox.tabStore.dockedOrder) {
				const element = views.get(other)?.caption;
				if (!element || other === id) continue;
				const rect = element.getBoundingClientRect();
				if (current.clientX >= rect.left && current.clientX <= rect.right) {
					ChatBox.tabStore.reorder(id, ChatBox.tabStore.dockedOrder.indexOf(other));
					layoutCaptions();
					break;
				}
			}
		};
		const stop = () => {
			caption.classList.remove('dragging');
			window.removeEventListener('pointermove', move);
			window.removeEventListener('pointerup', stop);
			window.removeEventListener('pointercancel', stop);
			window.removeEventListener('blur', stop);
			ChatBox.cancelTabGesture = null;
			if (moved) persistLayout();
		};
		ChatBox.cancelTabGesture?.();
		ChatBox.cancelTabGesture = stop;
		window.addEventListener('pointermove', move);
		window.addEventListener('pointerup', stop);
		window.addEventListener('pointercancel', stop);
		window.addEventListener('blur', stop);
	});
}

/** Põe as abas encaixadas na ordem do store. */
function layoutCaptions() {
	const strip = $('.cb-tabs');
	if (!strip) return;
	for (const id of ChatBox.tabStore.dockedOrder) {
		const caption = views.get(id)?.caption;
		if (caption) strip.appendChild(caption);
	}
}

function persistLayout() {
	_preferences.layout = ChatBox.tabStore.toSnapshot();
	_preferences.save();
}

ChatBox.setLocked = function setLocked(locked) {
	this.tabStore.locked = !!locked;
	if (locked) {
		this.cancelDrag?.();
		this.cancelResize?.();
		this.cancelTabGesture?.();
		for (const view of views.values()) view.floating?.cancelInteraction?.();
	}
	$('#chatbox')?.classList.toggle('locked', !!locked);
	const button = $('.cb-lock');
	if (button) {
		button.classList.toggle('on', !!locked);
		button.title = locked ? 'Destravar posição e tamanho' : 'Travar posição e tamanho';
	}
	for (const view of views.values()) view.floating?.setLocked?.(!!locked);
	persistLayout();
};

/* ------------------------------------------------------------------ */
/* Abas                                                                 */
/* ------------------------------------------------------------------ */

function createTabView(tab) {
	if (views.has(tab.id)) return views.get(tab.id);
	const log = new ChatLog(tab.id, ChatBox);
	const caption = buildCaption(tab);
	const view = { log, caption, floating: null };
	views.set(tab.id, view);
	if (tab.location === 'docked') {
		$('.cb-tabs').appendChild(caption);
		$('.contentwrapper').appendChild(log.element);
	}
	return view;
}

function restoreTabViews() {
	for (const tab of ChatBox.tabStore.list()) createTabView(tab);
	layoutCaptions();
	for (const tab of ChatBox.tabStore.list()) if (tab.location === 'floating') floatView(tab);
	if (!ChatBox.tabStore.dockedOrder.includes(ChatBox.tabStore.activeDockedId))
		ChatBox.tabStore.activeDockedId = ChatBox.tabStore.dockedOrder[0];
	ChatBox.switchTab(ChatBox.tabStore.activeDockedId, false);
	ChatBox.setLocked(ChatBox.tabStore.locked);
}

function initialFloatingGeometry(at) {
	const scale = ChatBox.scale || 1;
	if (at) return { x: Math.max(0, at.x), y: Math.max(0, at.y), ...FLOATING_SIZE.initial };
	const taken = Array.from(views.values(), view => view.floating?._host).filter(Boolean);
	let index = 0;
	while (taken.some(host => Math.abs(parseFloat(host.style.left) - (120 + index * 24) * scale) < 1)) index++;
	return { x: (120 + index * 24) * scale, y: (120 + index * 24) * scale, ...FLOATING_SIZE.initial };
}

function floatView(tab) {
	const view = views.get(tab.id);
	if (!view || view.floating) return;
	view.floating = createFloatingChatWindow({
		owner: ChatBox,
		tab,
		log: view.log,
		geometry: tab.geometry || initialFloatingGeometry(),
		onDock: () => ChatBox.dockTab(tab.id),
		onSettings: () => ChatBox.openTabSettings(tab.id),
		onCopy: () => ChatBox.copyTab(tab.id),
		onClear: button => ChatBox.clearTab(tab.id, button),
		onLock: () => ChatBox.setLocked(!ChatBox.tabStore.locked),
		onMenu: event => openTabMenu(event, tab.id),
		onGeometry: geometry => {
			ChatBox.tabStore.setGeometry(tab.id, geometry);
			persistLayout();
		},
		onDrop: event => {
			const head = $('.cb-head')?.getBoundingClientRect();
			if (head?.width && event.clientX >= head.left && event.clientX <= head.right && event.clientY >= head.top && event.clientY <= head.bottom)
				ChatBox.dockTab(tab.id);
		},
		isLocked: () => ChatBox.tabStore.locked
	});
	applyVars(view.floating._host, tab.id);
	applyColorStyle(view.floating._shadow);
	view.log.element.classList.add('active');
	view.log.relayout();
}

ChatBox.selectTab = function selectTab(id) {
	const tab = this.tabStore.get(id);
	if (!tab) return;
	this.tabStore.selectedId = tab.id;
	if (tab.location === 'docked') this.switchTab(tab.id);
	if (ChatBoxSettings.isOpen && ChatBoxSettings.activeTab !== tab.id) ChatBoxSettings.updateTab(tab.id);
};

ChatBox.switchTab = function switchTab(tabID, select = true) {
	tabID = Number(tabID);
	const tab = this.tabStore.get(tabID);
	if (!tab || tab.location !== 'docked') return;
	this.activeTab = tabID;
	if (select) this.tabStore.selectedId = tabID;
	for (const [id, view] of views) {
		const docked = this.tabs[id]?.location === 'docked';
		const on = id === tabID;
		view.caption.classList.toggle('on', docked && on);
		if (docked) view.log.element.classList.toggle('active', on);
		if (on) {
			view.unread = 0;
			view.mention = false;
			paintBadge(id);
			view.log.relayout();
		}
	}
	// Cada aba tem sua aparência (#768): a janela principal segue a aba ativa.
	applyVars(this._host);
	resetIdle();
	if ($('#chatbox')?.classList.contains('searching')) runSearch();
	persistLayout();
};

function paintBadge(id) {
	const view = views.get(id);
	const badge = view?.caption?.querySelector('.cb-badge');
	if (!badge) return;
	badge.textContent = view.unread ? (view.unread > 99 ? '99+' : String(view.unread)) : '';
	badge.classList.toggle('mention', !!view.mention);
}

ChatBox.addNewTab = function addNewTab(name, channels) {
	if (this.tabStore.locked) return null;
	const base = this.tabStore.get(this.tabStore.selectedId);
	const tab = this.tabStore.create({
		name: name || `Aba ${this.tabCount + 1}`,
		channels: channels || base?.channels || [],
		look: base?.look // aba nova nasce com a aparência da aba de onde saiu (#768)
	});
	if (!tab) return null;
	_tabSettings.delete(tab.id);
	createTabView(tab);
	this.switchTab(tab.id);
	return tab.id;
};

ChatBox.removeTab = function removeTab(id = this.activeTab) {
	id = Number(id);
	const tab = this.tabStore.get(id);
	if (!tab || this.tabStore.locked || (tab.location === 'docked' && this.tabStore.dockedOrder.length === 1)) return false;
	this.cancelTabGesture?.();
	if (ChatBoxSettings.activeTab === id) ChatBoxSettings.close?.();
	const view = views.get(id);
	if (view) {
		view.log.clear();
		view.log.element.remove();
		view.caption.remove();
		if (view.floating) {
			UIManager.removeComponent(view.floating);
		}
		views.delete(id);
	}
	this.tabStore.remove(id);
	this.switchTab(this.activeTab, false);
	return true;
};

ChatBox.detachTab = function detachTab(id, at) {
	id = Number(id);
	if (!this.tabStore.detach(id, initialFloatingGeometry(at))) return false;
	const view = views.get(id);
	view.caption.remove();
	view.caption.classList.remove('on');
	floatView(this.tabs[id]);
	this.switchTab(this.activeTab, false);
	return true;
};

ChatBox.dockTab = function dockTab(id) {
	id = Number(id);
	const view = views.get(id);
	if (!view?.floating || !this.tabStore.dock(id)) return false;
	UIManager.removeComponent(view.floating);
	view.floating = null;
	$('.contentwrapper').appendChild(view.log.element);
	layoutCaptions();
	this.switchTab(id);
	return true;
};

/** Configurações da aba ativa (abre/fecha). */
ChatBox.toggleChatBattleOption = function toggleChatBattleOption() {
	if (ChatBoxSettings.isOpen && ChatBoxSettings.activeTab === this.activeTab) {
		ChatBoxSettings.close();
		return;
	}
	this.openTabSettings(this.tabStore.selectedId ?? this.activeTab);
};

ChatBox.openTabSettings = function openTabSettings(id) {
	const tab = this.tabStore.get(id);
	if (!tab) return;
	ChatBoxSettings.open(tab.id);
};

/** Chamado pela janela de configurações quando os canais da aba mudam. */
ChatBox.setTabChannels = function setTabChannels(id, channels) {
	this.tabStore.setChannels(id, channels);
	persistLayout();
};

ChatBox.restoreDefaultTabs = function restoreDefaultTabs() {
	for (const [id, view] of [...views]) {
		view.log.clear();
		view.log.element.remove();
		view.caption.remove();
		if (view.floating) {
			UIManager.removeComponent(view.floating);
		}
		views.delete(id);
	}
	this.tabStore = ChatTabStore.defaults();
	_tabSettings.clear();
	restoreTabViews();
	persistLayout();
};

/* ------------------------------------------------------------------ */
/* Ciclo de vida                                                        */
/* ------------------------------------------------------------------ */

ChatBox.onAppend = function onAppend() {
	this.setInputActive(false);
	applyMode();
	for (const view of views.values()) {
		if (view.floating && !view.floating.__active) {
			view.floating.append();
			view.floating.restoreGeometry?.();
		}
		view.log.relayout();
	}
	resetIdle();
};

ChatBox.onRemove = function onRemove() {
	this.cancelDrag?.();
	this.cancelResize?.();
	this.cancelTabGesture?.();
	for (const view of views.values()) view.floating?.cancelInteraction?.();
	flushMessageBuffer();
	cancelMessageDelivery();
	clearTimeout(_idleTimer);
	savePosition();
	ChatBoxSettings.close?.();
	resetInput(_root());
};

function savePosition() {
	const host = ChatBox._host;
	if (!host) return;
	_preferences.y = (parseInt(host.style.top, 10) || 0) + host.getBoundingClientRect().height;
	_preferences.x = parseInt(host.style.left, 10) || 0;
	_preferences.width = clampW(parseFloat($('#chatbox')?.style.width));
	_preferences.height = clampH(parseFloat($('.cb-body')?.style.height));
	_preferences.mode = _mode;
	_preferences.magnet_top = ChatBox.magnet.TOP;
	_preferences.magnet_bottom = ChatBox.magnet.BOTTOM;
	_preferences.magnet_left = ChatBox.magnet.LEFT;
	_preferences.magnet_right = ChatBox.magnet.RIGHT;
	_preferences.layout = ChatBox.tabStore.toSnapshot();
	_preferences.save();
}

/** Saída para a seleção de personagem: o próximo começa sem as mensagens. */
ChatBox.clean = function clean() {
	cancelMessageDelivery();
	for (const view of views.values()) {
		view.log.clear();
		view.unread = 0;
		view.mention = false;
		paintBadge(view.log.tabId);
	}
	resetInput(_root());
	_historyMessage.clear();
	_historyNickName.clear();
};

function resetInput(root) {
	const input = root?.querySelector('.input-chatbox');
	if (input) input.innerHTML = '';
	const nick = root?.querySelector('.input .username');
	if (nick) nick.value = '';
	_historyMessage.rewind();
	_historyNickName.rewind();
	updateTargetButton();
}

/* ------------------------------------------------------------------ */
/* Teclado (regras do client original preservadas)                      */
/* ------------------------------------------------------------------ */

ChatBox.processBattleMode = function processBattleMode(keyId) {
	const battle = $('.battlemode');
	if ((battle && battle.style.display !== 'none') || KEYS.ALT || KEYS.SHIFT || KEYS.CTRL || (keyId >= KEYS.F1 && keyId <= KEYS.F24) || KEYS.INSERT) {
		return BattleMode.process(keyId);
	}
	return false;
};

ChatBox.onKeyDown = function onKeyDown(event) {
	const root = _root();
	const messageBox = root.querySelector('.input-chatbox');
	const nickBox = root.querySelector('.input .username');
	const activeElement = KEYS.getDeepActiveElement();
	const isChatInputFocused = activeElement === messageBox || activeElement === nickBox;
	const isOwnField = activeElement && root.contains(activeElement) && !isChatInputFocused;
	const isOtherTextInputFocused =
		activeElement &&
		!isChatInputFocused &&
		((activeElement.tagName && /input|select|textarea/i.test(activeElement.tagName)) || activeElement.isContentEditable);

	// Ctrl+F com o mouse sobre o chat ou digitando nele: busca na aba.
	if ((event.ctrlKey || KEYS.CTRL) && event.which === KEYS.F && (isChatInputFocused || _hovered)) {
		event.preventDefault();
		event.stopImmediatePropagation();
		this.toggleSearch(true);
		return false;
	}

	// Esc num campo nosso (busca, renomear): o EscapeRouter manda para cá e
	// barra o evento antes de chegar ao campo, então fechamos daqui.
	if (isOwnField && (event.key === 'Escape' || event.which === KEYS.ESCAPE)) {
		if (activeElement.matches('.cb-query')) this.toggleSearch(false);
		else activeElement.blur();
		event.stopImmediatePropagation();
		return false;
	}
	if (isOtherTextInputFocused || isOwnField) return true;

	switch (event.which) {
		default:
			if (isChatInputFocused) {
				if (event.which >= KEYS.F1 && event.which <= KEYS.F24) {
					if (event.which === KEYS.F11 || event.which === KEYS.F12) {
						event.preventDefault();
						return true;
					}
					this.processBattleMode(event.which);
					event.preventDefault();
					event.stopImmediatePropagation();
					return false;
				}
				if (event.getModifierState && event.getModifierState('AltGraph')) {
					event.stopImmediatePropagation();
					return true;
				}
				if (event.ctrlKey || KEYS.CTRL) {
					const editing = [KEYS.C, KEYS.V, KEYS.X, KEYS.A, KEYS.Z, KEYS.Y].includes(event.which);
					if (!editing) {
						if (this.processBattleMode(event.which)) {
							event.preventDefault();
							event.stopImmediatePropagation();
							return false;
						}
						event.preventDefault();
						return true;
					}
					event.stopImmediatePropagation();
					return true;
				}
				if (event.altKey || KEYS.ALT) {
					if (isComposedAltCharacter(event)) {
						event.stopImmediatePropagation();
						return true;
					}
					const editing = [KEYS.LEFT, KEYS.RIGHT, KEYS.UP, KEYS.DOWN, KEYS.BACKSPACE, KEYS.DELETE, KEYS.HOME, KEYS.END].includes(event.which);
					if (!editing) {
						if (this.processBattleMode(event.which)) {
							event.preventDefault();
							event.stopImmediatePropagation();
							return false;
						}
						event.preventDefault();
						return true;
					}
					event.stopImmediatePropagation();
					return true;
				}
				if (event.which === KEYS.ESCAPE || event.key === 'Escape') {
					if (activeElement === messageBox && _completer?.onEscape()) {
						event.stopImmediatePropagation();
						return false;
					}
					activeElement.dataset.skipRestoreFocus = '1';
					this.setInputActive(false);
					event.stopImmediatePropagation();
					return false;
				}
				// Tab no nome do sussurro: completa com um nome recente (#328); já completo ou
				// vazio, vai para a mensagem.
				if (event.key === 'Tab' && activeElement === nickBox) {
					event.preventDefault();
					event.stopImmediatePropagation();
					if (!completeNick(nickBox)) messageBox.focus();
					return false;
				}
				// Tab / Esc na lista de comandos (#328).
				if (activeElement === messageBox && _completer) {
					if (event.key === 'Tab' && _completer.onTab(event.shiftKey)) {
						event.preventDefault();
						event.stopImmediatePropagation();
						return false;
					}
					if (event.key === 'Tab') {
						event.preventDefault();
						event.stopImmediatePropagation();
						return false;
					}
				}
				event.stopImmediatePropagation();
				return true;
			}
			if (
				(event.target.tagName && !/input|select|textarea/i.test(event.target.tagName)) ||
				(event.which >= KEYS.F1 && event.which <= KEYS.F24) ||
				KEYS.ALT ||
				KEYS.SHIFT ||
				KEYS.CTRL
			) {
				if (this.processBattleMode(event.which)) {
					event.stopImmediatePropagation();
					return false;
				}
			}
			return true;

		case KEYS.UP:
			if (activeElement === messageBox && _completer?.isOpen) {
				_completer.move(-1);
				break;
			}
			if (!document.querySelector('#NpcMenu')) {
				if (activeElement === messageBox) {
					if (shouldLetChatInputHandleVerticalArrows(messageBox, 'up')) {
						event.stopImmediatePropagation();
						return true;
					}
					messageBox.innerHTML = _historyMessage.previous();
					setCaretToEnd(messageBox);
					break;
				}
				if (activeElement === nickBox) {
					nickBox.value = _historyNickName.previous();
					nickBox.select();
					updateTargetButton();
					break;
				}
			}
			return true;

		case KEYS.DOWN:
			if (activeElement === messageBox && _completer?.isOpen) {
				_completer.move(1);
				break;
			}
			if (!document.querySelector('#NpcMenu')) {
				if (activeElement === messageBox) {
					if (shouldLetChatInputHandleVerticalArrows(messageBox, 'down')) {
						event.stopImmediatePropagation();
						return true;
					}
					messageBox.innerHTML = _historyMessage.next();
					setCaretToEnd(messageBox);
					break;
				}
				if (activeElement === nickBox) {
					nickBox.value = _historyNickName.next();
					nickBox.select();
					updateTargetButton();
					break;
				}
			}
			return true;

		case KEYS.F10:
			this.updateHeight(false);
			break;

		case KEYS.ENTER: {
			if (activeElement && activeElement.tagName === 'BUTTON' && !root.contains(activeElement)) return true;
			if (document.querySelector('#NpcMenu, #NpcBox')) return true;
			if (activeElement === messageBox && _completer?.onEnter()) {
				event.stopImmediatePropagation();
				return false;
			}
			if (activeElement === messageBox || activeElement === nickBox) {
				this.submit();
				event.stopImmediatePropagation();
				return false;
			}
			this.setInputActive(true);
			event.stopImmediatePropagation();
			return false;
		}
	}

	event.stopImmediatePropagation();
	return false;
};

ChatBox.toggleChat = function toggleChat() {
	const messageBox = $('.input-chatbox');
	const activeElement = KEYS.getDeepActiveElement();
	if (activeElement?.tagName === 'INPUT' && activeElement !== messageBox) return true;
	if (document.querySelector('#NpcMenu, #NpcBox')) return true;
	messageBox.focus();
	this.submit();
};

/** Alterna entre a entrada de texto e o modo batalha (teclas viram atalhos). */
ChatBox.setInputActive = function setInputActive(active) {
	const input = $('.input');
	const battle = $('.battlemode');
	const message = $('.input-chatbox');
	const focused = KEYS.getDeepActiveElement();
	if (!active && focused && input?.contains(focused)) {
		if (focused === message) focused.dataset.skipRestoreFocus = '1';
		focused.blur();
		delete focused.dataset.skipRestoreFocus;
	}
	if (input) input.style.display = active ? 'flex' : 'none';
	if (battle) battle.style.display = active ? 'none' : 'block';
	if (active && _mode === 2) {
		_mode = 0;
		applyMode();
	}
	if (active && message) {
		message.focus();
		setCaretToEnd(message);
	}
	updateTargetButton();
	resetIdle();
};

/** Envia o que foi digitado. */
ChatBox.submit = function submit() {
	const input = $('.input');
	const $user = $('.input .username');
	const $text = $('.input-chatbox');
	const user = $user ? $user.value.trim() : '';
	const text = extractChatMessage($text).replace(/ /g, ' ').trim();

	if (!text.length) {
		this.setInputActive(input?.style.display === 'none');
		return;
	}
	if (user.length && text[0] !== '/') {
		this.PrivateMessageStorage.nick = user;
		this.PrivateMessageStorage.msg = text;
		_historyNickName.push(user);
		_historyNickName.previous();
	}
	_historyMessage.push(text);
	_completer?.record(text);
	_completer?.close();
	$text.innerHTML = '';
	if (text[0] === '/') {
		Commands.processCommand.call(this, text.substr(1));
		return;
	}
	this.onRequestTalk(user, text, ChatBox.sendTo);
};

/** Tab no campo de sussurro: completa com o nome recente mais novo que começa com o digitado. */
function completeNick(nickBox) {
	const typed = nickBox.value.slice(0, nickBox.selectionStart ?? nickBox.value.length).trim();
	if (!typed) return false;
	const lower = typed.toLowerCase();
	const names = [..._historyNickName.list].reverse();
	const found = names.find(name => name.toLowerCase().startsWith(lower) && name.length > typed.length);
	if (!found || nickBox.value === found) return false;
	nickBox.value = found;
	nickBox.setSelectionRange(found.length, found.length);
	updateTargetButton();
	return true;
}

function isComposedAltCharacter(event) {
	if (event.ctrlKey || event.metaKey || !event.key) return false;
	if (event.key === 'Dead') return true;
	if (event.key.length !== 1) return false;
	const match = /^(?:Key|Digit)(.)$/.exec(event.code || '');
	return !!match && event.key.toUpperCase() !== match[1];
}

function setCaretToEnd(el) {
	window.getSelection().collapse(el, el.childNodes.length);
}

function extractChatMessage(inputEl) {
	if (!inputEl) return '';
	const clone = inputEl.cloneNode(true);
	clone.querySelectorAll('span.item-link').forEach(el => {
		el.replaceWith(document.createTextNode(el.getAttribute('data-item') || el.dataset.item || ''));
	});
	return clone.textContent.replace(/ /g, ' ');
}

function shouldLetChatInputHandleVerticalArrows(inputEl, direction) {
	const sel = window.getSelection();
	if (!inputEl || !sel || sel.rangeCount < 1) return false;
	const range = sel.getRangeAt(0);
	const anchor = sel.anchorNode || range.startContainer;
	if (!anchor || (anchor !== inputEl && !inputEl.contains(anchor))) return false;
	if (!sel.isCollapsed) return true;
	const text = extractChatMessage(inputEl);
	if (text.indexOf('\n') === -1 && inputEl.scrollHeight <= inputEl.clientHeight + 1) return false;
	let caret;
	try {
		caret = range.getClientRects().length ? range.getClientRects()[0] : range.getBoundingClientRect();
	} catch (_e) {
		return true;
	}
	const box = inputEl.getBoundingClientRect();
	if (!caret || !box) return true;
	return direction === 'up' ? caret.top > box.top + 2 : caret.bottom < box.bottom - 2;
}

ChatBox.saveNickName = function saveNickName(pseudo) {
	_historyNickName.push(pseudo);
};

/* ------------------------------------------------------------------ */
/* Mensagens                                                            */
/* ------------------------------------------------------------------ */

const ITEM_LINK = /(<ITEMLINK>.*?<\/ITEMLINK>|<ITEML>.*?<\/ITEML>|<ITEM>.*?<\/ITEM>)/i;

ChatBox.escapeHTML = function escapeHTML(text) {
	return String(text).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
};

/** Mensagem recebida como HTML: cores tiradas, links de item clicáveis, o resto texto. */
ChatBox.messageToHTML = function messageToHTML(text) {
	return text
		.replace(/\^[0-9A-Fa-f]{6}/g, '')
		.split(ITEM_LINK)
		.map((part, i) => {
			if (!(i % 2)) return ChatBox.escapeHTML(part);
			const item = DB.parseItemLink(part);
			return `<span data-item="${ChatBox.escapeHTML(part)}" class="item-link">&lt;${ChatBox.escapeHTML(item.name)}&gt;</span>`;
		})
		.join('');
};

/** Forma da linha para as regras "esconder mensagens assim": números viram #. */
export function shapeOf(text) {
	return String(text || '').replace(/\d[\d.,]*/g, '#').replace(/\s+/g, ' ').trim().slice(0, 160);
}

function isHidden(message) {
	const rules = ChatBox.settings.hidden;
	if (!rules.length) return false;
	const shape = shapeOf(plainOf(message));
	return rules.some(rule => rule.shape === shape && (!rule.channel || rule.channel === message.channel));
}

/**
 * Acrescenta uma linha. `meta` (opcional) = { channel, kind: 'pickup', item, count }.
 */
ChatBox.addText = function addText(text, colorType, filterType, color, override, meta) {
	if (text == null) return;
	text = String(text);
	if (!override) text = text.replace(/\^[0-9A-Fa-f]{6}/g, '');
	const message = {
		text,
		colorType: colorType | 0,
		filterType: Number.isFinite(filterType) ? filterType : ChatBox.FILTER.PUBLIC_LOG,
		color: color || null,
		override: !!override,
		meta: meta && typeof meta === 'object' ? meta : null,
		time: Date.now(),
		myName: myName()
	};
	classify(message);
	if (message.colorType & ChatBox.TYPE.SELF && message.channel === 'local') message.self = true;
	if (!message.text && !message.meta?.item) return;
	if (isHidden(message)) return;
	queueChatMessage(message);
};

function queueChatMessage(message) {
	_buffer.push(message);
	if (_frame != null) return;
	const generation = _generation;
	_frame = requestAnimationFrame(() => {
		if (generation !== _generation) return;
		_frame = null;
		flushMessageBuffer();
	});
}

function cancelMessageDelivery() {
	_generation++;
	if (_frame != null) cancelAnimationFrame(_frame);
	_frame = null;
	for (const message of _buffer) if (message.exportUrl) ChatBox.releaseExport(message.exportUrl);
	_buffer = [];
}

function flushMessageBuffer() {
	const messages = _buffer;
	_buffer = [];
	if (!messages.length) return;
	for (const tab of ChatBox.tabStore.list()) {
		const view = views.get(tab.id);
		if (!view) continue;
		const mine = messages.filter(message => tab.channels.includes(message.channel) || message.forceTab === tab.id);
		if (!mine.length) continue;
		const rows = view.log.append(mine, MAX_MSG);
		const visible = tab.location === 'floating' || tab.id === ChatBox.activeTab;
		if (!visible && rows) {
			view.unread = (view.unread || 0) + rows;
			if (mine.some(message => message.mention || message.channel === 'whisper')) view.mention = true;
			paintBadge(tab.id);
		}
	}
	for (const message of messages) if (message.exportUrl) ChatBox.releaseExport(message.exportUrl);
	if (messages.some(message => message.mention || message.channel === 'whisper')) resetIdle();
}

/* ------------------------------------------------------------------ */
/* Ações das linhas (chamadas pelo ChatLog)                             */
/* ------------------------------------------------------------------ */

const exportOwners = new Map();
ChatBox.retainExport = url => url && exportOwners.set(url, (exportOwners.get(url) || 0) + 1);
ChatBox.releaseExport = url => {
	if (!url || !exportOwners.has(url)) return;
	const left = exportOwners.get(url) - 1;
	if (left > 0) exportOwners.set(url, left);
	else {
		exportOwners.delete(url);
		URL.revokeObjectURL(url);
	}
};

ChatBox.showItem = function showItem(item) {
	if (!item) return;
	if (globalThis.__itemSlot?.showInfo) {
		globalThis.__itemSlot.showInfo(item);
		return;
	}
	const info = UIManager.getComponent('ItemInfo');
	info.append();
	info.setItem(item);
};

/** Shift+clique num item: o link vai para a entrada. */
ChatBox.insertItemLink = function insertItemLink(item, link) {
	if (!item) return;
	const raw = link || DB.createItemLink(item);
	const name = DB.getItemName(item, { showItemOptions: false }).replace(/<[^>]*>/g, '');
	this.setInputActive(true);
	const box = $('.input-chatbox');
	box.insertAdjacentHTML('beforeend', `<span data-item="${this.escapeHTML(raw)}" class="item-link" contenteditable="false">&lt;${this.escapeHTML(name)}&gt;</span>&nbsp;`);
	box.focus();
	setCaretToEnd(box);
};

ChatBox.insertText = function insertText(text) {
	const input = $('.input-chatbox');
	if (!input) return;
	this.setInputActive(true);
	input.appendChild(document.createTextNode(text));
	input.focus();
	setCaretToEnd(input);
};

/** Copia texto. Promise<boolean>. Sem a API de área de transferência, usa um textarea. */
function copy(text) {
	const fallback = () => {
		const area = document.createElement('textarea');
		area.value = text;
		area.setAttribute('readonly', '');
		area.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
		document.body.appendChild(area);
		area.select();
		let ok = false;
		try {
			ok = document.execCommand('copy');
		} catch (_e) {
			ok = false;
		}
		area.remove();
		return ok;
	};
	try {
		if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text).then(() => true, () => fallback());
	} catch (_e) {
		/* cai no textarea */
	}
	return Promise.resolve(fallback());
}

/**
 * Limpa a aba. Com `button`, pede confirmação: o 1º clique deixa o botão vermelho por 3 s
 * e o 2º limpa (apagar mensagens com um clique sem querer é ruim quando se ia copiá-las).
 */
ChatBox.clearTab = function clearTab(id = this.activeTab, button = null) {
	const log = views.get(Number(id))?.log;
	if (!log) return;
	if (button && !button.classList.contains('confirm')) {
		button.classList.add('confirm');
		clearTimeout(button._confirmTimer);
		button._confirmTimer = setTimeout(() => button.classList.remove('confirm'), 3000);
		log.toast('Clique de novo para limpar');
		return;
	}
	if (button) {
		clearTimeout(button._confirmTimer);
		button.classList.remove('confirm');
	}
	const count = log.messages().length;
	log.clear();
	log.toast(count ? `Aba limpa (${count} ${count === 1 ? 'linha' : 'linhas'})` : 'A aba já estava vazia');
};

/**
 * Copia as mensagens da aba (para colar numa conversa, num bug...). Respeita a busca.
 * `onScreen`: só as linhas visíveis na área do log agora.
 */
ChatBox.copyTab = function copyTab(id = this.activeTab, { onScreen = false } = {}) {
	const log = views.get(Number(id))?.log;
	if (!log) return;
	const text = log.copyText({ onScreen });
	const lines = text ? text.split('\n').length : 0;
	if (!lines) {
		log.toast('Nada para copiar');
		return;
	}
	copy(text).then(ok => log.toast(ok ? `Copiado: ${lines} ${lines === 1 ? 'linha' : 'linhas'}` : 'Não deu para copiar'));
};

/** Menu do botão direito numa linha, num nome ou no fundo do log. */
ChatBox.openLineMenu = function openLineMenu(event, { name, row, message, log }) {
	const menu = globalThis.__popupMenu;
	if (!menu) return;
	const entries = [];
	const me = myName();
	if (name) {
		entries.push(
			{ title: name },
			{ label: 'Sussurrar', action: () => this.whisperTo(name) },
			name !== me && {
				label: 'Convidar para o grupo',
				disabled: !Session.hasParty || !Session.isPartyLeader,
				hint: 'Só o líder do grupo convida',
				action: () => import('Engine/MapEngine/Group.js').then(({ default: Group }) => Group.onRequestInvitation(0, name))
			},
			name !== me && { label: 'Adicionar amigo', action: () => import('Engine/MapEngine/Friends.js').then(({ default: Friends }) => Friends.addFriend(name)) },
			{ label: 'Copiar nome', action: () => copy(name) },
			name !== me && { label: 'Bloquear sussurros', danger: true, action: () => Commands.processCommand.call(this, `ex ${name}`) },
			'-'
		);
	}
	if (row && message) {
		const channel = BY_ID[message.channel] || BY_ID.system;
		entries.push({ label: 'Copiar mensagem', action: () => copy(row._plain || '') });
		if (channel.group === 'system' && !message.node) {
			entries.push({
				label: 'Esconder mensagens assim',
				hint: 'Some de todas as abas; desfaça nas configurações do chat',
				action: () => this.hideLike(message)
			});
		}
		entries.push('-');
	}
	const tabId = log?.tabId ?? this.activeTab;
	entries.push(
		{ label: 'Configurar aba…', action: () => this.openTabSettings(tabId) },
		{ label: 'Copiar a aba inteira', action: () => this.copyTab(tabId) },
		{ label: 'Copiar o que está na tela', action: () => this.copyTab(tabId, { onScreen: true }) },
		{ label: 'Buscar nesta aba', action: () => this.toggleSearch(true) },
		{
			label: 'Tamanho da letra',
			submenu: [11, 12, 13, 14, 16, 18].map(size => ({
				label: `${size} px`,
				checked: Number(this.tabSettings(tabId).fontSize) === size,
				action: () => this.setTabLook(tabId, 'fontSize', size)
			}))
		},
		{
			label: 'Mostrar horário',
			checked: !!this.tabSettings(tabId).timestamps,
			action: () => this.setTabLook(tabId, 'timestamps', !this.tabSettings(tabId).timestamps)
		},
		{ label: 'Limpar aba', action: () => log?.clear() }
	);
	menu.open(event.clientX, event.clientY, entries);
};

/** "Esconder mensagens assim": regra pela forma da linha (números ignorados). */
ChatBox.hideLike = function hideLike(message) {
	const shape = shapeOf(plainOf(message));
	if (!shape) return;
	if (!this.settings.hidden.some(rule => rule.shape === shape && rule.channel === message.channel)) {
		this.settings.hidden.push({ shape, channel: message.channel, sample: plainOf(message).slice(0, 120) });
		this.saveSettings();
	}
	for (const view of views.values())
		for (const row of view.log.messages()) if (row._message && isHidden(row._message)) row.remove();
	for (const view of views.values()) view.log.relayout();
	ChatBoxSettings.refresh?.();
};

/* ------------------------------------------------------------------ */
/* Altura (F10), tamanho e redimensionar                                */
/* ------------------------------------------------------------------ */

function applyMode() {
	const box = $('#chatbox');
	if (!box || !ChatBox._host) return;
	const bottom = ChatBox._host.getBoundingClientRect().bottom;
	box.classList.toggle('minimal', _mode === 1);
	ChatBox._host.style.visibility = _mode === 2 ? 'hidden' : '';
	// Mantém a base da janela no lugar (a janela cresce para cima).
	if (ChatBox._host.isConnected && bottom) {
		const scale = ChatBox.scale || 1;
		const top = parseFloat(ChatBox._host.style.top) || 0;
		const now = ChatBox._host.getBoundingClientRect().bottom;
		ChatBox._host.style.top = `${top + (bottom - now) / scale}px`;
	}
	for (const view of views.values()) view.log.relayout();
}

/** F10: normal -> só a entrada -> escondido -> normal. */
ChatBox.updateHeight = function updateHeight(alwaysVisible) {
	_mode = (_mode + 1) % 3;
	if (_mode === 2 && alwaysVisible) _mode = 0;
	applyMode();
	_preferences.mode = _mode;
	_preferences.save();
};

function bindResize(root) {
	const box = root.querySelector('#chatbox');
	const body = root.querySelector('.cb-body');
	let stop = () => {};
	ChatBox.cancelResize = () => stop();
	root.querySelectorAll('.cb-rz').forEach(handle => {
		handle.addEventListener('mousedown', event => event.stopPropagation());
		handle.addEventListener('pointerdown', event => {
			if (event.button !== 0 || ChatBox.tabStore.locked) return;
			event.preventDefault();
			event.stopPropagation();
			try {
				handle.setPointerCapture(event.pointerId);
			} catch (_e) {
				/* ponteiro já solto: segue sem captura */
			}
			const dir = handle.dataset.rz;
			const scale = ChatBox.scale || 1;
			const host = ChatBox._host;
			// Escala real na tela, medida (UIScale do chat x qualquer ampliação acima
			// dele): o mouse anda em pixels de tela e a largura é em pixels da janela.
			const rect = box.getBoundingClientRect();
			const sx = rect.width / box.offsetWidth || scale;
			const sy = rect.height / box.offsetHeight || scale;
			const start = {
				x: event.clientX,
				y: event.clientY,
				width: box.offsetWidth,
				height: body.offsetHeight,
				bottom: host.getBoundingClientRect().bottom,
				right: host.getBoundingClientRect().right
			};
			box.classList.add('resizing');
			handle.classList.add('on');
			const move = current => {
				const dx = (current.clientX - start.x) / sx;
				const dy = (current.clientY - start.y) / sy;
				if (dir.includes('n')) body.style.height = `${clampH(start.height - dy)}px`;
				if (dir.includes('e') || dir.includes('w'))
					box.style.width = `${clampW(start.width + (dir.includes('w') ? -dx : dx))}px`;
				// Base (e, puxando pela esquerda, a borda direita) ficam onde estavam:
				// corrige pela posição medida, em unidades de left/top (tela / (sx / scale)).
				const now = host.getBoundingClientRect();
				if (dir.includes('n')) host.style.top = `${(parseFloat(host.style.top) || 0) + ((start.bottom - now.bottom) * scale) / sy}px`;
				if (dir.includes('w')) host.style.left = `${(parseFloat(host.style.left) || 0) + ((start.right - now.right) * scale) / sx}px`;
				for (const view of views.values()) if (!view.floating) view.log.relayout();
			};
			stop = () => {
				box.classList.remove('resizing');
				handle.classList.remove('on');
				window.removeEventListener('pointermove', move);
				window.removeEventListener('pointerup', stop);
				window.removeEventListener('pointercancel', stop);
				window.removeEventListener('blur', stop);
				stop = () => {};
				savePosition();
			};
			window.addEventListener('pointermove', move);
			window.addEventListener('pointerup', stop);
			window.addEventListener('pointercancel', stop);
			window.addEventListener('blur', stop);
		});
	});
}

ChatBox.onDragStop = function onDragStop() {
	savePosition();
};

/** Mantido por compatibilidade: a letra agora vem das configurações. */
ChatBox.applyFontScale = function applyFontScale() {
	applyVars(this._host);
};

ChatBox.onScale = function onScale() {
	for (const view of views.values()) view.log.relayout();
};

/* ------------------------------------------------------------------ */
/* Exportar a aba (/savechat)                                           */
/* ------------------------------------------------------------------ */

ChatBox.saveCurrentTabChat = function saveCurrentTabChat() {
	const id = this.tabStore.selectedId ?? this.activeTab;
	const view = views.get(id);
	const tab = this.tabStore.get(id);
	if (!view || !tab) return;
	const now = new Date();
	const stamp = `${now.toLocaleDateString('pt-BR')} ${now.toLocaleTimeString('pt-BR')}`;
	const lines = view.log
		.messages()
		.map(row => {
			const message = row._message || {};
			const channel = BY_ID[message.channel] || BY_ID.system;
			const time = row.querySelector('.cl-time')?.textContent || '';
			const count = row._count > 1 ? ` (×${row._count})` : '';
			return `<div><span style="color:#888">${time}</span> <b style="color:${this.channelColors(channel.id).tag}">[${this.escapeHTML(channel.tag)}]</b> ${this.escapeHTML(row._plain || '')}${count}</div>`; // tema: arquivo exportado, página própria
		})
		.join('');
	const html = `<html><head><meta charset="utf-8"><title>Chat ${this.escapeHTML(tab.name)}</title><style>body{background:#151517;color:#ddd;font:13px Segoe UI,Arial}</style></head><body>${lines}</body></html>`; // tema: arquivo exportado, página própria
	const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
	const node = document.createElement('span');
	node.append(`Histórico da aba ${tab.name} (${stamp}): `);
	const link = document.createElement('a');
	link.style.color = 'var(--ui-zeny)';
	link.download = `Chat ${tab.name} ${stamp.replace(/[/:]/g, '-')}.html`;
	link.href = url;
	link.target = '_blank';
	link.textContent = 'clique para salvar';
	node.appendChild(link);
	queueChatMessage({ node, exportUrl: url, channel: 'system', forceTab: id, time: Date.now(), text: node.textContent });
	this.retainExport(url);
};

/* ------------------------------------------------------------------ */
/* Arrastar texto para a entrada                                        */
/* ------------------------------------------------------------------ */

function onDropText(event) {
	event.stopImmediatePropagation();
	event.preventDefault();
	let data;
	try {
		data = JSON.parse(event.dataTransfer.getData('Text'));
	} catch (_e) {
		return;
	}
	if (data.type === 'item') return;
	event.currentTarget.value = data;
}

function stopEvent(event) {
	event.stopImmediatePropagation();
	event.preventDefault();
}

// Link de item fora do shadow root (compatibilidade com janelas antigas).
document.addEventListener('click', event => {
	const link = event.target.closest?.('.item-link');
	if (!link || link.closest('.input-chatbox')) return;
	const item = DB.parseItemLink(link.dataset.item);
	if (!item) return;
	ChatBox.showItem(item);
});

ChatBox.stripTags = stripTags;

export default UIManager.addComponent(ChatBox);
