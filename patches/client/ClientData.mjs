// Dados do jogador que moravam só no localStorage e agora ficam no banco (#279, #280): travas e lixo
// (ItemMarks), painel Organizar (InventarioPlus) e páginas da Kafra (StoragePages).
// Servidor: @cdata (third-party/midgard/.../client_data.hpp). Guia: ro-source/CONFIG-CLIENT-PROJECT.md.
//
// O dono do dado continua usando o localStorage como cópia local e chama touch() quando muda. Ao entrar no mapa:
//  - 1ª vez deste navegador com este personagem/conta: junta os dois lados (o do servidor ganha). É a migração.
//  - depois: vale o servidor, mais o que mudou aqui e ainda não tinha subido (jogo fechado logo após a mudança,
//    servidor fora). Para saber o que falta subir, guarda o último estado igual ao do servidor (BASE).
// Servidor antigo, sem @cdata: desiste em silêncio e tudo segue só local, como antes.
//
//   bind('marks', { owner: () => id, read: () => ({ chave: 'valor' }), apply: dados => {} })
//   read() devolve texto -> texto, só com letras, números e ._-:/%~!*(),#@ (use pack()).

const BASE = 'RoConfigBase_';   // + <espaço>_<dono>. Prefixo RoConfig: não entra nas cópias de configuração
const MAX_LINE = 200;           // o chat corta em 254 bytes; pela ponte por pacote (#776) cabe muito mais
/** Tamanho da linha de agora: pela ponte por pacote o pedido leva ~32 KB (#775); pelo chat, 200. */
const lineMax = () => { const l = globalThis.__ponte?.limit?.('cdata') ?? 0; return l > 4000 ? l - 64 : MAX_LINE; };
const FIRST_WAIT = 2500, RETRY = 5000, TRIES = 3;
const spaces = new Map();
let ask = null, timer = 0, running = false;

/** Texto qualquer -> caracteres que o servidor aceita. */
export const pack = text => encodeURIComponent(String(text)).replace(/'/g, '%27');
export function unpack(text) { try { return decodeURIComponent(text); } catch { return text; } }

/** Junta o que está no servidor com o que está aqui. */
export function reconcile({ base, now, server }) {
	if (!base) return { ...now, ...server };
	const out = { ...server };
	for (const key of new Set([...Object.keys(base), ...Object.keys(now)])) {
		if (base[key] === now[key]) continue;
		if (now[key] === undefined) delete out[key]; else out[key] = now[key];
	}
	return out;
}
/** Pedidos para o servidor ficar igual: [{ line, set: {..} | del: [..] }]. */
export function diffLines(space, server, now, max = MAX_LINE) {
	const out = [];
	let line = '', set = {};
	const close = () => { if (line) out.push({ line: `set ${space}${line}`, set }); line = ''; set = {}; };
	for (const key of Object.keys(now)) {
		if (now[key] === server[key]) continue;
		const part = ` ${key} ${now[key]}`;
		if (line.length + part.length > max) close();
		line += part;
		set[key] = now[key];
	}
	close();
	let del = [];
	const closeDel = () => { if (del.length) out.push({ line: `del ${space} ${del.join(' ')}`, del }); del = []; };
	for (const key of Object.keys(server)) {
		if (now[key] !== undefined) continue;
		if (del.join(' ').length + key.length + 1 > max) closeDel();
		del.push(key);
	}
	closeDel();
	return out;
}

const baseKey = s => `${BASE}${s.name}_${s.id}`;
function readBase(s) {
	try { const v = JSON.parse(localStorage.getItem(baseKey(s)) || 'null'); return v && typeof v === 'object' ? v : null; } catch { return null; }
}
function saveBase(s) { try { localStorage.setItem(baseKey(s), JSON.stringify(s.server)); } catch { /* cheio */ } }
const here = s => s.id && s.owner() === s.id;
const same = (a, b) => { const x = Object.keys(a), y = Object.keys(b); return x.length === y.length && x.every(k => a[k] === b[k]); };
const sleep = ms => new Promise(done => setTimeout(done, ms));

async function request(line) {
	const text = String(await ask('cdata', line, 8000));
	if (text.startsWith('ok|')) return JSON.parse(text.slice(3));
	throw Object.assign(Error(text.replace(/^err\|/, '')), { refused: true });
}
async function load(s) {
	const id = s.id, data = await request(`get ${s.name}`);
	if (s.id !== id || !here(s)) return;   // trocou de personagem no meio
	const now = s.read(), merged = reconcile({ base: readBase(s), now, server: data });
	if (!same(merged, now)) s.apply(merged);
	s.server = data;
	s.state = 'ok';
}
async function push(s) {
	const id = s.id;
	for (const { line, set, del } of diffLines(s.name, s.server, s.read(), lineMax())) {
		if (s.id !== id || !here(s)) return;
		try { await request(line); } catch (error) {
			if (!error.refused) throw error;   // sem resposta: tenta de novo depois
			console.warn('[ClientData]', s.name, error.message, line);
			continue;                          // recusado: não adianta insistir agora
		}
		if (set) Object.assign(s.server, set);
		for (const key of del || []) delete s.server[key];
		saveBase(s);
		await sleep(60);
	}
	if (s.id === id) saveBase(s);
}
async function run() {
	if (running || !ask) return;
	running = true;
	let again = false;
	for (const s of spaces.values()) {
		if (s.state === 'off' || !here(s)) continue;
		try {
			if (s.state !== 'ok') await load(s);
			if (s.state === 'ok') await push(s);
			s.tries = 0;
		} catch {
			again = true;
			if (++s.tries >= TRIES) {
				again = false;
				s.tries = 0;
				// Sem resposta para ler: servidor sem @cdata. Desiste de todos (cada pedido sairia como "comando desconhecido").
				if (s.state !== 'ok') for (const other of spaces.values()) if (other.state !== 'ok') other.state = 'off';
			}
			break;
		}
	}
	running = false;
	if (again) wake(RETRY);
}
function wake(ms) { clearTimeout(timer); timer = setTimeout(run, ms); }

export function bind(name, { owner, read, apply }) {
	spaces.set(name, { name, owner, read, apply, id: 0, server: null, state: 'idle', tries: 0 });
}
/** O dado mudou aqui. */
export function touch(name) {
	const s = spaces.get(name);
	if (s?.state === 'ok' && here(s)) wake(400);
}
/** Já se sabe o que o servidor tem (ou que ele não tem isso)? */
export function ready(name) {
	const s = spaces.get(name);
	return !s || (here(s) && (s.state === 'ok' || s.state === 'off'));
}
export function setTransport(fn) { ask = fn; }
/** A cada mapa pronto (MapEngine). Pedido durante o teleporte se perde: espera um pouco. */
export function enterMap() {
	for (const s of spaces.values()) {
		const id = s.owner();
		if (!id || s.id === id) continue;
		Object.assign(s, { id, server: null, state: 'loading', tries: 0 });
	}
	wake(FIRST_WAIT);
}
/** Voltou para o login/seleção: o próximo mapa lê de novo (outro PC pode ter mudado). */
export function leave() { for (const s of spaces.values()) { s.id = 0; s.state = 'idle'; } }

export default { bind, touch, ready, setTransport, enterMap, leave, pack, unpack };
