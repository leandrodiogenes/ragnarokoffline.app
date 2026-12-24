/**
 * StageFx — cena de "fazendo… / deu certo / falhou" por cima de uma bancada, componente do kit (#1201).
 *
 *   import StageFx from 'UI/Components/UiTheme/StageFx.js';
 *   const scene = StageFx.attach(caixa, { mode: () => prefs.fx });   // uma vez; mode: 'full' | 'low' (sem partículas) | 'off'
 *       // slim: () => true deixa o texto menor, para faixa baixa (~60 px; a normal pede ~100)
 *   scene.work({ icon, title, sub, ratio });      // preparando: fica até o done ou o clear. icon = <img> (ItemSlot.img(item))
 *   scene.progress({ sub, ratio });               // lote grande: muda só o texto e a barra (0 a 1)
 *   scene.done({ tone, icon, title, sub, ok, total, hold });
 *       // tone: 'ok' | 'bad' | 'warn' (nada foi feito). ok/total: barra verde e vermelha. Some sozinha depois de hold ms.
 *   scene.clear();                                // o jogador trocou de item ou de aba
 *
 * - A `caixa` é um elemento com position (relative/absolute) que a janela NÃO redesenha: efeito dentro de um painel refeito com
 *   innerHTML some no meio (foi o defeito da Alquimia). A cena ocupa a caixa inteira, por cima, e não recebe clique.
 * - Não empurra nada e não substitui o resultado: ela passa. O que aconteceu também fica escrito na janela.
 * - "Reduzir movimento" do sistema faz o 'full' virar 'low'.
 * Visual: `.ui-fx*` no UiKit.css.
 */

const el = (tag, cls = '') => { const node = document.createElement(tag); node.className = cls; return node; };
const rnd = (a, b) => a + Math.random() * (b - a);
const SPARKS = ['var(--ui-spark)', 'var(--ui-ok)', 'var(--ui-spark)'];

export function attach(box, { mode = () => 'full', slim = () => false } = {}) {
	const layer = el('div', 'ui-fx'), pot = el('div', 'ui-fx-pot'), text = el('div', 'ui-fx-tx'), title = el('b'), sub = el('span'), bar = el('div', 'ui-fx-bar'), good = el('i'), lost = el('u'), dust = el('div', 'ui-fx-dust');
	layer.setAttribute('aria-hidden', 'true');
	bar.append(good, lost);
	text.append(title, sub, bar);
	layer.append(pot, dust, text);
	box.append(layer);
	let timer = 0;

	const now = () => { const m = mode(); return m === 'full' && globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'low' : m; };
	const add = (cls, style) => { const node = el('i', cls); node.style.cssText = style; dust.append(node); };
	const put = (state, o) => {
		clearTimeout(timer);
		dust.replaceChildren();
		pot.replaceChildren(...(o.icon ? [o.icon] : []));
		title.textContent = o.title || '';
		sub.textContent = o.sub || '';
		layer.className = 'ui-fx';
		void layer.offsetWidth;   // recomeça as animações
		layer.className = `ui-fx on ${state}${now() === 'low' ? ' low' : ''}${slim() ? ' slim' : ''}`;
	};
	const width = (ok, bad) => { good.style.width = `${ok * 100}%`; lost.style.width = `${bad * 100}%`; };

	return {
		layer,
		work(o) {
			if (now() === 'off') return;
			put('work', o);
			width(o.ratio || 0, 0);
			if (now() === 'full') for (let i = 0; i < 9; i++) add('bubble', `--x:${rnd(-26, 26)}px;--t:${rnd(.55, 1)}s;--d:${rnd(-1, 0)}s;--s:${rnd(5, 11)}px`);
		},
		progress(o) {
			if (!layer.classList.contains('work')) return;
			sub.textContent = o.sub || '';
			width(o.ratio || 0, 0);
		},
		done(o) {
			const m = now();
			if (m === 'off') { this.clear(); return; }
			put(o.tone, o);
			width(o.total ? o.ok / o.total : 0, o.total ? 1 - o.ok / o.total : 0);
			bar.classList.toggle('none', !o.total);
			if (m === 'full' && o.tone === 'ok') {
				add('rays', '');
				add('ring', '');
				add('ring', '--d:.14s');
				for (let i = 0; i < 40; i++) {
					const a = rnd(0, Math.PI * 2), far = rnd(50, i % 3 ? 130 : 420);
					add('spark', `--dx:${Math.cos(a) * far}px;--dy:${Math.sin(a) * Math.min(far, 80)}px;--t:${rnd(.7, 1.5)}s;--s:${rnd(4, 9)}px;--c:${SPARKS[i % 3]}`);
				}
			} else if (m === 'full' && o.tone === 'bad') {
				for (let i = 0; i < 7; i++) add('smoke', `--dx:${rnd(-46, 60)}px;--t:${rnd(1.1, 1.9)}s;--d:${i * .07}s;--s:${rnd(34, 58)}px`);
				for (let i = 0; i < 16; i++) add('shard', `--dx:${rnd(-70, 150)}px;--up:${rnd(-58, -14)}px;--t:${rnd(.7, 1.2)}s;--r:${rnd(-400, 400)}deg;--s:${rnd(5, 10)}px`);
			}
			timer = setTimeout(() => layer.classList.remove('on'), o.hold || 2800);
		},
		clear() { clearTimeout(timer); layer.className = 'ui-fx'; dust.replaceChildren(); },
	};
}
export default { attach };
