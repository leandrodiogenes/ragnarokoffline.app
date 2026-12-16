/**
 * ChatLogView: o log de uma aba do chat novo (#322, #323, #325).
 *
 * Cada aba tem um ChatLog. Ele desenha as linhas (horário, tag do canal,
 * origem, corpo rico), agrupa repetidas (×N) e loot do mesmo item, e cuida da
 * própria rolagem: o elemento rola com overflow hidden e uma barra nossa, de
 * propósito. A barra do jogo (Scrollbar.applyDOMScrollbar) é aplicada a todo
 * overflow auto/scroll, mexe no padding e era a origem do log "vazio" depois
 * de trocar de personagem (#99): rolagem e conteúdo saíam de sincronia.
 *
 * Contratos mantidos: o log é `.content` com `data-content=<aba>` e cada linha
 * é filho direto `.chat-message` (o AgentHook lê `.content > *`).
 */

import WheelSteps from 'UI/WheelSteps.js';
import TouchScroll from 'UI/TouchScroll.js';
import { BY_ID, stripTags } from './ChatChannels.js';

const ITEM_LINK = /(<ITEMLINK>.*?<\/ITEMLINK>|<ITEML>.*?<\/ITEML>|<ITEM>.*?<\/ITEM>)/gi;
const ZENY = /(\d[\d.,]*)( ?(?:zeny|z)\b)/gi;
const COLLAPSE_MS = 120000;
const LOOT_MS = 20000;
const LOOT_LOOKBACK = 8;

let DB = null;
/** Monstros e mapas nos avisos (#394): texto -> [[texto, 'mob'|'map'|'', id]]. Vem dos tooltips (MapTooltip) pelo globalThis. */
/** Canais de aviso em que nome de monstro/mapa vira tooltip; loot, EXP, zeny e combate ficam de fora (muitas linhas, sem nomes). */
const LINK_CHANNELS = new Set(['system', 'announce', 'hunt', 'bot', 'event', 'quest', 'midgard', 'social', 'market', 'mail', 'error']);
const worldNames = text => globalThis.__worldTips?.linkify?.(text) || null;
function plainNodes(text, links) {
	const parts = links ? worldNames(text) : null;
	if (!parts) return document.createTextNode(text);
	const fragment = document.createDocumentFragment();
	for (const [part, kind, id] of parts) {
		if (!kind) { fragment.appendChild(document.createTextNode(part)); continue; }
		const span = document.createElement('span');
		span.className = kind === 'mob' ? 'cl-mob' : 'cl-map';
		span.dataset[kind === 'mob' ? 'tipChatMob' : 'tipChatMap'] = id;
		span.textContent = part;
		fragment.appendChild(span);
	}
	return fragment;
}

/** O DBManager entra por injeção (ChatBox.js) para este módulo não puxar o banco nos testes. */
export function setDatabase(db) {
	DB = db;
}

const fmtInt = n => Number(n || 0).toLocaleString('pt-BR');
const two = n => String(n).padStart(2, '0');
export function clock(time) {
	const date = new Date(time);
	return `${two(date.getHours())}:${two(date.getMinutes())}`;
}
function fullClock(time) {
	const date = new Date(time);
	return `${date.toLocaleDateString('pt-BR')} ${clock(time)}:${two(date.getSeconds())}`;
}

function escapeHTML(text) {
	return String(text).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
}

/** Chave de um item para agrupar loot: mesmo id, refino, cartas e afixos. */
export function itemKey(item) {
	if (!item) return '';
	const slot = item.slot || {};
	const options = (item.Options || []).filter(Boolean).map(o => `${o.index}:${o.value}`).join(',');
	return [item.ITID, item.IsIdentified ? 1 : 0, item.RefiningLevel | 0, slot.card1 | 0, slot.card2 | 0, slot.card3 | 0, slot.card4 | 0, options].join('|');
}

/** Cor de um item no chat: raridade do melhor afixo; sem afixo, pelo tipo. */
function itemRarity(item) {
	const rarity = globalThis.__affixRarity;
	if (rarity && item) {
		const affixes = rarity.affixesOf?.(item) || [];
		if (affixes.some(opt => rarity.isPerfect?.(opt))) return 'perfect';
		const best = affixes.reduce((max, opt) => Math.max(max, rarity.tierOf?.(opt) || 0), 0);
		if (best > 0) return `t${best}`;
	}
	const type = Number(item?.type);
	if (type === 6) return 'card';
	if (type === 4 || type === 5 || type === 12) return 'gear';
	return 'plain';
}

function itemName(item) {
	if (!DB) return `#${item.ITID}`;
	try {
		return DB.getItemName(item, { showItemOptions: false }).replace(/<[^>]*>/g, '');
	} catch (_e) {
		return DB.getItemInfo(item.ITID)?.identifiedDisplayName || `#${item.ITID}`;
	}
}

/** Pedaço de item: ícone + nome colorido. Hover/clique são ligados pelo ChatLog. */
export function itemChip(item, { link } = {}) {
	const chip = document.createElement('span');
	chip.className = 'cl-item';
	chip.dataset.r = itemRarity(item);
	chip._item = item;
	if (link) chip.dataset.item = link;
	const slot = globalThis.__itemSlot;
	if (slot?.img) chip.appendChild(slot.img(item, 'cl-ico'));
	const name = document.createElement('span');
	name.className = 'cl-iname';
	name.textContent = itemName(item);
	chip.appendChild(name);
	return chip;
}

/** Texto puro -> nós, com links de item e zeny destacados. */
function richText(text, { zeny = false, links = false } = {}) {
	const fragment = document.createDocumentFragment();
	const parts = String(text).split(ITEM_LINK);
	parts.forEach((part, index) => {
		if (!part) return;
		if (index % 2) {
			const item = DB?.parseItemLink?.(part);
			if (item) {
				fragment.appendChild(itemChip(item, { link: part }));
				return;
			}
		}
		if (!zeny) {
			fragment.appendChild(plainNodes(part, links));
			return;
		}
		let last = 0;
		part.replace(ZENY, (match, amount, unit, offset) => {
			if (offset > last) fragment.appendChild(plainNodes(part.slice(last, offset), links));
			const span = document.createElement('span');
			span.className = 'cl-zeny';
			span.textContent = amount + unit;
			fragment.appendChild(span);
			last = offset + match.length;
			return match;
		});
		if (last < part.length) fragment.appendChild(plainNodes(part.slice(last), links));
	});
	return fragment;
}

/** HTML montado pelo client (sussurro, links): vira nós com os links trocados por chips. */
function richHTML(html) {
	const template = document.createElement('template');
	template.innerHTML = html;
	const root = template.content;
	root.querySelectorAll('script, style, iframe, img:not(.cl-ico)').forEach(node => node.remove());
	root.querySelectorAll('*').forEach(node => {
		for (const attr of [...node.attributes]) if (/^on/i.test(attr.name)) node.removeAttribute(attr.name);
	});
	root.querySelectorAll('.item-link').forEach(link => {
		const raw = link.dataset.item || link.getAttribute('data-item') || '';
		const item = DB?.parseItemLink?.(raw);
		if (item) link.replaceWith(itemChip(item, { link: raw }));
	});
	root.querySelectorAll('.nickname-link').forEach(link => {
		link.removeAttribute('style');
		link.className = 'cl-name';
		link.dataset.name = link.dataset.nickname || link.textContent;
	});
	return root;
}

function nameNode(name) {
	const span = document.createElement('span');
	span.className = 'cl-name';
	span.dataset.name = name;
	span.textContent = name;
	return span;
}

/**
 * Corpo da linha. Ordem: nó pronto (export), item recebido, HTML do client,
 * fala "Nome : texto", texto de sistema.
 */
function buildBody(message) {
	const body = document.createElement('span');
	body.className = 'cl-body';
	if (message.node) {
		body.appendChild(message.node.cloneNode(true));
		return body;
	}
	const meta = message.meta || {};
	if (message._exp) return expBody(message._exp);
	if (meta.item && meta.kind === 'pickup') {
		body.appendChild(document.createTextNode('Obteve '));
		body.appendChild(itemChip(meta.item));
		const count = document.createElement('span');
		count.className = 'cl-qty';
		count.textContent = ` ×${fmtInt(meta.count || 1)}`;
		body.appendChild(count);
		return body;
	}
	if (meta.item && meta.kind === 'mvpitem') {
		const label = document.createElement('span');
		label.className = 'cl-mvp';
		label.textContent = 'Prêmio de MVP: ';
		body.append(label, itemChip(meta.item));
		return body;
	}
	if (message.override) {
		body.appendChild(richHTML(message.text));
		return body;
	}
	if (message.sender) {
		body.appendChild(nameNode(message.sender));
		body.appendChild(document.createTextNode(' : '));
		body.appendChild(richText(message.speech));
		return body;
	}
	const zeny = message.channel === 'zeny' || message.channel === 'market' || message.channel === 'loot';
	body.appendChild(richText(message.text, { zeny, links: LINK_CHANNELS.has(message.channel || 'system') }));
	return body;
}

/*
 * EXP de um abate: o jogo manda "N Base exp points" e "N Job exp points" em
 * avisos separados e o @showexp manda "Experience Gained Base:N (p%) Job:N (p%)".
 * Os três viram uma linha só (pedido de 2026-12-12).
 */
const SHOWEXP = /^Experience Gained Base:\s*(-?\d+)\s*\(([-\d.]+)%\)\s*Job:\s*(-?\d+)\s*\(([-\d.]+)%\)/i;
const BASE_POINTS = /^(-?\d+) Base exp points/i;
const JOB_POINTS = /^(-?\d+) Job exp points/i;
const EXP_MS = 2500;

/** Partes de EXP da mensagem ({ base, job, basePct, jobPct }) ou null. */
export function expOf(message) {
	if (message.channel !== 'exp' || message.override || message.node) return null;
	const meta = message.meta || {};
	if (meta.kind === 'exp') {
		const parts = {};
		if (meta.base != null) parts.base = Number(meta.base);
		if (meta.job != null) parts.job = Number(meta.job);
		return parts;
	}
	const text = String(message.text || '');
	let match = SHOWEXP.exec(text);
	if (match) return { base: +match[1], basePct: +match[2], job: +match[3], jobPct: +match[4] };
	if ((match = BASE_POINTS.exec(text))) return { base: +match[1] };
	if ((match = JOB_POINTS.exec(text))) return { job: +match[1] };
	return null;
}

const fmtPct = n => `${Number(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;

function expBody(exp) {
	const body = document.createElement('span');
	body.className = 'cl-body';
	const part = (label, amount, pct) => {
		if (body.childNodes.length) {
			const sep = document.createElement('span');
			sep.className = 'cl-xp-sep';
			sep.textContent = ' · ';
			body.appendChild(sep);
		}
		const key = document.createElement('span');
		key.className = 'cl-xp-k';
		key.textContent = `${label} `;
		const value = document.createElement('span');
		value.className = 'cl-xp';
		value.textContent = `+${fmtInt(amount)}`;
		body.append(key, value);
		if (pct != null) {
			const percent = document.createElement('span');
			percent.className = 'cl-pct';
			percent.textContent = ` (${fmtPct(pct)})`;
			body.appendChild(percent);
		}
	};
	if (exp.base || !exp.job) part('Base', exp.base || 0, exp.basePct);
	if (exp.job) part('Job', exp.job, exp.jobPct);
	return body;
}

function expPlain(exp) {
	const out = [];
	if (exp.base || !exp.job) out.push(`Base +${exp.base || 0}${exp.basePct != null ? ` (${exp.basePct}%)` : ''}`);
	if (exp.job) out.push(`Job +${exp.job}${exp.jobPct != null ? ` (${exp.jobPct}%)` : ''}`);
	return out.join(' · ');
}

/** A parte nova cabe na linha de EXP existente? (mesmo abate) */
function expFits(row, parts) {
	for (const key of Object.keys(parts)) {
		const have = row._exp[key];
		if (have === undefined) continue;
		if ((key === 'base' || key === 'job') && have === parts[key]) continue;
		return false;
	}
	return true;
}

/** Texto da linha para busca, cópia e agrupamento. */
export function plainOf(message) {
	if (message.node) return message.node.textContent || '';
	if (message._exp) return expPlain(message._exp);
	const meta = message.meta || {};
	if (meta.item && meta.kind === 'pickup') return `Obteve ${itemName(meta.item)} x${meta.count || 1}`;
	if (meta.item && meta.kind === 'mvpitem') return `Prêmio de MVP: ${itemName(meta.item)}`;
	const text = message.override ? stripTags(message.text) : String(message.text || '');
	return text.replace(ITEM_LINK, part => `<${DB?.getItemNameFromLink?.(part) || 'item'}>`);
}

/**
 * Log de uma aba. `owner` é o ChatBox: dá as configurações e recebe cliques.
 */
export class ChatLog {
	constructor(tabId, owner) {
		this.tabId = tabId;
		this.owner = owner;
		this.element = document.createElement('div');
		this.element.className = 'content chat-log';
		this.element.dataset.content = tabId;
		this.scroller = document.createElement('div');
		this.scroller.className = 'cl-scroll';
		this.rows = this.scroller;
		this.bar = document.createElement('div');
		this.bar.className = 'cl-bar';
		this.thumb = document.createElement('div');
		this.thumb.className = 'cl-thumb';
		this.bar.appendChild(this.thumb);
		this.pill = document.createElement('button');
		this.pill.className = 'cl-new';
		this.pill.type = 'button';
		this.element.append(this.scroller, this.bar, this.pill);
		this.stick = true;
		this.unread = 0;
		this.query = '';
		this.lootRows = [];
		this._bind();
	}

	/** O elemento rolável conta como o log para quem só quer as linhas. */
	get children() {
		return this.scroller.children;
	}

	/** Configurações desta aba (aparência e anti-spam são por aba, #768). */
	get settings() {
		return this.owner.tabSettings ? this.owner.tabSettings(this.tabId) : this.owner.settings;
	}

	_bind() {
		const scroller = this.scroller;
		this.element.addEventListener('wheel', event => {
			if (event.ctrlKey) return;
			event.preventDefault();
			event.stopPropagation();
			const rowHeight = parseFloat(getComputedStyle(scroller).lineHeight) || 16;
			WheelSteps.scrollRows(event, scroller, rowHeight);
			this._afterScroll();
		}, { passive: false });
		scroller.addEventListener('scroll', () => this._afterScroll());
		this.pill.addEventListener('mousedown', event => event.stopPropagation());
		this.pill.addEventListener('click', event => {
			event.stopPropagation();
			this.toBottom();
		});
		// Barra: arrastar o polegar ou clicar no trilho.
		this.bar.addEventListener('mousedown', event => event.stopPropagation());
		this.bar.addEventListener('pointerdown', event => {
			if (event.button !== 0) return;
			event.preventDefault();
			event.stopPropagation();
			try {
				this.bar.setPointerCapture(event.pointerId);
			} catch (_e) {
				/* ponteiro já solto: segue sem captura */
			}
			const track = this.bar.getBoundingClientRect();
			const thumb = this.thumb.getBoundingClientRect();
			const max = scroller.scrollHeight - scroller.clientHeight;
			if (max <= 0 || !track.height) return;
			const free = Math.max(1, track.height - thumb.height);
			let grab = event.clientY - thumb.top;
			if (event.target !== this.thumb) {
				grab = thumb.height / 2;
				scroller.scrollTop = ((event.clientY - track.top - grab) / free) * max;
				this._afterScroll();
			}
			this.bar.classList.add('drag');
			const move = current => {
				scroller.scrollTop = ((current.clientY - track.top - grab) / free) * max;
				this._afterScroll();
			};
			const stop = () => {
				this.bar.classList.remove('drag');
				window.removeEventListener('pointermove', move);
				window.removeEventListener('pointerup', stop);
				window.removeEventListener('pointercancel', stop);
				window.removeEventListener('blur', stop);
			};
			window.addEventListener('pointermove', move);
			window.addEventListener('pointerup', stop);
			window.addEventListener('pointercancel', stop);
			window.addEventListener('blur', stop);
		});
		// Toque: arrastar o dedo no log rola (o log não tem rolagem nativa). Helper do épico
		// Toque (patches/touch/TouchScroll.js): até 8 px é toque comum (link, nome, item).
		TouchScroll.attach(scroller, { onScroll: () => this._afterScroll() });
		// Itens: hover = tooltip; clique = detalhe; Shift+clique = link na entrada.
		scroller.addEventListener('mouseover', event => {
			const chip = event.target.closest?.('.cl-item');
			if (!chip || chip._tipBound) return;
			chip._tipBound = true;
			globalThis.__itemTooltip?.attach?.(chip, () => chip._item);
			chip.dispatchEvent(new MouseEvent('mouseenter', { clientX: event.clientX, clientY: event.clientY }));
		});
		scroller.addEventListener('mousedown', event => {
			// Link, nome e item não fazem o personagem andar.
			if (event.target.closest('.cl-item, .cl-name, a') || event.button === 2) event.stopPropagation();
		});
		scroller.addEventListener('click', event => {
			const chip = event.target.closest('.cl-item');
			if (chip) {
				event.preventDefault();
				event.stopPropagation();
				globalThis.__itemTooltip?.hide?.();
				if (event.shiftKey) this.owner.insertItemLink?.(chip._item, chip.dataset.item);
				else this.owner.showItem?.(chip._item);
				return;
			}
			const name = event.target.closest('.cl-name');
			if (name) {
				event.preventDefault();
				event.stopPropagation();
				this.owner.whisperTo?.(name.dataset.name);
			}
		});
		scroller.addEventListener('contextmenu', event => {
			event.preventDefault();
			event.stopPropagation();
			const name = event.target.closest('.cl-name');
			const row = event.target.closest('.chat-message');
			this.owner.openLineMenu?.(event, { name: name?.dataset.name, row, message: row?._message, log: this });
		});
		this.element.addEventListener('contextmenu', event => {
			if (event.target.closest('.cl-scroll')) return;
			event.preventDefault();
			event.stopPropagation();
			this.owner.openLineMenu?.(event, { log: this });
		});
	}

	/**
	 * Texto para copiar: uma linha por mensagem, "[hh:mm] [Canal] origem › texto (×N)".
	 * Respeita a busca (linhas escondidas ficam de fora). `onScreen`: só as que aparecem
	 * agora na área visível do log.
	 */
	copyText({ onScreen = false } = {}) {
		const view = this.scroller.getBoundingClientRect();
		const lines = [];
		for (const row of this.messages()) {
			if (row.classList.contains('cl-hide')) continue;
			if (onScreen) {
				const rect = row.getBoundingClientRect();
				if (rect.bottom <= view.top + 1 || rect.top >= view.bottom - 1) continue;
			}
			const message = row._message || {};
			const tag = row.querySelector(':scope > .cl-tag')?.textContent || '';
			const time = row.querySelector(':scope > .cl-time')?.textContent || '';
			const source = message.source ? `${message.source} › ` : '';
			const count = row._count > 1 ? ` (×${row._count})` : '';
			lines.push(`[${time}] [${tag}] ${source}${row._plain || ''}${count}`);
		}
		return lines.join('\n');
	}

	/** Aviso curto no topo do log ("Copiado: 42 linhas"). */
	toast(text) {
		let toast = this.element.querySelector(':scope > .cl-toast');
		if (!toast) {
			toast = document.createElement('div');
			toast.className = 'cl-toast';
			this.element.appendChild(toast);
		}
		toast.textContent = text;
		toast.classList.remove('show');
		void toast.offsetWidth;
		toast.classList.add('show');
		clearTimeout(this._toastTimer);
		this._toastTimer = setTimeout(() => toast.classList.remove('show'), 1800);
	}

	/** Linhas desenhadas (para cópia, busca e o export). */
	messages() {
		return Array.from(this.scroller.children).filter(child => child.classList.contains('chat-message'));
	}

	atBottom() {
		const scroller = this.scroller;
		return scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 4;
	}

	toBottom() {
		this.scroller.scrollTop = this.scroller.scrollHeight;
		this.stick = true;
		this.unread = 0;
		this._updatePill();
		this._updateBar();
	}

	_afterScroll() {
		this.stick = this.atBottom();
		if (this.stick) this.unread = 0;
		this._updatePill();
		this._updateBar();
	}

	_updatePill() {
		this.pill.textContent = this.unread ? `${this.unread > 99 ? '99+' : this.unread} nova${this.unread > 1 ? 's' : ''} ↓` : '↓';
		this.pill.classList.toggle('show', !this.stick);
		this.pill.classList.toggle('has-new', this.unread > 0);
	}

	_updateBar() {
		const scroller = this.scroller;
		const total = scroller.scrollHeight;
		const view = scroller.clientHeight;
		const overflow = total > view + 1;
		this.bar.classList.toggle('on', overflow);
		if (!overflow) return;
		const track = this.bar.clientHeight;
		const size = Math.max(18, (view / total) * track);
		const top = (scroller.scrollTop / (total - view)) * (track - size);
		this.thumb.style.height = `${size}px`;
		this.thumb.style.transform = `translateY(${Math.max(0, Math.min(track - size, top))}px)`;
	}

	/** Depois de mudar de tamanho ou voltar a aparecer. */
	relayout() {
		if (this.stick) this.scroller.scrollTop = this.scroller.scrollHeight;
		this._updateBar();
		this._updatePill();
	}

	clear() {
		for (const row of this.messages()) this._dispose(row);
		this.scroller.replaceChildren();
		this.lootRows = [];
		this.scroller.scrollTop = 0;
		this.stick = true;
		this.unread = 0;
		this._updatePill();
		this._updateBar();
	}

	_dispose(row) {
		if (row._exportUrl) this.owner.releaseExport?.(row._exportUrl);
		row.remove();
	}

	/** Linha casa com a busca da aba? */
	_matches(row) {
		if (!this.query) return true;
		return (row._plain || '').toLowerCase().includes(this.query);
	}

	setQuery(query) {
		this.query = String(query || '').trim().toLowerCase();
		for (const row of this.messages()) row.classList.toggle('cl-hide', !this._matches(row));
		this.element.classList.toggle('searching', !!this.query);
		this.toBottom();
	}

	/** Reaplica horário, tags e cores (configurações mudaram). */
	refreshRows() {
		for (const row of this.messages()) this._decorate(row, row._message);
		this.relayout();
	}

	_decorate(row, message) {
		const settings = this.settings;
		const time = row.querySelector(':scope > .cl-time');
		if (time) time.hidden = !settings.timestamps;
		const tag = row.querySelector(':scope > .cl-tag');
		if (tag) tag.hidden = !settings.tags;
		row.style.removeProperty('--line');
		if (message?.color && settings.serverColors) row.style.setProperty('--line', message.color);
	}

	_row(message) {
		const channel = BY_ID[message.channel] || BY_ID.system;
		const row = document.createElement('div');
		row.className = 'chat-message cl-row';
		row.dataset.ch = channel.id;
		if (message.self) row.classList.add('self');
		if (message.mention) row.classList.add('mention');
		row._message = message;
		row._plain = plainOf(message);
		row._time = message.time;
		row._count = 1;

		const time = document.createElement('span');
		time.className = 'cl-time';
		time.textContent = clock(message.time);
		time.title = fullClock(message.time);
		const tag = document.createElement('span');
		tag.className = 'cl-tag';
		tag.textContent = this.owner.tagLabel?.(channel.id) || channel.tag;
		row.append(time, tag);
		if (message.source) {
			const source = document.createElement('span');
			source.className = 'cl-src';
			source.textContent = message.source;
			row.appendChild(source);
		}
		row.appendChild(buildBody(message));
		if (message.exportUrl) {
			row._exportUrl = message.exportUrl;
			this.owner.retainExport?.(message.exportUrl);
		}
		this._decorate(row, message);
		if (!this._matches(row)) row.classList.add('cl-hide');
		return row;
	}

	_setCount(row, count) {
		row._count = count;
		let badge = row.querySelector(':scope > .cl-count');
		if (!badge) {
			badge = document.createElement('span');
			badge.className = 'cl-count';
			row.appendChild(badge);
		}
		badge.textContent = `×${count}`;
		badge.title = `Repetida ${count} vezes`;
	}

	_touch(row, message) {
		row._time = message.time;
		const time = row.querySelector(':scope > .cl-time');
		if (time) {
			time.textContent = clock(message.time);
			time.title = fullClock(message.time);
		}
		row.classList.remove('cl-flash');
		void row.offsetWidth;
		row.classList.add('cl-flash');
	}

	/** Agrupa: repetida igual à última linha, ou loot do mesmo item recente. Devolve true se agrupou. */
	_merge(message) {
		const settings = this.settings;
		const meta = message.meta || {};
		const exp = expOf(message);
		if (exp) {
			const rows = this.messages().slice(-4).reverse();
			const row = rows.find(r => r._exp && message.time - r._time < EXP_MS && expFits(r, exp));
			if (!row) {
				message._exp = { ...exp };
				return false;
			}
			Object.assign(row._exp, exp);
			row._message._exp = row._exp;
			row.querySelector('.cl-body')?.replaceWith(expBody(row._exp));
			row._plain = expPlain(row._exp);
			row._time = message.time;
			if (row !== this.scroller.lastElementChild) this.scroller.appendChild(row);
			return true;
		}
		if (settings.aggregateLoot && meta.kind === 'pickup' && meta.item) {
			const key = itemKey(meta.item);
			const rows = this.messages().slice(-LOOT_LOOKBACK);
			const row = rows.reverse().find(r => r._lootKey === key && message.time - r._time < LOOT_MS);
			if (row) {
				row._lootTotal += meta.count || 1;
				row._lootPicks += 1;
				const qty = row.querySelector('.cl-qty');
				if (qty) qty.textContent = ` ×${fmtInt(row._lootTotal)}`;
				let picks = row.querySelector('.cl-picks');
				if (!picks) {
					picks = document.createElement('span');
					picks.className = 'cl-picks';
					row.querySelector('.cl-body')?.appendChild(picks);
				}
				picks.textContent = ` (${row._lootPicks} coletas)`;
				row._plain = plainOf(message).replace(/x\d+$/, `x${row._lootTotal}`);
				this._touch(row, message);
				if (row !== this.scroller.lastElementChild) this.scroller.appendChild(row);
				return true;
			}
			return false;
		}
		if (!settings.collapseRepeats || message.node) return false;
		const last = this.scroller.lastElementChild;
		const previous = last?._message;
		if (!previous || previous.channel !== message.channel || message.time - last._time > COLLAPSE_MS) return false;
		if (previous.text !== message.text || previous.override !== message.override || previous.sender !== message.sender) return false;
		if ((previous.meta?.kind || '') !== (meta.kind || '')) return false;
		this._setCount(last, last._count + 1);
		this._touch(last, message);
		return true;
	}

	/** Acrescenta mensagens já classificadas. */
	append(messages, max) {
		if (!messages.length) return 0;
		const wasBottom = this.stick || this.atBottom();
		const scroller = this.scroller;
		let added = 0;
		let rowsAdded = 0;
		for (const message of messages) {
			if (this._merge(message)) {
				added++;
				continue;
			}
			rowsAdded++;
			const row = this._row(message);
			if (message._exp) row._exp = message._exp;
			const meta = message.meta || {};
			if (meta.kind === 'pickup' && meta.item) {
				row._lootKey = itemKey(meta.item);
				row._lootTotal = meta.count || 1;
				row._lootPicks = 1;
			}
			scroller.appendChild(row);
			added++;
		}
		// Teto de linhas: tira do topo sem pular o que o jogador está lendo.
		const rows = this.messages();
		const extra = rows.length - max;
		if (extra > 0) {
			// #469: a altura só serve para não pular o que o jogador lê lá em cima. No fim (o comum, com o Auto Caça soltando
			// EXP e loot) não mede; lendo, mede tudo antes de remover (medir depois de cada remoção refazia o layout por linha).
			let removed = 0;
			if (!wasBottom) for (let i = 0; i < extra; i++) removed += rows[i].offsetHeight;
			for (let i = 0; i < extra; i++) this._dispose(rows[i]);
			if (!wasBottom) scroller.scrollTop = Math.max(0, scroller.scrollTop - removed);
		}
		if (wasBottom) {
			scroller.scrollTop = scroller.scrollHeight;
			this.stick = true;
		} else {
			this.unread += added;
			this.stick = false;
		}
		this._updatePill();
		this._updateBar();
		return rowsAdded;
	}
}
