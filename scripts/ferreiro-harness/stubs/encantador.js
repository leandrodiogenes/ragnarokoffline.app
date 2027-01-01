/** O servidor do Encantador de mentira, com as peças do usuário de 31/12/2026 e os ícones da prévia (docs/encantamentos/dados.js). As regras são as do encantador.cpp, em miúdos. */
import '../../../../docs/encantamentos/dados.js';
import { CLASSES, FAMS, LINHAS, ONDE } from 'PATCHES/encantador/EncantadorDados.js';
import T from 'PATCHES/encantador/Encantador.js';
const EN = window.EN, pic = new Map(), nomes = new Map();
const poe = (id, n, i) => { if (i) pic.set(+id, i); if (n) nomes.set(+id, n); };
for (const [k, l] of [...Object.entries(EN.linhas), ...Object.entries(EN.sup), ...Object.entries(EN.star)]) for (const x of l) poe(x.id, '', x.i);
FAMS.forEach(f => f.ids.forEach((id, n) => poe(id, `${f.n} ${n + 1}`, pic.get(id) || EN.skIc)));
for (const [i, m] of Object.entries(EN.mats)) poe(i, m.n, m.i);
for (const [i, m] of Object.entries(EN.pecas)) poe(i, m.n, m.i);
CLASSES.forEach(([c, m]) => poe(m, `${c}'s Mark`, EN.mats[59870].i));
poe(59778, 'Abyssal Sigil', EN.skIc); poe(59779, 'Abyssal Heart', EN.skIc); poe(59780, 'Abyssal Crown', EN.skIc);
poe(59901, 'Selo de Indestrutibilidade', EN.extra.Selo); poe(59904, 'Selo de Indestrutibilidade', EN.extra.Selo); poe(4399, 'Memory of Thanatos Card', EN.extra.carta1); poe(4700, 'Sidewinder Card', EN.extra.carta2); poe(4835, 'Expert Archer 4', EN.extra.Forja); poe(311000, 'Warmth of the Snake God (Atk) 1', EN.extra.warm); poe(311001, 'Warmth of the Snake God (Def) 2', EN.extra.warm);
export const nomeE = id => nomes.get(id), picE = id => pic.get(id);
const C = {};
const P = { ch: [100, 90, 80, 60, 50, 45, 40, 35, 30, 25, 25, 20, 15], so: [0, 10, 10, 10, 9, 8, 7, 7, 5, 5, 4, 4, 4], mat: [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 7, 8], esp: [0, 0, 0, 1, 1, 2, 2, 3, 2, 3, 1, 2, 3], dust: [100, 200, 300, 500, 700, 900, 1200, 1500, 2000, 2500, 3000, 4000, 5000], zeny: [1000, 2000, 3000, 5000, 7000, 9000, 12000, 15000, 20000, 25000, 30000, 40000, 50000] };
for (const [k, l] of Object.entries(P)) l.forEach((x, i) => { C[k + (i + 1)] = [x, x, k === 'ch' ? 1 : 0, k === 'ch' || k === 'so' ? 100 : 999999]; });
FAMS.slice(0, LINHAS).forEach((f, i) => { C[`teto${i}`] = [f.t, f.t, 1, f.ids.length]; });
C.npc = [1, 1, 0, 1]; C.marca = [12, 12, 0, 999];
export const V = { rn: '', fail: '', lento: 60, v: 1, perto: 1, admin: 1, zeny: 800e6, dust: 60000, classe: 10, trait: [0, 0, 0, 0, 110, 100], f: {}, g: [], prox: 1, bag: {}, kafra: {}, p: [] };
export function cena(n = 0) {
	V.f = {}; V.g = []; V.bag = {}; V.kafra = {};
	for (const [i, m] of Object.entries(EN.mats)) if (n || m.tem) V.bag[i] = n === 2 ? 99 : n ? 18 : m.tem;
	if (n === 2) Object.assign(V.bag, { 59778: 40, 59779: 40, 59780: 40, 59890: 40 });
	V.p = [[0, 1, '11', 700024, 16, 4, 2, [4399, 4700, 4835, 59901], -1, 1, ''], [1, 2, '12', 450270, 12, 4, 1, [0, 311000, 311001, 59904], -1, 1, ''], [2, 3, '13', 480504, 14, 4, 1, [0, 0, 0, 59901], -1, 1, ''], [3, 4, '14', 470214, 11, 4, 1, [0, 0, 0, 0], -1, 1, ''], [4, 5, '15', 18752, 11, 0, 1, [0, 0, 0, 59901], -1, 1, '']];
}
cena();
const fam = id => { const f = FAMS.findIndex(x => x.ids.includes(id)); return [f, FAMS[f].ids.indexOf(id) + 1]; };
const G = { 0: 1.20, 1: 1, 2: 1.24, 3: 1.31, 4: 1, 5: 1, 6: 1, 7: 1, 8: 1.43, 9: 1, 10: 1.02, 11: 1, 12: 1.51, 13: 1.3, 14: 1, 15: 1, 16: 1.7, 17: 1, 105: 1, 106: 1.02 };
const gol = (f, n) => 1 + ((G[f] ?? (FAMS[f].n === 'Crescive Bolt' ? 1.36 : FAMS[f].n === 'No Thoughts' ? 1.46 : 1)) - 1) * n / T.teto(f);
export async function servidorEnc(cmd, line) {
	window.LOG.push(`${cmd} ${line}`);
	await new Promise(r => setTimeout(r, V.lento));
	if (V.fail) throw Error(V.fail);
	const [verb, ...a] = line.split(' '), ok = x => `ok|${JSON.stringify(x)}`, peca = uid => V.p.find(p => p[2] === uid);
	const livre = p => { for (let k = 3; k >= Math.max(1, p[6]); k--) if (!p[7][k]) return k; return -1; };
	const sai = (p, k) => { if (p[7][k]) V.g.push([V.prox++, p[7][k], k === p[8] ? 0 : p[7][k] >= 59901 && p[7][k] <= 59906 ? 2 : 1, p[3], p[0], k]); p[7][k] = 0; if (k === p[8]) p[8] = -1; };
	switch (verb) {
		case 'estado': return ok({ cat: V.v, admin: V.admin, npc: { on: 1, ok: V.perto, l: [['Encantador', 'prontera', 160, 184]] }, zeny: V.zeny, dust: V.dust, classe: V.classe, ach: V.ach || 0, trait: V.trait, p: V.p, g: V.g.map(x => x.slice(0, 5)), f: V.f, bag: V.bag, kafra: V.kafra });
		case 'catalogo': return ok({ v: V.v, cfg: C });
		case 'golpe': { const p = peca(a[0]), f = +a[1], e = p[8] >= 0 ? fam(p[7][p[8]]) : null, de = Math.round((e ? gol(...e) : 1) * 1000); return ok(f < 0 ? { de, t: FAMS.map((_f, i) => i).filter(i => (p[0] === 0) === T.sup(i) && (!T.skill(i) || FAMS[i].c === V.classe)).map(x => [x, Math.round(gol(x, T.teto(x)) * 1000)]) } : { de, n: Array.from({ length: T.teto(f) }, (_x, i) => Math.round(gol(f, i + 1) * 1000)) }); }
		case 'tentar': { const p = peca(a[0]), f = +a[3], n = +a[4], c = T.custo(f, n), hit = V.rn === 'ok' || (V.rn !== 'no' && Math.random() * 100 < c.ch); for (const [m, q] of c.mats) V.bag[m] -= q; V.dust -= c.dust; V.zeny -= c.zeny;
			if (!hit) { V.f[`${f}.${n}`] = (V.f[`${f}.${n}`] || 0) + 1; return ok({ hit: 0, chance: Math.min(100, c.ch + c.so) }); }
			const e = p[8] >= 0 && fam(p[7][p[8]]), k = p[8] >= 0 ? p[8] : livre(p) >= 0 ? livre(p) : +a[6]; if (!e || e[0] !== f) sai(p, k); p[7][k] = FAMS[f].ids[n - 1]; p[8] = k; delete V.f[`${f}.${n}`]; return ok({ hit: 1, chance: 0 }); }
		case 'trazer': { const p = peca(a[0]); let card; const k = p[8] >= 0 ? p[8] : livre(p) >= 0 ? livre(p) : +a[4]; if (a[3][0] === 'g') { const i = V.g.findIndex(x => x[0] === +a[3].slice(1)); card = V.g.splice(i, 1)[0][1]; } else { const o = peca(a[3].slice(1)); card = o[7][o[8]]; o[7][o[8]] = 0; o[8] = -1; } sai(p, k); p[7][k] = card; p[8] = k; return ok({ card }); }
		case 'voltar': { const i = V.g.findIndex(x => x[0] === +a[0]), x = V.g[i], p = V.p.find(y => y[3] === x[3]), k = livre(p); if (k < 0) return 'err|Essa peça não tem espaço livre.'; V.g.splice(i, 1); p[7][k] = x[1]; return ok({ card: x[1], item: x[3] }); }
		case 'cfgset': { const [k, x] = a[0].split('='); C[k][0] = +x; V.v++; return ok(1); }
		case 'dar': V.g.push([V.prox++, FAMS[+a[0]].ids[+a[1] - 1], 0, 0, -1, 0]); return ok(1);
		default: return 'err|?';
	}
}
