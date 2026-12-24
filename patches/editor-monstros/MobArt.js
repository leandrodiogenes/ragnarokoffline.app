/**
 * MobArt — o desenho do monstro aberto no Editor de monstros e o que se muda nele: cor (aba Aparência) e sons (aba Sons, #1224). Sem interface.
 *
 * Enquanto não é salvo, o desenho mudado mora na aba do monstro (`ctx.art()`), e o rascunho marca `s=novo` (MobExtra.PENDING):
 *   { key, name, spr, act0, act, color, sounds: [[nome, bytes], ...], notes, from }
 *   act0 = o .act como chegou; act = com os sons mudados; from = o `s` de antes, quando partiu do desenho que já valia (undefined = arquivo enviado).
 *
 *   pathOf(ctx)              caminho sem extensão do desenho que vale (sem contar o ainda não salvo)      label(ctx)   em palavras
 *   why(caminho)             '' ou por que este desenho não tem sons: '3d' ou 'nada' (sem arquivo)
 *   current(ctx)             Promise de { key, name, spr, act0, act, sounds } do desenho que está na tela, ou null
 *   edit(ctx, src, campos)   muda cor, act ou sounds; se nada mais difere do desenho de onde partiu, a troca some sozinha
 *   countSounds(ctx, tell)   poses com som mudado, para o número da aba; chama `tell` quando precisou ler o arquivo
 *   kept(ctx)                Promise das poses com som mudado, para sobreviver a uma troca de desenho      restore(ctx, id, kept)
 */
import DB from 'DB/DBManager.js';
import MobLook from 'DB/Monsters/MobLook.js';
import SpriteFile from 'UI/Components/SpriteKit/SpriteFile.js';
import ItemImage from 'UI/Components/ItemEditor/ItemImage.js';
import { nameOf } from 'UI/Components/ItemEditor/MobPicker.js';
import MobExtra, { PENDING } from './MobExtra.js';

const DIR = 'data/sprite/\xb8\xf3\xbd\xba\xc5\xcd/';
export const NEUTRAL = { h: 0, s: 0, l: 0 };
const now = ctx => MobExtra.parse(ctx.extra());
const base = ctx => ctx.ficha()?.nb || 1002;
export const pending = ctx => (now(ctx).s === PENDING ? ctx.art() : null);
/** Nome do arquivo do desenho do rascunho; '' = o que o client já mostra para este ID (desenho de personagem, por exemplo). */
export function fileOf(ctx, s = now(ctx).s) {
	const id = ctx.sel();
	if (s === PENDING) s = ctx.art()?.from || '';
	if (/^\d+$/.test(s)) return MobLook.fileOf(Number(s));
	if (s) return s;
	return MobLook.isMade(id) ? MobLook.nativeFile(base(ctx)) : MobLook.get(id) ? MobLook.nativeFile(id) : '';
}
export function pathOf(ctx) {
	const file = fileOf(ctx);
	return file ? DIR + file.toLowerCase() : DB.getBodyPath(ctx.sel(), 0) || '';
}
export const why = path => (!path ? 'nada' : /\.gr2$/i.test(path) ? '3d' : '');
export function label(ctx) {
	const { s } = now(ctx);
	if (s === PENDING) {
		const a = ctx.art();
		if (!a) return 'Arquivo novo';
		const more = [!SpriteFile.isNeutral(a.color) && 'outra cor', a.act !== a.act0 && 'outros sons'].filter(Boolean).join(' e ');
		return `${a.name}${more && `, com ${more}`} (ainda não salvo)`;
	}
	if (/^\d+$/.test(s)) return `O de ${nameOf(Number(s))} #${s}`;
	if (s) return `Arquivo próprio (${s})`;
	return MobLook.isMade(ctx.sel()) ? `O do modelo: ${nameOf(base(ctx))}` : 'O do jogo';
}

// Os nomes de arquivo próprios são por conteúdo e os do jogo não mudam: guardar os últimos lidos é seguro
const files = new Map();
function read(path, ext) {
	const key = `${path}.${ext}`, had = files.get(key);
	if (had) { files.delete(key); files.set(key, had); return had; }
	const job = ItemImage.fetchBytes(key).then(bytes => { if (!bytes) files.delete(key); return bytes; });
	files.set(key, job);
	if (files.size > 12) files.delete(files.keys().next().value);
	return job;
}
export async function current(ctx) {
	const art = pending(ctx);
	if (art) return art;
	const path = pathOf(ctx), name = label(ctx);
	if (!path || /\.gr2$/i.test(path)) return null;
	const [spr, act] = await Promise.all([read(path, 'spr'), read(path, 'act')]);
	return spr && act ? { key: path, name, spr, act0: act, act, sounds: [] } : null;
}
export function edit(ctx, src, fields) {
	const x = now(ctx), art = { ...(pending(ctx) || { key: src.key, name: src.name, spr: src.spr, act0: src.act0, act: src.act0, color: { ...NEUTRAL }, sounds: [], notes: [], from: x.s }), ...fields };
	const back = art.from !== undefined && SpriteFile.isNeutral(art.color) && art.act === art.act0;
	ctx.setArt(back ? null : art);
	ctx.writeExtra(MobExtra.text({ ...x, s: back ? art.from : PENDING }));
}

// ---------------------------------------------------------------- sons
const counts = new WeakMap();   // bytes do .act → poses mudadas (a anotação do SpriteFile)
function countOf(act) {
	if (!counts.has(act)) { let n = 0; try { n = Object.keys(SpriteFile.poses(act).original).length; } catch { /* arquivo que não se lê: sem sons */ } counts.set(act, n); }
	return counts.get(act);
}
const seen = new Map();   // caminho → poses mudadas
export function countSounds(ctx, tell) {
	const art = pending(ctx);
	if (art) return countOf(art.act);
	const path = ctx.sel() && ctx.ficha() ? pathOf(ctx) : '';
	if (!/\/ro_m\d+_[0-9a-f]+$/.test(path)) return 0;   // só um arquivo próprio pode ter som mudado
	if (!seen.has(path)) { seen.set(path, 0); read(path, 'act').then(act => { if (!act) { seen.delete(path); return; } seen.set(path, countOf(act)); if (seen.get(path)) tell(); }); }
	return seen.get(path);
}
export const plain = events => events.filter(e => e[1] !== 'atk').map(([f, n]) => ({ f, n }));
/** Sons de `list`, de uma animação de `from` quadros, postos numa de `count`, na mesma altura e fora do quadro do golpe. */
export function fit(list, from, count, hit) {
	const used = new Set([hit]), out = [];
	for (const x of list) {
		const f = SpriteFile.freeFrame(Math.round(x.f * (count - 1) / Math.max(1, from - 1)), count, used);
		if (f >= 0) { used.add(f); out.push({ f, n: x.n }); }
	}
	return out.sort((a, b) => a.f - b.f);
}
export const hitOf = pose => pose.dirs[0].events.find(e => e[1] === 'atk')?.[0] ?? -1;
export async function kept(ctx) {
	const art = pending(ctx), path = art ? '' : pathOf(ctx);
	if (!art && !/\/ro_m\d+_[0-9a-f]+$/.test(path)) return null;
	const act = art ? art.act : await read(path, 'act');
	if (!act || !countOf(act)) return null;
	const { poses, original, names } = SpriteFile.poses(act);
	return { names, sounds: art?.sounds || [], poses: Object.keys(original).map(p => [Number(p), poses[p].dirs[0].count, plain(poses[p].dirs[0].events)]) };
}
export async function restore(ctx, id, old) {
	const src = await current(ctx);
	if (!src || ctx.sel() !== id) return false;
	const { poses } = SpriteFile.poses(src.act), change = {};
	for (const [p, count, list] of old.poses) if (poses[p]) change[p] = fit(list, count, poses[p].dirs[0].count, hitOf(poses[p])).map(x => [x.f, x.n]);
	edit(ctx, src, { act: SpriteFile.setPoses(src.act, change, old.names), sounds: [...(src.sounds || []), ...old.sounds] });
	return true;
}
export default { NEUTRAL, pending, fileOf, pathOf, why, label, current, edit, countSounds, plain, fit, hitOf, kept, restore };
