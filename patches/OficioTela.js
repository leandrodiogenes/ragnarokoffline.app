/**
 * UI/Components/CraftKit/OficioTela.js — pedaços de tela das janelas de ofício que mostram peças e visuais (Ferreiro e Tecelão). CSS: OficioTela.css, junto da CSS da
 * janela. O nível, o NPC e as técnicas ficam no OficioKit.js; lista longa é a VirtualList. Instalado por scripts/mochila/ferreiro.py.
 *
 *   esc, fmt, fold, zen(z), horas(abates)        textos e números
 *   DUST, ZENY                                   os dois "materiais" que não são item; quanto(m, n) escreve cada um do seu jeito
 *   slot(m, classe) + fillSlots(caixa)           ícone de item, Dust ou zeny; o fillSlots põe o ItemSlot (tooltip e clique direito)
 *   ing(m, n, { nome, tem, onde, have })         linha de ingrediente: "tenho / pede"; have falso = só a quantidade. `data-where` = o item, para o clique
 *   tile(id, extra) + desenha(els)               card de visual para a VirtualList (make e settle); animaNoHover(lista) = o card sob o mouse se mexe. O desenho pronto fica guardado
 *   maisDoItem(id)                               fim do clique direito num visual: Ver detalhe e as opções de todo item (Armário, Onde conseguir, Copiar, Editor de itens)
 *   xpDe(nivel)                                  EXP acumulada para estar num nível de ofício (a mesma conta do craft.cpp)
 *   linhaNivel(lista, nivel)                     linha do tempo da aba Nível: lista = [[nível, html]]; marca o que já passou e o próximo. HTML da aba: .p-nivel > .fe-nst + .fe-duo
 *   palco(w, h) + gira(caixa, id, { who, play }) preview grande: anima com o mouse em cima (`play`: sempre) e gira (arrastar ou os botões); apaga(caixa) = sem visual
 */
import Armario from 'UI/Components/ArmarioWindow/Armario.js';
import Banco from 'UI/Components/BancoWindow/Banco.js';
import Session from 'Engine/SessionStorage.js';
import ItemSlot from 'UI/Components/ItemSlot/ItemSlot.js';
import ItemVisual from 'UI/Components/ItemVisual/ItemVisual.js';

export const DUST = 'dust', ZENY = 'zeny';
export const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export const fmt = n => Math.round(Number(n) || 0).toLocaleString('pt-BR');
export const fold = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const zen = n => (n >= 1e6 ? `${(n / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi` : n >= 1e3 ? `${fmt(n / 1e3)} mil` : fmt(n));
/** "5 mi", "500 mil" ou o número inteiro. */
export const lido = t => { const m = String(t).trim().toLowerCase().match(/^([\d.,]+)\s*(mi|mil)?/); if (!m) return 0; return m[2] ? Math.round(Number(m[1].replace(/\./g, '').replace(',', '.')) * (m[2] === 'mi' ? 1e6 : 1e3)) || 0 : Number(m[1].replace(/\D/g, '')) || 0; };
const TOTAL = [0, 0]; for (let i = 1; i < 100; i++) TOTAL.push(TOTAL[i] + Math.round((5 + .6 * i) * 10 * 1.05 ** (i - 1)));   // oficio_need, em craft.cpp
export const xpDe = lv => TOTAL[lv] || 0;
export function linhaNivel(lista, lv) {
	const prox = lista.find(([n]) => n > lv)?.[0];
	return lista.map(([n, html]) => `<div class="st ${n <= lv ? 'on' : n === prox ? 'prox' : 'off'}"><b class="num">${n}</b><span class="t"><i></i></span><div class="b">${html}</div></div>`).join('');
}
export const quanto = (m, n) => (m === ZENY ? zen(n) : fmt(n));
/** Horas de caça: 1.500 abates por hora, ou 4.500 com gum (passe abates / 3). */
export const horas = a => (a / 1500).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
export const slot = (id, cls = '') => (id === ZENY ? '<span class="fe-glyph">z</span>' : id === DUST ? '<span class="fe-glyph dust">✦</span>' : `<span class="islot ${cls}" data-slot="${id}"></span>`);
export const fillSlots = box => box.querySelectorAll('[data-slot]').forEach(s => { if (!s.__filled) { s.__filled = true; ItemSlot.fill(s, { ITID: +s.dataset.slot, IsIdentified: 1 }, { count: 0 }); } });
export function ing(m, n, { nome, tem = 0, onde = '', have = true }) {
	const go = typeof m === 'number', w = esc(onde);
	return `<div class="fe-ing" ${go ? `data-where="${m}"` : ''} title="${w}${go ? '. Clique: onde conseguir' : ''}">${slot(m, 'sm')}<span style="min-width:0"><span class="cut">${esc(nome)}</span><small class="cut">${w || '&nbsp;'}</small></span><span class="q num ${have ? tem >= n ? 'ok' : 'no' : ''}">${have ? `${quanto(m, tem)} / ` : ''}${quanto(m, n)}</span></div>`;
}
/** Desenhos prontos dos cards, pela aparência: rolar de volta ou refazer a lista não mostra vazio. Só reaproveita canvas que saiu da página. */
const prontos = new Map(), PRONTOS = 800;
const chave = id => { const e = Session.Entity; return [id, Armario.look(id)?.v, e?.job, e?.sex, e?.head, e?.headpalette].join('|'); };
const guarda = (canvas, k) => { prontos.delete(k); prontos.set(k, canvas); if (prontos.size > PRONTOS) prontos.delete(prontos.keys().next().value); };
export function tile(id, extra = '') {
	const el = document.createElement('div'), nome = Banco.name(id);
	el.className = 'fe-tile';
	el.dataset.id = id;
	el.title = nome;
	el.innerHTML = `<canvas width="80" height="84"></canvas>${extra}<small class="cut">${esc(nome)}</small>`;
	const k = chave(id), antes = prontos.get(k);
	if (antes && !antes.isConnected) { el.querySelector('canvas').replaceWith(antes); el.__drawn = true; guarda(antes, k); }
	return el;
}
/** Lugar do preview que gira: canvas e os dois botões. `gira` dá vida a ele. */
export const palco = (w, h, extra = '') => `<canvas width="${w}" height="${h}"></canvas><button class="ui-iconbtn fe-turn l" data-turn="-1" title="Girar. Também dá para arrastar o personagem">‹</button><button class="ui-iconbtn fe-turn r" data-turn="1" title="Girar. Também dá para arrastar o personagem">›</button>${extra}`;
/** Preview do item no personagem: anima com o mouse em cima e gira. Cada caixa fica com um só, e a direção escolhida vale para o próximo. */
const palcos = new WeakMap(), lados = { dir: 0 };
export async function gira(caixa, id, { max = 2, who = null, play = false } = {}) {
	palcos.get(caixa)?.();
	const canvas = caixa.querySelector('canvas'), l = Armario.look(id);
	let gone = false, stop = () => {};
	palcos.set(caixa, () => { gone = true; stop(); });
	canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
	if (!l && !who) return;
	stop = await ItemVisual.turn(canvas, id, { view: l?.v || 0, max, who, play, dir: lados.dir, onDir: d => { lados.dir = d; } });
	if (gone) stop();
}
export function apaga(caixa) { palcos.get(caixa)?.(); const c = caixa.querySelector('canvas'); c.getContext('2d').clearRect(0, 0, c.width, c.height); }
/** Anima o card sob o mouse numa lista de `tile`: a animação da peça parada ou, sem ela, o personagem andando. */
export function animaNoHover(lista) {
	let card = null, stop = null, tela = null;   // card que saiu da página no meio da animação: o desenho parou num passo, não serve mais
	const go = el => { if (el === card) return; stop?.(); if (card && !card.isConnected) for (const [k, c] of prontos) if (c === tela) prontos.delete(k); card = el; tela = el?.querySelector('canvas'); stop = el ? ItemVisual.thumbPlay(tela, { walk: true }) : null; };
	lista.addEventListener('pointerover', event => go(event.target.closest('.fe-tile')));
	lista.addEventListener('pointerleave', () => go(null));
}
/** Para o `settle` da VirtualList: desenha os que ainda não foram. */
export const desenha = els => {
	for (const el of els) {
		const id = +el.dataset.id, l = Armario.look(id);
		if (el.__drawn || !l) continue;
		el.__drawn = true;
		const canvas = el.querySelector('canvas'), k = chave(id);
		ItemVisual.thumb(id, canvas, { view: l.v, focus: true, max: 1 }).then(ok => { if (ok) guarda(canvas, k); });
	}
};
export function maisDoItem(id) {
	const item = { ITID: id, IsIdentified: 1 }, extras = globalThis.__itemMenu?.extras;
	return ['-', { label: 'Ver detalhe', icon: '🔍', action: () => ItemSlot.showInfo(item) }, ...(extras ? [...extras(item, 'slot', 'meio'), ...extras(item, 'slot', 'fim')] : [])];
}
