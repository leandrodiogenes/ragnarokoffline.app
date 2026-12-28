/**
 * NpcMenu — menu do botão direito num NPC do mapa (#1513). Só para GM 99; quem não é GM não vê nada.
 *   NpcMenu.register(info => [entradas do PopupMenu])   // devolve o que oferece para aquele NPC; [] = nada
 *   info: { gid, name, sprite, id, place }              // id: número no Editor de NPCs (0 = NPC do jogo); place: qual dos lugares dele (0, o primeiro)
 * O jogo pergunta `globalThis.__npcMenu(entidade, x, y)` (gancho no MapControl.js, posto pelo editor_npcs.py): true = o clique é nosso. Quem é o NPC, só o
 * servidor sabe (`@npcedui quem <gid>`), então o menu abre quando a resposta chega. Sem nenhuma entrada, não abre. NPC do jogo oferece "Trazer para o Editor de NPCs" (#1514).
 */
import PopupMenu from 'UI/Components/PopupMenu/PopupMenu.js';
import ItemEditLive from 'UI/Components/ItemEditor/ItemEditLive.js';

const NPC = new Set([6, 12]);   // Entity.TYPE_NPC e TYPE_NPC2, o que anda
const offers = [];
let ask = null, turn = 0;

export const register = fn => { offers.push(fn); };
export function setTransport(fn) { ask = fn; }
async function show(entity, x, y) {
	const now = ++turn, text = String(await ask('npcedui', `quem ${entity.GID}`, 8000));
	if (now !== turn || !text.startsWith('ok|')) return;
	const { id, k } = JSON.parse(text.slice(3)), name = String(entity.display?.name || 'NPC').split('#')[0];
	const list = offers.flatMap(fn => fn({ gid: entity.GID, name, sprite: Number(entity.job) || 0, id, place: k }) || []);
	if (list.length) PopupMenu.open(x, y, [{ title: name }, ...list]);
}
globalThis.__npcMenu = (entity, x, y) => {
	if (!entity || !ask || !NPC.has(entity.objecttype) || !ItemEditLive.isGM()) return false;
	show(entity, x, y).catch(() => {});   // servidor antigo ou fora do ar: sem menu
	return true;
};
export default { register, setTransport };
