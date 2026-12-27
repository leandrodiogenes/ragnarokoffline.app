/**
 * UI/Components/CozinhaWindow/CozinhaMesa.js — os seis espaços de buff das comidas e poções (#1252, #1342), sem janela própria.
 * O servidor manda o estado a cada mudança e a cada mapa ("@@event cozinha mesa <espaço>:<item>:<ms que faltam>:<ms ao todo>,..."; "-" = tudo livre).
 *
 *   import Mesa from 'UI/Components/CozinhaWindow/CozinhaMesa.js';
 *   Mesa.read(texto)            estado novo do servidor
 *   Mesa.active(espaço)         { item, end, total } ou null
 *   Mesa.onChange(fn)           avisa quando muda ou quando um efeito acaba
 *   Mesa.leftText(ms)           "12 min", "45 s"
 *   SLOTS, SLOT                 nomes dos espaços e espaço de cada item próprio (CozinhaDados.js)
 *
 * Aqui também: a linha "Livre para usar" / "Espaço ocupado" no tooltip da comida, e o aviso na tela quando um efeito acaba. O aviso espera
 * alguns segundos: se o Auto Caça já usou outro, ele não aparece.
 */
import Preferences from 'Core/Preferences.js';
import NotifyCenter from 'UI/Components/NotifyCenter/NotifyCenter.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import ItemTooltip, { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import { SLOT } from './CozinhaDados.js';

export { SLOT };
export const SLOTS = ['', 'Prato principal', 'Bebida', 'Sobremesa', 'Poção', 'Lanche', 'Revestimento'];
/** Espaços que servem todos os personagens da conta no mapa (mesa.cpp). */
export const GRUPO = new Set([2, 3, 4, 5]);
const GRACE = 6000;
const prefs = Preferences.get('CozinhaMesa', { warn: true }, 1.0);
const state = new Map(), clocks = new Map(), listeners = new Set();
const plain = id => ({ ITID: id, IsIdentified: 1 });
const emit = () => { for (const fn of listeners) { try { fn(); } catch (error) { console.error('[CozinhaMesa]', error); } } };

function ended(slot, item) {
	if (state.get(slot)?.item !== item) return;
	state.delete(slot);
	emit();
	clocks.set(slot, setTimeout(() => {
		clocks.delete(slot);
		if (state.has(slot) || !prefs.warn) return;
		const icon = document.createElement('span');
		icon.append(ItemSlot.img(plain(item)));
		NotifyCenter.aviso({ icon, title: `${SLOTS[slot]}: espaço livre`, text: `Acabou o efeito de ${itemName(plain(item))}.`, cls: 'fav', click: () => (slot === 4 || slot === 6 ? globalThis.__alquimiaWindow : globalThis.__cozinhaWindow)?.open() });
	}, GRACE));
}
function read(text) {
	for (const t of clocks.values()) clearTimeout(t);
	clocks.clear();
	state.clear();
	for (const part of String(text).split(',')) {
		const [slot, item, left, total] = part.split(':').map(Number);
		if (!(slot >= 1 && slot < SLOTS.length) || !item || !(left > 0)) continue;
		state.set(slot, { item, end: Date.now() + left, total: Math.max(total || 0, left) });
		clocks.set(slot, setTimeout(() => { clocks.delete(slot); ended(slot, item); }, left));
	}
	emit();
}
const active = slot => state.get(slot) || null;
const leftText = ms => ms >= 60000 ? `${Math.ceil(ms / 60000)} min` : `${Math.max(1, Math.ceil(ms / 1000))} s`;
const onChange = fn => { listeners.add(fn); return () => listeners.delete(fn); };

ItemTooltip.addSubtitle?.(item => {
	const slot = SLOT[Number(item?.ITID)];
	if (!slot) return null;
	const now = active(slot);
	if (!now) return `${SLOTS[slot]}: espaço livre, pode usar`;
	const left = leftText(now.end - Date.now());
	return now.item === Number(item.ITID) ? `Ativo agora: faltam ${left}` : `${SLOTS[slot]} ocupado por ${itemName(plain(now.item))}: faltam ${left}`;
});

export default { read, active, leftText, onChange, prefs, SLOTS, SLOT, GRUPO };
