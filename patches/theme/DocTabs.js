/**
 * DocTabs — faixa de abas de documentos abertos (vários itens, arquivos, registros na mesma janela), componente do kit (#1012).
 *
 *   import DocTabs from 'UI/Components/UiTheme/DocTabs.js';
 *   const tabs = DocTabs.attach(boxDaFaixa, {
 *     empty: 'Nenhum item aberto.',
 *     onSelect: key => ..., onClose: key => ..., onPin: key => ...,   // clique / X, botão do meio / clique duplo
 *   });
 *   tabs.set([{ key, label, sub: '#1326', icon: <img>, dirty, temp, title }], activeKey);   // redesenha a faixa
 *   tabs.mark(key, { label, dirty, temp });   // só a marca "*", o nome e o itálico de uma aba (a cada tecla, sem redesenhar)
 *
 * - Altura fixa desde o começo (nada empurra a janela): sem abas mostra o texto `empty` no mesmo lugar.
 * - A faixa rola de lado sem barra: roda do mouse, arrastar com o botão esquerdo ou com o dedo. Arrasto não vira clique.
 * - Botão do meio fecha (sem a rolagem automática do navegador). Clique duplo chama onPin (aba provisória → fixa).
 * - A aba ativa entra na vista rolando só a faixa (nunca scrollIntoView, que rolava a página do jogo).
 * - `temp`: nome em itálico (aba provisória, que a próxima escolha substitui; a regra é de quem usa). `dirty`: "*" de largura fixa.
 * - Atalhos (Ctrl+W, Ctrl+Tab) são da janela, no HotkeyHub: use `tabs.next(key, dir)` para achar a vizinha.
 * Visual: `.ui-doctabs` / `.ui-doctab` no UiKit.css.
 */

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function attach(box, { empty = 'Nada aberto.', onSelect, onClose, onPin } = {}) {
	if (!box) return null;
	box.classList.add('ui-doctabs');
	const none = document.createElement('span');
	none.className = 'empty';
	none.textContent = empty;
	box.replaceChildren(none);
	let keys = [];
	const call = (fn, key) => { try { fn?.(key); } catch (error) { console.error('[DocTabs]', error); } };
	const keyOf = target => target.closest?.('.ui-doctab')?.dataset.key;

	let pan = null, moved = false;
	box.addEventListener('pointerdown', e => {
		if (e.button !== 0 || e.target.closest('.x')) return;
		pan = { x: e.clientX, left: box.scrollLeft, id: e.pointerId };
		moved = false;
	});
	box.addEventListener('pointermove', e => {
		if (!pan || e.pointerId !== pan.id) return;
		const dx = e.clientX - pan.x;
		if (!moved && Math.abs(dx) > 4) { moved = true; box.classList.add('pan'); try { box.setPointerCapture(e.pointerId); } catch { /* nada */ } }
		if (moved) box.scrollLeft = pan.left - dx;
	});
	const end = () => { pan = null; box.classList.remove('pan'); };
	box.addEventListener('pointerup', end);
	box.addEventListener('pointercancel', end);
	box.addEventListener('wheel', e => { e.preventDefault(); e.stopPropagation(); box.scrollLeft += e.deltaY || e.deltaX; }, { passive: false });
	box.addEventListener('click', e => {
		if (moved) { moved = false; return; }   // foi arrasto, não clique
		const key = keyOf(e.target);
		if (key === undefined) return;
		if (e.target.closest('.x')) call(onClose, key);
		else if (!e.target.closest('.ui-doctab').classList.contains('on')) call(onSelect, key);
	});
	box.addEventListener('dblclick', e => { const key = keyOf(e.target); if (key !== undefined && !e.target.closest('.x')) call(onPin, key); });
	box.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); });
	box.addEventListener('auxclick', e => {
		if (e.button !== 1) return;
		e.preventDefault();
		const key = keyOf(e.target);
		if (key !== undefined) call(onClose, key);
	});

	/** Rola só a faixa até a aba. */
	function reveal(el) {
		if (!el) return;
		const b = box.getBoundingClientRect(), r = el.getBoundingClientRect();
		if (r.left < b.left) box.scrollLeft += r.left - b.left - 8;
		else if (r.right > b.right) box.scrollLeft += r.right - b.right + 8;
	}
	const find = key => [...box.querySelectorAll('.ui-doctab')].find(n => n.dataset.key === String(key));

	const api = {
		set(list, active) {
			const keep = box.scrollLeft;
			keys = list.map(t => String(t.key));
			box.querySelectorAll('.ui-doctab').forEach(n => n.remove());
			none.hidden = list.length > 0;
			for (const t of list) {
				const el = document.createElement('div');
				el.className = `ui-doctab${String(t.key) === String(active) ? ' on' : ''}${t.temp ? ' temp' : ''}`;
				el.dataset.key = String(t.key);
				if (t.title) el.title = t.title;
				el.innerHTML = `<span class="ic"></span><span class="nm">${esc(t.label)}</span>${t.sub ? `<span class="sub">${esc(t.sub)}</span>` : ''}`
					+ `<span class="mk">${t.dirty ? '*' : ''}</span><button class="x" title="Fechar (botão do meio)">×</button>`;
				if (t.icon) el.querySelector('.ic').replaceWith(t.icon);
				box.append(el);
			}
			box.scrollLeft = keep;
			reveal(box.querySelector('.ui-doctab.on'));
		},
		mark(key, { label, dirty, temp } = {}) {
			const el = find(key);
			if (!el) return;
			if (dirty !== undefined) el.querySelector('.mk').textContent = dirty ? '*' : '';
			if (temp !== undefined) el.classList.toggle('temp', !!temp);
			if (label !== undefined && el.querySelector('.nm').textContent !== label) el.querySelector('.nm').textContent = label;
		},
		/** Chave da aba vizinha (dir 1/-1, dá a volta), ou null. */
		next(key, dir) {
			if (keys.length < 2) return null;
			const i = keys.indexOf(String(key));
			return keys[(i + dir + keys.length) % keys.length];
		},
	};
	return api;
}

const DocTabs = { attach };
export default DocTabs;
