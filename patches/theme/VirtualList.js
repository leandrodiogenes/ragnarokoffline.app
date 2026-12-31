/**
 * UI/Components/UiTheme/VirtualList.js — lista ou grade longa em que só as linhas à vista existem na página (milhares de itens sem travar).
 *
 *   import VirtualList from 'UI/Components/UiTheme/VirtualList.js';
 *   const list = VirtualList.attach(caixa, {        // caixa = o elemento que rola, de altura definida pela janela
 *     h: 44,                                        // altura do passo (linha + espaço); em grade, `w` = largura do passo
 *     key: id => id,                                // o que identifica um registro; não pode repetir (o repetido vira um buraco na grade)
 *     make: id => elemento,                         // monta a linha uma vez; sai da página quando some da vista
 *     sync: (el, id) => {},                         // opcional: a cada desenho, para marcar a escolhida, a caixinha etc.
 *     folga: 3,                                     // linhas prontas além da vista, acima e abaixo; numa grade muito larga, menos (uns 400 cards no total)
 *     firme: true,                                  // opcional: no `set(ids, true)`, o que está à vista fica no lugar mesmo que entre ou saia algo acima (item que troca de grupo)
 *     settle: els => {},                            // opcional: a cada 90 ms de rolagem e quando ela para; recebe as linhas à vista e, depois delas, as da folga (desenhos pesados)
 *     empty: 'Nada aqui.',                          // texto do vazio; ou função
 *     gap: [10, 6],                                 // opcional, com grupos: espaço antes do título (menos no primeiro) e entre ele e os itens
 *   });
 *   list.set(ids);              // troca os registros e volta ao topo; list.set(ids, true) mantém a rolagem
 *   list.set(ids, false, [{ key, title, items }]);   // com grupos: título que fecha e abre no clique; title é HTML. null = sem grupos
 *   list.sync();                // só repassa o `sync` nas linhas à vista (mudou a escolha)
 *   list.redo();                // refaz as linhas à vista (mudou o conteúdo)
 *   list.paint();               // a caixa mudou de tamanho (WinResize, WinMax)
 *   list.items                  // os registros de agora
 *   list.area(l, t, r, b)       // registros dentro de um retângulo do conteúdo, à vista ou não (AreaSelect, #1629)
 *
 * Nada aqui muda a altura da caixa: a lista não empurra a janela.
 */
export function attach(box, { h, w = 0, key = x => x, make, sync = null, settle = null, folga = 3, firme = false, empty = '', gap = [0, 0] }) {
	const pad = document.createElement('div'), none = document.createElement('div');
	pad.className = 'ui-vlist';
	pad.style.position = 'relative';
	none.className = 'ui-empty';
	none.style.display = 'none';
	box.replaceChildren(pad, none);
	const live = new Map();
	const folded = new Set(), HEAD = 30;
	let items = [], groups = null, raf = 0, timer = 0, settled = 0;
	const cols = () => (w ? Math.max(1, Math.floor((box.clientWidth - 6) / w)) : 1);
	function paint() {
		if (!box.isConnected || !box.clientHeight) return;
		const n = cols(), keep = new Set(), more = Math.min(folga, Math.max(2, Math.round(200 / n))) * h, from = box.scrollTop - more, to = box.scrollTop + box.clientHeight + more;
		const put = (k, build, top, left) => {
			keep.add(k);
			let el = live.get(k);
			if (!el) { el = build(); el.style.position = 'absolute'; live.set(k, el); pad.append(el); }
			el.style.top = `${top}px`;
			el.style.left = `${left ?? 0}px`;
			if (left === undefined) el.style.right = '0';
			return el;
		};
		let y = 0;
		for (const g of groups || [{ items }]) {
			if (groups) {
				if (y) y += gap[0];
				if (y + HEAD > from && y < to) put(`g:${g.key}`, () => title(g), y).classList.toggle('folded', folded.has(g.key));
				y += HEAD;
				if (folded.has(g.key)) continue;
				y += gap[1];
			}
			for (let i = Math.max(0, Math.floor((from - y) / h)) * n; i < g.items.length && y + Math.floor(i / n) * h < to; i++) {
				const it = g.items[i], el = put(key(it), () => make(it), y + Math.floor(i / n) * h, w ? 6 + (i % n) * w : undefined);
				sync?.(el, it);
			}
			y += Math.ceil(g.items.length / n) * h;
		}
		pad.style.height = `${y}px`;
		for (const [k, el] of live) if (!keep.has(k)) { el.remove(); live.delete(k); }
		if (!settle) return;
		timer ||= setTimeout(() => {   // não espera a rolagem parar: rolar devagar também vai enchendo a grade (#1724)
			timer = 0; settled = performance.now();
			if (!box.isConnected) return;
			const at = box.getBoundingClientRect(), rows = [];
			for (const el of live.values()) {
				if (el.classList.contains('ui-vgroup')) continue;
				const r = el.getBoundingClientRect();
				rows.push([Math.max(0, at.top - r.bottom, r.top - at.bottom), el]);   // 0 = à vista; o resto, da linha mais perto para a mais longe
			}
			settle(rows.sort((a, b) => a[0] - b[0]).map(r => r[1]));
		}, Math.max(0, 90 - (performance.now() - settled)));
	}
	/** Título de grupo, como o da Mochila: clique fecha e abre. */
	function title(g) {
		const el = document.createElement('div');
		el.className = 'ui-vgroup';
		el.innerHTML = `<b>${g.title}</b><span>${g.items.length.toLocaleString('pt-BR')}</span>`;
		el.addEventListener('click', () => { if (folded.has(g.key)) folded.delete(g.key); else folded.add(g.key); paint(); });
		return el;
	}
	/** Altura em que cada registro fica, na mesma conta do `paint`. Devolve também a altura toda. */
	function places() {
		const n = cols(), at = new Map();
		let y = 0;
		for (const g of groups || [{ items }]) {
			if (groups) { y += (y ? gap[0] : 0) + HEAD; if (folded.has(g.key)) continue; y += gap[1]; }
			g.items.forEach((it, i) => at.set(key(it), y + Math.floor(i / n) * h));
			y += Math.ceil(g.items.length / n) * h;
		}
		return { at, y };
	}
	/** Quanto a maioria do que estava à vista andou: a rolagem anda junto, e ninguém sai do lugar. */
	function segura(antes) {
		const { at, y } = places(), votos = new Map();
		for (const [k, top] of antes) if (at.has(k)) votos.set(at.get(k) - top, (votos.get(at.get(k) - top) || 0) + 1);
		const [andou = 0] = [...votos].sort((a, b) => b[1] - a[1])[0] || [];
		if (!andou) return;
		pad.style.height = `${y}px`;
		box.scrollTop += andou;
	}
	const clear = () => { live.forEach(el => el.remove()); live.clear(); };
	box.addEventListener('scroll', () => { raf ||= requestAnimationFrame(() => { raf = 0; paint(); }); });
	return {
		get items() { return items; },
		set(list, keep = false, by = null) {
			const antes = firme && keep ? [...places().at].filter(([, top]) => top + h > box.scrollTop && top < box.scrollTop + box.clientHeight) : null;
			items = list;
			groups = by && list.length ? by.filter(g => g.items.length) : null;
			clear();
			none.textContent = typeof empty === 'function' ? empty() : empty;
			none.style.display = items.length ? 'none' : '';
			if (!keep) box.scrollTop = 0;
			else if (antes) segura(antes);
			paint();
		},
		sync() { if (sync) for (const it of items) { const el = live.get(key(it)); if (el) sync(el, it); } },
		redo() { clear(); paint(); },
		area(l, t, r, b) {
			const n = cols(), dentro = [], altura = places().at, vistos = groups ? groups.filter(g => !folded.has(g.key)) : [{ items }];
			for (const g of vistos) g.items.forEach((it, i) => {
				const y = altura.get(key(it)), x = w ? 6 + (i % n) * w : 0;
				if (y < b && y + h > t && x < r && x + (w || box.clientWidth) > l) dentro.push(it);
			});
			return dentro;
		},
		paint,
	};
}
export default { attach };
