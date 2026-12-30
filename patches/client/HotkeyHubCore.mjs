// Hub de atalhos (épico 40, #562): lógica pura, sem DOM nem jogo. O HotkeyHub.mjs liga isto ao Preferences, ao mapa
// e aos atalhos nativos; o teste (ro-source/tools/hotkeyhub_test.mjs) usa este arquivo direto no Node.
//
// Um registro = uma ação com tecla. A tecla do jogador mora em state.keys[id] (ausente = padrão, null = sem tecla),
// a não ser que o registro traga `store` (tecla guardada em outro lugar: por conta, por personagem, nativos do jogo).
import { hotkeyTyping, isRecordingHotkey, normalizeHotkey, sameHotkey } from './HotkeyControl.mjs';

const MODIFIER_CODES = new Set(['AltLeft', 'AltRight', 'ControlLeft', 'ControlRight', 'ShiftLeft', 'ShiftRight', 'MetaLeft', 'MetaRight']);
// Quanto mais específico, primeiro (empate de prioridade).
const SPECIFIC = { window: 3, menu: 2, map: 1, always: 0, native: 0 };
const scopeKind = scope => String(scope || 'map').split(':')[0];
const sig = value => JSON.stringify(normalizeHotkey(value));
const isNone = (a, b) => !a && !b;
const sameOrNone = (a, b) => sameHotkey(a, b) || isNone(a, b);
/** O registro só vale no modo batalha agora? (nativo sem modificador: `battle` é função da tecla atual) */
const inBattleOnly = (entry, key) => (typeof entry.battle === 'function' ? !!entry.battle(key) : !!entry.battle);

/** Dois escopos podem valer na mesma hora? Só janelas diferentes (window:A × window:B) nunca se cruzam. */
export function scopesOverlap(a, b) {
	const ka = scopeKind(a), kb = scopeKind(b);
	return !(ka === 'window' && kb === 'window' && a !== b);
}

/**
 * @param {object} io
 *   load(): { keys, seen } salvos; save(state); emit(): avisa a HUD/tela (ro-hotkey-changed)
 *   inMap(): o jogador está no mapa; frontmost(): nome do componente da frente (escopo window:X)
 *   warn(msg): problema de registro (id repetido etc.)
 */
export function createHub(io = {}) {
	const load = io.load || (() => ({}));
	const save = io.save || (() => {});
	const emit = io.emit || (() => {});
	const inMap = io.inMap || (() => true);
	const frontmost = io.frontmost || (() => null);
	const warn = io.warn || (() => {});
	const loaded = load() || {};
	const state = { keys: { ...(loaded.keys || {}) }, seen: { ...(loaded.seen || {}) } };
	const entries = new Map();
	const guards = new Map();
	let order = 0;

	const persist = () => save({ keys: state.keys, seen: state.seen });

	// Migração (#565): a tecla antiga vem da preferência do módulo na primeira vez. `seen` guarda o que lemos/gravamos lá:
	// se o campo antigo mudar por fora (uma cópia antiga das Configurações salvas restaurada), importa de novo.
	function migrate(entry) {
		const { legacy } = entry;
		if (!legacy?.prefs || entry.store) return false;
		const raw = legacy.prefs[legacy.field];
		if (raw === undefined) return false;
		const now = sig(raw);
		const known = Object.hasOwn(state.seen, entry.id);
		if (known && state.seen[entry.id] === now) return false;
		if (!known && Object.hasOwn(state.keys, entry.id)) { state.seen[entry.id] = now; return true; }
		const value = normalizeHotkey(raw);
		if (sameOrNone(value, entry.default)) delete state.keys[entry.id];
		else state.keys[entry.id] = value;
		state.seen[entry.id] = now;
		return true;
	}

	function keyOf(entry) {
		if (entry.store) return normalizeHotkey(entry.store.get());
		return Object.hasOwn(state.keys, entry.id) ? normalizeHotkey(state.keys[entry.id]) : entry.default;
	}

	function setKey(entry, value) {
		const key = normalizeHotkey(value);
		if (entry.store) entry.store.set(key);
		else {
			if (sameOrNone(key, entry.default)) delete state.keys[entry.id];
			else state.keys[entry.id] = key;
			// Escrita dupla na transição: um client mais velho continua com a tecla.
			if (entry.legacy?.prefs) {
				entry.legacy.prefs[entry.legacy.field] = key;
				entry.legacy.prefs.save?.();
				state.seen[entry.id] = sig(key);
			}
			persist();
		}
		emit(entry.id);
	}

	function handle(entry) {
		const key = () => keyOf(entry);
		key.hubId = entry.id;   // o HotkeyControl reconhece o registro por aqui (get: handle.key) e avisa tecla repetida (#564)
		return {
			id: entry.id,
			entry,
			key,
			set: value => setKey(entry, value),
			reset: () => setKey(entry, entry.default),
			isDefault: () => sameOrNone(keyOf(entry), entry.default),
		};
	}

	function register(opts) {
		if (!opts?.id) throw new TypeError('HotkeyHub.register: id obrigatório');
		if (entries.has(opts.id)) {
			// Módulo recarregado (HMR) ou registro dinâmico refeito: troca, mas avisa se não foi intencional.
			if (!opts.replace) warn(`HotkeyHub: "${opts.id}" registrado de novo`);
		}
		const entry = {
			label: opts.id, module: '', group: 'interface', scope: 'map', typing: false, repeat: false, priority: 0,
			...opts,
			default: normalizeHotkey(opts.default),
			order: entries.get(opts.id)?.order ?? order++,
		};
		entries.set(entry.id, entry);
		if (migrate(entry)) persist();
		if (entry.icon) entry.icon.hotkey = () => keyOf(entry);
		return handle(entry);
	}

	function unregister(id) {
		const had = entries.delete(id);
		if (had) emit(id);
		return had;
	}

	/** Registros que usam a mesma tecla e podem valer junto com `scope` (para o aviso ao gravar). */
	function usedBy(value, { except, scope = 'map' } = {}) {
		const key = normalizeHotkey(value);
		if (!key) return [];
		return [...entries.values()].filter(e => e.id !== except && !e.silent && scopesOverlap(e.scope, scope) && sameHotkey(keyOf(e), key));
	}

	/**
	 * Grupos de registros na mesma tecla com escopos que se cruzam.
	 * soft = toda a disputa envolve slot da barra que só vale no modo batalha (aviso brando).
	 */
	function conflicts() {
		const byKey = new Map();
		for (const e of entries.values()) {
			const key = e.silent ? null : keyOf(e);   // silent: tecla que só vale com a janela dela na frente (1 a 9 da Viagem); não é disputa
			if (!key) continue;
			const k = sig(key);
			if (!byKey.has(k)) byKey.set(k, []);
			byKey.get(k).push(e);
		}
		const out = [];
		for (const list of byKey.values()) {
			if (list.length < 2) continue;
			const pairs = [];
			for (let i = 0; i < list.length; i++) {
				for (let j = i + 1; j < list.length; j++) {
					if (scopesOverlap(list[i].scope, list[j].scope)) pairs.push([list[i], list[j]]);
				}
			}
			if (!pairs.length) continue;
			const ids = new Set(pairs.flat().map(e => e.id));
			const group = list.filter(e => ids.has(e.id));
			const key = keyOf(group[0]);
			out.push({ key, entries: group, soft: pairs.every(([a, b]) => inBattleOnly(a, key) || inBattleOnly(b, key)) });
		}
		return out;
	}

	/** Camada que é dona do teclado agora (Menu Esc aberto, tela de morte...). test(event); allow: escopos que ainda passam. */
	function guard(name, test, { allow = [] } = {}) {
		guards.set(name, { test, allow });
		return () => guards.delete(name);
	}

	function scopeOk(entry) {
		const kind = scopeKind(entry.scope);
		if (kind === 'always') return true;
		if (kind === 'window') return frontmost() === String(entry.scope).slice(7);
		return inMap();
	}

	/** O único listener: devolve o id do registro que consumiu a tecla (ou false). */
	function dispatch(event) {
		if (!event || event.isComposing || event.metaKey || !event.code || event.code === 'Escape' || MODIFIER_CODES.has(event.code)) return false;
		if (isRecordingHotkey()) return false;
		const allow = new Set();
		let blocked = false;
		for (const { test, allow: ok } of guards.values()) {
			let on = false;
			try { on = !!test(event); } catch { on = false; }
			if (!on) continue;
			if (!ok.length) return false;
			if (blocked) { for (const s of [...allow]) if (!ok.includes(s)) allow.delete(s); }
			else { ok.forEach(s => allow.add(s)); blocked = true; }
		}
		const typing = hotkeyTyping(event);
		const hits = [...entries.values()].filter(e => typeof e.run === 'function'
			&& (!event.repeat || e.repeat)
			&& (!typing || e.typing)
			&& (!blocked || allow.has(scopeKind(e.scope)))
			&& sameHotkey(keyOf(e), { code: event.code, alt: !!event.altKey, ctrl: !!event.ctrlKey, shift: !!event.shiftKey })
			&& scopeOk(e));
		hits.sort((a, b) => (b.priority - a.priority) || (SPECIFIC[scopeKind(b.scope)] - SPECIFIC[scopeKind(a.scope)]) || (a.order - b.order));
		for (const e of hits) {
			try { if (e.when && !e.when(event)) continue; } catch { continue; }
			let result;
			try { result = e.run(event); } catch (error) { warn(`HotkeyHub: ${e.id} falhou: ${error?.message || error}`); result = true; }
			if (result === false) continue;
			event.preventDefault?.();
			event.stopImmediatePropagation?.();
			return e.id;
		}
		return false;
	}

	return {
		register,
		unregister,
		get: id => (entries.has(id) ? handle(entries.get(id)) : null),
		list: () => [...entries.values()].sort((a, b) => a.order - b.order).map(handle),
		usedBy,
		conflicts,
		guard,
		dispatch,
		battleOnly: (id, key) => (entries.has(id) ? inBattleOnly(entries.get(id), normalizeHotkey(key) || keyOf(entries.get(id))) : false),
		state,
	};
}

export { normalizeHotkey, sameHotkey };
