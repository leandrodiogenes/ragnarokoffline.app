/**
 * NovoMonstro — diálogo "Novo monstro" do Editor de monstros (#1048, DEC-43): nome e de onde ele parte (cópia de um monstro ou do zero). Nasce rascunho (#1216).
 *   NovoMonstro.open(ctx, { base, done })   // `base` já escolhida (botão Copiar); done(ficha, nome) depois de criar
 */
import MobPicker, { nameOf } from 'UI/Components/ItemEditor/MobPicker.js';
import MobExtra from './MobExtra.js';

const bytes = s => new TextEncoder().encode(s).length;
export const CSS = `
.nm-top{display:flex;gap:10px;align-items:center;flex:none}
.nm-top .nm-name{flex:1;min-width:0}
.nm-top .ui-seg{flex:none}
.nm-pick{flex:1;min-height:0;display:flex;flex-direction:column;gap:8px}
.nm-pick.off{opacity:.45;pointer-events:none}
.nm-st{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
`;
export function open(ctx, { base = 0, done }) {
	const box = ctx.dialog(`<h3>Novo monstro</h3>
		<div class="nm-top"><input class="ui-input nm-name" maxlength="23" placeholder="Nome do monstro"><div class="ui-seg nm-mode"><button data-m="copy" class="on" title="Atributos, drops, habilidades e desenho iguais aos dele; depois você muda o que quiser">Copiar um monstro</button><button data-m="zero" title="Nível 1, corpo de Poring, sem drops nem habilidades">Do zero</button></div></div>
		<div class="nm-pick">${MobPicker.HTML}</div>
		<div class="acts"><span class="hint nm-st">&nbsp;</span><button class="ui-btn ghost" data-a="no">Cancelar</button><button class="ui-btn pri" data-a="ok" disabled title="Nada vai para o jogo até Criar monstro…">Criar rascunho</button></div>`, 'wide');
	const q = s => box.querySelector(s), name = q('.nm-name');
	let zero = false, busy = false, typed = false;
	const id = () => (zero ? 0 : [...(pick?.chosen || [])][0] || 0);
	const paint = () => {
		const n = name.value.trim(), long = bytes(n) > 23;
		q('.nm-st').textContent = long ? 'Nome longo demais: letra com acento conta duas.' : zero ? 'Parte de um monstro vazio, de nível 1.' : id() ? `Cópia de ${nameOf(id())}, com o que você já mudou e salvou nele.` : 'Escolha o monstro que serve de base.';
		q('[data-a=ok]').disabled = busy || !n || long || (!zero && !id());
	};
	const suggest = () => { if (!typed && id()) { let n = `${nameOf(id())} 2`; while (bytes(n) > 23) n = n.slice(0, -1); name.value = n.trim(); } };
	let pick = null;
	pick = MobPicker.attach(q('.nm-pick'), { prefs: ctx.prefs, one: true, changed: () => { suggest(); paint(); } });
	if (base) {
		q('.mp-q').value = String(base);
		q('.mp-only').checked = false;
		pick.refresh();
		pick.chosen.add(base);
		pick.refresh();
		suggest();
	}
	paint();
	name.focus({ preventScroll: true });
	name.addEventListener('input', () => { typed = true; paint(); });
	name.addEventListener('keydown', e => { if (e.key === 'Enter' && !q('[data-a=ok]').disabled) create(); });
	async function create() {
		const n = name.value.trim();
		busy = true;
		paint();
		try {
			const f = JSON.parse(await ctx.call(`criar ${id()} ${MobExtra.text({ n }).slice(2)}`, 15000));
			ctx.closeDialog();
			done(f, n);
		} catch (error) { ctx.toast(error.message || String(error), 'bad'); busy = false; if (box.isConnected) paint(); }
	}
	box.addEventListener('click', e => {
		const m = e.target.closest('[data-m]')?.dataset.m, a = e.target.closest('[data-a]')?.dataset.a;
		if (m) { zero = m === 'zero'; box.querySelectorAll('.nm-mode button').forEach(b => b.classList.toggle('on', b.dataset.m === m)); q('.nm-pick').classList.toggle('off', zero); paint(); }
		else if (a === 'no') ctx.closeDialog();
		else if (a === 'ok') create();
	});
}
export default { open, CSS };
