/**
 * Radial inteiro no cursor e edição das vagas dos radiais da HUD (épico 42, #592-#597). Plano: ro-source/HUD-RADIAL-PROJECT.md;
 * prévia aprovada: docs/tema/hud/radial.html.
 *
 * Este arquivo tem a geometria das vagas fixas e a camada sobre o jogo: o fundo e o centro do radial inteiro, o lápis e o
 * modo de edição inteiro (vagas, cópias dos atalhos, bandeja Disponíveis, Salvar/Cancelar). Quem posiciona os botões de
 * verdade no uso é o HudButtonDock; na edição eles somem e esta camada desenha cópias.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';

// ---------- vagas fixas ----------
export const RINGS = {
	full: [{ n: 8, r: 100 }, { n: 14, r: 176 }, { n: 20, r: 252 }],
	quarter: [3, 4, 6, 8, 10].map((n, k) => ({ n, r: 118 + 100 * k })),
};
export const GEO = {};
for (const kind of ['full', 'quarter']) {
	GEO[kind] = [];
	RINGS[kind].forEach((g, k) => {
		for (let j = 0; j < g.n; j++) {
			GEO[kind].push({ ring: k, j, r: g.r,
				a: kind === 'full' ? -Math.PI / 2 + 2 * Math.PI * j / g.n : (Math.PI / 2) * (0.06 + 0.88 * j / (g.n - 1)) });
		}
	});
}
export const NSLOTS = { full: GEO.full.length, quarter: GEO.quarter.length };   // 42 e 31
export const HALF = 28, LABEL = 20, MARGIN = 8;
const TRAY_W = 392, TRAY_COLS = 5;
const W = () => window.innerWidth, H = () => window.innerHeight;
export const clamp = (v, a, b) => (a > b ? (a + b) / 2 : Math.max(a, Math.min(b, v)));

/** Anel mais de fora com algum atalho (o anel de fora vazio não aparece e o radial encolhe). */
export function usedRing(kind, arr, has) {
	let m = 0;
	arr.forEach((id, i) => { if (id && has(id)) m = Math.max(m, GEO[kind][i].ring); });
	return m;
}
/** Centro do radial inteiro: o cursor, ou o ponto mais próximo em que o radial cabe inteiro (preso por eixo). */
export function placeFull(req, R) {
	const need = R + HALF + LABEL + MARGIN, needTop = R + HALF + MARGIN;
	return { x: clamp(req.x, need, W() - need), y: clamp(req.y, needTop, H() - need) };
}
/** Centro da vaga i na tela. Inteiro: em volta de o; ¼: em volta do botão Atalhos (L), espelhado pelo canto. */
export function slotXY(kind, i, o, L) {
	const g = GEO[kind][i];
	if (kind === 'full') return { x: o.x + g.r * Math.cos(g.a), y: o.y + g.r * Math.sin(g.a) };
	return { x: L.cx + L.sx * g.r * Math.cos(g.a), y: L.cy + L.sy * g.r * Math.sin(g.a) };
}
/** No ¼, vaga que cai fora da tela (tela baixa com 5 anéis) não aparece. */
export const isOff = (kind, p) => kind === 'quarter' && (p.x < HALF + 4 || p.x > W() - HALF - 4 || p.y < HALF + 4 || p.y > H() - HALF - LABEL);

// ---------- camada ----------
const PEN_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>';
const CSS = `:host{left:0!important;top:0!important;width:100vw;height:100vh;pointer-events:none}
#HudRadial{position:absolute;inset:0;pointer-events:none;user-select:none;-webkit-user-select:none;font:var(--ui-fs)/1.3 var(--ui-font);color:var(--ui-tx)}
.scrim{position:absolute;inset:0;z-index:1;background:var(--ui-scrim);opacity:0;transition:opacity .25s}
.editing .scrim{opacity:.55;pointer-events:auto}
.fan{position:absolute;left:0;top:0;z-index:2;border-radius:50%;opacity:0;transform:scale(.6);transition:opacity .22s,transform .3s cubic-bezier(.2,.9,.3,1.1),left .3s,top .3s,width .3s,height .3s;background:radial-gradient(circle,color-mix(in srgb,var(--ui-bg) 72%,transparent) 0%,color-mix(in srgb,var(--ui-bg) 48%,transparent) 100%);border:1px solid color-mix(in srgb,var(--ui-line-2) 70%,transparent);backdrop-filter:blur(2px)}
.fan.quarter{border:0;background:radial-gradient(circle,color-mix(in srgb,var(--ui-bg) 70%,transparent) 0%,color-mix(in srgb,var(--ui-bg) 45%,transparent) 70.5%,transparent 71%);-webkit-mask:radial-gradient(circle,#000 70.5%,transparent 71%);mask:radial-gradient(circle,#000 70.5%,transparent 71%)}
.fan.show{opacity:1;transform:scale(1);pointer-events:auto}
.shift{position:absolute;inset:0;z-index:3;width:100%;height:100%;opacity:0;transition:opacity .3s}
.shift.show{opacity:1}
.shift line{stroke:var(--ui-ac);stroke-width:2;stroke-dasharray:5 5}
.shift circle{fill:var(--ui-ac)}
.it{position:absolute;left:0;top:0;z-index:8;width:56px;height:56px;border-radius:50%!important;display:grid;place-items:center;padding:0;margin:0;font:inherit;transform:translate(var(--fx),var(--fy)) scale(.3);opacity:0;transition:transform .32s cubic-bezier(.2,.9,.3,1.2),opacity .2s ease,border-color .15s,box-shadow .15s,filter .15s;touch-action:none}
.it .art{width:26px;height:26px;display:grid;place-items:center;pointer-events:none}
.it .art svg,.it .art img{width:26px;height:26px;object-fit:contain}
.it .ui-hudglyph{font-size:22px;line-height:26px;color:var(--ui-gold)}
.it .ui-hudkey{left:-6px;top:-6px;font-size:9.5px;box-shadow:none}
.it .nm{position:absolute;top:59px;left:50%;width:84px;transform:translateX(-50%);padding:1px 4px;border-radius:6px;text-align:center;background:color-mix(in srgb,var(--ui-title-bg) 88%,transparent);color:var(--ui-tx);font:600 10.5px/1.15 var(--ui-font);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none}
.it .new{display:none;position:absolute;left:-8px;top:-8px;padding:2px 5px;border-radius:6px;font:700 9.5px/1 var(--ui-font);background:var(--ui-ac);color:var(--ui-on-ac);box-shadow:0 0 0 2px var(--ui-title-bg);pointer-events:none}
.it.fresh .new{display:block}
.it.fresh .ui-hudkey{display:none}
.it .rm{display:none;position:absolute;right:-7px;top:-7px;width:24px;height:24px;border-radius:50%;place-items:center;font:700 16px/1 var(--ui-font);background:var(--ui-bad);color:var(--ui-on-mod);box-shadow:0 0 0 2px var(--ui-title-bg);cursor:pointer;transition:transform .15s,filter .15s}
.it .rm:hover{filter:var(--ui-hov-f);transform:scale(1.1)}
.it.inslot .rm{display:grid}
.it.show{transform:translate(var(--tx),var(--ty)) scale(1);opacity:1;pointer-events:auto;cursor:grab}
.entering .it.show{transition-delay:var(--d)}
.it.sel{border-color:var(--ui-ac)!important;box-shadow:var(--ui-shadow),0 0 0 4px var(--ui-ac)!important;transform:translate(var(--tx),var(--ty)) scale(1.1)}
.it.sel:hover{filter:var(--ui-hov-f)}
.it.swap{transform:translate(var(--tx),var(--ty)) scale(.86);opacity:.6}
.it.drag{transition:none;transform:translate(var(--dx),var(--dy)) scale(1.14);z-index:40;cursor:grabbing;box-shadow:var(--ui-shadow),0 0 0 3px var(--ui-ac)!important;opacity:.96}
.it.drag .rm,.it.drag .nm{display:none}
.slot{position:absolute;left:0;top:0;z-index:5;width:56px;height:56px;border-radius:50%;display:grid;place-items:center;box-sizing:border-box;border:2px dashed var(--ui-line-2);background:color-mix(in srgb,var(--ui-bg) 55%,transparent);color:var(--ui-tx-3);font:400 20px/1 var(--ui-font);transform:translate(var(--tx),var(--ty)) scale(.3);opacity:0;cursor:pointer;transition:transform .3s cubic-bezier(.2,.9,.3,1.2),opacity .25s,border-color .15s,background .15s}
.slot span{opacity:0;transition:opacity .15s}
.slot.show{transform:translate(var(--tx),var(--ty)) scale(1);opacity:1;pointer-events:auto}
.slot.show.empty span{opacity:.8}
.slot.show:hover{border-color:var(--ui-ac);background:var(--ui-ac-soft)}
.entering .slot.show{transition-delay:var(--d)}
.slot.target{border-style:solid;border-color:var(--ui-ac);background:var(--ui-ac-soft);transform:translate(var(--tx),var(--ty)) scale(1.18)}
.picking .slot.show.empty{animation:hr-pulse 1.1s ease-in-out infinite;border-color:var(--ui-ac)}
@keyframes hr-pulse{50%{background:var(--ui-ac-soft)}}
.pen{position:absolute;left:0;top:0;z-index:7;width:36px;height:36px;border-radius:50%;display:flex;align-items:center;justify-content:center;padding:0;margin:0;cursor:pointer;border:1px solid var(--ui-line-2);background:var(--ui-title-bg);color:var(--ui-tx-2);box-shadow:var(--ui-shadow-sm);transform:translate(var(--x),var(--y)) translate(-50%,-50%) scale(.4);opacity:0;transition:transform .3s cubic-bezier(.2,.9,.3,1.2) .12s,opacity .2s,border-color .15s,color .15s,filter .15s;touch-action:none}
.pen svg{width:16px;height:16px;flex:none;pointer-events:none}
.pen.show{transform:translate(var(--x),var(--y)) translate(-50%,-50%) scale(1);opacity:1;pointer-events:auto}
.pen.show:hover{border-color:var(--ui-ac);color:var(--ui-ac);filter:var(--ui-hov-f)}
.pen i{display:none;position:absolute;right:-2px;top:-2px;width:11px;height:11px;border-radius:50%;background:var(--ui-ac);box-shadow:0 0 0 2px var(--ui-title-bg)}
.pen.fresh i{display:block}
.hubtxt{position:absolute;left:0;top:0;z-index:6;width:150px;margin:-22px 0 0 -75px;text-align:center;opacity:0;transition:opacity .2s;transform:translate(var(--x),var(--y))}
.hubtxt.show{opacity:1}
.hubtxt b{display:block;font:600 calc(var(--ui-fs) + 0px) var(--ui-font);color:var(--ui-tx);text-shadow:0 1px 2px var(--ui-bg)}
.hubtxt small{display:block;font:600 calc(var(--ui-fs) - 2px) var(--ui-font);color:var(--ui-tx-2)}
.tray{position:absolute;left:0;top:0;z-index:4;width:${TRAY_W}px;display:flex;flex-direction:column;border-radius:var(--ui-r-lg);background:var(--ui-menu-bg);border:1px solid var(--ui-line-2);box-shadow:var(--ui-shadow);opacity:0;transform:translate(var(--x),var(--y)) translateX(var(--slide,30px)) scale(.97);transition:opacity .25s,transform .35s cubic-bezier(.2,.9,.3,1.1),border-color .15s,box-shadow .15s}
.editing .tray{opacity:1;pointer-events:auto;transform:translate(var(--x),var(--y))}
.tray.drop{border-color:var(--ui-ac);box-shadow:var(--ui-shadow),0 0 0 4px var(--ui-ac-soft)}
.tray .hd{padding:12px 16px 0;height:76px;box-sizing:border-box}
.tray .hd h3{margin:0;display:flex;align-items:center;gap:8px;font:600 calc(var(--ui-fs) + 1px) var(--ui-font);color:var(--ui-tx)}
.tray .hd h3 em{font-style:normal;font:700 calc(var(--ui-fs) - 2px) var(--ui-font);padding:1px 7px;border-radius:9px;background:var(--ui-field);border:1px solid var(--ui-line);color:var(--ui-tx-2)}
.tray .hd .cnt{margin-left:auto;font:400 calc(var(--ui-fs) - 1px) var(--ui-font);color:var(--ui-tx-2)}
.tray .hd .cnt b{color:var(--ui-tx)}
.tray .hd p{margin:4px 0 0;font-size:calc(var(--ui-fs) - 1px);line-height:1.3;color:var(--ui-tx-2)}
.tray .bd{flex:1;position:relative;margin:0 10px;border-radius:var(--ui-r-md);background:color-mix(in srgb,var(--ui-field) 70%,transparent);border:1px dashed transparent;transition:border-color .15s}
.tray.drop .bd{border-color:var(--ui-ac)}
.tray .empty{position:absolute;inset:0;display:grid;place-items:center;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 1px);text-align:center;padding:20px;opacity:0;transition:opacity .2s}
.tray .empty.show{opacity:1}
.tray .drophint{position:absolute;left:0;right:0;bottom:8px;text-align:center;font:600 calc(var(--ui-fs) - 1px) var(--ui-font);color:var(--ui-ac);opacity:0;transition:opacity .15s}
.tray.drop .drophint,.dragging-slot .tray .drophint{opacity:1}
.tray .ft{display:flex;align-items:center;gap:6px;padding:12px 12px 12px 14px}
.tray .ft .grow{flex:1}`;

/**
 * Cria a camada. api (fornecido pelo HudButtonDock):
 *   items()            [{ id, short, full, key, mod, art }] de todos os atalhos, na ordem da configuração
 *   slots(kind)        vagas salvas (cópia); defaults(kind) vagas do "Restaurar padrão"
 *   fresh()            ids novos que esperam em Disponíveis
 *   save(kind, arr)    grava as vagas (e zera os novos)
 *   launcherBox()      { cx, cy, sx, sy, left, top } do botão Atalhos (origem do ¼)
 *   onEdit(on, saved)  a edição começou/terminou: o dock esconde/mostra os botões de verdade
 *   toast(texto)       aviso no topo (NotifyCenter)
 *   closeUse()         clique no fundo do radial (fora dos atalhos): fecha
 *   removed()          a camada saiu da tela (teleporte, seleção de personagem): o radial inteiro fecha sem animação
 */
export function createLayer(api) {
	const comp = new GUIComponent('HudRadial', CSS);
	comp.render = () => `<div id="HudRadial">
<div class="scrim"></div><div class="fan"></div>
<svg class="shift" aria-hidden="true"><line></line><circle r="4"></circle></svg>
<div class="tray"><div class="hd"><h3>Disponíveis <em class="tcount">0</em><span class="cnt"></span></h3><p>Arraste para uma vaga do radial, ou toque no atalho e depois na vaga. Para tirar, arraste de volta para cá ou toque no −.</p></div>
<div class="bd"><div class="empty">Todos os atalhos já estão no radial.</div><div class="drophint">Solte aqui para tirar do radial</div></div>
<div class="ft"><button class="ui-btn ghost b-reset" title="Volta as vagas ao padrão (na ordem de Esc → Atalhos da HUD)">Restaurar padrão</button><span class="grow"></span><button class="ui-btn b-cancel">Cancelar</button><button class="ui-btn pri b-save">Salvar</button></div></div>
<div class="hubtxt"><b></b><small></small></div>
<button class="pen" title="Editar o radial">${PEN_SVG}<i></i></button></div>`;
	comp.needFocus = false;
	comp.escapeManaged = false;
	comp.mouseMode = GUIComponent.MouseMode.STOP;

	const S = { use: null, edit: null, hoverId: null };
	let $root = null, items = [], byId = new Map();
	const tiles = new Map();
	const slotEls = { full: [], quarter: [] };
	const q = sel => $root.querySelector(sel);

	function mount() {
		if (!comp.__active) comp.append();
		comp._host.style.setProperty('z-index', S.edit ? '2147483150' : '2147483050', 'important');
		comp._host.setAttribute('data-ui-touch', '');
		comp._host.style.position = 'fixed';
		return $root;
	}

	comp.init = function () {
		$root = this.getRoot().querySelector('#HudRadial');
		for (const kind of ['full', 'quarter']) {
			for (let i = 0; i < NSLOTS[kind]; i++) {
				const el = document.createElement('div');
				el.className = 'slot';
				el.innerHTML = '<span>+</span>';
				el.addEventListener('click', () => { if (S.edit?.kind === kind) tapSlot(i); });
				$root.insertBefore(el, q('.hubtxt'));
				slotEls[kind].push(el);
			}
		}
		q('.pen').addEventListener('click', () => { if (S.use) enterEdit(S.use.kind, null); });
		q('.fan').addEventListener('pointerdown', event => {
			if (S.edit) { if (S.edit.sel) { S.edit.sel = null; render(); } return; }
			if (S.use && event.button !== 1) api.closeUse();
		});
		q('.scrim').addEventListener('pointerdown', () => { if (S.edit?.sel) { S.edit.sel = null; render(); } });
		q('.tray').addEventListener('click', event => {
			const e = S.edit;
			if (!e || event.target.closest('button')) return;
			if (e.sel && e.sel.from.slot != null) { applyMove(e.sel.id, e.sel.from, { tray: true }); e.sel = null; render(); }
		});
		q('.b-save').addEventListener('click', () => save());
		q('.b-cancel').addEventListener('click', () => cancel());
		q('.b-reset').addEventListener('click', () => { if (!S.edit) return; S.edit.draft = api.defaults(S.edit.kind); S.edit.sel = null; render(); });
		// Enter = Salvar (o foco fica na camada durante a edição)
		this._host.addEventListener('keydown', event => {
			if (!S.edit || event.key !== 'Enter') return;
			event.preventDefault();
			event.stopPropagation();
			save();
		});
	};
	comp.onRemove = function () {
		// teleporte ou troca de tela no meio da edição: descarta (nada foi gravado)
		const was = !!S.edit;
		S.edit = null;
		S.use = null;
		tiles.forEach(el => el.remove());
		tiles.clear();
		if (was) api.onEdit(false, false);
		api.removed?.();
	};
	UIManager.addComponent(comp);

	// ---------- geometria da edição ----------
	const cur = () => (S.edit ? S.edit.draft : null);
	const has = id => byId.has(id);
	const trayH = () => 76 + Math.ceil(Math.max(items.length, 1) / TRAY_COLS) * 84 + 8 + 56;
	function origin() {
		const e = S.edit;
		if (e.kind === 'full') return e.center;
		return { x: e.L.cx, y: e.L.cy };
	}
	/** Bandeja ao lado do radial, do lado com mais espaço (o radial anda se precisar); no ¼, no canto oposto. */
	function trayRect() {
		const e = S.edit, h = trayH(), w = W();
		if (e.kind === 'full') {
			const R = RINGS.full[RINGS.full.length - 1].r, need = R + HALF + LABEL + MARGIN;
			const c = placeFull(e.req, R);
			const left = c.x - need, right = w - (c.x + need), side = right >= left ? 'right' : 'left';
			if (Math.max(left, right) < TRAY_W + 24) {
				c.x = side === 'right' ? Math.max(need, w - TRAY_W - 24 - need) : Math.min(w - need, need + TRAY_W + 24);
			}
			e.center = c;
			const x = side === 'right' ? Math.min(w - TRAY_W - 12, c.x + need + 12) : Math.max(12, c.x - need - 12 - TRAY_W);
			return { x, y: clamp(c.y - h / 2, 12, H() - h - 12), h, side };
		}
		const L = e.L;
		return { x: L.left ? w - TRAY_W - 16 : 16, y: L.top ? H() - h - 16 : 16, h, side: L.left ? 'right' : 'left' };
	}

	// ---------- cópias dos atalhos (só na edição) ----------
	function tileEl(d) {
		let el = tiles.get(d.id);
		if (el) return el;
		el = document.createElement('button');
		el.className = 'ui-hudbtn it';
		el.dataset.id = d.id;
		if (d.mod) el.style.setProperty('--ui-mod', d.mod);
		el.title = d.full + (d.key ? ` [${d.key}]` : '');
		const art = document.createElement('span');
		art.className = 'art';
		if (d.art) art.append(d.art);
		const nm = document.createElement('span');
		nm.className = 'nm';
		nm.textContent = d.short;
		const nw = document.createElement('span');
		nw.className = 'new';
		nw.textContent = 'Novo';
		const rm = document.createElement('span');
		rm.className = 'rm';
		rm.title = 'Tirar do radial';
		rm.textContent = '−';
		if (d.key) { const k = document.createElement('b'); k.className = 'ui-hudkey'; k.textContent = d.key; el.append(k); }
		el.append(nw, art, nm, rm);
		$root.insertBefore(el, q('.hubtxt'));
		wireTile(el, rm);
		tiles.set(d.id, el);
		return el;
	}

	// ---------- desenho ----------
	function render() {
		mount();
		const e = S.edit, u = S.use;
		$root.classList.toggle('editing', !!e);
		$root.classList.toggle('picking', !!e?.sel);
		const fan = q('.fan'), pen = q('.pen'), hub = q('.hubtxt'), shift = q('.shift');
		let tr = null, o = null, kind = null, fr = 0;
		if (e) {
			kind = e.kind;
			tr = trayRect();
			o = origin();
			fr = kind === 'full' ? RINGS.full[2].r + HALF + LABEL + 12 : RINGS.quarter[RINGS.quarter.length - 1].r + 72;
		} else if (u) {
			kind = u.kind;
			o = kind === 'full' ? u.center : { x: u.L.cx, y: u.L.cy };
			fr = kind === 'full' ? u.R + HALF + LABEL + 12 : u.R + 72;
		}
		// fundo: no uso só o inteiro (o ¼ usa o leque do botão Atalhos); na edição os dois
		const showFan = !!e || (u && kind === 'full');
		// abriu agora ou em outro ponto: fundo e lápis aparecem já no lugar (deslizar do ponto antigo até o cursor dá tontura);
		// só crescem no mesmo centro (uso → edição)
		const jump = !o || !S.lastO || Math.hypot(o.x - S.lastO.x, o.y - S.lastO.y) > 1;
		const snap = (el, on, set) => {
			if (!on) { set(); return; }
			el.style.transition = 'none';
			el.classList.remove('show');
			set();
			void el.offsetWidth;
			el.style.transition = '';
		};
		if (o) snap(fan, jump || !fan.classList.contains('show'), () => Object.assign(fan.style, { left: `${o.x - fr}px`, top: `${o.y - fr}px`, width: `${fr * 2}px`, height: `${fr * 2}px` }));
		S.lastO = o;
		fan.classList.toggle('quarter', kind === 'quarter');
		fan.classList.toggle('show', !!showFan);
		// quanto o radial andou para caber (só quando andou)
		const moved = !e && u && kind === 'full' && u.req && Math.hypot(u.req.x - o.x, u.req.y - o.y) > 6;
		shift.classList.toggle('show', !!moved);
		if (moved) {
			const l = shift.querySelector('line'), c = shift.querySelector('circle');
			l.setAttribute('x1', u.req.x); l.setAttribute('y1', u.req.y); l.setAttribute('x2', o.x); l.setAttribute('y2', o.y);
			c.setAttribute('cx', u.req.x); c.setAttribute('cy', u.req.y);
		}
		// vagas
		for (const k of ['full', 'quarter']) {
			slotEls[k].forEach((el, i) => {
				if (!(e && k === e.kind)) { el.classList.remove('show', 'target'); return; }
				const p = slotXY(k, i, o, e.L), g = GEO[k][i];
				el.style.setProperty('--tx', `${p.x - HALF}px`);
				el.style.setProperty('--ty', `${p.y - HALF}px`);
				el.style.setProperty('--d', `${g.ring * 90 + g.j * 14}ms`);
				el.classList.toggle('show', !isOff(k, p));
				el.classList.toggle('empty', !(e.draft[i] && has(e.draft[i])));
			});
		}
		// cópias: na vaga, na bandeja ou recolhidas no centro
		const fresh = api.fresh();
		if (e) {
			const placed = new Map();
			e.draft.forEach((id, i) => { if (id && has(id)) placed.set(id, i); });
			const out = items.filter(d => !placed.has(d.id));
			for (const d of items) {
				const el = tileEl(d);
				el.style.setProperty('--fx', `${o.x - HALF}px`);
				el.style.setProperty('--fy', `${o.y - HALF}px`);
				let p = null, delay = 0;
				if (placed.has(d.id)) {
					const i = placed.get(d.id), s = slotXY(kind, i, o, e.L), g = GEO[kind][i];
					if (!isOff(kind, s)) { p = s; delay = g.ring * 55 + g.j * (kind === 'full' ? 10 : 14); }
					el.classList.add('inslot');
					el.dataset.slot = i;
				} else {
					el.classList.remove('inslot');
					delete el.dataset.slot;
					const k = out.indexOf(d);
					p = { x: tr.x + 16 + (k % TRAY_COLS) * 72 + 36, y: tr.y + 76 + Math.floor(k / TRAY_COLS) * 84 + 32 };
				}
				if (p) {
					el.style.setProperty('--tx', `${p.x - HALF}px`);
					el.style.setProperty('--ty', `${p.y - HALF}px`);
					el.style.setProperty('--d', `${delay}ms`);
				}
				el.classList.toggle('show', !!p);
				el.classList.toggle('fresh', fresh.includes(d.id));
				el.classList.toggle('sel', e.sel?.id === d.id);
			}
			const tray = q('.tray');
			tray.style.setProperty('--x', `${tr.x}px`);
			tray.style.setProperty('--y', `${tr.y}px`);
			tray.style.setProperty('--slide', tr.side === 'right' ? '40px' : '-40px');
			tray.style.height = `${tr.h}px`;
			q('.tcount').textContent = out.length;
			q('.empty').classList.toggle('show', out.length === 0);
			const n = NSLOTS[kind];
			q('.cnt').innerHTML = `<b>${placed.size}</b> de ${n} vagas`;
			q('.b-save').disabled = !dirty();
			if (!e.armed) { q('.b-cancel').textContent = 'Cancelar'; q('.b-cancel').classList.remove('armed'); }
		} else {
			tiles.forEach(el => el.classList.remove('show', 'sel', 'swap'));
		}
		// lápis: nunca no centro (o radial abre onde o cursor/dedo já está); redondo fora do anel de fora, na diagonal (4 h 30)
		if (o) {
			let pp = kind === 'full'
				? { x: o.x + (fr + 6) * Math.SQRT1_2, y: o.y + (fr + 6) * Math.SQRT1_2 }
				: { x: (u?.L || e.L).cx + (u?.L || e.L).sx * 64, y: (u?.L || e.L).cy };
			pp = { x: clamp(pp.x, 24, W() - 24), y: clamp(pp.y, 24, H() - 24) };
			snap(pen, jump || !pen.classList.contains('show'), () => {
				pen.style.setProperty('--x', `${pp.x}px`);
				pen.style.setProperty('--y', `${pp.y}px`);
			});
		}
		pen.classList.toggle('show', !!u && !e);
		pen.classList.toggle('fresh', fresh.length > 0);
		pen.title = (fresh.length ? `Editar o radial · ${fresh.length} ${fresh.length === 1 ? 'atalho novo' : 'atalhos novos'} em Disponíveis` : 'Editar o radial')
			+ ' (ou segure um atalho)';
		// centro do inteiro: zona neutra com o nome do atalho sob o cursor; na edição, "Editando"
		if (o) { hub.style.setProperty('--x', `${o.x}px`); hub.style.setProperty('--y', `${o.y}px`); }
		hubShow();
	}
	function hubShow() {
		const hub = q('.hubtxt'), e = S.edit;
		if (e) {
			hub.classList.toggle('show', e.kind === 'full');
			hub.querySelector('b').textContent = 'Editando';
			const used = e.draft.filter(id => id && has(id)).length;
			hub.querySelector('small').textContent = `${used} de ${NSLOTS[e.kind]} vagas`;
			return;
		}
		const d = S.use?.kind === 'full' && S.hoverId ? S.use.label?.(S.hoverId) : null;
		hub.classList.toggle('show', !!d);
		if (d) { hub.querySelector('b').textContent = d.full; hub.querySelector('small').textContent = d.key ? `[${d.key}]` : ''; }
	}

	// ---------- edição ----------
	const dirty = () => !!S.edit && S.edit.draft.some((v, i) => (v || null) !== (S.edit.saved[i] || null));
	function enterEdit(kind, selId, center) {
		if (S.edit) return;
		items = api.items();
		byId = new Map(items.map(d => [d.id, d]));
		tiles.forEach(el => el.remove());
		tiles.clear();
		const saved = api.slots(kind);
		const req = kind === 'full' ? (S.use?.kind === 'full' ? S.use.center : center || { x: W() / 2, y: H() / 2 }) : null;
		S.edit = { kind, saved, draft: [...saved], sel: null, armed: 0, req, center: req, L: api.launcherBox() };
		if (selId) {
			const i = saved.indexOf(selId);
			S.edit.sel = { id: selId, from: i >= 0 ? { slot: i } : { tray: true } };
		}
		api.onEdit(true);
		mount();
		$root.classList.add('entering');
		// primeiro tudo no centro sem animação, depois espalha
		render();
		tiles.forEach(el => { el.style.transition = 'none'; el.classList.remove('show'); });
		void $root.offsetWidth;
		tiles.forEach(el => { el.style.transition = ''; });
		render();
		clearTimeout(enterEdit.t);
		enterEdit.t = setTimeout(() => $root?.classList.remove('entering'), 1000);
		try { comp._host.tabIndex = -1; comp._host.focus({ preventScroll: true }); } catch { /* sem foco */ }
	}
	function leaveEdit(saved) {
		const e = S.edit;
		if (!e) return;
		S.edit = null;
		$root.classList.remove('editing', 'picking', 'entering', 'dragging-slot');
		render();
		api.onEdit(false, saved);
		if (!S.use) mount();
		try { comp._host.blur(); } catch { /* nada */ }
	}
	function save() {
		const e = S.edit;
		if (!e || !dirty()) return;
		api.save(e.kind, e.draft);
		const n = e.draft.filter(id => id && has(id)).length, kind = e.kind;
		leaveEdit(true);
		api.toast(`Radial ${kind === 'full' ? 'inteiro' : '¼'} salvo · ${n} ${n === 1 ? 'atalho' : 'atalhos'} em ${NSLOTS[kind]} vagas`);
	}
	function cancel() {
		const e = S.edit;
		if (!e) return;
		const b = q('.b-cancel');
		if (dirty() && !e.armed) {
			e.armed = 1;
			b.classList.add('armed');
			b.textContent = 'Descartar mudanças?';
			clearTimeout(cancel.t);
			cancel.t = setTimeout(() => { if (S.edit) { S.edit.armed = 0; b.classList.remove('armed'); b.textContent = 'Cancelar'; } }, 2600);
			return;
		}
		const was = dirty();
		b.classList.remove('armed');
		leaveEdit(false);
		if (was) api.toast('Edição cancelada · nada mudou');
	}
	function applyMove(id, from, to) {
		const d = S.edit.draft;
		if (!to) return;
		if (to.tray) { if (from.slot != null) d[from.slot] = null; return; }
		const i = to.slot;
		if (from.slot === i) return;
		const occ = d[i] && has(d[i]) ? d[i] : null;
		d[i] = id;
		if (from.slot != null) d[from.slot] = occ;   // vazia: move; ocupada: troca. Vindo da bandeja, quem estava lá volta para ela.
	}
	const locOf = el => (el.dataset.slot != null ? { slot: +el.dataset.slot } : { tray: true });
	function tap(t) {
		const e = S.edit;
		if (!e.sel) { e.sel = t; render(); return; }
		if (e.sel.id === t.id) { e.sel = null; render(); return; }
		if (e.sel.from.tray && t.from.tray) { e.sel = t; render(); return; }
		applyMove(e.sel.id, e.sel.from, t.from.slot != null ? { slot: t.from.slot } : { tray: true });
		e.sel = null;
		render();
	}
	function tapSlot(i) {
		const e = S.edit;
		if (!e?.sel) return;
		applyMove(e.sel.id, e.sel.from, { slot: i });
		e.sel = null;
		render();
	}
	function inTray(x, y) {
		const r = q('.tray').getBoundingClientRect();
		return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
	}
	function findTarget(x, y) {
		if (inTray(x, y)) return { tray: true };
		const e = S.edit, o = origin();
		let best = null, bd = 42;
		GEO[e.kind].forEach((g, i) => {
			const p = slotXY(e.kind, i, o, e.L);
			if (isOff(e.kind, p)) return;
			const d = Math.hypot(p.x - x, p.y - y);
			if (d < bd) { bd = d; best = { slot: i }; }
		});
		return best;
	}
	function highlight(t, id) {
		const kind = S.edit?.kind;
		if (kind) slotEls[kind].forEach((el, i) => el.classList.toggle('target', !!t && t.slot === i));
		q('.tray').classList.toggle('drop', !!t?.tray);
		tiles.forEach(el => el.classList.toggle('swap', !!t && t.slot != null && el.dataset.slot == t.slot && el.dataset.id !== id));
	}
	function wireTile(el, rm) {
		rm.addEventListener('pointerdown', event => event.stopPropagation());
		rm.addEventListener('click', event => {
			event.stopPropagation();
			if (!S.edit || el.dataset.slot == null) return;
			S.edit.draft[+el.dataset.slot] = null;
			S.edit.sel = null;
			render();
		});
		// arrastar (começa depois de 6 px); menos que isso é toque: seleciona
		el.addEventListener('pointerdown', event => {
			if (!S.edit || event.button > 0) return;
			event.preventDefault();
			const id = el.dataset.id, from = locOf(el), x0 = event.clientX, y0 = event.clientY;
			let dragging = false, target = null;
			try { el.setPointerCapture(event.pointerId); } catch { /* ponteiro sintético */ }
			const move = ev => {
				if (!dragging && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
				const x = ev.clientX, y = ev.clientY;
				el.style.setProperty('--dx', `${x - HALF}px`);
				el.style.setProperty('--dy', `${y - HALF}px`);
				if (!dragging) {
					dragging = true;
					S.edit.sel = null;
					$root.classList.remove('picking');
					tiles.forEach(t => t.classList.remove('sel'));
					el.classList.add('drag');
					$root.classList.toggle('dragging-slot', from.slot != null);
				}
				target = findTarget(x, y);
				highlight(target, id);
			};
			const end = ok => {
				el.removeEventListener('pointermove', move);
				el.removeEventListener('pointerup', up);
				el.removeEventListener('pointercancel', cancelDrag);
				if (!S.edit) return;
				highlight(null);
				$root.classList.remove('dragging-slot');
				if (!dragging) { if (ok) tap({ id, from }); return; }
				// solta de onde o dedo está e desliza até o destino
				el.style.setProperty('--tx', el.style.getPropertyValue('--dx'));
				el.style.setProperty('--ty', el.style.getPropertyValue('--dy'));
				el.classList.remove('drag');
				void el.offsetWidth;
				if (ok) applyMove(id, from, target);
				render();
			};
			const up = () => end(true), cancelDrag = () => end(false);
			el.addEventListener('pointermove', move);
			el.addEventListener('pointerup', up);
			el.addEventListener('pointercancel', cancelDrag);
		});
	}

	return {
		/** Uso: { kind, center, req, R, L, label(id) } ou null para esconder. */
		showUse(spec) { S.use = spec; if (!spec) S.hoverId = null; if (spec || comp.__active) render(); },
		hover(id) { S.hoverId = id; if (S.use && $root) hubShow(); },
		isEditing: () => !!S.edit,
		isUsing: () => !!S.use,
		enterEdit,
		cancel,
		save,
	};
}
