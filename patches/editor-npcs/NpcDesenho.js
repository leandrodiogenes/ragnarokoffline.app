/**
 * NpcDesenho — o desenho de um NPC do editor num canvas, venha ele de NPC, monstro, homúnculo ou personagem.
 *   paint(canvas, npc, { still, max, pose })   // desenha agora se já carregou; senão carrega e desenha sozinho. `still`: quadro parado; `pose`: outra animação
 *   sourceOf(npc)      // 'npc' | 'own' (desenho próprio, NpcLive) | 'mob' | 'hom' | 'char'
 *   npcIds(), homIds() // desenhos que o client conhece: [[id, nome do arquivo]]
 *   exists(id)         // Promise<bool>: há arquivo para esse ID
 * Direção do servidor: 0 norte, 2 oeste, 4 sul, 6 leste; a do desenho começa no sul e gira por oeste.
 */
import DB from 'DB/DBManager.js';
import MonsterTable from 'DB/Monsters/MonsterTable.js';
import { drawMob, loadMob } from 'UI/Components/BestiarioWindow/MobSprite.js';
import { drawChar, loadChar, makeChar } from 'UI/Components/LegadoWindow/CharSprite.js';
import { isOwn } from './NpcLive.js';

const INVISIBLE = new Set([45, 111, 139, 32767]);
export const artDir = dir => (12 - dir) % 8;
export const sourceOf = n => (n.look ? 'char' : isOwn(n.sprite) ? 'own' : DB.isNPC(n.sprite) ? 'npc' : DB.isHomunculus(n.sprite) ? 'hom' : 'mob');
const known = test => Object.keys(MonsterTable).map(Number).filter(id => Number.isInteger(id) && !INVISIBLE.has(id) && test(id) && MonsterTable[id]).sort((a, b) => a - b).map(id => [id, String(MonsterTable[id])]);
export const npcIds = () => known(id => DB.isNPC(id) && !isOwn(id));
export const homIds = () => known(id => DB.isHomunculus(id));
export const exists = id => loadMob(id).then(Boolean, () => false);

const people = new Map();   // aparência -> { entity, ready, job }
let count = 0;
function person(n) {
	const { sit: _sit, ...look } = n.look, key = JSON.stringify([n.sprite, look]);
	if (!people.has(key)) {
		if (people.size > 60) people.delete(people.keys().next().value);
		const p = { entity: makeChar({ job: n.sprite, ...look }, `npc${count++}`), ready: false };
		p.job = loadChar(p.entity).then(ok => { p.ready = ok; if (!ok) people.delete(key); return ok; }, () => { people.delete(key); return false; });
		people.set(key, p);
	}
	return people.get(key);
}
const mobs = new Map();     // id -> sprite já lido (null = sem arquivo)
const wanted = new WeakMap();   // canvas -> o que ele deve mostrar agora
/** O último desenho deixa o ctx deslocado e ampliado: sem voltar ao normal, sobraria um pedaço do NPC anterior. */
const clear = canvas => { const ctx = canvas.getContext('2d'); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); };
export function paint(canvas, n, { still = false, max = 3, pose = n.life?.base || 0 } = {}) {
	const key = `${n.sprite}|${JSON.stringify(n.look)}`, direction = artDir(n.dir), time = still ? 0 : Date.now(), again = () => { if (wanted.get(canvas) === key) paint(canvas, n, { still, max, pose }); };
	const fresh = wanted.get(canvas) !== key;
	wanted.set(canvas, key);
	if (!n.sprite && !n.look) { clear(canvas); return; }
	if (n.look) {
		const p = person(n);
		if (p.ready) drawChar(canvas, p.entity, { action: pose || (n.look.sit ? 2 : 0), direction, time, play: !still, max });
		else if (fresh) { clear(canvas); p.job.then(ok => { if (ok) again(); }); }
		return;
	}
	if (mobs.get(n.sprite)) drawMob(canvas, mobs.get(n.sprite), { action: pose, direction, time, max });
	else if (fresh) { clear(canvas); loadMob(n.sprite).then(mob => { if (mob) { mobs.set(n.sprite, mob); again(); } }).catch(() => {}); }
}
