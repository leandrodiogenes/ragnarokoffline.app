/**
 * DescModels — catálogo dos modelos da descrição do Editor de itens (#1003, plano #1000).
 *
 * Cada modelo escreve a forma canônica que o ItemTooltip reconhece (headOf e amigos), com as cores das descrições
 * oficiais (contadas no levantamento docs/tooltip/condicoes-descricao.md): condição ^0000FF, rótulo da ficha ^0000CC,
 * peça/carta ^990099, skill ^009900, atributo e nível ^CC6600, classe ^0033CC, grau ^CC3D3D, nota ^777777.
 *
 *   { fam, id, name, fields, body?, inline?, make(f, corpo) → texto, why, rx }
 *   - fields: { k, l (rótulo), t: num | text | stat | grade | sel | items | piece | card | ench | classes | skill, v, o? }
 *   - body: o texto selecionado (ou "Bonus...") vira o corpo, na linha de baixo do cabeçalho;
 *   - inline: entra no meio da linha (teto), sem linha própria;
 *   - rx: reconhece a linha (sem as cores); usado pela conferência (#1007) e pelos exemplos (#1008).
 * Prévia aprovada com o mesmo catálogo: ro-source/docs/editor-itens/preview-descricao.html (manter os dois iguais).
 */

export const STATS = ['STR', 'AGI', 'VIT', 'INT', 'DEX', 'LUK', 'POW', 'STA', 'WIS', 'SPL', 'CON', 'CRT'];
export const GRADES = ['D', 'C', 'B', 'A'];
const STATS_RX = '(str|agi|vit|int|dex|luk|pow|sta|wis|spl|con|crt)';
const C = (c, t) => `^${c}${t}^000000`;
/** "A", "A and B", "A, B and C" */
export const listOf = a => (a.length < 2 ? a[0] || '' : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
const pieces = a => listOf(a.map(x => C('990099', x)));
const refs = n => (n > 1 ? `${n} Refine Levels` : 'Refine Level');

export const MODELS = [
	// ---- Estrutura
	{ fam: 'Estrutura', id: 'sep', name: 'Separador', fields: [], make: () => '_______________________',
		why: 'Corta a descrição em blocos, como no tooltip. Uma condição vale até o próximo separador.', rx: /^_{5,}$/ },
	{ fam: 'Estrutura', id: 'ficha', name: 'Ficha do item (fim da descrição)', fields: [
		{ k: 'type', l: 'Type', t: 'text', v: 'Armor' }, { k: 'def', l: 'Defense', t: 'num', v: 0 }, { k: 'w', l: 'Weight', t: 'num', v: 10 },
		{ k: 'lv', l: 'Base Level', t: 'num', v: 1 }, { k: 'jobs', l: 'Classes', t: 'text', v: 'All Jobs' }],
	make: f => `${C('0000CC', 'Type:')} ${f.type}\n${C('0000CC', 'Defense:')} ${f.def}\n${C('0000CC', 'Weight:')} ${f.w}\n_______________________\n${C('0000CC', 'Requirement:')}\nBase Level ${f.lv}\n${f.jobs}`,
	why: 'Último bloco da descrição; rótulos em ^0000CC. Arma: troque Defense por Attack e Weapon Level.',
	rx: /^(type|attack|defense|weight|weapon level|armor level|requirement|required level|location|jobs?|slot)\s*:/i },
	{ fam: 'Estrutura', id: 'nota', name: 'Nota apagada', fields: [{ k: 't', l: 'Texto', t: 'text', v: 'Cannot be traded.' }],
		make: f => C('777777', `(${f.t})`), why: 'Observação em cinza.', rx: /^\(.*\)$/ },
	{ fam: 'Estrutura', id: 'grade', name: 'Bloco de graus', fields: [],
		make: () => `${C('CC3D3D', '[Grade Bonus]')}\n[Grade D]: Bonus...\n[Grade C]: Bonus...\n[Grade B]: Bonus...\n[Grade A]: Bonus...`,
		why: 'Cada linha acende com o grau da cópia.', rx: /^\[grade\s+[dcba]\]\s*:/i },

	// ---- Refino
	{ fam: 'Refino', id: 'r_at', name: 'Refino +N', fields: [{ k: 'n', l: 'Refino', t: 'num', v: 7 }], body: 1,
		make: (f, b) => `${C('0000FF', `Refine Level +${f.n}`)}:\n${b}`, why: 'Acende com a cópia refinada a +N ou mais.',
		rx: /^(?:refine level|when refined to|if refined to)\s*\+?\d+(?:\s*or (?:higher|more))?\s*:?$/i },
	{ fam: 'Refino', id: 'r_every', name: 'A cada N refinos', fields: [{ k: 'n', l: 'A cada', t: 'num', v: 2 }], body: 1,
		make: (f, b) => `${C('0000FF', `For each ${refs(f.n)}`)}:\n${b}`, why: 'Multiplica o corpo por refino ÷ N.',
		rx: /^(?:for each|for every|every|per)\s+(?:\d+\s+)?refine levels?\s*:?$/i },
	{ fam: 'Refino', id: 'r_above', name: 'A cada refino acima de +N', fields: [{ k: 'n', l: 'Acima de +', t: 'num', v: 9 }], body: 1,
		make: (f, b) => `${C('0000FF', `For each Refine Level above +${f.n}`)}:\n${b}`, why: 'Conta só os refinos depois de +N.',
		rx: /^(?:for each|for every)\s+(?:\d+\s+)?refine levels?\s+above\s+\+?\d+/i },
	{ fam: 'Refino', id: 'r_inline', name: 'Bônus por N refinos (na linha)',
		fields: [{ k: 's', l: 'Bônus', t: 'text', v: 'P.ATK' }, { k: 'v', l: 'Valor', t: 'num', v: 1 }, { k: 'n', l: 'A cada', t: 'num', v: 2 }],
		make: f => `${f.s} +${f.v} per ${C('0000FF', `${f.n} Refine Levels`)}.`, why: 'A conta fica na própria linha.',
		rx: /[+-]\s?\d+%?\s+(?:per|for every|for each)\s+\d+\s+refine levels?/i },
	{ fam: 'Refino', id: 'r_formula', name: 'Fórmula (refino × refino)', fields: [{ k: 's', l: 'Bônus', t: 'text', v: 'ATK' }, { k: 'cap', l: 'Até +', t: 'num', v: 15 }],
		make: f => `${f.s} increased by (RefineLv*RefineLv), up to +${f.cap} Refine Level.`, why: 'O tooltip faz a conta com o refino da cópia, até o teto.',
		rx: /\(\s*refine\s?(?:lv|level)\s*[*x×]\s*refine\s?(?:lv|level)\s*\)/i },
	{ fam: 'Refino', id: 'r_cap', name: 'Teto de refino', inline: 1, fields: [{ k: 'n', l: 'Até +', t: 'num', v: 15 }],
		make: f => `(up to +${f.n} Refine Level)`, why: 'Entra no fim da linha (ou embaixo do cabeçalho); a conta para no teto.',
		rx: /\(up to \+\d+ refine|up to (?:max(?:imum)? )?\+?\d+ refine/i },

	// ---- Nível
	{ fam: 'Nível', id: 'l_every', name: 'A cada N níveis de base', fields: [{ k: 'n', l: 'A cada', t: 'num', v: 10 }], body: 1,
		make: (f, b) => `For each ${C('0000FF', f.n)} ${C('CC6600', 'Base Level')}:\n${b}`, why: 'Multiplica o corpo por nível ÷ N.',
		rx: /^(?:for each|for every|every|per)\s+(?:\d+\s+)?base\s?le?ve?ls?\s*:?$/i },
	{ fam: 'Nível', id: 'l_above', name: 'A cada N níveis acima de M', fields: [{ k: 'n', l: 'A cada', t: 'num', v: 10 }, { k: 'm', l: 'Acima de', t: 'num', v: 70 }], body: 1,
		make: (f, b) => `For each ${C('0000FF', f.n)} ${C('CC6600', 'Base Level')} above ${C('0000FF', f.m)}:\n${b}`, why: 'Conta (nível − M) ÷ N.',
		rx: /^(?:for each|for every|every|per)\s+(?:\d+\s+)?base\s?le?ve?ls?\s+above\s+\d+/i },
	{ fam: 'Nível', id: 'l_min', name: 'Nível de base pelo menos N', fields: [{ k: 'n', l: 'Nível', t: 'num', v: 200 }], body: 1,
		make: (f, b) => `${C('CC6600', 'Base Level')} at least ${C('0000FF', f.n)}:\n${b}`, why: 'Acende com nível ≥ N.',
		rx: /^(?:if\s+|when\s+)?(?:the\s+)?base\s?le?ve?l\s+(?:is\s+)?(?:(?:of\s+)?at least\s+\d+|reaches\s+\d+|\d+\s+or\s+(?:higher|above|more))/i },
	{ fam: 'Nível', id: 'l_max', name: 'Nível de base abaixo de N', fields: [{ k: 'n', l: 'Abaixo de', t: 'num', v: 100 }], body: 1,
		make: (f, b) => `${C('CC6600', 'Base Level')} is below ${C('0000FF', f.n)}:\n${b}`, why: 'Acende com nível < N.',
		rx: /^(?:if\s+|when\s+)?(?:the\s+)?base\s?le?ve?l\s+(?:is\s+)?(?:(?:below|less than|under|lower than)\s+\d+|\d+\s+or\s+(?:less|lower|below))/i },
	{ fam: 'Nível', id: 'j_every', name: 'A cada N níveis de classe', fields: [{ k: 'n', l: 'A cada', t: 'num', v: 5 }], body: 1,
		make: (f, b) => `For each ${C('0000FF', f.n)} ${C('CC6600', 'Job Level')}:\n${b}`, why: 'Multiplica pelo Job Level ÷ N.',
		rx: /^(?:for each|for every|every|per)\s+(?:\d+\s+)?job\s?le?ve?ls?\b/i },
	{ fam: 'Nível', id: 'j_min', name: 'Job Level pelo menos N', fields: [{ k: 'n', l: 'Job Level', t: 'num', v: 50 }], body: 1,
		make: (f, b) => `${C('CC6600', 'Job Level')} at least ${C('0000FF', f.n)}:\n${b}`, why: 'Acende com Job Level ≥ N.',
		rx: /^(?:if\s+|when\s+)?job\s?le?ve?l\s+(?:is\s+)?(?:(?:of\s+)?at least\s+\d+|\d+\s+or\s+(?:higher|above|more))/i },
	{ fam: 'Nível', id: 'l_inline', name: 'Bônus por N níveis (na linha)',
		fields: [{ k: 's', l: 'Bônus', t: 'text', v: 'ATK' }, { k: 'v', l: 'Valor', t: 'num', v: 1 }, { k: 'n', l: 'A cada', t: 'num', v: 10 }],
		make: f => `${f.s} +${f.v} per ${f.n} Base Levels.`, why: 'A conta fica na própria linha.',
		rx: /[+-]\s?\d+%?\s+(?:per|for every|for each)\s+(?:\d+\s+)?base\s?le?ve?ls?/i },
	{ fam: 'Nível', id: 'l_cap', name: 'Teto de nível', inline: 1, fields: [{ k: 'n', l: 'Até o nível', t: 'num', v: 180 }],
		make: f => `(Up to Base Level ${f.n})`, why: 'A conta por nível para no teto.', rx: /up\s?to\s+(?:base\s?le?ve?l|level)\s*\d+/i },

	// ---- Atributo
	{ fam: 'Atributo', id: 'a_every', name: 'A cada N pontos de atributo base', fields: [{ k: 'n', l: 'A cada', t: 'num', v: 10 }, { k: 'a', l: 'Atributo', t: 'stat', v: 'VIT' }], body: 1,
		make: (f, b) => `For each ${C('CC6600', f.n)} Base ${C('CC6600', f.a)}:\n${b}`, why: 'Conta pelo atributo base (sem bônus).',
		rx: new RegExp(`^(?:for each|for every|every|per)\\s+(?:\\d+\\s+)?(?:points?\\s+(?:of|in)\\s+)?(?:base|pure)\\s+${STATS_RX}\\b`, 'i') },
	{ fam: 'Atributo', id: 'a_min', name: 'Atributo base pelo menos N', fields: [{ k: 'a', l: 'Atributo', t: 'stat', v: 'STR' }, { k: 'n', l: 'Pelo menos', t: 'num', v: 80 }], body: 1,
		make: (f, b) => `Base ${C('CC6600', f.a)} at least ${C('0000FF', f.n)}:\n${b}`, why: 'Acende com o atributo base ≥ N.',
		rx: new RegExp(`^(?:if\\s+|when\\s+)?(?:both\\s+)?(?:base|pure)\\s+${STATS_RX}.*?(?:at least\\s+\\d+|\\d+\\s+or\\s+(?:higher|above|more))`, 'i') },
	{ fam: 'Atributo', id: 'a_sum', name: 'Soma de dois atributos',
		fields: [{ k: 'n', l: 'A cada', t: 'num', v: 80 }, { k: 'a', l: 'Atributo', t: 'stat', v: 'INT' }, { k: 'b', l: 'e', t: 'stat', v: 'DEX' }], body: 1,
		make: (f, b) => `For every ${f.n} points of the sum of base ${C('CC6600', f.a)} and ${C('CC6600', f.b)}:\n${b}`, why: 'Soma os dois atributos base.',
		rx: /^for (?:each|every)\s+(?:total of\s+)?\d+\s+.*?sum of/i },
	{ fam: 'Atributo', id: 'a_cap', name: 'Teto do atributo', inline: 1, fields: [{ k: 'a', l: 'Atributo', t: 'stat', v: 'VIT' }, { k: 'n', l: 'Até', t: 'num', v: 100 }],
		make: f => `(up to Base ${f.a} ${f.n})`, why: 'A conta para no teto.', rx: new RegExp(`\\(up to base ${STATS_RX}\\s+\\d+\\)`, 'i') },

	// ---- Conjunto
	{ fam: 'Conjunto', id: 's_with', name: 'Conjunto com…', fields: [{ k: 'p', l: 'Peças', t: 'items', v: [] }], body: 1,
		make: (f, b) => `When equipped with ${pieces(f.p)}:\n${b}`,
		why: 'Acende com todas as peças vestidas. O nome precisa ser o do jogo (o escolhedor garante).', rx: /^when equipped (?:together )?with\s+.+:$/i },
	{ fam: 'Conjunto', id: 's_total', name: 'Refino total do conjunto', fields: [{ k: 'n', l: 'Pelo menos +', t: 'num', v: 18 }], body: 1,
		make: (f, b) => `${C('0000FF', 'Total Refine Level of entire set')} at least ${C('0000FF', `+${f.n}`)}:\n${b}`,
		why: 'Logo abaixo do "Conjunto com…" (pode ter separador no meio): continua aquele conjunto.',
		rx: /^(?:if\s+)?(?:the\s+)?(?:total refine levels?\s+of\s+(?:the\s+)?(?:entire\s+)?set|refine level is total)/i },
	{ fam: 'Conjunto', id: 's_every', name: 'A cada N refinos do conjunto', fields: [{ k: 'n', l: 'A cada', t: 'num', v: 1 }], body: 1,
		make: (f, b) => `${C('0000FF', `For each ${refs(f.n)} of entire set`)}:\n${b}`, why: 'Soma o refino de todas as peças do conjunto.',
		rx: /^(?:for each|for every)\s+(?:\d+\s+)?refine levels?\s+of\s+(?:the\s+)?entire set/i },
	{ fam: 'Conjunto', id: 's_each', name: 'Refino de cada peça +N', fields: [{ k: 'p', l: 'Peças', t: 'items', v: [] }, { k: 'n', l: 'Refino +', t: 'num', v: 7 }], body: 1,
		make: (f, b) => `${C('0000FF', 'Refine Level')} of ${pieces(f.p)} each is ${C('0000FF', `+${f.n} or higher`)}:\n${b}`,
		why: 'Cada peça citada precisa estar vestida e refinada.', rx: /^(?:if\s+|when\s+)?(?:the\s+)?refine levels?\s+of\s+.+?\s+(?:each\s+)?(?:is|are)\s+\+?\d+/i },
	{ fam: 'Conjunto', id: 'o_every', name: 'A cada N refinos de outra peça', fields: [{ k: 'p', l: 'Peça ou encaixe', t: 'piece', v: [] }, { k: 'n', l: 'A cada', t: 'num', v: 2 }], body: 1,
		make: (f, b) => `${C('0000FF', `For each ${refs(f.n)}`)} of ${pieces(f.p)}:\n${b}`, why: 'Usa o refino da peça vestida (pelo nome ou pelo encaixe).',
		rx: /^(?:for each|for every|every|per)\s+(?:\d+\s+)?refine levels?\s+of\s+(?!(?:the\s+)?entire set)/i },

	// ---- Grau
	{ fam: 'Grau', id: 'g_block', name: 'Bloco de graus', fields: [],
		make: () => `${C('CC3D3D', '[Grade Bonus]')}\n[Grade D]: Bonus...\n[Grade C]: Bonus...\n[Grade B]: Bonus...\n[Grade A]: Bonus...`,
		why: 'Cada linha acende com o grau da cópia.', rx: /^\[grade\s+[dcba]\]\s*:/i },
	{ fam: 'Grau', id: 'g_inline', name: 'Grau + por N refinos',
		fields: [{ k: 'g', l: 'Grau', t: 'grade', v: 'A' }, { k: 's', l: 'Bônus', t: 'text', v: 'P.ATK' }, { k: 'v', l: 'Valor', t: 'num', v: 1 }, { k: 'n', l: 'A cada', t: 'num', v: 3 }],
		make: f => `[Grade ${f.g}]: ${f.s} +${f.v} per ${C('0000FF', `${f.n} Refine Levels`)}.`, why: 'Acende pelo grau e conta pelo refino.',
		rx: /^\[grade\s+[dcba]\].*?per\s+\d+\s+refine levels?/i },
	{ fam: 'Grau', id: 'g_other', name: 'Grau de outra peça', fields: [{ k: 'p', l: 'Peça ou encaixe', t: 'piece', v: [] }, { k: 'g', l: 'Grau', t: 'grade', v: 'C' }], body: 1,
		make: (f, b) => `If the ${pieces(f.p)}'s Grade is ${C('CC3D3D', f.g)} or higher:\n${b}`, why: 'Usa o grau da peça vestida.',
		rx: /^(?:if|when)\s+(?:the\s+)?.+?(?:'s|')\s+grades?\s+(?:is|are)\s+[dcba]/i },

	// ---- Quem usa
	{ fam: 'Quem usa', id: 'c_class', name: 'Equipado por classe', fields: [{ k: 'c', l: 'Classes', t: 'classes', v: [] }], body: 1,
		make: (f, b) => `When equipped by ${listOf(f.c.map(x => C('0033CC', x)))}:\n${b}`, why: 'Acende para a classe ("Swordman classes" = a família inteira).',
		rx: /^(?:when|if)\s+(?:equipped|worn|used)\s+by\s+.+/i },
	{ fam: 'Quem usa', id: 'k_every', name: 'A cada nível da skill', fields: [{ k: 'k', l: 'Skill', t: 'skill', v: '' }], body: 1,
		make: (f, b) => `For each Level of ${C('009900', f.k)}:\n${b}`, why: 'Multiplica pelo nível aprendido da skill.',
		rx: /^(?:for each|for every|per)\s+(?:learned\s+|skill\s+)?level of\s+.+/i },
	{ fam: 'Quem usa', id: 'k_learned', name: 'Skill aprendida / dominada', fields: [{ k: 'k', l: 'Skill', t: 'skill', v: '' }, { k: 'm', l: 'Quando', t: 'sel', o: ['learned', 'mastered'], v: 'learned' }], body: 1,
		make: (f, b) => `When ${C('009900', f.k)} is ${f.m}:\n${b}`, why: 'learned = nível 1 ou mais; mastered = nível máximo.',
		rx: /^(?:when|if)\s+(?:level\s+\d+\s+)?.+?\s+is\s+(?:learned|mastered)\b/i },

	// ---- Carta
	{ fam: 'Carta', id: 'card_with', name: 'Com a carta…', fields: [{ k: 'p', l: 'Carta', t: 'card', v: [] }], body: 1,
		make: (f, b) => `When compounded with ${pieces(f.p)}:\n${b}`, why: 'Acende com a carta encaixada nesta cópia.', rx: /^(?:when|if)\s+compounded\s+with\s+.+/i },
	{ fam: 'Carta', id: 'ench_with', name: 'Com o encantamento…', fields: [{ k: 'p', l: 'Encantamento', t: 'ench', v: [] }], body: 1,
		make: (f, b) => `When enchanted with ${pieces(f.p)}:\n${b}`, why: 'Acende com o encantamento nesta cópia.', rx: /^(?:when|if)\s+enchanted\s+with\s+.+/i },
];
// o bloco de graus mora em Grau; em Estrutura não repete
MODELS.splice(MODELS.findIndex(m => m.id === 'grade'), 1);

// quantos itens do jogo escrevem assim (31.595 descrições, levantamento do #1000; regerar com docs/editor-itens/gerar_preview_descricao.py)
const COUNTS = { sep: 25933, ficha: 27695, nota: 939, r_at: 3964, r_every: 3005, r_above: 80, r_inline: 218, r_formula: 32, r_cap: 51, l_every: 282,
	l_above: 58, l_min: 410, l_max: 67, j_every: 6, j_min: 1, l_inline: 1, l_cap: 152, a_every: 309, a_min: 294, a_sum: 15, a_cap: 16, s_with: 3532,
	s_total: 460, s_every: 126, s_each: 277, o_every: 444, g_block: 971, g_inline: 216, g_other: 318, c_class: 279, k_every: 533, k_learned: 160,
	card_with: 89, ench_with: 33 };
for (const m of MODELS) m.count = COUNTS[m.id] || 0;
// itens de exemplo conferidos no levantamento (a aba Exemplos completa com outros achados pelo reconhecedor)
const EXAMPLES = { s_with: [1326], s_total: [1326, 1336], s_every: [24025, 24026], s_each: [1326, 1846], r_at: [1326, 2157], r_formula: [1443, 1400],
	l_every: [1296], l_above: [1292, 1443], a_every: [1845], c_class: [1100, 460111], k_every: [590000], k_learned: [1188], card_with: [1320],
	ench_with: [313425], o_every: [1618, 19308], g_block: [460111], g_other: [590079], l_min: [590025], l_max: [1618], r_cap: [480365],
	r_above: [18908], g_inline: [590023], l_inline: [700004], j_every: [2795] };
for (const m of MODELS) m.ex = EXAMPLES[m.id] || [];

export const FAMILIES = [...new Set(MODELS.map(m => m.fam))];
export const byId = Object.fromEntries(MODELS.map(m => [m.id, m]));
/** Campos que vêm de escolhedor (lista de nomes). */
export const PICKED = new Set(['items', 'piece', 'card', 'ench', 'classes', 'skill']);
/** Encaixes genéricos que o tooltip entende no lugar do nome da peça. */
export const SLOTS = ['equipped Weapon', 'equipped Armor', 'equipped Shield', 'equipped Garment', 'equipped Shoes', 'equipped Headgear',
	'enchanted Headgear', 'enchanted Armor', 'enchanted Equipment'];
/** Valores do campo; os de escolhedor começam vazios. */
export const defaults = m => Object.fromEntries(m.fields.map(x => [x.k, Array.isArray(x.v) ? [...x.v] : x.v]));
/** Linha de exemplo para o menu (campos de escolha com o nome do campo). */
export function sample(m) {
	const f = defaults(m);
	for (const x of m.fields) if (PICKED.has(x.t)) f[x.k] = x.t === 'skill' ? `<${x.l.toLowerCase()}>` : [`<${x.l.toLowerCase()}>`];
	return m.make(f, 'Bonus...').replace(/\^[0-9a-fA-F]{6}/g, '').split('\n')[0];
}
/** Modelo que reconhece a linha (sem as cores), ou null. */
export const recognize = t => MODELS.find(m => m.id !== 'nota' && m.rx.test(t)) || null;

const DescModels = { MODELS, FAMILIES, STATS, GRADES, SLOTS, PICKED, byId, defaults, sample, recognize, listOf };
export default DescModels;
