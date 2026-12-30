/**
 * UI/Components/FerreiroWindow/Ferreiro.js — os dados e as contas do Ferreiro (épico 88), sem tela. A janela (FerreiroWindow.js) e o admin (FerreiroAdmin.js) leem daqui.
 * O servidor confere e gasta tudo; aqui se refaz a mesma conta para mostrar. Protocolo: ferreiro.hpp. Dados estimados e medidos: FerreiroDados.js (gerado).
 *
 *   F.load() catálogo e estado   F.refresh() só o estado   F.onChange(fn)   F.ask(linha)
 *   F.pecas Map id -> { id, f, on, so, dung, g, q: quantos do material de dungeon, 0 = o da receita, nivel: 0 = o da faixa, ling: lingote de família, merc: vai ao Mercado }
 *   F.sets [{ id, nome, f, nv, texto, on, vars: [{ rotulo, cls, ids }], armas: [ids] }]   F.monta(set, versao, classe, arma) as peças com a arma da classe e os bônus
 *   F.nivelPeca(id), F.nivelSet(set) nível de Ferreiro que abre   F.tec(chave) valor da técnica no nível de agora, 0 = não aprendeu   F.xpAte(nivel) EXP que falta
 *   F.receita(id, faixa?, dung?) -> [[material, qtd]], com DUST e ZENY no lugar do id   F.falta(lista)   F.tem(id) cópias
 */
import DB from 'DB/DBManager.js';
import Banco from 'UI/Components/BancoWindow/Banco.js';
import { stockOf } from 'UI/Components/CraftKit/CraftKit.js';
import { DUST, ZENY } from 'UI/Components/CraftKit/OficioTela.js';
import ItemMeta from 'UI/Components/ItemMeta/ItemMeta.js';
import { mapLabel } from 'UI/Components/Tooltips/MobTooltip.js';
import { CLASSES, COMBOS, FORCA } from './FerreiroDados.js';
import { COMBOS2, DE_BAU, FORCA2 } from './FerreiroSets.js';

export { CLASSES };
export { DUST, ZENY };
/** 0 era o visual, que foi para o Tecelão (DEC-75). */
export const MEDIO = 1, FORTE = 2, APELAO = 3, PROVA = 4, RELIQUIA = 5;   // PROVA: peças de uma classe, com a Marca das Provações (#1533); RELIQUIA: uma por dungeon, com o material dela (#1658)
export const FAIXA = ['', 'Médio', 'Forte', 'Apelão', 'Provações', 'Relíquias'], FAIXA_CLS = ['', 'medio', 'forte', 'apelao', 'prova', 'reliquia'];
export const LUGAR = ['Cabeça, topo', 'Cabeça, meio', 'Cabeça, baixo', 'Armadura', 'Arma', 'Escudo', 'Capa', 'Botas', 'Acessório D', 'Acessório E', 'Acessório'];
const LOC = { Head_Top: 0, Head_Mid: 1, Head_Low: 2, Armor: 3, Right_Hand: 4, Both_Hand: 4, Left_Hand: 5, Garment: 6, Shoes: 7, Right_Accessory: 8, Left_Accessory: 9, Both_Accessory: 10 };
/** Classe de cada nome de CLASSES (ids do JobConst). */
export const JOBS = [4252, 4258, 4255, 4261, 4256, 4262, 4253, 4259, 4254, 4260, 4257, 4263, 4306, 4304, 4303, 4302, 4308, 4307];
const MAGICAS = new Set([2, 3, 4, 14, 16, 17]), DISTANCIA = new Set([9, 10, 11, 12]);
/** A ordem de "rec" no protocolo (REC_ITEM do servidor): [nome, item ou null, passo do − e + no admin]. */
export const REC = [['Lingote comum', null, 1], ['Lingote fino', null, 1], ['Lingote raro', null, 1], ['Forge Flux', 59862, 1], ['Etching Acid', 59863, 1], ['Tempering Resin', 59864, 1], ['Quenching Oil', 59861, 1], ['Titan Core', 59860, 1],
	['Material de dungeon', null, 1], ['Raro do Pesadelo', null, 1], ['Relicário fechado', 59922, 1], ['Baú T3', 55002, 10], ['Baú T4', 55003, 10], ['Baú T5', 55004, 10], ['Iron Turtle Stew', 59810, 1], ['Spiced Harpy Wings', 59812, 1], ['Essence Dust', null, 100], ['Zeny', null, 500000]];
/** Mapas de cada minério, como no map_drops.json. */
const MAPAS = { 59844: ['gl_cas01_'], 59845: ['ein_dun03'], 59846: ['oz_dun01', 'oz_dun02'], 59847: ['ba_2whs01', 'ba_2whs02', 'verus01', 'verus02'], 59848: ['nif_dun01'], 59849: ['ant_d02_i', 'tur_d03_i', 'tur_d04_i'], 59850: ['sp_rudus4'], 59851: ['nif_dun02'],
	59983: ['dic_dun01', 'dic_dun02'], 59984: ['un_bunker', 'verus03'], 59985: ['moro_vol', 'thor_v02'], 59986: ['iz_d04_i', 'ice_d03_i'], 59987: ['prt_mz03_i'], 59988: ['ra_fild10', 'ra_fild11'], 59989: ['ba_lost'], 59990: ['ba_pw03'] };
/** Starfall Ore: só no baú das dez dungeons novas. */
const ESTRELA = 59991;

let transport = null, loading = null, stock = null, tenho = {}, last = 0;
export let cat = null, st = null, lingotes = new Map(), pecas = new Map(), sets = [], error = '';
const listeners = new Set();
export const onChange = fn => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = what => { for (const fn of listeners) { try { fn(what); } catch (e) { console.error('[Ferreiro]', e); } } };
export function setTransport(fn) { transport = fn; }
export async function ask(line, timeout = 20000) {
	if (!transport) throw Error('Servidor indisponível.');
	const text = String(await transport('ferui', line, timeout)), cut = text.indexOf('|');
	if (text.slice(0, cut) !== 'ok') throw Error(text.slice(cut + 1) || 'Resposta inválida do servidor.');
	return JSON.parse(text.slice(cut + 1) || '1');
}
/** Pedido que gasta alguma coisa: com senha, para a segunda tentativa não gastar de novo. */
export async function gastar(line) {
	const key = `${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
	try { return await ask(`${line} ${key}`); } catch (e) {
		if (!/timeout|tempo|timed/i.test(e.message)) throw e;
		return ask(`${line} ${key}`);
	}
}

// ---------------------------------------------------------------- leitura
const dec = s => { try { return decodeURIComponent(s); } catch { return s; } };
export const parseVars = text => String(text || '').split('|').filter(Boolean).map(v => { const [rotulo, cls, ids] = v.split(':'); return { rotulo: dec(rotulo), cls: cls === '-' ? -1 : +cls, ids: ids.split('.').map(Number).filter(Boolean) }; });
function readCat(r) {
	cat = r;
	lingotes = new Map(r.l.map(([id, tipo, abates, mats, fam = 0]) => [id, { id, tipo, abates, mats, fam: !!fam }]));
	pecas = new Map(r.i.map(([id, f, on, so, dung, g, q = 0, nivel = 0, ling = 0, merc = 0]) => [id, { id, f, on: !!on, so: !!so, dung, g: dec(g), q, nivel, ling, merc: !!merc }]));
	sets = r.s.map(([id, nome, f, nv, texto, vars, on, armas = '']) => ({ id, nome: dec(nome), f, nv, texto: dec(texto), on: !!on, vars: parseVars(vars), armas: armas.split('.').map(Number).filter(Boolean) })).filter(s => s.vars.length);
}
/** Kafra ligada ou não: preferência da janela. */
export const prefs = { kafra: true };
const src = () => (prefs.kafra ? 1 : 0);
export function load(all = true) {
	return loading ||= (async () => {
		const now = await ask(`estado ${src()}`);
		if (!cat || cat.v !== now.cat) readCat(await ask('catalogo'));
		if (all) tenho = await ask('tenho');
		st = now;
		stock = stockOf(now, prefs.kafra);
		last = now.agora - Date.now() / 1000;
		error = '';
		emit('estado');
		return now;
	})().catch(e => { error = e.message; emit('erro'); throw e; }).finally(() => { loading = null; });
}
/** Alguém mexeu na lista: relê se a janela já usava. */
let later = 0;
export function catalogChanged() { if (!cat) return; clearTimeout(later); later = setTimeout(() => load().catch(() => {}), 500); }
export function forget() { st = null; stock = null; tenho = {}; }

// ---------------------------------------------------------------- itens
/** Material que as dungeons ainda não dão: o servidor não tem o item (o prêmio delas é a #1418). */
export const semItem = id => typeof id === 'number' && !ItemMeta.known(id) && Banco.name(id) === `Item #${id}`;
export const nome = id => (id === DUST ? 'Essence Dust' : id === ZENY ? 'Zeny' : semItem(id) ? (id === cat?.pes ? 'Raro do Pesadelo' : 'Material de dungeon') : Banco.name(id));
const infos = new Map();
/** { lugar, nv, arma, vis } do item; lugar é a posição em LUGAR. */
export function info(id) {
	let i = infos.get(id);
	if (!i) {
		const m = ItemMeta.get(id), at = (m?.loc || []).map(n => n.replace(/^Costume_/, '')), known = at.map(n => LOC[n]).filter(n => n !== undefined), acc = at.includes('Right_Accessory') && at.includes('Left_Accessory');
		infos.set(id, i = { lugar: acc ? 10 : m?.type === 'Weapon' ? 4 : known.length ? Math.min(...known) : 10, nv: ItemMeta.requiredBase(id) || 0, arma: m?.type === 'Weapon', vis: known.some(n => n < 3 || n === 6) });
	}
	return i;
}
window.addEventListener('ro-itemedit', () => infos.clear());
export function descricao(id) {
	const d = DB.getItemInfo(id)?.identifiedDescriptionName;
	return (Array.isArray(d) ? d : String(d || '').split('\n')).map(l => String(l).replace(/\^[0-9a-fA-F]{6}/g, '').trim()).filter(l => l && !/^[_-]+$/.test(l));
}
export const forca = id => FORCA2[id] || FORCA[id] || [0, 0, 0];
/** Prêmio de baú de dungeon que o set mostra e o Ferreiro não faz: onde sai. */
export const deBau = id => (DE_BAU[id] && !pecas.has(id) ? DUNGEON[DE_BAU[id]] || 'Baú de dungeon' : '');
export const cabe = (id, c) => c < 0 || ItemMeta.jobCanEquip(id, JOBS[c]);
export const minhaClasse = () => ItemMeta.jobIndexOf(JOBS);
export const magica = c => MAGICAS.has(c);
/** De onde vem hoje, em poucas palavras. */
export function origem(id) { const p = pecas.get(id); if (p?.on && p.so) return 'Só no Ferreiro'; const l = Banco.line(id); return l.filter(Boolean).join(', '); }

// ---------------------------------------------------------------- contas (as mesmas do servidor)
export const nivelDe = f => cat?.nv[f] ?? 1;
/** Nível de Ferreiro que a peça pede: o dela ou o da faixa. */
export const nivelPeca = id => { const p = pecas.get(id); return p ? p.nivel || nivelDe(p.f) : 1; };
/** Nível que abre o set inteiro: o da peça mais alta dele. */
export const nivelSet = s => Math.max(1, ...s.vars.flatMap(v => v.ids).filter(id => pecas.has(id)).map(nivelPeca));
const TOTAL = [0, 0]; for (let i = 1; i < 100; i++) TOTAL.push(TOTAL[i] + Math.round((5 + .6 * i) * 10 * 1.05 ** (i - 1)));   // oficio_need, em craft.cpp
/** EXP que falta para um nível. */
export const xpAte = lv => Math.max(0, (TOTAL[lv] || 0) - (st?.exp || 0));
export const xpDe = lv => TOTAL[lv] || 0;
/** As técnicas do catálogo: [nível, chave, valor]. */
export const tec = k => { const t = cat?.tec?.find(x => x[1] === k); return t && st && st.lv >= t[0] ? t[2] : 0; };
export function receita(id, f = pecas.get(id)?.f, dung = pecas.get(id)?.dung) {
	const r = cat?.rec[f], out = new Map(), own = lingotes.get(pecas.get(id)?.ling), menos = pecas.has(id) ? tec('desconto') : 0;
	if (!r) return [];
	const add = (m, n) => { if (n > 0) out.set(m, (out.get(m) || 0) + n); };
	for (let t = 0; t < 3; t++) { if (own?.tipo === t) { add(own.id, r[t]); continue; } const list = [...lingotes.values()].filter(l => l.tipo === t && !l.fam); for (let k = 0; k < r[t]; k++) add(list[(id + k) % list.length].id, 1); }
	REC.forEach(([, item], k) => { if (k > 2) add(k === 8 ? dung || cat.dung : k === 9 ? cat.pes : k === 16 ? DUST : k === 17 ? ZENY : item, k === 8 && r[k] && f === pecas.get(id)?.f ? pecas.get(id).q || r[k] : k > 15 ? Math.floor(r[k] * (100 - menos) / 100) : r[k]); });
	return [...out];
}
export const have = m => (m === DUST ? st?.dust : m === ZENY ? st?.zeny : stock?.have(m)) || 0;
export const falta = list => list.filter(([m, n]) => have(m) < n);
export const tem = id => tenho[id] || 0;
export const aberta = id => { const p = pecas.get(id); return !!p?.on && !!st && st.lv >= nivelPeca(id); };
export const pode = id => aberta(id) && !falta(receita(id)).length;
/** 2 já tem, 1 dá para fazer agora, 0 falta alguma coisa. */
export const marca = id => (tem(id) ? 2 : pode(id) ? 1 : 0);
export const abates = list => list.reduce((n, [m, q]) => n + (lingotes.get(m)?.abates || 0) * q, 0);
export function soma(lists) { const t = new Map(); for (const l of lists) for (const [m, n] of l) t.set(m, (t.get(m) || 0) + n); return [...t]; }
/** Bônus de conjunto que um grupo de peças fecha: [[ids, linhas]], do menor para o maior. */
const combos = Object.entries({ ...COMBOS, ...COMBOS2 }).map(([k, l]) => [k.split('.').map(Number), l]);
const porItem = new Map(); for (const c of combos) for (const id of c[0]) { if (!porItem.has(id)) porItem.set(id, []); porItem.get(id).push(c); }
export const bonus = ids => { const has = new Set(ids); return combos.filter(([k]) => k.every(x => has.has(x))).sort((a, b) => a[0].length - b[0].length); };
/** A versão do set para uma classe: a dela, ou a mágica, física ou à distância. */
export function versao(s, c) {
	const mine = s.vars.filter(v => v.cls === c), geral = s.vars.filter(v => v.cls < 0), acha = r => geral.find(v => r.test(v.rotulo));
	if (mine.length) return mine[0];
	return (magica(c) ? acha(MAG_R) : DISTANCIA.has(c) ? acha(TIRO_R) : null) || acha(FIS_R) || geral[0] || s.vars[0];
}
const MAG_R = /m[áa]gico|morte|magic|\bINT\b/i, TIRO_R = /distância|\bDEX\b/, FIS_R = /físico|corpo a corpo|chama|\bSTR\b/i;
/**
 * As peças de uma versão com a arma da classe (#1702): { ids, arma, armas }. A versão pode já trazer uma arma; as outras do set entram para trocar. A primeira é a que
 * dá bônus com as peças e, entre iguais, a mais forte do jeito da versão.
 */
export function monta(s, v, c, quero = 0) {
	const doSet = v.ids.filter(id => info(id).arma), mag = v.cls < 0 && MAG_R.test(v.rotulo) ? 1 : v.cls < 0 && (FIS_R.test(v.rotulo) || TIRO_R.test(v.rotulo)) ? 0 : v.cls < 0 ? +magica(c) : v.ids.reduce((n, id) => n + forca(id)[1] - forca(id)[0], 0) > 0 ? 1 : 0;
	const resto = v.ids.filter(id => !doSet.includes(id)), tem1 = new Set(resto), par = id => +(porItem.get(id) || []).some(([k]) => k.length > 1 && k.every(x => x === id || tem1.has(x)));
	const list = [...new Set([...doSet, ...s.armas])].filter(id => cabe(id, v.cls >= 0 ? v.cls : c)).map(id => [id, par(id), +doSet.includes(id), forca(id)[mag]]).sort((a, b) => b[1] - a[1] || b[2] - a[2] || b[3] - a[3]).map(x => x[0]);
	const arma = list.includes(quero) ? quero : list[0] || 0;
	return { ids: arma ? [...resto, arma] : resto, arma, armas: list };
}
export const serve = (s, c) => c < 0 || s.vars.some(v => v.cls < 0 || v.cls === c);

/** Materiais das dungeons próprias (docs/dungeons/premios.py). */
const DUNGEON = { 59870: 'Dungeons, no Pesadelo', 59871: 'Baú da Ashen Throne', 59872: 'Baú da Frozen Requiem', [ESTRELA]: 'Baú das dez dungeons novas', 59876: 'Baú da Bone Gambit', 59890: 'Provação do Windhawk', 59891: 'Provação do Sky Emperor', 59892: 'Provação do Cardinal', 59893: 'Provação do Arch Mage',
	59700: 'Baú da The Last Lantern', 59701: 'Baú da Nine Masks', 59702: 'Baú da The Hollow Vein', 59703: 'Baú da Vigil of Storms', 59704: 'Baú da The Final Act', 59705: 'Baú da Edge of the Fallen Star', 59706: 'Baú da The Unspent Hour', 59707: 'Baú da The Ember Front', 59708: "Baú da The Ferryman's Toll", 59709: 'Baú da The Fourfold Crown',
	59730: 'Provação: Night Watch', 59731: 'Provação: Shinkiro / Shiranui', 59732: 'Provação: Biolo', 59733: 'Provação: Troubadour / Trouvere', 59734: 'Provação: Shadow Cross', 59735: 'Provação: Inquisitor', 59736: 'Provação: Dragon Knight', 59737: 'Provação: Imperial Guard', 59738: 'Provação: Meister', 59739: 'Provação: Abyss Chaser', 59740: 'Provação: Elemental Master', 59741: 'Provação: Soul Ascetic', 59742: 'Provação: Spirit Handler', 59743: 'Provação: Hyper Novice' };
/** Onde se consegue um material: [texto, mapa para o Atlas ou '']. */
export function onde(m) {
	if (m === DUST) return ['Reciclagem', ''];
	if (m === ZENY) return ['', ''];
	if (semItem(m)) return ['ainda não existe: chega com os prêmios das dungeons', ''];
	if (DUNGEON[m]) return [DUNGEON[m], ''];
	const l = lingotes.get(m);
	if (l) return [`fornalha, ${l.tipo ? 'pede outro lingote' : 'só minério e loot'}`, ''];
	if (MAPAS[m]) return [`1 em 400 abates: ${MAPAS[m].map(x => mapLabel(x)).filter((x, i, a) => a.indexOf(x) === i).join(', ')}`, MAPAS[m][0]];
	if (m === 59860) return [`MVP de nível ${cat?.cfg.titan_nv[0]} ou mais, 1 em cada ${cat?.cfg.titan[0]}`, ''];
	if (m === 59810 || m === 59812) return ['Cozinha', ''];
	if (m >= 59861 && m <= 59864) return ['Alquimia', ''];
	return [Banco.line(m).filter(Boolean).join(', '), ''];
}
export const mapasDe = m => MAPAS[m] || [];

// ---------------------------------------------------------------- fornalhas
/** Segundos do servidor agora (o relógio do PC pode estar errado). */
export const agora = () => Date.now() / 1000 + last;
/** Fornalhas acesas: { k, item, n, cada, prontos, restam, proximo, fim } (tempos em segundos daqui para a frente). */
export function fornos() {
	const t = agora();
	return (st?.f || []).map(([k, item, n, ini, cada, tirados]) => {
		const done = cada <= 0 ? n : Math.min(n, Math.max(0, Math.floor((t - ini) / cada)));
		return { k, item, n, cada, prontos: done - tirados, restam: n - done, proximo: done < n ? ini + (done + 1) * cada - t : 0, fim: Math.max(0, ini + n * cada - t) };
	});
}
export const relogio = s => { s = Math.max(0, Math.ceil(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return h ? `${h} h ${String(m).padStart(2, '0')} min` : m ? `${m} min${m < 10 ? ` ${String(s % 60).padStart(2, '0')} s` : ''}` : `${s} s`; };

const F = {
	get cat() { return cat; }, get st() { return st; }, get lingotes() { return lingotes; }, get pecas() { return pecas; }, get sets() { return sets; }, get error() { return error; },
	setTransport, ask, gastar, load, onChange, catalogChanged, forget, prefs, nome, info, descricao, forca, cabe, minhaClasse, magica, origem, nivelDe, nivelPeca, nivelSet, xpAte, xpDe, tec, deBau, monta, semItem, receita, have, falta, tem, aberta, pode, marca, abates, soma, bonus, versao, serve, onde, mapasDe, agora, fornos, relogio, parseVars,
};
export default F;
