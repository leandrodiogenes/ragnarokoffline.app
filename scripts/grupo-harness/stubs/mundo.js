// Mundo de mentira para as telas novas (épico 95): monstros, itens e mapas de verdade, da prévia aprovada (docs/grupo-personagens/lugares/jogo.js).
import { MOBS, ITENS, MAPA, GRUPOS } from '../../../../docs/grupo-personagens/lugares/jogo.js';
export const RACES = ['Amorfo', 'Morto-vivo', 'Bruto', 'Planta', 'Inseto', 'Peixe', 'Demônio', 'Humanoide', 'Anjo', 'Dragão'];
export const ELEMENTS = ['Neutro', 'Água', 'Terra', 'Fogo', 'Vento', 'Veneno', 'Sagrado', 'Sombrio', 'Fantasma', 'Maldito'], SIZES = ['Pequeno', 'Médio', 'Grande'];
export const elementWeak = () => [{ name: 'Sagrado', pct: 150 }, { name: 'Fogo', pct: 125 }];
export const itemName = id => ITENS[id?.ITID ?? id]?.[0] || '', NOMES = new Map(), nomeDoServidor = (id, nome) => { if (nome) NOMES.set(+id, nome); }, mobName = id => MOBS[id]?.[0] || NOMES.get(+id) || `Monstro #${id}`, albumOf = () => null, rankColors = () => ['#555', '#fff'];
export const mapImage = async m => MAPA[m]?.img || null;
const img = src => { const i = new Image(); i.src = src || ''; return i; };
export const itemIconImg = (id, cls = '') => { const i = img(ITENS[id]?.[1]); i.className = cls; return i; };
export const loadMob = async id => { if (!MOBS[id]) return null; const i = img(MOBS[id][8]); await i.decode().catch(() => {}); return i; };
export const bounds = () => null;
export const drawMob = (c, i) => { const k = Math.min(c.width / i.width, c.height / i.height); c.getContext('2d').drawImage(i, (c.width - i.width * k) / 2, (c.height - i.height * k) / 2, i.width * k, i.height * k); };
const mobs = new Map(Object.entries(MOBS).map(([id, m]) => [+id, { name: m[0], lv: m[1], race: RACES.indexOf(m[3]), ele: ELEMENTS.indexOf(m[4]), eleLv: m[5], size: 1, mvp: m[7] === 2 }]));
const maps = Object.entries(MAPA).map(([id, m]) => ({ id, display: m.n, kind: m.k === 'Dungeon' ? 2 : 1, warp: 1, tot: m.tot, lvAvg: m.lv[0], lvMin: m.lv[1], lvMax: m.lv[2], race: RACES.indexOf(m.raca[0]), racePct: m.raca[1], ele: ELEMENTS.indexOf(m.ele[0]), eleLv: m.ele[1], elePct: m.ele[2], expHp: m.xh, mobs: m.mobs, mvp: 0, flags: 0 }));
for (let i = 0; i < 150; i++) maps.push({ ...maps[i % 20], id: `teste_${i}`, display: `Mapa de teste ${i}` });
const cat = { lv: 274, maps, byId: new Map(maps.map(m => [m.id, m])), mobs, mobMaps: new Map() };
const acct = { titles: new Map(Object.entries(MAPA).map(([id, m]) => [id, { t: m.t || '', n: '' }])), favs: new Map(Object.entries(MAPA).filter(([, m]) => m.g >= 0).map(([id, m], o) => [id, { s: 1, g: m.g, o, tg: [] }])), groups: GRUPOS.map(([id, n, c]) => ({ id, n, c })) };
const fns = new Set(), lidos = new Map();
const det = id => { const m = MAPA[id]; return m ? { mobs: m.mobs.map(([i, q]) => [i, q, 0, 0, 0, 0, 1, 1]), drops: m.drops.map(([i, p, c]) => [i, p * 1000, 0, c ? 6 : 3]), album: [], hist: m.hist ? { min: m.hist[0], kills: m.hist[1], exp: m.hist[2], loot: m.hist[3], last: 40000 } : null } : { mobs: [], drops: [], album: [] }; };
export const WorldData = { cat: () => (window.SEMCAT ? null : cat), acct: () => (window.SEMCAT ? null : acct), title: m => acct.titles.get(m)?.t || '', note: () => '', fav: m => acct.favs.get(m) || null, group: m => { const f = acct.favs.get(m); return f ? acct.groups.find(g => g.id === f.g) || { id: 0, n: 'Sem grupo', c: '#8a93a6' } : null; },
	mapInfo: m => cat.byId.get(m) || null, mobInfo: id => mobs.get(+id) || null, mapPeek: id => lidos.get(id) || null, mobDetail: () => null, rank: () => ({ rank: 1, kills: 10, next: 100 }), ranksLoading: () => false, targetsOf: () => [], mvpState: () => undefined, me: () => ({ lv: 274, hit: 500, flee: 400, map: 'moc_fild20' }),
	mapDetail(id) { if (lidos.has(id)) return lidos.get(id); setTimeout(() => { lidos.set(id, det(id)); this.emit('map', id); }, 300); return null; }, onChange(f) { fns.add(f); }, emit(w, k) { for (const f of fns) f(w, k); }, setTransport() {}, actions: { open: m => { window.ATLAS = m; } } };
export const alvos = { 1: [20381, 3074, 3741, 2483, 1917], 2: [1645, 1644, 2228, 2230], 3: [1163] };
export const ALVOS = Object.fromEntries(Object.entries(alvos).map(([k, v]) => [k, v.map((mob, i) => ({ id: +k === 3 ? 'gl_knt01' : String(mob), mob, lv: MOBS[mob]?.[1] || 0, maps: ['gl_knt01', 'sp_rudus3'], vivo: i % 2 === 0, texto: i % 2 ? 'nasce em 42 min' : '' }))]));
ALVOS[3].push({ id: 'lhz_dun_n', mob: 2483, lv: 189, maps: ['lhz_dun_n'], vivo: false, falta: 5406, texto: '314/5.720' });   // maratona (#1603)
ALVOS.marcados = { 1: ['20381', '3074'], 2: [], 3: [] };
/* mesma regra de quantidade do ItemSlot de verdade: `count` é o número, e só aparece acima de 1 */
const fill = (box, it, o = {}) => { box.className = 'islot'; box.style.cssText = 'display:inline-grid;place-items:center;box-sizing:border-box;width:36px;height:36px;border:1px solid var(--ui-slot-line);background:var(--ui-slot-bg);border-radius:4px;position:relative;flex:none'; box.replaceChildren(itemIconImg(it.ITID)); const q = o.count === undefined ? it.count || 0 : Number(o.count) || 0; if (q > 1) { const s = document.createElement('b'); s.className = 'is-count'; s.textContent = q.toLocaleString('pt-BR'); s.style.cssText = 'position:absolute;left:2px;bottom:0;font:bold 10px/12px Arial;color:#fff;text-shadow:0 0 2px #000,0 0 2px #000'; box.append(s); } return box; };
export const ItemSlot = { fill, create: (i, o) => fill(document.createElement('span'), i, o) };
export const ItemTooltip = { hide() {}, showAt() {}, attach() {} }, ItemMeta = { known: () => true, sellPrice: () => 100, requiredLevel: () => 1 };
export const ItemMenu = { registrar(fn) { window.MENUITEM = fn; } }, Entidades = { get: () => null }, Mapa = { currentMap: 'moc_fild20.gat' }, Mouse = { screen: { x: 400, y: 300 } };
export const Chao = { show(v) { window.CHAO = v; }, pick(o) { setTimeout(() => o.done(150, 120), 50); } }, Pose = { event(t) { (window.POSES ||= []).push(t); } };
