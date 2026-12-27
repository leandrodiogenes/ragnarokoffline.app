/**
 * UI/Components/UiTheme/WinGuide.js — o "Como funciona" de uma janela: assuntos à esquerda, conteúdo à direita, por cima dela e em tamanho fixo.
 * CSS em UiKit.css (.ui-guide). Primeiras: Alquimia e Cozinha.
 *
 *   import WinGuide from 'UI/Components/UiTheme/WinGuide.js';
 *   const G = WinGuide;
 *   const guide = WinGuide.attach(win, {
 *     title: 'Como funciona a Alquimia',
 *     topics: () => [{ id: 'inicio', icon: '🚀', name: 'Começo rápido', html: () => G.lead('…') + G.steps([['Escolha', '…']]) }],
 *     paint: box => fillSlots(box),       // opcional: preenche os <span data-slot="id"> do conteúdo
 *     go: where => { … },                 // opcional: destino dos botões G.go; o guia fecha antes
 *   });
 *   guide.open();  guide.open('exp');  guide.close();
 *   guide.refresh();                      // refaz o assunto à mostra, sem perder a rolagem (chegou um dado do servidor); reserve o lugar dele
 *
 * O html de cada assunto é refeito ao abrir: pode mostrar a configuração do servidor e os números do jogador. É HTML nosso: escape o que vier de fora.
 * É um `.ui-dialog`: o Esc da janela que fecha diálogos abertos já fecha o guia.
 *
 * Blocos: lead(texto) · h(título) · p(texto) · steps([[título, texto]]) · facts([[valor, legenda, dica?]]) · cards([[ícone, título, texto]])
 *         table([colunas], [[células]]) · note(texto, 'ok' | 'warn' | '') · chain([[id, nome, detalhe]]) (com setas) · items(igual, sem setas)
 *         item(id, nome) = ícone e nome lado a lado, para as tabelas · go(destino, texto)
 */
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export const lead = text => `<p class="lead">${text}</p>`;
export const h = text => `<h4>${text}</h4>`;
export const p = text => `<p>${text}</p>`;
export const steps = list => `<ol class="steps">${list.map(([t, d]) => `<li><b>${t}</b><span>${d}</span></li>`).join('')}</ol>`;
export const facts = list => `<div class="facts">${list.map(([v, t, tip]) => `<div${tip ? ` title="${esc(tip)}"` : ''}><b>${v}</b><span>${t}</span></div>`).join('')}</div>`;
export const cards = list => `<div class="cards">${list.map(([i, t, d]) => `<div class="ui-card"><i>${i}</i><div><b>${t}</b><span>${d}</span></div></div>`).join('')}</div>`;
export const table = (head, rows) => `<table class="ui-table"><thead><tr>${head.map(t => `<th>${t}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
export const note = (text, tone = '') => `<div class="ui-note ${tone}"><span>${text}</span></div>`;
const links = (list, arrow) => `<div class="chain">${list.map(([id, name, sub]) => `<div class="link"><span class="islot" data-slot="${id}"></span><b>${name}</b><small>${sub}</small></div>`).join(arrow)}</div>`;
export const chain = list => links(list, '<i>→</i>');
export const items = list => links(list, '');
export const item = (id, name) => `<span class="it"><span class="islot" data-slot="${id}"></span><b>${name}</b></span>`;
export const go = (where, text) => `<button class="ui-btn sm" data-go="${where}">${text}</button>`;

export function attach(win, { title, topics, paint = () => {}, go: jump = () => {} }) {
	let layer = null, list = [], now = 0;
	const $ = s => layer.querySelector(s);
	function build() {
		layer = document.createElement('div');
		layer.className = 'ui-dialog ui-guide';
		layer.hidden = true;
		layer.innerHTML = `<div class="box" role="dialog"><header><b>${title}</b><button class="ui-titlebtn ui-x" data-guide="close" title="Fechar (Esc)">×</button></header>
			<nav class="ui-tabs vert"></nav><article tabindex="-1"></article>
			<footer><button class="ui-btn" data-guide="back">‹ Anterior</button><span class="at"></span><button class="ui-btn" data-guide="next">Próximo ›</button><span class="grow"></span><button class="ui-btn pri" data-guide="close">Entendi</button></footer></div>`;
		layer.addEventListener('click', event => {
			const b = event.target.closest('button');
			if (event.target === layer || b?.dataset.guide === 'close') close();
			else if (b?.dataset.topic) show(+b.dataset.topic);
			else if (b?.dataset.guide) show(now + (b.dataset.guide === 'next' ? 1 : -1));
			else if (b?.dataset.go) { close(); jump(b.dataset.go); }
			event.stopPropagation();
		});
		win.getRoot().querySelector('.ui-win').append(layer);
	}
	function show(k) {
		now = Math.max(0, Math.min(list.length - 1, k));
		layer.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', +b.dataset.topic === now));
		const box = $('article'), t = list[now];
		box.innerHTML = `<h3><i>${t.icon}</i>${t.name}</h3>${t.html()}`;
		box.scrollTop = 0;
		paint(box);
		$('.at').textContent = `${now + 1} de ${list.length}`;
		$('[data-guide=back]').disabled = !now;
		$('[data-guide=next]').disabled = now === list.length - 1;
	}
	function open(id) {
		if (!layer) build();
		list = topics();
		$('nav').innerHTML = list.map((t, k) => `<button data-topic="${k}"><i>${t.icon}</i><span>${t.name}</span></button>`).join('');
		show(id ? Math.max(0, list.findIndex(t => t.id === id)) : now);
		layer.hidden = false;
	}
	function close() { if (layer) layer.hidden = true; }
	function refresh() {
		if (!layer || layer.hidden) return;
		const top = $('article').scrollTop;
		list = topics();
		show(now);
		$('article').scrollTop = top;
	}
	return { open, close, refresh, isOpen: () => !!layer && !layer.hidden };
}

const WinGuide = { attach, lead, h, p, steps, facts, cards, table, note, chain, items, item, go };
export default WinGuide;
