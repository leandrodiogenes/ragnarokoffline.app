// Windows of a plugin's own (api.ui.window), the client's item tables
// (api.items), and answers from the server (api.server.request).
//
// A window is the plugin's to fill: a titled, draggable frame in the game's
// style, whose body is an element in its own shadow root, so a mod's CSS and
// the game's never touch. Its position is remembered, and typing in it does
// not walk the character.
//
// A server request is an @command the mod's own NPC script (bindatcmd) or a
// C++ module (ui_reply) answers. Since épico 53 it travels by our own packets
// (the "packet bridge" below): the request whole, up to ~32 KB, and the answer
// whole. The chat form described here is what the server still writes, and
// the fallback when the bridge is off. Guide for new windows:
// ro-source/UI-PADROES.md -> "Falar com o servidor". Server scripts answer
// with dispbottom lines:
//
//     @@reply <id> <part>/<parts> <text>
//
// dispbottom lines reach the chat box with no "Name :" in front, so nobody can
// forge one by talking. The lines are gathered here, joined, and handed to the
// waiting request; they never show in chat.
//
// A script can also speak first, without being asked -- an NPC opening a
// mod's window, say:
//
//     @@event <command> <text>
//
// That goes to every plugin as the client event 'server:event'.

import ChatBox from 'UI/Components/ChatBox/ChatBox.js';
import Client from 'Core/Client.js';
import Mouse from 'Controls/MouseEventHandler.js';
import DB from 'DB/DBManager.js';
import ItemTable from 'DB/Items/ItemTable.js';
import Session from 'Engine/SessionStorage.js';
import EntityManager from 'Renderer/EntityManager.js';
import Network from 'Network/NetworkManager.js';
import PACKET from 'Network/PacketStructure.js';
import MapRenderer from 'Renderer/MapRenderer.js';

// ---------------------------------------------------------------------------
// Windows
// ---------------------------------------------------------------------------

const STYLE = `
:host { position: fixed; z-index: 9000; font: calc(var(--ui-fs) - 1px)/1.4 var(--ui-font); color: var(--ui-tx); }
.frame { display: flex; flex-direction: column; width: 100%; height: 100%; background: var(--ui-panel);
	border: 1px solid var(--ui-ac); border-radius: 4px; box-shadow: 0 4px 18px rgba(0,0,0,.35); overflow: hidden; }
.title { display: flex; align-items: center; gap: 6px; height: 22px; padding: 0 4px 0 8px; cursor: move; user-select: none;
	background: var(--ui-line); border-bottom: 1px solid var(--ui-line-2); color: var(--ui-ac); font-weight: bold; }
.title span { flex: 1; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.close { width: 16px; height: 16px; border: 1px solid var(--ui-ac); border-radius: 3px; background: var(--ui-panel); color: var(--ui-ac);
	font: bold calc(var(--ui-fs) - 2px)/14px var(--ui-font); text-align: center; cursor: pointer; padding: 0; }
.close:hover { filter: var(--ui-hov-f); background: var(--ui-panel); }
.body { flex: 1; overflow: auto; position: relative; }
.grip { position: absolute; right: 0; bottom: 0; width: 12px; height: 12px; cursor: nwse-resize; }
`;

const open = new Set();
export function openWindows() { return [...open]; }

/**
 * @param {string} plugin - the plugin's name, for remembering positions
 * @param {object} spec - { id, title, width, height, resizable } (checked by ExtensionRuntime)
 * @param {object} deps - { suspendInput(): release, load(key), save(key, value) }
 */
export function createWindow(plugin, spec, deps) {
	const key = `window:${spec.id}`;
	const saved = deps.load(key) || {};
	const host = document.createElement('div');
	host.dataset.plugin = plugin;
	host.dataset.window = spec.id;
	const root = host.attachShadow({ mode: 'open' });
	root.innerHTML = `<style>${STYLE}</style><div class="frame"><div class="title"><span></span><button class="close" title="Close">×</button></div><div class="body"></div>${spec.resizable ? '<div class="grip"></div>' : ''}</div>`;
	const title = root.querySelector('.title span');
	const body = root.querySelector('.body');
	title.textContent = spec.title;

	let width = saved.width || spec.width, height = saved.height || spec.height;
	let left = saved.left ?? Math.max(10, (innerWidth - width) / 2), top = saved.top ?? Math.max(10, (innerHeight - height) / 3);
	const place = () => {
		left = Math.min(Math.max(0, left), Math.max(0, innerWidth - 60));
		top = Math.min(Math.max(0, top), Math.max(0, innerHeight - 24));
		Object.assign(host.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
	};
	const remember = () => deps.save(key, { left, top, width, height });
	place();

	// Drag by the title bar, resize by the corner.
	const drag = (event, onMove) => {
		event.preventDefault();
		const start = { x: event.clientX, y: event.clientY, left, top, width, height };
		const move = e => { onMove(e.clientX - start.x, e.clientY - start.y, start); place(); };
		const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); remember(); };
		addEventListener('pointermove', move);
		addEventListener('pointerup', up);
	};
	root.querySelector('.title').addEventListener('pointerdown', event => {
		if (event.target.closest('.close')) return;
		drag(event, (dx, dy, s) => { left = s.left + dx; top = s.top + dy; });
	});
	root.querySelector('.grip')?.addEventListener('pointerdown', event => drag(event, (dx, dy, s) => {
		width = Math.max(160, s.width + dx);
		height = Math.max(100, s.height + dy);
	}));

	// Typing in the window must not walk the character or fire shortcuts.
	let release = null;
	root.addEventListener('focusin', event => {
		if (!release && event.target.matches?.('input, textarea, select, [contenteditable]')) release = deps.suspendInput();
	});
	root.addEventListener('focusout', () => { release?.(); release = null; });
	for (const type of ['keydown', 'keyup', 'keypress']) root.addEventListener(type, event => event.stopPropagation());

	// Clicking in the window must not walk the character either. The map reads
	// every click on the page and acts on it while Mouse.intersect is set, so
	// the pointer over the window clears it, as the client's own windows do
	// (GUIComponent's MouseMode.STOP), and leaving or closing puts it back.
	let covering = false;
	const uncover = () => {
		if (!covering) return;
		covering = false;
		if (!Session.FreezeUI) Mouse.intersect = true;
		EntityManager.setOverEntity(null);
	};
	host.addEventListener('mouseenter', () => {
		if (covering || !Mouse.intersect) return;
		covering = true;
		Mouse.intersect = false;
		EntityManager.setOverEntity(null);
	});
	host.addEventListener('mouseleave', uncover);

	const closers = new Set();
	const escapes = new Set();
	let visible = false;
	const hide = () => {
		if (!visible) return;
		visible = false;
		open.delete(entry);
		host.remove();
		uncover();
		release?.(); release = null;
		for (const fn of closers) { try { fn(); } catch (error) { console.error(error); } }
	};
	root.querySelector('.close').addEventListener('click', hide);
	const entry = { host, isOpen: () => visible, close(event) {
		for (const fn of [...escapes].reverse()) {
			if (fn(event) === true) return;
		}
		hide();
	} };

	return {
		body,
		show() { if (!visible) { visible = true; document.body.appendChild(host); open.add(entry); place(); } },
		hide,
		toggle() { if (visible) hide(); else this.show(); },
		isOpen: () => visible,
		setTitle(text) { title.textContent = String(text).slice(0, 80); },
		onClose(fn) { closers.add(fn); return () => closers.delete(fn); },
		onEscape(fn) { escapes.add(fn); return () => escapes.delete(fn); },
		destroy() { hide(); closers.clear(); escapes.clear(); },
	};
}

// ---------------------------------------------------------------------------
// Items, from the client's own tables (what the game shows)
// ---------------------------------------------------------------------------

function itemSummary(id) {
	const info = DB.getItemInfo(id);
	if (!info || !info.identifiedDisplayName) return null;
	const description = info.identifiedDescriptionName;
	return {
		id,
		name: info.identifiedDisplayName,
		description: (Array.isArray(description) ? description.join('\n') : description || '').replace(/\^[0-9a-fA-F]{6}/g, ''),
		slots: Number(info.slotCount) || 0,
	};
}

/** Items whose name contains `text` (case-insensitive), or whose id is it. */
export function searchItems(text, limit = 50) {
	const query = String(text || '').trim().toLowerCase();
	if (!query) return [];
	const out = [];
	if (/^\d+$/.test(query)) {
		const exact = itemSummary(Number(query));
		if (exact) out.push(exact);
	}
	for (const key of Object.keys(ItemTable)) {
		if (out.length >= limit) break;
		const name = ItemTable[key]?.identifiedDisplayName;
		if (typeof name === 'string' && name.toLowerCase().includes(query)) {
			const item = itemSummary(Number(key));
			if (item && !out.some(o => o.id === item.id)) out.push(item);
		}
	}
	return out;
}

export function item(id) {
	return Number.isInteger(id) ? itemSummary(id) : null;
}

/** An item's icon as a URL an <img> can show, or null. */
export function itemIcon(id) {
	return new Promise(resolve => {
		const info = Number.isInteger(id) ? DB.getItemInfo(id) : null;
		if (!info || !info.identifiedResourceName) return resolve(null);
		Client.loadFile(`${DB.INTERFACE_PATH}item/${info.identifiedResourceName}.bmp`, url => resolve(url || null), () => resolve(null));
	});
}

// ---------------------------------------------------------------------------
// Server requests
// ---------------------------------------------------------------------------

const REPLY = /^@@reply (\d+) (\d+)\/(\d+) ?([\s\S]*)$/;
const EVENT = /^@@event ([a-z][a-z0-9_]{1,23})(?: ([\s\S]*))?$/;
// id -> { command, op, via, sent, parts: [], chunks: [], resolve, reject, timer, send, line }
const pending = new Map();
let nextId = 1;
let installed = false;
let onServerEvent = null;

// ---------------------------------------------------------------------------
// Packet bridge (épico 53, #773). Server side: third-party/midgard/.../ponte.hpp.
//
// The same request in a packet of our own, answered by whole packets (60 KB
// each, more with the "continues" flag) instead of 180-byte @@reply lines
// through the chat box:
//
//     0x0CF0 CZ_UI_REQUEST  W id, W len, L req, char cmd[24], body (UTF-8)
//     0x0CF1 ZC_UI_REPLY    W id, W len, L req, B flags (1 more, 2 error), B code, body
//     0x0CF2 ZC_UI_EVENT    W id, W len, char cmd[24], body   (instead of @@event, #774)
//
// Neither side may send a packet the other does not know: rAthena drops the
// connection on one, and roBrowser swallows everything buffered after an id
// it has no length for. So the client first asks by chat, `@ponteui <id>
// hello`; an old server never answers and every window stays on the chat. A
// new one answers `1|*` (every command; `1|a,b` names them) or `off`. Those
// commands then go by packet; one the server has switched off answers "not
// let through" and goes again by chat. The server answers by packet only a
// request that came by packet (an NPC's @@reply lines are joined there), and
// sends every @@event of this connection as 0x0CF2. A reconnect forgets all of
// it. A reply that still comes back by chat is taken just the same.
// ---------------------------------------------------------------------------

const UI_REQUEST = 0x0cf0, UI_REPLY = 0x0cf1, UI_EVENT = 0x0cf2;
const CMD_LEN = 24;
const MAX_REQUEST = 32000;          // the server reads up to 32 KB per packet once the handshake is done
const HELLO_MS = 3000;
const HELLO_TRIES = 5;              // an old server never answers: then this connection stays on the chat
const FLAG_MORE = 1, FLAG_ERROR = 2;
const CODE_NOT_ALLOWED = 2, CODE_OFF = 4;
const utf8 = new TextEncoder();
const fromUtf8 = new TextDecoder('utf-8');
// commands: what the server lets through ('*' = all, #774); denied: refused since (switched off one by one).
const bridge = { state: 'unknown', commands: new Set(), denied: new Set(), at: 0, tries: 0, log: [], events: {} };
// For tools/perf/ondecai.mjs and the game-access tool: read-only view of the bridge.
// limit(cmd) is for the windows (#775): how many UTF-8 bytes of text one request to `cmd` may carry right now.
globalThis.__ponte = {
	get state() { return bridge.state; },
	get commands() { return [...bridge.commands]; },
	get log() { return bridge.log.slice(); },
	get events() { return JSON.parse(JSON.stringify(bridge.events)); },  // { name: { pacote, chat } }
	limit: command => requestLimit(command),
};

const byPacket = command => bridge.state === 'on' && (bridge.commands.has('*') || bridge.commands.has(command))
	&& !bridge.denied.has(command);

/**
 * How many UTF-8 bytes of `text` one request to `command` may carry now: ~32 KB by packet, and by chat what is left of
 * the 254 bytes rAthena reads after "Name : " (the command, a request id of up to 10 digits and two spaces).
 * A window that splits a list asks this right before each request (#775/#776); before the handshake it is the chat's.
 */
export function requestLimit(command) {
	return byPacket(command) ? MAX_REQUEST - 8 - CMD_LEN : Math.max(0, 254 - utf8.encode(`@${command}`).length - 12);
}

// t: quando terminou (performance.now, ms); err: o pedido falhou (timeout, recusado, fora do jogo). Falha também entra no
// registro para dar para montar a linha do tempo de uma tela que demorou (#946).
function record(request, bytes, err) {
	const now = performance.now();
	bridge.log.push({ cmd: request.command, op: request.op, via: request.via, ms: Math.round(now - request.sent),
		pieces: request.via === 'pacote' ? request.chunks.length : request.parts.length, bytes, t: Math.round(now), ...(err ? { err } : {}) });
	if (bridge.log.length > 200) bridge.log.shift();
}

function finish(id, request, text, bytes) {
	clearTimeout(request.timer);
	pending.delete(id);
	record(request, bytes);
	request.resolve(text);
}

function PONTE_ZC_UI_REPLY(fp, end) {
	this.req = fp.readULong();
	this.flags = fp.readUChar();
	this.code = fp.readUChar();
	const at = fp.tell(), n = Math.max(0, end - at);
	// The reader's buffer is reused for the next packet: keep a copy.
	this.body = new Uint8Array(fp.view.buffer, fp.view.byteOffset + at, n).slice();
}
PONTE_ZC_UI_REPLY.size = -1;

function PONTE_ZC_UI_EVENT(fp, end) {
	this.command = fp.readString(CMD_LEN);
	const at = fp.tell(), n = Math.max(0, end - at);
	this.text = fromUtf8.decode(new Uint8Array(fp.view.buffer, fp.view.byteOffset + at, n));
}
PONTE_ZC_UI_EVENT.size = -1;

/** The request as sendPacket wants it: build() -> { buffer, view } (the zone encryption rewrites the id). */
function PONTE_CZ_UI_REQUEST(id, command, body) {
	this.id = id; this.command = command; this.body = body;
}
PONTE_CZ_UI_REQUEST.prototype.build = function () {
	const cmd = utf8.encode(this.command).subarray(0, CMD_LEN - 1);
	const len = 8 + CMD_LEN + this.body.length;
	const buffer = new ArrayBuffer(len), view = new DataView(buffer), bytes = new Uint8Array(buffer);
	view.setUint16(0, UI_REQUEST, true);
	view.setUint16(2, len, true);
	view.setUint32(4, this.id, true);
	bytes.set(cmd, 8);
	bytes.set(this.body, 8 + CMD_LEN);
	return { buffer, view };
};

function onReply(pkt) {
	const request = pending.get(pkt.req);
	if (!request) return;  // late (timed out) or not ours
	request.chunks.push(pkt.body);
	if (pkt.flags & FLAG_MORE) return;
	const size = request.chunks.reduce((sum, c) => sum + c.length, 0);
	const all = new Uint8Array(size);
	let at = 0;
	for (const c of request.chunks) { all.set(c, at); at += c.length; }
	const text = fromUtf8.decode(all);
	if (!(pkt.flags & FLAG_ERROR)) { finish(pkt.req, request, text, size); return; }
	// Not let through (or the bridge was switched off): the same request again, by chat.
	if (pkt.code === CODE_NOT_ALLOWED || pkt.code === CODE_OFF) {
		if (pkt.code === CODE_OFF) bridge.state = 'off';
		bridge.denied.add(request.command);
		request.via = 'chat'; request.chunks = [];
		if (request.send(request.line)) return;
	}
	clearTimeout(request.timer);
	pending.delete(pkt.req);
	record(request, 0, `recusado ${pkt.code}`);
	request.reject(new Error(`@${request.command}: ${text || 'a ponte por pacote recusou o pedido'} (código ${pkt.code})`));
}

function countEvent(name, via) {
	const e = bridge.events[name] ||= { pacote: 0, chat: 0 };
	e[via]++;
}

// ---------------------------------------------------------------------------
// Map loading (#946). From the map change (ZC_NPCACK_MAPMOVE -> MapRenderer.setMap) until the client sends
// CZ_NOTIFY_ACTORINIT, rAthena ignores every packet from this player (clif_parse: sd->prev == nullptr). The client
// even re-opens the windows (and they ask the server) BEFORE it sends that packet. A request sent in that gap never
// got an answer and the window waited the whole timeout (15-20 s). Now: requests made meanwhile wait and go right
// after CZ_NOTIFY_ACTORINIT; the ones already out when the map changed and still unanswered (the server most likely
// threw them away) get a short timeout once the map is loaded, so the window asks again in seconds, not in 20.
// They are not sent again by themselves: one that did run (a slow NPC) must not run twice.
// ---------------------------------------------------------------------------
const WARPED_MS = 4000;
let mapLoading = false;
let held = [];
function onMapChanging() {
	mapLoading = true;
	for (const request of pending.values()) if (!request.chunks.length && !request.parts.length) request.warped = true;
}
function onMapLoaded() {
	mapLoading = false;
	for (const request of pending.values()) {
		if (!request.warped) continue;
		request.warped = false;
		const left = request.timeout - (performance.now() - request.sent);
		if (left > WARPED_MS) { clearTimeout(request.timer); request.timer = setTimeout(request.expire, WARPED_MS); }
	}
	const list = held;
	held = [];
	for (const fn of list) fn();
}

function resetBridge() {
	bridge.state = 'unknown';
	bridge.commands = new Set();
	bridge.denied = new Set();
	bridge.tries = 0;
}

/** Asks the server once per connection whether it takes the packet; never waits for the answer. */
function ensureBridge(send) {
	if (bridge.state === 'on' || bridge.state === 'off' || bridge.state === 'asking') return;
	if (++bridge.tries > HELLO_TRIES) { bridge.state = 'off'; return; }
	bridge.state = 'asking';
	bridge.at = performance.now();
	// Requests made meanwhile wait for this (request()): the login's big catalogues then go by packet too.
	bridge.wait = chatRequest('ponteui', 'hello', HELLO_MS, send).then(text => {
		if (bridge.state !== 'asking') return;  // reconnected meanwhile
		const [version, list] = String(text).split('|');
		if (version === '1') {
			bridge.commands = new Set((list || '').split(',').filter(Boolean));
			bridge.state = 'on';
		} else {
			bridge.state = 'off';
		}
	}, err => {
		if (bridge.state !== 'asking') return;
		// Not in game yet (the login asks before the character exists): not a try, and the next request asks again.
		if (err?.message === 'not in game') { bridge.state = 'unknown'; bridge.tries--; return; }
		bridge.state = 'failed';
		bridge.at = performance.now();
	});
}

// dispbottom arrives as the player's own speech (ZC_NPC_CHAT, or
// ZC_NOTIFY_PLAYERCHAT without a colour), and the client draws it in a bubble
// over their head as well as in chat -- before the chat line for one packet,
// after it for the other. Take down the bubble that shows this line, and only
// that one, now and once the packet's handler is done.
function hideBubble(text) {
	const hide = () => {
		const dialog = Session.Entity?.dialog;
		if (dialog && dialog.text === text) dialog.remove();
	};
	hide();
	queueMicrotask(hide);
}

function install() {
	if (installed) return;
	installed = true;
	Network.registerPacket(UI_REPLY, PONTE_ZC_UI_REPLY);
	Network.registerPacket(UI_EVENT, PONTE_ZC_UI_EVENT);
	Network.hookPacket(PONTE_ZC_UI_REPLY, onReply);
	Network.hookPacket(PONTE_ZC_UI_EVENT, pkt => { countEvent(pkt.command, 'pacote'); onServerEvent?.(pkt.command, pkt.text); });
	// Every connection (login, character server, map server, a reconnect) starts on the chat again.
	const connect = Network.connect;
	Network.connect = function (...args) { resetBridge(); return connect.apply(this, args); };
	const setMap = MapRenderer.setMap;
	MapRenderer.setMap = function (...args) { onMapChanging(); return setMap.apply(this, args); };
	const sendPacket = Network.sendPacket;
	Network.sendPacket = function (pkt, ...rest) {
		const out = sendPacket.call(this, pkt, ...rest);
		if (pkt instanceof PACKET.CZ.NOTIFY_ACTORINIT) onMapLoaded();
		return out;
	};
	const addText = ChatBox.addText;
	ChatBox.addText = function (text, ...rest) {
		const event = typeof text === 'string' ? EVENT.exec(text) : null;
		if (event) {
			hideBubble(text);
			countEvent(event[1], 'chat');
			onServerEvent?.(event[1], event[2] || '');
			return undefined;
		}
		const match = typeof text === 'string' ? REPLY.exec(text) : null;
		if (!match) return addText.call(this, text, ...rest);
		hideBubble(text);
		const request = pending.get(Number(match[1]));
		if (!request) return undefined;  // late or stray: still not chat
		const part = Number(match[2]), parts = Number(match[3]);
		request.parts[part - 1] = match[4];
		if (part === parts || request.parts.filter(p => p !== undefined).length === parts) {
			if (request.via === 'pacote') request.via = 'pacote+chat';  // asked by packet, answered by chat (NPC module)
			const reply = request.parts.join('');
			finish(Number(match[1]), request, reply, reply.length);
		}
		return undefined;
	};
}

/**
 * Hand every @@event line to `listener(command, text)` from now on.
 */
export function listen(listener) {
	install();
	onServerEvent = listener;
}

/** The request by chat: `@<command> <id> <text>`, answered by @@reply lines. */
function chatRequest(command, text, timeout, send) {
	return sendRequest(command, text, timeout, send, false);
}

function sendRequest(command, text, timeout, send, packet) {
	install();
	const id = nextId++;
	const line = `@${command} ${id}${text ? ` ${text}` : ''}`;
	const body = packet ? utf8.encode(text || '') : null;
	return new Promise((resolve, reject) => {
		if (body && 8 + CMD_LEN + body.length > MAX_REQUEST) {
			reject(new Error(`@${command}: pedido grande demais (${body.length} bytes)`));
			return;
		}
		const expire = () => {
			pending.delete(id);
			record(request, 0, 'timeout');
			reject(new Error(`no answer to @${command} within ${timeout} ms -- is the mod's server script loaded?`));
		};
		const request = { command, op: String(text || '').split(' ')[0].slice(0, 16), via: packet ? 'pacote' : 'chat',
			sent: performance.now(), parts: [], chunks: [], resolve, reject, timer: setTimeout(expire, timeout), send, line, expire, timeout };
		pending.set(id, request);
		const transmit = () => {
			if (pending.get(id) !== request) return;  // timed out while held
			let sent = false;
			if (packet) {
				if (Session.Entity) { Network.sendPacket(new PONTE_CZ_UI_REQUEST(id, command, body)); sent = true; }
			} else {
				sent = send(line);
			}
			if (!sent) {
				clearTimeout(request.timer);
				pending.delete(id);
				record(request, 0, 'fora do jogo');
				reject(new Error('not in game'));
			}
		};
		// While the map loads the server throws away every packet (and chat line) it gets (#946): hold it until the
		// client says the map is loaded, then send it with the whole timeout ahead of it.
		if (mapLoading) {
			held.push(() => {
				if (pending.get(id) !== request) return;
				clearTimeout(request.timer);
				request.timer = setTimeout(expire, timeout);
				request.sent = performance.now();
				transmit();
			});
		} else transmit();
	});
}

/**
 * Ask the mod's server script for something and resolve with its answer:
 * by packet when the server lets this command through (#773), else by chat,
 * `@<command> <id> <text>` answered by @@reply lines. Same promise either way.
 * @param {Function} send - sends an @command as the player (serverCommand)
 */
export function request(command, text, timeout, send) {
	install();
	ensureBridge(send);
	// While the handshake is out (a few ms; at most HELLO_MS when it is lost), wait for it instead of taking the chat:
	// the windows ask for their catalogues in the same instant (Bestiário 425 pieces, Álbum 120 by chat before this).
	// A hello lost while the map loads is asked again at once and waited for once more (HELLO_TRIES bounds an old server).
	const go = () => sendRequest(command, text, timeout, send, byPacket(command));
	const again = () => { ensureBridge(send); return bridge.state === 'asking' && bridge.wait ? bridge.wait.then(go) : go(); };
	if (bridge.state === 'asking' && bridge.wait) return bridge.wait.then(again);
	return sendRequest(command, text, timeout, send, byPacket(command));
}
