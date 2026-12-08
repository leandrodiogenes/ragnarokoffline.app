// MVPs de instância e de script: a lista da janela (MvpLugares.js) e a do servidor (SCRIPTED) são a mesma.
//   node scripts/midgard/test-mvps.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MVP_PLACE } from '../../patches/MvpLugares.js';

const cpp = readFileSync(new URL('../../third-party/midgard/files/src/map/midgard/bestiary.cpp', import.meta.url), 'utf8');
const ids = cpp.match(/SCRIPTED\[\] = \{([^}]*)\}/)[1].match(/\d+/g).map(Number);
assert.equal(new Set(ids).size, ids.length, 'id repetido');
assert.deepEqual([...ids].sort((a, b) => a - b), [...MVP_PLACE.keys()].sort((a, b) => a - b));
console.log(`MVPs por script: OK (${ids.length})`);
