/** O jogo de mentira para o Armário: itens, desenho dos personagens (bonecos com as peças escritas) e o servidor, com as regras do armario.cpp. */
const LOC = ['Head_Top', 'Head_Mid', 'Head_Low', 'Garment'], NOMES = ['Chapéu', 'Óculos', 'Máscara', 'Asa'];
// item = 1000 * (lugar + 1) + n; View = n
const ITENS = LOC.flatMap((_, p) => Array.from({ length: 24 }, (_, i) => 1000 * (p + 1) + i + 1));
const hue = (p, v) => `hsl(${(p * 90 + v * 47) % 360} 65% 60%)`;
export const itemName = id => `${NOMES[Math.floor(id / 1000) - 1]} ${id % 1000}`;
export const Session = { AID: 1, GID: 1, Entity: { _effectState: 0 } };
export const MonsterTable = { 4252: 'Dragon Knight', 4255: 'Arch Mage', 4256: 'Cardinal', 5: 'Merchant' };
export const Camadas = { remember() {}, redraw() {} };
const keys = new Map();
export const Hotkeys = { register: o => ({ id: o.id, key: () => keys.get(o.id) || null, set: k => keys.set(o.id, k) }), unregister: () => {} };
export const mountHotkeyControl = ({ record }) => { record.textContent = 'sem tecla'; return { cancel() {} }; };
export const ItemMeta = { get: id => (ITENS.includes(+id) ? { type: 'Armor', loc: [LOC[Math.floor(id / 1000) - 1]] } : null), view: id => id % 1000, ids: () => ITENS };
export const cssSlot = '.islot{display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px}';
export const ItemSlot = { fill(el, it) { el.innerHTML = `<i style="width:20px;height:20px;border-radius:5px;background:${hue(Math.floor(it.ITID / 1000) - 1, it.ITID % 1000)}"></i>`; } };
const peca = (x, p, v, w, h) => { x.fillStyle = hue(p, v); const y = [h * .16, h * .3, h * .4, h * .5][p]; x.fillRect(p === 3 ? w * .22 : w * .36, y, p === 3 ? w * .56 : w * .28, h * .09); x.fillStyle = '#fff'; x.font = `${Math.max(9, h / 14)}px sans-serif`; x.textAlign = 'center'; x.fillText(`${'TMBC'[p]}${v}`, w / 2, y + h * .08); };
export const ItemVisual = { spriteIndex: async () => {}, spriteState: () => 'yes', thumbPlay: () => () => {}, thumb(id, c) { const x = c.getContext('2d'); x.clearRect(0, 0, c.width, c.height); peca(x, Math.floor(id / 1000) - 1, id % 1000, c.width, c.height); } };
export const ItemBadges = {}, ItemMenu = { registrar() {} }, ItemTooltip = {};
export const Notify = { aviso: a => window.LOG.push(`aviso ${a.title}: ${a.text}`) };
export const DOT_CSS = '';
export const Banco = { ready: () => true, load: async () => {}, onChange() {}, state: () => 0, line: () => ['Monstros'], dot: () => '', open() {} };
// CharSprite
export const makeChar = look => ({ look }), loadChar = async () => true;
export function drawChar(c, e) {
	const x = c.getContext('2d'), w = c.width, h = c.height, l = e.look;
	x.clearRect(0, 0, w, h);
	x.fillStyle = `hsl(${l.job % 360} 30% 45%)`; x.fillRect(w * .4, h * .28, w * .2, h * .6);
	[l.accessory2, l.accessory3, l.accessory, l.robe].forEach((v, p) => { if (v > 0) peca(x, p, v, w, h); });
}

// ------------------------------------------------------------------ servidor
const enc = s => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const tem = LOC.flatMap((_, p) => Array.from({ length: 14 }, (_, i) => [p, i + 1, 1000 * (p + 1) + i + 1]));
const P = (cid, nome, job, on, eq, look, conj, soz = 0, cid1 = 0, caca = 0, pilha = '') => ({ cid, nome, job, on, eq, look, conj, soz, cid1, caca, pilha });
export const SV = window.SV = { next: 4, tem,
	conj: [[1, 'ARPG', [3, 4, 5, 6], '2,1.9,1,0,h,b,3', []], [2, 'teste', [0, 0, 0, 7], '', []], [3, 'Praia <b>', [8, -1, 0, 2], '', [2]]],
	g: [P(1, 'Dearlord', 4252, 2, [1, 0, 0, 1], [3, 4, 5, 6], 1, 1, 1, 1, '2,1.9,1,0,h,b,3'), P(2, 'Feiticeira', 4255, 1, [2, 2, 0, 0], [0, 0, 0, 7], 2, 1, 2, 0), P(3, 'TiffaCura', 4256, 1, [20, 3, 0, 5], [9, -1, 0, 0], 0), P(4, 'Vendedora', 5, 0, [0, 0, 0, 0], [0, 0, 0, 0], 0)] };
const ok = x => `ok|${JSON.stringify(x)}`, reg = (p, v) => tem.some(t => t[0] === p && t[1] === v);
export async function servidor(cmd, line) {
	window.LOG.push(line);
	await new Promise(r => setTimeout(r, 40));
	const [verb, ...a] = line.split(' '), quem = () => (a[0] || '').split(',').map(Number), gente = SV.g.filter(g => quem().includes(g.cid));
	const pode = (k, cid) => k && (!k[4].length || k[4].includes(cid)), DE_OUTRO = 'err|Esse conjunto não é deste personagem. Marque ele no ✎ do conjunto.';
	const le = l => (l.length === 4 && l.every((v, p) => Number.isInteger(v) && v >= -1 && (v <= 0 || reg(p, v))) ? l : null);
	switch (verb) {
		case 'get': return ok({ on: 1, preco: 0, camadas: 6, sozinho: 0, gm: 1, me: 1, v: tem, c: SV.conj.map(c => [c[0], enc(c[1]), ...c[2], c[3], c[4].join()]), d: [], novos: [], quando: tem.map((_, i) => i) });
		case 'tenho': return ok({ i: ITENS.slice(0, 9).map(i => [i, 1, 0]) });
		case 'pilhas': return ok({ p: [] });
		case 'grupo': return ok({ g: SV.g.map(g => [g.cid, g.nome, g.job, 200, g.on, 1, 1, 0, 0, 0, g.eq, g.look, g.conj, g.soz, g.cid1, g.caca, g.on ? 1 : 0, g.pilha, 0, 0, 0]) });
		case 'vestir': {
			if (!gente.length) return 'err|Esse personagem não é da sua conta.';
			if (a[1] === 'conj') {
				const k = +a[2] === 4e9 ? [4e9, '', [0, 0, 0, 0], '', []] : SV.conj.find(c => c[0] === +a[2]);
				if (!k) return 'err|Esse conjunto não existe mais.';
				if (gente.some(g => !pode(k, g.cid))) return DE_OUTRO;
				for (const g of gente) Object.assign(g, { look: k[2], pilha: k[3], conj: k[0] });
				return ok({ n: 1 });
			}
			const l = le(a.slice(1, 5).map(Number));
			if (!l) return 'err|Só dá para usar visual que está no Armário, até o limite de camadas.';
			for (const g of gente) Object.assign(g, { look: l, pilha: a[5] && a[5] !== '-' ? a[5] : '', conj: 0 });
			return ok({ n: 1 });
		}
		case 'auto': for (const g of gente) Object.assign(g, { soz: +a[1], cid1: +a[2], caca: +a[3] }); return ok({ n: 1 });
		case 'salvar': {
			const l = le(a.slice(2, 6).map(Number)), nome = new TextDecoder().decode(Uint8Array.from(atob(a[1].replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))), pilha = a[6] && a[6] !== '-' ? a[6] : '';
			if (!l) return 'err|Só dá para salvar visual que está no Armário, até o limite de camadas.';
			let k = SV.conj.find(c => c[0] === +a[0]);
			const donos = a[7] === undefined ? k?.[4] || [] : a[7] === '0' ? [] : a[7].split(',').map(Number);
			if (+a[0] === 0) SV.conj.push(k = [SV.next++]); else if (!k) return 'err|Esse conjunto não existe mais.';
			k.splice(1, 4, nome, l, pilha, donos);
			for (const g of SV.g) {
				if (donos.length && !donos.includes(g.cid)) for (const f of ['conj', 'cid1', 'caca']) if (g[f] === k[0]) g[f] = 0;
				if (g.conj === k[0]) Object.assign(g, { look: l, pilha });
			}
			return ok({ id: k[0] });
		}
		case 'excluir': SV.conj = SV.conj.filter(c => c[0] !== +a[0]); for (const g of SV.g) for (const f of ['conj', 'cid1', 'caca']) if (g[f] === +a[0]) g[f] = 0; return ok({ n: 1 });
		default: return ok({ n: 1 });
	}
}
