/**
 * NpcMissoes — as missões criadas no Editor de NPCs, para todo jogador (épico 94): o diário do jogo (Alt+U) só conhece as do arquivo dele, e pergunta aqui
 * pelas nossas (gancho no SystemDatabase.getQuestInfo, posto pelo editor_npcs.py: `globalThis.__missaoNpc(id)`).
 *   setTransport(fn); sync()   // lê do servidor (`@npcedui missoes`) a cada mapa pronto e no aviso "@@event npcmissao"
 */
import { Known, missionAsks } from './NpcPecas.js';

const FIRST = 970001;
let ask = null, last = 0;
export function setTransport(fn) { ask = fn; }
export async function sync(force = false) {
	if (!ask || (!force && Date.now() - last < 60000)) return;
	last = Date.now();
	try { const text = String(await ask('npcedui', 'missoes', 10000)); if (text.startsWith('ok|')) Known.setMissions(JSON.parse(text.slice(3))); } catch (error) { console.warn('[npcedit] missões:', error?.message || error); }
}
globalThis.__missaoNpc = id => {
	if (!(id >= FIRST)) return null;
	const m = Known.missions.get(Number(id)), lines = m ? [m.about, m.items.length || m.kills.length ? `Objetivo: ${missionAsks(m)}.` : ''].filter(Boolean) : [];
	return { Title: m?.name || 'Missão', Description: lines.join('\n'), Summary: m ? missionAsks(m) : '', IconName: 'ico_nq.bmp', NpcSpr: null, NpcNavi: null, NpcPosX: null, NpcPosY: null, RewardItemList: [], RewardEXP: 0, RewardJEXP: 0 };
};
export default { setTransport, sync };
