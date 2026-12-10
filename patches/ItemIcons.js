/**
 * UI/Components/ItemIcons/ItemIcons.js — ícone de item que não carregou é pedido de novo.
 *
 * A Mochila e a Kafra pedem o ícone uma vez, ao desenhar a célula. Se o pedido falhar
 * ou se perder, a célula ficava vazia até o jogo recarregar. Aqui cada célula desenhada
 * é conferida depois (2 s, 5 s e 12 s): sem ícone, pede outra vez.
 *
 *   globalThis.__itemIcons?.watch(celula, item);   // depois de montar a célula
 *
 * Diagnóstico: localStorage 'IconesDebug' = últimos casos [hora, arquivo, estado, tentativa].
 * Estado do arquivo no cache quando faltou o ícone: 'loading' (a resposta nunca veio),
 * 'error' (o pedido falhou), 'ok' (carregou, mas a célula não foi avisada), 'none' (nem
 * está no cache); 'resend' = pedido repetido pelo Client.js.
 * Instalado por scripts/mochila/item_icons.py.
 */
import DB from 'DB/DBManager.js';
import Client from 'Core/Client.js';
import Memory from 'Core/MemoryManager.js';

const WAITS = [2000, 3000, 7000];   // entre uma conferência e outra
const dead = new Set();             // falhou em todas as tentativas: não existe mesmo
let pending = new Map();            // célula -> arquivo (conferência a agendar)
let timer = 0;

function pathOf(item) {
	const it = DB.getItemInfo(item.ITID);
	const res = item.IsIdentified ? it.identifiedResourceName : it.unidentifiedResourceName;
	return res ? `${DB.INTERFACE_PATH}item/${res}.bmp` : '';
}

const empty = cell => {
	const icon = cell.isConnected && cell.querySelector('.icon');
	return icon && !icon.style.backgroundImage ? icon : null;
};

function check(batch, step) {
	const left = new Map();
	for (const [cell, path] of batch) {
		if (!empty(cell)) continue;
		if (step >= WAITS.length) { dead.add(path); continue; }
		const state = Memory.state(path);
		Client.note(path, state, step + 1);
		if (state === 'error') Memory.remove(null, path);   // senão o erro guardado responde de novo
		Client.loadFile(path, url => {
			const icon = empty(cell);
			if (icon) icon.style.backgroundImage = `url(${url})`;
		});
		left.set(cell, path);
	}
	if (left.size) setTimeout(() => check(left, step + 1), WAITS[step] ?? 0);
}

export function watch(cell, item) {
	if (!cell || !item) return;
	const path = pathOf(item);
	if (!path || dead.has(path)) return;
	pending.set(cell, path);
	if (timer) return;
	timer = setTimeout(() => {
		timer = 0;
		const batch = pending;
		pending = new Map();
		check(batch, 0);
	}, WAITS[0]);
}

const ItemIcons = { watch };
globalThis.__itemIcons = ItemIcons;
export default ItemIcons;
