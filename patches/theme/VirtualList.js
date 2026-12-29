/**
 * UI/Components/UiTheme/VirtualList.js — lista ou grade longa em que só as linhas à vista existem na página (milhares de itens sem travar).
 *
 *   import VirtualList from 'UI/Components/UiTheme/VirtualList.js';
 *   const list = VirtualList.attach(caixa, {        // caixa = o elemento que rola, de altura definida pela janela
 *     h: 44,                                        // altura do passo (linha + espaço); em grade, `w` = largura do passo
 *     key: id => id,                                // o que identifica um registro
 *     make: id => elemento,                         // monta a linha uma vez; sai da página quando some da vista
 *     sync: (el, id) => {},                         // opcional: a cada desenho, para marcar a escolhida, a caixinha etc.
 *     settle: els => {},                            // opcional: a rolagem parou; recebe só as linhas à vista (desenhos pesados)
 *     empty: 'Nada aqui.',                          // texto do vazio; ou função
 *     gap: [10, 6],                                 // opcional, com grupos: espaço antes do título (menos no primeiro) e entre ele e os itens
 *   });
 *   list.set(ids);              // troca os registros e volta ao topo; list.set(ids, true) mantém a rolagem
 *   list.set(ids, false, [{ key, title, items }]);   // com grupos: título que fecha e abre no clique; title é HTML. null = sem grupos
 *   list.sync();                // só repassa o `sync` nas linhas à vista (mudou a escolha)
 *   list.redo();                // refaz as linhas à vista (mudou o conteúdo)
 *   list.paint();               // a caixa mudou de tamanho (WinResize, WinMax)
 *   list.items                  // os registros de agora
 *
 * Nada aqui muda a altura da caixa: a lista não empurra a janela.
 */
export function attach(box, { h, w = 0, key = x => x, make, sync = null, settle = null, empty = '', gap = [0, 0] }) {
	const pad = document.createElement('div'), none = document.createElement('div');
	pad.className = 'ui-vlist';
	pad.style.position = 'relative';
	none.className = 'ui-empty';
	none.style.display = 'none';
	box.replaceChildren(pad, none);
	const live = new Map();
	const folded = new Set(), HEAD = 30;
	let items = [], groups = null, raf = 0, timer = 0;
	const cols = () => (w ? Math.max(1, Math.floor((box.clientWidth - 6) / w)) : 1);
	function paint() {
		if (!box.isConnected || !box.clientHeight) return;
		const n = cols(), keep = new Set(), from = box.scrollTop - 3 * h, to = box.scrollTop + box.clientHeight + 3 * h;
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
		clearTimeout(timer);
		timer = setTimeout(() => {
			if (!box.isConnected) return;
			const at = box.getBoundingClientRect();
			settle([...live.values()].filter(el => {
				if (el.classList.contains('ui-vgroup')) return false;
				const r = el.getBoundingClientRect();
				return r.bottom >= at.top && r.top <= at.bottom;
			}));
		}, 140);
	}
	/** Título de grupo, como o da Mochila: clique fecha e abre. */
	function title(g) {
		const el = document.createElement('div');
		el.className = 'ui-vgroup';
		el.innerHTML = `<b>${g.title}</b><span>${g.items.length.toLocaleString('pt-BR')}</span>`;
		el.addEventListener('click', () => { if (folded.has(g.key)) folded.delete(g.key); else folded.add(g.key); paint(); });
		return el;
	}
	const clear = () => { live.forEach(el => el.remove()); live.clear(); };
	box.addEventListener('scroll', () => { raf ||= requestAnimationFrame(() => { raf = 0; paint(); }); });
	return {
		get items() { return items; },
		set(list, keep = false, by = null) {
			items = list;
			groups = by && list.length ? by.filter(g => g.items.length) : null;
			clear();
			none.textContent = typeof empty === 'function' ? empty() : empty;
			none.style.display = items.length ? 'none' : '';
			if (!keep) box.scrollTop = 0;
			paint();
		},
		sync() { if (sync) for (const it of items) { const el = live.get(key(it)); if (el) sync(el, it); } },
		redo() { clear(); paint(); },
		paint,
	};
}
export default { attach };
