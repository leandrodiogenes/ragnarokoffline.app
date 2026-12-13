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

// color = tema escuro, light = tema claro (épico 33): a cor clara some no fundo branco, então cada raridade tem as duas.
export const TIERS = [
	{ name: '', color: '#b9c0c8', light: '#6b7588' },          // 0: sem metadado
	{ name: 'Comum', color: '#d0d8de', light: '#4a5568' },     // 1
	{ name: 'Incomum', color: '#8bd8a1', light: '#23854a' },   // 2
	{ name: 'Raro', color: '#81baff', light: '#2160c4' },      // 3
	{ name: 'Épico', color: '#d6a2f9', light: '#8a3cc7' },     // 4
];

export const META = metadata;

/** Tier 0..4 de um id de opção (ou de um objeto {index}/{id}). */
export function tierOf(opt) {
	const id = typeof opt === 'object' && opt ? (opt.index ?? opt.id) : opt;
	const t = Number(metadata?.[id]?.forge?.[0]) || 0;
	return t >= 0 && t < TIERS.length ? t : 0;
}
export const nameOf = tier => TIERS[tier]?.name || '';
/** Cor da raridade no tema em uso. Em CSS prefira var(--affix-tN), que muda sozinha com o tema. */
export const colorOf = tier => (TIERS[tier] || TIERS[0])[globalThis.__uiTheme?.isLight?.() ? 'light' : 'color'];

/**
 * Afixo PERFEITO (#292): valor no teto do afixo, qualquer raridade. Cor laranja "mítica" própria
 * (`var(--affix-perfect)`), que vence a cor do tier onde a tela conhece o valor do afixo.
 * Teto = maior máximo das Caixas ARPG (T1..T6), que é o teto mapeado por nós; afixo que só existe
 * na Forge usa o cap configurado dela (sem cap, o máximo da faixa quando não escala). Afixo de
 * efeito fixo (sem variação de valor) nunca é perfeito. A Forge pode rolar acima do teto das
 * caixas (ex.: Ranged +25% com cap 25): conta como perfeito também.
 * O teto vem pronto no campo `ceil` do AffixMetadata.json (affix_metadata.py), o mesmo número que o
 * servidor usa na proteção de afixo perfeito (affix_ceiling.hpp, #319).
 */
export const PERFECT = { name: 'Perfeito', color: '#ff9b2f', light: '#d06a00' };
export function ceilingOf(opt) {
	const id = typeof opt === 'object' && opt ? (opt.index ?? opt.id) : opt;
	return Number(metadata?.[id]?.ceil) || 0;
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
	// :root vale sem o tema global (página de teste); os blocos por tema vencem quando o <html> tem data-ui-theme.
	const block = key => `${TIERS.map((t, i) => `--affix-t${i}: ${t[key]};`).join(' ')} --affix-perfect: ${PERFECT[key]};`;
	// bolinha sobre o ícone do item (borda preta): sempre a cor viva, nos dois temas
	const dots = `${TIERS.map((t, i) => `--affix-dot-t${i}: ${t.color};`).join(' ')} --affix-dot-perfect: ${PERFECT.color};`;
	style.textContent = `:root { ${dots} } :root, [data-ui-theme="dark"] { ${block('color')} } [data-ui-theme="light"] { ${block('light')} }`;
	(document.head || document.documentElement).appendChild(style);
})();

const AffixRarity = { TIERS, META, PERFECT, tierOf, nameOf, colorOf, affixesOf, ceilingOf, isPerfect, rarityKey };
globalThis.__affixRarity = AffixRarity;
export default AffixRarity;
