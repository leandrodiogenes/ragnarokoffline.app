/**
 * Dungeons (épico 86): a conta de "Pronta", sem tela e sem import do client (scripts/midgard/test-dungeons.mjs roda isto no Node).
 * d = linha de DungeonDados.js; s = resposta do `@dungui estado` com `at` (performance.now() de quando chegou). Regras de cada campo: docs/dungeons/gerar.py.
 */
const DAYS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

/** Tudo o que o servidor precisa informar: quests, variáveis e itens citados na tabela. */
export function asks(list) {
	const q = new Set(), v = new Set(), i = new Set();
	for (const d of list) {
		for (const id of d.cd || []) q.add(id);
		if (d.back) q.add(d.back);
		if (d.cdv) v.add(d.cdv);
		for (const n of d.need || []) for (const t of n.any || [n]) { if (t.q) q.add(t.q); if (t.v) v.add(t.v); if (t.i) i.add(t.i); }
	}
	return [q, v, i].map(x => [...x].join(',') || '-').join(' ');
}
const quest = (s, id) => s.q.find(x => x[0] === id) || null;
const gone = (s, now) => Math.floor((now - s.at) / 1000);

/** Segundos até o NPC abrir de novo (0 = livre). */
export function wait(d, s, now = s.at) {
	let left = d.cdv ? (s.v[d.cdv] || 0) - s.now : 0;
	for (const id of d.cd || []) left = Math.max(left, quest(s, id)?.[2] || 0);
	return Math.max(0, left - gone(s, now));
}
/** Já esperou, mas o registro ainda está lá: a primeira conversa com o NPC só limpa a espera. */
export const stale = (d, s, now = s.at) => (d.cd || []).some(id => quest(s, id)) && !wait(d, s, now);

/** 0 falta | 1 ok | 2 já passou (história) */
function test(t, s) {
	if (t.any) return t.any.some(x => test(x, s) === 1) ? 1 : 0;
	if (t.i) return (s.i[t.i] || 0) >= (t.n || 1) ? 1 : 0;
	if (t.q) { const q = quest(s, t.q); return !q ? 0 : t.st === 0 || q[1] === t.st ? 1 : t.st < 2 && q[1] === 2 ? 2 : 0; }
	const v = s.v[t.v] || 0;
	return v < t.min ? 0 : t.max && v > t.max ? 2 : 1;
}
export function span(sec) {
	if (sec >= 172800) return `${Math.ceil(sec / 86400)} dias`;
	if (sec >= 3600) { const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60); return h < 10 && m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`; }
	return `${Math.max(1, Math.ceil(sec / 60))} min`;
}
export const clock = sec => { sec = Math.max(0, Math.floor(sec)); const h = Math.floor(sec / 3600), p = n => String(n).padStart(2, '0'); return `${h ? `${h}:` : ''}${p(Math.floor(sec % 3600 / 60))}:${p(sec % 60)}`; };
export const days = list => (list.length > 1 ? 'fim de semana' : DAYS[list[0]]);

/** Requisito que se resolve em outra dungeon: id -> a dungeon que falta fazer. */
const BEFORE = { 26: 25, 27: 26, 42: 41, 59: 58, 60: 58, 73: 72 };
/**
 * O próximo passo de quem não tem o requisito (#1427): { more: a frase, act: [atributo data-, valor, texto, dica] ou null }.
 * guide: { path: o caminho no Guia de Quests (null = não é de episódio do guia), text: ele em uma frase }; null = o guia ainda não respondeu.
 */
function help(d, guide) {
	if (!guide) return { more: '', act: null };
	const { path, text } = guide, see = BEFORE[d.id] ? ['ver', BEFORE[d.id], 'Ver', 'Abre a ficha da dungeon que falta'] : null;
	if (path?.left) return { more: text, act: path.now.step >= 0 ? ['guia', d.id, 'Guia', 'Abre o Guia de Quests no seu passo e segue até esta dungeon'] : null };
	if (see) return { more: '', act: see };
	if (path?.who) return { more: `quem dá: ${path.who[0]}`, act: ['quem', d.id, 'Ir', `Leva até ${path.who[0]}`] };
	return { more: path ? '' : 'o Guia de Quests ainda não tem estes passos', act: null };
}
/**
 * Situação de uma dungeon: { tone: 'ok' | 'info' | 'warn' | 'bad' | '', label, why, ready, reqs }.
 * reqs: [[tom, texto, detalhe, n do `ir` ou 0, botão do `help` ou null]], na ordem em que o jogador resolve.
 */
export function situation(d, s, now = s.at, guide = null) {
	const reqs = [], left = wait(d, s, now), here = s.in?.id === d.id;
	const add = (ok, text, more = '', ir = 0, act = null) => reqs.push([ok, text, more, ir, act]);
	const low = d.lv && s.lv < d.lv, high = d.max && s.lv > d.max;
	if (d.max) add(low || high ? 'bad' : 'ok', `Nível ${d.lv} a ${d.max}`, `você está no ${s.lv}`);
	else if (d.lv) add(low ? 'bad' : 'ok', `Nível ${d.lv} ou mais`, `você está no ${s.lv}`);
	else add('ok', 'Sem nível mínimo');
	const other = d.cls && !d.cls.includes(s.cls), jl = d.k === 'c' && d.lv && s.jb < 70;
	if (d.job) add(other || jl ? 'bad' : 'ok', `Prova de ${d.job}`, d.lv ? 'pede nível de classe 70' : '');
	const [people, lead] = s.pt, gp = d.gp || 1, few = people < gp;
	add(few ? 'warn' : 'ok', gp > 1 ? `Grupo com ${gp} personagens` : 'Estar num grupo', !people ? (gp > 1 ? 'crie um grupo e chame outro personagem' : 'crie um grupo; pode ter só você')
		: few ? 'falta gente no seu grupo' : lead ? 'você é o líder: é quem abre a dungeon' : 'quem abre a dungeon é o líder');
	const tests = (d.need || []).map(n => [n, test(n, s)]), past = tests.some(x => x[1] === 2), miss = tests.find(x => x[1] === 0)?.[0];
	for (const [n, r] of tests) {
		const { more, act } = n === miss && !n.ir && !past && !d.dir ? help(d, guide) : { more: '', act: null };   // um botão só, no primeiro que falta; com Entrar direto, nem precisa
		add(r === 1 ? 'ok' : r === 2 || d.dir ? 'info' : 'warn', n.t, r === 2 ? 'você já passou desta parte' : r === 0 && d.dir ? 'só pelo NPC: o Entrar direto dispensa' : more, r === 0 ? n.ir || 0 : 0, act);
	}
	const closed = d.day && !d.day.includes(s.wd);
	if (d.day) add(closed ? 'warn' : 'ok', `Só abre ${d.day.length > 1 ? 'no' : 'na'} ${days(d.day)}`);
	if (d.rep) add(left ? 'warn' : 'info', left ? `Libera em ${span(left)}` : `Repete ${d.rep}`, left ? `repete ${d.rep}` : stale(d, s, now) ? 'a primeira conversa só limpa a espera; fale de novo para abrir' : '');
	const out = (tone, label, why) => ({ tone, label, why, ready: tone === 'ok', reqs });
	if (here) return out('info', s.in.in ? 'Você está dentro' : 'Aberta', s.in.in ? 'A dungeon está aberta e você está nela' : 'Já está aberta: volte ao NPC e entre');
	if (low) return out('bad', `Nível ${d.lv}`, 'Seu nível ainda não chega');
	if (high) return out('', `Só até ${d.max}`, 'Seu nível passou do máximo');
	if (other || jl) return out('', other ? 'Outra classe' : 'Classe 70', other ? `Só quem vai virar ${d.job}` : 'Pede nível de classe 70');
	if (past) return out('', 'Já feita', 'Você já passou desta parte da história');
	if (left) return out('info', `Em ${span(left)}`, `Você já fez: libera em ${span(left)}`);
	if (miss && !d.dir) return out('warn', d.k === 'h' ? 'Falta história' : miss.i ? 'Falta item' : miss.ir ? 'Falar antes' : 'Falta quest', miss.t);
	if (closed) return out('warn', d.day.length > 1 ? 'Sáb. e dom.' : 'Só sexta', `Só abre ${d.day.length > 1 ? 'no' : 'na'} ${days(d.day)}`);
	if (few && gp > 1) return out('warn', `Grupo de ${gp}`, `Pede ${gp} personagens no grupo`);
	if (miss) return out('ok', 'Pronta', people ? 'Entre direto daqui' : 'Crie um grupo antes');
	return out('ok', 'Pronta', people ? 'Dá para entrar agora' : 'Falta só criar um grupo');
}

/**
 * Raio desenhado de uma área (#1416). O servidor conta a célula quando dx² + dy² <= r² + r (`cobre`). A borda fica logo depois do centro da última
 * célula contada, e a do miolo livre, logo antes da primeira que fere: quem está fora aparece fora.
 */
const soma2 = n => { for (let a = 0; a * a <= n; ++a) if (Number.isInteger(Math.sqrt(n - a * a))) return true; return false; };
export function areaRadius(r) { let n = r * r + r; while (!soma2(n)) --n; return Math.sqrt(n) + .05; }
export function holeRadius(r) { let n = r * r + r + 1; while (!soma2(n)) ++n; return Math.sqrt(n) - .05; }
const turn = (a, dx, dy) => Math.abs(((Math.atan2(dy, dx) * 180 / Math.PI - a.ang) % 360 + 540) % 360 - 180);
/** A célula a dx,dy do centro está na área? A mesma conta do `cobre` do servidor. a: { r, r0, form 0 círculo | 1 retângulo | 2 fatia, ang (graus), w }. */
export function inArea(a, dx, dy) {
	if (a.form === 1) { const t = a.ang * Math.PI / 180, c = Math.cos(t), s = Math.sin(t); return Math.abs(dx * c + dy * s) <= a.r + .501 && Math.abs(dy * c - dx * s) <= a.w + .501; }
	const d = dx * dx + dy * dy;
	if (d > a.r * a.r + a.r || (a.r0 >= 0 && d <= a.r0 * a.r0 + a.r0)) return false;
	return a.form !== 2 || !d || turn(a, dx, dy) <= a.w + .01;
}
/** Perto o bastante para ter um pedaço da área pintado nela (com folga): poupa a malha das listras e das fatias. */
export function nearArea(a, dx, dy) {
	if (a.form === 1) { const t = a.ang * Math.PI / 180, c = Math.cos(t), s = Math.sin(t); return Math.abs(dx * c + dy * s) <= a.R + 1.3 && Math.abs(dy * c - dx * s) <= a.w + 1.3; }
	const len = Math.hypot(dx, dy);
	return len < 2 || turn(a, dx, dy) <= a.w + 60 / len;
}
