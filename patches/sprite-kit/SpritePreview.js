/**
 * UI/Components/SpriteKit/SpritePreview.js — ver no jogo um desenho que ainda não foi gravado (#941).
 *
 * O personagem do client pede os arquivos pelo caminho. Aqui o desenho ganha um caminho de mentira (`ro_previa_<n>`) e um View que só este
 * client conhece; o `Client.localFile` (gancho no Core/Client.js, posto pelo editor_itens.py) responde por ele com os bytes da memória.
 * Nada vai ao servidor nem ao disco. Vale no visualizador e no "Provar no personagem".
 *
 *   import SpritePreview from 'UI/Components/SpriteKit/SpritePreview.js';
 *   const p = SpritePreview.mount({ kind: 'h', read: async key => bytes | null });   // 'h' chapéu, 'r' capa, 'a' arma, 'e' escudo; chaves do SpriteIntake
 *   p.view            // View para pôr no personagem
 *   await p.repaint() // os bytes do `read` mudaram (cor): troca os .spr que estão na tela, sem piscar o personagem
 *   p.release()       // acabou: tira o View e solta as texturas
 *   SpritePreview.still(bytes)   // canvas do primeiro quadro de um .spr (ex.: sprite no chão), ou null
 */
import Client from 'Core/Client.js';
import Memory from 'Core/MemoryManager.js';
import Renderer from 'Renderer/Renderer.js';
import SPR from 'Loaders/Sprite.js';
import ACT from 'Loaders/Action.js';
import HatTable from 'DB/Items/HatTable.js';
import RobeTable from 'DB/Items/RobeTable.js';
import OwnGear from 'DB/Items/OwnGear.js';
import ItemVisual from 'UI/Components/ItemVisual/ItemVisual.js';

export const FIRST = 65001;   // acima de qualquer View de verdade (os próprios vão até 9999)
const live = new Map();       // n -> { kind, read, view }
let seq = 0;

const latin = typeof TextDecoder !== 'undefined' ? new TextDecoder('euc-kr') : null;
const uni = s => (latin && [...s].every(c => c.charCodeAt(0) < 256) ? latin.decode(Uint8Array.from(s, c => c.charCodeAt(0))) : s);
/** Chave do SpriteIntake a partir do caminho que o personagem pediu. */
export function keyOf(filename) {
	const segs = uni(filename).split('/'), file = segs.pop(), at = file.lastIndexOf('.'), ext = file.slice(at).toLowerCase(), stem = file.slice(0, at);
	const sex = segs[segs.length - 1] === '남' ? 'm' : segs[segs.length - 1] === '여' ? 'f' : '';
	const gear = /^(.+?)_([남여])_ro_previa_\d+$/.exec(stem);   // arma e escudo (#1044)
	if (gear) return `${gear[2] === '남' ? 'm' : 'f'}/${gear[1]}${ext}`;
	if (/^[남여]_ro_previa_/.test(stem)) return `${sex}${ext}`;
	if (/^ro_previa_\d+(_doram)?$/.test(stem)) return `base${stem.endsWith('_doram') ? '_doram' : ''}${ext}`;
	return `${sex}/${stem.replace(/_[남여]$/, '')}${ext}`;
}
function parse(filename, bytes, args) {
	const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
	if (!/\.spr$/i.test(filename)) return new ACT(buffer).compile();
	const spr = new SPR(buffer);
	if (args?.to_rgba) spr.switchToRGBA();
	return spr.compile();
}
/** Client.localFile: responde pelos caminhos de prévia; false = arquivo de verdade, segue para o servidor. */
Client.localFile = (filename, args, done) => {
	const n = /ro_previa_(\d+)/.exec(filename)?.[1];
	if (!n) return false;
	const p = live.get(Number(n)), input = { filename, args };
	(async () => {
		const bytes = p && (await p.read(keyOf(filename)));
		if (!bytes) { done(null, 'fora da prévia', input); return; }
		done(parse(filename, bytes, args), null, input);
	})().catch(error => done(null, String(error?.message || error), input));
	return true;
};

export function mount({ kind, read }) {
	const n = ++seq, view = FIRST + n - 1, name = `ro_previa_${n}`, isGear = kind === 'a' || kind === 'e', table = kind === 'r' ? RobeTable : HatTable;
	live.set(n, { kind, read, view });
	// fora das listas (não enumerável): a galeria de desenhos percorre a tabela
	if (isGear) OwnGear.setView(view, kind, name);
	else Object.defineProperty(table, view, { value: kind === 'r' ? name : `_${name}`, enumerable: false, configurable: true, writable: true });
	if (!isGear) ItemVisual.setOwn(kind, view, true);
	const files = () => Memory.search(new RegExp(`${name}(?!\\d)`));
	let running = null, again = false;
	const swap = async () => {
		for (const filename of files().filter(f => /\.spr$/i.test(f))) {
			const bytes = await read(keyOf(filename));
			if (!live.has(n)) return;
			if (!bytes || !Memory.exist(filename)) continue;
			const args = { to_rgba: true }, data = parse(filename, bytes, args);
			Memory.remove(Renderer.getContext(), filename);
			Client.putFile(filename, data);
		}
	};
	return {
		view, name, kind,
		async repaint() {
			if (running) { again = true; return running; }   // o cursor anda mais rápido que a troca: só a última cor importa
			running = (async () => { do { again = false; await swap(); } while (again); })().finally(() => { running = null; });
			return running;
		},
		release() {
			if (!live.delete(n)) return;
			if (isGear) OwnGear.dropView(view);
			else {
				delete table[view];
				ItemVisual.setOwn(kind, view, false);
			}
			for (const f of files()) Memory.remove(Renderer.getContext(), f);
		},
	};
}

/** Primeiro quadro de um .spr, parado. */
export function still(bytes) {
	try {
		const f = new SPR(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
		return f.frames?.length ? f.getCanvasFromFrame(0) : null;
	} catch {
		return null;
	}
}

export default { mount, still, keyOf, FIRST };
