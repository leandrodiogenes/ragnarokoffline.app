// Trava que acompanha o item (ItemMarks.followLock). Uso: node scripts/midgard/test-locks.mjs
import fs from 'node:fs';
const src = fs.readFileSync(new URL('../../patches/ItemMarks.js', import.meta.url), 'utf8').replace(/^import .*$/gm, '');
globalThis.document ??= { createElement: () => ({ style: {}, dataset: {} }), head: { appendChild() {} }, getElementById: () => null };
const ui = { list: [], removeItem(i) { ui.list = ui.list.filter(x => x.index !== i); }, getItemByIndex: i => ui.list.find(x => x.index === i) };
globalThis.Inventory = { getUI: () => ui, get list() { return ui.list; }, equippedItems: [], getItemByIndex: ui.getItemByIndex };
const saved = { lock: {}, trash: {}, save() {} };
Object.assign(globalThis, { Preferences: { get: () => saved }, Session: { GID: 1 }, DB: { getItemName: i => `#${i.ITID}` }, ChatBox: { addText() {}, TYPE: {}, FILTER: {} } });
const M = await import(`data:text/javascript,${encodeURIComponent(src)}`);
const bow = (index, refine, extra = {}) => ({ ITID: 700024, index, type: 5, count: 1, IsIdentified: 1, RefiningLevel: refine, slot: {}, Options: [], ...extra });
const wait = ms => new Promise(f => setTimeout(f, ms));
let bad = 0;
const check = (name, ok) => { console.log(ok ? 'ok   ' : 'FALHA', name); if (!ok) bad++; };
const reset = () => { for (const k of ['lock', 'trash']) for (const s of Object.keys(saved[k])) delete saved[k][s]; ui.list = []; Inventory.equippedItems.length = 0; Session.GID++; M.lockedIds(); };
/** Como o servidor manda: tira a versão antiga, devolve a nova e, se estava vestida, veste de novo. */
async function change(item, next, worn) {
	const follow = M.followLock(item);
	if (worn) { Inventory.equippedItems = []; ui.list.push(item); }
	ui.removeItem(item.index, 1);
	ui.list.push(next);
	if (worn) { ui.removeItem(next.index, 1); Inventory.equippedItems = [next.index]; }
	await wait(80);
	follow?.(next);
	await wait(5);
}

let a = bow(5, 10), b = bow(6, 10);
ui.list = [a, b]; M.lockedIds(); M.toggleLock(b);
check('duas iguais: só a clicada está travada', !M.isLocked(a) && M.isLocked(b) && !M.followLock(a));
let n = bow(6, 11);
await change(b, n, false);
check('mochila: a trava vai para o +11', M.isLocked(n) && !M.isLocked(a) && Object.keys(saved.lock).length === 1);

reset();
a = bow(5, 10); ui.list = [a]; M.lockedIds(); M.toggleLock(a);
ui.removeItem(5, 1); Inventory.equippedItems = [5]; await wait(5);
check('vestido continua travado', !!M.followLock(a));
n = bow(5, 11);
await change(a, n, true);
Inventory.equippedItems = []; ui.list = [n];
check('vestido: ao tirar do corpo, o +11 está travado', M.isLocked(n) && Object.keys(saved.lock).length === 1);

reset();
a = bow(5, 10); ui.list = [a]; n = bow(5, 11);
await change(a, n, false);
check('sem trava continua sem trava', !M.isLocked(n) && !Object.keys(saved.lock).length);
process.exit(bad ? 1 : 0);
