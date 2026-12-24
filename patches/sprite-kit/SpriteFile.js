/**
 * UI/Components/SpriteKit/SpriteFile.js — ler, conferir e recolorir .spr e .act do Ragnarok (#941). Sem dependências do jogo.
 *
 * Serve para qualquer desenho (chapéu, capa, monstro): nada aqui sabe de item. O client tem os próprios leitores (Loaders/), mas eles
 * confiam no arquivo; aqui o arquivo vem de fora, então todo tamanho é conferido antes de ler.
 *
 *   import SpriteFile from 'UI/Components/SpriteKit/SpriteFile.js';
 *   SpriteFile.spr(bytes)                     // { version, frames: [{ w, h, rgba }], palAt } ou lança Error com o motivo em português
 *   SpriteFile.act(bytes)                     // { version, actions: [[{ layers: [{ index, type }], anchor }]] } ou lança Error
 *   SpriteFile.inspect(spr, act, { actions }) // { errors: [], warns: [], info: '' }; `actions` = nomes dos grupos de 8 direções; `max` = bytes por arquivo
 *   SpriteFile.recolor(spr, { h, s, l })      // bytes novos: h -180..180 (matiz), s e l -100..100; só a paleta e os quadros em cor real
 *   SpriteFile.palette(spr)                   // 1024 bytes (256 × RGBA) ou null
 *   SpriteFile.isNeutral(color)               // nenhuma mudança de cor
 *   SpriteFile.sounds(act)                    // sons que o .act cita: ['poring_move.wav', ...], como estão no arquivo ("atk", o quadro do golpe, não entra)
 *   SpriteFile.renameSounds(act, { de: para }) // bytes novos com os sons trocados de nome (#1217); até 39 letras, só ASCII. O nome antigo fica anotado
 *   SpriteFile.poses(act)                     // sons por pose (#1224): { poses: [{ delay, dirs: [{ count, events: [[quadro, nome], ...] }] }], original, names }
 *   SpriteFile.setPoses(act, mudancas, names) // bytes novos. mudancas = { pose: [[quadro, nome], ...] | null }; null = os sons com que o desenho veio
 *   SpriteFile.freeFrame(f, quantos, usados)  // quadro livre mais perto de f, ou -1        SpriteFile.soundName(nome, names) // para mostrar
 *   SpriteFile.MONSTER                        // as 5 ações de monstro
 *   SpriteFile.HUMAN                          // as 13 ações de personagem (chapéu, capa, corpo)
 */
export const MAX_BYTES = 100 * 1024 * 1024;   // por arquivo; o launcher recusa acima disto (MAX_SPRITE no itemfiles.py, #1070)
export const HUMAN = ['Parado', 'Andando', 'Sentado', 'Pegando item', 'Em guarda', 'Ataque 1', 'Apanhando', 'Congelado', 'Caído', 'Congelado 2',
	'Ataque 2', 'Ataque 3', 'Conjurando'];
export const MONSTER = ['Parado', 'Andando', 'Atacando', 'Apanhando', 'Morrendo'];

// Sons por pose (#1224). Cada quadro do .act guarda UM evento: um som ou o "atk", que marca onde o golpe acerta e nunca sai do lugar.
// O nome anda byte a byte (latin1), como o client lê: há som com nome em coreano. Depois do fim do arquivo fica uma anotação nossa, que o jogo não
// lê: MARK + JSON { p: { pose: [[[quadro, nome], ...] por direção] }, n: { arquivo: nome de origem } } = os sons de antes e o nome dos enviados.
const MARK = 'ROSOM1';
const chars = raw => { let t = ''; for (const c of raw) t += String.fromCharCode(c); return t; };
const raws = name => Uint8Array.from(name, c => c.charCodeAt(0) & 255);

const kb = n => (n >= 1048576 ? `${(n / 1048576).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** Leitor que nunca passa do fim do arquivo. */
function reader(bytes, what) {
	const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	let at = 0;
	const need = n => { if (n < 0 || at + n > bytes.length) throw new Error(`${what} cortado: acaba antes do que o cabeçalho diz.`); };
	const num = (n, fn) => () => { need(n); const x = v[fn](at, true); at += n; return x; };
	return { u8: num(1, 'getUint8'), u16: num(2, 'getUint16'), u32: num(4, 'getUint32'), i32: num(4, 'getInt32'), f32: num(4, 'getFloat32'),
		skip: n => { need(n); at += n; }, get at() { return at; }, left: () => bytes.length - at };
}
function head(bytes, magic, what) {
	if (!bytes || bytes.length < 8) throw new Error(`${what} vazio.`);
	if (String.fromCharCode(bytes[0], bytes[1]) !== magic) throw new Error(`Não é um ${what} do Ragnarok (o começo do arquivo não é "${magic}").`);
	return bytes[3] * 10 + bytes[2];   // 2.1 → 21
}
const dot = v => `${Math.floor(v / 10)}.${v % 10}`;

export function spr(bytes) {
	const version = head(bytes, 'SP', '.spr');
	if (![11, 20, 21].includes(version)) throw new Error(`Versão ${dot(version)} do .spr não é aceita (o jogo lê 1.1, 2.0 e 2.1).`);
	const r = reader(bytes, '.spr');
	r.skip(4);
	const indexed = r.u16(), rgba = version > 11 ? r.u16() : 0, frames = [];
	for (let i = 0; i < indexed; i++) {
		const w = r.u16(), h = r.u16();
		r.skip(version >= 21 ? r.u16() : w * h);
		frames.push({ w, h, rgba: false });
	}
	for (let i = 0; i < rgba; i++) {
		const w = r.u16(), h = r.u16();
		frames.push({ w, h, rgba: true, at: r.at });
		r.skip(w * h * 4);
	}
	if (!frames.length) throw new Error('.spr sem nenhum quadro.');
	if (indexed && r.left() < 1024) throw new Error('.spr sem a paleta de 256 cores no fim.');
	return { version, frames, indexed, palAt: r.left() >= 1024 ? bytes.length - 1024 : -1 };
}

export function act(bytes) {
	const version = head(bytes, 'AC', '.act');
	if (version < 20 || version > 25) throw new Error(`Versão ${dot(version)} do .act não é aceita (o jogo lê de 2.0 a 2.5).`);
	const r = reader(bytes, '.act');
	r.skip(4);
	const count = r.u16(), actions = [];
	r.skip(10);
	if (!count) throw new Error('.act sem nenhuma ação.');
	for (let a = 0; a < count; a++) {
		const n = r.u32(), list = [];
		if (n > 100000) throw new Error('.act estragado (quantidade de quadros impossível).');
		for (let f = 0; f < n; f++) {
			r.skip(32);
			const k = r.u32(), layers = [];
			if (k > 10000) throw new Error('.act estragado (quantidade de camadas impossível).');
			for (let i = 0; i < k; i++) {
				r.skip(8);
				const index = r.i32();
				r.skip(4 + 4 + (version >= 24 ? 8 : 4) + 4);   // espelho, cor, escala, ângulo
				layers.push({ index, type: r.i32() });
				if (version >= 25) r.skip(8);
			}
			const sound = r.at;   // onde está o número do som
			r.skip(4);
			let anchor = false;
			if (version >= 23) {
				const p = r.u32();
				if (p > 100) throw new Error('.act estragado (pontos de encaixe demais).');
				r.skip(p * 16);
				anchor = p > 0;
			}
			list.push({ layers, anchor, sound });
		}
		actions.push(list);
	}
	return { version, actions, end: r.at, soundsAt: version >= 21 ? r.at : -1 };   // depois das ações: quantos sons e 40 bytes para cada um
}

const korean = typeof TextDecoder !== 'undefined' ? new TextDecoder('euc-kr') : null;
const shown = name => korean.decode(raws(name)).trim();
/** O .act com os sons à mão: `table` = [{ raw, name }], `note` = a anotação nossa. */
function open(bytes) {
	const a = act(bytes), v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), table = [];
	let at = a.end;
	if (a.soundsAt >= 0 && at + 4 <= bytes.length) {
		const count = v.getUint32(at, true);
		at += 4;
		for (let i = 0; i < count && at + 40 <= bytes.length; i++, at += 40) {
			const raw = bytes.subarray(at, at + 40), z = raw.indexOf(0);
			table.push({ raw, name: chars(z < 0 ? raw : raw.subarray(0, z)) });
		}
	}
	const speeds = at;
	if (a.version >= 22) at = Math.min(bytes.length, at + 4 * a.actions.length);
	let note = {};
	if (chars(bytes.subarray(at, at + MARK.length)) === MARK) { try { note = JSON.parse(new TextDecoder().decode(bytes.subarray(at + MARK.length))); } catch { /* anotação estragada: como se não houvesse */ } }
	return { ...a, v, table, speeds, tail: at, original: note.p || {}, names: note.n || {} };
}
const eventsOf = (o, frames) => frames.map((f, i) => [i, o.table[o.v.getInt32(f.sound, true)]?.name]).filter(e => e[1]);
/** Monta o arquivo outra vez. `next` = eventos de cada ação; tabela só com os sons usados. */
function rebuild(bytes, o, next, original, names) {
	const table = [], index = new Map(), raw = new Map(o.table.map(t => [t.name, t.raw]));
	const idOf = name => { if (!index.has(name)) { index.set(name, table.length); table.push(name); } return index.get(name); };
	const body = bytes.slice(0, o.end), bv = new DataView(body.buffer);
	o.actions.forEach((frames, a) => { const m = new Map(next[a]); frames.forEach((f, i) => bv.setInt32(f.sound, m.has(i) ? idOf(m.get(i)) : -1, true)); });
	if (o.version < 21) { body[2] = 1; body[3] = 2; }   // a 2.0 não tem a lista de sons: vira 2.1, que é a 2.0 mais a lista
	const cited = new Set([...table, ...Object.values(original).flat(2).map(e => e[1])]), kept = Object.fromEntries(Object.entries(names).filter(([n]) => cited.has(n)));
	const note = { ...(Object.keys(original).length ? { p: original } : {}), ...(Object.keys(kept).length ? { n: kept } : {}) };
	const end = Object.keys(note).length ? new TextEncoder().encode(MARK + JSON.stringify(note)) : new Uint8Array(0), speeds = bytes.subarray(o.speeds, o.tail);
	const list = body.length + 4, after = list + table.length * 40, out = new Uint8Array(after + speeds.length + end.length);
	out.set(body);
	new DataView(out.buffer).setUint32(body.length, table.length, true);
	table.forEach((name, i) => {
		if (!raw.has(name) && name.length > 39) throw new Error(`Nome de som comprido demais: ${shown(name)}`);
		out.set(raw.get(name) || raws(name), list + i * 40);
	});
	out.set(speeds, after);
	out.set(end, after + speeds.length);
	return out;
}
/** Sons citados, também os que só estão na anotação (`all`), com o nome como se lê. */
export function sounds(bytes, { all = false } = {}) {
	const o = open(bytes), names = [...o.table.map(t => t.name), ...(all ? Object.values(o.original).flat(2).map(e => e[1]) : [])];
	return [...new Set(names.map(shown).filter(n => /\.wav$/i.test(n)))];
}
export function renameSounds(bytes, names) {
	const o = open(bytes), kept = { ...o.names };
	const to = name => {
		const now = names[shown(name)];
		if (!now) return name;
		if (!/^[\x21-\x7e]{1,39}$/.test(now)) throw new Error(`Nome de som inválido: ${now}`);
		kept[now] = o.names[name] || shown(name);
		return now;
	};
	const swap = list => list.map(([f, n]) => [f, to(n)]);
	return rebuild(bytes, o, o.actions.map(f => swap(eventsOf(o, f))), Object.fromEntries(Object.entries(o.original).map(([p, dirs]) => [p, dirs.map(swap)])), kept);
}
export const soundName = (name, names = {}) => names[name] || shown(name);
export function poses(bytes) {
	const o = open(bytes), list = [];
	for (let p = 0; p < MONSTER.length && p * 8 < o.actions.length; p++) {
		const speed = o.version >= 22 && o.speeds + p * 32 + 4 <= o.tail ? o.v.getFloat32(o.speeds + p * 32, true) * 24 : 96;
		list.push({ delay: speed, dirs: o.actions.slice(p * 8, p * 8 + 8).map(f => ({ count: f.length, events: eventsOf(o, f) })) });
	}
	return { poses: list, original: o.original, names: o.names };
}
export function freeFrame(f, count, used) {
	for (let d = 0; d < count; d++) for (const x of [f + d, f - d]) if (x >= 0 && x < count && !used.has(x)) return x;
	return -1;
}
/** A pose mudada fica igual nas 8 direções (direção com outra quantidade de quadros: na mesma altura da animação); as outras não mudam em nada. */
export function setPoses(bytes, changes, names = {}) {
	const o = open(bytes), base = o.actions.map(f => eventsOf(o, f)), next = [...base], original = { ...o.original };
	for (const [key, list] of Object.entries(changes)) {
		const p = Number(key), from = p * 8, to = Math.min(from + 8, o.actions.length);
		if (from >= to) continue;
		if (!list) {
			if (original[p]) for (let a = from; a < to; a++) next[a] = original[p][a - from] || [];
			delete original[p];
			continue;
		}
		original[p] ||= base.slice(from, to);
		const front = o.actions[from].length;
		for (let a = from; a < to; a++) {
			const count = o.actions[a].length, out = base[a].filter(e => e[1] === 'atk'), used = new Set(out.map(e => e[0]));
			for (const [f, name] of list) {
				const x = freeFrame(count === front ? f : Math.round(f * (count - 1) / Math.max(1, front - 1)), count, used);
				if (x >= 0) { used.add(x); out.push([x, name]); }
			}
			next[a] = out.sort((x, y) => x[0] - y[0]);
		}
	}
	return rebuild(bytes, o, next, original, { ...o.names, ...names });
}

/** Confere o par. Erro = o jogo não desenha; aviso = desenha, mas algo falta. */
export function inspect(sprBytes, actBytes, { actions = HUMAN, anchors = true, max = MAX_BYTES } = {}) {
	const errors = [], warns = [];
	let s = null, a = null;
	for (const [what, bytes, read] of [['.spr', sprBytes, () => (s = spr(sprBytes))], ['.act', actBytes, () => (a = act(actBytes))]]) {
		if (bytes && bytes.length > max) { errors.push(`O ${what} tem ${kb(bytes.length)}; o máximo é ${kb(max)}.`); continue; }
		try { read(); } catch (error) { errors.push(error.message); }
	}
	if (!s || !a) return { errors, warns, info: '' };
	const visible = l => l.index >= 0 && (l.type === 1 ? s.indexed + l.index : l.index) < s.frames.length;
	let lost = 0, drawn = 0, loose = 0;
	const groups = Array.from({ length: Math.ceil(a.actions.length / 8) }, () => false);
	a.actions.forEach((list, i) => {
		for (const f of list) {
			const on = f.layers.some(visible);
			if (on) { drawn++; groups[i >> 3] = true; if (!f.anchor) loose++; }
			lost += f.layers.filter(l => l.index >= 0 && !visible(l)).length;
		}
	});
	if (!drawn) errors.push('O .act não usa nenhum quadro do .spr: os dois não são do mesmo desenho.');
	if (lost) warns.push(`${lost} camada(s) do .act apontam para quadros que o .spr não tem: esses pedaços não aparecem.`);
	if (a.actions.length < 8) warns.push(`Só ${a.actions.length} ação(ões): o mesmo desenho vale para todas as poses e direções${a.actions.length === 1 ? ' (parece um sprite de chão)' : ''}.`);
	else {
		const miss = actions.filter((_, i) => i >= groups.length);
		const blank = actions.filter((_, i) => i < groups.length && !groups[i]);
		if (miss.length) warns.push(`Faltam ${miss.length} ações: ${miss.join(', ')}. Nelas o jogo repete outra pose.`);
		if (blank.length) warns.push(`Sem desenho em: ${blank.join(', ')}.`);
	}
	if (anchors && drawn && loose === drawn) warns.push('O .act não tem ponto de encaixe na cabeça: o desenho pode ficar fora do lugar.');
	const mw = Math.max(...s.frames.map(f => f.w)), mh = Math.max(...s.frames.map(f => f.h));
	if (mw > 1024 || mh > 1024) warns.push(`Quadro muito grande (${mw} × ${mh} px): pode pesar no jogo.`);
	const info = `.spr ${dot(s.version)} · ${s.frames.length} quadros até ${mw} × ${mh} px · ${kb(sprBytes.length)} — .act ${dot(a.version)} · ${a.actions.length} ações · ${kb(actBytes.length)}`;
	return { errors, warns, info };
}

// ---------------------------------------------------------------- cor
export const isNeutral = c => !c || (!c.h && !c.s && !c.l);
/** Função (r, g, b) → [r, g, b] da variação. */
export function shader({ h = 0, s = 0, l = 0 } = {}) {
	const dh = (((h / 360) % 1) + 1) % 1, ks = 1 + s / 100, kl = l / 100;
	return (r, g, b) => {
		r /= 255; g /= 255; b /= 255;
		const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
		let L = (mx + mn) / 2, S = 0, H = 0;
		if (d > 0) {
			S = d / (1 - Math.abs(2 * L - 1));
			H = (mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4) / 6;
		}
		H = (H + dh) % 1;
		S = Math.min(1, S * ks);
		L = kl > 0 ? L + (1 - L) * kl : L * (1 + kl);
		const c = (1 - Math.abs(2 * L - 1)) * S, x = c * (1 - Math.abs(((H * 6) % 2) - 1)), m = L - c / 2;
		const [R, G, B] = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][Math.min(5, Math.floor(H * 6))];
		const out = [R, G, B].map(v => Math.max(0, Math.min(255, Math.round((v + m) * 255))));
		if (out[0] === 255 && out[1] === 0 && out[2] === 255) out[0] = 254;   // o magenta puro é o transparente do jogo
		return out;
	};
}
const magenta = (r, g, b) => r === 255 && g === 0 && b === 255;
/** Variação de cor: um .spr novo com a paleta (e os quadros em cor real) mudados; os desenhos ficam iguais. */
export function recolor(bytes, color) {
	if (isNeutral(color)) return bytes;
	const s = spr(bytes), out = bytes.slice(), fn = shader(color);
	if (s.palAt >= 0) {
		for (let i = 1; i < 256; i++) {   // a cor 0 é o fundo transparente
			const p = s.palAt + i * 4;
			if (!magenta(out[p], out[p + 1], out[p + 2])) out.set(fn(out[p], out[p + 1], out[p + 2]), p);
		}
	}
	const seen = new Map();
	for (const f of s.frames) {
		if (!f.rgba) continue;
		for (let p = f.at, end = f.at + f.w * f.h * 4; p < end; p += 4) {   // no arquivo: A, B, G, R
			if (!out[p]) continue;
			const key = (out[p + 3] << 16) | (out[p + 2] << 8) | out[p + 1];
			let c = seen.get(key);
			if (!c) seen.set(key, (c = fn(out[p + 3], out[p + 2], out[p + 1])));
			out[p + 3] = c[0]; out[p + 2] = c[1]; out[p + 1] = c[2];
		}
	}
	return out;
}
export function palette(bytes) {
	try {
		const { palAt } = spr(bytes);
		return palAt < 0 ? null : bytes.slice(palAt);
	} catch {
		return null;
	}
}

export default { MAX_BYTES, HUMAN, MONSTER, spr, act, sounds, renameSounds, poses, setPoses, freeFrame, soundName, inspect, recolor, shader, isNeutral, palette, size: kb };
