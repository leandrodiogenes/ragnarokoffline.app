/**
 * UI/Components/UiTheme/ThemeScroll.js — barra de rolagem do tema desenhada pelo client (#627).
 *
 * Por quê: a barra nativa do Chromium ignora o `cursor: none` do jogo. Em cima dela aparecia o cursor do Windows e,
 * enquanto o jogador arrastava a alça, a página não recebia o movimento: a seta do jogo ficava parada. Também não
 * virava a "mão" dos clicáveis.
 *
 * Como: cada GUIComponent chama ThemeScroll.watch(container). Toda lista que rola com a barra nativa (overflow-y auto ou
 * scroll, inclusive as da barra do jogo trocadas pela opção "Barra de rolagem: Do tema") ganha a classe `ts-on`
 * (UiKit.css deixa a nativa transparente, sem mudar a largura do espaço dela) e uma barra nossa por cima desse espaço,
 * numa camada `.ts-layer` dentro do container da janela. A barra tem a classe `ro-custom-scrollbar`, que o cursor do
 * jogo já trata como clicável (mão). O arrasto usa pointer capture: o movimento continua chegando à página e o cursor
 * do jogo acompanha.
 *
 * Lista dentro de diálogo, menu ou painel sobreposto (z-index acima de 99) usa outra camada, na altura dele: com uma camada
 * só, em 99, a barra ficava escondida atrás de todo `.ui-dialog` (#1149).
 *
 * Fica de fora: lista que também rola na horizontal (a nativa continua), elemento com `data-no-theme-scroll` e barra
 * escondida de propósito (scrollbar-width: none, sem espaço).
 */
import UIScale from 'UI/UIScale.js';

const TICK = 400;            // acompanha conteúdo que cresce, janela redimensionada, aba trocada
const SCAN_GAP = 250;        // no máximo uma varredura por janela a cada 250 ms
const FULL_GAP = 10000;      // janela inteira de novo (ao passar o mouse) no máximo a cada 10 s (#674)
const MAX_DIRTY = 200;       // mudança maior que isso: percorre a janela inteira de uma vez
const BASE_Z = 99;           // z-index da .ts-layer no UiKit.css
const watched = new Set();   // estados por container

function scaleOf(el) {
	try { return UIScale.ofElement(el) || 1; } catch { return 1; }
}

function isScroller(el) {
	if (el.classList.contains('ts-bar') || el.classList.contains('ts-layer') || el.closest('.ts-layer')) return false;
	if (el.hasAttribute('data-no-theme-scroll')) return false;
	// estilo antes de medir (#703): a maioria não rola e assim não paga layout
	const cs = getComputedStyle(el);
	if (cs.overflowY !== 'auto' && cs.overflowY !== 'scroll') return false;
	if (el.scrollHeight <= el.clientHeight + 1) return false;
	if (el.scrollWidth > el.clientWidth + 1 && (cs.overflowX === 'auto' || cs.overflowX === 'scroll')) return false;
	return true;
}

/** Largura do espaço da barra nativa (0 = sem barra). */
function gutterOf(el) {
	const cs = getComputedStyle(el);
	return el.offsetWidth - el.clientWidth - (parseFloat(cs.borderLeftWidth) || 0) - (parseFloat(cs.borderRightWidth) || 0);
}

function makeBar(st, el) {
	const bar = document.createElement('div');
	bar.className = 'ts-bar ro-custom-scrollbar';
	const thumb = document.createElement('div');
	thumb.className = 'ts-thumb';
	bar.append(thumb);
	const b = { el, bar, thumb, drag: null, z: depthOf(st, el) };
	layerOf(st, b.z).append(bar);
	// a barra mora fora do diálogo/menu da lista: o clique nela não pode contar como "clicou fora"
	bar.addEventListener('click', e => e.stopPropagation());

	thumb.addEventListener('pointerdown', e => {
		if (e.button !== 0) return;
		e.preventDefault();
		e.stopPropagation();
		b.drag = { y: e.clientY, top: el.scrollTop };
		bar.classList.add('drag');
		try { thumb.setPointerCapture(e.pointerId); } catch { /* sem captura: segue sem ela */ }
	});
	thumb.addEventListener('pointermove', e => {
		if (!b.drag) return;
		const track = bar.clientHeight, th = thumb.offsetHeight, max = el.scrollHeight - el.clientHeight;
		if (track <= th || max <= 0) return;
		const dy = (e.clientY - b.drag.y) / scaleOf(bar);
		el.scrollTop = b.drag.top + dy * max / (track - th);
	});
	const stop = e => {
		if (!b.drag) return;
		b.drag = null;
		bar.classList.remove('drag');
		try { thumb.releasePointerCapture(e.pointerId); } catch { /* já solta */ }
	};
	thumb.addEventListener('pointerup', stop);
	thumb.addEventListener('pointercancel', stop);
	thumb.addEventListener('lostpointercapture', stop);

	// clique no trilho: uma página para o lado do clique
	bar.addEventListener('pointerdown', e => {
		if (e.target !== bar || e.button !== 0) return;
		e.preventDefault();
		e.stopPropagation();
		const r = thumb.getBoundingClientRect();
		el.scrollTop += (e.clientY < r.top ? -1 : 1) * el.clientHeight * 0.9;
	});

	// roda em cima da barra: passa para a lista (que pode ter rolagem própria por linha)
	bar.addEventListener('wheel', e => {
		e.preventDefault();
		e.stopPropagation();
		const fwd = new WheelEvent('wheel', {
			deltaX: e.deltaX, deltaY: e.deltaY, deltaMode: e.deltaMode, clientX: e.clientX, clientY: e.clientY,
			bubbles: true, cancelable: true, composed: true
		});
		if (el.dispatchEvent(fwd)) el.scrollTop += e.deltaY * (e.deltaMode === 1 ? 20 : e.deltaMode === 2 ? el.clientHeight : 1);
	}, { passive: false });

	return b;
}

/** Altura da camada: 99, ou a do diálogo/menu em volta da lista quando ele passa disso (empate: a camada vem depois e ganha). */
function depthOf(st, el) {
	let z = BASE_Z;
	for (let n = el; n && n !== st.root; n = n.parentElement) z = Math.max(z, parseInt(getComputedStyle(n).zIndex, 10) || 0);
	return z;
}

function layerOf(st, z) {
	let layer = st.layers.get(z);
	if (!layer || !layer.isConnected) {
		layer = document.createElement('div');
		layer.className = 'ts-layer';
		if (z > BASE_Z) layer.style.zIndex = z;
		st.root.append(layer);
		st.layers.set(z, layer);
	}
	return layer;
}

function drop(st, b) {
	b.bar.remove();
	b.el.classList.remove('ts-on');
	st.bars.delete(b.el);
}

/** Posição e tamanho da barra sobre o espaço da nativa. */
function place(st, b) {
	const { el, bar, thumb } = b;
	if (!el.isConnected || !st.root.contains(el) || !isScroller(el)) { drop(st, b); return; }
	const r = el.getBoundingClientRect();
	const g = gutterOf(el);
	if (!r.height || g <= 0 || (el.checkVisibility && !el.checkVisibility())) { bar.hidden = true; return; }
	const layer = layerOf(st, b.z), s = scaleOf(layer), lr = layer.getBoundingClientRect();
	const cs = getComputedStyle(el);
	const bt = parseFloat(cs.borderTopWidth) || 0, br = parseFloat(cs.borderRightWidth) || 0, bb = parseFloat(cs.borderBottomWidth) || 0;
	const left = (r.right - lr.left) / s - br - g, top = (r.top - lr.top) / s + bt;
	const h = el.clientHeight || (r.height / s - bt - bb);
	// coberta por outra coisa da janela (diálogo, menu): some
	const cx = lr.left + (left + g / 2) * s, cy = lr.top + (top + h / 2) * s;
	const hit = (st.shadow.elementsFromPoint?.(cx, cy) || []).find(n => !n.closest?.('.ts-layer'));
	if (hit && hit !== el && !el.contains(hit)) { bar.hidden = true; return; }
	bar.hidden = false;
	bar.style.left = `${left}px`;
	bar.style.top = `${top}px`;
	bar.style.width = `${g}px`;
	bar.style.height = `${h}px`;
	const sh = el.scrollHeight, ch = el.clientHeight, max = sh - ch;
	const th = Math.max(18, Math.round(h * ch / sh));
	thumb.style.height = `${th}px`;
	thumb.style.top = `${max > 0 ? Math.round((h - th) * el.scrollTop / max) : 0}px`;
}

/** Lista que pode rolar pelo estilo (overflow-y auto/scroll), sem medir nada: só estilo, nunca layout. */
function rollsByStyle(el) {
	if (el.classList.contains('ts-bar') || el.hasAttribute('data-no-theme-scroll')) return false;
	const oy = getComputedStyle(el).overflowY;
	return oy === 'auto' || oy === 'scroll';
}

/** Junta em st.cands as listas que podem rolar dentro de `from` (ele incluído). */
function collect(st, from) {
	// Não desce em content-visibility auto/hidden (#703): ler estilo ou medida lá dentro força o navegador a montar o
	// trecho pulado, um por elemento (Álbum com 1.548 cartas: 12 s parado). O próprio elemento ainda é conferido.
	const stack = [from];
	while (stack.length) {
		const el = stack.pop();
		if (el.classList.contains('ts-layer')) continue;
		const cs = getComputedStyle(el);
		if ((cs.overflowY === 'auto' || cs.overflowY === 'scroll') && rollsByStyle(el)) st.cands.add(el);
		if (cs.contentVisibility === 'auto' || cs.contentVisibility === 'hidden') continue;
		for (let c = el.lastElementChild; c; c = c.previousElementSibling) stack.push(c);
	}
}

/**
 * Varredura (#674): só o trecho que mudou (nós acrescentados, elemento com classe/estilo/hidden novo) procura listas
 * novas; as já conhecidas (st.cands) são conferidas a cada vez, porque crescem sem mudar de estilo. A janela inteira só
 * é percorrida ao ligar, quando a mudança é grande e, no máximo a cada FULL_GAP, ao passar o mouse (pega troca de
 * estilo vinda de fora da janela, como o tema).
 */
function scan(st) {
	st.lastScan = Date.now();
	st.pending = 0;
	// fora da página o estilo vem vazio: a varredura completa espera a janela entrar (tick marca de novo ao abrir)
	if (!st.root.isConnected) { st.full = true; st.dirty.clear(); return; }
	const dirty = st.dirty;
	st.dirty = new Set();
	if (st.full || dirty.size > MAX_DIRTY) {
		st.full = false;
		st.lastFull = st.lastScan;
		for (const c of [...st.root.children]) collect(st, c);
	} else {
		for (const el of dirty) {
			if (!el.isConnected || !st.root.contains(el)) continue;
			// já coberto por um ancestral que também mudou
			let up = el.parentElement, covered = false;
			while (up && up !== st.root && !covered) { covered = dirty.has(up); up = up.parentElement; }
			if (!covered) collect(st, el);
		}
	}
	for (const el of [...st.cands]) {
		if (!el.isConnected || !st.root.contains(el) || !rollsByStyle(el)) { st.cands.delete(el); continue; }
		if (st.bars.has(el) || !isScroller(el) || gutterOf(el) <= 0) continue;
		el.classList.add('ts-on');
		st.bars.set(el, makeBar(st, el));
	}
	for (const b of [...st.bars.values()]) place(st, b);
}

function queue(st) {
	if (st.pending) return;
	const wait = Math.max(0, SCAN_GAP - (Date.now() - st.lastScan));
	st.pending = setTimeout(() => scan(st), wait);
}

function tick() {
	for (const st of [...watched]) {
		// janela que acabou de abrir (ou voltar): a varredura completa (#674)
		const on = st.root.isConnected;
		if (on && !st.wasOn) { st.full = true; queue(st); }
		st.wasOn = on;
		if (!st.bars.size || !on) continue;
		for (const b of [...st.bars.values()]) place(st, b);
	}
}

const noTsOn = v => String(v || '').split(/\s+/).filter(c => c && c !== 'ts-on').join(' ');

const ThemeScroll = {
	/** Liga a barra do tema nas listas dentro de `root` (o container da janela, dentro do shadow root). */
	watch(root) {
		if (!root || root._themeScroll) return;
		const st = { root, shadow: root.getRootNode(), bars: new Map(), cands: new Set(), dirty: new Set(), full: true, layers: new Map(), pending: 0, lastScan: 0, lastFull: 0 };
		root._themeScroll = st;
		watched.add(st);
		new MutationObserver(muts => {
			let any = false;
			for (const m of muts) {
				if (m.target.closest?.('.ts-layer')) continue;
				if (m.type === 'childList') {
					// nó acrescentado pode ser (ou conter) lista nova; o que sai é podado na conferência
					for (const n of m.addedNodes) if (n.nodeType === 1 && !n.classList.contains('ts-layer')) st.dirty.add(n);
					any = true;   // conteúdo mudou: as listas conhecidas podem ter passado a rolar
				} else if (m.attributeName === 'class' && noTsOn(m.oldValue) === noTsOn(m.target.getAttribute('class'))) {
					continue;     // só o nosso ts-on
				} else {
					st.dirty.add(m.target);
					any = true;
				}
			}
			if (any) queue(st);
		}).observe(root, { childList: true, subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ['class', 'style', 'hidden'] });
		root.addEventListener('scroll', e => { const b = st.bars.get(e.target); if (b) place(st, b); }, true);
		root.addEventListener('pointerover', () => {
			const now = Date.now();
			if (now - st.lastFull > FULL_GAP) st.full = true;
			if (st.full || now - st.lastScan > 1000) queue(st);
		});
		queue(st);
		if (watched.size === 1) setInterval(tick, TICK);
	}
};

export default ThemeScroll;
