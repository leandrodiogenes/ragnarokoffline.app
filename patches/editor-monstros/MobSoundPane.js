/**
 * MobSoundPane — aba Sons do Editor de monstros (#1224): ver, ouvir e trocar os sons das 5 poses. Prévia aprovada: docs/editor-monstros/preview-sons.html.
 *
 * - O som mora no desenho (.act): mudar um som é mudar o desenho deste monstro, como a cor (MobArt.edit). Nada é gravado antes do Salvar, e o
 *   arquivo do jogo nunca é tocado. Quem escreve os sons no .act, sem mexer no "atk", é o SpriteFile.setPoses.
 * - Som de outro monstro: só o nome muda no .act, nenhum arquivo é copiado. Som do PC: SoundKit corta e converte; os bytes vão com o desenho
 *   (`art.sounds`) e o launcher dá o nome definitivo (MobVisualPane.upload).
 * - `list` = sons de cada pose, [{ f: quadro, n: nome }]; `base` = como estão no arquivo; `original` = com que o desenho veio.
 */
import DB from 'DB/DBManager.js';
import { createViewer, pixelTools } from 'UI/Components/SpriteViewer/SpriteViewer.js';
import { mobOfBytes, mobSource } from 'UI/Components/BestiarioWindow/MobSprite.js';
import SpriteFile from 'UI/Components/SpriteKit/SpriteFile.js';
import SoundKit from 'UI/Components/SoundKit/SoundKit.js';
import ItemImage from 'UI/Components/ItemEditor/ItemImage.js';
import MobPicker, { nameOf } from 'UI/Components/ItemEditor/MobPicker.js';
import MobArt from './MobArt.js';

const POSES = SpriteFile.MONSTER, MAX = 10;   // segundos de um som do PC
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const byFrame = list => list.sort((a, b) => a.f - b.f);
const GO = '<svg viewBox="0 0 16 16"><path d="M5 3.5v9l7.5-4.5z" fill="currentColor"/></svg>', STOP = '<svg viewBox="0 0 16 16"><rect x="4" y="4" width="8" height="8" rx="1" fill="currentColor"/></svg>';
const HIT = '<svg viewBox="0 0 16 16"><path d="M13 2 6 9l1 1 7-7zM3 10l3 3M5.5 10.5l-3 3" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>';

export const HTML = `<div class="pane sd" data-p="sons" hidden><div class="me-stage sd-stage"></div><div class="sd-r">
	<div class="ui-card"><h3 class="ui-sec">Sons por pose<span class="grow"></span><button class="ui-btn sm" data-a="all" title="Copia de uma vez os sons das 5 poses de outro monstro">Copiar de outro monstro…</button><button class="ui-btn sm ghost" data-a="allorig" title="As 5 poses voltam aos sons com que o desenho veio">Os originais</button></h3><div class="sd-poses"></div></div>
	<div class="ui-card sd-one"><h3 class="ui-sec"><span class="sd-h">${POSES[0]}</span><span class="n sd-n"></span></h3><div class="ui-card-body">
		<div><div class="sd-line"></div><div class="sd-nums"></div></div>
		<div class="ui-panel sd-list"><div class="sd-rows"></div></div>
		<div class="sd-acts"><button class="ui-btn sm" data-a="add">+ Adicionar som…</button><button class="ui-btn sm ghost" data-a="mute" title="Tira todos os sons desta pose">Deixar muda</button><button class="ui-btn sm ghost" data-a="orig" title="Esta pose volta aos sons com que o desenho veio">Original</button></div></div></div>
	<div class="hint sd-hint"></div></div></div>`;
export const CSS = `${SoundKit.CSS}
.sd{gap:var(--ui-gap)}
.sd-r{flex:1 1 50%;min-width:0;overflow:auto;display:flex;flex-direction:column;gap:var(--ui-gap)}
.sd-r>*{flex:none}.sd-r .ui-sec{white-space:nowrap}.sd-r .ui-sec .ui-btn{text-transform:none;letter-spacing:0}
.sd-poses{margin:0 6px 6px}
.sd-pose{height:30px;box-sizing:border-box;padding:0 6px;gap:8px}.sd-pose:last-child{border-bottom:0}
.sd-pose .ui-iconbtn{flex:none;width:24px;height:24px;min-height:0;padding:0}.sd-pose b{width:92px;flex:none;font-weight:600}
.sd-pose .s{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--ui-tx-2)}.sd-pose .s.no{color:var(--ui-tx-3)}
.sd-pose .ui-tag{flex:none}.sd-pose .ui-tag.off{visibility:hidden}
.sd-r>.sd-one{flex:1 0 auto;min-height:216px;height:0;display:flex;flex-direction:column}
.sd-one .ui-card-body{flex:1;min-height:0;gap:6px;padding-bottom:10px}
.sd-line{display:flex;height:30px;box-sizing:border-box;border:1px solid var(--ui-line-2);border-radius:var(--ui-r-sm);background:var(--ui-well);overflow:hidden;cursor:pointer;touch-action:none;user-select:none}
.sd-line span{flex:1 1 0;min-width:0;display:grid;place-items:center;border-right:1px solid var(--ui-line);color:var(--ui-tx-3);font-size:calc(var(--ui-fs) + 1px);overflow:hidden;box-sizing:border-box}
.sd-line span:last-child{border-right:0}.sd-line.many span{border-right-color:transparent}
.sd-line svg{width:14px;height:14px;min-width:0}
.sd-line .hit{background:color-mix(in srgb,var(--ui-bad) 16%,transparent);color:var(--ui-bad);cursor:not-allowed}
.sd-line .snd{background:var(--ui-ac-soft);color:var(--ui-ac);cursor:grab}.sd-line .snd.on{background:var(--ui-ac);color:var(--ui-on-ac)}
.sd-line .ph{box-shadow:inset 0 -3px 0 var(--ui-tx)}
.sd-nums{display:flex;justify-content:space-between;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px);height:14px;line-height:14px;font-variant-numeric:tabular-nums}
.sd-list{flex:1;min-height:44px;overflow:auto}
.sd-row{display:flex;align-items:center;gap:6px;height:44px;box-sizing:border-box;padding:0 6px;border-bottom:1px solid var(--ui-line);cursor:pointer}
.sd-row:hover{background:var(--ui-tile-h)}.sd-row.on{background:var(--ui-sel);box-shadow:inset 3px 0 0 var(--ui-ac)}
.sd-row .t{flex:1;min-width:0}.sd-row b,.sd-row small{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.sd-row b{font-weight:600}
.sd-row small{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px)}.sd-row small i{font-style:normal;font-variant-numeric:tabular-nums}
.sd-row .ui-num,.sd-row .ui-btn,.sd-row .ui-iconbtn{flex:none}.sd-row .ui-num input{width:32px}
.sd-list .ui-empty{padding:10px}
.sd-acts{display:flex;gap:6px;flex:none}.sd-acts .ui-btn{flex:1;min-width:0;padding-left:6px;padding-right:6px}
.sd-hint{height:calc((var(--ui-fs) - 1px)*2.9);line-height:1.45;overflow:hidden}
.sd-seg{align-self:flex-start;flex:none}
.sd-two{flex:1;min-height:0;display:flex;gap:12px}.sd-two[hidden],.sd-file[hidden]{display:none}
.sd-pick{flex:1 1 60%;min-width:0;display:flex;flex-direction:column;gap:8px}.sd-pick .mp-where{display:none}
.sd-his{flex:1 1 40%;min-width:0;display:flex;flex-direction:column;gap:8px}.sd-hl{flex:1;min-height:0;overflow:auto}
.sd-hp{padding:7px 10px 3px;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px);font-weight:600}
.sd-hl .ui-li{padding:5px 10px}.sd-hl .nm{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.sd-hl .ico{color:var(--ui-ac);display:grid}.sd-hl svg{width:14px;height:14px}
.sd-hl .none{color:var(--ui-tx-3);cursor:default}
.sd-file{flex:1;min-height:0;display:flex;flex-direction:column;gap:10px}
`;

// ---------------------------------------------------------------- os sons, já lidos
const ready = new Map(), fresh = new WeakMap(), secs = new Map();   // nome no jogo → Promise<AudioBuffer|null>; bytes ainda não gravados → o mesmo; nome → segundos
const loadSound = name => fetch(ItemImage.assetUrl(`data/wav/${name}`)).then(r => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('404')))).then(SoundKit.decode);
/** `mine` = [[nome, bytes], ...] dos que ainda não foram gravados. */
function soundOf(name, mine = []) {
	const own = mine.find(([n]) => n === name)?.[1];
	const map = own ? fresh : ready, key = own || name;
	if (!map.has(key)) {
		const job = (own ? SoundKit.decode(own) : loadSound(name)).catch(() => { map.delete(key); return null; });
		map.set(key, job);
		if (map === ready && ready.size > 200) ready.delete(ready.keys().next().value);
	}
	return map.get(key).then(sound => { secs.set(name, sound ? sound.duration : 0); return sound; });
}
let serial = 0;

export function create(ctx) {
	const { $, $$, esc, toast } = ctx;
	let d = null;            // desenho aberto: { id, key, why, src, act, info0, base, original, list, names, mine }
	let viewer = null, shown = '', turn = 0, raf = 0, pose = 0, sel = 0, frame = -1, once = false, loop = false;
	const pixels = pixelTools(), visible = () => ctx.visible('sons');
	const has = () => !!d?.list, info = p => d.info0.poses[p], count = p => info(p).dirs[0].count, hit = p => MobArt.hitOf(info(p));
	const there = p => has() && !!info(p);
	const taken = (p, but = null) => new Set([hit(p), ...d.list[p].filter(x => x !== but).map(x => x.f)]);
	const say = n => SpriteFile.soundName(n, d.names);
	const len = n => (secs.has(n) ? (secs.get(n) ? SoundKit.sec(secs.get(n)) : 'arquivo não achado') : '…');
	const hear = async (n, solo = false) => { const s = await soundOf(n, d?.mine); if (s) SoundKit.play(s, { solo }); else if (solo) toast(`Não achei o som ${d ? say(n) : n}.`, 'bad'); };

	// ---- ler e gravar no rascunho
	function derive(act) {
		const now = SpriteFile.poses(act);
		d.act = act;
		d.names = now.names;
		d.list = now.poses.map(p => MobArt.plain(p.dirs[0].events));
	}
	async function load(key) {
		const id = ctx.sel(), t = ++turn, stay = d?.id === id;
		if (!stay) { d = null; pose = sel = 0; }
		once = false;
		const reason = MobArt.pending(ctx) ? '' : MobArt.why(MobArt.pathOf(ctx));
		let src = null;
		try { src = reason ? null : await MobArt.current(ctx); } catch { /* fica sem desenho */ }
		if (t !== turn || id !== ctx.sel()) return;
		d = { id, key, why: reason || (src ? '' : 'nada'), src, names: {}, mine: [...(src?.sounds || [])] };
		if (src) {
			try {
				d.info0 = SpriteFile.poses(src.act0);
				d.base = d.info0.poses.map(p => MobArt.plain(p.dirs[0].events));
				d.original = d.info0.poses.map((p, i) => (d.info0.original[i] ? MobArt.plain(d.info0.original[i][0] || []) : d.base[i]));
				derive(src.act);
			} catch { d.why = 'nada'; d.list = null; }
		}
		for (const [n] of d.mine) secs.delete(n);   // o mesmo nome podia estar marcado como não achado
		for (const x of d.list?.flat() || []) soundOf(x.n, d.mine);   // já lidos quando o botão de ouvir for clicado: o som sai no quadro certo
		paint();
	}
	function commit() {
		const change = {};
		d.list.forEach((l, i) => { if (!same(l, d.base[i])) change[i] = d.info0.original[i] && same(l, d.original[i]) ? null : l.map(x => [x.f, x.n]); });
		d.act = Object.keys(change).length ? SpriteFile.setPoses(d.src.act0, change, d.names) : d.src.act0;
		MobArt.edit(ctx, d.src, { act: d.act, sounds: d.mine });
		paint();
	}
	const put = (p, list) => { d.list[p] = byFrame(list); commit(); };
	function moveTo(x, f) {
		const to = SpriteFile.freeFrame(Math.max(0, Math.min(count(pose) - 1, f)), count(pose), taken(pose, x));
		if (to >= 0) x.f = to;
		byFrame(d.list[pose]);
		sel = d.list[pose].indexOf(x);
		commit();
	}

	// ---- visualizador, com som
	function tick() { if (!visible() || !viewer?.active) { raf = 0; return; } viewer.render(); raf = requestAnimationFrame(tick); }
	/** A fonte de sempre; daqui saem a pose e o quadro que estão na tela, e com eles os sons. */
	const heard = source => source && { ...source, draw(canvas, view) {
		source.draw(canvas, view);
		if (view.action >= POSES.length) { if (frame !== -1) { frame = -1; once = false; paintPoses(); paintHead(); } return; }
		if (view.action !== pose) { pose = view.action; sel = 0; frame = -1; once = false; paint(); }
		const { count: n, delay } = source.frames(view.action, view.direction), f = n ? Math.floor(view.time / delay) % n : 0;
		if (f === frame || !has() || !d.list[pose]) return;
		const back = f < frame, was = frame;
		frame = f;
		paintHead();
		if (once && back) { once = false; paintPoses(); return; }
		if ((once || loop) && view.play) for (const x of d.list[pose]) if (back ? x.f > was || x.f <= f : x.f > was && x.f <= f) hear(x.n);
	} };
	function show() {
		if (!viewer) {
			viewer = createViewer($('.sd-stage'), t => toast(t, 'bad'), { pan: true, fit: true });
			$('.sd-stage .sv').classList.add('ui-scope');
		}
		if (!raf) raf = requestAnimationFrame(tick);
		const color = MobArt.pending(ctx)?.color || MobArt.NEUTRAL, key = `${d.key}|${Object.values(color)}`;
		if (key === shown && viewer.active) return;
		const keep = shown.split('|')[0] === String(d.id);
		shown = key;
		const mob = has() ? Promise.resolve().then(() => mobOfBytes(SpriteFile.isNeutral(color) ? d.src.spr : SpriteFile.recolor(d.src.spr, color), d.src.act0)).catch(() => null) : null;
		const source = mob ? mob.then(m => (m ? mobSource(Promise.resolve(m), pixels) : null)).then(heard) : Promise.resolve(null);
		viewer.open(nameOf(d.id), source, { extra: [...pixels.switches, again], action: pose, keep, missing: d.why === '3d' ? 'Modelo 3D: não tem desenho em sprite.' : 'Sem desenho para mostrar aqui.' });
	}
	const again = document.createElement('label');
	again.className = 'ui-switch';
	again.title = 'A animação toca os sons a cada volta, como no jogo';
	again.innerHTML = '<input type="checkbox"><i></i>Repetir com som';
	again.firstChild.addEventListener('change', e => { loop = e.target.checked; once = false; paintPoses(); });
	function goPose(p, start = false) { pose = p; sel = 0; frame = -1; once = start; viewer?.pose(p, start); paint(); }

	// ---- pintar
	const painted = new WeakMap();   // nada é refeito à toa: a rolagem e o hover ficam
	const setHtml = (el, html) => { if (painted.get(el) !== html) { painted.set(el, html); el.innerHTML = html; } };
	function paintPoses() {
		const off = ctx.busy();
		setHtml($('.sd-poses'), POSES.map((t, p) => {
			const l = there(p) ? d.list[p] : null, diff = l && !same(l, d.original[p]), names = l?.map(x => say(x.n)).join(', ') || '';
			return `<div class="ui-li sd-pose${p === pose ? ' on' : ''}" data-p="${p}"><button class="ui-iconbtn" data-hear="${p}" ${l?.length && !off ? '' : 'disabled'} title="Toca a pose uma vez, com os sons">${once && p === pose ? STOP : GO}</button><b>${t}</b>
				<span class="s${l?.length ? '' : ' no'}" title="${esc(names)}">${!d ? '<span class="ui-sk" style="display:block;width:60%;height:10px"></span>' : !l ? '-' : esc(names) || 'sem som'}</span><span class="ui-tag ac${diff ? '' : ' off'}">mudado</span></div>`;
		}).join(''));
	}
	function paintHead() { $('.sd-line .ph')?.classList.remove('ph'); $(`.sd-line [data-f="${frame}"]`)?.classList.add('ph'); }
	const from = n => (d.mine.some(([x]) => x === n) || d.names[n] ? 'arquivo seu' : d.original.some(l => l.some(x => x.n === n)) ? 'original' : 'do jogo');
	function paintPose() {
		const on = there(pose), l = on ? d.list[pose] : [], n = on ? count(pose) : 12, h = on ? hit(pose) : -1, busy = ctx.busy();
		sel = Math.max(0, Math.min(sel, l.length - 1));
		$('.sd-h').textContent = POSES[pose];
		$('.sd-n').textContent = on ? `${n} ${n === 1 ? 'quadro' : 'quadros'}` : '';
		$('.sd-line').classList.toggle('many', n > 34);
		setHtml($('.sd-line'), Array.from({ length: n }, (_, f) => {
			const i = l.findIndex(x => x.f === f);
			return f === h ? `<span data-f="${f}" class="hit" title="Quadro ${f + 1}: é onde o golpe acerta. Não dá para pôr som aqui; use o do lado">${HIT}</span>`
				: i >= 0 ? `<span data-f="${f}" class="snd${i === sel ? ' on' : ''}" title="Quadro ${f + 1}: ${esc(say(l[i].n))} (arraste para mudar)">♪</span>` : `<span data-f="${f}" title="Quadro ${f + 1}"></span>`;
		}).join(''));
		$('.sd-nums').innerHTML = `<span>1</span><span>${h >= 0 ? `golpe no ${h + 1}` : ''}</span><span>${n}</span>`;
		const off = busy ? ' disabled' : '';
		setHtml($('.sd-rows'), l.map((x, i) => `<div class="sd-row${i === sel ? ' on' : ''}" data-i="${i}"><button class="ui-iconbtn" data-a="play" title="Ouvir só este som">${GO}</button>
			<span class="t"><b title="${esc(say(x.n))}">${esc(say(x.n))}</b><small><i data-len="${i}">${len(x.n)}</i> · ${from(x.n)}</small></span>
			<span class="ui-num" title="Quadro da animação em que ele toca"><button data-a="less"${off}>−</button><input value="${x.f + 1}" inputmode="numeric"${off}><button data-a="more"${off}>+</button></span>
			<button class="ui-btn sm" data-a="swap"${off}>Trocar…</button><button class="ui-iconbtn" data-a="cut" title="Tirar este som"${off}>×</button></div>`).join('') || `<div class="ui-empty">${!d ? '&nbsp;' : on ? 'Nenhum som nesta pose.' : 'Não há sons para mudar aqui.'}</div>`);
		for (const x of $$('.sd-rows input')) x.value = String(l[x.closest('.sd-row').dataset.i].f + 1);
		const old = d;
		for (const x of l) if (!secs.has(x.n)) soundOf(x.n, d.mine).then(() => { if (d === old) for (const el of $$('.sd-rows [data-len]')) { const y = d.list?.[pose]?.[el.dataset.len]; if (y) el.textContent = len(y.n); } });
		$('.sd [data-a=add]').disabled = !on || busy || l.length + (h >= 0) >= n;
		$('.sd [data-a=mute]').disabled = !on || busy || !l.length;
		$('.sd [data-a=orig]').disabled = !on || busy || same(l, d.original[pose]);
		$('.sd [data-a=all]').disabled = !has() || busy;
		$('.sd [data-a=allorig]').disabled = !has() || busy || d.list.every((x, i) => same(x, d.original[i]));
		paintHead();
	}
	function hint() {
		const id = ctx.sel(), n = esc(nameOf(id)), s = (MobArt.pending(ctx)?.from ?? /(?:^|;)s=([^;]*)/.exec(ctx.extra())?.[1]) || '', owner = /^\d+$/.test(s) ? Number(s) : !s && ctx.ficha()?.nb || 0, o = owner && esc(nameOf(owner));
		$('.sd-hint').innerHTML = !d ? '' : d.why === '3d' ? `<b>${n} é um modelo 3D.</b> Nesses arquivos não há lugar para som, e no jogo ele já é mudo. Para ter sons, escolha um desenho em Aparência.`
			: d.why ? 'Não achei os arquivos deste desenho: não dá para ver nem mudar os sons.'
				: o ? `Os sons ficam dentro do desenho. Ao salvar, ${n} ganha uma cópia só dele do desenho de ${o}, com estes sons. O de ${o} não muda.`
					: s || MobArt.pending(ctx) ? `Os sons ficam dentro do desenho. Trocar o desenho em Aparência traz os sons do novo.`
						: `Os sons ficam dentro do desenho. Ao salvar, ${n} ganha uma cópia do próprio desenho com estes sons. O arquivo do jogo não é tocado.`;
	}
	function paint() {
		if (!visible()) return;
		const id = ctx.sel();
		if (!id || !ctx.ficha()) {
			if (d?.id !== id) d = null;
			if (!id) { turn++; viewer?.close(); shown = ''; }
		} else {
			const art = MobArt.pending(ctx), key = `${id}|${art ? art.key : MobArt.pathOf(ctx)}`;
			if (d?.key !== key) { if (asked !== key) { asked = key; load(key).finally(() => { if (asked === key) asked = ''; }); } }
			else if (has() && (art ? art.act : d.src.act0) !== d.act) { derive(art ? art.act : d.src.act0); d.mine = [...(art?.sounds || [])]; }   // Descartar, ou mudança feita na outra aba
		}
		paintPoses();
		paintPose();
		hint();
		if (d) show();
	}
	let asked = '';

	// ---- escolher um som
	/** `old`: o som que vai ser trocado (null = novo); `whole`: copiar as 5 poses. */
	function chooser(old, whole = false) {
		const p = pose, mine = d;
		let tab = 'mob', his = null, name = '', cut = null, ask = 0;
		const box = ctx.dialog(`<h3>${whole ? 'Usar os sons de outro monstro' : `${old ? 'Trocar' : 'Novo'} som · ${POSES[p]}`}</h3>
			${whole ? '' : '<div class="ui-seg sd-seg"><button class="on" data-t="mob">De outro monstro</button><button data-t="file">Arquivo do meu PC</button></div>'}
			<div class="sd-two"><div class="sd-pick">${MobPicker.HTML}</div><div class="sd-his"><div class="hint sd-hh">&nbsp;</div><div class="ui-panel sd-hl"><div class="sd-hr"></div></div></div></div>
			<div class="sd-file" hidden>${SoundKit.HTML}<div class="hint">Arraste as pontas para cortar. O jogo só toca .wav: outro formato é convertido aqui mesmo. Até ${MAX} segundos; os sons do jogo duram meio segundo, em geral.</div></div>
			<div class="acts">${whole ? '<span class="hint">Troca os sons das 5 poses. Os quadros se ajustam ao tamanho de cada animação.</span>' : ''}<span class="grow"></span><button class="ui-btn ghost" data-a="no">Cancelar</button><button class="ui-btn pri" data-a="ok" disabled>${whole ? 'Usar os sons dele' : old ? 'Trocar' : 'Usar este som'}</button></div>`, 'wide', () => { cut?.close(); SoundKit.stop(); });
		const q = s => box.querySelector(s), ok = q('[data-a=ok]');
		const check = () => { ok.disabled = tab === 'file' ? !cut?.ready : whole ? !his?.list.some(l => l.length) : !name; };
		async function showHis(id) {
			const t = ++ask, rows = q('.sd-hr'), head = q('.sd-hh');
			his = null; name = '';
			check();
			if (!id) { head.textContent = 'Escolha um monstro para ver os sons dele.'; rows.replaceChildren(); return; }
			head.textContent = `Lendo os sons de ${nameOf(id)}…`;
			const act = await ItemImage.fetchBytes(`${DB.getBodyPath(id, 0)}.act`);
			if (t !== ask || !rows.isConnected) return;
			let r = null;
			try { r = act && SpriteFile.poses(act); } catch { /* arquivo que não se lê */ }
			if (!r) { head.textContent = `Não consegui ler o desenho de ${nameOf(id)}.`; rows.replaceChildren(); return; }
			his = { list: r.poses.map(x => MobArt.plain(x.dirs[0].events)), count: r.poses.map(x => x.dirs[0].count), names: r.names };
			const n = his.list.flat().length;
			head.textContent = n ? `${nameOf(id)}: ${n} ${n === 1 ? 'som' : 'sons'}. Clique para ouvir.` : `${nameOf(id)} não tem nenhum som.`;
			rows.innerHTML = his.list.map((l, i) => `<div class="sd-hp">${POSES[i]}</div>${l.map((x, j) => `<div class="ui-li" data-s="${i}.${j}"><span class="ico">${GO}</span><span class="nm" title="${esc(SpriteFile.soundName(x.n, his.names))}">${esc(SpriteFile.soundName(x.n, his.names))}</span><small>…</small></div>`).join('') || '<div class="ui-li none">sem som</div>'}`).join('');
			q('.sd-hl').scrollTop = 0;
			for (const li of rows.querySelectorAll('[data-s]')) { const [i, j] = li.dataset.s.split('.'), s = his.list[i][j].n; soundOf(s).then(() => { li.querySelector('small').textContent = len(s); }); }
			check();
		}
		MobPicker.attach(box, { prefs: ctx.prefs, one: true, taken: id => (id === ctx.sel() ? 'é este' : ({ '3d': 'modelo 3D', nada: 'sem desenho' })[MobArt.why(DB.getBodyPath(id, 0))] || ''), changed: c => { const id = [...c][0]; if (id !== showHis.id || !id) { showHis.id = id; showHis(id); } } }).focus();
		if (!whole) cut = SoundKit.cutter(q('.sd-file'), { max: MAX, changed: check, fail: t => toast(t, 'bad') });
		box.addEventListener('click', async e => {
			const li = e.target.closest('[data-s]'), t = e.target.closest('[data-t]')?.dataset.t, a = e.target.closest('[data-a]')?.dataset.a;
			if (li) {
				const [i, j] = li.dataset.s.split('.'), s = his.list[i][j].n;
				soundOf(s).then(x => (x ? SoundKit.play(x, { solo: true }) : toast(`Não achei o som ${SpriteFile.soundName(s, his?.names)}.`, 'bad')));
				if (!whole) { name = s; for (const x of box.querySelectorAll('.sd-hr .on')) x.classList.remove('on'); li.classList.add('on'); check(); }
			}
			if (t) { tab = t; SoundKit.stop(); for (const b of box.querySelectorAll('.sd-seg button')) b.classList.toggle('on', b.dataset.t === t); q('.sd-two').hidden = t !== 'mob'; q('.sd-file').hidden = t !== 'file'; check(); }
			if (a === 'no') ctx.closeDialog();
			if (a !== 'ok') return;
			ok.disabled = true;
			const file = tab === 'file' ? await cut.done() : null;
			if (d !== mine || !box.isConnected) return;
			if (file) { name = `meu-${Date.now().toString(36)}${(serial++).toString(36)}.wav`; d.mine.push([name, file.bytes]); d.names[name] = file.name; }
			else Object.assign(d.names, his.names);   // som próprio de outro monstro: leva o nome de origem
			ctx.closeDialog();
			if (whole) { d.list = d.list.map((_, i) => (his.list[i] ? MobArt.fit(his.list[i], his.count[i], count(i), hit(i)) : [])); sel = 0; toast('Sons trocados nas 5 poses. Ouça e, se gostar, salve.'); }
			else if (old) old.n = name;
			else {   // estreia: no ataque, logo antes do golpe; nas outras, o 2º quadro, como na maioria dos monstros do jogo
				const x = { f: SpriteFile.freeFrame(hit(p) > 0 ? hit(p) - 1 : Math.min(1, count(p) - 1), count(p), taken(p)), n: name };
				d.list[p] = byFrame([...d.list[p], x]);
				if (p === pose) sel = d.list[p].indexOf(x);
			}
			commit();
		});
	}

	// ---- cliques
	const pane = $('.sd'), line = $('.sd-line');
	pane.addEventListener('click', e => {
		const h = e.target.closest('[data-hear]')?.dataset.hear, p = e.target.closest('.sd-pose')?.dataset.p, row = e.target.closest('.sd-row'), a = e.target.closest('.sd-r [data-a]')?.dataset.a;
		if (h !== undefined) { goPose(Number(h), !(once && pose === Number(h))); return; }
		if (p !== undefined) { if (there(Number(p))) goPose(Number(p)); return; }
		if (row) {
			const x = d.list[pose][row.dataset.i];
			sel = Number(row.dataset.i);
			if (a === 'play') hear(x.n, true);
			else if (a === 'less' || a === 'more') {
				const step = a === 'less' ? -1 : 1, use = taken(pose, x);
				let f = x.f + step;
				while (use.has(f)) f += step;
				if (f >= 0 && f < count(pose)) { moveTo(x, f); return; }
			} else if (a === 'swap') { chooser(x); return; }
			else if (a === 'cut') { put(pose, d.list[pose].filter(y => y !== x)); return; }
			if (!e.target.closest('input')) paintPose();
			return;
		}
		if (a === 'add') chooser(null);
		else if (a === 'all') chooser(null, true);
		else if (a === 'mute') put(pose, []);
		else if (a === 'orig') put(pose, structuredClone(d.original[pose]));
		else if (a === 'allorig') { d.list = structuredClone(d.original); commit(); }
	});
	pane.addEventListener('change', e => { if (e.target.matches('.sd-row input')) { const n = parseInt(e.target.value, 10); if (n) moveTo(d.list[pose][e.target.closest('.sd-row').dataset.i], n - 1); else paintPose(); } });
	pane.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('.sd-row input')) e.target.blur(); });
	let held = null;   // o som que está sendo arrastado na régua
	const drag = e => {
		if (!held) return;
		const r = line.getBoundingClientRect(), f = Math.floor((e.clientX - r.left) / r.width * count(pose));
		if (f !== held.f && f >= 0 && f < count(pose) && !taken(pose, held).has(f)) moveTo(held, f);
	};
	line.addEventListener('pointerdown', e => {
		const c = e.target.closest('[data-f]');
		if (!c || e.button || !there(pose) || !d.list[pose].length || ctx.busy()) return;
		e.preventDefault();
		e.stopPropagation();
		const at = d.list[pose].findIndex(x => x.f === Number(c.dataset.f));
		if (at >= 0) sel = at;
		held = d.list[pose][sel];
		line.setPointerCapture?.(e.pointerId);
		if (at < 0) drag(e); else paintPose();
	});
	line.addEventListener('pointermove', drag);
	for (const x of ['pointerup', 'pointercancel']) line.addEventListener(x, () => { held = null; });
	return { paint, stop() { once = false; SoundKit.stop(); viewer?.close(); shown = ''; } };
}
export default { HTML, CSS, create };
