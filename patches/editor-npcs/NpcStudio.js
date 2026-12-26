/**
 * NpcStudio — "Enviar para o Studio" no Editor de NPCs (#1358). Contrato: ro-source/docs/editor-itens/PONTE-STUDIO-TIPOS.md → "NPC".
 *
 * - Só NPC salvo, criado aqui: vai o desenho que ele usa no jogo (seu, de um NPC ou de um monstro), com os bytes como estão. É uma cópia.
 *   O número que vai é o do NPC, não o do desenho: a volta (NpcPacote) vale só para ele.
 * - Personagem não vai: é montado com várias peças. A entrega e os avisos são do StudioSend.js.
 *
 *   reason(salvo)             // `salvo` = o NPC como está no servidor ({ id, npc }) ou null; '' = pode enviar
 *   send(salvo, { toast })
 */
import DB from 'DB/DBManager.js';
import StudioSend from 'UI/Components/ItemEditor/StudioSend.js';
import NpcLive from './NpcLive.js';
import { sourceOf } from './NpcDesenho.js';

export function reason(s) {
	if (!s) return 'Salve o NPC antes de enviar.';
	return StudioSend.blocked() || (s.npc.look ? 'Este NPC tem a aparência de um personagem, montada com várias peças: não há um desenho só para enviar.'
		: StudioSend.artReason(s.npc.sprite ? DB.getBodyPath(s.npc.sprite, 0) : '', 'Este NPC'));
}
async function build({ id, npc }) {
	const path = DB.getBodyPath(npc.sprite, 0), entries = await StudioSend.artOf(path, 'Este NPC');
	return StudioSend.pack({
		v: 1, origem: 'ragnarok-offline', chave: `jogo:npc:${id}`, tipo: 'npc', alvo: id, rascunho: false, nome: npc.name.trim() || `NPC ${id}`, dados: {},
		desenho: { peca: 'npc', proprio: !!NpcLive.get(npc.sprite), original: StudioSend.uni(path.split('/').pop()), de: sourceOf(npc) === 'mob' ? 'monstro' : 'npc' },
		arquivos: { corpo: { spr: entries[0].name, act: entries[1].name } }, faltou: [], gerado: new Date().toISOString(),
	}, entries);
}
export async function send(s, { toast } = {}) {
	const why = reason(s);
	if (why) { toast?.(why, 'warn'); return; }
	await StudioSend.send({ key: `npc:${s.id}`, name: s.npc.name.trim() || `NPC ${s.id}`, peca: 'npc', toast, build: () => build(s), kept: 'O NPC do jogo não mudou.' });
}
