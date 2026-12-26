/**
 * MobStudio — "Enviar para o Studio" no Editor de monstros (#1357). Contrato: ro-source/docs/editor-itens/PONTE-STUDIO-TIPOS.md → "Monstro".
 *
 * - Vai o desenho que está valendo para o monstro (o do jogo, o de outro que ele usa ou o arquivo próprio, já com a cor), com os bytes como estão.
 *   O que ainda não foi salvo na ficha não vai. Sons: só os nomes, dentro do .act.
 * - Nada muda no jogo. A volta, para o mesmo monstro, é do PonteMonstro.js. A entrega e os avisos são do StudioSend.js.
 *
 *   MobStudio.reason(id)             // '' = pode enviar; senão o motivo, para o `title` do botão
 *   MobStudio.send(id, { toast })
 *   await MobStudio.build(id)        // Blob do pacote
 */
import DB from 'DB/DBManager.js';
import { nameOf } from 'UI/Components/ItemEditor/MobPicker.js';
import StudioSend from 'UI/Components/ItemEditor/StudioSend.js';
import MobExtra from './MobExtra.js';
import MobLive from './MobLive.js';

const DRAFT = 3, WHO = 'Este monstro';
const pathOf = id => DB.getBodyPath(Number(id), 0) || '';   // o desenho que está valendo

export function reason(id) {
	return !id ? 'Escolha um monstro na lista.' : StudioSend.blocked() || StudioSend.artReason(pathOf(id), WHO);
}
export async function build(id) {
	const path = pathOf(id), entries = await StudioSend.artOf(path, WHO), file = path.split('/').pop();
	let f;
	try { f = await MobLive.request(`get ${id}`); } catch (error) { throw new Error(`Não consegui ler a ficha do monstro: ${error.message || error}`); }
	return StudioSend.pack({
		v: 1, origem: 'ragnarok-offline', chave: `jogo:monstro:${id}`, tipo: 'monstro', alvo: Number(id), rascunho: f.nv === DRAFT,
		nome: String(nameOf(id)).slice(0, 100), dados: { tamanho: MobExtra.parse(f.ex).z },
		desenho: { peca: 'monstro', proprio: /^ro_m\d+_/.test(file), original: StudioSend.uni(file) },
		arquivos: { corpo: { spr: entries[0].name, act: entries[1].name } }, faltou: [], gerado: new Date().toISOString(),
	}, entries);
}
export async function send(id, { toast } = {}) {
	const why = reason(id);
	if (why) { toast?.(why, 'warn'); return; }
	await StudioSend.send({ key: `monstro:${id}`, name: nameOf(id), peca: 'monstro', toast, build: () => build(id), kept: 'O monstro do jogo não mudou.' });
}
export default { reason, build, send };
