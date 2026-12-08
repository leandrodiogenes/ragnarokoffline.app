/**
 * Aba Tabuleiro do Legado (DEC-22). Protocolo, coordenadas e layout em third-party/midgard/files/src/map/midgard/board.hpp.
 * As contas e as regras são do servidor (btry); aqui só se desenha, arrasta e confere se a peça cabe.
 */
import { el } from 'UI/Components/CacadasWindow/CacadasShared.js';

const REGIONS = [['Ataque', '#c96a5c'], ['Vida', '#6fb36f'], ['Defesa', '#6b93cf'], ['Precisão', '#d1a94e']];
/** Mesma ordem das duplas em board.cpp. */
const PAIRS = [v => `HP máximo +${v}%`, v => `dano mágico +${v}%`, v => `ATK e MATK +${v}`, v => `cura +${v}%`, v => `dano à distância +${v}%`, v => `dano crítico +${v}%`, v => `todos os atributos +${v}`, v => `velocidade de ataque +${v}%`, v => `SP máximo +${v}%`];
const EDGE = [v => `dano +${v}%`, v => `HP máximo +${v}%`, v => `dano recebido -${v}%`, v => `velocidade de ataque +${v}%`];
const MID = 5, A = 97;   // núcleo no texto do layout; 'a'
const DRAG = 6;          // pixels até um clique virar arraste

const fmt = n => Number(n).toLocaleString('pt-BR');
const color = path => `hsl(${path * 47 % 360} 45% 62%)`;
export const decode = text => text === '-' ? [] : text.match(/.{5}/g).map(t => ({ path: t.charCodeAt(0) - A, size: +t[1], turn: +t[2], x: t.charCodeAt(3) - A - MID, y: t.charCodeAt(4) - A - MID }));
export const encode = list => list.map(p => String.fromCharCode(A + p.path) + p.size + p.turn + String.fromCharCode(A + MID + p.x, A + MID + p.y)).join('') || '-';
/** Casas da peça com a primeira em 0,0; igual ao cell() do servidor. */
export function shapeOf(shape, size, turn) {
	return shape.slice(0, size).map(([cx, cy]) => {
		let x = cx - shape[0][0], y = cy - shape[0][1];
		if (turn & 4) x = -x;
		for (let t = turn & 3; t > 0; t--) [x, y] = [-y, x];
		return [x + 0, y + 0];
	});
}

const HTML = `<div class="tb-left"><div class="tb-grid"></div><div class="tb-hint">Arraste a peça ou clique para pegar e clique para soltar. Com ela na mão: <b>roda do mouse</b> ou <b>R</b> gira, <b>botão direito</b> ou <b>F</b> espelha, <b>Esc</b> devolve. Solte fora do tabuleiro para guardar.</div></div>
<div class="tb-side"><div class="tb-tools"><button class="tb-save">Salvar</button><button class="tb-undo">Desfazer</button><button class="tb-clear">Esvaziar</button><select class="tb-auto" title="O jogo sugere um encaixe; você ainda precisa salvar"><option value="">Montar para mim…</option><option value="4">Equilibrado</option></select><select class="tb-copy" title="Traz o tabuleiro de outro personagem; você ainda precisa salvar"></select></div>
<h4>Peças para colocar</h4><div class="tb-tray"></div><h4>Bônus deste personagem</h4><div class="tb-bonus"></div><h4>Duplas: encoste uma na outra</h4><div class="tb-pairs"></div><small class="tb-grow"></small></div>`;

/** hooks: request(linha), chars() -> [{ id, name }], nameOf(caminho), say(texto, tom) */
export function createBoard(parent, { request, chars, nameOf, say }) {
	parent.innerHTML = HTML;
	const $ = sel => parent.querySelector(sel), grid = $('.tb-grid');
	let data = null, draft = [], saved = '-', result = null, carry = null, epoch = 0, busy = false;
	REGIONS.forEach(([name], i) => { const o = el('option', '', name); o.value = i; $('.tb-auto').append(o); });

	const cellsOf = p => shapeOf(data.shapes[p.path], p.size, p.turn).map(([x, y]) => [p.x + x, p.y + y]);
	const inside = ([x, y]) => Math.abs(x) <= data.r && Math.abs(y) <= data.r;
	const fits = p => { const taken = new Set(['0,0', ...draft.flatMap(cellsOf).map(String)]); return cellsOf(p).every(c => inside(c) && !taken.has(String(c))); };
	const dirty = () => encode(draft) !== saved;

	/** Desenho de uma peça solta, com casas de `size` pixels. */
	function mini(path, count, turn, size) {
		const list = shapeOf(data.shapes[path], count, turn), x0 = Math.min(...list.map(c => c[0])), y0 = Math.min(...list.map(c => c[1])), box = el('span');   // estilo todo aqui: a peça na mão fica fora da janela
		box.style.cssText = 'position:relative;display:block';
		box.style.width = `${(Math.max(...list.map(c => c[0])) - x0 + 1) * size}px`;
		box.style.height = `${(Math.max(...list.map(c => c[1])) - y0 + 1) * size}px`;
		box.append(...list.map(([x, y]) => { const i = el('i'); i.style.cssText = `position:absolute;border-radius:2px;left:${(x - x0) * size}px;top:${(y - y0) * size}px;width:${size - 1}px;height:${size - 1}px;background:${color(path)}`; return i; }));
		return box;
	}
	function drawGrid() {
		const side = data.r * 2 + 1, owner = new Map(), ghost = new Map();
		for (const p of draft) for (const c of cellsOf(p)) owner.set(String(c), p);
		if (carry?.at) { const ok = fits(carry.at); for (const c of cellsOf(carry.at)) ghost.set(String(c), ok); }
		grid.style.gridTemplateColumns = grid.style.gridTemplateRows = `repeat(${side},minmax(0,1fr))`;
		grid.replaceChildren(...Array.from(data.map, (region, i) => {
			const x = i % side - data.r, y = Math.floor(i / side) - data.r, key = `${x},${y}`, p = owner.get(key), box = el('div', 'tb-cell');
			if (+region === 4) { box.classList.add('core'); box.textContent = '★'; box.title = 'Centro: toda peça precisa estar ligada a ele'; return box; }
			box.style.setProperty('--c', REGIONS[region][1]);
			if (Math.max(Math.abs(x), Math.abs(y)) >= 3) box.classList.add('edge');
			box.title = REGIONS[region][0];
			if (p) {
				box.classList.add('on');
				if (result?.loose.includes(p.path)) box.classList.add('loose');
				box.style.setProperty('--p', color(p.path));
				box.title = `${nameOf(p.path)}${result?.loose.includes(p.path) ? ': solta, sem efeito' : ''} (${REGIONS[region][0]})`;
				// Sem linha entre casas da mesma peça.
				for (const [dx, dy, edge] of [[0, -1, 'Top'], [1, 0, 'Right'], [0, 1, 'Bottom'], [-1, 0, 'Left']]) if (owner.get(`${x + dx},${y + dy}`) === p) box.style[`border${edge}Color`] = 'transparent';
			}
			if (ghost.has(key)) box.classList.add(ghost.get(key) ? 'good' : 'bad');
			return box;
		}));
	}
	function drawSide() {
		const left = data.ranks.map((rank, path) => ({ path, rank, placed: draft.find(p => p.path === path) })).filter(x => x.rank && x.path !== carry?.piece.path && (!x.placed || x.placed.size < x.rank));
		$('.tb-tray').replaceChildren(...(left.length ? left.map(({ path, rank, placed }) => {
			const b = el('button', 'tb-piece');
			b.append(mini(path, rank, 0, 14), el('span', '', nameOf(path)));
			if (placed) b.append(el('small', '', `cresceu para ${rank}`));
			b.addEventListener('mousedown', event => { if (event.button === 0) pick(event, { path, size: rank, turn: placed?.turn || 0, x: 0, y: 0 }, 0, placed); });
			return b;
		}) : [el('span', 'tb-none', data.have ? 'Todas no tabuleiro.' : 'Leve um personagem ao nível 90 para ganhar a primeira peça.')]));
		const { per } = data, r = result || { cells: [0, 0, 0, 0], outer: [0, 0, 0, 0], pairs: [], loose: [] };
		const text = [n => `ATK e MATK +${fmt(n * per[0])}`, n => `HP máximo +${fmt(n * per[1])}`, n => `DEF +${fmt(n * per[2])}, MDEF +${fmt(n * per[3])}`, n => `HIT e FLEE +${fmt(n * per[4])}`];
		$('.tb-bonus').replaceChildren(...REGIONS.map(([name, tint], i) => {
			const line = el('div', r.cells[i] ? '' : 'off'), dot = el('i');
			dot.style.background = tint;
			line.append(dot, el('b', '', name), el('span', '', `${text[i](r.cells[i] || 1)}${r.cells[i] ? '' : ' por casa'}${r.outer[i] ? `, ${EDGE[i](r.outer[i])}` : ''}`));
			return line;
		}));
		// Só as duplas em que você já tem ao menos uma das peças.
		$('.tb-pairs').replaceChildren(...data.pairs.map(([a, b, value], i) => ({ a, b, value, i })).filter(({ a, b }) => data.ranks[a] || data.ranks[b]).map(({ a, b, value, i }) => {
			const won = r.pairs.includes(i), line = el('div', won ? 'won' : 'off'), missing = [a, b].filter(p => !data.ranks[p]).map(nameOf);
			line.textContent = `${won ? '✓ ' : ''}${nameOf(a)} + ${nameOf(b)}: ${PAIRS[i](value)}${missing.length ? ` (falta ${missing[0]})` : ''}`;
			return line;
		}));
		const next = data.grow.find(n => data.have < n), every = `Na borda (3ª casa em diante), cada ${data.out[0]} casas da mesma região dão +1%, até ${data.out[1]}%.`;
		$('.tb-grow').textContent = `${next ? `O tabuleiro cresce com ${next} classes com rank; você tem ${data.have}.` : 'Tabuleiro no tamanho máximo.'} ${every}`;
		$('.tb-save').disabled = busy || !!carry || !dirty() || !!r.loose.length;
		$('.tb-save').title = r.loose.length ? 'Há peça solta: ligue todas ao centro' : '';
		$('.tb-undo').disabled = busy || !dirty();
		$('.tb-clear').disabled = busy || !draft.length;
		$('.tb-auto').disabled = busy || !data.have;
		const others = chars().filter(c => c.id !== data.me && data.saved[c.id] && data.saved[c.id] !== '-'), copy = $('.tb-copy');
		copy.hidden = !others.length;
		copy.replaceChildren(...[['', 'Copiar de…'], ...others.map(c => [c.id, c.name])].map(([value, label]) => { const o = el('option', '', label); o.value = value; return o; }));
	}
	function draw() { if (data) { drawGrid(); drawSide(); } }
	/** Mostra a mudança na hora e pede a conta ao servidor. */
	async function changed() {
		const mine = ++epoch;
		draw();
		try { const r = await request(`btry ${encode(draft)}`); if (mine === epoch) { result = r; draw(); } } catch (error) { say(error.message, 'error'); }
	}
	async function act(work) {
		if (busy || !data) return;
		drop();
		busy = true; draw();
		try { await work(); } catch (error) { say(error.message, 'error'); }
		busy = false; draw();
	}

	// ---------------------------------------------------------------- peça na mão
	function cellAt(event) {
		const box = grid.getBoundingClientRect(), side = data.r * 2 + 1, x = Math.floor((event.clientX - box.left) / box.width * side) - data.r, y = Math.floor((event.clientY - box.top) / box.height * side) - data.r;
		return inside([x, y]) ? [x, y] : null;
	}
	function aim(event) {
		if (event) { carry.mouse = [event.clientX, event.clientY]; carry.cell = cellAt(event); }
		const { piece, grab, cell, ghost, mouse } = carry, offset = shapeOf(data.shapes[piece.path], piece.size, piece.turn)[grab];
		carry.at = cell && { ...piece, x: cell[0] - offset[0], y: cell[1] - offset[1] };
		ghost.style.left = `${mouse[0] + 10}px`; ghost.style.top = `${mouse[1] + 10}px`;
		ghost.hidden = !!cell;
		ghost.replaceChildren(mini(piece.path, piece.size, piece.turn, 24));
		drawGrid();
	}
	/** `grab`: casa da peça que fica sob o mouse. `from`: lugar de onde saiu, se estava no tabuleiro. */
	function pick(event, piece, grab, from = null) {
		if (busy || carry) return;
		event.preventDefault(); event.stopPropagation();
		const ghost = el('div');
		ghost.style.cssText = 'position:fixed;z-index:2147483000;pointer-events:none;opacity:.85';
		document.body.append(ghost);
		carry = { piece, grab, from, ghost, start: [event.clientX, event.clientY], held: true, cell: null, at: null, mouse: null };
		draft = draft.filter(p => p !== from);
		for (const [name, fn] of Object.entries(HANDLERS)) document.addEventListener(name, fn, { capture: true, passive: false });
		drawSide();
		aim(event);
	}
	/** Larga o que está na mão. `back`: a peça volta para onde estava. */
	function drop(back = true) {
		if (!carry) return;
		const { from, ghost } = carry;
		for (const [name, fn] of Object.entries(HANDLERS)) document.removeEventListener(name, fn, { capture: true });
		ghost.remove();
		carry = null;
		if (back && from) draft.push(from);
	}
	function release() {
		const { at, from, cell } = carry;
		if (at && fits(at)) { drop(false); draft.push(at); } else if (!cell) drop(false); else if (from) drop(); else return false;
		changed();
		return true;
	}
	function turn(flip) {
		const { piece } = carry;
		// Espelhar na tela = espelhar e desfazer o giro.
		piece.turn = flip ? (piece.turn ^ 4) & 4 | (4 - (piece.turn & 3)) & 3 : piece.turn & 4 | (piece.turn + 1) & 3;
		aim();
	}
	const stop = event => { event.preventDefault(); event.stopImmediatePropagation(); };
	const HANDLERS = {
		mousemove: event => aim(event),
		mousedown: event => { stop(event); if (event.button === 2) turn(true); else if (event.button === 0) { carry.held = true; carry.start = null; } },
		mouseup: event => {
			if (event.button !== 0 || !carry.held) return;
			stop(event);
			aim(event);
			const moved = !carry.start || Math.hypot(event.clientX - carry.start[0], event.clientY - carry.start[1]) > DRAG;
			carry.held = false;
			if (moved) release();   // clique curto: a peça fica na mão até o próximo clique
		},
		contextmenu: stop,
		wheel: event => { stop(event); turn(false); },
		keydown: event => {
			const key = event.key.toLowerCase();
			if (key === 'r' || key === 'f') { stop(event); turn(key === 'f'); }
			if (key === 'escape') { stop(event); drop(); changed(); }
		}
	};
	grid.addEventListener('mousedown', event => {
		if (event.button !== 0 || !data || carry) return;
		const cell = cellAt(event), p = cell && draft.find(q => cellsOf(q).some(c => String(c) === String(cell)));
		if (p) pick(event, { ...p }, cellsOf(p).findIndex(c => String(c) === String(cell)), p);
	});
	$('.tb-save').addEventListener('click', () => act(async () => {
		const text = encode(draft);
		result = await request(`bsave ${text}`);
		saved = data.saved[data.me] = text;
		say('Tabuleiro salvo. Os bônus já estão valendo.', 'good');
	}));
	$('.tb-undo').addEventListener('click', () => { drop(); draft = decode(saved); changed(); });
	$('.tb-clear').addEventListener('click', () => { drop(); draft = []; changed(); });
	$('.tb-auto').addEventListener('change', event => { const focus = event.target.value; event.target.value = ''; if (focus) act(async () => { draft = decode(await request(`bauto ${focus}`)); changed(); say('Sugestão pronta. Clique em Salvar para valer.'); }); });
	$('.tb-copy').addEventListener('change', event => { const id = event.target.value; if (id) { drop(); draft = decode(data.saved[id]); changed(); say('Tabuleiro copiado. Clique em Salvar para valer.'); } });

	return {
		/** Relê do servidor. Mudança não salva continua na tela, a não ser que o personagem tenha mudado. */
		async refresh() {
			const raw = await request('board'), keep = data?.me === raw.me && (carry || dirty());
			data = raw;
			saved = raw.saved[raw.me] || '-';
			if (keep) { if (!carry) changed(); return; }
			draft = decode(saved);
			result = raw.now;
			draw();
		},
		/** A janela fechou ou trocou de aba: devolve a peça da mão. */
		cancel() { if (carry) { drop(); draw(); } }
	};
}
