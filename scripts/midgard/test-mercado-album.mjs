// Filtro do Álbum no Comprar do Mercado (#1369): node scripts/midgard/test-mercado-album.mjs
// Roda os trechos REAIS da AlbumWindow (o que falta) e da MercadoWindow (filtro e texto da linha) com dados pequenos.
import fs from 'node:fs';
const read = p => fs.readFileSync(new URL(`../../patches/${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const cut = (s, re) => { const m = re.exec(s); if (!m) throw Error(`não achei ${re}`); return m[0]; };
let bad = 0;
const ck = (n, ok, x = '') => { if (!ok) bad++; console.log(ok ? 'OK   ' : 'FALHA', n, ok ? '' : JSON.stringify(x)); };

const A = read('AlbumWindow.js');
const album = new Function('dados', `
	let { cat, cfg, combos, data } = dados; const win = { __active: false }; let tipAt = Date.now(), tipLoading = null;
	const hookInventory = () => {}, tipLoad = () => {};
	${[/const have = id =>[^\n]*\n/, /const bag = id =>[^\n]*\n/, /const need = id =>[^\n]*\n/, /const comboNeed = [^\n]*\n/, /const colecaoFns = [\s\S]*?\nwin\.colecao = \{[\s\S]*?\n\};\n/].map(r => cut(A, r)).join('\n')}
	return { colecao: win.colecao, muda(d) { data = d; colecaoMudou(); } };`);
// 10 e 11 normais (meta 10), 20 chefe (meta 3), 30 e 31 MVP (meta 1); 99 não é carta do Álbum
const cat = new Map([[10, 1], [11, 1], [20, 2], [30, 3], [31, 3]].map(([id, tier]) => [id, { id, tier }]));
const cfg = { need: [0, 10, 3, 1] };
const combos = [{ id: 1, name: 'Floresta', cards: [10, 20], need: 2 }, { id: 2, name: 'Reis', cards: [30, 31], need: 1 }, { id: 3, name: 'Tudo', cards: [10, 20, 31], need: 1 }];
const al = album({ cat, cfg, combos, data: { have: { 10: 1, 20: 3, 30: 1 }, bag: { 10: 1, 11: 4 }, active: [] } });
const C = al.colecao;
ck('normal: 1 no Álbum + 1 na mochila de 10 = faltam 8', C.falta(10).falta === 8, C.falta(10));
ck('Armazém do Mercado também conta', C.falta(10, 8).falta === 0, C.falta(10, 8));
ck('completa: não falta', C.falta(20).falta === 0);
ck('fora do Álbum: null', C.falta(99) === null);
ck('combo: mochila já cobre as cópias pedidas', C.falta(10).combos.length === 0, C.falta(10).combos);
ck('combo: MVP que falta aparece nos dois combos', C.falta(31).combos.map(k => k.name).join() === 'Reis,Tudo', C.falta(31));
let avisos = 0; C.onChange(() => avisos++);
al.muda({ have: { 10: 1 }, bag: {}, active: [] }); al.muda({ have: { 10: 1 }, bag: {}, active: [1] });
ck('avisa só quando as cópias mudam', avisos === 1, avisos);

const M = read('MercadoWindow.js');
const mercado = new Function('colecao', 'estado', `
	const els = estado.els, $ = q => els[q], UIManager = { getComponent: () => ({ colecao }) };
	let cat = estado.cat, subcat = estado.sub || 0, wh = estado.wh || [], lista = estado.lista, catalog = estado.catalog || null, detail = 0, tab = '';
	const favs = new Set(), priceCache = new Map(), nomeCmp = new Intl.Collator().compare, baseName = id => 'Carta ' + id, MercadoWindow = {}, refreshWh = async () => {}, drawRows = () => {};
	${[/function terms[^\n]*\n/, /function matches[\s\S]*?\n}\n/, /function inCat[\s\S]*?\n}\n/, /const CARTAS = 5;[\s\S]*?\n}\n\nfunction filtered[\s\S]*?\n}\n/].map(r => cut(M, r)).join('\n')}
	contaWh();
	return { ids: () => filtered().map(x => x.id).sort((a, b) => a - b).join(), linha: albumLinha };`);
const lista = [10, 11, 20, 30, 31, 99].map(id => ({ id, min: id, qty: 1, offers: 1, rmin: 0, rmax: 0, cat: 5, sub: id < 20 ? 1 : 2, var: 0 })).concat({ id: 501, min: 1, qty: 1, offers: 1, rmin: 0, rmax: 0, cat: 6, sub: 1, var: 0 });
const col = album({ cat, cfg, combos, data: { have: { 10: 1, 20: 3, 30: 1 }, bag: { 10: 1 }, active: [] } }).colecao;
const tela = (o = {}) => mercado(col, { cat: 5, lista, ...o, els: { '.mw-search': { value: o.busca || '' }, '.mw-onlyref': { checked: !!o.ref }, '.mw-showall': { checked: !!o.sem }, '.mw-sort': { value: 'preco' }, '.mw-album': { value: o.modo || '' } } });
ck('sem filtro: todas as cartas', tela().ids() === '10,11,20,30,31,99', tela().ids());
ck('Falta no Álbum', tela({ modo: 'falta' }).ids() === '10,11,31', tela({ modo: 'falta' }).ids());
ck('Falta para combo', tela({ modo: 'combo' }).ids() === '31', tela({ modo: 'combo' }).ids());
ck('vale na subcategoria', tela({ modo: 'falta', sub: 2 }).ids() === '31', tela({ modo: 'falta', sub: 2 }).ids());
ck('junto com a busca', tela({ modo: 'falta', busca: 'carta 11' }).ids() === '11');
ck('comprada (no Armazém) sai da lista', tela({ modo: 'falta', wh: [{ item: { ITID: 31, count: 1 } }] }).ids() === '10,11', tela({ modo: 'falta', wh: [{ item: { ITID: 31, count: 1 } }] }).ids());
ck('fora de Cartas o filtro não vale', tela({ modo: 'falta', cat: 6 }).ids() === '501' && tela({ modo: 'falta', cat: 0 }).ids().split(',').length === 7);
ck('Refinados marcado antes não esvazia as cartas', tela({ ref: true }).ids() === '10,11,20,30,31,99');
const catalog = [10, 11, 20, 30, 31].map(id => ({ id, cat: 5, sub: 1 }));
ck('com Sem oferta: só as que faltam e ninguém vende', tela({ modo: 'falta', sem: true, catalog, lista: lista.filter(x => x.id !== 11 && x.id !== 20) }).ids() === '11', tela({ modo: 'falta', sem: true, catalog, lista: lista.filter(x => x.id !== 11 && x.id !== 20) }).ids());
const L = tela();
ck('texto: Álbum', L.linha(10, 'falta') === 'Faltam 8 · Álbum 1 de 10, 1 na mochila', L.linha(10, 'falta'));
ck('texto: combo mais perto primeiro', L.linha(31, 'combo') === 'Só falta esta · Reis · +1 combo', L.linha(31, 'combo'));
console.log(bad ? `\n${bad} FALHA(S)` : '\ntudo certo');
process.exit(bad ? 1 : 0);
