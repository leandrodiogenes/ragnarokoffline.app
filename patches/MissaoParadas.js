/**
 * Quando a missão do Grupo para (#1819): as três opções (tempo, quedas e item), o menu do item e a conversa com o servidor, num lugar só.
 * Usam: o formulário e o detalhe da missão (GrupoTelas.js) e a pergunta ao sair de um morador (GrupoWidget.js).
 *
 *   F = { seg: { on, n }, qd: { on, n }, item: { on, id, n } }    n de `seg` em minutos; `on` false = sem esse limite
 *   linhas(F, figura)       HTML das três linhas (data-g-liga, data-g-num, data-g-campo, data-g="item"); figura(id) = HTML do ícone
 *   passo(F, k, d)          botões − e +;  campo(F, k, texto): o que foi digitado
 *   menuItem(e, { F, mapa, juntou, onde, pronto })   escolher o item: drops do mapa, o que a equipe já juntou ou pelo ID
 *   bloco(F, { mapa, juntou })   o mesmo num elemento pronto, para o `corpo` do winConfirm / gameConfirm; mexe em F
 *   texto(F)                "<segundos>;<quedas>;<item>;<n>", como o missao.hpp lê;  falta(F): por que não dá para mandar ('' = dá)
 *   deSpec(s, base)         F de uma especificação lida; `base` dá os números das opções desligadas
 * Instalado por scripts/mochila/grupo.py em UI/Components/GrupoWidget/.
 */
import DB from 'DB/DBManager.js';
import PopupMenu from 'UI/Components/PopupMenu/PopupMenu.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import { itemName } from 'UI/Components/ItemTooltip/ItemTooltip.js';
import WorldData from 'UI/Components/Tooltips/WorldData.js';

const MAX = { seg: 14400, qd: 50, item: 30000 }, PASSO = { seg: 10, qd: 1, item: 10 };
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const nomeDe = id => (id ? itemName(id) || `Item #${id}` : 'Escolher item');

const num = (F, k, suf = '') => { const no = F[k].on ? '' : 'disabled'; return `<span class="ui-num ${F[k].on ? '' : 'off'}"><button data-g-num="${k}" data-d="-1" ${no}>−</button><input type="text" inputmode="numeric" value="${F[k].n}" data-g-campo="${k}" ${no}>${suf ? `<span class="suf">${suf}</span>` : ''}<button data-g-num="${k}" data-d="1" ${no}>+</button></span>`; };
const chave = (F, k, t) => `<label class="ui-switch"><input type="checkbox" data-g-liga="${k}" ${F[k].on ? 'checked' : ''}><i></i>${t}</label>`;
export const linhas = (F, figura) => `<div class="mi-linha">${chave(F, 'seg', 'Depois de')}${num(F, 'seg', 'min')}</div><div class="mi-linha">${chave(F, 'qd', 'Se passar de')}${num(F, 'qd', 'quedas')}</div>
	<div class="mi-linha">${chave(F, 'item', 'Ao juntar')}${num(F, 'item')}<button class="ui-btn mi-item" data-g="item" ${F.item.on ? '' : 'disabled'}>${F.item.id ? figura(F.item.id) : ''}<span>${esc(nomeDe(F.item.id))}</span> ▾</button></div>`;

export const passo = (F, k, d) => { F[k].n = Math.min(MAX[k], Math.max(1, F[k].n + PASSO[k] * d)); };
export const campo = (F, k, t) => { F[k].n = Math.max(1, Math.min(MAX[k], parseInt(String(t).replace(/\D/g, ''), 10) || 1)); };
export const texto = F => [F.seg.on ? F.seg.n * 60 : 0, F.qd.on ? F.qd.n : -1, F.item.on ? F.item.id : 0, F.item.on ? F.item.n : 0].join(';');
export const falta = F => (F.item.on && !F.item.id ? 'Escolha o item que encerra a missão.' : '');
export const deSpec = (s, base) => ({ seg: { on: s.seg > 0, n: s.seg > 0 ? Math.max(1, Math.round(s.seg / 60)) : base.seg.n }, qd: { on: s.qd >= 0, n: s.qd >= 0 ? s.qd : base.qd.n }, item: { on: s.item > 0, id: s.item, n: s.n || 100 } });

/** `juntou` = [[item, quantidade], ...] que a equipe já pegou nesta missão. */
export function menuItem(e, { F, mapa = '', juntou = [], onde, pronto }) {
	const ids = [...new Set([...juntou.map(x => x[0]), ...(mapa ? WorldData.mapPeek(mapa)?.drops || [] : []).map(x => x[0])])], tem = new Map(juntou);
	PopupMenu.open(e.clientX, e.clientY, [{ title: 'Parar ao juntar' },
		...ids.map(id => ({ label: nomeDe(id), item: id, checked: F.item.id === id, note: tem.has(id) ? `já tem ${Number(tem.get(id)).toLocaleString('pt-BR')}` : '', action: () => { F.item.id = id; pronto(); } })),
		!ids.length && { label: mapa ? 'Os drops deste mapa ainda não chegaram' : 'Escolha um mapa para ver os drops, ou digite o ID', disabled: true }, '-',
		{ label: 'Pelo ID do item…', icon: '#', action: () => pedeId(onde, id => { F.item.id = id; pronto(); }) }], { search: ids.length > 8, max: 420 });
}

let pedindo = null;   // { d, fim }: o Esc fecha só ela, e não a pergunta que está embaixo (por isso vai na frente da fila)
(globalThis.__escapeLayers ||= []).unshift({ isOpen: () => !!pedindo?.d.isConnected, close: () => pedindo.fim(false) });
function pedeId(onde, pronto) {
	const d = document.createElement('div');
	d.className = 'ui-dialog';
	d.innerHTML = '<div class="box"><h3>Item que encerra a missão</h3><p class="nota">O ID aparece no tooltip do item.</p><p><input class="ui-input" type="number" min="1" style="width:100%"></p><div class="acts"><button class="ui-btn ghost">Cancelar</button><button class="ui-btn pri">Escolher</button></div></div>';
	if (getComputedStyle(onde).position === 'static') onde.style.position = 'relative';
	onde.append(d);
	const i = d.querySelector('input'), nota = d.querySelector('.nota'), [nao, sim] = d.querySelectorAll('button');
	const fim = ok => {
		const id = +i.value;
		if (ok && !DB.getItemInfo?.(id)?.identifiedDisplayName) { nota.textContent = 'Não achei um item com esse ID.'; nota.classList.add('ruim'); return; }
		pedindo = null;
		d.remove();
		if (ok) pronto(id);
	};
	pedindo = { d, fim };
	i.focus({ preventScroll: true });
	nao.onclick = () => fim(false);
	sim.onclick = () => fim(true);
	i.addEventListener('keydown', ev => { ev.stopPropagation(); if (ev.key === 'Enter') fim(true); });
}

const CSS = `.mp{display:flex;flex-direction:column;gap:6px;padding:0 14px 10px}
.mp .mi-linha{display:flex;align-items:center;gap:8px;min-height:var(--ui-h);white-space:nowrap}
.mp .ui-switch{width:124px;flex:none}
.mp .ui-num{flex:none;font-variant-numeric:tabular-nums}
.mp .ui-num input{width:52px}
.mp .ui-num.off{opacity:.45}
.mp .mi-item{flex:1;min-width:0;gap:6px;justify-content:flex-start;padding:0 8px}
.mp .mi-item > span:last-of-type{flex:1;min-width:0;text-align:left;overflow:hidden;text-overflow:ellipsis}
.mp .mi-item .islot{flex:none;width:24px;height:24px;border:0;background:none}`;
export function bloco(F, { mapa = '', juntou = [] } = {}) {
	if (mapa) WorldData.mapDetail(mapa, () => true);   // os drops já ficam prontos para o menu
	const el = document.createElement('div');
	el.className = 'mp';
	el.innerHTML = `<style>${CSS}</style>${linhas(F, () => '')}`;
	const botao = el.querySelector('.mi-item'), nome = botao.querySelector('span'), slot = document.createElement('span');
	// muda no lugar, sem refazer o HTML: o clique em − ou + logo depois de digitar não se perde
	const mostra = () => {
		for (const k of ['seg', 'qd', 'item']) {
			const on = F[k].on, i = el.querySelector(`[data-g-campo="${k}"]`);
			el.querySelector(`[data-g-liga="${k}"]`).checked = on;
			i.value = F[k].n;
			i.parentNode.classList.toggle('off', !on);
			for (const x of i.parentNode.querySelectorAll('button, input')) x.disabled = !on;
		}
		botao.disabled = !F.item.on;
		nome.textContent = nomeDe(F.item.id);
		if (F.item.id) { ItemSlot.fill(slot, { ITID: F.item.id, IsIdentified: 1, count: 1 }, { count: 0, info: false }); slot.classList.add('islot'); botao.prepend(slot); } else slot.remove();
	};
	mostra();
	el.addEventListener('click', e => {
		const b = e.target.closest?.('[data-g-num]');
		if (b) { passo(F, b.dataset.gNum, +b.dataset.d); mostra(); } else if (e.target.closest?.('[data-g="item"]')) menuItem(e, { F, mapa, juntou, onde: el.closest('.ui-dialog') || el, pronto: () => el.dispatchEvent(new Event('change', { bubbles: true })) });
	});
	el.addEventListener('change', e => {
		const d = e.target.dataset;
		if (d.gLiga) F[d.gLiga].on = e.target.checked;
		if (d.gCampo) campo(F, d.gCampo, e.target.value);
		mostra();
	});
	return el;
}
