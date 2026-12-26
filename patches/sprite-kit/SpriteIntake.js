/**
 * UI/Components/SpriteKit/SpriteIntake.js — receber arquivos de sprite do PC (#941): soltos, .zip ou pasta de pacote. Sem nada do jogo.
 *
 * Nada é lido inteiro antes da hora: cada arquivo vira { path, size, read() }, e uma pasta com milhares de desenhos só lê os escolhidos.
 *
 *   import Intake from 'UI/Components/SpriteKit/SpriteIntake.js';
 *   const files = await Intake.fromDrop(event.dataTransfer);    // no próprio `drop` (o navegador esvazia o dataTransfer depois)
 *   const files = await Intake.choose({ folder: true });        // escolher no PC (arquivos ou pasta); null = desistiu
 *   const list = Intake.pairs(files);                           // pares .spr + .act pelo nome, de qualquer coisa (monstro): [{ name, spr, act }]
 *   const list = Intake.sounds(files, nomes);                   // Map(nome citado no .act → arquivo .wav), pelo fim do caminho
 *   const list = Intake.group(files);                           // [{ name, kind: 'h' | 'r', files: Map(chave → arquivo), icon, art, ground, loose }]
 *
 * Reconhece macho (남) e fêmea (여) no nome ou na pasta, mesmo com o coreano embaralhado (latin-1, cp437, cp850), como sai de .rar e .zip
 * antigos. Chaves: chapéu 'm.spr', 'm.act', 'f.spr', 'f.act' ('x.*' = sem sexo no nome); capa 'm/<classe>.spr', 'base.spr', 'base_doram.spr'.
 */
const MAX_FILES = 60000;
const OEM = {   // letras de caixa que o Windows mostra no lugar do coreano: a tabela dos bytes 128 a 255
	437: 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■\u00a0',
	850: 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜø£Ø×ƒáíóúñÑªº¿®¬½¼¡«»░▒▓│┤ÁÂÀ©╣║╗╝¢¥┐└┴┬├─┼ãÃ╚╔╩╦╠═╬¤ðÐÊËÈıÍÎÏ┘┌█▄¦Ì▀ÓßÔÒõÕµþÞÚÛÙýÝ¯´\u00ad±‗¾¶§÷¸°¨·¹³²■\u00a0',
};
const korean = typeof TextDecoder !== 'undefined' ? new TextDecoder('euc-kr', { fatal: true }) : null;
const hangul = s => /[\uac00-\ud7a3]/.test(s);
function decode(bytes) {
	try { return korean ? korean.decode(Uint8Array.from(bytes)) : ''; } catch { return ''; }
}
/** Nome com o coreano desembaralhado; o que não é coreano volta como veio. */
export function fixName(text) {
	const s = String(text || '').normalize('NFC');
	const chars = [...s];
	if (hangul(s) || chars.every(c => c.codePointAt(0) < 128)) return s;
	if (chars.every(c => c.codePointAt(0) < 256)) {
		const t = decode(chars.map(c => c.codePointAt(0)));
		if (hangul(t)) return t;
	}
	for (const table of Object.values(OEM)) {
		const bytes = chars.map(c => (c.codePointAt(0) < 128 ? c.codePointAt(0) : 128 + table.indexOf(c)));
		if (bytes.some(b => b === 127)) continue;   // letra fora da tabela
		const t = decode(bytes);
		if (hangul(t)) return t;
	}
	return s;
}

// ---------------------------------------------------------------- de onde vêm os arquivos
const fileEntry = (file, path) => ({ path: path || file.webkitRelativePath || file.name, size: file.size, read: async () => new Uint8Array(await file.arrayBuffer()), blob: file });
const USED = /\.(spr|act|bmp|png|zip|wav)$/i;   // .wav: sons que o .act de um monstro cita (#1217); quem não usa ignora

async function walk(entry, out) {
	if (out.length >= MAX_FILES) return;
	if (entry.isFile) {
		if (USED.test(entry.name)) out.push(fileEntry(await new Promise((ok, no) => entry.file(ok, no)), entry.fullPath.replace(/^\//, '')));
		return;
	}
	const reader = entry.createReader();
	for (;;) {
		const part = await new Promise((ok, no) => reader.readEntries(ok, no));   // vem de 100 em 100
		if (!part.length) return;
		for (const e of part) await walk(e, out);
	}
}
const reject = names => { const bad = names.find(n => /\.(rar|7z|grf|gpf)$/i.test(n)); if (bad) throw new Error(`Não abro ${bad.split('.').pop().toLowerCase()}: extraia numa pasta (ou .zip) e envie a pasta.`); };
export async function fromDrop(dt) {
	const items = [...(dt?.items || [])].filter(i => i.kind === 'file').map(i => i.webkitGetAsEntry?.() || i.getAsFile());   // antes de qualquer await
	const loose = items.length ? [] : [...(dt?.files || [])];
	reject([...items, ...loose].map(e => e?.name || ''));
	const out = loose.filter(f => USED.test(f.name)).map(f => fileEntry(f));
	for (const e of items) {
		if (!e) continue;
		if (e.createReader || e.isFile) await walk(e, out);
		else if (USED.test(e.name)) out.push(fileEntry(e));
	}
	return expand(out);
}
export function choose({ folder = false } = {}) {
	return new Promise((resolve, no) => {
		const input = document.createElement('input');
		input.type = 'file';
		input.multiple = true;
		if (folder) input.webkitdirectory = true;
		else input.accept = '.spr,.act,.zip,.bmp,.png,.wav';
		input.addEventListener('change', () => fromInput(input.files).then(resolve, no), { once: true });
		input.addEventListener('cancel', () => resolve(null), { once: true });
		input.click();
	});
}
export async function fromInput(list) {
	const files = [...(list || [])];
	reject(files.map(f => f.name));
	return expand(files.filter(f => USED.test(f.name)).slice(0, MAX_FILES).map(f => fileEntry(f)));
}
async function expand(files) {
	const out = [];
	for (const f of files) {
		if (!/\.zip$/i.test(f.path)) { out.push(f); continue; }
		for (const e of await unzip(f.blob, f.path)) out.push(e);
	}
	return out;
}

/** .zip lido pelo índice do fim; cada arquivo só é aberto no read(). `also`: outros nomes que interessam (ex.: /\.json$/i). */
export async function unzip(blob, label = 'O .zip', also = null) {
	const bad = why => new Error(`${label}: ${why}`);
	const part = async (a, b) => new DataView(await blob.slice(a, b).arrayBuffer());
	const tail = await part(Math.max(0, blob.size - 65557), blob.size);
	let e = tail.byteLength - 22;
	while (e >= 0 && tail.getUint32(e, true) !== 0x06054b50) e--;
	if (e < 0) throw bad('não é um .zip ou está cortado.');
	const total = tail.getUint16(e + 10, true), size = tail.getUint32(e + 12, true), start = tail.getUint32(e + 16, true);
	if (start === 0xffffffff || start + size > blob.size) throw bad('formato não aceito (zip64) ou arquivo cortado. Extraia numa pasta.');
	const dir = await part(start, start + size), out = [];
	for (let i = 0, at = 0; i < total && out.length < MAX_FILES; i++) {
		if (at + 46 > dir.byteLength || dir.getUint32(at, true) !== 0x02014b50) throw bad('índice estragado.');
		const flags = dir.getUint16(at + 8, true), method = dir.getUint16(at + 10, true), packed = dir.getUint32(at + 20, true), full = dir.getUint32(at + 24, true);
		const n = dir.getUint16(at + 28, true), local = dir.getUint32(at + 42, true);
		const raw = new Uint8Array(dir.buffer, dir.byteOffset + at + 46, n);
		at += 46 + n + dir.getUint16(at + 30, true) + dir.getUint16(at + 32, true);
		const name = flags & 0x800 ? new TextDecoder().decode(raw) : fixName(String.fromCharCode(...raw));
		if ((!USED.test(name) && !also?.test(name)) || /\.zip$/i.test(name)) continue;
		if (flags & 1) throw bad('tem senha. Extraia numa pasta.');
		if (method !== 0 && method !== 8) throw bad('compressão não aceita. Extraia numa pasta.');
		out.push({
			path: name, size: full,
			read: async () => {
				if (full > 100 * 1024 * 1024) throw bad(`${name} é grande demais.`);
				const h = await part(local, local + 30), from = local + 30 + h.getUint16(26, true) + h.getUint16(28, true);
				const body = blob.slice(from, from + packed);
				if (method === 0) return new Uint8Array(await body.arrayBuffer());
				const data = new Uint8Array(await new Response(body.stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
				if (data.length !== full) throw bad(`${name} está estragado.`);
				return data;
			},
		});
	}
	return out;
}

// ---------------------------------------------------------------- o que é cada arquivo
const SEX = [[/^(남|male|macho|masculino)$/i, 'm'], [/^(여|female|femea|fêmea|feminino)$/i, 'f']];
const sexOf = s => SEX.find(([re]) => re.test(s))?.[1] || '';
/** { role: 'h' chapéu | 'r' capa | 'a' arma | 'e' escudo (um par por classe, #1044) | 'ground' | 'icon' | 'art' | 'img' | '', name, key } de um caminho. */
export function classify(path) {
	const segs = String(path).split(/[\\/]/).filter(Boolean).map(fixName);
	const file = segs.pop() || '', at = file.lastIndexOf('.');
	const stem = file.slice(0, at), ext = file.slice(at + 1).toLowerCase(), up = segs[segs.length - 1] || '';
	const inDir = re => segs.some(s => re.test(s));
	if (ext === 'bmp' || ext === 'png') {
		if (inDir(/^(paleta|folha)$/i) || /^ilustracao$/i.test(stem)) return { role: '' };
		if (/^icone$/i.test(stem)) return { role: 'icon', name: '', ext };
		if (/^arte$/i.test(stem)) return { role: 'art', name: '', ext };
		if (/^collection$/i.test(up)) return { role: 'art', name: stem, ext };
		if (/^(item|items)$/i.test(up)) return { role: 'icon', name: stem, ext };
		if (inDir(/^(cardbmp|illust|cards?)$/i)) return { role: '' };
		return { role: 'img', name: stem, ext };
	}
	if (ext !== 'spr' && ext !== 'act') return { role: '' };
	if (/^(chao|chão)$/i.test(stem)) return { role: 'ground', name: '', ext };
	let m = /^(남|여)_(.+)$/.exec(stem);
	if (m) return { role: 'h', name: m[2], key: `${sexOf(m[1])}.${ext}` };
	if (/^(아이템|item|items)$/i.test(up)) return { role: 'ground', name: stem, ext };
	// arma: 인간족/<classe>/<classe>_<sexo>_<nome>; escudo: 방패/<classe>/<classe>_<sexo>_<nome>. O rastro do golpe e o brilho ficam de fora
	if ((m = /^(.+?)_(남|여)_(.+)$/.exec(stem))) return /^(검광|발광)$|_(검광|발광)$/.test(m[3]) ? { role: '' }
		: { role: inDir(/^(방패|shield)$/i) || /_방패$/.test(m[3]) ? 'e' : 'a', name: m[3], key: `${sexOf(m[2])}/${m[1]}.${ext}` };
	const robe = segs.findIndex(s => /^(로브|robe)$/i.test(s)), owner = robe >= 0 ? segs[robe + 1] || '' : '';
	if ((m = /^(.+)_(남|여)$/.exec(stem))) return { role: 'r', name: owner, key: `${sexOf(m[2])}/${m[1]}.${ext}` };
	if (owner && (stem.toLowerCase() === owner.toLowerCase() || stem.toLowerCase() === `${owner.toLowerCase()}_doram`)) {
		return { role: 'r', name: owner, key: `${/_doram$/i.test(stem) && !/_doram$/i.test(owner) ? 'base_doram' : 'base'}.${ext}` };
	}
	return { role: 'h', name: stem, key: `${[...segs].reverse().map(sexOf).find(Boolean) || 'x'}.${ext}` };
}
/** Junta os arquivos em desenhos, com o ícone, a arte e o sprite no chão do mesmo nome (ou os únicos do pacote). */
export function group(files) {
	const by = new Map(), icon = new Map(), art = new Map(), ground = new Map(), loose = [];
	for (const f of files) {
		const c = classify(f.path), low = (c.name || '').toLowerCase();
		if ('hrae'.includes(c.role || '-')) {
			const id = `${c.role}:${low}`;
			if (!by.has(id)) by.set(id, { name: c.name, kind: c.role, files: new Map(), icon: null, art: null, ground: null, loose });
			if (!by.get(id).files.has(c.key)) by.get(id).files.set(c.key, f);
		} else if (c.role === 'icon' || c.role === 'art') {
			const to = c.role === 'icon' ? icon : art;
			if (!to.has(low) || c.ext === 'bmp') to.set(low, f);   // o .png do pacote é cópia do .bmp
		} else if (c.role === 'ground') {
			if (!ground.has(low)) ground.set(low, {});
			ground.get(low)[c.ext] = f;
		} else if (c.role === 'img') loose.push(f);
	}
	const list = [...by.values()].filter(d => [...d.files.keys()].some(k => k.endsWith('.spr')) || [...d.files.keys()].some(k => k.endsWith('.act')));
	const alone = list.length === 1;
	const pick = (map, name) => map.get(name.toLowerCase()) || (alone && map.size === 1 ? [...map.values()][0] : null);
	for (const d of list) {
		d.icon = pick(icon, d.name);
		d.art = pick(art, d.name);
		const g = pick(ground, d.name);
		d.ground = g?.spr && g?.act ? g : null;
		// os seis arquivos soltos, sem pasta: o par sem 남_/여_ no nome é o sprite no chão
		if (d.kind === 'h' && ['m.spr', 'm.act', 'f.spr', 'f.act', 'x.spr', 'x.act'].every(k => d.files.has(k))) {
			d.ground ||= { spr: d.files.get('x.spr'), act: d.files.get('x.act') };
			d.files.delete('x.spr');
			d.files.delete('x.act');
		}
		if (!alone) d.loose = loose.filter(f => classify(f.path).name.toLowerCase() === d.name.toLowerCase());
	}
	return list.sort((a, b) => a.name.localeCompare(b.name));
}

/** Pares .spr + .act pelo nome, sem olhar o que são (monstro, NPC): [{ name, spr, act }], com `spr` ou `act` null se falta o par. */
export function pairs(files) {
	const out = new Map();
	for (const f of files) {
		const path = fixName(f.path), ext = path.slice(-4).toLowerCase(), key = path.slice(0, -4).toLowerCase();
		if (ext !== '.spr' && ext !== '.act') continue;
		if (!out.has(key)) out.set(key, { name: path.slice(0, -4).split(/[\\/]/).pop(), spr: null, act: null });
		out.get(key)[ext.slice(1)] ||= f;
	}
	const list = [...out.values()], loose = list.filter(p => !p.spr || !p.act);
	if (list.length === 2 && loose.length === 2 && loose.some(p => p.spr) && loose.some(p => p.act))   // só dois arquivos, com nomes diferentes
		return [{ name: loose.find(p => p.spr).name, spr: loose.find(p => p.spr).spr, act: loose.find(p => p.act).act }];
	return list.sort((a, b) => (!a.spr || !a.act) - (!b.spr || !b.act) || a.name.localeCompare(b.name));
}

/** Os .wav enviados que o .act cita. "effect/x.wav" pede a pasta também, se houver mais de um x.wav. */
export function sounds(files, names) {
	const waves = files.filter(f => /\.wav$/i.test(f.path)).map(f => [`/${fixName(f.path).replace(/\\/g, '/').toLowerCase()}`, f]).sort((a, b) => a[0].length - b[0].length), out = new Map();   // o caminho mais curto primeiro: x.wav não pega effect/x.wav
	for (const name of names) {
		const want = `/${name.replace(/\\/g, '/').toLowerCase()}`, base = want.slice(want.lastIndexOf('/'));
		const hit = waves.find(([p]) => p.endsWith(want)) || waves.find(([p]) => p.endsWith(base));
		if (hit) out.set(name, hit[1]);
	}
	return out;
}

export default { sounds, pairs, fromDrop, fromInput, choose, unzip, classify, group, fixName };
