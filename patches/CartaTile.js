/**
 * UI/Components/CartaTile/CartaTile.js — cartão de carta com a ilustração (épico 57, #859).
 *
 * O desenho é o do cartão do Álbum (`.al-card` em AlbumWindow): selo do tier no canto, ilustração da carta, nome, barra de
 * progresso e contagem. Quem usa põe `cartaTileCss` no CSS do GUIComponent e monta com `createCartaTile`. Hoje: aba
 * Fragmentos das Caçadas. O Álbum ainda tem o próprio `.al-card` (migrar é a #863).
 *
 * Desempenho (DESEMPENHO.md): o cartão é criado uma vez por carta e atualizado no lugar por `set()`, que compara antes de
 * gravar; a ilustração só carrega quando o cartão aparece (um IntersectionObserver por grade, `lazyArt`); o cartão tem
 * `content-visibility:auto` com a altura medida (214 px). Para esconder, use `node.hidden` (o CSS respeita).
 *
 *   const io = lazyArt(listaQueRola);
 *   const t = createCartaTile({ tier: 'MVP', name: 'Lady Tanee', art: () => cardArt(4376), io, onClick });
 *   t.set({ state: 'part', selected: true, corner: '3', progress: 0.08, count: '4 de 50', ready: false, star: true });
 */

export const cartaTileCss = `
.ct-card{position:relative;display:flex;flex-direction:column;align-items:center;gap:4px;padding:6px 5px 7px;background:var(--ui-field);border:1px solid var(--ui-line);border-radius:min(7px, var(--ui-r-max, 99px));cursor:pointer;min-width:0;transition:transform .1s,border-color .1s;content-visibility:auto;contain-intrinsic-size:auto 214px}
.ct-card[hidden]{display:none}
.ct-card:hover{transform:translateY(-2px);border-color:var(--ui-ac)}
.ct-card.on{border-color:var(--ui-ac);background:var(--ui-sel);box-shadow:0 0 0 1px var(--ui-gold) inset}
.ct-art{position:relative;width:96px;height:135px;border-radius:4px;background:var(--ui-panel);box-shadow:0 2px 6px #000a;overflow:hidden} /* tema:amostra (sombra igual ao Álbum) */
.ct-art img{width:100%;height:100%;object-fit:contain;border-radius:min(4px, var(--ui-r-max, 99px))}
.ct-art img:not([src]){visibility:hidden}
.ct-card.zero .ct-art img{filter:grayscale(.85) brightness(.55)}
.ct-card.part .ct-art img{filter:grayscale(.35) brightness(.85)}
.ct-card.ready .ct-art{box-shadow:0 0 0 2px var(--ui-gold),0 2px 8px #000a} /* tema:amostra */
.ct-tier{position:absolute;top:4px;left:4px;z-index:1;padding:1px 6px;border-radius:min(4px, var(--ui-r-max, 99px));font:bold calc(var(--ui-fs) - 3px) var(--ui-font);background:var(--ui-ac);color:var(--ui-on-ac)}
.ct-corner{position:absolute;top:4px;right:4px;z-index:1;display:inline-flex;align-items:center;gap:3px;padding:1px 6px;border-radius:9px;font:bold calc(var(--ui-fs) - 3px) var(--ui-font);background:var(--ui-bg);color:var(--ui-gold);border:1px solid var(--ui-gold)}
.ct-corner[hidden]{display:none}
.ct-corner::before{content:"";width:7px;height:9px;background:var(--ui-gold);clip-path:polygon(50% 0,100% 30%,100% 70%,50% 100%,0 70%,0 30%)}
.ct-star{position:absolute;top:3px;left:42px;z-index:1;color:var(--ui-gold);font-size:12px;text-shadow:var(--ui-tx-shadow)}
.ct-star[hidden]{display:none}
.ct-name{width:100%;text-align:center;font-size:calc(var(--ui-fs) - 1px);line-height:15px;height:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--ui-tx)}
.ct-bar{width:96px}
.ct-count{font-size:calc(var(--ui-fs) - 2px);color:var(--ui-tx-2)}
.ct-card.ready .ct-count{color:var(--ui-ok);font-weight:700}
`;

const mk = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };

/** Um observador por grade: carrega a ilustração quando o cartão entra (ou chega perto) da área que rola. */
export function lazyArt(root) {
	return new IntersectionObserver(entries => {
		for (const e of entries) {
			if (e.isIntersecting) e.target._load?.();   // _load deixa de observar
		}
	}, { root, rootMargin: '200px' });
}

export function createCartaTile({ tier = '', name = '', art = null, io = null, onClick = null, title = '' } = {}) {
	const node = mk('div', 'ct-card');
	const box = mk('div', 'ct-art'), img = mk('img');
	img.alt = '';
	img._load = () => {
		img._load = null;
		io?.unobserve(img);
		Promise.resolve(typeof art === 'function' ? art() : art).then(url => { if (url) img.src = url; }).catch(() => {});
	};
	box.append(img);
	if (io) io.observe(img); else img._load();
	const bar = mk('div', 'ui-progress ct-bar');
	bar.append(mk('i'));
	const corner = mk('span', 'ct-corner'), star = mk('span', 'ct-star', '★');
	corner.hidden = true; star.hidden = true;
	node.append(mk('span', 'ct-tier', tier), corner, star, box, mk('div', 'ct-name', name), bar, mk('div', 'ct-count'));
	if (title) node.title = title;
	if (onClick) node.addEventListener('click', onClick);
	const last = {};
	return {
		node, img,
		/** Atualiza só o que mudou. state: 'zero' | 'part' | 'ready'; progress: 0..1; corner: texto do selo ('' some). */
		set({ state = 'zero', selected = false, corner: c = '', progress = 0, count = '', star: st = false } = {}) {
			const cls = `ct-card ${state}${selected ? ' on' : ''}`;
			if (last.cls !== cls) { node.className = cls; last.cls = cls; }
			if (last.corner !== c) { corner.textContent = c; corner.hidden = !c; last.corner = c; }
			if (last.star !== st) { star.hidden = !st; last.star = st; }
			const v = `${Math.round(Math.max(0, Math.min(1, progress)) * 1000) / 10}%`;
			if (last.v !== v) { bar.style.setProperty('--v', v); last.v = v; }
			const ok = state === 'ready';
			if (last.ok !== ok) { bar.classList.toggle('ok', ok); last.ok = ok; }
			if (last.count !== count) { node.lastChild.textContent = count; last.count = count; }
		},
	};
}

export default { createCartaTile, cartaTileCss, lazyArt };
