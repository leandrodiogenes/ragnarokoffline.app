// MVPs de instância e de script: a lista da janela (MvpLugares.js) e a do servidor (SCRIPTED) são a mesma.
// Também confere, com o app aberto, que o ponto do botão Ir existe e que o mapa aceita teleporte.
//   node scripts/midgard/test-mvps.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { areaAt, areas } from '../../patches/GuiaQuestsDados.js';
import { MVP_PLACE } from '../../patches/MvpLugares.js';

const cpp = readFileSync(new URL('../../third-party/midgard/files/src/map/midgard/bestiary.cpp', import.meta.url), 'utf8');
const ids = cpp.match(/SCRIPTED\[\] = \{([^}]*)\}/)[1].match(/\d+/g).map(Number);
assert.equal(new Set(ids).size, ids.length, 'id repetido');
assert.deepEqual([...ids].sort((a, b) => a - b), [...MVP_PLACE.keys()].sort((a, b) => a - b));

const flags = ['npc/mapflag/nowarpto.txt', 'npc/re/mapflag/nowarpto.txt'].map(f => readFileSync(new URL(`../../vendor/rathena/${f}`, import.meta.url), 'utf8')).join('\n');
const end = JSON.parse(readFileSync(`${process.env.RAGNAROK_RAIZ || 'J:/Games/Ragnarok'}/dados/state/endpoint.json`, 'utf8'));
for (const key of new Set([...MVP_PLACE.values()].filter(p => p.go).map(p => p.go.join(' ')))) {
	const [map, x, y] = key.split(' ');
	assert(!new RegExp(`^${map}\\t`, 'm').test(flags), `${map} não aceita teleporte`);
	const r = await fetch(`http://${end.host}:${end.asset}/data/${map}.gat`);
	assert(r.ok, `sem ${map}.gat`);
	const d = new DataView(await r.arrayBuffer()), width = d.getUint32(6, true), height = d.getUint32(10, true), land = areas(width, height, i => ![1, 5].includes(d.getUint32(14 + i * 20 + 16, true) & 0xff));
	if (+x) assert(areaAt(land, +x, +y), `ponto em parede: ${key}`);
}
console.log(`MVPs por script: OK (${ids.length})`);
