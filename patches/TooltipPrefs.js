/**
 * UI/Components/Tooltips/TooltipPrefs.js — preferências de todos os tooltips de hover (#371, #375).
 *
 * Um lugar só para o tooltip de item (ItemTooltip), o de monstro (MobTooltip), o de mapa (MapTooltip) e o de habilidade (SkillTooltip).
 * A janela Esc → Tooltips (TooltipConfig) edita; os tooltips só leem. Sem dependência de janela: o ItemTooltip importa.
 * Guardado por conta no banco (@cdata, espaço "tips"), com o localStorage ("Tooltips") como cópia local: vale em qualquer PC/client
 * da conta. Ao entrar no mapa vale o do servidor (CONFIG-CLIENT-PROJECT.md, ClientData).
 *
 *   TooltipPrefs.prefs.mob.mode        'compact' (Shift mostra o completo) | 'full' (sempre completo)
 *   TooltipPrefs.prefs.mob.follow      true = segue o cursor; false = ao lado do elemento
 *   TooltipPrefs.prefs.item.compare    'always' | 'shift' | 'never' (caixa "Equipado")
 *   TooltipPrefs.prefs.pinKey          atalho de fixar (HotkeyControl), null = sem atalho (o jogador escolhe)
 *   TooltipPrefs.isOff('mob.drops')    seção desligada no Esc → Tooltips
 *   TooltipPrefs.full('mob')           mostrar o completo agora (modo "sempre" ou Shift apertado)
 *   TooltipPrefs.onChange(fn)          fn(qual) a cada mudança ('prefs' ou 'shift')
 */
import Preferences from 'Core/Preferences.js';
import Session from 'Engine/SessionStorage.js';
import ClientData from 'Plugins/Ragnarok/ClientData.mjs';

const DEFAULTS = {
	pinKey: null, pinMiddle: true, closeOutside: true, hint: true,
	mob: { mode: 'compact', follow: true },
	map: { mode: 'compact', follow: true },
	skill: { mode: 'compact', follow: true, lang: 'pt' },   // tooltip de habilidade (#553); lang: 'pt' (tradução) | 'en' (texto do jogo)
	item: { compare: 'always' },
	off: [],
};
const prefs = Preferences.get('Tooltips', JSON.parse(JSON.stringify(DEFAULTS)), 1.0);
for (const kind of ['mob', 'map', 'skill', 'item']) prefs[kind] = { ...DEFAULTS[kind], ...(prefs[kind] || {}) };
if (!Array.isArray(prefs.off)) prefs.off = [];

const listeners = new Set();
let shift = false;
const emit = what => { for (const fn of listeners) { try { fn(what); } catch (error) { console.error('[Tooltips]', error); } } };

function save(what = 'prefs') { prefs.save?.(); ClientData.touch('tips'); emit(what); }

// ---------------------------------------------------------------- por conta (@cdata "tips"): texto curto por chave
const bit = v => (v ? '1' : '0');
const keyOut = k => (k && /^[A-Za-z0-9]+$/.test(k.code) ? `${bit(k.ctrl)}${bit(k.alt)}${bit(k.shift)}:${k.code}` : '-');
function keyIn(text) {
	const m = /^([01])([01])([01]):([A-Za-z0-9]+)$/.exec(text || '');
	return m ? { code: m[4], ctrl: m[1] === '1', alt: m[2] === '1', shift: m[3] === '1' } : null;
}
ClientData.bind('tips', {
	owner: () => Number(Session.AID) || 0,
	read() {
		const out = { pk: keyOut(prefs.pinKey), mid: bit(prefs.pinMiddle), out: bit(prefs.closeOutside), hint: bit(prefs.hint),
			mm: prefs.mob.mode === 'full' ? 'f' : 'c', mf: bit(prefs.mob.follow), pm: prefs.map.mode === 'full' ? 'f' : 'c', pf: bit(prefs.map.follow), sm: prefs.skill.mode === 'full' ? 'f' : 'c', sf: bit(prefs.skill.follow), sl: prefs.skill.lang === 'en' ? 'en' : 'pt', ic: prefs.item.compare };
		for (const k of prefs.off) if (/^[a-z]+(\.[a-zA-Z0-9_-]+)+$/.test(k)) out[`o.${k}`] = '1';
		return out;
	},
	apply(d) {
		if (d.pk !== undefined) prefs.pinKey = keyIn(d.pk);
		if (d.mid !== undefined) prefs.pinMiddle = d.mid === '1';
		if (d.out !== undefined) prefs.closeOutside = d.out === '1';
		if (d.hint !== undefined) prefs.hint = d.hint === '1';
		if (d.mm) prefs.mob = { ...prefs.mob, mode: d.mm === 'f' ? 'full' : 'compact' };
		if (d.mf !== undefined) prefs.mob = { ...prefs.mob, follow: d.mf === '1' };
		if (d.pm) prefs.map = { ...prefs.map, mode: d.pm === 'f' ? 'full' : 'compact' };
		if (d.pf !== undefined) prefs.map = { ...prefs.map, follow: d.pf === '1' };
		if (d.sm) prefs.skill = { ...prefs.skill, mode: d.sm === 'f' ? 'full' : 'compact' };
		if (d.sf !== undefined) prefs.skill = { ...prefs.skill, follow: d.sf === '1' };
		if (d.sl === 'en' || d.sl === 'pt') prefs.skill = { ...prefs.skill, lang: d.sl };
		if (['always', 'shift', 'never'].includes(d.ic)) prefs.item = { ...prefs.item, compare: d.ic };
		prefs.off = Object.keys(d).filter(k => k.startsWith('o.') && d[k] === '1').map(k => k.slice(2));
		prefs.save?.();
		emit('prefs');
	},
});

/** Shift apertado mostra o completo (e o "Equipado" no modo "só com Shift"). */
function setShift(on) { if (shift === on) return; shift = on; emit('shift'); }
window.addEventListener('keydown', e => { if (e.key === 'Shift') setShift(true); }, true);
window.addEventListener('keyup', e => { if (e.key === 'Shift') setShift(false); }, true);
window.addEventListener('blur', () => setShift(false));

export default {
	prefs,
	DEFAULTS,
	get shift() { return shift; },
	isOff: key => prefs.off.includes(key),
	setOff(key, off) {
		const has = prefs.off.includes(key);
		if (off && !has) prefs.off.push(key);
		else if (!off && has) prefs.off = prefs.off.filter(k => k !== key);
		save();
	},
	full: kind => prefs[kind]?.mode === 'full' || shift,
	/** Mostra o "Equipado"? Pela opção do item e pelo Shift. */
	compare: () => prefs.item.compare === 'always' || (prefs.item.compare === 'shift' && shift),
	set(patch) { Object.assign(prefs, patch); save(); },
	setKind(kind, patch) { prefs[kind] = { ...prefs[kind], ...patch }; save(); },
	reset() { Object.assign(prefs, JSON.parse(JSON.stringify(DEFAULTS))); save(); },
	onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
};
