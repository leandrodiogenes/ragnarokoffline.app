/**
 * ChatTabStore: metadados das abas do chat novo (#322). Só dados
 * serializáveis; o DOM fica no ChatBox.
 *
 * Aba = { id, name, channels: [canal...], location: 'docked'|'floating',
 *         dockedIndex, geometry: {x, y, width, height}, look, unread }
 * look (#768) = aparência e anti-spam só desta aba (LOOK_KEYS); o que faltar
 * vem das configurações gerais do chat.
 * Layout salvo com version 2. O layout antigo (version 1, filtros numéricos)
 * não é migrado: os filtros antigos punham quase tudo em "Public Log", então
 * a separação nova começa das abas padrão.
 */

import { DEFAULT_TABS, isChannel } from './ChatChannels.js';

export const MAX_TABS = 10;

export const FLOATING_SIZE = Object.freeze({
	initial: { width: 380, height: 180 },
	min: { width: 220, height: 90 },
	max: { width: 2400, height: 1400 }
});

/** Opções que cada aba guarda para si (#768). */
export const LOOK_KEYS = Object.freeze({
	opacity: 'ratio',
	idleOpacity: 'ratio',
	idleFade: 'bool',
	fontSize: 'size',
	timestamps: 'bool',
	tags: 'bool',
	serverColors: 'bool',
	collapseRepeats: 'bool',
	aggregateLoot: 'bool'
});

export function cleanLook(look) {
	const out = {};
	if (!look || typeof look !== 'object') return out;
	for (const [key, kind] of Object.entries(LOOK_KEYS)) {
		const value = look[key];
		if (kind === 'bool' && typeof value === 'boolean') out[key] = value;
		else if (kind === 'ratio' && Number.isFinite(value)) out[key] = Math.max(0, Math.min(1, value));
		else if (kind === 'size' && Number.isFinite(value)) out[key] = Math.max(10, Math.min(20, Math.round(value)));
	}
	return out;
}

const validId = value => Number.isSafeInteger(value) && value >= 0;
const cleanChannels = list => (Array.isArray(list) ? [...new Set(list.filter(isChannel))] : []);

function safeGeometry(geometry) {
	if (!geometry) return undefined;
	const size = key =>
		Math.max(
			FLOATING_SIZE.min[key],
			Math.min(FLOATING_SIZE.max[key], Number.isFinite(geometry[key]) ? geometry[key] : FLOATING_SIZE.initial[key])
		);
	return {
		x: Number.isFinite(geometry.x) ? Math.max(0, geometry.x) : 0,
		y: Number.isFinite(geometry.y) ? Math.max(0, geometry.y) : 0,
		width: size('width'),
		height: size('height')
	};
}

export default class ChatTabStore {
	constructor() {
		this.tabs = Object.create(null);
		this.dockedOrder = [];
		this.nextId = 0;
		this.activeDockedId = null;
		this.selectedId = null;
		this.locked = false;
	}

	/** Abas padrão (primeira vez ou "Restaurar abas"). */
	static defaults() {
		const store = new ChatTabStore();
		for (const tab of DEFAULT_TABS) store.create({ name: tab.name, channels: tab.channels });
		store.activeDockedId = store.selectedId = store.dockedOrder[0];
		return store;
	}

	static fromSaved(layout) {
		if (!layout || layout.version !== 2 || !Array.isArray(layout.tabs)) return ChatTabStore.defaults();
		const store = new ChatTabStore();
		for (const record of layout.tabs) {
			if (!record || !validId(record.id) || store.get(record.id) || typeof record.name !== 'string') continue;
			if (store.count >= MAX_TABS) break;
			store.tabs[record.id] = {
				id: record.id,
				name: record.name.slice(0, 24),
				channels: cleanChannels(record.channels),
				location: record.location === 'floating' ? 'floating' : 'docked',
				dockedIndex: validId(record.dockedIndex) ? record.dockedIndex : 0,
				geometry: safeGeometry(record.geometry),
				look: cleanLook(record.look)
			};
			store.nextId = Math.max(store.nextId, record.id + 1);
		}
		if (!store.count) return ChatTabStore.defaults();
		for (const id of Array.isArray(layout.dockedOrder) ? layout.dockedOrder : [])
			if (validId(id) && store.get(id)?.location === 'docked' && !store.dockedOrder.includes(id)) store.dockedOrder.push(id);
		for (const tab of Object.values(store.tabs))
			if (tab.location === 'docked' && !store.dockedOrder.includes(tab.id)) store.dockedOrder.push(tab.id);
		if (!store.dockedOrder.length) {
			const first = Object.values(store.tabs)[0];
			first.location = 'docked';
			store.dockedOrder.push(first.id);
		}
		store.activeDockedId = store.dockedOrder.includes(layout.activeDockedId) ? layout.activeDockedId : store.dockedOrder[0];
		store.selectedId = validId(layout.selectedId) && store.get(layout.selectedId) ? layout.selectedId : store.activeDockedId;
		store.locked = layout.locked === true;
		if (validId(layout.nextId)) store.nextId = Math.max(store.nextId, layout.nextId);
		return store;
	}

	toSnapshot() {
		return {
			version: 2,
			tabs: Object.values(this.tabs).map(tab => ({
				id: tab.id,
				name: tab.name,
				channels: [...tab.channels],
				location: tab.location,
				dockedIndex: tab.dockedIndex,
				look: { ...tab.look },
				...(tab.geometry ? { geometry: { ...tab.geometry } } : {})
			})),
			dockedOrder: [...this.dockedOrder],
			activeDockedId: this.activeDockedId,
			selectedId: this.selectedId,
			locked: this.locked,
			nextId: this.nextId
		};
	}

	get count() {
		return Object.keys(this.tabs).length;
	}

	get(id) {
		return this.tabs[Number(id)];
	}

	list() {
		return Object.values(this.tabs);
	}

	create({ name, channels = [], location = 'docked', look } = {}) {
		if (this.count >= MAX_TABS) return null;
		if (!validId(this.nextId)) this.nextId = 0;
		while (this.get(this.nextId)) this.nextId++;
		const id = this.nextId++;
		const tab = {
			id,
			name: String(name || `Aba ${id + 1}`).slice(0, 24),
			channels: cleanChannels(channels),
			location,
			dockedIndex: this.dockedOrder.length,
			look: cleanLook(look)
		};
		this.tabs[id] = tab;
		if (location === 'docked') {
			this.dockedOrder.push(id);
			this.activeDockedId = id;
		}
		this.selectedId = id;
		return tab;
	}

	remove(id) {
		id = Number(id);
		const tab = this.get(id);
		if (!tab || (tab.location === 'docked' && this.dockedOrder.length === 1)) return false;
		const index = this.dockedOrder.indexOf(id);
		if (index !== -1) this.dockedOrder.splice(index, 1);
		delete this.tabs[id];
		if (this.activeDockedId === id) this.activeDockedId = this.dockedOrder[Math.max(0, index - 1)];
		if (this.selectedId === id) this.selectedId = this.activeDockedId;
		return true;
	}

	detach(id, geometry) {
		const tab = this.get(id);
		if (this.locked || !tab || tab.location !== 'docked' || this.dockedOrder.length === 1) return false;
		const index = this.dockedOrder.indexOf(tab.id);
		tab.dockedIndex = index;
		this.dockedOrder.splice(index, 1);
		tab.location = 'floating';
		tab.geometry = safeGeometry(geometry);
		if (this.activeDockedId === tab.id) this.activeDockedId = this.dockedOrder[Math.max(0, index - 1)];
		this.selectedId = tab.id;
		return true;
	}

	dock(id, index = this.get(id)?.dockedIndex) {
		const tab = this.get(id);
		if (this.locked || !tab || tab.location !== 'floating') return false;
		this.dockedOrder.splice(Math.max(0, Math.min(index ?? this.dockedOrder.length, this.dockedOrder.length)), 0, tab.id);
		tab.location = 'docked';
		this.activeDockedId = this.selectedId = tab.id;
		return true;
	}

	reorder(id, index) {
		id = Number(id);
		const from = this.dockedOrder.indexOf(id);
		if (this.locked || from === -1) return false;
		this.dockedOrder.splice(from, 1);
		this.dockedOrder.splice(Math.max(0, Math.min(index, this.dockedOrder.length)), 0, id);
		return true;
	}

	rename(id, name) {
		const tab = this.get(id);
		if (tab && String(name).trim()) tab.name = String(name).trim().slice(0, 24);
	}

	setChannels(id, channels) {
		const tab = this.get(id);
		if (tab) tab.channels = cleanChannels(channels);
	}

	setLook(id, key, value) {
		const tab = this.get(id);
		if (tab && key in LOOK_KEYS) tab.look = cleanLook({ ...tab.look, [key]: value });
	}

	setGeometry(id, geometry) {
		const tab = this.get(id);
		if (tab) tab.geometry = safeGeometry(geometry);
	}
}
