/**
 * MobBossPane — aba Chefe e fases do Editor de monstros (#1051, DEC-44).
 *
 * - Tipo: comum, chefe ou MVP. Só monstro criado; nos do jogo o progresso conta pelo original (DEC-42).
 *   "Pôr o básico de MVP" leva ao rascunho dos Atributos as imunidades e uma EXP de MVP; o prêmio é na aba Drops.
 * - Fases: até 5, da maior % de HP para a menor. Ao chegar nela, ele muda de força, tamanho e efeitos, fala e chama capangas. Vale para todo monstro.
 */
import MobAttrPane from './MobAttrPane.js';
import MobFx from './MobFx.js';
import MobLuta, { TYPES, sayPhase } from './MobLuta.js';
import { pickMobs, words } from './MobSkillPane.js';

const MAX = 5;
const NUMS = [['atk', 'Ataque', 1, 1000, 'Ataque físico e mágico, em % do normal dele'], ['def', 'Defesa', 0, 1000, 'DEF e MDEF, em % do normal dele'], ['walk', 'Andar', 25, 400, 'Velocidade ao andar: 200% = duas vezes mais rápido'], ['aspd', 'Golpes', 25, 400, 'Velocidade de ataque: 200% = o dobro de golpes'], ['size', 'Tamanho', 0, 400, 'Tamanho do desenho. 0 = não muda']];
export const HTML = `<div class="pane mb" data-p="boss" hidden><div class="col">
	<div class="ui-card"><h3 class="ui-sec">Tipo</h3><div class="ui-card-body mb-type"><div class="ui-seg">${TYPES.map((t, i) => `<button data-t="${i}">${t[0].toUpperCase()}${t.slice(1)}</button>`).join('')}</div>
		<span class="hint mb-th">&nbsp;</span><button class="ui-btn sm" data-a="basic" title="Imune a efeitos negativos e a empurrão, vê escondidos e dá EXP de MVP. Vai para o rascunho da aba Atributos">Pôr o básico de MVP</button></div></div>
	<div class="ui-card mb-ph"><h3 class="ui-sec">Fases por HP<span class="grow"></span><span class="hint mb-n"></span><button class="ui-btn sm" data-a="add">+ Fase</button></h3><div class="mb-list"></div></div></div></div>`;
export const CSS = `${MobFx.CSS}
.mb .ui-card{flex:none}
.mb .ui-sec .ui-btn{text-transform:none;letter-spacing:0;margin-left:8px}
.mb .ui-card-body.mb-type{display:flex;flex-direction:row;align-items:center;gap:12px}
.mb-type .hint{flex:1;min-width:0}.mb-type .ui-seg,.mb-type .ui-btn{flex:none}
.mb .ui-card.mb-ph{flex:1;min-height:0;display:flex;flex-direction:column}
.mb-n{text-transform:none;letter-spacing:0;font-weight:400}
.mb-list{flex:1;min-height:0;overflow:auto;padding:10px 12px;display:flex;flex-direction:column;gap:10px}
.mb-f{flex:none;border:1px solid var(--ui-line);border-radius:var(--ui-r-md);background:var(--ui-panel);padding:8px 10px;display:flex;flex-direction:column;gap:8px}
.mb-f .top{display:flex;align-items:center;gap:8px}
.mb-f .top b{flex:1;min-width:0;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mb-f .ui-input{width:60px;text-align:right;box-sizing:border-box}
.mb-nums{display:grid;grid-template-columns:repeat(5,1fr);gap:8px}
.mb-nums label{display:flex;flex-direction:column;gap:3px;color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 1px)}
.mb-nums .ui-input{width:100%}
.mb-more{display:grid;grid-template-columns:auto minmax(0,1fr) auto minmax(0,1fr);gap:8px 10px;align-items:center}
.mb-more>span{color:var(--ui-tx-2)}
.mb-more .v{display:flex;gap:6px;align-items:center;min-width:0}
.mb-more .v em{font-style:normal;flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mb-more .say{grid-column:2/5}.mb-more .say .ui-input{width:100%;text-align:left}
`;

export function create(ctx) {
	const { $, $$, esc, toast } = ctx;
	let shown = null;
	const native = () => ctx.ficha()?.lu0 || '-', luta = () => MobLuta.parse(ctx.luta());
	const put = change => { const l = luta(); change(l); ctx.writeLuta(MobLuta.text(l, native())); };
	/** Tipo do modelo: o que ele é sem a escolha daqui. */
	const own = () => !!ctx.ficha()?.nv, type = () => { const t = luta().t; return t >= 0 ? t : ctx.ficha().ct; };
	function paint() {
		if (!ctx.visible('boss')) return;
		const f = ctx.ficha(), off = ctx.busy() || !f;
		const t = f ? type() : 0, l = luta(), key = `${ctx.sel()}|${ctx.luta()}|${off}|${t}|${f?.dh}`;
		if (key === shown) return;
		shown = key;
		for (const b of $$('.mb-type [data-t]')) { b.classList.toggle('on', Number(b.dataset.t) === t); b.disabled = off || !own(); }
		$('.mb [data-a=basic]').disabled = off || !own() || t !== 2;
		$('.mb-th').textContent = !f ? '\u00a0' : !own() ? 'Os monstros do jogo não mudam de tipo. Para isso, use Copiar este…' : t === 2 ? 'Tem prêmio (aba Drops), EXP de MVP e lápide.' : t === 1 ? 'Aparece como chefe, sem prêmio de MVP.' : 'Monstro como os outros.';
		$('.mb [data-a=add]').disabled = off || l.f.length >= MAX;
		$('.mb-n').textContent = `${l.f.length} de ${MAX}`;
		const box = $('.mb-list'), top = box.scrollTop, d = off ? ' disabled' : '';
		box.innerHTML = l.f.map((p, i) => `<div class="mb-f" data-i="${i}"><div class="top"><span>Com</span><input class="ui-input" data-f="hp" data-min="1" data-max="99" value="${p.hp}" inputmode="numeric"${d}><span>% de HP</span><b title="${esc(sayPhase(p, words))}">${esc(sayPhase(p, words).replace(/^[^:]+: /, ''))}</b><button class="ui-iconbtn" data-del title="Tirar esta fase"${d}>✕</button></div>
			<div class="mb-nums">${NUMS.map(([k, n, lo, hi, tip]) => `<label title="${tip}">${n} (%)<input class="ui-input" data-f="${k}" data-min="${lo}" data-max="${hi}" value="${p[k]}" inputmode="numeric"${d}></label>`).join('')}</div>
			<div class="mb-more"><span>Efeitos</span><div class="v"><em title="${esc(p.fx.map(MobFx.nameOf).join(', '))}">${esc(p.fx.length ? MobFx.text(p.fx) : 'não muda')}</em><button class="ui-btn sm" data-a="fx"${d}>Escolher…</button></div>
				<span>Capangas</span><div class="v"><em title="${esc(p.who.map(words.mob).join(', '))}">${esc(p.who.map(words.mob).join(', ') || 'nenhum')}</em><input class="ui-input" data-f="many" data-min="1" data-max="20" value="${p.many}" title="Quantos ele chama"${p.who.length ? d : ' disabled'}><button class="ui-btn sm" data-a="who"${d}>Escolher…</button></div>
				<span>Fala</span><div class="say"><input class="ui-input" data-f="talk" maxlength="120" placeholder="O que ele diz ao entrar nesta fase" value="${esc(p.talk)}"${d}></div></div></div>`).join('')
			|| '<div class="ui-empty">Sem fases: ele luta igual do começo ao fim. Uma fase muda o monstro quando o HP dele chega na porcentagem escolhida.</div>';
		box.scrollTop = top;
	}
	const phase = (i, change) => { put(l => { change(l.f[i], l); l.f.sort((a, b) => b.hp - a.hp); }); paint(); };
	const pane = $('.mb');
	pane.addEventListener('click', e => {
		const t = e.target.closest('[data-t]')?.dataset.t, a = e.target.closest('[data-a]')?.dataset.a, i = Number(e.target.closest('[data-i]')?.dataset.i);
		if (t !== undefined) { put(l => { l.t = Number(t); }); paint(); if (Number(t) === 2) toast('Agora ele pode ter prêmio de MVP (aba Drops). As imunidades e a EXP de MVP estão em "Pôr o básico de MVP".', 'ok'); }
		else if (a === 'basic') {
			const v = { ...ctx.ficha().o, ...MobAttrPane.parse(ctx.attrs()) };
			ctx.writeAttrs(MobAttrPane.text(ctx.ficha().o, { ...v, mo: v.mo | 1 << 5 | 1 << 9 | 1 << 10, xm: v.xm || Math.round(v.xb / 2) }));
			toast('Imunidades e EXP de MVP no rascunho: confira na aba Atributos e salve.', 'ok');
		} else if (a === 'add') { put(l => { const hp = [50, 25, 75, 10, 90].find(n => !l.f.some(f => f.hp === n)) || 5; l.f.push({ hp, atk: 150, def: 100, walk: 100, aspd: 100, fx: [], size: 0, talk: '', who: [], many: 2 }); l.f.sort((x, y) => y.hp - x.hp); }); paint(); }
		else if (a === 'fx') MobFx.open(ctx, { title: 'Efeitos desta fase', chosen: luta().f[i].fx, done: ids => phase(i, f => { f.fx = ids; }) });
		else if (a === 'who') pickMobs(ctx, 'Quem ele chama nesta fase?', luta().f[i].who, ids => phase(i, f => { f.who = ids; f.many = Math.max(f.many, ids.length); }));
		else if (e.target.closest('[data-del]')) { put(l => { l.f.splice(i, 1); }); paint(); }
	});
	pane.addEventListener('change', e => {
		const k = e.target.dataset.f, i = Number(e.target.closest('[data-i]')?.dataset.i);
		if (!k) return;
		if (k === 'talk') { phase(i, f => { f.talk = e.target.value.trim().replace(/^@+/, ''); }); return; }
		let n = Math.max(Number(e.target.dataset.min), Math.min(Number(e.target.dataset.max), Math.round(Number(e.target.value.replace(',', '.')) || 0)));
		if (k === 'size' && n > 0 && n < 30) n = 30;
		if (k === 'hp' && luta().f.some((f, j) => j !== i && f.hp === n)) { toast(`Já existe uma fase em ${n}%.`, 'warn'); shown = null; paint(); return; }
		phase(i, f => { f[k] = n; });
		shown = null;
		paint();
	});
	pane.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('.ui-input')) e.target.blur(); });
	return { paint, type: () => (ctx.ficha() ? type() : 0) };
}
export default { HTML, CSS, create };
