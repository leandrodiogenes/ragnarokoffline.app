/**
 * NpcAnim — que desenhos têm animação parado e andando, para os filtros de quem escolhe aparência (#1239).
 *   await scan(ids, (feitos, total) => {})   // lê só os .act que ainda não conhece; o resultado fica no localStorage, por arquivo
 *   has(id, { idle, walk })                  // passa no filtro? (depois do scan)
 *   HTML, attach(box, changed) -> { idle, walk }   // os dois botões; `changed(filtro)` quando um muda
 * Parado: o desenho muda de um quadro para o outro. Andando: tem o grupo de andar, diferente do parado.
 */
import Client from 'Core/Client.js';
import Memory from 'Core/MemoryManager.js';
import DB from 'DB/DBManager.js';
import ACT from 'Loaders/Action.js';

const KEY = 'NpcEditor.anim', LANES = 24;
let known = null;   // caminho -> 0..3 (1 parado, 2 andando)
const table = () => { if (!known) try { known = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { known = {}; } return known; };
const pathOf = id => { try { const p = DB.getBodyPath(id, 0); return p && !/\.gr2$/i.test(p) ? p : ''; } catch { return ''; } };
const shape = a => JSON.stringify((a?.layers || []).filter(l => l.index >= 0).map(l => [l.index, l.spr_type, l.is_mirror, l.pos, l.scale, l.angle]));
function judge(act) {
	const group = g => act.actions.slice(g * 8, g * 8 + 8).map(a => a.animations.map(shape)), idle = group(0), walk = group(1);
	const lively = idle.some(frames => new Set(frames).size > 1), moves = walk.some(frames => frames.some(f => f !== '[]')) && JSON.stringify(walk) !== JSON.stringify(idle);
	return (lively ? 1 : 0) | (moves ? 2 : 0);
}
/** getRawFile, nunca getFile: este guarda o arquivo cru no lugar do desenho pronto, e o jogo passaria a não desenhar o NPC. */
const read = path => new Promise(done => {
	const resolve = v => { done(v); setTimeout(() => Memory.remove(null, `raw:${path}.act`)); };   // são mais de mil arquivos: não ficam na memória
	try { Client.getRawFile(`${path}.act`, data => { try { const r = new ACT(data).compile(); resolve(r.actions?.length ? judge(r) : 0); } catch { resolve(0); } }, () => resolve(0)); } catch { resolve(0); }
});
export async function scan(ids, progress = () => {}) {
	const t = table(), todo = [...new Set(ids.map(pathOf))].filter(p => p && !(p in t));
	let next = 0, done = 0;
	await Promise.all(Array.from({ length: LANES }, async () => {
		while (next < todo.length) { const p = todo[next++]; t[p] = await read(p); if (++done % 20 === 0) progress(done, todo.length); }
	}));
	if (todo.length) try { localStorage.setItem(KEY, JSON.stringify(t)); } catch { /* cheio: lê de novo na próxima visita */ }
}
/** Desenho próprio ou criado: o arquivo tem nome do conteúdo, então a resposta guardada nunca fica velha. */
export function has(id, { idle, walk }) {
	const v = table()[pathOf(id)] || 0;
	return (!idle || !!(v & 1)) && (!walk || !!(v & 2));
}
export const HTML = '<button class="ui-chip" data-anim="idle" title="Só os que se mexem quando estão parados">Animado parado</button><button class="ui-chip" data-anim="walk" title="Só os que têm animação de andar">Animado andando</button>';
export function attach(box, changed) {
	const f = { idle: false, walk: false };
	for (const b of box.querySelectorAll('[data-anim]')) b.addEventListener('click', () => { f[b.dataset.anim] = !f[b.dataset.anim]; b.classList.toggle('on', f[b.dataset.anim]); changed(f); });
	return f;
}
