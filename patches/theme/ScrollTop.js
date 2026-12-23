/**
 * ScrollTop — botão discreto "voltar ao topo" para lista que vai crescendo ao rolar, componente do kit (#1046).
 *
 *   import ScrollTop from 'UI/Components/UiTheme/ScrollTop.js';
 *   ScrollTop.attach(lista, { onTop: () => { ... tira as linhas acumuladas ... } });
 *
 * - `lista` é quem rola. O botão flutua no canto de baixo dela, por cima: aparece depois de rolar e não empurra nada.
 * - `onTop` (opcional) roda antes de voltar: é a hora de tirar as linhas que entraram ao rolar. A rolagem volta sozinha.
 * - O pai da lista precisa ter `position: relative` e nada além dela embaixo (o canto é o do pai).
 * Visual: `.ui-scrolltop` no UiKit.css.
 */
export function attach(list, { onTop, title = 'Limpar a lista e voltar ao topo', from = 400 } = {}) {
	if (!list?.parentElement) return null;
	const b = document.createElement('button');
	b.type = 'button';
	b.className = 'ui-scrolltop';
	b.title = title;
	b.textContent = '↑ Topo';
	list.after(b);
	const mark = () => b.classList.toggle('on', list.scrollTop > from);
	list.addEventListener('scroll', mark, { passive: true });
	b.addEventListener('mousedown', e => e.preventDefault());   // o foco continua onde estava
	b.addEventListener('click', e => {
		e.stopPropagation();
		try { onTop?.(); } catch (error) { console.error('[ScrollTop]', error); }
		list.scrollTop = 0;
		mark();
	});
	return b;
}

const ScrollTop = { attach };
export default ScrollTop;
