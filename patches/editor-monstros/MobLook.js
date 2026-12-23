/**
 * DB/Monsters/MobLook.js — nome, desenho e tamanho trocados no Editor de monstros (#1048, #1049, DEC-43). Sem interface: quem fala com o
 * servidor é o MobLive.js.
 *
 * O servidor manda [[id, nome, desenho, tamanho %, base, estado, efeitos, onde conta], ...]. Desenho = ID de outro monstro ou arquivo próprio (`ro_m<id>_<hash>`,
 * em data/sprite/몬스터/). Aqui isso entra na MonsterTable e na MonsterNameTable, as mesmas que o jogo inteiro lê; o original volta quando a
 * troca sai. Monstro criado (31.000 a 31.999) sem desenho próprio usa o da base.
 *
 *   MobLook.set(lista) → ids que mudaram      MobLook.get(id) → { n, s, z, b, st } ou null      MobLook.isMade(id)
 *   MobLook.size(id, tamanhoDoJogo)           multiplicador do corpo (EntityView)
 *   MobLook.art(id)                           de quem é o desenho: sombra, tamanho e aura vêm dele
 *   MobLook.effects(id, gid)                  efeitos trocados (da fase ou do monstro); null = os do jogo (MonsterSizeEffect)
 *   MobLook.setPhase(gid, fx, tamanho)        fase por HP (#1051): vale enquanto o servidor repete o aviso
 *   MobLook.counts('b') → ids dos criados e ativos que contam ali (a Álbum, b Bestiário, c Caçadas, o Bossnia; #1139)
 *   MobLook.fileOf(id)                        nome do arquivo do desenho que está valendo
 */
import MonsterTable from 'DB/Monsters/MonsterTable.js';
import MonsterNameTable from 'DB/Monsters/MonsterNameTable.js';
import AttackEffect from 'DB/Monsters/AttackEffectTable.js';

const looks = new Map();    // id → { n, s, z, b, st, e }
const phases = new Map();   // gid → { fx: [ids] | null, size, at }
const PHASE_MS = 10000;     // o servidor repete a cada 3 s; sem aviso, o monstro morreu longe daqui
const natives = new Map();  // id → { t, n } como o jogo trazia
export const isMade = id => id >= 31000 && id <= 31999;
export const counts = where => [...looks].filter(([, l]) => l.st === 1 && l.c.includes(where)).map(([id]) => id);
export const get = id => looks.get(Number(id)) || null;
const native = id => (natives.has(id) ? natives.get(id).t : MonsterTable[id]);
export const nativeName = id => (natives.has(id) ? natives.get(id).n : MonsterNameTable[id]);
export const nativeFile = id => native(Number(id)) || '';
export function art(id) {
	const l = looks.get(id);
	return !l ? id : /^\d+$/.test(l.s) ? Number(l.s) : l.b || id;
}
const phaseOf = gid => { const p = phases.get(gid); return p && Date.now() - p.at < PHASE_MS ? p : null; };
export function size(id, game, gid) {
	const z = phaseOf(gid)?.size || looks.get(id)?.z;
	return z ? game * z / 100 : game;
}
const fxList = text => (text === '-' ? [] : String(text).split('.').map(Number));
export const effects = (id, gid) => phaseOf(gid)?.fx || (looks.get(id)?.e ? fxList(looks.get(id).e) : null);
/** Devolve o que mudou: { fx, size } (verdadeiro ou falso). */
export function setPhase(gid, fx, size) {
	const was = phaseOf(gid), now = { fx: fx === '-' ? null : fxList(fx), size: Number(size) || 0, at: Date.now() };
	phases.set(gid, now);
	return { fx: String(was?.fx || '') !== String(now.fx || ''), size: (was?.size || 0) !== now.size };
}
export const clearPhase = gid => phases.delete(gid);
export const fileOf = id => MonsterTable[id] || '';

function put(id, l) {
	if (!natives.has(id)) natives.set(id, { t: MonsterTable[id], n: MonsterNameTable[id] });
	const was = natives.get(id), from = l && art(id), file = !l ? was.t : l.s && !/^\d+$/.test(l.s) ? l.s : from === id ? was.t : art(from) !== from && isMade(from) ? MonsterTable[from] : native(from);
	const name = l?.n || was.n;
	for (const [table, value] of [[MonsterTable, file], [MonsterNameTable, name]]) if (value === undefined) delete table[id]; else table[id] = value;
	if (isMade(id)) for (const t of [AttackEffect.PROJECTILE, AttackEffect.SPAWN]) if (l && from in t) t[id] = t[from]; else delete t[id];
}
const same = (a, b) => !!a && !!b && a.n === b.n && a.s === b.s && a.z === b.z && a.b === b.b && a.st === b.st && a.e === b.e && a.c === b.c;
export function set(list) {
	const next = new Map(list.map(([id, n, s, z, b, st, e, c]) => { let name = String(n || ''); try { name = decodeURIComponent(name); } catch { /* fica como veio */ } return [Number(id), { n: name, s: String(s || ''), z: Number(z) || 0, b: Number(b) || 0, st: Number(st) || 0, e: String(e || ''), c: String(c || '') }]; }));
	const changed = [...new Set([...looks.keys(), ...next.keys()])].filter(id => !same(looks.get(id), next.get(id)));
	looks.clear();
	for (const [id, l] of next) looks.set(id, l);
	for (const id of changed) put(id, looks.get(id));
	return changed;
}
/** As tabelas foram relidas (login): põe tudo por cima de novo. */
export function reapply() { for (const [id, l] of looks) put(id, l); }

const MobLook = { counts, effects, setPhase, clearPhase, set, get, isMade, size, art, fileOf, nativeFile, nativeName, reapply };
export default MobLook;
