/**
 * NpcMigra — NPC do jogo trazido para o editor (#1514). O servidor manda o script dele (`@npcedui origem <gid>`, npcmigra.hpp) e aqui ele vira:
 *   - conversa, se o script só usa o que o catálogo tem (falas, opções, itens, zeny, bênção, viagem...): fica pronto para editar em formulário;
 *   - loja, se é uma loja;
 *   - Script livre, com tudo o que ele faz, se ele usa rótulos, eventos ou temporizador.
 *   Dentro da conversa, o que o catálogo não tem vira a ação "Código", e a fala que muda conforme o jogador vira um desvio.
 *   convert(corpo, empilha(id), nome dele) -> { pages } | { why }        // sem nada do jogo: dá para testar com qualquer arquivo de script (tools/npcs/migrar.mjs)
 *   bring(resposta, todos) -> npc                // o NPC pronto para virar rascunho, com `swaps` = quem ele substitui
 * O original não é apagado: some enquanto o nosso está no mapa, e volta se o nosso for apagado.
 */
import { stackable } from 'UI/Components/ItemBadges/ItemBadges.js';
import { blankGo, blankMore, blankOption, blankPage, write } from './NpcTexto.js';

const decode = s => { try { return decodeURIComponent(s); } catch { return ''; } };
const SC = { SC_BLESSING: 'bless', SC_INCREASEAGI: 'agi', SC_KYRIE: 'kyrie', SC_MAGNIFICAT: 'magni', SC_GLORIA: 'gloria', SC_IMPOSITIO: 'impo', SC_ANGELUS: 'angelus', SC_ASSUMPTIO: 'assum', SC_SUFFRAGIUM: 'suffra' };
const TALK = new Set(['mes', 'next', 'close', 'close2', 'close3', 'end', 'clear', 'select', 'menu', 'prompt']);
/** Dependem de rótulos ou de eventos do próprio script: numa conversa nossa não haveria aonde ir. */
const STAYS = new Set(['goto', 'callsub', 'return', 'function', 'initnpctimer', 'startnpctimer', 'stopnpctimer', 'attachnpctimer', 'waitingroom', 'menu']);
const PAGES = 40, CODES = 24, RAW = 3000;   // RAW: falas durante a montagem, antes de juntar as iguais
/** Código que o jogador percebe na hora: não pode passar para antes da fala que vem antes dele. */
const SEEN = /\b(input|progressbar|sleep2?|callfunc|cutin|warp|close2?|callshop|openstorage|specialeffect2?|misceffect|soundeffect|emotion|unittalk|npctalk|donpcevent|dispbottom|announce|mapannounce)\b/i;
/** Só guarda uma conta numa variável da conversa. */
const QUIET = /^(set\s+)?\.?@\w+\$?(\s*\[[^\]]*\])?\s*(,|[-+*\/]?=)/;
class No extends Error {}

// ---------------------------------------------------------------- pedaços do script
function lex(src) {
	const re = /\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/|"((?:[^"\\]|\\.)*)"|(0x[0-9a-fA-F]+|\d+)(?!\w)|([.@$#']*[A-Za-z_]\w*\$?)|(>=|<=|==|!=|&&|\|\||<<|>>|\+=|-=|\*=|\/=|\|=|&=|\+\+|--|[{}()[\],;:?<>=!+\-*/%&|^~.@$#'])/gy, out = [];
	for (let at = 0; at < src.length; at = re.lastIndex) {
		re.lastIndex = at;
		const m = re.exec(src);
		if (!m) throw new No(`letra inesperada: ${src.slice(at, at + 12)}`);
		const put = (t, v) => out.push({ t, v, from: at, to: re.lastIndex });
		if (m[1] !== undefined) put('s', m[1].replace(/\\(.)/g, '$1'));
		else if (m[2]) put('n', Number(m[2]));
		else if (m[3]) put('w', m[3]);
		else if (m[4]) put('o', m[4]);
	}
	return out;
}
/** Comandos em árvore: { c: nome, all: [pedaços] } | { if, then, else } | { switch, cases } | { loop, body } | { block } | { label }, todos com from e to. */
function parse(tokens) {
	let i = 0;
	const at = (v, k = 0) => tokens[i + k]?.t === 'o' && tokens[i + k].v === v, word = v => tokens[i]?.t === 'w' && tokens[i].v.toLowerCase() === v;
	const need = v => { if (!at(v)) throw new No(`esperava ${v}`); i++; };
	function group() { need('('); const out = []; let depth = 1; while (i < tokens.length) { if (at('(')) depth++; else if (at(')') && !--depth) { i++; return out; } out.push(tokens[i++]); } throw new No('parêntese aberto'); }
	function statement() { const from = tokens[i]?.from, s = body(); s.from = from; s.to = tokens[i - 1]?.to; return s; }
	function body() {
		if (at('{')) { i++; const b = []; while (!at('}')) { if (i >= tokens.length) throw new No('chave aberta'); b.push(statement()); } i++; return { block: b }; }
		if (at(';')) { i++; return { block: [] }; }
		if (word('if')) { i++; const test = group(), then = statement(); let other = null; if (word('else')) { i++; other = statement(); } return { if: test, then, else: other }; }
		if (word('while') || word('for')) { i++; group(); return { loop: true, body: statement() }; }
		if (word('do')) { i++; const b = statement(); if (!word('while')) throw new No('do sem while'); i++; group(); need(';'); return { loop: true, body: b }; }
		if (word('switch')) {
			i++;
			const on = group(), cases = [];
			need('{');
			while (!at('}')) {
				if (word('case')) { i++; const v = tokens[i++]; if (!v || (v.t !== 'n' && v.t !== 'w')) throw new No('case estranho'); need(':'); cases.push({ v: v.v, body: [] }); }
				else if (word('default')) { i++; need(':'); cases.push({ v: null, body: [] }); }
				else { if (!cases.length || i >= tokens.length) throw new No('switch'); cases.at(-1).body.push(statement()); }
			}
			i++;
			return { switch: on, cases };
		}
		const first = tokens[i];
		if (!first) throw new No('fim inesperado');
		if (first.t === 'w' && at(':', 1)) { i += 2; return { label: first.v }; }
		const all = [];
		while (!at(';')) { if (i >= tokens.length || at('{') || at('}')) throw new No(`“${first.v}” sem ponto e vírgula`); all.push(tokens[i++]); }
		i++;
		return { c: String(first.v).toLowerCase(), all };
	}
	const out = [];
	while (i < tokens.length) out.push(statement());
	return out;
}
const kids = s => (s.block || (s.if ? [s.then, s.else] : s.switch ? s.cases.flatMap(c => c.body) : s.loop ? [s.body] : [])).filter(Boolean);
const heads = s => s.all || s.if || s.switch || [];
const any = (s, test) => test(s) || kids(s).some(x => any(x, test));
const talks = s => any(s, x => heads(x).some(w => w.t === 'w' && TALK.has(w.v.toLowerCase())));
/** Argumentos separados por vírgula, com ou sem parênteses em volta. */
function args(tokens) {
	let t = tokens;
	if (t[0]?.v === '(' && t[0].t === 'o' && t.at(-1)?.v === ')') t = t.slice(1, -1);
	const out = split(t, ',');
	return out[0].length || out.length > 1 ? out : [];
}
/** Parte os pedaços num operador, fora de parênteses. */
function split(t, by) {
	const out = [[]];
	let depth = 0;
	for (const x of t) { if (x.t === 'o' && (x.v === '(' || x.v === '[')) depth++; else if (x.t === 'o' && (x.v === ')' || x.v === ']')) depth--; if (x.t === 'o' && x.v === by && !depth) out.push([]); else out.at(-1).push(x); }
	return out;
}
const num = a => { if (a?.length === 1 && a[0].t === 'n') return a[0].v; throw new No('número que depende de conta'); };
const word = a => { if (a?.length === 1 && a[0].t === 's') return a[0].v; throw new No('texto montado na hora'); };
const clean = s => s.replace(/\^[0-9a-fA-F]{6}/g, '');
const KNOWN = { Zeny: 'zeny', BaseLevel: 'nivel', JobLevel: 'joblv' };

/** `piles(id)`: o item empilha? O que não empilha o catálogo não cobra (levaria um equipamento com carta): vira código. */
export function convert(body, piles = () => true, who = '') {
	const raw = (a, b) => body.slice(a, b).replace(/\t/g, '  '), rawOf = t => raw(t[0].from, t.at(-1).to);
	/** O que o jogador lê. Conta vira {=conta}; o nome dele, {nome}. */
	function said(t) {
		const parts = split(t, '+'), odd = p => p.some(x => x.t === 'o' && ['?', ':', '==', '&&', '||'].includes(x.v));
		return (parts.some(odd) && split(t, '?').length > 1 ? [t] : parts).map(p => {
			if (!p.length) throw new No('texto montado na hora');
			if (p.length === 1 && p[0].t === 's') return clean(p[0].v);
			const code = rawOf(p);
			if (/^strcharinfo\s*\(\s*0\s*\)$/.test(code)) return '{nome}';
			if (code.includes('}') || /\n/.test(code)) throw new No('texto montado na hora');
			return `{=${code}}`;
		}).join('');
	}
	/** As condições de um teste: as do catálogo quando dá, senão a própria conta em código. */
	function conds(t) {
		try {
			return split(t, '&&').map(p => {
				const s = p.map(x => x.v).join(' ');
				let m;
				if ((m = /^(Zeny|BaseLevel|JobLevel) (>=|>) (\d+)$/.exec(s))) return { k: KNOWN[m[1]], v: [String(Number(m[3]) + (m[2] === '>' ? 1 : 0))] };
				if ((m = /^countitem \( (\d+) \)(?: (>=|>) (\d+))?$/.exec(s))) return { k: 'item', v: [m[1], String(m[2] ? Number(m[3]) + (m[2] === '>' ? 1 : 0) : 1)] };
				if ((m = /^BaseClass == Job_(\w+)$/i.exec(s)) && JOB[m[1].toLowerCase()]) return { k: 'classe', v: [String(JOB[m[1].toLowerCase()])] };
				throw new No('conta');
			});
		} catch { return [{ k: 'codigo', v: [exprOf(t)] }]; }
	}
	function exprOf(t) { const s = rawOf(t).replace(/\s+/g, ' ').trim(); if (s.includes(';') || s.length > 1900) throw new No('conta grande demais'); return s; }

	try {
		const tree = parse(lex(body)), pages = [];
		if (tree.some(s => any(s, x => x.label))) throw new No('tem rótulos ou eventos (On…)');
		const page = (from = null) => { if (pages.length >= RAW) throw new No(`mais de ${PAGES} falas`); const p = { ...blankPage(pages.length + 1), lines: [], art: (from?.later !== undefined ? from.later : from?.art) || null }; pages.push(p); return p; };
		const turns = new Map();
		const jump = p => { const q = page(p); p.go = blankGo('p', { page: q.u }); return q; };
		const fixed = p => !p.lines.some(l => /\{(=|zeny|nivel|classe)/.test(l));   // a fala não mostra nada que o código possa mudar
		/** Página nova que continua a mesma tela: o que já foi dito vai com ela. */
		const slide = p => { const q = jump(p); if (!p.ended && fixed(p)) { q.lines = p.lines; q.done = p.done; p.lines = []; } return q; };
		const over = list => list.every(s => (s.block ? over(s.block) : ['end', 'close', 'close2', 'close3', 'cutin'].includes(s.c)));
		/** Escreve `list` a partir da página `p`. O que vem depois de um close ou de uma escolha segue em cada ramo. */
		function walk(list, p) {
			for (let i = 0; i < list.length; i++) {
				const s = list[i], rest = list.slice(i + 1);
				if (s.block) { walk([...s.block, ...rest], p); return; }
				const act = (k, ...v) => {
					const quiet = k === 'codigo' && QUIET.test(v[0]) && !SEEN.test(v[0]) && fixed(p), late = ['espera', 'mapa'].includes(k) || (k === 'codigo' && SEEN.test(v[0]));
					if (p.ended ? !quiet : p.done && (late || !fixed(p))) p = jump(p);
					const last = p.acts.at(-1); if (k === 'codigo' && last?.k === 'codigo') last.v[0] += `\n${v[0]}`; else p.acts.push({ k, v: v.map(String) });
				};
				if (any(s, x => STAYS.has(x.c) || heads(x).some(w => w.t === 'w' && w.v.toLowerCase() === 'callsub'))) throw new No('usa rótulos ou temporizador');
				if (!talks(s)) {
					const a = s.all && s.all[0].t === 'w' ? args(s.all.slice(1)) : null;
					if (a && typed(s, a, act, rest, () => p, q => { p = q; })) { if (p.go.t === 'm') return; continue; }
					act('codigo', raw(s.from, s.to).trim());
					continue;
				}
				if (s.if) { fork(s, rest, p); return; }
				if (s.switch) { choose(s, rest, p); return; }
				if (s.loop) throw new No('repetição com fala no meio');
				const a = args(s.all.slice(1));
				if (/^[.@]*@\w+$/.test(s.c) && s.all[1]?.v === '=' && s.all[2]?.t === 'w' && /^select$/i.test(s.all[2].v)) { branches(s.all.slice(3), s.all[0].v, rest, p); return; }
				if (s.c === 'set' && a.length === 2 && a[1][0]?.t === 'w' && /^select$/i.test(a[1][0].v) && a[0].length === 1) { branches(a[1].slice(1), a[0][0].v, rest, p); return; }
				switch (s.c) {
					case 'mes': {
						if (p.ended) p = jump(p);
						const line = a.map(said).join('\n');
						if (/^\[.+\]$/.test(line) && !p.lines.length && !line.includes('{') && (!who || line.slice(1, -1).trim() === who)) break;   // o nome dele já aparece em toda fala; o de outra pessoa fica
						p.lines.push(line);
						p.done = true;
						break;
					}
					case 'next': case 'clear': p.ended = p.done; break;
					case 'close2': p.ended = p.done; break;
					case 'close': case 'close3': case 'end': return;
					case 'select': options(p, s.all.slice(1), () => rest); return;
					default: throw new No(`comando ${s.c}`);
				}
			}
		}
		/** Comando que o catálogo tem. false = vai como código. */
		function typed(s, a, act, rest, now, set) {
			try {
				switch (s.c) {
					case 'getitem': { const v = [num(a[0]), num(a[1])]; if (a.length > 2) return false; act('da', ...v); return true; }
					case 'delitem': { const v = [num(a[0]), num(a[1])]; if (!piles(v[0])) return false; act('cobra', ...v); return true; }
					case 'percentheal': if (num(a[0]) !== 100 || num(a[1]) !== 100) return false; act('cura'); return true;
					case 'savepoint': case 'save': { if (a.length !== 3) return false; const v = [word(a[0]), num(a[1]), num(a[2])]; act('salva', ...v); return true; }
					case 'openstorage': if (!over(rest)) return false; act('kafra'); return true;
					case 'getexp': { const v = [num(a[0]), num(a[1])]; act('exp', ...v); return true; }
					case 'identifyall': act('ident'); return true;
					case 'progressbar': { const v = num(a[1]); act('espera', v); return true; }
					case 'sc_start': { const k = SC[a[0]?.[0]?.v], v = [num(a[2]), Math.max(1, Math.round(num(a[1]) / 60000))]; if (!k || a.length > 3) return false; act('bencao', k, ...v); return true; }
					case 'zeny': { const op = s.all[1]?.v; if (s.all.length !== 3 || (op !== '-=' && op !== '+=')) return false; const v = num([s.all[2]]); act(op === '-=' ? 'cobraz' : 'daz', v); return true; }
					case 'set': { if (a.length !== 2 || a[0][0]?.v !== 'Zeny' || a[1].length !== 3 || a[1][0].v !== 'Zeny') return false; const v = num([a[1][2]]), op = a[1][1].v; if (op !== '-' && op !== '+') return false; act(op === '-' ? 'cobraz' : 'daz', v); return true; }
					case 'cutin': {
						const side = num(a[1]), file = word(a[0]);
						let p = now();
						if (p.ended) set(p = jump(p));
						if (side > 2) { if (!p.done) p.art = null; else p.later = null; return true; }
						const art = { side, file: /\.\w{3}$/.test(file) ? file : `${file}.bmp` };
						if (p.done) p.later = art; else p.art = art;
						return true;
					}
					case 'warp': {
						const map = word(a[0]), x = num(a[1]), y = num(a[2]);
						if (/^(random|savepoint|save)$/i.test(map) || (!x && !y) || !over(rest)) return false;
						let p = now();
						if (p.ended && !p.done) set(p = jump(p));
						p.go = blankGo('m', { map, x, y });
						return true;
					}
					default: return false;
				}
			} catch (error) { if (error instanceof No) return false; throw error; }
		}
		/** Antes de mudar conforme o jogador, a página precisa estar no começo: o que já foi dito vai junto para os dois lados. */
		function ready(p) {
			if (p.ended) return jump(p);
			if (p.detours.length <= 10 && p.acts.every(a => a.k === 'prepara')) return p;
			if (p.detours.length > 10 || (p.detours.length && p.acts.length) || p.acts.some(a => a.k !== 'codigo' && a.k !== 'prepara')) return slide(p);
			prepare(p);
			return p;
		}
		/** O código da página passa a rodar antes dos desvios dela. */
		function prepare(p) { if (p.acts.length) p.acts = [{ k: 'prepara', v: [p.acts.map(a => a.v[0]).join('\n')] }]; }
		function side(p, test, list) {
			const q = page(p);
			q.lines = [...p.lines];
			q.done = p.done;
			p.detours.push({ page: q.u, conds: test });
			walk(list, q);
		}
		function fork(s, rest, p) {
			const at = s.if.findIndex(x => x.t === 'w' && x.v.toLowerCase() === 'select');
			if (at >= 0) { pickIf(s, rest, p, at); return; }
			if (s.if.some(x => x.t === 'w' && TALK.has(x.v.toLowerCase()))) throw new No('pergunta dentro de uma conta');
			p = ready(p);
			side(p, conds(s.if), [s.then, ...rest]);
			walk([...(s.else ? [s.else] : []), ...rest], p);
		}
		/** if (select("a:b") == n) ... */
		function pickIf(s, rest, p, at) {
			const t = s.if;
			let depth = 0, end = at + 1;
			for (; end < t.length; end++) { if (t[end].v === '(' && t[end].t === 'o') depth++; if (t[end].v === ')' && t[end].t === 'o' && !--depth) break; }
			const after = t.slice(end + 1);
			if (at !== 0 || after.length !== 2 || !['==', '!='].includes(after[0].v) || after[1].t !== 'n') throw new No('opções dentro de uma conta');
			const n = after[1].v, yes = [s.then, ...rest], no = [...(s.else ? [s.else] : []), ...rest];
			options(p, t.slice(at + 1, end + 1), i => ((i + 1 === n) === (after[0].v === '==') ? yes : no));
		}
		/** [{ text, conds }] das opções; (conta ? "x" : "") vira opção com condição. */
		function labels(tokens) {
			const out = [];
			for (const a of args(tokens)) {
				let t = a;
				if (t[0]?.v === '(' && t.at(-1)?.v === ')') t = t.slice(1, -1);
				const [test, sides] = split(t, '?');
				const [yes, no] = sides ? split(sides, ':') : [];
				if (yes?.length === 1 && no?.length === 1 && yes[0].t === 's' && no[0].t === 's' && (!yes[0].v || !no[0].v)) out.push({ text: clean(yes[0].v || no[0].v), conds: yes[0].v ? conds(test) : [{ k: 'codigo', v: [`!(${exprOf(test)})`] }] });
				else for (const text of said(a).split(':')) out.push({ text: text.trim(), conds: [] });
			}
			if (out.length > 8) throw new No('mais de 8 opções');
			if (out.some(x => !x.text)) throw new No('opção vazia');
			return out.map(x => ({ ...x, text: x.text.slice(0, 58) }));
		}
		/** `body(i)`: os comandos que a opção i segue. Opção que não faz nada termina a conversa. */
		function options(p, tokens, body) {
			const names = labels(tokens);
			if (!p.lines.length) p.lines.push('…');   // no jogo, o menu abria sozinho
			p.opts = names.map((name, i) => {
				const q = page(p), mark = pages.length;
				q.lines = [];
				walk(body(i), q);
				if (!q.lines.length && !q.acts.length && !q.detours.length && pages.length === mark) { pages.pop(); return blankOption(name.text, q.go.t === 'm' ? q.go : blankGo(), name.conds); }
				return blankOption(name.text, blankGo('p', { page: q.u }), name.conds);
			});
		}
		function choose(s, rest, p) {
			if (s.switch[0]?.v.toLowerCase?.() === 'select') { options(p, s.switch.slice(1), i => cased(s, i + 1, rest)); return; }
			if (s.switch.some(x => x.t === 'w' && TALK.has(x.v.toLowerCase()))) throw new No('pergunta dentro de uma conta');
			p = ready(p);
			let name = exprOf(s.switch);
			if (s.switch.length !== 1 || s.switch[0].t !== 'w') {   // a conta roda uma vez só, mesmo com sorteio
				if (!turns.has(s.from)) turns.set(s.from, `.@troca${turns.size + 1}`);
				if (p.detours.length) p = slide(p);
				p.acts.push({ k: 'codigo', v: [`${turns.get(s.from)} = (${name});`] });
				prepare(p);
				name = turns.get(s.from);
			}
			for (const c of s.cases) if (c.v !== null) side(p, [{ k: 'codigo', v: [`${name} == ${c.v}`] }], cased(s, c.v, rest));
			walk(cased(s, null, rest), p);
		}
		/** Os comandos do case `n`, seguindo para o próximo quando falta break. */
		function cased(s, n, rest) {
			let at = s.cases.findIndex(c => c.v === n);
			if (at < 0) at = s.cases.findIndex(c => c.v === null);
			if (at < 0) return rest;
			const out = [];
			for (; at < s.cases.length; at++) for (const x of s.cases[at].body) { if (x.c === 'break') return [...out, ...rest]; if (!x.switch && !x.loop && any(x, y => y.c === 'break')) throw new No('break no meio'); out.push(x); }
			return [...out, ...rest];
		}
		/** .@i = select(...); e depois if (.@i == n) ou switch (.@i). A escolha também fica na variável, para o resto do script. */
		function branches(tokens, name, rest, p) {
			const is = t => t.length === 3 && t[0].v === name && t[1].v === '==' && t[2].t === 'n', uses = x => heads(x).some(w => w.t === 'w' && w.v === name);
			const unroll = (s, n) => (s.if && is(s.if) ? (s.if[2].v === n ? [s.then] : s.else ? unroll(s.else, n) : []) : [s]);
			options(p, tokens, i => {
				const out = [];
				let kept = false;
				for (const s of rest) {
					if (s.if && is(s.if)) out.push(...unroll(s, i + 1));
					else if (s.switch && s.switch.length === 1 && s.switch[0].v === name) out.push(...cased(s, i + 1, []));
					else { kept ||= any(s, uses); out.push(s); }
				}
				if (kept) { const from = body.length; body += `\n${name} = ${i + 1};`; out.unshift({ ...parse(lex(`${name} = ${i + 1};`))[0], from: from + 1, to: body.length }); }
				return out;
			});
		}

		walk(tree, page());
		for (const p of pages) p.talk = p.lines.join('\n').trim();
		tidy(pages);
		const lead = new Set(pages.flatMap(p => [p.go, ...p.opts.map(o => o.go)]).filter(g => g.t === 'p').map(g => g.page).concat(pages.flatMap(p => p.detours.map(d => d.page))));
		const kept = pages.filter((p, i) => i === 0 || lead.has(p.u));
		if (kept.length > PAGES) throw new No(`mais de ${PAGES} falas`);
		kept.forEach((p, i) => { p.n = i + 1; });
		const number = new Map(kept.map(p => [p.u, p.n]));
		for (const p of kept) { for (const g of [p.go, ...p.opts.map(o => o.go)]) if (g.t === 'p') g.page = number.get(g.page); for (const d of p.detours) d.page = number.get(d.page); }
		for (const p of kept) { p.u = p.n; delete p.n; }
		let codes = 0;
		for (const p of kept) {
			for (const k of ['lines', 'done', 'ended', 'later']) delete p[k];
			if (!p.talk && !p.acts.length && !p.detours.length && !p.opts.length && !p.go.t) p.acts.push({ k: 'codigo', v: ['// termina aqui, sem dizer nada'] });
			codes += p.acts.filter(a => a.k === 'codigo' || a.k === 'prepara').length;
			if (!p.talk && p.opts.length) throw new No('opções sem fala antes');
			if (p.acts.length > 20) throw new No('mais de 20 ações numa fala');
			if (new TextEncoder().encode(p.talk).length > 1500) throw new No('fala longa demais');
			if (p.acts.some(a => a.k === 'kafra') && (p.opts.length || p.go.t)) throw new No('segue depois de abrir a Kafra');
			if (p.acts.some(a => (a.k === 'codigo' || a.k === 'prepara') && a.v[0].length > 7500)) throw new No('código grande demais');
			if (p.detours.length > 12) throw new No('mais de 12 desvios numa fala');
		}
		if (!kept.some(p => p.talk)) throw new No('ele não fala nada');
		if (codes > CODES) throw new No('código demais para um formulário');
		return { pages: kept, codes };
	} catch (error) {
		if (error instanceof No) return { why: error.message };
		throw error;
	}
}
/** Tira o que só atrapalha a leitura: falas vazias de passagem, falas partidas em duas e falas repetidas em cada ramo. */
function tidy(pages) {
	const refs = () => { const n = new Map(), add = u => n.set(u, (n.get(u) || 0) + 1); for (const p of pages) { for (const g of [p.go, ...p.opts.map(o => o.go)]) if (g.t === 'p') add(g.page); for (const d of p.detours) add(d.page); } return n; };
	const point = (from, to) => { for (const p of pages) { for (const g of [p.go, ...p.opts.map(o => o.go)]) if (g.t === 'p' && g.page === from) g.page = to; for (const d of p.detours) if (d.page === from) d.page = to; } };
	const drop = u => { const i = pages.findIndex(p => p.u === u); if (i >= 0) pages.splice(i, 1); };
	const code = a => a.k === 'codigo' || a.k === 'prepara', join = acts => acts.reduce((out, a) => { const last = out.at(-1); if (last && code(a) && last.k === a.k) last.v = [`${last.v[0]}\n${a.v[0]}`]; else out.push({ k: a.k, v: [...a.v] }); return out; }, []);
	const plain = acts => acts.map(a => (a.k === 'prepara' ? { k: 'codigo', v: a.v } : a));
	// 1) as iguais, de baixo para cima
	for (let again = true; again;) {
		again = false;
		const seen = new Map(), same = new Map();
		for (const p of pages) {
			const key = JSON.stringify([p.talk, p.art, p.acts, p.detours, p.opts, p.go]);
			if (seen.has(key)) same.set(p.u, seen.get(key)); else seen.set(key, p.u);
		}
		if (!same.size) break;
		again = true;
		const to = u => same.get(u) ?? u;
		for (const p of pages) { for (const g of [p.go, ...p.opts.map(o => o.go)]) if (g.t === 'p') g.page = to(g.page); for (const d of p.detours) d.page = to(d.page); }
		for (let i = pages.length - 1; i > 0; i--) if (same.has(pages[i].u)) pages.splice(i, 1);
	}
	// 2) as que só passam adiante, e as que eram uma tela só
	for (let again = true; again;) {
		again = false;
		const count = refs(), by = new Map(pages.map(p => [p.u, p]));
		for (const p of pages) {
			if (p.talk || p.opts.length || p.go.t !== 'p') continue;
			const q = by.get(p.go.page);
			if (!q || q === p) continue;
			const alone = count.get(q.u) === 1;
			if (!p.acts.length && !p.detours.length) {
				point(p.u, q.u);
				if (p === pages[0]) { drop(q.u); pages[0] = q; } else drop(p.u);
			} else if (alone && q !== pages[0] && !q.detours.length) {
				Object.assign(p, { talk: q.talk, art: q.art, opts: q.opts, go: q.go, acts: join([...p.acts, ...plain(q.acts)]) });
				drop(q.u);
			} else if (alone && q !== pages[0] && !p.detours.length && p.acts.every(code)) {
				Object.assign(p, { talk: q.talk, art: q.art, opts: q.opts, go: q.go, detours: q.detours, acts: join([...p.acts.map(a => ({ k: 'prepara', v: a.v })), ...q.acts]) });
				drop(q.u);
			} else continue;
			again = true;
			break;
		}
	}
	for (const p of pages) if (!p.detours.length) p.acts = join(plain(p.acts));
}
const JOB = { novice: 0, swordman: 1, mage: 2, archer: 3, acolyte: 4, merchant: 5, thief: 6 };

export { lex, parse };   // para a tools/npcs/conferir.mjs
/** Só o campo das falas, para a ferramenta de conferência. */
export const pagesText = pages => /;b=([^;]*)/.exec(write({ name: 'x', map: 'x', x: 1, y: 1, dir: 4, size: 0, sprite: 1, look: null, kind: 'conversa', talk: '', art: null, ...blankMore(), pages }))[1];
export function bring(r, all) {
	const twins = all ? r.i : [], base = { on: true, name: decode(r.n).replace(/[#:"\\]/g, '').trim() || 'NPC', map: r.m, x: r.x, y: r.y, dir: r.d % 8, size: r.z || 0, sprite: r.s, look: null, kind: 'enfeite', window: '', talk: '', art: null, pages: [], ...blankMore() };
	base.places = twins.map(([, map, x, y, dir]) => ({ map, x, y, dir: dir % 8 }));
	base.swaps = [decode(r.ex), ...twins.map(t => decode(t[0]))];
	if (r.k === 'loja') return { npc: { ...base, kind: 'loja', shop: { only: false, items: r.l.slice(0, 100).map(([id, price]) => ({ id, price: Math.max(1, price) })) } }, how: 'loja' };
	const code = decode(r.t), done = convert(code, id => stackable({ ITID: id, IsIdentified: 1 }), decode(r.n).split('#')[0].trim());
	if (done.pages) return { npc: { ...base, kind: 'conversa', pages: done.pages }, how: 'conversa', codes: done.codes };
	return { npc: { ...base, kind: 'script', script: code.replace(/^\n+/, '').replace(/\t/g, '  ').trimEnd() }, how: 'script', why: done.why };
}
