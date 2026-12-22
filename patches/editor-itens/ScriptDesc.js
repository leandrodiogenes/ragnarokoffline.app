/**
 * ScriptDesc — "Gerar descrição" da aba Bônus do Editor de itens (#934, #920): monta, a partir do Script do item, as linhas da
 * descrição no padrão das descrições oficiais (em inglês, como o resto do texto do item) e no formato que o ItemTooltip
 * reconhece (os cabeçalhos são os do DescModels: "Refine Level +N:", "For each N Refine Levels:").
 *
 *   import ScriptDesc from './ScriptDesc.js';
 *   const { lines, skipped } = ScriptDesc.generate(script);   // lines: texto pronto; skipped: linhas do script sem tradução
 *
 * É uma sugestão: o que não reconhece vai para `skipped` (a janela mostra), nunca vira texto inventado.
 */

const STAT = { bStr: 'STR', bAgi: 'AGI', bVit: 'VIT', bInt: 'INT', bDex: 'DEX', bLuk: 'LUK', bPow: 'POW', bSta: 'STA', bWis: 'WIS', bSpl: 'SPL', bCon: 'CON', bCrt: 'CRT' };
// bônus de 1 valor: [texto, sufixo] (o sinal vem do valor)
const ONE = {
	bAllStats: ['All Stats', ''], bAgiVit: ['AGI and VIT', ''], bAgiDexStr: ['STR, AGI and DEX', ''],
	bMaxHP: ['MaxHP', ''], bMaxHPrate: ['MaxHP', '%'], bMaxSP: ['MaxSP', ''], bMaxSPrate: ['MaxSP', '%'], bMaxAP: ['MaxAP', ''],
	bAtk: ['ATK', ''], bAtk2: ['ATK', ''], bBaseAtk: ['ATK', ''], bAtkRate: ['ATK', '%'], bWeaponAtkRate: ['Weapon ATK', '%'],
	bMatk: ['MATK', ''], bMatkRate: ['MATK', '%'], bWeaponMatkRate: ['Weapon MATK', '%'],
	bDef: ['DEF', ''], bDefRate: ['DEF', '%'], bDef2: ['Soft DEF', ''], bMdef: ['MDEF', ''], bMdefRate: ['MDEF', '%'], bMdef2: ['Soft MDEF', ''],
	bHit: ['HIT', ''], bHitRate: ['HIT', '%'], bFlee: ['FLEE', ''], bFleeRate: ['FLEE', '%'], bFlee2: ['Perfect Dodge', ''], bFlee2Rate: ['Perfect Dodge', '%'],
	bCritical: ['CRI', ''], bCriticalRate: ['CRI', '%'], bCritAtkRate: ['Critical damage', '%'], bAspd: ['ASPD', ''], bAspdRate: ['ASPD', '%'],
	bLongAtkRate: ['Long-ranged physical damage', '%'], bShortAtkRate: ['Melee physical damage', '%'], bHealPower: ['Healing skills effectiveness', '%'],
	bHealPower2: ['Healing received', '%'], bHPrecovRate: ['Natural HP recovery', '%'], bSPrecovRate: ['Natural SP recovery', '%'],
	bSpeedRate: ['Movement speed', '%'], bSpeedAddRate: ['Movement speed', '%'], bPAtk: ['P.ATK', ''], bSMatk: ['S.MATK', ''], bRes: ['RES', ''],
	bMRes: ['MRES', ''], bHPlus: ['H.PLUS', ''], bCRate: ['C.RATE', ''], bNearAtkDef: ['Damage from melee physical attacks', '%', -1],
	bLongAtkDef: ['Damage from long-ranged physical attacks', '%', -1], bMagicAtkDef: ['Damage from magical attacks', '%', -1],
	bMiscAtkDef: ['Damage from neutral attacks', '%', -1],
};
// valores negativos são "melhores" (menos tempo): o texto diz "-n%" com o valor como está
const TIME = { bCastrate: 'Variable Casting Time', bVariableCastrate: 'Variable Casting Time', bDelayrate: 'After Cast Delay', bFixedCastrate: 'Fixed Casting Time' };
const MS = { bFixedCast: 'Fixed Casting Time', bVariableCast: 'Variable Casting Time' };
const nice = c => String(c).replace(/^(RC|RC2|Ele|Size|Class)_/, '').replace(/([a-z])([A-Z])/g, '$1-$2').replace(/_/g, ' ');
const RACE = { DemiHuman: 'Demi-Human', DemiPlayer: 'Demi-Human player', Demihuman: 'Demi-Human', Brute: 'Brute', Plant: 'Plant', Insect: 'Insect', Fish: 'Fish',
	Demon: 'Demon', Angel: 'Angel', Dragon: 'Dragon', Formless: 'Formless', Undead: 'Undead', All: 'all' };
const race = c => RACE[String(c).replace(/^RC_/, '')] || nice(c);
const ele = c => nice(c).replace(/^All$/, 'all');
const size = c => ({ Small: 'Small', Medium: 'Medium', Large: 'Large', All: 'all' }[String(c).replace(/^Size_/, '')] || nice(c));
const cls = c => ({ Class_Boss: 'Boss class', Class_Normal: 'Normal class', Class_All: 'all class', Class_Guardian: 'Guardian' }[c] || nice(c));
const TWO = {
	bAddRace: (a, n) => `Physical damage against ${race(a)} race monsters ${n}%.`,
	bMagicAddRace: (a, n) => `Magical damage against ${race(a)} race monsters ${n}%.`,
	bSubRace: (a, n) => `Damage from ${race(a)} race monsters ${neg(n)}%.`,
	bAddEle: (a, n) => `Physical damage against ${ele(a)} property monsters ${n}%.`,
	bMagicAddEle: (a, n) => `Magical damage against ${ele(a)} property monsters ${n}%.`,
	bSubEle: (a, n) => `Damage from ${ele(a)} property attacks ${neg(n)}%.`,
	bMagicAtkEle: (a, n) => `Magical damage with ${ele(a)} property ${n}%.`,
	bAddSize: (a, n) => `Physical damage against ${size(a)} size monsters ${n}%.`,
	bMagicAddSize: (a, n) => `Magical damage against ${size(a)} size monsters ${n}%.`,
	bSubSize: (a, n) => `Damage from ${size(a)} size monsters ${neg(n)}%.`,
	bAddClass: (a, n) => `Physical damage against ${cls(a)} monsters ${n}%.`,
	bMagicAddClass: (a, n) => `Magical damage against ${cls(a)} monsters ${n}%.`,
	bSubClass: (a, n) => `Damage from ${cls(a)} monsters ${neg(n)}%.`,
	bIgnoreDefRaceRate: (a, n) => `Ignores ${n.replace(/^\+/, '')}% physical defense of ${race(a)} race monsters.`,
	bIgnoreMdefRaceRate: (a, n) => `Ignores ${n.replace(/^\+/, '')}% magical defense of ${race(a)} race monsters.`,
	bIgnoreDefClassRate: (a, n) => `Ignores ${n.replace(/^\+/, '')}% physical defense of ${cls(a)} monsters.`,
	bSkillAtk: (a, n) => `Increases damage of ^009900${skill(a)}^000000 by ${n.replace(/^\+/, '')}%.`,
	bSkillCooldown: (a, n) => `Reduces ^009900${skill(a)}^000000 cooldown by ${String(-num(n) / 1000).replace(/^-/, '-')} seconds.`,
	bVariableCastrate: (a, n) => `Variable Casting Time of ^009900${skill(a)}^000000 ${n}%.`,
	bAddEff: (a, n) => `Adds a ${num(n) / 100}% chance of inflicting ^663399${nice(String(a).replace(/^Eff_/, ''))}^000000 on the target when dealing physical damage.`,
	bResEff: (a, n) => `Increases resistance to ^663399${nice(String(a).replace(/^Eff_/, ''))}^000000 status by ${num(n) / 100}%.`,
	bHPDrainRate: (a, n) => `Adds a ${num(a) / 10}% chance to absorb ${num(n)}% of physical damage dealt as HP.`,
	bSPDrainRate: (a, n) => `Adds a ${num(a) / 10}% chance to absorb ${num(n)}% of physical damage dealt as SP.`,
};
let skillName = s => s.replace(/^"|"$/g, '');
const skill = s => skillName(String(s));
const num = n => Number(String(n).replace(/\s/g, '')) || 0;
const sign = n => (String(n).startsWith('-') ? String(n) : `+${n}`);
const neg = n => { const s = String(n).replace(/^\+/, ''); return s.startsWith('-') ? `+${s.slice(1)}` : `-${s}`; };

/** Valor do bônus. Número puro → "+5"; "5*(getrefine()/2)" ou "5*(.@r/2)" → { per: 2, v: "+5" }; resto → null (não traduz). */
function value(expr) {
	const e = String(expr).replace(/\s/g, '');
	if (/^-?\d+$/.test(e)) return { v: sign(e) };
	let m = /^(-?\d+)\*\(?(?:getrefine\(\)|\.@\w+)\/(\d+)\)?$/.exec(e) || /^\(?(?:getrefine\(\)|\.@\w+)\/(\d+)\)?\*(-?\d+)$/.exec(e);
	if (m) return /^\(?(?:getrefine|\.@)/.test(e) ? { v: sign(m[2]), per: Number(m[1]) } : { v: sign(m[1]), per: Number(m[2]) };
	m = /^(-?\d+)\*(?:getrefine\(\)|\.@\w+)$/.exec(e) || /^(?:getrefine\(\)|\.@\w+)\*(-?\d+)$/.exec(e);
	if (m) return { v: sign(m[1]), per: 1 };
	if (/^(?:getrefine\(\)|\.@\w+)$/.test(e)) return { v: '+1', per: 1 };
	return null;
}

/** "if (cond) resto" com parênteses equilibrados → [_, cond, '{' | undefined, resto], ou null. */
function ifOf(raw) {
	const m = /^if\s*\(/.exec(raw);
	if (!m) return null;
	let depth = 1, i = m[0].length;
	for (; i < raw.length && depth; i++) depth += raw[i] === '(' ? 1 : raw[i] === ')' ? -1 : 0;
	if (depth) return null;
	const cond = raw.slice(m[0].length, i - 1);
	const rest = raw.slice(i).trim();
	return rest.startsWith('{') ? [raw, cond, '{', rest.slice(1).trim()] : [raw, cond, undefined, rest];
}

/** Uma linha "bonus ..." → texto, ou null. */
function line(stmt) {
	const m = /^(bonus[2-5]?)\s+(b\w+)\s*,\s*(.+?)\s*;?$/.exec(stmt.trim());
	if (!m) return null;
	const [, cmd, name, rest] = m;
	const args = rest.split(',').map(s => s.trim());
	const last = value(args[args.length - 1]);
	if (!last) return null;
	let text = null;
	if (cmd === 'bonus') {
		if (STAT[name]) text = `${STAT[name]} ${last.v}`;
		else if (ONE[name]) {
			const [t, pct, inv] = ONE[name];
			text = `${t} ${inv ? neg(last.v.replace(/^\+/, '')) : last.v}${pct}.`;
		} else if (TIME[name]) text = `${TIME[name]} ${last.v}%.`;
		else if (MS[name]) text = `${MS[name]} ${last.v.startsWith('-') ? '-' : '+'}${Math.abs(num(last.v)) / 1000} seconds.`;
	} else if (cmd === 'bonus2' && TWO[name] && args.length === 2) text = TWO[name](args[0], last.v);
	if (!text) return null;
	return { text: text.replace(/^([A-Z.]+ [+-]\d+)$/, '$1'), per: last.per || 0 };
}
const refs = n => (n > 1 ? `${n} Refine Levels` : 'Refine Level');

/**
 * Gera a descrição a partir do script. Entende: linhas de bônus soltas, `if (getrefine() >= N) { ... }` (ou sem chaves, uma
 * linha), `.@r = getrefine();` e valores multiplicados pelo refino ("5*(getrefine()/2)").
 */
export function generate(script, { skillNames } = {}) {
	if (skillNames) skillName = s => skillNames(String(s).replace(/^"|"$/g, '')) || String(s).replace(/^"|"$/g, '');
	const out = [], skipped = [], blocks = new Map(), per = new Map();
	const push = (head, text) => {
		if (!head) { out.push(text); return; }
		if (!blocks.has(head)) blocks.set(head, []);
		blocks.get(head).push(text);
	};
	// tira comentários e junta em comandos (um por ;), lembrando os blocos de if
	const src = String(script || '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
	const tokens = src.replace(/\r/g, '').split('\n').map(s => s.trim()).filter(Boolean);
	const stack = [];
	let pendingIf = null;
	for (let raw of tokens) {
		// "if (...) {" , "} else {", "}" e "if (...) bonus ...;" na mesma linha
		let m;
		while (raw) {
			if ((m = /^\}\s*(.*)$/.exec(raw))) { stack.pop(); raw = m[1]; continue; }
			if (/^(?:autobonus\d?|bonus_script|skill|itemskill|sc_start\d?|getitem|specialeffect\d?|heal|percentheal|itemheal)\b/.test(raw)) {
				skipped.push(raw);
				raw = '';
				continue;
			}
			if ((m = ifOf(raw))) {
				const cond = m[1].replace(/\s/g, '');
				const r = /^getrefine\(\)>=(\d+)$/.exec(cond) || /^\.@\w+>=(\d+)$/.exec(cond);
				const r2 = /^getrefine\(\)>(\d+)$/.exec(cond) || /^\.@\w+>(\d+)$/.exec(cond);
				const head = r ? `Refine Level +${r[1]}:` : r2 ? `Refine Level +${Number(r2[1]) + 1}:` : `(?) ${m[1]}`;
				if (!r && !r2) skipped.push(`if (${m[1]})`);
				if (m[2]) { stack.push(head); raw = m[3]; continue; }
				pendingIf = head;
				raw = m[3];
				continue;
			}
			if ((m = /^else\b\s*(\{)?\s*(.*)$/.exec(raw))) { skipped.push('else'); if (m[1]) stack.push('(?) else'); raw = m[2]; continue; }
			if (raw === '{') { stack.push(pendingIf || '(?)'); pendingIf = null; raw = ''; continue; }
			const semi = raw.indexOf(';');
			const stmt = semi >= 0 ? raw.slice(0, semi + 1) : raw;
			raw = semi >= 0 ? raw.slice(semi + 1).trim() : '';
			const head = pendingIf || stack[stack.length - 1] || '';
			pendingIf = null;
			if (/^\.@\w+\s*=\s*getrefine\(\)\s*;?$/.test(stmt)) continue;
			if (/^(?:hateffect|setfont|end|close)\b/.test(stmt)) continue;
			const l = line(stmt);
			if (!l || head.startsWith('(?)')) { skipped.push(stmt); continue; }
			if (l.per) {
				const h = `For each ${refs(l.per)}:`;
				if (!per.has(h)) per.set(h, []);
				per.get(h).push(l.text);
			} else push(head, l.text);
		}
	}
	const lines = [...out];
	for (const [h, list] of [...blocks, ...per]) {
		lines.push(`^0000FF${h.replace(/:$/, '')}^000000:`, ...list);
	}
	return { lines, skipped };
}

export default { generate };
