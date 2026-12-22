/**
 * EfeitosPane — aba Efeitos do Editor de itens (#937): pôr num item um efeito que já existe (aura, pé, costas, cabeça).
 * Prévia aprovada: ro-source/docs/editor-itens/preview.html (aba Efeitos). Efeito próprio (criar, editar) é a fase 6 (#944).
 *
 * - Biblioteca: os efeitos que o `hateffect` do rAthena aceita (HatEffects.js, gerado do enum HAT_EF_* pelo editor_itens.py),
 *   com busca, filtro por lugar (pelo Lua de efeitos do client: GetEffectType 3/4 = pé, IsAttachedToHead = cabeça,
 *   IsRenderBeforeCharacter = atrás) e por quem usa (costume, equipamento, nenhum item; ItemMeta.hatEffect de cada item).
 * - "Pôr neste item" escreve `hateffect HAT_EF_X,true;` no Script e `hateffect HAT_EF_X,false;` no UnEquipScript do rascunho
 *   (vale ao Salvar, que compila e aplica ao vivo como qualquer bônus, #934). "Tirar" apaga as duas linhas.
 * - "Provar no meu personagem": ItemVisual.tryOn, só neste client, até Tirar a prova (afaste a janela para ver).
 *   "Provar ao clicar" (guardado em prefs.fxAutoTry): cada clique na biblioteca já prova o efeito.
 *   "Somar lugares diferentes" (prefs.fxStack): ligado, fica um efeito provado por lugar (aura, pé, atrás, cabeça) e o novo troca só o
 *   do mesmo lugar; desligado, um efeito por vez. As provas ficam em `tried` (lugar -> efeito); "Tirar todas as provas" limpa.
 * - Tab / Shift+Tab passam para o próximo / anterior efeito da lista (HotkeyHub, itemedit.fxnext/fxprev). Só valem com a janela
 *   na frente, a aba Efeitos aberta e o foco num efeito; fora disso a tecla segue para quem a usa. Com "Provar ao clicar", prova.
 *
 *   const pane = EfeitosPane.create(ctx);   pane.paint();   pane.onShow();
 */
import ItemMeta from 'UI/Components/ItemMeta/ItemMeta.js';
import ItemVisual from 'UI/Components/ItemVisual/ItemVisual.js';
import { callHatScript, whenHatScriptLoaded } from 'DB/Effects/HatEffectLoader.js';
import FX from 'UI/Components/ItemEditor/HatEffects.js';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';

const PLACES = [['', 'Todos'], ['aura', 'Aura'], ['pe', 'Pé'], ['costas', 'Atrás'], ['cabeca', 'Cabeça']];
const USERS = [['', 'Qualquer'], ['cos', 'Em costume'], ['equ', 'Em equipamento'], ['none', 'Sem item']];
const PLACE_TXT = { aura: 'aura (na frente)', pe: 'pé (pegadas)', costas: 'atrás do personagem', cabeca: 'na cabeça', '?': 'lugar desconhecido' };
const MAX_CELLS = 400;
const nice = n => String(n).replace(/^(HAT_EF_|FOOTPRINT_EF_)/, '').replace(/^C_/, '').toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
const COSTUME_BITS = 0x400 | 0x800 | 0x1000 | 0x2000;

export const HTML = `<div class="pane fpane" data-p="efeitos" hidden>
	<div class="col grow">
		<div class="ui-card"><h3 class="ui-sec">Efeitos deste item</h3><div class="ui-card-body">
			<div class="fx-on ie-fxon">&nbsp;</div>
			<div class="hint">O editor escreve <code>hateffect …,true</code> no Script e <code>…,false</code> no UnEquipScript. Vale ao Salvar.</div>
		</div></div>
		<div class="fx-bar">
			<input class="ie-fxq" data-ui-search placeholder="Buscar efeito (nome ou item que usa)">
			<span class="ui-seg ie-fxplace">${PLACES.map(([k, l]) => `<button data-k="${k}">${l}</button>`).join('')}</span>
			<span class="ui-select" title="Quem já usa o efeito"><select class="ie-fxuse">${USERS.map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></span>
		</div>
		<div class="hint ie-fxcount">&nbsp;</div>
		<div class="fxlib ie-fxlib"></div>
	</div>
	<div class="col fixed fxside">
		<div class="ui-card"><h3 class="ui-sec">Efeito escolhido</h3><div class="ui-card-body fxinfo ie-fxinfo"><span class="hint">Escolha um efeito na lista.</span></div></div>
		<button class="ui-btn pri ie-fxput" disabled>Pôr neste item</button>
		<button class="ui-btn ie-fxtry" disabled title="Liga o efeito no SEU personagem, só neste client (afaste a janela para ver)">Provar no meu personagem</button>
		<label class="ui-switch" title="Cada efeito que você clicar na lista já vai para o seu personagem (só neste client); fica ligado para a próxima vez"><input type="checkbox" class="ie-fxauto"><i></i>Provar ao clicar</label>
		<label class="ui-switch" title="Ligado: um efeito por lugar (aura, pé, atrás, cabeça) ao mesmo tempo; provar outro do mesmo lugar troca só aquele. Desligado: um efeito por vez"><input type="checkbox" class="ie-fxstack"><i></i>Somar lugares diferentes</label>
		<div class="row"><span class="hint ie-fxtried">&nbsp;</span><span class="grow"></span><button class="ui-btn sm ghost ie-fxclear" disabled title="Tira do seu personagem todos os efeitos provados">Tirar todas as provas</button></div>
		<div class="hint">A prova não muda nada no servidor; some ao Tirar a prova, ao fechar o editor ou ao trocar de item.</div>
	</div>
</div>`;

export const CSS = `
.fpane .col.grow{min-width:0}
.fx-on{display:flex;flex-wrap:wrap;gap:6px;align-items:center;min-height:30px}
.fx-on .ui-chip .x{cursor:pointer;margin-left:6px;color:var(--ui-tx-3)}
.fx-on .ui-chip .x:hover{color:var(--ui-bad)}
.fx-bar{display:flex;gap:6px;align-items:center;flex:none}
.fx-bar .ui-search{flex:1;min-width:160px}
.ie-fxcount{flex:none;height:18px}
.fxlib{flex:1;min-height:0;overflow:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:6px;align-content:start}
.fxc{display:flex;flex-direction:column;gap:1px;padding:5px 8px;border:1px solid var(--ui-line);border-radius:var(--ui-r-sm);background:var(--ui-tile);cursor:pointer;min-width:0;content-visibility:auto;contain-intrinsic-size:auto 46px}
.fxc:hover{background:var(--ui-tile-h)}
.fxc.on{border-color:var(--ui-ac);background:var(--ui-sel)}
.fxc:focus{outline:none}
.fxc:focus-visible,.fxc.on:focus{box-shadow:0 0 0 2px var(--ui-ac-soft)}
.fxc.mine{box-shadow:inset 3px 0 0 var(--ui-ok)}
.fxc b{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fxc small{color:var(--ui-tx-3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:calc(var(--ui-fs) - 2px)}
.fxside{width:300px;margin-left:var(--ui-gap)}
.fxside .row{min-height:26px}
.ie-fxtried{flex:1;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.fxinfo{display:flex;flex-direction:column;gap:4px;height:190px;overflow:auto}
.fxinfo code{font-family:var(--ui-mono);color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px)}
.fxinfo .us{display:flex;flex-direction:column;gap:2px}
.fxinfo .us a{color:var(--ui-info);cursor:pointer}
`;

export function create(ctx) {
	const { $, $$, toast, esc, nameOf, prefs } = ctx;
	let place = '', picked = 0, users = null, placeOf = null, qTimer = 0;
	const tried = new Map();   // lugar -> efeito provado agora (só neste client)
	const isTried = id => [...tried.values()].includes(id);
	const byId = new Map(FX.map(([id, n]) => [id, n]));
	const byName = new Map(FX.map(([id, n]) => [n, id]));

	/** efeito → itens que o ligam (ItemMeta.hatEffect, a tabela compilada), uma vez */
	function usersOf() {
		if (users) return users;
		users = new Map();
		for (const id of ItemMeta.ids()) {
			const fx = ItemMeta.hatEffect(id);
			if (!fx) continue;
			if (!users.has(fx)) users.set(fx, []);
			users.get(fx).push(id);
		}
		return users;
	}
	/** lugar pelo Lua do client (depois de carregado); '?' sem resposta */
	function placeFor(id) {
		if (!placeOf) placeOf = new Map();
		if (placeOf.has(id)) return placeOf.get(id);
		const type = callHatScript('GetEffectType', 'd>d', [id])?.[0];
		if (type === undefined && !callHatScript('IsAttachedToHead', 'd>b', [id])) return '?';   // Lua ainda não carregou
		const p = type === 3 || type === 4 || /^FOOTPRINT_/.test(byId.get(id) || '') ? 'pe'
			: callHatScript('IsAttachedToHead', 'd>b', [id])?.[0] ? 'cabeca'
				: callHatScript('IsRenderBeforeCharacter', 'd>b', [id])?.[0] ? 'costas' : 'aura';
		placeOf.set(id, p);
		return p;
	}
	const isCostume = id => (ItemMeta.locationMask(id) & COSTUME_BITS) !== 0;

	/** efeitos do rascunho: linhas `hateffect X,true` do Script */
	function onItem() {
		const s = ctx.draft()?.s;
		if (s === undefined) return null;
		const out = [];
		for (const m of String(s).matchAll(/hateffect\s*\(?\s*(HAT_EF_\w+|FOOTPRINT_EF_\w+|\d+)\s*,\s*(true|1)\s*\)?\s*;/g)) {
			const id = /^\d+$/.test(m[1]) ? Number(m[1]) : byName.get(m[1]) || 0;
			if (id && !out.includes(id)) out.push(id);
		}
		return out;
	}

	function paintOn() {
		const list = onItem(), box = $('.ie-fxon');
		if (!ctx.sel()) { box.innerHTML = '&nbsp;'; return; }
		if (list === null) { box.innerHTML = '<span class="hint">Lendo o servidor…</span>'; return; }
		box.innerHTML = list.length ? list.map(id => `<span class="ui-chip on" data-fx="${id}" title="${esc(byId.get(id) || id)}">${esc(nice(byId.get(id) || `#${id}`))}<span class="x" data-off="${id}" title="Tirar do item (Script e UnEquipScript)">×</span></span>`).join('')
			: '<span class="hint">Nenhum. Escolha um na biblioteca e clique em "Pôr neste item".</span>';
	}
	function paintLib() {
		const q = $('.ie-fxq').value.trim().toLowerCase();
		const use = $('.ie-fxuse').value;
		const u = usersOf(), mine = new Set(onItem() || []);
		const hit = [];
		for (const [id, name] of FX) {
			const us = u.get(id) || [];
			if (place && placeFor(id) !== place) continue;
			if (use === 'none' && us.length) continue;
			if (use === 'cos' && !us.some(isCostume)) continue;
			if (use === 'equ' && !us.some(x => !isCostume(x))) continue;
			if (q && !name.toLowerCase().includes(q.replace(/\s+/g, '_')) && !nice(name).toLowerCase().includes(q) && !us.some(x => nameOf(x).toLowerCase().includes(q))) continue;
			hit.push([id, name, us]);
		}
		const show = hit.slice(0, MAX_CELLS);
		$('.ie-fxlib').innerHTML = show.map(([id, name, us]) => `<div class="fxc${id === picked ? ' on' : ''}${mine.has(id) ? ' mine' : ''}" data-id="${id}" tabindex="-1" title="${esc(name)}">
			<b>${esc(nice(name))}</b><small>${esc(PLACE_TXT[placeFor(id)] || '')} · ${us.length ? `${us.length} ${us.length === 1 ? 'item' : 'itens'}` : 'nenhum item'}</small></div>`).join('')
			|| '<div class="hint">Nenhum efeito com esse filtro.</div>';
		$('.ie-fxcount').textContent = `${hit.length} de ${FX.length} efeitos${hit.length > show.length ? ` (mostrando ${show.length})` : ''}`;
	}
	function paintInfo() {
		const box = $('.ie-fxinfo');
		const put = $('.ie-fxput'), tr = $('.ie-fxtry');
		const mine = (onItem() || []).includes(picked);
		put.disabled = !picked || !ctx.sel() || onItem() === null || mine;
		put.textContent = mine ? 'Já está neste item' : 'Pôr neste item';
		tr.disabled = !picked;
		tr.textContent = isTried(picked) ? 'Tirar a prova' : 'Provar no meu personagem';
		$('.ie-fxclear').disabled = !tried.size;
		$('.ie-fxtried').textContent = tried.size ? `Provando: ${[...tried.values()].map(id => nice(byId.get(id) || id)).join(', ')}` : '\u00a0';
		$('.ie-fxtried').title = $('.ie-fxtried').textContent;
		if (!picked) { box.innerHTML = '<span class="hint">Escolha um efeito na lista.</span>'; return; }
		const name = byId.get(picked) || '', us = usersOf().get(picked) || [];
		box.innerHTML = `<b>${esc(nice(name))}</b><code>${esc(name)} · id ${picked}</code><span>${esc(PLACE_TXT[placeFor(picked)] || '')}</span>
			<span class="hint">${us.length ? `Usado por ${us.length} ${us.length === 1 ? 'item' : 'itens'}:` : 'Nenhum item do jogo usa.'}</span>
			<div class="us">${us.slice(0, 12).map(id => `<a data-open="${id}" title="Abrir no editor">${esc(nameOf(id))} <small>#${id}</small></a>`).join('')}${us.length > 12 ? `<span class="hint">e mais ${us.length - 12}</span>` : ''}</div>`;
	}
	function paint() { paintOn(); paintInfo(); }

	/** põe/tira as linhas hateffect no rascunho (Script e UnEquipScript) */
	function put(id) {
		const d = ctx.draft();
		if (!d || d.s === undefined) return;
		const name = byId.get(id) || String(id);
		d.s = `${String(d.s).replace(/\s+$/, '')}${d.s.trim() ? '\n' : ''}hateffect ${name},true;`;
		d.u = `${String(d.u || '').replace(/\s+$/, '')}${String(d.u || '').trim() ? '\n' : ''}hateffect ${name},false;`;
		ctx.changed();
		toast(`${nice(name)} posto no item (vale ao Salvar).`, 'ok');
	}
	function off(id) {
		const d = ctx.draft();
		if (!d || d.s === undefined) return;
		const name = byId.get(id) || String(id);
		const rx = new RegExp(`^[ \\t]*hateffect\\s*\\(?\\s*(?:${name}|${id})\\s*,\\s*(?:true|false|1|0)\\s*\\)?\\s*;[ \\t]*\\r?\\n?`, 'gm');
		const sv = ctx.saved() || {};
		for (const k of ['s', 'u']) {
			const v = String(d[k] || '').replace(rx, '');
			// sobrou só a quebra de linha que o Pôr acrescentou: volta ao texto salvo (o item não fica "não salvo" à toa)
			d[k] = sv[k] !== undefined && v.trimEnd() === String(sv[k]).trimEnd() ? sv[k] : v.replace(/\n+$/, '');
		}
		ctx.changed();
		toast(`${nice(name)} tirado do item (vale ao Salvar).`, 'ok');
	}
	function untryAll() {
		for (const id of tried.values()) ItemVisual.untry(id);
		tried.clear();
	}
	function tryIt(quiet = false) {
		if (!picked) return;
		if (isTried(picked)) {   // de novo no mesmo: tira a prova dele
			for (const [k, id] of tried) if (id === picked) { ItemVisual.untry(id); tried.delete(k); }
			paintInfo();
			return;
		}
		const where = placeFor(picked) || '?';
		if (prefs?.fxStack) {   // um por lugar: troca só o do mesmo lugar
			const old = tried.get(where);
			if (old) { ItemVisual.untry(old); tried.delete(where); }
		} else untryAll();      // um por vez
		const err = ItemVisual.tryOn(picked);
		if (err) toast(err, 'warn');
		else {
			tried.set(where, picked);
			if (!quiet) toast('Ligado no seu personagem (só neste client). Afaste a janela para ver.', 'ok');
		}
		paintInfo();
	}

	$('.ie-fxplace').addEventListener('click', e => {
		const b = e.target.closest('[data-k]');
		if (!b) return;
		place = b.dataset.k;
		$$('.ie-fxplace > button').forEach(x => x.classList.toggle('on', x === b));
		paintLib();
	});
	$('.ie-fxuse').addEventListener('change', () => paintLib());
	ctx.root().addEventListener('input', e => {
		if (!e.target.matches?.('.ie-fxq')) return;
		clearTimeout(qTimer);
		qTimer = setTimeout(paintLib, 150);
	});
	/** Escolhe o efeito do quadro `c`: foco nele (para o Tab), marca e, com "Provar ao clicar", prova. */
	function choose(c) {
		if (!c) return;
		picked = Number(c.dataset.id);
		$$('.ie-fxlib .fxc.on').forEach(x => x.classList.remove('on'));
		c.classList.add('on');
		c.focus({ preventScroll: true });
		const lib = $('.ie-fxlib'), b = lib.getBoundingClientRect(), r = c.getBoundingClientRect();   // rola só a lista (nunca scrollIntoView)
		if (r.top < b.top) lib.scrollTop += r.top - b.top - 4;
		else if (r.bottom > b.bottom) lib.scrollTop += r.bottom - b.bottom + 4;
		if (prefs?.fxAutoTry && !isTried(picked)) tryIt(true);   // "Provar ao clicar": já veste (tryIt desenha a info)
		else paintInfo();
	}
	$('.ie-fxlib').addEventListener('click', e => choose(e.target.closest('.fxc[data-id]')));
	// Tab / Shift+Tab entre os efeitos: só com a aba Efeitos visível e o foco num efeito desta lista (senão a tecla segue)
	const focusedFx = () => {
		const a = ctx.root()?.activeElement;
		return ctx.visible() && a?.matches?.('.fxc[data-id]') && $('.ie-fxlib')?.contains(a) ? a : null;
	};
	for (const [id, label, key, dir] of [
		['itemedit.fxnext', 'Editor de itens: próximo efeito da lista (com o foco num efeito)', { code: 'Tab' }, 1],
		['itemedit.fxprev', 'Editor de itens: efeito anterior da lista (com o foco num efeito)', { code: 'Tab', shift: true }, -1],
	]) {
		Hotkeys.register({
			id, label, module: 'Editor de itens', group: 'itens', default: key, scope: 'window:ItemEditorWindow', priority: 20,
			when: () => !!focusedFx(),
			run: () => {
				const cur = focusedFx();
				if (!cur) return false;
				const next = dir > 0 ? cur.nextElementSibling : cur.previousElementSibling;
				if (next?.matches?.('.fxc[data-id]')) choose(next);
				return true;   // no fim da lista fica no último (a tecla não sai para o jogo nem tira o foco)
			},
		});
	}
	$('.ie-fxauto').checked = !!prefs?.fxAutoTry;
	// a mesma opção mora nas receitas (aba Bônus, modo Combos): o switch se acerta ao voltar o mouse
	$('.ie-fxauto').closest('.pane')?.addEventListener('pointerenter', () => { $('.ie-fxauto').checked = !!prefs?.fxAutoTry; });
	$('.ie-fxauto').addEventListener('change', e => {
		prefs.fxAutoTry = e.target.checked;
		prefs.save?.();
		if (e.target.checked && picked && !isTried(picked)) tryIt(true);
	});
	$('.ie-fxstack').checked = !!prefs?.fxStack;
	$('.ie-fxstack').addEventListener('change', e => {
		prefs.fxStack = e.target.checked;
		prefs.save?.();
		if (!e.target.checked && tried.size > 1) {   // voltou a um por vez: fica só o escolhido (ou o último)
			const keep = isTried(picked) ? picked : [...tried.values()].pop();
			for (const [k, id] of [...tried]) if (id !== keep) { ItemVisual.untry(id); tried.delete(k); }
			paintInfo();
		}
	});
	$('.ie-fxclear').addEventListener('click', () => { untryAll(); paintInfo(); toast('Provas tiradas do seu personagem.', 'ok');
	});
	$('.ie-fxinfo').addEventListener('click', e => { const a = e.target.closest('[data-open]'); if (a) ctx.openItem(Number(a.dataset.open)); });
	$('.ie-fxon').addEventListener('click', e => {
		const x = e.target.closest('[data-off]');
		if (x) { off(Number(x.dataset.off)); return; }
		const c = e.target.closest('[data-fx]');
		if (c) { picked = Number(c.dataset.fx); paintInfo(); paintLib(); }
	});
	$('.ie-fxput').addEventListener('click', () => { if (picked) put(picked); });
	$('.ie-fxtry').addEventListener('click', () => tryIt());
	$('.ie-fxplace > button').classList.add('on');
	// o lugar de cada efeito vem do Lua do client, que carrega no login: a lista se refaz quando ele chega
	whenHatScriptLoaded(() => { placeOf = null; if (ctx.visible()) paintLib(); });

	return {
		paint,
		onShow() { paintLib(); paint(); },
		/** item trocado ou janela fechada: a prova sai */
		reset() { untryAll(); paintInfo(); },
	};
}

export default { create, HTML, CSS };
