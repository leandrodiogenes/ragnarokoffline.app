/**
 * UI/Components/Tooltips/HoverPlace.js — onde pôr caixas flutuantes sem sair da tela (#313/#314, #371).
 *
 * Saiu do ItemTooltip para um lugar só: o tooltip de item, o de monstro e o de mapa (HoverCard) usam esta função.
 *   placeBoxes(tips, x, y, offsetY, rect)
 * `tips` = as caixas já na tela (position:fixed), a primeira é a principal ("Equipado" vem depois).
 * Sem `rect`: perto do cursor (abaixo e à direita, virando nas bordas). Com `rect`: ao lado do elemento, sem cobri-lo.
 * Classes que a função tira para estreitar (na ordem): "split", depois "wide"; a caixa extra pode virar "brief".
 * Quem chama guarda a classe original em `dataset.base` (cada chamada recomeça dela).
 */

/**
 * Arrastando algo (item, skill, atalho)? Nenhuma dica aparece no caminho (#1794). No arrasto do navegador não chega movimento do mouse, que é o que as esconderia.
 * `arrasto.ativo()` e `arrasto.comeca(fn)`: o ItemTooltip e o HoverCard se escondem no começo e não abrem até soltar.
 */
const aoArrastar = [];
let arrastando = false;
export const arrasto = { ativo: () => arrastando, comeca: fn => aoArrastar.push(fn) };
if (typeof document !== 'undefined') {
	document.addEventListener('dragstart', () => { arrastando = true; for (const fn of aoArrastar) fn(); }, true);
	const solta = () => { arrastando = false; };
	for (const ev of ['dragend', 'drop', 'pointerup', 'pointerdown']) document.addEventListener(ev, solta, true);
	// a origem saiu da página no meio do arrasto (lista refeita): não vem dragend, mas o mouse volta a andar sem botão
	document.addEventListener('pointermove', e => { if (arrastando && !(e.buttons & 1)) solta(); }, true);
}

const SLOT_MAX = 80;   // maior slot que ainda conta como vizinho a deixar à vista

/**
 * #313: posiciona cada caixa (item + "Equipado") sem nunca cobrir o cursor/slot na horizontal.
 * Ordem: tudo à direita; tudo à esquerda (o item mais perto do cursor); dividir (item do lado com
 * mais espaço, Equipado do outro); estreitar caixas de 2 colunas (Equipado primeiro) e tentar de
 * novo; empilhar (Equipado embaixo do item) no lado com mais espaço. Só sem espaço nenhum encosta
 * na borda, como antes. No slot, cada passo tenta antes com folga de ~1 slot (#314).
 */
export function placeBoxes(tips, x, y, offsetY = 18, rect = null) {
	if (!tips.length) return;
	const vw = window.innerWidth, vh = window.innerHeight, M = 4, G = 6;
	// #314: no slot, primeiro com folga de ~1 slot de cada lado (os vizinhos continuam à vista);
	// se nada couber assim, cada passo tenta de novo com a folga antiga (6 px)
	const near = rect ? { left: rect.left - 6, right: rect.right + 6 } : { left: x - 10, right: x + 14 };
	// a folga é de um slot, não da largura do elemento: numa linha larga a caixa ia parar longe (#1587)
	const room = rect ? Math.min(rect.width, SLOT_MAX) + 12 : 0;
	const anchors = rect ? [{ left: rect.left - room, right: rect.right + room }, near] : [near];
	let a = near, R = 0, L = 0;
	const use = an => { a = an; R = vw - M - a.right; L = a.left - M; };
	use(near);
	// topo da caixa: y + offsetY (o item ao lado do slot passa y = base do slot; monstro/mapa ao lado do elemento, o topo dele)
	const top0 = y + offsetY;
	// cada mousemove recomeça do layout escolhido pela altura (o estreitar não "gruda")
	for (const t of tips) if (t.dataset.base) t.className = t.dataset.base;
	const put = (t, left, top) => {
		const h = t.offsetHeight;
		const tp = top ?? (top0 + h > vh - M ? vh - h - M : top0);
		t.style.left = `${Math.round(Math.max(M, left))}px`;
		t.style.top = `${Math.round(Math.max(M, tp))}px`;
	};
	const span = list => list.reduce((s, t) => s + t.offsetWidth, 0) + G * Math.max(0, list.length - 1);
	const toRight = (list, start) => { let l = start; for (const t of list) { put(t, l); l += t.offsetWidth + G; } };
	const toLeft = (list, end) => { let r = end; for (const t of list) { r -= t.offsetWidth; put(t, r); r -= G; } };
	const attemptAt = () => {
		const W = span(tips);
		if (W <= R) { toRight(tips, a.right); return true; }
		if (W <= L) { toLeft(tips, a.left); return true; }
		if (tips.length < 2) return false;
		const [main, ...rest] = tips;
		const wr = span(rest);
		const first = R >= L ? 'R' : 'L';
		for (const side of [first, first === 'R' ? 'L' : 'R']) {
			const mine = side === 'R' ? R : L, other = side === 'R' ? L : R;
			if (main.offsetWidth > mine || wr > other) continue;
			if (side === 'R') { toRight([main], a.right); toLeft(rest, a.left); }
			else { toLeft([main], a.left); toRight(rest, a.right); }
			return true;
		}
		return false;
	};
	const attempt = () => {
		for (const an of anchors) { use(an); if (attemptAt()) return true; }
		return false;
	};
	if (attempt()) return;
	// O Equipado cede espaço primeiro (estreita; depois vira resumo) e só então o item do hover
	// estreita: texto em 2 colunas -> 2 colunas -> 1 coluna, só no que couber na altura.
	const fits = t => t.offsetHeight <= vh - 2 * M;
	const narrow = t => {
		let ok = t.className;
		while (t.classList.contains('split') || t.classList.contains('wide')) {
			t.classList.remove(t.classList.contains('split') ? 'split' : 'wide');
			if (!fits(t)) continue;
			ok = t.className;
			if (attempt()) return true;
		}
		t.className = ok;
		return false;
	};
	for (const t of tips.slice(1)) if (narrow(t)) return;
	// Equipado em resumo (sem a descrição: painel com atributos, cartas e runas)
	for (const t of tips.slice(1)) {
		t.classList.remove('wide', 'split');
		t.classList.add('brief');
		if (attempt()) return;
	}
	if (narrow(tips[0])) return;
	const colW = Math.max(...tips.map(t => t.offsetWidth));
	const H = tips.reduce((s, t) => s + t.offsetHeight, 0) + G * (tips.length - 1);
	if (tips.length > 1 && colW <= Math.max(R, L) && H <= vh - 2 * M) {
		const right = R >= L;
		let top = top0 + H > vh - M ? vh - H - M : top0;
		for (const t of tips) { put(t, right ? a.right : a.left - t.offsetWidth, top); top += t.offsetHeight + G; }
		return;
	}
	// sem espaço nenhum: item no lado maior, Equipado no outro (pode passar da borda)
	if (R >= L) { toRight([tips[0]], Math.min(a.right, vw - M - tips[0].offsetWidth)); toLeft(tips.slice(1), a.left); }
	else { toLeft([tips[0]], Math.max(a.left, M + tips[0].offsetWidth)); toRight(tips.slice(1), a.right); }
}

export default { placeBoxes };
