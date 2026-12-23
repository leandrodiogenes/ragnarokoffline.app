/**
 * MobFx — escolher os efeitos visuais de um monstro (#1051): os que os monstros do jogo usam (auras dos MVPs e outros) e todos os EF_* do
 * rAthena. Usado na aba Aparência (ficam ligados) e nas fases (ligam quando ele chega nela).
 *
 *   MobFx.open(ctx, { title, chosen: [ids], done: ids => ... })      até 5
 *   MobFx.text(ids) → "Aura verde + 2" para mostrar numa linha       MobFx.stop() tira a prova
 * "Ver em mim" liga no seu personagem por 6 segundos, só neste client. Efeito de um instante aparece e some: para ficar, use os do grupo de cima.
 */
import EffectManager from 'Renderer/EffectManager.js';
import Session from 'Engine/SessionStorage.js';
import SizeEffect from 'DB/Monsters/MonsterSizeEffect.js';
import EFS from 'UI/Components/ItemEditor/SpecialEffects.js';
import { lower } from 'UI/Components/ItemEditor/MobPicker.js';

export const MAX = 5;
const names = new Map(EFS), nice = n => String(n).replace(/^EF_/, '').toLowerCase().replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase());
export const nameOf = id => (names.has(id) ? nice(names.get(id)) : `Efeito ${id}`);
export const text = ids => (!ids?.length ? 'nenhum' : `${nameOf(ids[0])}${ids.length > 1 ? ` + ${ids.length - 1}` : ''}`);

export const CSS = `
.mx-list{flex:1;min-height:220px;max-height:50vh;overflow:auto}
.mx-list .ui-li{gap:8px}
.mx-list .nm{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mx-list small{color:var(--ui-tx-3)}
.mx-list .mk{width:16px;flex:none;text-align:center;color:var(--ui-ac)}
.mx-list h4{margin:0;padding:8px 10px 4px;color:var(--ui-tx-2);font-size:calc(var(--ui-fs) - 1px)}
.mx-on{display:flex;gap:4px;align-items:center;height:30px;overflow-x:auto;overflow-y:hidden;flex:none}
.mx-on .ui-chip{flex:none}.mx-on .x{cursor:pointer;margin-left:5px;color:var(--ui-tx-3)}
`;

let trial = [], timer = 0;
export function stop() {
	clearTimeout(timer);
	const e = Session.Entity;
	if (e) for (const id of trial) EffectManager.remove(null, e.GID, id);
	trial = [];
}
function tryOn(ids) {
	stop();
	const e = Session.Entity;
	if (!e) return false;
	trial = [...ids];
	for (const id of trial) EffectManager.spam({ effectId: id, ownerAID: e.GID, position: e.position });
	timer = setTimeout(stop, 6000);
	return true;
}
/** Conjuntos que os monstros do jogo usam: [[ids], quantos monstros, exemplo]. */
function sets(mobs, nameOfMob) {
	const all = new Map();
	for (const m of mobs) {
		const ids = m.made ? [] : SizeEffect.getEffects(m.id).filter(id => id >= 0);
		if (!ids.length) continue;
		const k = ids.join(), s = all.get(k) || all.set(k, [ids, 0, '']).get(k);
		s[1]++;
		if (!s[2] || (m.boss === 2 && m.maps.length)) s[2] = nameOfMob(m.id);
	}
	return [...all.values()].sort((a, b) => b[1] - a[1]);
}
export function open(ctx, { title, chosen, done }) {
	const box = ctx.dialog(`<h3>${title}</h3><input class="mx-q" data-ui-search placeholder="Nome ou número do efeito"><div class="ui-panel ui-list mx-list"></div><div class="mx-on"></div>
		<div class="acts"><button class="ui-btn" data-a="see" title="Liga os escolhidos no seu personagem por 6 segundos, só neste client. Afaste a janela para ver">Ver em mim</button><span class="hint" style="flex:1">O nome é o do jogo. Muitos aparecem e somem: os do primeiro grupo são os que ficam.</span><button class="ui-btn ghost" data-a="no">Cancelar</button><button class="ui-btn pri" data-a="ok">Usar</button></div>`, '', stop);
	const pick = [...chosen], q = box.querySelector('.mx-q'), out = box.querySelector('.mx-list'), used = sets(ctx.mobs(), ctx.nameOf);
	const chips = () => {
		box.querySelector('.mx-on').innerHTML = pick.map(id => `<span class="ui-chip on">${ctx.esc(nameOf(id))}<span class="x" data-x="${id}" title="Tirar">✕</span></span>`).join('') || '<span class="hint">Nenhum efeito escolhido.</span>';
		box.querySelector('[data-a=see]').disabled = !pick.length;
	};
	const draw = () => {
		const t = lower(q.value.trim()), hit = EFS.filter(([id, n]) => !t || String(id) === t || lower(nice(n)).includes(t)).slice(0, 300), mark = on => `<span class="mk">${on ? '✓' : ''}</span>`;
		const top = used.filter(([ids, , who]) => !t || ids.some(id => String(id) === t || lower(nameOf(id)).includes(t)) || lower(who).includes(t));
		out.innerHTML = (top.length ? `<h4>Usados pelos monstros do jogo</h4>${top.map(([ids, n, who]) => `<div class="ui-li" data-set="${ids.join('.')}">${mark(ids.every(id => pick.includes(id)))}<span class="nm">${ctx.esc(text(ids))}</span><small>como ${ctx.esc(who)} · ${n} ${n > 1 ? 'monstros' : 'monstro'}</small></div>`).join('')}` : '')
			+ (hit.length ? `<h4>Todos os efeitos</h4>${hit.map(([id, n]) => `<div class="ui-li" data-id="${id}">${mark(pick.includes(id))}<span class="nm">${ctx.esc(nice(n))}</span><small>${id}</small></div>`).join('')}` : '') || '<div class="ui-empty">Nenhum efeito com esse nome.</div>';
		chips();
	};
	const redraw = () => { const top = out.scrollTop; draw(); out.scrollTop = top; };
	draw();
	let wait = 0;
	q.addEventListener('input', () => { clearTimeout(wait); wait = setTimeout(draw, 120); });
	box.addEventListener('click', e => {
		const a = e.target.closest('[data-a]')?.dataset.a, x = e.target.closest('[data-x]')?.dataset.x, one = e.target.closest('[data-id]')?.dataset.id, set = e.target.closest('[data-set]')?.dataset.set;
		if (a === 'no') ctx.closeDialog();
		else if (a === 'ok') { ctx.closeDialog(); done(pick); }
		else if (a === 'see') { if (!tryOn(pick)) ctx.toast('Entre num mapa para ver o efeito.', 'warn'); }
		else if (x) { pick.splice(pick.indexOf(Number(x)), 1); redraw(); }
		else if (one || set) {
			const ids = one ? [Number(one)] : set.split('.').map(Number), has = ids.every(id => pick.includes(id));
			if (has) for (const id of ids) pick.splice(pick.indexOf(id), 1);
			else if (new Set([...pick, ...ids]).size > MAX) { ctx.toast(`São até ${MAX} efeitos.`, 'warn'); return; }
			else for (const id of ids) if (!pick.includes(id)) pick.push(id);
			redraw();
		}
	});
}
export default { open, stop, text, nameOf, CSS, MAX };
