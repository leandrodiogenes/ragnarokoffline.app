/**
 * ItemBadges — selos de canto nos slots de item, iguais em toda janela.
 *
 *   - "+N" (nível de refino) no canto de cima à esquerda, como no Mercado;
 *   - ícone da grade (D/C/B/A) no meio à esquerda (#175). No botão do Equipamento
 *     (28px) quem desenha é a própria janela nativa;
 *   - "▼" à direita: item com redução de nível (#248; o nível fica no tooltip), verde se o
 *     personagem logado já pode equipar;
 *   - bolinhas embaixo à esquerda, uma por afixo (runa) preenchido, na cor da
 *     raridade (AffixRarity — fonte única das cores), com borda preta;
 *   - quantidade escondida em item que não empilha (equipamento, ovo de
 *     mascote, roupa de mascote, shadow) — o "1" ali não diz nada;
 *   - marca de status (#287): triângulo colorido no canto de cima à direita, POR BAIXO de
 *     tudo o que a moldura tem (ícone, trava, "▼"...). Genérica: quem quiser uma indicação
 *     registra uma cor e um teste; vale a de maior `rank` que o item passar.
 *       addFlag('guard', { color: '#ff8a1f', rank: 10, label: 'Protegido...', test: item => bool })
 *       refreshFlags()   // o dado do teste mudou (ex.: chegou do servidor): redesenha os slots vivos
 *     A cor vira a variável CSS --ib-flag-<nome> no :root.
 *
 *   - "N" embaixo à direita (épico 69): visual que o Armário da conta ainda não tem. Só em item que é do jogador (tem `index`:
 *     Mochila, Kafra, Carrinho, Equipamento); quem diz é o Armario.js, pelo setNew(teste) / refreshNew().
 *
 * Uso (atalho global, sem import, para não criar dependência circular):
 *   globalThis.__itemBadges?.decorate(slotEl, item);           // um slot
 *   globalThis.__itemBadges?.decorateAll(root, i => item(i));  // todos .item[data-index]
 *
 * `slotEl` é o elemento do slot (o `.amount`, se houver, é filho direto dele);
 * o selo entra como `<i class="ib-ref">` dentro de `slotEl`. O CSS entra uma
 * vez no shadow root da janela. Janelas nossas podem usar `refineText(item)` e
 * `stackable(item)` e desenhar do jeito delas.
 *
 * Instalado por scripts/mochila/badges.py. Doc: ro-source/MOCHILA-PROJECT.md.
 */

import DB from 'DB/DBManager.js';
import Client from 'Core/Client.js';
import { affixesOf, rarityKey } from 'UI/Components/AffixRarity/AffixRarity.js';

// ---------------------------------------------------------------- marcas de status (#287)
const flags = new Map();   // nome -> { name, color, rank, label, test }
const live = new Set();    // slots já decorados (os desconectados saem no refreshFlags)

/** Registra (ou troca) uma marca. `test(item)` devolve true quando o item a merece. */
export function addFlag(name, { color, rank = 0, label = '', test }) {
	flags.set(name, { name, color, rank, label, test });
	document.documentElement.style.setProperty(`--ib-flag-${name}`, color);
	refreshFlags();
}
export function removeFlag(name) {
	if (flags.delete(name)) refreshFlags();
}
/** Marca de maior rank que o item passa, ou null. */
export function flagOf(item) {
	let best = null;
	if (!item) return null;
	for (const f of flags.values()) {
		let on = false;
		try { on = !!f.test(item); } catch (_e) { on = false; }
		if (on && (!best || f.rank > best.rank)) best = f;
	}
	return best;
}
/**
 * Onde a marca entra. Quase sempre no próprio slot, que tem o ícone num filho. No Equipamento o ícone é o
 * FUNDO do <button> e nada dentro dele fica abaixo do próprio fundo: o botão vai para dentro de um invólucro
 * (<ins>, que nenhum CSS das janelas estiliza; um <span> pegaria o ".item span" de 80px) e a marca fica atrás
 * dele. O fundo do botão é transparente, então ela aparece só em volta do ícone.
 */
function flagHost(el, need) {
	if (el.tagName !== 'BUTTON') return el;
	const parent = el.parentElement;
	if (parent?.classList.contains('ib-under')) return parent;
	if (!need || !parent) return null;
	const wrap = document.createElement('ins');
	wrap.className = 'ib-under';
	wrap.style.cssFloat = getComputedStyle(el).cssFloat || 'none';   // as colunas do Equipamento flutuam o botão
	el.replaceWith(wrap);
	wrap.append(el);
	return wrap;
}
function paintFlag(el, item) {
	const f = flagOf(item), host = flagHost(el, !!f);
	if (!host) return false;
	let mark = host.querySelector(':scope > i.ib-flag');
	host.classList.toggle('ib-flagged', !!f);
	if (!f) { mark?.remove(); return false; }
	if (!mark) {
		mark = document.createElement('i');
		mark.className = 'ib-flag';
		host.prepend(mark);   // primeiro filho: por baixo de tudo, mesmo onde o z-index empata
	}
	if (mark.dataset.f !== f.name) {
		mark.dataset.f = f.name;
		mark.style.background = `var(--ib-flag-${f.name})`;
	}
	return true;
}
/** Redesenha só as marcas dos slots que ainda estão na tela. */
export function refreshFlags() {
	for (const el of live) {
		if (!el.isConnected) { live.delete(el); continue; }
		paintFlag(el, el.__ibItem);
	}
}

// ---------------------------------------------------------------- visual novo (Armário, épico 69)
let isNew = null;
export function setNew(test) { isNew = test; refreshNew(); }
/** Põe ou tira o "N" de um slot. true = tem. */
function paintNew(el, item) {
	let on = false;
	try { on = !!(isNew && item && item.index !== undefined && isNew(item)); } catch (_e) { on = false; }
	let mark = el.querySelector(':scope > i.ib-novo');
	if (!on) mark?.remove();
	else if (!mark) {
		mark = document.createElement('i');
		mark.className = 'ib-novo';
		mark.textContent = 'N';
		el.append(mark);
	}
	return on;
}
/** A coleção mudou: refaz só o "N" dos slots que ainda estão na tela. */
export function refreshNew() {
	for (const el of live) {
		if (!el.isConnected) { live.delete(el); continue; }
		if (paintNew(el, el.__ibItem)) host(el);
	}
}
/** O selo é absoluto: o slot precisa de position. */
function host(el) {
	const pos = getComputedStyle(el).position;
	if (!pos || pos === 'static') el.classList.add('ib-host');
}

// ItemType: ARMOR 4, WEAPON 5, PETEGG 7, PETARMOR 8, SHADOWGEAR 12
const NON_STACK = new Set([4, 5, 7, 8, 12]);

export function stackable(item) {
	return !!item && !NON_STACK.has(Number(item.type));
}

export function refineText(item) {
	const r = Number(item?.RefiningLevel) || 0;
	return r > 0 ? `+${r}` : '';
}

const CSS = `
.ib-host { position: relative; }
/* marca de status (#287): z-index -1 num contexto isolado = acima do fundo do slot e abaixo de todo o resto */
.ib-flagged { isolation: isolate; }
/* Mochila/Kafra: o brilho de "item novo" (.new_item, 32px, posicionado) cobriria a marca. Ali o ícone tem z-index 2:
   a marca sobe para 1, acima do brilho e ainda abaixo do ícone, da quantidade e dos selos. */
.ib-flagged:has(> .new_item) > i.ib-flag { z-index: 1; }
ins.ib-under { position: relative; display: inline-block; text-decoration: none; line-height: 0; vertical-align: top; }
ins.ib-under > button { position: relative; z-index: 1; }
i.ib-flag {
	position: absolute; top: 0; right: 0; z-index: -1; pointer-events: none;
	width: 11px !important; height: 11px !important; box-sizing: border-box !important; margin: 0; padding: 0;
	clip-path: polygon(0 0, 100% 0, 100% 100%); border-top-right-radius: inherit;
}
i.ib-ref {
	position: absolute; left: 2px; top: 0; z-index: 2; pointer-events: none;
	background: none; color: #fff; font: bold 9px/11px Arial, sans-serif; font-style: normal;
	/* contorno de 1px preto: lê bem em tema claro e escuro sem cobrir o ícone */
	text-shadow: -1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000,
		0 -1px 0 #000, 0 1px 0 #000, -1px 0 0 #000, 1px 0 0 #000;
}
/* grade: 12px; a 15px do topo no slot de 36px (onde a Mochila nativa punha) */
i.ib-grade {
	position: absolute; left: 1px; top: calc(50% - 3px); z-index: 2; pointer-events: none;
	width: 12px; height: 12px; background: center / contain no-repeat;
}
/* nível reduzido: abaixo do canto da trava, à direita */
i.ib-lv {
	position: absolute; right: 2px; top: 13px; z-index: 2; pointer-events: none;
	background: none; color: #ffd27a; font: bold 9px/10px Arial, sans-serif; font-style: normal;
	text-shadow: -1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000;
}
i.ib-lv.ok { color: #5fe08a; }
/* visual novo para o Armário (épico 69); equipamento não mostra quantidade, então o canto é livre */
i.ib-novo {
	position: absolute; right: 0; bottom: 0; z-index: 2; pointer-events: none; width: 11px !important; height: 11px !important; box-sizing: border-box !important;
	border-radius: 50%; background: var(--ui-ac); color: var(--ui-on-ac); font: bold 8px/11px Arial, sans-serif; font-style: normal; text-align: center;
	box-shadow: 0 0 0 1px #000;
}
.ib-nostack > .amount { display: none !important; }
/* bolinhas dos afixos (runas): uma por afixo, cor da raridade (AffixRarity) */
span.ib-aff {
	position: absolute; left: 2px; bottom: 1px; z-index: 2; pointer-events: none;
	display: flex; gap: 0; line-height: 0;
}
span.ib-aff > i {
	/* tamanho TOTAL fixo (4px de cor + borda 1px): janelas com "* { box-sizing }" não encolhem */
	display: block; width: 6px !important; height: 6px !important; box-sizing: border-box !important;
	border-radius: 50%; border: 1px solid #000; background: var(--affix-dot-t0); margin: 0; padding: 0;
}
span.ib-aff > i.t1 { background: var(--affix-dot-t1); }
span.ib-aff > i.t2 { background: var(--affix-dot-t2); }
span.ib-aff > i.t3 { background: var(--affix-dot-t3); }
span.ib-aff > i.t4 { background: var(--affix-dot-t4); }
/* afixo perfeito (#292): valor no teto, qualquer raridade */
span.ib-aff > i.perfect { background: var(--affix-dot-perfect); box-shadow: 0 0 3px var(--affix-dot-perfect); }
/* 5 bolinhas = 30px: cabem no slot de 36px; no botão do Equipamento (28px) encolhem */
`;

function ensureStyle(el, tries = 0) {
	// slot ainda fora da página (janela nossa monta antes de anexar): tenta de novo
	if (!el.isConnected) {
		if (tries < 20) requestAnimationFrame(() => ensureStyle(el, tries + 1));
		return;
	}
	const rootNode = el.getRootNode?.();
	if (!(rootNode instanceof ShadowRoot) && rootNode !== document) return;
	if (rootNode.querySelector('style[data-item-badges]')) return;
	const style = document.createElement('style');
	style.dataset.itemBadges = '1';
	style.textContent = CSS;
	if (rootNode === document) document.head.appendChild(style);
	else rootNode.appendChild(style);
}

/** Selos de um slot. `item` pode ser null (slot vazio: limpa). */
export function decorate(el, item) {
	if (!el) return;
	// Equipamento: o ícone é o fundo do <button>. Tudo (marca, "+N", bolinhas, "▼") vai no invólucro, que
	// a janela emoldura como o slot da Mochila; o botão fica só com o ícone, por cima da marca.
	if (el.tagName === 'BUTTON') el = flagHost(el, true) || el;
	ensureStyle(el);
	el.__ibItem = item;
	if (item) live.add(el); else live.delete(el);
	if (live.size > 4000) for (const old of live) if (!old.isConnected) live.delete(old);
	const flagged = paintFlag(el, item);
	const nostack = !!item && !stackable(item);
	el.classList.toggle('ib-nostack', nostack);
	// inline !important: os temas das janelas estilizam .amount com !important
	const amount = el.querySelector(':scope > .amount');
	if (amount) {
		if (nostack) amount.style.setProperty('display', 'none', 'important');
		else amount.style.removeProperty('display');
	}
	const text = refineText(item);
	let badge = el.querySelector(':scope > i.ib-ref');
	if (!text) badge?.remove();
	else {
		if (!badge) {
			badge = document.createElement('i');
			badge.className = 'ib-ref';
			el.append(badge);
		}
		badge.textContent = text;
	}
	// afixos: só os preenchidos ganham bolinha
	const affs = item ? affixesOf(item) : [];
	let dots = el.querySelector(':scope > span.ib-aff');
	if (!affs.length) dots?.remove();
	else {
		if (!dots) {
			dots = document.createElement('span');
			dots.className = 'ib-aff';
			el.append(dots);
		}
		const keys = affs.map(rarityKey);
		const key = keys.join(',');
		if (dots.dataset.k !== key) {
			dots.dataset.k = key;
			dots.replaceChildren(...keys.map(k => { const d = document.createElement('i'); d.className = k; return d; }));
		}
	}
	// grade (no Equipamento a nativa fica dentro do botão)
	const level = el.classList.contains('ib-under') ? 0 : Math.max(0, Math.min(4, Number(item?.enchantgrade) || 0));
	let grade = el.querySelector(':scope > i.ib-grade');
	if (!level) grade?.remove();
	else {
		if (!grade) {
			grade = document.createElement('i');
			grade.className = 'ib-grade';
			el.append(grade);
		}
		if (grade.dataset.k !== String(level)) {
			const node = grade;
			node.dataset.k = String(level);
			Client.loadFile(`${DB.INTERFACE_PATH}grade_enchant/grade_icon${level}.bmp`, url => {
				if (node.dataset.k === String(level)) node.style.backgroundImage = `url(${url})`;
			});
		}
	}
	// nível reduzido (#248); no Equipamento também (slot de 36px desde a padronização)
	const meta = globalThis.__itemMeta;
	const lv = item && meta?.levelReduction(item) > 0 ? meta.requiredLevel(item) : 0;
	let low = el.querySelector(':scope > i.ib-lv');
	if (!lv) low?.remove();
	else {
		if (!low) {
			low = document.createElement('i');
			low.className = 'ib-lv';
			el.append(low);
		}
		low.textContent = '▼';
		low.classList.toggle('ok', meta.canEquipNow(item) === true);
	}
	const fresh = paintNew(el, item);
	if (text || affs.length || level || lv || flagged || fresh) host(el);
}

/** Todos os `.item[data-index]` de uma raiz. */
export function decorateAll(root, getItem) {
	root?.querySelectorAll?.('.item[data-index]').forEach(el => {
		let item = null;
		try { item = getItem(Number(el.getAttribute('data-index'))); } catch (e) { /* sem item */ }
		decorate(el, item);
	});
}

const ItemBadges = { decorate, decorateAll, stackable, refineText, addFlag, removeFlag, flagOf, refreshFlags, setNew, refreshNew };
globalThis.__itemBadges = ItemBadges;
export default ItemBadges;
