// Rota do client × rota do servidor, com os .gat do jogo (app aberto). Toda andada que o servidor aceita tem de virar rota no
// client: quando não vira, o personagem para na tela enquanto o servidor anda, e depois "teleporta".
//   node scripts/test-pathfinding.mjs [arquivo PathFinding.js] [andadas por mapa=1500]
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const base = process.env.RO_ASSETS || 'http://127.0.0.1:3338';
const file = process.argv[2] || 'vendor/roBrowserLegacy/src/Utils/PathFinding.js';
const N = Number(process.argv[3]) || 1500;
const PF = (await import(pathToFileURL(resolve(file)))).default;
const TYPE = { NONE: 1, WALKABLE: 2, WATER: 4, SNIPABLE: 8 };
const MAX = 32, BENT = 8;   // max_walk_path e CLIENT_BENT_LEG (autocaca_nav.cpp)

async function load(map) {
	const r = await fetch(`${base}/data/${map}.gat`);
	if (!r.ok) throw Error(`sem ${map}.gat`);
	const b = Buffer.from(await r.arrayBuffer()), w = b.readUInt32LE(6), h = b.readUInt32LE(10), cells = new Uint8Array(w * h);
	for (let i = 0; i < w * h; i++) { const t = b.readUInt32LE(14 + i * 20 + 16) & 7; cells[i] = t === 1 ? TYPE.NONE : t === 5 ? TYPE.SNIPABLE : TYPE.WALKABLE | TYPE.SNIPABLE; }
	return { map, w, h, cells };
}
const no = (g, x, y) => x < 0 || y < 0 || x >= g.w || y >= g.h || !(g.cells[x + y * g.w] & TYPE.WALKABLE);

/** path_search_long do rAthena (linha livre). */
function serverLong(g, x0, y0, x1, y1) {
	let dx = x1 - x0;
	if (dx < 0) { [x0, x1] = [x1, x0]; [y0, y1] = [y1, y0]; dx = -dx; }
	const dy = y1 - y0, weight = dx > Math.abs(dy) ? dx : Math.abs(dy);
	let wx = 0, wy = 0;
	while (x0 !== x1 || y0 !== y1) {
		wx += dx; wy += dy;
		if (wx >= weight) { wx -= weight; x0++; }
		if (wy >= weight) { wy -= weight; y0++; } else if (wy < 0) { wy += weight; y0--; }
		if ((x0 !== x1 || y0 !== y1) && no(g, x0, y0)) return false;
	}
	return true;
}
/** path_search do rAthena (A* com janela 32×32 que falha na colisão). Devolve o nº de passos, ou 0. */
function serverSteps(g, x0, y0, x1, y1) {
	if (no(g, x1, y1)) return 0;
	const tp = new Map(), idx = (x, y) => (x + y * 32) & 1023, heu = (x, y) => 10 * (Math.abs(x - x1) + Math.abs(y - y1));
	const open = [{ x: x0, y: y0, g: 0, f: heu(x0, y0), p: null, open: true }];
	tp.set(idx(x0, y0), open[0]);
	for (;;) {
		if (!open.length) return 0;
		let k = 0;
		for (let i = 1; i < open.length; i++) if (open[i].f < open[k].f) k = i;
		const c = open.splice(k, 1)[0];
		c.open = false;
		if (c.x === x1 && c.y === y1) { let n = 0; for (let p = c; p.p; p = p.p) n++; return n > 32 ? 0 : n; }
		const { x, y } = c, up = !no(g, x, y + 1), dn = !no(g, x, y - 1), rt = !no(g, x + 1, y), lf = !no(g, x - 1, y);
		for (const [ox, oy, ok, cost] of [[1, -1, dn && rt, 14], [1, 0, rt, 10], [1, 1, up && rt, 14], [0, 1, up, 10], [-1, 1, up && lf, 14], [-1, 0, lf, 10], [-1, -1, dn && lf, 14], [0, -1, dn, 10]]) {
			const nx = x + ox, ny = y + oy;
			if (!ok || no(g, nx, ny)) continue;
			const i = idx(nx, ny), q = tp.get(i), ng = c.g + cost;
			if (q && (q.x !== nx || q.y !== ny)) return 0;
			if (!q) { const n = { x: nx, y: ny, g: ng, f: ng + heu(nx, ny), p: c, open: true }; tp.set(i, n); open.push(n); }
			else if (ng < q.g) { q.g = ng; q.f = ng + heu(nx, ny); q.p = c; if (!q.open) { q.open = true; open.push(q); } }
		}
	}
}
const setGat = g => PF.setGat({ width: g.w, height: g.h, cells: g.cells, types: TYPE });
const out = new Int16Array((PF.MAX_WALKPATH + 1) * 2);
const clientSteps = (x0, y0, x1, y1) => { const c = PF.search(x0, y0, x1, y1, 0, out); return c > 1 ? c - 1 : 0; };
/** A rota devolvida é contínua, só pisa em célula livre e termina no destino? */
function valid(g, n, x0, y0, x1, y1) {
	if (out[0] !== x0 || out[1] !== y0 || out[n * 2] !== x1 || out[n * 2 + 1] !== y1) return false;
	for (let i = 1; i <= n; i++) { const x = out[i * 2], y = out[i * 2 + 1], dx = x - out[i * 2 - 2], dy = y - out[i * 2 - 1];
		if (Math.max(Math.abs(dx), Math.abs(dy)) !== 1 || no(g, x, y) || (dx && dy && (no(g, x - dx, y) || no(g, x, y - dy)))) return false; }
	return true;
}

// Trechos recusados no jogo em 2026-12-26 (tools/perf/pulso.mjs).
const casos = { cmd_fild03: [[213, 217, 244, 187], [228, 202, 247, 188], [145, 172, 120, 140], [128, 155, 120, 138], [132, 95, 141, 78], [133, 94, 162, 82], [192, 103, 222, 128], [203, 114, 227, 133]], prt_fild02: [[209, 90, 178, 82], [107, 87, 99, 75], [102, 78, 82, 50]] };
// Andadas reais (mesmo dia): o servidor foi de A para B e, no pacote seguinte, estava em C. C tem de estar na rota do client,
// senão o personagem anda por outras células e leva um puxão ao parar.
const reais = {
	gefenia03: [[93, 149, 123, 159, 102, 156], [102, 156, 132, 168, 109, 164], [109, 164, 140, 169, 119, 168], [119, 168, 146, 169, 143, 169], [153, 204, 158, 204, 156, 205]],
	mal_dun01: [[85, 202, 117, 174, 115, 175]],
	gefenia04: [[145, 162, 118, 188, 144, 163], [144, 163, 118, 188, 119, 186], [118, 215, 116, 222, 116, 221], [116, 221, 114, 228, 114, 226]],
};
let bad = 0;
for (const [map, list] of Object.entries(reais)) {
	setGat(await load(map));
	let fora = 0;
	for (const [x0, y0, x1, y1, cx, cy] of list) {
		const n = clientSteps(x0, y0, x1, y1);
		let on = false;
		for (let i = 0; i <= n; i++) on ||= out[i * 2] === cx && out[i * 2 + 1] === cy;
		if (!on) fora++;
	}
	bad += fora;
	console.log(`  andadas reais em ${map}: ${list.length - fora}/${list.length} com o servidor na rota do client`);
}
let seed = 7;
const rnd = n => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return Math.floor(seed / 0x80000000 * n); };
for (const map of ['cmd_fild03', 'prt_fild02', 'gef_fild01', 'prt_maze03', 'gef_dun01', 'moc_fild18']) {
	let g;
	try { g = await load(map); } catch (e) { console.log(map, e.message); continue; }
	setGat(g);
	for (const c of casos[map] || []) { const n = clientSteps(...c), ok = n && valid(g, n, ...c); if (!ok) bad++; console.log(`  caso ${map} ${c}: servidor ${serverSteps(g, ...c)} passos, client ${n || 'RECUSOU'}`); }
	const r = { reto: [0, 0], torto: [0, 0] };
	let wrong = 0, ms = 0, tries = 0;
	while (r.reto[0] + r.torto[0] < N && tries++ < N * 60) {
		const x0 = rnd(g.w), y0 = rnd(g.h);
		if (no(g, x0, y0)) continue;
		const x1 = x0 + rnd(2 * MAX + 1) - MAX, y1 = y0 + rnd(2 * MAX + 1) - MAX, n = (x0 === x1 && y0 === y1) || no(g, x1, y1) ? 0 : serverSteps(g, x0, y0, x1, y1);
		if (!n) continue;
		const k = serverLong(g, x0, y0, x1, y1) ? 'reto' : 'torto';
		if (k === 'torto' && n > 14) continue;   // OFFICIAL_WALKPATH: o próprio servidor não anda
		const t = performance.now(), c = clientSteps(x0, y0, x1, y1);
		ms += performance.now() - t;
		r[k][0]++;
		if (!c) r[k][1]++; else if (!valid(g, c, x0, y0, x1, y1)) wrong++;
	}
	bad += r.reto[1] + r.torto[1] + wrong;
	const pc = ([a, b]) => `${b}/${a} (${(100 * b / Math.max(1, a)).toFixed(1)}%)`;
	console.log(`${map.padEnd(11)} recusadas pelo client: linha livre ${pc(r.reto)}, com desvio ${pc(r.torto)}; rota inválida ${wrong}; ${(ms * 1000 / Math.max(1, r.reto[0] + r.torto[0])).toFixed(0)} µs por rota`);
}
console.log(bad ? `FALHA: ${bad}` : 'OK: o client monta a rota de toda andada que o servidor aceita');
process.exit(bad ? 1 : 0);
