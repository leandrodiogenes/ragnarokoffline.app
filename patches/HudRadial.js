/**
 * Radial inteiro no cursor e edição das vagas dos radiais da HUD (épico 42, #592-#597). Plano: ro-source/HUD-RADIAL-PROJECT.md;
 * prévia aprovada: docs/tema/hud/radial.html.
 *
 * Este arquivo tem a geometria das vagas fixas e a camada sobre o jogo: o fundo e o centro do radial inteiro, o lápis e o
 * modo de edição inteiro (vagas, cópias dos atalhos, a lista Disponíveis, Salvar/Cancelar). Quem posiciona os botões de
 * verdade no uso é o HudButtonDock; na edição eles somem e esta camada desenha cópias.
 *
 * A lista "Sempre aberta" (#1784) usa o mesmo modo de edição, com o tipo 'lista': as vagas são os lugares dela (HudLista.js), quantas forem
 * precisas, e cada uma pode ser fixa. Lá o clique num botão fixa ou solta, e o clique em Disponíveis já põe na primeira vaga.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import { LOSANGO, LOSANGO_CSS, curta } from 'UI/Components/HudButtonDock/HudLista.js';
import Uso from 'UI/Components/HudButtonDock/HudUso.js';

// ---------- vagas fixas ----------
export const RINGS = {
	full: [8, 14, 20, 26, 32, 38].map((n, k) => ({ n, r: 100 + 76 * k })),
	quarter: [3, 4, 6, 8, 10, 12, 14].map((n, k) => ({ n, r: 118 + 100 * k })),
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
/** Quantos anéis o radial tem sempre (#1811). Os outros nascem na edição, um por vez, quando o jogador arrasta um botão para fora do último. */
export const INICIO = { full: 3, quarter: 5 };
/** Vagas nos primeiros `n` anéis (as de sempre: 42 no inteiro e 31 no ¼), e quantos anéis esta arrumação usa. */
export const vagasEm = (kind, n = INICIO[kind]) => RINGS[kind].slice(0, n).reduce((s, g) => s + g.n, 0);
export const aneis = (kind, arr, has) => Math.max(INICIO[kind], usedRing(kind, arr, has) + 1);
/** Guarda só até o último anel usado; para editar, a lista volta a ter as vagas de todos os anéis. */
export const apara = (kind, arr, has) => arr.slice(0, vagasEm(kind, aneis(kind, arr, has)));
export const estica = (kind, arr) => GEO[kind].map((g, i) => arr[i] || null);
export const HALF = 28, LABEL = 20, MARGIN = 8;
const TRAY_W = 392, TRAY_H = 520;
// Lista Disponíveis (#1772): tudo o que o Menu Esc abre, com busca e categorias. Move-se pelo título e lembra onde ficou.
const CATS = [['', 'Todos'], ['char', 'Personagem'], ['item', 'Itens'], ['hunt', 'Caça'], ['event', 'Eventos'], ['social', 'Social'], ['cfg', 'Ajustes']];
const limpo = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const W = () => window.innerWidth, H = () => window.innerHeight;
export const clamp = (v, a, b) => (a > b ? (a + b) / 2 : Math.max(a, Math.min(b, v)));

/** Anel mais de fora com algum atalho (o anel de fora vazio não aparece e o radial encolhe). */
export function usedRing(kind, arr, has) {
	let m = 0;
	arr.forEach((id, i) => { if (id && has(id)) m = Math.max(m, GEO[kind][i].ring); });
	return m;
}
/** Radial grande numa tela pequena: encolhe inteiro (raio e botões) até caber, em vez de esconder quem ficaria de fora. 1 = tamanho normal. */
export function escala(kind, R, L) {
	if (kind === 'full') return Math.min(1, (H() - 2 * MARGIN) / (2 * R + 2 * HALF + LABEL), (W() - 2 * MARGIN) / (2 * (R + HALF + LABEL)));
	return Math.min(1, Math.min(L.left ? W() - L.cx : L.cx, L.top ? H() - L.cy : L.cy) / (R + HALF + LABEL + 4));
}
/** Centro do radial inteiro: o cursor, ou o ponto mais próximo em que o radial cabe inteiro (preso por eixo). */
export function placeFull(req, R, k = 1) {
	const need = (R + HALF + LABEL) * k + MARGIN, needTop = (R + HALF) * k + MARGIN;
	return { x: clamp(req.x, need, W() - need), y: clamp(req.y, needTop, H() - need) };
}
/** Centro da vaga i na tela. Inteiro: em volta de o; ¼: em volta do botão Atalhos (L), espelhado pelo canto. */
export function slotXY(kind, i, o, L, k = 1) {
	const g = GEO[kind][i], r = g.r * k;
	if (kind === 'full') return { x: o.x + r * Math.cos(g.a), y: o.y + r * Math.sin(g.a) };
	return { x: L.cx + L.sx * r * Math.cos(g.a), y: L.cy + L.sy * r * Math.sin(g.a) };
}
/** No ¼, vaga que cai fora da tela não aparece. */
export const isOff = (kind, p, k = 1) => kind === 'quarter' && (p.x < (HALF + 4) * k - 1 || p.x > W() - (HALF + 4) * k + 1 || p.y < (HALF + 4) * k - 1 || p.y > H() - (HALF + LABEL) * k + 1);

// ---------- camada ----------
const ALFINETE = '<span class="alf"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 3h6l-1 7 4 4H6l4-4zM12 14v7"/></svg></span>';
const PEN_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>';
const CSS = `:host{left:0!important;top:0!important;width:100vw;height:100vh;pointer-events:none}
#HudRadial{position:absolute;inset:0;pointer-events:none;user-select:none;-webkit-user-select:none;font:var(--ui-fs)/1.3 var(--ui-font);color:var(--ui-tx)}
.scrim{position:absolute;inset:0;z-index:1;background:var(--ui-scrim);opacity:0;transition:opacity .25s}
.editing .scrim{opacity:.55;pointer-events:auto}
.fan{position:absolute;left:0;top:0;z-index:2;border-radius:50%;opacity:0;transform:scale(.6);transition:opacity .22s,transform .3s cubic-bezier(.2,.9,.3,1.1),left .3s,top .3s,width .3s,height .3s;background:radial-gradient(circle,color-mix(in srgb,var(--ui-bg) 72%,transparent) 0%,color-mix(in srgb,var(--ui-bg) 48%,transparent) 100%);border:1px solid color-mix(in srgb,var(--ui-line-2) 70%,transparent);backdrop-filter:blur(2px)}
.fan:not(.quarter){border-color:color-mix(in srgb,var(--ui-gold) 38%,transparent)}
.fan.quarter{border:0;background:radial-gradient(circle,color-mix(in srgb,var(--ui-bg) 70%,transparent) 0%,color-mix(in srgb,var(--ui-bg) 45%,transparent) 70.5%,transparent 71%);-webkit-mask:radial-gradient(circle,#000 70.5%,transparent 71%);mask:radial-gradient(circle,#000 70.5%,transparent 71%)}
.fan.show{opacity:1;transform:scale(1);pointer-events:auto}
.shift{position:absolute;inset:0;z-index:3;width:100%;height:100%;opacity:0;transition:opacity .3s}
.shift.show{opacity:1}
.shift line{stroke:var(--ui-ac);stroke-width:2;stroke-dasharray:5 5}
.shift circle{fill:var(--ui-ac)}
.it{position:absolute;left:0;top:0;z-index:8;width:56px;height:56px;border-radius:50%!important;display:grid;place-items:center;padding:0;margin:0;font:inherit;transform:translate(var(--fx),var(--fy)) scale(calc(.3*var(--ek,1)));opacity:0;transition:transform .32s cubic-bezier(.2,.9,.3,1.2),opacity .2s ease,border-color .15s,box-shadow .15s,filter .15s;touch-action:none}
.it .art{width:26px;height:26px;display:grid;place-items:center;pointer-events:none}
.it .art svg,.it .art img{width:26px;height:26px;object-fit:contain}
.it .ui-hudglyph{font-size:22px;line-height:26px;color:var(--ui-gold)}
.it .ui-hudkey{left:-6px;top:-6px;font-size:9.5px;box-shadow:none}
.it .nm{position:absolute;top:59px;left:50%;width:84px;transform:translateX(-50%);padding:1px 4px;border-radius:min(6px, var(--ui-r-max, 99px));text-align:center;background:color-mix(in srgb,var(--ui-title-bg) 88%,transparent);color:var(--ui-tx);font:600 10.5px/1.15 var(--ui-font);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none}
.it .new{display:none;position:absolute;left:-8px;top:-8px;padding:2px 5px;border-radius:min(6px, var(--ui-r-max, 99px));font:700 9.5px/1 var(--ui-font);background:var(--ui-ac);color:var(--ui-on-ac);box-shadow:0 0 0 2px var(--ui-title-bg);pointer-events:none}
.it.fresh .new{display:block}
.it.fresh .ui-hudkey{display:none}
.it .rm{display:none;position:absolute;right:-7px;top:-7px;width:24px;height:24px;border-radius:50%;place-items:center;font:700 16px/1 var(--ui-font);background:var(--ui-bad);color:var(--ui-on-mod);box-shadow:0 0 0 2px var(--ui-title-bg);cursor:pointer;transition:transform .15s,filter .15s}
.it .rm:hover{filter:var(--ui-hov-f);transform:scale(1.1)}
.it.inslot .rm{display:grid}
.it.show{transform:translate(var(--tx),var(--ty)) scale(calc(1*var(--ek,1)));opacity:1;pointer-events:auto;cursor:grab}
.entering .it.show{transition-delay:var(--d)}
.it.sel{border-color:var(--ui-ac)!important;box-shadow:var(--ui-shadow),0 0 0 4px var(--ui-ac)!important;transform:translate(var(--tx),var(--ty)) scale(calc(1.1*var(--ek,1)))}
.it.sel:hover{filter:var(--ui-hov-f)}
.it.swap{transform:translate(var(--tx),var(--ty)) scale(calc(.86*var(--ek,1)));opacity:.6}
.it.drag{transition:none;transform:translate(var(--dx),var(--dy)) scale(calc(1.14*var(--ek,1)));z-index:40;cursor:grabbing;box-shadow:var(--ui-shadow),0 0 0 3px var(--ui-ac)!important;opacity:.96}
.it.drag .rm,.it.drag .nm{display:none}
.slot{position:absolute;left:0;top:0;z-index:5;width:56px;height:56px;border-radius:50%;display:grid;place-items:center;box-sizing:border-box;border:2px dashed var(--ui-line-2);background:color-mix(in srgb,var(--ui-bg) 55%,transparent);color:var(--ui-tx-3);font:400 20px/1 var(--ui-font);transform:translate(var(--tx),var(--ty)) scale(calc(.3*var(--ek,1)));opacity:0;cursor:pointer;transition:transform .3s cubic-bezier(.2,.9,.3,1.2),opacity .25s,border-color .15s,background .15s}
.slot span{opacity:0;transition:opacity .15s}
.slot.show{transform:translate(var(--tx),var(--ty)) scale(calc(1*var(--ek,1)));opacity:1;pointer-events:auto}
.slot.show.empty span{opacity:.8}
.slot.show:hover{border-color:var(--ui-ac);background:var(--ui-ac-soft)}
.entering .slot.show{transition-delay:var(--d)}
.slot.target{border-style:solid;border-color:var(--ui-ac);background:var(--ui-ac-soft);transform:translate(var(--tx),var(--ty)) scale(calc(1.18*var(--ek,1)))}
.picking .slot.show.empty{animation:hr-pulse 1.1s ease-in-out infinite;border-color:var(--ui-ac)}
@keyframes hr-pulse{50%{background:var(--ui-ac-soft)}}
.pen{position:absolute;left:0;top:0;z-index:7;width:30px;height:30px;border-radius:0;display:flex;align-items:center;justify-content:center;padding:0;margin:0;cursor:pointer;border:1px solid var(--ui-line-2);background:var(--ui-title-bg);color:var(--ui-tx-2);box-shadow:var(--ui-shadow-sm);transform:translate(var(--x),var(--y)) translate(-50%,-50%) scale(.4) rotate(45deg);opacity:0;transition:transform .3s cubic-bezier(.2,.9,.3,1.2) .12s,opacity .2s,border-color .15s,color .15s,filter .15s;touch-action:none}
.pen svg{width:16px;height:16px;flex:none;pointer-events:none;transform:rotate(-45deg)}
.pen.show{transform:translate(var(--x),var(--y)) translate(-50%,-50%) scale(1) rotate(45deg);opacity:1;pointer-events:auto}
.pen.show:hover{border-color:var(--ui-ac);color:var(--ui-ac);filter:var(--ui-hov-f)}
.pen i{display:none;position:absolute;right:-2px;top:-2px;width:11px;height:11px;border-radius:50%;background:var(--ui-ac);box-shadow:0 0 0 2px var(--ui-title-bg)}
.pen.fresh i{display:block}
.hubtxt{position:absolute;left:0;top:0;z-index:6;width:150px;margin:-22px 0 0 -75px;text-align:center;opacity:0;transition:opacity .2s;transform:translate(var(--x),var(--y))}
.hubtxt.show{opacity:1}
.hubtxt b{display:block;font:600 calc(var(--ui-fs) + 0px) var(--ui-font);color:var(--ui-tx);text-shadow:0 1px 2px var(--ui-bg)}
.hubtxt small{display:block;font:600 calc(var(--ui-fs) - 2px) var(--ui-font);color:var(--ui-tx-2)}
.tray{position:absolute;left:0;top:0;z-index:20;width:${TRAY_W}px;display:flex;flex-direction:column;border-radius:var(--ui-r-lg);background:var(--ui-menu-bg);border:1px solid var(--ui-line-2);box-shadow:var(--ui-win-shadow);opacity:0;transform:translate(var(--x),var(--y)) translateX(var(--slide,30px)) scale(.97);transition:opacity .25s,transform .35s cubic-bezier(.2,.9,.3,1.1),border-color .15s}
.editing .tray{opacity:1;pointer-events:auto;transform:translate(var(--x),var(--y))}
.tray.puxa{transition:none}
.tray.drop{border-color:var(--ui-ac)}
.tray .hd{padding:10px 14px 8px;cursor:move;touch-action:none}
.tray .hd h3{margin:0;display:flex;align-items:center;gap:8px;font:var(--ui-title-font);color:var(--ui-title-tx)}
.tray .hd h3 em{font-style:normal;font:700 calc(var(--ui-fs) - 2px) var(--ui-font);min-width:16px;text-align:center;padding:1px 7px;border-radius:9px;background:var(--ui-field);border:1px solid var(--ui-line);color:var(--ui-tx-2);font-variant-numeric:tabular-nums}
.tray .hd .cnt{margin-left:auto;font:400 calc(var(--ui-fs) - 1px) var(--ui-font);color:var(--ui-tx-2);font-variant-numeric:tabular-nums}
.tray .hd .cnt b{color:var(--ui-tx)}
.tray .hd p{margin:4px 0 0;font-size:calc(var(--ui-fs) - 1px);line-height:1.3;color:var(--ui-tx-2)}
.tray .fi{padding:0 14px 8px;display:flex;flex-direction:column;gap:7px}
.tray .cats{display:flex;flex-wrap:wrap;gap:4px}
.tray .cats button{padding:3px 8px;border:1px solid var(--ui-line-2);border-radius:min(5px, var(--ui-r-max, 99px));background:var(--ui-btn-bg);color:var(--ui-tx-2);font:400 calc(var(--ui-fs) - 1.5px)/1.3 var(--ui-font);cursor:pointer}
.tray .cats button:hover{background:var(--ui-btn-bg-h);color:var(--ui-tx)}
.tray .cats button.on{background:var(--ui-ac);border-color:var(--ui-ac);color:var(--ui-on-ac)}
.tray .cats button.on:hover{filter:var(--ui-hov-f)}
.tray .bd{flex:1;min-height:0;position:relative;margin:0 10px;border-radius:var(--ui-r-md);background:color-mix(in srgb,var(--ui-field) 70%,transparent);border:1px dashed transparent;transition:border-color .15s}
.tray.drop .bd{border-color:var(--ui-ac)}
.tray .rol{position:absolute;inset:0;overflow:auto;padding:8px 6px;display:grid;grid-template-columns:repeat(5,1fr);grid-auto-rows:66px;gap:4px;align-content:start}
.tb{position:relative;min-width:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;padding:8px 1px 4px;margin:0;border:1px solid var(--ui-line);border-bottom:2px solid color-mix(in srgb,var(--ui-mod,var(--ui-gold)) 60%,var(--ui-line));border-radius:min(7px, var(--ui-r-max, 99px));background:var(--ui-tile);color:var(--ui-tx);font:600 10px/1.1 var(--ui-font);cursor:grab;touch-action:pan-y}
.tb:hover{background:var(--ui-tile-h);border-color:var(--ui-ac-line)}
.tb .art{width:24px;height:24px;display:grid;place-items:center;pointer-events:none}
.tb .art svg,.tb .art img{width:24px;height:24px;object-fit:contain}
.tb .ui-hudglyph{font-size:21px;line-height:24px;color:var(--ui-gold)}
.tb .nm{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;pointer-events:none}
.tb .ky{position:absolute;left:3px;top:2px;font:600 8.5px/1.2 var(--ui-font);color:var(--ui-tx-3);pointer-events:none}
.tb .uso{position:absolute;right:3px;top:2px;font:700 9.5px/1.2 var(--ui-font);font-variant-numeric:tabular-nums;color:var(--ui-gold);pointer-events:none}
.tb .new{position:absolute;right:2px;top:2px;padding:1px 4px;font:700 8.5px/1.2 var(--ui-font);background:var(--ui-ac);color:var(--ui-on-ac);pointer-events:none}
.tb.sel{border-color:var(--ui-ac);box-shadow:0 0 0 2px var(--ui-ac)}
.tb.puxado{opacity:.3}
.tray .empty{position:absolute;inset:0;display:grid;place-items:center;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 1px);text-align:center;padding:20px;opacity:0;pointer-events:none}
.tray .empty.show{opacity:1}
.tray .drophint{position:absolute;inset:0;display:grid;place-items:center;font:600 var(--ui-fs) var(--ui-font);color:var(--ui-ac);background:color-mix(in srgb,var(--ui-menu-bg) 82%,transparent);opacity:0;pointer-events:none;transition:opacity .15s}
.dragging-slot .tray .drophint{opacity:1}
.tray .ft{display:flex;align-items:center;gap:6px;padding:10px 12px 12px 14px}
.tray .ft .grow{flex:1}
.tray .grade[hidden]{display:none}.grade .ui-row{display:flex;align-items:center;gap:7px;font-size:calc(var(--ui-fs) - 1px)}.grade output{min-width:18px;text-align:center;font-weight:600;font-variant-numeric:tabular-nums}.grade .ui-btn{min-width:26px;padding:0 7px}.grade small{color:var(--ui-tx-2);line-height:1.2}
.it .art svg[data-c]{width:21px;height:21px}.tb .art svg[data-c]{width:20px;height:20px}
${LOSANGO_CSS}
.it .ui-hudkey{font-size:9.5px!important}
/* a cópia e a vaga do radial em losango (#1771) */
.it.lz{border-radius:0!important;border:0!important;background:none!important;box-shadow:none!important}
.it.lz .art{position:relative;z-index:1}.it.lz .nm{border-radius:0}
.it.lz .ui-hudkey{left:50%;top:0;z-index:2;transform:translate(-50%,-35%)}.it.lz .rm{right:-1px;top:-1px;z-index:3}.it.lz .new{left:0;top:0;z-index:3}
.it.lz:hover .fd{stroke:var(--ui-gold);stroke-width:2.4}.it.lz:is(.sel,.drag) .fd{stroke:var(--ui-ac);stroke-width:4}
.slot.lz{border:0;border-radius:0;background:none!important}.slot.lz span{position:relative;z-index:1}.slot.lz :is(.fi,.sb){display:none}
.slot.lz .fd{fill:color-mix(in srgb,var(--ui-bg) 50%,transparent);stroke:var(--ui-line-2);stroke-width:2;stroke-dasharray:.035 .025}
.slot.lz.show:hover .fd,.picking .slot.lz.show.empty .fd{stroke:var(--ui-ac);fill:var(--ui-ac-soft)}.slot.lz.target .fd{stroke:var(--ui-ac);stroke-width:4;stroke-dasharray:none;fill:var(--ui-ac-soft)}
/* a lista: a cópia e a vaga têm a medida do botão de verdade na tela; .mi é o botão no tamanho natural, com zoom. Nada cresce nem escorrega ao entrar */
.li{width:var(--lw)!important;height:var(--lh)!important;border-radius:0!important;border:0!important;background:none!important;box-shadow:none!important;pointer-events:none!important;transition:opacity .12s!important}
.li.it{transform:translate(var(--tx),var(--ty))}.li.solto{transition:transform .16s ease-out,opacity .12s!important}
.li.it.drag{transform:translate(var(--dx),var(--dy));z-index:70;opacity:.92}.li.it.swap{transform:translate(var(--tx),var(--ty));opacity:.45}
.li .mi{position:absolute;left:0;top:0;zoom:var(--lk);width:var(--mw);height:var(--mh);display:grid;place-items:center;box-sizing:border-box;color:var(--ui-tx)}
.li:not(.los) .mi{border:1px solid var(--ui-mod,var(--ui-line-2));background:var(--ui-title-bg);box-shadow:var(--ui-shadow-sm)}
.li.show .fd,.li.show:not(.los) .mi{pointer-events:auto;cursor:grab}
.li .art,.li .art svg,.li .art img,.li .art svg[data-c]{width:var(--lic);height:var(--lic)}.li .ui-hudglyph{font-size:calc(var(--lic)*.9);line-height:var(--lic)}.li .art{position:relative;z-index:1}
.li .nm{position:static;width:100%;padding:0 2px;transform:none;background:none;border-radius:0;box-sizing:border-box}.li:is(.los,[data-forma="icone"]) .nm{display:none}
.li:not(.los):not([data-forma="icone"]) .mi{align-content:center;gap:3px}
.li .ui-hudkey{display:none!important}.li .new{left:0;top:0}
.li .rm{z-index:3;right:-3px;top:-3px;width:18px;height:18px;font-size:15px;line-height:17px;pointer-events:auto}.li.los .rm{right:auto;top:auto;left:50%;bottom:-1px;margin-left:-9px}
.li.canto .rm,.li.canto .alf{display:none!important}.li.canto .mi,.li.canto .fd{cursor:pointer!important}
.li .alf{display:none;position:absolute;left:3px;top:3px;z-index:3;width:13px;height:13px;color:var(--ui-title-tx);pointer-events:none}.li .alf svg{width:13px;height:13px;display:block}.li.los .alf{left:50%;margin-left:-6.5px;top:2px}
.li.fixo .alf{display:block}.li.fixo .fd,.li.canto .fd{stroke:var(--ui-gold);stroke-width:3}.li.fixo .fd{fill:color-mix(in srgb,var(--ui-gold) 34%,var(--ui-bg))}.li.fixo:not(.los) .mi{outline:2px solid var(--ui-gold);outline-offset:-1px;background:color-mix(in srgb,var(--ui-gold) 30%,var(--ui-bg))}
.li.it.sel .fd,.li.it.swap .fd{stroke:var(--ui-ac)}
.slot.li{transform:translate(var(--tx),var(--ty))!important}.slot.li .mi{border:0!important;background:none!important;box-shadow:none!important}.slot.li:not(.los) .mi{border:2px dashed var(--ui-line-2)!important;background:color-mix(in srgb,var(--ui-bg) 45%,transparent)!important}
.slot.li .fd{fill:color-mix(in srgb,var(--ui-bg) 45%,transparent);stroke-dasharray:.035 .025}.slot.li :is(.fi,.sb){display:none}.slot.li .mais{opacity:.9;color:var(--ui-gold);font:400 20px/1 var(--ui-font);z-index:1}
.slot.li:not(.empty){opacity:0}.slot.li.target{opacity:1;z-index:19!important}.slot.li.target .fd{stroke:var(--ui-ok);stroke-width:4;stroke-dasharray:none}.slot.li.target:not(.los) .mi{border:3px solid var(--ui-ok)!important}
.picking .slot.li.show.empty{animation:none}`;

/**
 * Cria a camada. api (fornecido pelo HudButtonDock):
 *   items()            [{ id, short, full, key, mod, art }] de todos os atalhos, na ordem da configuração
 *   lista(ids?, fixos?) a Sempre aberta em edição (ver no HudButtonDock); listaPadrao() a de fábrica; salvaLista(vagas, antes) grava
 *   slots(kind)        vagas salvas (cópia); defaults(kind) vagas do "Restaurar padrão"
 *   fresh()            ids novos que esperam em Disponíveis
 *   save(kind, arr)    grava as vagas (e zera os novos)
 *   modules(kind)      ids dos módulos à mostra, na ordem do jogador (botão Completar)
 *   trayAt(kind, at?)  lê ou guarda onde a lista Disponíveis ficou: { x, y } em px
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
<div class="tray"><div class="hd" title="Arraste para mudar a lista de lugar"><h3>Disponíveis <em class="tcount">0</em><span class="cnt"></span></h3><p>Arraste para uma vaga, ou toque no botão e depois na vaga.</p></div>
<div class="fi"><input class="busca" data-ui-search placeholder="Buscar um botão…"><div class="cats">${CATS.map(([c, l]) => `<button data-cat="${c}">${l}</button>`).join('')}</div></div>
<div class="fi grade" hidden><div class="ui-row"><span class="eixo">Linhas</span><button class="ui-btn sm menos" title="Tirar a última, se estiver vazia">−</button><output></output><button class="ui-btn sm mais1" title="Mais uma, vazia">+</button><small>Solte cada botão onde quiser: os espaços vazios ficam.</small></div></div>
<div class="bd"><div class="rol"></div><div class="empty"></div><div class="drophint">Solte aqui para tirar do radial</div></div>
<div class="ft"><button class="ui-btn ghost b-reset" title="Volta as vagas ao padrão (na ordem de Esc → Atalhos da HUD)">Padrão</button><button class="ui-btn ghost b-fill" title="Põe nas vagas vazias os módulos que ainda não estão no radial">Completar</button><span class="grow"></span><button class="ui-btn b-cancel">Cancelar</button><button class="ui-btn pri b-save" title="Enter também salva">Salvar</button></div></div>
<div class="hubtxt"><b></b><small></small></div>
<button class="pen" title="Editar o radial">${PEN_SVG}<i></i></button></div>`;
	comp.needFocus = false;
	comp.escapeManaged = false;
	comp.mouseMode = GUIComponent.MouseMode.STOP;

	const S = { use: null, edit: null, hoverId: null, termo: '', cat: '' };
	let $root = null, items = [], byId = new Map();
	const tiles = new Map();
	const slotEls = { full: [], quarter: [], lista: [] };
	let cantoEl = null;   // a cópia do Menu na edição da lista
	const q = sel => $root.querySelector(sel);

	function mount() {
		if (!comp.__active) comp.append();
		comp._host.style.setProperty('z-index', S.edit ? '2147483150' : '2147483050', 'important');
		comp._host.setAttribute('data-ui-touch', '');
		UiTheme.widget('HudDock', comp._host, 'app');   // mesmo tema dos botões (#1783)
		comp._host.style.position = 'fixed';
		return $root;
	}

	comp.init = function () {
		$root = this.getRoot().querySelector('#HudRadial');
		q('.pen').addEventListener('click', () => { if (S.use) enterEdit(S.use.kind, null); });
		q('.fan').addEventListener('pointerdown', event => {
			if (S.edit) { if (S.edit.sel) { S.edit.sel = null; render(); } return; }
			if (S.use && event.button !== 1) api.closeUse();
		});
		q('.scrim').addEventListener('pointerdown', () => { if (S.edit?.sel) { S.edit.sel = null; render(); } });
		q('.tray').addEventListener('click', event => {
			const e = S.edit;
			if (!e || event.target.closest('button, input, label')) return;
			if (e.sel && e.sel.from.slot != null) { applyMove(e.sel.id, e.sel.from, { tray: true }); e.sel = null; render(); }
		});
		q('.b-save').addEventListener('click', () => save());
		q('.b-cancel').addEventListener('click', () => cancel());
		q('.b-reset').addEventListener('click', () => {
			const e = S.edit;
			if (!e) return;
			if (ehLista()) { const p = api.listaPadrao(), g = api.lista(p.ids, p.fixos); e.draft = g.ids; e.fixo = g.fixo; e.antes = p.fixos.length; e.outra = 0; folga(); } else e.draft = api.defaults(e.kind);
			e.sel = null;
			render();
		});
		q('.b-fill').addEventListener('click', () => {
			const e = S.edit;
			if (!e) return;
			const o = origin(), tem = new Set(e.draft), cheios = ehLista() ? 0 : usadosEm(), faltam = api.modules(e.kind).filter(id => has(id) && !tem.has(id) && id !== e.g?.canto);
			if (ehLista()) { for (const id of faltam) poe(id); render(); return; }
			GEO[e.kind].forEach((g, i) => { if (faltam.length && g.ring < cheios && !(e.draft[i] && has(e.draft[i])) && !isOff(e.kind, slotXY(e.kind, i, o, e.L, e.k), e.k)) e.draft[i] = faltam.shift(); });
			e.sel = null;
			render();
		});
		for (const [s, d] of [['.menos', -1], ['.mais1', 1]]) q(s).addEventListener('click', () => { if (ehLista()) { fileiras(d); render(); } });
		q('.busca').addEventListener('input', () => { S.termo = limpo(q('.busca').value); lista(true); });
		q('.cats').addEventListener('click', event => { const b = event.target.closest('button'); if (b) { S.cat = b.dataset.cat; lista(true); } });
		wireTray();
		// Enter = Salvar (o foco fica na camada durante a edição); na busca, não
		this._host.addEventListener('keydown', event => {
			if (event.composedPath()[0]?.tagName === 'INPUT') { if (event.key !== 'Escape') event.stopPropagation(); return; }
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
		limpaLista();
		if (was) api.onEdit(false, false);
		api.removed?.();
	};
	UIManager.addComponent(comp);

	// ---------- geometria da edição ----------
	const cur = () => (S.edit ? S.edit.draft : null);
	const has = id => byId.has(id);
	const ehLista = () => S.edit?.kind === 'lista';
	/** Centro da vaga i na tela, em qualquer tipo; e metade da medida do botão. */
	const ponto = i => (ehLista() ? S.edit.g.centro(i) : slotXY(S.edit.kind, i, origin(), S.edit.L, S.edit.k));
	const meia = () => (ehLista() ? [S.edit.g.w * S.edit.g.k / 2, S.edit.g.h * S.edit.g.k / 2] : [HALF, HALF]);
	// ---------- anéis na edição (#1811) ----------
	/** Quantos aparecem: os de sempre ou os usados e, com um botão sendo levado para fora (ou marcado, no toque), mais um, até o que cabe na tela. */
	const usadosEm = () => aneis(S.edit.kind, S.edit.draft, has);
	const visiveis = () => Math.min(S.edit.teto, usadosEm() + (S.edit.mais || S.edit.sel ? 1 : 0));
	const raioEm = n => RINGS[S.edit.kind][n - 1].r;
	const leque = (kind, R, k) => (kind === 'full' ? (R + HALF + LABEL) * k + 12 : (R + 72) * k);
	/** O ponteiro passou do último anel levando um botão: nasce o próximo. Voltou para dentro: some. O centro e os outros botões não se movem. */
	function cresce(x, y, dentroDaLista) {
		const e = S.edit;
		if (!e || ehLista()) return;
		const o = origin(), R = raioEm(usadosEm()), d = Math.hypot(x - o.x, y - o.y) / e.k, mais = !dentroDaLista && usadosEm() < e.teto && d > R + (e.mais ? 30 : 42);
		if (mais === !!e.mais) return;
		e.mais = mais;
		pintaVagas(o);
		medeLeque(o, leque(e.kind, raioEm(visiveis()), e.k));
	}
	const medeLeque = (o, fr) => Object.assign(q('.fan').style, { left: `${o.x - fr}px`, top: `${o.y - fr}px`, width: `${fr * 2}px`, height: `${fr * 2}px` });
	function pintaVagas(o) {
		const e = S.edit;
		for (const kind of ['full', 'quarter']) {
			const minhas = e?.kind === kind, n = minhas ? vagasEm(kind, visiveis()) : 0;
			while (slotEls[kind].length < n) {
				const el = document.createElement('div'), i = slotEls[kind].length;
				el.className = 'slot lz';
				el.innerHTML = `${LOSANGO}<span>+</span>`;
				el.addEventListener('click', () => { if (S.edit?.kind === kind) tapSlot(i); });
				$root.insertBefore(el, q('.hubtxt'));
				slotEls[kind].push(el);
			}
			slotEls[kind].forEach((el, i) => {
				if (i >= n) { el.classList.remove('show', 'target'); return; }
				const p = slotXY(kind, i, o, e.L, e.k), g = GEO[kind][i];
				if (!el.classList.contains('show')) { el.style.transition = 'none'; el.style.setProperty('--tx', `${p.x - HALF}px`); el.style.setProperty('--ty', `${p.y - HALF}px`); void el.offsetWidth; el.style.transition = ''; }
				el.style.setProperty('--tx', `${p.x - HALF}px`);
				el.style.setProperty('--ty', `${p.y - HALF}px`);
				el.style.setProperty('--d', `${g.ring * 90 + g.j * 14}ms`);
				el.classList.toggle('show', !isOff(kind, p, e.k));
				el.classList.toggle('empty', !(e.draft[i] && has(e.draft[i])));
			});
		}
	}
	const livres = () => S.edit.draft.filter(id => !(id && has(id))).length;
	/** Na lista há sempre vaga para pôr mais: a fileira de fora se completa e, se faltar, nasce outra depois dela. Nada do que já existe se move. */
	function folga() {
		const e = S.edit;
		while (livres() < 3 || (e.draft.length + e.g.base) % e.g.p || e.draft.length + e.g.base < e.outra * e.g.p) { e.draft.push(null); e.fixo.push(false); }
	}
	const quantas = () => Math.ceil((S.edit.draft.length + S.edit.g.base) / S.edit.g.p);
	/** Mais uma fileira vazia por fora, ou menos uma, se a de fora estiver vazia. */
	function fileiras(d) {
		const e = S.edit, p = e.g.p;
		if (d < 0) { if (quantas() < 2 || e.draft.slice(-p).some(id => id && has(id)) || livres() - p < 0) return; e.draft.length -= p; e.fixo.length -= p; }
		e.outra = quantas() + (d > 0 ? 1 : 0);
		if (d > 0) folga();
	}
	/** Põe na primeira vaga livre da lista. */
	function poe(id) {
		const e = S.edit, i = e.draft.findIndex(x => !(x && has(x)));
		if (e.draft.includes(id)) return;
		e.draft[i] = id;
		folga();
	}
	function limpaLista() { for (const el of slotEls.lista) el.remove(); slotEls.lista.length = 0; cantoEl?.remove(); cantoEl = null; }
	/** A medida e o formato do botão de verdade, na cópia ou na vaga. */
	function veste(el) {
		const g = S.edit.g;
		el.classList.add('li');
		el.classList.toggle('los', g.los);
		el.dataset.forma = g.forma;
		for (const [n, v] of [['--lw', `${g.w * g.k}px`], ['--lh', `${g.h * g.k}px`], ['--mw', `${g.w}px`], ['--mh', `${g.h}px`], ['--lk', g.k], ['--lic', `${g.ic}px`]]) el.style.setProperty(n, v);
	}
	/** Pinta as vagas e a cópia do Menu. */
	function pintaLista() {
		const e = S.edit, g = e.g, [hw, hh] = meia(), em = (el, p) => { el.style.setProperty('--tx', `${p.x - hw}px`); el.style.setProperty('--ty', `${p.y - hh}px`); };
		e.draft.forEach((id, i) => {
			let el = slotEls.lista[i];
			if (!el) {
				el = document.createElement('div');
				el.className = 'slot';
				el.innerHTML = `<div class="mi">${g.los ? LOSANGO : ''}<b class="mais">+</b></div>`;
				veste(el);
				$root.insertBefore(el, q('.hubtxt'));
				slotEls.lista.push(el);
			}
			em(el, ponto(i));
			el.classList.toggle('empty', !(id && has(id)));
			el.classList.add('show');
		});
		while (slotEls.lista.length > e.draft.length) slotEls.lista.pop().remove();
		if (!g.menu || cantoEl) return;
		cantoEl = document.createElement('button');
		cantoEl.className = 'it canto show';
		cantoEl.title = 'Salvar a lista';
		cantoEl.innerHTML = `<div class="mi">${g.los ? LOSANGO : ''}<span class="art">${g.desenho}</span><span class="nm">Menu</span></div>`;
		veste(cantoEl);
		cantoEl.style.zIndex = 8;
		em(cantoEl, g.menu);
		cantoEl.addEventListener('click', () => (dirty() ? save() : cancel()));
		$root.insertBefore(cantoEl, q('.hubtxt'));
	}
	const trayH = () => Math.min(TRAY_H, H() - 24);
	function origin() {
		const e = S.edit;
		if (e.kind === 'full') return e.center;
		return { x: e.L.cx, y: e.L.cy };
	}
	/** Onde a lista fica: onde o jogador a deixou; senão ao lado do radial, do lado com mais espaço (o radial anda se precisar), e no ¼ no canto oposto. */
	function trayRect() {
		const t = defaultTray(), at = api.trayAt(S.edit.kind);
		return at ? { ...t, x: clamp(at.x, 0, W() - TRAY_W), y: clamp(at.y, 0, H() - t.h) } : t;
	}
	function defaultTray() {
		const e = S.edit, h = trayH(), w = W();
		if (e.kind === 'full') {
			// o centro já conta com o maior anel que cabe na tela: crescer não o tira do lugar
			const R = raioEm(e.teto), need = (R + HALF + LABEL) * e.k + MARGIN;
			const c = placeFull(e.req, R, e.k);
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

	// ---------- a lista Disponíveis ----------
	/** Redesenha os botões que não estão no radial, pela busca e pela categoria. `topo` = volta a rolagem ao começo. */
	function lista(topo = false) {
		const e = S.edit;
		if (!e) return;
		const rol = q('.rol'), usados = new Set([...e.draft.filter(Boolean), e.g?.canto]), fresh = api.fresh();
		const fora = items.filter(d => !usados.has(d.id));
		const ver = fora.filter(d => (!S.cat || d.cat === S.cat) && (!S.termo || limpo(d.full).includes(S.termo)))
			.sort((a, b) => fresh.includes(b.id) - fresh.includes(a.id) || Uso.vezes(b.id) - Uso.vezes(a.id));   // novos, mais usados, e o resto na ordem do catálogo
		const y = topo ? 0 : rol.scrollTop;
		rol.replaceChildren(...ver.map(d => {
			const b = document.createElement('button');
			b.className = `tb${e.sel?.id === d.id ? ' sel' : ''}`;
			b.dataset.id = d.id;
			if (d.mod) b.style.setProperty('--ui-mod', d.mod);
			b.title = `${d.full}${d.key ? ` [${d.key}]` : ''} · ${Uso.rotulo(d.id)}`;
			const art = document.createElement('span');
			art.className = 'art';
			if (d.art) art.append(d.art.cloneNode(true));
			b.append(art, Object.assign(document.createElement('span'), { className: 'nm', textContent: d.short }));
			if (d.key) b.append(Object.assign(document.createElement('span'), { className: 'ky', textContent: d.key }));
			if (fresh.includes(d.id)) b.append(Object.assign(document.createElement('span'), { className: 'new', textContent: 'Novo' }));
			else if (Uso.vezes(d.id)) b.append(Object.assign(document.createElement('span'), { className: 'uso', textContent: `${Uso.vezes(d.id)}×` }));
			wireItem(b, d);
			return b;
		}));
		rol.scrollTop = y;
		q('.tcount').textContent = fora.length;
		q('.empty').textContent = fora.length ? 'Nada com esse nome nesta categoria.' : `Todos os botões já estão ${ehLista() ? 'na lista' : 'no radial'}.`;
		q('.empty').classList.toggle('show', !ver.length);
		for (const c of $root.querySelectorAll('.cats button')) c.classList.toggle('on', c.dataset.cat === S.cat);
	}
	/** Botão da lista: puxar leva uma cópia redonda até a vaga; menos de 6 px é toque (marca). No toque, para cima e para baixo rola a lista. */
	function wireItem(b, d) {
		b.addEventListener('pointerdown', event => {
			if (!S.edit || event.button > 0) return;
			const x0 = event.clientX, y0 = event.clientY;
			let el = null, target = null;
			const move = ev => {
				if (!el) {
					if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
					try { b.setPointerCapture(event.pointerId); } catch { /* ponteiro sintético */ }
					S.edit.sel = null;
					$root.classList.remove('picking');
					el = tileEl(d);
					el.classList.remove('inslot');
					el.classList.add('show', 'drag');
					b.classList.add('puxado');
				}
				const [hw, hh] = meia();
				el.style.setProperty('--dx', `${ev.clientX - hw}px`);
				el.style.setProperty('--dy', `${ev.clientY - hh}px`);
				cresce(ev.clientX, ev.clientY, inTray(ev.clientX, ev.clientY));
				target = findTarget(ev.clientX, ev.clientY);
				highlight(target?.tray ? null : target, d.id);
			};
			const fim = ok => {
				window.removeEventListener('pointermove', move, true);
				window.removeEventListener('pointerup', up, true);
				window.removeEventListener('pointercancel', cancelado, true);
				if (!S.edit) return;
				S.edit.mais = false;
				highlight(null);
				if (!el) { if (ok && ehLista()) { poe(d.id); render(); } else if (ok) tap({ id: d.id, from: { tray: true } }); return; }
				el.style.setProperty('--tx', el.style.getPropertyValue('--dx'));
				el.style.setProperty('--ty', el.style.getPropertyValue('--dy'));
				el.classList.remove('drag');
				void el.offsetWidth;
				if (ok && target?.slot != null) applyMove(d.id, { tray: true }, target);
				render();
			};
			const up = () => fim(true), cancelado = () => fim(false);
			window.addEventListener('pointermove', move, true);
			window.addEventListener('pointerup', up, true);
			window.addEventListener('pointercancel', cancelado, true);
		});
	}
	/** A lista muda de lugar pelo título. */
	function wireTray() {
		const hd = q('.tray .hd'), tray = q('.tray');
		hd.addEventListener('pointerdown', event => {
			if (!S.edit || event.button > 0) return;
			event.preventDefault();
			const r = tray.getBoundingClientRect(), dx = event.clientX - r.left, dy = event.clientY - r.top;
			let at = null;
			try { hd.setPointerCapture(event.pointerId); } catch { /* ponteiro sintético */ }
			tray.classList.add('puxa');
			const move = ev => {
				at = { x: Math.round(clamp(ev.clientX - dx, 0, W() - r.width)), y: Math.round(clamp(ev.clientY - dy, 0, H() - r.height)) };
				tray.style.setProperty('--x', `${at.x}px`);
				tray.style.setProperty('--y', `${at.y}px`);
			};
			const fim = () => {
				for (const [t, fn] of [['pointermove', move], ['pointerup', fim], ['pointercancel', fim]]) hd.removeEventListener(t, fn);
				tray.classList.remove('puxa');
				if (at && S.edit) api.trayAt(S.edit.kind, at);
			};
			for (const [t, fn] of [['pointermove', move], ['pointerup', fim], ['pointercancel', fim]]) hd.addEventListener(t, fn);
		});
	}

	// ---------- cópias dos atalhos (só na edição) ----------
	function tileEl(d) {
		let el = tiles.get(d.id);
		if (el) return el;
		el = document.createElement('button');
		el.className = ehLista() ? 'it' : 'ui-hudbtn it lz';
		el.dataset.id = d.id;
		if (d.mod) el.style.setProperty('--ui-mod', d.mod);
		el.title = `${d.full}${d.key ? ` [${d.key}]` : ''} · ${Uso.rotulo(d.id)}`;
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
		rm.title = ehLista() ? 'Tirar da lista' : 'Tirar do radial';
		rm.textContent = '−';
		if (ehLista()) {
			const mi = document.createElement('div');
			mi.className = 'mi';
			mi.innerHTML = `${S.edit.g.los ? LOSANGO : ''}${ALFINETE}`;
			mi.append(nw, art, nm, rm);
			el.append(mi);
			veste(el);
		} else {
			el.insertAdjacentHTML('beforeend', LOSANGO);
			if (d.key) { const k = document.createElement('b'); k.className = 'ui-hudkey'; k.textContent = d.key; k.dataset.c = curta(d.key); el.append(k); }
			el.append(nw, art, nm, rm);
		}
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
			$root.style.setProperty('--ek', e.k);
			fr = ehLista() ? 0 : leque(kind, raioEm(visiveis()), e.k);
		} else if (u) {
			kind = u.kind;
			o = kind === 'full' ? u.center : { x: u.L.cx, y: u.L.cy };
			fr = leque(kind, u.R, u.k || 1);
		}
		// fundo: no uso só o inteiro (o ¼ usa o leque do botão Atalhos); na edição os dois
		const showFan = (!!e && !ehLista()) || (u && kind === 'full');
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
		if (o) snap(fan, jump || !fan.classList.contains('show'), () => medeLeque(o, fr));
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
		pintaVagas(o);
		if (ehLista()) pintaLista(); else if (slotEls.lista.length || cantoEl) limpaLista();
		// cópias: na vaga, na bandeja ou recolhidas no centro
		const fresh = api.fresh();
		if (e) {
			const placed = new Map();
			e.draft.forEach((id, i) => { if (id && has(id)) placed.set(id, i); });
			for (const d of items) {
				if (!placed.has(d.id)) {   // fora do radial: a cópia some e o botão volta para a lista
					const el = tiles.get(d.id);
					if (el) { el.classList.remove('show', 'sel', 'inslot'); tiles.delete(d.id); setTimeout(() => el.remove(), 260); }
					continue;
				}
				const el = tileEl(d);
				const i = placed.get(d.id), p = ponto(i), li = ehLista(), g = li ? { ring: 0, j: 0 } : GEO[kind][i], ve = !isOff(kind, p, e.k), [hw, hh] = meia();
				el.style.setProperty('--fx', `${(li ? p : o).x - hw}px`);
				el.style.setProperty('--fy', `${(li ? p : o).y - hh}px`);
				if (li) { el.classList.toggle('fixo', e.g.recolhe && e.fixo[i]); el.style.zIndex = String(Math.max(6, Math.min(18, 8 + e.g.altura(i)))); }
				el.classList.add('inslot');
				el.dataset.slot = i;
				if (ve) {
					el.style.setProperty('--tx', `${p.x - hw}px`);
					el.style.setProperty('--ty', `${p.y - hh}px`);
					el.style.setProperty('--d', `${g.ring * 55 + g.j * (kind === 'full' ? 10 : 14)}ms`);
				}
				el.classList.toggle('show', ve);
				el.classList.toggle('fresh', fresh.includes(d.id));
				el.classList.toggle('sel', e.sel?.id === d.id);
			}
			lista();
			const tray = q('.tray');
			tray.style.setProperty('--x', `${tr.x}px`);
			tray.style.setProperty('--y', `${tr.y}px`);
			tray.style.setProperty('--slide', tr.side === 'right' ? '40px' : '-40px');
			tray.style.height = `${tr.h}px`;
			const li = ehLista(), n = li ? 0 : vagasEm(kind, usadosEm());
			q('.cnt').innerHTML = li ? `<b>${placed.size}</b> na lista` : `<b>${placed.size}</b> de ${n} vagas`;
			q('.hd p').innerHTML = (!li ? `Arraste para uma vaga, ou toque no botão e depois na vaga. ${usadosEm() < e.teto ? 'Levando <b>para fora</b> do último anel, nasce mais um.' : 'Nesta tela não cabe mais um anel.'}`
				: `Arraste para a lista, ou clique para pôr na primeira vaga. Na lista: ${e.g.recolhe ? '<b>clique</b> fixa ou solta, ' : ''}<b>−</b> tira, <b>arrastar</b> troca de lugar.`) + `<br>Primeiro os que você mais abre${Uso.desde() ? `, contados desde ${Uso.desde()}` : ' (a contagem começa agora)'}.`;
			q('.grade').hidden = !li;
			if (li) { q('.eixo').textContent = e.g.eixo; q('.grade output').textContent = quantas(); q('.menos').disabled = quantas() < 2 || e.draft.slice(-e.g.p).some(id => id && has(id)); }
			q('.drophint').textContent = `Solte aqui para tirar ${li ? 'da lista' : 'do radial'}`;
			q('.b-reset').title = li ? 'Volta à lista de fábrica: todos os módulos e os fixos de sempre' : 'Volta as vagas ao padrão (na ordem de Esc → Atalhos da HUD)';
			q('.b-fill').title = `Põe nas vagas vazias os módulos que ainda não estão ${li ? 'na lista' : 'no radial'}`;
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
			hub.querySelector('small').textContent = ehLista() ? '' : `${used} de ${vagasEm(e.kind, usadosEm())} vagas`;
			return;
		}
		const d = S.use?.kind === 'full' && S.hoverId ? S.use.label?.(S.hoverId) : null;
		hub.classList.toggle('show', !!d);
		if (d) { hub.querySelector('b').textContent = d.full; hub.querySelector('small').textContent = d.key ? `[${d.key}]` : ''; }
	}

	// ---------- edição ----------
	const dirty = () => !!S.edit && (S.edit.draft.some((v, i) => (v || null) !== (S.edit.saved[i] || null)) || (ehLista() && (S.edit.outra !== S.edit.eraOutra || S.edit.draft.some((v, i) => v && !!S.edit.fixo[i] !== !!S.edit.eraFixo[i]))));
	function enterEdit(kind, selId, center) {
		if (S.edit) return;
		items = api.items();
		byId = new Map(items.map(d => [d.id, d]));
		tiles.forEach(el => el.remove());
		tiles.clear();
		const g = kind === 'lista' ? api.lista() : null, saved = g ? [...g.ids] : api.slots(kind);
		const req = kind === 'full' ? (S.use?.kind === 'full' ? S.use.center : center || { x: W() / 2, y: H() / 2 }) : null;
		S.edit = { kind, saved, draft: [...saved], sel: null, armed: 0, k: 1, teto: 0, mais: false, req, center: req, L: api.launcherBox(), g, fixo: g ? [...g.fixo] : null, eraFixo: g?.fixo, antes: g ? g.fixo.filter(Boolean).length : 0, outra: g?.outra || 0, eraOutra: g?.outra || 0 };
		if (g) folga();
		else {   // até onde pode crescer nesta tela; o que já está guardado maior que ela aparece encolhido
			const e = S.edit, cabe = RINGS[kind].filter(x => escala(kind, x.r, e.L) === 1).length;
			e.teto = Math.max(usadosEm(), cabe);
			e.k = escala(kind, raioEm(e.teto), e.L);
		}
		S.termo = ''; S.cat = '';
		if (selId) {
			const i = saved.indexOf(selId);
			S.edit.sel = { id: selId, from: i >= 0 ? { slot: i } : { tray: true } };
		}
		api.onEdit(true);
		mount();
		q('.busca').value = '';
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
		if (ehLista()) {
			api.salvaLista(e.draft.map((id, i) => ({ id: id && has(id) ? id : null, fixo: e.fixo[i] })), e.antes, e.outra);
			const n = e.draft.filter(id => id && has(id)).length;
			leaveEdit(true);
			api.toast(`Lista guardada · ${n} ${n === 1 ? 'atalho' : 'atalhos'}`);
			return;
		}
		api.save(e.kind, e.draft);
		const n = e.draft.filter(id => id && has(id)).length, kind = e.kind;
		leaveEdit(true);
		api.toast(`Radial ${kind === 'full' ? 'inteiro' : '¼'} salvo · ${n} ${n === 1 ? 'atalho' : 'atalhos'} em ${vagasEm(kind, aneis(kind, e.draft, has))} vagas`);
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
		const f = ehLista() ? S.edit.fixo : null;   // na lista, ser fixo vai com o botão, não com a vaga
		if (to.tray) { if (from.slot != null) { d[from.slot] = null; if (f) f[from.slot] = false; } return; }
		if (ehLista()) setTimeout(() => { if (ehLista()) { folga(); render(); } }, 0);
		const i = to.slot;
		if (from.slot === i) return;
		const occ = d[i] && has(d[i]) ? d[i] : null;
		d[i] = id;
		if (f) { const era = f[i] && !!occ; f[i] = from.slot != null && f[from.slot]; if (from.slot != null) f[from.slot] = era; }
		if (from.slot != null) d[from.slot] = occ;   // vazia: move; ocupada: troca. Vindo da bandeja, quem estava lá volta para ela.
	}
	const locOf = el => (el.dataset.slot != null ? { slot: +el.dataset.slot } : { tray: true });
	function tap(t) {
		const e = S.edit;
		if (ehLista()) { if (t.from.slot != null && e.g.recolhe) { e.fixo[t.from.slot] = !e.fixo[t.from.slot]; render(); } return; }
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
		const e = S.edit;
		let best = null, bd = ehLista() ? meia()[0] * 1.24 : 42 * e.k;
		const n = ehLista() ? 0 : vagasEm(e.kind, visiveis()), novo = e.mais ? visiveis() - 1 : -1;
		(ehLista() ? e.draft : GEO[e.kind].slice(0, n)).forEach((g, i) => {
			const p = ponto(i);
			if (isOff(e.kind, p, e.k)) return;
			const d = Math.hypot(p.x - x, p.y - y);
			if (d < bd) { bd = d; best = { slot: i }; }
		});
		// solto além do anel que acabou de nascer: vale a vaga mais perto dele
		if (!best && novo >= 0) {
			bd = 130 * e.k;
			GEO[e.kind].forEach((g, i) => { if (g.ring !== novo) return; const p = ponto(i), d = Math.hypot(p.x - x, p.y - y); if (d < bd && !isOff(e.kind, p, e.k)) { bd = d; best = { slot: i }; } });
		}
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
			if (S.edit.fixo) S.edit.fixo[+el.dataset.slot] = false;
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
				const [hw, hh] = meia();
				el.style.setProperty('--dx', `${x - hw}px`);
				el.style.setProperty('--dy', `${y - hh}px`);
				if (!dragging) {
					dragging = true;
					S.edit.sel = null;
					$root.classList.remove('picking');
					tiles.forEach(t => t.classList.remove('sel'));
					el.classList.add('drag');
					$root.classList.toggle('dragging-slot', from.slot != null);
				}
				cresce(x, y, inTray(x, y));
				target = findTarget(x, y);
				highlight(target, id);
			};
			const end = ok => {
				el.removeEventListener('pointermove', move);
				el.removeEventListener('pointerup', up);
				el.removeEventListener('pointercancel', cancelDrag);
				if (!S.edit) return;
				S.edit.mais = false;
				highlight(null);
				$root.classList.remove('dragging-slot');
				if (!dragging) { if (ok) tap({ id, from }); return; }
				// solta de onde o dedo está e desliza até o destino
				el.style.setProperty('--tx', el.style.getPropertyValue('--dx'));
				el.style.setProperty('--ty', el.style.getPropertyValue('--dy'));
				el.classList.remove('drag');
				void el.offsetWidth;
				if (ehLista()) { el.classList.add('solto'); setTimeout(() => el.classList.remove('solto'), 220); }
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
