/**
 * NpcLive — desenhos próprios de NPC (#1210): todo jogador recebe a lista "número → arquivo" e o client passa a desenhá-los.
 *   NpcLive.sync(force)      // `@npcedui desenhos`; sem `force`, só a primeira vez vai ao servidor. O aviso "@@event npcvisual" chama com force
 *   NpcLive.set(lista)       // aplica uma resposta que já chegou: [[id, arquivo, nome em encodeURIComponent, anda 0|1]]
 *   NpcLive.list()           // [{ id, file, name, walks }], do mais novo para o mais velho;  NpcLive.get(id);  NpcLive.isOwn(id)
 *   NpcLive.hold({ spr, act, name, walks }) // desenho que voltou do Studio e ainda não foi salvo (#1358): devolve um número que só este client
 *                            // conhece, para a prévia; `held(id)` = o que foi guardado, ou null. Quem salva o NPC troca pelo número de verdade
 * Evento de janela `ro-npcvisual` ({ detail: { ids } }) quando algo muda. A última lista fica no localStorage: o NPC já nasce certo na tela antes
 * de o servidor responder.
 */
import MonsterTable from 'DB/Monsters/MonsterTable.js';
import EntityManager from 'Renderer/EntityManager.js';
import { forget, lend, mobOfBytes } from 'UI/Components/BestiarioWindow/MobSprite.js';

const KEY = 'NpcEditor.desenhos', MIN = 19123, MAX = 19998;
const own = new Map();
let ask = null, done = false, busy = null, again = false;
const waiting = new Map();   // acima de qualquer número de verdade → desenho que ainda não foi salvo
let last = 90000;
export function hold(art) { const id = ++last; lend(id, mobOfBytes(art.spr, art.act)); waiting.set(id, art); return id; }
export const held = id => waiting.get(Number(id)) || null;
export const isOwn = id => (id >= MIN && id <= MAX) || waiting.has(id);
export const get = id => own.get(Number(id)) || null;
export const list = () => [...own.values()].sort((a, b) => b.id - a.id);
const decode = s => { try { return decodeURIComponent(s); } catch { return String(s); } };
function put() { for (const s of own.values()) MonsterTable[s.id] = s.file; }

export function set(rows) {
	const next = new Map(rows.filter(([id, file]) => id >= MIN && id <= MAX && /^ro_n_[0-9a-f]{8}$/.test(file)).map(([id, file, name, walks]) => [id, { id, file, name: decode(name), walks: !!walks }]));
	const ids = [...new Set([...own.keys(), ...next.keys()])].filter(id => own.get(id)?.file !== next.get(id)?.file), all = new Set(ids);
	own.clear();
	for (const [id, s] of next) own.set(id, s);
	for (const id of ids) if (!own.has(id)) delete MonsterTable[id];
	put();
	for (const id of ids) forget(id);
	if (ids.length) EntityManager.forEach(e => { if (all.has(e._job)) e.job = e._job; });   // quem está à vista troca de desenho na hora
	try { localStorage.setItem(KEY, JSON.stringify(rows)); } catch { /* cheio: só perde o adiantamento */ }
	window.dispatchEvent(new CustomEvent('ro-npcvisual', { detail: { ids } }));
}
try { set(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch { /* espera o servidor */ }

export function setTransport(fn) { ask = fn; }
export function sync(force = false) {
	if (!done) put();   // o login relê as tabelas do jogo por cima
	if (!ask || (done && !force)) return Promise.resolve();
	if (busy) { again = true; return busy; }
	busy = (async () => {
		try {
			const text = String(await ask('npcedui', 'desenhos', 10000));
			if (!text.startsWith('ok|')) throw new Error(text);
			set(JSON.parse(text.slice(3)).d);
			done = true;
		} catch (error) {
			console.warn('[npcedit] desenhos:', error?.message || error);
		} finally {
			busy = null;
			if (again) { again = false; sync(true); }
		}
	})();
	return busy;
}
export default { isOwn, hold, held, get, list, set, setTransport, sync };
