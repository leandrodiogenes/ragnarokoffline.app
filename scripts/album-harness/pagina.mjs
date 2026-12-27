// Servidor de mentira: responde aos pedidos da janela com os combos e as cópias de dados.js. `falha` = próximo "combo on" dá erro.
import Album, { KINDS } from '../../patches/AlbumWindow.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import { estilo, modulos } from './jogo.mjs';
const D = globalThis.DADOS, have = { ...D.have }, bag = {}, active = new Set(D.active), sim = globalThis.sim = { falha: 0, limite: 4, gm: 1, pedidos: [], have, bag, active, combos: D.combos };
const ordem = () => [...active].sort((a, b) => a - b), espera = ms => new Promise(r => setTimeout(r, ms));
document.head.append(Object.assign(document.createElement('style'), { textContent: estilo }));
modulos.busca = root => UiTheme.searchAll(root);
Album.prepare();
Album.setTransport(async (_cmd, line) => {
	sim.pedidos.push(line);
	await espera(40);
	const [verb, op, id] = line.split(' ');
	if (verb === 'cat') return `ok|${JSON.stringify(Object.entries(D.cards).map(([c, [, tier]]) => [+c, tier, 1, 1]))}`;
	if (verb === 'cfg') return `ok|${JSON.stringify({ need: [0, 10, 3, 1], fee: [1000, 10000], extras: 1, max: 9999, extra: [25, 50, 6, 18, -3, 5, 10, 20, 40], combos: sim.limite, mult: [0, 1, 2, 3], per: Array(8).fill([['ATK', 1]]), marks: [[50, [['ATK', 1]]]], mvp: [[5, [['ATK', 1]]]], gm: sim.gm })}`;
	if (verb === 'here') return 'ok|{"map":"prontera","cards":[]}';
	if (verb === 'list') return `ok|${JSON.stringify({ have, bag, zeny: 1e6, active: ordem(), now: [] })}`;
	if (verb === 'combos') return `ok|${JSON.stringify(D.combos.map(k => [k.id, k.name, k.cards, k.need, k.bonus, '']))}`;
	if (verb === 'combo') {
		if (op === 'on' && sim.falha) { sim.falha--; return 'err|Falha de teste.'; }
		if (op === 'on' && active.size >= sim.limite) return `err|Limite de ${sim.limite} combos ativos.`;
		active[op === 'on' ? 'add' : 'delete'](+id);
		return `ok|${JSON.stringify({ active: ordem() })}`;
	}
	return 'err|Pedido desconhecido.';
});
Object.assign(globalThis, { Album, KINDS, UiTheme });
Album.openCombos();
