import Client from 'Core/Client.js';
import Configs from 'Core/Configs.js';
import PACKETVER from 'Network/PacketVerManager.js';
import DB from 'DB/DBManager.js';
import Session from 'Engine/SessionStorage.js';
import Inventory from 'UI/Components/Inventory/Inventory.js';
import Equipment from 'UI/Components/Equipment/Equipment.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import win from 'UI/Components/MercadoWindow/MercadoWindow.js';

Client.loadFile = (_path, _ok, bad) => bad?.();   // sem GRF: os ícones ficam vazios
Configs.set?.('packetver', 20221005);
PACKETVER.value = 20221005;
// 30 itens "Item 7001".."Item 7030"; o preço cai com o número: a posição de cada um na lista é conhecida
const real = DB.getItemInfo.bind(DB), fake = new Map();
DB.getItemInfo = id => {
	if (id < 7001 || id > 7030) return real(id);
	if (!fake.has(id)) fake.set(id, { slotCount: 0, identifiedDisplayName: `Item ${id}`, unidentifiedDisplayName: `Item ${id}`, identifiedResourceName: `x${id}`, unidentifiedResourceName: `x${id}` });
	return fake.get(id);
};
Session.AID = 2000000; Session.GID = 150000;
Session.Entity = { job: 0, _job: 0, clevel: 99, sex: 1, weight: 0, max_weight: 9000, GID: 150000 };
Inventory.selectUIVersion?.();
Equipment.selectUIVersion?.();
const ui = Inventory.getUI?.() || Inventory;
ui.prepare?.();
let next = 2;
const novo = (id, count) => ({ index: next++, ITID: id, count, type: 3, location: 0, IsIdentified: 1, IsDamaged: 0, RefiningLevel: 0, PlaceETCTab: 0, slot: { card1: 0, card2: 0, card3: 0, card4: 0 }, Options: [] });
ui.list.length = 0;
for (let id = 7001; id <= 7030; id += 2) ui.list.push(novo(id, 10));   // só os ímpares na mochila

/** Loot e gasto pelos mesmos pontos do jogo (addItem/removeItem/updateItem). */
const pega = (id, n = 1) => { const it = ui.list.find(x => x.ITID === id); if (it) ui.updateItem(it.index, it.count + n); else ui.addItem(novo(id, n)); };
const gasta = (id, n = 1) => { const it = ui.list.find(x => x.ITID === id); if (it) ui.removeItem(it.index, n); };
const tem = id => ui.list.filter(x => x.ITID === id).reduce((s, x) => s + x.count, 0);

let ord = [];
for (let id = 7001; id <= 7030; id++) for (let p = 1; p <= 3; p++) ord.push({ p, slot: `${id}.1`, id, q: 4, z: (7100 - id) * 100 + p });
const VENDAS = [];
const wait = ms => new Promise(ok => setTimeout(ok, ms));
win.setTransport(async (_name, line) => {
	const [op, ...a] = line.split(' ');
	await wait(40);
	if (op === 'ordens') return 'ok|' + ord.map(o => [o.p, o.slot, o.id, o.q, o.z, 5000, 10, `Loja ${o.p}`].join(':')).join(';');
	if (op === 'venderordem') {
		const o = ord.find(x => x.p === +a[0] && x.slot === a[1]), n = +a[2];
		if (!o || tem(o.id) < n) return 'err|A ordem não existe mais.';
		o.q -= n; if (!o.q) ord = ord.filter(x => x !== o);
		VENDAS.push([o.id, n, n * o.z]);
		gasta(o.id, n);
		return `ok|Vendido: ${n}x Item ${o.id}`;
	}
	return 'ok|';
});
UiTheme.apply?.();
win.prepare();
win.openItem(7001);
win.getRoot().querySelector('.mw-nav[data-tab="vender"]').click();
window.H = { win, ui, pega, gasta, tem, VENDAS, wait, novo };
