import Configs from 'Core/Configs.js';
import PACKETVER from 'Network/PacketVerManager.js';
import Client from 'Core/Client.js';
import DB from 'DB/DBManager.js';
import Session from 'Engine/SessionStorage.js';
import Renderer from 'Renderer/Renderer.js';
import Inventory from 'UI/Components/Inventory/Inventory.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import StatusIcons from 'UI/Components/StatusIcons/StatusIcons.js';
import BuffBar from 'UI/Components/StatusIcons/BuffBar.js';
import Mesa, { SLOT } from 'UI/Components/CozinhaWindow/CozinhaMesa.js';
import itens from '../../patches/cozinha/itens.json';

Configs.set?.('packetver', 20221005);
PACKETVER.value = 20221005;
const names = new Map(itens.map(i => [i.id, i.nome])), info = DB.getItemInfo.bind(DB);
DB.getItemInfo = id => names.has(+id) ? { slotCount: 0, identifiedDisplayName: names.get(+id), unidentifiedDisplayName: names.get(+id), identifiedResourceName: `x${id}`, unidentifiedResourceName: `x${id}` } : info(id);
// ícone: um quadrado de cor por item (o GRF não existe aqui)
Client.loadFile = (path, ok, bad) => {
	const m = /item\/x(\d+)\.bmp$/.exec(path);
	if (!m) { bad?.(); return; }
	const c = document.createElement('canvas'), x = c.getContext('2d');
	c.width = c.height = 24; x.fillStyle = `hsl(${m[1] * 47 % 360} 55% 55%)`; x.fillRect(3, 3, 18, 18);
	ok(c.toDataURL());
};
Session.AID = 2000000; Session.GID = 150000;
Session.Entity = { job: 0, _job: 0, clevel: 200, sex: 1, weight: 100, max_weight: 9999, GID: 150000 };
Renderer.width = innerWidth; Renderer.height = innerHeight;
Inventory.selectUIVersion?.();
const ui = Inventory.getUI();
ui.prepare?.();
ui.list.length = 0;
ui.list.push({ index: 2, ITID: 59950, count: 3, IsIdentified: 1, type: 2 }, { index: 3, ITID: 59958, count: 1, IsIdentified: 1, type: 2 });

// ---------------------------------------------------------------- servidor de mentira
const T = window.T = { delay: 60, busy: 0, fail: '', log: [], used: [], kafra: { 59950: 12, 59955: 2, 59801: 7, 59806: 1, 59952: 40, 59953: 3, 59966: 25, 59961: 1 }, on: {} };
const tell = () => Mesa.read(Object.entries(T.on).map(([s, [id, end]]) => `${s}:${id}:${end - Date.now()}:3600000`).join(',') || '-');
const eat = id => { T.used.push(id); T.on[SLOT[id]] = [id, Date.now() + 3600000]; tell(); };
ui.useItem = item => { T.log.push(`mochila ${item.ITID}`); if (--item.count <= 0) ui.list.splice(ui.list.indexOf(item), 1); eat(item.ITID); };
StatusIcons.setTransport(async (name, line) => {
	const [verb, arg] = line.split(' ');
	T.log.push(`${name} ${line}`);
	await new Promise(ok => setTimeout(ok, T.delay));
	if (T.fail) return `err|${T.fail}`;
	if (verb === 'estoque') return `ok|${JSON.stringify({ k: Object.fromEntries(arg.split(',').map(id => [id, T.kafra[id] ? [[1, 1], [3, T.kafra[id] - 1]].filter(p => p[1] > 0) : []])), b: T.busy })}`;
	if (verb === 'usar') { if (!T.kafra[arg]) return `err|Não há mais ${names.get(+arg)} na Kafra.`; T.kafra[arg]--; eat(+arg); return 'ok|1'; }
	return 'err|Pedido desconhecido.';
});
UiTheme.apply?.();
StatusIcons.prepare();
StatusIcons.append();
Object.assign(T, { Mesa, StatusIcons, BuffBar, ui, tell, eat });
