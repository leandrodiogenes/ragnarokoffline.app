/**
 * ColarImagem — ícone, arte e ilustração de carta direto da área de transferência (#1169): no navegador, botão direito → Copiar imagem;
 * aqui, Ctrl+V na aba Visual ou o botão Colar imagem….
 *
 * O navegador entrega a imagem copiada sempre em PNG, seja qual for o formato da página (webp, gif, jpg); arquivo copiado no Windows chega
 * no formato dele, que também é lido. A imagem segue o caminho do "Do meu PC…" (`use`): corta a borda vazia, encaixa e só vale ao Salvar.
 *
 *   const colar = ColarImagem.create({ dialog, closeDialog, toast, isCard: () => bool, use: async (kind, file) => {}, onLeave: fn => {} });
 *   colar.open('icon' | 'art' | 'card' | '')          // lê a área de transferência ao abrir; '' = escolhe pelo tamanho da imagem
 *   colar.open('', arquivo)                           // já com a imagem (Ctrl+V)
 *   ColarImagem.imageOf(event.clipboardData)          // File da imagem colada, ou null
 */
import ItemImage from './ItemImage.js';
import { cardCanvas } from './ItemUpload.js';

const KINDS = [['icon', 'Ícone', '24×24'], ['art', 'Arte', '75×100'], ['card', 'Ilustração da carta', 'até 300×400']];
const HOW = 'No navegador, clique com o botão direito na imagem e escolha <b>Copiar imagem</b>. Depois aperte <b>Ctrl+V</b> aqui.';

export const CSS = `
.ci-zone{display:flex;align-items:center;gap:14px;height:132px;padding:10px;border:1px dashed var(--ui-line-2);border-radius:var(--ui-r-md);background:var(--ui-well);outline:none}
.ci-zone:focus{border-color:var(--ui-ac)}
.ci-src{width:112px;height:112px;flex:none;display:grid;place-items:center;border-radius:var(--ui-r-sm);background:var(--ui-slot-bg)}
.ci-src img{max-width:112px;max-height:112px;object-fit:contain}
.ci-txt{flex:1;min-width:0;color:var(--ui-tx-2)}
.ci-txt.w{color:var(--ui-warn)}
.ci-opts{display:flex;gap:10px;margin:12px 0}
.ci-opt{flex:1;display:flex;flex-direction:column;align-items:center;gap:8px;padding:10px;border:1px solid var(--ui-line);border-radius:var(--ui-r-md);background:var(--ui-tile);cursor:pointer}
.ci-opt.on{border-color:var(--ui-ac);background:var(--ui-ac-soft)}
.ci-opt.off{opacity:.45;cursor:default}
.ci-pic{height:104px;display:grid;place-items:center}
.ci-pic canvas{max-height:100px;max-width:100px;image-rendering:auto}
.ci-pic canvas.icon{width:48px;height:48px;image-rendering:pixelated}
`;

/** A imagem de uma colagem: arquivo copiado ou a do "Copiar imagem". Com texto junto (ex.: célula de planilha), o texto é que vale. */
export function imageOf(data) {
	const item = [...(data?.items || [])].find(x => x.kind === 'file' && x.type.startsWith('image/'));
	return item && !data.getData('text/plain') ? item.getAsFile() : null;
}

export function create(ctx) {
	const { dialog, closeDialog, toast } = ctx;

	async function open(kind = '', given = null) {
		let file = null, seq = 0;
		const picked = new Set(), kinds = KINDS.filter(([k]) => k !== 'card' || ctx.isCard());
		const box = dialog(`<h3>Colar imagem</h3>
			<div class="ci-zone" tabindex="0"><div class="ci-src"></div><div class="ci-txt"></div></div>
			<div class="ci-opts">${kinds.map(([k, l, s]) => `<label class="ci-opt off" data-k="${k}"><span class="ci-pic"></span><span class="ui-check"><input type="checkbox" disabled><i></i>${l}</span><span class="hint">${s}</span></label>`).join('')}</div>
			<div class="acts"><button class="ui-btn ghost" data-a="read" title="Lê de novo o que está copiado">Ler de novo</button><span class="grow"></span><button class="ui-btn ghost" data-a="no">Cancelar</button><button class="ui-btn pri" data-a="ok" disabled>Usar</button></div>`);
		const q = s => box.querySelector(s), zone = q('.ci-zone');
		const say = (html, warn = false) => { q('.ci-txt').innerHTML = html; q('.ci-txt').classList.toggle('w', warn); };
		const marks = () => {
			for (const o of box.querySelectorAll('.ci-opt')) { const on = picked.has(o.dataset.k); o.classList.toggle('on', on); o.querySelector('input').checked = on; }
			q('[data-a="ok"]').disabled = !file || !picked.size;
		};
		async function put(f) {
			const my = ++seq;
			let img;
			try { img = await ItemImage.loadImage(f); } catch (error) { if (my === seq && box.isConnected) say('Não consegui ler esta imagem. Tente <b>Copiar imagem</b> de novo.', true); return; }
			if (my !== seq || !box.isConnected) return;
			const first = !file, w = img.naturalWidth, h = img.naturalHeight, magenta = ItemImage.magentaBack(img);
			file = f;
			q('.ci-src').replaceChildren(img);
			say(`<b>${w}×${h}</b><br>Escolha onde usar. Nada vale no jogo até Salvar.`);
			for (const o of box.querySelectorAll('.ci-opt')) {
				const k = o.dataset.k, c = k === 'card' ? cardCanvas(img) : ItemImage.fit(img, k === 'icon' ? ItemImage.ICON : ItemImage.ART, { magenta, trim: true });
				c.className = k;
				o.querySelector('.ci-pic').replaceChildren(c);
				o.classList.remove('off');
				o.querySelector('input').disabled = false;
			}
			if (first) picked.add(kind || (Math.max(w, h) <= 48 ? 'icon' : ctx.isCard() && w >= 150 ? 'card' : 'art'));
			marks();
		}
		async function read() {
			try {
				for (const item of await navigator.clipboard.read()) {
					const type = item.types.find(t => t.startsWith('image/'));
					if (type) { await put(new File([await item.getType(type)], `colada.${type.split('/')[1]}`, { type })); return; }
				}
				if (!file) say(`O que está copiado não é uma imagem (o <b>endereço</b> dela não serve).<br>${HOW}`, true);
			} catch {   // sem permissão ou sem foco: o Ctrl+V funciona do mesmo jeito
				if (!file) say(HOW);
			}
		}
		say(HOW);
		box.addEventListener('paste', e => {
			const f = imageOf(e.clipboardData);
			e.preventDefault();
			e.stopPropagation();
			if (f) put(f); else say(`O que está copiado não é uma imagem (o <b>endereço</b> dela não serve).<br>${HOW}`, true);
		});
		box.addEventListener('change', e => { const o = e.target.closest('.ci-opt'); if (!o) return; if (e.target.checked) picked.add(o.dataset.k); else picked.delete(o.dataset.k); marks(); });
		box.addEventListener('click', async e => {
			const a = e.target.closest('[data-a]')?.dataset.a;
			if (a === 'read') { zone.focus({ preventScroll: true }); read(); }
			if (a === 'no') closeDialog();
			if (a !== 'ok' || !file || !picked.size) return;
			const list = [...picked], f = file;
			closeDialog();
			for (const k of list) await ctx.use(k, f);
			if (list.length > 1) toast('Imagens prontas; Salve para valer.', 'ok');
		});
		zone.focus({ preventScroll: true });
		if (given) await put(given); else await read();
	}
	return { open };
}

export default { CSS, create, imageOf };
