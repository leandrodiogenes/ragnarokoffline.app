/**
 * ConferirPane — modo Conferir do Editor de itens (fase 3, #939): ícone que não bate com o desenho, em lote.
 * Plano: ro-source/docs/editor-itens/PLANO.md → "Fase 3"; prévia aprovada: ro-source/docs/editor-itens/preview.html.
 *
 * - Cartões de altura fixa: ícone ao lado do desenho no personagem (ItemVisual.thumb; "Só o item" no alto), o motivo da
 *   suspeita (IconCheck) e a correção em um clique ("Usar o ícone de <item com o mesmo desenho>": `set <id> i=<recurso>`,
 *   que troca ícone, arte e sprite no chão de uma vez e já vale no jogo). "Abrir" leva à ficha (aba Visual).
 * - Nada sai do lugar: o botão de usar nasce "Procurando…" (confere se o arquivo do ícone existe) e vira a sugestão ou
 *   "Sem sugestão"; corrigido ou "Não é erro", o cartão fica onde está (apagado, com Desfazer / Voltar a conferir) e só sai
 *   na próxima conferência. "Mostrar mais" só no fim da grade.
 * - Tamanho dos cartões (P/M/G, prefs.ckSize) e desenho animado com o mouse sobre o cartão (ItemVisual.thumbPlay).
 * - "Só com sugestão" (prefs.ckSug): confere o arquivo das sugestões de todos do motivo (8 por vez) e mostra só os que têm uma
 *   correção pronta (os corrigidos continuam). Enquanto confere, a grade mostra "Procurando sugestões… n de m".
 * - Tooltip do item no ícone, no nome e no ícone sugerido (data-tip-item).
 * - "Não é erro" fica gravado nas preferências da janela (prefs.ckIgn) e aparece no filtro Ignorados.
 *
 *   const conferir = ConferirPane.create(ctx);   conferir.show()  conferir.hide()  conferir.visible()
 *   conferir.suspect(id) -> entrada do IconCheck ou null (a lista de itens usa no filtro "Ícone suspeito"; "Sem desenho" não conta)
 *   conferir.count() -> quantos ícones suspeitos (sem os ignorados e sem "Sem desenho")
 */
import Client from 'Core/Client.js';
import DB from 'DB/DBManager.js';
import HatTable from 'DB/Items/HatTable.js';
import RobeTable from 'DB/Items/RobeTable.js';
import ItemMeta from 'UI/Components/ItemMeta/ItemMeta.js';
import ItemVisual from 'UI/Components/ItemVisual/ItemVisual.js';
import IconCheck, { KINDS } from './IconCheck.js';

const PAGE = 60;
// tamanho do cartão: lado do desenho (px), altura da linha da grade, largura mínima da coluna, zoom máximo (personagem / só o item)
const SIZES = { p: [88, 200, 330, 2, 3], m: [140, 252, 380, 3, 4], g: [200, 312, 440, 4, 6] };
const sizeOf = prefs => SIZES[prefs.ckSize] || SIZES.p;
const CHIPS = [['gen', 'Ícone genérico', 'O recurso do ícone é usado por itens de muitos desenhos (o "chapéu", "óculos", "máscara" e "capuz" genéricos) ou o item não tem ícone'],
	['other', 'De outro desenho', 'O ícone tem o nome do desenho de outro item (ou o View do item está errado)'],
	['type', 'De outro tipo', 'O ícone é de uma arma, comida ou caixa'],
	['nodraw', 'Sem desenho', 'O View não tem sprite no client: o item não aparece no personagem'],
	['ign', 'Ignorados', 'Marcados como "Não é erro"']];
const HOW = { mesmo: 'mesmo desenho', nome: 'ícone com o nome do desenho', grupo: 'o mais usado por quem tem o mesmo desenho' };
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export const HTML = `<div class="ie-kmode" hidden>
	<div class="ck-bar">
		<input class="ck-q" data-ui-search placeholder="Nome ou ID">
		<div class="chips ck-chips">${CHIPS.map(([k, t, tip]) => `<button class="ui-chip" data-k="${k}" title="${esc(tip)}">${t} <span class="n" data-n="${k}">0</span></button>`).join('')}</div>
		<span class="grow"></span>
		<span class="ui-select" title="Chapéus (cabeça) ou capas"><select class="ck-part"><option value="">Chapéus e capas</option><option value="hat">Só chapéus</option><option value="robe">Só capas</option></select></span>
		<label class="ui-switch ck-hassug" title="Mostra só os itens com um ícone pronto para usar em um clique"><input type="checkbox"><i></i>Só com sugestão</label>
		<span class="ui-seg ck-look" title="Como desenhar o item no cartão"><button data-v="char">No personagem</button><button data-v="only">Só o item</button></span>
		<span class="ui-seg ck-size" title="Tamanho dos cartões (e do desenho)"><button data-v="p">P</button><button data-v="m">M</button><button data-v="g">G</button></span>
		<button class="ui-btn sm ck-again" title="Confere todos os itens de novo (os corrigidos e os ignorados saem da lista)">Conferir de novo</button>
	</div>
	<div class="ck-info hint"><span class="ck-total">&nbsp;</span></div>
	<div class="ck-scroll"><div class="ck-cards"></div></div>
</div>`;

export const CSS = `
.ie-kmode{position:absolute;left:0;right:0;bottom:0;top:var(--ie-title-h,36px);display:flex;flex-direction:column;background:var(--ui-bg);z-index:5}
.ie-kmode[hidden]{display:none}
.ck-bar{display:flex;align-items:center;gap:8px;padding:var(--ui-pad);flex-wrap:wrap;flex:none}
.ck-bar>.ui-search{width:220px;flex:none}
.ck-bar .grow{flex:1}
.ck-chips .n{display:inline-block;min-width:3ch;text-align:left}
.ck-info{padding:0 var(--ui-pad) 6px;flex:none;min-height:18px;font-variant-numeric:tabular-nums}
.ck-scroll{flex:1;min-height:0;overflow:auto;padding:0 var(--ui-pad) var(--ui-pad)}
.ck-cards{--ck-c:88px;display:grid;grid-template-columns:repeat(auto-fill,minmax(var(--ck-col,330px),1fr));grid-auto-rows:var(--ck-row,200px);gap:10px;align-content:start}
.ck{display:flex;flex-direction:column;gap:8px;padding:10px 12px;min-width:0;overflow:hidden}
.ck.done,.ck.ign{opacity:.62}
.ck .ck-top{display:flex;gap:10px;align-items:flex-start;flex:none}
.ck .ck-pic{display:flex;flex-direction:column;align-items:center;gap:3px;flex:none}
.ck .ck-pic small{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 3px)}
.ck .ck-ibox{width:44px;height:44px;display:grid;place-items:center;border-radius:var(--ui-r-sm);background:var(--ui-well);box-shadow:inset 0 0 0 1px var(--ui-line)}
.ck.k-gen .ck-ibox,.ck.k-other .ck-ibox,.ck.k-type .ck-ibox{box-shadow:inset 0 0 0 1px var(--ui-warn)}
.ck .ck-ibox img{width:24px;height:24px;image-rendering:pixelated}
.ck canvas{width:var(--ck-c);height:var(--ck-c);border-radius:var(--ui-r-sm);background:var(--ui-well);image-rendering:pixelated}
.ck .ck-who{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.ck .ck-who b{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:default}
.ck .ck-who .id{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px);font-variant-numeric:tabular-nums}
.ck .ck-why{color:var(--ui-warn);font-size:calc(var(--ui-fs) - 2px);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.ck.done .ck-why{color:var(--ui-ok)}
.ck .ck-of{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ck .ck-of a{color:var(--ui-info);cursor:pointer}
.ck .ck-sug{display:flex;align-items:center;gap:6px;height:28px;padding:0 6px;border-radius:var(--ui-r-sm);background:var(--ui-well);font-size:calc(var(--ui-fs) - 2px);color:var(--ui-tx-2);min-width:0;flex:none}
.ck .ck-sug img{width:24px;height:24px;image-rendering:pixelated;flex:none}
.ck .ck-sug .ck-ph{width:24px;height:24px;flex:none}
.ck .ck-sug span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ck .ck-acts{display:flex;gap:6px;margin-top:auto;flex:none}
.ck .ck-acts .ck-use{flex:1;min-width:0;justify-content:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ck .ck-acts .ck-ign{width:136px;justify-content:center}
.ck-more{grid-column:1/-1;justify-self:center}
`;

export function create(ctx) {
	const { $, $$, prefs, toast, nameOf } = ctx;
	const box = () => $('.ie-kmode');
	let scan = null;          // resultado do IconCheck
	let shown = PAGE;
	const state = new Map();  // id -> { done: recurso antigo, sug: {res, from, how} | null | undefined }
	const iconOk = new Map(); // recurso -> Promise<url | ''>
	let io = null;

	const ign = () => new Set((prefs.ckIgn || []).map(Number));
	function run() {
		const t0 = performance.now();
		scan = IconCheck.scan({
			ids: ItemMeta.ids(),
			look: id => ItemVisual.lookOf(id),
			res: id => DB.getItemInfo(id)?.identifiedResourceName || '',
			sprite: (kind, v) => (kind === 'robe' ? RobeTable : HatTable)[v] || '',
		});
		scan.ms = Math.round(performance.now() - t0);
		state.clear();
		shown = PAGE;
		return scan;
	}
	const ensure = () => scan || run();
	function iconUrl(res) {
		let p = iconOk.get(res);
		if (!p) {
			p = new Promise(resolve => {
				try { Client.loadFile(`${DB.INTERFACE_PATH}item/${res}.bmp`, data => resolve(data || ''), () => resolve('')); } catch { resolve(''); }
			});
			iconOk.set(res, p);
		}
		return p;
	}
	/** A primeira sugestão cujo arquivo de ícone existe (ou null). */
	async function pickSug(e) {
		for (const s of e.sug) if (await iconUrl(s.res)) return s;
		return null;
	}

	function listFor(k) {
		const s = ensure(), ig = ign(), q = fold($('.ck-q')?.value.trim()), part = prefs.ckPart || '';
		return s.list.filter(e => (k === 'ign' ? ig.has(e.id) : e.kind === k && !ig.has(e.id))
			&& (!part || e.part === part)
			&& (!q || (/^\d+$/.test(q) ? String(e.id).startsWith(q) : fold(nameOf(e.id)).includes(q))));
	}
	function paintCounts() {
		const s = ensure(), ig = ign(), part = prefs.ckPart || '';
		const n = { gen: 0, other: 0, type: 0, nodraw: 0, ign: 0 };
		for (const e of s.list) { if (part && e.part !== part) continue; if (ig.has(e.id)) n.ign++; else n[e.kind]++; }
		for (const [k, v] of Object.entries(n)) { const el = $(`.ck-chips [data-n="${k}"]`); if (el) el.textContent = v.toLocaleString('pt-BR'); }
		$$('.ck-chips .ui-chip').forEach(b => b.classList.toggle('on', b.dataset.k === (prefs.ckChip || 'gen')));
		$$('.ck-look button').forEach(b => b.classList.toggle('on', b.dataset.v === (prefs.ckOnly ? 'only' : 'char')));
		$$('.ck-size button').forEach(b => b.classList.toggle('on', b.dataset.v === (SIZES[prefs.ckSize] ? prefs.ckSize : 'p')));
		const sel = $('.ck-part');
		if (sel && sel.value !== part) sel.value = part;
	}
	function card(e) {
		const st = state.get(e.id) || {};
		const ig = ign().has(e.id);
		const el = document.createElement('div');
		el.className = `ui-card ck k-${e.kind}${st.done !== undefined ? ' done' : ''}${ig ? ' ign' : ''}`;
		el.dataset.id = e.id;
		const of = e.other ? `<div class="ck-of">${e.kind === 'other' ? 'Ícone de' : 'Ícone igual ao de'} <a data-open="${e.other}" data-tip-item="${e.other}">${esc(nameOf(e.other))}</a> #${e.other}</div>` : '<div class="ck-of">&nbsp;</div>';
		const lookTxt = prefs.ckOnly ? 'só o item' : 'no personagem';
		el.innerHTML = `<div class="ck-top">
			<div class="ck-pic"><div class="ck-ibox" data-tip-item="${e.id}"><span class="ic" data-id="${e.id}"></span></div><small>ícone</small></div>
			<div class="ck-pic"><canvas width="${sizeOf(prefs)[0]}" height="${sizeOf(prefs)[0]}" data-id="${e.id}"></canvas><small>${e.kind === 'nodraw' ? 'sem desenho' : lookTxt}</small></div>
			<div class="ck-who"><b data-tip-item="${e.id}">${esc(nameOf(e.id))}</b><span class="id">#${e.id} · ${e.part === 'robe' ? 'capa' : 'chapéu'} · View ${e.view}</span>
				<span class="ck-why">${st.done !== undefined ? '✓ corrigido: já vale no jogo' : esc(e.why)}</span>${of}</div></div>
			<div class="ck-sug"><span class="ck-ph"></span><span>${e.kind === 'nodraw' ? 'Escolha outro desenho na ficha (aba Visual)' : 'Procurando um ícone…'}</span></div>
			<div class="ck-acts"><button class="ui-btn sm ck-use${e.kind === 'nodraw' ? '' : ' ok'}" disabled>${e.kind === 'nodraw' ? 'Sem sugestão' : 'Procurando…'}</button>
				<button class="ui-btn sm ck-open" title="Abre a ficha do item (aba Visual)">Abrir</button>
				<button class="ui-btn sm ghost ck-ign">${ig ? 'Voltar a conferir' : 'Não é erro'}</button></div>`;
		ctx.fillIcons(el);
		return el;   // a sugestão entra depois que o cartão está na página (paintSug confere isConnected)
	}
	async function paintSug(el, e) {
		const st = state.get(e.id) || {};
		const btn = el.querySelector('.ck-use'), line = el.querySelector('.ck-sug');
		if (st.done !== undefined) {
			btn.disabled = false;
			btn.textContent = 'Desfazer';
			btn.title = 'Volta o ícone de antes (a versão anterior do item)';
			const s = st.sug, url = s && await iconUrl(s.res);
			if (!el.isConnected || !s) return;
			if (url) { const img = document.createElement('img'); img.src = url; line.firstElementChild.replaceWith(img); }
			line.lastElementChild.textContent = `Agora com o ícone de ${s.from ? `${nameOf(s.from)} #${s.from}` : 'o desenho'}`;
			return;
		}
		if (e.kind === 'nodraw') return;
		if (st.sug === undefined) st.sug = await pickSug(e), state.set(e.id, st);
		if (!el.isConnected) return;
		const s = st.sug;
		if (!s) {
			btn.classList.remove('ok');   // só a cor: o lugar e o tamanho continuam
			btn.textContent = 'Sem sugestão';
			btn.title = 'Nenhum item com o mesmo desenho tem um ícone que sirva, nem existe ícone com o nome do desenho: abra a ficha e troque o ícone (Divine Pride, galeria ou do PC)';
			line.lastElementChild.textContent = 'Sem sugestão pronta: abra a ficha';
			return;
		}
		const url = await iconUrl(s.res);
		if (!el.isConnected) return;
		const img = document.createElement('img');
		img.src = url;
		if (s.from) img.dataset.tipItem = s.from;
		line.firstElementChild.replaceWith(img);
		const who = s.from ? `${nameOf(s.from)} #${s.from}` : 'o desenho';
		line.lastElementChild.textContent = `Sugestão: ícone de ${who} (${HOW[s.how]})`;
		line.title = `Recurso ${s.res}`;
		btn.disabled = false;
		btn.textContent = !s.from ? 'Usar o ícone do desenho' : nameOf(s.from) === nameOf(e.id) ? `Usar o do #${s.from}` : `Usar o de ${nameOf(s.from)}`;
		btn.title = `Troca o ícone, a arte e o sprite no chão para os de ${who}. Já vale no jogo; Desfazer volta.`;
	}
	/** Confere as sugestões de toda a lista (8 por vez); `onStep(feitos, total)`. Devolve false se outra pintura começou. */
	let sugRun = 0;
	async function resolveSugs(list, onStep) {
		const run = ++sugRun;
		const todo = list.filter(e => e.kind !== 'nodraw' && (state.get(e.id) || {}).sug === undefined);
		let done = 0;
		onStep(done, todo.length);
		let i = 0;
		const worker = async () => {
			while (i < todo.length && run === sugRun) {
				const e = todo[i++];
				const st = state.get(e.id) || {};
				if (st.sug === undefined) { st.sug = await pickSug(e); state.set(e.id, st); }
				done++;
				if (run === sugRun && done % 20 === 0) onStep(done, todo.length);
			}
		};
		await Promise.all(Array.from({ length: 8 }, worker));
		return run === sugRun;
	}
	const hasSug = e => { const st = state.get(e.id) || {}; return st.done !== undefined || !!st.sug; };
	async function paint() {
		if (!box() || box().hidden) return;
		paintCounts();
		const k = prefs.ckChip || 'gen';
		let list = listFor(k);
		const sw = $('.ck-hassug input');
		if (sw) sw.checked = !!prefs.ckSug;
		// tudo já conferido: pinta na hora (sem await), e quem guarda a rolagem antes/depois continua certo
		const pend = prefs.ckSug && list.some(e => e.kind !== 'nodraw' && (state.get(e.id) || {}).sug === undefined);
		if (pend) {
			const grid = $('.ck-cards');
			stopPlay();
			io?.disconnect();
			const wait = document.createElement('div');
			wait.className = 'ui-empty ck-more';
			const step = (n, of) => { wait.textContent = `Procurando sugestões… ${n.toLocaleString('pt-BR')} de ${of.toLocaleString('pt-BR')}`; };
			let shownWait = false;
			const ok = await resolveSugs(list, (n, of) => {
				step(n, of);
				if (!shownWait && of) { shownWait = true; grid.replaceChildren(wait); $('.ck-total').textContent = 'Conferindo os arquivos das sugestões…'; }
			});
			if (!ok || box().hidden) return;
		} else sugRun++;
		if (prefs.ckSug) list = list.filter(hasSug);
		const grid = $('.ck-cards');
		const [side, row, col] = sizeOf(prefs);
		grid.style.setProperty('--ck-c', `${side}px`);
		grid.style.setProperty('--ck-row', `${row}px`);
		grid.style.setProperty('--ck-col', `${col}px`);
		stopPlay();
		io?.disconnect();
		const frag = document.createDocumentFragment();
		for (const e of list.slice(0, shown)) frag.append(card(e));
		if (list.length > shown) {
			const more = document.createElement('button');
			more.className = 'ui-btn sm ghost ck-more';
			more.textContent = `Mostrar mais (${(list.length - shown).toLocaleString('pt-BR')} restantes)`;
			frag.append(more);
		} else if (!list.length) {
			const none = document.createElement('div');
			none.className = 'ui-empty ck-more';
			none.textContent = k === 'ign' ? 'Nenhum item ignorado.' : prefs.ckSug ? 'Nenhum item com sugestão pronta neste motivo.' : 'Nenhum item com esse motivo.';
			frag.append(none);
		}
		grid.replaceChildren(frag);
		for (const el of grid.querySelectorAll('.ck[data-id]')) paintSug(el, scan.byId.get(Number(el.dataset.id)));
		$('.ck-total').textContent = `${list.length.toLocaleString('pt-BR')} ${list.length === 1 ? 'item' : 'itens'} · ${KINDS[k] || 'Ignorados'}${prefs.ckSug ? ' com sugestão' : ''} · `
			+ `${scan.universe.toLocaleString('pt-BR')} chapéus e capas conferidos em ${scan.ms} ms`;
		watchThumbs(grid);
	}
	/** Desenho só quando o cartão aparece (um observador para a grade inteira; fila de 3 no ItemVisual). */
	function watchThumbs(grid) {
		io = new IntersectionObserver(entries => {
			for (const en of entries) {
				if (!en.isIntersecting) continue;
				io.unobserve(en.target);
				const [, , , mc, mo] = sizeOf(prefs);
				ItemVisual.thumb(Number(en.target.dataset.id), en.target, { only: !!prefs.ckOnly, max: prefs.ckOnly ? mo : mc });
			}
		}, { root: $('.ck-scroll'), rootMargin: '200px 0px' });
		for (const c of grid.querySelectorAll('canvas[data-id]')) {
			const e = scan.byId.get(Number(c.dataset.id));
			if (e?.kind !== 'nodraw') io.observe(c);
		}
	}
	function repaintCard(id) {
		const old = $(`.ck[data-id="${id}"]`), e = scan?.byId.get(id);
		if (!old || !e) return;
		const el = card(e);
		old.replaceWith(el);
		paintSug(el, e);
		const c = el.querySelector('canvas[data-id]');
		if (c && e.kind !== 'nodraw') io?.observe(c);
	}
	async function use(id) {
		const e = scan.byId.get(id), st = state.get(id) || {};
		if (ctx.itemBusy?.(id)) { toast('Esse item está aberto com mudanças não salvas: salve ou descarte antes.', 'warn'); return; }
		const btn = $(`.ck[data-id="${id}"] .ck-use`);
		if (btn) btn.disabled = true;
		try {
			if (st.done !== undefined) {
				const f = JSON.parse(await ctx.call(`undo ${id}`, 15000));
				ctx.itemSaved(id, f);
				delete st.done;
				toast(`${nameOf(id)}: ícone de antes de volta.`, 'ok');
			} else {
				const s = st.sug;
				if (!s) return;
				const f = JSON.parse(await ctx.call(`set ${id} i=${ctx.pack(s.res)}`, 15000));
				ctx.itemSaved(id, f);
				st.done = e.res;
				toast(`${nameOf(id)}: ícone trocado. Já vale no jogo.`, 'ok');
			}
			state.set(id, st);
			ItemVisual.forget(id);
		} catch (error) {
			toast(error?.message || String(error), 'bad');
		}
		repaintCard(id);
	}
	function toggleIgnore(id) {
		const set = ign();
		if (set.has(id)) set.delete(id); else set.add(id);
		prefs.ckIgn = [...set];
		prefs.save?.();
		paintCounts();
		repaintCard(id);
	}

	// mouse sobre o cartão: o desenho anima (chapéus e capas animados); sai, volta parado
	let playing = null, stopFn = null;
	function stopPlay() { stopFn?.(); stopFn = null; playing = null; }
	function hover(ev) {
		const c = ev.target.closest?.('.ck[data-id]');
		const canvas = c?.querySelector('canvas[data-id]') || null;
		if (canvas === playing) return;
		stopPlay();
		if (!canvas) return;
		playing = canvas;
		stopFn = ItemVisual.thumbPlay(canvas);
	}

	let wired = false;
	function wire() {
		if (wired) return;
		wired = true;
		const root = box();
		ctx.tips(root);
		root.querySelector('.ck-scroll').addEventListener('mouseover', hover);
		root.querySelector('.ck-scroll').addEventListener('mouseleave', stopPlay);
		root.addEventListener('click', ev => {
			const chip = ev.target.closest('.ck-chips [data-k]');
			if (chip) { prefs.ckChip = chip.dataset.k; prefs.save?.(); shown = PAGE; paint(); $('.ck-scroll').scrollTop = 0; return; }
			const lk = ev.target.closest('.ck-look [data-v]');
			if (lk) { prefs.ckOnly = lk.dataset.v === 'only'; prefs.save?.(); paint(); return; }
			const sz = ev.target.closest('.ck-size [data-v]');
			if (sz) { prefs.ckSize = sz.dataset.v; prefs.save?.(); const sc = $('.ck-scroll'), top = sc.scrollTop; paint(); sc.scrollTop = top; return; }
			if (ev.target.closest('.ck-again')) { run(); paint(); toast(`Conferência refeita: ${scan.list.length.toLocaleString('pt-BR')} suspeitos.`, 'ok'); return; }
			if (ev.target.closest('.ck-more')?.matches('button')) {
				const sc = $('.ck-scroll'), top = sc.scrollTop;
				shown += PAGE * 2;
				paint();
				sc.scrollTop = top;
				return;
			}
			const open = ev.target.closest('[data-open]');
			if (open) { ctx.openItem(Number(open.dataset.open), 'visual'); return; }
			const c = ev.target.closest('.ck[data-id]');
			if (!c) return;
			const id = Number(c.dataset.id);
			if (ev.target.closest('.ck-use')) use(id);
			else if (ev.target.closest('.ck-open')) ctx.openItem(id, 'visual');
			else if (ev.target.closest('.ck-ign')) toggleIgnore(id);
		});
		let qt = 0;
		$('.ck-q').addEventListener('input', () => { clearTimeout(qt); qt = setTimeout(() => { shown = PAGE; paint(); }, 150); });
		$('.ck-hassug input').addEventListener('change', ev => { prefs.ckSug = ev.target.checked; prefs.save?.(); shown = PAGE; paint(); $('.ck-scroll').scrollTop = 0; });
		$('.ck-part').addEventListener('change', ev => { prefs.ckPart = ev.target.value; prefs.save?.(); shown = PAGE; paint(); });
	}

	return {
		visible: () => !!box() && !box().hidden,
		show() { box().hidden = false; wire(); if (!scan) run(); paint(); },
		hide() { if (box()) box().hidden = true; io?.disconnect(); stopPlay(); sugRun++; },
		suspect: id => { const e = ensure().byId.get(id); return e && e.kind !== 'nodraw' && !ign().has(id) ? e : null; },
		count: () => { const ig = ign(); return ensure().list.filter(e => e.kind !== 'nodraw' && !ig.has(e.id)).length; },
		/** um item mudou por fora (ficha salva): a próxima conferência vê; o cartão aberto mostra o novo ícone */
		changed(id) { if (scan?.byId.has(id)) repaintCard(id); },
	};
}

export default { create, HTML, CSS };
