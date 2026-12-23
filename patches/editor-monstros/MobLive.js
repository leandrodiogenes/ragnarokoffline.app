/**
 * UI/Components/MobEditor/MobLive.js — todo jogador recebe o nome, o desenho e o tamanho dos monstros mudados no editor (#1048, #1049).
 *
 * `@mobedui visual` no primeiro mapa e a cada `@@event mobvisual`; a última lista fica no localStorage para o monstro já nascer certo na tela
 * antes de o servidor responder. Quem já está à vista é redesenhado. Evento de janela `ro-mobvisual` ({ detail: { ids } }).
 * O aviso também chega quando muda onde um criado nasce, o que ele derruba ou onde ele conta (#1139): evento `ro-mobcriado`, para quem guarda
 * lista de monstros ou de cartas pedir de novo.
 * `request(verbo)` faz um pedido do editor de fora dele (admin das Caçadas); devolve o objeto ou joga o erro do servidor.
 */
import EntityManager from 'Renderer/EntityManager.js';
import EffectManager from 'Renderer/EffectManager.js';
import MobLook from 'DB/Monsters/MobLook.js';
import SizeEffect from 'DB/Monsters/MonsterSizeEffect.js';
import { forget } from 'UI/Components/BestiarioWindow/MobSprite.js';

const KEY = 'MobEditor.visual';
let ask = null, done = false, busy = null, again = false;
export function setTransport(fn) { ask = fn; }
export async function request(line) {
	if (!ask) throw Error('Servidor indisponível.');
	const text = String(await ask('mobedui', line, 15000)), cut = text.indexOf('|');
	if (text.slice(0, cut) !== 'ok') throw Error(text.slice(cut + 1) || 'Resposta inválida do servidor.');
	return JSON.parse(text.slice(cut + 1));
}

const light = e => SizeEffect.applyEffects(e._job, e, EffectManager, e.isVisible?.() !== false);
/** `@@event mobfase <gid> <efeitos|-> <tamanho>`: o monstro mudou de fase, ou o aviso repetido de quem já mudou. */
export function phase(text) {
	const [gid, fx, size] = String(text).trim().split(/\s+/), id = Number(gid), e = EntityManager.get(id);
	if (!e) return;   // chega de novo em 3 s, quando ele estiver à vista
	const old = SizeEffect.effectsOf(e._job, id), diff = MobLook.setPhase(id, fx, size);
	if (diff.fx) { for (const x of old) if (x >= 0) EffectManager.remove(null, id, x); light(e); }
	if (diff.size) e.job = e._job;
}
export function apply(list) {
	// os efeitos antigos saem antes de a lista mudar: depois ninguém mais sabe quais eram
	const told = new Set(list.map(l => Number(l[0]))), seen = [];
	EntityManager.forEach(e => { if (e._job && (told.has(e._job) || MobLook.get(e._job))) seen.push([e, String(MobLook.effects(e._job, e.GID)), MobLook.art(e._job)]); });
	const before = new Map(seen.map(([e]) => [e, SizeEffect.effectsOf(e._job, e.GID)]));
	const ids = MobLook.set(list);
	if (!ids.length) return ids;
	const all = new Set(ids);
	for (const id of ids) forget(id);
	for (const [e, fx, art] of seen) if (all.has(e._job) && (fx !== String(MobLook.effects(e._job, e.GID)) || art !== MobLook.art(e._job))) {
		for (const id of before.get(e)) if (id >= 0) EffectManager.remove(null, e.GID, id);
		light(e);
	}
	EntityManager.forEach(e => { if (all.has(e._job)) e.job = e._job; });
	window.dispatchEvent(new CustomEvent('ro-mobvisual', { detail: { ids } }));
	return ids;
}
try { MobLook.set(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch { /* sem a lista guardada, espera o servidor */ }

/** Sem `force`, só a primeira vez vai ao servidor. */
export function sync(force = false) {
	if (!done) MobLook.reapply();   // o login relê as tabelas de monstro
	if (!ask || (done && !force)) return Promise.resolve();
	if (busy) { again = true; return busy; }
	busy = (async () => {
		try {
			const text = String(await ask('mobedui', 'visual', 10000));
			if (!text.startsWith('ok|')) throw new Error(text);
			const list = JSON.parse(text.slice(3)).d;
			done = true;
			apply(list);
			if (force) window.dispatchEvent(new CustomEvent('ro-mobcriado'));
			try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* cheio: só perde o adiantamento */ }
		} catch (error) {
			console.warn('[mobedit] visual:', error?.message || error);
		} finally {
			busy = null;
			if (again) { again = false; sync(true); }
		}
	})();
	return busy;
}
export default { setTransport, request, sync, apply, phase };
