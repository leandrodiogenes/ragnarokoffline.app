/**
 * NpcSprite — enviar um desenho próprio de NPC (#1210): par .spr + .act (soltos, .zip ou pasta) ou imagens comuns, animadas ou não.
 *   send(ctx, { files | drop | folder, swap, done })
 *     files: File[] escolhidos; drop: DataTransfer; folder: true abre a escolha de pasta; swap: desenho próprio a trocar ({ id, name })
 *     ctx: { dialog, close, fail, call };  done(resposta do servidor, com `id` e `d`)
 *   moves(mob) -> { frames, dirs, walks }   // o que o .act tem: quadros parado, direções diferentes e se anda
 * O arquivo é gravado pelo launcher (POST /v1/itens/sprite, peca "npc"); o número do desenho quem dá é o servidor do jogo.
 */
import Intake from 'UI/Components/SpriteKit/SpriteIntake.js';
import SpriteFile from 'UI/Components/SpriteKit/SpriteFile.js';
import SpriteMake from 'UI/Components/SpriteKit/SpriteMake.js';
import ItemImage from 'UI/Components/ItemEditor/ItemImage.js';
import { launcherUrl } from 'UI/Components/ItemEditor/ItemUpload.js';
import { drawMob, mobOfBytes } from 'UI/Components/BestiarioWindow/MobSprite.js';

export const ACCEPT = '.spr,.act,.zip,image/*';
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const DIRS = ['frente', 'sudoeste', 'oeste', 'noroeste', 'costas', 'nordeste', 'leste', 'sudeste'];

export const CSS = `
.nz{display:flex;gap:16px;height:380px}.nz .pv{flex:1;min-width:0;position:relative;border:1px solid var(--ui-line);border-radius:var(--ui-r-sm);background:var(--ui-well);overflow:hidden}
.nz canvas{width:100%;height:100%;display:block}.nz .pv button{position:absolute;bottom:6px}.nz .pv .l{left:6px}.nz .pv .r{right:6px}.nz .pv span{position:absolute;left:44px;right:44px;bottom:12px;text-align:center;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px)}
.nz .op{width:270px;flex:none;display:flex;flex-direction:column;gap:9px}.nz .op>.ui-seg{align-self:flex-start}.nz .op output{color:var(--ui-tx-2);font-variant-numeric:tabular-nums}
.nz .has{display:flex;flex-direction:column;gap:3px;min-height:64px}.nz .has .ok{color:var(--ui-ok)}.nz .has .no{color:var(--ui-tx-3)}
.nz .wn{flex:1;min-height:0;overflow:hidden auto;color:var(--ui-warn);font-size:calc(var(--ui-fs) - 1px)}
.nz .rg{display:flex;gap:8px;align-items:center}.nz .rg .ui-range{flex:1;min-width:0}.nz .rg output{width:62px;flex:none;text-align:right}
.nz-pairs{flex:1;min-height:200px;max-height:50vh;overflow:auto}.nz-pairs .ui-li .nm{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
`;

const seen = anim => (anim?.layers || []).filter(l => l.index >= 0);
const shape = list => JSON.stringify((list?.animations || []).map(a => seen(a).map(l => [l.index, l.spr_type, l.is_mirror, l.pos, l.scale, l.angle])));
export function moves(mob) {
	const { actions } = mob.act, group = g => actions.slice(g * 8, g * 8 + 8), idle = group(0).map(shape), walk = group(1).map(shape), drawn = list => (list?.animations || []).some(a => seen(a).length);
	return { frames: Math.max(1, ...group(0).map(a => a.animations.length)), dirs: Math.max(1, new Set(idle).size), walks: actions.length >= 16 && group(1).some(drawn) && walk.join() !== idle.join() };
}

export async function store(spr, act) {
	const post = (path, body) => fetch(launcherUrl(path), body ? { method: 'POST', cache: 'no-store', body: JSON.stringify(body), headers: { 'content-type': 'text/plain' } } : { cache: 'no-store' });
	let r;
	try {
		if (!(await (await post('estado')).json()).npc) throw new Error('O launcher aberto é de uma versão sem desenho de NPC: atualize o launcher.');
		r = await post('sprite', { id: 1, peca: 'npc', blobs: [ItemImage.b64(spr), ItemImage.b64(act)], arquivos: { 'corpo.spr': 0, 'corpo.act': 1 } });
	} catch (error) {
		if (error instanceof TypeError) throw new Error('O launcher não respondeu (porta 3340). Ele precisa estar aberto neste PC para gravar o desenho.');
		throw error;
	}
	const data = await r.json().catch(() => ({}));
	if (!r.ok) throw new Error(data.erro || `Launcher recusou (${r.status}).`);
	return data.arquivo;
}

/** O diálogo final. `make()` devolve { spr, act }; com `pics`, há altura e tempo para escolher. */
function review(ctx, { name, make, pics = null, warns = [], swap, done }) {
	const high = pics ? Math.max(...pics.frames.map(f => f.height)) : 0, top = Math.min(600, Math.max(high, 100)), many = pics?.frames.length > 1;
	const box = ctx.dialog(`<h3>${swap ? `Trocar o desenho ${esc(swap.name)}` : 'Enviar desenho'}</h3><div class="nz"><div class="pv"><canvas></canvas><button class="ui-iconbtn l" title="Girar">↺</button><span></span><button class="ui-iconbtn r" title="Girar">↻</button></div><div class="op">
			<div><div>Nome do desenho</div><input class="ui-input nz-name" maxlength="40" style="width:100%;box-sizing:border-box"></div>
			<span class="ui-seg"><button data-act="0" class="on">Parado</button><button data-act="1">Andando</button></span>
			<div class="has"></div>
			${pics ? `<div><div>Altura no jogo</div><div class="rg"><input type="range" class="ui-range nz-h" min="16" max="${top}" value="${Math.min(100, top)}"><output></output></div><span class="hint">Um personagem tem cerca de 100 px.</span></div>
			${many ? `<div><div>Tempo de cada quadro</div><div class="rg"><input type="range" class="ui-range nz-d" min="40" max="600" step="10" value="${Math.min(600, Math.max(40, pics.delay))}"><output></output></div></div>` : ''}
			<label class="ui-switch" title="Rosa puro (255, 0, 255) é o transparente das imagens antigas do jogo"><input type="checkbox" class="nz-pink" checked><i></i>Rosa vira transparente</label>` : ''}
			<div class="wn">${warns.map(w => `<div>${esc(w)}</div>`).join('')}</div></div></div>
		<div class="acts"><span class="grow"></span><button class="ui-btn ghost" data-b="no">Cancelar</button><button class="ui-btn pri" data-b="ok">${swap ? 'Trocar' : 'Enviar'}</button></div>`);
	const q = s => box.querySelector(s), canvas = q('canvas'), ok = q('[data-b=ok]'), title = q('.nz-name');
	let now = null, mob = null, found = null, dir = 0, action = 0, timer = 0, raf = 0, last = 0;
	title.value = (swap?.name || name || '').slice(0, 40);
	function build() {
		try {
			now = make({ height: Number(q('.nz-h')?.value) || 0, delay: Number(q('.nz-d')?.value) || 150, pink: !!q('.nz-pink')?.checked });
			mob = mobOfBytes(now.spr, now.act);
			found = moves(mob);
		} catch (error) { now = mob = null; ctx.fail(error); }
		if (pics && now) { q('.nz-h').nextElementSibling.textContent = `${now.height} px`; if (many) q('.nz-d').nextElementSibling.textContent = `${q('.nz-d').value} ms`; }
		if (mob) q('.has').innerHTML = `<span class="${found.frames > 1 ? 'ok' : 'no'}">${found.frames > 1 ? `✓ Animado, ${found.frames} quadros` : 'Imagem parada'}</span><span class="${found.walks ? 'ok' : 'no'}">${found.walks ? '✓ Tem animação de andar' : 'Não tem animação de andar'}</span><span class="${found.dirs > 1 ? 'ok' : 'no'}">${found.dirs > 1 ? `✓ ${found.dirs} direções` : 'O mesmo desenho para todos os lados'}</span>`;
		q('[data-act="1"]').disabled = !found?.walks;
		check();
	}
	const check = () => { ok.disabled = !mob || !title.value.trim(); q('.pv span').textContent = DIRS[dir]; };
	function tick(at) {
		if (!canvas.isConnected) return;
		raf = requestAnimationFrame(tick);
		if (at - last < 40 || !mob) return;
		last = at;
		const { clientWidth: w, clientHeight: h } = canvas;
		if (w && (canvas.width !== w || canvas.height !== h)) { canvas.width = w; canvas.height = h; }
		drawMob(canvas, mob, { action, direction: dir, max: 3 });
	}
	title.addEventListener('input', check);
	for (const c of ['.nz-h', '.nz-d', '.nz-pink']) q(c)?.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(build, 80); });
	q('.l').addEventListener('click', () => { dir = (dir + 7) % 8; check(); });
	q('.r').addEventListener('click', () => { dir = (dir + 1) % 8; check(); });
	for (const b of box.querySelectorAll('[data-act]')) b.addEventListener('click', () => { action = Number(b.dataset.act); for (const x of box.querySelectorAll('[data-act]')) x.classList.toggle('on', x === b); });
	q('[data-b=no]').addEventListener('click', ctx.close);
	ok.addEventListener('click', async () => {
		ok.disabled = true;
		clearTimeout(timer);
		build();
		ok.disabled = true;
		try {
			if (!now) return;
			const file = await store(now.spr, now.act), got = await ctx.call(`desenho ${swap?.id || 0} ${file} ${encodeURIComponent(title.value.trim())} ${found.walks ? 1 : 0}`);
			ctx.close();
			done(got);
		} catch (error) { check(); ctx.fail(error); }
	});
	build();
	raf ||= requestAnimationFrame(tick);
}

async function fromPair(ctx, pair, more) {
	if (!pair.spr || !pair.act) throw new Error(`Falta o .${pair.spr ? 'act' : 'spr'} de ${pair.name}: o desenho precisa dos dois.`);
	const [spr, act] = [await pair.spr.read(), await pair.act.read()], r = SpriteFile.inspect(spr, act, { actions: ['Parado'], anchors: false });
	if (r.errors.length) throw new Error(r.errors[0]);
	review(ctx, { name: pair.name, make: () => ({ spr, act }), warns: r.warns, ...more });
}
function choosePair(ctx, pairs, more) {
	const row = p => `<div class="ui-li" data-i="${pairs.indexOf(p)}"><span class="nm">${esc(p.name)}</span>${p.spr && p.act ? '' : `<span class="ui-tag warn">sem .${p.spr ? 'act' : 'spr'}</span>`}</div>`;
	const list = t => pairs.filter(p => !t || p.name.toLowerCase().includes(t)).slice(0, 300).map(row).join('') || '<div class="ui-empty">Nenhum desenho com esse nome.</div>';
	const box = ctx.dialog(`<h3>Qual desenho usar?</h3><p>Achei ${pairs.length.toLocaleString('pt-BR')} desenhos aí.</p><input class="nz-q" data-ui-search placeholder="Nome do arquivo"><div class="ui-panel ui-list nz-pairs">${list('')}</div><div class="acts"><span class="grow"></span><button class="ui-btn ghost" data-b="no">Cancelar</button></div>`);
	box.querySelector('.nz-q').addEventListener('input', e => { box.querySelector('.nz-pairs').innerHTML = list(e.target.value.trim().toLowerCase()); });
	box.addEventListener('click', e => { const li = e.target.closest('[data-i]'); if (e.target.closest('[data-b]')) ctx.close(); else if (li) fromPair(ctx, pairs[Number(li.dataset.i)], more).catch(ctx.fail); });
}
export async function send(ctx, { files = null, drop = null, folder = false, swap = null, done }) {
	try {
		const loose = files || (drop ? [...drop.files] : []), images = loose.filter(f => SpriteMake.IMAGE.test(f.name));   // antes de qualquer await: o navegador esvazia o drop
		if (images.length && images.length === loose.length) {
			const pics = await SpriteMake.open(images);
			review(ctx, { name: images[0].name.replace(/\.[^.]+$/, ''), pics, make: o => SpriteMake.build(pics.frames, o), warns: pics.cut ? [`A animação foi cortada em ${SpriteMake.MAX_FRAMES} quadros.`] : [], swap, done });
			return;
		}
		const got = drop ? await Intake.fromDrop(drop) : folder ? await Intake.choose({ folder: true }) : await Intake.fromInput(files);
		if (!got) return;
		const pairs = Intake.pairs(got);
		if (!pairs.length) throw new Error('Não achei imagem nem par .spr e .act aí.');
		if (pairs.length === 1) await fromPair(ctx, pairs[0], { swap, done }); else choosePair(ctx, pairs, { swap, done });
	} catch (error) { ctx.fail(error); }
}
