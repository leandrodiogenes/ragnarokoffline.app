/**
 * MobFichaPane — aba Ficha do Editor de monstros (#1046): o monstro desenhado e o que o servidor sabe dele, só leitura (mudar é a aba Atributos, #1047).
 *
 * - Desenho: `SpriteViewer` com `pan` (arrastar gira, botão do meio move, roda dá zoom no cursor, clique duplo volta; pausa, quadro a quadro,
 *   folha) e os interruptores "Grade de pixels" e "Contorno do sprite" do `pixelTools`. A animação só roda com a aba à vista.
 * - Quem ele chama (capangas) vem das habilidades de invocação; o nome abre o monstro aqui. Editar é a #1051.
 * - Onde nasce: botão para o Atlas; o clique num mapa abre a ficha dele lá.
 */
import { createViewer, pixelTools, viewerCss } from 'UI/Components/SpriteViewer/SpriteViewer.js';
import { mobSource } from 'UI/Components/BestiarioWindow/MobSprite.js';
import MapTooltip from 'UI/Components/Tooltips/MapTooltip.js';
import MobTooltip, { mapDisplay } from 'UI/Components/Tooltips/MobTooltip.js';
import WorldData from 'UI/Components/Tooltips/WorldData.js';
import { RACES, ELEMENTS, SIZES } from 'UI/Components/CacadasWindow/CacadasShared.js';
import UIManager from 'UI/UIManager.js';
import { nameOf } from 'UI/Components/ItemEditor/MobPicker.js';

const num = n => Number(n || 0).toLocaleString('pt-BR');
const speedText = ms => (ms < 100 ? 'muito rápido' : ms < 150 ? 'rápido' : ms <= 200 ? 'normal' : 'lento');
const MODES = [['agressivo', 'Ataca sem ser atacado'], ['não anda', 'Fica parado no lugar'], ['ajuda os outros', 'Ataca quem bate num monstro igual a ele'], ['cata itens', 'Pega itens do chão'],
	['percebe conjuração', 'Ataca quem começa a conjurar uma habilidade nele'], ['vê escondidos', 'Enxerga quem usa Hiding ou Cloaking']];

export const HTML = `<div class="pane me-fic" data-p="ficha" hidden><div class="me-stage"></div><div class="me-cards"></div></div>`;
export const CSS = `${viewerCss}
.me-fic{gap:var(--ui-gap)}
.me-stage{flex:1 1 50%;min-width:300px;position:relative;isolation:isolate;border:1px solid var(--ui-line);border-radius:var(--ui-r-md);background:var(--ui-panel);overflow:hidden}
.me-stage .sv{background:none;padding:0}
.me-stage .sv-box{width:100%;border:0;box-shadow:none;border-radius:0;background:none;padding:8px 10px;box-sizing:border-box}
.me-stage .sv-close,.me-stage .sv-title{display:none}
.me-stage h3{margin:0;justify-content:flex-end}
.me-stage .sv-turn>span:last-child{display:none}
.me-stage .sv-extra,.me-stage .sv-stage{margin:4px 0 0}
.me-stage .sv-stage{min-height:120px}
.me-stage .sv-acts{gap:4px;margin-top:4px}
.me-stage .sv-acts button,.me-stage .sv-turn button,.me-stage .sv-frames button{min-height:0;height:26px;padding:0 8px;font-size:calc(var(--ui-fs) - 1px)}
.me-stage .sv-frame{min-width:0}
.me-stage .sv-frame-text{min-width:96px;white-space:nowrap}
.me-stage .sv-turn{gap:4px}
.me-cards{flex:1 1 50%;min-width:0;overflow:auto;display:flex;flex-direction:column;gap:var(--ui-gap)}
.me-cards>*{flex:none}
.me-kv{display:grid;grid-template-columns:auto 1fr auto 1fr;gap:4px 12px}
.me-kv span{color:var(--ui-tx-3);white-space:nowrap}
.me-kv b{font-weight:600;font-variant-numeric:tabular-nums;text-align:right;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.me-tags{display:flex;flex-wrap:wrap;gap:4px;min-height:22px}
.me-maps{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:2px 16px}
.me-maps>div{display:flex;gap:6px;min-width:0;cursor:pointer;color:var(--ui-tx-2);padding:1px 0}
.me-maps>div:hover{color:var(--ui-ac)}
.me-maps .m{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.me-maps .q{margin-left:auto;color:var(--ui-tx-3);font-variant-numeric:tabular-nums}
.me-calls{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:3px;color:var(--ui-tx-2)}
.me-lnk{color:var(--ui-tx);cursor:pointer}.me-lnk:hover{color:var(--ui-ac);text-decoration:underline}
.me-cards .ui-sec .ui-btn{text-transform:none;letter-spacing:0}
`;

const card = (title, body, extra = '') => `<div class="ui-card"><h3 class="ui-sec">${title}<span class="grow"></span>${extra}</h3><div class="ui-card-body">${body}</div></div>`;
const kv = rows => `<div class="me-kv">${rows.map(([a, b, tip]) => `<span${tip ? ` title="${tip}"` : ''}>${a}</span><b>${b}</b>`).join('')}</div>`;
/** "Chama 4 Deviruchi ao nascer." */
function callText([kind, many, who, when, value], esc) {
	const names = who.map(id => `<span class="me-lnk" data-open="${id}">${esc(nameOf(id))}</span>`).join(', ');
	const at = kind === 2 ? 'ao morrer' : { nasce: 'ao nascer', menos: `quando tem menos de ${value} com ele`, ate: value ? `quando tem ${value} ou menos com ele` : 'quando fica sem nenhum', hp: `com ${value}% de HP ou menos` }[when] || 'durante a luta';
	return `<li>${many} × ${names} <span class="ui-muted">${at}${kind === 1 ? ' (soltos, não o seguem)' : ''}</span></li>`;
}

export function create(ctx) {
	const { $, esc, toast } = ctx;
	let viewer = null, raf = 0, shown = 0;
	const visible = () => ctx.visible('ficha');
	function tick() {
		if (!visible() || !viewer?.active) { raf = 0; return; }
		viewer.render();
		raf = requestAnimationFrame(tick);
	}
	function draw() {
		const id = ctx.sel();
		if (!visible()) return;
		if (!viewer) {
			viewer = createViewer($('.me-stage'), text => toast(text, 'bad'), { pan: true, fit: true });
			$('.me-stage .sv').classList.add('ui-scope');
		}
		if (!id) { viewer.close(); shown = 0; return; }
		if (shown !== id || !viewer.active) {
			shown = id;
			const pixels = pixelTools();
			viewer.open(nameOf(id), mobSource(id, pixels), { extra: pixels.switches, missing: 'Este monstro não tem desenho em sprite (modelo 3D ou invisível).' });
		}
		if (!raf) raf = requestAnimationFrame(tick);
	}
	let built = null;
	function paint() {
		draw();
		const f = ctx.ficha(), id = ctx.sel(), box = $('.me-cards');
		if (!visible() || built === (f || id)) return;
		built = f || id;
		if (!f) {   // o tamanho dos três primeiros cartões já é o final: nada pula quando a ficha chega
			box.innerHTML = id ? ['Combate', 'Atributos', 'Tipo e comportamento'].map((t, i) => card(t, kv(Array.from({ length: [12, 6, 4][i] }, () => ['&nbsp;', '<span class="ui-sk" style="display:inline-block;width:60px;height:10px"></span>'])))).join('') : '';
			return;
		}
		const mvp = f.ch === 2, maps = [...f.maps].sort((a, b) => b[1] - a[1]), tags = MODES.filter((_, i) => f.md[i]), low = f.dt !== 100;
		box.innerHTML = card('Combate', kv([['HP', num(f.hp), low ? `Só recebe ${f.dt}% do dano: na prática são ${num(f.hp * 100 / f.dt)} de HP` : ''], ['SP', num(f.sp)], ['Ataque', `${num(f.atk[0])}–${num(f.atk[1])}`], ['Ataque mágico', `${num(f.matk[0])}–${num(f.matk[1])}`], ['Defesa', num(f.def)], ['Defesa mágica', num(f.mdef)],
			['Acerto (HIT)', num(f.hit)], ['Esquiva (FLEE)', num(f.flee)], ['EXP base', num(f.exp)], ['EXP de classe', num(f.job)], ['EXP de MVP', mvp ? num(f.mexp) : '—'],
			['Zeny médio', f.zn ? `${num(f.zn)} z` : '—', mvp ? 'Média de quem o mata sozinho: (nível + sorteio até o nível) × um sorteio de 0 a 249. Não depende do seu nível' : 'Média de quem o mata sozinho: nível do monstro + um sorteio até o nível dele. Não depende do seu nível']]))
			+ card('Atributos', kv([['Str', f.str], ['Agi', f.agi], ['Vit', f.vit], ['Int', f.int], ['Dex', f.dex], ['Luk', f.luk]]))
			+ card('Tipo e comportamento', kv([['Raça', RACES[f.race] || '?'], ['Tamanho', SIZES[f.size] || '?'], ['Elemento', `${ELEMENTS[f.ele] || '?'} ${f.elv}`], ['Alcance', f.range], ['Velocidade', speedText(f.speed)], ['Entre ataques', `${(f.adelay / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} s`]])
				+ `<div class="me-tags">${tags.map(([t, tip]) => `<span class="ui-tag" title="${tip}">${t}</span>`).join('') || '<span class="hint">só reage quando é atacado</span>'}</div>`)
			+ (f.cp.length ? card('Chama outros monstros', `<ul class="me-calls">${f.cp.map(c => callText(c, esc)).join('')}</ul>`) : '')
			+ card(`Onde nasce <span class="n">${maps.length} ${maps.length === 1 ? 'mapa' : 'mapas'}</span>`, maps.length ? `<div class="me-maps">${maps.map(([m, q]) => `<div data-map="${esc(m)}"><span class="m">${esc(mapDisplay(m))}</span><span class="q">×${num(q)}</span></div>`).join('')}</div>`
				: '<span class="hint">Não nasce sozinho em mapa: é invocado, de evento ou de instância.</span>', `<button class="ui-btn sm me-atlas"${maps.length ? '' : ' disabled'} title="Abre o Atlas nos mapas onde ele nasce">Ver no Atlas</button>`)
			+ '<div class="hint">Para mudar, use as abas Atributos, Aparência e Drops. Escolher quem ele chama vem numa próxima fase.</div>';
	}
	const cards = $('.me-cards');
	cards.addEventListener('click', e => {
		const open = e.target.closest('[data-open]'), map = e.target.closest('[data-map]');
		if (open) ctx.open(Number(open.dataset.open));
		else if (e.target.closest('.me-atlas')) { if (WorldData.actions?.findMob) WorldData.actions.findMob(ctx.sel()); else toast('O Atlas não está disponível agora.', 'warn'); }
		else if (map) UIManager.components.AtlasWindow?.showMap?.(map.dataset.map);
	});
	MapTooltip.delegate(cards, '[data-map]', el => el.dataset.map, { foot: ['Clique: abrir no Atlas'] });
	MobTooltip.delegate(cards, '[data-open]', el => Number(el.dataset.open));
	return { paint, stop() { viewer?.close(); shown = 0; } };
}
export default { HTML, CSS, create };
