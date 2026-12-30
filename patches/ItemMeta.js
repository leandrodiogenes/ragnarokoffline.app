/**
 * UI/Components/ItemMeta/ItemMeta.js — dados de item que o client não tem (#169).
 *
 * Fonte única para preço de venda ao NPC, peso, nível requerido (com o afixo
 * 500 de redução), posição, tipo e quem equipa. Tabela gerada do item_db do
 * servidor por scripts/mochila/item_meta_gen.py (patches/ItemMeta.json).
 * Item fora da tabela devolve null/0 e quem chama usa o que tinha antes
 * (texto da descrição).
 *
 *   import ItemMeta from 'UI/Components/ItemMeta/ItemMeta.js';   // ou globalThis.__itemMeta
 *   ItemMeta.sellPrice(item)       // zeny por unidade (0 = NPC não compra)
 *   ItemMeta.weight(item)          // peso por unidade (já dividido por 10)
 *   ItemMeta.requiredLevel(item)   // nível efetivo desta cópia (afixo 500 aplicado)
 *   ItemMeta.canEquipNow(item)     // classe, nível, sexo do personagem logado
 *   ItemMeta.canEquipLater(item)   // classe atual ou futura, nível qualquer
 *   ItemMeta.jobCanEquip(item, job)   ItemMeta.jobIndexOf([jobs])   // outra classe pode equipar? qual da lista é a do personagem?
 *   ItemMeta.playerOf(job, nível, homem)   // outro personagem, para o classFits (Tudo que eu tenho, épico 97)
 *   ItemMeta.classFits(item, quem, futuro)   // a classe e o sexo dele usam o item? sem olhar o nível; futuro = também as classes que ele pode virar
 *   ItemMeta.families(item)        // famílias de classe que equipam (para agrupar)
 *   ItemMeta.ids()                 // todos os IDs do item_db (Caixas: itens fora das caixas, #913)
 *   ItemMeta.isFootprint(fx)       // esse efeito é uma pegada? (#1719)
 *   ItemMeta.hatEffect(item)       // efeito de chapéu que o item liga (aura, pé...) ou 0 (#913)
 *   ItemMeta.view(item)            // View do item_db (visual que o servidor manda: chapéu, capa, escudo) ou 0 (#913)
 *                                  // (com a correção do editor de itens por cima, #929; baseView = sem ela)
 *   ItemMeta.withDraft(item, { data, view }, fn)   // roda fn com o rascunho do editor valendo e volta ao que era (#1071)
 *
 * Regra de classe = a do rAthena renewal (pc_job_can_use_item + pc_isItemClass).
 */
import Session from 'Engine/SessionStorage.js';
import META from './ItemMeta.json';

const TYPES = META.types;
const T = name => TYPES.indexOf(name);
const EQUIP = new Set(['Armor', 'Weapon', 'Ammo', 'Shadowgear', 'Petarmor'].map(T));
const J = META.jobl, IJ = META.itemj, M = META.mapid;
const B21 = J['2_1'], B22 = J['2_2'];

/** Linha crua da tabela ou null (com os Dados do editor de itens por cima, #936). */
function row(itid) { return LIVE_ROW[String(itid)] || META.i[String(itid)] || null; }
const LIVE_ROW = Object.create(null);
const idOf = item => (item && typeof item === 'object' ? item.ITID : Number(item)) || 0;

/** Dados do item (id ou item) ou null. */
export function get(item) {
	const r = row(idOf(item));
	if (!r) return null;
	const equip = EQUIP.has(r[2]);
	const out = {
		sell: r[0], weight: r[1] / 10, type: TYPES[r[2]], subtype: r[3] >= 0 ? META.subtypes[r[3]] : '',
		equip, noSell: !!(r[9] & 1),
	};
	if (r.length > 4) {
		out.elvMin = r[4]; out.elvMax = r[5];
		out.loc = META.loc.filter((_n, i) => r[6] & (1 << i));
		out.set = r[7] >= 0 ? META.sets[r[7]] : null;
		out.gender = r[8];
	}
	return out;
}

/** Zeny pago pelo NPC por unidade (sem Overcharge); 0 se não compra ou sem dado. */
export function sellPrice(item) {
	const r = row(idOf(item));
	return r && !(r[9] & 1) ? r[0] : 0;
}
/** true quando o item está na tabela (dá para confiar no preço 0). */
export function known(item) { return !!row(idOf(item)); }

/** Peso por unidade, ou null sem dado. */
export function weight(item) {
	const r = row(idOf(item));
	return r ? r[1] / 10 : null;
}

/** Nível base requerido do item, sem afixo (0 = não exige; null = sem dado). */
export function requiredBase(item) {
	const r = row(idOf(item));
	if (!r) return null;
	return r.length > 4 ? r[4] : 0;
}

/** Redução de nível do afixo 500 nesta cópia (0 se não tem). */
export function levelReduction(item) {
	const o = item && typeof item === 'object' ? item.Options : null;
	if (!o) return 0;
	for (let k = 0; k < o.length; k++) {
		if (o[k] && Number(o[k].index) === 500 && Number(o[k].value) > 0) return Number(o[k].value);
	}
	return 0;
}

/**
 * Nível efetivo desta cópia: igual ao pc_isequip do fork (máximo entre 1 e
 * base − redução, só se o item exige nível). null = sem dado.
 */
export function requiredLevel(item) {
	const base = requiredBase(item);
	if (base === null) return null;
	if (!base) return 0;
	const red = levelReduction(item);
	return red ? (red >= base ? 1 : base - red) : base;
}

// ---------------------------------------------------------------------------
// Classes
// ---------------------------------------------------------------------------
function jobCanUse(set, cls) {
	const job = 1 << (cls & 0xff);
	const index = (cls & B21) ? 1 : (cls & B22) ? 2 : 0;
	return (set[index] & job) !== 0;
}
function itemClass(upper, cls) {
	const U = J.UPPER, BB = J.BABY, TH = J.THIRD, F = J.FOURTH;
	if ((upper & IJ.NORMAL) && !(cls & (U | BB | TH | F))) return true;
	if ((upper & IJ.UPPER) && (cls & U) && !(cls & TH)) return true;
	if ((upper & IJ.BABY) && (cls & BB) && !(cls & TH)) return true;
	if ((upper & IJ.THIRD) && (cls & TH) && !(cls & (U | BB)) && !(cls & F)) return true;
	if ((upper & IJ.THIRD_UPPER) && (cls & TH) && (cls & U) && !(cls & F)) return true;
	if ((upper & IJ.THIRD_BABY) && (cls & TH) && (cls & BB) && !(cls & F)) return true;
	if ((upper & IJ.FOURTH) && (cls & F)) return true;
	return false;
}
/** A classe (mapid do rAthena) pode equipar o conjunto do item? */
function classOk(set, cls) { return !!set && jobCanUse(set, cls) && itemClass(set[3], cls); }

/** Código de classe (mapid) pelo nome do item_db ("KNIGHT", "ACOLYTE", "RUNE_KNIGHT"...) ou undefined (#999). */
export function mapidOf(name) {
	return M[String(name || '').toUpperCase()];
}
/** Personagem logado: { mapid, level, sex } ou null. */
export function player() {
	const e = Session.Entity;
	if (!e) return null;
	const job = e._job ?? e.job;
	const mapid = META.jobs[String(job)];
	if (mapid === undefined) return null;
	return { mapid, level: e.clevel || 0, sex: e.sex };
}

const ODD = new Set(['WEDDING', 'XMAS', 'SUMMER', 'HANBOK', 'OKTOBERFEST', 'SUMMER2', 'GANGSI'].map(n => M[n]).filter(v => v !== undefined));
const ALL_CLASSES = [...new Set(Object.values(META.jobs))].filter(m => !ODD.has(m & 0xff));
const tier = m => (m & J.FOURTH) ? 4 : (m & J.THIRD) ? 3 : (m & (B21 | B22)) ? 2 : ((m & 0xff) === M.NOVICE ? 0 : 1);

/** `t` é a classe atual ou uma evolução possível a partir de `cur`? */
function reachable(cur, t) {
	if (cur === t) return true;
	const baby = J.BABY, up = J.UPPER;
	if (!!(cur & baby) !== !!(t & baby)) return false;
	if ((cur & 0xff) !== (t & 0xff) && tier(cur) !== 0) return false;
	const rebirth = (t & up) && !(cur & up) && !(cur & baby);
	if ((cur & up) && !(t & up) && !(t & J.FOURTH)) return false;
	const cb = cur & (B21 | B22), tb = t & (B21 | B22);
	if (cb && tb && cb !== tb) return false;
	if (cb && !tb && !rebirth) return false;
	if (tier(t) < tier(cur)) return !!rebirth;
	if (tier(t) === tier(cur)) return !!rebirth;
	return true;
}
let futureCache = { key: -1, list: [] };
function futureClasses(cur) {
	if (futureCache.key !== cur) futureCache = { key: cur, list: ALL_CLASSES.filter(t => reachable(cur, t)) };
	return futureCache.list;
}

/** A classe (id do JobConst) pode equipar o item? Nível e sexo não contam. true = sem regra de classe (Ferreiro, épico 88). */
export function jobCanEquip(item, job) {
	const r = row(idOf(item)), mapid = META.jobs[String(job)];
	return !r || r.length <= 4 || mapid === undefined || classOk(META.sets[r[7]], mapid);
}
/** Posição, numa lista de classes (ids do JobConst), da que é a do personagem logado ou que ele ainda pode virar; -1 = nenhuma. */
export function jobIndexOf(jobs) {
	const p = player(), of = j => META.jobs[String(j)];
	if (!p) return -1;
	const now = jobs.findIndex(j => of(j) === p.mapid);
	return now >= 0 ? now : jobs.findIndex(j => of(j) !== undefined && reachable(p.mapid, of(j)));
}

/** Um personagem que não é o logado, no formato do player(). `job` = o número da classe no servidor. null = classe desconhecida. */
export function playerOf(job, level, male) {
	const mapid = META.jobs[String(job)];
	return mapid === undefined ? null : { mapid, level: Number(level) || 0, sex: male ? 1 : 0 };
}
/** A classe e o sexo de `who` (playerOf ou player) usam o item? O nível fica de fora. null = não é equipamento ou sem dado. */
export function classFits(item, who, future = false) {
	const r = row(idOf(item));
	if (!r || !EQUIP.has(r[2]) || r.length <= 4 || !who) return null;
	if (r[8] !== 2 && who.sex !== r[8]) return false;
	const set = META.sets[r[7]];
	return future ? futureClasses(who.mapid).some(c => classOk(set, c)) : classOk(set, who.mapid);
}

/** Equipamento? (só eles têm regra de classe) */
export function isEquip(item) {
	const r = row(idOf(item));
	return !!r && EQUIP.has(r[2]);
}

/** O personagem pode equipar agora? null = não é equipamento ou sem dado. */
export function canEquipNow(item) {
	const r = row(idOf(item));
	if (!r || !EQUIP.has(r[2]) || r.length <= 4) return null;
	const p = player();
	if (!p) return null;
	if (r[8] !== 2 && p.sex !== r[8]) return false;
	if (!classOk(META.sets[r[7]], p.mapid)) return false;
	const lv = requiredLevel(item);
	if (lv && p.level < lv) return false;
	if (r[5] && p.level > r[5]) return false;
	return true;
}

/** Pode equipar agora ou depois de evoluir (classe futura, nível qualquer)? */
export function canEquipLater(item) {
	const r = row(idOf(item));
	if (!r || !EQUIP.has(r[2]) || r.length <= 4) return null;
	const p = player();
	if (!p) return null;
	if (r[8] !== 2 && p.sex !== r[8]) return false;
	if (r[5] && p.level > r[5]) return false;
	const set = META.sets[r[7]];
	return futureClasses(p.mapid).some(c => classOk(set, c));
}

// ---------------------------------------------------------------------------
// Famílias (agrupar por classe, "Quem equipa")
// ---------------------------------------------------------------------------
/** key, nome, bit da família e em qual índice do class_base ela aparece. */
export const FAMILIES = [
	// #312: nomes de classe como o jogo mostra (inglês), não traduzidos
	['SWORDMAN', 'Swordman'], ['MAGE', 'Mage'], ['ARCHER', 'Archer'], ['ACOLYTE', 'Acolyte'],
	['MERCHANT', 'Merchant'], ['THIEF', 'Thief'], ['TAEKWON', 'Taekwon'], ['NINJA', 'Ninja'],
	['GUNSLINGER', 'Gunslinger'], ['SUMMONER', 'Summoner'], ['DRUID', 'Druid'],
	['NOVICE', 'Novice'], ['SUPER_NOVICE', 'Super Novice'],
].filter(([k]) => M[k] !== undefined).map(([key, name]) => ({ key, name, mapid: M[key] }));
const MAIN = FAMILIES.filter(f => f.key !== 'NOVICE' && f.key !== 'SUPER_NOVICE' && f.key !== 'DRUID');

function famOk(set, f) {
	const bit = 1 << (f.mapid & 0xff);
	if (f.key === 'NOVICE') return (set[0] & bit) !== 0;
	if (f.key === 'SUPER_NOVICE') return (set[1] & bit) !== 0;
	return ((set[0] | set[1] | set[2]) & bit) !== 0;
}

/** Família do personagem logado (key) ou ''. */
export function playerFamily() {
	const p = player();
	if (!p) return '';
	const fam = p.mapid & 0xff;
	if (fam === (M.NOVICE & 0xff)) return (p.mapid & B21) ? 'SUPER_NOVICE' : 'NOVICE';
	return FAMILIES.find(f => (f.mapid & 0xff) === fam)?.key || '';
}

/**
 * Famílias que equipam o item: { all: true } quando serve a todas as
 * famílias principais (Novice/Super Novice não contam), senão
 * { all: false, list: [keys] }. null = não é equipamento ou sem dado.
 */
export function families(item) {
	const r = row(idOf(item));
	if (!r || !EQUIP.has(r[2]) || r.length <= 4) return null;
	const set = META.sets[r[7]];
	const list = FAMILIES.filter(f => famOk(set, f)).map(f => f.key);
	const all = MAIN.every(f => list.includes(f.key));
	return { all, list };
}
export const familyName = key => FAMILIES.find(f => f.key === key)?.name || key;

// segunda classe de cada família (rótulo do "Quem equipa" quando só parte da família serve)
const SECOND = {
	KNIGHT: 'Knight', CRUSADER: 'Crusader', WIZARD: 'Wizard', SAGE: 'Sage', HUNTER: 'Hunter',
	BARDDANCER: 'Bard / Dancer', PRIEST: 'Priest', MONK: 'Monk', BLACKSMITH: 'Blacksmith', ALCHEMIST: 'Alchemist',
	ASSASSIN: 'Assassin', ROGUE: 'Rogue', STAR_GLADIATOR: 'Star Gladiator', SOUL_LINKER: 'Soul Linker',
	REBELLION: 'Rebellion', KAGEROUOBORO: 'Kagerou / Oboro', SPIRIT_HANDLER: 'Spirit Handler',
};
const UPPER_TXT = [['NORMAL', 'normais'], ['UPPER', 'transcendentais'], ['BABY', 'bebês'], ['THIRD', '3ª classe'],
	['THIRD_UPPER', '3ª trans.'], ['THIRD_BABY', '3ª bebê'], ['FOURTH', '4ª classe']];

/** Texto "Quem equipa" (frase em pt-BR, nomes de classe como no jogo) ou null. */
export function jobsText(item) {
	const r = row(idOf(item));
	if (!r || !EQUIP.has(r[2]) || r.length <= 4) return null;
	const set = META.sets[r[7]];
	const fams = families(item);
	let text;
	if (fams.all) {
		const noNovice = !fams.list.includes('NOVICE');
		text = noNovice ? 'Todas as classes, exceto Novice' : 'Todas as classes';
	} else if (!fams.list.length) {
		text = 'Nenhuma classe';
	} else {
		const parts = [];
		for (const key of fams.list) {
			const f = FAMILIES.find(x => x.key === key);
			if (key === 'NOVICE' || key === 'SUPER_NOVICE') { parts.push(f.name); continue; }
			const bit = 1 << (f.mapid & 0xff);
			const has = [set[0] & bit, set[1] & bit, set[2] & bit].map(Boolean);
			if (has[0] && (has[1] || !secondName(f, 1)) && (has[2] || !secondName(f, 2))) { parts.push(f.name); continue; }
			const names = [];
			if (has[0]) names.push(f.name);
			if (has[1] && secondName(f, 1)) names.push(secondName(f, 1));
			if (has[2] && secondName(f, 2)) names.push(secondName(f, 2));
			parts.push(...names);
		}
		text = parts.join(', ');
	}
	const up = set[3];
	if ((up & IJ.ALL) !== IJ.ALL) {
		const only = UPPER_TXT.filter(([k]) => up & IJ[k]).map(([, t]) => t);
		text += only.length ? ` (só ${only.join(', ')})` : ' (nenhuma)';
	}
	if (r[8] !== 2) text += r[8] === 0 ? ' · só feminino' : ' · só masculino';
	return text;
}
function secondName(f, branch) {
	const want = (f.mapid & 0xff) | (branch === 1 ? B21 : B22);
	const key = Object.keys(M).find(k => M[k] === want);
	return key ? SECOND[key] || null : null;
}

const LOC_TXT = {
	Head_Top: 'Topo', Head_Mid: 'Meio', Head_Low: 'Baixo', Armor: 'Armadura', Right_Hand: 'Mão direita',
	Left_Hand: 'Escudo', Both_Hand: 'Duas mãos', Garment: 'Capa', Shoes: 'Calçado', Right_Accessory: 'Acessório',
	Left_Accessory: 'Acessório', Both_Accessory: 'Acessório', Ammo: 'Munição',
	Costume_Head_Top: 'Visual topo', Costume_Head_Mid: 'Visual meio', Costume_Head_Low: 'Visual baixo', Costume_Garment: 'Visual capa',
	Shadow_Armor: 'Sombra armadura', Shadow_Weapon: 'Sombra arma', Shadow_Shield: 'Sombra escudo', Shadow_Shoes: 'Sombra calçado',
	Shadow_Right_Accessory: 'Sombra acessório', Shadow_Left_Accessory: 'Sombra acessório',
};
/** Posições do equipamento em pt-BR (sem repetir) ou []. */
export function locations(item) {
	const m = get(item);
	if (!m?.loc) return [];
	return [...new Set(m.loc.map(n => LOC_TXT[n] || n))];
}

// bits de posição do rAthena (os mesmos do item.location do client)
const LOC_BIT = {
	Head_Low: 0x1, Right_Hand: 0x2, Garment: 0x4, Right_Accessory: 0x8, Armor: 0x10, Left_Hand: 0x20, Shoes: 0x40,
	Left_Accessory: 0x80, Head_Top: 0x100, Head_Mid: 0x200, Both_Hand: 0x22, Both_Accessory: 0x88,
	Costume_Head_Top: 0x400, Costume_Head_Mid: 0x800, Costume_Head_Low: 0x1000, Costume_Garment: 0x2000, Ammo: 0x8000,
	Shadow_Armor: 0x10000, Shadow_Weapon: 0x20000, Shadow_Shield: 0x40000, Shadow_Shoes: 0x80000,
	Shadow_Right_Accessory: 0x100000, Shadow_Left_Accessory: 0x200000,
};
/** Posição do equipamento como máscara de bits (item sem `location`); 0 = não equipa/sem dado. */
export function locationMask(item) {
	return (get(item)?.loc || []).reduce((mask, n) => mask | (LOC_BIT[n] || 0), 0);
}

const TYPE_TXT = {
	Healing: 'Cura', Usable: 'Usável', Etc: 'Diversos', Armor: 'Armadura', Weapon: 'Arma', Card: 'Carta',
	Petegg: 'Ovo de mascote', Petarmor: 'Acessório de mascote', Ammo: 'Munição', Delayconsume: 'Usável',
	Shadowgear: 'Equipamento sombrio', Cash: 'Cash',
};
const SUB_TXT = {
	'1hSword': 'Espada', '2hSword': 'Espada de duas mãos', Dagger: 'Adaga', Katar: 'Katar', '1hAxe': 'Machado',
	'2hAxe': 'Machado de duas mãos', Huuma: 'Shuriken Huuma', Mace: 'Maça', '1hSpear': 'Lança', '2hSpear': 'Lança de duas mãos',
	'2hStaff': 'Cajado de duas mãos', Staff: 'Cajado', Book: 'Livro', Bow: 'Arco', Knuckle: 'Soqueira', Musical: 'Instrumento',
	Whip: 'Chicote', Revolver: 'Revólver', Rifle: 'Rifle', Shotgun: 'Escopeta', Gatling: 'Metralhadora', Grenade: 'Lança-granadas',
	Arrow: 'Flecha', Bullet: 'Bala', Shell: 'Cartucho', Shuriken: 'Shuriken', Kunai: 'Kunai', Throwweapon: 'Arremesso',
	Cannonball: 'Bala de canhão', CannonBall: 'Bala de canhão', Enchant: 'Encantamento', Card: 'Carta',
};
/** Tipo legível: "Arma · Adaga", "Armadura · Topo", "Carta"... ou ''. */
export function typeText(item) {
	const m = get(item);
	if (!m) return '';
	const base = TYPE_TXT[m.type] || m.type;
	if (m.type === 'Weapon' || m.type === 'Ammo') return m.subtype ? `${base} · ${SUB_TXT[m.subtype] || m.subtype}` : base;
	if (m.type === 'Armor' || m.type === 'Shadowgear') {
		const l = locations(item).filter(x => x !== base);
		return l.length ? `${base} · ${l.join(', ')}` : base;
	}
	return base;
}

/** Faixa de nível de um equipamento pelo nível BASE (#248: o afixo de redução não muda de tier): índice em `bands` ([{name,min,max}]) ou -1. */
export function bandOf(item, bands) {
	const lv = requiredBase(item);
	if (lv === null) return -1;
	const v = lv || 1;
	return bands.findIndex(b => v >= b.min && (!b.max || v <= b.max));
}

/** Todos os IDs do item_db do servidor (números, uma lista só, montada na primeira chamada). Não altere a lista devolvida. */
let allIds = null;
export function ids() {
	return allIds || (allIds = Object.keys(META.i).map(Number).concat([...LIVE_IDS]));
}
/** Itens criados no editor (#940): entram (ou saem) da lista de IDs; os números deles vêm pelo setLiveData. */
const LIVE_IDS = new Set();
export function setLiveId(item, on) {
	const id = Number(idOf(item));
	if (!id || META.i[String(id)] || LIVE_IDS.has(id) === !!on) return;
	if (on) LIVE_IDS.add(id);
	else LIVE_IDS.delete(id);
	allIds = null;
}

/** Efeito de chapéu que o item liga ao equipar (`hateffect(HAT_EF_X, true)` no script: aura, efeito no pé...), ou 0 (#913). */
export function hatEffect(item) {
	return (META.fx && META.fx[String(idOf(item))]) || 0;
}

/** Esse efeito é uma pegada (FOOTPRINT_EF_*)? Aparece no chão, ao andar (#1719). */
const PRINTS = new Set(META.fp || []);
export const isFootprint = fx => PRINTS.has(Number(fx));

/** View do item_db: o visual que o servidor manda para chapéu, capa e escudo (`id->look`), ou 0. Prefira ao ClassNum do
 *  itemInfo do client, que falta ou difere em parte dos costumes novos (ex.: 480288, ClassNum 0 e View 164; #913). */
export function view(item) {
	const id = String(idOf(item));
	if (id in LIVE_VIEW) return LIVE_VIEW[id];
	return (META.vw && META.vw[id]) || 0;
}

/** Editor de itens no jogo (#929): View corrigido pelo servidor (ItemEditLive), por cima da tabela compilada. null volta ao original. */
const LIVE_VIEW = Object.create(null);
export function setLiveView(item, value) {
	const id = String(idOf(item));
	if (value === null || value === undefined) delete LIVE_VIEW[id];
	else LIVE_VIEW[id] = Number(value) || 0;
}
// Editor de itens, aba Dados (#936): números do item_db do rAthena → formato da tabela compilada
const RA_TYPE = { 0: 'Healing', 2: 'Usable', 3: 'Etc', 4: 'Armor', 5: 'Weapon', 6: 'Card', 7: 'Petegg', 8: 'Petarmor', 10: 'Ammo', 11: 'Delayconsume', 12: 'Shadowgear', 18: 'Cash' };
export const RA_WEAPON = ['Fist', 'Dagger', '1hSword', '2hSword', '1hSpear', '2hSpear', '1hAxe', '2hAxe', 'Mace', '2hMace', 'Staff', 'Bow', 'Knuckle',
	'Musical', 'Whip', 'Book', 'Katar', 'Revolver', 'Rifle', 'Gatling', 'Shotgun', 'Grenade', 'Huuma', '2hStaff'];
export const RA_AMMO = ['', 'Arrow', 'Dagger', 'Bullet', 'Shell', 'Grenade', 'Shuriken', 'Kunai', 'Cannonball', 'Throwweapon'];
/** Nomes de posição (os da tabela) de uma máscara de bits do rAthena. */
export function locNames(mask) {
	const out = [];
	let m = Number(mask) || 0;
	for (const [name, bit] of [['Both_Hand', 0x22], ['Both_Accessory', 0x88]]) if ((m & bit) === bit) { out.push(name); m &= ~bit; }
	for (const [name, bit] of Object.entries(LOC_BIT)) if (bit !== 0x22 && bit !== 0x88 && (m & bit) === bit) out.push(name);
	return out;
}
/**
 * Dados do item corrigidos pelo editor (ItemEditLive): `o` = os campos do servidor que mudaram ({ t, st, l, w, s, el, ex, sx, tr, j0, j1, j2, cu })
 * por cima da linha compilada; null volta ao original. Vale para peso, preço, tipo, posição, nível, sexo e quem equipa.
 */
export function setLiveData(item, o) {
	const id = String(idOf(item));
	delete LIVE_ROW[id];
	if (!o || !Object.keys(o).length) return;
	const base = META.i[id] || [0, 0, T('Etc'), -1, 0, 0, 0, -1, 2, 0];
	const r = base.length > 4 ? base.slice() : [...base.slice(0, 4), 0, 0, 0, -1, 2, base[4] || 0];
	if ('s' in o) r[0] = Number(o.s) || 0;
	if ('w' in o) r[1] = Number(o.w) || 0;
	if ('t' in o && RA_TYPE[o.t] !== undefined) r[2] = T(RA_TYPE[o.t]);
	if ('st' in o || 't' in o) {
		const type = TYPES[r[2]];
		const st = Number('st' in o ? o.st : -1);
		const name = type === 'Weapon' ? RA_WEAPON[st] : type === 'Ammo' ? RA_AMMO[st] : type === 'Card' ? (st === 1 ? 'Enchant' : 'Normal') : '';
		const i = name ? META.subtypes.indexOf(name) : -1;
		r[3] = i >= 0 ? i : 'st' in o ? -1 : r[3];
	}
	if ('el' in o) r[4] = Number(o.el) || 0;
	if ('ex' in o) r[5] = Number(o.ex) || 0;
	if ('l' in o) r[6] = locNames(o.l).reduce((m, n) => m | (META.loc.indexOf(n) >= 0 ? 1 << META.loc.indexOf(n) : 0), 0);
	if (['j0', 'j1', 'j2', 'cu'].some(k => k in o)) {
		const cur = r[7] >= 0 ? META.sets[r[7]] : [-1, -1, -1, IJ.ALL];
		const v = k => (Number(o[k]) < 0 ? 0xFFFFFFFF : Number(o[k]) % 4294967296);   // como o gerador: bits de família < 32
		const set = ['j0', 'j1', 'j2'].map((k, i) => (k in o ? v(k) : cur[i])).concat('cu' in o ? Number(o.cu) : cur[3]);
		let i = META.sets.findIndex(s => s.every((x, j) => x === set[j]));
		if (i < 0) i = META.sets.push(set) - 1;
		r[7] = i;
	}
	if ('sx' in o) r[8] = Number(o.sx);
	if ('tr' in o) r[9] = (r[9] & ~1) | ((Number(o.tr) & 8) ? 1 : 0);
	LIVE_ROW[id] = r;
}
/**
 * Rascunho do editor (#1071): roda `fn` com o item valendo com estes Dados e/ou este View e devolve o resultado; ao sair, tudo volta como
 * estava. Só para código síncrono: nada do que não foi salvo chega ao resto do jogo. Pode ser chamada dentro dela mesma.
 */
export function withDraft(item, { data = null, view: look } = {}, fn) {
	const id = String(idOf(item)), hadRow = id in LIVE_ROW, wasRow = LIVE_ROW[id], hadView = id in LIVE_VIEW, wasView = LIVE_VIEW[id];
	if (data) setLiveData(id, data);
	if (look !== undefined) setLiveView(id, look);
	try { return fn(); } finally {
		if (hadRow) LIVE_ROW[id] = wasRow; else delete LIVE_ROW[id];
		if (hadView) LIVE_VIEW[id] = wasView; else delete LIVE_VIEW[id];
	}
}
/** Linha compilada, sem a correção do editor (para a aba Dados comparar). */
export const baseRow = item => META.i[String(idOf(item))] || null;
/** View da tabela compilada, sem a correção do editor. */
export function baseView(item) {
	return (META.vw && META.vw[String(idOf(item))]) || 0;
}

const ItemMeta = {
	get, known, ids, setLiveId, hatEffect, isFootprint, view, setLiveView, baseView, setLiveData, withDraft, baseRow, locNames, RA_WEAPON, RA_AMMO, mapidOf, sellPrice, weight, requiredBase, levelReduction, requiredLevel, player, playerOf, classFits, isEquip, jobCanEquip, jobIndexOf,
	canEquipNow, canEquipLater, FAMILIES, families, familyName, playerFamily, jobsText, locations, locationMask, typeText, bandOf,
};
globalThis.__itemMeta = ItemMeta;
export default ItemMeta;
