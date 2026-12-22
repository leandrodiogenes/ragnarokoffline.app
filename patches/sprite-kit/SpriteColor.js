/**
 * UI/Components/SpriteKit/SpriteColor.js — painel de variação de cor de um .spr (#941): matiz, saturação e brilho, com a paleta antes e
 * depois. Só a interface; quem muda os bytes é o SpriteFile.recolor. Tamanho fixo: mexer nos cursores não move nada em volta.
 *
 *   import SpriteColor from 'UI/Components/SpriteKit/SpriteColor.js';     // CSS: junte SpriteColor.CSS ao da janela
 *   const cor = SpriteColor.attach(elemento, { onChange: color => ... });  // color = { h, s, l }
 *   cor.source(bytesDoSpr | null)   // a paleta mostrada; null desliga os cursores
 *   cor.value                       // { h, s, l } atual
 *   cor.reset(color?)               // volta a zero (ou à cor dada), sem chamar o onChange
 */
import SpriteFile from './SpriteFile.js';

const ROWS = [['h', 'Matiz', -180, 180, '°', 'Gira todas as cores (cinza, preto e branco não mudam)'], ['s', 'Saturação', -100, 100, '%', '-100% deixa em tons de cinza'],
	['l', 'Brilho', -100, 100, '%', 'Escurece ou clareia']];
export const CSS = `
.sc{display:flex;flex-direction:column;gap:4px}
.sc .ui-range{display:grid;grid-template-columns:72px 1fr 52px}
.sc-pal{display:grid;grid-template-columns:72px 1fr 52px;gap:10px;align-items:center;color:var(--ui-tx-3)}
.sc-pal canvas{width:100%;height:20px;image-rendering:pixelated;border:1px solid var(--ui-line-2);border-radius:var(--ui-r-sm);background:var(--ui-well)}
.sc-pal .ui-btn{min-width:0;padding-left:4px;padding-right:4px}
`;
export function attach(host, { onChange = () => {} } = {}) {
	host.innerHTML = `<div class="sc">${ROWS.map(([k, label, lo, hi, , tip]) => `<label class="ui-range" title="${tip}"><span>${label}</span><input type="range" data-k="${k}" min="${lo}" max="${hi}" value="0"><output></output></label>`).join('')}
		<div class="sc-pal" title="As cores do desenho: em cima como veio, embaixo com a variação"><span>Paleta</span><canvas width="64" height="8"></canvas><button class="ui-btn sm" data-a="zero" title="Volta às cores do arquivo">Zerar</button></div></div>`;
	const inputs = [...host.querySelectorAll('input')], canvas = host.querySelector('canvas'), zero = host.querySelector('[data-a="zero"]');
	let pal = null, on = false;
	const value = () => Object.fromEntries(inputs.map(i => [i.dataset.k, Number(i.value)]));
	const paint = () => {
		const v = value();
		inputs.forEach((i, n) => {
			i.disabled = !on;
			const x = Number(i.value);
			i.parentElement.querySelector('output').textContent = `${x > 0 ? '+' : ''}${x}${ROWS[n][4]}`;
		});
		zero.disabled = !on || SpriteFile.isNeutral(v);
		const ctx = canvas.getContext('2d');
		ctx.clearRect(0, 0, 64, 8);
		if (!pal) return;
		const img = ctx.createImageData(64, 8), fn = SpriteFile.isNeutral(v) ? (...c) => c : SpriteFile.shader(v);
		for (let i = 1; i < 256; i++) {
			const c = [pal[i * 4], pal[i * 4 + 1], pal[i * 4 + 2]];
			img.data.set([...c, 255], i * 4);
			img.data.set([...fn(...c), 255], (256 + i) * 4);
		}
		ctx.putImageData(img, 0, 0);
	};
	host.addEventListener('input', () => { paint(); onChange(value()); });
	host.addEventListener('keydown', e => { if (e.key !== 'Escape') e.stopPropagation(); });   // setas mexem no cursor, não no personagem
	const set = v => { inputs.forEach(i => (i.value = String(v?.[i.dataset.k] || 0))); paint(); };
	zero.addEventListener('click', () => { set(null); onChange(value()); });
	paint();
	return {
		get value() { return value(); },
		reset(v = null) { set(v); },
		source(bytes) { on = !!bytes; pal = bytes ? SpriteFile.palette(bytes) : null; paint(); },
	};
}
export default { attach, CSS };
