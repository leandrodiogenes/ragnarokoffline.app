// Conta de "Pronta" da janela de Dungeons (#1413). node scripts/midgard/test-dungeons.mjs
import { readFileSync } from 'node:fs';
const load = async f => import('data:text/javascript;base64,' + Buffer.from(readFileSync(new URL(`../../patches/dungeons/${f}`, import.meta.url))).toString('base64'));
const { default: DATA } = await load('DungeonDados.js'), { default: GUIDES } = await load('DungeonGuias.js'), { asks, situation, wait, stale, clock, span } = await load('DungeonEstado.js');
let bad = 0;
const ok = (what, got, want = true) => { const y = JSON.stringify(got) === JSON.stringify(want); if (!y) bad++; console.log(`${y ? 'OK   ' : 'FALHA'} ${what}${y ? '' : `: veio ${JSON.stringify(got)}, esperado ${JSON.stringify(want)}`}`); };
const d = id => DATA.find(x => x.id === id);
const S = (o = {}) => ({ lv: 273, jb: 60, cls: 4332, now: 1_800_000_000, wd: 3, pt: [1, 1], q: [], v: {}, i: {}, in: null, at: 0, ...o });
const L = (id, o, now) => { const r = situation(d(id), S(o), now); return [r.tone, r.label]; };

ok('70 instâncias, sem id repetido', [DATA.length, new Set(DATA.map(x => x.id)).size], [70, 70]);
ok('pedido cabe na ponte e só tem listas simples', /^[\d,]+ [\w,]+ [\d,]+$/.test(asks(DATA)) && asks(DATA).split(' ').every(x => x.split(',').length <= 200));
ok('todo "Ir" tem ponto', DATA.every(x => (x.need || []).every(n => !n.at || n.ir > 0)));
ok('Old Glast Heim livre', L(12), ['ok', 'Pronta']);
ok('nível baixo', L(12, { lv: 95 }), ['bad', 'Nível 130']);
ok('nível acima do máximo', L(47), ['', 'Só até 60']);
ok('espera de 9 h', L(12, { q: [[12317, 1, 32400]] }), ['info', 'Em 9 h']);
ok('a espera anda com o relógio do client', L(12, { q: [[12317, 1, 32400]] }, 30_000_000), ['info', 'Em 40 min']);
ok('espera vencida libera', L(12, { q: [[12317, 1, 60]] }, 61_000), ['ok', 'Pronta']);
ok('espera vencida: a primeira conversa só limpa', stale(d(12), S({ q: [[12317, 1, 0]] })) && !stale(d(12), S()));
ok('7 dias', L(1, { pt: [2, 1], q: [[60200, 1, 500000]] }), ['info', 'Em 6 dias']);
ok('a maior das duas esperas vale (Nidhoggur)', wait(d(4), S({ q: [[3135, 1, 200000], [3136, 1, 14400]] })), 200000);
ok('grupo de 2', [L(1), L(1, { pt: [2, 0] })], [['warn', 'Grupo de 2'], ['ok', 'Pronta']]);
ok('sem grupo continua pronta, com aviso no requisito', [L(12, { pt: [0, 0] }), situation(d(12), S({ pt: [0, 0] })).reqs[1][0]], [['ok', 'Pronta'], 'warn']);
ok('item alugado (Culvert)', [L(6), L(6, { i: { 6436: 1 } })], [['warn', 'Falta item'], ['ok', 'Pronta']]);
ok('fala antes (Isle of Bios)', [L(25), L(25, { q: [[15006, 2, 0]] })], [['warn', 'Falar antes'], ['ok', 'Pronta']]);
ok('missão em andamento (Jitterbug)', [L(24, { q: [[13181, 1, 0]] }), L(24)], [['ok', 'Pronta'], ['warn', 'Falar antes']]);
ok('quest feita (2nd OS Search)', [L(42, { q: [[12452, 1, 0]] }), L(42, { q: [[12452, 2, 0]] })], [['warn', 'Falta quest'], ['ok', 'Pronta']]);
ok('basta uma das quests (Bakonawa)', [L(10), L(10, { v: { malaya_bakona2: 15 } })], [['warn', 'Falta quest'], ['ok', 'Pronta']]);
ok('Leon: só com a missão aceita', [L(14, { v: { saramemory: 3 } }), L(14, { v: { saramemory: 4 } })], [['warn', 'Falar antes'], ['ok', 'Pronta']]);
ok('história: antes, na hora e depois', [L(53), L(53, { v: { ep17_2_main: 31 } }), L(53, { v: { ep17_2_main: 40 } })], [['warn', 'Falta história'], ['ok', 'Pronta'], ['', 'Já feita']]);
ok('dia da semana', [L(46), L(46, { wd: 5 }), L(45, { wd: 0 })], [['warn', 'Só sexta'], ['ok', 'Pronta'], ['ok', 'Pronta']]);
ok('Airship normal espera pela variável', L(10000, { v: { airship_normal_reset: 1_800_007_200 } }), ['info', 'Em 2 h']);
ok('prova de classe', [L(10001), L(10001, { cls: 4054 }), L(10001, { cls: 4054, jb: 70 })], [['', 'Outra classe'], ['', 'Classe 70'], ['ok', 'Pronta']]);
ok('aberta e dentro', [L(12, { in: { id: 12, in: 0 } }), L(12, { in: { id: 12, in: 1 } })], [['info', 'Aberta'], ['info', 'Você está dentro']]);
ok('relógio e prazos', [clock(3725), clock(272), span(5400), span(20)], ['1:02:05', '04:32', '1 h 30', '1 min']);
for (const [id, g] of Object.entries(GUIDES)) {
	const x = d(+id), ids = new Set(x.b.map(b => b[0])), errors = [];
	for (const b of g.chefes.keys()) if (!ids.has(b)) errors.push(`chefe ${b} fora da tabela`);
	for (const [map, , side, x0 = 0, y0 = 0, w = side, under = 0, left = 0] of g.mapas) if (!x.maps.includes(map) || x0 + left < 0 || y0 + under < 0 || x0 + left + w > side || y0 + under + w > side) errors.push(`pedaço fora do mapa: ${map} ${x0},${y0} ${w}`);
	g.etapas.forEach((e, i) => {
		const m = g.mapas[e.m];
		if (!m) { errors.push(`etapa ${i + 1} sem mapa`); return; }
		const [, , side, x0 = 0, y0 = 0, w = side] = m;
		for (const p of e.p) if (p[0] <= x0 || p[1] <= y0 || p[0] >= x0 + w || p[1] >= y0 + w) errors.push(`etapa ${i + 1}: ${p[2]} ${p[0]},${p[1]} fora do quadro`);
		if (!e.t || !e.d || !e.dica) errors.push(`etapa ${i + 1} sem texto`);
	});
	ok(`guia ${x.n}: chefes, quadros e pontos no lugar`, errors, []);
}
console.log(bad ? `${bad} FALHA(S)` : 'tudo certo');
process.exit(bad ? 1 : 0);
