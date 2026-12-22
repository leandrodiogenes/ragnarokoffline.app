/**
 * FxRecipes — receitas de efeito visual por script (#1040): painel da aba Bônus (terceira aba da coluna da direita) e do modo
 * Combos (cartão da direita). Escolha o efeito uma vez e todas as receitas já vêm com ele; "Inserir" põe cada parte no campo
 * certo, "Copiar" copia.
 *
 *   const fx = FxRecipes.create(caixa, {
 *     mode: 'item' | 'combo',            // item: Script/EquipScript/UnEquipScript; combo: o script do combo (e as peças só para copiar)
 *     insert(part, text),                // part: 's' | 'e' | 'u' | 'c' (combo)
 *     insertName(nome),                  // "Inserir" ao lado do efeito escolhido: só o nome, no cursor do script
 *     prefs, toast, esc, tryOn(id) -> '' | erro, untry(id), isOn(id), playOnce(efId) -> '' | erro
 *   });
 *   fx.check({ s, e, u })  -> [{ fx, text }]   avisos: efeito ligado no Script sem o desligar no UnEquipScript (fica preso)
 *   fx.warn(lista, fix, rótulo)  fx.reset() (tira a prova deste painel: janela fechada, item trocado)  fx.destroy()
 *
 * Provar: o que fica liga no personagem (um por vez; o botão vira "Tirar a prova"); o de um instante toca uma vez.
 * "Provar ao clicar" (prefs.fxAutoTry, a mesma da aba Efeitos) prova ao escolher. Tab / Shift+Tab andam pela lista com o
 * foco num efeito (HotkeyHub itemedit.recnext/recprev). "Usados por itens" filtra pelos efeitos que o item_db já usa
 * (UsedEffects.js). As receitas que pedem outra peça, carta ou skill têm o campo dentro delas.
 *
 * Efeito que fica: HAT_EF_* (`hateffect`, lista HatEffects.js). Efeito de um instante: EF_* (`specialeffect2`, SpecialEffects.js);
 * as duas listas são geradas do rAthena pinado pelo editor_itens.py.
 */
import HAT from 'UI/Components/ItemEditor/HatEffects.js';
import EFS from 'UI/Components/ItemEditor/SpecialEffects.js';
import USED from 'UI/Components/ItemEditor/UsedEffects.js';
import Hotkeys from 'Plugins/Ragnarok/HotkeyHub.mjs';

const nice = n => String(n).replace(/^(HAT_EF_|FOOTPRINT_EF_|EF_)/, '').replace(/^C_/, '').toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const MAX = 150;
// Partes: s Script, e EquipScript, u UnEquipScript, c script do combo, p UnEquipScript das peças do combo (só copiar)
// Marcadores: {FX} efeito que fica, {EF} efeito de um instante, {ITEM} outra peça, {CARD} carta, {SKILL} habilidade
export const RECIPES = [
	{ g: 'Básico', t: 'Efeito sempre ligado com o item', w: 'Liga ao vestir e desliga ao tirar. O "false" é obrigatório: o hateffect é um interruptor, não um bônus.',
		s: 'hateffect {FX},true;', u: 'hateffect {FX},false;' },
	{ g: 'Básico', t: 'Desligar um efeito', w: 'Tira o efeito, venha de onde vier. Use no UnEquipScript ou no "else" de uma condição.', s: 'hateffect {FX},false;' },
	{ g: 'Básico', t: 'Brilho ao vestir (de um instante)', w: 'Toca uma vez, quando o item é vestido. Os EF_* são outra lista (a dos specialeffect).', e: 'specialeffect2 {EF};' },
	{ g: 'Básico', t: 'Só liga se ainda não tem', w: 'has_hateffect diz se o efeito já está ligado (ex.: por outro item).', s: 'if (!has_hateffect({FX}))\n\thateffect {FX},true;', u: 'hateffect {FX},false;' },
	{ g: 'Por condição', t: 'A partir do refino +9', w: 'O Script roda de novo a cada recálculo (trocar equipamento, nível, buff): refinou com o item vestido, vale no próximo.',
		s: 'if (getrefine() >= 9)\n\thateffect {FX},true;\nelse\n\thateffect {FX},false;', u: 'hateffect {FX},false;' },
	{ g: 'Por condição', t: 'Escada de refino (+9 um, +12 outro)', w: 'Troca um efeito pelo outro sem acumular. Troque {FX2} pelo efeito do +12.',
		s: 'if (getrefine() >= 12) {\n\thateffect {FX},false;\n\thateffect {FX2},true;\n} else if (getrefine() >= 9) {\n\thateffect {FX2},false;\n\thateffect {FX},true;\n} else {\n\thateffect {FX},false;\n\thateffect {FX2},false;\n}',
		u: 'hateffect {FX},false;\nhateffect {FX2},false;' },
	{ g: 'Por condição', t: 'Pelo grau (A)', w: 'getenchantgrade() do próprio item: ENCHANTGRADE_D, _C, _B ou _A.',
		s: 'if (getenchantgrade() >= ENCHANTGRADE_A)\n\thateffect {FX},true;\nelse\n\thateffect {FX},false;', u: 'hateffect {FX},false;' },
	{ g: 'Por condição', t: 'Com outro item vestido', w: 'Sem criar combo: o Script roda de novo quando a outra peça entra ou sai. Troque {ITEM} pelo ID dela.',
		s: 'if (isequipped({ITEM}))\n\thateffect {FX},true;\nelse\n\thateffect {FX},false;', u: 'hateffect {FX},false;' },
	{ g: 'Por condição', t: 'Com uma carta encaixada', w: 'isequippedcnt conta a carta nos equipamentos vestidos. Troque {CARD} pelo ID da carta.',
		s: 'if (isequippedcnt({CARD}) >= 1)\n\thateffect {FX},true;\nelse\n\thateffect {FX},false;', u: 'hateffect {FX},false;' },
	{ g: 'Por condição', t: 'Só para uma classe', w: 'BaseJob é a classe base (Job_Rune_Knight, Job_Wizard...). Para 3ª classe em geral: eaclass()&EAJL_THIRD.',
		s: 'if (BaseJob == Job_Rune_Knight)\n\thateffect {FX},true;\nelse\n\thateffect {FX},false;', u: 'hateffect {FX},false;' },
	{ g: 'Por condição', t: 'A partir de um nível', w: 'Vale no recálculo seguinte ao subir de nível.',
		s: 'if (BaseLevel >= 200)\n\thateffect {FX},true;\nelse\n\thateffect {FX},false;', u: 'hateffect {FX},false;' },
	{ g: 'Conjunto', t: 'Efeito do conjunto completo', w: 'No script do combo liga; no UnEquipScript de CADA peça desliga (o combo não tem "ao desfazer").',
		c: 'hateffect {FX},true;', p: 'hateffect {FX},false;', s: 'if (isequipped({ITEM}))\n\thateffect {FX},true;\nelse\n\thateffect {FX},false;', u: 'hateffect {FX},false;' },
	{ g: 'Conjunto', t: 'Conjunto parcial e completo', w: 'Dois combos: o de 2 peças liga {FX}; o de 4 peças desliga {FX} e liga {FX2}. Todas as peças desligam os dois ao sair.',
		c: '// combo de 4 peças:\nhateffect {FX},false;\nhateffect {FX2},true;', p: 'hateffect {FX},false;\nhateffect {FX2},false;' },
	{ g: 'Ao agir (de um instante)', t: 'Ao bater: chance de buff com brilho', w: 'autobonus: 1000 = 100% (50 = 5%), duração em ms. O 4º texto é o visual, toca quando ativa.',
		s: 'autobonus "{ bonus bAtkRate,10; }",50,3000,BF_WEAPON,"{ specialeffect2 {EF}; }";' },
	{ g: 'Ao agir (de um instante)', t: 'Ao apanhar', w: 'autobonus2: quando o personagem leva o golpe.', s: 'autobonus2 "{ bonus bDef,20; }",30,5000,BF_WEAPON|BF_MAGIC,"{ specialeffect2 {EF}; }";' },
	{ g: 'Ao agir (de um instante)', t: 'Ao usar uma habilidade', w: 'autobonus3: troque {SKILL} pelo nome da skill (ex.: "MG_FIREBOLT").',
		s: 'autobonus3 "{ bonus bMatkRate,5; }",1000,4000,"{SKILL}","{ specialeffect2 {EF}; }";' },
	{ g: 'Ao agir (de um instante)', t: 'Balão de texto e emote ao ativar', w: 'showscript mostra um balão em cima do personagem; emotion, um emote (ET_SMILE, ET_SURPRISE...).',
		s: 'autobonus "{ bonus bAspdRate,5; }",30,3000,BF_WEAPON,"{ showscript \\"Fúria!\\"; emotion ET_SMILE; }";' },
];
const PART = { s: 'Script', e: 'EquipScript', u: 'UnEquipScript', c: 'Script do combo', p: 'UnEquipScript de cada peça' };
// campos das receitas que pedem um dado: marcador -> [rótulo, exemplo, filtro do que se digita]
const FIELDS = {
	ITEM: ['ID da outra peça', 'ex.: 2220', v => v.replace(/\D/g, '')],
	CARD: ['ID da carta', 'ex.: 4001', v => v.replace(/\D/g, '')],
	SKILL: ['Skill (nome Aegis)', 'ex.: MG_FIREBOLT', v => v.replace(/[^A-Za-z0-9_]/g, '').toUpperCase()],
};
const EMPTY = { ITEM: 'ID_DA_OUTRA_PECA', CARD: 'ID_DA_CARTA', SKILL: 'NOME_DA_SKILL' };
const fieldsOf = r => Object.keys(FIELDS).filter(k => ['s', 'e', 'u', 'c', 'p'].some(p => String(r[p] || '').includes(`{${k}}`)));

export const CSS = `
.fxr{flex:1;min-height:0;display:flex;flex-direction:column;gap:6px}
.fxr .fr{display:flex;gap:6px;align-items:center;flex:none}
.fxr .fr .ui-search{flex:1;min-width:0}
.fxr .fr .grow{flex:1}
.fxr .fopts{min-height:24px;font-size:calc(var(--ui-fs) - 1px)}
.fxr .fpick{flex:0 0 auto;max-height:104px;min-height:60px;overflow:auto;display:flex;flex-direction:column;gap:1px;border:1px solid var(--ui-line);border-radius:var(--ui-r-sm)}
.fxr .fpi{display:flex;justify-content:space-between;gap:8px;padding:2px 8px;cursor:pointer;font-size:calc(var(--ui-fs) - 1px);flex:none;outline:none}
.fxr .fpi:hover{background:var(--ui-tile-h)}
.fxr .fpi:focus-visible{box-shadow:inset 0 0 0 1px var(--ui-ac-line)}
.fxr .fpi.on{background:var(--ui-sel);box-shadow:inset 3px 0 0 var(--ui-ac)}
.fxr .fpi small{color:var(--ui-tx-3);font-variant-numeric:tabular-nums;white-space:nowrap}
.fxr .fpi small .u{color:var(--ui-ok)}
.fxr .fsel{flex:none;display:flex;gap:6px;align-items:center;min-height:26px;font-size:calc(var(--ui-fs) - 1px)}
.fxr .fsel code{font-family:var(--ui-mono);color:var(--ui-ac);min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1}
.fxr .fsel .ftry{min-width:104px}
.fxr .fwarn{flex:none;height:34px;display:flex;align-items:center;gap:6px;font-size:calc(var(--ui-fs) - 2px);color:var(--ui-tx-3)}
.fxr .fwarn .wt{flex:1;min-width:0;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;line-height:1.3}
.fxr .fwarn.bad{color:var(--ui-warn)}
.fxr .fwarn button{flex:none}
.fxr .frec{flex:1;min-height:0;overflow:auto;display:flex;flex-direction:column;gap:6px}
.fxr .fg{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px);font-weight:600;padding-top:4px}
.fxr .rc{border:1px solid var(--ui-line);border-radius:var(--ui-r-md);padding:6px 8px;display:flex;flex-direction:column;gap:4px;background:var(--ui-tile)}
.fxr .rc .rh{display:flex;align-items:center;gap:6px}
.fxr .rc .rh b{flex:1;font-weight:600}
.fxr .rc .w{color:var(--ui-tx-3);font-size:calc(var(--ui-fs) - 2px)}
.fxr .rc .rf{display:flex;align-items:center;gap:6px;font-size:calc(var(--ui-fs) - 2px);color:var(--ui-tx-2)}
.fxr .rc .rf .ui-input{width:150px;flex:none}
.fxr .rc .pt{display:flex;flex-direction:column;gap:2px}
.fxr .rc .ph{display:flex;align-items:center;gap:6px;font-size:calc(var(--ui-fs) - 2px);color:var(--ui-tx-2)}
.fxr .rc .ph .grow{flex:1}
.fxr .rc pre{margin:0;padding:4px 6px;border-radius:var(--ui-r-sm);background:var(--ui-well);font:calc(var(--ui-fs) - 2px)/1.45 var(--ui-mono);white-space:pre-wrap;word-break:break-word}
`;

// Tab / Shift+Tab entre os efeitos da lista: um registro só no HotkeyHub, para todos os painéis abertos; vale só com o foco
// num efeito de uma lista destas (senão a tecla segue para quem a usa)
const panels = new Set();
let keysOn = false;
function focusedPick() {
	for (const p of panels) {
		const a = p.box.getRootNode?.().activeElement;
		if (a?.matches?.('.fpi[data-n]') && p.box.contains(a) && p.box.offsetParent) return { p, a };
	}
	return null;
}
function registerKeys() {
	if (keysOn) return;
	keysOn = true;
	for (const [id, label, key, dir] of [
		['itemedit.recnext', 'Editor de itens: próximo efeito das receitas (com o foco num efeito)', { code: 'Tab' }, 1],
		['itemedit.recprev', 'Editor de itens: efeito anterior das receitas (com o foco num efeito)', { code: 'Tab', shift: true }, -1],
	]) {
		Hotkeys.register({
			id, label, module: 'Editor de itens', group: 'itens', default: key, scope: 'window:ItemEditorWindow', priority: 20,
			when: () => !!focusedPick(),
			run: () => {
				const f = focusedPick();
				if (!f) return false;
				const next = dir > 0 ? f.a.nextElementSibling : f.a.previousElementSibling;
				if (next?.matches?.('.fpi[data-n]')) f.p.choose(next.dataset.n, true);
				return true;   // no fim da lista fica no último
			},
		});
	}
}

export function create(box, ctx) {
	const { prefs, toast, esc } = ctx;
	const mode = ctx.mode || 'item';
	let kind = prefs.recKind === 'ef' ? 'ef' : 'fx';
	let fx = prefs.recFx || 'HAT_EF_C_DARK_LORD_CLOAK', ef = prefs.recEf || 'EF_BLESSING';
	const val = { ITEM: '', CARD: '', SKILL: '' };
	const hatId = new Map(HAT.map(([id, n]) => [n, id]));
	const efId = new Map(EFS.map(([id, n]) => [n, id]));
	box.innerHTML = `<div class="fxr">
		<div class="fr"><span class="ui-seg fk"><button data-k="fx" title="hateffect: fica ligado até desligar">Que fica</button><button data-k="ef" title="specialeffect2: toca uma vez">De um instante</button></span>
			<input class="fq" data-ui-search placeholder="Buscar efeito"></div>
		<div class="fr fopts"><label class="ui-switch" title="Cada efeito que você escolher (clique ou Tab) já vai para o seu personagem, só neste client. É a mesma opção da aba Efeitos"><input type="checkbox" class="fauto"><i></i>Provar ao clicar</label>
			<span class="grow"></span><button class="ui-chip fused" title="Só os efeitos que algum item do jogo já usa no script (item_db do rAthena; itens de mods e edições no jogo não entram)">Usados por itens</button></div>
		<div class="fpick"></div>
		<div class="fsel"><span>Usar:</span><code class="fcur"></code><button class="ui-btn sm ghost fcopy" title="Copia o nome do efeito">Copiar</button><button class="ui-btn sm ghost fput" title="Põe o nome do efeito no cursor do script">Inserir</button><button class="ui-btn sm ftry"></button></div>
		<div class="fwarn">&nbsp;</div>
		<div class="frec"></div></div>`;
	const $ = s => box.querySelector(s);
	const list = () => (kind === 'fx' ? HAT : EFS);
	const cur = () => (kind === 'fx' ? fx : ef);
	const isOn = n => !!ctx.isOn?.(hatId.get(n));
	let tried = 0;   // efeito que fica provado por este painel (um por vez)
	function paintSel() {
		$('.fcur').textContent = cur();
		$('.fcur').title = cur();
		$('.fauto').checked = !!prefs.fxAutoTry;
		const b = $('.ftry');
		const on = kind === 'fx' && isOn(fx);
		b.textContent = on ? 'Tirar a prova' : 'Provar';
		b.title = kind === 'fx' ? (on ? 'Tira o efeito do seu personagem' : 'Liga no SEU personagem, só neste client, até tirar a prova ou fechar a janela')
			: 'Toca uma vez no SEU personagem, só neste client';
		b.classList.toggle('danger', on);
	}
	function paintPick() {
		box.querySelectorAll('.fk > button').forEach(b => b.classList.toggle('on', b.dataset.k === kind));
		$('.fused').classList.toggle('on', !!prefs.recUsed);
		const q = fold($('.fq').value.trim()).replace(/\s+/g, '_');
		const hit = [];
		for (const [id, n] of list()) {
			if (prefs.recUsed && !USED[n]) continue;
			if (q && !fold(n).includes(q) && !fold(nice(n)).includes(q.replace(/_/g, ' '))) continue;
			hit.push([id, n]);
			if (hit.length >= MAX) break;
		}
		$('.fpick').innerHTML = hit.map(([id, n]) => {
			const u = USED[n];
			const tip = u ? `\nUsado por ${u[0]} ${u[0] === 1 ? 'item' : 'itens'}: ${u.slice(1).join(', ')}${u[0] > u.length - 1 ? '…' : ''}` : '';
			return `<div class="fpi${n === cur() ? ' on' : ''}" tabindex="-1" data-n="${esc(n)}" title="${esc(n + tip)}"><span>${esc(nice(n))}</span><small>${u ? `<span class="u">${u[0]} ${u[0] === 1 ? 'item' : 'itens'}</span> · ` : ''}${id}</small></div>`;
		}).join('') || `<div class="fpi">${prefs.recUsed ? 'Nenhum efeito usado por itens com esse nome.' : 'Nada com esse nome.'}</div>`;
		paintSel();
	}
	const fill = text => String(text)
		.replace(/\{FX2\}/g, 'HAT_EF_OUTRO_EFEITO').replace(/\{FX\}/g, fx).replace(/\{EF\}/g, ef)
		.replace(/\{(ITEM|CARD|SKILL)\}/g, (m, k) => val[k] || EMPTY[k]);
	const parts = r => (mode === 'combo' ? ['c', 'p'].filter(k => r[k]).concat(!r.c ? ['s', 'e', 'u'].filter(k => r[k]) : []) : ['s', 'e', 'u'].filter(k => r[k]));
	function paintRecipes() {
		let g = '';
		const shown = RECIPES.filter(r => mode === 'combo' || r.s || r.e || r.u);
		$('.frec').innerHTML = shown.map(r => {
			const head = r.g !== g ? `<div class="fg">${esc((g = r.g))}</div>` : '';
			const ks = parts(r);
			const canAll = mode === 'item' ? ks.length > 1 : ks.includes('c');
			const fields = fieldsOf(r).map(k => `<label class="rf">${FIELDS[k][0]}<input class="ui-input" data-f="${k}" placeholder="${FIELDS[k][1]}" value="${esc(val[k])}"${k !== 'SKILL' ? ' inputmode="numeric"' : ''}></label>`).join('');
			return `${head}<div class="rc" data-i="${RECIPES.indexOf(r)}"><div class="rh"><b>${esc(r.t)}</b>${canAll ? '<button class="ui-btn sm" data-all title="Põe cada parte no campo dela">Inserir tudo</button>' : ''}</div>
				<span class="w">${esc(fill(r.w))}</span>${fields}
				${ks.map(k => `<div class="pt"><div class="ph">${PART[k]}<span class="grow"></span><button class="ui-btn sm ghost" data-copy="${k}">Copiar</button>${k !== 'p' && (mode === 'item' || k === 'c') ? `<button class="ui-btn sm ghost" data-put="${k}">Inserir</button>` : ''}</div><pre data-k="${k}">${esc(fill(r[k]))}</pre></div>`).join('')}</div>`;
		}).join('');
	}
	/** só os textos (o campo que se está digitando continua com o foco) */
	function refill() {
		for (const rc of box.querySelectorAll('.rc')) {
			const r = RECIPES[Number(rc.dataset.i)];
			rc.querySelector('.w').textContent = fill(r.w);
			for (const pre of rc.querySelectorAll('pre[data-k]')) pre.textContent = fill(r[pre.dataset.k]);
			for (const inp of rc.querySelectorAll('[data-f]')) if (inp !== document.activeElement && inp !== box.getRootNode().activeElement) inp.value = val[inp.dataset.f];
		}
	}
	function untryMine() {
		if (tried) ctx.untry?.(tried);
		tried = 0;
	}
	/** Prova o escolhido: o que fica liga (um por vez; de novo tira) e o de um instante toca. `auto` = veio de escolher na lista */
	function tryNow(auto = false) {
		if (kind === 'ef') {
			const err = ctx.playOnce?.(efId.get(ef));
			if (err) toast(err, 'warn');
			return;
		}
		const id = hatId.get(fx);
		if (!id) return;
		if (isOn(fx)) {
			if (auto) return;
			ctx.untry?.(id);
			if (tried === id) tried = 0;
		} else {
			untryMine();
			const err = ctx.tryOn?.(id);
			if (err) toast(err, 'warn'); else tried = id;
		}
		paintSel();
	}
	function choose(n, focus = false) {
		if (kind === 'fx') { fx = n; prefs.recFx = n; } else { ef = n; prefs.recEf = n; }
		prefs.save?.();
		for (const el of box.querySelectorAll('.fpi.on')) el.classList.remove('on');
		const el = [...box.querySelectorAll('.fpi[data-n]')].find(x => x.dataset.n === n);
		if (el) {
			el.classList.add('on');
			if (focus) el.focus({ preventScroll: true });
			// rola só a lista (nunca scrollIntoView: rolaria a página do jogo)
			const pk = $('.fpick'), a = el.getBoundingClientRect(), b = pk.getBoundingClientRect();
			if (a.top < b.top) pk.scrollTop -= b.top - a.top;
			else if (a.bottom > b.bottom) pk.scrollTop += a.bottom - b.bottom;
		}
		paintSel();
		refill();
		if (prefs.fxAutoTry) tryNow(true);
	}
	const copy = text => navigator.clipboard?.writeText(text).then(() => toast('Copiado.', 'ok'), () => toast('Não consegui copiar.', 'bad'));

	box.addEventListener('input', e => {
		const t = e.target;
		if (t.matches('.fq')) { clearTimeout(t._t); t._t = setTimeout(paintPick, 120); }
		else if (t.matches('[data-f]')) {
			const k = t.dataset.f, v = FIELDS[k][2](t.value);
			if (v !== t.value) t.value = v;
			val[k] = v;
			refill();
		}
	});
	box.addEventListener('change', e => {
		if (!e.target.matches('.fauto')) return;
		prefs.fxAutoTry = e.target.checked;
		prefs.save?.();
		if (e.target.checked && kind === 'fx' && !isOn(fx)) tryNow(true);
	});
	box.addEventListener('click', e => {
		const k = e.target.closest('.fk [data-k]');
		if (k) { kind = k.dataset.k; prefs.recKind = kind; prefs.save?.(); paintPick(); return; }
		if (e.target.closest('.fused')) { prefs.recUsed = !prefs.recUsed; prefs.save?.(); paintPick(); return; }
		const pi = e.target.closest('.fpi[data-n]');
		if (pi) { choose(pi.dataset.n, true); return; }
		if (e.target.closest('.ftry')) { tryNow(); return; }
		if (e.target.closest('.fcopy')) { copy(cur()); return; }
		if (e.target.closest('.fput')) { ctx.insertName?.(cur()); return; }
		const rc = e.target.closest('.rc');
		if (!rc) return;
		const r = RECIPES[Number(rc.dataset.i)];
		const c = e.target.closest('[data-copy]');
		if (c) { copy(fill(r[c.dataset.copy])); return; }
		const p = e.target.closest('[data-put]');
		if (p) { ctx.insert(p.dataset.put, fill(r[p.dataset.put])); return; }
		if (e.target.closest('[data-all]')) {
			for (const key of parts(r)) if (key !== 'p') ctx.insert(key, fill(r[key]));
			if (mode === 'combo' && r.p) toast('Falta o desligar nas peças: use "Pôr o desligar nas peças" no aviso acima.', 'warn');
		}
	});
	// botões não tiram o cursor do campo de script
	box.addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault(); });
	// a prova pode ter saído por outro caminho (outro item, aba Efeitos): o botão e o switch se acertam ao voltar o mouse
	box.addEventListener('pointerenter', paintSel);
	paintPick();
	paintRecipes();
	const me = { box, choose };
	panels.add(me);
	registerKeys();

	return {
		/** Avisos do script do item: efeito ligado (hateffect X,true) sem desligar no UnEquipScript */
		check({ s = '', e = '', u = '' } = {}) {
			const on = new Set(), off = new Set();
			for (const m of String(s + '\n' + e).matchAll(/hateffect\s*\(?\s*(\w+)\s*,\s*(true|1)/g)) on.add(m[1]);
			for (const m of String(u).matchAll(/hateffect\s*\(?\s*(\w+)\s*,\s*(false|0)/g)) off.add(m[1]);
			return [...on].filter(x => !off.has(x)).map(x => ({ fx: x, text: `${x} liga e não desliga no UnEquipScript: fica preso no personagem depois de tirar o item.` }));
		},
		/** mostra os avisos (ou que está tudo certo) na linha do painel; `fixLabel` muda o texto do botão */
		warn(list, fix, fixLabel = 'Pôr o desligar') {
			const el = $('.fwarn');
			el.classList.toggle('bad', !!list.length);
			el.innerHTML = list.length ? `<span class="wt">${esc(list[0].text)}${list.length > 1 ? ` (+${list.length - 1})` : ''}</span>${fix ? `<button class="ui-btn sm ffix">${esc(fixLabel)}</button>` : ''}` : '<span class="wt">&nbsp;</span>';
			el.title = list.map(x => x.text).join('\n');
			const b = el.querySelector('.ffix');
			if (b) b.onclick = () => fix(list.map(x => x.fx));
		},
		/** janela fechada, item ou modo trocado: tira a prova deste painel */
		reset() { untryMine(); paintSel(); },
		destroy() { untryMine(); panels.delete(me); },
	};
}

export default { create, CSS, RECIPES };
