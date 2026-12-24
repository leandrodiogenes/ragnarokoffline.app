/**
 * MobExtra — o texto `ex` do Editor de monstros (#1048, #1049): "n=<nome>;s=<desenho>;z=<tamanho %>;e=<efeitos>;c=<onde conta>;w=<mapa:quantos:segundos,...>".
 * Formato no mobnovo.hpp. Só contas de texto, sem tela nem servidor.
 *
 *   parse(texto) → { n: 'Dragão', s: '1039' | 'ro_m31234_...' | PENDING | '', z: 100, e: null (os do jogo) | [ids], c: 'abco' (WHERE), w: [[mapa, quantos, segundos], ...] }
 *   text(objeto) → texto na ordem do servidor      rebase(base, meu, deles)      histLines(antes, depois, nomeDe, mapaDe)
 *   PENDING: desenho escolhido e ainda não gravado (os bytes ficam na aba); o Salvar troca pelo nome do arquivo.
 */
export const PENDING = 'novo';
/** Onde um monstro criado conta (#1139): letra → [nome, só MVP]. */
export const WHERE = { b: ['Bestiário'], a: ['Álbum de Cartas'], c: ['Caçadas', true], o: ['Bossnia', true] };
const pack = text => encodeURIComponent(text).replace(/[!'()*~]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
export function parse(text) {
	const o = { n: '', s: '', z: 100, e: null, c: '', w: [] };
	for (const tok of String(text || '').split(';')) {
		const k = tok[0], v = tok.slice(2);
		if (k === 'n') { try { o.n = decodeURIComponent(v); } catch { o.n = v; } }
		else if (k === 's') o.s = v;
		else if (k === 'z') o.z = Number(v) || 100;
		else if (k === 'e') o.e = v === '-' ? [] : v.split('.').map(Number);
		else if (k === 'c') o.c = v;
		else if (k === 'w') o.w = v.split(',').filter(Boolean).map(x => { const [m, q, s] = x.split(':'); return [m, Number(q), Number(s)]; });
	}
	return o;
}
export const text = o => [o.n && `n=${pack(o.n)}`, o.s && `s=${o.s}`, o.z && o.z !== 100 && `z=${o.z}`, o.e && `e=${o.e.join('.') || '-'}`, o.c && `c=${[...o.c].sort().join('')}`, o.w?.length && `w=${o.w.map(x => x.join(':')).join(',')}`].filter(Boolean).join(';');
const KEYS = ['n', 's', 'z', 'e', 'c', 'w'], eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** O que mudou de `base` para `mine`, por cima de `theirs`. */
export function rebase(base, mine, theirs) {
	const b = parse(base), m = parse(mine), out = parse(theirs);
	for (const k of KEYS) if (k !== 'c' && !eq(b[k], m[k])) out[k] = m[k];
	// letra por letra: o admin das Caçadas pode ter mudado outra enquanto a janela estava aberta
	for (const x of Object.keys(WHERE)) if (b.c.includes(x) !== m.c.includes(x)) out.c = out.c.replace(x, '') + (m.c.includes(x) ? x : '');
	return text(out);
}
/** Quantas coisas da aparência (nome, desenho, tamanho) diferem. */
export const changes = (a, b, keys = KEYS) => { const x = parse(a), y = parse(b); return keys.filter(k => !eq(x[k], y[k])).length; };
/** 90 → "1,5 min"; 3600 → "1 h". */
export function span(s) {
	const f = n => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
	return s < 60 ? `${s} s` : s < 3600 ? `${f(s / 60)} min` : s < 86400 ? `${f(s / 3600)} h` : `${f(s / 86400)} d`;
}
export function histLines(x0, x1, nameOf, mapOf) {
	const a = parse(x0), b = parse(x1), out = [], art = s => (!s ? 'o do jogo' : /^\d+$/.test(s) ? `o de ${nameOf(Number(s))}` : `arquivo próprio (${s.slice(-8)})`);
	if (a.n !== b.n) out.push(`Nome: ${a.n || '-'} → ${b.n || '-'}`);
	if (a.s !== b.s) out.push(`${[a.s, b.s].some(s => s && !/^\d+$/.test(s)) ? 'Desenho, cor ou sons' : 'Desenho'}: ${art(a.s)} → ${art(b.s)}`);
	if (a.z !== b.z) out.push(`Tamanho: ${a.z}% → ${b.z}%`);
	if (!eq(a.e, b.e)) out.push(`Efeitos: ${a.e ? a.e.length : 'os do jogo'} → ${b.e ? b.e.length : 'os do jogo'}`);
	for (const x of Object.keys(WHERE)) if (a.c.includes(x) !== b.c.includes(x)) out.push(b.c.includes(x) ? `Passa a contar em: ${WHERE[x][0]}` : `Não conta mais em: ${WHERE[x][0]}`);
	const was = new Map(a.w.map(x => [x[0], x])), now = new Map(b.w.map(x => [x[0], x])), say = x => `${x[1]}, volta em ${span(x[2])}`;
	for (const [m, x] of now) if (!was.has(m)) out.push(`Nasce em ${mapOf(m)}: ${say(x)}`); else if (!eq(was.get(m), x)) out.push(`${mapOf(m)}: ${say(was.get(m))} → ${say(x)}`);
	for (const m of was.keys()) if (!now.has(m)) out.push(`Não nasce mais em ${mapOf(m)}`);
	return out;
}
export default { PENDING, WHERE, parse, text, rebase, changes, span, histLines };
