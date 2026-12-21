/**
 * TextFind — buscar e trocar dentro de um <textarea> (Ctrl+F), componente do kit (#1013).
 *
 *   import TextFind from 'UI/Components/UiTheme/TextFind.js';
 *   const find = TextFind.attach(textarea, { replace: true });   // uma vez, no init da janela
 *   find.open();          // no atalho da janela (HotkeyHub, escopo window:MinhaJanela, typing: true): Ctrl+F
 *   find.close();         // no Esc da janela, ANTES de fechar a janela: devolve true se fechou a busca
 *   find.isOpen(); find.refresh();   // refresh: o texto mudou por fora (troca de item, rascunho novo)
 *
 * - Barra por cima do campo, no canto de cima (não empurra nada): busca, "N/M", ↑ ↓, × e, com `replace`, "Trocar por",
 *   Trocar (este e vai ao próximo) e Todos (um passo só no Ctrl+Z). Enter/Shift+Enter = próximo/anterior.
 * - Com o foco na barra o campo não pinta a seleção: os achados aparecem numa camada espelho por cima do texto (mesma fonte,
 *   recuo e quebra; texto transparente), e o campo rola até o achado sem rolar a página do jogo (nada de scrollIntoView).
 * - As trocas entram pelo execCommand('insertText'): disparam `input` no textarea como se o jogador tivesse digitado.
 * - O textarea vai para dentro de um `.ui-tfind-wrap` (flex, position:relative). Para controlar o layout, ponha você mesmo o
 *   textarea dentro de `<div class="ui-tfind-wrap">`: o componente usa esse.
 * - O atalho NÃO é do componente: cada janela registra o seu Ctrl+F no HotkeyHub (UI-PADROES.md → "Atalhos de teclado").
 * Visual: `.ui-tfind*` no UiKit.css.
 */

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const HL_PROPS = ['fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'tabSize', 'whiteSpace', 'wordBreak', 'overflowWrap',
	'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'];

/** Troca o trecho [a, b) por `text` como digitação (entra no Ctrl+Z). */
function typeInto(ta, a, b, text) {
	ta.focus({ preventScroll: true });
	ta.setSelectionRange(a, b);
	let ok = false;
	try { ok = ta.ownerDocument.execCommand('insertText', false, text); } catch { ok = false; }
	if (!ok) {
		ta.setRangeText(text, a, b, 'end');
		ta.dispatchEvent(new Event('input', { bubbles: true }));
	}
}

export function attach(ta, { replace = true, placeholder = 'Buscar (Enter: próximo)' } = {}) {
	if (!ta) return null;
	if (ta.__textFind) return ta.__textFind;
	let wrap = ta.parentElement;
	if (!wrap?.classList.contains('ui-tfind-wrap')) {
		wrap = document.createElement('div');
		wrap.className = 'ui-tfind-wrap';
		ta.replaceWith(wrap);
		wrap.append(ta);
	}
	const hl = document.createElement('div');
	hl.className = 'ui-tfind-hl';
	hl.hidden = true;
	const bar = document.createElement('div');
	bar.className = 'ui-tfind';
	bar.hidden = true;
	bar.innerHTML = `<div class="fr"><input class="ui-input fq" data-ui-search placeholder="${esc(placeholder)}"><span class="fn">0/0</span>
		<button class="ui-btn sm ghost fp" title="Anterior (Shift+Enter)">↑</button><button class="ui-btn sm ghost fnx" title="Próximo (Enter)">↓</button>
		<button class="ui-btn sm ghost fx" title="Fechar (Esc)">×</button></div>${replace ? `<div class="fr"><input class="ui-input fr2" placeholder="Trocar por">
		<button class="ui-btn sm f1" title="Troca este e vai ao próximo">Trocar</button><button class="ui-btn sm fall" title="Troca todos (um Ctrl+Z desfaz)">Todos</button></div>` : ''}`;
	wrap.append(hl, bar);
	const fq = bar.querySelector('.fq'), fn = bar.querySelector('.fn'), fr = bar.querySelector('.fr2');
	let cur = -1;

	const hits = () => {
		const q = fq.value.toLowerCase();
		const out = [];
		if (!q) return out;
		const text = ta.value.toLowerCase();
		for (let i = text.indexOf(q); i >= 0; i = text.indexOf(q, i + q.length)) out.push(i);
		return out;
	};
	function paintHl() {
		if (bar.hidden || !fq.value) { hl.hidden = true; return; }
		hl.hidden = false;
		const cs = getComputedStyle(ta);
		for (const k of HL_PROPS) hl.style[k] = cs[k];
		hl.style.left = `${ta.offsetLeft + (parseFloat(cs.borderLeftWidth) || 0)}px`;
		hl.style.top = `${ta.offsetTop + (parseFloat(cs.borderTopWidth) || 0)}px`;
		hl.style.width = `${ta.clientWidth}px`;
		hl.style.height = `${ta.clientHeight}px`;
		const text = ta.value, len = fq.value.length;
		let html = '', last = 0;
		for (const h of hits()) {
			html += esc(text.slice(last, h)) + `<mark${h === cur ? ' class="cur"' : ''}>${esc(text.slice(h, h + len))}</mark>`;
			last = h + len;
		}
		hl.innerHTML = html + esc(text.slice(last)) + String.fromCharCode(10) + ' ';
		hl.scrollTop = ta.scrollTop;
	}
	function show(at, reveal = false) {
		const hs = hits();
		fn.classList.toggle('none', !!fq.value && !hs.length);
		fn.textContent = hs.length ? `${at >= 0 ? hs.indexOf(at) + 1 : 0}/${hs.length}` : fq.value ? 'nada' : '0/0';
		cur = at;
		paintHl();
		// sem foco o campo não rola até a seleção: rola pela posição do achado na camada espelho
		const m = reveal && hl.querySelector('mark.cur');
		if (m) {
			if (m.offsetTop < ta.scrollTop || m.offsetTop + m.offsetHeight > ta.scrollTop + ta.clientHeight) ta.scrollTop = Math.max(0, m.offsetTop - ta.clientHeight / 3);
			hl.scrollTop = ta.scrollTop;
		}
	}
	/** Próximo (1) ou anterior (-1) a partir da seleção; `stay`: digitando, fica no achado em que já está. */
	function go(dir, stay = false) {
		const hs = hits();
		if (!hs.length) { show(-1); return; }
		const at = dir > 0 ? (hs.find(h => h >= (stay ? ta.selectionStart : ta.selectionEnd)) ?? hs[0])
			: ([...hs].reverse().find(h => h < ta.selectionStart) ?? hs[hs.length - 1]);
		ta.focus({ preventScroll: true });
		ta.setSelectionRange(at, at + fq.value.length);
		fq.focus({ preventScroll: true });
		show(at, true);
	}
	function doReplace(all) {
		const q = fq.value, r = fr?.value ?? '';
		if (!q) return;
		if (all) {
			const hs = hits();
			if (!hs.length) return;
			let out = ta.value;
			for (const h of [...hs].reverse()) out = out.slice(0, h) + r + out.slice(h + q.length);
			typeInto(ta, 0, ta.value.length, out);
			fq.focus({ preventScroll: true });
			show(-1);
			return;
		}
		const a = ta.selectionStart, b = ta.selectionEnd;
		if (b > a && ta.value.slice(a, b).toLowerCase() === q.toLowerCase()) {
			typeInto(ta, a, b, r);
			ta.setSelectionRange(a + r.length, a + r.length);
		}
		go(1);
	}

	fq.addEventListener('input', () => go(1, true));
	fq.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); go(e.shiftKey ? -1 : 1); } });
	fr?.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); doReplace(false); } });
	bar.addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault(); });   // botão não tira o foco da busca
	bar.addEventListener('click', e => {
		const b = e.target.closest('button');
		if (!b) return;
		if (b.classList.contains('fnx')) go(1);
		else if (b.classList.contains('fp')) go(-1);
		else if (b.classList.contains('fx')) api.close();
		else if (b.classList.contains('f1')) doReplace(false);
		else if (b.classList.contains('fall')) doReplace(true);
	});
	ta.addEventListener('scroll', () => { if (!hl.hidden) hl.scrollTop = ta.scrollTop; });
	ta.addEventListener('input', () => { if (!bar.hidden) show(-1); });
	ta.addEventListener('select', () => { if (!bar.hidden) show(hits().includes(ta.selectionStart) ? ta.selectionStart : -1); });

	const api = {
		open() {
			bar.hidden = false;
			const pick = ta.value.slice(ta.selectionStart, ta.selectionEnd);
			if (pick && !pick.includes('\n')) fq.value = pick;
			fq.focus({ preventScroll: true });
			fq.select();
			show(hits().includes(ta.selectionStart) ? ta.selectionStart : -1);
		},
		close() {
			if (bar.hidden) return false;
			bar.hidden = true;
			paintHl();
			ta.focus({ preventScroll: true });
			return true;
		},
		isOpen: () => !bar.hidden,
		refresh() { if (!bar.hidden) show(-1); },
	};
	ta.__textFind = api;
	return api;
}

const TextFind = { attach };
export default TextFind;
