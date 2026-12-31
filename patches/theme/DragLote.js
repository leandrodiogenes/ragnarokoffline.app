/**
 * DragLote — arrastar vários itens de uma vez, componente do kit (#1629). Guia: UI-PADROES.md → "Arrastar vários itens".
 *
 * Origem (no `dragstart` do item, em fase de captura):
 *   DragLote.start(event, { from: 'Inventory', itens, img, dona });
 *     itens  os itens do jogo (só `index`, `ITID` e `count` vão no pacote); img: elemento do ícone que segue o mouse, com "×12"; dona: a
 *            janela de origem (largar nela mesma é desistir, sem aviso)
 *   O pacote é `window._OBJ_DRAG_ = { type: 'lote', from, itens: [{ index, ITID, count }] }`. O tipo é outro de propósito: janela que só
 *   conhece `type: 'item'` nunca recebe um lote por engano.
 *
 * Destino (uma vez, quando a janela nasce):
 *   DragLote.destino(MinhaJanela, { de: ['Inventory'], soltar(lote, event), aceita(lote, event), marca(event), onde(event) });
 *     de      de onde aceita; `aceita(lote)` opcional devolve o motivo da recusa ('' = aceita)
 *     soltar  recebe { from, itens, reais }; `reais` são os itens do jogo como estavam ao pegar (afixos, refino, cartas), só para mostrar. O bot pode ter mexido no meio do arrasto: `DragLote.vivos(lote, i => origem.getItemByIndex(i))` devolve
 *             só os que ainda são o mesmo item
 *     marca   opcional: (event | null) a cada movimento por cima, e null ao sair: o realce de "solte aqui"
 *     onde    opcional: só vale se devolver algo diferente de false (parte da janela, aba certa)
 *   `MinhaJanela` é o GUIComponent ou um elemento. Com um destino dentro do outro, vale o de dentro.
 *
 * Um só par de ouvintes, na window e em captura: o lote é resolvido aqui, antes de qualquer janela. Sem destino, nada acontece e um aviso
 * diz por quê; no mapa também, porque soltar vários no chão jogaria todos fora.
 */
import { winToast } from './UiToast.js';

const destinos = new Map();   // GUIComponent ou elemento -> opções
let aviso = (texto, onde) => { if (onde) winToast(onde, texto, 'warn'); };
let aceso = null;

const lote = () => (window._OBJ_DRAG_?.type === 'lote' ? window._OBJ_DRAG_ : null);
const hostDe = c => c?._host || (c instanceof Element ? c : null);

/** O destino embaixo do mouse: { comp, op } ou null. */
function achar(event) {
	const path = event.composedPath?.() || [];
	let melhor = null, perto = Infinity;
	for (const [comp, op] of destinos) {
		const at = path.indexOf(hostDe(comp));
		if (at >= 0 && at < perto && (!op.onde || op.onde(event) !== false)) { perto = at; melhor = { comp, op }; }
	}
	return melhor;
}
const recusa = (op, l, event) => (op.de && !op.de.includes(l.from) ? 'Esta janela não recebe itens daí.' : op.aceita?.(l, event) || '');
function acende(novo, event = null) {
	if (aceso && novo !== aceso) aceso.marca?.(null);
	aceso = novo;
	aceso?.marca?.(event);
}
function fim() {
	acende(null);
	if (lote()) delete window._OBJ_DRAG_;
}

window.addEventListener('dragover', event => {
	const l = lote();
	if (!l) return;
	const at = achar(event), ok = at && !recusa(at.op, l, event);
	acende(ok ? at.op : null, event);
	event.preventDefault();   // sem isto o navegador não dispara o drop, e a recusa ficaria muda
	event.stopImmediatePropagation();
	if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
}, true);
window.addEventListener('drop', event => {
	const l = lote();
	if (!l) return;
	event.preventDefault();
	event.stopImmediatePropagation();
	const at = achar(event), por = at ? recusa(at.op, l, event) : '';
	const janela = at?.comp || (event.composedPath?.() || []).find(n => n instanceof Element && n.shadowRoot)?.shadowRoot || null;
	const deCasa = l.dona && (event.composedPath?.() || []).includes(hostDe(l.dona));   // largou onde pegou: desistiu
	fim();
	if (at && !por) { at.op.soltar({ from: l.from, itens: l.itens, reais: l.reais || l.itens }, event); return; }
	if (deCasa) return;
	aviso(por || (janela ? 'Aqui só dá para soltar um item por vez.' : 'Vários itens não vão para o chão. Solte um por vez, ou numa janela que aceite o lote.'), janela);
}, true);
window.addEventListener('dragend', fim, true);

const origens = new Map();   // 'Inventory' -> item => ({ itens, dona }) | null
/** Arrasto por toque (UI/TouchDrag.js): o item segurado é um dos marcados? Então vai o lote, com o selo no ícone que segue o dedo. */
function toque(state) {
	const p = state?.payload, l = p?.type === 'item' ? origens.get(p.from)?.(p.data) : null;
	if (!l || l.itens.length < 2) return p;
	const selo = fantasma(null, l.itens.length).firstChild;
	state.ghost?.append(selo);
	return start(null, { from: p.from, ...l });
}

/** Selo "×12" no canto do ícone que segue o mouse. O navegador fotografa o elemento, então ele precisa estar na página por um instante. */
function fantasma(img, n) {
	const caixa = document.createElement('div'), selo = document.createElement('b');
	caixa.style.cssText = 'position:fixed;left:-200px;top:0;width:56px;height:40px;pointer-events:none';
	selo.textContent = `×${n}`;
	selo.style.cssText = 'position:absolute;left:18px;top:18px;padding:1px 6px;border-radius:9px;white-space:nowrap;font:700 12px/16px var(--ui-font);background:var(--ui-ac);color:var(--ui-on-ac)';
	const url = img && (img.src || getComputedStyle(img).backgroundImage.match(/url\(["']?(.*?)["']?\)/)?.[1]);
	if (url) {
		const i = document.createElement('div');
		i.style.cssText = `position:absolute;left:0;top:0;width:24px;height:24px;background:url("${url}") center/contain no-repeat`;
		caixa.append(i);
	}
	caixa.append(selo);
	return caixa;
}

function start(event, { from, itens, img = null, dona = null }) {
	const dados = window._OBJ_DRAG_ = { type: 'lote', from, itens: itens.map(i => ({ index: i.index, ITID: i.ITID, count: i.count || 1 })) };
	Object.defineProperties(dados, { dona: { value: dona }, reais: { value: [...itens] } });   // fora do JSON
	if (event?.dataTransfer?.setData) {
		event.dataTransfer.setData('Text', JSON.stringify({ type: 'lote', from }));
		event.dataTransfer.effectAllowed = 'all';
		const f = fantasma(img, itens.length);
		document.body.append(f);
		event.dataTransfer.setDragImage?.(f, 12, 12);
		setTimeout(() => f.remove());
	}
	return dados;
}

const DragLote = {
	start,
	fantasma,
	destino(comp, op) { destinos.set(comp, op); return () => destinos.delete(comp); },
	/** Os itens do lote que ainda são os mesmos na origem. */
	vivos: (l, achaItem) => l.itens.map(x => [x, achaItem(x.index)]).filter(([x, i]) => i && Number(i.ITID) === Number(x.ITID)).map(([, i]) => i),
	/** Quem mostra o aviso da recusa fora de uma janela (o Central de notificações liga aqui). */
	avisar(fn) { const antes = aviso; aviso = (t, onde) => (onde ? antes(t, onde) : fn(t)); },
	arrastando: lote,
	/** Quem são os marcados junto de um item, para o arrasto por toque: `origem('Inventory', item => ({ itens, dona }) ou null)`. */
	origem: (from, fn) => { origens.set(from, fn); },
	toque,
};
globalThis.__dragLote = DragLote;
export default DragLote;
