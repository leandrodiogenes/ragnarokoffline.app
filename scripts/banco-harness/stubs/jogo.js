/** O jogo de mentira da página do Banco: os itens e as respostas são do servidor de teste; gravar só muda a memória daqui. */
const D = window.DADOS, I = new Map(D.itens.map(r => [r[0], r]));
const TIPO = { 0: 'Healing', 2: 'Usable', 3: 'Etc', 4: 'Armor', 5: 'Weapon', 6: 'Card', 7: 'Petegg', 8: 'Petarmor', 10: 'Ammo', 11: 'DelayConsume', 12: 'Shadowgear', 18: 'Cash' };
const LOC = [[256, 'Head_Top'], [512, 'Head_Mid'], [1, 'Head_Low'], [16, 'Armor'], [2, 'Right_Hand'], [32, 'Left_Hand'], [4, 'Garment'], [64, 'Shoes'], [8, 'Right_Accessory'], [128, 'Left_Accessory'], [1024, 'Costume_Head_Top'], [2048, 'Costume_Head_Mid'], [4096, 'Costume_Head_Low'], [8192, 'Costume_Garment']];
export const ItemMeta = { ids: () => [...I.keys()], get: id => { const r = I.get(+(id?.ITID ?? id)); return r && { type: TIPO[r[2]] || 'Etc', loc: LOC.filter(([b]) => r[3] & b).map(x => x[1]), elvMin: r[4] }; }, isEquip: id => [4, 5, 12].includes(I.get(+id)?.[2]), hatEffect: id => D.fx[id] || 0 };
export const DB = { getItemInfo: id => ({ identifiedDisplayName: I.get(+id)?.[1] }) };
export const Session = { AID: 1 };
const icon = id => { const n = D.ic[id] ?? -1; return n < 0 ? '' : `background:url(dist/icones.webp) -${n % 100 * 24}px -${Math.floor(n / 100) * 24}px`; };
export const ItemSlot = { fill(el, it) { const i = document.createElement('span'); i.style.cssText = `display:block;width:24px;height:24px;image-rendering:pixelated;${icon(it.ITID ?? it)}`; el.prepend(i); el.title = I.get(+it)?.[1] || ''; el.addEventListener('contextmenu', e => { e.preventDefault(); e.stopImmediatePropagation(); globalThis.__popupMenu.open(e.clientX, e.clientY, [{ title: el.title }, ...ItemMenu.extras({ ITID: +(it.ITID ?? it) }, 'slot')]); }); }, showInfo() {} };
export const ItemVisual = { thumb: async () => false };
const REG = [];   // o registro do ItemMenu, em miniatura
const doReg = (c, x, w, l) => REG.filter(r => r[c] && (!l || r.lugar === l)).sort((a, b) => a.ordem - b.ordem).flatMap(r => r[c](x, w) || []);
export const ItemMenu = { registrar: (fn, { lugar = 'fim', ordem = 50, varios } = {}) => REG.push({ fn, lugar, ordem, varios }), extras: (i, w, l) => doReg('fn', i, w, l),
	openMany(e, q, w) { if (e.shiftKey || e.altKey) return false; e.preventDefault(); e.stopImmediatePropagation(); globalThis.__popupMenu.open(e.clientX, e.clientY, [{ title: `${q.items.length} marcados` }, ...doReg('varios', { ...q, n: q.items.length, ids: q.items.map(i => i.ITID) }, w)]); return true; } };
window.ItemMenuT = ItemMenu;
export const ItemTooltip = {}, itemName = id => I.get(+id)?.[1] || '';
export const MarketPrices = { price: () => 0, onChange() {} };
export const MobTooltip = { delegate() {} }, mapLabel = m => m;
export const PLACES = [{ id: 0, name: 'Cabeça, topo', loc: 'Head_Top' }, { id: 1, name: 'Cabeça, meio', loc: 'Head_Mid' }, { id: 2, name: 'Cabeça, baixo', loc: 'Head_Low' }, { id: 3, name: 'Capa', loc: 'Garment' }, { id: 4, name: 'Efeito' }, { id: 5, name: 'Pegada' }];
/** Visuais de mentira: os costumes de cabeça e capa, dois itens por desenho. */
const VIS = new Map(), DE = new Map();
for (const r of D.itens) { const p = [1024, 2048, 4096, 8192].findIndex(b => r[3] & b); if (p < 0) continue; const v = Math.floor(r[0] / 2), key = `${p}.${v}`; if (!VIS.has(key)) VIS.set(key, { key, p, v, ids: [] }); VIS.get(key).ids.push(r[0]); DE.set(r[0], VIS.get(key)); }
export const Armario = { data: { have: new Set() }, load: async () => {}, catalog: async () => VIS, look: id => DE.get(+id) || null, onChange() {} };
export const ItemEditLive = { onChange() {}, stateOf: () => null, isGM: () => true };
export const NotifyCenter = { aviso: x => (window.AVISOS ||= []).push(x) };
export const Hotkeys = { register: () => ({ key: () => null, set() {} }) };
export const mountHotkeyControl = ({ record }) => { record.textContent = 'sem tecla'; return {}; };

const undelta = t => { let n = 0; return String(t || '').split('.').filter(Boolean).map(x => (n += parseInt(x, 36))); }, delta = l => { let n = 0; return [...l].sort((a, b) => a - b).map(x => { const d = (x - n).toString(36); n = x; return d; }).join('.'); };
const tudo = JSON.parse(D.resp['bancoui tudo 0'].slice(3)), lo = tudo.lo.map(t => new Set(undelta(t)));
const baus = { c: {}, d: Array.from({ length: 17 }, (_, i) => [90001 + i, 127, 2, 14, 127]), it: Object.fromEntries(Array.from({ length: 17 }, (_, i) => [90001 + i, { eq: [[1201], [1202], [1203]], ca: [[], [4001]], vis: [5001, 5002], raro: 0 }])) };
/** Onde cada item está, só na memória daqui: Ferreiro (linha do catálogo), Tecelão e caixas (peso, ligado, quantidade). */
const FER = new Map(), TEC = new Map(), CX = new Map(), cx = b => { if (!CX.has(b)) CX.set(b, new Map()); return CX.get(b); };
const SV = window.SV = { FER, TEC, CX, baus, slow: 80, fail: '' };
export async function servidor(cmd, line) {
	window.LOG.push(`${cmd} ${line.slice(0, 200)}`);
	await new Promise(r => setTimeout(r, SV.slow));
	if (SV.fail && line.startsWith(SV.fail)) throw Error('Sem resposta do servidor.');
	const [verb, ...a] = line.split(' '), ok = x => `ok|${JSON.stringify(x)}`, ids = s => s.split(',').map(Number), mudou = () => { tudo.v++; };
	if (cmd === 'bancoui') {
		if (verb === 'tudo') return ok({ ...tudo, lo: lo.map(delta) });
		if (verb === 'melhor') return D.resp['bancoui melhor'];
		if (verb === 'item') return I.get(+a[0])[5];
		if (verb === 'dentro') return I.get(+a[0])[6];
		return ok({ n: 1 });
	}
	if (cmd === 'caixasui') {
		if (verb === 'fora') { const l = ids(a[0]); for (const i of l) { lo[0].delete(i); lo[1].delete(i); lo[2].add(i); } mudou(); return ok({ n: l.length, c: l.length, nao: [] }); }
		if (verb === 'volta') { const l = ids(a[0]); for (const i of l) { lo[2].delete(i); lo[1].add(i); } mudou(); return ok({ n: l.length }); }
		if (verb === 'add') { let n = 0; for (const i of ids(a[1])) if (!cx(a[0]).has(i)) { cx(a[0]).set(i, [1000, 1, 1, 1]); n++; } mudou(); return ok({ n }); }
		if (verb === 'del') { let n = 0; for (const i of ids(a[1])) n += cx(a[0]).delete(i); mudou(); return ok({ n }); }
		if (verb === 'w' || verb === 'on') { for (const i of ids(a[2])) cx(a[0]).get(i)[verb === 'w' ? 0 : 1] = +a[1]; return ok({ n: 1 }); }
		if (verb === 'de') return ok({ b: [...CX].filter(([, m]) => m.has(+a[0])).map(([b, m]) => [b, ...m.get(+a[0]), 0]), j: [] });
		if (verb === 'vem') { const r = JSON.parse(D.resp['caixasui vem'].slice(3)); for (const [b, m] of CX) r.n[b] = delta(new Set([...undelta(r.n[b]), ...m.keys()])); return ok(r); }
		if (verb === 'aadd') { mudou(); return ok({ n: ids(a[2]).length, v: 1 }); }
		return D.resp[`caixasui ${line}`] || 'err|?';
	}
	if (cmd === 'dungui') { if (verb === 'pcfg') return ok(baus); const m = /it_(\d+)=(.*)/.exec(line), g = k => (m[2].split(';').find(x => x.startsWith(`${k}=`)) || '=').split('=')[1].split(',').filter(Boolean).map(Number); baus.it[m[1]] = { eq: [g('eq0'), g('eq1'), g('eq2')], ca: [g('ca0'), g('ca1')], vis: g('vis'), raro: 0 }; return ok(1); }
	const M = cmd === 'ferui' ? FER : TEC;
	if (verb === 'catalogo') return ok({ i: [...M].map(([i, r]) => [i, ...r]) });
	let n = 0;
	for (const i of ids(a[a.length - 1])) {
		if (verb === 'tira') n += M.delete(i);
		else if (verb === 'incluir' && !M.has(i)) { M.set(i, cmd === 'ferui' ? [+a[0], 1, +a[1], +a[2], a[3] === '-' ? '' : a[3], 0, 0, 0, 0] : [+a[0], 1]); n++; }
		else if (verb === 'muda' && M.has(i)) { M.get(i)[cmd === 'ferui' ? { faixa: 0, on: 1, so: 2, dung: 3, dungq: 5, nivel: 6, ling: 7, merc: 8 }[a[0]] : { raro: 0, on: 1 }[a[0]]] = +a[1]; n++; }
	}
	mudou();
	return ok(n);
}
