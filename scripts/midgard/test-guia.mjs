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
assert.deepEqual(current(state({ ep13_ryu: 100, ep16_royal: 24 })), { episode: 2, step: -1 });
for (const e of EPISODES.filter(x => x.steps)) e.steps.forEach((s, i) => assert.equal(s.at, i, `${e.name}: passo ${i} fora de ordem`));
for (const g of GOALS) assert(EPISODES[g.until]);
const family = EPISODES[1].steps[2];
assert.equal(points(family, state({ ep16_royal: 2 })).length, 7);
assert.equal(points(family, state({ ep16_royal: 2, ep16_wal: 2 }, [[7683, 2]])).length, 5);

// ---- terreno
const lands = {}, maps = new Set([...WARPS.flatMap(w => [w[0], w[3]]), ...EPISODES.flatMap(e => (e.steps || []).map(s => s.map)), ...Object.values(NEAR).map(n => n.map)]);
for (const map of maps) {
	const r = await fetch(`${base}/data/${map}.gat`);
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
// Onde cada passo termina, o caminho para o próximo também existe.
EPISODES[1].steps.slice(1).forEach((s, i) => {
	const from = EPISODES[1].steps[i], now = state({ ep16_royal: s.at });
	for (const to of points(s, now)) assert(nextStop(from, to, now, lands), `sem caminho do passo ${i + 1} ao ${i + 2}: ${s.title}`);
});
console.log(`guia de quests: OK (${maps.size} mapas, ${WARPS.length} passagens)`);
