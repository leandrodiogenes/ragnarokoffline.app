/**
 * UI/Components/ItemTooltip/ItemTooltip.js — the shared item hover tooltip.
 *
 * One floating box for the whole client, above every window: it lives in its
 * own shadow root on <body>, is position:fixed, never takes the mouse, and
 * follows the cursor (below-right, flipping at the screen edges) so it never
 * covers the thing being pointed at.
 *
 *   import ItemTooltip from 'UI/Components/ItemTooltip/ItemTooltip.js';
 *   const detach = ItemTooltip.attach(element, 501);          // an item id
 *   ItemTooltip.attach(element, () => inventoryItem);           // or an item, read on hover
 *   ItemTooltip.attach(element, id, { note: () => '12/40' });   // optional extra line
 *   ItemTooltip.show(item, clientX, clientY); ItemTooltip.hide();
 *   ItemTooltip.showAt(item, slotElement, note);                // beside a slot (inventory hover)
 *
 * `item` is an id or an item as the inventory holds it ({ ITID, IsIdentified,
 * RefiningLevel, slot, Options, ... }), so the name carries refine and cards.
 *
 * Layout (como o tooltip do roclassicidle): arte grande do item (ou a
 * ilustração da carta) + nome; "Informação do Mercado" (mod mercado-central,
 * por provedor); descrição (efeito) em azul; atributos (Tipo, Defesa, Peso,
 * Nível necessário, Quem equipa) traduzidos; Cartas (n/slots) com vagas livres;
 * Runas (opções aleatórias, com a raridade da affix-forge).
 *
 * Comparação (como o ItemInfo+ItemCompare nativos do RMB): ao passar o mouse
 * num equipamento que NÃO está vestido, o(s) item(ns) vestido(s) nos mesmos
 * slots aparecem ao lado, com a etiqueta "Equipado". `options.compare === false`
 * desliga.
 *
 * Installed by scripts/mochila/tooltip.py (copied next to this file's CSS and
 * AffixMetadata.json).
 */
import DB from 'DB/DBManager.js';
import Client from 'Core/Client.js';
import css from './ItemTooltip.css?raw';
import TOKENS from 'UI/Components/UiTheme/UiTokens.css?raw';   // prévia num shadow root (#982): o tema forçado precisa dos tokens lá dentro
import { tierOf, nameOf, isPerfect, PERFECT } from 'UI/Components/AffixRarity/AffixRarity.js';
import Equipment from 'UI/Components/Equipment/Equipment.js';
import ItemMeta from 'UI/Components/ItemMeta/ItemMeta.js';
import { placeBoxes } from 'UI/Components/Tooltips/HoverPlace.js';
import TooltipPrefs from 'UI/Components/Tooltips/TooltipPrefs.js';

let host = null;
let box = null;
let current = null;  // the element the shown tooltip belongs to
let lastShow = null; // { item, x, y, options } do que está na tela

// A list redrawn under the mouse removes the hovered element without a
// mouseleave: drop the box once the pointer is no longer over its element.
document.addEventListener('mousemove', event => {
	if (current && (!current.isConnected || !event.composedPath().includes(current))) hide();
}, true);

function ensure() {
	if (box && host?.isConnected) return box;
	host = document.createElement('div');
	host.id = 'ItemTooltip';
	host.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;z-index:2147483000;pointer-events:none';
	globalThis.__uiTheme?.surface(host);   // tema: segue a opção "Tooltips e avisos" (épico 33)
	const shadow = host.attachShadow({ mode: 'open' });
	const style = document.createElement('style');
	style.textContent = css;
	box = document.createElement('div');
	box.className = 'group';
	shadow.append(style, box);
	document.body.appendChild(host);
	return box;
}

const fmt = n => Number(n || 0).toLocaleString('pt-BR');

function el(tag, className, text) {
	const node = document.createElement(tag);
	if (className) node.className = className;
	if (text !== undefined) node.textContent = text;
	return node;
}

/** An id or an inventory item, as the item object the DB helpers take. */
export function asItem(item) {
	if (item && typeof item === 'object') return item.ITID ? item : null;
	const id = Number(item);
	return Number.isInteger(id) && id > 0 ? { ITID: id, IsIdentified: 1, count: 1 } : null;
}

/** The item's display name with refine, slots and cards, or null. */
export function itemName(item) {
	const it = asItem(item);
	if (!it) return null;
	try {
		const name = DB.getItemName(it);
		if (name) return name;
	} catch (e) { /* unknown item: fall through */ }
	return DB.getItemInfo(it.ITID)?.identifiedDisplayName || `Item #${it.ITID}`;
}

function info(item) { return DB.getItemInfo(item.ITID) || null; }
function isCard(item, inf) { return item.type === 6 || !!inf?.illustResourcesName; }

// ---------------------------------------------------------------------------
// Arte (carregada do GRF, com cache; o tooltip redesenha quando chega)
// ---------------------------------------------------------------------------
const artCache = new Map();   // path -> url | null
// prévia do editor (previewInto): quem desenhou pede de novo quando a arte chega, com o rascunho dele por cima (#994)
let previewRefresh = null;
function artArrived() {
	redraw();
	try { previewRefresh?.(); } catch (e) { console.warn('[ItemTooltip] prévia', e); }
}
function loadArt(path) {
	if (artCache.has(path)) return artCache.get(path);
	artCache.set(path, undefined);
	try {
		Client.loadFile(path, url => { artCache.set(path, url || null); artArrived(); }, () => { artCache.set(path, null); artArrived(); });
	} catch (e) { artCache.set(path, null); }
	return undefined;
}
function artUrl(item, inf) {
	if (!inf) return null;
	const res = item.IsIdentified === 0 ? inf.unidentifiedResourceName : inf.identifiedResourceName;
	if (isCard(item, inf) && inf.illustResourcesName) {
		const card = loadArt(`${DB.INTERFACE_PATH}cardbmp/${inf.illustResourcesName}.bmp`);
		if (card) return card;
		if (card === undefined) return undefined;
	}
	return res ? loadArt(`${DB.INTERFACE_PATH}collection/${res}.bmp`) : null;
}

// ---------------------------------------------------------------------------
// Descrição: efeito (antes da linha "_____") e atributos (depois), traduzidos
// ---------------------------------------------------------------------------
const LABELS = {
	type: 'Tipo', class: 'Tipo', 'item class': 'Tipo', 'compound on': 'Utilização', 'compound': 'Utilização',
	weight: 'Peso', defense: 'Defesa', def: 'Defesa', attack: 'Ataque', atk: 'Ataque', 'magic attack': 'ATQM', matk: 'ATQM',
	'weapon level': 'Nível da Arma', 'armor level': 'Nível da Armadura', 'required level': 'Nível necessário',
	'base level': 'Nível necessário', 'level requirement': 'Nível necessário', 'required lv': 'Nível necessário', 'req. level': 'Nível necessário',
	jobs: 'Quem equipa', job: 'Quem equipa', 'applicable job': 'Quem equipa', 'applicable jobs': 'Quem equipa',
	property: 'Propriedade', element: 'Propriedade', location: 'Posição', position: 'Posição', slot: 'Slots', slots: 'Slots',
	'equipped on': 'Posição', refinable: 'Refinável', 'cannot be refined': 'Refinável', durability: 'Durabilidade',
	'insert into': 'Encaixa em', 'insert on': 'Encaixa em'
};
const VALUES = {
	card: 'Carta', armor: 'Armadura', accessory: 'Acessório', weapon: 'Arma', headgear: 'Chapéu', shield: 'Escudo',
	garment: 'Capa', footgear: 'Calçado', shoes: 'Calçado', neutral: 'Neutro', fire: 'Fogo', water: 'Água', wind: 'Vento',
	earth: 'Terra', holy: 'Sagrado', shadow: 'Sombrio', ghost: 'Fantasma', poison: 'Veneno', undead: 'Morto-vivo',
	usable: 'Usável', healing: 'Cura', etc: 'Diversos', 'etc.': 'Diversos', ammunition: 'Munição', arrow: 'Flecha',
	'upper headgear': 'Topo', 'middle headgear': 'Meio', 'lower headgear': 'Baixo', 'every job': 'Todas as classes',
	'all jobs': 'Todas as classes', 'all classes': 'Todas as classes', yes: 'Sim', no: 'Não', 'pet egg': 'Ovo de mascote'
};
const strip = s => String(s || '').replace(/\^[0-9a-fA-F]{6}/g, '');
const escape = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// cores escuras do texto original ficam ilegíveis no fundo escuro
// alguns códigos comuns com tom escolhido a dedo; o resto passa por `lighten`
const READABLE = {
	'0000ff': '7fb2ff', 'ff0000': 'ff8a7a', '777777': 'a8a8a8', '000088': '8fb6ff',
	'006400': '7ee08f', '663399': 'c39cff', 'cc6600': 'ffb36b',
};
/** Mantém o tom (matiz/saturação) e sobe a luminosidade até ler bem no fundo escuro. */
function lighten(hex) {
	const n = parseInt(hex, 16);
	let r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
	const max = Math.max(r, g, b), min = Math.min(r, g, b);
	let h = 0, s = 0, l = (max + min) / 2;
	if (l >= 0.62) return hex;
	if (max !== min) {
		const d = max - min;
		s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
		h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
		h /= 6;
	}
	l = 0.72;
	s = Math.min(s, 0.85);
	const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
	const f = t => {
		t = (t + 1) % 1;
		const v = t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p;
		return Math.round(v * 255).toString(16).padStart(2, '0');
	};
	return s === 0 ? f(0).repeat(3) : f(h + 1 / 3) + f(h) + f(h - 1 / 3);
}
// Tooltip escuro: as cores escuras do texto original ficam ilegíveis e sobem a luminosidade.
// Tooltip claro (tema claro com "Tooltips e avisos: Seguem o tema"): as cores originais do jogo, feitas para o fundo branco,
// voltam; só as quase brancas escurecem.
let forcedTip = null;   // prévia do editor de itens (#982): 'dark' | 'light' só durante o previewInto
function lightTip() {
	if (forcedTip) return forcedTip === 'light';
	const t = globalThis.__uiTheme?.get?.();
	return Boolean(t && t.resolved === 'light' && t.tips !== 'dark');
}
function darken(hex) {
	const n = parseInt(hex, 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
	if ((Math.max(r, g, b) + Math.min(r, g, b)) / 510 < 0.7) return hex;
	return [r, g, b].map(v => Math.round(v * 0.55).toString(16).padStart(2, '0')).join('');
}
function readable(line) {
	const light = lightTip();
	return line.replace(/\^([0-9a-fA-F]{6})/g, (m, hex) => {
		const k = hex.toLowerCase();
		if (k === '000000') return '';
		return '^' + (light ? darken(k) : (READABLE[k] || lighten(k)));
	});
}
// Um BLOCO inteiro de cada vez (como o ItemInfo nativo): as tags
// <NAVI>texto<INFO>dados</INFO></NAVI> costumam vir quebradas em várias
// linhas, e processar linha a linha deixava as tags cruas no tooltip.
function blockHtml(lines) {
	let text = lines.filter(l => strip(l).trim()).join('\n');
	if (!text) return '';
	// quebras de linha DENTRO de uma tag somem (o nativo mostra o link numa linha só)
	text = text.replace(/<(NAVI|URL|TIPBOX)>[\s\S]*?<\/\1>/g, m => m.replace(/\s*\n\s*/g, ''));
	// ^000000 "volta à cor normal": aqui a cor normal é o azul da descrição
	let html = escape(readable(text.replace(/\^000000/gi, '^8fc1ff')));
	try { html = DB.formatMsgToHtml(DB.formatDescriptionTags ? DB.formatDescriptionTags(html) : html); } catch (e) { /* texto puro */ }
	return html.replace(/\n/g, '<br>');
}

function description(item, inf) {
	const lines = (item.IsIdentified === 0 ? inf.unidentifiedDescriptionName : inf.identifiedDescriptionName) || [];
	const arr = Array.isArray(lines) ? lines : String(lines).split('\n');
	const statRe = /^\s*([A-Za-z][A-Za-z .]{1,24}?)\s*:\s*(.+)$/;
	const known = l => { const m = statRe.exec(strip(l)); return !!(m && LABELS[m[1].trim().toLowerCase()]); };
	const filled = b => b.filter(l => strip(l).trim());
	// "Requirement:" + "Base Level 230" + classes: o bloco de requisitos (#307)
	const isReq = b => /^requirements?\s*:/i.test(strip(filled(b)[0] || '').trim());
	// separa em blocos pelas linhas "_____"
	const blocks = [[]];
	for (const l of arr) {
		if (/^_{4,}/.test(strip(l).trim())) blocks.push([]);
		else blocks[blocks.length - 1].push(l);
	}
	// #307: os blocos do fim que são só atributos ou requisitos viram atributos (antes só o
	// último contava, e "Type/Defense/Weight" + "Requirement" apareciam duas vezes)
	let end = blocks.length;
	const tail = [];
	while (end > 1) {
		const b = blocks[end - 1], f = filled(b);
		const last = end === blocks.length;
		if (!f.length || isReq(b) || (last ? f.some(known) : f.every(known))) { tail.unshift(b); end--; }
		else break;
	}
	if (tail.length) {
		const stats = [];
		for (const b of tail) stats.push(...(isReq(b) ? parseReq(filled(b)) : parseStats(b, statRe)));
		return { effect: blocks.slice(0, end), stats };
	}
	// sem bloco de atributos: os atributos são as últimas linhas "Rótulo : valor" conhecidas
	const last = blocks[blocks.length - 1];
	let cut = last.length;
	for (let i = last.length - 1; i >= 0; i--) {
		if (known(last[i])) cut = i; else if (strip(last[i]).trim()) break;
	}
	return { effect: [...blocks.slice(0, -1), last.slice(0, cut)], stats: parseStats(last.slice(cut), statRe) };
}
/** "Requirement: None" | "Requirement:" / "Base Level 230" / "Meister" -> atributos. */
function parseReq(lines) {
	const out = [], jobs = [];
	const first = strip(lines[0]).trim().replace(/^requirements?\s*:\s*/i, '');
	for (const raw of [first, ...lines.slice(1).map(l => strip(l).trim())]) {
		if (!raw || /^none$/i.test(raw)) continue;
		const lv = /^base level\s*:?\s*(\d+)/i.exec(raw);
		if (lv) out.push(['Nível necessário', lv[1]]);
		else jobs.push(VALUES[raw.toLowerCase()] || raw);
	}
	if (jobs.length) out.push(['Quem equipa', jobs.join(', ')]);
	return out;
}
function parseStats(lines, re) {
	const out = [];
	for (const raw of lines) {
		const t = strip(raw).trim();
		if (!t) continue;
		const m = re.exec(t);
		if (!m) { out.push([null, t]); continue; }
		const key = m[1].trim().toLowerCase();
		const value = m[2].trim();
		out.push([LABELS[key] || m[1].trim(), VALUES[value.toLowerCase()] || value]);
	}
	return out;
}

// ---------------------------------------------------------------------------
// Seções (em ordem). Cada uma recebe (item, options) e devolve um nó ou null.
// ---------------------------------------------------------------------------
function header(item) {
	const inf = info(item);
	const head = el('div', 'head');
	const art = el('div', isCard(item, inf) ? 'art card' : 'art');
	const url = artUrl(item, inf);
	if (url) {
		const img = el('img');
		img.src = url;
		img.alt = '';
		art.append(img);
	}
	const name = el('div', 'name', itemName(item));
	if (item.IsIdentified === 0) name.classList.add('grey');
	for (const fn of subtitleFns) {
		let text = null;
		try { text = fn(item); } catch (_e) { text = null; }
		if (text) name.append(el('div', 'sub', text));
	}
	head.append(art, name);
	return head;
}

// Linha logo abaixo do nome (ex.: o nome dado à Caixa de Itens, #191). Provedor: item -> texto ou null.
const subtitleFns = [];
export function addSubtitle(fn) { if (typeof fn === 'function' && !subtitleFns.includes(fn)) subtitleFns.push(fn); }

// Atributos em grade de 2 por linha (#307); valor longo ocupa a linha toda.
const SHORT = { 'Nível necessário': 'Nível nec.', 'Nível da Armadura': 'Nível arm.', 'Nível da Arma': 'Nível arma', 'Nível máximo': 'Nível máx.' };
function stats(item) {
	const inf = info(item);
	if (!inf) return null;
	const list = metaStats(item, description(item, inf).stats);
	if (!list.length) return null;
	const grid = el('div', 'sgrid');
	for (const [label, value] of list) {
		const v = String(value);
		const cell = el('div', !label || v.length > 13 || label === 'Quem equipa' ? 'st full' : 'st');
		if (label) cell.append(el('span', 'lab', SHORT[label] || label));
		cell.append(el('span', 'val', v));
		grid.append(cell);
	}
	return grid;
}

// ---------------------------------------------------------------------------
// #308: o que vale agora. A descrição é cortada em trechos pelos cabeçalhos
// conhecidos (refino, "a cada N refinos", grade, conjunto); cada trecho acende
// (verde), apaga (não alcançado) ou fica neutro. Nada é escondido.
// ---------------------------------------------------------------------------
const REFINE_AT = [/^refine level\s*\+?(\d+)/i, /^when refined to\s*\+?(\d+)/i, /^at refine level\s*\+?(\d+)/i,
	/^if (?:the )?refine(?:d| level| rate)?(?: is)?\s*\+?(\d+)\s*or (?:higher|more)/i];
const REFINE_EVERY = /^(?:for each|for every|every)\s+(\d+)\s+refine levels?/i;
// #990: "For every 10 Base Levels:" -> o bônus multiplicado pelo nível de base do personagem, como o "a cada N refinos"
const LEVEL_EVERY = /^(?:for each|for every|every)\s+(\d+)\s+base levels?/i;
const GRADE_LINE = /^\[grade\s+([dcba])\]/i;
const SET_LINE = /^when equipped (?:together )?with\s+(.+?)\s*:?\s*$/i;
const GRADE_IX = { d: 1, c: 2, b: 3, a: 4 };

function headOf(t) {
	for (const re of REFINE_AT) { const m = re.exec(t); if (m) return { kind: 'at', n: Number(m[1]) }; }
	let m = REFINE_EVERY.exec(t);
	if (m) return { kind: 'every', n: Number(m[1]) };
	if ((m = LEVEL_EVERY.exec(t))) return { kind: 'level', n: Number(m[1]) };
	if ((m = GRADE_LINE.exec(t))) return { kind: 'grade', g: GRADE_IX[m[1].toLowerCase()], name: m[1].toUpperCase() };
	if ((m = SET_LINE.exec(t))) return { kind: 'set', pieces: m[1] };
	return null;
}
function segments(lines) {
	const out = [];
	let cur = { head: null, lines: [] }, inSet = false;
	for (const l of lines) {
		const h = inSet ? null : headOf(strip(l).trim());
		if (h) {
			if (cur.lines.length) out.push(cur);
			cur = { head: h, lines: [l] };
			// dentro de um conjunto, "For each 3 Refine Levels of equipped Weapon" é de outra peça
			inSet = h.kind === 'set';
		} else cur.lines.push(l);
	}
	if (cur.lines.length) out.push(cur);
	return out;
}
/** Nome (minúsculo, sem "[1]") -> está numa mão (arma), de tudo que está vestido, cartas inclusas. */
function wornNames() {
	const names = new Map();
	if (!Equipment?.isInEquipList) return names;
	const seen = new Set();
	const add = (id, hand) => {
		const n = DB.getItemInfo(id)?.identifiedDisplayName;
		if (n) { const k = n.replace(/\s*\[\d+\]\s*$/, '').toLowerCase(); names.set(k, names.get(k) || hand); }
	};
	for (let bit = 0; bit < 23; bit++) {
		const mask = 1 << bit;
		let eq = null;
		try { eq = Equipment.isInEquipList(mask); } catch (e) { eq = null; }
		if (!eq || seen.has(eq)) continue;
		seen.add(eq);
		add(eq.ITID, mask === 2 || (mask === 32 && ItemMeta.get(eq)?.type === 'Weapon'));
		const c1 = eq.slot?.card1;
		if (![0x00ff, 0x00fe, 0xff00].includes(c1)) for (const k of ['card1', 'card2', 'card3', 'card4']) if (eq.slot?.[k]) add(eq.slot[k], false);
	}
	return names;
}
// prévia do editor com "Conjunto equipado" (#987): toda peça conta como vestida
const ALL_WORN = new Map();
let previewSet = null;
function pieceWorn(piece, worn) {
	if (worn === ALL_WORN) return true;
	let p = strip(piece).toLowerCase().trim();
	// "any Dim Glacier weapon": qualquer arma vestida com esse nome
	const weapon = /\bweapons?$/.test(p) && /^(?:any|a|an)\s/.test(p);
	p = p.replace(/^(?:any|a|an)\s+/, '').replace(/\s+(?:class\s+)?weapons?$/, '').trim();
	if (!p) return false;
	for (const [n, hand] of worn) {
		if (weapon && !hand) continue;
		if (n.includes(p) || (n.length > 4 && p.includes(n))) return true;
	}
	return false;
}
// #991: a conta no fim de CADA linha de bônus ("ATK + 1" ×265 -> "ATK + 1 → +265"), marcada com \u0001...\u0002 no texto cru
// e trocada por <span class="calc"> depois do blockHtml. Vale até a linha em branco ou o próximo cabeçalho.
const CALC_A = '\u0001', CALC_B = '\u0002';
function lineValues(raw, k) {
	const t = strip(raw);
	const neg = /\b(decreas|reduc)/i.test(t);
	const num = v => String(Math.round(v * 10) / 10).replace('.', ',');
	const out = [];
	for (const m of t.matchAll(/([+\-−])\s?(\d+(?:\.\d+)?)(%?)/g)) out.push(`${m[1] === '+' ? '+' : '−'}${num(Number(m[2]) * k)}${m[3]}`);
	if (!out.length) for (const m of t.matchAll(/\bby\s+(\d+(?:\.\d+)?)(%?)/gi)) out.push(`${neg ? '−' : '+'}${num(Number(m[1]) * k)}${m[2]}`);
	return out.slice(0, 3).join(', ');
}
/** Linhas com a conta de cada uma; `from` = índice da 1ª linha de bônus (depois do cabeçalho). */
function calcLines(lines, from, k) {
	const out = lines.slice();
	for (let i = from; i < out.length; i++) {
		const t = strip(out[i]).trim();
		if (!t || headOf(t)) break;
		const v = lineValues(out[i], k);
		if (v) out[i] = `${out[i]}${CALC_A}${v}${CALC_B}`;
	}
	return out;
}
const calcHtml = html => html.replace(/\u0001([^\u0002]*)\u0002/g, (m, v) => ` <span class="calc">→ ${v}</span>`);
// "POW +1, CON +1" ×5 -> "POW +5, CON +5"; "by 5%" ×3 -> "+15%"
function multiplied(lines, k) {
	const parts = [];
	const num = v => String(Math.round(v * 10) / 10).replace('.', ',');
	for (const raw of lines) {
		const t = strip(raw);
		const neg = /\b(decreas|reduc)/i.test(t);
		for (const m of t.matchAll(/(?:([A-Za-z][A-Za-z.]{0,10})\s*)?([+\-−])\s?(\d+(?:\.\d+)?)(%?)/g)) {
			parts.push(`${m[1] ? `${m[1]} ` : ''}${m[2] === '+' ? '+' : '−'}${num(Number(m[3]) * k)}${m[4]}`);
		}
		for (const m of t.matchAll(/\bby\s+(\d+(?:\.\d+)?)(%?)/gi)) parts.push(`${neg ? '−' : '+'}${num(Number(m[1]) * k)}${m[2]}`);
	}
	return parts.slice(0, 4).join(', ');
}
function segHtml(seg, ctx) {
	const h = seg.head;
	let lines = seg.lines;
	// a cada N refinos / N níveis: a conta em cada linha (#991)
	if (h && !ctx.isCard && h.kind === 'every' && ctx.refine !== null && Math.floor(ctx.refine / h.n) > 1) lines = calcLines(lines, 1, Math.floor(ctx.refine / h.n));
	if (h?.kind === 'level' && ctx.level && Math.floor(ctx.level / h.n) > 1) lines = calcLines(lines, 1, Math.floor(ctx.level / h.n));
	// dentro de um conjunto, "Every N Base Levels:" também calcula (o nível é do personagem, não de outra peça)
	if (h?.kind === 'set' && ctx.level) {
		for (let i = 1; i < lines.length; i++) {
			const m = LEVEL_EVERY.exec(strip(lines[i]).trim());
			const k = m ? Math.floor(ctx.level / Number(m[1])) : 0;
			if (k > 1) {
				lines = calcLines(lines, i + 1, k);
				lines[i] = `${lines[i]}${CALC_A}×${k} (Nv ${ctx.level})${CALC_B}`;
			}
		}
	}
	const html = calcHtml(blockHtml(lines));
	if (!html) return '';
	if (!h) return `<div class="seg">${html}</div>`;
	let state = '', tag = '', extra = '';
	if (h.kind === 'at' || h.kind === 'every') {
		if (ctx.isCard) { state = 'neutral'; tag = '<span class="tag no">refino do equipamento</span>'; }
		else if (ctx.refine !== null) {
			if (h.kind === 'at') {
				state = ctx.refine >= h.n ? 'on' : 'off';
				tag = state === 'on' ? '<span class="tag ok">✓ ativo</span>' : `<span class="tag no">falta +${h.n - ctx.refine}</span>`;
			} else {
				const k = Math.floor(ctx.refine / h.n);
				state = k > 0 ? 'on' : 'off';
				tag = k > 0 ? `<span class="tag ok">+${ctx.refine}</span>` : `<span class="tag no">falta +${h.n - ctx.refine}</span>`;
				// a conta vai em cada linha (calcLines, #991); ×1 repetiria o texto
			}
		}
	} else if (h.kind === 'level') {
		if (ctx.level) {
			const k = Math.floor(ctx.level / h.n);
			state = k > 0 ? 'on' : 'off';
			tag = k > 0 ? `<span class="tag ok">Nv ${ctx.level}</span>` : `<span class="tag no">falta Nv ${h.n - ctx.level}</span>`;
			// a conta vai em cada linha (calcLines, #991)
		}
	} else if (h.kind === 'grade') {
		if (ctx.grade !== null) {
			state = ctx.grade >= h.g ? 'on' : 'off';
			tag = state === 'on' ? '<span class="tag ok">✓</span>' : `<span class="tag no">grade ${h.name}</span>`;
		}
	} else if (h.kind === 'set') {
		const pieces = strip(h.pieces).split(/\s*,\s*|\s+and\s+/i).map(s => s.trim()).filter(Boolean);
		if (pieces.length && ctx.worn) {
			const have = pieces.map(p => pieceWorn(p, ctx.worn));
			const n = have.filter(Boolean).length;
			state = n === pieces.length ? 'on' : 'off';
			tag = state === 'on' ? '<span class="tag ok">conjunto ✓</span>' : `<span class="tag no">conjunto ${n + 1}/${pieces.length + 1}</span>`;
			extra = `<div class="pieces">${pieces.map((p, i) => `<span class="pc ${have[i] ? 'y' : 'n'}">${have[i] ? '✓' : '✗'} ${escape(p)}</span>`).join('')}</div>`;
		}
	}
	if (!state) return `<div class="seg">${html}</div>`;
	if (h.kind === 'set') {
		// as peças logo abaixo da linha "When equipped with ...:"
		const cut = html.indexOf('<br>');
		return `<div class="seg blk ${state}">${tag}${cut < 0 ? html + extra : html.slice(0, cut) + extra + html.slice(cut + 4)}</div>`;
	}
	return `<div class="seg blk ${state}">${tag}${html}${extra}</div>`;
}

function desc(item) {
	const inf = info(item);
	if (!inf) return null;
	const { effect } = description(item, inf);
	// refino/grade só de uma cópia de verdade (item criado só pelo id fica neutro)
	const copy = typeof item.RefiningLevel === 'number';
	const ctx = {
		isCard: isCard(item, inf),
		refine: copy ? item.RefiningLevel : null,
		grade: copy ? Number(item.enchantgrade) || 0 : null,
		worn: null,
		level: Number(ItemMeta.player()?.level) || 0,
	};
	if (effect.some(b => b.some(l => SET_LINE.test(strip(l).trim())))) ctx.worn = previewSet === 'all' ? ALL_WORN : wornNames();
	const eff = effect.map(b => segments(b).map(s => segHtml(s, ctx)).join('')).filter(Boolean);
	if (!eff.length) return null;
	const d = el('div', 'desc');
	d.innerHTML = eff.join('<div class="dsep"></div>');
	return d;
}

// #169: Tipo, Posição, Peso, Nível necessário e Quem equipa vêm do item_db do
// servidor (ItemMeta), não da descrição. O nível é o EFETIVO da cópia (afixo 500).
const META_LABELS = new Set(['Tipo', 'Posição', 'Peso', 'Nível necessário', 'Quem equipa']);
function metaStats(item, parsed) {
	const m = ItemMeta.get(item);
	if (!m) return parsed;
	const rest = parsed.filter(([label]) => !META_LABELS.has(label));
	const head = [['Tipo', ItemMeta.typeText(item)]];
	const tail = [['Peso', (Math.round(m.weight * 10) / 10).toLocaleString('pt-BR')]];
	if (m.equip) {
		const base = ItemMeta.requiredBase(item), lv = ItemMeta.requiredLevel(item);
		if (lv) tail.push(['Nível necessário', lv !== base ? `${lv} (base ${base}, −${base - lv} pelo afixo)` : String(lv)]);
		if (m.elvMax) tail.push(['Nível máximo', String(m.elvMax)]);
		const who = ItemMeta.jobsText(item);
		if (who) tail.push(['Quem equipa', who]);
	}
	return [...head, ...rest, ...tail];
}

function cards(item) {
	const inf = info(item);
	const slots = Number(inf?.slotCount) || 0;
	const c1 = item.slot?.card1 || 0;
	// arma forjada/criada/nomeada: os "slots" guardam outra coisa
	if (!slots || [0x00ff, 0x00fe, 0xff00].includes(c1)) return null;
	const ids = [item.slot?.card1, item.slot?.card2, item.slot?.card3, item.slot?.card4].map(x => Number(x) || 0);
	const used = ids.slice(0, slots).filter(Boolean).length;
	const wrap = el('div', 'cards');
	wrap.append(el('div', 'sec', `Cartas (${used}/${slots})`));
	for (let i = 0; i < slots; i++) {
		const cid = ids[i];
		const cinf = cid ? DB.getItemInfo(cid) : null;
		const row = el('div', cid ? 'slot full' : 'slot free');
		// #310: os mesmos ícones do Ver detalhe (ItemInfo nativo): o da carta e o da vaga vazia
		const file = cid ? (cinf?.identifiedResourceName ? `item/${cinf.identifiedResourceName}.bmp` : null) : 'empty_card_slot.bmp';
		const url = file ? loadArt(`${DB.INTERFACE_PATH}${file}`) : null;
		const icon = el('span', 'cicon');
		if (url) icon.style.backgroundImage = `url(${url})`;
		row.append(icon, el('span', '', cid ? (cinf?.identifiedDisplayName || `Carta #${cid}`) : 'Vaga livre'));
		wrap.append(row);
	}
	return wrap;
}

// Encantamentos: itens-carta além das vagas, menos o Selo. A Forja registra o
// texto do efeito dos dela; os outros mostram só o nome.
let enchantFn = null;
export function setEnchantText(fn) { enchantFn = fn; }
function enchants(item) {
	const ids = [item.slot?.card1, item.slot?.card2, item.slot?.card3, item.slot?.card4].map(x => Number(x) || 0);
	if (![4, 5].includes(Number(item.type)) || [0x00ff, 0x00fe, 0xff00].includes(ids[0])) return null;
	const list = ids.slice(Number(info(item)?.slotCount) || 0).filter(id => id && !(id >= 59901 && id <= 59906));
	if (!list.length) return null;
	const wrap = el('div', 'cards');
	wrap.append(el('div', 'sec', 'Encantamentos'));
	for (const id of list) {
		const row = el('div', 'slot full');
		row.append(el('i', '', '▪'), el('span', '', enchantFn?.(id) || DB.getItemInfo(id)?.identifiedDisplayName || `Encantamento #${id}`));
		wrap.append(row);
	}
	return wrap;
}

// Selo de Indestrutibilidade (mod selo-indestrutivel): item-carta 59901-59906
// gravado num espaço além dos slots, por isso não aparece em "Cartas".
function seal(item) {
	const ids = [item.slot?.card1, item.slot?.card2, item.slot?.card3, item.slot?.card4].map(x => Number(x) || 0);
	if ([0x00ff, 0x00fe, 0xff00].includes(ids[0]) || !ids.some(id => id >= 59901 && id <= 59906)) return null;
	const wrap = el('div', 'seal');
	wrap.append(el('b', '', '⛨ Indestrutível'), el('span', '', 'Não quebra em combate enquanto equipada.'));
	return wrap;
}


// ---------------------------------------------------------------------------
// Banco de afixos (Oficina de Afixos). A Oficina registra um provedor que
// devolve { entries: Map('<id>_<valor>_<param>' -> unidades), used, limit } ou
// null enquanto não carregou. Sem provedor/dados, as runas ficam sem selo
// (nunca um "NOVO" falso). Todos os afixos do pool são "maior = melhor".
// ---------------------------------------------------------------------------
let bankFn = null;
let bankIndexOf = null, bankIndex = null;   // índice por id_param, refeito quando o Map muda
export function setAffixBank(fn) { bankFn = fn; }

function bankLookup(entries) {
	if (bankIndexOf === entries && bankIndex) return bankIndex;
	bankIndex = new Map();
	for (const [key, qty] of entries) {
		const [id, value, param] = key.split('_').map(Number);
		const k = `${id}_${param}`;
		const cur = bankIndex.get(k) || { best: -Infinity, units: 0 };
		cur.units += qty;
		if (value > cur.best) cur.best = value;
		bankIndex.set(k, cur);
	}
	bankIndexOf = entries;
	return bankIndex;
}
const isPct = id => { try { return /%%|%$/.test(String(DB.getOptionName(id) || '')); } catch (e) { return false; } };

function runes(item) {
	const opts = (item.Options || []).filter(o => o && o.index > 0);
	if (!opts.length) return null;
	const bank = bankFn && !TooltipPrefs.isOff('item.bank') ? bankFn() : null;
	const index = bank?.entries ? bankLookup(bank.entries) : null;
	const wrap = el('div', 'runes');
	const head = el('div', 'sec rhead');
	head.append(el('span', '', 'Runas'));
	const box2 = el('div', 'rbox');
	let news = 0, ups = 0;
	for (const o of opts) {
		let text;
		try { text = String(DB.getOptionName(o.index) || `Opção #${o.index}`).replace('%d', o.value).replace('%%', '%'); }
		catch (e) { text = `Opção #${o.index} ${o.value}`; }
		const tier = tierOf(o), perfect = isPerfect(o);
		const row = el('div', `rune t${tier}${perfect ? ' perfect' : ''}`);
		const rt = el('span', 'rt', strip(text));
		row.append(el('i', '', '◆'), rt);
		// perfeito (#292): cor própria e o nome junto da raridade ("Comum • Perfeito")
		if (tier || perfect) row.append(el('b', '', [nameOf(tier), perfect && PERFECT.name].filter(Boolean).join(' • ')));
		if (index) {
			const have = index.get(`${o.index}_${Number(o.param) || 0}`);
			const value = Number(o.value) || 0;
			const unit = isPct(o.index) ? '%' : '';
			const line = el('div', 'bk');
			if (!have) {
				news++;
				row.classList.add('new');
				rt.append(el('em', 'badge', 'NOVO'));
				line.append(el('span', '', 'Banco: nenhum'));
			} else {
				const diff = value - have.best;
				if (diff > 0) { ups++; row.classList.add('up'); rt.append(el('em', 'badge', `▲ +${diff}`)); }
				else if (diff === 0) { row.classList.add('eq'); rt.append(el('em', 'badge', '= igual')); }
				else { row.classList.add('down'); rt.append(el('em', 'badge', `▼ −${-diff}`)); }
				const best = el('span', '', 'Banco: melhor ');
				best.append(el('b', diff > 0 ? 'lo' : diff < 0 ? 'hi' : '', `${have.best}${unit}`));
				line.append(best, el('span', '', `${have.units} ${have.units === 1 ? 'unidade' : 'unidades'}`));
			}
			row.append(line);
		}
		box2.append(row);
	}
	if (index) {
		const sum = el('span', 'rsum');
		if (news) sum.append(el('span', 's-new', `★ ${news} ${news === 1 ? 'novo' : 'novos'}`));
		if (ups) sum.append(el('span', 's-up', `▲ ${ups} ${ups === 1 ? 'melhor' : 'melhores'}`));
		if (!news && !ups) sum.append(el('span', 's-none', 'nada novo'));
		head.append(sum);
	}
	wrap.append(head, box2);
	if (index) wrap.append(el('div', 'rbank', `Banco de afixos: ${bank.used ?? bank.entries.size}${bank.limit ? `/${bank.limit}` : ''}`));
	return wrap;
}

// ---------------------------------------------------------------------------
// Grade do equipamento comum (Forja do Midgard). A Forja registra um provedor
// id -> [texto de D, C, B, A] ou null (grade nativa). Guardado por item até a
// configuração mudar (resetGrades); só itens com grade perguntam.
// ---------------------------------------------------------------------------
const GRADE_NAMES = ['', 'D', 'C', 'B', 'A'];
let gradeFn = null;
const gradeCache = new Map();   // id -> { texts, failed: quando a pergunta falhou }
export function setGrade(fn) { gradeFn = fn; }
export function resetGrades() { gradeCache.clear(); }

function grade(item) {
	const level = Number(item.enchantgrade) || 0, id = item.ITID;
	if (!gradeFn || !GRADE_NAMES[level] || TooltipPrefs.isOff('item.grade')) return null;
	const hit = gradeCache.get(id);
	if (!hit || (hit.failed && Date.now() - hit.failed > 30000)) {
		const mine = { texts: null };
		gradeCache.set(id, mine);
		Promise.resolve(gradeFn(id)).then(texts => { mine.texts = texts; if (texts) redraw(); }).catch(() => { mine.failed = Date.now(); });
		return null;
	}
	if (!hit.texts) return null;
	const wrap = el('div', 'seal');
	wrap.append(el('b', '', `Grade ${GRADE_NAMES[level]}`), el('span', '', hit.texts[level - 1]));
	return wrap;
}

// ---------------------------------------------------------------------------
// Álbum de Cartas (Midgard, DEC-29). A AlbumWindow registra um provedor
// id -> { have, need, extra, tier, done, bonus, combos, source, natural } ou null
// (não é carta do álbum, ou ainda carregando: o provedor chama redraw ao chegar).
// ---------------------------------------------------------------------------
let albumFn = null;
export function setAlbum(fn) { albumFn = fn; }
/** Dado do Álbum de uma carta (o tooltip de monstro e o de mapa mostram "1/3"), ou null. */
export function albumOf(id) { try { return albumFn ? albumFn(Number(id)) : null; } catch (_e) { return null; } }

function album(item) {
	if (!albumFn || TooltipPrefs.isOff('item.album')) return null;
	let d = null;
	try { d = albumFn(item.ITID); } catch (_e) { d = null; }
	if (!d) return null;
	const wrap = el('div', 'album');
	const head = el('div', 'ahead');
	head.append(el('b', '', 'Álbum de Cartas'), el('em', d.done ? 'ok' : '', d.done ? `✓ ${d.have}${d.extra ? ` (+${d.extra} extras)` : ''}` : `${d.have} de ${d.need}`));
	wrap.append(head);
	if (d.bonus) wrap.append(el('span', '', `${d.done ? 'Dá' : 'Ao completar'}: ${d.bonus}`));
	if (d.combos) wrap.append(el('span', '', `Combos: ${d.combos}`));
	if (!d.natural) wrap.append(el('span', 'loose', d.source));
	return wrap;
}

// ---------------------------------------------------------------------------
// Atlas de mapas (#344): onde o item cai. A AtlasWindow registra um provedor
// id -> { where: [[mapa ou título, por 100 abates, é o mapa atual]], more } ou null
// (item que não cai de monstro de mapa, ou ainda perguntando: o provedor chama redraw).
// ---------------------------------------------------------------------------
let atlasFn = null;
export function setAtlas(fn) { atlasFn = fn; }

function atlas(item) {
	if (!atlasFn || TooltipPrefs.isOff('item.atlas')) return null;
	let d = null;
	try { d = atlasFn(item.ITID); } catch (_e) { d = null; }
	if (!d?.where?.length) return null;
	const wrap = el('div', 'atlas');
	const head = el('div', 'ahead');
	head.append(el('b', '', 'Atlas: onde cai'), el('em', '', 'a cada 100 abates'));
	wrap.append(head);
	for (const [label, per, here] of d.where) {
		const line = el('div', `aline${here ? ' here' : ''}`);
		line.append(el('span', '', label), el('i', '', per > 0 && per < 0.01 ? '<0,01' : per.toLocaleString('pt-BR', { maximumFractionDigits: per >= 10 ? 0 : per >= 1 ? 1 : 2 })));
		wrap.append(line);
	}
	if (d.more) wrap.append(el('span', 'more', `e mais ${d.more} ${d.more === 1 ? 'mapa' : 'mapas'} no Atlas`));
	return wrap;
}

function note(item, options) {
	const text = typeof options.note === 'function' ? options.note() : options.note;
	if (!text) return null;
	return el('div', 'note', text);
}

/**
 * Builders do painel da esquerda, em ordem. Cada um recebe (item, options) e
 * devolve um nó ou null. Acrescente um aqui para o tooltip crescer em toda tela.
 * A descrição do client (`desc`) é a coluna da direita (#307): fica embaixo
 * quando a caixa cabe em uma coluna e ao lado quando passaria de TWO_COLUMNS_AT.
 */
export const sections = [header, market, stats, cards, enchants, runes, seal, grade, album, atlas, note];

// #307 (decisão do usuário: regra por altura). Em 1 coluna a caixa passaria
// disso? Abre a 2ª coluna. A descrição maior que SPLIT_AT divide em 2 colunas.
const TWO_COLUMNS_AT = 650;
const SPLIT_AT = 1250;
const RIGHT_MIN = 110;   // descrição curta demais não compensa a 2ª coluna
const CARD_SPLIT_AT = 600;

// ---------------------------------------------------------------------------
// "Informação do Mercado" (mod mercado-central). Quem sabe perguntar ao
// servidor registra um provedor (MercadoWindow: `@mercado info <id>`); sem ele,
// a seção não aparece. Cache de 2 min por item; só pergunta se o mouse ficar
// 250 ms no item (passar o mouse por uma lista não vira dezenas de pedidos).
// ---------------------------------------------------------------------------
let marketFn = null;
const marketCache = new Map();   // id -> { at, data }
const marketAsking = new Set();
let marketWait = 0;

export function setMarket(fn) { marketFn = fn; }

function askMarket(id) {
	if (!marketFn || marketAsking.has(id)) return;
	clearTimeout(marketWait);
	marketWait = setTimeout(() => {
		if (lastShow && asItem(lastShow.item)?.ITID === id) fetchMarket(id);
	}, 250);
}
function fetchMarket(id) {
	if (marketAsking.has(id)) return;
	marketAsking.add(id);
	Promise.resolve(marketFn(id)).then(data => {
		marketCache.set(id, { at: Date.now(), data });
	}).catch(() => {
		marketCache.set(id, { at: Date.now() - 90000, data: null });   // tenta de novo em ~30 s
	}).finally(() => {
		marketAsking.delete(id);
		redraw(id);
	});
}

function market(item, options) {
	if (!marketFn || options.market === false || TooltipPrefs.isOff('item.market')) return null;
	const id = item.ITID;
	const hit = marketCache.get(id);
	if (!hit || Date.now() - hit.at > 120000) askMarket(id);
	// #307: título + UMA linha ("Base 44.721 z · ▲ 4% · 3 à venda · NPC paga 0 z").
	// Consultando, com dados ou sem negociação, a altura é a mesma (não "pula").
	const wrap = el('div', 'market');
	const mhead = el('div', 'mhead');
	mhead.append(el('span', '', 'Informação do Mercado'), el('span', 'idbadge', `#${id}`));
	wrap.append(mhead);
	const line = el('div', 'mrow');
	const part = (label, value, cls) => {
		if (line.childNodes.length) line.append(el('span', 'dim', ' · '));
		if (label) line.append(el('span', 'lab', value === undefined ? label : `${label} `));
		if (value !== undefined) line.append(el('b', cls || '', value));
	};
	const m = hit?.data;
	// #169: o preço do NPC vem da tabela (sem esperar o servidor); sem dado, do Mercado
	const npc = ItemMeta.known(item) ? `${fmt(ItemMeta.sellPrice(item))} z` : null;
	// #311: "NPC paga" primeiro. Ele vem na hora (ItemMeta); o resto chega depois do
	// servidor e cresce para a direita, sem empurrar o que já estava na tela.
	part('NPC paga', npc || (m ? `${fmt(m.npc)} z` : hit ? '-' : '…'), npc || hit ? '' : 'wait');
	if (!hit) {
		part('Base', '…', 'wait');
	} else if (!m || !m.P) {
		line.append(el('span', 'dim', ' · '), el('span', 'wait', 'Não negociado no mercado'));
	} else {
		part('Base', `${fmt(m.P)} z`);
		const v = m.idx ? (m.idx - 1000) / 10 : 0;
		if (Math.abs(v) >= 0.1) part('', `${v > 0 ? '▲ +' : '▼ -'}${Math.abs(v).toFixed(v >= 10 || v <= -10 ? 0 : 1)}%`, v > 0 ? 'up' : 'down');
		part(m.stock ? `${fmt(m.stock)} à venda` : 'sem estoque');
	}
	wrap.append(line);
	// a nota não depende da resposta: aparece já na consulta (mesma altura)
	if (item.RefiningLevel || (item.slot?.card1 && ![0x00ff, 0x00fe, 0xff00].includes(item.slot.card1))) {
		wrap.append(el('div', 'mnote', 'preço do item base (sem refino/carta)'));
	}
	return wrap;
}

// ---------------------------------------------------------------------------
// #313/#314: a posição saiu para HoverPlace.js (#371), a mesma do tooltip de monstro e de mapa.
function place(x, y, offsetY = 18, rect = null) {
	placeBoxes([...ensure().children], x, y, offsetY, rect);
}

/**
 * Itens vestidos nos mesmos slots de `it` (0, 1 ou 2: dois acessórios, ou
 * arma + escudo para uma arma de duas mãos). Vazio se `it` já está vestido.
 */
function equippedFor(it) {
	// #175: pacote da Kafra e itens criados só pelo ID vêm sem posição: usa a da tabela
	const loc = Number(it.location) || ItemMeta.locationMask(it);
	if (!loc || it.WearState || !Equipment?.isInEquipList) return [];
	const out = [];
	for (let bit = 1; bit <= loc; bit <<= 1) {
		if (!(loc & bit)) continue;
		let eq = 0;
		try { eq = Equipment.isInEquipList(bit); } catch (e) { eq = 0; }
		if (!eq) continue;
		// o próprio item está vestido (janela de equipamento): sem comparação
		// (mesmo ID também: o índice da Kafra/Carrinho não é o da mochila e pode coincidir)
		if (eq === it || (it.index !== undefined && eq.index === it.index && eq.ITID === it.ITID)) return [];
		if (!out.includes(eq)) out.push(eq);
	}
	return out.slice(0, 2);
}

function tipNode(it, options, label) {
	const inf = info(it);
	if (isCard(it, inf) && inf?.illustResourcesName) {
		const art = loadArt(`${DB.INTERFACE_PATH}cardbmp/${inf.illustResourcesName}.bmp`);
		if (art !== null) return cardNode(it, options, inf, art);   // sem ilustração: layout comum
	}
	const tip = el('div', label ? 'tip cmp' : 'tip');
	if (label) tip.append(el('div', 'cmphead', label));
	const left = el('div', 'left'), right = el('div', 'right');
	left.append(...sections.map(build => build(it, options)).filter(Boolean));
	const d = desc(it);
	if (d) right.append(d);
	tip.append(left);
	if (d) tip.append(right);
	return tip;
}

// #309: carta com a ilustração em 300x400 à esquerda e o texto ao lado.
function cardNode(it, options, inf, art) {
	const tip = el('div', 'tip cardtip');
	const big = el('div', 'big');
	if (art) { const img = el('img'); img.src = art; img.alt = ''; big.append(img); }
	const text = el('div', 'ctext');
	const name = el('div', 'ctitle', itemName(it));
	for (const fn of subtitleFns) {
		let sub = null;
		try { sub = fn(it); } catch (_e) { sub = null; }
		if (sub) name.append(el('div', 'sub', sub));
	}
	const parsed = description(it, inf).stats;
	const where = parsed.find(([l]) => l === 'Encaixa em' || l === 'Utilização')?.[1];
	const chips = el('div', 'chips');
	chips.append(el('span', 'chip gold', where ? `Carta · ${where}` : 'Carta'));
	if (/^sealed\b/i.test(inf.identifiedDisplayName || '')) chips.append(el('span', 'chip', 'Selada'));
	const m = ItemMeta.get(it);
	if (m) chips.append(el('span', 'chip', `Peso ${(Math.round(m.weight * 10) / 10).toLocaleString('pt-BR')}`));
	text.append(name, chips, ...[market(it, options), desc(it), album(it), note(it, options)].filter(Boolean));
	tip.append(big, text);
	return tip;
}

/** Depois de na tela: decide 1 ou 2 colunas pela altura (#307) e divide texto enorme. */
function layout(tip) {
	const limit = Math.min(TWO_COLUMNS_AT, window.innerHeight * 0.6);
	if (tip.classList.contains('cardtip')) {
		if (tip.querySelector('.ctext').offsetHeight > CARD_SPLIT_AT) tip.classList.add('split');
		return;
	}
	const right = tip.querySelector(':scope > .right');
	if (!right || tip.offsetHeight <= limit || right.offsetHeight < RIGHT_MIN || TooltipPrefs.isOff('item.wide')) return;
	tip.classList.add('wide');
	if (right.offsetHeight > Math.min(SPLIT_AT, window.innerHeight - 60)) tip.classList.add('split');
}

/** Show the tooltip for `item` at the mouse position (client coordinates). */
export function show(item, x, y, options = {}) {
	const it = asItem(item);
	const node = ensure();
	if (!it) { hide(); return; }
	lastShow = { item, x, y, options };
	const tips = [tipNode(it, options)];
	if (options.compare !== false && TooltipPrefs.compare()) {
		for (const eq of equippedFor(it)) tips.push(tipNode(eq, { market: false }, 'Equipado'));
	}
	node.replaceChildren(...tips);
	node.style.display = 'block';
	tips.forEach(layout);
	for (const t of tips) t.dataset.base = t.className;
	place(x, y, options.offsetY ?? 18, options.anchorRect);
}

/**
 * Prévia do tooltip dentro de outro elemento (editor de itens, #930): o mesmo desenho, num shadow root próprio do `target`,
 * sem seguir o mouse. Lê o item como está agora no ItemTable (o editor põe o rascunho por cima antes de chamar).
 */
export function previewInto(target, item, options = {}) {
	const it = asItem(item);
	if (!target) return;
	let shadow = target.shadowRoot;
	if (!shadow) {
		shadow = target.attachShadow({ mode: 'open' });
		const style = document.createElement('style');
		// os tokens de cada tema valem também aqui dentro (o seletor do <head> não entra em shadow root)
		const tokens = String(TOKENS).replace(/\[data-ui-theme="(\w+)"\]/g, ':host([data-ui-theme="$1"])');
		style.textContent = `${tokens}\n${css} .group{position:static;display:block;pointer-events:auto} .tip{position:static!important;max-width:none}`;
		shadow.append(style, Object.assign(document.createElement('div'), { className: 'group' }));
	}
	// tema (#982): 'game' = como o tooltip do jogo (Esc → Aparência, "Tooltips e avisos"); 'dark'/'light' = forçado
	const theme = options.theme === 'dark' || options.theme === 'light' ? options.theme : 'game';
	if (theme === 'game') globalThis.__uiTheme?.surface(target);
	else {
		target.removeAttribute('data-ui-surface');
		target.setAttribute('data-ui-theme', theme);
	}
	const group = shadow.querySelector('.group');
	if (!it) { group.replaceChildren(); return; }
	forcedTip = theme === 'game' ? null : theme;
	previewSet = options.set ? 'all' : null;
	// arte ainda carregando: quem chamou redesenha a prévia quando ela chegar (`refresh`)
	previewRefresh = typeof options.refresh === 'function' ? options.refresh : null;
	try {
		const tip = tipNode(it, { market: false, ...options });
		group.replaceChildren(tip);
		layout(tip);
	} finally {
		forcedTip = null;
		previewSet = null;
	}
}
/** Cor de um código ^RRGGBB como o tooltip mostra (escuro: clareada; claro: a original, só as quase brancas escurecem). */
export function tipColor(hex, light = lightTip()) {
	const k = String(hex).replace(/^[#^]/, '').toLowerCase();
	return '#' + (light ? darken(k) : (READABLE[k] || lighten(k)));
}

/** Redesenha o que está na tela (arte, mercado ou banco de afixos chegou). */
export function redraw(id) {
	if (!lastShow || box?.style.display !== 'block') return;
	if (id !== undefined && asItem(lastShow.item)?.ITID !== id) return;
	const keep = current;
	show(lastShow.item, lastShow.x, lastShow.y, lastShow.options);
	current = keep;
}

/** Follow the mouse while shown. */
export function move(x, y) {
	if (box?.style.display === 'block') {
		if (lastShow) { lastShow.x = x; lastShow.y = y; }
		place(x, y, lastShow?.options.offsetY ?? 18, lastShow?.options.anchorRect);
	}
}

export function hide() {
	current = null;
	lastShow = null;
	if (box) box.style.display = 'none';
}

/**
 * No lugar da caixinha de nome nativa (mochila, Kafra, carrinho): mostra o
 * tooltip ao lado do slot `el` do item; some quando o mouse sai do slot.
 */
export function showAt(item, slotEl, text) {
	const r = slotEl.getBoundingClientRect();
	show(item, r.right - 8, r.bottom, { note: text, offsetY: 0, anchorRect: r });   // #313: nunca por cima do slot
	current = slotEl;
}
// Esc → Tooltips mudou, ou Shift no modo "Equipado só com Shift": redesenha o que está na tela.
TooltipPrefs.onChange(what => { if (what === 'prefs' || TooltipPrefs.prefs.item.compare === 'shift') redraw(); });
// show/move/attach também: o chat (#323) usa sem import, por causa do ciclo ChatBox <-> janelas.
globalThis.__itemTooltip = { showAt, hide, itemName, show, move, attach };

/**
 * Show the tooltip while the mouse is over `el`. `item` is an id, an item, or
 * a function returning either (read at each hover, so it can change). Returns
 * a function that removes the listeners.
 */
export function attach(target, item, options = {}) {
	const read = () => (typeof item === 'function' ? item() : item);
	const enter = event => { show(read(), event.clientX, event.clientY, options); current = target; };
	const over = event => move(event.clientX, event.clientY);
	target.addEventListener('mouseenter', enter);
	target.addEventListener('mousemove', over);
	target.addEventListener('mouseleave', hide);
	// A right click opens the item's details; a removed element leaves no box.
	target.addEventListener('contextmenu', hide);
	target.addEventListener('mousedown', hide);
	return () => {
		target.removeEventListener('mouseenter', enter);
		target.removeEventListener('mousemove', over);
		target.removeEventListener('mouseleave', hide);
		target.removeEventListener('contextmenu', hide);
		target.removeEventListener('mousedown', hide);
	};
}

export default { previewInto, tipColor, attach, show, showAt, move, hide, itemName, asItem, sections, setMarket, setAffixBank, setGrade, resetGrades, setEnchantText, setAlbum, albumOf, setAtlas, addSubtitle, redraw };
