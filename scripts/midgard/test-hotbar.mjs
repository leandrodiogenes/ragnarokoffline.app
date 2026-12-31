// Contas da barra de atalhos e da barra de buffs (épico 104), sem navegador. Uso: node scripts/midgard/test-hotbar.mjs
// A tela inteira, com os componentes de verdade: scripts/hotbar-harness.
import fs from 'node:fs';
const src = fs.readFileSync(new URL('../../patches/hotbar/HotBarMath.js', import.meta.url), 'utf8');
const M = await import('data:text/javascript,' + encodeURIComponent(src));
let n = 0, falhas = 0;
const ck = (nome, ok, extra = '') => { n++; if (!ok) { falhas++; if (falhas < 20) console.log('FALHA', nome, JSON.stringify(extra)); } };
const cruza = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

for (let cols = 4; cols <= 18; cols++) for (const rows of [0, 1, 2, 3, 4]) for (const cresce of M.OPCOES.cresce) for (const linha of M.OPCOES.linha) for (const meio of M.OPCOES.meio) for (const tecla of M.OPCOES.tecla) for (const lado of [true, false]) for (const fps of [true, false]) {
	const L = M.lugares(M.limpa({ cols, rows, cresce, linha, meio, tecla, lado, fps })), nome = [cols, rows, cresce, linha, meio, tecla, lado, fps].join(' ');
	const s = L.slots.map(p => ({ ...p, w: M.S, h: M.S })), outros = [{ ...L.trava, w: 18, h: 18 }, ...(L.fps ? [{ ...L.fps, w: 52, h: 20 }] : []), ...[L.auto, L.pot].filter(Boolean).map(p => ({ ...p, w: 44, h: 44 }))], todos = [...s, ...outros];
	ck(`${nome}: dentro da barra`, todos.every(b => b.x >= 0 && b.y >= 0 && b.x + b.w <= L.w && b.y + b.h <= L.h), L);
	ck(`${nome}: nada se cobre`, !todos.some((a, i) => todos.some((b, j) => j > i && cruza(a, b))));
	ck(`${nome}: um espaço por lugar`, new Set(s.map(p => p.i)).size === cols * Math.max(1, rows));
	ck(`${nome}: losango no centro`, !L.meio || Math.abs(L.meio.x + L.meio.d / 2 - L.w / 2) <= 1);
}
const todos = [0, 1, 2, 3].flatMap(b => Array.from({ length: 18 }, (_, c) => M.indice(b, c)));
ck('72 espaços diferentes', new Set(todos).size === 72 && Math.max(...todos) === M.TOTAL - 1 && M.noServidor(M.TOTAL - 1).pos < 38 && !todos.includes(36) && !todos.includes(37) && !todos.includes(M.MEIO));
ck('ida e volta', todos.every(i => { const o = M.onde(i); return M.indice(o.b, o.c) === i; }));
ck('segunda aba', JSON.stringify([M.noServidor(35), M.noServidor(38), M.noServidor(50), M.noServidor(74)]) === '[{"aba":0,"pos":35},{"aba":1,"pos":0},{"aba":1,"pos":12},{"aba":1,"pos":36}]');
ck('teclas', [M.tecla(0), M.tecla(17), M.tecla(38), M.tecla(50), M.tecla(51), M.tecla(74), M.tecla(36)].join() === 'F1_1,F2_9,F5_1,F5_13,F5_14,F5_37,');
ck('mesma barra', M.mesmaBarra(41).join() === '9,10,11,12,13,14,15,16,17,41,42,43,57,58,59,60,61,62' && M.mesmaBarra(62).join() === M.mesmaBarra(9).join());

const lixo = M.limpa({ cols: 99, rows: 'x', meio: '?', trava: 'sim', b: { por: -1, a: { h: 'Z' }, t: { cima: 9999 } } });
ck('configuração estragada', lixo.cols === 18 && lixo.rows === 2 && lixo.meio === 'auto' && lixo.trava === true && lixo.b.por === 6 && lixo.b.a.h === 'C' && lixo.b.t.cima === 200, lixo);
ck('sempre na mesma ordem', JSON.stringify(M.limpa(JSON.parse(JSON.stringify(M.limpa({ b: {}, rows: 3 }))))) === JSON.stringify(M.limpa({ rows: 3 })));
ck('modelos válidos', Object.values(M.MODELOS).every(([, m]) => { const c = M.limpa(m); return Object.keys(m).every(k => c[k] === m[k]); }));

for (const ini of M.OPCOES.ini) for (const por of [6, 10, 20]) for (const com of [0, 6]) for (const junto of [true, false]) for (const dir of M.OPCOES.dir) for (const tempo of [true, false]) {
	const o = { com, junto, dir, por, ini, novas: -1, tempo }, alto = M.passoBuff(tempo).alto, nome = [ini, por, com, junto, dir, tempo].join(' ');
	const p = M.lugarBuff({ ...o, n: 40 }).map(q => ({ ...q, w: M.B, h: alto }));
	ck(`buffs ${nome}: nada se cobre`, !p.some((a, i) => p.some((b, j) => j > i && cruza(a, b))));
	const q = M.lugarBuff({ ...o, n: 41 });
	if (com) {   // comida e efeitos separados (#1797): na mesma linha, no sentido dela; em linha própria, entre as linhas
		const eixo = (dir === 'h') === junto ? 'x' : 'y', tam = eixo === 'x' ? 'w' : 'h', outro = eixo === 'x' ? 'y' : 'x', com0 = p.slice(0, com), ef = p.slice(com).filter(b => !junto || b[outro] === p[0][outro]);
		const vao = (a, b) => Math.max(a[eixo] - b[eixo] - b[tam], b[eixo] - a[eixo] - a[tam]), menor = Math.min(...ef.flatMap(b => com0.map(a => vao(a, b)))), entre = junto ? com0[1][eixo] - com0[0][eixo] - com0[0][tam] : 0;
		ck(`buffs ${nome}: folga da comida`, !ef.length || menor >= M.FOLGA + entre && menor <= M.FOLGA + 8, [menor, entre]);
	}
	ck(`buffs ${nome}: um a mais não mexe nos outros`, p.every((a, i) => a.x === q[i].x && a.y === q[i].y));
	const [x, y] = M.dentro(-500, 5000, p, 1.4, alto, 2560, 1369);
	ck(`buffs ${nome}: cabe na tela`, dir === 'v' && por > 18 || p.every(a => x + a.x * 1.4 >= 3 && y + a.y * 1.4 >= 3 && x + (a.x + M.B) * 1.4 <= 2557 && y + (a.y + alto) * 1.4 <= 1366), [x, y]);
}
{
	const m = M.medidor(), r = []; let t = 1000;
	for (let i = 0; i < 1200; i++) { const x = m(t); if (x) r.push(x); t += 1000 / 120; }   // 10 s a 120
	ck('fps: 120 firmes', r.length >= 9 && r.every(x => Math.abs(x.agora - 120) <= 1) && r[0].menor === null && Math.abs(r.at(-1).menor - 120) <= 1, r);
	r.length = 0; for (let i = 0; i < 90; i++) { const x = m(t); if (x) r.push(x); t += 1000 / 30; } ck('fps: queda aparece e fica no menor', r.at(-1).agora <= 31 && r.at(-1).menor <= 31, r);
	t += 60000; r.length = 0; for (let i = 0; i < 240; i++) { const x = m(t); if (x) r.push(x); t += 1000 / 120; } ck('fps: minimizada não conta', r.length && r.every(x => x.agora >= 119) && r.at(-1).menor > 20, r);
}
ck('quem sai deixa o lugar para o da ponta', M.ordena(['a', 'b', 'c', 'd'], ['a', 'c', 'd']).join() === 'a,d,c');
ck('vários saem, um entra', M.ordena(['a', 'b', 'c', 'd', 'e'], ['b', 'd', 'x']).join() === 'x,b,d' && M.ordena(['a'], []).length === 0);
console.log(falhas ? `${falhas} falhas em ${n}` : `tudo certo (${n} casos)`);
process.exitCode = falhas ? 1 : 0;
