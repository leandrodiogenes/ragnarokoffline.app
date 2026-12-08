// Guia de Quests: passo atual e caminho a pé, com os .gat do jogo.
//   node scripts/midgard/test-guia.mjs [servidor de assets]   (padrão: o do app aberto, state/endpoint.json)
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { EPISODES, GOALS, NEAR, WARPS, areas, areaAt, current, nextStop, points } from '../../patches/GuiaQuestsDados.js';

const end = JSON.parse(readFileSync(`${process.env.APPDATA}/Ragnarok Offline/state/endpoint.json`, 'utf8'));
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

// ---- terreno
const lands = {}, maps = new Set([...WARPS.flatMap(w => [w[0], w[3]]), ...EPISODES.flatMap(e => (e.steps || []).map(s => s.map)), ...Object.values(NEAR).map(n => n.map)]);
for (const map of maps) {
	const r = await fetch(`${base}/data/${/^(y|lhz)_airport$/.test(map) ? 'airport' : map}.gat`);
	assert(r.ok, `sem ${map}.gat`);
	const d = new DataView(await r.arrayBuffer()), width = d.getUint32(6, true), height = d.getUint32(10, true);
	lands[map] = areas(width, height, i => ![1, 5].includes(d.getUint32(14 + i * 20 + 16, true) & 0xff));
}
for (const [a, x, y, b, tx, ty] of WARPS) assert(areaAt(lands[a], x, y) && areaAt(lands[b], tx, ty), `passagem em parede: ${a} ${x},${y} -> ${b} ${tx},${ty}`);

// ---- de onde o "Ir" deixa, todo passo é alcançável a pé
for (const [n, name] of [[0, 'ep13_ryu'], [1, 'ep16_royal']]) for (const s of EPISODES[n].steps) {
	const now = state({ [name]: s.at });
	for (const to of points(s, now)) {
		assert(areaAt(lands[to.map], to.x, to.y), `alvo em parede: ${s.title}`);
		const from = NEAR[s.map] || s, stop = nextStop(from, to, now, lands);
		// No 16.1, do passo 14 ao 17 a biblioteca fica fechada; nenhum alvo está lá.
		assert(stop, `sem caminho: ${EPISODES[n].name}, passo ${s.at + 1} (${s.title})`);
	}
}
// 16.2 e 17.1: nos mapas com passagens, todo alvo é alcançável; nos outros, o ponto existe. land fica na mesma área do alvo.
for (const n of [2, 3]) EPISODES[n].steps.forEach((s, i) => {
	const main = n === 3 ? 26 : typeof s.at === 'function' ? 16 : s.at, part = { 'Passe pelos guardas das senhoras': 1, 'Fale com Dien': 2, 'Fale com Dien outra vez': 3, 'Convença Est': 4 }[s.title] ?? 10;
	const now = state({ ...past, terra_gloria_main: main, terra_gloria_lady_part: part }, [[14602, 2]]);
	for (const to of points(s, now)) {
		assert(areaAt(lands[to.map], to.x, to.y), `alvo em parede: ${s.title}`);
		if (NEAR[s.map]) assert(nextStop(NEAR[s.map], to, now, lands), `sem caminho: ${EPISODES[n].name}, passo ${i + 1} (${s.title})`);
		if (s.land) assert.equal(areaAt(lands[s.map], ...s.land), areaAt(lands[s.map], to.x, to.y), `land fora da área do alvo: ${s.title}`);
	}
});
// Onde cada passo termina, o caminho para o próximo também existe.
EPISODES[1].steps.slice(1).forEach((s, i) => {
	const from = EPISODES[1].steps[i], now = state({ ep16_royal: s.at });
	for (const to of points(s, now)) assert(nextStop(from, to, now, lands), `sem caminho do passo ${i + 1} ao ${i + 2}: ${s.title}`);
});
console.log(`guia de quests: OK (${maps.size} mapas, ${WARPS.length} passagens)`);
