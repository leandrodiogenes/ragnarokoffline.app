// Testa as regras de patches/ObservatorioDiag.js com dados fictícios: node scripts/midgard/test-diag.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../../patches/ObservatorioDiag.js', import.meta.url), 'utf8');
const { diagnose } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

const cfg = { min_days: 3, min_minutes: 600, inflation_pct: 50, farm_pct: 60, cash_ratio: 200, workshop_seconds: 60, min_ops: 20 };
const day = (gain, spent, min = 200) => ({ gain, spent, cashIn: 0, cashOut: 0, min });
const row = (metric, detail, qty, gain, spent) => ({ metric, kind: 'script', detail, qty, gain, spent });
const run = input => Object.fromEntries(diagnose({ cfg, ...input }).map(r => [r.id, r.status]));

const problem = {
	days: Array.from({ length: 7 }, () => day(1e6, 1e5)),
	maps: [{ map: 'a', min: 900, kills: 10, gain: 9e8 }, { map: 'b', min: 100, kills: 1, gain: 1e6 }, { map: 'cidade', min: 5000, kills: 0, gain: 0 }],
	money: [row('cash', 'CashPointRewards', 50, 1000, 0), row('zeny', 'AffixWorkshopController', 100, 0, 1e6)]
};
assert.deepEqual(run(problem), { inflation: 'alert', farm: 'alert', cash: 'alert', workshop: 'alert' });

const healthy = {
	days: Array.from({ length: 7 }, (_, i) => (i % 2 ? day(1e6, 8e5) : day(1e6, 11e5))),
	maps: [{ map: 'a', min: 400, kills: 9, gain: 4e7 }, { map: 'b', min: 350, kills: 9, gain: 3e7 }, { map: 'c', min: 300, kills: 9, gain: 3e7 }],
	money: [row('cash', 'CashPointRewards', 50, 1000, 0), row('cash', '', 3, 0, 900), row('zeny', 'SeloIndestrutivel', 30, 0, 3e7)]
};
assert.deepEqual(run(healthy), { inflation: 'ok', farm: 'ok', cash: 'ok', workshop: 'ok' });

// Pouco jogo, ou nada: nunca alerta nem diz que está bem.
const unknown = { inflation: 'unknown', farm: 'unknown', cash: 'unknown', workshop: 'unknown' };
assert.deepEqual(run({ ...problem, days: [day(1e6, 0, 60)] }), unknown);
assert.deepEqual(run({ days: [], maps: [], money: [] }), unknown);
for (const input of [problem, healthy, { days: [], maps: [], money: [] }])
	for (const r of diagnose({ cfg, ...input })) assert.ok(!/NaN|undefined|Infinity/.test(JSON.stringify(r)), r.id);
console.log('diagnóstico: regras conferidas');
