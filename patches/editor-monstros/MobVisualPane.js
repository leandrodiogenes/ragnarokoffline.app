/**
 * MobVisualPane — aba Aparência do Editor de monstros (#1049, DEC-43): nome (só do criado), desenho, cor e tamanho.
 *
 * - Desenho: o do jogo, o de outro monstro ou arquivo próprio (.spr + .act, .zip ou pasta; botão ou arrastar até a prévia).
 * - Cor: matiz, saturação e brilho por cima do desenho que está valendo; vira um arquivo próprio. O desenho do jogo nunca é tocado.
 * - Nada é gravado antes do Salvar: os bytes ficam na aba do monstro (`ctx.art()`), e o rascunho marca `s=novo` (MobExtra.PENDING).
 * - `upload(id, art)` manda ao launcher (POST /v1/itens/sprite, peca "monstro") e devolve o nome do arquivo.
 * - Sons (#1217): os .wav enviados junto que o .act cita vão antes (/v1/itens/sons), ganham nome próprio e o .act passa a citar esse nome.
 *   Som do jogo nunca é trocado; som citado e não enviado continua sendo o do jogo.
 * - Os sons moram no desenho (aba Sons, #1224). Trocou o desenho: valem os sons do novo, com "Manter os meus sons" no aviso. O que o rascunho
 *   guarda do desenho está em MobArt.
 */
import MobLook from 'DB/Monsters/MobLook.js';
import { createViewer, pixelTools } from 'UI/Components/SpriteViewer/SpriteViewer.js';
import { loadMob, mobOfBytes, mobSource } from 'UI/Components/BestiarioWindow/MobSprite.js';
import SpriteFile from 'UI/Components/SpriteKit/SpriteFile.js';
import SpriteColor from 'UI/Components/SpriteKit/SpriteColor.js';
import Intake from 'UI/Components/SpriteKit/SpriteIntake.js';
import ItemImage from 'UI/Components/ItemEditor/ItemImage.js';
import { launcherUrl } from 'UI/Components/ItemEditor/ItemUpload.js';
import MobPicker, { nameOf } from 'UI/Components/ItemEditor/MobPicker.js';
import MobArt, { NEUTRAL } from './MobArt.js';
import MobExtra, { PENDING } from './MobExtra.js';
import MobFx from './MobFx.js';
import SizeEffect from 'DB/Monsters/MonsterSizeEffect.js';

const same = (a, b) => a.h === b.h && a.s === b.s && a.l === b.l;

export const HTML = `<div class="pane mv" data-p="visual" hidden><div class="me-stage mv-stage"></div><div class="mv-r">
	<div class="ui-card"><h3 class="ui-sec">Nome</h3><div class="ui-card-body"><input class="ui-input mv-name" maxlength="23" placeholder="Nome do monstro"><div class="hint mv-nh">&nbsp;</div></div></div>
	<div class="ui-card"><h3 class="ui-sec">Desenho</h3><div class="ui-card-body"><div class="mv-now" title=""><b>&nbsp;</b></div>
		<div class="mv-btns"><button class="ui-btn sm" data-a="other" title="Usa o desenho de outro monstro do jogo ou de um criado">De outro monstro…</button><button class="ui-btn sm" data-a="files" title=".spr e .act, ou .zip; os .wav que ele toca podem vir junto. Também dá para arrastar até a prévia">Enviar arquivo…</button><button class="ui-btn sm" data-a="folder" title="Uma pasta com os arquivos">Pasta…</button><button class="ui-btn sm ghost" data-a="back" title="Tira a troca de desenho, a cor e os sons mudados">Desenho original</button></div>
		<div class="ui-panel mv-check"></div></div></div>
	<div class="ui-card"><h3 class="ui-sec">Cor</h3><div class="ui-card-body"><div class="mv-color"></div></div></div>
	<div class="ui-card"><h3 class="ui-sec">Tamanho</h3><div class="ui-card-body"><label class="ui-range mv-size" title="Só o desenho. O tamanho que conta no dano (Pequeno, Médio, Grande) fica na aba Atributos"><span>No jogo</span><input type="range" min="30" max="400" step="5" value="100"><input class="ui-input" inputmode="numeric"><span>%</span></label></div></div>
	<div class="ui-card"><h3 class="ui-sec">Efeitos</h3><div class="ui-card-body"><div class="mv-fx"><em>&nbsp;</em><button class="ui-btn sm" data-a="fx" title="Aura e outros efeitos ligados nele, como os MVPs do jogo têm">Escolher…</button><button class="ui-btn sm ghost" data-a="nofx">Os originais</button></div><div class="hint">A prévia não mostra: use Ver em mim ao escolher. Nas fases por HP dá para trocar.</div></div></div>
	<div class="mv-foot"><span class="hint">Muda só o desenho: os outros jogadores veem igual. Bestiário e cartas não mudam.</span><button class="ui-btn sm ghost" data-a="clean" title="Apaga do PC os desenhos enviados que nenhum monstro nem versão do histórico usa">Limpar versões antigas…</button></div>
</div></div>`;
export const CSS = `${SpriteColor.CSS}
.mv{gap:var(--ui-gap)}
.mv-stage.drop{border-color:var(--ui-ac);box-shadow:inset 0 0 0 2px var(--ui-ac)}
.mv-r{flex:1 1 50%;min-width:0;overflow:auto;display:flex;flex-direction:column;gap:var(--ui-gap)}
.mv-r>*{flex:none}
.mv-name{width:100%;box-sizing:border-box}
.mv-now{height:20px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mv-now b{font-weight:600}
.mv-btns{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.mv-check{height:74px;overflow:auto;padding:6px 8px;font-size:calc(var(--ui-fs) - 1px);display:flex;flex-direction:column;gap:3px;box-sizing:border-box}
.mv-check .e{color:var(--ui-bad)}.mv-check .w{color:var(--ui-warn)}.mv-check .k{color:var(--ui-ok)}
.mv-size.ui-range{display:grid;grid-template-columns:72px 1fr 62px 14px;gap:10px;align-items:center}
.mv-size .ui-input{width:62px;box-sizing:border-box;text-align:right}
.mv-fx{display:flex;gap:6px;align-items:center}.mv-fx em{flex:1;min-width:0;font-style:normal;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.mv-fx .ui-btn{flex:none}
.mv-foot{display:flex;gap:10px;align-items:center}.mv-foot .hint{flex:1;min-width:0}.mv-foot .ui-btn{flex:none}
.mv-pairs{flex:1;min-height:200px;max-height:50vh;overflow:auto}
.mv-pairs .ui-li .nm{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
`;

async function launcher(path, body) {
	let r;
	try {
		r = await fetch(launcherUrl(path), body ? { method: 'POST', cache: 'no-store', body: JSON.stringify(body), headers: { 'content-type': 'text/plain' } } : { cache: 'no-store' });
	} catch {
		throw new Error('O launcher não respondeu (porta 3340). Ele precisa estar aberto neste PC para gravar o desenho.');
	}
	const data = await r.json().catch(() => ({}));
	if (!r.ok) throw new Error(data.erro || `Launcher recusou (${r.status}).`);
	return data;
}
const needNew = async () => { if (!(await launcher('estado')).monstro) throw new Error('O launcher aberto é de uma versão sem desenho de monstro: atualize o launcher.'); };
const colored = art => (SpriteFile.isNeutral(art.color) ? art.spr : SpriteFile.recolor(art.spr, art.color));
/** Grava o desenho da aba; devolve o nome do arquivo. */
export const MUTE = 'O launcher aberto é de antes dos sons de monstro: os sons ficaram de fora. Atualize o launcher e envie de novo.';
export async function upload(id, art) {
	await needNew();
	let bytes = art.act;
	const cited = new Set(SpriteFile.sounds(art.act, { all: true })), sounds = (art.sounds || []).filter(([name]) => cited.has(name));   // som escolhido e depois trocado não vai
	art.mute = !!sounds.length && !(await launcher('estado')).sons;   // launcher de antes dos sons: o desenho vai, eles não
	if (sounds.length && !art.mute) {
		const { nomes } = await launcher('sons', { sons: Object.fromEntries(sounds.map(([name, data]) => [name, ItemImage.b64(data)])) });
		bytes = SpriteFile.renameSounds(bytes, nomes);
	}
	const blobs = [ItemImage.b64(colored(art)), ItemImage.b64(bytes)];
	return (await launcher('sprite', { id, peca: 'monstro', blobs, arquivos: { 'corpo.spr': 0, 'corpo.act': 1 } })).arquivo;
}

/** [[nome no .act, bytes], ...] dos sons que vieram junto. */
export async function readSounds(files, act) {
	const out = [];
	for (const [name, f] of Intake.sounds(files, SpriteFile.sounds(act))) out.push([name, await f.read()]);
	return out;
}
export const soundNote = n => (n ? `${n} ${n === 1 ? 'som vai junto' : 'sons vão juntos'}.` : '');

export function create(ctx) {
	const { $, $$, esc, toast } = ctx;
	let viewer = null, raf = 0, shown = '', turn = 0, color = null, source = null, tint = 0;   // source = o desenho na tela (MobArt.current)
	const pixels = pixelTools();
	const visible = () => ctx.visible('visual');
	const now = () => MobExtra.parse(ctx.extra());
	const put = fields => ctx.writeExtra(MobExtra.text({ ...now(), ...fields }));
	const own = () => MobLook.isMade(ctx.sel());
	function check(list) { $('.mv-check').innerHTML = list.map(([c, t]) => `<div class="${c}">${esc(t)}</div>`).join(''); $('.mv-check').scrollTop = 0; }
	function tick() { if (!visible() || !viewer?.active) { raf = 0; return; } viewer.render(); raf = requestAnimationFrame(tick); }

	/** Os efeitos do rascunho; sem escolha, os de quem é o desenho, como no jogo. */
	const effects = x => x.e || SizeEffect.getEffects(/^\d+$/.test(x.s) ? Number(x.s) : own() ? ctx.ficha()?.nb || 1002 : ctx.sel()).filter(id => id >= 0);

	/** Mostra o desenho do rascunho. O mesmo desenho não recomeça a animação. */
	async function draw() {
		const id = ctx.sel(), f = ctx.ficha();
		if (!visible()) return;
		if (!viewer) {
			viewer = createViewer($('.mv-stage'), t => toast(t, 'bad'), { pan: true, fit: true });
			$('.mv-stage .sv').classList.add('ui-scope');
			color = SpriteColor.attach($('.mv-color'), { onChange: v => { clearTimeout(tint); tint = setTimeout(() => recolor(v), 60); } });
			color.source(null);
		}
		if (!id || !f) { if (!id) { viewer.close(); shown = ''; } return; }
		const art = MobArt.pending(ctx), key = `${id}|${art ? `${art.key}|${Object.values(art.color)}` : MobArt.pathOf(ctx)}`;
		if (key === shown && viewer.active) { if (!raf) raf = requestAnimationFrame(tick); if (art) notes(art); return; }
		const t = ++turn, keep = shown.split('|')[0] === String(id), path = art ? '' : MobArt.pathOf(ctx);
		shown = key;
		if (!art) { color.reset(NEUTRAL); color.source(null); source = null; check([['hint', 'Lendo o arquivo…']]); }
		let src = null, mob = null;
		try {
			src = await MobArt.current(ctx);
			if (src) mob = mobOfBytes(art ? colored(art) : src.spr, src.act0);
			else if (path && !/\.gr2$/i.test(path)) mob = await loadMob(id);
		} catch { /* fica sem desenho */ }
		if (t !== turn || !visible()) return;
		viewer.open(nameOf(id), mobSource(Promise.resolve(mob), pixels), { extra: pixels.switches, keep, missing: 'Sem desenho em sprite (modelo 3D, invisível ou arquivo que não está no PC).' });
		if (!raf) raf = requestAnimationFrame(tick);
		if (art) { source = null; color.source(art.spr); if (!same(color.value, art.color)) color.reset(art.color); notes(art); return; }
		if (!src) { check([['w', 'Não achei os arquivos deste desenho: a cor não pode ser mudada.']]); return; }
		source = src;
		color.source(src.spr);
		check([['hint', SpriteFile.inspect(src.spr, src.act0, { actions: SpriteFile.MONSTER, anchors: false }).info]]);
	}
	const notes = art => check([...(art.notes || []), ...(art.from !== undefined && !SpriteFile.isNeutral(art.color) ? [['k', 'Cor nova sobre o desenho atual.']] : []), ...(art.act !== art.act0 ? [['k', 'Sons mudados na aba Sons.']] : [])]);
	/** Cor nova: o desenho que está na tela vira um arquivo desta aba. Voltou ao que era (cor e sons)? A troca some sozinha. */
	function recolor(v) {
		if (!MobArt.pending(ctx) && (!source || SpriteFile.isNeutral(v))) return;
		MobArt.edit(ctx, source, { color: v });
		paint();
	}
	/** Desenho trocado: os sons passam a ser os dele. Quem tinha som mudado pode ficar com os seus. */
	async function swap(change) {
		const id = ctx.sel(), old = await MobArt.kept(ctx).catch(() => null);
		if (id !== ctx.sel()) return;
		change();
		paint();
		if (old) toast('Agora valem os sons deste desenho.', 'ok', { label: 'Manter os meus sons', run: async () => {
			if (id !== ctx.sel()) { toast('Volte à aba daquele monstro para manter os sons.', 'warn'); return; }
			try { if (await MobArt.restore(ctx, id, old)) { ctx.refresh(); toast('Os seus sons continuam, no desenho novo.'); } else toast('Este desenho não aceita sons.', 'bad'); } catch (error) { toast(error.message || String(error), 'bad'); }
		} });
	}
	async function take(pair, files) {
		if (!pair.spr || !pair.act) { toast(`Falta o .${pair.spr ? 'act' : 'spr'} de ${pair.name}: o desenho precisa dos dois.`, 'bad'); return; }
		const id = ctx.sel();
		try {
			const [spr, act] = [await pair.spr.read(), await pair.act.read()], r = SpriteFile.inspect(spr, act, { actions: SpriteFile.MONSTER, anchors: false });
			if (id !== ctx.sel()) return;
			if (r.errors.length) { check(r.errors.map(e => ['e', e])); toast('Este desenho não pode ser usado: veja o motivo no cartão Desenho.', 'bad'); return; }
			const waves = await readSounds(files, act);
			if (id !== ctx.sel()) return;
			const art = { key: `${pair.name}|${Date.now()}`, name: pair.name, spr, act0: act, act, sounds: waves, color: { ...NEUTRAL }, notes: [...(waves.length ? [['k', soundNote(waves.length)]] : []), ...r.warns.map(w => ['w', w]), ...(r.warns.length ? [] : [['k', 'Tudo certo com o desenho.']]), ['hint', r.info]] };
			await swap(() => { ctx.setArt(art); put({ s: PENDING }); color?.reset(NEUTRAL); });
		} catch (error) { toast(error.message || String(error), 'bad'); }
	}
	async function load(promise) {
		try {
			const files = await promise;
			if (!files) return;
			const pairs = Intake.pairs(files);
			if (!pairs.length) throw new Error('Não achei .spr nem .act aí.');
			if (pairs.length === 1) { await take(pairs[0], files); return; }
			const row = p => `<div class="ui-li" data-i="${pairs.indexOf(p)}"><span class="nm">${esc(p.name)}</span>${p.spr && p.act ? '' : `<span class="ui-tag warn">sem .${p.spr ? 'act' : 'spr'}</span>`}</div>`;
			const list = q => pairs.filter(p => !q || p.name.toLowerCase().includes(q)).slice(0, 300).map(row).join('') || '<div class="ui-empty">Nenhum desenho com esse nome.</div>';
			const box = ctx.dialog(`<h3>Qual desenho usar?</h3><p>Achei ${pairs.length.toLocaleString('pt-BR')} desenhos aí.</p><input class="mv-q" data-ui-search placeholder="Nome do arquivo"><div class="ui-panel ui-list mv-pairs">${list('')}</div>
				<div class="acts"><span class="grow"></span><button class="ui-btn ghost" data-a="no">Cancelar</button></div>`, 'sm');
			box.querySelector('.mv-q').addEventListener('input', e => { box.querySelector('.mv-pairs').innerHTML = list(e.target.value.trim().toLowerCase()); });
			box.addEventListener('click', e => { const li = e.target.closest('[data-i]'); if (li || e.target.closest('[data-a]')) ctx.closeDialog(); if (li) take(pairs[Number(li.dataset.i)], files); });
		} catch (error) { toast(error.message || String(error), 'bad'); }
	}
	function other() {
		const box = ctx.dialog(`<h3>Usar o desenho de outro monstro</h3>${MobPicker.HTML}<div class="acts"><span class="grow"></span><button class="ui-btn ghost" data-a="no">Cancelar</button><button class="ui-btn pri" data-a="ok" disabled>Usar este desenho</button></div>`, 'wide');
		const ok = box.querySelector('[data-a=ok]'), pick = MobPicker.attach(box, { prefs: ctx.prefs, one: true, taken: id => (id === ctx.sel() ? 'é este' : ''), changed: c => { ok.disabled = !c.size; } });
		pick.focus();
		box.addEventListener('click', async e => {
			const a = e.target.closest('[data-a]')?.dataset.a;
			if (a === 'no') ctx.closeDialog();
			if (a !== 'ok') return;
			const id = [...pick.chosen][0], mob = await loadMob(id);
			if (!mob) { toast(`${nameOf(id)} não tem desenho em sprite (modelo 3D ou invisível).`, 'bad'); return; }
			ctx.closeDialog();
			swap(() => { ctx.setArt(null); put({ s: String(id) }); });
		});
	}
	async function clean() {
		try {
			await needNew();
			const keep = JSON.parse(await ctx.call('arquivos')).f, n = (await launcher('limpar', { monstro: 1, manter: keep })).apagados;
			toast(n ? `${n} ${n === 1 ? 'desenho antigo apagado' : 'desenhos antigos apagados'}.` : 'Nada para apagar: tudo está em uso ou no histórico.', 'ok');
		} catch (error) { toast(error.message || String(error), 'bad'); }
	}
	function paint() {
		if (!visible()) return;
		const x = now(), f = ctx.ficha(), made = own(), busy = ctx.busy() || !f, name = $('.mv-name'), size = $('.mv-size input[type=range]'), pct = $('.mv-size .ui-input'), focus = ctx.root()?.activeElement;
		if (focus !== name) name.value = made ? x.n : ctx.sel() ? nameOf(ctx.sel()) : '';
		name.disabled = !made || busy;
		$('.mv-nh').textContent = made ? 'Até 23 letras; letra com acento conta duas.' : 'Só dá para mudar o nome de monstro criado aqui.';
		const text = f ? MobArt.label(ctx) : '\u00a0';
		$('.mv-now b').textContent = text;
		$('.mv-now').title = text;
		for (const b of $$('.mv [data-a]')) b.disabled = busy || (b.dataset.a === 'back' && !x.s) || (b.dataset.a === 'nofx' && !x.e);
		const fx = effects(x);
		$('.mv-fx em').textContent = `${fx.length ? MobFx.text(fx) : 'Nenhum'}${x.e ? '' : made ? ' (do modelo)' : ' (do jogo)'}`;
		$('.mv-fx em').title = fx.map(MobFx.nameOf).join(', ');
		size.value = String(x.z);
		if (focus !== pct) pct.value = String(x.z);
		size.disabled = pct.disabled = busy;
		draw();
	}
	const pane = $('.mv'), stage = $('.mv-stage'), resize = v => put({ z: Math.max(30, Math.min(400, Math.round(v) || 100)) });
	pane.addEventListener('input', e => {
		if (e.target.matches('.mv-name')) put({ n: e.target.value.trim() });
		else if (e.target.matches('.mv-size input[type=range]')) { resize(Number(e.target.value)); paint(); }
		else if (e.target.matches('.mv-size .ui-input') && Number(e.target.value) >= 30) { resize(Number(e.target.value)); $('.mv-size input[type=range]').value = String(now().z); }
	});
	pane.addEventListener('change', e => { if (e.target.matches('.mv-size .ui-input')) paint(); });
	pane.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('.ui-input')) e.target.blur(); });
	pane.addEventListener('click', e => {
		const a = e.target.closest('.mv-r [data-a]')?.dataset.a;
		if (a === 'other') other();
		else if (a === 'files' || a === 'folder') load(Intake.choose({ folder: a === 'folder' }));
		else if (a === 'back') swap(() => { ctx.setArt(null); put({ s: '' }); });
		else if (a === 'fx') MobFx.open(ctx, { title: 'Efeitos ligados no monstro', chosen: effects(now()), done: ids => { put({ e: ids }); paint(); } });
		else if (a === 'nofx') { put({ e: null }); paint(); }
		else if (a === 'clean') clean();
	});
	stage.addEventListener('dragover', e => { e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; stage.classList.add('drop'); });
	stage.addEventListener('dragleave', e => { if (!stage.contains(e.relatedTarget)) stage.classList.remove('drop'); });
	stage.addEventListener('drop', e => { e.preventDefault(); e.stopPropagation(); stage.classList.remove('drop'); if (ctx.sel() && !ctx.busy()) load(Intake.fromDrop(e.dataTransfer)); });
	return { paint, stop() { viewer?.close(); shown = ''; } };
}
export default { HTML, CSS, create, upload, MUTE, readSounds, soundNote };
