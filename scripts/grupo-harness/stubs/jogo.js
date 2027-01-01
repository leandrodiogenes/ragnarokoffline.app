// Servidor de mentira do @grupoui, com as mesmas regras da fila (#1547/#1549). window.LOG guarda os pedidos.
const LOOK = [1, 5, 2, 0, 0, 0, 0, 0, 0, 0, 0, ''];
const T = { 150001: ['Dearlord', 4257, 274], 150010: ['TiffaCura', 4256, 258], 150006: ['Feiticeira', 4255, 255], 150008: ['Emperor', 4302, 265], 150012: ['Linker', 4240, 152], 150002: ['Vendedora', 4064, 151],
	150009: ['Bandit', 4215, 150], 150007: ['Chemical', 4078, 149], 150015: ['Aeris', 4351, 85], 150013: ['Sinner', 12, 84], 150014: ['Shura', 25, 84] };
export const srv = { me: 150001, g: [150001, 150010, 150006, 150008], f: [], salva: [150001, 150010, 150006, 150008], o: { para: 1, max: 4, hora: 240, niveis: 80, horas: 12, segura: 0, avisos: 0, volta: 1, exp: 0, party: 1, nivel: 0, expnivel: 15, revive: 1, loot: 1, lootc: 0 }, lugar: {}, saldo: {}, ms: [], cp: [[1, 'MVP', '150010:0:0:0:0,150006:0:0:0:0,150008:0:1:0:0'], [2, 'Upar o Linker', '150010:0:0:150012:0,150012:0:1:0:0']], proxima: 1, lounge: { m: 'arpg_hub', p: [] }, recusa: {}, demora: 900, solto: {} };
window.LOG = [];
let evento = () => {};
export const liga = fn => { evento = fn; };
const m = cid => [cid, T[cid][0], T[cid][1], T[cid][2], 60, 150000, 189000, 9000, 14000, 'moc_fild20', cid === srv.me ? 1 : 0, 0, cid === srv.me || srv.segue?.[cid] ? 0 : 1, cid === srv.me ? '' : 'caçando', LOOK, 1, srv.segue?.[cid] || 0, 13900000, 112, 600, 1800, 10000, srv.lugar[cid]?.[0] || 0, srv.lugar[cid]?.[1] || 0, srv.saldo[cid] ?? 12600, srv.lugar[cid]?.[0] === 1 ? 2 : 0, cid + 7000000, '', 0, 0, srv.cidade ? 1 : 0];
const noLounge = x => (srv.la || []).includes(x) && !srv.g.includes(x) && x !== srv.me;   // moradores (#1598)
const chegar = () => { const x = srv.mora.find(y => !srv.la.includes(y) && !srv.g.includes(y) && y !== 150014); if (x) { srv.la.push(x); evento('mudou'); setTimeout(chegar, 300); } };
const visita = () => !srv.g.includes(srv.me);   // #1605
const estado = c => JSON.stringify({ me: srv.me, v: visita() ? m(srv.me) : 0, g: srv.g.map(m), c: c ? Object.keys(T).map(Number).filter(x => !srv.g.includes(x) && x !== srv.me).map(x => [x, T[x][0], T[x][1], T[x][2], noLounge(x) ? 1 : 0, 1, 50, LOOK, noLounge(x) ? 'arpg_hub' : 'prontera', noLounge(x) ? 1 : 0]) : [],
	mr: (srv.mora || []).map(x => [x, noLounge(x) ? 7000 + x % 100 : 0, x % 3, noLounge(x) ? T[x][0] : '', noLounge(x) ? T[x][1] : 0, noLounge(x) ? T[x][2] : 0, x === 150014 ? 'a conta de Shura já tem um personagem no jogo.' : '']),
	mm: (srv.mora || []).filter(noLounge).map(m),   // #1738
	f: srv.f.map(x => [x.cid, T[x.cid][0], T[x.cid][1], T[x.cid][2], x.motivo || '', x.desistiu ? 1 : 0, x.novo ? 1 : 0, srv.salva.includes(x.cid) ? srv.salva.indexOf(x.cid) : srv.salva.length]), o: srv.o, ms: srv.ms.map(x => (x.fim ? x : { ...x, eq: x.eq.map(([c, k], i) => [c, k, i ? (srv.xp = (srv.xp || 3412) + 1) % 10000 : 9998, i ? -1 : 0]) })), ...(c ? { cp: srv.cp } : {}) });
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
	const nota = t => { setTimeout(() => evento('mudou'), 20); return `ok|${t}`; }, outros = srv.g.filter(x => x !== srv.me), fim = x => { x.fim = 1; x.mo = 'encerrada por você'; for (const [c] of x.eq) srv.lugar[c] = [1, 0]; x.eq = []; };
	const resto = line.split(' ').slice(1);
	if (v === 'sozinho') { for (const c of outros) if ((srv.lugar[c]?.[0] || 0) !== 2) srv.lugar[c] = [1, 0]; return nota('Todos foram descansar.'); }
	if (v === 'chamar') { for (const c of a ? [+a] : outros) { const x = srv.ms.find(y => !y.fim && y.eq.some(e => e[0] === c)); if (x) { if (!a) continue; x.eq = x.eq.filter(e => e[0] !== c); if (!x.eq.length) fim(x); } srv.lugar[c] = [0, 0]; } return nota('Chamado.'); }
	if (v === 'descansar') { for (const c of ids) { const x = srv.ms.find(y => !y.fim && y.eq.some(e => e[0] === c)); if (x) { x.eq = x.eq.filter(e => e[0] !== c); if (!x.eq.length) fim(x); } srv.lugar[c] = [1, 0]; } return nota('Foi descansar.'); }
	const FORA = 'err|Você está com um personagem que não é do grupo. Volte para alguém do grupo, ou entre no grupo, para fazer isso.';
	if (visita() && ['chamar', 'sozinho', 'segurar', 'alvo', 'usar', 'carregar', 'adicionar', 'desfazer'].includes(v)) return FORA;
	if (v === 'trocar') { const era = srv.me; srv.me = +a; if (!srv.g.includes(+a)) for (const c of srv.g) if ((srv.lugar[c]?.[0] || 0) !== 2) srv.lugar[c] = [1, 0]; if (!srv.g.includes(era)) srv.la.push(era); window.TROCA = +a; setTimeout(() => window.H?.barra.trocou(+a), 10); return nota('Trocando...'); }
	if (v === 'entrar') { if (srv.recusa[srv.me]) return `err|${srv.recusa[srv.me]}`; srv.g.push(srv.me); srv.lugar[srv.me] = [0, 0]; return nota('Entrou no grupo.'); }
	if (v === 'mora') {
		const m = srv.mora || [];
		srv.mora = a === 'todos' ? Object.keys(T).map(Number) : a === 'ninguem' ? [] : +resto[1] ? [...m, +a] : m.filter(x => x !== +a);
		srv.la = (srv.la || []).filter(x => srv.mora.includes(x));
		setTimeout(chegar, 300);
		return nota(a === 'todos' ? `${srv.mora.length} personagens moram no lounge. Eles entram um por vez.` : 'Salvo.');
	}
	if (v === 'carregar') { if (srv.recusa[+a]) return `err|${srv.recusa[+a]}`; srv.la = srv.la.filter(x => x !== +a); srv.g.push(+a); srv.salva.push(+a); return nota('carregando...'); }
	if (v === 'fala') return 'ok|Descansei bem. Quando quiser, é só chamar.';
	if (v === 'geral') return 'ok|' + JSON.stringify(Object.fromEntries(srv.g.map((c, i) => [c, [i ? 1800 * i : 0, 6 - i * 2, 60 + i * 300, i * 1.7e9]])));
	if (v === 'cfg') { srv.o[{ missao_max: 'max', missao_hora: 'hora', missao_niveis: 'niveis', missao_horas: 'horas' }[a]] = +resto[1]; return nota('Salvo.'); }
	if (v === 'avisos') { srv.o.avisos = +a; return nota('Salvo.'); }
	if (v === 'lounge') {
		if (!a) return 'ok|' + JSON.stringify(srv.lounge);
		if (a === 'por') { const p = resto.slice(1).map(Number); if (!p[0]) { p[0] = srv.proxima++; srv.lounge.m = 'moc_fild20'; srv.lounge.p.push(p); } else srv.lounge.p = srv.lounge.p.map(x => (x[0] === p[0] ? p : x)); }
		if (a === 'tira') srv.lounge.p = srv.lounge.p.filter(x => x[0] !== +resto[1]);
		if (a === 'limpa') srv.lounge = { m: 'arpg_hub', p: [] };
		return 'ok|Lugar salvo.';
	}
	if (v === 'comp') {
		const id = +resto[1];
		if (a === 'usa') return nota('Composição em uso.');
		if (a === 'apaga') { srv.cp = srv.cp.filter(x => x[0] !== id); return 'ok|Composição excluída.'; }
		const nome = new TextDecoder().decode(new Uint8Array(resto[2].match(/../g).map(x => parseInt(x, 16)))), nova = id || ++srv.proxima + 10;
		srv.cp = id ? srv.cp.map(x => (x[0] === id ? [id, nome, resto[3]] : x)) : [...srv.cp, [nova, nome, resto[3]]];
		return `ok|${nova}`;
	}
	if (v === 'missao') {
		const x = srv.ms.find(y => y.id === +resto[1]);
		// #1809: window.H.S.srv.sair = 'ok|1|12000|moc_fild20' (pode ficar) | 'ok|2|motivo' | '' (não pergunta)
		if (a === 'sair') return srv.sair || 'ok|0';
		if (a === 'aqui') return servidor(cmd, `missao nova ${resto[1]} 0;moc_fild20;2;0;0;-1;0;0`);
		if (a === 'nova') {
			const eq = resto[1].split(',').map(y => y.split(':').map(Number)), id = srv.proxima++, t = +resto[2].split(';')[0];
			srv.ms.unshift({ id, eq, nm: eq.map(e => T[e[0]][0]).join(', '), q: resto[1], sp: resto[2], in: 0, fim: 0, mo: '', s: 4100, qd: 1, z: 1240000, b: 48e9, j: 21e9, ab: 812, ni: 134, nc: t ? 3 : 0, mob: t ? 20381 : 0, mp: t ? 'sp_rudus3' : '' });
			for (const e of eq) srv.lugar[e[0]] = [2, id];
			setTimeout(() => evento('mudou'), 20);
			return `ok|${id}`;
		}
		if (a === 'ver') return 'ok|' + JSON.stringify({ ...x, it: srv.itens ? srv.itens(x) : [[985, 12 + (srv.visto = (srv.visto || 0) + 1)], [932, 4518], [1097, 12345], [4133, 1]], ca: x.nc ? [[20381, 2, 600], [3074, 2, 1800], [1645, 1, 3000]] : [], lg: [[0, 'Saíram para a missão'], [900, 'Feiticeira caiu e voltou'], [3600, '1 hora de caça']] });
		if (a === 'para') {   // #1819: as mesmas recusas do servidor
			const p = resto[2].split(';').map(Number);
			if (p[0] && x.s >= p[0]) return 'err|A missão já dura 1 h 08 min: ponha um tempo maior, contado desde o começo.';
			if (p[1] >= 0 && x.qd > p[1]) return 'err|A equipe já teve 1 queda: ponha 1 ou mais.';
			x.sp = [...x.sp.split(';').slice(0, 4), ...p, ...x.sp.split(';').slice(8)].join(';');
			return nota('Mudou quando a missão para.');
		}
		if (a === 'encerrar') { fim(x); return nota('Missão encerrada.'); }
		if (a === 'apagar') { srv.ms = srv.ms.filter(y => y !== x); return nota('Relatório apagado.'); }
	}
	if (v === 'loot') srv.o.loot = +a;
	if (v === 'lootchefe') srv.o.lootc = +a;
	if (v === 'nivel') srv.o.nivel = +a;
	if (v === 'expnivel') srv.o.expnivel = +a;
	return 'ok|Feito.';
}
export const fichaDoJob = () => null;
export const makeChar = look => ({ look });
export const loadChar = async () => true;
export const drawChar = (canvas, e) => { const x = canvas.getContext('2d'); x.clearRect(0, 0, 200, 200); x.fillStyle = `hsl(${(e.look.job * 47) % 360} 45% 55%)`; x.fillRect(canvas.width / 2 - 18, 25, 36, 85); };
