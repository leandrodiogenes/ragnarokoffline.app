/**
 * NpcModelos — os formulários curtos do Editor de NPCs (#1211): loja, teleporte, curandeiro. E o campo do script livre (#1212).
 *   const m = create(ctx); m.paint(typing);   // dentro de um elemento com o HTML daqui; a CSS da janela soma CSS
 *   ctx: { box, npc(), change(fn, typing), busy(), here(), pickItems({ title, taken, done }) }
 * Cada formulário mexe em npc.shop, npc.goes, npc.heal ou npc.script (NpcTexto). Linha nova entra no fim da lista.
 */
import ItemMeta from 'UI/Components/ItemMeta/ItemMeta.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import UiTheme from 'UI/Components/UiTheme/UiTheme.js';
import CodeArea from 'UI/Components/UiTheme/CodeArea.js';
import { nameOf } from 'UI/Components/ItemEditor/ItemPicker.js';
import { GOES, SHOP, ZENY } from './NpcTexto.js';

/** Bênçãos: a chave é a do servidor (BUFFS no npcedit.cpp). */
export const BUFFS = [['bless', 'Blessing 10'], ['agi', 'Increase AGI 10'], ['kyrie', 'Kyrie Eleison 10'], ['magni', 'Magnificat 5'], ['gloria', 'Gloria 5'], ['impo', 'Impositio Manus 5'], ['angelus', 'Angelus 10'], ['assum', 'Assumptio 5'], ['aspd', 'Awakening Potion']];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const num = n => Number(n || 0).toLocaleString('pt-BR');
const slotItem = id => ({ ITID: id, IsIdentified: 1 });
/** O preço de venda no NPC é metade do de compra. Dá lucro revender quando o preço com o maior desconto (25%) fica abaixo da venda com Overcharge (+24%). */
const sells = id => ItemMeta.sellPrice(slotItem(id)) || 0;
const cheap = x => x.price > 0 && x.price * 0.75 < sells(x.id) * 1.24;

export const COMMANDS = [['mes', 'mes "texto";', 'uma linha na caixa de conversa'], ['next', 'next;', 'botão para continuar'], ['close', 'close;', 'fecha e termina'], ['close2', 'close2;', 'fecha e continua o script'], ['select', 'select("Sim","Não")', 'pergunta; devolve 1, 2...'],
	['getitem', 'getitem 501,1;', 'dá um item'], ['delitem', 'delitem 501,1;', 'tira um item'], ['countitem', 'countitem(501)', 'quantos ele tem'], ['checkweight', 'checkweight(501,1)', 'cabe na mochila?'], ['warp', 'warp "prontera",156,180;', 'leva para um mapa'],
	['percentheal', 'percentheal 100,100;', 'cura HP e SP em %'], ['sc_start', 'sc_start SC_BLESSING,600000,10;', 'dá um efeito, em ms'], ['npctalk', 'npctalk "texto";', 'balão de fala, também no chat'], ['npcpose', 'npcpose 3,2;', 'toca uma animação (número, segundos)'], ['emotion', 'emotion ET_SMILE;', 'emote do NPC'],
	['cutin', 'cutin "kafra_01",2;', 'arte de canto (255 tira)'], ['dispbottom', 'dispbottom "@@event janela Alquimia";', 'abre uma janela pelo nome'], ['callshop', 'callshop "nome",0;', 'abre uma loja'], ['rand', 'rand(1,100)', 'sorteia um número'], ['end', 'end;', 'termina'],
	['if', 'if (Zeny < 1000) {\n}', 'condição'], ['strcharinfo', 'strcharinfo(0)', 'nome do jogador']].map(([label, apply, info]) => ({ label, apply, detail: apply.split('\n')[0], info, type: 'bonus' }));

export const CSS = `
.nm-p{flex:1;min-height:0;display:flex;flex-direction:column;gap:var(--ui-gap)}.nm-p[hidden]{display:none}
.nm-l{flex:1;min-height:0;overflow:hidden scroll;border:1px solid var(--ui-line);border-radius:var(--ui-r-sm);background:var(--ui-well);position:relative}
.nm-r{display:grid;gap:8px;align-items:center;min-height:44px;padding:2px 8px;box-sizing:border-box}.nm-r+.nm-r{border-top:1px solid var(--ui-line)}
.nm-shop .nm-r{grid-template-columns:36px minmax(0,1fr) 150px 130px 30px}.nm-goes .nm-r{grid-template-columns:minmax(120px,1.3fr) minmax(100px,1fr) 56px 56px 118px 104px 30px}
.nm-r .ui-input{width:100%;min-width:0;box-sizing:border-box}.nm-r .nb{text-align:right;font-variant-numeric:tabular-nums}.nm-r b{font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.nm-r small{color:var(--ui-tx-3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.nm-r small.warn{color:var(--ui-warn)}
.nm-buffs{display:flex;flex-wrap:wrap;gap:6px}.nm-heal .n{width:120px;text-align:right}.nm-heal .n.s{width:60px}
.nm-code{flex:1;min-height:0;display:flex}.nm-code>*{flex:1;min-width:0;min-height:0}
`;
export const HTML = `
<div class="nm-p nm-shop" data-m="loja"><div class="ne-bar"><button class="ui-btn pri" data-add>Adicionar itens…</button><label class="ui-switch" title="Desligado: o jogador também vende os itens dele nesta loja"><input type="checkbox" data-only><i></i>Não compra do jogador</label><span class="hint ne-sum" data-info></span></div><div class="nm-l"></div></div>
<div class="nm-p nm-goes" data-m="teleporte"><div class="ne-bar"><button class="ui-btn pri" data-go>+ Destino</button><span class="hint ne-sum">Preço vazio é de graça. “Onde estou” copia o seu mapa e posição.</span></div><div class="nm-l"></div></div>
<div class="nm-p nm-heal" data-m="curandeiro"><div class="ln"><span>Preço</span><div><input class="ui-input n" data-fee data-ui-num placeholder="0"><span class="hint">zeny. Com 0 ele atende na hora, sem perguntar.</span></div></div>
	<div class="ln"><span>Cura</span><div><label class="ui-switch"><input type="checkbox" data-heals><i></i>Enche o HP e o SP</label></div></div>
	<div class="ln"><span>Bênçãos</span><div class="nm-buffs">${BUFFS.map(([k, t]) => `<button class="ui-chip" data-buff="${k}">${t}</button>`).join('')}</div></div>
	<div class="ln"><span>Duram</span><div><input class="ui-input n s" data-min inputmode="numeric" maxlength="3"><span class="hint">minutos (até 240)</span></div></div></div>
<div class="nm-p" data-m="script"><span class="hint">Script do rAthena, sem as chaves de fora. Salvar confere antes: com erro, o NPC que está no jogo continua funcionando.</span><div class="nm-code"></div></div>`;

export function create(ctx) {
	const { box } = ctx, q = s => box.querySelector(s), shop = q('.nm-shop .nm-l'), goes = q('.nm-goes .nm-l');
	let code = null, shopFor = '', goesFor = '';
	const digits = (el, max) => Math.min(max, Number(String(el.value).replace(/\D/g, '')) || 0);
	const mask = el => { for (const i of el.querySelectorAll('[data-zeny]')) UiTheme.numMask(i, { min: 0, max: ZENY }); };
	const note = x => (cheap(x) ? 'Dá lucro revender' : sells(x.id) ? `Revenda: ${num(sells(x.id))}` : 'Sem revenda');

	function paintShop(n) {
		const list = n.shop.items, key = list.map(x => x.id).join();
		q('[data-only]').checked = n.shop.only;
		q('[data-info]').textContent = list.length ? `${list.length} de ${SHOP} itens` : '';
		if (key !== shopFor || !shop.childElementCount) {
			shopFor = key;
			shop.innerHTML = list.map((x, i) => `<div class="nm-r"><span data-slot="${x.id}"></span><b title="${esc(nameOf(x.id))}">${esc(nameOf(x.id))}</b><small></small><input class="ui-input nb" data-price="${i}" data-zeny title="Preço em zeny"><button class="ui-iconbtn" data-cut="${i}" title="Tirar">×</button></div>`).join('') || '<div class="ne-none">Nada à venda ainda.</div>';
			for (const s of shop.querySelectorAll('[data-slot]')) s.replaceWith(ItemSlot.create(slotItem(Number(s.dataset.slot))));
			list.forEach((x, i) => { shop.querySelector(`[data-price="${i}"]`).value = x.price || ''; });
			mask(shop);
		}
		list.forEach((x, i) => { const s = shop.querySelector(`[data-price="${i}"]`).parentElement.querySelector('small'), t = note(x); if (s.textContent !== t) s.textContent = t; s.classList.toggle('warn', cheap(x)); });
	}
	function paintGoes(n, typing) {
		const key = JSON.stringify(n.goes);
		if ((typing && goes.contains(typing)) || (key === goesFor && goes.childElementCount)) { goesFor = key; return; }
		goesFor = key;
		goes.innerHTML = n.goes.map((g, i) => `<div class="nm-r"><input class="ui-input" data-gk="${i}.name" maxlength="40" placeholder="Nome para o jogador" value="${esc(g.name)}"><input class="ui-input" data-gk="${i}.map" maxlength="11" placeholder="Mapa" value="${esc(g.map)}"><input class="ui-input nb" data-gk="${i}.x" inputmode="numeric" maxlength="3" placeholder="X" value="${g.x || ''}"><input class="ui-input nb" data-gk="${i}.y" inputmode="numeric" maxlength="3" placeholder="Y" value="${g.y || ''}"><input class="ui-input nb" data-gk="${i}.price" data-zeny placeholder="De graça" title="Preço em zeny" value="${g.price || ''}"><button class="ui-btn sm" data-here="${i}">Onde estou</button><button class="ui-iconbtn" data-gcut="${i}" title="Tirar">×</button></div>`).join('') || '<div class="ne-none">Nenhum destino ainda.</div>';
		mask(goes);
	}
	function paint(typing = null) {
		const n = ctx.npc(), kind = n?.kind;
		for (const p of box.querySelectorAll('[data-m]')) p.hidden = p.dataset.m !== kind;
		if (!n) return;
		if (kind === 'loja') paintShop(n);
		else if (kind === 'teleporte') paintGoes(n, typing);
		else if (kind === 'curandeiro') {
			const h = n.heal;
			if (q('[data-fee]') !== typing) q('[data-fee]').value = h.fee || '';
			if (q('[data-min]') !== typing) q('[data-min]').value = h.minutes || '';
			q('[data-heals]').checked = h.heals;
			for (const b of box.querySelectorAll('[data-buff]')) b.classList.toggle('on', h.buffs.includes(b.dataset.buff));
		} else if (kind === 'script') {
			code ||= CodeArea.attach(q('.nm-code'), { value: n.script, lang: 'rathena', placeholder: 'mes "[Nome]";\nmes "Olá!";\nclose;', completions: () => COMMANDS, onChange: text => { code.markError(0); ctx.change(x => { x.script = text; }, q('.nm-code')); } });
			if (code.value !== n.script) code.set(n.script);
			code.setDisabled(ctx.busy());
		}
		for (const el of box.querySelectorAll('button,input')) if (el.closest('[data-m]').dataset.m === kind) el.disabled = ctx.busy();
		q('[data-go]').disabled = ctx.busy() || n.goes.length >= GOES;
	}
	/** "Linha 3: ..." do servidor: marca a linha. */
	function scriptError(text) { const at = Number(/^Linha (\d+)/.exec(text || '')?.[1]); if (code && at) { code.markError(at); code.selectLine(at); } }

	UiTheme.numMask(q('[data-fee]'), { min: 0, max: ZENY });
	box.addEventListener('input', e => {
		const d = e.target.dataset, el = e.target;
		if (d.price !== undefined) ctx.change(n => { n.shop.items[d.price].price = digits(el, ZENY); }, el);
		else if (d.gk) { const [i, k] = d.gk.split('.'); ctx.change(n => { n.goes[i][k] = k === 'name' ? el.value : k === 'map' ? el.value.trim().replace(/[^\w-]/g, '') : digits(el, k === 'price' ? ZENY : 9999); }, el); }
		else if ('fee' in d) ctx.change(n => { n.heal.fee = digits(el, ZENY); }, el);
		else if ('min' in d) ctx.change(n => { n.heal.minutes = digits(el, 240); }, el);
	});
	box.addEventListener('change', e => {
		if ('only' in e.target.dataset) ctx.change(n => { n.shop.only = e.target.checked; });
		else if ('heals' in e.target.dataset) ctx.change(n => { n.heal.heals = e.target.checked; });
	});
	box.addEventListener('click', e => {
		const d = e.target.closest('button')?.dataset;
		if (!d) return;
		if ('add' in d) ctx.pickItems({ title: 'O que a loja vende?', taken: id => (ctx.npc().shop.items.some(x => x.id === id) ? 'já está à venda' : ''), done: ids => ctx.change(n => { for (const id of ids) if (n.shop.items.length < SHOP) n.shop.items.push({ id, price: Math.max(1, sells(id) * 2) }); }) });
		else if (d.cut !== undefined) ctx.change(n => { n.shop.items.splice(d.cut, 1); });
		else if ('go' in d) { ctx.change(n => { const h = ctx.here(); n.goes.push({ price: 0, name: '', map: h?.map || '', x: h?.x || 0, y: h?.y || 0 }); }); goes.scrollTop = goes.scrollHeight; goes.querySelector('.nm-r:last-child input')?.focus({ preventScroll: true }); }
		else if (d.here) { const h = ctx.here(); if (h) ctx.change(n => { Object.assign(n.goes[d.here], { map: h.map, x: h.x, y: h.y }); }); }
		else if (d.gcut) ctx.change(n => { n.goes.splice(d.gcut, 1); });
		else if (d.buff) ctx.change(n => { const at = n.heal.buffs.indexOf(d.buff); if (at < 0) n.heal.buffs.push(d.buff); else n.heal.buffs.splice(at, 1); });
	});
	return { paint, scriptError };
}
