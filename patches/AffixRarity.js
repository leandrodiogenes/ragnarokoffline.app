/**
 * AffixRarity — FONTE ÚNICA da raridade dos afixos (runas): nome e cor de cada
 * tier. Mude a cor AQUI e ela muda em todo lugar (tooltip, Oficina de Afixos,
 * bolinhas nos slots...).
 *
 * JS:  import { tierOf, TIERS, colorOf } from 'UI/Components/AffixRarity/AffixRarity.js';
 * CSS: as cores viram variáveis globais no :root da página — `var(--affix-t1)` …
 *      `var(--affix-t4)` (e `--affix-t0` para afixo sem metadado). Variáveis CSS
 *      atravessam o Shadow DOM, então qualquer janela pode usar no próprio CSS.
 *
 * O tier vem do metadado da Affix Forge (AffixMetadata.json, gerado por
 * scripts/mochila/affix_metadata.py): `forge[0]` de cada id de opção.
 * Instalado por scripts/mochila/item_slot.py.
 */
import metadata from './AffixMetadata.json';
import RandomOption from 'DB/Items/ItemRandomOptionTable.js';

// Nomes dos afixos (gerados de affix-forge pelo affix_metadata.py) entram na tabela do DB onde ela não tem o id.
// O .lub da Forge é asset com cache de 24 h: num navegador comum, a cópia velha deixava 500-505 como
// "UNKNOWN RANDOM OPTION" (o webview do client limpa o cache e não sofria disso). O .lub carregado depois ainda vence.
for (const [id, m] of Object.entries(metadata || {}))
	if (m?.name && !(id in RandomOption)) RandomOption[id] = m.name;

export const TIERS = [
	{ name: '', color: '#b9c0c8' },          // 0: sem metadado
	{ name: 'Comum', color: '#d0d8de' },     // 1
	{ name: 'Incomum', color: '#8bd8a1' },   // 2
	{ name: 'Raro', color: '#81baff' },      // 3
	{ name: 'Épico', color: '#d6a2f9' },     // 4
];

export const META = metadata;

/** Tier 0..4 de um id de opção (ou de um objeto {index}/{id}). */
export function tierOf(opt) {
	const id = typeof opt === 'object' && opt ? (opt.index ?? opt.id) : opt;
	const t = Number(metadata?.[id]?.forge?.[0]) || 0;
	return t >= 0 && t < TIERS.length ? t : 0;
}
export const nameOf = tier => TIERS[tier]?.name || '';
export const colorOf = tier => TIERS[tier]?.color || TIERS[0].color;

/**
 * Afixo PERFEITO (#292): valor no teto do afixo, qualquer raridade. Cor laranja "mítica" própria
 * (`var(--affix-perfect)`), que vence a cor do tier onde a tela conhece o valor do afixo.
 * Teto = maior máximo das Caixas ARPG (T1..T6), que é o teto mapeado por nós; afixo que só existe
 * na Forge usa o cap configurado dela (sem cap, o máximo da faixa quando não escala). Afixo de
 * efeito fixo (sem variação de valor) nunca é perfeito. A Forge pode rolar acima do teto das
 * caixas (ex.: Ranged +25% com cap 25): conta como perfeito também.
 */
export const PERFECT = { name: 'Perfeito', color: '#ff9b2f' };
const ceilings = new Map();
export function ceilingOf(opt) {
	const id = typeof opt === 'object' && opt ? (opt.index ?? opt.id) : opt;
	if (ceilings.has(id)) return ceilings.get(id);
	const m = metadata?.[id];
	let ceil = 0;
	const ranges = [1, 2, 3, 4, 5, 6].map(t => m?.[`T${t}`]).filter(Array.isArray);
	if (ranges.length) {
		const low = Math.min(...ranges.map(r => +r[0])), high = Math.max(...ranges.map(r => +r[1]));
		if (low < high) ceil = high;
	} else if (Array.isArray(m?.forge)) {
		const [, low, high, kind, cap] = m.forge.map(Number);
		const top = kind === 2 ? (cap > 0 ? Math.min(high, cap) : high) : cap;
		if (high > 0 && top > low) ceil = top;
	}
	ceilings.set(id, ceil);
	return ceil;
}
/** true se o afixo ({index|id, value}) está no teto do valor. */
export function isPerfect(opt) {
	if (!opt || typeof opt !== 'object') return false;
	const ceil = ceilingOf(opt);
	return ceil > 0 && Number(opt.value) >= ceil;
}
/** Classe de cor pronta: 'perfect' ou 't0'..'t4'. */
export const rarityKey = opt => isPerfect(opt) ? 'perfect' : `t${tierOf(opt)}`;

/** Afixos de um item no formato do inventário (Options[1..5] com index > 0). */
export function affixesOf(item) {
	const out = [];
	const o = item?.Options;
	if (!o) return out;
	for (let k = 0; k < o.length; k++) if (o[k] && Number(o[k].index) > 0) out.push(o[k]);
	return out;
}

// variáveis CSS globais (uma vez)
(function publish() {
	if (typeof document === 'undefined' || document.getElementById('affix-rarity-vars')) return;
	const style = document.createElement('style');
	style.id = 'affix-rarity-vars';
	style.textContent = `:root { ${TIERS.map((t, i) => `--affix-t${i}: ${t.color};`).join(' ')} --affix-perfect: ${PERFECT.color}; }`;
	(document.head || document.documentElement).appendChild(style);
})();

const AffixRarity = { TIERS, META, PERFECT, tierOf, nameOf, colorOf, affixesOf, ceilingOf, isPerfect, rarityKey };
globalThis.__affixRarity = AffixRarity;
export default AffixRarity;
