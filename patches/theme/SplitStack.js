/**
 * SplitStack — painéis empilhados com divisórias que mudam a altura de cada um em %, componente do kit (#934).
 *
 *   import SplitStack from 'UI/Components/UiTheme/SplitStack.js';
 *   const stack = SplitStack.attach(box, {
 *     pcts: () => prefs.alturas,            // ex.: [60, 20, 20]; vazio = partes iguais
 *     save: arr => { prefs.alturas = arr; prefs.save(); },
 *     min: 10, minPx: 50,                   // mínimo de cada painel: % da pilha e px (vale o maior)
 *     defaults: [60, 20, 20],               // clique duplo numa divisória volta a isto
 *   });
 *   stack.apply();                          // reaplica (ex.: depois de trocar prefs por fora)
 *
 * - `box` tem os painéis como filhos diretos com a classe `ui-ss-pane`; as divisórias são postas entre eles aqui.
 * - Dentro de cada painel, um elemento com `data-ss-pct` mostra o percentual ("60%", largura fixa: nada empurra o rótulo).
 * - A altura é `flex-grow` = percentual: a pilha acompanha a janela que muda de tamanho, sem medir nada no redimensionar.
 * - Arrastar mexe só nos dois vizinhos da divisória (o resto fica); ponteiro capturado, funciona com o dedo.
 * Visual: `.ui-splitstack`, `.ui-ss-pane`, `.ui-ss-split` no UiKit.css.
 */

export function attach(box, { pcts = () => null, save = () => {}, min = 10, minPx = 0, defaults = null } = {}) {
	if (!box) return null;
	box.classList.add('ui-splitstack');
	const panes = () => [...box.children].filter(el => el.classList.contains('ui-ss-pane'));
	for (const pane of panes().slice(1)) {
		if (pane.previousElementSibling?.classList.contains('ui-ss-split')) continue;
		const h = document.createElement('div');
		h.className = 'ui-ss-split';
		h.title = 'Arraste para mudar a altura (clique duplo volta ao padrão)';
		box.insertBefore(h, pane);
	}
	const n = panes().length;
	const even = () => Array.from({ length: n }, () => 100 / n);
	const norm = arr => {
		if (!Array.isArray(arr) || arr.length !== n || arr.some(v => !(v > 0))) return (defaults && defaults.length === n ? defaults : even()).slice();
		const sum = arr.reduce((a, b) => a + b, 0);
		return arr.map(v => (v * 100) / sum);
	};
	let cur = norm(pcts());
	const paint = () => {
		panes().forEach((p, i) => {
			p.style.flex = `${cur[i]} 1 0`;
			const lbl = p.querySelector('[data-ss-pct]');
			if (lbl) lbl.textContent = `${Math.round(cur[i])}%`;
		});
	};
	const apply = () => { cur = norm(pcts()); paint(); };

	box.addEventListener('pointerdown', e => {
		const h = e.target.closest?.('.ui-ss-split');
		if (!h || h.parentElement !== box || e.button !== 0) return;
		e.preventDefault();
		e.stopPropagation();
		const list = panes();
		const i = list.indexOf(h.nextElementSibling) - 1;
		if (i < 0) return;
		const a = list[i], b = list[i + 1];
		const ha = a.getBoundingClientRect().height, hb = b.getBoundingClientRect().height;
		const pa = cur[i], pb = cur[i + 1], y0 = e.clientY;
		const total = panes().reduce((s, p) => s + p.getBoundingClientRect().height, 0) || 1;
		const scale = box.getBoundingClientRect().height / (box.offsetHeight || 1) || 1;
		const floor = Math.min((ha + hb) / 2, Math.max((min * total) / 100, minPx * scale));   // px de tela (a escala da janela entra igual)
		try { h.setPointerCapture(e.pointerId); } catch { /* ponteiro sintético */ }
		h.classList.add('drag');
		const move = ev => {
			const dy = Math.max(floor - ha, Math.min(hb - floor, ev.clientY - y0));
			const nb = ((hb - dy) / (ha + hb)) * (pa + pb);
			cur[i] = pa + pb - nb;
			cur[i + 1] = nb;
			paint();
		};
		const up = () => {
			h.removeEventListener('pointermove', move);
			h.removeEventListener('pointerup', up);
			h.removeEventListener('pointercancel', up);
			h.classList.remove('drag');
			save(cur.map(v => Math.round(v * 10) / 10));
		};
		h.addEventListener('pointermove', move);
		h.addEventListener('pointerup', up);
		h.addEventListener('pointercancel', up);
	});
	box.addEventListener('dblclick', e => {
		const h = e.target.closest?.('.ui-ss-split');
		if (!h || h.parentElement !== box) return;
		cur = norm(defaults);
		paint();
		save(cur.slice());
	});
	paint();
	return { apply, get: () => cur.slice() };
}

export default { attach };
