/**
 * NpcArte — arte de canto do NPC (#1209): a ilustração que aparece ao lado da conversa (o `cutin` do rAthena, arquivos de illust/).
 *   attach(box, { get, pick, fail })   // galeria com busca, "Só as minhas" e envio; `get()` = arquivo escolhido agora, `pick(arquivo)`
 *                                      // devolve { paint, stop }; o HTML vem de HTML e a CSS da janela soma CSS
 *   show(canvas|img, arquivo)          // desenha a arte num <img>, do tamanho do lugar
 *   onScreen({ side, file })           // mostra na tela do jogo como o NPC mostraria, por alguns segundos; hide() tira
 *   storeFile(blob) -> nome           // grava direto, sem diálogo (pacote de NPC)
 *   askUpload(ctx, arquivo, done)      // diálogo de envio (altura na tela, fundo rosa vira transparente); done(nome gravado)
 * Quem grava o arquivo é o launcher (POST /v1/itens/recurso, campo `canto`): só neste PC.
 */
import Client from 'Core/Client.js';
import DB from 'DB/DBManager.js';
import { searchFiles } from 'UI/Components/ItemVisual/ItemVisual.js';
import { launcherUrl } from 'UI/Components/ItemEditor/ItemUpload.js';

const STEP = 60, KEY = 'NpcEditor.artes', MAX_H = 1000, MAX_W = 2000;
export const SIDES = [[0, 'Esquerda'], [1, 'Centro'], [2, 'Direita']];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const isMine = file => /^ro_c_[0-9a-f]{8}\.png$/.test(file);

export const CSS = `
.na{flex:1;min-height:0;display:flex;flex-direction:column;gap:var(--ui-gap)}
.na-bar{display:flex;gap:8px;align-items:center;flex:none}.na-bar .ui-search{flex:1;min-width:0}.na-bar>*{flex:none}
.na-grid{flex:1;min-height:0;overflow:hidden scroll;display:grid;grid-template-columns:repeat(auto-fill,minmax(104px,1fr));grid-auto-rows:148px;gap:6px;padding:6px;border:1px solid var(--ui-line);border-radius:var(--ui-r-sm);background:var(--ui-well);align-content:start;position:relative}
.na-grid.drop{border-color:var(--ui-ac);background:var(--ui-ac-soft)}
.na-cell{display:flex;flex-direction:column;align-items:center;gap:3px;border:1px solid transparent;border-radius:var(--ui-r-sm);cursor:pointer;padding:3px;min-width:0;box-sizing:border-box}
.na-cell:hover{background:var(--ui-tile-h)}.na-cell.on{border-color:var(--ui-ac);background:var(--ui-ac-soft)}
.na-cell img{flex:1;min-height:0;width:100%;object-fit:contain}.na-cell img:not([src]){visibility:hidden}.na-cell small{max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 3px)}
.na-none{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;text-align:center;padding:20px;color:var(--ui-tx-3);pointer-events:none}
.na-up{display:flex;gap:16px;height:360px}.na-up .pv{flex:1;min-width:0;display:flex;align-items:flex-end;justify-content:center;border:1px solid var(--ui-line);border-radius:var(--ui-r-sm);background:var(--ui-well);overflow:hidden}
.na-up canvas{max-width:100%;max-height:100%}.na-up .op{width:220px;flex:none;display:flex;flex-direction:column;gap:10px}
`;
export const HTML = `<div class="na"><div class="na-bar"><input class="na-q" data-ui-search placeholder="Nome do arquivo"><label class="ui-switch"><input type="checkbox" class="na-mine"><i></i>Só as minhas</label><button class="ui-btn na-send">Enviar a minha…</button><input type="file" class="na-file" accept="image/*" hidden></div>
	<div class="na-grid"></div></div>`;

const urlOf = file => new Promise(resolve => { try { Client.loadFile(`${DB.INTERFACE_PATH}illust/${file}`, url => resolve(url || ''), () => resolve('')); } catch { resolve(''); } });
export function show(img, file) {
	if (img.dataset.file === (file || '')) return;
	img.dataset.file = file || '';
	img.removeAttribute('src');
	if (file) urlOf(file).then(url => { if (url && img.dataset.file === file) img.src = url; });
}

// ---------------------------------------------------------------- lista
const mine = () => { try { return JSON.parse(localStorage.getItem(KEY) || '[]').filter(isMine); } catch { return []; } };
function remember(file) { try { localStorage.setItem(KEY, JSON.stringify([file, ...mine().filter(f => f !== file)].slice(0, 300))); } catch { /* sem armazenamento: só nesta visita */ } }
let files = null, loading = null;
function load() {
	if (files) return Promise.resolve(files);
	loading ||= searchFiles('illust.*[.](bmp|png|jpg)$').then(lines => {
		const names = new Set();
		for (const l of lines) { const p = l.trim().split(/[\\/]/), name = p.at(-1); if (p.at(-2) === 'illust' && p.at(-3) !== 'userinterface' && /^[\w.-]{5,60}$/.test(name)) names.add(name); }
		files = [...names].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
		return files;
	}).finally(() => { loading = null; });
	return loading;
}
export function attach(box, { get, pick, fail, upload }) {
	const q = s => box.querySelector(s), grid = q('.na-grid');
	let hits = [], out = 0, timer = 0, ready = false, key = null;
	const seen = new IntersectionObserver(entries => { for (const e of entries) if (e.isIntersecting) { seen.unobserve(e.target); show(e.target.firstChild, e.target.dataset.file); } }, { root: grid, rootMargin: '150px' });
	const note = text => { grid.innerHTML = `<div class="na-none">${esc(text)}</div>`; };
	const draw = () => {
		for (const file of hits.slice(out, out + STEP)) {
			const cell = document.createElement('div');
			cell.className = `na-cell${file === get() ? ' on' : ''}`;
			cell.dataset.file = file;
			cell.title = file;
			cell.innerHTML = `<img alt="" draggable="false"><small>${esc(isMine(file) ? 'Enviada por você' : file)}</small>`;
			grid.append(cell);
			seen.observe(cell);
		}
		out += STEP;
	};
	const find = (force = false) => {
		const text = q('.na-q').value.trim().toLowerCase(), only = q('.na-mine').checked, now = `${text}|${only}`;
		if (!ready) return;
		if (!force && now === key) { for (const c of grid.children) c.classList.toggle('on', c.dataset.file === get()); return; }
		key = now;
		const own = mine(), all = [...own, ...files.filter(f => !own.includes(f))];
		hits = all.filter(f => (!only || isMine(f)) && (!text || f.toLowerCase().includes(text)));
		const cur = hits.indexOf(get());
		if (cur > 0) hits.unshift(...hits.splice(cur, 1));
		out = 0;
		seen.disconnect();
		grid.replaceChildren();
		grid.scrollTop = 0;
		if (hits.length) draw();
		else note(only ? 'Você ainda não enviou nenhuma. Clique em Enviar a minha… ou solte a imagem aqui.' : 'Nenhuma arte com esse nome.');
	};
	const paint = () => {
		if (ready) { find(); return; }
		if (!grid.childElementCount) note('Lendo as artes do jogo…');
		load().then(() => { ready = true; find(true); }).catch(error => { note('Não consegui ler a lista de artes do jogo.'); fail(error); });
	};
	const send = file => { if (file) upload(file, name => { remember(name); q('.na-q').value = ''; pick(name); find(true); }); };
	q('.na-q').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(find, 150); });
	q('.na-mine').addEventListener('change', () => find());
	grid.addEventListener('scroll', () => { if (out < hits.length && grid.scrollTop + grid.clientHeight > grid.scrollHeight - 400) draw(); });
	grid.addEventListener('click', e => { const c = e.target.closest('.na-cell'); if (c) { pick(c.dataset.file); find(); } });
	q('.na-send').addEventListener('click', () => q('.na-file').click());
	q('.na-file').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; send(f); });
	grid.addEventListener('dragover', e => { e.preventDefault(); grid.classList.add('drop'); });
	grid.addEventListener('dragleave', () => grid.classList.remove('drop'));
	grid.addEventListener('drop', e => { e.preventDefault(); grid.classList.remove('drop'); send(e.dataTransfer.files[0]); });
	return { paint, stop: () => seen.disconnect() };
}

// ---------------------------------------------------------------- na tela do jogo
let timer = 0;
export function hide() { clearTimeout(timer); document.getElementById('npc-arte-previa')?.remove(); }
export async function onScreen({ side, file }) {
	hide();
	const url = await urlOf(file);
	if (!url) throw new Error('Não consegui abrir essa arte.');
	const img = new Image();
	img.id = 'npc-arte-previa';
	img.draggable = false;
	img.src = url;
	Object.assign(img.style, { position: 'absolute', zIndex: 40, bottom: 0, pointerEvents: 'none' }, side === 0 ? { left: 0 } : side === 2 ? { right: 0 } : { left: '50%', transform: 'translateX(-50%)' });
	document.body.append(img);
	timer = setTimeout(hide, 5000);
}

// ---------------------------------------------------------------- envio
async function store(canvas) {
	const dados = canvas.toDataURL('image/png').split(',')[1], post = (path, body) => fetch(launcherUrl(path), body ? { method: 'POST', cache: 'no-store', body: JSON.stringify(body), headers: { 'content-type': 'text/plain' } } : { cache: 'no-store' });
	let r;
	try {
		if (!(await (await post('estado')).json()).canto) throw new Error('O launcher aberto é de uma versão sem arte de canto: atualize o launcher.');
		r = await post('recurso', { canto: dados });
	} catch (error) {
		if (error instanceof TypeError) throw new Error('O launcher não respondeu (porta 3340). Ele precisa estar aberto neste PC para gravar a arte.');
		throw error;
	}
	const data = await r.json().catch(() => ({}));
	if (!r.ok) throw new Error(data.erro || `Launcher recusou (${r.status}).`);
	return data.recurso;
}
/** Grava uma imagem que chegou num pacote, sem perguntar: até 500 px de altura. Devolve o nome do arquivo. */
export async function storeFile(blob) {
	const bitmap = await createImageBitmap(blob), k = Math.min(1, 500 / bitmap.height, MAX_W / bitmap.width), canvas = document.createElement('canvas');
	canvas.width = Math.max(16, Math.round(bitmap.width * k));
	canvas.height = Math.max(16, Math.round(bitmap.height * k));
	const ctx = canvas.getContext('2d');
	ctx.imageSmoothingQuality = 'high';
	ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
	const name = await store(canvas);
	remember(name);
	return name;
}
export async function askUpload({ dialog, close, fail }, file, done) {
	let bitmap;
	try { bitmap = await createImageBitmap(file); } catch { fail(new Error('Não consegui abrir essa imagem. Use PNG, JPG, BMP ou WebP.')); return; }
	const top = Math.min(MAX_H, bitmap.height), box = dialog(`<h3>Enviar arte de canto</h3><div class="na-up"><div class="pv"><canvas></canvas></div><div class="op">
			<div>Altura na tela<div class="hint">A largura acompanha.</div></div><div><input type="range" class="ui-range" min="${Math.min(100, top)}" max="${top}" value="${Math.min(500, top)}"><output></output></div>
			<label class="ui-switch" title="Rosa puro (255, 0, 255) é o transparente das imagens antigas do jogo"><input type="checkbox" class="pink" checked><i></i>Rosa vira transparente</label>
			<span class="hint">Para o fundo sumir, envie um PNG já com fundo transparente.</span></div></div>
		<div class="acts"><span class="grow"></span><button class="ui-btn ghost" data-b="no">Cancelar</button><button class="ui-btn pri" data-b="ok">Enviar</button></div>`);
	const canvas = box.querySelector('canvas'), range = box.querySelector('.ui-range'), ok = box.querySelector('[data-b=ok]');
	let raw = null;
	/** Sem o rosa, no tamanho original (encolher antes misturaria o rosa na borda); uma vez só, para o slider não travar com imagem grande. */
	const clean = () => {
		if (raw) return raw;
		raw = new OffscreenCanvas(bitmap.width, bitmap.height);
		const rc = raw.getContext('2d');
		rc.drawImage(bitmap, 0, 0);
		const d = rc.getImageData(0, 0, raw.width, raw.height), p = d.data;
		for (let i = 0; i < p.length; i += 4) if (p[i] > 250 && p[i + 1] < 5 && p[i + 2] > 250) p[i + 3] = 0;
		rc.putImageData(d, 0, 0);
		return raw;
	};
	const draw = () => {
		const h = Number(range.value), k = Math.min(h / bitmap.height, MAX_W / bitmap.width);
		canvas.width = Math.max(16, Math.round(bitmap.width * k));
		canvas.height = Math.max(16, Math.round(bitmap.height * k));
		const ctx = canvas.getContext('2d', { willReadFrequently: true });
		ctx.imageSmoothingQuality = 'high';
		ctx.drawImage(box.querySelector('.pink').checked ? clean() : bitmap, 0, 0, canvas.width, canvas.height);
		box.querySelector('output').textContent = `${canvas.width} × ${canvas.height} px`;
	};
	draw();
	range.addEventListener('input', draw);
	box.querySelector('.pink').addEventListener('change', draw);
	box.querySelector('[data-b=no]').addEventListener('click', close);
	ok.addEventListener('click', async () => {
		ok.disabled = true;
		try { const name = await store(canvas); close(); done(name); } catch (error) { ok.disabled = false; fail(error); }
	});
}
