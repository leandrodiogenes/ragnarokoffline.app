import GUIComponent from 'UI/GUIComponent.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import { lend, mobOfBytes } from 'UI/Components/BestiarioWindow/MobSprite.js';
import CartaMonta from 'UI/Components/ItemEditor/CartaMonta.js';
import CartaArte from 'UI/Components/ItemEditor/CartaArte.js';
import MobPicker from 'UI/Components/ItemEditor/MobPicker.js';
import DadosPane from 'UI/Components/ItemEditor/DadosPane.js';
import { cardCanvas } from 'UI/Components/ItemEditor/ItemUpload.js';

const T = window.T = { avisos: [], CartaArte, MobPicker, cardCanvas, item: ['Hadrian Card', 59717], usado: null };
const MOBS = [[30870, 'Hadrian, Deposed King', 250, 7, 3, 4, 2, 1, []], [30960, 'Nerissa, the Drowned Sir', 262, 5, 1, 4, 2, 2, []], [30930, 'Sunna, the Dawn', 250, 8, 6, 4, 1, 2, []], [30931, 'Mani, the Dusk', 250, 8, 7, 4, 1, 2, []],
	[30860, 'Neferkhet, Hourkeeper', 250, 1, 8, 4, 2, 1, []], [1002, 'Poring', 1, 3, 1, 1, 1, 0, [[0, 70]]], [1113, 'Drops', 3, 3, 3, 1, 1, 0, [[0, 30]]]];
const css = await (await fetch('dados/dialogo.css')).text();
const win = new GUIComponent('CartaTeste', css + MobPicker.CSS + CartaMonta.CSS + DadosPane.CSS);
win.render = () => `<div id="ItemEditorWindow" class="ui-win ui-scope" style="position:relative;width:${T.w || 1180}px;height:${T.h || 720}px;display:flex;flex-direction:column"><div class="ui-win-title"><span class="ui-title-text">Editor de itens (teste)</span></div><div class="ui-win-body" style="flex:1"></div><div class="ui-dialog ie-dlg" hidden><div class="box"></div></div></div>`;
document.body.append(win._host || document.createElement('div'));
const q = new URLSearchParams(location.search);
T.w = Number(q.get('w')) || 0; T.h = Number(q.get('h')) || 0;
if (q.get('item')) T.item = [q.get('item'), 1];
if (q.get('tema')) document.documentElement.dataset.uiTheme = q.get('tema');
UiTheme.init?.();
win.prepare?.();
win.append();
const root = () => win.getRoot?.() || win._shadow || win._host.shadowRoot;
const $ = s => root().querySelector(s);
const dialog = (html, cls = '') => { const old = $('.ie-dlg .box'), box = old.cloneNode(false); old.replaceWith(box); box.className = `box ${cls}`; box.innerHTML = html; UiTheme.searchAll?.(box); $('.ie-dlg').hidden = false; return box; };
const closeDialog = () => { $('.ie-dlg').hidden = true; $('.ie-dlg .box').replaceChildren(); };
const bytes = async f => new Uint8Array(await (await fetch(f)).arrayBuffer());
for (const [id] of MOBS) { try { lend(id, mobOfBytes(await bytes('dados/mob.spr'), await bytes('dados/mob.act'))); } catch (e) { T.avisos.push(String(e)); } }
T.root = root; T.$ = $;
T.carta = CartaMonta.create({ dialog, closeDialog, toast: (t, k) => T.avisos.push([t, k]), esc: s => s, prefs: { save() {} }, call: async () => JSON.stringify({ d: MOBS, maps: ['prt_fild08'], mm: {} }),
	id: () => T.item[1], name: () => T.item[0], type: () => T.tipo ?? 0, use: (canvas, originais) => { T.usado = { canvas, originais }; } });
T.cola = async url => { const b = await (await fetch(url)).blob(), d = new DataTransfer(); d.items.add(new File([b], 'arte.png', { type: 'image/png' })); $('.cm-view').dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, composed: true, cancelable: true })); };
if (q.get('dados')) {   // aba Dados com uma carta de mentira (#1699)
	const base = { t: 6, st: 0, l: 2, w: 10, b: 20, s: 10, a: 0, d: 0, r: 0, sl: 0, el: 0, ex: 0, wl: 0, al: 0, sx: 2, rf: 0, gr: 0, tr: 0, j0: -1, j1: -1, j2: -1, cu: 127, mk: 0, ct: Number(q.get('ct') || 0) };
	T.draft = { x: '' };
	T.ficha = { id: 1, aegis: 'Teste', dt: base, dt0: base, tier: Number(q.get('tier') || 1), ed: {} };
	const body = $('.ui-win-body');
	body.style.cssText = 'flex:1;position:relative;min-height:0';
	body.innerHTML = DadosPane.HTML.replace(' hidden', '');
	T.pane = DadosPane.create({ $, $$: s => [...root().querySelectorAll(s)], toast: (t, k) => T.avisos.push([t, k]), ficha: () => T.ficha, sel: () => 1, draft: () => T.draft, changed() {}, visible: () => true, focused: () => root().activeElement, root, call: async () => '{}' });
	T.pane.paint();
} else await T.carta.open();
T.pronto = true;
