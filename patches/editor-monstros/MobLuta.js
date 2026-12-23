/**
 * MobLuta — o texto `lu` do Editor de monstros (#1050, #1051): habilidades, fases por HP e tipo, e a leitura delas em português.
 * Formato no mobluta.hpp. Só contas de texto, sem tela nem servidor.
 *
 *   parse(texto) → { k: null (as do jogo) | [linhas], f: [fases], t: -1 | 0 | 1 | 2 }       text(objeto) → texto
 *   rows('...;...') / rowsText(linhas)      só a lista de habilidades (o `lu0` da ficha)
 *   group(linhas) → a mesma habilidade em vários momentos vira uma, com `st: [momentos]`     ungroup(grupos) → linhas
 *   say(grupo, { skill, mob, talk }) → "Com 80% de HP ou menos, usa Earthquake em si mesmo · 100% das vezes · a cada 30 s"
 */
import { span } from './MobExtra.js';

const pack = text => encodeURIComponent(text).replace(/[!'()*~]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
const unpack = text => { try { return decodeURIComponent(text); } catch { return text; } };
const talkIn = t => (!t || t[0] === '@' ? t : unpack(t)), talkOut = t => (!t || t[0] === '@' ? t : pack(t));

export const SUMMON = [196, 209, 0];   // NPC_SUMMONSLAVE, NPC_SUMMONMONSTER; o NPC_DEATHSUMMON entra pelo nome (setSummons)
let summonIds = new Set([196, 209]);
export function setSummons(ids) { summonIds = new Set(ids); }
export const summons = id => summonIds.has(id);

/** Momentos (MobSkillState): número, nome, explicação. */
export const MOMENTS = [[4, 'Batendo', 'Com o alvo no alcance dele'], [6, 'Perseguindo', 'Correndo atrás de quem ele já ataca'], [5, 'Atacando primeiro', 'Quando ele mesmo começou a briga'], [7, 'Indo atacar', 'Indo até alguém que ainda não o atacou'],
	[0, 'Parado', 'Sem inimigo, parado'], [1, 'Andando', 'Sem inimigo, passeando'], [2, 'Pegando item', 'Indo pegar um item do chão'], [3, 'Morrendo', 'No momento em que morre'], [8, 'Com alvo', 'Batendo ou perseguindo, tanto faz'], [-1, 'Sempre', 'Qualquer momento, menos morrendo']];
/** Alvos (e_mob_skill_target). Os "em volta" só valem para habilidade de chão. */
export const TARGETS = [[0, 'no alvo'], [1, 'num inimigo qualquer'], [2, 'em si mesmo'], [3, 'num monstro aliado'], [4, 'em quem o chamou'], ...[1, 2, 3, 4].map(n => [4 + n, `perto do alvo, até ${n} ${n > 1 ? 'células' : 'célula'}`]),
	...[1, 2, 3, 4].map(n => [8 + n, `perto dele, até ${n} ${n > 1 ? 'células' : 'célula'}`])];
/** Condições (e_mob_skill_condition): número, nome na lista, frase (`n` = valor), unidade do valor ('' = sem valor) e valor inicial. */
export const CONDS = [
	[0, 'Sem condição', () => '', ''], [1, 'HP dele até N%', n => `Com ${n}% de HP ou menos`, '% de HP', 50], [2, 'HP dele entre dois valores', (n, v) => `Entre ${n}% e ${v}% de HP`, '% até', 20],
	[22, 'Ao nascer', () => 'Ao nascer', ''], [12, 'Capangas até N', n => (n ? `Com ${n} ${n > 1 ? 'capangas' : 'capanga'} ou menos` : 'Sem nenhum capanga'), 'capangas', 0], [11, 'Menos de N capangas', n => `Com menos de ${n} capangas`, 'capangas', 1],
	[13, 'Atacado de perto', () => 'Quando apanha de perto', ''], [14, 'Atacado de longe', () => 'Quando apanha de longe', ''], [18, 'Não consegue revidar', () => 'Quando apanha sem conseguir revidar', ''],
	[25, 'Golpe tira mais que N', n => `Quando um golpe tira mais de ${n.toLocaleString('pt-BR')}`, 'de dano', 50000], [10, 'N ou mais atacando', n => `Com ${n} ou mais jogadores no alvo dele`, 'jogadores', 2], [9, 'Mais de N atacando', n => `Com mais de ${n} jogadores no alvo dele`, 'jogadores', 1],
	[17, 'Alguém conjura nele', () => 'Quando alguém começa a conjurar nele', ''], [16, 'Usam habilidade nele', (n, v, x) => (n ? `Quando usam ${x.skill(n)} nele` : 'Quando usam uma habilidade nele'), 'habilidade (0 = qualquer)', 0], [24, 'Atingido por habilidade de chão', () => 'Quando é atingido por habilidade de chão', ''],
	[15, 'Depois de usar outra', (n, v, x) => `Depois de usar ${x.skill(n)}`, 'habilidade', 0], [23, 'Mais de N monstros perto', n => `Com mais de ${n} monstros por perto`, 'monstros', 3], [3, 'HP de um aliado até N%', n => `Com um aliado a ${n}% de HP ou menos`, '% de HP', 60],
	[4, 'HP de um aliado entre dois valores', (n, v) => `Com um aliado entre ${n}% e ${v}% de HP`, '% até', 20], [19, 'HP de quem o chamou até N%', n => `Com quem o chamou a ${n}% de HP ou menos`, '% de HP', 50], [20, 'Quem o chamou é atacado', () => 'Quando atacam quem o chamou', ''],
	[5, 'Ele está com o efeito N', n => `Quando está com o efeito nº ${n}`, 'nº do efeito', 0], [6, 'Ele perdeu o efeito N', n => `Quando está sem o efeito nº ${n}`, 'nº do efeito', 0], [7, 'Aliado com o efeito N', n => `Quando um aliado está com o efeito nº ${n}`, 'nº do efeito', 0],
	[8, 'Aliado sem o efeito N', n => `Quando um aliado está sem o efeito nº ${n}`, 'nº do efeito', 0], [21, 'Invocado por alquimista', () => 'Se foi invocado por um alquimista', ''], [26, 'Conjuração falsa', () => 'Fingindo conjurar', ''],
];
export const condOf = id => CONDS.find(c => c[0] === id) || CONDS[0];

// ---------------------------------------------------------------- ler e escrever
const readRow = text => { const p = text.split(','); return { st: Number(p[0]), id: Number(p[1]), lv: Number(p[2]), rate: Number(p[3]), cast: Number(p[4]), delay: Number(p[5]), cancel: Number(p[6]), target: Number(p[7]), cond: Number(p[8]), c2: Number(p[9]), v: p[10].split('.').map(Number), emo: Number(p[11]), talk: talkIn(p[12]) }; };
const rowText = r => [r.st, r.id, r.lv, r.rate, r.cast, r.delay, r.cancel, r.target, r.cond, r.c2, r.v.join('.'), r.emo, talkOut(r.talk)].join(',');
export const rows = text => (!text || text === '-' ? [] : text.split(';').map(readRow));
export const rowsText = list => list.map(rowText).join(';') || '-';
const readPhase = text => { const p = text.split(','), [who, many] = p[8].split(':'); return { hp: Number(p[0]), atk: Number(p[1]), def: Number(p[2]), walk: Number(p[3]), aspd: Number(p[4]), fx: p[5] ? p[5].split('.').map(Number) : [], size: Number(p[6]), talk: talkIn(p[7]), who: who ? who.split('.').map(Number) : [], many: Number(many) || 1 }; };
const phaseText = f => [f.hp, f.atk, f.def, f.walk, f.aspd, f.fx.join('.'), f.size, talkOut(f.talk), f.who.length ? `${f.who.join('.')}:${f.many}` : ''].join(',');
export function parse(text) {
	const o = { k: null, f: [], t: -1 };
	for (const part of String(text || '').split('|')) {
		const v = part.slice(2);
		if (part.startsWith('k=')) o.k = rows(v);
		else if (part.startsWith('f=')) o.f = v.split(';').map(readPhase);
		else if (part.startsWith('t=')) o.t = Number(v);
	}
	return o;
}
/** `native` = o `lu0` da ficha: lista igual à do jogo não vai no texto. */
export function text(o, native = null) {
	const plain = list => rowsText(ungroup(group(list)));   // agrupar junta os momentos e muda a ordem interna: não é mudança
	const k = o.k && rowsText(o.k), own = k !== null && (native === null || plain(o.k) !== plain(rows(native))), f = [...o.f].sort((a, b) => b.hp - a.hp);
	return [own && `k=${k}`, f.length && `f=${f.map(phaseText).join(';')}`, o.t >= 0 && `t=${o.t}`].filter(Boolean).join('|');
}
/** Só o que os dois lados mudaram: cada parte (habilidades, fases, tipo) inteira. */
export function rebase(base, mine, theirs) {
	const b = parse(base), m = parse(mine), out = parse(theirs), same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
	for (const part of ['k', 'f', 't']) if (!same(b[part], m[part])) out[part] = m[part];
	return text(out);
}
const keyOf = r => rowText({ ...r, st: 0 });
export function group(list) {
	const out = [], by = new Map();
	for (const r of list) {
		const k = keyOf(r), g = by.get(k);
		if (g && !g.st.includes(r.st)) g.st.push(r.st);
		else if (!g) { const n = { ...r, st: [r.st], v: [...r.v] }; by.set(k, n); out.push(n); }
	}
	return out;
}
export const ungroup = list => list.flatMap(g => g.st.map(st => ({ ...g, st, v: [...g.v] })));
export const sameGroup = (a, b) => keyOf({ ...a, st: 0 }) === keyOf({ ...b, st: 0 }) && String([...a.st].sort()) === String([...b.st].sort());

// ---------------------------------------------------------------- em português
export const pct = r => `${(r / 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;
const secs = ms => (ms < 1000 ? `${(ms / 1000).toLocaleString('pt-BR')} s` : span(Math.round(ms / 100) / 10));
const list = names => (names.length > 1 ? `${names.slice(0, -1).join(', ')} ou ${names[names.length - 1]}` : names[0] || '?');
/** x = { skill(id) → nome, mob(id) → nome }. Devolve { head, tail }: a frase e os detalhes. */
export function say(g, x) {
	const c = condOf(g.cond), when = c[2](g.c2, g.v[0], x), who = g.v.filter(v => v > 0);
	const act = summons(g.id) ? `chama ${g.lv} × ${list(who.map(x.mob))}` : `usa ${x.skill(g.id)}${g.lv > 1 ? ` nível ${g.lv}` : ''} ${TARGETS.find(t => t[0] === g.target)?.[1] || ''}`;
	const head = when ? `${when}, ${act}` : act[0].toUpperCase() + act.slice(1);
	const tail = [`${pct(g.rate)} das vezes`, g.delay ? `a cada ${secs(g.delay)}` : 'sem recarga', g.cast ? `conjura em ${secs(g.cast)}` : '', MOMENTS.filter(m => g.st.includes(m[0])).map(m => m[1].toLowerCase()).join(', ')].filter(Boolean).join(' · ');
	return { head, tail };
}
export function sayPhase(f, x) {
	const p = [];
	for (const [k, name] of [['atk', 'ataque'], ['def', 'defesa'], ['walk', 'velocidade'], ['aspd', 'golpes']]) if (f[k] !== 100) p.push(`${name} ${f[k]}%`);
	if (f.size) p.push(`tamanho ${f.size}%`);
	if (f.fx.length) p.push(`${f.fx.length} ${f.fx.length > 1 ? 'efeitos' : 'efeito'}`);
	if (f.who.length) p.push(`chama ${f.many} × ${list(f.who.map(x.mob))}`);
	if (f.talk) p.push(`diz "${f.talk}"`);
	return `Com ${f.hp}% de HP: ${p.join(', ') || 'nada muda'}`;
}
export const TYPES = ['comum', 'chefe', 'MVP'];
export function histLines(x0, x1, x, native) {
	const a = parse(x0), b = parse(x1), out = [], k0 = group(a.k || rows(native)), k1 = group(b.k || rows(native));
	if (a.t !== b.t) out.push(`Tipo: ${TYPES[a.t] || 'o do modelo'} → ${TYPES[b.t] || 'o do modelo'}`);
	for (const g of k1) if (!k0.some(o => sameGroup(o, g))) out.push(`Habilidade: ${say(g, x).head}`);
	for (const g of k0) if (!k1.some(o => sameGroup(o, g))) out.push(`Saiu: ${say(g, x).head}`);
	const f0 = a.f.map(f => sayPhase(f, x)), f1 = b.f.map(f => sayPhase(f, x));
	for (const s of f1) if (!f0.includes(s)) out.push(`Fase: ${s}`);
	for (const s of f0) if (!f1.includes(s)) out.push(`Saiu a fase: ${s}`);
	return out;
}
/** Quantas coisas mudaram: habilidades (que entraram ou saíram) e fases/tipo. */
export function counts(value, native) {
	const o = parse(value), base = group(rows(native)), now = o.k ? group(o.k) : base;
	return { skills: now.filter(g => !base.some(b => sameGroup(b, g))).length + base.filter(g => !now.some(b => sameGroup(b, g))).length, boss: o.f.length + (o.t >= 0 ? 1 : 0), all: now.length };
}
export default { MOMENTS, TARGETS, CONDS, condOf, parse, text, rows, rowsText, rebase, group, ungroup, sameGroup, say, sayPhase, histLines, counts, pct, summons, setSummons, TYPES };
