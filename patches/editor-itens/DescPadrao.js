/**
 * DescPadrao — passa uma descrição do estilo do client iRO para o nosso padrão (#1892).
 *
 * O client iRO escreve "For every 2 refine levels, ATK + 10.", "When refined to +10 or higher, ...", "Set Bonus:" com a lista
 * de peças e separadores "-----". O ItemTooltip só acende e calcula a forma canônica (DescModels), então aqui cada condição
 * vira um cabeçalho com ":" e o bônus desce para a linha de baixo. O texto do bônus não muda (fora a cor das skills).
 *
 *   padronizar(linhas, ctx) → { lines, raw }     raw = linhas com cara de condição que ficaram como estavam
 *   ctx = { self: [nomes do item], card: bool, slots: n, locs: ['Armor', ...],
 *           piece(nome) → { name, card, locs } | null,   // peça citada, com o nome que o jogo mostra
 *           skills: Set(nomes de skill) }
 *   foraDoPadrao(linhas) → a descrição está no estilo do iRO?
 *
 * Alcance de uma condição: fora de conjunto, até a próxima condição ou o fim do bloco. Dentro de conjunto, "condição, bônus."
 * com ponto final vale só naquela linha; as linhas soltas que vêm depois sobem para junto das que valem sempre.
 * Sem imports: roda no client e no Node (scripts/desc_padrao.mjs, chamado pelo item_catalog.py). Testes: tests/desc-padrao.test.cjs.
 */
export const SEP = '_______________________';
const C = (c, t) => `^${c}${t}^000000`;
const strip = s => String(s ?? '').replace(/\^[0-9a-fA-F]{6}/g, '').replace(/\s+/g, ' ').trim();
const isSep = l => /^[-_]{4,}$/.test(strip(l));
const bare = s => strip(s).replace(/\s*\[\d+\]\s*$/, '').trim();
const key = s => bare(s).toLowerCase().replace(/[^a-z0-9]/g, '');
const upper = s => s.replace(/^((?:\^[0-9a-fA-F]{6}|\s)*)([a-z])/, (m, a, b) => a + b.toUpperCase());

/** Estilo do iRO: separador de traços ou "Set Bonus:". */
export const foraDoPadrao = lines => lines.some(l => /^-{4,}$/.test(strip(l)) || /^set bonus\s*:/i.test(strip(l)));

// ---------------------------------------------------------------- condições
const MORE = String.raw`(?:\s*,?\s*(?:or|and)\s+(?:highers?|more|above))`;
const STAT = '(STR|AGI|VIT|INT|DEX|LUK|POW|STA|WIS|SPL|CON|CRT)';
const REFWORD = String.raw`(?:refine(?:d|s|ment|ments)?|upgrades?)`;
// encaixe citado no lugar do nome da peça → rótulo e posições
const SLOTS = [
	[/^(?:upper\s+)?head\s?gears?$|^helm(?:et)?s?$|^hats?$/i, 'Headgear', ['Head_Top', 'Head_Mid', 'Head_Low']],
	[/^armou?rs?$/i, 'Armor', ['Armor']], [/^shields?$/i, 'Shield', ['Left_Hand']],
	[/^weapons?(?:\s*\(right\))?$/i, 'Weapon', ['Right_Hand', 'Both_Hand']],
	[/^garments?$|^manteaus?$|^cloaks?$|^robes?$/i, 'Garment', ['Garment']], [/^shoes$|^boots$|^footgears?$/i, 'Shoes', ['Shoes']],
];
const slotOf = t => SLOTS.find(([re]) => re.test(t)) || null;
const cleanPiece = t => bare(String(t).replace(/^(?:the|your)\s+/i, '').replace(/^(?:equipped|enchanted|compounded)\s+/i, ''));
/** Nome de peça que dá para citar: encaixe, nome próprio (maiúscula), sem lista de encaixes. */
const pieceOk = t => !!t && (slotOf(t) || (/^[A-Z'\[]/.test(t) && !/^(?:total|sum)\b/i.test(t) && !/\b(?:refine|grade|level)\b/i.test(t)
	&& !t.split(/\s+and\s+|\s*,\s*/i).every(x => slotOf(x))));

// Cada regra: [regex no texto sem cor, (m) → { kind, ... , rest } | null]. A ordem importa.
const RULES = [
	// "When Weapon Grade is C or higher and refined to +12 or higher, ..." / "When the grade of X is C or higher and refine level is +12 or higher, ..."
	[new RegExp(String.raw`^(?:when|if)\s+(?:the\s+)?(?:grade of\s+(.+?)\s+is|(.+?)(?:'s)?\s+grades?\s+(?:is|are)|(.+?)\s+is)\s+\[?(?:grade\s+)?([A-D])\]?(?:\s+or\s+higher)?\s+and\s+(?:\S+\s+is\s+)?refined?(?:\s+level)?\s+(?:is|to)\s*\+?(\d+)${MORE}?\s*[,:]\s*(.*)$`, 'i'),
		m => ({ kind: 'ograde+oat', piece: m[1] || m[2] || m[3], g: m[4], n: m[5], rest: m[6] })],
	[/^(?:when|if)\s+(?:the\s+)?grade of\s+(.+?)\s+is\s+\[?(?:grade\s+)?([A-D])\]?(\s+or\s+higher)?\s*[,:]\s*(.*)$/i, m => ({ kind: 'ograde', piece: m[1], g: m[2], rest: m[4] })],
	[/^(?:when|if)\s+(?:the\s+)?(.+?)(?:'s)?\s+grades?\s+(?:is|are)\s+(?:grade\s+)?([A-D])(\s+or\s+higher)?\s*[,:]\s*(.*)$/i, m => ({ kind: 'ograde', piece: m[1], g: m[2], rest: m[4] })],
	[/^(?:when|if)\s+(?:the\s+)?(.+?)\s+(?:is|are)\s+\[?grade\s+([A-D])\]?(\s+or\s+higher)?\s*[,:]\s*(.*)$/i, m => ({ kind: 'ograde', piece: m[1], g: m[2], rest: m[4] })],
	[/^(?:when|if)\s+(?:the\s+)?(.+?)\s+\[([A-D])\s+grade\](\s+or\s+higher)?\s*[,:]\s*(.*)$/i, m => ({ kind: 'ograde', piece: m[1], g: m[2], rest: m[4] })],
	// refino total do conjunto
	[new RegExp(String.raw`^(?:when|if)\s+(?:the\s+)?(?:total refine(?: level)?|sum of refine rate)\s+of\s+(?:the\s+)?set\s+is\s*\+?(\d+)${MORE}?\s*[,:]\s*(.*)$`, 'i'), m => ({ kind: 'settotal', n: m[1], rest: m[2] })],
	[new RegExp(String.raw`^(?:when|if)\s+(?:the\s+)?total refine (?:level|sum)\s+is\s*\+?(\d+)${MORE}?\s*[,:]\s*(.*)$`, 'i'), m => ({ kind: 'settotal', n: m[1], rest: m[2] })],
	[/^for (?:every|each)\s+(\d+)\s+of\s+total refine level of set\s*[,:]\s*(.*)$/i, m => ({ kind: 'setevery', n: m[1], rest: m[2] })],
	// refino desta peça: +N
	[/^when refined (?:to )?\+(\d+) or higher and use ([^,]+),\s*(.*)$/i, m => ({ kind: 'at', n: m[1], rest: `When using ${m[2]}, ${m[3]}` })],
	[new RegExp(String.raw`^(?:(?:when|if)\s+(?:the\s+)?${REFWORD}(?:\s+(?:level|rate))?(?:\s+is)?(?:\s+to)?|at)\s*\+\s*(\d+)(?:\s+refine)?${MORE}?\s*[,:]\s*(.*)$`, 'i'), m => ({ kind: 'at', n: m[1], rest: m[2] })],
	[new RegExp(String.raw`^(?:when|if)\s+(?:the\s+|its\s+)?(?:refine(?:\s+(?:level|rate))(?:\s+is)?|refined\s+to)\s+(\d+)${MORE}?\s*[,:]\s*(.*)$`, 'i'), m => ({ kind: 'at', n: m[1], rest: m[2] })],
	// refino de outra peça: +N
	[new RegExp(String.raw`^(?:when|if)\s+(?:the\s+)?refine (?:level|rate) of\s+(.+?)\s+is\s*\+?(\d+)${MORE}?\s*[,:]\s*(.*)$`, 'i'), m => ({ kind: 'oat', piece: m[1], n: m[2], rest: m[3] })],
	[new RegExp(String.raw`^(?:when|if)\s+(?:the\s+)?(?!refine|upgrade|total|sum|both)(.+?)\s+(?:(?:is\s+|are\s+)?refined(?:\s+to)?|(?:refine|upgrade) (?:level|rate)(?:\s+is)?)\s*\+?\s*(\d+)${MORE}?\s*[,:]\s*(.*)$`, 'i'), m => ({ kind: 'oat', piece: m[1], n: m[2], rest: m[3] })],
	// a cada N refinos, desta peça ou de outra
	[new RegExp(String.raw`^(?:for (?:every|each)|every|per)\s+(?:(\d+)\s+)?(?:refine(?:s|ment)?(?:\s+levels?)?|refines\s+level|levels?\s+(?:refine|upgrade)|upgrade\s+levels?)(\s*\(up to [^)]*\))?\s*[,:]\s*(.*)$`, 'i'), m => ({ kind: 'every', n: m[1], cap: m[2], rest: m[3] })],
	[new RegExp(String.raw`^(?:for (?:every|each)|every|per)\s+(?:(\d+)\s+)?(?:refines?(?:\s+levels?)?|levels?\s+refine|upgrade\s+levels?)\s+(?:(?:of|on)\s+)?(?:the\s+)?(?:equipped\s+)?([^,:]+?)\s*[,:]\s*(.*)$`, 'i'), m => ({ kind: 'oevery', n: m[1], piece: m[2], rest: m[3] })],
	[/^(?:for (?:every|each)|every)\s+(?:(\d+)\s+)?(weapon|garment|helmet|headgear|armor|shoes|shield)\s+(?:(\d+)\s+)?refine\s+levels?\s*[,:]\s*(.*)$/i, m => ({ kind: 'oevery', n: m[1] || m[3], piece: m[2], rest: m[4] })],
	// nível de base
	[/^(?:for (?:every|each)|every|per)\s+(?:(\d+)\s+)?base\s?(?:levels?|lv\.?)(\s*\(up to (?:level\s+)?\d+\))?\s*[,:]\s*(.*)$/i, m => ({ kind: 'level', n: m[1], cap: m[2], rest: m[3] })],
	[/^(?:when|if)\s+(?:the\s+)?base\s?(?:level|lv\.?)\s*(?:is\s+|reach(?:es)?\s+)?(\d+)\s+or\s+(?:higher|above|more)\s*[,:]\s*(.*)$/i, m => ({ kind: 'lvmin', n: m[1], rest: m[2] })],
	[/^(?:when|if)\s+(?:the\s+)?base\s?level\s*reach(?:es)?\s+(\d+)\s*[,:]\s*(.*)$/i, m => ({ kind: 'lvmin', n: m[1], rest: m[2] })],
	[/^(?:when|if)\s+(?:the\s+)?base\s?(?:level|lv\.?)\s*(?:is\s+)?(\d+)\s+or\s+(?:lower|below|less)\s*[,:]\s*(.*)$/i, m => ({ kind: 'lvmax', n: m[1], rest: m[2] })],
	[/^(?:when|if)\s+(?:the\s+)?base\s?(?:level|lv\.?)\s*is\s+below\s+(\d+)\s*[,:]\s*(.*)$/i, m => ({ kind: 'lvbelow', n: m[1], rest: m[2] })],
	// atributo base
	[new RegExp(String.raw`^(?:for (?:every|each)|every)\s+(\d+)\s+(?:base\s+|pure\s+)${STAT}\s*[,:]\s*(.*)$`, 'i'), m => ({ kind: 'attr', n: m[1], a: m[2], rest: m[3] })],
	[new RegExp(String.raw`^for (?:every|each)\s+(\d+)\s+(?:total|sum) of pure\s+${STAT}\s+and\s+${STAT}\s*[,:]\s*(.*)$`, 'i'), m => ({ kind: 'attrsum', n: m[1], a: m[2], b: m[3], rest: m[4] })],
	[new RegExp(String.raw`^(?:when|if)\s+(?:the user's\s+)?(?:base|pure)\s+${STAT}\s+(?:is\s+)?(\d+)(?:\s+or\s+(?:higher|above|more))?\s*[,:]\s*(.*)$`, 'i'), m => ({ kind: 'attrmin', a: m[1], n: m[2], rest: m[3] })],
	[new RegExp(String.raw`^(?:when|if)\s+${STAT}\s+(?:is\s+)?(\d+)\s+or\s+(?:higher|above|more)\s*[,:]\s*(.*)$`, 'i'), m => ({ kind: 'attrmin', a: m[1], n: m[2], rest: m[3] })],
	// classe e skill
	[/^(?:when|if)\s+equipp?ed by\s+(?:an?\s+)?'?([A-Za-z][A-Za-z /]*?)'?\s*[,:.]\s*(.*)$/i, m => ({ kind: 'class', who: m[1], rest: m[2] })],
	[/^(?:when|if)\s+(?!using|casting|user|learn)([A-Z][^,]*?)\s+lv\.?\s*(\d+)(?:\s+is\s+learned)?\s*[,:]\s*(.*)$/i, m => ({ kind: 'learned', skill: m[1], n: m[2], rest: m[3] })],
	[/^if\s+player\s+learned\s+\[([^\]]+)\]\s*(\d+)\s*lv\s*,\s*(.*)$/i, m => ({ kind: 'learned', skill: m[1], n: m[2], rest: m[3] })],
	[/^(?:for (?:every|each)|per)\s+(?:1\s+)?(?:skill\s+)?level (?:skill\s+)?of\s+\[?([A-Z][^,:\]]*?)\]?(?:\s+learned)?\s*[,:]\s*(.*)$/i, m => (/\band\b/.test(m[1]) ? null : { kind: 'skill', skill: m[1], rest: m[2] })],
	[/^(?:when|if)\s+(?:user\s+)?learn(?:ed|ing)\s+(.+?)\s+(?:level|lv)\.?\s*(\d+)(?:\s+or\s+higher)?\s*[,:.]\s*(.*)$/i, m => ({ kind: 'learned', skill: m[1], n: m[2], rest: m[3] })],
	[/^if\s+([A-Z][^,]*?)\s+is\s+level\s+(\d+)\s*[,:]\s*(.*)$/i, m => ({ kind: 'learned', skill: m[1], n: m[2], rest: m[3] })],
];
// cara de condição de refino, grau, nível: se nenhuma regra pegou, vai para o `raw`
const LOOKS = /^(?:for (?:every|each)|every\s+\d|(?:when|if|at)\b.*(?:refine|upgrade|grade|base\s?l|pure|basic stat))/i;

/** Condição no começo do texto (sem cores): { kind, ..., rest } ou null. */
export function condicao(text) {
	const t = strip(text).replace(/\s+,/g, ',').replace(/((?:higher|above))\s+additional bonus$/i, '$1,');
	// a vírgula é opcional no fim da linha ("When refined to +10" sozinho)
	const s = /[,:.]$/.test(t) || /[,:]/.test(t) ? t : `${t},`;
	for (const [re, make] of RULES) {
		const m = re.exec(s);
		if (!m) continue;
		const c = make(m);
		if (!c) continue;
		if (c.piece !== undefined) {
			c.piece = String(c.piece).split(/\s+or\s+/i).map(cleanPiece).join(' or ');
			if (!pieceOk(c.piece)) continue;
		}
		c.rest = (c.rest || '').trim();
		return c;
	}
	return null;
}

// ---------------------------------------------------------------- escrever o cabeçalho canônico
const refs = n => (Number(n) > 1 ? `${n} Refine Levels` : 'Refine Level');
const STATUP = s => String(s).toUpperCase();
function heads(c, place) {
	switch (c.kind) {
		case 'at': return [`${C('0000FF', `Refine Level +${c.n}`)}:`];
		case 'every': return [`${C('0000FF', `For each ${refs(c.n)}`)}${c.cap ? ` (up to +${/\d+/.exec(c.cap)[0]} Refine Level)` : ''}:`];
		case 'oat': return [`${C('0000FF', 'Refine Level')} of ${place(c.piece)} is ${C('0000FF', `+${c.n} or higher`)}:`];
		case 'oevery': return [`${C('0000FF', `For each ${refs(c.n)}`)} of ${place(c.piece)}:`];
		case 'ograde': return [`If the ${place(c.piece)}'s Grade is ${C('CC3D3D', STATUP(c.g))} or higher:`];
		case 'ograde+oat': return [...heads({ ...c, kind: 'ograde' }, place), ...heads({ ...c, kind: 'oat' }, place)];
		case 'settotal': return [`${C('0000FF', 'Total Refine Level of entire set')} at least ${C('0000FF', `+${c.n}`)}:`];
		case 'setevery': return [`${C('0000FF', `For each ${refs(c.n)}`)} of ${C('0000FF', 'entire set')}:`];
		case 'level': return [`For each ${c.n > 1 ? `${C('0000FF', c.n)} ` : ''}${C('CC6600', 'Base Level')}${c.cap ? ` (Up to Base Level ${/\d+/.exec(c.cap)[0]})` : ''}:`];
		case 'lvmin': return [`${C('CC6600', 'Base Level')} at least ${C('0000FF', c.n)}:`];
		case 'lvmax': return [`${C('CC6600', 'Base Level')} ${C('0000FF', c.n)} or lower:`];
		case 'lvbelow': return [`${C('CC6600', 'Base Level')} is below ${C('0000FF', c.n)}:`];
		case 'attr': return [`For each ${C('0000FF', c.n)} Base ${C('CC6600', STATUP(c.a))}:`];
		case 'attrsum': return [`For every ${c.n} points of the sum of base ${C('CC6600', STATUP(c.a))} and ${C('CC6600', STATUP(c.b))}:`];
		case 'attrmin': return [`Base ${C('CC6600', STATUP(c.a))} at least ${C('0000FF', c.n)}:`];
		case 'class': return [`When equipped by ${C('0033CC', c.who)}:`];
		case 'skill': return [`For each Level of ${C('009900', c.skill)}:`];
		case 'learned': return [`When level ${c.n} ${C('009900', c.skill)} is learned:`];
		case 'worn': return [`When equipped with ${c.text}:`];
		case 'grade': return [`[Grade ${STATUP(c.g)}]:`];
		default: return [];
	}
}
const ANNOUNCE = /^additionally$|^(?:grants?|gains?|gives?)?\s*(?:the\s+)?following effects?\s*[:.]?$/i;

const OUTER = new Set(['at', 'lvmin', 'lvmax', 'lvbelow']);

// bônus com a própria conta ("... by 20% per each level of Axe Boomerang"): não depende da condição da linha de cima
const PER = /\b(?:per|for every|for each)\b/i;
/** "When equipped with Fenrir Card, ..." fora de um "Set Bonus:": só quando toda peça citada existe no jogo. */
function worn(t, ctx) {
	const m = /^when\s+equipped\s+with\s+(?:an?\s+)?([^,:]+?)\s*(?:[,:]\s*(.*))?$/i.exec(t);
	if (!m || !ctx.piece) return null;
	const or = /\s+or\s+/i.test(m[1]);
	const found = m[1].split(or ? /\s+or\s+/i : /\s+and\s+/i).map(n => ctx.piece(bare(n)));
	if (found.includes(null)) return null;
	return { kind: 'worn', text: found.map(p => C('990099', p.name)).join(or ? ' or ' : ' and '), rest: (m[2] || '').trim() };
}
/** Duas condições na mesma linha ("When equipped by A, X. When equipped by B, Y."): uma linha para cada. */
function sentences(line) {
	const at = [...line.matchAll(/\.\s+(?=(?:when|if|for every|for each)\s)/gi)].find(m => condicao(line.slice(m.index + m[0].length)));
	return at ? [line.slice(0, at.index + 1), ...sentences(line.slice(at.index + at[0].length))] : [line];
}
/** Linhas de um bloco → [{ conds: [...], lines: [...] }]. O 1º grupo sem condição é o que vale sempre. */
function groups(lines, inSet, raw, ctx = {}) {
	const out = [{ conds: [], lines: [] }];
	const always = out[0];
	let cur = always, outer = null, closed = false;
	for (const line of lines.flatMap(sentences)) {
		let t = strip(line), conds = [], c;
		const gr = (/^\[grade\s+([A-D])\]\s*:?\s*(.*)$/i.exec(t) || /^grade\s+([A-D])\s*:\s*(.*)$/i.exec(t));
		if (gr) { conds.push({ kind: 'grade', g: gr[1] }); t = gr[2]; outer = conds[0]; }
		while (t && (c = condicao(t))) { conds.push(c); t = c.rest; }
		if (!conds.length && (c = worn(t, ctx))) { conds.push(c); t = c.rest; outer = null; }
		if (conds.length) {
			// condição sozinha na linha ("When refined to +10 or higher,") vale para as de outro tipo logo abaixo dela; fora de conjunto,
			// também para as que vêm depois dos bônus dela no mesmo bloco ("Base Level 100 or higher: ... For every 7 Base Levels")
			const bare0 = cur.conds.length && !cur.lines.length;
			if (!gr && outer && (outer.kind === 'grade' || (outer.kind !== conds[0].kind && (bare0 || (!inSet && OUTER.has(outer.kind)))))) {
				conds.unshift(outer);
				if (bare0 && cur.conds.length === 1) out.pop();
			} else if (!gr) outer = !t && conds.length === 1 ? conds[0] : null;
			if (ANNOUNCE.test(t)) t = '';
			cur = { conds, lines: t ? [t] : [] };
			out.push(cur);
			closed = (inSet || conds[0].kind === 'learned') && !gr && !!t && /\.$/.test(t);
			continue;
		}
		if (LOOKS.test(t)) raw.push(t);
		if (closed && (inSet || PER.test(t))) { always.lines.push(line); continue; }
		cur.lines.push(line);
	}
	return out.filter(g => g.conds.length || g.lines.length);
}

// ---------------------------------------------------------------- blocos
/** Peças do "Set Bonus:" sem o próprio item: { text, list, names, or } ou null (lista que não dá para citar). */
function setPieces(names, ctx) {
	const own = (ctx.self || []).map(key);
	const near = n => own.some(o => o === key(n) || (key(n).length > 8 && o.length > 8 && (o.startsWith(key(n)) || key(n).startsWith(o))));
	let or = false;
	const list = [];   // cada entrada = as alternativas escritas na mesma linha
	for (const n of names) { if (/^or$/i.test(n)) or = true; else list.push(alternatives(n)); }
	let other = list.filter(a => !own.includes(key(a[0])));
	// nome do próprio item com erro de escrita ("Ultio Magic Cloack-LT"): é o primeiro da lista
	if (other.length === list.length && list.length > 1) other = list.some(a => near(a[0])) ? list.filter(a => !near(a[0])) : list.slice(1);
	if (!other.length || other.length > 8) return null;
	const find = n => {
		const series = /^(?:all type\s+)?(.*?)\s+(?:weapons?\s+series|weapons?)$/i.exec(bare(n));   // "Dim Glacier Weapon Series", "All type OS-AD Weapon"
		const p = ctx.piece?.(bare(n));
		if (!p && /:|^excluding/i.test(n)) return null;
		return p || { name: series ? `any ${series[1]} weapon` : bare(n), card: / card$/i.test(bare(n)), locs: series ? ['Right_Hand'] : [] };
	};
	// linhas "OR" entre as peças: qualquer uma serve; sem elas, todas são necessárias
	const sets = (or ? [other.flat()] : other).map(a => a.map(find));
	if (sets.some(a => a.includes(null))) return null;
	const once = a => a.filter((p, i) => a.findIndex(q => q.name === p.name) === i);
	const tint = once(sets.map(a => ({ name: once(a).map(p => C('990099', p.name)).join(' or ') }))).map(x => x.name);
	const text = tint.length < 2 ? tint[0] : `${tint.slice(0, -1).join(', ')} and ${tint[tint.length - 1]}`;
	return { text, list: once(sets.flat()), or: sets.some(a => once(a).length > 1) };
}
/** "Fire Arrow OR Holy Arrow", "Mysteltainn/Ogretooth/Executioner Card", "Automatic Armor Type A/B" → uma por alternativa. */
function alternatives(n) {
	const cards = /^([^()]+\/[^()]+) Card$/.exec(n);
	if (cards) return cards[1].split('/').map(x => `${x.trim()} Card`);
	const last = /^(.+\s)([^\s()/]+)\/([^\s()/]+)$/.exec(n);
	if (last) return [last[1] + last[2], last[1] + last[3]];
	// "Suspicious Fin (White/Black/Blue) [1]": o tooltip procura por pedaço do nome, então o nome sem a cor acha qualquer uma
	return n.replace(/\s*\([^()/]+\/[^()]+\)/, '').split(/\s+or\s+/i);
}
const TO_BLOCK = new Set(['oat', 'ograde', 'ograde+oat', 'settotal', 'setevery']);

function setBlock(lines, ctx, raw) {
	const first = strip(lines[0]).replace(/^set bonus\s*:?\s*/i, '');
	let i = 1;
	while (!first && i < lines.length && !strip(lines[i])) i++;
	const names = first ? [first] : [];
	// as peças vão até a linha em branco; sem ela (bloco colado), até a primeira linha sem a cor de peça
	const blank = lines.findIndex((l, k) => k > i && !strip(l));
	const own = new Set((ctx.self || []).map(key));
	const painted = l => own.has(key(l)) || (!/[.,:]$/.test(strip(l)) && !!ctx.piece?.(bare(l))) || /^\s*\^4D4DFF.*\^000000\s*$/i.test(l) || /^or$/i.test(strip(l));
	if (!first) while (i < lines.length && strip(lines[i]) && (painted(lines[i]) || (blank > 0 && i < blank && names.length < 2))) names.push(strip(lines[i++]));
	const body = lines.slice(i).filter(l => strip(l));
	const set = setPieces(names, ctx);
	if (!set) return [[C('CC3D3D', 'Set Bonus') + ':', ...names.map(n => (/^or$/i.test(n) ? n : C('990099', n))), ...emit(groups(body, true, raw), n => named(n, null, ctx), ctx)]];
	const place = n => named(n, set, ctx);
	const gs = groups(body, true, raw);
	// condição da peça do conjunto sai num bloco próprio, logo abaixo: o tooltip o trata como "do conjunto acima" e acende sozinho
	const out = [], inside = gs.filter(g => !g.conds.length || !movable(g, set, ctx)), apart = gs.filter(g => g.conds.length && movable(g, set, ctx));
	// conjunto só com bônus condicionais: o primeiro fica junto, para o cabeçalho não sair vazio
	if (!inside.length && apart.length) inside.push(apart.shift());
	const only = set.list.length === 1 && !set.or ? set.list[0] : null;
	const compounded = only?.card && !ctx.card && ctx.slots > 0 && only.locs.some(l => (ctx.locs || []).includes(l)) && !gs.some(g => g.conds.length);
	out.push([`When ${compounded ? 'compounded' : 'equipped'} with ${set.text}:`, ...emit(inside, place, ctx)]);
	for (const g of apart) out.push(emit([g], place, ctx));
	return out;
}
function movable(g, set, ctx) {
	if (!TO_BLOCK.has(g.conds[0].kind)) return false;
	if (!/^ograde/.test(g.conds[0].kind)) return true;
	// grau só continua o conjunto quando a peça citada é uma das dele
	const p = strip(named(g.conds[0].piece, set, ctx)).toLowerCase();
	return [strip(set.text), ...set.list.map(x => x.name)].some(x => x.toLowerCase() === p);
}
/** Peça citada na condição: o nome da peça do conjunto que fica naquele encaixe, o encaixe ("equipped Weapon") ou o nome do jogo. */
function named(text, set, ctx) {
	const slot = slotOf(text);
	if (slot) {
		const at = set ? set.list.filter(p => !p.card && p.locs.some(l => slot[2].includes(l))) : [];
		if (at.length === 1 && !set.or) return C('990099', at[0].name);
		if (at.length === 2 && set.or && set.list.length === 2) return set.text;
		return `equipped ${C('990099', slot[1])}`;
	}
	return alternatives(text).map(n => C('990099', ctx.piece?.(n)?.name || n)).join(' or ');
}
function emit(gs, place, ctx) {
	const out = [];
	for (const g of gs) {
		const hs = g.conds.flatMap(c => heads(c, place));
		const body = g.lines.map(l => skills(l.replace(/\s+$/, ''), ctx));
		if (body.length && hs.length) body[0] = upper(body[0]);
		if (g.conds[0]?.kind === 'grade' && g.conds.length === 1 && body.length) out.push(`${hs[0]} ${body[0]}`, ...body.slice(1));
		else out.push(...hs, ...body);
	}
	return out;
}
/** Pinta nome de skill ainda sem cor: [Nome], nome de duas ou mais palavras, ou uma palavra só quando o contexto diz que é skill. */
function skills(line, ctx) {
	if (!ctx.skills?.size || /\^(?!000000)[0-9a-fA-F]{6}/.test(line)) return line;
	let s = line.replace(/\[([^\]]+)\]/g, (m, n) => (ctx.skills.has(n.trim()) ? C('009900', n.trim()) : m));
	const word = String.raw`[A-Z][\w'’\-]*`;
	const run = new RegExp(String.raw`\^009900[^^]*\^000000|${word}(?:(?:\s+(?:of|the|to|in|and|for|with|from|at|a|-)){0,2}\s+${word})*`, 'g');
	s = s.replace(run, (m, at, all) => {
		if (m.startsWith('^')) return m;
		// a maior skill que começa em cada palavra do trecho ("Increases Cross Rain" → "Cross Rain")
		const words = m.split(' ');
		const out = [];
		let pos = at;
		for (let i = 0; i < words.length;) {
			let hit = 0;
			for (let j = Math.min(words.length, i + 8); j > i; j--) {
				const n = words.slice(i, j).join(' ');
				if (!ctx.skills.has(n)) continue;
				const before = all.slice(0, pos), after = all.slice(pos + n.length);
				if (j - i > 1 || /^\s+(?:skill\s+)?(?:damage|cooldown|skill|lv|level|cast)\b/i.test(after) || /(?:\blv\.?\s*\d+|\blevel\s+\d+|\busing|\buse|\bcasting|\bcasts?|\bcooldown of)\s+$/i.test(before)) { hit = j - i; break; }
			}
			const n = words.slice(i, i + (hit || 1)).join(' ');
			out.push(hit ? C('009900', n) : n);
			pos += n.length + 1;
			i += hit || 1;
		}
		return out.join(' ');
	});
	return s;
}

// ---------------------------------------------------------------- ficha (fim da descrição)
const LABEL = { type: 'Type', class: 'Class', def: 'Defense', defense: 'Defense', location: 'Position', position: 'Position', 'compound on': 'Compound on', 'compounds on': 'Compound on',
	weight: 'Weight', attack: 'Attack', 'magic attack': 'Magic Attack', 'weapon level': 'Weapon Level', 'armor level': 'Armor Level', 'armor lv': 'Armor Level',
	property: 'Property' };
const LEVEL = /^(?:required (?:level|lv)|requires level|base level)$/, JOB = /^(?:class|jobs?|usable by|equipped(?: by)?|equippable by|applicable jobs?)$/;
const KINDS = /^(?:armor|shoes|garment|headgear|shield|accessor(?:y|ies)\b.*|costume.*|shadow.*|weapon|special enchant|card)$/i;
const statOf = l => { const m = /^([A-Za-z][A-Za-z ]{1,20}?)\s*:\s*(.*)$/.exec(strip(l)); return m && { label: m[1].trim(), k: m[1].trim().toLowerCase(), value: m[2] }; };
const isStat = l => { const s = statOf(l); return !!s && (s.k in LABEL || LEVEL.test(s.k) || JOB.test(s.k)); };

function ficha(lines) {
	const rows = [], req = { lv: '', jobs: '' };
	let odd = false;
	const typed = lines.some(l => statOf(l)?.k === 'type');
	for (const l of lines) {
		const s = statOf(l);
		if (!s) { rows.push(l.trim()); odd = true; continue; }
		if (!s.value) continue;
		if (LEVEL.test(s.k)) req.lv = s.value;
		else if (s.k === 'class' && !typed && !rows.some(r => r.includes('Type:')) && KINDS.test(s.value)) rows.push(`${C('0000CC', 'Type:')} ${s.value}`);
		else if (JOB.test(s.k)) req.jobs = s.value;
		else {
			if (!(s.k in LABEL)) odd = true;
			rows.push(`${C('0000CC', `${LABEL[s.k] || s.label}:`)} ${s.value}`);
		}
	}
	const need = [req.lv && `Base Level ${req.lv}`, req.jobs].filter(Boolean);
	if (!need.length) return [rows];
	// linha que o tooltip não conhece como atributo: tudo num bloco só, senão ele não reconhece a ficha
	if (odd) return [[...rows, ...(req.lv ? [`${C('0000CC', 'Required Level:')} ${req.lv}`] : []), ...(req.jobs ? [`${C('0000CC', 'Jobs:')} ${req.jobs}`] : [])]];
	return [rows, [C('0000CC', 'Requirement:'), ...need]].filter(b => b.length);
}

/** Texto antigo: duas linhas da ficha numa só ("Type : Helm Defense : 0"), nível pedido no alto, "20\\%" e "100%%". */
function oldText(lines) {
	const level = [], out = [];
	for (const l of lines) {
		const t = l.replace(/\\%|%%/g, '%');
		if (/^(?:requires? level|usable by)\s*:/i.test(strip(t))) { level.push(t); continue; }
		const two = /^(\s*[A-Za-z][A-Za-z ]+?\s*:\s*.+?)\s+((?:def|defense|weight)\s*:.*)$/i.exec(t);
		if (two && isStat(two[1]) && isStat(two[2])) out.push(two[1], two[2]);
		else out.push(t);
	}
	// a ficha é o fim do texto: sem linha em branco antes dela, separa aqui
	let at = out.length;
	while (at > 0 && (isStat(out[at - 1]) || !strip(out[at - 1]))) at--;
	const end = out.slice(at).filter(l => strip(l));
	// arma: o ataque dela vem solto, colado no último bônus ("ATK + 360, MATK + 160"), e não faz parte da condição de cima
	const base = /^(?:ATK \+ ?(\d+)\s*,\s*)?MATK \+ ?(\d+)$/i.exec(at ? strip(out[at - 1]) : '');
	if (base && end.some(l => statOf(l)?.k === 'weapon level')) {
		at--;
		end.push(...(base[1] && !end.some(l => statOf(l)?.k === 'attack') ? [`Attack : ${base[1]}`] : []), `Magic Attack : ${base[2]}`);
	}
	return end.length || level.length ? [...out.slice(0, at), '', ...end, ...level] : out;
}

// ---------------------------------------------------------------- a descrição inteira
export function padronizar(lines, ctx = {}) {
	const raw = [];
	const blocks = [[]];
	// texto antigo do iRO: nenhum separador, só linha em branco entre os blocos
	const loose = !lines.some(l => isSep(l) || /^set bonus\s*:/i.test(strip(l)));
	if (loose) { ctx = { ...ctx, loose }; lines = oldText(lines); }
	for (const l of lines) { if (isSep(l) || (loose && !strip(l))) blocks.push([]); else blocks[blocks.length - 1].push(l); }
	while (blocks.length > 1 && !blocks[blocks.length - 1].some(l => strip(l))) blocks.pop();
	const out = [];
	blocks.forEach((b, n) => {
		if (!b.some(l => strip(l))) return;
		const filled = b.filter(l => strip(l));
		if (n === blocks.length - 1) {
			const at = filled.findIndex(isStat);
			if (at >= 0 && filled.slice(at).filter(isStat).length * 2 > filled.length - at) {
				if (at > 0) out.push(...block(filled.slice(0, at), ctx, raw));
				out.push(...ficha(filled.slice(at)));
				return;
			}
		}
		out.push(...block(b, ctx, raw));
	});
	return { lines: out.filter(b => b.length).flatMap((b, i) => (i ? [SEP, ...b] : b)), raw };
}
function block(b, ctx, raw) {
	while (b.length && !strip(b[0])) b = b.slice(1);
	if (/^set bonus\s*:?$/i.test(strip(b[0])) && worn(strip(b.find((l, i) => i && strip(l))), ctx)) b = b.slice(1);   // o título repete a linha de baixo
	if (/^set bonus\s*(?::|$)/i.test(strip(b[0]))) return setBlock(b, ctx, raw);
	const filled = b.filter(l => strip(l));
	const title = /^\[(?:(\w+)\s+)?(?:grade bonus(?: effects)?|bonus by grade)\]$/i.exec(strip(filled[0]));
	const place = n => named(n, null, ctx);
	if (title?.[1] && slotOf(title[1])) {
		// "[Shoes Grade Bonus]": o grau é o da peça vestida naquele encaixe, não o deste item
		const gs = groups(filled.slice(1), false, raw);
		for (const g of gs) for (const c of g.conds) if (c.kind === 'grade') Object.assign(c, { kind: 'ograde', piece: slotOf(title[1])[1] });
		return [[C('CC3D3D', strip(filled[0])), ...emit(gs, place, ctx)]];
	}
	if (title) return [[C('CC3D3D', '[Grade Bonus]'), ...emit(groups(filled.slice(1), false, raw), place, ctx)]];
	const gs = groups(filled, false, raw, ctx);
	// texto antigo, sem separador: cada condição ganha o bloco dela
	return ctx.loose ? gs.map(g => emit([g], place, ctx)) : [emit(gs, place, ctx)];
}

// Condição escrita de um jeito que o tooltip não lê, numa descrição que já está no nosso formato: conserta só a linha.
const EACH = C('0000FF', 'For each Refine Level') + ':';
const LINHAS = [
	[/^if refine to\s*\+\s*(\d+)$/i, m => [`${C('0000FF', `Refine Level +${m[1]}`)}:`]],
	[/^(?:when\s+)?refine level of\s+(.+?)(?:\s+at least)?\s+\+(\d+)(?:\s+or\s+higher)?\s*:$/i, m => (/\b(?:is|are|each|total)\b/i.test(m[1]) ? null : heads({ kind: 'oat', piece: m[1], n: m[2] }, p => C('990099', p)))],
	[/^when\s+(.+?)'s refine level\s+\+(\d+)\s*:$/i, m => heads({ kind: 'oat', piece: m[1], n: m[2] }, p => C('990099', p))],
	[/^every refine(?: refine level:)?\s+(?:add\s+)?(?!of\b|increases the chance)\S/i, (m, raw) => [EACH, upper(raw.trim().replace(/^every refine(?: refine level:)?\s+(?:add\s+)?/i, ''))]],
	[/^for each refine level,\s*\S/i, (m, raw) => [EACH, upper(raw.trim().replace(/^for each refine level,\s*/i, ''))]],
	[/^grade\s+([A-D])\s*:$/i, m => [`[Grade ${m[1].toUpperCase()}]:`]],
];
/** Só as linhas mal escritas de uma descrição nossa; as outras voltam iguais. */
export function consertar(lines) {
	return lines.flatMap(raw => {
		const t = strip(raw);
		for (const [re, make] of LINHAS) { const m = re.exec(t); const r = m && make(m, raw.trimEnd()); if (r) return r; }
		return [raw];
	});
}

const DescPadrao = { SEP, padronizar, consertar, foraDoPadrao, condicao };
export default DescPadrao;
