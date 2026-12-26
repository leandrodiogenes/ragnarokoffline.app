/**
 * UI/Components/ItemEditor/StudioSend.js — "Enviar para o Studio" (#1300, #1302): o que é igual para item, monstro e NPC. Monta-se o pacote na
 * janela de cada um (StudioPack: item; MobEditor/MobStudio: monstro); aqui ficam a entrega ao launcher, os avisos e o botão "Abrir no Studio".
 * Contratos: ro-source/docs/editor-itens/PONTE-STUDIO.md (cabeça) e PONTE-STUDIO-TIPOS.md (os outros). Launcher: launcher/envio.py.
 *
 *   StudioSend.LABEL                       // o nome do comando, igual em toda janela
 *   StudioSend.blocked()                   // '' ou por que este personagem ou este PC não envia nada
 *   StudioSend.uni(nome)                   // nome de arquivo como o client o guarda (coreano em latin-1) → legível
 *   StudioSend.pack(manifesto, entries)    // Blob do .zip com o jogo.json na raiz; entries = [{ name, data }]
 *   StudioSend.artReason(caminho, quem)    // '' ou por que este .spr + .act solto (monstro, NPC) não vai; `quem`: 'Este monstro'
 *   await StudioSend.artOf(caminho, quem)  // [{ name, data }] do .spr e do .act; sem arquivo, joga Error e o `artReason` passa a dizer o motivo
 *   StudioSend.send({ key, name, peca, build, kept, wait, toast })
 *     key: quem é ('item:2208'), para o clique duplo não mandar dois; peca: `desenho.peca` do contrato
 *     build(): Promise do Blob (joga Error com o motivo); kept: a frase do que não mudou no jogo; wait: o que se faz enquanto monta, se demora; toast(texto, 'ok' | 'warn' | 'bad'): o da janela
 *
 * Nada muda no jogo: é uma cópia que sai, com o que está salvo. O resultado aparece pelo NotifyCenter e, com `toast`, no alto da janela.
 */
import NotifyCenter from 'UI/Components/NotifyCenter/NotifyCenter.js';
import ItemEditLive from './ItemEditLive.js';
import ItemImage from './ItemImage.js';
import { zip } from './ItemPack.js';
import { launcherUrl } from './ItemUpload.js';

export const LABEL = 'Enviar para o Studio';
const PLURAL = { cabeca: 'itens', monstro: 'monstros', npc: 'NPCs', capa: 'capas', arma: 'armas', escudo: 'escudos' };
const local = () => /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/.test(globalThis.location.hostname);
export function blocked() {
	if (!ItemEditLive.isGM()) return 'Só GM 99 envia desenhos para o Studio.';
	return local() ? '' : 'Só no PC do launcher.';
}
const euckr = typeof TextDecoder !== 'undefined' ? new TextDecoder('euc-kr') : null;
export const uni = s => (euckr && [...String(s)].every(c => c.charCodeAt(0) < 256) ? euckr.decode(Uint8Array.from(String(s), c => c.charCodeAt(0))) : String(s));
export const pack = (manifesto, entries) => zip([{ name: 'jogo.json', data: new TextEncoder().encode(JSON.stringify(manifesto, null, 2)) }, ...entries]);

const BODY = '\xb8\xf6\xc5\xeb';   // 몸통: a pasta dos corpos de personagem
const missing = new Set();   // caminhos sem arquivo neste PC, achados num envio
export function artReason(path, who) {
	return !path ? `${who} não tem desenho para enviar.` : /\.gr2$/i.test(path) ? `${who} é um modelo 3D: o Studio só abre desenho.`
		: path.includes(BODY) ? `${who} usa a aparência de um personagem, montada com várias peças: não há um desenho só para enviar.`
			: missing.has(path) ? `${who} não tem arquivo de desenho neste PC.` : '';
}
export async function artOf(path, who) {
	const why = artReason(path, who);
	if (why) throw new Error(why);
	const [spr, act] = await Promise.all(['spr', 'act'].map(ext => ItemImage.fetchBytes(`${path}.${ext}`)));
	if (!spr || !act) { missing.add(path); throw new Error(artReason(path, who)); }
	return [{ name: 'desenho/1.spr', data: spr }, { name: 'desenho/2.act', data: act }];
}

async function call(path, body) {
	let r;
	try {
		r = await fetch(launcherUrl(path, 'ponte'), { cache: 'no-store', ...(body === undefined ? {} : { method: 'POST', body, headers: { 'content-type': 'text/plain' } }) });
	} catch {
		throw new Error('O launcher não respondeu (porta 3340). Ele precisa estar aberto neste PC para enviar ao Studio.');
	}
	const data = await r.json().catch(() => ({}));
	if (!r.ok) throw new Error(r.status === 404 ? 'O launcher aberto é de uma versão que ainda não envia ao Studio: atualize o launcher.' : data.erro || `O launcher recusou (${r.status}).`);
	return data;
}
function arrived(name, kept, done) {
	const extra = done.avisos?.length ? ` ${done.avisos.join(' ')}` : '';
	const open = () => call(`envios/${done.envio}/abrir`, '').catch(error => NotifyCenter.aviso({ icon: '⚠', title: 'Não abri o Studio', text: error.message, secs: 15 }));
	NotifyCenter.aviso({
		icon: '⇪', cls: 'rank', secs: 25, title: `${name} chegou ao Studio`, text: `Uma cópia do desenho foi para lá. ${kept}${extra}`,
		...(done.abrir ? { button: 'Abrir no Studio', action: open } : {}),
	});
}

const busy = new Set();
export async function send({ key, name, peca, build, kept, wait = 'Montando o pacote com o desenho.', toast }) {
	if (busy.has(key)) return;
	busy.add(key);
	toast?.(`Enviando ${name} para o Studio…`, 'ok');
	if (!toast) NotifyCenter.aviso({ icon: '⇪', title: `Enviando ${name} para o Studio…`, text: wait, secs: 6 });
	try {
		// launcher de antes do #1302 só confere cabeça: sem isto a pessoa veria um erro de contrato
		if (peca !== 'cabeca' && !(await call('envios/estado')).pecas?.includes(peca)) throw new Error(`O launcher aberto ainda não envia ${PLURAL[peca]} para o Studio: atualize o launcher.`);
		const done = await call('envios', await build());
		toast?.(`${name} chegou ao Studio.`, 'ok');
		arrived(name, kept, done);
	} catch (error) {
		const text = String(error.message || error);
		toast?.(text, 'bad');
		NotifyCenter.aviso({ icon: '⚠', title: `${name} não foi para o Studio`, text, secs: 20 });
	} finally {
		busy.delete(key);
	}
}

export default { LABEL, blocked, uni, pack, artReason, artOf, send };
