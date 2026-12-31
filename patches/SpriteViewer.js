/**
 * Visualizador de sprites: animações, rotação (setas, arrastar ou lista de direção), zoom, quadro a quadro e folha com "Salvar imagem".
 * Usado pelo Bestiário (MobSprite.js), pelo Legado (CharSprite.js) e pela janela Caixas (visual do item vestido, #913). A janela soma `viewerCss` ao CSS dela.
 * O `viewerCss` traz a própria regra de `[hidden]`: não depende de a janela ter uma (sem ela o visualizador não fechava, #913).
 * `pixelTools()`: os interruptores "Grade de pixels" e "Contorno do sprite" (a escolha é a mesma em todas as janelas) para pôr no `extra` do open;
 * a fonte lê `grid()` e `bounds()` a cada quadro e desenha com `paintGrid` / `paintBounds` (ItemVisual e MobSprite usam).
 * Fonte: { actions: [nome], frames(ação, direção) -> { count, delay }, draw(canvas, { action, direction, time, zoom, play }), sheet(canvas) }
 */
import { el } from 'UI/Components/CacadasWindow/CacadasShared.js';

export const viewerCss = `.sv[hidden],.sv [hidden]{display:none!important}
.sv{position:absolute;inset:0;z-index:110;display:flex;align-items:center;justify-content:center;background:var(--ui-scrim);padding:12px}
.sv-box{display:flex;flex-direction:column;width:min(960px,100%);height:100%;padding:12px 14px;background:var(--ui-bg);color:var(--ui-tx);border:1px solid var(--ui-line-2);border-radius:var(--ui-r-lg);box-shadow:var(--ui-shadow)}
.sv h3{display:flex;justify-content:space-between;align-items:center;gap:12px;margin:0 0 8px;font:var(--ui-title-font)}
.sv-extra:empty{display:none}.sv-extra{display:flex;flex-wrap:wrap;gap:6px 14px;align-items:center;margin-bottom:8px;color:var(--ui-tx-2)}
.sv-acts,.sv-turn{display:flex;flex-wrap:wrap;gap:6px;align-items:center}.sv-turn{justify-content:center;padding-top:8px}.sv-turn span{color:var(--ui-tx-2)}.sv .on{background:var(--ui-ac-soft);border-color:var(--ui-ac-line);color:var(--ui-ac)}
.sv-stage{flex:1;min-height:0;width:100%;margin-top:8px;object-fit:contain;background:radial-gradient(var(--ui-tile-h),var(--ui-panel));border-radius:min(6px, var(--ui-r-max, 99px));cursor:grab}
.sv-sheet{flex:1;min-height:0;margin-top:8px;overflow:auto;background:#fff;border-radius:6px;text-align:center}.sv-sheet canvas{display:block;max-width:100%;margin:auto}
.sv-frames{display:flex;align-items:center;gap:8px;padding-top:8px}.sv-frame{flex:1;padding:0;accent-color:var(--ui-ac);cursor:pointer}.sv-frame-text{min-width:105px;text-align:right;font-variant-numeric:tabular-nums}`;

/** Direções do ACT (0 = de frente, sentido anti-horário visto de cima). */
const DIRS = ['Sul (frente)', 'Sudoeste', 'Oeste', 'Noroeste', 'Norte (costas)', 'Nordeste', 'Leste', 'Sudeste'];

const HTML = `<div class="sv-box"><h3><span class="sv-title"></span><span><button class="sv-save" title="Salva a folha como PNG">Salvar imagem</button> <button class="sv-close">Fechar</button></span></h3><div class="sv-extra"></div><div class="sv-acts"></div>
<canvas class="sv-stage" width="760" height="460" title="Arraste para girar; roda do mouse para o zoom"></canvas><div class="sv-sheet"><canvas></canvas></div>
<div class="sv-frames"><button class="sv-prev" title="Quadro anterior">‹</button><input class="sv-frame" type="range" min="0" max="0" value="0" title="Arraste para ver quadro a quadro"><button class="sv-next" title="Próximo quadro">›</button><span class="sv-frame-text"></span></div>
<div class="sv-turn"><button class="sv-left" title="Girar para a esquerda">↺</button><button class="sv-spin">Girar sozinho</button><button class="sv-right" title="Girar para a direita">↻</button><span class="ui-select"><select class="sv-dir" title="Direção">${DIRS.map((d, i) => `<option value="${i}">${d}</option>`).join('')}</select></span><button class="sv-play">Pausar</button><span>Arraste para girar, roda do mouse para o zoom</span></div></div>`;

/** Cria o visualizador dentro de `parent`. `fail(texto)` mostra um erro na janela.
 *  `pan` (#919): a roda dá zoom no ponto do cursor, arrastar com o botão do meio move a imagem, dois dedos dão zoom e movem
 *  (pinça) e o clique duplo volta ao enquadramento. Arrastar com o botão esquerdo (ou um dedo) gira, com ou sem `pan`.
 *  A fonte recebe `view.panX/panY` (pixels do canvas) junto com `view.zoom`.
 *  `fit` (#1046): o palco tem o tamanho do lugar em que está (embutido numa aba), em vez de 760×460 com faixas vazias em volta. */
export function createViewer(parent, fail, { pan = false, fit = false } = {}) {
	const box = el('div', 'sv'), $ = sel => box.querySelector(sel);
	let view = null;   // { source, sheetLock, action, direction, spin, play, zoom, panX, panY, time, at, turned, sheet }
	// "Girar sozinho" lembrado entre aberturas (#1001); só o clique no botão grava (girar à mão para só nesta abertura)
	const SPIN_KEY = 'SpriteViewer.girar';
	const spinSaved = () => { try { return localStorage.getItem(SPIN_KEY) === '1'; } catch { return false; } };
	box.hidden = true;
	box.innerHTML = HTML;
	parent.append(box);

	function paint() {
		const { source, sheet } = view, acts = $('.sv-acts'), button = (text, click, on) => { const b = el('button', on ? 'on' : '', text); b.addEventListener('click', click); return b; };
		$('.sv-stage').hidden = sheet;
		$('.sv-sheet').hidden = $('.sv-save').hidden = !sheet;
		$('.sv-turn').hidden = $('.sv-frames').hidden = sheet || !source;
		$('.sv-spin').classList.toggle('on', view.spin);
		$('.sv-play').textContent = view.play ? 'Pausar' : 'Continuar';
		if (!source) { acts.replaceChildren(el('span', '', source === null ? view.missing : 'Carregando a imagem…')); return; }
		const all = button(view.sheetLock ? `Folha de sprites (${view.sheetLock})` : 'Folha de sprites', () => { view.sheet = true; paint(); source.sheet($('.sv-sheet canvas')); }, sheet);
		all.disabled = !!view.sheetLock;
		all.title = 'Todos os quadros, de frente e de costas';
		acts.replaceChildren(...source.actions.map((name, i) => button(name, () => { Object.assign(view, { action: i, sheet: false, time: 0 }); paint(); }, !sheet && view.action === i)), all);
	}
	/** Para a animação e mostra um quadro; passa do fim para o começo e vice-versa. */
	function show(n) {
		if (!view?.source) return;
		const { count, delay } = view.source.frames(view.action, view.direction);
		if (!count) return;
		view.play = false;
		view.time = ((n % count + count) % count + 0.5) * delay;   // meio do quadro: sem erro de arredondamento
		$('.sv-play').textContent = 'Continuar';
	}
	const turn = n => { if (view) { view.direction = (view.direction + n + 8) % 8; view.spin = false; $('.sv-spin').classList.remove('on'); } };
	const stage = $('.sv-stage'), slider = $('.sv-frame');
	if (fit) new ResizeObserver(([entry]) => {
		const { width, height } = entry.contentRect, k = Math.min(2, globalThis.devicePixelRatio || 1), w = Math.round(width * k), h = Math.round(height * k);
		if (w > 0 && h > 0 && (w !== stage.width || h !== stage.height)) { stage.width = w; stage.height = h; }
	}).observe(stage);
	slider.addEventListener('input', () => show(+slider.value));
	slider.addEventListener('keydown', event => { if (event.key !== 'Escape') event.stopPropagation(); });   // setas não andam com o personagem
	$('.sv-prev').addEventListener('click', () => show(+slider.value - 1));
	$('.sv-next').addEventListener('click', () => show(+slider.value + 1));
	$('.sv-close').addEventListener('click', () => api.close());
	$('.sv-left').addEventListener('click', () => turn(1));
	$('.sv-right').addEventListener('click', () => turn(-1));
	const dir = $('.sv-dir');
	dir.addEventListener('change', () => { if (view) { view.direction = +dir.value; view.spin = false; $('.sv-spin').classList.remove('on'); } });
	dir.addEventListener('keydown', event => { if (event.key !== 'Escape') event.stopPropagation(); });   // setas não andam com o personagem
	$('.sv-spin').addEventListener('click', event => {
		view.spin = !view.spin;
		event.target.classList.toggle('on', view.spin);
		try { if (view.spin) localStorage.setItem(SPIN_KEY, '1'); else localStorage.removeItem(SPIN_KEY); } catch { /* cheio */ }
	});
	$('.sv-play').addEventListener('click', event => { view.play = !view.play; event.target.textContent = view.play ? 'Pausar' : 'Continuar'; });
	/** Ponto da tela -> pixel do canvas (o canvas é ajustado com object-fit: contain). */
	const toCanvas = (x, y) => {
		const r = stage.getBoundingClientRect(), k = Math.min(r.width / stage.width, r.height / stage.height) || 1;
		return [(x - r.left - (r.width - stage.width * k) / 2) / k, (y - r.top - (r.height - stage.height * k) / 2) / k, k];
	};
	/** Zoom para `z`, mantendo parado o ponto do canvas (px, py). */
	const zoomAt = (z, px, py) => {
		if (!view) return;
		z = Math.max(0.4, Math.min(16, z));
		const dx = px - stage.width / 2, dy = py - stage.height / 2, f = z / view.zoom;
		view.panX = dx - (dx - view.panX) * f;
		view.panY = dy - (dy - view.panY) * f;
		view.zoom = z;
	};
	stage.addEventListener('wheel', event => {
		event.preventDefault(); event.stopPropagation();
		if (!view) return;
		const step = event.deltaY < 0 ? 1.15 : 1 / 1.15;
		if (!pan) { view.zoom = Math.max(0.4, Math.min(4, view.zoom * step)); return; }
		const [px, py] = toCanvas(event.clientX, event.clientY);
		zoomAt(view.zoom * step, px, py);
	}, { passive: false });
	if (pan) {
		// Botão esquerdo (ou um dedo) gira, como sempre; botão do meio move; dois dedos dão zoom e movem (pinça).
		stage.style.touchAction = 'none';   // o dedo não rola a página nem chega ao mapa
		stage.title = 'Arraste para girar; botão do meio arrasta para mover; roda do mouse (ou dois dedos) para o zoom no ponto; clique duplo volta ao início';
		$('.sv-turn > span:last-child').textContent = 'Arraste para girar, botão do meio move, roda dá zoom no cursor, clique duplo volta';
		const pts = new Map();   // ponteiro -> { x, y, mode: 'turn' | 'pan', turnX }
		let pinch = 0, mid = null;
		const both = () => { const [a, b] = [...pts.values()]; return [Math.hypot(a.x - b.x, a.y - b.y), (a.x + b.x) / 2, (a.y + b.y) / 2]; };
		stage.addEventListener('mousedown', event => { if (event.button === 1) event.preventDefault(); });   // sem a rolagem automática do navegador
		stage.addEventListener('pointerdown', event => {
			const mouse = event.pointerType === 'mouse';
			if (mouse && event.button !== 0 && event.button !== 1) return;
			event.preventDefault(); event.stopPropagation();
			stage.setPointerCapture?.(event.pointerId);
			pts.set(event.pointerId, { x: event.clientX, y: event.clientY, turnX: event.clientX, mode: mouse && event.button === 1 ? 'pan' : 'turn' });
			if (pts.size === 2) { const [d, mx, my] = both(); pinch = d; mid = [mx, my]; }
		});
		stage.addEventListener('pointermove', event => {
			const p = pts.get(event.pointerId);
			if (!p || !view) return;
			const k = toCanvas(0, 0)[2], x = event.clientX, y = event.clientY;
			if (pts.size >= 2) {   // pinça: zoom no meio dos dedos e move com eles
				Object.assign(p, { x, y });
				const [d, mx, my] = both();
				if (mid) { view.panX += (mx - mid[0]) / k; view.panY += (my - mid[1]) / k; }
				if (pinch > 0 && d > 0) { const [px, py] = toCanvas(mx, my); zoomAt(view.zoom * d / pinch, px, py); }
				pinch = d; mid = [mx, my];
				return;
			}
			if (p.mode === 'pan') { view.panX += (x - p.x) / k; view.panY += (y - p.y) / k; }
			else if (Math.abs(x - p.turnX) >= 35) { turn(x > p.turnX ? -1 : 1); p.turnX = x; }
			Object.assign(p, { x, y });
		});
		const lift = event => { pts.delete(event.pointerId); if (pts.size < 2) { pinch = 0; mid = null; } };
		stage.addEventListener('pointerup', lift);
		stage.addEventListener('pointercancel', lift);
		stage.addEventListener('auxclick', event => { if (event.button === 1) event.preventDefault(); });
		stage.addEventListener('dblclick', event => { event.preventDefault(); if (view) Object.assign(view, { zoom: 1, panX: 0, panY: 0 }); });
	}
	if (!pan) stage.addEventListener('mousedown', event => {
		event.preventDefault(); event.stopImmediatePropagation();
		let x = event.clientX;
		const move = ev => { if (Math.abs(ev.clientX - x) >= 35) { turn(ev.clientX > x ? -1 : 1); x = ev.clientX; } };
		const up = () => { document.removeEventListener('mousemove', move, true); document.removeEventListener('mouseup', up, true); };
		document.addEventListener('mousemove', move, true); document.addEventListener('mouseup', up, true);
	});
	$('.sv-save').addEventListener('click', () => $('.sv-sheet canvas').toBlob(blob => {
		if (!blob) { fail('Não consegui gerar a imagem.'); return; }
		const link = el('a'), url = URL.createObjectURL(blob);
		link.href = url;
		link.download = `${$('.sv-title').textContent.replace(/[^\p{L}\p{N} _-]/gu, '') || 'sprite'} - folha de sprites.png`;
		link.click();
		setTimeout(() => URL.revokeObjectURL(url), 60000);
	}));

	const api = {
		get active() { return !!view; },
		/** `loading`: Promise da fonte, ou de null se não há imagem. `extra`: elementos acima dos botões; `sheetLock`: motivo da folha bloqueada; `action`: animação inicial.
		 *  `keep` (#919): troca só a fonte (outra classe, outro sexo) mantendo ação, direção, pausa, quadro, zoom, posição e a folha aberta. */
		async open(title, loading, { extra = [], sheetLock = '', missing = 'Sem imagem em sprite.', action = 0, keep = false } = {}) {
			const prev = keep && view ? view : null;
			const mine = view = { source: undefined, sheetLock, missing, action, direction: 0, spin: spinSaved(), play: true, zoom: 1, panX: 0, panY: 0, time: 0, at: Date.now(), turned: 0, sheet: false };
			if (prev) for (const k of ['action', 'direction', 'spin', 'play', 'zoom', 'panX', 'panY', 'time', 'sheet']) mine[k] = prev[k];
			$('.sv-title').textContent = title;
			$('.sv-extra').replaceChildren(...extra);
			stage.getContext('2d').clearRect(0, 0, stage.width, stage.height);
			box.hidden = false;
			paint();
			const source = await loading;
			if (view !== mine) return;
			view.source = source;
			paint();
			if (view.sheet && source) source.sheet($('.sv-sheet canvas'));
		},
		/** Redesenha a folha de sprites aberta (a fonte mudou o que desenha, ex.: "Só o item"). A prévia já redesenha a cada quadro. */
		refresh() { if (view?.sheet && view.source) view.source.sheet($('.sv-sheet canvas')); },
		close() { view = null; box.hidden = true; },
		/** Troca a animação por código, do primeiro quadro (#1224). `play`: tira da pausa. */
		pose(action, play = false) {
			if (!view) return;
			Object.assign(view, { action, sheet: false, time: 0, at: Date.now() }, play ? { play } : {});
			paint();
		},
		/** Chamado a cada quadro da tela. */
		render(now = Date.now()) {
			if (!view?.source || view.sheet) return;
			if (view.play) view.time += now - view.at;
			view.at = now;
			if (view.spin && now - view.turned > 700) { view.direction = (view.direction + 1) % 8; view.turned = now; }
			view.source.draw(stage, view);
			const { count, delay } = view.source.frames(view.action, view.direction), frame = count ? Math.floor(view.time / delay) % count : 0;
			if (+dir.value !== view.direction) dir.value = view.direction;
			slider.max = Math.max(0, count - 1);
			slider.value = frame;
			$('.sv-frame-text').textContent = `Quadro ${frame + (count ? 1 : 0)} de ${count}`;
		}
	};
	return api;
}

/** Grade de pixels (#919): ladrilhos de 1×1 no mesmo espaço em que o sprite é desenhado, então cada ladrilho é exatamente um
 *  pixel do sprite em qualquer zoom. Cores dos tokens do tema (--ui-panel / --ui-bg), lidas do canvas. */
const gridCache = { key: '', pattern: null };
export function paintGrid(ctx, canvas, scale, cx, cy) {
	const cs = getComputedStyle(canvas);
	const a = cs.getPropertyValue('--ui-panel').trim(), b = cs.getPropertyValue('--ui-bg').trim();
	if (!a || !b) return;
	if (gridCache.key !== `${a}|${b}`) {
		const tile = document.createElement('canvas');
		tile.width = tile.height = 2;
		const t = tile.getContext('2d');
		t.fillStyle = a; t.fillRect(0, 0, 2, 2);
		t.fillStyle = b; t.fillRect(1, 0, 1, 1); t.fillRect(0, 1, 1, 1);
		gridCache.key = `${a}|${b}`;
		gridCache.pattern = ctx.createPattern(tile, 'repeat');
	}
	const hw = canvas.width / 2 / scale + 2, hh = canvas.height / 2 / scale + 2;
	ctx.save();
	ctx.imageSmoothingEnabled = false;
	ctx.fillStyle = gridCache.pattern;
	ctx.fillRect(Math.floor(cx - hw), Math.floor(cy - hh), Math.ceil(hw * 2) + 2, Math.ceil(hh * 2) + 2);
	ctx.restore();
}
/** Contorno do sprite (#919): o retângulo de cada quadro do .spr, do tamanho que está no arquivo (transparência incluída), com "L × A px".
 *  rects: [{ m: matriz do canvas ao desenhar, sw, sh: tamanho no arquivo, dx, dy, dw, dh: onde foi desenhado }]. Cor --ui-ac. */
export function paintBounds(ctx, canvas, rects) {
	if (!rects.length) return;
	const color = getComputedStyle(canvas).getPropertyValue('--ui-ac').trim() || 'currentColor';
	ctx.save();
	ctx.setTransform(1, 0, 0, 1, 0, 0);
	ctx.strokeStyle = color;
	ctx.fillStyle = color;
	ctx.lineWidth = 1;
	ctx.font = '11px sans-serif';
	ctx.textBaseline = 'bottom';
	for (const { m, sw, sh, dx, dy, dw, dh } of rects) {
		const pt = (x, y) => [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f];
		const c = [pt(dx, dy), pt(dx + dw, dy), pt(dx + dw, dy + dh), pt(dx, dy + dh)];
		ctx.beginPath();
		ctx.moveTo(c[0][0], c[0][1]);
		for (let i = 1; i < 4; i++) ctx.lineTo(c[i][0], c[i][1]);
		ctx.closePath();
		ctx.stroke();
		const top = Math.min(...c.map(q => q[1])), left = Math.min(...c.map(q => q[0]));
		ctx.fillText(`${Math.round(sw)} × ${Math.round(sh)} px`, Math.max(2, left), Math.max(12, top - 3));
	}
	ctx.restore();
}

// Ligar/desligar não reabre o visualizador: quem desenha lê a cada quadro. As chaves são as do ItemVisual, onde as opções nasceram.
const PIXEL = {
	grid: ['ItemVisual.grade', 'Grade de pixels', 'Fundo em ladrilhos: cada ladrilho é um pixel do sprite (acompanha o zoom da roda do mouse)'],
	bounds: ['ItemVisual.contorno', 'Contorno do sprite', 'Borda fina no quadro do .spr que está sendo desenhado, do tamanho que está no arquivo (com a parte transparente), com a largura e a altura em pixels'],
};
const pixelOn = Object.fromEntries(Object.entries(PIXEL).map(([k, [key]]) => { try { return [k, localStorage.getItem(key) === '1']; } catch { return [k, false]; } }));
export function pixelTools() {
	const make = k => {
		const [key, text, title] = PIXEL[k], lab = el('label', 'ui-switch iv-only');
		lab.title = title;
		lab.innerHTML = `<input type="checkbox"${pixelOn[k] ? ' checked' : ''}><i></i>${text}`;
		lab.firstChild.addEventListener('change', e => {
			pixelOn[k] = e.target.checked;
			try { if (pixelOn[k]) localStorage.setItem(key, '1'); else localStorage.removeItem(key); } catch { /* cheio */ }
		});
		return lab;
	};
	return { switches: [make('grid'), make('bounds')], grid: () => pixelOn.grid, bounds: () => pixelOn.bounds };
}

/** Folha: linhas { title, count, box, draw(ctx, i) } sobre fundo branco, reduzidas para caberem 8 por linha.
 *  `bg: null` = fundo transparente (folha em PNG do pacote do item, #980). */
export function paintSheet(canvas, list, { bg = '#fff' } = {}) {
	const GAP = 10, TITLE = 26, WIDTH = 900, rows = [];
	for (const { title, count, box, draw } of list) {
		const scale = Math.min(1, ((WIDTH - GAP) / 8 - GAP - 1) / (box.x2 - box.x1)), w = Math.ceil((box.x2 - box.x1) * scale) + GAP, h = Math.ceil((box.y2 - box.y1) * scale) + GAP, fit = Math.max(1, Math.floor((WIDTH - GAP) / w));
		for (let i = 0; i < count; i += fit) rows.push({ title: i ? '' : title, from: i, to: Math.min(count, i + fit), box, scale, w, h, draw });
	}
	canvas.width = Math.max(WIDTH, ...rows.map(r => r.w + GAP));
	canvas.height = rows.reduce((s, r) => s + r.h + (r.title ? TITLE : 0), GAP);
	const ctx = canvas.getContext('2d');
	if (bg) {
		ctx.fillStyle = bg;
		ctx.fillRect(0, 0, canvas.width, canvas.height);
	}
	let y = GAP / 2;
	for (const r of rows) {
		if (r.title) {
			ctx.fillStyle = '#2c3a1f'; ctx.fillRect(0, y, canvas.width, TITLE - 6);
			ctx.fillStyle = '#e6f7cf'; ctx.font = 'bold 13px Arial'; ctx.fillText(r.title, 10, y + 15);
			y += TITLE;
		}
		for (let i = r.from; i < r.to; i++) { ctx.save(); ctx.translate(GAP + (i - r.from) * r.w, y); ctx.scale(r.scale, r.scale); ctx.translate(-r.box.x1, -r.box.y1); r.draw(ctx, i); ctx.restore(); }
		y += r.h;
	}
}
