/**
 * UI/Components/EncantadorWindow/Encantador.js — os dados e as contas do Encantador (#1826), sem tela. A janela (EncantadorWindow.js) lê daqui. Protocolo: encantador.hpp.
 * O servidor confere e gasta tudo; aqui se refaz a mesma conta para mostrar. Famílias, níveis e scripts: EncantadorDados.js (gerado).
 *
 *   T.load()   T.onChange(fn)   T.ask(linha)   T.gastar(linha) = com senha   T.v(chave) = configuração de agora
 *   T.pecas() = as cinco vestidas, por lugar: [{ lugar, idx, uid, id, r, g, slots, c: [4 cartas], spot, no } | null]   T.soltas() = as da mochila que já têm encantamento daqui
 *   T.de(peca) = { f, n } do que o Encantador pôs nela, ou null   T.livre(peca) = quantos espaços livres   T.cheia(peca)   T.saem(peca) = [[espaço, item]] que podem sair
 *   T.tem(f, peca) = { n, em: 'aqui' | 'peca' | 'mochila' | 'guardado', ref, peca } o maior nível desta família que dá para pôr nesta peça; n = 0 quando não há
 *   T.custo(f, n) = { mats: [[id, qtd]], dust, zeny, ch, base, so }   T.falta(custo)   T.efeitos(f, n, { r, g }) = [[nome, valor, unidade]], com o refino, a grade e os traits de agora
 *   await T.golpe(peca, f)  -> { de, n: [x por nível] }; f = -1 -> { de, t: Map(família -> x no teto) }; x = 1 é o golpe sem encantamento daqui
 */
import { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import { stockOf } from 'UI/Components/CraftKit/CraftKit.js';
import { CLASSES, CORACAO, CROWN, FAMS, HEART, LINHAS, ONDE, SIGIL, SKILLS, SUPREMO } from './EncantadorDados.js';

export const LUGAR = ['Arma', 'Armadura', 'Capa', 'Botas', 'Topo da cabeça'], GRADE = ['', 'D', 'C', 'B', 'A'];
export { CLASSES, CORACAO, CROWN, FAMS, HEART, LINHAS, ONDE, SIGIL, SKILLS, SUPREMO };
let transport = null, loading = null, stock = null, cat = null, st = null, pecas = [], rev = 0, foto = '';
const golpes = new Map(), listeners = new Set();
export const onChange = fn => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = what => { for (const fn of listeners) { try { fn(what); } catch (e) { console.error('[Encantador]', e); } } };
export function setTransport(fn) { transport = fn; }
export async function ask(line, timeout = 20000) {
	if (!transport) throw Error('Servidor indisponível.');
	const text = String(await transport('encui', line, timeout)), cut = text.indexOf('|');
	if (text.slice(0, cut) !== 'ok') throw Error(text.slice(cut + 1) || 'Resposta inválida do servidor.');
	return JSON.parse(text.slice(cut + 1) || '1');
}
export async function gastar(line) {
	const key = `${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
	try { return await ask(`${line} ${key}`); } catch (e) {
		if (!/timeout|tempo|timed/i.test(e.message)) throw e;
		return ask(`${line} ${key}`);
	}
}
/** Kafra ligada ou não: preferência da janela. */
export const prefs = { kafra: true };
export function load() {
	return loading ||= (async () => {
		const now = await ask(`estado ${prefs.kafra ? 1 : 0}`);
		if (!cat || cat.v !== now.cat) cat = await ask('catalogo');
		st = now;
		stock = stockOf(now, prefs.kafra);
		pecas = now.p.map(([lugar, idx, uid, id, r, g, slots, c, spot, vest, no]) => ({ lugar, idx, uid, id, r, g, slots, c, spot, vest, no }));
		const f = JSON.stringify([now.p, now.trait]);   // mudou peça ou atributo: o golpe é outro
		if (f !== foto) { foto = f; rev++; golpes.clear(); }
		emit('estado');
		return now;
	})().catch(e => { emit('erro'); throw e; }).finally(() => { loading = null; });
}
let later = 0;
export function catalogChanged() { if (!cat) return; clearTimeout(later); later = setTimeout(() => load().catch(() => {}), 500); }
export function forget() { st = null; stock = null; pecas = []; golpes.clear(); foto = ''; }

// ---------------------------------------------------------------- famílias
const NIVEL = new Map(FAMS.flatMap((f, i) => f.ids.map((id, n) => [id, { f: i, n: n + 1 }])));
export const nivelDe = id => NIVEL.get(id) || null;
/** achado(f): 0, 1 = de arma, 2 = de peça (#1833; cai pronto no Abismo). sup(f) = vai na arma. unico(f) = não tem níveis. */
export const achado = f => FAMS[f].a || 0, sup = f => f >= LINHAS && achado(f) !== 2, skill = f => f >= SKILLS && !achado(f), unico = f => f >= SKILLS;
export const ACHADOS = FAMS.map((_f, i) => i).filter(achado);
/** A conta já achou este alguma vez? O bit é a ordem entre os Achados. */
export const jaAchou = f => Math.floor((st?.ach || 0) / 2 ** ACHADOS.indexOf(f)) % 2 === 1;
export const v = k => cat?.cfg[k]?.[0] ?? 0;
export const teto = f => (f >= LINHAS ? FAMS[f].t : v(`teto${f}`));
/** "nível 3" ou "Joia 8" (as linhas, do 11 ao 13). */
export const nomeN = (f, n) => (skill(f) ? 'na arma' : achado(f) ? 'Achado' : !sup(f) && n > 10 ? `Joia ${n - 3}` : `nível ${n}`);
export const curto = (f, n) => (!sup(f) && n > 10 ? n - 3 : n);
/** O mesmo passo do servidor: a linha usa o próprio nível; o Supremo começa no 7 e termina no 13. */
export const passo = (f, n) => (sup(f) ? Math.min(13, 7 + Math.round((n - 1) * 6 / Math.max(1, teto(f) - 1))) : Math.min(n, 13));
export const especial = p => (p >= 11 ? CROWN : p >= 9 ? HEART : p >= 7 ? SIGIL : CORACAO);
/** As famílias que esta peça aceita: com as skills da classe do personagem e só os Achados que a conta tem à mão. */
export const aceita = lugar => FAMS.map((_f, i) => i).filter(i => (lugar === 0) === sup(i) && (!skill(i) || FAMS[i].c === st?.classe) && (!achado(i) || !!fora(i)));

export const nome = id => itemName({ ITID: id, IsIdentified: 1 });
export function custo(f, n) {
	const p = passo(f, n), q = v(`mat${p}`), mats = new Map(), soma = (id, x) => x > 0 && mats.set(id, (mats.get(id) || 0) + x);
	for (const id of sup(f) ? SUPREMO : FAMS[f].m) soma(id, q);
	if (skill(f)) soma(CLASSES[FAMS[f].c][1], v('marca')); else soma(especial(p), v(`esp${p}`));
	const base = v(`ch${p}`), so = v(`so${p}`), bonus = (st?.f[`${f}.${n}`] || 0) * so;
	return { mats: [...mats], dust: v(`dust${p}`), zeny: v(`zeny${p}`) * 1000, base, so, bonus, ch: Math.min(100, base + bonus) };
}
export const have = id => stock?.have(id) || 0;
export const falta = c => [...c.mats.filter(([id, n]) => have(id) < n).map(([id]) => nome(id)), ...((st?.dust || 0) < c.dust ? ['Dust'] : []), ...((st?.zeny || 0) < c.zeny ? ['zeny'] : [])];
const ABISMO = { [SIGIL]: 'Abismo, do I em diante', [HEART]: 'Abismo, do VI em diante', [CROWN]: 'Abismo, do VIII em diante' };
/** O primeiro nível do Abismo que dá este material (0 = não é de lá). */
export const abismo = id => ({ [SIGIL]: 1, [HEART]: 6, [CROWN]: 8 })[id] || 0;
export const origem = id => ABISMO[id] || (id === CORACAO ? 'Pesadelo, qualquer dungeon' : ONDE[id]?.[1] || '');

// ---------------------------------------------------------------- peças e guardados
/** As cinco vestidas, na ordem de LUGAR; null = nada vestido ali. Com duas armas, a da mão direita. */
export const vestidas = () => LUGAR.map((_l, n) => pecas.filter(p => p.lugar === n && p.vest).sort((a, b) => a.vest - b.vest)[0] || null);
export const soltas = () => pecas.filter(p => !p.vest);
export const de = p => (p && p.spot >= 0 ? nivelDe(p.c[p.spot]) : null);
const primeiro = p => Math.max(1, p.slots);
export const espacos = p => [0, 1, 2, 3].map(k => ({ k, card: p.c[k], tipo: k < primeiro(p) ? (k < p.slots ? 'carta' : 'nada') : !p.c[k] ? 'livre' : k === p.spot ? 'enc' : p.c[k] >= 59901 && p.c[k] <= 59906 ? 'selo' : 'forja' }));
export const livre = p => espacos(p).filter(e => e.tipo === 'livre').length;
export const saem = p => espacos(p).filter(e => e.tipo === 'forja' || e.tipo === 'selo');
export const cheia = p => p.spot < 0 && !livre(p);
export const guardados = () => (st?.g || []).map(([id, card, origem, peca, lugar]) => ({ id, card, origem, peca, lugar }));
/** Onde está o maior nível desta família, fora desta peça: vestida, na mochila ou guardado. */
function fora(f, p) {
	const l = [...pecas.filter(x => x.uid !== p?.uid && de(x)?.f === f).map(x => ({ n: de(x).n, em: x.vest ? 'peca' : 'mochila', ref: `p${x.uid}`, peca: x })), ...guardados().filter(g => !g.origem && nivelDe(g.card)?.f === f).map(g => ({ n: nivelDe(g.card).n, em: 'guardado', ref: `g${g.id}` }))];
	return l.sort((a, b) => b.n - a.n)[0] || null;
}
export function tem(f, p) {
	const aqui = de(p);
	return aqui?.f === f ? { n: aqui.n, em: 'aqui' } : fora(f, p) || { n: 0, em: '' };
}
export const eq = p => `${p.uid} ${p.id} ${p.c.join('.')}`;

/** Quanto vale: o servidor calcula com o personagem de verdade. Guardado até a peça ou um atributo mudar. */
export function golpe(p, f) {
	const k = `${p.uid}.${f}`, mine = rev;
	if (!golpes.has(k)) golpes.set(k, ask(`golpe ${p.uid} ${f}`).then(r => (r.t ? { de: r.de / 1000, t: new Map(r.t.map(([x, y]) => [x, y / 1000])) } : { de: r.de / 1000, n: r.n.map(x => x / 1000) })).catch(e => { if (mine === rev) setTimeout(() => golpes.delete(k), 4000); return { erro: e.message }; }));
	return golpes.get(k);
}

// ---------------------------------------------------------------- o que cada nível dá
const ROT = {
	bAtkRate: ['ATK', '%'], bHit: ['Hit', ''], bPAtk: ['P.Atk', ''], bShortAtkRate: ['Dano de perto', '%'], bPerfectHitAddRate: ['Acerto perfeito', '%'], bLongAtkRate: ['Dano à distância', '%'], bAspdRate: ['Velocidade de ataque', '%'], bCritAtkRate: ['Dano crítico', '%'],
	bCritical: ['CRI', ''], bCRate: ['C.Rate', ''], bFixedCast: ['Conjuração fixa', ' ms'], bMatkRate: ['MATK', '%'], bSMatk: ['S.Matk', ''], bMagicAtkEle: ['Dano mágico', '%'], bMaxHPrate: ['HP máximo', '%'], bMdef: ['MDEF', ''], bDef: ['DEF', ''], bRes: ['Res', ''],
	bMaxSPrate: ['SP máximo', '%'], bHealPower: ['Cura feita', '%'], bBaseAtk: ['ATK', ''], bVariableCastrate: ['Conjuração variável', '%'], bDelayrate: ['Pós-conjuração', '%'], bPow: ['POW', ''], bCon: ['CON', ''], bSpl: ['SPL', ''], bAddEle: ['Físico, todo elemento', '%'],
	bAddSize: ['Físico, todo tamanho', '%'], bMatk: ['MATK', ''], bMagicAddEle: ['Mágico, todo elemento', '%'], bMagicAddSize: ['Mágico, todo tamanho', '%'], bSPrecovRate: ['Recuperação de SP', '%'], bHPlus: ['H.Plus', ''],
};
const TRAIT = { bPow: 0, bSta: 1, bWis: 2, bSpl: 3, bCon: 4, bCrt: 5 };
const habilidade = s => s.replace(/^[A-Z]+_/, '').replace(/_ATK2?$/, '').toLowerCase().replace(/(^|_)(\w)/g, (_m, a, b) => (a ? ' ' : '') + b.toUpperCase());
/** Lê o script do encantamento (atribuição, if, bonus e bonus2; só contas). A divisão é inteira, como no servidor. -> [[bônus, alvo, valor]] */
export function avalia(script, ctx) {
	const t = script.match(/\.@\w+|"[^"]*"|\d+|\w+|>=|<=|==|!=|&&|\|\||[-+*/%(){},;=<>!]/g) || [], vars = {}, out = [];
	let i = 0;
	const at = x => t[i] === x && ++i, quer = x => { if (!at(x)) throw Error(`script: esperava ${x} em ${t.slice(i, i + 4).join(' ')}`); };
	const FN = { getrefine: () => ctx.r, getenchantgrade: () => ctx.g, readparam: a => ctx.trait[TRAIT[a]] || 0 }, GR = { ENCHANTGRADE_D: 1, ENCHANTGRADE_C: 2, ENCHANTGRADE_B: 3, ENCHANTGRADE_A: 4 };
	const OP = [['||'], ['&&'], ['>=', '<=', '==', '!=', '<', '>'], ['+', '-'], ['*', '/', '%']];
	const faz = { '||': (a, b) => +(a || b), '&&': (a, b) => +(a && b), '>=': (a, b) => +(a >= b), '<=': (a, b) => +(a <= b), '==': (a, b) => +(a === b), '!=': (a, b) => +(a !== b), '<': (a, b) => +(a < b), '>': (a, b) => +(a > b), '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b, '/': (a, b) => Math.trunc(a / b), '%': (a, b) => a % b };
	const um = () => {
		const x = t[i++];
		if (x === '(') { const y = conta(0); quer(')'); return y; }
		if (x === '-') return -um();
		if (x === '!') return +!um();
		if (/^\d/.test(x)) return +x;
		if (x[0] === '"') return x.slice(1, -1);
		if (x.startsWith('.@')) return vars[x] || 0;
		if (x in FN) { quer('('); const a = t[i] === ')' ? '' : t[i++]; quer(')'); return FN[x](a); }
		return x in GR ? GR[x] : x;   // constante: o nome do alvo (Ele_All, Size_All)
	};
	const conta = n => { if (n === OP.length) return um(); let a = conta(n + 1); while (OP[n].includes(t[i])) { const o = t[i++]; a = faz[o](a, conta(n + 1)); } return a; };
	const pula = () => { if (at('{')) { for (let d = 1; d;) { const x = t[i++]; d += x === '{' ? 1 : x === '}' ? -1 : 0; } } else if (at('if')) { par(); pula(); senao(true); } else while (t[i++] !== ';'); };
	const par = () => { quer('('); for (let d = 1; d;) { const x = t[i++]; d += x === '(' ? 1 : x === ')' ? -1 : 0; } };
	const senao = ja => { if (at('else')) (ja ? pula : linha)(); };
	const linha = () => {
		if (at('{')) { while (!at('}')) linha(); return; }
		if (at('if')) { quer('('); const c = conta(0); quer(')'); if (c) linha(); else pula(); senao(!!c); return; }
		const x = t[i++];
		if (x.startsWith('.@')) { quer('='); vars[x] = conta(0); } else { const k = t[i++], a = []; while (at(',')) a.push(conta(0)); out.push([k, a.length > 1 ? a[0] : '', a[a.length - 1]]); }
		quer(';');
	};
	while (i < t.length) linha();
	return out;
}
export function efeitos(f, n, { r = 0, g = 0 } = {}) {
	if (achado(f)) return [];   // é texto: FAMS[f].e
	const soma = new Map(), skills = new Map();
	for (const [k, alvo, val] of avalia(FAMS[f].s[n - 1], { r, g, trait: st?.trait || [] })) {
		if (k === 'bSkillAtk') skills.set(alvo, (skills.get(alvo) || 0) + val);   // a skill e os golpes internos dela têm o mesmo nome: vale uma linha só
		else { const [nome, un] = ROT[k] || [k, '']; const c = nome + un, old = soma.get(c); soma.set(c, [nome, (old?.[1] || 0) + val, un]); }
	}
	for (const [s, val] of skills) soma.set(`s${habilidade(s)}`, [habilidade(s), val, '%']);
	return [...soma.values()].filter(x => x[1]);
}
export const longe = () => !!st?.npc.on && !st.npc.ok;

const T = {
	get cat() { return cat; }, get st() { return st; }, get rev() { return rev; },
	setTransport, ask, gastar, load, onChange, catalogChanged, forget, prefs, v, teto, sup, skill, achado, unico, ACHADOS, jaAchou, nomeN, curto, passo, especial, aceita, nome, custo, have, falta, abismo, origem, vestidas, soltas, de, espacos, livre, saem, cheia, guardados, tem, eq, golpe, avalia, efeitos, longe, nivelDe,
};
export default T;
