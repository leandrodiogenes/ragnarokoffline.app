// Guia de Quests: passo atual e caminho a pé, com os .gat do jogo.
//   node scripts/midgard/test-guia.mjs [servidor de assets]   (padrão: o do app aberto, state/endpoint.json)
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { EPISODES, GOALS, WARPS, areas, areaAt, current, nextStop, pathText, pathTo, points } from '../../patches/GuiaQuestsDados.js';

const load = async f => (await import('data:text/javascript;base64,' + Buffer.from(readFileSync(new URL(`../../patches/dungeons/${f}`, import.meta.url))).toString('base64')));
const { default: DUNGEONS } = await load('DungeonDados.js'), { situation } = await load('DungeonEstado.js');

const end = JSON.parse(readFileSync(`${process.env.RAGNAROK_RAIZ || 'J:/Games/Ragnarok'}/dados/state/endpoint.json`, 'utf8'));
const base = process.argv[2] || `http://${end.host}:${end.asset}`;
const state = (vars = {}, quests = [], lv = 248) => ({ lv, vars, quests: new Map(quests) });

// ---- passo atual
assert.deepEqual(current(state()), { episode: 0, step: 0 });
assert.deepEqual(current(state({ ep13_ryu: 2 })), { episode: 0, step: 2 });
assert.deepEqual(current(state({ ep13_start: 100 })), { episode: 1, step: 0 });
assert.deepEqual(current(state({ ep13_ryu: 100, ep16_royal: 23 })), { episode: 1, step: 23 });
assert.deepEqual(current(state({ ep13_ryu: 100, ep16_royal: 24 })), { episode: 2, step: 0 });
for (const e of EPISODES.slice(0, 2)) e.steps.forEach((s, i) => assert.equal(s.at, i, `${e.name}: passo ${i} fora de ordem`));
const past = { ep13_ryu: 100, ep16_royal: 24 }, title = s => { const c = current(s); return EPISODES[c.episode].steps?.[c.step]?.title; };
assert.equal(title(state({ ...past, terra_gloria_main: 16 })), 'Convença Elena');
assert.equal(title(state({ ...past, terra_gloria_main: 16 }, [[14602, 2]])), 'Fale com o líder Rupert');
assert.equal(title(state({ ...past, terra_gloria_main: 16, terra_gloria_lady_part: 4 }, [[14602, 2]])), 'Convença Est');
assert.equal(title(state({ ...past, terra_gloria_main: 16, terra_gloria_lady_part: 4 }, [[14602, 1]])), 'Convença Elena');
assert.equal(title(state({ ...past, terra_gloria_main: 17, terra_gloria_lady_part: 13 }, [[14602, 2]])), 'Fale com o Rebellion Squadder');
// 17.1: cada quest em andamento leva ao passo dela, com as anteriores concluídas.
const chain = [7850, 7851, 7852, 7853, 7857, 7858, 7859, 7860, 7861, 7862, 7864, ...Array.from({ length: 15 }, (_, i) => 17000 + i), 7865, 11596, 11597, 11598, 11599, 11600, 11601, 11602, 11603, 17015, 17016, 17017, 17018, 17019, 16353, 16354, 16357, 16358, 16359, 16360];
let before = -1;
chain.forEach((id, i) => {
	const c = current(state({ ...past, terra_gloria_main: 26 }, [...chain.slice(0, i).map(q => [q, 2]), [id, 1]]));
	assert(c.episode === 3 && c.step > before, `17.1: quest ${id} não avançou o passo`);
	before = c.step;
});
assert.equal(before, EPISODES[3].steps.length - 1);
assert.equal(current(state({ ...past, terra_gloria_main: 26 }, chain.map(q => [q, 2]))).episode, 4);
for (const g of GOALS) assert(EPISODES[g.until]);
const family = EPISODES[1].steps[2];
assert.equal(points(family, state({ ep16_royal: 2 })).length, 7);
assert.equal(points(family, state({ ep16_royal: 2, ep16_wal: 2 }, [[7683, 2]])).length, 5);

// ---- Dungeons (#1427): as duas janelas dizem a mesma coisa em todo passo da história
const story = [];   // [estado, episódio, passo] de cada passo, na ordem
EPISODES.forEach((e, n) => (e.steps || []).forEach((s, i) => {
	const vars = { ep13_ryu: 100, ep16_royal: 24, terra_gloria_main: 26 }, quests = [];
	if (n === 0) { vars.ep13_ryu = s.at; delete vars.ep16_royal; delete vars.terra_gloria_main; }
	if (n === 1) { vars.ep16_royal = s.at; delete vars.terra_gloria_main; }
	if (n === 2) { vars.terra_gloria_main = typeof s.at === 'function' ? 16 : s.at; if (typeof s.at === 'function') { quests.push([14602, 2]); vars.terra_gloria_lady_part = i - 17; } }
	if (n === 3) { if (!i) vars.terra_gloria_main = 25; else for (const id of chain) { quests.push([id, 1]); const c = current(state(vars, quests)); if (c.episode === 3 && c.step >= i) { if (c.step > i) { quests.pop(); quests.at(-1)[1] = 2; } break; } quests.at(-1)[1] = 2; } }
	const s1 = state(vars, quests), c = current(s1);
	assert.deepEqual([c.episode, c.step], [n, i], `teste: estado do passo ${e.name} ${i + 1}`);
	story.push([s1, n, i]);
}));
story.push([state({ ep13_ryu: 100, ep16_royal: 24, terra_gloria_main: 26 }, chain.map(q => [q, 2])), 4, 0]);
const label = (d, s, more = []) => situation(d, { lv: 273, jb: 70, cls: 4332, now: 0, wd: 3, pt: [2, 1], i: {}, in: null, at: 0, v: s.vars, q: [...s.quests].concat(more).map(([a, b]) => [a, b, 0]) });
const dg = id => DUNGEONS.find(d => d.id === id), lack = /^Falta (história|quest)$/;
for (const e of EPISODES) for (const s of e.steps || []) if (s.dg) assert(dg(s.dg), `sem dungeon ${s.dg}`);
for (const g of GOALS) assert(dg(g.dg));
const given = { 32: [[7705, 1]], 37: [[7742, 1]], 41: [[12452, 1]], 42: [[12452, 2]] };   // a missão que o NPC dá, quando a história já chegou
let linked = 0;
for (const d of DUNGEONS) {
	const ep = (d.need || []).map(n => /episódio (16\.1|16\.2|17\.1|17\.2|18|19)\b/.exec(n.t)?.[1]).find(Boolean), first = pathTo(d.id, story[0][0]);
	if (ep) assert(first && EPISODES[first.episode].id === ep, `${d.n}: sem caminho para o ${ep}`);
	if (!first) continue;
	linked++;
	for (const [s, n, i] of story) {
		const p = pathTo(d.id, s), at = label(d, s, p.left ? [] : given[d.id]), where = `${d.n} em ${EPISODES[n].name}, passo ${i + 1}`;
		if (p.missing) { assert(lack.test(at.label) || d.dir, `${where}: ${at.label}, com o caminho sem passos`); continue; }
		if (p.left) assert(lack.test(at.label) || (d.id === 36 && at.ready && p.left === 1) || (d.id === 31 && at.ready), `${where}: o Guia diz que faltam ${p.left}, e a ficha diz ${at.label}`);
		else assert(at.ready || at.label === 'Já feita', `${where}: o Guia diz que chegou, e a ficha diz ${at.label}`);
		if (EPISODES[n].steps?.[i]?.dg === d.id) assert(at.ready, `${where}: é o passo dela, e a ficha diz ${at.label}`);
	}
	// um passo a menos a cada passo, até o destino
	const lefts = story.map(([s]) => pathTo(d.id, s)).filter(p => p.left && !p.missing).map(p => p.left);
	assert(lefts.every((x, i) => !i || x === lefts[i - 1] - 1 || lefts[i - 1] === 1), `${d.n}: contagem de passos ${lefts}`);
}
assert.equal(pathText(pathTo(31, story[0][0])), 'Você está em Novo Mundo, passo 1 de 23: faltam 31 passos.');
assert.equal(pathText(pathTo(67, story[0][0])), 'Você está em Novo Mundo, passo 1 de 23. O Guia ainda não tem os passos do 17.2.');
assert.equal(pathText(pathTo(67, story.at(-1)[0])), 'Você está em 17.2 Legado do Sábio, e os passos dele ainda não estão no Guia de Quests.');
assert.equal(pathTo(8, story[0][0]), null);
{   // o botão do requisito que falta
	const act = (id, s, more) => { const p = pathTo(id, s), r = situation(dg(id), { lv: 273, jb: 70, cls: 4332, now: 0, wd: 3, pt: [2, 1], i: {}, in: null, at: 0, v: s.vars, q: [...s.quests, ...(more || [])].map(([a, b]) => [a, b, 0]) }, 0, { path: p, text: p ? pathText(p) : '' }); return r.reqs.filter(x => x[4]).map(x => x[4].slice(0, 2)); }, end = story.at(-1)[0];
	assert.deepEqual([act(31, story[0][0]), act(67, end), act(32, end), act(42, end), act(42, story[0][0]), act(26, end), act(8, end), act(19, end)], [[['guia', 31]], [], [['quem', 32]], [['ver', 41]], [['guia', 42]], [['ver', 25]], [], []]);
}

// ---- terreno
const lands = {}, maps = new Set([...WARPS.flatMap(w => [w[0], w[3]]), ...EPISODES.flatMap(e => (e.steps || []).map(s => s.map))]);
for (const map of maps) {
	const r = await fetch(`${base}/data/${/^(y|lhz)_airport$/.test(map) ? 'airport' : map}.gat`);
	assert(r.ok, `sem ${map}.gat`);
	const d = new DataView(await r.arrayBuffer()), width = d.getUint32(6, true), height = d.getUint32(10, true);
	lands[map] = areas(width, height, i => ![1, 5].includes(d.getUint32(14 + i * 20 + 16, true) & 0xff));
}
for (const [a, x, y, b, tx, ty] of WARPS) assert(areaAt(lands[a], x, y) && areaAt(lands[b], tx, ty), `passagem em parede: ${a} ${x},${y} -> ${b} ${tx},${ty}`);

// ---- o Ir deixa no próprio lugar (#1625): todo alvo existe
for (const [n, name] of [[0, 'ep13_ryu'], [1, 'ep16_royal']]) for (const s of EPISODES[n].steps) {
	const now = state({ [name]: s.at });
	for (const to of points(s, now)) {
		assert(areaAt(lands[to.map], to.x, to.y), `alvo em parede: ${s.title}`);
	}
}
// 16.2 e 17.1: o ponto existe, e land fica na mesma área do alvo.
for (const n of [2, 3]) EPISODES[n].steps.forEach((s, i) => {
	const main = n === 3 ? 26 : typeof s.at === 'function' ? 16 : s.at, part = { 'Passe pelos guardas das senhoras': 1, 'Fale com Dien': 2, 'Fale com Dien outra vez': 3, 'Convença Est': 4 }[s.title] ?? 10;
	const now = state({ ...past, terra_gloria_main: main, terra_gloria_lady_part: part }, [[14602, 2]]);
	for (const to of points(s, now)) {
		assert(areaAt(lands[to.map], to.x, to.y), `alvo em parede: ${s.title}`);
		if (s.land) assert.equal(areaAt(lands[s.map], ...s.land), areaAt(lands[s.map], to.x, to.y), `land fora da área do alvo: ${s.title}`);
	}
});
// Onde cada passo termina, o caminho para o próximo também existe.
EPISODES[1].steps.slice(1).forEach((s, i) => {
	const from = EPISODES[1].steps[i], now = state({ ep16_royal: s.at });
	for (const to of points(s, now)) assert(nextStop(from, to, now, lands), `sem caminho do passo ${i + 1} ao ${i + 2}: ${s.title}`);
});
console.log(`guia de quests: OK (${maps.size} mapas, ${WARPS.length} passagens)`);
