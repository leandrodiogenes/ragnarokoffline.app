// Servidor de mentira das Caçadas: aba Chefões, MVPs por abates (@abatesui) e as três caças do bot (@botui mvph-*).
import Cacadas, { cacadasAbates, cacadasMvpTracker, cacadasAdmin } from '../../patches/CacadasWindow.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import { estilo, mapa, modulos } from './jogo.mjs';
document.head.append(Object.assign(document.createElement('style'), { textContent: estilo }));
modulos.busca = root => UiTheme.searchAll?.(root);
const agora = () => Math.floor(Date.now() / 1000), espera = ms => new Promise(r => setTimeout(r, ms));
const mk = (m, t, meta, em, bs, o = {}) => ({ m, c: 0, meta, rod: 1, ch: 0, t: t.map(x => (Array.isArray(x) ? x : [x, 0, 0, 0])), f: 0, n: meta, e: 0, em, b: 0, bs, u: 0, z: 0, pm: meta, pe: em, a: '', ...o });
const sim = globalThis.sim = { pedidos: [], falha: '', maps: [
	mk('lhz_dun_n', [[3208, 57, 1, 0], [3209, 110, 2, 1], [3210, 0, 4, 0], 3211, 3212, 3213, 3226, 3227, 3228, 3229, 3230, 3231, 3232], 110, 100, [3220, 3221, 3222, 3223, 3224, 3225, 3240, 3241, 3242, 3243, 3244, 3245, 3246], { c: 1, rod: 4, f: 937, n: 5720 }),
	mk('tur_d04_i', [[3799, 125, 0, 0], [3800, 40, 0, 0], [3801, 125, 0, 0], [3802, 12, 0, 0], [3803, 99, 0, 0]], 125, 120, [3804], { c: 1, f: 401, n: 625, u: agora() - 90000, z: 3 }),
	mk('ant_d02_i', [21386, 21387, 21388, 21389, 21390, 21391, 21392, 21393, 21394], 150, 120, [21395], { a: 'nível 160' }),
	mk('iz_d04_i', [20801, 20802, 20803, 20804, 20805], 75, 120, [20811], { f: 75, b: [20811, 100, 90] }),
	mk('iz_d05_i', [20806, 20807, 20808, 20809, 20810], 75, 120, [20843], { f: 20, e: agora() + 2400, u: agora() - 4800, z: 1 }),
	mk('com_d02_i', [20270, 20271, 20272], 75, 120, [20273], { f: 75, e: agora() + 65 }),
	mk('ein_d02_i', [20255, 20256, 20257, 20258, 20259], 125, 120, [20260], { f: 60 }),
	mk('pay_d03_i', [3759], 50, 0, [3758], { ch: 10, f: 50 }),
	mk('prt_mz03_i', [[20521, 1, 0, 0], 20522, 20523, 20524], 1, 120, [20520], { c: 1, f: 1, n: 4 })
], bot: { on: 0, so: '', 1: [[1039], 3, 2], 2: [[1096], 3, 2], 3: [['tur_d04_i'], 3, 120] } };
const bot = () => `ok|${sim.bot.on}|${sim.bot.so}|${[1, 2, 3].map(k => `${sim.bot[k][0].join()}|${sim.bot[k][1]}|${sim.bot[k][2]}`).join('|')}`;
async function servidor(cmd, line) {
	line = String(line);
	sim.pedidos.push(`${cmd} ${line}`);
	await espera(60);
	if (sim.falha) { const f = sim.falha; sim.falha = ''; return f; }
	const [op, a, b, c] = line.split(' ');
	if (cmd === 'abatesui') {
		if (op === 'quest') { sim.quest = +a; sim.maps[2].a = +a ? 'quest do Mirko, em anthell02 177,190' : ''; }
		if (op === 'lista' || op === 'quest') return `ok|${JSON.stringify({ now: agora(), gm: 1, q: sim.quest || 0, nm: [[20260, 'Shining Teddy Bear', 27312], [20520, 'Chaos Baphomet', 300011], ...[3758, 3804, 21395, 20811, 20843, 20273, 3220, 3221, 3222].map(id => [id, '', 4000 + id % 100])], l: sim.maps })}`;
		const d = sim.maps.find(x => x.m === a);
		if (op === 'cfg') { d.meta = +b < 0 ? d.pm : +b; d.em = +c < 0 ? d.pe : +c; if (!d.c) d.n = d.meta; }
		return `ok|${JSON.stringify(d)}`;
	}
	if (cmd === 'botui') {
		if (op === 'mvph-set') { const l = sim.bot[a][0]; for (const id of b.split(',').map(x => (a === '3' ? x : +x))) { const i = l.indexOf(id); if (+c && i < 0) l.push(id); if (!+c && i >= 0) l.splice(i, 1); } }
		if (op === 'mvph-limpar') sim.bot[a][0] = [];
		if (op === 'mvph-opt') { sim.bot[a][1] = +b; sim.bot[a][2] = +c; }
		if (op === 'mvph-iniciar') { sim.bot.on = +a; sim.bot.so = b || ''; }
		if (op === 'mvph-parar') sim.bot.on = 0;
		return bot();
	}
	if (cmd === 'bestui' && op === 'chefes') return `ok|${JSON.stringify({ now: agora(), list: [[1096, 'Angeling', 77, 4054, 0, [['pay_fild04', 1, 0, 0, 1, 3600, 5400]]], [1090, 'Mastering', 2, 4001, 0, [['prt_fild02', 1, 1, 200, 1, 300, 300]]]], miss: [], add: [], del: [] })}`;
	if (cmd === 'cacadasui') {
		if (op === 'mvps') return 'ok|5|1|1000|1039:81:4147:prt_maze03=1:~3804:165:27119::~3220:189:0:lhz_dun_n=1:~3758:118:0::~1956:99:0::';
		if (op === 'mvpstate') return `ok|${agora()}|0:1039:prt_maze03:0:${agora() + 720}:${agora() - 6480}:4:Leandro:0:7200:7800~1:3220:lhz_dun_n:5:937:0:0::0:0:0`;
		if (op === 'adm_mr') return `ok|${agora()}|0:1039:prt_maze03:0:${agora() + 720}:${agora() - 6480}:4:Leandro:0:0:0:0:0:7200:600:0:~1:3220:lhz_dun_n:5:937:0:0::0:0:0:0:0:6000:0:0:|100|1|0|${agora() - 4000}`;
		if (op === 'abwarp') return `ok|warp|${a}`;
		if (op === 'mobinfo') return 'ok';
	}
	return 'err|sem resposta no teste';
}
Cacadas.setTransport(servidor);
for (const c of [Cacadas, cacadasAbates, cacadasMvpTracker, cacadasAdmin]) c.prepare();
Object.assign(globalThis, { Cacadas, cacadasAbates, cacadasMvpTracker, cacadasAdmin, UiTheme, mapa,
	entra(m) { mapa.currentMap = `${m}.gat`; cacadasAbates.mapReady(); }, evento: t => Cacadas.serverEvent(t),
	$c: s => Cacadas.getRoot().querySelector(s), $w: s => cacadasAbates.getRoot().querySelector(s) });
Cacadas.append();
Cacadas._host.style.left = '20px';
Cacadas._host.style.top = '10px';
$c('.cw-tab[data-tab="mvp"]').click();
