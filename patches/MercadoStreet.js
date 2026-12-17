/**
 * UI/Components/MercadoStreet/MercadoStreet.js — as lojinhas do Mercado Central na rua.
 *
 * O servidor (mod `mercado-central`, npc/mercado.txt) é a autoridade: o livro de
 * ofertas fica no mod store e os vendedores da rua são NPCs com cara de player.
 * Aqui só o client:
 *   - um NPC cujo waitingroom começa com "~v~" (loja de venda) ou "~b~" (loja de
 *     compra) ganha a placa de loja de player, sem o "(0/1)" do chat
 *     (Engine/MapEngine/Entity.js, patch em scripts/mochila/mercado.py);
 *   - clicar na placa (Controls/EntityControl.js) ou no NPC (`@@event mercado
 *     loja <vendedor>`) pede a loja por `@mercado <id> loja <ref>` e abre a janela
 *     de loja NATIVA (NpcStore VENDING_STORE / BUYING_STORE) com refino, cartas e
 *     opções desenhados por ela;
 *   - o botão da janela manda `comprar` / `vender` pela mesma ponte.
 *
 * Instalado por scripts/mochila/mercado.py.
 */
import UIManager from 'UI/UIManager.js';
import GUIComponent from 'UI/GUIComponent.js';
import NpcStore from 'UI/Components/NpcStore/NpcStore.js';
import ChatBox from 'UI/Components/ChatBox/ChatBox.js';
import NotifyCenter from 'UI/Components/NotifyCenter/NotifyCenter.js';

const CMD = 'mercado';
const MercadoStreet = new GUIComponent('MercadoStreet', '');
MercadoStreet.render = () => '<div id="MercadoStreet" style="display:none"></div>';

let ask = null;
let busy = false;

/**
 * Chat (histórico) e aviso no topo da tela (#782): a loja nativa já fechou quando a resposta chega, então não há janela para o
 * aviso de resultado (UI-PADROES: "Aviso de resultado na janela" → "Qual aviso usar").
 */
function say(text, error) {
	ChatBox.addText(text, error ? ChatBox.TYPE.ERROR : ChatBox.TYPE.BLUE, ChatBox.FILTER.PUBLIC_LOG);
	if (text) NotifyCenter.aviso({ icon: error ? '!' : '¤', title: 'Mercado', text: String(text).replace(/^\[Mercado\] /, ''), cls: error ? '' : 'rank' });
}

function num(v) {
	const n = Number(v);
	return Number.isFinite(n) ? n : 0;
}

/** "id.valor.param/id.valor.param" -> Options[1..5] como o pacote de vending. */
function parseOptions(text) {
	const out = [];
	for (let i = 1; i <= 5; i++) out[i] = { index: 0, value: 0, param: 0 };
	(text || '')
		.split('/')
		.filter(Boolean)
		.slice(0, 5)
		.forEach((o, i) => {
			const [index, value, param] = o.split('.').map(num);
			out[i + 1] = { index, value, param };
		});
	return out;
}

/** ok|tipo|vendedor|nome|zeny|item;item... */
function parseShop(text) {
	const f = text.split('|');
	if (f[0] !== 'ok') return { error: f.slice(1).join('|') || 'Loja indisponível.' };
	const kind = f[1];
	const items = (f[5] || '')
		.split(';')
		.filter(Boolean)
		.map(row => {
			const c = row.split(':');
			if (kind === 'b') {
				// slot:item:qtd:preço:tipoItem
				return { index: num(c[0]), ITID: num(c[1]), count: num(c[2]), price: num(c[3]), type: num(c[4]) };
			}
			// slot:item:qtd:preço:refino:atributo:c1:c2:c3:c4:opções:tipoItem
			return {
				index: num(c[0]),
				ITID: num(c[1]),
				count: num(c[2]),
				price: num(c[3]),
				RefiningLevel: num(c[4]),
				attribute: num(c[5]),
				slot: { card1: num(c[6]), card2: num(c[7]), card3: num(c[8]), card4: num(c[9]) },
				Options: parseOptions(c[10]),
				type: num(c[11]),
				IsIdentified: 1,
				IsDamaged: 0
			};
		});
	return { kind, seller: num(f[2]), name: f[3] || '', zeny: num(f[4]), items };
}

async function request(line) {
	if (!ask) throw new Error('ponte do mercado ainda não conectada');
	return ask(CMD, line, 8000);
}

/**
 * Abre a loja de um vendedor: `ref` = "<vendedor>" ou "g<gid do NPC>".
 */
MercadoStreet.open = async function open(ref) {
	if (busy) return;
	busy = true;
	let shop;
	try {
		shop = parseShop(await request(`loja ${ref}`));
	} catch (e) {
		say(`[Mercado] ${e.message}`, true);
		return;
	} finally {
		busy = false;
	}
	if (shop.error) {
		say(shop.error, true);
		return;
	}
	showShop(shop);
};

function showShop(shop) {
	NpcStore.append();
	if (shop.kind === 'b') {
		NpcStore.setType(NpcStore.Type.BUYING_STORE);
		NpcStore.setList(shop.items);
		NpcStore.setPriceLimit(shop.zeny);
	} else {
		NpcStore.setType(NpcStore.Type.VENDING_STORE);
		NpcStore.setList(shop.items);
	}
	NpcStore.ui?.find?.('.seller')?.text?.(shop.name);

	NpcStore.onSubmit = async function (itemList) {
		NpcStore.setClosePacketSent(true);
		NpcStore.remove();
		if (!itemList.length) return;
		const list =
			shop.kind === 'b'
				? itemList.map(it => `${it.index}:${it.ITID}:${it.count}`).join(',')
				: itemList.map(it => `${it.index}:${it.count}`).join(',');
		const op = shop.kind === 'b' ? 'vender' : 'comprar';
		// trava de venda dos favoritos do inventário: o servidor recusa item da aba Fav
		let lock = 0;
		try { lock = UIManager.getComponent('Inventory')?.npcsalelock ? 1 : 0; } catch (e) { lock = 0; }
		try {
			const reply = (await request(`${op} ${shop.seller} ${list}${op === 'vender' ? ` ${lock}` : ''}`)).split('|');
			say(reply.slice(1).join('|'), reply[0] !== 'ok');
		} catch (e) {
			say(`[Mercado] ${e.message}`, true);
		}
	};
}

/** `@@event mercado <texto>` (ExtensionBridge). */
MercadoStreet.serverEvent = function serverEvent(text) {
	const [op, arg] = String(text || '').trim().split(/\s+/);
	if (op === 'loja' && arg) MercadoStreet.open(arg);
};

MercadoStreet.setTransport = fn => {
	ask = fn;
};

// O clique na placa (EntityControl.onRoomEnter) chega aqui sem import, para não
// criar import circular Controls -> UI.
globalThis.__mercadoStreet = MercadoStreet;

export default UIManager.addComponent(MercadoStreet);
