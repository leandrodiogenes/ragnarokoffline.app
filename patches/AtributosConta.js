/** Contas e textos da janela Atributos, sem tela. Teste: node scripts/midgard/test-atributos.mjs */
const RACES = ['Amorfo', 'Morto-vivo', 'Bruto', 'Planta', 'Inseto', 'Peixe', 'Demônio', 'Humanoide', 'Anjo', 'Dragão', 'Jogador humano', 'Jogador Doram'];
const ELEMENTS = ['Neutro', 'Água', 'Terra', 'Fogo', 'Vento', 'Veneno', 'Sagrado', 'Sombrio', 'Fantasma', 'Maldito'];
const SIZES = ['Pequeno', 'Médio', 'Grande'];
const CLASSES = ['Monstros comuns', 'Chefes', 'Guardiões', '', 'Campo de batalha', 'Evento'];
const EFFECTS = { 0: 'Petrificação', 1: 'Congelamento', 2: 'Atordoamento', 3: 'Sono', 4: 'Veneno', 5: 'Maldição', 6: 'Silêncio', 7: 'Confusão', 8: 'Cegueira', 9: 'Sangramento', 10: 'Veneno mortal' };
/** Tipo do alvo -> [nomes, índice de "todos", texto de "todos"]. Índices do rAthena. */
const KINDS = { race: [RACES, 12, 'Todas as raças'], class: [CLASSES, 6, 'Qualquer monstro'], ele: [ELEMENTS, 10, 'Todos os elementos'], size: [SIZES, 3, 'Todos os tamanhos'] };
const EQUIP = [[0x2, 'Arma'], [0x10, 'Armadura'], [0x100, 'Elmo'], [0x20, 'Escudo'], [0x4, 'Capa'], [0x40, 'Calçado']];

export const TABS = ['Resumo', 'Ataque', 'Contra alvos', 'Magia', 'Defesa', 'Habilidades', 'Utilidade', 'Buffs'];
const stat = (key, id, cap, help) => ({ key, id, cap, name: key.toUpperCase(), help });
export const BASE = [
	stat('str', 13, 0, 'Força: ATK corpo a corpo e peso'), stat('agi', 14, 1, 'Agilidade: ASPD e esquiva'), stat('vit', 15, 2, 'Vitalidade: HP, DEF e resistência a efeitos'),
	stat('int', 16, 3, 'Inteligência: MATK, SP e conjuração'), stat('dex', 17, 4, 'Destreza: ATK à distância, precisão e conjuração'), stat('luk', 18, 5, 'Sorte: crítico e um pouco de tudo')
];
export const TRAITS = [
	stat('pow', 219, 6, 'Power: ATK e P.Atk'), stat('sta', 220, 7, 'Stamina: Res, que reduz o dano físico'), stat('wis', 221, 8, 'Wisdom: M.Res, que reduz o dano mágico'),
	stat('spl', 222, 9, 'Spell: MATK e S.Matk'), stat('con', 223, 10, 'Concentration: precisão, esquiva, P.Atk e S.Matk'), stat('crt', 224, 11, 'Creative: H.Plus (cura) e C.Rate (dano crítico)')
];

/** Custo de subir n pontos a partir de `from` (PC_STATUS_POINT_COST do rAthena; talentos custam 1). */
export function costOf(s, from, n, renewal = true) {
	let sum = 0;
	for (let x = from; x < from + n; x++) sum += s.id >= 219 ? 1 : !renewal ? 1 + Math.floor((x + 9) / 10) : x < 100 ? 2 + Math.trunc((x - 1) / 10) : 16 + 4 * Math.floor((x - 100) / 5);
	return sum;
}
/** next = custo informado pelo servidor; 0 quer dizer que o atributo está no máximo. */
export const canAdd = (s, value, added, left, next, cap, renewal = true) => next > 0 && (!cap || value + added < cap[s.cap]) && costOf(s, value + added, 1, renewal) <= left;

const floor = s => s.id >= 219 ? 0 : 1;
/** Menor valor do atributo: 1; talento: 0. */
export const minOf = floor;
/** Pontos que faltam para sair de `now` e chegar em `want` (listas na ordem BASE + TRAITS), em texto; vazio = dá. */
export function missingText(now, want, points, cap, renewal = true) {
	const all = [...BASE, ...TRAITS], left = [...points];
	for (const [i, s] of all.entries()) {
		if (cap && want[i] > now[i] && want[i] > cap[s.cap]) return `${s.name} passa do máximo (${cap[s.cap]})`;
		left[i < 6 ? 0 : 1] += costOf(s, floor(s), now[i] - floor(s), renewal) - costOf(s, floor(s), want[i] - floor(s), renewal);
	}
	return [['atributo', left[0]], ['talento', left[1]]].filter(([, n]) => n < 0).map(([t, n]) => `Faltam ${n1(-n)} pontos de ${t}`).join('. ');
}
/** Nome do preset em base64url: vai pelo chat e fica numa variável do personagem. */
export const encodeName = text => btoa(String.fromCharCode(...new TextEncoder().encode(text))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const decodeName = text => new TextDecoder().decode(Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)));
export function parsePreset(line) { const [slot, name, values, auto] = line.split(' '); return { slot: Number(slot), name: decodeName(name), values: values.split(',').map(Number), auto: auto === '1' }; }
/** Linhas do cartão de tempos: [texto, valor, destaque]. */
export function timesOf([, , v0, v1, f0, f1, d0, d1, c0, c1]) {
	const sec = x => `${n1(x / 1000)} s`, both = (a, b) => a === b ? sec(a) : `${sec(a)} → ${sec(b)}`;
	return [['Barra de conjuração', both(v0 + f0, v1 + f1), true], ['Parte variável', both(v0, v1)], ['Parte fixa', both(f0, f1)], ['Pós-conjuração', both(d0, d1), d0 !== d1], ['Recarga', both(c0, c1), c0 !== c1]];
}

const n1 = x => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
const signed = (x, unit = '%') => `${x > 0 ? '+' : x < 0 ? '−' : ''}${n1(Math.abs(x))}${unit}`;
/** Condição BF_* em texto: "físico, à distância". Vazio = vale sempre. */
function condition(flag) {
	const types = [[1, 'físico'], [2, 'mágico'], [4, 'outros']].filter(([bit]) => flag & bit).map(t => t[1]);
	const only = [[0x10, 0x40, 'corpo a corpo', 'à distância'], [0x100, 0x200, 'habilidades', 'ataque normal']].map(([a, b, x, y]) => !(flag & a) === !(flag & b) ? '' : flag & a ? x : y);
	return [types.length < 3 ? types.join(' e ') : '', ...only].filter(Boolean).join(', ');
}
const CARD = 'Multiplica o ATK da arma e dos equipamentos. Raça, classe, elemento e tamanho multiplicam entre si.';
const MCARD = 'Multiplica o dano mágico. Raça, classe, elemento e tamanho multiplicam entre si.';
const STEPS = ['Arma e equipamento × elemento, raça, tamanho e classe', 'Soma o ATK % e o ATK dos atributos', '× P.Atk, depois soma a maestria', '× dano crítico, × corpo a corpo ou distância', '× força da habilidade', 'Res e DEF do alvo', '× bônus da habilidade'];

/** Linhas em que o filtro ou o nível separa bônus diferentes (attributes.cpp, parâmetro "apart"). */
const APART = new Set(['auto', 'autohit', 'autoskill', 'eff', 'effhit']);
/** Valores dos pacotes que o servidor também sabe dizer de onde vêm. */
const MAIN = new Set(['atak', 'matak', 'def', 'mdef', 'hit', 'flee', 'flee2', 'critical', 'patk', 'smatk', 'res', 'mres', 'hplus', 'crate']);
/** Valores em duas partes: a comparação soma as duas. */
const PAIRS = { atak: 'atak2', matak: 'matak2', def: 'def2', mdef: 'mdef2' };
/** Bônus em que o número maior é pior (tempo, custo). */
const WORSE = new Set(['spuse', 'skcool', 'skdelay', 'skvarms', 'skfixms', 'fixcast', 'varcastms', 'fixcastms', 'hploss', 'sploss']);
const MIDGARD = { forge: 'Grade da Forja', bestiary: 'Bestiário', mvp: 'MVPs', legacy: 'Legado de classes', board: 'Tabuleiro', arsenal: 'Arsenal' };
/** Atributo (STR, POW...) como linha clicável. */
export const statRowOf = (s, v) => ({ key: s.key, label: s.name, value: signed(v[`${s.key}2`] || 0, ''), help: `${s.help}.`, from: { name: s.key, subs: '-1', extra: 0, text: x => signed(x, ''), raw: Number(v[`${s.key}2`]) || 0 } });
/** Resposta do "from" -> [{ title, note, value, index, item }], do maior para o menor. Tipos: e_trace (attributes.hpp). */
export function sourcesOf(from, list, itemName, skillName, powerName) {
	const out = list.map(([kind, name, index, worn, ids, value]) => {
		const piece = worn ? itemName(worn, index) : '';
		const [title, note, item = 0, slot = 0] = {
			1: [piece, 'Efeito da peça', worn, index], 2: [itemName(ids[0]), `Carta em ${piece}`, ids[0]], 3: [piece, 'Afixo', worn, index],
			4: [ids.map(id => itemName(id)).join(' + '), 'Conjunto', ids[0]], 5: ['Refino das armaduras', 'Soma das peças'], 6: [(ids[0] && skillName(ids[0])) || 'Buff', 'Buff ativo'],
			7: ['Coleção de itens', 'Álbum'], 8: ['Efeito temporário', 'Item usado ou bônus por tempo'], 9: name === 'power' ? [powerName(ids[0]), 'Poder do Legado'] : [MIDGARD[name] || name, 'Midgard'],
			10: ['Habilidades', 'Passivas'], 11: ['Pet', 'Bônus do pet']
		}[kind] || ['Outros', ''];
		return { title, note, value: from.text(value), item, index: slot, n: value, ...(kind === 4 ? { set: ids } : {}) };
	}).sort((a, b) => Math.abs(b.n) - Math.abs(a.n));
	const rest = from.raw === undefined ? 0 : from.raw - out.reduce((sum, r) => sum + r.n, 0);
	if (rest) out.push({ title: 'Classe, habilidades e buffs', note: 'O que não vem de itens', value: from.text(rest), item: 0, index: 0, n: rest });
	return out;
}

/** v = valores dos pacotes; data = resposta do @statui (nulo enquanto carrega). Devolve { aba: [{ title, rows | steps }] }. */
export function build(v, data, skillName, mobName, renewal = true) {
	const by = new Map(), used = new Set();
	for (const [name, sub, value, extra = 0] of data?.rows || []) { if (!by.has(name)) by.set(name, []); by.get(name).push({ sub, value, extra }); }
	by.get('sk')?.sort((a, b) => b.value - a.value);
	const raw = name => { used.add(name); return by.get(name) || []; };
	const get = name => raw(name)[0]?.value || 0;
	const V = key => n1(v[key] || 0), pair = (a, b) => `${V(a)} ${v[b] < 0 ? '−' : '+'} ${n1(Math.abs(v[b] || 0))}`;
	const plain = (key, label, value, help, note = '') => ({ key, label, value, help, note, n: (Number(v[key]) || 0) + (Number(v[PAIRS[key]]) || 0), ...(MAIN.has(key) ? { from: { name: key, subs: '-1', extra: 0, text: x => signed(x, '') } } : {}) });
	const row = (key, label, value, help, note = '') => ({ key, label, value, help, note, hidden: true });
	/** Origem da linha (@statui from): nome, subs, filtro; text = valor de cada origem; raw = total cru, para achar o resto. */
	const src = (r, name, subs, extra, text, raw) => ({ ...r, from: { name, subs, extra, text, raw } });
	const yes = () => 'Sim';
	/** Bônus simples; some quando é zero. dir = -1 quando o valor do servidor é uma redução. */
	const one = (name, label, help, { unit = '%', dir = 1, div = 1, note = '' } = {}) => { const x = get(name), text = y => signed(y * dir / div, unit); return x ? [src(row(name, label, text(x), help, note), name, '-1', 0, text, x)] : []; };
	const flag = (name, label, help) => get(name) ? [src(row(name, label, 'Sim', help), name, '-1', 0, yes)] : [];
	/** Lista por alvo: cada linha já traz o "todos" somado, como a batalha faz. */
	const list = (name, kind, label, help, { dir = 1, max = Infinity, unit = '%' } = {}) => {
		const [names, ALL, every] = KINDS[kind], rows = raw(name), all = rows.find(r => r.sub === ALL)?.value || 0, text = x => signed(Math.min(x, max) * dir, unit), each1 = x => signed(x * dir, unit);
		return [...(all ? [src(row(`${name}:${ALL}`, label + every.toLowerCase(), text(all), help), name, `${ALL}`, 0, each1, all)] : []),
			...rows.filter(r => r.sub !== ALL && names[r.sub]).map(r => src(row(`${name}:${r.sub}`, label + names[r.sub], text(all + r.value), help), name, `${ALL},${r.sub}`, 0, each1, all + r.value))];
	};
	const when = (name, kind, label, help, dir = 1) => {
		const [names, ALL, every] = KINDS[kind];
		return raw(name).map((r, i) => { const only = condition(r.extra); return src(row(`${name}:${r.sub}:${i}`, label + (r.sub === ALL ? every.toLowerCase() : names[r.sub]) + (only ? ` (${only})` : ''), signed(r.value * dir), help), name, `${r.sub}`, r.extra, x => signed(x * dir), r.value); });
	};
	/** Máscara de bits: um alvo por bit. */
	const mask = (name, label, help) => ['race', 'class', 'ele'].flatMap(kind => {
		const bits = get(name + kind), [names, ALL, every] = KINDS[kind];
		return bits & (1 << ALL) ? [src(row(name + kind, label + every.toLowerCase(), 'Sim', help), name + kind, '-1', 0, yes)] : names.flatMap((n, i) => n && bits & (1 << i) ? [src(row(`${name}${kind}:${i}`, label + n, 'Sim', help), name + kind, '-1', 0, yes)] : []);
	});
	const each = (name, label, text, help) => raw(name).map((r, i) => src(row(`${name}:${r.sub}:${i}`, label(r), text(r), help), name, `${r.sub}`, APART.has(name) ? r.extra : 0, x => text({ ...r, value: x }), r.value));
	const skill = (name, title, text, help) => ({ title, rows: each(name, r => skillName(r.sub), text, help) });
	const effect = r => EFFECTS[r.sub] || `Efeito #${r.sub}`;
	const gear = (name, label, help) => { const bits = get(name); return bits ? [src(row(name, label, EQUIP.filter(([bit]) => bits & bit).map(p => p[1]).join(', ') || 'Sim', help), name, '-1', 0, yes)] : []; };
	const ms = r => signed(r.value / 1000, ' s'), chance = r => `${n1(r.value / 100)}%`;
	const taken = (name, label, help = 'Muda o dano recebido deste tipo.') => one(name, label, help, { dir: -1 });

	const noCast = data && data.cast[0] >= data.cast[1], rescap = data?.rescap ?? 50, aspdNote = data?.aspdmax ? 'ASPD no máximo' : '', critical = `× ${n1(1.4 + (v.crate || 0) / 100)}`;
	const atk = one('atkrate', 'ATK %', ['Soma esta porcentagem do ATK da arma e dos equipamentos.', 'Entra na hora do golpe, por isso não aparece no número de ATK. Não é multiplicado por raça, tamanho ou elemento.']);
	const melee = one('short', 'Dano corpo a corpo', 'Aumenta todo ataque físico corpo a corpo.'), far = one('long', 'Dano à distância', 'Aumenta todo ataque físico à distância.');
	const critatk = one('critatk', 'Dano crítico', renewal ? ['Vale inteiro no ataque normal.', `Em habilidades que dão crítico vale a metade: ${signed(get('critatk') / 2)}.`] : 'Aumenta o dano dos golpes críticos.');
	const DEF = 'Ignora esta parte da DEF do alvo. O máximo é 100%. Raça e classe somam.', MDEF = 'Ignora esta parte da MDEF do alvo. O máximo é 100%. Raça e classe somam.';
	const pierce = [...list('idefrace', 'race', 'Ignora DEF: ', DEF, { max: 100 }), ...list('idefclass', 'class', 'Ignora DEF: ', DEF, { max: 100 })];
	const ele = list('ele', 'ele', 'Contra: ', CARD), size = list('size', 'size', 'Contra: ', CARD), race = list('race', 'race', 'Contra: ', CARD), klass = list('class', 'class', 'Contra: ', CARD);
	const cast = one('varcast', 'Variável, por itens', noCast ? ['Sua DEX e INT já zeram a conjuração variável.', 'Este bônus não muda nada agora, a menos que sua DEX ou INT caia.'] : 'Reduz a conjuração variável de todas as habilidades.', { dir: -1, note: noCast ? 'sem efeito' : '' });
	const always = (rows, key, label, help) => rows.length ? rows : [{ ...row(key, label, '0%', help), n: 0 }];
	const stats = data ? Math.min(100, Math.sqrt(Math.max(0, data.cast[0]) / data.cast[1]) * 100) : 0;
	const casting = { title: 'Conjuração', rows: !data ? [] : [
		{ n: Math.round(stats * 10) / 10, delta: x => signed(-x), ...row('caststat', 'Variável, por DEX e INT', signed(-Math.round(stats * 10) / 10), [`DEX × 2 + INT = ${n1(data.cast[0])}. Com ${n1(data.cast[1])}, a conjuração variável zera.`, 'DEX e INT não mudam a conjuração fixa.'], noCast ? 'zerada' : '') },
		...always(cast, 'varcast', 'Variável, por itens', 'Nenhum bônus de itens agora.'),
		...always(one('fixcast', 'Fixa, por itens', 'Só o maior bônus vale. DEX e INT não mudam a conjuração fixa.'), 'fixcast', 'Fixa, por itens', ['Nenhum bônus de itens agora.', 'DEX e INT não mudam a conjuração fixa. O efeito dos buffs aparece no tempo da habilidade, na aba Magia.']),
		...always(one('delay', 'Pós-conjuração', 'Espera depois de usar uma habilidade.', { dir: -1 }), 'delay', 'Pós-conjuração', 'Nenhum bônus de itens agora.')
	] };
	const matkp = one('matkrate', 'MATK %', 'Aumenta o MATK na hora da magia. Não aparece no número de MATK.');
	const hp = one('hprate', 'HP máximo %', 'Já está no seu HP máximo.');
	/** Roubo: em destaque, o quanto rouba (é o que sobe com o refino); a chance vai ao lado e tem a própria linha na aba Utilidade. */
	const tenth = x => `${n1(x / 10)}%`, steal = (what, name) => { const per = get(`${name}per`), text = x => `${n1(x)}%`; return per ? [src(row(`${name}per`, `Roubo de ${what}`, text(per), `A cada golpe, ${tenth(get(name))} de chance de recuperar ${what} igual a ${n1(per)}% do dano.`, `${tenth(get(name))} de chance`), `${name}per`, '-1', 0, text, per)] : []; };
	const stealChance = (what, name) => raw(name).map(r => src(row(name, `Chance de roubar ${what}`, tenth(r.value), 'Chance a cada golpe. Acima de 100% não muda nada.'), name, '-1', 0, tenth, r.value));
	const timed = (name, label, unit, dir, help) => each(name, r => `${label}, a cada ${n1(r.sub / 1000)} s`, r => signed(r.value * dir, unit), help);
	const drain = [...steal('HP', 'hpdrain'), ...steal('SP', 'spdrain')];
	const skills = skill('sk', 'Dano por habilidade', r => signed(r.value), 'Aumenta só o dano desta habilidade, no fim da conta.');
	/** ASPD % vale sobre o que falta para 195; o direto soma inteiro (status_calc_bl_main). */
	const aspdRate = one('aspdrate', 'ASPD % dos itens', ['Vale só sobre o que falta para 195: quanto mais rápido você já é, menos rende.', 'Já está no número de ASPD.'], { note: aspdNote }), aspdFlat = one('aspdflat', 'ASPD direto dos itens', 'Soma inteiro. Já está no número de ASPD.', { unit: '', note: aspdNote });
	const aspd = { ...plain('aspd', 'ASPD', V('aspd'), `Velocidade de ataque.${data?.aspd ? ` O máximo do servidor é ${data.aspd[0]}.` : ''}`, !data?.aspd ? '' : data.aspdmax ? 'no máximo' : `máximo ${data.aspd[0]}`), parts: [...aspdRate, ...aspdFlat].map(x => x.from) };
	if (renewal && data?.aspd) {
		const base = data.aspd[1], rate = Math.trunc(Math.max(195 - base, 2) * get('aspdrate') / 100), direct = get('aspdflat'), rest = (Number(v.aspd) || 0) - base - rate - direct;
		aspd.steps = [['Classe, arma, AGI e DEX', 'Ponto de partida', n1(base)], ...(rate || get('aspdrate') ? [['ASPD % dos itens', `${n1(get('aspdrate'))}% do que falta para 195`, signed(rate, '')]] : []), ...(direct ? [['ASPD direto dos itens', 'Soma inteiro', signed(direct, '')]] : []),
			...(rest ? [rest < 0 && data.aspdmax ? ['Acima do máximo', `O servidor para em ${data.aspd[0]}`, signed(rest, '')] : ['Buffs e arredondamento', '', signed(rest, '')]] : [])];
	}
	const main = [
		plain('atak', 'ATK', pair('atak', 'atak2'), 'ATK dos atributos + ATK da arma e dos equipamentos.'),
		...(renewal ? [plain('patk', 'P.Atk', V('patk'), `Multiplica o dano físico: ${signed(v.patk || 0)}.`)] : []),
		plain('critical', 'Crítico', V('critical'), 'Chance de crítico, antes de descontar a defesa do alvo contra crítico.'),
		plain('hit', 'Precisão', V('hit'), 'Comparada com a esquiva do alvo, dá a chance de acertar.'),
		aspd
	];

	const tabs = {
		Resumo: [
			{ title: 'Valores principais', rows: main },
			{ title: 'Defesa', rows: [
				plain('def', 'DEF', pair('def', 'def2'), renewal ? 'DEF dos atributos + DEF dos equipamentos.' : 'DEF dos equipamentos + DEF dos atributos.'), plain('mdef', 'MDEF', pair('mdef', 'mdef2'), renewal ? 'MDEF dos atributos + MDEF dos equipamentos.' : 'MDEF dos equipamentos + MDEF dos atributos.'),
				plain('flee', 'Esquiva', V('flee'), 'Comparada com a precisão do inimigo, dá a chance de escapar do golpe.'), plain('flee2', 'Esquiva perfeita', V('flee2'), 'Chance de escapar de qualquer golpe normal.'),
				...(renewal ? [plain('res', 'Res', V('res'), 'Reduz o dano físico antes da DEF.'), plain('mres', 'M.Res', V('mres'), 'Reduz o dano mágico antes da MDEF.')] : []),
				...(data ? [{ ...plain('hp', 'HP máximo', n1(data.hp), 'Já com todos os bônus.'), n: data.hp }, { ...plain('sp', 'SP máximo', n1(data.sp), 'Já com todos os bônus.'), n: data.sp }] : [])
			] },
			{ title: 'Bônus escondidos', rows: [...atk, ...melee, ...far, ...critatk, ...matkp, ...pierce.slice(0, 1), ...ele.slice(0, 1), ...size.slice(0, 1), ...race.slice(0, 1), ...klass.slice(0, 1)] },
			casting,
			{ title: 'Vale a pena olhar', rows: [...skills.rows.slice(0, 5), ...drain, ...hp] }
		],
		Ataque: [
			{ title: 'Dano', rows: [...main, ...atk, ...one('watkrate', 'ATK da arma %', 'Já está no número de ATK.'), ...melee, ...far, ...one('weaponatk', 'ATK com a arma atual', 'ATK extra por usar este tipo de arma.', { unit: '' }),
				...one('weapondmg', 'Dano com a arma atual', 'Dano extra por usar este tipo de arma.'), ...one('skillratio', 'Força das habilidades', 'Soma na porcentagem de todas as habilidades.')] },
			{ title: 'Crítico e golpe', rows: [
				...critatk, ...(renewal ? [plain('crate', 'C.Rate', V('crate'), `Aumenta o golpe crítico no fim da conta: ${critical}.`)] : []), ...one('noncrit', 'Dano sem crítico', 'Aumenta o golpe que não foi crítico.'),
				...one('critlong', 'Crítico à distância', 'Chance extra de crítico em ataques à distância.', { unit: '' }), ...list('critrace', 'race', 'Crítico contra: ', 'Chance extra de crítico contra este alvo.', { unit: '' }),
				...one('double', 'Golpe duplo', 'Chance de acertar duas vezes no ataque normal.'), ...one('perfecthit', 'Acerto garantido', 'Chance de acertar ignorando a esquiva do alvo.'),
				...one('splash', 'Área do ataque normal', 'O ataque normal atinge as casas em volta do alvo.', { unit: ' casas' }), ...raw('range').map(r => src(row('range', 'Alcance', `${n1(r.value)} casas`, 'Alcance da arma com os bônus de equipamento.'), 'range', '-1', 0, x => signed(x, ' casas'), r.value)),
				...one('breakweapon', 'Quebrar a arma do alvo', 'Chance por golpe.'), ...one('breakarmor', 'Quebrar a armadura do alvo', 'Chance por golpe.')
			] },
			{ title: 'ASPD', rows: [...aspdRate, ...aspdFlat] },
			...(renewal ? [{ title: 'Ordem da conta do dano físico', steps: [...STEPS, `Se for crítico: ${critical}`] }] : [])
		],
		'Contra alvos': [
			{ title: 'Elemento', rows: [...(data ? [row('el', 'Elemento do seu ataque', ELEMENTS[data.el[0]] || 'Especial', 'Elemento da arma ou da munição.')] : []), ...ele, ...when('eleif', 'ele', 'Contra: ', CARD)] },
			{ title: 'Tamanho', rows: [...size, ...(get('nosize') ? [src(row('nosize', 'Penalidade de tamanho', 'Sem', 'Sua arma bate 100% em qualquer tamanho.'), 'nosize', '-1', 0, yes)] : (data?.size || []).map((x, i) => row(`sizefix:${i}`, `Sua arma contra ${SIZES[i].toLowerCase()}`, `${x}%`, 'Quanto do ATK da arma vale contra este tamanho.')))] },
			{ title: 'Raça', rows: race },
			{ title: 'Classe e monstro', rows: [...klass, ...each('mob', r => mobName(r.sub), r => signed(r.value), 'Dano físico extra só contra este monstro.')] },
			{ title: 'Ignora defesa', rows: [...pierce, ...mask('fulldef', 'Ignora toda a DEF: ', 'A DEF deste alvo não conta.'), ...list('iresrace', 'race', 'Ignora Res: ', `Ignora esta parte da Res do alvo. O máximo é ${rescap}%.`, { max: rescap })] },
			{ title: 'Mais dano em DEF alta', rows: mask('ratio', 'Contra: ', 'Quanto maior a DEF do alvo, maior o dano.') }
		],
		Magia: [
			{ title: 'Dano mágico', rows: [
				plain('matak', 'MATK', renewal ? pair('matak', 'matak2') : `${V('matak')} ~ ${V('matak2')}`, renewal ? 'MATK dos atributos + MATK da arma e dos equipamentos.' : 'MATK dos seus atributos e equipamentos.'),
				...(renewal ? [plain('smatk', 'S.Matk', V('smatk'), `Multiplica o dano mágico: ${signed(v.smatk || 0)}.`)] : []), ...matkp, ...one('wmatkrate', 'MATK da arma %', 'Aumenta o MATK da arma.'),
				...one('matkhidden', 'MATK extra', 'Soma no MATK na hora da magia.', { unit: '' }), ...list('matkele', 'ele', 'Magias de: ', 'Aumenta as magias deste elemento.')
			] },
			{ ...casting, rows: [
				...casting.rows, ...one('varcastms', 'Conjuração variável (tempo)', 'Vale para todas as habilidades.', { unit: ' s', div: 1000 }),
				...one('fixcastms', 'Conjuração fixa (tempo)', 'Vale para todas as habilidades.', { unit: ' s', div: 1000 }),
				...one('spuse', 'Custo de SP', 'Vale para todas as habilidades.'), ...flag('nocancel', 'Conjuração não é interrompida', 'Levar dano não cancela a habilidade.'), ...flag('nogem', 'Não gasta gemas', 'Habilidades não gastam gemas.')
			] },
			{ title: 'Contra alvos', rows: [...list('mele', 'ele', 'Contra: ', MCARD), ...list('mrace', 'race', 'Contra: ', MCARD), ...list('mclass', 'class', 'Contra: ', MCARD), ...list('msize', 'size', 'Contra: ', MCARD), ...each('mmob', r => mobName(r.sub), r => signed(r.value), 'Dano mágico extra só contra este monstro.')] },
			{ title: 'Ignora defesa mágica', rows: [...list('imdefrace', 'race', 'Ignora MDEF: ', MDEF, { max: 100 }), ...list('imdefclass', 'class', 'Ignora MDEF: ', MDEF, { max: 100 }), ...mask('fullmdef', 'Ignora toda a MDEF: ', 'A MDEF deste alvo não conta.'),
				...list('imresrace', 'race', 'Ignora M.Res: ', `Ignora esta parte da M.Res do alvo. O máximo é ${rescap}%.`, { max: rescap })] }
		],
		Defesa: [
			{ title: 'Dano recebido', rows: [
				...taken('neardef', 'Corpo a corpo'), ...taken('longdef', 'À distância'), ...taken('magicdef', 'Mágico'), ...taken('miscdef', 'Outros (armadilhas e afins)'), ...taken('critdef', 'Golpe crítico'), ...taken('noncritdef', 'Golpe sem crítico'),
				...taken('critavoid', 'Chance de levar crítico', 'Muda a chance de o inimigo acertar um crítico.'), ...taken('noweapon', 'Físico, redução geral', 'Com 100%, imune.'), ...taken('nomagic', 'Mágico, redução geral', 'Com 100%, imune.'), ...taken('nomisc', 'Outros, redução geral', 'Com 100%, imune.')
			] },
			{ title: 'Por elemento do golpe', rows: [...(data ? [row('armor', 'Elemento da sua armadura', `${ELEMENTS[data.el[1]] || 'Especial'} ${data.el[2]}`, 'Define quais elementos machucam mais ou menos você.')] : []),
				...list('subele', 'ele', 'Golpe: ', 'Muda o dano recebido deste elemento.', { dir: -1 }), ...when('subeleif', 'ele', 'Golpe: ', 'Só vale para o tipo de golpe indicado.', -1)] },
			{ title: 'Por atacante', rows: [
				...list('subrace', 'race', 'De: ', 'Muda o dano recebido desta raça.', { dir: -1 }), ...when('subraceif', 'race', 'De: ', 'Só vale para o tipo de golpe indicado.', -1),
				...list('subclass', 'class', 'De: ', 'Muda o dano recebido desta classe.', { dir: -1 }), ...list('wsubclass', 'class', 'Físico de: ', 'Muda o dano físico recebido desta classe.', { dir: -1 }),
				...list('subsize', 'size', 'De: ', 'Muda o dano recebido deste tamanho.', { dir: -1 }), ...list('wsubsize', 'size', 'Físico de: ', 'Muda o dano físico recebido deste tamanho.', { dir: -1 }), ...list('msubsize', 'size', 'Mágico de: ', 'Muda o dano mágico recebido deste tamanho.', { dir: -1 }),
				...list('subdefele', 'ele', 'Físico de monstro: ', 'Vale para monstros deste elemento.', { dir: -1 }), ...list('msubdefele', 'ele', 'Mágico de monstro: ', 'Vale para monstros deste elemento.', { dir: -1 }),
				...each('defmob', r => `Físico de ${mobName(r.sub)}`, r => signed(-r.value), 'Só deste monstro.'), ...each('mdefmob', r => `Mágico de ${mobName(r.sub)}`, r => signed(-r.value), 'Só deste monstro.')
			] },
			{ title: 'Resistência a efeitos', rows: each('reseff', effect, chance, 'Com 100%, imune a este efeito.') },
			{ title: 'Proteções', rows: [
				...one('reflectshort', 'Reflete dano corpo a corpo', 'Parte do dano volta para quem bateu.'), ...one('reflectlong', 'Reflete dano à distância', 'Parte do dano volta para quem bateu.'), ...one('reflectmagic', 'Reflete magia', 'Chance de devolver a magia.'),
				...taken('reflectres', 'Dano refletido em você', 'Muda o dano que o inimigo reflete.'), ...flag('noknock', 'Não é empurrado', 'Habilidades inimigas não empurram você.'), ...flag('nowalkdelay', 'Anda mesmo levando dano', 'Levar dano não para você.'),
				...gear('unbreakable', 'Não quebra', 'Estas peças não quebram em combate.'), ...gear('unstrip', 'Não é removido', 'Inimigos não conseguem tirar estas peças.')
			] }
		],
		Habilidades: [
			skills, skill('skcool', 'Recarga', ms, 'Muda o tempo de recarga.'), skill('skdelay', 'Pós-conjuração', ms, 'Muda a espera depois de usar.'),
			{ title: 'Conjuração', rows: [['skvar', 'variável', r => signed(-r.value)], ['skvarms', 'variável', ms], ['skfix', 'fixa', r => signed(-r.value)], ['skfixms', 'fixa', ms]].flatMap(([name, type, text]) => each(name, r => `${skillName(r.sub)} (${type})`, text, 'Só desta habilidade.')) },
			{ title: 'Custo de SP', rows: [...each('sksp', r => skillName(r.sub), r => signed(-r.value, ' SP'), 'Só desta habilidade.'), ...each('sksprate', r => skillName(r.sub), r => signed(-r.value), 'Só desta habilidade.')] },
			{ title: 'Cura', rows: [...each('skheal', r => skillName(r.sub), r => signed(r.value), 'Cura que você faz com ela.'), ...each('skhealed', r => `${skillName(r.sub)} (recebida)`, r => signed(r.value), 'Cura que você recebe dela.')] },
			skill('sksub', 'Dano recebido da habilidade', r => signed(-r.value), 'Muda o dano que esta habilidade causa em você.'), skill('skblow', 'Empurrão', r => signed(r.value, ' casas'), 'Empurra o alvo.'),
			{ title: 'Magia automática', rows: [['auto', 'ao atacar'], ['autohit', 'ao levar dano'], ['autoskill', 'ao usar habilidade']].flatMap(([name, text]) => each(name, r => `${skillName(r.sub)} nv ${r.extra}, ${text}`, r => `${n1(Math.abs(r.value) / 10)}%`, 'Chance de a habilidade sair sozinha.')) },
			{ title: 'Efeitos que você causa', rows: [...each('eff', r => `${effect(r)}, ao atacar`, chance, 'Chance antes da resistência do alvo.'), ...each('effhit', r => `${effect(r)}, ao levar dano`, chance, 'Chance antes da resistência do alvo.')] }
		],
		Utilidade: [
			{ title: 'Vida e SP', rows: [...hp, ...one('hpflat', 'HP extra', 'Já está no seu HP máximo.', { unit: '' }), ...one('sprate', 'SP máximo %', 'Já está no seu SP máximo.'), ...one('spflat', 'SP extra', 'Já está no seu SP máximo.', { unit: '' }),
				...one('hprecov', 'Recuperação natural de HP', 'HP que volta sozinho com o tempo.'), ...one('sprecov', 'Recuperação natural de SP', 'SP que volta sozinho com o tempo.'),
				...timed('hptick', 'Recupera HP', '', 1, 'Bônus de itens.'), ...timed('hptickper', 'Recupera HP', '%', 1, 'Parte do HP máximo.'), ...timed('sptick', 'Recupera SP', '', 1, 'Bônus de itens.'), ...timed('sptickper', 'Recupera SP', '%', 1, 'Parte do SP máximo.'),
				...timed('hploss', 'Perde HP', '', -1, 'Custo de um item que você está usando.'), ...timed('sploss', 'Perde SP', '', -1, 'Custo de um item que você está usando.')] },
			{ title: 'Roubo e ganho', rows: [...one('fxabate', 'HP e SP por abate', 'Parte do HP e do SP máximos, a cada monstro derrotado.', { div: 10 }), ...raw('fxfatal').map(r => src(row('fxfatal', 'Sobrevive a golpe fatal', `a cada ${n1(r.value)} s`, `Em vez de morrer, fica com ${n1(r.extra)}% do HP.`), 'fxfatal', '-1', 0, x => `${n1(x)} s`)), ...drain, ...stealChance('HP', 'hpdrain'), ...stealChance('SP', 'spdrain'), ...list('hphit', 'class', 'HP por golpe: ', 'Vale no ataque normal.', { unit: '' }), ...list('sphit', 'class', 'SP por golpe: ', 'Vale no ataque normal.', { unit: '' }),
				...[['hpkill', 'HP por abate corpo a corpo'], ['spkill', 'SP por abate corpo a corpo'], ['hpkilllong', 'HP por abate à distância'], ['spkilllong', 'SP por abate à distância'], ['hpkillmagic', 'HP por abate com magia'], ['spkillmagic', 'SP por abate com magia']].flatMap(([name, label]) => one(name, label, 'Ao derrotar um inimigo.', { unit: '' }))] },
			{ title: 'Cura', rows: [...(renewal ? [plain('hplus', 'H.Plus', V('hplus'), 'Aumenta a cura que você faz, em porcentagem.')] : []), ...one('heal', 'Cura feita', 'Cura das suas habilidades.'), ...one('healed', 'Cura recebida', 'Cura das habilidades que você recebe.'),
				...one('itemheal', 'HP de poções', 'HP recuperado por itens.'), ...one('itemsp', 'SP de poções', 'SP recuperado por itens.')] },
			{ title: 'Velocidade e peso', rows: [...one('speed', 'Velocidade de andar', 'Bônus de equipamentos e cartas.'), ...one('fxandar', 'Movimento extra', 'Soma com qualquer buff de velocidade.'), ...one('fxexecuta', 'Dano em monstro com pouca vida', 'Em monstro com menos de 35% da vida.'), ...one('weight', 'Peso máximo', 'Carga extra.', { unit: '' })] },
			{ title: 'EXP e drops', rows: [...one('fxcaixas', 'Caixas raras', 'T6, Arsenal, Relicário, visuais e shadow. O bônus de drop não vale para elas.'), ...one('fxmvp', 'Drops e prêmio de MVP', 'Nos drops, soma com a gum; no prêmio, aumenta a chance.'), ...one('fxcarta', 'Chance de carta', 'Por cima de todos os outros bônus de drop.'), ...one('fxdust', 'Dust de MVP', 'Chance de o MVP dar Dust. A quantidade depende do nível dele.'), ...one('fxrecicla', 'Dust da Reciclagem', 'Soma com o bônus do Arsenal.'), ...one('fxpoupa', 'Receita sem gastar material', 'Chance por receita, na Cozinha e na Alquimia.'), ...list('exprace', 'race', 'EXP: ', 'EXP extra ao derrotar.'), ...list('expclass', 'class', 'EXP: ', 'EXP extra ao derrotar.'), ...list('droprace', 'race', 'Drop: ', 'Aumenta a chance de drop.'), ...list('dropclass', 'class', 'Drop: ', 'Aumenta a chance de drop.'),
				...raw('zeny').map(r => src(row('zeny', 'Zeny ao derrotar', `${n1(r.value)}%`, r.extra > 0 ? `Chance de ganhar até ${n1(r.extra)} zeny.` : `Chance de ganhar até ${n1(-r.extra)} zeny por nível do monstro.`), 'zeny', '-1', 0, x => `${n1(x)}%`, r.value)), ...one('steal', 'Chance de Furto', 'Sucesso da habilidade Steal.', { div: 100 })] }
		]
	};
	// Nome novo no servidor sem texto aqui: aparece assim mesmo.
	const rest = [...by.keys()].filter(name => !used.has(name));
	if (rest.length) tabs.Utilidade.push({ title: 'Outros', rows: rest.flatMap(name => each(name, r => `${name}${r.sub >= 0 ? ` ${r.sub}` : ''}`, r => n1(r.value), '')) });
	return tabs;
}

const bare = text => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
/** Procura em todas as abas, sem repetir e sem ligar para acento. */
export function search(tabs, query) {
	const seen = new Set(), want = bare(query);
	return Object.values(tabs).flat().flatMap(c => (c.rows || []).map(r => [c.title, r])).filter(([title, r]) => bare(`${title} ${r.label}`).includes(want) && !seen.has(r.key) && seen.add(r.key)).map(([, r]) => r);
}

/** Uma linha por bônus, sem repetir entre abas. O índice da lista muda de um preset para o outro, por isso não entra na chave. */
function flatten(tabs) {
	const out = new Map();
	for (const r of Object.values(tabs).flat().flatMap(c => c.rows || [])) {
		const n = r.from?.raw ?? r.n, key = r.hidden && r.from ? `${r.from.name}|${r.from.subs}|${r.from.extra}` : r.key;
		if (!out.has(key) && (n !== undefined || r.from)) out.set(key, { ...r, n: n ?? 1, flag: n === undefined });
	}
	return out;
}
/** Compara duas montagens do build(). Cada linha: { label, a, b, delta, good }. */
export function compareTabs(one, two) {
	const A = flatten(one), B = flatten(two), out = { better: [], worse: [], added: [], removed: [] };
	for (const key of new Set([...A.keys(), ...B.keys()])) {
		const a = A.get(key), b = B.get(key), row = b || a, sign = WORSE.has(row.from?.name) ? -1 : 1, diff = (b?.n || 0) - (a?.n || 0);
		if (a && b && (a.flag ? a.value === b.value : !diff)) continue;
		const good = diff * sign > 0, line = { label: row.label, a: a?.value ?? '—', b: b?.value ?? '—', good, delta: row.flag ? '' : (row.delta || (row.from?.raw !== undefined ? row.from.text : x => signed(x, '')))(diff) };
		out[!a ? 'added' : !b ? 'removed' : good ? 'better' : 'worse'].push(line);
	}
	return out;
}
