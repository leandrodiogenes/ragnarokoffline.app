/**
 * MobWherePane — aba Onde nasce do Editor de monstros (#1048, DEC-43): invocar um agora e, no monstro criado, os mapas em que ele nasce sozinho.
 *
 * - Invocar vale para qualquer monstro, já com o que foi salvo. É de verdade: cai loot e dá EXP. "Tirar" remove só os invocados daqui.
 * - Onde conta (#1139): Bestiário e Álbum para qualquer criado; Caçadas (com Pedra da Alma e Arena) e Bossnia só para MVP. As chaves de MVP
 *   são as mesmas do admin das Caçadas. Nasce tudo desligado.
 * - MVP com até 20 no mapa nasce pelo relógio das Caçadas (sobrevive ao reinício); o "tempo próprio" de lá vale por cima do daqui.
 * - Mapas: quantidade e tempo para renascer, em qualquer ponto do mapa. Só monstro criado; os do jogo mudam na janela Monstros do mapa (#1055).
 */
import MobLook from 'DB/Monsters/MobLook.js';
import MapRenderer from 'Renderer/MapRenderer.js';
import MapTooltip from 'UI/Components/Tooltips/MapTooltip.js';
import { mapDisplay } from 'UI/Components/Tooltips/MobTooltip.js';
import { lower } from 'UI/Components/ItemEditor/MobPicker.js';
import MobExtra from './MobExtra.js';

const UNITS = [[1, 'segundos'], [60, 'minutos'], [3600, 'horas']];
const num = n => Number(n).toLocaleString('pt-BR');
const TIPS = {
	b: 'Aparece no Bestiário, conta abates e dá Dust, pontos e bônus como os outros. Desligar tira os pontos dele; os abates ficam guardados',
	a: 'As cartas feitas por você que ele derruba entram no Álbum de Cartas',
	c: 'Só MVP com carta nos drops: pode ser sorteado nas caçadas de MVP, e dá Pedra da Alma para a Arena',
	o: 'Só MVP: entra no sorteio da Bossnia'
};
export const HTML = `<div class="pane mw" data-p="mapas" hidden><div class="col">
	<div class="ui-card"><h3 class="ui-sec">Agora</h3><div class="ui-card-body mw-now"><button class="ui-btn pri" data-a="call" title="Põe um do seu lado, no mapa em que você está, com o que já foi salvo. Não renasce">Invocar um do meu lado</button><button class="ui-btn" data-a="gone" title="Tira do jogo os que você invocou por aqui">Tirar os invocados <span class="n">0</span></button>
		<span class="hint">É de verdade: ele ataca, cai loot e dá EXP. Para testar sem isso, use o Campo de Treino na aba Atributos.</span></div></div>
	<div class="ui-card mw-count"><h3 class="ui-sec">Onde ele conta</h3><div class="ui-card-body mw-now mw-cn">${Object.entries(MobExtra.WHERE).map(([k, [name]]) => `<label class="ui-switch" title="${TIPS[k]}"><input type="checkbox" data-c="${k}"><i></i>${name}</label>`).join('')}<span class="hint mw-ch">&nbsp;</span></div></div>
	<div class="ui-card mw-maps"><h3 class="ui-sec">Mapas em que nasce sozinho<span class="grow"></span><button class="ui-btn sm" data-a="here">O mapa em que estou</button><button class="ui-btn sm" data-a="add">Adicionar mapa…</button></h3>
		<div class="mw-list"><table class="ui-table"><thead><tr><th>Mapa</th><th>Quantos</th><th>Volta depois de</th><th></th></tr></thead><tbody></tbody></table></div><div class="hint mw-hint">&nbsp;</div></div></div></div>`;
export const CSS = `
.mw .ui-card{flex:none}
.mw .ui-sec .ui-btn{text-transform:none;letter-spacing:0;margin-left:6px}
.mw .ui-card-body.mw-now{display:flex;flex-direction:row;align-items:center;gap:8px}
.mw-now .ui-btn{flex:none}.mw-now .n{display:inline-block;min-width:2ch;font-variant-numeric:tabular-nums}
.mw-now .hint{flex:1;min-width:0}
.mw .ui-card-body.mw-now.mw-cn{gap:26px}.mw-count label{flex:none}
.mw-ch{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mw .ui-card.mw-maps{flex:1;min-height:0;display:flex;flex-direction:column}
.mw-list{flex:1;min-height:0;overflow:auto}
.mw-list td{height:34px}
.mw-list td:first-child{width:50%}
.mw-list small{color:var(--ui-tx-3);margin-left:6px}
.mw-list .ui-input{width:70px;text-align:right}
.mw-list .t{display:flex;gap:6px;align-items:center}
.mw-hint{padding:6px 12px 8px;min-height:18px}
.mw-pick{flex:1;min-height:240px;max-height:52vh;overflow:auto}
.mw-pick .ui-li .nm{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mw-pick .ui-li small{color:var(--ui-tx-3)}
`;

export function create(ctx) {
	const { $, esc, toast } = ctx;
	const now = () => MobExtra.parse(ctx.extra()), put = w => ctx.writeExtra(MobExtra.text({ ...now(), w }));
	const own = () => MobLook.isMade(ctx.sel());
	const units = new Map();   // mapa → unidade escolhida na tela (90 s pode ser mostrado como 1,5 min ou 90 s)
	const unitOf = ([m, , s]) => units.get(`${ctx.sel()}|${m}`) || (s >= 3600 && s % 1800 === 0 ? 3600 : s >= 60 && s % 30 === 0 ? 60 : 1);
	const here = () => String(MapRenderer.currentMap || '').replace(/\.gat$/i, '').replace(/^\d{3}#/, '');
	let shown = null;
	function rows() {
		const w = now().w, key = `${ctx.sel()}|${ctx.extra()}|${own()}|${ctx.busy()}`;
		if (key === shown) return;
		shown = key;
		const made = own(), maps = made ? w : (ctx.ficha()?.maps || []).slice().sort((a, b) => b[1] - a[1]), off = !made || ctx.busy() ? ' disabled' : '';
		$('.mw-list tbody').innerHTML = maps.map(x => {
			const name = `<td data-map="${esc(x[0])}">${esc(mapDisplay(x[0]))}<small>${esc(x[0])}</small></td>`;
			if (!made) return `<tr>${name}<td>${num(x[1])}</td><td class="ui-muted">do jogo</td><td></td></tr>`;
			const u = unitOf(x);
			return `<tr data-m="${esc(x[0])}">${name}<td><input class="ui-input" data-f="q" inputmode="numeric" value="${x[1]}"${off}></td><td><div class="t"><input class="ui-input" data-f="s" inputmode="decimal" value="${String(+(x[2] / u).toFixed(2)).replace('.', ',')}"${off}>
				<span class="ui-select"><select data-f="u"${off}>${UNITS.map(([n, t]) => `<option value="${n}"${n === u ? ' selected' : ''}>${t}</option>`).join('')}</select></span></div></td><td class="r"><button class="ui-iconbtn" data-del title="Não nasce mais aqui"${off}>✕</button></td></tr>`;
		}).join('') || `<tr><td colspan="4" class="ui-muted">${made ? 'Ele ainda não nasce em nenhum mapa: só aparece se você invocar.' : 'Não nasce sozinho em mapa: é invocado, de evento ou de instância.'}</td></tr>`;
	}
	function paint() {
		if (!ctx.visible('mapas')) return;
		const f = ctx.ficha(), made = own(), off = f?.nv === 2, draft = f?.nv === 3;
		for (const b of $('.mw').querySelectorAll('[data-a]')) b.disabled = ctx.busy() || !f || (['add', 'here'].includes(b.dataset.a) ? !made : b.dataset.a === 'call' ? off || draft : !f.iv);
		$('.mw [data-a=call]').title = draft ? 'Rascunho ainda não existe no jogo: clique em Criar monstro… antes, ou teste no Campo de Treino (aba Atributos)' : 'Põe um do seu lado, no mapa em que você está, com o que já foi salvo. Não renasce';
		$('.mw-now .n').textContent = String(f?.iv || 0);
		const mvp = ctx.type() === 2, on = now().c, over = f?.rl || [];
		for (const c of $('.mw').querySelectorAll('[data-c]')) {
			c.checked = made && on.includes(c.dataset.c);
			c.disabled = ctx.busy() || !f || !made || (MobExtra.WHERE[c.dataset.c][1] && !mvp);
		}
		$('.mw-ch').textContent = !f ? '\u00a0' : !made ? 'Os monstros do jogo já contam onde devem.' : !on ? 'Em lugar nenhum: bom para testar.' : !mvp ? 'Caçadas e Bossnia são só para MVP.' : on.includes('c') && !f.cd ? 'Sem carta nos drops salvos: as caçadas não sorteiam ele.' : '\u00a0';
		$('.mw-hint').textContent = over.length && made && f.nv !== 2 ? `O admin das Caçadas está por cima do tempo daqui: ${over.map(([m, min, off]) => `${mapDisplay(m)} ${off ? 'desligado' : `(${MobExtra.span(min * 60)})`}`).join(', ')}.` : !f ? '\u00a0' : !made ? 'Aqui só leitura. Para mudar onde ele nasce, vá até o mapa e abra Monstros do mapa (Esc).' : off ? 'Desativado: não nasce em mapa nenhum até você reativar.' : draft ? 'Rascunho: os mapas ficam guardados e passam a valer em Criar monstro….' : 'Vale ao Salvar, sem reiniciar. Ele nasce em qualquer ponto do mapa.';
		rows();
	}
	function add(map) {
		const w = now().w;
		if (w.some(x => x[0] === map)) { toast(`Ele já nasce em ${mapDisplay(map)}.`, 'warn'); return false; }
		const mvp = ctx.type() === 2;
		put([...w, [map, mvp ? 1 : 10, mvp ? 3600 : 30]]);
		paint();
		return true;
	}
	function choose() {
		const all = new Map();   // mapa → [nível médio dos monstros, quantos]
		for (const m of ctx.mobs()) if (!m.made) for (const [map, q] of m.maps) { const a = all.get(map) || [0, 0]; a[0] += m.lv * q; a[1] += q; all.set(map, a); }
		const list = [...all].map(([map, [sum, q]]) => ({ map, name: mapDisplay(map), lv: Math.round(sum / q), q })).sort((a, b) => a.lv - b.lv || a.name.localeCompare(b.name, 'pt-BR'));
		const box = ctx.dialog(`<h3>Em que mapa ele nasce?</h3><input class="mw-q" data-ui-search placeholder="Nome ou código do mapa"><div class="ui-panel ui-list mw-pick"></div><p class="hint">Cidade e outros mapas sem monstros não estão na lista: digite o código exato (ex.: prontera).</p>
			<div class="acts"><span class="grow"></span><button class="ui-btn ghost" data-a="no">Fechar</button></div>`, 'sm');
		const q = box.querySelector('.mw-q'), out = box.querySelector('.mw-pick');
		const draw = () => {
			const t = lower(q.value.trim()), hit = list.filter(m => !t || m.map.includes(t) || lower(m.name).includes(t));
			out.innerHTML = (/^[a-z0-9_-]{3,11}$/.test(t) && !all.has(t) ? `<div class="ui-li" data-m="${esc(t)}"><span class="nm">${esc(mapDisplay(t))}</span><small>usar o código ${esc(t)}</small></div>` : '')
				+ (hit.slice(0, 400).map(m => `<div class="ui-li" data-m="${esc(m.map)}"><span class="nm" title="${esc(m.map)}">${esc(m.name)}</span><small>${esc(m.map)} · nível médio ${m.lv} · ${num(m.q)} monstros</small></div>`).join('') || '<div class="ui-empty">Nenhum mapa com esse nome.</div>');
			out.scrollTop = 0;
		};
		draw();
		q.addEventListener('input', draw);
		q.focus({ preventScroll: true });
		box.addEventListener('click', e => { const m = e.target.closest('[data-m]')?.dataset.m; if (e.target.closest('[data-a]') || (m && add(m))) ctx.closeDialog(); });
	}
	const pane = $('.mw');
	pane.addEventListener('change', e => {
		const c = e.target.dataset.c;
		if (c) { const o = now(); ctx.writeExtra(MobExtra.text({ ...o, c: o.c.replace(c, '') + (e.target.checked ? c : '') })); paint(); return; }
		const tr = e.target.closest('tr[data-m]'), map = tr?.dataset.m;
		if (!map) return;
		const get = f => Number(String(tr.querySelector(`[data-f=${f}]`).value).replace(/\./g, '').replace(',', '.')) || 0, u = get('u');
		units.set(`${ctx.sel()}|${map}`, u);
		if (get('q') > 200) toast('São no máximo 200 por mapa.', 'warn');
		else if (get('s') * u > 604800) toast('O tempo para voltar é de no máximo 7 dias.', 'warn');
		put(now().w.map(x => (x[0] === map ? [map, Math.max(1, Math.min(200, Math.round(get('q')))), Math.max(1, Math.min(604800, Math.round(get('s') * u)))] : x)));
		shown = null;
		paint();
	});
	pane.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('.ui-input')) e.target.blur(); });
	pane.addEventListener('click', e => {
		const a = e.target.closest('[data-a]')?.dataset.a, del = e.target.closest('[data-del]')?.closest('tr').dataset.m;
		if (del) { put(now().w.filter(x => x[0] !== del)); paint(); }
		else if (a === 'add') choose();
		else if (a === 'here') { if (here()) add(here()); }
		else if (a === 'call') ctx.step(`invocar ${ctx.sel()}`, `${ctx.nameOf(ctx.sel())} está do seu lado.`);
		else if (a === 'gone') ctx.step(`tirar ${ctx.sel()}`, 'Os invocados saíram do mapa.');
	});
	MapTooltip.delegate(pane, '[data-map]', el => el.dataset.map);
	return { paint, forget() { shown = null; } };
}
export default { HTML, CSS, create };
