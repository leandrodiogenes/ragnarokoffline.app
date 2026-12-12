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
import { tierOf, nameOf, isPerfect, PERFECT } from 'UI/Components/AffixRarity/AffixRarity.js';
import Equipment from 'UI/Components/Equipment/Equipment.js';
import ItemMeta from 'UI/Components/ItemMeta/ItemMeta.js';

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
function loadArt(path) {
	if (artCache.has(path)) return artCache.get(path);
	artCache.set(path, undefined);
	try {
		Client.loadFile(path, url => { artCache.set(path, url || null); redraw(); }, () => { artCache.set(path, null); redraw(); });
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
	'equipped on': 'Posição', refinable: 'Refinável', 'cannot be refined': 'Refinável', durability: 'Durabilidade'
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
// cores escuras do texto original ficam ilegíveis no fundo escuro
function readable(line) {
	return line.replace(/\^([0-9a-fA-F]{6})/g, (m, hex) => {
		const k = hex.toLowerCase();
		if (k === '000000') return '';
		return '^' + (READABLE[k] || lighten(k));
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
	// separa em blocos pelas linhas "_____"
	const blocks = [[]];
	for (const l of arr) {
		if (/^_{4,}/.test(strip(l).trim())) blocks.push([]);
		else blocks[blocks.length - 1].push(l);
	}
	const last = blocks[blocks.length - 1];
	if (blocks.length > 1 && last.some(known)) {
		// o último bloco é o dos atributos (Peso, Defesa...); os do meio são texto
		return { effect: blocks.slice(0, -1), stats: parseStats(last, statRe) };
	}
	// sem bloco de atributos: os atributos são as últimas linhas "Rótulo : valor" conhecidas
	let cut = last.length;
	for (let i = last.length - 1; i >= 0; i--) {
		if (known(last[i])) cut = i; else if (strip(last[i]).trim()) break;
	}
	return { effect: [...blocks.slice(0, -1), last.slice(0, cut)], stats: parseStats(last.slice(cut), statRe) };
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

function body(item) {
	const inf = info(item);
	if (!inf) return null;
	const { effect, stats: parsed } = description(item, inf);
	const stats = metaStats(item, parsed);
	const wrap = el('div', 'body');
	const eff = effect.map(blockHtml).filter(Boolean);
	if (eff.length) {
		const d = el('div', 'desc');
		d.innerHTML = eff.join('<div class="dsep"></div>');
		wrap.append(d);
	}
	if (stats.length) {
		const s = el('div', 'stats');
		for (const [label, value] of stats) {
			const row = el('div', 'stat');
			if (label) row.append(el('span', 'lab', `${label}: `));
			row.append(el('span', 'val', value));
			s.append(row);
		}
		wrap.append(s);
	}
	return wrap.childNodes.length ? wrap : null;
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
		const row = el('div', cid ? 'slot full' : 'slot free');
		row.append(el('i', '', '▪'), el('span', '', cid ? (DB.getItemInfo(cid)?.identifiedDisplayName || `Carta #${cid}`) : 'Vaga livre'));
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
	const bank = bankFn ? bankFn() : null;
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
	if (!gradeFn || !GRADE_NAMES[level]) return null;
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

function album(item) {
	if (!albumFn) return null;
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

function note(item, options) {
	const text = typeof options.note === 'function' ? options.note() : options.note;
	if (!text) return null;
	return el('div', 'note', text);
}

/**
 * Builders for the box, in order. Each gets (item, options) and returns a
 * node or null. Push a new one to grow the tooltip everywhere at once.
 */
export const sections = [header, market, body, cards, enchants, seal, grade, runes, album, note];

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
	if (!marketFn || options.market === false) return null;
	const id = item.ITID;
	const hit = marketCache.get(id);
	if (!hit || Date.now() - hit.at > 120000) askMarket(id);
	// Sempre as mesmas 5 linhas (título + 4): consultando, com dados ou sem
	// negociação, a seção tem a mesma altura e o tooltip não "pula" ao carregar.
	const wrap = el('div', 'market');
	const mhead = el('div', 'mhead');
	mhead.append(el('span', '', 'Informação do Mercado'), el('span', 'idbadge', `#${id}`));
	wrap.append(mhead);
	const row = (label, value, cls) => {
		const r = el('div', 'mrow');
		r.append(el('span', 'lab', `${label}: `));
		r.append(el('b', cls || '', value));
		wrap.append(r);
	};
	const m = hit?.data;
	// #169: o preço do NPC vem da tabela (sem esperar o servidor); sem dado, do Mercado
	const npc = ItemMeta.known(item) ? `${fmt(ItemMeta.sellPrice(item))} Zeny` : null;
	if (!hit) {
		row('Preço base', '…', 'wait');
		row('Variação', '…', 'wait');
		row('Estoque', '…', 'wait');
		row('NPC paga', npc || '…', npc ? '' : 'wait');
	} else if (!m || !m.P) {
		row('Preço base', '-');
		row('Variação', '-');
		wrap.append(el('div', 'mrow wait', 'Não negociado no mercado'));
		row('NPC paga', npc || (m ? `${fmt(m.npc)} Zeny` : '-'));
	} else {
		row('Preço base', `${fmt(m.P)} Zeny`);
		const v = m.idx ? (m.idx - 1000) / 10 : 0;
		if (Math.abs(v) >= 0.1) row('Variação', `${v > 0 ? '▲ +' : '▼ -'}${Math.abs(v).toFixed(v >= 10 || v <= -10 ? 0 : 1)}%`, v > 0 ? 'up' : 'down');
		else row('Variação', '-');
		row('Estoque', fmt(m.stock));
		row('NPC paga', npc || `${fmt(m.npc)} Zeny`);
	}
	// a nota não depende da resposta: aparece já na consulta (mesma altura)
	if (item.RefiningLevel || (item.slot?.card1 && ![0x00ff, 0x00fe, 0xff00].includes(item.slot.card1))) {
		wrap.append(el('div', 'mnote', 'preço do item base (sem refino/carta)'));
	}
	return wrap;
}

// ---------------------------------------------------------------------------
function place(x, y, offsetY = 18) {
	const node = ensure();
	const w = node.offsetWidth, h = node.offsetHeight;
	const vw = window.innerWidth, vh = window.innerHeight;
	let left = x + 14, top = y + offsetY;
	if (left + w > vw - 4) left = x - w - 10;
	if (top + h > vh - 4) top = Math.max(4, vh - h - 4);
	node.style.left = `${Math.max(4, left)}px`;
	node.style.top = `${Math.max(4, top)}px`;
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
	const tip = el('div', label ? 'tip cmp' : 'tip');
	if (label) tip.append(el('div', 'cmphead', label));
	tip.append(...sections.map(build => build(it, options)).filter(Boolean));
	return tip;
}

/** Show the tooltip for `item` at the mouse position (client coordinates). */
export function show(item, x, y, options = {}) {
	const it = asItem(item);
	const node = ensure();
	if (!it) { hide(); return; }
	lastShow = { item, x, y, options };
	const tips = [tipNode(it, options)];
	if (options.compare !== false) {
		for (const eq of equippedFor(it)) tips.push(tipNode(eq, { market: false }, 'Equipado'));
	}
	node.replaceChildren(...tips);
	node.style.display = 'flex';
	place(x, y, options.offsetY ?? 18);
}

/** Redesenha o que está na tela (arte, mercado ou banco de afixos chegou). */
export function redraw(id) {
	if (!lastShow || box?.style.display !== 'flex') return;
	if (id !== undefined && asItem(lastShow.item)?.ITID !== id) return;
	const keep = current;
	show(lastShow.item, lastShow.x, lastShow.y, lastShow.options);
	current = keep;
}

/** Follow the mouse while shown. */
export function move(x, y) {
	if (box?.style.display === 'flex') {
		if (lastShow) { lastShow.x = x; lastShow.y = y; }
		place(x, y, lastShow?.options.offsetY ?? 18);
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
	show(item, r.right - 8, r.bottom, { note: text, offsetY: 0 });
	current = slotEl;
}
globalThis.__itemTooltip = { showAt, hide, itemName };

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

export default { attach, show, showAt, move, hide, itemName, asItem, sections, setMarket, setAffixBank, setGrade, resetGrades, setEnchantText, setAlbum, addSubtitle, redraw };
