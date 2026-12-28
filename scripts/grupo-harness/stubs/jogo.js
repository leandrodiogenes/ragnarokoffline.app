// Servidor de mentira do @grupoui, com as mesmas regras da fila (#1547/#1549). window.LOG guarda os pedidos.
const LOOK = [1, 5, 2, 0, 0, 0, 0, 0, 0, 0, 0, ''];
const T = { 150001: ['Dearlord', 4257, 274], 150010: ['TiffaCura', 4256, 258], 150006: ['Feiticeira', 4255, 255], 150008: ['Emperor', 4302, 265], 150012: ['Linker', 4240, 152], 150002: ['Vendedora', 4064, 151],
	150009: ['Bandit', 4215, 150], 150007: ['Chemical', 4078, 149], 150015: ['Aeris', 4351, 85], 150013: ['Sinner', 12, 84], 150014: ['Shura', 25, 84] };
export const srv = { me: 150001, g: [150001, 150010, 150006, 150008], f: [], salva: [150001, 150010, 150006, 150008], o: { volta: 1, exp: 0, party: 1, nivel: 0, revive: 1, loot: 1, lootc: 0 }, recusa: {}, demora: 900, solto: {} };
window.LOG = [];
let evento = () => {};
export const liga = fn => { evento = fn; };
const m = cid => [cid, T[cid][0], T[cid][1], T[cid][2], 60, 150000, 189000, 9000, 14000, 'moc_fild20', cid === srv.me ? 1 : 0, 0, cid === srv.me ? 0 : 1, cid === srv.me ? '' : 'caçando', LOOK, 1, 0, 13900000, 112, 600, 1800, 10000];
const estado = c => JSON.stringify({ me: srv.me, g: srv.g.map(m), c: c ? Object.keys(T).map(Number).filter(x => !srv.g.includes(x)).map(x => [x, T[x][0], T[x][1], T[x][2], 0, 1, 50, LOOK, 'prontera']) : [],
	f: srv.f.map(x => [x.cid, T[x.cid][0], T[x.cid][1], T[x.cid][2], x.motivo || '', x.desistiu ? 1 : 0, x.novo ? 1 : 0, srv.salva.includes(x.cid) ? srv.salva.indexOf(x.cid) : srv.salva.length]), o: srv.o });
export function fila(cids, novo) {
	for (const cid of cids) {
		const x = { cid, novo };
		srv.f = srv.f.filter(y => y.cid !== cid).concat(x);
		setTimeout(() => {
			if (!srv.f.includes(x)) return;
			if (srv.recusa[cid]) {
				if (novo) { srv.f = srv.f.filter(y => y !== x); evento('erro ' + srv.recusa[cid]); } else { x.desistiu = true; x.motivo = srv.recusa[cid]; }
				return evento('mudou');
			}
			srv.f = srv.f.filter(y => y !== x);
			srv.g.push(cid);
			if (!srv.salva.includes(cid)) srv.salva.push(cid);
			srv.g.sort((a, b) => srv.salva.indexOf(a) - srv.salva.indexOf(b));
			evento(`ok ${T[cid][0]} entrou ao seu lado.`);
		}, srv.demora * (1 + srv.f.length * 0.4));
	}
}
export async function servidor(cmd, line) {
	if (!line.startsWith('estado')) window.LOG.push(`${cmd} ${line}`);
	await new Promise(r => setTimeout(r, 40));
	const [v, a = ''] = line.split(' '), ids = a.split(',').map(Number);
	if (cmd !== 'grupoui') return 'ok|{}';
	if (v === 'estado') return 'ok|' + estado(a !== 'g');
	if (v === 'ficha') return 'ok|' + JSON.stringify({ cid: +a, st: [1, 2, 3, 4, 5, 6], tr: [0, 0, 0, 0, 0, 0], hp: 1, hpm: 2, sp: 1, spm: 2, peso: 1, pesom: 2, zeny: 3, mapa: 'prontera', x: 1, y: 1, bexp: 100, jexp: 100, eq: [], sk: [], banco: 1 });
	if (v === 'soltar') {
		const sai = a === 'todos' ? srv.g.filter(x => x !== srv.me) : ids;
		for (const c of sai) srv.solto[c] = srv.salva.indexOf(c);
		srv.g = srv.g.filter(x => !sai.includes(x)); srv.salva = srv.salva.filter(x => !sai.includes(x));
		setTimeout(() => evento('mudou'), 20);
		return `ok|${sai.length} saindo do jogo.`;
	}
	if (v === 'desfazer') { for (const c of [...ids].sort((x, y) => srv.solto[x] - srv.solto[y])) srv.salva.splice(srv.solto[c], 0, c); fila(ids, false); return 'ok|Voltando para o grupo...'; }
	if (v === 'adicionar') { fila(ids, true); return `ok|Adicionando ${ids.length} personagem(ns)...`; }
	if (v === 'cancelar') { srv.g = srv.g.filter(x => !ids.includes(x)); srv.f = srv.f.filter(x => !ids.includes(x.cid)); srv.salva = srv.salva.filter(x => !ids.includes(x)); setTimeout(() => evento('mudou'), 20); return 'ok|Saindo do grupo...'; }
	if (v === 'retentar') { fila(ids, false); return 'ok|Tentando de novo...'; }
	if (v === 'esquecer') { srv.f = srv.f.filter(x => x.cid !== +a); srv.salva = srv.salva.filter(x => x !== +a); return 'ok|Fora do grupo: não volta mais no próximo login.'; }
	if (v === 'loot') srv.o.loot = +a;
	if (v === 'lootchefe') srv.o.lootc = +a;
	if (v === 'nivel') srv.o.nivel = +a;
	return 'ok|Feito.';
}
export const fichaDoJob = () => null;
export const makeChar = look => ({ look });
export const loadChar = async () => true;
export const drawChar = (canvas, e) => { const x = canvas.getContext('2d'); x.clearRect(0, 0, 200, 200); x.fillStyle = `hsl(${(e.look.job * 47) % 360} 45% 55%)`; x.fillRect(canvas.width / 2 - 18, 25, 36, 85); };
