/**
 * NpcPose — gestos dos NPCs do editor (#1213), para todo jogador: o NPC toca uma animação, mostra um balão e volta ao normal dele.
 *   NpcPose.event(texto)          // "@@event npcpose <gid> <animação> <ms> <balão>", do npcvida.hpp
 *   NpcPose.setTransport(fn); NpcPose.mapReady();   // a cada mapa pronto pergunta quem tem animação normal própria (`@npcedui vida`)
 *   animação -3 = sem som nenhum (ms 1), com som (0) ou calado em parte (2: pergunta quais). O EntitySound pergunta `__npcMudo(gid, som)` (#1239, #1255)
 *   ms: 0 = toca uma vez, > 0 = repete até lá, -1 = passa a ser a normal; animação -1 = volta ao normal, -2 = só o balão
 * A animação é o grupo do .act (ação × 8 + direção), o mesmo número para NPC, monstro e personagem. Andar tem prioridade: o normal volta na chegada.
 */
import EntityManager from 'Renderer/EntityManager.js';

const TICK = 250, ONCE_MAX = 8000;
const bases = new Map(), playing = new Map();   // gid -> animação normal;  gid -> { until, rest }
const mute = new Map();   // gid -> true (nenhum som) | Set dos sons calados
globalThis.__npcMudo = (gid, file) => { const m = mute.get(gid); return m === true || !!m?.has(file); };
let ask = null, timer = 0, turn = 0;
const walking = e => e.action === e.ACTION.WALK && e.walk?.total > 0;
const normal = (gid, rest) => ({ action: bases.get(gid) ?? rest ?? 0, frame: 0, repeat: true, play: true });

function tick() {
	const now = Date.now();
	for (const [gid, p] of playing) {
		if (now < p.until) continue;
		playing.delete(gid);
		const e = EntityManager.get(gid);
		if (e && !walking(e)) e.setAction(normal(gid, p.rest));
	}
	for (const [gid, pose] of bases) {   // acabou de aparecer na tela, ou parou de andar
		const e = playing.has(gid) ? null : EntityManager.get(gid);
		if (e && e.action === e.ACTION.IDLE && pose !== e.ACTION.IDLE) e.setAction(normal(gid));
	}
	if (!bases.size && !playing.size) { clearInterval(timer); timer = 0; }
}
const run = () => { if (!timer && (bases.size || playing.size)) timer = setInterval(tick, TICK); };

function play(gid, pose, ms) {
	const e = EntityManager.get(gid);
	if (!e || walking(e)) return;
	const rest = playing.get(gid)?.rest ?? e.action;
	e.setAction({ action: pose, frame: 0, repeat: ms > 0, play: true, next: ms > 0 ? false : normal(gid, rest) });
	playing.set(gid, { until: Date.now() + (ms || ONCE_MAX), rest });
}
export function event(text) {
	const [a, b, c, words] = String(text).trim().split(' '), gid = Number(a), pose = Number(b), ms = Number(c);
	if (!(gid > 0) || !Number.isInteger(pose) || !Number.isInteger(ms)) return;
	if (words) try { EntityManager.get(gid)?.dialog?.set(decodeURIComponent(words)); } catch { /* texto cortado */ }
	if (pose === -3) { if (ms === 2) learnMute(); else if (ms) mute.set(gid, true); else mute.delete(gid); return; }
	if (ms === -1) { if (pose > 0) bases.set(gid, pose); else bases.delete(gid); }
	else if (pose === -1) { const p = playing.get(gid); if (p) p.until = 0; }
	else if (pose >= 0) play(gid, pose, ms);
	run();
}
export function setTransport(fn) { ask = fn; }
const names = s => new Set(String(s).split(',').map(x => { try { return decodeURIComponent(x); } catch { return ''; } }));
const setMute = (gid, quiet) => { if (quiet) mute.set(gid, quiet === 1 ? true : names(quiet)); else mute.delete(gid); };
async function learnMute() {
	const mine = turn;
	try {
		const text = String(await ask('npcedui', 'vida', 10000));
		if (mine === turn && text.startsWith('ok|')) for (const [gid, , quiet] of JSON.parse(text.slice(3)).v) setMute(gid, quiet);
	} catch (error) { console.warn('[npcedit] sons:', error?.message || error); }
}
export async function mapReady() {
	const mine = ++turn;
	bases.clear();
	playing.clear();
	mute.clear();
	if (!ask) return;
	try {
		const text = String(await ask('npcedui', 'vida', 10000));
		if (mine !== turn || !text.startsWith('ok|')) return;   // servidor de antes: sem gestos
		for (const [gid, pose, quiet] of JSON.parse(text.slice(3)).v) { if (pose) bases.set(gid, pose); setMute(gid, quiet); }
		run();
	} catch (error) { console.warn('[npcedit] gestos:', error?.message || error); }
}
export default { event, setTransport, mapReady };
