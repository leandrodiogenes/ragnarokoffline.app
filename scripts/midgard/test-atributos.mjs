// Contas da janela Atributos (#104): node scripts/midgard/test-atributos.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const { BASE, TRAITS, TABS, build, canAdd, costOf, search, sourcesOf, statRowOf, missingText, encodeName, parsePreset, timesOf, compareTabs } = await import(`data:text/javascript,${encodeURIComponent(read('../../patches/AtributosConta.js'))}`);
const [str, agi] = BASE, pow = TRAITS[0];

// Custos conferidos com o print do jogo: STR 1 = 2, AGI 120 = 32, VIT 52 = 7, INT 45 = 6, LUK 72 = 9.
for (const [from, cost] of [[1, 2], [120, 32], [52, 7], [45, 6], [72, 9]]) assert.equal(costOf(str, from, 1), cost);
assert.equal(costOf(str, 99, 2), 11 + 16);
assert.equal(costOf(pow, 106, 4), 4);
assert.equal(costOf(str, 1, 0), 0);
const cap = Array(12).fill(150);
assert.equal(canAdd(str, 1, 0, 3, 2, cap), true);
assert.equal(canAdd(str, 1, 0, 1, 2, cap), false);
assert.equal(canAdd(agi, 150, 0, 999, 0, cap), false);
assert.equal(canAdd(agi, 148, 2, 999, 56, cap), false);

const data = { cap, aspdmax: 1, cast: [679, 530], hp: 137127, sp: 9409, el: [0, 0, 1], size: [100, 100, 75], rescap: 50, rows: [
	['atkrate', -1, 90], ['long', -1, 197], ['critatk', -1, 26], ['varcast', -1, 55], ['delay', -1, 5],
	['idefrace', 12, 50], ['idefrace', 10, -50], ['idefclass', 1, 120], ['ele', 10, 25], ['ele', 3, 10], ['subele', 5, 12], ['subraceif', 8, 6, 0x351],
	['sk', 2233, 45], ['sk', 5336, 60], ['skcool', 2233, -700], ['hpdrain', -1, 40], ['hpdrainper', -1, 9], ['hploss', 5000, 10], ['reseff', 2, 10000], ['ratioclass', -1, 1 << 6], ['unbreakable', -1, 0x12], ['novidade', -1, 7]
] };
const tabs = build({ atak: 744, atak2: 1106, crate: 4 }, data, id => `S${id}`, id => `M${id}`), rows = Object.values(tabs).flat().flatMap(c => c.rows || []), value = key => rows.find(r => r.key === key)?.value;
assert.deepEqual([...Object.keys(tabs), 'Buffs'], TABS);
assert.equal(value('atkrate'), '+90%');
assert.equal(value('atak'), '744 + 1.106');
assert.equal(value('varcast'), '−55%');
assert.equal(rows.find(r => r.key === 'varcast').note, 'sem efeito');
assert.equal(value('delay'), '−5%');
assert.equal(value('idefrace:12'), '+50%');
assert.equal(value('idefrace:10'), '0%');        // "todas as raças" menos jogadores
assert.equal(value('idefclass:1'), '+100%');     // teto
assert.equal(value('ele:3'), '+35%');            // todos + fogo
assert.equal(value('subele:5'), '−12%');
assert.equal(rows.find(r => r.key.startsWith('subraceif')).label, 'De: Anjo (físico)');
assert.equal(value('skcool:2233:0'), '−0,7 s');
assert.equal(value('hpdrain'), '4%');
assert.equal(value('hpdrainper'), '9%');
assert.equal(rows.find(r => r.key === 'hpdrainper').note, '4% de chance');
assert.equal(value('hploss:5000:0'), '−10');
assert.equal(value('reseff:2:0'), '100%');
assert.equal(rows.find(r => r.key === 'ratioclass').label, 'Contra: qualquer monstro');
assert.equal(value('unbreakable'), 'Arma, Armadura');
assert.equal(tabs.Habilidades[0].rows[0].label, 'S5336');
assert.ok(rows.some(r => r.label === 'novidade'));
assert.equal(search(tabs, 'conjuracao variavel').length, 2);      // por DEX e INT, por itens

// Pontos e presets: mesmo custo do servidor (selftest "pontos:").
const at = (...x) => [...x, ...Array(12 - x.length).fill(0)], ones = at(1, 1, 1, 1, 1, 1);
assert.equal(missingText(at(5, 1, 1, 1, 1, 1), at(5, 9, 1, 1, 1, 1), [2, 0]), 'Faltam 14 pontos de atributo');
assert.equal(missingText(at(5, 1, 1, 1, 1, 1), ones, [0, 0]), '');
assert.equal(missingText(at(9, 1, 1, 1, 1, 1), at(1, 9, 1, 1, 1, 1), [0, 0]), '');
assert.equal(missingText(ones, at(1, 1, 1, 1, 1, 1, 3), [0, 1], cap), 'Faltam 2 pontos de talento');
assert.equal(missingText(ones, at(151, 1, 1, 1, 1, 1), [9999, 0], cap), 'STR passa do máximo (150)');
assert.deepEqual(parsePreset(`3 ${encodeName('Crítico à ção 1')} ${ones} 1`), { slot: 3, name: 'Crítico à ção 1', values: ones, auto: true });
assert.match(encodeName('ÿþ?>~ção'), /^[A-Za-z0-9_-]+$/);
assert.deepEqual(timesOf([5330, 10, 1000, 0, 500, 500, 150, 142, 700, 700]).map(t => t[1]), ['1,5 s → 0,5 s', '1 s → 0 s', '0,5 s', '0,15 s → 0,14 s', '0,7 s']);
assert.equal(value('caststat'), '−100%');
assert.equal(value('fixcast'), '0%');            // aparece mesmo zerada

// ASPD: % sobre o que falta para 195, direto inteiro, resto = buffs.
const mk = (v, rows, more = {}) => build(v, { ...data, rows, ...more }, id => `S${id}`, id => `M${id}`), all = t => Object.values(t).flat().flatMap(c => c.rows || []);
const speed = all(mk({ aspd: 192 }, [['aspdrate', -1, 35], ['aspdflat', -1, 6]], { aspd: [195, 178], aspdmax: 0 })).find(x => x.key === 'aspd');
assert.deepEqual(speed.steps.map(x => x[2]), ['178', '+5', '+6', '+3']);
assert.equal(speed.note, 'máximo 195');
assert.deepEqual(speed.parts.map(p => p.name), ['aspdrate', 'aspdflat']);
// Comparar: direção certa, inclusive onde menor é melhor.
const diff = compareTabs(mk({ hit: 100, critical: 10 }, [['long', -1, 50], ['skcool', 7, -700], ['varcast', -1, 10], ['short', -1, 5], ['noknock', -1, 1]], { hp: 900 }), mk({ hit: 90, critical: 12 }, [['long', -1, 60], ['skcool', 7, -200], ['varcast', -1, 30], ['race', 6, 4]], { hp: 1000 }));
const names4 = k => diff[k].map(x => `${x.label} ${x.delta}`.trim()).sort();
assert.deepEqual(names4('better'), ['Crítico +2', 'Dano à distância +10%', 'HP máximo +100', 'Variável, por itens −20%']);
assert.deepEqual(names4('worse'), ['Precisão −10', 'S7 +0,5 s']);
assert.deepEqual(names4('added'), ['Contra: Demônio +4%']);
assert.deepEqual(names4('removed'), ['Dano corpo a corpo −5%', 'Não é empurrado']);

// De onde vem: do maior para o menor, com o resto que não é de item.
const pick = key => rows.find(r => r.key === key).from, parts = (from, list) => sourcesOf(from, list, id => `I${id}`, id => `S${id}`, id => `P${id}`).map(s => `${s.title}|${s.note}|${s.value}`);
assert.deepEqual(parts(pick('atkrate'), [[3, '', 2, 10, [13], 15], [1, '', 3, 11, [0], 60], [4, '', 0, 0, [7, 8], 5]]), ['I11|Efeito da peça|+60%', 'I10|Afixo|+15%', 'I7 + I8|Conjunto|+5%', 'Classe, habilidades e buffs|O que não vem de itens|+10%']);
assert.deepEqual(parts(pick('varcast'), [[2, '', 2, 10, [4001], 55]]), ['I4001|Carta em I10|−55%']);
assert.equal(pick('ele:3').subs, '10,3');
assert.equal(pick('subraceif:8:0').extra, 0x351);
assert.deepEqual(parts(pick('idefrace:12'), [[9, 'power', 0, 0, [0], 50]]), ['P0|Poder do Legado|+50%']);
assert.deepEqual(parts(pick('atak'), [[9, 'board', 0, 0, [0], 8]]), ['Tabuleiro|Midgard|+8']);
assert.deepEqual(parts(statRowOf(str, { str2: 39 }).from, [[3, '', 2, 10, [3], 36]]), ['I10|Afixo|+36', 'Classe, habilidades e buffs|O que não vem de itens|+3']);

// Todo nome mandado pelo servidor tem texto na janela (nada cai em "Outros").
const source = read('../../third-party/midgard/files/src/map/midgard/attributes.cpp').split('if (r.sums == nullptr)')[0];
const names = [...new Set([...source.matchAll(/(?:r\.(?:one|add|list|items|autospells|timed)\(|against\(r, )"(\w+)"/g)].map(m => m[1]))];
assert.ok(names.length > 140, `só ${names.length} nomes`);
const every = build({}, { ...data, rows: names.map(n => [n, 0, 1, 1]) }, String, String);
assert.deepEqual(every.Utilidade.find(c => c.title === 'Outros')?.rows.map(r => r.label) || [], []);
// Sem resposta do servidor a janela ainda abre.
assert.ok(build({}, null, String, String).Resumo[0].rows.length);
console.log(`atributos: OK (${names.length} nomes)`);
