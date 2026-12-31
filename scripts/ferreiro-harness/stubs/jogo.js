/** Módulos do jogo de mentira, com os dados reais de docs/ferreiro (dados.js e semente.json). Um arquivo só: cada alias aponta para um export default daqui. */
import MATS from './nomes.json';
import SEED from 'DOCS/ferreiro/semente.json';
import '../../../../docs/ferreiro/dados.js';
import '../../../../docs/ferreiro/dados-progresso.js';
import SEED2 from 'DOCS/ferreiro/semente2.json';
import LING from './lingotes.json';
const FE = window.FE, P = FE.P, byName = Object.fromEntries(Object.entries(FE.mats));
export const LUGARES = ['Head_Top', 'Head_Mid', 'Head_Low', 'Armor', 'Right_Hand', 'Left_Hand', 'Garment', 'Shoes', 'Right_Accessory', 'Left_Accessory'];
for (const [k, p] of Object.entries(window.PG.P)) P[k] ||= [p.n, p.ic, -1, p.lug, p.nv, 0, p.o === 'nova' && !p.box.length ? 2 : 0, p.box, 0, p.have, p.f[0], p.f[1], p.c, 'none', p.l, ''];   // as peças da segunda seleção
const V = new Map(FE.vis.map(v => [v[2], v]));
export const nome = id => P[id]?.[0] || V.get(id)?.[4] || MATS[id] || `Item #${id}`;
const icon = id => { const n = P[id]?.[1] ?? byName[nome(id)]?.[0] ?? -1; return n < 0 ? '' : `background:url(/docs/banco-itens/icones.webp) -${n % 100 * 24}px -${Math.floor(n / 100) * 24}px`; };
export const ItemSlot = { fill(el, it) { const i = document.createElement('span'); i.className = 'is-img'; i.style.cssText = `width:24px;height:24px;${icon(it.ITID ?? it)}`; el.replaceChildren(i); el.title = nome(it.ITID ?? it); return el; } };
const cssSlot = '.islot{position:relative;display:inline-flex;align-items:center;justify-content:center;flex:none;width:36px;height:36px;border-radius:7px;background:var(--ui-slot-bg);border:1px solid var(--ui-slot-line)}';
export { cssSlot };
const JOBS = [4252, 4258, 4255, 4261, 4256, 4262, 4253, 4259, 4254, 4260, 4257, 4263, 4306, 4304, 4303, 4302, 4308, 4307];
export const ItemMeta = {
	get: id => (P[id] ? { type: P[id][3] === 4 ? 'Weapon' : 'Armor', loc: [LUGARES[P[id][3]]] } : V.has(id) ? { type: 'Armor', loc: [`Costume_${['Head_Top', 'Head_Mid', 'Head_Low', 'Garment'][V.get(id)[1]]}`] } : null),
	requiredBase: id => P[id]?.[4] || 0, jobCanEquip: (id, j) => !P[id]?.[12]?.length || P[id][12].includes(JOBS.indexOf(j)), jobIndexOf: () => window.HC ?? 2, view: () => 1, ids: () => [], known: id => !!P[id] || V.has(id) || (!!MATS[id] && id !== 59870 && id !== 59871),
};
const marks = new Map(), subs = new Set();
export const Banco = {
	name: nome, ready: () => true, state: id => (P[id] ? P[id][6] : 2), line: id => (P[id] ? [P[id][7].join(', ') || P[id][13], P[id][15] || ''] : MATS[id] ? ['Monstros', '1 em 50'] : ['Nada entrega', '']), why: id => ({ code: V.get(id)?.[5] || 'none' }),
	from: (id, w) => w === 'own' && !!P[id]?.[7].length, mark: id => marks.get(id) || 0, setMark: async (ids, v) => { ids.forEach(i => (v ? marks.set(i, v) : marks.delete(i))); subs.forEach(f => f()); }, onChange: f => subs.add(f), load: async () => {}, open: id => window.LOG.push(`banco ${id}`), created: () => false, editState: () => null,
};
export const PLACES = [{ part: 'accessory2', name: 'Cabeça, topo' }, { part: 'accessory3', name: 'Cabeça, meio' }, { part: 'accessory', name: 'Cabeça, baixo' }, { part: 'robe', name: 'Capa' }, { part: '', name: 'Efeito' }, { part: '', name: 'Pegada' }];
const CARTAS = new Map(TEC.fx.map(([id, raro]) => [id, { key: `${raro ? 4 : 5}.${id}`, p: raro ? 4 : 5, v: id, ids: [id] }]));
const looks = new Map(FE.vis.map(v => [`${v[1]}.${v[2]}`, { key: `${v[1]}.${v[2]}`, p: v[1], v: v[2], ids: [v[2]] }]));
for (const l of CARTAS.values()) looks.set(l.key, l);
// costume com desenho e efeito: o mesmo item em dois visuais (buraco nas Sugestões, #1724)
const DUPLOS = new Map(FE.vis.filter(v => !v[6]).slice(40, 60).map(v => [v[2], { key: `4.9${v[2]}`, p: 4, v: v[2], ids: [v[2]] }]));
for (const l of DUPLOS.values()) looks.set(l.key, l);
export const Armario = { PLACES, EFFECT: 4, PRINT: 5, isFx: p => p >= 4, looks: id => [Armario.look(id), DUPLOS.get(id)].filter(Boolean), data: { on: true, auto: false, have: new Set(FE.vis.filter(v => v[6]).map(v => `${v[1]}.${v[2]}`)) }, visuals: looks, look: id => (CARTAS.has(id) ? CARTAS.get(id) : V.has(id) ? looks.get(`${V.get(id)[1]}.${id}`) : P[id] && [0, 1, 2, 6].includes(P[id][3]) ? { key: `p.${id}`, p: Math.min(3, P[id][3]), v: id } : null), onChange: () => {}, load: async () => {}, catalog: async () => looks, register: async k => { k.forEach(x => Armario.data.have.add(x)); return { n: 1 }; } };
const sheet = new Image();
sheet.src = '/docs/banco-itens/visuais.webp';
export const ItemVisual = { async thumb(id, c) { await sheet.decode().catch(() => {}); const n = V.get(id)?.[0] ?? P[id]?.[2] ?? -1; if (n < 0) return false; const x = c.getContext('2d'), k = Math.min(c.width / 76, c.height / 84); x.imageSmoothingEnabled = false; x.drawImage(sheet, n % 60 * 76, Math.floor(n / 60) * 84, 76, 84, (c.width - 76 * k) / 2, (c.height - 84 * k) / 2, 76 * k, 84 * k); return true; },
	/** Sem os sprites do jogo, a "animação" é um balanço, e girar espelha e escreve a direção: só para conferir os gestos. */
	thumbPlay(c, o) { window.LOG.push(`anima ${c.parentElement.dataset.id} ${o?.walk}`); c.style.transform = 'translateY(-3px)'; return () => { window.LOG.push('para'); c.style.transform = ''; }; },
	async turn(c, id, { dir = 0, onDir = () => {} } = {}) {
		await this.thumb(id, c);
		const stage = c.parentElement; let drag = null;
		const face = d => { dir = (d % 8 + 8) % 8; onDir(dir); c.style.transform = dir > 0 && dir < 5 ? 'scaleX(-1)' : ''; c.dataset.dir = dir; };
		face(dir);
		const ev = { pointerdown: e => { if (!e.target.closest('[data-turn]')) drag = { x: e.clientX, d: dir }; }, pointermove: e => { if (drag) face(drag.d - Math.round((e.clientX - drag.x) / 34)); }, pointerup: () => { drag = null; }, click: e => { const b = e.target.closest('[data-turn]'); if (b) face(dir + Number(b.dataset.turn)); } };
		for (const [n, f] of Object.entries(ev)) stage.addEventListener(n, f);
		return () => { for (const [n, f] of Object.entries(ev)) stage.removeEventListener(n, f); };
	} };
export const Notify = { aviso: a => { window.LOG.push(`aviso ${a.title}: ${a.text}`); } };
export const DB = { getItemInfo: id => ({ identifiedDisplayName: nome(id), identifiedResourceName: id === 59870 || id === 59871 ? '' : 'x', identifiedDescriptionName: P[id] ? [...P[id][14], '^0000CCPeso:^000000 60'] : ['Item de teste.'] }) };
export const Session = { AID: 1, Entity: { job: 4255, sex: 0, head: 1 } };
export const Hotkeys = { register: () => ({ key: () => null, set: () => {} }) };
export const mountHotkeyControl = ({ record }) => { record.textContent = 'sem tecla'; return {}; };
export const mapLabel = m => ({ gl_cas01_: 'Glast Heim Castle', ein_dun03: 'Einbech Mine', oz_dun01: 'Oz Labyrinth', oz_dun02: 'Oz Labyrinth', nif_dun01: 'Niflheim', sp_rudus4: 'Rudus' }[m] || m);
export const WorldData = { actions: { open: m => window.LOG.push(`atlas ${m}`), hunt: async (m, l) => { window.LOG.push(`cacar ${m} ${l}`); return 'Boa caçada!'; } } };

// ------------------------------------------------------------------ servidor de mentira, com as regras do ferreiro.cpp
const FAM = { verde: 59992, maquina: 59993, brasa: 59994, gelo: 59995, caos: 59996, lobo: 59997, prisma: 59998, tempestade: 59980, estrela: 59981 };
const REC = [[0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 20, 0, 0, 0, 0, 100, 5e5], [1, 1, 0, 0, 1, 0, 0, 2, 0, 0, 0, 0, 60, 0, 0, 0, 400, 5e6], [0, 1, 1, 0, 0, 2, 0, 4, 3, 0, 1, 0, 0, 100, 1, 0, 1000, 15e6], [0, 0, 2, 0, 0, 0, 2, 8, 10, 2, 2, 0, 0, 200, 0, 1, 3000, 4e7], [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 20, 0, 0, 0, 0, 200, 1e6]];
const cfg = { npc: [1, 1, 0, 1], exp: [100, 100, 10, 2000], fornos: [3, 3, 1, 5], fila: [20, 20, 1, 99], t_comum: [10, 10, 0, 1440], t_fino: [30, 30, 0, 1440], t_raro: [60, 60, 0, 1440], extra: [50, 50, 0, 1000], extra_nv: [2, 2, 0, 100], titan: [4, 4, 0, 1000], titan_nv: [150, 150, 1, 999], dung: [59871, 59871, 0, 99999999], pes: [59870, 59870, 0, 99999999], funda: [10, 10, 0, 79], leve: [15, 15, 0, 100], desconto: [25, 25, 0, 90], refundir: [50, 50, 0, 100], obra: [25, 25, 0, 100] };
export const SV = window.SV = { lv: 27, v: 1, npc: { on: 1, ok: 1, l: [['Mestre Ferreiro', 'arpg_hub', 165, 123]] }, zeny: 657e6, dust: 3724, f: [[1, 59852, 5, Date.now() / 1000 - 1500, 540, 0], [2, 59855, 2, Date.now() / 1000 - 30, 1620, 0]], bag: {}, kafra: {}, tenho: { 450413: 1, 490623: 1 }, slow: 60, fail: '', rec: REC, nv: [1, 1, 40, 70, 1, 20],
	itens: new Map(SEED.itens.map(([id, f]) => [+id, [+id, f, 1, SEED.so.includes(+id) ? 1 : 0, 0, '']])), sets: SEED.sets.map(s => [s.id, encodeURIComponent(s.nome), s.faixa, s.nv, encodeURIComponent(s.texto), s.vars, 1]) };
for (const s of SV.sets) for (const v of s[5].split('|')) for (const id of v.split(':')[2].split('.')) { const it = SV.itens.get(+id); if (it && !it[5]) it[5] = s[1]; }
for (const x of SEED2.mais) { const s = SV.sets.find(k => k[0] === x.id); s[5] = x.vars; s[7] = x.armas; }
for (const s of SEED2.sets) SV.sets.push([s.id, encodeURIComponent(s.nome), s.faixa, s.nv, encodeURIComponent(s.texto), s.vars, 1, s.armas]);
for (const [id, f, nivel, ling, dung, g] of SEED2.itens) SV.itens.set(id, [id, f, 1, 0, dung, encodeURIComponent(SEED2.grupos[g]), 0, nivel, FAM[ling] || 0, 1]);
for (const [k, p] of Object.entries(window.PG.P)) if (p.faixa > 3 && p.o === 'ferreiro') SV.itens.set(+k, [+k, p.faixa, 1, 0, p.dung, encodeURIComponent(p.g), 10, 0, 0, 0]);
SV.feitas = { 450177: 1 };
for (const l of LING) { for (const [m] of l[3]) SV.kafra[m] = [[1, 40000]]; SV.bag[l[0]] = 3; }
for (const m of [59860, 59861, 59862, 59863, 59864, 59922, 55002, 55003, 55004]) SV.kafra[m] = [[1, 150]];
const TOT = lv => { let t = 0; for (let i = 1; i < lv; i++) t += Math.round((5 + .6 * i) * 10 * 1.05 ** (i - 1)); return t; };
const pares = o => Object.fromEntries(Object.entries(o).filter(([, n]) => n > 0));
export async function servidor(cmd, line) {
	window.LOG.push(`${cmd} ${line}`);
	await new Promise(r => setTimeout(r, SV.slow));
	if (SV.fail) throw Error(SV.fail);
	const [verb, ...a] = line.split(' '), now = Math.floor(Date.now() / 1000), changed = () => { SV.v++; };
	const tira = l => { for (const [m, n] of l) { let left = n; const b = Math.min(left, SV.bag[m] || 0); SV.bag[m] = (SV.bag[m] || 0) - b; left -= b; if (left) SV.kafra[m] = [[1, (SV.kafra[m]?.[0][1] || 0) - left]]; } };
	const L = Object.fromEntries(LING.map(l => [l[0], l])), ok = x => `ok|${JSON.stringify(x)}`;
	switch (verb) {
		case 'estado': return ok({ exp: TOT(SV.lv) + 40, lv: SV.lv, next: [40, SV.lv < 100 ? TOT(SV.lv + 1) - TOT(SV.lv) : 0], max: 100, admin: 1, zeny: SV.zeny, dust: SV.dust, weight: [1, 2], free: 50, npc: SV.npc, agora: now, fornos: 3 + (SV.lv >= 30) + (SV.lv >= 60), fila: cfg.fila[0] + (SV.lv >= 10 ? cfg.funda[0] : 0), tempo: ['t_comum', 't_fino', 't_raro'].map(k => Math.floor(cfg[k][0] * 60 * (400 - SV.lv) / 400)), extra: 50 + 2 * SV.lv, f: SV.f, cat: SV.v, feitos: [1, 2], feitas: SV.lv >= 90 ? SV.feitas : {}, bag: pares(SV.bag), kafra: SV.kafra });
		case 'refundir': SV.feitas[a[0]]--; SV.tenho[a[0]]--; return ok({ item: +a[0], volta: { 59997: 1 } });
		case 'catalogo': return ok({ tec: [[10, 'funda', cfg.funda[0]], [50, 'leve', cfg.leve[0]], [80, 'desconto', cfg.desconto[0]], [90, 'refundir', cfg.refundir[0]], [100, 'obra', cfg.obra[0]]], v: SV.v, l: LING, rec: SV.rec, nv: SV.nv, cfg, dung: cfg.dung[0], pes: cfg.pes[0], i: [...SV.itens.values()], s: SV.sets });
		case 'tenho': return ok(SV.tenho);
		case 'acende': { const [k, id, n] = a.map(Number), f = SV.f.find(x => x[0] === k); tira(L[id][3].map(([m, q]) => [m, q * n])); if (f) f[2] += n; else SV.f.push([k, id, n, now, 600, 0]); return ok(1); }
		case 'coleta': { const made = {}; for (const f of SV.f) { if (+a[0] && f[0] !== +a[0]) continue; const d = Math.min(f[2], Math.floor((now - f[3]) / f[4])) - f[5]; if (d > 0) { made[f[1]] = d; f[5] += d; SV.bag[f[1]] = (SV.bag[f[1]] || 0) + d; } } SV.f = SV.f.filter(f => f[5] < f[2]); return ok({ made, extra: 0, xp: 1350, lv: [42, 43], stop: '' }); }
		case 'apaga': SV.f = SV.f.filter(f => f[0] !== +a[0]); return ok({ volta: {} });
		case 'fazer': SV.tenho[a[0]] = (SV.tenho[a[0]] || 0) + 1; return ok({ item: +a[0], volta: SV.lv >= 50 ? { 59863: 1 } : {}, xp: 800, lv: [SV.lv, SV.lv] });
		case 'incluir': for (const id of a[4].split(',')) SV.itens.set(+id, [+id, +a[0], 1, +a[1], +a[2], a[3] === '-' ? '' : a[3]]); changed(); return ok(a[4].split(',').length);
		case 'muda': for (const id of a[2].split(',')) SV.itens.get(+id)[{ faixa: 1, on: 2, so: 3, dung: 4, nivel: 7, ling: 8, merc: 9 }[a[0]]] = +a[1]; changed(); return ok(1);
		case 'tira': for (const id of a[0].split(',')) SV.itens.delete(+id); changed(); return ok(1);
		case 'setnovo': SV.sets.push([`x${SV.sets.length}`, a[2], +a[0], +a[1], '', a[3], 1]); changed(); return ok('x1');
		case 'setmuda': SV.sets.find(s => s[0] === a[0])[a[1] === 'on' ? 6 : 2] = +a[2]; changed(); return ok(1);
		case 'settira': SV.sets = SV.sets.filter(s => s[0] !== a[0]); changed(); return ok(1);
		case 'rec': SV.rec[+a[0]] = a[1].split(',').map(Number); changed(); return ok(1);
		case 'cfgset': { const [k, v] = a[0].split('='); if (/^nv/.test(k)) SV.nv[+k.slice(2)] = +v; else cfg[k][0] = +v; changed(); return ok(1); }
		case 'nivel': SV.lv = +a[0]; return ok(1);
		default: return 'err|?';
	}
}

// ------------------------------------------------------------------ Tecelão (épico 91), com as regras do tecelao.cpp
import TEC from './tecelao.json';
export const WHY = { npc: ['Só um NPC que pede itens', ''], quest: ['Só em quest', ''], event: ['Só em evento ligado', ''], inst: ['Só em instância ou invocado', ''], none: ['Nada no servidor entrega', ''] };
export const mobName = id => ({ 1371: 'False Angel', 1752: 'Skogul', 1753: 'Frus', 1867: 'Banshee', 2481: 'Nightmare Wraith Dead', 1508: 'Quve', 1509: 'Lude', 1505: 'Loli Ruri', 1506: 'Disguise' }[id] || `#${id}`);
const tcfg = { npc: [1, 1, 0, 1], exp: [100, 100, 10, 2000], chance: [300, 300, 1, 100000], fio: [2, 2, 1, 20], tdust: [50, 50, 0, 100000], extra: [50, 50, 0, 1000], extra_nv: [2, 2, 0, 100], comum: [2, 2, 1, 30], cdust: [100, 100, 0, 1e6], czeny: [5e5, 5e5, 0, 999999999], raro: [3, 3, 1, 30], rdust: [200, 200, 0, 1e6], rzeny: [1e6, 1e6, 0, 999999999], lend: [3, 3, 1, 30], ldust: [400, 400, 0, 1e6], lzeny: [3e6, 3e6, 0, 999999999], bfio: [2, 2, 1, 20], bdust: [200, 200, 0, 1e5], linha: [50, 50, 0, 100], troca: [3, 3, 0, 50], retalho: [20, 20, 0, 100], fregues: [25, 25, 0, 90], olho: [25, 25, 0, 500], desfia: [2, 2, 0, 20], coltec: [1, 1, 0, 50], coldust: [300, 300, 0, 1e6], colbroc: [1, 1, 0, 20] };
const TTEC = { linha: 10, troca: 30, retalho: 40, fregues: 50, olho: 60, desfia: 80 };
export const TV = window.TV = { lv: 25, v: 1, col: [], npc: { on: 1, ok: 1, l: [['Mestre Tecelão', 'arpg_hub', 157, 123]] }, zeny: 657e6, dust: 3724, bag: { 59928: 9, 59929: 6, 59930: 11, 59931: 4 }, kafra: { 59932: [[1, 14]], 59933: [[1, 7]], 59934: [[1, 2]] }, fail: '', desfia: Object.fromEntries(TEC.i.slice(0, 3).map(([id], k) => [id, k ? 1 : 2])), itens: new Map([...TEC.i, ...TEC.fx, ...TEC.le].map(([id, r]) => [id, [id, r, 1]])) };
export async function servidorTec(cmd, line) {
	window.LOG.push(`${cmd} ${line}`);
	await new Promise(r => setTimeout(r, 60));
	if (TV.fail) throw Error(TV.fail);
	const [verb, ...a] = line.split(' '), ok = x => `ok|${JSON.stringify(x)}`, c = k => tcfg[k][0], ids = s => s.split(',').map(Number);
	const tira = (m, n) => { const b = Math.min(n, TV.bag[m] || 0); TV.bag[m] = (TV.bag[m] || 0) - b; if (n > b) TV.kafra[m] = [[1, (TV.kafra[m]?.[0][1] || 0) - n + b]]; };
	switch (verb) {
		case 'estado': return ok({ exp: TOT(TV.lv) + 40, lv: TV.lv, next: [40, TV.lv < 100 ? TOT(TV.lv + 1) - TOT(TV.lv) : 0], max: 100, admin: 1, zeny: TV.zeny, dust: TV.dust, weight: [1, 2], free: 50, npc: TV.npc, extra: 50 + 2 * TV.lv, desfia: TV.lv >= 80 ? TV.desfia : {}, cat: TV.v, feitos: [1, 2], col: TV.col, bag: pares(TV.bag), kafra: TV.kafra });
		case 'catalogo': return ok({ v: TV.v, tec: Object.entries(TTEC).map(([k, n]) => [n, k, c(k)]), cfg: tcfg, f: TEC.f, t: TEC.t, b: [59885, [[59874, 2], [TEC.t[0], 1], [TEC.t[2], 1]]], i: [...TV.itens.values()], ...(TV.velho ? {} : { c: TEC.c }) });
		case 'direto': { const id = +a[0], d = window.H.T.direto(id); for (const [m, n] of d.gasta) if (typeof m === 'number') tira(m, n); Armario.data.have.add(looks.get(`${V.get(id)[1]}.${id}`).key); return ok({ item: id, xp: 1, lv: [TV.lv, TV.lv], reg: 1, volta: 0, teceu: d.teceu, extra: { 59934: 1 } }); }
		case 'receber': TV.col.push(+a[0]); return ok({ mats: { 59934: 1, 59935: 1, 59936: 1 }, dust: 300 });
		case 'trocar': { const n = +a[2]; tira(+a[0], n * 3); TV.bag[a[1]] = (TV.bag[a[1]] || 0) + n; return ok({ item: +a[1], n, gastou: n * 3 }); }
		case 'desfiar': { const l = ids(a[1]); for (const id of l) if (!--TV.desfia[id]) delete TV.desfia[id]; TV.bag[TEC.t[+a[0]]] = (TV.bag[TEC.t[+a[0]]] || 0) + l.length / 2; return ok({ item: TEC.t[+a[0]], n: l.length / 2 }); }
		case 'tecer': { const k = +a[0], n = +a[1]; for (const [id, t] of TEC.f) if (t === k) tira(id, n * c('fio')); TV.dust -= n * c('tdust'); TV.bag[TEC.t[k]] = (TV.bag[TEC.t[k]] || 0) + n; return ok({ item: TEC.t[k], n, extra: 0, xp: 1500 * n, lv: [TV.lv, TV.lv] }); }
		case 'fazer': { const id = +a[0]; tira(TEC.t[id % 3], c('comum')); Armario.data.have.add(looks.get(`${V.get(id)[1]}.${id}`).key); return ok({ item: id, xp: 1000, lv: [TV.lv, TV.lv + 1], reg: 1, volta: TV.lv >= 40 ? TEC.t[id % 3] : 0 }); }
		case 'incluir': for (const id of ids(a[1])) TV.itens.set(id, [id, +a[0], 1]); TV.v++; return ok(1);
		case 'muda': for (const id of ids(a[2])) TV.itens.get(id)[a[0] === 'raro' ? 1 : 2] = +a[1]; TV.v++; return ok(1);
		case 'tira': for (const id of ids(a[0])) TV.itens.delete(id); TV.v++; return ok(1);
		case 'cfgset': { const [k, v] = a[0].split('='); tcfg[k][0] = +v; TV.v++; return ok(1); }
		case 'nivel': TV.lv = +a[0]; return ok(1);
		default: return 'err|?';
	}
}
