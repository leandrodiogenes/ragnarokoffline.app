/**
 * ScriptDesc — do Script do item (ou do combo) para as linhas da descrição, no padrão das descrições oficiais (em inglês, como o
 * resto do texto do item) e com os cabeçalhos que o ItemTooltip reconhece (os do DescModels: "Refine Level +N:", "For each N
 * Refine Levels:", "[Grade C]:", "When equipped with ...", "Refine Level of X is +N or higher:").
 *
 * Usado em dois lugares (uma fonte só, #920):
 * - no jogo, pelo "Gerar descrição" da aba Bônus e pelo bloco sugerido dos Combos (Editor de itens);
 * - em massa, pelo scripts/item_catalog.py (via scripts/script_desc.mjs, no Node), para todo item sem descrição.
 * Por isso este arquivo NÃO importa nada e não toca em DOM.
 *
 *   import ScriptDesc from './ScriptDesc.js';
 *   const { lines, skipped } = ScriptDesc.generate(script, opts);
 *     lines    texto pronto; blocos separados pela linha "_______________________"
 *     skipped  comandos do script sem tradução (a janela mostra; nunca vira texto inventado)
 *   opts (todos opcionais):
 *     skillNames(aegis) → nome da skill        itemNames(idOuAegis) → nome do item        mobNames(id) → nome do monstro
 *     self: ['EQI_HAND_R']     encaixes do próprio item: getequiprefinerycnt(EQI_HAND_R) vale como getrefine()
 *     slots: { EQI_ARMOR: 'Nome da peça' }   peças do conjunto por encaixe (script de combo)
 *     setSlots: 2              quantas peças o conjunto tem (para "Total Refine Level of entire set")
 *
 * Como funciona: o script é LIDO de verdade (if/else, variáveis, contas). Cada valor é uma soma de parcelas com condição
 * ("+5 se refino >= 7") e unidade ("+2 a cada 3 refinos"), então acumuladores (.@a += 5 dentro de um if) e contas
 * (5*(getrefine()/2)) viram os blocos certos. O que não dá para entender vai inteiro para `skipped`.
 */

const LINE = '_______________________';
const C = (hex, t) => `^${hex}${t}^000000`;
const lc = s => String(s).toLowerCase();

// ------------------------------------------------------------------ leitura do script

const LEX = /\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/|("(?:[^"\\]|\\[\s\S])*")|(0x[0-9a-fA-F]+|\d+)|([.@$#']*[A-Za-z_][A-Za-z0-9_]*\$?)|(>=|<=|==|!=|&&|\|\||\+=|-=|\*=|\/=|\+\+|--|<<|>>|[-+*\/%<>=!&|^~?:;,(){}\[\]])/y;

function lex(src) {
	const out = [];
	LEX.lastIndex = 0;
	let m, at = 0;
	while (at < src.length && (m = LEX.exec(src))) {
		if (m[1] !== undefined) out.push({ t: 'str', v: m[1].slice(1, -1).replace(/\\(.)/g, '$1'), a: at, b: LEX.lastIndex });
		else if (m[2] !== undefined) out.push({ t: 'num', v: Number(m[2]), a: at, b: LEX.lastIndex });
		else if (m[3] !== undefined) out.push({ t: 'id', v: m[3], a: at, b: LEX.lastIndex });
		else if (m[4] !== undefined) out.push({ t: 'op', v: m[4], a: at, b: LEX.lastIndex });
		at = LEX.lastIndex;
	}
	if (at < src.length) throw new Error('lex');
	return out;
}

class Unsupported extends Error {}
const no = why => { throw new Unsupported(why); };

function parse(src) {
	const tk = lex(src);
	let p = 0;
	const peek = (v, k = 0) => tk[p + k] && tk[p + k].t === 'op' && tk[p + k].v === v;
	const eat = v => (peek(v) ? (p++, true) : false);
	const need = v => { if (!eat(v)) no(`esperava ${v}`); };
	const BIN = [['||'], ['&&'], ['|'], ['^'], ['&'], ['==', '!='], ['<', '>', '<=', '>='], ['<<', '>>'], ['+', '-'], ['*', '/', '%']];
	function expr() {
		const c = bin(0);
		if (!eat('?')) return c;
		const a = expr();
		need(':');
		return { k: 'tern', c, a, b: expr() };
	}
	function bin(level) {
		if (level === BIN.length) return unary();
		let l = bin(level + 1);
		for (;;) {
			const t = tk[p];
			if (!t || t.t !== 'op' || !BIN[level].includes(t.v)) return l;
			p++;
			l = { k: 'bin', op: t.v, l, r: bin(level + 1) };
		}
	}
	function unary() {
		if (eat('-')) return { k: 'un', op: '-', e: unary() };
		if (eat('!')) return { k: 'un', op: '!', e: unary() };
		if (eat('+')) return unary();
		if (eat('(')) { const e = expr(); need(')'); return e; }
		const t = tk[p++];
		if (!t) no('fim');
		if (t.t === 'num') return { k: 'num', v: t.v };
		if (t.t === 'str') return { k: 'str', v: t.v };
		if (t.t !== 'id') no(`símbolo ${t.v}`);
		if (peek('(')) {
			p++;
			const args = [];
			if (!eat(')')) { do args.push(expr()); while (eat(',')); need(')'); }
			return { k: 'call', n: t.v, args };
		}
		if (peek('[')) no('array');
		return { k: 'id', v: t.v };
	}
	const ASSIGN = ['=', '+=', '-=', '*=', '/='];
	function inner() {
		if (eat('{')) { const list = []; while (!peek('}')) { if (p >= tk.length) no('}'); list.push(stmt()); } p++; return { k: 'block', list }; }
		if (eat(';')) return { k: 'block', list: [] };
		const t = tk[p];
		if (!t) no('fim');
		if (t.t !== 'id') no(`símbolo ${t.v}`);
		if (t.v === 'if') {
			p++; need('(');
			const c = expr(); need(')');
			const a = stmt();
			let b = null;
			if (tk[p] && tk[p].t === 'id' && tk[p].v === 'else') { p++; b = stmt(); }
			return { k: 'if', c, a, b };
		}
		if (/^(switch|for|while|do|function|case|default|break|goto|callsub|callfunc|return)$/.test(t.v)) no(t.v);
		const n = tk[p + 1];
		if (n && n.t === 'op' && ASSIGN.includes(n.v)) { p += 2; const e = expr(); need(';'); return { k: 'set', v: t.v, op: n.v, e }; }
		if (n && n.t === 'op' && (n.v === '++' || n.v === '--')) { p += 2; need(';'); return { k: 'set', v: t.v, op: n.v === '++' ? '+=' : '-=', e: { k: 'num', v: 1 } }; }
		p++;
		if (t.v === 'set' || t.v === 'setd') {
			const paren = eat('(');
			const v = tk[p++];
			if (!v || v.t !== 'id') no('set');
			need(',');
			const e = expr();
			if (paren) need(')');
			need(';');
			return { k: 'set', v: v.v, op: '=', e };
		}
		const args = [];
		const save = p;
		if (peek('(')) {   // "cmd(a, b);" e "cmd (a+b)*2, c;" começam igual: tenta o primeiro, volta se não fechar em ";"
			try {
				p++;
				if (!eat(')')) { do args.push(expr()); while (eat(',')); need(')'); }
				need(';');
				return { k: 'cmd', n: t.v, args };
			} catch (e) { if (!(e instanceof Unsupported)) throw e; p = save; args.length = 0; }
		}
		if (!eat(';')) { do args.push(expr()); while (eat(',')); need(';'); }
		return { k: 'cmd', n: t.v, args };
	}
	/** Um comando; o que não dá para ler vira { k: 'raw' } com o texto original (até o ";" ou o bloco inteiro). */
	function stmt() {
		const start = p;
		try {
			const s = inner();
			s.src = src.slice(tk[start].a, tk[p - 1].b);
			return s;
		} catch (e) {
			if (!(e instanceof Unsupported)) throw e;
			p = start;
			let depth = 0, seen = false;
			while (p < tk.length) {
				const t = tk[p++];
				if (t.t !== 'op') continue;
				if (t.v === '{' || t.v === '(') depth++;
				else if (t.v === ')') depth--;
				else if (t.v === '}') { depth--; if (depth <= 0 && seen) { if (tk[p] && tk[p].t === 'id' && tk[p].v === 'else') continue; break; } }
				else if (t.v === ';' && depth <= 0) { if (tk[p] && tk[p].t === 'id' && tk[p].v === 'else') continue; break; }
				if (t.v === '{') seen = true;
			}
			return { k: 'raw', src: src.slice(tk[start].a, tk[Math.min(p, tk.length) - 1].b) };
		}
	}
	const list = [];
	while (p < tk.length) {
		if (peek('}')) { p++; continue; }
		list.push(stmt());
	}
	return list;
}

// ------------------------------------------------------------------ valores simbólicos
// lin: { terms: [{ g: [átomos], c: número, u: null | { d, per, above }, cap }] }

const GRADE = { ENCHANTGRADE_NONE: 0, ENCHANTGRADE_D: 1, ENCHANTGRADE_C: 2, ENCHANTGRADE_B: 3, ENCHANTGRADE_A: 4 };
const GRADE_NAME = ['', 'D', 'C', 'B', 'A'];
const STATS = { bstr: 'STR', bagi: 'AGI', bvit: 'VIT', bint: 'INT', bdex: 'DEX', bluk: 'LUK', bpow: 'POW', bsta: 'STA', bwis: 'WIS', bspl: 'SPL', bcon: 'CON', bcrt: 'CRT' };
const SLOT_LABEL = { EQI_HEAD_TOP: 'Upper Headgear', EQI_HEAD_MID: 'Middle Headgear', EQI_HEAD_LOW: 'Lower Headgear', EQI_ARMOR: 'Armor', EQI_HAND_R: 'Weapon',
	EQI_HAND_L: 'Shield', EQI_GARMENT: 'Garment', EQI_SHOES: 'Shoes', EQI_ACC_R: 'Accessory (Right)', EQI_ACC_L: 'Accessory (Left)',
	EQI_SHADOW_ARMOR: 'Shadow Armor', EQI_SHADOW_WEAPON: 'Shadow Weapon', EQI_SHADOW_SHIELD: 'Shadow Shield', EQI_SHADOW_SHOES: 'Shadow Shoes',
	EQI_SHADOW_ACC_R: 'Shadow Earring', EQI_SHADOW_ACC_L: 'Shadow Pendant', EQI_COSTUME_HEAD_TOP: 'Costume Upper Headgear', EQI_COSTUME_HEAD_MID: 'Costume Middle Headgear',
	EQI_COSTUME_HEAD_LOW: 'Costume Lower Headgear', EQI_COSTUME_GARMENT: 'Costume Garment' };

const num = n => ({ terms: n ? [{ g: [], c: n, u: null }] : [] });
const dim = d => ({ terms: [{ g: [], c: 1, u: { d, per: 1, above: 0 } }] });
const isLin = v => v && Array.isArray(v.terms);
const constOf = v => (isLin(v) && v.terms.every(t => !t.u && !t.g.length) ? v.terms.reduce((s, t) => s + t.c, 0) : null);
const pureDim = v => (isLin(v) && v.terms.length === 1 && !v.terms[0].g.length && v.terms[0].u && v.terms[0].c === 1 && v.terms[0].u.per === 1 && !v.terms[0].u.above && v.terms[0].cap === undefined ? v.terms[0].u.d : null);
/** Soma de refinos de peças diferentes ("getequiprefinerycnt(A)+getequiprefinerycnt(B)") → dimensão "refsum:A+B". */
function sumDim(v) {
	const d = pureDim(v);
	if (d) return d;
	if (!isLin(v) || v.terms.length < 2) return null;
	const slots = [], stats = [];
	for (const t of v.terms) {
		if (t.g.length || !t.u || t.c !== 1 || t.u.per !== 1 || t.u.above || t.cap !== undefined) return null;
		if (/^refine/.test(t.u.d)) slots.push(t.u.d === 'refine' ? 'self' : t.u.d.slice(7));
		else if (/^stat:/.test(t.u.d)) stats.push(t.u.d.slice(5));
		else return null;
	}
	if (slots.length && stats.length) return null;
	return slots.length ? `refsum:${slots.sort().join('+')}` : `statsum:${stats.join('+')}`;
}

function run(src, opts) {
	const self = new Set(opts.self || []);
	const env = new Map(), bad = new Set();
	const out = [], skipped = [];
	const slotDim = (kind, e) => {
		if (!e) return kind;
		if (e.k !== 'id') no('encaixe');
		return self.has(e.v) ? kind : `${kind}:${e.v}`;
	};

	function val(e) {
		switch (e.k) {
			case 'num': return num(e.v);
			case 'str': return { s: e.v };
			case 'id': {
				if (/^[.@$#']/.test(e.v)) { if (bad.has(e.v)) no(`variável ${e.v}`); return env.get(e.v) || num(0); }
				if (e.v === 'BaseLevel') return dim('blv');
				if (e.v === 'JobLevel') return dim('jlv');
				if (e.v in GRADE) return num(GRADE[e.v]);
				return { id: e.v };
			}
			case 'un': {
				if (e.op === '!') no('!');
				const v = val(e.e);
				if (!isLin(v)) no('-');
				return { terms: v.terms.map(t => ({ ...t, c: -t.c })) };
			}
			case 'tern': {
				const g = cond(e.c), a = val(e.a), b = val(e.b);
				if (g === true) return a;
				if (g === false) return b;
				if (!isLin(a) || !isLin(b)) no('?:');
				const ca = constOf(a), cb = constOf(b);
				if (ca !== null && cb !== null) return { terms: [...num(cb).terms, ...(ca - cb ? [{ g, c: ca - cb, u: null }] : [])] };
				const bg = ca !== null ? under(b, g) : null;
				if (bg !== null) return { terms: [...b.terms, ...(ca - bg ? [{ g, c: ca - bg, u: null }] : [])] };
				const ng = negate(g);
				return { terms: [...a.terms.map(t => ({ ...t, g: [...g, ...t.g] })), ...b.terms.map(t => ({ ...t, g: [...ng, ...t.g] }))] };
			}
			case 'call': return call(e);
			case 'bin': return arith(e);
			default: return no(e.k);
		}
	}
	/** Quanto vale `v` quando a condição `g` é verdade; null se não dá para saber. */
	function under(v, g) {
		let sum = 0;
		for (const t of v.terms) {
			if (t.u) return null;
			let keep = true;
			for (const a of t.g) {
				if (a.text !== undefined) return null;
				const same = g.filter(x => x.d === a.d);
				if (!same.length) return null;
				const lo = Math.max(...same.map(x => x.lo)), hi = Math.min(...same.map(x => x.hi));
				if (lo >= a.lo && hi <= a.hi) continue;      // g garante o átomo
				if (hi < a.lo || lo > a.hi) { keep = false; break; }   // g exclui o átomo
				return null;
			}
			if (keep) sum += t.c;
		}
		return sum;
	}
	function call(e) {
		const a = e.args;
		switch (e.n) {
			case 'getitempos': return { id: '@pos' };
			case 'getiteminfo':
				if (a[0] && a[0].k === 'call' && a[0].n === 'getequipid' && a[1] && /^ITEMINFO_(SUBTYPE|VIEW)$/.test(a[1].v || '')) return { id: '@wtype' };
				return no('getiteminfo');
			case 'getrefine': return dim('refine');
			case 'getequiprefinerycnt': return dim(slotDim('refine', a[0]));
			case 'getenchantgrade': return dim(slotDim('grade', a[0]));
			case 'readparam': {
				if (!a[0] || a[0].k !== 'id') no('readparam');
				if (a[0].v === 'BaseLevel') return dim('blv');
				if (a[0].v === 'JobLevel') return dim('jlv');
				if (!STATS[lc(a[0].v)]) no('readparam');
				return dim(`stat:${STATS[lc(a[0].v)]}`);
			}
			case 'getskilllv': {
				if (!a[0] || (a[0].k !== 'str' && a[0].k !== 'id')) no('getskilllv');
				return dim(`skill:${a[0].v}`);
			}
			case 'min': case 'max': {
				if (a.length !== 2) no(e.n);
				let x = val(a[0]), y = val(a[1]);
				let cx = constOf(x), cy = constOf(y);
				if (cx !== null && cy !== null) return num(e.n === 'min' ? Math.min(cx, cy) : Math.max(cx, cy));
				if (cx !== null) { [x, y] = [y, x]; [cx, cy] = [cy, cx]; }
				if (cy === null || !isLin(x)) no(e.n);
				if (e.n === 'max') { if (cy <= 0) return x; no('max'); }
				const sd = x.terms.length > 1 ? sumDim(x) : null;
				if (sd) return { terms: [{ g: [], c: 1, u: { d: sd, per: 1, above: 0 }, cap: cy }] };
				if (x.terms.length !== 1 || !x.terms[0].u) no('min');
				return { terms: [{ ...x.terms[0], cap: cy }] };
			}
			default: return no(`${e.n}()`);
		}
	}
	function arith(e) {
		if (!'+-*/%'.includes(e.op) || e.op.length !== 1) no(e.op);
		const l = val(e.l), r = val(e.r);
		if (!isLin(l) || !isLin(r)) no('conta');
		const cl = constOf(l), cr = constOf(r);
		if (cl !== null && cr !== null) {
			if ((e.op === '/' || e.op === '%') && !cr) no('/0');
			return num(e.op === '+' ? cl + cr : e.op === '-' ? cl - cr : e.op === '*' ? cl * cr : e.op === '/' ? Math.trunc(cl / cr) : cl % cr);
		}
		if (e.op === '+') return { terms: [...l.terms, ...r.terms] };
		if (e.op === '-') {
			const d = pureDim(l);   // "nível - 100": conta só o que passa de 100
			if (d && cr !== null && cr > 0) return { terms: [{ g: [], c: 1, u: { d, per: 1, above: cr } }] };
			return { terms: [...l.terms, ...r.terms.map(t => ({ ...t, c: -t.c }))] };
		}
		if (e.op === '*') {
			const [k, x] = cl !== null ? [cl, r] : cr !== null ? [cr, l] : no('*');
			return { terms: x.terms.map(t => ({ ...t, c: t.c * k, cap: t.cap === undefined ? undefined : t.cap * k })) };
		}
		if (e.op === '/' && cr !== null && cr > 0) {
			const t = l.terms.length === 1 ? l.terms[0] : null;
			if (t && t.u && Math.abs(t.c) === 1)
				return { terms: [{ ...t, u: { ...t.u, per: t.u.per * cr }, cap: t.cap === undefined ? undefined : Math.trunc(t.cap / cr) }] };
			const d = sumDim(l);
			if (d) return { terms: [{ g: [], c: 1, u: { d, per: cr, above: 0 } }] };
		}
		return no(e.op);
	}

	// ---- condições: lista de átomos (E). Átomo: { d, lo, hi } (faixa numa dimensão) ou { text, not }.
	const INF = 1e9;
	function cmp(d, op, n) {
		switch (op) {
			case '>=': return { d, lo: n, hi: INF };
			case '>': return { d, lo: n + 1, hi: INF };
			case '<=': return { d, lo: -INF, hi: n };
			case '<': return { d, lo: -INF, hi: n - 1 };
			case '==': return { d, lo: n, hi: n };
			default: return no(op);
		}
	}
	const FLIP = { '>=': '<=', '>': '<', '<=': '>=', '<': '>', '==': '==' };
	function negate(g) {
		if (g.length !== 1) no('senão de condição composta');
		const a = g[0];
		if (a.text !== undefined) { if (a.not === undefined) no('senão'); return [{ text: a.not, not: a.text }]; }
		if (a.lo === a.hi) no('senão de ==');
		return [a.hi === INF ? { d: a.d, lo: -INF, hi: a.lo - 1 } : a.lo === -INF ? { d: a.d, lo: a.hi + 1, hi: INF } : no('senão de faixa')];
	}
	/** → true | false | [átomos] */
	function cond(e) {
		if (e.k === 'bin' && e.op === '&&' && textCond(e)) return [textCond(e)];
		if (e.k === 'bin' && e.op === '&&') {
			const a = cond(e.l), b = cond(e.r);
			if (a === false || b === false) return false;
			return a === true ? b : b === true ? a : [...a, ...b];
		}
		const t = textCond(e);
		if (t) return [t];
		if (e.k === 'bin' && e.op === '||') {
			const a = cond(e.l), b = cond(e.r);
			if (a === true || b === true) return true;
			if (a === false) return b;
			if (b === false) return a;
			const ha = head(a, true), hb = head(b, true);
			const pre = 'When equipped with ';
			return [{ text: ha.startsWith(pre) && hb.startsWith(pre) ? `${ha} or ${hb.slice(pre.length)}` : `${ha} or ${hb}` }];
		}
		if (e.k === 'un' && e.op === '!') { const g = cond(e.e); return g === true ? false : g === false ? true : negate(g); }
		if (e.k === 'bin' && FLIP[e.op]) {
			let l = val(e.l), r = val(e.r), op = e.op;
			if (l.id !== undefined && r.id !== undefined) {
				if (op !== '==') no('comparação');
				if (l.id === '@wtype' && /^W_/.test(r.id)) return [{ text: `When equipped with ${C('0000FF', weaponName(r.id))}` }];
				if (l.id === '@pos' && POSITION[r.id]) return [{ text: `When equipped ${POSITION[r.id]}` }];
				no('comparação');
			}
			if (constOf(l) !== null && constOf(r) === null) { [l, r] = [r, l]; op = FLIP[op]; }
			const n = constOf(r);
			if (n === null) no('comparação');
			const cl = constOf(l);
			if (cl !== null) return op === '>=' ? cl >= n : op === '>' ? cl > n : op === '<=' ? cl <= n : op === '<' ? cl < n : cl === n;
			const d = sumDim(l);
			if (!d) no('comparação');
			return [cmp(d, op, n)];
		}
		const v = val(e);   // "if (getskilllv(X))", "if (.@r)"
		const c = constOf(v);
		if (c !== null) return c !== 0;
		const d = pureDim(v);
		if (!d) no('condição');
		return [{ d, lo: 1, hi: INF }];
	}
	/** Condições que não são número: classe, tipo de arma, item vestido. */
	function textCond(e) {
		const ids = [], ops = new Set(), calls = new Set();
		(function walk(x) {
			if (!x) return;
			if (x.k === 'id') ids.push(x.v);
			if (x.k === 'bin') { ops.add(x.op); walk(x.l); walk(x.r); }
			if (x.k === 'un') { ops.add(x.op); walk(x.e); }
			if (x.k === 'tern') ops.add('?');
			if (x.k === 'call') { calls.add(x.n); x.args.forEach(walk); }
		})(e);
		const plain = [...ops].every(o => ['==', '&', '||', '&&'].includes(o));
		const jobs = ids.filter(i => /^(Job_|EAJ_)/i.test(i) && !/^EAJL_/.test(i) && !/MASK$/.test(i));
		const tiers = ids.filter(i => /^EAJL_/.test(i));
		if ((jobs.length || tiers.length) && plain && (ops.has('==') || !jobs.length) && (!ops.has('&&') || (tiers.length === 1 && !ops.has('||')) || (tiers.length === 1 && e.k === 'bin' && e.op === '&&'))
			&& ids.every(i => /^(Job_|EAJ_|EAJL_|BaseJob$|BaseClass$|Class$)/i.test(i)) && [...calls].every(c => c === 'eaclass') && tiers.length <= 1 && (tiers.length || !ops.has('&&'))) {
			const tier = tiers[0];
			if (tier && !TIER[tier]) no('classe');
			const names = [...new Set(jobs.map(j => jobName(j, tier)))];
			const who = names.length ? joinOr(names.map(n => C('0000FF', n))) : C('0000FF', TIER[tier]);
			return { text: `When equipped by ${who}`, not: jobs.length && !tier ? 'When equipped by other classes' : undefined };
		}
		if (e.k === 'bin' && e.op === '==' && e.l.k === 'call' && e.l.n === 'getequipid' && e.r.k === 'num')
			return { text: `When equipped with ${C('990099', itemName(e.r.v))}` };
		if (e.k === 'call' && e.n === 'isequipped' && e.args.length && e.args.every(a => a.k === 'num'))
			return { text: `When equipped with ${joinAnd(e.args.map(a => C('990099', itemName(a.v))))}` };
		if (e.k === 'call' && e.n === 'ismounting' && !e.args.length) return { text: 'While mounted', not: 'While not mounted' };
		return null;
	}

	// ---- nomes
	const skillName = s => (opts.skillNames && opts.skillNames(String(s))) || String(s).replace(/^[A-Z0-9]+_/, '').toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
	const itemName = s => (opts.itemNames && opts.itemNames(s)) || String(s).replace(/_/g, ' ');
	const mobName = s => (opts.mobNames && opts.mobNames(s)) || `monster #${s}`;
	const slotName = s => (opts.slots && opts.slots[s] ? C('990099', opts.slots[s]) : SLOT_LABEL[s] || s);

	// ---- cabeçalhos
	function piece(d, lo, hi) {
		const [kind, arg] = d.split(/:(.*)/s);
		const B = t => C('0000FF', t);
		if (kind === 'refine' && !arg) return lo > -INF && hi < INF ? (lo === hi ? `${B('Refine Level')} is ${B(`+${lo}`)}` : `${B(`Refine Level +${lo}`)} to ${B(`+${hi}`)}`) : lo > -INF ? B(`Refine Level +${lo}`) : `${B('Refine Level')} is ${B(`+${hi} or lower`)}`;
		if (kind === 'refine') return `${B('Refine Level')} of ${slotName(arg)} is ${lo > -INF && hi < INF ? B(lo === hi ? `+${lo}` : `+${lo} to +${hi}`) : lo > -INF ? B(`+${lo} or higher`) : B(`+${hi} or lower`)}`;
		if (kind === 'refsum') {
			const slots = arg.split('+');
			const who = opts.setSlots && slots.length >= opts.setSlots ? 'entire set' : joinAnd(slots.map(s => (s === 'self' ? 'this item' : slotName(s))));
			return lo > -INF ? `${B(`Total Refine Level of ${who}`)} at least ${B(`+${lo}`)}` : `${B(`Total Refine Level of ${who}`)} is ${B(`+${hi} or lower`)}`;
		}
		if (kind === 'grade' && !arg) return lo > 0 && hi === INF && GRADE_NAME[lo] ? `[Grade ${GRADE_NAME[lo]}]` : lo === hi && GRADE_NAME[lo] ? `[Grade ${GRADE_NAME[lo]}] only` : no('grau');
		if (kind === 'grade') return lo > 0 && hi === INF && GRADE_NAME[lo] ? `If the ${slotName(arg)}'s Grade is ${C('CC3D3D', GRADE_NAME[lo])} or higher` : no('grau');
		const range = (what, pre = '') => (lo > -INF && hi < INF ? (lo === hi ? `${what} is ${pre}${B(lo)}` : `${what} ${pre}${B(lo)} to ${pre}${B(hi)}`) : lo > -INF ? `${what} at least ${pre}${B(lo)}` : `${what} ${pre}${B(hi)} or lower`);
		if (kind === 'blv') return range(C('CC6600', 'Base Level'));
		if (kind === 'jlv') return range(C('CC6600', 'Job Level'));
		if (kind === 'stat') return range(`Base ${C('CC6600', arg)}`);
		if (kind === 'statsum') return range(`Total Base ${C('CC6600', joinAnd(arg.split('+')))}`);
		if (kind === 'skill') {
			const s = C('009900', skillName(arg));
			if (hi <= 0) return `If ${s} is not learned`;
			if (lo <= 1 && hi === INF) return `If ${s} is learned`;
			return lo === hi ? `If ${s} is learned at Level ${lo}` : hi === INF ? `If ${s} is learned at Level ${lo} or higher` : lo <= 1 ? `If ${s} is learned at Level ${hi} or lower` : `If ${s} is learned at Level ${lo} to ${hi}`;
		}
		return no(`dimensão ${d}`);
	}
	/** Átomos → cabeçalho (sem os dois-pontos). Junta as faixas da mesma dimensão. null = condição impossível. */
	function head(g, inline) {
		const dims = new Map(), parts = [];
		for (const a of g) {
			if (a.text !== undefined) { if (!parts.includes(a.text)) parts.push(a.text); continue; }
			const cur = dims.get(a.d) || { lo: -INF, hi: INF };
			dims.set(a.d, { lo: Math.max(cur.lo, a.lo), hi: Math.min(cur.hi, a.hi) });
		}
		const nums = [];
		for (const [d, { lo, hi }] of dims) {
			if (lo > hi) return null;
			if (lo <= 0 && hi === INF) continue;   // sempre verdade
			nums.push(piece(d, lo, hi));
		}
		const all = [...parts, ...nums];
		return inline ? all.join(' and ') : all.join(' and ');
	}
	function rank(g) {
		let best = 0, lo = 0;
		for (const a of g) {
			const k = a.text !== undefined ? 7 : /^refine$/.test(a.d) ? 2 : /^grade$/.test(a.d) ? 3 : /^(blv|jlv)/.test(a.d) ? 4 : /^stat/.test(a.d) ? 5 : /^skill/.test(a.d) ? 6 : /^grade:/.test(a.d) ? 9 : 8;
			if (k > best) best = k;
			if (a.d && a.lo > -INF) lo = Math.max(lo, a.lo);
		}
		return best * 1000 + Math.min(lo, 999);
	}
	const refs = n => (n > 1 ? `${n} Refine Levels` : 'Refine Level');
	function unitHead(u) {
		const [kind, arg] = u.d.split(/:(.*)/s);
		const B = t => C('0000FF', t);
		if (kind === 'refine' && !arg) return B(`For each ${refs(u.per)}${u.above ? ` above +${u.above}` : ''}`);
		if (kind === 'refine') return `${B(`For each ${refs(u.per)}`)} of ${slotName(arg)}${u.above ? ` above ${B(`+${u.above}`)}` : ''}`;
		if (kind === 'refsum') {
			const slots = arg.split('+');
			return opts.setSlots && slots.length >= opts.setSlots ? B(`For each ${refs(u.per)} of entire set`) : `${B(`For each ${refs(u.per)}`)} of ${joinAnd(slots.map(s => (s === 'self' ? 'this item' : slotName(s))))} combined`;
		}
		if (kind === 'blv' || kind === 'jlv') return `For each ${B(u.per)} ${C('CC6600', kind === 'blv' ? 'Base Level' : 'Job Level')}${u.above ? ` above ${B(u.above)}` : ''}`;
		if (kind === 'stat') return `For each ${C('CC6600', u.per)} Base ${C('CC6600', arg)}${u.above ? ` above ${B(u.above)}` : ''}`;
		if (kind === 'statsum') return `For each ${C('CC6600', u.per)} Total Base ${C('CC6600', joinAnd(arg.split('+')))}`;
		if (kind === 'skill') return `For each ${u.per > 1 ? `${u.per} Levels` : 'Level'} of ${C('009900', skillName(arg))}`;
		return no('unidade');
	}
	function capText(t) {
		const [kind] = t.u.d.split(':');
		const count = Math.floor(Math.abs(t.cap) / Math.abs(t.c || 1));
		const at = t.u.above + t.u.per * count;
		if (kind === 'refine' || kind === 'refsum') return `(up to +${at} Refine Level)`;
		if (kind === 'blv') return `(Up to Base Level ${at})`;
		if (kind === 'jlv') return `(Up to Job Level ${at})`;
		return `(up to ${count} times)`;
	}

	// ---- execução
	const assigned = (s, set = new Set()) => {
		if (!s) return set;
		if (s.k === 'set') set.add(s.v);
		if (s.k === 'block') s.list.forEach(x => assigned(x, set));
		if (s.k === 'if') { assigned(s.a, set); assigned(s.b, set); }
		if (s.k === 'raw') for (const m of s.src.matchAll(/([.@$#']+[A-Za-z_]\w*\$?)\s*(?:[-+*\/]?=(?!=)|\+\+|--)/g)) set.add(m[1]);
		return set;
	};
	const skip = s => { skipped.push(s.src.replace(/\s+/g, ' ').trim()); assigned(s).forEach(v => bad.add(v)); };

	function exec(s, path) {
		if (s.k === 'raw') return skip(s);
		if (s.k === 'block') return s.list.forEach(x => exec(x, path));
		try {
			if (s.k === 'if') {
				const g = cond(s.c);
				if (g === true) return exec(s.a, path);
				if (g === false) return s.b ? exec(s.b, path) : undefined;
				if (head([...path, ...g]) === null) return s.b ? exec(s.b, path) : undefined;
				let ng = null;
				if (s.b) { try { ng = negate(g); } catch (e) { if (!(e instanceof Unsupported)) throw e; return skip(s); } }
				exec(s.a, [...path, ...g]);
				if (s.b) exec(s.b, [...path, ...ng]);
				return undefined;
			}
			if (s.k === 'set') {
				const v = val(s.e);
				if (/\$$/.test(s.v)) return undefined;
				if (!isLin(v)) { if (s.op !== '=') no('atribuição'); env.set(s.v, v); return undefined; }
				if (s.op === '=' && !env.has(s.v)) { env.set(s.v, v); return undefined; }   // variável nova: vale dali em diante
				const old = env.get(s.v) || num(0);
				if (!isLin(old)) no('atribuição');
				const guarded = v.terms.map(t => ({ ...t, g: [...path, ...t.g] }));
				if (s.op === '+=') env.set(s.v, { terms: [...old.terms, ...guarded] });
				else if (s.op === '-=') env.set(s.v, { terms: [...old.terms, ...guarded.map(t => ({ ...t, c: -t.c }))] });
				else if (s.op === '=') {
					if (!path.length) env.set(s.v, v);
					else {
						const co = constOf(old), cn = constOf(v);
						if (co === null || cn === null) no('atribuição condicional');
						env.set(s.v, { terms: [...old.terms, ...(cn - co ? [{ g: path, c: cn - co, u: null }] : [])] });
					}
				} else {
					const k = constOf(v), co = constOf(old);
					if (k === null || co === null || path.length) no(s.op);
					env.set(s.v, num(s.op === '*=' ? co * k : Math.trunc(co / (k || 1))));
				}
				return undefined;
			}
			if (s.k === 'cmd') return command(s, path);
		} catch (e) {
			if (!(e instanceof Unsupported)) throw e;
			skip(s);
		}
		return undefined;
	}

	const QUIET = /^(hateffect|specialeffect2?|setfont|end|close|showscript|skilleffect|misceffect|sc_end|sc_end_class|unittalk|message|dispbottom|announce|soundeffect|consumeitem)$/;
	function command(s, path) {
		const n = s.n, a = s.args;
		if (QUIET.test(n)) return;
		let m;
		if ((m = /^bonus([2-5]?)$/.exec(n))) {
			if (!a.length || a[0].k !== 'id') no('bonus');
			const spec = BONUS[`${m[1] || 1}:${lc(a[0].v)}`];
			if (!spec) no(`bonus ${a[0].v}`);
			const rest = a.slice(1);
			const vi = spec.flag ? -1 : spec.v === undefined ? rest.length - 1 : spec.v;   // qual argumento é "o valor" (pode depender de refino etc.)
			const args = rest.map((x, i) => {
				if (i === vi) return null;
				if (x.k === 'id' && !/^[.@$#']/.test(x.v) && !(x.v in GRADE)) return x.v;
				try {
					const v = val(x);
					if (v.s !== undefined) return v.s;
					if (v.id !== undefined) return v.id;
					const c = constOf(v);
					return c === null ? undefined : c;   // undefined: não é constante (o modelo decide se aceita)
				} catch (err) { if (!(err instanceof Unsupported)) throw err; return undefined; }
			});
			if (spec.flag) { emit(path, null, { spec, args, key: `${n}:${a[0].v}:${args.join(',')}`, c: 1 }); return; }
			const v = vi >= 0 && rest[vi] ? val(rest[vi]) : no('valor');
			if (!isLin(v)) no('valor');
			for (const t of v.terms) emit([...path, ...t.g], t, { spec, args, key: `${n}:${lc(a[0].v)}:${args.join(',')}`, c: t.c });
			return;
		}
		if ((m = /^autobonus([23]?)$/.exec(n))) {
			if (!a[0] || a[0].k !== 'str') no('autobonus');
			const rate = constOf(val(a[1])), dur = constOf(val(a[2]));
			if (rate === null || dur === null) no('autobonus');
			const sub = run(a[0].v.replace(/^\s*\{([\s\S]*)\}\s*$/, '$1'), opts);
			if (!sub.lines.length || sub.skipped.length) no('autobonus');
			let when;
			if (m[1] === '3') when = `when using ${C('009900', skillName(a[3] && (a[3].v ?? '')))}`;
			else {
				const flag = a[3] ? (function ids(x) { return x.k === 'id' ? [x.v] : x.k === 'bin' ? [...ids(x.l), ...ids(x.r)] : []; })(a[3]) : [];
				const magic = flag.includes('BF_MAGIC'), weapon = flag.includes('BF_WEAPON') || !magic;
				const range = flag.includes('BF_LONG') && !flag.includes('BF_SHORT') ? 'ranged ' : flag.includes('BF_SHORT') && !flag.includes('BF_LONG') ? 'melee ' : '';
				const kind = magic && weapon ? 'physical or magical' : magic ? 'magical' : `${range}physical`;
				when = m[1] === '2' ? `when receiving ${kind} damage` : `when dealing ${kind} damage`;
			}
			const pct = rate / 10;
			block(path, [`Has a ${pct}% chance to gain the following effects for ${dur / 1000} seconds ${when}:`, ...sub.lines.filter(l => l !== LINE)]);
			return;
		}
		if (n === 'skill' || n === 'itemskill') {
			const name = a[0] && (a[0].k === 'str' || a[0].k === 'id') ? a[0].v : no('skill');
			let lv = null;
			try { lv = constOf(val(a[1])); } catch (err) { if (!(err instanceof Unsupported)) throw err; }
			const L = lv === null ? '' : `Level ${lv} `;
			block(path, [n === 'skill' ? `Enables the use of ${L}${C('009900', skillName(name))}.` : `Casts ${L}${C('009900', skillName(name))}.`]);
			return;
		}
		if (n === 'percentheal') {
			const hp = constOf(val(a[0])), sp = constOf(val(a[1]));
			if (hp === null || sp === null) no(n);
			const parts = [hp ? `${Math.abs(hp)}% HP` : '', sp ? `${Math.abs(sp)}% SP` : ''].filter(Boolean);
			if (!parts.length) return;
			block(path, [`${hp < 0 || sp < 0 ? 'Drains' : 'Restores'} ${parts.join(' and ')}.`]);
			return;
		}
		if (n === 'getitem' || n === 'getitembound' || n === 'rentitem') {
			const what = a[0].k === 'num' || a[0].k === 'id' ? a[0].v : no(n);
			const q = constOf(val(a[1]));
			if (q === null) no(n);
			block(path, [n === 'rentitem' ? `Gives ${C('990099', itemName(what))} for ${Math.round(q / 3600)} hours.` : `Contains ${q} ${C('990099', itemName(what))}.`]);
			return;
		}
		no(n);
	}

	function emit(g, t, e) { out.push({ g, u: t && t.u, cap: t && t.cap, cc: t ? t.c : 1, ...e }); }
	function block(g, lines) { out.push({ g, u: null, lines }); }

	for (const s of parse(src)) exec(s, []);

	// ---- montagem: junta o mesmo bônus na mesma condição, separa em blocos
	const sections = new Map();
	const section = (h, r) => { if (!sections.has(h)) sections.set(h, { h, r, items: [], seq: sections.size }); return sections.get(h); };
	const perInline = u => {
		const [kind, arg] = u.d.split(/:(.*)/s);
		if (kind === 'refine' && !arg) return ` per ${C('0000FF', refs(u.per))}`;
		return ` ${unitHead(u).replace(/^\^0000FFFor each/, 'for each').replace(/^For each/, 'for each')}`;
	};
	for (const e of out) {
		let h;
		try { h = head(e.g); } catch (err) { if (!(err instanceof Unsupported)) throw err; skipped.push('(condição sem tradução)'); continue; }
		if (h === null) continue;
		let uh = '';
		if (e.u) { try { uh = unitHead(e.u); } catch (err) { if (!(err instanceof Unsupported)) throw err; skipped.push('(conta sem tradução)'); continue; } }
		const sec = h ? section(h, rank(e.g)) : uh ? section(uh, 1) : section('', 0);
		const suffix = (h && e.u ? perInline(e.u) : '') + (e.u && e.cap !== undefined ? ` ${capText(e)}` : '');
		if (e.lines) { sec.items.push({ lines: e.lines }); continue; }
		const same = sec.items.find(i => i.key === e.key && i.suffix === suffix);
		if (same) same.c += e.c;
		else sec.items.push({ key: e.key, spec: e.spec, args: e.args, c: e.c, suffix, list: e.spec.m !== undefined ? [e.args[e.spec.m]] : null });
	}
	const names = { skill: skillName, item: itemName, mob: mobName };
	const lines = [];
	for (const sec of [...sections.values()].sort((a, b) => a.r - b.r || a.seq - b.seq)) {
		const body = [];
		// o mesmo texto com o mesmo valor e só o alvo diferente vira uma linha ("A and B")
		const groups = [];
		for (const it of sec.items) {
			if (it.lines) { groups.push(it); continue; }
			if (!it.c && !it.spec.flag) continue;
			const twin = it.list && groups.find(x => x.list && x.spec === it.spec && x.c === it.c && x.suffix === it.suffix && x.args.every((v, i) => i === it.spec.m || v === it.args[i]));
			if (twin) { for (const v of it.list) if (!twin.list.includes(v)) twin.list.push(v); } else groups.push({ ...it, list: it.list && [...it.list] });
		}
		const simple = [];
		const flush = () => { if (simple.length) { body.push(`${simple.join(', ')}.`); simple.length = 0; } };
		for (const it of groups) {
			if (it.lines) { flush(); body.push(...it.lines); continue; }
			let text;
			try { text = it.spec.t(it.c, it.args, it.list, names); } catch (err) { if (!(err instanceof Unsupported)) throw err; text = null; }
			if (!text) { skipped.push(it.key.replace(/:/, ' ').replace(/:/, ',')); continue; }
			if (it.spec.s && !it.suffix) { simple.push(text); continue; }
			flush();
			body.push(it.suffix ? `${text.replace(/\.$/, '')}${it.suffix}.` : it.spec.s ? `${text}.` : text);
		}
		flush();
		if (!body.length) continue;
		if (lines.length) lines.push(LINE);
		if (sec.h) lines.push(`${sec.h}:`);
		lines.push(...body);
	}
	return { lines, skipped: [...new Set(skipped)] };
}

// ------------------------------------------------------------------ nomes e modelos de texto

const joinAnd = l => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}` : l[0] || '');
const title = s => String(s).toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
const joinOr = l => (l.length > 1 ? `${l.slice(0, -1).join(', ')} or ${l[l.length - 1]}` : l[0] || '');
const TIER = { EAJL_2: '2nd Job classes', EAJL_2_1: '2-1 Job classes', EAJL_2_2: '2-2 Job classes', EAJL_UPPER: 'Transcendent classes', EAJL_BABY: 'Baby classes',
	EAJL_THIRD: '3rd Job classes', EAJL_FOURTH: '4th Job classes' };
const ADVANCE = { Knight: ['Rune Knight', 'Dragon Knight'], Crusader: ['Royal Guard', 'Imperial Guard'], Wizard: ['Warlock', 'Arch Mage'], Sage: ['Sorcerer', 'Elemental Master'],
	Hunter: ['Ranger', 'Windhawk'], Bard: ['Minstrel', 'Troubadour'], Dancer: ['Wanderer', 'Trouvere'], Bard_Dancer: ['Minstrel and Wanderer', 'Troubadour and Trouvere'],
	Priest: ['Arch Bishop', 'Cardinal'], Monk: ['Sura', 'Inquisitor'], Blacksmith: ['Mechanic', 'Meister'], Alchemist: ['Genetic', 'Biolo'], Assassin: ['Guillotine Cross', 'Shadow Cross'],
	Rogue: ['Shadow Chaser', 'Abyss Chaser'] };
const POSITION = { EQP_ACC_R: 'on the right accessory slot', EQP_ACC_L: 'on the left accessory slot', EQP_HAND_R: 'as a weapon', EQP_HAND_L: 'on the left hand',
	EQP_ARMOR: 'as an armor', EQP_GARMENT: 'as a garment', EQP_SHOES: 'as shoes', EQP_HEAD_TOP: 'as an upper headgear', EQP_HEAD_MID: 'as a middle headgear', EQP_HEAD_LOW: 'as a lower headgear' };
function jobName(id, tier) {
	const base = id.replace(/^(Job_|EAJ_)/i, '').replace(/(?<=[A-Za-z])2$/, '');
	const key = Object.keys(ADVANCE).find(k => lc(k) === lc(base));
	if (key && tier === 'EAJL_THIRD') return ADVANCE[key][0];
	if (key && tier === 'EAJL_FOURTH') return ADVANCE[key][1];
	const name = title(base).replace(/ T$/, ' (Trans)');
	return tier === 'EAJL_UPPER' ? `Transcendent ${name}` : tier === 'EAJL_BABY' ? `Baby ${name}` : tier === 'EAJL_THIRD' ? `3rd Job ${name}` : tier === 'EAJL_FOURTH' ? `4th Job ${name}` : name;
}
const WEAPON = { W_FIST: 'bare hands', W_DAGGER: 'a Dagger', W_1HSWORD: 'a One-Handed Sword', W_2HSWORD: 'a Two-Handed Sword', W_1HSPEAR: 'a One-Handed Spear', W_2HSPEAR: 'a Two-Handed Spear',
	W_1HAXE: 'a One-Handed Axe', W_2HAXE: 'a Two-Handed Axe', W_MACE: 'a Mace', W_2HMACE: 'a Two-Handed Mace', W_STAFF: 'a Staff', W_2HSTAFF: 'a Two-Handed Staff', W_BOW: 'a Bow',
	W_KNUCKLE: 'a Knuckle', W_MUSICAL: 'a Musical Instrument', W_WHIP: 'a Whip', W_BOOK: 'a Book', W_KATAR: 'a Katar', W_REVOLVER: 'a Revolver', W_RIFLE: 'a Rifle',
	W_GATLING: 'a Gatling Gun', W_SHOTGUN: 'a Shotgun', W_GRENADE: 'a Grenade Launcher', W_HUUMA: 'a Huuma Shuriken' };
const weaponName = id => WEAPON[id] || title(id.replace(/^W_/, ''));
const RACE = { demihuman: 'Demi-Human', player_human: 'Player (Human)', player_doram: 'Player (Doram)' };
const R = t => C('FF0000', t);
/** Lista de alvos → "every race" | "Brute and Demon race" */
function targets(list, prefix, all, word, paint) {
	const clean = list.map(x => String(x).replace(prefix, ''));
	if (clean.some(x => lc(x) === 'all')) return `every ${all}`;
	return `${joinAnd(clean.map(x => paint(RACE[lc(x)] || title(x))))} ${word}`;
}
const race = l => targets(l, /^RC_/, 'race', 'race', R);
const race2 = l => `${joinAnd(l.map(x => R(title(String(x).replace(/^RC2_/, '')))))} monsters`;
const ele = l => targets(l, /^Ele_/, 'element', 'elemental', R);
const size = l => targets(l, /^Size_/, 'size', 'size', R);
const klass = l => targets(l, /^Class_/, 'class', 'class', R);
const eff = x => C('663399', title(String(x).replace(/^Eff_/, '')));
const sec = ms => `${Math.abs(ms) / 1000} seconds`;
const sg = n => `${n < 0 ? '-' : '+'}${Math.abs(n)}`;
const inc = (n, what, unit = '%') => `${n >= 0 ? 'Increases' : 'Decreases'} ${what} by ${Math.abs(n)}${unit}.`;
const dec = (n, what, unit = '%') => inc(-n, what, unit);
const need = v => (v === undefined || v === null ? no('argumento') : v);
const BONUS = {};
/** bônus simples: "Rótulo +N" (vários numa linha só) */
const simple = (names, label, pct = '') => names.split(' ').forEach(n => { BONUS[`1:${lc(n)}`] = { s: true, t: c => `${label} ${sg(c)}${pct}` }; });
/** frase com o valor */
const one = (names, t) => names.split(' ').forEach(n => { BONUS[`1:${lc(n)}`] = { t }; });
/** não tem valor: só liga */
const flag = (names, text) => names.split(' ').forEach(n => { BONUS[`1:${lc(n)}`] = { flag: true, t: () => text }; });
/** bonus2 com alvo que junta ("A and B") no argumento 0 */
const two = (names, t) => names.split(' ').forEach(n => { BONUS[`2:${lc(n)}`] = { m: 0, t: (c, a, l, nm) => t(c, l, nm) }; });
const def = (count, names, t, extra = {}) => names.split(' ').forEach(n => { BONUS[`${count}:${lc(n)}`] = { t, ...extra }; });

for (const [k, v] of Object.entries(STATS)) simple(k, v);
simple('bAllStats', 'All Basic Stats'); simple('bAllTraitStats', 'All Trait Stats'); simple('bAgiVit', 'AGI and VIT'); simple('bAgiDexStr', 'STR, AGI and DEX');
simple('bMaxHP', 'MaxHP'); simple('bMaxHPrate', 'MaxHP', '%'); simple('bMaxSP', 'MaxSP'); simple('bMaxSPrate', 'MaxSP', '%'); simple('bMaxAP', 'MaxAP'); simple('bMaxAPrate', 'MaxAP', '%');
simple('bAtk bAtk2 bBaseAtk', 'ATK'); simple('bAtkRate', 'ATK', '%'); simple('bWeaponAtkRate', 'Weapon ATK', '%'); simple('bMatk', 'MATK'); simple('bMatkRate', 'MATK', '%');
simple('bWeaponMatkRate', 'Weapon MATK', '%'); simple('bDef', 'DEF'); simple('bDefRate', 'DEF', '%'); simple('bDef2', 'Soft DEF'); simple('bDef2Rate', 'Soft DEF', '%');
simple('bMdef', 'MDEF'); simple('bMdefRate', 'MDEF', '%'); simple('bMdef2', 'Soft MDEF'); simple('bMdef2Rate', 'Soft MDEF', '%'); simple('bHit', 'HIT'); simple('bHitRate', 'HIT', '%');
simple('bFlee', 'FLEE'); simple('bFleeRate', 'FLEE', '%'); simple('bFlee2', 'Perfect Dodge'); simple('bFlee2Rate', 'Perfect Dodge', '%'); simple('bCritical', 'Critical');
simple('bCriticalRate', 'Critical', '%'); simple('bAspd', 'ASPD'); simple('bPAtk', 'P.ATK'); simple('bSMatk', 'S.MATK'); simple('bRes', 'RES'); simple('bMRes', 'MRES');
simple('bHPlus', 'H.PLUS'); simple('bCRate', 'C.RATE'); simple('bPerfectHitRate bPerfectHitAddRate', 'Perfect Hit', '%');
one('bCriticalLong', c => `Critical ${sg(c)} for ranged physical attacks.`);
one('bAspdRate', c => (c >= 0 ? `Increases Attack Speed (Decreases After Attack Delay by ${c}%).` : `Decreases Attack Speed (Increases After Attack Delay by ${-c}%).`));
one('bDelayrate', c => inc(c, 'After Skill Delay'));
one('bVariableCastrate bCastrate', c => inc(c, 'Variable Casting Time'));
one('bFixedCastrate', c => inc(c, 'Fixed Casting Time'));
one('bFixedCast', c => inc(c / 1000, 'Fixed Casting Time', ' seconds'));
one('bVariableCast', c => inc(c / 1000, 'Variable Casting Time', ' seconds'));
one('bLongAtkRate', c => inc(c, 'Ranged Physical Damage'));
one('bShortAtkRate', c => inc(c, 'Melee Physical Damage'));
one('bCritAtkRate', c => inc(c, 'Critical Damage'));
one('bNonCritAtkRate', c => inc(c, 'non-Critical Physical Damage'));
one('bHealPower', c => inc(c, 'Healing skills effectiveness'));
one('bHealPower2', c => inc(c, 'Healing received from skills'));
one('bAddItemHealRate', c => inc(c, 'HP Recovery from items'));
one('bAddItemSPHealRate', c => inc(c, 'SP Recovery from items'));
one('bHPrecovRate', c => inc(c, 'Natural HP Recovery'));
one('bSPrecovRate', c => inc(c, 'Natural SP Recovery'));
one('bUseSPrate', c => inc(c, 'SP Consumption'));
one('bSpeedRate bSpeedAddRate', c => (c >= 0 ? 'Increases Movement Speed.' : 'Decreases Movement Speed.'));
one('bNearAtkDef', c => dec(c, 'Damage taken from Melee Physical attacks'));
one('bLongAtkDef', c => dec(c, 'Damage taken from Ranged Physical attacks'));
one('bMagicAtkDef', c => dec(c, 'Damage taken from Magical attacks'));
one('bMiscAtkDef', c => dec(c, 'Damage taken from Misc attacks'));
one('bHPGainValue', c => `Restores ${c} HP when defeating an enemy with a melee physical attack.`);
one('bSPGainValue', c => `Restores ${c} SP when defeating an enemy with a melee physical attack.`);
one('bLongHPGainValue', c => `Restores ${c} HP when defeating an enemy with a ranged physical attack.`);
one('bLongSPGainValue', c => `Restores ${c} SP when defeating an enemy with a ranged physical attack.`);
one('bMagicHPGainValue', c => `Restores ${c} HP when defeating an enemy with a magical attack.`);
one('bMagicSPGainValue', c => `Restores ${c} SP when defeating an enemy with a magical attack.`);
one('bHPDrainValue', c => `Restores ${c} HP with each physical attack.`);
one('bSPDrainValue', c => `Restores ${c} SP with each physical attack.`);
one('bShortWeaponDamageReturn', c => `Reflects ${c}% of melee physical damage taken.`);
one('bLongWeaponDamageReturn', c => `Reflects ${c}% of ranged physical damage taken.`);
one('bMagicDamageReturn', c => `Has a ${c}% chance to reflect magical attacks.`);
one('bReduceDamageReturn', c => dec(c, 'reflected damage taken'));
one('bSplashRange bSplashAddRange', c => `Physical attacks deal splash damage in a ${c * 2 + 1}x${c * 2 + 1} area.`);
one('bBreakWeaponRate', c => `Has a ${c / 100}% chance to break the enemy's weapon when dealing physical damage.`);
one('bBreakArmorRate', c => `Has a ${c / 100}% chance to break the enemy's armor when dealing physical damage.`);
def(1, 'bAtkEle', (c, a) => `Enchants the weapon with ${R(title(String(need(a[0])).replace(/^Ele_/, '')))} elemental.`, { flag: true });
def(1, 'bDefEle', (c, a) => `Enchants the armor with ${R(title(String(need(a[0])).replace(/^Ele_/, '')))} elemental.`, { flag: true });
def(1, 'bIgnoreDefRace', (c, a) => `Ignores physical defense of enemies of ${race([need(a[0])])}.`, { flag: true });
def(1, 'bIgnoreMDefRace', (c, a) => `Ignores magical defense of enemies of ${race([need(a[0])])}.`, { flag: true });
def(1, 'bIgnoreDefClass', (c, a) => `Ignores physical defense of enemies of ${klass([need(a[0])])}.`, { flag: true });
def(1, 'bIgnoreMDefClass', (c, a) => `Ignores magical defense of enemies of ${klass([need(a[0])])}.`, { flag: true });
def(1, 'bDefRatioAtkClass', (c, a) => `Deals more damage the higher the Defense of enemies of ${klass([need(a[0])])}.`, { flag: true });
def(1, 'bNoRegen', (c, a) => (a[0] === 1 ? 'Disables Natural HP Recovery.' : a[0] === 2 ? 'Disables Natural SP Recovery.' : no('bNoRegen')), { flag: true });
flag('bUnbreakableWeapon bUnbreakableArmor bUnbreakableHelm bUnbreakableShield bUnbreakableGarment bUnbreakableShoes', 'Indestructible in battle.');
flag('bNoCastCancel', 'Prevents casting from being interrupted.');
flag('bNoKnockback', 'Prevents knock-back effect.');
flag('bNoGemStone', 'Nullifies Gemstone requirement of certain skills.');
flag('bNoSizeFix', 'Nullifies weapon size penalty.');
flag('bIntravision', 'Enables the user to see hidden enemies.');
flag('bNoWalkDelay', 'Prevents movement delay when hit.');
flag('bRestartFullRecover', 'Fully restores HP and SP when resurrected.');
flag('bNoMadoFuel', 'Nullifies Mado Gear fuel consumption.');
flag('bNoMagicDamage', 'Nullifies magical damage (including healing).');
flag('bNoWeaponDamage', 'Nullifies physical damage.');
flag('bUnstripable bUnstripableWeapon bUnstripableArmor bUnstripableHelm bUnstripableShield', 'Cannot be stripped.');

two('bAddRace', (c, l) => inc(c, `Physical Damage against enemies of ${race(l)}`));
two('bMagicAddRace', (c, l) => inc(c, `Magical Damage against enemies of ${race(l)}`));
two('bSubRace', (c, l) => dec(c, `Damage taken from enemies of ${race(l)}`));
two('bAddRace2', (c, l) => inc(c, `Physical Damage against ${race2(l)}`));
two('bMagicAddRace2', (c, l) => inc(c, `Magical Damage against ${race2(l)}`));
two('bSubRace2', (c, l) => dec(c, `Damage taken from ${race2(l)}`));
two('bAddEle', (c, l) => inc(c, `Physical Damage against enemies of ${ele(l)}`));
two('bMagicAddEle', (c, l) => inc(c, `Magical Damage against enemies of ${ele(l)}`));
two('bSubEle', (c, l) => dec(c, `Damage taken from ${ele(l)} attacks`));
two('bSubDefEle', (c, l) => dec(c, `Damage taken from enemies of ${ele(l)}`));
two('bMagicSubDefEle', (c, l) => dec(c, `Magical Damage taken from enemies of ${ele(l)}`));
two('bMagicAtkEle', (c, l) => inc(c, `Magical Damage of ${ele(l)}`));
two('bAddSize', (c, l) => inc(c, `Physical Damage against enemies of ${size(l)}`));
two('bMagicAddSize', (c, l) => inc(c, `Magical Damage against enemies of ${size(l)}`));
two('bSubSize bWeaponSubSize', (c, l) => dec(c, `Damage taken from enemies of ${size(l)}`));
two('bMagicSubSize', (c, l) => dec(c, `Magical Damage taken from enemies of ${size(l)}`));
two('bAddClass', (c, l) => inc(c, `Physical Damage against enemies of ${klass(l)}`));
two('bMagicAddClass', (c, l) => inc(c, `Magical Damage against enemies of ${klass(l)}`));
two('bSubClass', (c, l) => dec(c, `Damage taken from enemies of ${klass(l)}`));
two('bIgnoreDefRaceRate', (c, l) => `Ignores ${c}% of physical defense of enemies of ${race(l)}.`);
two('bIgnoreMdefRaceRate', (c, l) => `Ignores ${c}% of magical defense of enemies of ${race(l)}.`);
two('bIgnoreDefClassRate', (c, l) => `Ignores ${c}% of physical defense of enemies of ${klass(l)}.`);
two('bIgnoreMdefClassRate', (c, l) => `Ignores ${c}% of magical defense of enemies of ${klass(l)}.`);
two('bExpAddRace', (c, l) => inc(c, `Experience gained from enemies of ${race(l)}`));
two('bExpAddClass', (c, l) => inc(c, `Experience gained from enemies of ${klass(l)}`));
two('bDropAddRace', (c, l) => inc(c, `item drop rate from enemies of ${race(l)}`));
two('bDropAddClass', (c, l) => inc(c, `item drop rate from enemies of ${klass(l)}`));
const skills = (l, nm) => joinAnd(l.map(x => C('009900', nm.skill(need(x)))));
two('bSkillAtk', (c, l, nm) => inc(c, `Damage of ${skills(l, nm)}`));
two('bSubSkill', (c, l, nm) => dec(c, `Damage taken from ${skills(l, nm)}`));
two('bSkillCooldown', (c, l, nm) => inc(c / 1000, `${skills(l, nm)} skill cooldown`, ' seconds'));
two('bSkillFixedCast', (c, l, nm) => inc(c / 1000, `Fixed Casting Time of ${skills(l, nm)}`, ' seconds'));
two('bSkillVariableCast', (c, l, nm) => inc(c / 1000, `Variable Casting Time of ${skills(l, nm)}`, ' seconds'));
two('bVariableCastrate bCastrate', (c, l, nm) => inc(c, `Variable Casting Time of ${skills(l, nm)}`));
two('bFixedCastrate', (c, l, nm) => inc(c, `Fixed Casting Time of ${skills(l, nm)}`));
two('bSkillUseSP', (c, l, nm) => dec(c, `SP Consumption of ${skills(l, nm)}`, ''));
two('bSkillUseSPrate', (c, l, nm) => dec(c, `SP Consumption of ${skills(l, nm)}`));
two('bSkillDelay', (c, l, nm) => inc(c / 1000, `After Skill Delay of ${skills(l, nm)}`, ' seconds'));
two('bSkillHeal', (c, l, nm) => inc(c, `Healing effectiveness of ${skills(l, nm)}`));
two('bSkillHeal2', (c, l, nm) => inc(c, `Healing received from ${skills(l, nm)}`));
two('bResEff', (c, l) => inc(c / 100, `resistance against ${joinAnd(l.map(eff))}`));
two('bAddEff', (c, l) => `Has a ${c / 100}% chance to inflict ${joinAnd(l.map(eff))} on the target when dealing physical damage.`);
two('bAddEff2', (c, l) => `Has a ${c / 100}% chance to inflict ${joinAnd(l.map(eff))} on the user when dealing physical damage.`);
two('bAddEffWhenHit', (c, l) => `Has a ${c / 100}% chance to inflict ${joinAnd(l.map(eff))} on the attacker when receiving physical damage.`);
two('bWeaponDamageRate', (c, l) => inc(c, `Physical Damage when equipped with ${joinAnd(l.map(weaponName))}`));
two('bAddDamageClass', (c, l, nm) => inc(c, `Physical Damage against ${joinAnd(l.map(x => R(nm.mob(x))))}`));
two('bAddMagicDamageClass', (c, l, nm) => inc(c, `Magical Damage against ${joinAnd(l.map(x => R(nm.mob(x))))}`));
two('bAddDefMonster', (c, l, nm) => dec(c, `Physical Damage taken from ${joinAnd(l.map(x => R(nm.mob(x))))}`));
two('bAddMDefMonster', (c, l, nm) => dec(c, `Magical Damage taken from ${joinAnd(l.map(x => R(nm.mob(x))))}`));
two('bAddItemHealRate', (c, l, nm) => inc(c, `Recovery from ${joinAnd(l.map(x => C('990099', nm.item(x))))}`));
two('bAddItemGroupHealRate', (c, l) => inc(c, `Recovery from ${joinAnd(l.map(x => title(String(x).replace(/^IG_/, ''))))} items`));
two('bAddMonsterDropItem', (c, l, nm) => `Has a ${c / 100}% chance to obtain ${joinAnd(l.map(x => C('990099', nm.item(x))))} when defeating an enemy.`);
two('bAddMonsterDropItemGroup', (c, l) => `Has a ${c / 100}% chance to obtain a ${joinAnd(l.map(x => title(String(x).replace(/^IG_/, ''))))} item when defeating an enemy.`);
// dois números: o "valor" é o último; o primeiro precisa ser constante
def(2, 'bHPDrainRate', (c, a) => `Has a ${need(a[0]) / 10}% chance to absorb ${c}% of the physical damage dealt as HP.`);
def(2, 'bSPDrainRate', (c, a) => `Has a ${need(a[0]) / 10}% chance to absorb ${c}% of the physical damage dealt as SP.`);
def(2, 'bHPRegenRate', (c, a) => `Restores ${need(a[0])} HP every ${sec(c)}.`, { v: 1 });
def(2, 'bSPRegenRate', (c, a) => `Restores ${need(a[0])} SP every ${sec(c)}.`, { v: 1 });
def(2, 'bHPLossRate', (c, a) => `Drains ${need(a[0])} HP every ${sec(c)}.`, { v: 1 });
def(2, 'bSPLossRate', (c, a) => `Drains ${need(a[0])} SP every ${sec(c)}.`, { v: 1 });
def(2, 'bRegenPercentHP', (c, a) => `Restores ${need(a[0])}% HP every ${sec(c)}.`, { v: 1 });
def(2, 'bRegenPercentSP', (c, a) => `Restores ${need(a[0])}% SP every ${sec(c)}.`, { v: 1 });
// auto-cast: o nível pode ser uma conta (nível aprendido); nesse caso o texto não cita o nível
const lvl = v => (typeof v === 'number' && v > 0 ? `Level ${v} ` : '');
def(3, 'bAutoSpell', (c, a, l, nm) => `Has a ${c / 10}% chance to auto-cast ${lvl(a[1])}${C('009900', nm.skill(need(a[0])))} when dealing physical damage.`);
def(3, 'bAutoSpellWhenHit', (c, a, l, nm) => `Has a ${c / 10}% chance to auto-cast ${lvl(a[1])}${C('009900', nm.skill(need(a[0])))} when receiving physical damage.`);
def(4, 'bAutoSpell', (c, a, l, nm) => `Has a ${c / 10}% chance to auto-cast ${lvl(a[1])}${C('009900', nm.skill(need(a[0])))} when dealing physical damage.`, { v: 2 });
def(4, 'bAutoSpellWhenHit', (c, a, l, nm) => `Has a ${c / 10}% chance to auto-cast ${lvl(a[1])}${C('009900', nm.skill(need(a[0])))} when receiving physical damage.`, { v: 2 });
def(5, 'bAutoSpell', (c, a, l, nm) => `Has a ${c / 10}% chance to auto-cast ${lvl(a[1])}${C('009900', nm.skill(need(a[0])))} when dealing ${/BF_MAGIC/.test(a[3]) ? 'magical' : 'physical'} damage.`, { v: 2 });
def(5, 'bAutoSpellWhenHit', (c, a, l, nm) => `Has a ${c / 10}% chance to auto-cast ${lvl(a[1])}${C('009900', nm.skill(need(a[0])))} when receiving ${/BF_MAGIC/.test(a[3]) ? 'magical' : 'physical'} damage.`, { v: 2 });
def(4, 'bAutoSpellOnSkill', (c, a, l, nm) => `Has a ${c / 10}% chance to auto-cast ${lvl(a[2])}${C('009900', nm.skill(need(a[1])))} when using ${C('009900', nm.skill(need(a[0])))}.`);
def(5, 'bAutoSpellOnSkill', (c, a, l, nm) => `Has a ${c / 10}% chance to auto-cast ${lvl(a[2])}${C('009900', nm.skill(need(a[1])))} when using ${C('009900', nm.skill(need(a[0])))}.`, { v: 3 });
def(3, 'bAddEff', (c, a) => `Has a ${c / 100}% chance to inflict ${eff(need(a[0]))} on the ${/ATF_SELF/.test(a[2]) ? 'user' : 'target'} when dealing ${/ATF_MAGIC/.test(a[2]) ? 'magical' : /ATF_LONG/.test(a[2]) ? 'ranged physical' : /ATF_SHORT/.test(a[2]) ? 'melee physical' : 'physical'} damage.`, { v: 1 });
def(3, 'bAddEffWhenHit', (c, a) => `Has a ${c / 100}% chance to inflict ${eff(need(a[0]))} on the ${/ATF_SELF/.test(a[2]) ? 'user' : 'attacker'} when receiving ${/ATF_MAGIC/.test(a[2]) ? 'magical' : 'physical'} damage.`, { v: 1 });
def(3, 'bAddEffOnSkill', (c, a, l, nm) => `Has a ${c / 100}% chance to inflict ${eff(need(a[1]))} on the target when using ${C('009900', nm.skill(need(a[0])))}.`);
def(3, 'bAddMonsterDropItem', (c, a, l, nm) => `Has a ${c / 100}% chance to obtain ${C('990099', nm.item(need(a[0])))} when defeating an enemy of ${race([need(a[1])])}.`);
def(3, 'bSubEle', (c, a) => dec(c, `Damage taken from ${ele([need(a[0])])} attacks`), { v: 1 });
def(3, 'bHPVanishRate bSPVanishRate', () => null);

/**
 * Gera as linhas da descrição a partir do script. Nunca lança: script que nem dá para ler devolve tudo em `skipped`.
 * @returns {{ lines: string[], skipped: string[] }}
 */
export function generate(script, opts = {}) {
	const src = String(script || '').replace(/\r/g, '');
	if (!src.trim()) return { lines: [], skipped: [] };
	try {
		return run(src, opts);
	} catch (e) {
		return { lines: [], skipped: [src.replace(/\s+/g, ' ').trim()] };
	}
}

/**
 * Bloco de um conjunto: "When equipped with A and B:" + o que o script do combo faz.
 * @param names nomes das OUTRAS peças (as que o texto cita)
 */
export function comboBlock(script, names, opts = {}) {
	const { lines, skipped } = generate(script, opts);
	const who = names.map(n => C('990099', n));
	return { lines: lines.length ? [`When equipped with ${joinAnd(who)}:`, ...lines] : [], skipped };
}

export { LINE };
export default { generate, comboBlock, LINE };
