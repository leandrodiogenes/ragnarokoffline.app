/**
 * CartaMonta — montar a ilustração de uma carta dentro do jogo (#1697): Editor de itens → aba Visual → Montar carta….
 *
 * O monstro dá o nome e o elemento; a moldura vem do Tipo da carta (aba Dados) ou, no automático, do monstro; a arte vem de fora (nano banana pela web, de graça): Copiar sprite, Copiar prompt e, de volta,
 * Ctrl+V, "Do meu PC…" ou arrastar o arquivo até a carta. A arte se enquadra arrastando e com a roda do mouse. "Usar na carta" põe no rascunho
 * do item (300×400, vale ao Salvar) e guarda nos originais do launcher a arte e a carta grande. O desenho é do CartaArte.
 *
 *   const carta = CartaMonta.create({ dialog, closeDialog, toast, esc, prefs, call, id: () => sel, name: () => nome, type: () => 0-3, use: (canvas, originais) => {} });
 *   carta.open();              // cada item lembra o que estava montado enquanto o jogo está aberto
 */
import { bounds, drawMob, loadMob } from 'UI/Components/BestiarioWindow/MobSprite.js';
import { ELEMENTS } from 'UI/Components/CacadasWindow/CacadasShared.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import CartaArte from './CartaArte.js';
import ItemImage from './ItemImage.js';
import MobPicker from './MobPicker.js';
import MOB_NAMES from './MobNames.js';
import { imageOf } from './ColarImagem.js';

const EN = ['neutral', 'water', 'earth', 'fire', 'wind', 'poison', 'holy', 'shadow', 'ghost', 'undead'];
const POSES = ['Parado', 'Andando', 'Atacando'];
const ZOOM = 4;
export const PROMPT = `Illustration for a Ragnarok Online monster card, based on the attached pixel art sprite of "{nome}".
Keep the same character design, colors, clothes, weapons and pose idea of the sprite, redrawn as a detailed 2D anime fantasy painting with clean line art and soft cel shading.
Full body, centered, seen slightly from the front, filling most of the picture. Leave a little empty space at the top and keep the bottom right corner free of important details.
Background: a full scene that matches the character and the {elemento} element.
Vertical image, 3:4. No text, no frame, no border, no logo, no watermark.`;

export const CSS = `
.cm-wrap{flex:1;min-height:0;display:flex;gap:14px}
.cm-view{flex:none;height:100%;aspect-ratio:3/4;max-width:52%;position:relative;border-radius:var(--ui-r-md);background:var(--ui-well);outline:none;touch-action:none;display:grid;place-items:center;overflow:hidden}
.cm-view canvas{width:100%;height:100%;object-fit:contain;display:block}
.cm-view.art{cursor:grab}.cm-view.drag{cursor:grabbing}
.cm-view:focus-visible,.cm-view.over{box-shadow:0 0 0 2px var(--ui-ac)}
.cm-empty{position:absolute;inset:12% 10%;display:grid;place-items:center;text-align:center;color:var(--ui-tx-2);pointer-events:none}
.cm-view.art .cm-empty{visibility:hidden}
.cm-side{flex:1;min-width:0;overflow:auto;display:flex;flex-direction:column;gap:10px;padding-right:4px}
.cm-side .ui-card{flex:none}
.cm-mob{display:flex;align-items:center;gap:10px;min-height:72px}
.cm-mob canvas{width:72px;height:72px;flex:none}
.cm-mob .t{flex:1;min-width:0}
.cm-mob b,.cm-mob small{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cm-mob small{color:var(--ui-tx-3)}
.cm-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.cm-row>.l{width:66px;flex:none;color:var(--ui-tx-2)}
.cm-row .ui-input.nm{flex:1;min-width:140px}
.cm-row .ui-range{flex:1}
.cm-side textarea{width:100%;height:104px;resize:vertical;box-sizing:border-box}
`;

export function create(ctx) {
	const { dialog, closeDialog, toast, esc, prefs } = ctx;
	const made = new Map();   // item -> o que estava montado

	const fullName = m => (MOB_NAMES[m.id]?.startsWith(m.name) ? MOB_NAMES[m.id] : m.name);   // o servidor corta o nome em 24 letras
	/** O monstro da carta pelo nome dela: igual, ou o que começa por ele ("Hadrian Card" → Hadrian, Deposed King); chefe na frente. */
	function guess(cardName) {
		const want = MobPicker.lower(cardName).replace(/\s*card$/, '').replace(/^the\s+/, '').trim(), first = want.split(/\s*[&,]\s*/)[0];
		if (!first) return null;
		let best = null, top = 0;
		for (const m of cat.mobs.values()) {
			const n = MobPicker.lower(m.en).replace(/^the\s+/, ''), score = (n === want ? 8 : n.startsWith(first) && !/[a-z0-9]/.test(n[first.length] || '') ? 4 : 0);
			if (score && score * 4 + m.boss * 2 + (m.maps.length ? 1 : 0) > top) { best = m; top = score * 4 + m.boss * 2 + (m.maps.length ? 1 : 0); }
		}
		return best;
	}
	let cat = null;
	function setMob(st, m) {
		st.mob = m?.id || 0;
		if (!m) return;
		st.name = fullName(m);
		st.ele = m.ele;
		st.lv = Math.max(1, Math.min(4, m.eleLv || 1));
		const type = ctx.type();
		st.frame = (type ? type === 3 : m.boss === 2) ? 'mvp' : 'normal';
	}

	async function open() {
		const id = ctx.id();
		if (!id) return;
		try { [cat] = await Promise.all([MobPicker.load(ctx.call), CartaArte.ready()]); } catch (error) { toast(error.message || String(error), 'bad'); return; }
		if (ctx.id() !== id) return;   // trocou de item enquanto carregava
		let st = made.get(id);
		if (!st) {
			made.set(id, st = { art: null, file: null, zoom: 1, x: 0, y: 0, frame: 'normal', name: ctx.name().replace(/\s*card$/i, ''), ele: 0, lv: 1, mob: 0, pose: 0, dir: 0 });
			const title = st.name;
			setMob(st, guess(ctx.name()));
			if (title.includes('&')) st.name = title;   // dois monstros na mesma carta (Sunna & Mani)
		}
		show(st);
	}

	/** Todos os monstros à mostra: os chefes das dungeons não nascem em mapa. */
	function pickMob(st) {
		const box = dialog(`<h3>Monstro da carta</h3>${MobPicker.HTML}
			<div class="acts"><span class="grow"></span><button class="ui-btn ghost" data-a="back">Voltar</button><button class="ui-btn pri" data-a="pick" disabled>Usar este</button></div>`, 'wide');
		const pick = MobPicker.attach(box, { prefs: { ...prefs, dropAnyMob: true, save() {} }, one: true, start: st.mob ? [st.mob] : [], changed: set => { box.querySelector('[data-a="pick"]').disabled = !set.size; } });
		box.addEventListener('click', e => {
			const a = e.target.closest('[data-a]')?.dataset.a;
			if (!a) return;
			const m = MobPicker.mobOf([...pick.chosen][0]);
			if (a === 'pick' && m && m.id !== st.mob) setMob(st, m);
			show(st);
		});
		pick.focus();
	}

	/** O sprite do monstro ampliado sem borrar, num fundo liso, para mandar à IA. */
	async function spritePng(st) {
		const mob = st.mob && await loadMob(st.mob);
		if (!mob) throw new Error('Este monstro não tem desenho para copiar. Escolha outro.');
		const box = bounds(mob, st.pose, [st.dir]), w = box.x2 - box.x1, h = box.y2 - box.y1, k = Math.max(1, Math.min(12, Math.floor(1000 / Math.max(w, h))));
		const c = document.createElement('canvas');
		c.width = Math.ceil(w * k) + 80;
		c.height = Math.ceil(h * k) + 80;
		drawMob(c, mob, { action: st.pose, direction: st.dir, time: 0, max: k, box });
		const x = c.getContext('2d');
		x.setTransform(1, 0, 0, 1, 0, 0);   // o drawMob deixa a escala dele no canvas
		x.globalCompositeOperation = 'destination-over';
		x.fillStyle = '#ffffff';   // tema: dado (imagem que sai do jogo)
		x.fillRect(0, 0, c.width, c.height);
		return blobOf(c);
	}
	const blobOf = (canvas, type = 'image/png', q) => new Promise((ok, no) => canvas.toBlob(b => (b ? ok(b) : no(new Error('Não consegui gerar a imagem.'))), type, q));
	function download(blob, name) {
		const a = document.createElement('a');
		a.href = URL.createObjectURL(blob);
		a.download = name;
		document.body.append(a);
		a.click();
		a.remove();
		setTimeout(() => URL.revokeObjectURL(a.href), 30000);
	}
	const fileName = st => (st.name || 'carta').replace(/[\\/:*?"<>|]+/g, ' ').trim();
	/** Um arquivo dos originais do launcher (até 4 MB cada): o que passa disso vai em WebP. */
	async function original(nome, blob) {
		if (blob.size > 3.9e6) {
			const img = await ItemImage.loadImage(blob), c = document.createElement('canvas'), k = Math.min(1, 2400 / Math.max(img.naturalWidth, img.naturalHeight));
			c.width = Math.round(img.naturalWidth * k);
			c.height = Math.round(img.naturalHeight * k);
			c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
			blob = await blobOf(c, 'image/webp', 0.92);
			nome = nome.replace(/\.\w+$/, '.webp');
		}
		return { nome, dados: ItemImage.b64(new Uint8Array(await blob.arrayBuffer())) };
	}

	function show(st) {
		const box = dialog(`<h3>Montar carta</h3>
			<div class="cm-wrap">
				<div class="cm-view" tabindex="0"><canvas width="${CartaArte.W}" height="${CartaArte.H}"></canvas><div class="cm-empty"><div>Cole a arte aqui com <b>Ctrl+V</b><br>ou arraste o arquivo até a carta.</div></div></div>
				<div class="cm-side">
					<div class="ui-card"><h3 class="ui-sec">1. Monstro</h3><div class="ui-card-body">
						<div class="cm-mob"><canvas width="144" height="144"></canvas><div class="t"><b></b><small></small></div><button class="ui-btn sm" data-a="mob">Trocar monstro…</button></div>
						<div class="cm-row"><span class="l">Nome</span><input class="ui-input nm" maxlength="60"></div>
						<div class="cm-row"><span class="l">Selo</span><span class="ui-select"><select class="cm-ele" title="A cor da bolinha é o elemento do monstro">${ELEMENTS.map((n, i) => `<option value="${i}">${n}</option>`).join('')}</select></span>
							<span class="ui-seg cm-lv" title="O número é o nível do elemento">${[1, 2, 3, 4].map(n => `<button data-lv="${n}">${n}</button>`).join('')}</span></div>
						<div class="cm-row"><span class="l">Moldura</span><span class="ui-seg cm-fr">${CartaArte.FRAMES.map(([k, l, tip]) => `<button data-f="${k}" title="${tip}">${l}</button>`).join('')}</span></div></div></div>
					<div class="ui-card"><h3 class="ui-sec">2. Arte</h3><div class="ui-card-body">
						<div class="cm-row"><span class="l">Pose</span><span class="ui-seg cm-pose">${POSES.map((l, i) => `<button data-p="${i}">${l}</button>`).join('')}</span><button class="ui-btn sm ghost" data-a="turn" title="Vira o sprite para o lado seguinte">Girar</button></div>
						<div class="cm-row"><span class="l">Gerar</span><button class="ui-btn sm" data-a="sprite" title="Copia o sprite ampliado, em fundo branco">Copiar sprite</button><button class="ui-btn sm" data-a="prompt" title="Copia o prompt daqui de baixo com o nome e o elemento deste monstro">Copiar prompt</button></div>
						<div class="cm-row"><span class="l">Trazer</span><button class="ui-btn sm" data-a="paste" title="A imagem copiada no navegador (botão direito → Copiar imagem). Ctrl+V faz o mesmo">Colar arte</button><button class="ui-btn sm" data-a="file">Do meu PC…</button></div>
						<div class="cm-row"><span class="l">Zoom</span><label class="ui-range"><input type="range" class="cm-zoom" min="100" max="${ZOOM * 100}" step="1"><output></output></label><button class="ui-btn sm ghost" data-a="center">Centralizar</button></div>
						<div class="hint">Arraste a arte na carta para enquadrar; a roda do mouse dá zoom.</div></div></div>
					<div class="ui-card"><h3 class="ui-sec">Prompt</h3><div class="ui-card-body">
						<textarea class="ui-input" spellcheck="false" title="{nome} e {elemento} viram os do monstro ao copiar"></textarea>
						<div class="cm-row"><button class="ui-btn sm ghost" data-a="reset">Voltar ao padrão</button><span class="hint">Fica salvo e vale para as próximas cartas.</span></div></div></div>
				</div>
			</div>
			<div class="acts"><button class="ui-btn ghost" data-a="png" title="Baixa a carta em 864×1152">Baixar PNG grande</button><span class="grow"></span><button class="ui-btn ghost" data-a="no">Cancelar</button><button class="ui-btn pri" data-a="ok">Usar na carta</button></div>`, 'wide');
		const q = s => box.querySelector(s), view = q('.cm-view'), canvas = view.querySelector('canvas'), zoom = q('.cm-zoom'), prompt = q('textarea');
		let frame = 0, busy = false;
		const m = MobPicker.mobOf(st.mob);
		q('.cm-mob b').textContent = m ? fullName(m) : 'Nenhum monstro escolhido';
		q('.cm-mob small').textContent = m ? MobPicker.line(m) : 'Escolha um para copiar o sprite e preencher o selo.';
		q('.nm').value = st.name;
		q('.cm-ele').value = st.ele;
		prompt.value = prefs.cardPrompt || PROMPT;

		const thumb = () => loadMob(st.mob).then(mob => { const c = q('.cm-mob canvas'); if (mob && c) drawMob(c, mob, { action: st.pose, direction: st.dir, time: 0, max: 2 }); }).catch(() => {});
		const paint = () => { frame ||= requestAnimationFrame(() => { frame = 0; if (canvas.isConnected) CartaArte.draw(canvas, st); }); };
		const marks = () => {
			for (const [s, k, v] of [['.cm-lv', 'lv', st.lv], ['.cm-fr', 'f', st.frame], ['.cm-pose', 'p', st.pose]]) for (const b of q(s).children) b.classList.toggle('on', b.dataset[k] === String(v));
			view.classList.toggle('art', !!st.art);
			zoom.value = Math.round(st.zoom * 100);
			zoom.disabled = q('[data-a="center"]').disabled = !st.art;
			q('.ui-range output').textContent = `${zoom.value}%`;
			q('[data-a="ok"]').disabled = q('[data-a="png"]').disabled = !st.art || busy;
			q('[data-a="sprite"]').disabled = q('[data-a="turn"]').disabled = !st.mob;
			paint();
		};
		async function put(file) {
			try {
				const img = await ItemImage.loadImage(file);
				Object.assign(st, { art: img, file, zoom: 1, x: 0, y: 0 });
				if (view.isConnected) marks();
			} catch { toast('Não consegui ler esta imagem (PNG, JPG, WEBP, GIF ou BMP).', 'bad'); }
		}
		/** Zoom em volta de um ponto da carta (0-1): o que está sob o mouse fica no lugar. */
		function zoomTo(next, px = 0.5, py = 0.5) {
			if (!st.art) return;
			next = Math.max(1, Math.min(ZOOM, next));
			const a = CartaArte.slack(st.art, st.zoom), b = CartaArte.slack(st.art, next), r = next / st.zoom;
			for (const [k, p, size] of [['x', px, CartaArte.W], ['y', py, CartaArte.H]]) {
				const at = (p - 0.5) * size, moved = at - (at - st[k] * a[k]) * r;
				st[k] = b[k] ? Math.max(-1, Math.min(1, moved / b[k])) : 0;
			}
			st.zoom = next;
			marks();
		}

		// arrastar a arte
		let grab = null;
		view.addEventListener('pointerdown', e => {
			view.focus({ preventScroll: true });
			if (!st.art || e.button) return;
			grab = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: st.x, sy: st.y };
			view.setPointerCapture(e.pointerId);
			view.classList.add('drag');
		});
		view.addEventListener('pointermove', e => {
			if (grab?.id !== e.pointerId) return;
			const r = canvas.getBoundingClientRect(), k = CartaArte.W / r.width, room = CartaArte.slack(st.art, st.zoom);
			if (room.x) st.x = Math.max(-1, Math.min(1, grab.sx + (e.clientX - grab.x) * k / room.x));
			if (room.y) st.y = Math.max(-1, Math.min(1, grab.sy + (e.clientY - grab.y) * k / room.y));
			paint();
		});
		for (const t of ['pointerup', 'pointercancel']) view.addEventListener(t, () => { grab = null; view.classList.remove('drag'); });
		view.addEventListener('wheel', e => {
			e.preventDefault();
			e.stopPropagation();
			const r = canvas.getBoundingClientRect();
			zoomTo(st.zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08), (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
		}, { passive: false });
		// arquivo arrastado até a carta: o jogo e o navegador não recebem
		for (const t of ['dragover', 'dragleave', 'drop']) box.addEventListener(t, e => {
			e.preventDefault();
			e.stopPropagation();
			view.classList.toggle('over', t === 'dragover');
			if (t === 'drop' && e.dataTransfer?.files?.[0]) put(e.dataTransfer.files[0]);
		});
		box.addEventListener('paste', e => {
			const f = imageOf(e.clipboardData);
			if (!f) return;   // texto colado num campo segue como sempre
			e.preventDefault();
			e.stopPropagation();
			put(f);
		});
		box.addEventListener('input', e => {
			if (e.target.matches('.nm')) { st.name = e.target.value.trim(); paint(); }
			if (e.target === zoom) zoomTo(zoom.value / 100);
			if (e.target === prompt) { prefs.cardPrompt = prompt.value.trim() && prompt.value !== PROMPT ? prompt.value : ''; prefs.save?.(); }
		});
		q('.cm-ele').addEventListener('change', e => { st.ele = Number(e.target.value); paint(); });

		const act = {
			mob: () => pickMob(st),
			turn: () => { st.dir = (st.dir + 1) % 8; thumb(); },
			async sprite() {
				const png = spritePng(st);
				try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]); toast('Sprite copiado: cole no nano banana.', 'ok'); }
				catch { download(await png, `${fileName(st)} - sprite.png`); toast('Não deu para copiar; baixei o sprite em PNG.', 'warn'); }
			},
			async prompt() {
				const line = prompt.value.replaceAll('{nome}', st.name).replaceAll('{elemento}', EN[st.ele] || EN[0]), ok = await UiTheme.copyText(line);
				toast(ok ? 'Prompt copiado.' : 'Não deu para copiar o prompt.', ok ? 'ok' : 'bad');
			},
			reset: () => { prompt.value = PROMPT; prefs.cardPrompt = ''; prefs.save?.(); },
			async paste() {
				view.focus({ preventScroll: true });
				let items;
				try { items = await navigator.clipboard.read(); } catch { toast('Clique na carta e aperte Ctrl+V.', 'warn'); return; }
				for (const item of items) { const type = item.types.find(t => t.startsWith('image/')); if (type) return put(await item.getType(type)); }
				toast('O que está copiado não é uma imagem.', 'warn');
			},
			file() {
				const input = document.createElement('input');
				input.type = 'file';
				input.accept = 'image/png,image/jpeg,image/webp,image/gif,image/bmp';
				input.addEventListener('change', () => input.files?.[0] && put(input.files[0]), { once: true });
				input.click();
			},
			center: () => { Object.assign(st, { zoom: 1, x: 0, y: 0 }); marks(); },
			async png() { download(await blobOf(CartaArte.draw(document.createElement('canvas'), st)), `${fileName(st)}.png`); toast('Carta baixada em 864×1152.', 'ok'); },
			no: () => closeDialog(),
			async ok() {
				busy = true;
				marks();
				try {
					const big = CartaArte.draw(document.createElement('canvas'), st);
					const originais = await Promise.all([original('ilustracao-carta-grande.png', await blobOf(big)), original(`ilustracao-arte.${(st.file.type.split('/')[1] || 'png').replace('jpeg', 'jpg')}`, st.file)]);
					if (!view.isConnected) return;   // fechou no meio
					closeDialog();
					ctx.use(big, originais);
				} finally { busy = false; if (view.isConnected) marks(); }
			},
		};
		box.addEventListener('click', e => {
			const b = e.target.closest('button');
			if (!b) return;
			const { a, lv, f, p } = b.dataset;
			if (lv) st.lv = Number(lv);
			if (f) st.frame = f;
			if (p) { st.pose = Number(p); thumb(); }
			if (lv || f || p) marks();
			if (a) Promise.resolve(act[a]?.()).catch(error => toast(error.message || String(error), 'bad'));
		});
		thumb();
		marks();
		view.focus({ preventScroll: true });
	}
	return { open };
}

export default { CSS, PROMPT, create };
