/**
 * Os afixos da janela Proteções (#1885): a tabela com faixas e palavras de busca, os grupos e a conta de quantos itens cada regra guardaria.
 * Sem tela e sem servidor, para a página de teste conferir. Os valores vêm do AffixMetadata.json (affix_metadata.py): `ceil` = perfeito,
 * `top` = maior valor que alguma fonte alcança (quando fica abaixo do perfeito), `mob` = o maior que um monstro dá, T1 a T6 = Caixas.
 */
import { META, tierOf } from 'UI/Components/AffixRarity/AffixRarity.js';
import { affixName } from 'UI/Components/ItemGrid/ItemGrid.js';
import { topOf, affixAt } from 'UI/Components/ItemGuard/ItemGuard.js';

export const flat = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** O nome do afixo é em inglês, como no jogo: estas palavras em português também acham. */
const PT = [[/after skill delay/i, 'delay asd pos conjuracao velocidade'], [/variable casting/i, 'cast vct conjuracao velocidade'], [/critical/i, 'critico crit'], [/aspd/i, 'velocidade de ataque'],
	[/against/i, 'contra'], [/boss/i, 'chefe mvp'], [/demihuman|demi-human/i, 'humanoide'], [/demon|devil/i, 'demonio'], [/undead/i, 'morto vivo'], [/brute/i, 'bruto'], [/plant/i, 'planta'], [/insect/i, 'inseto'], [/fish/i, 'peixe'], [/angel/i, 'anjo'],
	[/dragon/i, 'dragao'], [/formless/i, 'amorfo'], [/water/i, 'agua'], [/earth/i, 'terra'], [/fire/i, 'fogo'], [/wind/i, 'vento'], [/poison/i, 'veneno'], [/holy/i, 'sagrado'], [/shadow/i, 'sombrio'], [/ghost/i, 'fantasma'], [/neutral/i, 'neutro'],
	[/ranged/i, 'distancia longo alcance'], [/melee/i, 'corpo a corpo'], [/pierces/i, 'ignora penetracao atravessa'], [/resistance|received|recieved/i, 'resistencia reducao defesa'], [/heal|recovery/i, 'cura recuperacao'],
	[/experience/i, 'exp experiencia'], [/required base level/i, 'nivel exigido'], [/indestructible/i, 'indestrutivel quebrar'], [/magic|matk/i, 'magico magia'], [/^atk|physical/i, 'fisico ataque'], [/dodge|flee/i, 'esquiva'], [/small/i, 'pequeno tamanho'], [/medium/i, 'medio tamanho'], [/large/i, 'grande tamanho']];

/** Botões de grupo, no alto. Cada seção da lista diz de qual é. */
export const GRUPOS = [['todos', 'Todos'], ['atr', 'Atributos'], ['atk', 'Ataque'], ['vel', 'Velocidade'], ['vida', 'Vida e SP'], ['def', 'Defesa'], ['alvo', 'Contra monstros'], ['res', 'Resistência'], ['exp', 'EXP'], ['esp', 'Especiais']];
const de = (a, b, passo = 1) => Array.from({ length: Math.floor((b - a) / passo) + 1 }, (_, i) => a + i * passo);
/**
 * As seções da lista, na ordem: [grupo, título, ids]. Fica junto o que vai até o mesmo valor, para um número só servir para todos.
 * Afixo novo que não esteja aqui cai em "Outros", no fim: ponha-o na seção dele.
 */
const SECOES = [
	['atr', 'Atributos', de(3, 8)],
	['atk', 'ATK e MATK', [17, 19]], ['atk', 'ATK, MATK e dano físico, em %', [13, 14, 166, 219]], ['atk', 'Crítico', [24]], ['atk', 'Dano crítico', [164]], ['atk', 'Dano mágico por elemento', [...de(221, 230), 231]],
	['vel', 'ASPD', [15]], ['vel', 'ASPD, cast e delay, em %', [16, 170, 171]],
	['vida', 'MaxHP e MaxSP', [1, 2]], ['vida', 'MaxHP e MaxSP, em %', [9, 10]], ['vida', 'Recuperação de HP e SP', [11, 12]], ['vida', 'Cura e consumo de SP', [168, 169, 172]],
	['def', 'DEF e MDEF', [20, 21]], ['def', 'HIT, FLEE e Perfect Dodge', [18, 22, 23]], ['def', 'Dano recebido', [167, 220, 165, 218, 193]],
	['alvo', 'ATK contra raça', de(97, 106)], ['alvo', 'ATK contra elemento', de(37, 55, 2)], ['alvo', 'ATK contra tamanho, Normal e Boss', [157, 158, 159, 147, 148]],
	['alvo', 'MATK contra raça', de(107, 116)], ['alvo', 'MATK contra elemento', de(57, 75, 2)], ['alvo', 'MATK contra tamanho, Normal e Boss', [187, 188, 189, 151, 152]],
	['alvo', 'Ignora DEF', [...de(127, 136), 153, 154]], ['alvo', 'Ignora MDEF', [...de(137, 146), 155, 156]],
	['res', 'Resistência a elemento', de(25, 34)], ['res', 'Resistência a monstro, por raça', de(87, 96)], ['res', 'Resistência física a monstro, por raça', de(194, 203)], ['res', 'Resistência a monstro, por elemento', de(36, 54, 2)],
	['res', 'Resistência mágica a monstro, por elemento', de(56, 74, 2)], ['res', 'Resistência por tamanho, Normal e Boss', [160, 161, 162, 190, 191, 192, 149, 150]],
	['exp', 'EXP por raça', de(232, 242)],
	['esp', 'Nível exigido', [500]], ['esp', 'Efeito único', [505, 163]], ['esp', 'Indestrutível', [185, 186, 501, 502, 503, 504]], ['esp', 'Elemento da arma', de(175, 184)], ['esp', 'Elemento da armadura', de(76, 85)],
];

/** [{ id, n: nome, t: raridade, c: perfeito (0 = efeito fixo), b: máximo que dá para alcançar, m: máximo de monstro, x: faixas T1 a T6, s: seção, g: grupo, k: busca }], na ordem das seções */
let lista = null, porId = null, secs = null;
export function afixos() {
	if (!lista) {
		const faltam = new Set(Object.keys(META || {}).map(Number).filter(id => id > 0));
		const faz = (id, s, g, t) => {
			const m = META[id], n = affixName(id), c = Number(m.ceil) || 0;
			faltam.delete(id);
			return { id, n, t: tierOf(id), c, b: topOf(id), m: Number(m.mob) || 0, x: [1, 2, 3, 4, 5, 6].map(i => m[`T${i}`] || null), s, g, k: flat(`${n} ${t} ${PT.filter(p => p[0].test(n)).map(p => p[1]).join(' ')}`) };
		};
		const todas = SECOES.map(([g, t, ids], s) => ({ s, g, t, a: ids.filter(id => faltam.has(id)).map(id => faz(id, s, g, t)) }));
		if (faltam.size) todas.push({ s: SECOES.length, g: 'esp', t: 'Outros', a: [...faltam].map(id => faz(id, SECOES.length, 'esp', 'Outros')) });
		secs = todas.filter(x => x.a.length);
		for (const x of secs) {
			const tops = x.a.filter(a => a.c).map(a => a.b);
			x.lo = tops.length ? Math.min(...tops) : 0;
			x.hi = Math.max(0, ...tops);
			x.misto = x.hi > x.lo * 1.3;   // máximos longe um do outro: um número só não serve para todos, só a porcentagem
		}
		lista = secs.flatMap(x => x.a);
		porId = new Map(lista.map(a => [a.id, a]));
	}
	return lista;
}
/** [{ s, g: grupo, t: título, a: [afixos], lo, hi: menor e maior máximo, misto }] */
export const secoes = () => { afixos(); return secs; };
export const afixo = id => { afixos(); return porId.get(Number(id)); };

/**
 * Quantos itens do histórico cada regra guardaria no módulo `mod` (bit do ItemGuard), com a mesma conta do guard_why (item_guard.cpp).
 * `regras`: { any, combo, favs: Set, lista: Map(opção → { min, mods }) }. → { geral, combo, lista, todos }
 */
export function conta(itens, regras, mod) {
	const { any, combo, favs, lista: L } = regras, usaAny = any.on && any.mods & mod, usaCombo = combo.on && combo.mods & mod;
	const r = { geral: 0, combo: 0, lista: 0, todos: 0 };
	const corte = (pct, guarda) => o => { if (!guarda.has(o)) guarda.set(o, affixAt(o, pct)); return guarda.get(o); };
	const a100 = corte(any.pct, new Map()), c100 = corte(combo.pct, new Map());
	for (const it of itens) {
		let g = false, l = false, n = 0;
		for (const [o, v] of it) {
			const regra = L.get(o);
			if (regra && regra.mods & mod && v >= regra.min) l = true;
			if (usaAny && a100(o) > 0 && v >= a100(o)) g = true;
			if (usaCombo && favs.has(o) && v >= c100(o)) n++;
		}
		const c = usaCombo && n >= combo.n;
		r.geral += g; r.combo += c; r.lista += l; r.todos += g || c || l;
	}
	return r;
}
